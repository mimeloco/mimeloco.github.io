// Objetos low-poly de ACUPEX: volquetes, camiones, mina, trasbordo, planta y proceso.
import * as THREE from './vendor/three.module.min.js';
import { rng, lerp, clamp } from './util.js';
import { TRAS, LINK, construirTrasbordo, construirPlanta, construirProceso } from './planta.js';
import { geoRoca, matMineral, alturaTerreno } from './mundo.js';
import { nitido, detalle } from './hd.js';
import { crearVolquete, crearCamionGrande, crearCamionConcentrado, crearCargador } from './vehiculos.js';
export { crearVolquete, crearCamionGrande, crearCamionConcentrado, crearCargador };

const L = (c, o = {}) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...o });
export const MAT = {
  naranja: L('#e0651f'), naranjaOsc: L('#b9501a'), cobre: L('#b8733c'), acero: L('#7f8892'), aceroOsc: L('#4a5059'), negro: L('#1c1d21'),
  neum: L('#17181b'), cubo: L('#9aa1a8'), azul: L('#1d3a63'), azulCl: L('#4d78a8'), blanco: L('#eceae4'), crema: L('#d9cfbf'),
  vidrio: L('#27384f', { emissive: '#05080d' }), mineral: L('#5e4838'), mineralOsc: L('#43342a'), malaquita: L('#4f9279'),
  concreto: L('#a5a39c'), arena: L('#bda57e'), amarillo: L('#f1c24a'), rojo: L('#c63a2a'), madera: L('#8a5a2b'),
};
MAT.madera.userData.det = { escala: 1.4, fuerza: 0.4, relieve: 0.05 };
MAT.concreto.userData.det = { escala: 0.6, fuerza: 0.28, relieve: 0.05 };
// materiales que se encienden de noche
export const NOCHE = {
  faro: new THREE.MeshBasicMaterial({ color: '#fff3d0' }),
  lampara: new THREE.MeshBasicMaterial({ color: '#ffd9a0' }),
  ventana: L('#2d4766', { emissive: '#ffb860', emissiveIntensity: 0 }),
  luces: [],
};
NOCHE.luces.push(NOCHE.ventana);
LINK.ventana = NOCHE.ventana;

function B(p, w, h, d, m, x = 0, y = 0, z = 0) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); p.add(o); return o; }
function Cy(p, rt, rb, h, m, x = 0, y = 0, z = 0, seg = 10) { const o = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m); o.position.set(x, y, z); p.add(o); return o; }
function jit(geo, a, seed) {
  const pp = geo.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i);
    const h = (k) => Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + seed * k) * 43758.5453 % 1;
    pp.setXYZ(i, x + h(1) * a, y + h(2) * a * 0.6, z + h(3) * a);
  }
  geo.computeVertexNormals(); return geo;
}
// los vértices duplicados deben moverse igual: usamos hash por posición redondeada
function jit2(geo, a, seed) {
  const pp = geo.attributes.position; const cache = new Map();
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i), y = pp.getY(i), z = pp.getZ(i);
    const key = Math.round(x * 100) + '_' + Math.round(y * 100) + '_' + Math.round(z * 100);
    let d = cache.get(key);
    if (!d) { const r = rng((Math.imul(Math.round(x * 100), 73856093) ^ Math.imul(Math.round(y * 100), 19349663) ^ Math.imul(Math.round(z * 100), 83492791) ^ seed) >>> 0); d = [(r() - 0.5) * a, (r() - 0.5) * a * 0.7, (r() - 0.5) * a]; cache.set(key, d); }
    pp.setXYZ(i, x + d[0], y + d[1], z + d[2]);
  }
  geo.computeVertexNormals(); return geo;
}
export const montonGeo = (r, h, seg, a, seed) => { const g = jit2(new THREE.ConeGeometry(r, h, seg, 4), a, seed); g.translate(0, h / 2, 0); return g; };


// ---------- fusión de geometría (pocas llamadas de dibujo) ----------
export const VC = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const plano = (m) => m && m.isMeshLambertMaterial && !m.map && m.emissive.getHex() === 0 && !m.transparent && m.flatShading === true && m.side === 0 && !m.vertexColors;
// fusiona un grupo de rocas y deja cómo rehacerlo con otra geometría (fotos.js), conservando sombras y capas
function rehacible(grupo, tipo) {
  const sueltas = grupo.children.slice(); fusionar(grupo); grupo.userData.keep = true;
  grupo.userData.rehacer = (geo) => {
    const tmp = new THREE.Group(); sueltas.forEach((m, i) => { m.geometry = geo(tipo, i); tmp.add(m); }); fusionar(tmp);
    // se cambia solo la geometría: la malla conserva sombras, capas y su sitio en la lista de proyectores
    for (const n of tmp.children) { const v = grupo.children.find((m) => m.material === n.material); if (v) { n.geometry.computeBoundingSphere(); v.geometry.dispose(); v.geometry = n.geometry; } }
  };
}
export function fusionar(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const grupos = new Map(); const quitar = [];
  const rec = (o) => {
    for (const c of o.children.slice()) {
      if (c.userData.keep) continue;
      if (c.isMesh && !c.isInstancedMesh && !Array.isArray(c.material) && c.geometry.attributes.position) {
        const m = c.material; const key = plano(m) ? 'vc' : m.uuid;
        let g = grupos.get(key); if (!g) { g = { mat: plano(m) ? VC : m, pos: [], nor: [], col: [], uv: [], conUv: !!m.map, cast: false }; grupos.set(key, g); }
        let geo = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
        c.updateWorldMatrix(true, false);
        geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld));
        const n = geo.attributes.position.count;
        for (let i = 0; i < n; i++) g.pos.push(geo.attributes.position.getX(i), geo.attributes.position.getY(i), geo.attributes.position.getZ(i));
        if (geo.attributes.normal) for (let i = 0; i < n; i++) g.nor.push(geo.attributes.normal.getX(i), geo.attributes.normal.getY(i), geo.attributes.normal.getZ(i));
        if (key === 'vc') { const cc = m.color; for (let i = 0; i < n; i++) g.col.push(cc.r, cc.g, cc.b); }
        if (g.conUv) { if (geo.attributes.uv) for (let i = 0; i < n; i++) g.uv.push(geo.attributes.uv.getX(i), geo.attributes.uv.getY(i)); else for (let i = 0; i < n; i++) g.uv.push(0, 0); }
        geo.dispose(); quitar.push(c);
      } else rec(c);
    }
  };
  rec(root);
  for (const c of quitar) { c.parent.remove(c); c.geometry.dispose(); }
  for (const g of grupos.values()) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
    if (g.nor.length === g.pos.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
    if (g.col.length) geo.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
    if (g.conUv && g.uv.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uv, 2));
    const me = new THREE.Mesh(geo, g.mat); root.add(me);
  }
  return root;
}

export function etiqueta(lineas, w, h, fondo, tinta, opts = {}) {
  const [c, x] = nitido(w, h);
  x.fillStyle = fondo; x.fillRect(0, 0, w, h);
  if (opts.borde) { x.strokeStyle = opts.borde; x.lineWidth = Math.round(h * 0.05); x.strokeRect(x.lineWidth / 2, x.lineWidth / 2, w - x.lineWidth, h - x.lineWidth); }
  x.fillStyle = tinta; x.textAlign = 'center'; x.textBaseline = 'middle';
  const n = lineas.length;
  lineas.forEach((t, i) => {
    const fs = (i === 0 ? 0.42 : 0.26) * h / (n > 2 ? 1.25 : 1) * (opts.escala || 1);
    x.font = '800 ' + Math.round(fs) + 'px Impact, "Arial Narrow", Arial, sans-serif';
    x.fillText(t, w / 2, h * ((i + 0.55 + (n === 1 ? 0.0 : 0)) / (n + 0.1)));
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
export function cartel(textura, w, h, emi = 0) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: textura, emissive: '#ffffff', emissiveMap: textura, emissiveIntensity: emi }));
  return m;
}

// ---------- ruedas (un grupo por eje: las dos ruedas giran igual) ----------
function eje(p, y, z, r, w, ancho, lista) {
  const g = new THREE.Group(); g.position.set(0, y, z); g.userData.keep = true;
  for (const sx of [-1, 1]) {
    const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 10), MAT.neum); t.rotation.z = Math.PI / 2; t.position.x = sx * ancho; g.add(t);
    const h = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, w + 0.06, 8), MAT.cubo); h.rotation.z = Math.PI / 2; h.position.x = sx * ancho; g.add(h);
    B(g, w + 0.1, r * 0.95, 0.18, MAT.naranjaOsc, sx * ancho, 0, 0); B(g, w + 0.1, 0.18, r * 0.95, MAT.naranjaOsc, sx * ancho, 0, 0);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.3; const b = B(g, w + 0.05, 0.22, 0.34, MAT.negro, sx * ancho, Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98); b.rotation.x = -a; }
  }
  fusionar(g); p.add(g); lista.push({ g, r }); return g;
}

// ---------- mina: bocamina, frente de voladura, escombro ----------
export function crearMina() {
  const g = new THREE.Group();
  // ---- SOCAVON (mina de galeria): boca de tunel en un afloramiento de roca mineralizada, marcos de madera, rieles, luces de trabajo y,
  // al fondo, el FRENTE de roca con los barrenos cargados (cartucho rojo + cordon detonante). Ilustrativo.
  const r = rng(21);
  const portal = new THREE.Group(); portal.position.set(10, 0, -9); g.add(portal); // plano de la boca en z=-9; el frente queda en z=-15.4
  const LIGERO = matchMedia('(max-width: 820px), (pointer: coarse)').matches; // celular: menos triángulos en la galería
  const DEEP = 100; const FZ = -6.4 - DEEP, AN = 2.7, AL = 4.2; /* galería de 5.4 m x 4.2 m: el cargador (escala 0.78) entra con holgura */ // fondo (local), semiancho y alto interior
  const roca = (h) => matMineral(h);
  const pared = L('#2e241d', { emissive: '#170f09' }), piso = L('#1c1712', { emissive: '#0d0a07' }), cara = L('#6a5040', { emissive: '#3b2616' }), techoM = L('#2c241d', { emissive: '#1d160f' });
  for (const m of [pared, piso, cara, techoM]) m.userData.det = { escala: 0.35, fuerza: 0.5, relieve: 0.14 }; // roca viva del socavón
  // revestimiento interior (paredes, techo, piso) y relleno bajo el piso para tapar el desnivel del banco
  B(portal, 2 * AN + 1.2, 1.3, -FZ + 0.6, piso, 0, 59.55 + 0.0, FZ / 2 - 0.0);
  B(portal, 0.6, AL + 0.6, -FZ, pared, -AN - 0.3, 60 + AL / 2, FZ / 2); B(portal, 0.6, AL + 0.6, -FZ, pared, AN + 0.3, 60 + AL / 2, FZ / 2);
  B(portal, 2 * AN + 1.2, 0.6, -FZ, techoM, 0, 60 + AL + 0.3, FZ / 2);
  // roca viva: paredes y techo facetados e irregulares, con la luz concentrada bajo cada lámpara (tramos claro/oscuro)
  const LAMPZ = []; for (let zz = -1.2; zz > FZ + 1.5; zz -= 6.6) LAMPZ.push(zz);
  const rocaViva = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }); rocaViva.userData.det = { escala: 0.8, fuerza: 0.55, relieve: 0.16 };
  if (LIGERO) detalle(rocaViva, rocaViva.userData.det); // en celular no corre detallarTodo: el grano de la roca va aquí
  // bultos grandes + filo fino; se mueve solo en el eje normal a la pared, entre 0.2 hacia dentro y 0.18 hacia la caja
  const bulto = (x, y, z) => Math.sin(z * 1.9 + y * 1.3 + x) * Math.sin(z * 0.83 - y * 2.6 + x * 1.7) * 0.7 + Math.sin(z * 4.3 + y * 5.1 + x * 4.7) * Math.sin(z * 2.9 - y * 3.7 - x * 3.1) * 0.55;
  const pielRoca = (alto, colocar, seed, eje, fuera) => {
    const base0 = colocar(new THREE.PlaneGeometry(-FZ, alto, LIGERO ? 150 : 240, LIGERO ? 10 : 14)), p0 = base0.attributes.position;
    for (let i = 0; i < p0.count; i++) { const c = [p0.getX(i), p0.getY(i), p0.getZ(i)]; c[eje] += fuera * clamp(bulto(c[0], c[1], c[2]) * 0.3, -0.2, 0.18); p0.setXYZ(i, c[0], c[1], c[2]); }
    const geo = jit2(base0, 0.13, seed).toNonIndexed(); geo.computeVertexNormals();
    const pp = geo.attributes.position, col = new Float32Array(pp.count * 3), base = new THREE.Color('#5c4333'), veta = new THREE.Color('#2f6a55'), cc = new THREE.Color(), rr = rng(seed + 5);
    for (let i = 0; i < pp.count; i += 3) { const x = pp.getX(i), y = pp.getY(i), z = (pp.getZ(i) + pp.getZ(i + 1) + pp.getZ(i + 2)) / 3; let d = 99; for (const l of LAMPZ) d = Math.min(d, Math.abs(z - l));
      const k = (0.2 + 1.3 * Math.exp(-((d / 2.1) ** 2))) * (0.8 + 0.4 * rr()); cc.copy(base); const v = Math.sin(z * 0.7 + y * 2.2 + x * 1.3 + Math.sin(z * 2.7 + y * 4.1) * 1.4) * Math.sin(z * 0.31 - y * 1.1); if (v > 0.7) cc.lerp(veta, 0.12 + 0.3 * rr());
      for (let j = i; j < i + 3; j++) col.set([cc.r * k, cc.g * k, cc.b * k], j * 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(geo, rocaViva); m.userData.keep = true; portal.add(m);
  };
  for (const sx of [-1, 1]) pielRoca(AL, (g0) => g0.rotateY(-sx * Math.PI / 2).translate(sx * (AN - 0.2), 60 + AL / 2, FZ / 2), 311 + sx, 0, sx);
  pielRoca(2 * AN, (g0) => g0.rotateX(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 60 + AL - 0.18, FZ / 2), 317, 1, 1);
  // frente de roca (cara irregular, iluminada) con bloques salientes
  const afl = new THREE.Group(); afl.position.copy(portal.position); g.add(afl); // rocas del frente y del afloramiento (fotos.js las rehace con modelos reales)
  B(portal, 2 * AN, AL, 0.5, cara, 0, 60 + AL / 2, FZ - 0.25);
  for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(geoRoca(40 + i, 2), roca(i % 2 ? '#d8c4ae' : '#f0d2b2')); const sc = 0.5 + r() * 0.55; m.scale.set(sc * 1.3, sc, sc * 0.55); m.position.set((r() - 0.5) * 2 * (AN - 0.5), 60.6 + r() * (AL - 1.2), FZ + 0.08); m.rotation.set(r() * 3, r() * 3, r() * 3); afl.add(m); }
  // marcos de madera (cuadros) cada 2.2 m: postes, sombrero y puntales en las esquinas
  const marcos = []; for (let zz = -0.5; zz > FZ + 2; zz -= 4.4) marcos.push(zz);
  const maderas = [L('#4a321d'), L('#654425'), L('#7c5530')], rm = rng(57), ch = () => (rm() - 0.5);
  for (const zz of marcos) {
    for (const sx of [-1, 1]) { const mm = maderas[Math.floor(rm() * 3)]; B(portal, 0.38 + 0.12 * rm(), AL, 0.42, mm, sx * (AN - 0.25 + 0.08 * ch()), 60 + AL / 2, zz + 0.15 * ch()).rotation.z = 0.03 * ch(); B(portal, 0.62, 0.22, 0.56, MAT.aceroOsc, sx * (AN - 0.27), 60.2, zz);
      const b = B(portal, 0.26, 1.5, 0.28, maderas[Math.floor(rm() * 3)], sx * (AN - 0.95), 60 + AL - 0.85, zz); b.rotation.z = sx * (0.78 + 0.1 * ch()); }
    B(portal, 2 * AN + 0.6, 0.42 + 0.14 * rm(), 0.48, maderas[Math.floor(rm() * 3)], 0, 60 + AL - 0.12, zz).rotation.z = 0.016 * ch();
  }
  // rieles con durmientes y el carro de mineral en la boca
  const durmiente = L('#4a3322'); durmiente.userData.det = MAT.madera.userData.det;
  for (let i = 0; i < Math.floor((-FZ + 1.2) / 0.78); i++) B(portal, 2.3, 0.12, 0.34, durmiente, 0, 60.2, 1.2 - i * 0.78);
  B(portal, 0.1, 0.13, -FZ + 3, MAT.aceroOsc, -0.75, 60.3, FZ / 2 + 1.5); B(portal, 0.1, 0.13, -FZ + 3, MAT.aceroOsc, 0.75, 60.3, FZ / 2 + 1.5);
  { // piedra suelta por el piso, más junto a las paredes
    const n = LIGERO ? 200 : 520, cas = new THREE.InstancedMesh(geoRoca(71, 1), matMineral('#b9a48e'), n), o = new THREE.Group(), rp = rng(913);
    for (let i = 0; i < n; i++) { const borde = i % 4 > 0, sc = 0.04 + rp() ** 3 * (borde ? 0.26 : 0.09); o.position.set(borde ? (rp() < 0.5 ? -1 : 1) * (1.35 + rp() * 1.05) : (rp() - 0.5) * 2.4, 60.2 + sc * 0.3, -1 - rp() * (-FZ - 4)); o.scale.set(sc * 1.2, sc * 0.75, sc); o.rotation.set(rp() * 3, rp() * 3, rp() * 3); o.updateMatrix(); cas.setMatrixAt(i, o.matrix); }
    cas.userData.keep = true; portal.add(cas);
  }
  // luces de trabajo en el techo y tuberia de aire
  // luminarias con carcasa y rejilla; el cono tenue es el polvo suspendido en el haz
  const hazG = new THREE.ConeGeometry(1.5, 3.4, 14, 1, true).translate(0, -1.7, 0), hazM = new THREE.MeshBasicMaterial({ color: '#ffc27a', transparent: true, opacity: 0.055, depthWrite: false, blending: THREE.AdditiveBlending });
  for (const zz of LAMPZ) {
    const y = 60 + AL - 0.55; B(portal, 0.12, 0.34, 0.12, MAT.aceroOsc, 0, y + 0.22, zz); B(portal, 0.62, 0.14, 0.34, MAT.negro, 0, y + 0.06, zz);
    B(portal, 0.4, 0.07, 0.18, NOCHE.lampara, 0, y - 0.04, zz); for (const x of [-0.12, 0.12]) B(portal, 0.025, 0.11, 0.22, MAT.negro, x, y - 0.05, zz);
    const h = new THREE.Mesh(hazG, hazM); h.position.set(0, y - 0.06, zz); h.userData.keep = true; portal.add(h);
  }
  Cy(portal, 0.1, 0.1, -FZ - 0.4, MAT.aceroOsc, AN - 0.55, 60 + AL - 0.55, FZ / 2, 6).rotation.x = Math.PI / 2;
  Cy(portal, 0.38, 0.38, -FZ - 1.0, L('#2e2614'), -AN + 0.7, 60 + AL - 0.8, FZ / 2, 10).rotation.x = Math.PI / 2; // ducto de ventilación
  // cuneta de agua, cajas de herramientas, vagonetas y letreros de avance (metro cada 20 m) para dar escala y profundidad
  B(portal, 0.5, 0.05, -FZ - 2, L('#2a3b46', { emissive: '#0e1a22' }), -AN + 0.9, 60.03, FZ / 2);
  for (let zz = -20; zz > FZ + 6; zz -= 20) { B(portal, 0.06, 0.9, 0.7, L('#e8d9a0', { emissive: '#4a4220' }), -AN + 0.02, 62.2, zz); B(portal, 0.8, 0.6, 0.9, durmiente, AN - 0.85, 60.5, zz - 7); }
  // afloramiento: bloques de roca mineralizada que forman los hombros y el dintel de la boca (el cerro cierra el resto)
  const hombros = [[-6.8, 1.6, -1.2, 4.4], [-8.4, 4.4, -2.6, 4.9], [-6.6, 7.4, -3.4, 4.2], [-10.2, 1.8, -4.0, 4.6], [-9.6, 5.6, -5.4, 5.0], [6.8, 1.6, -1.2, 4.4], [8.6, 4.2, -2.8, 4.8], [6.4, 7.5, -3.6, 4.2], [10.4, 1.9, -4.2, 4.6], [9.4, 5.8, -5.6, 5.0],
    [-3.2, 8.2, -2.2, 3.8], [0.4, 8.8, -3.0, 4.4], [3.4, 8.3, -2.4, 3.8], [-1.6, 10.2, -5.0, 4.8], [2.6, 10.0, -5.4, 4.6], [-12.4, 3.2, -7.4, 5.6], [12.4, 3.4, -7.6, 5.6], [0, 11.2, -9.0, 6.6]];
  const mr = ['#ffffff', '#f0d2b2', '#c9bba8', '#ffe2c4', '#a89a8a'].map((h) => matMineral(h));
  hombros.forEach(([x, y, z, sz], i) => { const m = new THREE.Mesh(geoRoca(60 + (i % 5), 3), mr[i % 5]); m.scale.set(sz * 1.05, sz * 0.8, sz * 0.9); m.position.set(x, 60 + y - 0.8, z); m.rotation.set(r() * 3, r() * 3, r() * 3); afl.add(m); });
  // FRENTE = lo que vuela: cartuchos de explosivo en los barrenos del frente, unidos por cordon detonante
  const frente = new THREE.Group(); frente.position.set(10, 0, -9); g.add(frente); // hijo directo de g (fusionar hornea respecto a la raiz); coordenadas locales = las del portal
  const cartM = L('#e84a2a', { emissive: '#601000' }), cordM = L('#f1c24a', { emissive: '#4a3800' }), boca = L('#050505');
  const COLS = 5, FILAS = 4, dxh = 1.05, dyh = 0.82;
  for (let ix = 0; ix < COLS; ix++) for (let iy = 0; iy < FILAS; iy++) {
    const x = (ix - (COLS - 1) / 2) * dxh, y = 60.9 + iy * dyh + (ix % 2) * 0.45;
    const h = Cy(frente, 0.1, 0.1, 0.08, boca, x, y, FZ + 0.03, 8); h.rotation.x = Math.PI / 2;
    const c = Cy(frente, 0.065, 0.065, 0.5, cartM, x, y, FZ + 0.27, 6); c.rotation.x = Math.PI / 2;
    B(frente, 0.03, 0.03, 0.55, cordM, x, y, FZ + 0.62);
    B(frente, 0.03, dyh * 0.95, 0.03, cordM, x, y + dyh / 2, FZ + 0.88);
  }
  B(frente, (COLS - 1) * dxh + 0.1, 0.04, 0.04, cordM, 0, 60.9 + FILAS * dyh - 0.3, FZ + 0.9);
  B(frente, 0.04, 0.04, -FZ + 0.4, cordM, 0, 60.12, FZ / 2 + 0.7); // linea principal por el piso hasta la boca
  // escombro tras la voladura
  const escombro = new THREE.Group(); escombro.position.set(10, 60.2, -12.3); g.add(escombro); // pila de escombro DENTRO del socavon, al pie del frente
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(geoRoca(70 + (i % 6), 3), matMineral(i % 3 ? '#ffffff' : '#d8c4ae'));
    const ax = (r() - 0.5) * 2, az = (r() - 0.5) * 2, dd = Math.hypot(ax, az), s = lerp(0.8, 1.55, r()) * (1 - 0.4 * Math.min(1, dd));
    m.scale.set(s * 1.1, s * 0.8, s); m.position.set(ax * 2.5, s * 0.3 + (1 - Math.min(1, dd)) * 0.9, az * 2.9); m.rotation.set(r() * 3, r() * 3, r() * 3); escombro.add(m);
  }
  // torre de luz, oficina y conos de seguridad
  const luz = new THREE.Group(); luz.position.set(-14, alturaTerreno(-14, -13) - 0.05, -13); g.add(luz);
  Cy(luz, 0.2, 0.25, 9, MAT.aceroOsc, 0, 4.5, 0, 6); B(luz, 3, 0.9, 0.3, MAT.aceroOsc, 0, 9.2, 0); for (let i = -1; i <= 1; i++) B(luz, 0.7, 0.5, 0.2, NOCHE.lampara, i * 1.0, 9.2, 0.2);
  const ofi = new THREE.Group(); ofi.position.set(-10, alturaTerreno(-10, -11) - 0.2, -11); ofi.rotation.y = 0.45; /* al costado: no cruza los planos de la boca */ g.add(ofi);
  B(ofi, 6.4, 2.5, 2.6, MAT.crema, 0, 1.75, 0); B(ofi, 6.9, 0.16, 3.1, MAT.aceroOsc, 0, 3.1, 0); B(ofi, 6.5, 0.3, 2.7, MAT.cobre, 0, 0.75, 0);
  for (const x of [-3.2, -1.6, 0, 1.6, 3.2]) B(ofi, 0.14, 2.5, 2.66, MAT.aceroOsc, x, 1.75, 0);
  for (const x of [-2.4, 2.4]) { B(ofi, 1.2, 0.95, 0.06, MAT.aceroOsc, x, 2.05, 1.32); B(ofi, 1.04, 0.8, 0.08, NOCHE.ventana, x, 2.05, 1.33); }
  B(ofi, 0.95, 1.95, 0.08, MAT.azul, 0.8, 1.45, 1.32); B(ofi, 1.5, 0.12, 0.7, MAT.concreto, 0.8, 0.42, 1.6); B(ofi, 0.7, 0.5, 0.5, MAT.acero, -2.6, 3.4, 0);
  for (const x of [-2.6, 2.6]) B(ofi, 0.5, 0.45, 2.7, MAT.negro, x, 0.38, 0);
  for (let i = 0; i < 8; i++) { const a = i * 0.8; const c = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.0, 6), L('#ff6a1a')); { const cx = -3 + i * 3.2, cz = 22 + Math.sin(i) * 0.5; if (Math.abs(cx - 4) < 6) continue; /* sin conos en la pista */ c.position.set(cx, alturaTerreno(cx, cz) + 0.5, cz); }; g.add(c); }
  fusionar(frente); rehacible(afl, 'alta'); rehacible(escombro, 'med'); frente.userData.keep = true; fusionar(g);
  return { g, frente, escombro, portal };
}

// ---------- trasbordo, planta y proceso: ver planta.js (HD) ----------
export { TRAS };
export const crearTrasbordo = (CR) => construirTrasbordo(CR);
export const crearPlanta = () => construirPlanta();
export const crearProceso = () => construirProceso(crearCargador);

// ---------- partículas suaves ----------
export function crearPuntos(n, { aditivo = false, twinkle = false } = {}) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n), fase = new Float32Array(n);
  for (let i = 0; i < n; i++) { fase[i] = Math.random() * 6.28; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 1; pos[i * 3 + 1] = -9999; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1)); g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1)); g.setAttribute('aFase', new THREE.BufferAttribute(fase, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 600 }, uTime: { value: 0 } },
    vertexShader: 'attribute float aSize;attribute float aAlpha;attribute float aFase;uniform float uScale;uniform float uTime;varying vec3 vC;varying float vA;void main(){vC=color;vA=aAlpha;' + (twinkle ? 'vA*=0.55+0.45*sin(uTime*4.0+aFase*3.0);' : '') + 'vec4 mv=modelViewMatrix*vec4(position,1.0);gl_PointSize=aSize*uScale/max(0.1,-mv.z);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying vec3 vC;varying float vA;void main(){vec2 d=gl_PointCoord-0.5;float r=length(d);float a=smoothstep(0.5,0.12,r)*vA;if(a<0.004)discard;gl_FragColor=vec4(vC,a);}',
    vertexColors: true, transparent: true, depthWrite: false, blending: aditivo ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 5;
  return { pts, pos, col, size, alpha, mat, n, attrs: g.attributes };
}
export const subir = (P) => { P.attrs.position.needsUpdate = true; P.attrs.color.needsUpdate = true; P.attrs.aSize.needsUpdate = true; P.attrs.aAlpha.needsUpdate = true; };
