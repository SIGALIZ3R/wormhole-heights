import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GroundFn } from '../sim/collide';
import type { BlastKind, Fx } from '../systems/system';
import { toonInstanced } from './toon';

/**
 * Short-lived effects: blasts that throw real debris, impacts, muzzle flashes, puffs and marks left on the ground.
 * Everything lives in fixed pools of instances made once, so a firefight allocates nothing and can never grow the scene.
 * Solid debris is toon-shaded and inked like the rest of the world; flashes, smoke, sparks and marks are flat cut-outs without lines.
 */

const TAU = Math.PI * 2;
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), V = new THREE.Vector3();
const TU = new THREE.Vector3(), TW = new THREE.Vector3(), N = new THREE.Vector3(), COL = new THREE.Color();

// Effects are cosmetic: they keep their own cheap generator and leave the simulation's seeded one alone.
let seed = 0x2f6e2b1;
const rnd = (): number => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
const rr = (a: number, b: number): number => a + (b - a) * rnd();
/** A lighter (l > 0) or darker tone of a colour. */
const shade = (hex: number, l: number): number => COL.setHex(hex).offsetHSL(0, 0, l).getHex();

// Every record starts the same way: seconds it lives (0 = free), its age (negative = still waiting), position, velocity, colour.
const AGE = 1, PX = 2, PY = 3, PZ = 4, VX = 5, VY = 6, VZ = 7, CR = 8, CG = 9, CB = 10;
// Debris: spin axis, angle and speed, size, how it lands, bounces left, the blast it came from and that blast's floor, at rest, heading at rest.
const K_AX = 11, K_ANG = 14, K_SPIN = 15, K_SX = 16, K_SY = 17, K_SZ = 18, K_MODE = 19, K_BOUNCE = 20, K_CX = 21, K_CZ = 22, K_FY = 23, K_REST = 24, K_YAW = 25, K_N = 26;
const TUMBLE = 0, SPLAT = 1, FLUTTER = 2, LEFTOVER = 3;
const S_LEN = 11, S_WID = 12, S_GRAV = 13, S_DRAG = 14, S_FY = 15, S_N = 16;
const P_SIZE = 11, P_RISE = 12, P_DRAG = 13, P_R1 = 14, P_SWELL = 17, P_HX = 18, P_N = 21;
const F_UX = 11, F_WX = 14, F_S0 = 17, F_S1 = 18, F_GROW = 19, F_KIND = 20, F_SEED = 21, F_FADE = 22, F_ROT = 23, F_BIAS = 24, F_N = 25;
const L_DX = 11, L_LEN = 14, L_WID = 15, L_ROLL = 16, L_N = 17;
// What a flat cut-out draws (see FLAT_FRAG).
const RING = 0, SCORCH = 1, PUDDLE = 2, FROST = 3, FLASH = 4, STAR = 5, BLOT = 6, CRACKLE = 7;

/** A fixed block of effect records. */
class Slots {
  readonly s: Float32Array;
  private next = 0;
  constructor(readonly cap: number, readonly stride: number) { this.s = new Float32Array(cap * stride); }
  /** Offset of a free record. When they are all busy the next in line is recycled, so a burst can never grow the pool. */
  take(): number {
    const s = this.s;
    for (let k = 0; k < 6; k++) {
      const i = (this.next + k) % this.cap;
      if (s[i * this.stride] <= 0) { this.next = (i + 1) % this.cap; return i * this.stride; }
    }
    const o = this.next * this.stride;
    this.next = (this.next + 1) % this.cap;
    return o;
  }
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, ink: boolean): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  // Left visible with nothing to draw: the shader is compiled with the first frame instead of in the middle of the first fight.
  mesh.count = 0;
  mesh.frustumCulled = false;
  if (!ink) mesh.userData.noInk = true;
  return mesh;
}

type Splat = (x: number, y: number, z: number, size: number, r: number, g: number, b: number) => void;

/** Solid bits of one shape that fly on arcs, bounce on the floor and lie there a while. */
class Chunks extends Slots {
  readonly mesh: THREE.InstancedMesh;
  private readonly restQ = new THREE.Quaternion();
  /** `lie` is how high the middle of the unit shape sits when it has come to rest, turned by (restX, restZ). */
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, private readonly lie: number, restX = 0, restZ = 0) {
    super(cap, K_N);
    this.mesh = instanced(geo, mat, cap, true);
    this.restQ.setFromEuler(E.set(restX, 0, restZ));
  }

  step(dt: number, ground: GroundFn, splat: Splat): void {
    const { s, cap, mesh, lie } = this;
    const mats = mesh.instanceMatrix.array as Float32Array, cols = mesh.instanceColor!.array as Float32Array;
    let n = 0;
    for (let i = 0, o = 0; i < cap; i++, o += K_N) {
      if (s[o] <= 0) continue;
      const age = (s[o + AGE] += dt);
      if (age >= s[o]) { s[o] = 0; continue; }
      if (age < 0) continue;
      const mode = s[o + K_MODE];
      if (!s[o + K_REST]) {
        const flutter = mode === FLUTTER, drag = Math.max(0, 1 - (flutter ? 2.6 : 0.25) * dt);
        s[o + VY] -= (flutter ? 7.5 : 19) * dt;
        s[o + VX] *= drag; s[o + VZ] *= drag;
        if (flutter) s[o + VY] *= drag;
        s[o + PX] += s[o + VX] * dt; s[o + PY] += s[o + VY] * dt; s[o + PZ] += s[o + VZ] * dt;
        s[o + K_ANG] += s[o + K_SPIN] * dt;
        if (s[o + VY] < 0) {
          // The blast's own floor (a slab indoors, a roof) only holds near where it happened; further out it is the ground.
          let f = ground(s[o + PX], s[o + PZ]);
          const dx = s[o + PX] - s[o + K_CX], dz = s[o + PZ] - s[o + K_CZ];
          if (s[o + K_FY] > f && dx * dx + dz * dz < 9) f = s[o + K_FY];
          const low = f + lie * s[o + K_SY];
          if (s[o + PY] <= low) {
            s[o + PY] = low;
            if (mode === SPLAT) { splat(s[o + PX], f, s[o + PZ], s[o + K_SX], s[o + CR], s[o + CG], s[o + CB]); s[o] = 0; continue; }
            if (s[o + K_BOUNCE] > 0 && s[o + VY] < -1.4) {
              s[o + VY] *= mode === LEFTOVER ? -0.28 : -0.42;
              s[o + VX] *= 0.6; s[o + VZ] *= 0.6; s[o + K_SPIN] *= 0.7; s[o + K_BOUNCE]--;
            } else { s[o + K_REST] = 1; s[o + VX] = s[o + VY] = s[o + VZ] = 0; }
          }
        }
      }
      if (s[o + K_REST] || mode === LEFTOVER) Q.setFromAxisAngle(Y, s[o + K_YAW]).multiply(this.restQ);
      else Q.setFromAxisAngle(V.set(s[o + K_AX], s[o + K_AX + 1], s[o + K_AX + 2]), s[o + K_ANG]);
      // No fading: a chunk shrinks away in its last moments.
      const left = s[o] - age, f = left < 0.3 ? left / 0.3 : 1;
      M.compose(P.set(s[o + PX], s[o + PY], s[o + PZ]), Q, S.set(s[o + K_SX] * f, s[o + K_SY] * f, s[o + K_SZ] * f)).toArray(mats, n * 16);
      cols[n * 3] = s[o + CR]; cols[n * 3 + 1] = s[o + CG]; cols[n * 3 + 2] = s[o + CB];
      n++;
    }
    if (n || mesh.count) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; }
    mesh.count = n;
  }
}

/** Hot streaks that point the way they fly and bounce once off the blast's floor. */
class Sparks extends Slots {
  readonly mesh: THREE.InstancedMesh;
  constructor(cap: number) {
    super(cap, S_N);
    this.mesh = instanced(new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), cap, false);
  }

  step(dt: number): void {
    const { s, cap, mesh } = this;
    const mats = mesh.instanceMatrix.array as Float32Array, cols = mesh.instanceColor!.array as Float32Array;
    let n = 0;
    for (let i = 0, o = 0; i < cap; i++, o += S_N) {
      if (s[o] <= 0) continue;
      const age = (s[o + AGE] += dt);
      if (age >= s[o]) { s[o] = 0; continue; }
      if (age < 0) continue;
      const drag = Math.max(0, 1 - s[o + S_DRAG] * dt);
      s[o + VY] -= s[o + S_GRAV] * dt;
      s[o + VX] *= drag; s[o + VY] *= drag; s[o + VZ] *= drag;
      s[o + PX] += s[o + VX] * dt; s[o + PY] += s[o + VY] * dt; s[o + PZ] += s[o + VZ] * dt;
      if (s[o + PY] < s[o + S_FY] && s[o + VY] < 0) { s[o + PY] = s[o + S_FY]; s[o + VY] *= -0.4; s[o + VX] *= 0.7; s[o + VZ] *= 0.7; }
      const speed = Math.hypot(s[o + VX], s[o + VY], s[o + VZ]), k = age / s[o], w = s[o + S_WID] * (1 - k * k);
      if (speed > 1e-3) Q.setFromUnitVectors(Z, V.set(s[o + VX] / speed, s[o + VY] / speed, s[o + VZ] / speed)); else Q.identity();
      M.compose(P.set(s[o + PX], s[o + PY], s[o + PZ]), Q, S.set(w, w, w + Math.min(s[o + S_LEN], speed * 0.045) * (1 - k * 0.5))).toArray(mats, n * 16);
      cols[n * 3] = s[o + CR]; cols[n * 3 + 1] = s[o + CG]; cols[n * 3 + 2] = s[o + CB];
      n++;
    }
    if (n || mesh.count) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; }
    mesh.count = n;
  }
}

const FIRE_VERT = /* glsl */ `
attribute vec3 iHot;
varying vec3 vN, vC, vE, vH;
#include <fog_pars_vertex>
void main() {
  vC = instanceColor;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vN = normalMatrix * mat3(instanceMatrix) * normal;
  vE = -mvPosition.xyz;
  vH = mat3(viewMatrix) * iHot;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

/**
 * Fire is its own light, and the light is in the middle of the blast: each ball is hot on the side that faces
 * the middle and darker at its edge, so a heap of them reads as lumps of flame with a glowing inside.
 */
const FIRE_FRAG = /* glsl */ `
varying vec3 vN, vC, vE, vH;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec3 n = normalize(vN);
  // vH also carries how much heat is left in its length: the glowing side shrinks away as the ball burns out.
  float heat = length(vH), cool = 1.05 - 0.8 * heat;
  float rim = dot(n, normalize(vE)), hot = dot(n, vH / max(heat, 1e-4)), aa = fwidth(rim) + 0.004;
  vec3 col = mix(vC * vec3(0.82, 0.4, 0.3), vC, smoothstep(0.36 - aa, 0.36 + aa, rim));
  col = mix(col, mix(vC, vec3(1.0, 0.95, 0.66), 0.72), smoothstep(cool - aa, cool + aa, hot));
  col = mix(col, vec3(1.0, 0.98, 0.86), smoothstep(cool + 0.55 - aa, cool + 0.55 + aa, hot));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const fireMaterial = (): THREE.Material => new THREE.ShaderMaterial({ uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog), vertexShader: FIRE_VERT, fragmentShader: FIRE_FRAG, fog: true });

/** Smoke takes the scene's light (so it dims at night) but in three hard tones, which gives a plain ball some form. */
function smokeMaterial(): THREE.Material {
  const tones = new Uint8Array([120, 120, 120, 255, 120, 120, 120, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
  const map = new THREE.DataTexture(tones, 4, 1, THREE.RGBAFormat);
  map.minFilter = map.magFilter = THREE.NearestFilter;
  map.needsUpdate = true;
  return new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: map });
}

/** Cartoon smoke and fire: solid balls that pop up, swell, drift and are eaten away, turning from one colour to another. */
class Puffs extends Slots {
  readonly mesh: THREE.InstancedMesh;
  /** For fire: which way the middle of its blast lies from each ball. */
  private readonly hot: THREE.InstancedBufferAttribute | null = null;
  constructor(cap: number, mat: THREE.Material, detail: number, fire: boolean) {
    super(cap, P_N);
    this.mesh = instanced(new THREE.IcosahedronGeometry(1, detail), mat, cap, false);
    if (fire) {
      this.hot = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      this.hot.setUsage(THREE.DynamicDrawUsage);
      this.mesh.geometry.setAttribute('iHot', this.hot);
    }
  }

  step(dt: number): void {
    const { s, cap, mesh, hot } = this;
    const mats = mesh.instanceMatrix.array as Float32Array, cols = mesh.instanceColor!.array as Float32Array;
    let n = 0;
    for (let i = 0, o = 0; i < cap; i++, o += P_N) {
      if (s[o] <= 0) continue;
      const age = (s[o + AGE] += dt);
      if (age >= s[o]) { s[o] = 0; continue; }
      if (age < 0) continue;
      const drag = Math.max(0, 1 - s[o + P_DRAG] * dt);
      s[o + VX] *= drag; s[o + VY] *= drag; s[o + VZ] *= drag;
      s[o + PX] += s[o + VX] * dt; s[o + PY] += (s[o + VY] + s[o + P_RISE]) * dt; s[o + PZ] += s[o + VZ] * dt;
      const k = age / s[o];
      const pop = k < 0.16 ? 1 - (1 - k / 0.16) ** 3 : 1 + (s[o + P_SWELL] - 1) * ((k - 0.16) / 0.84);
      const gone = k > 0.5 ? 1 - ((k - 0.5) / 0.5) ** 2 : 1;
      const size = s[o + P_SIZE] * pop * gone;
      M.makeScale(size, size, size).setPosition(s[o + PX], s[o + PY], s[o + PZ]).toArray(mats, n * 16);
      cols[n * 3] = s[o + CR] + (s[o + P_R1] - s[o + CR]) * k;
      cols[n * 3 + 1] = s[o + CG] + (s[o + P_R1 + 1] - s[o + CG]) * k;
      cols[n * 3 + 2] = s[o + CB] + (s[o + P_R1 + 2] - s[o + CB]) * k;
      if (hot) { const heat = Math.max(0.02, 1 - k * 1.25); hot.array[n * 3] = s[o + P_HX] * heat; hot.array[n * 3 + 1] = s[o + P_HX + 1] * heat; hot.array[n * 3 + 2] = s[o + P_HX + 2] * heat; }
      n++;
    }
    if (n || mesh.count) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; if (hot) hot.needsUpdate = true; }
    mesh.count = n;
  }
}

/**
 * Muzzle flashes: a burst of spikes, the longest along the barrel, that jumps out and is gone in a few frames.
 * Drawn twice, a near-white core and a larger shell in the weapon's colour of which only the inside shows,
 * so the colour reads as an outline round the white from every side.
 */
class Flares extends Slots {
  readonly mesh: THREE.InstancedMesh;
  readonly hull: THREE.InstancedMesh;
  constructor(cap: number) {
    super(cap, L_N);
    const spike = (r: number, len: number, tilt: number, roll: number): THREE.BufferGeometry => new THREE.ConeGeometry(r, len, 5).translate(0, len / 2, 0).rotateX(Math.PI / 2 - tilt).rotateZ(roll).toNonIndexed();
    const parts = [spike(0.17, 1, 0, 0), spike(0.2, 0.2, Math.PI, 0), new THREE.OctahedronGeometry(0.2, 0)];
    for (let i = 0; i < 5; i++) parts.push(spike(0.085, i % 2 ? 0.42 : 0.58, i % 2 ? 1.25 : 0.95, (i / 5) * TAU));
    for (const g of parts) g.deleteAttribute('uv');
    const geo = mergeGeometries(parts)!;
    this.mesh = instanced(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), cap, false);
    this.hull = instanced(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.BackSide }), cap, false);
  }

  step(dt: number): void {
    const { s, cap, mesh, hull } = this;
    const mats = mesh.instanceMatrix.array as Float32Array, cols = mesh.instanceColor!.array as Float32Array, shell = hull.instanceMatrix.array as Float32Array, tint = hull.instanceColor!.array as Float32Array;
    let n = 0;
    for (let i = 0, o = 0; i < cap; i++, o += L_N) {
      if (s[o] <= 0) continue;
      const age = (s[o + AGE] += dt);
      if (age >= s[o]) { s[o] = 0; continue; }
      if (age < 0) continue;
      const k = age / s[o], wide = s[o + L_WID] * (k < 0.3 ? 0.6 + 1.33 * k : 1 - ((k - 0.3) / 0.7) ** 2), long = s[o + L_LEN] * (0.5 + 0.5 * Math.min(1, k * 4)) * (1 - k * k * 0.6);
      Q.setFromUnitVectors(Z, V.set(s[o + L_DX], s[o + L_DX + 1], s[o + L_DX + 2])).multiply(Q2.setFromAxisAngle(Z, s[o + L_ROLL]));
      M.compose(P.set(s[o + PX], s[o + PY], s[o + PZ]), Q, S.set(wide, wide, long)).toArray(mats, n * 16);
      M.compose(P, Q, S.set(wide * 1.5, wide * 1.5, long * 1.22)).toArray(shell, n * 16);
      cols[n * 3] = 0.25 * s[o + CR] + 0.75; cols[n * 3 + 1] = 0.25 * s[o + CG] + 0.75; cols[n * 3 + 2] = 0.25 * s[o + CB] + 0.75;
      tint[n * 3] = s[o + CR]; tint[n * 3 + 1] = s[o + CG]; tint[n * 3 + 2] = s[o + CB];
      n++;
    }
    if (n || mesh.count) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; hull.instanceMatrix.needsUpdate = true; hull.instanceColor!.needsUpdate = true; }
    mesh.count = hull.count = n;
  }
}
const Q2 = new THREE.Quaternion();

const FLAT_VERT = /* glsl */ `
attribute vec3 iPos, iU, iV, iCol;
attribute vec4 iPar;
varying vec2 vQ;
varying vec3 vCol;
varying vec4 vPar;
#include <fog_pars_vertex>
void main() {
  vQ = position.xy;
  vCol = iCol;
  vPar = iPar;
  #ifdef BILLBOARD
    // Faces whichever camera is drawing (there are two in split-screen) and steps a little toward it, out of whatever blew up.
    float c = cos(iU.z), s = sin(iU.z);
    vec4 mvPosition = viewMatrix * vec4(iPos, 1.0);
    mvPosition.xyz -= normalize(mvPosition.xyz) * iV.x;
    mvPosition.xy += mat2(c, s, -s, c) * (position.xy * iU.xy);
  #else
    vec4 mvPosition = viewMatrix * vec4(iPos + iU * position.x + iV * position.y, 1.0);
  #endif
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

/** Every flat effect is a hard-edged paper cut-out drawn in a square: par = (what, progress 0..1, seed, opacity). */
const FLAT_FRAG = /* glsl */ `
varying vec2 vQ;
varying vec3 vCol;
varying vec4 vPar;
#include <common>
#include <fog_pars_fragment>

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
/** 1 where v is under edge, with a pixel of softness. */
float cut(float edge, float v, float aa) { return 1.0 - smoothstep(edge - aa, edge + aa, v); }
/** How far along one of n petals round the middle the angle is (0 at a tip, 1 in a valley), and which petal (y). */
vec2 petal(float ang, float n, float turn) {
  float u = ang / 6.2831853 * n + turn;
  return vec2(abs(fract(u) - 0.5) * 2.0, mod(floor(u), n));
}

void main() {
  float kind = vPar.x, k = vPar.y, seed = vPar.z;
  float r = length(vQ), ang = atan(vQ.y, vQ.x);
  vec2 dir = vQ / max(r, 1e-4);
  float aa = fwidth(r) + 1e-4;
  vec3 hi = mix(vCol, vec3(1.0), 0.6), col = vCol;
  float a = 0.0;

  if (kind < 0.5) {
    // Shockwave: a ring that thins as it spreads and breaks up at the end.
    float w = 0.15 * (1.0 - k) * (1.0 - k) + 0.012, mid = 0.97 - w;
    a = cut(w, abs(r - mid), aa) * step(smoothstep(0.55, 1.0, k) * 0.8, noise(dir * 4.0 + seed * 31.0) + 0.2);
    col = mix(vCol, hi, cut(w * 0.4, abs(r - mid - w * 0.3), aa));
  } else if (kind < 1.5) {
    // Scorch: a soot star with a darker heart.
    float edge = 0.48 + 0.2 * noise(dir * 2.2 + seed * 37.0) + 0.3 * pow(noise(dir * 7.0 + seed * 11.0), 2.0);
    float heart = cut(edge * 0.6, r, aa);
    a = cut(edge, r, aa) * mix(0.5, 0.88, heart);
    col = mix(vCol * 1.6 + 0.04, vCol, heart);
  } else if (kind < 2.5) {
    // Puddle: a lobed splat with a darker rim, a highlight and a few thrown drops.
    float edge = 0.56 + 0.2 * noise(dir * 1.8 + seed * 23.0) + 0.14 * noise(dir * 4.5 + seed * 5.0);
    a = cut(edge, r, aa);
    col = mix(vCol * 0.62, vCol, cut(edge - 0.075, r, aa));
    vec2 h = vQ - edge * vec2(-0.22, 0.3);
    col = mix(col, hi, cut(0.11, length(vec2(h.x * 0.55 + h.y * 0.3, h.y - h.x * 0.2)), aa));
    col = mix(col, hi, cut(0.035, length(vQ - edge * vec2(0.3, -0.12)), aa));
    for (int i = 0; i < 5; i++) {
      float fi = float(i), da = fi * 1.31 + seed * 40.0, dr = 0.78 + 0.16 * hash(vec2(fi, seed * 7.0)), ds = 0.035 + 0.05 * hash(vec2(seed * 3.0, fi));
      float drop = cut(ds, length(vQ - dr * vec2(cos(da), sin(da))), aa);
      col = mix(col, vCol, drop * (1.0 - a));
      a = max(a, drop);
    }
  } else if (kind < 3.5) {
    // Frost: a six-armed crystal with barbs, on a small plate of ice.
    float sect = 6.2831853 / 6.0, fold = abs(mod(ang + seed * 6.0, sect) - sect * 0.5);
    vec2 p = r * vec2(cos(fold), sin(fold));
    float grow = 0.35 + 0.65 * min(1.0, k * 8.0);
    float arm = cut(0.055 * (1.0 - p.x / (0.96 * grow)), p.y, aa) * step(p.x, 0.96 * grow);
    float barb = max(cut(1.0, abs(p.x - 0.5 * grow) / 0.1 + p.y / 0.17, aa * 8.0), cut(1.0, abs(p.x - 0.74 * grow) / 0.07 + p.y / 0.11, aa * 10.0));
    float plate = cut(0.2 + 0.07 * cos(fold * 6.0), r, aa);
    a = max(max(arm, barb), plate);
    col = mix(vCol, vec3(1.0), max(plate, arm) * 0.7);
  } else if (kind < 4.5) {
    // Flash: one solid ragged burst.
    a = cut(0.78 + 0.22 * petal(ang, 9.0, seed).x, r, aa);
  } else if (kind < 5.5) {
    // Comic star: uneven spikes in three flat tones.
    vec2 pt = petal(ang, 11.0, seed * 7.0);
    float len = 0.5 + 0.5 * hash(vec2(pt.y, floor(seed * 91.0)));
    float edge = 0.3 + (len - 0.3) * pow(1.0 - pt.x, 1.7);
    a = cut(edge, r, aa);
    col = mix(vCol, hi, cut(edge * 0.7, r, aa));
    col = mix(col, vec3(1.0), cut(edge * 0.42, r, aa));
  } else if (kind < 6.5) {
    // Blot: a wet burst with round lobes.
    vec2 pt = petal(ang, 7.0, seed * 5.0);
    float len = 0.68 + 0.32 * hash(vec2(pt.y, floor(seed * 57.0)));
    float edge = 0.46 + (len - 0.46) * (0.5 + 0.5 * cos(pt.x * 3.14159));
    a = cut(edge, r, aa);
    col = mix(vCol, hi, cut(edge * 0.62, r, aa));
    col = mix(col, vec3(1.0), cut(edge * 0.3, r, aa));
  } else {
    // Crackle: forked lightning that redraws itself a few times before it goes.
    float flick = seed + floor(k * 4.0) * 0.37;
    float best = 1e3, taper = 0.0;
    for (int i = 0; i < 5; i++) {
      float fi = float(i), base = fi * 1.2566 + flick * 20.0 + 0.6 * hash(vec2(fi, flick));
      float len = 0.55 + 0.42 * hash(vec2(flick, fi));
      float path = base + 0.34 * (abs(fract(r * 3.3 + hash(vec2(fi, flick * 3.0))) - 0.5) - 0.25) * 2.0;
      float d = abs(mod(ang - path + 3.14159, 6.2831853) - 3.14159) * r + step(len, r);
      if (d < best) { best = d; taper = 1.0 - r / len; }
    }
    float w = 0.026 + 0.06 * max(taper, 0.0);
    a = max(cut(w, best, aa), cut(0.13, r, aa));
    col = mix(vCol, vec3(1.0), max(cut(w * 0.45, best, aa), cut(0.08, r, aa)));
  }

  a *= vPar.w;
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

/** Cut-outs drawn on one square each: lying on a surface (rings, scorch marks, puddles, frost) or always facing the camera (flashes, stars). */
class Flats extends Slots {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly attrs: THREE.InstancedBufferAttribute[] = [];
  constructor(cap: number, private readonly billboard: boolean) {
    super(cap, F_N);
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    for (const [name, size] of [['iPos', 3], ['iU', 3], ['iV', 3], ['iCol', 3], ['iPar', 4]] as const) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      this.geo.setAttribute(name, a);
      this.attrs.push(a);
    }
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog), vertexShader: FLAT_VERT, fragmentShader: FLAT_FRAG, defines: billboard ? { BILLBOARD: '' } : {},
      transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: true,
      // Marks lie in the surface they are on: pull them toward the eye so they do not flicker with it.
      polygonOffset: !billboard, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = billboard ? 3 : 1;
    this.mesh.userData.noInk = true;
  }

  step(dt: number): void {
    const { s, cap, billboard, attrs, geo } = this;
    const pos = attrs[0].array as Float32Array, u = attrs[1].array as Float32Array, w = attrs[2].array as Float32Array, col = attrs[3].array as Float32Array, par = attrs[4].array as Float32Array;
    let n = 0;
    for (let i = 0, o = 0; i < cap; i++, o += F_N) {
      if (s[o] <= 0) continue;
      const age = (s[o + AGE] += dt);
      if (age >= s[o]) { s[o] = 0; continue; }
      if (age < 0) continue;
      const k = age / s[o], grow = s[o + F_GROW];
      // Marks and rings spread out and stay; flashes (no spreading time given) jump to full size and shrink away.
      const size = grow > 0 ? s[o + F_S0] + (s[o + F_S1] - s[o + F_S0]) * (1 - (1 - Math.min(1, age / grow)) ** 3) : s[o + F_S1] * (k < 0.2 ? 0.6 + 2 * k : 1 - ((k - 0.2) / 0.8) ** 3);
      const fade = s[o + F_FADE], a = n * 3, b = n * 4;
      pos[a] = s[o + PX]; pos[a + 1] = s[o + PY]; pos[a + 2] = s[o + PZ];
      if (billboard) { u[a] = u[a + 1] = size; u[a + 2] = s[o + F_ROT]; w[a] = s[o + F_BIAS]; }
      else {
        u[a] = s[o + F_UX] * size; u[a + 1] = s[o + F_UX + 1] * size; u[a + 2] = s[o + F_UX + 2] * size;
        w[a] = s[o + F_WX] * size; w[a + 1] = s[o + F_WX + 1] * size; w[a + 2] = s[o + F_WX + 2] * size;
      }
      col[a] = s[o + CR]; col[a + 1] = s[o + CG]; col[a + 2] = s[o + CB];
      par[b] = s[o + F_KIND]; par[b + 1] = k; par[b + 2] = s[o + F_SEED]; par[b + 3] = fade > 0 ? Math.min(1, (s[o] - age) / fade) : 1;
      n++;
    }
    if (n) for (const at of attrs) at.needsUpdate = true;
    geo.instanceCount = n;
  }
}

// --- Debris shapes: about one metre across, sized when thrown. White parts take the chunk's colour, grey parts a darker tone of it. ---

function part(geo: THREE.BufferGeometry, tint = 0xffffff, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), S.set(sx, sy, sz)));
  COL.setHex(tint);
  const n = g.getAttribute('position').count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = COL.r; c[i * 3 + 1] = COL.g; c[i * 3 + 2] = COL.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.deleteAttribute('uv');
  return g;
}
const fuse = (...parts: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(parts)!;

class Helix extends THREE.Curve<THREE.Vector3> {
  constructor(private readonly r: number, private readonly h: number, private readonly turns: number) { super(); }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const a = t * this.turns * TAU;
    return target.set(Math.cos(a) * this.r, (t - 0.5) * this.h, Math.sin(a) * this.r);
  }
}

/** Moves a finished shape, colours and all. */
function turned(geo: THREE.BufferGeometry, x: number, y: number, z: number, ry: number): THREE.BufferGeometry {
  return geo.applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), S.set(1, 1, 1)));
}

/** One sneaker, toe toward +z, with a scorched hole where the ankle was. */
function shoeGeo(): THREE.BufferGeometry {
  return fuse(
    part(new THREE.BoxGeometry(0.24, 0.07, 0.6), 0xf3efe5, 0, 0.035, 0), part(new THREE.SphereGeometry(0.2, 12, 8), 0xd35250, 0, 0.13, 0.1, 0, 0, 0, 0.58, 0.55, 1),
    part(new THREE.SphereGeometry(0.13, 10, 8), 0xf3efe5, 0, 0.1, 0.24, 0, 0, 0, 0.86, 0.62, 0.75), part(new THREE.CylinderGeometry(0.115, 0.125, 0.26, 10), 0xd35250, 0, 0.21, -0.15),
    part(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 10), 0x1d1b2a, 0, 0.345, -0.15), part(new THREE.BoxGeometry(0.17, 0.025, 0.04), 0xf3efe5, 0, 0.235, 0.02), part(new THREE.BoxGeometry(0.17, 0.025, 0.04), 0xf3efe5, 0, 0.215, 0.09),
  );
}

/** One feeler leaning off a skullcap, with its bobble. */
function stalk(x: number, z: number, rx: number, rz: number, len: number): THREE.BufferGeometry[] {
  const d = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(rx, 0, rz));
  return [part(new THREE.CylinderGeometry(0.03, 0.045, len, 6), 0x8f8f8f, x + d.x * len * 0.5, 0.1 + d.y * len * 0.5, z + d.z * len * 0.5, rx, 0, rz), part(new THREE.SphereGeometry(0.13, 10, 8), 0xffffff, x + d.x * len, 0.1 + d.y * len, z + d.z * len)];
}

function gearGeo(): THREE.BufferGeometry {
  const shape = new THREE.Shape(), teeth = 8;
  for (let i = 0; i < teeth * 4; i++) {
    const a = ((i - 0.5) / (teeth * 4)) * TAU, r = i % 4 < 2 ? 0.5 : 0.37;
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r); else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.15, 0, TAU, true);
  shape.holes.push(hole);
  return part(new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false, curveSegments: 10 }), 0xffffff, 0, 0, -0.08);
}

const SHAPES = {
  plate: () => fuse(part(new THREE.BoxGeometry(1, 0.12, 0.7)), part(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 8), 0xa0a0a0, -0.34, 0.08, 0.22), part(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 8), 0xa0a0a0, 0.34, 0.08, -0.22), part(new THREE.BoxGeometry(0.5, 0.03, 0.08), 0x8a8a8a, 0, 0.07, 0)),
  bolt: () => fuse(part(new THREE.CylinderGeometry(0.15, 0.15, 0.8, 8), 0xd0d0d0, 0, -0.1, 0), part(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 6), 0xffffff, 0, 0.42, 0), part(new THREE.CylinderGeometry(0.19, 0.19, 0.08, 8), 0x9a9a9a, 0, -0.28, 0), part(new THREE.CylinderGeometry(0.19, 0.19, 0.08, 8), 0x9a9a9a, 0, -0.44, 0)),
  spring: () => part(new THREE.TubeGeometry(new Helix(0.3, 0.95, 4), 44, 0.07, 5)),
  gear: gearGeo,
  head: () => fuse(
    part(new THREE.BoxGeometry(0.9, 0.72, 0.8)), part(new THREE.BoxGeometry(0.74, 0.24, 0.06), 0x2a2a2a, 0, 0.06, 0.41),
    part(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 10), 0xffffff, -0.18, 0.06, 0.45, Math.PI / 2), part(new THREE.CylinderGeometry(0.085, 0.085, 0.05, 10), 0xffffff, 0.18, 0.06, 0.45, Math.PI / 2),
    part(new THREE.BoxGeometry(0.4, 0.05, 0.05), 0x2a2a2a, 0, -0.2, 0.41), part(new THREE.CylinderGeometry(0.13, 0.13, 0.16, 8), 0x707070, -0.5, 0, 0, 0, 0, Math.PI / 2), part(new THREE.CylinderGeometry(0.13, 0.13, 0.16, 8), 0x707070, 0.5, 0, 0, 0, 0, Math.PI / 2),
    part(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 6), 0x707070, 0.2, 0.52, 0, 0, 0, -0.2), part(new THREE.SphereGeometry(0.09, 10, 8), 0xffffff, 0.235, 0.7, 0),
    part(new THREE.CylinderGeometry(0.2, 0.24, 0.16, 10), 0x555555, 0, -0.43, 0), part(new THREE.TubeGeometry(new Helix(0.12, 0.3, 2.5), 20, 0.035, 5), 0x8a8a8a, 0.05, -0.6, 0),
  ),
  flake: () => part(new THREE.BoxGeometry(1, 0.05, 0.6)),
  shard: () => part(new THREE.CylinderGeometry(0.025, 0.11, 1, 4), 0xffffff, 0, 0, 0, 0, 0.4, 0, 1, 1, 0.45),
  blob: () => fuse(part(new THREE.IcosahedronGeometry(0.5, 2)), part(new THREE.IcosahedronGeometry(0.3, 1), 0xffffff, 0.32, 0.14, 0.1), part(new THREE.IcosahedronGeometry(0.2, 1), 0xffffff, -0.3, -0.2, 0.22)),
  wheel: () => fuse(part(new THREE.TorusGeometry(0.36, 0.17, 8, 18), 0x2c2b36), part(new THREE.CylinderGeometry(0.25, 0.25, 0.2, 12), 0x98a3af, 0, 0, 0, Math.PI / 2), part(new THREE.CylinderGeometry(0.1, 0.1, 0.26, 8), 0xdde2e8, 0, 0, 0, Math.PI / 2)),
  door: () => fuse(part(new THREE.BoxGeometry(1, 0.42, 0.07), 0xffffff, 0, -0.19, 0), part(new THREE.BoxGeometry(0.08, 0.4, 0.07), 0xffffff, -0.46, 0.2, 0), part(new THREE.BoxGeometry(0.08, 0.4, 0.07), 0xffffff, 0.46, 0.2, 0, 0, 0, 0), part(new THREE.BoxGeometry(1, 0.07, 0.07), 0xffffff, 0, 0.385, 0), part(new THREE.BoxGeometry(0.86, 0.34, 0.03), 0x44505c, 0, 0.19, 0), part(new THREE.BoxGeometry(0.16, 0.04, 0.11), 0x3a3a3a, 0.3, -0.06, 0), part(new THREE.BoxGeometry(0.9, 0.04, 0.09), 0x808080, 0, -0.3, 0)),
  // What is left of somebody. Each must read from any side, since it lands facing wherever it likes.
  shoes: () => fuse(turned(shoeGeo(), -0.2, 0, 0, 0.32), turned(shoeGeo(), 0.2, 0, 0.06, -0.4)),
  hat: () => fuse(
    part(new THREE.CylinderGeometry(0.62, 0.67, 0.05, 18), 0xffffff, 0, 0.03, 0, 0.05, 0, 0.04), part(new THREE.CylinderGeometry(0.24, 0.36, 0.42, 14), 0xffffff, 0, 0.25, 0),
    part(new THREE.CylinderGeometry(0.335, 0.365, 0.11, 14), 0x565656, 0, 0.115, 0), part(new THREE.BoxGeometry(0.15, 0.14, 0.03), 0xdadada, 0, 0.115, 0.355), part(new THREE.BoxGeometry(0.03, 0.14, 0.15), 0xdadada, -0.355, 0.115, 0),
    part(new THREE.CylinderGeometry(0.15, 0.245, 0.4, 12), 0xffffff, 0.04, 0.56, 0.02, 0, 0, -0.26), part(new THREE.CylinderGeometry(0.08, 0.155, 0.36, 10), 0xffffff, 0.16, 0.8, 0.05, 0.2, 0, -0.8),
    part(new THREE.ConeGeometry(0.085, 0.34, 10), 0xffffff, 0.37, 0.89, 0.1, 0.3, 0, -1.7), part(new THREE.SphereGeometry(0.08, 10, 8), 0xdadada, 0.54, 0.86, 0.13),
  ),
  antennae: () => fuse(part(new THREE.SphereGeometry(0.3, 14, 8, 0, TAU, 0, Math.PI / 2), 0xcfcfcf, 0, 0, 0, 0, 0, 0, 1, 0.55, 1), ...stalk(0.13, 0.05, 0.3, -0.55, 0.72), ...stalk(-0.12, -0.05, -0.35, 0.6, 0.6)),
} as const;

/** How far from its middle a creature's feet are, and how big its blast reads, both for scale 1. */
const HALF: Record<BlastKind, number> = { human: 0.8, alien: 0.6, robot: 0.85, slug: 0.4, wizard: 0.88, prop: 0, rocket: 0, car: 0.7 };
const REACH: Record<BlastKind, number> = { human: 1.25, alien: 1.1, robot: 1.5, slug: 1.2, wizard: 1.3, prop: 0.9, rocket: 3, car: 3.2 };

/**
 * Builds the effect pools and adds them to the scene. `ground` is the terrain height; `floorAt`, if given, returns the
 * height of the first solid surface at or below a point (a floor slab, a roof), so debris of a blast indoors or up on a
 * building lands there instead of dropping through to the terrain. In lite mode about a third of everything is kept.
 */
export function createFx(scene: THREE.Scene, ground: GroundFn, lite: boolean, floorAt?: (x: number, y: number, z: number) => number): Fx {
  const cap = (n: number): number => Math.max(2, Math.round(lite ? n / 3 : n));
  /** How many of something a burst throws: fewer in lite mode, so its smaller pools last as long. */
  const count = (n: number): number => (lite ? Math.max(1, Math.round(n * 0.4)) : n);
  const root = new THREE.Group();
  root.name = 'fx';
  scene.add(root);

  const chunkMat = toonInstanced();
  chunkMat.vertexColors = true;
  const chunks = (shape: keyof typeof SHAPES, n: number, lie: number, restX = 0, restZ = 0): Chunks => {
    const c = new Chunks(SHAPES[shape](), chunkMat, cap(n), lie, restX, restZ);
    root.add(c.mesh);
    return c;
  };
  const plates = chunks('plate', 48, 0.07), bolts = chunks('bolt', 48, 0.3, 0, Math.PI / 2), springs = chunks('spring', 18, 0.36, 0, Math.PI / 2), gears = chunks('gear', 18, 0.08, Math.PI / 2);
  const heads = chunks('head', 6, 0.36), flakes = chunks('flake', 160, 0.03), shards = chunks('shard', 72, 0.05, 0, Math.PI / 2), blobs = chunks('blob', 64, 0.3);
  const wheels = chunks('wheel', 12, 0.17, Math.PI / 2), doors = chunks('door', 8, 0.04, Math.PI / 2), shoes = chunks('shoes', 8, 0), hats = chunks('hat', 8, 0), antennae = chunks('antennae', 8, 0);
  const solids = [plates, bolts, springs, gears, heads, flakes, shards, blobs, wheels, doors, shoes, hats, antennae];
  const smokes = new Puffs(cap(168), smokeMaterial(), lite ? 1 : 3, false), fires = new Puffs(cap(120), fireMaterial(), lite ? 1 : 3, true);
  const hot = new Sparks(cap(256)), flares = new Flares(cap(18)), marks = new Flats(cap(72), false), glints = new Flats(cap(54), true);
  root.add(smokes.mesh, fires.mesh, hot.mesh, flares.hull, flares.mesh, marks.mesh, glints.mesh);

  // A blast lights up what is around it for a moment. Two lamps are plenty; lite mode does without.
  const lamps = lite ? [] : [new THREE.PointLight(0xffc27a, 0, 20, 2), new THREE.PointLight(0xffc27a, 0, 20, 2)];
  const lampAge = [1, 1], lampPow = [0, 0];
  for (const l of lamps) root.add(l);
  // Recent blasts that still shake a camera: x, y, z, power, age, seconds it lasts, reach in metres.
  const QN = 7, quakes = new Float32Array(8 * QN);
  let quakeNext = 0;

  // Where the debris being thrown right now may land: the blast's own spot and floor.
  let bx = 0, bz = 0, bf = 0;

  const paint = (s: Float32Array, o: number, hex: number, tone = 0): void => {
    COL.setHex(hex);
    if (tone) COL.offsetHSL(0, 0, tone);
    s[o + CR] = COL.r; s[o + CG] = COL.g; s[o + CB] = COL.b;
  };
  const chunk = (pool: Chunks, x: number, y: number, z: number, vx: number, vy: number, vz: number, sx: number, sy: number, sz: number, hex: number, tone: number, life: number, mode = TUMBLE, bounces = 2): void => {
    const s = pool.s, o = pool.take(), u = rnd() * 2 - 1, a = rnd() * TAU, q = Math.sqrt(1 - u * u);
    s[o] = life; s[o + AGE] = 0;
    s[o + PX] = x; s[o + PY] = y; s[o + PZ] = z; s[o + VX] = vx; s[o + VY] = vy; s[o + VZ] = vz;
    s[o + K_AX] = q * Math.cos(a); s[o + K_AX + 1] = u; s[o + K_AX + 2] = q * Math.sin(a);
    s[o + K_ANG] = rnd() * TAU; s[o + K_SPIN] = rr(6, 15) * (mode === FLUTTER ? 1.5 : 1);
    s[o + K_SX] = sx; s[o + K_SY] = sy; s[o + K_SZ] = sz;
    s[o + K_MODE] = mode; s[o + K_BOUNCE] = bounces; s[o + K_CX] = bx; s[o + K_CZ] = bz; s[o + K_FY] = bf; s[o + K_REST] = 0; s[o + K_YAW] = rnd() * TAU;
    paint(s, o, hex, tone);
  };
  /** n chunks thrown outward and up from around (x, y, z). */
  const spray = (pool: Chunks, n: number, x: number, y: number, z: number, speed: number, lift: number, size: number, hex: number, tone: number, life: number, mode = TUMBLE, bounces = 2): void => {
    for (let i = count(n); i > 0; i--) {
      const az = rnd() * TAU, dy = rnd() * 1.1 - 0.2, h = Math.sqrt(Math.max(0, 1 - dy * dy)), v = speed * rr(0.45, 1), sx = size * rr(0.65, 1.3);
      chunk(pool, x + Math.cos(az) * h * size, y + dy * size, z + Math.sin(az) * h * size, Math.cos(az) * h * v, dy * v + lift * rr(0.6, 1.15), Math.sin(az) * h * v, sx, sx * rr(0.75, 1.2), sx * rr(0.7, 1.25), hex, rr(-tone, tone), life * rr(0.75, 1.2), mode, bounces);
    }
  };
  const spark = (x: number, y: number, z: number, vx: number, vy: number, vz: number, len: number, wid: number, hex: number, life: number, grav: number, drag = 1.6, delay = 0): void => {
    const s = hot.s, o = hot.take();
    s[o] = life; s[o + AGE] = -delay;
    s[o + PX] = x; s[o + PY] = y; s[o + PZ] = z; s[o + VX] = vx; s[o + VY] = vy; s[o + VZ] = vz;
    s[o + S_LEN] = len; s[o + S_WID] = wid; s[o + S_GRAV] = grav; s[o + S_DRAG] = drag; s[o + S_FY] = bf;
    paint(s, o, hex);
  };
  /** n sparks round the direction (dx, dy, dz); spread 0 is a jet, 1 and more a full burst. */
  const sparks = (n: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, spread: number, speed: number, hex: number, life = 0.4, len = 0.45, wid = 0.05, grav = 9): void => {
    for (let i = count(n); i > 0; i--) {
      const u = rnd() * 2 - 1, a = rnd() * TAU, q = Math.sqrt(1 - u * u);
      const vx = dx + q * Math.cos(a) * spread, vy = dy + u * spread, vz = dz + q * Math.sin(a) * spread, v = (speed * rr(0.4, 1)) / (Math.hypot(vx, vy, vz) || 1);
      spark(x, y, z, vx * v, vy * v, vz * v, len * rr(0.6, 1.2), wid, hex, life * rr(0.6, 1.2), grav);
    }
  };
  const puffOf = (pool: Puffs, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, hex0: number, hex1: number, life: number, delay = 0, rise = 0.6, drag = 2.4, swell = 1.45, o = pool.take()): void => {
    const s = pool.s;
    s[o] = life; s[o + AGE] = -delay;
    s[o + PX] = x; s[o + PY] = y; s[o + PZ] = z; s[o + VX] = vx; s[o + VY] = vy; s[o + VZ] = vz;
    s[o + P_SIZE] = size; s[o + P_RISE] = rise; s[o + P_DRAG] = drag; s[o + P_SWELL] = swell;
    COL.setHex(hex1);
    s[o + P_R1] = COL.r; s[o + P_R1 + 1] = COL.g; s[o + P_R1 + 2] = COL.b;
    paint(s, o, hex0);
  };
  /** A ball of fire of radius about r: a heap of lumps that start pale yellow and burn down through orange to dark red as they spread. */
  const fireball = (x: number, y: number, z: number, r: number, n: number, life: number): void => {
    for (let i = count(n); i > 0; i--) {
      const u = rnd() * 1.6 - 0.6, a = rnd() * TAU, q = Math.sqrt(Math.max(0, 1 - u * u)), d = r * rr(0.25, 0.8), v = r * rr(0.6, 2), o = fires.take();
      puffOf(fires, x + q * Math.cos(a) * d, y + u * d, z + q * Math.sin(a) * d, q * Math.cos(a) * v, u * v, q * Math.sin(a) * v, r * rr(0.2, 0.42), i % 3 ? 0xffb52e : 0xffd24a, i % 2 ? 0xb83214 : 0xe0621c, life * rr(0.6, 1.1), rr(0, 0.06), 1.2, 3.2, 1.3, o);
      fires.s[o + P_HX] = -q * Math.cos(a); fires.s[o + P_HX + 1] = -u; fires.s[o + P_HX + 2] = -q * Math.sin(a);
    }
  };
  /** Smoke that keeps coming for `span` seconds and climbs. */
  const column = (x: number, y: number, z: number, n: number, size: number, hex0: number, hex1: number, life: number, span: number): void => {
    const m = count(n);
    for (let i = 0; i < m; i++) puffOf(smokes, x + rr(-0.8, 0.8) * size, y + rr(0, 0.8) * size, z + rr(-0.8, 0.8) * size, rr(-0.7, 0.7), rr(0.4, 1.2), rr(-0.7, 0.7), size * rr(0.55, 1.15), hex0, hex1, life * rr(0.75, 1.15), 0.05 + (i / m) * span + rr(0, 0.06), 1.5, 1.2, 1.6);
  };
  const flat = (pool: Flats, kind: number, x: number, y: number, z: number, s0: number, s1: number, grow: number, life: number, hex: number, fade = 0, delay = 0, bias = 0): void => {
    const s = pool.s, o = pool.take();
    s[o] = life; s[o + AGE] = -delay;
    s[o + PX] = x; s[o + PY] = y; s[o + PZ] = z;
    s[o + F_UX] = TU.x; s[o + F_UX + 1] = TU.y; s[o + F_UX + 2] = TU.z; s[o + F_WX] = TW.x; s[o + F_WX + 1] = TW.y; s[o + F_WX + 2] = TW.z;
    s[o + F_S0] = s0; s[o + F_S1] = s1; s[o + F_GROW] = grow; s[o + F_KIND] = kind; s[o + F_SEED] = rnd(); s[o + F_FADE] = fade; s[o + F_ROT] = rnd() * TAU; s[o + F_BIAS] = bias;
    paint(s, o, hex);
  };
  /** A cut-out facing the camera that jumps to `size` and shrinks away. */
  const glint = (kind: number, x: number, y: number, z: number, size: number, life: number, hex: number, bias = 0.2, delay = 0): void => flat(glints, kind, x, y, z, 0, size, 0, life, hex, 0, delay, bias);
  /** A ring facing the camera that goes from radius s0 to s1. */
  const hoop = (x: number, y: number, z: number, s0: number, s1: number, life: number, hex: number, delay = 0): void => flat(glints, RING, x, y, z, s0, s1, life, life, hex, 0, delay, 0.1);
  /** A cut-out lying on the surface through (x, y, z) whose normal is (nx, ny, nz). */
  const mark = (kind: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, s0: number, s1: number, grow: number, life: number, hex: number, fade = 0): void => {
    TU.set(0, Math.abs(ny) > 0.9 ? 0 : 1, Math.abs(ny) > 0.9 ? 1 : 0);
    TW.set(nx, ny, nz).cross(TU).normalize();
    TU.crossVectors(TW, V.set(nx, ny, nz)).normalize();
    flat(marks, kind, x + nx * 0.03, y + ny * 0.03, z + nz * 0.03, s0, s1, grow, life, hex, fade);
  };
  /** Leaves the floor's normal under the current blast in N: straight up on a slab, the slope of the terrain otherwise. */
  const floorNormal = (x: number, z: number): void => {
    if (bf - ground(x, z) > 0.02) N.set(0, 1, 0);
    else N.set(ground(x - 0.4, z) - ground(x + 0.4, z), 0.8, ground(x, z - 0.4) - ground(x, z + 0.4)).normalize();
  };
  /** A muzzle flash `len` long along (dx, dy, dz), its side spikes reaching about `wid`. */
  const flash = (x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, wid: number, hex: number, life = 0.07): void => {
    const s = flares.s, o = flares.take();
    s[o] = life; s[o + AGE] = 0;
    s[o + PX] = x; s[o + PY] = y; s[o + PZ] = z; s[o + L_DX] = dx; s[o + L_DX + 1] = dy; s[o + L_DX + 2] = dz;
    s[o + L_LEN] = len; s[o + L_WID] = wid; s[o + L_ROLL] = rnd() * TAU;
    paint(s, o, hex);
  };
  const quake = (x: number, y: number, z: number, power: number, reach: number, life: number): void => {
    const o = quakeNext * QN;
    quakeNext = (quakeNext + 1) % 8;
    quakes[o] = x; quakes[o + 1] = y; quakes[o + 2] = z; quakes[o + 3] = power; quakes[o + 4] = 0; quakes[o + 5] = life; quakes[o + 6] = reach;
  };
  const light = (x: number, y: number, z: number, hex: number, power: number): void => {
    if (!lamps.length) return;
    const i = lampAge[0] >= lampAge[1] ? 0 : 1;
    lamps[i].position.set(x, y + 0.4, z);
    lamps[i].color.setHex(hex);
    lamps[i].distance = 8 + 16 * power;
    lampAge[i] = 0; lampPow[i] = power;
  };
  const splat: Splat = (x, y, z, size, r, g, b) => {
    // A goo blob has landed: it becomes a puddle of its own colour where it fell.
    TU.set(1, 0, 0); TW.set(0, 0, -1);
    const s = marks.s, o = marks.take();
    s[o] = rr(6, 9); s[o + AGE] = 0;
    s[o + PX] = x; s[o + PY] = y + 0.03; s[o + PZ] = z;
    s[o + F_UX] = 1; s[o + F_UX + 1] = 0; s[o + F_UX + 2] = 0; s[o + F_WX] = 0; s[o + F_WX + 1] = 0; s[o + F_WX + 2] = -1;
    s[o + F_S0] = size * 0.6; s[o + F_S1] = size * rr(1.7, 2.6); s[o + F_GROW] = 0.14; s[o + F_KIND] = PUDDLE; s[o + F_SEED] = rnd(); s[o + F_FADE] = 2; s[o + F_ROT] = 0; s[o + F_BIAS] = 0;
    s[o + CR] = r; s[o + CG] = g; s[o + CB] = b;
  };

  return {
    explode(kind, x, y, z, color, scale = 1) {
      const R = REACH[kind] * scale, g = ground(x, z), feet = y - HALF[kind] * scale, slab = HALF[kind] ? feet - g : 0;
      bx = x; bz = z;
      // Without floorAt: feet a little above the terrain mean a ground-floor slab; anything higher is taken for flying.
      bf = floorAt ? Math.max(g, floorAt(x, y, z)) : slab > 0.04 && slab < 0.6 ? feet : g;
      const air = y - bf > HALF[kind] * scale + 2.4;
      const steel = 0x98a3af, dark = 0x57606d, brass = 0xc9a25a, soot = 0x1d1b2a;
      let ring = 0xfff6dc, power = 0.35, reach = 12;

      glint(FLASH, x, y, z, R * 0.95, 0.045, 0xffffff, 0.6); // two frames of white
      switch (kind) {
        case 'robot': {
          glint(STAR, x, y, z, R * 1.05, 0.2, 0xffc94a, 0.5, 0.035);
          spray(bolts, 10, x, y, z, 7.5, 4.5, 0.1 * scale, steel, 0.08, 2.8);
          spray(plates, 6, x, y, z, 6.5, 4.5, 0.3 * scale, color, 0.07, 3.2);
          spray(plates, 3, x, y, z, 6, 4, 0.24 * scale, dark, 0.05, 3.2);
          spray(springs, 3, x, y, z, 4.5, 6, 0.17 * scale, steel, 0.05, 3.2, TUMBLE, 3);
          spray(gears, 3, x, y, z, 6, 5, 0.22 * scale, brass, 0.05, 3.2);
          // The head goes straight up, spinning, and comes down last.
          chunk(heads, x, y + 0.5 * scale, z, rr(-1.6, 1.6), 9, rr(-1.6, 1.6), 0.46 * scale, 0.46 * scale, 0.46 * scale, color, 0, 4.4, TUMBLE, 2);
          sparks(22, x, y, z, 0, 0.35, 0, 1, 9, 0xffe27a, 0.5);
          sparks(8, x, y, z, 0, 0.5, 0, 1, 12, 0xffffff, 0.35);
          fireball(x, y, z, R * 0.5, 9, 0.38);
          if (!air) column(x, bf + 0.3 * scale, z, 14, 0.3 * scale, 0x9a97a6, 0x55525f, 1.3, 1.3);
          power = 0.6; reach = 18;
          break;
        }
        case 'slug': {
          glint(BLOT, x, y, z, R, 0.22, shade(color, 0.12), 0.5, 0.035);
          spray(blobs, 14, x, y, z, 5.5, 4, 0.2 * scale, color, 0.08, 3, SPLAT, 0);
          for (let i = count(5); i > 0; i--) puffOf(smokes, x + rr(-0.3, 0.3) * R, y + rr(-0.2, 0.3) * R, z + rr(-0.3, 0.3) * R, rr(-2.5, 2.5), rr(0.5, 2), rr(-2.5, 2.5), 0.17 * scale * rr(0.6, 1.1), shade(color, 0.22), shade(color, 0.1), rr(0.25, 0.4), 0, 0.4, 4);
          ring = shade(color, 0.15); power = 0.3;
          break;
        }
        case 'car': {
          glint(STAR, x, y, z, R * 1.1, 0.26, 0xffa02e, 0.9, 0.035);
          fireball(x, y + 0.2 * scale, z, R * 0.62, 30, 0.85);
          column(x, y, z, 18, 0.7 * scale, 0x6a6775, 0x2e2c38, 2.2, 1.9);
          for (let i = 0; i < 4; i++) {
            const a = (i + 0.5) * (TAU / 4) + rr(-0.3, 0.3), v = rr(4, 7), sz = 0.62 * scale;
            chunk(wheels, x + Math.cos(a) * scale, y, z + Math.sin(a) * scale, Math.cos(a) * v, rr(6, 9.5), Math.sin(a) * v, sz, sz, sz, 0xffffff, 0, 5, TUMBLE, 3);
          }
          for (let i = 0; i < 2; i++) {
            const a = rnd() * TAU, v = rr(5, 8), sz = 0.95 * scale;
            chunk(doors, x + Math.cos(a) * scale, y + 0.3 * scale, z + Math.sin(a) * scale, Math.cos(a) * v, rr(6, 8), Math.sin(a) * v, sz, sz, sz, color, 0, 4.5);
          }
          spray(plates, 8, x, y, z, 9, 6, 0.36 * scale, color, 0.08, 3.6);
          spray(bolts, 8, x, y, z, 10, 6, 0.11 * scale, steel, 0.08, 3);
          spray(gears, 2, x, y, z, 7, 6, 0.24 * scale, dark, 0.05, 3.4);
          sparks(30, x, y, z, 0, 0.3, 0, 1, 13, 0xffe27a, 0.6);
          power = 1; reach = 46;
          break;
        }
        case 'rocket': {
          glint(STAR, x, y, z, R * 0.8, 0.24, color, 0.8, 0.035);
          fireball(x, y, z, R * 0.5, 20, 0.6);
          column(x, y, z, 10, 0.5 * scale, 0x8d8a99, 0x4a4856, 1.5, 0.9);
          spray(plates, 5, x, y, z, 9, 5, 0.17 * scale, 0xb8c0c8, 0.06, 2.6);
          spray(shards, 7, x, y, z, 10, 5, 0.24 * scale, 0x6d7a4a, 0.08, 2.3, TUMBLE, 1);
          sparks(24, x, y, z, 0, 0.3, 0, 1, 14, 0xffe27a, 0.55);
          power = 0.9; reach = 38;
          break;
        }
        case 'prop': {
          glint(STAR, x, y, z, R * 0.8, 0.16, shade(color, 0.12), 0.4, 0.035);
          spray(shards, 12, x, y, z, 6, 4, 0.26 * scale, color, 0.1, 2.4, TUMBLE, 1);
          spray(flakes, 6, x, y, z, 4.5, 3, 0.1 * scale, shade(color, -0.1), 0.06, 1.8, FLUTTER, 0);
          for (let i = count(5); i > 0; i--) puffOf(smokes, x + rr(-0.3, 0.3) * R, y + rr(-0.2, 0.3) * R, z + rr(-0.3, 0.3) * R, rr(-1.6, 1.6), rr(0.2, 1.2), rr(-1.6, 1.6), 0.3 * scale * rr(0.7, 1.1), 0xe4dccb, 0xbdb4a2, rr(0.45, 0.7));
          power = 0.2; reach = 8;
          break;
        }
        default: {
          // Somebody, not something: a comic-book pop, confetti in their colour, and one thing left behind.
          glint(BLOT, x, y, z, R * 1.05, 0.3, 0xe9edf2, 0.3, 0.02);
          glint(STAR, x, y, z, R, 0.24, color, 0.5, 0.035);
          for (let i = 0, n = count(8); i < n; i++) {
            const a = (i / n) * TAU + rr(-0.2, 0.2), c = Math.cos(a), sn = Math.sin(a), up = rr(-0.15, 0.3) * R, sz = 0.17 * scale * rr(0.8, 1.2), life = rr(0.34, 0.5);
            puffOf(smokes, x + c * R * 0.3, y + up, z + sn * R * 0.3, c * 4.4, rr(0.2, 1.4), sn * 4.4, sz, 0xffffff, 0xdfe4ea, life, 0.03, 0.5, 4);
            puffOf(smokes, x + c * R * 0.22 + rr(-0.1, 0.1), y + up + sz * 0.8, z + sn * R * 0.22 + rr(-0.1, 0.1), c * 3.6, rr(0.6, 1.6), sn * 3.6, sz * 0.62, 0xffffff, 0xdfe4ea, life * 0.85, 0.05, 0.5, 4);
          }
          spray(flakes, 26, x, y, z, 7, 4.6, 0.12 * scale, color, 0.12, 2.7, FLUTTER, 0);
          spray(flakes, 8, x, y, z, 7, 4.6, 0.1 * scale, 0xffffff, 0, 2.7, FLUTTER, 0);
          spray(flakes, 8, x, y, z, 7, 4.6, 0.1 * scale, COL.setHex(color).offsetHSL(0.45, 0, 0.06).getHex(), 0.05, 2.7, FLUTTER, 0);
          const left = kind === 'wizard' ? hats : kind === 'alien' ? antennae : shoes, sz = (kind === 'wizard' ? 0.56 : kind === 'alien' ? 0.5 : 0.56) * scale;
          chunk(left, x, y - HALF[kind] * 0.35 * scale, z, 0, 2.4, 0, sz, sz, sz, left === shoes ? 0xffffff : color, 0, 5.5, LEFTOVER, 1);
          if (!air && left === shoes) for (let i = 0; i < 10; i++) puffOf(smokes, x + rr(-0.12, 0.12) * scale, bf + 0.22 * scale, z + rr(-0.1, 0.1) * scale, rr(-0.2, 0.2), 0.3, rr(-0.2, 0.2), 0.07 * scale * rr(0.7, 1.2), 0xe6e7ec, 0xa9a8b4, 0.8, 0.55 + i * 0.36, 0.9, 1, 1.25);
          ring = shade(color, 0.2);
        }
      }
      if (air) hoop(x, y, z, R * 0.3, R * 1.5, 0.36, ring);
      else {
        floorNormal(x, z);
        mark(RING, x, bf, z, N.x, N.y, N.z, R * 0.25, R * 1.7, 0.42, 0.42, ring);
        if (kind === 'slug') mark(PUDDLE, x, bf, z, N.x, N.y, N.z, R * 0.3, R * 0.95, 0.22, 11, color, 2.5);
        else if (kind === 'robot' || kind === 'car' || kind === 'rocket') mark(SCORCH, x, bf, z, N.x, N.y, N.z, R * 0.3, R * (kind === 'rocket' ? 0.6 : 0.95), 0.12, 14, soot, 3);
      }
      quake(x, y, z, power, reach * Math.max(0.5, scale), 0.3 + 0.4 * power);
      light(x, y, z, kind === 'slug' ? shade(color, 0.1) : 0xffc27a, power);
    },

    impact(x, y, z, nx, ny, nz, color, weapon) {
      const ox = x + nx * 0.07, oy = y + ny * 0.07, oz = z + nz * 0.07, pale = shade(color, 0.16);
      bx = x; bz = z; bf = ny > 0.7 ? y : ground(x, z);
      switch (weapon) {
        case 'goo':
          mark(PUDDLE, x, y, z, nx, ny, nz, 0.1, rr(0.38, 0.52), 0.12, 8, color, 2);
          glint(BLOT, ox, oy, oz, 0.3, 0.14, pale, 0.1);
          for (let i = count(5); i > 0; i--) { const sz = rr(0.05, 0.09); chunk(blobs, ox, oy, oz, nx * 2 + rr(-2, 2), ny * 2 + rr(0.5, 3), nz * 2 + rr(-2, 2), sz, sz, sz, color, rr(-0.06, 0.06), 2, SPLAT, 0); }
          break;
        case 'freeze':
          mark(FROST, x, y, z, nx, ny, nz, 0.15, rr(0.6, 0.8), 0.16, 5, 0xbfe8ff, 1.5);
          for (let i = count(4); i > 0; i--) { const sz = rr(0.16, 0.24); chunk(shards, ox, oy, oz, nx * 2.5 + rr(-2, 2), ny * 2.5 + rr(0.5, 3), nz * 2.5 + rr(-2, 2), sz, sz, sz * 1.6, 0xe6f7ff, 0, 1.3, TUMBLE, 1); }
          puffOf(smokes, ox, oy, oz, nx * 0.9, 0.3, nz * 0.9, 0.06, 0xffffff, 0xcfeaf7, 0.45);
          sparks(4, ox, oy, oz, nx, ny, nz, 0.8, 4, 0xffffff, 0.3, 0.18, 0.03, 3);
          break;
        case 'arc':
          glint(CRACKLE, ox, oy, oz, rr(0.42, 0.58), 0.13, color, 0.1);
          sparks(4, ox, oy, oz, nx, ny, nz, 0.9, 7, 0xe8fbff, 0.22, 0.22, 0.025, 4);
          break;
        case 'shrinkray':
          // Its ring closes in instead of spreading.
          hoop(ox, oy, oz, 0.6, 0.06, 0.22, color);
          sparks(6, ox, oy, oz, nx, ny, nz, 1, 3, pale, 0.4, 0.14, 0.035, 0);
          break;
        case 'portal':
          // Electric: a crackle of lightning, a ring and a spray of green-white sparks.
          glint(CRACKLE, ox, oy, oz, rr(0.5, 0.66), 0.14, color, 0.1);
          hoop(ox, oy, oz, 0.15, 0.7, 0.24, color);
          sparks(8, ox, oy, oz, nx, ny, nz, 1, 4.5, 0xeaffd6, 0.4, 0.2, 0.03, 4);
          break;
        case 'wrench':
          glint(STAR, ox, oy, oz, 0.32, 0.14, 0xffd76a, 0.1);
          sparks(6, ox, oy, oz, nx, ny, nz, 0.9, 6, 0xffe27a, 0.3);
          break;
        case 'scatter':
          sparks(3, ox, oy, oz, nx, ny, nz, 0.9, 6, 0xffe2a0, 0.28, 0.22);
          puffOf(smokes, ox, oy, oz, nx * 1.2, ny * 1.2 + 0.2, nz * 1.2, 0.05, 0xe4dccb, 0xbdb4a2, 0.4);
          break;
        default:
          glint(STAR, ox, oy, oz, weapon === 'rocket' ? 0.4 : 0.24, 0.12, color, 0.1);
          sparks(6, ox, oy, oz, nx, ny, nz, 0.85, 6.5, pale, 0.32);
          puffOf(smokes, ox + nx * 0.1, oy + ny * 0.1, oz + nz * 0.1, nx * 1.4 + rr(-0.3, 0.3), ny * 1.4 + 0.4, nz * 1.4 + rr(-0.3, 0.3), 0.055, 0xe4dccb, 0xbdb4a2, 0.45, 0.03);
          if (weapon === 'laser') mark(SCORCH, x, y, z, nx, ny, nz, 0.04, rr(0.1, 0.15), 0.08, 6, 0x1d1b2a, 2);
      }
    },

    hit(x, y, z, color) {
      bx = x; bz = z; bf = ground(x, z);
      glint(STAR, x, y, z, 0.42, 0.15, color, 0.45);
      spray(flakes, 5, x, y, z, 3.5, 2.6, 0.07, color, 0.1, 1.2, FLUTTER, 0);
      sparks(4, x, y, z, 0, 0.5, 0, 1, 4.5, 0xffffff, 0.25, 0.18, 0.03);
    },

    muzzle(x, y, z, dx, dy, dz, color, weapon) {
      const pale = shade(color, 0.16);
      bx = x; bz = z; bf = ground(x, z);
      switch (weapon) {
        case 'wrench': break;
        case 'arc':
          flash(x, y, z, dx, dy, dz, 0.3, 0.22, color, 0.05);
          glint(CRACKLE, x + dx * 0.1, y + dy * 0.1, z + dz * 0.1, 0.24, 0.09, color, 0.05);
          sparks(2, x, y, z, dx, dy, dz, 0.5, 8, 0xe8fbff, 0.16, 0.2, 0.025, 2);
          break;
        case 'scatter':
          flash(x, y, z, dx, dy, dz, 0.8, 0.75, color, 0.09);
          sparks(8, x, y, z, dx, dy, dz, 0.35, 14, 0xffe2a0, 0.25, 0.3, 0.03, 6);
          for (let i = 0; i < 2; i++) puffOf(smokes, x + dx * 0.3, y + dy * 0.3, z + dz * 0.3, dx * rr(1, 2.5) + rr(-0.4, 0.4), dy * 2 + rr(0.1, 0.5), dz * rr(1, 2.5) + rr(-0.4, 0.4), rr(0.12, 0.17), 0xe7e3dc, 0xb9b5b0, rr(0.4, 0.6), 0.03);
          quake(x, y, z, 0.12, 4, 0.15);
          break;
        case 'goo':
          glint(BLOT, x + dx * 0.1, y + dy * 0.1, z + dz * 0.1, 0.22, 0.12, pale, 0.05);
          for (let i = count(3); i > 0; i--) { const sz = rr(0.035, 0.06); chunk(blobs, x, y, z, dx * rr(2, 5) + rr(-1, 1), dy * 3 + rr(0, 1.5), dz * rr(2, 5) + rr(-1, 1), sz, sz, sz, color, 0, 2, SPLAT, 0); }
          break;
        case 'freeze':
          flash(x, y, z, dx, dy, dz, 0.5, 0.45, 0x9fdcff);
          for (let i = 0; i < 3; i++) puffOf(smokes, x + dx * 0.2, y + dy * 0.2, z + dz * 0.2, dx * rr(1.5, 4) + rr(-0.5, 0.5), dy * 3 + rr(-0.3, 0.3), dz * rr(1.5, 4) + rr(-0.5, 0.5), rr(0.09, 0.15), 0xffffff, 0xcfeaf7, rr(0.3, 0.5), 0, -0.3);
          sparks(3, x, y, z, dx, dy, dz, 0.5, 6, 0xffffff, 0.3, 0.16, 0.03, 4);
          break;
        case 'shrinkray':
          flash(x, y, z, dx, dy, dz, 0.45, 0.22, color, 0.06);
          hoop(x + dx * 0.12, y + dy * 0.12, z + dz * 0.12, 0.34, 0.05, 0.16, color);
          hoop(x + dx * 0.3, y + dy * 0.3, z + dz * 0.3, 0.22, 0.04, 0.16, pale, 0.04);
          break;
        case 'rocket':
          flash(x, y, z, dx, dy, dz, 0.7, 0.7, 0xffa02e, 0.1);
          // The back-blast: smoke and sparks out of the other end of the tube.
          for (let i = 0; i < 5; i++) puffOf(smokes, x - dx * 0.8, y - dy * 0.8, z - dz * 0.8, -dx * rr(1.5, 5) + rr(-0.6, 0.6), -dy * 3 + rr(0, 0.8), -dz * rr(1.5, 5) + rr(-0.6, 0.6), rr(0.16, 0.26), 0xe7e3dc, 0x8d8c98, rr(0.5, 0.9), i * 0.02);
          sparks(6, x - dx * 0.7, y - dy * 0.7, z - dz * 0.7, -dx, -dy, -dz, 0.4, 9, 0xffe27a, 0.3);
          quake(x, y, z, 0.2, 6, 0.2);
          break;
        case 'portal':
          flash(x, y, z, dx, dy, dz, 0.5, 0.5, color, 0.08);
          glint(CRACKLE, x + dx * 0.12, y + dy * 0.12, z + dz * 0.12, 0.3, 0.1, color, 0.05);
          hoop(x + dx * 0.15, y + dy * 0.15, z + dz * 0.15, 0.08, 0.36, 0.18, pale);
          sparks(6, x, y, z, dx, dy, dz, 0.7, 6, 0xeaffd6, 0.3, 0.2, 0.03, 4);
          break;
        default:
          flash(x, y, z, dx, dy, dz, 0.6, 0.34, color);
          glint(STAR, x + dx * 0.05, y + dy * 0.05, z + dz * 0.05, 0.15, 0.07, pale, 0.05);
          sparks(2, x, y, z, dx, dy, dz, 0.4, 9, pale, 0.18, 0.2, 0.025, 3);
      }
    },

    portal(x, y, z, color) {
      const pale = shade(color, 0.2);
      bx = x; bz = z; bf = -1e9;
      glint(FLASH, x, y, z, 0.55, 0.045, 0xffffff, 0.4);
      glint(STAR, x, y, z, 0.75, 0.2, color, 0.35, 0.035);
      glint(CRACKLE, x, y, z, 1.3, 0.2, color, 0.3, 0.02);
      glint(CRACKLE, x, y, z, 0.9, 0.16, 0xeaffd6, 0.3, 0.12);
      hoop(x, y, z, 0.2, 1.9, 0.5, color);
      hoop(x, y, z, 0.1, 1.35, 0.45, pale, 0.12);
      // Motes rush in from all round and vanish into the middle.
      for (let i = count(18); i > 0; i--) {
        const u = rnd() * 2 - 1, a = rnd() * TAU, q = Math.sqrt(1 - u * u), d = rr(1.4, 2.3), life = rr(0.28, 0.5), v = d / life;
        spark(x + q * Math.cos(a) * d, y + u * d, z + q * Math.sin(a) * d, -q * Math.cos(a) * v, -u * v, -q * Math.sin(a) * v, 0.34, 0.045, i % 3 ? color : 0xffffff, life, 0, 0, rr(0, 0.25));
      }
      quake(x, y, z, 0.15, 8, 0.3);
    },

    puff(x, y, z, color, size = 0.35) {
      puffOf(smokes, x, y, z, rr(-0.25, 0.25), 0.3, rr(-0.25, 0.25), size, color, shade(color, -0.1), 0.45 + size * 0.5);
    },

    update(dt) {
      for (const c of solids) c.step(dt, ground, splat);
      smokes.step(dt); fires.step(dt); hot.step(dt); flares.step(dt); marks.step(dt); glints.step(dt);
      for (let o = 0; o < quakes.length; o += QN) if (quakes[o + 3] > 0 && (quakes[o + 4] += dt) >= quakes[o + 5]) quakes[o + 3] = 0;
      for (let i = 0; i < lamps.length; i++) {
        const k = Math.min(1, (lampAge[i] += dt) / 0.28);
        lamps[i].intensity = lampPow[i] * 30 * (1 - k) * (1 - k);
      }
    },

    shake(x, y, z) {
      let most = 0;
      for (let o = 0; o < quakes.length; o += QN) {
        const power = quakes[o + 3];
        if (power <= 0) continue;
        const near = 1 - Math.hypot(x - quakes[o], y - quakes[o + 1], z - quakes[o + 2]) / quakes[o + 6], left = 1 - quakes[o + 4] / quakes[o + 5];
        if (near > 0) most = Math.max(most, power * near * near * left * left);
      }
      return Math.min(1, most);
    },
  };
}
