import * as THREE from 'three';

/** Half width and half height of the tear itself, in metres. The glow and sparks reach about 1.5x further. */
export const PORTAL_HALF = { x: 0.95, y: 1.25 } as const;

const VERT = /* glsl */ `
#include <fog_pars_vertex>
varying vec2 vPos;
void main() {
  vPos = position.xy;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

/** One quad draws it all, premultiplied: the liquid surface is opaque, the glow and sparks are purely additive. */
const FRAG = /* glsl */ `
#include <fog_pars_fragment>
uniform vec3 uColor;
uniform vec3 uInk;
uniform float uTime;
uniform float uOpen;
uniform float uSeed;
varying vec2 vPos;
const vec2 AX = vec2(${PORTAL_HALF.x.toFixed(3)}, ${PORTAL_HALF.y.toFixed(3)});

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03 + 7.1; a *= 0.5; }
  return v / 0.9375;
}
float band(float edge, float n, float aa) { return smoothstep(edge - aa, edge + aa, n); }

void main() {
  float t = uTime + uSeed * 17.0;
  vec2 q = vPos / AX;
  float r = length(q), ang = atan(q.y, q.x);
  vec2 dir = q / max(r, 1e-4);

  // The edge is never a clean oval: slow lobes drift round it and a faster ripple runs along it.
  float edge = 1.0 + 0.11 * (fbm(dir * 1.7 + vec2(t * 0.35, -t * 0.27) + uSeed) - 0.5) + 0.03 * sin(ang * 5.0 - t * 2.3);
  float rn = r / edge;
  float ri = min(rn, 1.0);

  // Liquid: twist harder toward the middle, stretch inward, then warp one noise field with another.
  float tw = t * 0.7 + 2.6 * (1.0 - ri) * (1.0 - ri);
  vec2 s = mat2(cos(tw), sin(tw), -sin(tw), cos(tw)) * q * (1.9 / (0.4 + ri));
  float w = fbm(s * 1.3 + vec2(0.0, t * 0.25));
  float n = fbm(s * 1.6 + 2.2 * vec2(w, -w) + vec2(t * 0.18, 0.0) + uSeed);

  // Flat bands of paint, not a gradient.
  vec3 hi = mix(uColor, vec3(1.0), 0.65);
  float aa = fwidth(n) + 0.004;
  vec3 col = mix(uColor * 0.22 + vec3(0.02, 0.015, 0.05), uColor * 0.62, band(0.36, n, aa));
  col = mix(col, uColor, band(0.5, n, aa));
  col = mix(col, hi, band(0.68, n, aa));

  // The eye: a dark, slightly wandering hole that reads as depth.
  col *= mix(0.55, 1.0, smoothstep(0.15, 0.8, rn));
  float er = length(q - 0.08 * vec2(sin(t * 0.9), cos(t * 0.7))) / edge + 0.12 * (w - 0.5);
  col = mix(col, uColor * 0.05 + vec3(0.03, 0.02, 0.07), smoothstep(0.5, 0.18, er));

  // Bright rim with a hot inner line, closed by one even ink line.
  float ar = fwidth(rn) + 0.003;
  col = mix(col, hi, band(0.86 + 0.04 * sin(ang * 7.0 + t * 3.0), rn, ar));
  col = mix(col, vec3(1.0), 0.55 * band(0.945, rn, ar));
  col = mix(col, uInk, band(1.0, rn, ar));
  col = mix(col, vec3(1.0), (1.0 - uOpen) * 0.8);
  float alpha = 1.0 - band(1.045, rn, ar);

  // Soft halo outside the line, and a few hard little sparks circling in it.
  float halo = clamp(1.0 - (rn - 1.0) / 0.5, 0.0, 1.0);
  vec3 glow = uColor * halo * halo * (0.5 + 0.08 * sin(t * 4.0));
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float a = fi * 2.4 + uSeed * 6.28 + t * (0.55 + 0.3 * fract(fi * 0.618));
    vec2 sp = vec2(cos(a), sin(a)) * (1.17 + 0.1 * sin(t * 1.7 + fi * 1.3)) * AX;
    float d = length(vPos - sp), size = 0.03 + 0.03 * fract(fi * 0.377);
    glow += hi * (1.0 - band(size, d, fwidth(d))) * (0.45 + 0.55 * sin(t * 6.0 + fi * 4.0));
  }
  glow *= (1.0 - alpha) * uOpen;

  #ifdef USE_FOG
    #ifdef FOG_EXP2
      float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #else
      float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    #endif
    col = mix(col, fogColor, fogFactor);
    glow *= 1.0 - fogFactor;
  #endif
  gl_FragColor = vec4(linearToOutputTexel(vec4(col, 1.0)).rgb * alpha + linearToOutputTexel(vec4(max(glow, 0.0), 1.0)).rgb, alpha);
}`;

interface PortalState { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; open: number; target: number; x: number; y: number; z: number }

const live = new Set<THREE.Group>();
const geo = new THREE.PlaneGeometry(PORTAL_HALF.x * 3.5, PORTAL_HALF.y * 3.4);
let lastTime = 0;
let seeds = 0;

const state = (g: THREE.Group): PortalState => g.userData.portal as PortalState;

/**
 * An upright oval tear in space, centred on the group's origin in its local XY plane and facing local +Z
 * (so `lookAt` aims it; it reads the same from behind). The caller adds it to the scene, positions it and
 * toggles `visible`; `updatePortals` plays the opening whenever it appears or moves.
 */
export function makePortal(color: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uColor: { value: new THREE.Color(color) }, uInk: { value: new THREE.Color(0x1d1b2a) },
      uTime: { value: 0 }, uOpen: { value: 0 }, uSeed: { value: (seeds++ * 0.381) % 1 },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, fog: true, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  // Not a solid: outline shells and ink / depth / normal passes that swap materials must skip it.
  mesh.userData.noInk = mesh.userData.noOutline = g.userData.noInk = true;
  mesh.scale.setScalar(0.001);
  g.add(mesh);
  g.userData.portal = { mesh, mat, open: 0, target: 1, x: NaN, y: NaN, z: NaN } satisfies PortalState;
  live.add(g);
  return g;
}

/** Recolours a portal in place. */
export function setPortalColor(g: THREE.Group, color: number): void {
  (state(g).mat.uniforms.uColor!.value as THREE.Color).set(color);
}

/** Replays the opening, also making the portal visible. */
export function openPortal(g: THREE.Group): void {
  const s = state(g);
  s.open = 0; s.target = 1;
  g.visible = true;
}

/** Shrinks the portal shut; it hides itself when done. */
export function closePortal(g: THREE.Group): void {
  state(g).target = 0;
}

/** Call once a frame with the running clock in seconds: animates every portal made here. */
export function updatePortals(time: number): void {
  const dt = Math.min(Math.max(time - lastTime, 0), 0.1);
  lastTime = time;
  for (const g of live) {
    const s = state(g);
    if (!g.visible) { s.open = 0; s.target = 1; s.x = NaN; continue; }
    const p = g.position;
    if (p.x !== s.x || p.y !== s.y || p.z !== s.z) {
      if (s.target === 1) s.open = 0;
      s.x = p.x; s.y = p.y; s.z = p.z;
    }
    s.open = s.target ? Math.min(1, s.open + dt * 2.4) : Math.max(0, s.open - dt * 4);
    if (!s.target && s.open === 0) { g.visible = false; continue; }
    // The tear rips open top to bottom first, then springs out sideways with a little overshoot.
    const k = s.open, back = 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;
    s.mesh.scale.set(Math.max(0.001, back), Math.max(0.001, 1 - (1 - Math.min(1, k * 1.7)) ** 3), 1);
    s.mat.uniforms.uTime!.value = time;
    s.mat.uniforms.uOpen!.value = k;
  }
}

/** Frees a portal made here and detaches it from its parent. */
export function disposePortal(g: THREE.Group): void {
  state(g).mat.dispose();
  live.delete(g);
  g.removeFromParent();
}
