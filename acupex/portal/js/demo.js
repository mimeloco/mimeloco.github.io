// MODO DEMO (?demo=1, solo en localhost): clientes 100% FICTICIOS. No usa red ni Supabase.
// RUC inventados (terminan en 0000X). Cualquier parecido con un proveedor real es casualidad.
(function () {
  window.DEMO_HOY = "2026-12-03";
  function lima() { return new Date(Date.now() - 5 * 3600000).toISOString(); }   // Peru: UTC-5 todo el año
  window.DEMO_AHORA = function () { return window.DEMO_HOY + 'T' + lima().slice(11, 19); };
  // un depósito fechado "hoy" (real) no debe rechazarse aunque la demo viva en DEMO_HOY
  window.DEMO_TOPE = [window.DEMO_HOY, lima().slice(0, 10)].sort()[1];
  var SEED = window.DEMO_SEED, CL = {};
  var FICHA = { razon_social: "", ruc: "", rep_nombre: "Persona Ficticia Uno", rep_dni: "00000001", rep_cargo: "Gerente", rep_firma: "individual", oficial_cumplimiento: "no" };
  var n = 0;
  function doc(tipo, estado, extra) {
    var d = { id: ++n, tipo: tipo, ref: "", version: 1, ruta: "demo/" + tipo + ".pdf", nombre_orig: tipo + ".pdf", mime: "application/pdf", bytes: 120000,
      vence: null, estado: estado, motivo: null, subido: "2026-11-20T10:00:00", datos: null };
    for (var k in extra) d[k] = extra[k];
    return d;
  }
  function pagoDe(p, c) {
    var rev = p.estado !== "en_evaluacion";
    return { id: ++n, grupo: p.grupo, version: p.version, tipo: p.tipo, monto: p.monto, moneda: p.moneda, fecha_deposito: p.fecha, banco: p.banco, operacion: p.op, observacion: null,
      ruta: "demo/" + c.ruc + "/pago/" + p.op + ".pdf", nombre_orig: "voucher-" + p.op + ".pdf", mime: "application/pdf", bytes: 90000, estado: p.estado, motivo: p.motivo,
      creado: p.fecha + "T15:00:00", revisado: rev ? p.fecha + "T18:00:00" : null };
  }
  SEED.clientes.forEach(function (s) {
    var docs = SEED.docsDe(s).map(function (d) {
      var x = doc(d.tipo, d.estado, { ref: d.ref, vence: d.vence, motivo: d.motivo });
      if (d.tipo === "ficha_registro") { x.ruta = null; x.nombre_orig = null; x.mime = null; x.bytes = null; x.datos = Object.assign({}, FICHA, { razon_social: s.nombre, ruc: s.ruc }); }
      if (d.tipo === "datos_bancarios") x.cifrado = true;
      return x;
    });
    var c = { nombre: s.nombre, persona: s.persona, clave: s.clave, claveOk: s.claveOk, habilitado: s.habilitado, hab_fecha: s.hab_fecha, etapa: s.etapa,
      lotes: s.lotes.map(function (l) { var o = {}; for (var k in l) if (k !== "docs") o[k] = l[k]; o.codigo_lote = null; return o; }),
      docs: docs, pedidos: s.pedidos.map(function (p) { return Object.assign({}, p); }), prog: s.prog ? Object.assign({}, s.prog) : null,
      pagos: s.pagos.map(function (p) { return pagoDe({ grupo: p.grupo, version: p.version, tipo: p.tipo, monto: p.monto, moneda: p.moneda, fecha: p.fecha, banco: p.banco, op: p.op, estado: p.estado, motivo: p.motivo }, s); }) };
    if (s.codigo) c.codigo = s.codigo;
    if (s.maquila) c.maquila = s.maquila;
    CL[s.ruc] = c;
  });
  var CORTO = { "Documentos incompletos": "documentos", "En revisión": "revisión" };
  var EN = { "documentos": "documents", "revisión": "review", "secado": "drying", "habilitado": "approved", "en cola": "queued", "en proceso": "processing", "liquidado": "settled" };
  var etq = SEED.clientes.filter(function (s) { return s.ruc !== "10000000006"; }).map(function (s) { return [s.ruc, CORTO[s.etapa] || s.etapa.toLowerCase()]; });
  window.DEMO_AVISO = function (lang) {
    var en = lang === "en", lista = etq.map(function (x) { return x[0] + " " + (en ? EN[x[1]] || x[1] : x[1]); }).join(" · ");
    return en
      ? { titulo: "DEMO MODE · sample data. To sign in: user admin, password admin.", mas: "Other test accounts", detalle: "Password " + SEED.clave + " · RUC: " + lista + " · first sign-in 10000000006 (password demo-inicial, code 123456). Team panel: /admin/ (admin / admin)." }
      : { titulo: "MODO DEMO · datos ficticios. Para entrar: usuario admin, clave admin.", mas: "Otras cuentas de prueba", detalle: "Clave " + SEED.clave + " · RUC: " + lista + " · primer ingreso 10000000006 (clave demo-inicial, código 123456). Panel del equipo: /admin/ (admin / admin)." };
  };
  window.DEMO_CLIENTES = CL;
  window.DEMO_TIPOS_DB = null;   // en demo las banderas salen de catalogo.js
  // Simulación del lado de ACUPEX (solo demo): para probar estados y compuerta sin servidor
  window.DEMO_ACUPEX = {
    estado: function (ruc, tipo, ref, estado, motivo) {
      var c = CL[ruc], f = c.docs.filter(function (d) { return d.tipo === tipo && (d.ref || "") === (ref || ""); });
      var u = f.sort(function (a, b) { return b.version - a.version; })[0]; u.estado = estado; u.motivo = motivo || null;
      if (estado !== "aprobado" && window.CATALOGO.porCodigo(tipo).a === "cliente") c.habilitado = false;
    },
    habilitar: function (ruc) {
      var c = CL[ruc], av = window.LOGICA.avanceCliente(window.CATALOGO.DOCS.map(function (t) { return { c: t.c, a: t.a, ob: t.ob, nat: t.nat }; }), c.docs, c.pedidos, window.DEMO_HOY, c.persona);
      if (!av.completo) throw new Error("faltan documentos");
      c.habilitado = true; c.hab_fecha = window.DEMO_AHORA();
    },
    programar: function (ruc, p) { CL[ruc].prog = p; },
    pago: function (ruc, id, estado, motivo) {   // el equipo revisa un pago: confirmado | observado (solo la versión vigente de cada grupo)
      var c = CL[ruc], p = c.pagos.filter(function (x) { return x.id === id; })[0];
      p.estado = estado; p.motivo = estado === "observado" ? (motivo || null) : null; p.revisado = window.DEMO_AHORA();
    }
  };
  window.DEMO_RED = { fallos: 0 };     // pruebas: cuántas subidas fallan por «red» antes de dejar pasar
  window.DEMO_DEPOSITO = "";           // datos de depósito (vacío = no se muestra)
  window.DEMO_API_N = function () { return ++n; };
})();
