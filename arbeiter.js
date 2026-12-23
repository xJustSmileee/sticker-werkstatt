// Rechnet im Hintergrund, damit die Seite bedienbar bleibt. Alles läuft auf dem Gerät, nichts wird verschickt.
import * as ort from "./vendor/ort.wasm.min.mjs";
import webpModul from "./vendor/webp_enc_simd.js";
import { animation, aussenpunkte, bewegung, einzelbilder, gif, glaetten, gleichheit, innenpunkte, max2d, ohneSymbole, rauch, schieben, teile, weich } from "./kern.js";

ort.env.wasm.wasmPaths = new URL("./vendor/", import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1;
ort.env.logLevel = "error";
const KANTE = 512, GROSS = 1024, MAX_BILD = 100_000, MAX_BEWEGT = 500_000;
let bilder = [], W = 0, H = 0, teileListe = [], halt = false;
let einb = new Map(), sitzung = {}, webp = null;

const melde = (schritt, anteil) => postMessage({ art: "fortschritt", schritt, anteil });
const luft = () => new Promise((r) => setTimeout(r, 0));     // Nachrichten (Abbrechen) zulassen
const pruefeHalt = async () => { await luft(); if (halt) throw new Error("ABBRUCH"); };

async function hole_datei(pfad, titel, von, bis) {
  const r = await fetch(`./modelle/${pfad}`);
  if (!r.ok) throw new Error(`${titel} konnte nicht geladen werden. Bist du online?`);
  const gesamt = Number(r.headers.get("Content-Length")) || 0, leser = r.body.getReader(), stueck = [];
  let n = 0, p = 0;
  for (;;) {
    const { done, value } = await leser.read();
    if (done) break;
    stueck.push(value); n += value.length;
    melde(`${titel} wird geladen (nur beim ersten Mal)`, gesamt ? von + (bis - von) * n / gesamt : 0);
  }
  const daten = new Uint8Array(n);
  for (const s of stueck) { daten.set(s, p); p += s.length; }
  return daten;
}
async function lade(name, titel, extra) {
  if (sitzung[name]) return sitzung[name];
  const wahl = { executionProviders: ["wasm"], enableCpuMemArena: false };
  if (extra) wahl.externalData = [{ path: `${name}.onnx_data`, data: await hole_datei(`${name}.onnx_data`, titel, 0, 0.95) }];
  sitzung[name] = await ort.InferenceSession.create(await hole_datei(`${name}.onnx`, titel, extra ? 0.95 : 0, 1), wahl);
  return sitzung[name];
}

function leinwand(d, w, h) {
  const c = new OffscreenCanvas(w, h);
  c.getContext("2d", { willReadFrequently: true }).putImageData(new ImageData(d, w, h), 0, 0);
  return c;
}

// ------------------------------------------------------------------ automatisch finden
async function findeSelbst(i) {
  const s = await lade("figuren_u8", "Ausschneide-Modell");
  const c = new OffscreenCanvas(GROSS, GROSS), g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(leinwand(bilder[i], W, H), 0, 0, GROSS, GROSS);
  const d = g.getImageData(0, 0, GROSS, GROSS).data, N = GROSS * GROSS, x = new Float32Array(3 * N);
  for (let p = 0; p < N; p++) for (let k = 0; k < 3; k++) x[k * N + p] = d[p * 4 + k] / 255;
  const aus = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", x, [1, 3, GROSS, GROSS]) });
  const y = aus[s.outputNames[0]].data;
  return hole((X, Y) => y[Y * GROSS + X] * 255, GROSS, GROSS, 0, 0, W, H, GROSS / W, GROSS / H);
}

/** Bilinear aus einem kleinen Raster in die Bildgröße. */
function hole(wert, rw, rh, ox, oy, bw, bh, sx, sy) {
  const m = new Uint8Array(W * H);
  for (let y = 0; y < bh; y++) {
    const v = Math.min(rh - 1, Math.max(0, (y + 0.5) * sy - 0.5)), y0 = v | 0, y1 = Math.min(rh - 1, y0 + 1), fy = v - y0;
    for (let x = 0; x < bw; x++) {
      const u = Math.min(rw - 1, Math.max(0, (x + 0.5) * sx - 0.5)), x0 = u | 0, x1 = Math.min(rw - 1, x0 + 1), fx = u - x0;
      const a = (wert(x0, y0) * (1 - fx) + wert(x1, y0) * fx) * (1 - fy) + (wert(x0, y1) * (1 - fx) + wert(x1, y1) * fx) * fy;
      m[(y + oy) * W + x + ox] = Math.min(255, Math.max(0, a));
    }
  }
  return m;
}

// ------------------------------------------------------------------ antippen, wischen und im Video verfolgen
const R = 256, K = 96;                                      // Raster der Masken und der Bewegungsmessung

/** Lange Bilder in Fenstern betrachten: So bleibt die Figur für das Modell groß genug. box: x0, y0, x1, y1 */
function fensterFuer([x0, y0, x1, y1]) {
  const passt = ([a, b, c, d]) => x0 >= a && y0 >= b && x1 <= a + c && y1 <= b + d;
  const da = teileListe.find((t) => passt(t.fenster));       // ein gemeinsames Fenster spart im Video viel Zeit
  if (da) return da.fenster;
  const quer = W >= H, kurz = Math.min(W, H), lang = Math.max(W, H), L = Math.min(lang, Math.round(kurz * 1.25));
  const s = Math.round(Math.min(lang - L, Math.max(0, (quer ? x0 + x1 : y0 + y1) / 2 - L / 2)));
  const f = quer ? [s, 0, L, H] : [0, s, W, L];
  return passt(f) ? f : [0, 0, W, H];
}

const freigeben = async () => { const s = sitzung.figuren_u8; sitzung.figuren_u8 = null; await s?.release(); };   // das Handy hat wenig Speicher

/** Kleine Fassung des Fensters für die Bewegungsmessung. */
function kleinbild(i, [ox, oy, bw, bh]) {
  const c = new OffscreenCanvas(K, K), g = c.getContext("2d", { willReadFrequently: true });
  g.imageSmoothingQuality = "high"; g.drawImage(leinwand(bilder[i], W, H), ox, oy, bw, bh, 0, 0, K, K);
  return g.getImageData(0, 0, K, K).data;
}

async function einbetten(i, f) {
  const key = `${i}:${f}`;
  if (einb.has(key)) return einb.get(key);
  const s = await lade("vision_encoder_quantized", "Auswahl-Modell", true);
  const [ox, oy, bw, bh] = f, c = new OffscreenCanvas(GROSS, GROSS), g = c.getContext("2d", { willReadFrequently: true }), q = leinwand(bilder[i], W, H);
  g.drawImage(q, ox, oy, bw, bh, 0, 0, GROSS, GROSS);
  const d = g.getImageData(0, 0, GROSS, GROSS).data, N = GROSS * GROSS, x = new Float32Array(3 * N);
  const M = [0.485, 0.456, 0.406], S = [0.229, 0.224, 0.225];
  for (let k = 0; k < 3; k++) for (let p = 0; p < N; p++) x[k * N + p] = (d[p * 4 + k] / 255 - M[k]) / S[k];
  const e = { ...await s.run({ pixel_values: new ort.Tensor("float32", x, [1, 3, GROSS, GROSS]) }) };
  if (einb.size > 3) einb.delete(einb.keys().next().value);
  einb.set(key, e);
  return e;
}

/** Lose Fetzen weglassen (Flügelteile der Nachbarfigur): Es bleibt, was einen Anker enthält oder fast daran grenzt. */
function ohneFetzen(x, anker) {
  const l = [], m = new Uint8Array(R * R);
  teile(R, R, (p) => x.m[p] > 0, (t) => l.push(Int32Array.from(t)));
  const rest = l.filter((t) => { if (!t.some(anker)) return true; for (const p of t) m[p] = 255; return false; });
  if (rest.length === l.length) return x;
  const nah = max2d(m, R, R, 3);
  for (const t of rest) if (t.some((p) => nah[p])) for (const p of t) m[p] = 255;
  return { ...x, m, z: x.z.map((v, p) => x.m[p] && !m[p] ? -2 : v) };
}

/** dazu, weg: Punkte im 256er Raster. vorher: Maske im Raster; ohne sie zählt die Sicherheit des Modells. */
async function teilFinden(i, f, dazu, weg, vorher, kleinstes, schon, ganz) {
  const e = await einbetten(i, f), s = await lade("wischen_u8", "Auswahl-Modell"), alle = [...dazu, ...weg], n = alle.length;
  const ein = { input_points: new ort.Tensor("float32", Float32Array.from(alle.flatMap(([x, y]) => [(x + 0.5) * 4, (y + 0.5) * 4])), [1, 1, n, 2]),
    input_labels: new ort.Tensor("int64", BigInt64Array.from(alle, (_, j) => j < dazu.length ? 1n : 0n), [1, 1, n]),
    input_boxes: new ort.Tensor("float32", new Float32Array(0), [1, 0, 4]) };
  for (let j = 0; j < 3; j++) ein[`image_embeddings.${j}`] = e[`image_embeddings.${j}`];
  const aus = await s.run(ein), iou = aus.iou_scores.data;
  const l = [0, 1, 2].map((k) => { const z = weich(aus.pred_masks.data.subarray(k * R * R, (k + 1) * R * R), R, R, 1.2); return { z, m: Uint8Array.from(z, (v) => v > 0 ? 255 : 0), iou: iou[k] }; });
  if (vorher) {
    for (const x of l) x.gleich = gleichheit(x.m, vorher);
    let b = l.reduce((a, x) => x.gleich > a.gleich ? x : a);
    // Ganze Figur gewischt: auch weiter die ganze Figur nehmen. Sonst gehen Flügel verloren, die im Bild davor nur halb erkannt waren.
    if (ganz && l[2].gleich > Math.max(0.5, b.gleich - 0.25)) b = l[2];
    return ohneFetzen(b, (p) => vorher[p] > 0);
  }
  const best = Math.max(...l.map((x) => x.iou)), da = l.filter((x) => x.m.some(Boolean));
  if (!da.length) return null;
  const gewischt = new Set(dazu.map(([X, Y]) => Math.min(R - 1, Y | 0) * R + Math.min(R - 1, X | 0)));
  if (!kleinstes) {                                          // Ausgabe 2 ist auf „ganze Figur samt Flügeln“ trainiert
    const deckt = (x) => dazu.filter(([X, Y]) => x.m[Math.min(R - 1, Y | 0) * R + Math.min(R - 1, X | 0)]).length / dazu.length;
    const neu = (x) => { let a = 0, g = 0; for (let p = 0; p < x.m.length; p++) if (x.m[p]) { g++; if (!schon?.[p]) a++; } return g ? a / g : 0; };
    if (l[2].iou > best * 0.7 && deckt(l[2]) >= 0.6 && (!schon || neu(l[2]) > 0.04)) return { ...ohneFetzen(l[2], (p) => gewischt.has(p)), ganz: true };
    // Nachbessern: Die Figur ist schon da, gewischt wurde über ein fehlendes Stück.
    const teil = da.filter((x) => deckt(x) >= 0.6);
    if (teil.length) return teil.reduce((a, x) => x.iou > a.iou ? x : a);
  }
  if (kleinstes) { const groesse = (x) => x.m.reduce((a, v) => a + (v ? 1 : 0), 0); return da.filter((x) => x.iou > best * 0.6).reduce((a, x) => groesse(x) < groesse(a) ? x : a, da.reduce((a, x) => x.iou > a.iou ? x : a)); }
  return da.reduce((a, x) => x.iou > a.iou ? x : a);
}
/** Raster → Maske in Bildgröße; weiche Kante aus den Modellwerten. */
const alsMaske = (z, [ox, oy, bw, bh]) => hole((X, Y) => 127.5 + z[Y * R + X] * 400, R, R, ox, oy, bw, bh, R / bw, R / bh);
function alsRaster(maske, [ox, oy, bw, bh]) {
  const m = new Uint8Array(R * R);
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) m[y * R + x] = maske[Math.min(H - 1, Math.floor(oy + (y + 0.5) * bh / R)) * W + Math.min(W - 1, Math.floor(ox + (x + 0.5) * bw / R))] > 127 ? 255 : 0;
  return m;
}

/** Alle Teile vom Bild i-1 ins Bild i mitnehmen. */
async function verfolgen(liste, i, kleinVorher) {
  const jetzt = new Map();
  for (const t of liste) {
    const key = String(t.fenster), a = kleinVorher.get(key);
    if (!jetzt.has(key)) jetzt.set(key, kleinbild(i, t.fenster));
    const mk = new Uint8Array(K * K);
    for (let y = 0; y < K; y++) for (let x = 0; x < K; x++) mk[y * K + x] = t.raster[Math.floor((y + 0.5) * R / K) * R + Math.floor((x + 0.5) * R / K)];
    const [dx, dy] = a ? bewegung(a, jetzt.get(key), mk, K) : [0, 0];
    t.weg = [t.weg[0] + dx * R / K, t.weg[1] + dy * R / K];
    t.vorn = schieben(t.raster, R, R, Math.round(dx * R / K), Math.round(dy * R / K));
  }
  await pruefeHalt();
  const ganz = liste.some((t) => t.selbst) ? await findeSelbst(i) : null;
  for (const t of liste) {
    await pruefeHalt();
    if (t.selbst) {                                          // neu gesucht; nur was zur Figur im vorigen Bild passt
      const nah = max2d(t.vorn, R, R, 20), neu = alsRaster(ganz, t.fenster).map((x, p) => nah[p] ? x : 0);
      if (gleichheit(neu, t.vorn) > 0.55) {
        const [ox, oy, bw, bh] = t.fenster;
        t.raster = neu; t.punkte = innenpunkte(neu, R, R, 8); t.weg = [0, 0];
        t.maske = ganz.map((x, p) => { const X = Math.floor((p % W - ox) * R / bw), Y = Math.floor(((p / W | 0) - oy) * R / bh); return X >= 0 && Y >= 0 && X < R && Y < R && nah[Y * R + X] ? x : 0; });
        continue;
      }
    }
    const v = t.vorn, drin = (x, y) => x >= 0 && y >= 0 && x < R && y < R && v[(y | 0) * R + (x | 0)];
    let p = t.punkte.map(([x, y]) => [x + t.weg[0], y + t.weg[1]]).filter(([x, y]) => drin(x, y));
    if (p.length < 3) p = innenpunkte(v, R, R, 8);
    if (!p.length) { t.raster = v; t.maske = new Uint8Array(W * H); continue; }   // aus dem Bild gelaufen
    const nah = liste.filter((o) => o.dazu === t.dazu && String(o.fenster) === String(t.fenster));
    const q = aussenpunkte(v, R, R).filter(([x, y]) => !nah.some((o) => o.vorn[y * R + x]));
    const suche = (dazu, weg) => teilFinden(i, t.fenster, dazu, weg, v, false, null, t.ganz), l = [await suche(p, q)];
    if (l[0].gleich < 0.9) { l.push(await suche(p, [])); l.push(await suche(innenpunkte(v, R, R, 8), q)); }
    const best = l.reduce((a, x) => x.gleich > a.gleich ? x : a), z = best.gleich > 0.5 ? best : null;
    t.raster = z ? z.m : v;
    t.maske = z ? alsMaske(z.z, t.fenster) : alsMaske(Float32Array.from(v, (x) => x ? 2 : -2), t.fenster);
  }
}

function zusammen(liste) {
  const m = new Uint8Array(W * H);
  for (const t of liste) if (t.dazu) for (let i = 0; i < m.length; i++) if (t.maske[i] > m[i]) m[i] = t.maske[i];
  for (const t of liste) if (!t.dazu) for (let i = 0; i < m.length; i++) m[i] = Math.min(m[i], 255 - t.maske[i]);
  return glaetten(m, W, H);
}
const zeige = () => { const m = zusammen(teileListe); postMessage({ art: "maske", maske: m, w: W, h: H, teile: teileListe.length }, [m.buffer]); };

const befehle = {
  async gif({ id, daten }) {
    try {
      const e = einzelbilder(daten), l = [], c = new OffscreenCanvas(KANTE, KANTE), g = c.getContext("2d", { willReadFrequently: true });
      for (const b of e.bilder) {
        g.clearRect(0, 0, KANTE, KANTE); g.drawImage(await createImageBitmap(new Blob([b], { type: "image/webp" })), 0, 0);
        l.push(g.getImageData(0, 0, KANTE, KANTE).data);
      }
      postMessage({ art: "gif", id, gif: gif(l, KANTE, KANTE, e.ms) });
    } catch (e) { console.error(e); postMessage({ art: "gif", id, gif: null }); }
  },
  bild({ daten, w, h }) { bilder = [daten]; W = w; H = h; teileListe = []; einb.clear(); zeige(); },
  async selbst() {
    melde("Figur wird gesucht", 0);
    const m = await findeSelbst(0); await freigeben();
    const neu = [], alt = teileListe.filter((t) => !t.selbst);
    let gross = 0;
    teile(W, H, (i) => m[i] > 127, (l) => { if (l.length > W * H * 0.003) neu.push(Int32Array.from(l)); gross = Math.max(gross, l.length); });
    teileListe = alt;
    for (const l of neu.filter((x) => x.length > gross * 0.05).sort((a, b) => b.length - a.length).slice(0, 6)) {
      const maske = new Uint8Array(W * H), b = [W, H, 0, 0];
      for (const i of l) { const x = i % W, y = (i / W) | 0; maske[i] = m[i]; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
      const f = fensterFuer(b), raster = alsRaster(maske, f);
      teileListe.push({ dazu: true, selbst: true, fenster: f, maske, raster, punkte: innenpunkte(raster, R, R, 8) });
    }
    if (!neu.length) postMessage({ art: "fehler", meldung: "Ich habe keine Figur gefunden. Wische bitte selbst darüber." });
    zeige();
  },
  async wisch({ spur, dazu }) {
    melde("Figur wird erkannt", 0);
    const p = spur.map(([x, y]) => [Math.min(W - 1, Math.max(0, x * W)), Math.min(H - 1, Math.max(0, y * H))]), xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    const f = fensterFuer([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
    const punkte = p.map(([x, y]) => [Math.min(R - 1, (x - f[0]) * R / f[2]), Math.min(R - 1, (y - f[1]) * R / f[3])]);
    const schon = dazu && teileListe.length ? alsRaster(zusammen(teileListe), f) : null;
    const z = await teilFinden(0, f, punkte, [], null, !dazu, schon);
    if (z) teileListe.push({ dazu, ganz: z.ganz, fenster: f, punkte, raster: z.m, maske: alsMaske(z.z, f) });
    else postMessage({ art: "fehler", meldung: "Da habe ich nichts erkannt. Wische noch einmal über die Figur." });
    zeige();
  },
  zurueck() { teileListe.pop(); zeige(); },
  async machen({ folge, fps, text, rand, mitRauch, symbole }) {
    halt = false;
    if (!teileListe.some((t) => t.dazu)) throw new Error("Wische zuerst über das, was auf den Sticker soll.");
    if (folge) { bilder = folge; einb.clear(); }
    const n = bilder.length;
    if (symbole && n > 1) { melde("Symbole werden entfernt", 0.02); await luft(); ohneSymbole(bilder, W, H); einb.clear(); }
    const liste = teileListe.map((t) => ({ ...t, weg: [0, 0] })), masken = [];
    let klein = new Map();
    // Teile unter den Symbolen neu bestimmen: Die Auswahl entstand noch mit Symbolen im Bild.
    const rechts = (m) => m.some((v, p) => v > 127 && p % W > W * 0.85);
    if (symbole && n > 1) for (const t of liste) {
      if (!rechts(t.maske)) continue;
      const z = await teilFinden(0, t.fenster, t.punkte, [], t.raster, false, null, t.ganz);
      if (z.gleich > 0.5) { t.raster = z.m; t.maske = alsMaske(z.z, t.fenster); }
    }
    for (let i = 0; i < n; i++) {
      if (i) await verfolgen(liste, i, klein);
      if (n > 1) klein = new Map(liste.map((t) => [String(t.fenster), kleinbild(i, t.fenster)]));
      einb.clear();
      masken.push(zusammen(liste));
      melde(n > 1 ? `Ausschneiden: Bild ${i + 1} von ${n}` : "Ausschneiden", 0.05 + 0.75 * (i + 1) / n);
      await pruefeHalt();
    }
    await freigeben();
    let schwaden = null, hinweis = "";
    if (mitRauch && n > 1) {
      melde("Rauch wird abgetrennt", 0.82); await luft();
      const f = Math.min(1, 420 / Math.max(W, H)), w = Math.round(W * f), h = Math.round(H * f);
      const klein = (d) => { const c = new OffscreenCanvas(w, h), g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(leinwand(d, W, H), 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
      const alsBild = (m) => { const d = new Uint8ClampedArray(W * H * 4); for (let p = 0; p < m.length; p++) { d[p * 4] = m[p]; d[p * 4 + 3] = 255; } return d; };
      const mk = masken.map((m) => { const d = klein(alsBild(m)), o = new Uint8Array(w * h); for (let p = 0; p < o.length; p++) o[p] = d[p * 4]; return o; });
      const r = rauch(bilder.map(klein), mk, w, h);
      if (r) schwaden = r.map((d) => leinwand(d, w, h));
      else hinweis = "Rauch ließ sich nicht abtrennen. Dafür muss die Kamera stillstehen.";
    }
    melde("Sticker wird gezeichnet", 0.86); await luft();
    const fertig = zeichnen(masken, schwaden, text, rand);
    const aus = await speichern(fertig, fps);
    const symbol = new OffscreenCanvas(96, 96);
    symbol.getContext("2d").drawImage(leinwand(fertig[0], KANTE, KANTE), 0, 0, 96, 96);
    const png = new Uint8Array(await (await symbol.convertToBlob({ type: "image/png" })).arrayBuffer());
    if (n > 1) bilder = bilder.slice(0, 1);
    postMessage({ art: "fertig", ...aus, symbol: png, hinweis });
  },
};

// ------------------------------------------------------------------ zeichnen und speichern
function zeichnen(masken, schwaden, text, rand) {
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  const merke = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  for (const m of masken) for (let p = 0; p < m.length; p++) if (m[p] > 60) merke(p % W, (p / W) | 0);
  if (schwaden) for (const c of schwaden) {
    const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    for (let p = 0; p < d.length / 4; p++) if (d[p * 4 + 3] > 70) merke(Math.round((p % c.width) * W / c.width), Math.round(((p / c.width) | 0) * H / c.height));
  }
  if (x1 <= x0) throw new Error("Es ist keine Figur ausgewählt.");
  const luftRand = (rand ? 8 : 0) + 8, unten = text ? 86 : 0, bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const f = Math.min((KANTE - 2 * luftRand) / bw, (KANTE - 2 * luftRand - unten) / bh), nw = bw * f, nh = bh * f;
  const ox = (KANTE - nw) / 2, oy = luftRand + (KANTE - 2 * luftRand - unten - nh) / 2, N = KANTE * KANTE;
  const setze = (c) => { const z = new OffscreenCanvas(KANTE, KANTE), g = z.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; const s = c.width / W; g.drawImage(c, x0 * s, y0 * s, bw * s, bh * s, ox, oy, nw, nh); return g.getImageData(0, 0, KANTE, KANTE).data; };
  const schild = text ? schrift(text) : null;
  return masken.map((m, i) => {
    const mb = new Uint8ClampedArray(W * H * 4);
    for (let p = 0; p < m.length; p++) mb[p * 4 + 3] = m[p];
    const farbe = setze(leinwand(bilder[i], W, H)), ma = setze(leinwand(mb, W, H)), a = new Float32Array(N), hart = new Uint8Array(N);
    for (let p = 0; p < N; p++) { a[p] = Math.min(1, Math.max(0, (ma[p * 4 + 3] / 255 - 0.4) / 0.45)); hart[p] = a[p] > 0.4 ? 255 : 0; }
    let r = null;
    if (rand) { r = weich(max2d(hart, KANTE, KANTE, 4), KANTE, KANTE, 2.5); for (let p = 0; p < N; p++) r[p] = Math.min(1, Math.max(0, (r[p] / 255 - 0.2) / 0.3)); }
    const s = schwaden ? setze(schwaden[i]) : null;
    let saum = null;
    if (s) { const sa = new Float32Array(N); for (let p = 0; p < N; p++) sa[p] = s[p * 4 + 3] / 255; saum = weich(sa, KANTE, KANTE, 2.2); }
    const out = new Uint8ClampedArray(N * 4);
    for (let p = 0; p < N; p++) {
      let R = 0, G = 0, B = 0, A = 0;                        // vormultipliziert, von hinten nach vorn
      const auf = (cr, cg, cb, al) => { R = cr * al + R * (1 - al); G = cg * al + G * (1 - al); B = cb * al + B * (1 - al); A = al + A * (1 - al); };
      if (s) { auf(150, 95, 165, Math.max(0, saum[p] - s[p * 4 + 3] / 510) * 0.5); auf(s[p * 4], s[p * 4 + 1], s[p * 4 + 2], Math.round(s[p * 4 + 3] / 16) / 16); }
      if (r) auf(255, 255, 255, r[p]);
      auf(farbe[p * 4], farbe[p * 4 + 1], farbe[p * 4 + 2], a[p]);
      if (schild) { const q = schild[p * 4 + 3] / 255; if (q) auf(schild[p * 4], schild[p * 4 + 1], schild[p * 4 + 2], q); }
      if (A > 0.02) { out[p * 4] = R / A; out[p * 4 + 1] = G / A; out[p * 4 + 2] = B / A; out[p * 4 + 3] = A * 255; }
    }
    return out;
  });
}

function schrift(t) {
  const c = new OffscreenCanvas(KANTE, KANTE), g = c.getContext("2d");
  let s = 72;
  const setze = () => { g.font = `bold ${s}px "Chalkboard SE", "Comic Sans MS", "Arial Rounded MT Bold", sans-serif`; };
  for (setze(); s > 18 && g.measureText(t).width > KANTE - 36; s -= 2) setze();
  g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
  g.lineWidth = Math.max(8, s / 4); g.strokeStyle = "#1e192d"; g.fillStyle = "#fff";
  g.strokeText(t, KANTE / 2, KANTE - 46); g.fillText(t, KANTE / 2, KANTE - 46);
  return g.getImageData(0, 0, KANTE, KANTE).data;
}

const VORGABE = { quality: 75, target_size: 0, target_PSNR: 0, method: 4, sns_strength: 50, filter_strength: 60, filter_sharpness: 0, filter_type: 1,
  partitions: 0, segments: 4, pass: 1, show_compressed: 0, preprocessing: 0, autofilter: 0, partition_limit: 0, alpha_compression: 1, alpha_filtering: 1,
  alpha_quality: 100, lossless: 0, exact: 0, image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0, near_lossless: 100, use_delta_palette: 0, use_sharp_yuv: 0 };

async function speichern(fertig, fps) {
  webp ||= await webpModul({ locateFile: (p) => new URL(`./vendor/${p}`, import.meta.url).href });
  const kodiere = (d, q, aq) => new Uint8Array(webp.encode(d, KANTE, KANTE, { ...VORGABE, quality: q, alpha_quality: aq }));
  if (fertig.length === 1) {
    for (const q of [92, 80, 65, 45, 25, 8]) { const b = kodiere(fertig[0], q, 100); if (b.length <= MAX_BILD) return { sticker: b, bewegt: false }; }
    throw new Error("Der Sticker wird zu groß für WhatsApp.");
  }
  const plan = [[1, 55, 80], [1, 35, 60], [1, 20, 60], [1, 10, 50], [1.35, 18, 60], [1.35, 8, 45], [2, 15, 50], [2, 5, 30]];
  for (const [jedes, q, aq] of plan) {
    const wahl = fertig.filter((_, i) => Math.floor(i / jedes) !== Math.floor((i - 1) / jedes) || !i);
    const probe = [0, 0.5, 0.9].map((x) => kodiere(wahl[Math.floor(x * wahl.length)], q, aq).length);   // erst schätzen
    if (Math.max(...probe) * 0.8 * wahl.length > MAX_BEWEGT * 1.15 && (probe[0] + probe[1] + probe[2]) / 3 * wahl.length > MAX_BEWEGT * 1.1) continue;
    const l = [];
    for (let i = 0; i < wahl.length; i++) { l.push(kodiere(wahl[i], q, aq)); melde("Sticker wird gespeichert", 0.88 + 0.12 * i / wahl.length); await pruefeHalt(); }
    const b = animation(l, KANTE, KANTE, Math.round(1000 * fertig.length / wahl.length / fps));
    if (b.length <= MAX_BEWEGT) return { sticker: b, bewegt: true };
  }
  throw new Error("Das Stück ist zu lang für WhatsApp. Wähle ein kürzeres.");
}

let reihe = Promise.resolve();
onmessage = ({ data }) => {
  if (data.befehl === "abbrechen") { halt = true; return; }
  reihe = reihe.then(() => befehle[data.befehl](data)).catch((e) => {
    freigeben();
    if (e.message === "ABBRUCH") { bilder = bilder.slice(0, 1); einb.clear(); postMessage({ art: "abgebrochen" }); }
    else { console.error(e); postMessage({ art: "fehler", meldung: /memory|allocat/i.test(e.message || "") ? "Das Handy hat zu wenig freien Speicher. Schließe andere Apps und Tabs." : e.message || String(e) }); }
  });
};
