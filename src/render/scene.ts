import * as THREE from 'three';
import type { World } from '../world/town';
import { DIMENSIONS } from '../world/dimensions';
import { C } from '../world/palette';
import { CRAG_ROAD } from '../world/terrain';
import { Look } from './look';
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
  /** Shadows, lamp light and shade under roofs (full quality only): see render/look.ts. Also at scene.userData.look. */
  look: Look;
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

  // Depth: a band of haze low down, a far row of small clouds half lost in it, then the two near rows.
  col = mix(col, mix(horizon, vec3(1.0), 0.22), (1.0 - smoothstep(0.0, 0.16, dir.y)) * 0.5 * above);
  vec2 far = cloudRow(dir, 0.075, 13.0, 0.06, 0.71);
  col = mix(col, mix(horizon, mix(cloudShade, cloudColor, far.y), 0.55), far.x * cloudAmt * 0.85);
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
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * The cobbled road up the crag, as a skin over the ground: metre squares within 4.5 m of the road's centre line, each
 * corner lifted to the ground's own height, so the surface climbs as smoothly as the benched slope under it. (Slabs
 * of blocks would have to step.) Only the part north of town is drawn here; in town the road is flat blocks.
 */
function cragRoadMesh(world: World): THREE.Mesh {
  const g = world.ground, HALF = 4, north = -world.extent;
  const index = new Map<number, number>(), pos: number[] = [], rgb: number[] = [], tris: number[] = [];
  const cobble = new THREE.Color(0x6f6a77), worn = new THREE.Color(0x837d86), col = new THREE.Color();
  const vertex = (x: number, z: number): number => {
    const key = Math.round(x * 2) * 4096 + Math.round(z * 2);
    let v = index.get(key);
    if (v === undefined) {
      v = pos.length / 3;
      index.set(key, v);
      pos.push(x, g(x, z) + 0.07, z);
      col.copy(cobble).lerp(worn, noise(x / 5, z / 5) * 0.7).toArray(rgb, v * 3);
    }
    return v;
  };
  const done = new Set<number>();
  for (let s = 0; s + 1 < CRAG_ROAD.length; s++) {
    const [ax, az] = CRAG_ROAD[s]!, [bx, bz] = CRAG_ROAD[s + 1]!, last = s + 2 === CRAG_ROAD.length;
    // The last leg runs on over the rock to the bridge.
    for (let x = Math.round(Math.min(ax, bx)) - HALF; x <= Math.round(Math.max(ax, bx)) + HALF; x++) for (let z = Math.round(Math.min(az, bz)) - (last ? HALF + 2 : HALF); z <= Math.round(Math.max(az, bz)) + HALF; z++) {
      if (z + 0.5 > north || done.has(x * 4096 + z)) continue;
      done.add(x * 4096 + z);
      const a = vertex(x - 0.5, z - 0.5), b = vertex(x + 0.5, z - 0.5), c = vertex(x - 0.5, z + 0.5), d = vertex(x + 0.5, z + 0.5);
      tris.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  geo.setIndex(tris);
  geo.computeVertexNormals();
  const mat = toonVertex();
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  mat.polygonOffsetUnits = -4;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * The land north of the town square, where the crag stands: grass on low, gentle ground that carries on from the town's,
 * banded grey rock wherever it is steep or high, and a paler, wind-worn top. Finer than the town's ground, so the benched
 * road, the ravine and the rim of the summit keep their edges.
 */
function cragMesh(world: World): THREE.Mesh {
  // Only as wide as the town square: the crag is ±175 across, and east of 250 the river and the city lay their own ground.
  const b = world.bounds, x0 = Math.max(b.minX, -world.extent), x1 = Math.min(b.maxX, world.extent), z0 = b.minZ, z1 = -world.extent;
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, cell = 2;
  const geo = new THREE.PlaneGeometry(w, d, Math.round(w / cell), Math.round(d / cell)).rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  const rgb = new Float32Array(pos.count * 3);
  const grass = new THREE.Color(C.grass), shade = new THREE.Color(C.grassDark), dry = new THREE.Color(0xa9b56a), alp = new THREE.Color(0x9aae7c);
  const rock = new THREE.Color(0x8f8b96), seam = new THREE.Color(0x75717f), pale = new THREE.Color(0xb3aeb0), top = new THREE.Color(0xb9c39a), col = new THREE.Color(), stone = new THREE.Color();
  const g = world.ground;
  let summit = 0;
  for (let i = 0; i < pos.count; i++) summit = Math.max(summit, g(pos.getX(i) + cx, pos.getZ(i) + cz));
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz, y = g(x, z);
    pos.setY(i, y);
    const steep = Math.hypot(g(x + 1, z) - g(x - 1, z), g(x, z + 1) - g(x, z - 1)) / 2;
    // The same mottled grass as in town (same noise, so the two meshes meet without a seam), thinning to alpine turf higher up.
    const patch = noise(x / 34, z / 34) * 0.65 + noise(x / 9 + 40, z / 9) * 0.35;
    const worn = noise(x / 80 + 11, z / 80 + 5);
    col.copy(grass).lerp(shade, THREE.MathUtils.smoothstep(patch, 0.35, 0.75) * 0.6).lerp(dry, worn * worn * 0.45).lerp(alp, THREE.MathUtils.smoothstep(y, 6, 40) * 0.7);
    // Rock in bands a few metres thick, like strata, with a dark seam under each band.
    const bed = (y + noise(x / 23, z / 23) * 5) / 6.5, f = bed - Math.floor(bed);
    stone.copy(rock).lerp(pale, noise(x / 15 + 7, z / 15) * 0.5 + THREE.MathUtils.smoothstep(y, 30, summit) * 0.25).lerp(seam, f < 0.22 ? 0.75 : 0);
    const bare = THREE.MathUtils.smoothstep(steep + THREE.MathUtils.smoothstep(y, 20, summit) * 0.22 + (patch - 0.5) * 0.16, 0.42, 0.62);
    col.lerp(stone, bare);
    // The flat summit: pale turf worn through to the stone.
    if (y > summit - 0.6) col.lerp(top, 0.75 * (1 - bare)).lerp(pale, THREE.MathUtils.smoothstep(noise(x / 6, z / 6), 0.55, 0.8) * 0.5);
    col.toArray(rgb, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, toonVertex());
  mesh.position.set(cx, 0, cz);
  mesh.receiveShadow = true;
  return mesh;
}

/** A nearby tone of a colour: darker or lighter, slightly greyer. */
function shift(hex: number, light: number): number {
  return new THREE.Color(hex).offsetHSL(0, -0.05, light).getHex();
}

/**
 * What lies past the edge of the map, so that from the air the land does not stop at a ruled line: an apron of rough
 * pasture running out into the haze, and a ring of low wooded hills standing on it. Scenery only (nobody can get there);
 * two draw calls.
 */
function horizon(world: World): THREE.Object3D[] {
  const b = world.bounds, OUT = 560, y = -0.06;
  // The apron: four strips round the map, a little below the ground's own edge.
  const pos: number[] = [];
  const quad = (x0: number, x1: number, z0: number, z1: number): void => { pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0); };
  quad(b.minX - OUT, b.maxX + OUT, b.maxZ, b.maxZ + OUT);
  quad(b.minX - OUT, b.maxX + OUT, b.minZ - OUT, b.minZ);
  quad(b.minX - OUT, b.minX, b.minZ, b.maxZ);
  quad(b.maxX, b.maxX + OUT, b.minZ, b.maxZ);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const apron = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: new THREE.Color(C.grassDark).lerp(new THREE.Color(C.grass), 0.35) }));
  apron.name = 'horizon-apron';
  apron.frustumCulled = false;
  apron.receiveShadow = false;
  // The hills: flattened half-spheres along the four sides, two ranks deep, sized and toned by where they stand.
  const hill = new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  const spots: [number, number, number, number, number][] = [];
  const rnd = (n: number): number => { const h = Math.sin(n * 127.1 + 311.7) * 43758.5453; return h - Math.floor(h); };
  const side = (x0: number, z0: number, x1: number, z1: number, nx: number, nz: number, seed: number): void => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 95);
    for (let rank = 0; rank < 2; rank++) for (let i = 0; i <= n; i++) {
      const k = seed + rank * 50 + i, t = (i + (rank ? 0.5 : 0)) / n, off = 90 + rank * 130 + rnd(k) * 60, r = 70 + rnd(k + 0.3) * 70 + rank * 30;
      spots.push([x0 + (x1 - x0) * t + nx * off, z0 + (z1 - z0) * t + nz * off, r, 16 + rnd(k + 0.6) * 26 + rank * 16, rnd(k + 0.9)]);
    }
  };
  side(b.minX, b.maxZ, b.maxX, b.maxZ, 0, 1, 1);
  side(b.minX, b.minZ, b.maxX, b.minZ, 0, -1, 200);
  side(b.minX, b.minZ, b.minX, b.maxZ, -1, 0, 400);
  side(b.maxX, b.minZ, b.maxX, b.maxZ, 1, 0, 600);
  const hills = new THREE.InstancedMesh(hill, new THREE.MeshLambertMaterial(), spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color(), wood = new THREE.Color(C.hedge), turf = new THREE.Color(C.grassDark);
  spots.forEach(([x, z, r, h, tone], i) => {
    hills.setMatrixAt(i, m.compose(p.set(x, y - 1, z), q, sc.set(r, h, r * (0.8 + tone * 0.4))));
    hills.setColorAt(i, col.copy(turf).lerp(wood, 0.3 + tone * 0.5));
  });
  hills.instanceMatrix.needsUpdate = true;
  if (hills.instanceColor) hills.instanceColor.needsUpdate = true;
  hills.name = 'horizon-hills';
  hills.frustumCulled = false;
  return [apron, hills];
}

export function buildScene(world: World): SceneKit {
  const scene = new THREE.Scene();
  const sky = new THREE.Color(0xc4dde6);
  scene.background = sky;
  // Far enough that the academy on its crag is a clear silhouette from the middle of town.
  scene.fog = new THREE.Fog(sky, 170, 900);
  const hemi = new THREE.HemisphereLight(0xe2ecf5, 0x8c8478, 1.5);
  const sun = new THREE.DirectionalLight(0xfff1d8, 1.7);
  sun.position.set(40, 80, 30);
  scene.add(hemi, sun);
  const { mesh, dome } = buildSky(sky);
  scene.add(mesh);

  // Ground follows the same height function the simulation uses.
  scene.add(groundMesh(world, 0, 0, world.extent * 2, 170, C.grass, C.grassDark, 0xa9b56a));
  if (world.bounds.minZ < -world.extent) scene.add(cragMesh(world), cragRoadMesh(world));
  scene.add(...horizon(world));
  for (const d of DIMENSIONS) scene.add(groundMesh(world, d.x, d.z, d.half * 2, 80, d.groundColor, shift(d.groundColor, -0.09), shift(d.groundColor, 0.06)));
  const look = new Look(scene, sun, world.blocks, world.ground);
  scene.userData.look = look;
  return { scene, sun, hemi, sky, skyDome: dome, look };
}
