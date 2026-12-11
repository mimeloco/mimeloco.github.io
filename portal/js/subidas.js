// Cola de subidas: de a 2, reintento automático con espera ante cortes de red, sin duplicar el mismo trabajo, con reintento manual.
// Puro (sin DOM): se prueba en node y jsdom. La tarea es una función (progreso) -> Promise.
(function (root) {
  function crearCola(op) {
    op = op || {};
    var MAX = op.concurrencia || 2, REINT = op.reintentos == null ? 3 : op.reintentos, BASE = op.base == null ? 1500 : op.base;
    var espera = op.espera || function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
    var items = {}, fila = [], activos = 0;
    function esRed(e) { return !!e && (e.message === "red" || e.name === "TypeError" || /network|fetch|failed to fetch|offline/i.test(String(e.message))); }
    function avisar(it) { if (it.alCambiar) try { it.alCambiar(publico(it)); } catch (e) {} }
    function publico(it) { return { id: it.id, estado: it.estado, progreso: it.progreso, intento: it.intento, error: it.error || null, red: !!it.red, resultado: it.resultado }; }
    function bombear() {
      while (activos < MAX && fila.length) correr(fila.shift());
    }
    function correr(it) {
      activos++; it.estado = "subiendo"; it.progreso = 0; it.error = null; avisar(it);
      var intento = function () {
        return Promise.resolve().then(function () { return it.tarea(function (p) { it.progreso = p; avisar(it); }); }).then(function (r) {
          it.estado = "ok"; it.progreso = 100; it.resultado = r; avisar(it); it.res(r);
        }, function (e) {
          if (esRed(e) && it.intento < REINT) {
            it.intento++; it.estado = "reintentando"; avisar(it);
            return espera(BASE * Math.pow(2, it.intento - 1)).then(intento);
          }
          it.estado = "error"; it.red = esRed(e); it.error = (e && e.message) || "error"; avisar(it); it.rej(e);
        });
      };
      intento().then(function () { activos--; bombear(); });
    }
    return {
      // id estable por archivo (p. ej. tipo|ref|huella): si ya está en cola o subiendo, devuelve la misma promesa
      encolar: function (id, tarea, alCambiar) {
        var ex = items[id];
        if (ex && (ex.estado === "espera" || ex.estado === "subiendo" || ex.estado === "reintentando")) { ex.alCambiar = alCambiar || ex.alCambiar; return ex.promesa; }
        if (ex && ex.estado === "ok") return Promise.resolve(ex.resultado);
        var it = items[id] = { id: id, tarea: tarea, alCambiar: alCambiar, estado: "espera", progreso: 0, intento: 0 };
        it.promesa = new Promise(function (res, rej) { it.res = res; it.rej = rej; });
        it.promesa.catch(function () {});
        fila.push(it); avisar(it); bombear();
        return it.promesa;
      },
      reintentar: function (id) {   // manual: tras un error se vuelve a encolar con la misma tarea
        var it = items[id]; if (!it || it.estado !== "error" || !it.red) return null;
        delete items[id]; return this.encolar(id, it.tarea, it.alCambiar);
      },
      pendientes: function () { return Object.keys(items).filter(function (k) { return items[k].estado !== "ok" && items[k].estado !== "error"; }).length; },
      fallidas: function () { return Object.keys(items).filter(function (k) { return items[k].estado === "error" && items[k].red; }); },   // solo las reintentables (red); un archivo inválido no cuenta
      estado: function (id) { return items[id] ? publico(items[id]) : null; }
    };
  }
  var api = { crearCola: crearCola };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SUBIDAS = api;
})(typeof window !== "undefined" ? window : this);
