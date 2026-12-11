// Cámara y movimiento de la escena 3D de ACUPEX. Todo es función pura del progreso p suavizado (y del tiempo para la respiración).
// Sin red, sin eval. Contiene: muelle de scroll, rieles Catmull-Rom centrípetos, cámaras de persecución, colisión, ruta de vehículos.
import * as THREE from './vendor/three.module.min.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ss5 = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); }; // smootherstep (C2)
const eio5 = (t) => ss5(0, 1, t);
const smax = (a, b, k) => { const h = clamp(0.5 + 0.5 * (a - b) / k); return lerp(b, a, h) + k * h * (1 - h); }; // máximo suave
export const fovBase = (aspect) => lerp(66, 44, clamp((aspect - 0.5) / 1.1));

// ---------- muelle de scroll: críticamente amortiguado, exacto para cualquier dt ----------
// límite de velocidad de progreso por tramo (p/s), medido de la velocidad lineal y angular de la cámara por unidad de p (muestras cada 0.005)
const VLIM = [1.700,1.700,1.700,1.488,1.368,1.349,1.349,1.379,1.518,1.700,1.700,1.700,1.700,1.700,1.700,1.626,1.507,1.266,1.110,1.044,1.035,1.035,1.056,1.141,1.323,1.656,1.700,1.700,1.228,0.911,0.626,0.424,0.356,0.350,0.350,0.383,0.523,1.066,1.156,0.996,0.994,0.999,1.169,1.700,1.700,1.257,1.095,1.087,1.087,1.278,0.403,0.222,0.176,0.176,0.183,0.416,1.700,1.700,1.700,0.958,0.379,0.203,0.161,0.161,0.195,0.120,0.120,0.120,0.193,0.222,0.320,0.387,0.409,0.810,1.700,1.700,1.700,0.557,0.167,0.132,0.132,0.268,0.458,0.474,0.537,0.537,0.665,0.835,0.985,1.077,1.103,1.103,1.234,1.277,1.031,0.762,0.394,0.256,0.217,0.216,0.218,0.278,0.474,0.222,0.120,0.120,0.120,0.120,0.181,0.160,0.120,0.120,0.120,0.120,0.147,0.191,0.321,0.249,0.249,0.451,0.207,0.120,0.120,0.120,0.164,0.384,0.937,0.499,0.170,0.120,0.120,0.136,0.122,0.231,1.700,1.700,1.700,1.700,1.214,0.120,0.120,0.120,1.380,0.231,0.188,0.120,0.120,0.120,0.129,0.351,0.608,0.889,1.242,1.410,1.538,1.700,1.700,1.700,1.700,1.700,1.700,1.700,1.700,1.700,1.700,1.700,1.700,1.700,1.700,0.730,0.169,0.120,0.120,0.120,0.120,0.123,0.301,0.740,0.676,0.648,0.477,0.379,0.365,0.365,0.393,0.566,0.744,0.625,0.624,0.629,0.723,0.963,1.538,0.447,0.227,0.189,0.189,0.193,0.247,0.389,0.811];
function vlimEn(p) { const f = Math.min(Math.max(p, 0), 1) * (VLIM.length - 1), i = Math.min(VLIM.length - 2, Math.floor(f)); return VLIM[i] + (VLIM[i + 1] - VLIM[i]) * (f - i); }
// tope con frenado anticipado: desacelera suave (A p/s²) antes de entrar a un tramo rápido, sin recortes bruscos de velocidad
const HOLDS = []; // voladura y balanza: el scroll se frena un instante (~250 ms) para que el golpe se sienta
function holdFac(p) { let f = 1; for (const h of HOLDS) { const u = Math.min(1, Math.abs(p - h) / 0.016); f = Math.min(f, 0.45 + 0.55 * u * u * (3 - 2 * u)); } return f; }
function topeVel(x, dir) { let m = 1.7; for (let k = 0; k <= 24; k++) { const sd = k * 0.004, lim = Math.sqrt((vlimEn(x + dir * sd) * holdFac(x + dir * sd)) ** 2 + 2 * 4 * sd); if (lim < m) m = lim; } return m; }
export function crearScroll({ omega = 5.4, vmax = 1.7 } = {}) {
  let x = 0, v = 0, init = false;
  return {
    paso(objetivo, dt, snap, fijo) {
      dt = clamp(dt, 0.001, 0.1);
      if (fijo !== null && fijo !== undefined) { x = fijo; v = 0; init = true; return { p: clamp(x), snap: true, vel: 0 }; }
      if (snap || !init) { x = objetivo; v = 0; init = true; return { p: clamp(x), snap: true, vel: 0 }; }
      const d = x - objetivo, e = Math.exp(-omega * dt), tmp = (v + omega * d) * dt;
      x = objetivo + (d + tmp) * e; v = (v - omega * tmp) * e;
      const vc = Math.min(vmax, topeVel(x, Math.sign(v) || (objetivo > x ? 1 : -1))); if (Math.abs(v) > vc) v = Math.sign(v) * vc;
      if (Math.abs(x - objetivo) < 1e-6 && Math.abs(v) < 1e-5) { x = objetivo; v = 0; }
      return { p: clamp(x), snap: false, vel: v };
    },
  };
}

// ---------- rieles: Hermite con tangentes de Catmull-Rom centrípeto (posición y mirada por separado) ----------
// clave: [p, x, y, z, lx, ly, lz, lente]
function tangentes(P, T, dim) {
  const n = P.length, m = []; const tau = [0];
  for (let i = 1; i < n; i++) { let d = 0; for (let c = 0; c < dim; c++) d += (P[i][c] - P[i - 1][c]) ** 2; tau.push(tau[i - 1] + Math.max(Math.sqrt(Math.sqrt(d)), 1e-4)); }
  for (let i = 0; i < n; i++) {
    const v = new Array(dim).fill(0);
    if (i > 0 && i < n - 1) {
      const t0 = tau[i - 1], t1 = tau[i], t2 = tau[i + 1], rate = (t2 - t0) / ((T[i + 1] - T[i - 1]) || 1e-6);
      for (let c = 0; c < dim; c++) v[c] = ((P[i][c] - P[i - 1][c]) / (t1 - t0) - (P[i + 1][c] - P[i - 1][c]) / (t2 - t0) + (P[i + 1][c] - P[i][c]) / (t2 - t1)) * rate;
    }
    m.push(v); // extremos con tangente cero: el riel se detiene suave y el mantenimiento fuera de rango es C1
  }
  return m;
}
export class Riel {
  constructor(claves) {
    this.k = claves; const T = claves.map((c) => c[0]);
    this.T = T; this.P = claves.map((c) => [c[1], c[2], c[3]]); this.L = claves.map((c) => [c[4], c[5], c[6]]); this.F = claves.map((c) => [c[7] === undefined ? 1 : c[7]]);
    this.mP = tangentes(this.P, T, 3); this.mL = tangentes(this.L, T, 3);
    // lente: tangentes escalares tipo Fritsch (cero en cambios de signo) → sin rebasar
    this.mF = this.F.map((f, i, a) => { if (i === 0 || i === a.length - 1) return [0]; const s0 = (f[0] - a[i - 1][0]) / (T[i] - T[i - 1]), s1 = (a[i + 1][0] - f[0]) / (T[i + 1] - T[i]); return [s0 * s1 <= 0 ? 0 : 2 * s0 * s1 / (s0 + s1)]; });
    this.p0 = T[0]; this.p1 = T[T.length - 1];
  }
  ev(p, pos, look) {
    const T = this.T, n = T.length; p = clamp(p, this.p0, this.p1);
    let i = 0; while (i < n - 2 && p > T[i + 1]) i++;
    const a = T[i], b = T[i + 1], dp = b - a, t = clamp((p - a) / dp), t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    const H = (A, M, c) => h00 * A[i][c] + h10 * dp * M[i][c] + h01 * A[i + 1][c] + h11 * dp * M[i + 1][c];
    pos.set(H(this.P, this.mP, 0), H(this.P, this.mP, 1), H(this.P, this.mP, 2));
    look.set(H(this.L, this.mL, 0), H(this.L, this.mL, 1), H(this.L, this.mL, 2));
    return H(this.F, this.mF, 0);
  }
}

// ---------- ruta continua de vehículos (longitud de arco, extrapolada fuera de los extremos) ----------
export class Ruta {
  constructor(curvas, origen = 0) {
    this.seg = []; let acc = 0, off = 0;
    curvas.forEach((c, i) => { const L = c.getLength(); if (i === origen) off = acc; this.seg.push({ c, L, a: acc }); acc += L; });
    this.seg.forEach((s) => { s.a -= off; }); this.min = this.seg[0].a; this.max = this.seg[this.seg.length - 1].a + this.seg[this.seg.length - 1].L;
    this.largo = this.max - this.min;
  }
  muestra(s, out, tg) {
    const S = this.seg; let g;
    if (s <= this.min) { g = S[0]; g.c.getPointAt(0, out); g.c.getTangentAt(0, tg); out.addScaledVector(tg, s - this.min); return; }
    if (s >= this.max) { g = S[S.length - 1]; g.c.getPointAt(1, out); g.c.getTangentAt(1, tg); out.addScaledVector(tg, s - this.max); return; }
    g = S[0]; for (let i = 1; i < S.length && s >= S[i].a; i++) g = S[i];
    const u = clamp((s - g.a) / g.L); g.c.getPointAt(u, out); g.c.getTangentAt(u, tg);
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3();
const angCorto = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
// Coloca un vehículo en la distancia de arco s. Orientación analítica por distancia entre ejes (sin filtro): pura en s.
export function posar(v, ruta, s, dt, { atras = false, base = 3.4, balanceo = 0, odo = null, alza = 0.045, cresta = false } = {}) {
  const od = odo === null ? s : odo;
  const sg = atras ? -1 : 1;
  ruta.muestra(s, _c, _t); // posición exacta
  ruta.muestra(s + base, _a, _t); ruta.muestra(s - base, _b, _t);
  const baja = cresta ? Math.min(0, (_a.y + _b.y) / 2 - _c.y) : 0; // sobre un quiebre convexo apoyan los ejes, no el centro
  _a.sub(_b); if (atras) _a.negate();
  const h = Math.hypot(_a.x, _a.z) || 1e-6, yaw = Math.atan2(_a.x, _a.z), pit = -Math.atan2(_a.y, h);
  // curvatura: variación del rumbo en ±3 m
  ruta.muestra(s + 3 + base, _a, _t); ruta.muestra(s + 3 - base, _b, _t); const y1 = Math.atan2(_a.x - _b.x, _a.z - _b.z);
  ruta.muestra(s - 3 + base, _a, _t); ruta.muestra(s - 3 - base, _b, _t); const y0 = Math.atan2(_a.x - _b.x, _a.z - _b.z);
  const kap = angCorto(y0, y1) / 6 * sg;
  // velocidad (m/s) y odómetro: se exponen para las ruedas y la suspensión
  const prev = v._sPrev === undefined ? od : v._sPrev; v._sPrev = od;
  const vi = dt > 0 ? (od - prev) / dt : 0; v.velocidad = v.velocidad === undefined ? 0 : lerp(v.velocidad, clamp(vi, -40, 40), 1 - Math.exp(-dt * 8));
  if (Math.abs(vi) > 80) v.velocidad = 0; // salto de escena: sin sacudida
  const vel = Math.abs(v.velocidad), acel = v._vPrev === undefined || dt <= 0 ? 0 : clamp((v.velocidad - v._vPrev) / dt, -20, 20); v._vPrev = v.velocidad;
  const roll = clamp(kap * vel * vel * 0.012 * sg, -0.04, 0.04) + balanceo;
  const cab = clamp(-acel * 0.0009 * sg, -0.012, 0.012);
  v.odometro = od; v.g.userData.odometro = od; v.g.userData.velocidad = v.velocidad;
  const mov = Math.min(1, vel / 4);
  v.g.position.copy(_c); v.g.position.y += baja + alza + /* calzada por encima del eje de la ruta */ (0.022 * Math.sin(od * 2.1) + 0.01 * Math.sin(od * 5.3)) * mov * (v.suspension ? 0 : 1);
  v.g.rotation.order = 'YXZ';
  v.g.rotation.set(pit + cab + (v.suspension ? 0 : 0.0035 * Math.sin(od * 1.3) * mov), yaw, roll + (v.suspension ? 0 : 0.003 * Math.sin(od * 0.9 + 1) * mov));
  if (v.ruedas) for (const w of v.ruedas) w.g.rotation.x = od / w.r;
  if (v.suspension) for (const sp of v.suspension) { sp.g.position.y = 0.022 * Math.sin(od * 2.1) * mov + 0.01 * Math.sin(od * 5.3) * mov; sp.g.rotation.x = 0.0035 * Math.sin(od * 1.3) * mov + cab; sp.g.rotation.z = 0.003 * Math.sin(od * 0.9 + 1) * mov; }
  return { yaw, pit };
}

// ---------- director de cámara ----------
export function crearDirector({ camera, curvas, altura }) {
  const UP = new THREE.Vector3(0, 1, 0);
  const R = {
    CA: new Ruta([curvas.CA]), CAcola: new Ruta([curvas.CL, curvas.CA], 1), CB: new Ruta([curvas.CB]),
    CR: new Ruta([curvas.CR]), CA2: new Ruta([curvas.CA2]), CD: new Ruta([curvas.CD]),
  };
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const scroll = crearScroll();
  // rieles (misma escritura que antes; 8.º valor = lente: <1 plano de detalle, >1 plano de establecimiento)
  const rielA = new Riel([ // portada -> entra al socavon -> voladura DENTRO -> scoop carga el volquete
    [0.000, -4, 60, 172, 0, 50, 92, 1.0], [0.040, 8, 60, 158, 2, 52, 80, 1.0], [0.085, 24, 62, 140, 4, 56, 40, 1.0],
    [0.120, 18, 63.5, 48, 10, 62.5, -10, 0.95], [0.142, 11.2, 62.9, 16, 10, 62.4, -40, 0.85], [0.156, 10.4, 62.5, -3, 10, 62.4, -70, 0.8],
    [0.168, 10.3, 62.4, -52, 10, 62.4, -115, 0.78], [0.178, 10.3, 62.4, -100, 10, 62.5, -115.4, 0.76], [0.186, 10.3, 62.4, -107, 10, 62.5, -115.4, 0.76],
    [0.199, 10.3, 62.5, -80, 10, 62.4, -115, 0.8], [0.206, 10.4, 62.6, -42, 10, 62.3, -100, 0.85], [0.2105, 10.3, 62.8, -10, 10, 62.2, -40, 0.88],
    [0.213, 11, 63.3, 6, 10, 62.1, -20, 0.9], [0.218, 20, 65, 17, 10, 62, -8, 0.9], [0.235, 23, 64, 2, 10, 61.5, -8.5, 0.88], [0.250, 25, 66, 22, 8, 61.5, 4, 0.9],
    [0.262, 17, 69, -4, 1.2, 62, 12, 0.9], [0.272, -16, 66, 18, -2, 60.5, 8, 0.9]]);
  const rielT = new Riel([ // trasbordo
    [0.395, 20, 14, 292, -8, 3, 314, 1.0], [0.425, 26, 11, 336, -14, 4.5, 308, 0.95], [0.452, 4, 12.5, 338, -26, 5.0, 300, 0.86],
    [0.480, -12, 13, 340, -30, 4, 299, 0.86], [0.505, -52, 10, 330, -36, 3.2, 301, 0.92], [0.535, -54, 9, 316, -38, 3, 308, 0.96]]);
  const rielP = new Riel([ // llegada a la planta
    [0.585, 8, 9, 548, 0, 3, 610, 1.04], [0.612, 1, 7.5, 562, 1, 3.4, 606, 1.0], [0.638, 2, 7.6, 566, 2, 3.4, 610, 0.94],
    [0.655, -8, 9, 618, 10, 2, 640, 0.9], [0.678, 8, 9, 636, 36, 3, 660, 0.94], [0.700, 44, 13, 642, 36, 3, 664, 1.0]]);
  const rielQ = new Riel([ // proceso
    [0.685, 44, 13, 642, 36, 3, 664, 1.0], [0.715, 40, 15, 734, 74, 8, 705, 0.98], [0.740, 58, 16, 756, 76, 6, 705, 0.94],
    [0.765, 92, 15, 748, 104, 5.5, 705, 0.88], [0.795, 124, 14, 746, 130, 5, 705, 0.86], [0.825, 159, 14, 745, 157, 5.5, 705, 0.86], [0.862, 176, 15, 748, 184, 4, 705, 0.92]]);
  const rielR = new Riel([ // concentrado y salida
    [0.862, 188, 12, 676, 216, 4, 704, 0.94], [0.900, 203, 10, 672, 217, 4, 705, 0.9], [0.930, 236, 11, 664, 230, 3, 702, 0.88],
    [0.955, 226, 17, 658, 238, 3, 718, 0.94], [0.985, 262, 34, 648, 224, 3, 708, 0.98], [1.000, 284, 42, 642, 212, 4, 706, 0.98]]);

  // estado de persecución (distancia/altura amortiguadas)
  const chaseSt = { c1: { s: null, vs: 0, dist: 0, alto: 0 }, c2: { s: null, vs: 0, dist: 0, alto: 0 } };
  const bpos = V(), bmir = V(), tg = V(), pt = V(), pt2 = V(), cen = V(), cen2 = V();
  // Promedio ponderado de la ruta en una ventana de arco (±3δ): recorta las curvas cerradas igual que un operador de cámara,
  // sin filtro temporal → es función pura de la distancia s (idéntico al ir hacia atrás).
  const PESOS = [1, 2, 3, 4, 3, 2, 1];
  function suave(ruta, s, d, out) {
    out.set(0, 0, 0); for (let k = 0; k < 7; k++) { ruta.muestra(s + (k - 3) * d, pt2, tg); out.addScaledVector(pt2, PESOS[k] / 16); }
  }
  function persecucion(st, ruta, s, dt, dist0, alto0, lado0, adelante, p, out) {
    if (st.s === null || Math.abs(s - st.s) > 40) { st.s = s; st.vs = 0; st.dist = dist0; st.alto = alto0; }
    const vi = dt > 0 ? (s - st.s) / dt : 0; st.s = s; st.vs = lerp(st.vs, clamp(vi, -600, 600), 1 - Math.exp(-dt * 6));
    const vn = clamp(Math.abs(st.vs) / 160);
    const dObj = dist0 + Math.sign(dist0 || 1) * 4.5 * vn, aObj = alto0 + 1.6 * vn;
    const k = 1 - Math.exp(-dt * 3.2); st.dist += (dObj - st.dist) * k; st.alto += (aObj - st.alto) * k;
    // rumbo = cuerda de la ruta ±26 m (suave y pura); posición = promedio de arco
    ruta.muestra(s + 90, pt, tg); ruta.muestra(s - 90, pt2, tg); let hx = pt.x - pt2.x, hz = pt.z - pt2.z; const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
    const par = Math.sin(p * 14) * 0.5 + Math.sin(p * 31 + 1) * 0.25; // deriva lenta lateral (parallax)
    const lado = lado0 * (1 + 0.25 * par);
    suave(ruta, s, 9, cen);
    out.pos.set(cen.x - hx * st.dist + hz * lado, cen.y + st.alto + 0.6 * par, cen.z - hz * st.dist - hx * lado);
    suave(ruta, s + adelante, 6, cen2); out.mir.copy(cen2); out.mir.y += 2.2;
    out.lente = 1 - 0.07 * vn;
  }

  // modos y ventanas de transición (disjuntas, en orden): cada modo pesa entrada·(1-salida)
  const win = [[0.268, 0.318], [0.365, 0.455], [0.485, 0.560], [0.566, 0.632], [0.665, 0.729], [0.820, 0.905]];
  const M = ['A', 'C1', 'T', 'C2', 'P', 'Q', 'R'].map(() => ({ pos: V(), mir: V(), q: new THREE.Quaternion(), w: 0, lente: 1 }));
  const mtx = new THREE.Matrix4(), qA = new THREE.Quaternion(), qAcc = new THREE.Quaternion();
  const cpos = V(), cmir = V(), latP = V(), latM = V(), qL = new THREE.Quaternion();
  const LAT = [
    { ruta: R.CA, s: (e) => Math.min(e.s0, R.CA.largo), win: [0.308, 0.346, 0.384, 0.422], d: 13, L: 12, lado: 1, alt: 2.5, mira: 2.1, hs: 70, dolly: [13, 5] },
    { ruta: R.CB, s: (e) => e.sB, win: [0.530, 0.568, 0.584, 0.608], d: 17, L: 19, lado: -1, alt: 2.2, mira: 1.9 },
  ];

  // colisión
  const cajas = [], postes = []; let off = V(), offS = V();
  function registrarObstaculos(...grupos) {
    cajas.length = 0; postes.length = 0; const bx = new THREE.Box3(), sz = new THREE.Vector3();
    for (const g of grupos) { if (!g) continue; g.updateMatrixWorld(true); g.traverse((o) => {
      if (o.isInstancedMesh && o.geometry && o.count > 0 && o.count <= 400 && o.visible) { // postes y similares instanciados: una caja por instancia
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); const gb = o.geometry.boundingBox, im = new THREE.Matrix4(), ib = new THREE.Box3(), isz = new THREE.Vector3(); o.updateWorldMatrix(true, false);
        for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, im); im.premultiply(o.matrixWorld); ib.copy(gb).applyMatrix4(im); ib.getSize(isz); if (isz.y > 3 && Math.max(isz.x, isz.z) < 6) { cajas.push([ib.min.x, ib.min.y, ib.min.z, ib.max.x, ib.max.y, ib.max.z]); postes.push(cajas.length - 1); } }
        return;
      }
      if (!(o.isMesh || o.isInstancedMesh) || o.isSprite || (o.material && (o.material.transparent || o.material.depthWrite === false)) || (o.userData && o.userData.camPasa)) return;
      bx.setFromObject(o); if (bx.isEmpty()) return; bx.getSize(sz); const m = Math.max(sz.x, sz.y, sz.z);
      if (m < 1.6 || m > 46 || sz.y < 0.8) return; // pequeños no estorban; gigantes (cascos fusionados) darían falsos choques
      cajas.push([bx.min.x, bx.min.y, bx.min.z, bx.max.x, bx.max.y, bx.max.z]); if (sz.y > 3 && Math.max(sz.x, sz.z) < 2.2) postes.push(cajas.length - 1);
    }); }
    return cajas.length;
  }
  // postes y cables: en los planos del camión ningún poste debe cruzar el centro del cuadro ni tapar el rótulo (desplaza la cámara de lado, mirando al mismo objetivo)
  const _qCh = new THREE.Quaternion(), _qD = new THREE.Quaternion(), _shT = V(), _eR = V(), _eA = V(), _eQ1 = new THREE.Quaternion(), _eQ2 = new THREE.Quaternion(), _eQi = new THREE.Quaternion(), _eN = V(); let evS = 0; const bxD = new THREE.Box3(), szD = V();
  function evitarPostes(pos, T, vf, asp, wS, dt) {
    let tgt = 0;
    if (wS > 0.02 && extra.length) {
      const ax = T.x - pos.x, az = T.z - pos.z, dt0 = Math.hypot(ax, az) || 1, yawT = Math.atan2(ax, az), th = Math.tan(vf * 0.00872665) * asp;
      const cand = [];
      for (let i = 0; i < extra.length; i++) { const e = extra[i]; if (e.obj) { bxD.setFromObject(e.obj); bxD.getSize(szD); if (szD.y < 2) continue; e.x = (bxD.min.x + bxD.max.x) / 2; e.z = (bxD.min.z + bxD.max.z) / 2; e.top = bxD.max.y; e.r = Math.max(szD.x, szD.z) / 2 + 0.25; } const dx = e.x - pos.x, dz = e.z - pos.z, d = Math.hypot(dx, dz); if (d < 1 || d > 70) continue; if (e.top < pos.y + 2) continue; cand.push([dx, dz, d, e.r]); }
      // desplazamiento s a lo largo del eje derecho de la cámara; la mira queda fija en el objetivo
      const rx = Math.cos(yawT), rz = -Math.sin(yawT); // derecha horizontal (cámara mira +yawT)
      const libre = (s) => {
        const cx = pos.x + rx * s, cz = pos.z + rz * s, tx = T.x - cx, tz = T.z - cz, dT = Math.hypot(tx, tz) || 1, yT = Math.atan2(tx, tz);
        for (let i = 0; i < cand.length; i++) { const c = cand[i], dx = c[0] - rx * s, dz = c[1] - rz * s, d = Math.hypot(dx, dz); if (d < 0.6) return false; let de = Math.atan2(dx, dz) - yT; de = Math.atan2(Math.sin(de), Math.cos(de)); if (Math.abs(de) > 1.2) continue;
          const nx = Math.tan(de) / th, w = c[3] / (d * th), zona = d < 6 ? 1.4 : (d < dT - 1 ? 0.62 : 0.32); if (Math.abs(nx) - w < zona) return false; }
        return true;
      };
      dbg.ev2 = [cand.length, pos.x, pos.z, T.x, T.z, vf, asp, cand.map((c) => c.map((v) => +v.toFixed(1)).join(',')).join(' ')];
      if (!libre(0)) { for (let k = 1; k <= 36; k++) { const s = k * 0.5; if (libre(s)) { tgt = s; break; } if (libre(-s)) { tgt = -s; break; } } }
      else tgt = 0;
    }
    evS = lerp(evS, tgt, 1 - Math.exp(-dt * 3.5)); dbg.ev = [wS, tgt, evS];
    if (Math.abs(evS) < 1e-3 || wS < 1e-3) return;
    const sw = evS * Math.min(1, wS * 1.5);
    _eN.copy(pos); const ax2 = T.x - pos.x, az2 = T.z - pos.z, yT2 = Math.atan2(ax2, az2);
    mtx.lookAt(pos, T, UP); _eQ1.setFromRotationMatrix(mtx);
    pos.x += Math.cos(yT2) * sw; pos.z += -Math.sin(yT2) * sw;
    mtx.lookAt(pos, T, UP); _eQ2.setFromRotationMatrix(mtx);
    _eQi.copy(_eQ1).invert(); _eQ2.multiply(_eQi); _eQ1.identity().slerp(_eQ2, Math.min(1, wS * 1.5)); qAcc.premultiply(_eQ1);
  }
  // postes de mundo (x, z, altura): farolas de la planta/proceso y postes eléctricos del camino; r = radio útil
  const extra = [];
  function registrarPostes(lista) { for (const q of lista) if (q.isObject3D) extra.push({ obj: q, x: 0, z: 0, top: 0, r: 0.5 }); else extra.push({ x: q[0], z: q[1], top: q[2], r: q[3] || 0.35 }); return extra.length; }
  try { const CBc = curvas.CB; if (CBc && CBc.getPointAt) { const us = []; for (let s0 = 0.18; s0 < 0.7; s0 += 0.04) us.push(s0); registrarPostes(us.map((u) => { const pp = CBc.getPointAt(u), tg = CBc.getTangentAt(u); return [pp.x + tg.z * 10, pp.z - tg.x * 10, 10 + (altura ? altura(pp.x + tg.z * 10, pp.z - tg.x * 10) : 0), 1.8]; })); } } catch (e) { /* sin postes del camino */ }
  const MARG = 0.9;
  function colisionar(pos, dt) {
    let ox = 0, oy = 0, oz = 0;
    // en la galería y su boca el riel está trazado a mano: los marcos de madera empujaban la cámara dentro de la roca (p≈0.21)
    const galeria = pos.x > 5.2 && pos.x < 14.8 && pos.z < 8 && pos.z > -125 && pos.y < 66;
    for (let i = 0; i < cajas.length && !galeria; i++) {
      const b = cajas[i];
      if (pos.x < b[0] - MARG || pos.x > b[3] + MARG || pos.y < b[1] - MARG || pos.y > b[4] + MARG || pos.z < b[2] - MARG || pos.z > b[5] + MARG) continue;
      const dx0 = pos.x - (b[0] - MARG), dx1 = (b[3] + MARG) - pos.x, dy0 = pos.y - (b[1] - MARG), dy1 = (b[4] + MARG) - pos.y, dz0 = pos.z - (b[2] - MARG), dz1 = (b[5] + MARG) - pos.z;
      const mx = Math.min(dx0, dx1), my = Math.min(dy0, dy1), mz = Math.min(dz0, dz1);
      if (my <= mx && my <= mz) oy += dy1 < dy0 ? dy1 : -dy0; else if (mx <= mz) ox += dx1 < dx0 ? dx1 : -dx0; else oz += dz1 < dz0 ? dz1 : -dz0;
    }
    off.set(clamp(ox, -6, 6), clamp(oy, -6, 6), clamp(oz, -6, 6));
    offS.lerp(off, 1 - Math.exp(-dt * 10)); pos.add(offS);
    // terreno: altura mínima con máximo suave (continuo)
    const h = altura ? altura(pos.x, pos.z) + 1.5 : -1e9; pos.y = smax(pos.y, h, 0.9);
  }

  // estado
  const QUIETO = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; const _dq = new THREE.Quaternion(), _de = new THREE.Euler(); let fxS = 0, sInit = false; const pS = V(), vS = V(), qS = new THREE.Quaternion(); let camInit = false, camInit2 = false, vCam = 0, fovS = 1, prevP = V(), bank = 0, prevYaw = 0, tPrevCam = 0;
  const out = { pos: V(), mir: V(), lente: 1 };
  const dbg = { vel: 0, acel: 0, fps: 0, postes: extra };
  const eu = new THREE.Euler(), qh = new THREE.Quaternion(), qb = new THREE.Quaternion();

  function camara(p, dt, t, est, bl, fx) {
    dt = clamp(dt, 0.001, 0.1);
    // pesos
    const w = []; for (let i = 0; i < 7; i++) { const e = i === 0 ? 1 : ss5(win[i - 1][0], win[i - 1][1], p), s = i === 6 ? 0 : ss5(win[i][0], win[i][1], p); w.push(e * (1 - s)); }
    // modos
    if (w[0] > 1e-4) { M[0].lente = rielA.ev(p, M[0].pos, M[0].mir); }
    if (w[1] > 1e-4) { persecucion(chaseSt.c1, R.CA, Math.min(est.s0, R.CA.largo), dt, -23, 10, 9, -5, p, out); M[1].pos.copy(out.pos); M[1].mir.copy(out.mir); M[1].lente = out.lente * 0.92; }
    if (w[2] > 1e-4) { M[2].lente = rielT.ev(p, M[2].pos, M[2].mir); }
    if (w[3] > 1e-4) { persecucion(chaseSt.c2, R.CB, est.sB, dt, 24, 8, 3 * Math.sin(p * 21), 16, p, out); M[3].pos.copy(out.pos); M[3].mir.copy(out.mir); M[3].lente = out.lente; }
    if (w[4] > 1e-4) { M[4].lente = rielP.ev(p, M[4].pos, M[4].mir); }
    if (w[5] > 1e-4) { M[5].lente = rielQ.ev(p, M[5].pos, M[5].mir); }
    if (w[6] > 1e-4) { M[6].lente = rielR.ev(p, M[6].pos, M[6].mir); }
    // vertical (móvil): más lejos del sujeto para encuadrar completo
    const asp = clamp((0.62 - (camera.aspect || 1.6)) / 0.2);
    if (asp > 0) for (let i = 0; i < 7; i++) if (w[i] > 1e-4) { const m = M[i]; m.pos.x = m.mir.x + (m.pos.x - m.mir.x) * (1 + 0.5 * asp); m.pos.y = m.mir.y + (m.pos.y - m.mir.y) * (1 + 0.4 * asp); m.pos.z = m.mir.z + (m.pos.z - m.mir.z) * (1 + 0.5 * asp); m.lente *= 1 + 0.06 * asp; }
    // mezcla: posición lineal, orientación por slerp acumulado, lente lineal
    cpos.set(0, 0, 0); cmir.set(0, 0, 0); let W = 0, lente = 0, primero = true;
    for (let i = 0; i < 7; i++) {
      if (w[i] <= 1e-4) continue; const m = M[i];
      mtx.lookAt(m.pos, m.mir, UP); qA.setFromRotationMatrix(mtx);
      cpos.addScaledVector(m.pos, w[i]); cmir.addScaledVector(m.mir, w[i]); lente += m.lente * w[i];
      if (primero) { qAcc.copy(qA); primero = false; } else qAcc.slerp(qA, w[i] / (W + w[i]));
      W += w[i];
    }
    if (W > 0) { cpos.multiplyScalar(1 / W); cmir.multiplyScalar(1 / W); lente /= W; }
    mtx.lookAt(cpos, cmir, UP); _qCh.setFromRotationMatrix(mtx); _qD.copy(_qCh).invert(); _qD.premultiply(qAcc); let ovr = false; // _qD: resto de orientación del encadenado respecto a mirar al objetivo
    // planos laterales de seguimiento (tracking de perfil): el costado de la tolva con el rótulo ACUPEX llena el cuadro
    const asp2 = camera.aspect || 1.6, baseF = fovBase(asp2); let shotW = 0, shotVf = 40; const shotT = _shT;
    for (let j = 0; j < LAT.length; j++) {
      const sh = LAT[j], wl = ss5(sh.win[0], sh.win[1], p) * (1 - ss5(sh.win[2], sh.win[3], p)); if (wl <= 1e-4 || dbg.noLat) continue;
      const ss = sh.s(est), ru = sh.ruta;
      ru.muestra(ss + (sh.hs || 14), pt, tg); ru.muestra(ss - (sh.hs || 14), pt2, tg); let hx = pt.x - pt2.x, hz = pt.z - pt2.z; const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
      suave(ru, ss, 4, cen);
      // lente 35-50 mm (≈38° vertical) en horizontal; en vertical más abierta y más lejos para que quepa el rótulo completo
      const kv = clamp((1.3 - asp2) / 0.8), vf = lerp(38, 64, kv), frac = lerp(1.45, 0.95, kv);
      const dd = Math.max(sh.d, frac * sh.L / (2 * Math.tan(vf * 0.00872665) * asp2));
      const ad = sh.dolly ? lerp(sh.dolly[0], sh.dolly[1], ss5(sh.win[0], sh.win[3], p)) : -2; // adelanto sobre el rumbo: >0 = tres cuartos delantero
      latP.set(cen.x + hz * sh.lado * dd + hx * ad, cen.y + sh.alt, cen.z - hx * sh.lado * dd + hz * ad);
      const dsp = 2.5 * (1 - 0.85 * kv); latM.set(cen.x - hx * dsp, cen.y + sh.mira, cen.z - hz * dsp);
      mtx.lookAt(latP, latM, UP); qL.setFromRotationMatrix(mtx);
      cpos.lerp(latP, wl); cmir.lerp(latM, wl); ovr = true; lente = lerp(lente, vf / baseF, wl);
      if (wl > shotW) { shotW = wl; shotT.copy(latM); shotVf = vf; }
    }
    // plano cinematográfico de la maniobra (trasero-lateral, bajo): retroceso, tolva que se eleva y mineral que cae, con el rótulo en cuadro
    { const wm = ss5(0.614, 0.662, p) * (1 - ss5(0.688, 0.732, p));
      if (wm > 1e-4 && est.bigG && est.stage) {
        // cámara anclada en el escenario (rumbo final de la reversa, no gira con el camión) y sigue un poco al camión: sin latigazos en el giro
        const g = est.bigG, S = est.stage, nx = Math.sin(S.yaw), nz = Math.cos(S.yaw), kv = clamp((1.3 - asp2) / 0.8), vf = lerp(46, 72, kv), fol = lerp(0.4, 0.55, kv);
        const dl = lerp(19, 30, kv), ad = lerp(4, 0, kv), ay = lerp(2.0, 1.8, kv), back = lerp(5.5, 5.0, kv), my = lerp(3.9, 2.2, kv); // vertical: más bajo, lente más abierta, mira al centro de la acción (bolsa tolva + pila)
        const ax = S.x + (g.position.x - S.x) * fol, az = S.z + (g.position.z - S.z) * fol;
        latP.set(ax + nx * ad + nz * -dl, ay, az + nz * ad - nx * -dl);
        latM.set(g.position.x - nx * back, g.position.y + my, g.position.z - nz * back);
        mtx.lookAt(latP, latM, UP); qL.setFromRotationMatrix(mtx);
        cpos.lerp(latP, wm); cmir.lerp(latM, wm); ovr = true; lente = lerp(lente, vf / baseF, wm);
        if (wm > shotW) { shotW = wm; shotT.copy(latM); shotVf = vf; }
      } }
    // mina → persecución: la mezcla de rieles rasaba el talud este y su filo partía el cuadro en diagonal (móvil, p≈0.24)
    { const sub = 5 * ss5(0.222, 0.236, p) * (1 - ss5(0.242, 0.262, p)); if (sub > 1e-3) { cpos.y += sub; ovr = true; } }
    if (ovr) { mtx.lookAt(cpos, cmir, UP); qAcc.setFromRotationMatrix(mtx); qAcc.premultiply(_qD); shotT.copy(cmir); }
    evitarPostes(cpos, shotT, shotVf, asp2, shotW, dt); dbg.tiro = [shotW, shotT.x, shotT.y, shotT.z];
    // colisión sobre la posición ya mezclada
    colisionar(cpos, dt);
    // velocidad de cámara (suavizada) → FOV dinámico y balanceo
    if (!camInit) { prevP.copy(cpos); camInit = true; fovS = 1; prevYaw = 0; }
    const sp = cpos.distanceTo(prevP) / dt; prevP.copy(cpos);
    const vNew = sp > 250 ? 0 : sp; vCam = lerp(vCam, vNew, 1 - Math.exp(-dt * 4));
    dbg.acel = (vNew - dbg.vel) / dt; dbg.vel = vNew;
    const vn = clamp(vCam / 45);
    // respiración de mano (muy leve, más sutil en planos de detalle)
    const hf = clamp(lente, 0.8, 1.1);
    eu.set(Math.sin(t * 0.61) * 0.0011 * hf + Math.sin(t * 1.7 + 2) * 0.0005, Math.sin(t * 0.47 + 1) * 0.0013 * hf + Math.sin(t * 1.3) * 0.0005, Math.sin(t * 0.37 + 3) * 0.0010, 'YXZ');
    qh.setFromEuler(eu); qAcc.multiply(qh);
    cpos.x += Math.sin(t * 0.45) * 0.09 * hf; cpos.y += Math.cos(t * 0.6) * 0.07 * hf;
    // balanceo (bank) leve por giro lateral
    const fwd = _a.set(0, 0, -1).applyQuaternion(qAcc), yaw = Math.atan2(fwd.x, fwd.z);
    const yr = clamp(angCorto(prevYaw, yaw) / dt, -1.5, 1.5); prevYaw = yaw; bank = lerp(bank, clamp(yr * 0.025, -0.03, 0.03), 1 - Math.exp(-dt * 3));
    qb.setFromAxisAngle(_b.set(0, 0, 1), -bank); qAcc.multiply(qb);
    // voladura: sacudida decreciente + empuje de lente (si G entrega fx, manda fx)
    let fovExtra = 0;
    if (fx && fx.shake) { cpos.x += fx.shake.x || 0; cpos.y += fx.shake.y || 0; cpos.z += fx.shake.z || 0; fovExtra = fx.fovExtra || 0; }
    else if (bl && bl.u > 0) {
      const ata = ss5(0, 0.24, bl.tt); // ataque de ~90 ms: el golpe sube en pocos cuadros, no en uno
      const a = 1.1 * Math.exp(-bl.tt * 1.5) * ata;
      cpos.x += (Math.sin(bl.tt * 61) + Math.sin(bl.tt * 37 + 1)) * a * 0.5; cpos.y += Math.sin(bl.tt * 53 + 2) * a * 0.5; cpos.z += Math.sin(bl.tt * 47) * a * 0.25;
      fovExtra = 6 * Math.exp(-bl.tt * 2.4) * ata;
    } else if (bl) { const pre = ss5(0.16, 0.185, p); cpos.x += Math.sin(t * 40) * 0.04 * pre; cpos.y += Math.sin(t * 33) * 0.04 * pre; }
    // seguidor final: resorte críticamente amortiguado en posición (aceleración acotada) y giro con velocidad angular máxima
    if (!sInit || cpos.distanceTo(pS) > 400) { pS.copy(cpos); vS.set(0, 0, 0); qS.copy(qAcc); sInit = true; }
    else {
      const wS = 4, eS = Math.exp(-wS * dt);
      for (const c of ['x', 'y', 'z']) { const d = pS[c] - cpos[c], tm = (vS[c] + wS * d) * dt; pS[c] = cpos[c] + (d + tm) * eS; vS[c] = (vS[c] - wS * tm) * eS; }
      const ang = qS.angleTo(qAcc); if (ang > 1e-5) qS.rotateTowards(qAcc, Math.min(ang, Math.max(ang * (1 - Math.exp(-dt * 9)), 0), 2.6 * dt));
    }
    if (altura) { const hh = altura(pS.x, pS.z) + 1.2; if (pS.y < hh) pS.y = hh; }
    if (!QUIETO && !dbg.noDrift) { const k = Math.min(1, t * 0.5); camera.position.set(pS.x + Math.sin(t * 0.11) * 0.55 * k, pS.y + Math.sin(t * 0.09 + 1) * 0.3 * k, pS.z + Math.sin(t * 0.07 + 2) * 0.55 * k); _dq.setFromEuler(_de.set(Math.sin(t * 0.083) * 0.0035, Math.sin(t * 0.061 + 1.3) * 0.0045, 0, 'YXZ')); camera.quaternion.copy(qS).multiply(_dq); }
    else { camera.position.copy(pS); camera.quaternion.copy(qS); }
    const base = fovBase(camera.aspect || 1.6);
    const mulObj = lente * (1 + 0.06 * vn); fovS = camInit2 ? fovS + clamp(lerp(fovS, mulObj, 1 - Math.exp(-dt * 5)) - fovS, -0.45 * dt, 0.45 * dt) : mulObj; camInit2 = true;
    fxS += clamp(fovExtra - fxS, -30 * dt, 30 * dt); const fov = base * fovS + fxS; /* golpe de FOV con pendiente acotada (30°/s) */ if (Math.abs(camera.fov - fov) > 0.005) { camera.fov = fov; camera.updateProjectionMatrix(); }
    dbg.p = p; dbg.lente = lente;
    return cmir; // objetivo de mirada mezclado (para sol, niebla y luces que lo usan)
  }

  // reencuadre para la tarjeta de texto (idéntico al anterior pero con suavizado C2)
  const encuadre = (p, w, h) => {
    const f = ss5(0.09, 0.13, p), tramo = (a, b, c, d) => ss5(a, b, p) * (1 - ss5(c, d, p));
    const baja = h * 0.09 * (1 - ss5(0.065, 0.11, p)); // portada: la bocamina baja para quedar libre bajo el logo
    if (w / h < 1) return { x: 0, y: h * (0.13 * f + 0.06 * ss5(0.855, 0.9, p)) - baja }; // la tarjeta final es la más alta
    // corrimiento extra donde la tarjeta tapaba al protagonista (balanza, camión de concentrado, volquete del trasbordo)
    return { x: -w * (0.08 * f + 0.06 * tramo(0.49, 0.51, 0.535, 0.56) + 0.08 * tramo(0.575, 0.595, 0.615, 0.635) + 0.11 * tramo(0.87, 0.895, 0.935, 0.96) - 0.19 * tramo(0.25, 0.268, 0.292, 0.315) + 0.07 * tramo(0.33, 0.35, 0.39, 0.41)), y: h * (0.16 * tramo(0.37, 0.39, 0.41, 0.43) + (0.34 + clamp((860 - h) / 1300, 0, 0.12)) * tramo(0.49, 0.51, 0.535, 0.56)) - baja }; // y: el camión que cruza en primer plano sube por encima de la tarjeta
  };

  // tamaño estable: ignora cambios solo de alto por la barra de Safari; coalesce en un cuadro
  function viewportEstable(fn) {
    let w0 = 0, h0 = 0, pend = 0, tm = 0;
    const evaluar = (forzar) => {
      pend = 0; const vv = window.visualViewport; const w = Math.round(vv ? vv.width : innerWidth), h = Math.round(vv ? vv.height : innerHeight);
      const dh = Math.abs(h - h0) / (h0 || 1);
      if (forzar || w !== w0 || dh > 0.2) { w0 = w; h0 = h; fn(); } else if (dh > 0.001) { clearTimeout(tm); tm = setTimeout(() => { h0 = h; fn(); }, 350); }
    };
    const pedir = () => { if (!pend) pend = requestAnimationFrame(() => evaluar(false)); };
    addEventListener('resize', pedir); if (window.visualViewport) window.visualViewport.addEventListener('resize', pedir);
    if (typeof ResizeObserver === 'function') return { observar: (el) => new ResizeObserver(pedir).observe(el), ahora: () => evaluar(true) };
    return { observar() {}, ahora: () => evaluar(true) };
  }

  const dir = { scroll: (obj, dt, snap, fijo) => scroll.paso(obj, dt, snap, fijo), camara, encuadre, ruta: R, registrarObstaculos, registrarPostes, viewportEstable, dbg, posar, rieles: { rielA, rielT, rielP, rielQ, rielR } };
  if (typeof window !== 'undefined' && /[?&]dbg/.test(location.search)) window.__camara = dir;
  return dir;
}

// Remapeo del tiempo de la voladura (u = p - PB): cámara lenta breve (~0.35x) al inicio y luego ritmo original. Devuelve tt en s.
export function tiempoVoladura(u, escala = 0.05, total = 5.4) {
  const x = clamp(u / escala, 0, 4), f = 0.35 + 0.65 * ss5(0, 0.5, x);
  return total * Math.pow(x, 1.5) * f;
}
