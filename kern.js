// Reine Rechenfunktionen ohne Browser-Abhängigkeit: Masken, Rauch, WebP-Animation, Paketdatei.

export function max2d(m, w, h, r) {                       // Vergrößern (quadratisch, getrennt nach Achsen)
  return kante(m, w, h, r, Math.max, 0);
}
export function min2d(m, w, h, r) {
  return kante(m, w, h, r, Math.min, 255);
}
function kante(m, w, h, r, f, leer) {                      // van Herk: Aufwand unabhängig vom Radius
  const g = 2 * r + 1, a = new Uint8Array(w * h), b = new Uint8Array(w * h);
  const zeile = (ein, aus, ort, st, n) => {
    const l = n + 2 * r, v = new Uint8Array(l).fill(leer), z = new Uint8Array(l);
    for (let i = 0; i < n; i++) v[i + r] = ein[ort + i * st];
    z.set(v);
    for (let i = 1; i < l; i++) if (i % g) v[i] = f(v[i], v[i - 1]);
    for (let i = l - 2; i >= 0; i--) if ((i + 1) % g) z[i] = f(z[i], z[i + 1]);
    for (let i = 0; i < n; i++) aus[ort + i * st] = f(z[i], v[i + 2 * r]);
  };
  for (let y = 0; y < h; y++) zeile(m, a, y * w, 1, w);
  for (let x = 0; x < w; x++) zeile(a, b, x, w, h);
  return b;
}

export function weich(src, w, h, s) {                      // Gauß, Rand wird fortgesetzt
  const r = Math.ceil(3 * s), k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-i * i / (2 * s * s));
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0;
    for (let i = -r; i <= r; i++) v += k[i + r] * src[y * w + Math.min(w - 1, Math.max(0, x + i))];
    a[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = 0;
    for (let i = -r; i <= r; i++) v += k[i + r] * a[Math.min(h - 1, Math.max(0, y + i)) * w + x];
    b[y * w + x] = v;
  }
  return b;
}

/** Zusammenhängende Teile von ja(i): ruft teil(liste, beruehrtRand) für jedes auf. */
export function teile(w, h, ja, teil) {
  const da = new Uint8Array(w * h), stapel = new Int32Array(w * h);
  for (let s = 0; s < w * h; s++) {
    if (da[s] || !ja(s)) continue;
    let n = 1, i = 0, rand = false;
    stapel[0] = s; da[s] = 1;
    while (i < n) {
      const p = stapel[i++], x = p % w, y = (p - x) / w;
      if (!x || !y || x === w - 1 || y === h - 1) rand = true;
      for (const q of [x ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q >= 0 && !da[q] && ja(q)) { da[q] = 1; stapel[n++] = q; }
      }
    }
    teil(stapel.subarray(0, n), rand);
  }
}

/** Fugen zwischen angetippten Teilen schließen, kleine Löcher füllen, lose Krümel entfernen. */
export function glaetten(m, w, h) {
  const zu = min2d(max2d(m, w, h, 2), w, h, 2);
  for (let i = 0; i < zu.length; i++) zu[i] = Math.max(zu[i], m[i]);
  const loch = w * h * 0.0006, kruemel = w * h * 0.0006;
  teile(w, h, (i) => zu[i] < 128, (l, rand) => { if (!rand && l.length < loch) for (const i of l) zu[i] = 255; });
  teile(w, h, (i) => zu[i] >= 128, (l) => { if (l.length < kruemel) for (const i of l) zu[i] = 0; });
  return zu;
}

/** n weit auseinander liegende Punkte aus einer Liste [x, y]. */
function verteilt(l, n, erster) {
  const out = [erster], weit = l.map((p) => Math.abs(p[0] - erster[0]) + Math.abs(p[1] - erster[1]));
  while (out.length < n) {
    let b = 0;
    for (let i = 1; i < l.length; i++) if (weit[i] > weit[b]) b = i;
    out.push(l[b]);
    for (let i = 0; i < l.length; i++) weit[i] = Math.min(weit[i], Math.abs(l[i][0] - l[b][0]) + Math.abs(l[i][1] - l[b][1]));
  }
  return out;
}
const punkte = (ja, w) => { const l = []; for (let i = 0; i < ja.length; i++) if (ja[i]) l.push([i % w, (i / w) | 0]); return l; };

/** Punkte tief in der Maske: „das gehört dazu“. */
export function innenpunkte(m, w, h, n = 8) {
  for (const r of [4, 2, 1, 0]) {
    const l = punkte(r ? min2d(m, w, h, r) : m, w);
    if (l.length < n) continue;
    const mx = l.reduce((a, p) => a + p[0], 0) / l.length, my = l.reduce((a, p) => a + p[1], 0) / l.length;
    const weg = (p) => Math.abs(p[0] - mx) + Math.abs(p[1] - my);
    return verteilt(l, n, l.reduce((a, p) => weg(p) < weg(a) ? p : a));
  }
  return [];
}
/** Punkte knapp außerhalb: „das gehört nicht dazu“. Ohne sie wächst die Auswahl im Video in die Umgebung. */
export function aussenpunkte(m, w, h, n = 8, r = 15) {
  const a = max2d(m, w, h, r), b = max2d(m, w, h, r - 2), l = punkte(a.map((v, i) => v && !b[i] ? 1 : 0), w);
  return l.length < n ? [] : verteilt(l, n, l[0]);
}

/** Wohin hat sich der maskierte Teil bewegt? a, b: RGBA n × n, m: Maske n × n → [dx, dy] in Pixeln. */
export function bewegung(a, b, m, n, weite = 16) {
  const alle = punkte(m, n);
  if (alle.length < 8) return [0, 0];
  const st = Math.max(1, Math.floor(alle.length / 250)), l = alle.filter((_, i) => i % st === 0);
  let best = Infinity, wo = [0, 0];
  for (let dy = -weite; dy <= weite; dy++) for (let dx = -weite; dx <= weite; dx++) {
    let s = 0, z = 0;
    for (const [x, y] of l) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= n || Y >= n) continue;
      const i = (y * n + x) * 4, j = (Y * n + X) * 4;
      s += Math.min(150, Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2])); z++;
    }
    if (z * 2 < l.length) continue;
    const c = s / z + 0.4 * Math.hypot(dx, dy);
    if (c < best) { best = c; wo = [dx, dy]; }
  }
  return wo;
}
export function schieben(m, w, h, dx, dy) {
  const o = new Uint8Array(w * h);
  for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(w, w - dx); x++) o[(y + dy) * w + x + dx] = m[y * w + x];
  return o;
}

export function gleichheit(a, b) {
  let s = 0, v = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] >= 128, y = b[i] >= 128; if (x && y) s++; if (x || y) v++; }
  return v ? s / v : 0;
}

// ------------------------------------------------------------------ Bildschirmaufnahme: Symbole rechts
/** Weiße, feststehende Zeichen am rechten Rand (Herz, Zahlen …) aus der Umgebung auffüllen. Ändert die Bilder. */
export function ohneSymbole(bilder, w, h) {
  const x0 = Math.floor(w * 0.85), b = w - x0, n = bilder.length;
  if (n < 6) return 0;
  const ruhe = new Uint8Array(b * h), werte = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) {
    werte.length = 0;
    for (const d of bilder) { const i = (y * w + x0 + x) * 4; werte.push(Math.min(d[i], d[i + 1], d[i + 2])); }
    werte.sort((p, q) => p - q);
    ruhe[y * b + x] = werte[Math.floor(n * 0.05)];
  }
  const e = Math.max(1, w / 384), r = Math.round(10 * e), st = Math.max(1, Math.round(2 * e));
  let z = new Uint8Array(b * h), zahl = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) {
    const v = ruhe[y * b + x];
    if (v <= 105) continue;
    werte.length = 0;
    for (let yy = -r; yy <= r; yy += st) for (let xx = -r; xx <= r; xx += st) werte.push(ruhe[Math.min(h - 1, Math.max(0, y + yy)) * b + Math.min(b - 1, Math.max(0, x + xx))]);
    werte.sort((p, q) => p - q);
    if (v - werte[werte.length >> 1] > 45) { z[y * b + x] = 255; zahl++; }
  }
  if (!zahl) return 0;
  z = max2d(z, b, h, Math.round(2 * e));
  for (const d of bilder) {
    const offen = z.slice();
    for (let runde = 0; runde < 60; runde++) {
      const neu = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) {
        if (!offen[y * b + x]) continue;
        let s = 0, c0 = 0, c1 = 0, c2 = 0;
        for (let yy = -2; yy <= 2; yy++) for (let xx = -2; xx <= 2; xx++) {
          const X = x + xx, Y = y + yy;
          if (X < 0 || Y < 0 || X >= b || Y >= h || offen[Y * b + X]) continue;
          const i = (Y * w + x0 + X) * 4, g = 1 / (1 + xx * xx + yy * yy);
          s += g; c0 += g * d[i]; c1 += g * d[i + 1]; c2 += g * d[i + 2];
        }
        if (s > 0.6) neu.push(y * b + x, c0 / s, c1 / s, c2 / s);
      }
      if (!neu.length) break;
      for (let k = 0; k < neu.length; k += 4) {
        const p = neu[k], x = p % b, i = (((p - x) / b) * w + x0 + x) * 4;
        d[i] = neu[k + 1]; d[i + 1] = neu[k + 2]; d[i + 2] = neu[k + 3]; offen[p] = 0;
      }
    }
  }
  return zahl;
}

// ------------------------------------------------------------------ Rauch
/** Helle, halb durchsichtige Schwaden vom Hintergrund trennen. bilder: RGBA, masken: Figur 0–255, alles w × h.
 *  → je Bild RGBA oder null (nichts gefunden oder Kamera bewegt sich). */
export function rauch(bilder, masken, w, h) {
  const n = bilder.length, N = w * h;
  if (n < 10) return null;
  const frei = masken.map((m) => max2d(m, w, h, 3)), grund = new Float32Array(N * 3), k = Math.max(2, Math.floor(n / 6));
  const abw = [];
  for (let p = 0; p < N; p++) {
    const l = [];
    for (let i = 0; i < n; i++) { const d = bilder[i], q = p * 4; l.push([(d[q] + d[q + 1] + d[q + 2]) / 3 + (frei[i][p] > 76 ? 999 : 0), i]); }
    l.sort((a, b) => a[0] - b[0]);
    for (let j = 1; j <= k; j++) for (let c = 0; c < 3; c++) grund[p * 3 + c] += bilder[l[j][1]][p * 4 + c] / k;
    if (p % 7 === 0) for (let i = 0; i < n; i += 3) if (frei[i][p] < 76) {
      abw.push((Math.abs(bilder[i][p * 4] - grund[p * 3]) + Math.abs(bilder[i][p * 4 + 1] - grund[p * 3 + 1]) + Math.abs(bilder[i][p * 4 + 2] - grund[p * 3 + 2])) / 3);
    }
  }
  abw.sort((a, b) => a - b);
  if (!abw.length || abw[abw.length >> 1] > 9) return null;
  const plus = (i, p) => frei[i][p] > 76 ? 0 : Math.min(...[0, 1, 2].map((c) => bilder[i][p * 4 + c] - grund[p * 3 + c]));
  const probe = [];
  for (let i = 0; i < n; i++) for (let p = i % 3; p < N; p += 3) probe.push(plus(i, p));
  probe.sort((a, b) => a - b);
  const grenze = Math.max(25, probe[Math.floor(probe.length * 0.995)]);
  if (probe[Math.floor(probe.length * 0.9995)] <= 25) return null;
  const f = [0, 0, 0]; let zahl = 0;
  for (let i = 0; i < n; i++) for (let p = 0; p < N; p += 2) if (plus(i, p) >= grenze) { zahl++; for (let c = 0; c < 3; c++) f[c] += bilder[i][p * 4 + c]; }
  if (!zahl) return null;
  for (let c = 0; c < 3; c++) f[c] /= zahl;
  const heller = (255 - Math.max(...f)) * 0.8;
  for (let c = 0; c < 3; c++) f[c] += heller;
  let oben = h, unten = 0;
  for (const m of masken) for (let p = 0; p < N; p++) if (m[p] > 127) { const y = (p / w) | 0; if (y < oben) oben = y; if (y > unten) unten = y; }
  const mitte = unten > oben ? (oben + unten) >> 1 : h;     // Rauch steigt: unterhalb der Figurenmitte ist es keiner
  let summe = 0;
  const out = bilder.map((d, i) => {
    let a = new Float32Array(N);
    for (let p = 0; p < N; p++) {
      let z = 0, v2 = 0;
      for (let c = 0; c < 3; c++) { const v = f[c] - grund[p * 3 + c]; z += (d[p * 4 + c] - grund[p * 3 + c]) * v; v2 += v * v; }
      a[p] = Math.min(1, Math.max(0, z / Math.max(2500, v2)));
    }
    a = weich(a, w, h, 0.8);
    const eng = max2d(masken[i], w, h, 1), kern = new Uint8Array(N);
    for (let p = 0; p < N; p++) {
      a[p] = p >= mitte * w || eng[p] > 127 ? 0 : Math.max(0, (a[p] - 0.055) / 0.945);
      if (a[p] > 0.1) kern[p] = 255;
    }
    const gross = max2d(kern, w, h, 2), bleibt = new Float32Array(N);
    teile(w, h, (p) => gross[p] > 0, (l) => { if (l.length >= N * 0.0014) for (const p of l) bleibt[p] = 1; });
    const sanft = weich(bleibt, w, h, 1.5), rgba = new Uint8ClampedArray(N * 4);
    for (let p = 0; p < N; p++) {
      const y = (p / w) | 0, t = Math.min(1, Math.max(0, (y - 0.02 * h) / (0.12 * h)));
      const s = a[p] * sanft[p] * t * t * (3 - 2 * t), g = Math.max(0.3, s);
      for (let c = 0; c < 3; c++) rgba[p * 4 + c] = Math.min(255, Math.max(0, (d[p * 4 + c] - (1 - s) * grund[p * 3 + c]) / g)) * 0.55 + f[c] * 0.45;
      rgba[p * 4 + 3] = s * 255;
      if (s > 0.2) summe++;
    }
    return rgba;
  });
  return summe / (n * N) < 0.0005 ? null : out;
}

// ------------------------------------------------------------------ Dateien
const text = (s) => new TextEncoder().encode(s);
const kette = (l) => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of l) { o.set(x, p); p += x.length; } return o; };
const zahl = (v, n) => Uint8Array.from({ length: n }, (_, i) => (v / 2 ** (8 * i)) & 255);
const block = (name, inhalt) => kette([text(name), zahl(inhalt.length, 4), inhalt, new Uint8Array(inhalt.length % 2)]);

function stuecke(webp) {                                   // ALPH und VP8/VP8L eines Einzelbildes
  const out = [], v = new DataView(webp.buffer, webp.byteOffset, webp.byteLength);
  for (let p = 12; p + 8 <= webp.length;) {
    const name = String.fromCharCode(...webp.subarray(p, p + 4)), n = v.getUint32(p + 4, true);
    if (["ALPH", "VP8 ", "VP8L"].includes(name)) out.push(block(name, webp.subarray(p + 8, p + 8 + n)));
    p += 8 + n + (n % 2);
  }
  return kette(out);
}

/** Einzelne WebP-Bilder zu einer Endlosschleife verbinden. */
export function animation(bilder, w, h, ms) {
  const vp8x = block("VP8X", kette([Uint8Array.of(0x12, 0, 0, 0), zahl(w - 1, 3), zahl(h - 1, 3)]));
  const anim = block("ANIM", new Uint8Array(6));            // Hintergrund durchsichtig, 0 = endlos
  const teil = bilder.map((b) => block("ANMF", kette([new Uint8Array(6), zahl(w - 1, 3), zahl(h - 1, 3), zahl(ms, 3), Uint8Array.of(2), stuecke(b)])));
  const rest = kette([text("WEBP"), vp8x, anim, ...teil]);
  return kette([text("RIFF"), zahl(rest.length, 4), rest]);
}

/** Unsere Animation wieder in Einzelbilder zerlegen → { ms, bilder: [WebP, …] } */
export function einzelbilder(webp) {
  const v = new DataView(webp.buffer, webp.byteOffset, webp.byteLength), out = [];
  let ms = 125;
  for (let p = 12; p + 8 <= webp.length;) {
    const n = v.getUint32(p + 4, true);
    if (String.fromCharCode(...webp.subarray(p, p + 4)) === "ANMF") {
      const k = webp.subarray(p + 8, p + 8 + n);
      ms = k[12] | k[13] << 8 | k[14] << 16;
      const rest = kette([text("WEBP"), block("VP8X", kette([Uint8Array.of(0x10, 0, 0, 0), k.subarray(6, 12)])), k.subarray(16)]);
      out.push(kette([text("RIFF"), zahl(rest.length, 4), rest]));
    }
    p += 8 + n + (n % 2);
  }
  return { ms, bilder: out };
}

// ------------------------------------------------------------------ GIF (für Apps, die kein bewegtes WebP lesen)
const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];

/** 255 Farben nach dem Medianschnitt; → { farben, naechste(r, g, b) } */
function palette(bilder) {
  const zahl32 = new Uint32Array(32768);
  for (const d of bilder) for (let i = 0; i < d.length; i += 12) if (d[i + 3] > 60) zahl32[(d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3]++;
  const alle = [];
  for (let c = 0; c < 32768; c++) if (zahl32[c]) alle.push([c >> 10, c >> 5 & 31, c & 31, zahl32[c]]);
  const kiste = (l) => {
    let achse = 0, breit = -1;
    for (let k = 0; k < 3; k++) { let a = 32, b = -1; for (const c of l) { if (c[k] < a) a = c[k]; if (c[k] > b) b = c[k]; } if (b - a > breit) { breit = b - a; achse = k; } }
    return { l, achse, wert: breit * Math.sqrt(l.reduce((s, c) => s + c[3], 0)) };
  };
  const kisten = [kiste(alle.length ? alle : [[31, 31, 31, 1]])];
  while (kisten.length < 255) {
    const i = kisten.reduce((a, k, j) => k.wert > kisten[a].wert ? j : a, 0), { l, achse, wert } = kisten[i];
    if (wert <= 0) break;
    l.sort((a, b) => a[achse] - b[achse]);
    const halb = l.reduce((s, c) => s + c[3], 0) / 2;
    let s = 0, k = 0;
    while (k < l.length - 1 && (s += l[k][3]) < halb) k++;
    k = Math.min(l.length - 1, Math.max(1, k));
    kisten.splice(i, 1, kiste(l.slice(0, k)), kiste(l.slice(k)));
  }
  const farben = kisten.map(({ l }) => { const n = l.reduce((s, c) => s + c[3], 0); return [0, 1, 2].map((k) => Math.min(255, Math.round(l.reduce((s, c) => s + c[k] * c[3], 0) / n * 255 / 31))); });
  const merk = new Int16Array(32768).fill(-1);
  return { farben, naechste(r, g, b) {
    const c = (r >> 3) << 10 | (g >> 3) << 5 | b >> 3;
    if (merk[c] < 0) { let best = Infinity; farben.forEach((f, i) => { const d = 2 * (f[0] - r) ** 2 + 4 * (f[1] - g) ** 2 + 3 * (f[2] - b) ** 2; if (d < best) { best = d; merk[c] = i; } }); }
    return merk[c];
  } };
}

function lzw(px) {
  const out = [], puffer = [];
  let bits = 0, wert = 0, breite = 9, naechster = 258, tab = new Map();
  const schreib = (c) => { wert |= c << bits; bits += breite; while (bits >= 8) { puffer.push(wert & 255); wert >>>= 8; bits -= 8; } };
  schreib(256);
  let vor = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = vor * 256 + px[i], t = tab.get(k);
    if (t !== undefined) { vor = t; continue; }
    schreib(vor);
    if (naechster < 4096) { tab.set(k, naechster); if (naechster === 1 << breite) breite++; naechster++; }
    else { schreib(256); tab = new Map(); breite = 9; naechster = 258; }
    vor = px[i];
  }
  schreib(vor); schreib(257);
  if (bits) puffer.push(wert & 255);
  for (let i = 0; i < puffer.length; i += 255) { const t = puffer.slice(i, i + 255); out.push(Uint8Array.of(t.length), Uint8Array.from(t)); }
  return kette([Uint8Array.of(8), ...out, Uint8Array.of(0)]);
}

/** bilder: RGBA w × h. GIF kennt nur ganz durchsichtig oder deckend: Kanten werden hart, Rauch wird gepunktet. */
export function gif(bilder, w, h, ms) {
  const pal = palette(bilder), tafel = new Uint8Array(768);
  pal.farben.forEach((f, i) => tafel.set(f, i * 3));
  const teil = [text("GIF89a"), zahl(w, 2), zahl(h, 2), Uint8Array.of(0xf7, 255, 0), tafel, Uint8Array.of(0x21, 0xff, 11), text("NETSCAPE2.0"), Uint8Array.of(3, 1, 0, 0, 0)];
  bilder.forEach((d, n) => {
    const a = new Uint8Array(w * h), px = new Uint8Array(w * h);
    for (let p = 0; p < a.length; p++) a[p] = d[p * 4 + 3];
    const nah = max2d(a, w, h, 3);
    for (let p = 0; p < a.length; p++) {
      const x = p % w, y = (p / w) | 0, schwelle = nah[p] > 235 ? 128 : (BAYER[(y >> 1 & 7) * 8 + (x >> 1 & 7)] + 0.5) * 4;
      px[p] = a[p] >= schwelle && a[p] > 8 ? pal.naechste(d[p * 4], d[p * 4 + 1], d[p * 4 + 2]) : 255;
    }
    const cs = Math.round((n + 1) * ms / 10) - Math.round(n * ms / 10);
    teil.push(Uint8Array.of(0x21, 0xf9, 4, 0b1001), zahl(cs, 2), Uint8Array.of(255, 0, 0x2c, 0, 0, 0, 0), zahl(w, 2), zahl(h, 2), Uint8Array.of(0), lzw(px));
  });
  return kette([...teil, Uint8Array.of(0x3b)]);
}

function crc(d) {
  let c = -1;
  for (const b of d) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return (c ^ -1) >>> 0;
}

/** ZIP ohne Komprimierung (Sticker sind schon komprimiert). dateien: [[name, Uint8Array], …] */
export function zip(dateien) {
  const vorn = [], hinten = [];
  let ort = 0;
  for (const [name, d] of dateien) {
    const n = text(name), kopf = kette([zahl(20, 2), zahl(0x800, 2), zahl(0, 2), zahl(0, 2), zahl(0x5b97, 2), zahl(crc(d), 4), zahl(d.length, 4), zahl(d.length, 4), zahl(n.length, 2), zahl(0, 2)]);
    const lokal = kette([zahl(0x04034b50, 4), kopf, n, d]);
    vorn.push(lokal);
    hinten.push(kette([zahl(0x02014b50, 4), zahl(20, 2), kopf, zahl(0, 2), zahl(0, 2), zahl(0, 2), zahl(0, 4), zahl(ort, 4), n]));
    ort += lokal.length;
  }
  const v = kette(hinten);
  return kette([...vorn, v, zahl(0x06054b50, 4), zahl(0, 4), zahl(dateien.length, 2), zahl(dateien.length, 2), zahl(v.length, 4), zahl(ort, 4), zahl(0, 2)]);
}

/** Paketdatei für Sticker-Apps. WhatsApp verlangt mindestens 3 Sticker, darum werden sie notfalls wiederholt. */
export function paket(name, symbol, sticker) {
  const alle = Array.from({ length: Math.max(3, sticker.length) }, (_, i) => sticker[i % sticker.length]);
  return zip([["title.txt", text(name)], ["author.txt", text("Sticker-Werkstatt")], ["tray.png", symbol],
    ...alle.map((s, i) => [`${String(i + 1).padStart(2, "0")}.webp`, s])]);
}
