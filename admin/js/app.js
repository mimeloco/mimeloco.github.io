// Panel interno ACUPEX. Todo texto de la base se pinta con textContent (nunca innerHTML). Los archivos de clientes solo se descargan, jamás se incrustan.
(function () {
  var api = window.ADM_API, AL = window.ADMLOG, LG = window.LOGICA, CAT = window.CATALOGO, PR = window.PROGRAMAR;
  var PAGOS = [], PAGOS_ERR = false;
  var S = null, hoy = api.hoy(), rol = "operador", quien = "Equipo", calMes = null, cargaN = 0, idleT = null;
  var ESTADOS = ["pesado", "muestreo", "laboratorio", "liquidacion", "factura", "pagado"];
  var ETQ = { pendiente: "Falta", subido: "Subido", en_revision: "En revisión", aprobado: "Aprobado", observado: "Observado", vencido: "Vencido" };
  var ATTR = /^(type|value|placeholder|for|id|name|min|max|step|disabled|checked|colspan|data-label|role|maxlength|inputmode|autocomplete|title|rows|selected|href|aria-[a-z]+|required)$/;

  function $(id) { return document.getElementById(id); }
  function h(tag, p, kids) {
    var e = document.createElement(tag); p = p || {};
    Object.keys(p).forEach(function (k) {
      if (k === "clase") e.className = p[k]; else if (k === "texto") e.textContent = p[k];
      else if (k === "on") Object.keys(p.on).forEach(function (ev) { e.addEventListener(ev, p.on[ev]); });
      else if (k === "a") Object.keys(p.a).forEach(function (a) { if (ATTR.test(a) && p.a[a] !== false && p.a[a] != null) e.setAttribute(a, p.a[a] === true ? "" : String(p.a[a])); });
    });
    (kids || []).forEach(function (k) { if (k == null) return; e.appendChild(typeof k === "string" ? document.createTextNode(k) : k); });
    return e;
  }
  function vaciar(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }
  // sin zona (demo): tal cual; con zona (servidor): hora de Lima
  function fechaHora(ts) { var s = String(ts); if (/(Z|[+-]\d\d:?\d\d)$/.test(s)) s = new Date(s).toLocaleString("sv-SE", { timeZone: "America/Lima" }); return fecha(s) + " " + s.slice(11, 16); }
  function fecha(s) { if (!s) return "—"; var p = String(s).slice(0, 10).split("-"); return p[2] + "/" + p[1] + "/" + p[0]; }
  function num(n, d) { return n == null || n === "" ? "—" : Number(n).toLocaleString("es-PE", { minimumFractionDigits: d || 0, maximumFractionDigits: d == null ? 2 : d }); }
  function etq(clase, texto) { return h("span", { clase: "etq s-" + clase, texto: texto }); }
  function nombreTipo(c) { var t = CAT.porCodigo(c); return t ? t.es[0] : c; }
  function cliente(id) { for (var i = 0; i < S.clientes.length; i++) if (S.clientes[i].id === id) return S.clientes[i]; return null; }
  function esAdmin() { return rol === "admin"; }

  function aviso(texto, tipo) {
    var m = $("msg"); m.hidden = false;
    var t = h("div", { clase: "toast" + (tipo === "error" ? " error" : ""), a: { role: tipo === "error" ? "alert" : "status" }, texto: texto });
    while (m.firstChild) m.removeChild(m.firstChild); m.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); if (!m.childNodes.length) m.hidden = true; }, tipo === "error" ? 9000 : 4000);
  }
  // Confirmación propia (no usa window.confirm). Devuelve una promesa true/false.
  function confirmar(titulo, texto, si) {
    return new Promise(function (res) {
      var velo = h("div", { clase: "velo", a: { role: "dialog", "aria-modal": "true", id: "dialogo" } });
      function fin(v) { document.removeEventListener("keydown", tecla, true); if (velo.parentNode) velo.parentNode.removeChild(velo); res(v); }
      function tecla(e) { if (e.key === "Escape") { e.preventDefault(); fin(false); } }
      var bn = h("button", { clase: "btn", a: { type: "button", id: "conf-no" }, texto: "Cancelar", on: { click: function () { fin(false); } } });
      var bs = h("button", { clase: "btn mal", a: { type: "button", id: "conf-si" }, texto: si || "Confirmar", on: { click: function () { fin(true); } } });
      velo.appendChild(h("div", { clase: "dialogo" }, [h("h2", { texto: titulo }), h("p", { texto: texto }), h("div", { clase: "derecha en-linea" }, [bn, bs])]));
      document.body.appendChild(velo); document.addEventListener("keydown", tecla, true); bn.focus();
    });
  }
  function cargando(on) { cargaN += on ? 1 : -1; if (cargaN < 0) cargaN = 0; $("cargando").hidden = cargaN === 0; }
  function pantalla(id) { ["pantalla-login", "pantalla-mfa", "pantalla-panel"].forEach(function (p) { $(p).hidden = p !== id; }); $("usuario").hidden = id !== "pantalla-panel"; }

  // ---- acción: ejecuta, recarga el estado del servidor y repinta ----
  function recargar() {
    return api.estado().then(function (s) { S = s; rol = s.rol || rol; return api.pagosLista(); })
      .then(function (p) { PAGOS = (p && p.pagos) || []; PAGOS_ERR = false; }, function () { PAGOS = []; PAGOS_ERR = true; });
  }
  function run(promesa, ok) {
    var y = window.scrollY; cargando(true);
    return Promise.resolve(promesa).then(recargar).then(function () { render(); window.scrollTo(0, y); if (ok) aviso(ok, "ok"); return true; })
      .catch(function (e) { aviso(AL.msgError(e), "error"); return false; }).then(function (r) { cargando(false); return r; });
  }

  // ---- descarga segura: enlace firmado de 60 s, nunca se abre dentro de la página ----
  function descargar(d, esPago) {
    cargando(true);
    (esPago ? api.urlPago(d.ruta, d.id) : api.urlDoc(d.ruta, d.id)).then(function (url) {
      if (!url) { aviso("Demo: no hay archivo real. En producción se descarga con enlace firmado de 60 s.", "ok"); return; }
      var a = document.createElement("a"); a.href = url; a.rel = "noopener noreferrer"; a.download = ""; document.body.appendChild(a); a.click(); document.body.removeChild(a);
      aviso("Descarga iniciada (enlace de 60 s).", "ok");
    }).catch(function (e) { aviso(AL.msgError(e), "error"); }).then(function () { cargando(false); });
  }

  // ================= LISTA DE CLIENTES =================
  function vacio(titulo, texto) { return h("div", { clase: "vacio" }, [h("b", { texto: titulo }), h("span", { texto: texto || "" })]); }
  function thOrd(cols, ord, repintar) {
    var tr = h("tr");
    cols.forEach(function (c) {
      var th = h("th", { a: { scope: "col" } });
      if (c.k) {
        th.setAttribute("aria-sort", ord.k === c.k ? (ord.d > 0 ? "ascending" : "descending") : "none");
        th.appendChild(h("button", { a: { type: "button" }, texto: c.t, on: { click: function () { if (ord.k === c.k) ord.d = -ord.d; else { ord.k = c.k; ord.d = 1; } repintar(); } } }));
      } else th.textContent = c.t;
      tr.appendChild(th);
    });
    return h("thead", {}, [tr]);
  }
  function ordenar(filas, ord) {
    return filas.slice().sort(function (a, b) {
      var x = a.k[ord.k], y = b.k[ord.k]; if (x == null) x = ""; if (y == null) y = "";
      return (x < y ? -1 : x > y ? 1 : 0) * ord.d;
    });
  }
  function pagosPend() { return PAGOS.filter(function (p) { return p.vigente && p.estado === "en_evaluacion"; }).length; }
  function proximaFecha() {
    var m = null;
    S.prog.forEach(function (g) { var c = cliente(g.cliente_id); if (c && c.habilitado && g.inicio && g.inicio >= hoy && (!m || g.inicio < m)) m = g.inicio; });
    return m;
  }
  function vistaClientes() {
    var v = vaciar($("vista")), ord = { k: "nombre", d: 1 };
    var res = S.clientes.map(function (c) { return { c: c, r: AL.resumen(S, c, hoy) }; });
    var hab = res.filter(function (x) { return x.c.habilitado; }).length, activos = res.filter(function (x) { return x.c.activo; }).length;
    var rev = res.filter(function (x) { return x.r.revisar > 0; }).length, nAl = res.reduce(function (s, x) { return s + x.r.alertas.length; }, 0);
    var tnc = S.clientes.reduce(function (s, c) { return s + (c.habilitado ? AL.tnCola(S, c.id) : 0); }, 0), prox = proximaFecha();
    function k(r, c, sub) { return h("div", { clase: "kpi" }, [h("div", { clase: "rotulo", texto: r }), h("div", { clase: "cifra", texto: c }), sub ? h("div", { clase: "menor", texto: sub }) : null]); }
    v.appendChild(h("h1", { texto: "Clientes" }));
    v.appendChild(h("p", { clase: "sub", texto: "Avance de documentos, habilitación y fecha estimada de proceso." }));
    v.appendChild(h("div", { clase: "kpis", a: { id: "kpis" } }, [k("Clientes activos", String(activos)), k("En revisión", String(rev), "con documentos por revisar"), k("Habilitados", String(hab), "de " + activos), k("TN en cola", num(tnc, 1), "capacidad " + num(S.capacidad) + " TN/día"),
      k("Próximo proceso", prox ? fecha(prox) : "—", nAl ? nAl + " alerta(s) de vencimiento" : "sin alertas"),
      k("Pagos en evaluación", String(pagosPend()), PAGOS.filter(function (p) { return p.vigente && p.estado === "confirmado"; }).length + " confirmados")]));
    var q = h("input", { a: { id: "buscar", type: "search", placeholder: "Nombre o RUC  ( / )", "aria-label": "Buscar" } });
    function sel(id, et, opts) { return h("div", {}, [h("label", { a: { for: id }, texto: et }), h("select", { a: { id: id } }, opts.map(function (o) { return h("option", { a: { value: o[0] }, texto: o[1] }); }))]); }
    var fBox = sel("filtro", "Estado", [["todos", "Todos"], ["hab", "Habilitados"], ["nohab", "No habilitados"], ["revisar", "Por revisar"]]), aBox = sel("filtro-alerta", "Alertas", [["todas", "Todas"], ["con", "Con alertas"], ["vencido", "Vencidas"], ["sin", "Sin alertas"]]);
    var f = fBox.querySelector("select"), fa = aBox.querySelector("select");
    v.appendChild(h("div", { clase: "tarjeta barra-herr" }, [h("div", {}, [h("label", { a: { for: "buscar" }, texto: "Buscar" }), q]), fBox, aBox]));
    var tabla = h("table", { clase: "t", a: { id: "tabla-clientes" } }), cont = h("div", { clase: "tabla-wrap" }, [tabla]), vacioBox = h("div");
    v.appendChild(cont); v.appendChild(vacioBox);
    var cols = [{ t: "Cliente", k: "nombre" }, { t: "RUC", k: "ruc" }, { t: "Documentos", k: "docs" }, { t: "Habilitado", k: "hab" }, { t: "Lotes", k: "lotes" }, { t: "Fecha estimada", k: "fecha" }, { t: "Alertas", k: "alertas" }];
    function pintar() {
      var term = q.value.trim().toLowerCase(), fil = f.value, fal = fa.value, tb = h("tbody"), filas = [];
      res.forEach(function (x) {
        var c = x.c, r = x.r, g = r.prog;
        if (term && c.nombre.toLowerCase().indexOf(term) < 0 && c.ruc.indexOf(term) < 0) return;
        if ((fil === "hab" && !c.habilitado) || (fil === "nohab" && c.habilitado) || (fil === "revisar" && !r.revisar)) return;
        var venc = r.alertas.some(function (a) { return a.nivel === "vencido"; });
        if ((fal === "con" && !r.alertas.length) || (fal === "sin" && r.alertas.length) || (fal === "vencido" && !venc)) return;
        var est = !c.habilitado ? "—" : (g && g.inicio ? fecha(g.inicio) + (g.fin && g.fin !== g.inicio ? " → " + fecha(g.fin) : "") : "sin fecha");
        var tr = h("tr", { clase: "clic" }, [
          h("td", { a: { "data-label": "Cliente" } }, [h("a", { a: { href: "#/cliente/" + encodeURIComponent(c.id) }, texto: c.nombre }), h("div", { clase: "menor", texto: c.persona === "natural" ? "Persona natural" : "Persona jurídica" })]),
          h("td", { clase: "mono", a: { "data-label": "RUC" }, texto: c.ruc }),
          h("td", { a: { "data-label": "Documentos" } }, [h("div", {}, [h("b", { texto: r.av.hechos + " de " + r.av.total }), r.revisar ? h("span", { clase: "menor", texto: " · " + r.revisar + " por revisar" }) : null]), h("progress", { clase: "avance", a: { max: r.av.total || 1, value: r.av.hechos, "aria-label": "Avance de " + c.nombre } })]),
          h("td", { a: { "data-label": "Habilitado" } }, [c.habilitado ? etq("ok", "Habilitado") : etq("pendiente", "Pendiente")]),
          h("td", { clase: "num", a: { "data-label": "Lotes" }, texto: r.lotes + " · " + num(r.tn, 1) + " TN" }),
          h("td", { a: { "data-label": "Fecha estimada" }, texto: est }),
          h("td", { a: { "data-label": "Alertas" } }, [r.alertas.length ? etq(venc ? "vencido" : "por_vencer", r.alertas.length + (venc ? " vencida(s)" : " por vencer")) : etq("ok", "Al día")])]);
        tr.addEventListener("click", function () { location.hash = "#/cliente/" + encodeURIComponent(c.id); });
        filas.push({ tr: tr, k: { nombre: c.nombre.toLowerCase(), ruc: c.ruc, docs: r.av.total ? r.av.hechos / r.av.total : 0, hab: c.habilitado ? 1 : 0, lotes: r.tn, fecha: g && g.inicio && c.habilitado ? g.inicio : "9999", alertas: r.alertas.length } });
      });
      ordenar(filas, ord).forEach(function (x) { tb.appendChild(x.tr); });
      vaciar(tabla); tabla.appendChild(thOrd(cols, ord, pintar)); tabla.appendChild(tb);
      vaciar(vacioBox); cont.hidden = !filas.length;
      if (!filas.length) vacioBox.appendChild(vacio(res.length ? "Sin resultados" : "Aún no hay clientes", res.length ? "Prueba con otro nombre, RUC o quita los filtros." : "Crea el primero en «Alta de cliente»."));
    }
    q.addEventListener("input", pintar); f.addEventListener("change", pintar); fa.addEventListener("change", pintar); pintar();
  }

  // ================= FICHA DE CLIENTE =================
  function textoAlerta(a) {
    var n = nombreTipo(a.tipo);
    if (a.nivel === "vencido") return n + ": vencido hace " + a.dias + " día(s)." + (a.emisionDias != null ? " Emitido hace " + a.emisionDias + " días." : "");
    return n + ": vence en " + a.dias + " día(s).";
  }
  function datosFicha(d) {
    var dl = h("dl", { clase: "ficha-datos" });
    var etiquetas = {}; CAT.FICHA.forEach(function (f) { etiquetas[f[0]] = f[1]; });
    Object.keys(d).forEach(function (k) { dl.appendChild(h("dt", { texto: etiquetas[k] || k })); dl.appendChild(h("dd", { texto: typeof d[k] === "object" ? JSON.stringify(d[k]) : String(d[k]) })); });
    return dl;
  }
  function bancarios(b) {
    var o = typeof b === "string" ? JSON.parse(b) : b, cta = String(o.cuenta || ""), visible = false, span = h("span", { clase: "mono" });
    function pint() { span.textContent = visible ? cta : cta.slice(0, 3) + "•".repeat(Math.max(0, cta.length - 6)) + cta.slice(-3); }
    var bt = h("button", { clase: "btn", a: { type: "button" }, texto: "Mostrar", on: { click: function () { visible = !visible; bt.textContent = visible ? "Ocultar" : "Mostrar"; pint(); if (visible) setTimeout(function () { visible = false; bt.textContent = "Mostrar"; pint(); }, 15000); } } });
    pint();
    return h("div", {}, [h("div", { texto: "Banco: " + (o.banco || "—") + " · Titular: " + (o.titular || "—") + " · Doc. titular: " + (o.doc_titular || "—") }), h("div", {}, [h("span", { texto: "Cuenta: " }), span, bt]),
      h("div", { clase: "menor", texto: "Todo pago es por transferencia al titular. Dato sensible: no copiar a otros lugares." })]);
  }
  // Fila de documento (última versión + historial). ref = '' (cliente), ticket del lote o 'pedido-N'.
  function filaDoc(c, tipo, ref, titulo, obligatorio) {
    var docs = AL.docsDe(S, c.id), filas = LG.filasDe(docs, tipo, ref), est = LG.estadoDoc(filas, hoy), u = est.doc;
    var motivo = h("input", { a: { type: "text", placeholder: "Motivo (para observar o marcar vencido)", maxlength: 500, "aria-label": "Motivo" } });
    var cab = h("div", { clase: "doc-cab" }, [h("h3", { texto: titulo }), h("span", {}, [obligatorio ? etq("pendiente", "Obligatorio") : null, " ", etq(est.estado, ETQ[est.estado])])]);
    var nodo = h("div", { clase: "doc" }, [cab]);
    if (!u) { nodo.appendChild(h("div", { clase: "para", texto: "Sin documento subido." })); return nodo; }
    nodo.appendChild(h("div", { clase: "meta" }, [h("span", { texto: "Versión " + u.version }), h("span", { texto: "Subido " + fecha(u.subido) }), u.vence ? h("span", { texto: "Vence " + fecha(u.vence) }) : null,
      u.revisado ? h("span", { texto: "Revisado " + fecha(u.revisado) + (u.revisado_por ? " por " + u.revisado_por : "") }) : null, u.nombre_orig ? h("span", { texto: u.nombre_orig }) : null]));
    if (u.motivo) nodo.appendChild(h("div", { clase: "motivo", texto: "Motivo: " + u.motivo }));
    if (u.datos) nodo.appendChild(h("details", { clase: "hist-d" }, [h("summary", { texto: "Ver datos del formulario" }), datosFicha(u.datos)]));
    if (u.bancarios) nodo.appendChild(bancarios(u.bancarios));
    else if (tipo === "datos_bancarios") nodo.appendChild(h("div", { clase: "menor", texto: "Datos bancarios: solo administrador." }));
    var ac = h("div", { clase: "acciones" });
    if (u.ruta) ac.appendChild(h("button", { clase: "btn", a: { type: "button" }, texto: "Descargar", on: { click: function () { descargar(u); } } }));
    if (u.estado !== "aprobado") ac.appendChild(h("button", { clase: "btn ok", a: { type: "button" }, texto: "Aprobar", on: { click: function () { run(api.setEstado(u.id, "aprobado", null), "Aprobado."); } } }));
    if (u.estado === "subido") ac.appendChild(h("button", { clase: "btn", a: { type: "button" }, texto: "En revisión", on: { click: function () { run(api.setEstado(u.id, "en_revision", null), "En revisión."); } } }));
    // Rechazo automático según CRITERIOS_REVISION.md: ilegible, nombre distinto, suspendido o vencido → se rechaza y se le pide al cliente el documento vigente.
    var RECHAZO = { ilegible: "Rechazado: el documento está ilegible o borroso. Envíanos el documento vigente en PDF o una foto nítida.", nombre: "Rechazado: el nombre o número del documento no coincide con el titular registrado. Envíanos el documento vigente correcto.", suspendido: "Rechazado: el documento figura suspendido o no vigente. Envíanos el documento vigente.", vencido: "Rechazado: el documento está vencido. Envíanos el documento vigente." };
    var causa = h("select", { a: { "aria-label": "Causa de rechazo" } }, [["", "Causa de rechazo…"], ["ilegible", "Ilegible o borroso"], ["nombre", "Nombre o número no coincide"], ["suspendido", "Suspendido o no vigente"], ["vencido", "Vencido"]].map(function (o) { return h("option", { a: { value: o[0] }, texto: o[1] }); }));
    ac.appendChild(causa);
    ac.appendChild(h("button", { clase: "btn mal", a: { type: "button" }, texto: "Rechazar y avisar", on: { click: function () { if (!causa.value) { aviso("Elige la causa de rechazo.", "error"); causa.focus(); return; } var extra = motivo.value.trim(); run(api.setEstado(u.id, "observado", RECHAZO[causa.value] + (extra ? " " + extra : "")), "Rechazado: el cliente verá el motivo y deberá enviar el vigente."); } } }));
    ac.appendChild(motivo);
    ac.appendChild(h("button", { clase: "btn mal", a: { type: "button" }, texto: "Observar", on: { click: function () { if (motivo.value.trim().length < 3) { aviso("Escribe el motivo (mínimo 3 letras).", "error"); motivo.focus(); return; } run(api.setEstado(u.id, "observado", motivo.value.trim()), "Observado."); } } }));
    ac.appendChild(h("button", { clase: "btn mal", a: { type: "button" }, texto: "Marcar vencido", on: { click: function () { if (motivo.value.trim().length < 3) { aviso("Escribe el motivo (mínimo 3 letras).", "error"); motivo.focus(); return; } confirmar("Marcar vencido", "El documento deja de valer y se cierra la habilitación del cliente.", "Marcar vencido").then(function (si) { if (si) run(api.vencer(u.id, motivo.value.trim()), "Marcado vencido."); }); } } }));
    nodo.appendChild(ac);
    if (filas.length > 1) {
      var ul = h("ul", {}), orden = filas.slice().sort(function (a, b) { return b.version - a.version; });
      orden.forEach(function (d) { ul.appendChild(h("li", {}, ["v" + d.version + " · " + fecha(d.subido) + " · " + (ETQ[d.estado] || d.estado) + " ", d.ruta ? h("button", { clase: "btn", a: { type: "button" }, texto: "Descargar", on: { click: function () { descargar(d); } } }) : null])); });
      nodo.appendChild(h("details", { clase: "hist-d" }, [h("summary", { texto: "Historial (" + filas.length + " versiones)" }), ul]));
    }
    return nodo;
  }
  function proximosVenc(c) {
    var out = [], vistos = {};
    S.tipos.forEach(function (t) {
      if (t.ambito !== "cliente" || vistos[t.codigo] || !AL.aplicaA(t, c.persona)) return; vistos[t.codigo] = 1;
      var u = LG.ultima(LG.filasDe(AL.docsDe(S, c.id), t.codigo, "")); if (!u || !u.vence) return;
      var d = AL.dif(hoy, u.vence); if (d <= 60) out.push({ tipo: t.codigo, vence: u.vence, dias: d });
    });
    return out.sort(function (a, b) { return a.dias - b.dias; });
  }
  function lineaDocs(c) {
    var ev = [];
    AL.docsDe(S, c.id).forEach(function (d) {
      var n = nombreTipo(d.tipo) + (d.ref ? " (" + d.ref + ")" : "");
      ev.push({ f: String(d.subido).slice(0, 10), t: n + " v" + d.version + ": subido", cls: "" });
      if (d.revisado) ev.push({ f: String(d.revisado).slice(0, 10), t: n + ": " + (ETQ[d.estado] || d.estado).toLowerCase() + (d.revisado_por ? " por " + d.revisado_por : ""), cls: d.estado === "observado" ? "rojo" : "" });
      if (d.vence && d.vence >= hoy) ev.push({ f: d.vence, t: n + ": vence", cls: "futuro" });
    });
    return ev.sort(function (a, b) { return a.f < b.f ? 1 : a.f > b.f ? -1 : 0; }).slice(0, 25);
  }
  function vistaCliente(id) {
    var c = cliente(id), v = vaciar($("vista"));
    if (!c) { v.appendChild(h("p", { clase: "vacio", texto: "Cliente no encontrado." })); return; }
    var r = AL.resumen(S, c, hoy), av = r.av;
    v.appendChild(h("p", {}, [h("a", { clase: "enlace", a: { href: "#/clientes" }, texto: "← Clientes" })]));
    v.appendChild(h("h1", { texto: c.nombre }));
    var tarj = h("div", { clase: "tarjeta" });
    tarj.appendChild(h("div", { clase: "fila" }, [h("span", { texto: "RUC" }), h("b", { clase: "mono", texto: c.ruc })]));
    tarj.appendChild(h("div", { clase: "fila" }, [h("span", { texto: "Tipo de persona" }), h("b", { texto: c.persona === "natural" ? "Natural" : "Jurídica" })]));
    tarj.appendChild(h("div", { clase: "fila" }, [h("span", { texto: "Correo" }), h("b", { texto: c.email || "—" })]));
    tarj.appendChild(h("div", { clase: "fila" }, [h("span", { texto: "Primer ingreso" }), h("b", { texto: c.clave_propia ? "Ya cambió su clave" : "Pendiente (clave inicial)" })]));
    tarj.appendChild(h("div", { clase: "fila" }, [h("span", { texto: "Documentos obligatorios" }), h("b", { texto: av.hechos + " de " + av.total })]));
    tarj.appendChild(h("progress", { clase: "avance", a: { max: av.total || 1, value: av.hechos, "aria-label": "Avance" } }));
    tarj.appendChild(h("div", { clase: "fila" }, [h("span", { texto: "Habilitado para procesar" }), h("b", {}, [c.habilitado ? etq("ok", "Sí · " + fecha(c.habilitado_fecha)) : etq("pendiente", "No")])]));
    var bh = h("button", { clase: "btn " + (c.habilitado ? "mal" : "ok"), a: { type: "button", id: "btn-habilitar" }, texto: c.habilitado ? "Quitar habilitación" : "Habilitado para procesar",
      on: { click: function () { var quitar = c.habilitado, go = function () { run(api.habilitar(c.id, !c.habilitado).then(autoGuardar), quitar ? "Habilitación quitada." : "Habilitado para procesar."); }; if (quitar) confirmar("Quitar habilitación", "El cliente sale de la cola de proceso.", "Quitar").then(function (si) { if (si) go(); }); else go(); } } });
    if (!esAdmin()) { bh.disabled = true; bh.title = "Solo administrador"; } else if (!c.habilitado && !av.completo) bh.disabled = true;
    tarj.appendChild(h("div", { clase: "acciones" }, [bh]));
    if (!c.habilitado && !av.completo) {
      tarj.appendChild(h("p", { clase: "ayuda", texto: "No se puede habilitar. Falta aprobar y vigentes: " + av.faltan.map(function (f) { return f.indexOf("pedido-") === 0 ? "pedido extra " + f.slice(7) : nombreTipo(f); }).join(", ") + "." }));
    }
    v.appendChild(tarj);

    // alertas
    v.appendChild(h("h2", { clase: "sec-t", texto: "Alertas de vencimiento" }));
    if (!r.alertas.length) v.appendChild(vacio("Sin alertas", "Ningún documento vence pronto."));
    r.alertas.forEach(function (a) { v.appendChild(h("div", { clase: "alerta " + (a.nivel === "vencido" ? "vencido" : ""), texto: textoAlerta(a) })); });

    // próximos vencimientos (60 días) y línea de tiempo de documentos
    var prox = proximosVenc(c), tira = h("div", { clase: "venc-tira", a: { id: "venc-tira" } });
    prox.forEach(function (x) { tira.appendChild(h("div", { clase: "venc" + (x.dias < 0 ? " vencido" : "") }, [h("b", { texto: nombreTipo(x.tipo) }), h("div", { texto: (x.dias < 0 ? "Vencido hace " + (-x.dias) + " día(s)" : "Vence en " + x.dias + " día(s)") + " · " + fecha(x.vence) })])); });
    v.appendChild(h("h2", { clase: "sec-t", texto: "Próximos vencimientos (60 días)" }));
    v.appendChild(prox.length ? tira : vacio("Nada por vencer", "Sin documentos que venzan en los próximos 60 días."));
    var evs = lineaDocs(c);
    if (evs.length) {
      var ul = h("ul", { clase: "linea-doc", a: { id: "linea-doc" } });
      evs.forEach(function (e) { ul.appendChild(h("li", { clase: e.cls }, [h("time", { texto: fecha(e.f) }), e.t])); });
      v.appendChild(h("details", { clase: "bloque" }, [h("summary", { texto: "Línea de tiempo de documentos (" + evs.length + ")" }), ul]));
    }
    // cola
    var g = r.prog;
    v.appendChild(h("h2", { clase: "sec-t", texto: "Fecha estimada de proceso" }));
    var manual = h("input", { a: { type: "date", id: "fecha-manual", value: g && g.manual_inicio || "", "aria-label": "Fecha manual de inicio" } });
    v.appendChild(h("div", { clase: "tarjeta" }, [
      h("div", { clase: "fila" }, [h("span", { texto: "TN en cola" }), h("b", { texto: num(AL.tnCola(S, c.id), 1) })]),
      h("div", { clase: "fila" }, [h("span", { texto: "Ventana calculada" }), h("b", { texto: g && g.inicio ? fecha(g.inicio) + " → " + fecha(g.fin) + (g.menos_de_un_dia ? " (menos de 1 día)" : "") : "—" })]),
      g && g.manual_inicio ? h("div", { clase: "fila" }, [h("span", { texto: "Fecha fijada a mano" }), h("b", { texto: fecha(g.manual_inicio) })]) : null,
      h("div", { clase: "acciones" }, [manual,
        h("button", { clase: "btn", a: { type: "button" }, texto: "Fijar fecha", on: { click: function () { if (!manual.value) { aviso("Elige una fecha, o usa «Quitar fecha manual».", "error"); return; } fijarYRecalcular(c.id, manual.value); } } }),
        h("button", { clase: "btn", a: { type: "button" }, texto: "Quitar fecha manual", on: { click: function () { confirmar("Quitar fecha manual", "La cola se recalcula sin esa fecha fija.", "Quitar").then(function (si) { if (si) fijarYRecalcular(c.id, null); }); } } })]),
      !c.habilitado ? h("p", { clase: "ayuda", texto: "Solo entran a la cola los clientes habilitados." }) : null]));

    // documentos del cliente
    v.appendChild(h("h2", { clase: "sec-t", texto: "Documentos" }));
    ["A", "D"].forEach(function (b) {
      var ts = S.tipos.filter(function (t) { return t.ambito === "cliente" && t.bloque === b && t.codigo !== "otro" && AL.aplicaA(t, c.persona); });
      var obl = ts.filter(function (t) { return t.obligatorio; }), opc = ts.filter(function (t) { return !t.obligatorio; });
      if (b === "A") obl.concat(opc).forEach(function (t) { v.appendChild(filaDoc(c, t.codigo, "", nombreTipo(t.codigo), t.obligatorio)); });
      else if (opc.length) v.appendChild(h("details", { clase: "bloque" }, [h("summary", { texto: "Trazabilidad ampliada (recomendados, " + opc.length + ")" })].concat(opc.map(function (t) { return filaDoc(c, t.codigo, "", nombreTipo(t.codigo), false); }))));
    });

    // pedidos extra
    v.appendChild(h("h2", { clase: "sec-t", texto: "Pedidos extra" }));
    AL.pedidosDe(S, c.id).forEach(function (p) { v.appendChild(filaDoc(c, "otro", "pedido-" + p.id, p.descripcion, p.obligatorio)); });
    var pd = h("input", { a: { type: "text", id: "pedido-desc", maxlength: 300, placeholder: "Qué documento pides", "aria-label": "Descripción del pedido" } }), po = h("input", { a: { type: "checkbox", id: "pedido-ob", checked: true } });
    v.appendChild(h("div", { clase: "tarjeta sec-t" }, [h("div", { clase: "form-g" }, [h("div", {}, [h("label", { a: { for: "pedido-desc" }, texto: "Nuevo pedido" }), pd]), h("label", { clase: "check" }, [po, " Obligatorio (cierra la habilitación)"])]),
      h("button", { clase: "btn", a: { type: "button" }, texto: "Agregar pedido", on: { click: function () { if (pd.value.trim().length < 3) { aviso("Describe el pedido (mínimo 3 letras).", "error"); return; } run(api.pedido(c.id, pd.value.trim(), po.checked), "Pedido agregado."); } } })]));

    // lotes
    v.appendChild(h("h2", { clase: "sec-t", texto: "Lotes" }));
    var ls = AL.lotesDe(S, c.id);
    if (!ls.length) v.appendChild(vacio("Sin lotes", "Aún no hay entregas registradas para este cliente."));
    var tl = AL.lotesDe(S, c.id), tipos = AL.tiposLogica(S.tipos, c.persona), tdocs = AL.docsDe(S, c.id);
    ls.forEach(function (l) {
      var tz = LG.trazaLote(tipos, tdocs, l.ticket, hoy);
      var det = h("details", { clase: "lote" }, [h("summary", {}, [h("b", { texto: l.ticket + " · " + fecha(l.fecha) }), h("span", { texto: num(l.tn_netas != null ? l.tn_netas : l.tn_humedas, 2) + " TN" }), etq("subido", l.estado), h("span", { clase: "menor", texto: "Trazabilidad " + tz.pct + "%" })])]);
      var cuerpo = h("div", { clase: "lote-cuerpo" });
      S.tipos.filter(function (t) { return t.ambito === "lote" && (t.bloque === "B" || t.bloque === "C" || tdocs.some(function (d) { return d.tipo === t.codigo && d.ref === l.ticket; })); }).forEach(function (t) { cuerpo.appendChild(filaDoc(c, t.codigo, l.ticket, nombreTipo(t.codigo), t.obligatorio)); });
      det.appendChild(cuerpo); v.appendChild(det);
    });
  }
  // ================= COLA Y CALENDARIO (automática) =================
  var CC = window.CAPCOLA, ULTIMO = null;
  function horaLima() { try { return new Date().toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Lima" }); } catch (e) { return new Date().toISOString().slice(11, 16); } }
  function filasConNota(tipo) { var nota = AL.notaCliente(tipo); return AL.calcularCola(S, hoy).map(function (f) { f.nota = nota; return f; }); }
  // Guarda la cola recalculada sin vista previa (habilitar cliente nuevo, lote que cambia de estado): el estado ya cambió en el servidor.
  function autoGuardar() { return recargar().then(function () { return api.recalcularCola(); }); }
  function textoImpacto(imp) {
    var l = imp.movidos.slice(0, 6).map(function (m) { var c = cliente(m.cliente_id); return (c ? c.nombre : "?") + ": " + (m.de_fin ? fecha(m.de_fin) : "sin fecha") + " → " + (m.a_fin ? fecha(m.a_fin) : "por confirmar"); });
    return imp.texto + (l.length ? " " + l.join(" · ") : "") + (imp.movidos.length > 6 ? " · y " + (imp.movidos.length - 6) + " más" : "");
  }
  // Un cambio de cola: vista previa en copia → confirma solo si es grande → aplica, recalcula en cascada, guarda y deja «Deshacer».
  function cambio(tipo, datos, desc) {
    var S2 = JSON.parse(JSON.stringify(S));
    try { AL.aplicarCambio(S2, tipo, datos, hoy); } catch (e) { aviso(AL.msgError(e), "error"); return Promise.resolve(false); }
    var imp = CC.comparar(AL.calcularCola(S, hoy), AL.calcularCola(S2, hoy));
    var pre = imp.grande ? confirmar("Vista previa: " + desc, textoImpacto(imp), "Aplicar") : Promise.resolve(true);
    return pre.then(function (si) {
      if (!si) return false;
      var snap = AL.snapCola(S), y = window.scrollY; cargando(true);
      return api.cambiarCola(tipo, datos, desc + " · " + imp.texto).then(recargar).then(function () { return api.guardarProg(filasConNota(tipo)); }).then(recargar).then(function () {
        ULTIMO = { texto: desc + " · " + imp.texto, snap: snap, hora: horaLima() };
        // un solo aviso: aviso() reemplaza al anterior y los conflictos borraban el «Guardado ✓»
        var mal = AL.calcularCola(S, hoy).filter(function (f) { return f.conflicto; }).map(function (f) { return " Fecha fijada imposible para " + (cliente(f.cliente_id) || {}).nombre + ": " + f.conflicto.motivo + ". Propuesta: " + (f.conflicto.propuesta ? fecha(f.conflicto.propuesta) : "por confirmar") + "."; });
        render(); window.scrollTo(0, y); aviso("Guardado ✓ " + ULTIMO.hora + " · " + imp.texto + mal.join(""), mal.length ? "error" : "ok");
        return true;
      }).catch(function (e) { aviso(AL.msgError(e), "error"); return false; }).then(function (r) { cargando(false); return r; });
    });
  }
  function deshacer() {
    if (!ULTIMO) return;
    var u = ULTIMO; cargando(true);
    api.restaurarCola(u.snap).then(recargar).then(function () { ULTIMO = null; render(); aviso("Cambio deshecho ✓ " + horaLima(), "ok"); })
      .catch(function (e) { aviso(AL.msgError(e), "error"); }).then(function () { cargando(false); });
  }
  function fijarYRecalcular(cid, f) {
    if (f && (!/^\d{4}-\d{2}-\d{2}$/.test(f) || f < hoy)) { aviso("La fecha fijada no puede ser anterior a hoy (" + fecha(hoy) + ").", "error"); return; }
    cambio("fecha", { cid: cid, fecha: f || null }, (f ? "Fecha fijada de " : "Fecha fijada quitada de ") + ((cliente(cid) || {}).nombre || "cliente"));
  }
  function descargarCsv(nombre, texto) {
    if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") { aviso("Este navegador no permite exportar.", "error"); return; }
    var u = URL.createObjectURL(new Blob(["﻿" + texto], { type: "text/csv;charset=utf-8" })), a = document.createElement("a");
    a.href = u; a.download = nombre; document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(u); }, 3000);
    aviso("Exportado: " + nombre, "ok");
  }
  function condSel(id, valor, vacio, al) {
    var s = h("select", { a: { id: id, "aria-label": id } }, (vacio ? [h("option", { a: { value: "" }, texto: "—" })] : []).concat(CC.CONDS.map(function (c) { return h("option", { a: { value: c }, texto: CC.ICONO[c] + " " + CC.NOMBRE[c] }); })));
    s.value = valor || ""; if (al) s.addEventListener("change", function () { al(s.value || null); }); return s;
  }
  function seccionParadas(v, calc) {
    var tz = S.paradas || [];
    v.appendChild(h("h2", { clase: "sec-t", texto: "Paradas y capacidad de planta" }));
    var ini = h("input", { a: { type: "date", id: "par-ini", value: hoy, "aria-label": "Fecha de inicio" } }), hora = h("input", { a: { type: "time", id: "par-hora", value: "08:00", "aria-label": "Hora de inicio" } });
    var ab = h("input", { a: { type: "checkbox", id: "par-abierta" } }), fin = h("input", { a: { type: "date", id: "par-fin", "aria-label": "Fin" } }), est = h("input", { a: { type: "date", id: "par-est", "aria-label": "Fin estimado" } });
    var maq = h("select", { a: { id: "par-maq" } }, CC.MAQUINAS.map(function (m) { return h("option", { a: { value: m }, texto: m }); }));
    var mot = h("input", { a: { type: "text", id: "par-motivo", maxlength: 200, placeholder: "Motivo" } });
    var modo = h("select", { a: { id: "par-modo" } }, [h("option", { a: { value: "0" }, texto: "Parada total (0 %)" }), h("option", { a: { value: "p" }, texto: "Capacidad parcial" })]);
    var cap = h("input", { clase: "compacto", a: { type: "number", id: "par-cap", min: 0, step: 1, value: Math.round(S.capacidad / 2), disabled: true, "aria-label": "TN por día disponibles" } });
    modo.addEventListener("change", function () { cap.disabled = modo.value !== "p"; });
    function sinFin() { fin.disabled = ab.checked; if (ab.checked) fin.value = ""; }
    ab.addEventListener("change", sinFin);
    var reg = h("button", { clase: "btn ok", a: { type: "button", id: "par-guardar" }, texto: "Registrar parada", on: { click: function () {
      if (!ab.checked && !fin.value && !est.value) { aviso("Indica el fin, un fin estimado o marca «Sin fecha de fin aún».", "error"); return; }
      cambio("parada", { inicio: ini.value, hora: hora.value, fin: ab.checked ? null : (fin.value || null), fin_estimado: est.value || null, maquina: maq.value, motivo: mot.value, cap_tn: modo.value === "p" ? Number(cap.value) : 0 }, "Parada de planta desde " + fecha(ini.value));
    } } });
    function campo(et, el, id) { return h("div", {}, [h("label", { a: { for: id }, texto: et }), el]); }
    v.appendChild(h("div", { clase: "tarjeta" }, [
      h("div", { clase: "form-g" }, [campo("Inicio", ini, "par-ini"), campo("Hora", hora, "par-hora"), campo("Fin real", fin, "par-fin"), campo("Fin estimado (opcional)", est, "par-est"), campo("Máquina afectada", maq, "par-maq"), campo("Capacidad durante la parada", modo, "par-modo"), campo("TN por día disponibles", cap, "par-cap")]),
      h("div", { clase: "en-linea" }, [ab, h("label", { a: { for: "par-abierta" }, texto: "Sin fecha de fin aún" })]),
      campo("Motivo (uso interno)", mot, "par-motivo"), h("div", { clase: "derecha" }, [reg]),
      h("p", { clase: "ayuda", texto: "Toda la cola se recalcula sola con la capacidad reducida. Mientras no haya fecha de fin, los procesos afectados quedan «por confirmar» con su última estimación. El cliente solo ve «mantenimiento de planta»." })]));
    var tb = h("tbody");
    tz.slice().reverse().forEach(function (p) {
      var fr = h("input", { a: { type: "date", value: p.fin || "", "aria-label": "Fin real de la parada " + p.id } }), es = h("input", { a: { type: "date", value: p.fin_estimado || "", "aria-label": "Fin estimado de la parada " + p.id } }), mo = h("input", { a: { type: "text", maxlength: 200, placeholder: "Motivo de anulación", "aria-label": "Motivo para anular " + p.id } });
      var acc = p.estado === "anulada" ? [h("span", { clase: "menor", texto: "Anulada: " + (p.motivo_anulacion || "") })] : [
        h("div", { clase: "en-linea" }, [fr, h("button", { clase: "btn", a: { type: "button" }, texto: p.fin ? "Corregir fin real" : "Cerrar con fecha real", on: { click: function () { if (!fr.value) { aviso("Indica la fecha real de fin.", "error"); return; } cambio("parada", { id: p.id, fin: fr.value }, "Parada cerrada el " + fecha(fr.value)); } } })]),
        p.fin ? null : h("div", { clase: "en-linea" }, [es, h("button", { clase: "btn", a: { type: "button" }, texto: "Actualizar estimado", on: { click: function () { cambio("parada", { id: p.id, fin_estimado: es.value || null }, "Parada: nuevo fin estimado"); } } })]),
        h("div", { clase: "en-linea" }, [mo, h("button", { clase: "btn mal", a: { type: "button" }, texto: "Anular", on: { click: function () { cambio("parada", { id: p.id, anular: true, motivo: mo.value }, "Parada anulada"); } } })])];
      tb.appendChild(h("tr", {}, [h("td", { a: { "data-label": "Inicio" }, texto: fecha(p.inicio) + " " + (p.hora || "") }),
        h("td", { a: { "data-label": "Fin" }, texto: p.fin ? fecha(p.fin) : (p.fin_estimado ? "Estimado " + fecha(p.fin_estimado) : "Sin fecha de fin") }),
        h("td", { a: { "data-label": "Estado" } }, [p.estado === "abierta" ? etq("por_vencer", "Abierta") : p.estado === "anulada" ? etq("vencido", "Anulada") : etq("aprobado", "Cerrada")]),
        h("td", { a: { "data-label": "Máquina" }, texto: p.maquina }), h("td", { a: { "data-label": "Motivo" }, texto: p.motivo }),
        h("td", { clase: "num", a: { "data-label": "TN/día" }, texto: num(p.cap_tn) }), h("td", { a: { "data-label": "Acciones" } }, [h("div", { clase: "acciones" }, acc)])]));
    });
    v.appendChild(h("h3", { texto: "Historial de paradas" }));
    if (!tz.length) v.appendChild(vacio("Sin paradas registradas", "La planta opera con su capacidad base."));
    else v.appendChild(h("div", { clase: "tabla-wrap" }, [h("table", { clase: "t", a: { id: "tabla-paradas" } }, [h("thead", {}, [h("tr", {}, ["Inicio", "Fin", "Estado", "Máquina", "Motivo", "TN/día", "Acciones"].map(function (x) { return h("th", { a: { scope: "col" }, texto: x }); }))]), tb])]));
  }
  function seccionSecado(v) {
    var sc = AL.secadoBase(JSON.parse(JSON.stringify(S))), real = sc.real || {}, pron = sc.pronostico || {}, quien = sc.quien || {};
    v.appendChild(h("h2", { clase: "sec-t", texto: "Secado y clima" }));
    v.appendChild(h("p", { clase: "alerta", texto: "Valores iniciales SUPUESTOS, por confirmar con la planta. No son datos medidos. Sin servicio de clima externo: el pronóstico lo carga el equipo a mano." }));
    var filas = CC.CONDS.map(function (c) {
      var dias = h("input", { clase: "compacto", a: { type: "number", id: "sec-dias-" + c, min: 0.5, max: 30, step: 0.5, value: sc.config[c].dias, "aria-label": "Días de secado " + c } });
      var lib = h("input", { clase: "compacto", a: { type: "number", id: "sec-lib-" + c, min: 0, max: 100, step: 1, value: sc.config[c].libera, "aria-label": "Capacidad que se libera " + c } });
      if (!esAdmin()) { dias.disabled = true; lib.disabled = true; }
      return { c: c, dias: dias, lib: lib, tr: h("tr", {}, [h("td", { a: { "data-label": "Condición" }, texto: CC.ICONO[c] + " " + CC.NOMBRE[c] }), h("td", { a: { "data-label": "Días de secado" } }, [dias]), h("td", { a: { "data-label": "% capacidad que se libera" } }, [lib])]) };
    });
    var def = condSel("sec-defecto", sc.defecto, false); if (!esAdmin()) def.disabled = true;
    var gcfg = h("button", { clase: "btn", a: { type: "button", id: "sec-guardar" }, texto: "Guardar valores de secado", on: { click: function () {
      var cfg = {}; filas.forEach(function (f) { cfg[f.c] = { dias: Number(f.dias.value), libera: Number(f.lib.value) }; });
      cambio("secadoConfig", { config: cfg, defecto: def.value }, "Valores de secado actualizados"); } } });
    if (!esAdmin()) gcfg.disabled = true;
    v.appendChild(h("div", { clase: "tarjeta" }, [h("div", { clase: "tabla-wrap" }, [h("table", { clase: "t", a: { id: "tabla-secado" } }, [h("thead", {}, [h("tr", {}, ["Condición", "Días de secado", "% capacidad que se libera (informativo)"].map(function (x) { return h("th", { a: { scope: "col" }, texto: x }); }))]), h("tbody", {}, filas.map(function (f) { return f.tr; }))])]),
      h("div", { clase: "en-linea" }, [h("label", { a: { for: "sec-defecto" }, texto: "Condición por defecto para días sin pronóstico" }), def, gcfg])]));
    // registro de hoy: un toque
    var hoyReal = real[hoy], bs = CC.CONDS.map(function (c) { return h("button", { clase: "btn" + (hoyReal === c ? " ok" : ""), a: { type: "button", id: "sec-hoy-" + c }, texto: CC.ICONO[c] + " " + CC.NOMBRE[c], on: { click: function () { cambio("secadoReal", { fecha: hoy, cond: c }, "Condición de hoy: " + CC.NOMBRE[c]); } } }); });
    v.appendChild(h("div", { clase: "tarjeta" }, [h("b", { texto: "Condición de secado de hoy (" + fecha(hoy) + ")" }), h("div", { clase: "en-linea" }, bs),
      h("p", { clase: "menor", a: { id: "sec-hoy-estado" }, texto: hoyReal ? "Registrado: " + CC.ICONO[hoyReal] + " " + CC.NOMBRE[hoyReal] + (quien[hoy] ? " por " + quien[hoy] : "") : "Aún sin registrar hoy; la cola usa el pronóstico o el valor por defecto." })]));
    // últimos 7 días reales y pronóstico de 7 días
    function tira(titulo, dias, mapa, tipo, idp) {
      return h("div", { clase: "tarjeta" }, [h("b", { texto: titulo }), h("div", { clase: "form-g" }, dias.map(function (d) {
        return h("div", {}, [h("label", { a: { for: idp + d }, texto: fecha(d).slice(0, 5) + (mapa[d] ? " " + CC.ICONO[mapa[d]] : "") }), condSel(idp + d, mapa[d], true, function (val) { cambio(tipo, { fecha: d, cond: val }, (tipo === "secadoReal" ? "Condición real " : "Pronóstico ") + fecha(d) + ": " + (val ? CC.NOMBRE[val] : "sin dato")); })]);
      }))]);
    }
    var pas = [], fut = [], i; for (i = 6; i >= 1; i--) pas.push(PR.suma(hoy, -i)); for (i = 1; i <= 7; i++) fut.push(PR.suma(hoy, i));
    v.appendChild(tira("Condición real de los últimos días (la cola usa lo registrado)", pas, real, "secadoReal", "real-"));
    v.appendChild(tira("Pronóstico manual de los próximos 7 días", fut, pron, "secadoPron", "pron-"));
  }
  function vistaCola() {
    var v = vaciar($("vista")), cc = AL.calcularColaCompleta(S, hoy), prev = cc.filas;
    v.appendChild(h("h1", { texto: "Cola y calendario" }));
    v.appendChild(h("p", { clase: "sub", texto: "Se recalcula sola y se guarda en cada cambio. Las fechas las confirma ACUPEX; formato dd/mm/aaaa." }));
    if (ULTIMO) v.appendChild(h("div", { clase: "tarjeta ultimo", a: { id: "ultimo-cambio" } }, [h("span", { texto: "Guardado ✓ " + ULTIMO.hora + " · " + ULTIMO.texto }), " ", h("button", { clase: "btn", a: { type: "button", id: "btn-deshacer" }, texto: "Deshacer", on: { click: deshacer } })].slice(0, esAdmin() ? 3 : 2)));
    // calendario mensual de procesos (lee el cálculo de la cola; ver js/calendario.js)
    v.appendChild(h("h2", { clase: "sec-t", texto: "Calendario de procesos" }));
    v.appendChild(window.ADMCAL.montar({ h: h, S: S, cc: cc, hoy: hoy, cliente: cliente, progDe: AL.progDe, num: num, CC: CC }));
    var cap = h("input", { clase: "compacto", a: { type: "number", id: "capacidad", min: 1, step: 1, value: S.capacidad, "aria-label": "Capacidad TN por día" } });
    var bc = h("button", { clase: "btn", a: { type: "button" }, texto: "Guardar capacidad", on: { click: function () { var x = Number(cap.value); if (!(x > 0)) { aviso("Capacidad no válida.", "error"); return; } cambio("capacidad", { valor: x }, "Capacidad base " + num(x) + " TN/día"); } } });
    if (!esAdmin()) { cap.disabled = true; bc.disabled = true; }
    v.appendChild(h("div", { clase: "tarjeta" }, [h("label", { a: { for: "capacidad" }, texto: "Capacidad base de planta (TN netas por día)" }), h("div", { clase: "en-linea" }, [cap, bc]),
      h("p", { clase: "ayuda", texto: "Capacidad del día = base menos paradas. Cada cliente ocupa días enteros de planta tras su secado. Una fecha con candado manda; los demás se acomodan alrededor." })]));
    var tb = h("tbody");
    prev.forEach(function (f, i) {
      var c = cliente(f.cliente_id), g = AL.progDe(S, f.cliente_id);
      var man = h("input", { a: { type: "date", value: g && g.manual_inicio || "", "aria-label": "Fecha fijada " + c.nombre } });
      function mover(dd) { var ids = prev.map(function (x) { return x.cliente_id; }), t = ids[i]; ids[i] = ids[i + dd]; ids[i + dd] = t; cambio("orden", { ids: ids }, "Orden: " + c.nombre + (dd < 0 ? " sube" : " baja")); }
      var est = [f.manual ? etq("subido", "🔒 Fecha fijada") : etq("pendiente", "Calculada")]; if (f.por_confirmar) est.push(" ", etq("por_vencer", "Por confirmar")); if (f.conflicto) est.push(" ", etq("observado", "Conflicto")); if (!(f.tn_cola > 0)) est = [etq("aprobado", "Sin mineral pendiente")];
      var finTxt = f.fin ? fecha(f.fin) : !(f.tn_cola > 0) ? "—" : (f.ultima_estimacion ? "por confirmar (últ. est. " + fecha(f.ultima_estimacion) + ")" : "por confirmar");
      tb.appendChild(h("tr", {}, [h("td", { a: { "data-label": "#" }, texto: String(i + 1) }), h("td", { a: { "data-label": "Cliente" } }, [h("a", { a: { href: "#/cliente/" + encodeURIComponent(c.id) }, texto: c.nombre }), f.conflicto ? h("div", { clase: "menor", texto: "Fecha fijada " + fecha(f.conflicto.fijada) + " imposible: " + f.conflicto.motivo + ". Propuesta: " + (f.conflicto.propuesta ? fecha(f.conflicto.propuesta) : "por confirmar") + "." }) : null]),
        h("td", { clase: "num", a: { "data-label": "TN en cola" }, texto: num(f.tn_cola, 1) }), h("td", { clase: "num", a: { "data-label": "Días" }, texto: f.menos_de_un_dia ? "< 1" : String(f.dias) }),
        h("td", { a: { "data-label": "Secado" }, texto: f.secado_ini ? fecha(f.secado_ini).slice(0, 5) + "–" + fecha(f.secado_fin).slice(0, 5) : "—" }),
        h("td", { a: { "data-label": "Inicio" }, texto: f.inicio ? fecha(f.inicio) : (f.tn_cola > 0 ? "por confirmar" : "—") }), h("td", { a: { "data-label": "Fin" }, texto: finTxt }),
        h("td", { a: { "data-label": "Estado" } }, est),
        h("td", { a: { "data-label": "Orden" } }, [h("div", { clase: "en-linea" }, [h("button", { clase: "btn", a: { type: "button", "aria-label": "Subir " + c.nombre, disabled: i === 0 }, texto: "▲", on: { click: function () { mover(-1); } } }), h("button", { clase: "btn", a: { type: "button", "aria-label": "Bajar " + c.nombre, disabled: i === prev.length - 1 }, texto: "▼", on: { click: function () { mover(1); } } })])]),
        h("td", { a: { "data-label": "Fecha fijada" } }, [h("div", { clase: "en-linea" }, [man, h("button", { clase: "btn", a: { type: "button" }, texto: "Fijar", on: { click: function () { fijarYRecalcular(c.id, man.value || null); } } })])])]));
    });
    var tabla = h("table", { clase: "t", a: { id: "tabla-cola" } }, [h("thead", {}, [h("tr", {}, ["#", "Cliente", "TN en cola", "Días", "Secado", "Inicio", "Fin", "Estado", "Orden", "Fecha fijada 🔒"].map(function (x) { return h("th", { a: { scope: "col" }, texto: x }); }))]), tb]);
    v.appendChild(h("h2", { clase: "sec-t", texto: "Cola" }));
    if (!prev.length) v.appendChild(vacio("No hay clientes en cola", "Entran a la cola los clientes habilitados con mineral pesado o muestreado."));
    else v.appendChild(h("div", { clase: "tabla-wrap" }, [tabla]));
    var bCsv = h("button", { clase: "btn", a: { type: "button", id: "btn-csv" }, texto: "Exportar CSV", on: { click: function () {
      descargarCsv("cola_" + hoy + ".csv", AL.csv([["Orden", "Cliente", "RUC", "TN en cola", "Días", "Inicio secado", "Fin secado", "Inicio", "Fin", "Fecha fijada", "Por confirmar"]].concat(prev.map(function (f, i) {
        var c = cliente(f.cliente_id); return [i + 1, c.nombre, c.ruc, f.tn_cola, f.menos_de_un_dia ? "<1" : f.dias, f.secado_ini ? fecha(f.secado_ini) : "", f.secado_fin ? fecha(f.secado_fin) : "", f.inicio ? fecha(f.inicio) : "", f.fin ? fecha(f.fin) : "", f.manual ? "sí" : "no", f.por_confirmar ? "sí" : "no"]; }))));
    } } });
    if (!prev.length) bCsv.disabled = true;
    v.appendChild(h("div", { clase: "derecha en-linea" }, [bCsv]));

    seccionParadas(v, cc);
    seccionSecado(v);

    // Gantt por días (14 días desde hoy): secado, proceso y uso de la capacidad del día
    v.appendChild(h("h2", { clase: "sec-t", texto: "Línea de tiempo (14 días)" }));
    var N = 14, dias = [], i;
    for (i = 0; i < N; i++) dias.push(PR.suma(hoy, i));
    var gantt = h("div", { clase: "gantt", a: { id: "gantt" } });
    var cab = h("div", { clase: "g-fila cab" }, [h("div", { texto: "" })].concat(dias.map(function (x) { return h("div", { texto: x.slice(8) + "/" + x.slice(5, 7) }); })));
    cab.style.setProperty("--dias", N); gantt.appendChild(cab);
    var uso = dias.map(function () { return 0; });
    prev.forEach(function (f, k) {
      if (!f.inicio && !f.secado_ini) return;
      var c = cliente(f.cliente_id), fila = h("div", { clase: "g-fila" }, [h("div", { clase: "g-nom", a: { title: c.nombre }, texto: c.nombre })]), resto = f.tn_cola, usados = f.dias_proceso || [];
      fila.style.setProperty("--dias", N);
      dias.forEach(function (x, j) {
        var on = usados.indexOf(x) >= 0, sec = f.secado_ini && x >= f.secado_ini && x <= f.secado_fin;
        if (on) { var t = Math.min(cc.dia(x).cap, resto); resto -= t; uso[j] += t; }
        fila.appendChild(h("div", { clase: "g-c" + (on ? " on c" + (k % 6) : sec ? " sec" : "") + (x === hoy ? " hoy" : ""), a: { title: on ? c.nombre + " · proceso " + x : sec ? c.nombre + " · secado " + x : "" } }));
      });
      gantt.appendChild(fila);
    });
    var filaUso = h("div", { clase: "g-fila g-uso" }, [h("div", { clase: "g-nom", texto: "Uso de planta" })].concat(uso.map(function (u, j) {
      var cap = cc.dia(dias[j]).cap, p = cap > 0 ? Math.round(100 * u / cap) : 0; return h("div", { clase: "g-c " + (!u ? "" : p > 100 ? "u3" : p >= 70 ? "u2" : "u1"), texto: u ? String(p) : "" });
    })));
    filaUso.style.setProperty("--dias", N); gantt.appendChild(filaUso);
    v.appendChild(h("p", { clase: "pista-scroll", texto: "Desliza hacia los lados para ver todos los días →" }));
    v.appendChild(gantt);
    v.appendChild(h("p", { clase: "ayuda", texto: "Franja suave = secado. Franja de color = proceso. Porcentaje = uso de la capacidad de ese día (base " + num(S.capacidad) + " TN menos paradas)." }));

  }

  // ================= LOTES =================
  function vistaLotes() {
    var v = vaciar($("vista"));
    v.appendChild(h("h1", { texto: "Registro de lotes" }));
    v.appendChild(h("p", { clase: "sub", texto: "Ticket, TN, humedad, ley y montos. Toca una fila para editarla." }));
    function inp(id, et, a) { var i = h("input", { a: Object.assign({ id: id }, a || {}) }); return [h("div", {}, [h("label", { a: { for: id }, texto: et }), i]), i]; }
    var sel = h("select", { a: { id: "l-cli" } }, [h("option", { a: { value: "" }, texto: "Elegir…" })].concat(S.clientes.map(function (c) { return h("option", { a: { value: c.id }, texto: c.nombre + " (" + c.ruc + ")" }); })));
    var campos = { fecha: inp("l-fecha", "Fecha", { type: "date" }), ticket: inp("l-ticket", "Ticket", { maxlength: 30 }), th: inp("l-th", "TN húmedas", { type: "number", step: "0.001", min: 0 }), hum: inp("l-hum", "Humedad %", { type: "number", step: "0.01", min: 0, max: 99.99 }),
      tn: inp("l-tn", "TN netas", { type: "number", step: "0.001", min: 0 }), ley: inp("l-ley", "Ley Cu %", { type: "number", step: "0.001", min: 0 }), liq: inp("l-liq", "Monto liquidado", { type: "number", step: "0.01", min: 0 }), pag: inp("l-pag", "Monto pagado", { type: "number", step: "0.01", min: 0 }) };
    var est = h("select", { a: { id: "l-est" } }, ESTADOS.map(function (e) { return h("option", { a: { value: e }, texto: e }); }));
    var mon = h("select", { a: { id: "l-mon" } }, ["PEN", "USD"].map(function (e) { return h("option", { a: { value: e }, texto: e }); }));
    function nv(i) { return i.value === "" ? null : Number(i.value); }
    var guardar = h("button", { clase: "primario", a: { type: "button", id: "l-guardar" }, texto: "Guardar lote", on: { click: function () {
      var tk = campos.ticket[1].value.trim();
      if (!sel.value || !campos.fecha[1].value || !/^[A-Za-z0-9-]{1,30}$/.test(tk)) { aviso("Elige cliente, fecha y un ticket (letras, números y guion).", "error"); return; }
      var p = { cid: sel.value, fecha: campos.fecha[1].value, ticket: tk, tn_h: nv(campos.th[1]), hum: nv(campos.hum[1]), tn_n: nv(campos.tn[1]), ley: nv(campos.ley[1]), estado: est.value, liq: nv(campos.liq[1]), pag: nv(campos.pag[1]), moneda: mon.value };
      var malo = [p.tn_h, p.hum, p.tn_n, p.ley, p.liq, p.pag].some(function (x) { return x != null && (isNaN(x) || x < 0); });
      if (malo || (p.hum != null && p.hum >= 100)) { aviso("Revisa los números (no negativos; humedad menor a 100).", "error"); return; }
      run(api.lote(p).then(autoGuardar), "Lote guardado.");
    } } });
    v.appendChild(h("div", { clase: "tarjeta" }, [h("div", { clase: "form-g" }, [h("div", {}, [h("label", { a: { for: "l-cli" }, texto: "Cliente" }), sel])].concat(Object.keys(campos).map(function (k) { return campos[k][0]; }),
      [h("div", {}, [h("label", { a: { for: "l-est" }, texto: "Estado" }), est]), h("div", {}, [h("label", { a: { for: "l-mon" }, texto: "Moneda" }), mon])])), guardar,
      h("p", { clase: "ayuda", texto: "Mismo cliente y ticket = se actualiza el lote. Cada cambio queda en la auditoría." })]));
    var tb = h("tbody"), filasL = [], ordL = { k: "fecha", d: -1 };
    S.lotes.slice().forEach(function (l) {
      var c = cliente(l.cliente_id); if (!c) return;
      var tr = h("tr", { clase: "clic" }, [h("td", { a: { "data-label": "Fecha" }, texto: fecha(l.fecha) }), h("td", { a: { "data-label": "Cliente" }, texto: c.nombre }), h("td", { clase: "mono", a: { "data-label": "Ticket" }, texto: l.ticket }),
        h("td", { clase: "num", a: { "data-label": "TN húm." }, texto: num(l.tn_humedas, 2) }), h("td", { clase: "num", a: { "data-label": "Hum. %" }, texto: num(l.humedad_pct, 2) }), h("td", { clase: "num", a: { "data-label": "TN netas" }, texto: num(l.tn_netas, 2) }),
        h("td", { clase: "num", a: { "data-label": "Ley Cu %" }, texto: num(l.ley_cu_pct, 3) }), h("td", { a: { "data-label": "Estado" } }, [etq("subido", l.estado)]),
        h("td", { clase: "num", a: { "data-label": "Liquidado" }, texto: l.monto_liquidado == null ? "—" : l.moneda + " " + num(l.monto_liquidado, 2) }), h("td", { clase: "num", a: { "data-label": "Pagado" }, texto: l.monto_pagado == null ? "—" : l.moneda + " " + num(l.monto_pagado, 2) })]);
      tr.addEventListener("click", function () {
        sel.value = l.cliente_id; campos.fecha[1].value = l.fecha; campos.ticket[1].value = l.ticket; campos.th[1].value = l.tn_humedas == null ? "" : l.tn_humedas; campos.hum[1].value = l.humedad_pct == null ? "" : l.humedad_pct;
        campos.tn[1].value = l.tn_netas == null ? "" : l.tn_netas; campos.ley[1].value = l.ley_cu_pct == null ? "" : l.ley_cu_pct; campos.liq[1].value = l.monto_liquidado == null ? "" : l.monto_liquidado; campos.pag[1].value = l.monto_pagado == null ? "" : l.monto_pagado;
        est.value = l.estado; mon.value = l.moneda; sel.scrollIntoView();
      });
      filasL.push({ tr: tr, k: { fecha: l.fecha, cliente: c.nombre.toLowerCase(), ticket: l.ticket, tn: Number(l.tn_netas || 0), ley: Number(l.ley_cu_pct || 0), estado: l.estado } });
    });
    var tablaL = h("table", { clase: "t", a: { id: "tabla-lotes" } }), colsL = [{ t: "Fecha", k: "fecha" }, { t: "Cliente", k: "cliente" }, { t: "Ticket", k: "ticket" }, { t: "TN húm." }, { t: "Hum. %" }, { t: "TN netas", k: "tn" }, { t: "Ley Cu %", k: "ley" }, { t: "Estado", k: "estado" }, { t: "Liquidado" }, { t: "Pagado" }];
    function pintarL() { var b = h("tbody"); ordenar(filasL, ordL).forEach(function (x) { b.appendChild(x.tr); }); vaciar(tablaL); tablaL.appendChild(thOrd(colsL, ordL, pintarL)); tablaL.appendChild(b); }
    if (!filasL.length) v.appendChild(vacio("Sin lotes registrados", "Usa el formulario de arriba para registrar el primero."));
    else { pintarL(); v.appendChild(h("div", { clase: "tabla-wrap sec-t" }, [tablaL])); }
  }

  // ================= PAGOS =================
  function fmtMonto(m, mon) { return (mon === "USD" ? "US$ " : "S/ ") + num(m, 2); }
  function vistaPagos() {
    var v = vaciar($("vista")), ord = { k: "fecha", d: -1 }, ESTP = { en_evaluacion: "En evaluación", confirmado: "Confirmado", observado: "Observado" };
    v.appendChild(h("h1", { texto: "Pagos de clientes" }));
    v.appendChild(h("p", { clase: "sub", texto: "Comprobantes de pago a la planta subidos por los clientes. El pago confirmado queda bloqueado." }));
    if (PAGOS_ERR) v.appendChild(h("p", { clase: "error", texto: "No se pudo cargar la lista de pagos (el servidor aún no tiene esta función)." }));
    var vig = PAGOS.filter(function (p) { return p.vigente; });
    function suma(est, mon) { return vig.filter(function (p) { return p.estado === est && p.moneda === mon; }).reduce(function (s, p) { return s + Number(p.monto); }, 0); }
    function k(r, c, sub) { return h("div", { clase: "kpi" }, [h("div", { clase: "rotulo", texto: r }), h("div", { clase: "cifra", texto: c }), sub ? h("div", { clase: "menor", texto: sub }) : null]); }
    v.appendChild(h("div", { clase: "kpis", a: { id: "kpis-pagos" } }, [k("En evaluación", String(vig.filter(function (p) { return p.estado === "en_evaluacion"; }).length), "por revisar"),
      k("Confirmados", String(vig.filter(function (p) { return p.estado === "confirmado"; }).length), fmtMonto(suma("confirmado", "PEN"), "PEN") + " · " + fmtMonto(suma("confirmado", "USD"), "USD")),
      k("Observados", String(vig.filter(function (p) { return p.estado === "observado"; }).length), "esperan nuevo comprobante")]));
    var q = h("input", { a: { id: "p-buscar", type: "search", placeholder: "Cliente, RUC u operación", "aria-label": "Buscar pagos" } });
    var fe = h("select", { a: { id: "p-estado" } }, [["todos", "Todos"], ["en_evaluacion", "En evaluación"], ["confirmado", "Confirmados"], ["observado", "Observados"]].map(function (o) { return h("option", { a: { value: o[0] }, texto: o[1] }); }));
    var hist = h("input", { a: { type: "checkbox", id: "p-hist" } });
    v.appendChild(h("div", { clase: "tarjeta barra-herr" }, [h("div", {}, [h("label", { a: { for: "p-buscar" }, texto: "Buscar" }), q]), h("div", {}, [h("label", { a: { for: "p-estado" }, texto: "Estado" }), fe]), h("label", { clase: "check chico" }, [hist, " Ver comprobantes anteriores"])]));
    var tabla = h("table", { clase: "t", a: { id: "tabla-pagos" } }), cont = h("div", { clase: "tabla-wrap" }, [tabla]), vacioBox = h("div");
    v.appendChild(cont); v.appendChild(vacioBox);
    var cols = [{ t: "Fecha", k: "fecha" }, { t: "Cliente", k: "cliente" }, { t: "Tipo", k: "tipo" }, { t: "Monto", k: "monto" }, { t: "Banco", k: "banco" }, { t: "N.º operación", k: "op" }, { t: "Estado", k: "estado" }, { t: "Acciones" }];
    function pintar() {
      var term = q.value.trim().toLowerCase(), fil = fe.value, tb = h("tbody"), filas = [];
      PAGOS.forEach(function (p) {
        if (!hist.checked && !p.vigente) return;
        if (fil !== "todos" && p.estado !== fil) return;
        if (term && (p.cliente + " " + p.ruc + " " + p.operacion).toLowerCase().indexOf(term) < 0) return;
        var motivo = h("input", { clase: "compacto", a: { type: "text", maxlength: 500, placeholder: "Motivo", "aria-label": "Motivo para observar" } }), ac = h("div", { clase: "en-linea" });
        ac.appendChild(h("button", { clase: "btn", a: { type: "button" }, texto: "Descargar voucher", on: { click: function () { descargar(p, true); } } }));
        if (p.vigente && p.estado !== "confirmado") {
          ac.appendChild(h("button", { clase: "btn ok", a: { type: "button" }, texto: "Confirmar", on: { click: function () {
            confirmar("Confirmar pago", "Se confirma " + fmtMonto(p.monto, p.moneda) + " de " + p.cliente.replace(/\.$/, "") + ". Queda bloqueado: el cliente ya no podrá reemplazar el comprobante.", "Confirmar").then(function (si) { if (si) run(api.pagoRevisar(p.id, "confirmado", null), "Pago confirmado."); }); } } }));
          ac.appendChild(motivo);
          ac.appendChild(h("button", { clase: "btn mal", a: { type: "button" }, texto: "Observar", on: { click: function () {
            if (motivo.value.trim().length < 3) { aviso("Escribe el motivo (mínimo 3 letras).", "error"); motivo.focus(); return; } run(api.pagoRevisar(p.id, "observado", motivo.value.trim()), "Pago observado."); } } }));
        }
        var tr = h("tr", {}, [h("td", { a: { "data-label": "Fecha" }, texto: fecha(p.fecha_deposito) }),
          h("td", { a: { "data-label": "Cliente" } }, [h("a", { a: { href: "#/cliente/" + encodeURIComponent(p.cliente_id) }, texto: p.cliente }), h("div", { clase: "menor mono", texto: p.ruc + (p.vigente ? "" : " · v" + p.version + " anterior") })]),
          h("td", { a: { "data-label": "Tipo" }, texto: p.tipo }), h("td", { clase: "num", a: { "data-label": "Monto" }, texto: fmtMonto(p.monto, p.moneda) }), h("td", { a: { "data-label": "Banco" }, texto: p.banco }),
          h("td", { clase: "mono", a: { "data-label": "N.º operación" }, texto: p.operacion }),
          h("td", { a: { "data-label": "Estado" } }, [etq(p.estado === "confirmado" ? "ok" : p.estado === "observado" ? "observado" : "subido", ESTP[p.estado] || p.estado), p.motivo ? h("div", { clase: "menor", texto: p.motivo }) : null, p.observacion ? h("div", { clase: "menor", texto: "Cliente: " + p.observacion }) : null]),
          h("td", { a: { "data-label": "Acciones" } }, [ac])]);
        filas.push({ tr: tr, k: { fecha: p.fecha_deposito, cliente: p.cliente.toLowerCase(), tipo: p.tipo, monto: Number(p.monto), banco: p.banco.toLowerCase(), op: p.operacion, estado: p.estado } });
      });
      ordenar(filas, ord).forEach(function (x) { tb.appendChild(x.tr); });
      vaciar(tabla); tabla.appendChild(thOrd(cols, ord, pintar)); tabla.appendChild(tb);
      vaciar(vacioBox); cont.hidden = !filas.length;
      if (!filas.length) vacioBox.appendChild(vacio(PAGOS.length ? "Sin resultados" : "Aún no hay pagos", PAGOS.length ? "Cambia el filtro o la búsqueda." : "Cuando un cliente suba un comprobante aparecerá aquí."));
    }
    q.addEventListener("input", pintar); fe.addEventListener("change", pintar); hist.addEventListener("change", pintar); pintar();
    // total confirmado por cliente
    v.appendChild(h("h2", { clase: "sec-t", texto: "Total confirmado por cliente" }));
    var por = {};
    vig.forEach(function (p) { var o = por[p.cliente_id] = por[p.cliente_id] || { n: p.cliente, ruc: p.ruc, PEN: 0, USD: 0, ev: 0 }; if (p.estado === "confirmado") o[p.moneda] += Number(p.monto); if (p.estado === "en_evaluacion") o.ev++; });
    var ids = Object.keys(por).sort(function (a, b) { return por[a].n < por[b].n ? -1 : 1; });
    if (!ids.length) v.appendChild(vacio("Sin totales", "Aún no hay pagos confirmados."));
    else {
      var tb2 = h("tbody"); ids.forEach(function (id) { var o = por[id]; tb2.appendChild(h("tr", {}, [h("td", { a: { "data-label": "Cliente" } }, [h("a", { a: { href: "#/cliente/" + encodeURIComponent(id) }, texto: o.n }), h("div", { clase: "menor mono", texto: o.ruc })]),
        h("td", { clase: "num", a: { "data-label": "Confirmado S/" }, texto: fmtMonto(o.PEN, "PEN") }), h("td", { clase: "num", a: { "data-label": "Confirmado US$" }, texto: fmtMonto(o.USD, "USD") }), h("td", { clase: "num", a: { "data-label": "En evaluación" }, texto: String(o.ev) })])); });
      v.appendChild(h("div", { clase: "tabla-wrap" }, [h("table", { clase: "t", a: { id: "tabla-totales" } }, [h("thead", {}, [h("tr", {}, ["Cliente", "Confirmado S/", "Confirmado US$", "En evaluación"].map(function (x) { return h("th", { a: { scope: "col" }, texto: x }); }))]), tb2])]));
    }
  }

  // ================= ALTA =================
  function vistaAlta() {
    var v = vaciar($("vista"));
    v.appendChild(h("h1", { texto: "Alta de cliente" }));
    v.appendChild(h("p", { clase: "sub", texto: "El cliente entra con RUC y cambia su clave en el primer ingreso." }));
    if (!esAdmin()) { v.appendChild(h("p", { clase: "vacio", texto: "Solo el administrador da de alta clientes." })); return; }
    var ruc = h("input", { a: { id: "a-ruc", inputmode: "numeric", maxlength: 11, autocomplete: "off" } }), nom = h("input", { a: { id: "a-nombre", maxlength: 150, autocomplete: "off" } }), mail = h("input", { a: { id: "a-mail", type: "email", autocomplete: "off" } });
    var per = h("select", { a: { id: "a-persona" } }, [h("option", { a: { value: "juridica" }, texto: "Persona jurídica" }), h("option", { a: { value: "natural" }, texto: "Persona natural" })]);
    var ver = h("input", { a: { type: "checkbox", id: "a-verificado" } }), err = h("p", { clase: "error", a: { role: "alert" } });
    err.hidden = true;
    var form = h("form", { a: { novalidate: true } }, [h("label", { a: { for: "a-ruc" }, texto: "RUC" }), ruc, h("label", { a: { for: "a-nombre" }, texto: "Razón social o nombre" }), nom, h("label", { a: { for: "a-persona" }, texto: "Tipo de persona" }), per,
      h("label", { a: { for: "a-mail" }, texto: "Correo del cliente" }), mail, h("label", { clase: "check" }, [ver, " Verifiqué que este correo es del cliente (el código del primer ingreso llega ahí)"]), err,
      h("p", { clase: "ayuda", texto: "El cliente entra con RUC y la clave inicial que define el servidor (no se muestra aquí). En su primer ingreso debe cambiarla." }), h("button", { clase: "primario", a: { type: "submit" }, texto: "Dar de alta" })]);
    form.addEventListener("submit", function (ev) {
      ev.preventDefault(); err.hidden = true;
      var r = ruc.value.replace(/\D/g, ""), msg = null;
      if (!AL.rucValido(r)) msg = "RUC no válido (11 dígitos y dígito de control)."; else if (nom.value.trim().length < 3) msg = "Falta el nombre.";
      else if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail.value.trim())) msg = "Correo no válido."; else if (per.value === "juridica" && r.slice(0, 2) !== "20") msg = "Persona jurídica: el RUC empieza con 20.";
      else if (per.value === "natural" && r.slice(0, 2) === "20") msg = "Persona natural: el RUC no empieza con 20."; else if (!ver.checked) msg = "Confirma que verificaste el correo.";
      if (msg) { err.textContent = msg; err.hidden = false; return; }
      run(api.alta({ ruc: r, nombre: nom.value.trim(), persona: per.value, email: mail.value.trim().toLowerCase() }), "Cliente creado.").then(function (ok) { if (ok) { location.hash = "#/clientes"; } });
    });
    v.appendChild(h("div", { clase: "tarjeta angosta" }, [form]));
  }

  // ================= EQUIPO =================
  function vistaEquipo() {
    var v = vaciar($("vista"));
    v.appendChild(h("h1", { texto: "Equipo ACUPEX" }));
    v.appendChild(h("p", { clase: "sub", texto: "Usuario = iniciales de todos los nombres y apellidos." }));
    if (!esAdmin()) { v.appendChild(h("p", { clase: "vacio", texto: "Solo el administrador gestiona el equipo." })); return; }
    var cont = h("div", {}, [h("p", { texto: "Cargando…" })]); v.appendChild(cont);
    api.equipoLista().then(function (lista) {
      vaciar(cont);
      var tb = h("tbody");
      lista.forEach(function (e) { tb.appendChild(h("tr", {}, [h("td", { clase: "mono", a: { "data-label": "Usuario" }, texto: e.usuario }), h("td", { a: { "data-label": "Nombre" }, texto: e.nombre || "—" }), h("td", { a: { "data-label": "Rol" }, texto: e.rol })])); });
      cont.appendChild(h("table", { clase: "t", a: { id: "tabla-equipo" } }, [h("thead", {}, [h("tr", {}, ["Usuario", "Nombre", "Rol"].map(function (x) { return h("th", { texto: x }); }))]), tb]));
      var nom = h("input", { a: { id: "e-nombre", maxlength: 100, autocomplete: "off" } }), rl = h("select", { a: { id: "e-rol" } }, [h("option", { a: { value: "operador" }, texto: "Operador" }), h("option", { a: { value: "admin" }, texto: "Administrador" })]);
      var prev = h("p", { clase: "ayuda", a: { id: "e-prev" }, texto: "Usuario: —" }), err = h("p", { clase: "error", a: { role: "alert" } }); err.hidden = true;
      function actual() { return AL.usuarioUnico(nom.value, lista.map(function (e) { return e.usuario; })); }
      nom.addEventListener("input", function () { var u = actual(); prev.textContent = "Usuario: " + (u || "—"); });
      var form = h("form", { a: { novalidate: true } }, [h("label", { a: { for: "e-nombre" }, texto: "Nombre completo" }), nom, h("label", { a: { for: "e-rol" }, texto: "Rol" }), rl, prev, err,
        h("p", { clase: "ayuda", texto: "Escribe TODOS los nombres y apellidos. El usuario son sus iniciales (si ya existe, se añade un número)." + (window.ADM_MFA ? " El segundo factor lo enrola el administrador en persona." : "") }), h("button", { clase: "primario", a: { type: "submit" }, texto: "Crear usuario del equipo" })]);
      form.addEventListener("submit", function (ev) {
        ev.preventDefault(); err.hidden = true;
        if (!actual()) { err.textContent = "Escribe el nombre completo: todos los nombres y todos los apellidos."; err.hidden = false; return; }
        var y = window.scrollY; cargando(true);
        api.altaEquipo({ nombre: nom.value.trim(), rol: rl.value }).then(function (r) {
          aviso("Usuario creado: " + r.usuario + ".", "ok");
          // La clave temporal se muestra UNA vez, solo en pantalla; no se guarda ni se repite.
          var caja = h("div", { clase: "tarjeta angosta sec-t", a: { id: "clave-temporal" } }, [h("h2", { texto: "Entrega en persona" }), h("div", { clase: "fila" }, [h("span", { texto: "Usuario" }), h("b", { clase: "mono", texto: r.usuario })]),
            h("div", { clase: "fila" }, [h("span", { texto: "Clave temporal" }), h("b", { clase: "mono", texto: r.clave_temporal || "—" })]),
            h("p", { clase: "ayuda", texto: "Se muestra una sola vez. No la envíes por chat ni correo." + (window.ADM_MFA ? " Después enrola su segundo factor con él presente." : "") }),
            h("button", { clase: "primario", a: { type: "button", id: "clave-listo" }, texto: "Ya se la entregué", on: { click: function () { r.clave_temporal = null; vistaEquipo(); } } })]);
          vaciar(cont).appendChild(caja);
        })
          .catch(function (e) { err.textContent = AL.msgError(e); err.hidden = false; }).then(function () { cargando(false); });
      });
      cont.appendChild(h("div", { clase: "tarjeta angosta sec-t" }, [h("h2", { texto: "Nuevo integrante" }), form]));
    }).catch(function (e) { vaciar(cont).appendChild(h("p", { clase: "error", texto: AL.msgError(e) })); });
  }

  // ================= AUDITORÍA =================
  function vistaAuditoria() {
    var v = vaciar($("vista"));
    v.appendChild(h("h1", { texto: "Auditoría" }));
    v.appendChild(h("p", { clase: "sub", texto: "Últimas 300 acciones internas." }));
    if (!esAdmin()) { v.appendChild(h("p", { clase: "vacio", texto: "Solo el administrador ve la auditoría." })); return; }
    var cont = h("div", {}, [h("p", { texto: "Cargando…" })]); v.appendChild(cont);
    api.auditoria().then(function (l) {
      var tb = h("tbody");
      l.forEach(function (a) { tb.appendChild(h("tr", {}, [h("td", { a: { "data-label": "Fecha y hora" }, texto: fechaHora(a.ts) }), h("td", { a: { "data-label": "Usuario" }, texto: a.usuario }), h("td", { a: { "data-label": "Acción" }, texto: a.accion }), h("td", { clase: "mono", a: { "data-label": "Detalle" }, texto: JSON.stringify(a.detalle || {}).slice(0, 300) })])); });
      vaciar(cont).appendChild(h("table", { clase: "t", a: { id: "tabla-aud" } }, [h("thead", {}, [h("tr", {}, ["Fecha y hora", "Usuario", "Acción", "Detalle"].map(function (x) { return h("th", { texto: x }); }))]), tb]));
    }).catch(function (e) { vaciar(cont).appendChild(h("p", { clase: "error", texto: AL.msgError(e) })); });
  }

  // ================= RUTAS =================
  function ruta() { var p = (location.hash || "#/clientes").replace(/^#\//, "").split("/"); return { v: p[0] || "clientes", id: p[1] ? decodeURIComponent(p[1]) : null }; }
  function render() {
    if (!S) return;
    var r = ruta(), items = [["clientes", "Clientes"], ["cola", "Cola y calendario"], ["lotes", "Lotes"], ["pagos", "Pagos"]];
    if (esAdmin()) items.push(["alta", "Alta de cliente"], ["equipo", "Equipo"], ["auditoria", "Auditoría"]);
    var nav = vaciar($("nav")), actual = r.v === "cliente" ? "clientes" : r.v;
    items.forEach(function (i) { nav.appendChild(h("a", { a: { href: "#/" + i[0], "aria-current": i[0] === actual ? "page" : false }, texto: i[1] + (i[0] === "pagos" && pagosPend() ? " (" + pagosPend() + ")" : "") })); });
    $("usuario-nombre").textContent = quien; $("usuario-rol").textContent = esAdmin() ? "administrador" : "operador";
    if (r.v === "cliente") vistaCliente(r.id); else if (r.v === "cola") vistaCola(); else if (r.v === "lotes") vistaLotes(); else if (r.v === "pagos") vistaPagos(); else if (r.v === "alta") vistaAlta(); else if (r.v === "equipo") vistaEquipo(); else if (r.v === "auditoria") vistaAuditoria(); else vistaClientes();
  }

  // ================= ENTRADA =================
  function inactividad() {
    clearTimeout(idleT); idleT = setTimeout(function () { if (!$("pantalla-panel").hidden) salir("Sesión cerrada por inactividad (30 min)."); }, 30 * 60000);
  }
  function entrar() {
    cargando(true);
    return api.revisarVenc().catch(function () {}).then(recargar).then(function () { pantalla("pantalla-panel"); render(); inactividad(); })
      .catch(function (e) { pantalla("pantalla-login"); $("error-login").textContent = AL.msgError(e); $("error-login").hidden = false; }).then(function () { cargando(false); });
  }
  function salir(texto) {
    S = null; ULTIMO = null; PAGOS = []; clearTimeout(idleT); vaciar($("vista")); vaciar($("nav")); vaciar($("msg")); $("msg").hidden = true; $("usuario-nombre").textContent = "";
    api.salir().catch(function () {}).then(function () { pantalla("pantalla-login"); $("clave").value = ""; if (texto) { $("error-login").textContent = texto; $("error-login").hidden = false; } });
  }
  function eventos() {
    $("form-login").addEventListener("submit", function (ev) {
      ev.preventDefault(); $("error-login").hidden = true; cargando(true);
      api.login($("usuario-in").value, $("clave").value).then(function (r) {
        $("clave").value = ""; quien = $("usuario-in").value.trim().toUpperCase() || "Equipo";
        if (r.paso === "ok") return entrar();   // MFA desactivado (ADMIN_CONFIG.REQUIERE_MFA = false)
        $("enrolar").hidden = r.paso !== "enrolar";
        if (r.paso === "enrolar") { $("qr").setAttribute("src", String(r.qr).indexOf("data:image/") === 0 ? r.qr : "data:image/svg+xml;utf8," + encodeURIComponent(r.qr)); $("secreto").textContent = r.secreto; }
        $("codigo").value = ""; $("error-mfa").hidden = true; pantalla("pantalla-mfa"); $("codigo").focus();
      }).catch(function (e) { $("error-login").textContent = AL.msgError(e); $("error-login").hidden = false; }).then(function () { cargando(false); });
    });
    $("form-mfa").addEventListener("submit", function (ev) {
      ev.preventDefault(); $("error-mfa").hidden = true; cargando(true);
      api.verificarMfa($("codigo").value).then(function () { $("codigo").value = ""; return entrar(); })
        .catch(function (e) { $("error-mfa").textContent = AL.msgError(e); $("error-mfa").hidden = false; }).then(function () { cargando(false); });
    });
    $("mfa-volver").addEventListener("click", function () { api.salir().catch(function () {}).then(function () { pantalla("pantalla-login"); }); });
    $("btn-salir").addEventListener("click", function () { salir(); });
    window.addEventListener("hashchange", render);
    var gAt = 0;
    document.addEventListener("keydown", function (e) {
      if (!S || $("dialogo") || e.ctrlKey || e.metaKey || e.altKey) return;
      var t = e.target && e.target.tagName; if (t === "INPUT" || t === "SELECT" || t === "TEXTAREA") return;
      var rutas = { c: "clientes", o: "cola", l: "lotes", p: "pagos", a: "alta", e: "equipo", u: "auditoria" };
      if (e.key === "/") { e.preventDefault(); if (ruta().v !== "clientes") location.hash = "#/clientes"; setTimeout(function () { var b = $("buscar"); if (b) b.focus(); }, 30); }
      else if (e.key === "?") aviso("Atajos: / buscar · g c clientes · g o cola · g l lotes · g p pagos · g a alta · g e equipo · g u auditoría", "ok");
      else if (e.key === "g") gAt = Date.now();
      else if (gAt && Date.now() - gAt < 1200 && rutas[e.key]) { gAt = 0; if (rutas[e.key] === "alta" || rutas[e.key] === "equipo" || rutas[e.key] === "auditoria") { if (!esAdmin()) return; } location.hash = "#/" + rutas[e.key]; }
    });
    ["click", "keydown"].forEach(function (e) { document.addEventListener(e, function () { if (S) inactividad(); }); });
  }
  function iniciar() {
    eventos();
    if (api.demo) { var a = $("aviso-demo"); a.textContent = api.DEMO_AVISO; a.hidden = false; }
    cargando(true);
    api.iniciar().then(function () { return api.sesion(); }).then(function (ok) { cargando(false); if (ok) return entrar(); pantalla("pantalla-login"); })
      .catch(function (e) { cargando(false); pantalla("pantalla-login"); $("error-login").textContent = AL.msgError(e); $("error-login").hidden = false; });
  }
  window.ADM_TEST = { entrar: entrar };
  iniciar();
})();
