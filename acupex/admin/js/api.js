// Capa de datos del panel interno. Mismas funciones en demo y en Supabase.
// El rol (admin/operador) y el MFA los decide el SERVIDOR (staff_estado devuelve 'rol'; las RPC exigen aal2). Nada se guarda en el navegador salvo la sesión de Supabase.
(function () {
  var cfg = window.PORTAL_CONFIG || {};
  var esLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var esDemo = true; /* COPIA DE DEMOSTRACION: datos ficticios */
  // la pestaña recuerda la demo: los enlaces del sitio («Mi proceso») no llevan ?demo=1
  if (esLocal) try { if (esDemo) sessionStorage.setItem("acupex-demo", "1"); else esDemo = sessionStorage.getItem("acupex-demo") === "1"; } catch (e) {}
  // MFA: solo si config.js lo pide (REQUIERE_MFA === true). En demo se puede probar con ?mfa=1.
  window.ADM_MFA = (window.ADMIN_CONFIG && window.ADMIN_CONFIG.REQUIERE_MFA === true) || (esDemo && /(^|[?&])mfa=1(&|$)/.test(location.search));
  var Sb = (function () {
    var sb = null, mfa = null;
    function fn(cuerpo, token) {
      var h = { "Content-Type": "application/json", apikey: cfg.SUPABASE_ANON_KEY, Authorization: "Bearer " + (token || cfg.SUPABASE_ANON_KEY) };
      return fetch(cfg.SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/acceso", { method: "POST", headers: h, body: JSON.stringify(cuerpo) }).then(function (r) { return r.json(); });
    }
    function rpc(nombre, args) { return sb.rpc(nombre, args || {}).then(function (r) { if (r.error) throw new Error(r.error.message || "datos"); return r.data; }); }
    return {
      demo: false,
      hoy: function () { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); },
      iniciar: function () {
        if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return Promise.reject(new Error("sin_config"));
        return new Promise(function (res, rej) {
          var s = document.createElement("script"); s.src = "../portal/vendor/supabase.js"; s.onload = res; s.onerror = function () { rej(new Error("sin_libreria")); }; document.head.appendChild(s);
        }).then(function () { sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: false } }); });
      },
      sesion: function () {
        if (!window.ADM_MFA) return sb.auth.getSession().then(function (r) { return !!(r.data && r.data.session); });
        return sb.auth.mfa.getAuthenticatorAssuranceLevel().then(function (r) { return !!(r.data && r.data.currentLevel === "aal2"); });
      },
      login: function (usuario, clave) {
        if (!window.ADMLOG.usuarioValido(usuario)) return new Promise(function (_, rej) { setTimeout(function () { rej(new Error("credenciales")); }, 400); });   // mismo error y mismo tiempo que una clave mala
        return fn({ accion: "staff_login", email: window.ADMLOG.correoInterno(usuario), clave: clave }).then(function (r) {
          if (!r.sesion) throw new Error("credenciales");
          return sb.auth.setSession({ access_token: r.sesion.access_token, refresh_token: r.sesion.refresh_token });
        }).then(function (x) {
          if (x.error) throw new Error("credenciales");
          if (!window.ADM_MFA) return { paso: "ok" };   // MFA desactivado a pedido de Miguel
          return sb.auth.mfa.listFactors();
        }).then(function (f) {
          var ver = (f.data && f.data.totp || []).filter(function (t) { return t.status === "verified"; })[0];
          if (ver) {
            return sb.auth.mfa.challenge({ factorId: ver.id }).then(function (c) { if (c.error) throw c.error; mfa = { factorId: ver.id, challengeId: c.data.id }; return { paso: "mfa" }; });
          }
          // Nunca se enrola desde aal1: quien robe la clave podría registrar su propio TOTP. El alta del segundo factor la hace el administrador en persona.
          return sb.auth.signOut().then(function () { throw new Error("sin_mfa"); });
        });
      },
      verificarMfa: function (codigo) {
        if (!mfa) return Promise.reject(new Error("codigo"));
        return sb.auth.mfa.verify({ factorId: mfa.factorId, challengeId: mfa.challengeId, code: String(codigo).trim() }).then(function (r) {
          if (r.error) {   // nuevo desafío para reintentar
            return sb.auth.mfa.challenge({ factorId: mfa.factorId }).then(function (c) { if (c.data) mfa.challengeId = c.data.id; throw new Error("codigo"); });
          }
          mfa = null; return {};
        });
      },
      salir: function () { mfa = null; return sb ? sb.auth.signOut() : Promise.resolve(); },
      estado: function () { return rpc("staff_estado"); },
      revisarVenc: function () { return rpc("staff_revisar_vencimientos"); },
      setEstado: function (id, est, motivo) { return rpc("staff_set_estado", { p_doc: id, p_estado: est, p_motivo: motivo || null }); },
      vencer: function (id, motivo) { return rpc("staff_vencer", { p_doc: id, p_motivo: motivo }); },
      habilitar: function (cid, val) { return rpc("staff_habilitar", { p_cid: cid, p_valor: !!val }); },
      config: function (v) { return rpc("staff_config", { p_valor: v }); },
      guardarProg: function (filas) { return rpc("staff_guardar_prog", { p_filas: filas }); },
      // Cambios de cola y capacidad: una sola función de servidor (staff_cola_cambiar) valida, aplica y audita. staff_cola_restaurar deshace.
      cambiarCola: function (tipo, d, resumen) { return rpc("staff_cola_cambiar", { p_tipo: tipo, p_datos: d || {}, p_resumen: resumen || null }); },
      restaurarCola: function (sn) { return rpc("staff_cola_restaurar", { p_snap: sn }); },   // solo admin; devuelve {cambios:[{ruc,antes,despues,por_confirmar}]}
      recalcularCola: function () { return rpc("staff_recalcular_cola"); },   // el servidor recalcula con la función única y audita antes/después
      fijarFecha: function (cid, f) { return rpc("staff_fijar_fecha", { p_cid: cid, p_inicio: f || null }); },
      lote: function (p) {
        return rpc("staff_lote", { p_cid: p.cid, p_fecha: p.fecha, p_ticket: p.ticket, p_tn_h: p.tn_h, p_hum: p.hum, p_tn_n: p.tn_n, p_ley: p.ley, p_estado: p.estado, p_liq: p.liq, p_pag: p.pag, p_moneda: p.moneda });
      },
      pedido: function (cid, desc, ob) { return rpc("staff_pedido", { p_cid: cid, p_desc: desc, p_obligatorio: !!ob }); },
      auditoria: function () { return rpc("staff_auditoria"); },
      pagosLista: function () { return rpc("staff_pagos_lista"); },
      pagoRevisar: function (id, estado, motivo) { return rpc("staff_pago_revisar", { p_id: id, p_estado: estado, p_motivo: motivo || null }); },
      // Voucher de pago: enlace firmado de 60 s + auditoría obligatoria (falla cerrado si no se puede auditar).
      urlPago: function (ruta, id) {
        return sb.storage.from("documentos").createSignedUrl(ruta, 60, { download: true }).then(function (r) {
          if (r.error || !r.data) throw new Error("archivo");
          return sb.rpc("staff_log_abrir_pago", { p_pago: id }).then(function (x) { if (x.error) throw new Error("auditoria"); return r.data.signedUrl; });
        });
      },
      equipoLista: function () { return rpc("staff_lista"); },
      // El servidor genera el usuario definitivo (iniciales, con número si choca) y devuelve {usuario}.
      altaEquipo: function (p) {
        return sb.auth.getSession().then(function (s) {
          return fn({ accion: "alta_staff", nombre: p.nombre, rol: p.rol }, s.data.session && s.data.session.access_token);
        }).then(function (r) { if (r.error || !r.usuario) throw new Error(r.error || "datos"); return { usuario: r.usuario, clave_temporal: r.clave_temporal }; });
      },
      alta: function (p) {
        return sb.auth.getSession().then(function (s) {
          return fn({ accion: "alta", ruc: p.ruc, nombre: p.nombre, persona: p.persona, email: p.email }, s.data.session && s.data.session.access_token);
        }).then(function (r) { if (r.error) throw new Error(r.error); return r; });
      },
      // Enlace firmado de 60 s. El archivo NUNCA se incrusta: solo se descarga (dato no confiable). Si la auditoría de apertura falla, NO se entrega el enlace (staff_log_abrir debe existir).
      urlDoc: function (ruta, id) {
        return sb.storage.from("documentos").createSignedUrl(ruta, 60, { download: true }).then(function (r) {
          if (r.error || !r.data) throw new Error("archivo");
          return sb.rpc("staff_log_abrir", { p_doc: id }).then(function (x) { if (x.error) throw new Error("auditoria"); return r.data.signedUrl; });
        });
      }
    };
  })();
  window.ADM_API = esDemo ? window.ADM_DEMO.crear() : Sb;
  window.ADM_ES_DEMO = esDemo;
})();
