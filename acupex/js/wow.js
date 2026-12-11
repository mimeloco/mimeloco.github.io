// Capa «WOW» de la historia ACUPEX: apertura, transiciones, minimapa de ruta, microinteracciones, sonido opcional y cierre.
// Independiente de escena.js: solo LEE el DOM (clases .cap.on, #destello, posición del scroll) y nunca toca el scroll ni la cámara.
// Sin estilos en línea (CSP): todo con clases y propiedades CSSOM. Respeta prefers-reduced-motion.
const D = document, H = D.documentElement;
const RED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FINO = matchMedia('(hover:hover) and (pointer:fine)').matches;
const Q = (s, r = D) => r.querySelector(s), QA = (s, r = D) => Array.from(r.querySelectorAll(s));
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const en = () => H.lang === 'en';
const par = new URLSearchParams(location.search);
const SALTAR = par.has('dbg') || par.has('nowow') || (navigator.webdriver && !par.has('intro')); // pruebas automáticas: sin apertura
const STARTS = [0, 0.1, 0.268, 0.412, 0.548, 0.692, 0.874];
const NOMBRES = [['Inicio', 'Start'], ['Voladura', 'Blasting'], ['Transporte', 'Transport'], ['Trasbordo', 'Transfer'], ['Llegada', 'Arrival'], ['Proceso', 'Process'], ['Concentrado', 'Concentrate']];

function el(tag, cls, html) { const e = D.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

// ---------------------------------------------------------------- barra de progreso fina
function barraProgreso() {
  const b = el('div', 'wow-prog'); b.setAttribute('aria-hidden', 'true'); const i = el('i'); b.appendChild(i); D.body.appendChild(b);
  let pend = false;
  const act = () => { pend = false; const m = H.scrollHeight - innerHeight; i.style.transform = 'scaleX(' + (m > 0 ? clamp(scrollY / m) : 0).toFixed(4) + ')'; };
  addEventListener('scroll', () => { if (!pend) { pend = true; requestAnimationFrame(act); } }, { passive: true }); addEventListener('resize', act); act();
}

// ---------------------------------------------------------------- apertura cinematográfica
let introActiva = false, hizoVuelo = false;
// el logo de la intro «vuela» hasta la posición del título de la portada (solo transform/opacity y un cambio de relleno)
function vuelo(caja, dur) {
  const lg = Q('.wi-logo', caja), tx = Q('.wi-t', caja), gg = Q('.cap-hero .marca-gig'); if (!lg || !tx || !lg.animate) return;
  let ok = false;
  if (gg && getComputedStyle(gg).display !== 'none') {
    const r = D.createRange(); r.selectNodeContents(gg); const t = r.getBoundingClientRect(), o = tx.getBoundingClientRect();
    if (t.width > 20 && o.width > 20) {
      const dx = (t.left + t.width / 2) - (o.left + o.width / 2), dy = (t.top + t.height / 2) - (o.top + o.height / 2), k = t.width / o.width;
      lg.animate([{ transform: 'none' }, { transform: 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + k.toFixed(3) + ')' }], { duration: dur, easing: 'cubic-bezier(.65,0,.25,1)', fill: 'forwards' });
      tx.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur, easing: 'ease-in', fill: 'forwards' }); ok = true;
    }
  }
  if (!ok) lg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur, fill: 'forwards' });
}
function apertura() {
  if (!H.classList.contains('vivo') || RED || SALTAR || (location.hash.length > 1 && location.hash !== '#inicio')) { H.classList.add('wow-fin'); return Promise.resolve(); }
  return new Promise((fin) => {
    introActiva = true; const t0 = performance.now(); let listoT = 0, listo = H.classList.contains('escena-lista'), saliendo = false, y0 = scrollY;
    const caja = el('div', 'wow-intro'); caja.id = 'wow-intro'; caja.setAttribute('aria-hidden', 'true');
    caja.innerHTML = '<div class="wi-cuerpo"><div class="wi-sol"></div><svg class="wi-cerro" viewBox="0 0 400 200" preserveAspectRatio="xMidYMax slice"><path d="M0 130 L70 96 L130 118 L190 80 L260 112 L330 90 L400 120 V200 H0Z" fill="#2a2344"/><path d="M-20 170 L90 110 L170 140 L240 60 L310 100 L370 140 L430 160 V200 H-20Z" fill="#1b1830"/></svg>' +
      '<p class="wi-frase">' + (en() ? 'From the mine to the concentrate' : 'De la mina al concentrado') + '</p><i class="wi-linea"></i></div>' +
      '<div class="wi-logo"><img src="img/logo-acupex-oscuro.svg?v=8" alt="" width="560" height="177"><img class="wi-t" src="img/logo-acupex.svg?v=8" alt="" width="560" height="177"></div>';
    D.body.appendChild(caja); H.classList.add('wow-on');
    const salir = () => {
      if (saliendo) return; saliendo = true; caja.classList.add('salir'); removeEventListener('wheel', saltar); removeEventListener('touchstart', saltar); removeEventListener('keydown', saltar); removeEventListener('pointerdown', saltar); removeEventListener('scroll', saltarScroll);
      const dur = caja.classList.contains('rapida') ? 380 : 760; vuelo(caja, dur);
      setTimeout(() => { H.classList.add('wow-fin'); }, dur);
      setTimeout(() => { caja.remove(); introActiva = false; hizoVuelo = true; fin(); }, dur + 90);
    };
    const saltar = () => { caja.classList.add('rapida'); salir(); };
    const saltarScroll = () => { if (Math.abs(scrollY - y0) > 8) saltar(); };
    addEventListener('wheel', saltar, { passive: true }); addEventListener('touchstart', saltar, { passive: true }); addEventListener('keydown', saltar); addEventListener('pointerdown', saltar); addEventListener('scroll', saltarScroll, { passive: true });
    if (listo) caja.classList.add('go');
    const intentar = () => { if (saliendo) return; const t = performance.now() - t0; if (t > 10500 || (listo && t > 2200 && performance.now() - listoT > 1500)) salir(); else setTimeout(intentar, 80); };
    D.addEventListener('acupex:listo', () => { listo = true; listoT = performance.now(); caja.classList.add('go'); }, { once: true }); D.addEventListener('acupex:fallo', () => { H.classList.remove('wow-on'); caja.remove(); H.classList.add('wow-fin'); introActiva = false; saliendo = true; fin(); }, { once: true });
    setTimeout(intentar, 2200);
  });
}

// ---------------------------------------------------------------- títulos cinéticos (letras con desfase + máscara)
function cinetico(nodo) {
  if (!nodo || RED) return; if (nodo._wowT) { clearTimeout(nodo._wowT); if (nodo._wowH != null && nodo._wowL === H.lang) nodo.innerHTML = nodo._wowH; }
  const h0 = nodo.innerHTML, lang = H.lang; let n = 0;
  const rec = (padre) => {
    for (const c of Array.from(padre.childNodes)) {
      if (c.nodeType === 3) {
        const fr = D.createDocumentFragment();
        for (const parte of c.nodeValue.split(/(\s+)/)) {
          if (!parte) continue; if (/^\s+$/.test(parte)) { fr.appendChild(D.createTextNode(parte)); continue; }
          const w = el('span', 'wow-w'); for (const ch of parte) { const s = el('span', 'wow-c'); s.textContent = ch; s.style.setProperty('--d', Math.min(n * 16, 520) + 'ms'); n++; w.appendChild(s); } fr.appendChild(w);
        }
        padre.replaceChild(fr, c);
      } else if (c.nodeType === 1) rec(c);
    }
  };
  nodo.setAttribute('aria-label', nodo.textContent.replace(/\s+/g, ' ').trim()); rec(nodo); nodo.classList.add('wow-k'); nodo._wowH = h0; nodo._wowL = lang;
  nodo._wowT = setTimeout(() => { if (H.lang === lang) nodo.innerHTML = h0; nodo.classList.remove('wow-k'); nodo.removeAttribute('aria-label'); nodo._wowT = 0; nodo._wowH = null; }, 760 + Math.min(n * 16, 520));
}

// ---------------------------------------------------------------- historia
function historia() {
  const hist = Q('#inicio'), stage = Q('#escenario'), hud = Q('.hud'); if (!hist || !stage || !hud) return;
  const caps = QA('.cap', hist), destello = Q('#destello');
  let sonido = null, sonidoMod = null;
  const rail = Q('#rail');

  // ---- minimapa de ruta mina -> trasbordo -> planta -> concentrado
  const nav = el('nav', 'wow-mm'); nav.setAttribute('aria-label', 'Ruta del recorrido');
  const alto = 340, pad = 12, ys = STARTS.map((_, i) => pad + i * (alto - 2 * pad) / 6);
  let svg = '<svg class="wm-svg" viewBox="0 0 24 ' + alto + '" aria-hidden="true" focusable="false"><rect class="wm-via" x="8" y="0" width="8" height="' + alto + '" rx="4"/><line class="wm-eje" x1="12" y1="' + ys[0] + '" x2="12" y2="' + ys[6] + '"/><line class="wm-hecho" x1="12" y1="' + ys[0] + '" x2="12" y2="' + ys[6] + '" pathLength="1"/>';
  ys.forEach((y, i) => { svg += '<circle class="wm-n" data-i="' + i + '" cx="12" cy="' + y + '" r="4.2"/>'; });
  svg += '<g class="wm-camion" transform="translate(12 ' + ys[0] + ')"><rect x="-4.6" y="-8" width="9.2" height="10" rx="1.6"/><rect class="cab" x="-4.6" y="2.2" width="9.2" height="5.4" rx="1.6"/><circle cx="-5" cy="-3" r="1.4"/><circle cx="5" cy="-3" r="1.4"/><circle cx="-5" cy="4" r="1.4"/><circle cx="5" cy="4" r="1.4"/></g></svg>';
  nav.innerHTML = svg; const sv = Q('.wm-svg', nav);
  const botMM = ys.map((y, i) => {
    const b = el('button', 'wm-b'); b.type = 'button'; b.setAttribute('data-t', NOMBRES[i][0]); b.setAttribute('aria-label', NOMBRES[i][0]); b.setAttribute('data-p', String(i));
    b.style.top = (y / alto * 100).toFixed(3) + '%'; nav.appendChild(b); return b;
  });
  hud.appendChild(nav); H.classList.add('wow'); if (rail) rail.classList.add('wow-oculto');
  const camion = Q('.wm-camion', nav), hecho = Q('.wm-hecho', nav), nodosMM = QA('.wm-n', nav);
  const irA = (i) => {
    const top = hist.getBoundingClientRect().top + scrollY, h = hist.offsetHeight - stage.offsetHeight;
    scrollTo({ top: top + h * (i === 0 ? 0.002 : STARTS[i] + 0.02), behavior: RED ? 'auto' : 'smooth' });
  };
  botMM.forEach((b, i) => b.addEventListener('click', () => { if (sonido && sonido.activo) sonido.setVelocidad(0.02); irA(i); }));
  let langAnt = '';
  const etiquetas = () => { if (langAnt === H.lang) return; langAnt = H.lang; botMM.forEach((b, i) => { const t = NOMBRES[i][en() ? 1 : 0]; b.setAttribute('data-t', t); b.setAttribute('aria-label', t); }); nav.setAttribute('aria-label', en() ? 'Journey route' : 'Ruta del recorrido'); const c = Q('.wow-cifras'); if (c) c.setAttribute('aria-label', en() ? 'Key figures' : 'Cifras'); };

  // ---- barrido diagonal, flash y golpe
  const barrido = el('div', 'wow-barrido'); barrido.setAttribute('aria-hidden', 'true'); hud.appendChild(barrido);
  const flash = el('div', 'wow-flash'); flash.setAttribute('aria-hidden', 'true'); hud.appendChild(flash);
  const reinicia = (n, cls) => { n.classList.remove(cls); void n.offsetWidth; n.classList.add(cls); };
  const bFlash = () => { if (RED) return; reinicia(flash, 'on'); reinicia(hud, 'wow-golpe'); const lec = Q('#n-vol'); if (lec) reinicia(lec, 'wow-pum'); };
  let ultimaVib = 0;
  const vibra = () => { if (RED || !navigator.vibrate || performance.now() - ultimaVib < 4000) return; ultimaVib = performance.now(); try { navigator.vibrate([40, 30, 70]); } catch (e) { /* sin permiso */ } };

  // ---- cifras de confianza en el último capítulo (datos ya publicados en el sitio)
  const capFin = caps[6], cardFin = capFin && Q('.cap-card', capFin); let cifras = [];
  if (cardFin) {
    const ul = el('ul', 'wow-cifras'); ul.setAttribute('aria-label', 'Cifras');
    const datos = [[300, 'TN por día', 'TN per day', 'TN/día', 'TN/day'], [7, 'etapas a la vista', 'stages in view', 'etapas', 'stages'], [6, 'pasos para empezar', 'steps to start', 'pasos', 'steps']];
    datos.forEach((d) => { const li = el('li'); li.innerHTML = '<b class="n" data-v="' + d[0] + '">0</b><span class="l" data-es="' + d[1] + '" data-e="' + d[2] + '"></span><span class="c" data-es="' + d[3] + '" data-e="' + d[4] + '"></span>'; ul.appendChild(li); });
    const acc = Q('.acciones', cardFin); cardFin.insertBefore(ul, acc); cifras = QA('.n', ul);
  }
  const textoCifras = () => QA('.wow-cifras span').forEach((s) => { s.textContent = s.getAttribute(en() ? 'data-e' : 'data-es'); });
  textoCifras();
  let cuenta = 0;
  const rueda = (arriba) => {
    cancelAnimationFrame(cuenta); if (!arriba || RED) { cifras.forEach((c) => { c.textContent = arriba ? c.dataset.v : '0'; }); return; }
    const t0 = performance.now(); const f = (now) => { const u = clamp((now - t0) / 1300), e = 1 - Math.pow(1 - u, 4); cifras.forEach((c) => { c.textContent = Math.round(+c.dataset.v * e); }); if (u < 1) cuenta = requestAnimationFrame(f); }; cuenta = requestAnimationFrame(f);
  };

  // ---- confeti de cobre muy sutil al llegar al CTA
  let cv = null, cx = null, parts = [], rafC = 0, ultConf = -1e9;
  const confeti = () => {
    if (RED || performance.now() - ultConf < 12000) return; ultConf = performance.now();
    if (!cv) { cv = el('canvas', 'wow-conf'); cv.setAttribute('aria-hidden', 'true'); hud.appendChild(cv); cx = cv.getContext('2d'); }
    const w = (cv.width = hud.clientWidth), h = (cv.height = hud.clientHeight), n = matchMedia('(max-width:759px)').matches ? 34 : 60; const cols = ['#d9631e', '#f0a45f', '#ffd9a0', '#b0561f'];
    parts = Array.from({ length: n }, () => ({ x: w * (0.15 + Math.random() * 0.7), y: h * 0.62, vx: (Math.random() - 0.5) * 5, vy: -(3 + Math.random() * 6), r: 2 + Math.random() * 2.6, a: Math.random() * 6, va: (Math.random() - 0.5) * 0.3, c: cols[(Math.random() * 4) | 0], v: 1 }));
    const t0 = performance.now(); cancelAnimationFrame(rafC);
    const f = (now) => { const u = (now - t0) / 2600; cx.clearRect(0, 0, w, h); if (u >= 1) return; for (const p of parts) { p.vy += 0.16; p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.a += p.va; cx.globalAlpha = 0.85 * (1 - u); cx.fillStyle = p.c; cx.save(); cx.translate(p.x, p.y); cx.rotate(p.a); cx.fillRect(-p.r, -p.r * 0.5, p.r * 2, p.r); cx.restore(); } rafC = requestAnimationFrame(f); }; rafC = requestAnimationFrame(f);
  };

  // ---- botón de sonido (apagado por defecto; se recuerda solo en la sesión)
  const bs = el('button', 'wow-snd'); bs.type = 'button'; bs.setAttribute('aria-pressed', 'false');
  bs.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path class="alt" d="M4 9h4l5-4v14l-5-4H4z"/><path class="on" d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/><path class="off" d="M16 9.5l5 5M21 9.5l-5 5"/></svg><span class="tt" role="tooltip"></span>';
  hud.appendChild(bs); const tt = Q('.tt', bs);
  const textoSnd = () => { const on = sonido && sonido.activo; const t = on ? (en() ? 'Sound on' : 'Sonido activado') : (en() ? 'Turn on sound' : 'Activar sonido'); bs.setAttribute('aria-label', t); tt.textContent = t; bs.setAttribute('aria-pressed', on ? 'true' : 'false'); bs.classList.toggle('activo', !!on); };
  textoSnd();
  const cargarSonido = async () => { if (sonido) return sonido; sonidoMod = await import('./sonido.js'); sonido = sonidoMod.crearSonido(); return sonido; };
  const alternar = async () => {
    const s = await cargarSonido();
    if (s.activo) { s.apagar(); try { sessionStorage.setItem('acupex_snd', '0'); } catch (e) { /* privado */ } } else { if (!s.activar()) { bs.disabled = true; return; } s.setCapitulo(capAct); s.setFuera(fueraHist); try { sessionStorage.setItem('acupex_snd', '1'); } catch (e) { /* privado */ } }
    textoSnd();
  };
  bs.addEventListener('click', alternar);
  D.addEventListener('visibilitychange', () => { if (!sonido) return; if (D.hidden) sonido.pausa(); else sonido.reanudar(); });
  try { if (sessionStorage.getItem('acupex_snd') === '1') { const primero = () => { removeEventListener('pointerdown', primero); removeEventListener('keydown', primero); cargarSonido().then((s) => { if (s.activar()) { s.setCapitulo(capAct); s.setFuera(fueraHist); textoSnd(); } }); }; addEventListener('pointerdown', primero, { once: true }); addEventListener('keydown', primero, { once: true }); } } catch (e) { /* privado */ }

  // ---- capítulo activo (observa las clases que ya pone escena.js)
  let capAct = -1, fueraHist = false;
  const indice = () => { const i = caps.findIndex((c) => c.classList.contains('on')); return i; };
  const alCambiar = () => {
    const i = indice(); if (i === capAct) return; const prev = capAct; capAct = i;
    nodosMM.forEach((n, k) => n.classList.toggle('on', k === i)); botMM.forEach((b, k) => { if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    if (sonido) sonido.setCapitulo(i);
    if (i < 0) return;
    if (introActiva) return; // la apertura dispara el título del primer capítulo
    if (prev >= 0 && !RED) { barrido.classList.toggle('az', D.body.classList.contains('noche')); reinicia(barrido, 'on'); }
    cinetico(Q('h1,h2', caps[i]));
    if (i === 6) { rueda(true); confeti(); capFin.classList.add('wow-cta'); } else if (prev === 6 || prev < 0) { rueda(false); capFin && capFin.classList.remove('wow-cta'); }
  };
  new MutationObserver(alCambiar).observe(hist, { subtree: true, attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => { etiquetas(); textoSnd(); textoCifras(); }).observe(H, { attributes: true, attributeFilter: ['lang'] });
  new IntersectionObserver((e) => { fueraHist = !e[0].isIntersecting; if (sonido) sonido.setFuera(fueraHist); }, { rootMargin: '-10% 0px' }).observe(hist);
  etiquetas();
  apertura.hecha.then(() => { capAct = -2; alCambiar(); if (!hizoVuelo) cinetico(Q('.marca-gig', hist)); });

  // ---- el KPI «26 % Cu» se funde en una pila de cobre brillante con un destello puntual
  const lectF = capFin && Q('.lect', capFin), nCon = Q('#n-con');
  if (lectF && nCon) {
    const pila = el('div', 'wow-pila'); pila.setAttribute('aria-hidden', 'true');
    pila.innerHTML = '<svg viewBox="0 0 64 44" focusable="false"><defs><linearGradient id="wpg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd9a0"/><stop offset=".45" stop-color="#e8873a"/><stop offset="1" stop-color="#8f3f10"/></linearGradient></defs><path d="M2 42 L14 24 L22 28 L34 8 L44 22 L52 18 L62 42Z" fill="url(#wpg)"/><path d="M34 8 L44 22 L40 24 L30 16Z" fill="#fff" fill-opacity=".35"/></svg><i class="gl"></i>';
    lectF.appendChild(pila);
    new MutationObserver(() => { const on = /^26/.test(nCon.textContent); if (on !== pila.classList.contains('on')) { pila.classList.toggle('on', on); if (on && sonido && sonido.activo) sonido.metal(); } }).observe(nCon, { childList: true, characterData: true, subtree: true });
  }

  // ---- parallax con giroscopio en móvil (Android directo; iOS solo si el usuario concede el permiso al tocar el botón de sonido)
  if (matchMedia('(pointer:coarse)').matches && !RED && 'DeviceOrientationEvent' in window) {
    let gx = 0, gy = 0, tx = 0, ty = 0, b0 = null, on = false;
    const ori = (e) => { if (e.gamma == null || e.beta == null) return; if (b0 == null) b0 = e.beta; b0 += (e.beta - b0) * 0.01; tx = clamp(e.gamma / 20, -1, 1); ty = clamp((e.beta - b0) / 20, -1, 1); };
    const lazo = () => { requestAnimationFrame(lazo); gx += (tx - gx) * 0.12; gy += (ty - gy) * 0.12; if (Math.abs(tx - gx) + Math.abs(ty - gy) > 0.002) { hud.style.setProperty('--mx', gx.toFixed(3)); hud.style.setProperty('--my', gy.toFixed(3)); } };
    const iniciarG = () => { if (on) return; on = true; H.classList.add('wow-gyro'); addEventListener('deviceorientation', ori, { passive: true }); requestAnimationFrame(lazo); };
    const DO = window.DeviceOrientationEvent;
    if (typeof DO.requestPermission !== 'function') iniciarG();
    else bs.addEventListener('click', () => { DO.requestPermission().then((r) => { if (r === 'granted') iniciarG(); }).catch(() => { /* sin permiso: no pasa nada */ }); }, { once: true });
  }

  // ---- bucle ligero: progreso, camioncito, voladura y velocidad para el sonido
  let primeraVez = true, pObj = 0, pCam = 0, pPrev = 0, tPrev = performance.now(), vel = 0, armado = true, reversa = false;
  const medir = () => { const h = hist.offsetHeight - stage.offsetHeight; pObj = h > 0 ? clamp(-hist.getBoundingClientRect().top / h) : 0; };
  addEventListener('scroll', medir, { passive: true }); addEventListener('resize', medir); medir(); pCam = pObj; pPrev = pObj;
  const yDe = (p) => { let k = 0; for (let i = 0; i < 6; i++) if (p >= STARTS[i]) k = i; const a = STARTS[k], b = k < 5 ? STARTS[k + 1] : (k === 5 ? STARTS[6] : 1); const u = k === 6 ? clamp((p - STARTS[6]) / 0.126) : clamp((p - a) / (b - a)); return k === 6 ? ys[6] : ys[k] + (ys[k + 1] - ys[k]) * u; };
  function bucle(now) {
    requestAnimationFrame(bucle); const dt = Math.max(0.001, Math.min(0.1, (now - tPrev) / 1000)); tPrev = now;
    pCam += (pObj - pCam) * Math.min(1, dt * 7);
    if (Math.abs(pObj - pCam) > 0.0002 || primeraVez) {
      const y = yDe(pCam); camion.setAttribute('transform', 'translate(12 ' + y.toFixed(2) + ')'); hecho.style.strokeDashoffset = (1 - clamp((y - ys[0]) / (ys[6] - ys[0]))).toFixed(4); primeraVez = false;
    }
    vel += ((Math.abs(pCam - pPrev) / dt) - vel) * Math.min(1, dt * 6); pPrev = pCam;
    if (sonido && sonido.activo) { sonido.setVelocidad(vel); const r = pCam > 0.44 && pCam < 0.505; if (r !== reversa) { reversa = r; sonido.setReversa(r); } }
    if (destello && pCam > 0.15 && pCam < 0.3) {
      const o = parseFloat(destello.style.opacity) || 0;
      if (armado && o > 0.45) { armado = false; bFlash(); vibra(); if (sonido) sonido.voladura(); } else if (!armado && o < 0.06) armado = true;
    }
  }
  requestAnimationFrame(bucle);

  // ---- micro-interacciones solo de escritorio con puntero fino
  if (FINO && !RED) {
    H.classList.add('wow-fino');
    const cur = el('div', 'wow-cur'); cur.setAttribute('aria-hidden', 'true'); D.body.appendChild(cur);
    let mx = -100, my = -100, cx2 = -100, cy2 = -100, esc = 1, visible = false, mag = [], pend = false;
    const sobre = 'a,button,summary,[role=button],.btn';
    addEventListener('pointermove', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return; mx = e.clientX; my = e.clientY; if (!visible) { visible = true; cur.classList.add('v'); cx2 = mx; cy2 = my; }
      const t = e.target.closest && e.target.closest(sobre); cur.classList.toggle('grande', !!t);
      if (!pend) { pend = true; requestAnimationFrame(() => { pend = false; const r = hud.getBoundingClientRect(); const nx = clamp(((mx - r.left) / r.width) * 2 - 1, -1, 1), ny = clamp(((my - r.top) / r.height) * 2 - 1, -1, 1); hud.style.setProperty('--mx', nx.toFixed(3)); hud.style.setProperty('--my', ny.toFixed(3));
        mag = QA('.cap.on .btn, .wow-snd', hud); for (const b of mag) { const q = b.getBoundingClientRect(), dx = mx - (q.left + q.width / 2), dy = my - (q.top + q.height / 2), d = Math.hypot(dx, dy); if (d < 96) { b.style.translate = clamp(dx * 0.16, -6, 6).toFixed(1) + 'px ' + clamp(dy * 0.22, -5, 5).toFixed(1) + 'px'; } else if (b.style.translate) b.style.translate = ''; } }); }
    }, { passive: true });
    D.addEventListener('pointerleave', () => { visible = false; cur.classList.remove('v'); });
    const loopCur = () => { requestAnimationFrame(loopCur); if (!visible) return; cx2 += (mx - cx2) * 0.22; cy2 += (my - cy2) * 0.22; cur.style.transform = 'translate3d(' + (cx2 - 17).toFixed(1) + 'px,' + (cy2 - 17).toFixed(1) + 'px,0)'; };
    requestAnimationFrame(loopCur);
  }
}
apertura.hecha = null;

// ---------------------------------------------------------------- transición a las secciones normales
function revelar() {
  if (RED || !('IntersectionObserver' in window)) return;
  const bloques = QA('main > .bloque').slice(0, 2); const items = bloques.flatMap((b) => QA('.wrap > *', b)); items.forEach((n) => n.classList.add('wow-rev'));
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('wow-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
  items.forEach((n, i) => { n.style.setProperty('--r', (i % 4) * 70 + 'ms'); io.observe(n); });
  setTimeout(() => items.forEach((n) => n.classList.add('wow-in')), 12000); // red de seguridad: nada queda oculto
}

function iniciar() {
  barraProgreso();
  apertura.hecha = apertura();
  if (H.classList.contains('vivo')) { try { historia(); } catch (e) { console.warn('wow', e); } }
  revelar();
}
if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', iniciar, { once: true }); else iniciar();
