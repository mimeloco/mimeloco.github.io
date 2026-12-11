// Lógica pura (sin DOM): estados de documentos, avance, trazabilidad por lote, etapas, saldos, duración.
(function (root) {
  // versiones: filas de documentos del mismo (tipo, ref). Usa la de mayor versión.
  function ultima(filas) { var u = null; (filas || []).forEach(function (d) { if (!u || d.version > u.version) u = d; }); return u; }
  // pendiente | subido | en_revision | aprobado | observado | vencido
  function estadoDoc(filas, hoy) {
    var u = ultima(filas);
    if (!u) return { estado: "pendiente", doc: null };
    if (u.estado === "aprobado" && u.vence && u.vence < hoy) return { estado: "vencido", doc: u };
    return { estado: u.estado, doc: u, motivo: u.motivo };
  }
  function filasDe(docs, tipo, ref) { return docs.filter(function (d) { return d.tipo === tipo && (d.ref || "") === (ref || ""); }); }
  function ok(e) { return e === "aprobado"; }
  // tipos: [{c, a, ob}] (de catálogo con banderas de la base). Avance bloque cliente (obligatorios) + pedidos extra obligatorios.
  function avanceCliente(tipos, docs, pedidos, hoy, persona) {
    var req = tipos.filter(function (t) { return t.a === "cliente" && t.ob && (persona !== "natural" || t.nat !== false); }), hechos = 0, faltan = [], guardados = 0;
    req.forEach(function (t) { var e = estadoDoc(filasDe(docs, t.c, ""), hoy).estado; if (ok(e)) hechos++; else faltan.push(t.c); if (e === "aprobado" || e === "subido" || e === "en_revision") guardados++; });
    (pedidos || []).filter(function (p) { return p.obligatorio; }).forEach(function (p) {
      req = req.concat([{ c: "otro", p: p.id }]);
      var e2 = estadoDoc(filasDe(docs, "otro", "pedido-" + p.id), hoy).estado; if (ok(e2)) hechos++; else faltan.push("pedido-" + p.id); if (e2 === "aprobado" || e2 === "subido" || e2 === "en_revision") guardados++;
    });
    return { hechos: hechos, guardados: guardados, total: req.length, faltan: faltan, completo: req.length > 0 && hechos === req.length };
  }
  // % de trazabilidad de un lote (obligatorios de ámbito lote, bloques B y C)
  function trazaLote(tipos, docs, ref, hoy) {
    var req = tipos.filter(function (t) { return t.a === "lote" && t.ob; }), h = 0, faltan = [];
    req.forEach(function (t) { if (ok(estadoDoc(filasDe(docs, t.c, ref), hoy).estado)) h++; else faltan.push(t.c); });
    return { hechos: h, total: req.length, pct: req.length ? Math.floor(100 * h / req.length) : 0, faltan: faltan };
  }
  // Etapas de la línea de tiempo de un lote
  function etapasLote(lote, habilitado, pct) {
    var orden = ["pesado", "muestreo", "laboratorio", "liquidacion", "factura", "pagado"], idx = orden.indexOf(lote.estado);
    var out = [{ id: "documentos", hecho: !!habilitado }, { id: "trazabilidad", hecho: pct >= 100, pct: pct }];
    orden.forEach(function (e, i) { out.push({ id: e, hecho: i <= idx, actual: i === idx, fecha: i === 0 ? lote.fecha : (lote.hitos && lote.hitos[e]) || null }); });
    return out;
  }
  function dias(a, b) { var x = a.split("-"), y = b.split("-"); return Math.round((Date.UTC(+y[0], +y[1] - 1, +y[2]) - Date.UTC(+x[0], +x[1] - 1, +x[2])) / 864e5); }
  // Días hasta el vencimiento de un documento aprobado (null si no vence o ya venció). Para resaltar vencimientos próximos.
  function venceEn(info, hoy, limite) {
    if (!info || info.estado !== "aprobado" || !info.doc || !info.doc.vence) return null;
    var n = dias(hoy, info.doc.vence);
    return n >= 0 && n <= (limite || 30) ? n : null;
  }
  // Etapa global del proceso del cliente: documentos > revision > habilitado > secado > cola > proceso > liquidado
  var ETAPAS = ["documentos", "revision", "habilitado", "secado", "cola", "proceso", "liquidado"];
  function etapaProceso(tipos, docs, pedidos, lotes, prog, habilitado, hoy, persona) {
    var idx;
    if (!habilitado) {
      var req = tipos.filter(function (t) { return t.a === "cliente" && t.ob && (persona !== "natural" || t.nat !== false); });
      var enCurso = req.every(function (t) { var e = estadoDoc(filasDe(docs, t.c, ""), hoy).estado; return e === "subido" || e === "en_revision" || e === "aprobado"; });
      idx = req.length && enCurso ? 1 : 0;
    } else if (!prog || (!prog.inicio && !prog.por_confirmar && !prog.secado_fin)) idx = 2;
    else if (prog.secado_fin && hoy <= prog.secado_fin) idx = 3;
    else if (!prog.inicio || hoy < prog.inicio) idx = 4;
    else if (hoy <= (prog.fin || prog.inicio)) idx = 5;
    else idx = 6;
    if (habilitado && lotes && lotes.length && lotes.every(function (l) { return l.estado === "liquidacion" || l.estado === "factura" || l.estado === "pagado"; })) idx = 6;
    return ETAPAS.map(function (id, i) { return { id: id, hecho: i < idx || (idx === 6 && i === 6), actual: i === idx }; });
  }
  // Un documento aprobado y vigente está BLOQUEADO (no se sube otra versión). Vencido, observado, en evaluación o pendiente: se puede subir/reemplazar.
  function puedeSubir(info) { return info.estado !== "aprobado"; }
  // Pagos: cada grupo vale por su versión mayor; confirmado = bloqueado
  function pagosVigentes(pagos) {
    var m = {}; (pagos || []).forEach(function (p) { if (!m[p.grupo] || p.version > m[p.grupo].version) m[p.grupo] = p; });
    return Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.creado < b.creado ? 1 : -1; });
  }
  function pagoPuedeReemplazar(p) { return p.estado !== "confirmado"; }
  function totalConfirmado(vig) { var t = {}; vig.forEach(function (p) { if (p.estado === "confirmado") t[p.moneda] = +((t[p.moneda] || 0) + p.monto).toFixed(2); }); return t; }
  function maquilaPendiente(vig, maq) {   // null si no hay dato de maquila estimada
    if (!maq || maq.monto == null) return null;
    var pag = vig.filter(function (p) { return p.estado === "confirmado" && p.tipo === "maquila" && p.moneda === maq.moneda; }).reduce(function (a, p) { return a + p.monto; }, 0);
    return { estimada: maq.monto, moneda: maq.moneda, pagado: +pag.toFixed(2), pendiente: +Math.max(0, maq.monto - pag).toFixed(2) };
  }
  function saldo(l) { return l.monto_liquidado == null ? null : Math.max(0, +(l.monto_liquidado - (l.monto_pagado || 0)).toFixed(2)); }
  function totales(lotes) { // por moneda
    var t = {};
    lotes.forEach(function (l) {
      var m = t[l.moneda] = t[l.moneda] || { liquidado: 0, pagado: 0, saldo: 0 };
      if (l.monto_liquidado != null) { m.liquidado += l.monto_liquidado; m.pagado += (l.monto_pagado || 0); m.saldo += saldo(l); }
    });
    Object.keys(t).forEach(function (k) { ["liquidado", "pagado", "saldo"].forEach(function (c) { t[k][c] = +t[k][c].toFixed(2); }); });
    return t;
  }
  var api = { ultima: ultima, estadoDoc: estadoDoc, filasDe: filasDe, avanceCliente: avanceCliente, trazaLote: trazaLote, etapasLote: etapasLote, etapaProceso: etapaProceso, puedeSubir: puedeSubir, pagosVigentes: pagosVigentes, pagoPuedeReemplazar: pagoPuedeReemplazar, totalConfirmado: totalConfirmado, maquilaPendiente: maquilaPendiente, venceEn: venceEn, saldo: saldo, totales: totales };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.LOGICA = api;
})(typeof window !== "undefined" ? window : this);
