// Base de la planta HD: materiales PBR, texturas procedurales (canvas con mipmaps), geometría redondeada y utilidades. Sin red, sin eval.
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { rng } from './util.js';
import { HD, detalle, marca } from './hd.js';
import { soldar as weld } from './mundo.js';
export { weld };

const V3 = THREE.Vector3;
// escena.js anima NOCHE.ventana.emissiveIntensity (= noche * 1.2): lo leemos para encender vidrios, farolas y rótulos sin tocar escena.js
export const LINK = { ventana: null };
export const noche = () => (LINK.ventana ? Math.min(1, Math.max(0, LINK.ventana.emissiveIntensity / 1.2)) : 0);
export function ligar(mat, prop, fn) { Object.defineProperty(mat, prop, { get: fn, set() {}, configurable: true }); return mat; }
export const E = { run: 0, t: 0 }; // estado compartido de la planta (lo calcula el conductor en proceso)

// ---------- canvas / texturas ----------
export const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d', { willReadFrequently: true }); return c; };
// gama baja: lienzos estáticos de >512 px se suben a la mitad (4 veces menos memoria de GPU; los dinámicos —LED, rótulos— son pequeños y no se tocan)
const mitad = (c) => { if (!HD.baja || c.width < 1024 || c.height < 512) return c; const o = lienzo(c.width >> 1, c.height >> 1); const x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, o.width, o.height); return o; };
export function tex(c, { rep = [1, 1], srgb = true } = {}) {
  const t = new THREE.CanvasTexture(mitad(c));
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]);
  t.anisotropy = HD.aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  HD.tex.push(t); t.needsUpdate = true; return t;
}
// móvil: normal y rugosidad se calculan a 512 px (4 veces menos CPU en frío)
const MOV = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900;
const baja = (src) => { if (!MOV || src.width <= 512) return src; const o = lienzo(512, 512); o.getContext('2d').drawImage(src, 0, 0, 512, 512); return o; };
// normal map a partir de la luminancia de un canvas (envuelve en los bordes: empalma)
export function normalDe(src, fuerza = 2) {
  src = baja(src); const w = src.width, h = src.height; const d = src.getContext('2d').getImageData(0, 0, w, h).data;
  const hh = new Float32Array(w * h); for (let i = 0; i < w * h; i++) hh[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  const o = lienzo(w, h), ox = o.getContext('2d'), im = ox.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = hh[y * w + (x + 1) % w] - hh[y * w + (x - 1 + w) % w], dy = hh[((y + 1) % h) * w + x] - hh[((y - 1 + h) % h) * w + x];
    let nx = -dx * fuerza, ny = dy * fuerza, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const k = (y * w + x) * 4; im.data[k] = (nx * 0.5 + 0.5) * 255; im.data[k + 1] = (ny * 0.5 + 0.5) * 255; im.data[k + 2] = (nz * 0.5 + 0.5) * 255; im.data[k + 3] = 255;
  }
  ox.putImageData(im, 0, 0); return tex(o, { srgb: false });
}
const memo = new Map(); const una = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k); };
function manchas(x, w, h, r, n, col, a0, a1, r0, r1) {
  for (let i = 0; i < n; i++) {
    const px = r() * w, py = r() * h, rad = r0 + r() * (r1 - r0); const g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, col.replace('A', (a0 + r() * (a1 - a0)).toFixed(3))); g.addColorStop(1, col.replace('A', '0'));
    x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    for (const [ox, oy] of [[w, 0], [-w, 0], [0, h], [0, -h]]) { x.save(); x.translate(ox, oy); x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2); x.restore(); }
  }
}
// rugosidad (canal G) a partir de la luminancia de un canvas
function roughDe(src, base = 0.6, variacion = 0.5, invertir = false) {
  src = baja(src); const w = src.width, h = src.height; const d = src.getContext('2d').getImageData(0, 0, w, h).data; const o = lienzo(w, h), ox = o.getContext('2d'), im = ox.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { const l = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255; const r = Math.min(1, Math.max(0.05, base + ((invertir ? 1 - l : l) - 0.5) * variacion)); const k = i * 4; im.data[k] = 255; im.data[k + 1] = r * 255; im.data[k + 2] = 255; im.data[k + 3] = 255; }
  ox.putImageData(im, 0, 0); return tex(o, { srgb: false });
}
// chapa ondulada galvanizada 1024: 1 unidad UV = 1 m = 4 ondas, óxido, rayones y tornillos
export const texChapa = () => una('chapa', () => {
  const W = 1024, H = 1024, c = lienzo(W, H), x = c.getContext('2d'), r = rng(11);
  for (let i = 0; i < W; i++) { const s = 0.5 + 0.5 * Math.sin(i / W * Math.PI * 2 * 4 - Math.PI / 2); const g = 108 + s * 78; x.fillStyle = `rgb(${g},${g + 4},${g + 9})`; x.fillRect(i, 0, 1, H); }
  for (let i = 0; i < 260; i++) { const px = r() * W; x.fillStyle = `rgba(${r() < 0.5 ? '30,30,34' : '235,240,244'},${(0.02 + r() * 0.06).toFixed(3)})`; x.fillRect(px, 0, 1 + r() * 5, H); }
  manchas(x, W, H, r, 60, 'rgba(92,58,34,A)', 0.05, 0.28, 30, 150);
  for (let i = 0; i < 40; i++) { const px = r() * W, len = 80 + r() * 300; const g = x.createLinearGradient(0, 0, 0, len); g.addColorStop(0, 'rgba(110,64,34,0.26)'); g.addColorStop(1, 'rgba(110,64,34,0)'); x.fillStyle = g; x.fillRect(px, r() * H * 0.6, 3 + r() * 10, len); }
  for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(250,250,250,${(0.05 + r() * 0.12).toFixed(2)})`; x.lineWidth = 1; x.beginPath(); const px = r() * W, py = r() * H; x.moveTo(px, py); x.lineTo(px + (r() - 0.5) * 60, py + (r() - 0.5) * 18); x.stroke(); }
  for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(0,0,0,${(r() * 0.1).toFixed(3)})`; x.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3); }
  for (const yy of [60, H - 60]) for (let i = 0; i < 4; i++) { const px = i * (W / 4) + (W / 4) * 0.12; x.fillStyle = '#7d848b'; x.beginPath(); x.arc(px, yy, 6, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.4)'; x.beginPath(); x.arc(px - 2, yy - 2, 2.2, 0, 7); x.fill(); }
  const h = lienzo(W, H), hx = h.getContext('2d'); for (let i = 0; i < W; i++) { const s = 0.5 + 0.5 * Math.sin(i / W * Math.PI * 2 * 4 - Math.PI / 2); const g = Math.round(s * 255); hx.fillStyle = `rgb(${g},${g},${g})`; hx.fillRect(i, 0, 1, H); }
  return { map: tex(c), normalMap: normalDe(h, 3.4), roughnessMap: roughDe(c, 0.5, 0.6, true) };
});
// chapa estriada (rombos) 1024: 1 UV = 0.8 m
export const texEstriada = () => una('estriada', () => {
  const S = 1024, c = lienzo(S, S), x = c.getContext('2d'), r = rng(5);
  x.fillStyle = '#656c74'; x.fillRect(0, 0, S, S);
  const rombo = (cx, cy, ang) => { x.save(); x.translate(cx, cy); x.rotate(ang); const g = x.createLinearGradient(-60, 0, 60, 0); g.addColorStop(0, '#dde2e6'); g.addColorStop(1, '#868e96'); x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, 62, 15, 0, 0, 7); x.fill(); x.restore(); };
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const cx = i * 256 + 128, cy = j * 256 + 128; rombo(cx - 60, cy - 60, Math.PI / 4); rombo(cx + 60, cy + 60, -Math.PI / 4); }
  manchas(x, S, S, r, 40, 'rgba(20,20,22,A)', 0.05, 0.16, 30, 150);
  for (let i = 0; i < 20; i++) { x.fillStyle = 'rgba(120,70,40,0.1)'; x.fillRect(r() * S, r() * S, 8 + r() * 40, 8 + r() * 40); }
  const hc = lienzo(S, S), hx = hc.getContext('2d'); hx.fillStyle = '#000'; hx.fillRect(0, 0, S, S); hx.drawImage(c, 0, 0); hx.globalCompositeOperation = 'multiply'; hx.fillStyle = '#fff';
  return { map: tex(c), normalMap: normalDe(hc, 3.4), roughnessMap: roughDe(c, 0.45, 0.5, true) };
});
// concreto / losa 1024: 1 UV = 3 m (juntas de dilatación en los bordes, manchas, grietas, aceite)
export const texConcreto = () => una('concreto', () => {
  const W = 1024, c = lienzo(W, W), x = c.getContext('2d'), r = rng(21);
  x.fillStyle = '#a9a69e'; x.fillRect(0, 0, W, W);
  manchas(x, W, W, r, 140, 'rgba(60,56,48,A)', 0.04, 0.22, 30, 180); manchas(x, W, W, r, 90, 'rgba(238,232,216,A)', 0.04, 0.16, 30, 140);
  manchas(x, W, W, r, 6, 'rgba(18,16,14,A)', 0.2, 0.35, 20, 60);
  for (let i = 0; i < 36000; i++) { x.fillStyle = r() < 0.5 ? `rgba(30,28,24,${(r() * 0.24).toFixed(3)})` : `rgba(255,252,240,${(r() * 0.22).toFixed(3)})`; x.fillRect(r() * W, r() * W, 1 + r() * 2.4, 1 + r() * 2.4); }
  x.strokeStyle = 'rgba(30,28,24,0.3)'; x.lineWidth = 1.2; for (let i = 0; i < 9; i++) { let px = r() * W, py = r() * W; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 12; k++) { px += (r() - 0.5) * 80; py += (r() - 0.2) * 55; x.lineTo(px, py); } x.stroke(); }
  x.fillStyle = 'rgba(30,28,24,0.55)'; x.fillRect(0, 0, W, 5); x.fillRect(0, 0, 5, W); x.fillStyle = 'rgba(255,252,240,0.15)'; x.fillRect(0, 5, W, 3); x.fillRect(5, 0, 3, W);
  return { map: tex(c), normalMap: normalDe(c, 1.6), roughnessMap: roughDe(c, 0.9, 0.25, false) };
});
// tierra compactada / grava 1024: 1 UV = 4 m
export const texTierra = () => una('tierra', () => {
  const W = 1024, c = lienzo(W, W), x = c.getContext('2d'), r = rng(31);
  x.fillStyle = '#b39b73'; x.fillRect(0, 0, W, W);
  manchas(x, W, W, r, 160, 'rgba(100,78,50,A)', 0.05, 0.24, 30, 140); manchas(x, W, W, r, 110, 'rgba(235,215,170,A)', 0.05, 0.2, 30, 140);
  for (let i = 0; i < 56000; i++) { const g = 90 + r() * 120; x.fillStyle = `rgba(${g},${g * 0.85},${g * 0.62},${(0.15 + r() * 0.5).toFixed(2)})`; const s = 1 + r() * 3.4; x.fillRect(r() * W, r() * W, s, s); }
  for (let i = 0; i < 8; i++) { x.strokeStyle = 'rgba(40,30,20,0.2)'; x.lineWidth = 4 + r() * 8; x.beginPath(); const y0 = r() * W; x.moveTo(0, y0); x.bezierCurveTo(W * 0.3, y0 + (r() - 0.5) * 120, W * 0.6, y0 + (r() - 0.5) * 120, W, y0); x.stroke(); }
  return { map: tex(c), normalMap: normalDe(c, 2.0), roughnessMap: roughDe(c, 0.95, 0.15, false) };
});

// concentrado de cobre mate: oliva-cobre con grano fino (sin brillos metálicos)
export const matCobreMate = () => una('cobreMate', () => {
  const W = 512, c = lienzo(W, W), x = c.getContext('2d'), r = rng(61);
  x.fillStyle = '#5c5632'; x.fillRect(0, 0, W, W);
  manchas(x, W, W, r, 90, 'rgba(120,76,36,A)', 0.1, 0.35, 20, 90); manchas(x, W, W, r, 70, 'rgba(40,46,30,A)', 0.1, 0.3, 20, 90);
  for (let i = 0; i < 26000; i++) { const t = r(); x.fillStyle = t < 0.45 ? `rgba(58,52,34,${(0.25 + r() * 0.4).toFixed(2)})` : t < 0.8 ? `rgba(170,104,52,${(0.2 + r() * 0.35).toFixed(2)})` : `rgba(120,128,84,${(0.15 + r() * 0.3).toFixed(2)})`; const s = 1 + r() * 2.6; x.fillRect(r() * W, r() * W, s, s); }
  const t = tex(c); t.repeat.set(5, 5); const n = normalDe(c, 3.2); n.repeat.set(5, 5);
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', map: t, normalMap: n, normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.96, metalness: 0.04, emissive: '#3a2a14' });
  ligar(m, 'emissiveIntensity', () => 0.06 + 0.1 * noche());
  return m;
});
// espuma de flotación: burbujas blanco-verdosas (1 UV = 2.2 m)
export const texEspuma = () => una('espuma', () => {
  const W = 512, c = lienzo(W, W), x = c.getContext('2d'), r = rng(41);
  x.fillStyle = '#86a99a'; x.fillRect(0, 0, W, W);
  manchas(x, W, W, r, 40, 'rgba(70,52,30,A)', 0.1, 0.3, 20, 70); manchas(x, W, W, r, 24, 'rgba(210,235,225,A)', 0.1, 0.3, 20, 60); // zonas cargadas de mineral y zonas blancas
  for (let i = 0; i < 2300; i++) {
    const px = r() * W, py = r() * W, rad = 3 + Math.pow(r(), 1.8) * 21; const t = r(); // burbujas de tamaño muy variado; algunas con cobre (ocre), otras oscuras
    const lig = 195 + r() * 60, gv = lig + (r() - 0.4) * 20; const c0 = t < 0.66 ? `rgb(${lig - 20},${gv},${lig - 18})` : t < 0.9 ? `rgb(${lig - 30},${lig - 48},${lig - 95})` : `rgb(${lig - 130},${lig - 135},${lig - 150})`;
    for (const [ox, oy] of [[0, 0], [W, 0], [-W, 0], [0, W], [0, -W]]) {
      const g = x.createRadialGradient(px + ox - rad * 0.3, py + oy - rad * 0.3, rad * 0.05, px + ox, py + oy, rad);
      g.addColorStop(0, 'rgb(255,255,250)'); g.addColorStop(0.5, c0); g.addColorStop(1, 'rgba(70,95,85,0.95)');
      x.fillStyle = g; x.beginPath(); x.arc(px + ox, py + oy, rad, 0, 7); x.fill();
    }
  }
  return { map: tex(c), normalMap: normalDe(c, 2.6) };
});
// agua / pulpa del espesador (1 UV = 6 m)
export const texAgua = () => una('agua', () => {
  const W = 512, c = lienzo(W, W), x = c.getContext('2d'), r = rng(51);
  x.fillStyle = '#6f98ac'; x.fillRect(0, 0, W, W);
  manchas(x, W, W, r, 60, 'rgba(235,245,250,A)', 0.05, 0.22, 20, 80); manchas(x, W, W, r, 60, 'rgba(30,60,80,A)', 0.05, 0.2, 20, 80);
  return { map: tex(c), normalMap: normalDe(c, 2.6) };
});
// franjas rojo/blanco de la barrera
export const texRayas = () => una('rayas', () => {
  const c = lienzo(512, 64), x = c.getContext('2d'); for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#f4f2ee' : '#c63a2a'; x.fillRect(i * 64, 0, 64, 64); }
  const t = tex(c); return t;
});
// piel del molino: pintura naranja gastada con franjas y soldaduras (1 UV en u = vuelta completa)
export const texMolino = () => una('molino', () => {
  const W = 1024, H = 512, c = lienzo(W, H), x = c.getContext('2d'), r = rng(61);
  x.fillStyle = '#d4651f'; x.fillRect(0, 0, W, H);
  manchas(x, W, H, r, 60, 'rgba(120,50,15,A)', 0.05, 0.3, 20, 90); manchas(x, W, H, r, 40, 'rgba(255,170,100,A)', 0.05, 0.22, 20, 80);
  for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(30,24,20,0.55)'; x.fillRect(i * (W / 6) - 3, 0, 6, H); }
  for (let i = 0; i < 8; i++) { x.fillStyle = '#16243d'; x.fillRect(i * (W / 8), H * 0.42, W / 16, H * 0.16); }
  for (let i = 0; i < 4000; i++) { x.fillStyle = `rgba(30,18,10,${(r() * 0.2).toFixed(3)})`; x.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 2); }
  const h = lienzo(W, H), hx = h.getContext('2d'); hx.fillStyle = '#808080'; hx.fillRect(0, 0, W, H); for (let i = 0; i < 6; i++) { hx.fillStyle = '#fff'; hx.fillRect(i * (W / 6) - 3, 0, 6, H); }
  return { map: tex(c), normalMap: normalDe(h, 2) };
});
export const texGlow = () => una('glow', () => {
  const c = lienzo(128, 128), x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,.55)'); g.addColorStop(0.5, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); return tex(c);
});
export const texPuff = () => una('puff', () => {
  const c = lienzo(128, 128), x = c.getContext('2d'), r = rng(71);
  for (let i = 0; i < 14; i++) { const px = 64 + (r() - 0.5) * 44, py = 64 + (r() - 0.5) * 44, rad = 22 + r() * 22; const g = x.createRadialGradient(px, py, 0, px, py, rad); g.addColorStop(0, 'rgba(255,255,255,.34)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }
  return tex(c);
});
// rótulo de alta resolución (lineas[0] grande, resto pequeño). Mismo diseño que etiqueta(), a 2x y con mipmaps.
export function rotulo(lineas, w, h, fondo, tinta, { borde = null, escala = 1, radio = 0.07, fuente = 'Impact, "Arial Narrow", Arial, sans-serif' } = {}) {
  const c = lienzo(w, h), x = c.getContext('2d');
  const rr = Math.round(h * radio); const path = (i) => { x.beginPath(); x.roundRect(i, i, w - i * 2, h - i * 2, Math.max(2, rr - i)); };
  x.fillStyle = fondo; path(0); x.fill();
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,.12)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.14)'); x.fillStyle = g; path(0); x.fill();
  if (borde) { const lw = Math.round(h * 0.045); x.strokeStyle = borde; x.lineWidth = lw; path(lw / 2); x.stroke(); }
  x.fillStyle = tinta; x.textAlign = 'center'; x.textBaseline = 'middle'; const n = lineas.length;
  lineas.forEach((t, i) => { const fs = (i === 0 ? 0.42 : 0.26) * h / (n > 2 ? 1.25 : 1) * escala; x.font = '800 ' + Math.round(fs) + 'px ' + fuente; marca(x, t, w / 2, h * ((i + 0.55) / (n + 0.1)), '#f08a4b'); });
  return tex(c);
}
// pantalla LED con matriz de puntos
export function ledCanvas(w, h) { const c = lienzo(w, h); return { c, x: c.getContext('2d'), tex: tex(c), w, h }; }
export function ledPintar(L, txt, sub) {
  const { x, w, h } = L; x.fillStyle = '#04070a'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#7fe3a0'; x.font = '700 ' + Math.round(h * 0.15) + 'px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillText(sub, w / 2, h * 0.22);
  x.fillStyle = '#ffb347'; x.font = '800 ' + Math.round(h * 0.52) + 'px Impact, "Arial Narrow", Arial, sans-serif'; x.fillText(txt, w / 2, h * 0.84);
  x.fillStyle = 'rgba(0,0,0,.62)'; const s = Math.max(3, Math.round(w / 128)); for (let i = 0; i < w; i += s) x.fillRect(i, 0, 1.1, h); for (let j = 0; j < h; j += s) x.fillRect(0, j, w, 1.1);
  L.tex.needsUpdate = true;
}

// ---------- materiales PBR ----------
export const S = (c, o = {}) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.2, ...o }); if (!o.map && !o.emissive && !o.side) m.userData.vc = true; return m; };
const conc = texConcreto(), chapa = texChapa(), estr = texEstriada(), tierra = texTierra();
export const M = {
  naranja: S('#e0651f', { roughness: 0.42, metalness: 0.3 }), naranjaOsc: S('#b9501a', { roughness: 0.5, metalness: 0.3 }),
  azul: S('#2c4f7c', { roughness: 0.42, metalness: 0.35 }), azulCl: S('#4d78a8', { roughness: 0.45, metalness: 0.3 }), azulOsc: S('#16243d', { roughness: 0.45, metalness: 0.3 }),
  acero: S('#8b939c', { roughness: 0.38, metalness: 0.6 }), aceroOsc: S('#454c55', { roughness: 0.45, metalness: 0.55 }), galv: S('#b8bfc6', { roughness: 0.4, metalness: 0.6 }),
  negro: S('#17181c', { roughness: 0.6, metalness: 0.3 }), goma: S('#1f2024', { roughness: 0.88, metalness: 0 }),
  blanco: S('#ebe8e0', { roughness: 0.5, metalness: 0.05 }), crema: S('#d9cfbf', { roughness: 0.6, metalness: 0.05 }),
  amarillo: S('#f1c24a', { roughness: 0.45, metalness: 0.15 }), rojo: S('#c63a2a', { roughness: 0.45, metalness: 0.2 }), verde: S('#2f8a64', { roughness: 0.5, metalness: 0.2 }),
  cobre: S('#b8733c', { roughness: 0.32, metalness: 0.78 }), madera: S('#8a5a2b', { roughness: 0.8, metalness: 0 }),
  concreto: S('#ffffff', { roughness: 0.92, metalness: 0, map: conc.map, normalMap: conc.normalMap, roughnessMap: conc.roughnessMap, normalScale: new THREE.Vector2(0.9, 0.9) }),
  concretoCl: S('#e6e3da', { roughness: 1.0, metalness: 0, map: conc.map, normalMap: conc.normalMap, roughnessMap: conc.roughnessMap, normalScale: new THREE.Vector2(0.9, 0.9) }),
  asfalto: S('#6a6d73', { roughness: 0.95, metalness: 0, map: conc.map, normalMap: conc.normalMap }),
  tierra: S('#ffffff', { roughness: 1.0, metalness: 0, map: tierra.map, normalMap: tierra.normalMap, roughnessMap: tierra.roughnessMap, normalScale: new THREE.Vector2(1.2, 1.2) }),
  chapa: S('#ffffff', { roughness: 1.0, metalness: 0.7, map: chapa.map, normalMap: chapa.normalMap, roughnessMap: chapa.roughnessMap, side: THREE.DoubleSide, normalScale: new THREE.Vector2(1.1, 1.1) }),
  chapaAz: S('#8fb0cf', { roughness: 1.0, metalness: 0.6, map: chapa.map, normalMap: chapa.normalMap, roughnessMap: chapa.roughnessMap, side: THREE.DoubleSide, normalScale: new THREE.Vector2(1.1, 1.1) }),
  estriada: S('#ffffff', { roughness: 1.0, metalness: 0.7, map: estr.map, normalMap: estr.normalMap, roughnessMap: estr.roughnessMap }),
  vidrio: S('#1b2a3d', { roughness: 0.06, metalness: 0.55, envMapIntensity: 1.6 }),
};
// vidrio y rótulos que se encienden de noche
export const vidrioLuz = ligar(S('#26384f', { roughness: 0.08, metalness: 0.5, emissive: '#ffb860', envMapIntensity: 1.5 }), 'emissiveIntensity', () => 0.04 + noche() * 1.5);
export const lente = ligar(S('#fff1cf', { roughness: 0.3, metalness: 0, emissive: '#ffd9a0' }), 'emissiveIntensity', () => 1.1 + noche() * 2.2);
export const luzRoja = ligar(S('#ff3a2a', { roughness: 0.4, emissive: '#ff2a1a' }), 'emissiveIntensity', () => 0.6 + noche() * 2.2);
export function rotuloMat(t, base = 0.12) { return ligar(S('#ffffff', { map: t, roughness: 0.55, metalness: 0.05, emissive: '#ffffff', emissiveMap: t }), 'emissiveIntensity', () => base + noche() * 0.75); }
// charco de luz cálida en el suelo (aditivo), sólo de noche
let MCH = null;
export function charcoLuz(r = 7) {
  if (!MCH) { MCH = new THREE.MeshBasicMaterial({ map: texGlow(), color: '#ffb866', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }); ligar(MCH, 'opacity', () => noche() * 0.5); }
  const m = MCH; const o = new THREE.Mesh(new THREE.CircleGeometry(r, 14), m); o.rotation.x = -Math.PI / 2; o.visible = true; o.renderOrder = 2; return o;
}

// ---------- geometría ----------
const GC = new Map();
export function uvCaja(g, tile) {
  const p = g.attributes.position, n = g.attributes.normal; const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
export function rbGeo(w, h, d, r = 0.1, seg = 2, tile = 0) {
  r = Math.max(0.005, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)); const k = [w, h, d, r, seg, tile].join('|'); let g = GC.get(k);
  if (!g) {
    const mx = Math.max(w, h, d);
    if (mx < 0.6) g = new THREE.BoxGeometry(w, h, d); else { seg = (mx > 6 && r >= 0.8) ? Math.min(seg, 3) : (r >= 0.3 && mx >= 3 ? Math.min(seg, 2) : 1); g = new RoundedBoxGeometry(w, h, d, seg, r); }
    if (tile) uvCaja(g, tile); GC.set(k, g);
  } return g;
}
export function add(p, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); p.add(o); return o; }
export const rb = (p, w, h, d, m, x = 0, y = 0, z = 0, r = 0.1, seg = 2, tile = 0) => add(p, rbGeo(w, h, d, r, seg, tile), m, x, y, z);
export const cy = (p, r1, r2, h, m, x = 0, y = 0, z = 0, seg = 12) => add(p, new THREE.CylinderGeometry(r1, r2, h, seg), m, x, y, z);
export const cyX = (p, r, h, m, x = 0, y = 0, z = 0, seg = 14) => add(p, new THREE.CylinderGeometry(r, r, h, seg), m, x, y, z, 0, 0, Math.PI / 2);
export const cyZ = (p, r, h, m, x = 0, y = 0, z = 0, seg = 14) => add(p, new THREE.CylinderGeometry(r, r, h, seg), m, x, y, z, Math.PI / 2, 0, 0);
export function lathe(p, perfil, m, x = 0, y = 0, z = 0, seg = 40) { const g = new THREE.LatheGeometry(perfil.map((q) => new THREE.Vector2(q[0], q[1])), seg); return add(p, g, m, x, y, z); }
const UY = new V3(0, 1, 0);
export function tuboRecto(p, a, b, r, m, seg = 10) {
  const d = new V3().subVectors(b, a); const len = d.length(); const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
  o.position.copy(a).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(UY, d.normalize()); p.add(o); return o;
}
export function brida(p, a, b, r, m, t = 0.14) { const d = new V3().subVectors(b, a).normalize(); const o = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.55, r * 1.55, t, 14), m); o.position.copy(a); o.quaternion.setFromUnitVectors(UY, d); p.add(o); return o; }
export function tubo(p, pts, r, m, seg = 28, rad = 10) { const c = new THREE.CatmullRomCurve3(pts.map((q) => (q.isVector3 ? q : new V3(q[0], q[1], q[2]))), false, 'centripetal'); const o = new THREE.Mesh(new THREE.TubeGeometry(c, seg, r, rad, false), m); p.add(o); return o; }
export const v3 = (x, y, z) => new V3(x, y, z);
// baranda de postes y dos pasamanos entre a y b (3D, sirve en escaleras)
export function baranda(p, a, b, m, h = 1.05) {
  const d = new V3().subVectors(b, a); const len = d.length(); const n = Math.max(1, Math.round(len / 1.7));
  for (let i = 0; i <= n; i++) { const q = new V3().copy(a).addScaledVector(d, i / n); cy(p, 0.04, 0.04, h, m, q.x, q.y + h / 2, q.z, 6); }
  tuboRecto(p, new V3(a.x, a.y + h, a.z), new V3(b.x, b.y + h, b.z), 0.035, m, 6); tuboRecto(p, new V3(a.x, a.y + h * 0.5, a.z), new V3(b.x, b.y + h * 0.5, b.z), 0.025, m, 6);
}
const NC = new Map(); const NOSING = (w) => { if (!NC.has(w)) NC.set(w, new THREE.BoxGeometry(w, 0.02, 0.035)); return NC.get(w); };
const TC = new Map(); const TREAD = (w) => { if (!TC.has(w)) TC.set(w, new THREE.BoxGeometry(w, 0.05, 0.27)); return TC.get(w); };
export function escalera(p, a, b, ancho, mat, matBar) {
  const d = new V3().subVectors(b, a), len = d.length(), n = Math.max(3, Math.round(len / 0.3));
  const lat = new V3(-d.z, 0, d.x).normalize().multiplyScalar(ancho / 2);
  for (const s of [-1, 1]) { const A = new V3().copy(a).addScaledVector(lat, s), B = new V3().copy(b).addScaledVector(lat, s); const o = rb(p, 0.08, 0.34, len, mat, 0, 0, 0, 0.03, 1); o.position.copy(A).add(B).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new V3(0, 0, 1), new V3().subVectors(B, A).normalize()); }
  const yaw = Math.atan2(d.x, d.z);
  const hz = new V3(d.x, 0, d.z).normalize();
  for (let i = 0; i < n; i++) { const q = new V3().copy(a).addScaledVector(d, (i + 0.5) / n); add(p, TREAD(ancho), mat, q.x, q.y, q.z).rotation.y = yaw; add(p, NOSING(ancho), M.amarillo, q.x - hz.x * 0.125, q.y + 0.03, q.z - hz.z * 0.125).rotation.y = yaw; }
  const aa = new V3().copy(a).addScaledVector(lat, 1), bb = new V3().copy(b).addScaledVector(lat, 1), a2 = new V3().copy(a).addScaledVector(lat, -1), b2 = new V3().copy(b).addScaledVector(lat, -1);
  if (matBar) { baranda(p, aa, bb, matBar, 0.95); baranda(p, a2, b2, matBar, 0.95); }
}

// barrido de un perfil 2D a lo largo de una trayectoria (rampas, fajas). perfil(i, P) -> [[lateral, y_absoluta, dura?], ...] en sentido horario.
export function barrido(pts, tans, perfil, mat, parent, uvS = 0.4) {
  const ns = pts.length; const filas = []; const Rs = [];
  for (let i = 0; i < ns; i++) { const R = new V3().crossVectors(tans[i], UY).setY(0).normalize(); Rs.push(R); filas.push(perfil(i, pts[i]).map((q) => ({ l: q[0], y: q[1], d: !!q[2], x: pts[i].x + R.x * q[0], z: pts[i].z + R.z * q[0] }))); }
  const np = filas[0].length; const pos = [], nor = [], uv = [], idx = []; const e = new V3(), t = new V3(), n = new V3();
  const nEdge = (i, j) => {
    const a = filas[i][j], b = filas[i][j + 1], i2 = Math.min(ns - 1, i + 1), i1 = Math.max(0, i - (i === ns - 1 ? 1 : 0)); const c = filas[i2][j], c0 = filas[i1][j];
    e.set(b.x - a.x, b.y - a.y, b.z - a.z); t.set(c.x - c0.x, c.y - c0.y, c.z - c0.z);
    const R = Rs[i]; const dl = b.l - a.l, dy = b.y - a.y; const o2 = new V3(R.x * -dy, dl, R.z * -dy).normalize();
    n.crossVectors(e, t).normalize(); if (n.dot(o2) < 0) n.negate(); return n.clone();
  };
  let cum = 0; const dist = [0]; for (let i = 1; i < ns; i++) dist.push(dist[i - 1] + pts[i].distanceTo(pts[i - 1]));
  for (let j = 0; j < np - 1; j++) {
    const base = pos.length / 3;
    for (let i = 0; i < ns; i++) {
      const A = filas[i][j], B = filas[i][j + 1]; const n0 = nEdge(i, j); let nA = n0, nB = n0;
      if (j > 0 && !A.d) { nA = n0.clone().add(nEdge(i, j - 1)).normalize(); } if (j < np - 2 && !B.d) { nB = n0.clone().add(nEdge(i, j + 1)).normalize(); }
      pos.push(A.x, A.y, A.z, B.x, B.y, B.z); nor.push(nA.x, nA.y, nA.z, nB.x, nB.y, nB.z); uv.push(A.l * uvS, dist[i] * uvS, B.l * uvS, dist[i] * uvS);
    }
    for (let i = 0; i < ns - 1; i++) { const a = base + i * 2, b = a + 1, c = a + 3, d = a + 2; idx.push(a, b, c, a, c, d); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  // orientar triángulos según la normal declarada
  const P = g.attributes.position, N = g.attributes.normal, ix = g.index.array; const va = new V3(), vb = new V3(), vc = new V3(), gn = new V3(), nn = new V3();
  for (let k = 0; k < ix.length; k += 3) {
    va.fromBufferAttribute(P, ix[k]); vb.fromBufferAttribute(P, ix[k + 1]); vc.fromBufferAttribute(P, ix[k + 2]); gn.crossVectors(vb.clone().sub(va), vc.clone().sub(va)); nn.fromBufferAttribute(N, ix[k]);
    if (gn.dot(nn) < 0) { const tmp = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = tmp; }
  }
  const o = new THREE.Mesh(g, mat); parent.add(o); return o;
}

// montículo suave de mineral (cono de reposo con ruido); base en y=0
export function monton(radio, alto, seed, det = 3, irregular = 0.12) {
  const g = weld(new THREE.IcosahedronGeometry(1, det)); const p = g.attributes.position; const r = rng(seed); const ph = [r() * 6, r() * 6, r() * 6, r() * 6];
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const th = Math.atan2(z, x);
    const rho = Math.hypot(x, z); const ang = 1 + irregular * (Math.sin(th * 3 + ph[0]) * 0.5 + Math.sin(th * 5 + ph[1]) * 0.3 + Math.sin(th * 9 + ph[2]) * 0.2);
    let yy; let rr; if (y <= 0) { yy = 0; rr = 1; } else { rr = rho; yy = Math.pow(1 - rho, 1.05); }
    const lump = 1 + 0.1 * Math.sin(th * 7 + y * 9 + ph[3]) * Math.min(1, yy * 3);
    const X = (rho > 1e-6 ? x / rho : 0) * rr * radio * ang, Z = (rho > 1e-6 ? z / rho : 0) * rr * radio * ang, Y = yy * alto * lump;
    p.setXYZ(i, X, Y, Z); const c = 0.78 + r() * 0.38 + 0.08 * Math.sin(th * 11 + Y); col[i * 3] = c; col[i * 3 + 1] = c; col[i * 3 + 2] = c;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return g;
}
export function rocaGeo(radio, seed, det = 1) {
  const g = weld(new THREE.IcosahedronGeometry(radio, det)); const p = g.attributes.position; const r = rng(seed);
  for (let i = 0; i < p.count; i++) { const k = 1 + (Math.sin(p.getX(i) * 3.1 + seed) * Math.cos(p.getZ(i) * 2.7 + seed * 2) * 0.28) + (r() - 0.5) * 0.06; p.setXYZ(i, p.getX(i) * k * 1.15, p.getY(i) * k * 0.8, p.getZ(i) * k); }
  g.computeVertexNormals(); return g;
}

// ---------- detalle fino: pernos, soldaduras, válvulas, manchas y juntas ----------
const UXQ = new THREE.Quaternion();
// cabezas de perno hexagonales en una sola malla: lista de [x, y, z, nx, ny, nz] (n = hacia dónde mira la cabeza)
export function pernos(p, lista, r = 0.05, m = M.aceroOsc) {
  if (!lista.length) return null;
  const t = new THREE.CylinderGeometry(r * 0.92, r, r * 0.85, 5, 1), P = t.attributes.position, N = t.attributes.normal, U = t.attributes.uv, I = t.index;
  const pos = [], nor = [], uv = [], idx = []; const v = new V3(), n = new V3(), d = new V3(); let base = 0;
  for (const q of lista) {
    d.set(q[3], q[4], q[5]).normalize(); UXQ.setFromUnitVectors(UY, d);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyQuaternion(UXQ); pos.push(q[0] + v.x + d.x * r * 0.35, q[1] + v.y + d.y * r * 0.35, q[2] + v.z + d.z * r * 0.35); n.fromBufferAttribute(N, i).applyQuaternion(UXQ); nor.push(n.x, n.y, n.z); uv.push(U.getX(i), U.getY(i)); }
    for (let k = 0; k < I.count - 15; k++) idx.push(base + I.getX(k)); base += P.count; // sin la tapa inferior (queda pegada a la pieza)
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const o = new THREE.Mesh(g, m); p.add(o); return o;
}
const ejeBase = (a) => { const t = Math.abs(a.y) < 0.9 ? UY : new V3(1, 0, 0); const u = new V3().crossVectors(a, t).normalize(); return [u, new V3().crossVectors(a, u)]; };
// anillo de n pernos de radio R alrededor de un eje que pasa por c
export function pernosAnillo(p, c, eje, R, n, r = 0.045, m = M.aceroOsc, fase = 0) {
  const a = eje.clone().normalize(), [u, w] = ejeBase(a), L = [];
  for (let i = 0; i < n; i++) { const t = fase + i / n * Math.PI * 2; L.push([c.x + (u.x * Math.cos(t) + w.x * Math.sin(t)) * R, c.y + (u.y * Math.cos(t) + w.y * Math.sin(t)) * R, c.z + (u.z * Math.cos(t) + w.z * Math.sin(t)) * R, a.x, a.y, a.z]); }
  return pernos(p, L, r, m);
}
// brida con pernos en las dos caras (a = centro, dir = eje de la tubería)
export function bridaP(p, a, dir, r, m = M.acero, mp = M.aceroOsc, n = 8) {
  const d = dir.clone().normalize(); brida(p, a, a.clone().add(d), r, m, 0.12);
  pernosAnillo(p, a.clone().addScaledVector(d, 0.06), d, r * 1.32, n, r * 0.09, mp); pernosAnillo(p, a.clone().addScaledVector(d, -0.06), d.clone().negate(), r * 1.32, n, r * 0.09, mp, 0.2);
}
// válvula de compuerta con volante sobre una tubería de radio r (pos = punto sobre el eje, eje = dirección de la tubería)
export function valvula(p, pos, eje, r, mc = M.aceroOsc, mv = M.rojo) {
  const d = eje.clone().normalize(); const cuerpo = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.35, r * 1.35, r * 3.2, 12), mc); cuerpo.position.copy(pos); cuerpo.quaternion.setFromUnitVectors(UY, d); p.add(cuerpo);
  cy(p, r * 0.9, r * 1.05, r * 1.7, mc, pos.x, pos.y + r * 2.0, pos.z, 10); cy(p, r * 0.16, r * 0.16, r * 2.4, M.acero, pos.x, pos.y + r * 3.4, pos.z, 6);
  const vo = new THREE.Mesh(new THREE.TorusGeometry(r * 1.05, r * 0.12, 5, 14), mv); vo.rotation.x = Math.PI / 2; vo.position.set(pos.x, pos.y + r * 4.5, pos.z); p.add(vo);
  tuboRecto(p, v3(pos.x - r * 1.05, pos.y + r * 4.5, pos.z), v3(pos.x + r * 1.05, pos.y + r * 4.5, pos.z), r * 0.1, mv, 4); tuboRecto(p, v3(pos.x, pos.y + r * 4.5, pos.z - r * 1.05), v3(pos.x, pos.y + r * 4.5, pos.z + r * 1.05), r * 0.1, mv, 4);
  bridaP(p, pos.clone().addScaledVector(d, r * 1.7), d, r, M.acero, M.aceroOsc, 6); bridaP(p, pos.clone().addScaledVector(d, -r * 1.7), d, r, M.acero, M.aceroOsc, 6);
}
// soporte en U bajo una tubería horizontal (eje en x o z), con abrazadera y placa
export function soporteTubo(p, x, yTubo, z, r, eje = 'x', mat = M.aceroOsc, y0 = 0) {
  const h = yTubo - y0 - 0.1; rb(p, 0.16, h, 0.16, mat, x, y0 + h / 2, z, 0.04, 1);
  if (eje === 'x') { rb(p, 0.12, 0.08, r * 2.9, mat, x, yTubo - r - 0.05, z, 0.02, 1); rb(p, 0.12, r * 1.6, 0.05, mat, x, yTubo - r * 0.2, z - r * 1.2, 0.015, 1); rb(p, 0.12, r * 1.6, 0.05, mat, x, yTubo - r * 0.2, z + r * 1.2, 0.015, 1); }
  else { rb(p, r * 2.9, 0.08, 0.12, mat, x, yTubo - r - 0.05, z, 0.02, 1); rb(p, 0.05, r * 1.6, 0.12, mat, x - r * 1.2, yTubo - r * 0.2, z, 0.015, 1); rb(p, 0.05, r * 1.6, 0.12, mat, x + r * 1.2, yTubo - r * 0.2, z, 0.015, 1); }
  rb(p, 0.5, 0.05, 0.5, mat, x, y0 + 0.04, z, 0.015, 1);
  pernos(p, [[x - 0.18, y0 + 0.07, z - 0.18, 0, 1, 0], [x + 0.18, y0 + 0.07, z - 0.18, 0, 1, 0], [x - 0.18, y0 + 0.07, z + 0.18, 0, 1, 0], [x + 0.18, y0 + 0.07, z + 0.18, 0, 1, 0]], 0.03, M.acero);
}
// cordón de soldadura circular (eje Y) alrededor de un cilindro de radio R
export function cordonAnillo(p, x, y, z, R, m = M.negro, r = 0.03, seg = 36) { const w = new THREE.Mesh(new THREE.TorusGeometry(R, r, 4, seg), m); w.rotation.x = Math.PI / 2; w.position.set(x, y, z); p.add(w); return w; }
// extintor de pared con letrero
export function extintor(p, x, y, z, ry = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g);
  cy(g, 0.11, 0.11, 0.46, M.rojo, 0, 0.3, 0.18, 10); cy(g, 0.06, 0.07, 0.08, M.aceroOsc, 0, 0.56, 0.18, 8); rb(g, 0.1, 0.05, 0.12, M.negro, 0, 0.62, 0.2, 0.015, 1); tubo(g, [v3(0.05, 0.58, 0.2), v3(0.14, 0.45, 0.24), v3(0.15, 0.25, 0.26)], 0.012, M.negro, 8, 4);
  rb(g, 0.06, 0.04, 0.2, M.aceroOsc, 0, 0.42, 0.08, 0.01, 1); rb(g, 0.34, 0.9, 0.04, M.blanco, 0, 0.55, 0.02, 0.01, 1); rb(g, 0.32, 0.2, 0.05, M.rojo, 0, 1.15, 0.02, 0.01, 1);
  return g;
}
// reflector de nave: carcasa + lente que se enciende de noche, con charco de luz opcional en el suelo (yPiso)
export function reflector(p, x, y, z, ry = 0, yPiso = null, rad = 6, postH = 0, off = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g);
  rb(g, 0.62, 0.34, 0.3, M.aceroOsc, 0, 0, 0, 0.05, 1); rb(g, 0.54, 0.26, 0.05, lente, 0, 0, 0.17, 0.02, 1); rb(g, 0.7, 0.05, 0.36, M.aceroOsc, 0, 0.2, 0.03, 0.015, 1); cy(g, 0.03, 0.03, 0.3, M.aceroOsc, 0, -0.3, -0.05, 5); if (postH) cy(g, 0.045, 0.045, postH, M.aceroOsc, 0, -postH / 2 - 0.1, -0.12, 6);
  if (yPiso !== null) { const c = charcoLuz(rad); c.position.set(x + Math.sin(ry) * off, yPiso, z + Math.cos(ry) * off); p.add(c); }
  return g;
}
// juntas de dilatación sobre una losa (centro x0,z0; ancho w en x, fondo d en z; paso en m)
const mJunta = S('#2e2b27', { roughness: 0.95, metalness: 0 });
export function juntas(p, x0, z0, w, d, y, paso = 4.5, ancho = 0.05) {
  for (let x = x0 - w / 2 + paso; x < x0 + w / 2 - 0.5; x += paso) rb(p, ancho, 0.02, d - 0.2, mJunta, x, y, z0, 0.004, 1);
  for (let z = z0 - d / 2 + paso; z < z0 + d / 2 - 0.5; z += paso) rb(p, w - 0.2, 0.02, ancho, mJunta, x0, y + 0.002, z, 0.004, 1);
}
// atlas de manchas (alfa variable, color uniforme por celda: sin halos en los mipmaps). Celdas 256 px, 4x2:
// 0 aceite, 1 óxido (gotera vertical), 2 polvo, 3 derrame de mineral, 4 mugre de base (vertical), 5 huella de neumático, 6 lodo húmedo, 7 derrame de concentrado
export const texDecales = () => una('decales', () => {
  const W = 1024, H = 512, c = lienzo(W, H), x = c.getContext('2d'), r = rng(91); x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  const blob = (cx, cy, rad, a) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, rad); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.55, `rgba(255,255,255,${a * 0.6})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(cx - rad, cy - rad, rad * 2, rad * 2); };
  const celda = (i, f) => { x.save(); x.translate((i % 4) * 256, Math.floor(i / 4) * 256); x.beginPath(); x.rect(5, 5, 246, 246); x.clip(); f(); x.restore(); };
  const gauss = () => (r() + r() + r() - 1.5) / 1.5;
  celda(0, () => { for (let i = 0; i < 6; i++) blob(128 + gauss() * 40, 128 + gauss() * 40, 40 + r() * 50, 0.8); blob(128, 128, 50, 0.7); for (let i = 0; i < 24; i++) blob(128 + gauss() * 100, 128 + gauss() * 100, 3 + r() * 7, 0.9); });
  celda(1, () => { blob(128, 16, 80, 0.45); for (let i = 0; i < 6; i++) { const px = 40 + r() * 176, len = 100 + r() * 140, w = 10 + r() * 16, n = Math.floor(len / 5); for (let k = 0; k < n; k++) blob(px + Math.sin(k * 0.3 + i) * 3, 14 + k * 5, w * (0.9 - 0.3 * k / n), 0.34 * Math.pow(1 - k / n, 1.3)); } });
  celda(2, () => { for (let i = 0; i < 14; i++) { x.save(); x.translate(128 + gauss() * 40, 128 + gauss() * 30); x.rotate(r() * 3); x.scale(1.6, 1); blob(0, 0, 40 + r() * 50, 0.45); x.restore(); } for (let i = 0; i < 420; i++) { x.fillStyle = `rgba(255,255,255,${(r() * 0.5).toFixed(2)})`; const q = 1 + r() * 2.4; x.fillRect(128 + gauss() * 105, 128 + gauss() * 105, q, q); } });
  celda(3, () => { for (let i = 0; i < 9; i++) blob(128 + gauss() * 42, 128 + gauss() * 42, 38 + r() * 42, 0.95); for (let i = 0; i < 900; i++) { const q = r() < 0.1 ? 2.5 + r() * 3.5 : 0.8 + r() * 2.2; x.fillStyle = `rgba(255,255,255,${(0.55 + r() * 0.45).toFixed(2)})`; const px = 128 + gauss() * 112, py = 128 + gauss() * 112; x.beginPath(); x.ellipse(px, py, q * (0.8 + r() * 0.6), q * (0.7 + r() * 0.5), r() * 3, 0, 7); x.fill(); } });
  celda(4, () => { const hh = []; for (let i = 0; i < 246; i++) hh.push(0.55 + 0.45 * (Math.sin(i * 0.07 + 1) * 0.5 + Math.sin(i * 0.19) * 0.3 + r() * 0.2)); for (let i = 0; i < 246; i++) { const hgt = 246 * hh[i] * 0.85; const g = x.createLinearGradient(0, 251, 0, 251 - hgt); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.5, 'rgba(255,255,255,0.3)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(5 + i, 251 - hgt, 1.2, hgt); } });
  celda(5, () => { x.fillStyle = 'rgba(255,255,255,0.0)'; const g = x.createLinearGradient(40, 0, 216, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.18, 'rgba(255,255,255,0.8)'); g.addColorStop(0.82, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(40, 0, 176, 256); x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineWidth = 5; for (let y = -10; y < 270; y += 22) { x.beginPath(); x.moveTo(60, y); x.lineTo(128, y + 12); x.lineTo(196, y); x.stroke(); } for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(0,0,0,${(r() * 0.3).toFixed(2)})`; x.fillRect(40 + r() * 176, r() * 256, 2, 2); } });
  celda(6, () => { for (let i = 0; i < 6; i++) blob(128 + gauss() * 36, 128 + gauss() * 36, 36 + r() * 40, 0.85); x.strokeStyle = 'rgba(255,255,255,0.18)'; x.lineWidth = 2; for (let i = 0; i < 4; i++) { x.beginPath(); x.ellipse(128, 128, 60 + i * 12 + r() * 8, 48 + i * 10 + r() * 8, r(), 0, 7); x.stroke(); } });
  celda(7, () => { for (let i = 0; i < 6; i++) blob(128 + gauss() * 34, 128 + gauss() * 34, 30 + r() * 36, 0.9); for (let i = 0; i < 380; i++) { x.fillStyle = `rgba(255,255,255,${(0.5 + r() * 0.5).toFixed(2)})`; const q = 1 + r() * 2.2; x.fillRect(128 + gauss() * 100, 128 + gauss() * 100, q, q); } });
  const tint = [[22, 20, 18, 0.9], [128, 66, 32, 0.75], [196, 176, 136, 0.55], [78, 62, 48, 0.92], [26, 23, 20, 0.85], [20, 20, 22, 0.95], [58, 64, 68, 0.8], [82, 86, 46, 0.92]];
  const im = x.getImageData(0, 0, W, H), d = im.data;
  for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) { const k = (yy * W + xx) * 4, ci = (xx >> 8) + (yy >> 8) * 4, t = tint[ci]; const a = d[k] / 255 * t[3]; d[k] = t[0]; d[k + 1] = t[1]; d[k + 2] = t[2]; d[k + 3] = Math.min(255, a * 255); }
  x.putImageData(im, 0, 0); return tex(c);
});
let MDEC = null;
export const matDecal = () => MDEC || (MDEC = (() => { const m = new THREE.MeshStandardMaterial({ map: texDecales(), transparent: true, depthWrite: false, roughness: 0.92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); m.userData.decal = true; return m; })());
export const esDecal = (q) => !!(q.material && q.material.userData && q.material.userData.decal);
const decalGeo = (w, h, i, inset = 0.012) => { const g = new THREE.PlaneGeometry(w, h), u = g.attributes.uv, u0 = (i % 4) * 0.25, v0 = (1 - Math.floor(i / 4)) * 0.5; for (let k = 0; k < u.count; k++) u.setXY(k, u0 + inset + u.getX(k) * (0.25 - inset * 2), v0 + inset + u.getY(k) * (0.5 - inset * 2)); return g; };
// mancha horizontal (celda i del atlas) con giro ry
export function manchaSuelo(p, i, x, y, z, w, d, ry = 0) { const o = new THREE.Mesh(decalGeo(w, d, i), matDecal()); o.rotation.order = 'YXZ'; o.rotation.set(-Math.PI / 2, ry, 0); o.position.set(x, y, z); o.userData.decal = true; p.add(o); return o; }
// mancha vertical sobre una pared que mira hacia ry (0 = +z)
export function manchaPared(p, i, x, y, z, w, h, ry = 0) { const o = new THREE.Mesh(decalGeo(w, h, i), matDecal()); o.rotation.y = ry; o.position.set(x, y, z); o.userData.decal = true; p.add(o); return o; }
// cuadrilátero de huella entre dos puntos del suelo (a -> b), ancho w
export function huella(p, a, b, w, y = 0.02, cel = 5) {
  const d = new V3().subVectors(b, a).setY(0); const L = d.length(); if (L < 1e-3) return null; const nx = -d.z / L * w / 2, nz = d.x / L * w / 2;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([a.x - nx, a.y + y, a.z - nz, a.x + nx, a.y + y, a.z + nz, b.x + nx, b.y + y, b.z + nz, b.x - nx, b.y + y, b.z - nz], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const c0 = cel % 4, r0 = Math.floor(cel / 4), u0 = c0 * 0.25 + 0.01, u1 = c0 * 0.25 + 0.24, v0 = (1 - r0) * 0.5 + 0.01, v1 = v0 + 0.48, rep = 0; g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v1], 2)); void rep;
  g.setIndex([0, 1, 2, 0, 2, 3]); const o = new THREE.Mesh(g, matDecal()); o.userData.decal = true; p.add(o); return o;
}

// ---------- fusión por material (conserva uv, normales suaves e índice) ----------
const VCM = new Map();
export function fundir(root, { sombra = true } = {}) {
  root.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(); const grupos = new Map(); const quitar = [];
  const m4 = new THREE.Matrix4();
  const rec = (o) => {
    for (const c of o.children.slice()) {
      if (c.userData.keep) continue;
      if (c.isMesh && !c.isInstancedMesh && !Array.isArray(c.material) && c.geometry.attributes.position && !c.userData.sinFundir && c.visible) {
        let mt = c.material; const vcOk = mt.userData.vc || mt.userData.vcKey; let key = mt.uuid, forzCol = false;
        if (vcOk) { const rq = mt.roughness < 0.42 ? 0.34 : mt.roughness < 0.6 ? 0.5 : mt.roughness < 0.8 ? 0.7 : 0.92, mq = mt.metalness < 0.15 ? 0.05 : mt.metalness < 0.45 ? 0.3 : 0.65; const k = mt.userData.vcKey || ('vc|' + rq + '|' + mq); if (!VCM.has(k)) { const nm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: rq, metalness: mq, vertexColors: true }); nm.userData.vcKey = k; try { detalle(nm, { espacio: 'obj', escala: 0.9, fuerza: 0.24, relieve: 0.05, polvo: mq > 0.1 ? 0.6 : 0.25 }); } catch (e) { /* sin detalle */ } VCM.set(k, nm); } mt = VCM.get(k); key = k; forzCol = true; }
        let g = grupos.get(key); if (!g) { g = { mat: mt, pos: [], nor: [], uv: [], col: [], idx: [], n: 0, conCol: forzCol || !!c.geometry.attributes.color }; grupos.set(key, g); }
        const matCol = c.material.userData.vc ? c.material.color : null;
        const geo = c.geometry; c.updateWorldMatrix(true, false); m4.multiplyMatrices(inv, c.matrixWorld); const nm = new THREE.Matrix3().getNormalMatrix(m4); const flip = m4.determinant() < 0;
        const P = geo.attributes.position, N = geo.attributes.normal, U = geo.attributes.uv, C = geo.attributes.color; const v = new V3(), nv = new V3();
        for (let i = 0; i < P.count; i++) {
          v.fromBufferAttribute(P, i).applyMatrix4(m4); g.pos.push(v.x, v.y, v.z);
          if (N) { nv.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); if (flip) nv.negate(); g.nor.push(nv.x, nv.y, nv.z); } else g.nor.push(0, 1, 0);
          if (U) g.uv.push(U.getX(i), U.getY(i)); else g.uv.push(0, 0);
          if (g.conCol) { if (matCol) g.col.push(matCol.r, matCol.g, matCol.b); else if (C) g.col.push(C.getX(i), C.getY(i), C.getZ(i)); else g.col.push(1, 1, 1); }
        }
        const I = geo.index; const cnt = I ? I.count : P.count;
        for (let k = 0; k < cnt; k += 3) { const a = I ? I.getX(k) : k, b = I ? I.getX(k + 1) : k + 1, d = I ? I.getX(k + 2) : k + 2; if (flip) g.idx.push(g.n + a, g.n + d, g.n + b); else g.idx.push(g.n + a, g.n + b, g.n + d); }
        g.n += P.count; quitar.push(c);
      } else rec(c);
    }
  };
  rec(root); for (const c of quitar) c.parent.remove(c);
  let tris = 0;
  for (const g of grupos.values()) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    if (g.conCol) geo.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3)); geo.setIndex(g.n > 65000 ? new THREE.Uint32BufferAttribute(g.idx, 1) : new THREE.Uint16BufferAttribute(g.idx, 1));
    const me = new THREE.Mesh(geo, g.mat); me.castShadow = sombra; me.receiveShadow = sombra; root.add(me); tris += g.idx.length / 3;
  }
  root.userData.tris = tris; return root;
}

// ---------- partículas GPU (polvo, vapor, chispas): posición por fase, sin actualizar buffers ----------
const VS = `attribute vec4 aSeed; uniform float uTime, uViewH, uSize, uLife, uRise, uGrow, uGravity, uAlpha, uRun; uniform vec3 uSpread, uWind;
varying float vA; varying float vT;
void main(){
  float ph = fract(uTime / uLife + aSeed.x);
  vec3 p = position + vec3((aSeed.y - 0.5) * uSpread.x, uRise * (0.35 + 0.65 * aSeed.z), (aSeed.w - 0.5) * uSpread.z) * ph + vec3(uWind.x, uGravity, uWind.z) * ph * ph;
  p.y += (aSeed.z - 0.5) * uSpread.y;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  float s = uSize * (0.6 + 0.8 * aSeed.w) * (1.0 + ph * uGrow);
  gl_PointSize = s * uViewH * 0.5 * projectionMatrix[1][1] / max(0.5, -mv.z);
  vA = smoothstep(0.0, 0.1, ph) * pow(1.0 - ph, 1.4) * uAlpha * uRun; vT = ph + aSeed.x * 6.0;
  gl_Position = projectionMatrix * mv;
}`;
const FS = `uniform sampler2D uTex; uniform vec3 uColor; uniform float uNoche, uTwinkle; varying float vA; varying float vT;
void main(){ vec4 t = texture2D(uTex, gl_PointCoord); float a = t.a * vA * (1.0 - uTwinkle + uTwinkle * (0.55 + 0.45 * sin(vT * 40.0)));
  if (a < 0.003) discard; gl_FragColor = vec4(uColor * mix(1.0, 0.32, uNoche), a); }`;
const tmpV = new THREE.Vector2();
export function nubePuntos(n, o) {
  const { origen, spread = [2, 0, 2], rise = 4, wind = [0.6, 0, 0], grav = 0, size = 1.5, grow = 1.6, life = 4, alpha = 0.5, color = '#cdbfae', aditivo = false, twinkle = 0, run = () => E.run, textura = texPuff(), seed = 1 } = o;
  const r = rng(seed); const pos = new Float32Array(n * 3), sd = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { pos[i * 3] = origen[0]; pos[i * 3 + 1] = origen[1]; pos[i * 3 + 2] = origen[2]; sd[i * 4] = i / n + r() * 0.02; sd[i * 4 + 1] = r(); sd[i * 4 + 2] = r(); sd[i * 4 + 3] = r(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(sd, 4));
  const u = {
    uTime: { value: 0 }, uViewH: { value: 800 }, uSize: { value: size }, uLife: { value: life }, uRise: { value: rise }, uGrow: { value: grow }, uGravity: { value: grav }, uAlpha: { value: alpha }, uRun: { value: 0 },
    uSpread: { value: new V3(...spread) }, uWind: { value: new V3(...wind) }, uTex: { value: textura }, uColor: { value: new THREE.Color(color) }, uNoche: { value: 0 }, uTwinkle: { value: twinkle },
  };
  const mat = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: aditivo ? THREE.AdditiveBlending : THREE.NormalBlending, fog: false });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 4; pts.userData.keep = true;
  pts.onBeforeRender = (rd) => { u.uTime.value = performance.now() / 1000; u.uViewH.value = rd.getRenderTarget()?.height || rd.getDrawingBufferSize(tmpV).y; u.uRun.value = run(); u.uNoche.value = noche(); };
  return pts;
}
