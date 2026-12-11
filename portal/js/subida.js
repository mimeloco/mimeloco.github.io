// Validación de archivos en el navegador (el servidor repite límites: tipo MIME y 10 MB en el bucket).
// Los archivos subidos son datos no confiables: nunca se muestran dentro de la página, solo se descargan.
(function (root) {
  var MAX = 10 * 1024 * 1024;
  function detectar(b) { // b: Uint8Array con los primeros bytes → {mime, ext} o null
    if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return { mime: "application/pdf", ext: "pdf" };
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { mime: "image/jpeg", ext: "jpg" };
    if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return { mime: "image/png", ext: "png" };
    return null;
  }
  function sanear(nombre) { // solo [a-z0-9-], sin extensión, máx. 40
    var base = String(nombre || "archivo").replace(/\.[^.]*$/, "");
    try { base = base.normalize("NFD").replace(/[̀-ͯ]/g, ""); } catch (e) {}
    base = base.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
    return base || "archivo";
  }
  function ruta(ruc, tipo, nombre, ext, ahora) { return ruc + "/" + tipo + "/" + ahora + "_" + sanear(nombre) + "." + ext; }
  // archivo: {name,size}; bytes: Uint8Array → {ok:true, mime, ext} | {ok:false, error:'vacio'|'grande'|'tipo'|'ext'}
  function validar(archivo, bytes) {
    if (!archivo.size) return { ok: false, error: "vacio" };
    if (archivo.size > MAX) return { ok: false, error: "grande" };
    var d = detectar(bytes);
    if (!d) return { ok: false, error: "tipo" };
    var ext = (String(archivo.name).match(/\.([A-Za-z0-9]+)$/) || [])[1];
    if (ext) { ext = ext.toLowerCase(); if (ext === "jpeg") ext = "jpg"; if (ext !== d.ext) return { ok: false, error: "ext" }; }
    return { ok: true, mime: d.mime, ext: d.ext };
  }
  // Huella del archivo (hex de 16): ruta determinista => un reintento no duplica (idempotente). SHA-256 si el navegador la ofrece.
  function leer(archivo) {
    if (archivo.arrayBuffer) return archivo.arrayBuffer().then(function (b) { return new Uint8Array(b); });
    return Promise.resolve(archivo.__bytes || new Uint8Array(0));
  }
  function hash(archivo) {
    return leer(archivo).then(function (b) {
      var sub = typeof crypto !== "undefined" && crypto.subtle;
      if (sub && sub.digest) return sub.digest("SHA-256", b).then(function (d) { return Array.prototype.map.call(new Uint8Array(d), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("").slice(0, 16); });
      var h1 = 0x811c9dc5, h2 = 0x01000193 ^ b.length, i;      // respaldo FNV-1a de dos pasadas
      for (i = 0; i < b.length; i++) { h1 = Math.imul(h1 ^ b[i], 16777619) >>> 0; h2 = Math.imul(h2 ^ b[b.length - 1 - i], 2246822519) >>> 0; }
      return ("00000000" + h1.toString(16)).slice(-8) + ("00000000" + h2.toString(16)).slice(-8);
    });
  }
  var api = { hash: hash, MAX: MAX, detectar: detectar, sanear: sanear, ruta: ruta, validar: validar };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SUBIDA = api;
})(typeof window !== "undefined" ? window : this);
