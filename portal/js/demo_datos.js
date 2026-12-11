// DATOS DEMO COMPARTIDOS (?demo=1, solo localhost): 10 clientes 100% FICTICIOS que usan el portal (portal/js/demo.js) y el panel (admin/js/demo.js).
// Nada real: RUC inventados con dígito de control válido, correos @demo.invalid, montos y fechas de ejemplo. Hoy simulado: 03/12/2026.
// El calendario del panel lee del cálculo de la cola (CAPCOLA); `prog` es lo que quedó guardado en la última corrida (las filas de la cola se verifican contra el cálculo en admin/test/test_cola.js).
(function () {
  var HOY = "2026-12-03", CLAVE = "Demo-Portal-2026";
  var CAT = window.CATALOGO;
  var VENCE = { ruc_ficha: "2027-02-20", copia_literal: "2027-02-20", vigencia_poder: "2027-02-20", dni_representante: "2028-05-01", contrato_explotacion: "2027-03-31", reporte_tributario: "2027-01-20" };
  function tiposOb(persona) {
    return CAT.DOCS.filter(function (t) { return t.a === "cliente" && t.ob && (persona === "juridica" || t.nat !== false); });
  }
  function pideVence(codigo) { var t = CAT.porCodigo(codigo); return !!(t && (t.vence || t.vd)); }
  function venceDe(sp, codigo) {
    if (sp.ven && sp.ven[codigo] !== undefined) return sp.ven[codigo];
    return VENCE[codigo] || (pideVence(codigo) ? "2027-06-30" : null);
  }
  // Documentos del cliente (sin id ni ruta): [{tipo, ref, estado, vence, motivo, revisado_por}]. Las dos capas (portal y panel) los convierten a su forma.
  function docsDe(cl) {
    var sp = cl.docs || {}, out = [], obl = tiposOb(cl.persona);
    function add(tipo, estado, extra) {
      var d = { tipo: tipo, ref: "", estado: estado, vence: venceDe(sp, tipo), motivo: (sp.mot && sp.mot[tipo]) || null, revisado_por: null };
      for (var k in extra) d[k] = extra[k];
      out.push(d);
    }
    if (sp.todos) obl.forEach(function (t) { if ((sp.quitar || []).indexOf(t.c) < 0) add(t.c, (sp.est && sp.est[t.c]) || sp.todos); });
    if (sp.sec) obl.forEach(function (t, i) { if (sp.sec[i]) add(t.c, sp.sec[i]); });
    (sp.extra || []).forEach(function (e) { add(e.t, e.e, { ref: e.ref || "", vence: e.v !== undefined ? e.v : null, motivo: e.m || null }); });
    (cl.lotes || []).forEach(function (l) { (l.docs || []).forEach(function (d) { add(d[0], d[1], { ref: l.ticket, vence: null }); }); });
    return out;
  }
  function L(ticket, fecha, th, hum, tn, ley, est, liq, pag, hitos, docs) {
    return { ticket: ticket, fecha: fecha, tn_humedas: th, humedad_pct: hum, tn_netas: tn, ley_cu_pct: ley, estado: est, monto_liquidado: liq, monto_pagado: pag, moneda: "PEN", hitos: hitos || null, docs: docs || [] };
  }
  function P(g, v, tipo, monto, mon, fecha, banco, op, estado, motivo) { return { grupo: g, version: v, tipo: tipo, monto: monto, moneda: mon, fecha: fecha, banco: banco, op: op, estado: estado, motivo: motivo || null }; }
  var G3 = [["guia_remitente", "aprobado"], ["guia_transportista", "aprobado"], ["ticket_balanza", "aprobado"]];
  var PROG0 = { inicio_anterior: null, fin_anterior: null, cambio: null, por_confirmar: false, ultima_estimacion: null, cambio_nota: null, conflicto: null };
  function prog(o) { var p = {}, k; for (k in PROG0) p[k] = PROG0[k]; for (k in o) p[k] = o[k]; return p; }

  var CL = [
    // 1 · Secado (primer lugar de los que esperan secado), con lote en laboratorio y pagos confirmados y en evaluación
    { ruc: "20000000001", nombre: "Minera Ejemplo Falsa S.A.C.", persona: "juridica", claveOk: true, habilitado: true, hab_fecha: "2026-11-22T09:00:00", etapa: "Secado",
      docs: { todos: "aprobado", ven: { reinfo: "2026-12-20" } },
      lotes: [L("T-0001", "2026-11-06", 30.1, 0.66, 29.9, 5.1, "pagado", 9800, 9800, { muestreo: "2026-11-07", laboratorio: "2026-11-09", liquidacion: "2026-11-12", factura: "2026-11-13", pagado: "2026-11-20" }),
        L("T-0002", "2026-11-14", 29.4, 0.75, 29.2, 4.8, "factura", 8200, 0, { muestreo: "2026-11-15", laboratorio: "2026-11-17", liquidacion: "2026-11-24", factura: "2026-11-26" }),
        L("T-0003", "2026-11-28", 24.0, 0.7, 23.8, null, "laboratorio", null, null, { muestreo: "2026-11-29" }, [["guia_remitente", "aprobado"], ["guia_transportista", "aprobado"], ["ticket_balanza", "aprobado"], ["ensayo_ley", "aprobado"], ["contrato_proveedor_lote", "aprobado"]]),
        L("T-0004", "2026-12-02", 151.2, 0.8, 150, null, "pesado", null, null, null, [["guia_remitente", "subido"], ["guia_transportista", "subido"]])],
      pagos: [P(1, 1, "maquila", 4800, "PEN", "2026-11-20", "BCP", "OP-100201", "confirmado"), P(2, 1, "adelanto", 2500, "PEN", "2026-11-28", "Interbank", "OP-100305", "en_evaluacion")],
      maquila: { monto: 12000, moneda: "PEN" } },
    // 2 · Documentos incompletos: primer ingreso (clave inicial), sin nada subido
    { ruc: "10000000006", nombre: "Juan Ficticio Ejemplo", persona: "natural", claveOk: false, clave: "demo-inicial", codigo: "123456", habilitado: false, hab_fecha: null, etapa: "Documentos incompletos", docs: {}, lotes: [], pagos: [] },
    // 3 · Documentos incompletos: observado, vencido, por vencer y pedido extra; ya dejó un lote
    { ruc: "20000000036", nombre: "Cobre Demo E.I.R.L.", persona: "juridica", claveOk: true, habilitado: false, hab_fecha: null, etapa: "Documentos incompletos",
      docs: { extra: [{ t: "reinfo", e: "aprobado", v: "2026-12-31" }, { t: "ruc_ficha", e: "en_revision", v: "2027-02-20" }, { t: "igafom", e: "aprobado" },
        { t: "contrato_explotacion", e: "observado", v: "2027-03-31", m: "Falta la firma del titular de la concesión." }, { t: "dni_representante", e: "subido", v: "2028-05-01" },
        { t: "terreno_superficial", e: "aprobado", v: "2026-11-30" }] },
      pedidos: [{ id: 1, descripcion: "Plano de la cancha firmado por el supervisor", obligatorio: false }],
      lotes: [L("T-0101", "2026-12-01", 121.3, 1.1, 120, null, "pesado", null, null, null)],
      pagos: [P(4, 1, "otro", 350.5, "PEN", "2026-12-02", "Scotiabank", "OP-300077", "en_evaluacion")] },
    // 4 · Secado: habilitado, lote chico, fecha movida por mantenimiento; pago observado y reenviado
    { ruc: "20000000044", nombre: "Tercero Demo S.A.C.", persona: "juridica", claveOk: true, habilitado: true, hab_fecha: "2026-11-30T09:00:00", etapa: "Secado",
      docs: { todos: "aprobado", ven: { reporte_tributario: "2026-12-10" } },
      lotes: [L("T-0201", "2026-12-02", 41, 1.2, 40, null, "pesado", null, null, null)],
      pagos: [P(3, 1, "maquila", 1200, "USD", "2026-11-25", "BCP", "OP-200010", "observado", "El voucher no muestra el titular de la cuenta."), P(3, 2, "maquila", 1200, "USD", "2026-12-01", "BCP", "OP-200011", "en_evaluacion")] },
    // 5 · En revisión: persona natural con todo aprobado, falta que el equipo lo habilite
    { ruc: "10000000022", nombre: "María Prueba Demo", persona: "natural", claveOk: true, habilitado: false, hab_fecha: null, etapa: "En revisión", docs: { todos: "aprobado" }, lotes: [], pagos: [] },
    // 6 · En revisión: documentos en distintos estados; ya trajo un lote
    { ruc: "20000000052", nombre: "Minera Cumbre Azul Demo S.A.C.", persona: "juridica", claveOk: true, habilitado: false, hab_fecha: null, etapa: "En revisión",
      docs: { sec: ["en_revision", "aprobado", "en_revision", "aprobado", "subido", "subido", "en_revision", "aprobado", "subido", "en_revision", "subido", "aprobado", "subido", "en_revision", "aprobado", "subido", "en_revision", "aprobado", "subido"] },
      lotes: [L("T-0301", "2026-12-02", 75.9, 1.0, 75, null, "pesado", null, null, null)], pagos: [] },
    // 7 · Habilitado, sin mineral todavía; REINFO por vencer; adelanto en evaluación
    { ruc: "20000000061", nombre: "Consorcio Los Andes Demo S.A.C.", persona: "juridica", claveOk: true, habilitado: true, hab_fecha: "2026-12-01T09:00:00", etapa: "Habilitado",
      docs: { todos: "aprobado", ven: { reinfo: "2026-12-12" } }, lotes: [],
      pagos: [P(5, 1, "adelanto", 2000, "USD", "2026-12-02", "BCP", "OP-400120", "en_evaluacion")] },
    // 8 · En cola con fecha fijada por ACUPEX (candado)
    { ruc: "20000000079", nombre: "Pallqa Minería Demo E.I.R.L.", persona: "juridica", claveOk: true, habilitado: true, hab_fecha: "2026-11-16T09:00:00", etapa: "En cola",
      docs: { todos: "aprobado" },
      lotes: [L("T-0401", "2026-11-30", 222.5, 1.1, 220, null, "pesado", null, null, null, G3)],
      pagos: [P(6, 1, "adelanto", 3000, "PEN", "2026-11-27", "BCP", "OP-500044", "confirmado")], fijada: "2026-12-07" },
    // 9 · En proceso hoy en planta
    { ruc: "10000000031", nombre: "Rosa Quispe Demo", persona: "natural", claveOk: true, habilitado: true, hab_fecha: "2026-11-10T09:00:00", etapa: "En proceso",
      docs: { todos: "aprobado" },
      lotes: [L("T-0501", "2026-11-27", 55.6, 0.9, 55, null, "laboratorio", null, null, { muestreo: "2026-12-02" }, G3), L("T-0502", "2026-11-30", 25.2, 0.8, 25, null, "laboratorio", null, null, { muestreo: "2026-12-02" }, G3)],
      pagos: [P(7, 1, "maquila", 1800, "PEN", "2026-11-26", "Interbank", "OP-600310", "confirmado")],
      prog: prog({ tn_cola: 80, dias: 2, menos_de_un_dia: true, inicio: "2026-12-02", fin: "2026-12-03", manual: false, secado_ini: "2026-11-30", secado_fin: "2026-12-01" }) },
    // 10 · Liquidado: todas las entregas con liquidación; pago confirmado y otro rechazado
    { ruc: "20000000087", nombre: "Asociación Santa Rita Demo S.A.C.", persona: "juridica", claveOk: true, habilitado: true, hab_fecha: "2026-10-20T09:00:00", etapa: "Liquidado",
      docs: { todos: "aprobado" },
      lotes: [L("T-0601", "2026-10-28", 28.9, 0.8, 28.4, 4.6, "pagado", 6800, 6800, { muestreo: "2026-10-29", laboratorio: "2026-10-31", liquidacion: "2026-11-04", factura: "2026-11-05", pagado: "2026-11-12" }, G3),
        L("T-0602", "2026-11-12", 36.4, 0.9, 36, 5.2, "factura", 8400, 0, { muestreo: "2026-11-13", laboratorio: "2026-11-16", liquidacion: "2026-11-23", factura: "2026-11-25" }, G3),
        L("T-0603", "2026-11-24", 22.3, 0.7, 22, 4.9, "liquidacion", 5200, 0, { muestreo: "2026-11-25", laboratorio: "2026-11-27", liquidacion: "2026-12-01" }, G3)],
      pagos: [P(8, 1, "maquila", 6800, "PEN", "2026-11-10", "BCP", "OP-700015", "confirmado"), P(9, 1, "otro", 900, "PEN", "2026-11-29", "BBVA", "OP-700099", "observado", "El monto del voucher no coincide con lo registrado.")] }
  ];
  CL.forEach(function (c, i) {
    c.n = i + 1; c.clave = c.clave || CLAVE; c.email = "contacto" + (i + 1) + "@demo.invalid"; c.pedidos = c.pedidos || [];
    c.creado = "2026-11-0" + (1 + (i % 9)) + "T10:00:00Z";
  });
  // Guardado por la última corrida de la cola. Pallqa quedó «En cola»: su secado terminó el 02/12 (guardado antes de la corrida de hoy).
  var R = {
    "20000000079": prog({ tn_cola: 220, dias: 1, menos_de_un_dia: true, inicio: "2026-12-07", fin: "2026-12-07", manual: true, secado_ini: "2026-12-01", secado_fin: "2026-12-02" }),
    "20000000001": prog({ tn_cola: 150, dias: 1, menos_de_un_dia: true, inicio: "2026-12-09", fin: "2026-12-09", manual: false, secado_ini: "2026-12-05", secado_fin: "2026-12-07" }),
    "20000000044": prog({ tn_cola: 40, dias: 1, menos_de_un_dia: true, inicio: "2026-12-10", fin: "2026-12-10", manual: false, secado_ini: "2026-12-08", secado_fin: "2026-12-08",
      inicio_anterior: "2026-12-09", fin_anterior: "2026-12-09", cambio: "2026-12-02T08:00:00", cambio_nota: "Fecha actualizada por mantenimiento de planta" })
  };
  CL.forEach(function (c) { if (!c.prog && R[c.ruc]) c.prog = R[c.ruc]; if (!c.prog) c.prog = null; });
  var SEED = {
    hoy: HOY, clave: CLAVE, capacidad: 300, clientes: CL, docsDe: docsDe,
    // Plantilla común de planta: paradas y clima (el panel los carga; el portal nunca los ve)
    paradas: [
      { id: 1, inicio: "2026-11-28", hora: "08:00", fin: "2026-11-29", fin_estimado: null, maquina: "energía", motivo: "Corte de energía programado por la concesionaria", cap_tn: 0, estado: "cerrada" },
      { id: 2, inicio: "2026-12-08", hora: "08:00", fin: "2026-12-08", fin_estimado: null, maquina: "molino", motivo: "Cambio de forros del molino", cap_tn: 0, estado: "cerrada" },
      { id: 3, inicio: "2026-12-14", hora: "07:00", fin: null, fin_estimado: "2026-12-15", maquina: "energía", motivo: "Mantenimiento eléctrico de la subestación", cap_tn: 0, estado: "abierta" }
    ],
    clima: { defecto: "parcial", real: { "2026-12-01": "lluvia", "2026-12-02": "nublado" }, pronostico: { "2026-12-04": "soleado", "2026-12-05": "parcial", "2026-12-06": "lluvia", "2026-12-07": "nublado", "2026-12-08": "soleado", "2026-12-09": "soleado", "2026-12-10": "parcial" } }
  };
  window.DEMO_SEED = SEED;
})();
