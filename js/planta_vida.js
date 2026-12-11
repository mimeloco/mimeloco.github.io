// Vida y detalle fino de la planta ACUPEX: obreros instanciados (casco, chaleco reflectivo), guardia, supervisor y camioneta,
// balizas, tablero con valores que cambian, válvulas, manómetros, bandejas, soldaduras y letreros.
// Todo procedural. API: construirVida() -> { g, actualizar(p, t, q) }. q = 'alto' | 'medio' | 'bajo' (o { nivel }).
import * as THREE from './vendor/three.module.min.js';
import { E, noche, ligar, M, S, tex, lienzo, rb, cy, cyX, cyZ, add, tuboRecto, v3, fundir, nubePuntos, vidrioLuz, lente } from './planta_base.js';

const Z = 705;
const V3 = THREE.Vector3;

// ---------- geometría de obrero (pies en y=0, 1.75 m) con colores por vértice ----------
function parte(geos) { // geos: [{geo, col, x,y,z}] -> una geometría con atributo color
  const pos = [], nor = [], col = [], idx = []; let n = 0; const c = new THREE.Color();
  for (const q of geos) {
    const g = q.geo.index ? q.geo : q.geo; c.set(q.col); g.translate(q.x || 0, q.y || 0, q.z || 0);
    const P = g.attributes.position, N = g.attributes.normal, I = g.index;
    for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(c.r, c.g, c.b); }
    for (let k = 0; k < I.count; k++) idx.push(n + I.getX(k)); n += P.count;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); return geo;
}
function fusion(lista) { const pos = [], nor = [], col = [], idx = []; let n = 0; for (const [g, ty] of lista) { g.translate(0, ty, 0); const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, I = g.index; for (let i = 0; i < P.count; i++) { pos.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); col.push(C.getX(i), C.getY(i), C.getZ(i)); } for (let k = 0; k < I.count; k++) idx.push(n + I.getX(k)); n += P.count; } const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); return geo; }
const Cil = (r1, r2, h, s = 8) => new THREE.CylinderGeometry(r1, r2, h, s, 1);
const Esf = (r, s = 8) => new THREE.SphereGeometry(r, s, Math.max(5, s - 2));

function geoPierna() { return parte([{ geo: Cil(0.1, 0.085, 0.8, 7), col: '#27364f', y: -0.4 }, { geo: Cil(0.092, 0.088, 0.05, 7), col: '#d8dde1', y: -0.55 }, { geo: Cil(0.093, 0.09, 0.05, 7), col: '#d8dde1', y: -0.3 }, { geo: Cil(0.105, 0.115, 0.17, 7), col: '#17130f', y: -0.86 }, { geo: new THREE.BoxGeometry(0.15, 0.08, 0.28), col: '#17130f', y: -0.93, z: 0.05 }]); }
function geoBrazo() { return parte([{ geo: Cil(0.07, 0.06, 0.5, 6), col: '#d9dde2', y: -0.25 }, { geo: Cil(0.06, 0.055, 0.22, 6), col: '#d9dde2', y: -0.6 }, { geo: Esf(0.075, 6), col: '#d8b84a', y: -0.76 }, { geo: Cil(0.058, 0.058, 0.04, 6), col: '#d8dde1', y: -0.45 }, { geo: Cil(0.065, 0.065, 0.06, 6), col: '#2b2f36', y: -0.72 }]); }
function geoTorso() {
  const t = parte([{ geo: Cil(0.2, 0.17, 0.62, 10), col: '#ff6a10', y: 0.0 }, { geo: Cil(0.202, 0.202, 0.06, 10), col: '#d8dde1', y: 0.1 }, { geo: Cil(0.176, 0.176, 0.06, 10), col: '#d8dde1', y: -0.14 }, { geo: Esf(0.075, 6), col: '#c58f6a', y: 0.36 }, { geo: new THREE.BoxGeometry(0.3, 0.38, 0.13), col: '#3a4538', y: 0.02, z: -0.2 }, { geo: new THREE.BoxGeometry(0.06, 0.62, 0.012), col: '#d8dde1', y: 0.0, z: 0.172, x: -0.1 }, { geo: new THREE.BoxGeometry(0.06, 0.62, 0.012), col: '#d8dde1', y: 0.0, z: 0.172, x: 0.1 }, { geo: new THREE.BoxGeometry(0.1, 0.1, 0.05), col: '#2b2f36', y: -0.2, z: 0.17, x: 0.17 }]);
  t.scale(1.15, 1, 0.8); return t;
}
function geoCabeza() { return parte([{ geo: Esf(0.115, 8), col: '#c58f6a', y: 0 }, { geo: new THREE.BoxGeometry(0.16, 0.05, 0.06), col: '#2a2420', y: 0.03, z: 0.1 }, { geo: new THREE.BoxGeometry(0.18, 0.035, 0.03), col: '#8fc4de', y: 0.0, z: 0.115 }, { geo: new THREE.BoxGeometry(0.12, 0.05, 0.03), col: '#c9ccd0', y: -0.07, z: 0.105 }]); }
function geoCasco() {
  const c = parte([{ geo: new THREE.SphereGeometry(0.135, 9, 6, 0, Math.PI * 2, 0, Math.PI / 2), col: '#ffd400', y: 0.03 }, { geo: Cil(0.15, 0.15, 0.02, 10), col: '#ffd400', y: 0.03 }, { geo: new THREE.BoxGeometry(0.22, 0.02, 0.1), col: '#ffd400', y: 0.04, z: 0.13 }, { geo: new THREE.BoxGeometry(0.05, 0.05, 0.05), col: '#f2f2e8', y: 0.12, z: 0.13 }, { geo: new THREE.BoxGeometry(0.03, 0.04, 0.22), col: '#e6bd00', y: 0.16, z: 0 }]);
  return c;
}
function geoPaleta() { return parte([{ geo: Cil(0.015, 0.015, 0.5, 5), col: '#2b2b2b', y: 0.2 }, { geo: Cil(0.13, 0.13, 0.02, 12).rotateX(Math.PI / 2), col: '#ffffff', y: 0.5 }]); }

const A_ARRIBA = 0.52 * Math.PI; // brazo horizontal con paleta

// guiones de los obreros: tipo 'camina' (ruta cerrada), 'inspecciona' (parado, mira y gira), 'senal' (paleta en ventana de p), 'guardia'
const OBREROS = [
  { tipo: 'camina', pts: [[52, 0.2, 650], [92, 0.2, 650], [92, 0.2, 665], [52, 0.2, 665]], v: 1.25, color: '#ffd400' },
  { tipo: 'camina', pts: [[78, 0.2, Z + 10], [124, 0.2, Z + 10], [176, 0.2, Z + 10], [124, 0.2, Z + 10]], v: 1.1, color: '#ffffff' },
  { tipo: 'camina', pts: [[-31, 0, 643.5], [-12, 0, 643.5]], v: 1.0, color: '#ff8a1c' },
  { tipo: 'inspecciona', pos: [118, 0.2, Z + 6.8], yaw: Math.PI, color: '#ffd400' },
  { tipo: 'inspecciona', pos: [141, 0.2, Z + 6.6], yaw: Math.PI, color: '#ffffff' },
  { tipo: 'inspecciona', pos: [88, 0.2, Z + 6.5], yaw: Math.PI, color: '#ff8a1c' },
  { tipo: 'inspecciona', pos: [64, 0.2, Z + 6.2], yaw: Math.PI * 0.8, color: '#ffffff' },
  { tipo: 'inspecciona', pos: [196, 0.2, Z + 8], yaw: Math.PI, color: '#ffd400' },
  { tipo: 'senal', pos: [37.9, 0.2, 649], yaw: -0.5, win: [0.598, 0.692], color: '#d6f52a' },
  { tipo: 'senal', pos: [-17.4, 0, 296.4], yaw: 0.35, win: [0.43, 0.52], color: '#ffd400' },
  { tipo: 'guardia', pos: [-5.3, 0, 605.4], yaw: Math.PI / 2, win: [0.57, 0.607, 0.65], color: '#ffffff' },
  { tipo: 'camina', pts: [[58, 0.2, Z + 13.5], [136, 0.2, Z + 13.5]], v: 1.15, color: '#ffd400' },
  { tipo: 'camina', pts: [[174, 0.2, Z + 17.5], [212, 0.2, Z + 17.5]], v: 1.0, color: '#ffffff' },
  { tipo: 'inspecciona', pos: [112.5, 0.2, Z + 8.2], yaw: Math.PI, color: '#ff8a1c' },
  { tipo: 'inspecciona', pos: [150, 0.2, Z + 8.0], yaw: Math.PI * 1.1, color: '#ffd400' },
  { tipo: 'camina', pts: [[150, 0.2, Z + 29], [212, 0.2, Z + 29]], v: 1.05, color: '#ff8a1c' },
  { tipo: 'inspecciona', pos: [186, 0.2, Z + 19], yaw: Math.PI, color: '#ffffff' },
  { tipo: 'camina', pts: [[200, 0.2, 692], [214, 0.2, 692]], v: 0.8, color: '#ffd400' },
  { tipo: 'inspecciona', pos: [7.9, 0, 612.8], yaw: -Math.PI / 2 + 0.3, color: '#17a34a', super: true },
];

export function construirVida() {
  const g = new THREE.Group(); const o = { g };
  const rango = (w) => (w.super ? 9 : { guardia: 0, senal: 1, camina: 2, inspecciona: 3 }[w.tipo]); OBREROS.sort((a, b) => rango(a) - rango(b));
  const N = OBREROS.length;
  const mkMat = (extra = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02, ...extra });
  const matCuerpo = mkMat(), matPal = mkMat({ roughness: 0.6 });
  // el chaleco refleja de noche con la luz de las farolas
  matCuerpo.emissive = new THREE.Color('#ff5a00'); ligar(matCuerpo, 'emissiveIntensity', () => 0.02 + 0.07 * noche());
  const IM = (geo, mat, n = N) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.castShadow = false; m.userData.sinSombra = true; m.receiveShadow = false; m.userData.keep = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); g.add(m); return m; };
  const pP = IM(geoPierna(), matCuerpo, N * 2), bB = IM(geoBrazo(), matCuerpo, N * 2), to = IM(fusion([[geoTorso(), 0], [geoCabeza(), 0.35], [geoCasco(), 0.35]]), matCuerpo), pa = IM(geoPaleta(), matPal);
  to.castShadow = true; to.userData.sinSombra = false; const cols = new THREE.Color();
  OBREROS.forEach((w, i) => { w.fase = i * 1.7; w.dist = 0; });

  const R = new THREE.Matrix4(), L = new THREE.Matrix4(), Mx = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), pv = new V3(), sc = new V3(1, 1, 1), Y = new V3(0, 1, 0);
  const poner = (im, i, base, ox, oy, oz, rx = 0, ry = 0, rz = 0, s = 1) => { eu.set(rx, ry, rz); q.setFromEuler(eu); pv.set(ox, oy, oz); sc.setScalar(s); L.compose(pv, q, sc); Mx.multiplyMatrices(base, L); im.setMatrixAt(i, Mx); };

  // longitudes de ruta
  OBREROS.forEach((w) => { if (w.tipo !== 'camina') return; w.seg = []; w.total = 0; for (let k = 0; k < w.pts.length; k++) { const a = w.pts[k], b = w.pts[(k + 1) % w.pts.length]; const d = Math.hypot(b[0] - a[0], b[2] - a[2]); w.seg.push(d); w.total += d; } });
  const cam = new V3(); let nivel = 'alto', pAct = null, tUlt = 0;
  const dibujar = (t, p) => {
    for (let i = 0; i < N; i++) {
      const w = OBREROS[i]; let x, y, z, yaw, pasos = 0, brazoL = 0, brazoR = 0, lean = 0, cabY = 0, paleta = 0, rojo = false;
      if (w.tipo === 'camina') {
        let d = (t * w.v + w.fase * 3) % w.total, k = 0; while (d > w.seg[k]) { d -= w.seg[k]; k++; } const a = w.pts[k], b = w.pts[(k + 1) % w.pts.length]; const u = d / w.seg[k];
        x = a[0] + (b[0] - a[0]) * u; y = a[1]; z = a[2] + (b[2] - a[2]) * u; yaw = Math.atan2(b[0] - a[0], b[2] - a[2]); pasos = t * w.v * 4.2 + w.fase;
        brazoL = Math.sin(pasos) * 0.6; brazoR = -brazoL;
      } else {
        x = w.pos[0]; y = w.pos[1]; z = w.pos[2]; yaw = w.yaw; const ph = t * 0.35 + w.fase;
        if (w.tipo === 'inspecciona') {
          const ciclo = Math.sin(ph * 0.7); yaw += Math.sin(ph) * 0.7; cabY = Math.sin(ph * 1.7) * 0.4; lean = Math.max(0, ciclo) * 0.18; brazoR = -0.9 * Math.max(0, Math.sin(ph * 0.7 + 1.2)) - 0.1; brazoL = 0.08 * Math.sin(ph * 2);
          if (w.super) { brazoL = -0.9; brazoR = -0.15; }
        } else {
          const win = w.win; let act;
          if (pAct === null) act = ((t * 0.08 + w.fase * 0.13) % 1) > 0.35 ? 1 : 0; else act = pAct >= win[0] && pAct <= win[win.length - 1] ? 1 : 0;
          if (w.tipo === 'guardia') { rojo = pAct === null ? (t % 14 < 7) : pAct < win[1]; }
          if (act) { paleta = 1; const sw = Math.sin(t * (w.tipo === 'guardia' && rojo ? 1.6 : 4.2)); brazoR = -A_ARRIBA + (rojo ? 0.05 : sw * 0.45); brazoL = (rojo ? -A_ARRIBA : sw * 0.5 - 0.3) * (w.tipo === 'guardia' ? 0 : 1); if (w.tipo === 'senal') { brazoL = -A_ARRIBA - sw * 0.35; } cabY = Math.sin(t * 1.2) * 0.25; } else { brazoR = -0.15; brazoL = 0.1; }
        }
      }
      const dx = x - cam.x, dz = z - cam.z, d2 = dx * dx + dz * dz; w.dist = d2;
      eu.set(lean, yaw, 0, 'YXZ'); q.setFromEuler(eu); pv.set(x, y, z); sc.set(1, 1, 1); R.compose(pv, q, sc.set(1.12, 1.12, 1.12));
      const sw2 = Math.sin(pasos) * 0.55, b2 = Math.abs(Math.cos(pasos)) * 0.025;
      poner(pP, 2 * i, R, -0.1, 0.9 + b2, 0, sw2); poner(pP, 2 * i + 1, R, 0.1, 0.9 + b2, 0, -sw2);
      poner(to, i, R, 0, 1.25 + b2, 0, 0, cabY * 0.5);
      poner(bB, 2 * i, R, -0.27, 1.5 + b2, 0, brazoL); poner(bB, 2 * i + 1, R, 0.27, 1.5 + b2, 0, brazoR);
      if (paleta) { // la paleta va en la mano derecha, disco hacia el camión
        eu.set(brazoR, 0, 0, 'YXZ'); q.setFromEuler(eu); pv.set(0.27, 1.5 + b2, 0); sc.set(1, 1, 1); L.compose(pv, q, sc); Mx.multiplyMatrices(R, L); L.makeTranslation(0, -0.72, 0.06); Mx.multiply(L); L.makeRotationX(-1.55); Mx.multiply(L); pa.setMatrixAt(i, Mx);
        pa.setColorAt(i, rojo ? new THREE.Color('#ff2218') : new THREE.Color('#22c55e'));
      } else { Mx.makeScale(0, 0, 0); pa.setMatrixAt(i, Mx); }
    }
    for (const m of [pP, bB, to, pa]) m.instanceMatrix.needsUpdate = true; if (pa.instanceColor) pa.instanceColor.needsUpdate = true;
  };
  pa.setColorAt(0, new THREE.Color('#22c55e'));

  // ---------- camioneta de supervisión ----------
  const pk = new THREE.Group(); pk.position.set(-14.5, 0, 647.5); pk.rotation.y = -0.45; g.add(pk);
  rb(pk, 1.95, 0.55, 5.0, M.blanco, 0, 0.78, 0, 0.18, 2); rb(pk, 1.9, 0.12, 5.05, M.aceroOsc, 0, 0.5, 0, 0.05, 1); rb(pk, 1.86, 0.78, 1.95, M.blanco, 0, 1.4, 0.55, 0.22, 2); rb(pk, 1.8, 0.62, 1.7, vidrioLuz, 0, 1.46, 0.55, 0.15, 1);
  rb(pk, 1.8, 0.05, 1.8, M.aceroOsc, 0, 1.82, 0.55, 0.02, 1); rb(pk, 1.9, 0.5, 0.06, M.blanco, 0, 1.0, -2.0, 0.04, 1); rb(pk, 0.1, 0.3, 1.9, M.negro, -0.95, 0.9, -1.0, 0.03, 1); rb(pk, 0.1, 0.3, 1.9, M.negro, 0.95, 0.9, -1.0, 0.03, 1);
  rb(pk, 1.6, 0.12, 0.14, M.aceroOsc, 0, 0.5, 2.55, 0.05, 1); rb(pk, 0.46, 0.2, 0.08, lente, -0.6, 0.85, 2.52, 0.04, 1); rb(pk, 0.46, 0.2, 0.08, lente, 0.6, 0.85, 2.52, 0.04, 1); rb(pk, 0.4, 0.14, 0.08, M.rojo, -0.7, 0.85, -2.52, 0.03, 1); rb(pk, 0.4, 0.14, 0.08, M.rojo, 0.7, 0.85, -2.52, 0.03, 1);
  rb(pk, 1.0, 0.16, 0.2, M.verde, 0, 1.0, 0.0, 0.05, 1);
  for (const sx of [-0.97, 0.97]) for (const sz of [1.6, -1.55]) { const w = cyX(pk, 0.4, 0.28, M.goma, sx, 0.4, sz, 14); cyX(pk, 0.2, 0.3, M.acero, sx, 0.4, sz, 8); w.rotation.z = Math.PI / 2; }
  const baliza = S('#ff9a1a', { roughness: 0.3, emissive: '#ff8a10', emissiveIntensity: 1 });
  rb(pk, 1.5, 0.1, 0.34, M.negro, 0, 1.9, 0.55, 0.04, 1); const b1 = rb(pk, 1.3, 0.18, 0.3, baliza, 0, 2.0, 0.55, 0.07, 1); b1.userData.keep = true;
  fundir(pk);
  

  // balizas rojas de emergencia: las pone escena.js (sprites); aquí solo la barra ámbar de la camioneta
  // ---------- tablero LED con valores que cambian ----------
  const tl = lienzo(512, 256), tx = tl.getContext('2d'), ttex = tex(tl);
  const tab = new THREE.Group(); tab.position.set(86, 0, Z + 7.6); g.add(tab);
  for (const sx of [-1.5, 1.5]) cy(tab, 0.09, 0.09, 2.8, M.aceroOsc, sx, 1.4, 0, 8);
  rb(tab, 3.5, 1.9, 0.18, M.negro, 0, 2.5, 0, 0.08, 1); const pl = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1.7), new THREE.MeshBasicMaterial({ map: ttex, toneMapped: false })); pl.position.set(0, 2.5, 0.1); tab.add(pl);
  fundir(tab); let tUltLed = -9;
  const pintarLed = (t) => {
    const r = E.run, w = 0.5 + 0.5 * r;
    tx.fillStyle = '#05080c'; tx.fillRect(0, 0, 512, 256); tx.fillStyle = '#e0651f'; tx.fillRect(0, 0, 512, 40); tx.fillStyle = '#05080c'; tx.font = 'bold 28px Arial'; tx.fillText('MOLINO MO-201 · EN LÍNEA', 14, 30);
    const fila = (yy, a, b, c) => { tx.fillStyle = '#7fe0ff'; tx.font = '22px Arial'; tx.fillText(a, 18, yy); tx.fillStyle = '#9dff8a'; tx.font = 'bold 40px Arial'; tx.fillText(b, 200, yy + 4); tx.fillStyle = '#ffd9a0'; tx.font = '22px Arial'; tx.fillText(c, 410, yy); };
    fila(88, 'ALIM.', (38 + 6 * Math.sin(t * 0.7) * w + 4 * r).toFixed(1), 'TPH'); fila(150, 'CORR.', (290 + 24 * Math.sin(t * 1.3) * w).toFixed(0), 'A'); fila(212, 'GIRO', (14.1 + 0.4 * Math.sin(t * 0.9) * w).toFixed(1), 'RPM');
    ttex.needsUpdate = true;
  };
  pintarLed(0);

  // ---------- detalle industrial: válvulas, manómetros, bandejas, soldaduras, letreros ----------
  const det = new THREE.Group(); g.add(det);
  // atlas de letreros: fila 1 pictogramas EPP, fila 2 rótulos de equipo
  const at = lienzo(1024, 512), ax = at.getContext('2d'); ax.fillStyle = '#111'; ax.fillRect(0, 0, 1024, 512);
  const plac = (cx2, cy2, w, h, fondo, borde, fn) => { ax.fillStyle = borde; ax.fillRect(cx2, cy2, w, h); ax.fillStyle = fondo; ax.fillRect(cx2 + 8, cy2 + 8, w - 16, h - 16); fn(cx2 + w / 2, cy2 + h / 2); };
  const texto = (s, x, y, sz, col) => { ax.fillStyle = col; ax.font = `bold ${sz}px Arial`; ax.textAlign = 'center'; ax.fillText(s, x, y); };
  plac(0, 0, 256, 256, '#1c5fb0', '#fff', (x, y) => { ax.fillStyle = '#fff'; ax.beginPath(); ax.arc(x, y - 20, 50, Math.PI, 0); ax.fill(); ax.fillRect(x - 62, y - 22, 124, 14); texto('USO DE EPP', x, y + 70, 30, '#fff'); texto('OBLIGATORIO', x, y + 104, 26, '#fff'); });
  plac(256, 0, 256, 256, '#ffd400', '#111', (x, y) => { ax.fillStyle = '#111'; ax.beginPath(); ax.moveTo(x, y - 80); ax.lineTo(x + 76, y + 40); ax.lineTo(x - 76, y + 40); ax.closePath(); ax.fill(); ax.fillStyle = '#ffd400'; ax.font = 'bold 80px Arial'; ax.textAlign = 'center'; ax.fillText('!', x, y + 28); texto('PELIGRO', x, y + 90, 36, '#111'); });
  plac(512, 0, 256, 256, '#d62818', '#fff', (x, y) => { ax.strokeStyle = '#fff'; ax.lineWidth = 12; ax.beginPath(); ax.arc(x, y - 20, 50, 0, 7); ax.moveTo(x - 36, y - 56); ax.lineTo(x + 36, y + 16); ax.stroke(); texto('PROHIBIDO', x, y + 78, 32, '#fff'); texto('EL PASO', x, y + 110, 30, '#fff'); });
  plac(768, 0, 256, 256, '#17a34a', '#fff', (x, y) => { ax.fillStyle = '#fff'; ax.beginPath(); ax.moveTo(x - 60, y - 16); ax.lineTo(x + 8, y - 16); ax.lineTo(x + 8, y - 52); ax.lineTo(x + 72, y + 4); ax.lineTo(x + 8, y + 60); ax.lineTo(x + 8, y + 22); ax.lineTo(x - 60, y + 22); ax.closePath(); ax.fill(); texto('SALIDA', x, y + 98, 34, '#fff'); });
  [['CH-101', '#e0651f'], ['MO-201', '#e0651f'], ['CF-301', '#1c5fb0'], ['CF-302', '#1c5fb0'], ['CF-303', '#1c5fb0'], ['CF-304', '#1c5fb0'], ['ES-401', '#17a34a'], ['TQ-501', '#7a2d9e']].forEach(([s, c], i) => { const cx2 = (i % 4) * 256, cy2 = 256 + Math.floor(i / 4) * 128; plac(cx2, cy2, 256, 128, '#f4f1ea', c, (x, y) => texto(s, x, y + 16, 54, '#16243d')); });
  const mAt = S('#ffffff', { roughness: 0.5, metalness: 0.05, map: tex(at) });
  const letrero = (i, fila, x, y, z, w, h, ry = 0) => { // i: columna del atlas, fila 0 pictogramas, 1 y 2 rótulos
    const geo = new THREE.PlaneGeometry(w, h); const u = geo.attributes.uv; const u0 = i * 0.25, v0 = fila === 0 ? 0.5 : (fila === 1 ? 0.25 : 0), vh = fila === 0 ? 0.5 : 0.25;
    for (let k = 0; k < u.count; k++) u.setXY(k, u0 + u.getX(k) * 0.25, v0 + u.getY(k) * vh);
    const m = new THREE.Mesh(geo, mAt); m.position.set(x, y, z); m.rotation.y = ry; det.add(m); return m;
  };
  letrero(0, 1, 68.6, 3.7, Z + 2.84, 1.5, 0.75); letrero(1, 0, 72.0, 3.4, Z + 2.84, 0.95, 0.95); letrero(1, 1, 98, 3.9, Z + 2.43, 1.5, 0.75); letrero(1, 0, 114, 3.5, Z + 2.43, 0.95, 0.95); letrero(0, 0, 102.4, 3.5, Z + 2.43, 0.95, 0.95);
  [128, 140, 152, 164].forEach((x, i) => letrero(i, 2, x, 3.1, Z + 3.73, 1.5, 0.75)); letrero(0, 2, 180, 3.0, Z + 3.0, 1.5, 0.75, 0); letrero(2, 2, 175.5, 2.6, Z + 3.75 - 2.6, 0.95, 0.5, 0);
  letrero(2, 0, -23, 1.7, 640.55, 0.8, 0.8); letrero(0, 0, -17.6, 1.7, 640.55, 0.8, 0.8); letrero(3, 0, -29, 1.7, 640.55, 0.8, 0.8);
  letrero(3, 0, 6.4 - 2.15, 1.9, 609.0, 0.8, 0.8, -Math.PI / 2); letrero(0, 0, 8.0, 1.6, 607.5 + 0.0, 0.7, 0.7, Math.PI);
  // segundo atlas: señales de seguridad en postes (velocidad, alto, alta tensión, extintor, punto de reunión, partes móviles, no fumar, evacuación)
  const a2 = lienzo(1024, 512), x2 = a2.getContext('2d'); x2.fillStyle = '#111'; x2.fillRect(0, 0, 1024, 512);
  const txt2 = (s2, x, y, sz, col) => { x2.fillStyle = col; x2.font = `bold ${sz}px Arial`; x2.textAlign = 'center'; x2.fillText(s2, x, y); };
  const pl2 = (i, fondo, borde, f) => { const cx2 = (i % 4) * 256, cy2 = Math.floor(i / 4) * 256; x2.fillStyle = borde; x2.fillRect(cx2, cy2, 256, 256); x2.fillStyle = fondo; x2.fillRect(cx2 + 8, cy2 + 8, 240, 240); f(cx2 + 128, cy2 + 128); };
  pl2(0, '#fff', '#d62818', (x, y) => { x2.strokeStyle = '#d62818'; x2.lineWidth = 16; x2.beginPath(); x2.arc(x, y - 18, 70, 0, 7); x2.stroke(); txt2('10', x, y + 2, 78, '#111'); txt2('km/h', x, y + 92, 34, '#111'); txt2('VELOCIDAD', x, y - 100, 24, '#111'); });
  pl2(1, '#d62818', '#fff', (x, y) => { txt2('ALTO', x, y + 28, 78, '#fff'); txt2('STOP', x, y + 84, 36, '#fff'); });
  pl2(2, '#ffd400', '#111', (x, y) => { x2.fillStyle = '#111'; x2.beginPath(); x2.moveTo(x, y - 84); x2.lineTo(x + 74, y + 40); x2.lineTo(x - 74, y + 40); x2.closePath(); x2.fill(); x2.fillStyle = '#ffd400'; x2.beginPath(); x2.moveTo(x + 6, y - 40); x2.lineTo(x - 22, y + 8); x2.lineTo(x - 2, y + 8); x2.lineTo(x - 10, y + 32); x2.lineTo(x + 22, y - 12); x2.lineTo(x + 2, y - 12); x2.closePath(); x2.fill(); txt2('ALTA TENSIÓN', x, y + 84, 28, '#111'); txt2('PELIGRO', x, y - 100, 28, '#111'); });
  pl2(3, '#d62818', '#fff', (x, y) => { x2.fillStyle = '#fff'; x2.fillRect(x - 24, y - 40, 48, 92); x2.beginPath(); x2.arc(x, y - 44, 24, 0, 7); x2.fill(); x2.fillRect(x + 20, y - 62, 44, 10); txt2('EXTINTOR', x, y + 96, 36, '#fff'); });
  pl2(4, '#17a34a', '#fff', (x, y) => { x2.fillStyle = '#fff'; for (const dx of [-44, 0, 44]) { x2.beginPath(); x2.arc(x + dx, y - 56, 13, 0, 7); x2.fill(); x2.fillRect(x + dx - 12, y - 38, 24, 56); } txt2('PUNTO DE', x, y + 62, 34, '#fff'); txt2('REUNIÓN', x, y + 98, 34, '#fff'); });
  pl2(5, '#ffd400', '#111', (x, y) => { x2.fillStyle = '#111'; x2.beginPath(); x2.moveTo(x, y - 84); x2.lineTo(x + 74, y + 40); x2.lineTo(x - 74, y + 40); x2.closePath(); x2.fill(); x2.strokeStyle = '#ffd400'; x2.lineWidth = 10; x2.beginPath(); x2.arc(x, y + 4, 22, 0, 7); x2.moveTo(x, y + 4); x2.lineTo(x + 26, y - 30); x2.stroke(); txt2('PARTES MÓVILES', x, y + 86, 25, '#111'); txt2('CUIDADO', x, y - 100, 28, '#111'); });
  pl2(6, '#fff', '#d62818', (x, y) => { x2.fillStyle = '#111'; x2.fillRect(x - 54, y - 6, 80, 14); x2.fillStyle = '#d6a028'; x2.fillRect(x + 26, y - 6, 24, 14); x2.strokeStyle = '#d62818'; x2.lineWidth = 12; x2.beginPath(); x2.arc(x, y + 2, 66, 0, 7); x2.moveTo(x - 46, y - 44); x2.lineTo(x + 46, y + 48); x2.stroke(); txt2('NO FUMAR', x, y + 104, 36, '#111'); });
  pl2(7, '#17a34a', '#fff', (x, y) => { x2.fillStyle = '#fff'; x2.beginPath(); x2.moveTo(x - 66, y - 10); x2.lineTo(x + 10, y - 10); x2.lineTo(x + 10, y - 48); x2.lineTo(x + 76, y + 6); x2.lineTo(x + 10, y + 60); x2.lineTo(x + 10, y + 22); x2.lineTo(x - 66, y + 22); x2.closePath(); x2.fill(); txt2('RUTA DE', x, y + 88, 30, '#fff'); txt2('EVACUACIÓN', x, y + 118, 30, '#fff'); });
  const mAt2 = S('#ffffff', { roughness: 0.45, metalness: 0.05, map: tex(a2) });
  const señal = (i, x, y, z, w, ry = 0, postH = 0) => { const geo = new THREE.PlaneGeometry(w, w), u = geo.attributes.uv, u0 = (i % 4) * 0.25, v0 = i < 4 ? 0.5 : 0; for (let k = 0; k < u.count; k++) u.setXY(k, u0 + u.getX(k) * 0.25, v0 + u.getY(k) * 0.5); const m = new THREE.Mesh(geo, mAt2); m.position.set(x, y, z); m.rotation.y = ry; det.add(m);
    rb(det, w + 0.05, w + 0.05, 0.03, M.aceroOsc, x - Math.sin(ry) * 0.02, y, z - Math.cos(ry) * 0.02, 0.01, 1); if (postH) { cy(det, 0.04, 0.04, postH, M.aceroOsc, x - Math.sin(ry) * 0.06, y - w / 2 - postH / 2 + 0.02, z - Math.cos(ry) * 0.06, 6); cy(det, 0.12, 0.12, 0.04, M.aceroOsc, x - Math.sin(ry) * 0.06, y - w / 2 - postH + 0.04, z - Math.cos(ry) * 0.06, 8); } return m; };
  señal(5, -17.5, 1.7, 298.0, 0.9, Math.PI / 2, 1.6); señal(0, -17.5, 1.7, 304.0, 0.9, Math.PI / 2, 1.6); señal(7, -30.4, 1.7, 304.5, 0.9, -Math.PI / 2, 1.6);
  señal(0, 7.6, 2.4, 583, 1.0, Math.PI, 2.0); señal(1, -6.4, 2.2, 599, 1.0, Math.PI, 1.8); señal(1, 6.4, 2.2, 599, 1.0, Math.PI, 1.8); señal(4, 13, 2.6, 622, 1.6, Math.PI, 2.2);
  señal(2, 79.6, 2.0, Z - 2.2, 0.9, Math.PI, 1.5); señal(5, 98.6, 2.2, Z + 2.5, 0.9, 0, 1.8); señal(6, 138.6, 1.6, Z - 8.1, 0.9, Math.PI, 0.9); señal(3, 117.4, 1.6, Z + 3.8, 0.7, 0, 1.2); señal(2, 160.2, 2.2, Z + 5.6, 0.9, 0, 1.8); señal(7, 214, 2.4, Z + 13.6, 1.1, 0, 2.0); señal(6, 204.5, 1.9, Z - 14.2, 0.9, Math.PI, 1.4);
  // válvulas con volante y manómetros a lo largo de la línea de reactivos
  const vv = (x, y, z, col) => { const b = rb(det, 0.5, 0.5, 0.5, M.aceroOsc, x, y, z, 0.15, 1); const st = cy(det, 0.035, 0.035, 0.5, M.acero, x, y + 0.45, z, 6); const vol = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 5, 14), col); vol.rotation.x = Math.PI / 2; vol.position.set(x, y + 0.7, z); det.add(vol); for (const a of [0, Math.PI / 2]) { const sp = cy(det, 0.012, 0.012, 0.44, col, x, y + 0.7, z, 4); sp.rotation.z = a; if (a) sp.rotation.x = 0; else sp.rotation.set(Math.PI / 2, 0, 0); } void b; void st; };
  [130, 142, 154, 166].forEach((x, i) => { vv(x, 6.7, Z - 6.4 + 0.0, i % 2 ? M.rojo : M.azul); });
  const dial = lienzo(128, 128), dx = dial.getContext('2d'); dx.fillStyle = '#f2f2ee'; dx.beginPath(); dx.arc(64, 64, 62, 0, 7); dx.fill(); dx.strokeStyle = '#111'; dx.lineWidth = 3; for (let k = 0; k <= 10; k++) { const a = Math.PI * (0.75 + 1.5 * k / 10); dx.beginPath(); dx.moveTo(64 + Math.cos(a) * 48, 64 + Math.sin(a) * 48); dx.lineTo(64 + Math.cos(a) * 58, 64 + Math.sin(a) * 58); dx.stroke(); } dx.strokeStyle = '#c0261a'; dx.lineWidth = 5; dx.beginPath(); dx.moveTo(64, 64); dx.lineTo(64 + Math.cos(Math.PI * 1.45) * 44, 64 + Math.sin(Math.PI * 1.45) * 44); dx.stroke();
  const mDial = S('#ffffff', { roughness: 0.3, metalness: 0.1, map: tex(dial) });
  const gauge = (x, y, z, ry = 0) => { const gp = new THREE.Group(); gp.position.set(x, y, z); gp.rotation.y = ry; det.add(gp); cy(gp, 0.02, 0.02, 0.3, M.acero, 0, -0.15, 0, 5); const cj = cyZ(gp, 0.17, 0.12, M.acero, 0, 0.06, 0, 16); cj.rotation.x = Math.PI / 2; const f = new THREE.Mesh(new THREE.CircleGeometry(0.15, 16), mDial); f.position.set(0, 0.06, 0.07); gp.add(f); };
  [136, 148, 160].forEach((x) => gauge(x, 7.15, Z - 6.4 + 0.55)); gauge(118.4, 3.95, Z + 1.5 + 0.9); gauge(171, 3.4, Z + 2.2); gauge(-23.5, 4.6, 299.2);
  // bandejas portacables con cables, apoyos y goteros
  const bandeja = (x0, x1, y, z) => {
    const L2 = x1 - x0, xm = (x0 + x1) / 2; rb(det, L2, 0.05, 0.6, M.galv, xm, y, z, 0.01, 1); for (const s of [-1, 1]) rb(det, L2, 0.18, 0.04, M.galv, xm, y + 0.09, z + s * 0.3, 0.01, 1);
    for (let k = 0; k < 4; k++) cyX(det, 0.035, L2, [M.negro, M.rojo, M.azul, M.negro][k], xm, y + 0.07 + (k > 1 ? 0.05 : 0), z - 0.18 + k * 0.12, 6);
    for (let x = x0 + 2; x < x1; x += 8) { rb(det, 0.12, y, 0.12, M.aceroOsc, x, y / 2, z, 0.03, 1); rb(det, 0.12, 0.08, 0.8, M.aceroOsc, x, y - 0.05, z, 0.02, 1); }
  };
  bandeja(76, 178, 8.4, Z - 8.4); bandeja(100, 134, 0.35, Z + 13); bandeja(-30, -18, 2.4, 640.4);
  // soldaduras visibles: cordones sobre los tanques de reactivos
  [132, 139, 146].forEach((x, k) => { for (const y of [0.9, 2.8, 4.8, 6.6]) { const w = new THREE.Mesh(new THREE.TorusGeometry(2.215, 0.028, 4, 36), M.negro); w.rotation.x = Math.PI / 2; w.position.set(x, y, Z - 12); det.add(w); } const man = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.04, 6, 16), M.aceroOsc); man.position.set(x, 1.6, Z - 12 + 2.22); det.add(man); cy(det, 0.3, 0.3, 0.05, M.aceroOsc, x, 1.6, Z - 12 + 2.22, 14).rotation.x = Math.PI / 2; void k; });
  // carretel de manguera y tambor de aceite junto al molino
  for (const [x, z] of [[96, Z + 5.2], [97.1, Z + 5.4], [96.5, Z + 6.4]]) { cy(det, 0.3, 0.3, 0.88, M.azulOsc, x, 0.64, z, 12); cy(det, 0.31, 0.31, 0.04, M.aceroOsc, x, 0.98, z, 12); }
  fundir(det);
  o.baliza = (t) => { baliza.emissiveIntensity = Math.sin(t * 5.2) > 0 ? 1.5 : 0.1; };

  // vapor suave sobre las celdas de flotación y el molino (una sola llamada, partículas GPU)
  g.add(nubePuntos(46, { origen: [146, 6.4, Z], spread: [46, 0.6, 7], rise: 4.2, wind: [1.2, 0, 0.6], size: 4.4, grow: 2.0, life: 7.5, alpha: 0.34, color: '#e4edf2', run: () => 0.45 + 0.55 * E.run, seed: 17 }));
  // ---------- control por cuadro ----------
  const tmp = new V3();
  o.actualizar = (p, t, q2) => {
    if (typeof q2 === 'object' && q2) q2 = q2.nivel; if (q2) nivel = q2; if (typeof p === 'number' && !isNaN(p)) pAct = p;
    const tt = (typeof t === 'number') ? t : performance.now() / 1000;
    const movil = !!(g.parent && g.parent.userData && g.parent.userData.calidad && g.parent.userData.calidad.movil);
    const n = nivel === 'alto' && !movil ? N : (nivel === 'medio' || movil ? Math.min(N, 13) : Math.min(N, 8));
    pP.count = bB.count = n * 2; for (const m of [to, pa]) m.count = n;
    o.baliza(tt);
    if (tt - tUltLed > 0.4 && cam.z > 560) { tUltLed = tt; pintarLed(tt); }
    dibujar(tt, pAct);
  };
  // respaldo por cuadro si nadie llama a actualizar (la hora sale del reloj; p queda en null: ciclos por tiempo)
  const cond = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  cond.frustumCulled = false; cond.userData.keep = true; cond.renderOrder = -19; let ult = -1, llamado = -1;
  const act0 = o.actualizar; o.actualizar = (p, t, q2) => { llamado = ult; act0(p, t, q2); };
  cond.onBeforeRender = (rd, sc2, camara) => {
    const fr = rd.info.render.frame; if (fr === ult) return; ult = fr; camara.getWorldPosition(cam);
    if (fr - llamado > 2) { const A = window.__acupex; act0(pAct, performance.now() / 1000, A && A.post && A.post.nivel); }
  };
  g.add(cond);
  o.camAt = (v) => cam.copy(v); void tmp; void Y; void Mx;
  return o;
}
