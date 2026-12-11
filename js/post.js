// Post-procesado y gradacion de color de la escena 3D ACUPEX.
// Sin red, sin eval, sin inline: shaders como cadenas (permitido por CSP script-src 'self').
// Cadena (alto):  escena -> RT HalfFloat MSAA x4 (+ profundidad)
//                 -> bloom dual-filter (umbral suave, Karis)
//                 -> grade: aberracion cromatica (destello), DOF sutil, bloom, halo/rayos del sol,
//                    tone mapping ACES, gradacion por capitulo, vineta, grano
//                 -> SMAA (alto) | FXAA (medio) -> pantalla
// Niveles: 'alto' (escritorio) | 'medio' (movil potente) | 'bajo' (1 pasada, MSAA nativo del RT, sin bloom)
//          | 'minimo' (render directo, antialias nativo del contexto) | 'off' (= minimo).
import * as THREE from './vendor/three.module.min.js';
import { FullScreenQuad } from './vendor/postprocessing/Pass.js';
// SMAAPass se carga bajo demanda (solo nivel alto = escritorio): no pesa en movil
let SMAAClase = null;
import { FXAAShader } from './vendor/shaders/FXAAShader.js';
import { clamp, lerp, claves } from './util.js';

const NIVELES = ['minimo', 'bajo', 'medio', 'alto'];
const aNivel = (n) => {
  if (typeof n === 'number') return NIVELES[clamp(Math.round(n), 0, 3)];
  if (n === 'off' || n === 'apagado') return 'minimo';
  return NIVELES.includes(n) ? n : 'medio';
};

// Costo estimado en ms de GPU por cuadro (1920x1080 pr 1, GPU integrada Apple); se afina con medirGPU().
const COSTO_MS = { minimo: 0, bajo: 0.6, medio: 2.2, alto: 5.5 };

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const crearMat = (frag, uniforms, defines, extra) => new THREE.ShaderMaterial(Object.assign({
  vertexShader: VERT, fragmentShader: frag, uniforms, defines: defines || {},
  depthTest: false, depthWrite: false, toneMapped: false,
}, extra || {}));

// ---------------------------------------------------------------- bloom
const BLOOM_DOWN = /* glsl */`
uniform sampler2D tIn; uniform vec2 uTexel; uniform vec2 uThr; varying vec2 vUv;
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 umbral(vec3 c){
  c = min(c, vec3(2.4)); // tope: un destello especular de vidrio/cromo no puede reventar en una mancha blanca
  float br = max(c.r, max(c.g, c.b)); float knee = uThr.y;
  float rq = clamp(br - uThr.x + knee, 0.0, 2.0 * knee); rq = rq * rq / (4.0 * knee + 1e-4);
  return c * (max(rq, br - uThr.x) / max(br, 1e-4));
}
void main(){
  #ifdef PRE
    vec3 a = umbral(texture2D(tIn, vUv + uTexel * vec2(-1.0, -1.0)).rgb);
    vec3 b = umbral(texture2D(tIn, vUv + uTexel * vec2( 1.0, -1.0)).rgb);
    vec3 c = umbral(texture2D(tIn, vUv + uTexel * vec2(-1.0,  1.0)).rgb);
    vec3 d = umbral(texture2D(tIn, vUv + uTexel * vec2( 1.0,  1.0)).rgb);
    float wa = 1.0 / (1.0 + luma(a)), wb = 1.0 / (1.0 + luma(b)), wc = 1.0 / (1.0 + luma(c)), wd = 1.0 / (1.0 + luma(d));
    gl_FragColor = vec4((a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd), 1.0);
  #else
    vec3 s = texture2D(tIn, vUv).rgb * 4.0;
    s += texture2D(tIn, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
    s += texture2D(tIn, vUv + uTexel * vec2( 1.0, -1.0)).rgb;
    s += texture2D(tIn, vUv + uTexel * vec2(-1.0,  1.0)).rgb;
    s += texture2D(tIn, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
    gl_FragColor = vec4(s / 8.0, 1.0);
  #endif
}`;
const BLOOM_UP = /* glsl */`
uniform sampler2D tIn; uniform vec2 uTexel; uniform float uW; varying vec2 vUv;
void main(){
  vec3 s = texture2D(tIn, vUv).rgb * 4.0;
  s += texture2D(tIn, vUv + uTexel * vec2(-1.0, 0.0)).rgb * 2.0;
  s += texture2D(tIn, vUv + uTexel * vec2( 1.0, 0.0)).rgb * 2.0;
  s += texture2D(tIn, vUv + uTexel * vec2(0.0, -1.0)).rgb * 2.0;
  s += texture2D(tIn, vUv + uTexel * vec2(0.0,  1.0)).rgb * 2.0;
  s += texture2D(tIn, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  s += texture2D(tIn, vUv + uTexel * vec2( 1.0, -1.0)).rgb;
  s += texture2D(tIn, vUv + uTexel * vec2(-1.0,  1.0)).rgb;
  s += texture2D(tIn, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
  gl_FragColor = vec4(s / 16.0 * uW, 1.0);
}`;

const VZ = /* glsl */`
uniform vec2 uCam;
float vz(float d){ return (uCam.x * uCam.y) / ((uCam.y - uCam.x) * d - uCam.y); }`;

// AO de pantalla (estilo Alchemy) a media resolucion; normal por derivadas de la posicion de vista
const AO_FRAG = /* glsl */`
uniform sampler2D tDepth; uniform vec4 uP; uniform float uRad; uniform vec2 uRes; uniform float uInt; varying vec2 vUv;
${VZ}
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
vec3 pos(vec2 uv, float d){ float z = vz(d); vec2 n = uv * 2.0 - 1.0; return vec3(-z * (n.x + uP.z) / uP.x, -z * (n.y + uP.w) / uP.y, z); }
void main(){
  float d = texture2D(tDepth, vUv).r;
  if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }
  vec3 P = pos(vUv, d);
  vec3 n = normalize(cross(dFdx(P), dFdy(P))); if (n.z < 0.0) n = -n;
  float rpx = min(uRad * uP.y / (-P.z) * 0.5 * uRes.y, 56.0);
  float a0 = ign(gl_FragCoord.xy) * 6.2831853; float occ = 0.0;
  for (int i = 0; i < SAMP; i++) {
    float f = (float(i) + 0.5) / float(SAMP); float a = a0 + float(i) * 2.39996;
    vec2 uv2 = vUv + vec2(cos(a), sin(a)) * f * rpx / uRes;
    vec3 v = pos(uv2, texture2D(tDepth, uv2).r) - P; float vv = dot(v, v);
    occ += max(0.0, dot(v, n) - 0.03 - 0.006 * (-P.z)) / (vv + 0.02) * (1.0 - smoothstep(uRad, uRad * 2.0, sqrt(vv)));
  }
  float ao = clamp(1.0 - occ * uRad * uInt / float(SAMP), 0.0, 1.0); ao = mix(1.0, ao, smoothstep(0.12, 0.45, abs(n.z)));
  gl_FragColor = vec4(vec3(pow(ao, 1.4)), 1.0);
}`;
const AO_BLUR = /* glsl */`
uniform sampler2D tIn; uniform sampler2D tDepth; uniform vec2 uDir; varying vec2 vUv;
${VZ}
void main(){
  float zc = vz(texture2D(tDepth, vUv).r); float acc = 0.0, ws = 0.0;
  for (int i = -3; i <= 3; i++) {
    vec2 uv = vUv + uDir * float(i); float zi = vz(texture2D(tDepth, uv).r);
    float w = exp(-float(i * i) / 5.0) * exp(-abs(zi - zc) / (0.03 * abs(zc) + 0.05));
    acc += texture2D(tIn, uv).r * w; ws += w;
  }
  gl_FragColor = vec4(vec3(acc / max(ws, 1e-4)), 1.0);
}`;
// distancia de enfoque suavizada en el tiempo (RT 1x1, sin lecturas a CPU)
const FOCUS_FRAG = /* glsl */`
uniform sampler2D tDepth; uniform sampler2D tPrev; uniform vec2 uUV; uniform float uInit; varying vec2 vUv;
${VZ}
void main(){
  float acc = 0.0, ws = 0.0;
  for (int i = 0; i < 5; i++) {
    vec2 o = i == 0 ? vec2(0.0) : (i == 1 ? vec2(0.02, 0.0) : (i == 2 ? vec2(-0.02, 0.0) : (i == 3 ? vec2(0.0, 0.02) : vec2(0.0, -0.02))));
    float d = texture2D(tDepth, uUV + o).r;
    if (d < 0.99999) { acc += -vz(d); ws += 1.0; }
  }
  float z = ws > 0.0 ? acc / ws : 250.0; float pr = texture2D(tPrev, vec2(0.5)).r;
  gl_FragColor = vec4(uInit > 0.5 ? z : mix(z, pr, 0.93), 0.0, 0.0, 1.0);
}`;
// TAA ligero: reproyeccion de camara + recorte de vecindario (varianza)
const TAA_FRAG = /* glsl */`
uniform sampler2D tCur; uniform sampler2D tHist; uniform sampler2D tDepth; uniform mat4 uReproj; uniform vec2 uTexel; uniform float uReset; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tCur, vUv).rgb;
  float d = texture2D(tDepth, vUv).r;
  vec4 pp = uReproj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vec2 puv = pp.xy / pp.w * 0.5 + 0.5;
  vec3 m1 = c, m2 = c * c, mn = c, mx = c;
  for (int i = 0; i < 8; i++) {
    vec2 o = i == 0 ? vec2(-1.0, -1.0) : (i == 1 ? vec2(0.0, -1.0) : (i == 2 ? vec2(1.0, -1.0) : (i == 3 ? vec2(-1.0, 0.0) : (i == 4 ? vec2(1.0, 0.0) : (i == 5 ? vec2(-1.0, 1.0) : (i == 6 ? vec2(0.0, 1.0) : vec2(1.0, 1.0)))))));
    vec3 s = texture2D(tCur, vUv + o * uTexel).rgb; m1 += s; m2 += s * s; mn = min(mn, s); mx = max(mx, s);
  }
  m1 /= 9.0; vec3 sg = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));
  vec3 lo = clamp(m1 - 1.4 * sg, mn, m1), hi = clamp(m1 + 1.4 * sg, m1, mx);
  vec3 h = clamp(texture2D(tHist, puv).rgb, lo, hi);
  float ok = (puv.x >= 0.0 && puv.x <= 1.0 && puv.y >= 0.0 && puv.y <= 1.0) ? 1.0 - uReset : 0.0;
  float vel = length((puv - vUv) / uTexel);
  float a = mix(0.12, 0.6, clamp(vel / 5.0, 0.0, 1.0));
  gl_FragColor = vec4(mix(c, h, ok * (1.0 - a)), 1.0);
}`;

// ---------------------------------------------------------------- grade final
const GRADE = /* glsl */`
uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tBloomQ; uniform sampler2D tDepth; uniform sampler2D tAO; uniform sampler2D tFocus;
uniform float uBloom; uniform float uTime; uniform float uAspect;
uniform vec2 uSun; uniform float uSunVis; uniform vec3 uSunCol; uniform float uRay;
uniform float uVig; uniform float uGrain; uniform float uCA; uniform float uSat; uniform float uCon;
uniform vec3 uSombra; uniform vec3 uLuz; uniform vec3 uGanancia;
uniform float uFoco; uniform float uFocoMan; uniform float uDof; uniform vec2 uTexel; uniform float uAO;
uniform float uStreak; uniform float uMB; uniform mat4 uReproj;
uniform float uCurva; uniform float uNegro; uniform float uCobre; uniform float uHaze;
varying vec2 vUv;
${VZ}
#define toneMappingExposure uExp
#include <tonemapping_pars_fragment>
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 aSRGB(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
#ifdef DOF
float cocDe(float d){ float z = d >= 0.99999 ? uCam.y : -vz(d); float zf = uFocoMan > 0.5 ? uFoco : texture2D(tFocus, vec2(0.5)).r; return clamp(uDof * abs(z - zf) / max(z, 1.0) * uTexel.y * 1080.0 - 0.3, 0.0, 4.5); }
#endif
void main(){
  vec2 uv = vUv;
  #ifdef DEPTH
    if (uHaze > 0.001) {
      float d0 = texture2D(tDepth, uv).r; float z0 = d0 >= 0.99999 ? uCam.y : -vz(d0);
      float lej = smoothstep(90.0, 320.0, z0) * (1.0 - smoothstep(0.62, 0.9, uv.y));
      uv.x += sin(uv.y * 260.0 + uTime * 1.7) * 0.0007 * uHaze * lej * (0.6 + 0.4 * sin(uv.y * 41.0 - uTime * 0.9));
    }
  #endif
  vec3 hdr;
  #ifdef CA
    if (uCA > 0.0004) {
      vec2 o = (uv - 0.5) * uCA;
      hdr = vec3(texture2D(tScene, uv + o).r, texture2D(tScene, uv).g, texture2D(tScene, uv - o).b);
    } else hdr = texture2D(tScene, uv).rgb;
  #else
    hdr = texture2D(tScene, uv).rgb;
  #endif
  float d = 1.0;
  #ifdef DEPTH
    d = texture2D(tDepth, uv).r;
  #endif
  #ifdef MB
    if (uMB > 0.0) {
      vec4 pp = uReproj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vec2 pv = (uv - (pp.xy / pp.w * 0.5 + 0.5)) * uMB; float L = length(pv);
      if (L > 0.0006) {
        pv *= min(1.0, 0.018 / L); vec3 a = hdr;
        for (int i = 1; i < 7; i++) { float t = float(i) / 6.0 - 0.5; a += texture2D(tScene, uv + pv * t).rgb; }
        hdr = a / 7.0;
      }
    }
  #endif
  #ifdef DOF
    if (uDof > 0.01) {
      float coc = cocDe(d);
      if (coc > 0.2) {
        vec3 acc = hdr; float wsum = 1.0; float ph = hash(gl_FragCoord.xy) * 6.2831;
        for (int i = 0; i < 12; i++) {
          float a = ph + float(i) * 2.39996; float r = sqrt((float(i) + 0.5) / 12.0) * coc;
          vec2 q = uv + vec2(cos(a), sin(a)) * r * uTexel;
          vec3 s = texture2D(tScene, q).rgb; float cs = cocDe(texture2D(tDepth, q).r);
          float w = smoothstep(r * 0.5, r + 0.01, cs + 0.25) / (1.0 + lum(s));
          acc += s * w; wsum += w;
        }
        hdr = mix(hdr, acc / wsum, smoothstep(0.2, 0.9, coc));
      }
    }
  #endif
  #ifdef AO
    {
      float ao = texture2D(tAO, uv).r;
      float zA = d >= 0.99999 ? uCam.y : -vz(d); hdr *= mix(1.0, ao, uAO * (1.0 - smoothstep(1.2, 3.5, lum(hdr))) * (1.0 - smoothstep(90.0, 220.0, zA)));
    }
  #endif
  #ifdef BLOOM
    hdr += texture2D(tBloom, uv).rgb * uBloom;
  #endif
  #ifdef FLARE
    {
      vec3 st = vec3(0.0);
      for (int i = -6; i <= 6; i++) st += texture2D(tBloomQ, uv + vec2(float(i) * 0.012, 0.0)).rgb * exp(-float(i * i) / 18.0);
      hdr += st * vec3(0.45, 0.70, 1.0) * uStreak * 0.16;
    }
  #endif
  #ifdef SOL
    if (uSunVis > 0.002 && uRay > 0.0) {
      vec2 dv = uv - uSun; dv.x *= uAspect; float r = length(dv); float ang = atan(dv.y, dv.x);
      float halo = 0.60 * exp(-r * r * 22.0) + 0.20 * exp(-r * 3.4) + 0.05 * exp(-r * 0.9);
      float haz = pow(0.5 + 0.5 * sin(ang * 9.0 + sin(ang * 17.0 + uTime * 0.05) * 1.7), 3.0) * exp(-r * 2.4) * 0.55;
      float cielo = smoothstep(0.99985, 0.99999, d);
      float oc = mix(0.30, 1.0, cielo);
      #ifndef DEPTH
        oc = 0.7;
      #endif
      hdr += uSunCol * (halo + haz * mix(0.5, 1.0, cielo)) * uRay * uSunVis * oc;
    }
  #endif
  vec3 c = ACESFilmicToneMapping(hdr);
  c = aSRGB(c);
  float l = lum(c);
  c = mix(vec3(l), c, uSat);
  // cobre: realza la saturacion de naranjas/rojizos
  {
    float rb = c.r - c.b; float hh = (c.g - c.b) / max(rb, 1e-3);
    float wC = smoothstep(0.04, 0.25, rb) * (1.0 - smoothstep(0.0, 1.0, abs(hh - 0.42) / 0.42));
    c = mix(vec3(lum(c)), c, 1.0 + uCobre * wC);
  }
  c = (c - 0.5) * uCon + 0.5;
  c = mix(c, c * c * (3.0 - 2.0 * c), uCurva);          // curva en S
  c = c * (1.0 - uNegro) + uNegro;                      // negros elevados
  l = lum(c);
  c += uSombra * (1.0 - smoothstep(0.0, 0.55, l));
  c = mix(c, c * uLuz, smoothstep(0.35, 1.0, l));
  c *= uGanancia;
  vec2 q = (uv - 0.5) * vec2(uAspect, 1.0);
  c *= 1.0 - uVig * smoothstep(0.30, 1.05, length(q));
  float g = hash(gl_FragCoord.xy + floor(uTime * 24.0) * vec2(37.0, 17.0)) + hash(gl_FragCoord.yx * 1.37 + floor(uTime * 24.0) * 11.0) - 1.0;
  c += g * uGrain * (1.0 - abs(l - 0.5) * 1.1);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

const COPIA_FXAA = FXAAShader;

// Gradacion por progreso p de la historia (0..1), alineada con los claves de cielo de escena.js:
// 0 amanecer cálido (mina) · .2 mañana/voladura · .36 mediodía (camino) · .5 tarde dorada · .6 atardecer · .74 noche azul (planta) · 1 final cobrizo
// valores: [bloom, umbral, sat, contraste, vineta, rayos, sombraRGB, luzRGB(mult), gananciaRGB, ca-base]
const KB = [[0, 0.085], [0.2, 0.07], [0.36, 0.06], [0.5, 0.09], [0.6, 0.11], [0.74, 0.065], [0.9, 0.07], [1, 0.10]];
const KU = [[0, 1.55], [0.36, 1.7], [0.5, 1.45], [0.6, 1.2], [0.74, 1.15], [1, 1.0]];
const KS = [[0, 1.10], [0.2, 1.08], [0.36, 1.04], [0.5, 1.14], [0.6, 1.16], [0.74, 1.08], [1, 1.14]];
const KC = [[0, 1.10], [0.36, 1.09], [0.5, 1.10], [0.6, 1.07], [0.74, 1.08], [1, 1.10]];
const KV = [[0, 0.26], [0.36, 0.18], [0.5, 0.24], [0.6, 0.30], [0.74, 0.36], [1, 0.38]];
const KR = [[0, 0.55], [0.2, 0.50], [0.36, 0.32], [0.5, 0.60], [0.6, 0.75], [0.66, 0.30], [0.74, 0.10], [1, 0.10]];
const KSOM = [[0, [0.006, 0.010, 0.020]], [0.36, [0.012, 0.007, 0.016]], [0.5, [0.010, 0.006, 0.002]], [0.6, [0.014, 0.004, 0.010]], [0.74, [0.004, 0.016, 0.034]], [1, [0.014, 0.010, 0.012]]];
const KLUZ = [[0, [1.03, 1.01, 0.96]], [0.2, [1.02, 1.01, 0.98]], [0.36, [1.04, 1.00, 0.94]], [0.5, [1.10, 1.02, 0.86]], [0.6, [1.12, 0.98, 0.84]], [0.74, [1.03, 0.97, 0.88]], [1, [1.14, 0.98, 0.80]]];
const KGAN = [[0, [1.02, 1.0, 0.97]], [0.36, [1.02, 1.0, 0.96]], [0.5, [1.03, 1.0, 0.96]], [0.6, [1.03, 0.99, 0.97]], [0.74, [1.0, 1.0, 1.04]], [1, [1.04, 0.99, 0.93]]];

const KAO = [[0, 0.85], [0.36, 0.80], [0.6, 0.75], [0.74, 0.65], [1, 0.70]];
const KDOF = [[0, 4.5], [0.2, 4.0], [0.36, 3.0], [0.5, 4.2], [0.6, 4.2], [0.74, 4.5], [1, 3.2]];
const KST = [[0, 0.10], [0.5, 0.18], [0.74, 0.14], [1, 0.18]];
const KCU = [[0, 0.25], [0.36, 0.20], [0.5, 0.32], [0.74, 0.22], [1, 0.32]];
const KCV = [[0, 0.30], [0.5, 0.36], [1, 0.42]];
const KNG = [[0, 0.014], [0.6, 0.018], [0.74, 0.034], [1, 0.022]];
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export function crearPost(renderer, scene, camera, opciones = {}) {
  const o = Object.assign({ calidad: 'alto', ss: 1, PB: 0.185, foco: null, sol: null, dof: true, grano: true, movil: false }, opciones);
  const gl = renderer.getContext();
  const ext = renderer.extensions;
  const hdrOK = !!(ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'));
  const maxMuestras = Math.min(4, renderer.capabilities.maxSamples || 0);

  let nivel = hdrOK ? aNivel(o.calidad) : 'minimo';
  let fallo = false;
  let W = 2, H = 2, PR = 1; // px de canvas
  let rtM = null, escM = 1, mov = false; // rtM: escena a menor resolución, solo mientras la cámara se mueve
  let rtS = null, rtA = null, rtAO = null, rtAOb = null; const mips = []; const rtF = [], rtT = []; let tIdx = 0, reset = true, focoIni = true, frame = 0;
  let ultimoError = '', errores = 0;
  let taaOn = o.taa !== false, mbOn = o.mb !== false;
  const prevVP = new THREE.Matrix4(), curVP = new THREE.Matrix4(), inv = new THREE.Matrix4(), reproj = new THREE.Matrix4(), proj0 = new THREE.Matrix4();
  let smaa = null;
  let p = 0, destello = 0, focoD = 0, tiempo = 0;

  // ---- materiales
  const uGrade = {
    tScene: { value: null }, tBloom: { value: null }, tBloomQ: { value: null }, tDepth: { value: null }, tAO: { value: null }, tFocus: { value: null }, uExp: { value: 1 }, uAO: { value: 0.8 }, uStreak: { value: 0.1 }, uMB: { value: 0 }, uReproj: { value: new THREE.Matrix4() }, uCurva: { value: 0.3 }, uNegro: { value: 0.014 }, uCobre: { value: 0.25 }, uHaze: { value: 0 }, uFocoMan: { value: 0 }, uBloom: { value: 0.08 }, uTime: { value: 0 }, uAspect: { value: 1 },
    uSun: { value: new THREE.Vector2(0.5, 0.5) }, uSunVis: { value: 0 }, uSunCol: { value: new THREE.Color('#ffe0b8') }, uRay: { value: 0.5 },
    uVig: { value: 0.25 }, uGrain: { value: 0.018 }, uCA: { value: 0 }, uSat: { value: 1.08 }, uCon: { value: 1.05 },
    uSombra: { value: new THREE.Vector3() }, uLuz: { value: new THREE.Vector3(1, 1, 1) }, uGanancia: { value: new THREE.Vector3(1, 1, 1) },
    uFoco: { value: 60 }, uDof: { value: 0 }, uTexel: { value: new THREE.Vector2(1, 1) },
  };
  const matGrade = {}; // por nivel: cada uno con sus defines
  const getGrade = (n) => {
    if (matGrade[n]) return matGrade[n];
    const def = {};
    if (n === 'alto') Object.assign(def, { BLOOM: 1, DEPTH: 1, SOL: 1, CA: 1, AO: 1, FLARE: 1, MB: o.mb !== false ? 1 : undefined, DOF: o.dof ? 1 : undefined });
    else if (n === 'medio') Object.assign(def, { BLOOM: 1, DEPTH: 1, SOL: 1, AO: 1 });
    for (const k in def) if (def[k] === undefined) delete def[k];
    return (matGrade[n] = crearMat(GRADE, uGrade, def));
  };
  const uPre = { tIn: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: new THREE.Vector2(1.5, 0.5) } };
  const matPre = crearMat(BLOOM_DOWN, uPre, { PRE: 1 });
  const uDown = { tIn: { value: null }, uTexel: { value: new THREE.Vector2() }, uThr: { value: new THREE.Vector2() } };
  const matDown = crearMat(BLOOM_DOWN, uDown);
  const uUp = { tIn: { value: null }, uTexel: { value: new THREE.Vector2() }, uW: { value: 0.7 } };
  const matUp = crearMat(BLOOM_UP, uUp, {}, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  const uAOu = { tDepth: { value: null }, uCam: { value: new THREE.Vector2(0.5, 3200) }, uP: { value: new THREE.Vector4(1, 1, 0, 0) }, uRad: { value: 1.6 }, uRes: { value: new THREE.Vector2(1, 1) }, uInt: { value: 1.6 } };
  const matAO = {}; const getAO = (n) => matAO[n] || (matAO[n] = crearMat(AO_FRAG, uAOu, { SAMP: n === 'alto' ? 12 : 8 }));
  const uBl = { tIn: { value: null }, tDepth: { value: null }, uDir: { value: new THREE.Vector2() }, uCam: uAOu.uCam };
  const matBlur = crearMat(AO_BLUR, uBl);
  const uFo = { tDepth: { value: null }, tPrev: { value: null }, uUV: { value: new THREE.Vector2(0.5, 0.5) }, uInit: { value: 1 }, uCam: uAOu.uCam };
  const matFoco = crearMat(FOCUS_FRAG, uFo);
  const uTa = { tCur: { value: null }, tHist: { value: null }, tDepth: { value: null }, uReproj: { value: reproj }, uTexel: { value: new THREE.Vector2() }, uReset: { value: 1 } };
  const matTaa = crearMat(TAA_FRAG, uTa);
  uGrade.uCam = uAOu.uCam; uGrade.uReproj = uTa.uReproj;
  const uFx = THREE.UniformsUtils.clone(COPIA_FXAA.uniforms);
  const matFxaa = new THREE.ShaderMaterial({ uniforms: uFx, vertexShader: COPIA_FXAA.vertexShader, fragmentShader: COPIA_FXAA.fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
  const fsq = new FullScreenQuad(matGrade.x);

  // ---- render targets
  const nMips = () => (nivel === 'alto' ? 5 : 4);
  // los puntos (polvo, vapor, halos) miden en píxeles: se achican junto con la escena para no verse más grandes
  const puntos = new Set();
  const escalarPuntos = (f) => { for (const m of puntos) { if (m.isPointsMaterial) m.size *= f; else { const u = m.uniforms; if (u.uScale) u.uScale.value *= f; if (u.uMax) u.uMax.value *= f; } } };
  const liberarMov = () => { if (rtM) { if (rtM.depthTexture) rtM.depthTexture.dispose(); rtM.dispose(); rtM = null; } };
  // los pases muestrean por UV: la escena puede ser más chica que el resto de la cadena sin reasignar nada al empezar o parar
  const armarMov = () => { liberarMov(); if (escM < 1 && rtS) { scene.traverse((n) => { if (n.isPoints) puntos.add(n.material); }); rtM = rtEscena(Math.max(2, Math.round(rtS.width * escM)), Math.max(2, Math.round(rtS.height * escM))); } };
  const liberar = () => {
    liberarMov();
    if (rtS) { if (rtS.depthTexture) rtS.depthTexture.dispose(); rtS.dispose(); rtS = null; }
    if (rtA) { rtA.dispose(); rtA = null; }
    if (rtAO) { rtAO.dispose(); rtAO = null; } if (rtAOb) { rtAOb.dispose(); rtAOb = null; }
    rtF.forEach((r) => r.dispose()); rtF.length = 0; rtT.forEach((r) => r.dispose()); rtT.length = 0;
    mips.forEach((m) => m.dispose()); mips.length = 0;
  };
  function rtEscena(w, h) {
    const opt = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, samples: maxMuestras, generateMipmaps: false };
    if (nivel === 'alto' || nivel === 'medio') { opt.depthTexture = new THREE.DepthTexture(w, h); opt.depthTexture.type = THREE.UnsignedIntType; }
    return new THREE.WebGLRenderTarget(w, h, opt);
  }
  function armar() {
    liberar();
    if (nivel === 'minimo') return;
    const ss = nivel === 'alto' ? clamp(o.ss, 1, 1.5) : 1;
    const sw = Math.max(2, Math.round(W * ss)), sh = Math.max(2, Math.round(H * ss));
    rtS = rtEscena(sw, sh);
    if (nivel === 'alto' || nivel === 'medio') {
      rtA = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
      let bw = sw, bh = sh;
      for (let i = 0; i < nMips(); i++) {
        bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
        mips.push(new THREE.WebGLRenderTarget(bw, bh, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }));
      }
    }
    if (nivel === 'alto' || nivel === 'medio') {
      const aw = Math.max(2, sw >> 1), ah = Math.max(2, sh >> 1);
      const ao = { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false };
      rtAO = new THREE.WebGLRenderTarget(aw, ah, ao); rtAOb = new THREE.WebGLRenderTarget(aw, ah, ao);
      uAOu.uRes.value.set(aw, ah);
    }
    if (nivel === 'alto') {
      if (!smaa) { if (SMAAClase) { smaa = new SMAAClase(); smaa.setSize(W, H); } else import('./vendor/postprocessing/SMAAPass.js').then((m) => { SMAAClase = m.SMAAPass; if (nivel === 'alto' && !smaa) { smaa = new SMAAClase(); smaa.setSize(W, H); reset = true; } }).catch(() => {}); } else smaa.setSize(W, H);
      for (let i = 0; i < 2; i++) {
        rtF.push(new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, generateMipmaps: false }));
        rtT.push(new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false }));
      }
      uTa.uTexel.value.set(1 / W, 1 / H);
    }
    reset = true; focoIni = true;
    uGrade.uTexel.value.set(1 / sw, 1 / sh);
    uFx.resolution.value.set(1 / W, 1 / H);
    armarMov();
  }

  // ---- sol en pantalla
  let luzSol = null; const vS = new THREE.Vector3(), vD = new THREE.Vector3(), vF = new THREE.Vector3();
  function solPantalla() {
    if (!luzSol || !luzSol.parent) { luzSol = null; scene.traverse((n) => { if (!luzSol && n.isDirectionalLight) luzSol = n; }); }
    if (o.sol) vD.copy(o.sol()); else if (luzSol) vD.copy(luzSol.position).sub(luzSol.target.position); else { uGrade.uSunVis.value = 0; return; }
    vD.normalize();
    if (luzSol) uGrade.uSunCol.value.copy(luzSol.color);
    camera.updateMatrixWorld(); camera.getWorldDirection(vF);
    const frente = vD.dot(vF);
    vS.copy(camera.position).addScaledVector(vD, 1000).project(camera);
    const ax = Math.abs(vS.x), ay = Math.abs(vS.y);
    let vis = frente > 0.05 ? 1 - clamp((Math.max(ax, ay) - 1.0) / 0.7) : 0;
    vis *= clamp((vD.y + 0.03) / 0.08);
    uGrade.uSun.value.set(vS.x * 0.5 + 0.5, vS.y * 0.5 + 0.5);
    uGrade.uSunVis.value = vis;
  }

  // ---- gradacion por capitulo
  function aplicarCapitulo() {
    const u = uGrade;
    const flash = destello;
    u.uBloom.value = claves(KB, p) * (1 + flash * 2.2);
    uPre.uThr.value.set(claves(KU, p) * (1 - flash * 0.25), 0.6);
    u.uSat.value = claves(KS, p); u.uCon.value = claves(KC, p); u.uVig.value = claves(KV, p);
    u.uRay.value = claves(KR, p) * (nivel === 'alto' ? 1 : 0.7);
    u.uSombra.value.fromArray(claves(KSOM, p)); u.uLuz.value.fromArray(claves(KLUZ, p)); u.uGanancia.value.fromArray(claves(KGAN, p));
    u.uCA.value = 0.0006 + flash * 0.0075;
    u.uGrain.value = o.grano ? (nivel === 'alto' ? 0.020 : 0.014) : 0;
    u.uDof.value = nivel === 'alto' && o.dof ? claves(KDOF, p) : 0;
    u.uFocoMan.value = focoD > 0 ? 1 : 0; u.uFoco.value = focoD || 60;
    u.uAO.value = claves(KAO, p); u.uStreak.value = claves(KST, p);
    u.uCobre.value = claves(KCU, p); u.uCurva.value = claves(KCV, p); u.uNegro.value = claves(KNG, p);
    u.uMB.value = nivel === 'alto' && mbOn ? 0.9 : 0;
  }

  // ---- GPU timer (opcional)
  const tq = ext.has('EXT_disjoint_timer_query_webgl2') ? ext.get('EXT_disjoint_timer_query_webgl2') : null;
  let medir = false, qActiva = null, gpuMs = 0; const qCola = [];
  function qIni() { if (!medir || !tq || qActiva) return; qActiva = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, qActiva); }
  function qFin() {
    if (qActiva) { gl.endQuery(tq.TIME_ELAPSED_EXT); qCola.push(qActiva); qActiva = null; }
    if (qCola.length && !gl.getParameter(tq.GPU_DISJOINT_EXT)) {
      const q = qCola[0];
      if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { const ns = gl.getQueryParameter(q, gl.QUERY_RESULT); gl.deleteQuery(q); qCola.shift(); gpuMs = gpuMs ? gpuMs * 0.9 + (ns / 1e6) * 0.1 : ns / 1e6; }
    }
  }

  // perfil por pase (solo si o.perfil): ms de GPU por etiqueta con timer queries
  const perfil = {}; const pq = [];
  function pasar(mat, destino, et) {
    let k = null;
    if (o.perfil && tq && et) { k = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, k); }
    fsq.material = mat; renderer.setRenderTarget(destino); fsq.render(renderer);
    if (k) { gl.endQuery(tq.TIME_ELAPSED_EXT); pq.push([et, k]); }
  }
  function perfilLeer() {
    while (pq.length) { const [et, k] = pq[0]; if (!gl.getQueryParameter(k, gl.QUERY_RESULT_AVAILABLE)) break; const ms = gl.getQueryParameter(k, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(k); pq.shift(); (perfil[et] = perfil[et] || []).push(ms); if (perfil[et].length > 60) perfil[et].shift(); }
  }
  function bloom(src) {
    const n = mips.length;
    // prefiltro + 1.er descenso desde la escena
    uPre.tIn.value = src.texture; uPre.uTexel.value.set(1 / src.width, 1 / src.height); pasar(matPre, mips[0]);
    for (let i = 1; i < n; i++) { uDown.tIn.value = mips[i - 1].texture; uDown.uTexel.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height); pasar(matDown, mips[i]); }
    for (let i = n - 2; i >= 0; i--) { uUp.tIn.value = mips[i + 1].texture; uUp.uTexel.value.set(1 / mips[i + 1].width, 1 / mips[i + 1].height); uUp.uW.value = 0.75; pasar(matUp, mips[i]); }
  }

  function render(dt = 0.016) {
    if (nivel === 'minimo' || fallo || !rtS) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
    try {
      const src = (mov && rtM) || rtS;
      tiempo += dt; qIni();
      const autoClear = renderer.autoClear;
      const alto = nivel === 'alto';
      camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      proj0.copy(camera.projectionMatrix);
      curVP.multiplyMatrices(proj0, camera.matrixWorldInverse);
      if (reset) prevVP.copy(curVP);
      let jx = 0, jy = 0;
      if (alto && taaOn) { frame++; jx = halton((frame % 8) + 1, 2) - 0.5; jy = halton((frame % 8) + 1, 3) - 0.5; camera.projectionMatrix.elements[8] += jx * 2 / src.width; camera.projectionMatrix.elements[9] += jy * 2 / src.height; }
      let ks = null; if (o.perfil && tq) { ks = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, ks); }
      renderer.setRenderTarget(src); renderer.autoClear = true; const fP = src.height / rtS.height; if (fP < 1) escalarPuntos(fP); renderer.render(scene, camera); if (fP < 1) escalarPuntos(1 / fP);
      if (ks) { gl.endQuery(tq.TIME_ELAPSED_EXT); pq.push(['escena(MSAA)', ks]); }
      renderer.autoClear = false;
      if (alto && taaOn) camera.projectionMatrix.copy(proj0);
      aplicarCapitulo();
      uGrade.uTime.value = tiempo; uGrade.uAspect.value = W / H; uGrade.uExp.value = renderer.toneMappingExposure;
      uGrade.uCam.value.set(camera.near, camera.far);
      if (nivel !== 'bajo') { solPantalla(); if (o.perfil) { const k = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, k); bloom(src); gl.endQuery(tq.TIME_ELAPSED_EXT); pq.push(['bloom', k]); } else bloom(src); } else { uGrade.uSunVis.value = 0; }
      uGrade.tScene.value = src.texture; uGrade.tBloom.value = mips.length ? mips[0].texture : null; uGrade.tBloomQ.value = mips.length > 1 ? mips[1].texture : null; uGrade.tDepth.value = src.depthTexture || null;
      uAOu.uCam.value.set(camera.near, camera.far);
      if (rtAO) {
        uAOu.tDepth.value = src.depthTexture; uAOu.uP.value.set(proj0.elements[0], proj0.elements[5], proj0.elements[8], proj0.elements[9]);
        uAOu.uRad.value = alto ? 1.7 : 1.4; uAOu.uInt.value = 1.7;
        pasar(getAO(nivel), rtAO, 'ao');
        uBl.tDepth.value = src.depthTexture;
        uBl.tIn.value = rtAO.texture; uBl.uDir.value.set(1 / rtAO.width, 0); pasar(matBlur, rtAOb, 'aoBlur');
        uBl.tIn.value = rtAOb.texture; uBl.uDir.value.set(0, 1 / rtAO.height); pasar(matBlur, rtAO, 'aoBlur');
        uGrade.tAO.value = rtAO.texture;
      }
      if (alto && o.dof) {
        let fu = 0.5, fv = 0.5; const vw = camera.view;
        if (vw && vw.enabled) { fu = 0.5 - vw.offsetX / vw.fullWidth; fv = 0.5 + vw.offsetY / vw.fullHeight; }
        uFo.uUV.value.set(clamp(fu, 0.05, 0.95), clamp(fv, 0.05, 0.95)); uFo.tDepth.value = src.depthTexture; uFo.tPrev.value = rtF[1 - tIdx].texture; uFo.uInit.value = focoIni ? 1 : 0;
        pasar(matFoco, rtF[tIdx], 'foco'); uGrade.tFocus.value = rtF[tIdx].texture; focoIni = false;
      }
      inv.copy(curVP).invert(); reproj.multiplyMatrices(prevVP, inv);
      const g = getGrade(nivel);
      if (nivel === 'bajo') { pasar(g, null); }
      else {
        pasar(g, rtA, 'grade');
        if (alto && smaa) {
          let fuente = rtA;
          if (taaOn) {
            uTa.tCur.value = rtA.texture; uTa.tHist.value = rtT[1 - tIdx].texture; uTa.tDepth.value = src.depthTexture; uTa.uReset.value = reset ? 1 : 0;
            pasar(matTaa, rtT[tIdx], 'taa'); fuente = rtT[tIdx];
          }
          tIdx = 1 - tIdx;
          smaa.renderToScreen = true; renderer.setRenderTarget(null); let ka = null; if (o.perfil && tq) { ka = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, ka); } smaa.render(renderer, null, fuente); if (ka) { gl.endQuery(tq.TIME_ELAPSED_EXT); pq.push(['smaa', ka]); }
        }
        else { uFx.tDiffuse.value = rtA.texture; pasar(matFxaa, null); }
      }
      prevVP.copy(curVP); reset = false;
      renderer.autoClear = autoClear; renderer.setRenderTarget(null);
      qFin(); if (o.perfil) perfilLeer();
    } catch (e) {
      ultimoError = (e && (e.stack || e.message)) || String(e);
      console.warn('[post] error en pase, degrada nivel:', ultimoError.slice(0, 400));
      renderer.autoClear = true; renderer.setRenderTarget(null); renderer.render(scene, camera);
      if (++errores > 3 || nivel === 'bajo') fallo = true; else { nivel = nivel === 'alto' ? 'medio' : 'bajo'; armar(); }
    }
  }

  // Precompila escena (variante RT lineal) y pases de post para evitar el tiron en el primer cuadro
  async function compilar() {
    if (nivel === 'minimo' || fallo || !rtS) { await renderer.compileAsync(scene, camera); return; }
    // Todo se lanza junto: three arma los programas de forma síncrona con el render target vigente y la compilación en la GPU corre en paralelo; luego se espera a que terminen todos (antes: uno por uno, en serie).
    const espera = [];
    renderer.setRenderTarget(rtS);
    try { espera.push(renderer.compileAsync(scene, camera)); } finally { renderer.setRenderTarget(null); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
    const cam = new THREE.PerspectiveCamera();
    const mats = [getGrade('alto'), getGrade('medio'), getGrade('bajo')];
    mats.push(getAO('alto'), getAO('medio'), matBlur);
    mats.push(matFoco, matTaa);
    mats.push(matPre, matDown, matUp, matFxaa, ...(smaa ? [smaa._materialEdges, smaa._materialWeights, smaa._materialBlend] : []));
    for (const mt of mats) {
      if (!mt) continue;
      const sc = new THREE.Scene(); const me = new THREE.Mesh(geo, mt); me.frustumCulled = false; sc.add(me);
      const tgt = (mt === matPre || mt === matDown || mt === matUp) ? mips[0] : (mt === matFoco ? (rtF[0] || null) : (mt === getGrade(nivel) && rtA ? null : rtA));
      renderer.setRenderTarget(tgt || rtA || rtS);
      try { espera.push(renderer.compileAsync(sc, cam)); } finally { renderer.setRenderTarget(null); }
    }
    await Promise.all(espera);
  }

  function setSize(w, h, pr = 1) {
    PR = pr; const nw = Math.max(2, Math.round(w * pr)), nh = Math.max(2, Math.round(h * pr));
    if (nw === W && nh === H && rtS) return; W = nw; H = nh; armar();
  }
  function setCalidad(n) {
    const nn = hdrOK ? aNivel(n) : 'minimo'; fallo = false;
    if (nn === nivel && (rtS || nn === 'minimo')) return; nivel = nn; armar();
  }
  function setCapitulo(v) { p = clamp(v); }
  function setEscalaMov(s) { if (s !== escM) { escM = s; armarMov(); } }
  function setMovimiento(v) { mov = !!v; }
  function setDestello(v) { destello = clamp(v); }
  function setCalima(v) { uGrade.uHaze.value = v; }
  function setFoco(d) { focoD = d > 0 ? d : 0; }
  function dispose() { liberar(); if (smaa) smaa.dispose(); [matPre, matDown, matUp, matFxaa, matBlur, matFoco, matTaa].forEach((m) => m.dispose()); Object.values(matAO).forEach((m) => m.dispose()); Object.values(matGrade).forEach((m) => m.dispose()); fsq.dispose(); }

  // destello derivado de p si nadie lo da: ventana de la voladura (PB .. PB+0.028)
  const setCapituloAuto = (v) => { setCapitulo(v); const u = v - o.PB; if (u >= 0 && u < 0.04 && !o.destelloExterno) destello = Math.exp(-u / 0.007) * clamp(u / 0.0008 + 0.0); };

  return {
    render, setSize, compilar, setCalidad, setEscalaMov, setMovimiento, setCalima, setCapitulo: setCapituloAuto, setDestello(v) { o.destelloExterno = true; setDestello(v); }, setFoco, setTAA(v) { taaOn = !!v; reset = true; }, setMB(v) { mbOn = !!v; }, dispose,
    get _rt() { return rtS; },
    get nivel() { return nivel; }, get activo() { return nivel !== 'minimo' && !fallo; }, get fallo() { return fallo; }, get ultimoError() { return ultimoError; },
    costo: (n) => COSTO_MS[aNivel(n || nivel)],
    medirGPU(on = true) { medir = !!on; }, get gpuMs() { return gpuMs; }, get perfil() { const r = {}; for (const k in perfil) { const v = perfil[k].slice().sort((x, y) => x - y); r[k] = +v[v.length >> 1].toFixed(2); } return r; },
    // el contexto debe crearse con antialias:true solo si el nivel final es 'minimo'; con post activo el MSAA va en el RT
    necesitaAntialiasNativo: (n) => aNivel(n) === 'minimo',
  };
}
