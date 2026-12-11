// Mezcla en un Worker el detalle fotográfico (paso alto centrado en 128 + normales) con el mapa procedural: el color de gran escala no cambia.
const leer = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' });
  const x = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0); return x.getImageData(0, 0, b.width, b.height); };
// paso bajo: medias por bloques + interpolación bilineal con repetición
function bajo(p, w, G) {
  const B = w / G, m = new Float32Array(G * G * 3), n = new Float32Array(G * G);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const k = ((y / B) | 0) * G + ((x / B) | 0), i = (y * w + x) * 4; m[k * 3] += p[i]; m[k * 3 + 1] += p[i + 1]; m[k * 3 + 2] += p[i + 2]; n[k]++; }
  for (let k = 0; k < G * G; k++) for (let c = 0; c < 3; c++) m[k * 3 + c] /= n[k] || 1;
  return (x, y, o) => { const gx = x / B - 0.5, gy = y / B - 0.5, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy, x0 = (ix + G) % G, x1 = (ix + 1) % G, y0 = (iy + G) % G, y1 = (iy + 1) % G;
    for (let c = 0; c < 3; c++) o[c] = (m[(y0 * G + x0) * 3 + c] * (1 - fx) + m[(y0 * G + x1) * 3 + c] * fx) * (1 - fy) + (m[(y1 * G + x0) * 3 + c] * (1 - fx) + m[(y1 * G + x1) * 3 + c] * fx) * fy; };
}
self.onmessage = async (e) => {
  const { A, N, w, d, n, rep, keep, gain, kn, fn, G } = e.data;
  try {
    const [D, F] = await Promise.all([leer(d), leer(n)]); const a = new Uint8ClampedArray(A), no = new Uint8ClampedArray(N), lp = bajo(a, w, G), o = [0, 0, 0];
    const idx = (im, x, y) => ((((y * rep * im.height) / w) | 0) % im.height * im.width + (((x * rep * im.width) / w) | 0) % im.width) * 4;
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, j = idx(D, x, y), q = idx(F, x, y); lp(x, y, o);
      for (let c = 0; c < 3; c++) a[i + c] = o[c] + keep * (a[i + c] - o[c]) + gain * (D.data[j + c] - 128);
      a[i + 3] += gain * 0.8 * (D.data[j] * 0.3 + D.data[j + 1] * 0.55 + D.data[j + 2] * 0.15 - 128);
      const nx = (no[i] / 127.5 - 1) * kn + (F.data[q] / 127.5 - 1) * fn, ny = (no[i + 1] / 127.5 - 1) * kn + (F.data[q + 1] / 127.5 - 1) * fn, nz = Math.max(0.2, (no[i + 2] / 127.5 - 1) * (F.data[q + 2] / 127.5 - 1)), l = Math.hypot(nx, ny, nz);
      no[i] = (nx / l + 1) * 127.5; no[i + 1] = (ny / l + 1) * 127.5; no[i + 2] = (nz / l + 1) * 127.5;
    }
    self.postMessage({ A, N }, [A, N]);
  } catch (err) { self.postMessage({ error: String(err) }); }
};
