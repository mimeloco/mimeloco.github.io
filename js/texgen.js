// Generación de texturas procedurales de ACUPEX (suelo, roca, grava, asfalto, mineral...). Corre en un Worker (sin bloquear el hilo principal)
// o, si el navegador no lo permite, por filas en el hilo principal. Sin red, sin eval, sin recursos externos.
// Cada textura entrega A = RGBA (albedo + altura en alfa) y B = RGBA de menor tamaño (R ambiente-oclusión, G rugosidad, B metal).
const TAU = 6.283185307179586;
const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a, b, x) => { const t = a === b ? 0 : cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hh(x, y, s) { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
const ret = (P, s) => { const r = mulberry(s * 7919 + P * 31); const a = new Float32Array(P * P); for (let i = 0; i < a.length; i++) a[i] = r(); return { P, a }; };
const rets = (Ps, s) => Ps.map((P, i) => ret(P, s + i * 13));
function tv(L, x, y) {
  const P = L.P; let ix = Math.floor(x), iy = Math.floor(y); const fx = x - ix, fy = y - iy;
  ix = ((ix % P) + P) % P; iy = ((iy % P) + P) % P; const jx = ix + 1 === P ? 0 : ix + 1, jy = iy + 1 === P ? 0 : iy + 1;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); const a = L.a;
  const a0 = a[iy * P + ix], b0 = a[iy * P + jx], c0 = a[jy * P + ix], d0 = a[jy * P + jx];
  return a0 + (b0 - a0) * u + (c0 - a0) * v + (a0 - b0 - c0 + d0) * u * v;
}
function fb(S, u, v) { let s = 0, a = 1, t = 0; for (let i = 0; i < S.length; i++) { s += a * tv(S[i], u * S[i].P, v * S[i].P); t += a; a *= 0.5; } return s / t; }
// voronoi con repetición: f1, f2 (distancias en celdas), id aleatorio de la celda más cercana
function vor(u, v, P, s, o) {
  const x = u * P, y = v * P; const ix = Math.floor(x), iy = Math.floor(y); let f1 = 9, f2 = 9, id = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = ix + dx, cy = iy + dy; const wx = ((cx % P) + P) % P, wy = ((cy % P) + P) % P;
    const px = cx + hh(wx, wy, s), py = cy + hh(wx, wy, s + 77); const d = (px - x) * (px - x) + (py - y) * (py - y);
    if (d < f1) { f2 = f1; f1 = d; id = hh(wx, wy, s + 13); } else if (d < f2) f2 = d;
  }
  o.f1 = Math.sqrt(f1); o.f2 = Math.sqrt(f2); o.id = id;
}

// ----- generadores: campo(u, v, c) rellena c.r c.g c.b (albedo), c.h (altura), c.ao, c.ro (rugosidad), c.me (metal) -----
const GEN = {};
// arena de desierto: granos finos, rizos de viento, guijarros
GEN.arena = () => {
  const S1 = rets([4, 8, 16, 32, 64], 101), Sr = rets([3, 6], 102), Lg = ret(512, 103), Lg2 = ret(256, 104), Ssal = rets([3, 6], 106), o = {}, o5 = { id: 0.5 };
  return (u, v, c) => {
    const big = fb(S1, u, v), warp = fb(Sr, u, v);
    const rip = Math.sin((v * 12 + (big - 0.5) * 2.4 + warp * 4) * TAU) * 0.5 + 0.5;
    const g = tv(Lg, u * 512, v * 512), g2 = tv(Lg2, u * 256, v * 256);
    vor(u, v, 26, 105, o); const pe = o.id > 0.7 ? ss(0.36, 0.1, o.f1) : 0;
    const l = 0.5 + (big - 0.5) * 0.36 + (g - 0.5) * 0.2 + (g2 - 0.5) * 0.1 + (rip - 0.5) * 0.07 - pe * 0.1 * (o.id - 0.5);
    // costra de sal: placas claras con grietas poligonales y borde levantado
    const sm_ = ss(0.62, 0.7, fb(Ssal, u + 0.2, v)); let sal = 0, sk = 1;
    if (sm_ > 0) { vor(u, v, 14, 107, o5); sk = ss(0.0, 0.07, o5.f2 - o5.f1); sal = sm_ * (0.75 + 0.25 * o5.id); }
    const lc = l * (1 - sal * 0.35) + sal * (0.58 + (g - 0.5) * 0.2) * (0.75 + 0.25 * sk);
    c.r = lc * (1.06 - sal * 0.1); c.g = lc * (1 - sal * 0.04); c.b = lc * (0.9 + sal * 0.12); c.h = 0.5 + (big - 0.5) * 0.3 + (rip - 0.5) * 0.2 + (g - 0.5) * 0.1 + pe * 0.3 + sal * (0.12 + 0.1 * (o5.id - 0.5)) - sal * (1 - sk) * 0.4;
    c.ao = 0.75 + 0.25 * c.h - sal * (1 - sk) * 0.3; c.ro = 0.95 - sal * 0.2; c.me = 0;
  };
};
// tierra seca agrietada (placas con grietas de desecación)
GEN.tierra = () => {
  const S1 = rets([3, 6, 12, 24, 48], 111), Lg = ret(384, 112), o = {}, o2 = {};
  return (u, v, c) => {
    const big = fb(S1, u, v), g = tv(Lg, u * 384, v * 384);
    vor(u, v, 7, 113, o); const w = ss(0.0, 0.085, o.f2 - o.f1); vor(u, v, 15, 114, o2); const w2 = ss(0.0, 0.05, o2.f2 - o2.f1);
    const plate = 0.84 + 0.16 * w, plate2 = 0.92 + 0.08 * w2;
    const dome = ss(0.55, 0.0, o.f1) * 0.15; const curl = (o.id - 0.5) * 0.12;
    const l = (0.5 + (big - 0.5) * 0.3 + (g - 0.5) * 0.2 + curl) * plate * plate2;
    c.r = l * 1.05; c.g = l * 0.97; c.b = l * 0.86; c.h = 0.55 + dome + (g - 0.5) * 0.08 - (1 - w) * 0.4 - (1 - w2) * 0.12;
    c.ao = 0.5 + 0.5 * (w * 0.7 + 0.3 * w2); c.ro = 0.96; c.me = 0;
  };
};
// grava: piedras redondeadas sobre arena
GEN.grava = () => {
  const S1 = rets([4, 8, 16, 32], 121), Lg = ret(384, 122), o = {}, o2 = {};
  return (u, v, c) => {
    const big = fb(S1, u, v), g = tv(Lg, u * 384, v * 384);
    vor(u, v, 22, 123, o); vor(u, v, 46, 124, o2);
    const cov1 = o.id > 0.12 ? ss(0.62, 0.22, o.f1) : 0; const cov2 = o2.id > 0.35 ? ss(0.55, 0.2, o2.f1) * 0.7 : 0;
    const sh = Math.max(cov1 * (0.55 + 0.45 * o.id), cov2 * (0.5 + 0.3 * o2.id));
    const tone = cov1 > cov2 ? o.id : o2.id; const sand = 0.5 + (big - 0.5) * 0.2 + (g - 0.5) * 0.18;
    const stone = 0.32 + 0.4 * tone + (g - 0.5) * 0.14; const m = ss(0.05, 0.45, sh);
    const l = sand * (1 - m) + stone * m; const edge = ss(0.7, 0.1, Math.max(cov1, cov2));
    const ll = l * (1 - 0.35 * edge * (1 - m));
    c.r = ll * (1 + 0.05 * (tone - 0.5)); c.g = ll * 0.98; c.b = ll * (0.9 - 0.08 * (tone - 0.5)); c.h = 0.35 + sh * 0.6 + (g - 0.5) * 0.06;
    c.ao = 0.45 + 0.55 * ss(0.0, 0.5, sh + 0.2 * (1 - edge)); c.ro = 0.9 - 0.15 * m; c.me = 0;
  };
};
// roca: estratos con salientes, fracturas angulosas, vetas, manchas verdes de cobre y óxido
GEN.roca = () => {
  const Sw = rets([3, 6, 12], 131), S1 = rets([3, 6, 12, 24, 48], 132), Lg = ret(512, 133), Lg2 = ret(256, 134), Sm = rets([5, 10, 20], 135), So = rets([4, 9], 136), Sv = rets([4, 8, 16], 137), Sq = rets([2, 4], 140), o = {}, o2 = {};
  return (u, v, c) => {
    const warp = fb(Sw, u, v) - 0.5, big = fb(S1, v + 0.3, u), g = tv(Lg, u * 512, v * 512), g2 = tv(Lg2, u * 256, v * 256);
    const band = v * 7 + warp * 1.8; const fl = Math.floor(band), fr = band - fl; const id = hh(((fl % 7) + 7) % 7, 3, 9);
    const ledge = ss(0, 0.18, fr) * (1 - 0.4 * fr); const layerT = 0.4 + id * 0.2;
    vor(u + warp * 0.05, v, 5, 138, o); const cr1 = ss(0.0, 0.05, o.f2 - o.f1); vor(u, v + warp * 0.05, 12, 139, o2); const cr2 = ss(0.0, 0.035, o2.f2 - o2.f1);
    const rid = Math.pow(1 - Math.abs(2 * fb(Sv, u, v) - 1), 22);
    const stn = ss(0.63, 0.75, fb(Sm, u, v)) * (0.55 + 0.45 * g), ox = ss(0.6, 0.73, fb(So, u, v));
    const rm_ = ss(0.42, 0.7, fb(Sq, u + 0.4, v)); let rill = 0; if (rm_ > 0) { const sr = Math.sin((u * 44 + warp * 7 + big * 3) * TAU * 0.5); rill = sr * sr * rm_; } // surcos de escorrentía
    let l = layerT + (big - 0.5) * 0.2 + (g - 0.5) * 0.2 + (g2 - 0.5) * 0.08 - (1 - cr1) * 0.28 - (1 - cr2) * 0.12 + rid * 0.12 - rill * 0.1;
    let r = l * (1.0 + (id - 0.5) * 0.18) * (1 - 0.55 * stn + 0.22 * ox), gg = l * (1 + 0.38 * stn - 0.06 * ox), b = l * (0.96 - (id - 0.5) * 0.1 + 0.18 * stn - 0.3 * ox);
    c.r = r; c.g = gg; c.b = b; c.h = 0.45 + ledge * 0.22 - (1 - cr1) * 0.33 - (1 - cr2) * 0.12 + (g - 0.5) * 0.12 + (g2 - 0.5) * 0.05 - rill * 0.1;
    c.ao = 0.35 + 0.65 * (0.5 * cr1 + 0.3 * cr2 + 0.2 * ss(0, 0.3, fr)) - rill * 0.1; c.ro = 0.92; c.me = 0;
  };
};
// camino de mina: grava compactada, huellas de llantas, charcos secos agrietados, piedras sueltas (u = ancho 9.2 m, v = largo 9.2 m)
GEN.camino = () => {
  const S1 = rets([4, 8, 16, 32], 141), Lg = ret(384, 142), Sp = rets([3, 6], 143), o = {}, o2 = {}, o3 = {}, o4 = {};
  return (u, v, c) => {
    const x = (u - 0.5) * 9.2, ax = Math.abs(x); const big = fb(S1, u, v), g = tv(Lg, u * 384, v * 384);
    const rut = Math.exp(-Math.pow((ax - 1.15) / 0.36, 2)), edge = ss(3.2, 4.5, ax);
    vor(u, v, 38, 144, o); vor(u, v, 20, 145, o2);
    const stone = (o.id > 0.3 ? ss(0.6, 0.2, o.f1) : 0) * (1 - rut * 0.8) + (o2.id > 0.75 ? ss(0.5, 0.15, o2.f1) * 0.9 : 0) * (0.4 + edge);
    const pud = ss(0.66, 0.74, fb(Sp, u, v)) * ss(3.0, 2.2, ax) * (1 - rut * 0.4); vor(u, v, 11, 146, o3); const pcr = ss(0.0, 0.07, o3.f2 - o3.f1);
    let l = 0.58 + (big - 0.5) * 0.28 + (g - 0.5) * 0.2 - rut * 0.1 + edge * 0.08 + stone * (0.12 + 0.2 * (o.id - 0.5));
    l = l * (1 - pud) + pud * (0.72 + (o3.id - 0.5) * 0.14) * (0.7 + 0.3 * pcr);
    let ph = 0; if (ax < 3.6) { const gx = u * 6, gy = v * 6, ix = Math.floor(gx), iy = Math.floor(gy); if (hh(ix, iy, 147) > 0.72) { const rr = Math.hypot(gx - ix - 0.3 - 0.4 * hh(ix, iy, 148), gy - iy - 0.3 - 0.4 * hh(ix, iy, 149)) + (g - 0.5) * 0.06; ph = ss(0.26, 0.1, rr); const rim = ss(0.36, 0.26, rr) * (1 - ph); l = l * (1 - ph * 0.28) + rim * 0.07; } } // baches con borde de grava suelta
    c.r = l * 1.0; c.g = l * 0.92; c.b = l * 0.8; c.h = 0.4 + stone * 0.5 + (g - 0.5) * 0.08 - rut * 0.15 + pud * 0.1 - pud * (1 - pcr) * 0.3 - ph * 0.4;
    c.ao = 0.5 + 0.5 * cl(c.h * 1.2) - ph * 0.2; c.ro = 0.95 - rut * 0.15 - pud * 0.1; c.me = 0;
  };
};
// asfalto desgastado con agregado, huellas, grietas, manchas de aceite, líneas laterales blancas y raya central amarilla discontinua
GEN.asfalto = () => {
  const S1 = rets([4, 8, 16, 32], 151), Lg = ret(512, 152), Ls = ret(256, 153), Lw = ret(128, 154), Sc = rets([6, 12, 24], 155), So = rets([3, 6], 156), o = {}, o4 = {};
  return (u, v, c) => {
    const x = (u - 0.5) * 9.2, ax = Math.abs(x); const big = fb(S1, u, v), g = tv(Lg, u * 512, v * 512), g2 = tv(Ls, u * 256, v * 256);
    vor(u, v, 90, 157, o); const agg = ss(0.5, 0.15, o.f1) * (0.4 + 0.6 * o.id);
    const crack = Math.pow(1 - Math.abs(2 * fb(Sc, u, v) - 1), 24), oil = ss(0.7, 0.8, fb(So, u, v)) * ss(2.8, 1.0, ax);
    const rut = Math.exp(-Math.pow((ax - 1.2) / 0.4, 2));
    let pt = 0, pe2 = 0, ph = 0, rim = 0;
    if (ax < 3.1) { // parche rectangular de reparación (más negro y liso, con sello de grieta en el borde) y baches
      const cu = Math.floor(u * 3), cv = Math.floor(v * 5); const hp = hh(cu, cv, 160);
      if (hp < 0.42) { const x0 = (cu + 0.12 + 0.2 * hh(cu, cv, 161)) / 3, x1 = (cu + 0.62 + 0.3 * hh(cu, cv, 162)) / 3, y0 = (cv + 0.1 + 0.2 * hh(cu, cv, 163)) / 5, y1 = (cv + 0.55 + 0.3 * hh(cu, cv, 164)) / 5;
        const dx = Math.min(u - x0, x1 - u) * 9.2, dy = Math.min(v - y0, y1 - v) * 9.2; const d = Math.min(dx, dy); pt = ss(0.0, 0.03, d); pe2 = ss(0.07, 0.0, Math.abs(d)); }
      const gx = u * 6, gy = v * 6, ix = Math.floor(gx), iy = Math.floor(gy); if (hh(ix, iy, 165) > 0.7) { const rr = Math.hypot(gx - ix - 0.3 - 0.4 * hh(ix, iy, 166), gy - iy - 0.3 - 0.4 * hh(ix, iy, 167)) + (g - 0.5) * 0.05; ph = ss(0.26, 0.1, rr); rim = ss(0.28, 0.2, rr) * (1 - ph); }
    }
    let l = 0.27 + (big - 0.5) * 0.06 + (g - 0.5) * 0.08 + (g2 - 0.5) * 0.04 + agg * 0.05 - rut * 0.02 - oil * 0.05 - crack * 0.09;
    l = l * (1 - pt * 0.3) - pe2 * 0.07 * pt + rim * 0.05 + ph * (0.37 + (g - 0.5) * 0.25 - l) * 0.85;
    let r = l * 1.03, gg = l, b = l * 1.05; let rough = 0.88 - rut * 0.3 - oil * 0.15 - pt * 0.14 + ph * 0.08; let paint = 0;
    if (ax > 3.62) { const t = ss(3.62, 3.95, ax); r += (0.42 - r) * t * 0.7; gg += (0.37 - gg) * t * 0.7; b += (0.31 - b) * t * 0.7; r += g * 0.03 * t; rough = 0.95; }
    const gast = (0.62 + 0.38 * tv(Lw, u * 128, v * 128)) * (0.8 + 0.2 * ss(0.3, 0.5, tv(Lg, u * 512, v * 512)));
    if (Math.abs(ax - 3.2) < 0.115 && ax < 3.62) { const a = gast * 0.93; r += (0.9 - r) * a; gg += (0.9 - gg) * a; b += (0.86 - b) * a; paint = a; rough = 0.7; }
    if (ax < 0.14 && v < 0.356) { const a = gast * 0.95; r += (0.95 - r) * a; gg += (0.76 - gg) * a; b += (0.2 - b) * a; paint = a; rough = 0.7; }
    c.r = Math.pow(cl(r), 0.95); c.g = Math.pow(cl(gg), 0.95); c.b = Math.pow(cl(b), 0.95); c.h = 0.5 + (g - 0.5) * 0.14 + agg * (0.3 - pt * 0.18) - crack * 0.35 - rut * 0.04 + paint * 0.05 + pt * 0.05 - pe2 * pt * 0.15 - ph * 0.45 + rim * 0.1;
    c.ao = 0.55 + 0.45 * (1 - crack) * (0.7 + 0.3 * cl(agg + 0.6)) - ph * 0.3; c.ro = rough; c.me = 0;
  };
};
// roca mineralizada: vetas de calcopirita, malaquita botroidal, azurita, óxido y cristales
function mineralBase() {
  const N = { S: rets([3, 6, 12, 24], 31), Sv: rets([4, 8, 16, 32], 32), Sv2: rets([6, 12, 24, 48], 33), Sm: rets([4, 8, 16], 34), Sa: rets([5, 10], 35), So: rets([3, 7], 36), Lg: ret(512, 37), Lg2: ret(256, 38), Lb: ret(28, 39), Lb2: ret(56, 40), Lc: ret(512, 41), o: {} };
  return (u, v, c) => {
    const g1 = fb(N.S, u, v), gr = tv(N.Lg, u * 512, v * 512), g2 = tv(N.Lg2, u * 256, v * 256);
    const vein = Math.pow(1 - Math.abs(2 * fb(N.Sv, u, v) - 1), 46), vein2 = Math.pow(1 - Math.abs(2 * fb(N.Sv2, v, u) - 1), 90); const brass = cl(vein * 1.4 + vein2 * 1.1);
    const mal = ss(0.62, 0.72, fb(N.Sm, u, v)); const bub = tv(N.Lb, u * 28, v * 28), bub2 = tv(N.Lb2, u * 56, v * 56);
    const bo = mal * (0.35 + 0.65 * ss(0.3, 0.72, bub * 0.6 + bub2 * 0.4)); const az = ss(0.76, 0.82, fb(N.Sa, u + 0.3, v)) * (0.4 + 0.6 * bub2); const ox = ss(0.6, 0.72, fb(N.So, u, v));
    const cr = tv(N.Lc, u * 512, v * 512) > 0.985 ? 1 : 0; vor(u, v, 6, 42, N.o); const fr = ss(0.0, 0.04, N.o.f2 - N.o.f1);
    const l = 0.34 + (g1 - 0.5) * 0.34 + (gr - 0.5) * 0.16 + (g2 - 0.5) * 0.06 - (1 - fr) * 0.12;
    let r = l * 1.15, g = l * 0.95, b = l * 0.82;
    const mx = (R, G, B, a) => { r += (R - r) * a; g += (G - g) * a; b += (B - b) * a; };
    mx(0.62, 0.27, 0.1, ox * 0.7); mx(0.07 + 0.3 * bub2, 0.5 + 0.35 * bub, 0.34 + 0.25 * bub, cl(bo * 1.2)); mx(0.06, 0.24 + 0.1 * bub, 0.7, az * 0.9); mx(0.93, 0.64 + 0.15 * gr, 0.24, cl(brass)); mx(0.96, 0.98, 0.9, cr * 0.9);
    const lum = 0.3 * r + 0.59 * g + 0.11 * b, sat = 0.55 + 0.45 * cl(brass); r = lum + (r - lum) * sat; g = lum + (g - lum) * sat; b = lum + (b - lum) * sat; // base mate: el color fuerte queda en las vetas
    c.r = Math.pow(cl(r), 0.95); c.g = Math.pow(cl(g), 0.95); c.b = Math.pow(cl(b), 0.95);
    c.h = 0.45 + (gr - 0.5) * 0.18 + bo * 0.3 * (0.5 + bub2) + brass * 0.1 - (1 - fr) * 0.25;
    c.ao = 0.4 + 0.6 * fr; c.ro = cl(0.92 - bo * 0.15 - brass * 0.45 - cr * 0.4 + (gr - 0.5) * 0.15); c.me = cl(brass * 0.85 + cr * 0.3 + bo * 0.06 + az * 0.05);
  };
}
GEN.mineral = mineralBase;
// concentrado de cobre: azul-verdoso metálico con granos brillantes
GEN.concentrado = () => {
  const S = rets([4, 8, 16, 32], 51), Lg = ret(256, 52), Lc = ret(512, 53), Lb = ret(64, 54), o = {};
  return (u, v, c) => {
    const g = fb(S, u, v), gr = tv(Lg, u * 256, v * 256), bb = tv(Lb, u * 64, v * 64), cr = tv(Lc, u * 512, v * 512) > 0.94 ? 1 : 0;
    vor(u, v, 40, 55, o); const grano = ss(0.55, 0.15, o.f1); const t = ss(0.35, 0.7, bb); const l = 0.3 + (g - 0.5) * 0.3 + (gr - 0.5) * 0.28 + (o.id - 0.5) * 0.22 * grano;
    let r = l * 0.42 + t * 0.03, gg = l * 0.98 + t * 0.12, b = l * 1.05 + t * 0.1; r += (0.9 - r) * cr; gg += (1 - gg) * cr; b += (0.97 - b) * cr;
    c.r = cl(r); c.g = cl(gg); c.b = cl(b); c.h = 0.4 + grano * 0.5 + (gr - 0.5) * 0.1 + cr * 0.1; c.ao = 0.45 + 0.55 * grano + 0.1; c.ro = cl(0.42 + (gr - 0.5) * 0.3 - cr * 0.3); c.me = cl(0.78 + (gr - 0.5) * 0.2);
  };
};

// ----- ejecución por filas -----
export const TAM = { arena: [1024, 512], tierra: [1024, 512], grava: [1024, 512], roca: [1024, 512], camino: [1024, 512], asfalto: [1024, 512], mineral: [1024, 512], concentrado: [512, 256] };
export function preparar(kind, factor) {
  const t = TAM[kind]; const w = Math.max(128, (t[0] * factor) | 0), w2 = Math.max(64, (t[1] * factor) | 0);
  return { kind, w, h: w, w2, h2: w2, campo: GEN[kind](), A: new Uint8ClampedArray(w * w * 4), B: new Uint8ClampedArray(w2 * w2 * 4), c: {} };
}
export function filas(p, y0, y1) {
  const { w, c, campo, A } = p;
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
    campo((x + 0.5) / w, (y + 0.5) / p.h, c); const k = (y * w + x) * 4;
    A[k] = c.r * 255; A[k + 1] = c.g * 255; A[k + 2] = c.b * 255; A[k + 3] = c.h * 255;
  }
}
export function filasB(p, y0, y1) {
  const { w2, c, campo, B } = p;
  for (let y = y0; y < y1; y++) for (let x = 0; x < w2; x++) {
    campo((x + 0.5) / w2, (y + 0.5) / p.h2, c); const k = (y * w2 + x) * 4;
    B[k] = c.ao * 255; B[k + 1] = c.ro * 255; B[k + 2] = c.me * 255; B[k + 3] = 255;
  }
}
// mapa de normales (espacio tangente) derivado del canal de altura (alfa de A), con repetición
const FUERZA = { arena: 2.2, tierra: 2.8, grava: 3.2, roca: 3.2, camino: 3.4, asfalto: 2.4, mineral: 3, concentrado: 3 };
export function normales(p) {
  const { w, A } = p; const N = new Uint8ClampedArray(w * w * 4); const k = (FUERZA[p.kind] || 3) * w / 256;
  const H = (x, y) => A[(((y + w) % w) * w + ((x + w) % w)) * 4 + 3] / 255;
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * k, dy = (H(x, y + 1) - H(x, y - 1)) * k; const il = 1 / Math.sqrt(dx * dx + dy * dy + 1); const i = (y * w + x) * 4;
    N[i] = (-dx * il * 0.5 + 0.5) * 255; N[i + 1] = (dy * il * 0.5 + 0.5) * 255; N[i + 2] = (il * 0.5 + 0.5) * 255; N[i + 3] = 255;
  }
  return N;
}
export function generar(kind, factor) { const p = preparar(kind, factor); filas(p, 0, p.h); filasB(p, 0, p.h2); p.N = normales(p); return p; }

if (typeof WorkerGlobalScope !== 'undefined' && typeof self !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = (e) => {
    const { id, kind, factor } = e.data; const t0 = Date.now();
    try { const p = generar(kind, factor); self.postMessage({ id, kind, w: p.w, h: p.h, w2: p.w2, h2: p.h2, A: p.A.buffer, B: p.B.buffer, N: p.N.buffer, ms: Date.now() - t0 }, [p.A.buffer, p.B.buffer, p.N.buffer]); }
    catch (err) { self.postMessage({ id, kind, error: String(err) }); }
  };
}
