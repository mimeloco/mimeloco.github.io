// Calendario de procesos del panel interno. SOLO LEE el cálculo de la cola (CAPCOLA.calcular vía ADMLOG.calcularColaCompleta): no inventa fechas.
// Vista mensual (cuadrícula) con mes anterior / siguiente / Hoy, detalle del día elegido y agenda del mes. En celular: puntos de color + detalle debajo.
// Aquí sí se ve lo interno (paradas, máquinas, secado); el portal del cliente NUNCA recibe nada de esto.
(function (root) {
  var MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  var DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"], DIAS3 = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
  var estado = { mes: null, sel: null };   // sobrevive a los repintados de la vista «Cola y calendario»

  function iso(y, m, d) { return y + "-" + (m < 10 ? "0" : "") + m + "-" + (d < 10 ? "0" : "") + d; }
  function dow(f) { var p = f.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay(); }
  function ddmm(f) { return f.slice(8) + "/" + f.slice(5, 7); }
  function dmy(f) { return f.slice(8) + "/" + f.slice(5, 7) + "/" + f.slice(0, 4); }
  function plural(n, a, b) { return n + " " + (n === 1 ? a : b); }

  // Todo lo que pasa cada día, sacado de las filas de la cola y de lo ya registrado. Devuelve una función dia(iso).
  function indice(ctx) {
    var S = ctx.S, cc = ctx.cc, hoy = ctx.hoy, filas = cc.filas, proc = {}, sec = {}, i;
    filas.forEach(function (f, k) {
      var c = ctx.cliente(f.cliente_id); if (!c) return;
      if (f.tn_cola > 0) {
        var resto = f.tn_cola, usados = (f.dias_proceso || []).slice().sort();
        usados.forEach(function (d) { var t = Math.min(cc.dia(d).cap, resto); resto -= t; (proc[d] = proc[d] || []).push({ f: f, c: c, k: k, tn: t, registrado: false }); });
        if (f.secado_ini && f.secado_fin) for (var d = f.secado_ini; d <= f.secado_fin; d = root.PROGRAMAR.suma(d, 1)) (sec[d] = sec[d] || []).push({ f: f, c: c, k: k });
      } else {
        // Proceso ya en curso, guardado en la última corrida (no entra al cálculo porque su mineral ya no espera en cola).
        var g = ctx.progDe(S, f.cliente_id);
        if (g && g.inicio && g.fin && g.inicio <= hoy) for (var e = g.inicio; e <= g.fin; e = root.PROGRAMAR.suma(e, 1)) (proc[e] = proc[e] || []).push({ f: g, c: c, k: k, tn: g.tn_cola || 0, registrado: true });
      }
    });
    var par = (S.paradas || []).filter(function (p) { return p.estado !== "anulada"; });
    function paradasEn(d) { return par.filter(function (p) { var fin = p.fin || p.fin_estimado; return d >= p.inicio && (!fin || d <= fin); }); }
    var sc = S.secado || {}, real = sc.real || {}, pron = sc.pronostico || {};
    function fuente(d) { return real[d] && d <= hoy ? "registrada" : pron[d] && d >= hoy ? "pronóstico" : "por defecto"; }
    return {
      dia: function (d) {
        var inf = cc.dia(d), p = proc[d] || [], s = sec[d] || [], pa = paradasEn(d), tn = p.reduce(function (a, x) { return a + x.tn; }, 0);
        return { iso: d, cap: inf.cap, base: inf.base, cond: inf.cond, icono: inf.icono, fuente: fuente(d), proc: p, sec: s, par: pa, tn: tn, uso: inf.cap > 0 ? Math.round(100 * tn / inf.cap) : 0, vacio: !p.length && !s.length && !pa.length };
      }
    };
  }

  // ctx: { h, S, cc, hoy, cliente(id), progDe(S,id), num, CC }
  function montar(ctx) {
    var h = ctx.h, num = ctx.num, CC = ctx.CC, ix = indice(ctx), hoy = ctx.hoy, host = h("div", { clase: "calendario-caja", a: { id: "calendario-caja" } });
    if (!estado.mes) estado.mes = hoy.slice(0, 7);
    if (!estado.sel) estado.sel = hoy;

    function vaciar(e) { while (e.firstChild) e.removeChild(e.firstChild); return e; }
    function resumenDia(x) {
      var t = [];
      if (x.proc.length) t.push(plural(x.proc.length, "proceso", "procesos"));
      if (x.sec.length) t.push("secado de " + x.sec.length);
      if (x.par.length) t.push(x.par.some(function (p) { return Number(p.cap_tn) === 0; }) ? "parada de planta" : "capacidad reducida");
      return t.length ? t.join(", ") : "sin actividad";
    }
    function pintar(enfocar) {
      vaciar(host);
      var y = +estado.mes.slice(0, 4), m = +estado.mes.slice(5, 7);
      function ir(dd) { var t = new Date(Date.UTC(y, m - 1 + dd, 1)); estado.mes = t.toISOString().slice(0, 7); estado.sel = estado.mes === hoy.slice(0, 7) ? hoy : estado.mes + "-01"; pintar(); }
      var barra = h("div", { clase: "cal-barra" }, [
        h("button", { clase: "btn", a: { type: "button", id: "cal-ant", "aria-label": "Mes anterior" }, texto: "◀", on: { click: function () { ir(-1); } } }),
        h("b", { clase: "cal-mes", a: { id: "cal-mes" }, texto: MESES[m - 1] + " " + y }),
        h("button", { clase: "btn", a: { type: "button", id: "cal-sig", "aria-label": "Mes siguiente" }, texto: "▶", on: { click: function () { ir(1); } } }),
        h("button", { clase: "btn cal-hoy", a: { type: "button", id: "cal-hoy" }, texto: "Hoy", on: { click: function () { estado.mes = hoy.slice(0, 7); estado.sel = hoy; pintar(true); } } })]);
      host.appendChild(barra);

      var nd = new Date(Date.UTC(y, m, 0)).getUTCDate(), off = (dow(iso(y, m, 1)) + 6) % 7, dias = [], i, nProc = 0, tnMes = 0, nPar = 0;
      for (i = 1; i <= nd; i++) { var x = ix.dia(iso(y, m, i)); dias.push(x); if (x.proc.length) nProc++; tnMes += x.tn; if (x.par.length) nPar++; }
      host.appendChild(h("p", { clase: "menor cal-resumen", a: { id: "cal-resumen" }, texto: plural(nProc, "día con proceso", "días con proceso") + " · " + num(tnMes, 0) + " TN programadas · " + plural(nPar, "día con parada", "días con parada") }));

      var cal = h("div", { clase: "cal", a: { id: "calendario", role: "group", "aria-label": "Calendario de " + MESES[m - 1] + " " + y } });
      ["L", "M", "X", "J", "V", "S", "D"].forEach(function (d) { cal.appendChild(h("div", { clase: "dh", texto: d })); });
      for (i = 0; i < off; i++) cal.appendChild(h("div", { clase: "dia fuera", a: { "aria-hidden": "true" } }));
      var celdaSel = null;
      dias.forEach(function (x, j) {
        var n = j + 1, es = x.iso === estado.sel, hijos = [h("span", { clase: "dn", texto: String(n) }), h("span", { clase: "ic", texto: x.icono }), h("span", { clase: "cap", texto: " " + num(x.cap) })];
        var chips = h("span", { clase: "chips" });
        x.proc.slice(0, 2).forEach(function (p) { chips.appendChild(h("span", { clase: "chip c" + (p.k % 6), a: { title: p.c.nombre }, texto: p.c.nombre })); });
        if (x.proc.length > 2) chips.appendChild(h("span", { clase: "chip mas", texto: "+" + (x.proc.length - 2) }));
        if (x.sec.length) chips.appendChild(h("span", { clase: "chip-sec", texto: "Secado " + x.sec.length }));
        if (x.par.length) chips.appendChild(h("span", { clase: "chip-par", texto: "🛠 " + (x.par.some(function (p) { return Number(p.cap_tn) === 0; }) ? "Parada" : "Reducida") }));
        var pts = h("span", { clase: "pts" });
        x.proc.forEach(function (p) { pts.appendChild(h("i", { clase: "pt c" + (p.k % 6) })); });
        if (x.sec.length) pts.appendChild(h("i", { clase: "pt sec" }));
        if (x.par.length) pts.appendChild(h("i", { clase: "pt par" }));
        hijos.push(chips, pts);
        var b = h("button", { clase: "dia" + (x.iso === hoy ? " hoy" : "") + (x.par.length ? " parada" : "") + (es ? " sel" : "") + (x.vacio ? "" : " con"), a: { type: "button", "aria-pressed": es ? "true" : "false",
          "aria-label": DIAS[dow(x.iso)] + " " + n + " de " + MESES[m - 1] + (x.iso === hoy ? " (hoy)" : "") + ": " + resumenDia(x) },
          on: { click: function () { estado.sel = x.iso; pintar(true); } } }, hijos);
        if (es) celdaSel = b;
        cal.appendChild(b);
      });
      var resto = (7 - (off + nd) % 7) % 7; for (i = 0; i < resto; i++) cal.appendChild(h("div", { clase: "dia fuera", a: { "aria-hidden": "true" } }));
      host.appendChild(cal);
      host.appendChild(h("p", { clase: "menor cal-leyenda", a: { id: "cal-leyenda" } }, [h("i", { clase: "pt c0" }), " proceso (un color por cliente) · ", h("i", { clase: "pt sec" }), " secado · ", h("i", { clase: "pt par" }), " parada de planta · borde de cobre = hoy · el número es la capacidad del día en TN"]));

      // Detalle del día elegido (si el mes mostrado no contiene el día elegido, se muestra el primero)
      if (estado.sel.slice(0, 7) !== estado.mes) estado.sel = estado.mes + "-01";
      host.appendChild(detalle(ix.dia(estado.sel)));

      // Agenda del mes: una línea por día con actividad
      var ag = h("div", { clase: "tarjeta cal-agenda", a: { id: "cal-agenda" } }, [h("h3", { texto: "Agenda de " + MESES[m - 1] }) ]), hay = 0;
      dias.forEach(function (x) {
        if (x.vacio) return; hay++;
        var tx = [];
        x.proc.forEach(function (p) { tx.push(p.c.nombre + " · " + num(p.tn) + " TN" + (p.registrado ? " (en curso)" : "")); });
        if (x.sec.length) tx.push("secado: " + x.sec.map(function (s) { return s.c.nombre; }).join(", "));
        if (x.par.length) tx.push("🛠 " + x.par.map(function (p) { return p.maquina; }).join(", "));
        ag.appendChild(h("button", { clase: "ag-fila" + (x.iso === estado.sel ? " sel" : ""), a: { type: "button" }, on: { click: function () { estado.sel = x.iso; pintar(true); } } },
          [h("b", { texto: DIAS3[dow(x.iso)] + " " + ddmm(x.iso) }), h("span", { texto: tx.join(" · ") })]));
      });
      if (!hay) ag.appendChild(h("p", { clase: "menor", texto: "Sin procesos, secado ni paradas este mes." }));
      host.appendChild(ag);
      if (enfocar && celdaSel && celdaSel.focus) { try { celdaSel.focus({ preventScroll: true }); } catch (e) { celdaSel.focus(); } }
    }

    function detalle(x) {
      var n = +x.iso.slice(8), m = +x.iso.slice(5, 7);
      var box = h("div", { clase: "tarjeta cal-detalle", a: { id: "cal-detalle", role: "region", "aria-live": "polite", "aria-label": "Detalle del día" } });
      box.appendChild(h("h3", { a: { id: "cal-detalle-t" }, texto: DIAS[dow(x.iso)].charAt(0).toUpperCase() + DIAS[dow(x.iso)].slice(1) + " " + n + " de " + MESES[m - 1] + (x.iso === hoy ? " · hoy" : x.iso < hoy ? " · pasado" : "") }));
      box.appendChild(h("div", { clase: "fila" }, [h("span", { texto: "Clima" }), h("b", { texto: x.icono + " " + CC.NOMBRE[x.cond] + " (" + x.fuente + ")" })]));
      box.appendChild(h("div", { clase: "fila" }, [h("span", { texto: "Capacidad del día" }), h("b", { texto: num(x.cap) + " de " + num(x.base) + " TN" + (x.par.length ? " · reducida" : "") })]));
      box.appendChild(h("div", { clase: "fila" }, [h("span", { texto: "Capacidad usada" }), h("b", { texto: x.proc.length ? num(x.tn) + " TN (" + x.uso + " %)" : "0 TN" })]));
      function sec(titulo, filas, vacio) {
        box.appendChild(h("h4", { clase: "cal-sub", texto: titulo }));
        if (!filas.length) box.appendChild(h("p", { clase: "menor", texto: vacio })); else filas.forEach(function (f) { box.appendChild(f); });
      }
      sec("En planta", x.proc.map(function (p, i) {
        var etq = p.registrado ? "En curso" : p.f.manual ? "🔒 Fecha fijada" : "Calculada";
        return h("div", { clase: "cal-item" }, [h("i", { clase: "pt c" + (p.k % 6) }), h("a", { a: { href: "#/cliente/" + encodeURIComponent(p.c.id) }, texto: p.c.nombre }),
          h("span", { clase: "menor", texto: " · " + num(p.tn) + " TN · " + etq + (p.f.inicio && p.f.fin && p.f.inicio !== p.f.fin ? " · día " + (x.iso < p.f.inicio ? 1 : Math.round((Date.parse(x.iso) - Date.parse(p.f.inicio)) / 864e5) + 1) + " de " + plural(Math.round((Date.parse(p.f.fin) - Date.parse(p.f.inicio)) / 864e5) + 1, "día", "días") : "") })]);
      }), x.iso < hoy ? "Sin procesos registrados." : "Sin procesos este día.");
      sec("Secado", x.sec.map(function (s) {
        return h("div", { clase: "cal-item" }, [h("i", { clase: "pt sec" }), h("a", { a: { href: "#/cliente/" + encodeURIComponent(s.c.id) }, texto: s.c.nombre }),
          h("span", { clase: "menor", texto: " · secado " + ddmm(s.f.secado_ini) + " a " + ddmm(s.f.secado_fin) + " · entra a planta " + (s.f.inicio ? ddmm(s.f.inicio) : "por confirmar") })]);
      }), "Ningún cliente en secado.");
      sec("Paradas de planta", x.par.map(function (p) {
        var fin = p.fin || p.fin_estimado;
        return h("div", { clase: "cal-item" }, [h("i", { clase: "pt par" }), h("b", { texto: p.maquina }),
          h("span", { clase: "menor", texto: " · " + p.motivo + " · " + (Number(p.cap_tn) === 0 ? "planta detenida" : "hasta " + num(p.cap_tn) + " TN/día") + " · desde " + ddmm(p.inicio) + " " + (p.hora || "") + (fin ? " hasta " + ddmm(fin) + (p.fin ? "" : " (estimado)") : " (sin fecha de fin aún)") })]);
      }), "Sin paradas.");
      return box;
    }
    pintar();
    return host;
  }
  var api = { montar: montar, estado: estado, indice: indice };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ADMCAL = api;
})(typeof window !== "undefined" ? window : this);
