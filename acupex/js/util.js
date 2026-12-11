// Utilidades matemáticas de la escena 3D ACUPEX. Sin red, sin eval.
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const rango = (p, a, b) => clamp((p - a) / (b - a));
export const eio = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export const eout = (t) => 1 - Math.pow(1 - t, 3);

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// ruido de valor suave 2D (0..1)
export function vn(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, o = 3) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < o; i++) { s += a * vn(x * f, z * f); f *= 2; a *= 0.5; }
  return s / (1 - Math.pow(0.5, o));
}
export function hexA(c, hex) { return c.set(hex); }
// mezcla de una lista de claves [{p, v}] con v numérico o arreglo
export function claves(lista, p) {
  if (p <= lista[0][0]) return lista[0][1];
  for (let i = 1; i < lista.length; i++) {
    if (p <= lista[i][0]) {
      const a = lista[i - 1], b = lista[i];
      const t = sstep(a[0], b[0], p);
      if (Array.isArray(a[1])) return a[1].map((x, k) => x + (b[1][k] - x) * t);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return lista[lista.length - 1][1];
}
