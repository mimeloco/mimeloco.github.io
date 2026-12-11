// Escena 3D de ACUPEX: del cerro a tu liquidación. Todo gobernado por el scroll (0 → 1). Sin red, sin eval.
import * as THREE from './vendor/three.module.min.js';
import { crearPost } from './post.js';
import { crearEfectos } from './efectos.js';
import { clamp, lerp, sstep, rango, eio, eout, rng, claves } from './util.js';
import { crearDirector, tiempoVoladura } from './camara.js';
import { initHD, detallarTodo, crearEntorno as crearEnvHD, crearEntornoDinamico, texSuave, texHumo } from './hd.js';
import { CA, CA2, CB, CD, CR, CL, alturaTerreno, crearTerreno, crearCaminos, crearEntorno, nubes, matMineral, geoRoca } from './mundo.js';
const rocaGeo_ = (seed, det, k = 1) => { const g = geoRoca(seed, det).clone(); g.scale(k, k, k); return g; };
import {
  MAT, NOCHE, crearVolquete, crearCamionGrande, crearCamionConcentrado, crearCargador, crearMina, crearTrasbordo, TRAS,
  crearPlanta, crearProceso, crearPuntos, subir,
} from './objetos.js';

const hist = document.getElementById('inicio');
const stage = document.getElementById('escenario');
const canvas = document.getElementById('escena');
if (hist && stage && canvas) arrancar();

function arrancar() {
  const T0 = performance.now(); const lg = /[?&]dbg/.test(location.search) ? (m) => console.log('[3D] ' + m + ' ' + Math.round(performance.now() - T0) + ' ms') : () => {};
  const reducir = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fallo = () => document.dispatchEvent(new Event('acupex:fallo'));
  if (reducir) { fallo(); return; } // versión estática: capítulos apilados
  const movil = matchMedia('(max-width: 820px), (pointer: coarse)').matches;
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);
  let renderer, gpuNombre = '';
  // sin render-targets HDR el post no puede activarse: el contexto conserva antialias nativo (la misma sonda lee el nombre de la GPU para el nivel de gama)
  const hdrRT = (() => { try { const g = document.createElement('canvas').getContext('webgl2'); const ok = !!g && !!(g.getExtension('EXT_color_buffer_float') || g.getExtension('EXT_color_buffer_half_float')); try { const di = g && g.getExtension('WEBGL_debug_renderer_info'); if (di) gpuNombre = String(g.getParameter(di.UNMASKED_RENDERER_WEBGL) || ''); } catch (x2) { /* sin dato */ } const l = g && g.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); return ok; } catch (x) { return false; } })();
  // sin tarjeta gráfica (render por software) la escena va a ~3 cuadros por segundo: mejor la versión sin 3D al instante
  if (/SwiftShader|llvmpipe|Software/i.test(gpuNombre)) { fallo(); return; }
  // gama del equipo (solo móvil): 'baja' | 'media' | 'alta'. Sondas: núcleos, memoria (Chrome/Android), GPU, ahorro de datos. ?gama=baja|media|alta fuerza el nivel (pruebas)
  const gama = (() => {
    const f = /[?&]gama=(baja|media|alta)/.exec(location.search); if (f) return f[1];
    if (!movil) return 'alta';
    const hc = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 0, cn = navigator.connection || {};
    const gpuViejaOBaja = /SwiftShader|llvmpipe|Software|PowerVR|Mali-(4\d\d|T\d+|G3[01]\b|G51\b|G52\b)|Adreno[^0-9]*(3\d\d|4\d\d|5\d\d|61[0-2])\b/i.test(gpuNombre);
    if (cn.saveData || gpuViejaOBaja || (mem && mem <= 3) || hc <= 4) return 'baja';
    if (android && ((mem && mem <= 6) || hc <= 6 || /Mali-G(5\d|6[0-8])\b|Adreno[^0-9]*6[0-4]\d\b/i.test(gpuNombre))) return 'media';
    return 'alta';
  })();
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: !hdrRT, alpha: false, powerPreference: 'high-performance' });
  } catch (e) { fallo(); return; }
  if (!renderer.getContext()) { fallo(); return; }
  // Nitidez: superMuestreo (render interno 1.75-2x aunque dpr sea 1) con escalador adaptativo
  const dpr = window.devicePixelRatio || 1;
  // tope de pixelRatio: iPhone ≤2; Android 1.25 (gama baja), 1.5 (media), 1.75 (alta); escritorio 2. Arranca más abajo y sube solo si sobra rendimiento
  const PR_MAX = ios ? Math.min(2, Math.max(dpr, 1.75)) : !movil ? Math.min(2, Math.max(dpr, 2)) : gama === 'baja' ? 1.25 : gama === 'media' ? 1.5 : 1.75;
  const PR_MIN = !movil ? 1.25 : gama === 'baja' ? 0.9 : 1;
  let pr = ios ? Math.min(PR_MAX, 1.75) : movil ? Math.min(PR_MAX, gama === 'baja' ? 1 : gama === 'media' ? 1.25 : 1.5) : Math.min(PR_MAX, 1.5), techoPr = PR_MAX;
  renderer.setPixelRatio(pr);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  // verificar cada shader obliga a esperar a la GPU en su primer uso (tirones de ~100 ms): solo al depurar
  renderer.debug.checkShaderErrors = /[?&]dbg/.test(location.search);
  initHD(renderer, movil, gama === 'baja');
  renderer.shadowMap.enabled = !movil;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  // niebla exponencial con caída por altura (neblina baja del desierto, aire limpio arriba en la mina) + perspectiva aérea
  THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\n varying float vFogDepth;\n varying float vFogY;\n#endif';
  THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\n vFogDepth = - mvPosition.z;\n vFogY = cameraPosition.y + dot(viewMatrix[1].xyz, mvPosition.xyz);\n#endif';
  THREE.ShaderChunk.fog_pars_fragment = '#ifdef USE_FOG\n uniform vec3 fogColor;\n varying float vFogDepth;\n varying float vFogY;\n #ifdef FOG_EXP2\n  uniform float fogDensity;\n #else\n  uniform float fogNear;\n  uniform float fogFar;\n #endif\n#endif';
  THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\n #ifdef FOG_EXP2\n  float fgY = max(0.0, 0.5 * (cameraPosition.y + vFogY));\n  float fgD = fogDensity * exp(-0.017 * fgY);\n  float fogFactor = 1.0 - exp(-fgD * vFogDepth);\n  fogFactor = mix(fogFactor, 1.0 - (1.0 - fogFactor) * (1.0 - fogFactor * 0.25), 0.5);\n  vec3 fgC = mix(fogColor, fogColor * vec3(0.88, 0.95, 1.1), smoothstep(250.0, 1400.0, vFogDepth));\n #else\n  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);\n  vec3 fgC = fogColor;\n #endif\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fgC, fogFactor);\n#endif';
  let envDin = null;
  try { envDin = crearEntornoDinamico(renderer); scene.environment = envDin.actualizar({ top: new THREE.Color('#c3d5e6'), hor: new THREE.Color('#f6ebe0'), suelo: new THREE.Color('#b79f80'), dir: new THREE.Vector3(0.9, 0.3, 0.3).normalize(), solCol: new THREE.Color('#ffe0b8'), noche: 0, nube: 0.6 }); scene.environmentIntensity = 0.5; } catch (e) { try { scene.environment = crearEnvHD(renderer); scene.environmentIntensity = 0.5; } catch (e2) { /* sin entorno: sigue con luces */ } }
  const calidad = { pr, movil, sombras: !movil, envMap: scene.environment }; scene.userData.calidad = calidad;
  scene.fog = new THREE.FogExp2('#efe3d8', 0.0009);
  const camera = new THREE.PerspectiveCamera(46, 1, 0.5, 3200);
  // post-procesado: MSAA x4 en su propio RT + bloom + ACES + gradación + SMAA/FXAA (js/post.js); si falla, render directo
  const postMax = ios || gama === 'baja' ? 'bajo' : movil ? 'medio' : 'alto'; let subirP_ = 0;
  const post = crearPost(renderer, scene, camera, { calidad: postMax, movil });

  // ---- luces
  const hemi = new THREE.HemisphereLight('#cfe0f2', '#b9a688', 1.1); scene.add(hemi);
  const sol = new THREE.DirectionalLight('#ffe0b8', 2.4); scene.add(sol, sol.target);
  if (!movil) {
    sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048); sol.shadow.radius = 2.2; sol.shadow.blurSamples = 8;
    const sc = sol.shadow.camera; sc.left = -64; sc.right = 64; sc.top = 64; sc.bottom = -64; sc.near = 1; sc.far = 420;
    sol.shadow.bias = -0.0006; sol.shadow.normalBias = 0.35;
  }
  const PL = [0, 1, 2].map(() => { const l = new THREE.PointLight('#ffb066', 0, 90, 2); scene.add(l); return l; });

  // ---- cielo
  const cielo = new THREE.Mesh(new THREE.SphereGeometry(1500, 24, 16), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  const nv = cielo.geometry.attributes.position.count;
  cielo.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
  cielo.renderOrder = -10; cielo.frustumCulled = false; scene.add(cielo);
  const estrellas = (() => {
    const n = 420, a = new Float32Array(n * 3), r = rng(3);
    for (let i = 0; i < n; i++) { const th = r() * 6.283, ph = Math.acos(0.05 + r() * 0.95); a[i * 3] = 1400 * Math.sin(ph) * Math.cos(th); a[i * 3 + 1] = 1400 * Math.cos(ph); a[i * 3 + 2] = 1400 * Math.sin(ph) * Math.sin(th); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    m.frustumCulled = false; m.renderOrder = -9; scene.add(m); return m;
  })();
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,255,255,.9)'); g.addColorStop(0.5, 'rgba(255,255,255,.25)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const astro = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#fff1d0', blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
  const astroN = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ffffff', blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
  astro.renderOrder = -8; astroN.renderOrder = -7; scene.add(astro, astroN);

  // ---- mundo
  lg('antes terreno'); const terreno = crearTerreno(movil); scene.add(terreno); lg('terreno');
  scene.add(crearCaminos(), crearEntorno(movil));
  const clouds = nubes(movil ? 6 : 10); scene.add(clouds);
  // nubes realistas: sprites suaves de bordes irregulares (sustituyen a las nubes facetadas)
  const nubS = new THREE.Group(); scene.add(nubS); (() => {
    const r = rng(19), n = movil ? 9 : 16;
    for (let i = 0; i < n; i++) {
      const m = new THREE.SpriteMaterial({ map: texHumo(), color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false, fog: false });
      const sp = new THREE.Sprite(m); const w = 320 + r() * 420; sp.scale.set(w, w * (0.28 + r() * 0.12), 1);
      sp.position.set(-420 + r() * 900, 210 + r() * 120, -200 + r() * 1000); sp.userData.v = 0.5 + r() * 0.9; sp.renderOrder = -6; nubS.add(sp);
    }
  })();
  lg('caminos+entorno'); const mina = crearMina(); scene.add(mina.g);
  const tras = crearTrasbordo(CR); scene.add(tras.g);
  const planta = crearPlanta(); scene.add(planta.g);
  const proc = crearProceso(); scene.add(proc.g);
  const cargMina = crearCargador(); cargMina.g.position.set(-5, alturaTerreno(-5, -3) - 0.02, -3); cargMina.g.rotation.y = -1.9; cargMina.g.scale.setScalar(0.78); scene.add(cargMina.g);
  lg('planta y proceso'); const vq = [crearVolquete(), crearVolquete(), crearVolquete()]; vq.forEach((v) => scene.add(v.g));
  const big = crearCamionGrande(); scene.add(big.g);
  const conc = crearCamionConcentrado(); scene.add(conc.g);
  [mina.g, tras.g, planta.g, proc.g, big.g, conc.g, cargMina.g, ...vq.map((v) => v.g)].forEach((g0) => g0.traverse((o) => { if (o.isMesh && !o.material.transparent && !o.userData.sinSombra) o.castShadow = !movil; }));

  lg('vehiculos');
  // halos de lámparas
  const lamps = planta.lamparas.concat(proc.lamparas);
  const haloGeo = new THREE.BufferGeometry().setFromPoints(lamps.map((v) => v.clone()));
  const haloMat = new THREE.PointsMaterial({ map: glowTex, color: '#ffc880', size: 6.5, sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 });
  const haloPts = new THREE.Points(haloGeo, haloMat); haloPts.frustumCulled = false; scene.add(haloPts);

  // ---- partículas y fenómenos: js/efectos.js (voladura, polvo, chispas, vapor, espuma, humo)
  const fx = crearEfectos(scene, { renderer, camera, movil, PB: 0.185, tiempo: tiempoVoladura });
  fx.registrarCeldas(proc.vivos.celdas); fx.registrarEspuma(proc.espumas.base, proc.g);

  // ---- trasbordo: lluvia de mineral
  const NL1 = 54, NL2 = 34, NL3 = 14;
  const lluvia = new THREE.InstancedMesh(rocaGeo_(3, 1, 0.34), matMineral('#7a6252'), NL1 + NL2 + NL3); lluvia.frustumCulled = false; scene.add(lluvia);
  const lr = rng(91); const LL = [];
  for (let i = 0; i < NL1 + NL2 + NL3; i++) LL.push({ t: lr(), a: new THREE.Vector3(lr() - 0.5, lr(), lr() - 0.5), b: new THREE.Vector3(lr() - 0.5, lr(), lr() - 0.5), s: 0.8 + lr() * 1.4, r: lr() * 6 });
  const lluviaP = new THREE.InstancedMesh(rocaGeo_(5, 1, 0.4), matMineral('#7a6252'), 46); lluviaP.frustumCulled = false; scene.add(lluviaP);
  const LP = []; for (let i = 0; i < 46; i++) LP.push({ t: lr(), a: new THREE.Vector3(lr() - 0.5, lr(), lr() - 0.5), s: 0.8 + lr() * 1.3, r: lr() * 6 });
  // minerales en la cinta del chancado
  const cinta1 = new THREE.InstancedMesh(rocaGeo_(9, 1, 0.35), matMineral('#7a6252'), 26); cinta1.frustumCulled = false; scene.add(cinta1);

  // ---- longitudes y puntos de la ruta
  const LA = CA.getLength(), LCL = CL.getLength(), LB = CB.getLength(), LCR = CR.getLength(), LA2 = CA2.getLength(), LD = CD.getLength();
  const buscar = (c, L, x, z) => { let mejor = 0, d0 = 1e9; for (let i = 0; i <= 1500; i++) { const q = c.getPointAt(i / 1500); const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < d0) { d0 = d; mejor = i / 1500; } } return mejor * L; };
  const sBal = buscar(CB, LB, 0, 609), sDump = buscar(CB, LB, 24, 652), sCarga = buscar(CD, LD, 234, 696);
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const tmpP = V(), tmpT = V(), tmpQ = V(), tmpR = V(), tmpS = V();

  function muestra(c, L, s, out, tg) {
    if (s <= 0) { c.getPointAt(0, out); c.getTangentAt(0, tg); out.addScaledVector(tg, s); }
    else if (s >= L) { c.getPointAt(1, out); c.getTangentAt(1, tg); out.addScaledVector(tg, s - L); }
    else { c.getPointAt(s / L, out); c.getTangentAt(s / L, tg); }
  }
  function muestraCA(s, out, tg) {
    if (s >= 0) return muestra(CA, LA, s, out, tg);
    muestra(CL, LCL, LCL + s, out, tg);
  }
  // ---- llegada a la planta: el camión pasa la balanza, adelanta, y RETROCEDE de espaldas a la pila (trompa al lado contrario)
  const sQ = sDump - 16; // parada de la maniobra, sobre CB
  const MAN = (() => {
    const Q = V(), T = V(); muestra(CB, LB, sQ, Q, T); T.y = 0; T.normalize();
    const f = V(T.x, 0, T.z), l = V(T.z, 0, -T.x);
    const BAJO = 0.12; // el patio de maniobra está a ras de la pista (mundo.js: altura)
    const pt = (F, L, y = BAJO) => V(Q.x + f.x * F + l.x * L, y, Q.z + f.z * F + l.z * L);
    const mk = (pts) => { const c = new THREE.CatmullRomCurve3(pts.map((q) => pt(...q)), false, 'centripetal'); const Lc = c.getLength();
      return { c, L: Lc, muestra(sx, out, tg) { const u = sx / Lc; if (u <= 0) { c.getPointAt(0, out); c.getTangentAt(0, tg); out.addScaledVector(tg, sx); } else if (u >= 1) { c.getPointAt(1, out); c.getTangentAt(1, tg); out.addScaledVector(tg, sx - Lc); } else { c.getPointAt(u, out); c.getTangentAt(u, tg); } } }; };
    const CF = mk([[0, 0, 0.12], [6, 0.5, 0.12], [10, 4], [9, 9], [4, 12]]);           // adelanta girando a la izquierda
    const RV = mk([[4, 12], [8, 9.9], [13, 8.7], [19, 8.3]]);                   // retrocede hacia la pila
    const CS = mk([[19, 8.3], [11, 7.2], [2, 4.5], [-10, 1.5], [-26, 0]]); // sale hacia adelante (trompa al lado contrario)
    const sa = V(), st = V(); RV.muestra(RV.L, sa, st); const stage = { x: sa.x, z: sa.z, yaw: Math.atan2(-st.x, -st.z) }; // punto y rumbo finales de la reversa: ancla del plano de cámara
    return { CF, RV, CS, f, l, Q, stage };
  })();
  const oQ = sQ, oF = oQ + MAN.CF.L, oR = oF - MAN.RV.L, oOut = oR + MAN.CS.L;
  const uBig = (p) => ({ a: eio(rango(p, 0.632, 0.644)), f: eio(rango(p, 0.644, 0.652)), r: eio(rango(p, 0.652, 0.666)), x: eio(rango(p, 0.692, 0.708)) });
  const odoBig = (p) => { const u = uBig(p); return sBal * eio(rango(p, 0.505, 0.612)) + (sQ - sBal) * u.a + MAN.CF.L * u.f - MAN.RV.L * u.r + MAN.CS.L * u.x; };
  let dtG = 0.016, snapG = true; // dt del cuadro y salto de escena (debug/teletransporte): sin amortiguar
  const angCorto = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  // colocar/girar → dir.posar (camara.js): orientación analítica, ruedas por distancia, suspensión por pendiente y curvatura

  // ---- estado de los vehículos según progreso
  const PB = 0.185; // voladura
  const uV0 = (p) => eio(rango(p, 0.272, 0.395));
  function vehiculos(p, t) {
    const uM = uV0(p), s0 = LA * uM, RT = dir.ruta, dt = dtG;
    const GAP = 17; // separación constante entre volquetes
    for (let i = 1; i < 3; i++) {
      const s = s0 - i * GAP;
      dir.posar(vq[i], RT.CAcola, s, dt, { balanceo: 0.004 * Math.sin(s * 0.7), cresta: true });
      vq[i].carga.visible = true; vq[i].carga.scale.set(1, 1, 1); // ya vienen cargados de antes
    }
    // volquete 0: banco -> camino -> reversa por la rampa -> descarga -> salida
    const v0 = vq[0];
    let tilt = 0;
    const LCT = LCR - 5.2; /* las ruedas traseras paran 1 m antes del borde de la tolva; solo la caja volca sobre ella */
    const rv = eio(rango(p, 0.415, 0.442)), rb = 1 - eio(rango(p, 0.492, 0.522));
    const SU = 23; /* metros de CA2 hasta donde nace la rampa (CR[0]) */
    const pf = SU * eio(rango(p, 0.397, 0.414)); // v0 pasa de largo la unión de vía y retrocede hacia la rampa
    if (p < 0.397) dir.posar(v0, RT.CAcola, s0, dt, { balanceo: 0.004 * Math.sin(s0 * 0.7), cresta: true });
    else if (p < 0.415) dir.posar(v0, RT.CA2, pf, dt, { odo: LA + pf });
    else if (p < 0.492) { const u = p < 0.442 ? rv : 1; dir.posar(v0, RT.CR, LCT * u, dt, { atras: true, odo: LA + SU - LCT * u, alza: 0.045 * (1 - u) }); }
    else if (p < 0.522) dir.posar(v0, RT.CR, LCT * rb, dt, { atras: true, odo: LA + SU - LCT * rb, alza: 0.045 * (1 - rb) });
    else { const u = eio(rango(p, 0.522, 0.552)); dir.posar(v0, RT.CA2, SU + (LA2 - 7 - SU) * u, dt, { odo: LA + SU + (LA2 - 7 - SU) * u }); }
    const odo = v0.odometro;
    tilt = 0.8 * eio(rango(p, 0.443, 0.456)) * (1 - eio(rango(p, 0.484, 0.496)));
    v0.cama.rotation.x = -tilt;
    const carga0 = sstep(0.262, 0.274, p) * (1 - sstep(0.457, 0.484, p));
    v0.carga.visible = carga0 > 0.02; v0.carga.scale.set(1, Math.max(0.01, carga0), 1);
    for (let i = 1; i < 3; i++) vq[i].cama.rotation.x = 0;
    // camión grande
    const ub = uBig(p), sB = sBal * eio(rango(p, 0.505, 0.612)) + (sQ - sBal) * ub.a, ob = odoBig(p);
    if (p < 0.644) dir.posar(big, RT.CB, sB, dt, { base: 4.5, balanceo: 0.003 * Math.sin(sB * 0.5), odo: ob });
    else if (p < 0.652) dir.posar(big, MAN.CF, MAN.CF.L * ub.f, dt, { base: 4.5, odo: ob });
    else if (p < 0.692) dir.posar(big, MAN.RV, MAN.RV.L * ub.r, dt, { base: 4.5, atras: true, odo: ob });
    else dir.posar(big, MAN.CS, MAN.CS.L * ub.x, dt, { base: 4.5, odo: ob });
    big.carga.scale.set(1, Math.max(0.01, sstep(0.455, 0.49, p) * (1 - sstep(0.672, 0.69, p))), 1);
    big.carga.visible = big.carga.scale.y > 0.02;
    big.cama.rotation.x = -0.64 * eio(rango(p, 0.668, 0.678)) * (1 - eio(rango(p, 0.686, 0.696)));
    planta.nueva.scale.set(1, 0.55 + 0.45 * sstep(0.672, 0.69, p), 1);
    big.reversa = sstep(0.6505, 0.6525, p) * (1 - sstep(0.666, 0.668, p)); // luces blancas de retroceso (vehiculos.js)
    big.baliza = sstep(0.642, 0.646, p) * (1 - sstep(0.696, 0.70, p)); // baliza ámbar intermitente
    const noche = nocheF(p);
    big.haz.material.opacity = 0.14 * sstep(0.575, 0.62, p) * (1 - sstep(0.66, 0.68, p));
    // camión de concentrado
    const sC = sCarga + 190 * eio(rango(p, 0.935, 1.0));
    dir.posar(conc, RT.CD, sC, dt, { base: 4, balanceo: 0.003 * Math.sin(sC * 0.5) });
    conc.haz.material.opacity = 0.16 * sstep(0.9, 0.94, p);
    return { s0, sB, sC, odo, bigG: big.g, stage: MAN.stage };
  }
  const nocheF = (p) => sstep(0.6, 0.7, p);

  // ---- cámara, scroll y rutas: js/camara.js (rieles Catmull-Rom centrípetos, persecución amortiguada, colisión)
  const cmir = V();
  // el túnel profundo atraviesa el cerro: dentro del corredor de la galería el «suelo» para la cámara es el piso del túnel (60), no la cima del cerro
  const alturaCam = (x, z) => (x > 5.2 && x < 14.8 && z < -8 && z > -115 - 8) ? 60 : alturaTerreno(x, z);
  const dir = crearDirector({ camera, curvas: { CA, CL, CB, CR, CA2, CD }, altura: alturaCam });
  lg('obstaculos ' + dir.registrarObstaculos(mina.g, tras.g, planta.g, proc.g)); dir.registrarPostes(planta.lamparas.concat(proc.lamparas).map((v) => [v.x - 1.95, v.z, v.y, 1.3])); dir.registrarPostes([planta.barrera]);

  // ---- cielo y luz según la hora de la historia
  const col = (h) => new THREE.Color(h);
  const kTop = [[0, col('#c3d5e6')], [0.12, col('#a9c6e2')], [0.2, col('#9cc3e6')], [0.36, col('#98b3d6')], [0.5, col('#a6b0d0')], [0.585, col('#4b5c93')], [0.665, col('#1d2b57')], [0.76, col('#070f24')], [1, col('#060d20')]];
  const kHor = [[0, col('#f6ebe0')], [0.12, col('#f8e0c8')], [0.2, col('#f4e3cf')], [0.36, col('#f5dcc0')], [0.5, col('#f2d9b8')], [0.585, col('#f0a674')], [0.665, col('#6d5a7c')], [0.76, col('#162b52')], [1, col('#142a4d')]];
  const mix = (arr, p, out) => {
    let i = 1; while (i < arr.length - 1 && p > arr[i][0]) i++;
    const a = arr[i - 1], b = arr[i]; const t = sstep(a[0], b[0], p); return out.copy(a[1]).lerp(b[1], t);
  };
  const WHITE_ = new THREE.Color('#ffffff'); const cT = new THREE.Color(), cH = new THREE.Color();
  const kSolCol = [[0, col('#ffd2a0')], [0.2, col('#ffe0b8')], [0.36, col('#ffd9a6')], [0.5, col('#ffc88a')], [0.6, col('#ff9a5a')], [0.66, col('#7a6a9a')], [0.74, col('#7aa2ff')], [1, col('#7aa2ff')]];
  const kHemiS = [[0, col('#cfe0f2')], [0.5, col('#e3d6e6')], [0.62, col('#7f8fc0')], [0.72, col('#3a5a9a')], [1, col('#3a5a9a')]];
  const kHemiG = [[0, col('#b9a688')], [0.5, col('#b9a688')], [0.62, col('#6a5a60')], [0.72, col('#1f2a44')], [1, col('#1f2a44')]];
  const kSolI = [[0, 2.0], [0.2, 2.5], [0.36, 2.7], [0.5, 2.5], [0.6, 1.6], [0.665, 0.3], [0.74, 1.0], [1, 1.0]];
  const kHemiI = [[0, 1.15], [0.36, 1.35], [0.5, 1.2], [0.62, 0.85], [0.72, 0.8], [1, 0.8]];
  const kElev = [[0, 12], [0.2, 19], [0.36, 40], [0.5, 30], [0.6, 7], [0.665, -4], [0.74, 48], [1, 52]];
  const kAz = [[0, 100], [0.2, 125], [0.36, 175], [0.5, 235], [0.6, 262], [0.665, 270], [0.74, 120], [1, 150]];
  const kExp = [[0, 1.0], [0.2, 1.02], [0.36, 1.0], [0.5, 1.0], [0.6, 1.05], [0.68, 1.28], [0.76, 1.45], [1, 1.5]];
  const kNear = [[0, 150], [0.36, 220], [0.6, 160], [0.72, 70], [1, 80]];
  const kFar = [[0, 1000], [0.36, 1200], [0.6, 800], [0.72, 520], [1, 560]];
  const cSol = new THREE.Color(), cHS = new THREE.Color(), cHG = new THREE.Color(), cPL = new THREE.Color();
  const dirSol = V(); const foco = V();
  // sombras: caja ajustada al foco y casters solo cerca del foco (menos triángulos y draw calls en el pase de sombras)
  const UMBRAL_F = 7, UMBRAL_N = 1.25; let sombraMap = 2048, frSombra = 0, casterInit = false, sombraTris = 0, sombraN = 0; const casters = []; const _cc = V();
  function reducirSombra() { sombraMap = 2048; sol.shadow.mapSize.set(2048, 2048); if (sol.shadow.map) { sol.shadow.map.dispose(); sol.shadow.map = null; } }
  function sombraDin(dist) {
    if (movil || !sol.castShadow) return;
    const mitad = clamp(dist * 0.9 + 24, 42, 80); const sc = sol.shadow.camera;
    if (Math.abs(sc.right - mitad) > 1) { sc.left = -mitad; sc.right = mitad; sc.top = mitad; sc.bottom = -mitad; sc.updateProjectionMatrix(); }
    if (!casterInit) { casterInit = true; scene.updateMatrixWorld(true); scene.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.castShadow && o.geometry) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); { const rW = o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis(); if (rW < UMBRAL_N) o.castShadow = false; else casters.push(o); } } }); if (solF) { solF.shadow.camera.layers.set(1); scene.updateMatrixWorld(true); for (const o of casters) { const bs = o.geometry.boundingSphere; if (bs.radius * o.matrixWorld.getMaxScaleOnAxis() > UMBRAL_F) o.layers.enable(1); } } }
    if ((frSombra++ & 7) === 0) {
      const R = solF ? 260 : mitad * 1.08; let tri = 0, n = 0;
      for (const o of casters) {
        const bs = o.geometry.boundingSphere; _cc.copy(bs.center).applyMatrix4(o.matrixWorld); const rad = bs.radius * o.matrixWorld.getMaxScaleOnAxis();
        o.castShadow = _cc.distanceTo(foco) - rad <= R;
        if (o.castShadow && o.visible) { n++; tri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; }
      }
      sombraTris = tri; sombraN = n;
    }
  }
  // ---- ronda 2: sombras de contacto, rayos de luz con polvo en suspensión y aves lejanas (todo procedural, barato)
  const cv2 = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); f(g, w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const texBlob = cv2(128, 128, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); const r = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2); r.addColorStop(0, '#fff'); r.addColorStop(0.7, '#d8d8d8'); r.addColorStop(1, '#000'); g.fillStyle = r; g.fillRect(0, 0, w, h); }); texBlob.colorSpace = THREE.NoColorSpace;
  const blobGeo = new THREE.PlaneGeometry(1, 1); blobGeo.rotateX(-Math.PI / 2);
  const blobMat = new THREE.MeshBasicMaterial({ color: '#000000', alphaMap: texBlob, opacity: 0.85, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: true });
  const blobs = [];
  const blob = (v, largo, ancho) => { const m = new THREE.Mesh(blobGeo, blobMat); m.scale.set(ancho * 1.7, 1, largo * 1.35); m.position.set(0, 0.035, 0); m.renderOrder = 1; m.castShadow = false; m.receiveShadow = false; v.g.add(m); blobs.push(m); };
  vq.forEach((v) => blob(v, 11, 5.4)); blob(big, 22, 6.4); blob(conc, 22, 6.2); blob(cargMina, 9, 5);
  const texRayo = cv2(64, 256, (g, w, h) => { const l = g.createLinearGradient(0, 0, w, 0); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,1)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-in'; const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.2, 'rgba(0,0,0,1)'); v.addColorStop(0.8, 'rgba(0,0,0,0.6)'); v.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = v; g.fillRect(0, 0, w, h); });
  const rayos = new THREE.Group(); scene.add(rayos); const rayoMat = new THREE.MeshBasicMaterial({ map: texRayo, color: '#ffd9a0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  if (!movil) { const rr = rng(404); for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2 + rr() * 3.2, 70 + rr() * 40), rayoMat); m.userData.o = [rr() * 40 - 20, rr() * 16 - 4, rr() * 40 - 20, rr() * 6.28]; rayos.add(m); } }
  const texAve = cv2(64, 32, (g, w, h) => { g.strokeStyle = '#1b1713'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(2, 18); g.quadraticCurveTo(18, 4, 32, 20); g.quadraticCurveTo(46, 4, 62, 18); g.stroke(); });
  const aves = new THREE.Group(); scene.add(aves); (() => { const ra = rng(77); for (let i = 0; i < 5; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texAve, transparent: true, opacity: 0.8, depthWrite: false, fog: false })); sp.userData.a = [ra() * 6.28, 60 + ra() * 90, 0.05 + ra() * 0.05, 120 + ra() * 80, ra() * 6]; sp.scale.set(10, 5, 1); aves.add(sp); } })();
  const _rv = V();
  function ambientacion(p, t, noc) {
    const dia = 1 - noc;
    blobMat.opacity = 0.85 + 0.15 * dia;
    // rayos: alrededor de la mina (p<0.3) y de la planta; alineados con el sol
    const vis = Math.max(1 - sstep(0.26, 0.32, p), sstep(0.57, 0.6, p) * (1 - sstep(0.64, 0.68, p)) * 0.8, sstep(0.72, 0.76, p) * (1 - sstep(0.9, 0.95, p)));
    rayoMat.opacity = vis * dia * (0.02 + 0.03 * (1 - Math.min(1, Math.abs(dirSol.y) * 1.6))) * (movil ? 0 : 1); rayos.visible = rayoMat.opacity > 0.004;
    if (rayos.visible) { rayoMat.color.copy(cSol); for (const m of rayos.children) { const o = m.userData.o; m.position.set(foco.x + o[0] + dirSol.x * 30, foco.y + 18 + o[1] + dirSol.y * 30, foco.z + o[2] + dirSol.z * 30); _rv.copy(dirSol).negate(); m.up.set(0, 1, 0); m.lookAt(m.position.x + _rv.x, m.position.y + _rv.y, m.position.z + _rv.z); m.rotateZ(o[3] + 0.05 * Math.sin(t * 0.3 + o[3])); } }
    aves.visible = p < 0.58 && dia > 0.2;
    if (aves.visible) for (const sp of aves.children) { const a = sp.userData.a; const an = a[0] + t * a[2]; sp.position.set(camera.position.x + Math.cos(an) * a[3] + 60, 120 + a[1] + 8 * Math.sin(t * 0.5 + a[4]), camera.position.z + Math.sin(an) * a[3] - 180); sp.scale.y = 5 * (0.55 + 0.45 * Math.sin(t * 3 + a[4])); sp.material.opacity = 0.75 * dia; }
  }
  let postReint_ = 0; let envP_ = 0.0001; const cSueloEnv = new THREE.Color(), dirSolEnv = V();
  // ---- cascada simple: sol cercano (nítido, 4096) + sol lejano (caja amplia, 2048). Se reparte la intensidad entre ambos.
  let solF = null;
  if (!movil) {
    solF = new THREE.DirectionalLight('#ffe0b8', 0); scene.add(solF, solF.target);
    solF.castShadow = true; solF.shadow.mapSize.set(2048, 2048); solF.shadow.bias = -0.0009; solF.shadow.radius = 4; solF.shadow.autoUpdate = false; solF.shadow.normalBias = 0.9;
    const sf = solF.shadow.camera; sf.left = -230; sf.right = 230; sf.top = 230; sf.bottom = -230; sf.near = 1; sf.far = 760;
  }
  const CERCA = 0.6; // fracción de la luz solar que lleva la cascada cercana
  // ---- noche: conos de luz de farolas, balizas rojas parpadeantes y banderines
  const conoGeo = new THREE.ConeGeometry(5.2, 9.5, 18, 1, true); conoGeo.translate(0, -4.75, 0);
  const texCono = cv2(8, 64, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#fff'); l.addColorStop(0.35, '#7a7a7a'); l.addColorStop(1, '#000'); g.fillStyle = l; g.fillRect(0, 0, w, h); }); texCono.colorSpace = THREE.NoColorSpace;
  const conoMat = new THREE.MeshBasicMaterial({ color: '#ffc27a', alphaMap: texCono, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  // el borde del cono se desvanece (sin esto se ve como un triángulo de papel)
  const suavizarHaz = (m) => { m.customProgramCacheKey = () => 'haz'; m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHN; varying vec3 vHV;').replace('#include <project_vertex>', '#include <project_vertex>\n vHN = normalMatrix * normal; vHV = -mvPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHN; varying vec3 vHV;').replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n { float hf = abs(dot(normalize(vHN), normalize(vHV))); diffuseColor.a *= hf * hf * hf; }');
  }; m.needsUpdate = true; };
  [conoMat, big.haz.material, conc.haz.material].forEach(suavizarHaz);
  const conos = new THREE.InstancedMesh(conoGeo, conoMat, lamps.length); conos.frustumCulled = false; conos.visible = false; scene.add(conos);
  { const m4 = new THREE.Matrix4(); lamps.forEach((v, i) => { m4.makeTranslation(v.x, v.y, v.z); conos.setMatrixAt(i, m4); }); conos.instanceMatrix.needsUpdate = true; }
  const balizas = [[70, 11.2, 705], [196, 9, 700], [-22, 9.2, 300], [8, 8.6, 622]].map((q) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ff2a1a', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false })); sp.position.set(q[0], q[1], q[2]); sp.scale.set(1.4, 1.4, 1); scene.add(sp); return sp; });
  const banderas = []; (() => {
    const mk = (x, z, col) => { const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
      const mastil = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 10.5, 8), new THREE.MeshStandardMaterial({ color: '#c9ced4', roughness: 0.4, metalness: 0.8 })); mastil.position.y = 5.25; g.add(mastil);
      const geo = new THREE.PlaneGeometry(3.6, 2.2, 10, 4); geo.translate(1.8, 0, 0);
      const fl = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: col, roughness: 0.75, metalness: 0, side: THREE.DoubleSide })); fl.position.set(0.1, 9.2, 0); g.add(fl); fl.userData.p0 = Float32Array.from(geo.attributes.position.array); banderas.push(fl); };
    mk(15.5, 598, '#e0651f'); mk(-15.5, 598, '#1f3a68');
  })();
  function animarBanderas(t, p) {
    if (p < 0.5 || p > 0.8) return;
    for (const f of banderas) { const a = f.geometry.attributes.position, p0 = f.userData.p0; for (let i = 0; i < a.count; i++) { const x = p0[i * 3]; a.setZ(i, Math.sin(x * 2.1 - t * 4.2) * 0.12 * x + Math.sin(x * 4.6 - t * 6.1) * 0.03 * x); } a.needsUpdate = true; f.geometry.computeVertexNormals(); f.rotation.y = 0.5 * Math.sin(t * 0.4); }
  }
  function ambiente(p, t) {
    mix(kTop, p, cT); mix(kHor, p, cH);
    const col = cielo.geometry.attributes.color, pos = cielo.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 1500; const k = clamp(Math.pow(Math.max(0, y), 0.55) * 1.4);
      col.setXYZ(i, lerp(cH.r, cT.r, k), lerp(cH.g, cT.g, k), lerp(cH.b, cT.b, k));
    }
    col.needsUpdate = true;
    scene.fog.color.copy(cH).lerp(cT, 0.2); { const fn = claves(kNear, p), ff = claves(kFar, p); scene.fog.density = 0.52 / (0.5 * (fn + ff)); }
    renderer.toneMappingExposure = claves(kExp, p); scene.environmentIntensity = lerp(0.55, 0.12, nocheF(p));
    if (envDin && (Math.abs(p - envP_) > 0.022 || (envP_ < 0 ))) { envP_ = p; try { envDin.actualizar({ top: cT, hor: cH, suelo: cSueloEnv.set('#b79f80').multiplyScalar(lerp(1, 0.28, nocheF(p))), dir: dirSolEnv.copy(dirSol), solCol: cSol, noche: nocheF(p), nube: 0.6 }); } catch (e) { envDin = null; } }
    mix(kSolCol, p, cSol); sol.color.copy(cSol); { const Is = claves(kSolI, p); sol.intensity = solF ? Is * CERCA : Is; if (solF) { solF.color.copy(cSol); solF.intensity = Is * (1 - CERCA); } }
    mix(kHemiS, p, cHS); mix(kHemiG, p, cHG); hemi.color.copy(cHS); hemi.groundColor.copy(cHG); hemi.intensity = claves(kHemiI, p) * (0.8 + 0.2 * nocheF(p)); // de día, sombras con más cuerpo
    const el = claves(kElev, p) * Math.PI / 180, az = claves(kAz, p) * Math.PI / 180;
    dirSol.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    cielo.position.copy(camera.position); estrellas.position.copy(camera.position);
    const nf = sstep(0.62, 0.74, p);
    estrellas.material.opacity = nf * 0.95;
    const elv = Math.max(-0.1, Math.sin(el));
    astro.position.copy(camera.position).addScaledVector(dirSol, 1250); astroN.position.copy(astro.position);
    const noc = nocheF(p), alt = p > 0.7;
    astro.material.color.copy(cSol); astro.scale.setScalar(lerp(520, 330, nf)); astro.material.opacity = (alt ? 0.55 : 0.95) * (elv < 0 ? 0.0 : 1);
    astroN.scale.setScalar(lerp(120, 96, nf)); astroN.material.color.set(alt ? '#e8f0ff' : '#fffaf0'); astroN.material.opacity = elv < 0 ? 0 : 1;
    // luces puntuales: siguen lo que se mira
    foco.copy(cmir);
    const k = noc;
    const dist = camera.position.distanceTo(cmir);
    PL[0].position.set(foco.x - 6, foco.y + 11, foco.z + 6); PL[1].position.set(foco.x + 12, foco.y + 9, foco.z + 12); PL[2].position.set(camera.position.x, camera.position.y + 4, camera.position.z);
    PL[0].color.set('#ffb36b'); PL[1].color.set('#ffc890'); PL[2].color.set('#9fc4ff');
    PL[0].intensity = 650 * k; PL[1].intensity = 380 * k; PL[2].intensity = 120 * k;
    // descarga (p 0.65-0.71): la luz azul de cámara pasa a ser un reflector cálido sobre el lado visible del camión y PL[1] un contraluz que lo recorta del cielo (sin luces nuevas)
    const des = sstep(0.648, 0.662, p) * (1 - sstep(0.705, 0.725, p));
    if (des > 0) {
      PL[2].position.lerp(tmpQ.copy(camera.position).sub(foco).setY(0).setLength(13).add(foco).setY(foco.y + 7), des);
      PL[2].color.lerp(cPL.set('#ffcf9a'), des); PL[2].intensity = lerp(PL[2].intensity, 520, des);
      PL[1].color.lerp(cPL.set('#ff9a4a'), des); PL[1].intensity = lerp(PL[1].intensity, 1100, des);
    }
    NOCHE.ventana.emissiveIntensity = k * 1.2;
    if (post.setCalima) post.setCalima(Math.max(0, 1 - nocheF(p) * 1.6) * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, p * 1.1)))); haloPts.visible = k > 0.02; haloMat.opacity = k * 0.7;
    // sol / sombras siguen el foco
    sol.position.copy(foco).addScaledVector(dirSol, 170); sol.target.position.copy(foco);
    if (solF) { solF.position.copy(foco).addScaledVector(dirSol, 380); solF.target.position.copy(foco); solF.castShadow = quality.sombras; /* castShadow constante: cambiarlo recompila TODOS los materiales (tirón al caer la noche) */ if ((nCuadros % 3) === 0 && solF.intensity > 0.3) solF.shadow.needsUpdate = true; }
    conoMat.opacity = k * 0.2; conos.visible = k > 0.03; for (const b of balizas) { b.material.opacity = k * ((Math.sin(t * 3.2 + b.position.x) > 0.35) ? 0.95 : 0.12); } animarBanderas(t, p);
    sombraDin(dist);
    // a la noche las sombras de la luna se mantienen suaves; en el crepúsculo se apagan
    if (!movil && sol.castShadow !== undefined) { sol.castShadow = quality.sombras; sol.shadow.autoUpdate = sol.intensity > 0.45 * (solF ? CERCA : 1); }
    ambientacion(p, t, k);
    return k;
  }
  const quality = { sombras: !movil, particulas: ios || gama === 'baja' ? 0.6 : 1 };
  Object.defineProperty(calidad, 'particulas', { get: () => quality.particulas, enumerable: true });

  // ---- animación de procesos y efectos
  const dm = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(), sc = V(), ps = V();
  const velTramo = (f, p) => Math.abs(f(p + 0.003) - f(p - 0.003)) / 0.006;
  let blLuz = null; const tmpW = V();
  function blastFx(p, t, dt) {
    const bl = fx.actualizar({ p, t, dt, noche: nocheF(p), foco: cmir });
    mina.frente.visible = !(bl.u > 0);
    mina.escombro.scale.setScalar(Math.max(0.001, sstep(0.19, 0.208, p) * (1 - 0.82 * sstep(0.224, 0.232, p) - 0.18 * sstep(0.232, 0.244, p))));
    const dstl = document.getElementById('destello'); if (dstl) dstl.style.opacity = bl.flash > 0.01 ? bl.flash.toFixed(3) : '0';
    blLuz = bl.luz.i > 1 ? bl.luz : null; // la luz del fogonazo se aplica tras ambiente() para que no la pise
    return bl;
  }
  // emisores continuos de efectos.js (se llaman antes de fx.actualizar)
  function emisoresFx(p, t, est) {
    const vv = clamp(velTramo(uV0, p) * LA / 1900, 0, 1);
    for (let n = 0; n < 3; n++) {
      if (vv > 0.02 && p < 0.4) {
        const sN = n === 0 ? est.s0 : Math.max(-LCL + 1.5, est.s0 - n * (14 + 7 * clamp(est.s0 / 70)));
        muestraCA(sN, tmpP, tmpT); fx.estela(fx.id['vq' + n], tmpP, tmpT, vv, 1);
        fx.estelaDe(fx.id['esc' + n], vq[n].g, vv * 0.8, 0.9, 3.3, 0.6);
      }
    }
    const vb = clamp(velTramo(odoBig, p) / 900, 0, 1) * (1 - 0.92 * sstep(0.61, 0.645, p)); // de noche el polvo no brilla: tapaba las ruedas traseras con un velo beige
    if (vb > 0.02) { const yy = big.g.rotation.y, rv = p > 0.652 && p < 0.668 ? -1 : 1; tmpP.copy(big.g.position); tmpT.set(Math.sin(yy) * rv, 0, Math.cos(yy) * rv); fx.estela(fx.id.big, tmpP, tmpT, vb, 1.25); fx.estelaDe(fx.id.esc3, big.g, vb * 0.8, 1.0, 4.4, 1.5); }
    const vc = clamp(velTramo((x) => 190 * eio(rango(x, 0.935, 1.0)), p) / 900, 0, 1);
    if (vc > 0.02) { muestra(CD, LD, est.sC, tmpP, tmpT); fx.estela(fx.id.conc, tmpP, tmpT, vc, 1.2); fx.estelaDe(fx.id.esc4, conc.g, vc * 0.8, 1.0, 4.0, 1.5); }
    const sd = rango(p, 0.452, 0.49);
    if (sd > 0.02 && sd < 0.99) { tmpQ.set(-24, 5.8, 300.5); fx.fuente(fx.id.tolva, tmpQ, 1); }
    const sp = rango(p, 0.668, 0.696);
    if (sp > 0.02 && sp < 0.99) { big.g.updateMatrixWorld(true); tmpQ.set(0, 1.0, -10.2); big.g.localToWorld(tmpQ); tmpQ.y = 1.2; fx.fuente(fx.id.vuelco, tmpQ, Math.min(1, sp * 6) * Math.min(1, (1 - sp) * 6)); }
    const run = sstep(0.69, 0.72, p);
    if (run > 0.02) { proc.vivos.volante.getWorldPosition(tmpW); fx.chancadora(tmpW.x, tmpW.y + 1, tmpW.z, run); tmpW.y -= 2; fx.fuente(fx.id.chancado, tmpW, run * 0.6); }
  }
  const rBelt = new THREE.Vector3(); const bedP = new THREE.Vector3();
  function lluviaFx(p, t) {
    // etapa 1: del volquete a la tolva; etapa 2: de la cinta al camión; en la cinta
    const s1 = rango(p, 0.452, 0.484), s2 = rango(p, 0.460, 0.494);
    vq[0].cama.updateMatrixWorld(true);
    bedP.set(0, 0.5, 0.3); vq[0].cama.localToWorld(bedP);
    const ba = TRAS.cintaA, bb = TRAS.cintaB;
    for (let i = 0; i < NL1 + NL2 + NL3; i++) {
      const r = LL[i]; let vis = false;
      if (i < NL1) {
        const l = (s1 - r.t * 0.65) / 0.35;
        if (l > 0 && l < 1) {
          vis = true;
          ps.set(bedP.x + r.a.x * 1.6, bedP.y - 0.1 + r.a.y * 0.5, bedP.z + r.a.z * 1.2);
          ps.x += (TRAS.tolva.x + r.b.x * 5 - ps.x) * l; ps.z += (TRAS.tolva.z + r.b.z * 5 - ps.z) * l;
          ps.y += (6.2 + r.b.y * 0.8 - ps.y) * l - 4 * l * (1 - l) * -1.5 * 0 + 0; ps.y -= 0; ps.y += 2.6 * Math.sin(Math.PI * l) * 0.0;
          ps.y = lerp(bedP.y, 5.6 + r.b.y * 0.6, l * l) + 1.5 * Math.sin(Math.PI * l);
        }
      } else if (i < NL1 + NL2) {
        const ph = (s2 * 4 + r.t) % 1;
        if (s2 > 0.02 && s2 < 0.985) { vis = true; ps.set(lerp(bb.x - 1.0, bb.x + r.b.x * 1.2, ph), lerp(bb.y - 0.2, 2.8 + r.b.y * 0.5, ph * ph), lerp(bb.z, bb.z - 1.2 + r.b.z * 3.5, ph)); }
      } else {
        const ph = (s2 * 3 + r.t) % 1;
        if (s2 > 0.02 && s2 < 0.985) { vis = true; rBelt.lerpVectors(ba, bb, ph); ps.set(rBelt.x, rBelt.y + 0.35, rBelt.z + 0.05 * Math.sin(r.r * 9)); }
      }
      if (!vis) { dm.makeScale(0, 0, 0); lluvia.setMatrixAt(i, dm); continue; }
      eu.set(r.r + t * 2, r.r * 2, r.r * 3); q.setFromEuler(eu); sc.setScalar(r.s); dm.compose(ps, q, sc); lluvia.setMatrixAt(i, dm);
    }
    lluvia.instanceMatrix.needsUpdate = true;
    tras.nivel.scale.set(1, 0.4 + 0.9 * sstep(0.455, 0.48, p) * (1 - 0.55 * sstep(0.48, 0.5, p)), 1); tras.nivel.position.y = 4.72 + 0.72 * tras.nivel.scale.y;
    // plantas: mineral que cae del camión grande
    const spd = rango(p, 0.671, 0.692);
    big.g.updateMatrixWorld(true);
    bedP.set(0, 2.6, -8.6); big.g.localToWorld(bedP);
    for (let i = 0; i < 46; i++) {
      const r = LP[i]; const l = (spd * 1.15 - r.t * 0.7) / 0.3;
      if (l > 0 && l < 1) {
        ps.set(r.a.x * 2.2, 0, -8.6 - l * (2 + r.a.z * 1.2) - 0.4); big.g.localToWorld(ps); // cae por la trasera, sea cual sea el rumbo
        ps.y = lerp(bedP.y, 0.9 + r.a.y, l * l) + 1.0 * Math.sin(Math.PI * l);
        eu.set(r.r * 3 + t, r.r, r.r * 2); q.setFromEuler(eu); sc.setScalar(r.s); dm.compose(ps, q, sc); lluviaP.setMatrixAt(i, dm);
      } else { dm.makeScale(0, 0, 0); lluviaP.setMatrixAt(i, dm); }
    }
    lluviaP.instanceMatrix.needsUpdate = true;
  }
  let sB_last = 0;
  const base = proc.espumas.base;
  function procesoFx(p, t) {
    const run = sstep(0.69, 0.72, p);
    proc.vivos.molino.rotation.x = t * 0.9 * run; proc.vivos.volante.rotation.x = t * 3 * run;
    proc.vivos.puente.rotation.y = t * 0.22 * run; proc.vivos.celdas.forEach((c, i) => { c.pal.rotation.y = t * (1.6 + i * 0.2) * run; });
    for (let i = 0; i < base.length; i++) {
      const b = base[i]; const e = 0.8 + 0.25 * Math.sin(t * 2 + b[3]);
      sc.set(b[4] * e * (0.4 + 0.6 * run), b[4] * 0.85 * e * (0.4 + 0.6 * run), b[4] * e * (0.4 + 0.6 * run)); ps.set(b[0], b[1] + 0.18 * Math.sin(t * 1.7 + b[3] * 2) * run, b[2]);
      eu.set(b[3], b[3] * 2, 0); q.setFromEuler(eu); dm.compose(ps, q, sc); proc.espumas.mesh.setMatrixAt(i, dm);
    }
    proc.espumas.mesh.instanceMatrix.needsUpdate = true;
    const A = proc.cinta1.A, Bq = proc.cinta1.B;
    for (let i = 0; i < 26; i++) {
      const ph = (i / 26 + t * 0.07 * run) % 1; ps.lerpVectors(A, Bq, ph); ps.y += 0.45;
      eu.set(i, i * 2, 0); q.setFromEuler(eu); sc.setScalar(0.5 + (i % 3) * 0.2); dm.compose(ps, q, sc); cinta1.setMatrixAt(i, dm);
    }
    cinta1.instanceMatrix.needsUpdate = true;
    const cg = proc.cargador; cg.brazo.rotation.x = -0.15 - 0.3 * (0.5 + 0.5 * Math.sin(t * 0.8)); cg.balde.rotation.x = 0.3 * Math.sin(t * 0.8);
    cargadorMina(p, t);
    proc.pila.scale.setScalar(0.35 + 0.65 * sstep(0.8, 0.9, p));
  }
  // ---- SCOOP de la mina: entra al socavon, carga el escombro, sale en reversa, gira y descarga en el volquete 0
  const cmIn = new THREE.CatmullRomCurve3([[-4, -2], [3, -2.6], [8, -3.8], [10, -5.2], [10, -6.6]].map((a) => new THREE.Vector3(a[0], 0, a[1])), false, 'centripetal');
  const cmOut = new THREE.CatmullRomCurve3([[10, -1], [9.8, 2.2], [7.9, 4.8], [5.9, 7.2], [3.7, 9.2]].map((a) => new THREE.Vector3(a[0], 0, a[1])), false, 'centripetal');
  const cmTan = new THREE.Vector3(), cmPos = new THREE.Vector3();
  let cmOdo = 0, cmOdoPrev = null;
  function cargadorMina(p, t) {
    const c = cargMina, e1 = (a, b) => eio(rango(p, a, b));
    const uIn = e1(0.205, 0.222), uDig = e1(0.222, 0.232), uBack = e1(0.232, 0.244), uTurn = e1(0.244, 0.250), uOut = e1(0.250, 0.262), uDump = e1(0.262, 0.268), uRet = e1(0.272, 0.292);
    let x, z, yaw, odo;
    if (p < 0.222) { cmIn.getPointAt(uIn, cmPos); cmIn.getTangentAt(Math.min(0.999, Math.max(0.001, uIn)), cmTan); x = cmPos.x; z = cmPos.z; yaw = uIn < 0.001 ? Math.atan2(1, 0.08) : Math.atan2(cmTan.x, cmTan.z); odo = uIn * cmIn.getLength(); if (uIn < 0.001) { x = -4; z = -2; yaw = Math.atan2(1, 0.08); } }
    else if (p < 0.232) { x = 10; z = -6.6 - 0.9 * uDig * (1 - uDig * 0.0); yaw = Math.PI; odo = cmIn.getLength() + 0.9 * uDig; }
    else if (p < 0.244) { x = 10; z = -6.6 - 0.9 + (0.9 + 5.6) * uBack; yaw = Math.PI; odo = cmIn.getLength() + 0.9 - 5.6 * uBack; }
    else if (p < 0.250) { x = 10; z = -1; yaw = Math.PI * (1 - uTurn); odo = cmIn.getLength() + 0.9 - 5.6; }
    else if (p < 0.272) { cmOut.getPointAt(uOut, cmPos); x = cmPos.x; z = cmPos.z; cmOut.getTangentAt(Math.min(0.999, Math.max(0.001, uOut)), cmTan); yaw = uOut < 0.001 ? 0 : Math.atan2(cmTan.x, cmTan.z); odo = cmIn.getLength() - 4.7 + uOut * cmOut.getLength(); }
    else { const uu = 1 - uRet; cmOut.getPointAt(uu, cmPos); x = cmPos.x; z = cmPos.z; cmOut.getTangentAt(Math.min(0.999, Math.max(0.001, uu)), cmTan); yaw = Math.atan2(cmTan.x, cmTan.z); odo = cmIn.getLength() - 4.7 + uu * cmOut.getLength(); }
    // altura: terreno fuera, piso del socavon (60.2) dentro de la boca
    const hy = lerp(alturaTerreno(x, z), 60.2, sstep(-6.5, -8.2, z));
    c.g.position.set(x, hy - 0.02, z); c.g.rotation.y = yaw;
    // ruedas
    if (cmOdoPrev === null) cmOdoPrev = odo; const dOdo = odo - cmOdoPrev; cmOdoPrev = odo; cmOdo += dOdo; c.ruedas.forEach((w) => { w.g.rotation.x = cmOdo / ((w.r || 1.15) * 0.78); });
    // brazo y balde: viaje (bajo, balde plano), excavar (baja, empuja, recoge), llevar (alto, recogido), descargar (sube y vuelca)
    const lleno = sstep(0.0, 1, uDig) * (1 - uDump);
    let bra = -0.12, bal = 0.05;
    bra += (0.30) * uDig * (1 - sstep(0.55, 1.0, uDig)) - 0.5 * sstep(0.55, 1.0, uDig); bal += -0.75 * sstep(0.35, 0.8, uDig);
    if (p >= 0.232) { bra = -0.44; bal = -0.8; }
    if (p >= 0.262) { bra = -0.44 - 0.45 * uDump; bal = -0.8 + 1.75 * sstep(0.35, 1, uDump); }
    if (p >= 0.272) { bra = -0.89 + 0.77 * e1(0.272, 0.286); bal = 0.95 - 0.9 * e1(0.272, 0.286); }
    c.brazo.rotation.x = bra; c.balde.rotation.x = bal;
    c.carga.visible = lleno > 0.02; c.carga.scale.setScalar(Math.max(0.01, lleno));
  }
  const pesoBal = (p) => { const u = rango(p, 0.596, 0.628); return u >= 1 ? 31.2 : 31.2 * (u * u * (3 - 2 * u)) * (1 + 0.012 * Math.sin(u * 22) * (1 - u)); };
  const dlgBal = (p) => {
    const w = Math.min(31.2, pesoBal(p));
    if (p < 0.594) planta.setPantalla('0.00 TN', 'BALANZA · ILUSTRATIVO');
    else planta.setPantalla(w.toFixed(2) + ' TN', rango(p, 0.596, 0.628) >= 1 ? 'PESO REGISTRADO' : 'PESANDO…');
    planta.barrera.rotation.z = 1.35 * (eio(rango(p, 0.573, 0.587)) * (1 - eio(rango(p, 0.636, 0.65))));
  };

  // ---- interfaz (textos, contadores, riel, panel diagonal)
  const caps = Array.from(hist.querySelectorAll('.cap'));
  let hudCi_ = 0; const ranges = [[0, 0.1], [0.1, 0.268], [0.268, 0.412], [0.412, 0.548], [0.548, 0.692], [0.692, 0.848], [0.874, 1.01]];
  const nums = { vol: document.getElementById('n-vol'), cam: document.getElementById('n-cam'), tra: document.getElementById('n-tra'), pes: document.getElementById('n-pes'), pro: document.getElementById('n-pro'), ley: document.getElementById('n-ley'), con: document.getElementById('n-con') };
  const hudCap = document.getElementById('hud-cap'), diag = document.getElementById('diag'), rail = document.getElementById('rail');
  const nombres = [['Inicio', 'Start'], ['Voladura', 'Blasting'], ['Transporte', 'Transport'], ['Trasbordo', 'Transfer'], ['Llegada', 'Arrival'], ['Proceso', 'Process'], ['Concentrado', 'Concentrate']];
  const medio = ranges.map((r) => (r[0] + Math.min(r[1], 1)) / 2);
  const botones = nombres.map((n, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-t', n[0]); b.setAttribute('aria-label', n[0]);
    b.addEventListener('click', () => { const top = hist.getBoundingClientRect().top + window.scrollY; const alto = hist.offsetHeight - stage.offsetHeight; window.scrollTo({ top: top + alto * (i === 0 ? 0.002 : ranges[i][0] + 0.02), behavior: 'smooth' }); });
    rail.appendChild(b); return b;
  });
  let capAct = -1, lang = '';
  const filas = caps.map((c) => Array.from(c.querySelectorAll('.lect-lista li')));
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const set = (el, txt) => { if (el && el.textContent !== txt) el.textContent = txt; };
  const marcas = [null, [0.118, 0.152, PB], [0.272, 0.3, 0.385], [0.452, 0.466, 0.48], [0.585, 0.612, 0.662], [0.715, 0.76, 0.805], [0.88, 0.905, 0.94]];
  function hud(p, bl) {
    let ci = 0; for (let i = 0; i < ranges.length; i++) if (p >= ranges[i][0] && p < ranges[i][1]) { ci = i; break; } const hc = hudCi_; if (hc !== ci && hc < ranges.length && p >= ranges[hc][0] - 0.004 && p < ranges[hc][1] + 0.004) ci = hc; hudCi_ = ci;
    const entre = p >= 0.848 && p < 0.874; // bajo el panel diagonal
    const act = entre ? -2 : ci;
    if (act !== capAct) {
      capAct = act; caps.forEach((c, i) => { c.classList.toggle('on', i === act); });
      botones.forEach((b, i) => b.classList.toggle('on', i === (act === -2 ? 5 : act)));
      set(hudCap, String((act === -2 ? 6 : act + 1)).padStart(2, '0') + ' / 07');
    }
    const lg = document.documentElement.lang; if (lg !== lang) { lang = lg; botones.forEach((b, i) => { b.setAttribute('data-t', nombres[i][lg === 'en' ? 1 : 0]); b.setAttribute('aria-label', nombres[i][lg === 'en' ? 1 : 0]); }); }
    // filas de leyenda
    filas.forEach((fs, i) => { if (!marcas[i]) return; fs.forEach((li, k) => li.classList.toggle('hecho', p >= marcas[i][k])); });
    // contadores
    const lect1 = caps[1].querySelector('.lect');
    if (p < PB) { lect1.classList.add('cuenta'); const n = p > PB - 0.045 ? Math.max(1, 3 - Math.floor((p - (PB - 0.045)) / 0.015)) : 3; set(nums.vol, '0' + n); }
    else { lect1.classList.remove('cuenta'); set(nums.vol, fmt(1240 * sstep(0, 0.07, p - PB))); }
    set(nums.cam, fmt(60 * uV0(p)));
    set(nums.tra, (31.2 * rango(p, 0.452, 0.49)).toFixed(1));
    set(nums.pes, Math.min(31.2, pesoBal(p)).toFixed(1));
    set(nums.pro, fmt(300 * rango(p, 0.705, 0.845)));
    set(nums.ley, '2.9 % → ' + (2.9 + 23.1 * rango(p, 0.755, 0.84)).toFixed(1) + ' %');
    set(nums.con, Math.round(26 * rango(p, 0.876, 0.925)) + ' %');
    document.body.classList.toggle('noche', p > 0.64);
    // panel diagonal
    const q = rango(p, 0.838, 0.884); const x = -130 + 210 * (q < 0.5 ? 0.5 * Math.pow(2 * q, 1.6) : 1 - 0.5 * Math.pow(2 - 2 * q, 1.6));
    diag.style.transform = q <= 0 || q >= 1 ? 'translateX(-130%) skewX(-14deg)' : 'translateX(' + x.toFixed(2) + '%) skewX(-14deg)';
    if (q >= 1) diag.style.transform = 'translateX(120%) skewX(-14deg)';
    // desliza
    const ds = hist.querySelector('.desliza'); if (ds) ds.style.opacity = String(0.9 * (1 - sstep(0.012, 0.04, p)) * (p === p ? 1 : 0));
  }

  // ---- bucle principal
  let ritmo = 1, tPint = 0, piso_ = 0, perdido = false, perdidas = 0, pPrev = 0, objetivo = 0, pSuave = 0, visible = true, ultimo = performance.now(), t0 = ultimo, lentos = 0, subir_ = 0, recupT_ = 0, ema = 0.016;
  const dbg = /[?&]dbg=([0-9.]+)/.exec(location.search); let fijo = dbg ? parseFloat(dbg[1]) : null;
  function medir() {
    const r = hist.getBoundingClientRect(); const alto = hist.offsetHeight - stage.offsetHeight;
    objetivo = clamp(-r.top / alto);
  }
  let vw = 0, vh = 0;
  function tam() {
    const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
    if (w === vw && h === vh) return; vw = w; vh = h;
    renderer.setSize(w, h, false); post.setSize(w, h, pr); camera.aspect = w / h;
    camera.fov = lerp(66, 44, clamp((w / h - 0.5) / 1.1)); camera.updateProjectionMatrix();
    const k = h * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
    document.documentElement.style.setProperty('--hb', (document.querySelector('.barra')?.offsetHeight || 70) + 'px');
  }
  hist.classList.add('vivo'); document.body.classList.add('historia-viva');
  tam(); const vp = dir.viewportEstable(tam); vp.observar(stage); medir();
  addEventListener('scroll', medir, { passive: true });
  new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; if (!visible) { medir(); try { hud(clamp(objetivo), 0); } catch (_) {} } }, { rootMargin: '10% 0px' }).observe(hist);
  document.addEventListener('visibilitychange', () => { ultimo = performance.now(); });
  // pérdida de contexto WebGL (Safari/Android matan contextos por memoria o al volver de segundo plano): se pausa, three reconstruye al restaurar; si no vuelve en 8 s o se pierde 3 veces, versión estática
  let tPerdido = 0;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); perdido = true; if (++perdidas > 2) { fallo(); return; } clearTimeout(tPerdido); tPerdido = setTimeout(() => { if (perdido) fallo(); }, 8000); });
  canvas.addEventListener('webglcontextrestored', () => { clearTimeout(tPerdido); perdido = false; ultimo = performance.now(); vw = 0; tam(); });

  // con la cámara en marcha, si se pierden cuadros solo la escena baja de resolución (1 → .75 → .6); quieta vuelve al 100 %
  let tMov = -1e9, escM = 1, nMov = 0, nTarde = 0, limpias = 0;
  function escalaMov(dt) {
    nMov++; if (dt > 0.021) nTarde++;
    if (nMov < 24) return;
    if (nTarde >= 3) { limpias = 0; if (escM > 0.6) escM = escM > 0.8 && nTarde < 8 ? 0.75 : 0.6; }
    else if (!nTarde && ++limpias >= 25 && escM < 1) { limpias = 0; escM = escM < 0.7 ? 0.75 : 1; }
    nMov = nTarde = 0; post.setEscalaMov(escM);
  }
  const sAnt = V(); let primero = true; let nCuadros = 0; let cpuMs = 0, lentoMs = 0;
  function cuadro(now) {
    requestAnimationFrame(cuadro);
    if (document.hidden || !visible || perdido) { ultimo = now; window.__acupexMov = false; return; }
    if (ritmo && now - tPint < (ritmo === 2 ? 27 : 10)) return; // tope ~60 fps en todos los equipos (120 Hz con post duplicaria GPU/bateria); umbral 10 ms: a 90 Hz (11.1 ms) no salta por jitter. Antes: móvil máx. 60 fps aunque la pantalla sea de 90/120 Hz; ritmo 2 = 30 fps estables
    tPint = now;
    // celular que ni con la calidad al mínimo pasa de 8 cuadros por segundo durante 8 s seguidos: versión sin 3D
    const bruto = now - ultimo; lentoMs = bruto > 125 && bruto < 2000 ? lentoMs + bruto : 0;
    if (movil && !dbg && nCuadros > 30 && lentoMs > 8000) { perdido = true; fallo(); return; }
    const cpu0 = performance.now();
    const dt = Math.min(0.1, (now - ultimo) / 1000); ultimo = now; const t = (now - t0) / 1000; dtG = Math.max(0.004, dt);
    ema = ema * 0.94 + dt * 0.06;
    // con tope de 30 fps el dt normal es 33 ms: los umbrales se ajustan para no degradar de más (a 30 fps cuenta como «bien»)
    const LIM_LENTO = ritmo === 2 ? 0.041 : 0.026, LIM_SUBE = ritmo === 2 ? 0 : 0.0185, LIM_SUBEP = ritmo === 2 ? 0 : 0.0170;
    // suelo de calidad alcanzado y aun asi no llega a ~38 fps: tope fijo de 30 fps (cuadros parejos mejor que 40 irregulares)
    if (!dbg && ritmo < 2 && ema > 0.026 && pr <= PR_MIN + 0.01 && (post.nivel === 'bajo' || post.nivel === 'minimo') && nCuadros > 120) { if (++piso_ > 90) { ritmo = 2; piso_ = 0; ema = 0.0333; } } else piso_ = 0;
    // calidad adaptativa. Redimensionar el lienzo cuesta ~100 ms: en movimiento solo se toca si la escala de escena ya no alcanza
    const mov = now - tMov < 250;
    if (!dbg && mov && ritmo < 2 && nCuadros > 30) escalaMov(dt);
    else if (!dbg && !mov && escM === 1 && nCuadros > 90 && ema > 0.021) post.setEscalaMov(escM = 0.75); // equipo justo: listo antes del primer scroll
    if (!dbg && (!mov || (escM <= 0.6 && ema > 0.026))) {
      const nuevoPr = (v) => { pr = v; calidad.pr = v; renderer.setPixelRatio(pr); vw = 0; tam(); };
      if (ema > LIM_LENTO) { subirP_ = 0; lentos = Math.max(lentos, 0) + 1; subir_ = 0; if (lentos > (nCuadros < 240 ? 16 : 40)) { lentos = 0; if (sombraMap > 2048 && quality.sombras && !movil) { reducirSombra(); } else if (pr > PR_MIN + 0.01) { techoPr = Math.min(techoPr, pr - 0.25); nuevoPr(Math.max(PR_MIN, pr - 0.25)); } else if (post.nivel === 'alto' || post.nivel === 'medio') { post.setCalidad(post.nivel === 'alto' ? 'medio' : 'bajo'); } else if (quality.sombras && ema > 0.034) { quality.sombras = false; renderer.shadowMap.enabled = false; sol.castShadow = false; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); } else if (ema > 0.034) quality.particulas = 0.6; } }
      else { lentos = 0; if (ema < LIM_SUBE && pr >= techoPr - 0.01 && techoPr < PR_MAX) { if (++recupT_ > 600) { recupT_ = 0; techoPr = Math.min(PR_MAX, techoPr + 0.25); } } else recupT_ = 0; if (ema < LIM_SUBEP && pr >= techoPr - 0.01 && post.nivel !== postMax && nCuadros > 120) { if (++subirP_ > 480) { subirP_ = 0; post.setCalidad(post.nivel === 'bajo' ? 'medio' : 'alto'); } } else subirP_ = 0; if (ema < LIM_SUBE && pr < techoPr - 0.01) { if (++subir_ > 240) { subir_ = 0; nuevoPr(Math.min(techoPr, pr + 0.25)); } } else subir_ = 0; }
    }
    const sc = dir.scroll(objetivo, dt, primero, fijo); pSuave = sc.p; snapG = sc.snap; pPrev = pSuave;
    primero = false;
    if (fijo === null && (Math.abs(sc.vel) > 0.004 || Math.abs(objetivo - pSuave) > 0.002)) tMov = now;
    window.__acupexMov = now - tMov < 250; post.setMovimiento(window.__acupexMov);
    const p = clamp(pSuave);
    const est = vehiculos(p, t); sB_last = est.sB; if (planta.actualizar) planta.actualizar(p, t, post.nivel);
    emisoresFx(p, t, est);
    const bl = blastFx(p, t, dt);
    cmir.copy(dir.camara(p, dt, t, est, bl, bl));
    if (window.__acupex && window.__acupex.cam) { camera.position.fromArray(window.__acupex.cam.slice(0, 3)); cmir.fromArray(window.__acupex.cam.slice(3, 6)); camera.lookAt(cmir); }
    const k = ambiente(p, t);
    if (blLuz) { PL[0].position.set(blLuz.x, blLuz.y, blLuz.z); PL[0].color.set('#ffb060'); PL[0].intensity = Math.max(PL[0].intensity, blLuz.i); }
    { const cp = camera.position; const enT = cp.x > 5 && cp.x < 15 && cp.z < -8 && cp.z > -124 && cp.y < 67; /* lámpara de casco dentro de la galería: ilumina el trecho de adelante */ if (enT) { PL[2].position.set(cp.x, cp.y + 1.0, cp.z - 12); PL[2].color.set('#ffd9a8'); PL[2].intensity = Math.max(PL[2].intensity, 55); renderer.toneMappingExposure *= 1 - 0.2 * clamp((-8 - cp.z) / 10); } }
    // reencuadre: el sujeto se desplaza para no quedar tapado por la tarjeta de texto
    const w = vw, h = vh; const eo = dir.encuadre(p, w, h);
    camera.setViewOffset(w, h, eo.x, eo.y, w, h);
    dlgBal(p);
    lluviaFx(p, t);
    procesoFx(p, t);
    hud(p, bl);
    for (const n of clouds.children) { n.position.x += n.userData.v * dt * 1.6; if (n.position.x > 500) n.position.x = -420; n.children.forEach((c) => { c.material.opacity = 0.92 * (1 - 0.9 * nocheF(p)); }); }
    clouds.visible = false; nubS.visible = p < 0.72; if (nubS.visible) for (const n of nubS.children) { n.position.x += n.userData.v * dt * 1.4; if (n.position.x > 520) n.position.x = -460; n.material.opacity = 0.5 * (1 - 0.92 * nocheF(p)); n.material.color.copy(cSol).lerp(WHITE_, 0.7); }
    cpuMs = cpuMs * 0.9 + (performance.now() - cpu0) * 0.1;
    renderer.info.autoReset = false; renderer.info.reset(); const tr0 = performance.now(); post.setCapitulo(p); post.setDestello(bl.u > 0 ? 0.5 * Math.exp(-bl.tt * 2.5) : 0); post.render(dt); if (nCuadros < 4) { lg('frame ' + nCuadros + ' render ' + Math.round(performance.now() - tr0)); } nCuadros++; if (post.fallo && (nCuadros % 90) === 0 && postReint_ < 3) { postReint_++; console.warn('[3D] post en fallo, reintento ' + postReint_ + ':', String(post.ultimoError || '').slice(0, 300)); post.setCalidad(postReint_ > 1 ? 'bajo' : (movil ? 'medio' : 'alto')); }
  }
  let cargaV = 0; const carga = (v) => { cargaV = Math.max(cargaV, Math.min(1, v)); document.documentElement.style.setProperty('--carga', cargaV.toFixed(3)); }; // avance real de la precarga (lo lee la pantalla de apertura)
  const iniciar = () => { carga(1); if (iniciado) return; iniciado = true; lg('compilado progs ' + (renderer.info.programs ? renderer.info.programs.length : '?')); canvas.classList.add('listo'); document.dispatchEvent(new Event('acupex:listo')); requestAnimationFrame(cuadro); };
  let iniciado = false;
  // compila en dos tandas: lo visible (cap. 0) antes de mostrar; el resto, con todo visible, en idle sin bloquear (el recorrido es sincrono, luego se restauran los ocultos)
  const todoVisible = (fn) => { const ocultos = []; scene.traverse((o) => { if (!o.visible) { ocultos.push(o); o.visible = true; } }); let pr; try { pr = fn(); } finally { for (const o of ocultos) o.visible = false; } return pr; };
  // todo se compila y se calienta ANTES de mostrar (detras del cargador): asi el scroll no tiene tirones al llegar a cada capitulo
  const calentar = () => new Promise((fin) => {
    const rtW = new THREE.WebGLRenderTarget(64, 64); const hijos = scene.children.filter((o) => !o.isLight && !o.isCamera); let i = 0;
    const paso = () => {
      if (i >= hijos.length) { rtW.dispose(); fin(); return; }
      carga(0.56 + 0.42 * i / hijos.length);
      const t0 = performance.now(), prevAuto = renderer.shadowMap.autoUpdate, prevRT = renderer.getRenderTarget(), vis = hijos.map((o) => o.visible), fc = [];
      renderer.shadowMap.autoUpdate = !movil;
      try {
        while (i < hijos.length && performance.now() - t0 < 12) {
          const o = hijos[i++]; for (const h of hijos) h.visible = false; o.visible = true;
          o.traverse((q) => { if (q.frustumCulled) { q.frustumCulled = false; fc.push(q); } });
          renderer.setRenderTarget(rtW); renderer.render(scene, camera);
          for (const q of fc) q.frustumCulled = true; fc.length = 0;
        }
      } catch (e) { i = hijos.length; }
      hijos.forEach((o, k) => { o.visible = vis[k]; }); for (const q of fc) q.frustumCulled = true;
      renderer.setRenderTarget(prevRT); renderer.shadowMap.autoUpdate = prevAuto;
      setTimeout(paso, 2);
    };
    paso();
  });
  // compileAsync compila en paralelo sin bloquear el hilo principal (Chrome/Edge/Android); si no existe, compile sincrono
  const resto = async () => { await new Promise((r) => setTimeout(r, 0)); {
      const hijos = scene.children.filter((o) => !o.isLight && !o.isCamera); const orig = []; scene.traverse((q) => { orig.push([q, q.visible]); });
      for (let i = 0; i < hijos.length; i++) { try { hijos.forEach((o) => { o.visible = false; }); hijos[i].traverse((q) => { q.visible = true; }); if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); } catch (e) { } carga(0.06 + 0.5 * (i + 1) / hijos.length); await new Promise((r) => setTimeout(r, movil ? 24 : 0)); }
      for (const [q, v] of orig) q.visible = v; await post.compilar().catch(() => {}); } await calentar().catch(() => {}); window.__acupexCalentado = performance.now(); document.dispatchEvent(new Event('acupex:calentado')); lg('todo calentado'); };
  // fotos y modelos reales: solo después de calentar, para no retrasar el arranque
  document.addEventListener('acupex:calentado', () => { import('./fotos.js').then((m) => m.cargarFotos({ renderer, scene, camera, movil, gama })).catch(() => {}); }, { once: true });
  if (!movil) detallarTodo(scene);
  const tope = 3500;
  // Escritorio y móvil igual: se muestra apenas está compilada la portada (lo visible); el resto de capítulos se compila y se calienta enseguida en segundo plano (compileAsync + tandas), mientras el visitante lee la portada.
  Promise.race([post.compilar().catch(() => {}), new Promise((r) => setTimeout(r, tope))]).then(() => {
    // calienta el primer cuadro DETRAS del cargador (subida de texturas/geometria + mapa de sombra + enlace de programas): asi al mostrar ya no hay cuadro negro ni tiron de varios segundos
    const tp = performance.now(); const rtP = new THREE.WebGLRenderTarget(64, 64); const prevRT = renderer.getRenderTarget();
    try { renderer.setRenderTarget(rtP); renderer.render(scene, camera); } catch (e) { } renderer.setRenderTarget(prevRT); rtP.dispose(); lg('prerender rt ' + Math.round(performance.now() - tp));
    // y el cuadro REAL (post a resolucion final, MSAA, HDR): cada formato de destino compila su propio estado de GPU; sin esto los 3-4 primeros cuadros tras mostrar se quedaban en negro/tirones
    try { const t2 = performance.now(); post.setCapitulo(0); post.setDestello(0); post.render(0.016); post.render(0.016); lg('prerender post ' + Math.round(performance.now() - t2)); } catch (e) { }
    iniciar(); setTimeout(resto, movil ? 400 : 150); });
  window.__acupex = { dir, post, vq, cargMina, mina, big, conc, alt: alturaTerreno, fijar(p) { fijo = p; }, liberar() { fijo = null; }, scene, camera, renderer, quality, stats: () => ({ gama, gpu: gpuNombre, ritmo, perdidas, vis: visible, perd: perdido, tP: Math.round(tPint), ema, cpuMs, pr, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, sombraTris, sombraCasters: sombraN, sombraMap, escM }) };
}
