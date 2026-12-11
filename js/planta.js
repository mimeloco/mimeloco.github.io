// Planta HD de ACUPEX: trasbordo, balanza, cancha, chancadora, molino, flotación, espesador, filtro, secado, galpón y cobertizo.
// Geometría redondeada, materiales PBR, texturas procedurales. Misma API que usa escena.js (ver objetos.js, que la reexporta).
import * as THREE from './vendor/three.module.min.js';
import { rng } from './util.js';
import { matMineral, matConcentrado, pilaGeo, CA, CA2 } from './mundo.js';
import {
  LINK, E, noche, ligar, M, tex, lienzo, normalDe, texChapa, texEspuma, texAgua, texRayas, texMolino, texConcreto, texTierra, texEstriada, rotulo, rotuloMat, ledCanvas, ledPintar,
  vidrioLuz, lente, luzRoja, charcoLuz, matCobreMate, rb, add, cy, cyX, cyZ, lathe, tuboRecto, brida, tubo, v3, baranda, escalera, barrido, monton, rocaGeo, fundir, nubePuntos, rbGeo, weld,
  S, pernos, pernosAnillo, bridaP, valvula, soporteTubo, cordonAnillo, extintor, reflector, juntas, manchaSuelo, manchaPared, huella, esDecal,
} from './planta_base.js';
import { construirVida } from './planta_vida.js';

export { LINK };
const triCount = (q) => (q.geometry.index ? q.geometry.index.count : q.geometry.attributes.position.count) / 3;
const V3 = THREE.Vector3; const UYV = new V3(0, 1, 0), UY = UYV;
export const TRAS = { tolva: new V3(-24, 0, 300.5), cintaA: new V3(-26.5, 4.4, 300.0), cintaB: new V3(-37.6, 4.2, 297.6) };
const Z = 705; const mJunta2 = S('#26231f', { roughness: 0.9, metalness: 0.2 });
function uvBoveda(geo, largo, arco) { const u = geo.attributes.uv; for (let i = 0; i < u.count; i++) { const a = u.getX(i), v = u.getY(i); u.setXY(i, v * largo, a * arco * 0.25); } }

// ---------- faja transportadora (eje z local, origen en A) ----------
function faja(len, o = {}) {
  const g = new THREE.Group(); const z0 = -(o.cola ?? 1), z1 = len + (o.cabeza ?? 0.6), L = z1 - z0, zc = (z0 + z1) / 2;
  barrido([v3(0, 0, z0), v3(0, 0, z1)], [v3(0, 0, 1), v3(0, 0, 1)], () => [[-0.8, 0.31, 1], [-0.35, 0.15], [0.35, 0.15], [0.8, 0.31, 1], [0.8, 0.24, 1], [0.35, 0.08], [-0.35, 0.08], [-0.8, 0.24, 1], [-0.8, 0.31, 1]], M.goma, g, 0.4);
  for (const s of [-1, 1]) rb(g, 0.16, 0.42, L, M.naranja, s * 0.99, -0.02, zc, 0.06, 1);
  for (let z = z0 + 0.5; z < z1 - 0.3; z += 1.2) {
    cyX(g, 0.075, 0.62, M.acero, 0, 0.0, z, 10);
    for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.075, 0.075, 0.5, 10), M.acero, s * 0.55, 0.1, z, 0, 0, Math.PI / 2 + s * 0.35);
    rb(g, 1.9, 0.07, 0.1, M.aceroOsc, 0, -0.13, z, 0.03, 1);
  }
  for (const z of [z0 + 0.2, z1 - 0.2]) { cyX(g, 0.32, 1.55, M.aceroOsc, 0, 0.02, z, 16); for (const s of [-1, 1]) rb(g, 0.24, 0.3, 0.3, M.negro, s * 0.9, 0.02, z, 0.08, 1); }
  const zl = z0 + 0.4; for (const s of [-1, 1]) rb(g, 0.07, 0.34, 3.2, M.goma, s * 0.84, 0.36, zl + 1.4, 0.03, 1);
  for (const [za, zb] of (o.capotas || [])) { const c = add(g, new THREE.CylinderGeometry(1.06, 1.06, zb - za, 22, 1, true, Math.PI / 2, Math.PI), M.chapa, 0, 0.14, (za + zb) / 2, Math.PI / 2, 0, 0); c.userData.n = 1; }
  if (o.suelo) for (const z of o.apoyos || []) {
    const h = -o.suelo(z); for (const s of [-1, 1]) { rb(g, 0.2, h, 0.2, M.aceroOsc, s * 0.95, -h / 2 - 0.2, z, 0.07, 1); rb(g, 0.55, 0.07, 0.55, M.concreto, s * 0.95, -h - 0.17, z, 0.03, 1, 1.5); }
    rb(g, 2.2, 0.18, 0.2, M.aceroOsc, 0, -0.45, z, 0.06, 1); rb(g, 2.2, 0.15, 0.18, M.aceroOsc, 0, -h * 0.55, z, 0.05, 1);
    for (const s of [-1, 1]) tuboRecto(g, v3(s * 0.95, -0.3, z), v3(-s * 0.95, -h * 0.55, z), 0.05, M.aceroOsc, 6);
  }
  if (o.cabeza) { rb(g, 2.1, 1.0, 1.5, M.naranja, 0, 0.35, z1 - 0.9, 0.3, 2); }
  // detalle: pernos en largueros y bases, tambor de cabeza con forro, motorreductor, guardas, cable de emergencia, raspador, tensores de cola
  const lp = []; for (let z = z0 + 0.6; z < z1 - 0.4; z += 0.75) for (const s of [-1, 1]) { lp.push([s * 1.075, 0.1, z, s, 0, 0]); lp.push([s * 1.075, -0.13, z + 0.37, s, 0, 0]); } pernos(g, lp, 0.032, M.acero);
  const zh = z1 - 0.2, zt = z0 + 0.2;
  for (let k = -3; k <= 3; k++) rb(g, 1.5, 0.05, 0.07, M.negro, 0, 0.02, zh + k * 0.09, 0.015, 1); // forro acanalado del tambor motriz
  cyX(g, 0.11, 0.5, M.acero, 0.95, 0.02, zh, 10); cyX(g, 0.11, 0.5, M.acero, -0.95, 0.02, zh, 10);
  cyX(g, 0.34, 0.66, M.azul, 1.62, 0.02, zh, 14); for (let k = -3; k <= 3; k++) cyX(g, 0.37, 0.04, M.azulOsc, 1.62 + k * 0.08, 0.02, zh, 14); rb(g, 0.46, 0.52, 0.5, M.naranja, 1.28, 0.02, zh, 0.12, 1); cyX(g, 0.2, 0.2, M.amarillo, 1.12, 0.02, zh + 0.02, 10);
  rb(g, 1.0, 0.12, 0.8, M.aceroOsc, 1.62, -0.31, zh, 0.04, 1);
  for (const s of [-1, 1]) { cyX(g, 0.035, 0.7, M.acero, s * 0.7, 0.02, zt - 0.3, 6); rb(g, 0.12, 0.12, 0.12, M.aceroOsc, s * 0.95, 0.02, zt - 0.62, 0.03, 1); }
  rb(g, 1.7, 0.06, 0.34, M.negro, 0, -0.03, zh - 0.55, 0.02, 1); // raspador
  for (const s of [-1, 1]) for (const z of [zh - 0.25, zh - 0.25 - 0.6]) rb(g, 0.05, 0.62, 0.05, M.amarillo, s * 0.98, 0.4, z, 0.015, 1); rb(g, 1.96, 0.04, 0.05, M.amarillo, 0, 0.7, zh - 0.25, 0.015, 1); rb(g, 1.96, 0.04, 0.05, M.amarillo, 0, 0.7, zh - 0.85, 0.015, 1); // guarda de cabeza
  for (let z = z0 + 1.5; z < z1 - 1; z += 3.2) { cy(g, 0.022, 0.022, 0.62, M.amarillo, -1.14, 0.18, z, 5); rb(g, 0.1, 0.12, 0.08, M.rojo, -1.14, 0.5, z, 0.02, 1); }
  tuboRecto(g, v3(-1.14, 0.46, z0 + 1.0), v3(-1.14, 0.46, z1 - 1.0), 0.011, M.rojo, 4);
  rb(g, 0.16, 0.5, 0.05, M.blanco, -1.1, 0.45, zh - 1.3, 0.01, 1); rb(g, 0.14, 0.14, 0.04, M.rojo, -1.1, 0.55, zh - 1.28, 0.01, 1);
  return fundir(g);
}

// ---------- rampa de tierra del trasbordo ----------
function rampa(CR, g) {
  const N = 46, pts = [], tans = []; for (let i = 0; i <= N; i++) { const u = i / N; pts.push(CR.getPointAt(u)); tans.push(CR.getTangentAt(u)); }
  const b = -0.1;
  // los muros solo existen donde ya no pisan la pista (4,05 m a cada lado del eje) ni su berma
  const eje = [...CA.getSpacedPoints(900), ...CA2.getSpacedPoints(200)];
  const libreDe = (i, s) => { const P = pts[i], R = new V3().crossVectors(tans[i], new V3(0, 1, 0)).setY(0).normalize(), x = P.x + R.x * s * 3.4, z = P.z + R.z * s * 3.4; return eje.every((q) => Math.hypot(q.x - x, q.z - z) > 4.8); };
  const desde = {}; for (const s of [-1, 1]) { let i = N; while (i > 0 && libreDe(i - 1, s)) i--; desde[s] = i; }
  barrido(pts, tans, (i, P) => { const y = P.y; return [[-3.8, b, 1], [-3.8, Math.max(y - 0.4, b + 0.02)], [-3.66, Math.max(y - 0.2, b + 0.04)], [-3.46, y - 0.12, 1], [3.46, y - 0.12, 1], [3.66, Math.max(y - 0.2, b + 0.04)], [3.8, Math.max(y - 0.4, b + 0.02)], [3.8, b, 1], [-3.8, b, 1]]; }, M.concreto, g, 0.33);
  barrido(pts, tans, (i, P) => { const y = P.y; return [[-3.4, y - 0.13, 1], [-3.4, y, 1], [3.4, y, 1], [3.4, y - 0.13, 1], [-3.4, y - 0.13, 1]]; }, M.asfalto, g, 0.33);
  for (const s of [-1, 1]) barrido(pts.slice(desde[s]), tans.slice(desde[s]), (i, P) => { const y = P.y, a = s * 3.8, c = s * 3.4; const L = [[a, y - 0.13, 1], [a, y + 0.5], [a - s * 0.1, y + 0.6], [c + s * 0.1, y + 0.6], [c, y + 0.5], [c, y - 0.13, 1], [a, y - 0.13, 1]]; return s > 0 ? L : L.slice().reverse(); }, M.concretoCl, g, 0.33);
  // tapas de los extremos: la rampa es un terraplén macizo, no un cascarón hueco
  const cm = M.concreto.clone(); cm.side = THREE.DoubleSide; const cc = M.concretoCl.clone(); cc.side = THREE.DoubleSide;
  for (const i of new Set([0, N, desde[-1], desde[1]])) {
    const P = pts[i], T = tans[i], R = new V3().crossVectors(T, new V3(0, 1, 0)).setY(0).normalize(), y = P.y;
    const poly = (L, mat) => { const gg = new THREE.BufferGeometry(), v = [], ix = []; // polígono convexo en abanico
      for (const q of L) v.push(P.x + R.x * q[0], q[1], P.z + R.z * q[0]); for (let k = 1; k < L.length - 1; k++) ix.push(0, k, k + 1);
      gg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); gg.setIndex(ix); gg.computeVertexNormals(); g.add(new THREE.Mesh(gg, mat)); };
    if (i === 0 || i === N) poly([[-3.8, b], [3.8, b], [3.8, Math.max(y - 0.4, b + 0.02)], [3.66, Math.max(y - 0.2, b + 0.04)], [3.46, y - 0.12], [-3.46, y - 0.12], [-3.66, Math.max(y - 0.2, b + 0.04)], [-3.8, Math.max(y - 0.4, b + 0.02)]], cm);
    for (const sg of [-1, 1]) if (i === N || i === desde[sg]) poly([[sg * 3.8, y - 0.13], [sg * 3.4, y - 0.13], [sg * 3.4, y + 0.5], [sg * 3.5, y + 0.6], [sg * 3.7, y + 0.6], [sg * 3.8, y + 0.5]], cc);
  }
  for (let i = 3; i < N; i += 5) for (const s of [-1, 1]) if (i >= desde[s]) { const P = pts[i], T = tans[i], R = new V3().crossVectors(T, new V3(0, 1, 0)).setY(0).normalize(); cy(g, 0.07, 0.07, 0.45, M.amarillo, P.x + R.x * s * 3.6, P.y + 0.85, P.z + R.z * s * 3.6, 8); }
  // pavimento vivo: juntas, huellas de neumáticos, polvo en bordes y juntas verticales en las barreras
  const mj = S('#2a2724', { roughness: 0.95, metalness: 0 }); const at = (i, l, dy = 0) => { const P = pts[i], R = new V3().crossVectors(tans[i], new V3(0, 1, 0)).setY(0).normalize(); return new V3(P.x + R.x * l, P.y + dy, P.z + R.z * l); };
  const orient = (o, i) => { const T = tans[i]; o.rotation.order = 'YXZ'; o.rotation.set(-Math.asin(Math.max(-1, Math.min(1, T.y))), Math.atan2(T.x, T.z), 0); return o; };
  for (let i = 2; i < N - 1; i += 4) if (i >= Math.max(desde[-1], desde[1])) { const P = pts[i]; orient(rb(g, 6.8, 0.014, 0.05, mj, P.x, P.y + 0.007, P.z, 0.003, 1), i); }
  for (let i = 1; i < N - 2; i += 3) { const P = pts[i]; for (const s of [-1, 1]) if (i >= desde[s]) { const q = at(i, s * 3.39, 0.2); orient(rb(g, 0.06, 0.5, 0.045, mj, q.x, q.y, q.z, 0.01, 1), i); } }
  for (let i = 0; i < N - 2; i += 2) for (const l of [-1.15, 1.15]) huella(g, at(i, l), at(i + 2, l), 0.75, 0.012);
}

// ---------- trasbordo ----------
export function construirTrasbordo(CR) {
  const g = new THREE.Group(); const RG = new THREE.Group(); g.add(RG); rampa(CR, RG); fundir(RG);
  const T = new THREE.Group(); T.position.copy(TRAS.tolva); g.add(T);
  rb(T, 12.5, 0.35, 12.5, M.concretoCl, 0, 0.17, 0, 0.16, 2, 3);
  // tolva en tazón (lathe) con borde reforzado
  const perfil = []; perfil.push([1.12, 4.45]); for (let i = 0; i <= 16; i++) { const t = i / 16; perfil.push([1.15 + 4.35 * Math.sqrt(t), 4.75 + 1.65 * t]); }
  lathe(T, perfil, new THREE.MeshStandardMaterial({ color: '#7f8d9a', roughness: 0.42, metalness: 0.55, side: THREE.DoubleSide }), 0, 0, 0, 48);
  add(T, new THREE.TorusGeometry(5.52, 0.27, 8, 48), M.naranja, 0, 6.42, 0, Math.PI / 2, 0, 0);
  add(T, new THREE.TorusGeometry(3.3, 0.12, 8, 40), M.aceroOsc, 0, 5.3, 0, Math.PI / 2, 0, 0); add(T, new THREE.TorusGeometry(2.2, 0.1, 8, 32), M.aceroOsc, 0, 4.95, 0, Math.PI / 2, 0, 0);
  cy(T, 1.28, 1.28, 0.36, M.aceroOsc, 0, 4.6, 0, 20);
  cy(T, 1.3, 0.62, 0.95, M.aceroOsc, 0, 4.0, 0, 24); cy(T, 0.7, 0.7, 0.5, M.aceroOsc, 0, 3.3, 0, 16); // embudo de descarga: cierra el fondo del tazón
  cy(T, 1.3, 1.3, 0.06, M.aceroOsc, 0, 4.48, 0, 24);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    rb(T, 0.7, 5.5, 0.7, M.aceroOsc, sx * 3.2, 3.1, sz * 3.2, 0.25, 2); cy(T, 0.62, 0.62, 0.12, M.aceroOsc, sx * 3.2, 0.4, sz * 3.2, 14);
    tuboRecto(T, v3(sx * 3.2, 0.6, sz * 3.2), v3(sx * 3.2, 3.9, -sz * 3.2), 0.08, M.aceroOsc, 6);
  }
  for (const y of [1.9, 4.2]) for (const s of [-1, 1]) { rb(T, 6.4, 0.3, 0.3, M.aceroOsc, 0, y, s * 3.2, 0.1, 1); rb(T, 0.3, 0.3, 6.4, M.aceroOsc, s * 3.2, y, 0, 0.1, 1); }
  escalera(T, v3(3.3, 0.35, 6.0), v3(3.3, 6.4, 3.4), 0.9, M.aceroOsc, M.amarillo);
  // detalle de la tolva: pernos del borde, nervios, cordones de soldadura, placas base con anclajes, juntas, manchas y piedras sueltas
  const rt = (t) => 1.15 + 4.35 * Math.sqrt(t), yt = (t) => 4.75 + 1.65 * t;
  pernosAnillo(T, v3(0, 6.7, 0), UYV, 5.52, 64, 0.055, M.acero);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); const pts = [0.06, 0.16, 0.3, 0.5, 0.75, 0.98].map((t) => { const dr = 4.35 * 0.5 / Math.sqrt(t), n = Math.hypot(1.65, dr), off = 0.08; const rr = rt(t) + 1.65 / n * off; return v3(ca * rr, yt(t) - dr / n * off, sa * rr); }); tubo(T, pts, 0.07, M.aceroOsc, 14, 5); }
  for (const t of [0.22, 0.45, 0.7, 0.92]) cordonAnillo(T, 0, yt(t) - 0.01, 0, rt(t) + 0.03, M.negro, 0.03, 48);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    pernosAnillo(T, v3(sx * 3.2, 0.47, sz * 3.2), UYV, 0.5, 4, 0.06, M.acero, Math.PI / 4); rb(T, 0.9, 0.04, 0.9, M.aceroOsc, sx * 3.2, 0.36, sz * 3.2, 0.01, 1);
    rb(T, 0.78, 0.24, 0.78, M.aceroOsc, sx * 3.2, 5.9, sz * 3.2, 0.06, 1); pernosAnillo(T, v3(sx * 3.2, 6.03, sz * 3.2), UYV, 0.28, 4, 0.04, M.acero, Math.PI / 4);
    manchaPared(T, 1, sx * 3.2, 3.3, sz * 3.2 + (sz > 0 ? 0.356 : -0.356), 0.46, 3.6, sz > 0 ? 0 : Math.PI);
  }
  juntas(T, 0, 0, 12.5, 12.5, 0.36, 4.1);
  manchaSuelo(T, 3, -1.8, 0.352, -0.5, 4.6, 3.4, 0.3); manchaSuelo(T, 2, -3.4, 0.35, 0.8, 5.2, 4.2, 1.1); manchaSuelo(T, 3, 4.0, 0.352, -4.4, 3.0, 2.2, 2.0); manchaSuelo(T, 0, 3.4, 0.354, 3.1, 1.6, 1.4, 0.7); manchaSuelo(T, 0, -3.1, 0.354, -3.2, 1.2, 1.1, 2.4); manchaSuelo(T, 6, 0.5, 0.351, 5.2, 2.2, 1.8, 0.4);
  { const r2 = rng(12); const mm = [matMineral('#6a5545'), matMineral('#4f3f33')]; for (let k = 0; k < 9; k++) { const a = r2() * 6.28, rr = 2.6 + r2() * 3.4, sz2 = 0.06 + r2() * r2() * 0.22; const c = new THREE.Mesh(rocaGeo(sz2, k + 3, 1), mm[k % 2]); c.position.set(Math.cos(a) * rr, 0.36 + sz2 * 0.3, Math.sin(a) * rr); c.rotation.set(r2() * 3, r2() * 3, r2() * 3); T.add(c); } }
  extintor(T, 3.56, 0.7, -3.2, Math.PI / 2);
  // mineral dentro de la tolva (lo escala escena.js)
  const nivel = new THREE.Mesh(weld(new THREE.IcosahedronGeometry(1, 3)), matMineral('#6a5545')); const pg = nivel.geometry.attributes.position, r = rng(5);
  for (let i = 0; i < pg.count; i++) { const k = 1 + 0.16 * Math.sin(pg.getX(i) * 4 + pg.getZ(i) * 3) * Math.cos(pg.getY(i) * 5 + 1) + (r() - 0.5) * 0.02; pg.setXYZ(i, pg.getX(i) * 3.0 * k, pg.getY(i) * 0.9 * k, pg.getZ(i) * 3.0 * k); }
  nivel.geometry.computeVertexNormals(); nivel.position.set(0, 5.65, 0); nivel.userData.keep = true; T.add(nivel);
  fundir(T);
  // faja de trasbordo (baja de A a B)
  const A = TRAS.cintaA, Bp = TRAS.cintaB; const len = A.distanceTo(Bp);
  const f = faja(len, { cola: 2.6, cabeza: 0.6, capotas: [[-2.4, 1.6]], apoyos: [0, 3.8, 7.6, len], suelo: () => -4.15, cabezaCaja: true });
  f.position.copy(A); f.rotation.order = 'YXZ'; f.rotation.y = Math.atan2(Bp.x - A.x, Bp.z - A.z); f.rotation.x = Math.asin(-(Bp.y - A.y) / len); g.add(f);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = !esDecal(o); o.receiveShadow = true; } });
  return { g, nivel };
}

// ---------- farola ----------
function farola(g, o, x, z, h, y0 = 0) {
  const base = y0;
  cy(g, 0.34, 0.4, 0.3, M.concreto, x, base + 0.15, z, 8);
  const perfil = [[0.26, 0.3], [0.2, 1.5], [0.14, h * 0.6], [0.1, h]]; lathe(g, perfil.map((q) => [q[0], base + q[1]]), M.aceroOsc, x, 0, z, 8);
  tubo(g, [v3(x, base + h - 0.4, z), v3(x + 0.25, base + h + 0.2, z), v3(x + 1.0, base + h + 0.55, z), v3(x + 1.75, base + h + 0.3, z)], 0.07, M.aceroOsc, 6, 5);
  rb(g, 1.3, 0.2, 0.55, M.aceroOsc, x + 1.95, base + h + 0.25, z, 0.09, 1); rb(g, 1.1, 0.05, 0.42, lente, x + 1.95, base + h + 0.13, z, 0.02, 1);
  pernosAnillo(g, v3(x, base + 0.3, z), UYV, 0.3, 6, 0.04, M.acero); rb(g, 0.22, 0.34, 0.12, M.aceroOsc, x, base + 1.1, z + 0.27, 0.03, 1); pernos(g, [[x - 0.07, base + 1.1, z + 0.34, 0, 0, 1], [x + 0.07, base + 1.1, z + 0.34, 0, 0, 1]], 0.025, M.acero);
  cy(g, 0.17, 0.17, 0.04, M.aceroOsc, x, base + 0.9, z, 8); cy(g, 0.17, 0.17, 0.04, M.aceroOsc, x, base + 2.2, z, 8); manchaPared(g, 1, x, base + 1.0, z + 0.2, 0.34, 1.6, 0);
  const pool = charcoLuz(7.5); pool.position.set(x + 1.95, base + 0.34, z); g.add(pool);
  o.lamparas.push(new V3(x + 1.95, base + h + 0.05, z));
}

// ---------- planta: arco, balanza, cancha, pilas, oficina ----------
export function construirPlanta() {
  const g = new THREE.Group();
  const o = { g, barrera: null, pantalla: null, lamparas: [], halos: [], pilas: [], cartelPila: null };
  // arco de entrada
  const arc = new THREE.Group(); arc.position.set(0, 0, 590); g.add(arc);
  for (const s of [-1, 1]) { rb(arc, 1.3, 0.5, 1.3, M.concreto, s * 6.2, 0.25, 0, 0.12, 2, 2); rb(arc, 0.9, 7.9, 0.9, M.concretoCl, s * 6.2, 4.2, 0, 0.3, 3, 2.5); rb(arc, 1.1, 0.4, 1.1, M.aceroOsc, s * 6.2, 8.2, 0, 0.14, 2); }
  rb(arc, 14.2, 2.4, 0.9, M.azulOsc, 0, 7.2, 0, 0.5, 3); rb(arc, 14.4, 0.32, 1.15, M.naranja, 0, 8.6, 0, 0.14, 2); rb(arc, 14.4, 0.18, 1.1, M.naranjaOsc, 0, 5.95, 0, 0.08, 1);
  const cartP = new THREE.Mesh(new THREE.PlaneGeometry(12.4, 1.95), rotuloMat(rotulo(['ACUPEX', 'PLANTA NASCA · ICA'], 2048, 320, '#16243d', '#ffffff', { borde: '#e0651f' }), 0.18)); cartP.position.set(0, 7.2, -0.47); cartP.rotation.y = Math.PI; arc.add(cartP);
  for (const s of [-1, 1]) { rb(arc, 0.5, 0.18, 0.4, M.aceroOsc, s * 3.4, 5.6, -0.8, 0.07, 1); rb(arc, 0.4, 0.04, 0.3, lente, s * 3.4, 5.5, -0.8, 0.02, 1); }
  // detalle del arco: anclajes, pernos de la viga, conductos, cámara, manchas
  { const L = []; for (const s of [-1, 1]) { pernosAnillo(arc, v3(s * 6.2, 0.5, 0), UYV, 0.5, 8, 0.055, M.acero, 0.4); pernosAnillo(arc, v3(s * 6.2, 8.4, 0), UYV, 0.35, 6, 0.04, M.acero); rb(arc, 1.12, 0.06, 1.12, M.aceroOsc, s * 6.2, 0.52, 0, 0.01, 1);
      for (const y of [6.35, 7.2, 8.05]) { L.push([s * 6.62, y, -0.46, 0, 0, -1]); L.push([s * 6.62, y, 0.46, 0, 0, 1]); }
      cy(arc, 0.04, 0.04, 7.4, M.negro, s * 5.7, 4.3, -0.5, 6); for (const y of [1.2, 3.0, 4.8, 6.6]) cy(arc, 0.06, 0.06, 0.05, M.acero, s * 5.7, y, -0.5, 6); rb(arc, 0.34, 0.44, 0.16, M.aceroOsc, s * 5.7, 1.0, -0.56, 0.03, 1);
      manchaPared(arc, 1, s * 6.2, 2.6, -0.452, 0.7, 4.4, Math.PI); manchaPared(arc, 4, s * 6.2, 1.3, -0.452, 0.88, 2.2, Math.PI); manchaPared(arc, 4, s * 6.2, 1.3, 0.452, 0.88, 2.2, 0); }
    for (let x = -6.5; x <= 6.5; x += 0.65) { L.push([x, 8.33, -0.46, 0, 0, -1]); L.push([x, 6.07, -0.46, 0, 0, -1]); } pernos(arc, L, 0.034, M.acero); cordonAnillo(arc, 6.2, 5.9, 0, 0.48, M.negro, 0.03, 4);
    cy(arc, 0.05, 0.05, 1.0, M.aceroOsc, -6.2, 8.9, 0, 6); rb(arc, 0.2, 0.2, 0.36, M.negro, -6.2, 9.45, -0.1, 0.05, 1); add(arc, new THREE.SphereGeometry(0.1, 10, 8), M.vidrio, -6.2, 9.43, -0.32); }
  // balanza (plataforma, fosa, rampas, celdas)
  const bal = new THREE.Group(); bal.position.set(0, -0.165, 609); // plataforma a ras de la pista: más alta, las ruedas se hundían en ella
  g.add(bal);
  rb(bal, 6.6, 0.3, 17.6, M.concretoCl, 0, 0.1, 0, 0.12, 2, 3);
  rb(bal, 5.4, 0.34, 16.4, M.estriada, 0, 0.17, 0, 0.09, 2, 0.8);
  for (const s of [-1, 1]) { rb(bal, 0.34, 0.4, 16.5, M.amarillo, s * 2.62, 0.2, 0, 0.12, 2); for (let k = -2; k <= 2; k++) cy(bal, 0.22, 0.22, 0.1, M.aceroOsc, s * 2.9, 0.12, k * 3.6, 10); }
  { const L = []; for (let z = -7.8; z <= 7.8; z += 0.8) for (const s of [-1, 1]) L.push([s * 2.38, 0.35, z, 0, 1, 0]); pernos(bal, L, 0.03, M.acero); for (let z = -6.15; z < 8; z += 2.05) rb(bal, 4.7, 0.014, 0.04, mJunta2, 0, 0.345, z, 0.003, 1);
    tubo(bal, [v3(3.25, 0.22, -8.0), v3(3.25, 0.24, 0), v3(3.25, 0.22, 8.0)], 0.04, M.negro, 8, 5); rb(bal, 0.3, 0.3, 0.2, M.aceroOsc, 3.25, 0.28, -8.2, 0.03, 1); rb(bal, 0.3, 0.3, 0.2, M.aceroOsc, 3.25, 0.28, 8.2, 0.03, 1);
    manchaSuelo(bal, 2, 0.4, 0.347, -2.6, 3.8, 4.6, 0.4); manchaSuelo(bal, 0, -0.9, 0.348, 1.8, 1.8, 1.4, 1.0); manchaSuelo(bal, 5, -1.4, 0.349, 0, 0.7, 14, 0); manchaSuelo(bal, 5, 1.4, 0.349, 0, 0.7, 14, 0); manchaSuelo(bal, 6, 2.0, 0.348, 5.4, 1.8, 1.4, 0.2); }
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.ExtrudeGeometry((() => { const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(2.2, 0); sh.lineTo(0, 0.22); sh.lineTo(0, 0); return sh; })(), { depth: 5.4, bevelEnabled: false }), M.asfalto); w.rotation.y = Math.PI / 2 * -1; w.position.set(2.7, 0.12, s * 8.2 + (s > 0 ? 2.2 : -2.2) * 0); w.scale.x = s; w.position.z = s * 8.2; bal.add(w); }
  // caseta de pesaje
  const cab = new THREE.Group(); cab.position.set(6.4, 0, 612); g.add(cab);
  rb(cab, 4.2, 3.0, 4.8, M.blanco, 0, 1.55, 0, 0.3, 3); rb(cab, 4.4, 0.35, 5.0, M.azulOsc, 0, 0.17, 0, 0.1, 2); rb(cab, 4.9, 0.3, 5.7, M.aceroOsc, 0, 3.2, 0, 0.14, 2); rb(cab, 4.6, 0.14, 5.4, M.negro, 0, 3.38, 0, 0.06, 1);
  rb(cab, 0.1, 1.25, 3.2, vidrioLuz, -2.12, 1.95, 0, 0.05, 1); rb(cab, 0.12, 0.1, 3.4, M.aceroOsc, -2.14, 2.6, 0, 0.04, 1); rb(cab, 0.12, 0.1, 3.4, M.aceroOsc, -2.14, 1.3, 0, 0.04, 1);
  rb(cab, 2.4, 1.2, 0.1, vidrioLuz, 0, 1.95, -2.4, 0.05, 1); rb(cab, 1.0, 2.0, 0.1, M.azul, 1.5, 1.1, -2.42, 0.06, 1); cy(cab, 0.05, 0.05, 0.3, M.cobre, 1.15, 1.0, -2.5, 8);
  rb(cab, 1.6, 0.32, 0.8, M.concreto, 1.5, 0.16, -2.8, 0.08, 1, 1.5);
  rb(cab, 1.2, 0.6, 0.9, M.galv, -0.2, 3.7, 0.8, 0.12, 2); cy(cab, 0.34, 0.34, 0.08, M.negro, -0.2, 4.02, 0.8, 16); cy(cab, 0.03, 0.03, 1.6, M.aceroOsc, 1.4, 4.2, 1.5, 6);
  rb(cab, 0.5, 0.16, 0.2, lente, 1.5, 2.45, -2.55, 0.05, 1);
  manchaPared(cab, 4, 0, 0.95, -2.41, 3.5, 1.1, Math.PI); manchaPared(cab, 4, -2.11, 0.95, 0, 4.0, 1.1, -Math.PI / 2); manchaPared(cab, 4, 0, 0.95, 2.41, 3.5, 1.1, 0); extintor(cab, -1.6, 0.55, -2.42, Math.PI);
  cy(cab, 0.04, 0.04, 2.9, M.negro, -2.1, 1.7, 2.36, 6); rb(cab, 0.3, 0.36, 0.14, M.aceroOsc, -2.1, 1.0, 2.4, 0.03, 1); pernos(cab, [[-2.2, 1.9, -0.8, -1, 0, 0], [-2.2, 1.9, 0.8, -1, 0, 0]], 0.03, M.acero);
  manchaSuelo(cab, 0, 1.4, 0.332, -2.9, 1.2, 0.9, 0.5);
  // pantalla LED de peso (arriba, fuera de la línea de cámara; mira hacia los camiones que llegan)
  const led = ledCanvas(1024, 424); o.pantalla = led;
  const pm = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.15), new THREE.MeshBasicMaterial({ map: led.tex, toneMapped: false })); pm.position.set(13.1, 5.9, 597.83); pm.rotation.y = Math.PI; g.add(pm);
  rb(g, 5.7, 2.6, 0.32, M.negro, 13.1, 5.9, 598.0, 0.14, 2); rb(g, 6.0, 0.18, 0.7, M.aceroOsc, 13.1, 7.3, 597.7, 0.07, 1);
  for (const sx of [10.8, 15.4]) { cy(g, 0.17, 0.2, 4.65, M.aceroOsc, sx, 2.32, 598.1, 12); rb(g, 0.8, 0.2, 0.8, M.concreto, sx, 0.1, 598.1, 0.07, 1, 1.5); }
  rb(g, 0.34, 0.34, 0.34, luzRoja, 13.1, 7.55, 597.9, 0.1, 1);
  o.setPantalla = (txt, sub) => { const k = txt + '|' + sub; if (k === led.ultimo) return; led.ultimo = k; ledPintar(led, txt, sub); };
  o.setPantalla('0.00 TN', 'BALANZA · ILUSTRATIVO');
  // barrera
  const bar = new THREE.Group(); bar.position.set(-3.6, 0, 604); g.add(bar);
  rb(bar, 0.95, 0.06, 0.95, M.aceroOsc, 0, 0.03, 0, 0.01, 1); pernosAnillo(bar, v3(0, 0.07, 0), UYV, 0.38, 4, 0.04, M.acero, Math.PI / 4); manchaPared(bar, 4, 0, 0.6, 0.36, 0.4, 0.8, 0); manchaPared(bar, 4, 0, 0.6, -0.36, 0.4, 0.8, Math.PI);
  rb(bar, 0.7, 1.6, 0.7, M.rojo, 0, 0.8, 0, 0.22, 2); rb(bar, 0.74, 0.12, 0.74, M.blanco, 0, 1.0, 0, 0.05, 1); rb(bar, 0.5, 0.1, 0.5, M.aceroOsc, 0, 1.65, 0, 0.04, 1); cy(bar, 0.12, 0.12, 0.2, luzRoja, 0, 1.78, 0, 10);
  const brazo = new THREE.Group(); brazo.position.set(0, 1.5, 0); bar.add(brazo);
  const rm = new THREE.MeshStandardMaterial({ map: (() => { const t = texRayas(); const c = t.clone(); c.repeat.set(1, 1); c.needsUpdate = true; return c; })(), roughness: 0.45, metalness: 0.1 });
  const ba = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 5.4, 14), rm); ba.rotation.z = Math.PI / 2; ba.position.x = 3.1; brazo.add(ba);
  rb(brazo, 0.5, 0.34, 0.34, M.negro, -0.45, 0, 0, 0.1, 1); cy(brazo, 0.12, 0.12, 0.28, M.aceroOsc, 0, 0, 0, 12).rotation.x = Math.PI / 2; add(brazo, new THREE.SphereGeometry(0.11, 10, 8), M.goma, 5.8, 0, 0);
  o.barrera = brazo; brazo.userData.keep = true; fundir(brazo);
  // cancha: losa de tierra compactada y pilas de mineral
  rb(g, 96, 0.2, 54, M.tierra, 44, 0.1, 680, 0.08, 1, 5);
  const defs = [[10, 678, 9, 6.4, ['LOTE 12', '2.7 % Cu', 'ILUSTRATIVO']], [62, 678, 8.5, 5.6, ['LOTE 13', '3.1 % Cu', 'ILUSTRATIVO']], [86, 692, 7, 4.6, ['LOTE 15', '2.4 % Cu', 'ILUSTRATIVO']]];
  const r = rng(33);
  const matP = [matMineral('#6a5545'), matMineral('#4f3f33'), matMineral('#6a5545')];
  const cartelPila = (lin, px, py, pz, y) => {
    const s = new THREE.Group(); s.position.set(px, 0, pz); s.rotation.y = Math.PI * 1.02; g.add(s);
    rb(s, 4.6, 2.8, 0.16, M.azulOsc, 0, y, 0, 0.14, 2); const tx = rotulo(lin, 1024, 612, '#f4efe6', '#16243d', { borde: '#e0651f' });
    const f = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.63), rotuloMat(tx, 0.1)); f.position.set(0, y, 0.09); s.add(f);
    for (const sx of [-1.8, 1.8]) { cy(s, 0.09, 0.09, y, M.aceroOsc, sx, y / 2, -0.12, 8); cy(s, 0.2, 0.2, 0.1, M.aceroOsc, sx, 0.25, -0.12, 10); }
    return s;
  };
  // mineral con variación de tamaño: grava fina, medianos y bolones; fragmentos con óxidos verdes y ocres
  const matR = [matMineral('#6a5545'), matMineral('#4f3f33'), matMineral('#86705c'), matMineral('#5a6e58'), matMineral('#7d6a3f')], wR = [0.3, 0.6, 0.8, 0.9, 1], rg6 = [0, 1, 2, 3, 4, 5].map((k) => rocaGeo(1, 20 + k * 7, 1));
  const rocas = (grupo, cx, cz, rad, alto, n, sx = 1, y0 = 0.2) => { for (let k = 0; k < n; k++) { const u = r(), sz = 0.08 + Math.pow(r(), 2.8) * 1.0, rr = Math.sqrt(r()) * rad * 0.92, a = r() * 6.283; const ys = y0 + alto * Math.pow(1 - rr / rad, 1.15) * 0.96 + 0.03; const c = new THREE.Mesh(rg6[k % 6], matR[wR.findIndex((w) => u < w)]); c.scale.set(sz * (0.8 + r() * 0.5), sz * (0.6 + r() * 0.5), sz * (0.8 + r() * 0.5)); c.position.set(cx + Math.cos(a) * rr * sx, ys - sz * 0.25, cz + Math.sin(a) * rr); c.rotation.set(r() * 3, r() * 6, r() * 3); grupo.add(c); } };
  const par = (x0, z0, x1, z1) => { const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), nx = -dz / L, nz = dx / L; for (const s2 of [-1.1, 1.1]) for (let t = 0; t < L; t += 4) { const t2 = Math.min(L, t + 4); huella(g, v3(x0 + dx * t / L + nx * s2, 0.2, z0 + dz * t / L + nz * s2), v3(x0 + dx * t2 / L + nx * s2, 0.2, z0 + dz * t2 / L + nz * s2), 0.75, 0.008); } };
  par(2, 658, 24, 692); par(26, 690, 76, 700); par(44, 656, 62, 668);
  defs.forEach((d, i) => {
    rocas(g, d[0], d[1], d[2], d[3], 78); manchaSuelo(g, 3, d[0], 0.208, d[1], d[2] * 2.7, d[2] * 2.5, i * 1.3); manchaSuelo(g, 2, d[0] + 2, 0.207, d[1] - d[2] * 0.6, d[2] * 2.2, d[2] * 1.6, i);
    const m = new THREE.Mesh(pilaGeo(d[2], d[3], 40 + i, { anillos: 9, sectores: 30 }), matP[i]); m.position.set(d[0], 0.2, d[1]); m.rotation.y = r() * 6; g.add(m);
    for (let k = 0; k < 7; k++) { const c = new THREE.Mesh(rocaGeo(0.4 + r() * 0.4, k + i * 9, 1), matP[(k + i) % 3 === 0 ? 0 : 1]); const a = r() * 6.28, rr = r() * d[2] * 0.62; c.position.set(d[0] + Math.cos(a) * rr, 0.2 + d[3] * Math.pow(1 - rr / d[2], 1.05) * 0.95 + 0.05, d[1] + Math.sin(a) * rr); c.rotation.set(r() * 3, r() * 3, r() * 3); g.add(c); }
    cartelPila(d[4], d[0] - 1, 0, d[1] - d[2] * 0.85, d[3] * 0.5 + 2.1);
  });
  const nueva = new THREE.Group(); nueva.position.set(34.5, 0.2, 664.8); g.add(nueva);
  const nm = new THREE.Mesh(pilaGeo(8.5, 5.6, 77, { anillos: 9, sectores: 30, alargada: 1.7 }), matP[0]); nueva.add(nm);
  for (let k = 0; k < 7; k++) { const c = new THREE.Mesh(rocaGeo(0.4 + r() * 0.4, k + 50, 1), matP[k % 3 ? 1 : 0]); const a = r() * 6.28, rr = r() * 6; c.position.set(Math.cos(a) * rr * 1.5, 0.4 + 5.2 * Math.pow(1 - rr / 8.5, 1.05), Math.sin(a) * rr * 0.7); nueva.add(c); }
  rocas(nueva, 0, 0, 8.5, 5.6, 70, 1.7, 0); o.nueva = nueva; nueva.userData.keep = true; fundir(nueva);
  manchaSuelo(g, 3, 34, 0.208, 660.6, 22, 12, 0.2); manchaSuelo(g, 2, 38, 0.207, 664, 14, 8, 0.7); manchaSuelo(g, 0, 20, 0.209, 676, 3, 2.6, 0.6); manchaSuelo(g, 0, 70, 0.209, 700, 3.4, 2.6, 2.1); manchaSuelo(g, 6, 50, 0.209, 692, 5, 3.2, 0.9);
  const cN = cartelPila(['LOTE 14', '2.9 % Cu', 'ILUSTRATIVO'], 17, 0, 664, 5.5); o.cartelNuevo = cN;
  // administración
  const adm = new THREE.Group(); adm.position.set(-26, 0, 636); g.add(adm);
  rb(adm, 15.6, 0.5, 9.6, M.concretoCl, 0, 0.25, 0, 0.18, 2, 3); rb(adm, 15, 4.7, 9, M.blanco, 0, 2.85, 0, 0.55, 3); rb(adm, 15.6, 0.4, 9.6, M.aceroOsc, 0, 5.4, 0, 0.18, 2); rb(adm, 15.0, 0.5, 9.0, M.azulOsc, 0, 5.8, 0, 0.2, 2);
  for (const sz of [-1, 1]) { for (let i = -2; i <= 2; i++) { rb(adm, 2.0, 1.7, 0.12, M.aceroOsc, i * 2.8, 3.3, sz * 4.55, 0.05, 1); rb(adm, 1.8, 1.5, 0.14, vidrioLuz, i * 2.8, 3.3, sz * 4.57, 0.05, 1); } rb(adm, 15.2, 0.25, 0.5, M.naranja, 0, 4.35, sz * 4.6, 0.1, 1); }
  rb(adm, 2.2, 3.1, 0.14, M.azul, 6, 1.9, 4.58, 0.08, 1); rb(adm, 3.2, 0.2, 1.6, M.aceroOsc, 6, 3.6, 5.3, 0.08, 1); for (const sx of [-1, 1]) cy(adm, 0.07, 0.07, 3.6, M.aceroOsc, 6 + sx * 1.4, 1.8, 6.0, 8);
  rb(adm, 3.2, 0.3, 1.8, M.concreto, 6, 0.15, 5.4, 0.1, 1, 1.5); rb(adm, 1.4, 0.7, 1.2, M.galv, -4, 6.4, 1, 0.16, 2); rb(adm, 1.4, 0.7, 1.2, M.galv, -1.6, 6.4, 1, 0.16, 2); cy(adm, 0.55, 0.55, 0.12, M.negro, -4, 6.8, 1, 16); cy(adm, 0.55, 0.55, 0.12, M.negro, -1.6, 6.8, 1, 16);
  for (const sz of [-1, 1]) { manchaPared(adm, 4, 0, 1.5, sz * 4.512, 13.2, 1.0, sz > 0 ? 0 : Math.PI); manchaPared(adm, 1, -6.5 + sz * 1.2, 3.4, sz * 4.512, 0.8, 2.5, sz > 0 ? 0 : Math.PI); } for (const sx of [-1, 1]) manchaPared(adm, 4, sx * 7.512, 1.5, 0, 7.0, 1.0, sx * Math.PI / 2);
  extintor(adm, 3.6, 1.0, 4.52, 0); cy(adm, 0.07, 0.07, 4.2, M.galv, -6.9, 2.6, 4.57, 8); cy(adm, 0.09, 0.09, 0.12, M.galv, -6.9, 0.58, 4.57, 8); cy(adm, 0.04, 0.04, 4.8, M.negro, 5.0, 2.9, 4.53, 6); rb(adm, 0.36, 0.5, 0.16, M.aceroOsc, 5.0, 1.2, 4.58, 0.03, 1);
  { const L = []; for (const sz of [-1, 1]) for (let i = -2; i <= 2; i++) for (const [dx, dy] of [[-0.95, 2.62], [0.95, 2.62], [-0.95, 3.98], [0.95, 3.98]]) L.push([i * 2.8 + dx, dy, sz * 4.66, 0, 0, sz]); pernos(adm, L, 0.028, M.acero); }
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.95), rotuloMat(rotulo(['ADMINISTRACIÓN · ACUPEX'], 1536, 230, '#16243d', '#ffd9a0', { borde: '#e0651f', escala: 0.62 }), 0.2)); sg.position.set(-3.6, 4.95, -4.64); sg.rotation.y = Math.PI; adm.add(sg);
  // farolas: sin postes sobre la línea de cámara de llegada (x ≈ ±5 en z 596)
  [[17, 594], [8.5, 622], [-15, 628], [46, 650], [72, 668], [90, 672], [110, 682], [-12, 650]].forEach(([x, z]) => farola(g, o, x, z, 9, z > 640 ? 0.2 : 0.1));
  fundir(g);
  g.traverse((q) => { if (q.isMesh) { q.castShadow = !esDecal(q) && triCount(q) > 1800; q.userData.sinSombra = !q.castShadow; q.receiveShadow = true; } });
  const vida = construirVida(); g.add(vida.g); o.vida = vida; o.actualizar = (p, t, q) => vida.actualizar(p, t, q);
  return o;
}

// ---------- proceso ----------
function chancadora(g, o, drv) {
  const cr = new THREE.Group(); cr.position.set(70, 0, Z); g.add(cr);
  rb(cr, 11, 0.6, 10, M.concretoCl, 0, 0.3, 0, 0.2, 2, 3);
  const cuerpo = new THREE.Group(); cuerpo.userData.keep = true; cr.add(cuerpo);
  rb(cuerpo, 5.4, 4.6, 5.4, M.azulOsc, 0, 2.9, 0, 0.7, 3); rb(cuerpo, 5.8, 0.5, 5.8, M.naranja, 0, 5.2, 0, 0.22, 2); rb(cuerpo, 3.4, 1.8, 3.4, M.aceroOsc, 0, 6.2, 0, 0.35, 2);
  for (const s of [-1, 1]) { rb(cuerpo, 0.3, 3.4, 4.2, M.aceroOsc, s * 2.78, 2.9, 0, 0.1, 1); rb(cuerpo, 4.2, 3.4, 0.3, M.aceroOsc, 0, 2.9, s * 2.78, 0.1, 1); for (let k = -1; k <= 1; k++) cyX(cuerpo, 0.1, 0.12, M.acero, s * 2.9, 1.9 + (k + 1) * 0.9, 0, 8); }
  rb(cuerpo, 2.2, 0.2, 1.8, M.negro, 0, 1.3, 2.8, 0.06, 1); rb(cuerpo, 1.2, 0.8, 0.12, M.naranja, 2.8 - 2.8, 3.4, 2.82, 0.05, 1);
  fundir(cuerpo);
  const hp = []; for (let i = 0; i <= 14; i++) { const t = i / 14; hp.push([2.0 + 3.6 * Math.pow(t, 0.8), 7.0 + 3.2 * t]); } hp.unshift([1.95, 6.4]);
  lathe(cr, hp, new THREE.MeshStandardMaterial({ color: '#7f8d9a', roughness: 0.45, metalness: 0.55, side: THREE.DoubleSide }), 0, 0, 0, 40);
  add(cr, new THREE.TorusGeometry(5.62, 0.3, 8, 40), M.naranja, 0, 10.3, 0, Math.PI / 2, 0, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { rb(cr, 0.7, 6.4, 0.7, M.aceroOsc, sx * 2.9, 3.8, sz * 2.9, 0.25, 2); }
  for (const s of [-1, 1]) { rb(cr, 6.2, 0.4, 0.4, M.aceroOsc, 0, 6.8, s * 2.9, 0.12, 1); rb(cr, 0.4, 0.4, 6.2, M.aceroOsc, s * 2.9, 6.8, 0, 0.12, 1); }
  for (const s of [-1, 1]) tuboRecto(cr, v3(s * 2.9, 0.6, 2.9), v3(-s * 2.9, 6.6, 2.9), 0.09, M.aceroOsc, 6);
  escalera(cr, v3(-3.0, 0.6, -6.2), v3(-3.0, 10.4, -3.8), 1.0, M.aceroOsc, M.amarillo);
  // volante (gira desde escena.js)
  const vol = new THREE.Group(); vol.position.set(3.4, 3.2, 0); cr.add(vol); vol.userData.keep = true;
  const aro = new THREE.TorusGeometry(1.7, 0.26, 14, 40); aro.rotateY(Math.PI / 2); add(vol, aro, M.azulOsc, 0, 0, 0);
  cyX(vol, 0.48, 0.9, M.acero, 0.1, 0, 0, 16); cyX(vol, 0.22, 1.5, M.cobre, 0.3, 0, 0, 12);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; const b = rb(vol, 0.22, 1.5, 0.34, M.naranja, 0, Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0.09, 1); b.rotation.x = -a; }
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.26; const b = rb(vol, 0.3, 0.12, 0.5, M.amarillo, 0, Math.cos(a) * 1.7, Math.sin(a) * 1.7, 0.04, 1); b.rotation.x = -a; }
  fundir(vol);
  o.vivos.volante = vol;
  // motor eléctrico y correa
  rb(cr, 2.6, 0.4, 1.8, M.aceroOsc, 6.8, 0.8, 0, 0.1, 1); cyX(cr, 0.75, 2.2, M.azul, 6.8, 1.65, 0, 20); for (let k = -4; k <= 4; k++) cyX(cr, 0.81, 0.08, M.azulOsc, 6.8 + k * 0.23, 1.65, 0, 20);
  rb(cr, 0.3, 1.0, 1.2, M.negro, 5.5, 1.65, 0, 0.1, 1); tuboRecto(cr, v3(3.9, 4.8, 0.6), v3(5.4, 2.3, 0.6), 0.05, M.goma, 6); tuboRecto(cr, v3(3.9, 1.6, 0.6), v3(5.4, 1.0, 0.6), 0.05, M.goma, 6);
  // detalle de la chancadora: pernos de la tolva, nervios y cordones, línea de agua con boquillas, tablero eléctrico, juntas, manchas y reflector
  pernosAnillo(cr, v3(0, 10.62, 0), UYV, 5.62, 64, 0.06, M.acero);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.2, ca = Math.cos(a), sa = Math.sin(a); const pts = [0.08, 0.25, 0.5, 0.75, 0.98].map((t) => { const rr = 2.0 + 3.6 * Math.pow(t, 0.8) + 0.1, yy = 7.0 + 3.2 * t - 0.08; return v3(ca * rr, yy, sa * rr); }); tubo(cr, pts, 0.07, M.aceroOsc, 12, 5); }
  for (const t of [0.3, 0.62, 0.9]) cordonAnillo(cr, 0, 7.0 + 3.2 * t - 0.01, 0, 2.0 + 3.6 * Math.pow(t, 0.8) + 0.04, M.negro, 0.03, 44);
  add(cr, new THREE.TorusGeometry(5.95, 0.035, 5, 64), M.azulCl, 0, 10.0, 0, Math.PI / 2, 0, 0); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; const n = add(cr, new THREE.ConeGeometry(0.06, 0.22, 6), M.acero, Math.cos(a) * 5.9, 10.0, Math.sin(a) * 5.9); n.quaternion.setFromUnitVectors(UYV, v3(-Math.cos(a), -0.4, -Math.sin(a)).normalize()); }
  tubo(cr, [v3(5.95, 10.0, 0), v3(6.6, 9.4, 0.4), v3(6.6, 3.0, 0.4), v3(6.6, 0.8, 0.4)], 0.07, M.azulCl, 16, 6); valvula(cr, v3(6.6, 2.2, 0.4), v3(0, 1, 0), 0.07, M.azulCl, M.azul);
  rb(cr, 1.1, 1.9, 0.5, M.galv, 9.2, 1.55, -1.9, 0.05, 1); rb(cr, 0.9, 1.5, 0.06, M.aceroOsc, 9.2, 1.6, -1.64, 0.02, 1); rb(cr, 0.3, 0.3, 0.04, M.rojo, 9.2, 2.1, -1.6, 0.02, 1); tubo(cr, [v3(9.0, 1.0, -1.9), v3(8.6, 0.8, -1.2), v3(8.0, 1.0, -0.4), v3(7.9, 1.4, 0)], 0.05, M.negro, 12, 5);
  pernos(cr, [[5.7, 1.0, 0.7, 0, 1, 0], [7.9, 1.0, 0.7, 0, 1, 0], [5.7, 1.0, -0.7, 0, 1, 0], [7.9, 1.0, -0.7, 0, 1, 0]], 0.05, M.acero);
  { const L = []; for (const sz of [-1, 1]) for (let x = -1.8; x <= 1.8; x += 0.9) for (const y of [1.6, 2.9, 4.2]) L.push([x, y, sz * 2.93, 0, 0, sz]); pernos(cr, L, 0.045, M.acero); }
  juntas(cr, 0, 0, 11, 10, 0.61, 5.5); manchaSuelo(cr, 3, 0, 0.612, 3.8, 6.4, 4.0, 0.3); manchaSuelo(cr, 2, -1, 0.611, -1, 9, 8, 1.0); manchaSuelo(cr, 0, 6.6, 0.613, 0.9, 2.4, 1.8, 0.2); manchaSuelo(cr, 0, -3.4, 0.613, -3.6, 1.4, 1.2, 1.3);
  for (const sx of [-1, 1]) manchaPared(cr, 1, sx * 2.9, 3.6, 3.27, 0.5, 5.6, 0);
  manchaPared(cr, 4, 0, 2.2, 2.945, 3.9, 1.9, 0); manchaPared(cr, 4, 0, 2.2, -2.945, 3.9, 1.9, Math.PI);
  extintor(cr, 2.9, 0.9, -3.26, Math.PI); reflector(cr, -2.9, 6.6, 3.3, 0, 0.62, 3.6, 1.0);
  fundir(cr);
  // movimiento del cuerpo (vibración) y polvo: conductor
  drv.push((t, run) => { cuerpo.position.set(Math.sin(t * 37) * 0.012 * run, Math.sin(t * 53) * 0.01 * run, Math.sin(t * 41) * 0.012 * run); });
  // polvo desde la boca y chispas
}

function molino(g, o) {
  const mo = new THREE.Group(); mo.position.set(106, 0, Z); g.add(mo);
  for (const s of [-1, 1]) { rb(mo, 4.4, 0.5, 6.4, M.concretoCl, s * 8.0, 0.25, 0, 0.14, 2, 3); rb(mo, 3.0, 5.4, 4.8, M.concreto, s * 8.0, 3.2, 0, 0.5, 3, 3); rb(mo, 3.4, 0.5, 5.2, M.aceroOsc, s * 8.0, 6.1, 0, 0.18, 2); cyX(mo, 1.7, 0.6, M.negro, s * 8.0, 7.4, 0, 20); }
  const tambor = new THREE.Group(); tambor.position.y = 7.4; mo.add(tambor); tambor.userData.keep = true;
  const mt = texMolino();
  const dm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0.4, map: mt.map, normalMap: mt.normalMap });
  const dr = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 10, 56, 1, false), dm); dr.rotation.z = Math.PI / 2; tambor.add(dr);
  for (const s of [-1, 1]) {
    const cn = lathe(tambor, [[4.25, 0], [3.4, 0.55], [2.4, 1.25], [1.7, 2.1], [1.6, 2.4]], M.aceroOsc, 0, 0, 0, 40); cn.rotation.z = -Math.PI / 2 * s; cn.position.x = s * 5.0;
    cyX(tambor, 1.6, 1.6, M.acero, s * 7.6, 0, 0, 24);
  }
  const girth = (() => { const sh = new THREE.Shape(); const n = 64, R = 4.75, r = 4.45; for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 0.5) / n * Math.PI * 2; const pts = [[a0, r], [a0 + 0.012, R], [a1 - 0.012, R], [a1, r]]; pts.forEach((q, k) => { const x = Math.cos(q[0]) * q[1], y = Math.sin(q[0]) * q[1]; if (i === 0 && k === 0) sh.moveTo(x, y); else sh.lineTo(x, y); }); } sh.closePath(); const h = new THREE.Path(); h.absarc(0, 0, 4.1, 0, Math.PI * 2, true); sh.holes.push(h); return new THREE.ExtrudeGeometry(sh, { depth: 0.9, bevelEnabled: false, curveSegments: 4 }); })();
  girth.rotateY(Math.PI / 2); girth.translate(1.15, 0, 0); add(tambor, girth, M.negro, 0, 0, 0);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; const b = rb(tambor, 9.2, 0.28, 0.5, M.aceroOsc, 0, Math.cos(a) * 4.3, Math.sin(a) * 4.3, 0.1, 1); b.rotation.x = -a; }
  for (const x of [-4.4, -1.6, 3.4]) { const rg = add(tambor, new THREE.TorusGeometry(4.24, 0.14, 5, 40), M.aceroOsc, x, 0, 0, 0, Math.PI / 2, 0); }
  // detalle del molino: pernos de las bridas de los casquetes, boca de visita, cordones de soldadura del casco
  for (const s of [-1, 1]) { pernosAnillo(tambor, v3(s * 5.19, 0, 0), v3(s, 0, 0), 3.95, 40, 0.075, M.acero); pernosAnillo(tambor, v3(s * 5.83, 0, 0), v3(s, 0, 0), 3.0, 28, 0.065, M.acero, 0.1); pernosAnillo(tambor, v3(s * 7.7, 0, 0), v3(s, 0, 0), 1.2, 12, 0.06, M.acero); }
  for (const sy of [-1, 1]) { cy(tambor, 0.72, 0.72, 0.14, M.aceroOsc, 0.4, sy * 4.24, 0, 16); pernosAnillo(tambor, v3(0.4, sy * 4.33, 0), v3(0, sy, 0), 0.58, 12, 0.045, M.acero); }
  for (const xx of [-3.1, 0.3, 2.3]) { const w = new THREE.Mesh(new THREE.TorusGeometry(4.215, 0.03, 4, 64), M.negro); w.rotation.y = Math.PI / 2; w.position.x = xx; tambor.add(w); }
  fundir(tambor); o.vivos.molino = tambor;
  // motor y reductor con piñón
  rb(mo, 6.6, 0.4, 3.6, M.concretoCl, 2, 0.2, 6.6, 0.14, 1, 3); cyZ(mo, 0.95, 2.8, M.azul, 2, 1.8, 7.0, 24); for (let k = -5; k <= 5; k++) cyZ(mo, 1.02, 0.08, M.azulOsc, 2, 1.8, 7.0 + k * 0.24, 24);
  rb(mo, 2.6, 2.4, 2.0, M.naranja, 2, 3.4, 4.6, 0.4, 2); rb(mo, 1.6, 0.5, 1.6, M.aceroOsc, 2, 1.0, 7.0, 0.1, 1); tuboRecto(mo, v3(2, 3.4, 3.7), v3(2, 6.0, 2.2), 0.28, M.aceroOsc, 14);
  // chute de alimentación desde la faja y descarga hacia flotación
  rb(mo, 2.6, 3.4, 2.4, M.naranja, -8.2, 10.4, 0, 0.5, 3); rb(mo, 1.6, 2.4, 1.6, M.aceroOsc, -8.4, 8.4, 0, 0.3, 2);
  rb(mo, 3.4, 2.6, 3.4, M.aceroOsc, 9.4, 5.2, 0, 0.5, 3);
  { const L = []; for (const s of [-1, 1]) for (const dx of [-1.3, 1.3]) for (const dz of [-2.0, 0, 2.0]) L.push([s * 8 + dx, 6.37, dz, 0, 1, 0]); pernos(mo, L, 0.06, M.acero); }
  rb(mo, 1.7, 1.1, 1.1, M.azulOsc, -2.4, 0.95, 6.6, 0.1, 1); cy(mo, 0.38, 0.38, 0.5, M.aceroOsc, -2.4, 1.75, 6.6, 12); tubo(mo, [v3(-2.4, 2.0, 6.6), v3(-1.8, 3.2, 5.8), v3(-0.6, 4.4, 4.6), v3(0.4, 5.2, 3.6)], 0.05, M.negro, 16, 5); tubo(mo, [v3(-2.0, 1.2, 6.2), v3(-0.5, 2.6, 5.4), v3(0.8, 3.2, 4.8)], 0.04, M.cobre, 14, 5);
  pernos(mo, [[0.9, 0.42, 6.0, 0, 1, 0], [3.1, 0.42, 6.0, 0, 1, 0], [0.9, 0.42, 7.2, 0, 1, 0], [3.1, 0.42, 7.2, 0, 1, 0]], 0.06, M.acero); pernos(mo, [[1.0, 2.62, 4.6 + 1.0, 0, 0, 1], [3.0, 2.62, 5.6, 0, 0, 1], [1.0, 4.3, 5.6, 0, 0, 1], [3.0, 4.3, 5.6, 0, 0, 1]], 0.05, M.acero);
  manchaSuelo(mo, 0, 2.4, 0.405, 7.4, 2.4, 1.8, 0.2); manchaSuelo(mo, 0, -2.4, 0.405, 7.0, 1.6, 1.3, 1.4); manchaSuelo(mo, 6, 9.0, 0.21, 3.6, 6.4, 5.0, 0.4); manchaSuelo(mo, 3, -9.0, 0.21, 0.5, 5.2, 4.0, 0.8);
  for (const s of [-1, 1]) { manchaPared(mo, 1, s * 8, 3.2, -2.41, 1.6, 4.4, Math.PI); manchaPared(mo, 4, s * 8, 1.9, -2.41, 1.9, 1.6, Math.PI); manchaPared(mo, 4, s * 8, 1.9, 2.41, 1.9, 1.6, 0); }
  extintor(mo, 9.5, 0.9, -2.5, Math.PI); reflector(mo, -5.2, 5.8, 3.3, 0, 0.22, 6.5, 5.6);
  fundir(mo);
}

const BUB = weld(new THREE.IcosahedronGeometry(1, 1));
function celdas(g, o) {
  const xs = [128, 140, 152, 164]; const cel = []; const em = texEspuma();
  const espuma = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, metalness: 0, map: em.map, normalMap: em.normalMap, emissive: '#6fa89a', emissiveIntensity: 0.14, normalScale: new THREE.Vector2(1.4, 1.4) });
  o.espumaMat = espuma;
  xs.forEach((x, i) => {
    const c = new THREE.Group(); c.position.set(x, 0, Z); g.add(c);
    const col = i % 2 ? M.azul : M.azulCl;
    rb(c, 10.6, 0.4, 7.8, M.aceroOsc, 0, 0.2, 0, 0.14, 2); rb(c, 10.2, 5.2, 7.4, col, 0, 2.7, 0, 1.9, 2);
    for (const sz of [-1, 1]) for (let k = -2; k <= 2; k++) cy(c, 0.14, 0.14, 4.4, M.aceroOsc, k * 2.0, 2.7, sz * 3.72, 6);
    rb(c, 10.5, 0.36, 7.7, M.blanco, 0, 5.35, 0, 0.17, 2);
    for (const s of [-1, 1]) { rb(c, 9.9, 0.42, 0.5, M.blanco, 0, 5.72, s * 3.1, 0.18, 2); rb(c, 0.5, 0.42, 6.3, M.blanco, s * 4.62, 5.72, 0, 0.18, 2); }
    rb(c, 8.4, 0.1, 5.7, espuma, 0, 5.58, 0, 0.04, 1, 2.2);
    rb(c, 10.4, 0.7, 1.0, M.cobre, 0, 5.45, -4.1, 0.26, 3); cyZ(c, 0.32, 1.4, M.cobre, 4.2, 5.0, -4.8, 12); cyZ(c, 0.32, 1.4, M.cobre, -4.2, 5.0, -4.8, 12);
    cy(c, 0.55, 0.62, 0.8, M.aceroOsc, 0, 6.0, 0, 18); rb(c, 1.7, 1.0, 1.7, M.aceroOsc, 0, 6.9, 0, 0.35, 2); cy(c, 0.58, 0.58, 1.4, M.azul, 0, 8.1, 0, 20); for (let k = 0; k < 3; k++) cy(c, 0.64, 0.64, 0.09, M.azulOsc, 0, 7.6 + k * 0.4, 0, 14);
    cy(c, 0.18, 0.18, 0.7, M.acero, 0, 9.0, 0, 8);
    const pal = new THREE.Group(); pal.position.set(0, 6.0, 0); c.add(pal); pal.userData.keep = true;
    cy(pal, 0.5, 0.5, 0.3, M.aceroOsc, 0, 0, 0, 14);
    rb(pal, 6.4, 0.16, 0.38, M.naranja, 0, 0, 0, 0.07, 1); rb(pal, 0.38, 0.16, 4.4, M.naranja, 0, 0, 0, 0.07, 1);
    for (const [px, pz, w, d] of [[3.1, 0, 0.18, 0.7], [-3.1, 0, 0.18, 0.7], [0, 2.1, 0.7, 0.18], [0, -2.1, 0.7, 0.18]]) rb(pal, w, 0.55, d, M.naranjaOsc, px, -0.25, pz, 0.06, 1);
    fundir(pal);
    // pasarela con barandas
    rb(c, 10.2, 0.14, 1.6, M.estriada, 0, 5.5, 4.55, 0.05, 1, 0.8); rb(c, 10.2, 0.3, 0.12, M.aceroOsc, 0, 5.4, 5.34, 0.04, 1);
    baranda(c, v3(-5.1, 5.57, 5.3), v3(5.1, 5.57, 5.3), M.amarillo, 1.0);
    for (const sx of [-4.4, 4.4]) { cy(c, 0.1, 0.1, 5.45, M.aceroOsc, sx, 2.72, 5.1, 8); tuboRecto(c, v3(sx, 0.2, 5.1), v3(sx * 0.4, 5.3, 4.0), 0.05, M.aceroOsc, 6); }
    if (i < 3) { pernosAnillo(c, v3(5.2, 2.6, 1.5), v3(1, 0, 0), 0.66, 10, 0.045, M.acero); pernosAnillo(c, v3(6.8, 2.6, 1.5), v3(1, 0, 0), 0.66, 10, 0.045, M.acero, 0.3); soporteTubo(c, 6.0, 2.6, 1.5, 0.5, 'x', M.aceroOsc, 0.2); const a = v3(5.0, 2.6, 1.5), b = v3(7.0, 2.6, 1.5); tuboRecto(c, a, b, 0.5, M.cobre, 14); brida(c, v3(5.15, 2.6, 1.5), b, 0.5, M.acero); brida(c, v3(6.85, 2.6, 1.5), a, 0.5, M.acero); cy(c, 0.14, 0.14, 0.9, M.aceroOsc, 6.0, 3.2, 1.5, 8); add(c, new THREE.TorusGeometry(0.34, 0.06, 8, 18), M.rojo, 6.0, 3.7, 1.5, Math.PI / 2, 0, 0); }
    if (i === 0) escalera(c, v3(-11.7, 0.2, 5.0), v3(-5.3, 5.55, 5.0), 1.0, M.aceroOsc, M.amarillo);
    if (i === 3) escalera(c, v3(11.7, 0.2, 5.0), v3(5.3, 5.55, 5.0), 1.0, M.aceroOsc, M.amarillo);
    { const L = []; for (let xx = -4.9; xx <= 4.9; xx += 0.55) for (const sz of [-1, 1]) L.push([xx, 5.53, sz * 3.58, 0, 1, 0]); for (let zz = -3.0; zz <= 3.0; zz += 0.6) for (const sx of [-1, 1]) L.push([sx * 4.98, 5.53, zz, 0, 1, 0]); pernos(c, L, 0.03, M.acero); }
    manchaSuelo(c, 6, 0, 0.215, -5.6, 9, 3.4, 0.1); manchaSuelo(c, 0, -3.5, 0.215, 5.6, 1.6, 1.4, 0.8);
    reflector(c, 3.6, 6.8, 5.7, 0, 0.22, 6.2, 1.3);
    { const r3 = rng(300 + i); const bm = [S('#eef6f0', { roughness: 0.3, metalness: 0 }), S('#bfd9cb', { roughness: 0.34, metalness: 0 }), S('#a58f62', { roughness: 0.4, metalness: 0 }), S('#4f4838', { roughness: 0.4, metalness: 0 })];
      for (let k = 0; k < 30; k++) { const sz2 = 0.1 + Math.pow(r3(), 1.8) * 0.28, u = r3(); const b2 = new THREE.Mesh(BUB, bm[u < 0.5 ? 0 : u < 0.8 ? 1 : u < 0.93 ? 2 : 3]); b2.scale.set(sz2, sz2 * 0.8, sz2); b2.position.set((r3() - 0.5) * 8.0, 5.62 + sz2 * 0.2, (r3() - 0.5) * 5.4); c.add(b2); } }
    fundir(c); cel.push({ x, pal });
  });
  o.vivos.celdas = cel;
  // espuma instanciada (burbujas suaves)
  const N = 18, nesp = xs.length * N; const eg = weld(new THREE.IcosahedronGeometry(0.6, 1)); eg.computeVertexNormals();
  const em2 = new THREE.MeshStandardMaterial({ color: '#f1f8f3', roughness: 0.32, metalness: 0.0, emissive: '#8fc4b0', emissiveIntensity: 0.2 });
  const esp = new THREE.InstancedMesh(eg, em2, nesp); esp.frustumCulled = false;
  const r = rng(55); const base = []; const cc = new THREE.Color();
  xs.forEach((x) => { for (let k = 0; k < N; k++) { base.push([x + (r() - 0.5) * 8.0, 5.7, Z + (r() - 0.5) * 5.4, r() * 6.28, 0.8 + r() * 0.75]); } });
  for (let i = 0; i < nesp; i++) { cc.set(i % 3 ? '#f4faf6' : '#cfe8dc'); esp.setColorAt(i, cc); }
  o.espumas = { mesh: esp, base }; g.add(esp);
}

function tuberias(g, o) {
  const T = (pts, r = 0.6, m = M.cobre) => tubo(g, pts, r, m, 30, 12);
  // molino -> celda 1: descarga curva, bomba, entrada
  T([v3(114.5, 6.4, Z + 0.4), v3(115.8, 4.6, Z + 1.0), v3(117.4, 3.15, Z + 1.5), v3(119.5, 3.05, Z + 1.5)], 0.62);
  tuboRecto(g, v3(119.5, 3.05, Z + 1.5), v3(122.9, 3.05, Z + 1.5), 0.62, M.cobre, 14); brida(g, v3(119.6, 3.05, Z + 1.5), v3(122.9, 3.05, Z + 1.5), 0.62, M.acero); brida(g, v3(122.8, 3.05, Z + 1.5), v3(119.5, 3.05, Z + 1.5), 0.62, M.acero);
  pernosAnillo(g, v3(119.6, 3.05, Z + 1.5), v3(1, 0, 0), 0.82, 10, 0.05, M.acero); pernosAnillo(g, v3(122.8, 3.05, Z + 1.5), v3(1, 0, 0), 0.82, 10, 0.05, M.acero, 0.3); valvula(g, v3(121.2, 3.05, Z + 1.5), v3(1, 0, 0), 0.4, M.aceroOsc, M.rojo);
  manchaSuelo(g, 6, 119.5, 0.21, Z + 3.2, 6.5, 3.2, 0.1); manchaSuelo(g, 0, 117.0, 0.213, Z + 1.9, 2.2, 1.8, 0.6);
  rb(g, 1.6, 0.5, 1.6, M.concretoCl, 117.0, 0.25, Z + 1.5, 0.1, 1, 2); cyZ(g, 0.7, 0.9, M.azul, 117.0, 1.0, Z + 1.5, 20); cyX(g, 0.5, 1.8, M.azulOsc, 118.0, 1.0, Z + 1.5, 16);
  // relave: celda 4 -> espesador (sube sobre el borde)
  T([v3(169.1, 2.6, Z + 1.5), v3(172, 2.6, Z + 1.5), v3(175.5, 3.0, Z + 1.5), v3(177.4, 4.6, Z + 1.3), v3(179.3, 5.0, Z + 1.0), v3(180.6, 4.2, Z + 0.7)], 0.55);
  for (const x of [172, 175]) { rb(g, 0.4, 2.2, 0.4, M.aceroOsc, x, 1.1, Z + 1.5, 0.12, 1); rb(g, 1.0, 0.1, 0.9, M.aceroOsc, x, 0.05, Z + 1.5, 0.04, 1); }
  // reactivos: línea de tubería trasera con soportes
  for (let x = 126; x <= 168; x += 6) { rb(g, 0.3, 6.6, 0.3, M.aceroOsc, x, 3.3, Z - 6.4, 0.1, 1); }
  tuboRecto(g, v3(124, 6.7, Z - 6.4), v3(170, 6.7, Z - 6.4), 0.22, M.verde, 10); tuboRecto(g, v3(124, 7.2, Z - 6.4), v3(170, 7.2, Z - 6.4), 0.16, M.rojo, 8);
  for (let x = 126; x <= 168; x += 6) { bridaP(g, v3(x + 3, 6.7, Z - 6.4), v3(1, 0, 0), 0.22, M.acero, M.aceroOsc, 6); bridaP(g, v3(x + 3, 7.2, Z - 6.4), v3(1, 0, 0), 0.16, M.acero, M.aceroOsc, 6); rb(g, 0.36, 0.06, 0.7, M.aceroOsc, x, 6.62, Z - 6.4, 0.02, 1); rb(g, 0.1, 0.5, 0.1, M.aceroOsc, x, 6.9, Z - 6.4 + 0.18, 0.02, 1); pernos(g, [[x - 0.1, 6.67, Z - 6.4 - 0.25, 0, 1, 0], [x + 0.1, 6.67, Z - 6.4 + 0.25, 0, 1, 0]], 0.03, M.acero); }
  for (let x = 126; x <= 168; x += 6) manchaPared(g, 1, x, 4.0, Z - 6.4 + 0.17, 0.3, 5.4, 0);
  // dique de contención de los tanques de reactivos
  { const m1 = M.concretoCl; rb(g, 21.4, 0.55, 0.35, m1, 139, 0.47, Z - 15.6, 0.06, 1, 3); rb(g, 21.4, 0.55, 0.35, m1, 139, 0.47, Z - 8.4, 0.06, 1, 3); rb(g, 0.35, 0.55, 7.2, m1, 128.4, 0.47, Z - 12, 0.06, 1, 3); rb(g, 0.35, 0.55, 7.2, m1, 149.6, 0.47, Z - 12, 0.06, 1, 3); manchaSuelo(g, 6, 139, 0.205, Z - 12, 20, 6, 0.1); manchaSuelo(g, 0, 134, 0.207, Z - 10, 2.2, 1.8, 0.9); }
  // tanques de reactivos detrás de las celdas
  [[132, 0], [139, 1], [146, 2]].forEach(([x, k]) => {
    const t = new THREE.Group(); t.position.set(x, 0, Z - 12); g.add(t); const h = 7 + k * 0.7;
    pernosAnillo(t, v3(0, 0.32, 0), UY, 2.15, 14, 0.06, M.acero); manchaPared(t, 1, 0, h * 0.5, -2.23, 1.3, h * 0.9, Math.PI); manchaPared(t, 1, 1.6, h * 0.5, 1.6, 1.3, h * 0.9, Math.PI / 4); manchaPared(t, 4, 0, 1.1, 2.23, 2.8, 2.0, 0); manchaPared(t, 4, 0, 1.1, -2.23, 2.8, 2.0, Math.PI);
    lathe(t, [[0, 0.1], [2.3, 0.1], [2.3, 0.3], [2.2, 0.4], [2.2, h], [2.0, h + 0.3], [1.5, h + 0.6], [0.9, h + 0.78], [0, h + 0.82]], k === 1 ? M.blanco : M.galv, 0, 0, 0, 40);
    for (const y of [1.8, 3.8, 5.8]) add(t, new THREE.TorusGeometry(2.23, 0.07, 6, 40), M.aceroOsc, 0, y, 0, Math.PI / 2, 0, 0);
    escalera(t, v3(2.0, 0.2, 2.6), v3(2.0, h + 0.2, 0.3), 0.7, M.aceroOsc, M.amarillo);
    tuboRecto(t, v3(0, h + 0.8, 0), v3(0, Z * 0 + h + 0.8, 0), 0.01, M.acero, 4); tubo(t, [v3(-2.2, 1.0, 0), v3(-3.0, 1.2, 1.4), v3(-3.0, 3.0, 5.0), v3(-3.0, 6.7, 5.6)], 0.18, M.verde, 20, 8);
    fundir(t);
  });
}

function espesador(g, o, drv) {
  const es = new THREE.Group(); es.position.set(190, 0, Z); g.add(es);
  const ag = texAgua(); const agua = new THREE.MeshStandardMaterial({ color: '#cfe4ef', roughness: 0.12, metalness: 0.25, map: ag.map, normalMap: ag.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), envMapIntensity: 1.4 });
  const dec = (t, s) => { t.repeat.set(s, s); };
  dec(ag.map, 2); dec(ag.normalMap, 2); drv.push((t) => { ag.map.offset.set(t * 0.004, t * 0.002); ag.normalMap.offset.set(t * 0.006, -t * 0.003); });
  lathe(es, [[0, 0.1], [12.4, 0.1], [12.4, 0.5], [12.1, 3.0], [12.2, 3.12], [11.9, 3.26], [11.4, 3.2]], new THREE.MeshStandardMaterial({ color: '#7f8a96', roughness: 0.42, metalness: 0.55, side: THREE.DoubleSide }), 0, 0, 0, 64);
  cy(es, 11.5, 11.5, 0.06, agua, 0, 3.22, 0, 64);
  add(es, new THREE.TorusGeometry(12.2, 0.34, 6, 56), M.blanco, 0, 3.2, 0, Math.PI / 2, 0, 0);
  add(es, new THREE.TorusGeometry(12.55, 0.28, 5, 48), M.aceroOsc, 0, 2.6, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; rb(es, 0.35, 3.1, 0.5, M.aceroOsc, Math.cos(a) * 12.3, 1.6, Math.sin(a) * 12.3, 0.12, 1).rotation.y = -a; }
  rb(es, 3.2, 3.2, 3.2, M.concreto, 0, 1.6, 0, 0.8, 3, 3);
  cy(es, 1.55, 1.55, 0.7, M.acero, 0, 3.55, 0, 24); cy(es, 1.65, 1.65, 0.12, M.aceroOsc, 0, 3.92, 0, 24);
  escalera(es, v3(-12.9, 0.2, -3.5), v3(-12.4, 3.2, -0.5), 0.9, M.aceroOsc, M.amarillo);
  // detalle del espesador: cordones del casco, costuras, pernos del borde, vertedero interior, descarga con válvula y bomba, manchas
  for (const y of [0.9, 1.7, 2.5]) cordonAnillo(es, 0, y, 0, 12.4 - 0.3 * (y - 0.5) / 2.5 + 0.02, M.negro, 0.035, 96);
  for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2 + 0.05; rb(es, 0.06, 2.7, 0.05, M.negro, Math.cos(a) * 12.27, 1.6, Math.sin(a) * 12.27, 0.01, 1).rotation.y = -a; }
  pernosAnillo(es, v3(0, 3.55, 0), UY, 12.2, 110, 0.05, M.acero); add(es, new THREE.TorusGeometry(11.55, 0.12, 6, 72), M.blanco, 0, 3.27, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; rb(es, 0.5, 0.18, 0.5, M.blanco, Math.cos(a) * 11.85, 3.3, Math.sin(a) * 11.85, 0.02, 1).rotation.y = -a; }
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + 0.3; const c0 = Math.cos(a), s0 = Math.sin(a), ry0 = Math.PI / 2 - a; manchaPared(es, i % 3 === 0 ? 4 : i % 3 === 1 ? 1 : 6, c0 * 12.34, i % 3 === 0 ? 0.9 : 1.6, s0 * 12.34, i % 3 === 0 ? 2.6 : 1.6, i % 3 === 0 ? 1.6 : 2.6, ry0); }
  { const c0 = Math.cos(-2.6), s0 = Math.sin(-2.6), P = (r2, y) => v3(c0 * r2, y, s0 * r2), ax = v3(c0, 0, s0); tuboRecto(es, P(12.2, 1.0), P(15.2, 1.0), 0.26, M.cobre, 12); bridaP(es, P(12.5, 1.0), ax, 0.26, M.acero, M.aceroOsc, 8); valvula(es, P(13.9, 1.0), ax, 0.26, M.aceroOsc, M.rojo);
    rb(es, 2.4, 0.4, 1.6, M.concretoCl, c0 * 16.4, 0.2, s0 * 16.4, 0.08, 1, 2); cy(es, 0.6, 0.6, 1.2, M.azul, c0 * 16.4, 1.0, s0 * 16.4, 16); rb(es, 0.9, 0.9, 0.9, M.naranja, c0 * 15.7, 0.85, s0 * 15.7, 0.15, 1);
    tubo(es, [P(16.8, 1.5), P(17.6, 2.4), P(17.8, 3.4)], 0.2, M.cobre, 12, 8); manchaSuelo(es, 6, c0 * 15.8, 0.1, s0 * 15.8, 6, 5, 0.4); }
  fundir(es);
  const pu = new THREE.Group(); pu.position.y = 4.2; es.add(pu); pu.userData.keep = true;
  for (const zz of [-0.62, 0.62]) for (const [xa, xb] of [[-12.4, -1.1], [1.1, 12.4]]) baranda(pu, v3(xa, 0.2, zz), v3(xb, 0.2, zz), M.amarillo, 1.0); rb(pu, 24.6, 0.05, 1.0, M.estriada, 0, 0.23, 0, 0.01, 1, 0.8);
  { const L = []; for (let x = -12; x <= 12; x += 0.8) { L.push([x, 0.26, 0.45, 0, 1, 0]); L.push([x, 0.26, -0.45, 0, 1, 0]); } pernos(pu, L, 0.03, M.acero); }
  rb(pu, 25, 0.4, 1.3, M.aceroOsc, 0, 0, 0, 0.17, 2); rb(pu, 25, 0.12, 0.2, M.naranja, 0, 0.26, 0.62, 0.05, 1); rb(pu, 25, 0.12, 0.2, M.naranja, 0, 0.26, -0.62, 0.05, 1); rb(pu, 25.2, 0.9, 0.08, M.amarillo, 0, 0.5, 0.66, 0.03, 1);
  rb(pu, 1.6, 0.9, 1.6, M.naranja, 0, 0.6, 0, 0.35, 2); cy(pu, 0.5, 0.5, 1.1, M.azul, 0, 1.5, 0, 16); cy(pu, 0.06, 0.06, 5.4, M.acero, 0, -2.1, 0, 6);
  for (const s of [-1, 1]) { rb(pu, 0.4, 0.3, 0.3, M.aceroOsc, s * 12.6, -0.1, 0, 0.1, 1); for (const k of [-1, 1]) tuboRecto(pu, v3(s * (3 + (k + 1) * 4.2), -0.15, 0), v3(s * (3 + (k + 1) * 4.2), -2.4, 0), 0.04, M.acero, 6); }
  fundir(pu);
  o.vivos.puente = pu;
  // vapor tenue sobre el espesador
  g.add(nubePuntos(24, { origen: [190, 3.5, Z], spread: [18, 0, 18], rise: 3, wind: [0.4, 0, 0.2], size: 3.4, grow: 1.5, life: 7, alpha: 0.16, color: '#dfe9ef', run: () => 0.35 + 0.65 * E.run, seed: 8 }));
}

function filtroSecado(g, o, drv) {
  // prensa de filtro sobre la cinta 2
  const f = new THREE.Group(); f.position.set(205, 0, Z); g.add(f);
  for (const x of [-5.4, 5.4]) for (const s of [-1, 1]) { rb(f, 0.5, 4.7, 0.5, M.aceroOsc, x, 2.35, s * 1.8, 0.18, 2); }
  for (const x of [-5.4, 5.4]) { rb(f, 0.4, 0.4, 4.2, M.aceroOsc, x, 4.7, 0, 0.12, 1); }
  for (const s of [-1, 1]) { rb(f, 12.2, 0.45, 0.4, M.naranja, 0.3, 5.5, s * 1.25, 0.15, 2); rb(f, 12.2, 0.3, 0.3, M.aceroOsc, 0.3, 5.0, s * 1.55, 0.1, 1); }
  rb(f, 0.9, 3.1, 2.9, M.azulOsc, -5.1, 6.0, 0, 0.4, 2); rb(f, 0.9, 3.1, 2.9, M.azulOsc, 5.4, 6.0, 0, 0.4, 2);
  for (let i = 0; i < 16; i++) { const x = -4.4 + i * 0.56; rb(f, 0.3, 2.7, 2.3, i % 2 ? M.blanco : M.crema, x, 6.0, 0, 0.08, 1); rb(f, 0.06, 0.2, 2.4, M.negro, x + 0.1, 4.7, 0, 0.02, 1); }
  cyX(f, 0.42, 3.0, M.acero, 7.5, 6.0, 0, 16); cyX(f, 0.65, 1.4, M.aceroOsc, 6.4, 6.0, 0, 16); cyX(f, 0.12, 4.0, M.aceroOsc, 6.3, 7.8, 0, 8); rb(f, 1.6, 0.8, 1.2, M.azul, 9.3, 6.0, 0, 0.3, 2);
  tuboRecto(f, v3(-5.1, 7.8, 0), v3(-8.0, 7.8, 0), 0.4, M.cobre, 12); tuboRecto(f, v3(-8.0, 7.8, 0), v3(-8.0, 1.6, 2.0), 0.4, M.cobre, 12);
  { const L = []; for (let x = -5.6; x <= 6.0; x += 0.6) for (const sz of [-1, 1]) L.push([x, 5.5, sz * 1.46, 0, 0, sz]); pernos(f, L, 0.04, M.acero); }
  rb(f, 9.6, 0.1, 3.1, M.galv, 0.3, 4.1, 0, 0.03, 1); for (const sz of [-1, 1]) rb(f, 9.6, 0.22, 0.08, M.galv, 0.3, 4.22, sz * 1.55, 0.02, 1);
  bridaP(f, v3(-5.4, 7.8, 0), v3(1, 0, 0), 0.4, M.acero, M.aceroOsc, 10); bridaP(f, v3(-7.6, 7.8, 0), v3(1, 0, 0), 0.4, M.acero, M.aceroOsc, 10); valvula(f, v3(-6.5, 7.8, 0), v3(1, 0, 0), 0.3, M.aceroOsc, M.rojo); soporteTubo(f, -8.0, 5.6, 2.0, 0.4, 'x', M.aceroOsc, 0.2);
  manchaSuelo(f, 7, 0.4, 0.207, 0, 10, 3.6, 0.1); manchaSuelo(f, 6, 0.3, 0.206, 0.2, 14, 6.5, 0.3); manchaSuelo(f, 3, -8.3, 0.207, 2.5, 2.4, 2.0, 0.9); manchaSuelo(f, 0, 7.4, 0.208, 3.0, 2.0, 1.6, 0.4);
  for (const x of [-5.4, 5.4]) for (const s2 of [-1, 1]) manchaPared(f, 1, x, 2.4, s2 * 1.8 + (s2 > 0 ? 0.26 : -0.26), 0.36, 4.4, s2 > 0 ? 0 : Math.PI);
  extintor(f, -5.4, 0.8, -2.15, Math.PI); reflector(f, 5.4, 6.6, 2.4, 0, 0.22, 6.5, 1.6);
  fundir(f);
  // cinta 2 (del espesador al cobertizo): faja corta
  const c2 = faja(14, { cola: 0.5, cabeza: 0.5, apoyos: [1, 5, 9, 13], suelo: () => -3.4, capotas: [] });
  c2.position.set(198, 3.45, Z); c2.rotation.y = Math.PI / 2; g.add(c2);
  // secadora rotatoria con horno y chimenea
  const d = new THREE.Group(); d.position.set(204, 0, Z + 21); g.add(d);
  rb(d, 20, 0.5, 6, M.concretoCl, 0, 0.25, 0, 0.14, 2, 3);
  const tm = new THREE.MeshStandardMaterial({ color: '#8a929b', roughness: 0.5, metalness: 0.6 });
  const dr = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 13, 40), tm); dr.rotation.z = Math.PI / 2 + 0.03; dr.position.set(0, 3.7, 0); d.add(dr);
  for (const x of [-3.6, 3.6]) { add(d, new THREE.TorusGeometry(1.98, 0.22, 10, 40), M.aceroOsc, x, 3.7, 0, 0, Math.PI / 2, 0); rb(d, 1.1, 1.6, 1.1, M.concreto, x, 1.35, 1.5, 0.3, 2); rb(d, 1.1, 1.6, 1.1, M.concreto, x, 1.35, -1.5, 0.3, 2); cyX(d, 0.4, 0.8, M.acero, x, 2.3, 1.5, 14); cyX(d, 0.4, 0.8, M.acero, x, 2.3, -1.5, 14); }
  add(d, new THREE.TorusGeometry(2.15, 0.28, 8, 40), M.negro, 1.2, 3.7, 0, 0, Math.PI / 2, 0);
  rb(d, 3.8, 3.8, 3.8, M.naranjaOsc, -8.5, 2.4, 0, 0.7, 3); rb(d, 3.6, 0.3, 3.6, M.aceroOsc, -8.5, 4.4, 0, 0.1, 1);
  lathe(d, [[1.0, 0], [0.9, 12], [0.78, 13], [0.8, 14]], M.aceroOsc, -8.5, 4.5, 0, 24); add(d, new THREE.TorusGeometry(0.85, 0.08, 6, 20), M.rojo, -8.5, 14.0, 0, Math.PI / 2, 0, 0);
  const cl = lathe(d, [[1.6, 0], [1.6, 2.2], [0.5, 5.2], [0.3, 5.3]], M.galv, 9.0, 4.2, 0, 24); tuboRecto(d, v3(6.8, 3.7, 0), v3(9.0, 5.8, 0), 0.5, M.galv, 12);
  rb(d, 1.8, 1.5, 1.8, M.azul, 4.5, 0.9, 3.0, 0.3, 2); cyX(d, 0.55, 1.4, M.azulOsc, 4.5, 1.0, 4.2, 16);
  for (const x of [-3.6, 3.6]) for (const ds of [-0.2, 0.2]) pernosAnillo(d, v3(x + ds, 3.7, 0), v3(ds > 0 ? 1 : -1, 0, 0), 2.03, 26, 0.05, M.acero, ds > 0 ? 0 : 0.12);
  pernosAnillo(d, v3(1.2 + 0.28, 3.7, 0), v3(1, 0, 0), 2.1, 36, 0.05, M.acero);
  for (const [a2, xs] of [[Math.PI / 2, -1.0], [Math.PI / 2, 0.0], [Math.PI / 2, 1.0]]) { const w = new THREE.Mesh(new THREE.TorusGeometry(1.915, 0.03, 4, 56), M.negro); w.rotation.y = a2; w.position.set(xs * 2.2 - 0.6, 3.7, 0); d.add(w); }
  { for (const ang of [Math.PI / 2, Math.PI * 1.5, Math.PI]) { const qx = -8.5 + 7.4 * Math.cos(ang), qz = 7.4 * Math.sin(ang); tuboRecto(d, v3(-8.5 + 0.95 * Math.cos(ang), 13.0, 0.95 * Math.sin(ang)), v3(qx, 0.4, qz), 0.022, M.negro, 4); rb(d, 0.5, 0.3, 0.5, M.concreto, qx, 0.15, qz, 0.06, 1, 1.5); }
    const rr = (y) => 1.0 - 0.1 * (y - 4.5) / 12; for (let y = 5.0; y < 15.8; y += 0.38) rb(d, 0.04, 0.04, 0.46, M.aceroOsc, -8.5 + rr(y) + 0.1, y, 0, 0.01, 1);
    for (const zz of [-0.23, 0.23]) tuboRecto(d, v3(-8.5 + rr(4.8) + 0.1, 4.8, zz), v3(-8.5 + rr(15.9) + 0.1, 15.9, zz), 0.03, M.aceroOsc, 5); }
  for (const x of [-3.6, 3.6]) manchaPared(d, 1, x, 1.0, 1.56, 0.7, 1.6, 0);
  manchaSuelo(d, 3, 4.5, 0.512, 4.3, 3.5, 2.2, 0.3); manchaSuelo(d, 2, 0, 0.511, 0, 14, 5, 0.1); manchaSuelo(d, 0, 4.5, 0.513, 3.1, 1.8, 1.4, 1.3);
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 1.0), rotuloMat(rotulo(['SECADO'], 1024, 200, '#16243d', '#ffd9a0', { borde: '#e0651f', escala: 0.7 }), 0.2)); sg.position.set(0, 1.6, 3.05); d.add(sg);
  fundir(d);
  g.add(nubePuntos(36, { origen: [195.5, 18.7, Z + 21], spread: [1.4, 0, 1.4], rise: 9, wind: [1.6, 0, 0.8], size: 2.6, grow: 2.6, life: 6, alpha: 0.38, color: '#e4ecf1', run: () => 0.3 + 0.7 * E.run, seed: 9 }));
}

function cobertizo(g, o) {
  const co = new THREE.Group(); co.position.set(216.7, 0, Z); g.add(co);
  const tc = texConcreto();
  rb(co, 29, 0.3, 24, M.concretoCl, 0, 0.15, 0, 0.12, 2, 3);
  for (let x = -13.5; x <= 13.5; x += 4.5) rb(co, 0.08, 0.04, 23.6, M.negro, x, 0.32, 0, 0.01, 1);
  for (const [x, z, w, d] of [[-9, 9.2, 8, 0.3], [9, 9.2, 8, 0.3], [0, -9.8, 16, 0.3]]) rb(co, w, 0.03, d, M.amarillo, x, 0.32, z, 0.01, 1);
  // pórticos de acero con cercha curva
  for (const z of [-10, 0, 10]) for (const x of [-12, 12]) { rb(co, 0.75, 10.6, 0.75, M.aceroOsc, x, 5.6, z, 0.28, 2); rb(co, 1.3, 0.3, 1.3, M.aceroOsc, x, 0.4, z, 0.1, 1); }
  for (const x of [-12, 0, 12]) { rb(co, 0.7, 10.6, 0.7, M.aceroOsc, x, 5.6, -11, 0.26, 2); }
  // techo en bóveda con chapa ondulada
  const R = 60, th = 2 * Math.asin(13.5 / R); const rg = new THREE.CylinderGeometry(R, R, 23.4, 64, 1, true, Math.PI - th / 2, th); uvBoveda(rg, 23.4, R * th);
  const roof = new THREE.Mesh(rg, M.chapa); roof.rotation.x = Math.PI / 2; roof.position.y = 11.8 - R; co.add(roof);
  for (const s of [-1, 1]) { rb(co, 0.6, 0.8, 23.4, M.naranja, s * 13.5, 10.2, 0, 0.2, 2); }
  for (const x of [-12, -6, 0, 6, 12]) { rb(co, 0.3, 0.5, 23, M.aceroOsc, x, 10.9, 0, 0.1, 1); }
  // cerramientos: pared trasera y lateral este (chapa sobre zócalo de concreto), frente abierto
  const panel = (w, h) => { const gg = new THREE.PlaneGeometry(w, h); const u = gg.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w, u.getY(i) * h * 0.25); return gg; };
  const pw = new THREE.Mesh(panel(27.6, 1.9), M.chapa); pw.position.set(0, 1.2 + 0.95, -11.2); co.add(pw);
  const pe = new THREE.Mesh(panel(22.4, 1.9), M.chapa); pe.position.set(13.7, 1.2 + 0.95, 0); pe.rotation.y = -Math.PI / 2; co.add(pe);
  rb(co, 27.8, 1.2, 0.5, M.concreto, 0, 0.9, -11.2, 0.12, 1, 3); rb(co, 0.5, 1.2, 22.6, M.concreto, 13.7, 0.9, 0, 0.12, 1, 3);
  rb(co, 27.8, 0.3, 0.4, M.naranja, 0, 3.2, -11.15, 0.1, 1);
  rb(co, 0.5, 1.2, 8, M.concreto, -13.7, 0.9, -7.2, 0.12, 1, 3);
  // luminarias colgantes (naves altas)
  for (const [x, z] of [[-7, -5], [7, -5], [-7, 5], [7, 5], [0, 0], [0, 8]]) { cy(co, 0.04, 0.04, 2.2, M.aceroOsc, x, 9.8, z, 6); add(co, new THREE.ConeGeometry(0.7, 0.45, 20, 1, true), M.aceroOsc, x, 8.55, z, Math.PI, 0, 0).material = M.aceroOsc; cy(co, 0.34, 0.34, 0.06, lente, x, 8.34, z, 16); }
  // pila de concentrado brillante (la escala escena.js)
  const cm = matCobreMate();
  const conUV = (geo) => { const p = geo.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[2 * i] = (p.getX(i) + p.getY(i) * 0.4) / 9; uv[2 * i + 1] = (p.getZ(i) + p.getY(i) * 0.4) / 9; } geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.computeTangents && 0; return geo; };
  const pila = new THREE.Mesh(conUV(pilaGeo(8.6, 6.6, 91, { anillos: 10, sectores: 32 })), cm); pila.position.set(-1, 0.3, 0); co.add(pila); pila.userData.keep = true;
  const pila2 = new THREE.Mesh(conUV(pilaGeo(5.4, 4.2, 92, { anillos: 8, sectores: 26 })), cm); pila2.position.set(6, 0.3, 3.5); co.add(pila2);
  o.pila = pila; o.pilaCo = co;
  // big bags redondeados con asas
  for (let i = 0; i < 9; i++) {
    const bx = -10 + (i % 3) * 1.8, by = Math.floor(i / 6) * 1.9, bz = 7 + Math.floor((i % 6) / 3) * 1.8;
    const bag = new THREE.Group(); bag.position.set(bx, by + 0.3, bz); co.add(bag);
    rb(bag, 1.5, 1.7, 1.5, M.blanco, 0, 0.85, 0, 0.5, 3); rb(bag, 1.54, 0.1, 0.22, M.azulOsc, 0, 1.0, 0, 0.04, 1); rb(bag, 0.22, 0.1, 1.54, M.azulOsc, 0, 1.0, 0, 0.04, 1); rb(bag, 1.1, 0.12, 1.1, M.verde, 0, 1.7, 0, 0.1, 1);
    for (const [ax, az] of [[0.62, 0.62], [-0.62, -0.62]]) rb(bag, 0.1, 0.34, 0.1, M.azulOsc, ax, 1.9, az, 0.03, 1);
  }
  for (let i = 0; i < 3; i++) rb(co, 1.6, 0.14, 1.6, M.madera, -10 + i * 1.8, 0.18, 6.9, 0.04, 1);
  // cartel (misma posición)
  const cc = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.8), rotuloMat(rotulo(['CONCENTRADO', '25–28 % Cu · ILUSTRATIVO'], 2048, 640, '#16243d', '#ffd9a0', { borde: '#e0651f', escala: 0.85 }), 0.25)); cc.position.set(0, 13.2, 11.5); co.add(cc);
  for (const s of [-1, 1]) cy(co, 0.07, 0.07, 3, M.aceroOsc, s * 4.2, 12.0, 11.5, 6);
  for (const z of [-10, 0, 10]) for (const x of [-12, 12]) pernosAnillo(co, v3(x, 0.56, z), UY, 0.5, 4, 0.05, M.acero, Math.PI / 4);
  manchaSuelo(co, 7, -1, 0.307, 0, 21, 19, 0.2); manchaSuelo(co, 2, 0, 0.306, 4, 26, 18, 0.7); manchaSuelo(co, 0, 8, 0.308, 8.4, 2.4, 1.9, 0.5); manchaSuelo(co, 0, -6, 0.308, 10, 2.8, 2.2, 1.5);
  { const a0 = v3(-6, 0.3, 12), b0 = v3(-3, 0.3, 3); for (const s2 of [-1.1, 1.1]) huella(co, v3(a0.x + s2, 0.3, a0.z), v3(b0.x + s2, 0.3, b0.z), 0.75, 0.01); }
  for (const x of [-12, 12]) manchaPared(co, 4, x, 1.4, -11.38, 1.0, 2.0, Math.PI);
  manchaPared(co, 4, 0, 2.2, -11.44, 14, 1.6, 0); manchaPared(co, 1, -8, 1.6, -11.44, 1.4, 2.2, 0); manchaPared(co, 1, 6, 1.6, -11.44, 1.2, 2.2, 0);
  extintor(co, -11.6, 0.8, 0, Math.PI / 2); extintor(co, 12.38, 0.8, 0, -Math.PI / 2);
  for (const [x, z] of [[-7, -5], [7, -5], [-7, 5], [7, 5], [0, 0], [0, 8]]) { const c = charcoLuz(5.2); c.position.set(x, 0.36, z); co.add(c); }
  fundir(co);
  o.destellos = { centro: new V3(217, 3.4, Z), r: 7 };
}

function galpon(g, o) {
  const G = new THREE.Group(); G.position.set(150, 0, Z - 30); g.add(G);
  const W = 74, D = 18, H = 8;
  const panel = (w, h, m) => { const gg = new THREE.PlaneGeometry(w, h); const u = gg.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w, u.getY(i) * h * 0.25); return new THREE.Mesh(gg, m); };
  rb(G, W + 1, 0.9, D + 1, M.concretoCl, 0, 0.45, 0, 0.2, 2, 3);
  const s = panel(W, H - 1, M.chapaAz); s.position.set(0, 0.9 + (H - 1) / 2, D / 2); G.add(s);
  const sb = panel(W, H - 1, M.chapaAz); sb.position.set(0, 0.9 + (H - 1) / 2, -D / 2); sb.rotation.y = Math.PI; G.add(sb);
  for (const x of [-1, 1]) { const e = panel(D, H - 1, M.chapaAz); e.position.set(x * W / 2, 0.9 + (H - 1) / 2, 0); e.rotation.y = x * Math.PI / 2; G.add(e); }
  // techo en bóveda
  const R = 16, th = 2 * Math.asin((D / 2 + 0.6) / R); const sag = R * (1 - Math.cos(th / 2)); const rg = new THREE.CylinderGeometry(R, R, W + 1.2, 64, 1, true, Math.PI / 2 - th / 2, th); uvBoveda(rg, W + 1.2, R * th);
  const roof = new THREE.Mesh(rg, M.chapa); roof.rotation.z = Math.PI / 2; roof.position.y = H + 0.2 + sag - R; G.add(roof);
  rb(G, W + 1.4, 0.35, 0.5, M.aceroOsc, 0, H + 0.2, D / 2 + 0.55, 0.12, 1); rb(G, W + 1.4, 0.35, 0.5, M.aceroOsc, 0, H + 0.2, -D / 2 - 0.55, 0.12, 1);
  // pilastras, puerta enrollable, ventanas y rótulo
  for (let x = -W / 2; x <= W / 2; x += 6.17) { rb(G, 0.55, H - 0.5, 0.5, M.aceroOsc, x, H / 2 + 0.4, D / 2 + 0.25, 0.18, 2); }
  rb(G, 6.5, 6.0, 0.3, M.negro, -22, 3.9, D / 2 + 0.1, 0.1, 1); for (let k = 0; k < 10; k++) rb(G, 6.3, 0.07, 0.34, M.aceroOsc, -22, 1.2 + k * 0.58, D / 2 + 0.2, 0.02, 1);
  rb(G, 7.2, 0.4, 0.4, M.amarillo, -22, 7.0, D / 2 + 0.3, 0.1, 1);
  for (let i = 0; i < 8; i++) { const x = -10 + i * 6.2; rb(G, 4.6, 1.5, 0.2, M.aceroOsc, x, 6.0, D / 2 + 0.15, 0.06, 1); rb(G, 4.4, 1.3, 0.22, vidrioLuz, x, 6.0, D / 2 + 0.17, 0.05, 1); }
  rb(G, 1.8, 3.2, 0.3, M.azul, 28, 2.5, D / 2 + 0.15, 0.1, 1); cy(G, 0.34, 0.34, 0.3, lente, 28, 4.6, D / 2 + 0.6, 12);
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(34, 3.6), rotuloMat(rotulo(['ACUPEX · PLANTA DE PROCESO'], 3072, 326, '#16243d', '#ffffff', { borde: '#e0651f', escala: 1.0 }), 0.3)); sg.position.set(8, 6.6, D / 2 + 0.7); G.add(sg);
  for (const x of [-30, 0, 30]) { cy(G, 0.1, 0.1, 6.5, M.galv, x + 3, 4.1, D / 2 + 0.6, 8); }
  for (let i = 0; i < 6; i++) { const x = -31 + i * 12.4; manchaPared(G, 4, x, 1.65, D / 2 + 0.012, 12.2, 1.5, 0); manchaPared(G, 4, x, 1.65, -D / 2 - 0.012, 12.2, 1.5, Math.PI); if (i % 2 === 0) { manchaPared(G, 1, x + 3, 5.2, D / 2 + 0.013, 1.6, 4.4, 0); manchaPared(G, 1, x - 2, 5.2, -D / 2 - 0.013, 1.6, 4.4, Math.PI); } }
  manchaPared(G, 4, W / 2 + 0.012, 1.65, 0, 17, 1.5, Math.PI / 2); manchaPared(G, 4, -W / 2 - 0.012, 1.65, 0, 17, 1.5, -Math.PI / 2);
  extintor(G, -18.2, 0.9, D / 2 + 0.55, 0); extintor(G, -25.8, 0.9, D / 2 + 0.55, 0); reflector(G, -22, 7.6, D / 2 + 0.8, 0); reflector(G, 28, 5.6, D / 2 + 0.8, 0);
  { const L = []; for (let x = -W / 2 + 1; x <= W / 2 - 1; x += 1.0) L.push([x, H + 0.2, D / 2 + 0.81, 0, 0, 1]); pernos(G, L, 0.04, M.acero); }
  fundir(G);
  // cama de tuberías hacia el galpón
  tuboRecto(g, v3(124, 8.4, Z - 6.4), v3(124, 8.4, Z - 20), 0.2, M.verde, 8);
}

export function construirProceso(crearCargador) {
  const g = new THREE.Group(); const o = { g, vivos: {}, espumas: null, lamparas: [] };
  const drv = []; // funciones por cuadro (vibración, agua)
  chancadora(g, o, drv);
  // cinta 1: sube al molino
  const A = new V3(74, 3.2, Z), Bq = new V3(97, 12.2, Z); const len = A.distanceTo(Bq);
  const f = faja(len, { cola: 0.6, cabeza: 0.7, capotas: [[0.4, 4.6], [len - 4.4, len - 0.4]], apoyos: [], suelo: null });
  f.position.copy(A); f.rotation.order = 'YXZ'; f.rotation.y = Math.PI / 2; f.rotation.x = Math.asin(-(Bq.y - A.y) / len); g.add(f);
  // galería: pasarela y torres de apoyo
  const gal = new THREE.Group(); g.add(gal);
  for (let i = 1; i < 6; i++) { const x = A.x + (Bq.x - A.x) * i / 6, y = A.y + (Bq.y - A.y) * i / 6; const hh = y - 0.35; rb(gal, 0.45, hh, 0.45, M.aceroOsc, x, hh / 2, Z - 1.2, 0.16, 1); rb(gal, 0.45, hh, 0.45, M.aceroOsc, x, hh / 2, Z + 1.2, 0.16, 1); rb(gal, 0.3, 0.3, 2.9, M.aceroOsc, x, y - 0.5, Z, 0.1, 1); rb(gal, 1.6, 0.3, 1.6, M.concreto, x, 0.15, Z - 1.2, 0.08, 1, 1.5); rb(gal, 1.6, 0.3, 1.6, M.concreto, x, 0.15, Z + 1.2, 0.08, 1, 1.5); tuboRecto(gal, v3(x, 0.6, Z - 1.2), v3(x, y - 0.5, Z + 1.2), 0.07, M.aceroOsc, 6); }
  { const a = v3(A.x + 1, A.y + 0.9, Z + 1.4), b = v3(Bq.x - 1, Bq.y + 0.9, Z + 1.4); rb(gal, 22, 0.1, 0.9, M.estriada, (a.x + b.x) / 2, (a.y + b.y) / 2 - 0.05, Z + 1.45, 0.03, 1, 0.8).rotation.z = Math.atan2(b.y - a.y, b.x - a.x); baranda(gal, v3(a.x, a.y, Z + 1.9), v3(b.x, b.y, Z + 1.9), M.amarillo, 1.0); }
  fundir(gal);
  o.cinta1 = { A, B: Bq };
  molino(g, o); celdas(g, o); tuberias(g, o); espesador(g, o, drv); filtroSecado(g, o, drv); cobertizo(g, o); galpon(g, o);
  // cargador junto a la chancadora
  const cg = crearCargador(); cg.g.position.set(58, 0, Z + 9); cg.g.rotation.y = 1.3; g.add(cg.g); o.cargador = cg; cg.g.userData.keep = true;
  // cobertura de cancha de proceso (losa de concreto)
  rb(g, 150, 0.2, 22, M.concretoCl, 140, 0.1, Z + 4, 0.1, 1, 3); juntas(g, 140, Z + 4, 150, 22, 0.205, 6.25, 0.06);
  g.traverse((q) => { if (q.isGroup && q.userData.keep && !q.userData.fundido && q !== cg.g) { q.userData.fundido = true; fundir(q); } });
  // lámparas
  [[48, Z + 17], [118, Z + 17], [134, Z + 17], [176, Z + 16], [196, Z + 14], [230, Z + 12], [124, Z - 14], [168, Z - 14]].forEach(([x, z]) => farola(g, o, x, z, 12));
  fundir(g);
  // conductor: una vez por cuadro calcula el régimen (a partir del giro del volante) y mueve lo suave
  let ult = -1, vant = 0, tant = performance.now() / 1000;
  const conductor = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  conductor.frustumCulled = false; conductor.userData.keep = true; conductor.renderOrder = -20;
  conductor.onBeforeRender = (rd) => {
    const fr = rd.info.render.frame; if (fr === ult) return; ult = fr;
    const now = performance.now() / 1000, dt = Math.max(1e-3, now - tant); tant = now; const v = o.vivos.volante.rotation.x; const w = Math.abs(v - vant) / dt; vant = v;
    E.run += (Math.min(1, w / 3) - E.run) * Math.min(1, dt * 5); E.t = now; drv.forEach((f2) => f2(now, E.run));
  };
  g.add(conductor);
  g.traverse((q) => { if (q.isMesh) { q.castShadow = !q.isPoints && !esDecal(q) && (q.userData.keep || triCount(q) > 1800); q.userData.sinSombra = !q.castShadow; q.receiveShadow = true; } });
  return o;
}
