// Cola de proceso: fecha estimada de inicio y duración por cliente. Lógica pura, la usa el panel interno del equipo.
// Reglas (Miguel): duración = ceil(TN netas del cliente / capacidad) días de planta; "menos de 1 día" si TN < capacidad.
// Cada cliente ocupa días de planta enteros (conservador).
// La fecha manual de ACUPEX manda sobre el cálculo; la cola de los siguientes sigue desde el fin de ese cliente.
// Días de planta = días corridos (supuesto; si la planta no trabaja domingos, ajustar aquí).
(function (root) {
  function suma(fecha, dias) { var p = fecha.split("-"); return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + dias)).toISOString().slice(0, 10); }
  function dias(tn, cap) { return tn > 0 ? Math.ceil(+(tn / cap).toFixed(9)) : 0; }
  // opciones: {capacidad, hoy:'AAAA-MM-DD', cola:[{cliente_id, habilitado_fecha, tn, manual_inicio|null}]}
  // devuelve filas listas para staff_guardar_prog: {cliente_id, tn_cola, dias, menos_de_un_dia, inicio, fin, manual}
  function programar(o) {
    var cap = Number(o.capacidad);
    if (!(cap > 0)) throw new Error("capacidad");
    var cola = o.cola.slice().sort(function (a, b) {
      var x = a.habilitado_fecha || "", y = b.habilitado_fecha || "";
      return x < y ? -1 : x > y ? 1 : (a.cliente_id < b.cliente_id ? -1 : 1);
    });
    var cursor = suma(o.hoy, 1), out = [];
    cola.forEach(function (c) {
      var tn = Math.max(0, Number(c.tn) || 0), d = dias(tn, cap), manual = !!c.manual_inicio;
      if (d === 0) { out.push({ cliente_id: c.cliente_id, tn_cola: tn, dias: 0, menos_de_un_dia: false, inicio: null, fin: null, manual: false }); return; }
      var inicio = manual ? c.manual_inicio : cursor, fin = suma(inicio, d - 1);
      out.push({ cliente_id: c.cliente_id, tn_cola: tn, dias: d, menos_de_un_dia: tn < cap, inicio: inicio, fin: fin, manual: manual });
      var sig = suma(fin, 1); if (sig > cursor) cursor = sig;
    });
    return out;
  }
  var api = { programar: programar, suma: suma, dias: dias };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.PROGRAMAR = api;
})(typeof window !== "undefined" ? window : this);
