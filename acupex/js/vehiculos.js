// Vehículos HD de ACUPEX: volquete, camión de mineral, camión de concentrado y cargador.
// Carrocerías redondeadas (RoundedBox, extrusiones con bisel, lathe), pintura metálica con barniz,
// faros con luz, humo de escape, llantas con dibujo. Geometrías y materiales compartidos.
import * as THREE from './vendor/three.module.min.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { detalle, texLogo, texHumo, rocaSuave, nitido, marca } from './hd.js';
import { matMineral } from './mundo.js';
import { rng } from './util.js';

const MOVIL = matchMedia('(max-width: 820px), (pointer: coarse)').matches;
let BAJA = false, MUY = false; // construcción de media (BAJA) y baja (MUY) resolución para LOD
const q = (n) => (MUY ? Math.max(3, Math.round(n * 0.25)) : BAJA ? Math.max(3, Math.round(n * 0.4)) : MOVIL ? Math.max(6, Math.round(n * 0.65)) : n);
const bajo = (f, muy = false) => { BAJA = true; MUY = muy; try { return f(); } finally { BAJA = false; MUY = false; } };
const PI = Math.PI;

// ---------------------------------------------------------------- utilidades de geometría
const memo = new Map();
const mm = (k, f) => { if (MUY) k = '~~' + k; else if (BAJA) k = '~' + k; let v = memo.get(k); if (v === undefined) { v = f(); memo.set(k, v); } return v; };
const RB = (w, h, d, r = 0.05, s = 2) => mm('rb' + [w, h, d, r, s], () => BAJA ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, MOVIL ? 1 : r < 0.2 ? 2 : 3, Math.min(r * (r > 0.06 ? 0.65 : 1), w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3)));
const CIL = (rt, rb, h, s = 10) => mm('cil' + [rt, rb, h, s], () => new THREE.CylinderGeometry(rt, rb, h, q(MOVIL ? s : Math.round(s * 1.5))));
const ESF = (r, a = 12, b = 8) => mm('esf' + [r, a, b], () => new THREE.SphereGeometry(r, q(a), q(b)));

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function unir(list) {
  let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, ov * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, ov * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, ov * 2);
    if (g.index) { for (let i = 0; i < g.index.count; i++) idx[oi++] = g.index.array[i] + ov; } else { for (let i = 0; i < n; i++) idx[oi++] = ov + i; }
    ov += n;
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); r.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  r.setIndex(new THREE.BufferAttribute(idx, 1)); r.computeBoundingSphere(); r.computeBoundingBox();
  return r;
}
// normales suaves con ángulo de pliegue (para extrusiones biseladas)
function suavizar(geo, ang = 45) {
  const g = geo.index ? geo.toNonIndexed() : geo; const p = g.attributes.position; const nT = p.count / 3;
  const fn = new Float32Array(nT * 3), ar = new Float32Array(nT); const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const map = new Map(); const key = (i) => Math.round(p.getX(i) * 2000) + '_' + Math.round(p.getY(i) * 2000) + '_' + Math.round(p.getZ(i) * 2000);
  for (let f = 0; f < nT; f++) {
    a.fromBufferAttribute(p, f * 3); b.fromBufferAttribute(p, f * 3 + 1); c.fromBufferAttribute(p, f * 3 + 2);
    b.sub(a); c.sub(a); b.cross(c); const l = b.length(); ar[f] = l; if (l > 0) b.divideScalar(l); fn[f * 3] = b.x; fn[f * 3 + 1] = b.y; fn[f * 3 + 2] = b.z;
    for (let k = 0; k < 3; k++) { const kk = key(f * 3 + k); let L = map.get(kk); if (!L) { L = []; map.set(kk, L); } L.push(f); }
  }
  const cs = Math.cos(ang * PI / 180); const nor = new Float32Array(p.count * 3);
  for (let f = 0; f < nT; f++) for (let k = 0; k < 3; k++) {
    const L = map.get(key(f * 3 + k)); let x = 0, y = 0, z = 0;
    for (const o of L) { const d = fn[f * 3] * fn[o * 3] + fn[f * 3 + 1] * fn[o * 3 + 1] + fn[f * 3 + 2] * fn[o * 3 + 2]; if (d >= cs) { x += fn[o * 3] * ar[o]; y += fn[o * 3 + 1] * ar[o]; z += fn[o * 3 + 2] * ar[o]; } }
    const l = Math.hypot(x, y, z) || 1; const i = (f * 3 + k) * 3; nor[i] = x / l; nor[i + 1] = y / l; nor[i + 2] = z / l;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return g;
}
// polígono con esquinas redondeadas (radio por vértice)
function poli(pts, r) {
  const s = new THREE.Shape(); const n = pts.length;
  for (let i = 0; i < n; i++) {
    const P = pts[i], A = pts[(i + n - 1) % n], B = pts[(i + 1) % n]; const rr = Array.isArray(r) ? r[i] : r;
    const da = Math.hypot(A[0] - P[0], A[1] - P[1]), db = Math.hypot(B[0] - P[0], B[1] - P[1]);
    const ta = Math.min(rr, da / 2) / da, tb = Math.min(rr, db / 2) / db;
    const ax = P[0] + (A[0] - P[0]) * ta, ay = P[1] + (A[1] - P[1]) * ta, bx = P[0] + (B[0] - P[0]) * tb, by = P[1] + (B[1] - P[1]) * tb;
    if (i === 0) s.moveTo(ax, ay); else s.lineTo(ax, ay);
    s.quadraticCurveTo(P[0], P[1], bx, by);
  }
  s.closePath(); return s;
}
// perfil (z,y) extruido a lo ancho (eje x), con bisel redondo
function extruLat(shape, ancho, b = 0.15, seg = 3, ang = 50) {
  b *= 0.65;
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, ancho - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: BAJA ? 1 : q(Math.min(seg, 2)), curveSegments: q(5) });
  g.rotateY(-PI / 2); g.computeBoundingBox(); const bb = g.boundingBox; g.translate(-(bb.min.x + bb.max.x) / 2, 0, 0);
  return suavizar(g, ang);
}
// perfil (x,y) extruido a lo largo (eje z) desde z=0
function extruLargo(shape, largo, b = 0.04) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, largo - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 1, curveSegments: q(6) });
  g.translate(0, 0, b); return suavizar(g, 50);
}

// ---------------------------------------------------------------- materiales
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, ...o });
const PINT = new Map();
function pintura(hex, o = {}) {
  const base = { color: '#ffffff', vertexColors: true, metalness: 0.5, roughness: 0.42, ...o };
  const m = MOVIL ? new THREE.MeshStandardMaterial(base) : new THREE.MeshPhysicalMaterial({ clearcoat: 0.85, clearcoatRoughness: 0.16, ...base });
  PINT.set(m, new THREE.Color(hex)); return detalle(m, { escala: 0.55, fuerza: 0.17, relieve: 0.01, polvo: 0.4 });
}
// metales/gomas con color por vértice: reciben polvo, óxido y rayones en los bajos igual que la pintura (k = polvo, r = óxido/desgaste)
function sucio(hex, o = {}, k = 0.6, r = 0.6) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, ...o });
  const c = new THREE.Color(hex); c.kd = k; c.kx = r; PINT.set(m, c); return detalle(m, { escala: 1.1, fuerza: 0.16, relieve: 0.018, polvo: 0.7 });
}
const M = {
  naranja: pintura('#d4601c'), azul: pintura('#14305c'), crema: pintura('#e6dccb', { metalness: 0.25 }),
  cobre: sucio('#b9743c', { metalness: 0.85, roughness: 0.34 }, 0.55, 0.5),
  acero: sucio('#8d959e', { metalness: 0.85, roughness: 0.4 }, 0.6, 0.7), aceroOsc: sucio('#3b4149', { metalness: 0.7, roughness: 0.5 }, 0.7, 0.8),
  cromo: sucio('#e2e6ea', { metalness: 1, roughness: 0.14 }, 0.42, 0.1), negro: sucio('#16171a', { metalness: 0.15, roughness: 0.72 }, 0.55, 0.15),
  goma: sucio('#101012', { metalness: 0, roughness: 0.9 }, 0.8, 0.1),
  // pasadores/articulaciones engrasados, cilindros hidráulicos pintados, zinc de tornillería
  grasa: sucio('#2a2623', { metalness: 0.65, roughness: 0.55 }, 0.7, 0.4), hidr: sucio('#4a505a', { metalness: 0.6, roughness: 0.42 }, 0.65, 0.5),
  vidrio: std('#16293d', { metalness: 0.7, roughness: 0.07 }),
  vidrioT: std('#456b8c', { metalness: 0.3, roughness: 0.05, transparent: true, opacity: 0.42, depthWrite: false, emissive: '#0d2236', emissiveIntensity: 0.35, envMapIntensity: 1.8 }),
  revLuz: std('#e8ecf5', { emissive: '#ffffff', emissiveIntensity: 0.0, roughness: 0.2, metalness: 0.1 }),
  baliza: std('#d98a10', { emissive: '#ffa820', emissiveIntensity: 0.15, roughness: 0.25, metalness: 0.1 }),
  casco: std('#f0b400', { roughness: 0.4, metalness: 0.1 }),
  interior: std('#56626d', { roughness: 0.9, metalness: 0 }), goma2: sucio('#0c0c0e', { roughness: 0.85, metalness: 0 }, 0.8, 0.1),
  rim: std('#4a5059', { metalness: 0.8, roughness: 0.38, side: THREE.DoubleSide }),  // polvo: ver conPolvo()
  faro: std('#fff4d6', { emissive: '#ffe9b0', emissiveIntensity: 0.9, metalness: 0.1, roughness: 0.15 }),
  rojo: std('#a01510', { emissive: '#ff2a18', emissiveIntensity: 0.7, roughness: 0.3 }),
  ambar: std('#d98a10', { emissive: '#ffa820', emissiveIntensity: 0.8, roughness: 0.3 }),
  cobreCri: std('#d6803f', { metalness: 0.92, roughness: 0.26, emissive: '#3d1405', emissiveIntensity: 0.2, flatShading: true }),
  malCri: std('#22ab7d', { metalness: 0.15, roughness: 0.34, emissive: '#0b5a3d', emissiveIntensity: 0.3, flatShading: true }),
};
// vidrio con reflejo de cielo: degradado azul-horizonte-tierra + brillos diagonales
(() => { const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#9cc4e6'); g.addColorStop(0.38, '#d9e6ee'); g.addColorStop(0.52, '#8fa6b4'); g.addColorStop(0.62, '#3a4a55'); g.addColorStop(1, '#171f27'); x.fillStyle = g; x.fillRect(0, 0, 128, 256);
  x.fillStyle = 'rgba(255,255,255,.38)'; x.beginPath(); x.moveTo(20, 0); x.lineTo(52, 0); x.lineTo(14, 256); x.lineTo(-18, 256); x.fill(); x.fillStyle = 'rgba(255,255,255,.2)'; x.beginPath(); x.moveTo(70, 0); x.lineTo(84, 0); x.lineTo(46, 256); x.lineTo(32, 256); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; M.vidrioT.map = t; M.vidrioT.color.set('#ffffff'); M.vidrioT.opacity = 0.7; M.vidrioT.metalness = 0.55; M.vidrioT.roughness = 0.03; M.vidrioT.emissive.set('#1a3550'); M.vidrioT.emissiveIntensity = 0.22; M.vidrioT.needsUpdate = true; })();
// lente de faro: facetas verticales + rejilla de LED (textura compartida, sin geometría extra)
(() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#fff1cf'; x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 32; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,.55)' : 'rgba(120,90,40,.28)'; x.fillRect(i * 8, 0, 4, 128); }
  x.strokeStyle = 'rgba(60,40,10,.35)'; x.lineWidth = 2; for (let j = 1; j < 4; j++) { x.beginPath(); x.moveTo(0, j * 32); x.lineTo(256, j * 32); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; M.faro.map = t; M.faro.emissiveMap = t; M.faro.needsUpdate = true; })();
conPolvo(M.rim);
const DUST = new THREE.Color('#8a7456'), WORN = new THREE.Color('#a29d94'), RUST = new THREE.Color('#7a421f');
let _logo = null;
const matLogo = () => _logo || (_logo = new THREE.MeshStandardMaterial({ map: texLogo(512, 160), transparent: true, roughness: 0.55, metalness: 0.1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
// textura de dibujo de llanta (compartida)
const _lados = new Map();
function texLado(side, seed) {
  const k = side + seed; let t = _lados.get(k); if (t) return t;
  const W = 1536, H = 384; const [c, x] = nitido(W, H); const R = rng(seed);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.save(); x.translate(W / 2, H * 0.43); x.scale(0.78, 1);
  x.font = '900 300px Impact, "Arial Narrow", "Helvetica Neue", Arial, sans-serif'; x.lineJoin = 'round';
  x.lineWidth = 40; x.strokeStyle = '#fff4e6'; marca(x, 'ACUPEX', 0, 0, '#d9631e', true);
  x.fillStyle = '#0d1a33'; marca(x, 'ACUPEX', 0, 0); x.restore();
  x.fillStyle = 'rgba(18,10,6,.9)'; x.fillRect(W * 0.16, H * 0.835, W * 0.68, 30); x.fillStyle = '#e08a47'; x.fillRect(W * 0.165, H * 0.845, W * 0.67, 18);
  // desgaste y suciedad
  x.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 90; i++) { x.globalAlpha = 0.25 + R() * 0.4; x.beginPath(); x.ellipse(R() * W, R() * H, 2 + R() * 9, 1 + R() * 3, R() * 3, 0, 7); x.fill(); }
  for (let i = 0; i < 14; i++) { x.globalAlpha = 0.5; x.lineWidth = 1.5; x.beginPath(); const sx = R() * W, sy = R() * H; x.moveTo(sx, sy); x.lineTo(sx + (R() - 0.5) * 120, sy + (R() - 0.5) * 30); x.stroke(); }
  x.globalAlpha = 1; x.globalCompositeOperation = 'source-atop';
  const d = x.createLinearGradient(0, 0, 0, H); d.addColorStop(0, 'rgba(120,98,70,0)'); d.addColorStop(0.55, 'rgba(120,98,70,.12)'); d.addColorStop(1, 'rgba(120,98,70,.62)'); x.fillStyle = d; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 200; i++) { x.fillStyle = 'rgba(110,88,60,' + (0.1 + R() * 0.25) + ')'; x.fillRect(R() * W, R() * H, 1 + R() * 4, 1 + R() * 3); }
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; _lados.set(k, t); return t;
}
const _mLado = new Map();
const matLado = (side) => { let m = _mLado.get(side); if (!m) { m = new THREE.MeshStandardMaterial({ map: texLado(side, side > 0 ? 7 : 19), transparent: true, roughness: 0.55, metalness: 0.1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); _mLado.set(side, m); } return m; };
function logoTolva(P, w, H, zc, h) {
  const g = mm('planoT' + h, () => new THREE.PlaneGeometry(h * 4, h));
  for (const sd of [1, -1]) P.add(g, matLado(sd), sd * (w / 2 + 0.065), H * 0.58, zc, 0, sd * PI / 2, 0);
}
let _tread = null;
function texTread() {
  if (_tread) return _tread;
  const W = 1024, H = 256; const [c, x] = nitido(W, H);
  x.fillStyle = '#17171a'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#4c4c51'; const n = 26, lw = W / n;
  for (let i = 0; i < n; i++) { const u = i * lw;
    for (const sg of [-1, 1]) { x.beginPath(); const yc = H / 2, y1 = yc + sg * 52;
      x.moveTo(u + lw * 0.5, yc + sg * 4); x.lineTo(u + lw * 0.98, y1); x.lineTo(u + lw * 0.98, y1 + sg * 6); x.lineTo(u + lw * 0.5, yc + sg * 14); x.closePath(); x.fill();
      x.beginPath(); x.moveTo(u + lw * 0.5, yc + sg * 4); x.lineTo(u + lw * 0.02, y1); x.lineTo(u + lw * 0.02, y1 + sg * 6); x.lineTo(u + lw * 0.5, yc + sg * 14); x.closePath(); x.fill(); } }
  x.fillStyle = '#5d5d63'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 30px Impact, "Arial Narrow", Arial, sans-serif';
  for (const yy of [30, 226]) { for (let k = 0; k < 2; k++) x.fillText('ACUPEX  \u2022  MINERO  \u2022  24.00R35', W * (0.25 + k * 0.5), yy); x.fillRect(0, yy + (yy < 100 ? 22 : -22), W, 3); }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; t.colorSpace = THREE.SRGBColorSpace; _tread = t; return t;
}
const CAPUZ = new THREE.MeshStandardMaterial({ color: '#b9743c', metalness: 0.85, roughness: 0.34 });
let _llanta = null;
const matLlanta = () => _llanta || (_llanta = (() => { const t = texTread(); const m = new THREE.MeshStandardMaterial({ color: '#d8d8d8', map: t, bumpMap: t, bumpScale: 2.6, roughness: 0.9, metalness: 0 }); return conPolvo(m); })());

// ---------------------------------------------------------------- partes fusionadas por material, con polvo en los bajos
class Parte {
  constructor(yOff = 0, keepLogo = false) { this.m = new Map(); this.yOff = yOff; this.keepLogo = keepLogo; }
  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    if (MUY) { if (!geo.boundingBox) geo.computeBoundingBox(); const b = geo.boundingBox; if (Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) * Math.max(sx, sy, sz) < 0.9) return this; }
    const g = geo.clone().applyMatrix4(_m); let L = this.m.get(mat); if (!L) { L = []; this.m.set(mat, L); } L.push(g); return this;
  }
  build() {
    const out = [];
    for (const [mat, L] of this.m) {
      const geo = unir(L); L.forEach((g) => g.dispose());
      const base = PINT.get(mat);
      if (base) {
        const p = geo.attributes.position, n = p.count, col = new Float32Array(n * 3), c = new THREE.Color();
        const kd = base.kd === undefined ? 1 : base.kd, kr = base.kx === undefined ? 1 : base.kx;
        for (let i = 0; i < n; i++) {
          const x = p.getX(i), y = p.getY(i) + this.yOff, z = p.getZ(i);
          const ruido = Math.sin(x * 2.1 + z * 0.9) * Math.sin(z * 1.7 - y * 1.3) * 0.5 + 0.5;
          const d = Math.min(0.72, kd * Math.pow(Math.max(0, (2.2 - y) / 2.2), 1.45) * 0.82 + ruido * 0.09 * Math.max(0, (3.0 - y) / 3.0) + Math.max(0, Math.sin(x * 9.0 + z * 0.7) * Math.sin(z * 3.1)) * 0.07 * Math.max(0, (3.4 - y) / 3.4));
          const v = 1 + (ruido - 0.5) * 0.06;
          const h2 = Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 43758.5; const ga = Math.max(0, (h2 - Math.floor(h2)) - 0.9) * 5 * (y < 3.4 ? 1 : 0.4); const ox = Math.max(0, Math.sin(x * 3.7 + z * 2.3) * Math.sin(z * 1.9 + y * 4.1) - 0.45) * 1.6 * Math.max(0, (2.7 - y) / 2.7); c.copy(base).multiplyScalar(v).lerp(RUST, Math.min(0.5, ox * 0.5) * kr).lerp(DUST, d).lerp(WORN, ga * 0.5 * kr); col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      }
      out.push({ geo, mat });
    }
    return BAJA ? fundir(out, this.keepLogo) : out;
  }
}
// niveles medio/bajo: todo en UNA malla con color por vértice (material único), solo el logo ACUPEX queda aparte
const MLOD = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.58, metalness: 0.3 });
const _cV = new THREE.Color('#33485e');
function geoColor(geo, c) { const n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; }
function unirC(list) {
  let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni); let ov = 0, oi = 0;
  for (const g of list) { const n = g.attributes.position.count; pos.set(g.attributes.position.array, ov * 3); if (g.attributes.normal) nor.set(g.attributes.normal.array, ov * 3); col.set(g.attributes.color.array, ov * 3);
    if (g.index) { for (let i = 0; i < g.index.count; i++) idx[oi++] = g.index.array[i] + ov; } else { for (let i = 0; i < n; i++) idx[oi++] = ov + i; } ov += n; }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); r.setAttribute('color', new THREE.BufferAttribute(col, 3)); r.setIndex(new THREE.BufferAttribute(idx, 1)); r.computeBoundingSphere(); return r;
}
function fundir(lista, keepLogo = false) {
  const cs = [], logos = [];
  for (const { geo, mat } of lista) {
    if (mat === _logo) { if (keepLogo) logos.push(geo); continue; }
    if (mat.transparent && mat !== M.vidrioT) continue;
    if (mat.map && mat !== M.vidrioT && mat !== MLOD) continue;
    if (geo.attributes.color) cs.push(geo); else cs.push(geoColor(geo.clone(), mat === M.vidrioT ? _cV : mat.color));
  }
  const out = []; if (cs.length) out.push({ geo: unirC(cs), mat: MLOD }); if (logos.length) out.push({ geo: unir(logos), mat: _logo });
  return out;
}
function montar(parent, lista, cambios, sombra = true) {
  for (const { geo, mat } of lista) {
    const me = new THREE.Mesh(geo, (cambios && cambios.get(mat)) || mat);
    if (mat === _logo) { me.castShadow = false; me.renderOrder = 2; } else { me.castShadow = sombra && !mat.transparent; me.receiveShadow = !mat.transparent; }
    parent.add(me);
  }
}

// ---------------------------------------------------------------- llantas: eje con dos ruedas (gira en x)
// polvo/barro por vértice (atributo aDust, 0..1) mezclado en el shader: llantas y aros
function conPolvo(m) {
  m.customProgramCacheKey = () => 'polvoRueda';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aDust; varying float vDust;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDust = aDust;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vDust;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.145, 0.085), vDust);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.97, vDust);');
  };
  return m;
}
function polvoRueda(geo, r, ancho, ini, amp) {
  const p = geo.attributes.position, n = p.count, a = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const rad = Math.hypot(y, z) / r, ang = Math.atan2(z, y), ax = Math.abs(x) - ancho;
    const fr = Math.min(1, Math.max(0, (rad - 0.62) / 0.4)); const nz = 0.5 + 0.5 * Math.sin(ang * 5 + ax * 7) * Math.sin(ang * 3.3 - ax * 4.1 + 1.3);
    a[i] = Math.min(0.88, ini + amp * nz * (1.1 - 0.5 * fr) + (1 - fr) * 0.12);
  }
  geo.setAttribute('aDust', new THREE.BufferAttribute(a, 1)); return geo;
}
// tacos de la banda de rodadura en chevron (geometría real, solo cerca)
function tacos(r, hw, N) {
  const L = [];
  for (let i = 0; i < N; i++) {
    const ph = (i / N) * PI * 2; const pos = [[0.2, 1, 0.5], [-0.2, 1, -0.5], [0.62, 0.985, 0.35], [-0.62, 0.985, -0.35]];
    for (const [b, rf, sk] of pos) {
      const rh = 0.045 * r, aw = hw * (Math.abs(b) < 0.4 ? 0.52 : 0.4), arc = (2 * PI * r / N) * 0.46;
      const g = new THREE.BoxGeometry(rh, aw, arc); g.rotateX(sk); const ox = (i % 2) * 0 ;
      g.translate(r * rf + rh * 0.4, b * hw * 1.0, 0); g.rotateY(-ph);
      const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, 0.03 + (i % 7) * 0.12, 0.5);
      L.push(g);
    }
  }
  return L;
}
function geoEje(r, w, ancho, lejos = false) {
  return mm('eje' + [r, w, ancho, lejos], () => {
    const hw = w / 2, sg = lejos ? 10 : q(MOVIL ? 26 : 44); const T = [], R = [], C = [];
    for (const sg_ of [1, -1]) {
      const pts = []; const tp = [[0.62, -0.88], [0.84, -1], [0.97, -0.8], [1, -0.4], [1, 0.4], [0.97, 0.8], [0.84, 1], [0.62, 0.88]];
      for (const [a, b] of tp) pts.push(new THREE.Vector2(a * r, b * hw));
      const tire = new THREE.LatheGeometry(pts, sg);
      const rp = [[0.0, 0.86], [0.27, 0.8], [0.56, 0.78], [0.63, 0.9], [0.62, 0.5]].map(([a, b]) => new THREE.Vector2(a * r, b * hw));
      const rim = new THREE.LatheGeometry(rp, sg);
      const cp = [[0.0, 1.04], [0.14, 1.0], [0.23, 0.88]].map(([a, b]) => new THREE.Vector2(a * r, b * hw));
      const cap = new THREE.LatheGeometry(cp, lejos ? 6 : q(12));
      const tuercas = []; for (let i = 0; i < (lejos ? 0 : 10); i++) { const a = (i / 10) * PI * 2; const t = new THREE.CylinderGeometry(0.045 * r, 0.045 * r, 0.12 * hw, 6); t.translate(Math.cos(a) * 0.37 * r, 0.9 * hw, Math.sin(a) * 0.37 * r); tuercas.push(t); }
      const tu = tuercas.length ? unir(tuercas) : new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)).setAttribute('normal', new THREE.BufferAttribute(new Float32Array(9), 3)).setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
      const tc = lejos || MOVIL ? [] : tacos(r, hw, 30);
      const extra = tc.length ? unir(tc) : null;
      for (const gg of [tire, rim, cap, tu, extra]) { if (!gg) continue; gg.rotateZ(sg_ > 0 ? -PI / 2 : PI / 2); gg.translate(sg_ * ancho, 0, 0); }
      T.push(tire); if (extra) T.push(extra); R.push(rim, tu); C.push(cap);
    }
    const e = { tire: unir(T), rim: unir(R), cap: unir(C) };
    if (!lejos) { polvoRueda(e.tire, r, ancho, 0.08, 0.34); polvoRueda(e.rim, r, ancho, 0.1, 0.34); }
    return e;
  });
}
const _cT = new THREE.Color('#1c1c1f'), _cR = new THREE.Color('#5b626b'), _cK = new THREE.Color('#b8793c');
function geoEjeUno(r, w, ancho) { return mm('ejeU' + [r, w, ancho], () => { const e = geoEje(r, w, ancho, true); return unirC([geoColor(e.tire.clone(), _cT), geoColor(e.rim.clone(), _cR), geoColor(e.cap.clone(), _cK)]); }); }
const ruedasBake = (ejes, rr, w, ancho) => { const e = geoEjeUno(rr, w, ancho); return ejes.map((z) => ({ geo: e.clone().translate(0, rr, z), mat: MLOD })); };
function crearEje(parent, y, z, r, w, ancho, lista) {
  const g = new THREE.Group(); g.position.set(0, y, z); g.userData.keep = true;
  const lod = new THREE.LOD();
  { const gr = new THREE.Group(); const mk = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; gr.add(m); };
    const e = geoEje(r, w, ancho, false); mk(e.tire, matLlanta()); mk(e.rim, M.rim); mk(e.cap, CAPUZ); lod.addLevel(gr, 0); }
  lod.addLevel(new THREE.Group(), 40); // más allá de 40 m las ruedas (simétricas, sin dibujo) van fundidas en el chasis
  g.add(lod); parent.add(g); lista.push({ g, r }); return g;
}

// guardafangos curvos (estadio) sobre uno o varios ejes consecutivos
function guardafango(zA, zB, yc, r, ancho) {
  return mm('gf' + [zA, zB, yc, r, ancho], () => {
    const ro = r + 0.24, ri = r + 0.1, s = new THREE.Shape(); const n = q(6);
    s.moveTo(zA - ro, yc); s.absarc(zA, yc, ro, PI, PI / 2, true); s.lineTo(zB, yc + ro); s.absarc(zB, yc, ro, PI / 2, 0, true);
    s.lineTo(zB + ri, yc); s.absarc(zB, yc, ri, 0, PI / 2, false); s.lineTo(zA, yc + ri); s.absarc(zA, yc, ri, PI / 2, PI, false); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: ancho - 0.08, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.08, bevelSegments: BAJA ? 1 : 3, curveSegments: n });
    g.rotateY(-PI / 2); g.computeBoundingBox(); g.translate(-(g.boundingBox.min.x + g.boundingBox.max.x) / 2, 0, 0); return suavizar(g, 55);
  });
}

// ---------------------------------------------------------------- carga de mineral: colmo + rocas + cristales
function geoCarga(w, l, h, seed, rocas, nxz) {
  return mm('carga' + [w, l, h, seed, rocas], () => {
    if (MUY) { rocas = Math.round(rocas * 0.25); nxz = [Math.max(6, nxz[0] >> 1), Math.max(8, nxz[1] >> 1)]; }
    const R = rng(seed); const ph = R() * 10, ph2 = R() * 10;
    const alt = (x, z) => {
      const u = x / (w / 2), v = z / (l / 2); let env = (1 - Math.pow(Math.abs(u), 3)) * (1 - Math.pow(Math.abs(v), 2.6)); env = Math.pow(Math.max(0, env), 0.65);
      const n = 0.5 + 0.5 * (Math.sin(x * 2.1 + ph) * Math.cos(z * 1.3 + ph2) * 0.6 + Math.sin(x * 4.7 + z * 3.1 + ph) * 0.25 + Math.sin(z * 0.9 + ph) * 0.3);
      return h * env * (0.55 + 0.45 * Math.min(1, Math.max(0, n)));
    };
    const heap = new THREE.PlaneGeometry(w, l, nxz[0], nxz[1]); heap.rotateX(-PI / 2); const p = heap.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) + (R() - 0.5) * 0.12, z = p.getZ(i) + (R() - 0.5) * 0.12; p.setXYZ(i, x, alt(x, z), z); }
    heap.computeVertexNormals();
    const A = [], B = [heap], CU = [], MA = []; const mats = new THREE.Matrix4();
    for (let i = 0; i < rocas; i++) {
      const x = (R() - 0.5) * w * 0.8, z = (R() - 0.5) * l * 0.86; const rad = (0.22 + R() * 0.32) * Math.min(1, w / 2.6 + 0.35);
      const rg = mm('roca' + (i % 5), () => rocaSuave(1, 1, 3 + (i % 5), 0.4)).clone();
      _e.set(R() * 6, R() * 6, R() * 6); _q.setFromEuler(_e); mats.compose(_p.set(x, alt(x, z) + rad * 0.25, z), _q, _s.set(rad * (0.9 + R() * 0.5), rad * 0.75, rad * (0.9 + R() * 0.4)));
      rg.applyMatrix4(mats); (i % 3 === 0 ? B : A).push(rg);
      if (R() < 0.8) { // racimo de cristales sobre la roca
        const nc = 3 + Math.floor(R() * 3); for (let k = 0; k < nc; k++) {
          const cg = new THREE.ConeGeometry(0.035 + R() * 0.03, 0.18 + R() * 0.2, 5, 1); cg.translate(0, 0.1, 0);
          _e.set((R() - 0.5) * 1.6, R() * 6, (R() - 0.5) * 1.6); _q.setFromEuler(_e);
          mats.compose(_p.set(x + (R() - 0.5) * rad * 1.1, alt(x, z) + rad * 0.6 + R() * rad * 0.25, z + (R() - 0.5) * rad * 1.1), _q, _s.set(1, 1, 1)); cg.applyMatrix4(mats);
          ((i + k) % 2 ? CU : MA).push(cg);
        }
      }
    }
    const fin = (L) => { if (!L.length) return null; const cl = L.map((g) => { const c = g.index ? g : g; if (!c.attributes.uv) c.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count * 2), 2)); return c; }); return unir(cl); };
    return { A: fin(A), B: fin(B), CU: fin(CU), MA: fin(MA) };
  });
}
function matCarga(hex) { return matMineral(hex); }
const _cc = { A: new THREE.Color('#7a6450'), B: new THREE.Color('#5a4636'), CU: new THREE.Color('#b8793c'), MA: new THREE.Color('#2b8f6a') };
function cargaUna(g) { const l = []; for (const k of ['A', 'B', 'CU', 'MA']) if (g[k]) l.push(geoColor(g[k].clone(), _cc[k])); return { U: unirC(l) }; }
function montarCarga(parent, geos, bajo2) {
  if (geos.U) { const me = new THREE.Mesh(geos.U, MLOD); me.castShadow = true; me.receiveShadow = true; parent.add(me); return; }
  if (bajo2) { const lod = new THREE.LOD(); bajo2 = cargaUna(bajo2); const a = new THREE.Group(), b = new THREE.Group(); montarCarga(a, geos); montarCarga(b, bajo2); lod.addLevel(a, 0); lod.addLevel(b, 40); parent.add(lod); return; }
  const mA = matCarga('#7a6450'), mB = matCarga('#5a4636');
  const tr = [[geos.A, mA], [geos.B, mB], [geos.CU, M.cobreCri], [geos.MA, M.malCri]];
  for (const [g, m] of tr) if (g) { const me = new THREE.Mesh(g, m); me.castShadow = true; me.receiveShadow = true; parent.add(me); }
}

// detalle fino (mangueras, amortiguadores, escaleras, LED...) solo cerca de la cámara
// piezas principales: nivel cercano completo, nivel lejano de baja resolución
function montarLOD(parent, hi, lo, cambios, lo2) {
  const lod = new THREE.LOD(); const a = new THREE.Group(), b = new THREE.Group(), c = new THREE.Group(); montar(a, hi, cambios); montar(b, lo, cambios); montar(c, lo2 || lo, cambios); lod.addLevel(a, 0); lod.addLevel(b, 40); lod.addLevel(c, 65); parent.add(lod); return lod;
}
function lodFino(parent, lista, cambios, dist = 38) {
  const lod = new THREE.LOD(); const hi = new THREE.Group(); montar(hi, lista, cambios, false); lod.addLevel(hi, 0); lod.addLevel(new THREE.Group(), dist); parent.add(lod); return lod;
}
const _bx = (w, h, d) => mm('bx' + [w, h, d], () => new THREE.BoxGeometry(w, h, d));
const _tubo = (pts, r) => mm('tubo' + pts.flat().join(',') + r, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), q(16), r, 6));
// cartel de advertencia y número de unidad
const _info = new Map();
function matInfo(n) {
  let m = _info.get(n); if (m) return m;
  const [c, x] = nitido(1024, 128);
  x.fillStyle = '#f2c200'; x.fillRect(8, 8, 400, 112); x.strokeStyle = '#111'; x.lineWidth = 8; x.strokeRect(8, 8, 400, 112);
  x.fillStyle = '#111'; x.font = '800 64px Impact, "Arial Narrow", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('NO SUBIR', 208, 68);
  x.fillStyle = 'rgba(0,0,0,.5)'; x.fillText('UNIDAD ' + n, 726, 72); x.fillStyle = '#fff6e8'; x.fillText('UNIDAD ' + n, 722, 68);
  const R = rng(n); x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 40; i++) { x.globalAlpha = 0.3 + R() * 0.4; x.fillRect(R() * 1024, R() * 128, 1 + R() * 5, 1 + R() * 3); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, metalness: 0.05, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }); _info.set(n, m); return m;
}
const infoLado = (P, x, y, z, n) => { const g = mm('planoI', () => new THREE.PlaneGeometry(1.6, 0.2)); for (const sd of [1, -1]) P.add(g, matInfo(n), sd * x, y, z, 0, sd * PI / 2, 0); };
// matriz LED sobre el lente de un faro
const ledMatriz = (P, x, y, z) => { P.add(_bx(0.015, 0.3, 0.02), M.negro, x - 0.1, y, z); P.add(_bx(0.015, 0.3, 0.02), M.negro, x + 0.1, y, z); P.add(_bx(0.4, 0.015, 0.02), M.negro, x, y, z); };
// antideslizante en peldaños
const peldano = (P, x, y, z, w, d) => { for (let i = -1; i <= 1; i++) P.add(_bx(w * 0.9, 0.012, 0.04), M.negro, x, y + 0.05, z + i * d * 0.3); };

// ---------------------------------------------------------------- humo, faros y haz
function humoEscape(sus, x, y, z) {
  const lista = []; const tx = texHumo();
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, color: '#a9a49c', transparent: true, opacity: 0.0, depthWrite: false }));
    sp.position.set(x, y, z); sp.userData = { x0: x, y0: y, z0: z, fase: i / 4, externo: false };
    sp.onBeforeRender = () => {
      const u = sp.userData; if (u.externo) return; const f = ((performance.now() / 1000) * 0.5 + u.fase) % 1;
      sp.position.set(u.x0 + f * 0.35, u.y0 + f * 2.3, u.z0 - f * 0.9); sp.scale.setScalar(0.3 + f * 1.5); sp.material.opacity = 0.3 * (1 - f) * Math.min(1, f * 8);
    };
    sus.add(sp); lista.push(sp);
  }
  return lista;
}
function hazYLuces(g, sus, zFrente, yLuz, faroMat) {
  const haz = new THREE.Mesh(new THREE.ConeGeometry(3.2, 16, 14, 1, true), new THREE.MeshBasicMaterial({ color: '#fff0c0', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  haz.rotation.x = -PI / 2; haz.position.set(0, yLuz, zFrente + 8); haz.userData.keep = true; g.add(haz);
  let spot = null;
  if (!MOVIL) {
    spot = new THREE.SpotLight('#fff0cc', 0, 70, 0.5, 0.7, 2); spot.position.set(0, yLuz, zFrente - 0.2); spot.target.position.set(0, 0.3, zFrente + 22); sus.add(spot, spot.target);
  }
  haz.onBeforeRender = () => { const k = Math.min(1, haz.material.opacity / 0.14); faroMat.emissiveIntensity = 0.7 + 1.2 * k; if (spot) spot.intensity = 1200 * k; };
  return haz;
}
let _placa = null;
const matPlaca = () => _placa || (_placa = (() => { const [c, x] = nitido(256, 128); x.fillStyle = '#ecebe4'; x.fillRect(0, 0, 256, 128); x.strokeStyle = '#1b1b1d'; x.lineWidth = 8; x.strokeRect(5, 5, 246, 118); x.fillStyle = '#b3282a'; x.fillRect(8, 8, 240, 20); x.fillStyle = '#1b1b1d'; x.font = '800 78px Impact, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('AXP-742', 128, 78); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.4, metalness: 0.1 }); })());
const placa = (P, x, y, z, atras) => P.add(mm('placa', () => new THREE.PlaneGeometry(0.62, 0.31)), matPlaca(), x, y, z, 0, atras ? PI : 0, 0);
// ventana de cabina: marco de goma, interior visible (tablero, volante, conductor en silueta), vidrio azulado, limpiaparabrisas y parasol
const _v = new THREE.Vector3(), _ee = new THREE.Euler();
function ventana(P, x, y, z, rx, ry, w, h, tipo, color) {
  _ee.set(rx, ry, 0);
  const L = (geo, mat, dx, dy, dz, sx = 1, sy = 1, sz = 1) => { _v.set(dx, dy, dz).applyEuler(_ee); P.add(geo, mat, x + _v.x, y + _v.y, z + _v.z, rx, ry, 0, sx, sy, sz); };
  L(RB(w + 0.2, h + 0.2, 0.06, 0.08, 1), M.goma2, 0, 0, 0.0);
  L(RB(w, h, 0.02, 0.05, 1), M.interior, 0, 0, 0.04);
  const dx = -w * 0.2;
  if (tipo === 'p') {
    L(ESF(0.15, 10, 8), M.negro, dx, h * 0.2, 0.06, 1, 1.15, 0.7); L(ESF(0.175, 10, 6), M.casco, dx, h * 0.24, 0.07, 1, 0.7, 0.85); L(RB(0.52, 0.72, 0.06, 0.1, 1), M.negro, dx, -h * 0.02, 0.045); L(RB(0.6, 0.42, 0.1, 0.12, 1), M.negro, dx, -h * 0.1, 0.06);
    L(ESF(0.21, 10, 6), M.negro, dx, -h * 0.28, 0.075, 1, 1, 0.14); L(RB(w * 0.96, 0.18, 0.1, 0.05, 1), M.negro, 0, -h * 0.44, 0.065);
    L(RB(0.34, 0.34, 0.08, 0.1, 1), M.aceroOsc, w * 0.22, h * 0.05, 0.06);
  } else {
    L(RB(0.3, 0.34, 0.08, 0.1, 1), M.aceroOsc, w * 0.18, h * 0.12, 0.06); L(RB(w * 0.9, 0.16, 0.08, 0.05, 1), M.negro, 0, -h * 0.42, 0.06);
  }
  L(RB(w, h, 0.025, 0.05, 1), M.vidrioT, 0, 0, 0.1);
  if (tipo === 'p') {
    for (const sg of [-1, 1]) L(RB(w * 0.4, 0.04, 0.035, 0.015, 1), M.goma2, sg * w * 0.22, -h * 0.38, 0.13);
    L(RB(w + 0.3, 0.07, 0.34, 0.035, 1), color || M.azul, 0, h / 2 + 0.13, 0.22);
  }
}
const luzFaro = (P, x, y, z, s = 1) => { P.add(RB(0.62 * s, 0.42 * s, 0.22, 0.09, 2), M.cromo, x, y, z); P.add(ESF(0.2 * s, 12, 8), M.faro, x, y, z + 0.1, 0, 0, 0, 1.15, 0.8, 0.45); if (!BAJA) { P.add(_toro(0.215 * s, 0.024 * s), M.negro, x, y, z + 0.115, 0, 0, 0, 1.15, 0.8, 1); P.add(RB(0.64 * s, 0.05 * s, 0.16, 0.02, 1), M.negro, x, y + 0.235 * s, z + 0.03); } };

// ---------------------------------------------------------------- tolva basculante (sección en U)
function tolva(P, w, H, L, t, colorTub, colorCostilla, nCost, hueco = null) {
  const sh = poli([[-w / 2, H], [-w / 2, 0], [w / 2, 0], [w / 2, H], [w / 2 - t, H], [w / 2 - t, t], [-w / 2 + t, t], [-w / 2 + t, H]], [0.06, 0.5, 0.5, 0.06, 0.04, 0.3, 0.3, 0.04]);
  P.add(mm('tub' + [w, H, L, t], () => extruLargo(sh, L, 0.05)), colorTub, 0, 0, 0);
  for (let i = 0; i < nCost; i++) { const z = 0.8 + (L - 1.6) * (i / (nCost - 1)); if (hueco && z > hueco[0] && z < hueco[1]) continue; for (const s of [-1, 1]) P.add(RB(0.14, H - 0.45, 0.26, 0.06, 1), colorCostilla, s * (w / 2 + 0.03), H / 2 + 0.2, z); }
  for (const s of [-1, 1]) { P.add(RB(0.3, 0.26, L + 0.1, 0.2, 2), M.cobre, s * (w / 2 - 0.03), H + 0.02, L / 2); P.add(RB(0.22, 0.2, L - 0.5, 0.08, 1), colorCostilla, s * (w / 2 - 0.02), 0.34, L / 2); }
  P.add(RB(w + 0.1, H * 1.02, 0.34, 0.14, 2), colorTub, 0, H / 2, L + 0.12);
  P.add(RB(w - 0.5, 0.2, 0.2, 0.08, 1), M.cobre, 0, H * 0.8, L + 0.33);
  for (const s of [-1, 1]) { P.add(CIL(0.2, 0.2, 0.55, 12), M.acero, s * (w / 2 - 0.35), 0.05, 0.12, 0, 0, PI / 2); P.add(RB(0.34, 0.34, 0.5, 0.1, 1), M.aceroOsc, s * (w / 2 - 0.55), -0.3, 0.2); }
  P.add(RB(0.55, 0.35, 0.55, 0.1, 1), M.aceroOsc, 0, -0.38, L * 0.62);
  P.add(RB(0.3, 0.3, L - 0.8, 0.1, 1), M.aceroOsc, w * 0.22, -0.2, L / 2); P.add(RB(0.3, 0.3, L - 0.8, 0.1, 1), M.aceroOsc, -w * 0.22, -0.2, L / 2);
}
function compuerta(w, H, hingeY) {
  const G = new Parte(hingeY + H);
  G.add(RB(w - 0.04, H * 0.94, 0.14, 0.08, 2), M.naranja, 0, -H * 0.47, 0); G.add(RB(w - 0.4, 0.16, 0.1, 0.05, 1), M.azul, 0, -H * 0.3, -0.1); G.add(RB(w - 0.4, 0.16, 0.1, 0.05, 1), M.azul, 0, -H * 0.72, -0.1);
  G.add(CIL(0.07, 0.07, w, 8), M.cobre, 0, 0, 0, 0, 0, PI / 2);
  for (const s of [-1, 1]) G.add(RB(0.12, 0.5, 0.1, 0.04, 1), M.aceroOsc, s * (w / 2 - 0.3), -H * 0.9, -0.1);
  return G.build();
}
// controles expuestos: reversa (luces blancas), baliza (ámbar intermitente), volteo (tolva + compuerta)
function controles(v, sus, cama, gate, maxTilt, revV, balV, mesh) {
  let rv = 0, bl = 0;
  Object.defineProperty(v, 'reversa', { get: () => rv, set: (x) => { rv = x; revV.emissiveIntensity = 1.1 * x; revV.color.setScalar(0.55 + 0.45 * x); } });
  Object.defineProperty(v, 'baliza', { get: () => bl, set: (x) => { bl = x; if (!x) balV.emissiveIntensity = 0.15; } });
  let bm = null; sus.traverse((m) => { if (!bm && m.isMesh && m.material === balV) bm = m; });
  if (bm) bm.onBeforeRender = () => { if (bl) balV.emissiveIntensity = bl * (((performance.now() % 800) < 400) ? 1.6 : 0.2); };
  if (cama) {
    const abrir = () => { const t = Math.min(1, Math.max(0, -cama.rotation.x / maxTilt)); gate.rotation.x = 1.3 * Math.min(1, Math.max(0, (t - 0.1) / 0.2)); };
    Object.defineProperty(v, 'volteo', { get: () => Math.min(1, Math.max(0, -cama.rotation.x / maxTilt)), set: (x) => { cama.rotation.x = -x * maxTilt; abrir(); } });
    v.volteoMax = maxTilt;
    { const um = cama.updateMatrixWorld.bind(cama); cama.updateMatrixWorld = (f) => { abrir(); um(f); }; }
  }
}
function logoLado(P, x, y, z, w, h) { for (const s of [1, -1]) P.add(mm('plano' + [w, h], () => new THREE.PlaneGeometry(w, h)), matLogo(), s * x, y, z, 0, s * PI / 2, 0); }


// ---------------------------------------------------------------- cilindros hidráulicos que se estiran de verdad (caja, brazo y balde)
const MH_C = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, metalness: 0.55, roughness: 0.46 });
const MH_R = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, metalness: 1, roughness: 0.2 });
const _cB = new THREE.Color('#4a515b'), _cBn = new THREE.Color('#25292e'), _cCr = new THREE.Color('#e4e8ec'), _cCr2 = new THREE.Color('#b4bac2'), _cGr = new THREE.Color('#2a2623');
function cilZ(rt, rb, l, z0, col, seg = 12) { const g = new THREE.CylinderGeometry(rt, rb, l, seg); g.rotateX(PI / 2); g.translate(0, 0, z0 + l / 2); return geoColor(g, col); }
function ojalZ(rad, z, col) { const g = new THREE.TorusGeometry(rad * 0.62, rad * 0.26, 6, 12); g.rotateY(PI / 2); g.translate(0, 0, z); return geoColor(g, col); }
function hidrGeo(Lb, Lr, rad, xs) {
  return mm('hidr' + [Lb, Lr, rad, xs], () => {
    const cu = [], va = [];
    for (const x of xs) {
      const t = (g) => g.translate(x, 0, 0);
      cu.push(t(cilZ(rad, rad, Lb, 0, _cB)), t(cilZ(rad * 1.2, rad * 1.2, 0.1, 0, _cBn)), t(cilZ(rad * 1.16, rad * 1.16, 0.16, Lb - 0.16, _cBn)), t(cilZ(rad * 0.4, rad * 0.4, 0.2, Lb * 0.12, _cBn, 6)), t(ojalZ(rad, -0.04, _cGr)));
      cu[cu.length - 2].translate(0, rad * 1.1, 0);
      va.push(t(cilZ(rad * 0.52, rad * 0.52, Lr * 0.55, 0, _cCr)), t(cilZ(rad * 0.74, rad * 0.74, Lr * 0.46, Lr * 0.54, _cCr2)), t(cilZ(rad * 0.86, rad * 0.86, 0.06, Lr * 0.52, _cBn)), t(ojalZ(rad, -0.04, _cGr)));
    }
    return { cuerpo: unirC(cu), vastago: unirC(va) };
  });
}
// devuelve act(a, b): coloca el cuerpo en a mirando a b y el vástago en b mirando a a (a, b en el marco de `parent`)
function actuador(parent, Lb, Lr, rad, xs, dist = 55) {
  const g = hidrGeo(Lb, Lr, rad, xs); const gc = new THREE.Group(), gv = new THREE.Group(); const cu = new THREE.Mesh(g.cuerpo, MH_C), va = new THREE.Mesh(g.vastago, MH_R); cu.receiveShadow = va.receiveShadow = true; gc.add(cu); gv.add(va);
  const hi = new THREE.Group(); hi.add(gc, gv); const lod = new THREE.LOD(); lod.addLevel(hi, 0); lod.addLevel(new THREE.Group(), dist); parent.add(lod);
  const d = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  return (a, b) => { gc.position.copy(a); d.subVectors(b, a); if (d.lengthSq() < 1e-6) return; d.normalize(); gc.quaternion.setFromUnitVectors(Z, d); gv.position.copy(b); gv.quaternion.setFromUnitVectors(Z, d.negate()); };
}
// encadena `fn` antes del updateMatrixWorld de `obj` (los cilindros siguen al objeto que se mueve)
function alActualizar(obj, fn) { const um = obj.updateMatrixWorld.bind(obj); obj.updateMatrixWorld = (f) => { fn(); um(f); }; fn(); }
// cilindro de volteo bajo la caja: base en el chasis, extremo en el subchasis de la caja
function hoistCaja(sus, cama, A, Bl, Lb, Lr, rad, xs) {
  const act = actuador(sus, Lb, Lr, rad, xs); const a = new THREE.Vector3(...A), b = new THREE.Vector3(); let last = NaN;
  alActualizar(cama, () => { if (cama.rotation.x === last) return; last = cama.rotation.x; cama.updateMatrix(); act(a, b.set(0, Bl[0], Bl[1]).applyMatrix4(cama.matrix)); });
}
// herrajes comunes: pernos hexagonales, abrazaderas de tanque
const _pern = (ax) => mm('pern' + ax, () => { const g = new THREE.CylinderGeometry(0.034, 0.034, 0.04, 6); if (ax === 'x') g.rotateZ(PI / 2); else if (ax === 'z') g.rotateX(PI / 2); return g; });
const pernos = (P, mat, ax, lista) => { for (const [x, y, z] of lista) P.add(_pern(ax), mat, x, y, z); };
const _toro = (R, r) => mm('toro' + [R, r], () => new THREE.TorusGeometry(R, r, 6, 14));
// tanque horizontal (eje z) con zunchos, tapas abombadas y válvula de drenaje
function tanqueZ(P, x, y, z, rad, len, mat, zunchos = 2) {
  P.add(CIL(rad, rad, len, 14), mat, x, y, z, PI / 2, 0, 0);
  for (const sg of [-1, 1]) P.add(ESF(rad, 12, 6), mat, x, y, z + sg * len / 2, 0, 0, 0, 1, 1, 0.32);
  for (let i = 0; i < zunchos; i++) { const zz = z + (zunchos === 1 ? 0 : (i / (zunchos - 1) - 0.5) * len * 0.62); P.add(CIL(rad * 1.045, rad * 1.045, 0.07, 14), M.aceroOsc, x, y, zz, PI / 2, 0, 0); }
}

// ================================================================ VOLQUETE
function disenoVolquete() {
  return mm('dVol', () => {
    const P = new Parte(), PU = new Parte(), PT = new Parte(1.95, true);
    const rr = 0.9, yE = rr, ancho = 1.4, w = 0.8; const ejes = [3.2, -1.5, -3.4];
    // chasis
    for (const s of [-1, 1]) P.add(RB(0.3, 0.46, 8.6, 0.08, 1), M.aceroOsc, s * 0.75, 1.35, 0.05);
    for (const z of [3.7, 1.0, -1.0]) P.add(RB(1.8, 0.2, 0.3, 0.06, 1), M.aceroOsc, 0, 1.4, z);
    P.add(RB(3.0, 0.38, 0.4, 0.17, 2), M.cromo, 0, 1.2, 4.55); P.add(RB(2.2, 0.3, 0.3, 0.1, 1), M.aceroOsc, 0, 0.82, 4.45); placa(P, 0, 1.2, 4.77, false); placa(P, 0, 1.1, -4.47, true);
    for (const s of [-1, 1]) { P.add(RB(0.4, 0.22, 0.1, 0.05, 1), M.rojo, s * 1.15, 1.45, -4.25); P.add(RB(0.3, 0.18, 0.08, 0.05, 1), M.ambar, s * 1.15, 1.2, -4.25); }
    P.add(RB(2.9, 0.26, 0.26, 0.1, 1), M.cromo, 0, 1.05, -4.3); for (const s of [-1, 1]) { P.add(RB(0.3, 0.16, 0.08, 0.05, 1), M.revLuz, s * 0.62, 1.28, -4.29); }
    // ejes y suspensión (no suspendido)
    for (const z of ejes) {
      PU.add(CIL(0.1, 0.1, ancho * 2, 8), M.aceroOsc, 0, yE, z, 0, 0, PI / 2);
      for (const s of [-1, 1]) { PU.add(RB(0.2, 0.14, 1.5, 0.06, 1), M.aceroOsc, s * 0.78, 1.15, z); PU.add(CIL(0.045, 0.045, 0.5, 6), M.cromo, s * 0.95, 1.2, z + 0.5); }
      if (z < 0) PU.add(ESF(0.34, 12, 8), M.aceroOsc, 0, yE, z, 0, 0, 0, 1.1, 0.9, 1);
    }
    // guardafangos
    for (const s of [-1, 1]) {
      P.add(guardafango(3.2, 3.2, yE, rr, w + 0.2), M.naranja, s * ancho, 0, 0); P.add(guardafango(-3.4, -1.5, yE, rr, w + 0.2), M.azul, s * ancho, 0, 0);
      P.add(RB(0.1, 0.8, 0.8, 0.04, 1), M.goma, s * ancho, 0.7, -4.15);
    }
    // tanque de combustible, escalones
    P.add(new THREE.CapsuleGeometry(0.34, 1.1, 4, q(12)), M.acero, 1.12, 1.15, 0.9, PI / 2, 0, 0);
    for (const s of [1, -1]) { P.add(RB(0.55, 0.09, 0.5, 0.04, 1), M.aceroOsc, s * 1.52, 1.1, 3.4); P.add(RB(0.5, 0.09, 0.45, 0.04, 1), M.aceroOsc, s * 1.5, 1.6, 3.35); }
    // tanque de aire (lado izquierdo), zunchos del tanque de combustible, soportes de la bisagra de la caja y del cilindro de volteo
    tanqueZ(P, -1.1, 1.2, -0.2, 0.2, 1.2, M.acero, 2);
    for (const dz of [-0.5, 0.5]) P.add(CIL(0.365, 0.365, 0.07, 14), M.aceroOsc, 1.12, 1.15, 0.9 + dz, PI / 2, 0, 0);
    for (const s of [-1, 1]) { P.add(RB(0.14, 0.62, 0.8, 0.05, 1), M.aceroOsc, s * 1.02, 1.62, -3.95); P.add(RB(0.22, 0.24, 0.3, 0.06, 1), M.aceroOsc, s * 0.68, 1.72, -3.3); }
    P.add(RB(1.5, 0.12, 0.32, 0.04, 1), M.aceroOsc, 0, 1.64, -3.3);
    // cabina cab-over
    const cab = poli([[2.5, 1.95], [4.4, 1.95], [4.52, 2.4], [4.5, 3.2], [4.12, 4.35], [2.6, 4.5], [2.48, 4.3]], [0.12, 0.3, 0.3, 0.75, 0.85, 0.75, 0.25]);
    P.add(mm('cabV', () => extruLat(cab, 2.5, 0.22, 3)), M.naranja);
    P.add(RB(2.0, 1.0, 0.1, 0.08, 1), M.negro, 0, 2.55, 4.55);
    for (let i = 0; i < 4; i++) P.add(RB(1.9, 0.06, 0.06, 0.03, 1), M.cromo, 0, 2.2 + i * 0.22, 4.62);
    for (let i = -3; i <= 3; i++) P.add(RB(0.035, 0.96, 0.04, 0.015, 1), M.aceroOsc, i * 0.27, 2.55, 4.62);
    P.add(CIL(0.17, 0.17, 0.05, 14), M.cobre, 0, 2.95, 4.56, PI / 2, 0, 0);
    P.add(RB(2.25, 0.14, 0.12, 0.05, 1), M.azul, 0, 3.15, 4.53);
    for (const sd of [-1, 1]) { luzFaro(P, sd * 1.05, 1.18, 4.74, 0.6); P.add(RB(0.34, 0.1, 0.06, 0.03, 1), M.faro, sd * 0.5, 4.5, 4.05); P.add(RB(0.34, 0.1, 0.06, 0.03, 1), M.faro, sd * 0, 4.5, 4.05); }
    P.add(RB(1.9, 0.14, 0.14, 0.05, 1), M.negro, 0, 4.52, 4.0);
    for (const s of [-1, 1]) luzFaro(P, s * 0.95, 2.55 - 0.08, 4.55, 0.9);
    ventana(P, 0, 3.78, 4.32, -0.32, 0, 2.2, 1.0, 'p', M.naranja);
    for (const s of [-1, 1]) {
      ventana(P, s * 1.25, 3.7, 3.5, 0, s * PI / 2, 1.3, 0.95, 's'); P.add(RB(0.06, 1.55, 0.04, 0.02, 1), M.negro, s * 1.26, 2.85, 4.2); P.add(RB(0.06, 1.55, 0.04, 0.02, 1), M.negro, s * 1.26, 2.85, 2.9);
      P.add(RB(0.07, 0.1, 0.36, 0.04, 1), M.cromo, s * 1.28, 2.95, 3.0);
      P.add(RB(0.5, 0.05, 0.07, 0.02, 1), M.aceroOsc, s * 1.55, 3.9, 4.2); P.add(RB(0.1, 0.7, 0.34, 0.05, 1), M.negro, s * 1.8, 3.85, 4.15); P.add(RB(0.02, 0.58, 0.28, 0.01, 1), M.cromo, s * 1.74, 3.85, 4.02);
      P.add(RB(0.06, 0.18, 1.9, 0.03, 1), M.cobre, s * 1.27, 2.2, 3.45);
    }
    P.add(CIL(0.16, 0.18, 0.08, 10), M.aceroOsc, 0, 4.58, 3.8); P.add(ESF(0.14, 10, 8), M.baliza, 0, 4.66, 3.8, 0, 0, 0, 1, 0.85, 1); P.add(CIL(0.07, 0.07, 1.9, 8), M.cromo, -1.45, 2.9, 2.35); P.add(CIL(0.1, 0.07, 0.12, 8), M.negro, -1.45, 3.9, 2.35);
    // humo de escape: tubo
    // tolva (pivote en cama)
    tolva(PT, 3.1, 1.75, 6.0, 0.14, M.naranja, M.azul, 4, [0.9, 5.1]);
    PT.add(mm('visera', () => extruLat(poli([[0, 0.05], [2.4, -0.05], [2.85, -0.3], [2.75, -0.45], [2.3, -0.28], [0, -0.1]], [0.1, 0.5, 0.15, 0.1, 0.4, 0.1]), 3.25, 0.08, 3)), M.naranja, 0, 2.85, 6.0); PT.add(CIL(0.07, 0.07, 3.0, 8), M.cobre, 0, 2.5, 8.8, 0, 0, PI / 2);
    PT.add(RB(3.1, 1.2, 0.2, 0.06, 1), M.naranja, 0, 2.28, 6.12); // respaldo: la visera nace de la pared delantera
    for (const s of [-1, 1]) PT.add(RB(0.16, 1.2, 0.34, 0.06, 1), M.azul, s * 1.2, 2.28, 6.08);
    logoTolva(PT, 3.1, 1.75, 3.0, 1.0);
    for (const sd of [-1, 1]) for (let i = 0; i < 6; i++) PT.add(RB(0.05, 0.1, 0.2, 0.03, 1), M.ambar, sd * 1.58, 1.15, 0.6 + i * 1.0);
    logoLado(P, 1.27, 2.72, 3.5, 1.9, 0.6);
    const PDs = new Parte(), PDu = new Parte(), PDt = new Parte(1.95);
    for (const s of [-1, 1]) {
      PDs.add(CIL(0.035, 0.035, 1.5, 6), M.cromo, s * 1.36, 2.5, 4.28); PDs.add(_bx(0.3, 0.05, 0.05), M.cromo, s * 1.3, 3.22, 4.28); PDs.add(_bx(0.3, 0.05, 0.05), M.cromo, s * 1.3, 1.8, 4.28);
      peldano(PDs, s * 1.52, 1.1, 3.4, 0.55, 0.5); peldano(PDs, s * 1.5, 1.6, 3.35, 0.5, 0.45);
      ledMatriz(PDs, s * 0.95, 2.47, 4.745);
      PDs.add(_tubo([[s * 0.9, 1.6, 3.3], [s * 0.95, 1.85, 2.2], [s * 0.7, 1.95, 0.4], [s * 0.8, 1.7, -1.5], [s * 0.85, 1.65, -3.4]], 0.035), M.goma2);
      PDs.add(_tubo([[s * 0.6, 1.55, 3.2], [s * 0.55, 1.8, 1.2], [s * 0.5, 1.75, -2.5]], 0.028), M.cobre);
      for (const z of ejes) { PDu.add(CIL(0.06, 0.06, 0.5, 8), M.aceroOsc, s * 0.95, 1.35, z - 0.55, 0, 0, s * 0.1); PDu.add(CIL(0.035, 0.035, 0.36, 6), M.cromo, s * 0.96, 1.62, z - 0.55, 0, 0, s * 0.1); }
    }
    PDs.add(_bx(0.07, 1.0, 0.34), M.acero, -1.56, 2.9, 2.35); infoLado(PDs, 1.27, 2.33, 3.5, 3);
    PDs.add(RB(0.5, 0.7, 1.0, 0.12, 2), M.aceroOsc, -1.12, 1.25, 1.9); PDs.add(CIL(0.07, 0.07, 0.1, 8), M.cromo, -1.12, 1.65, 1.9);
    if (!BAJA) detalleVolquete(PDs, PDu, PDt, ejes, yE);
    return { PDs: PDs.build(), PDu: PDu.build(), PDt: PDt.build(), P: P.build(), PU: PU.build(), PT: PT.build(), PG: compuerta(3.1, 1.75, 1.95), carga: geoCarga(2.7, 5.5, 1.5, 11, 9, [12, 18]), ejes, rr, w, ancho };
  });
}

// detalle fino del volquete (solo cerca): ejes, frenos, ballestas, transmisión, escape, espejos, bocina, pernos de la caja
function detalleEjes(PDu, ejes, yE, zFrente, ancho, xSp, ySp, difs) {
  for (const z of ejes) {
    for (const s of [-1, 1]) {
      const xs = s * xSp;
      PDu.add(RB(0.34, 0.05, 0.42, 0.02, 1), M.aceroOsc, xs, ySp + 0.1, z);
      for (const dz of [-0.15, 0.15]) for (const dx of [-0.13, 0.13]) { PDu.add(CIL(0.016, 0.016, 0.28, 5), M.acero, xs + dx, ySp - 0.03, z + dz); PDu.add(_pern('y'), M.acero, xs + dx, ySp + 0.14, z + dz); }
      for (const e of [-1, 1]) { PDu.add(RB(0.05, 0.2, 0.07, 0.02, 1), M.aceroOsc, xs, ySp + 0.11, z + e * 0.78); PDu.add(CIL(0.05, 0.05, 0.2, 8), M.grasa, xs, ySp, z + e * 0.76, 0, 0, PI / 2); }
      const rd = yE * 0.5;
      PDu.add(CIL(rd, rd, 0.24, 18), M.aceroOsc, s * (ancho - 0.54), yE, z, 0, 0, PI / 2); PDu.add(CIL(0.2, 0.2, 0.3, 10), M.grasa, s * (ancho - 0.58), yE, z, 0, 0, PI / 2);
      PDu.add(CIL(0.13, 0.13, 0.16, 10), M.aceroOsc, s * (ancho - 0.47), yE + yE * 0.7, z - 0.22, 0, 0, PI / 2); PDu.add(CIL(0.085, 0.085, 0.12, 8), M.acero, s * (ancho - 0.58), yE + yE * 0.7, z - 0.22, 0, 0, PI / 2); PDu.add(RB(0.05, 0.34, 0.06, 0.02, 1), M.acero, s * (ancho - 0.55), yE + yE * 0.55, z - 0.2);
    }
    if (difs.includes(z)) {
      PDu.add(CIL(0.1, 0.13, 0.32, 10), M.aceroOsc, 0, yE + 0.04, z + 0.4, PI / 2, 0, 0); PDu.add(CIL(0.27, 0.27, 0.06, 14), M.acero, 0, yE, z - 0.37, PI / 2, 0, 0);
      for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; PDu.add(_pern('z'), M.cromo, Math.cos(a) * 0.21, yE + Math.sin(a) * 0.21, z - 0.41); }
    }
  }
  // dirección: barra de acoplamiento, brazo de mando, brazos de mangueta
  PDu.add(CIL(0.032, 0.032, 2 * (ancho - 0.4), 6), M.acero, 0, yE - 0.06, zFrente + 0.4, 0, 0, PI / 2); PDu.add(CIL(0.03, 0.03, 1.4, 6), M.acero, -0.55, yE + 0.02, zFrente + 1.1, PI / 2, 0, 0);
  for (const s of [-1, 1]) PDu.add(RB(0.06, 0.06, 0.42, 0.02, 1), M.aceroOsc, s * (ancho - 0.45), yE - 0.06, zFrente + 0.22);
}
function transmision(PDu, zA, zB, yE) {
  PDu.add(CIL(0.06, 0.06, zA - zB, 8), M.aceroOsc, 0, yE + 0.08, (zA + zB) / 2, PI / 2, 0, 0);
  for (const z of [zA, zB]) PDu.add(RB(0.15, 0.15, 0.14, 0.04, 1), M.grasa, 0, yE + 0.08, z);
  PDu.add(RB(0.2, 0.2, 0.12, 0.04, 1), M.aceroOsc, 0, yE + 0.08, (zA + zB) / 2); PDu.add(RB(0.06, 0.34, 0.06, 0.02, 1), M.aceroOsc, 0, yE + 0.32, (zA + zB) / 2);
}
function escapeVertical(P, x, y0, y1, z) {
  const h = y1 - y0;
  P.add(CIL(0.19, 0.19, 0.8, 14), M.aceroOsc, x, y0 + h * 0.3, z); P.add(CIL(0.2, 0.2, 0.05, 14), M.acero, x, y0 + h * 0.3 + 0.4, z); P.add(CIL(0.2, 0.2, 0.05, 14), M.acero, x, y0 + h * 0.3 - 0.4, z);
  P.add(CIL(0.115, 0.115, 0.7, 10), M.acero, x, y0 + h * 0.78, z); for (const k of [0.5, 0.95]) P.add(CIL(0.085, 0.085, 0.07, 10), M.acero, x, y0 + h * k, z);
  P.add(CIL(0.11, 0.11, 0.014, 10), M.negro, x + 0.02, y1 + 0.03, z, 0.0, 0, 0.35); P.add(RB(0.2, 0.06, 0.1, 0.02, 1), M.aceroOsc, x + 0.1, y0 + 0.25, z + 0.08); P.add(RB(0.2, 0.06, 0.1, 0.02, 1), M.aceroOsc, x + 0.1, y1 - 0.7, z + 0.08);
}
function espejos(P, s, xc, y, z, xCab) {
  P.add(CIL(0.022, 0.022, 0.62, 5), M.aceroOsc, s * (xCab + xc) / 2, y - 0.3, z, 0, 0, -s * 0.96);
  P.add(RB(0.04, 0.04, 0.34, 0.015, 1), M.aceroOsc, s * xCab * 1.02, y - 0.72, z - 0.1);
  P.add(RB(0.07, 0.26, 0.26, 0.03, 1), M.negro, s * xc, y - 0.55, z - 0.1); P.add(ESF(0.11, 10, 6), M.cromo, s * (xc - 0.04), y - 0.55, z - 0.1, 0, 0, 0, 0.25, 1, 1);
}
function detalleVolquete(PDs, PDu, PDt, ejes, yE) {
  detalleEjes(PDu, ejes, yE, 3.2, 1.4, 0.78, 1.15, [-1.5, -3.4]); transmision(PDu, 1.95, -1.15, yE); transmision(PDu, -1.85, -3.05, yE);
  PDu.add(RB(0.52, 0.5, 0.9, 0.12, 1), M.aceroOsc, 0, 1.05, 2.25);
  PDs.add(CIL(0.085, 0.085, 0.14, 10), M.aceroOsc, 1.12, 1.5, 0.9); PDs.add(CIL(0.1, 0.1, 0.05, 10), M.cromo, 1.12, 1.58, 0.9); PDs.add(CIL(0.04, 0.04, 0.4, 6), M.goma2, 1.5, 1.2, 1.3, PI / 2, 0, 0);
  PDs.add(RB(0.48, 0.06, 0.98, 0.02, 1), M.negro, -1.12, 1.63, 1.9); for (const sg of [-1, 1]) PDs.add(CIL(0.04, 0.04, 0.1, 6), M.acero, -1.12 + sg * 0.14, 1.7, 2.2);
  PDs.add(CIL(0.045, 0.045, 0.2, 6), M.cromo, -1.1, 1.0, -0.2);
  escapeVertical(PDs, -1.45, 1.95, 3.85, 2.35);
  for (const s of [-1, 1]) {
    espejos(PDs, s, 1.8, 3.9, 4.15, 1.28);
    PDs.add(RB(0.03, 0.16, 0.44, 0.012, 1), M.negro, s * 1.265, 2.95, 3.0); PDs.add(RB(0.03, 0.03, 1.32, 0.01, 1), M.negro, s * 1.26, 2.05, 3.55);
    PDs.add(CIL(0.1, 0.045, 0.55, 8), M.cromo, s * 0.8, 4.6, 3.0, PI / 2, 0, 0); PDs.add(CIL(0.1, 0.045, 0.55, 8), M.cromo, s * 0.5, 4.6, 3.0, PI / 2, 0, 0);
    PDs.add(RB(0.08, 0.2, 0.08, 0.02, 1), M.aceroOsc, s * 0.65, 4.5, 3.0);
    PDs.add(RB(0.1, 0.1, 0.34, 0.03, 1), M.aceroOsc, s * 0.9, 0.82, 4.62); PDs.add(_toro(0.075, 0.022), M.aceroOsc, s * 0.9, 0.82, 4.8, 0, PI / 2, 0);
    for (let i = 0; i < 4; i++) PDs.add(_pern('z'), M.cromo, s * (0.5 + i * 0.35 + 0.4) * 1.0, 1.2, 4.77);
    PDs.add(RB(0.07, 0.07, 0.4, 0.02, 1), M.aceroOsc, s * 1.52, 1.38, 3.4); PDs.add(RB(0.07, 0.07, 0.4, 0.02, 1), M.aceroOsc, s * 1.5, 1.88, 3.35);
    for (const e of [-0.22, 0.22]) PDs.add(RB(0.55, 0.045, 0.04, 0.015, 1), M.acero, s * 1.52, 1.16, 3.4 + e * 1.2);
    PDt.add(RB(0.2, 0.22, 0.3, 0.05, 1), M.aceroOsc, s * 0.68, -0.34, 3.0); PDt.add(CIL(0.045, 0.045, 0.3, 6), M.grasa, s * 0.68, -0.3, 3.0, 0, 0, PI / 2);
    for (const z of [0.8, 5.2]) for (const yy of [0.55, 0.95, 1.35]) { PDt.add(_pern('x'), M.acero, s * 1.67, yy, z - 0.06); PDt.add(_pern('x'), M.acero, s * 1.67, yy, z + 0.06); }
    for (let i = 0; i < 14; i++) PDt.add(_pern('y'), M.acero, s * 1.52, 1.915, 0.3 + i * 0.42);
    for (const yy of [0.35, 1.6]) PDt.add(RB(0.014, 0.025, 5.6, 0.005, 1), M.aceroOsc, s * 1.556, yy, 3.0);
  }
  PDs.add(CIL(0.012, 0.012, 1.5, 5), M.negro, -1.0, 5.35, 2.9); PDs.add(ESF(0.03, 6, 4), M.rojo, -1.0, 6.12, 2.9);
}

export function crearVolquete() {
  const d = disenoVolquete(); const g = new THREE.Group(), sus = new THREE.Group(); g.add(sus); const ruedas = [];
  const revV = M.revLuz.clone(), balV = M.baliza.clone(); const cambios = new Map([[M.revLuz, revV], [M.baliza, balV]]);
  const dl = bajo(() => disenoVolquete()), dm = bajo(() => disenoVolquete(), true); montarLOD(sus, d.P, fundir([...dl.P, ...dl.PU, ...ruedasBake(d.ejes, d.rr, d.w, d.ancho)]), cambios, fundir([...dm.P, ...dm.PU, ...ruedasBake(d.ejes, d.rr, d.w, d.ancho)])); montarLOD(g, d.PU, [], null, []); lodFino(sus, d.PDs); lodFino(g, d.PDu);
  const cama = new THREE.Group(); cama.position.set(0, 1.95, -3.95); sus.add(cama); montarLOD(cama, d.PT, dl.PT, null, dm.PT); lodFino(cama, d.PDt);
  const gate = new THREE.Group(); gate.position.set(0, 1.74, -0.04); cama.add(gate); if (d.PG) montarLOD(gate, d.PG, dl.PG, null, dm.PG);
  const carga = new THREE.Group(); carga.position.set(0, 0.16, 3.1); cama.add(carga); montarCarga(carga, d.carga, dm.carga);
  for (const z of d.ejes) crearEje(g, d.rr, z, d.rr, d.w, d.ancho, ruedas);
  const humo = humoEscape(sus, -1.45, 3.98, 2.35);
  g.rotation.order = 'YXZ';
  const v = { g, sus, suspension: [{ g: sus }], ruedas, cama, carga, humo, largo: 8.6, gate }; controles(v, sus, cama, gate, 0.8, revV, balV); hoistCaja(sus, cama, [0, 1.86, -3.3], [-0.3, 3.0], 1.5, 1.15, 0.105, [-0.68, 0.68]); return v;
}

// ================================================================ CAMIONES (mineral y concentrado)
function disenoCamion(tipo) {
  return mm('dCam' + tipo, () => {
    const P = new Parte(), PU = new Parte(), PT = new Parte(2.35, true); const rr = 1.0, ancho = 1.5, w = 0.8;
    const ejes = [7.6, 2.6, 0.4, -3.2, -5.4, -7.6]; const AZ = M.azul; const AC = tipo === 'conc' ? M.naranja : M.naranja;
    // chasis
    for (const s of [-1, 1]) P.add(RB(0.32, 0.5, 18.4, 0.09, 1), M.aceroOsc, s * 0.85, 1.6, 0.05);
    for (const z of [8.4, 6.2, 3.7, -1.2, -4.3, -8.9]) P.add(RB(1.9, 0.22, 0.32, 0.06, 1), M.aceroOsc, 0, 1.55, z);
    P.add(RB(3.1, 0.6, 0.55, 0.24, 2), M.cromo, 0, 1.4, 9.5); P.add(RB(2.2, 0.35, 0.4, 0.12, 1), M.aceroOsc, 0, 0.95, 9.4); placa(P, 0, 1.4, 9.8, false); placa(P, 0, 1.15, -9.62, true);
    for (const s of [-1, 1]) { P.add(RB(0.5, 0.22, 0.1, 0.05, 1), M.rojo, s * 1.3, 1.65, -9.3); P.add(RB(0.34, 0.18, 0.08, 0.05, 1), M.ambar, s * 1.3, 1.4, -9.3); P.add(RB(0.3, 0.22, 0.4, 0.08, 1), M.aceroOsc, s * 0.9, 1.55, -9.2); }
    P.add(RB(3.0, 0.3, 0.3, 0.12, 1), M.cromo, 0, 1.15, -9.45); for (const s of [-1, 1]) P.add(RB(0.34, 0.18, 0.08, 0.05, 1), M.revLuz, s * 0.72, 1.62, -9.33);
    // ejes y suspensión
    ejes.forEach((z, i) => {
      PU.add(CIL(0.12, 0.12, ancho * 2, 8), M.aceroOsc, 0, rr, z, 0, 0, PI / 2);
      for (const s of [-1, 1]) { PU.add(RB(0.22, 0.16, 1.8, 0.07, 1), M.aceroOsc, s * 0.9, 1.3, z); if (i) PU.add(CIL(0.05, 0.05, 0.6, 6), M.cromo, s * 1.0, 1.3, z + 0.55); }
      if (i > 0 && i < 3 || i > 3) PU.add(ESF(0.42, 12, 8), M.aceroOsc, 0, rr, z, 0, 0, 0, 1.1, 0.9, 1);
    });
    for (const s of [-1, 1]) {
      P.add(guardafango(7.6, 7.6, rr, rr, w + 0.25), AZ, s * ancho, 0, 0); P.add(guardafango(0.4, 2.6, rr, rr, w + 0.25), AZ, s * ancho, 0, 0); P.add(guardafango(-7.6, -3.2, rr, rr, w + 0.25), M.aceroOsc, s * ancho, 0, 0);
      for (const z of [-4.4, -8.6, 1.5]) P.add(RB(0.12, 0.85, 0.9, 0.04, 1), M.goma, s * ancho, 0.7, z === 1.5 ? 0.1 : z - 0.9 + (z === -8.6 ? 0.4 : 0));
      P.add(new THREE.CapsuleGeometry(0.44, 1.2, 4, q(12)), M.acero, s * 1.25, 1.6, 5.1, PI / 2, 0, 0);
      for (const z of [4.6, 5.6]) P.add(CIL(0.46, 0.46, 0.06, 12), M.aceroOsc, s * 1.25, 1.6, z, 0, 0, 0);
      P.add(RB(0.55, 0.1, 0.65, 0.04, 1), M.aceroOsc, s * 1.75, 1.15, 5.1); P.add(RB(0.55, 0.1, 0.65, 0.04, 1), M.aceroOsc, s * 1.75, 1.75, 5.1);
    }
    tanqueZ(P, 0, 1.02, -1.4, 0.27, 1.4, M.acero, 2);
    for (const s of [-1, 1]) for (const dz of [-0.55, 0.55]) P.add(CIL(0.465, 0.465, 0.07, 14), M.aceroOsc, s * 1.25, 1.6, 5.1 + dz, PI / 2, 0, 0);
    if (tipo === 'volq') { for (const s of [-1, 1]) { P.add(RB(0.16, 0.7, 0.9, 0.05, 1), M.aceroOsc, s * 1.15, 2.1, -8.9); P.add(RB(0.22, 0.26, 0.4, 0.06, 1), M.aceroOsc, s * 0.7, 2.0, -6.2); } P.add(RB(1.5, 0.14, 0.4, 0.04, 1), M.aceroOsc, 0, 1.94, -6.2); }
    // cabina convencional + capó
    const cab = poli([[3.8, 2.0], [6.1, 2.0], [6.2, 3.6], [5.78, 4.8], [4.0, 4.9], [3.78, 4.55]], [0.15, 0.25, 0.6, 0.9, 0.6, 0.4]);
    P.add(mm('cabC', () => extruLat(cab, 2.9, 0.26, 3)), AZ);
    const capo = poli([[6.0, 1.95], [9.3, 1.95], [9.44, 2.9], [9.0, 3.4], [6.1, 3.8]], [0.05, 0.22, 0.5, 0.45, 0.15]);
    P.add(mm('capoC', () => extruLat(capo, 2.5, 0.2, 3)), AZ);
    P.add(RB(2.4, 1.5, 0.12, 0.08, 2), M.cromo, 0, 2.6, 9.36); P.add(RB(2.15, 1.3, 0.1, 0.06, 1), M.negro, 0, 2.6, 9.45);
    for (let i = 0; i < 5; i++) P.add(RB(2.1, 0.07, 0.07, 0.03, 1), M.cromo, 0, 2.15 + i * 0.28, 9.52);
    for (let i = -3; i <= 3; i++) P.add(RB(0.035, 1.26, 0.04, 0.015, 1), M.aceroOsc, i * 0.29, 2.6, 9.56);
    P.add(CIL(0.2, 0.2, 0.06, 16), M.cobre, 0, 3.2, 9.5, PI / 2, 0, 0);
    for (const s of [-1, 1]) {
      luzFaro(P, s * 1.0, 3.0, 9.45, 1.05); P.add(RB(0.3, 0.14, 0.1, 0.05, 1), M.ambar, s * 1.15, 2.25, 9.5);
      for (let i = 0; i < 3; i++) P.add(RB(0.04, 0.4, 0.8, 0.02, 1), M.negro, s * 1.28, 2.9 + 0.0, 7.4 + i * 0.4 - 0.0);
      P.add(RB(0.06, 2.4, 0.04, 0.02, 1), M.negro, s * 1.47, 3.2, 4.2); P.add(RB(0.06, 2.4, 0.04, 0.02, 1), M.negro, s * 1.47, 3.2, 5.95); P.add(RB(0.06, 0.04, 1.8, 0.02, 1), M.negro, s * 1.47, 2.35, 5.08);
      ventana(P, s * 1.45, 4.0, 5.0, 0, s * PI / 2, 1.6, 1.05, 's'); P.add(RB(0.08, 0.12, 0.4, 0.05, 1), M.cromo, s * 1.5, 3.35, 4.45);
      P.add(RB(0.6, 0.06, 0.08, 0.03, 1), M.aceroOsc, s * 1.78, 4.1, 5.95); P.add(RB(0.1, 0.78, 0.36, 0.05, 1), M.negro, s * 2.1, 4.0, 6.0); P.add(RB(0.02, 0.66, 0.3, 0.01, 1), M.cromo, s * 2.04, 4.0, 5.84);
      P.add(RB(2.0, 0.07, 0.4, 0.03, 1), M.cobre, 0, 2.3, 6.1 === 0 ? 0 : 0);
      P.add(RB(0.07, 0.22, 2.2, 0.03, 1), M.cobre, s * 1.48, 2.45, 5.0);
      P.add(CIL(0.11, 0.11, 3.6, 10), M.cromo, s * 1.78, 3.85, 3.55); P.add(CIL(0.17, 0.11, 0.3, 10), M.cromo, s * 1.78, 5.65, 3.55);
      P.add(RB(0.1, 1.1, 0.3, 0.04, 1), M.aceroOsc, s * 1.68, 2.9, 3.55); P.add(CIL(0.04, 0.04, 1.6, 6), M.cromo, s * 1.62, 2.9, 6.05); P.add(CIL(0.04, 0.04, 1.2, 6), M.cromo, s * 1.62, 1.5, 4.2);
    }
    ventana(P, 0, 4.2, 5.99, -0.337, 0, 2.55, 1.15, 'p', AZ); P.add(RB(2.9, 0.1, 0.6, 0.04, 1), AZ, 0, 4.95, 5.88);
    P.add(CIL(0.2, 0.22, 0.09, 10), M.aceroOsc, 0, 4.97, 4.9); P.add(ESF(0.17, 10, 8), M.baliza, 0, 5.06, 4.9, 0, 0, 0, 1, 0.85, 1);
    P.add(RB(2.7, 0.5, 0.3, 0.12, 1), M.cobre, 0, 5.0, 4.0);
    const logoSide = (PX, x, y, z) => logoLado(PX, x, y, z, 2.15, 0.68);
    logoSide(P, 1.5, 3.0, 5.0);
    // cuerpo trasero
    if (tipo === 'volq') {
      tolva(PT, 3.2, 2.1, 12.2, 0.16, M.naranja, AZ, 7, [3.4, 8.8]);
      PT.add(RB(3.2, 0.35, 0.4, 0.15, 1), M.cobre, 0, 2.3, 12.55);
      logoTolva(PT, 3.2, 2.1, 6.1, 1.45);
    } else {
      P.add(RB(3.1, 0.36, 12.8, 0.1, 1), M.aceroOsc, 0, 2.15, -2.6);
      for (const z of [3.0, -8.2]) for (const s of [-1, 1]) P.add(RB(0.22, 0.2, 0.22, 0.05, 1), M.acero, s * 1.4, 2.4, z);
      for (const s of [-1, 1]) P.add(RB(0.18, 0.3, 12.6, 0.07, 1), M.naranja, s * 1.4, 2.45, -2.6);
    }
    const PDs = new Parte(), PDu = new Parte(), PDt = new Parte(2.35);
    for (const s of [-1, 1]) {
      peldano(PDs, s * 1.75, 1.15, 5.1, 0.55, 0.65); peldano(PDs, s * 1.75, 1.75, 5.1, 0.55, 0.65); ledMatriz(PDs, s * 1.0, 3.0, 9.665);
      PDs.add(_tubo([[s * 0.7, 1.9, 8], [s * 0.75, 2.05, 5], [s * 0.7, 2.0, 1], [s * 0.8, 1.9, -3], [s * 0.8, 1.8, -8]], 0.035), M.goma2);
      PDs.add(_tubo([[s * 0.5, 1.85, 8.2], [s * 0.45, 2.0, 3], [s * 0.5, 1.9, -6]], 0.028), M.cobre);
      ejes.forEach((z) => { PDu.add(CIL(0.06, 0.06, 0.5, 8), M.aceroOsc, s * 0.95, 1.35, z - 0.6, 0, 0, s * 0.1); PDu.add(CIL(0.035, 0.035, 0.36, 6), M.cromo, s * 0.96, 1.62, z - 0.6, 0, 0, s * 0.1); });
    }
    infoLado(PDs, 1.46, 2.55, 5.0, tipo === 'conc' ? 11 : 7);
    if (!BAJA) detalleCamion(PDs, PDu, PDt, ejes, rr, ancho, tipo);
    return { PDs: PDs.build(), PDu: PDu.build(), PDt: PDt.build(), P: P.build(), PU: PU.build(), PT: PT.build(), PG: tipo === 'volq' ? compuerta(3.2, 2.1, 2.35) : null, carga: geoCarga(3.0, 11.5, 2.0, 21, 14, [14, 30]), ejes, rr, w, ancho };
  });
}

function detalleCamion(PDs, PDu, PDt, ejes, rr, ancho, tipo) {
  detalleEjes(PDu, ejes, rr, 7.6, ancho, 0.9, 1.3, [2.6, 0.4, -5.4, -7.6]);
  transmision(PDu, 5.6, 3.0, rr); transmision(PDu, 2.2, 0.7, rr); transmision(PDu, -0.2, -5.0, rr); transmision(PDu, -5.8, -7.2, rr);
  PDu.add(RB(0.6, 0.55, 1.1, 0.12, 1), M.aceroOsc, 0, 1.15, 5.8);
  for (const s of [-1, 1]) {
    PDs.add(CIL(0.09, 0.09, 0.14, 10), M.aceroOsc, s * 1.25, 2.08, 5.1); PDs.add(CIL(0.11, 0.11, 0.05, 10), M.cromo, s * 1.25, 2.16, 5.1);
    escapeVertical(PDs, s * 1.78, 2.05, 5.65, 3.55);
    espejos(PDs, s, 2.1, 4.5, 6.0, 1.5);
    PDs.add(RB(0.03, 0.18, 0.5, 0.012, 1), M.negro, s * 1.465, 3.35, 4.45); PDs.add(RB(0.03, 0.03, 1.5, 0.01, 1), M.negro, s * 1.465, 2.3, 5.0);
    PDs.add(CIL(0.1, 0.045, 0.6, 8), M.cromo, s * 0.95, 5.05, 4.5, PI / 2, 0, 0); PDs.add(CIL(0.1, 0.045, 0.6, 8), M.cromo, s * 0.6, 5.05, 4.5, PI / 2, 0, 0); PDs.add(RB(0.08, 0.22, 0.08, 0.02, 1), M.aceroOsc, s * 0.78, 4.95, 4.5);
    PDs.add(RB(0.1, 0.1, 0.34, 0.03, 1), M.aceroOsc, s * 0.9, 0.95, 9.62); PDs.add(_toro(0.075, 0.022), M.aceroOsc, s * 0.9, 0.95, 9.8, 0, PI / 2, 0);
    for (let i = 0; i < 4; i++) PDs.add(_pern('z'), M.cromo, s * (0.6 + i * 0.4), 1.4, 9.8);
    for (const y of [1.15, 1.75]) { PDs.add(RB(0.07, 0.07, 0.5, 0.02, 1), M.aceroOsc, s * 1.75, y + 0.2, 5.1); for (const e of [-0.28, 0.28]) PDs.add(RB(0.55, 0.045, 0.04, 0.015, 1), M.acero, s * 1.75, y + 0.05, 5.1 + e * 1.1); }
    if (tipo === 'volq') {
      PDt.add(RB(0.22, 0.24, 0.4, 0.05, 1), M.aceroOsc, s * 0.7, -0.34, 7.0); PDt.add(CIL(0.05, 0.05, 0.36, 6), M.grasa, s * 0.7, -0.3, 7.0, 0, 0, PI / 2);
      for (const z of [0.8, 2.57, 9.63, 11.4]) for (const yy of [0.6, 1.1, 1.6]) { PDt.add(_pern('x'), M.acero, s * 1.7, yy, z - 0.06); PDt.add(_pern('x'), M.acero, s * 1.7, yy, z + 0.06); }
      for (let i = 0; i < 26; i++) PDt.add(_pern('y'), M.acero, s * 1.57, 2.265, 0.3 + i * 0.45);
      for (const yy of [0.4, 1.9]) PDt.add(RB(0.014, 0.025, 11.6, 0.005, 1), M.aceroOsc, s * 1.606, yy, 6.1);
    }
  }
  PDs.add(CIL(0.012, 0.012, 1.5, 5), M.negro, -1.25, 5.7, 4.3); PDs.add(ESF(0.03, 6, 4), M.rojo, -1.25, 6.47, 4.3);
}
function texContenedor() {
  const [c, x] = nitido(1024, 256);
  x.fillStyle = '#d9631e'; x.fillRect(0, 0, 1024, 256);
  x.fillStyle = 'rgba(0,0,0,.14)'; for (let i = 0; i < 1024; i += 16) x.fillRect(i, 0, 5, 256);
  x.fillStyle = 'rgba(255,255,255,.07)'; for (let i = 8; i < 1024; i += 16) x.fillRect(i, 0, 3, 256);
  x.fillStyle = '#1d3a63'; x.fillRect(0, 214, 1024, 42); x.fillStyle = '#e6dccb'; x.fillRect(0, 205, 1024, 7);
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.save(); x.translate(512, 98); x.scale(0.82, 1);
  x.font = '800 128px Impact, "Arial Narrow", Arial, sans-serif'; x.lineJoin = 'round'; x.lineWidth = 18; x.strokeStyle = '#fff4e6'; marca(x, 'ACUPEX', 0, 0, '#d9631e', true); x.fillStyle = '#0d1a33'; marca(x, 'ACUPEX', 0, 0, '#b4521c'); x.restore();
  x.font = '800 40px Impact, "Arial Narrow", Arial, sans-serif'; x.fillStyle = '#fff3e0'; x.fillText('CONCENTRADO DE COBRE', 512, 175);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function camion(tipo) {
  const d = disenoCamion(tipo); const g = new THREE.Group(), sus = new THREE.Group(); g.add(sus); const ruedas = [];
  const faroV = M.faro.clone(), revV = M.revLuz.clone(), balV = M.baliza.clone(); const cambios = new Map([[M.faro, faroV], [M.revLuz, revV], [M.baliza, balV]]);
  const dl = bajo(() => disenoCamion(tipo)), dm = bajo(() => disenoCamion(tipo), true); montarLOD(sus, d.P, fundir([...dl.P, ...dl.PU, ...ruedasBake(d.ejes, d.rr, d.w, d.ancho)]), cambios, fundir([...dm.P, ...dm.PU, ...ruedasBake(d.ejes, d.rr, d.w, d.ancho)])); montarLOD(g, d.PU, [], null, []); lodFino(sus, d.PDs); lodFino(g, d.PDu);
  let cama = null, carga = null, gate = null;
  if (tipo === 'volq') {
    cama = new THREE.Group(); cama.position.set(0, 2.35, -8.9); sus.add(cama); montarLOD(cama, d.PT, dl.PT, null, dm.PT); lodFino(cama, d.PDt);
    carga = new THREE.Group(); carga.position.set(0, 0.2, 6.1); cama.add(carga); montarCarga(carga, d.carga, dm.carga);
    gate = new THREE.Group(); gate.position.set(0, 2.09, -0.04); cama.add(gate); if (d.PG) montarLOD(gate, d.PG, dl.PG, null, dm.PG);
  } else {
    const t = mm('texCont', texContenedor); const bm = M.naranja;
    const lado = new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: 1.2, metalness: 0.35, roughness: 0.5 });
    const cont = new THREE.Mesh(RB(3.0, 3.1, 12.4, 0.12, 2), [lado, lado, bm, bm, bm, bm].map((m, i) => (i < 2 ? m : new THREE.MeshStandardMaterial({ color: '#d9631e', metalness: 0.4, roughness: 0.45 }))));
    cont.position.set(0, 4.1, -2.6); cont.castShadow = cont.receiveShadow = true;
    const lodC = new THREE.LOD(), hiC = new THREE.Group(), loC = new THREE.Group(); hiC.add(cont); lodC.addLevel(hiC, 0);
    const gLo = new THREE.BoxGeometry(3.0, 3.1, 12.4); gLo.clearGroups(); gLo.addGroup(0, 12, 0); gLo.addGroup(12, 24, 1);
    const cLo = new THREE.Mesh(gLo, [lado, new THREE.MeshStandardMaterial({ color: '#d9631e', metalness: 0.4, roughness: 0.45 })]); cLo.position.set(0, 4.1, -2.6); cLo.castShadow = cLo.receiveShadow = true; loC.add(cLo); lodC.addLevel(loC, 40); sus.add(lodC);
    const pc = new Parte(); const R = rng(5);
    for (let i = -5.5; i <= 5.5; i += 1.1) for (const s of [-1, 1]) if (Math.abs(i) > 2.5) pc.add(RB(0.08, 3.0, 0.14, 0.03, 1), M.aceroOsc, s * 1.53, 4.1, -2.6 + i);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) pc.add(CIL(0.04, 0.04, 2.9, 6), M.cromo, s * 0.5 + (k - 1.5) * 0.0 + (k % 2 ? 0.3 : -0.3) * (k > 1 ? 1 : 0.9), 4.1, -8.84);
    pc.add(RB(3.0, 0.1, 0.1, 0.04, 1), M.cromo, 0, 5.62, -8.8); pc.add(RB(3.1, 0.14, 12.6, 0.06, 1), M.aceroOsc, 0, 5.65, -2.6);
    for (const s of [-1, 1]) pc.add(RB(0.08, 0.5, 0.5, 0.03, 1), M.cromo, s * 1.0, 4.1, -8.83);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { pc.add(RB(0.2, 0.2, 0.22, 0.04, 1), M.aceroOsc, sx * 1.5, 4.1 + sy * 1.55, -2.6 + sz * 6.2); pc.add(CIL(0.05, 0.05, 0.12, 6), M.grasa, sx * 1.5, 4.1 + sy * 1.68, -2.6 + sz * 6.2); }
    for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) pc.add(_pern('x'), M.acero, sx * 1.54, 5.45, -8.2 + i * 2.1);
    montar(hiC, pc.build(), null, false);
  }
  d.ejes.forEach((z) => crearEje(g, d.rr, z, d.rr, d.w, d.ancho, ruedas));
  const haz = hazYLuces(g, sus, 9.5, 2.9, faroV);
  const humo = humoEscape(sus, 1.78, 5.9, 3.55);
  g.rotation.order = 'YXZ';
  const v = { g, sus, suspension: [{ g: sus }], ruedas, carga, haz, cama, humo, largo: 19, gate }; controles(v, sus, cama, gate, 0.64, revV, balV); if (cama) hoistCaja(sus, cama, [0, 2.15, -6.2], [-0.3, 7.0], 3.0, 2.35, 0.14, [-0.7, 0.7]); return v;
}
export const crearCamionGrande = () => camion('volq');
export const crearCamionConcentrado = () => camion('conc');

// ================================================================ CARGADOR FRONTAL
function disenoCargador() {
  return mm('dCarg', () => {
    const P = new Parte(), PU = new Parte(), PB = new Parte(1.9), PBA = new Parte(1.6), PDs = new Parte(), PDu = new Parte(); const rr = 1.15, ancho = 1.7, w = 0.9; const ejes = [-1.4, 1.6];
    // cuerpo trasero (motor) y contrapeso
    P.add(RB(2.7, 1.9, 3.3, 0.45, 3), M.naranja, 0, 2.15, -1.55); P.add(RB(2.6, 1.1, 1.1, 0.4, 3), M.azul, 0, 1.8, -3.4);
    for (let i = 0; i < 4; i++) P.add(RB(1.8, 0.05, 0.06, 0.02, 1), M.negro, 0, 2.55 + i * 0.12, -3.5 + 0.0);
    P.add(RB(2.3, 0.2, 2.2, 0.1, 2), M.aceroOsc, 0, 3.15, -1.8); P.add(CIL(0.12, 0.12, 1.8, 10), M.cromo, -0.9, 4.0, -2.4); P.add(CIL(0.17, 0.12, 0.22, 10), M.negro, -0.9, 4.95, -2.4);
    // pre-limpiador de aire y tubo, orejas de los cilindros de elevación
    P.add(CIL(0.2, 0.2, 1.2, 12), M.aceroOsc, 0.9, 3.78, -2.4); P.add(CIL(0.27, 0.2, 0.16, 12), M.negro, 0.9, 4.46, -2.4); P.add(ESF(0.17, 10, 6), M.aceroOsc, 0.9, 4.58, -2.4, 0, 0, 0, 1, 0.55, 1); P.add(CIL(0.2, 0.2, 0.05, 12), M.acero, 0.9, 3.4, -2.4);
    for (const s of [-1, 1]) P.add(RB(0.22, 0.3, 0.34, 0.06, 1), M.aceroOsc, s * 1.3, 1.52, 1.6);
    { const capo = poli([[-0.1, 1.15], [3.0, 1.15], [3.12, 1.55], [3.0, 2.2], [2.2, 2.62], [1.0, 2.7], [-0.1, 2.7]], [0.1, 0.18, 0.35, 0.55, 0.6, 0.3, 0.1]); P.add(mm('capoCarg', () => extruLat(capo, 2.5, 0.18, 3)), M.naranja); }
    P.add(RB(2.3, 0.4, 0.5, 0.18, 2), M.aceroOsc, 0, 1.05, 2.8);
    // cabina
    { const cabC = poli([[-1.2, 2.4], [1.0, 2.4], [1.04, 3.0], [1.0, 4.5], [0.7, 4.76], [-1.0, 4.76], [-1.28, 4.4], [-1.3, 3.0]], [0.2, 0.2, 0.1, 0.35, 0.55, 0.5, 0.35, 0.15]); P.add(mm('cabCarg', () => extruLat(cabC, 2.4, 0.2, 3)), M.azul); } P.add(RB(2.65, 0.2, 2.5, 0.1, 2), M.naranja, 0, 4.78, -0.05);
    ventana(P, 0, 3.75, 1.0, 0, 0, 2.0, 1.3, 'p', M.naranja); ventana(P, 1.2, 3.75, -0.1, 0, PI / 2, 1.6, 1.3, 's'); ventana(P, -1.2, 3.75, -0.1, 0, -PI / 2, 1.6, 1.3, 's'); ventana(P, 0, 3.8, -1.2, 0, PI, 1.9, 1.0, 's');
    for (const s of [-1, 1]) { P.add(RB(0.14, 2.3, 0.14, 0.05, 1), M.aceroOsc, s * 1.14, 3.5, 0.95); P.add(RB(0.14, 2.3, 0.14, 0.05, 1), M.aceroOsc, s * 1.14, 3.5, -1.1); }
    P.add(RB(0.3, 0.14, 0.22, 0.06, 1), M.ambar, 0.0, 4.95, -0.1);
    for (const s of [-1, 1]) { luzFaro(P, s * 0.85, 4.65, 1.05, 0.7); P.add(RB(0.5, 0.08, 0.5, 0.04, 1), M.aceroOsc, s * 1.5, 1.1, -0.2); P.add(RB(0.45, 0.08, 0.45, 0.04, 1), M.aceroOsc, s * 1.5, 1.85, -0.2); P.add(RB(0.2, 1.4, 0.3, 0.06, 1), M.aceroOsc, s * 1.4, 2.0, 0.5); P.add(RB(0.4, 0.07, 0.07, 0.03, 1), M.aceroOsc, s * 1.45, 4.3, 1.1); P.add(RB(0.08, 0.5, 0.26, 0.04, 1), M.negro, s * 1.8, 4.2, 1.1); }
    for (const s of [-1, 1]) { P.add(guardafango(-1.4, -1.4, rr, rr, w + 0.2), M.naranja, s * ancho, 0, 0); P.add(guardafango(1.6, 1.6, rr, rr, w + 0.2), M.naranja, s * ancho, 0, 0); P.add(RB(0.2, 0.2, 0.3, 0.05, 1), M.rojo, s * 1.0, 1.8, -4.0); }
    P.add(RB(1.9, 0.07, 0.07, 0.03, 1), M.cromo, 0, 1.2, 2.95); P.add(RB(2.1, 0.5, 0.1, 0.08, 1), M.negro, 0, 1.9, -3.98);
    logoLado(P, 1.26, 2.2, -1.5, 1.6, 0.5);
    // detalle: parrilla frontal, faros bajos, barra de luces, rejillas del motor, limpiaparabrisas, pasamanos, placa
    P.add(RB(1.7, 0.7, 0.1, 0.06, 1), M.negro, 0, 1.75, 2.74); for (let i = 0; i < 5; i++) P.add(RB(1.6, 0.04, 0.06, 0.02, 1), M.cromo, 0, 1.5 + i * 0.14, 2.8);
    for (const s of [-1, 1]) { luzFaro(P, s * 1.0, 2.0, 2.76, 0.8); P.add(RB(0.2, 0.2, 0.08, 0.04, 1), M.ambar, s * 1.15, 1.45, 2.78); }
    P.add(RB(1.9, 0.14, 0.24, 0.05, 1), M.negro, 0, 4.98, 0.95); for (let i = -2; i <= 2; i++) P.add(RB(0.26, 0.1, 0.06, 0.03, 1), M.faro, i * 0.36, 4.98, 1.08);
    for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) P.add(RB(0.05, 0.07, 1.9, 0.02, 1), M.negro, s * 1.37, 1.75 + i * 0.16, -1.55); P.add(CIL(0.1, 0.1, 0.06, 10), M.cromo, s * 1.38, 2.95, -0.3, 0, 0, PI / 2); P.add(RB(0.06, 0.34, 0.06, 0.02, 1), M.cromo, s * 1.24, 3.2, 0.4); P.add(CIL(0.03, 0.03, 1.1, 6), M.cromo, s * 1.26, 3.4, -1.12); P.add(RB(0.06, 0.06, 0.4, 0.02, 1), M.cromo, s * 1.27, 3.95, 0.98); }
    for (const s of [-0.5, 0.5]) P.add(RB(0.05, 0.6, 0.04, 0.02, 1), M.negro, s, 3.55, 1.13, 0, 0, s * 0.5);
    P.add(RB(0.55, 0.28, 0.1, 0.05, 1), M.cromo, 0, 1.15, -4.02); placa(P, 0, 1.15, -4.09, true);
    for (const z of ejes) { PU.add(CIL(0.16, 0.16, ancho * 2, 8), M.aceroOsc, 0, rr, z, 0, 0, PI / 2); PU.add(ESF(0.5, 12, 8), M.aceroOsc, 0, rr, z); }
    // brazo (pivote 0,2.6,0.9)
    for (const s of [-1, 1]) { PB.add(RB(0.34, 0.5, 4.8, 0.15, 2), M.naranja, s * 1.3, 0, 2.3); PB.add(RB(0.2, 0.2, 0.5, 0.08, 1), M.cromo, s * 1.3, 0, 0.05); PB.add(RB(0.2, 0.2, 0.34, 0.05, 1), M.aceroOsc, s * 1.3, -0.3, 1.0); }
    PB.add(RB(2.7, 0.3, 0.3, 0.1, 1), M.naranja, 0, 0, 3.5); PB.add(CIL(0.1, 0.1, 2.8, 8), M.aceroOsc, 0, -0.1, 1.2, 0, 0, PI / 2);
    // balde (pivote 0,0,4.5 relativo al brazo)
    const sideSh = poli([[-0.4, 0.8], [0.5, 0.65], [1.9, -0.42], [2.0, -0.78], [0.4, -0.88], [-0.25, -0.78], [-0.42, -0.4]], [0.12, 0.2, 0.06, 0.06, 0.25, 0.25, 0.25]);
    const sg = mm('baldeLado', () => extruLat(sideSh, 0.2, 0.05, 2));
    for (const s of [-1, 1]) PBA.add(sg, M.aceroOsc, s * 1.75, 0, 0);
    const piso = poli([[-0.4, 0.8], [-0.2, 0.8], [-0.12, -0.5], [0.4, -0.66], [1.9, -0.55], [1.98, -0.68], [1.85, -0.78], [0.4, -0.88], [-0.25, -0.78], [-0.42, -0.4]], [0.04, 0.04, 0.2, 0.3, 0.04, 0.04, 0.04, 0.3, 0.3, 0.2]);
    PBA.add(mm('baldePiso', () => extruLat(piso, 3.5, 0.05, 2)), M.aceroOsc);
    PBA.add(RB(3.5, 0.07, 0.42, 0.02, 1), M.acero, 0, -0.8, 1.98);
    for (let i = 0; i < 6; i++) { const xx = -1.45 + i * 0.58; PBA.add(RB(0.22, 0.17, 0.3, 0.04, 1), M.aceroOsc, xx, -0.78, 1.96); PBA.add(mm('diente', () => { const g = new THREE.ConeGeometry(0.15, 0.52, 4); g.scale(1, 1, 0.6); return g; }), M.acero, xx, -0.81, 2.32, PI / 2 + 0.1, PI / 4, 0); }
    for (const s of [-1, 1]) { PBA.add(RB(0.2, 0.56, 0.6, 0.06, 1), M.aceroOsc, s * 1.55, 0.02, 0.0); PBA.add(CIL(0.11, 0.11, 0.42, 8), M.grasa, s * 1.58, 0, 0, 0, 0, PI / 2); PBA.add(RB(0.22, 0.4, 0.5, 0.05, 1), M.aceroOsc, s * 1.62, -0.78, 1.9); }
    for (let i = -2; i <= 2; i++) PBA.add(RB(0.12, 1.15, 0.1, 0.03, 1), M.aceroOsc, i * 0.62, 0.16, -0.37, -0.22, 0, 0);
    PBA.add(RB(0.3, 0.3, 0.3, 0.05, 1), M.aceroOsc, 0, 0.78, -0.3);
    PBA.add(RB(3.5, 0.12, 0.12, 0.05, 1), M.cobre, 0, 0.75, -0.38);
    if (!BAJA) detalleCargador(PDs, PDu, ejes, rr, ancho);
    return { P: P.build(), PU: PU.build(), PB: PB.build(), PBA: PBA.build(), PDs: PDs.build(), PDu: PDu.build(), ejes, rr, w, ancho, carga: geoCarga(2.8, 1.5, 0.95, 31, 7, [10, 8]) };
  });
}

function detalleCargador(PDs, PDu, ejes, rr, ancho) {
  for (const z of ejes) {
    PDu.add(CIL(0.3, 0.3, 0.06, 14), M.acero, 0, rr, z + 0.5, PI / 2, 0, 0);
    for (let i = 0; i < 8; i++) { const a = i / 8 * PI * 2; PDu.add(_pern('z'), M.cromo, Math.cos(a) * 0.24, rr + Math.sin(a) * 0.24, z + 0.54); }
    for (const s of [-1, 1]) { PDu.add(CIL(0.36, 0.36, 0.3, 14), M.aceroOsc, s * (ancho - 0.6), rr, z, 0, 0, PI / 2); PDu.add(CIL(0.14, 0.14, 0.3, 10), M.grasa, s * (ancho - 0.72), rr, z, 0, 0, PI / 2); PDu.add(CIL(0.045, 0.045, 0.5, 6), M.goma2, s * (ancho - 0.8), rr + 0.4, z + 0.3, PI / 2, 0, 0); }
  }
  transmision(PDu, 1.1, -0.9, rr); PDu.add(RB(0.5, 0.45, 0.8, 0.1, 1), M.aceroOsc, 0, rr + 0.1, 0.1);
  for (const s of [-1, 1]) {
    espejos(PDs, s, 1.82, 4.6, 1.1, 1.22);
    PDs.add(CIL(0.17, 0.17, 0.12, 10), M.grasa, s * 1.52, 2.6, 0.9, 0, 0, PI / 2);
    PDs.add(RB(0.03, 0.14, 0.4, 0.012, 1), M.negro, s * 1.205, 3.0, -0.3);
    for (const [y, z] of [[1.6, -3.1], [2.0, -3.7], [1.6, -3.7], [2.0, -3.1]]) PDs.add(_pern('x'), M.acero, s * 1.31, y, z);
    for (let i = 0; i < 4; i++) PDs.add(_pern('x'), M.acero, s * 1.355, 2.0 + (i % 2) * 0.5, -0.4 - Math.floor(i / 2) * 1.3);
  }
  for (let i = -4; i <= 4; i++) PDs.add(RB(0.03, 0.46, 0.04, 0.012, 1), M.aceroOsc, i * 0.22, 1.9, -4.03);
  PDs.add(CIL(0.17, 0.17, 0.7, 10), M.acero, -0.9, 3.55, -2.4); for (const y of [3.35, 4.3]) PDs.add(CIL(0.15, 0.15, 0.07, 10), M.acero, -0.9, y, -2.4);
  PDs.add(CIL(0.1, 0.1, 0.014, 10), M.negro, -0.88, 5.0, -2.4, 0, 0, 0.3);
  PDs.add(CIL(0.012, 0.012, 1.4, 5), M.negro, 1.0, 5.5, -0.9); PDs.add(ESF(0.03, 6, 4), M.rojo, 1.0, 6.2, -0.9);
  PDs.add(RB(0.9, 0.04, 0.5, 0.012, 1), M.negro, 0, 2.74, 0.3);
}

// cilindros de elevación (chasis -> brazo) y de volteo del balde (brazo -> balde): se estiran con el movimiento
function cilindrosCargador(sus, brazo, balde) {
  const aL = actuador(sus, 0.7, 0.9, 0.1, [-1.3, 1.3]), aT = actuador(sus, 1.8, 1.7, 0.11, [0]);
  const AL = new THREE.Vector3(0, 1.6, 1.6), BL = new THREE.Vector3(0, -0.35, 1.0), AT = new THREE.Vector3(0, 0.35, 1.7), BT = new THREE.Vector3(0, 0.9, -0.3), a = new THREE.Vector3(), b = new THREE.Vector3(); let l1 = NaN, l2 = NaN;
  alActualizar(brazo, () => {
    if (brazo.rotation.x === l1 && balde.rotation.x === l2) return; l1 = brazo.rotation.x; l2 = balde.rotation.x; brazo.updateMatrix(); balde.updateMatrix();
    aL(AL, b.copy(BL).applyMatrix4(brazo.matrix)); aT(a.copy(AT).applyMatrix4(brazo.matrix), b.copy(BT).applyMatrix4(balde.matrix).applyMatrix4(brazo.matrix));
  });
}
export function crearCargador() {
  const d = disenoCargador(); const g = new THREE.Group(), sus = new THREE.Group(); g.add(sus); const ruedas = [];
  const dl = bajo(() => disenoCargador()), dm = bajo(() => disenoCargador(), true); montarLOD(sus, d.P, fundir([...dl.P, ...dl.PU, ...ruedasBake(d.ejes, d.rr, d.w, d.ancho)]), null, fundir([...dm.P, ...dm.PU, ...ruedasBake(d.ejes, d.rr, d.w, d.ancho)])); montarLOD(g, d.PU, [], null, []);
  lodFino(sus, d.PDs); lodFino(g, d.PDu);
  const brazo = new THREE.Group(); brazo.position.set(0, 2.6, 0.9); sus.add(brazo); montarLOD(brazo, d.PB, dl.PB, null, dm.PB);
  const balde = new THREE.Group(); balde.position.set(0, 0, 4.5); brazo.add(balde); montarLOD(balde, d.PBA, dl.PBA, null, dm.PBA);
  cilindrosCargador(sus, brazo, balde);
  const cg = new THREE.Group(); cg.position.set(0, -0.62, 0.9); balde.add(cg); montarCarga(cg, d.carga, dm.carga);
  d.ejes.forEach((z) => crearEje(g, d.rr, z, d.rr, d.w, d.ancho, ruedas));
  const humo = humoEscape(sus, -0.9, 5.1, -2.4);
  g.rotation.order = 'YXZ';
  return { g, sus, suspension: [{ g: sus }], ruedas, brazo, balde, humo, carga: cg };
}
