// Efectos de partículas y fenómenos de la escena 3D ACUPEX (voladura, polvo, chispas, vapor, espuma, humo).
// Módulo propio: escena.js solo lo crea y lo actualiza. Sin red, sin eval, sin recursos externos.
//
// USO (escena.js):
//   import { crearEfectos } from './efectos.js';
//   const fx = crearEfectos(scene, { renderer, camera, movil, PB });          // una vez, tras crear mina/proceso
//   fx.registrarCeldas(proc.vivos.celdas); fx.registrarEspuma(proc.espumas.base, proc.g);   // vapor y burbujas de flotación
//   // cada cuadro, ANTES de renderizar y después de colocar vehículos y cámara:
//   fx.estelaDe(fx.id.vq0, vq[0].g, vel01, 0, 0.2, -2.6);   // polvo tras un vehículo (objeto 3D, avanza hacia +z local)
//   fx.estela(fx.id.big, pos, tan, vel01, escala);          // ó con posición y tangente (Vector3-like)
//   fx.fuente(fx.id.tolva, pos, inten);                     // polvo/humo/vapor desde un punto fijo
//   fx.chancadora(x, y, z, run);                            // chispas y polvo de la chancadora
//   const bl = fx.actualizar({ p, t, dt, noche, foco, run }); // bl = estado (objeto reutilizado, no copiar)
//
// bl (todo determinista en función de p y t: scroll adelante/atrás no rompe nada):
//   bl.tt, bl.u        tiempo de escena de la voladura (s) y p - PB (compatibles con el código anterior)
//   bl.lento           0..1 factor de tiempo (≈0.3 al inicio = cámara lenta; 1 = normal). La cámara puede usarlo.
//   bl.sac             0..1 sacudida amortiguada; bl.dx/dy/dz offset de cámara en metros; bl.dfov grados extra de FOV
//   bl.flash           0..1 destello de pantalla (para #destello); bl.luz {i,x,y,z} intensidad de la luz del fogonazo (PointLight)
//   bl.onda {x,y,z,radio,fuerza}   onda de choque para distorsión en post-procesado
// Presupuesto: ≤ 8000 partículas (escritorio) / ≤ 3000 (móvil); fx.stats() mide las activas.
// Material de roca mineralizada: se usa scene.userData.matRocaMineral si existe; si no, matMineral() de hd.js.
import * as THREE from './vendor/three.module.min.js';
import { clamp, lerp, sstep, rng, fbm } from './util.js';
import { matMineral, geoRoca, alturaTerreno } from './mundo.js';

const G = 9.8, SUELO = 60.22, TAU = Math.PI * 2;
const frac = (x) => x - Math.floor(x);

// textura desde bytes RGBA (la compilación de three local no trae DataTexture): lienzo 2D, solo importa el alfa
function texDesde(d, W, H, flip) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); const im = x.createImageData(W, H); im.data.set(d); x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.flipY = flip; t.needsUpdate = true; return t;
}
const DINAMICO = 35048; // DynamicDrawUsage
// ---------- atlas de sprites (4x2 celdas de 128): 0-3 bocanadas de polvo/humo, 4 resplandor, 5 chispa, 6 burbuja, 7 grano ----------
function crearAtlas() {
  const C = 128, W = C * 4, H = C * 2; const d = new Uint8Array(W * H * 4);
  for (let cell = 0; cell < 8; cell++) {
    const ox = (cell % 4) * C, oy = Math.floor(cell / 4) * C; const sd = cell * 7.31 + 1.7;
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
      const u = (i + 0.5) / C * 2 - 1, v = (j + 0.5) / C * 2 - 1, r = Math.hypot(u, v); let a = 0;
      if (r < 1) {
        const edge = 1 - sstep(0.8, 1, r);
        if (cell < 4) {
          const n = fbm((u * 0.5 + 0.5) * 3.4 + sd, (v * 0.5 + 0.5) * 3.4 + sd * 1.7, 4), n2 = fbm((u * 0.5 + 0.5) * 8 + sd * 2.1, (v * 0.5 + 0.5) * 8 - sd, 3);
          const rr = r * (1 + (0.5 - n) * 1.3); let b = clamp(1 - rr); b = b * b * (3 - 2 * b); a = clamp(b * (0.6 + 0.8 * n2)) * edge;
        } else if (cell === 4) a = Math.exp(-r * r * 4.6) * edge;
        else if (cell === 5) a = clamp(Math.exp(-r * r * 40) + 0.36 * Math.exp(-r * r * 7) + 0.3 * (Math.exp(-Math.abs(v) * 38) * Math.exp(-Math.abs(u) * 3.4) + Math.exp(-Math.abs(u) * 38) * Math.exp(-Math.abs(v) * 3.4))) * edge;
        else if (cell === 6) { const hx = u + 0.34, hy = v + 0.36, qx = u - 0.3, qy = v - 0.32; a = clamp(0.5 * Math.exp(-Math.pow((r - 0.78) / 0.1, 2)) + 0.1 * (1 - r) + 0.95 * Math.exp(-(hx * hx + hy * hy) / 0.012) + 0.28 * Math.exp(-(qx * qx + qy * qy) / 0.03)) * (1 - sstep(0.9, 1, r)); }
        else a = (1 - sstep(0.3, 0.95, r)) * (0.82 + 0.18 * fbm(u * 5 + 9, v * 5 + 3, 2));
      }
      const k = ((oy + j) * W + ox + i) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.round(clamp(a) * 255);
    }
  }
  return texDesde(d, W, H, false);
}
function crearGlow() { // resplandor con núcleo y cola larga para sprites de fogonazo
  const S = 128, d = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = (i + 0.5) / S * 2 - 1, v = (j + 0.5) / S * 2 - 1, r = Math.hypot(u, v), a = (0.7 * Math.exp(-r * r * 13) + 0.3 * Math.exp(-r * r * 3.2)) * (1 - sstep(0.75, 1, r));
    const k = (j * S + i) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.round(clamp(a) * 255);
  }
  return texDesde(d, S, S, true);
}

// ---------- pool de puntos: un solo Points por mezcla (normal / aditiva) ----------
function crearPool(n, aditivo, mapa) {
  const P = { n, pos: new Float32Array(n * 3), col: new Float32Array(n * 3).fill(1), size: new Float32Array(n), alpha: new Float32Array(n), cell: new Float32Array(n), rot: new Float32Array(n), glint: new Float32Array(n), sucio: true, estatico: true };
  for (let i = 0; i < n; i++) P.pos[i * 3 + 1] = -9999;
  const g = new THREE.BufferGeometry(); const dyn = DINAMICO;
  const at = (nombre, arr, it) => { const a = new THREE.BufferAttribute(arr, it); a.setUsage(dyn); g.setAttribute(nombre, a); return a; };
  P.A = { pos: at('position', P.pos, 3), col: at('color', P.col, 3), size: at('aSize', P.size, 1), alpha: at('aAlpha', P.alpha, 1), cell: at('aCell', P.cell, 1), rot: at('aRot', P.rot, 1), glint: at('aGlint', P.glint, 1) };
  const uniforms = THREE.UniformsUtils.merge([{ fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 2000 }, fogDensity: { value: 0.0009 } }, { uScale: { value: 1500 }, uTime: { value: 0 }, uMap: { value: mapa }, uMax: { value: 380 } }]);
  P.mat = new THREE.ShaderMaterial({
    uniforms, fog: !aditivo, vertexColors: true, transparent: true, depthWrite: false, blending: aditivo ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: `attribute float aSize;attribute float aAlpha;attribute float aCell;attribute float aRot;attribute float aGlint;
uniform float uScale;uniform float uTime;uniform float uMax;varying vec3 vC;varying float vA;varying float vCell;varying float vRot;
#include <fog_pars_vertex>
void main(){
  vec4 mvPosition=modelViewMatrix*vec4(position,1.0);float d=-mvPosition.z;
  float s=aSize*uScale/max(0.1,d);float a=aAlpha*smoothstep(0.7,5.0,d)*min(1.0,s/1.5);
  if(s>uMax)a*=clamp(1.8-s/uMax,0.0,1.0);
  vec3 c=pow(color,vec3(2.2));
  if(aGlint>0.01){float g=pow(max(0.0,sin(uTime*(4.0+aRot)+aRot*37.0)),22.0);c*=1.0+aGlint*3.2*g;}
  vC=c;vA=a;vCell=aCell;vRot=aRot;gl_PointSize=clamp(s,1.0,uMax);
  if(a<0.002||d<0.3){gl_Position=vec4(2.0,2.0,2.0,1.0);gl_PointSize=0.0;}else gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform sampler2D uMap;varying vec3 vC;varying float vA;varying float vCell;varying float vRot;
#include <common>
#include <fog_pars_fragment>
void main(){
  vec2 c=gl_PointCoord-0.5;float cs=cos(vRot),sn=sin(vRot);c=vec2(cs*c.x-sn*c.y,sn*c.x+cs*c.y);
  vec2 uv=clamp(c+0.5,0.004,0.996);float cell=floor(vCell+0.5);float cx=mod(cell,4.0);float cy=floor(cell/4.0);
  float a=texture2D(uMap,(vec2(cx,cy)+uv)/vec2(4.0,2.0)).a*vA;
  if(a<0.004)discard;
  gl_FragColor=vec4(vC,a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
#include <fog_fragment>
}`,
  });
  if (!aditivo) { P.idx = new Uint32Array(n); P.cnt = new Int32Array(258); P.key = new Uint8Array(n); P.IA = new THREE.Uint32BufferAttribute(P.idx, 1); P.idx = P.IA.array; P.IA.setUsage(DINAMICO); g.setIndex(P.IA); g.setDrawRange(0, 0); }
  P.pts = new THREE.Points(g, P.mat); P.pts.frustumCulled = false; P.pts.renderOrder = aditivo ? 8 : 7;
  return P;
}

// ---------- balística cerrada con arrastre lineal y dos rebotes (función pura del tiempo: reversible) ----------
let _x = 0, _y = 0, _z = 0, _air = 0;
function crearBal(n, gen, e) {
  const B = { n, e, x0: new Float32Array(n), y0: new Float32Array(n), z0: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n), vz: new Float32Array(n), k: new Float32Array(n), gy: new Float32Array(n),
    ti: new Float32Array(n), xi: new Float32Array(n), zi: new Float32Array(n), vx1: new Float32Array(n), vz1: new Float32Array(n), up: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    gen(B, i); const k = B.k[i], vy = B.vy[i], y0 = B.y0[i]; const off = B.gy[i] - SUELO;
    // el suelo de apoyo es el TERRENO real del punto de impacto (3 pasadas: impacto -> altura ahi -> nuevo impacto), no un plano fijo
    let lo = 0, hi = 60;
    for (let pasada = 0; pasada < 3; pasada++) {
      const gy = B.gy[i]; lo = 0; hi = 60; for (let it = 0; it < 28; it++) { const m = (lo + hi) / 2; if (y0 + (vy + G / k) * (1 - Math.exp(-k * m)) / k - G * m / k - gy > 0) lo = m; else hi = m; }
      const f0 = (1 - Math.exp(-k * (lo + hi) / 2)) / k; let h = SUELO; try { h = alturaTerreno(B.x0[i] + B.vx[i] * f0, B.z0[i] + B.vz[i] * f0); } catch (e) { } if (!(h > 40 && h < 80)) h = SUELO; B.gy[i] = h + off;
    }
    const gy = B.gy[i]; lo = 0; hi = 60; for (let it = 0; it < 28; it++) { const m = (lo + hi) / 2; if (y0 + (vy + G / k) * (1 - Math.exp(-k * m)) / k - G * m / k - gy > 0) lo = m; else hi = m; }
    const ti = (lo + hi) / 2, fx = (1 - Math.exp(-k * ti)) / k; B.ti[i] = ti; B.xi[i] = B.x0[i] + B.vx[i] * fx; B.zi[i] = B.z0[i] + B.vz[i] * fx;
    const vyi = (vy + G / k) * Math.exp(-k * ti) - G / k, ek = Math.exp(-k * ti);
    B.vx1[i] = B.vx[i] * ek * 0.6; B.vz1[i] = B.vz[i] * ek * 0.6; B.up[i] = e * Math.abs(vyi);
  }
  return B;
}
function evalBal(B, i, tt) {
  const ti = B.ti[i];
  if (tt < ti) { const k = B.k[i], f = (1 - Math.exp(-k * tt)) / k; _x = B.x0[i] + B.vx[i] * f; _z = B.z0[i] + B.vz[i] * f; _y = B.y0[i] + (B.vy[i] + G / k) * f - G * tt / k; _air = 1; return; }
  const d = tt - ti, up = B.up[i], th1 = 2 * up / G, a = B.vx1[i], b = B.vz1[i]; let ex = B.xi[i], ez = B.zi[i], h = 0;
  if (d < th1) { ex += a * d; ez += b * d; h = up * d - 0.5 * G * d * d; }
  else {
    ex += a * th1; ez += b * th1; const d2 = d - th1, th2 = th1 * B.e;
    if (d2 < th2) { ex += a * 0.6 * d2; ez += b * 0.6 * d2; h = up * B.e * d2 - 0.5 * G * d2 * d2; }
    else { ex += a * 0.6 * th2; ez += b * 0.6 * th2; const s = (1 - Math.exp(-3 * (d2 - th2))) / 3; ex += a * 0.36 * s; ez += b * 0.36 * s; }
  }
  _x = ex; _z = ez; _y = B.gy[i] + h; _air = h > 0.02 ? 1 : 0;
}
// rampa de color de chispa incandescente según edad normalizada 0..1 (escribe en _r,_g,_b)
let _r = 1, _g = 1, _b = 1;
function colChispa(a) {
  if (a < 0.1) { _r = 1; _g = 0.97; _b = 0.8; } else if (a < 0.4) { const t = (a - 0.1) / 0.3; _r = 1; _g = lerp(0.97, 0.6, t); _b = lerp(0.8, 0.18, t); }
  else if (a < 0.8) { const t = (a - 0.4) / 0.4; _r = lerp(1, 0.75, t); _g = lerp(0.6, 0.17, t); _b = lerp(0.18, 0.05, t); } else { const t = (a - 0.8) / 0.2; _r = lerp(0.75, 0.3, t); _g = lerp(0.17, 0.05, t); _b = lerp(0.05, 0.02, t); }
}

export function crearEfectos(scene, opts = {}) {
  const renderer = opts.renderer, camera = opts.camera; const cal = scene.userData.calidad || (scene.userData.calidad = {});
  const movil = opts.movil !== undefined ? opts.movil : !!cal.movil; const PB = opts.PB !== undefined ? opts.PB : 0.185;
  const DEEP = 100; const BX = 10, BZ = -13 - DEEP; // centro de la voladura en el banco
  const Qm = movil ? 0.38 : 1; const N = (n) => Math.max(6, Math.round(n * Qm));
  const mapa = crearAtlas();
  const rr = rng(2026);

  // ---- reparto del presupuesto
  const LN = {}, LA = {}; let totN = 0, totA = 0;
  const rN = (k, n) => { LN[k] = totN; totN += n; return n; }, rA = (k, n) => { LA[k] = totA; totA += n; return n; };
  const nGrava = rN('grava', N(2400)), nSurge = rN('surge', N(220)), nBillow = rN('billow', N(560)), nHaze = rN('haze', N(160)), nHumo = rN('humo', N(260)), nImp = rN('imp', N(120)), nPre = rN('pre', N(70)), nPeb = rN('peb', N(36));
  const nEsp = rN('espuma', N(210)), nAmbG = rN('ambG', N(56));
  const EMI = [ // nombre, n, config
    ['vq0', 34, { back0: 11, rise: 1.6, spread: 1.1, ancho: 1.35, s0: 1.4, grow: 5, a0: 0.5, rate: 0.55, c: [0.83, 0.72, 0.56], wx: 0.9, wz: 0.2, turb: 0.8 }],
    ['vq1', 34, { back0: 11, rise: 1.6, spread: 1.1, ancho: 1.35, s0: 1.4, grow: 5, a0: 0.5, rate: 0.55, c: [0.83, 0.72, 0.56], wx: 0.9, wz: 0.2, turb: 0.8 }],
    ['vq2', 34, { back0: 11, rise: 1.6, spread: 1.1, ancho: 1.35, s0: 1.4, grow: 5, a0: 0.5, rate: 0.55, c: [0.83, 0.72, 0.56], wx: 0.9, wz: 0.2, turb: 0.8 }],
    ['big', 44, { back0: 15, rise: 2.4, spread: 1.6, ancho: 1.8, s0: 1.8, grow: 6.5, a0: 0.5, rate: 0.5, c: [0.83, 0.72, 0.56], wx: 0.9, wz: 0.2, turb: 1.0 }],
    ['conc', 36, { back0: 13, rise: 2, spread: 1.3, ancho: 1.5, s0: 1.5, grow: 5.5, a0: 0.46, rate: 0.5, c: [0.83, 0.72, 0.56], wx: 0.9, wz: 0.2, turb: 0.9 }],
    ['tolva', 52, { back0: 0, rise: 7, spread: 3.2, ancho: 0, s0: 2.5, grow: 6, a0: 0.34, rate: 0.16, c: [0.8, 0.7, 0.58], wx: 0.5, wz: 0.1, turb: 1.2 }],
    ['vuelco', 52, { back0: 0, rise: 6, spread: 3.5, ancho: 0, s0: 3, grow: 6.5, a0: 0.34, rate: 0.14, c: [0.8, 0.7, 0.58], wx: 0.6, wz: 0.1, turb: 1.2 }],
    ['esc0', 14, { back0: 3.5, rise: 3.2, spread: 0.3, ancho: 0, s0: 0.5, grow: 2.2, a0: 0.26, rate: 0.9, c: [0.26, 0.25, 0.24], wx: 0.5, wz: 0.1, turb: 0.3 }],
    ['esc1', 14, { back0: 3.5, rise: 3.2, spread: 0.3, ancho: 0, s0: 0.5, grow: 2.2, a0: 0.26, rate: 0.9, c: [0.26, 0.25, 0.24], wx: 0.5, wz: 0.1, turb: 0.3 }],
    ['esc2', 14, { back0: 3.5, rise: 3.2, spread: 0.3, ancho: 0, s0: 0.5, grow: 2.2, a0: 0.26, rate: 0.9, c: [0.26, 0.25, 0.24], wx: 0.5, wz: 0.1, turb: 0.3 }],
    ['esc3', 14, { back0: 4, rise: 3.6, spread: 0.3, ancho: 0, s0: 0.6, grow: 2.6, a0: 0.28, rate: 0.9, c: [0.26, 0.25, 0.24], wx: 0.5, wz: 0.1, turb: 0.3 }],
    ['esc4', 14, { back0: 4, rise: 3.6, spread: 0.3, ancho: 0, s0: 0.6, grow: 2.6, a0: 0.28, rate: 0.9, c: [0.26, 0.25, 0.24], wx: 0.5, wz: 0.1, turb: 0.3 }],
    ['chancado', 36, { back0: 0, rise: 4, spread: 2.2, ancho: 0, s0: 1.5, grow: 4.5, a0: 0.24, rate: 0.2, c: [0.78, 0.7, 0.6], wx: 0.5, wz: 0.1, turb: 0.8 }],
    ['vapor0', 18, { back0: 0, rise: 7, spread: 3, ancho: 0, s0: 2.2, grow: 5.5, a0: 0.13, rate: 0.12, c: [0.93, 0.96, 1], wx: 0.4, wz: 0.1, turb: 0.9 }],
    ['vapor1', 18, { back0: 0, rise: 7, spread: 3, ancho: 0, s0: 2.2, grow: 5.5, a0: 0.13, rate: 0.12, c: [0.93, 0.96, 1], wx: 0.4, wz: 0.1, turb: 0.9 }],
    ['vapor2', 18, { back0: 0, rise: 7, spread: 3, ancho: 0, s0: 2.2, grow: 5.5, a0: 0.13, rate: 0.12, c: [0.93, 0.96, 1], wx: 0.4, wz: 0.1, turb: 0.9 }],
    ['vapor3', 18, { back0: 0, rise: 7, spread: 3, ancho: 0, s0: 2.2, grow: 5.5, a0: 0.13, rate: 0.12, c: [0.93, 0.96, 1], wx: 0.4, wz: 0.1, turb: 0.9 }],
  ];
  const E = EMI.map(([nombre, n, c]) => ({ nombre, n: N(n), i0: rN('e_' + nombre, N(n)), ...c, x: 0, y: 0, z: 0, bx: 0, bz: 0, tv: 0, v: 0, sc: 1, frame: -1, prev: 0 }));
  const id = {}; E.forEach((e, i) => { id[e.nombre] = i; });
  const nFlame = rA('flame', N(200)), nSpk = rA('spk', N(260) * 4), nMecha = rA('mecha', 42), nChis = rA('chis', N(60)), nPila = rA('pila', N(60)), nMote = rA('mote', N(180));
  const PN = crearPool(totN, false, mapa), PAd = crearPool(totA, true, mapa);
  scene.add(PN.pts, PAd.pts);
  const SD1 = new Float32Array(totN), SD2 = new Float32Array(totN); for (let i = 0; i < totN; i++) { SD1[i] = rr(); SD2[i] = rr(); PN.cell[i] = (rr() * 4) | 0; PN.rot[i] = rr() * TAU; }
  for (let i = 0; i < totA; i++) { PAd.rot[i] = rr() * TAU; }
  // ---------------- datos de la voladura ----------------
  // grava fina (puntos de grano): física con arrastre, rebote suave y rodadura
  const gr = rng(404);
  const grava = crearBal(nGrava, (B, i) => {
    const ox = (gr() - 0.5) * 4.6, oy = 0.5 + gr() * 3.3; B.x0[i] = BX + ox; B.y0[i] = 60 + oy; B.z0[i] = -15 - DEEP + gr() * 1.6;
    B.vx[i] = (gr() - 0.5) * 8 - ox * 0.18; B.vy[i] = 2 + gr() * 10 + oy * 0.4; B.vz[i] = 4 + gr() * 12; B.k[i] = 0.03 + gr() * 0.2; B.gy[i] = SUELO + 0.1;
  }, 0.32);
  const gSize = new Float32Array(nGrava), gCol = new Float32Array(nGrava * 3);
  for (let i = 0; i < nGrava; i++) {
    const fino = gr() < 0.7; gSize[i] = fino ? 0.1 + gr() * 0.2 : 0.28 + gr() * 0.45; const c = gr(), o = LN.grava + i; PN.cell[o] = 7; PN.glint[o] = 0;
    let r, g, b;
    if (c < 0.1) { r = 0.28; g = 0.6; b = 0.46; PN.glint[o] = 1; } else if (c < 0.3) { r = 0.74; g = 0.44; b = 0.26; PN.glint[o] = gr() < 0.5 ? 0.7 : 0; } else { const k = 0.34 + gr() * 0.32; r = k * 1.05; g = k * 0.88; b = k * 0.72; }
    gCol[i * 3] = r; gCol[i * 3 + 1] = g; gCol[i * 3 + 2] = b;
  }
  // escombros (malla instanciada con material de roca mineralizada) y cristales de cobre
  const NR = movil ? 150 : 340; const rk = rng(77);
  const rocas = crearBal(NR, (B, i) => {
    const ox = (rk() - 0.5) * 4.6, oy = 0.8 + rk() * 3.0; B.x0[i] = BX + ox; B.y0[i] = 60 + oy; B.z0[i] = -15 - DEEP + rk() * 1.6; // sale de la galeria
    B.vx[i] = (rk() - 0.5) * 6 - ox * 0.14; B.vy[i] = 2 + rk() * 8 + oy * 0.35; B.vz[i] = 6 + rk() * 10; B.k[i] = 0.004 + rk() * 0.01;
  }, 0.26);
  const rS = new Float32Array(NR), rW = new Float32Array(NR * 3), rRot = new Float32Array(NR * 3), rCol = new Uint8Array(NR);
  const cmat = ['#8f7a64', '#82705d', '#766657', '#6a5a4b', '#948a7c', '#a09384', '#97705a', '#7d8a7c'].map((h) => new THREE.Color(h));
  for (let i = 0; i < NR; i++) {
    const gran = rk() < 0.12; rS[i] = 0.8 * (gran ? 1.0 + rk() * 0.9 : (rk() < 0.55 ? 0.14 + rk() * 0.3 : 0.4 + rk() * 0.9)); rCol[i] = (rk() * cmat.length) | 0;
    for (let a = 0; a < 3; a++) { rW[i * 3 + a] = rk() * 6 - 3; rRot[i * 3 + a] = rk() * 3; } rocas.gy[i] = SUELO + rS[i] * 0.4;
  }
  // se recalcula el impacto con la altura de apoyo real de cada roca
  // la roca se apoya en el TERRENO real del punto de impacto (no en un plano fijo): dos pasadas (impacto -> altura del suelo ahi -> nuevo impacto)
  for (let i = 0; i < NR; i++) for (let pasada = 0; pasada < 3; pasada++) {
    const k = rocas.k[i], vy = rocas.vy[i], y0 = rocas.y0[i]; let lo = 0, hi = 60;
    for (let it = 0; it < 28; it++) { const m = (lo + hi) / 2; if (y0 + (vy + G / k) * (1 - Math.exp(-k * m)) / k - G * m / k - rocas.gy[i] > 0) lo = m; else hi = m; }
    const f = (1 - Math.exp(-k * (lo + hi) / 2)) / k, xi = rocas.x0[i] + rocas.vx[i] * f, zi = rocas.z0[i] + rocas.vz[i] * f;
    let h = SUELO; try { h = alturaTerreno(xi, zi); } catch (e) { } if (!(h > 40 && h < 80)) h = SUELO;
    rocas.gy[i] = h + rS[i] * 0.4;
  }
  for (let i = 0; i < NR; i++) {
    const k = rocas.k[i], vy = rocas.vy[i], y0 = rocas.y0[i], gy = rocas.gy[i]; let lo = 0, hi = 60; for (let it = 0; it < 28; it++) { const m = (lo + hi) / 2; if (y0 + (vy + G / k) * (1 - Math.exp(-k * m)) / k - G * m / k - gy > 0) lo = m; else hi = m; }
    const ti = (lo + hi) / 2, f = (1 - Math.exp(-k * ti)) / k, ek = Math.exp(-k * ti); rocas.ti[i] = ti; rocas.xi[i] = rocas.x0[i] + rocas.vx[i] * f; rocas.zi[i] = rocas.z0[i] + rocas.vz[i] * f;
    rocas.vx1[i] = rocas.vx[i] * ek * 0.6; rocas.vz1[i] = rocas.vz[i] * ek * 0.6; rocas.up[i] = 0.26 * Math.abs((vy + G / k) * ek - G / k);
  }
  // facetas planas y tono oscuro: con el fogonazo de frente, las normales suaves se veían como papel
  const matRoca = matMineral('#b4aaa0'); matRoca.flatShading = true;
  const rocasMesh = new THREE.InstancedMesh(geoRoca(7, 1), matRoca, NR); rocasMesh.userData.roca = ['peq', 0]; rocasMesh.frustumCulled = false; rocasMesh.castShadow = !movil; rocasMesh.instanceMatrix.setUsage(DINAMICO);
  for (let i = 0; i < NR; i++) rocasMesh.setColorAt(i, cmat[rCol[i]]);
  rocasMesh.instanceColor.needsUpdate = true; scene.add(rocasMesh);
  // cristales (malaquita, azurita, cobre nativo, calcopirita) pegados a la roca: brillan con el sol al girar
  const NC = Math.round(NR * 1.35); const crIdx = new Uint16Array(NC), crLoc = []; const rc = rng(5150);
  const crGeo = new THREE.IcosahedronGeometry(0.75, 0);
  const crMat = new THREE.MeshStandardMaterial({ color: '#ffffff', metalness: 0.6, roughness: 0.45, flatShading: true, emissive: '#143a2c', emissiveIntensity: 0.25, envMapIntensity: 0.7 });
  const crMesh = new THREE.InstancedMesh(crGeo, crMat, NC); crMesh.frustumCulled = false; crMesh.instanceMatrix.setUsage(DINAMICO);
  const pal = ['#2faa7a', '#25936a', '#d98550', '#c4703a', '#2e63c4', '#c9a227', '#3fbf8e'].map((h) => new THREE.Color(h));
  { const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), pp = new THREE.Vector3(), sc0 = new THREE.Vector3();
    for (let j = 0; j < NC; j++) {
      const i = j % NR; crIdx[j] = i; dir.set(rc() - 0.5, rc() - 0.35, rc() - 0.5).normalize(); q0.setFromUnitVectors(up, dir); q1.setFromAxisAngle(up, rc() * TAU); q0.multiply(q1);
      const s = 0.1 + rc() * 0.2; pp.copy(dir).multiplyScalar(0.78 + rc() * 0.08); sc0.set(s, s, s); const m = new THREE.Matrix4().compose(pp, q0, sc0); crLoc.push(m); crMesh.setColorAt(j, pal[(rc() * pal.length) | 0]);
    } crMesh.instanceColor.needsUpdate = true; scene.add(crMesh); }
  // fogonazo y fenómenos de la onda
  const glow = crearGlow();
  const spr = (c) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: c, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, opacity: 0, fog: false })); s.renderOrder = 9; // sin depthTest: las rocas no recortan el resplandor en láminas blancas
 s.visible = false; scene.add(s); return s; };
  const sNucleo = spr('#fffdf0'), sBola = spr('#ffb25a'), sHalo = spr('#ffcf9a'), sRayo = spr('#ffe2b0');
  [sNucleo, sBola, sHalo, sRayo].forEach((s) => s.position.set(BX, 63.8, BZ + 1));
  const matOnda = (frag, uni) => new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: 'varying vec3 vN;varying vec3 vV;varying vec2 vU;void main(){vU=uv;vN=normalize(normalMatrix*normal);vec4 mv=modelViewMatrix*vec4(position,1.0);vV=normalize(-mv.xyz);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'uniform float uA;uniform vec3 uC;uniform float uSeed;varying vec3 vN;varying vec3 vV;varying vec2 vU;\n#include <common>\nvoid main(){' + frag + 'if(a<0.003)discard;gl_FragColor=vec4(uC,a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
  const cascara = new THREE.Mesh(new THREE.SphereGeometry(1, 44, 22, 0, TAU, 0, Math.PI / 2), matOnda('float f=1.0-abs(dot(normalize(vN),normalize(vV)));float a=(pow(f,4.5)*0.7)*uA;', { uA: { value: 0 }, uC: { value: new THREE.Color('#fff0d8') }, uSeed: { value: 0 } }));
  cascara.position.set(BX, SUELO, BZ); cascara.visible = false; cascara.renderOrder = 8; cascara.frustumCulled = false; scene.add(cascara);
  const anillo = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matOnda('vec2 q=vU-0.5;float r=length(q)*2.0;float an=atan(q.y,q.x);float br=0.55+0.45*sin(an*7.0+uSeed)*sin(an*13.0-uSeed*2.0);float a=(exp(-pow((r-0.84)/0.07,2.0))*br+0.1*(1.0-r)*br)*uA*(1.0-smoothstep(0.93,1.0,r));', { uA: { value: 0 }, uC: { value: new THREE.Color('#f6e4c8') }, uSeed: { value: 1.7 } }));
  anillo.rotation.x = -Math.PI / 2; anillo.position.set(BX, SUELO + 0.2, BZ); anillo.visible = false; anillo.renderOrder = 8; anillo.frustumCulled = false; scene.add(anillo);
  // llamas (aditivas)
  const fl = rng(31); const FL = [];
  for (let i = 0; i < nFlame; i++) { const a = fl() * TAU, el = (fl() - 0.2) * 1.1; const sp = 5 + fl() * 17; FL.push({ x: BX + (fl() - 0.5) * 5.5, y: 61 + fl() * 3.8, z: BZ - 2 + fl() * 3, dx: Math.cos(a) * Math.cos(el) * 0.8 * sp, dy: (Math.sin(el) * 0.9 + 0.35) * sp * 0.8, dz: (Math.abs(Math.sin(a)) * Math.cos(el) + 0.25) * sp, k: 1.8 + fl() * 1.6, life: 0.5 + fl() * 0.9, s: 3 + fl() * 5, g: 0.8 + fl() * 1.4 }); PAd.cell[LA.flame + i] = 4; }
  // chispas incandescentes con 3 fantasmas de estela
  const sk = rng(909); const spk = crearBal(nSpk / 4 | 0, (B, i) => {
    const a = sk() * TAU, el = (sk() - 0.1) * 1.2, sp = 8 + sk() * 24; B.x0[i] = BX + (sk() - 0.5) * 5.5; B.y0[i] = 61 + sk() * 4; B.z0[i] = BZ - 2 + sk() * 3;
    B.vx[i] = Math.cos(a) * Math.cos(el) * sp * 0.8; B.vy[i] = (Math.sin(el) + 0.45) * sp * 0.7; B.vz[i] = (Math.abs(Math.sin(a)) * Math.cos(el) + 0.2) * sp; B.k[i] = 0.25 + sk() * 0.5; B.gy[i] = SUELO + 0.08;
  }, 0.4);
  const spkT = new Float32Array(spk.n), spkL = new Float32Array(spk.n), spkS = new Float32Array(spk.n);
  for (let i = 0; i < spk.n; i++) { spkT[i] = sk() * 0.18; spkL[i] = 1.2 + sk() * 2.6; spkS[i] = 0.08 + sk() * 0.14; for (let g = 0; g < 4; g++) PAd.cell[LA.spk + i * 4 + g] = 5; }
  // nube de polvo, humo, oleada de suelo y neblina
  const dk = rng(515);
  const BL = []; for (let i = 0; i < nBillow; i++) { const a = dk() * TAU, el = Math.pow(dk(), 0.6) * 1.2; BL.push({ x: BX + (dk() - 0.5) * 6, y: 61 + dk() * 4, z: -15 - DEEP + dk() * 4, dx: Math.cos(a) * Math.cos(el) * 0.8, dy: Math.sin(el) * 1.1 + 0.15, dz: Math.abs(Math.sin(a)) * Math.cos(el) + 0.25, v: 4 + dk() * 12, k: 0.35 + dk() * 0.5, lift: 0.7 + dk() * 0.8, s: 3.5 + dk() * 7, a: 0.3 + dk() * 0.35, ph: dk() * TAU, ph2: dk() * TAU, ph3: dk() * TAU, sw: 0.8 + dk() * 2 }); }
  const SG = []; for (let i = 0; i < nSurge; i++) { const th = (dk() - 0.5) * 3.7; SG.push({ th, R: (14 + dk() * 26) * (0.7 + 0.5 * Math.cos(th * 0.8)), k: 0.7 + dk() * 0.7, s: 4 + dk() * 6, a: 0.28 + dk() * 0.3, h: 0.2 + dk() * 2.4, ph: dk() * TAU }); }
  const HZ = []; for (let i = 0; i < nHaze; i++) HZ.push({ x: BX + (dk() - 0.5) * 36, y: 64 + dk() * 8, z: -10 + (dk() - 0.3) * 20, vy: 0.4 + dk() * 1.1, s: 12 + dk() * 14, a: 0.07 + dk() * 0.11, t0: dk() * 0.8, ph: dk() * TAU, dx: (dk() - 0.3) * 2.2, dz: dk() * 3 });
  const HM = []; for (let i = 0; i < nHumo; i++) HM.push({ x: BX + (dk() - 0.5) * 6, y: 61 + dk() * 4, z: -15 - DEEP + dk() * 4, t0: dk() * 0.7, rise: 7 + dk() * 12, hx: (dk() - 0.3) * 6, hz: dk() * 5, s: 5 + dk() * 8, a: 0.2 + dk() * 0.16, tone: 0.28 + dk() * 0.16, ph: dk() * TAU });
  // polvo de impacto de las rocas más grandes
  const impR = []; { const idx = Array.from({ length: NR }, (_, i) => i).sort((a, b) => rS[b] - rS[a]); const nr = Math.max(2, Math.floor(nImp / 3)); for (let i = 0; i < nr; i++) impR.push(idx[i]); }
  // precuenta: polvo y guijarros que se desprenden del frente
  // agujeros de voladura (mechas que parpadean en la cuenta regresiva)
  const HOLES = []; for (let ix = 0; ix < 5; ix++) for (let iy = 0; iy < 4; iy++) HOLES.push([BX + (ix - 2) * 1.05, 60.9 + iy * 0.82 + (ix % 2) * 0.45, -14.7 - DEEP]); // barrenos del frente del socavon
  // ambiente: motas de polvo y neblina baja ligadas al mundo (se envuelven alrededor del foco)
  const mt = rng(1313); const MT = []; for (let i = 0; i < nMote; i++) MT.push({ x: mt() * 64, y: mt() * 20, z: mt() * 64, wx: 0.25 + mt() * 0.5, wy: 0.04 + mt() * 0.1, wz: (mt() - 0.5) * 0.2, s: 0.05 + mt() * 0.09, a: 0.25 + mt() * 0.4, ph: mt() * TAU });
  const AG = []; for (let i = 0; i < nAmbG; i++) AG.push({ x: mt() * 100, y: mt() * 10, z: mt() * 100, wx: 0.4 + mt() * 0.6, s: 3 + mt() * 5, a: 0.05 + mt() * 0.06, ph: mt() * TAU });
  // chancadora, pila, burbujas
  const CH = []; for (let i = 0; i < nChis; i++) CH.push({ ph: mt(), vx: (mt() - 0.5) * 8, vy: 2 + mt() * 6, vz: (mt() - 0.5) * 8, s: 0.08 + mt() * 0.12, gate: mt() }); for (let i = 0; i < nChis; i++) PAd.cell[LA.chis + i] = 5;
  const pc = Object.assign({ x: 217, z: 705, y: 0.3, r: 8, h: 6.4 }, opts.pila || {}); const PL = []; { const r8 = rng(8); for (let i = 0; i < nPila; i++) { const a = r8() * TAU, t = Math.pow(r8(), 0.7), rad = pc.r * (1 - t) * 0.92; PL.push({ x: pc.x + Math.cos(a) * rad, y: pc.y + pc.h * t, z: pc.z + Math.sin(a) * rad, s: 0.35 + r8() * 0.55, w: 2 + r8() * 5, ph: r8() * 50 }); PAd.cell[LA.pila + i] = 5; } }
  let BB = null; // burbujas de espuma [x,y,z,blobSize,fase,vida,desp x, desp z]
  for (let i = 0; i < nMecha; i++) PAd.cell[LA.mecha + i] = 5; for (let i = 0; i < nMote; i++) PAd.cell[LA.mote + i] = 4;
  for (let i = 0; i < nPre; i++) { PN.cell[LN.pre + i] = (i % 4); } for (let i = 0; i < nPeb; i++) PN.cell[LN.peb + i] = 7;
  for (let i = 0; i < nEsp; i++) PN.cell[LN.espuma + i] = 6; for (let i = 0; i < nAmbG; i++) PN.cell[LN.ambG + i] = i % 4;
  PN.A.cell.needsUpdate = PN.A.glint.needsUpdate = PAd.A.cell.needsUpdate = PAd.A.glint.needsUpdate = true;

  // ---------------- estado ----------------
  const ST = { tt: 0, u: -1, lento: 1, sac: 0, dx: 0, dy: 0, dz: 0, dfov: 0, flash: 0, shake: { x: 0, y: 0, z: 0 }, fovExtra: 0, luz: { i: 0, x: BX, y: 66, z: BZ + 4 }, onda: { x: BX, y: SUELO, z: BZ, radio: 0, fuerza: 0 }, activo: false };
  let frame = 0, ttPrev = -1, dayPrev = -1, blastLimpio = true, preLimpio = true, rocasEstado = 0, v2 = new THREE.Vector2(), v3 = new THREE.Vector3(), v3b = new THREE.Vector3();
  const TTMAX = 11.5;
  const limpiar = (P, o, n) => { P.alpha.fill(0, o, o + n); P.sucio = true; };
  const dm = new THREE.Matrix4(), cm = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
  const PPN = PN.pos, CN = PN.col, SN = PN.size, AN = PN.alpha, RN = PN.rot;
  const PPA = PAd.pos, CA = PAd.col, SA = PAd.size, AA = PAd.alpha, RA = PAd.rot;

  // tiempo de escena con cámara lenta al inicio (derivada 0 en u=0); w = u / duración de scroll de la voladura
  const tiempoExt = opts.tiempo; // p. ej. tiempoVoladura de camara.js: así cámara y efectos comparten el mismo tt
  function tiempo(u) {
    if (u <= 0) { ST.tt = 0; ST.lento = 1; return; }
    if (tiempoExt) { ST.tt = tiempoExt(u); const h = 0.0008, r = (tiempoExt(u + h) - tiempoExt(Math.max(0, u - h))) / (u > h ? 2 * h : u + h); ST.lento = clamp(r / (5.4 / 0.085), 0.08, 1); return; } const w = u / 0.085; ST.tt = 5.8 * Math.pow(w, 1.7); ST.lento = clamp(1.7 * Math.pow(w, 0.7), 0.08, 1); }

  function voladura(tt, day) {
    // ---- grava fina
    const limG = Math.floor(nGrava * (cal.particulas !== undefined ? cal.particulas : 1)); const fade = (1 - sstep(7, 10.5, tt)) * 0.95 * sstep(0, 0.03, tt);
    for (let i = 0; i < nGrava; i++) {
      const o = LN.grava + i; if (i >= limG) { AN[o] = 0; continue; }
      evalBal(grava, i, tt); PPN[o * 3] = _x; PPN[o * 3 + 1] = _y; PPN[o * 3 + 2] = _z; SN[o] = gSize[i]; AN[o] = fade; RN[o] = i * 1.7;
      CN[o * 3] = gCol[i * 3] * day; CN[o * 3 + 1] = gCol[i * 3 + 1] * day; CN[o * 3 + 2] = gCol[i * 3 + 2] * day;
    }
    // ---- oleada de polvo a ras del suelo
    const gl = tt < 0.9 ? 1 - sstep(0.1, 0.9, tt) : 0; // lit by the fireball early on
    for (let i = 0; i < nSurge; i++) {
      const o = LN.surge + i, s = SG[i]; const d = s.R * (1 - Math.exp(-s.k * tt));
      PPN[o * 3] = BX + Math.sin(s.th) * d + Math.sin(tt * 0.8 + s.ph) * 0.8 * (1 - Math.exp(-tt)); PPN[o * 3 + 2] = BZ + 1 + Math.cos(s.th) * d; PPN[o * 3 + 1] = SUELO + 0.5 + s.h * (1 - Math.exp(-tt * 0.7)) + 0.3 * Math.sin(tt * 1.3 + s.ph);
      SN[o] = s.s * (1 + 2.3 * (1 - Math.exp(-tt * 0.5))); AN[o] = s.a * sstep(0.03, 0.3, tt) * Math.exp(-Math.max(0, tt - 1.4) * 0.3) * (1 - sstep(9, 11.4, tt)); RN[o] = s.ph + tt * 0.12;
      const c = lerp(0.82, 0.6, clamp(tt / 6)); CN[o * 3] = (c + gl * 0.18) * day; CN[o * 3 + 1] = (c * 0.87 + gl * 0.05) * day; CN[o * 3 + 2] = c * 0.72 * day * (1 - gl * 0.25);
    }
    // ---- nube principal por capas con turbulencia
    for (let i = 0; i < nBillow; i++) {
      const o = LN.billow + i, d = BL[i]; const reco = (1 - Math.exp(-d.k * tt)) / d.k; const sw = d.sw * (1 - Math.exp(-tt * 0.8));
      let y = d.y + d.dy * d.v * reco * 0.9 + d.lift * Math.pow(tt, 0.92) * 1.2 + Math.sin(tt * 0.9 + d.ph2) * sw * 0.6;
      PPN[o * 3] = d.x + d.dx * d.v * reco + Math.sin(tt * 0.7 + d.ph) * sw + tt * 0.55; PPN[o * 3 + 1] = Math.max(SUELO + 0.6, y); PPN[o * 3 + 2] = d.z + d.dz * d.v * reco + Math.cos(tt * 0.6 + d.ph3) * sw + tt * 0.1;
      SN[o] = d.s * (1 + 2.3 * (1 - Math.exp(-tt * 0.55))); AN[o] = d.a * sstep(0, 0.12, tt) * Math.exp(-Math.max(0, tt - 1.3) * 0.22) * (1 - sstep(9, 11.4, tt)); RN[o] = d.ph + tt * (0.1 + d.sw * 0.05);
      const c = lerp(0.84, 0.54, clamp(tt / 7)); const fire = gl * (1 - clamp(i % 7 / 7) * 0.4); CN[o * 3] = (c + fire * 0.2) * day; CN[o * 3 + 1] = (c * 0.88 + fire * 0.04) * day; CN[o * 3 + 2] = c * 0.72 * day * (1 - fire * 0.3);
    }
    // ---- neblina alta y larga
    for (let i = 0; i < nHaze; i++) {
      const o = LN.haze + i, h = HZ[i]; const a = Math.max(0, tt - h.t0);
      PPN[o * 3] = h.x + h.dx * a + Math.sin(a * 0.3 + h.ph) * 2; PPN[o * 3 + 1] = h.y + h.vy * a; PPN[o * 3 + 2] = h.z + h.dz * a; SN[o] = h.s * (1 + 0.8 * (1 - Math.exp(-a * 0.3)));
      AN[o] = h.a * sstep(0, 1.2, a) * (1 - sstep(8.5, 11.4, tt)); RN[o] = h.ph + a * 0.04; const c = 0.72 * day; CN[o * 3] = c; CN[o * 3 + 1] = c * 0.9; CN[o * 3 + 2] = c * 0.78;
    }
    // ---- humo oscuro de la pólvora que sube
    for (let i = 0; i < nHumo; i++) {
      const o = LN.humo + i, h = HM[i]; const a = Math.max(0, tt - h.t0); const kk = 1 - Math.exp(-a * 0.28);
      PPN[o * 3] = h.x + h.hx * kk + Math.sin(a * 0.8 + h.ph) * 1.2 * kk; PPN[o * 3 + 1] = Math.max(SUELO + 0.8, h.y + h.rise * kk * 1.5); PPN[o * 3 + 2] = h.z + h.hz * kk + Math.cos(a * 0.7 + h.ph) * 1.0 * kk;
      SN[o] = h.s * (1 + 2 * (1 - Math.exp(-a * 0.4))); AN[o] = h.a * sstep(0, 0.5, a) * (tt < h.t0 ? 0 : 1) * Math.exp(-Math.max(0, a - 3) * 0.16) * (1 - sstep(9, 11.4, tt)); RN[o] = h.ph + a * 0.15;
      const c = (h.tone + 0.22 * clamp(a / 8)) * day, hy = clamp((PPN[o * 3 + 1] - SUELO) / 22); const cc = c * (0.8 + 0.4 * hy); CN[o * 3] = cc; CN[o * 3 + 1] = cc * 0.93; CN[o * 3 + 2] = cc * 0.84;
    }
    // ---- polvo al caer las rocas grandes
    for (let r = 0; r < impR.length; r++) {
      const ri = impR[r]; for (let j = 0; j < 3; j++) {
        const o = LN.imp + r * 3 + j; if (o >= LN.imp + nImp) break; const a = tt - (rocas.ti[ri] + j * 0.05);
        if (a < 0 || a > 3) { AN[o] = 0; continue; }
        PPN[o * 3] = rocas.xi[ri] + (j - 1) * 0.5 + a * 0.4 * (j - 1); PPN[o * 3 + 1] = (rocas.gy[ri] - rS[ri] * 0.4) + 0.4 + a * 0.55 + j * 0.15; PPN[o * 3 + 2] = rocas.zi[ri] + a * 0.3;
        SN[o] = (1.4 + j * 0.5 + rS[ri] * 1.2) * (1 + 1.8 * (1 - Math.exp(-a * 1.8))); AN[o] = 0.36 * Math.exp(-a * 1.3) * sstep(0, 0.07, a) * (1 - sstep(9, 11.4, tt)); RN[o] = ri + j + a * 0.3;
        const c = 0.72 * day; CN[o * 3] = c; CN[o * 3 + 1] = c * 0.88; CN[o * 3 + 2] = c * 0.72;
      }
    }
    PN.sucio = true;
    // ---- llamas
    for (let i = 0; i < nFlame; i++) {
      const o = LA.flame + i, f = FL[i]; const a = tt / f.life;
      if (a >= 1) { AA[o] = 0; continue; } const reco = (1 - Math.exp(-f.k * tt)) / f.k;
      PPA[o * 3] = f.x + f.dx * reco; PPA[o * 3 + 1] = f.y + f.dy * reco + f.g * tt; PPA[o * 3 + 2] = f.z + f.dz * reco; SA[o] = f.s * (0.7 + 1.9 * a); AA[o] = 0.6 * sstep(0, 0.05, a) * Math.pow(1 - a, 1.8); RA[o] = i * 2.3 + tt * 0.8;
      colChispa(clamp(a * 0.75)); CA[o * 3] = _r; CA[o * 3 + 1] = _g * 0.9; CA[o * 3 + 2] = _b * 0.8;
    }
    // ---- chispas con estela de 3 fantasmas
    const limS = Math.floor(spk.n * (cal.particulas !== undefined ? Math.max(0.5, cal.particulas) : 1));
    for (let i = 0; i < spk.n; i++) {
      const age = tt - spkT[i], life = spkL[i];
      for (let g = 0; g < 4; g++) {
        const o = LA.spk + i * 4 + g; const ta = age - g * 0.03;
        if (i >= limS || ta < 0 || ta > life) { AA[o] = 0; continue; }
        evalBal(spk, i, ta + spkT[i]); PPA[o * 3] = _x; PPA[o * 3 + 1] = _y; PPA[o * 3 + 2] = _z; const a = ta / life; colChispa(a);
        const tw = 0.75 + 0.25 * Math.sin(tt * 48 + i * 1.9); SA[o] = spkS[i] * (g === 0 ? 1.2 : 1 - g * 0.22); AA[o] = (g === 0 ? 1 : 0.5 / g) * sstep(0, 0.02, ta) * Math.pow(1 - a, 0.7) * tw * (1 - 0.5 * (1 - _air) * sstep(0.3, 0.9, a));
        CA[o * 3] = _r; CA[o * 3 + 1] = _g; CA[o * 3 + 2] = _b; RA[o] = i + g;
      }
    }
    PAd.sucio = true;
  }
  function limpiarVoladura() {
    for (const k of ['grava', 'surge', 'billow', 'haze', 'humo', 'imp']) limpiar(PN, LN[k], { grava: nGrava, surge: nSurge, billow: nBillow, haze: nHaze, humo: nHumo, imp: nImp }[k]);
    limpiar(PAd, LA.flame, nFlame); limpiar(PAd, LA.spk, nSpk);
  }
  // fogonazo, bola de fuego, halo, rayo anamórfico, onda de choque y luz (cada cuadro; coste mínimo)
  function fenomenos(tt, des) {
    ST.flash = des ? (1 - Math.exp(-tt * 90)) * (0.62 * Math.exp(-tt * 9) + 0.38 * Math.exp(-tt * 2.3)) * 0.25 : 0;
    const vis = des && tt < 3;
    sNucleo.visible = sBola.visible = sHalo.visible = sRayo.visible = vis;
    if (vis) {
      const n = 1 - Math.exp(-tt * 70);
      let e = 10 + 36 * (1 - Math.exp(-tt * 8)); sNucleo.scale.set(e, e, 1); sNucleo.material.opacity = n * Math.exp(-tt * 9) * 0.35;
      e = 7 + 34 * (1 - Math.exp(-tt * 3.2)); sBola.scale.set(e, e * 0.9, 1); sBola.material.opacity = n * 0.2 * Math.exp(-tt * 2.6); const k = clamp(tt / 1.6); sBola.material.color.setRGB(1, lerp(0.86, 0.38, k), lerp(0.52, 0.1, k));
      e = 40 + 110 * (1 - Math.exp(-tt * 2.2)); sHalo.scale.set(e, e * 0.85, 1); sHalo.material.opacity = n * 0.08 * Math.exp(-tt * 2.1);
      sRayo.scale.set(120 * (1 - Math.exp(-tt * 20)) + 10, 2.2 + 3 * tt, 1); sRayo.material.opacity = n * 0.3 * Math.exp(-tt * 6);
    }
    const sh = des && tt < 1.8; cascara.visible = sh; anillo.visible = des && tt < 3.2;
    if (sh) { const R = 4 + 78 * (1 - Math.exp(-tt * 2.6)); cascara.scale.setScalar(R); cascara.material.uniforms.uA.value = 0.12 * Math.exp(-tt * 2.1) * sstep(0, 0.02, tt); ST.onda.radio = R; ST.onda.fuerza = cascara.material.uniforms.uA.value * 5; } else { ST.onda.radio = 0; ST.onda.fuerza = 0; }
    if (anillo.visible) { const R = 3 + 54 * (1 - Math.exp(-tt * 1.7)); anillo.scale.setScalar(R); anillo.material.uniforms.uA.value = 0.65 * Math.exp(-tt * 1.4) * sstep(0, 0.04, tt); anillo.material.uniforms.uSeed.value = 1.7; }
    ST.luz.i = des && tt < 3 ? (1 - Math.exp(-tt * 60)) * (800 * Math.exp(-tt * 4.2) + 350 * Math.exp(-tt * 1.15)) : 0;
  }
  // rocas y cristales
  function actualizarRocas(tt, des) {
    if (!des) { if (rocasEstado !== 0) { dm.makeScale(0, 0, 0); for (let i = 0; i < NR; i++) rocasMesh.setMatrixAt(i, dm); for (let j = 0; j < NC; j++) crMesh.setMatrixAt(j, dm); rocasMesh.instanceMatrix.needsUpdate = crMesh.instanceMatrix.needsUpdate = true; rocasEstado = 0; } return; }
    if (tt > 16 && rocasEstado === 2) return;
    for (let i = 0; i < NR; i++) {
      evalBal(rocas, i, tt); const ti = rocas.ti[i]; const d = tt - ti; if (d > 0) { const hh = _y - rocas.gy[i]; let th = rocas.gy[i] - rS[i] * 0.4; try { th = alturaTerreno(_x, _z); } catch (e) { } _y = th + rS[i] * 0.4 + hh; } // tras caer, la roca rueda: sigue el terreno donde se detiene
       const ang = 2.2 * (Math.min(tt, ti) + (d > 0 ? (1 - Math.exp(-d * 3)) / 3 * 0.5 : 0));
      ps.set(_x, _y, _z); eu.set(rRot[i * 3] + rW[i * 3] * ang, rRot[i * 3 + 1] + rW[i * 3 + 1] * ang, rRot[i * 3 + 2] + rW[i * 3 + 2] * ang); q.setFromEuler(eu); const e = rS[i]; sc.set(e * 1.2, e * 0.85, e);
      dm.compose(ps, q, sc); rocasMesh.setMatrixAt(i, dm); rocasMesh.getMatrixAt(i, cm); // cm = dm
      for (let j = i; j < NC; j += NR) { dm.multiplyMatrices(cm, crLoc[j]); crMesh.setMatrixAt(j, dm); }
    }
    rocasMesh.instanceMatrix.needsUpdate = crMesh.instanceMatrix.needsUpdate = true; rocasMesh.castShadow = !!cal.sombras || (cal.sombras === undefined && !movil); rocasEstado = tt > 16 ? 2 : 1;
  }
  // cuenta regresiva: polvo y gravilla que se desprende y mechas que parpadean
  function precuenta(p, t, day) {
    const pre = p < PB ? sstep(PB - 0.05, PB - 0.004, p) : 0;
    if (pre <= 0.001) { if (!preLimpio) { limpiar(PN, LN.pre, nPre); limpiar(PN, LN.peb, nPeb); limpiar(PAd, LA.mecha, nMecha); preLimpio = true; } return; }
    preLimpio = false;
    for (let i = 0; i < nPre; i++) {
      const o = LN.pre + i, s1 = SD1[o], s2 = SD2[o]; const a = frac(t * (0.45 + s1 * 0.4) + s2);
      PPN[o * 3] = BX + (s1 - 0.5) * 22 + Math.sin(t * 40 + s2 * 20) * 0.05 * pre; PPN[o * 3 + 1] = 60 + 2 + s2 * 9 - a * 3.2; PPN[o * 3 + 2] = BZ - 1.8 + s1 * 1.2; SN[o] = 0.9 + a * 2.6 + s2 * 1.2; AN[o] = 0.2 * pre * Math.sin(Math.PI * a); RN[o] = s2 * 6 + a;
      const c = 0.78 * day; CN[o * 3] = c; CN[o * 3 + 1] = c * 0.88; CN[o * 3 + 2] = c * 0.72;
    }
    for (let i = 0; i < nPeb; i++) {
      const o = LN.peb + i, s1 = SD1[o], s2 = SD2[o]; const a = frac(t * (0.7 + s1 * 0.8) + s2), tf = a * 0.9; const y = 60 + 3 + s2 * 8 - 0.5 * G * tf * tf * 1.4;
      PPN[o * 3] = BX + (s1 - 0.5) * 22; PPN[o * 3 + 1] = Math.max(SUELO + 0.1, y); PPN[o * 3 + 2] = BZ - 1.5 + s1 * 2 + tf * 0.6; SN[o] = 0.07 + s2 * 0.1; AN[o] = 0.85 * pre * (y > SUELO ? 1 : 0); RN[o] = s1 * 6;
      const c = (0.35 + s1 * 0.25) * day; CN[o * 3] = c; CN[o * 3 + 1] = c * 0.86; CN[o * 3 + 2] = c * 0.7; PN.glint[o] = 0;
    }
    const f2 = sstep(PB - 0.045, PB - 0.02, p);
    for (let h = 0; h < nMecha; h++) {
      const o = LA.mecha + h, hh = HOLES[(h >> 1) % HOLES.length]; const bl = 0.45 + 0.55 * Math.sin(t * (13 + (h % 7) * 1.4 + pre * 14) + h * 1.7);
      PPA[o * 3] = hh[0] + (h & 1) * 0.06; PPA[o * 3 + 1] = hh[1] + 0.05; PPA[o * 3 + 2] = hh[2] + 0.7; SA[o] = (h & 1) ? 0.22 : 0.5; AA[o] = f2 * Math.max(0, bl) * ((h & 1) ? 0.6 : 0.35); CA[o * 3] = 1; CA[o * 3 + 1] = 0.62; CA[o * 3 + 2] = 0.22; RA[o] = h;
    }
    PN.sucio = PAd.sucio = true; PN.A.glint.needsUpdate = true;
  }
  // emisores continuos (estelas de camiones, caída de mineral, humo de escape, vapor)
  function emitir(e, t, day) {
    const n = e.n, i0 = e.i0, stat = e.back0 === 0, back = e.back0 * e.v * e.sc, perx = -e.bz, perz = e.bx;
    for (let k = 0; k < n; k++) {
      const o = i0 + k, s1 = SD1[o], s2 = SD2[o]; const age = frac((k + s1 * 0.8) / n + t * e.rate);
      let x, z;
      if (stat) { const ang = s1 * TAU * 5, rad = e.spread * e.sc * Math.sqrt(s2) * (0.5 + 0.5 * age); x = e.x + Math.cos(ang) * rad; z = e.z + Math.sin(ang) * rad; }
      else { const lat = ((k & 1) ? 1 : -1) * e.ancho + (s1 - 0.5) * e.spread * (0.4 + age * 1.6); const s = age * back; x = e.x + e.bx * s + perx * lat; z = e.z + e.bz * s + perz * lat; }
      x += e.wx * age * 5 + Math.sin(t * 0.9 + s1 * 40) * e.turb * age; z += e.wz * age * 5 + Math.cos(t * 1.1 + s2 * 40) * e.turb * age;
      PPN[o * 3] = x; PPN[o * 3 + 1] = e.y + 0.4 + e.rise * e.sc * (stat ? age : Math.sqrt(age)) ; PPN[o * 3 + 2] = z;
      SN[o] = (e.s0 + e.grow * age) * e.sc; AN[o] = e.a0 * e.v * sstep(0, 0.07, age) * Math.pow(1 - age, 1.7); RN[o] = s1 * TAU + age * (s2 - 0.5) * 2.2;
      const l = 1 + age * 0.08; CN[o * 3] = e.c[0] * day * l; CN[o * 3 + 1] = e.c[1] * day * l; CN[o * 3 + 2] = e.c[2] * day * l;
    }
    PN.sucio = true;
  }

  function ambiente(foco, t, k, noche) {
    const hx = 32, hy = 10, hz = 32, wrap = (v, B) => v - B * Math.floor(v / B + 0.5);
    for (let i = 0; i < nMote; i++) {
      const m = MT[i], o = LA.mote + i;
      const rx = wrap(m.x + m.wx * t - foco.x, 64), ry = wrap(m.y + m.wy * t + 1.5 * Math.sin(t * 0.3 + m.ph) - foco.y, 20), rz = wrap(m.z + m.wz * t - foco.z, 64);
      const ed = Math.max(Math.abs(rx) / hx, Math.abs(ry) / hy, Math.abs(rz) / hz); const bl = 0.7 + 0.3 * Math.sin(t * 1.7 + m.ph * 3);
      PPA[o * 3] = foco.x + rx; PPA[o * 3 + 1] = foco.y + ry; PPA[o * 3 + 2] = foco.z + rz; SA[o] = m.s; AA[o] = m.a * k * (1 - ed * ed * ed * ed) * bl * (1 - 0.8 * noche); RA[o] = m.ph;
      CA[o * 3] = 1; CA[o * 3 + 1] = 0.93; CA[o * 3 + 2] = 0.78;
    }
    for (let i = 0; i < nAmbG; i++) {
      const m = AG[i], o = LN.ambG + i;
      const rx = wrap(m.x + m.wx * t - foco.x, 100), rz = wrap(m.z - foco.z + Math.sin(t * 0.05 + m.ph) * 4, 100); const ed = Math.max(Math.abs(rx), Math.abs(rz)) / 50;
      PPN[o * 3] = foco.x + rx; PPN[o * 3 + 1] = foco.y - 1.5 + m.y + Math.sin(t * 0.2 + m.ph) * 0.6; PPN[o * 3 + 2] = foco.z + rz; SN[o] = m.s; AN[o] = m.a * k * (1 - ed * ed * ed * ed) * (1 - 0.7 * noche); RN[o] = m.ph + t * 0.02;
      const c = 0.8 * (1 - 0.75 * noche); CN[o * 3] = c; CN[o * 3 + 1] = c * 0.88; CN[o * 3 + 2] = c * 0.74;
    }
    PN.sucio = PAd.sucio = true;
  }
  let ch = { x: 0, y: 0, z: 0, v: 0, tv: 0, frame: -1, prev: 0 }, pilaV = 0, pilaPrev = 0;
  function chancadoraFx(t, dt) {
    ch.v += (ch.tv - ch.v) * (1 - Math.exp(-dt * 3));
    for (let i = 0; i < nChis; i++) {
      const c = CH[i], o = LA.chis + i; const per = 1.9, age = frac(t / per + c.ph) * per;
      if (age > 0.9 || c.gate > ch.v) { AA[o] = 0; continue; }
      PPA[o * 3] = ch.x + c.vx * age; PPA[o * 3 + 1] = ch.y + c.vy * age - 0.5 * G * age * age; PPA[o * 3 + 2] = ch.z + c.vz * age; SA[o] = c.s; const a = age / 0.9; AA[o] = 0.9 * (1 - a) * (0.7 + 0.3 * Math.sin(t * 40 + i)); colChispa(a * 0.8); CA[o * 3] = _r; CA[o * 3 + 1] = _g; CA[o * 3 + 2] = _b; RA[o] = i;
    }
    PAd.sucio = true;
  }
  function pilaFx(t, vis) {
    for (let i = 0; i < nPila; i++) { const m = PL[i], o = LA.pila + i; PPA[o * 3] = m.x; PPA[o * 3 + 1] = m.y; PPA[o * 3 + 2] = m.z; SA[o] = m.s; AA[o] = vis * 0.9 * Math.pow(Math.max(0, Math.sin(t * m.w + m.ph)), 5) + vis * 0.08; CA[o * 3] = 1; CA[o * 3 + 1] = 0.82; CA[o * 3 + 2] = 0.55; RA[o] = m.ph; }
    PAd.sucio = true;
  }
  function espumaFx(t, run) {
    if (!BB) return; const n = BB.length;
    for (let j = 0; j < n; j++) {
      const b = BB[j], o = LN.espuma + j; const ph = frac(t / b.life + b.ph); const grow = sstep(0, 0.8, ph); const pop = ph > 0.9 ? (ph - 0.9) / 0.1 : 0;
      PPN[o * 3] = b.x + b.dx; PPN[o * 3 + 1] = b.y + 0.35 + 0.25 * ph; PPN[o * 3 + 2] = b.z + b.dz; SN[o] = b.s * (0.25 + 0.75 * grow) * (1 + 0.35 * pop); AN[o] = 0.85 * run * sstep(0, 0.1, ph) * (1 - pop) * (1 - pop); RN[o] = b.ph * 6; CN[o * 3] = 0.88; CN[o * 3 + 1] = 0.96; CN[o * 3 + 2] = 1;
    }
    PN.sucio = true;
  }
  function limpiarEmisor(e) { limpiar(PN, e.i0, e.n); }

  // orden de dibujo de atrás hacia adelante (conteo por cubetas de 1.5 m): la mezcla normal exige orden para que el humo no pise al polvo
  function ordenar(P) {
    const el = camera.matrixWorldInverse.elements, cnt = P.cnt, key = P.key, idx = P.idx, n = P.n, pos = P.pos, al = P.alpha; cnt.fill(0); let m = 0;
    for (let i = 0; i < n; i++) {
      if (al[i] > 0.003) { const vz = -(el[2] * pos[i * 3] + el[6] * pos[i * 3 + 1] + el[10] * pos[i * 3 + 2] + el[14]); const b = vz <= 0 ? 255 : 255 - Math.min(255, (vz * 0.66) | 0); key[i] = b; cnt[b + 1]++; m++; } else key[i] = 0;
    }
    if (m === 0) { P.pts.geometry.setDrawRange(0, 0); return; }
    for (let b = 1; b < 257; b++) cnt[b] += cnt[b - 1];
    for (let i = 0; i < n; i++) if (al[i] > 0.003) idx[cnt[key[i]]++] = i;
    P.pts.geometry.setDrawRange(0, m); P.IA.needsUpdate = true;
  }
  function actualizar(e) {
    const p = e.p, t = e.t, dt = e.dt || 0.016; frame++;
    const noche = e.noche || 0, day = 1 - 0.75 * noche;
    // escala de puntos según cámara y buffer
    if (camera && renderer) {
      renderer.getDrawingBufferSize(v2); const k = v2.y / (2 * Math.tan(camera.fov * Math.PI / 360));
      PN.mat.uniforms.uScale.value = PAd.mat.uniforms.uScale.value = k; PN.mat.uniforms.uMax.value = PAd.mat.uniforms.uMax.value = maxPunto;
    }
    PN.mat.uniforms.uTime.value = PAd.mat.uniforms.uTime.value = t;
    const u = p - PB; ST.u = u; tiempo(u); const tt = ST.tt, des = u > 0;
    // sacudida amortiguada y zoom
    if (des) { const a = (1 - Math.exp(-tt * 30)) * Math.exp(-tt * 1.5); ST.sac = a; const am = 1.1 * a; ST.dx = (Math.sin(tt * 61) + Math.sin(tt * 37 + 1)) * am * 0.5; ST.dy = Math.sin(tt * 53 + 2) * am * 0.5; ST.dz = Math.sin(tt * 47) * am * 0.25; ST.dfov = 6 * (1 - Math.exp(-tt * 25)) * Math.exp(-tt * 2.2); }
    else { const pre = sstep(PB - 0.025, PB, p); ST.sac = 0.04 * pre; ST.dx = Math.sin(t * 40) * 0.05 * pre; ST.dy = Math.sin(t * 33) * 0.05 * pre; ST.dz = 0; ST.dfov = 0; }
    ST.shake.x = ST.dx; ST.shake.y = ST.dy; ST.shake.z = ST.dz; ST.fovExtra = ST.dfov;
    fenomenos(tt, des);
    // voladura
    const act = des && tt < TTMAX; ST.activo = act;
    if (act) { if (tt !== ttPrev || day !== dayPrev) { voladura(tt, day); ttPrev = tt; dayPrev = day; } blastLimpio = false; }
    else if (!blastLimpio) { limpiarVoladura(); blastLimpio = true; ttPrev = -1; }
    actualizarRocas(tt, des);
    precuenta(p, t, day);
    // emisores
    for (let i = 0; i < E.length; i++) {
      const m = E[i]; const target = m.frame === frame - 1 || m.frame === frame ? m.tv : 0; m.v += (target - m.v) * (1 - Math.exp(-dt * 5)); if (m.v < 0.01 && target === 0) m.v = 0;
      if (m.v > 0) { emitir(m, t, day); m.prev = 1; } else if (m.prev) { limpiarEmisor(m); m.prev = 0; }
    }
    // ambiente
    let foco = e.foco; if (!foco) { if (camera) { camera.getWorldDirection(v3); v3b.copy(camera.position).addScaledVector(v3, 18); foco = v3b; } else foco = v3b.set(0, 60, 0); }
    ambiente(foco, t, e.ambiente !== undefined ? e.ambiente : 1, noche);
    // chancadora, pila, espuma
    ch.tv = ch.frame === frame ? ch.tv : 0; if (ch.v > 0.01 || ch.tv > 0) { chancadoraFx(t, dt); ch.prev = 1; } else if (ch.prev) { limpiar(PAd, LA.chis, nChis); ch.prev = 0; }
    const pv = e.pila !== undefined ? e.pila : (p > 0.8 ? sstep(0.8, 0.9, p) : 0);
    if (pv > 0.001) { pilaFx(t, pv); pilaPrev = 1; } else if (pilaPrev) { limpiar(PAd, LA.pila, nPila); pilaPrev = 0; }
    const run = e.run !== undefined ? e.run : sstep(0.69, 0.72, p);
    for (let i = 0; i < 4; i++) { const m = E[id['vapor' + i]]; if (m.frame === 1e9) m.tv = 0.9 * run; }
    if (BB) { if (run > 0.001) { espumaFx(t, run); espPrev = 1; } else if (espPrev) { limpiar(PN, LN.espuma, nEsp); espPrev = 0; } }
    if (camera) { camera.updateMatrixWorld(); ordenar(PN); }
    // subida de atributos solo si cambiaron
    for (const P of [PN, PAd]) if (P.sucio) { P.A.pos.needsUpdate = P.A.col.needsUpdate = P.A.size.needsUpdate = P.A.alpha.needsUpdate = P.A.rot.needsUpdate = true; P.sucio = false; }
    return ST;
  }
  let espPrev = 0;
  // el máximo tamaño de punto del GPU limita los sprites grandes
  let maxPunto = 380; try { const gl = renderer && renderer.getContext(); const r = gl && gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE); if (r && r[1]) maxPunto = Math.min(420, r[1]); } catch (err) { /* sin dato: 380 */ }

  const fx = {
    id, actualizar, estado: ST, tiempo, scene,
    // polvo tras un vehículo: pos (x,y,z), tan (x,z) hacia donde avanza, vel01 0..1, escala
    estela(i, pos, tan, vel01, escala = 1) {
      const m = E[i]; if (!m) return; const h = Math.hypot(tan.x, tan.z) || 1; m.x = pos.x; m.y = pos.y; m.z = pos.z; m.bx = -tan.x / h; m.bz = -tan.z / h; m.tv = clamp(vel01); m.sc = escala; m.frame = frame + 1;
    },
    // lo mismo desde un objeto 3D que avanza hacia su +z local; (lx,ly,lz) es el punto de emisión en coordenadas locales (cola)
    estelaDe(i, obj, vel01, lx = 0, ly = 0.3, lz = -2.5, escala = 1) {
      v3.set(lx, ly, lz); obj.localToWorld(v3); obj.getWorldDirection(v3b); fx.estela(i, v3, v3b, vel01, escala);
    },
    // fuente fija (caída de mineral, humo de escape, vapor)
    fuente(i, pos, inten = 1, escala = 1) { const m = E[i]; if (!m) return; m.x = pos.x; m.y = pos.y; m.z = pos.z; m.bx = 0; m.bz = 0; m.tv = clamp(inten); m.sc = escala; m.frame = frame + 1; },
    chancadora(x, y, z, run = 1) { ch.x = x; ch.y = y; ch.z = z; ch.tv = clamp(run); ch.frame = frame + 1; },
    // vapor sobre las celdas de flotación: pasa proc.vivos.celdas (cada celda con .pal)
    registrarCeldas(celdas) {
      celdas.forEach((c, i) => { const m = E[id['vapor' + i]]; if (!m || !c.pal) return; c.pal.updateWorldMatrix(true, false); c.pal.getWorldPosition(v3); m.x = v3.x; m.y = v3.y + 0.3; m.z = v3.z; m.tv = 0.9; m.frame = 1e9; });
    },
    // burbujas de espuma: base = proc.espumas.base ([x,y,z,fase,tamaño] en coordenadas del grupo), grupo = proc.g
    registrarEspuma(base, grupo) {
      if (grupo) grupo.updateWorldMatrix(true, false); const rb = rng(61); const max = nEsp; BB = [];
      for (let j = 0; j < max; j++) {
        const b = base[(j >> 1) % base.length]; v3.set(b[0], b[1], b[2]); if (grupo) grupo.localToWorld(v3);
        BB.push({ x: v3.x, y: v3.y, z: v3.z, s: 0.16 + 0.36 * rb() * b[4], life: 1.8 + rb() * 2.2, ph: rb(), dx: (rb() - 0.5) * 0.9, dz: (rb() - 0.5) * 0.9 });
      }
    },
    stats() {
      let a = 0; for (let i = 0; i < PN.n; i++) if (PN.alpha[i] > 0.004) a++; for (let i = 0; i < PAd.n; i++) if (PAd.alpha[i] > 0.004) a++;
      return { activas: a, reservadas: PN.n + PAd.n, normal: PN.n, aditiva: PAd.n, rocas: NR, cristales: NC };
    },
    dispose() { scene.remove(PN.pts, PAd.pts, rocasMesh, crMesh, sNucleo, sBola, sHalo, sRayo, cascara, anillo); PN.pts.geometry.dispose(); PAd.pts.geometry.dispose(); PN.mat.dispose(); PAd.mat.dispose(); mapa.dispose(); glow.dispose(); },
  };
  // ya registradas por defecto: los emisores de vapor arrancan apagados hasta registrarCeldas
  E.forEach((m) => { if (m.nombre.startsWith('vapor')) m.frame = -5; });
  scene.userData.efectos = fx;
  return fx;
}
