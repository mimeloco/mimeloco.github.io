// Lógica pura del panel del equipo (sin DOM). Reglas de documentos, alertas, avance y cola.
// Usa LOGICA (portal/js/logica.js) y PROGRAMAR (portal/js/programar.js) del portal.
(function (root) {
  var L = root.LOGICA || (typeof require !== "undefined" ? require("../../portal/js/logica.js") : null);
  var CC = root.CAPCOLA || (typeof require !== "undefined" ? require("./cola.js") : null);
  var P = root.PROGRAMAR || (typeof require !== "undefined" ? require("../../portal/js/programar.js") : null);
  function dif(a, b) { var x = a.split("-"), y = b.split("-"); return Math.round((Date.UTC(+y[0], +y[1] - 1, +y[2]) - Date.UTC(+x[0], +x[1] - 1, +x[2])) / 864e5); }
  // RUC peruano: prefijo + dígito de control SUNAT (módulo 11).
  function rucValido(r) {
    r = String(r || "");
    if (!/^(10|15|16|17|20)[0-9]{9}$/.test(r)) return false;
    var w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2], s = 0, i;
    for (i = 0; i < 10; i++) s += w[i] * +r[i];
    var d = 11 - (s % 11); if (d === 10) d = 0; else if (d === 11) d = 1;
    return d === +r[10];
  }
  function dvRuc(base10) { var w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2], s = 0, i; for (i = 0; i < 10; i++) s += w[i] * +base10[i]; var d = 11 - (s % 11); return d === 10 ? 0 : d === 11 ? 1 : d; }
  // Usuario del equipo = iniciales del nombre completo (sin tildes, sin partículas de, del, la, los, las, y). Ej.: «Judith Otoya Pérez» -> JOP.
  var PARTICULAS = { de: 1, del: 1, la: 1, las: 1, los: 1, y: 1, e: 1 };
  function iniciales(nombre) {
    var s = String(nombre || ""); try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
    return s.toLowerCase().split(/[^a-z]+/).filter(function (w) { return w && !PARTICULAS[w]; }).map(function (w) { return w[0]; }).join("").toUpperCase().slice(0, 8);
  }
  function usuarioUnico(nombre, existentes) {
    var base = iniciales(nombre); if (base.length < 3) return null;
    var usados = {}; (existentes || []).forEach(function (u) { usados[String(u).toUpperCase()] = 1; });
    if (!usados[base]) return base;
    for (var n = 2; n < 100; n++) if (!usados[base + n]) return base + n;
    return null;
  }
  function usuarioValido(u) { return /^[A-Za-z]{2,8}[0-9]{0,2}$/.test(String(u || "").trim()); }
  // Correo interno sintético: lo ve solo el servidor; el equipo escribe únicamente su usuario.
  function correoInterno(u) { return String(u || "").trim().toLowerCase() + "@equipo.acupex.invalid"; }
  function tiposLogica(tipos, persona) {
    return tipos.map(function (t) { return { c: t.codigo, a: t.ambito, ob: !!t.obligatorio && (persona === "juridica" || t.aplica_natural !== false) }; });
  }
  function aplicaA(t, persona) { return t.ambito !== "cliente" || persona === "juridica" || t.aplica_natural !== false; }
  function docsDe(S, cid) { return S.docs.filter(function (d) { return d.cliente_id === cid; }); }
  function lotesDe(S, cid) { return S.lotes.filter(function (l) { return l.cliente_id === cid; }); }
  function pedidosDe(S, cid) { return S.pedidos.filter(function (p) { return p.cliente_id === cid; }); }
  function progDe(S, cid) { for (var i = 0; i < S.prog.length; i++) if (S.prog[i].cliente_id === cid) return S.prog[i]; return null; }
  function avance(S, c, hoy) {
    return L.avanceCliente(tiposLogica(S.tipos, c.persona), docsDe(S, c.id), pedidosDe(S, c.id), hoy);
  }
  var VENCE_ANTES = { reinfo: 30, titularidad_concesion: 30 };
  var EMISION = { ruc_ficha: 1, copia_literal: 1, vigencia_poder: 1, reporte_tributario: 1 };
  // Alertas por vencimiento sobre la última versión de cada documento de ámbito cliente con fecha de vencimiento.
  function alertas(S, c, hoy) {
    var out = [], docs = docsDe(S, c.id), vistos = {};
    S.tipos.forEach(function (t) {
      if (t.ambito !== "cliente" || vistos[t.codigo] || !aplicaA(t, c.persona)) return;
      vistos[t.codigo] = 1;
      var u = L.ultima(L.filasDe(docs, t.codigo, ""));
      if (!u || !u.vence) return;
      var dias = dif(hoy, u.vence), lim = VENCE_ANTES[t.codigo] || 15, emis = EMISION[t.codigo] && t.vigencia_dias ? t.vigencia_dias : 0;
      if (dias < 0) out.push({ tipo: t.codigo, nivel: "vencido", dias: -dias, emisionDias: emis ? t.vigencia_dias - dias : null, doc: u.id });
      else if (dias <= lim) out.push({ tipo: t.codigo, nivel: "por_vencer", dias: dias, emisionDias: null, doc: u.id });
    });
    return out.sort(function (a, b) { return (a.nivel === b.nivel ? a.dias - b.dias : a.nivel === "vencido" ? -1 : 1); });
  }
  function porRevisar(S, cid) {
    var n = 0, vistos = {};
    docsDe(S, cid).forEach(function (d) { var k = d.tipo + "|" + d.ref; (vistos[k] = vistos[k] || []).push(d); });
    Object.keys(vistos).forEach(function (k) { var u = L.ultima(vistos[k]); if (u.estado === "subido" || u.estado === "en_revision") n++; });
    return n;
  }
  function tnCola(S, cid) {   // misma regla que el servidor: pesado|muestreo, tn_netas o tn_humedas
    return lotesDe(S, cid).reduce(function (s, l) { return s + ((l.estado === "pesado" || l.estado === "muestreo") ? Number(l.tn_netas != null ? l.tn_netas : (l.tn_humedas || 0)) : 0); }, 0);
  }
  function resumen(S, c, hoy) {
    var av = avance(S, c, hoy), ls = lotesDe(S, c.id), al = alertas(S, c, hoy);
    return { av: av, alertas: al, revisar: porRevisar(S, c.id), lotes: ls.length,
      tn: +ls.reduce(function (s, l) { return s + Number(l.tn_netas != null ? l.tn_netas : (l.tn_humedas || 0)); }, 0).toFixed(3),
      prog: progDe(S, c.id), puede: av.completo };
  }
  function colaEntrada(S) {
    return S.clientes.filter(function (c) { return c.habilitado && c.activo; }).map(function (c) {
      var g = progDe(S, c.id);
      var i = (S.orden || []).indexOf(c.id);
      return { cliente_id: c.id, habilitado_fecha: c.habilitado_fecha, tn: tnCola(S, c.id), manual_inicio: g && g.manual_inicio || null, orden: i >= 0 ? i : null, prev_fin: g && g.fin || null };
    });
  }
  function opcionesCola(S, hoy) {
    var sc = S.secado || {};
    return { capacidad: S.capacidad, hoy: hoy, cola: colaEntrada(S), paradas: S.paradas || [], clima: { config: sc.config, defecto: sc.defecto, real: sc.real, pronostico: sc.pronostico } };
  }
  function calcularCola(S, hoy) { return CC.calcular(opcionesCola(S, hoy)).filas; }
  function calcularColaCompleta(S, hoy) { return CC.calcular(opcionesCola(S, hoy)); }
  // ---- Cambios de cola: se aplican igual sobre el estado real (demo/servidor) y sobre una copia para la vista previa ----
  function esFecha(f) { return /^\d{4}-\d{2}-\d{2}$/.test(f || "") && !isNaN(Date.parse(f)); }
  function secadoBase(S) { if (!S.secado) S.secado = {}; var x = S.secado; if (!x.config) x.config = CC.cfgDefecto(); if (!x.defecto) x.defecto = "parcial"; if (!x.real) x.real = {}; if (!x.pronostico) x.pronostico = {}; return x; }
  var mut = {
    capacidad: function (S, d) { var v = Number(d.valor); if (!(v > 0) || v > 100000) throw new Error("valor"); S.capacidad = v; },
    fecha: function (S, d, hoy) {
      if (d.fecha && (!esFecha(d.fecha) || d.fecha < hoy)) throw new Error("valor");
      var g = progDe(S, d.cid); if (!g) { g = { cliente_id: d.cid, manual_inicio: null, inicio_anterior: null, fin_anterior: null, cambio: null }; (S.prog = S.prog || []).push(g); }
      g.manual_inicio = d.fecha || null;
    },
    orden: function (S, d) { if (!Array.isArray(d.ids)) throw new Error("datos"); S.orden = d.ids.slice(); },
    parada: function (S, d) {
      S.paradas = S.paradas || [];
      var p = d.id != null ? S.paradas.filter(function (x) { return x.id === d.id; })[0] : null;
      if (d.id != null && !p) throw new Error("no_existe");
      if (d.anular) { if (!d.motivo || String(d.motivo).trim().length < 3) throw new Error("falta_motivo"); p.estado = "anulada"; p.motivo_anulacion = String(d.motivo).trim().slice(0, 200); return; }
      var n = Object.assign({}, p || {}, d); delete n.anular;
      if (!esFecha(n.inicio)) throw new Error("valor");
      if (CC.MAQUINAS.indexOf(n.maquina) < 0) throw new Error("datos");
      if (!n.motivo || String(n.motivo).trim().length < 3) throw new Error("falta_motivo");
      var cap = Number(n.cap_tn); if (!(cap >= 0) || cap > S.capacidad) throw new Error("valor");
      n.hora = /^\d{2}:\d{2}$/.test(n.hora || "") ? n.hora : "08:00"; n.fin = n.fin || null; n.fin_estimado = n.fin_estimado || null;
      [n.fin, n.fin_estimado].forEach(function (f) { if (f && (!esFecha(f) || f < n.inicio)) throw new Error("valor"); });
      n.cap_tn = cap; n.motivo = String(n.motivo).trim().slice(0, 200); n.estado = n.fin ? "cerrada" : "abierta";
      if (p) Object.assign(p, n); else { n.id = S.paradas.reduce(function (m, x) { return Math.max(m, x.id); }, 0) + 1; S.paradas.push(n); }
    },
    secadoReal: function (S, d, hoy) {
      var x = secadoBase(S); if (!esFecha(d.fecha) || d.fecha > hoy) throw new Error("valor");
      x.quien = x.quien || {};
      if (d.cond == null) { delete x.real[d.fecha]; delete x.quien[d.fecha]; } else { if (CC.CONDS.indexOf(d.cond) < 0) throw new Error("valor"); x.real[d.fecha] = d.cond; if (d.quien) x.quien[d.fecha] = String(d.quien).slice(0, 20); }
    },
    secadoPron: function (S, d, hoy) {
      var x = secadoBase(S); if (!esFecha(d.fecha) || d.fecha <= hoy || d.fecha > P.suma(hoy, 14)) throw new Error("valor");
      if (d.cond == null) delete x.pronostico[d.fecha]; else { if (CC.CONDS.indexOf(d.cond) < 0) throw new Error("valor"); x.pronostico[d.fecha] = d.cond; }
    },
    secadoConfig: function (S, d) {
      var x = secadoBase(S), cfg = {};
      CC.CONDS.forEach(function (c) { var a = d.config && d.config[c], dias = Number(a && a.dias), lib = Number(a && a.libera || 0); if (!(dias >= 0.5 && dias <= 30) || !(lib >= 0 && lib <= 100)) throw new Error("valor"); cfg[c] = { dias: dias, libera: lib }; });
      if (CC.CONDS.indexOf(d.defecto) < 0) throw new Error("valor"); x.config = cfg; x.defecto = d.defecto;
    }
  };
  function aplicarCambio(S, tipo, d, hoy) { if (!mut[tipo]) throw new Error("datos"); mut[tipo](S, d || {}, hoy); }
  function snapCola(S) { return JSON.parse(JSON.stringify({ capacidad: S.capacidad, paradas: S.paradas || [], secado: S.secado || null, orden: S.orden || [], prog: S.prog || [] })); }
  function restaurarCola(S, sn) { var c = JSON.parse(JSON.stringify(sn)); S.capacidad = c.capacidad; S.paradas = c.paradas; S.secado = c.secado; S.orden = c.orden; S.prog = c.prog; }
  // Nota que ve el cliente en su portal (sin detalle interno: nada de máquinas ni costos)
  function notaCliente(tipo) { return tipo === "parada" ? "Fecha actualizada por mantenimiento de planta" : /^secado/.test(tipo) ? "Fecha actualizada por condiciones de secado/clima" : "Fecha actualizada"; }
  // Motivo legible de un error del servidor
  function msgError(e) {
    var m = String((e && e.message) || e || "");
    var t = { sin_permiso: "Sin permiso para esta acción con tu usuario.", falta_motivo: "Falta el motivo (mínimo 3 letras).", no_existe: "Ese registro ya no existe.",
      estado: "Estado no válido.", valor: "Valor no válido.", permiso: "Sin permiso.", datos: "Datos no válidos.", usuario: "Ese correo ya tiene usuario.", cliente: "Ese RUC ya existe.",
      credenciales: "Usuario o clave incorrectos.", codigo: "Código incorrecto.", sin_mfa: "Sin segundo factor registrado: pide al administrador que lo active (no se enrola solo).", auditoria: "No se pudo registrar la auditoría; archivo no entregado.", usuario_dup: "Ese usuario ya existe.", version_vieja: "Ese pago ya tiene un comprobante más reciente.",  sin_config: "Falta configurar Supabase (ver docs).", sin_clave_inicial: "El servidor no tiene clave inicial configurada." };
    for (var k in t) if (m.indexOf(k) >= 0) return t[k];
    if (m.indexOf("No se puede habilitar") >= 0) return "No se puede habilitar: faltan obligatorios aprobados y vigentes.";
    return "No se pudo completar (" + m.slice(0, 80) + ").";
  }
  // CSV seguro: comillas dobles, y evita fórmulas de hoja de cálculo (=, +, -, @) anteponiendo apóstrofo a texto.
  function csv(filas) {
    return filas.map(function (f) { return f.map(function (c) {
      var t = c == null ? "" : String(c);
      if (typeof c === "string" && /^[=+\-@\t\r]/.test(t)) t = "'" + t;
      return /[",\n;]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
    }).join(","); }).join("\r\n");
  }
  var api = { csv: csv, dif: dif, rucValido: rucValido, iniciales: iniciales, usuarioUnico: usuarioUnico, usuarioValido: usuarioValido, correoInterno: correoInterno, dvRuc: dvRuc, tiposLogica: tiposLogica, aplicaA: aplicaA, docsDe: docsDe, lotesDe: lotesDe, pedidosDe: pedidosDe, progDe: progDe,
    avance: avance, alertas: alertas, porRevisar: porRevisar, tnCola: tnCola, resumen: resumen, colaEntrada: colaEntrada, calcularCola: calcularCola, aplicarCambio: aplicarCambio, snapCola: snapCola, restaurarCola: restaurarCola, notaCliente: notaCliente, esFecha: esFecha, secadoBase: secadoBase, calcularColaCompleta: calcularColaCompleta, msgError: msgError };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ADMLOG = api;
})(typeof window !== "undefined" ? window : this);
