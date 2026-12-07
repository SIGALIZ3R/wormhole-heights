import * as THREE from 'three';
import type { World } from '../world/town';
import { DIMENSIONS } from '../world/dimensions';
import { C } from '../world/palette';
import { toonVertex } from './toon';

/** What the sky dome is drawn from. applyTimeOfDay fills it in; without it (other dimensions) the dome is a plain gradient of `sky`. */
export interface SkyDome {
  uniforms: {
    zenith: { value: THREE.Color }; horizon: { value: THREE.Color };
    sunDir: { value: THREE.Vector3 }; sunColor: { value: THREE.Color }; sunAmt: { value: number };
    moonDir: { value: THREE.Vector3 }; moonAmt: { value: number }; starAmt: { value: number };
    cloudAmt: { value: number }; cloudColor: { value: THREE.Color }; cloudShade: { value: THREE.Color };
    time: { value: number };
  };
  /** Set by applyTimeOfDay, cleared once drawn: tells the dome its sun, moon and clouds are current. */
  live: boolean;
}

export interface SceneKit {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  /** Horizon and fog colour. */
  sky: THREE.Color;
  skyDome: SkyDome;
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww;
}`;

/** A painted backdrop: gradient, sun and crescent moon discs, stars, and flat-bottomed cut-out clouds in two tones. */
const SKY_FRAG = /* glsl */ `
uniform vec3 zenith, horizon, sunDir, sunColor, moonDir, cloudColor, cloudShade;
uniform float sunAmt, moonAmt, starAmt, cloudAmt, time;
varying vec3 vDir;

float hash1(float n) { return fract(sin(n * 91.345) * 47453.5453); }
vec3 hash3(vec3 p) { return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453); }

float puff(vec2 p) {
  float d = length(p - vec2(0.0, 0.18)) - 0.42;
  d = min(d, length(p - vec2(-0.5, 0.08)) - 0.3);
  d = min(d, length(p - vec2(0.48, 0.1)) - 0.33);
  d = min(d, length(p - vec2(-0.9, 0.0)) - 0.18);
  d = min(d, length(p - vec2(0.88, 0.0)) - 0.2);
  return max(d, -p.y - 0.03);
}

/** One ring of clouds at an elevation: x = coverage, y = lit part. */
vec2 cloudRow(vec3 dir, float elev, float n, float size, float seed) {
  float az = atan(dir.z, dir.x) / 6.2831853 * n + time * 0.004 + seed;
  float id = mod(floor(az), n);
  float s = size * (0.7 + 0.6 * hash1(id + 3.0 + seed));
  vec2 p = vec2((fract(az) - 0.5) * 6.2831853 / n, asin(clamp(dir.y, -1.0, 1.0)) - elev - 0.08 * hash1(id + 9.0 + seed)) / s;
  float keep = step(0.3, hash1(id + seed * 17.0));
  return keep * vec2(smoothstep(0.015, -0.015, puff(p)), smoothstep(0.015, -0.015, puff(p - vec2(-0.05, 0.1)) + 0.05));
}

void main() {
  vec3 dir = normalize(vDir);
  float up = max(dir.y, 0.0);
  vec3 col = mix(horizon, zenith, pow(up, 0.55));

  vec3 cell = floor(dir * 60.0);
  vec3 rnd = hash3(cell);
  float star = smoothstep(0.16, 0.04, length(fract(dir * 60.0) - 0.5 - (rnd - 0.5) * 0.6)) * step(0.6, rnd.x);
  col += star * starAmt * smoothstep(0.02, 0.25, dir.y) * (0.6 + 0.4 * sin(time * 1.7 + rnd.y * 40.0));

  float above = smoothstep(-0.03, 0.02, dir.y);
  float s = dot(dir, sunDir);
  col += sunColor * pow(max(s, 0.0), 20.0) * 0.28 * sunAmt;
  col = mix(col, sunColor, smoothstep(0.9982, 0.9986, s) * sunAmt * above);
  float moon = smoothstep(0.9988, 0.9991, dot(dir, moonDir));
  float bite = smoothstep(0.9988, 0.9991, dot(dir, normalize(moonDir + vec3(0.022, 0.012, 0.0))));
  col = mix(col, vec3(0.93, 0.92, 0.84), moon * (1.0 - bite) * moonAmt * above);

  vec2 c = max(cloudRow(dir, 0.2, 7.0, 0.14, 0.0), cloudRow(dir, 0.46, 5.0, 0.19, 0.37));
  col = mix(col, mix(cloudShade, cloudColor, c.y), c.x * cloudAmt);

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function buildSky(sky: THREE.Color): { mesh: THREE.Mesh; dome: SkyDome } {
  const dome: SkyDome = {
    uniforms: {
      zenith: { value: new THREE.Color(0x6aa3c8) }, horizon: { value: sky },
      sunDir: { value: new THREE.Vector3(0.3, 0.9, 0.3).normalize() }, sunColor: { value: new THREE.Color(0xfff6dc) }, sunAmt: { value: 1 },
      moonDir: { value: new THREE.Vector3(-0.3, -0.9, 0.3).normalize() }, moonAmt: { value: 0 }, starAmt: { value: 0 },
      cloudAmt: { value: 0.9 }, cloudColor: { value: new THREE.Color(0xf4f1ea) }, cloudShade: { value: new THREE.Color(0xcfd6de) },
      time: { value: 0 },
    },
    live: false,
  };
  const mat = new THREE.ShaderMaterial({ uniforms: dome.uniforms, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  mesh.userData.noInk = true;
  const hsl = { h: 0, s: 0, l: 0 };
  mesh.onBeforeRender = () => {
    const u = dome.uniforms;
    if (!dome.live) {
      // Somewhere applyTimeOfDay does not reach (another dimension): a bare gradient of the sky colour, stars if it is dark.
      sky.getHSL(hsl);
      u.zenith.value.setHSL(hsl.h, hsl.s, hsl.l * 0.6);
      u.sunAmt.value = u.moonAmt.value = u.cloudAmt.value = 0;
      u.starAmt.value = hsl.l < 0.22 ? 1 : 0;
    }
    dome.live = false;
    u.time.value = performance.now() / 1000;
  };
  return { mesh, dome };
}

function hash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth value noise, 0..1. */
function noise(x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = x - xi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** A square of ground following the height function, mottled between three close tones so it never reads as one flat sheet. */
function groundMesh(world: World, cx: number, cz: number, size: number, seg: number, base: number, shade: number, dry: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  const rgb = new Float32Array(pos.count * 3);
  const a = new THREE.Color(base), b = new THREE.Color(shade), c = new THREE.Color(dry), col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    pos.setY(i, world.ground(x, z));
    const patch = noise(x / 34, z / 34) * 0.65 + noise(x / 9 + 40, z / 9) * 0.35;
    const worn = noise(x / 80 + 11, z / 80 + 5);
    col.copy(a).lerp(b, THREE.MathUtils.smoothstep(patch, 0.35, 0.75) * 0.6).lerp(c, worn * worn * 0.45);
    col.toArray(rgb, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, toonVertex());
  mesh.position.set(cx, 0, cz);
  return mesh;
}

/** A nearby tone of a colour: darker or lighter, slightly greyer. */
function shift(hex: number, light: number): number {
  return new THREE.Color(hex).offsetHSL(0, -0.05, light).getHex();
}

export function buildScene(world: World): SceneKit {
  const scene = new THREE.Scene();
  const sky = new THREE.Color(0xc4dde6);
  scene.background = sky;
  scene.fog = new THREE.Fog(sky, 80, 360);
  const hemi = new THREE.HemisphereLight(0xe2ecf5, 0x8c8478, 1.5);
  const sun = new THREE.DirectionalLight(0xfff1d8, 1.7);
  sun.position.set(40, 80, 30);
  scene.add(hemi, sun);
  const { mesh, dome } = buildSky(sky);
  scene.add(mesh);

  // Ground follows the same height function the simulation uses.
  scene.add(groundMesh(world, 0, 0, world.extent * 2, 170, C.grass, C.grassDark, 0xa9b56a));
  for (const d of DIMENSIONS) scene.add(groundMesh(world, d.x, d.z, d.half * 2, 80, d.groundColor, shift(d.groundColor, -0.09), shift(d.groundColor, 0.06)));
  return { scene, sun, hemi, sky, skyDome: dome };
}
