// Validación de RUC y de claves. Sin valores fijos de clave: se detectan patrones.
(function (root) {
  var COMUNES = ["password", "contrasena", "contraseña", "acupex", "opexvilca", "qwerty", "abcdef", "clave", "minero", "peru", "admin"];
  function rucValido(r) {   // prefijo + dígito de control SUNAT (módulo 11)
    r = String(r);
    if (!/^(10|15|16|17|20)[0-9]{9}$/.test(r)) return false;
    var w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2], s = 0, i;
    for (i = 0; i < 10; i++) s += w[i] * +r[i];
    var d = 11 - (s % 11); if (d === 10) d = 0; else if (d === 11) d = 1;
    return d === +r[10];
  }
  function secuencia(s, n) { // n o más caracteres consecutivos subiendo o bajando (123456, abcd, 9876)
    s = s.toLowerCase();
    var up = 1, down = 1;
    for (var i = 1; i < s.length; i++) {
      var d = s.charCodeAt(i) - s.charCodeAt(i - 1);
      up = d === 1 ? up + 1 : 1; down = d === -1 ? down + 1 : 1;
      if (up >= n || down >= n) return true;
    }
    return false;
  }
  function repetida(s, n) { return new RegExp("(.)\\1{" + (n - 1) + ",}").test(s); }
  // devuelve null si es aceptable, o el motivo: corta | formato | ruc | secuencia | repetida | comun
  function claveDebil(clave, ruc) {
    var c = String(clave || ""), l = c.toLowerCase();
    if (c.length < 10) return "corta";
    if (!/[A-Za-z]/.test(c) || !/[0-9]/.test(c)) return "formato";
    if (ruc && (l.indexOf(ruc) >= 0 || l.indexOf(String(ruc).slice(-8)) >= 0)) return "ruc";
    if (secuencia(c, 4)) return "secuencia";
    if (repetida(c, 4)) return "repetida";
    for (var i = 0; i < COMUNES.length; i++) if (l.indexOf(COMUNES[i]) >= 0) return "comun";
    return null;
  }
  function palabras(t) { // sin tildes ni signos, palabras de 3+ letras (para comparar titular y nombre)
    var s = String(t || "").toLowerCase(); try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
    return s.replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(function (w, i, a) { return w.length > 2 && a.indexOf(w) === i; });
  }
  var api = { rucValido: rucValido, claveDebil: claveDebil, palabras: palabras };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.CLAVE = api;
})(typeof window !== "undefined" ? window : this);
