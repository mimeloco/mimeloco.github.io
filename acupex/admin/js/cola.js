// Cola de proceso con capacidad por día, paradas de planta, secado según clima y fechas fijadas (candado).
// Lógica pura. Es la FUNCIÓN ÚNICA de cola: el servidor (SQL/Edge) debe reproducir exactamente estas reglas para que panel y portal no diverjan.
// Reglas:
//  1. Criterio de orden definido por ACUPEX.
//  2. Secado (por cliente, antes de procesar): avance diario = 1 / días_de_secado(condición del día). Termina al sumar 1. Condición: real registrada (pasado),
//     pronóstico cargado (futuro) o la de defecto. El secado de un cliente empieza al terminar el del anterior (patio en serie). Valores iniciales SUPUESTOS.
//  3. Proceso: cada cliente ocupa días de planta completos; consume la capacidad del día (base menos paradas) hasta cubrir sus TN. Un día no se comparte.
//  4. Parada: desde `inicio` hasta `fin` (real) o `fin_estimado`; sin ninguno, queda abierta (capacidad = cap_tn todos los días siguientes).
//  5. Fecha fijada (candado): se respeta si el día está libre, con capacidad y el secado ya terminó; si no, se marca conflicto con propuesta y se acomoda en orden.
//  6. Sin horizonte para terminar (parada abierta al 0 %): fechas null y por_confirmar.
(function (root) {
  var P = root.PROGRAMAR || (typeof require !== "undefined" ? require("../../portal/js/programar.js") : null);
  var suma = P.suma;
  var CONDS = ["soleado", "parcial", "nublado", "lluvia"];
  var ICONO = { soleado: "☀", parcial: "⛅", nublado: "☁", lluvia: "🌧" };
  var NOMBRE = { soleado: "Soleado", parcial: "Parcial", nublado: "Nublado", lluvia: "Lluvia" };
  var MAQUINAS = ["chancadora", "molino", "celdas de flotación", "espesador", "filtro", "energía", "otra"];
  function cfgDefecto() { return { soleado: { dias: 1, libera: 0 }, parcial: { dias: 2, libera: 0 }, nublado: { dias: 3, libera: 0 }, lluvia: { dias: 4, libera: 0 } }; }
  function dd(a, b) { var x = a.split("-"), y = b.split("-"); return Math.round((Date.UTC(+y[0], +y[1] - 1, +y[2]) - Date.UTC(+x[0], +x[1] - 1, +x[2])) / 864e5); }
  function fmt(s) { var p = s.split("-"); return p[2] + "/" + p[1] + "/" + p[0]; }

  function contexto(o) {
    var hoy = o.hoy, base = Number(o.capacidad);
    if (!(base > 0)) throw new Error("capacidad");
    var par = (o.paradas || []).filter(function (p) { return p.estado !== "anulada"; });
    var cl = o.clima || {}, cfg = cl.config || cfgDefecto(), defecto = cl.defecto || "parcial", real = cl.real || {}, pron = cl.pronostico || {};
    function cond(d) { var v = d < hoy ? real[d] : d === hoy ? (real[d] || pron[d]) : pron[d]; return CONDS.indexOf(v) >= 0 ? v : defecto; }
    function activa(p, d) { var f = p.fin || p.fin_estimado; return d >= p.inicio && (!f || d <= f); }
    function capDia(d) { var c = base; par.forEach(function (p) { if (activa(p, d)) c = Math.min(c, Math.max(0, Number(p.cap_tn) || 0)); }); return c; }
    function abiertaEn(d) { return par.some(function (p) { return !p.fin && d >= p.inicio; }); }
    function diasSecado(c) { return Math.max(0.5, Number((cfg[c] || cfgDefecto()[c]).dias) || 1); }
    return { hoy: hoy, base: base, cond: cond, capDia: capDia, abiertaEn: abiertaEn, diasSecado: diasSecado, limite: suma(hoy, o.horizonte || 400) };
  }

  function calcular(o) {
    var X = contexto(o), hoy = X.hoy, manana = suma(hoy, 1);
    var lista = o.cola.slice().sort(function (a, b) {
      var oa = a.orden == null ? 1e9 : a.orden, ob = b.orden == null ? 1e9 : b.orden; if (oa !== ob) return oa - ob;
      var x = a.habilitado_fecha || "", y = b.habilitado_fecha || ""; return x < y ? -1 : x > y ? 1 : (a.cliente_id < b.cliente_id ? -1 : 1);
    });
    var occ = {}, info = [], prevSec = null;
    lista.forEach(function (c) {
      var tn = Math.max(0, Number(c.tn) || 0), r = { c: c, tn: tn, ready: manana, sIni: null, sFin: null };
      if (tn > 0 && !c.sin_secado) {
        var s = c.secado_inicio || (prevSec ? (suma(prevSec, 1) > manana ? suma(prevSec, 1) : manana) : manana), prog = 0, d = s;
        r.sIni = s;
        for (;;) { prog += 1 / X.diasSecado(X.cond(d)); if (prog >= 1 - 1e-9 || d >= X.limite) break; d = suma(d, 1); }
        r.sFin = d; r.ready = suma(d, 1) > manana ? suma(d, 1) : manana; prevSec = d;
      }
      info.push(r);
    });
    function asignar(inicio, tn) {
      var d = inicio, acc = 0, usados = [], abierta = false;
      while (acc < tn - 1e-9) {
        if (d > X.limite) return null;
        var cp = X.capDia(d);
        if (cp > 0 && !occ[d]) { acc += cp; usados.push(d); if (X.abiertaEn(d)) abierta = true; }
        d = suma(d, 1);
      }
      usados.forEach(function (u) { occ[u] = true; });
      return { inicio: usados[0], fin: usados[usados.length - 1], dias: usados.length, abierta: abierta, usados: usados };
    }
    function motivoFijo(r) {
      var m = r.c.manual_inicio;
      if (m < manana) return "la fecha ya pasó";
      if (m < r.ready) return "el secado termina el " + fmt(suma(r.ready, -1));
      if (X.capDia(m) <= 0) return "ese día la planta no tiene capacidad (parada)";
      if (occ[m]) return "ese día está ocupado por otro cliente con fecha fijada";
      return null;
    }
    var res = {};
    // 1) fechas fijadas factibles
    info.forEach(function (r) {
      if (r.tn <= 0 || !r.c.manual_inicio) return;
      var mot = motivoFijo(r), a = mot ? null : asignar(r.c.manual_inicio, r.tn);
      if (a) res[r.c.cliente_id] = { a: a, manual: true }; else r.conflicto = mot || "no hay capacidad suficiente desde esa fecha";
    });
    // 2) resto en orden, alrededor de lo fijado
    var cursor = manana;
    info.forEach(function (r) {
      if (r.tn <= 0 || res[r.c.cliente_id]) return;
      var ini = r.ready > cursor ? r.ready : cursor, a = asignar(ini, r.tn);
      res[r.c.cliente_id] = { a: a, manual: false };
      if (a) cursor = suma(a.fin, 1);
    });
    var filas = info.map(function (r) {
      var id = r.c.cliente_id;
      if (r.tn <= 0) return { cliente_id: id, tn_cola: 0, dias: 0, menos_de_un_dia: false, inicio: null, fin: null, manual: false, secado_ini: null, secado_fin: null, por_confirmar: false, conflicto: null, ultima_estimacion: null, dias_proceso: [] };
      var q = res[id], a = q.a, f = { cliente_id: id, tn_cola: r.tn, dias: a ? a.dias : 0, menos_de_un_dia: r.tn < X.base, inicio: a ? a.inicio : null, fin: a ? a.fin : null, manual: q.manual,
        secado_ini: r.sIni, secado_fin: r.sFin, dias_proceso: a ? a.usados : [], por_confirmar: !a || a.abierta, conflicto: null, ultima_estimacion: !a ? (r.c.prev_fin || null) : null };
      if (r.conflicto) f.conflicto = { motivo: r.conflicto, fijada: r.c.manual_inicio, propuesta: a ? a.inicio : null };
      return f;
    });
    return { filas: filas, dia: function (d) { var cp = X.capDia(d); return { cap: cp, base: X.base, parada: cp < X.base, cond: X.cond(d), icono: ICONO[X.cond(d)] }; } };
  }

  // Compara dos juegos de filas: cuántos clientes se mueven y cuántos días.
  function comparar(antes, despues) {
    var mov = [], mapa = {}; antes.forEach(function (f) { mapa[f.cliente_id] = f; });
    despues.forEach(function (f) {
      var a = mapa[f.cliente_id]; if (!a || !f.tn_cola) return;
      if (a.inicio === f.inicio && a.fin === f.fin) return;
      var dias = (a.fin && f.fin) ? dd(a.fin, f.fin) : null;
      mov.push({ cliente_id: f.cliente_id, de_inicio: a.inicio, de_fin: a.fin, a_inicio: f.inicio, a_fin: f.fin, dias: dias });
    });
    var ds = mov.filter(function (m) { return m.dias != null; }).map(function (m) { return m.dias; }), sinFecha = mov.length - ds.length, n = mov.length;
    var mx = ds.length ? Math.max.apply(null, ds) : 0, mn = ds.length ? Math.min.apply(null, ds) : 0, t;
    function pl(k) { return k + (k === 1 ? " día" : " días"); }
    var cli = function (k) { return k + (k === 1 ? " cliente" : " clientes"); };
    if (!n) t = "Sin cambios en la cola.";
    else if (sinFecha === n) t = cli(n) + " con fecha por confirmar.";
    else if (!sinFecha && mn === mx) t = cli(n) + " con " + (mx >= 0 ? "+" : "−") + pl(Math.abs(mx)) + (mx < 0 ? " (se adelantan)" : "") + ".";
    else t = cli(n) + " con " + (mn >= 0 ? "+" : "−") + Math.abs(mn) + " a " + (mx >= 0 ? "+" : "−") + Math.abs(mx) + " días" + (sinFecha ? ", " + sinFecha + " por confirmar" : "") + ".";
    return { n: n, movidos: mov, max: mx, min: mn, sin_fecha: sinFecha, texto: t, grande: n >= 2 || Math.max(Math.abs(mx), Math.abs(mn)) >= 3 || sinFecha > 0 };
  }

  var api = { calcular: calcular, comparar: comparar, cfgDefecto: cfgDefecto, CONDS: CONDS, ICONO: ICONO, NOMBRE: NOMBRE, MAQUINAS: MAQUINAS, dd: dd, contexto: contexto };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.CAPCOLA = api;
})(typeof window !== "undefined" ? window : this);
