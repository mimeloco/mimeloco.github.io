// MODO DEMO (?demo=1, solo localhost): equipo y clientes 100% FICTICIOS. Sin red. Imita las reglas del servidor.
// Entrar: usuario MEMF (administrador) u OLFD (operador), clave y código del aviso de pantalla.
(function () {
  var HOY = "2026-12-03";
  var DEMO_CLAVE = "Demo-Equipo-2026", DEMO_COD = "123456";
  var CAT = window.CATALOGO, LG = window.LOGICA, AL = window.ADMLOG;
  function tipos() {
    return CAT.DOCS.map(function (t) {
      return { codigo: t.c, ambito: t.a, bloque: t.b, obligatorio: !!t.ob, aplica_natural: t.nat !== false, requiere_vence: !!t.vence, vigencia_dias: t.vd || null,
        es_formulario: !!(t.form || t.bank), es_sensible: !!(t.bank || t.c === "ficha_registro") };
    });
  }
  var n = 0;
  function crear() {
    var S = { rol: "admin", clientes: [], lotes: [], docs: [], pedidos: [], prog: [], tipos: tipos(), capacidad: 300, paradas: [], orden: [], secado: { config: window.CAPCOLA.cfgDefecto(), defecto: "parcial", real: {}, pronostico: {}, por_confirmar: true } }, AUD = [], idc = 0;
    function cli(nombre, ruc, persona, hab, habf, claveOk) {
      var c = { id: "c" + (++idc), ruc: ruc, nombre: nombre, persona: persona, email: "contacto" + idc + "@demo.invalid", activo: true, clave_propia: claveOk !== false, habilitado: hab, habilitado_fecha: habf || null, creado: "2026-11-01T10:00:00Z" };
      S.clientes.push(c); return c;
    }
    function doc(c, tipo, estado, vence, extra) {
      var d = { id: ++n, cliente_id: c.id, tipo: tipo, ref: "", version: 1, ruta: "demo/" + c.ruc + "/" + tipo + ".pdf", nombre_orig: tipo + ".pdf", mime: "application/pdf", bytes: 120000,
        datos: null, bancarios: null, vence: vence || null, estado: estado, motivo: null, subido: "2026-11-20T10:00:00Z", revisado: null, revisado_por: null };
      for (var k in extra) d[k] = extra[k];
      S.docs.push(d); return d;
    }
    // Los 10 clientes salen del conjunto compartido con el portal (portal/js/demo_datos.js).
    var SEED = window.DEMO_SEED, PAGOS = [];
    S.capacidad = SEED.capacidad; S.paradas = JSON.parse(JSON.stringify(SEED.paradas));
    S.secado = { config: window.CAPCOLA.cfgDefecto(), defecto: SEED.clima.defecto, real: Object.assign({}, SEED.clima.real), pronostico: Object.assign({}, SEED.clima.pronostico), quien: { "2026-12-01": "OLFD", "2026-12-02": "OLFD" }, por_confirmar: true };
    SEED.clientes.forEach(function (sc) {
      var c = cli(sc.nombre, sc.ruc, sc.persona, sc.habilitado, sc.hab_fecha, sc.claveOk); c.email = sc.email; c.creado = sc.creado;
      SEED.docsDe(sc).forEach(function (d) {
        var ex = { ref: d.ref, motivo: d.motivo, revisado_por: d.motivo ? "OLFD" : null };
        if (d.tipo === "ficha_registro") { ex.ruta = null; ex.nombre_orig = null; ex.mime = null; ex.bytes = null; ex.datos = { razon_social: c.nombre, ruc: c.ruc, rep_nombre: "Persona Ficticia Uno", rep_dni: "00000001", rep_cargo: "Gerente" }; }
        if (d.tipo === "datos_bancarios") { ex.ruta = null; ex.nombre_orig = null; ex.mime = null; ex.bytes = null; ex.bancarios = { banco: "BCP", cuenta: "193000000000" + (10 + sc.n), titular: c.nombre, doc_titular: c.ruc }; }
        doc(c, d.tipo, d.estado, d.vence, ex);
      });
      sc.lotes.forEach(function (l) {
        S.lotes.push({ id: ++n, cliente_id: c.id, fecha: l.fecha, ticket: l.ticket, tn_humedas: l.tn_humedas, humedad_pct: l.humedad_pct, tn_netas: l.tn_netas, ley_cu_pct: l.ley_cu_pct, estado: l.estado,
          monto_liquidado: l.monto_liquidado, monto_pagado: l.monto_pagado, moneda: "PEN", codigo_lote: null, hitos: l.hitos, actualizado: l.fecha + "T10:00:00Z" });
      });
      sc.pedidos.forEach(function (p) { S.pedidos.push({ id: p.id, cliente_id: c.id, descripcion: p.descripcion, obligatorio: !!p.obligatorio, creado: "2026-11-25T10:00:00Z" }); });
      sc.pagos.forEach(function (p) { pago(c, p.grupo, p.version, p.tipo, p.monto, p.moneda, p.fecha, p.banco, p.op, p.estado, p.motivo); });
      var g = sc.prog;
      if (g || sc.fijada) {
        var f = Object.assign({ cliente_id: c.id, manual_inicio: sc.fijada || null, nota: g && g.cambio_nota || null, conflicto: null, ultima_estimacion: null }, g || {});
        delete f.cambio_nota; S.prog.push(f);
      }
    });
    AUD.push({ id: 1, ts: "2026-11-30T15:00:00Z", usuario: "MEMF", accion: "habilitar", detalle: { cliente: S.clientes[3].id } });

    function pago(c, grupo, ver, tipo, monto, moneda, fecha, banco, op, estado, motivo, extra) {
      var p = { id: ++n, cliente_id: c.id, grupo: grupo, version: ver, tipo: tipo, monto: monto, moneda: moneda, fecha_deposito: fecha, banco: banco, operacion: op, observacion: null,
        ruta: "demo/" + c.ruc + "/pago/" + op + ".pdf", nombre_orig: "voucher-" + op + ".pdf", mime: "application/pdf", bytes: 90000, estado: estado, motivo: motivo || null,
        creado: fecha + "T15:00:00Z", revisado: estado === "en_evaluacion" ? null : fecha + "T18:00:00Z", revisado_por: estado === "en_evaluacion" ? null : "OLFD", ruc: c.ruc, cliente: c.nombre };
      for (var k in extra) p[k] = extra[k];
      PAGOS.push(p); return p;
    }
    PAGOS.forEach(function (p) { p.vigente = !PAGOS.some(function (q) { return q.grupo === p.grupo && q.version > p.version; }); });
    var EQUIPO = [{ usuario: "MEMF", nombre: "Mónica Elena Muestra Ficticia", rol: "admin" }, { usuario: "OLFD", nombre: "Óscar Luis Ficticio Demo", rol: "operador" }];
    var usuario = null, pend = null, aal2 = false, rolSes = "admin";
    function exigir(admin) { if (!aal2) throw new Error("sin_permiso"); if (admin && rolSes !== "admin") throw new Error("sin_permiso"); }
    function aud(a, d) { AUD.unshift({ id: AUD.length + 1, ts: (HOY + 'T' + new Date().toISOString().slice(11)), usuario: usuario, accion: a, detalle: d }); }
    function copia(x) { return JSON.parse(JSON.stringify(x)); }
    function cl(id) { for (var i = 0; i < S.clientes.length; i++) if (S.clientes[i].id === id) return S.clientes[i]; throw new Error("no_existe"); }
    function cierraCompuerta(c) { c.habilitado = false; c.habilitado_fecha = null; }
    function revisar() {
      var k = 0; S.clientes.forEach(function (c) { if (c.habilitado && !AL.avance(S, c, HOY).completo) { cierraCompuerta(c); k++; } }); return k;
    }
    return {
      demo: true, hoy: function () { return HOY; }, iniciar: function () { return Promise.resolve(); }, sesion: function () { return Promise.resolve(aal2); },
      mfa: !!window.ADM_MFA,
      login: function (u, clave) {
        u = String(u || "").trim().toUpperCase();
        if (u === "ADMIN" && clave === "admin") { u = "MEMF"; clave = DEMO_CLAVE; }   // acceso fácil para socios (solo en la copia demo)
        var m = EQUIPO.filter(function (e) { return e.usuario === u; })[0];
        return new Promise(function (res, rej) {
          setTimeout(function () { if (!m || clave !== DEMO_CLAVE) rej(new Error("credenciales")); else if (!window.ADM_MFA) { usuario = m.usuario; rolSes = m.rol; aal2 = true; res({ paso: "ok" }); } else { pend = m; res({ paso: "mfa" }); } }, 60);   // mismo error y tiempo exista o no el usuario
        });
      },
      verificarMfa: function (codigo) {
        if (!pend || codigo !== DEMO_COD) return Promise.reject(new Error("codigo"));
        usuario = pend.usuario; rolSes = pend.rol; aal2 = true; pend = null; return Promise.resolve({ usuario: usuario, rol: rolSes });
      },
      salir: function () { usuario = null; aal2 = false; pend = null; return Promise.resolve(); },
      estado: function () { exigir(); var x = copia(S); x.rol = rolSes; if (rolSes !== "admin") x.docs.forEach(function (d) { d.bancarios = null; }); return Promise.resolve(x); },
      revisarVenc: function () { exigir(); var k = revisar(); if (k) aud("compuerta_cerrada_por_vencimiento", { clientes: k }); return Promise.resolve(k); },
      setEstado: function (id, est, motivo) {
        exigir(); if (["en_revision", "aprobado", "observado"].indexOf(est) < 0) throw new Error("estado");
        if (est === "observado" && (!motivo || motivo.trim().length < 3)) return Promise.reject(new Error("falta_motivo"));
        var d = S.docs.filter(function (x) { return x.id === id; })[0]; if (!d) return Promise.reject(new Error("no_existe"));
        d.estado = est; d.motivo = est === "observado" ? motivo.trim().slice(0, 500) : null; d.revisado = (HOY + 'T' + new Date().toISOString().slice(11)); d.revisado_por = usuario;
        if (est !== "aprobado") { var c = cl(d.cliente_id); var t = S.tipos.filter(function (x) { return x.codigo === d.tipo; })[0]; if (t && t.ambito === "cliente" && c.habilitado) cierraCompuerta(c); }
        aud("doc_" + est, { doc: id, motivo: motivo || null }); return Promise.resolve();
      },
      vencer: function (id, motivo) {
        exigir(); if (!motivo || motivo.trim().length < 3) return Promise.reject(new Error("falta_motivo"));
        var d = S.docs.filter(function (x) { return x.id === id; })[0]; if (!d) return Promise.reject(new Error("no_existe"));
        d.vence = "2026-12-02"; d.motivo = motivo.trim(); var c = cl(d.cliente_id); if (c.habilitado) cierraCompuerta(c);
        aud("doc_vencer", { doc: id, motivo: motivo }); return Promise.resolve();
      },
      habilitar: function (cid, val) {
        try { exigir(true); var c = cl(cid);
          if (val && !c.habilitado && !AL.avance(S, c, HOY).completo) throw new Error("No se puede habilitar: faltan documentos obligatorios aprobados y vigentes");
          if (val && !c.habilitado) c.habilitado_fecha = (HOY + 'T' + new Date().toISOString().slice(11)); if (!val) c.habilitado_fecha = null; c.habilitado = !!val;
          aud(val ? "habilitar" : "deshabilitar", { cliente: cid }); return Promise.resolve();
        } catch (e) { return Promise.reject(e); }
      },
      config: function (v) { try { exigir(true); if (!(v > 0) || v > 100000) throw new Error("valor"); S.capacidad = v; aud("capacidad", { tn_dia: v }); return Promise.resolve(); } catch (e) { return Promise.reject(e); } },
      guardarProg: function (filas) {
        try { exigir(); filas.forEach(function (f) {
          var g = AL.progDe(S, f.cliente_id);
          if (!g) { g = { cliente_id: f.cliente_id, manual_inicio: null, inicio_anterior: null, fin_anterior: null, cambio: null }; S.prog.push(g); }
          if (g.inicio !== f.inicio || g.fin !== f.fin) { g.inicio_anterior = g.inicio || null; g.fin_anterior = g.fin || null; g.cambio = (HOY + 'T' + new Date().toISOString().slice(11)); }
          if (g.inicio !== f.inicio || g.fin !== f.fin) g.nota = f.nota || "Fecha actualizada";
          g.tn_cola = f.tn_cola; g.dias = f.dias; g.menos_de_un_dia = f.menos_de_un_dia; g.inicio = f.inicio; g.fin = f.fin; g.manual = f.manual;
          g.secado_ini = f.secado_ini || null; g.secado_fin = f.secado_fin || null; g.por_confirmar = !!f.por_confirmar; g.conflicto = f.conflicto || null; g.ultima_estimacion = f.ultima_estimacion || null;
        }); aud("cola_recalculada", { filas: filas.length }); return Promise.resolve(filas.length); } catch (e) { return Promise.reject(e); }
      },
      // Cambio de cola (única puerta): capacidad, fecha, orden, parada, secadoReal, secadoPron, secadoConfig. Audita quién, qué y el resumen antes → después.
      cambiarCola: function (tipo, d, resumen) {
        try { exigir(tipo === "capacidad" || tipo === "secadoConfig"); AL.aplicarCambio(S, tipo, tipo === "secadoReal" ? Object.assign({ quien: usuario }, d) : d, HOY);
          aud("cola_" + tipo, { datos: d, resumen: resumen || null }); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
      },
      recalcularCola: function () { try { exigir(); var f = AL.calcularCola(S, HOY).map(function (x) { x.nota = "Fecha actualizada"; return x; }); return this.guardarProg(f); } catch (e) { return Promise.reject(e); } },
      restaurarCola: function (sn) { try { exigir(true); AL.restaurarCola(S, sn); aud("cola_deshacer", {}); return Promise.resolve(); } catch (e) { return Promise.reject(e); } },
      fijarFecha: function (cid, f) {
        try { exigir(); var g = AL.progDe(S, cid);
          if (!g) { g = { cliente_id: cid, tn_cola: 0, dias: 0, menos_de_un_dia: false, inicio: f, fin: f, manual: !!f, inicio_anterior: null, fin_anterior: null, cambio: null }; S.prog.push(g); }
          g.manual_inicio = f || null; aud("fecha_manual", { cliente: cid, inicio: f || null }); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
      },
      lote: function (p) {
        try { exigir(); var ex = S.lotes.filter(function (l) { return l.cliente_id === p.cid && l.ticket === p.ticket; })[0];
          var v = { cliente_id: p.cid, fecha: p.fecha, ticket: p.ticket, tn_humedas: p.tn_h, humedad_pct: p.hum, tn_netas: p.tn_n, ley_cu_pct: p.ley, estado: p.estado, monto_liquidado: p.liq, monto_pagado: p.pag, moneda: p.moneda };
          if (ex) Object.assign(ex, v); else S.lotes.push(Object.assign({ id: ++n, codigo_lote: null, hitos: null, actualizado: HOY }, v));
          aud("lote", { cliente: p.cid, ticket: p.ticket, estado: p.estado }); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
      },
      pedido: function (cid, desc, ob) {
        try { exigir(); S.pedidos.push({ id: ++n, cliente_id: cid, descripcion: desc, obligatorio: !!ob, creado: HOY }); var c = cl(cid); if (ob && c.habilitado) cierraCompuerta(c);
          aud("pedido_extra", { cliente: cid, desc: desc }); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
      },
      auditoria: function () { try { exigir(true); return Promise.resolve(copia(AUD)); } catch (e) { return Promise.reject(e); } },
      pagosLista: function () { try { exigir(); return Promise.resolve({ pagos: copia(PAGOS), datos_deposito: null, requiere_pago_maquila: "false" }); } catch (e) { return Promise.reject(e); } },
      pagoRevisar: function (id, estado, motivo) {
        try { exigir(); if (["confirmado", "observado"].indexOf(estado) < 0) throw new Error("estado");
          if (estado === "observado" && (!motivo || motivo.trim().length < 3)) throw new Error("falta_motivo");
          var p = PAGOS.filter(function (x) { return x.id === id; })[0]; if (!p) throw new Error("no_existe"); if (!p.vigente) throw new Error("version_vieja");
          p.estado = estado; p.motivo = estado === "observado" ? motivo.trim().slice(0, 500) : null; p.revisado = (HOY + 'T' + new Date().toISOString().slice(11)); p.revisado_por = usuario;
          aud("pago_" + estado, { pago: id, grupo: p.grupo, motivo: motivo || null }); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
      },
      urlPago: function (ruta, id) { exigir(); aud("pago_abrir", { pago: id }); return Promise.resolve(null); },
      equipoLista: function () { try { exigir(true); return Promise.resolve(copia(EQUIPO)); } catch (e) { return Promise.reject(e); } },
      altaEquipo: function (p) {
        try { exigir(true);
          if ( ["admin", "operador"].indexOf(p.rol) < 0) throw new Error("datos");
          var u = AL.usuarioUnico(p.nombre, EQUIPO.map(function (e) { return e.usuario; })); if (!u) throw new Error("datos");
          EQUIPO.push({ usuario: u, nombre: p.nombre.trim(), rol: p.rol }); aud("alta_equipo", { usuario: u, rol: p.rol }); return Promise.resolve({ usuario: u, clave_temporal: "demo-" + Math.random().toString(36).slice(2, 10) });
        } catch (e) { return Promise.reject(e); }
      },
      alta: function (p) {
        try { exigir(true);
          if (!AL.rucValido(p.ruc) || String(p.nombre || "").trim().length < 3 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email || "")) throw new Error("datos");
          if (S.clientes.some(function (c) { return c.ruc === p.ruc; })) throw new Error("cliente");
          S.clientes.push({ id: "c" + (++idc), ruc: p.ruc, nombre: p.nombre.trim(), persona: p.persona, email: p.email.toLowerCase(), activo: true, clave_propia: false, habilitado: false, habilitado_fecha: null, creado: HOY + "T12:00:00Z" });
          aud("alta_cliente", { ruc: p.ruc, persona: p.persona }); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
      },
      urlDoc: function (ruta, id) { exigir(); aud("doc_abrir", { doc: id }); return Promise.resolve(null); },   // demo: no hay archivos reales
      DEMO_AVISO: "MODO DEMO · datos ficticios · para entrar: usuario admin, clave admin · otras cuentas: MEMF (administrador) u OLFD (operador), clave " + DEMO_CLAVE + (window.ADM_MFA ? " · código " + DEMO_COD : "") + " · hoy 03/12/2026"
    };
  }
  window.ADM_DEMO = { crear: crear, HOY: HOY };
})();
