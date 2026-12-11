// Convierte la foto de un documento (JPG/PNG) en un PDF de una página, en el navegador, sin librerías externas (CSP: solo 'self').
// El proveedor puede mandar una foto nítida; el sistema guarda un PDF. Si algo falla, se devuelve el archivo original (nunca se pierde la subida).
(function (root) {
  "use strict";
  var LADO_PDF = 842;      // lado mayor de la página en puntos (A4)
  var LADO_IMG = 2400;     // lado mayor máximo de la imagen incrustada (nitidez de lectura sin pasar de ~10 MB)
  function texto(s) { var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; return b; }
  // PDF mínimo válido (1.4): catálogo, páginas, página, imagen JPEG (DCTDecode) y contenido que la ajusta a toda la página.
  function deJpeg(jpg, w, h) {
    var k = LADO_PDF / Math.max(w, h), pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(h * k));
    var partes = [], off = 0, xref = [];
    function poner(x) { var b = typeof x === "string" ? texto(x) : x; partes.push(b); off += b.length; }
    function obj(n, cuerpo) { xref[n] = off; poner(n + " 0 obj\n" + cuerpo + "\nendobj\n"); }
    poner("%PDF-1.4\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
    obj(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + pw + " " + ph + "] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>");
    xref[4] = off;
    poner("4 0 obj\n<< /Type /XObject /Subtype /Image /Width " + w + " /Height " + h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + jpg.length + " >>\nstream\n");
    poner(jpg); poner("\nendstream\nendobj\n");
    var cs = "q " + pw + " 0 0 " + ph + " 0 0 cm /Im0 Do Q";
    obj(5, "<< /Length " + cs.length + " >>\nstream\n" + cs + "\nendstream");
    var xo = off, x = "xref\n0 6\n0000000000 65535 f \n";
    for (var i = 1; i <= 5; i++) x += ("0000000000" + xref[i]).slice(-10) + " 00000 n \n";
    poner(x + "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + xo + "\n%%EOF\n");
    var total = 0, j; for (j = 0; j < partes.length; j++) total += partes[j].length;
    var sal = new Uint8Array(total), p = 0; for (j = 0; j < partes.length; j++) { sal.set(partes[j], p); p += partes[j].length; }
    return sal;
  }
  function deFoto(arch) {
    return new Promise(function (ok) {
      try {
        if (!arch || !/^image\/(jpeg|png)$/.test(arch.type) || typeof createImageBitmap !== "function") return ok(arch);
        createImageBitmap(arch).then(function (bm) {
          var k = Math.min(1, LADO_IMG / Math.max(bm.width, bm.height)), c = document.createElement("canvas");
          c.width = Math.max(1, Math.round(bm.width * k)); c.height = Math.max(1, Math.round(bm.height * k));
          var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bm, 0, 0, c.width, c.height);
          c.toBlob(function (b) {
            if (!b) return ok(arch);
            (b.arrayBuffer ? b.arrayBuffer() : Promise.reject()).then(function (buf) {
              var pdf = deJpeg(new Uint8Array(buf), c.width, c.height);
              ok(new File([pdf], String(arch.name || "documento").replace(/\.[^.]*$/, "") + ".pdf", { type: "application/pdf" }));
            }).catch(function () { ok(arch); });
          }, "image/jpeg", 0.86);
        }).catch(function () { ok(arch); });
      } catch (e) { ok(arch); }
    });
  }
  root.FOTO_PDF = { deJpeg: deJpeg, deFoto: deFoto };
  if (typeof module !== "undefined" && module.exports) module.exports = root.FOTO_PDF;
})(typeof window !== "undefined" ? window : globalThis);
