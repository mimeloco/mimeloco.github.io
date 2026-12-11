// Capa de datos. Dos versiones con la misma forma:
//   ApiDemo     -> datos ficticios en memoria (?demo=1, solo localhost)
//   ApiSupabase -> Supabase real (Auth + RLS + Storage privado) y función Edge "acceso"
(function () {
  var cfg = window.PORTAL_CONFIG || {};
  var esLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var esDemo = true; /* COPIA DE DEMOSTRACION: datos ficticios */
  // la pestaña recuerda la demo: los enlaces del sitio («Mi proceso») no llevan ?demo=1
  if (esLocal) try { if (esDemo) sessionStorage.setItem("acupex-demo", "1"); else esDemo = sessionStorage.getItem("acupex-demo") === "1"; } catch (e) {}
  function esperar(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function leerBytes(archivo) {
    if (archivo.slice && archivo.slice(0, 8).arrayBuffer) return archivo.slice(0, 8).arrayBuffer().then(function (b) { return new Uint8Array(b); });
    return Promise.resolve(archivo.__bytes || new Uint8Array(0));   // jsdom: pruebas
  }
  function validar(archivo) {
    return leerBytes(archivo).then(function (b) {
      var v = window.SUBIDA.validar(archivo, b);
      if (!v.ok) throw new Error(v.error);
      return v;
    });
  }

  function venceReal(tipo, v) { var d = window.CATALOGO.porCodigo(tipo); return d && d.vd && v ? addDias(v, d.vd) : (v || null); }
  function addDias(f, n) { var p = f.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n)).toISOString().slice(0, 10); }

  // ---------------- DEMO ----------------
  var ApiDemo = (function () {
    var actual = null, pendiente = null;
    function cl() { return window.DEMO_CLIENTES[actual]; }
    function bloqueado(filas) {   // la versión más nueva está aprobada y vigente
      var u = filas.slice().sort(function (a, b) { return b.version - a.version; })[0];
      return !!u && u.estado === "aprobado" && !(u.vence && u.vence < window.DEMO_HOY);
    }
    function tiposDemo() { return window.CATALOGO.DOCS.map(function (t) { return { codigo: t.c, ambito: t.a, obligatorio: t.ob, aplica_natural: t.nat !== false, requiere_vence: !!t.vence || !!t.vd, vigencia_dias: t.vd || null, es_formulario: !!(t.form || t.bank), bloque: t.b }; }); }
    var fallos = {};
    return {
      demo: true,
      hoy: function () { return window.DEMO_HOY; },
      iniciar: function () { return Promise.resolve(); },
      sesion: function () { return Promise.resolve(false); },
      login: function (ruc, clave) {
        if (String(ruc || "").trim().toLowerCase() === "admin" && clave === "admin") { ruc = "20000000001"; clave = "Demo-Portal-2026"; }   // acceso fácil para socios (solo demo)
        return esperar(60).then(function () {
          var c = window.DEMO_CLIENTES[ruc], bl = fallos[ruc] || { n: 0, hasta: 0 };
          if (bl.hasta > Date.now()) throw new Error("credenciales");      // demo: mismo bloqueo que el servidor (5 intentos, 15 min)
          if (!c || c.clave !== clave) { if (c) { bl.n++; if (bl.n >= 5) { bl.n = 0; bl.hasta = Date.now() + 15 * 60000; } fallos[ruc] = bl; } throw new Error("credenciales"); }
          fallos[ruc] = { n: 0, hasta: 0 };
          if (!c.claveOk) { pendiente = ruc; return { paso: "codigo" }; }
          actual = ruc; return { paso: "ok" };
        });
      },
      codigo: function (ruc, codigo) {
        return esperar(60).then(function () {
          var c = window.DEMO_CLIENTES[pendiente];
          if (!c || c.codigo !== codigo) throw new Error("codigo");
          actual = pendiente; pendiente = null; return { paso: "ok" };
        });
      },
      staffLogin: function (email, clave) {
        return esperar(60).then(function () {
          if (!(email === "admin" && clave === "admin") && (email !== "equipo@demo.invalid" || clave !== "Demo-Equipo-2026")) throw new Error("credenciales");
          return { paso: "mfa" };
        });
      },
      olvide: function () { return esperar(60).then(function () { return { ok: true }; }); },
      estado: function () { return Promise.resolve({ clavePropia: cl().claveOk }); },
      cambiarClave: function (nueva) {
        return esperar(60).then(function () {
          var motivo = window.CLAVE.claveDebil(nueva, actual);
          if (motivo || nueva === cl().clave) throw new Error("debil");
          cl().clave = nueva; cl().claveOk = true;
        });
      },
      datos: function () {
        var c = cl();
        return Promise.resolve({
          cliente: { nombre: c.nombre, ruc: actual, persona: c.persona || "juridica", habilitado: c.habilitado, habilitado_fecha: c.hab_fecha || null },
          lotes: c.lotes.slice(), tipos: tiposDemo(), docs: c.docs.map(function (d) { return Object.assign({}, d); }),
          pedidos: c.pedidos.slice(), prog: c.prog ? Object.assign({}, c.prog) : null
        });
      },
      subir: function (tipo, ref, archivo, vence, onProg) {
        return validar(archivo).then(function (v) {
          return window.SUBIDA.hash(archivo).then(function (hh) {
            return esperar(40).then(function () {
              if (window.DEMO_RED && window.DEMO_RED.fallos > 0) { window.DEMO_RED.fallos--; throw new Error("red"); }   // simula corte de red
              if (onProg) onProg(50);
              var c = cl(), ruta = window.SUBIDA.ruta(actual, tipo, archivo.name, v.ext, hh);
              var ya = c.docs.filter(function (d) { return d.ruta === ruta; })[0];
              if (ya) return ya.version;                                           // reintento del mismo archivo: no duplica
              var prev = c.docs.filter(function (d) { return d.tipo === tipo && (d.ref || "") === (ref || ""); });
              if (bloqueado(prev)) throw new Error("bloqueado");                   // aprobado y vigente: no se reemplaza
              var ver = prev.reduce(function (m, d) { return Math.max(m, d.version); }, 0) + 1;
              c.docs.push({ id: window.DEMO_API_N(), tipo: tipo, ref: ref || "", version: ver, ruta: ruta, nombre_orig: window.SUBIDA.sanear(archivo.name) + "." + v.ext,
                mime: v.mime, bytes: archivo.size, vence: venceReal(tipo, vence), estado: "subido", motivo: null, subido: window.DEMO_AHORA(), datos: null });
              if (onProg) onProg(100);
              return ver;
            });
          });
        });
      },
      guardarFicha: function (datos) {
        return esperar(60).then(function () {
          var c = cl(), prev = c.docs.filter(function (d) { return d.tipo === "ficha_registro"; });
          c.docs.push({ id: window.DEMO_API_N(), tipo: "ficha_registro", ref: "", version: prev.length + 1, ruta: null, nombre_orig: null, mime: null, bytes: null, vence: null, estado: "subido", motivo: null, subido: window.DEMO_AHORA(), datos: datos });
          c.habilitado = false; return prev.length + 1;
        });
      },
      guardarBancarios: function (b) {
        return esperar(60).then(function () {
          var c = cl(), nom = window.CLAVE.palabras(b.titular), cn = window.CLAVE.palabras(c.nombre);
          var okDoc = b.doc === actual || ((c.persona === "natural") && b.doc === actual.slice(2, 10));
          var sub = function (x, y) { return x.length && x.every(function (w) { return y.indexOf(w) >= 0; }); };
          if (!okDoc || !(sub(nom, cn) || sub(cn, nom))) throw new Error("titular");
          if (!/^[0-9]{14,20}$/.test(b.cuenta)) throw new Error("cuenta");
          var prev = c.docs.filter(function (d) { return d.tipo === "datos_bancarios"; });
          if (bloqueado(prev)) throw new Error("bloqueado");
          c.docs.push({ id: window.DEMO_API_N(), tipo: "datos_bancarios", ref: "", version: prev.length + 1, ruta: null, nombre_orig: null, mime: null, bytes: null, vence: null, estado: "subido", motivo: null, subido: window.DEMO_AHORA(), datos: null, cifrado: true });
          c.habilitado = false; return prev.length + 1;
        });
      },
      // ---- pagos del cliente a la planta (informativo) ----
      pagosDatos: function () {
        var c = cl(); c.pagos = c.pagos || [];
        return Promise.resolve({ pagos: c.pagos.map(function (p) { return Object.assign({}, p); }), config: { datos_deposito: window.DEMO_DEPOSITO || null }, maquila: c.maquila || null });
      },
      subirComprobante: function (archivo, onProg) {
        return validar(archivo).then(function (v) {
          return window.SUBIDA.hash(archivo).then(function (hh) {
            return esperar(40).then(function () {
              if (window.DEMO_RED && window.DEMO_RED.fallos > 0) { window.DEMO_RED.fallos--; throw new Error("red"); }
              if (onProg) onProg(100);
              return { ruta: window.SUBIDA.ruta(actual, "pago", archivo.name, v.ext, hh), nombre: window.SUBIDA.sanear(archivo.name) + "." + v.ext, mime: v.mime, bytes: archivo.size };
            });
          });
        });
      },
      registrarPago: function (p) {
        return esperar(40).then(function () {
          var c = cl(); c.pagos = c.pagos || [];
          if (["maquila", "adelanto", "otro"].indexOf(p.tipo) < 0) throw new Error("tipo");
          if (["PEN", "USD"].indexOf(p.moneda) < 0) throw new Error("moneda");
          if (!(p.monto > 0)) throw new Error("monto");
          if (!p.fecha || p.fecha > window.DEMO_TOPE) throw new Error("fecha");
          if (!p.banco || p.banco.trim().length < 2) throw new Error("banco");
          if (!p.operacion || p.operacion.trim().length < 3) throw new Error("operacion");
          var ya = c.pagos.filter(function (x) { return x.ruta === p.ruta; })[0];
          if (ya) { if (String(ya.operacion).trim() === String(p.operacion).trim() && Number(ya.monto) === Number(p.monto)) return ya.grupo; throw new Error("duplicado"); }   // reintento del mismo pago: idempotente; el mismo comprobante en otro pago: se avisa
          var ver = 1, grupo = null;
          if (p.grupo) {
            var h = c.pagos.filter(function (x) { return x.grupo === p.grupo; }).sort(function (a, b) { return b.version - a.version; })[0];
            if (!h) throw new Error("no_existe");
            if (h.estado === "confirmado") throw new Error("bloqueado");
            ver = h.version + 1; grupo = p.grupo;
          }
          var id = window.DEMO_API_N(); grupo = grupo || id;
          c.pagos.push({ id: id, grupo: grupo, version: ver, tipo: p.tipo, monto: Math.round(p.monto * 100) / 100, moneda: p.moneda, fecha_deposito: p.fecha, banco: p.banco.trim(), operacion: p.operacion.trim(),
            observacion: p.obs || null, ruta: p.ruta, nombre_orig: p.nombre, mime: p.mime, bytes: p.bytes, estado: "en_evaluacion", motivo: null, creado: window.DEMO_AHORA(), revisado: null });
          return grupo;
        });
      },
      urlDoc: function () { return Promise.resolve(null); },
      salir: function () { actual = null; pendiente = null; return Promise.resolve(); }
    };
  })();

  // ---------------- SUPABASE ----------------
  var ApiSupabase = (function () {
    var sb = null, onRecovery = function () {};
    function funcion(cuerpo, token) {
      var h = { "Content-Type": "application/json", apikey: cfg.SUPABASE_ANON_KEY, Authorization: "Bearer " + (token || cfg.SUPABASE_ANON_KEY) };
      return fetch(cfg.SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/acceso", { method: "POST", headers: h, body: JSON.stringify(cuerpo) })
        .then(function (r) { return r.json(); });
    }
    function poner(r) {
      return sb.auth.setSession({ access_token: r.sesion.access_token, refresh_token: r.sesion.refresh_token })
        .then(function (x) { if (x.error) throw new Error("sesion"); return { paso: "ok" }; });
    }
    function redError(e) { return (e && (e.name === "TypeError" || /fetch|network/i.test(String(e.message)))) ? new Error("red") : e; }
    // Subida idempotente: si el objeto ya existe (reintento) se sigue con el registro
    function subirObjeto(path, archivo, mime) {
      return sb.storage.from("documentos").upload(path, archivo, { contentType: mime, upsert: false }).then(function (u) {
        if (u.error && !/exist|duplicate|409/i.test(String(u.error.message) + String(u.error.statusCode))) throw (/fetch|network/i.test(String(u.error.message)) ? new Error("red") : new Error("subida"));
      });
    }
    function ok(r) { if (r.error) throw new Error(r.error.message || "datos"); return r.data; }
    return {
      demo: false,
      hoy: function () { return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()); },
      alRecuperar: function (f) { onRecovery = f; },
      iniciar: function () {
        if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return Promise.reject(new Error("sin_config"));
        return new Promise(function (res, rej) {
          var s = document.createElement("script");
          s.src = cfg.SUPABASE_JS || "vendor/supabase.js"; s.onload = res; s.onerror = function () { rej(new Error("sin_libreria")); };
          document.head.appendChild(s);
        }).then(function () {
          sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: true, detectSessionInUrl: true } });
          sb.auth.onAuthStateChange(function (ev) { if (ev === "PASSWORD_RECOVERY") onRecovery(); });
        });
      },
      sesion: function () { return sb.auth.getSession().then(function (r) { return !!(r.data && r.data.session); }); },
      login: function (ruc, clave) {
        return funcion({ accion: "login", ruc: ruc, clave: clave }).then(function (r) {
          if (r.paso === "codigo") return { paso: "codigo" };
          if (r.sesion) return poner(r);
          if (r.error === "envio") throw new Error("envio");
          throw new Error("credenciales");
        });
      },
      codigo: function (ruc, codigo) {
        return funcion({ accion: "codigo", ruc: ruc, codigo: codigo }).then(function (r) { if (r.sesion) return poner(r); throw new Error("codigo"); });
      },
      staffLogin: function (email, clave) {
        return funcion({ accion: "staff_login", email: email, clave: clave }).then(function (r) {
          if (r.sesion) return poner(r).then(function () { return { paso: "mfa" }; });
          throw new Error("credenciales");
        });
      },
      olvide: function (ruc) { return funcion({ accion: "olvide", ruc: ruc }).then(function () { return { ok: true }; }, function () { return { ok: true }; }); },
      estado: function () {
        return sb.from("clientes").select("clave_propia").limit(1).maybeSingle().then(function (r) { return { clavePropia: !!(r.data && r.data.clave_propia) }; });
      },
      // La clave nueva la valida y aplica el SERVIDOR (rechaza claves débiles); el navegador no puede saltarse la regla.
      cambiarClave: function (nueva, consentimiento) {
        return sb.auth.getSession().then(function (s) {
          var tk = s.data && s.data.session && s.data.session.access_token;
          return funcion({ accion: "clave", nueva: nueva, consentimiento: !!consentimiento }, tk);
        }).then(function (r) {
          if (r.error) throw new Error(r.error === "debil" ? "debil" : "clave");
          return sb.auth.refreshSession();
        });
      },
      datos: function () {
        return Promise.all([
          sb.from("clientes").select("nombre,ruc,persona,habilitado,habilitado_fecha").limit(1).single(),
          sb.from("lotes").select("ticket,fecha,tn_humedas,humedad_pct,tn_netas,ley_cu_pct,estado,monto_liquidado,monto_pagado,moneda,hitos,codigo_lote").order("fecha", { ascending: false }),
          sb.from("doc_tipos").select("codigo,ambito,bloque,obligatorio,aplica_natural,requiere_vence,vigencia_dias,es_formulario"),
          sb.from("documentos").select("id,tipo,ref,version,ruta,nombre_orig,mime,bytes,datos,vence,estado,motivo,subido").order("version"),
          sb.from("pedidos_extra").select("id,descripcion,obligatorio"),
          sb.from("programacion").select("tn_cola,dias,menos_de_un_dia,inicio,fin,manual,inicio_anterior,fin_anterior,cambio,secado_ini,secado_fin,por_confirmar,ultima_estimacion,cambio_nota").maybeSingle()
        ]).then(function (r) {
          return { cliente: ok(r[0]), lotes: ok(r[1]) || [], tipos: ok(r[2]) || [], docs: ok(r[3]) || [], pedidos: ok(r[4]) || [], prog: r[5].data || null };
        });
      },
      subir: function (tipo, ref, archivo, vence, onProg) {
        var ruc, v, path;
        return validar(archivo).then(function (vv) { v = vv; return window.SUBIDA.hash(archivo); }).then(function (hh) {
          return sb.from("clientes").select("ruc").limit(1).single().then(function (c) {
            ruc = ok(c).ruc; path = window.SUBIDA.ruta(ruc, tipo, archivo.name, v.ext, hh);   // huella en la ruta: reintento = mismo objeto
            if (onProg) onProg(30);
            return subirObjeto(path, archivo, v.mime);
          });
        }).then(function () {
          if (onProg) onProg(80);
          return sb.rpc("registrar_documento", { p_tipo: tipo, p_ref: ref || "", p_ruta: path, p_nombre: window.SUBIDA.sanear(archivo.name) + "." + v.ext, p_mime: v.mime, p_bytes: archivo.size, p_vence: vence || null });
        }).then(function (r) {
          if (r.error) throw new Error(/bloqueado_aprobado/.test(r.error.message) ? "bloqueado" : /emision/.test(r.error.message) ? "emision" : "registro");
          if (onProg) onProg(100); return r.data;
        }, function (e) { throw redError(e); });
      },
      guardarBancarios: function (b) {
        return sb.rpc("guardar_bancarios", { p_banco: b.banco, p_cuenta: b.cuenta, p_titular: b.titular, p_doc_titular: b.doc }).then(function (r) {
          if (r.error) throw new Error(/titular/.test(r.error.message) ? "titular" : /cuenta/.test(r.error.message) ? "cuenta" : "banco"); return r.data; });
      },
      guardarFicha: function (datos) { return sb.rpc("guardar_ficha", { p_datos: datos }).then(function (r) { if (r.error) throw new Error("ficha"); return r.data; }); },
      pagosDatos: function () {
        return Promise.all([
          sb.from("pagos_cliente").select("id,grupo,version,tipo,monto,moneda,fecha_deposito,banco,operacion,observacion,ruta,nombre_orig,mime,bytes,estado,motivo,creado,revisado").order("creado", { ascending: false }),
          sb.rpc("pagos_config"),
          sb.from("clientes").select("maquila_estimada,maquila_moneda").limit(1).single()
        ]).then(function (r) {
          var cl = r[2].data || {};
          return { pagos: ok(r[0]) || [], config: (r[1].data || {}), maquila: cl.maquila_estimada != null ? { monto: cl.maquila_estimada, moneda: cl.maquila_moneda } : null };
        });
      },
      subirComprobante: function (archivo, onProg) {
        var v, ruc, path;
        return validar(archivo).then(function (vv) { v = vv; return window.SUBIDA.hash(archivo); }).then(function (hh) {
          return sb.from("clientes").select("ruc").limit(1).single().then(function (c) {
            ruc = ok(c).ruc; path = window.SUBIDA.ruta(ruc, "pago", archivo.name, v.ext, hh); if (onProg) onProg(30);
            return subirObjeto(path, archivo, v.mime);
          });
        }).then(function () { if (onProg) onProg(100); return { ruta: path, nombre: window.SUBIDA.sanear(archivo.name) + "." + v.ext, mime: v.mime, bytes: archivo.size }; }, function (e) { throw redError(e); });
      },
      registrarPago: function (p) {
        return sb.rpc("registrar_pago", { p_grupo: p.grupo || null, p_tipo: p.tipo, p_monto: p.monto, p_moneda: p.moneda, p_fecha: p.fecha, p_banco: p.banco, p_operacion: p.operacion, p_obs: p.obs || null,
          p_ruta: p.ruta, p_nombre: p.nombre, p_mime: p.mime, p_bytes: p.bytes }).then(function (r) {
          if (r.error) { var m = r.error.message || ""; throw new Error(/bloqueado_confirmado/.test(m) ? "bloqueado" : (m.match(/\b(fecha|monto|banco|operacion|tipo|moneda)\b/) || [])[1] || "pago"); }
          return r.data;
        }, function (e) { throw redError(e); });
      },
      urlDoc: function (ruta) {
        return sb.storage.from("documentos").createSignedUrl(ruta, 60, { download: true }).then(function (r) { if (r.error) throw new Error("sin_archivo"); return r.data.signedUrl; });
      },
      salir: function () { return sb.auth.signOut(); }
    };
  })();

  window.Api = esDemo ? ApiDemo : ApiSupabase;
  window.ES_DEMO = esDemo;
})();
