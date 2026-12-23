import { paket } from "./kern.js";

const $ = (id) => document.getElementById(id);
const LANG = 800, FPS = 8;
let video = null, w = 0, h = 0, dazu = true, bereit = false, beschaeftigt = false, uhr = 0;
let sticker = [];
const gewaehlt = new Set();

// ------------------------------------------------------------------ Meldungen
let weg = 0;
function sage(t) { $("meldung").textContent = t; $("meldung").hidden = false; clearTimeout(weg); weg = setTimeout(() => { $("meldung").hidden = true; }, 6000); }
function warte(schritt, anteil) { $("warten").hidden = false; $("schritt").textContent = schritt; if (anteil) $("balken").value = anteil; else $("balken").removeAttribute("value"); beschaeftigt = true; }
function fertigGewartet() { $("warten").hidden = true; beschaeftigt = false; wach?.release().catch(() => {}); wach = null; }

let wach = null;                                            // Bildschirm anlassen, solange gerechnet wird
async function wachBleiben() { try { wach = await navigator.wakeLock?.request("screen"); } catch { /* geht nicht überall */ } }

// ------------------------------------------------------------------ Rechner im Hintergrund
let rechner;
function starteRechner() {
  rechner = new Worker("./arbeiter.js", { type: "module" });
  rechner.onerror = (e) => { fertigGewartet(); sage(`Das ging schief: ${e.message || "Die App konnte nicht starten."}`); };
  rechner.onmessage = async ({ data }) => {
    if (data.art === "fortschritt") warte(data.schritt, data.anteil);
    else if (data.art === "maske") { fertigGewartet(); zeigeMaske(data); }
    else if (data.art === "abgebrochen") { fertigGewartet(); sage("Abgebrochen."); }
    else if (data.art === "gif") { const s = sticker.find((x) => x.id === data.id); if (s) { s.gif = data.gif; knoepfe(); } }
    else if (data.art === "fehler") { fertigGewartet(); sage(data.meldung); }
    else if (data.art === "fertig") {                        // erst speichern und zeigen, dann das Wartefenster schließen
      const neu = { id: Date.now(), daten: data.sticker, symbol: data.symbol, bewegt: data.bewegt };
      try { await lager("readwrite", (s) => s.put(neu)); } catch { sage("Der Sticker ist fertig, konnte aber nicht dauerhaft gespeichert werden. Teile ihn am besten gleich."); }
      sticker.unshift(neu); gewaehlt.clear(); gewaehlt.add(neu.id); zeigeSammlung();
      fertigGewartet();
      $("sammlung").scrollIntoView({ behavior: "smooth" });
      sage(data.hinweis || "Dein Sticker ist fertig.");
    }
  };
}

// ------------------------------------------------------------------ Datei lesen
const ereignis = (el, name, ms = 15000) => new Promise((ok, nein) => {
  const t = setTimeout(() => nein(new Error("Das Video reagiert nicht.")), ms);
  el.addEventListener(name, () => { clearTimeout(t); ok(); }, { once: true });
  el.addEventListener("error", () => { clearTimeout(t); nein(new Error("Diese Datei kann das Handy nicht lesen.")); }, { once: true });
});

async function oeffne(datei) {
  if (!datei) return;
  warte("Datei wird geöffnet", 0); bereit = false;
  try {
    if (video) { URL.revokeObjectURL(video.src); video = null; }
    const url = URL.createObjectURL(datei);
    if (datei.type.startsWith("video/") || /\.(mp4|mov|m4v|webm)$/i.test(datei.name)) {
      const v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
      const da = ereignis(v, "loadeddata"); v.load(); await da;
      try { await v.play(); v.pause(); } catch { /* Safari zeigt das Bild auch so */ }
      video = v;
      masse(v.videoWidth, v.videoHeight);
      $("ab").max = Math.max(0, v.duration - 0.5).toFixed(1); $("ab").value = 0;
      zeiten();
    } else {
      const b = new Image();
      b.src = url; await b.decode();
      masse(b.naturalWidth, b.naturalHeight);
      male(b); URL.revokeObjectURL(url);
    }
    $("zeit").hidden = !video;
    for (const e of document.querySelectorAll(".nur-video")) e.hidden = !video;
    if (video) await springe(Number($("ab").value));
    $("start").hidden = true; $("arbeit").hidden = false;
    uebergib();
  } catch (e) { fertigGewartet(); sage(e.message && !/decode/i.test(e.message) ? e.message : "Diese Datei kann das Handy nicht lesen."); }
}

function masse(bw, bh) {
  const f = Math.min(1, LANG / Math.max(bw, bh));
  w = Math.max(16, Math.round(bw * f)); h = Math.max(16, Math.round(bh * f));
  for (const c of [$("vorschau"), $("maske")]) { c.width = w; c.height = h; }
}
const stift = () => $("vorschau").getContext("2d", { willReadFrequently: true });
function male(quelle) { const g = stift(); g.clearRect(0, 0, w, h); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(quelle, 0, 0, w, h); }
const pixel = () => stift().getImageData(0, 0, w, h).data;

async function springe(t) {
  t = Math.min(t, Math.max(0, video.duration - 0.05));
  if (Math.abs(video.currentTime - t) > 0.001) { const da = ereignis(video, "seeked"); video.currentTime = t; await da; }
  male(video);
}

function uebergib() {
  const daten = pixel();
  rechner.postMessage({ befehl: "bild", daten, w, h }, [daten.buffer]);
  bereit = true;
}

// ------------------------------------------------------------------ Auswahl
function zeigeMaske({ maske, teile }) {
  const g = $("maske").getContext("2d"), d = new ImageData(w, h);
  for (let p = 0; p < maske.length; p++) {
    const an = maske[p] > 127, rand = an && (maske[p - 1] < 128 || maske[p + 1] < 128 || maske[p - w] < 128 || maske[p + w] < 128);
    if (rand) d.data.set([255, 111, 174, 255], p * 4);
    else if (!an && teile) d.data.set([18, 12, 34, 175], p * 4);
  }
  g.putImageData(d, 0, 0);
  $("hinweis").textContent = teile ? "Fehlt etwas? Wische noch einmal darüber. Zu viel? Wähle „Weg“ und wische dort."
    : "Wische über eine Figur, von Kopf bis Fuß. Danach über die nächste.";
  $("machen").disabled = !teile; $("zurueck").disabled = !teile;
}
let spur = null;
const ort = (ev) => { const r = $("vorschau").getBoundingClientRect(); return [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height]; };
$("bild").onpointerdown = (ev) => {
  if (!bereit || beschaeftigt || !ev.isPrimary || ev.button) return;
  $("bild").setPointerCapture?.(ev.pointerId); spur = [ort(ev)];
};
$("bild").onpointermove = (ev) => {
  if (!spur) return;
  const p = ort(ev), l = spur.at(-1), g = $("maske").getContext("2d");
  if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 0.01) return;
  g.strokeStyle = dazu ? getComputedStyle(document.documentElement).getPropertyValue("--accent") : "#ffffff"; g.lineWidth = Math.max(w, h) / 45; g.lineCap = "round"; g.globalAlpha = 0.8;
  g.beginPath(); g.moveTo(l[0] * w, l[1] * h); g.lineTo(p[0] * w, p[1] * h); g.stroke(); g.globalAlpha = 1;
  spur.push(p);
};
$("bild").onpointerup = () => {
  if (!spur) return;
  const alle = spur; spur = null;
  // gleichmäßig verteilte Punkte entlang der Spur; ein Tipp ist ein einzelner Punkt
  const lang = [0];
  for (let i = 1; i < alle.length; i++) lang.push(lang[i - 1] + Math.hypot(alle[i][0] - alle[i - 1][0], alle[i][1] - alle[i - 1][1]));
  const n = Math.max(1, Math.min(10, Math.round(lang.at(-1) / 0.04)));
  const punkte = Array.from({ length: n }, (_, k) => alle[lang.findIndex((s) => s >= lang.at(-1) * (k + 0.5) / n)]);
  warte("Figur wird erkannt", 0);
  rechner.postMessage({ befehl: "wisch", spur: punkte, dazu });
};
$("bild").onpointercancel = () => { spur = null; };
function modus(d) { dazu = d; $("dazu").setAttribute("aria-pressed", d); $("weg").setAttribute("aria-pressed", !d); }
$("dazu").onclick = () => modus(true);
$("weg").onclick = () => modus(false);
$("zurueck").onclick = () => rechner.postMessage({ befehl: "zurueck" });
$("selbst").onclick = () => { warte("Figur wird gesucht", 0); rechner.postMessage({ befehl: "selbst" }); };
$("abbrechen").onclick = () => { $("schritt").textContent = "Wird abgebrochen …"; rechner.postMessage({ befehl: "abbrechen" }); };
for (const id of ["datei", "datei2"]) $(id).onchange = (ev) => { const f = ev.target.files[0]; ev.target.value = ""; oeffne(f); };

const sek = (v) => `${Number(v).toFixed(1).replace(".", ",")} s`;
function zeiten() { $("start-t").textContent = sek($("ab").value); $("laenge-t").textContent = sek($("laenge").value); }
$("laenge").oninput = zeiten;
$("ab").oninput = () => {
  zeiten(); bereit = false; clearTimeout(uhr);
  uhr = setTimeout(async () => { try { await springe(Number($("ab").value)); uebergib(); } catch (e) { sage(e.message); } }, 200);
};

// ------------------------------------------------------------------ Sticker machen
$("machen").onclick = async () => {
  if (!bereit || beschaeftigt) return;
  const auftrag = { befehl: "machen", fps: FPS, text: $("text").value.trim(), rand: $("rand").checked, mitRauch: $("rauch").checked, symbole: $("symbole").checked };
  let folge = null;
  wachBleiben();
  if (video) {
    folge = [];
    const ab = Number($("ab").value), n = Math.max(2, Math.floor(Math.min(Number($("laenge").value), video.duration - ab) * FPS));
    try {
      for (let i = 0; i < n; i++) { warte("Video wird gelesen", (i + 1) / n); await springe(ab + i / FPS); folge.push(pixel()); }
      await springe(ab);
    } catch (e) { fertigGewartet(); sage(e.message); return; }
  }
  warte("Los geht's", 0);
  rechner.postMessage({ ...auftrag, folge }, folge ? folge.map((d) => d.buffer) : []);
};

// ------------------------------------------------------------------ Sammlung (bleibt auf dem Gerät)
function lager(art, tu) {
  return new Promise((ok, nein) => {
    const o = indexedDB.open("sticker", 1);
    o.onupgradeneeded = () => o.result.createObjectStore("sticker", { keyPath: "id" });
    o.onerror = () => nein(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction("sticker", art), r = tu(t.objectStore("sticker"));
      t.oncomplete = () => { ok(r.result); o.result.close(); };
      t.onerror = t.onabort = () => nein(t.error);
    };
  });
}
function zeigeSammlung() {
  $("sammlung").hidden = !sticker.length;
  $("galerie").replaceChildren(...sticker.map((s) => {
    const b = document.createElement("button"), i = new Image();
    i.src = URL.createObjectURL(new Blob([s.daten], { type: "image/webp" }));
    i.alt = s.bewegt ? "Bewegter Sticker" : "Sticker"; i.onload = () => URL.revokeObjectURL(i.src);
    b.append(i); b.setAttribute("aria-pressed", gewaehlt.has(s.id));
    b.onclick = () => { if (!gewaehlt.delete(s.id)) gewaehlt.add(s.id); b.setAttribute("aria-pressed", gewaehlt.has(s.id)); knoepfe(); };
    return b;
  }));
  knoepfe();
}
const auswahl = () => sticker.filter((s) => gewaehlt.has(s.id));
function knoepfe() {
  const l = auswahl(), eins = l.length === 1 ? l[0] : null, bewegt = l.some((s) => s.bewegt);
  for (const id of ["kopieren", "paket", "einzeln", "loeschen"]) $(id).disabled = !l.length;
  $("kopiert").hidden = true; $("kopieren").hidden = bewegt;
  $("als-figur").disabled = !eins;
  $("gif").hidden = $("gif-hilfe").hidden = !bewegt;
  $("gif").disabled = !eins?.gif;
  $("gif").textContent = !eins ? "Bitte nur einen Sticker auswählen" : eins.gif ? "Als bewegtes GIF teilen" : eins.gif === null ? "GIF ist nicht möglich" : "GIF wird vorbereitet …";
  // Vorher fertig rechnen: Das Handy erlaubt das Teilen-Menü nur direkt beim Tippen.
  if (eins?.bewegt && eins.gif === undefined && !eins.wartet) { eins.wartet = true; rechner.postMessage({ befehl: "gif", id: eins.id, daten: eins.daten }); }
}
$("gif").onclick = () => { const s = auswahl()[0]; if (s?.gif) teile([new File([s.gif], "Sticker.gif", { type: "image/gif" })]); };

async function teile(dateien) {
  if (navigator.canShare?.({ files: dateien })) {
    try { await navigator.share({ files: dateien }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  for (const f of dateien) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f); a.download = f.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  sage("Gespeichert. Du findest die Datei in „Dateien“ unter Downloads.");
}
async function alsPng(s) {
  const i = new Image(), url = URL.createObjectURL(new Blob([s.daten], { type: "image/webp" }));
  i.src = url; await i.decode();
  const c = document.createElement("canvas"); c.width = i.naturalWidth; c.height = i.naturalHeight;
  c.getContext("2d").drawImage(i, 0, 0); URL.revokeObjectURL(url);
  return new Promise((ok, nein) => c.toBlob((b) => b ? ok(b) : nein(new Error("PNG")), "image/png"));
}
$("kopieren").onclick = async () => {
  const l = auswahl();
  if (l.length !== 1) { sage("Zum Kopieren bitte genau einen Sticker auswählen."); return; }
  if (l[0].bewegt) { sage("Bewegte Sticker nimmt WhatsApp nur über eine Sticker-App an. Nutze dafür „Als bewegtes GIF teilen“."); return; }
  try {                                                      // Safari verlangt das Bild als Versprechen, direkt beim Tippen
    await navigator.clipboard.write([new ClipboardItem({ "image/png": alsPng(l[0]) })]);
    $("kopiert").hidden = false;
  } catch { sage("Kopieren hat nicht geklappt. Tippe stattdessen auf „Einzeln teilen“."); }
};
$("paket").onclick = () => {
  const l = auswahl();
  if (l.length > 30) { sage("Höchstens 30 Sticker in einem Paket."); return; }
  if (new Set(l.map((s) => s.bewegt)).size > 1) { sage("Bitte nur bewegte oder nur unbewegte Sticker auswählen."); return; }
  teile([new File([paket("Meine Sticker", l[0].symbol, l.map((s) => s.daten))], "Meine Sticker.wastickers", { type: "application/octet-stream" })]);
};
$("einzeln").onclick = async () => teile(await Promise.all(auswahl().map(async (s, i) => s.bewegt
  ? new File([s.daten], `Sticker-${i + 1}.webp`, { type: "image/webp" }) : new File([await alsPng(s)], `Sticker-${i + 1}.png`, { type: "image/png" }))));
$("loeschen").onclick = async () => {
  const l = auswahl();
  if (!confirm(l.length === 1 ? "Diesen Sticker löschen?" : `${l.length} Sticker löschen?`)) return;
  await lager("readwrite", (s) => { let r; for (const x of l) r = s.delete(x.id); return r; });
  sticker = sticker.filter((s) => !gewaehlt.has(s.id)); gewaehlt.clear(); zeigeSammlung();
};

// ------------------------------------------------------------------ Eigene Figur auf dem Hintergrund (Eintrag 0, bleibt auf dem Gerät)
function zeigeFigur(f) {
  const i = $("figur");
  if (i.src) URL.revokeObjectURL(i.src);
  i.hidden = $("figur-weg").hidden = !f; $("figur-info").hidden = !!f;
  document.body.classList.toggle("mit-figur", !!f);
  if (f) i.src = URL.createObjectURL(new Blob([f.daten], { type: "image/webp" })); else i.removeAttribute("src");
}
$("als-figur").onclick = async () => {
  const f = { id: 0, daten: auswahl()[0].daten };
  zeigeFigur(f); $("start").hidden = false; $("arbeit").hidden = true; document.querySelector("main").scrollTop = 0;
  try { await lager("readwrite", (s) => s.put(f)); } catch { sage("Die Figur konnte nicht dauerhaft gespeichert werden."); }
};
$("figur-weg").onclick = async () => { zeigeFigur(null); try { await lager("readwrite", (s) => s.delete(0)); } catch { /* privates Fenster */ } };

// ------------------------------------------------------------------ Eigenes Hintergrundbild je Design (bleibt auf dem Gerät)
function setzeBild(id, daten) {
  if (EIGEN[id]) URL.revokeObjectURL(EIGEN[id]);
  if (daten) { EIGEN[id] = URL.createObjectURL(new Blob([daten], { type: "image/jpeg" })); merke.schreib(`bild-${id}`, "ja"); }
  else { delete EIGEN[id]; merke.schreib(`bild-${id}`, ""); }
  document.querySelector(`#designs [data-id="${id}"]`).style.backgroundImage = szene(id);
  if (id === designId) setzeDesign(id);
  bildInfo();
}
function bildInfo() { $("bild-design").textContent = DESIGNS[designId].name; $("bild-weg").hidden = !EIGEN[designId]; }
document.addEventListener("design", bildInfo); bildInfo();
$("bild-datei").onchange = async (e) => {
  const datei = e.target.files[0], id = designId; e.target.value = "";
  if (!datei) return;
  try {
    const i = new Image(), url = URL.createObjectURL(datei);
    i.src = url; await i.decode();
    const k = Math.min(1, 2200 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k);
    c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    const daten = new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9))).arrayBuffer());
    setzeBild(id, daten);
    try { await lager("readwrite", (s) => s.put({ id: `bild-${id}`, daten })); } catch { $("einstellungen").close(); sage("Das Bild konnte nicht dauerhaft gespeichert werden."); }
  } catch { $("einstellungen").close(); sage("Dieses Bild kann das Handy nicht lesen."); }
};
$("bild-weg").onclick = async () => { const id = designId; setzeBild(id, null); try { await lager("readwrite", (s) => s.delete(`bild-${id}`)); } catch { /* privates Fenster */ } };

// ------------------------------------------------------------------ Start
(async () => {
  if ("serviceWorker" in navigator) {
    try {
      await navigator.serviceWorker.register("sw.js"); await navigator.serviceWorker.ready;
      // Einmal neu laden: Erst mit dem Dienst darf der Browser mehrere Rechenkerne nutzen.
      if (!crossOriginIsolated && !sessionStorage.getItem("neu")) { sessionStorage.setItem("neu", "1"); location.reload(); return; }
    } catch { /* geht auch ohne, nur langsamer und nicht offline */ }
  }
  starteRechner();
  navigator.storage?.persist?.();
  try { const alle = await lager("readonly", (s) => s.getAll()); zeigeFigur(alle.find((s) => s.id === 0));
    for (const id of Object.keys(DESIGNS)) { const b = alle.find((s) => s.id === `bild-${id}`); if (b || merke.lies(`bild-${id}`)) setzeBild(id, b?.daten); }
    sticker = alle.filter((s) => typeof s.id === "number" && s.id).sort((a, b) => b.id - a.id); zeigeSammlung(); } catch { /* privates Fenster */ }
})();
