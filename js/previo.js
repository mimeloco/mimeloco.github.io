// Se ejecuta antes del primer pintado (script pequeño, sin dependencias). Deja la portada con el MISMO diseño
// que tendrá con la escena 3D (html.vivo), así el título y los botones aparecen al instante y nada salta al cargar three.
(function (d) {
  var h = d.documentElement;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { h.classList.add('estatico'); return; }
  if (/Android/i.test(navigator.userAgent)) h.classList.add('android'); // tipografía condensada propia de Android (no tiene Impact)
  // sin módulos ES o sin WebGL2 (Safari <15, WebView viejos): versión estática al instante, sin esperar los 25 s
  if (!('noModule' in HTMLScriptElement.prototype) || !window.WebGL2RenderingContext) { h.classList.add('estatico'); return; }
  h.classList.add('vivo');
  function caer() { h.classList.remove('vivo'); h.classList.add('estatico'); }
  // la escena avisa: 'acupex:listo' (todo bien) o 'acupex:fallo' (sin WebGL / error). Sin aviso en 25 s tras la carga: versión estática.
  d.addEventListener('acupex:listo', function () { h.classList.add('escena-lista'); });
  d.addEventListener('acupex:fallo', caer);
  addEventListener('load', function () {
    setTimeout(function () { var s = d.getElementById('inicio'); if (!h.classList.contains('escena-lista') && s && !s.classList.contains('vivo')) caer(); }, 25000);
  });
})(document);
