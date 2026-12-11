// Mundo 3D de ACUPEX: cerro Vilcabamba, camino, valle y desierto de Nasca. Todo procedural, orgánico y de alta definición.
// Terreno con ruido simplex fractal, normales suaves, texturas generadas en canvas (repartidas por tiempo), sin recursos externos.
import * as THREE from './vendor/three.module.min.js';
import { clamp, lerp, sstep, rng } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const curva = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => V(p[0], p[1], p[2])), false, 'centripetal');
const MOVIL = typeof matchMedia === 'function' && matchMedia('(max-width: 820px), (pointer: coarse)').matches;
const ANISO = MOVIL ? 4 : 16;
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------- curvas de ruta (alturas fijas: las usan cámara y vehículos) ----------
export const CA = curva([
  [0, 60, 14], [6, 58.5, 26], [26, 54, 44], [36, 50, 64], [20, 45.5, 84], [-18, 41, 96], [-36, 37, 114],
  [-22, 33, 136], [12, 28.5, 148], [34, 24, 168], [30, 19.5, 192], [10, 14.5, 212], [0, 9.5, 230],
  [0, 5, 252], [0, 1.4, 276], [0, 0.12, 300], [0, 0.12, 322]]);
export const CL = curva([[-20, 60, -4], [-20, 60, 6], [-13, 60, 11], [-5, 60, 13.2], [0, 60, 14]]);
export const CA2 = curva([[0, 0.119, 321.3], [0.12, 0.12, 326], [2, 0.12, 342], [10, 0.12, 364], [24, 0.12, 376]]);
// la rampa nace en la calzada de CA2 (z=332), plana y a ras de la pista (unión de vía); recién sube cuando ya salió del carril
export const CR = curva([[2.3, 0.12, 344], [1.2, 0.12, 340], [-1.2, 0.12, 336], [-4.6, 0.12, 332.4], [-8, 0.12, 329.4], [-10.6, 0.3, 326.2], [-12.8, 1.3, 321.4], [-15, 2.9, 315], [-16.8, 4.4, 309.2], [-18, 5.3, 305.6], [-19, 5.8, 303.2]]);
export const CB = curva([
  [-38, 0.12, 298], [-38, 0.12, 318], [-34, 0.12, 340], [-20, 0.12, 360], [-6, 0.12, 374], [1, 0.12, 392], [3, 0.12, 414], [14, 0.12, 444],
  [30, 0.12, 480], [24, 0.12, 520], [6, 0.12, 560], [0, 0.12, 590], [0, 0.12, 612], [0, 0.12, 624], [8, 0.12, 640],
  [26, 0.12, 652], [48, 0.12, 660], [64, 0.12, 662]]);
export const CD = curva([
  [64, 0.12, 662], [120, 0.12, 664], [200, 0.12, 664], [234, 0.12, 676], [234, 0.12, 696], [234, 0.12, 720],
  [240, 0.12, 748], [262, 0.12, 776], [310, 0.12, 800], [380, 0.12, 806], [470, 0.12, 790], [570, 0.12, 760]]);

// patio donde el camión grande maniobra fuera del asfalto: sin conos ni hitos
const enManiobra = (x, z) => x > -2 && x < 44 && z > 622 && z < 662;

export const BANCO = { x: 0, y: 60, z: 4, hx: 22, hz: 18 };
export const HZ = [[-260, 112], [-60, 76], [14, 60], [26, 58.5], [44, 54], [64, 50], [84, 45.5], [96, 41], [114, 37],
  [136, 33], [148, 28.5], [168, 24], [192, 19.5], [212, 14.5], [230, 9.5], [252, 5], [276, 1.5], [300, 0.1]];

// ---------- ruido simplex 2D ----------
const F2 = 0.3660254037844386, G2 = 0.21132486540518713;
const PERM = new Uint8Array(512);
(() => { const r = rng(2024), p = []; for (let i = 0; i < 256; i++) p.push(i); for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; })();
const GX = [1, -1, 1, -1, 1, -1, 0, 0], GY = [1, 1, -1, -1, 0, 0, 1, -1];
export function sn(x, y) {
  const s = (x + y) * F2; const i = Math.floor(x + s), j = Math.floor(y + s); const t = (i + j) * G2;
  const x0 = x - (i - t), y0 = y - (j - t); const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
  const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
  const ii = i & 255, jj = j & 255; let n = 0;
  let a = 0.5 - x0 * x0 - y0 * y0; if (a > 0) { a *= a; const g = PERM[ii + PERM[jj]] & 7; n += a * a * (GX[g] * x0 + GY[g] * y0); }
  a = 0.5 - x1 * x1 - y1 * y1; if (a > 0) { a *= a; const g = PERM[ii + i1 + PERM[jj + j1]] & 7; n += a * a * (GX[g] * x1 + GY[g] * y1); }
  a = 0.5 - x2 * x2 - y2 * y2; if (a > 0) { a *= a; const g = PERM[ii + 1 + PERM[jj + 1]] & 7; n += a * a * (GX[g] * x2 + GY[g] * y2); }
  return clamp(n * 70, -1, 1);
}
export function fbm2(x, y, o = 4) { let s = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < o; i++) { s += a * sn(x * f + i * 17.3, y * f - i * 9.1); t += a; f *= 2.03; a *= 0.5; } return s / t; }

// ---------- relieve ----------
export function rugosidad(x, z) {
  const m = sm(310, 40, z), m2 = sm(300, 60, z);
  const base = fbm2(x * 0.0105 + 7, z * 0.0105, 5) * 8.4;
  const gul = 1 - Math.abs(sn(x * 0.036 + 3, z * 0.0115 - 5)); // cárcavas que bajan por la ladera
  let cr = 0, ca = 1, cf = 1, ct = 0; for (let i = 0; i < 3; i++) { const q = 1 - Math.abs(sn(x * 0.0085 * cf + 11 + i * 3, z * 0.0085 * cf - i * 5)); cr += ca * q * q * (i ? 1 : 1.6); ct += ca; ca *= 0.45; cf *= 2.3; }
  const crestas = (cr / ct - 0.55) * 13 * m * sm(8, 70, Math.hypot(x * 0.8, (z + 20) * 0.6));
  return base * m + crestas + (Math.pow(gul, 2.4) - 0.3) * 3.4 * m + sn(x * 0.09, z * 0.09) * 0.9 * m2 + sn(x * 0.23 + 5, z * 0.23) * 0.28 * m2;
}
function hz(z) {
  if (z >= 300) return 0;
  if (z <= HZ[0][0]) return HZ[0][1];
  for (let i = 1; i < HZ.length; i++) if (z <= HZ[i][0]) { const a = HZ[i - 1], b = HZ[i]; return lerp(a[1], b[1], (z - a[0]) / (b[0] - a[0])); }
  return 0;
}
export function alturaBase(x, z) {
  const ax = Math.abs(x);
  let h = hz(z);
  const lat = sm(70, 330, ax) * 92 * sm(380, 150, z);
  const pico = 74 * Math.exp(-(Math.pow(x / 78, 2) + Math.pow((z + 62) / 70, 2)));
  h += lat + pico;
  const valle = sm(250, 330, z);
  h += valle * ((fbm2(x * 0.012, z * 0.012, 4)) * 3.6 + sm(300, 560, ax) * (55 * (0.4 + 0.5 * (fbm2(x * 0.01 + 3, z * 0.01, 3) + 1)) + 9 * Math.pow(1 - Math.abs(sn(x * 0.026 + 9, z * 0.021 - 4)), 2.2) + 3.5 * Math.pow(1 - Math.abs(sn(x * 0.07, z * 0.06 + 2)), 3)));
  return h;
}
function planos(x, z, h) {
  const dx = Math.max(Math.abs(x - BANCO.x) - BANCO.hx, 0), dz = Math.max(Math.abs(z - BANCO.z) - BANCO.hz, 0);
  h = lerp(BANCO.y, h, sm(0, 17, Math.hypot(dx, dz)));
  const px = Math.max(Math.abs(x + 10) - 48, 0), pz = Math.max(Math.abs(z - 340) - 52, 0);
  h = lerp(0, h, sm(0, 20, Math.hypot(px, pz)));
  const qx = Math.max(Math.abs(x - 120) - 190, 0), qz = Math.max(Math.abs(z - 700) - 110, 0);
  h = lerp(0, h, sm(0, 36, Math.hypot(qx, qz)));
  return h;
}
// altura natural (sin cortes de camino): erosión suave, terrazas blandas y cárcavas
function natural(x, z) {
  let h = alturaBase(x, z) + rugosidad(x, z);
  const m = sm(310, 40, z) * sm(10, 40, h);
  const t = h / 6, fl = Math.floor(t); h = lerp(h, (fl + sm(0.28, 0.72, t - fl)) * 6, 0.42 * m);
  return h;
}

// ---------- trazas de camino y campo de distancias ----------
export function construirCaminos() {
  const muestras = [];
  [[CA, 2.2], [CA2, 2.2], [CB, 2.5], [CD, 2.5]].forEach(([c, step]) => {
    const n = Math.ceil(c.getLength() / step);
    for (let i = 0; i <= n; i++) { const p = c.getPointAt(i / n); muestras.push(p.x, p.y, p.z); }
  });
  return muestras;
}
const DX0 = -420, DZ0 = -300, DC = 4, DR = 84, DNX = 270, DNZ = 345;
let DF2 = null, DFY = null;
function campoCaminos() {
  if (DF2) return;
  DF2 = new Float32Array(DNX * DNZ).fill(1e9); DFY = new Float32Array(DNX * DNZ);
  const mu = construirCaminos(); const rc = Math.ceil(DR / DC);
  for (let k = 0; k < mu.length; k += 3) {
    const px = mu[k], py = mu[k + 1], pz = mu[k + 2]; const ci = Math.round((px - DX0) / DC), cj = Math.round((pz - DZ0) / DC);
    for (let j = Math.max(0, cj - rc); j <= Math.min(DNZ - 1, cj + rc); j++) for (let i = Math.max(0, ci - rc); i <= Math.min(DNX - 1, ci + rc); i++) {
      const dx = DX0 + i * DC - px, dz = DZ0 + j * DC - pz, d2 = dx * dx + dz * dz;
      if (d2 < DF2[j * DNX + i]) { DF2[j * DNX + i] = d2; DFY[j * DNX + i] = py; }
    }
  }
}
let _dc = { d: 0, y: 0 };
function distCamino(x, z) {
  campoCaminos();
  const fx = (x - DX0) / DC, fz = (z - DZ0) / DC; let i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= DNX - 1 || j >= DNZ - 1) { _dc.d = DR; _dc.y = 0; return _dc; }
  const tx = fx - i, tz = fz - j; const k = j * DNX + i;
  const d = [Math.sqrt(Math.min(DF2[k], DR * DR)), Math.sqrt(Math.min(DF2[k + 1], DR * DR)), Math.sqrt(Math.min(DF2[k + DNX], DR * DR)), Math.sqrt(Math.min(DF2[k + DNX + 1], DR * DR))];
  _dc.d = (d[0] * (1 - tx) + d[1] * tx) * (1 - tz) + (d[2] * (1 - tx) + d[3] * tx) * tz;
  let b = 0; for (let q = 1; q < 4; q++) if (d[q] < d[b]) b = q;
  _dc.y = DFY[k + (b & 1) + (b >> 1) * DNX];
  return _dc;
}

// rejilla no uniforme: celdas finas donde está la acción, gruesas en la lejanía
const QUAL = (movil) => (movil ? { sx: 6.0, sMina: 4.6, sValle: 9, sPlanta: 8, sFar: 26 } : { sx: 3.6, sMina: 2.9, sValle: 6.5, sPlanta: 5.2, sFar: 20 });
function pasoX(q, x) { const dx = Math.max(-95 - x, x - 300, 0); return lerp(q.sx, q.sFar, sm(0, 150, dx)); }
function pasoZ(q, z) {
  let s = q.sMina + (q.sValle - q.sMina) * sm(320, 350, z) + (q.sPlanta - q.sValle) * sm(570, 600, z);
  const dz = Math.max(-60 - z, z - 840, 0); return lerp(s, q.sFar, sm(0, 120, dz));
}
function eje(a, b, paso) { const o = [a]; let v = a; while (v < b - 1e-6) { v = Math.min(b, v + paso(v)); o.push(v); } return o; }
let _q = QUAL(false), _cl = null;

function altura(x, z) {
  const dc = distCamino(x, z); const d = dc.d, ry = dc.y;
  let h = planos(x, z, natural(x, z) + 0 * rugosidad(x, z));
  // los relieves finos se atenúan cerca de caminos para que la calzada asiente
  if (d < 34) {
    const marg = ry > 2 ? lerp(0.7, 0.04, sm(58, 59.9, ry)) : 0.22; // banco de mina: sin corte, los volquetes apoyan a y=60
    const R = Math.max(7.5, 1.25 * Math.max(pasoX(_q, x), pasoZ(_q, z)) + 4);
    h = lerp(ry - marg, h, sm(R, Math.max(34, R + 18), d));
  }
  // camino de carga del banco (CL, a y=60) y su cola: a ras aunque el campo de caminos tome la bajada de CA
  if (x < 3 && x > -34 && z < 26 && z > -22) {
    if (!_cl) { _cl = CL.getSpacedPoints(40); for (let s = 3; s <= 15; s += 3) _cl.push(new THREE.Vector3(-20, 60, -4 - s)); }
    let d2 = 1e9; for (const q of _cl) d2 = Math.min(d2, (x - q.x) ** 2 + (z - q.z) ** 2);
    const ri = 2 + Math.max(_q.sx, _q.sMina); h = lerp(h, 59.98, (1 - sm(ri, ri + 4, Math.sqrt(d2))) * (1 - sm(0, 3, x)));
  }
  const mx = Math.max(-14 - x, x - 44, 0), mz = Math.max(620 - z, z - 662, 0);
  if (mx < 6 && mz < 6) h = lerp(0.14, h, sm(0, 6, Math.hypot(mx, mz)));
  return h;
}
export const alturaTerreno = altura;

// ---------- texturas procedurales (worker + reparto en idle; ver texgen.js) ----------
const TEXF = MOVIL ? 0.75 : ((navigator.deviceMemory || 8) >= 8 ? 2 : 1.5); // desktop 1536, móvil 768 (campos continuos: cualquier tamaño)
export const TG = {}; let _wk = null, _wid = 0; const _pend = new Map(); const _cola = []; let _cf = false;
const PH = { arena: [128, 120, 108, 128], tierra: [128, 118, 104, 128], grava: [124, 120, 110, 128], roca: [112, 118, 112, 128], camino: [150, 138, 120, 128], asfalto: [70, 70, 72, 128], mineral: [100, 84, 66, 128], concentrado: [40, 90, 92, 128] };
function iniWk() {
  if (_wk !== null) return _wk; _wk = [];
  try {
    for (let i = 0; i < (MOVIL ? 1 : 2); i++) {
      const w = new Worker(new URL('./texgen.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { const d = e.data, p = _pend.get(d.id); if (!p) return; _pend.delete(d.id); if (d.error) return fallo(p.kind); entrega(p.kind, d.A, d.B, d.w, d.w2, d.N); p.w.busy = false; sigW(); };
      w.onerror = () => { _wk = []; for (const [, p] of _pend) fallo(p.kind); _pend.clear(); };
      w.busy = false; _wk.push(w);
    }
  } catch (e) { _wk = []; }
  return _wk;
}
function sigW() { const ws = iniWk(); for (const w of ws) { if (!w.busy && _cola.length) { const kind = _cola.shift(); const id = ++_wid; w.busy = true; _pend.set(id, { kind, w }); w.postMessage({ id, kind, factor: TEXF }); } } }
function fallo(kind) { // respaldo: generación en el hilo principal, por filas en idle
  if (!_tgen) _tgen = import('./texgen.js');
  _tgen.then((T) => { const p = T.preparar(kind, TEXF); let y = 0, yb = 0; const paso = () => { const t0 = performance.now(); while (performance.now() - t0 < 6 && y < p.h) { T.filas(p, y, y + 2); y += 2; } while (performance.now() - t0 < 6 && y >= p.h && yb < p.h2) { T.filasB(p, yb, yb + 2); yb += 2; } if (y >= p.h && yb >= p.h2) { p.N = T.normales(p); entrega(kind, p.A.buffer, p.B.buffer, p.w, p.w2, p.N.buffer); } else setTimeout(paso, 0); }; paso(); });
}
let _tgen = null;
function entrega(kind, bufA, bufB, w, w2, bufN) {
  const o = TG[kind]; if (!o) return; o.A.dispose(); o.B.dispose(); o.N.dispose(); o.N.image = { data: new Uint8Array(bufN), width: w, height: w }; o.N.needsUpdate = true;
  o.A.image = { data: new Uint8Array(bufA), width: w, height: w }; o.B.image = { data: new Uint8Array(bufB), width: w2, height: w2 };
  o.A.needsUpdate = true; o.B.needsUpdate = true;
  o.A.userData.listo = o.B.userData.listo = true;
}
const SRGB = { camino: 1, asfalto: 1, mineral: 1, concentrado: 1 };
function pedir(kind) {
  if (TG[kind]) return TG[kind];
  const ph = PH[kind]; const mk = (d, srgb) => { const t = new THREE.DataTexture(new Uint8Array(d), 1, 1, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = ANISO; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  TG[kind] = { A: mk(ph, SRGB[kind]), B: mk([255, 200, 0, 255], false), N: mk([128, 128, 255, 255], false) };
  _cola.push(kind); setTimeout(sigW, 0);
  return TG[kind];
}
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const texSuelo = () => pedir('arena').A;
export const texRoca = () => pedir('roca').A;
export const texMineral = () => pedir('mineral').A;
export const texMineralORM = () => pedir('mineral').B;
export const texConcentrado = () => pedir('concentrado').A;
export const texConcentradoORM = () => pedir('concentrado').B;
export const texturasListas = () => Object.values(TG).every((o) => o.A.userData.listo);

// retículas de valor con repetición (texturas que empalman)
const ret = (P, s) => { const r = rng(s * 7919 + P * 31); const a = new Float32Array(P * P); for (let i = 0; i < a.length; i++) a[i] = r(); return { P, a }; };
const rets = (Ps, s) => Ps.map((P, i) => ret(P, s + i * 13));
function tv(L, x, y) {
  const P = L.P; let ix = Math.floor(x), iy = Math.floor(y); const fx = x - ix, fy = y - iy;
  ix = ((ix % P) + P) % P; iy = ((iy % P) + P) % P; const jx = ix + 1 === P ? 0 : ix + 1, jy = iy + 1 === P ? 0 : iy + 1;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const a = L.a;
  const a0 = a[iy * P + ix], b0 = a[iy * P + jx], c0 = a[jy * P + ix], d0 = a[jy * P + jx];
  return a0 + (b0 - a0) * u + (c0 - a0) * v + (a0 - b0 - c0 + d0) * u * v;
}
function fb(S, u, v) { let s = 0, a = 1, t = 0; for (let i = 0; i < S.length; i++) { s += a * tv(S[i], u * S[i].P, v * S[i].P); t += a; a *= 0.5; } return s / t; }
const cl255 = (x) => (x < 0 ? 0 : x > 1 ? 255 : x * 255);
const ss = (a, b, x) => { const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a); return t * t * (3 - 2 * t); };


// ---------- materiales (shader propio sobre MeshStandardMaterial) ----------
const MATS = {};
function tri(tex) { return `vec3 tri_${tex}(vec3 p, vec3 w){ return texture2D(${tex},p.zy).rgb*w.x + texture2D(${tex},p.xz).rgb*w.y + texture2D(${tex},p.xy).rgb*w.z; }`; }
const BUMP = `{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1);
  vec2 gg = vec2(dFdx(dH), dFdy(dH)) * uBump * bf; vec3 vg = sign(dt) * (gg.x * r1 + gg.y * r2); normal = normalize(abs(dt) * normal - vg); }`;
// suelo y roca del desierto en espacio mundo (triplanar); 'roca' fuerza roca (piedras sueltas)
const tri4 = (tex) => `vec4 tri_${tex}(vec3 p, vec3 w){ return texture2D(${tex},p.zy)*w.x + texture2D(${tex},p.xz)*w.y + texture2D(${tex},p.xy)*w.z; }`;
export function matTerreno({ roca = false, info = false, vertexColors = true, bump = MOVIL ? 0.12 : 0.3 } = {}) {
  const key = 'ter2' + roca + info + vertexColors + bump; if (MATS[key]) return MATS[key];
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, vertexColors });
  const tS = pedir('arena').A, tT = pedir('tierra').A, tG = pedir('grava').A, tR = pedir('roca').A, nS = pedir('arena').N, nR = pedir('roca').N;
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tSuelo = { value: tS }; sh.uniforms.tTierra = { value: tT }; sh.uniforms.tGrava = { value: tG }; sh.uniforms.tRoca = { value: tR }; sh.uniforms.tSueloN = { value: nS }; sh.uniforms.tRocaN = { value: nR }; sh.uniforms.uBump = { value: bump };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      ${info ? 'attribute vec2 aInfo;' : ''}
      varying vec3 vTP; varying vec3 vTN; varying vec2 vInfo;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec4 tw = vec4(position, 1.0); vec3 tn = objectNormal;
        #ifdef USE_INSTANCING
          tw = instanceMatrix * tw; tn = mat3(instanceMatrix) * tn;
        #endif
        vTP = (modelMatrix * tw).xyz; vTN = normalize(mat3(modelMatrix) * tn); vInfo = ${info ? 'aInfo' : 'vec2(0.0)'}; }`);
    sh.fragmentShader = (roca ? '#define ROCA\n' : '') + (MOVIL ? '#define NOMICRO\n' : '') + sh.fragmentShader
      .replace('#include <common>', `#include <common>
      uniform sampler2D tSuelo; uniform sampler2D tTierra; uniform sampler2D tGrava; uniform sampler2D tRoca; uniform sampler2D tSueloN; uniform sampler2D tRocaN; uniform float uBump; varying vec3 vTP; varying vec3 vTN; varying vec2 vInfo;
      ${tri4('tRoca')}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (abs(vTP.x - 10.0) < 3.35 && vTP.z < -9.1 && vTP.z > -125.0 && vTP.y < 64.85) discard; // galería del socavón: el cerro no tapa la boca ni el interior
      vec3 tN = normalize(vTN); vec3 tw3 = pow(abs(tN), vec3(3.0)); tw3 /= (tw3.x + tw3.y + tw3.z);
      float slope = 1.0 - tN.y; vec2 pxz = vTP.xz;
      float dist = length(vViewPosition); float bf = 1.0 - smoothstep(40.0, 240.0, dist); float fa = 1.0 - smoothstep(70.0, 380.0, dist);
      vec4 sB = texture2D(tSuelo, pxz * 0.0173 + 0.37); vec4 sA = texture2D(tSuelo, pxz * 0.11);
      vec4 tT4 = texture2D(tTierra, pxz * 0.052 + 0.19);
      vec3 suelo = mix(vec3(0.5) + (sB.rgb - 0.5) * 0.8, sA.rgb * 0.58 + sB.rgb * 0.42, fa);
      float hS = mix(sB.a, sA.a, fa);
      float tm = smoothstep(0.42, 0.62, sB.a) * 0.65;
      suelo = mix(suelo, tT4.rgb * 0.8 + suelo * 0.2, tm); hS = mix(hS, tT4.a, tm);
      vec4 gra4 = texture2D(tGrava, pxz * 0.31); vec3 gra = gra4.rgb * vec3(0.96, 0.96, 0.99);
      float gm = max(vInfo.x * 0.75, smoothstep(0.55, 0.7, sB.a) * 0.35);
      suelo = mix(suelo, gra, gm); hS = mix(hS, gra4.a, gm);
      { float rd = vInfo.x; float orilla = smoothstep(0.08, 0.3, rd) * (1.0 - smoothstep(0.5, 0.78, rd)); // huellas de ruedas paralelas al camino y polvo en la orilla
        float hu = smoothstep(0.5, 0.85, sin(rd * 30.0 + sB.a * 5.0) * 0.5 + 0.5) * smoothstep(0.35, 0.6, sA.a + 0.25 * sB.a);
        suelo *= 1.0 - 0.2 * orilla * hu * fa; hS -= 0.3 * orilla * hu * fa;
        suelo = mix(suelo, suelo * vec3(1.1, 1.06, 0.98) + 0.03, 0.3 * orilla * fa); }
      float pm = 0.0;
      { // rizado de arena por el viento + manchones de tono a media distancia (rompe la arena lisa en el primer plano)
        float rip = sin(dot(pxz, vec2(0.83, 0.55)) * 1.7 + (sB.a - 0.5) * 16.0 + (sA.a - 0.5) * 4.0) * 0.5 + 0.5;
        float ripm = (1.0 - smoothstep(50.0, 300.0, dist)) * (1.0 - gm) * smoothstep(0.85, 0.97, tN.y);
        suelo *= 1.0 + (rip - 0.5) * 0.16 * ripm; hS += (rip - 0.5) * 0.55 * ripm;
        pm = texture2D(tSuelo, pxz * 0.0231 + 0.7).a; suelo *= mix(vec3(1.0), vec3(0.9, 0.84, 0.78) + (pm - 0.5) * 0.1, smoothstep(0.4, 0.7, pm) * 0.5 * (1.0 - gm)); }
      { // manchones de gran escala (cálido/frío), costras de sal en lo llano y grietas de desecación oscuras
        float ck = smoothstep(0.4, 0.2, tT4.a) * tm; suelo *= 1.0 - 0.3 * ck * fa; hS -= 0.25 * ck;
        }
      if (bf > 0.01) { vec4 mi = texture2D(tSuelo, pxz * 0.93); suelo *= 1.0 + (mi.rgb - 0.5) * 1.15 * bf; hS += (mi.a - 0.5) * 1.1 * bf;
        #ifndef NOMICRO
        vec4 mg = texture2D(tGrava, pxz * 1.37 + 0.5); suelo *= 1.0 + (mg.rgb - 0.5) * 0.45 * bf * (0.4 + gm); hS += (mg.a - 0.5) * 0.6 * bf;
        #endif
      }
      vec3 pr = vec3(vTP.x * 0.8 - vTP.z * 0.6, vTP.y, vTP.x * 0.6 + vTP.z * 0.8); vec3 pr2 = vec3(vTP.x * 0.34 + vTP.z * 0.94, vTP.y * 1.3, vTP.z * 0.34 - vTP.x * 0.94);
      vec4 roca4 = tri_tRoca(vTP * 0.075, tw3) * 0.45 + tri_tRoca(pr * 0.0171 + 0.21, tw3) * 0.35 + tri_tRoca(pr2 * 0.0293 + 0.55, tw3) * 0.2;
      float mac = texture2D(tSuelo, pxz * 0.0059 + 0.6).a * 0.6 + texture2D(tSuelo, pxz * 0.0137 + 0.1).a * 0.4;
      suelo *= mix(vec3(1.0), mix(vec3(1.07, 0.97, 0.87), vec3(0.93, 0.94, 0.99), smoothstep(0.4, 0.6, mac)), 0.5 * (1.0 - gm)); // manchones cálido/frío
      { float sal = smoothstep(0.7, 0.78, pm) * smoothstep(0.94, 0.99, tN.y) * (1.0 - gm) * fa; // costras de sal
        suelo = mix(suelo, vec3(0.88, 0.85, 0.78) * (0.88 + (sA.a - 0.5) * 0.5), sal * 0.5); hS += sal * (sB.a - 0.4) * 0.5; }
      vec3 roca = roca4.rgb;
      float fw1 = fwidth(vTP.y * 0.8), fw2 = fwidth(vTP.y * 2.7); float a1 = 1.0 - smoothstep(0.35, 1.2, fw1), a2 = 1.0 - smoothstep(0.35, 1.2, fw2);
      float band = sin(vTP.y * 0.5 + (roca4.a - 0.5) * 7.0 + sin(vTP.x * 0.011 + vTP.z * 0.009) * 3.0) * 0.5 + 0.5;
      float band2 = sin(vTP.y * 2.7 + (roca4.a - 0.5) * 5.0) * 0.5 + 0.5;
      band = mix(0.5, band, a1); band2 = mix(0.5, band2, a2);
      roca *= (0.90 + 0.16 * band) * (0.97 + 0.06 * band2) * vec3(1.0 + 0.04 * (band - 0.5), 1.0, 1.0 - 0.05 * (band - 0.5));
      roca *= 0.78 + 0.5 * smoothstep(0.35, 0.65, mac) * (1.0 + 0.0 * roca.r);
      roca = mix(vec3(dot(roca, vec3(0.3, 0.5, 0.2))), roca, 0.4);
      #ifndef ROCA
      { // estratos de color por cota (bandas alternas ocre/gris, se apagan con la distancia) y vetas de escorrentía verticales en paredes
        float as = 1.0 - smoothstep(0.15, 0.5, fwidth(vTP.y * 0.31));
        float sid = floor(vTP.y * 0.31 + (roca4.a - 0.5) * 1.3 + sin(vTP.x * 0.012 + vTP.z * 0.01) * 2.0); float hsh = fract(sin(sid * 12.9898) * 43758.5453);
        roca *= mix(vec3(1.0), vec3(1.1, 0.99, 0.88), step(0.62, hsh) * 0.4 * as) * mix(vec3(1.0), vec3(0.86, 0.89, 0.95), step(hsh, 0.28) * 0.7 * as);
        float st = sin((vTP.x + vTP.z * 0.6) * 1.3 + roca4.a * 7.0 + vTP.y * 0.05) * 0.5 + 0.5;
        roca *= 1.0 + (st - 0.5) * 0.5 * smoothstep(0.22, 0.5, slope) * fa; }
      #endif
      #ifdef ROCA
        float rm = 1.0;
      #else
        float rm = smoothstep(0.07, 0.2, slope + (roca4.r - 0.5) * 0.2) * (1.0 - vInfo.x);
      #endif
      float dust = smoothstep(0.62, 0.92, tN.y) * 0.5 * rm;
      roca = mix(roca, suelo * 1.1, dust);
      vec3 tex = mix(suelo, roca, rm);
      float hh = mix(hS, roca4.a, rm);
      #ifndef ROCA
      { // pie de talud: derrubio de grava y bloques sueltos donde la pendiente se suaviza
        float scr = smoothstep(0.1, 0.2, slope) * (1.0 - smoothstep(0.34, 0.52, slope)) * smoothstep(0.32, 0.58, mac) * (1.0 - vInfo.x);
        tex = mix(tex, gra4.rgb * (0.78 + 0.3 * gra4.a), scr * 0.6); hh = mix(hh, gra4.a, scr * 0.6); }
      #endif
      float lum = dot(tex, vec3(0.3, 0.5, 0.2));
      diffuseColor.rgb *= tex * 2.0 * (0.66 + 0.68 * clamp(hh, 0.0, 1.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))) * vec3(0.93, 1.0, 1.1), (1.0 - fa) * 0.28); // perspectiva aérea: lejos, menos saturado y más frío
      float cu = smoothstep(0.18, 0.5, ((roca.g - roca.r) * 3.2 - 0.12) * (1.0 + vInfo.y * 1.4)) * rm * smoothstep(0.45, 0.7, mac);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.46, 0.36) * lum * 2.4, cu * 0.12);
      float dH = hh * 2.2;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec2 ns = texture2D(tSueloN, pxz * 0.11).xy * 2.0 - 1.0; vec2 ns2 = texture2D(tSueloN, pxz * 0.0173 + 0.37).xy * 2.0 - 1.0;
        vec3 dw = vec3(ns.x + ns2.x * 0.6, 0.0, ns.y + ns2.y * 0.6) * (1.0 - rm) * (0.5 + 0.5 * fa);
        #ifndef NOMICRO
        if (bf > 0.01) { vec2 nm = texture2D(tSueloN, pxz * 0.93).xy * 2.0 - 1.0; dw += vec3(nm.x, 0.0, nm.y) * 0.8 * bf * (1.0 - rm); }
        vec2 r1 = texture2D(tRocaN, vTP.zy * 0.075 + 0.13).xy * 2.0 - 1.0, r2 = texture2D(tRocaN, (vec2(vTP.x * 0.8 - vTP.z * 0.6, vTP.x * 0.6 + vTP.z * 0.8)) * 0.083).xy * 2.0 - 1.0, r3 = texture2D(tRocaN, vTP.xy * 0.067 + 0.31).xy * 2.0 - 1.0;
        dw += (vec3(0.0, r1.y, r1.x) * tw3.x + vec3(r2.x, 0.0, r2.y) * tw3.y + vec3(r3.x, r3.y, 0.0) * tw3.z) * rm * 1.2 * fa;
        #endif
        normal = normalize(normal + (viewMatrix * vec4(dw, 0.0)).xyz * 0.55); }\n` + BUMP);
  };
  MATS[key] = m; return m;
}
function patchMineral(m, texA, texO, { glow = 0.0, bump = 0.35, escala = 0.2, key = 'min' } = {}) {
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.tMin = { value: texA }; sh.uniforms.tOrm = { value: texO }; sh.uniforms.uBump = { value: bump }; sh.uniforms.uEsc = { value: escala }; sh.uniforms.uGlow = { value: glow }; sh.uniforms.uSat = { value: key === 'min' ? 0.55 : 1 };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOP; varying vec3 vON;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { float sc = length(modelMatrix[0].xyz); vec3 off = vec3(0.0);
        #ifdef USE_INSTANCING
          sc *= length(instanceMatrix[0].xyz); off = instanceMatrix[3].xyz * 0.173;
        #endif
        vOP = position * sc + off; vON = objectNormal; }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
      uniform sampler2D tMin; uniform sampler2D tOrm; uniform float uBump; uniform float uEsc; uniform float uGlow; uniform float uSat; varying vec3 vOP; varying vec3 vON;
      ${tri4('tMin')} ${tri4('tOrm')}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      vec3 mN = normalize(vON); vec3 mw = pow(abs(mN), vec3(4.0)); mw /= (mw.x + mw.y + mw.z);
      vec3 mP = vOP * uEsc; vec4 mA4 = tri_tMin(mP, mw); vec3 mA = mix(vec3(dot(mA4.rgb, vec3(0.3, 0.6, 0.1))), mA4.rgb, uSat); vec3 mO = tri_tOrm(mP, mw).rgb;
      float mdist = length(vViewPosition);
      float gn = 1.0; if (mdist < 22.0) { vec4 g2 = tri_tMin(mP * 3.7 + 0.31, mw); gn = mix(1.0, 0.65 + 0.7 * g2.a, 1.0 - smoothstep(6.0, 22.0, mdist)); mA4.a = mix(mA4.a, g2.a, 0.5 * (1.0 - smoothstep(6.0, 22.0, mdist))); }
      diffuseColor.rgb *= mA * 1.35 * gn * (0.7 + 0.6 * mO.r);
      float bf = 1.0 - smoothstep(30.0, 160.0, mdist);
      float dH = mA4.a * 1.6;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(mO.g, 0.08, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mO.b;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float gl = clamp((mA.g - mA.r) * 3.0, 0.0, 1.0);
      totalEmissiveRadiance += (vec3(0.05, 0.38, 0.24) * gl + vec3(0.30, 0.14, 0.04) * clamp(mO.b * 1.4, 0.0, 1.0)) * uGlow;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BUMP);
  };
  return m;
}
export function matMineral(hex = '#ffffff') {
  const key = 'min' + hex; if (MATS[key]) return MATS[key];
  const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85, metalness: 0.12, vertexColors: false });
  patchMineral(m, texMineral(), texMineralORM(), { glow: 0.01, bump: 0.3, key: 'min' });
  MATS[key] = m; return m;
}
export function matConcentrado() {
  if (MATS.con) return MATS.con;
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4, metalness: 0.72 });
  patchMineral(m, texConcentrado(), texConcentradoORM(), { glow: 0.07, bump: 0.3, escala: 0.55, key: 'con' });
  MATS.con = m; return m;
}
const matCalzada = (kind, rug) => { const o = pedir(kind); const m = new THREE.MeshStandardMaterial({ map: o.A, normalMap: o.N, normalScale: new THREE.Vector2(1.3, 1.3), roughnessMap: o.B, aoMap: o.B, aoMapIntensity: 0.9, roughness: rug, metalness: 0 });
  return m; };

// ---------- geometría orgánica ----------
export function soldar(geo) {
  const pos = geo.attributes.position; const map = new Map(); const nuevo = []; const idx = [];
  const src = geo.index ? geo.index.array : null; const n = src ? src.length : pos.count;
  for (let k = 0; k < n; k++) {
    const i = src ? src[k] : k; const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = Math.round(x * 1e4) + '_' + Math.round(y * 1e4) + '_' + Math.round(z * 1e4);
    let id = map.get(key); if (id === undefined) { id = nuevo.length / 3; map.set(key, id); nuevo.push(x, y, z); }
    idx.push(id);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(nuevo, 3)); g.setIndex(idx); return g;
}
function unir(lista) {
  const pos = [], nor = [], col = [], idx = []; let off = 0;
  for (const g of lista) {
    const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c ? c.getX(i) : 1, c ? c.getY(i) : 1, c ? c.getZ(i) : 1); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  }
  const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  r.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); r.setIndex(idx); return r;
}
const pintar = (g, c) => { const col = new THREE.Color(c); const n = g.attributes.position.count; const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const fundir = (gs) => { const L = gs.map((ge) => (ge.index ? ge.toNonIndexed() : ge)); const out = new THREE.BufferGeometry(); for (const nm of ['position', 'normal', 'uv', 'color']) { if (!L.every((ge) => ge.attributes[nm])) continue; const it = L[0].attributes[nm].itemSize; let n = 0; L.forEach((ge) => { n += ge.attributes[nm].count; }); const a = new Float32Array(n * it); let o = 0; L.forEach((ge) => { a.set(ge.attributes[nm].array, o); o += ge.attributes[nm].array.length; }); out.setAttribute(nm, new THREE.BufferAttribute(a, it)); } return out; };
const _geoRoca = new Map();
// piedra redondeada y con caras suaves: icosaedro soldado, ruido y planos de corte fundidos (mínimo suave)
export function geoRoca(seed = 1, det = 2) {
  const key = seed + '_' + det; if (_geoRoca.has(key)) return _geoRoca.get(key);
  const g = soldar(new THREE.IcosahedronGeometry(1, det)); const p = g.attributes.position; const r = rng(seed * 977 + 13);
  const pl = []; for (let i = 0; i < 4; i++) { const a = r() * 6.283, b = (r() - 0.35) * 2.2; const nx = Math.cos(a) * Math.cos(b), ny = Math.sin(b), nz = Math.sin(a) * Math.cos(b); pl.push([nx, ny, nz, 0.72 + r() * 0.2]); }
  const s0 = seed * 3.7; const v = new THREE.Vector3(); const K = 0.18;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let rad = 1 + 0.2 * sn(v.x * 1.8 + v.z * 0.7 + s0, v.y * 1.8 - v.z * 1.3) + 0.09 * sn(v.x * 4.1 + s0 * 2, v.y * 4.1 + v.z * 3.3) + 0.035 * sn(v.x * 9 + v.z * 7 + s0, v.y * 9 - v.x * 5);
    for (const q of pl) { const dt = Math.max(v.x * q[0] + v.y * q[1] + v.z * q[2], 0.05); const cap = q[3] / dt; rad = -K * Math.log(Math.exp(-rad / K) + Math.exp(-cap / K)); }
    let y = v.y * rad * 0.82; if (y < -0.4) y = -0.4 + (y + 0.4) * 0.35;
    p.setXYZ(i, v.x * rad, y, v.z * rad);
  }
  g.computeVertexNormals(); _geoRoca.set(key, g); return g;
}
// montón de mineral natural: ángulo de reposo, borde irregular y bloques; normales suaves. radio, alto en metros
export function pilaGeo(radio = 6, alto = 4, seed = 1, { anillos = 14, sectores = 40, alargada = 1 } = {}) {
  const pos = [], idx = []; const W = sectores;
  for (let a = 0; a <= anillos; a++) {
    const t = a / anillos;
    for (let s = 0; s < W; s++) {
      const th = (s / W) * 6.2832; const cx = Math.cos(th), sz = Math.sin(th);
      const bordeR = 1 + 0.16 * sn(cx * 1.3 + seed, sz * 1.3 + seed * 0.7) + 0.06 * sn(cx * 4 + seed, sz * 4);
      const rr = radio * bordeR * t * (a === 0 ? 0 : 1);
      const base = Math.pow(1 - t, 1.25) * 0.8 + (1 - t) * 0.2; const ruido = 0.5 + 0.5 * sn(cx * 2.2 * (1 - t) + seed * 3, sz * 2.2 * (1 - t) - seed) ;
      let y = alto * (a === 0 ? 1 : (1 - t)) ; y = alto * (Math.pow(1 - t, 1.15) * (0.82 + 0.3 * ruido) + 0.02) * (1 - 0.0 * t);
      y += 0.18 * sn(cx * 9 + seed * 2, sz * 9 + t * 7) * (1 - t * 0.5);
      if (a === anillos) y = -0.05;
      pos.push(cx * rr * alargada, Math.max(y, -0.05), sz * rr);
    }
  }
  for (let a = 0; a < anillos; a++) for (let s = 0; s < W; s++) { const s1 = (s + 1) % W; const i0 = a * W + s, i1 = a * W + s1, i2 = (a + 1) * W + s, i3 = (a + 1) * W + s1; idx.push(i0, i1, i2, i1, i3, i2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // la punta (anillo 0) es un solo punto: sus vértices repetidos se unen para normales limpias
  return g;
}

// ---------- terreno ----------
const C_ = {
  arena: new THREE.Color('#e4d0a8'), arena2: new THREE.Color('#d6b98e'), tierra: new THREE.Color('#b48b62'), roca: new THREE.Color('#8c7d70'), rocaOsc: new THREE.Color('#6d5d52'),
  oxido: new THREE.Color('#c4703f'), cima: new THREE.Color('#a79886'), verde: new THREE.Color('#4f9279'),
};
export function crearTerreno(movil) {
  const q = QUAL(movil); _q = q;
  campoCaminos();
  const X0 = -400, X1 = 640, Z0 = -280, Z1 = 1040;
  const xs = eje(X0, X1, (x) => pasoX(q, x)), zs = eje(Z0, Z1, (z) => pasoZ(q, z));
  const W = xs.length, H = zs.length, n = W * H;
  const pos = new Float32Array(n * 3), alt = new Float32Array(n);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const h = altura(xs[i], zs[j]); alt[j * W + i] = h; const k = (j * W + i) * 3; pos[k] = xs[i]; pos[k + 1] = h; pos[k + 2] = zs[j]; }
  const idx = new Uint32Array((W - 1) * (H - 1) * 6); let o = 0;
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
    if (((i + j) & 1) === 0) { idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d; }
    else { idx[o++] = a; idx[o++] = c; idx[o++] = d; idx[o++] = a; idx[o++] = d; idx[o++] = b; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  const nor = g.attributes.normal.array;
  // normales por diferencias centrales sobre la rejilla (stencil ±1 y ±2 mezclados): sin el rayado de diagonales en paredes casi verticales
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let nx = 0, ny = 0, nz = 0;
    for (let r = 1; r <= 2; r++) {
      const im = Math.max(i - r, 0), ip = Math.min(i + r, W - 1), jm = Math.max(j - r, 0), jp = Math.min(j + r, H - 1);
      const a = xs[ip] - xs[im], b = zs[jp] - zs[jm], hx = alt[j * W + ip] - alt[j * W + im], hz = alt[jp * W + i] - alt[jm * W + i];
      const l = Math.hypot(b * hx, a * b, a * hz) || 1; const w = r === 1 ? 0.6 : 0.4; nx += (-b * hx / l) * w; ny += (a * b / l) * w; nz += (-a * hz / l) * w;
    }
    const l2 = Math.hypot(nx, ny, nz) || 1; const k = (j * W + i) * 3; nor[k] = nx / l2; nor[k + 1] = ny / l2; nor[k + 2] = nz / l2;
  }
  g.attributes.normal.needsUpdate = true; const col = new Float32Array(n * 3), info = new Float32Array(n * 2); const t = new THREE.Color(); const t2 = new THREE.Color();
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const id = j * W + i, x = xs[i], z = zs[j], h = alt[id]; const ny = nor[id * 3 + 1]; const s = 1 - ny;
    const im = Math.max(i - 1, 0), ip = Math.min(i + 1, W - 1), jm = Math.max(j - 1, 0), jp = Math.min(j + 1, H - 1);
    const avg = (alt[j * W + im] + alt[j * W + ip] + alt[jm * W + i] + alt[jp * W + i]) / 4; const sp = 0.5 * ((xs[ip] - xs[im]) / 2 + (zs[jp] - zs[jm]) / 2);
    const cv = clamp((avg - h) / sp, -0.5, 0.8);
    const nr = fbm2(x * 0.02, z * 0.02, 3) * 0.5 + 0.5;
    t.copy(C_.arena).lerp(C_.arena2, clamp(nr * 1.3)); { const bl = sn(x * 0.0065 + 9, z * 0.0065 - 4), b2 = sn(x * 0.0021 - 3, z * 0.0021 + 7); t.r *= 1 + 0.07 * bl + 0.04 * b2; t.g *= 1 + 0.02 * bl - 0.03 * b2; t.b *= 1 - 0.09 * bl + 0.05 * b2; }
    t.lerp(C_.tierra, sm(0.05, 0.2, s) * 0.8);
    t2.copy(C_.roca).lerp(C_.rocaOsc, clamp(0.5 + 0.5 * sn(x * 0.07, z * 0.07 + h * 0.05)) * 0.85);
    const rk = sm(0.1, 0.32, s); t.lerp(t2, rk);
    if (h > 8) t.lerp(C_.tierra, clamp((h - 8) / 55) * 0.55);
    if (h > 85) t.lerp(C_.cima, clamp((h - 85) / 50) * 0.8);
    const band = Math.sin(h * 0.27 + sn(x * 0.03, z * 0.03) * 3.4 + 0.8 * sn(x * 0.15, h * 0.2));
    if (band > 0.3) t.lerp(C_.oxido, 0.3 * (band - 0.3) / 0.7 * (0.4 + rk) * (0.35 + 0.65 * clamp(0.5 + 1.2 * sn(x * 0.011 + 5, z * 0.011)))); else if (band < -0.55) t.multiplyScalar(0.88);
    // zona mineralizada del cerro: óxidos y malaquita visibles a distancia
    const mz = sm(70, 20, z) * sm(100, 55, Math.abs(x)) * sm(38, 54, h) * (1 - sm(115, 150, h));
    const na = sn(x * 0.028 + 3, z * 0.028), nb = sn(x * 0.036 - 4, z * 0.036 + 2);
    if (mz > 0) { t.lerp(C_.oxido, sm(0.1, 0.8, na) * 0.34 * mz); t.lerp(C_.verde, sm(0.55, 0.85, nb) * 0.14 * mz * (0.3 + rk)); }
    const aoF = 1 - clamp(cv * 0.7, -0.1, 0.28) + (0.97 + 0.06 * sn(x * 0.31, z * 0.31)) - 1; t.multiplyScalar(aoF);
    col[id * 3] = t.r; col[id * 3 + 1] = t.g; col[id * 3 + 2] = t.b;
    // compactado (bancos, patios, planta) y mineralización
    const dB = Math.hypot(Math.max(Math.abs(x - BANCO.x) - BANCO.hx, 0), Math.max(Math.abs(z - BANCO.z) - BANCO.hz, 0));
    const dT = Math.hypot(Math.max(Math.abs(x + 10) - 48, 0), Math.max(Math.abs(z - 340) - 52, 0));
    const dP = Math.hypot(Math.max(Math.abs(x - 120) - 190, 0), Math.max(Math.abs(z - 700) - 110, 0));
    info[id * 2] = Math.max(1 - sm(0, 9, dB), 1 - sm(0, 14, dT), (1 - sm(0, 22, dP)) * 0.85);
    info[id * 2 + 1] = mz * (0.45 + 0.55 * clamp(0.5 + na));
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(info, 2));
  const m = new THREE.Mesh(g, matTerreno({ info: true }));
  m.receiveShadow = true; m.userData.altura = altura; m.frustumCulled = false;
  return m;
}

// ---------- caminos: cintas siguiendo la curva con perfil (calzada, cuneta, berma) ----------
export function cinta(curva, ancho, y, color, { desde = 0, hasta = 1, lado = 0, paso = 2.4 } = {}) {
  const L = curva.getLength() * (hasta - desde);
  const n = Math.max(2, Math.ceil(L / paso));
  const pos = new Float32Array((n + 1) * 6), idx = [];
  const up = V(0, 1, 0), tg = V(), sd = V();
  for (let i = 0; i <= n; i++) {
    const u = desde + (hasta - desde) * (i / n);
    const p = curva.getPointAt(u); curva.getTangentAt(u, tg); tg.y = 0; tg.normalize();
    sd.crossVectors(up, tg).normalize();
    const cx = p.x + sd.x * lado, cz = p.z + sd.z * lado;
    pos.set([cx + sd.x * ancho / 2, p.y + y, cz + sd.z * ancho / 2, cx - sd.x * ancho / 2, p.y + y, cz - sd.z * ancho / 2], i * 6);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const mt = new THREE.MeshStandardMaterial({ color, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const m = new THREE.Mesh(g, mt); m.receiveShadow = true; return m;
}
const OFF_A = [0, 1.8, 3.6, 3.95, 4.35, 4.85, 5.45, 6.2, 7.0];
const DY_BAJA = [0.06, 0.05, 0.025, 0.2, 0.74, 0.6, 0.1, -0.45, -0.95];  // lado de abajo: berma de grava
const DY_SUBE = [0.06, 0.05, 0.025, -0.05, -0.3, -0.2, -0.12, -0.55, -0.95]; // lado de arriba: cuneta
const OFF_B = [0, 1.8, 3.6, 4.05, 4.6];
const DY_ASF = [0.05, 0.04, 0.025, -0.02, -0.34];
// sección del asfalto muestreada con los 9 puntos del camino de tierra: la tierra termina igualada a la pista, sin escalón
const OFF_U = [0, 1.8, 3.6, 3.7, 3.8, 3.9, 4.05, 4.3, 4.6], DY_U = [0.05, 0.04, 0.025, 0.01, -0.005, -0.01, -0.02, -0.17, -0.34];
function calzada(c, { desde = 0, hasta = 1, paso = 1.8, ruta = 'tierra', mat, union = 0 }) {
  const larg = c.getLength(); const n = Math.max(2, Math.ceil(larg * (hasta - desde) / paso));
  const A = ruta === 'tierra' ? OFF_A : OFF_B; const nA = A.length; const per = 2 * (nA - 1) + 1; const oMax = A[nA - 1]; const per_m = 9.2;
  const up = V(0, 1, 0), tg = V(), sd = V();
  const raw = new Float32Array(n + 1), cen = [], sdv = [];
  for (let i = 0; i <= n; i++) {
    const u = desde + (hasta - desde) * (i / n); const p = c.getPointAt(u); c.getTangentAt(u, tg); tg.y = 0; tg.normalize(); sd.crossVectors(up, tg).normalize();
    cen.push(p.clone()); sdv.push(sd.clone());
    raw[i] = ruta === 'tierra' ? natural(p.x + sd.x * 15, p.z + sd.z * 15) - natural(p.x - sd.x * 15, p.z - sd.z * 15) : 0;
  }
  const w = new Float32Array(n + 1);
  for (let i = 0; i <= n; i++) { let s = 0, k = 0; for (let j = Math.max(0, i - 7); j <= Math.min(n, i + 7); j++) { s += raw[j]; k++; } w[i] = (clamp(s / k / 4, -1, 1) + 1) / 2; }
  const pos = new Float32Array((n + 1) * per * 3), uv = new Float32Array((n + 1) * per * 2); const idx = [];
  const col = ruta === 'asfalto' ? new Float32Array((n + 1) * per * 3).fill(1) : null; // arena en el borde: el canto no se ve como una losa
  const bermas = [];
  for (let i = 0; i <= n; i++) {
    const p = cen[i], s = sdv[i]; const wp = w[i]; const u0 = desde + (hasta - desde) * (i / n); const arc = larg * u0;
    for (let k = 0; k < per; k++) {
      const m = k - (nA - 1); const a = Math.abs(m); let o = Math.sign(m) * A[a]; const wl = m >= 0 ? wp : 1 - wp;
      let dy; if (ruta === 'tierra') dy = lerp(DY_BAJA[a], DY_SUBE[a], wl); else dy = DY_ASF[a];
      if (union) { const t = sm(larg * hasta - union, larg * hasta - 1, arc); o = lerp(o, Math.sign(m) * OFF_U[a], t); dy = lerp(dy, DY_U[a], t); }
      const id = (i * per + k); pos[id * 3] = p.x + s.x * o; pos[id * 3 + 1] = p.y + dy; pos[id * 3 + 2] = p.z + s.z * o;
      uv[id * 2] = (o + oMax) / (2 * oMax); uv[id * 2 + 1] = arc / per_m;
      if (col && a > 2) col.set(a === 4 ? [3.4, 2.7, 1.9] : [1.5, 1.3, 1.05], id * 3);
    }
    if (i < n) for (let k = 0; k < per - 1; k++) { const a = i * per + k, b = a + 1, cc = a + per, d = cc + 1; idx.push(a, cc, b, b, cc, d); }
    if (ruta === 'tierra' && i % 3 === 0 && !(union && arc > larg * hasta - union)) bermas.push({ x: p.x + s.x * 4.3 * (wp < 0.5 ? 1 : -1), y: p.y + 0.74, z: p.z + s.z * 4.3 * (wp < 0.5 ? 1 : -1), baja: Math.min(wp, 1 - wp) });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1)); g.computeVertexNormals();
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.frustumCulled = false; return { mesh: m, bermas };
}

export function crearCaminos() {
  const g = new THREE.Group();
  const mTierra = matCalzada('camino', 1.0), mAsf = matCalzada('asfalto', 1.0);
  mTierra.bumpScale = 1.2; mAsf.bumpScale = 0.6; mAsf.vertexColors = true;
  const tr = calzada(CA, { hasta: 0.93, ruta: 'tierra', mat: mTierra, union: 22 }); g.add(tr.mesh);
  g.add(calzada(CA, { desde: 0.93, ruta: 'asfalto', mat: mAsf }).mesh);
  g.add(calzada(CA2, { ruta: 'asfalto', mat: mAsf }).mesh);
  g.add(calzada(CB, { ruta: 'asfalto', mat: mAsf, paso: 2.4 }).mesh);
  g.add(calzada(CD, { ruta: 'asfalto', mat: mAsf, paso: 2.4 }).mesh);
  g.add(calzada(curva([[-38, 0.12, 286], [-38, 0.12, 292], [-38, 0.12, 298]]), { ruta: 'asfalto', mat: mAsf, paso: 2.4 }).mesh); // playa de carga: las ruedas traseras del encapsulado quedan antes del inicio de CB
  // piedras de la berma del camino de mina y delineadores de la carretera
  const mr = matTerreno({ roca: true, vertexColors: false });
  const rr = rng(404); const dm = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
  const lista = tr.bermas.filter((b) => b.baja > 0.25 && rr() < 0.55);
  const variantes = [geoRoca(3, 1), geoRoca(8, 1)]; const ims = variantes.map((geo) => new THREE.InstancedMesh(geo, mr, lista.length));
  const cnt = [0, 0];
  lista.forEach((b) => { const v = rr() < 0.5 ? 0 : 1; const s = lerp(0.3, 0.75, Math.pow(rr(), 1.6)); eu.set(0, rr() * 6.28, 0); q.setFromEuler(eu); dm.compose(V(b.x + (rr() - 0.5) * 0.5, b.y - s * 0.1, b.z + (rr() - 0.5) * 0.5), q, V(s * 1.2, s * 0.9, s)); ims[v].setMatrixAt(cnt[v]++, dm); });
  ims.forEach((im, i) => { im.userData.roca = ['peq', i]; im.count = cnt[i]; im.castShadow = !MOVIL; im.receiveShadow = true; im.frustumCulled = false; const col = new THREE.Color(); for (let k = 0; k < cnt[i]; k++) im.setColorAt(k, col.setHSL(0.07 + rr() * 0.02, 0.18, 0.42 + rr() * 0.14)); g.add(im); });
  const pg = new THREE.CylinderGeometry(0.07, 0.08, 1.1, 8); pg.translate(0, 0.55, 0);
  const pm = new THREE.MeshStandardMaterial({ color: '#efece4', roughness: 0.7 });
  const dl = []; [CB, CD].forEach((c) => { const L = c.getLength(); for (let s = 20; s < L - 10; s += 36) { const p = c.getPointAt(s / L), t = c.getTangentAt(s / L), lado = (dl.length & 1) ? 1 : -1; if (!enManiobra(p.x + t.z * 4.95 * lado, p.z - t.x * 4.95 * lado)) dl.push([c, s / L, lado]); } });
  const imp = new THREE.InstancedMesh(pg, pm, dl.length); const tg = V();
  dl.forEach(([c, u, lado], i) => { const p = c.getPointAt(u); c.getTangentAt(u, tg); const nx = tg.z, nz = -tg.x; dm.compose(V(p.x + nx * 4.95 * lado, p.y, p.z + nz * 4.95 * lado), q.identity(), V(1, 1, 1)); imp.setMatrixAt(i, dm); });
  imp.castShadow = !MOVIL; imp.frustumCulled = false; g.add(imp);
  return g;
}


// ---------- rampa del punto de trasbordo: terraplén de grava con talud suave y calzada, más sombras de contacto ----------
let _texSombra = null;
function texSombra() {
  if (_texSombra) return _texSombra;
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, 'rgba(10,8,6,' + (0.62 * Math.exp(-Math.pow(i / 10, 2) * 4.2)).toFixed(3) + ')');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; _texSombra = t; return t;
}
export function sombraContacto(w, d, x, y, z, rotY = 0, op = 1) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: texSombra(), transparent: true, depthWrite: false, opacity: op, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  m.rotation.x = -Math.PI / 2; m.rotation.z = rotY; m.position.set(x, y, z); m.renderOrder = 2; return m;
}
export function crearRampa() {
  const g = new THREE.Group(); const c = CR; const L = c.getLength(); const n = Math.ceil(L / 1.2);
  const up = V(0, 1, 0), tg = V(), sd = V(); const HW = 3.8;
  const top = [], uvt = [], sl = [], idxT = [], idxS = []; const colS = [];
  const tierra = new THREE.Color('#a39a8a'), t2 = new THREE.Color('#8f8574');
  for (let i = 0; i <= n; i++) {
    const u = i / n; const p = c.getPointAt(u); c.getTangentAt(u, tg); tg.y = 0; tg.normalize(); sd.crossVectors(up, tg).normalize();
    const y = p.y; const tal = 0.4 + y * 1.15;
    const o = [-(HW + tal), -HW, -HW + 0.25, 0, HW - 0.25, HW, HW + tal];
    const dy = [-y - 0.08, 0.0, 0.04, 0.07, 0.04, 0.0, -y - 0.08];
    o.forEach((oo, k) => { top.push(p.x + sd.x * oo, p.y + dy[k], p.z + sd.z * oo); uvt.push(0.5 + oo / 9.2, c.getLength() * u / 9.2); });
  }
  const per = 7;
  // calzada (centro) y taludes (laterales) comparten los vértices del anillo; se separan por índices y material
  const pos = new Float32Array(top);
  for (let i = 0; i < n; i++) for (let k = 0; k < per - 1; k++) { const a = i * per + k, b = a + 1, cc = a + per, d = cc + 1; if (k >= 1 && k <= 4) idxT.push(a, cc, b, b, cc, d); else idxS.push(a, cc, b, b, cc, d); }
  const uv = new Float32Array(uvt);
  const gt = new THREE.BufferGeometry(); gt.setAttribute('position', new THREE.BufferAttribute(pos, 3)); gt.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); gt.setIndex(idxT); gt.computeVertexNormals();
  const mt = matCalzada('asfalto', 1.0); mt.bumpScale = 0.5; const mesh = new THREE.Mesh(gt, mt); mesh.receiveShadow = true; mesh.frustumCulled = false; g.add(mesh);
  const gs = new THREE.BufferGeometry(); gs.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3)); const cs = new Float32Array((n + 1) * per * 3);
  for (let i = 0; i <= n; i++) for (let k = 0; k < per; k++) { const t = tierra.clone().lerp(t2, 0.5 + 0.5 * sn(i * 0.21, k * 3.1)); cs[(i * per + k) * 3] = t.r; cs[(i * per + k) * 3 + 1] = t.g; cs[(i * per + k) * 3 + 2] = t.b; }
  gs.setAttribute('color', new THREE.BufferAttribute(cs, 3)); gs.setIndex(idxS); gs.computeVertexNormals();
  const ms = new THREE.Mesh(gs, matTerreno({ vertexColors: true })); ms.receiveShadow = true; ms.frustumCulled = false; g.add(ms);
  return g;
}

// ---------- entorno: rocas, vegetación, postes, cordillera ----------
// cresta clara y surco oscuro en cada costilla
function costillas(g, n) { const p = g.attributes.position, c = g.attributes.color; for (let i = 0; i < p.count; i++) { const k = 0.9 + 0.3 * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * n); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); } return g; }
function cactusGeo() {
  const partes = []; const verde = '#6f8a56'; const seg = matchMedia('(pointer: coarse)').matches ? 12 : 24;
  const tronco = []; const perfil = [[0.02, 0], [0.42, 0.04], [0.56, 0.3], [0.56, 1.6], [0.5, 2.4], [0.32, 2.85], [0.0, 3.0]];
  const pos = [], idx = []; perfil.forEach(([r, y], k) => { for (let s = 0; s < seg; s++) { const a = (s / seg) * 6.2832; const rr = r * (1 + 0.09 * Math.cos(a * (seg > 12 ? 8 : 6))); pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr); } });
  for (let k = 0; k < perfil.length - 1; k++) for (let s = 0; s < seg; s++) { const s1 = (s + 1) % seg; const a = k * seg + s, b = k * seg + s1, c = (k + 1) * seg + s, d = (k + 1) * seg + s1; idx.push(a, b, c, b, d, c); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); partes.push(costillas(pintar(g, verde), seg > 12 ? 8 : 6));
  const brazo = (y0, dir, alto) => {
    const pts = [[0.45, y0], [0.95, y0 + 0.05], [1.2, y0 + 0.5], [1.22, y0 + alto]]; const pp = [], ii = []; const sg = 8;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[Math.max(k - 1, 0)], b = pts[Math.min(k + 1, pts.length - 1)]; let tx = (b[0] - a[0]) * dir, ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
      const e1x = -ty, e1y = tx; const r = k === pts.length - 1 ? 0.05 : 0.26;
      for (let s = 0; s < sg; s++) { const an = (s / sg) * 6.2832; const c = Math.cos(an) * r, sdn = Math.sin(an) * r; pp.push(pts[k][0] * dir + e1x * c, pts[k][1] + e1y * c, sdn); }
    }
    for (let k = 0; k < pts.length - 1; k++) for (let s = 0; s < sg; s++) { const s1 = (s + 1) % sg; const a = k * sg + s, b = k * sg + s1, c = (k + 1) * sg + s, d = (k + 1) * sg + s1; ii.push(a, b, c, b, d, c); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); gg.setIndex(ii); gg.computeVertexNormals(); return pintar(gg, verde);
  };
  partes.push(brazo(1.2, 1, 1.15)); partes.push(brazo(1.7, -1, 0.85));
  return unir(partes);
}
function cactusBarrilGeo() {
  const sg = 16, N = 7; const pos = [], idx = []; const rr = rng(21);
  for (let k = 0; k <= N; k++) { const t = k / N, a0 = t * Math.PI * 0.5, rad = k === N ? 0 : Math.cos(a0 * 0.98) * 0.5 + (k === 0 ? 0.04 : 0), y = Math.sin(a0) * 0.85;
    for (let s = 0; s < sg; s++) { const an = (s / sg) * 6.2832; const rib = 1 + 0.14 * Math.cos(an * 8); pos.push(Math.cos(an) * rad * rib, y, Math.sin(an) * rad * rib); } }
  for (let k = 0; k < N; k++) for (let s = 0; s < sg; s++) { const s1 = (s + 1) % sg; const a = k * sg + s, b = k * sg + s1, c = (k + 1) * sg + s, d = (k + 1) * sg + s1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); void rr; return costillas(pintar(g, '#8aa05e'), 8);
}
function matorralGeo(seed) {
  const g = soldar(new THREE.IcosahedronGeometry(1, 1)); const p = g.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const r = 1 + 0.35 * sn(v.x * 2 + seed, v.y * 2 + v.z * 1.4) + 0.15 * sn(v.x * 5 + seed, v.z * 5); p.setXYZ(i, v.x * r, Math.max(v.y * r * 0.7, -0.15), v.z * r); }
  g.computeVertexNormals(); return g;
}
function matasGeo() {
  const pos = [], idx = []; const r = rng(77);
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * 6.2832 + r() * 0.5, h = 0.6 + r() * 0.5, lean = 0.25 + r() * 0.35, w = 0.15; const dx = Math.cos(a), dz = Math.sin(a); const px = -dz, pz = dx; const k0 = pos.length / 3;
    for (let s = 0; s <= 2; s++) { const t = s / 2; const ox = dx * (0.12 + lean * t * t * h) , oz = dz * (0.12 + lean * t * t * h), oy = h * t; const ww = w * (1 - t * 0.9); pos.push(ox - px * ww, oy, oz - pz * ww, ox + px * ww, oy, oz + pz * ww); }
    for (let s = 0; s < 2; s++) { const a0 = k0 + s * 2; idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
function palmeraGeo() {
  const partes = []; const sg = 7; const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push([Math.sin(t * 1.4) * 0.5, t * 7.2, Math.sin(t * 2.2) * 0.2, 0.3 - 0.1 * t]); }
  const pos = [], idx = [];
  pts.forEach((p) => { for (let s = 0; s < sg; s++) { const a = (s / sg) * 6.2832; pos.push(p[0] + Math.cos(a) * p[3], p[1], p[2] + Math.sin(a) * p[3]); } });
  for (let k = 0; k < pts.length - 1; k++) for (let s = 0; s < sg; s++) { const s1 = (s + 1) % sg; const a = k * sg + s, b = k * sg + s1, c = (k + 1) * sg + s, d = (k + 1) * sg + s1; idx.push(a, b, c, b, d, c); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); partes.push(pintar(g, '#6b5638'));
  const top = pts[pts.length - 1];
  for (let f = 0; f < 10; f++) {
    const a = (f / 10) * 6.2832; const dx = Math.cos(a), dz = Math.sin(a); const px = -dz, pz = dx; const pp = [], ii = []; const ns = 6; const L = 3.4 + (f % 3) * 0.4;
    for (let s = 0; s <= ns; s++) { const t = s / ns; const out = L * t, drop = -2.4 * t * t + 0.6 * t; const ww = 0.5 * Math.sin(Math.min(1, t * 1.2) * 3.14) * (1 - t * 0.5) + 0.03; const cx = top[0] + dx * out, cy = top[1] + drop, cz = top[2] + dz * out; pp.push(cx - px * ww, cy - 0.12 * ww, cz - pz * ww, cx + px * ww, cy - 0.12 * ww, cz + pz * ww); }
    for (let s = 0; s < ns; s++) { const a0 = s * 2; ii.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2, a0, a0 + 2, a0 + 1, a0 + 1, a0 + 2, a0 + 3); }
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); gg.setIndex(ii); gg.computeVertexNormals(); partes.push(pintar(gg, f & 1 ? '#5f7d3f' : '#6e8a45'));
  }
  return unir(partes);
}
const VEGC = new THREE.Color('#5f6238');
// plantas de tarjeta y matas: se desvanecen (tramado) cerca de la cámara para que nunca tapen la escena
export const desvanecerCerca = (m) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'void main() {\n  if (smoothstep(5.0, 12.0, length(vViewPosition)) < fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453)) discard;'); }; m.customProgramCacheKey = () => 'vegcerca'; return m; };
function macizoGeo(seed, anillos = 9, sectores = 24) {
  const pos = [], col = [], idx = []; const c0 = new THREE.Color('#7a6e63'), c1 = new THREE.Color('#9d9084'), c2 = new THREE.Color('#b0a090'), t = new THREE.Color();
  for (let a = 0; a <= anillos; a++) {
    const tt = a / anillos;
    for (let s = 0; s < sectores; s++) {
      const th = (s / sectores) * 6.2832; const cx = Math.cos(th), sz = Math.sin(th);
      const rid = 1 - Math.abs(sn(cx * 1.6 + seed, sz * 1.6 + tt * 2));
      let rad = (1 - tt) * (1 + 0.25 * sn(cx * 1.4 + seed, sz * 1.4 + 3) + 0.08 * sn(cx * 5 + seed, sz * 5) + 0.07 * sn(cx * 9.7 + seed, sz * 9.7 + tt * 3) + 0.04 * sn(cx * 17 + seed * 2, sz * 17 - tt * 5));
      let y = Math.pow(tt, 0.72) * (0.85 + 0.3 * rid) + 0.12 * sn(cx * 3 + seed + tt * 6, sz * 3) * tt + 0.05 * sn(cx * 8 + seed, sz * 8 + tt * 5) * tt;
      if (a === anillos) { rad = 0; y = 1.02 + 0.08 * rid; }
      pos.push(cx * rad, y, sz * rad);
      t.copy(c0).lerp(c1, sm(0, 0.6, tt)).lerp(c2, sm(0.6, 1, tt)); const bnd = Math.sin(y * 28 + sn(cx * 2, sz * 2) * 2); t.multiplyScalar((0.94 + 0.06 * bnd) * (0.9 + 0.1 * sn(cx * 11 + seed, sz * 11 + tt * 4)));
      { const sid = Math.floor(y * 16 + sn(cx * 1.5 + seed, sz * 1.5) * 1.6), hs = Math.abs(Math.sin(sid * 12.9898 + seed) * 43758.5453) % 1; // estratos alternos ocre/grises y cárcavas de erosión
        if (hs > 0.62) { t.r *= 1.1; t.b *= 0.86; } else if (hs < 0.26) { t.r *= 0.9; t.g *= 0.95; t.b *= 1.06; }
        t.multiplyScalar(1 - 0.16 * Math.max(0, sn(cx * 24 + seed, tt * 1.2 + sz * 3)) * sm(0.1, 0.5, tt)); }
      { const vg = Math.max(0, Math.min(1, 0.52 + 1.5 * sn(cx * 13 + seed, sz * 13 + tt * 8))) * (1 - sm(0.5, 0.95, tt)) * (0.55 + 0.45 * sn(cx * 3 + seed, sz * 3 + 5)); t.lerp(VEGC, 0.62 * vg); } col.push(t.r, t.g, t.b);
    }
  }
  for (let a = 0; a < anillos; a++) for (let s = 0; s < sectores; s++) { const s1 = (s + 1) % sectores; const i0 = a * sectores + s, i1 = a * sectores + s1, i2 = (a + 1) * sectores + s, i3 = (a + 1) * sectores + s1; idx.push(i0, i2, i1, i1, i2, i3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export function crearEntorno(movil) {
  const g = new THREE.Group(); const r = rng(5);
  const dm = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), col = new THREE.Color();
  const mRoca = matTerreno({ roca: true, vertexColors: false }), mMin = matMineral();
  const sombra = !movil;
  // corredor libre (celdas de 1 m) por donde pasa o se estaciona un vehículo: sin plantas ni piedras
  const via = new Set(); const libra = (p) => { for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) if (i * i + j * j <= 30) via.add((Math.round(p.x) + i) * 4096 + Math.round(p.z) + j); };
  for (const c of [CA, CA2, CB, CD, CL, CR]) c.getSpacedPoints(Math.ceil(c.getLength())).forEach(libra);
  for (const c of [CL, CB]) { const a = c.getPointAt(0), t = c.getTangentAt(0); for (let s = 1; s <= 24; s++) libra({ x: a.x - t.x * s, z: a.z - t.z * s }); } // colas detrás del inicio
  const lejosCamino = (x, z, dmin) => distCamino(x, z).d > dmin && !via.has(Math.round(x) * 4096 + Math.round(z));
  const inclina = (x, z) => { const e = 1.6; return Math.hypot(altura(x + e, z) - altura(x - e, z), altura(x, z + e) - altura(x, z - e)) / (2 * e); }; // pendiente del terreno
  // piedras instanciadas: tres tamaños (detalle alto en las grandes) y una parte mineralizada
  const clases = [{ n: movil ? 70 : 140, det: 1, s0: 0.3, s1: 0.8, p: 1.4 }, { n: movil ? 30 : 60, det: 2, s0: 0.8, s1: 1.8, p: 1.8 }, { n: movil ? 8 : 16, det: 3, s0: 1.8, s1: 3.6, p: 1.4 }];
  const LODR = [];
  clases.forEach((cl, ci) => {
    const geos = [geoRoca(11 + ci * 5, cl.det), geoRoca(23 + ci * 5, cl.det)];
    const NP = ci === 0 ? (movil ? 110 : 380) : 0; const ims = geos.map((ge) => new THREE.InstancedMesh(ge, mRoca, cl.n + NP)); const cnt = [0, 0]; const lista = [[], []];
    let k = 0, guard = 0;
    while (k < cl.n && guard++ < cl.n * 40) {
      const z = lerp(-20, 980, r()), x = lerp(-300, 520, r());
      if (z < 300 && Math.abs(x) < 20 + (300 - z) * 0.3 && r() < 0.75) continue;
      if (!lejosCamino(x, z, 5.5)) continue;
      if (inclina(x, z) > 0.42) continue;
      if (z > 580 && z < 820 && x > -70 && x < 310 && r() < 0.8) continue;
      const base = altura(x, z); const s = lerp(cl.s0, cl.s1, Math.pow(r(), cl.p)); if (s > 0.8 && distCamino(x, z).d < 5 + s * 1.7) continue; const v = (r() * 2) | 0;
      eu.set((r() - 0.5) * 0.5, r() * 6.28, (r() - 0.5) * 0.5); q.setFromEuler(eu);
      dm.compose(V(x, base + s * 0.12, z), q, V(s * lerp(0.9, 1.5, r()), s * lerp(0.6, 0.9, r()), s)); ims[v].setMatrixAt(cnt[v]++, dm); lista[v].push(dm.clone()); k++;
    }
    // guijarros pequeños junto a caminos y mina: mismas mallas de la clase 0 (cero llamadas extra), solo en terreno llano
    for (let i = 0, kp = 0, curvas = [CA, CB, CD, CA2]; i < NP * 6 && kp < NP; i++) {
      const cu = curvas[(r() * 4) | 0]; const u = r(); const pp = cu.getPointAt(u), tg = cu.getTangentAt(u); const o = (r() < 0.5 ? -1 : 1) * lerp(4.8, 26, Math.pow(r(), 1.6));
      let x = pp.x - tg.z * o, z = pp.z + tg.x * o; if (i % 5 < 2) { x = lerp(-100, 170, r()); z = lerp(110, 335, r()); } // 40 %: explanada de la planta y la mina
      if (!lejosCamino(x, z, 4.4) || inclina(x, z) > 0.3) continue;
      const sc = lerp(0.05, 0.2, Math.pow(r(), 2)), v = (r() * 2) | 0; eu.set((r() - 0.5) * 0.8, r() * 6.28, (r() - 0.5) * 0.8); q.setFromEuler(eu);
      dm.compose(V(x, altura(x, z) + sc * 0.1, z), q, V(sc * lerp(0.9, 1.6, r()), sc * lerp(0.6, 1, r()), sc)); ims[v].setMatrixAt(cnt[v]++, dm); kp++;
    }
    ims.forEach((im, i) => {
      im.count = cnt[i]; im.castShadow = sombra && ci > 0; im.receiveShadow = true; im.frustumCulled = false;
      const cols = []; for (let t = 0; t < cnt[i]; t++) { col.setHSL(0.07 + r() * 0.03, 0.14 + r() * 0.12, 0.38 + r() * 0.2); im.setColorAt(t, col); cols.push(col.clone()); }
      im.userData.roca = [['peq', 'med', 'alta'][ci], i]; g.add(im);
      if (cl.det >= 2 && cnt[i] > 0) { // LOD: cerca = detalle alto, lejos = icosaedro simple (se reparte cada 0.4 s)
        const lo = new THREE.InstancedMesh(geoRoca([11, 23][i] + ci * 5, 1), mRoca, cnt[i]); lo.castShadow = false; lo.receiveShadow = true; lo.frustumCulled = false; lo.count = 0; lo.userData.roca = ['baja', i];
        const c0 = new THREE.Color(0.5, 0.5, 0.5); for (let t = 0; t < cnt[i]; t++) lo.setColorAt(t, c0); g.add(lo);
        LODR.push({ hi: im, lo, mats: lista[i], cols, d2: (cl.det >= 3 ? 150 : 85) ** 2 });
      }
    });
  });
  if (LODR.length) { // conductor del LOD: malla degenerada cuyo onBeforeRender reparte las instancias según la cámara
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute([0, -9999, 0, 0, -9999, 0, 0, -9999, 0], 3));
    const drv = new THREE.Mesh(dg, new THREE.MeshBasicMaterial({ visible: true })); drv.frustumCulled = false; let ult = 0;
    drv.onBeforeRender = (rend, sc, cam) => {
      const now = performance.now(); if (now - ult < 400) return; ult = now; const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
      for (const L of LODR) {
        let a = 0, b = 0; const n = L.mats.length;
        for (let t = 0; t < n; t++) { const e = L.mats[t].elements; const dx = e[12] - cx, dy = e[13] - cy, dz = e[14] - cz;
          if (dx * dx + dy * dy + dz * dz < L.d2) { L.hi.setMatrixAt(a, L.mats[t]); L.hi.setColorAt(a++, L.cols[t]); } else { L.lo.setMatrixAt(b, L.mats[t]); L.lo.setColorAt(b++, L.cols[t]); } }
        L.hi.count = a; L.lo.count = b; L.hi.instanceMatrix.needsUpdate = true; L.lo.instanceMatrix.needsUpdate = true; if (L.hi.instanceColor) L.hi.instanceColor.needsUpdate = true; if (L.lo.instanceColor) L.lo.instanceColor.needsUpdate = true;
      }
    };
    g.add(drv);
  }
  // rocas mineralizadas visibles: pared de la mina y márgenes del banco
  const nMin = movil ? 18 : 36; const gm = [geoRoca(51, 3), geoRoca(52, 3), geoRoca(53, 3)]; const imm = gm.map((ge) => new THREE.InstancedMesh(ge, mMin, nMin)); const cm = [0, 0, 0];
  for (let i = 0; i < nMin; i++) {
    let x, z; let ok = false; for (let t = 0; t < 14 && !ok; t++) { const zona = r();
      if (zona < 0.5) { x = lerp(-44, 46, r()); z = lerp(-27, -23, r()); } else if (zona < 0.8) { x = (r() < 0.5 ? -1 : 1) * lerp(25, 38, r()); z = lerp(-16, 24, r()); } else { x = lerp(-60, 60, r()); z = lerp(26, 36, r()); }
      ok = inclina(x, z) < 0.5 && distCamino(x, z).d > 6.5; } if (!ok) continue; // nada de rocas sobre la pared: solo en terreno apoyable
    const base = altura(x, z); const s = lerp(0.6, 1.9, Math.pow(r(), 1.5)); const v = i % 3; const hund = Math.min(inclina(x, z), 1.2); // en pendiente se entierran, no flotan sobre la pared
    eu.set((r() - 0.5) * 0.6, r() * 6.28, (r() - 0.5) * 0.6); q.setFromEuler(eu);
    dm.compose(V(x, base + s * (0.08 - 0.3 * hund), z), q, V(s * lerp(0.9, 1.4, r()), s * lerp(0.65, 0.95, r()), s)); imm[v].setMatrixAt(cm[v]++, dm);
  }
  imm.forEach((im, i) => { im.userData.roca = ['med', i]; im.count = cm[i]; im.castShadow = sombra; im.receiveShadow = true; im.frustumCulled = false; for (let t = 0; t < cm[i]; t++) im.setColorAt(t, col.setHSL(r() * 0.05, 0.05, 0.62 + r() * 0.14)); g.add(im); });
  // postes eléctricos y cables con catenaria (se omiten los últimos que invaden la llegada a la planta)
  const pmat = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 0.92 }); pmat.userData.det = { escala: 1.3, fuerza: 0.45, relieve: 0.05 };
  const us = []; for (let s = 0.18; s < 0.7; s += 0.04) us.push(s);
  const pts = us.map((u) => { const p = CB.getPointAt(u), tg = CB.getTangentAt(u); const nx = tg.z, nz = -tg.x; return { x: p.x + nx * 10, z: p.z + nz * 10, nx, nz, yaw: Math.atan2(tg.x, tg.z) }; });
  const pg = new THREE.CylinderGeometry(0.15, 0.22, 10, 8); pg.translate(0, 5, 0); const ag = new THREE.BoxGeometry(0.16, 0.2, 3.6);
  const ig = new THREE.CylinderGeometry(0.06, 0.09, 0.3, 6);
  const pI = new THREE.InstancedMesh(pg, pmat, pts.length), aI = new THREE.InstancedMesh(ag, pmat, pts.length), iI = new THREE.InstancedMesh(ig, new THREE.MeshStandardMaterial({ color: '#8d9aa2', roughness: 0.4, metalness: 0.2 }), pts.length * 3);
  const lp = [];
  pts.forEach((p, i) => {
    const y0 = altura(p.x, p.z); q.setFromAxisAngle(V(0, 1, 0), 0); dm.compose(V(p.x, y0, p.z), q, V(1, 1, 1)); pI.setMatrixAt(i, dm);
    q.setFromAxisAngle(V(0, 1, 0), Math.atan2(p.nx, p.nz)); dm.compose(V(p.x, y0 + 9.6, p.z), q, V(1, 1, 1)); aI.setMatrixAt(i, dm);
    [-1.5, 0, 1.5].forEach((o, k) => { q.identity(); dm.compose(V(p.x + p.nx * o, y0 + 9.78, p.z + p.nz * o), q, V(1, 1, 1)); iI.setMatrixAt(i * 3 + k, dm); }); p.y = y0 + 9.7;
  });
  [pI, aI, iI].forEach((im) => { im.castShadow = sombra; im.frustumCulled = false; g.add(im); });
  const wp = [], wi = []; const tw = 0.035; let nv = 0;
  for (let i = 0; i < pts.length - 1; i++) for (const o of [-1.5, 0, 1.5]) {
    const a = pts[i], b = pts[i + 1]; const ax = a.x + a.nx * o, az = a.z + a.nz * o, bx = b.x + b.nx * o, bz = b.z + b.nz * o; const L = Math.hypot(bx - ax, bz - az); const ns = 8;
    const hx = -(bz - az) / L, hz = (bx - ax) / L;
    for (let s = 0; s <= ns; s++) { const t = s / ns; const y = lerp(a.y, b.y, t) - 1.1 * Math.sin(t * Math.PI) + 0.1; const cx = lerp(ax, bx, t), cz = lerp(az, bz, t); wp.push(cx + hx * tw, y + tw, cz + hz * tw, cx - hx * tw, y + tw, cz - hz * tw, cx, y - tw, cz); }
    for (let s = 0; s < ns; s++) { const b0 = nv + s * 3, b1 = nv + (s + 1) * 3; for (let e = 0; e < 3; e++) { const e1 = (e + 1) % 3; wi.push(b0 + e, b0 + e1, b1 + e, b0 + e1, b1 + e1, b1 + e); } }
    nv += (ns + 1) * 3;
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.setIndex(wi); wg.computeVertexNormals();
  const cab = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ color: '#232326', roughness: 0.6, side: THREE.DoubleSide })); cab.frustumCulled = false; g.add(cab);
  // conos de tráfico y señales en los caminos
  { const cg = new THREE.ConeGeometry(0.2, 0.7, 10, 1); cg.translate(0, 0.35, 0); const bg = new THREE.BoxGeometry(0.55, 0.05, 0.55); bg.translate(0, 0.025, 0);
    const cm = new THREE.MeshStandardMaterial({ color: '#ff6a10', roughness: 0.6 }); const bm = new THREE.MeshStandardMaterial({ color: '#222', roughness: 0.9 });
    const lista = []; for (let u = 0.05; u < 0.26; u += 0.012) { const p = CB.getPointAt(u), tg = CB.getTangentAt(u); const cx = p.x + tg.z * 4.9 * (lista.length % 2 ? -1 : 1), cz = p.z - tg.x * 4.9 * (lista.length % 2 ? -1 : 1); if (!enManiobra(cx, cz)) lista.push(cx, cz); }
    const n = lista.length / 2; const cg2 = fundir([pintar(cg, '#ff6a10'), pintar(bg, '#222222')]); const ci = new THREE.InstancedMesh(cg2, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.7, vertexColors: true }), n);
    for (let i = 0; i < n; i++) { const x = lista[i * 2], z = lista[i * 2 + 1]; q.identity(); dm.compose(V(x, altura(x, z) + 0.02, z), q, V(1, 1, 1)); ci.setMatrixAt(i, dm); }
    ci.frustumCulled = false; ci.castShadow = false; g.add(ci);
    const SIG = [[0.1, 'PELIGRO', 'VOLADURAS', '#f2c400', '#111'], [0.22, 'VEL. MAX', '20 km/h', '#f4f4f0', '#c01010'], [0.4, 'ACUPEX', 'ZONA MINERA', '#14405a', '#f4f4f0']];
    const k = movil ? 1 : 2; const cv = document.createElement('canvas'); cv.width = 256 * k; cv.height = 192 * 3 * k; const x2 = cv.getContext('2d'); x2.scale(k, k);
    SIG.forEach(([u, a, b, c1, c2], i) => { const y0 = i * 192; x2.fillStyle = c1; x2.fillRect(0, y0, 256, 192); x2.strokeStyle = c2; x2.lineWidth = 8; x2.strokeRect(8, y0 + 8, 240, 176); x2.fillStyle = c2; x2.textAlign = 'center'; x2.font = 'bold 40px sans-serif'; x2.fillText(a, 128, y0 + 90); x2.font = 'bold 28px sans-serif'; x2.fillText(b, 128, y0 + 140); });
    const tS = new THREE.CanvasTexture(cv); tS.colorSpace = THREE.SRGBColorSpace; tS.anisotropy = 4;
    const sp = new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6); sp.translate(0, 1.3, 0); const poles = new THREE.InstancedMesh(sp, new THREE.MeshStandardMaterial({ color: '#8a8f94', roughness: 0.5, metalness: 0.5 }), SIG.length); const pls = [];
    SIG.forEach(([u], i) => {
      const p = CB.getPointAt(u), tg = CB.getTangentAt(u); const x = p.x - tg.z * 5.6, z = p.z + tg.x * 5.6, y = altura(x, z);
      dm.compose(V(x, y, z), q.identity(), V(1, 1, 1)); poles.setMatrixAt(i, dm);
      const pg2 = new THREE.PlaneGeometry(1.5, 1.1); const uv = pg2.attributes.uv; for (let t = 0; t < uv.count; t++) uv.setY(t, (2 - i + uv.getY(t)) / 3);
      pg2.rotateY(Math.atan2(tg.x, tg.z) + Math.PI / 2 - 0.35); pg2.translate(x, y + 2.5, z); pls.push(pg2);
      /* cara trasera con el texto al derecho (antes se veía en espejo desde el otro lado del camino) */ const pg3 = pg2.clone(); pg3.translate(-x, -(y + 2.5), -z); pg3.rotateY(Math.PI); pg3.translate(x, y + 2.5, z); pls.push(pg3); });
    poles.frustumCulled = false; g.add(poles);
    const placas = new THREE.Mesh(fundir(pls), new THREE.MeshStandardMaterial({ map: tS, roughness: 0.5 })); placas.frustumCulled = false; g.add(placas);
  }
  // vegetación del valle y bordes: cactus columnares, matorrales secos, matas de pasto seco y palmeras
  const matV = desvanecerCerca(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, vertexColors: true, side: THREE.DoubleSide })); matV.userData.det = { escala: 0.55, fuerza: 0.24, relieve: 0.04 }; // casas y palmeras
  const matCact = desvanecerCerca(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, vertexColors: true, side: THREE.DoubleSide })); // cactus y palmeras se disuelven cerca de la cámara
  matCact.userData.det = { escala: 1.6, fuerza: 0.38, relieve: 0.03 };
  let maxInc = 0.45, vedaCactus = null, quita = null; const vedaMina = (x, z) => x > -22 && x < 42 && z > -140 && z < 18;
  const sitio = (xa, xb, za, zb, dmin, plaza) => { for (let t = 0; t < (maxInc > 0.45 ? 120 : 40); t++) { const x = lerp(xa, xb, r()), z = lerp(za, zb, r()); if (!plaza && z > 580 && z < 820 && x > -70 && x < 310) continue; if (maxInc > 0.45 && (vedaMina(x, z) || (vedaCactus && vedaCactus(x, z)))) continue; if (lejosCamino(x, z, dmin) && inclina(x, z) < maxInc) return [x, z]; } return null; };
  // pasillo de la toma lateral (p 0.53-0.60): la cámara va 4-26 m al oeste de CB; ahí solo queda vegetación baja
  const ejeCB = CB.getSpacedPoints(300);
  const pasillo = (x, z) => { if (x > -52 && x < 62 && z > -140 && z < 60) return true; /* piso de la mina sin plantas altas */ if (z < 372 || z > 612) return false; let q = ejeCB[0]; for (const s of ejeCB) if (Math.abs(s.z - z) < Math.abs(q.z - z)) q = s; return x < q.x - 3 && x > q.x - 28; };
  const poblar = (geo, n, mat, dmin, esc, zona, lift = 0, escB = null) => {
    const im = new THREE.InstancedMesh(geo, mat, n); let k = 0; geo.computeBoundingBox(); const alto = geo.boundingBox.max.y;
    for (let i = 0; i < n; i++) { const zz = Array.isArray(zona[0]) ? zona[i < n * (zona.corte || 0.68) ? 0 : 1] : zona; const p = sitio(zz[0], zz[1], zz[2], zz[3], dmin, zz[4]); if (!p) continue; const ee = escB && i >= n * 0.45 ? escB : esc; const s = lerp(ee[0], ee[1], r()); eu.set((r() - 0.5) * 0.12, r() * 6.28, (r() - 0.5) * 0.12); q.setFromEuler(eu); dm.compose(V(p[0], altura(p[0], p[1]) + lift, p[1]), q, V(s, s * lerp(0.85, 1.2, r()), s)); im.setMatrixAt(k, dm); im.setColorAt(k, col.setHSL(0.15 + r() * 0.08, 0.15 + r() * 0.15, 0.5 + r() * 0.3)); if (!(alto * s > 1.1 && pasillo(p[0], p[1])) && !(quita && quita(p[0], p[1]))) k++; }
    im.count = k; im.castShadow = sombra; im.receiveShadow = true; im.frustumCulled = false; g.add(im); return im;
  };
  const tonos = (im, h0, h1, sa, l0, l1) => { if (!im) return im; for (let t = 0; t < im.count; t++) im.setColorAt(t, col.setHSL(lerp(h0, h1, r()), sa, lerp(l0, l1, r()))); return im; };
  const ZV = [[-130, 420, 330, 940], [-110, 90, 140, 300]];
  tonos(poblar(cactusGeo(), movil ? 90 : 150, matCact, 8, [0.75, 1.6], ZV), 0.22, 0.3, 0.3, 0.55, 0.8);
  tonos(poblar(cactusGeo().scale(0.62, 1.55, 0.62), movil ? 30 : 60, matCact, 8, [0.7, 1.3], ZV), 0.2, 0.26, 0.3, 0.5, 0.75); // cardones altos y delgados
  tonos(poblar(cactusBarrilGeo(), movil ? 60 : 160, matCact, 6, [0.5, 1.15], ZV), 0.17, 0.27, 0.32, 0.55, 0.85); // cactus barril con costillas y espinas
  const mb = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
  const matorrales = [pintar(matorralGeo(1), '#7d7a52'), pintar(matorralGeo(7).translate(0.5, 0, 0.35).rotateY(2.1), '#7d7a52')];
  const arb = poblar(fundir(matorrales), movil ? 250 : 450, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, vertexColors: true, side: THREE.DoubleSide }), 7, [0.7, 1.7], [-120, 420, 330, 940], 0.1);
  arb.userData.arbusto = true;
  const matas = poblar(matasGeo(), movil ? 800 : 1800, desvanecerCerca(new THREE.MeshStandardMaterial({ color: '#9a9250', roughness: 1, side: THREE.DoubleSide })), 5, [1.6, 3.0], Object.assign([[-120, 420, 330, 940], [-115, -22, 130, 335, true]], { corte: 0.55 }), 0, [1.3, 2.4]);
  if (matas) { matas.castShadow = false; matas.userData.mata = true; }
  poblar(palmeraGeo(), movil ? 4 : 8, matCact, 14, [0.9, 1.35], [-70, 80, 400, 560]);
  // ---- pueblos del camino al encapsulado: casas de adobe y calamina, una iglesia con campanario y palmeras en la plaza (instanciado, mismo material que la vegetacion: sin programas nuevos)
  {
    const prisma = (w, h, d) => { const P = [[-w / 2, 0, d / 2], [w / 2, 0, d / 2], [0, h, d / 2], [-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [0, h, -d / 2]];
      const T = [[0, 1, 2], [5, 4, 3], [0, 2, 5, 3], [1, 4, 5, 2]]; const pos = [];
      T.forEach((f) => { for (let i = 1; i < f.length - 1; i++) [f[0], f[i], f[i + 1]].forEach((k) => pos.push(...P[k])); });
      const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ge.computeVertexNormals(); return ge; };
    const caja = (w, h, d, x, y, z, c) => pintar(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
    const puerta = '#3a2c22', vent = '#2b3a46';
    const casa = (muro, techo, tipo, adorno) => { const partes = [caja(1, 1, 1, 0, 0.5, 0, muro)];
      if (tipo === 'plano') { partes.push(caja(1.1, 0.07, 1.1, 0, 1.03, 0, techo)); partes.push(caja(1.04, 0.14, 0.05, 0, 1.12, 0.5, muro)); }
      else partes.push(pintar(prisma(1.14, 0.3, 1.14).translate(0, 0.98, 0), techo));
      partes.push(caja(0.17, 0.6, 0.04, 0.02, 0.3, 0.5, puerta), caja(0.15, 0.17, 0.04, -0.3, 0.62, 0.5, vent), caja(0.15, 0.17, 0.04, 0.32, 0.62, 0.5, vent));
      partes.push(caja(1.03, 0.7, 1.03, 0, -0.25, 0, muro)); // cimiento enterrado: la casa nunca queda en el aire en pendiente
      if (adorno) partes.push(caja(1.02, 0.05, 1.02, 0, 0.12, 0, adorno)); return fundir(partes); };
    const variantes = [casa('#c9a77b', '#8f7048', 'plano', null), casa('#e6dfd0', '#8e9aa0', 'gable', '#9a8a70'), casa('#d9a78a', '#a8553a', 'gable', null), casa('#d8c6a0', '#7d8a90', 'plano', '#3f6f99')];
    const iglesiaGeo = fundir([caja(8.2, 2.5, 14.2, 0, -0.9, 0, '#efe6d2'), caja(8, 6, 14, 0, 3, 0, '#efe6d2'), pintar(prisma(8.8, 3.2, 14.6).translate(0, 6, 0), '#8a4b2a'), caja(3.4, 9.6, 3.4, 0, 4.8, 7.6, '#efe6d2'),
      pintar(new THREE.ConeGeometry(2.7, 3.4, 4).rotateY(Math.PI / 4).translate(0, 11.3, 7.6), '#8a4b2a'), caja(0.2, 1.6, 0.2, 0, 13.7, 7.6, '#3a2c22'), caja(1.0, 0.2, 0.2, 0, 13.9, 7.6, '#3a2c22'),
      caja(1.6, 2.4, 0.1, 0, 1.2, 7.35 + 1.75, '#5a3d28'), caja(0.9, 1.6, 0.1, 0, 7.0, 7.35 + 1.75, vent)]);
    const largoCB = CB.getLength(); const rp = rng(4242); const casas = [[], [], [], []]; const palmas = []; const iglesias = []; const ocupados = []; // los pueblos van solo al lado +x del camino: la cámara sigue al camión desde -x (p≈0.53-0.60) y una casa ahí tapa la toma
    const libre = (x, z, rr) => ocupados.every(([ox, oz, orr]) => Math.hypot(x - ox, z - oz) > rr + orr);
    const uDeZ = (zt) => { let best = 0, bd = 1e9; for (let i = 0; i <= 400; i++) { const u = i / 400, pp = CB.getPointAt(u), dd = Math.abs(pp.z - zt); if (dd < bd) { bd = dd; best = u; } } return best; };
    const PUEBLOS = [{ z: 408, n: movil ? 7 : 12, igl: false }, { z: 486, n: movil ? 9 : 16, igl: true }, { z: 548, n: movil ? 6 : 9, igl: false }];
    for (const P of PUEBLOS) {
      const u0 = uDeZ(P.z), span = 44 / largoCB;
      if (P.igl) { // iglesia frente a la plaza, a un lado del camino
        for (let t = 0; t < 30 && !iglesias.length; t++) { const u = u0 + (rp() - 0.5) * 0.02, pp = CB.getPointAt(u), tg = CB.getTangentAt(u), sd = rp() < 0.5 ? -1 : 1, off = 24 + rp() * 6; const x = pp.x - tg.z * sd * off, z = pp.z + tg.x * sd * off;
          if (x < pp.x || inclina(x, z) > 0.28 || !lejosCamino(x, z, 14) || !libre(x, z, 9)) continue; const yaw = Math.atan2(tg.z * sd, -tg.x * sd) ; iglesias.push([x, z, yaw]); ocupados.push([x, z, 9]);
          for (let k = 0; k < 4; k++) { const a = k * 1.7 + 0.4, px = x + Math.cos(a) * 12 + (rp() - 0.5) * 3, pz = z + Math.sin(a) * 12 + (rp() - 0.5) * 3; if (px > pp.x && lejosCamino(px, pz, 7) && libre(px, pz, 1.5)) { palmas.push([px, pz, 0.8 + rp() * 0.5]); ocupados.push([px, pz, 1.5]); } } }
      }
      let colocadas = 0;
      for (let t = 0; t < P.n * 25 && colocadas < P.n; t++) {
        const u = clamp(u0 + (rp() - 0.5) * 2 * span, 0, 1), pp = CB.getPointAt(u), tg = CB.getTangentAt(u), sd = rp() < 0.5 ? -1 : 1, off = 10 + rp() * 20;
        const x = pp.x - tg.z * sd * off + tg.x * (rp() - 0.5) * 5, z = pp.z + tg.x * sd * off + tg.z * (rp() - 0.5) * 5;
        const w = 4.6 + rp() * 3.4, d = 4 + rp() * 2.6, h = 2.6 + rp() * 0.9, dos = rp() < 0.18 ? 1.7 : 1;
        if (x < pp.x || inclina(x, z) > 0.3 || !lejosCamino(x, z, 9) || !libre(x, z, 5)) continue;
        const dirx = -(-tg.z * sd), dirz = -(tg.x * sd); // hacia el camino
        casas[(rp() * 4) | 0].push([x, z, Math.atan2(dirx, dirz), w, h * dos, d]); ocupados.push([x, z, 5]); colocadas++;
        if (rp() < 0.45) { const px = x + (rp() - 0.5) * 7, pz = z - tg.x * 0 + (rp() < 0.5 ? -1 : 1) * (d * 0.5 + 2.5); if (px > pp.x && lejosCamino(px, pz, 7) && libre(px, pz, 1.5)) { palmas.push([px, pz, 0.7 + rp() * 0.5]); ocupados.push([px, pz, 1.5]); } }
      }
    }
    const mP = new THREE.Matrix4(), qP = new THREE.Quaternion(), eP = new THREE.Euler(), vP = new THREE.Vector3(), sP = new THREE.Vector3();
    variantes.forEach((geo, vi) => { const L = casas[vi]; if (!L.length) return; const im = new THREE.InstancedMesh(geo, matV, L.length);
      L.forEach(([x, z, yaw, w, h, d], i) => { qP.setFromEuler(eP.set(0, yaw, 0)); { const cy = Math.cos(yaw), sy = Math.sin(yaw); let lo = 1e9; for (const [a1, b1] of [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5], [0, 0]]) { const lx = a1 * w, lz = b1 * d; lo = Math.min(lo, altura(x + lx * cy + lz * sy, z - lx * sy + lz * cy)); } mP.compose(vP.set(x, lo - 0.05, z), qP, sP.set(w, h, d)); } im.setMatrixAt(i, mP); });
      im.castShadow = sombra; im.receiveShadow = true; im.frustumCulled = false; im.userData.pueblo = true; g.add(im); });
    if (iglesias.length) { const im = new THREE.InstancedMesh(iglesiaGeo, matV, iglesias.length); iglesias.forEach(([x, z, yaw], i) => { qP.setFromEuler(eP.set(0, yaw, 0)); { const cy = Math.cos(yaw), sy = Math.sin(yaw); let lo = 1e9; for (const [lx, lz] of [[-4, -7], [4, -7], [-4, 7], [4, 7], [0, 0], [0, 8]]) lo = Math.min(lo, altura(x + lx * cy + lz * sy, z - lx * sy + lz * cy)); mP.compose(vP.set(x, lo - 0.1, z), qP, sP.set(1, 1, 1)); } im.setMatrixAt(i, mP); }); im.castShadow = sombra; im.receiveShadow = true; im.frustumCulled = false; im.userData.pueblo = true; g.add(im); }
    if (palmas.length) { const im = new THREE.InstancedMesh(palmeraGeo(), matV, palmas.length); palmas.forEach(([x, z, e], i) => { qP.setFromEuler(eP.set(0, rp() * 6.28, 0)); mP.compose(vP.set(x, altura(x, z), z), qP, sP.set(e, e, e)); im.setMatrixAt(i, mP); }); im.castShadow = sombra; im.receiveShadow = true; im.frustumCulled = false; im.userData.pueblo = true; g.add(im); }
  }
  // plantas de tarjetas cruzadas con recorte alfa: pasto seco y arbustos del desierto (textura dibujada, variación por instancia)
  {
    const lienzoP = (fn) => { const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d'); x.scale(2, 2); fn(x, rng(33)); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const tPasto = lienzoP((x, rr) => { x.lineCap = 'round'; const pal = ['#c2b077', '#9c8c52', '#d6c68e', '#7f7340', '#b59f5f'];
      for (let i = 0; i < 70; i++) { const bx = 128 + (rr() - 0.5) * 80, h = 90 + rr() * 150, lean = (rr() - 0.5) * 120; x.strokeStyle = pal[(rr() * 5) | 0]; x.lineWidth = 1.4 + rr() * 2.6; x.beginPath(); x.moveTo(bx, 256); x.quadraticCurveTo(bx + lean * 0.3, 256 - h * 0.6, bx + lean, 256 - h); x.stroke();
        if (rr() < 0.4) { x.fillStyle = rr() < 0.5 ? '#e8dcaa' : '#a99660'; x.beginPath(); x.ellipse(bx + lean, 256 - h, 2.2, 7 + rr() * 5, lean * 0.006, 0, 6.2832); x.fill(); } } // espigas secas
      x.strokeStyle = '#8a9a58'; x.lineWidth = 1.2; for (let i = 0; i < 14; i++) { const bx = 128 + (rr() - 0.5) * 60, h = 30 + rr() * 50; x.beginPath(); x.moveTo(bx, 256); x.quadraticCurveTo(bx + (rr() - 0.5) * 20, 256 - h * 0.6, bx + (rr() - 0.5) * 40, 256 - h); x.stroke(); } }); // hojas verdes aún vivas
    const tArbusto = lienzoP((x, rr) => { x.lineCap = 'round'; x.strokeStyle = '#4a3a28'; x.lineWidth = 3; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(128, 256); x.lineTo(128 + (rr() - 0.5) * 110, 150 + rr() * 40); x.stroke(); }
      const pal = ['#6f7d56', '#8a8f62', '#5b6a48', '#a09a6a', '#74804f'];
      for (let i = 0; i < 520; i++) { const a = rr() * 6.2832, d = Math.sqrt(rr()) * 100; const px = 128 + Math.cos(a) * d * 1.05, py = 150 - Math.abs(Math.sin(a)) * d * 0.62 + rr() * 30; x.fillStyle = pal[(rr() * 5) | 0]; x.beginPath(); x.ellipse(px, py, 3 + rr() * 5, 1.6 + rr() * 2.4, rr() * 3.14, 0, 6.2832); x.fill(); }
      x.strokeStyle = '#3d2f20'; x.lineWidth = 1.1; for (let i = 0; i < 90; i++) { const a = rr() * 6.2832, d = 25 + Math.sqrt(rr()) * 85; const px = 128 + Math.cos(a) * d, py = 150 - Math.abs(Math.sin(a)) * d * 0.62 + 8; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (rr() - 0.5) * 16, py - 3 - rr() * 11); x.stroke(); } // espinas
      const fl = ['#e2c44a', '#efe6cf', '#a487b8', '#d9803c']; for (let i = 0; i < 26; i++) { const a = rr() * 6.2832, d = Math.sqrt(rr()) * 95; x.fillStyle = fl[(rr() * 4) | 0]; x.beginPath(); x.arc(128 + Math.cos(a) * d, 150 - Math.abs(Math.sin(a)) * d * 0.6 + rr() * 20, 2 + rr() * 2.2, 0, 6.2832); x.fill(); } }); // flores secas
    const tFlor = lienzoP((x, rr) => { x.lineCap = 'round'; const fl = ['#e6c84a', '#f1ebd6', '#a98bbd', '#dc7a38', '#c9a0b4'];
      for (let i = 0; i < 22; i++) { const bx = 128 + (rr() - 0.5) * 90, h = 70 + rr() * 110, lean = (rr() - 0.5) * 60; x.strokeStyle = rr() < 0.5 ? '#7f8450' : '#a39a62'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(bx, 256); x.quadraticCurveTo(bx + lean * 0.3, 256 - h * 0.6, bx + lean, 256 - h); x.stroke();
        x.fillStyle = fl[(rr() * 5) | 0]; const R = 3 + rr() * 4; for (let k = 0; k < 5; k++) { x.beginPath(); x.ellipse(bx + lean + Math.cos(k * 1.257) * R, 256 - h + Math.sin(k * 1.257) * R, R * 0.7, R * 0.45, k * 1.257, 0, 6.2832); x.fill(); } x.fillStyle = '#6a4a22'; x.beginPath(); x.arc(bx + lean, 256 - h, R * 0.35, 0, 6.2832); x.fill(); } });
    const cruz = (w, h) => { const pos = [], uv = [], idx = []; for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3, dx = Math.cos(a) * w / 2, dz = Math.sin(a) * w / 2, b = pos.length / 3; pos.push(-dx, 0, -dz, dx, 0, dz, dx, h, dz, -dx, h, -dz); uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
      const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ge.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); ge.setIndex(idx); ge.computeVertexNormals(); const nn = ge.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0); return ge; };
    const mk = (tex) => desvanecerCerca(new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1, metalness: 0 }));
    TG.veg = { pasto: tPasto, arbusto: tArbusto, flor: tFlor };
    const tint = (im, h0, h1) => { if (!im) return; for (let t = 0; t < im.count; t++) im.setColorAt(t, col.setHSL(lerp(h0, h1, r()), 0.12 + r() * 0.16, 0.72 + r() * 0.34)); };
    const pa = poblar(cruz(1.1, 0.9), movil ? 800 : 1800, mk(tPasto), 6, [0.6, 1.5], [-120, 420, 330, 940]); if (pa) { pa.castShadow = false; tint(pa, 0.1, 0.14); }
    const pb = poblar(cruz(1.8, 1.3), movil ? 160 : 450, mk(tArbusto), 8, [0.7, 1.6], [-120, 420, 330, 940]); if (pb) { pb.castShadow = !movil; tint(pb, 0.16, 0.24); }
    const pc = poblar(cruz(1.4, 1.0), movil ? 90 : 180, mk(tFlor), 7, [0.5, 1.0], [-110, 90, 140, 300]); if (pc) { pc.castShadow = false; tint(pc, 0.12, 0.18); }
  // laderas y cerros: todo el cerro lleva vegetación (pasto seco, arbustos, matas, cactus), también con pendiente fuerte
    maxInc = 2.2; const LAD = [[-260, 260, -200, 330], [-300, 300, 330, 520]]; LAD.corte = 0.6;
    const pas = poblar(cruz(1.1, 0.9), movil ? 4200 : 14500, mk(tPasto), 3, [0.9, 2.2], LAD); if (pas) { pas.castShadow = false; tint(pas, 0.09, 0.2); }
    const arb = poblar(cruz(1.8, 1.3), movil ? 1300 : 5200, mk(tArbusto), 4, [1.0, 2.8], LAD); if (arb) { arb.castShadow = false; tint(arb, 0.2, 0.3); }
    const mat2 = poblar(matasGeo(), movil ? 1600 : 4800, desvanecerCerca(new THREE.MeshStandardMaterial({ color: '#8a8a4a', roughness: 1, side: THREE.DoubleSide })), 3, [1.8, 3.6], LAD); if (mat2) { mat2.castShadow = false; mat2.userData.mata = true; }
    vedaCactus = (x, z) => (x > -52 && x < 62 && z > -140 && z < 60) || (x > -62 && x < 34 && z > 268 && z < 358); // banco y trasbordo limpios: un cactus de 6 m delante parece juguete (o atraviesa la tolva)
    quita = (x, z) => z < 520 && distCamino(x, z).d < 22; // junto al camino de bajada el cactus queda en primer plano y se ve de juguete; no gasta azar
    poblar(cactusGeo(), movil ? 130 : 420, matCact, 4, [0.7, 1.35], LAD);
    quita = null;
    maxInc = 0.45;
  }
  // cordillera de fondo: macizos con crestas y estratos bajo la niebla
  // azar propio: la cordillera no cambia (ni invade la pista final) cuando se toca la vegetación; el avance fijo reproduce la silueta aprobada
  const rm = rng(5); for (let i = movil ? 121873 : 384620; i > 0; i--) rm();
  const mt = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, vertexColors: true });
  const geoM = [macizoGeo(1, movil ? 9 : 12, movil ? 32 : 56), macizoGeo(4.2, movil ? 9 : 12, movil ? 32 : 56), macizoGeo(9.1, movil ? 9 : 12, movil ? 32 : 56)];
  const NM = movil ? 18 : 26; const lotes = {}; const mM = new THREE.Matrix4(), qM = new THREE.Quaternion(), eM = new THREE.Euler();
  for (let i = 0; i < NM; i++) {
    const a = (i / NM) * Math.PI * 2 + rm() * 0.2;
    const cx = 120 + Math.cos(a) * 760, cz = 380 + Math.sin(a) * 820;
    const h = lerp(90, 180, rm()), w = lerp(260, 460, rm());
    const ff = i % 3 / 2; const k2 = 1 + 0.28 * ff;
    mM.compose(V(120 + (cx - 120) * k2, -8, 380 + (cz - 380) * k2), qM.setFromEuler(eM.set(0, rm() * 6, 0)), V(w, h * (1 + 0.15 * ff), w * 0.9));
    const key = (i % 3) + '_' + (Math.cos(a) > 0 ? 1 : 0); (lotes[key] = lotes[key] || { ff, gs: [] }).gs.push(geoM[i % 3].clone().applyMatrix4(mM));
  } // un solo mesh por franja de lejanía y mitad del anillo (6 llamadas máx. en vez de 26); perspectiva aérea: más lejos, más azul y claro
  for (const L of Object.values(lotes)) { const mm = mt.clone(); mm.userData.det = { escala: 0.008, fuerza: 0.55, relieve: 6 }; mm.color.set('#ffffff').lerp(new THREE.Color('#aab6c6'), 0.18 + 0.5 * L.ff); const m = new THREE.Mesh(fundir(L.gs), mm); g.add(m); }
  return g;
}

// ---------- nubes: bocanadas suaves (sprites) ----------
let _texNube = null;
function texNube() {
  if (_texNube) return _texNube;
  const S = matchMedia('(pointer: coarse)').matches ? 128 : 256; const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); const im = x.createImageData(S, S);
  const Sr = rets([3, 6, 12, 24], 91);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S, v = j / S; const dx = u - 0.5, dy = (v - 0.5) * 1.15; const rr = Math.sqrt(dx * dx + dy * dy) * 2;
    const n = fb(Sr, u, v); let a = clamp(1 - rr * (0.9 + (n - 0.5) * 0.9)); a = a * a * (3 - 2 * a);
    const sh = clamp(0.75 + (0.5 - v) * 0.5 + (n - 0.5) * 0.25); const k = (j * S + i) * 4;
    im.data[k] = cl255(sh * 0.99); im.data[k + 1] = cl255(sh * 0.99); im.data[k + 2] = cl255(sh * 1.0); im.data[k + 3] = cl255(a * 0.95);
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 2; _texNube = t; return t;
}
// color del sol del capítulo (primera luz direccional de la escena con intensidad), buscado cada 1 s
let _solL = null, _solT = 0; const _ct = new THREE.Color();
function luzSol(sc) { const now = performance.now(); if (!_solL || now - _solT > 1000) { _solT = now; _solL = null; sc.traverse((o) => { if (o.isDirectionalLight && (!_solL || o.intensity > _solL.intensity)) _solL = o; }); } return _solL; }
export function nubes(n) {
  const g = new THREE.Group(); const r = rng(9); const tx = texNube();
  const tinte = function (rend, sc) { const L = luzSol(sc); if (!L) return; const br = clamp(0.28 + 0.8 * (L.intensity / 2.4), 0.25, 1.1); _ct.copy(L.color).lerp(new THREE.Color(1, 1, 1), 0.45).multiplyScalar(br * this.userData.k); if (!this.material.color.equals(_ct)) this.material.color.copy(_ct); };
  for (let i = 0; i < n; i++) {
    const c = new THREE.Group(); const alta = i % 3 === 2; const m = alta ? 5 : 6 + Math.floor(r() * 4);
    for (let k = 0; k < m; k++) {
      const mat = new THREE.SpriteMaterial({ map: tx, color: '#ffffff', transparent: true, opacity: alta ? 0.42 : 0.92, depthWrite: false });
      const b = new THREE.Sprite(mat); const s = alta ? lerp(120, 220, r()) : lerp(70, 140, r());
      b.scale.set(s * (alta ? 2.6 : 1.5), s * (alta ? 0.35 : 0.8), 1); b.userData.k = alta ? 1.0 : (k < 2 ? 0.74 : 0.96 + r() * 0.06); // base gris, cima blanca
      b.position.set((k - m / 2) * (alta ? 60 : 26) + r() * 10, (k < 2 && !alta ? -6 : 0) + r() * (alta ? 4 : 10), r() * 16); b.onBeforeRender = tinte; c.add(b);
    }
    c.position.set(lerp(-350, 450, r()), alta ? lerp(330, 400, r()) : lerp(190, 260, r()), lerp(-150, 900, r()));
    c.userData.v = lerp(0.6, 1.4, r()) * (alta ? 0.5 : 1); g.add(c);
  }
  return g;
}
