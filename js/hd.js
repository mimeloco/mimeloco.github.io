import { NEGRO, COBRE, MARCO, NUMERO } from './logo.js';
// Calidad HD de la escena 3D ACUPEX: texturas procedurales (canvas), detalle de materiales, entorno, geometría suave. Sin red, sin eval, sin workers.
import * as THREE from './vendor/three.module.min.js';
import { rng } from './util.js';
import { soldar } from './mundo.js';

export const HD = { aniso: 4, movil: false, baja: false, tex: [], ox: { value: 0 } }; // ox: óxido, se enciende cuando llega la foto (fotos.js)
const reg = (t) => { t.anisotropy = HD.aniso; HD.tex.push(t); return t; };
export function initHD(renderer, movil, baja) {
  HD.movil = movil; HD.baja = !!baja && !!movil; // baja: gama baja (escena.js); las texturas de lienzo de >512 px se suben a la mitad
  HD.aniso = Math.min(movil ? (HD.baja ? 2 : 4) : 16, renderer.capabilities.getMaxAnisotropy());
  HD.tex.forEach((t) => { t.anisotropy = HD.aniso; });
}
const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
// lienzo para letras y rótulos: en escritorio al doble de resolución, se dibuja en las mismas coordenadas
export function nitido(w, h) { const k = HD.movil ? 1 : 2; const c = lienzo(w * k, h * k), x = c.getContext('2d'); x.scale(k, k); return [c, x]; }

// ---------- ruido de valor con repetición (para texturas que empalman) ----------
function hs(x, y, s) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1013904223)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function tvn(x, y, P, s) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const m = (a) => ((a % P) + P) % P;
  const a = hs(m(ix), m(iy), s), b = hs(m(ix + 1), m(iy), s), c = hs(m(ix), m(iy + 1), s), d = hs(m(ix + 1), m(iy + 1), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function tfbm(x, y, P0, oct, s) { let r = 0, a = 0.5, f = 1, t = 0; for (let i = 0; i < oct; i++) { r += a * tvn(x * f, y * f, P0 * f, s + i * 7); t += a; f *= 2; a *= 0.5; } return r / t; }

// ---------- textura de detalle: R grano, G vetas, B motas (datos, sin color) ----------
let _det = null;
export function texDetalle() {
  if (_det) return _det;
  const S = HD.movil ? 256 : 512; const c = lienzo(S, S), x = c.getContext('2d'); const im = x.createImageData(S, S); const d = im.data;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S, v = j / S;
    let g = tfbm(u * 4, v * 4, 4, 5, 3); g = Math.min(1, Math.max(0, (g - 0.5) * 1.7 + 0.5));
    const n = tfbm(u * 3, v * 3, 3, 3, 21); let ve = 1 - Math.abs(2 * n - 1); ve = Math.pow(ve, 14) * 1.0;
    const f = tvn(u * 64, v * 64, 64, 5); const mo = Math.pow(tvn(u * 24, v * 24, 24, 9), 2.2) * 0.7 + f * 0.3;
    const k = (j * S + i) * 4; d[k] = g * 255; d[k + 1] = Math.min(1, ve) * 255; d[k + 2] = Math.min(1, mo * 1.15) * 255; d[k + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  _det = reg(t); return t;
}

// ---------- asfalto: grano, huellas de ruedas, bordes con polvo y grietas (u = ancho, v = largo) ----------
let _asf = null;
export function texAsfalto() {
  if (_asf) return _asf;
  const W = 256, H = 512; const c = lienzo(W, H), x = c.getContext('2d'); const im = x.createImageData(W, H); const d = im.data;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = j / H;
    const grano = tvn(u * 128, v * 256, 128, 2) * 0.5 + tvn(u * 64, v * 128, 64, 4) * 0.5;
    const mancha = tfbm(u * 4, v * 8, 4, 3, 17);
    let l = 0.66 + (grano - 0.5) * 0.30 + (mancha - 0.5) * 0.16;
    const hu = Math.exp(-Math.pow((u - 0.28) / 0.09, 2)) + Math.exp(-Math.pow((u - 0.72) / 0.09, 2)); l -= hu * 0.07;
    const borde = Math.max(0, 1 - Math.min(u, 1 - u) / 0.1); l += borde * borde * 0.14 + (tvn(u * 96, v * 192, 96, 6) > 0.93 ? 0.16 : 0);
    const k = (j * W + i) * 4; const r = Math.min(255, l * 255 * 1.02), gg = Math.min(255, l * 255), b = Math.min(255, l * 255 * 0.97 + borde * 6); d[k] = r; d[k + 1] = gg; d[k + 2] = b; d[k + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const rr = rng(33); x.strokeStyle = 'rgba(20,20,22,0.42)'; x.lineWidth = 1.2;
  for (let n = 0; n < 7; n++) { let px = (0.12 + rr() * 0.76) * W, py = rr() * H; x.beginPath(); x.moveTo(px, py); for (let s = 0; s < 8; s++) { px += (rr() - 0.5) * 22; py += 12 + rr() * 18; x.lineTo(px, py); } x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  _asf = reg(t); return t;
}

// ---------- sprites suaves: resplandor gaussiano y bocanada de humo/polvo con borde irregular ----------
let _suave = null, _humo = null;
export function texSuave() {
  if (_suave) return _suave;
  const c = lienzo(128, 128), x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) { const s = i / 10; g.addColorStop(s, 'rgba(255,255,255,' + Math.exp(-s * s * 5.2).toFixed(4) + ')'); }
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; _suave = t; return t;
}
export function texHumo() {
  if (_humo) return _humo;
  const S = HD.movil ? 128 : 256; const c = lienzo(S, S), x = c.getContext('2d'); const im = x.createImageData(S, S); const d = im.data;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i / S - 0.5, v = j / S - 0.5; const r = Math.sqrt(u * u + v * v) * 2;
    const n = tfbm(i / S * 4, j / S * 4, 4, HD.movil ? 4 : 6, 5);
    let a = Math.max(0, 1 - r * (0.85 + (n - 0.5) * 0.9)); a = a * a * (3 - 2 * Math.min(1, a));
    const k = (j * S + i) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = Math.min(255, a * 255 * 0.95);
  }
  x.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; _humo = t; return t;
}

// ---------- logo ACUPEX para carrocerías ----------
// dibuja un texto centrado en cx; si contiene ACUPEX lo escribe como el logo oficial: «ACuPEX» con «Cu» en cobre
export function marca(x, texto, cx, cy, cu = '#c06a3c', trazo = false) {
  if (texto !== 'ACUPEX') { if (trazo) x.strokeText(texto, cx, cy); else x.fillText(texto, cx, cy); return; }
  // La marca sola se dibuja con los trazados del logo oficial, nunca como texto.
  const k = x.measureText(texto).width * 1.4 / 2650, base = x.fillStyle, ancho = x.lineWidth;
  x.save(); x.translate(cx - 1471 * k, cy - 465 * k); x.scale(k, k); x.lineWidth = ancho / k;
  const pon = (p, col, regla) => { if (trazo) x.stroke(p); else { x.fillStyle = col; x.fill(p, regla); } };
  for (const d of NEGRO) pon(new Path2D(d), base);
  for (const d of COBRE) pon(new Path2D(d), cu);
  pon(new Path2D(MARCO), cu, 'evenodd');
  for (const [m, d] of NUMERO) { const p = new Path2D(); p.addPath(new Path2D(d), new DOMMatrix(m)); pon(p, cu); }
  x.restore(); x.fillStyle = base;
}
export function texLogo(w = 512, h = 160, fondo = null) {
  const [c, x] = nitido(w, h);
  if (fondo) { x.fillStyle = fondo; x.fillRect(0, 0, w, h); }
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = '800 ' + Math.round(h * 0.56) + 'px Impact, "Arial Narrow", Arial, sans-serif';
  x.lineJoin = 'round'; x.lineWidth = h * 0.09; x.strokeStyle = '#fff4e6'; marca(x, 'ACUPEX', w / 2, h * 0.46, '#d9631e', true);
  x.fillStyle = '#0d1a33'; marca(x, 'ACUPEX', w / 2, h * 0.46);
  x.fillStyle = '#e08a47'; x.fillRect(w * 0.16, h * 0.82, w * 0.68, h * 0.06);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return reg(t);
}

// ---------- detalle de material: grano, relieve (bump por derivadas), vetas y motas verdes de cobre ----------
// espacio 'obj' (vehículos, objetos que se mueven) o 'mundo' (terreno). Sin texturas externas.
export function detalle(mat, { espacio = 'obj', escala = 0.4, fuerza = 0.18, relieve = 0.06, verde = false, polvo = 0 } = {}) {
  const key = ['det', espacio, verde ? 1 : 0].join('|'); // escala y fuerza son uniformes: comparten programa
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uOx = HD.ox; sh.uniforms.uDet = { value: texDetalle() }; sh.uniforms.uP = { value: new THREE.Vector4(escala, fuerza, relieve, polvo) };
    const mundo = espacio === 'mundo';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDP; varying vec3 vDN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (mundo ? 'vDP=(modelMatrix*vec4(position,1.0)).xyz; vDN=normalize(mat3(modelMatrix)*objectNormal);' : 'vDP=position; vDN=objectNormal;\n#ifdef USE_INSTANCING\n vDP*=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));\n#endif\n'));
    const defs = verde ? '#define DET_VERDE\n' : '';
    sh.fragmentShader = defs + sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uDet; uniform vec4 uP; uniform float uOx; varying vec3 vDP; varying vec3 vDN;\nvec3 detTri(vec3 p, vec3 w){ return texture2D(uDet,p.zy).rgb*w.x + texture2D(uDet,p.xz).rgb*w.y + texture2D(uDet,p.xy).rgb*w.z; }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 dN = normalize(vDN); vec3 dw = pow(abs(dN), vec3(4.0)); dw /= (dw.x + dw.y + dw.z);
        vec3 d1 = detTri(vDP * uP.x, dw); vec3 d2 = detTri(vDP * uP.x * 0.23 + 0.37, dw);
        vec3 dd = mix(d1, d2, 0.45); float dH = dd.r * 0.65 + dd.g * 0.35;
        diffuseColor.rgb *= 1.0 + uP.y * (dd.r - 0.5) * 1.7 - uP.y * 0.5 * dd.g;
        #ifdef DET_VERDE
          float sp = smoothstep(0.80, 0.93, d1.b) * smoothstep(0.30, 0.7, 1.0 - abs(dN.y) * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.14, 0.50, 0.38), sp * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.86, 0.76), smoothstep(0.84, 0.95, d2.g) * 0.28);
        #endif
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.085, 0.035), uOx * uP.w * smoothstep(0.22, 0.6, dd.g)); // óxido y desconchones`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor * (0.88 + 0.26 * dd.b), 0.04, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1);
          vec2 gg = vec2(dFdx(dH), dFdy(dH)) * uP.z; vec3 vg = sign(dt) * (gg.x * r1 + gg.y * r2); normal = normalize(abs(dt) * normal - vg); }`);
  };
  mat.needsUpdate = true; return mat;
}

// escritorio: todo material liso que quede en la escena recibe el mismo grano y relieve; userData.det lo ajusta
export function detallarTodo(raiz) {
  const sin = new THREE.MeshBasicMaterial().onBeforeCompile;
  raiz.traverse((o) => { for (const m of [].concat(o.material || [])) {
    if (!(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhysicalMaterial) || m.map || m.transparent) continue;
    const p = m.userData.det, veg = m.onBeforeCompile !== sin && m.customProgramCacheKey() === 'vegcerca';
    if ((m.onBeforeCompile !== sin && !veg) || (!p && m.emissive.getHex())) continue;
    const previo = m.onBeforeCompile; detalle(m, p || { escala: 0.7, fuerza: 0.16, relieve: 0.03 });
    if (veg) { const det = m.onBeforeCompile, k = m.customProgramCacheKey(); m.onBeforeCompile = (sh, r) => { det(sh, r); previo(sh, r); }; m.customProgramCacheKey = () => k + 'veg'; }
  } });
}

// ---------- entorno procedural para reflejos (cielo generado en canvas, PMREM) ----------
export function crearEntorno(renderer) {
  const W = 1024, H = 512; const c = lienzo(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#5f8fd6'); g.addColorStop(0.28, '#9bbfe8'); g.addColorStop(0.47, '#f5e8d6'); g.addColorStop(0.5, '#e9d6bd'); g.addColorStop(0.56, '#b79f80'); g.addColorStop(1, '#6f5f4a');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  const rr = rng(4); x.globalAlpha = 0.5;
  for (let i = 0; i < 40; i++) { const px = rr() * W, py = H * (0.12 + rr() * 0.28), rad = 30 + rr() * 70; const gg = x.createRadialGradient(px, py, 0, px, py, rad); gg.addColorStop(0, 'rgba(255,255,255,.55)'); gg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gg; x.fillRect(px - rad, py - rad, rad * 2, rad * 2); }
  x.globalAlpha = 1;
  const sx = W * 0.3, sy = H * 0.3; const sg = x.createRadialGradient(sx, sy, 0, sx, sy, 90); sg.addColorStop(0, 'rgba(255,250,235,1)'); sg.addColorStop(0.25, 'rgba(255,235,200,.8)'); sg.addColorStop(1, 'rgba(255,225,180,0)'); x.fillStyle = sg; x.fillRect(sx - 90, sy - 90, 180, 180);
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer); const rt = pm.fromEquirectangular(t); pm.dispose(); t.dispose();
  return rt.texture;
}

// ---------- entorno dinámico (IBL): cielo con sol, nubes y horizonte, regenerado según la hora de la historia ----------
// Un solo render-target PMREM reutilizado (el texture no cambia de identidad): scene.environment queda fijo y su contenido avanza con p.
export function crearEntornoDinamico(renderer) {
  const W = 256, H = 128; const c = lienzo(W, H), x = c.getContext('2d');
  const t = new THREE.CanvasTexture(c); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer); let rt = null; const rr = rng(9);
  const nubes = []; for (let i = 0; i < 16; i++) nubes.push([rr(), 0.1 + rr() * 0.24, 14 + rr() * 26, 0.4 + rr() * 0.6]);
  const css = (col, k = 1) => 'rgb(' + Math.round(Math.min(1, col.r * k) * 255) + ',' + Math.round(Math.min(1, col.g * k) * 255) + ',' + Math.round(Math.min(1, col.b * k) * 255) + ')';
  const toS = (v) => 255 * Math.pow(Math.max(0, Math.min(1, v)), 1 / 2.2); // lineal -> sRGB aprox. (los colores de escena.js son lineales en THREE.Color)
  const col = (cc, k = 1) => 'rgb(' + Math.round(toS(cc.r * k)) + ',' + Math.round(toS(cc.g * k)) + ',' + Math.round(toS(cc.b * k)) + ')';
  function actualizar({ top, hor, suelo, dir, solCol, noche = 0, nube = 0.5 }) {
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, col(top)); g.addColorStop(0.3, col(top, 0.7).replace('rgb', 'rgb')); g.addColorStop(0.46, col(hor)); g.addColorStop(0.5, col(hor, 0.9)); g.addColorStop(0.56, col(suelo, 1.0)); g.addColorStop(1, col(suelo, 0.55));
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // nubes (más claras de día, apagadas de noche)
    x.globalAlpha = 0.45 * nube * (1 - 0.85 * noche);
    for (const n of nubes) { const px = n[0] * W, py = n[1] * H, rad = n[2]; const gg = x.createRadialGradient(px, py, 0, px, py, rad); gg.addColorStop(0, col(solCol, 0.9)); gg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gg; x.fillRect(px - rad, py - rad, rad * 2, rad * 2); }
    x.globalAlpha = 1;
    // sol: disco y halo según su dirección
    const u = Math.atan2(dir.z, dir.x) / (Math.PI * 2) + 0.5, v = 0.5 - Math.asin(Math.max(-1, Math.min(1, dir.y))) / Math.PI;
    if (dir.y > -0.12) { const sx = u * W, sy = v * H; for (const ox of [-W, 0, W]) { const sg = x.createRadialGradient(sx + ox, sy, 0, sx + ox, sy, 26); sg.addColorStop(0, 'rgba(255,255,255,1)'); sg.addColorStop(0.18, col(solCol, 1.4)); sg.addColorStop(0.6, col(solCol, 0.5).replace('rgb', 'rgba').replace(')', ',.35)')); sg.addColorStop(1, 'rgba(0,0,0,0)'); x.globalAlpha = 1 - 0.6 * noche; x.fillStyle = sg; x.fillRect(sx + ox - 26, sy - 26, 52, 52); } x.globalAlpha = 1; }
    t.needsUpdate = true;
    if (!rt) { rt = pm.fromEquirectangular(t); } else { pm.fromEquirectangular(t, rt); }
    return rt.texture;
  }
  return { actualizar, get texture() { return rt ? rt.texture : null; }, dispose() { pm.dispose(); t.dispose(); if (rt) rt.dispose(); } };
}

// ---------- geometría suave: soldar vértices y normales suaves; rocas orgánicas deformadas con ruido ----------
// roca irregular: icosaedro soldado, deformado con ruido por posición, normales suaves
export function rocaSuave(radio = 1, detalleIco = 2, seed = 1, irregular = 0.32) {
  const g = soldar(new THREE.IcosahedronGeometry(radio, detalleIco)); const p = g.attributes.position; const v = new THREE.Vector3();
  const ph = (seed * 12.9898) % 6.28;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const l = v.length(); v.divideScalar(l);
    const n = Math.sin(v.x * 3.1 + ph) * Math.cos(v.y * 2.7 + ph * 1.3) * 0.5 + Math.sin(v.z * 4.3 + v.x * 2.1 + ph * 0.7) * 0.3 + Math.sin(v.x * 9 + v.y * 7 + v.z * 8 + ph) * 0.14;
    const f = 1 + n * irregular; p.setXYZ(i, v.x * l * f, v.y * l * f * 0.85, v.z * l * f);
  }
  g.computeVertexNormals(); return g;
}

