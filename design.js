// Designs: gemalte Szene (theme/<id>-a.jpg), Symbole (theme/<id>-ic.png), Farben und Effekt.
// Läuft im <head>, damit beim Start nichts in der falschen Farbe aufblitzt.
"use strict";
const DESIGNS = {
  feen: { name: "Feenzauber", bg: "#1d0a33", card: "#341552", card2: "#48206c", line: "#7d46a8", bar: "#17072a", accent: "#ff8fd8", accent2: "#7fe9f5", muted: "#d9b8ea", b1: "#c0368f", b2: "#6a3fc8", fx: "feen" },
  sakura: { name: "Kirschblüten-Nacht", bg: "#150a1d", card: "#2a1532", card2: "#3c1d43", line: "#693866", bar: "#10071a", accent: "#ff97bd", accent2: "#ffcf7a", muted: "#d3adc6", b1: "#b5376c", b2: "#9b2742", fx: "petals" },
  candy: { name: "Candy-Traumland", bg: "#1e0c2c", card: "#351848", card2: "#48225f", line: "#77459a", bar: "#180824", accent: "#ff97d5", accent2: "#97f0dc", muted: "#d6b3e2", b1: "#b83a88", b2: "#7a45c0", fx: "candy" },
  wolf: { name: "Galaxie-Wolf", bg: "#070b1e", card: "#111a3a", card2: "#1b2752", line: "#3a4d8f", bar: "#060919", accent: "#6fd8ff", accent2: "#b58bff", muted: "#aab6dc", b1: "#2458b8", b2: "#6a3cc4", fx: "stars" },
  wald: { name: "Zauberwald", bg: "#06150f", card: "#0e291e", card2: "#17392b", line: "#33644c", bar: "#05110c", accent: "#74e39a", accent2: "#ffd36b", muted: "#a5c7b2", b1: "#1c7a4d", b2: "#66701b", fx: "fire" },
  weihnacht: { name: "Winterweihnacht", bg: "#06141a", card: "#10262c", card2: "#18363c", line: "#3a625f", bar: "#051015", accent: "#ff8a80", accent2: "#ffd27a", muted: "#aac6c6", b1: "#b0242f", b2: "#1d6b45", fx: "snow" },
};
const merke = { lies(k) { try { return localStorage.getItem(k); } catch { return null; } }, schreib(k, v) { try { localStorage.setItem(k, v); } catch { /* privater Modus */ } } };
let designId = DESIGNS[merke.lies("design")] ? merke.lies("design") : "feen";
let effekteAn = merke.lies("effekte") !== "aus";

function setzeDesign(id) {
  designId = id;
  const d = DESIGNS[id], el = document.documentElement;
  for (const k of ["bg", "card", "card2", "line", "bar", "accent", "accent2", "muted", "b1", "b2"]) el.style.setProperty(`--${k}`, d[k]);
  el.style.setProperty("--img-a", `url(theme/${id}-a.jpg)`);
  el.style.setProperty("--img-ic", `url(theme/${id}-ic.png)`);
  document.querySelector('meta[name="theme-color"]').content = d.bar;
}
setzeDesign(designId);

// ------------------------------------------------------------------ Schwebende Effekte (hinter Text und Knöpfen)
const ANZAHL = { stars: 34, petals: 20, fire: 22, candy: 20, snow: 60, feen: 30 };
const FX = { art: null, p: [], bilder: [], lauf: 0, t: 0, d: 1 };
const zufall = Math.random;

function fxBilder(art) {
  const mal = (f) => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); g.translate(32, 32); f(g); return c; };
  const schein = (farbe) => mal((g) => { const q = g.createRadialGradient(0, 0, 0, 0, 0, 30); q.addColorStop(0, "#fff"); q.addColorStop(0.18, farbe); q.addColorStop(1, `${farbe}00`); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 30, 0, 7); g.fill(); });
  const stern = (farbe) => mal((g) => { g.shadowColor = farbe; g.shadowBlur = 8; g.fillStyle = "#fff"; g.beginPath(); for (let i = 0; i < 8; i++) { const w = i * Math.PI / 4, r = i % 2 ? 4 : 24; g.lineTo(Math.sin(w) * r, -Math.cos(w) * r); } g.closePath(); g.fill(); g.fill(); });
  const herz = (farbe) => mal((g) => { g.fillStyle = farbe; g.shadowColor = farbe; g.shadowBlur = 8; g.beginPath(); g.moveTo(0, 20); g.bezierCurveTo(-30, -2, -18, -24, 0, -9); g.bezierCurveTo(18, -24, 30, -2, 0, 20); g.fill(); });
  if (art === "petals") return ["#ffb3cf", "#ff8fb8", "#ffd3e2"].map((f) => mal((g) => { const q = g.createLinearGradient(0, -24, 0, 24); q.addColorStop(0, "#fff0f6"); q.addColorStop(1, f); g.fillStyle = q; g.beginPath(); g.moveTo(0, 24); g.bezierCurveTo(-24, 8, -20, -20, -5, -24); g.lineTo(0, -17); g.lineTo(5, -24); g.bezierCurveTo(20, -20, 24, 8, 0, 24); g.fill(); }));
  if (art === "fire") return ["#ffe27a", "#c8ff8a", "#ffc85a"].map(schein);
  if (art === "snow") return [mal((g) => { const q = g.createRadialGradient(0, 0, 0, 0, 0, 28); q.addColorStop(0, "#fff"); q.addColorStop(0.45, "#fffc"); q.addColorStop(1, "#fff0"); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 28, 0, 7); g.fill(); })];
  if (art === "candy") return [stern("#ff9fdc"), stern("#9ff5e2"), stern("#ffe69a"), herz("#ff9fd0")];
  if (art === "feen") return [stern("#ff8fe0"), stern("#86f0ff"), stern("#ffe08a"), schein("#ff9be6"), schein("#8feaff")];
  return ["#8fe3ff", "#c9a6ff", "#ffffff"].map(stern);
}
function fxNeu(anfang) {
  const W = innerWidth, H = innerHeight, k = FX.art, n = zufall();
  const o = { b: Math.floor(zufall() * FX.bilder.length), x: zufall() * W, y: zufall() * H, w: zufall() * 6.28, r: zufall() * 6.28, z: 5 + n * 9, vx: 0, vy: 0, vr: 0 };
  if (k === "petals") return { ...o, y: anfang ? o.y : -20, vy: 0.5 + n * 0.7, vx: 0.15 + zufall() * 0.35, vr: (zufall() - 0.5) * 0.04 };
  if (k === "snow") return { ...o, y: anfang ? o.y : -20, z: 2 + n * 4, vy: 0.45 + n * 0.95, vx: (zufall() - 0.5) * 0.25 };
  if (k === "fire") return { ...o, z: 7 + n * 12, vy: -0.06 - zufall() * 0.16, vx: (zufall() - 0.5) * 0.3 };
  if (k === "candy" || k === "feen") return { ...o, y: anfang ? o.y : H + 20, vy: -0.2 - zufall() * 0.4, vr: (zufall() - 0.5) * 0.02 };
  return { ...o, z: 4 + n * 9, vy: 0.04 + zufall() * 0.1, y: anfang ? o.y : zufall() * H * 0.5 };
}
function fxBild() {
  FX.lauf = 0;
  // Beim Rechnen pausieren: Die Rechenkerne gehören dann dem Sticker.
  if (!FX.art || document.hidden) return;
  const jetzt = performance.now();
  if (!document.getElementById("warten").hidden) { FX.lauf = setTimeout(fxBild, 500); return; }
  FX.lauf = setTimeout(() => requestAnimationFrame(fxBild), 30);
  const s = Math.min(3, (jetzt - FX.t) / 16.7), g = document.getElementById("funkeln").getContext("2d"), d = FX.d, k = FX.art;
  FX.t = jetzt;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  FX.p.forEach((o, i) => {
    o.w += 0.03 * s; o.r += o.vr * s; o.y += o.vy * s; o.x += (o.vx + (k === "stars" ? 0 : Math.sin(o.w * 0.7) * 0.35)) * s;
    if (o.y > innerHeight + 24 || o.y < -30 || o.x > innerWidth + 24 || o.x < -30) { FX.p[i] = fxNeu(false); return; }
    const puls = 0.5 + 0.5 * Math.sin(o.w * 1.3);
    g.globalAlpha = k === "petals" ? 0.85 : k === "snow" ? 0.75 : 0.12 + 0.75 * puls;
    g.setTransform(d, 0, 0, d, o.x * d, o.y * d); g.rotate(k === "fire" || k === "stars" ? 0 : o.r);
    if (k === "petals") g.scale(0.35 + 0.65 * Math.abs(Math.cos(o.w * 0.6)), 1);
    g.drawImage(FX.bilder[o.b], -o.z, -o.z, o.z * 2, o.z * 2);
  });
}
function fxStart() {
  const c = document.getElementById("funkeln"), will = effekteAn && !matchMedia("(prefers-reduced-motion: reduce)").matches ? DESIGNS[designId].fx : null;
  FX.d = Math.min(2, devicePixelRatio || 1); c.width = innerWidth * FX.d; c.height = innerHeight * FX.d; c.hidden = !will;
  if (will !== FX.art) { FX.art = will; if (will) { FX.bilder = fxBilder(will); FX.p = Array.from({ length: ANZAHL[will] }, () => fxNeu(true)); } }
  if (will && !FX.lauf) { FX.t = performance.now(); FX.lauf = setTimeout(fxBild, 0); }
}

// ------------------------------------------------------------------ Einstellungen
document.addEventListener("DOMContentLoaded", () => {
  const el = (id) => document.getElementById(id), box = el("designs"), seite = el("einstellungen"), haupt = document.querySelector("main");
  const zeige = () => { for (const b of box.children) b.setAttribute("aria-pressed", b.dataset.id === designId); };
  for (const [id, d] of Object.entries(DESIGNS)) {
    const b = document.createElement("button"), t = document.createElement("span");
    b.dataset.id = id; b.style.backgroundImage = `url(theme/${id}-a.jpg)`; t.textContent = d.name; b.append(t);
    b.onclick = () => { setzeDesign(id); merke.schreib("design", id); zeige(); fxStart(); };
    box.append(b);
  }
  zeige();
  el("effekte").checked = effekteAn;
  el("effekte").onchange = (e) => { effekteAn = e.target.checked; merke.schreib("effekte", effekteAn ? "an" : "aus"); fxStart(); };
  el("zahnrad").onclick = () => seite.showModal();
  el("zu").onclick = () => seite.close();
  // Beim Scrollen wird die Szene dunkler, damit alles lesbar bleibt.
  haupt.addEventListener("scroll", () => document.documentElement.style.setProperty("--sc", Math.min(0.72, haupt.scrollTop / 320).toFixed(2)), { passive: true });
  addEventListener("resize", fxStart);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { clearTimeout(FX.lauf); FX.lauf = 0; fxStart(); } });
  fxStart();
});
