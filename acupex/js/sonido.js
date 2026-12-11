// Sonido de la historia ACUPEX: todo generado con WebAudio (sin archivos). APAGADO por defecto; solo nace tras un clic del usuario.
// API: crearSonido() -> { activar(), apagar(), pausa(), reanudar(), setCapitulo(i), setVelocidad(v), setReversa(b), voladura(), get activo }
// Volumen general bajo (0.32). Cada capa tiene su ganancia objetivo por capítulo y llega con fundidos (setTargetAtTime).
export function crearSonido() {
  let ctx = null, maestro = null, activo = false, cap = -1, vel = 0, reversa = false, tBip = 0, fuera = false;
  const g = {}; let motor = null, bipOsc = null, bipGan = null, ruidoBuf = null, marron = null;

  function buffers() {
    const n = ctx.sampleRate * 2;
    ruidoBuf = ctx.createBuffer(1, n, ctx.sampleRate); const a = ruidoBuf.getChannelData(0); for (let i = 0; i < n; i++) a[i] = Math.random() * 2 - 1;
    marron = ctx.createBuffer(1, n, ctx.sampleRate); const b = marron.getChannelData(0); let u = 0; for (let i = 0; i < n; i++) { u = (u + 0.02 * a[i]) / 1.02; b[i] = u * 3.5; }
  }
  const fuente = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
  const capa = (nombre, v = 0) => { const x = ctx.createGain(); x.gain.value = v; x.connect(maestro); g[nombre] = x; return x; };

  function construir() {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    ctx = new AC(); buffers();
    maestro = ctx.createGain(); maestro.gain.value = 0; const lim = ctx.createDynamicsCompressor(); maestro.connect(lim); lim.connect(ctx.destination);
    // viento: ruido blanco filtrado, con barrido lento
    const vi = capa('viento'); const fv = ctx.createBiquadFilter(); fv.type = 'bandpass'; fv.frequency.value = 520; fv.Q.value = 0.6; fuente(ruidoBuf).connect(fv); fv.connect(vi);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.11; const lg = ctx.createGain(); lg.gain.value = 260; lfo.connect(lg); lg.connect(fv.frequency); lfo.start();
    // ambiente de mina: retumbo grave
    const mi = capa('mina'); const fm = ctx.createBiquadFilter(); fm.type = 'lowpass'; fm.frequency.value = 140; fuente(marron).connect(fm); fm.connect(mi);
    // motor diésel: dos dientes de sierra graves con temblor de cilindros
    const mo = capa('motor'); const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 260; fl.Q.value = 2;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 48; const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 97; o2.detune.value = 9;
    const trem = ctx.createGain(); trem.gain.value = 0.7; const tl = ctx.createOscillator(); tl.frequency.value = 14; const tg = ctx.createGain(); tg.gain.value = 0.3; tl.connect(tg); tg.connect(trem.gain);
    o1.connect(trem); o2.connect(trem); trem.connect(fl); fl.connect(mo); o1.start(); o2.start(); tl.start(); motor = { o1, o2, fl, tl };
    // zumbido de planta: 100 Hz + armónico + ruido suave
    const pl = capa('planta'); const p1 = ctx.createOscillator(); p1.frequency.value = 100; const p2 = ctx.createOscillator(); p2.frequency.value = 150.4; p2.type = 'triangle';
    const pg = ctx.createGain(); pg.gain.value = 0.5; p1.connect(pg); p2.connect(pg); pg.connect(pl); p1.start(); p2.start();
    const fp = ctx.createBiquadFilter(); fp.type = 'bandpass'; fp.frequency.value = 900; fp.Q.value = 0.8; const pn = ctx.createGain(); pn.gain.value = 0.35; fuente(ruidoBuf).connect(fp); fp.connect(pn); pn.connect(pl);
    // alarma de reversa: un oscilador cuadrado con puerta
    bipOsc = ctx.createOscillator(); bipOsc.type = 'square'; bipOsc.frequency.value = 1000; bipGan = ctx.createGain(); bipGan.gain.value = 0; const fb = ctx.createBiquadFilter(); fb.type = 'bandpass'; fb.frequency.value = 1000; fb.Q.value = 1.2;
    bipOsc.connect(bipGan); bipGan.connect(fb); fb.connect(maestro); bipOsc.start();
    g.viento.gain.value = 0; return true;
  }

  const suave = (p, v, t = 0.8) => p.setTargetAtTime(v, ctx.currentTime, t);
  // mezcla por capítulo: [viento, mina, planta]
  const MEZCLA = [[0.30, 0.00, 0], [0.18, 0.55, 0], [0.30, 0.18, 0], [0.16, 0.12, 0], [0.12, 0, 0.30], [0.05, 0, 0.55], [0.08, 0, 0.30]];
  function mezcla() {
    if (!ctx) return; const m = fuera || cap < 0 ? [0, 0, 0] : MEZCLA[Math.min(cap, 6)];
    suave(g.viento.gain, m[0] * 0.5); suave(g.mina.gain, m[1] * 0.8); suave(g.planta.gain, m[2] * 0.35);
    const rodando = !fuera && cap >= 1 && cap <= 3 ? Math.min(1, vel * 55) : 0; // vel = cambio de progreso por segundo
    suave(g.motor.gain, 0.05 + 0.18 * rodando * (cap >= 0 ? 1 : 0) * (cap >= 1 && cap <= 3 ? 1 : 0), 0.25);
    suave(motor.o1.frequency, 44 + 40 * rodando, 0.2); suave(motor.o2.frequency, 88 + 80 * rodando, 0.2); suave(motor.fl.frequency, 210 + 380 * rodando, 0.25); suave(motor.tl.frequency, 9 + 14 * rodando, 0.3);
  }

  function ciclo() { // alarma de reversa: pitido 0.28 s cada 0.9 s
    if (!ctx || !activo) return; const ahora = ctx.currentTime;
    if (reversa && !fuera && ahora >= tBip) { bipGan.gain.cancelScheduledValues(ahora); bipGan.gain.setValueAtTime(0, ahora); bipGan.gain.linearRampToValueAtTime(0.07, ahora + 0.015); bipGan.gain.setValueAtTime(0.07, ahora + 0.26); bipGan.gain.linearRampToValueAtTime(0, ahora + 0.29); tBip = ahora + 0.9; }
  }
  let reloj = 0;

  return {
    get activo() { return activo; },
    activar() {
      if (activo) return true; if (!ctx && !construir()) return false;
      if (ctx.state === 'suspended') ctx.resume(); activo = true; suave(maestro.gain, 0.32, 0.6); mezcla(); clearInterval(reloj); reloj = setInterval(ciclo, 60); return true;
    },
    apagar() { if (!ctx) { activo = false; return; } activo = false; clearInterval(reloj); suave(maestro.gain, 0, 0.15); setTimeout(() => { if (!activo && ctx && ctx.state === 'running') ctx.suspend(); }, 700); },
    pausa() { if (ctx && activo) { suave(maestro.gain, 0, 0.05); setTimeout(() => { if (ctx && document.hidden) ctx.suspend(); }, 150); } },
    reanudar() { if (ctx && activo) { ctx.resume(); suave(maestro.gain, 0.32, 0.4); } },
    setCapitulo(i) { cap = i; mezcla(); },
    setFuera(b) { fuera = !!b; mezcla(); },
    setVelocidad(v) { vel = v; if (ctx && activo) mezcla(); },
    setReversa(b) { reversa = !!b; },
    metal() { // golpe metálico corto al formarse la pila de cobre
      if (!ctx || !activo || fuera) return; const t = ctx.currentTime;
      for (const [f, v] of [[880, 0.22], [1318, 0.14], [2093, 0.08]]) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; const gg = ctx.createGain(); gg.gain.setValueAtTime(0, t); gg.gain.linearRampToValueAtTime(v, t + 0.005); gg.gain.exponentialRampToValueAtTime(0.001, t + 1.1); o.connect(gg); gg.connect(maestro); o.start(t); o.stop(t + 1.2); }
    },
    voladura() { // graves + ruido filtrado, sincronizado con el destello
      if (!ctx || !activo || fuera) return; const t = ctx.currentTime;
      const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.setValueAtTime(70, t); sub.frequency.exponentialRampToValueAtTime(26, t + 1.6);
      const sg = ctx.createGain(); sg.gain.setValueAtTime(0, t); sg.gain.linearRampToValueAtTime(0.9, t + 0.02); sg.gain.exponentialRampToValueAtTime(0.001, t + 2.2); sub.connect(sg); sg.connect(maestro); sub.start(t); sub.stop(t + 2.3);
      const rs = ctx.createBufferSource(); rs.buffer = ruidoBuf; const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.setValueAtTime(2600, t); rf.frequency.exponentialRampToValueAtTime(90, t + 1.8);
      const rg = ctx.createGain(); rg.gain.setValueAtTime(0, t); rg.gain.linearRampToValueAtTime(0.8, t + 0.01); rg.gain.exponentialRampToValueAtTime(0.001, t + 2.4); rs.connect(rf); rf.connect(rg); rg.connect(maestro); rs.start(t); rs.stop(t + 2.5);
    }
  };
}
