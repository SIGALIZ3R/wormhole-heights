import * as THREE from 'three';

/**
 * Development viewer, not part of the game: draws ONE model, block set or effect with the game's own look
 * (toon materials, ink pass, the daytime sun) so it can be judged, and photographed by scripts/shot.mjs.
 * Open /preview.html?show=...; every option is listed in scripts/shot.mjs.
 *
 * It never imports game.ts, and it loads every sibling module lazily and by name: while others are mid-edit
 * a missing or broken module only breaks the mode that needs it. That is also why the sibling APIs are typed
 * loosely here, so this file keeps compiling whatever their signatures are today.
 */

/** A sibling's function, called on trust. */
type Fn = (...args: any[]) => any;
type Mod = Record<string, unknown>;

interface BlockLike {
  x: number; y: number; z: number; w: number; h: number; d: number; color: number;
  shape?: string; ghost?: boolean; glow?: boolean; inside?: boolean; detail?: boolean; tag?: string;
}

/** What a mode hands back: the subject is already in the scene. */
interface Stage {
  /** What to frame: a box, or loose points (x, y, z, x, y, z, ...). Without either, the subject's own vertices. */
  box?: THREE.Box3;
  points?: ArrayLike<number>;
  /** Default view: where the camera sits round the subject (degrees from +z toward +x, and above the horizon). */
  yaw?: number; pitch?: number; fov?: number; margin?: number;
  /** Background the mode prefers (a dimension's sky). */
  bg?: number;
  /** Lay the big ground disc at y = 0. */
  disc?: boolean;
  /** Animation time when the query gives none. */
  t?: number;
  /** Re-poses the subject for animation time t (seconds). Only ever called with t going forward. */
  animate?: (t: number) => void;
  /** Called before every draw with the camera (things that follow the eye). */
  before?: (camera: THREE.PerspectiveCamera) => void;
  /** `turn` orbits the camera instead of spinning the subject (worlds, whose ground does not spin with them). */
  orbit?: boolean;
  note?: string;
}

interface PreviewApi {
  /** Animation time, seconds. */
  time: number;
  /** Moves the animation to t (forward only for effects) and draws. */
  set(t: number): void;
  draw(): void;
  gpu: string;
  camera: THREE.PerspectiveCamera;
  scene: THREE.Scene;
  note: string;
}

const win = window as unknown as { __ready?: boolean; __error?: string; __preview?: PreviewApi };
const q = new URLSearchParams(location.search);
const has = (k: string): boolean => q.has(k) && q.get(k) !== '';
const str = (k: string, d: string): string => (has(k) ? q.get(k)! : d);
const num = (k: string, d: number): number => { const v = parseFloat(q.get(k) ?? ''); return Number.isFinite(v) ? v : d; };
const flag = (k: string, d: boolean): boolean => (q.has(k) ? !/^(0|false|off|no)$/i.test(q.get(k)!) : d);
const parseHex = (s: string): number => parseInt(s.replace(/^(#|0x)/i, ''), 16);
const hex = (k: string, d: number): number => { const v = has(k) ? parseHex(q.get(k)!) : NaN; return Number.isFinite(v) ? v : d; };
const nums = (k: string): number[] => (has(k) ? q.get(k)!.split(',').map(Number) : []);
const vec = (k: string): THREE.Vector3 | null => { const p = nums(k); return p.length === 3 && p.every(Number.isFinite) ? new THREE.Vector3(p[0], p[1], p[2]) : null; };
const RAD = Math.PI / 180;

function fail(e: unknown): void {
  const err = e as { stack?: string; message?: string; name?: string } | null;
  const text = err && typeof err === 'object' && err.message !== undefined
    ? (err.stack && err.stack.includes(err.message) ? err.stack : `${err.name ?? 'Error'}: ${err.message}\n${err.stack ?? ''}`)
    : String(e);
  win.__error = win.__error ? `${win.__error}\n\n${text}` : text;
  const pre = document.getElementById('err');
  if (pre) { pre.textContent = `preview.html?${q.toString()}\n\n${win.__error}`; pre.style.display = 'block'; }
  console.error(`[preview] ${text}`);
}
window.addEventListener('error', (e) => fail(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => fail(e.reason));

// Lazy by path: a file that does not exist is simply not in the table, a broken one rejects only when asked for.
const SOURCES = import.meta.glob(['./render/*.ts', './world/*.ts', './sim/*.ts', './core/*.ts', './systems/*.ts', './ui/*.ts']);

async function load(path: string): Promise<Mod> {
  const get = SOURCES[`./${path}.ts`];
  if (!get) throw new Error(`src/${path}.ts does not exist (yet)`);
  try { return (await get()) as Mod; } catch (e) {
    const m = e as Error;
    // A module the dev server could not compile arrives as a bare "failed to fetch": the reason is in the server's log.
    const why = /dynamically imported module|error loading/i.test(m?.message ?? '') ? ' (a syntax error or a bad import in it or in something it imports: see the [vite] lines printed by scripts/shot.mjs)' : '';
    throw new Error(`src/${path}.ts failed to load${why}: ${m?.message ?? e}${m?.stack ? `\n${m.stack}` : ''}`);
  }
}
const soft = (path: string): Promise<Mod | null> => load(path).catch((e) => { console.warn(`[preview] ${(e as Error).message.split('\n')[0]}`); return null; });
function fn(mod: Mod, name: string, path: string): Fn {
  const f = mod[name];
  if (typeof f !== 'function') throw new Error(`src/${path}.ts does not export ${name}() (it exports: ${Object.keys(mod).join(', ') || 'nothing'})`);
  return f as Fn;
}
/** The three.js object in whatever a builder returned: the object itself, or a rig's root. */
function rootOf(made: unknown, what: string): THREE.Object3D {
  const m = made as { isObject3D?: boolean; root?: THREE.Object3D; group?: THREE.Object3D } | null;
  if (m?.isObject3D) return m as unknown as THREE.Object3D;
  if (m?.root?.isObject3D) return m.root;
  if (m?.group?.isObject3D) return m.group;
  throw new Error(`${what} returned neither an Object3D nor a rig with .root`);
}

// --- The stage --------------------------------------------------------------

const scene = new THREE.Scene();
/** Everything a model mode builds goes in here, so `turn` can spin it. */
const subject = new THREE.Group();
scene.add(subject);
let toon: (color: number, glow?: boolean) => THREE.Material = (color, glow) => (glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshToonMaterial({ color }));
let toonVertex: () => THREE.Material = () => new THREE.MeshToonMaterial({ color: 0xffffff, vertexColors: true });
let C: Record<string, number> = {};
const pal = (name: string, d: number): number => C[name] ?? d;

/** World bounds of the visible meshes under `root` (hidden parts such as a saucer's beam do not count). */
function bounds(root: THREE.Object3D): THREE.Box3 {
  root.updateWorldMatrix(true, true);
  const out = new THREE.Box3(), part = new THREE.Box3();
  const visit = (o: THREE.Object3D): void => {
    if (!o.visible) return;
    const mesh = o as THREE.Mesh;
    if ((mesh.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine) && mesh.geometry) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox;
      if (bb && !bb.isEmpty() && Number.isFinite(bb.min.x) && Number.isFinite(bb.max.x)) out.union(part.copy(bb).applyMatrix4(o.matrixWorld));
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  if (out.isEmpty()) out.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
  return out;
}

/** World positions of the visible vertices under `root` (x, y, z, ...): what a tight frame has to contain. */
function cloud(root: THREE.Object3D): number[] {
  root.updateWorldMatrix(true, true);
  const out: number[] = [];
  const v = new THREE.Vector3();
  const visit = (o: THREE.Object3D): void => {
    if (!o.visible) return;
    const mesh = o as THREE.Mesh;
    const pos = (mesh.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine) && !(o as THREE.InstancedMesh).isInstancedMesh ? mesh.geometry?.getAttribute('position') : null;
    if (pos) {
      const step = Math.max(1, Math.ceil(pos.count / 60000));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (Number.isFinite(v.x + v.y + v.z)) out.push(v.x, v.y, v.z);
      }
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  return out;
}

function corners(box: THREE.Box3, out: number[] = []): number[] {
  for (let i = 0; i < 8; i++) out.push(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z);
  return out;
}

/**
 * Where to look and how far to stand back along `dir` (unit, from the subject toward the eye) so that every point
 * is in the picture and the picture is centred. `tv`, `th` are the tangents of half the vertical and horizontal field
 * of view. With `fixed`, the look-at point is given and only the distance is worked out.
 */
function frame(pts: ArrayLike<number>, dir: THREE.Vector3, tv: number, th: number, fixed: THREE.Vector3 | null): { target: THREE.Vector3; dist: number } {
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize(), up = new THREE.Vector3().crossVectors(dir, right);
  const n = Math.floor(pts.length / 3);
  const R = new Float64Array(n), U = new Float64Array(n), D = new Float64Array(n);
  let r0 = Infinity, r1 = -Infinity, u0 = Infinity, u1 = -Infinity, d0 = Infinity, d1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = pts[i * 3]!, y = pts[i * 3 + 1]!, z = pts[i * 3 + 2]!;
    const r = (R[i] = x * right.x + y * right.y + z * right.z), u = (U[i] = x * up.x + y * up.y + z * up.z), d = (D[i] = x * dir.x + y * dir.y + z * dir.z);
    r0 = Math.min(r0, r); r1 = Math.max(r1, r); u0 = Math.min(u0, u); u1 = Math.max(u1, u); d0 = Math.min(d0, d); d1 = Math.max(d1, d);
  }
  let rc = fixed ? fixed.dot(right) : (r0 + r1) / 2, uc = fixed ? fixed.dot(up) : (u0 + u1) / 2;
  const dc = fixed ? fixed.dot(dir) : (d0 + d1) / 2;
  let dist = 0;
  const back = (): void => {
    dist = 0;
    for (let i = 0; i < n; i++) dist = Math.max(dist, Math.abs(R[i]! - rc) / th + D[i]! - dc, Math.abs(U[i]! - uc) / tv + D[i]! - dc);
  };
  back();
  // Nearer points loom larger, so the middle of the bounds is not the middle of the picture: slide until it is.
  for (let pass = 0; pass < 6 && !fixed; pass++) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const z = dist - (D[i]! - dc);
      if (z < 1e-6) continue;
      const x = (R[i]! - rc) / z, y = (U[i]! - uc) / z;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    rc += ((x0 + x1) / 2) * dist; uc += ((y0 + y1) / 2) * dist;
    back();
  }
  return { target: new THREE.Vector3().addScaledVector(right, rc).addScaledVector(up, uc).addScaledVector(dir, dc), dist };
}

function hash(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/** Smooth value noise, 0..1 (the same mottling the game's ground uses). */
function noise(x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const fx = x - xi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Ground lower than this is not ground (dimensionGround answers -400 outside every island). */
const VOID = -200;
const shift = (color: number, light: number): THREE.Color => new THREE.Color(color).offsetHSL(0, -0.05, light);

/** A rectangle of ground following the height function, coloured like the game's. */
function terrain(ground: (x: number, z: number) => number, base: (x: number, z: number) => number, minX: number, maxX: number, minZ: number, maxZ: number, floorY: number): THREE.Mesh {
  const w = maxX - minX, d = maxZ - minZ, cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const cell = Math.max(0.75, Math.max(w, d) / 260);
  const geo = new THREE.PlaneGeometry(w, d, Math.max(2, Math.round(w / cell)), Math.max(2, Math.round(d / cell))).rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position');
  const rgb = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  const tones = new Map<number, [THREE.Color, THREE.Color, THREE.Color]>();
  const gone = new Uint8Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    let y = 0;
    try { y = ground(x, z); } catch { y = 0; }
    // Far below everything is the void between the map and the pocket dimensions: no land there.
    if (!(y > VOID)) gone[i] = 1;
    pos.setY(i, Number.isFinite(y) ? Math.max(y, floorY) : floorY);
    const key = base(x, z);
    let t = tones.get(key);
    if (!t) tones.set(key, (t = [new THREE.Color(key), shift(key, -0.07), shift(key, 0.05)]));
    const patch = noise(x / 34, z / 34) * 0.65 + noise(x / 9 + 40, z / 9) * 0.35;
    const worn = noise(x / 80 + 11, z / 80 + 5);
    col.copy(t[0]).lerp(t[1], THREE.MathUtils.smoothstep(patch, 0.35, 0.75) * 0.6).lerp(t[2], worn * worn * 0.45);
    col.toArray(rgb, i * 3);
  }
  const index = geo.getIndex()!, kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (!gone[a] && !gone[b] && !gone[c]) kept.push(a, b, c);
  }
  geo.setIndex(kept);
  geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, toonVertex());
  mesh.position.set(cx, 0, cz);
  return mesh;
}

/** body=1: the upright box the simulation collides with (half-width r, height h), standing where the model stands. */
function bodyBox(spec: { r?: number; h?: number } | undefined, at: THREE.Object3D): void {
  if (!flag('body', false)) return;
  if (!spec?.r || !spec.h) { console.warn('[preview] body=1: no collision size found for this one'); return; }
  const lines = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(spec.r * 2, spec.h, spec.r * 2)), new THREE.LineBasicMaterial({ color: 0xff2a6d }));
  lines.position.set(at.position.x, spec.h / 2, at.position.z);
  lines.userData.noInk = true;
  subject.add(lines);
}

// --- Modes --------------------------------------------------------------------

async function character(): Promise<Stage> {
  const path = 'render/characters';
  const mod = await load(path);
  const build = fn(mod, 'buildCharacter', path), animate = fn(mod, 'animateCharacter', path);
  const id = str('id', 'bram'), pose = str('pose', 'idle');
  const ids = id === 'both' ? ['bram', 'pip'] : id.split(',');
  const sizes = flag('body', false) ? ((await soft('sim/player'))?.BODY_SIZE as Record<string, { r: number; h: number }> | undefined) : undefined;
  const rigs = ids.map((who, i) => {
    const rig = has('outfit') ? build(who, q.get('outfit')) : build(who);
    const root = rootOf(rig, `buildCharacter('${who}')`);
    root.position.x = (i - (ids.length - 1) / 2) * 1.15;
    subject.add(root);
    bodyBox(sizes?.[who], root);
    return rig as { grip?: THREE.Object3D };
  });
  if (pose === 'aim' || pose === 'swing' || has('weapon')) {
    // The game hangs the held weapon on the right hand's grip, barrel along -y.
    const wpath = 'render/weapons';
    const buildWeapon = fn(await load(wpath), 'buildWeapon', wpath);
    const wid = str('weapon', pose === 'swing' ? 'wrench' : 'portal');
    for (const rig of rigs) {
      if (rig.grip) rig.grip.add(rootOf(buildWeapon(wid, hex('glow', 0xff8a3d)), `buildWeapon('${wid}')`));
      else console.warn('[preview] this rig has no grip: weapon not shown');
    }
  }
  // ride=car|saucer|glorp|broom|board: seated on that ride as the game seats them (first id drives, second rides behind or beside).
  const ride = has('ride') ? str('ride', 'broom') : null;
  if (ride) {
    const ppath = 'render/props', pmod = await load(ppath);
    const veh = fn(pmod, 'buildVehicle', ppath)(ride);
    subject.add(rootOf(veh, `buildVehicle('${ride}')`));
    if (typeof pmod.animateVehicle === 'function') (pmod.animateVehicle as Fn)(veh, 0, 0);
    const spec = ((await soft('sim/vehicles'))?.VEHICLES as Record<string, { seatY: number; seats: number }> | undefined)?.[ride] ?? { seatY: 0.5, seats: 1 };
    const drop = fn(mod, 'rideDrop', path), tandem = ride === 'glorp' || ride === 'broom';
    rigs.forEach((rig, i) => {
      const side = spec.seats > 1 && !tandem ? (i === 0 ? -0.45 : 0.45) : 0;
      const back = ride === 'glorp' ? (i === 0 ? 0.2 : -0.6) : ride === 'broom' ? (i === 0 ? 0.28 : -0.42) : ride === 'car' ? 0.1 : 0;
      (rig as unknown as { root: THREE.Object3D }).root.position.set(-side, spec.seatY - (drop(rig, ride) as number), back);
    });
  }
  const speed = ride ? 0 : num('speed', pose === 'walk' ? 3.4 : pose === 'run' ? 7 : 0);
  const arm = ride ? { aim: 0, pitch: 0, recoil: 0, swing: 0, ride } : pose === 'aim' ? { aim: num('aim', 1), pitch: num('aimpitch', 0) * RAD, recoil: num('recoil', 0), swing: 0 }
    : pose === 'swing' ? { aim: 0, pitch: 0, recoil: 0, swing: num('swing', 0.55) } : undefined;
  return {
    disc: true, yaw: 28, pitch: 8, fov: 30,
    // The simulation advances the stride by speed * 1.9 radians a second.
    animate: (t) => { for (const rig of rigs) animate(rig, num('phase', 0.9) + t * speed * 1.9, speed, pose === 'jump' || pose === 'air', t, arm); },
  };
}

async function npc(): Promise<Stage> {
  const path = 'render/props';
  const mod = await load(path);
  const build = fn(mod, 'buildNpc', path);
  const animate = typeof mod.animateNpc === 'function' ? (mod.animateNpc as Fn) : null;
  const kind = str('kind', 'human'), pose = str('pose', 'idle'), first = num('variant', 0), count = Math.max(1, Math.round(num('lineup', 1)));
  const wear = [pal('red', 0xd35250), pal('blue', 0x557bd3), pal('yellow', 0xf1cf5e), pal('pink', 0xec80ae), pal('teal', 0x2fa69f), pal('tangerine', 0xf08b4c), pal('violet', 0x7a5ec6), pal('white', 0xffffff)];
  const skins = [pal('lime', 0xb5e05c), pal('pink', 0xec80ae), pal('teal', 0x2fa69f), pal('yellow', 0xf1cf5e), pal('tangerine', 0xf08b4c)];
  const colors = kind === 'human' || kind === 'wizard' ? wear : skins;
  const rigs: { root: THREE.Object3D; rig: { legs?: THREE.Object3D[] } }[] = [];
  let at = 0;
  for (let i = 0; i < count; i++) {
    const rig = build(kind, hex('color', colors[(first + i) % colors.length]!), first + i);
    const root = rootOf(rig, `buildNpc('${kind}')`);
    // Shoulder to shoulder with a little air between, whatever each one's width.
    const bb = bounds(root);
    root.position.x = at - bb.min.x;
    at += Math.max(0.5, bb.max.x - bb.min.x) + 0.3;
    subject.add(root);
    rigs.push({ root, rig });
  }
  for (const r of rigs) r.root.position.x -= (at - 0.3) / 2;
  if (flag('body', false)) { const spec = ((await soft('sim/npc'))?.NPC_SPEC as Record<string, { r: number; h: number }> | undefined)?.[kind]; for (const r of rigs) bodyBox(spec, r.root); }
  const ran = new Set<unknown>();
  if (!animate && pose !== 'idle' && pose !== 'walk') console.warn(`[preview] src/${path}.ts has no animateNpc(): pose=${pose} is drawn as idle`);
  return {
    disc: true, yaw: 28, pitch: 8, fov: 30,
    // pace=<n>: how fast they go, as a multiple of a human's stroll (1.9 m/s); the simulation turns the stride 2.4 radians a metre.
    animate: (t) => rigs.forEach((r, i) => {
      const rate = 2.4 * 1.9 * num('pace', 0.84), phase = num('phase', 0.9) + t * rate + i * 0.7;
      // A jog is told from a walk by how fast the stride turns over, which takes a few frames to see: run up to a still.
      if (animate && !ran.has(r)) { ran.add(r); for (let n = 30; n > 0; n--) animate(r.rig, pose, phase - n * 0.04 * rate, t - n * 0.04); }
      if (animate) animate(r.rig, pose, phase, t);
      // What the game does when it has no animator: legs swing in opposition.
      else if (pose === 'walk') r.rig.legs?.forEach((leg, k) => (leg.rotation.x = Math.sin(phase + k * Math.PI) * 0.7));
    }),
  };
}

async function vehicle(): Promise<Stage> {
  const path = 'render/props';
  const mod = await load(path);
  const traffic = str('show', '') === 'traffic';
  const rig = traffic
    ? fn(mod, 'buildTrafficCar', path)(Math.round(num('kind', 0)), ...(has('color') ? [hex('color', 0)] : []))
    : fn(mod, 'buildVehicle', path)(str('kind', 'car'), ...(has('paint') ? [q.get('paint')] : []));
  subject.add(rootOf(rig, traffic ? 'buildTrafficCar()' : `buildVehicle('${str('kind', 'car')}')`));
  const parts = rig as { spin?: THREE.Object3D[]; legs?: THREE.Object3D[]; beam?: THREE.Object3D };
  if (parts.beam && flag('beam', false)) parts.beam.visible = true;
  // speed=<m/s> sets it moving: wheels turn and legs stride as the game drives them, loose bits trail (animateVehicle).
  const speed = num('speed', flag('moving', false) ? 8 : 0);
  const life = typeof mod.animateVehicle === 'function' ? (mod.animateVehicle as Fn) : null;
  let rolled = false;
  return {
    disc: true, yaw: 38, pitch: 14, fov: 32, margin: 1.2,
    animate: (t) => {
      const phase = t * speed;
      for (const w of parts.spin ?? []) w.rotation.x = phase / 0.48;
      parts.legs?.forEach((leg, k) => (leg.rotation.x = Math.sin(phase * 1.6 + (k % 2 ? Math.PI : 0) + Math.floor(k / 2)) * Math.min(0.8, speed / 6)));
      // Legs that walk themselves count their own strides from one call to the next: give a still some run-up.
      if (!rolled) { rolled = true; for (let i = 24; i > 0; i--) life?.(rig, t - i * 0.05, speed); }
      life?.(rig, t, speed);
    },
  };
}

async function weapon(): Promise<Stage> {
  const path = 'render/weapons';
  const build = fn(await load(path), 'buildWeapon', path);
  let ids = str('id', 'laser').split(',');
  if (ids[0] === 'all') {
    const inv = await load('sim/inventory');
    ids = (inv.WEAPON_IDS as string[] | undefined) ?? Object.keys((inv.WEAPONS as object | undefined) ?? {});
  }
  const specs = ((await soft('sim/inventory'))?.WEAPONS ?? {}) as Record<string, { color?: number }>;
  const cols = ids.length > 4 ? Math.ceil(Math.sqrt(ids.length)) : ids.length;
  ids.forEach((id, i) => {
    const model = rootOf(build(id, hex('glow', specs[id]?.color ?? 0xff8a3d)), `buildWeapon('${id}')`);
    // Built for the hand (barrel along -y): lay it back down, barrel along +z, top up.
    const lay = new THREE.Group();
    lay.rotation.x = -Math.PI / 2;
    lay.add(model);
    const slot = new THREE.Group();
    slot.add(lay);
    slot.position.set(0, -Math.floor(i / cols) * 0.42, (i % cols) * 0.72);
    subject.add(slot);
  });
  // Seen from its left side, the barrel pointing right and a little toward the eye.
  return { yaw: -64, pitch: 10, fov: 26, margin: 1.3 };
}

/** Stand-in for render/worldMesh.ts: one instanced mesh per shape, no rounded corners, no culling. */
function plainBlocks(list: BlockLike[]): THREE.Group {
  const prism = (): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    const A = [-0.5, -0.5, -0.5], B = [-0.5, -0.5, 0.5], R = [-0.5, 0.5, 0], a = [0.5, -0.5, -0.5], b = [0.5, -0.5, 0.5], r = [0.5, 0.5, 0];
    g.setAttribute('position', new THREE.Float32BufferAttribute([[A, B, R], [a, r, b], [A, R, r], [A, r, a], [B, b, r], [B, r, R], [A, a, b], [A, b, B]].flat(2), 3));
    g.computeVertexNormals();
    return g;
  };
  const geoms: Record<string, () => THREE.BufferGeometry> = {
    box: () => new THREE.BoxGeometry(1, 1, 1), round: () => new THREE.BoxGeometry(1, 1, 1), cyl: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 24),
    sphere: () => new THREE.SphereGeometry(0.5, 24, 16), cone: () => new THREE.ConeGeometry(0.5, 1, 24), prismX: prism, prismZ: () => prism().rotateY(Math.PI / 2),
    dome: () => new THREE.SphereGeometry(0.5, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1).translate(0, -0.5, 0),
  };
  const group = new THREE.Group(), buckets = new Map<string, BlockLike[]>();
  for (const b of list) {
    const key = `${geoms[b.shape ?? 'box'] ? b.shape ?? 'box' : 'box'}:${b.glow ? 1 : 0}`;
    buckets.set(key, [...(buckets.get(key) ?? []), b]);
  }
  const m = new THREE.Matrix4(), turn = new THREE.Quaternion(), col = new THREE.Color();
  for (const [key, blocks] of buckets) {
    const [shape, glow] = key.split(':') as [string, string];
    const mesh = new THREE.InstancedMesh(geoms[shape]!(), glow === '1' ? new THREE.MeshBasicMaterial({ color: 0xffffff }) : new THREE.MeshToonMaterial({ color: 0xffffff }), blocks.length);
    blocks.forEach((b, i) => {
      mesh.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, b.y, b.z), turn, new THREE.Vector3(b.w, b.h, b.d)));
      mesh.setColorAt(i, col.setHex(b.color));
    });
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

/** Named block sets: [module, export]. Anything else can be asked for as set=<module>:<export>, e.g. set=world/castle:previewGate. */
const SETS: Record<string, [string, string]> = {
  house: ['world/house', 'buildHouse'], homes: ['world/homes', 'previewHomes'], shops: ['world/shops', 'previewShops'], streetlife: ['world/streetlife', 'previewStreet'],
  castle: ['world/castle', 'buildCastle'], dimensions: ['world/dimensions', 'buildDimensions'], town: ['world/town', 'buildWorld'],
};

async function blocks(): Promise<Stage> {
  const set = str('set', 'house');
  const [path, name] = SETS[set] ?? (set.includes(':') ? (set.split(':') as [string, string]) : [`world/${set}`, '']);
  if (!name) throw new Error(`unknown set "${set}": use ${Object.keys(SETS).join(', ')} or <module>:<export> such as world/castle:buildCastle`);
  const mod = await load(path);
  const args = has('args') ? q.get('args')!.split(',').map((a) => (a !== '' && Number.isFinite(Number(a)) ? Number(a) : a)) : has('variant') ? [num('variant', 0)] : [];
  const made = fn(mod, name, path)(...args) as BlockLike[] | { blocks?: BlockLike[]; ground?: (x: number, z: number) => number };
  let list = Array.isArray(made) ? made : made?.blocks;
  if (!Array.isArray(list)) throw new Error(`${name}() in src/${path}.ts returned neither a Block[] nor an object with .blocks`);
  const total = list.length;
  if (!total) throw new Error(`${name}() in src/${path}.ts returned an empty list (not built yet?)`);

  // Ground: the builder's own, else the terrain module, else the town's, else flat.
  let ground = !Array.isArray(made) && typeof made.ground === 'function' ? made.ground : null;
  for (const p of ['world/terrain', 'world/town']) {
    if (ground) break;
    const g = (await soft(p))?.groundHeight;
    if (typeof g === 'function') ground = g as (x: number, z: number) => number;
  }
  if (!ground) { console.warn('[preview] no groundHeight found: flat ground'); ground = () => 0; }
  const dims = ((await soft('world/dimensions'))?.DIMENSIONS ?? []) as { name: string; x: number; z: number; half: number; groundColor: number; sky: number }[];
  const dimAt = (x: number, z: number): (typeof dims)[number] | undefined => dims.find((d) => Math.abs(x - d.x) <= d.half && Math.abs(z - d.z) <= d.half);

  // Which part: one pocket dimension, a circle of the map, a height slice, a tag.
  let focus: { x: number; z: number; r: number } | null = null;
  const at = nums('at');
  if (at.length >= 2) focus = { x: at[0]!, z: at[1]!, r: at[2] ?? num('r', 40) };
  else if (set === 'dimensions' || has('dim')) {
    const k = str('dim', '0'), d = dims[Number(k)] ?? dims.find((x) => x.name.toLowerCase().includes(k.toLowerCase())) ?? dims[0];
    if (d) focus = { x: d.x, z: d.z, r: d.half * 1.42 };
  } else if (set === 'town') focus = { x: 0, z: -150, r: 620 }; // the town and the crag north of it, not the far pockets
  if (focus) { const f = focus; list = list.filter((b) => Math.hypot(b.x - f.x, b.z - f.z) - Math.hypot(b.w, b.d) / 2 <= f.r); }
  if (has('cut')) { const y = num('cut', 3); list = list.filter((b) => b.y - b.h / 2 < y - 0.01); }
  if (has('above')) { const y = num('above', 0); list = list.filter((b) => b.y + b.h / 2 > y + 0.01); }
  if (has('tag')) { const t = q.get('tag')!; list = list.filter((b) => (b.tag ?? '').includes(t)); }
  if (!flag('inside', true)) list = list.filter((b) => !b.inside);
  if (!flag('detail', true)) list = list.filter((b) => !b.detail);
  if (!flag('ghost', true)) list = list.filter((b) => !b.ghost);
  // collide=1: what a body actually bumps into: every solid block as its bounding box, decoration gone.
  if (flag('collide', false)) list = list.filter((b) => !b.ghost).map((b) => ({ ...b, shape: 'box', glow: false }));
  if (!list.length) throw new Error(`${name}() gave ${total} blocks, none left after the filters (at, dim, cut, above, tag, ...)`);

  const box = new THREE.Box3(), one = new THREE.Box3(), points: number[] = [];
  for (const b of list) {
    one.min.set(b.x - b.w / 2, b.y - b.h / 2, b.z - b.d / 2);
    one.max.set(b.x + b.w / 2, b.y + b.h / 2, b.z + b.d / 2);
    box.union(one);
    corners(one, points);
  }
  // The game's own block drawer; if that module is broken right now, plain primitives so the builders can keep looking.
  let mesh: { group: THREE.Object3D; cull?: (eye: THREE.Vector3) => void };
  try {
    const wpath = 'render/worldMesh';
    const WorldMesh = fn(await load(wpath), 'WorldMesh', wpath) as unknown as new (b: BlockLike[]) => typeof mesh;
    mesh = new WorldMesh(list);
    rootOf(mesh, 'WorldMesh');
  } catch (e) {
    console.warn(`[preview] WorldMesh unavailable (${(e as Error).message.split('\n')[0]}): drawing blocks with the viewer's plain stand-in, rounded shapes as boxes`);
    mesh = { group: plainBlocks(list) };
  }
  scene.add(mesh.group);

  if (flag('ground', true)) {
    const size = box.getSize(new THREE.Vector3());
    const pad = has('pad') ? Math.max(size.x, size.z) * num('pad', 0.6) : THREE.MathUtils.clamp(Math.max(size.x, size.z) * 0.6, 8, 90);
    const grass = pal('grass', 0x8dbd74);
    scene.add(terrain(ground, (x, z) => dimAt(x, z)?.groundColor ?? grass, box.min.x - pad, box.max.x + pad, box.min.z - pad, box.max.z + pad, box.min.y - 60));
  }
  // ref=x,y,z: the two heroes' collision boxes with their feet there, to judge doors, counters and stairs against.
  const ref = vec('ref');
  if (ref) {
    const sizes = ((await soft('sim/player'))?.BODY_SIZE ?? {}) as Record<string, { r: number; h: number }>;
    [sizes.bram ?? { r: 0.3, h: 1.95 }, sizes.pip ?? { r: 0.27, h: 1.25 }].forEach((b, i) => {
      const body = new THREE.Mesh(new THREE.BoxGeometry(b.r * 2, b.h, b.r * 2), toon(i ? 0xffd23f : 0xff2a6d, true));
      body.position.set(ref.x + i * 0.8, ref.y + b.h / 2, ref.z);
      scene.add(body);
    });
  }
  const here = dimAt((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2);
  const flags = (k: 'ghost' | 'inside' | 'detail' | 'glow'): number => list!.reduce((n, b) => n + (b[k] ? 1 : 0), 0);
  return {
    box, points, yaw: 32, pitch: 26, fov: 40, margin: 1.12, orbit: true, bg: here?.sky,
    note: `${list.length} of ${total} blocks (${flags('ghost')} ghost, ${flags('inside')} inside, ${flags('detail')} detail, ${flags('glow')} glow); bounds x ${box.min.x.toFixed(1)}..${box.max.x.toFixed(1)}, y ${box.min.y.toFixed(1)}..${box.max.y.toFixed(1)}, z ${box.min.z.toFixed(1)}..${box.max.z.toFixed(1)}`,
    // cull=1: as in the game, interiors only show within about 70 m of the eye and street clutter within 130 m.
    before: (camera) => { if (flag('cull', false)) mesh.cull?.(camera.position); },
  };
}

async function fx(): Promise<Stage> {
  const path = 'render/fx';
  const made = fn(await load(path), 'createFx', path)(scene, () => 0, flag('lite', false)) as Record<string, Fn>;
  const [kind, what] = str('kind', 'explode:robot').split(':') as [string, string | undefined];
  const color = hex('color', kind === 'portal' ? pal('portal', 0x7dffb0) : pal('tangerine', 0xf08b4c));
  const wid = has('weapon') ? q.get('weapon')! : undefined;
  const need = (k: string): Fn => { if (typeof made[k] !== 'function') throw new Error(`createFx() result has no ${k}()`); return made[k]!.bind(made); };
  const big = what === 'car' || what === 'rocket';
  if (kind === 'explode') need('explode')(what ?? 'robot', 0, 1, 0, color, ...(has('scale') ? [num('scale', 1)] : []));
  else if (kind === 'impact') {
    // Something to land on: a wall just behind the point, facing the eye.
    const wall = new THREE.Mesh(new THREE.BoxGeometry(5, 3, 0.3), toon(pal('wallCream', 0xeadfc6)));
    wall.position.set(0, 1.5, -0.15);
    scene.add(wall);
    need('impact')(0, 1, 0, 0, 0, 1, color, wid);
  } else if (kind === 'hit') need('hit')(0, 1, 0, color);
  else if (kind === 'muzzle') need('muzzle')(0, 1, 0, 1, 0, 0, color, wid ?? 'laser');
  else if (kind === 'portal') need('portal')(0, 1, 0, color);
  else if (kind === 'puff') need('puff')(0, 1, 0, color, ...(has('scale') ? [num('scale', 1)] : []));
  else throw new Error(`unknown fx kind "${kind}": use explode:<robot|human|slug|alien|wizard|car|rocket|prop>, impact, hit, muzzle, portal or puff`);
  const update = need('update');
  let done = 0;
  const half = num('size', kind === 'explode' ? (big ? 4.5 : 3) : kind === 'portal' ? 2 : 1.3);
  return {
    disc: true, yaw: 30, pitch: 12, fov: 40, t: 0.25, margin: 1, orbit: true,
    box: new THREE.Box3(new THREE.Vector3(-half, Math.max(0, 1 - half), -half * 0.5), new THREE.Vector3(half, 1 + half, half * 0.5)),
    animate: (t) => { for (; done + 1 / 60 <= t + 1e-6; done += 1 / 60) update(1 / 60); },
  };
}

async function portal(): Promise<Stage> {
  const path = 'render/portalFx';
  const mod = await load(path);
  const g = rootOf(fn(mod, 'makePortal', path)(hex('color', pal('portal', 0x7dffb0))), 'makePortal()');
  const half = (mod.PORTAL_HALF as { x: number; y: number } | undefined) ?? { x: 0.95, y: 1.25 };
  g.position.set(0, half.y + 0.25, 0);
  scene.add(g);
  // Loud things right behind it: if any of them shows through the middle, the portal is transparent.
  const loud = [pal('red', 0xd35250), pal('yellow', 0xf1cf5e), pal('blue', 0x557bd3), pal('white', 0xffffff), pal('pink', 0xec80ae), pal('black', 0x1d1b2a), pal('tangerine', 0xf08b4c)];
  loud.forEach((c, i) => {
    const h = 1.2 + ((i * 7) % 5) * 0.45;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.62, h, 0.62), toon(c));
    m.position.set((i - (loud.length - 1) / 2) * 0.66, h / 2, -1.1 - (i % 2) * 0.5);
    scene.add(m);
  });
  const update = fn(mod, 'updatePortals', path);
  let done = 0;
  return {
    disc: true, yaw: 22, pitch: 6, fov: 36, t: 1.5, orbit: true,
    box: new THREE.Box3(new THREE.Vector3(-half.x * 1.7, 0, -1.2), new THREE.Vector3(half.x * 1.7, half.y * 2.6, 0.4)),
    // The opening is eased over real frames, so play them rather than jump.
    animate: (t) => { for (; done <= t + 1e-6; done += 1 / 60) update(done); },
  };
}

/**
 * show=animal  kind=dog|cat|squirrel|rabbit|pigeon|duck|snorf|wobbit|all  variant=<n>  lineup=<n>  mode=rest|stand|walk|run|sit|
 * sniff|scratch|lie|peck|fly|swim  phase=<radians>  color=<hex>  far=1 (the coarse model)  lift=<m> (root height, for fly)
 */
async function animal(): Promise<Stage> {
  const path = 'render/props';
  const mod = await load(path);
  const build = fn(mod, 'buildAnimal', path), animate = fn(mod, 'animateAnimal', path);
  const spec = ((await soft('sim/npc'))?.ANIMAL_SPEC ?? {}) as Record<string, { variants: number; stride: [number, number]; walk: number; run: number; r: number; h: number }>;
  const kind = str('kind', 'dog'), mode = str('mode', 'stand'), first = Math.round(num('variant', 0)), far = flag('far', false);
  if (kind === 'flock') {
    // The instanced pigeon the flocks use: five of them, wings folded on some and spread on others.
    const parts = fn(mod, 'flockBird', path)() as { body: THREE.BufferGeometry; wing: THREE.BufferGeometry; material: THREE.Material };
    const n = 5, body = new THREE.InstancedMesh(parts.body, parts.material, n), wing = new THREE.InstancedMesh(parts.wing, parts.material, n * 2);
    const M = new THREE.Matrix4(), W = new THREE.Matrix4(), E = new THREE.Euler(0, 0, 0, 'YXZ'), col = new THREE.Color(), greys = [0x8d96a3, 0x767e8c, 0xa7aeb8, 0xd9d6cf, 0x6b6470];
    for (let i = 0; i < n; i++) {
      const fold = i % 2 ? 0 : 1;
      M.makeRotationY(i * 0.9).setPosition((i - 2) * 0.32, fold ? 0 : 0.25, 0);
      body.setMatrixAt(i, M); body.setColorAt(i, col.set(greys[i]!));
      for (let w = 0; w < 2; w++) {
        E.set(fold * (w ? -1.5 : 1.5), w ? Math.PI - fold * 1.47 : fold * 1.47, fold ? 0 : 0.5);
        W.makeRotationFromEuler(E);
        if (fold) W.scale(new THREE.Vector3(0.8, 1, 0.62));
        W.setPosition((w ? -1 : 1) * (fold ? 0.064 : 0.05), fold ? 0.115 : 0.13, fold ? 0.055 : 0.01);
        wing.setMatrixAt(i * 2 + w, W.premultiply(M)); wing.setColorAt(i * 2 + w, col.set(greys[i]!).multiplyScalar(0.8));
      }
    }
    subject.add(body, wing);
    const tri = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    return { disc: true, yaw: 50, pitch: 14, fov: 30, margin: 1.2, box: new THREE.Box3(new THREE.Vector3(-0.8, 0, -0.25), new THREE.Vector3(0.8, 0.5, 0.25)), note: `flock bird: ${tri(parts.body)} + 2 x ${tri(parts.wing)} triangles` };
  }
  const list: [string, number][] = [];
  if (kind === 'all') for (const k of Object.keys(spec)) for (let v = 0; v < spec[k]!.variants; v++) list.push([k, v]);
  else for (const k of kind.split(',')) for (let i = 0, n = Math.max(1, Math.round(num('lineup', 1))); i < n; i++) list.push([k, first + i]);
  const rigs: { rig: unknown; kind: string; root: THREE.Object3D }[] = [];
  let at = 0, tris = 0;
  for (const [k, v] of list) {
    const rig = has('color') ? build(k, hex('color', 0xffffff), v, far) : build(k, undefined, v, far);
    const root = rootOf(rig, `buildAnimal('${k}')`);
    root.traverse((o) => { const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined; if (g) tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3; });
    const wide = Math.max(0.3, (spec[k]?.r ?? 0.2) * num('gap', 2.2));
    root.position.x = at + wide / 2;
    root.position.y = num('lift', 0);
    at += wide + 0.12;
    subject.add(root);
    rigs.push({ rig, kind: k, root });
  }
  for (const r of rigs) r.root.position.x -= at / 2;
  if (flag('body', false)) for (const r of rigs) bodyBox(spec[r.kind], r.root);
  const running = mode === 'run';
  let settled = false;
  return {
    disc: true, yaw: 60, pitch: 10, fov: 30, margin: 1.25, note: `${Math.round(tris)} triangles in ${rigs.length} animal(s)`,
    // The stride phase goes on as it would at the animal's own walking or running speed.
    animate: (t) => rigs.forEach((r, i) => {
      // A still wants the pose itself, not the first frame of easing into it: a jump in time makes the animator snap.
      if (!settled) animate(r.rig, mode, 0, t + 100);
      if (i === rigs.length - 1) settled = true;
      const sp = spec[r.kind], rate = sp ? ((running ? sp.run : sp.walk) * Math.PI * 2) / sp.stride[running ? 1 : 0] : 6;
      animate(r.rig, mode, num('phase', 0.9) + (mode === 'walk' || running ? t * rate : 0) + i * 0.6, t);
    }),
  };
}

const MODES: Record<string, () => Promise<Stage>> = { character, npc, animal, vehicle, traffic: vehicle, weapon, blocks, fx, portal };

// --- Boot ---------------------------------------------------------------------

async function main(): Promise<void> {
  const app = document.getElementById('app')!;
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: true }); }
  catch (e) { throw new Error(`WebGL is not available in this browser: ${(e as Error).message}`); }
  const gl = renderer.getContext();
  const gpu = String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 3));
  renderer.autoClear = false;
  app.append(renderer.domElement);

  const toonMod = await soft('render/toon');
  if (typeof toonMod?.toon === 'function') toon = toonMod.toon as typeof toon;
  if (typeof toonMod?.toonVertex === 'function') toonVertex = toonMod.toonVertex as typeof toonVertex;
  C = ((await soft('world/palette'))?.C as Record<string, number> | undefined) ?? {};

  // The game's daytime lights (render/scene.ts, noon in render/daynight.ts).
  const hemi = new THREE.HemisphereLight(0xe2ecf5, 0x8c8478, 1.5);
  const sun = new THREE.DirectionalLight(0xfff1d8, 1.7);
  sun.position.set(40, 80, 30);
  scene.add(hemi, sun);

  const show = str('show', '');
  let stage: Stage = {};
  const mode = MODES[show];
  try {
    if (!mode) throw new Error(`unknown or missing show=${show}: use ${Object.keys(MODES).join(', ')}`);
    stage = await mode();
  } catch (e) { fail(e); }

  let time = num('t', stage.t ?? 0);
  try { stage.animate?.(time); } catch (e) { fail(e); }

  const sky = new THREE.Color(hex('bg', stage.bg ?? 0xc4dde6));
  scene.background = sky;
  document.body.style.background = `#${sky.getHexString()}`;

  // One view, or a sheet of them a fraction of a turn apart (sheet=4: front, side, back, side).
  const turn = num('turn', 0), sheet = THREE.MathUtils.clamp(Math.round(num('sheet', 1)), 1, 16);
  const fov = num('fov', stage.fov ?? 40);
  const views = Array.from({ length: sheet }, (_, k) => ({ turn: turn + (k * 360) / sheet, camera: new THREE.PerspectiveCamera(fov, 1, 0.1, 600), target: new THREE.Vector3() }));
  type View = (typeof views)[number];
  const face = (v: View): void => { if (!stage.orbit) subject.rotation.y = v.turn * RAD; };
  face(views[0]!);
  const first = stage.points ?? (stage.box ? corners(stage.box) : cloud(subject));
  const box = stage.box ?? (first.length ? new THREE.Box3().setFromArray(first) : bounds(subject));
  const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
  const radius = size.length() / 2;
  // Tall things side by side, wide things in a grid.
  const cols = has('cols') ? THREE.MathUtils.clamp(Math.round(num('cols', sheet)), 1, sheet) : size.y > Math.max(size.x, size.z) * 1.15 ? Math.min(sheet, 6) : Math.ceil(Math.sqrt(sheet));
  const rows = Math.ceil(sheet / cols);
  const cell = (k: number): [number, number, number, number] => {
    const w = app.clientWidth, h = app.clientHeight, c = k % cols, r = Math.floor(k / cols);
    const x0 = Math.round((c * w) / cols), x1 = Math.round(((c + 1) * w) / cols), y0 = Math.round((r * h) / rows), y1 = Math.round(((r + 1) * h) / rows);
    return [x0, h - y1, Math.max(1, x1 - x0), Math.max(1, y1 - y0)];
  };

  const fit = (): void => {
    renderer.setSize(Math.max(1, app.clientWidth), Math.max(1, app.clientHeight), false);
    const placed: { v: View; dir: THREE.Vector3; dist: number }[] = [];
    views.forEach((v, k) => {
      const { camera, target } = v;
      const [, , vw, vh] = cell(k);
      camera.aspect = vw / vh;
      const eye = vec('cam'), look = vec('look');
      target.copy(look ?? centre);
      if (eye) camera.position.copy(eye);
      else {
        face(v);
        const pts = stage.points ?? (stage.box ? corners(stage.box) : cloud(subject));
        const yaw = (num('yaw', stage.yaw ?? 32) - (stage.orbit ? v.turn : 0)) * RAD, pitch = THREE.MathUtils.clamp(num('pitch', stage.pitch ?? 14), -89, 89) * RAD;
        const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
        const tv = Math.tan((fov * RAD) / 2);
        const f = frame(pts.length ? pts : corners(box), dir, tv, tv * camera.aspect, look);
        target.copy(f.target);
        placed.push({ v, dir, dist: f.dist });
      }
    });
    // Every view of a sheet from the same distance, so sizes can be compared across it.
    const dist = (Math.max(0.05, ...placed.map((p) => p.dist)) * (stage.margin ?? 1.16)) / Math.max(0.01, num('zoom', 1));
    for (const p of placed) p.v.camera.position.copy(p.v.target).addScaledVector(p.dir, dist);
    for (const { camera, target } of views) {
      const away = camera.position.distanceTo(target);
      camera.near = THREE.MathUtils.clamp(away / 20, 0.005, 0.1);
      camera.far = Math.max(600, (away + radius) * 2.5);
      camera.lookAt(target);
      camera.updateProjectionMatrix();
    }
  };
  fit();
  const camera = views[0]!.camera, target = views[0]!.target;

  if (stage.disc && flag('ground', true)) {
    const r = Math.max(60, radius * 12);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 96).rotateX(-Math.PI / 2), toon(hex('ground', pal('grass', 0x8dbd74))));
    disc.position.set(centre.x, 0, centre.z);
    scene.add(disc);
    // The disc melts into the sky instead of ending in a hard edge.
    if (flag('fog', true)) scene.fog = new THREE.Fog(sky, r * 0.35, r * 0.95);
  } else if (has('fog')) {
    const f = nums('fog');
    if (f.length === 2) scene.fog = new THREE.Fog(sky, f[0]!, f[1]!);
  }

  let ink: { enabled: boolean; thickness: number; render: Fn } | null = null;
  if (flag('ink', true)) {
    try {
      const InkPass = fn(await load('render/ink'), 'InkPass', 'render/ink') as unknown as new (r: THREE.WebGLRenderer) => NonNullable<typeof ink>;
      ink = new InkPass(renderer);
      if (has('line')) ink.thickness = num('line', 1.5);
    } catch (e) { console.warn(`[preview] ink pass unavailable, drawing without lines: ${(e as Error).message}`); }
  }

  const draw = (): void => {
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, app.clientWidth, app.clientHeight);
    renderer.clear();
    renderer.setScissorTest(true);
    views.forEach((v, k) => {
      const [x, y, w, h] = cell(k);
      face(v);
      stage.before?.(v.camera);
      if (ink) ink.render(scene, v.camera, x, y, w, h);
      else { renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.render(scene, v.camera); }
    });
  };
  const note = `${stage.note ? `${stage.note}; ` : ''}camera ${camera.position.toArray().map((v) => +v.toFixed(2)).join(',')} looking at ${target.toArray().map((v) => +v.toFixed(2)).join(',')}, fov ${camera.fov}`;
  const api: PreviewApi = {
    time, gpu, camera, scene, note,
    set(t) { try { stage.animate?.(t); } catch (e) { fail(e); } time = api.time = t; draw(); },
    draw,
  };
  win.__preview = api;
  window.addEventListener('resize', () => { fit(); draw(); });
  if (flag('label', false)) { const tag = document.getElementById('tag')!; tag.textContent = `${q.toString()}\n${note}\n${gpu}`; tag.style.display = 'block'; }

  try { draw(); draw(); } catch (e) { fail(e); }

  if (flag('live', false)) {
    // By hand in a browser: time runs, drag orbits, the wheel zooms.
    const orbit = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
    const place = (): void => { camera.position.setFromSpherical(orbit).add(target); camera.lookAt(target); };
    renderer.domElement.addEventListener('pointermove', (e) => {
      if (!e.buttons) return;
      orbit.theta -= e.movementX * 0.006;
      orbit.phi = THREE.MathUtils.clamp(orbit.phi - e.movementY * 0.006, 0.05, Math.PI - 0.05);
      place();
    });
    renderer.domElement.addEventListener('wheel', (e) => { orbit.radius *= Math.exp(e.deltaY * 0.001); place(); e.preventDefault(); }, { passive: false });
    let last = performance.now();
    const tick = (now: number): void => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      try { stage.animate?.((time = api.time = time + dt)); draw(); } catch (e) { fail(e); return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
}

main().catch(fail).finally(() => {
  // Two frames, so the picture is on the glass before anyone photographs it (or half a second, where frames do not tick).
  const ready = (): void => { win.__ready = true; };
  requestAnimationFrame(() => requestAnimationFrame(ready));
  setTimeout(ready, 500);
});
