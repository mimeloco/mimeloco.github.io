// Arranque diferido de la escena 3D: el HTML/CSS pinta primero; three y la escena se cargan después del primer pintado.
const ir = () => {
  const cargar = () => import('./escena.js').catch(() => { document.dispatchEvent(new Event('acupex:fallo')); });
  if ('requestIdleCallback' in window) requestIdleCallback(() => setTimeout(cargar, 60), { timeout: 1200 });
  else setTimeout(cargar, 200);
};
if (document.readyState === 'complete') ir(); else addEventListener('load', ir, { once: true });
