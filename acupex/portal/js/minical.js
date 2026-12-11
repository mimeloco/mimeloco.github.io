// Mini calendario del portal: SOLO los días del proceso del propio cliente (inicio a fin) y «hoy». No muestra paradas, secado ni a otros clientes.
// Lee las mismas fechas que ya se muestran arriba (prog.inicio / prog.fin); no calcula nada.
(function (root) {
  var INI = { es: ["L", "M", "X", "J", "V", "S", "D"], en: ["M", "T", "W", "T", "F", "S", "S"] };
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function dow(f) { var p = f.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); }
  function mesGrid(h, ym, p, hoy, lang) {
    var y = +ym.slice(0, 4), m = +ym.slice(5, 7), nd = new Date(Date.UTC(y, m, 0)).getUTCDate(), off = (dow(ym + "-01") + 6) % 7, i;
    var nombre = new Intl.DateTimeFormat(lang === "en" ? "en" : "es-PE", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
    var g = h("div", { clase: "mc-grid", "aria-hidden": "true" });
    (INI[lang] || INI.es).forEach(function (d) { g.appendChild(h("span", { clase: "mc-dh", texto: d })); });
    for (i = 0; i < off; i++) g.appendChild(h("span", { clase: "mc-d mc-nulo" }));
    for (i = 1; i <= nd; i++) {
      var f = ym + "-" + pad(i), en = f >= p.inicio && f <= (p.fin || p.inicio);
      g.appendChild(h("span", { clase: "mc-d" + (en ? " en" : "") + (f === hoy ? " hoy" : ""), texto: String(i) }));
    }
    return h("div", { clase: "mc-mes" }, [h("b", { clase: "mc-nom", texto: nombre }), g]);
  }
  // p: prog del cliente; hoy: AAAA-MM-DD; h: creador de nodos del portal; t: traductor. Devuelve un nodo o null (sin fecha firme no hay calendario).
  function pintar(p, hoy, h, t, lang) {
    if (!p || !p.inicio) return null;
    var fin = p.fin || p.inicio, meses = [p.inicio.slice(0, 7)];
    if (fin.slice(0, 7) !== meses[0]) meses.push(fin.slice(0, 7));
    var caja = h("div", { clase: "mini-cal", id: "mini-cal", role: "img", "aria-label": t("mc_t") + ": " + p.inicio + (fin !== p.inicio ? " → " + fin : "") });
    caja.appendChild(h("p", { clase: "rotulo", texto: t("mc_t") }));
    meses.forEach(function (ym) { caja.appendChild(mesGrid(h, ym, p, hoy, lang || "es")); });
    caja.appendChild(h("p", { clase: "menor mc-leg" }, [h("i", { clase: "mc-pt" }), " " + t("mc_leg")]));
    return caja;
  }
  var api = { pintar: pintar };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.MINICAL = api;
})(typeof window !== "undefined" ? window : this);
