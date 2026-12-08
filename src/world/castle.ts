import { Rng } from '../core/rng';
import { box, onFloor, type Block } from './blocks';
import { lamp, pine, type Place } from './kit';
import { C } from './palette';
import { CRAG, CRAG_ROAD, FIELD, TARN, groundHeight } from './terrain';

/**
 * Thistlewick Academy, the school of wizardry on the crag north of town.
 *
 * Everything is laid out in the crag's own frame: x east and z south of the summit's centre, y above the summit plateau.
 * The road zigzags up the south face to a rock cut off by a ravine; a long bridge crosses to the gatehouse in the south
 * wall. Inside, west of the gate, the great hall stands on the ravine's edge with the kitchens, the entrance hall (under
 * the clock tower) and the library behind it; the cloister lies in the middle, the keep on the north wall, the dormitory
 * tower in the north-west corner and the astronomy tower in the north-east. East of the gate are the outer ward with the
 * broom shed and the greenhouses, the hedge maze and the graveyard. Out on the mountain: the flying field with its
 * course of lantern rings, the tarn and its boathouse, and the standing stones.
 */

export interface CastleData {
  name: string;
  /** Where a portal dialled to the academy drops you; yaw 0 looks along +z. */
  arrive: { x: number; y: number; z: number; yaw: number };
  /** A closed loop of [x, z] points at ground level the wizards stroll along; each is in plain sight of the next. */
  walk: [number, number][];
  /** Closed loops of [x, y, z] points the broom riders fly. */
  flight: [number, number, number][][];
  /** Where a broom waits to be taken. */
  brooms: { x: number; y: number; z: number; yaw: number }[];
  /** Hoops to fly through: centre, the way they face, radius. */
  rings: { x: number; y: number; z: number; yaw: number; r: number }[];
  places: Place[];
  /** Where wizards stand around. */
  hangouts: { x: number; z: number; alien: boolean }[];
}

const OX = CRAG.x, OZ = CRAG.z, TOP = CRAG.h;

/** The academy's own colours: warm grey stone under slate and violet roofs, dark oak, brass, and windows lit from inside. */
const K = {
  stone: 0xbdb6aa, stoneDark: 0xa39d95, stoneLight: 0xdad4c6, rock: 0x8f8b96, slate: 0x4d5870, violet: 0x5d4b7c, teal: 0x417f7c,
  timber: 0x5e4330, oak: 0xa9794d, plank: 0xc09a68, flag: 0xa7a199, cobble: 0x6f6a77, iron: 0x3b3a47, brass: 0xd9a441, soot: 0x2a2833,
  glow: 0xfbe9b4, ember: 0xf08b4c, linen: 0xe9e2d2, copper: 0xc7774a, night: 0x2f3560, board: 0x3f5b4f,
} as const;
/** Banner cloth, book spines, potion colours. */
const CLOTH = [C.violet, C.teal, C.tangerine, C.pink, C.lime] as const;
const BOOKS = [0x8a4a40, 0x4c6584, 0x5f8f62, 0xc09a45, 0x7a5ec6, 0x7b6a5b, 0x2fa69f] as const;
const BREW = [C.lime, C.violet, C.tangerine, C.pink, C.teal, C.portal] as const;

type X = Partial<Block>;
const G: X = { ghost: true }, LIT: X = { ghost: true, glow: true };
const IN: X = { inside: true }, ING: X = { inside: true, ghost: true }, INL: X = { inside: true, ghost: true, glow: true };
const DT: X = { detail: true }, DTG: X = { detail: true, ghost: true }, DTL: X = { detail: true, ghost: true, glow: true };
const CYL: X = { shape: 'cyl' };

/** The list being built. buildCastle() starts a fresh one; every helper below adds to it. */
let out: Block[] = [];

/** A block in the castle's frame, given by the centre of its base. */
function b(x: number, y0: number, z: number, w: number, h: number, d: number, color: number, extra: X = {}): void {
  out.push(onFloor(OX + x, TOP + y0, OZ + z, w, h, d, color, extra));
}

/** A block in the castle's frame from corner to corner. */
function span(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number, extra: X = {}): void {
  b((x0 + x1) / 2, y0, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, color, extra);
}

/** A block running along a wall line: `mid` and `len` along the axis, `at` and `thick` across it. */
function run(axis: 'x' | 'z', at: number, mid: number, y0: number, len: number, h: number, thick: number, color: number, extra: X = {}): void {
  if (axis === 'x') b(mid, y0, at, len, h, thick, color, extra); else b(at, y0, mid, thick, h, len, color, extra);
}

/** An opening in a wall: a stretch of the wall line and a height range above the wall's foot. */
interface Hole { from: number; to: number; y0: number; y1: number }
const door = (from: number, w = 1.8, h = 2.9, y0 = 0): Hole => ({ from, to: from + w, y0, y1: y0 + h });

/**
 * A wall along x (at z = `at`) or along z (at x = `at`) from a to e, with any number of openings, which may sit above one
 * another (a door on every floor of a stair shaft). Stretches with the same openings are built as one block.
 */
function wall(axis: 'x' | 'z', at: number, a: number, e: number, y0: number, h: number, thick: number, color: number, holes: Hole[] = [], extra: X = {}): void {
  const cuts = [...new Set([a, e, ...holes.flatMap((o) => [o.from, o.to])])].filter((c) => c >= a && c <= e).sort((p, q) => p - q);
  const strips: { from: number; to: number; key: string; parts: [number, number][] }[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const c0 = cuts[i]!, c1 = cuts[i + 1]!;
    if (c1 - c0 < 0.01) continue;
    const parts: [number, number][] = [];
    let cur = 0;
    for (const o of holes.filter((k) => k.from <= c0 + 1e-6 && k.to >= c1 - 1e-6).sort((p, q) => p.y0 - q.y0)) {
      if (o.y0 - cur > 0.01) parts.push([cur, Math.min(o.y0, h)]);
      cur = Math.max(cur, o.y1);
    }
    if (h - cur > 0.01) parts.push([cur, h]);
    const key = parts.map((p) => p.join(':')).join('|'), last = strips[strips.length - 1];
    if (last && last.key === key) last.to = c1; else strips.push({ from: c0, to: c1, key, parts });
  }
  for (const s of strips) for (const [lo, hi] of s.parts) run(axis, at, (s.from + s.to) / 2, y0 + lo, s.to - s.from, hi - lo, thick, color, extra);
}

/** The four ways a wall can face: [nx, nz]. */
const FACES: readonly (readonly [number, number])[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/**
 * A tall pointed window on a wall face: lit glass in a pale stone surround, drawn on the wall rather than cut through it.
 * (x, z) lies on the face and (nx, nz) points out of it.
 */
function lancet(x: number, y0: number, z: number, w: number, h: number, nx: number, nz: number, extra: X = {}): void {
  const a = nz ? 1 : 0, c = nx ? 1 : 0, peak = w * 0.8, shape = nz ? 'prismZ' : 'prismX';
  const on = (off: number, wy: number, ww: number, hh: number, t: number, color: number, e: X): void => b(x + nx * off, wy, z + nz * off, a * ww + c * t, hh, c * ww + a * t, color, { ...e, ...extra });
  on(0.03, y0 - 0.25, w + 0.6, h + 0.25, 0.06, K.stoneLight, G);
  on(0.03, y0 + h, w + 0.6, peak + 0.4, 0.06, K.stoneLight, { ghost: true, shape });
  on(0.06, y0, w, h, 0.08, K.glow, LIT);
  on(0.06, y0 + h, w, peak, 0.08, K.glow, { ...LIT, shape });
  on(0.1, y0, 0.14, h + peak * 0.55, 0.05, K.stoneLight, G);
  on(0.1, y0 + h * 0.55, w, 0.14, 0.05, K.stoneLight, G);
}

/** A small lit slit of a window on a wall face. */
function slit(x: number, y0: number, z: number, nx: number, nz: number, extra: X = {}, w = 0.6, h = 1.8): void {
  b(x + nx * 0.03, y0 - 0.15, z + nz * 0.03, nz ? w + 0.4 : 0.06, h + 0.3, nx ? w + 0.4 : 0.06, K.stoneLight, { ...G, ...extra });
  b(x + nx * 0.06, y0, z + nz * 0.06, nz ? w : 0.08, h, nx ? w : 0.08, K.glow, { ...LIT, ...extra });
}

/** Battlements: a breast-high parapet with merlons on it, along `axis` from a to e, standing on a wall top at height y. */
function crenels(axis: 'x' | 'z', at: number, a: number, e: number, y: number, color: number = K.stone): void {
  const len = e - a, n = Math.max(1, Math.round(len / 3)), pitch = len / n;
  run(axis, at, (a + e) / 2, y, len, 1, 0.5, color);
  for (let i = 0; i < n; i++) run(axis, at, a + pitch * (i + 0.5), y + 1, pitch * 0.55, 0.9, 0.5, K.stoneLight);
}

/** A round tower: a drum rooted `drop` metres into the rock, a corbelled crown, a witch's-hat roof and lit slits at the given heights. */
function roundTower(x: number, z: number, r: number, h: number, drop: number, roof: number, roofH: number, lights: number[] = []): void {
  b(x, -drop, z, r * 2, h + drop, r * 2, K.stoneDark, CYL);
  b(x, -drop, z, r * 2 + 1, drop + 1.4, r * 2 + 1, K.stone, CYL);
  b(x, h - 2.6, z, r * 2 + 1.1, 2.6, r * 2 + 1.1, K.stone, CYL);
  b(x, h - 2.9, z, r * 2 + 1.5, 0.3, r * 2 + 1.5, K.stoneLight, { shape: 'cyl', ghost: true });
  b(x, h, z, r * 2 + 2.4, roofH, r * 2 + 2.4, roof, { shape: 'cone' });
  b(x, h + roofH - 0.25, z, 0.5, 0.5, 0.5, K.brass, { shape: 'sphere', ghost: true });
  for (const y of lights) for (const [nx, nz] of FACES) b(x + nx * (r - 0.02), y, z + nz * (r - 0.02), nz ? 0.7 : 0.14, 1.9, nx ? 0.7 : 0.14, K.glow, LIT);
}

/** A straight flight of n steps from (x, z), climbing along (dx, dz) from y0: each `tread` deep and `rise` high, solid down to `base`. */
function flight(x: number, z: number, y0: number, dx: number, dz: number, n: number, wide: number, rise: number, tread: number, color: number, extra: X = {}, base = y0): void {
  for (let i = 0; i < n; i++) {
    const m = (i + 0.5) * tread, top = y0 + (i + 1) * rise;
    b(x + dx * m, base, z + dz * m, dx ? tread : wide, top - base, dz ? tread : wide, color, extra);
  }
}

/** Inside width of a stair shaft, and the width of its treads; the newel pier in the middle takes up the rest. */
const SHAFT = 4.6, TREAD = 1.7;
/** Height of one whole turn of a winding stair: twelve rises of 0.4 m. Tower floors are a whole number of turns apart. */
const TURN = 4.8;
/** Corner landings of a shaft (south-west, south-east, north-east, north-west) as offsets of their north-west corner, and the way the stair leaves each. */
const CORNERS: readonly (readonly [number, number])[] = [[0, SHAFT - TREAD], [SHAFT - TREAD, SHAFT - TREAD], [SHAFT - TREAD, 0], [0, 0]];
const LEAVES: readonly (readonly [number, number])[] = [[1, 0], [0, -1], [-1, 0], [0, 1]];

/**
 * A square winding stair in a shaft whose inside has its north-west corner at (x0, z0): two treads along each side and a
 * landing in each corner, round a solid newel. It sets off from the corner landing `start` (0 south-west, 1 south-east,
 * 2 north-east, 3 north-west) at height y0 and is back above the same corner after every turn.
 */
function winder(x0: number, z0: number, y0: number, turns: number, start: number): void {
  const p = SHAFT - 2 * TREAD;
  b(x0 + SHAFT / 2, y0, z0 + SHAFT / 2, p, turns * TURN + 1.1, p, K.stoneDark, IN);
  let y = y0;
  for (let k = 0; k < turns * 4; k++) {
    const c = (start + k) % 4, [cx, cz] = CORNERS[c]!, [dx, dz] = LEAVES[c]!;
    for (let t = 0; t < 2; t++) {
      const m = TREAD / 2 + (t + 0.5) * (p / 2);
      b(x0 + cx + TREAD / 2 + dx * m, y, z0 + cz + TREAD / 2 + dz * m, dx ? p / 2 : TREAD, 0.4, dz ? p / 2 : TREAD, K.stoneLight, IN);
      y += 0.4;
    }
    const [nx, nz] = CORNERS[(c + 1) % 4]!;
    b(x0 + nx + TREAD / 2, y, z0 + nz + TREAD / 2, TREAD, 0.4, TREAD, K.stone, IN);
    y += 0.4;
  }
}

// --- Furniture -----------------------------------------------------------------------------------------------------

/** A trestle table on a floor at y: a solid top on two solid trestles. */
function table(x: number, y: number, z: number, w: number, d: number, extra: X = IN, h = 0.8, color: number = K.oak): void {
  const long = w >= d;
  b(x, y + h - 0.12, z, w, 0.12, d, color, extra);
  for (const s of [-1, 1]) b(x + (long ? s * (w / 2 - 0.45) : 0), y, z + (long ? 0 : s * (d / 2 - 0.45)), long ? 0.25 : d * 0.7, h - 0.12, long ? d * 0.7 : 0.25, K.timber, extra);
}

/** A plain bench seat along x or z. */
function bench(x: number, y: number, z: number, len: number, axis: 'x' | 'z', extra: X = IN, color: number = K.plank): void {
  run(axis, axis === 'x' ? z : x, axis === 'x' ? x : z, y + 0.38, len, 0.12, 0.42, color, extra);
  for (const s of [-1, 1]) run(axis, axis === 'x' ? z : x, (axis === 'x' ? x : z) + s * (len / 2 - 0.3), y, 0.25, 0.38, 0.36, K.timber, extra);
}

/** A chair whose back is on the side (nx, nz). */
function chair(x: number, y: number, z: number, nx: number, nz: number, extra: X = IN, back = 1.1, color: number = K.timber): void {
  b(x, y, z, 0.6, 0.5, 0.6, color, extra);
  b(x + nx * 0.25, y + 0.5, z + nz * 0.25, nx ? 0.1 : 0.6, back, nz ? 0.1 : 0.6, color, extra);
}

/** A fat armchair whose back is on the side (nx, nz). */
function armchair(x: number, y: number, z: number, nx: number, nz: number, color: number, extra: X = IN): void {
  b(x, y, z, 1.1, 0.55, 1.1, color, { ...extra, shape: 'round' });
  b(x + nx * 0.42, y + 0.45, z + nz * 0.42, nx ? 0.3 : 1.1, 0.8, nz ? 0.3 : 1.1, color, { ...extra, shape: 'round' });
  for (const s of [-1, 1]) b(x + (nz ? s * 0.45 : 0), y + 0.45, z + (nx ? s * 0.45 : 0), nz ? 0.24 : 0.9, 0.3, nx ? 0.24 : 0.9, color, { ...extra, shape: 'round', ghost: true });
}

/**
 * A bookcase `len` long on a floor at y, running along `axis`; books show on the side `face` (1 or -1 across the axis,
 * 0 for both). Every shelf holds a row of single spines.
 */
function bookcase(r: Rng, x: number, y: number, z: number, len: number, axis: 'x' | 'z', h: number, depth: number, face: number, extra: X = IN): void {
  const at = axis === 'x' ? z : x, mid = axis === 'x' ? x : z;
  run(axis, at, mid, y, len, h, depth, K.timber, extra);
  const rows = Math.max(2, Math.round((h - 0.4) / 1.15)), pitch = (h - 0.5) / rows;
  for (const s of face ? [face] : [1, -1]) for (let i = 0; i < rows; i++) {
    // Fat old tomes, one spine each, so a shelf reads as books from a pace away and not as a painted plank; now and then a gap.
    const tall = pitch - 0.3, end = len / 2 - 0.2;
    for (let u = -end; u < end - 0.08;) {
      const wide = Math.min(r.range(0.13, 0.24), end - u);
      if (r.next() > 0.07) run(axis, at + s * (depth / 2 + 0.02), mid + u + wide / 2, y + 0.4 + i * pitch, wide - 0.015, tall * r.range(0.68, 1), 0.06, r.pick(BOOKS), { ...extra, ghost: true });
      u += wide;
    }
  }
}

/** A barrel standing on a floor at y. */
function barrel(x: number, y: number, z: number, extra: X = IN): void {
  b(x, y, z, 0.8, 1, 0.8, K.oak, { ...extra, shape: 'cyl' });
  for (const h of [0.2, 0.75]) b(x, y + h, z, 0.86, 0.07, 0.86, K.iron, { ...extra, shape: 'cyl', ghost: true });
}

/** A wall torch on a face at (x, z) pointing (nx, nz), flame at about y + 0.6. */
function torch(x: number, y: number, z: number, nx: number, nz: number, extra: X = {}): void {
  b(x + nx * 0.12, y, z + nz * 0.12, 0.14, 0.55, 0.14, K.iron, { ...G, ...extra });
  b(x + nx * 0.14, y + 0.5, z + nz * 0.14, 0.3, 0.42, 0.3, K.ember, { ...LIT, ...extra, shape: 'sphere' });
}

/**
 * A fireplace on a wall face at (x, z), the room on the side (nx, nz): a stone surround with a fire in it and a breast
 * running up to the ceiling at y + `up`.
 */
function hearth(x: number, y: number, z: number, nx: number, nz: number, w: number, up: number, extra: X = IN): void {
  const a = nz ? 1 : 0, c = nx ? 1 : 0;
  const on = (off: number, wy: number, ww: number, hh: number, t: number, color: number, e: X): void => b(x + nx * off, wy, z + nz * off, a * ww + c * t, hh, c * ww + a * t, color, { ...extra, ...e });
  on(0.45, y, w, 3.2, 0.9, K.stoneLight, {});
  on(0.9, y, w - 1.4, 2.3, 0.08, K.soot, G);
  on(0.94, y + 0.1, w - 2.2, 0.3, 0.2, K.timber, { ghost: true, shape: 'round' });
  on(0.96, y + 0.3, w - 2.4, 0.9, 0.1, K.ember, { ...LIT, shape: 'dome' });
  on(0.98, y + 0.3, (w - 2.4) * 0.5, 0.55, 0.1, C.yellow, { ...LIT, shape: 'dome' });
  on(0.55, y + 3.2, w + 0.5, 0.25, 1.3, K.stone, G);
  on(0.3, y + 3.45, w - 1.2, up - 3.45, 0.6, K.stone, G);
}

/** A cauldron on a ring of stones with a brew of the given colour simmering in it. */
function cauldron(x: number, y: number, z: number, s: number, brew: number, extra: X = IN): void {
  b(x, y, z, 1.7 * s, 0.22, 1.7 * s, K.stoneDark, { ...extra, shape: 'cyl' });
  b(x, y + 0.2, z, 0.9 * s, 0.2, 0.9 * s, K.ember, { ...extra, ...LIT, shape: 'cyl' });
  b(x, y + 0.3, z, 1.5 * s, 1.15 * s, 1.5 * s, K.iron, { ...extra, shape: 'sphere' });
  b(x, y + 0.3 + 0.95 * s, z, 1.3 * s, 0.14, 1.3 * s, K.iron, { ...extra, shape: 'cyl', ghost: true });
  b(x, y + 0.34 + 0.95 * s, z, 1.1 * s, 0.12, 1.1 * s, brew, { ...extra, ...LIT, shape: 'cyl' });
  for (const [dx, dy, dz, k] of [[0.2, 0.35, 0.1, 0.22], [-0.25, 0.6, -0.15, 0.16], [0.05, 0.9, 0.25, 0.12]] as const) b(x + dx * s, y + 1.3 * s + dy, z + dz * s, k, k, k, brew, { ...extra, ...LIT, shape: 'sphere' });
}

/** A pointed wizard's hat, brim and all, sitting at (x, y, z). */
function hat(x: number, y: number, z: number, color: number, extra: X = DTG, s = 1): void {
  b(x, y, z, 0.8 * s, 0.07, 0.8 * s, color, { ...extra, shape: 'cyl' });
  b(x, y + 0.06, z, 0.46 * s, 0.7 * s, 0.46 * s, color, { ...extra, shape: 'cone' });
}

/** A raven: a black blob with a head and a beak, perched at (x, y, z) and looking along (nx, nz). */
function raven(x: number, y: number, z: number, nx: number, nz: number, extra: X = DTG): void {
  b(x, y, z, 0.3, 0.3, 0.3, C.black, { ...extra, shape: 'sphere' });
  b(x + nx * 0.14, y + 0.2, z + nz * 0.14, 0.2, 0.2, 0.2, C.black, { ...extra, shape: 'sphere' });
  b(x + nx * 0.27, y + 0.26, z + nz * 0.27, 0.1, 0.06, 0.1, C.yellow, extra);
}

/** A lamp post in the wards: an iron post with a lit lantern on it. */
function lantern(x: number, z: number, y = 0, h = 3): void {
  b(x, y, z, 0.22, h, 0.22, K.iron, { detail: true, shape: 'cyl' });
  b(x, y + h, z, 0.5, 0.6, 0.5, K.glow, { ...DTL, shape: 'round' });
  b(x, y + h + 0.6, z, 0.6, 0.25, 0.6, K.iron, { ...DTG, shape: 'cone' });
}

/** A stone toad on a plinth, in a hat: the academy's idea of a guardian statue. */
function toad(x: number, y: number, z: number, hatColor: number): void {
  b(x, y, z, 1.5, 1.3, 1.5, K.stoneLight);
  b(x, y + 1.3, z, 1.3, 0.8, 1.2, K.stoneDark, { shape: 'sphere' });
  for (const s of [-1, 1]) b(x + s * 0.34, y + 1.95, z + 0.3, 0.3, 0.3, 0.3, K.stoneDark, { shape: 'sphere', ghost: true });
  hat(x, y + 2.1, z - 0.1, hatColor, G, 1.1);
}

// --- The mountain: road, trees and rocks, flying field, tarn, standing stones ------------------------------------------

/** A block in world coordinates, given by the centre of its base (for things that stand on the slopes). */
function w(x: number, y0: number, z: number, wd: number, h: number, d: number, color: number, extra: X = {}): void {
  out.push(onFloor(x, y0, z, wd, h, d, color, extra));
}

/** The lantern rings of the flying course, in the order they are flown: [x, y, z] of each centre. */
const COURSE: readonly (readonly [number, number, number])[] = [
  [-60, 31.5, -299], [-74, 35, -291], [-88, 31, -307], [-102, 36.5, -291], [-116, 33.5, -305], [-134, 32, -298],
  [-139, 26, -279], [-128, 22, -262], [-108, 19, -256], [-86, 22, -260], [-66, 28, -268], [-53, 33.5, -284],
];
const RING_R = 3.6;
/** Each ring faces along the course: from the ring before it towards the ring after. */
const RINGS = COURSE.map(([x, y, z], i) => {
  const p = COURSE[(i + COURSE.length - 1) % COURSE.length]!, q = COURSE[(i + 1) % COURSE.length]!;
  return { x, y, z, yaw: Math.atan2(q[0] - p[0], q[2] - p[2]), r: RING_R };
});

/** Distance from (x, z) to the centre line of the road. */
function offRoad(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i + 1 < CRAG_ROAD.length; i++) {
    const [ax, az] = CRAG_ROAD[i]!, [bx, bz] = CRAG_ROAD[i + 1]!;
    best = Math.min(best, Math.hypot(x - Math.max(Math.min(ax, bx), Math.min(Math.max(ax, bx), x)), z - Math.max(Math.min(az, bz), Math.min(Math.max(az, bz), z))));
  }
  return best;
}

/**
 * The road from the edge of town to the bridge. In town it is a flat strip of cobbles; on the crag the cobbles are
 * drawn as a skin over the benched ground (render/scene.ts), and what is built here is everything standing beside
 * them: a parapet along every drop, lamps on the uphill side and a pair of gate pillars at the foot.
 */
function road(): void {
  const [fx, fz] = CRAG_ROAD[0]!;
  out.push(box(fx, -0.205, (fz - 250.5) / 2, 9, 0.5, fz + 250.5, K.cobble, { ghost: true }));
  for (let i = 0; i + 1 < CRAG_ROAD.length; i++) {
    const [ax, az, ah] = CRAG_ROAD[i]!, [bx, bz, bh] = CRAG_ROAD[i + 1]!;
    const len = Math.abs(bx - ax) + Math.abs(bz - az), ex = (bx - ax) / len;
    if (ah === bh) continue;
    // Parapets, in two-metre lengths that step with the road: south of a rung (the drop), outside a joining leg.
    const side = ex ? { axis: 'x' as const, at: az + 5.1, a: ax + ex * 5.5, e: bx + ex * 5.6 } : { axis: 'z' as const, at: ax + Math.sign(ax) * 5.1, a: az + 5.6, e: bz - 5.6 };
    const lo = Math.min(side.a, side.e), hi = Math.max(side.a, side.e), m = Math.round((hi - lo) / 2), step = (hi - lo) / m;
    for (let k = 0; k < m; k++) {
      const u0 = lo + k * step, u1 = u0 + step;
      const g0 = side.axis === 'x' ? groundHeight(u0, side.at) : groundHeight(side.at, u0), g1 = side.axis === 'x' ? groundHeight(u1, side.at) : groundHeight(side.at, u1);
      const y0 = Math.min(g0, g1) - 0.9, h = Math.max(g0, g1) + 0.9 - y0;
      if (side.axis === 'x') w((u0 + u1) / 2, y0, side.at, step + 0.02, h, 0.5, K.stoneLight); else w(side.at, y0, (u0 + u1) / 2, 0.5, h, step + 0.02, K.stoneLight);
    }
    // Lamps on the uphill side of the rungs.
    if (ex) for (const f of len > 40 ? [0.3, 0.7] : [0.6]) out.push(...lamp(ax + (bx - ax) * f, az - 5.4));
  }
  // Where the road leaves town: two pillars with lanterns, each under a stone thistle.
  for (const s of [-1, 1]) {
    w(s * 6.4, 0, -252, 1.5, 3.4, 1.5, K.stone);
    w(s * 6.4, 3.4, -252, 1.9, 0.35, 1.9, K.stoneLight);
    w(s * 6.4, 3.75, -252, 0.9, 0.9, 0.9, C.hedge, { shape: 'sphere', ghost: true });
    w(s * 6.4, 4.5, -252, 0.7, 0.6, 0.7, C.violet, { shape: 'cone', ghost: true });
    w(s * 5.5, 2.1, -251.2, 0.45, 0.55, 0.45, K.glow, { ...LIT, shape: 'round' });
    for (let k = 0; k < 4; k++) w(s * 5.2, 0, -242 + k * 14, 0.5, 0.7, 0.5, K.stoneLight, { shape: 'round', detail: true });
  }
}

/** Pines on the gentler slopes, boulders on the steeper ones; none on the road, the field, the tarn or the summit. */
function wilds(): void {
  const r = new Rng(7071);
  let trees = 0, rocks = 0;
  for (let i = 0; i < 900 && (trees < 110 || rocks < 70); i++) {
    const x = r.range(-172, 172), z = r.range(OZ - 172, OZ + 174), s = r.range(1, 2), g = groundHeight(x, z);
    const steep = Math.hypot(groundHeight(x + 1, z) - groundHeight(x - 1, z), groundHeight(x, z + 1) - groundHeight(x, z - 1)) / 2;
    if (g < 0.4 || g > 60 || offRoad(x, z) < 9.5) continue;
    if (x > FIELD.x0 - 5 && x < FIELD.x1 + 5 && z > FIELD.z0 - 5 && z < FIELD.z1 + 5) continue;
    if (x > TARN.shelf.x0 - 4 && x < TARN.shelf.x1 + 4 && z > TARN.shelf.z0 - 4 && z < TARN.shelf.z1 + 4) continue;
    if (Math.hypot(x - TARN.x, z - TARN.z) < TARN.r + 9 || (Math.abs(x) < 16 && z > OZ + 18 && z < OZ + 60)) continue;
    if (COURSE.some(([cx, cy, cz]) => Math.hypot(x - cx, z - cz) < 11 && cy - g < 18)) continue;
    if (steep < 0.5 && trees < 110) { out.push(...pine(x, z, s)); trees++; }
    else if (steep >= 0.5 && steep < 1.6 && rocks < 70) {
      w(x, g - s * 0.45, z, s * 1.9, s * 1.5, s * 1.6, K.rock, { shape: 'sphere' });
      if (r.next() < 0.5) w(x + s * 0.9, g - s * 0.3, z + s * 0.5, s, s * 0.9, s * 1.1, K.stoneDark, { shape: 'sphere' });
      rocks++;
    }
  }
}

/** Four lanterns hanging in the air about a ring of the course (the hoop itself is drawn by whoever runs the race). */
function ring(k: { x: number; y: number; z: number; yaw: number; r: number }, i: number): void {
  const px = Math.cos(k.yaw), pz = -Math.sin(k.yaw);
  for (let j = 0; j < 4; j++) {
    const a = (j + 0.5) * Math.PI / 2, c = Math.cos(a) * (k.r + 1), s = Math.sin(a) * (k.r + 1);
    out.push(box(k.x + px * c, k.y + s, k.z + pz * c, 0.6, 0.7, 0.6, i % 2 ? C.teal : K.glow, { shape: 'round', ghost: true, glow: true }));
  }
}

/** The flying field on its terrace: a striped pitch, a stand, a broom rack, flags, and the course of rings out over the slope. */
function flyingField(): void {
  const { x0, x1, z0, z1, y } = FIELD, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, n = 12, sw = (x1 - x0 - 8) / n;
  for (let i = 0; i < n; i++) out.push(box(x0 + 4 + sw * (i + 0.5), y + 0.03, cz + 1.5, sw, 0.04, z1 - z0 - 11, i % 2 ? C.grass : C.grassDark, { ghost: true }));
  for (const s of [-1, 1]) {
    out.push(box(cx, y + 0.06, cz + 1.5 + s * (z1 - z0 - 11) / 2, x1 - x0 - 8, 0.03, 0.3, C.trim, { ghost: true }));
    out.push(box(cx + s * (x1 - x0 - 8) / 2, y + 0.06, cz + 1.5, 0.3, 0.03, z1 - z0 - 11, C.trim, { ghost: true }));
  }
  out.push(box(x1 - 12, y + 0.062, cz + 1.5, 8, 0.03, 8, C.trim, { shape: 'cyl', ghost: true }), box(x1 - 12, y + 0.066, cz + 1.5, 7.3, 0.03, 7.3, C.grassDark, { shape: 'cyl', ghost: true }));
  // The stand along the north side: three stone tiers under a striped awning.
  for (let t = 0; t < 3; t++) w(cx, y, z0 + 5 - t * 1.2, 30, 0.45 * (t + 1), 1.2, K.stone);
  for (let i = 0; i < 6; i++) {
    out.push(box(cx - 12.5 + i * 5, y + 4.6, z0 + 3.8, 5, 0.25, 4.6, i % 2 ? C.violet : K.linen, { shape: 'round', ghost: true }));
    if (i % 5 === 0) for (const dz of [1.8, 5.6]) w(cx - 14.6 + i * 5.84, y, z0 + dz, 0.25, 4.6, 0.25, K.timber, CYL);
  }
  // A rack of school brooms, a kit chest and the lap board at the west end.
  const rx = x1 - 6, rz = z0 + 6;
  for (const s of [-1, 1]) w(rx + s * 1.6, y, rz, 0.18, 1.5, 0.18, K.timber);
  w(rx, y + 1.3, rz, 3.4, 0.12, 0.14, K.timber, DT);
  for (let i = 0; i < 4; i++) {
    w(rx - 1.2 + i * 0.8, y + 0.35, rz + 0.2, 0.07, 1.7, 0.07, K.oak, DTG);
    w(rx - 1.2 + i * 0.8, y, rz + 0.2, 0.26, 0.5, 0.26, K.plank, { ...DTG, shape: 'cone' });
  }
  w(rx + 3.4, y, rz, 1.3, 0.7, 0.8, K.timber, DT);
  w(rx + 3.4, y + 0.7, rz, 1.34, 0.12, 0.84, K.brass, DTG);
  for (const s of [-1, 1]) w(x0 + 5, y, cz + 1.5 + s * 3, 0.25, 3.4, 0.25, K.timber, CYL);
  w(x0 + 5, y + 1.3, cz + 1.5, 0.3, 2.1, 6.6, K.soot);
  for (let i = 0; i < 12; i++) w(x0 + 5.18, y + 1.6 + Math.floor(i / 4) * 0.6, cz - 0.9 + (i % 4) * 1.6, 0.06, 0.3, 0.3, i < 5 ? K.glow : K.stoneDark, i < 5 ? DTL : DTG);
  // Corner flags.
  [[x0 + 3, z0 + 9], [x1 - 3, z0 + 9], [x0 + 3, z1 - 3], [x1 - 3, z1 - 3]].forEach(([fx, fz], i) => {
    w(fx!, y, fz!, 0.2, 4.4, 0.2, K.timber, CYL);
    w(fx! + 0.85, y + 3.3, fz!, 1.5, 1, 0.06, CLOTH[i]!, G);
  });
  // The start line, under the first ring, between two low marker posts.
  out.push(box(x1 - 12, y + 0.07, cz + 1.5, 0.5, 0.03, 9, C.tangerine, { ghost: true }));
  for (const s of [-1, 1]) w(x1 - 12, y, cz + 1.5 + s * 5, 0.3, 1.4, 0.3, C.tangerine, { shape: 'round', detail: true });
  // A sandy path from the hairpin beside the field.
  out.push(box((x1 - 41) / 2, y - 0.19, -298.5, -41 - x1 + 4, 0.5, 2.2, C.sand, { ghost: true }));
  RINGS.forEach(ring);
}

/** The tarn on its shelf: still water, reeds, a jetty with a rowing boat, the boathouse, and whatever lives in there. */
function tarn(): void {
  const { x, z, r, y } = TARN, sy = TARN.shelf.y;
  out.push(box(x, y - 0.05, z, r * 1.86, 0.1, r * 1.86, C.water, { shape: 'cyl', ghost: true }));
  for (let i = 0; i < 16; i++) {
    const a = i * 0.47 + 1.9, rr = r - 2.2 + (i % 3) * 0.7, px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr;
    if (Math.abs(pz - z) < 2 && px < x) continue;
    w(px, groundHeight(px, pz), pz, 0.3, 1.5 + (i % 2) * 0.6, 0.3, C.hedge, { ...DTG, shape: 'cone' });
  }
  // The jetty runs out from the west shore.
  for (let i = 0; i < 6; i++) {
    w(x - r - 1.5 + i * 2, sy - 0.25, z, 2, 0.3, 2.2, K.plank);
    if (i % 2) for (const s of [-1, 1]) w(x - r - 1.5 + i * 2, sy - 2.2, z + s * 1, 0.25, 2.9, 0.25, K.timber, CYL);
  }
  w(x - r + 8, y - 0.2, z + 2.6, 3.6, 0.7, 1.5, C.roofRed, { shape: 'round' });
  w(x - r + 8, y + 0.42, z + 2.6, 1.6, 0.1, 1, K.plank, G);
  // The boathouse: a timber shed open to the water, with a second boat on a rack and oars on the wall.
  const bx = x - r - 7, bz = z - 6.5;
  wallW('x', bz - 3, bx - 3.5, bx + 3.5, sy, 3, 0.3, K.oak);
  wallW('x', bz + 3, bx - 3.5, bx + 3.5, sy, 3, 0.3, K.oak, [door(bx - 0.9 - (bx - 3.5) + bx - 3.5, 1.8, 2.5)]);
  wallW('z', bx - 3.5, bz - 3, bz + 3, sy, 3, 0.3, K.oak);
  w(bx, sy + 3, bz, 8, 0.25, 7, K.timber);
  w(bx, sy + 3.25, bz, 8.4, 2.2, 7.4, K.teal, { shape: 'prismX' });
  w(bx - 2.2, sy, bz - 1.6, 1.3, 0.7, 2.4, K.timber, IN);
  w(bx - 2.2, sy + 0.7, bz - 1.6, 1.4, 0.6, 3.2, C.wallBlue, { ...IN, shape: 'round' });
  for (let i = 0; i < 3; i++) w(bx - 0.6 + i * 0.5, sy + 0.4, bz - 2.8, 0.1, 2.2, 0.08, K.plank, ING);
  w(bx + 4.4, sy, bz + 3.6, 0.2, 2.6, 0.2, K.iron, { detail: true, shape: 'cyl' });
  w(bx + 4.4, sy + 2.6, bz + 3.6, 0.5, 0.55, 0.5, K.glow, { ...DTL, shape: 'round' });
  // Two eyes on stalks, watching the jetty.
  for (const s of [-1, 1]) {
    w(x + 4 + s * 0.5, y - 0.3, z - 3.5, 0.22, 1.5, 0.22, C.teal, { ...DTG, shape: 'cyl' });
    w(x + 4 + s * 0.5, y + 1.1, z - 3.5, 0.5, 0.5, 0.5, C.yellow, { ...DTL, shape: 'sphere' });
    w(x + 4 + s * 0.5 - 0.2, y + 1.25, z - 3.4, 0.16, 0.2, 0.16, C.black, { ...DTG, shape: 'sphere' });
  }
  // A sandy path from the hairpin beside the shelf.
  out.push(box((TARN.shelf.x0 + 41 - 6) / 2, sy - 0.19, -321.5, TARN.shelf.x0 - 41 + 10, 0.5, 2.2, C.sand, { ghost: true }));
}

/** wall() for things on the mountain: the same wall, placed in world coordinates on a floor at world height y0. */
function wallW(axis: 'x' | 'z', at: number, a: number, e: number, y0: number, h: number, thick: number, color: number, holes: Hole[] = []): void {
  wall(axis, at - (axis === 'x' ? OZ : OX), a - (axis === 'x' ? OX : OZ), e - (axis === 'x' ? OX : OZ), y0 - TOP, h, thick, color, holes.map((o) => ({ ...o, from: o.from - (axis === 'x' ? OX : OZ), to: o.to - (axis === 'x' ? OX : OZ) })));
}

/** The rock the bridge starts from: toads on plinths, lamps, and the old stone circle along the rim to the east. */
function gateRock(): void {
  for (const s of [-1, 1]) {
    toad(s * 6.3, 0, 58.5, s < 0 ? C.violet : C.teal);
    lantern(s * 6.6, 66);
    lantern(s * 6.6, 76);
  }
  // A worn path east along the rim to the standing stones: seven of them round a slab, one long since fallen.
  b(21, 0.03, 60, 22, 0.04, 1.6, C.sand, G);
  const cx = 37.5, cz = 60;
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + 0.3, x = cx + Math.cos(a) * 4.6, z = cz + Math.sin(a) * 4.2, g = groundHeight(OX + x, OZ + z) - TOP;
    if (i === 4) b(x, g - 0.2, z, 3.2, 0.9, 1.1, K.rock, { shape: 'round' });
    else b(x, g - 0.5, z, 1.1 + (i % 3) * 0.25, 3.2 + (i % 4) * 0.5, 0.8 + (i % 2) * 0.3, i % 2 ? K.rock : K.stoneDark, { shape: 'round' });
  }
  b(cx, 0, cz, 2.4, 0.5, 1.5, K.stoneDark, { shape: 'round' });
  b(cx, 0.5, cz, 1, 0.03, 1, C.lime, { ...DTL, shape: 'cyl' });
  b(cx, 0.52, cz, 0.6, 0.03, 0.6, K.stoneDark, { ...DTG, shape: 'cyl' });
}

// --- Defences: bridge, gatehouse, curtain walls and towers ---------------------------------------------------------------

/** Height of the ground at a spot in the castle's frame, above the plateau (negative on the slopes and in the ravine). */
function under(x: number, z: number): number {
  return groundHeight(OX + x, OZ + z) - TOP;
}

/** The bridge over the ravine: a level deck on three tall piers with corbelled haunches, parapets and lamps. */
function bridge(): void {
  span(-4, 4, -1.15, 0.05, 21.8, 56, K.stone);
  b(0, 0.05, 39, 5.6, 0.03, 34, K.cobble, G);
  for (const s of [-1, 1]) {
    span(s * 3.7 - 0.3, s * 3.7 + 0.3, 0.05, 1.15, 22, 56, K.stoneLight);
    b(s * 4.05, -0.5, 39, 0.12, 0.3, 34, K.stoneLight, G);
  }
  for (const z of [31, 39.5, 48]) {
    const foot = under(0, z) - 2;
    span(-3.5, 3.5, foot, -1.15, z - 1.6, z + 1.6, K.stoneDark);
    span(-4, 4, -2.35, -1.15, z - 3.6, z + 3.6, K.stone);
    span(-4, 4, -3.55, -2.35, z - 2.6, z + 2.6, K.stone);
    span(-4.3, 4.3, foot, foot + 3, z - 2.1, z + 2.1, K.stone);
  }
  span(-4, 4, -9, -1.15, 21.8, 24.6, K.stoneDark);
  span(-4, 4, -9, -1.15, 53.4, 56, K.stoneDark);
  for (const z of [26.5, 35.25, 43.75, 52.2]) for (const s of [-1, 1]) {
    b(s * 3.7, 1.15, z, 0.2, 1.5, 0.2, K.iron, DTG);
    b(s * 3.7, 2.65, z, 0.5, 0.55, 0.5, K.glow, { ...DTL, shape: 'round' });
  }
}

/** The gatehouse: a vaulted passage under a gate chamber, between two round towers, with the portcullis hauled up. */
function gatehouse(): void {
  span(-10, -2.6, -3, 9, 8, 22, K.stone);
  span(2.6, 10, -3, 9, 8, 22, K.stone);
  span(-2.6, 2.6, 6, 9, 8, 22, K.stone);
  for (const [z, n] of [[22, 1], [8, -1]] as const) {
    for (const s of [-1, 1]) b(s * 2.95, 0, z + n * 0.04, 0.7, 6.2, 0.08, K.stoneLight, G);
    b(0, 6, z + n * 0.04, 6.6, 1.5, 0.08, K.stoneLight, { ghost: true, shape: 'prismZ' });
    for (const s of [-1, 1]) torch(s * 3.9, 3, z, 0, n);
  }
  // The chamber over the passage, and the walk round it at wall-walk height.
  span(-5.5, 5.5, 9, 15.5, 11, 19, K.stone);
  b(0, 15.5, 15, 12.4, 4, 9.4, K.slate, { shape: 'prismX' });
  for (const s of [-1, 1]) {
    b(s * 5.56, 15.5, 15, 0.1, 3.4, 7.8, K.stone, { ghost: true, shape: 'prismX' });
    lancet(s * 2.6, 10.6, 19, 1.2, 2.4, 0, 1);
    lancet(s * 2.6, 10.6, 11, 1.2, 2.4, 0, -1);
  }
  crenels('x', 21.75, -3.4, 3.4, 9);
  run('x', 8.15, 0, 9, 20, 0.9, 0.3, K.stoneLight);
  roundTower(-8, 21.5, 4.7, 21, 12, K.violet, 9, [4.5, 10.5, 16]);
  roundTower(8, 21.5, 4.7, 21, 12, K.violet, 9, [4.5, 10.5, 16]);
  // Portcullis, drawn up into the arch: its spikes hang well above head height.
  for (let i = 0; i < 9; i++) {
    b(-2.4 + i * 0.6, 4.5, 21.2, 0.12, 1.5, 0.12, K.iron, G);
    b(-2.4 + i * 0.6, 4.15, 21.2, 0.16, 0.35, 0.16, K.iron, { ghost: true, shape: 'cone' });
  }
  for (const y of [4.9, 5.6]) b(0, y, 21.2, 5.2, 0.12, 0.14, K.iron, G);
  // The oak doors stand open against the passage walls.
  for (const s of [-1, 1]) {
    b(s * 2.46, 0, 12, 0.24, 5, 4.6, K.timber);
    for (const y of [1, 2.6, 4.2]) b(s * 2.32, y, 12, 0.06, 0.22, 4.6, K.iron, G);
  }
  // The academy's banner over the inner arch: a thistle on violet.
  b(0, 9.9, 10.9, 2.6, 4.6, 0.08, C.violet, G);
  emblem(0, 0, 12.2, 10.84, -1, C.violet, G);
}

/**
 * One of five invented devices, drawn small on a banner whose face looks along z (`face` 1 or -1): 0 a thistle, 1 a
 * crescent moon, 2 a key, 3 a moth, 4 a cauldron. `cloth` is the banner's own colour, for the cut-out parts.
 */
function emblem(kind: number, x: number, y: number, z: number, face: number, cloth: number, extra: X): void {
  const e = (dx: number, dy: number, ww: number, hh: number, color: number, shape: Block['shape'] = 'sphere', lift = 0): void => b(x + dx, y + dy, z + face * lift, ww, hh, 0.06, color, { ...extra, ghost: true, shape });
  if (kind === 0) { e(0, -1, 0.14, 1, C.lime, 'box'); e(0, -0.1, 0.8, 0.75, C.leafAlt); e(0, 0.5, 0.7, 0.55, C.pink, 'dome'); e(-0.35, -0.7, 0.5, 0.22, C.lime); e(0.35, -0.5, 0.5, 0.22, C.lime); }
  else if (kind === 1) { e(0, -0.5, 1.1, 1.1, K.linen); e(0.28, -0.4, 0.95, 0.95, cloth, 'sphere', 0.02); e(0.45, 0.35, 0.22, 0.22, K.linen); }
  else if (kind === 2) { e(0, 0.1, 0.7, 0.7, K.brass); e(0, 0.27, 0.36, 0.36, cloth, 'sphere', 0.02); e(0, -1.1, 0.16, 1.25, K.brass, 'box'); e(0.2, -1, 0.3, 0.14, K.brass, 'box'); e(0.2, -0.7, 0.24, 0.14, K.brass, 'box'); }
  else if (kind === 3) { e(-0.4, -0.2, 0.75, 0.9, K.linen); e(0.4, -0.2, 0.75, 0.9, K.linen); e(0, -0.4, 0.2, 1.1, K.soot); e(-0.4, 0.05, 0.25, 0.25, C.tangerine, 'sphere', 0.02); e(0.4, 0.05, 0.25, 0.25, C.tangerine, 'sphere', 0.02); }
  else { e(0, -0.8, 1, 0.85, K.soot); e(0, -0.1, 1.1, 0.14, K.soot, 'box'); e(-0.15, 0.2, 0.26, 0.26, C.lime); e(0.2, 0.55, 0.18, 0.18, C.lime); e(0.3, -1, 0.14, 0.3, K.soot, 'box'); e(-0.3, -1, 0.14, 0.3, K.soot, 'box'); }
}

const WALL_H = 9;
/**
 * A stretch of curtain wall, three metres thick, with battlements on the side `outer` (1 or -1 across the wall line) and a
 * rail on the other, broken at `gaps` where stairs and corner platforms meet the wall-walk.
 */
function curtain(axis: 'x' | 'z', at: number, a: number, e: number, outer: number, gaps: [number, number][] = []): void {
  run(axis, at, (a + e) / 2, -5, e - a, WALL_H + 5, 3, K.stone);
  crenels(axis, at + outer * 1.25, a, e, WALL_H);
  run(axis, at + outer * 1.53, (a + e) / 2, WALL_H - 0.5, e - a, 0.4, 0.1, K.stoneLight, G);
  let from = a;
  for (const [g0, g1] of [...gaps.sort((p, q) => p[0] - q[0]), [e, e] as [number, number]]) {
    if (g0 - from > 0.2) run(axis, at - outer * 1.36, (from + g0) / 2, WALL_H, g0 - from, 0.9, 0.28, K.stoneLight);
    from = g1;
  }
  for (let u = a + 5; u < e - 3; u += 8.5) run(axis, at + outer * 1.52, u, 4.4, 0.35, 1.7, 0.06, K.soot, DTG);
}

/** Stone stairs up the inside of a wall to its walk: 23 steps from (x, z) along dx, and a landing at the top. */
function wallStair(x: number, z: number, dx: number): void {
  flight(x, z, 0, dx, 0, 23, 1.8, WALL_H / 23, 0.6, K.stone);
  b(x + dx * (23 * 0.6 + 0.7), 0, z, 1.4, WALL_H, 1.8, K.stone);
}

/** The curtain walls, their towers, the stairs to the wall-walks and the raven loft. */
function walls(): void {
  curtain('x', 18.5, 10, 53.5, 1, [[39.8, 42.2], [50, 53.5]]);
  curtain('z', 57.5, -67, 14.5, 1, [[11.5, 14.5]]);
  curtain('x', -76.5, 12, 48, -1, [[24.8, 26.8], [42.8, 48]]);
  curtain('x', -76.5, -46, -12, -1, [[-30.8, -28.8]]);
  curtain('z', -57.5, -66, 18.5, -1);
  // South-east corner: a platform inside the tower joins the two wall-walks.
  span(50, 56, 0, WALL_H, 11.5, 17, K.stone);
  run('x', 11.65, 53, WALL_H, 6, 0.9, 0.28, K.stoneLight);
  run('z', 50.15, 14.25, WALL_H, 5.5, 0.9, 0.28, K.stoneLight);
  wallStair(26, 16.1, 1);
  wallStair(40, -74.1, -1);
  wallStair(-44.6, -74.1, 1);
  roundTower(59, 20, 6, 22, 16, K.teal, 9, [5, 11, 17]);
  roundTower(-60, 21, 5, 26, 18, K.violet, 10, [6, 13, 20]);
  roundTower(62.6, -26, 3.6, 15, 9, K.slate, 6.5, [6, 11]);
  // The raven loft, a turret on the west wall: rows of dark holes, perches, and its tenants.
  roundTower(-62.6, -36, 3.6, 17, 10, K.slate, 7, []);
  for (let i = 0; i < 3; i++) for (const [nx, nz] of FACES) {
    if (nx > 0) continue;
    b(-62.6 + nx * 3.62, 9 + i * 2.2, -36 + nz * 3.62, nz ? 0.8 : 0.1, 0.9, nx ? 0.8 : 0.1, K.soot, { ...G, shape: nz ? 'prismZ' : 'prismX' });
    b(-62.6 + nx * 4, 8.85 + i * 2.2, -36 + nz * 4, nz ? 1.1 : 0.9, 0.08, nx ? 1.1 : 0.9, K.timber, G);
    if ((i + nz) % 2 === 0) raven(-62.6 + nx * 4.15, 8.93 + i * 2.2, -36 + nz * 4.15, nx, nz, G);
  }
  for (const [x, z, nx, nz] of [[-57.5 - 1.25, -20, -1, 0], [-57.5 - 1.25, -47.5, -1, 0], [30, 19.75, 0, 1], [-20, -77.75, 0, -1], [57.5 + 1.25, -44, 1, 0]] as const) raven(x, WALL_H + 1.9, z, nx, nz);
}

// --- Rooms -------------------------------------------------------------------------------------------------------------

/** A paved floor laid on the rock (or on a slab at y): drawn, not collided with. */
function paving(x0: number, x1: number, z0: number, z1: number, color: number, y = 0, extra: X = G): void {
  span(x0, x1, y + 0.01, y + 0.05, z0, z1, color, extra);
}

/** A balustrade a metre high along the open edge of a gallery. */
function rail(axis: 'x' | 'z', at: number, a: number, e: number, y: number): void {
  run(axis, at, (a + e) / 2, y, e - a, 1, 0.15, K.timber, IN);
}

/** A framed portrait on a wall face: somebody in a hat, mostly. */
function portrait(x: number, y: number, z: number, nx: number, nz: number, i: number): void {
  const on = (off: number, dy: number, ww: number, hh: number, color: number, shape: Block['shape'] = 'box'): void => b(x + nx * off, y + dy, z + nz * off, nz ? ww : 0.05, hh, nx ? ww : 0.05, color, { ...ING, shape });
  on(0.03, 0, 1.3, 1.7, K.brass);
  on(0.05, 0.12, 1.06, 1.46, [K.night, K.board, K.violet, K.timber][i % 4]!);
  on(0.07, 0.25, 0.7, 0.6, CLOTH[i % 5]!, 'dome');
  on(0.08, 0.75, 0.36, 0.36, i % 3 ? C.skin1 : C.skin2, 'sphere');
  on(0.09, 1.02, 0.44, 0.42, CLOTH[(i + 2) % 5]!, 'prismZ');
}

/** The great hall, along the ravine west of the gate: long tables under a hundred floating candles. */
function greatHall(): void {
  const r = new Rng(4104);
  wall('x', 1.5, -56, -10, 0, 15, 1, K.stone, [door(-47), door(-30, 1.8, 2.9, 6), door(-22.5, 3, 3.8)]);
  run('x', 19.25, -33, -6, 46, 21, 1.5, K.stone);
  for (const x of [-55.5, -10.5]) run('z', x, 10.25, 0, 16.5, 15, 1, K.stone);
  b(-33, 15, 10.5, 47.4, 8.5, 20.6, K.slate, { shape: 'prismX' });
  b(-33, 23.4, 10.5, 47.8, 0.3, 0.5, K.stoneLight, G);
  paving(-55, -11, 2, 18.5, K.flag);
  b(-30, 0.05, 10.25, 38, 0.02, 1.6, C.violet, ING);
  for (let i = 0; i < 7; i++) {
    lancet(-51 + i * 6, 4.5, 20, 1.9, 6, 0, 1);
    lancet(-51 + i * 6, 4.5, 18.5, 1.9, 6, 0, -1, IN);
  }
  for (let j = 0; j < 8; j++) {
    b(-54 + j * 6, -6, 20.7, 1.3, 18, 1.4, K.stone);
    b(-54 + j * 6, 12, 20.6, 1.3, 1.5, 1.2, K.stoneLight, { ghost: true, shape: 'prismX' });
  }
  // Rose window in the west gable, seen from inside and out.
  for (const [x, e] of [[-55, ING], [-56.02, G]] as const) {
    b(x, 9.4, 10.25, 0.08, 4.8, 4.8, K.stoneLight, { ...e, shape: 'sphere' });
    b(x + (x > -56 ? 0.03 : -0.03), 9.7, 10.25, 0.08, 4.2, 4.2, K.glow, { ...e, glow: true, shape: 'sphere' });
    b(x + (x > -56 ? 0.06 : -0.06), 11.1, 10.25, 0.08, 1.4, 1.4, C.violet, { ...e, glow: true, shape: 'sphere' });
  }
  // On the east wall, facing the high table: the academy's great tapestry, a thistle under a crescent moon.
  for (const [off, y, hh, dd, color, shape] of [[0.03, 3.2, 8.4, 7.4, K.brass, 'box'], [0.06, 3.5, 7.8, 6.8, C.violet, 'box'], [0.09, 4.2, 3.2, 0.3, C.lime, 'box'], [0.1, 6.6, 2.4, 2.6, C.leafAlt, 'sphere'], [0.12, 8.4, 1.6, 2.2, C.pink, 'dome'], [0.1, 5, 0.6, 1.6, C.lime, 'sphere'], [0.1, 9.6, 1.3, 1.3, K.linen, 'sphere']] as const) {
    b(-11 - off, y, shape === 'sphere' && hh < 1 ? 9.4 : hh === 1.3 ? 12.4 : 10.25, 0.06, hh, dd, color, { ...ING, shape });
  }
  b(-11.13, 9.75, 12.75, 0.06, 1.1, 1.1, C.violet, { ...ING, shape: 'sphere' });
  for (const z of [5, 15.5]) torch(-11, 3, z, -1, 0, IN);
  // The dais, the high table and the staff's chairs; the head's is the tall one.
  span(-55, -49.5, 0, 0.4, 2, 18.5, K.stoneLight, IN);
  table(-52.1, 0.4, 10.25, 1.3, 9.6);
  for (let i = 0; i < 5; i++) chair(-53.7, 0.4, 10.25 + (i - 2) * 1.9, -1, 0, IN, i === 2 ? 2.1 : 1.2, i === 2 ? C.violet : K.timber);
  for (let i = 0; i < 5; i++) b(-52.1, 1.2, 10.25 + (i - 2) * 1.9, 0.36, 0.04, 0.36, K.brass, { ...ING, shape: 'cyl' });
  b(-49, 0, 10.25, 0.7, 1.3, 0.7, K.brass, { ...IN, shape: 'cone' });
  b(-49, 1.3, 10.25, 0.9, 0.1, 0.7, K.timber, ING);
  // Three rows of three long tables with their benches, laid for supper.
  for (const z of [5.6, 10.25, 14.9]) for (const x of [-42.3, -30.5, -18.7]) {
    if (z === 10.25) continue;
    table(x, 0, z, 10.4, 1.3);
    for (const s of [-1, 1]) bench(x, 0, z + s, 10, 'x');
    for (let k = 0; k < 5; k++) b(x - 4 + k * 2, 0.8, z + (k % 2 ? 0.3 : -0.3), 0.36, 0.04, 0.36, K.linen, { ...ING, shape: 'cyl' });
    for (const s of [-1, 1]) {
      b(x + s * 2.9, 0.8, z, 0.1, 0.45, 0.1, K.brass, ING);
      b(x + s * 2.9, 1.25, z, 0.14, 0.2, 0.14, K.ember, { ...INL, shape: 'sphere' });
    }
    b(x, 0.8, z, 0.6, 0.45, 0.6, r.pick([C.tangerine, C.lime, C.pink]), { ...ING, shape: 'sphere' });
  }
  hearth(-41, 0, 2, 0, 1, 4.6, 15);
  hearth(-16, 0, 2, 0, 1, 4.6, 15);
  for (const x of [-41, -16]) {
    b(x, 15, 1.5, 1.8, 10, 1.8, K.stoneDark);
    b(x, 25, 1.5, 2.2, 0.4, 2.2, K.stoneLight, G);
  }
  // Ten banners hang over the aisles, each with one of the academy's five devices.
  for (let i = 0; i < 10; i++) {
    const x = -46 + (i % 5) * 8, z = i < 5 ? 7.9 : 12.6, cloth = CLOTH[i % 5]!;
    b(x, 8.4, z, 2.2, 4.6, 0.08, cloth, ING);
    b(x, 7.9, z, 2.2, 0.5, 0.08, cloth, { ...ING, shape: 'prismZ' });
    b(x, 13, z, 2.6, 0.12, 0.12, K.timber, ING);
    for (const f of [-1, 1]) emblem(i % 5, x, 10.9, z + f * 0.07, f, cloth, IN);
  }
  // A hundred candles float between the banners and the tables.
  for (let i = 0; i < 100; i++) {
    const x = r.range(-48.5, -12), z = r.range(3.2, 17.4), y = r.range(5.2, 9.5);
    b(x, y, z, 0.12, 0.42, 0.12, K.linen, ING);
    b(x, y + 0.42, z, 0.16, 0.22, 0.16, K.glow, { ...INL, shape: 'sphere' });
  }
  for (let i = 0; i < 7; i++) {
    b(-48 + i * 6, 13.3, 10.25, 0.4, 0.5, 16.5, K.timber, ING);
    b(-48 + i * 6, 13.8, 10.25, 0.3, 1.2, 16.5, K.timber, { ...ING, shape: 'prismX' });
  }
  // The minstrels' balcony over the door, reached from the gallery of the entrance hall.
  span(-33.5, -24.5, 5.7, 6, 2, 4.6, K.oak, IN);
  rail('x', 4.52, -33.5, -24.5, 6);
  for (const x of [-33.4, -24.6]) {
    rail('z', x, 2, 4.6, 6);
    b(x, 0, 4.4, 0.3, 5.7, 0.3, K.timber, IN);
  }
  b(-32.3, 6, 3, 0.9, 1.6, 0.5, K.brass, { ...IN, shape: 'prismZ' });
  b(-26, 6, 3.2, 0.5, 1.1, 0.5, K.timber, IN);
  b(-26, 7.1, 3.2, 0.7, 0.5, 0.06, K.linen, ING);
  for (const [x, z] of [[-48, 2], [-36, 2], [-26, 2], [-12.5, 2], [-46, 18.5], [-34, 18.5], [-22, 18.5]] as const) torch(x, 2.6, z, 0, z < 10 ? 1 : -1, IN);
}

/** The entrance hall, between the great hall and the cloister: a grand stair up to a gallery on three sides. */
function entranceHall(): void {
  wall('x', -18.5, -56, -10, 0, 12, 1, K.stone, [door(-31), door(-28.9, 1.6, 2.9, 6), door(-19, 2.4, 3.2)]);
  wall('z', -10.5, -18, 1, 0, 12, 1, K.stone, [door(-10.5, 4, 4.6)]);
  wall('z', -32, -18, 1, 0, 12, 1, K.stone, [door(-16.5)]);
  b(-21.25, 12, -8.75, 23.5, 5, 20.5, K.slate, { shape: 'prismZ' });
  paving(-31.5, -11, -18, 1, K.flag);
  b(-15, 0.05, -8.5, 8, 0.02, 3, C.violet, ING);
  // One wide flight up to a landing, then two narrower ones back to the gallery.
  flight(-19, -8.5, 0, -1, 0, 8, 5, 0.4, 0.75, K.stoneLight);
  span(-31.5, -25, 0, 3.2, -13.5, -3.5, K.stoneLight);
  b(-28.25, 3.2, -8.5, 2.4, 0.03, 9.6, C.violet, ING);
  for (const z of [-12.25, -4.75]) {
    flight(-25, z, 3.2, 1, 0, 7, 2.5, 0.4, 0.75, K.stoneLight, {}, 0);
    span(-19.75, -15, 5.7, 6, z - 1.25, z + 1.25, K.stone);
    rail('x', z + (z < -8 ? 1.17 : -1.17), -19.75, -15, 6);
  }
  span(-31.5, -11, 5.7, 6, -18, -13.5, K.stone);
  span(-31.5, -11, 5.7, 6, -3.5, 1, K.stone);
  span(-15, -11, 5.7, 6, -13.5, -3.5, K.stone);
  rail('x', -13.58, -31.5, -19.75, 6);
  rail('x', -3.42, -31.5, -19.75, 6);
  rail('z', -15.08, -11, -6, 6);
  for (const z of [-11, -6]) for (const x of [-19, -25]) {
    b(x, x < -20 ? 3.2 : 0, z, 0.5, 1.5, 0.5, K.stoneLight);
    b(x, (x < -20 ? 3.2 : 0) + 1.5, z, 0.5, 0.5, 0.5, K.glow, { ...LIT, shape: 'sphere' });
  }
  // A chandelier, two suits of armour, the long-case clock, the notice board and the portraits up the stairs.
  b(-21, 9.2, -8.5, 3.6, 0.15, 3.6, K.iron, { ...ING, shape: 'cyl' });
  b(-21, 9.35, -8.5, 0.1, 2.65, 0.1, K.iron, ING);
  for (let i = 0; i < 8; i++) b(-21 + Math.cos(i * 0.785) * 1.7, 9.35, -8.5 + Math.sin(i * 0.785) * 1.7, 0.2, 0.3, 0.2, K.glow, { ...INL, shape: 'sphere' });
  for (const z of [-12.4, -4.6]) {
    b(-12, 0, z, 0.9, 0.3, 0.9, K.stoneDark, IN);
    b(-12, 0.3, z, 0.6, 1.3, 0.45, C.metal, { ...IN, shape: 'round' });
    b(-12, 1.6, z, 0.4, 0.42, 0.4, C.metal, { ...ING, shape: 'sphere' });
    b(-12, 2, z, 0.12, 0.5, 0.12, C.violet, { ...ING, shape: 'cone' });
    b(-12.45, 0.3, z, 0.08, 2.4, 0.08, K.timber, ING);
  }
  b(-14, 0, 0.5, 0.9, 2.6, 0.7, K.timber, IN);
  b(-14, 1.7, 0.13, 0.6, 0.6, 0.06, K.linen, { ...ING, shape: 'sphere' });
  b(-14, 0.5, 0.13, 0.14, 0.9, 0.06, K.brass, ING);
  b(-25, 1.1, -17.96, 3, 1.6, 0.08, K.oak, ING);
  for (let i = 0; i < 6; i++) b(-26.1 + (i % 3) * 1.1, 1.3 + Math.floor(i / 3) * 0.7, -17.9, 0.7, 0.5, 0.04, i % 2 ? K.linen : C.yellow, ING);
  for (let i = 0; i < 4; i++) portrait(-31.5, 4.6 + (i % 2) * 2.2, -11.5 + i * 2, 1, 0, i);
  for (let i = 0; i < 3; i++) portrait(-11, 7, -15.5 + i * 6.5, -1, 0, i + 4);
  for (const [x, z, nz] of [[-22, -18, 1], [-13, -18, 1], [-27, 1, -1], [-13, 1, -1]] as const) torch(x, 2.6, z, 0, nz, IN);
}

/** The clock tower over the porch, the way into the entrance hall from the forecourt. */
function clockTower(): void {
  span(-10, -2, 0, 6, -12.5, -11.5, K.stone);
  span(-10, -2, 0, 6, -5.5, -4.5, K.stone);
  wall('z', -2.5, -11.5, -5.5, 0, 6, 1, K.stone, [door(-10.5, 4, 4.6)]);
  span(-10, -2, 6, 30, -12.5, -4.5, K.stone);
  paving(-10, -2, -11.5, -5.5, K.flag);
  b(-1.96, 4.6, -8.5, 0.08, 1.3, 4.6, K.stoneLight, { ghost: true, shape: 'prismX' });
  for (const z of [-11.2, -5.8]) torch(-2, 2.8, z, 1, 0);
  for (const [nx, nz] of FACES) {
    const x = -6 + nx * 4.02, z = -8.5 + nz * 4.02;
    const on = (off: number, dy: number, ww: number, hh: number, color: number, extra: X, side = 0): void => b(x + nx * off + (nz ? side : 0), 19.6 + dy, z + nz * off + (nx ? side : 0), nz ? ww : 0.08, hh, nx ? ww : 0.08, color, extra);
    on(0, 0, 5.6, 5.6, K.stoneLight, { ghost: true, shape: 'sphere' });
    on(0.04, 0.3, 5, 5, K.glow, { ...LIT, shape: 'sphere' });
    on(0.09, 2.7, 0.22, 2.1, K.soot, G);
    on(0.09, 2.7, 1.5, 0.22, K.soot, G, 0.7);
    on(0.1, 2.55, 0.5, 0.5, K.brass, { ghost: true, shape: 'sphere' });
    for (const y of [9, 13.5]) slit(x - nx * 0.02, y, z - nz * 0.02, nx, nz);
    b(-6 + nx * 3.6, 27.2, -8.5 + nz * 3.6, nz ? 2 : 0.9, 1.6, nx ? 2 : 0.9, K.soot, { ghost: true, shape: nz ? 'prismZ' : 'prismX' });
  }
  b(-6, 30, -8.5, 9.4, 0.5, 9.4, K.stoneLight);
  b(-6, 30.5, -8.5, 9, 4, 9, K.slate, { shape: 'prismX' });
  b(-6, 30.5, -8.5, 9, 4, 9, K.slate, { shape: 'prismZ' });
  b(-6, 32.5, -8.5, 3.6, 9, 3.6, K.violet, { shape: 'cone' });
  b(-6, 41.3, -8.5, 0.5, 0.5, 0.5, K.brass, { shape: 'sphere', ghost: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b(-6 + sx * 4.2, 30.5, -8.5 + sz * 4.2, 1, 3, 1, K.stoneLight, { shape: 'cone' });
}

/** The kitchens, behind the great hall's service door. */
function kitchens(): void {
  run('z', -55.5, -8.5, 0, 19, 5.6, 1, K.stone);
  span(-56, -32.5, 5.6, 6, -18, 1, K.stoneDark);
  paving(-55, -32.5, -18, 1, K.plank);
  hearth(-55, 0, -8.5, 1, 0, 5.2, 5.6);
  b(-53.6, 1.2, -8.5, 0.1, 0.1, 3.4, K.iron, ING);
  b(-53.6, 0.95, -8.5, 0.5, 0.6, 1.4, C.rust, { ...IN, shape: 'round' });
  b(-55, 6, -8.5, 1.8, 6, 1.8, K.stoneDark);
  table(-44, 0, -8.5, 9, 1.6, IN, 0.9);
  for (let i = 0; i < 4; i++) {
    b(-47.3 + i * 2.2, 0.9, -8.5, 0.6 + (i % 2) * 0.3, 0.4 + (i % 3) * 0.15, 0.6, [C.tangerine, K.linen, C.lime, K.copper][i]!, { ...ING, shape: i === 1 ? 'dome' : 'sphere' });
    b(-46.2 + i * 2.2, 1.5 + (i % 2) * 0.3, -8.2, 0.06, 0.4, 0.3, C.metal, ING);
  }
  for (let i = 0; i < 3; i++) {
    b(-50 + i * 4, 0, -17.2, 2.4, 1.9, 1.5, K.stoneLight, { ...IN, shape: 'round' });
    b(-50 + i * 4, 0.5, -16.42, 1.1, 0.8, 0.08, K.ember, { ...INL, shape: 'dome' });
  }
  for (let i = 0; i < 5; i++) barrel(-41.5 + i * 1.1, 0, 0.3 + (i % 2) * 0.1);
  for (const [x, z] of [[-34, -3], [-33.6, -1.6], [-34.4, -0.4]] as const) b(x, 0, z, 0.9, 0.7, 0.9, C.tangerine, { ...IN, shape: 'sphere' });
  for (let i = 0; i < 3; i++) b(-53.8, 0, -1 - i * 1.1, 1, 0.8, 0.9, K.linen, { ...IN, shape: 'round' });
  run('z', -33.3, -9, 0, 6, 2.6, 0.7, K.timber, IN);
  for (let i = 0; i < 8; i++) b(-33.7, 0.9 + Math.floor(i / 4) * 0.8, -11.2 + (i % 4) * 1.4, 0.3, 0.4, 0.4, BREW[i % 6]!, { ...ING, shape: 'cyl' });
  b(-44, 3.6, -8.5, 8, 0.1, 0.1, K.iron, ING);
  for (let i = 0; i < 6; i++) b(-47.5 + i * 1.4, 3.05, -8.5, 0.5, 0.5, 0.5, i % 2 ? K.copper : K.iron, { ...ING, shape: 'dome' });
  for (const [x, z, nz] of [[-40, -18, 1], [-52, 1, -1]] as const) torch(x, 2.6, z, 0, nz, IN);
}

/** The library: stacks two storeys high under a gallery, reading tables, a locked cage and a few books with ideas of their own. */
function library(): void {
  const r = new Rng(9118);
  run('z', -55.5, -36, 0, 34, 11, 1, K.stone);
  run('x', -53.5, -41, 0, 30, 11, 1, K.stone);
  wall('z', -26.5, -53, -19, 0, 11, 1, K.stone, [door(-37.2, 2.4, 3.2)]);
  b(-41, 11, -36.25, 30.6, 6.5, 36, K.slate, { shape: 'prismZ' });
  paving(-55, -27, -53, -19, K.plank);
  b(-41, 0.05, -28, 16, 0.02, 5, K.night, ING);
  for (let i = 0; i < 4; i++) {
    lancet(-50.5 + i * 6.4, 3.5, -54, 1.6, 4.6, 0, -1);
    lancet(-26, 6.4, -49 + i * 8.4, 1.4, 2.6, 1, 0);
  }
  // The gallery runs right round at 6 m, with a straight stair up to it along the north side.
  span(-55, -27, 5.7, 6, -53, -50, K.oak);
  span(-55, -27, 5.7, 6, -22, -19, K.oak);
  span(-55, -52, 5.7, 6, -50, -22, K.oak);
  span(-30, -27, 5.7, 6, -50, -22, K.oak);
  flight(-46, -49.1, 0, 1, 0, 15, 1.8, 0.4, 0.6, K.oak);
  span(-37, -35.4, 5.7, 6, -50, -48.2, K.oak);
  rail('x', -49.92, -52, -37, 6);
  rail('x', -49.92, -35.4, -30, 6);
  rail('x', -48.12, -37, -35.4, 6);
  rail('z', -35.32, -50, -48.2, 6);
  rail('x', -22.08, -52, -30, 6);
  rail('z', -51.92, -50, -22, 6);
  rail('z', -30.08, -50, -22, 6);
  // Free-standing stacks on the floor, wall cases under and on the gallery.
  for (let i = 0; i < 5; i++) {
    bookcase(r, -49 + i * 4, 0, -40, 9, 'z', 4.6, 0.9, 0);
    if (i % 2 === 0) {
      b(-49 + i * 4 + 0.75, 0, -43, 0.08, 4.4, 0.08, K.plank, ING);
      b(-49 + i * 4 + 0.75, 0, -42.3, 0.08, 4.4, 0.08, K.plank, ING);
      for (let k = 0; k < 7; k++) b(-49 + i * 4 + 0.75, 0.5 + k * 0.6, -42.65, 0.06, 0.06, 0.7, K.plank, ING);
    }
  }
  bookcase(r, -54.6, 0, -40, 18, 'z', 5.2, 0.8, 1);
  bookcase(r, -27.4, 0, -45.2, 13.6, 'z', 5.2, 0.8, -1);
  bookcase(r, -27.4, 0, -28.3, 10.6, 'z', 5.2, 0.8, -1);
  bookcase(r, -51, 0, -52.6, 7, 'x', 5.2, 0.8, 1);
  bookcase(r, -32, 0, -52.6, 9, 'x', 5.2, 0.8, 1);
  bookcase(r, -54.65, 6, -36, 26, 'z', 4, 0.7, 1);
  bookcase(r, -27.35, 6, -37.5, 23, 'z', 4, 0.7, -1);
  bookcase(r, -41, 6, -52.65, 24, 'x', 4, 0.7, 1);
  bookcase(r, -44, 6, -19.35, 18, 'x', 4, 0.7, -1);
  // Reading tables with green lamps.
  for (let i = 0; i < 3; i++) {
    const x = -46 + i * 6;
    table(x, 0, -28, 3.6, 1.4);
    for (const s of [-1, 1]) for (const dx of [-0.9, 0.9]) chair(x + dx, 0, -28 + s * 1.15, 0, s);
    b(x, 0.8, -28, 0.16, 0.4, 0.16, K.brass, ING);
    b(x, 1.2, -28, 0.6, 0.25, 0.4, K.board, { ...INL, shape: 'round' });
    b(x - 1, 0.8, -28.2, 0.5, 0.1, 0.36, r.pick(BOOKS), ING);
    b(x + 1.1, 0.8, -27.8, 0.4, 0.22, 0.3, r.pick(BOOKS), ING);
  }
  // The cage: the books nobody is meant to read, behind iron, glowing slightly.
  run('z', -50.4, -26.5, 0, 7, 3.4, 0.14, K.iron, IN);
  run('x', -30.1, -52.7, 0, 4.6, 3.4, 0.14, K.iron, IN);
  for (let i = 0; i < 10; i++) b(-50.3, 0, -29.7 + i * 0.7, 0.1, 3.5, 0.1, K.soot, ING);
  b(-50.3, 1.2, -25, 0.12, 0.4, 0.3, K.brass, ING);
  bookcase(r, -54.6, 0, -26, 6, 'z', 3.2, 0.8, 1);
  for (let i = 0; i < 3; i++) {
    b(-52.4, 0, -28.5 + i * 2, 0.6, 1.1, 0.6, K.stoneDark, IN);
    b(-52.4, 1.15, -28.5 + i * 2, 0.5, 0.14, 0.4, [C.lime, C.portal, C.pink][i]!, INL);
  }
  // Books that have got out, a globe, and lamps on chains.
  for (let i = 0; i < 12; i++) {
    const x = r.range(-50, -32), z = r.range(-47, -24), y = r.range(5.2, 9.5), open = i % 3 === 0;
    b(x, y, z, 0.5, open ? 0.05 : 0.14, 0.36, r.pick(BOOKS), ING);
    if (open) for (const s of [-1, 1]) b(x + s * 0.2, y + 0.04, z, 0.36, 0.12, 0.32, K.linen, { ...ING, shape: 'prismZ' });
  }
  b(-33, 0, -23.5, 0.9, 0.8, 0.9, K.timber, { ...IN, shape: 'cyl' });
  b(-33, 0.8, -23.5, 1.2, 1.2, 1.2, C.wallBlue, { ...IN, shape: 'sphere' });
  b(-33, 1.35, -23.5, 1.3, 0.08, 1.3, K.brass, { ...ING, shape: 'cyl' });
  for (const [x, z] of [[-41, -45], [-41, -33], [-41, -25]] as const) {
    b(x, 9.2, z, 0.06, 1.8, 0.06, K.iron, ING);
    b(x, 8.6, z, 0.7, 0.7, 0.7, K.glow, { ...INL, shape: 'round' });
  }
}

/** The cloister: a covered walk round a garth with a fountain and a tree that never grew straight. */
function cloister(): void {
  wall('x', -53.5, -26, 17.5, 0, 6, 1, K.stone, [door(-5.3, 4, 3.6)]);
  wall('x', -18.5, -10, 17.5, 0, 6, 1, K.stone, [door(1, 4, 3.6)]);
  wall('z', 17, -53, -19, 0, 6, 1, K.stone, [door(-38, 4, 3.6)]);
  for (const [x, z] of [[-3.3, -54.02], [3, -17.98]] as const) b(x, 3.6, z, 4.6, 1.2, 0.08, K.stoneLight, { ghost: true, shape: 'prismZ' });
  b(17.52, 3.6, -36, 0.08, 1.2, 4.6, K.stoneLight, { ghost: true, shape: 'prismX' });
  const X0 = -22.4, X1 = 12.9, Z0 = -49.4, Z1 = -22.6;
  span(-26, 16.5, 4.2, 4.6, Z1 - 0.3, -19, K.slate);
  span(-26, 16.5, 4.2, 4.6, -53, Z0 + 0.3, K.slate);
  span(-26, X0 + 0.3, 4.2, 4.6, Z0 + 0.3, Z1 - 0.3, K.slate);
  span(X1 - 0.3, 16.5, 4.2, 4.6, Z0 + 0.3, Z1 - 0.3, K.slate);
  paving(-26, 16.5, -53, -19, K.flag);
  span(X0, X1, 0.05, 0.08, Z0, Z1, C.grass, G);
  // The arcade: a column every few metres on a low wall, open where the paths cross the garth.
  const arcade = (axis: 'x' | 'z', at: number, a: number, e: number, n: number, open: number[]): void => {
    const pitch = (e - a) / n;
    for (let i = 0; i <= n; i++) run(axis, at, a + i * pitch, 0, 0.55, 4.2, 0.55, K.stoneLight);
    for (let i = 0; i < n; i++) {
      run(axis, at, a + (i + 0.5) * pitch, 3.3, pitch - 0.55, 0.9, 0.4, K.stone, { ghost: true, shape: axis === 'x' ? 'prismZ' : 'prismX' });
      if (!open.includes(i)) run(axis, at, a + (i + 0.5) * pitch, 0, pitch - 0.55, 0.7, 0.5, K.stone);
    }
  };
  arcade('x', Z1, X0, X1, 10, [6, 7]);
  arcade('x', Z0, X0, X1, 10, [4, 5]);
  arcade('z', X0, Z0, Z1, 8, [3, 4]);
  arcade('z', X1, Z0, Z1, 8, [3, 4]);
  // Paths to the fountain.
  span(-5.8, -4.2, 0.08, 0.11, Z0, Z1, C.sand, G);
  span(X0, X1, 0.08, 0.11, -36.3, -34.7, C.sand, G);
  b(3, 0.08, -24.5, 1.6, 0.03, 3.8, C.sand, G);
  b(-5, 0, -35.5, 5.2, 0.7, 5.2, K.stoneLight, CYL);
  b(-5, 0.7, -35.5, 4.6, 0.06, 4.6, C.water, { shape: 'cyl', ghost: true });
  b(-5, 0.7, -35.5, 0.7, 1.5, 0.7, K.stone, CYL);
  b(-5, 2.2, -35.5, 2.2, 0.3, 2.2, K.stoneLight, CYL);
  b(-5, 2.5, -35.5, 1.8, 0.06, 1.8, C.water, { shape: 'cyl', ghost: true });
  b(-5, 2.5, -35.5, 0.9, 0.9, 0.8, K.stoneDark, { shape: 'sphere', ghost: true });
  hat(-5, 3.3, -35.5, C.violet, G, 0.9);
  for (let i = 0; i < 4; i++) b(-5 + Math.cos(i * 1.57 + 0.78) * 1.5, 1.2, -35.5 + Math.sin(i * 1.57 + 0.78) * 1.5, 0.12, 1.3, 0.12, C.water, { ...DTG, shape: 'round' });
  // The crooked tree: every length of trunk sets off in a new direction, and lanterns hang in it.
  let tx = 6.5, tz = -43.5, ty = 0;
  for (const [dx, dz, h, s] of [[0, 0, 1.6, 1.1], [0.5, 0.2, 1.3, 0.9], [-0.3, 0.6, 1.2, 0.75], [0.6, 0.5, 1.1, 0.6], [-0.5, -0.2, 0.9, 0.45]] as const) {
    tx += dx; tz += dz;
    b(tx, ty, tz, s, h + 0.2, s, C.trunk, { shape: 'round' });
    ty += h;
  }
  for (const [dx, dy, dz, s, c] of [[0, 0, 0, 3.6, C.violet], [1.6, -0.9, 0.8, 2.4, C.pink], [-1.5, -0.5, 1, 2.6, C.wallViolet], [0.2, -1.3, -1.6, 2.2, C.pink], [-0.6, 1.2, 0.2, 2, C.wallViolet]] as const) b(tx + dx, ty - 0.8 + dy, tz + dz, s, s * 0.8, s, c, { shape: 'sphere', ghost: true });
  for (const [dx, dz] of [[1.8, 0.4], [-1.4, 1.2], [0.3, -1.7]] as const) {
    b(tx + dx, 3.3, tz + dz, 0.04, 1.2, 0.04, K.iron, DTG);
    b(tx + dx, 2.9, tz + dz, 0.34, 0.42, 0.34, K.glow, { ...DTL, shape: 'round' });
  }
  for (const [x, z, ax] of [[-14, -26, 'x'], [8, -26, 'x'], [-14, -46.5, 'x'], [-19, -40, 'z']] as const) bench(x, 0, z, 2.4, ax, DT, K.stoneLight);
  for (const [x, z] of [[-20.5, -24.5], [11, -24.5], [-20.5, -47.5], [11, -47.5]] as const) lantern(x, z);
  for (const [x, z, nx, nz] of [[-26, -30, 1, 0], [-26, -44, 1, 0], [16.5, -27, -1, 0], [16.5, -46, -1, 0], [-12, -53, 0, 1], [8, -53, 0, 1], [-4, -19, 0, -1], [10, -19, 0, -1]] as const) torch(x, 2.4, z, nx, nz, DT);
}

/** Jars on a wall case: rows of glowing things in glass. */
function jars(axis: 'x' | 'z', at: number, a: number, e: number, y: number, face: number, r: Rng): void {
  run(axis, at, (a + e) / 2, y, e - a, 3.4, 0.6, K.timber, IN);
  for (let row = 0; row < 3; row++) for (let u = a + 0.5; u < e - 0.2; u += 0.9) run(axis, at + face * 0.34, u, y + 0.5 + row * 1, 0.34, 0.5, 0.1, r.pick(BREW), { ...INL, shape: 'round' });
}

/** The keep on the north wall: potions at the bottom, classrooms above, the staff room, and the headmaster's study at the top. */
function keep(): void {
  const r = new Rng(6606);
  wall('x', -61, -12, 12, 0, 24, 2, K.stone, [door(-1.5, 3, 3.6)]);
  run('x', -83, 0, -4, 24, 28, 2, K.stone);
  for (const x of [-11, 11]) run('z', x, -72, -4, 20, 28, 2, K.stone);
  b(0, 3.6, -59.96, 3.8, 1.3, 0.08, K.stoneLight, { ghost: true, shape: 'prismZ' });
  for (const s of [-1, 1]) torch(s * 2.6, 2.6, -60, 0, 1);
  paving(-10, 10, -82, -62, K.flag);
  for (let k = 1; k <= 5; k++) {
    const y = k * TURN, c = k === 5 ? K.stone : K.plank;
    span(-10, 4.95, y - 0.3, y, -82, -62, c);
    span(4.95, 10, y - 0.3, y, -82, -66.825, c);
  }
  // The stair in the south-east corner, with a door on to every floor and a cap-house on the roof.
  wall('z', 5.175, -67.05, -62, 0, 27.2, 0.45, K.stoneDark, [0, 1, 2, 3, 4, 5].map((k) => door(-63.65, 1.6, 2.9, k * TURN)));
  run('x', -66.825, 7.7, 0, 4.6, 27.2, 0.45, K.stoneDark);
  winder(5.4, -66.6, 0, 5, 0);
  run('z', 10.2, -64.3, 24, 4.6, 3.2, 0.4, K.stoneDark);
  run('x', -61.8, 7.9, 24, 5, 3.2, 0.4, K.stoneDark);
  span(4.9, 10.5, 27.2, 27.5, -67.1, -61.5, K.stoneLight);
  b(7.7, 27.5, -64.3, 5.6, 2.6, 5.6, K.violet, { shape: 'cone' });
  for (let k = 0; k < 6; k++) torch(5.4, k * TURN + 2.4, -65.6, 1, 0, IN);
  crenels('x', -60.25, -12, 12, 24);
  crenels('x', -83.75, -12, 12, 24);
  crenels('z', -11.75, -83.5, -60.5, 24);
  crenels('z', 11.75, -83.5, -60.5, 24);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 12, z = -72 + sz * 12;
    b(x, 18.5, z, 3.8, 8.3, 3.8, K.stoneDark, CYL);
    b(x, 17.7, z, 2.6, 0.8, 2.6, K.stone, { shape: 'cyl', ghost: true });
    b(x, 26.8, z, 4.8, 5, 4.8, K.violet, { shape: 'cone' });
    for (const [nx, nz] of FACES) if (nx === sx || nz === sz) b(x + nx * 1.88, 22.6, z + nz * 1.88, nz ? 0.5 : 0.1, 1.5, nx ? 0.5 : 0.1, K.glow, LIT);
  }
  b(-4, 24, -76, 0.3, 9, 0.3, K.timber, CYL);
  b(-2.6, 31, -76, 2.6, 1.7, 0.06, C.violet, G);
  emblem(0, -2.6, 32, -75.95, 1, C.violet, G);
  for (let k = 0; k < 5; k++) {
    const y = k * TURN + 1.3;
    for (const x of k ? [-7, 0, 7] : [-7, 7]) lancet(x, y, -60, 1.3, 2.1, 0, 1);
    for (const x of [-6, 0, 6]) lancet(x, y, -84, 1.3, 2.1, 0, -1);
    for (const z of [-78, -72, -66]) for (const s of [-1, 1]) lancet(s * 12, y, z, 1.3, 2.1, s, 0);
    for (const z of [-77, -70]) slit(-10, y + 0.2, z, 1, 0, IN, 1, 1.9);
    for (const x of [-5, 3]) slit(x, y + 0.2, -82, 0, 1, IN, 1, 1.9);
  }
  // Ground floor: the potions room, cut into the rock under the keep.
  cauldron(0, 0, -73, 1.5, C.lime);
  for (const x of [-6.5, 6.5]) for (const z of [-79, -74, -69.5]) {
    table(x, 0, z, 3.2, 1.2, IN, 0.9, K.timber);
    cauldron(x - Math.sign(x) * 2.6, 0, z, 0.55, r.pick(BREW));
    b(x - 0.8, 0.9, z, 0.2, 0.4, 0.2, r.pick(BREW), { ...INL, shape: 'cyl' });
    b(x + 0.6, 0.9, z + 0.2, 0.5, 0.08, 0.36, r.pick(BOOKS), ING);
    b(x + 0.1, 0.9, z - 0.3, 0.3, 0.2, 0.3, K.stoneLight, { ...ING, shape: 'dome' });
  }
  jars('z', -9.7, -81, -64, 0, 1, r);
  jars('x', -81.7, -7, 4, 0, 1, r);
  for (let i = 0; i < 6; i++) b(-5 + i * 2, 3.2, -66 - (i % 2) * 9, 0.3, 1, 0.3, i % 2 ? C.hedge : C.autumn, { ...ING, shape: 'cone' });
  b(9.94, 1.2, -74, 0.08, 1.8, 4, K.board, ING);
  for (let i = 0; i < 4; i++) b(9.88, 1.6 + (i % 2) * 0.6, -75.2 + i * 0.8, 0.04, 0.08, 0.6, K.linen, ING);
  for (let i = 0; i < 3; i++) barrel(-9.3 + i * 0.9, 0, -62.7);
  // First floor: a classroom, desks facing the board, with the lesson still hanging in the air.
  let y = TURN;
  b(-9.94, y + 1.1, -72, 0.08, 2.2, 7, K.board, ING);
  for (let i = 0; i < 5; i++) b(-9.88, y + 1.6 + (i % 3) * 0.5, -74.4 + i * 1.2, 0.04, 0.08, 0.8, K.linen, ING);
  table(-7.2, y, -72, 1.3, 3.2);
  b(-7.2, y + 0.8, -72.6, 0.5, 0.5, 0.5, K.glow, { ...INL, shape: 'sphere' });
  for (const x of [-3, 1, 5]) for (const z of [-78.5, -74, -69.5]) {
    table(x, y, z, 1.2, 2.6);
    bench(x + 1.05, y, z, 2.4, 'z');
    b(x, y + 1.9 + ((x + z) % 3) * 0.25, z, 0.5, 0.3, 0.5, r.pick(CLOTH), { ...ING, shape: 'prismX' });
  }
  bookcase(r, -3, y, -81.6, 8, 'x', 3.4, 0.7, 1);
  // Second floor: the crystal room, low tables and cushions under a painted night sky.
  y = 2 * TURN;
  b(-2.5, y + 0.01, -72, 14, 0.03, 14, K.night, { ...ING, shape: 'cyl' });
  for (const [x, z] of [[-5.5, -77], [1, -78], [-6, -70], [0, -71.5], [6, -76], [-1, -65]] as const) {
    b(x, y, z, 1.3, 0.6, 1.3, K.timber, { ...IN, shape: 'cyl' });
    b(x, y + 0.6, z, 1.4, 0.06, 1.4, C.violet, { ...ING, shape: 'cyl' });
    b(x, y + 0.66, z, 0.3, 0.12, 0.3, K.brass, { ...ING, shape: 'cyl' });
    b(x, y + 0.74, z, 0.6, 0.6, 0.6, r.pick([C.portalCore, C.wallBlue, C.pink]), { ...INL, shape: 'sphere' });
    for (const [dx, dz] of [[1.25, 0.3], [-1.2, 0.5], [0.2, -1.3]] as const) b(x + dx, y, z + dz, 0.8, 0.5, 0.8, r.pick(CLOTH), { ...IN, shape: 'round' });
  }
  for (let i = 0; i < 26; i++) b(r.range(-9.5, 9.5), y + TURN - 0.36, r.range(-81.5, -67.5), 0.14, 0.05, 0.14, K.glow, { ...INL, shape: 'sphere' });
  for (const z of [-80, -64]) b(-9.9, y + 0.4, z, 0.1, 3.6, 2.2, C.violet, ING);
  // Third floor: the staff room.
  y = 3 * TURN;
  hearth(-10, y, -72, 1, 0, 4.4, TURN - 0.3);
  b(-5.5, y + 0.01, -72, 6, 0.03, 7, C.roofRed, { ...ING, shape: 'round' });
  for (const [x, z, nx, nz, c] of [[-6.2, -75.2, 0, -1, C.teal], [-6.2, -68.8, 0, 1, C.violet], [-3.4, -73.2, 1, 0, C.tangerine], [-3.4, -70.6, 1, 0, C.pink]] as const) armchair(x, y, z, nx, nz, c);
  b(-6, y, -72, 1, 0.5, 1, K.timber, { ...IN, shape: 'cyl' });
  b(-6, y + 0.5, -72, 0.4, 0.3, 0.4, K.linen, { ...ING, shape: 'dome' });
  table(4, y, -77, 1.5, 6);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) chair(4 + s * 1.2, y, -79 + i * 2, s, 0);
  for (let i = 0; i < 3; i++) b(4, y + 0.8, -79 + i * 2, 0.5, 0.06, 0.4, K.linen, ING);
  bookcase(r, -2, y, -81.6, 8, 'x', 3.6, 0.7, 1);
  b(0, y + 1.2, -62.04, 3, 1.6, 0.08, K.oak, ING);
  for (let i = 0; i < 6; i++) b(-1 + (i % 3), y + 1.4 + Math.floor(i / 3) * 0.7, -62.1, 0.7, 0.5, 0.04, i % 2 ? K.linen : C.pink, ING);
  // Top floor: the headmaster's study.
  y = 4 * TURN;
  b(-2, y + 0.01, -74, 9, 0.03, 9, C.violet, { ...ING, shape: 'cyl' });
  b(-2, y + 0.04, -74, 7, 0.03, 7, K.night, { ...ING, shape: 'cyl' });
  b(-3, y, -76, 3.6, 0.9, 1.6, K.timber, IN);
  b(-3, y + 0.9, -76, 3.9, 0.1, 1.9, K.oak, ING);
  chair(-3, y, -77.6, 0, -1, IN, 2.2, C.violet);
  b(-4.2, y + 1, -76, 0.5, 0.3, 0.4, r.pick(BOOKS), ING);
  b(-2.2, y + 1, -76.2, 0.16, 0.6, 0.16, K.linen, ING);
  // A thistle that glows, under a glass dome; and brass things that tick on their own little tables.
  b(-1.4, y + 1, -75.8, 0.7, 0.9, 0.7, C.glass, { ...ING, shape: 'dome' });
  b(-1.4, y + 1.05, -75.8, 0.3, 0.5, 0.3, C.pink, { ...INL, shape: 'dome' });
  for (const [x, z, k] of [[3.5, -80, 0], [-8, -70, 1], [2.5, -70, 2]] as const) {
    b(x, y, z, 0.9, 1, 0.9, K.timber, { ...IN, shape: 'cyl' });
    b(x, y + 1, z, 0.5, 0.5 + k * 0.2, 0.5, K.brass, { ...ING, shape: k === 1 ? 'cone' : 'sphere' });
    b(x, y + 1.6 + k * 0.2, z, 0.7, 0.05, 0.7, K.brass, { ...ING, shape: 'cyl' });
    b(x + 0.2, y + 1.75 + k * 0.2, z, 0.16, 0.16, 0.16, K.glow, { ...INL, shape: 'sphere' });
  }
  bookcase(r, -3, y, -81.6, 12, 'x', 3.8, 0.7, 1);
  bookcase(r, -9.6, y, -72, 12, 'z', 3.8, 0.7, 1);
  // The hat stand, the perch (its tenant asleep), a globe and the founders on the wall.
  b(8, y, -79.5, 0.14, 2.1, 0.14, K.timber, ING);
  for (let i = 0; i < 4; i++) hat(8 + Math.cos(i * 1.6) * 0.3, y + 1.1 + i * 0.32, -79.5 + Math.sin(i * 1.6) * 0.3, CLOTH[i]!, ING, 0.8);
  b(7.5, y, -70.5, 0.14, 1.7, 0.14, K.brass, ING);
  b(7.5, y + 1.7, -70.5, 0.9, 0.08, 0.08, K.brass, ING);
  b(7.5, y + 1.78, -70.5, 0.5, 0.45, 0.4, C.tangerine, { ...IN, shape: 'sphere' });
  b(7.7, y + 2.1, -70.5, 0.26, 0.26, 0.26, C.yellow, { ...ING, shape: 'sphere' });
  b(-7, y, -64.5, 1, 0.9, 1, K.timber, { ...IN, shape: 'cyl' });
  b(-7, y + 0.9, -64.5, 1.3, 1.3, 1.3, K.teal, { ...IN, shape: 'sphere' });
  for (let i = 0; i < 4; i++) portrait(-5 + i * 2.4, y + 1.5, -62, 0, -1, i + 1);
}

/** A four-poster bed with its head against the side (nx, nz), and a trunk at its foot. */
function bed(x: number, y: number, z: number, nx: number, nz: number, cloth: number): void {
  const w = nx ? 2.2 : 1.4, d = nx ? 1.4 : 2.2;
  b(x, y, z, w, 0.5, d, K.timber, IN);
  b(x, y + 0.5, z, w - 0.1, 0.2, d - 0.1, K.linen, { ...ING, shape: 'round' });
  b(x - nx * 0.25, y + 0.68, z - nz * 0.25, nx ? 1.5 : 1.3, 0.1, nz ? 1.5 : 1.3, cloth, { ...ING, shape: 'round' });
  b(x + nx * 0.75, y + 0.7, z + nz * 0.75, nx ? 0.45 : 0.9, 0.18, nz ? 0.45 : 0.9, K.linen, { ...ING, shape: 'round' });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b(x + sx * (w / 2 - 0.07), y + 0.5, z + sz * (d / 2 - 0.07), 0.12, 1.9, 0.12, K.timber, ING);
  b(x, y + 2.4, z, w + 0.1, 0.14, d + 0.1, cloth, ING);
  b(x + nx * (w / 2 - 0.04) * (nx ? 1 : 0), y + 1, z + nz * (d / 2 - 0.04) * (nz ? 1 : 0), nx ? 0.06 : w, 1.4, nz ? 0.06 : d, cloth, ING);
  b(x - nx * 1.6, y, z - nz * 1.6, nx ? 0.6 : 1, 0.5, nz ? 0.6 : 1, K.oak, IN);
  b(x - nx * 1.6, y + 0.5, z - nz * 1.6, nx ? 0.64 : 1.04, 0.08, nz ? 0.64 : 1.04, K.brass, ING);
}

/** The dormitory tower in the north-west corner: a common room, then three floors of four-poster beds. */
function dormitory(): void {
  const H = 4 * TURN;
  wall('x', -66.75, -60, -46, 0, H, 1.5, K.stone, [door(-52.05, 1.6, 2.9)]);
  run('x', -79.25, -53, -5, 14, H + 5, 1.5, K.stone);
  run('z', -59.25, -73, -5, 11, H + 5, 1.5, K.stone);
  run('z', -46.75, -73, 0, 11, H, 1.5, K.stone);
  wall('z', -52.325, -72.55, -67.5, 0, H - 0.3, 0.45, K.stoneDark, [0, 1, 2, 3].map((k) => door(-69.15, 1.6, 2.9, k * TURN)));
  run('x', -72.325, -49.8, 0, 4.6, H - 0.3, 0.45, K.stoneDark);
  winder(-52.1, -72.1, 0, 3, 0);
  paving(-58.5, -47.5, -78.5, -67.5, K.plank);
  for (let k = 1; k <= 3; k++) {
    span(-58.5, -52.55, k * TURN - 0.3, k * TURN, -78.5, -67.5, K.plank);
    span(-52.55, -47.5, k * TURN - 0.3, k * TURN, -78.5, -72.55, K.plank);
  }
  span(-58.5, -47.5, H - 0.3, H, -78.5, -67.5, K.stone);
  crenels('x', -66.25, -60, -46, H);
  crenels('x', -79.75, -60, -46, H);
  crenels('z', -59.75, -79.5, -66.5, H);
  crenels('z', -46.25, -79.5, -66.5, H);
  b(-53, H, -73, 12.6, 13.5, 12.6, K.violet, { shape: 'cone' });
  b(-53, H + 13.2, -73, 0.5, 0.5, 0.5, K.brass, { shape: 'sphere', ghost: true });
  b(-51.25, 2.9, -65.96, 2.2, 0.9, 0.08, K.stoneLight, { ghost: true, shape: 'prismZ' });
  torch(-49.6, 2.4, -66, 0, 1);
  for (let k = 0; k < 4; k++) {
    const y = k * TURN + 1.4;
    lancet(-56, y, -66, 1.2, 2, 0, 1);
    for (const z of [-76, -70]) lancet(-46, y, z, 1.2, 2, 1, 0);
    for (const x of [-56, -50]) lancet(x, y, -80, 1.2, 2, 0, -1);
    for (const z of [-76, -70]) lancet(-60, y, z, 1.2, 2, -1, 0);
    slit(-58.5, y + 0.1, -70, 1, 0, IN, 1, 1.8);
    slit(-50, y + 0.1, -78.5, 0, 1, IN, 1, 1.8);
    torch(-52.1, k * TURN + 2.4, -70.6, 1, 0, IN);
  }
  // The common room: a fire, fat chairs, a game board left mid-game, the notice board.
  hearth(-58.5, 0, -74.5, 1, 0, 3.8, TURN - 0.3);
  b(-55, 0.01, -74.5, 4.4, 0.03, 5, C.roofRed, { ...ING, shape: 'round' });
  armchair(-55.2, 0, -76.6, 0, -1, C.violet);
  armchair(-55.2, 0, -72.4, 0, 1, C.teal);
  armchair(-53.6, 0, -74.5, 1, 0, C.tangerine);
  table(-50, 0, -76.5, 2, 2, IN, 0.75);
  b(-50, 0.75, -76.5, 1.2, 0.05, 1.2, K.soot, ING);
  for (let i = 0; i < 6; i++) b(-50.4 + (i % 3) * 0.4, 0.8, -76.7 + Math.floor(i / 3) * 0.4, 0.14, 0.2 + (i % 2) * 0.1, 0.14, i % 2 ? K.linen : C.violet, { ...ING, shape: 'cone' });
  for (const [x, z, nx, nz] of [[-50, -78, 0, -1], [-48.4, -76.5, 1, 0]] as const) chair(x, 0, z, nx, nz);
  b(-56, 1.2, -67.54, 2.4, 1.4, 0.08, K.oak, ING);
  for (let i = 0; i < 4; i++) b(-56.8 + i * 0.55, 1.5 + (i % 2) * 0.4, -67.6, 0.4, 0.5, 0.04, i % 2 ? C.yellow : K.linen, ING);
  // Three floors of beds, heads to the wall, curtains in the academy's colours.
  for (let k = 1; k <= 3; k++) {
    const y = k * TURN;
    bed(-57.3, y, -77, -1, 0, CLOTH[k % 5]!);
    bed(-57.3, y, -73.5, -1, 0, CLOTH[(k + 1) % 5]!);
    bed(-57.3, y, -70, -1, 0, CLOTH[(k + 2) % 5]!);
    bed(-49.3, y, -77.3, 0, -1, CLOTH[(k + 3) % 5]!);
    b(-54, y + 0.01, -73, 2, 0.03, 6, K.night, { ...ING, shape: 'round' });
    b(-51.3, y, -78, 0.5, 0.6, 0.5, K.timber, IN);
    b(-51.3, y + 0.6, -78, 0.2, 0.4, 0.2, K.glow, { ...INL, shape: 'round' });
  }
}

/** The astronomy tower in the north-east corner: a pendulum hall, the orrery room, and the roof with its telescope. */
function astronomy(): void {
  const r = new Rng(5150), H = 9 * TURN, RM = 8 * TURN;
  wall('z', 48.75, -79, -67, 0, H, 1.5, K.stone, [door(-71.85, 1.6, 2.9), door(-71.85, 1.6, 2.9, RM)]);
  run('z', 59.25, -73, -6, 12, H + 6, 1.5, K.stone);
  run('x', -78.25, 54, -6, 9, H + 6, 1.5, K.stone);
  run('x', -67.75, 54, 0, 9, H, 1.5, K.stone);
  span(49.5, 58.5, RM - 0.3, RM, -77.5, -68.5, K.plank);
  span(49.5, 58.5, H - 0.3, H, -77.5, -68.5, K.stone);
  crenels('x', -67.25, 48, 60, H);
  crenels('x', -78.75, 48, 60, H);
  crenels('z', 59.75, -78.5, -67.5, H);
  crenels('z', 48.25, -78.5, -75.25, H);
  crenels('z', 48.25, -69.75, -67.5, H);
  // The stair turret on the west side: nine turns to the roof.
  run('z', 43.175, -72.5, 0, 5.5, H + 3.2, 0.45, K.stoneDark);
  run('x', -75.025, 45.7, 0, 4.6, H + 3.2, 0.45, K.stoneDark);
  wall('x', -69.975, 43.4, 48, 0, H + 3.2, 0.45, K.stoneDark, [door(46.35, 1.6, 2.9)]);
  wall('z', 48.225, -74.8, -70.2, H, 3.2, 0.45, K.stoneDark, [door(-71.85, 1.6, 2.9)]);
  winder(43.4, -74.8, 0, 9, 1);
  span(42.9, 48.5, H + 3.2, H + 3.5, -75.3, -69.7, K.stoneLight);
  b(45.7, H + 3.5, -72.5, 6.4, 6, 6.4, K.teal, { shape: 'cone' });
  b(45.7, H + 9.3, -72.5, 0.4, 0.4, 0.4, K.brass, { shape: 'sphere', ghost: true });
  b(47.15, 2.9, -69.72, 2.2, 0.9, 0.08, K.stoneLight, { ghost: true, shape: 'prismZ' });
  torch(45.2, 2.4, -69.75, 0, 1);
  for (let k = 0; k < 9; k++) {
    slit(42.95, k * TURN + 2.6, -72.5, -1, 0);
    torch(43.4, k * TURN + 2.4, -72.5, 1, 0, IN);
    if (k % 2 === 0) { lancet(54, k * TURN + 2, -67, 1.3, 2.4, 0, 1); lancet(60, k * TURN + 2, -73, 1.3, 2.4, 1, 0); lancet(54, k * TURN + 2, -79, 1.3, 2.4, 0, -1); }
  }
  // The pendulum hall: a brass bob on a wire from the floor above, swinging over a ring of sand.
  paving(49.5, 58.5, -77.5, -68.5, K.night);
  b(54, 0.05, -73, 6.4, 0.03, 6.4, C.sand, { ...ING, shape: 'cyl' });
  b(54, 0.08, -73, 5.6, 0.03, 5.6, K.night, { ...ING, shape: 'cyl' });
  b(55, 0.5, -73.6, 1.1, 1.1, 1.1, K.brass, { ...IN, shape: 'sphere' });
  b(55, 0.3, -73.6, 0.1, 0.3, 0.1, K.brass, { ...ING, shape: 'cone' });
  for (let i = 0; i < 12; i++) b(55 - i * 0.085, 1.6 + i * 3, -73.6 + i * 0.05, 0.05, 3.05, 0.05, K.iron, ING);
  for (let i = 0; i < 12; i++) b(54 + Math.cos(i * 0.5236) * 3, 0.1, -73 + Math.sin(i * 0.5236) * 3, 0.14, 0.3, 0.14, K.brass, { ...ING, shape: 'cyl' });
  for (const [x, z, nx, nz] of [[58.5, -73, -1, 0], [54, -77.5, 0, 1], [54, -68.5, 0, -1]] as const) {
    b(x + nx * 0.04, 1.2, z + nz * 0.04, nz ? 3.6 : 0.08, 2.6, nx ? 3.6 : 0.08, K.night, ING);
    for (let i = 0; i < 9; i++) b(x + nx * 0.09 + (nz ? r.range(-1.6, 1.6) : 0), 1.4 + r.range(0, 2.2), z + nz * 0.09 + (nx ? r.range(-1.6, 1.6) : 0), 0.1, 0.1, 0.1, K.glow, { ...INL, shape: 'sphere' });
    torch(x, 4.4, z, nx, nz, IN);
  }
  bench(57.4, 0, -76, 2.4, 'x');
  // The astronomy room: an orrery in the middle, star charts and desks round the walls, a painted sky overhead.
  b(54, RM + 0.01, -73, 7.6, 0.03, 7.6, K.night, { ...ING, shape: 'cyl' });
  b(54, RM, -73, 1.8, 0.5, 1.8, K.timber, { ...IN, shape: 'cyl' });
  b(54, RM + 0.5, -73, 0.3, 1.9, 0.3, K.brass, { ...IN, shape: 'cyl' });
  b(54, RM + 2.3, -73, 1.3, 1.3, 1.3, C.yellow, { ...INL, shape: 'sphere' });
  [[1.3, 0.32, K.copper], [1.9, 0.44, C.teal], [2.5, 0.38, C.red], [3.2, 0.8, C.tangerine], [3.8, 0.66, C.wallYellow], [2.2, 0.26, K.linen]].forEach(([rad, s, c], i) => {
    const a = i * 1.15 + 0.4, px = 54 + Math.cos(a) * rad!, pz = -73 + Math.sin(a) * rad!, py = RM + 2.95 - s! / 2 + (i % 2) * 0.25;
    b(px, py, pz, s!, s!, s!, c!, { ...ING, shape: 'sphere' });
    b((54 + px) / 2, RM + 2.9, (-73 + pz) / 2, Math.abs(px - 54) + 0.06, 0.05, Math.abs(pz + 73) + 0.06, K.brass, { ...ING, shape: 'round' });
    if (i === 3) b(px, py + s! / 2 - 0.04, pz, s! * 1.7, 0.04, s! * 1.7, K.brass, { ...ING, shape: 'cyl' });
  });
  for (const [x, z] of [[57.6, -76.6], [50.4, -76.6], [57.6, -69.4]] as const) {
    table(x, RM, z, 1.4, 1.4, IN, 0.9);
    b(x, RM + 0.9, z, 1, 0.04, 0.8, K.night, ING);
    b(x + 0.3, RM + 0.94, z, 0.14, 0.3, 0.14, K.brass, { ...ING, shape: 'cone' });
  }
  for (let i = 0; i < 30; i++) b(r.range(49.8, 58.2), RM + TURN - 0.36, r.range(-77.2, -68.8), 0.14, 0.05, 0.14, K.glow, { ...INL, shape: 'sphere' });
  for (const [x, z, nx, nz] of [[58.5, -73, -1, 0], [54, -77.5, 0, 1]] as const) {
    b(x + nx * 0.04, RM + 1.1, z + nz * 0.04, nz ? 3 : 0.08, 2, nx ? 3 : 0.08, K.linen, ING);
    b(x + nx * 0.08, RM + 1.6, z + nz * 0.08, nz ? 1.6 : 0.06, 1.2, nx ? 1.6 : 0.06, K.night, { ...ING, shape: 'sphere' });
  }
  torch(54, RM + 2.4, -68.5, 0, -1, IN);
  // The roof: the great telescope on its mount, and a mast carrying a brass armillary and the academy's pennant.
  b(55.4, H, -75, 1.8, 0.4, 1.8, K.stoneLight, CYL);
  b(55.4, H + 0.4, -75, 0.6, 1, 0.6, K.iron, CYL);
  for (const sz of [-1, 1]) b(55.4, H + 1.4, -75 + sz * 0.42, 0.3, 0.9, 0.12, K.iron, G);
  // The tube climbs to the east in overlapping lengths, widening to the lens.
  for (let i = 0; i < 9; i++) b(54.2 + i * 0.36, H + 1.15 + i * 0.3, -75, 0.6, 0.5 + i * 0.03, 0.5 + i * 0.03, i === 8 ? K.stoneLight : i % 4 === 3 ? K.copper : K.brass, { shape: 'round', ghost: i > 4 });
  b(54, H + 1.15, -75, 0.3, 0.3, 0.3, K.soot, { shape: 'round', ghost: true });
  b(57.3, H, -69.7, 0.5, 9.6, 0.5, K.timber, CYL);
  b(57.3, H + 9.6, -69.7, 2.6, 2.6, 2.6, K.brass, { shape: 'sphere', ghost: true });
  b(57.3, H + 9.85, -69.7, 2.1, 2.1, 2.1, K.night, { shape: 'sphere', ghost: true });
  b(57.3, H + 10.5, -69.7, 0.8, 0.8, 0.8, K.glow, { ...LIT, shape: 'sphere' });
  b(57.3, H + 10.86, -69.7, 3.2, 0.08, 3.2, K.brass, { shape: 'cyl', ghost: true });
  b(58.5, H + 6.6, -69.7, 2, 1.2, 0.06, C.violet, G);
  table(51, H, -76.4, 1.6, 1, {}, 0.9);
  b(51, H + 0.9, -76.4, 1.1, 0.04, 0.7, K.night, G);
  lantern(50.2, -68.4, H, 2.2);
  lantern(57.8, -77, H, 2.2);
}

// --- The wards -----------------------------------------------------------------------------------------------------------

/** One of the things that grow in the greenhouses; `kind` picks which. */
function plant(kind: number, x: number, y: number, z: number, r: Rng): void {
  const s = r.range(0.8, 1.2);
  if (kind === 0) { // a bulb that glows, on a fat stalk
    b(x, y, z, 0.2 * s, 0.9 * s, 0.2 * s, C.hedge, ING);
    b(x, y + 0.8 * s, z, 0.6 * s, 0.7 * s, 0.6 * s, r.pick([C.portal, C.pink, C.yellow]), { ...INL, shape: 'sphere' });
  } else if (kind === 1) { // a flower with an eye in it
    b(x, y, z, 0.12, 1.2 * s, 0.12, C.leaf, ING);
    b(x, y + 1.1 * s, z, 0.8 * s, 0.25, 0.8 * s, r.pick([C.violet, C.tangerine]), { ...ING, shape: 'cyl' });
    b(x, y + 1.25 * s, z, 0.4 * s, 0.3, 0.4 * s, C.white, { ...ING, shape: 'dome' });
    b(x, y + 1.42 * s, z, 0.16, 0.14, 0.16, C.black, { ...ING, shape: 'sphere' });
  } else if (kind === 2) { // a pod with teeth
    b(x, y, z, 0.9 * s, 0.9 * s, 0.9 * s, C.leafAlt, { ...IN, shape: 'sphere' });
    b(x, y + 0.75 * s, z, 0.8 * s, 0.5 * s, 0.8 * s, C.red, { ...ING, shape: 'dome' });
    for (let i = 0; i < 4; i++) b(x + Math.cos(i * 1.57) * 0.32 * s, y + 0.8 * s, z + Math.sin(i * 1.57) * 0.32 * s, 0.12, 0.25, 0.12, C.white, { ...ING, shape: 'cone' });
  } else if (kind === 3) { // a spiral of blue fronds
    for (let i = 0; i < 5; i++) b(x + Math.cos(i * 1.3) * 0.25, y + i * 0.3 * s, z + Math.sin(i * 1.3) * 0.25, 0.7 - i * 0.1, 0.3, 0.7 - i * 0.1, i % 2 ? C.teal : C.wallBlue, { ...ING, shape: 'cone' });
  } else { // a little tree of toadstools
    b(x, y, z, 0.22, 0.8 * s, 0.22, K.linen, ING);
    b(x, y + 0.7 * s, z, 0.9 * s, 0.4, 0.9 * s, r.pick([C.red, C.violet, C.tangerine]), { ...ING, shape: 'dome' });
    b(x + 0.4, y, z + 0.2, 0.14, 0.4, 0.14, K.linen, ING);
    b(x + 0.4, y + 0.35, z + 0.2, 0.45, 0.22, 0.45, C.pink, { ...ING, shape: 'dome' });
  }
}

/** A greenhouse from x0 to x1 about z = zc: stone footing, glass walls and roof, a door in the west end, two long beds. */
function greenhouse(x0: number, x1: number, zc: number, seed: number): void {
  const r = new Rng(seed), z0 = zc - 4, z1 = zc + 4, mid = (x0 + x1) / 2, len = x1 - x0;
  for (const z of [z0 + 0.15, z1 - 0.15]) {
    run('x', z, mid, 0, len, 0.8, 0.4, K.stone);
    run('x', z, mid, 0.8, len, 2.4, 0.16, C.glass);
    for (let u = x0; u <= x1 + 0.01; u += len / 6) b(u, 0.8, z, 0.14, 2.4, 0.22, K.linen, G);
  }
  run('z', x1 - 0.15, zc, 0, 7.4, 0.8, 0.4, K.stone);
  run('z', x1 - 0.15, zc, 0.8, 7.4, 2.4, 0.16, C.glass);
  wall('z', x0 + 0.15, z0 + 0.3, z1 - 0.3, 0, 3.2, 0.2, C.glass, [door(zc - 0.9, 1.8, 2.6)]);
  for (const s of [-1, 1]) b(x0 + 0.15, 0, zc + s * 1, 0.24, 2.7, 0.2, K.linen, G);
  b(mid, 3.2, zc, len + 0.3, 0.14, 8.3, K.linen, G);
  b(mid, 3.2, zc, len, 2.4, 8, C.glass, { shape: 'prismX' });
  b(mid, 5.55, zc, len + 0.2, 0.14, 0.24, K.linen, G);
  paving(x0 + 0.3, x1 - 0.3, z0 + 0.3, z1 - 0.3, K.flag);
  for (const s of [-1, 1]) {
    const z = zc + s * 2.7;
    run('x', z, mid + 0.6, 0, len - 3, 0.6, 1.9, K.timber, IN);
    run('x', z, mid + 0.6, 0.6, len - 3.2, 0.06, 1.7, C.woodDark, ING);
    for (let u = x0 + 2.8; u < x1 - 1.4; u += 1.25) plant(Math.floor(r.range(0, 5)), u, 0.62, z + r.range(-0.4, 0.4), r);
  }
  b(x1 - 1.3, 0, zc, 1.2, 0.9, 1.2, K.copper, { ...IN, shape: 'cyl' });
  b(x1 - 1.3, 0.9, zc, 1, 0.06, 1, C.water, { ...ING, shape: 'cyl' });
  for (const u of [x0 + len / 3, x0 + (2 * len) / 3]) {
    b(u, 2.6, zc, 0.04, 0.6, 0.04, K.iron, ING);
    b(u, 2.3, zc, 0.34, 0.4, 0.34, K.glow, { ...INL, shape: 'round' });
  }
}

/** The broom shed against the south wall: racks of school brooms, a bench for mending them. */
function broomShed(): void {
  wall('x', 11.65, 13, 25, 0, 3.2, 0.3, K.oak, [door(17.5, 3, 2.7)]);
  for (const x of [13.15, 24.85]) run('z', x, 14.25, 0, 5.5, 3.2, 0.3, K.oak);
  span(12.7, 25.3, 3.2, 3.45, 11.2, 17, K.timber);
  b(19, 3.45, 14.1, 12.6, 1.8, 5.8, K.teal, { shape: 'prismX' });
  paving(13.3, 24.7, 11.8, 17, K.plank);
  b(19, 2.75, 11.46, 2.2, 0.5, 0.08, K.plank, G);
  for (let i = 0; i < 3; i++) b(18.4 + i * 0.6, 2.85, 11.4, 0.3, 0.3, 0.04, K.soot, { ghost: true, shape: i === 1 ? 'cone' : 'box' });
  for (const x of [14.6, 23.4]) {
    run('z', x, 14.6, 1.5, 3.6, 0.12, 0.14, K.timber, IN);
    for (const z of [12.9, 16.3]) b(x, 0, z, 0.16, 1.6, 0.16, K.timber, IN);
    for (let i = 0; i < 5; i++) {
      b(x + (x < 19 ? 0.25 : -0.25), 0.4, 13.2 + i * 0.7, 0.07, 1.8, 0.07, K.oak, ING);
      b(x + (x < 19 ? 0.25 : -0.25), 0, 13.2 + i * 0.7, 0.26, 0.5, 0.26, i % 2 ? K.plank : C.autumn, { ...ING, shape: 'cone' });
    }
  }
  table(19, 0, 16.2, 3, 1, IN, 0.9);
  b(19, 0.9, 16.2, 1.9, 0.07, 0.07, K.oak, ING);
  b(20.2, 0.9, 16.2, 0.5, 0.26, 0.26, K.plank, { ...ING, shape: 'cone' });
  b(18, 0.9, 16.4, 0.3, 0.3, 0.3, K.copper, { ...ING, shape: 'cyl' });
  b(19, 2.5, 14.3, 0.04, 0.7, 0.04, K.iron, ING);
  b(19, 2.2, 14.3, 0.34, 0.4, 0.34, K.glow, { ...INL, shape: 'round' });
  for (const s of [-1, 1]) torch(19 + s * 2.2, 2.2, 11.5, 0, -1);
}

/** Everything else inside the walls: forecourt, greenhouses, the hedge maze, the graveyard, the drying yard, lamps and paths. */
function wards(): void {
  const r = new Rng(2323);
  // Forecourt: cobbles from the gate to the porch, sand paths to the wards.
  span(-10, 34, 0.01, 0.04, -18, 17, K.cobble, G);
  span(-2.6, 2.6, 0.04, 0.07, -3, 22, K.flag, G);
  span(-2, 3.6, 0.04, 0.07, -18, -3, K.flag, G);
  span(34, 56, 0.01, 0.04, -1.8, 1.8, C.sand, G);
  span(18, 23.5, 0.01, 0.04, -54, -18, C.sand, G);
  span(-56, 48, 0.01, 0.04, -60, -54.5, C.sand, G);
  broomShed();
  greenhouse(36, 54, 6, 77);
  greenhouse(36, 54, -6, 78);
  // The well, and the founder on her plinth: Old Mother Thistlewick, broom in hand.
  b(11, 0, -4, 2.4, 0.9, 2.4, K.stoneLight, CYL);
  b(11, 0.9, -4, 1.8, 0.04, 1.8, K.soot, { shape: 'cyl', ghost: true });
  for (const s of [-1, 1]) b(11 + s * 1.05, 0.9, -4, 0.18, 1.7, 0.18, K.timber, DT);
  b(11, 2.6, -4, 3, 0.9, 1.6, K.teal, { shape: 'prismZ', ghost: true });
  b(11, 1.9, -4, 0.3, 0.36, 0.3, K.oak, { ...DTG, shape: 'cyl' });
  b(22, 0, -8, 2.6, 1.6, 2.6, K.stoneLight);
  b(22, 1.6, -8, 1.1, 2.2, 0.9, K.stoneDark, { shape: 'cone' });
  b(22, 3.5, -8, 0.6, 0.6, 0.6, K.stoneDark, { shape: 'sphere', ghost: true });
  hat(22, 4, -8, K.stoneDark, G, 1.2);
  b(22.8, 1.6, -8, 0.1, 3.4, 0.1, K.stoneDark, G);
  b(22.8, 4.6, -8, 0.4, 0.8, 0.4, K.stoneDark, { ghost: true, shape: 'cone' });
  b(22, 0.5, -6.66, 1.6, 0.6, 0.06, K.brass, G);
  // Practice dummies by the east wall, in borrowed hats.
  for (let i = 0; i < 3; i++) {
    const x = 44 + i * 3.4, z = -15;
    b(x, 0, z, 0.2, 1.3, 0.2, K.timber, DT);
    b(x, 1, z, 0.75, 0.9, 0.5, K.linen, { detail: true, shape: 'round' });
    b(x, 1.9, z, 0.45, 0.45, 0.45, K.linen, { ...DTG, shape: 'sphere' });
    b(x, 1.5, z, 1.5, 0.12, 0.12, K.timber, DTG);
    hat(x, 2.3, z, CLOTH[i]!);
    b(x + 0.2, 1.2, z + 0.27, 0.3, 0.3, 0.04, C.red, { ...DTG, shape: 'sphere' });
  }
  // The hedge maze in the east ward: three rings of hedge round a sundial.
  const mx = 38, mz = -37;
  const hedge = (x0: number, x1: number, z0: number, z1: number): void => span(x0, x1, 0, 2.6, z0, z1, C.hedge, { shape: 'round' });
  for (const [k, gap] of [[12, 0], [8, 1], [4, 0]] as const) {
    // each ring has one gap, on alternate sides: south, north, south
    hedge(mx - k, mx - k + 1, mz - k + 1, mz + k - 1);
    hedge(mx + k - 1, mx + k, mz - k + 1, mz + k - 1);
    const open = gap ? mz - k : mz + k - 1, shut = gap ? mz + k - 1 : mz - k;
    hedge(mx - k, mx + k, shut, shut + 1);
    hedge(mx - k, mx - 1.2, open, open + 1);
    hedge(mx + 1.2, mx + k, open, open + 1);
  }
  b(mx, 0, mz, 1.2, 1, 1.2, K.stoneLight, CYL);
  b(mx, 1, mz, 1.5, 0.08, 1.5, K.brass, { shape: 'cyl', ghost: true });
  b(mx, 1.08, mz, 0.08, 0.5, 0.7, K.brass, { ghost: true, shape: 'prismX' });
  b(mx + 2, 0, mz + 1.6, 0.5, 0.5, 0.5, C.portal, { detail: true, glow: true, shape: 'sphere' });
  // The graveyard under the north wall: leaning stones, a tomb, a dead tree with a raven in it, two wisps.
  const gx0 = 20, gx1 = 38, gz0 = -71, gz1 = -60.5;
  for (const [x0, x1] of [[gx0, 27.6], [30.4, gx1]] as const) span(x0, x1, 0, 1, gz1 - 0.4, gz1, K.stoneDark);
  span(gx0, gx0 + 0.4, 0, 1, gz0, gz1, K.stoneDark);
  span(gx1 - 0.4, gx1, 0, 1, gz0, gz1, K.stoneDark);
  for (const x of [27.4, 30.6]) {
    b(x, 0, gz1 - 0.2, 0.6, 2.2, 0.6, K.stone);
    b(x, 2.2, gz1 - 0.2, 0.5, 0.5, 0.5, K.stoneLight, { shape: 'sphere', ghost: true });
  }
  span(gx0 + 0.4, gx1 - 0.4, 0.04, 0.07, gz0, gz1 - 0.4, C.grassDark, G);
  for (let i = 0; i < 12; i++) {
    const x = gx0 + 2 + (i % 6) * 2.9 + r.range(-0.3, 0.3), z = i < 6 ? -63.5 : -67.5;
    if (Math.abs(x - 29) < 1.2) continue;
    b(x, 0, z, 0.9, 1.1 + r.range(0, 0.5), 0.3, i % 3 ? K.stone : K.stoneDark, { shape: i % 2 ? 'round' : 'box' });
    b(x, 0.04, z + 0.9, 0.8, 0.12, 1.5, C.grass, { ghost: true, shape: 'round' });
  }
  b(34, 0, -69, 3, 2.2, 2.4, K.stone);
  b(34, 2.2, -69, 3.4, 1.2, 2.8, K.slate, { shape: 'prismX' });
  b(34, 0.2, -67.76, 1, 1.6, 0.08, K.soot, G);
  let dx = 23, dy = 0;
  for (const [ox, h, s] of [[0, 2, 0.7], [0.3, 1.4, 0.5], [-0.2, 1.2, 0.36]] as const) { dx += ox; b(dx, dy, -69.3, s, h + 0.1, s, K.timber, { shape: 'round' }); dy += h; }
  b(dx + 0.9, 3.3, -69.3, 1.8, 0.2, 0.2, K.timber, G);
  b(dx - 0.8, 3.9, -69, 1.5, 0.18, 0.18, K.timber, G);
  raven(dx + 1.5, 3.5, -69.3, 0, 1);
  for (const [x, z] of [[26, -65.5], [36, -64]] as const) b(x, 1.2, z, 0.4, 0.5, 0.4, C.portalCore, { ...DTL, shape: 'sphere' });
  // The drying yard in the north-west: robes on a line, a wood pile, a handcart.
  for (const x of [-40, -30]) b(x, 0, -58, 0.2, 2.8, 0.2, K.timber, { detail: true, shape: 'cyl' });
  b(-35, 2.7, -58, 10, 0.04, 0.04, K.linen, DTG);
  for (let i = 0; i < 5; i++) {
    b(-38.6 + i * 1.8, 1.3, -58, 1, 1.4, 0.1, i % 2 ? C.violet : K.night, DT);
    b(-38.6 + i * 1.8, 0.8, -58, 1.3, 0.6, 0.1, i % 2 ? C.violet : K.night, { detail: true, shape: 'prismZ' });
  }
  for (let i = 0; i < 6; i++) b(-24 + (i % 3) * 0.75, Math.floor(i / 3) * 0.6, -73.5, 0.7, 0.6, 2, i % 2 ? K.oak : K.timber, { detail: true, shape: 'round' });
  b(-18, 0.5, -72.5, 1.6, 0.6, 2.4, K.plank, DT);
  for (const s of [-1, 1]) b(-18 + s * 0.9, 0, -72.5, 0.14, 1, 1, K.timber, { detail: true, shape: 'round' });
  for (let i = 0; i < 3; i++) barrel(-15.5, 0, -74 + i * 1, DT);
  // Lamps along the paths.
  for (const [x, z] of [[5.2, 6.3], [-5.2, 6.3], [4.6, -15.5], [14, -15.5], [30, -15.5], [33.6, 2.6], [33.6, -2.6], [24.6, -21], [24.4, -52], [18.6, -36], [14, -56.5], [-9, -56.5], [-20, -56.5], [-44, -62.5], [42, -57], [46, -64], [-13.5, -59.2], [13.5, -59.2], [55, -18], [29, 13]] as const) lantern(x, z);
}

// --- The academy as data -------------------------------------------------------------------------------------------------

/** Castle frame to world. */
const wx = (x: number): number => OX + x, wz = (z: number): number => OZ + z;
const fly = (pts: readonly (readonly [number, number, number])[]): [number, number, number][] => pts.map(([x, y, z]): [number, number, number] => [wx(x), TOP + y, wz(z)]);

export const CASTLE: CastleData = {
  name: 'Thistlewick Academy',
  // In the forecourt, a few steps inside the gate, looking north to the keep.
  arrive: { x: wx(0), y: TOP, z: wz(5), yaw: Math.PI },
  // In at the gate, through the cloister past the fountain, out by the north arch, along under the keep, back down the
  // east ward past the maze and home between the greenhouses and the broom shed.
  walk: ([[0, 5], [0.5, -4], [3, -12], [3, -20.6], [3, -27], [0, -34], [-3.3, -44], [-3.3, -51.5], [-3.3, -57.2], [8, -57.2], [20.8, -57.2], [20.8, -45], [20.8, -30], [20.8, -20], [28, -13], [31, -1], [31, 8.5], [18, 8], [9, 3]] as const).map(([x, z]): [number, number] => [wx(x), wz(z)]),
  flight: [
    // Round the outside of the walls, high, past every tower.
    fly([[0, 40, 46], [56, 43, 40], [82, 47, -20], [80, 52, -74], [52, 58, -100], [0, 50, -104], [-56, 46, -98], [-80, 44, -50], [-84, 42, 14], [-54, 40, 50]]),
    // Low over the wards: along the east wall, round over the graveyard, down into the cloister and out over the forecourt.
    fly([[24, 14, 2], [46, 15, -14], [48, 15, -44], [26, 16, -57], [-8, 12, -46], [-14, 10.5, -30], [2, 13, -22], [9, 14, -8]]),
    // The course of rings below the flying field.
    COURSE.map(([x, y, z]): [number, number, number] => [x, y, z]),
  ],
  brooms: [
    { x: wx(19), y: TOP, z: wz(9.4), yaw: Math.PI },
    { x: wx(-12), y: TOP, z: wz(-30), yaw: Math.PI / 2 },
    { x: wx(52.5), y: TOP + 9 * TURN, z: wz(-70.2), yaw: Math.PI / 2 },
    { x: FIELD.x1 - 8.5, y: FIELD.y, z: FIELD.z0 + 9, yaw: -Math.PI / 2 },
    { x: FIELD.x1 - 5, y: FIELD.y, z: (FIELD.z0 + FIELD.z1) / 2 + 1.5, yaw: -Math.PI / 2 },
    { x: wx(-5.6), y: TOP, z: wz(62), yaw: Math.PI },
  ],
  rings: RINGS,
  places: [
    { name: 'Thistlewick Academy', x: wx(0), z: wz(5), y: TOP },
    { name: 'Great Hall', x: wx(-21), z: wz(3.3), y: TOP },
    { name: 'Flying Field', x: FIELD.x1 - 14, z: (FIELD.z0 + FIELD.z1) / 2 + 1.5, y: FIELD.y },
    { name: 'Astronomy Tower', x: wx(53), z: wz(-71.5), y: TOP + 9 * TURN },
  ],
  hangouts: [
    { x: wx(6), z: wz(-1), alien: false }, { x: wx(-8), z: wz(-28), alien: false }, { x: wx(1), z: wz(-41), alien: true },
    { x: wx(26), z: wz(-4), alien: false }, { x: wx(21), z: wz(-56), alien: false }, { x: wx(-4), z: wz(63), alien: true },
    { x: FIELD.x1 - 16, z: FIELD.z0 + 12, alien: false }, { x: wx(30), z: wz(12), alien: false },
  ],
};

/** Every block of the academy and its mountain, in world coordinates. */
export function buildCastle(): Block[] {
  out = [];
  road();
  wilds();
  flyingField();
  tarn();
  gateRock();
  bridge();
  gatehouse();
  walls();
  greatHall();
  entranceHall();
  clockTower();
  kitchens();
  library();
  cloister();
  keep();
  dormitory();
  astronomy();
  wards();
  const done = out;
  out = [];
  return done;
}
