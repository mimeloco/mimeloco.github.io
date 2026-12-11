// Mejora progresiva con fotos y modelos de Poly Haven (CC0, ver img/foto/CREDITS.txt). Se carga cuando la escena ya está calentada;
// si algo falla, se queda la versión procedural.
import * as THREE from './vendor/three.module.min.js';
import { TG, desvanecerCerca } from './mundo.js';
import { texConcreto, texChapa, texTierra } from './planta_base.js';
import { HD, texDetalle } from './hd.js';

const BASE = new URL('../img/foto/', import.meta.url).href;
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
// subir texturas con la cámara en marcha se ve como tirón: se espera a que el scroll pare
const quieto = async () => { while (window.__acupexMov) await pausa(150); };
//          foto, repeticiones, cuánto queda del detalle procedural, fuerza de la foto, normal procedural, normal foto, rejilla del paso bajo
const MAPAS = { arena: ['arena', 3, 0.3, 1.5, 0.4, 1.0, 24], grava: ['grava', 2, 0.2, 1.4, 0.25, 1.2, 16], roca: ['roca', 1, 0.45, 1.5, 0.6, 1.2, 32], camino: ['grava', 3, 0.15, 1.35, 0.15, 1.0, 14],
  asfalto: ['asfalto', 2, 1, 1.1, 1, 1, 64], mineral: ['roca', 1, 0.8, 0.9, 0.8, 1.0, 32], tierra: ['grava', 2, 0.5, 1.0, 0.6, 0.8, 24] };

async function suelos(renderer, sfx) {
  const w = new Worker(new URL('./foto_worker.js', import.meta.url));
  try {
    for (const [kind, [src, rep, keep, gain, kn, fn, G]] of Object.entries(MAPAS)) {
      const o = TG[kind]; if (!o) continue;
      for (let i = 0; i < 100 && !o.A.userData.listo; i++) await pausa(200);
      if (!o.A.userData.listo) continue;
      const A = o.A.image.data.slice().buffer, N = o.N.image.data.slice().buffer, lado = o.A.image.width;
      const r = await new Promise((ok, mal) => { w.onmessage = (e) => (e.data.error ? mal(e.data.error) : ok(e.data)); w.onerror = mal;
        w.postMessage({ A, N, w: lado, d: BASE + src + '_d' + sfx + '.webp', n: BASE + src + '_n' + sfx + '.webp', rep, keep, gain, kn, fn, G }, [A, N]); });
      for (const [t, buf] of [[o.A, r.A], [o.N, r.N]]) { await quieto(); t.dispose(); t.image = { data: new Uint8Array(buf), width: lado, height: lado }; t.needsUpdate = true; renderer.initTexture(t); await pausa(60); }
    }
  } finally { w.terminate(); }
}

const imagen = async (nombre) => { const im = new Image(); im.src = BASE + nombre + '.webp'; await im.decode(); return im; };
// pinta la foto encima de un lienzo ya existente (juntas, tornillos y manchas del sitio se conservan)
function pintar(t, im, modo, alfa, rep = 1) {
  const c = t.image, x = c.getContext('2d'); x.save(); x.globalCompositeOperation = modo; x.globalAlpha = alfa;
  for (let i = 0; i < rep; i++) for (let j = 0; j < rep; j++) x.drawImage(im, i * c.width / rep, j * c.height / rep, c.width / rep, c.height / rep);
  x.restore(); t.dispose(); t.needsUpdate = true;
}
async function lienzos(sfx) {
  const [conc, chapa, oxido, grava] = await Promise.all(['concreto_d', 'chapa_d', 'oxido_d', 'grava_d'].map((n) => imagen(n + sfx)));
  pintar(texConcreto().map, conc, 'overlay', 1); await pausa(60);
  pintar(texChapa().map, chapa, 'overlay', 0.9); pintar(texChapa().map, oxido, 'multiply', 0.3); await pausa(60);
  pintar(texTierra().map, grava, 'overlay', 0.9, 2);
}

// grano, óxido y motas fotográficos para todo material con detalle(); mismo shader, solo cambia la textura
async function grano(sfx) { const im = await imagen('detalle' + sfx), t = texDetalle(); t.dispose(); t.image = im; t.needsUpdate = true; HD.ox.value = 1; }

// pasto, arbustos y flores de tarjeta: la foto entra en las mismas texturas
function vegetal(t, pintar) { const c = document.createElement('canvas'); c.width = c.height = t.image.width * (HD.movil ? 1 : 2); const x = c.getContext('2d'); pintar(x, c.width, t.image); t.dispose(); t.image = c; t.needsUpdate = true; }
async function matas(sfx, conPasto) {
  const v = TG.veg; if (!v) return; const mata = await imagen('arbusto' + sfx), c = mata.width / 2;
  // mata densa: varias vistas del arbusto real superpuestas [vista, desplazamiento, tamaño], cada una engrosada
  vegetal(v.arbusto, (x, S) => { for (const [n, dx, k] of [[0, 0, 1], [1, -0.17, 0.82], [2, 0.18, 0.85], [1, 0.13, 0.6], [0, -0.2, 0.55], [2, 0, 0.5]]) for (const e of [-0.004, 0.004, 0]) x.drawImage(mata, (n % 2) * c, (n >> 1) * c, c, c, S * (0.5 - k / 2 + dx + e), S * (1 - k), S * k, S * k); });
  if (!conPasto) return; const pasto = await imagen('pasto' + (sfx === '_h' ? '_h' : ''));
  const hojas = (x, S, k, dx = 0) => { for (const d of [-0.004, 0.004, 0]) x.drawImage(pasto, S * ((1 - k) / 2 + d + dx), S * (1 - k), S * k, S * k); }; // briznas más gruesas: no se pierden de lejos
  vegetal(v.pasto, (x, S) => { hojas(x, S, 1); hojas(x, S, 0.6, -0.2); hojas(x, S, 0.65, 0.18); });
  vegetal(v.flor, (x, S, antes) => { hojas(x, S, 0.7); x.drawImage(antes, 0, 0, S, S); });
}
// las matas de hojas planas pasan a tarjetas cruzadas con el pasto fotográfico (normal hacia arriba)
async function macollas(renderer, scene, camera) {
  if (!TG.veg) return; const lista = []; scene.traverse((m) => { if (m.userData.mata) lista.push(m); });
  const pos = [], uv = [], nor = [], idx = [];
  for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3, x = Math.cos(a) * 0.65, z = Math.sin(a) * 0.65, b = k * 4; pos.push(-x, -0.04, -z, x, -0.04, z, x, 1.15, z, -x, 1.15, -z); uv.push(0, 0, 1, 0, 1, 1, 0, 1); for (let i = 0; i < 4; i++) nor.push(0, 1, 0); idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  const mat = desvanecerCerca(new THREE.MeshStandardMaterial({ map: TG.veg.pasto, color: '#d6d2a8', alphaTest: 0.45, roughness: 1 }));
  const prueba = new THREE.InstancedMesh(geo, mat, 1); prueba.setColorAt(0, new THREE.Color()); prueba.receiveShadow = true;
  if (renderer.compileAsync) await renderer.compileAsync(prueba, camera, scene);
  for (const m of lista) { m.geometry = geo; m.material = mat; }
}

async function rocas(scene, movil) {
  const r = await fetch(BASE + 'rocas.bin'); if (!r.ok) return; const buf = await r.arrayBuffer();
  const geos = []; let o = 4;
  for (let k = new Uint32Array(buf, 0, 1)[0]; k > 0; k--) {
    const [nv, ni] = new Uint32Array(buf, o, 2); o += 8; const q = new Int16Array(buf, o, nv * 3); o += nv * 6; const idx = new Uint16Array(buf.slice(o, o + ni * 2)); o += ni * 2; o += (4 - (o % 4)) % 4;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(q, (v) => v * 2 / 32767), 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals(); geos.push(g);
  }
  // índices de rocas.bin: peñasco A (alta, media, baja), peñasco B (alta, media, baja), dos piedras
  const DE = { alta: movil ? [1, 4] : [0, 3], med: [1, 4], baja: [2, 5], peq: [6, 7] };
  scene.traverse((m) => { const f = m.userData.roca; if (f) m.geometry = geos[DE[f[0]][f[1] % 2]]; });
  const fusionadas = []; scene.traverse((m) => { if (m.userData.rehacer) fusionadas.push(m); });
  for (const m of fusionadas) m.userData.rehacer((tipo, i) => geos[tipo === 'alta' && !movil ? 8 + (i % 2) : DE[tipo][i % 2]]);
}

// mata de arbusto: tres cartas verticales y una horizontal, con las dos caras y normal hacia arriba (se ilumina como el suelo)
function geoArbusto() {
  const pos = [], uv = [], nor = [], idx = [];
  const carta = (p, u0, v0) => { const k = pos.length / 3; p.forEach((v) => pos.push(...v)); uv.push(u0, v0, u0 + 0.5, v0, u0 + 0.5, v0 + 0.5, u0, v0 + 0.5); for (let i = 0; i < 4; i++) nor.push(0, 1, 0); idx.push(k, k + 1, k + 2, k, k + 2, k + 3, k, k + 2, k + 1, k, k + 3, k + 2); };
  [[0, 0, 0.5], [1.05, 0.5, 0.5], [2.1, 0, 0]].forEach(([a, u, v]) => { const x = Math.cos(a) * 1.35, z = Math.sin(a) * 1.35; carta([[-x, -0.15, -z], [x, -0.15, z], [x, 1.75, z], [-x, 1.75, -z]], u, v); });
  carta([[-1.2, 0.35, 1.2], [1.2, 0.35, 1.2], [1.2, 0.35, -1.2], [-1.2, 0.35, -1.2]], 0.5, 0);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}
async function arbustos(renderer, scene, camera, sfx) {
  const t = new THREE.Texture(await imagen('arbusto' + sfx)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = HD.aniso; t.needsUpdate = true;
  const mat = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.35, roughness: 1 }), geo = geoArbusto(), lista = [];
  scene.traverse((m) => { if (m.userData.arbusto) lista.push(m); });
  for (const m of lista) {
    const prueba = new THREE.InstancedMesh(geo, mat, 1); prueba.setColorAt(0, new THREE.Color()); prueba.receiveShadow = true;
    if (renderer.compileAsync) await renderer.compileAsync(prueba, camera, scene);
    m.geometry = geo; m.material = mat;
  }
}

// tres niveles: escritorio (_h, hasta 2048), teléfono capaz (1024), resto (_m, 512 y sin grano ni pasto fotográfico)
export async function cargarFotos({ renderer, scene, camera, movil, gama }) {
  const capaz = !movil || gama === 'alta', sfx = !movil ? '_h' : capaz ? '' : '_m';
  const pasos = [() => suelos(renderer, sfx), () => rocas(scene, movil), () => arbustos(renderer, scene, camera, sfx), () => matas(sfx, capaz), () => lienzos(sfx)];
  if (capaz) pasos.push(() => macollas(renderer, scene, camera));
  if (capaz) pasos.splice(1, 0, () => grano(movil ? '' : '_h'));
  for (const paso of pasos) {
    try { await quieto(); await paso(); await pausa(80); } catch (e) { /* se queda lo procedural */ }
  }
  document.documentElement.dataset.fotos = 'listo';
}
