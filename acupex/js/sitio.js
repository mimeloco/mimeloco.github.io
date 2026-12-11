// Sitio público ACUPEX. Sin librerías ni red. Contenido fijo propio (por eso se puede usar innerHTML en los textos EN/ES).
(function () {
  // Datos de contacto: se llenan solo cuando ACUPEX los confirme. Vacío = el botón no aparece.
  var CONTACTO = { whatsapp: "", correo: "" }; // whatsapp: solo dígitos con código de país; correo: dirección completa
  var TITULO = { es: document.title, en: document.documentElement.getAttribute("data-en-title") || "ACUPEX · Copper ore purchase and toll processing in Nasca" };
  var METAS = ['meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]'].map(function (sel) { var m = document.querySelector(sel); return m ? { m: m, es: m.getAttribute("content") } : null; }).filter(Boolean);
  var DESC_EN = "Sell your copper ore delivered to the plant in Nasca, or toll-process it and take your concentrate home. You see every step from your portal.";

  var q = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  q("[data-en]").forEach(function (n) { n.setAttribute("data-es", n.innerHTML); });
  q("[data-en-aria]").forEach(function (n) { n.setAttribute("data-es-aria", n.getAttribute("aria-label") || ""); });
  function idioma(en) {
    document.documentElement.lang = en ? "en" : "es";
    document.title = en ? TITULO.en : TITULO.es;
    METAS.forEach(function (x) { x.m.setAttribute("content", en ? DESC_EN : x.es); });
    q("[data-en]").forEach(function (n) { n.innerHTML = n.getAttribute(en ? "data-en" : "data-es"); });
    q("[data-en-aria]").forEach(function (n) { n.setAttribute("aria-label", en ? n.getAttribute("data-en-aria") : n.getAttribute("data-es-aria")); });
    q("[data-lang]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-lang") === (en ? "en" : "es"))); });
    try { localStorage.setItem("acupex-lang", en ? "en" : "es"); } catch (e) {}
  }
  q("[data-lang]").forEach(function (b) { b.addEventListener("click", function () { idioma(b.getAttribute("data-lang") === "en"); if (typeof menu === "function") menu(false); }); });
  try { if (localStorage.getItem("acupex-lang") === "en") idioma(true); } catch (e) {}

  // menú del celular
  var barra = document.getElementById("barra"), mb = document.getElementById("menu-btn");
  function menu(abrir) {
    if (!barra || !mb) return;
    barra.classList.toggle("abierta", abrir);
    mb.setAttribute("aria-expanded", String(abrir));
  }
  if (mb) {
    mb.addEventListener("click", function () { menu(!barra.classList.contains("abierta")); });
    q("#menu a").forEach(function (a) { a.addEventListener("click", function () { menu(false); }); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && barra.classList.contains("abierta")) { menu(false); mb.focus(); } });
    document.addEventListener("click", function (e) { if (barra.classList.contains("abierta") && !barra.contains(e.target)) menu(false); });
  }

  // pasada la historia 3D la cabecera se vuelve sólida: el vidrio de noche no se lee sobre las secciones claras
  var historia = document.getElementById("inicio");
  if (historia && barra) {
    var solida = function () { barra.classList.toggle("solida", historia.getBoundingClientRect().bottom <= barra.offsetHeight); };
    addEventListener("scroll", solida, { passive: true }); addEventListener("resize", solida); solida();
  }

  function boton(href, texto, textoEn, clase) {
    var a = document.createElement("a");
    a.className = "btn " + clase; a.href = href;
    var s = document.createElement("span"); s.textContent = texto; s.setAttribute("data-en", textoEn); s.setAttribute("data-es", texto);
    a.appendChild(s); return a;
  }
  var canales = document.getElementById("canales");
  if (canales && /^\d{8,15}$/.test(CONTACTO.whatsapp)) {
    canales.appendChild(boton("https://wa.me/" + CONTACTO.whatsapp, "Escríbenos por WhatsApp", "Message us on WhatsApp", "borde"));
    document.body.appendChild(boton("https://wa.me/" + CONTACTO.whatsapp, "Ayuda por WhatsApp", "Help on WhatsApp", "solido ayuda-fija"));
  }
  if (canales && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(CONTACTO.correo)) {
    canales.appendChild(boton("mailto:" + CONTACTO.correo, "Escríbenos un correo", "Send us an email", "borde"));
  }

  // sin datos de contacto confirmados: se dice, para que «Hablar con ACUPEX» y «Pide tu alta» no lleguen a una sección sin salida
  var datos = document.querySelector(".contacto .datos");
  if (datos && canales && !canales.querySelector('a[href^="mailto:"],a[href^="https://wa.me/"]')) {
    var p = document.createElement("p"); p.className = "pronto";
    p.setAttribute("data-es", "Teléfono y correo: se publicarán pronto.");
    p.setAttribute("data-en", "Phone and email: coming soon.");
    p.textContent = p.getAttribute(document.documentElement.lang === "en" ? "data-en" : "data-es");
    datos.parentNode.appendChild(p);
  }

  // entrada suave al hacer scroll (solo si hay IntersectionObserver y no se pidió menos movimiento)
  var rv = q(".rv");
  if (rv.length && "IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.documentElement.classList.add("rv-on");
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    rv.forEach(function (n) { io.observe(n); });
  }

  // panel diagonal: el texto solo se muestra cuando cabe entero en pantalla (nunca cortado) durante todo el barrido
  var dg = document.getElementById("diag");
  if (dg && "MutationObserver" in window) {
    var dk = dg.querySelector(".diag-k"), dt = dg.querySelector(".diag-t"), rg = document.createRange(), ultimo = null;
    var cabe = function (el) {
      rg.selectNodeContents(el); var r = rg.getBoundingClientRect(), m = 10;
      return r.width > 0 && r.left >= m && r.right <= window.innerWidth - m;
    };
    new MutationObserver(function () {
      if (!dk || !dt) return;
      var ok = cabe(dt) && cabe(dk);
      if (ok !== ultimo) { ultimo = ok; dg.classList.toggle("txt-ok", ok); }
    }).observe(dg, { attributes: true, attributeFilter: ["style"] });
  }
})();
