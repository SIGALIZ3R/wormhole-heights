import * as THREE from 'three';

/** Half width and half height of the portal's body, in metres. Its rim blobs and thrown drops reach about 1.3x further. */
export const PORTAL_HALF = { x: 0.95, y: 1.25 } as const;

const VERT = /* glsl */ `
#include <fog_pars_vertex>
varying vec2 vPos;
varying vec3 vEye;
void main() {
  vPos = position.xy;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  // The way to the eye in the portal's own axes (a portal is only ever moved and turned, so the transpose undoes the turn).
  vEye = -mvPosition.xyz * mat3(modelViewMatrix);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

/**
 * A solid whirlpool: nothing behind it ever shows. One quad, cut to shape (rim blobs, loose drops) with a hard edge.
 * Depth comes from three sheets of spiral arms and a dark throat, each further in and each sliding against the view,
 * so from either face the middle reads as a funnel going away from you.
 */
const FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uColor;
uniform vec3 uInk;
uniform float uTime;
uniform float uOpen;
uniform float uSeed;
uniform float uEnd;
varying vec2 vPos;
varying vec3 vEye;
const vec2 AX = vec2(${PORTAL_HALF.x.toFixed(3)}, ${PORTAL_HALF.y.toFixed(3)});
const float TAU = 6.2831853;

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
  for (int i = 0; i < 3; i++) { v += a * noise(p); p = mat2(0.8, 0.6, -0.6, 0.8) * p * 2.03 + 7.1; a *= 0.5; }
  return v / 0.875;
}
/** 1 above the edge, 0 below, a pixel of softness. */
float band(float edge, float v, float aa) { return smoothstep(edge - aa, edge + aa, v); }
float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
/** One sheet's spiral arms, 0..1: n arms that wind tighter toward the middle and turn with time, their edges pulled about by slow noise. */
float arms(vec2 q, float n, float wind, float turn, vec2 drift) {
  float w = fbm(q * 2.6 + drift);
  return 0.5 + 0.5 * sin(n * atan(q.y, q.x) + wind * log(length(q) + 0.02) - turn + (w - 0.5) * 4.5);
}
/** Two flat tones and a thin bright crest along each arm. */
vec3 paint(float a, vec3 low, vec3 high, vec3 crest) {
  float aa = fwidth(a) + 0.003;
  return mix(mix(low, high, band(0.46, a, aa)), crest, band(0.9, a, aa));
}

void main() {
  float t = uTime + uSeed * 17.0, k = uOpen;
  // Opening: the disc swells out of a point, a little too far, and settles, unwinding as it grows. Closing plays it backwards.
  float grow = max(1.0 + 2.7 * (k - 1.0) * (k - 1.0) * (k - 1.0) + 1.7 * (k - 1.0) * (k - 1.0), 0.001);
  mat2 spin = rot((1.0 - k) * (1.0 - k) * 7.0);
  vec2 q = spin * (vPos / AX) / grow;
  vec3 eye = normalize(vEye);
  vec2 par = spin * (clamp(eye.xy / max(abs(eye.z), 0.3), -1.6, 1.6) / AX) / grow;
  float r = length(q);
  vec2 dir = q / max(r, 1e-4);

  // Outline: the body, a ring of fat blobs that swell, shrink and drift round it, and a few drops thrown clear.
  float body = r - 0.88;
  for (int i = 0; i < 11; i++) {
    float fi = float(i), h1 = hash(vec2(fi, uSeed * 31.0 + 1.0)), h2 = hash(vec2(fi * 1.7, uSeed * 17.0 + 5.0));
    float a = (fi + 0.6 * (h1 - 0.5)) / 11.0 * TAU + t * 0.22 + 0.12 * sin(t * (0.8 + h2) + fi);
    float size = 0.1 + 0.07 * h2 + 0.035 * sin(t * (1.3 + 1.7 * h1) + fi * 2.1);
    body = smin(body, length(q - vec2(cos(a), sin(a)) * (0.9 + 0.035 * sin(t * 1.1 + fi * 1.7))) - size, 0.06);
  }
  float drops = 1e3;
  for (int i = 0; i < 5; i++) {
    float fi = float(i), h = hash(vec2(fi, uSeed * 13.0 + 9.0));
    float a = fi * 1.37 + uSeed * 5.0 + t * (0.5 + 0.4 * h);
    drops = min(drops, length(q - vec2(cos(a), sin(a)) * (1.17 + 0.06 * sin(t * 1.9 + fi * 2.3))) - (0.032 + 0.03 * h));
  }
  float shape = min(body, drops);
  float aa = fwidth(shape) + 1e-4;
  float alpha = 1.0 - smoothstep(-aa, aa, shape);
  // Bolts: a few jagged sparks of lightning jump off the rim, each in a new place every few frames.
  float bolt = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i), tick = floor(t * (7.0 + 2.0 * fi) + fi * 0.37);
    float live = step(0.3, hash(vec2(fi * 3.1, tick + uSeed * 19.0))) * k;
    vec2 p = rot(-(hash(vec2(fi, tick * 1.7 + uSeed)) * TAU)) * q;
    float along = p.x, reach = 1.12 + 0.22 * hash(vec2(tick, fi + 2.0));
    float jag = (noise(vec2(along * 16.0, fi * 5.0 + tick)) - 0.5) * 0.22 * smoothstep(0.84, 1.0, along);
    float wid = 0.03 * (1.0 - 0.8 * smoothstep(0.9, reach, along));
    float d = max(abs(p.y - jag) - wid, max(0.84 - along, along - reach));
    bolt = max(bolt, live * (1.0 - smoothstep(-aa, aa, d)));
  }
  alpha = max(alpha, bolt);
  if (alpha < 0.02) discard;

  // Always electric green: a lime core for one end, a cooler emerald for the other, sinking to a green-black throat.
  // uColor (whose pair it is, or the world it leads to) is only the thin ring inside the rim.
  vec3 g = mix(vec3(0.42, 1.0, 0.06), vec3(0.04, 0.92, 0.42), uEnd);
  vec3 hi = mix(g, vec3(0.92, 1.0, 0.8), 0.55), rim = mix(g, vec3(1.0), 0.16), mid = g * 0.62 + vec3(0.0, 0.08, 0.04), dusk = vec3(0.0, 0.34, 0.14) + g * 0.12, deep = vec3(0.0, 0.13, 0.07), pit = vec3(0.004, 0.035, 0.03);
  vec3 tag = mix(uColor, vec3(1.0), 0.12);
  // The same point seen on each sheet further in.
  vec2 q1 = q - par * 0.1, q2 = q - par * 0.24, q3 = q - par * 0.4;
  // Each sheet has a hole with a wandering lip; through it you see the next one down.
  float hole0 = r - (0.66 + 0.09 * (fbm(q * 2.4 + vec2(t * 0.25, 3.0) + uSeed) - 0.5));
  float hole1 = length(q1) - (0.44 + 0.09 * (fbm(q1 * 3.0 + vec2(-t * 0.3, 7.0) + uSeed) - 0.5));
  float hole2 = length(q2) - (0.23 + 0.03 * sin(atan(q2.y, q2.x) * 3.0 + t * 2.4));
  float ar = fwidth(r) + 1e-4;

  vec3 sheet0 = paint(arms(q, 4.0, 5.5, t * 1.5, vec2(t * 0.2, uSeed * 3.0)), mid, g, hi);
  vec3 sheet1 = paint(arms(q1, 3.0, 7.0, t * 2.4, vec2(5.0, -t * 0.25)), dusk, mid, g);
  vec3 sheet2 = paint(arms(q2, 3.0, 9.0, t * 3.6, vec2(t * 0.3, 11.0)), deep, dusk, mid);
  vec3 col = paint(arms(q3, 2.0, 12.0, t * 5.2, vec2(17.0)), pit * 0.6, pit, deep);
  // Every lip is lit along its edge and throws a shadow on the sheet below it.
  col *= 1.0 - 0.45 * band(-0.07, hole2, ar);
  col = mix(col, mix(sheet2, mid, 1.0 - band(0.022, hole2, ar)), band(0.0, hole2, ar));
  col *= 1.0 - 0.4 * band(-0.08, hole1, ar) * (1.0 - band(0.0, hole1, ar));
  col = mix(col, mix(sheet1, g, 1.0 - band(0.026, hole1, ar)), band(0.0, hole1, ar));
  col *= 1.0 - 0.4 * band(-0.09, hole0, ar) * (1.0 - band(0.0, hole0, ar));
  col = mix(col, mix(sheet0, hi, 1.0 - band(0.03, hole0, ar)), band(0.0, hole0, ar));

  // Flecks ride the whirl inward, sinking with the funnel as they go, each with a short tail.
  float fleck = 0.0;
  for (int i = 0; i < 9; i++) {
    float fi = float(i), h = hash(vec2(fi, uSeed * 7.0 + 3.0));
    float ph = fract(t * (0.13 + 0.1 * h) + h * 7.0);
    float fr = 0.82 * pow(1.0 - ph, 1.4) + 0.05, fa = fi * 2.399 + ph * (4.0 + 4.0 * h) + t * 0.8;
    vec2 sink = par * 0.4 * smoothstep(0.7, 0.2, fr);
    float size = (0.03 + 0.028 * h) * (1.0 - 0.7 * ph) * smoothstep(0.0, 0.06, ph);
    fleck = max(fleck, 1.0 - band(size, length(q - vec2(cos(fa), sin(fa)) * fr - sink), ar));
    fleck = max(fleck, 1.0 - band(size * 0.62, length(q - vec2(cos(fa - 0.2), sin(fa - 0.2)) * (fr + 0.035) - sink), ar));
    fleck = max(fleck, 1.0 - band(size * 0.36, length(q - vec2(cos(fa - 0.38), sin(fa - 0.38)) * (fr + 0.065) - sink), ar));
  }
  col = mix(col, mix(hi, vec3(1.0), 0.6), fleck);

  // Crackle: short-lived jagged arcs running round inside the rim, each lit for a few frames in a new place.
  float zap = 0.0;
  float ang = atan(q.y, q.x);
  for (int i = 0; i < 3; i++) {
    float fi = float(i), tick = floor(t * (9.0 + 3.0 * fi));
    float on = step(0.52, noise(vec2(ang * 1.4 + fi * 3.7 + tick * 1.31, fi * 7.0 + tick * 0.73)));
    float path = 0.72 + 0.1 * fi + 0.07 * (noise(vec2(ang * 9.0 + fi * 11.0, tick)) - 0.5) + 0.03 * (noise(vec2(ang * 31.0, tick + 4.0)) - 0.5);
    float w = 0.011 + 0.006 * (1.0 - fi * 0.4);
    zap = max(zap, on * (1.0 - band(w, abs(r - path), ar)));
  }
  col = mix(col, mix(hi, vec3(1.0), 0.75), zap * band(0.0, hole0, ar));

  // Rim: a bright roll round the outside with a broken hot line along it, its shadow on the surface, and one ink line closing every shape.
  float inside = min(-body, 0.88 - r);
  col = mix(col, tag, (1.0 - band(0.125, inside, aa)) * band(0.0, inside, aa));
  col = mix(col, rim, 1.0 - band(0.095, inside, aa));
  float hot = (1.0 - band(0.07, -body, aa)) * band(0.04, -body, aa) * step(0.42, noise(dir * 2.6 + vec2(t * 0.35, uSeed * 9.0)));
  col = mix(col, vec3(1.0), hot * 0.92);
  col = mix(col, uInk, 1.0 - band(0.02, -shape, aa));
  col = mix(col, vec3(1.0), (1.0 - k) * (1.0 - k) * (1.0 - k));

  col = mix(col, mix(g, vec3(1.0), 0.5), bolt);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

interface PortalState { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; core: THREE.Mesh; open: number; target: number; x: number; y: number; z: number }

const live = new Set<THREE.Group>();
// Wide enough for the drops that circle outside the rim and for the overshoot of the opening.
const geo = new THREE.PlaneGeometry(PORTAL_HALF.x * 2.9, PORTAL_HALF.y * 2.9);
/** Half the portal's thickness, metres. */
const THICK = 0.12;
// The lens between the two faces: a little smaller than the whirlpool so it never shows round its wobbling edge.
const coreGeo = new THREE.SphereGeometry(1, 24, 12).scale(PORTAL_HALF.x * 0.84, PORTAL_HALF.y * 0.84, THICK * 0.98);
let lastTime = 0;
let seeds = 0;

const state = (g: THREE.Group): PortalState => g.userData.portal as PortalState;

/**
 * An upright oval whirlpool, centred on the group's origin in its local XY plane and facing local +Z
 * (so `lookAt` aims it; it is drawn the same from behind). It is opaque and hides whatever is behind it.
 * The whirl is always electric green: `end` 0 is the lime end, 1 the cooler emerald one; `color` only paints the ring inside the rim.
 * The caller adds it to the scene, positions it and toggles `visible`; `updatePortals` plays the opening
 * whenever it appears or moves.
 */
export function makePortal(color: number, end = 0): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uColor: { value: new THREE.Color(color) }, uInk: { value: new THREE.Color(0x1d1b2a) },
      uTime: { value: 0 }, uOpen: { value: 0 }, uSeed: { value: (seeds++ * 0.381) % 1 }, uEnd: { value: end },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    // Solid: no blending, and it writes depth like any wall. The cut-out edge is smoothed by multisampling instead.
    side: THREE.DoubleSide, fog: true, alphaToCoverage: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  // The ink pass would outline the whole square; the shader draws its own line round the real shape.
  mesh.userData.noInk = mesh.userData.noOutline = g.userData.noInk = true;
  g.add(mesh);
  // Body: a sheet has no side, and seen edge-on it was a hairline. The whirlpool is drawn again a hand's breadth in front
  // and behind, round a dark lens that fills the gap, so from the side it is a disc about 0.25 m thick.
  for (const z of [-THICK, THICK]) {
    const skin = new THREE.Mesh(geo, mat);
    skin.position.z = z;
    skin.userData.noInk = skin.userData.noOutline = true;
    g.add(skin);
  }
  const core = new THREE.Mesh(coreGeo, new THREE.MeshBasicMaterial({ color: end ? 0x0a5a34 : 0x2f6a0c }));
  core.userData.noInk = true;
  g.add(core);
  g.userData.portal = { mesh, mat, core, open: 0, target: 1, x: NaN, y: NaN, z: NaN } satisfies PortalState;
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

/** Winds the portal shut; it hides itself when done. */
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
    s.open = s.target ? Math.min(1, s.open + dt * 1.9) : Math.max(0, s.open - dt * 3.6);
    if (!s.target && s.open === 0) { g.visible = false; continue; }
    s.mat.uniforms.uTime!.value = time;
    s.mat.uniforms.uOpen!.value = s.open;
    // The lens grows with the hole, a beat behind it.
    const k = Math.max(0.001, Math.min(1, s.open * 1.4 - 0.4));
    s.core.scale.set(k, k, 1);
  }
}

/** Frees a portal made here and detaches it from its parent. */
export function disposePortal(g: THREE.Group): void {
  state(g).mat.dispose();
  (state(g).core.material as THREE.Material).dispose();
  live.delete(g);
  g.removeFromParent();
}
