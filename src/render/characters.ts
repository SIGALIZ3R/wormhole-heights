import * as THREE from 'three';
import { strideLength, type CharacterId } from '../sim/player';
import { C } from '../world/palette';
import { toon, toonVertex } from './toon';

/** Body measurements and walking style: what the animation needs to plant feet and reach with hands. */
interface Gait {
  id: CharacterId;
  /** Leg bones, ankle height off the ground, ankle-to-ball and ankle-to-heel distances. */
  thigh: number; shin: number; ankle: number; foot: number; heel: number;
  /** Arm bones and palm width. */
  upper: number; fore: number; hand: number;
  /** Longest stretch of ground a planted foot covers: [walking, running]. */
  reach: [number, number];
  /** Speeds where walking starts to turn into running, and where it is a full run. */
  walk: number; run: number;
  /** Pairs are [walking, running] unless noted. */
  lift: [number, number]; armSwing: [number, number];
  /** How far the hips sink into each running step. */
  bob: number;
  /** Forward lean of the spine: [standing, flat out]. */
  lean: [number, number];
  /** Elbow bend: [standing, flat out]. */
  elbow: [number, number];
  sway: number; hipTwist: number; twist: number; toeOut: number; crouch: number; breath: number;
  /**
   * Where the gun sits when levelled: [sideways, above the hips, ahead, how far the chest turns to get both hands there].
   * It is held out to the right of the body, where the camera over that shoulder can see it past the head.
   */
  aim: [number, number, number, number];
  /** Jumping: [left hip, left knee, right hip, right knee, arms forward, arms out, elbows]. */
  air: [number, number, number, number, number, number, number];
}

/** Smoothed and sprung values carried from frame to frame. */
interface Motion {
  t: number; air: number; wasAir: boolean; land: number;
  /** Coat tails and hair: position and velocity of each spring. */
  tail: number[]; tailV: number[]; flop: number; flopV: number;
}

/** Joints and face parts that only the animation touches. */
export interface CharacterFx {
  /** Chest, head and arms; pivots at the hips for lean and twist. */
  torso: THREE.Group;
  /** Pelvis: carries the legs and turns against the shoulders. */
  hips: THREE.Group;
  kneeL: THREE.Object3D; kneeR: THREE.Object3D; elbowL: THREE.Object3D; elbowR: THREE.Object3D;
  ankleL: THREE.Object3D; ankleR: THREE.Object3D; wristL: THREE.Object3D; wristR: THREE.Object3D;
  /** Finger joints of each hand: [knuckles, tips]. */
  fingersL: THREE.Object3D[]; fingersR: THREE.Object3D[];
  lids: THREE.Object3D[]; pupils: THREE.Object3D[]; brows: THREE.Object3D[];
  mouth: THREE.Object3D;
  /** Coat tails: front left, front right, back left, back right. Empty without a coat. */
  tails: THREE.Object3D[];
  /** The part of the hair that bounces. */
  hair: THREE.Object3D;
  /** Resting eyelid angle, eye radius, mouth height open and its closed fraction, and brow heights. */
  lidOpen: number; eyeR: number; mouthOpen: number; mouthRest: number; browY: number[];
  /** Offsets blinks and glances so the two characters do not move in sync. */
  seed: number;
  gait: Gait;
  state: Motion;
}

/** What the arms are doing with a weapon this frame. */
export interface ArmPose {
  /** 0 = arms at rest, 1 = gun levelled at the target in both hands. */
  aim: number;
  /** Elevation of the aim, radians, up positive. */
  pitch: number;
  /** 1 right after a shot, falling to 0. */
  recoil: number;
  /** Overhead swing for hand weapons, 0..1 through the stroke. */
  swing: number;
  /**
   * Riding something: the whole body takes the seat (astride a broom or a glorp, sat in a car or a saucer, balanced on a
   * hoverboard) and the weapon poses are ignored. Any other name (a road car) is sat in like a car. The caller still
   * lowers the rig onto the seat: see rideDrop.
   */
  ride?: RideKind | (string & {}) | null;
  /**
   * On a wall (sim/climb.ts): hands reaching up in turn and feet pushing as `phase` (metres climbed) runs on, or, with
   * `mantle` from 0 to 1, hauling up over the top edge. The weapon poses are ignored meanwhile.
   */
  climb?: { phase: number; mantle: number } | null;
}

export type RideKind = 'car' | 'saucer' | 'glorp' | 'broom' | 'board';

/**
 * How far to lower a rig's root from the seat it rides on (the simulation keeps a rider's feet at seat height): the
 * length of its own legs, less how high its hips sit over that seat. Nothing for a hoverboard, which is stood on.
 */
export function rideDrop(rig: CharacterRig, ride: string): number {
  const g = rig.fx?.gait, hip = g ? g.thigh + g.shin + g.ankle : 0.75;
  return ride === 'board' ? 0 : hip - (ride === 'broom' ? 0.14 : ride === 'glorp' ? 0.55 : 0.4);
}

export interface CharacterRig {
  root: THREE.Group;
  /** Scaled by item effects. */
  body: THREE.Group;
  /** Left is the character's own left (+x when facing +z). */
  legL: THREE.Object3D; legR: THREE.Object3D; armL: THREE.Object3D; armR: THREE.Object3D;
  head: THREE.Object3D;
  fx?: CharacterFx;
  /** Sits in the right hand; a held weapon is parented here with its barrel along -y. */
  grip?: THREE.Object3D;
}

type V3 = readonly [number, number, number];
type Paint = number | ((p: THREE.Vector3) => number);
/** Half-width, half-depth in front and half-depth behind of a garment at height y. */
type Section = (y: number) => [number, number, number];
type Look = readonly [number, number, number];

const TAU = Math.PI * 2;
const ZERO: V3 = [0, 0, 0];
const DOWN = new THREE.Vector3(0, -1, 0);
const XAXIS = new THREE.Vector3(1, 0, 0);

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
const smooth = (x: number, a: number, b: number): number => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** 1 at `at`, falling smoothly to 0 `width` away. */
const bump = (x: number, at: number, width: number): number => 1 - smooth(Math.abs(x - at), 0, width);
const frac = (x: number): number => x - Math.floor(x);

function shade(color: number, f: number): number {
  return new THREE.Color(color).multiplyScalar(f).getHex();
}

function blend(a: number, b: number, k: number): number {
  return new THREE.Color(a).lerp(new THREE.Color(b), clamp(k, 0, 1)).getHex();
}

// --- Geometry ------------------------------------------------------------------------------------

/** Moves every vertex through `f`, then (unless `hard`) evens the normals out over seams and poles. */
function sculpt<T extends THREE.BufferGeometry>(geo: T, f: (p: THREE.Vector3) => void, hard = false): T {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i); f(p); pos.setXYZ(i, p.x, p.y, p.z); }
  geo.computeVertexNormals();
  if (hard) return geo;
  const nor = geo.getAttribute('normal') as THREE.BufferAttribute;
  const sums = new Map<string, THREE.Vector3>();
  const key = (i: number): string => `${Math.round(pos.getX(i) * 2e4)},${Math.round(pos.getY(i) * 2e4)},${Math.round(pos.getZ(i) * 2e4)}`;
  for (let i = 0; i < pos.count; i++) {
    const k = key(i), n = p.fromBufferAttribute(nor, i);
    const s = sums.get(k);
    if (s) s.add(n); else sums.set(k, n.clone());
  }
  for (let i = 0; i < pos.count; i++) { const n = sums.get(key(i))!; p.copy(n).normalize(); nor.setXYZ(i, p.x, p.y, p.z); }
  return geo;
}

/** A sphere whose seam is at the back of the head rather than on one cheek. */
const ball = (r: number, w = 24, h = 16): THREE.BufferGeometry => new THREE.SphereGeometry(r, w, h).rotateY(-Math.PI / 2);

/** A rounded block: a sphere pushed toward a box, so it keeps smooth normals and takes ink only on its outline. */
function slab(sx: number, sy: number, sz: number, e = 0.5, f?: (p: THREE.Vector3) => void): THREE.BufferGeometry {
  const pw = (v: number): number => Math.sign(v) * Math.pow(Math.abs(v), e);
  return sculpt(ball(1, 20, 14), (p) => { p.set((pw(p.x) * sx) / 2, (pw(p.y) * sy) / 2, (pw(p.z) * sz) / 2); f?.(p); });
}

/** A limb segment hanging from the origin: radius r0 at the top, r1 at the bottom, both ends rounded. */
function taper(r0: number, r1: number, len: number, seg = 16): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * r1, -len - Math.cos(a) * r1)); }
  for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2; pts.push(new THREE.Vector2(Math.cos(a) * r0, Math.sin(a) * r0)); }
  return new THREE.LatheGeometry(pts, seg);
}

/** Unevenness for hair, from a point on the unit sphere: slow lumps of size `lump`, plus scallops of size `frizz` round the outline. */
function wool(p: THREE.Vector3, seed: number, lump: number, frizz: number): number {
  const slow = Math.sin(p.x * 3.1 + seed) * Math.sin(p.y * 2.9 + seed * 1.7) + 0.7 * Math.sin(p.z * 3.7 + seed * 2.3) * Math.sin((p.x + p.y) * 2.3 + seed * 0.6);
  const fine = Math.sin(p.x * 8.3 + seed * 3.1) * Math.sin(p.y * 7.1 + seed) + Math.sin(p.z * 9.1 + seed * 1.3) * Math.sin((p.y - p.x) * 6.7 + seed * 2.1);
  return 1 + lump * slow + frizz * fine;
}

/** A lumpy ball: the outline wobbles but the surface stays smooth, so the ink only draws the outline. */
function puff(r: number, seed: number, lump = 0.14, frizz = 0): THREE.BufferGeometry {
  return sculpt(ball(1, frizz ? 34 : 26, frizz ? 24 : 18), (p) => { p.multiplyScalar(r * wool(p, seed, lump, frizz)); });
}

/**
 * A lock of hair lying on a head centred at `c`: fat at `base`, narrowing to `blunt` of that at `tip`, `wide` across and
 * `deep` off the scalp. `curl` lifts the tip away from the head.
 */
function lock(base: V3, tip: V3, wide: number, deep: number, c: V3, curl = 0, seed = 0, blunt = 0.42, frizz = 0): THREE.BufferGeometry {
  const a = new THREE.Vector3(base[0], base[1], base[2]), y = a.clone().sub(new THREE.Vector3(tip[0], tip[1], tip[2]));
  const len = y.length();
  y.normalize();
  const z = a.clone().addScaledVector(y, -len / 2).sub(new THREE.Vector3(c[0], c[1], c[2]));
  z.addScaledVector(y, -z.dot(y)).normalize();
  const geo = sculpt(ball(1, frizz ? 30 : 14, frizz ? 22 : 12), (p) => {
    const t = (1 - p.y) / 2, k = mix(1.1, blunt, smooth(t, 0.15, 1)) * wool(p, seed, 0.07, frizz);
    p.set(((p.x * wide) / 2) * k, -t * len * (frizz ? k : 1), ((p.z * deep) / 2) * k + curl * t * t);
  });
  return geo.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(y, z), y, z).setPosition(a));
}

/** Smooth garment outline through keys of [y, half-width, half-depth in front, half-depth behind]. */
function section(keys: number[][]): Section {
  return (y) => {
    let i = 0;
    while (i < keys.length - 2 && y > keys[i + 1]![0]!) i++;
    const k0 = keys[Math.max(0, i - 1)]!, k1 = keys[i]!, k2 = keys[i + 1]!, k3 = keys[Math.min(keys.length - 1, i + 2)]!;
    const t = clamp((y - k1[0]!) / (k2[0]! - k1[0]!), 0, 1);
    const at = (j: number): number => {
      const a = k0[j]!, b = k1[j]!, c = k2[j]!, d = k3[j]!;
      return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    };
    return [at(1), at(2), at(3)];
  };
}

/** The point at angle `th` (0 faces +z) around a garment at height y, pushed out by `off`. */
function ring(sec: Section, th: number, y: number, off: number, out: THREE.Vector3): THREE.Vector3 {
  const [a, f, b] = sec(y), c = Math.cos(th);
  return out.set((a + off) * Math.sin(th), y, ((c >= 0 ? f : b) + off) * c);
}

/** A closed sleeve of cloth around `sec` from y0 up to y1. */
function tube(sec: Section, y0: number, y1: number, off = 0, nu = 36, nv = 14): THREE.BufferGeometry {
  return sculpt(new THREE.CylinderGeometry(1, 1, 1, nu, nv, true), (p) => { ring(sec, Math.atan2(p.x, p.z), mix(y0, y1, p.y + 0.5), off, p); });
}

/**
 * A panel of cloth with real thickness: a gridded box pushed through `f`, which gets u, v in 0..1 across and up
 * the panel and w = 0 on the inside, 1 on the outside. Its rim stays hard so the ink finds the edge of the cloth.
 */
function sheet(nu: number, nv: number, f: (u: number, v: number, w: number, out: THREE.Vector3) => void): THREE.BufferGeometry {
  const geo = sculpt(new THREE.BoxGeometry(1, 1, 1, nu, nv, 1), (p) => f(p.x + 0.5, p.y + 0.5, p.z + 0.5, p), true);
  // A mapping that mirrors the box turns it inside out: measure the volume and flip the faces back if so.
  const pos = geo.getAttribute('position'), idx = geo.getIndex()!;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let vol = 0;
  for (let i = 0; i < idx.count; i += 3) vol += a.fromBufferAttribute(pos, idx.getX(i)).dot(b.fromBufferAttribute(pos, idx.getX(i + 1)).cross(c.fromBufferAttribute(pos, idx.getX(i + 2))));
  if (vol < 0) {
    for (let i = 0; i < idx.count; i += 3) { const t = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, t); }
    geo.computeVertexNormals();
  }
  return geo;
}

let paintMat: THREE.Material | null = null;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), COL = new THREE.Color();

/**
 * One rigid piece of a character. Pieces are queued with their colour and baked into a single vertex-coloured mesh
 * (plus one more for parts kept out of the ink pass), so a character costs a few dozen draw calls, not hundreds.
 */
class Part {
  private readonly bins: THREE.BufferGeometry[][] = [[], []];
  /**
   * [x, y, z, amount]: bends the normals of every piece added from now on toward "straight out from this point".
   * A heap of overlapping lumps (hair) then shades as one soft mass and the ink only draws where lumps overlap.
   */
  round: readonly [number, number, number, number] | null = null;
  constructor(private readonly parent: THREE.Object3D) {}

  /**
   * `paint` may vary over the surface (it sees the piece's own coordinates, before it is placed).
   * `ink` false is for anything thinner than a few centimetres: at play distance the line pass would turn it solid black.
   */
  add(geo: THREE.BufferGeometry, paint: Paint, pos: V3 = ZERO, rot: V3 = ZERO, scale: V3 | number = 1, ink = true): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    const at = g.getAttribute('position') as THREE.BufferAttribute;
    const rgb = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) COL.setHex(typeof paint === 'number' ? paint : paint(P.fromBufferAttribute(at, i))).toArray(rgb, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    if (typeof scale === 'number') S.setScalar(scale); else S.set(scale[0], scale[1], scale[2]);
    M.compose(P.set(pos[0], pos[1], pos[2]), Q.setFromEuler(EU.set(rot[0], rot[1], rot[2])), S);
    g.applyMatrix4(M);
    if (this.round) {
      const nor = g.getAttribute('normal') as THREE.BufferAttribute, [cx, cy, cz, k] = this.round;
      for (let i = 0; i < at.count; i++) {
        P.fromBufferAttribute(at, i).set(P.x - cx, P.y - cy, P.z - cz).normalize().multiplyScalar(k);
        S.fromBufferAttribute(nor, i).multiplyScalar(1 - k).add(P).normalize();
        nor.setXYZ(i, S.x, S.y, S.z);
      }
    }
    if (M.determinant() < 0) {
      // Mirrored: swap two corners of every triangle so it still faces outward.
      for (const name of ['position', 'normal', 'color']) {
        const arr = g.getAttribute(name).array as Float32Array;
        for (let i = 0; i < arr.length; i += 9) for (let j = 0; j < 3; j++) { const t = arr[i + 3 + j]!; arr[i + 3 + j] = arr[i + 6 + j]!; arr[i + 6 + j] = t; }
      }
    }
    this.bins[ink ? 0 : 1]!.push(g);
    return this;
  }

  /** A tapered rod from `a` (radius r0) to `b` (radius r1): noses, thumbs, locks of hair, spectacle arms. */
  rod(a: V3, b: V3, r0: number, r1: number, paint: Paint, ink = true, seg = 10): this {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const geo = taper(r0, r1, d.length(), seg);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(DOWN, d.normalize()));
    return this.add(geo, paint, a, ZERO, 1, ink);
  }

  bake(): void {
    paintMat ??= toonVertex();
    this.bins.forEach((list, plain) => {
      if (!list.length) return;
      let n = 0;
      for (const g of list) n += g.getAttribute('position').count;
      const geo = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'color']) {
        const out = new Float32Array(n * 3);
        let o = 0;
        for (const g of list) { const arr = g.getAttribute(name).array; out.set(arr, o); o += arr.length; }
        geo.setAttribute(name, new THREE.BufferAttribute(out, 3));
      }
      for (const g of list) g.dispose();
      const mesh = new THREE.Mesh(geo, paintMat!);
      if (plain) mesh.userData.noInk = true;
      this.parent.add(mesh);
      list.length = 0;
    });
  }
}

/** A lone mesh for the few face parts the animation moves or scales on their own. */
function put(parent: THREE.Object3D, geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, ink = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, toon(color));
  m.position.set(x, y, z);
  if (!ink) m.userData.noInk = true;
  parent.add(m);
  return m;
}

function group(parent: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

// --- Shared anatomy: both leads are drawn with the same eyes, ears, hands and feet ----------------------

const SKIN = 0xe8b796, IRIS = 0x3c6b6a, INK = 0x1b1a26;

interface Face { lids: THREE.Object3D[]; pupils: THREE.Object3D[]; brows: THREE.Object3D[] }

/** A round white eye with a teal iris that glances about and a hinged upper lid. */
function eye(head: THREE.Object3D, face: Face, side: number, x: number, y: number, z: number, r: number, lid: number): void {
  const g = group(head, side * x, y, z);
  g.rotation.y = side * 0.3; // flat to the curve of the head
  g.scale.set(1, 1.06, 0.55);
  put(g, ball(r, 24, 16), C.white);
  put(g, ball(r * 1.09, 32, 20), INK, 0, 0, -r * 0.2, false); // shows as a drawn rim where the eye meets the face
  // The iris is turned back toward the nose, or eyes set on a round head stare off to either side.
  const socket = group(g);
  socket.rotation.set(-0.05, -side * 0.13, 0);
  const look = group(socket);
  new Part(look)
    .add(ball(r * 0.56, 18, 10), IRIS, [0, 0, r * 0.72], ZERO, [1, 1, 0.5], false)
    .add(ball(r * 0.3, 14, 8), C.black, [0, 0, r * 0.92], ZERO, [1, 1, 0.5], false)
    .add(ball(r * 0.12, 10, 6), C.white, [r * 0.18, r * 0.22, r * 1.05], ZERO, [1, 1, 0.5], false)
    .bake();
  face.pupils.push(look);
  face.lids.push(put(g, new THREE.SphereGeometry(r * 1.045, 24, 10, 0, TAU, 0, Math.PI / 2), lid));
}

/** An ear standing off the side of the head, with the shadow of its bowl. */
function ear(part: Part, side: number, x: number, y: number, z: number, r: number, skin: number): void {
  part.add(ball(1, 16, 12), skin, [side * x, y, z], [0, side * 0.45, side * -0.12], [r * 0.42, r, r * 0.72]);
  part.add(ball(1, 12, 8), shade(skin, 0.74), [side * (x + r * 0.2), y - r * 0.05, z + r * 0.22], [0, side * 0.45, 0], [r * 0.2, r * 0.6, r * 0.4], false);
}

/**
 * A hand hanging from the wrist: palm toward the body, thumb forward. The four fingers are one mitten in two joints
 * (separate fingers would be swallowed by the ink at play distance) with the gaps scored in for close-ups.
 * `s` is the width of the palm, `side` -1 mirrors it into a right hand. Returns the joints that curl: [knuckles, tips].
 */
function hand(wrist: THREE.Object3D, s: number, skin: number, side: number, long: number): THREE.Object3D[] {
  const mirror = group(wrist);
  mirror.scale.x = side;
  const t = s * 0.4, line = shade(skin, 0.66), f1 = s * 0.5 * long, f2 = s * 0.52 * long;
  new Part(mirror)
    .add(slab(t, s * 1.02, s, 0.55, (p) => { p.z *= 1 - (0.25 * p.y) / s; }), skin, [0, -s * 0.46, 0])
    .rod([-t * 0.15, -s * 0.3, s * 0.4], [-t * 0.55, -s * 0.7, s * 0.72], s * 0.2, s * 0.17, skin)
    .rod([-t * 0.55, -s * 0.7, s * 0.72], [-t * 0.75, -s * 1.02, s * 0.74], s * 0.17, s * 0.14, skin)
    .bake();
  const knuckle = group(mirror, 0, -s * 0.9, 0);
  const k = new Part(knuckle).add(slab(t * 0.95, f1 + t * 0.7, s * 0.98, 0.55), skin, [0, -f1 / 2, 0]);
  for (const z of [-0.25, 0, 0.25]) k.add(new THREE.BoxGeometry(0.004, f1 * 0.9, 0.0035), line, [t * 0.47, -f1 * 0.55, z * s], ZERO, 1, false);
  k.bake();
  const tip = group(knuckle, 0, -f1, 0);
  // Four fingertips of uneven length scalloped out of the end of the mitten.
  const ends = slab(t * 0.86, f2 + t * 0.6, s * 0.96, 0.55, (p) => {
    const lane = p.z / (s * 0.96) + 0.5;
    if (p.y < 0) p.y *= 0.72 + 0.28 * Math.sin(Math.PI * clamp(lane * 0.9 + 0.12, 0, 1)) - 0.16 * Math.pow(Math.abs(Math.cos(lane * Math.PI * 4)), 6);
  });
  const tp = new Part(tip).add(ends, skin, [0, -f2 / 2, 0]);
  for (const z of [-0.25, 0, 0.25]) tp.add(new THREE.BoxGeometry(0.004, f2 * 0.95, 0.0035), line, [t * 0.42, -f2 * 0.5, z * s], ZERO, 1, false);
  tp.bake();
  return [knuckle, tip];
}

/** The upper of a shoe: `len` long from heel to toe, low over the toes and high at the ankle, flat underneath. */
function shoeUpper(w: number, len: number, toe: number, back: number): THREE.BufferGeometry {
  return sculpt(ball(1, 24, 14), (p) => {
    const t = (p.z + 1) / 2; // 0 at the heel, 1 at the toe
    const h = mix(back, toe, smooth(t, 0.2, 0.8));
    p.set(((p.x * w) / 2) * (0.8 + 0.2 * Math.sin(Math.PI * Math.min(1, t * 1.2))), Math.max(p.y, -0.2) * h, (p.z * len) / 2);
  });
}

/** The sole: a rounded footprint with a flat tread. */
function shoeSole(w: number, len: number, thick: number): THREE.BufferGeometry {
  return slab(w, thick, len, 0.3, (p) => { p.x *= 0.86 + 0.14 * Math.sin(Math.PI * clamp(p.z / len + 0.62, 0, 1)); });
}

// --- Outfits ------------------------------------------------------------------------------------------

/**
 * Unlockable colourways, three colours each. Bram: [coat, trousers, roll-neck]. Pip: [T-shirt, shorts, sneakers].
 */
export const OUTFITS: Record<string, Record<CharacterId, Look>> = {
  default: { bram: [0x4b6a84, 0x3e3f4d, 0xc7643a], pip: [C.teal, 0x3e3f4d, C.red] },
  night: { bram: [0x34376e, 0x1f1d2e, 0x4a7dff], pip: [0x2b2d5c, 0x1f1d2e, 0x4a7dff] },
  candy: { bram: [0xf2a7c6, 0x6b4a86, C.yellow], pip: [C.pink, 0x6b4a86, C.yellow] },
  gold: { bram: [0xe8b923, 0x4d3d24, 0xfff1a8], pip: [0xd9862b, 0x4d3d24, 0xfff1a8] },
};

type Built = Omit<CharacterRig, 'root' | 'body'> & { fx: CharacterFx; grip: THREE.Object3D };

const newMotion = (): Motion => ({ t: NaN, air: 0, wasAir: false, land: 0, tail: [0, 0, 0, 0, 0, 0, 0, 0], tailV: [0, 0, 0, 0, 0, 0, 0, 0], flop: 0, flopV: 0 });

// --- Bram ---------------------------------------------------------------------------------------------

const BRAM: Gait = {
  id: 'bram', thigh: 0.44, shin: 0.42, ankle: 0.09, foot: 0.12, heel: 0.07, upper: 0.3, fore: 0.28, hand: 0.068,
  reach: [0.78, 1.05], walk: 2.6, run: 5.4, lift: [0.09, 0.3], bob: 0.022, armSwing: [0.42, 0.72], lean: [0.1, 0.3], elbow: [0.18, 1.2],
  sway: 0.016, hipTwist: 0.13, twist: 0.15, toeOut: 0.16, crouch: 0.1, breath: 1.5,
  aim: [-0.27, 0.45, 0.5, 0.5], air: [-0.85, 1.35, 0.3, 0.7, -0.5, 1.0, 0.6],
};

/** Bram's skull, from a unit sphere to head space: tall in the forehead, long in the jaw, a square chin pushed forward. */
function bramSkull(p: THREE.Vector3): void {
  const t = Math.max(0, -p.y);
  if (t > 0) { const k = Math.pow(1 - Math.pow(t, 2.8), 1 / 2.8) / Math.sqrt(Math.max(1e-6, 1 - t * t)); p.x *= k; p.z *= k; }
  const wx = 0.09 * (1 - 0.36 * smooth(t, 0.12, 1)) * (1 - 0.05 * bump(t, 0.42, 0.25) * smooth(p.z, 0, 0.5));
  const wz = 0.108 * (1 - 0.22 * smooth(t, 0.2, 1));
  p.set(p.x * wx, p.y * (p.y > 0 ? 0.125 : 0.178), p.z * wz * (p.z > 0 ? 0.9 : 1.06));
  if (p.z > 0) p.z += 0.016 * smooth(t, 0.5, 1);
  p.y += 0.1; p.z += 0.02;
}

/** Depth of the front of a sculpted head at (x, y): where to pin a mouth or a freckle so it neither floats nor sinks. */
function faceZ(skull: (p: THREE.Vector3) => void, x: number, y: number): number {
  const p = new THREE.Vector3();
  let ux = 0, uy = 0;
  // Two unknowns on the unit sphere, nudged until the sculpted point lands on (x, y).
  for (let i = 0; i < 24; i++) {
    skull(p.set(ux, uy, Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy))));
    ux = clamp(ux + (x - p.x) * 6, -0.98, 0.98); uy = clamp(uy + (y - p.y) * 5, -0.98, 0.98);
  }
  skull(p.set(ux, uy, Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy))));
  return p.z;
}

/**
 * Bram: a very tall, very thin inventor with a stoop. Long narrow head, long nose, round wire glasses, grey stubble, a
 * tweed flat cap over what is left of his white hair. An open slate-blue workshop coat with rolled sleeves over a
 * rust roll-neck, charcoal trousers, scuffed brown boots.
 */
function buildBram(body: THREE.Group, look: Look): Built {
  const [coat, trousers, knit] = look;
  const g = BRAM, skin = SKIN, hairC = 0xf5f1e8, browC = 0xd8d3c8, leather = 0x7d5434, tread = 0x33271f;
  const stitch = shade(coat, 0.8), roll = shade(coat, 0.9), wire = 0x3a3530;
  const HIP = g.ankle + g.shin + g.thigh;

  // Pelvis and legs.
  const hips = group(body, 0, HIP, 0);
  new Part(hips)
    .add(slab(0.27, 0.2, 0.19, 0.6), trousers, [0, 0.01, 0])
    .add(new THREE.TorusGeometry(0.118, 0.016, 8, 28).rotateX(Math.PI / 2), 0x5a3d27, [0, 0.1, 0], ZERO, [1, 1, 0.72])
    .add(slab(0.04, 0.036, 0.02, 0.4), 0xc9a25a, [0, 0.1, 0.09], ZERO, 1, false)
    .bake();
  const leg = (s: number) => {
    const root = group(hips, s * 0.075, 0, 0);
    new Part(root).add(taper(0.072, 0.06, g.thigh), trousers).bake();
    const knee = group(root, 0, -g.thigh, 0);
    new Part(knee)
      .add(taper(0.06, 0.054, g.shin - 0.07), trousers)
      .add(new THREE.CylinderGeometry(0.06, 0.063, 0.045, 18), shade(trousers, 0.82), [0, -g.shin + 0.085, 0]) // turn-up
      .bake();
    const ankle = group(knee, 0, -g.shin, 0);
    const scuff = (p: THREE.Vector3): number => blend(leather, 0xb08a62, 0.75 * smooth(p.z, 0.075, 0.125) * smooth(p.y, 0.01, 0.03) + 0.5 * bump(p.z + s * p.x * 2, -0.02, 0.035) * smooth(p.y, 0.0, 0.03));
    new Part(ankle)
      .add(shoeSole(0.112, 0.285, 0.034), tread, [0, -g.ankle + 0.017, 0.055])
      .add(slab(0.098, 0.028, 0.085, 0.35), tread, [0, -g.ankle + 0.02, -0.04]) // heel block
      .add(shoeUpper(0.104, 0.268, 0.058, 0.085), scuff, [0, -g.ankle + 0.034, 0.055])
      .add(new THREE.CylinderGeometry(0.05, 0.056, 0.13, 18), leather, [0, 0.0, -0.01])
      .add(new THREE.TorusGeometry(0.05, 0.008, 6, 18).rotateX(Math.PI / 2), shade(leather, 0.8), [0, 0.06, -0.01])
      .bake();
    return { root, knee, ankle };
  };

  // Chest: the roll-neck, and the coat as a thick shell that stands open down the front.
  const torso = group(body, 0, HIP, 0);
  const jumper = section([[-0.07, 0.125, 0.088, 0.09], [0.03, 0.122, 0.084, 0.086], [0.12, 0.118, 0.08, 0.084], [0.3, 0.138, 0.09, 0.094], [0.44, 0.15, 0.088, 0.1], [0.5, 0.14, 0.078, 0.092], [0.555, 0.078, 0.056, 0.066], [0.6, 0.045, 0.042, 0.048]]);
  const shell: Section = (y) => { const [a, f, b] = jumper(y); return [a + 0.022 + 0.03 * bump(y, 0.49, 0.1), f + 0.02, b + 0.022 + 0.022 * bump(y, 0.4, 0.22)]; };
  const skirt = section([[0.14, 0.142, 0.1, 0.106], [0.0, 0.158, 0.112, 0.125], [-0.25, 0.186, 0.13, 0.15], [-0.56, 0.212, 0.146, 0.172]]);
  /** How far round from the front the coat's edge sits at height y: it hangs open, wider at the collar. */
  const open = (y: number): number => 0.38 + 0.1 * smooth(y, 0.1, 0.4) + 0.55 * smooth(y, 0.42, 0.6);
  /** Coat colour with soot smudged on at [x, y, z, radius] spots. */
  const scorch = (spots: number[][]) => (p: THREE.Vector3): number => {
    let k = 0;
    for (const [x, y, z, r] of spots) {
      const dx = p.x - x!, dy = p.y - y!, dz = p.z - z!;
      k = Math.max(k, 1 - smooth(Math.hypot(dx, dy, dz) * (1 + 0.22 * Math.sin(dx * 110 + dy * 70) * Math.sin(dy * 90 + dz * 60)), r! * 0.2, r!));
    }
    return blend(blend(coat, 0xa08a68, Math.min(1, k * 1.5)), 0x5d5044, smooth(k, 0.62, 1));
  };
  const tp = new Part(torso);
  tp.add(tube(jumper, 0, 0.6), knit); // tucked in: it ends inside the trousers
  tp.add(sheet(44, 16, (u, v, w, out) => {
    const y = mix(0.095, 0.6, v), o = open(y);
    ring(shell, mix(o, TAU - o, u), y, w * 0.016, out);
  }), scorch([[0.12, 0.34, -0.13, 0.075], [-0.12, 0.2, 0.09, 0.05]]));
  for (const s of [-1, 1]) {
    // Lapels folded back along the opening, widest at the chest and notched below the collar.
    tp.add(sheet(8, 12, (u, v, w, out) => {
      const y = mix(0.23, 0.585, v), o = open(y);
      const wide = 0.4 * smooth(v, 0, 0.7) * (1 - 0.45 * smooth(v, 0.78, 1));
      ring(shell, s * mix(o - 0.02, o + wide, s > 0 ? u : 1 - u), y, 0.018 + w * 0.012, out);
    }), coat);
  }
  for (const y of [0.13, 0.21]) tp.add(new THREE.CylinderGeometry(0.011, 0.011, 0.006, 12).rotateX(Math.PI / 2), wire, [ring(shell, open(y) + 0.14, y, 0.018, P).x, y, P.z], [0, 0.5, 0], 1, false); // buttons
  // Collar lying open round the back of the neck.
  tp.add(sheet(24, 3, (u, v, w, out) => {
    const th = mix(0.95, TAU - 0.95, u), r = 0.07 + v * 0.042 + w * 0.012;
    out.set(r * 1.1 * Math.sin(th), 0.568 + v * 0.045 - 0.015 * Math.cos(th), r * Math.cos(th) - 0.016);
  }), coat);
  // Half belt across the small of the back, a breast pocket, and the seam down the spine.
  tp.add(sheet(10, 2, (u, v, w, out) => { ring(shell, Math.PI + mix(-0.55, 0.55, u), mix(0.13, 0.185, v), 0.017 + w * 0.009, out); }), coat);
  for (const s of [-1, 1]) tp.add(new THREE.CylinderGeometry(0.012, 0.012, 0.008, 12).rotateX(Math.PI / 2), wire, [s * 0.06, 0.158, ring(shell, Math.PI + 0.45, 0.158, 0.027, P).z], ZERO, 1, false);
  tp.add(sheet(6, 4, (u, v, w, out) => { ring(shell, mix(0.66, 1.08, u), mix(0.3, 0.385, v), 0.017 + w * 0.007, out); }), coat);
  tp.add(sheet(2, 8, (u, v, w, out) => { ring(shell, Math.PI + mix(-0.012, 0.012, u), mix(0.19, 0.5, v), 0.012 + w * 0.006, out); }), stitch, ZERO, ZERO, 1, false);
  tp.bake();

  // Coat tails: four panels hinged at the waist, each with a second hinge halfway down, so they swing and trail like cloth.
  const tail = (th0: number, th1: number, pivot: V3, flare0: number, flare1: number, spots: number[][], pocket?: [number, number]): THREE.Group => {
    const hinge = group(torso, pivot[0], pivot[1], pivot[2]);
    const origin = new THREE.Vector3(pivot[0], pivot[1], pivot[2]), TOP = 0.135, HEM = -0.56, FOLD = 0.47;
    const span = (u: number, v: number): number => mix(th0 + flare0 * (1 - v), th1 + flare1 * (1 - v), u);
    const soot = (o: THREE.Vector3) => scorch(spots.map(([x, y, z, r]) => [x! - o.x, y! - o.y, z! - o.z, r!]));
    const part = new Part(hinge).add(sheet(12, 9, (u, v, w, out) => { v = mix(FOLD, 1, v); ring(skirt, span(u, v), mix(HEM, TOP, v), -0.005 + w * 0.015, out).sub(origin); }), soot(origin));
    if (pocket) {
      part.add(sheet(6, 5, (u, v, w, out) => { ring(skirt, mix(pocket[0], pocket[1], u), mix(-0.2, -0.05, v), 0.011 + w * 0.007, out).sub(origin); }), coat);
      part.add(sheet(6, 1, (u, v, w, out) => { ring(skirt, mix(pocket[0] - 0.02, pocket[1] + 0.02, u), mix(-0.075, -0.04, v), 0.018 + w * 0.006, out).sub(origin); }), coat);
    }
    part.bake();
    const fold = ring(skirt, span(0.5, FOLD), mix(HEM, TOP, FOLD), 0.0025, new THREE.Vector3());
    const lower = group(hinge, fold.x - origin.x, fold.y - origin.y, fold.z - origin.z);
    new Part(lower).add(sheet(12, 9, (u, v, w, out) => { v = mix(0, FOLD + 0.012, v); ring(skirt, span(u, v), mix(HEM, TOP, v), -0.005 + w * 0.015, out).sub(fold); }), soot(fold)).bake();
    return hinge;
  };
  const tails = [
    tail(0.42, 1.72, [0.13, 0.13, 0.06], 0.16, 0, [], [0.75, 1.4]),
    tail(-1.72, -0.42, [-0.13, 0.13, 0.06], 0, -0.16, [[-0.17, -0.38, 0.09, 0.07]], [-1.4, -0.75]),
    tail(1.74, Math.PI - 0.012, [0.07, 0.13, -0.11], 0, -0.06, [[0.11, -0.56, -0.15, 0.12]]),
    tail(-Math.PI + 0.012, -1.74, [-0.07, 0.13, -0.11], 0.06, 0, []),
  ];

  // Arms: coat sleeves rolled to the elbow, bare forearms, long bony hands.
  const arm = (s: number) => {
    const root = group(torso, s * 0.166, 0.47, -0.005);
    new Part(root).add(taper(0.06, 0.055, g.upper), s > 0 ? scorch([[0.04, -0.19, -0.03, 0.055]]) : coat).bake();
    const elbow = group(root, 0, -g.upper, 0);
    new Part(elbow)
      .add(ball(0.056, 16, 12), coat)
      .add(new THREE.TorusGeometry(0.043, 0.021, 10, 22).rotateX(Math.PI / 2), roll, [0, -0.035, 0])
      .add(new THREE.TorusGeometry(0.041, 0.017, 10, 22).rotateX(Math.PI / 2), roll, [0, -0.064, 0])
      .add(new THREE.CylinderGeometry(0.039, 0.036, 0.03, 16), knit, [0, -0.09, 0])
      .add(taper(0.036, 0.027, g.fore), skin)
      .bake();
    const wrist = group(elbow, 0, -g.fore, 0);
    const fingers = hand(wrist, g.hand, skin, s, 1.18);
    return { root, elbow, wrist, fingers };
  };
  const lL = leg(1), lR = leg(-1), aL = arm(1), aR = arm(-1);

  // Neck craned forward out of the roll-neck.
  const neck = group(torso, 0, 0.575, -0.008);
  neck.rotation.x = 0.34;
  new Part(neck)
    .add(new THREE.CylinderGeometry(0.036, 0.042, 0.13, 16), skin, [0, 0.045, 0])
    .add(ball(0.012, 10, 8), skin, [0, 0.058, 0.032])
    .add(new THREE.TorusGeometry(0.042, 0.02, 10, 24).rotateX(Math.PI / 2), knit, [0, 0.008, 0.002])
    .add(new THREE.TorusGeometry(0.04, 0.018, 10, 24).rotateX(Math.PI / 2), knit, [0, 0.036, 0.002])
    .bake();
  const headBase = group(neck, 0, 0.09, 0);
  headBase.rotation.x = -0.3;
  headBase.scale.setScalar(1.18);
  const head = group(headBase);

  // Skull: one sculpted piece with the stubble painted on.
  const CY = 0.1, CZ = 0.02;
  const stubble = (p: THREE.Vector3): number => blend(skin, 0x9f9a96, 0.6 * smooth(0.06 - p.y, 0, 0.035) * smooth(p.z, -0.035, 0.01) * (1 - 0.75 * bump(p.y, 0.004, 0.02) * bump(p.x, 0, 0.034)));
  const hp = new Part(head).add(sculpt(ball(1, 44, 30), bramSkull), stubble);
  // Long nose with a drooping tip.
  hp.rod([0, 0.143, 0.106], [0, 0.092, 0.152], 0.0095, 0.0145, skin, true, 14);
  hp.rod([0, 0.092, 0.152], [0, 0.056, 0.164], 0.0145, 0.0185, skin, true, 14);
  for (const s of [-1, 1]) {
    hp.add(ball(0.0105, 12, 8), skin, [s * 0.0135, 0.058, 0.147]);
    ear(hp, s, 0.089, 0.108, 0.016, 0.04, skin);
    // Round wire glasses, and the bags under his eyes.
    hp.add(new THREE.TorusGeometry(0.031, 0.0034, 8, 30), wire, [s * 0.04, 0.127, 0.124], [0, s * 0.12, 0], 1, false);
    hp.rod([s * 0.071, 0.132, 0.12], [s * 0.094, 0.128, 0.02], 0.0028, 0.0028, wire, false, 6);
    hp.add(new THREE.TorusGeometry(0.019, 0.0026, 6, 14, 1.5).rotateZ(-Math.PI / 2 - 0.75), shade(skin, 0.74), [s * 0.04, 0.115, faceZ(bramSkull, 0.04, 0.115) + 0.002], [0.1, s * 0.15, 0], 1, false);
  }
  hp.add(new THREE.TorusGeometry(0.011, 0.0032, 8, 12, Math.PI), wire, [0, 0.131, 0.126], ZERO, 1, false);
  // Forehead lines.
  for (const y of [0.176, 0.192]) for (const s of [-1, 1]) hp.rod([0, y + 0.002, faceZ(bramSkull, 0, y) + 0.001], [s * 0.034, y - 0.002, faceZ(bramSkull, 0.034, y) + 0.001], 0.0022, 0.0018, shade(skin, 0.76), false, 5);
  hp.bake();

  const face: Face = { lids: [], pupils: [], brows: [] };
  for (const s of [1, -1]) eye(head, face, s, 0.04, 0.128, 0.094, 0.022, shade(skin, 0.93));
  // Two bushy brows that do not meet; the left one rides higher.
  const browY = [0.171, 0.163];
  [1, -1].forEach((s, i) => {
    const brow = group(head, s * 0.042, browY[i]!, 0.118);
    brow.rotation.set(0, s * 0.25, s * (i ? 0.2 : 0.02));
    new Part(brow).add(puff(1, 3 + i * 5, 0.2), browC, ZERO, ZERO, [0.03, 0.0115, 0.013], false).add(puff(1, 7 + i, 0.25), browC, [s * 0.02, 0.003, -0.004], ZERO, [0.016, 0.01, 0.011], false).bake();
    face.brows.push(brow);
  });
  const mouth = put(head, ball(1, 16, 10), 0x4a2326, 0.004, 0.006, faceZ(bramSkull, 0.004, 0.006) - 0.003, false);
  mouth.scale.set(0.027, 0.003, 0.01);
  mouth.rotation.z = 0.07;

  // Hair: a neat horseshoe of white round the sides and back, short tufts over the ears, and a flat cap over the bald crown.
  const hair = group(head, 0, CY, CZ);
  const hr = new Part(hair);
  hr.round = [0, 0.02, -0.045, 0.8];
  const mass: number[][] = [[0, -0.01, -0.085, 0.098, 0.082, 0.066], [0.086, -0.012, -0.05, 0.05, 0.07, 0.064], [-0.084, -0.012, -0.052, 0.048, 0.068, 0.062]];
  mass.forEach(([x, y, z, rx, ry, rz], i) => hr.add(puff(1, i * 2.1 + 1, 0.1, 0.05), hairC, [x!, y!, z!], ZERO, [rx!, ry!, rz!]));
  const centre: V3 = [0, 0, -0.04];
  const locks: [V3, V3, number][] = [
    // over each ear, and the nape
    [[0.1, 0.0, -0.03], [0.135, -0.03, -0.075], 0.07], [[-0.098, 0.0, -0.035], [-0.13, -0.03, -0.078], 0.066],
    [[0.03, -0.045, -0.105], [0.045, -0.085, -0.15], 0.075], [[-0.03, -0.045, -0.105], [-0.04, -0.09, -0.148], 0.07],
  ];
  locks.forEach(([a, b, w], i) => hr.add(lock(a, b, w, w * 0.78, centre, -0.01, i * 1.9 + 0.4, 0.86, 0.075), hairC));
  // The cap: a soft low crown in workshop tweed, pulled forward over a short stiff peak, with a button on top.
  const capC = 0x6b5a48, capDark = shade(capC, 0.78);
  hr.add(ball(1, 28, 16), capC, [0, 0.098, 0.012], [-0.14, 0, 0], [0.108, 0.05, 0.128]);
  hr.add(new THREE.TorusGeometry(0.094, 0.011, 8, 30).rotateX(Math.PI / 2), capDark, [0, 0.074, 0.004], [-0.1, 0, 0], [1, 1, 1.14]);
  hr.add(slab(0.15, 0.012, 0.085, 0.45), capDark, [0, 0.072, 0.128], [0.2, 0, 0]);
  hr.add(ball(0.012, 10, 8), capDark, [0, 0.148, 0.004]);
  hr.bake();

  const grip = group(aR.wrist, 0.03, -0.07, 0.03);
  return {
    legL: lL.root, legR: lR.root, armL: aL.root, armR: aR.root, head, grip,
    fx: {
      torso, hips, kneeL: lL.knee, kneeR: lR.knee, elbowL: aL.elbow, elbowR: aR.elbow, ankleL: lL.ankle, ankleR: lR.ankle, wristL: aL.wrist, wristR: aR.wrist,
      fingersL: aL.fingers, fingersR: aR.fingers, ...face, mouth, tails, hair,
      lidOpen: -0.5, eyeR: 0.022, mouthOpen: 0.02, mouthRest: 0.15, browY, seed: 0, gait: g, state: newMotion(),
    },
  };
}

// --- Pip --------------------------------------------------------------------------------------------

const PIP: Gait = {
  id: 'pip', thigh: 0.175, shin: 0.175, ankle: 0.065, foot: 0.075, heel: 0.045, upper: 0.155, fore: 0.145, hand: 0.047,
  reach: [0.3, 0.42], walk: 2.0, run: 4.6, lift: [0.05, 0.13], bob: 0.012, armSwing: [0.5, 0.95], lean: [0.02, 0.32], elbow: [0.22, 1.5],
  sway: 0.01, hipTwist: 0.2, twist: 0.22, toeOut: 0.06, crouch: 0.06, breath: 2.2,
  aim: [-0.21, 0.2, 0.24, 0.7], air: [-1.0, 1.5, -0.45, 1.3, -2.45, 0.95, 0.4],
};

/** Pip's skull, from a unit sphere to head space: big and round, full in the cheeks, a small soft chin. `k` swells it (hair). */
function pipSkull(p: THREE.Vector3, k = 1): void {
  const t = Math.max(0, -p.y);
  const wx = 0.2 * (1 + 0.045 * bump(p.y, -0.32, 0.4) - 0.16 * smooth(t, 0.6, 1));
  p.set(p.x * wx * k, p.y * (p.y > 0 ? 0.205 : 0.198) * k, p.z * 0.186 * (p.z > 0 ? 0.95 : 1.03) * k);
  if (p.z > 0) p.z += 0.01 * smooth(t, 0.55, 0.95);
  p.y += 0.19; p.z += 0.012;
}

/**
 * Pip: a small thin kid with a big round head on a thin neck. Wide eyes, snub nose, freckles, worried brows and
 * short messy auburn hair with a cowlick. Plain teal ringer T-shirt, charcoal shorts, red sneakers.
 */
function buildPip(body: THREE.Group, look: Look): Built {
  const [tee, shorts, kicks] = look;
  const g = PIP, skin = SKIN, hairC = 0x7b3620, band = 0xf7f3ea, rubber = 0xf3efe6;
  const HIP = g.ankle + g.shin + g.thigh;
  const skull = (p: THREE.Vector3): void => pipSkull(p);

  const hips = group(body, 0, HIP, 0);
  new Part(hips).add(ball(1, 20, 14), shorts, [0, -0.062, -0.004], ZERO, [0.102, 0.056, 0.067]).bake();
  const leg = (s: number) => {
    const root = group(hips, s * 0.056, 0, 0);
    new Part(root)
      .add(taper(0.036, 0.03, g.thigh), skin)
      .add(new THREE.CylinderGeometry(0.036, 0.066, 0.135, 18), shorts, [0, -0.068, 0]) // narrow at the top, so it stays inside the T-shirt when he turns
      .add(new THREE.CylinderGeometry(0.0665, 0.0665, 0.012, 18), shade(shorts, 0.8), [0, -0.126, 0], ZERO, 1, false)
      .bake();
    const knee = group(root, 0, -g.thigh, 0);
    new Part(knee)
      .add(ball(0.032, 14, 10), skin)
      .add(taper(0.03, 0.024, g.shin), skin)
      .add(new THREE.CylinderGeometry(0.03, 0.028, 0.06, 14), band, [0, -g.shin + 0.035, 0])
      .add(new THREE.TorusGeometry(0.028, 0.009, 8, 16).rotateX(Math.PI / 2), band, [0, -g.shin + 0.066, 0])
      .bake();
    const ankle = group(knee, 0, -g.shin, 0);
    const shoe = new Part(ankle)
      .add(shoeSole(0.094, 0.215, 0.03), rubber, [0, -g.ankle + 0.015, 0.04])
      .add(shoeUpper(0.088, 0.2, 0.044, 0.066), (p) => (p.z < -0.075 && p.y > 0.02 ? band : kicks), [0, -g.ankle + 0.028, 0.04])
      .add(ball(1, 16, 10), rubber, [0, -g.ankle + 0.03, 0.115], ZERO, [0.04, 0.03, 0.034]) // toe cap
      .add(new THREE.CylinderGeometry(0.034, 0.038, 0.04, 14), kicks, [0, -0.01, -0.012]);
    for (const k of [0, 1, 2]) shoe.add(slab(0.04, 0.007, 0.011, 0.5), band, [0, -g.ankle + 0.074 - k * 0.008, 0.035 + k * 0.022], [0.35, 0, 0], 1, false);
    shoe.bake();
    return { root, knee, ankle };
  };

  // A T-shirt a size too big for him, white bands at the collar and sleeves.
  const torso = group(body, 0, HIP, 0);
  const shirt = section([[-0.045, 0.124, 0.089, 0.092], [0.03, 0.113, 0.079, 0.083], [0.16, 0.11, 0.078, 0.082], [0.255, 0.116, 0.07, 0.078], [0.305, 0.076, 0.054, 0.06], [0.338, 0.04, 0.04, 0.043]]);
  new Part(torso)
    .add(tube(shirt, -0.045, 0.338), tee)
    .add(tube(shirt, -0.047, -0.03, 0.004, 36, 1), tee) // hem
    .add(new THREE.TorusGeometry(0.043, 0.0115, 10, 26).rotateX(Math.PI / 2), band, [0, 0.332, 0.004], [0.22, 0, 0])
    .add(new THREE.CylinderGeometry(0.029, 0.032, 0.09, 14), skin, [0, 0.365, 0])
    .bake();
  const arm = (s: number) => {
    const root = group(torso, s * 0.108, 0.262, 0);
    new Part(root)
      .add(ball(0.039, 16, 10), tee, ZERO, ZERO, [1, 0.5, 1])
      .add(ball(0.045, 16, 10), tee, [-s * 0.02, 0.004, 0], ZERO, [1.3, 0.62, 1.02]) // shoulder seam: the sleeve cap runs into the shirt
      .add(new THREE.CylinderGeometry(0.038, 0.041, 0.085, 16), tee, [0, -0.045, 0])
      .add(new THREE.TorusGeometry(0.04, 0.007, 8, 20).rotateX(Math.PI / 2), band, [0, -0.088, 0])
      .add(taper(0.025, 0.022, g.upper), skin)
      .bake();
    const elbow = group(root, 0, -g.upper, 0);
    new Part(elbow).add(ball(0.0245, 12, 8), skin).add(taper(0.023, 0.019, g.fore), skin).bake();
    const wrist = group(elbow, 0, -g.fore, 0);
    const fingers = hand(wrist, g.hand, skin, s, 1);
    return { root, elbow, wrist, fingers };
  };
  const lL = leg(1), lR = leg(-1), aL = arm(1), aR = arm(-1);

  const head = group(torso, 0, 0.385, 0.004);
  const CY = 0.19, CZ = 0.012;
  const blush = (p: THREE.Vector3): number => blend(skin, 0xe79a86, 0.4 * bump(Math.abs(p.x), 0.105, 0.05) * bump(p.y, 0.105, 0.04) * smooth(p.z, 0.1, 0.16));
  const hp = new Part(head).add(sculpt(ball(1, 44, 30), skull), blush);
  hp.add(ball(1, 14, 10), skin, [0, 0.118, faceZ(skull, 0, 0.118) + 0.006], [-0.25, 0, 0], [0.023, 0.019, 0.022]); // snub nose
  for (const s of [-1, 1]) {
    ear(hp, s, 0.197, 0.165, 0.0, 0.045, skin);
    // Freckles over the cheeks and the bridge of the nose.
    for (const [fx, fy] of [[0.062, 0.118], [0.088, 0.128], [0.1, 0.106], [0.076, 0.098], [0.03, 0.137]] as const) {
      hp.add(ball(0.0058, 8, 6), shade(skin, 0.74), [s * fx, fy, faceZ(skull, fx, fy) + 0.001], [0, s * fx * 5, 0], [1, 1, 0.3], false);
    }
  }
  hp.bake();

  const face: Face = { lids: [], pupils: [], brows: [] };
  const browY = [0.25, 0.25];
  [1, -1].forEach((s) => {
    eye(head, face, s, 0.078, 0.175, faceZ(skull, 0.078, 0.175) - 0.021, 0.05, shade(skin, 0.93));
    // Thin brows tipped up in the middle: he worries.
    const brow = group(head, s * 0.078, 0.25, faceZ(skull, 0.078, 0.25) + 0.004);
    brow.rotation.set(0.1, s * 0.4, -s * 0.28);
    new Part(brow).rod([-0.03, 0, 0], [0.03, 0, 0], 0.0065, 0.0065, hairC, false, 8).bake();
    face.brows.push(brow);
  });
  const mouth = put(head, ball(1, 16, 10), 0x4a2326, 0, 0.07, faceZ(skull, 0, 0.07) - 0.004, false);
  mouth.scale.set(0.026, 0.003, 0.012);

  // Hair: a cap with a ragged hairline, an untidy fringe, tufts over the ears and a cowlick that never lies down.
  const hr = new Part(head);
  hr.round = [0, CY, CZ, 0.8];
  hr.add(sculpt(ball(1, 40, 26), (p) => {
    const az = Math.atan2(p.x, p.z), front = Math.cos(az);
    const line = mix(-0.42, 0.5, smooth(front, -0.15, 0.95)) + 0.05 * Math.sin(az * 7 + 1) + 0.035 * Math.sin(az * 13 + 2);
    pipSkull(p, p.y > line ? 1.05 + 0.012 * Math.sin(az * 9) * Math.sin(p.y * 7) : 0.9);
  }), hairC);
  hr.add(puff(1, 4, 0.08), hairC, [0, CY + 0.085, CZ - 0.02], ZERO, [0.186, 0.14, 0.172]);
  const centre: V3 = [0, CY, CZ];
  const tuft = (a: V3, b: V3, w: number, curl = 0.012): void => { hr.add(lock([a[0], a[1] + CY, a[2] + CZ], [b[0], b[1] + CY, b[2] + CZ], w, w * 0.6, centre, curl, a[0] * 30 + a[1] * 17), hairC); };
  // fringe, his left to his right, uneven on purpose
  tuft([0.12, 0.13, 0.1], [0.155, 0.045, 0.125], 0.09);
  tuft([0.07, 0.16, 0.11], [0.068, 0.065, 0.168], 0.095);
  tuft([0.01, 0.17, 0.12], [-0.025, 0.09, 0.184], 0.09);
  tuft([-0.05, 0.165, 0.11], [-0.09, 0.07, 0.165], 0.09);
  tuft([-0.11, 0.14, 0.09], [-0.165, 0.065, 0.11], 0.085);
  // over the ears and down the back
  for (const s of [-1, 1]) {
    tuft([s * 0.165, 0.08, 0.02], [s * 0.21, -0.005, 0.03], 0.095);
    tuft([s * 0.17, 0.05, -0.06], [s * 0.205, -0.045, -0.085], 0.105);
    tuft([s * 0.1, 0.0, -0.145], [s * 0.118, -0.095, -0.165], 0.115);
  }
  tuft([0.0, 0.02, -0.165], [0.01, -0.09, -0.185], 0.115);
  // bits that stick up
  tuft([-0.08, 0.17, -0.05], [-0.15, 0.225, -0.085], 0.08, -0.02);
  tuft([0.1, 0.175, -0.02], [0.15, 0.225, -0.03], 0.07, -0.02);
  tuft([0.06, 0.16, -0.11], [0.09, 0.195, -0.175], 0.075, -0.015);
  hr.bake();
  const cowlick = group(head, 0.02, CY + 0.2, CZ - 0.06);
  const cl = new Part(cowlick);
  cl.round = [0, -0.2, 0.06, 0.6];
  cl.add(lock([0, -0.03, 0], [0.02, 0.085, -0.03], 0.075, 0.06, [0, -0.2, 0.3], 0.03, 2), hairC)
    .add(lock([-0.03, -0.03, 0.01], [-0.065, 0.045, -0.015], 0.06, 0.05, [0, -0.2, 0.3], 0.015, 5), hairC)
    .bake();

  const grip = group(aR.wrist, 0.021, -0.05, 0.024);
  return {
    legL: lL.root, legR: lR.root, armL: aL.root, armR: aR.root, head, grip,
    fx: {
      torso, hips, kneeL: lL.knee, kneeR: lR.knee, elbowL: aL.elbow, elbowR: aR.elbow, ankleL: lL.ankle, ankleR: lR.ankle, wristL: aL.wrist, wristR: aR.wrist,
      fingersL: aL.fingers, fingersR: aR.fingers, ...face, mouth, tails: [], hair: cowlick,
      lidOpen: -1.25, eyeR: 0.05, mouthOpen: 0.03, mouthRest: 0.1, browY, seed: 1.7, gait: g, state: newMotion(),
    },
  };
}

export function buildCharacter(id: CharacterId, outfit = 'default'): CharacterRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const look = (OUTFITS[outfit] ?? OUTFITS.default!)[id];
  const rig: CharacterRig = { root, body, ...(id === 'bram' ? buildBram(body, look) : buildPip(body, look)) };
  animateCharacter(rig, 0, 0, false, 0);
  rig.fx!.state.t = NaN;
  return rig;
}

// --- Animation ----------------------------------------------------------------------------------------

interface Step { z: number; y: number; pitch: number }
const stepL: Step = { z: 0, y: 0, pitch: 0 }, stepR: Step = { z: 0, y: 0, pitch: 0 };

/**
 * Where one ankle is at `p` through its cycle (0 = the foot lands): planted and sliding back under the hip, then lifted
 * and swung through. `front` is the share of the stride that lies ahead of the hip.
 */
function footAt(out: Step, p: number, plant: number, stride: number, front: number, g: Gait, run: number, move: number): void {
  const strike = mix(0.32, 0.1, run) * move, toe = mix(0.5, 0.8, run) * move;
  if (p < plant) {
    const u = p / plant;
    out.pitch = toe * smooth(u, 0.5, 1) - strike * (1 - smooth(u, 0, 0.22));
    // Rolling up onto the toes carries the ankle up and forward; landing on the heel holds it back.
    out.z = stride * (front - u) + (out.pitch > 0 ? (1 - Math.cos(out.pitch)) * g.foot : -(1 - Math.cos(out.pitch)) * g.heel);
    out.y = out.pitch > 0 ? Math.sin(out.pitch) * g.foot : -Math.sin(out.pitch) * g.heel;
  } else {
    const u = (p - plant) / (1 - plant), off = (1 - u) * (1 - u);
    out.pitch = mix(toe, -strike, smooth(u, 0.2, 0.92)) + run * 0.4 * Math.sin(Math.PI * u) * move;
    out.z = stride * (front - 1 + u * u * (3 - 2 * u)) + off * (1 - Math.cos(toe)) * g.foot;
    out.y = Math.sin(Math.PI * Math.pow(u, 0.72)) * mix(g.lift[0], g.lift[1], run) * move + off * Math.sin(toe) * g.foot;
  }
}

/** Bends hip and knee so the ankle lands on its step; `k` fades toward the airborne angles. `tip` is the pelvis's own forward tilt. */
function poseLeg(hip: THREE.Object3D, knee: THREE.Object3D, ankle: THREE.Object3D, g: Gait, hipH: number, step: Step, k: number, airHip: number, airKnee: number, tip: number): void {
  const dz = step.z, dy = Math.max(0.04, hipH - step.y);
  const d = Math.min(g.thigh + g.shin - 0.001, Math.hypot(dz, dy));
  const inner = Math.acos(clamp((g.thigh * g.thigh + g.shin * g.shin - d * d) / (2 * g.thigh * g.shin), -1, 1));
  const lead = Math.acos(clamp((g.thigh * g.thigh + d * d - g.shin * g.shin) / (2 * g.thigh * d), -1, 1));
  const hx = mix(airHip, -(Math.atan2(dz, dy) + lead), k), kx = mix(airKnee, Math.PI - inner, k);
  hip.rotation.x = hx - tip;
  knee.rotation.x = kx;
  ankle.rotation.x = mix(0.45, step.pitch - hx - kx, k);
}

const qT = new THREE.Quaternion(), qW = new THREE.Quaternion(), qU = new THREE.Quaternion(), qF = new THREE.Quaternion(), qA = new THREE.Quaternion();
const vS = new THREE.Vector3(), vN = new THREE.Vector3(), vE = new THREE.Vector3(), vP = new THREE.Vector3(), vW = new THREE.Vector3(), vG = new THREE.Vector3(), vO = new THREE.Vector3();

/**
 * Two-bone reach: turns the upper arm and forearm so the wrist lands on `target` (torso space) with the elbow swung
 * toward `pole`, blended in by k. Leaves the forearm's full-pose orientation in qF.
 */
function reachArm(arm: THREE.Object3D, elbow: THREE.Object3D, upper: number, fore: number, target: THREE.Vector3, pole: THREE.Vector3, k: number): void {
  vN.copy(target).sub(arm.position);
  const d = clamp(vN.length(), Math.abs(upper - fore) + 0.005, upper + fore - 0.002);
  vN.normalize();
  const a = (upper * upper - fore * fore + d * d) / (2 * d), h = Math.sqrt(Math.max(0, upper * upper - a * a));
  vP.copy(pole).addScaledVector(vN, -pole.dot(vN)).normalize();
  vE.copy(vN).multiplyScalar(a).addScaledVector(vP, h); // elbow, from the shoulder
  vS.copy(vN).multiplyScalar(d).sub(vE); // elbow to wrist
  qU.setFromUnitVectors(DOWN, vE.normalize());
  qF.setFromUnitVectors(DOWN, vS.normalize());
  arm.quaternion.slerp(qU, k);
  elbow.quaternion.slerp(qA.copy(qU).invert().multiply(qF), k);
}

/** Damped spring toward `to`; snaps there when there is no usable time step. */
function spring(pos: number[], vel: number[], i: number, to: number, dt: number, stiff: number, damp: number): number {
  if (dt <= 0) { pos[i] = to; vel[i] = 0; return to; }
  vel[i] = vel[i]! + ((to - pos[i]!) * stiff - vel[i]! * damp) * dt;
  pos[i] = pos[i]! + vel[i]! * dt;
  return pos[i]!;
}

const hash = (n: number): number => frac(Math.sin(n * 127.1 + 31.7) * 43758.5453);

/** Leans the torso forward just far enough for both hands to reach (x, y, z) in body space, and puts them there. */
function gripAhead(rig: CharacterRig, fx: CharacterFx, x: number, y: number, z: number, least: number, most: number, twist: number, stagger: number): number {
  const g = fx.gait, reach = (g.upper + g.fore) * 0.93;
  let lean = least;
  for (; lean < most; lean += 0.05) {
    // The shoulder, swung forward about the hips by the lean.
    const sy = rig.armL.position.y, sz = rig.armL.position.z, py = fx.torso.position.y + sy * Math.cos(lean) - sz * Math.sin(lean), pz = fx.torso.position.z + sy * Math.sin(lean) + sz * Math.cos(lean);
    if (Math.hypot(y - py, z + stagger - pz, Math.abs(rig.armL.position.x) - x) <= reach) break;
  }
  fx.torso.rotation.set(lean, twist, 0);
  qT.copy(fx.torso.quaternion).invert();
  vS.set(x, y, z - stagger).sub(fx.torso.position).applyQuaternion(qT);
  reachArm(rig.armL, fx.elbowL, g.upper, g.fore, vS, vO.set(0.8, -1, -0.3), 1);
  vS.set(-x, y, z + stagger).sub(fx.torso.position).applyQuaternion(qT);
  reachArm(rig.armR, fx.elbowR, g.upper, g.fore, vS, vO.set(-0.8, -1, -0.3), 1);
  return lean;
}

/** Seats the rig on a ride. Runs after the standing pose, so breathing, blinking, hair and coat tails carry on underneath. */
function rideCharacter(rig: CharacterRig, fx: CharacterFx, ride: string, time: number): void {
  const g = fx.gait, legLen = g.thigh + g.shin, hipY = g.ankle + legLen, seed = fx.seed, breath = Math.sin(time * g.breath + seed);
  const curl = (joints: THREE.Object3D[], a: number, b: number): void => { joints[0]!.rotation.z = -a; joints[1]!.rotation.z = -b; };
  const glance = Math.sin(time * 0.41 + seed) + 0.5 * Math.sin(time * 0.9 + seed * 3);
  rig.body.position.y = 0;
  fx.hips.position.x = 0; fx.torso.position.x = 0;
  fx.wristL.rotation.set(0, 0, 0); fx.wristR.rotation.set(0, 0, 0);
  let lean = 0;
  if (ride === 'broom') {
    // Astride the handle like a jockey: thighs forward along it and gripping, shins folded back, toes trailing; the
    // weight is on the hands, both wrapped round the stick out in front.
    fx.hips.rotation.set(0.22, 0, 0);
    for (const [leg, knee, ankle, side] of [[rig.legL, fx.kneeL, fx.ankleL, 1], [rig.legR, fx.kneeR, fx.ankleR, -1]] as const) {
      const w = Math.sin(time * 1.7 + seed + side) * 0.03;
      leg.rotation.set(-1.32 + w, side * 0.1, side * 0.26);
      knee.rotation.x = 1.95 - w * 2;
      ankle.rotation.x = 0.75;
    }
    lean = gripAhead(rig, fx, 0.03, hipY - 0.1, 0.16 + (g.upper + g.fore) * 0.42, 0.4, 1.0, 0, 0.045) + breath * 0.008;
    curl(fx.fingersL, 1.2, 1.3); curl(fx.fingersR, 1.2, 1.3);
    fx.wristL.rotation.x = fx.wristR.rotation.x = -0.5;
  } else if (ride === 'glorp') {
    // Astride something as wide as a sofa: thighs out and down over its flanks, heels in, hands on the saddle horn.
    const out = clamp(1.02 - legLen * 0.42, 0.62, 1.0), bob = Math.sin(time * 5.2 + seed) * 0.02;
    fx.hips.rotation.set(0.05, 0, 0);
    for (const [leg, knee, ankle, side] of [[rig.legL, fx.kneeL, fx.ankleL, 1], [rig.legR, fx.kneeR, fx.ankleR, -1]] as const) {
      leg.rotation.set(-0.62, side * 0.25, side * out);
      knee.rotation.x = 0.95 + bob;
      ankle.rotation.x = -0.15;
    }
    lean = gripAhead(rig, fx, 0.045, hipY + 0.02, 0.1 + (g.upper + g.fore) * 0.4, 0.06, 0.7, 0, 0.02);
    curl(fx.fingersL, 1.1, 1.2); curl(fx.fingersR, 1.1, 1.2);
  } else if (ride === 'board') {
    // Side-on with the front foot leading, knees soft, arms out for balance, eyes where it is going.
    const dip = Math.sin(time * 2.1 + seed) * 0.04, hip = 0.46 + dip, splay = 0.34, drop = legLen * (1 - Math.cos(hip) * Math.cos(splay));
    rig.body.position.y = -drop;
    fx.hips.rotation.set(0, -1.15, 0);
    for (const [leg, knee, ankle, side] of [[rig.legL, fx.kneeL, fx.ankleL, 1], [rig.legR, fx.kneeR, fx.ankleR, -1]] as const) {
      leg.rotation.set(-hip, 0, side * splay);
      knee.rotation.x = hip * 2;
      ankle.rotation.x = -hip;
    }
    lean = 0.16;
    fx.torso.rotation.set(lean, -0.95, Math.sin(time * 1.3 + seed) * 0.04);
    rig.armL.rotation.set(0.1, 0, 1.15 + dip * 2); rig.armR.rotation.set(-0.1, 0, -0.95 + dip * 2);
    fx.elbowL.rotation.set(-0.25, 0, 0); fx.elbowR.rotation.set(-0.35, 0, 0);
    curl(fx.fingersL, 0.3, 0.4); curl(fx.fingersR, 0.3, 0.4);
    rig.head.rotation.set(-0.05, 0.95 + glance * 0.08, 0);
    return;
  } else {
    // Sat in a seat: thighs level, shins down, hands on the knees (or on whatever there is to steer with).
    fx.hips.rotation.set(-0.08, 0, 0);
    for (const [leg, knee, ankle, side] of [[rig.legL, fx.kneeL, fx.ankleL, 1], [rig.legR, fx.kneeR, fx.ankleR, -1]] as const) {
      leg.rotation.set(-1.42, 0, side * 0.07);
      knee.rotation.x = 1.38;
      ankle.rotation.x = 0.05;
    }
    lean = -0.06 + breath * 0.006;
    fx.torso.rotation.set(lean, 0, 0);
    rig.armL.rotation.set(-0.72, 0, 0.1); rig.armR.rotation.set(-0.72, 0, -0.1);
    fx.elbowL.rotation.set(-0.7, 0, 0); fx.elbowR.rotation.set(-0.7, 0, 0);
    curl(fx.fingersL, 0.9, 1.0); curl(fx.fingersR, 0.9, 1.0);
  }
  // Coat tails: the front pair lies over the thighs, the back pair drapes off the seat (and flutters on a broom).
  const front = ride === 'broom' ? -0.95 : ride === 'glorp' ? -0.45 : -1.2, back = ride === 'broom' ? 0.55 + Math.sin(time * 7 + seed) * 0.08 : ride === 'glorp' ? 0.5 : 0.25;
  fx.tails.forEach((tail, i) => {
    const side = i % 2 ? -1 : 1, lower = tail.children[tail.children.length - 1]!;
    tail.rotation.x = (i < 2 ? front : back) - lean * 0.6;
    tail.rotation.z = side * (i < 2 ? 0.35 : 0.12);
    lower.rotation.x = i < 2 ? 0.75 : ride === 'broom' ? 0.3 + Math.sin(time * 9 + seed + i) * 0.1 : -0.35;
    lower.rotation.z = 0;
  });
  // Chin up: the head undoes the lean and keeps a look-out.
  rig.head.rotation.set(-lean * 0.82 + breath * 0.01, glance * 0.2, 0);
}

/** On a wall, facing it: hand over hand and foot over foot, or (mantling) pushing up over the edge with a knee up. */
function climbCharacter(rig: CharacterRig, fx: CharacterFx, climb: { phase: number; mantle: number }, time: number): void {
  const seed = fx.seed, breath = Math.sin(time * fx.gait.breath + seed);
  const curl = (joints: THREE.Object3D[], a: number, b: number): void => { joints[0]!.rotation.z = -a; joints[1]!.rotation.z = -b; };
  rig.body.position.y = 0;
  fx.hips.position.x = 0; fx.torso.position.x = 0;
  fx.wristL.rotation.set(0, 0, 0); fx.wristR.rotation.set(0, 0, 0);
  let lean: number;
  if (climb.mantle < 0) {
    // One full reach of each hand per 1.2 m climbed: the high hand is nearly straight up, the low one bent at the
    // shoulder; the foot on the same side as the low hand is the one stepped up and pushing.
    const p = (climb.phase / 1.2) * TAU, s = Math.sin(p), upL = Math.max(0, s), upR = Math.max(0, -s);
    fx.hips.rotation.set(-0.06, 0, 0);
    lean = 0.1 + breath * 0.01;
    fx.torso.rotation.set(lean, 0, 0);
    rig.armL.rotation.set(-2.5 - 0.45 * upL + 0.35 * upR, 0, 0.2);
    rig.armR.rotation.set(-2.5 - 0.45 * upR + 0.35 * upL, 0, -0.2);
    fx.elbowL.rotation.set(-0.25 - 0.9 * upR, 0, 0);
    fx.elbowR.rotation.set(-0.25 - 0.9 * upL, 0, 0);
    for (const [leg, knee, ankle, side, lift] of [[rig.legL, fx.kneeL, fx.ankleL, 1, upR], [rig.legR, fx.kneeR, fx.ankleR, -1, upL]] as const) {
      leg.rotation.set(-0.25 - 0.95 * lift, 0, side * 0.14);
      knee.rotation.x = 0.35 + 1.25 * lift;
      ankle.rotation.x = -0.1 - 0.3 * lift;
    }
    curl(fx.fingersL, 1.1, 1.2); curl(fx.fingersR, 1.1, 1.2);
    rig.head.rotation.set(-0.45 - lean * 0.5, Math.sin(time * 0.5 + seed) * 0.1, 0);
  } else {
    // The mantle: arms swing from overhead down to pushing on the edge, the body bends over it, a knee comes up onto it.
    const m = climb.mantle, push = smooth(m, 0, 0.55), knee = smooth(m, 0.35, 0.8), stand = smooth(m, 0.75, 1);
    lean = (0.15 + 0.65 * push) * (1 - stand * 0.8);
    fx.hips.rotation.set(0.2 * push * (1 - stand), 0, 0);
    fx.torso.rotation.set(lean, 0, 0);
    for (const [arm, elbow, side] of [[rig.armL, fx.elbowL, 1], [rig.armR, fx.elbowR, -1]] as const) {
      arm.rotation.set(-2.6 + 2.2 * push + 0.3 * stand, 0, side * (0.2 + 0.15 * push));
      elbow.rotation.set(-0.3 - 0.9 * Math.sin(push * Math.PI) * (1 - stand), 0, 0);
    }
    rig.legL.rotation.set(-0.3 - 1.4 * knee * (1 - stand), 0, 0.12); fx.kneeL.rotation.x = 0.4 + 1.8 * knee * (1 - stand); fx.ankleL.rotation.x = -0.2;
    rig.legR.rotation.set(0.15 * push * (1 - stand), 0, -0.12); fx.kneeR.rotation.x = 0.3 * (1 - stand); fx.ankleR.rotation.x = 0.2 * (1 - stand);
    curl(fx.fingersL, 0.6, 0.7); curl(fx.fingersR, 0.6, 0.7);
    rig.head.rotation.set(-lean * 0.7, 0, 0);
  }
  // Coat tails hang down the back.
  fx.tails.forEach((tail, i) => {
    const side = i % 2 ? -1 : 1, lower = tail.children[tail.children.length - 1]!;
    tail.rotation.x = (i < 2 ? -0.15 : 0.15) - lean * 0.6;
    tail.rotation.z = side * 0.1;
    lower.rotation.x = 0.1; lower.rotation.z = 0;
  });
}

/**
 * Poses the rig for this frame. `phase` advances by 2π per walk cycle, `speed` is horizontal speed, `air` whether
 * off the ground, `time` seconds. Feet are planted by reaching for steps on the ground, so the stride scales with speed.
 */
export function animateCharacter(rig: CharacterRig, phase: number, speed: number, air: boolean, time: number, pose?: ArmPose): void {
  const fx = rig.fx;
  if (!fx) return;
  const g = fx.gait, st = fx.state, seed = fx.seed;
  let dt = time - st.t;
  if (!(dt > 0 && dt < 0.25)) dt = 0; // first frame, or time jumped: no history to smooth from
  dt = Math.min(dt, 1 / 30);
  const ease = (rate: number): number => (dt > 0 ? 1 - Math.exp(-rate * dt) : 1);
  st.t = time;
  st.air += ((air ? 1 : 0) - st.air) * ease(air ? 18 : 14);
  if (!air && st.wasAir && dt > 0) st.land = 1;
  st.wasAir = air;
  st.land = dt > 0 ? Math.max(0, st.land - dt * 3.2) : 0;
  const A = st.air, ground = 1 - A;

  const move = smooth(speed, 0.05, 1.1) * ground, run = smooth(speed, g.walk, g.run), still = 1 - move;
  const pL = frac(phase / TAU), pR = frac(pL + 0.5);
  const plant = mix(0.6, 0.36, run), front = mix(0.42, 0.3, run);
  const stride = Math.min(plant * strideLength(g.id, speed), mix(g.reach[0], g.reach[1], run)) * move;
  const breath = Math.sin(time * g.breath + seed), flail = Math.sin(time * 9 + seed);
  const legLen = g.thigh + g.shin;

  // Hips ride as high as the legs allow: at a walk they vault over the standing leg and dip as the next foot reaches
  // out; at a run they sink into each step and float between them.
  const beat = Math.cos(2 * TAU * (pL - plant / 2)), onStrike = Math.cos(TAU * plant);
  const land = Math.sin(Math.min(1, st.land * 1.25) * Math.PI) * st.land;
  const tall = legLen * 0.986, fit = Math.min(tall, Math.sqrt(Math.max(0.01, (legLen * 0.995) ** 2 - (stride * front) ** 2)));
  const hipH = mix(fit + (tall - fit) * clamp((beat - onStrike) / (1 - onStrike), -0.2, 1), fit - g.bob * (beat - onStrike), run) - land * g.crouch;
  rig.body.position.y = (hipH - legLen) * ground;

  // Spine: leans into the run, shoulders turn against the hips, and the pelvis tips forward with it.
  const lean = mix(mix(g.lean[0], g.lean[1], smooth(speed, 0.5, g.run * 1.4)), -0.08, A) + breath * 0.006 * still + land * 0.12;
  const twist = g.twist * Math.cos(TAU * pL - 0.2) * move;
  // Weight shifts over the standing leg; standing still it drifts slowly from foot to foot.
  const over = Math.cos(TAU * (pL - plant / 2));
  const shift = (g.sway * over * move * (1 - 0.6 * run) + Math.sin(time * 0.55 + seed * 2) * g.sway * 0.8 * still) * ground;
  const tilt = shift * 1.6, tip = lean * 0.6;
  fx.hips.position.x = shift;
  fx.hips.rotation.set(tip, -g.hipTwist * Math.cos(TAU * pL) * move, tilt);

  footAt(stepL, pL, plant, stride, front, g, run, move);
  footAt(stepR, pR, plant, stride, front, g, run, move);
  stepL.z += 0.02 * still; stepR.z -= 0.02 * still;
  const [aHipL, aKneeL, aHipR, aKneeR, aArm, aOut, aElbow] = g.air;
  poseLeg(rig.legL, fx.kneeL, fx.ankleL, g, hipH, stepL, ground, aHipL + flail * 0.07, aKneeL, tip);
  poseLeg(rig.legR, fx.kneeR, fx.ankleR, g, hipH, stepR, ground, aHipR - flail * 0.07, aKneeR, tip);
  const roll = -shift / legLen - tilt;
  rig.legL.rotation.z = roll + A * 0.1; rig.legR.rotation.z = roll - A * 0.1;
  rig.legL.rotation.y = g.toeOut * still; rig.legR.rotation.y = -g.toeOut * still;

  fx.torso.position.x = shift;
  fx.torso.rotation.set(lean, twist, -tilt * 0.7 + Math.sin(time * 0.8 + seed) * 0.008 * still);
  fx.torso.scale.set(1, 1 + breath * 0.006 * still, 1 + breath * 0.012 * still);

  // Arms swing against the legs, elbows folding as the pace rises.
  const armAmp = mix(g.armSwing[0], g.armSwing[1], run) * move;
  const sw = Math.cos(TAU * pL - 0.3) * armAmp;
  const bend = mix(g.elbow[0], g.elbow[1], run * move);
  const hang = -lean * 0.85, out = 0.07 + breath * 0.012 * still;
  rig.armL.rotation.set(mix(hang + sw, aArm + flail * 0.12, A), 0, mix(out, aOut, A));
  // The right hand has something in it: that arm swings less and stays lower, so the gun is carried, not waved about.
  rig.armR.rotation.set(mix(hang - sw * 0.5 - 0.12 * run * move, aArm - flail * 0.12, A), 0, -mix(out, aOut, A));
  fx.elbowL.rotation.set(-mix(bend + Math.max(0, -sw) * 0.5, aElbow, A), 0, 0);
  fx.elbowR.rotation.set(-mix(bend * 0.6 + Math.max(0, sw) * 0.3, aElbow, A), 0, 0);
  fx.wristL.rotation.set(0, 0, 0);
  fx.wristR.rotation.set(0, 0, 0);
  const curl = (joints: THREE.Object3D[], a: number, b: number): void => { joints[0]!.rotation.z = -a; joints[1]!.rotation.z = -b; };
  curl(fx.fingersL, mix(0.35, 1.0, Math.max(run * move, A * 0.2)), mix(0.5, 1.1, run * move));
  curl(fx.fingersR, 1.15, 1.25); // always round a handle

  // Head stays level over all of it, and looks about when there is nothing to do.
  const glance = (Math.sin(time * 0.37 + seed) + 0.5 * Math.sin(time * 0.83 + seed * 3)) * still;
  rig.head.rotation.set(
    -lean * 0.75 + mix(Math.cos(2 * TAU * pL) * 0.03 * move + breath * 0.012 * still, -0.15, A),
    -twist * 0.8 + glance * 0.22,
    tilt * 0.4 + Math.sin(time * 0.61 + seed) * 0.035 * still,
  );

  // Face.
  const bn = Math.floor((time + seed * 1.3) / 3.3);
  const bt = time + seed * 1.3 - bn * 3.3 - hash(bn + seed) * 1.6;
  const blink = bt > 0 && bt < 0.15 ? 1 - Math.abs(bt - 0.075) / 0.075 : 0;
  const open = mix(fx.lidOpen, Math.min(fx.lidOpen, -0.9), A);
  for (const lid of fx.lids) lid.rotation.x = open + (Math.PI / 2 - open) * blink;
  for (const p of fx.pupils) p.position.set(glance * fx.eyeR * 0.14 * (1 - A), A * fx.eyeR * 0.05, 0);
  fx.brows.forEach((b, i) => { b.position.y = fx.browY[i]! + fx.eyeR * (A * 0.3 - blink * 0.12); });
  const pant = run * move * (0.5 + 0.5 * Math.sin(phase * 2));
  fx.mouth.scale.y = fx.mouthOpen * (fx.mouthRest + (1 - fx.mouthRest) * Math.max(A, pant * 0.35));

  // Coat tails and hair trail behind whatever the body does.
  const thighL = -rig.legL.rotation.x, thighR = -rig.legR.rotation.x; // forward positive
  const stream = 0.42 * smooth(speed, 1, g.run * 1.6) * ground;
  if (fx.tails.length) {
    const flap = Math.sin(2 * TAU * pL + 0.6) * 0.07 * move, drift = Math.sin(time * 1.1 + seed) * 0.012 * still;
    const want = [
      // front left, front right: pushed forward by the thigh, peeled outward by the wind
      -Math.max(0, thighL) * 0.5 - lean * 0.6 + stream * 0.35 + A * 0.1, 0.05 + stream * 0.5 + A * 0.55,
      -Math.max(0, thighR) * 0.5 - lean * 0.6 + stream * 0.35 + A * 0.1, 0.05 + stream * 0.5 + A * 0.55,
      // back left, back right: streaming out behind, kicked up by the trailing leg
      Math.max(0, -thighL - 0.15) * 0.75 - lean * 0.7 + stream + flap + drift + A * 0.95, A * 0.25 + stream * 0.2,
      Math.max(0, -thighR - 0.15) * 0.75 - lean * 0.7 + stream - flap + drift + A * 0.95, A * 0.25 + stream * 0.2,
    ];
    fx.tails.forEach((tail, i) => {
      const side = i % 2 ? -1 : 1, lower = tail.children[tail.children.length - 1]!;
      const x = spring(st.tail, st.tailV, i * 2, want[i * 2]!, dt, 90, 11), z = spring(st.tail, st.tailV, i * 2 + 1, want[i * 2 + 1]!, dt, 70, 10);
      tail.rotation.x = Math.min(x, 0.8);
      tail.rotation.z = side * z;
      // The lower half drapes back down off a lifted thigh, curls further when streaming, and lags behind any swing.
      lower.rotation.x = clamp((x < 0 ? -0.75 * x : 0.45 * x) - st.tailV[i * 2]! * 0.03, -0.9, 0.5);
      lower.rotation.z = side * z * 0.4;
    });
  }
  const flopTo = -stream * 0.25 + beat * 0.05 * move * mix(1, 1.6, run) + A * 0.2 - land * 0.3;
  if (dt <= 0) { st.flop = flopTo; st.flopV = 0; } else { st.flopV += ((flopTo - st.flop) * 160 - st.flopV * 9) * dt; st.flop += st.flopV * dt; }
  fx.hair.rotation.x = st.flop;
  fx.hair.scale.y = 1 + st.flop * 0.25;

  if (!pose) return;
  if (pose.ride) { rideCharacter(rig, fx, pose.ride, time); return; }
  if (pose.climb) { climbCharacter(rig, fx, pose.climb, time); return; }
  if (pose.swing > 0) {
    // Wind up over the shoulder, then chop down through the target.
    const t = pose.swing, hit = smooth(t, 0.25, 0.75);
    rig.armR.rotation.set(-3.0 + 2.6 * hit, 0, -0.3 + 0.2 * hit);
    fx.elbowR.rotation.x = -1.3 + 1.1 * hit;
    rig.armL.rotation.x += 0.5 - 1.0 * hit;
    fx.torso.rotation.y = -0.5 + 1.0 * hit;
    fx.torso.rotation.x += -0.12 + 0.4 * hit;
    rig.head.rotation.y += 0.3 - 0.6 * hit;
  } else if (pose.aim > 0.001) {
    const k = pose.aim, kick = pose.recoil;
    // Turn side-on behind the gun, left shoulder leading, then put both hands on it.
    const turn = g.aim[3];
    fx.torso.rotation.x = mix(fx.torso.rotation.x, lean * 0.6 - kick * 0.05, k);
    fx.torso.rotation.y = mix(fx.torso.rotation.y, -turn, k);
    fx.hips.rotation.y -= turn * 0.3 * k;
    qT.copy(fx.torso.quaternion).invert();
    qW.setFromAxisAngle(XAXIS, -(Math.PI / 2 + pose.pitch + kick * 0.2)); // the grip's -y along the line of fire
    // The gun rides an arc about the chest, so the arms keep their length as the aim tilts.
    vG.set(g.aim[0], 0, g.aim[2] - kick * 0.06).applyAxisAngle(XAXIS, -pose.pitch - kick * 0.08);
    vG.y += g.ankle + legLen + g.aim[1];
    vW.copy(vG).sub(vO.copy(rig.grip!.position).applyQuaternion(qW)); // right wrist, body space
    vS.copy(vW).sub(fx.torso.position).applyQuaternion(qT);
    reachArm(rig.armR, fx.elbowR, g.upper, g.fore, vS, vO.set(-0.7, -1, -0.35), k);
    fx.wristR.quaternion.slerp(qA.copy(qF).invert().multiply(qT).multiply(qW), k);
    // The left hand cups the right from the side.
    vS.copy(vW).add(vO.set(g.hand * 0.66, -g.hand * 0.1, -g.hand * 0.12).applyQuaternion(qW)).sub(fx.torso.position).applyQuaternion(qT);
    reachArm(rig.armL, fx.elbowL, g.upper, g.fore, vS, vO.set(0.7, -1, -0.35), k);
    fx.wristL.quaternion.slerp(qA.copy(qF).invert().multiply(qT).multiply(qW), k);
    curl(fx.fingersL, mix(-fx.fingersL[0]!.rotation.z, 0.95, k), mix(-fx.fingersL[1]!.rotation.z, 1.0, k));
    rig.head.rotation.x = mix(rig.head.rotation.x, -pose.pitch * 0.6 - fx.torso.rotation.x * 0.7, k);
    rig.head.rotation.y = mix(rig.head.rotation.y, turn * 0.85, k);
    rig.head.rotation.z = mix(rig.head.rotation.z, -0.08, k);
    fx.brows.forEach((b) => { b.position.y -= fx.eyeR * 0.12 * k; });
    for (const p of fx.pupils) p.position.x *= 1 - k;
  }
}
