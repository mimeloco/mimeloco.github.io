// Pantallas. Todo texto de datos se pinta con textContent (nada de innerHTML con datos del cliente).
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var t = function (k, p) { return window.TXT.t(k, p); };
  var PANTALLAS = ["login", "codigo", "clave", "olvide", "panel"];
  var estado = { subidas: {}, ruc: "", datos: null, tipos: [], modoClave: "primer", hoy: "", ultimo: 0, tab: "proceso", pantalla: "login" };

  function h(tag, attrs, hijos) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "texto") e.textContent = attrs[k]; else if (k === "clase") e.className = attrs[k];
      else if (k === "on") Object.keys(attrs.on).forEach(function (ev) { e.addEventListener(ev, attrs.on[ev]); });
      else e.setAttribute(k, attrs[k]);
    });
    (hijos || []).forEach(function (c) { if (c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  var MESES = { es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"], en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] };
  function fecha(s) { if (!s) return "—"; var p = s.slice(0, 10).split("-"); return Number(p[2]) + " " + MESES[window.TXT.lang][Number(p[1]) - 1] + " " + p[0]; }
  function fechaHora(iso) {
    if (!iso) return "—";
    if (!/(Z|[+-]\d\d:?\d\d)$/.test(iso)) return fecha(iso) + (iso.length > 15 ? " " + iso.slice(11, 16) : "");   // sin zona: ya es hora de Lima
    try {   // con zona: fecha y hora salen juntas de Lima
      var d = new Date(iso), o = { timeZone: "America/Lima" };
      return fecha(new Intl.DateTimeFormat("en-CA", Object.assign({ year: "numeric", month: "2-digit", day: "2-digit" }, o)).format(d)) + " " + new Intl.DateTimeFormat("en-GB", Object.assign({ hour: "2-digit", minute: "2-digit", hour12: false }, o)).format(d);
    } catch (e) { return fecha(iso); }
  }
  function dinero(n, m) { return n == null ? "—" : (m === "USD" ? "US$ " : "S/ ") + new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n); }
  function num(n, d) { return n == null ? "—" : new Intl.NumberFormat("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n); }
  function msg(id, texto) { var e = $(id); e.textContent = texto || ""; e.hidden = !texto; }
  function toast(texto, tipo) {
    var cont = $("toasts"); if (!cont) return;
    var x = h("div", { clase: "toast " + (tipo || "ok"), role: tipo === "mal" ? "alert" : "status" }, [h("span", { texto: texto }),
      h("button", { type: "button", "aria-label": t("cerrar"), texto: "×", on: { click: function () { if (x.parentNode) x.parentNode.removeChild(x); } } })]);
    cont.appendChild(x);
    setTimeout(function () { if (x.parentNode) x.parentNode.removeChild(x); }, tipo === "mal" ? 7000 : 4500);
  }
  function arriba() { if (!/jsdom/i.test(navigator.userAgent)) { try { window.scrollTo(0, 0); } catch (e) {} } }
  function medirBarra() { var b = document.querySelector(".barra"); if (b) document.documentElement.style.setProperty("--alto-barra", b.offsetHeight + "px"); }
  function ocupado(si) { $("cargando").hidden = !si; }

  function pintarAviso() {
    var x = window.DEMO_AVISO(window.TXT.lang), c = $("aviso-demo"), abierto = !!c.querySelector("details[open]");
    c.textContent = ""; c.appendChild(h("p", { texto: x.titulo }));
    var det = h("details", {}, [h("summary", { texto: x.mas }), h("p", { texto: x.detalle })]); det.open = abierto; c.appendChild(det);
  }
  function traducir() {
    if (window.ES_DEMO) pintarAviso();
    document.title = "ACUPEX · " + t("lado_t");
    document.querySelector(".idioma").setAttribute("aria-label", window.TXT.lang === "en" ? "Language" : "Idioma");
    ["error-login", "error-equipo", "error-codigo", "error-clave", "msg-olvide"].forEach(function (i) { msg(i, ""); });
    if (window.__verClave) repintarVerClave();
    Array.prototype.forEach.call(document.querySelectorAll("[data-i]"), function (e) { e.textContent = t(e.getAttribute("data-i")); });
    $("lang-es").setAttribute("aria-pressed", String(window.TXT.lang === "es"));
    $("lang-en").setAttribute("aria-pressed", String(window.TXT.lang === "en"));
    if (estado.pantalla === "clave") textoClave();
  }
  function mostrar(nombre) {
    estado.pantalla = nombre;
    document.body.classList.toggle("en-panel", nombre === "panel");
    PANTALLAS.forEach(function (p) { $("pantalla-" + p).hidden = (p !== nombre); });
    Array.prototype.forEach.call(document.querySelectorAll("input[type=password]"), function (i) { i.type = "password"; });
    repintarVerClave();
    $("usuario").hidden = (nombre !== "panel");
    var tactil = window.matchMedia && window.matchMedia("(pointer:coarse)").matches;   // en celular no abrir el teclado solo
    var f = document.querySelector("#pantalla-" + nombre + " input"); if (f && nombre !== "panel" && !tactil) f.focus();
    arriba();
    medirBarra();
  }

  // ---------- catálogo efectivo (banderas de la base sobre el texto del catálogo) ----------
  function tiposEfectivos(tiposDb) {
    var porCod = {}; (tiposDb || []).forEach(function (r) { porCod[r.codigo] = r; });
    return window.CATALOGO.DOCS.map(function (d) {
      var r = porCod[d.c];
      return { c: d.c, a: r ? r.ambito : d.a, b: r && r.bloque ? r.bloque : d.b, ob: r ? !!r.obligatorio : d.ob, nat: r ? r.aplica_natural !== false : d.nat !== false,
        vence: r ? !!r.requiere_vence : !!d.vence, vd: r ? (r.vigencia_dias || 0) : (d.vd || 0), ad: !!d.ad, form: !!d.form, bank: !!d.bank, plantilla: d.plantilla, es: d.es, en: d.en };
    });
  }
  function nombreDoc(d) { return d[window.TXT.lang] || d.es; }

  // ---------- pestaña PROCESO ----------
  function duracionTexto(p) { return p.menos_de_un_dia ? t("menos1") : (p.dias === 1 ? t("dias_1") : t("dias_n", { n: p.dias })); }
  function bloqueFecha(d) {
    var p = d.prog, c = h("article", { clase: "tarjeta fecha-box", id: "caja-fecha" }, [h("span", { clase: "rotulo", texto: t("fecha_est") })]);
    if (!d.cliente.habilitado) { c.appendChild(h("p", { texto: t("sin_fecha_hab") })); return c; }
    var cambio = p && p.inicio_anterior && (p.inicio_anterior !== p.inicio || p.fin_anterior !== p.fin);
    function notaTxt() { var n = p.cambio_nota || ""; return /mantenimiento/.test(n) ? t("act_mant") : /secado|clima/.test(n) ? t("act_secado") : t("actualizada"); }
    function antes() { return h("p", { clase: "menor", id: "fecha-anterior" }, [t("antes") + ": ", h("s", { texto: fecha(p.inicio_anterior) + (p.fin_anterior !== p.inicio_anterior ? " → " + fecha(p.fin_anterior) : "") })]); }
    if (p && !p.inicio && p.por_confirmar) {
      c.appendChild(h("p", { clase: "etq s-vencido", id: "fecha-actualizada", texto: cambio ? notaTxt() : t("actualizada") }));
      c.appendChild(h("p", { clase: "fecha-grande", id: "fecha-rango", texto: t("por_confirmar") }));
      if (cambio) c.appendChild(antes()); else if (p.ultima_estimacion) c.appendChild(h("p", { clase: "menor", id: "fecha-anterior" }, [t("antes") + ": ", h("s", { texto: fecha(p.ultima_estimacion) })]));
      c.appendChild(h("p", { clase: "menor", id: "aviso-fecha", texto: t("aviso_confirmar") }));
      return c;
    }
    if (!p || !p.inicio) { c.appendChild(h("p", { texto: t("sin_fecha_tn") })); return c; }
    if (cambio) c.appendChild(h("p", { clase: "etq s-vencido", id: "fecha-actualizada", texto: notaTxt() }));
    if (p.por_confirmar) c.appendChild(h("p", { clase: "etq", id: "fecha-por-confirmar", texto: t("por_confirmar") }));
    var rango = h("p", { clase: "fecha-grande", id: "fecha-rango" }, [fecha(p.inicio) + (p.fin !== p.inicio ? " → " + fecha(p.fin) : "")]);
    c.appendChild(rango);
    if (cambio) c.appendChild(antes());
    c.appendChild(h("div", { clase: "fila" }, [h("span", { texto: t("duracion") }), h("b", { id: "fecha-duracion", texto: duracionTexto(p) })]));
    c.appendChild(h("div", { clase: "fila" }, [h("span", { texto: t("tn_cola") }), h("b", { texto: num(p.tn_cola, 1) })]));
    if (p.manual) c.appendChild(h("p", { clase: "menor", texto: t("manual_f") }));
    c.appendChild(h("p", { clase: "menor", id: "aviso-fecha", texto: t("aviso_fecha") }));
    // agendar: .ics y enlace de Google Calendar; todo local, sin pedir acceso a su cuenta
    var tickets = d.lotes.filter(function (l) { return l.estado === "pesado"; }).map(function (l) { return l.ticket; });
    if (!tickets.length) tickets = d.lotes.map(function (l) { return l.ticket; });
    var ev = { uid: "proceso-" + d.cliente.ruc + "-" + p.inicio + "@acupex.pe", inicio: p.inicio, fin: p.fin || p.inicio, titulo: t("ev_titulo"),
      desc: t("ev_desc", { lotes: tickets.join(", ") || "—", tn: num(p.tn_cola, 1) }), sello: new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z" };
    var ics = h("a", { clase: "primario", id: "btn-ics", href: "#", texto: t("ics") });
    ics.addEventListener("click", function (e) {
      e.preventDefault();
      var blob = new Blob([window.ICS.crearIcs(ev)], { type: "text/calendar;charset=utf-8" });
      var a = h("a", { href: URL.createObjectURL(blob), download: "proceso-acupex.ics", rel: "noopener" });
      document.body.appendChild(a); a.click(); document.body.removeChild(a); toast(t("toast_ics"), "ok");
    });
    var g = h("a", { clase: "sec", id: "btn-gcal", href: window.ICS.googleUrl(ev), target: "_blank", rel: "noopener noreferrer", texto: t("gcal") });
    c.appendChild(h("div", { clase: "acciones-fecha" }, [ics, g]));
    if (window.MINICAL && !p.por_confirmar) { var mc = window.MINICAL.pintar(p, estado.hoy, h, t, window.TXT.lang); if (mc) c.appendChild(mc); }
    return c;
  }
  function bloqueHabilitacion(d) {
    var av = window.LOGICA.avanceCliente(estado.tipos, d.docs, d.pedidos, estado.hoy, d.cliente.persona);
    var et = window.LOGICA.etapaProceso(estado.tipos, d.docs, d.pedidos, d.lotes, d.prog, d.cliente.habilitado, estado.hoy, d.cliente.persona);
    var actual = et.filter(function (e) { return e.actual; })[0];
    var c = h("article", { clase: "tarjeta hero", id: "caja-hab" }, [h("span", { clase: "rotulo", texto: t("tit_proceso") })]);
    var ol = h("ol", { clase: "etapas", id: "etapas-proceso" });
    et.forEach(function (e, i) {
      ol.appendChild(h("li", { clase: (e.hecho ? "hecho " : "") + (e.actual ? "actual" : ""), "data-etapa": e.id, "aria-current": e.actual ? "step" : "false" },
        [h("span", { clase: "punto", texto: e.hecho ? "✓" : String(i + 1) }), h("span", { clase: "nom", texto: t("et_" + e.id) })]));
    });
    c.appendChild(ol);
    c.appendChild(h("p", { clase: "etapa-txt", id: "etapa-txt" }, [h("b", { texto: t("etapa_actual") + ": " + t("et_" + actual.id) + ". " }), t("es_" + actual.id)]));
    c.appendChild(h("p", { clase: "etq " + (d.cliente.habilitado ? "s-ok" : "s-pendiente"), id: "hab-etq", texto: d.cliente.habilitado ? t("habilitado") : t("no_habilitado") }));
    c.appendChild(h("p", { clase: "cifra", id: "hab-avance", texto: t("docs_de", { h: av.hechos, t: av.total }) }));
    c.appendChild(h("progress", { clase: "avance", max: String(av.total || 1), value: String(av.hechos), "aria-label": t("docs_de", { h: av.hechos, t: av.total }) }));
    c.appendChild(h("button", { clase: av.completo ? "sec" : "primario", type: "button", id: "ir-docs", texto: t("ir_docs"), on: { click: function () { cambiarTab("docs"); } } }));
    return c;
  }
  function bloqueResumen(d) {
    var tot = window.LOGICA.totales(d.lotes), tn = d.lotes.reduce(function (a, l) { return a + (l.tn_netas || 0); }, 0);
    var c = h("article", { clase: "tarjeta", id: "caja-resumen" }, [h("span", { clase: "rotulo", texto: t("resumen") })]);
    c.appendChild(h("div", { clase: "fila" }, [h("span", { texto: t("entregas") }), h("b", { texto: String(d.lotes.length) })]));
    c.appendChild(h("div", { clase: "fila" }, [h("span", { texto: t("tn_netas_tot") }), h("b", { texto: num(tn, 2) })]));
    Object.keys(tot).forEach(function (m) {
      [["liquidado", "liquidado"], ["pagado", "pagado"], ["saldo", "saldo"]].forEach(function (par) {
        c.appendChild(h("div", { clase: "fila" }, [h("span", { texto: t(par[0]) + (Object.keys(tot).length > 1 ? " (" + m + ")" : "") }), h("b", { clase: "tot-" + par[1], texto: dinero(tot[m][par[1]], m) })]));
      });
    });
    return c;
  }
  function lineaTiempo(l, d, tz) {
    var et = window.LOGICA.etapasLote(l, d.cliente.habilitado, tz.pct), ol = h("ol", { clase: "linea" });
    et.forEach(function (e) {
      var li = h("li", { clase: (e.hecho ? "hecho " : "") + (e.actual ? "actual" : ""), "data-etapa": e.id }, [t("e_" + e.id)]);
      if (e.id === "trazabilidad") li.appendChild(h("small", { texto: tz.pct + "%" }));
      else if (e.fecha) li.appendChild(h("small", { texto: fecha(e.fecha) }));
      if (e.actual) li.appendChild(h("small", { texto: "· " + t("hoy_aqui") }));
      ol.appendChild(li);
    });
    return ol;
  }
  function tarjetaLote(l, d) {
    var tz = window.LOGICA.trazaLote(estado.tipos, d.docs, l.ticket, estado.hoy);
    var det = h("details", { clase: "lote", "data-ticket": l.ticket });
    det.appendChild(h("summary", {}, [h("b", { texto: fecha(l.fecha) + " · " + l.ticket }), h("span", { texto: num(l.tn_netas, 2) + " TN" }), h("span", { clase: "etq s-ok", texto: t("e_" + l.estado) })]));
    var cuerpo = h("div", { clase: "lote-cuerpo" });
    [["tn_h", num(l.tn_humedas, 2)], ["humedad", l.humedad_pct == null ? "—" : num(l.humedad_pct, 2) + " %"], ["tn_n", num(l.tn_netas, 2)],
      ["ley", l.ley_cu_pct == null ? t("ley_pend") : num(l.ley_cu_pct, 2) + " %"], ["monto_liq", l.monto_liquidado == null ? t("sin_liq") : dinero(l.monto_liquidado, l.moneda)],
      ["monto_pag", l.monto_liquidado == null ? "—" : dinero(l.monto_pagado || 0, l.moneda)], ["saldo", window.LOGICA.saldo(l) == null ? "—" : dinero(window.LOGICA.saldo(l), l.moneda)]]
      .forEach(function (p) { cuerpo.appendChild(h("div", { clase: "fila" }, [h("span", { texto: t(p[0]) }), h("b", { texto: p[1] })])); });
    if (l.codigo_lote) cuerpo.appendChild(h("div", { clase: "fila" }, [h("span", { texto: t("codigo_lote") }), h("b", { texto: l.codigo_lote })]));
    cuerpo.appendChild(h("h3", { texto: t("linea") }));
    cuerpo.appendChild(lineaTiempo(l, d, tz));
    cuerpo.appendChild(h("p", { clase: "menor", texto: tz.hechos + " / " + tz.total + " " + t("traza_doc") }));
    det.appendChild(cuerpo);
    return det;
  }
  function pintarProceso() {
    var d = estado.datos, v = $("vista-proceso"); v.textContent = "";
    v.appendChild(h("div", { clase: "grid2" }, [bloqueHabilitacion(d), bloqueFecha(d)]));
    v.appendChild(h("div", { clase: "grid2" }, [bloqueResumen(d)]));
    v.appendChild(h("h2", { texto: t("mis_entregas") }));
    if (!d.lotes.length) v.appendChild(h("div", { clase: "vacio", id: "sin-entregas" }, [h("h3", { texto: t("sin_entregas_t") }), h("p", { texto: t("sin_entregas_p") })]));
    d.lotes.forEach(function (l) { v.appendChild(tarjetaLote(l, d)); });
  }

  // ---------- pestaña DOCUMENTOS ----------
  function etqEstado(e) { return h("span", { clase: "etq s-" + e, texto: t("s_" + e) }); }
  function filaDoc(def, ref, d, extra) {
    var info = window.LOGICA.estadoDoc(window.LOGICA.filasDe(d.docs, def.c, ref), estado.hoy);
    var cont = h("div", { clase: "doc", "data-tipo": def.c, "data-ref": ref || "", "data-estado": info.estado });
    var nombre = extra && extra.nombre ? extra.nombre : nombreDoc(def.es ? { es: def.es[0], en: def.en[0] } : def);
    var para = extra && extra.para ? extra.para : (window.TXT.lang === "en" ? def.en[1] : def.es[1]);
    var pv = window.LOGICA.venceEn(info, estado.hoy, 30);
    if (pv != null) cont.classList.add("por-vencer");
    cont.appendChild(h("div", { clase: "doc-cab" }, [h("h3", { texto: nombre }), h("span", { clase: "etqs" }, [etqEstado(info.estado), pv != null ? h("span", { clase: "etq s-por_vencer", texto: pv === 0 ? t("vence_hoy") : t("vence_en", { n: pv }) }) : null])]));
    cont.appendChild(h("p", { clase: "para", texto: para }));
    var meta = h("div", { clase: "meta" }, [h("span", { texto: def.ob || (extra && extra.ob) ? t("oblig") : t("recom") }), h("span", { texto: def.form ? "" : t("formatos") })]);
    if (def.vence || def.vd) meta.appendChild(h("span", { texto: info.doc && info.doc.vence ? t("vence") + ": " + fecha(info.doc.vence) : (def.vd ? t("vig_dias", { n: def.vd }) : t("vence")) }));
    cont.appendChild(meta);
    if (info.estado === "observado" && info.motivo) cont.appendChild(h("p", { clase: "motivo", texto: info.motivo }));
    if (def.plantilla) cont.appendChild(h("a", { clase: "enlace", href: "../" + def.plantilla.replace(/^\.\.\//, ""), target: "_blank", rel: "noopener", texto: t("plantilla") }));
    var filas = window.LOGICA.filasDe(d.docs, def.c, ref).sort(function (a, b) { return b.version - a.version; });
    var bloq = !window.LOGICA.puedeSubir(info);
    if (filas.length) {
      var u = filas[0];
      cont.appendChild(h("p", { clase: "hist", texto: t("version") + " " + u.version + " · " + fecha(u.subido) + (u.nombre_orig ? " · " + u.nombre_orig : "") + (filas.length > 1 ? " · " + t("historial") + ": " + filas.length : "") }));
      cont.appendChild(h("p", { clase: "subida-estado ok guardado-ok", texto: t("guardado_el", { f: fechaHora(u.subido) }) }));
      if (filas.length > 1) {   // historial completo: las versiones anteriores nunca se borran
        var det = h("details", { clase: "hist-d" }, [h("summary", { texto: t("historial_t") })]);
        filas.forEach(function (x) { det.appendChild(h("p", { clase: "hist", texto: t("version") + " " + x.version + " · " + fechaHora(x.subido) + " · " + t("s_" + x.estado) + (x.motivo ? " · " + x.motivo : "") })); });
        cont.appendChild(det);
      }
      if (u.ruta && !window.ES_DEMO) {
        cont.appendChild(h("button", { clase: "enlace", type: "button", texto: t("descargar"), on: { click: function () {
          window.Api.urlDoc(u.ruta).then(function (url) { var a = h("a", { href: url, download: "", rel: "noopener" }); document.body.appendChild(a); a.click(); document.body.removeChild(a); }).catch(function () {});
        } } }));
      }
    }
    if (bloq) { cont.appendChild(h("p", { clase: "bloqueado", texto: "🔒 " + t("aprobado_bloq") })); return cont; }     // aprobado: sin botones de subir ni editar
    if (def.bank) { cont.appendChild(h("button", { clase: "sec", type: "button", "data-accion": "banco", texto: filas.length ? t("editar_banco") : t("ver_banco"), on: { click: function () { abrirBanco(cont); } } })); if (filas.length) cont.appendChild(h("p", { clase: "hist", texto: t("b_registrado") })); return cont; }
    if (def.form) { cont.appendChild(h("button", { clase: "sec", type: "button", "data-accion": "ficha", texto: filas.length ? t("editar_ficha") : t("ver_ficha"), on: { click: function () { abrirFicha(cont, filas[0]); } } })); return cont; }
    cont.appendChild(zonaSubida(def, ref, filas));
    return cont;
  }
  // ---------- subida automática: cada archivo se guarda en el servidor apenas se elige ----------
  var COLA = window.SUBIDAS.crearCola({ concurrencia: 2, reintentos: 3, base: window.SUBIDA_BASE_MS || 1500 });
  window.COLA = COLA;
  function claveEst(tipo, ref) { return tipo + "|" + (ref || ""); }
  function pendKey() { return "acupex_pend_" + (estado.ruc || (estado.datos && estado.datos.cliente.ruc) || ""); }
  function pendLeer() { try { return JSON.parse(localStorage.getItem(pendKey()) || "{}"); } catch (e) { return {}; } }
  function pendEscribir(o) { try { localStorage.setItem(pendKey(), JSON.stringify(o)); } catch (e) {} }
  function pendPoner(k, nombre) { var o = pendLeer(); o[k] = nombre; pendEscribir(o); }
  function pendQuitar(k) { var o = pendLeer(); delete o[k]; pendEscribir(o); }
  function pintarEstadoSubida(el, s, onReintentar) {
    el.textContent = "";
    if (!s) return;
    if (s.estado === "espera" || s.estado === "subiendo") {
      el.className = "subida-estado subida-vivo subiendo";
      el.appendChild(h("span", { texto: t("guardando", { p: s.progreso || 0 }) }));
      el.appendChild(h("progress", { clase: "avance", max: "100", value: String(s.progreso || 0) }));
    } else if (s.estado === "reintentando") {
      el.className = "subida-estado subida-vivo reintentando"; el.appendChild(h("span", { texto: t("reint_auto") }));
    } else if (s.estado === "error") {
      el.className = "subida-estado subida-vivo fallo";
      var m = s.error === "bloqueado" ? t("err_bloq") : ({ vacio: t("err_vacio"), grande: t("err_grande"), tipo: t("err_tipo"), ext: t("err_ext"), emision: t("err_emision") })[s.error] || (s.red ? t("red_fallo") : t("err_subida"));
      el.appendChild(h("span", { texto: m + " " }));
      if (s.red) el.appendChild(h("button", { clase: "enlace", type: "button", "data-accion": "reintentar", texto: t("reintentar"), on: { click: onReintentar } }));
    } else if (s.estado === "ok") {
      el.className = "subida-estado subida-vivo ok"; el.appendChild(h("span", { texto: t("guardado_el", { f: fechaHora(window.ES_DEMO ? window.DEMO_AHORA() : new Date().toISOString()) }) }));
    }
  }
  // Selector táctil: dos botones grandes (archivo / cámara). Los inputs reales quedan ocultos pero enfocables.
  function selectorArchivo(id, campo, alElegir) {
    var ar = h("input", { type: "file", id: id, accept: ".pdf,.jpg,.jpeg,.png", "data-campo": campo, clase: "file-oculto" });
    var cam = h("input", { type: "file", id: id + "-cam", accept: "image/*", capture: "environment", "data-campo": "camara", clase: "file-oculto", "aria-label": t("tomar_foto") });
    var caja = h("div", { clase: "subir-btns" }, [ar, h("label", { "for": id, clase: "btn-archivo", texto: t("elegir_archivo") }), cam, h("label", { "for": id + "-cam", clase: "btn-archivo btn-cam", texto: t("tomar_foto") })]);
    ar.addEventListener("change", function () { alElegir(ar); });
    cam.addEventListener("change", function () { alElegir(cam); });
    return { caja: caja, ar: ar, cam: cam };
  }
  // Fotos de celular pesadas: se reducen en el navegador si pasan de 10 MB (si no se puede, se sube tal cual y el sistema avisa).
  function reducirImagen(arch) {
    return new Promise(function (ok) {
      try {
        if (!arch || arch.size <= window.SUBIDA.MAX || !/^image\/(jpeg|png)$/.test(arch.type) || typeof createImageBitmap !== "function") return ok(arch);
        createImageBitmap(arch).then(function (bm) {
          var k = Math.min(1, 2600 / Math.max(bm.width, bm.height)), c = document.createElement("canvas");
          c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
          c.getContext("2d").drawImage(bm, 0, 0, c.width, c.height);
          c.toBlob(function (b) {
            if (!b || b.size >= arch.size) return ok(arch);
            ok(new File([b], String(arch.name).replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" }));
          }, "image/jpeg", 0.85);
        }).catch(function () { ok(arch); });
      } catch (e) { ok(arch); }
    });
  }
  // La tarea de subida queda ligada a la sesión que la creó: si el cliente sale y entra otro, un reintento pendiente NO se ejecuta con la sesión nueva.
  function conSesion(fn) {
    var r0 = estado.datos && estado.datos.cliente && estado.datos.cliente.ruc;
    return function (prog) {
      var r1 = estado.datos && estado.datos.cliente && estado.datos.cliente.ruc;
      if (!r0 || r0 !== r1) return Promise.reject(new Error("sesion"));
      return fn(prog);
    };
  }
  function archivoDe(entrada) { return entrada && entrada.files && entrada.files[0]; }
  function zonaSubida(def, ref, filas) {
    var key = claveEst(def.c, ref), id = "f-" + def.c + "-" + (ref || "x");
    var f = h("div", { clase: "subir" });
    var etiqueta = filas.length ? t("reemplazar_doc") : t("subir_doc");
    f.appendChild(h("label", { "for": id, clase: "subir-etq", texto: etiqueta }));
    var fuente = null;
    var sel = selectorArchivo(id, "archivo", function (inp) { fuente = inp; intentar(); });
    var fv = null;
    if (def.vence || def.vd) { f.appendChild(h("label", { "for": id + "-fecha", texto: def.vd ? t("f_emision") : t("f_vence") })); fv = h("input", { type: "date", id: id + "-fecha", "data-campo": "vence" }); if (def.vd) fv.max = estado.hoy; f.appendChild(fv); }
    f.appendChild(sel.caja);
        var est = h("p", { clase: "subida-estado subida-vivo", role: "status", "data-estado": "" }), err = h("p", { clase: "error", role: "alert", hidden: "" });
    f.appendChild(est); f.appendChild(err);
    var ultimo = estado.subidas[key];
    if (ultimo) pintarEstadoSubida(est, ultimo, function () { reintentar(key); });
    function reintentar(k) { var s = estado.subidas[k]; if (s && s.id) { var pr = COLA.reintentar(s.id); if (pr) pr.then(function () { return recargar(); }).catch(function () {}); } }
    function intentar() {
      err.hidden = true; delete estado.subidas[key]; est.textContent = ""; est.className = "subida-estado subida-vivo";
      var arch0 = archivoDe(fuente) || archivoDe(sel.ar) || archivoDe(sel.cam); if (!arch0) return;
      est.className = "subida-estado subida-vivo"; est.textContent = t("elegido", { n: arch0.name });
      prever(arch0).then(function (malo) {
        if (malo) { est.className = "subida-estado subida-vivo fallo"; est.textContent = ({ vacio: t("err_vacio"), tipo: t("err_tipo"), ext: t("err_ext") })[malo]; [sel.ar, sel.cam, fuente].forEach(function (x) { try { if (x && x.value !== undefined) x.value = ""; } catch (e) {} }); return; }
        seguir();
      });
      return;
      function seguir() {
      if (fv) {
        if (!fv.value || !/^\d{4}-\d{2}-\d{2}$/.test(fv.value)) { err.textContent = t("elige_fecha"); err.hidden = false; return; }
        if (def.vd && fv.value > estado.hoy) { err.textContent = t("f_emision_futura"); err.hidden = false; return; }
      }
      if (fv) {
        var fy = Number(fv.value.slice(0, 4)), hy = Number(estado.hoy.slice(0, 4));
        if (fy < 2000 || fy > hy + 30) { err.textContent = t("fecha_rara"); err.hidden = false; return; }
        var finVig = def.vd ? new Date(Date.UTC(fy, Number(fv.value.slice(5, 7)) - 1, Number(fv.value.slice(8, 10)) + def.vd)).toISOString().slice(0, 10) : fv.value;
        if (finVig < estado.hoy) { err.textContent = t("doc_vencido"); err.hidden = false; return; }   // vencido = rechazo automático: se pide el vigente
      }
      var vence = fv ? fv.value : null;
      reducirImagen(arch0).then(window.FOTO_PDF.deFoto).then(function (arch) { return window.SUBIDA.hash(arch).then(function (hh) { return [arch, hh]; }); }).then(function (r) {
        var arch = r[0], hh = r[1];
        var id2 = key + "|" + hh + "|" + arch.name + "|" + arch.size;   // incluye nombre y tamaño: un archivo de igual contenido pero otro nombre/extensión se valida de nuevo
        pendPoner(id2, arch.name);
        var pr = COLA.encolar(id2, conSesion(function (prog) { return window.Api.subir(def.c, ref || "", arch, vence, prog); }), function (s) {
          estado.subidas[key] = { id: id2, estado: s.estado, progreso: s.progreso, error: s.error, red: s.red };
          var vivo = document.querySelector('.doc[data-tipo="' + def.c + '"][data-ref="' + (ref || "") + '"] .subida-vivo');
          if (vivo) pintarEstadoSubida(vivo, estado.subidas[key], function () { reintentar(key); });
        });
        pr.then(function () { pendQuitar(id2); delete estado.subidas[key]; toast(t(filas.length ? "toast_reemplazado" : "toast_subido"), "ok"); return recargar(); })
          .catch(function (e) { var m = e && e.message; if (m === "sesion") return; if (/^(bloqueado|vacio|grande|tipo|ext|emision)$/.test(m)) pendQuitar(id2);   /* errores que no se arreglan reintentando */ toast(({ bloqueado: t("err_bloq"), vacio: t("err_vacio"), grande: t("err_grande"), tipo: t("err_tipo"), ext: t("err_ext"), emision: t("err_emision") })[m] || t("err_subida"), "mal"); });
      }).catch(function (e) { var m = e && e.message; err.textContent = ({ vacio: t("err_vacio"), grande: t("err_grande"), tipo: t("err_tipo"), ext: t("err_ext") })[m] || t("err_subida"); err.hidden = false; });
      }
    }
    if (fv) fv.addEventListener("change", intentar);
    return f;
  }
  // Revisión inmediata al elegir: vacío / tipo / extensión (el peso no: las fotos grandes se reducen solas).
  function prever(arch) {
    if (!arch || !arch.size) return Promise.resolve("vacio");
    var cab = arch.slice ? arch.slice(0, 16) : arch;
    var leer = cab.arrayBuffer ? cab.arrayBuffer().then(function (b) { return new Uint8Array(b); }) : Promise.resolve(arch.__bytes || new Uint8Array(0));
    return leer.then(function (b) { var v = window.SUBIDA.validar({ size: 1, name: arch.name }, b); return v.ok ? null : v.error; }).catch(function () { return null; });
  }
  // ---------- pestaña PAGOS (informativo: no cambia «Habilitado») ----------
  function borrKey() { return "acupex_pago_borrador_" + (estado.datos ? estado.datos.cliente.ruc : ""); }
  function borrLeer() { try { return JSON.parse(localStorage.getItem(borrKey()) || "null") || {}; } catch (e) { return {}; } }
  function borrEscribir(o) { try { localStorage.setItem(borrKey(), JSON.stringify(o)); } catch (e) {} }
  function borrBorrar() { try { localStorage.removeItem(borrKey()); } catch (e) {} }
  function cargarPagos() { return window.Api.pagosDatos().then(function (x) { estado.pagos = x; pintarPagos(); }); }
  function etqPago(e) { return h("span", { clase: "etq s-pago-" + e, texto: t("pg_" + e) }); }
  function campo(rot, el, id) { el.id = id; return h("div", { clase: "campo" }, [h("label", { "for": id, texto: rot }), el]); }
  function subirComprobanteAuto(entrada, estEl, alOk) {   // guarda el archivo en el servidor apenas se elige; el formulario no guarda archivos en el navegador
    var arch0 = archivoDe(entrada); if (!arch0) return;
    estEl.className = "subida-estado"; estEl.textContent = t("elegido", { n: arch0.name });
    reducirImagen(arch0).then(window.FOTO_PDF.deFoto).then(function (arch) { return window.SUBIDA.hash(arch).then(function (hh) { return [arch, hh]; }); }).then(function (rr) {
      var arch = rr[0], hh = rr[1];
      var id2 = "pago|" + hh + "|" + arch.name + "|" + arch.size; pendPoner(id2, arch.name);
      var pintar = function (s) { pintarEstadoSubida(estEl, s, function () { var pr = COLA.reintentar(id2); if (pr) pr.then(function (r) { pendQuitar(id2); alOk(r, arch); }).catch(function () {}); }); };
      COLA.encolar(id2, conSesion(function (prog) { return window.Api.subirComprobante(arch, prog); }), pintar)
        .then(function (r) { pendQuitar(id2); alOk(r, arch); }).catch(function (e) { if (e && e.message === "sesion") return; if (/^(vacio|grande|tipo|ext)$/.test(e && e.message)) pendQuitar(id2); toast(({ vacio: t("err_vacio"), grande: t("err_grande"), tipo: t("err_tipo"), ext: t("err_ext") })[e && e.message] || t("err_subida"), "mal"); });
    }).catch(function (e) { estEl.className = "subida-estado fallo"; estEl.textContent = ({ vacio: t("err_vacio"), grande: t("err_grande"), tipo: t("err_tipo"), ext: t("err_ext") })[e && e.message] || t("err_subida"); });
  }
  // Lee un monto escrito a mano. Acepta 1500, 1500.50, 1,500, 1,500.50 y 1.500,50; rechaza lo ambiguo o raro (1.500, 1e3, 0x10, Infinity). null = formato no válido.
  function leerMonto(txt) {
    var x = String(txt == null ? "" : txt).replace(/\s+/g, "").replace(/^(S\/|US\$|\$)/i, "");
    var n = null;
    if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(x)) n = Number(x.replace(/,/g, ""));
    else if (/^\d{1,3}(\.\d{3})+,\d{1,2}$/.test(x)) n = Number(x.replace(/\./g, "").replace(",", "."));
    else if (/^\d+(\.\d{1,2})?$/.test(x) && !/^\d{1,3}\.\d{3}$/.test(x)) n = Number(x);
    else if (/^\d+,\d{1,2}$/.test(x)) n = Number(x.replace(",", "."));
    if (n === null || !isFinite(n) || n > 9999999.99) return null;
    return Math.round(n * 100) / 100;
  }
  function formularioPago(hoy) {
    var b = borrLeer(), vc = b.voucher || null;
    var form = h("form", { clase: "tarjeta form-pago", id: "form-pago", novalidate: "" });
    form.appendChild(h("h2", { texto: t("pg_nuevo") }));
    var tipo = h("select", { name: "tipo" }, ["maquila", "adelanto", "otro"].map(function (x) { return h("option", { value: x, texto: t("pg_" + x) }); }));
    var monto = h("input", { name: "monto", inputmode: "decimal", enterkeyhint: "next", maxlength: "14", autocomplete: "off" });
    var moneda = h("select", { name: "moneda" }, [h("option", { value: "PEN", texto: "S/" }), h("option", { value: "USD", texto: "US$" })]);
    var fechaI = h("input", { type: "date", name: "fecha", max: window.ES_DEMO ? window.DEMO_TOPE : hoy });
    var banco = h("input", { name: "banco", maxlength: "60", autocomplete: "off" });
    var oper = h("input", { name: "operacion", enterkeyhint: "next", maxlength: "40", autocomplete: "off" });
    var obs = h("input", { name: "obs", maxlength: "500", autocomplete: "off" });
    var selV = selectorArchivo("pg-voucher", "comprobante", function (inp) { subirComprobanteAuto(inp, est, function (r) { vc = r; guardarBorrador(); est.className = "subida-estado ok"; est.textContent = "✓ " + r.nombre + " · " + t("guardado_el", { f: fechaHora(window.ES_DEMO ? window.DEMO_AHORA() : new Date().toISOString()) }).replace(/^✓ /, ""); }); });
    var arch = selV.caja;
    var est = h("p", { clase: "subida-estado", role: "status", id: "pago-voucher-estado" }), err = h("p", { clase: "error", role: "alert", hidden: "", id: "pago-error" });
    [["pg_tipo", tipo, "pg-tipo"], ["pg_monto", monto, "pg-monto"], ["pg_moneda", moneda, "pg-moneda"], ["pg_fecha", fechaI, "pg-fecha"], ["pg_banco", banco, "pg-banco"], ["pg_operacion", oper, "pg-operacion"], ["pg_obs", obs, "pg-obs"], ["pg_voucher", arch, "pg-voucher"]]
      .forEach(function (c) { if (c[2] === "pg-monto") { form._monto = campo(t(c[0]), c[1], c[2]); return; } if (c[2] === "pg-moneda") { form.appendChild(h("div", { clase: "par" }, [form._monto, campo(t(c[0]), c[1], c[2])])); return; } if (c[1] === arch) { form.appendChild(h("div", { clase: "campo" }, [h("span", { clase: "etq-campo", texto: t(c[0]) }), arch])); } else form.appendChild(campo(t(c[0]), c[1], c[2])); });
    form.appendChild(est); form.appendChild(err);
    var enviar = h("button", { clase: "primario", type: "submit", id: "pg-enviar", texto: t("pg_enviar") });
    form.appendChild(enviar);
    // restaurar borrador (sin archivo): campos y comprobante ya guardado en el servidor
    if (b.tipo) { tipo.value = b.tipo; monto.value = b.monto || ""; moneda.value = b.moneda || "PEN"; fechaI.value = b.fecha || ""; banco.value = b.banco || ""; oper.value = b.operacion || ""; obs.value = b.obs || ""; }
    if (vc) { est.className = "subida-estado ok"; est.textContent = "✓ " + vc.nombre; }
    if (b.tipo || vc) form.insertBefore(h("p", { clase: "aviso-vence", id: "pg-borrador", role: "status", texto: t("pg_borrador") }), form.children[1]);
    function guardarBorrador() { borrEscribir({ tipo: tipo.value, monto: monto.value, moneda: moneda.value, fecha: fechaI.value, banco: banco.value, operacion: oper.value, obs: obs.value, voucher: vc }); }
    [tipo, monto, moneda, fechaI, banco, oper, obs].forEach(function (e) { e.addEventListener("input", guardarBorrador); e.addEventListener("change", guardarBorrador); });
    form.addEventListener("submit", function (e) {
      e.preventDefault(); err.hidden = true;
      var m = leerMonto(monto.value);
      if (!vc || !monto.value || !fechaI.value || !banco.value.trim() || !oper.value.trim()) { err.textContent = t("pg_err_campos"); err.hidden = false; return; }
      if (m === null) { err.textContent = t("pg_err_monto_fmt"); err.hidden = false; return; }
      if (!(m > 0)) { err.textContent = t("pg_err_monto"); err.hidden = false; return; }
      if (fechaI.value > hoy) { err.textContent = t("pg_err_fecha"); err.hidden = false; return; }
      ocupado(true);
      window.Api.registrarPago({ grupo: null, tipo: tipo.value, monto: m, moneda: moneda.value, fecha: fechaI.value, banco: banco.value, operacion: oper.value, obs: obs.value, ruta: vc.ruta, nombre: vc.nombre, mime: vc.mime, bytes: vc.bytes })
        .then(function () { borrBorrar(); toast(t("pg_ok"), "ok"); return cargarPagos(); })
        .catch(function (x) { err.textContent = ({ fecha: t("pg_err_fecha"), monto: t("pg_err_monto"), duplicado: t("pg_err_dup") })[x && x.message] || t("pg_err_generico"); err.hidden = false; toast(err.textContent, "mal"); })
        .then(function () { ocupado(false); });
    });
    return form;
  }
  function tarjetaPago(p, todas) {
    var c = h("article", { clase: "tarjeta pago", "data-grupo": String(p.grupo), "data-estado-pago": p.estado });
    c.appendChild(h("div", { clase: "doc-cab" }, [h("h3", { texto: t("pg_" + p.tipo) + " · " + dinero(p.monto, p.moneda) }), etqPago(p.estado)]));
    c.appendChild(h("p", { clase: "para", texto: fecha(p.fecha_deposito) + " · " + p.banco + " · " + t("pg_operacion") + " " + p.operacion }));
    if (p.observacion) c.appendChild(h("p", { clase: "menor", texto: p.observacion }));
    if (p.estado === "observado" && p.motivo) c.appendChild(h("p", { clase: "motivo", texto: p.motivo }));
    c.appendChild(h("p", { clase: "hist", texto: t("pg_ver") + " " + p.version + " · " + fechaHora(p.creado) + (p.nombre_orig ? " · " + p.nombre_orig : "") }));
    var vers = todas.filter(function (x) { return x.grupo === p.grupo; }).sort(function (a, b) { return b.version - a.version; });
    if (vers.length > 1) {
      var det = h("details", { clase: "hist-d" }, [h("summary", { texto: t("pg_hist") })]);
      vers.forEach(function (x) { det.appendChild(h("p", { clase: "hist", texto: t("pg_ver") + " " + x.version + " · " + fechaHora(x.creado) + " · " + t("pg_" + x.estado) + (x.motivo ? " · " + x.motivo : "") })); });
      c.appendChild(det);
    }
    if (!window.LOGICA.pagoPuedeReemplazar(p)) { c.appendChild(h("p", { clase: "bloqueado", texto: "🔒 " + t("pg_bloq") })); return c; }
    var f = h("div", { clase: "subir" }), idf = "pg-r-" + p.grupo;
    f.appendChild(h("label", { "for": idf, clase: "subir-etq", texto: t("pg_reemplazar") }));
    var est = h("p", { clase: "subida-estado", role: "status" });
    var selR = selectorArchivo(idf, "comprobante-reemplazo", function (ar) {
      subirComprobanteAuto(ar, est, function (r) {
        window.Api.registrarPago({ grupo: p.grupo, tipo: p.tipo, monto: p.monto, moneda: p.moneda, fecha: p.fecha_deposito, banco: p.banco, operacion: p.operacion, obs: p.observacion, ruta: r.ruta, nombre: r.nombre, mime: r.mime, bytes: r.bytes })
          .then(function () { toast(t("pg_ok_repl"), "ok"); return cargarPagos(); })
          .catch(function (x) { toast((x && x.message === "bloqueado") ? t("pg_bloq") : t("pg_err_generico"), "mal"); });
      });
    });
    f.appendChild(selR.caja); f.appendChild(est); c.appendChild(f);
    return c;
  }
  function pintarPagos() {
    var v = $("vista-pagos"), x = estado.pagos; v.textContent = "";
    if (!x) return;
    v.appendChild(h("h1", { texto: t("pg_t") })); v.appendChild(h("p", { texto: t("pg_intro") }));
    if (x.config && x.config.datos_deposito) v.appendChild(h("article", { clase: "tarjeta deposito", id: "datos-deposito" }, [h("span", { clase: "rotulo", texto: t("pg_deposito_t") }), h("p", { clase: "pre", texto: x.config.datos_deposito })]));
    var vig = window.LOGICA.pagosVigentes(x.pagos), tot = window.LOGICA.totalConfirmado(vig), mq = window.LOGICA.maquilaPendiente(vig, x.maquila);
    var res = h("article", { clase: "tarjeta", id: "pagos-resumen" });
    var mons = Object.keys(tot);
    if (!mons.length) res.appendChild(h("div", { clase: "fila" }, [h("span", { texto: t("pg_tot_conf") }), h("b", { id: "pg-total", texto: "—" })]));
    mons.forEach(function (m) { res.appendChild(h("div", { clase: "fila" }, [h("span", { texto: t("pg_tot_conf") + (mons.length > 1 ? " (" + m + ")" : "") }), h("b", { id: "pg-total", texto: dinero(tot[m], m) })])); });
    if (mq) {
      res.appendChild(h("div", { clase: "fila" }, [h("span", { texto: t("pg_maq_est") }), h("b", { id: "pg-maq-est", texto: dinero(mq.estimada, mq.moneda) })]));
      res.appendChild(h("div", { clase: "fila" }, [h("span", { texto: t("pg_dif") }), h("b", { id: "pg-maq-pend", texto: dinero(mq.pendiente, mq.moneda) })]));
    }
    v.appendChild(res);
    v.appendChild(formularioPago(estado.hoy));
    v.appendChild(h("h2", { texto: t("pg_lista") }));
    if (!vig.length) v.appendChild(h("div", { clase: "vacio", id: "pg-vacio" }, [h("h3", { texto: t("pg_vacio_t") }), h("p", { texto: t("pg_vacio_p") })]));
    vig.forEach(function (p) { v.appendChild(tarjetaPago(p, x.pagos)); });
  }
  function abrirBanco(cont) {
    if (cont.querySelector(".ficha")) return;
    var form = h("form", { clase: "ficha", novalidate: "" }), c = {};
    [["banco", "b_banco"], ["cuenta", "b_cuenta"], ["titular", "b_titular"], ["doc", "b_doc"]].forEach(function (p) {
      var i = h("input", { type: "text", id: "b-" + p[0], maxlength: "60", "data-campo": p[0] }); if (p[0] === "cuenta" || p[0] === "doc") i.setAttribute("inputmode", "numeric");
      c[p[0]] = i; form.appendChild(h("label", { "for": i.id, texto: t(p[1]) })); form.appendChild(i);
    });
    var err = h("p", { clase: "error", role: "alert", hidden: "" });
    form.appendChild(h("p", { clase: "menor", texto: t("b_ayuda") })); form.appendChild(err); form.appendChild(h("button", { clase: "primario", type: "submit", texto: t("enviar") }));
    form.addEventListener("submit", function (ev) {
      ev.preventDefault(); err.hidden = true;
      var b = { banco: c.banco.value.trim(), cuenta: c.cuenta.value.replace(/\D/g, ""), titular: c.titular.value.trim(), doc: c.doc.value.replace(/\D/g, "") };
      if (!b.banco || !b.titular || !/^([0-9]{8}|[0-9]{11})$/.test(b.doc)) { err.textContent = t("err_titular"); err.hidden = false; return; }
      if (!/^[0-9]{14,20}$/.test(b.cuenta)) { err.textContent = t("err_cuenta"); err.hidden = false; return; }
      ocupado(true);
      window.Api.guardarBancarios(b).then(function () { return recargar(); }).then(function () { toast(t("toast_ficha"), "ok"); }).catch(function (e) {
        err.textContent = e && e.message === "titular" ? t("err_titular") : e && e.message === "cuenta" ? t("err_cuenta") : t("err_subida"); err.hidden = false;
      }).then(function () { ocupado(false); });
    });
    cont.appendChild(form);
  }
  function abrirFicha(cont, ultima) {
    if (cont.querySelector(".ficha")) return;
    var datos = (ultima && ultima.datos) || {}, form = h("form", { clase: "ficha", novalidate: "" }), campos = {};
    window.CATALOGO.FICHA.forEach(function (f) {
      var lbl = h("label", { texto: window.TXT.lang === "en" ? f[2] : f[1] }), inp;
      if (f[3] === "sino") { inp = h("select", {}, [h("option", { value: "no", texto: t("no") }), h("option", { value: "si", texto: t("si") })]); }
      else if (f[3] === "firma") { inp = h("select", {}, [h("option", { value: "individual", texto: t("firma_ind") }), h("option", { value: "conjunta", texto: t("firma_conj") })]); }
      else inp = h("input", { type: f[3] === "date" ? "date" : f[3] === "email" ? "email" : "text", maxlength: "200" });
      inp.name = f[0]; inp.id = "fi-" + f[0]; lbl.htmlFor = inp.id; if (datos[f[0]] != null) inp.value = datos[f[0]];
      if (f[3] === "ruc") { inp.value = datos.ruc || estado.ruc; inp.setAttribute("inputmode", "numeric"); inp.setAttribute("maxlength", "11"); }
      campos[f[0]] = inp; form.appendChild(lbl); form.appendChild(inp);
    });
    var err = h("p", { clase: "error", role: "alert", hidden: "" });
    var enviar = h("button", { clase: "primario", type: "submit", texto: t("enviar") });
    form.appendChild(err); form.appendChild(enviar);
    form.addEventListener("submit", function (ev) {
      ev.preventDefault(); err.hidden = true;
      var out = {}, req = ["razon_social", "ruc", "domicilio_fiscal", "telefono", "correo", "rep_nombre", "rep_dni", "rep_cargo"];
      Object.keys(campos).forEach(function (k) { out[k] = String(campos[k].value || "").trim().slice(0, 200); });
      for (var i = 0; i < req.length; i++) if (!out[req[i]]) {
        var campo = campos[req[i]], et = campo.previousSibling && campo.previousSibling.textContent ? campo.previousSibling.textContent.replace(/\s*\*\s*$/, "") : req[i];
        err.textContent = t("ficha_falta") + " " + et + "."; err.hidden = false;
        campo.setAttribute("aria-invalid", "true"); campo.addEventListener("input", function q() { campo.removeAttribute("aria-invalid"); campo.removeEventListener("input", q); });
        try { campo.focus({ preventScroll: true }); campo.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e2) {}
        return;
      }
      if (!window.CLAVE.rucValido(out.ruc)) { err.textContent = t("err_ruc"); err.hidden = false; return; }
      ocupado(true);
      window.Api.guardarFicha(out).then(function () { return recargar(); }).then(function () { toast(t("toast_ficha"), "ok"); }).catch(function () { err.textContent = t("err_subida"); err.hidden = false; }).then(function () { ocupado(false); });
    });
    cont.appendChild(form);
  }
  function refsConocidos(d) {
    var refs = {}; d.lotes.forEach(function (l) { refs[l.ticket] = 1; });
    d.docs.forEach(function (x) { if (x.ref && x.ref.indexOf("pedido-") !== 0) refs[x.ref] = 1; });
    (estado.refsNuevos || []).forEach(function (r) { refs[r] = 1; });
    return Object.keys(refs);
  }
  // Barra fija arriba: «12 de 19» siempre visible + filtro rápido por estado.
  var GRUPO_FILTRO = { faltan: ["pendiente", "observado", "vencido"], revision: ["subido", "en_revision"], listos: ["aprobado"] };
  function aplicarFiltro() {
    var f = estado.filtroDocs || "todos", v = $("vista-docs");
    Array.prototype.forEach.call(v.querySelectorAll(".doc"), function (e) { e.hidden = !(f === "todos" || GRUPO_FILTRO[f].indexOf(e.getAttribute("data-estado")) >= 0); });
    var todos = v.querySelectorAll(".doc");
    Array.prototype.forEach.call(v.querySelectorAll(".chip-f"), function (b) {
      var k = b.getAttribute("data-f"), n = Array.prototype.filter.call(todos, function (e) { return k === "todos" || GRUPO_FILTRO[k].indexOf(e.getAttribute("data-estado")) >= 0; }).length;
      b.setAttribute("aria-pressed", String(k === f)); b.textContent = t("f_" + k) + " (" + n + ")";
    });
    Array.prototype.forEach.call(v.querySelectorAll(".subbloque,.entrega-grp,#bloque-recomendados"), function (g) {
      var hay = g.querySelectorAll(".doc").length; if (!hay) return;
      var vis = Array.prototype.some.call(g.querySelectorAll(".doc"), function (e) { return !e.hidden; });
      g.classList.toggle("sin-visibles", f !== "todos" && !vis);
    });
  }
  function barraDocs(av, d) {
    var chips = h("div", { clase: "chips-f", role: "group", "aria-label": t("filtro_t") }, ["todos", "faltan", "revision", "listos"].map(function (k) {
      return h("button", { type: "button", clase: "chip-f", "data-f": k, "aria-pressed": "false", texto: t("f_" + k), on: { click: function () { estado.filtroDocs = k; aplicarFiltro(); } } });
    }));
    return h("div", { clase: "docs-fijo", id: "docs-fijo" }, [
      h("div", { clase: "docs-fijo-fila" }, [h("b", { id: "docs-fijo-txt", texto: t("docs_de", { h: av.hechos, t: av.total }) }), h("progress", { clase: "avance", max: String(av.total || 1), value: String(av.hechos), "aria-label": t("docs_de", { h: av.hechos, t: av.total }) })]),
      chips]);
  }
  function pintarDocs() {
    var d = estado.datos, v = $("vista-docs"); v.textContent = "";
    var av = window.LOGICA.avanceCliente(estado.tipos, d.docs, d.pedidos, estado.hoy, d.cliente.persona);
    var natural = d.cliente.persona === "natural";
    v.appendChild(h("h1", { texto: t("docs_t") }));
    v.appendChild(h("p", { texto: t("docs_intro") }));
    v.appendChild(h("article", { clase: "tarjeta", id: "docs-avance" }, [
      h("span", { clase: "rotulo", texto: t("avance") }),
      h("p", { clase: "cifra", id: "docs-avance-txt", texto: t("docs_de", { h: av.hechos, t: av.total }) }),
      h("progress", { clase: "avance", max: String(av.total || 1), value: String(av.hechos) }),
      h("p", { clase: "guardados", id: "docs-guardados", texto: t("docs_guardados", { h: av.guardados, t: av.total }) }),
      h("p", { clase: "etq " + (d.cliente.habilitado ? "s-ok" : "s-pendiente"), id: "docs-hab", texto: d.cliente.habilitado ? t("habilitado") : t("no_habilitado") })
    ]));
    v.appendChild(barraDocs(av, d));
    var pend = pendLeer(), np = Object.keys(pend).filter(function (k) { return !COLA.estado(k); }).map(function (k) { return pend[k]; });
    if (np.length) v.appendChild(h("p", { clase: "aviso-vence", id: "aviso-pendientes", role: "status", texto: t("pend_aviso", { n: np.join(", ") }) }));
    var proximos = estado.tipos.filter(function (x) { return x.a === "cliente" && (!natural || x.nat) && window.LOGICA.venceEn(window.LOGICA.estadoDoc(window.LOGICA.filasDe(d.docs, x.c, ""), estado.hoy), estado.hoy, 30) != null; }).length;
    if (proximos) v.appendChild(h("p", { clase: "aviso-vence", id: "aviso-por-vencer", role: "status", texto: t("vencen_pronto", { n: proximos }) }));
    var hayVenc = estado.tipos.some(function (x) { return x.a === "cliente" && (!natural || x.nat) && window.LOGICA.estadoDoc(window.LOGICA.filasDe(d.docs, x.c, ""), estado.hoy).estado === "vencido"; });
    if (hayVenc) v.appendChild(h("p", { clase: "error", id: "aviso-vencido", texto: t("vencido_aviso") }));
    var rg = h("details", { clase: "reglas" }, [h("summary", { texto: t("reglas_t") }), h("ul", {}, [h("li", { texto: t("regla1") }), h("li", { texto: t("regla2") }), h("li", { texto: t("regla3") })])]);
    if (window.innerWidth > 760) rg.open = true;
    v.appendChild(rg);
    // A
    var A = h("section", { clase: "bloque", id: "bloque-a" }, [h("h2", { texto: t("bloqueA") }),
      h("p", { id: "lista-persona", texto: t("lista_de", { p: natural ? t("persona_n") : t("persona_j") }) }), h("p", { texto: t("bloqueA_p") }), h("p", { clase: "menor", texto: t("reinfo_vig") })]);
    var delA = estado.tipos.filter(function (x) { return x.a === "cliente" && x.b === "A" && x.c !== "otro" && (!natural || x.nat); });
    var sec1 = h("div", { clase: "subbloque", id: "bloque-a-planta" }, [h("h3", { texto: t("req_planta") })]), sec2 = h("div", { clase: "subbloque", id: "bloque-a-adic" }, [h("h3", { texto: t("trz_adic") })]);
    delA.forEach(function (x) { (x.ad ? sec2 : sec1).appendChild(filaDoc(x, "", d)); });
    A.appendChild(sec1); A.appendChild(sec2);
    v.appendChild(A);
    // pedidos extra de ACUPEX
    var O = h("section", { clase: "bloque", id: "bloque-extra" });
    if (!d.pedidos.length) O.appendChild(h("p", { clase: "menor", texto: t("sin_pedidos") }));
    d.pedidos.forEach(function (p) {
      var def = estado.tipos.filter(function (x) { return x.c === "otro"; })[0];
      O.appendChild(filaDoc(def, "pedido-" + p.id, d, { nombre: t("pedido") + ": " + p.descripcion, para: "", ob: p.obligatorio }));
    });
    v.appendChild(O);
    // D cliente (recomendados)
    var R = h("section", { clase: "bloque", id: "bloque-recomendados" }, [h("h2", { texto: t("bloqueR") }), h("p", { texto: t("bloqueR_p") })]);
    estado.tipos.filter(function (x) { return x.a === "cliente" && x.b === "D"; }).forEach(function (x) { R.appendChild(filaDoc(x, "", d)); });
    v.appendChild(R);
    // por entrega: B + C + D(lote)
    var L = h("section", { clase: "bloque", id: "bloque-entregas" }, [h("h2", { texto: t("bloqueL") }), h("p", { texto: t("bloqueL_p") })]);
    var nueva = h("form", { clase: "subir", id: "form-entrega-nueva", novalidate: "" });
    var ri = h("input", { type: "text", maxlength: "30", "aria-label": t("entrega_ref"), "data-campo": "ref-nueva" }), er = h("p", { clase: "error", role: "alert", hidden: "" });
    nueva.appendChild(h("label", { texto: t("entrega_nueva") })); nueva.appendChild(ri);
    nueva.appendChild(h("button", { clase: "sec", type: "submit", texto: t("crear_entrega") })); nueva.appendChild(er);
    nueva.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var r = ri.value.trim();
      if (!/^[A-Za-z0-9-]{1,30}$/.test(r)) { er.textContent = t("err_ref"); er.hidden = false; return; }
      estado.refsNuevos = (estado.refsNuevos || []).concat([r]); pintarDocs(); toast(t("toast_entrega"), "ok");
    });
    L.appendChild(nueva);
    refsConocidos(d).forEach(function (ref) {
      var tz = window.LOGICA.trazaLote(estado.tipos, d.docs, ref, estado.hoy);
      var g = h("div", { clase: "entrega-grp", "data-ref": ref }, [h("h3", { texto: t("ticket") + " " + ref + " · " + tz.pct + "%" }), h("progress", { clase: "avance", max: "100", value: String(tz.pct) })]);
      estado.tipos.filter(function (x) { return x.a === "lote"; }).sort(function (a, b) { return (b.ob ? 1 : 0) - (a.ob ? 1 : 0); }).forEach(function (x) { g.appendChild(filaDoc(x, ref, d)); });
      L.appendChild(g);
    });
    v.appendChild(L);
    aplicarFiltro();
  }

  function recargar() {
    return window.Api.datos().then(function (d) {
      estado.datos = d; estado.tipos = tiposEfectivos(d.tipos);
      // «Habilitado» solo si hoy están completos y vigentes los requisitos (REINFO/concesión vencidos cierran la compuerta aunque el servidor aún no haya corrido el vencimiento)
      d.cliente.habilitado = !!d.cliente.habilitado && window.LOGICA.avanceCliente(estado.tipos, d.docs, d.pedidos, estado.hoy, d.cliente.persona).completo;
      pintarCabecera(); pintarProceso(); pintarDocs();
    });
  }
  function pintarCabecera() {
    var n = estado.datos.cliente.nombre;
    $("usuario-nombre").textContent = n; $("saludo").textContent = t("hola") + ", " + n;
  }
  function cambiarTab(x) {
    estado.tab = x;
    $("tab-proceso").setAttribute("aria-selected", String(x === "proceso")); $("tab-docs").setAttribute("aria-selected", String(x === "docs")); $("tab-pagos").setAttribute("aria-selected", String(x === "pagos"));
    $("vista-proceso").hidden = x !== "proceso"; $("vista-docs").hidden = x !== "docs"; $("vista-pagos").hidden = x !== "pagos";
    if (x === "pagos" && !estado.pagos) cargarPagos();
    arriba();
  }

  // ---------- sesión ----------
  function textoClave() {
    var m = estado.modoClave, primer = (m === "primer" || m === "recuperar");
    $("clave-titulo").textContent = primer ? t("clave_t") : t("clave_cambiar_t");
    $("clave-texto").textContent = m === "primer" ? t("clave_p") : m === "recuperar" ? t("clave_rec_p") : t("clave_rec_p");
  }
  function entrarAlPanel() {
    ocupado(true);
    return window.Api.estado().then(function (s) {
      if (!s.clavePropia) { abrirClave("primer"); return null; }
      return recargar().then(function () { cambiarTab("proceso"); mostrar("panel"); });
    }).catch(function () { cerrarSesion(t("err_datos")); }).then(function () { ocupado(false); });
  }
  function abrirClave(modo) {
    estado.modoClave = modo; textoClave();
    $("bloque-consent").hidden = (modo !== "primer"); $("clave-cancelar").hidden = (modo !== "cambiar");
    $("form-clave").reset(); msg("error-clave", ""); mostrar("clave");
  }
  function cerrarSesion(aviso) {
    try { borrBorrar(); } catch (e) {}   // el borrador de pago (banco, operación, monto) no queda en un equipo compartido
    estado.datos = null; $("vista-proceso").textContent = ""; $("vista-docs").textContent = ""; estado.refsNuevos = [];
    window.Api.salir().catch(function () {}).then(function () { estado.datos = null; estado.pagos = null; estado.subidas = {}; ["saludo", "usuario-nombre", "vista-proceso", "vista-docs", "vista-pagos"].forEach(function (i) { $(i).textContent = ""; }); $("form-login").reset(); msg("error-login", aviso || ""); mostrar("login"); });
  }
  // «Mostrar clave»: en celular se escribe mal a ciegas.
  function botonesVerClave() {
    Array.prototype.forEach.call(document.querySelectorAll("input[type=password]"), function (inp) {
      var b = h("button", { type: "button", clase: "ver-clave", "aria-controls": inp.id, "aria-pressed": "false" });
      function pintar() { var v = inp.type === "text"; b.textContent = v ? t("ocultar_clave") : t("ver_clave"); b.setAttribute("aria-pressed", String(v)); }
      b.addEventListener("click", function () { inp.type = inp.type === "password" ? "text" : "password"; pintar(); });
      b._pintar = pintar; pintar(); inp.parentNode.insertBefore(b, inp.nextSibling);
    });
  }
  function repintarVerClave() { Array.prototype.forEach.call(document.querySelectorAll(".ver-clave"), function (b) { b._pintar(); }); }
  function soloDigitos(v) { return v.replace(/\D/g, ""); }
  function eventos() {
    $("lang-es").addEventListener("click", function () { window.TXT.set("es"); traducir(); if (estado.datos) { pintarProceso(); pintarDocs(); pintarCabecera(); if (estado.pagos) pintarPagos(); } });
    $("lang-en").addEventListener("click", function () { window.TXT.set("en"); traducir(); if (estado.datos) { pintarProceso(); pintarDocs(); pintarCabecera(); if (estado.pagos) pintarPagos(); } });
    function accesoTab(equipo) {
      $("acc-clientes").setAttribute("aria-selected", String(!equipo)); $("acc-equipo").setAttribute("aria-selected", String(equipo));
      $("form-login").hidden = equipo; $("ir-olvide").hidden = equipo; $("caja-cupo").hidden = equipo; $("form-equipo").hidden = !equipo;
    }
    $("acc-clientes").addEventListener("click", function () { accesoTab(false); });
    $("acc-equipo").addEventListener("click", function () { accesoTab(true); });
    $("form-equipo").addEventListener("submit", function (ev) {
      ev.preventDefault(); msg("error-equipo", "");
      var correo = $("correo").value.trim(), clave = $("clave-equipo").value;
      if (!correo || !clave) { msg("error-equipo", t("err_equipo")); return; }
      ocupado(true);
      window.Api.staffLogin(correo, clave).then(function () {
        $("clave-equipo").value = "";
        window.PORTAL_TEST.irEquipo = "../admin/" + (window.ES_DEMO ? "?demo=1" : "");
        if (!window.PORTAL_TEST.noRedirigir) location.href = window.PORTAL_TEST.irEquipo;
      }).catch(function () { msg("error-equipo", t("err_equipo")); }).then(function () { ocupado(false); });
    });
    $("tab-proceso").addEventListener("click", function () { cambiarTab("proceso"); });
    $("tab-docs").addEventListener("click", function () { cambiarTab("docs"); });
    $("tab-pagos").addEventListener("click", function () { cambiarTab("pagos"); });
    window.addEventListener("beforeunload", function (e) { if (COLA.pendientes() > 0 || COLA.fallidas().length) { e.preventDefault(); e.returnValue = t("salir_subiendo"); return e.returnValue; } });
    $("form-login").addEventListener("submit", function (ev) {
      ev.preventDefault(); msg("error-login", "");
      var ruc = soloDigitos($("ruc").value), clave = $("clave").value;
      var accesoDemo = window.Api && window.Api.demo && /^admin$/i.test($("ruc").value.trim()) && clave === "admin";
      if (accesoDemo) ruc = "admin";
      if (!accesoDemo && (!window.CLAVE.rucValido(ruc) || !clave)) { msg("error-login", t("err_login_vacio")); return; }
      estado.ruc = ruc; ocupado(true);
      window.Api.login(ruc, clave).then(function (r) {
        $("clave").value = "";
        if (r.paso === "codigo") { $("form-codigo").reset(); msg("error-codigo", ""); mostrar("codigo"); return; }
        return entrarAlPanel();
      }).catch(function (e) { msg("error-login", e && e.message === "envio" ? t("err_envio") : t("err_login")); }).then(function () { ocupado(false); });
    });
    $("form-codigo").addEventListener("submit", function (ev) {
      ev.preventDefault(); msg("error-codigo", ""); ocupado(true);
      window.Api.codigo(estado.ruc, soloDigitos($("codigo").value)).then(function () { return entrarAlPanel(); })
        .catch(function () { msg("error-codigo", t("err_codigo")); }).then(function () { ocupado(false); });
    });
    $("codigo-volver").addEventListener("click", function () { mostrar("login"); });
    $("ir-olvide").addEventListener("click", function () { $("form-olvide").reset(); msg("msg-olvide", ""); mostrar("olvide"); });
    $("olvide-volver").addEventListener("click", function () { mostrar("login"); });
    $("form-olvide").addEventListener("submit", function (ev) {
      ev.preventDefault(); var mo = $("msg-olvide"), malo = soloDigitos($("ruc-olvide").value).length !== 11; mo.className = malo ? "error" : "exito"; if (malo) { msg("msg-olvide", t("err_ruc")); return; } ocupado(true);
      window.Api.olvide(soloDigitos($("ruc-olvide").value)).then(function () { msg("msg-olvide", t("olvide_ok")); }).then(function () { ocupado(false); });
    });
    $("form-clave").addEventListener("submit", function (ev) {
      ev.preventDefault(); msg("error-clave", "");
      var a = $("clave-nueva").value, b = $("clave-nueva2").value, motivo = window.CLAVE.claveDebil(a, estado.ruc);
      if (motivo) { msg("error-clave", t("d_" + motivo)); return; }
      if (a !== b) { msg("error-clave", t("no_coinciden")); return; }
      if (estado.modoClave === "primer" && !$("consent").checked) { msg("error-clave", t("aceptar_priv")); return; }
      ocupado(true);
      window.Api.cambiarClave(a, estado.modoClave === "primer").then(function () { return entrarAlPanel(); })
        .catch(function (e) { msg("error-clave", e && e.message === "debil" ? t("d_otra") : t("d_otra")); }).then(function () { ocupado(false); });
    });
    $("clave-cancelar").addEventListener("click", function () { mostrar("panel"); });
    $("btn-cambiar-clave").addEventListener("click", function () { abrirClave("cambiar"); });
    $("btn-salir").addEventListener("click", function () { cerrarSesion(""); });
    ["click", "keydown", "touchstart"].forEach(function (n) { document.addEventListener(n, function () { estado.ultimo = Date.now(); }); });
    setInterval(function () { if (estado.datos && Date.now() - estado.ultimo > 15 * 60000) cerrarSesion(t("inactividad")); }, 30000);
  }

  // ---------- arranque ----------
  window.TXT.set(window.TXT.lang); botonesVerClave(); window.__verClave = true; traducir(); eventos(); estado.ultimo = Date.now(); estado.hoy = window.Api.hoy(); medirBarra(); window.addEventListener("resize", medirBarra); window.addEventListener("orientationchange", medirBarra);
  if (window.ES_DEMO) {
    $("aviso-demo").hidden = false; pintarAviso();
    var rucDemo = $("ruc"); rucDemo.setAttribute("inputmode", "text"); rucDemo.removeAttribute("pattern"); rucDemo.setAttribute("placeholder", "admin"); rucDemo.setAttribute("maxlength", "11");
  }
  if (window.Api.alRecuperar) window.Api.alRecuperar(function () { abrirClave("recuperar"); });
  ocupado(true);
  window.Api.iniciar().then(function () {
    if (!window.ES_DEMO) return window.Api.sesion().then(function (hay) { if (hay) return entrarAlPanel(); mostrar("login"); });
    mostrar("login");
  }).catch(function (e) { mostrar("login"); msg("error-login", e.message === "sin_config" ? t("sin_config") : t("sin_carga")); }).then(function () { ocupado(false); });
  window.PORTAL_TEST = { pagosRecargar: function () { estado.pagos = null; return window.Api.pagosDatos().then(function (x) { estado.pagos = x; pintarPagos(); }); }, pagosRepintar: function () { pintarPagos(); }, estado: estado, recargar: recargar };
})();
