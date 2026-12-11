// Archivo .ics y enlace de Google Calendar. Todo en el navegador: no pide acceso a la cuenta del cliente.
(function (root) {
  function esc(t) { return String(t).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
  function ymd(s) { return s.replace(/-/g, ""); }
  function masUno(s) { var p = s.split("-"); var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + 1)); return d.toISOString().slice(0, 10); }
  function fold(line) { // 75 octetos por línea, continuación con espacio
    var out = [], cur = "", bytes = 0, limite = 75;
    var enc = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
    Array.from(line).forEach(function (ch) {
      var b = enc ? enc.encode(ch).length : (function(c){return c<0x80?1:c<0x800?2:c<0x10000?3:4;})(ch.codePointAt(0));
      if (bytes + b > limite) { out.push(cur); cur = " " + ch; bytes = 1 + b; limite = 75; } else { cur += ch; bytes += b; }
    });
    out.push(cur); return out.join("\r\n");
  }
  // ev: {uid, inicio:'AAAA-MM-DD', fin:'AAAA-MM-DD' (inclusive), titulo, desc, sello:'AAAAMMDDTHHMMSSZ'}
  function crearIcs(ev) {
    var l = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ACUPEX//Portal//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
      "UID:" + ev.uid, "DTSTAMP:" + ev.sello,
      "DTSTART;VALUE=DATE:" + ymd(ev.inicio), "DTEND;VALUE=DATE:" + ymd(masUno(ev.fin)),   // DTEND de día completo es exclusivo
      "SUMMARY:" + esc(ev.titulo), "DESCRIPTION:" + esc(ev.desc), "TRANSP:TRANSPARENT",
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + esc(ev.titulo), "TRIGGER:-P1D", "END:VALARM", "END:VEVENT", "END:VCALENDAR"];
    return l.map(fold).join("\r\n") + "\r\n";
  }
  function googleUrl(ev) {
    return "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(ev.titulo) +
      "&dates=" + ymd(ev.inicio) + "/" + ymd(masUno(ev.fin)) + "&details=" + encodeURIComponent(ev.desc);
  }
  var api = { crearIcs: crearIcs, googleUrl: googleUrl, masUno: masUno };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ICS = api;
})(typeof window !== "undefined" ? window : this);
