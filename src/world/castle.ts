import { Rng } from '../core/rng';
import { box, onFloor, type Block } from './blocks';
import { lamp, pine, type Place, type Spot } from './kit';
import { C } from './palette';
import { CRAG, CRAG_ROAD, FIELD, TARN, groundHeight } from './terrain';

/**
 * Thistlewick Academy, the school of wizardry on the crag north of town.
 *
 * Everything is laid out in the crag's own frame: x east and z south of the summit's centre, y above the summit plateau.
 * The road zigzags up the south face to a rock cut off by a ravine; a long bridge crosses to the gatehouse in the south
 * wall. Inside, west of the gate, the refectory stands on the ravine's edge with the kitchens, the entrance hall (under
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
  /** More ways to walk, indoors and on the walls: each with its own height, see CastleRoute. */
  routes: CastleRoute[];
  /** Seats for whoever is not in a lesson: diners in the refectory, readers, loungers, the assembly. `name` says where; `y` is the seat top. */
  seats: Spot[];
  /** Where somebody stands at work (cook, guard, matron, gardener): `name` is the job, `y` the floor. */
  posts: Spot[];
  /** Lessons: a teacher's place and the pupils' seats (or standing places, where the class works on its feet). */
  classes: CastleClass[];
  /** Hidden corners worth a small reward: floor spots, clear to stand on. */
  secrets: { name: string; x: number; y: number; z: number }[];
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
  for (const s of [-1, 1]) b(x + (long ? s * (w / 2 - 0.45) : 0), y, z + (long ? 0 : s * (d / 2 - 0.45)), long ? 0.25 : w * 0.7, h - 0.12, long ? d * 0.7 : 0.25, K.timber, extra);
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
 * Stonework for a stretch of curtain wall, both faces, so the wall is masonry from close by and not one grey slab: a darker
 * battered plinth, a pale string course, a pilaster every bay and a scatter of odd stones. All drawn only (nothing stands
 * more than a hand proud of the wall); the stones are small clutter, seen from near.
 */
function dress(axis: 'x' | 'z', at: number, a: number, e: number, outer: number): void {
  const mid = (a + e) / 2, len = e - a;
  for (const s of [-1, 1]) {
    const out_ = s === outer, top = out_ ? WALL_H - 0.5 : WALL_H;
    run(axis, at + s * 1.56, mid, 0, len, 0.9, 0.12, K.stoneDark, G);
    run(axis, at + s * 1.54, mid, 0.9, len, 0.14, 0.08, K.stoneLight, DTG);
    run(axis, at + s * 1.53, mid, 3.3, len, 0.22, 0.06, K.stoneLight, DTG);
    const bays = Math.max(1, Math.round(len / 8.5)), bay = len / bays;
    for (let i = 0; i <= bays; i++) {
      const u = a + i * bay;
      if (i > 0 && i < bays) {
        run(axis, at + s * 1.57, u + 0.75, 0, 0.9, top, 0.14, K.stone, DTG);
        run(axis, at + s * 1.6, u + 0.75, 0, 1.1, 1.3, 0.2, K.stoneDark, DTG);
      }
      if (i === bays) break;
      // Odd stones: the same ones every time, placed by where the bay is.
      for (let k = 0; k < 3; k++) {
        const h1 = Math.sin((at * 13.7 + u * 7.3 + k * 31.1 + s * 5.5) * 12.9898) * 43758.5453, r1 = h1 - Math.floor(h1);
        const h2 = Math.sin((at * 3.1 + u * 17.9 + k * 11.3 + s * 2.5) * 78.233) * 12543.123, r2 = h2 - Math.floor(h2);
        const y = k < 2 ? 1.2 + r2 * 1.7 : 3.8 + r2 * (top - 5.2), w = 0.7 + r1 * 0.9;
        const x = u + 1.6 + r1 * (bay - 3.2 - w) + w / 2;
        if (out_ && y > 3.9 && y < 6.3) continue;
        run(axis, at + s * 1.515, x, y, w, 0.42, 0.03, r2 > 0.5 ? K.stoneLight : K.stoneDark, DTG);
      }
    }
  }
}
/**
 * A stretch of curtain wall, three metres thick, with battlements on the side `outer` (1 or -1 across the wall line) and a
 * rail on the other, broken at `gaps` where stairs and corner platforms meet the wall-walk.
 */
function curtain(axis: 'x' | 'z', at: number, a: number, e: number, outer: number, gaps: [number, number][] = [], open: [number, number][] = [], arches: [number, number][] = []): void {
  // The body, whole except where a gate passes under it.
  let from = a;
  for (const [g0, g1] of [...arches.sort((p, q) => p[0] - q[0]), [e, e] as [number, number]]) {
    if (g0 - from > 0.01) run(axis, at, (from + g0) / 2, -5, g0 - from, WALL_H + 5, 3, K.stone);
    if (g0 - from > 2) dress(axis, at, from, g0, outer);
    if (g1 - g0 > 0.01) run(axis, at, (g0 + g1) / 2, 4.4, g1 - g0, WALL_H - 4.4, 3, K.stone);
    from = g1;
  }
  // Battlements on the outer side, except along `open` (where a terrace or another walk meets this one).
  from = a;
  for (const [g0, g1] of [...open.sort((p, q) => p[0] - q[0]), [e, e] as [number, number]]) {
    if (g0 - from > 0.2) {
      crenels(axis, at + outer * 1.25, from, g0, WALL_H);
      run(axis, at + outer * 1.53, (from + g0) / 2, WALL_H - 0.5, g0 - from, 0.4, 0.1, K.stoneLight, G);
      for (let u = from + 5; u < g0 - 3; u += 8.5) run(axis, at + outer * 1.52, u, 4.4, 0.35, 1.7, 0.06, K.soot, DTG);
    }
    from = g1;
  }
  from = a;
  for (const [g0, g1] of [...gaps.sort((p, q) => p[0] - q[0]), [e, e] as [number, number]]) {
    if (g0 - from > 0.2) run(axis, at - outer * 1.36, (from + g0) / 2, WALL_H, g0 - from, 0.9, 0.28, K.stoneLight);
    from = g1;
  }
}

/** Stone stairs up the inside of a wall to its walk: 23 steps from (x, z) along dx, and a landing at the top. */
function wallStair(x: number, z: number, dx: number): void {
  flight(x, z, 0, dx, 0, 23, 1.8, WALL_H / 23, 0.6, K.stone);
  b(x + dx * (23 * 0.6 + 0.7), 0, z, 1.4, WALL_H, 1.8, K.stone);
}

/** The curtain walls, their towers, the stairs to the wall-walks and the raven loft. */
function walls(): void {
  curtain('x', 18.5, 10, 53.5, 1, [[39.8, 42.2], [50, 53.5]]);
  curtain('z', 57.5, -67, 14.5, 1, [[11.5, 14.5]], [[-31.6, -29.5]], [[-56, -52]]);
  curtain('x', -76.5, 12, 48, -1, [[24.8, 26.8], [42.8, 48]], [[12, 48]]);
  curtain('x', -76.5, -46, -28, -1, [[-30.8, -28]], [[-46, -28]]);
  curtain('x', -76.5, -18, -12, -1, [], [[-18, -12]]);
  curtain('z', -57.5, -66, 18.5, -1, [], [[-31.6, -29.5]], [[-62, -58]]);
  for (const [x, z] of [[57.5, -54], [-57.5, -60]] as const) for (const s of [-1, 1]) {
    b(x + s * 1.54, 3.2, z, 0.08, 1.2, 4.6, K.stoneLight, { ghost: true, shape: 'prismX' });
    for (const t of [-1, 1]) torch(x + s * 1.5, 2.4, z + t * 2.7, s, 0, DT);
  }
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

/** The refectory, along the ravine west of the gate: round tables in two files under iron chandeliers, the staff's table on a dais. */
function refectory(): void {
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
  // On the east wall, facing the top table: the academy's great tapestry, a thistle under a crescent moon.
  for (const [off, y, hh, dd, color, shape] of [[0.03, 3.2, 8.4, 7.4, K.brass, 'box'], [0.06, 3.5, 7.8, 6.8, C.violet, 'box'], [0.09, 4.2, 3.2, 0.3, C.lime, 'box'], [0.1, 6.6, 2.4, 2.6, C.leafAlt, 'sphere'], [0.12, 8.4, 1.6, 2.2, C.pink, 'dome'], [0.1, 5, 0.6, 1.6, C.lime, 'sphere'], [0.1, 9.6, 1.3, 1.3, K.linen, 'sphere']] as const) {
    b(-11 - off, y, shape === 'sphere' && hh < 1 ? 9.4 : hh === 1.3 ? 12.4 : 10.25, 0.06, hh, dd, color, { ...ING, shape });
  }
  b(-11.13, 9.75, 12.75, 0.06, 1.1, 1.1, C.violet, { ...ING, shape: 'sphere' });
  for (const z of [5, 15.5]) torch(-11, 3, z, -1, 0, IN);
  // The dais, the top table and the staff's chairs; the head's is the tall one.
  span(-55, -49.5, 0, 0.4, 2, 18.5, K.stoneLight, IN);
  table(-52.1, 0.4, 10.25, 1.3, 9.6);
  for (let i = 0; i < 5; i++) {
    chair(-53.7, 0.4, 10.25 + (i - 2) * 1.9, -1, 0, IN, i === 2 ? 2.1 : 1.2, i === 2 ? C.violet : K.timber);
    sit('Top table', -53.7, 0.9, 10.25 + (i - 2) * 1.9, 1, 0);
  }
  for (let i = 0; i < 5; i++) b(-52.1, 1.2, 10.25 + (i - 2) * 1.9, 0.36, 0.04, 0.36, K.brass, { ...ING, shape: 'cyl' });
  b(-49, 0, 10.25, 0.7, 1.3, 0.7, K.brass, { ...IN, shape: 'cone' });
  b(-49, 1.3, 10.25, 0.9, 0.1, 0.7, K.timber, ING);
  // Two files of round tables, six stools to each, laid for a meal: a plate and a mug at every place, a tureen, bread and
  // fruit in the middle, a lamp. (Stools and tables are solid; the settings are trim.)
  for (const z of [5.9, 14.6]) for (let t = 0; t < 5; t++) {
    const x = -44.6 + t * 7.4;
    b(x, 0, z, 0.5, 0.7, 0.5, K.timber, { ...IN, shape: 'cyl' });
    b(x, 0.7, z, 2.7, 0.1, 2.7, K.oak, { ...IN, shape: 'cyl' });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + (t % 2 ? 0.52 : 0), ux = Math.sin(a), uz = Math.cos(a);
      b(x + ux * 1.85, 0, z + uz * 1.85, 0.44, 0.5, 0.44, K.plank, { ...IN, shape: 'cyl' });
      sit('Refectory', x + ux * 1.85, 0.5, z + uz * 1.85, -ux, -uz);
      b(x + ux * 0.95, 0.8, z + uz * 0.95, 0.34, 0.03, 0.34, K.linen, { ...ING, shape: 'cyl' });
      b(x + ux * 0.95 + uz * 0.28, 0.8, z + uz * 0.95 - ux * 0.28, 0.1, 0.14, 0.1, k % 2 ? K.brass : K.stoneLight, { ...ING, shape: 'cyl' });
      if (k % 3 === 0) b(x + ux * 0.95, 0.83, z + uz * 0.95, 0.18, 0.1, 0.18, r.pick([C.tangerine, C.red, C.lime, K.ember]), { ...ING, shape: 'sphere' });
    }
    b(x, 0.8, z, 0.6, 0.3, 0.6, K.brass, { ...ING, shape: 'cyl' });
    b(x, 1.1, z, 0.66, 0.12, 0.66, K.brass, { ...ING, shape: 'dome' });
    b(x + 0.5, 0.8, z + 0.2, 0.5, 0.16, 0.24, 0xc99a5a, { ...ING, shape: 'round' });
    b(x - 0.45, 0.8, z - 0.3, 0.3, 0.2, 0.3, r.pick([C.tangerine, C.lime, C.pink]), { ...ING, shape: 'sphere' });
    b(x - 0.1, 0.8, z + 0.5, 0.1, 0.3, 0.1, K.brass, ING);
    b(x - 0.1, 1.1, z + 0.5, 0.14, 0.18, 0.14, K.ember, { ...INL, shape: 'sphere' });
  }
  // The serving table down the middle aisle: pots, loaves and a stack of bowls.
  for (const x of [-38, -24]) {
    table(x, 0, 10.25, 5, 1.1);
    for (let k = 0; k < 4; k++) b(x - 1.8 + k * 1.2, 0.8, 10.25, 0.5, k % 2 ? 0.34 : 0.22, 0.5, k % 2 ? K.iron : 0xc99a5a, { ...ING, shape: k % 2 ? 'cyl' : 'round' });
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
  // Light: eight iron chandeliers hung from the trusses, one over every pair of tables.
  for (const z of [5.9, 14.6]) for (let t = 0; t < 4; t++) chandelier(-41 + t * 7.4, 13.3, z, 1.5, 5.4, 10);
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

/** The entrance hall, between the refectory and the cloister: a grand stair up to a gallery on three sides. */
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

/** The kitchens, behind the refectory's service door. */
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
  // A second table for the baking, beams hung with hams, herbs and strings of onions, the dresser of plates, the block.
  table(-42, 0, -3.6, 7, 1.4, IN, 0.9);
  for (let i = 0; i < 5; i++) b(-44.6 + i * 1.3, 0.9, -3.6 + (i % 2) * 0.3 - 0.15, 0.7, 0.3, 0.45, i % 2 ? C.wallYellow : K.oak, { ...ING, shape: 'round' });
  b(-39.2, 0.9, -3.5, 0.8, 0.16, 0.8, K.linen, { ...ING, shape: 'cyl' });
  b(-39.2, 1.06, -3.5, 0.7, 0.3, 0.7, C.autumn, { ...ING, shape: 'dome' });
  candles(-45.2, 0.9, -8.9, 3);
  candles(-41, 0.9, -8.2, 2);
  for (const z of [-14, -8.5, -3]) b(-44, 5.2, z, 22, 0.4, 0.4, K.timber, ING);
  for (let i = 0; i < 9; i++) {
    const x = -52 + i * 2.1, z = [-14, -3, -14, -3, -14, -3, -14, -3, -14][i]!, kind = i % 3;
    b(x, 4.5, z, 0.04, 0.7, 0.04, K.iron, ING);
    if (kind === 0) b(x, 3.7, z, 0.5, 0.9, 0.4, C.rust, { ...ING, shape: 'round' });
    else if (kind === 1) for (let k = 0; k < 4; k++) b(x, 4.3 - k * 0.3, z, 0.26, 0.26, 0.26, k % 2 ? K.linen : C.autumn, { ...ING, shape: 'sphere' });
    else b(x, 3.8, z, 0.5, 0.8, 0.5, C.hedge, { ...ING, shape: 'cone' });
  }
  run('z', -54.75, -14.5, 0, 4.4, 2.8, 0.5, K.timber, IN);
  for (let i = 0; i < 12; i++) b(-54.45, 0.7 + Math.floor(i / 4) * 0.75, -16.2 + (i % 4) * 1.1, 0.08, 0.5, 0.5, i % 3 ? K.linen : C.wallBlue, { ...ING, shape: 'sphere' });
  b(-37.2, 0, -14, 1, 0.85, 1, K.oak, IN);
  b(-37.2, 0.85, -14.1, 0.5, 0.2, 0.3, C.roofRed, { ...ING, shape: 'round' });
  b(-36.9, 0.85, -13.8, 0.08, 0.3, 0.36, C.metal, ING);
  for (const [x, z] of [[-39.4, -16.9], [-38.5, -17.1], [-39, -16]] as const) b(x, 0, z, 0.8, 0.9, 0.8, K.linen, { ...IN, shape: 'sphere' });
  cat(-52.6, 0, -5.4, C.tangerine, -1);
  b(-49.5, 0, -1.2, 1.4, 0.5, 0.9, K.plank, IN);
  for (let i = 0; i < 5; i++) b(-50 + (i % 3) * 0.45, 0.5 + Math.floor(i / 3) * 0.2, -1.2 + (i % 2) * 0.2, 0.34, 0.3, 0.34, i % 2 ? C.lime : C.red, { ...ING, shape: 'sphere' });
  post('Cook', -42, 0, -5.4, 0, 1);
  post('Scullion', -38.6, 0, -14, 1, 0);
  for (const x of [-46.5, -41.5]) post('Cook', x, 0, -10.4, 0, 1);
  post('Cook', -50, 0, -15.6, 0, -1);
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
    for (const s of [-1, 1]) for (const dx of [-0.9, 0.9]) {
      chair(x + dx, 0, -28 + s * 1.15, 0, s);
      sit('Library', x + dx, 0.5, -28 + s * 1.15, 0, -s);
    }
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
  for (const [x, z, ax] of [[-14, -26, 'x'], [8, -26, 'x'], [-14, -46.5, 'x'], [-19, -40, 'z']] as const) {
    bench(x, 0, z, 2.4, ax, DT, K.stoneLight);
    for (const u of [-0.6, 0.6]) sit('Cloister', x + (ax === 'x' ? u : 0), 0.5, z + (ax === 'x' ? 0 : u), ax === 'x' ? 0 : 1, ax === 'x' ? (z > -36 ? -1 : 1) : 0, false);
  }
  for (const [x, z] of [[-20.5, -24.5], [11, -24.5], [-20.5, -47.5], [11, -47.5]] as const) lantern(x, z);
  for (const [x, z, nx, nz] of [[-26, -30, 1, 0], [-26, -44, 1, 0], [16.5, -27, -1, 0], [16.5, -46, -1, 0], [-12, -53, 0, 1], [8, -53, 0, 1], [-4, -19, 0, -1], [10, -19, 0, -1]] as const) torch(x, 2.4, z, nx, nz, DT);
}

/** Jars on a wall case: rows of glowing things in glass. */
function jars(axis: 'x' | 'z', at: number, a: number, e: number, y: number, face: number, r: Rng): void {
  run(axis, at, (a + e) / 2, y, e - a, 3.4, 0.6, K.timber, IN);
  for (let row = 0; row < 3; row++) for (let u = a + 0.5; u < e - 0.2; u += 0.9) run(axis, at + face * 0.34, u, y + 0.5 + row * 1, 0.34, 0.5, 0.1, r.pick(BREW), { ...INL, shape: 'round' });
}

/** The keep on the north wall: the soup school at the bottom, classrooms above, the staff room, and the provost's study at the top. */
function keep(): void {
  const r = new Rng(6606);
  wall('x', -61, -12, 12, 0, 24, 2, K.stone, [door(-1.5, 3, 3.6)]);
  wall('x', -83, -12, 12, -4, 28, 2, K.stone, [door(7.1, 1.8, 2.9, 4)]);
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
  crenels('x', -83.75, -12, -3, 24);
  crenels('x', -83.75, 3, 12, 24);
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
  // Ground floor: the soup school's kitchen-classroom, cut into the rock under the keep.
  cauldron(0, 0, -73, 1.5, C.lime);
  beginClass('Applied Soup', 0, 0, -80.3, 0, 1);
  for (const x of [-6.5, 6.5]) for (const z of [-79, -74, -69.5]) {
    table(x, 0, z, 3.2, 1.2, IN, 0.9, K.timber);
    post('Applied Soup', x, 0, z + 1.15, 0, -1);
    cauldron(x - Math.sign(x) * 2.6, 0, z, 0.55, r.pick(BREW));
    b(x - 0.8, 0.9, z, 0.2, 0.4, 0.2, r.pick(BREW), { ...INL, shape: 'cyl' });
    b(x + 0.6, 0.9, z + 0.2, 0.5, 0.08, 0.36, r.pick(BOOKS), ING);
    b(x + 0.1, 0.9, z - 0.3, 0.3, 0.2, 0.3, K.stoneLight, { ...ING, shape: 'dome' });
  }
  endClass();
  jars('z', -9.7, -81, -64, 0, 1, r);
  jars('x', -81.7, -7, 4, 0, 1, r);
  torch(6.6, 2.4, -82, 0, 1, IN);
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
  beginClass('Dates and Disasters', -8.9, y, -72, 1, 0);
  for (const x of [-3, 1, 5]) for (const z of [-78.5, -74, -69.5]) {
    table(x, y, z, 1.2, 2.6);
    bench(x + 1.05, y, z, 2.4, 'z');
    for (const u of [-0.6, 0.6]) sit('Dates and Disasters', x + 1.05, y + 0.5, z + u, -1, 0);
    b(x, y + 1.9 + ((x + z) % 3) * 0.25, z, 0.5, 0.3, 0.5, r.pick(CLOTH), { ...ING, shape: 'prismX' });
  }
  endClass();
  bookcase(r, -3, y, -81.6, 8, 'x', 3.4, 0.7, 1);
  // Second floor: the crystal room, low tables and cushions under a painted night sky.
  y = 2 * TURN;
  b(-2.5, y + 0.01, -72, 14, 0.03, 14, K.night, { ...ING, shape: 'cyl' });
  beginClass('Guesswork', 3, y, -67.8, -1, 0);
  for (const [x, z] of [[-5.5, -77], [1, -78], [-6, -70], [0, -71.5], [6, -76], [-1, -65]] as const) {
    b(x, y, z, 1.3, 0.6, 1.3, K.timber, { ...IN, shape: 'cyl' });
    b(x, y + 0.6, z, 1.4, 0.06, 1.4, C.violet, { ...ING, shape: 'cyl' });
    b(x, y + 0.66, z, 0.3, 0.12, 0.3, K.brass, { ...ING, shape: 'cyl' });
    b(x, y + 0.74, z, 0.6, 0.6, 0.6, r.pick([C.portalCore, C.wallBlue, C.pink]), { ...INL, shape: 'sphere' });
    for (const [dx, dz] of [[1.25, 0.3], [-1.2, 0.5], [0.2, -1.3]] as const) {
      b(x + dx, y, z + dz, 0.8, 0.5, 0.8, r.pick(CLOTH), { ...IN, shape: 'round' });
      sit('Guesswork', x + dx, y + 0.5, z + dz, 3 - (x + dx), -67.8 - (z + dz));
    }
  }
  endClass();
  for (let i = 0; i < 26; i++) b(r.range(-9.5, 9.5), y + TURN - 0.36, r.range(-81.5, -67.5), 0.14, 0.05, 0.14, K.glow, { ...INL, shape: 'sphere' });
  for (const z of [-80, -64]) b(-9.9, y + 0.4, z, 0.1, 3.6, 2.2, C.violet, ING);
  // Third floor: the staff room.
  y = 3 * TURN;
  hearth(-10, y, -72, 1, 0, 4.4, TURN - 0.3);
  b(-5.5, y + 0.01, -72, 6, 0.03, 7, C.roofRed, { ...ING, shape: 'round' });
  for (const [x, z, nx, nz, c] of [[-6.2, -75.2, 0, -1, C.teal], [-6.2, -68.8, 0, 1, C.violet], [-3.4, -73.2, 1, 0, C.tangerine], [-3.4, -70.6, 1, 0, C.pink]] as const) { armchair(x, y, z, nx, nz, c); sit('Staff room', x, y + 0.55, z, -nx, -nz); }
  b(-6, y, -72, 1, 0.5, 1, K.timber, { ...IN, shape: 'cyl' });
  b(-6, y + 0.5, -72, 0.4, 0.3, 0.4, K.linen, { ...ING, shape: 'dome' });
  table(4, y, -77, 1.5, 6);
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) chair(4 + s * 1.2, y, -79 + i * 2, s, 0);
  for (let i = 0; i < 3; i++) b(4, y + 0.8, -79 + i * 2, 0.5, 0.06, 0.4, K.linen, ING);
  bookcase(r, -2, y, -81.6, 8, 'x', 3.6, 0.7, 1);
  b(0, y + 1.2, -62.04, 3, 1.6, 0.08, K.oak, ING);
  for (let i = 0; i < 6; i++) b(-1 + (i % 3), y + 1.4 + Math.floor(i / 3) * 0.7, -62.1, 0.7, 0.5, 0.04, i % 2 ? K.linen : C.pink, ING);
  // Top floor: the provost's study.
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

/** The dormitory tower in the north-west corner: a snug, then three floors of four-poster beds. */
function dormitory(): void {
  const r = new Rng(7373), H = 4 * TURN;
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
  // The snug: a fire, fat chairs, a game board left mid-game, the notice board.
  hearth(-58.5, 0, -74.5, 1, 0, 3.8, TURN - 0.3);
  b(-55, 0.01, -74.5, 4.4, 0.03, 5, C.roofRed, { ...ING, shape: 'round' });
  for (const [x, z, nx, nz, c] of [[-55.2, -76.6, 0, -1, C.violet], [-55.2, -72.4, 0, 1, C.teal], [-53.6, -74.5, 1, 0, C.tangerine]] as const) {
    armchair(x, 0, z, nx, nz, c);
    sit('Dormitory snug', x, 0.55, z, -nx, -nz);
  }
  table(-50, 0, -76.5, 2, 2, IN, 0.75);
  b(-50, 0.75, -76.5, 1.2, 0.05, 1.2, K.soot, ING);
  for (let i = 0; i < 6; i++) b(-50.4 + (i % 3) * 0.4, 0.8, -76.7 + Math.floor(i / 3) * 0.4, 0.14, 0.2 + (i % 2) * 0.1, 0.14, i % 2 ? K.linen : C.violet, { ...ING, shape: 'cone' });
  for (const [x, z, nx, nz] of [[-50, -78, 0, -1], [-48.4, -76.5, 1, 0]] as const) chair(x, 0, z, nx, nz);
  b(-56, 1.2, -67.54, 2.4, 1.4, 0.08, K.oak, ING);
  for (let i = 0; i < 4; i++) b(-56.8 + i * 0.55, 1.5 + (i % 2) * 0.4, -67.6, 0.4, 0.5, 0.04, i % 2 ? C.yellow : K.linen, ING);
  // And what makes it a room: shelves of well-thumbed books, candles on the mantel, a clock, cushions by the fire, a cat.
  bookcase(r, -55.2, 0, -78.1, 5, 'x', 3.2, 0.7, 1);
  candles(-58.1, TURN - 2.7, -75.6, 3);
  candles(-58.1, TURN - 2.7, -73.4, 2);
  tapestry(-47.5, 1.4, -75.5, -1, 0, 3, 2.4, 3);
  banner(-56.5, TURN - 0.5, -68.2, 'x', 1.2, 2, 1);
  chandelier(-54.5, TURN - 0.3, -73.5, 1, 0.9, 6);
  for (const [x, z, c] of [[-56.9, -70.2, C.pink], [-55.2, -69.4, C.lime]] as const) {
    b(x, 0, z, 0.9, 0.3, 0.9, c, { ...IN, shape: 'round' });
    sit('Dormitory snug', x, 0.3, z, x < -56 ? 0.3 : -0.2, -1);
  }
  cat(-54.6, 0.04, -74.9, K.soot, -1);
  trunk(-48.2, 0, -73.6, 'z');
  bookPile(r, -48.2, 0.58, -73.6, 4);
  bookPile(r, -57.6, 0, -71.6, 6);
  b(-53.9, 0, -77.4, 0.6, 0.6, 0.6, K.timber, { ...IN, shape: 'cyl' });
  b(-53.9, 0.6, -77.4, 0.3, 0.4, 0.3, K.glow, { ...INL, shape: 'round' });
  b(-47.56, 2.6, -77.6, 0.08, 0.8, 0.8, K.linen, { ...ING, shape: 'sphere' });
  b(-47.6, 2.5, -77.6, 0.06, 1, 1, K.timber, { ...ING, shape: 'sphere' });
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
  // Small telescopes on tripods at the windows, a celestial globe, rolled charts in a tub, cushions for the long nights.
  for (const [x, z, nx, nz] of [[50.3, -70.4, -1, 0], [57.7, -73.2, 1, 0], [53.2, -77, 0, -1]] as const) {
    for (const [dx, dz] of [[0.25, 0], [-0.14, 0.22], [-0.14, -0.22]] as const) b(x + dx, RM, z + dz, 0.05, 1.2, 0.05, K.timber, ING);
    b(x, RM + 1.2, z, nx ? 1.1 : 0.2, 0.2, nz ? 1.1 : 0.2, K.brass, { ...ING, shape: 'round' });
    b(x + nx * 0.6, RM + 1.17, z + nz * 0.6, 0.26, 0.26, 0.26, K.copper, { ...ING, shape: 'round' });
  }
  b(50.5, RM, -68.9, 0.7, 0.9, 0.7, K.timber, { ...IN, shape: 'cyl' });
  b(50.5, RM + 0.9, -68.9, 0.9, 0.9, 0.9, K.night, { ...ING, shape: 'sphere' });
  b(50.5, RM + 1.32, -68.9, 1, 0.05, 1, K.brass, { ...ING, shape: 'cyl' });
  b(57.9, RM, -71.2, 0.5, 0.6, 0.5, K.oak, { ...IN, shape: 'cyl' });
  for (let i = 0; i < 4; i++) b(57.8 + (i % 2) * 0.16, RM + 0.5, -71.3 + Math.floor(i / 2) * 0.16, 0.1, 0.7, 0.1, K.linen, { ...ING, shape: 'cyl' });
  for (const [x, z, c] of [[51.8, -77, C.violet], [55.6, -77.1, C.teal]] as const) b(x, RM, z, 0.7, 0.22, 0.7, c, { ...ING, shape: 'round' });
  bookPile(r, 57.6, RM + 0.94, -69.6, 3);
  candles(50.6, RM + 0.94, -76.3, 2);
  beginClass('Star Counting', 54, RM, -70.3, 0, -1);
  for (const [x, z, fx] of [[51.4, -73, 1], [52, -75.5, 1], [56.3, -75, -1], [56.6, -71.7, -1]] as const) post('Star Counting', x, RM, z, fx, 0);
  endClass();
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
  for (let i = 0; i < 6; i++) b(-16.4 + (i % 3) * 0.75, Math.floor(i / 3) * 0.6, -73.5, 0.7, 0.6, 2, i % 2 ? K.oak : K.timber, { detail: true, shape: 'round' });
  b(-15.4, 0.5, -68.5, 1.6, 0.6, 2.4, K.plank, DT);
  for (const s of [-1, 1]) b(-15.4 + s * 0.9, 0, -68.5, 0.14, 1, 1, K.timber, { detail: true, shape: 'round' });
  for (let i = 0; i < 3; i++) barrel(-13.3, 0, -74 + i * 1, DT);
  // Lamps along the paths.
  for (const [x, z] of [[5.2, 6.3], [-5.2, 6.3], [4.6, -15.5], [14, -15.5], [30, -15.5], [33.6, 2.6], [33.6, -2.6], [24.6, -21], [24.4, -52], [18.6, -36], [14, -56.5], [-9, -56.5], [-20, -56.5], [-44, -62.5], [42, -57], [46, -64], [-13.5, -59.2], [13.5, -59.2], [55, -18], [29, 13]] as const) lantern(x, z);
}

// --- The academy's people: where they sit, stand and are taught -----------------------------------------------------------

/** A lesson: where the teacher stands and the seats (or standing places) of the class, all facing the front. */
export interface CastleClass { name: string; teacher: Spot; seats: Spot[] }
/** A way to walk on a floor or a wall top: [x, y, z] points in world coordinates, each in plain sight of the next. */
export interface CastleRoute { name: string; loop: boolean; pts: [number, number, number][] }

const SEATS: Spot[] = [], POSTS: Spot[] = [], CLASSES: CastleClass[] = [];
/** The class whose seats are being laid out, if any: sit() and post() go to it instead of the general lists. */
let lesson: CastleClass | null = null;

function spotAt(name: string, x: number, y: number, z: number, fx: number, fz: number, indoors: boolean): Spot {
  const yaw = Math.atan2(fx, fz);
  return { x: OX + x, z: OZ + z, yaw: (yaw + Math.PI * 2) % (Math.PI * 2), name, y: TOP + y, inside: indoors };
}
/** A seat in the castle's frame: y is the seat top above the plateau, (fx, fz) the way the sitter faces. */
function sit(name: string, x: number, y: number, z: number, fx: number, fz: number, indoors = true): void {
  (lesson ? lesson.seats : SEATS).push(spotAt(name, x, y, z, fx, fz, indoors));
}
/** A place somebody stands at work (a cook, a guard, a librarian): y is the floor. In a lesson it is one more pupil's place. */
function post(name: string, x: number, y: number, z: number, fx: number, fz: number, indoors = true): void {
  (lesson ? lesson.seats : POSTS).push(spotAt(name, x, y, z, fx, fz, indoors));
}
/** Starts a lesson; the teacher stands at (x, y, z) facing (fx, fz). Seats laid until endClass() belong to it. */
function beginClass(name: string, x: number, y: number, z: number, fx: number, fz: number): void {
  lesson = { name, teacher: spotAt(name, x, y, z, fx, fz, true), seats: [] };
  CLASSES.push(lesson);
}
function endClass(): void { lesson = null; }

// --- More furniture and dressing ---------------------------------------------------------------------------------------------

/** Stained glass: the colours the academy's windows are leaded in. */
const GLASS = [0xf2c14e, 0xd9534f, 0x4f8fd9, 0x6cc070, 0xb07ad6, 0xf08b4c, 0x49b8b0] as const;

/** A stained window on a wall face: a lancet whose glass is panes of colour. (x, z) lies on the face, (nx, nz) points out of it. */
function stained(x: number, y0: number, z: number, w: number, h: number, nx: number, nz: number, seed: number, extra: X = {}): void {
  const a = nz ? 1 : 0, c = nx ? 1 : 0, peak = w * 0.8, shape = nz ? 'prismZ' : 'prismX';
  const on = (off: number, side: number, wy: number, ww: number, hh: number, t: number, color: number, e: X): void => b(x + nx * off + a * side, wy, z + nz * off + c * side, a * ww + c * t, hh, c * ww + a * t, color, { ...e, ...extra });
  on(0.03, 0, y0 - 0.25, w + 0.6, h + 0.25, 0.06, K.stoneLight, G);
  on(0.03, 0, y0 + h, w + 0.6, peak + 0.4, 0.06, K.stoneLight, { ghost: true, shape });
  const rows = Math.max(2, Math.round(h / 2)), ph = h / rows;
  for (let i = 0; i < rows; i++) for (const s of [-1, 1]) on(0.06, s * w / 4, y0 + i * ph + 0.04, w / 2 - 0.08, ph - 0.08, 0.08, GLASS[(seed + i * 2 + (s > 0 ? 1 : 0)) % GLASS.length]!, LIT);
  on(0.06, 0, y0 + h, w, peak, 0.08, GLASS[(seed + 3) % GLASS.length]!, { ...LIT, shape });
}

/** A great traceried window on a wall that faces along z (nz 1 or -1): five tall lights of coloured panes under a pointed head with a rose in it. */
function greatWindow(cx: number, y0: number, z: number, w: number, h: number, nz: number, seed: number, extra: X = {}): void {
  const n = 5, pw = w / n, body = h * 0.62, rows = 4;
  const on = (off: number, dx: number, wy: number, ww: number, hh: number, color: number, e: X, shape?: Block['shape']): void => b(cx + dx, wy, z + nz * off, ww, hh, 0.08, color, { ...e, ...extra, ...(shape ? { shape } : {}) });
  on(0.03, 0, y0 - 0.4, w + 1.2, body + 0.4, K.stoneLight, G);
  on(0.03, 0, y0 + body, w + 1.2, h - body + 0.6, K.stoneLight, G, 'prismZ');
  on(0.05, 0, y0 + body, w, h - body, K.night, G, 'prismZ');
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) on(0.07, (i - (n - 1) / 2) * pw, y0 + (j * body) / rows + 0.1, pw - 0.3, body / rows - 0.2, GLASS[(seed + i * 3 + j * 2) % GLASS.length]!, LIT);
  const rose = Math.min(w * 0.4, (h - body) * 0.62);
  on(0.08, 0, y0 + body + 0.3, rose, rose, GLASS[seed % GLASS.length]!, LIT, 'sphere');
  on(0.1, 0, y0 + body + 0.3 + rose * 0.3, rose * 0.4, rose * 0.4, K.glow, LIT, 'sphere');
  for (const s of [-1, 1]) on(0.08, s * w * 0.3, y0 + body + 0.2, rose * 0.45, rose * 0.45, GLASS[(seed + 2) % GLASS.length]!, LIT, 'sphere');
}

/** A suit of armour on a plinth with a halberd, facing (nx, nz). */
function armour(x: number, y: number, z: number, nx: number, nz: number, extra: X = IN): void {
  const g = { ...extra, ghost: true };
  b(x, y, z, 0.9, 0.3, 0.9, K.stoneDark, extra);
  b(x, y + 0.3, z, nz ? 0.62 : 0.46, 1.3, nz ? 0.46 : 0.62, C.metal, { ...extra, shape: 'round' });
  b(x, y + 1.6, z, 0.4, 0.42, 0.4, C.metal, { ...g, shape: 'sphere' });
  b(x + nx * 0.16, y + 1.76, z + nz * 0.16, nz ? 0.3 : 0.08, 0.07, nx ? 0.3 : 0.08, K.soot, g);
  b(x, y + 2, z, 0.12, 0.5, 0.12, C.violet, { ...g, shape: 'cone' });
  b(x + (nz ? 0.48 : 0), y + 0.3, z + (nx ? 0.48 : 0), 0.08, 2.5, 0.08, K.timber, g);
  b(x + (nz ? 0.48 : 0), y + 2.7, z + (nx ? 0.48 : 0), 0.3, 0.45, 0.3, C.metal, { ...g, shape: 'cone' });
}

/** A stone wizard on a plinth, staff in hand with a light at its tip, facing (nx, nz); `s` scales the lot. */
function statue(x: number, y: number, z: number, nx: number, nz: number, extra: X = {}, tint: number = K.stoneLight, s = 1): void {
  const g = { ...extra, ghost: true }, sx = x + (nx * 0.3 + nz * 0.55) * s, sz = z + (nz * 0.3 - nx * 0.55) * s;
  b(x, y, z, 1.3 * s, 1.1 * s, 1.3 * s, K.stone, extra);
  b(x, y + 1.1 * s, z, 0.95 * s, 1.9 * s, 0.95 * s, tint, { ...extra, shape: 'cone' });
  b(x, y + 2.7 * s, z, 0.5 * s, 0.5 * s, 0.5 * s, tint, { ...g, shape: 'sphere' });
  hat(x, y + 3.1 * s, z, tint, g, 0.9 * s);
  b(sx, y + 1.1 * s, sz, 0.1 * s, 2.3 * s, 0.1 * s, tint, g);
  b(sx, y + 3.4 * s, sz, 0.3 * s, 0.3 * s, 0.3 * s, K.glow, { ...g, glow: true, shape: 'sphere' });
}

/** An iron ring of candles hung `drop` metres below a ceiling. */
function chandelier(x: number, ceil: number, z: number, r: number, drop: number, n = 8, extra: X = ING): void {
  b(x, ceil - drop, z, r * 2, 0.15, r * 2, K.iron, { ...extra, shape: 'cyl' });
  b(x, ceil - drop + 0.15, z, 0.1, drop - 0.15, 0.1, K.iron, extra);
  for (let i = 0; i < n; i++) b(x + Math.cos((i * Math.PI * 2) / n) * r * 0.94, ceil - drop + 0.15, z + Math.sin((i * Math.PI * 2) / n) * r * 0.94, 0.22, 0.32, 0.22, K.glow, { ...extra, glow: true, shape: 'sphere' });
}

/** A banner hung from a pole at height `top`, its face looking along z (axis 'x') or along x (axis 'z'). */
function banner(x: number, top: number, z: number, axis: 'x' | 'z', w: number, h: number, i: number, extra: X = ING): void {
  const cloth = CLOTH[i % 5]!, ax = axis === 'x';
  b(x, top - h, z, ax ? w : 0.08, h, ax ? 0.08 : w, cloth, extra);
  b(x, top - h - 0.5, z, ax ? w : 0.08, 0.5, ax ? 0.08 : w, cloth, { ...extra, shape: ax ? 'prismZ' : 'prismX' });
  b(x, top, z, ax ? w + 0.4 : 0.12, 0.12, ax ? 0.12 : w + 0.4, K.timber, extra);
  if (ax) for (const f of [-1, 1]) emblem(i % 5, x, top - h * 0.45, z + f * 0.07, f, cloth, extra);
  else b(x, top - h * 0.62, z, 0.1, h * 0.3, w * 0.5, K.linen, { ...extra, shape: 'sphere' });
}

/** A tapestry on a wall face: a brass rod, a bordered cloth and a few shapes woven into it. */
function tapestry(x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, i: number, extra: X = ING): void {
  const on = (off: number, side: number, dy: number, ww: number, hh: number, color: number, shape: Block['shape'] = 'box'): void => b(x + nx * off + (nz ? side : 0), y + dy, z + nz * off + (nx ? side : 0), nz ? ww : 0.05, hh, nx ? ww : 0.05, color, { ...extra, shape });
  on(0.04, 0, 0, w, h, K.brass);
  on(0.07, 0, 0.15, w - 0.3, h - 0.3, CLOTH[i % 5]!);
  on(0.1, 0, h * 0.12, w * 0.7, h * 0.22, C.grassDark, 'dome');
  on(0.1, -w * 0.18, h * 0.3, w * 0.16, h * 0.4, K.stoneLight);
  on(0.11, -w * 0.18, h * 0.7, w * 0.22, h * 0.16, CLOTH[(i + 2) % 5]!, nz ? 'prismZ' : 'prismX');
  on(0.1, w * 0.22, h * 0.62, w * 0.2, w * 0.2, i % 2 ? K.linen : C.yellow, 'sphere');
}

/** A rug: a bordered cloth on a floor at y. */
function rug(x: number, y: number, z: number, w: number, d: number, color: number, extra: X = ING, border: number = K.brass): void {
  b(x, y + 0.01, z, w, 0.02, d, border, extra);
  b(x, y + 0.03, z, w - 0.5, 0.02, d - 0.5, color, extra);
}

/** A school trunk with a brass lid, long side along `axis`. */
function trunk(x: number, y: number, z: number, axis: 'x' | 'z', extra: X = IN, color: number = K.oak): void {
  b(x, y, z, axis === 'x' ? 1 : 0.6, 0.5, axis === 'x' ? 0.6 : 1, color, extra);
  b(x, y + 0.5, z, axis === 'x' ? 1.04 : 0.64, 0.08, axis === 'x' ? 0.64 : 1.04, K.brass, { ...extra, ghost: true });
}

/** A cluster of candles standing on something at y. */
function candles(x: number, y: number, z: number, n = 3, extra: X = ING): void {
  for (let i = 0; i < n; i++) {
    const a = i * 2.4, h = 0.25 + (i % 3) * 0.12, cx = x + Math.cos(a) * 0.13 * Math.min(i, 1), cz = z + Math.sin(a) * 0.13 * Math.min(i, 1);
    b(cx, y, cz, 0.1, h, 0.1, K.linen, extra);
    b(cx, y + h, cz, 0.13, 0.18, 0.13, K.glow, { ...extra, glow: true, shape: 'sphere' });
  }
}

/** A tall iron candle stand on a floor at y. */
function candleStand(x: number, y: number, z: number, extra: X = IN): void {
  b(x, y, z, 0.5, 0.1, 0.5, K.iron, { ...extra, ghost: true, shape: 'cyl' });
  b(x, y, z, 0.12, 1.6, 0.12, K.iron, extra);
  b(x, y + 1.6, z, 0.6, 0.06, 0.6, K.iron, { ...extra, ghost: true, shape: 'cyl' });
  candles(x, y + 1.66, z, 3, { ...extra, ghost: true });
}

/** A cat curled up or sitting at (x, y, z), looking along x (dir 1 or -1). */
function cat(x: number, y: number, z: number, color: number, dir = 1, extra: X = ING): void {
  b(x, y, z, 0.52, 0.3, 0.32, color, { ...extra, shape: 'round' });
  b(x + dir * 0.24, y + 0.2, z, 0.26, 0.26, 0.26, color, { ...extra, shape: 'sphere' });
  for (const s of [-1, 1]) b(x + dir * 0.24, y + 0.42, z + s * 0.08, 0.08, 0.12, 0.08, color, { ...extra, shape: 'cone' });
  b(x - dir * 0.3, y + 0.04, z + 0.1, 0.34, 0.09, 0.09, color, { ...extra, shape: 'round' });
}

/** An owl perched at (x, y, z), looking along (nx, nz). */
function owl(x: number, y: number, z: number, nx: number, nz: number, color: number = K.oak, extra: X = DTG): void {
  b(x, y, z, 0.34, 0.46, 0.34, color, { ...extra, shape: 'round' });
  b(x, y + 0.36, z, 0.36, 0.32, 0.36, color, { ...extra, shape: 'sphere' });
  for (const s of [-1, 1]) b(x + nx * 0.15 + nz * s * 0.09, y + 0.48, z + nz * 0.15 + nx * s * 0.09, 0.11, 0.11, 0.11, C.yellow, { ...extra, shape: 'sphere' });
  b(x + nx * 0.19, y + 0.42, z + nz * 0.19, 0.07, 0.07, 0.07, K.soot, extra);
  b(x, y + 0.1, z, 0.24, 0.26, 0.24, K.linen, { ...extra, shape: 'sphere' });
}

/** A perch on a floor at y: a post with a cross-bar, and somebody on it. */
function perch(x: number, y: number, z: number, axis: 'x' | 'z', tenant: number | null, extra: X = IN): void {
  b(x, y, z, 0.12, 1.7, 0.12, K.timber, extra);
  b(x, y + 1.7, z, axis === 'x' ? 1 : 0.08, 0.08, axis === 'x' ? 0.08 : 1, K.timber, { ...extra, ghost: true });
  if (tenant !== null) owl(x + (axis === 'x' ? 0.25 : 0), y + 1.78, z + (axis === 'x' ? 0 : 0.25), axis === 'x' ? 0 : 1, axis === 'x' ? 1 : 0, tenant, { ...extra, ghost: true });
}

/** A pile of books on something at y. */
function bookPile(r: Rng, x: number, y: number, z: number, n = 4, extra: X = ING): void {
  for (let i = 0; i < n; i++) b(x + r.range(-0.06, 0.06), y + i * 0.11, z + r.range(-0.06, 0.06), 0.42, 0.11, 0.3, r.pick(BOOKS), extra);
}

/** A two-seat desk facing (fx, fz) with its bench behind it; both seats are entered for `name`. */
function desk2(r: Rng, name: string, x: number, y: number, z: number, fx: number, fz: number): void {
  if (fx) {
    table(x, y, z, 1.1, 2.6);
    bench(x - fx * 1.0, y, z, 2.4, 'z');
    for (const s of [-0.6, 0.6]) sit(name, x - fx * 1.0, y + 0.5, z + s, fx, 0);
  } else {
    table(x, y, z, 2.6, 1.1);
    bench(x, y, z - fz * 1.0, 2.4, 'x');
    for (const s of [-0.6, 0.6]) sit(name, x + s, y + 0.5, z - fz * 1.0, 0, fz);
  }
  b(x + (fx ? 0 : 0.6), y + 0.8, z + (fx ? 0.6 : 0), 0.42, 0.08, 0.3, r.pick(BOOKS), ING);
  b(x - (fx ? 0 : 0.5), y + 0.8, z - (fx ? 0.5 : 0), 0.08, 0.3, 0.08, K.linen, ING);
}

/** A pew facing (0, fz): a bench with a back, seats every 1.15 m. */
function pew(name: string, x: number, y: number, z: number, len: number, fz: number): void {
  bench(x, y, z, len, 'x', IN, K.oak);
  b(x, y + 0.3, z - fz * 0.27, len, 0.85, 0.1, K.timber, IN);
  for (let u = -len / 2 + 0.7; u < len / 2 - 0.3; u += 1.15) sit(name, x + u, y + 0.5, z, 0, fz);
}

/** A blackboard on a wall face with a few chalk lines on it. */
function board(x: number, y: number, z: number, nx: number, nz: number, w: number): void {
  b(x + nx * 0.04, y + 1.1, z + nz * 0.04, nz ? w : 0.08, 2.2, nx ? w : 0.08, K.board, ING);
  b(x + nx * 0.03, y + 1, z + nz * 0.03, nz ? w + 0.3 : 0.06, 2.4, nx ? w + 0.3 : 0.06, K.timber, ING);
  for (let i = 0; i < 5; i++) b(x + nx * 0.1 + (nz ? -w / 2 + 0.9 + i * (w - 1.8) / 4 : 0), y + 1.6 + (i % 3) * 0.5, z + nz * 0.1 + (nx ? -w / 2 + 0.9 + i * (w - 1.8) / 4 : 0), nz ? 0.8 : 0.04, 0.08, nx ? 0.8 : 0.04, K.linen, ING);
}

/** How far a drum of radius r at (x, z) must be rooted for its foot to be in the rock all round. */
function rooted(x: number, z: number, r: number): number {
  let low = 0;
  for (let i = 0; i < 8; i++) low = Math.min(low, under(x + Math.cos(i * 0.785) * (r + 0.5), z + Math.sin(i * 0.785) * (r + 0.5)));
  return 4 - low;
}

/**
 * A winding stair in the south-east corner of a room: the shaft's inside has its north-west corner at (x0, z0), the room's
 * own walls close it on the east and south, and there is a door on the west side at the floor `y0` and after every turn
 * listed in `stops`. The shaft walls run three metres above the last stop, to carry a cap-house or a ceiling.
 */
function shaft(x0: number, z0: number, y0: number, turns: number, stops: number[], extra: X = IN): void {
  const h = turns * TURN + 3.2;
  wall('z', x0 - 0.225, z0 - 0.45, z0 + SHAFT, y0, h, 0.45, K.stoneDark, stops.map((k) => door(z0 + 2.95, 1.6, 2.9, k * TURN)), extra);
  run('x', z0 - 0.225, x0 + SHAFT / 2, y0, SHAFT, h, 0.45, K.stoneDark, extra);
  winder(x0, z0, y0, turns, 0);
  for (let k = 0; k <= turns; k++) torch(x0, y0 + k * TURN + 2.4, z0 + 1, 1, 0, IN);
}

// --- The upper ward: terrace, outer walls and towers, the ways up ----------------------------------------------------------------

/** Height of the upper ward's terrace above the plateau: level with every wall-walk. */
const UP = WALL_H;
/** The great keep on the terrace: its outer faces, and the heights of its floors and its roof. */
const KEEP = { x0: -30, x1: 30, z0: -150, z1: -102, l1: 24, l2: 33.6, roof: 43.2 };
/** Centre line of the viaduct to the post tower. */
const VZ = -132.3;

/**
 * The terrace the upper ward stands on: nine metres of masonry north of the old north wall, hollow where the undercroft
 * are. Its top is level with the wall-walks, so the walks of the lower ward run straight on to it.
 */
function terrace(): void {
  span(-70, 70, -3, UP, -153.5, -100.5, K.stone);
  span(-70, -24.5, -3, UP, -100.5, -85, K.stone);
  span(14.5, 70, -3, UP, -100.5, -85, K.stone);
  span(-24.5, 14.5, 4.2, UP, -100.5, -85, K.stone);
  span(-12, 12, 4.2, UP, -85, -84, K.stone);
  // What lies between the terrace and the old north wall and towers is filled in level.
  span(-60, -12, -3, UP, -85, -80, K.stone);
  span(12, 60, -3, UP, -85, -79, K.stone);
  span(-46, -28, 0, UP, -80, -78, K.stone);
  span(-28, -18, 0, UP, -80, -77.2, K.stone);
  span(-18, -12, 0, UP, -80, -78, K.stone);
  span(12, 48, 0, UP, -79, -78, K.stone);
  // Paving: cobbles over the lot, flagged ways to the doors.
  span(-70, 70, UP + 0.01, UP + 0.04, -153.5, -85, K.cobble, G);
  span(-4, 4, UP + 0.04, UP + 0.07, -102, -85, K.flag, G);
  span(-64, 64, UP + 0.04, UP + 0.07, -95, -91, K.flag, G);
  span(-28, -18, UP + 0.04, UP + 0.07, -91, -77.2, K.flag, G);
  // Parapets along its open edges, broken where the viaduct and the two stairs leave.
  crenels('z', -69.75, -153.5, VZ - 2, UP);
  crenels('z', -69.75, VZ + 2, -117.7, UP);
  crenels('z', -69.75, -113.7, -85, UP);
  crenels('z', 69.75, -153.5, -117.7, UP);
  crenels('z', 69.75, -113.7, -85, UP);
  crenels('x', -85.25, -70, -60, UP);
  crenels('x', -85.25, 60, 70, UP);
  run('z', -59.8, -82.5, UP, 5, 1, 0.4, K.stoneLight);
  run('z', 59.8, -82, UP, 6, 1, 0.4, K.stoneLight);
  // Buttresses against its tall east and west faces.
  for (const s of [-1, 1]) for (const z of [-146, -124, -90]) {
    b(s * 70.9, -1, z, 1.8, UP - 1, 2.4, K.stoneDark);
    b(s * 70.9, UP - 2, z, 1.8, 2.4, 2.4, K.stone, { ghost: true, shape: 'prismZ' });
  }
  // The stairs down to the two side terraces: twenty-two steps against the terrace's flank, and a landing at the top.
  for (const s of [-1, 1]) {
    flight(s * 73, -95, 0, 0, -1, 22, 5, UP / 22, 0.85, K.stoneLight);
    span(s < 0 ? -75.5 : 70, s < 0 ? -70 : 75.5, 0, UP, -117.7, -113.7, K.stone);
    for (let k = 0; k < 4; k++) run('z', s * 75.3, -95 - (k + 0.5) * 4.675, 0, 4.675, ((k + 1) * UP) / 4 + 1, 0.4, K.stone);
    run('z', s * 75.3, -115.7, UP, 4, 1, 0.4, K.stoneLight);
    run('x', -117.5, s * 72.9, UP, 5.2, 1, 0.4, K.stoneLight);
    for (const z of [-94.6, -113.3]) lantern(s * 76, z, z < -100 ? UP + 1 : 0, 2.4);
  }
}

/** The grand stair from the lower ward up through the old north wall to the upper court. */
function grandStair(): void {
  flight(-23, -58.5, 0, 0, -1, 22, 10, UP / 22, 0.85, K.stoneLight);
  b(-23, 0.02, -57, 4, 0.03, 3, C.violet, G);
  for (const s of [-1, 1]) {
    // Stepped side walls, a newel with a lamp at the foot and a stone toad half way.
    for (let k = 0; k < 5; k++) b(-23 + s * 5.3, 0, -58.5 - (k + 0.5) * 3.74, 0.6, (k + 1) * 1.8 + 1.1, 3.74, K.stone);
    b(-23 + s * 5.3, 0, -57.9, 0.9, 2.2, 0.9, K.stoneLight);
    b(-23 + s * 5.3, 2.2, -57.9, 0.6, 0.6, 0.6, K.glow, { ...LIT, shape: 'sphere' });
    b(-23 + s * 5.3, UP, -78.2, 0.9, 2.4, 0.9, K.stoneLight);
    b(-23 + s * 5.3, UP + 2.4, -78.2, 0.6, 0.6, 0.6, K.glow, { ...LIT, shape: 'sphere' });
  }
}

/** The outer walls round the two side terraces and the north edge, with their towers, corner platforms and wall stairs. */
function outerWalls(): void {
  curtain('x', -155, -93, 93, -1, [[-93, -85], [-70, 70], [85, 93]]);
  curtain('z', 93, -153.5, -31.5, 1, [[-153.5, -147], [-37, -31.5]]);
  curtain('z', -93, -153.5, -31.5, -1, [[-153.5, -147], [VZ - 2, VZ + 2], [-37, -31.5]], [[VZ - 2, VZ + 2]]);
  curtain('x', -30, 59, 91.5, 1, [[79.8, 81.8], [86, 91.5]]);
  curtain('x', -30, -91.5, -59, 1, [[-91.5, -86], [-83.8, -81.8]]);
  wallStair(66, -32.4, 1);
  wallStair(-68, -32.4, -1);
  for (const s of [-1, 1]) {
    // Corner platforms: the walks turn the corner inside the towers.
    span(s < 0 ? -91.5 : 85, s < 0 ? -85 : 91.5, 0, WALL_H, -153.5, -147, K.stone);
    run('x', -146.85, s * 88.25, WALL_H, 6.5, 0.9, 0.28, K.stoneLight);
    run('z', s * 85.15, -150.25, WALL_H, 6.5, 0.9, 0.28, K.stoneLight);
    span(s < 0 ? -91.5 : 86, s < 0 ? -86 : 91.5, 0, WALL_H, -37, -31.5, K.stone);
    run('x', -36.85, s * 88.75, WALL_H, 5.5, 0.9, 0.28, K.stoneLight);
    run('z', s * 86.15, -34.25, WALL_H, 5.5, 0.9, 0.28, K.stoneLight);
  }
  const towers: [number, number, number, number, number, number, number[]][] = [
    [96, -158, 7, 40, K.teal, 14, [6, 14, 22, 30]], [-96, -158, 7.5, 54, K.violet, 17, [6, 15, 24, 33, 42]],
    [95, -28, 5.5, 25, K.slate, 9, [6, 13, 19]], [-95, -28, 5.5, 20, K.teal, 8, [6, 13]],
    [98.6, -92, 4, 23, K.violet, 8, [6, 13]], [-98.6, -80, 4, 31, K.slate, 9, [6, 13, 22]],
    [36, -160.6, 4, 27, K.slate, 9, [12, 19]], [-36, -160.6, 4, 21, K.teal, 7, [12]],
  ];
  for (const [x, z, r, h, roof, roofH, lights] of towers) roundTower(x, z, r, h, rooted(x, z, r), roof, roofH, lights);
  // The tall north-west tower flies the academy's pennant.
  b(-96, 71, -158, 0.3, 7, 0.3, K.timber, CYL);
  b(-94.4, 75.6, -158, 2.8, 1.6, 0.06, C.violet, G);
  for (const [x, z, nx, nz] of [[93 + 1.25, -70, 1, 0], [93 + 1.25, -120, 1, 0], [-93 - 1.25, -100, -1, 0], [-50, -155 - 1.25, 0, -1], [60, -155 - 1.25, 0, -1], [75, -30 + 1.25, 0, 1]] as const) raven(x, WALL_H + 1.9, z, nx, nz);
}

/** The covered bridge from the roof of the old keep to the first floor of the great keep, over the upper court. */
function coveredBridge(): void {
  const y = KEEP.l1;
  span(-3, 3, y - 1.2, y, -102, -84, K.stone);
  for (const s of [-1, 1]) {
    // Walls of posts and panels with open lights, under a steep little roof.
    span(s * 2.7 - 0.3, s * 2.7 + 0.3, y, y + 1.1, -102, -84, K.stoneLight);
    for (let z = -101; z <= -85; z += 4) b(s * 2.7, y + 1.1, z, 0.5, 2.3, 0.5, K.timber);
    span(s * 2.7 - 0.3, s * 2.7 + 0.3, y + 3.4, y + 3.8, -102, -84, K.timber);
    for (let z = -99; z <= -87; z += 4) b(s * 2.7, y + 2.9, z, 0.3, 0.5, 3.4, K.timber, { ghost: true, shape: 'prismX' });
    // Two piers on the court, with corbelled heads.
    b(s * 2.2, UP, -93, 1.6, y - 1.2 - UP, 2.6, K.stoneDark);
    span(s * 2.2 - 0.8, s * 2.2 + 0.8, y - 2.6, y - 1.2, -96.4, -89.6, K.stone);
    b(s * 3.05, y - 0.5, -93, 0.12, 0.3, 18, K.stoneLight, G);
  }
  span(-3.4, 3.4, y + 3.8, y + 4, -102, -84, K.timber);
  b(0, y + 4, -93, 7.4, 2.6, 18.4, K.violet, { shape: 'prismZ' });
  b(0, y + 6.5, -93, 0.3, 0.25, 18.6, K.stoneLight, G);
  b(0, y + 0.01, -93, 2.2, 0.03, 17.6, C.violet, DTG);
  for (const z of [-97, -89]) {
    b(0, y + 3.3, z, 0.05, 0.5, 0.05, K.iron, DTG);
    b(0, y + 2.9, z, 0.36, 0.42, 0.36, K.glow, { ...DTL, shape: 'round' });
  }
}

/** The viaduct from the upper ward over the training yard and the west wall to the post tower on its own pinnacle. */
function viaduct(): void {
  span(-113, -70, UP - 1.2, UP, VZ - 2, VZ + 2, K.stone);
  b(-91.5, UP + 0.01, VZ, 43, 0.03, 2.4, K.cobble, G);
  for (const s of [-1, 1]) {
    span(-113, -94.5, UP, UP + 1.1, VZ + s * 1.75 - 0.25, VZ + s * 1.75 + 0.25, K.stoneLight);
    span(-91.5, -70, UP, UP + 1.1, VZ + s * 1.75 - 0.25, VZ + s * 1.75 + 0.25, K.stoneLight);
    b(-91.5, UP - 0.5, VZ + s * 2.05, 43, 0.3, 0.12, K.stoneLight, G);
    for (const x of [-75, -86, -99, -109]) {
      b(x, UP + 1.1, VZ + s * 1.75, 0.2, 1.5, 0.2, K.iron, DTG);
      b(x, UP + 2.6, VZ + s * 1.75, 0.5, 0.55, 0.5, K.glow, { ...DTL, shape: 'round' });
    }
  }
  for (const x of [-81.5, -103.5]) {
    const foot = under(x, VZ) - 3;
    span(x - 1.6, x + 1.6, foot, UP - 1.2, VZ - 1.7, VZ + 1.7, K.stoneDark);
    span(x - 3.8, x + 3.8, UP - 2.4, UP - 1.2, VZ - 2, VZ + 2, K.stone);
    span(x - 2.7, x + 2.7, UP - 3.6, UP - 2.4, VZ - 2, VZ + 2, K.stone);
    span(x - 2.1, x + 2.1, foot, foot + 4, VZ - 2.2, VZ + 2.2, K.stone);
  }
}

/** The post tower: a tall square tower on a pinnacle of its own, a post room at the bridge, roosts above and an open loft. */
function owlTower(): void {
  const r = new Rng(3113), x0 = -123, x1 = -113, z0 = -135.3, z1 = z0 + 10, top = UP + 5 * TURN;
  const foot = Math.min(under(x0, z0), under(x1, z0), under(x0, z1), under(x1, z1), under(-118, z0 + 5)) - 4;
  span(x0, x1, foot, UP, z0, z1, K.stoneDark);
  span(x0 - 1.2, x1 + 1.2, foot, foot + 14, z0 - 1.2, z1 + 1.2, K.rock);
  wall('z', x1 - 0.5, z0, z1, UP, top - UP, 1, K.stone, [door(VZ - 0.9, 1.8, 2.9)]);
  run('z', x0 + 0.5, z0 + 5, UP, 10, top - UP, 1, K.stone);
  run('x', z0 + 0.5, -118, UP, 8, top - UP, 1, K.stone);
  run('x', z1 - 0.5, -118, UP, 8, top - UP, 1, K.stone);
  const sx = x1 - 1 - SHAFT, sz = z1 - 1 - SHAFT;
  shaft(sx, sz, UP, 5, [0, 1, 2, 3, 4, 5]);
  paving(x0 + 1, x1 - 1, z0 + 1, z1 - 1, K.plank, UP, ING);
  for (let k = 1; k <= 5; k++) {
    const y = UP + k * TURN;
    span(x0 + 1, sx - 0.225, y - 0.3, y, z0 + 1, z1 - 1, K.plank, IN);
    span(sx - 0.225, x1 - 1, y - 0.3, y, z0 + 1, sz - 0.45, K.plank, IN);
  }
  // The loft: open on every side between corner piers, under a tall hat of a roof.
  for (const [ax, at, mid] of [['x', z0 + 0.3, -118], ['x', z1 - 0.3, -118], ['z', x0 + 0.3, z0 + 5], ['z', x1 - 0.3, z0 + 5]] as const) run(ax, at, mid, top, 10, 1.1, 0.6, K.stoneLight);
  for (const cx of [x0 + 0.6, x1 - 0.6]) for (const cz of [z0 + 0.6, z1 - 0.6]) b(cx, top, cz, 1.2, 5.2, 1.2, K.stone);
  b(-118, top + 5.2, z0 + 5, 11.4, 0.6, 11.4, K.stoneLight);
  b(-118, top + 5.8, z0 + 5, 13.4, 15, 13.4, K.slate, { shape: 'cone' });
  b(-118, top + 20.5, z0 + 5, 0.5, 0.5, 0.5, K.brass, { shape: 'sphere', ghost: true });
  b(-118, UP - 1.4, z0 + 5, 11.2, 1.4, 11.2, K.stone, G);
  // Owl holes and landing perches on the outside, floor by floor; lit slits by the stair.
  for (let k = 1; k <= 4; k++) for (const [nx, nz] of FACES) {
    const px = -118 + nx * 5, pz = z0 + 5 + nz * 5, y = UP + k * TURN + 1.6;
    if (nx > 0 && k === 1) continue;
    b(px + nx * 0.02 - nz * 1.6, y, pz + nz * 0.02 + nx * 1.6, nz ? 0.9 : 0.1, 1, nx ? 0.9 : 0.1, K.soot, { ...G, shape: nz ? 'prismZ' : 'prismX' });
    b(px + nx * 0.4 - nz * 1.6, y - 0.12, pz + nz * 0.4 + nx * 1.6, nz ? 1.2 : 0.9, 0.08, nx ? 1.2 : 0.9, K.timber, G);
    if ((k + nx + 2 * nz) % 2 === 0) owl(px + nx * 0.55 - nz * 1.6, y - 0.04, pz + nz * 0.55 + nx * 1.6, nx, nz, k % 2 ? K.oak : K.linen, G);
    slit(px + nz * 2.4, y - 0.4, pz - nx * 2.4, nx, nz);
  }
  torch(x1, UP + 2.4, VZ + 1.6, 1, 0, DT);
  torch(x1, UP + 2.4, VZ - 1.6, 1, 0, DT);
  // The post room at the bridge: a sorting table, pigeon-holes full of letters, sacks of post.
  table(x0 + 2.2, UP, z0 + 4.6, 1.3, 4, IN, 0.9);
  for (let i = 0; i < 5; i++) b(x0 + 2.2 + r.range(-0.3, 0.3), UP + 0.9, z0 + 3.1 + i * 0.75, 0.4, 0.05, 0.3, i % 2 ? K.linen : C.yellow, ING);
  run('x', z0 + 1.3, -119.5, UP, 4.4, 3.2, 0.6, K.timber, IN);
  for (let i = 0; i < 18; i++) b(-121.4 + (i % 6) * 0.72, UP + 0.5 + Math.floor(i / 6) * 0.9, z0 + 1.63, 0.5, 0.5, 0.06, i % 4 === 1 ? K.soot : K.linen, ING);
  for (const [dx, dz] of [[1.6, 8.3], [2.5, 8.5], [1.9, 7.5]] as const) b(x0 + dx, UP, z0 + dz, 0.8, 0.9, 0.8, K.linen, { ...IN, shape: 'sphere' });
  post('Post clerk', -116.2, UP, z0 + 2.4, -1, 0);
  // Roost floors: perches, nest boxes on the west wall, straw, and whoever is in.
  for (let k = 1; k <= 4; k++) {
    const y = UP + k * TURN;
    perch(x0 + 2, y, z0 + 2.2 + (k % 2), 'z', k % 2 ? K.oak : K.linen);
    perch(x0 + 2.4, y, z0 + 6.4, 'x', k % 3 ? K.stoneDark : null);
    perch(-116.5, y, z0 + 2, 'x', k % 2 ? null : K.oak);
    for (let i = 0; i < 4; i++) {
      b(x0 + 1.25, y + 1.2 + (i % 2) * 1, z0 + 1.6 + i * 2, 0.5, 0.6, 0.8, K.oak, ING);
      b(x0 + 1.52, y + 1.35 + (i % 2) * 1, z0 + 1.6 + i * 2, 0.04, 0.3, 0.3, K.soot, { ...ING, shape: 'sphere' });
    }
    b(x0 + 2.6, y, z0 + 8.2, 1.6, 0.25, 1.2, C.wallYellow, { ...ING, shape: 'round' });
  }
  // The loft's tenants look out over the edge; a lantern hangs in the middle.
  for (const [dx, dz, nx, nz, c] of [[0.3, 3, -1, 0, K.oak], [0.3, 6.5, -1, 0, K.linen], [4, 0.3, 0, -1, K.stoneDark], [7, 0.3, 0, -1, K.oak], [9.7, 3.4, 1, 0, K.linen], [3, 9.7, 0, 1, K.oak]] as const) owl(x0 + dx, top + 1.1, z0 + dz, nx, nz, c, G);
  b(-119.5, top + 4.2, z0 + 3.5, 0.05, 1, 0.05, K.iron, DTG);
  b(-119.5, top + 3.7, z0 + 3.5, 0.4, 0.5, 0.4, K.glow, { ...DTL, shape: 'round' });
  perch(-120.8, top, z0 + 2.4, 'x', K.linen, DT);
}

/** The undercroft under the upper court, reached from the soup school: a guard room, a row of cells, the vault, and a den nobody mentions. */
function undercroft(): void {
  const r = new Rng(1313), H = 4.2;
  paving(-24.5, 14.5, -100.5, -84, K.cobble, 0, ING);
  // Guard room (east), cell corridor and cells (middle), the vault along the north side, the hidden den at the west end.
  wall('z', 3, -92, -84, 0, H, 0.6, K.stoneDark, [door(-87.6, 1.8, 2.9)], IN);
  wall('x', -92, -24.5, 14.5, 0, H, 0.6, K.stoneDark, [door(9, 1.8, 2.9), door(-3.9, 1.1, 2.1)], IN);
  // Somebody dug out of the third cell long ago, into the vault of all places; the hole was papered over, not filled.
  span(-3.9, -2.8, 0, 2.1, -92.3, -91.7, K.stoneDark, { ...IN, ghost: true });
  wall('z', 3, -100.5, -92.3, 0, H, 0.6, K.stoneDark, [door(-97.6, 2.4, 3.2)], IN);
  // Cells: iron bars along the corridor, stone between; one door stands open.
  for (let i = 0; i < 4; i++) {
    const cx = -16 + i * 4.75 + 2.375;
    if (i) run('z', -16 + i * 4.75, -90, 0, 3.7, H, 0.4, K.stoneDark, IN);
    if (i === 2) { run('x', -88.1, cx - 1.45, 0, 1.85, 3.2, 0.14, K.iron, IN); b(cx + 1.6, 0, -87.1, 0.14, 3, 1.9, K.iron, IN); }
    else run('x', -88.1, cx, 0, 4.75, 3.2, 0.14, K.iron, IN);
    for (let k = 0; k < 9; k++) if (i !== 2 || k < 4) b(cx - 2.1 + k * 0.52, 0, -88.1, 0.1, H, 0.1, K.soot, ING);
    b(cx - 1.2, 0, -91, 1.9, 0.35, 1, K.timber, IN);
    b(cx - 1.2, 0.35, -91, 1.8, 0.14, 0.9, C.wallYellow, { ...ING, shape: 'round' });
    b(cx + 1.6, 0, -91.2, 0.5, 0.5, 0.5, K.oak, { ...IN, shape: 'cyl' });
    for (let k = 0; k < 3; k++) b(cx + 0.6, 1.2 + k * 0.4, -91.66, 0.12, 0.3, 0.06, K.iron, ING);
    if (i === 1) { b(cx + 0.6, 0, -90.4, 0.5, 0.5, 0.5, K.linen, { ...ING, shape: 'sphere' }); b(cx + 0.6, 0.5, -90.4, 0.5, 0.5, 0.5, K.linen, { ...ING, shape: 'cone' }); }
  }
  run('z', -16, -90, 0, 3.7, H, 0.4, K.stoneDark, IN);
  span(-16.2, -15.8, 2.9, H, -88, -85, K.stoneDark, IN);
  // The false wall at the corridor's end: it looks like the rest, and is not there.
  span(-16.15, -15.85, 0, 2.9, -88, -85, K.stoneDark, { ...IN, ghost: true });
  b(-15.7, 1.3, -86.5, 0.05, 0.5, 0.5, K.stone, { ...ING, shape: 'sphere' });
  span(-24.5, -16.2, 0, H, -92, -88, K.stoneDark, IN);
  for (const [x, z, nz] of [[-13.5, -85, -1], [-4, -84, -1], [1, -84, -1], [7, -91.7, 1], [13, -85, -1], [-20, -85, -1], [-8, -92.3, -1], [8, -92.3, -1]] as const) torch(x, 2.2, z, 0, nz, IN);
  // The den: a rug, a chest that glows, candles, a shelf of things confiscated over the years.
  rug(-20.3, 0, -86.5, 5, 2.4, C.roofRed);
  b(-22.6, 0, -86.5, 0.9, 0.7, 1.3, K.timber, IN);
  b(-22.6, 0.7, -86.5, 0.94, 0.14, 1.34, K.brass, ING);
  b(-22.6, 0.84, -86.5, 0.5, 0.3, 0.7, C.portal, { ...INL, shape: 'sphere' });
  for (const z of [-87.7, -85.3]) candleStand(-23.8, 0, z);
  run('x', -87.75, -19.5, 0, 4, 2.2, 0.4, K.timber, IN);
  for (let i = 0; i < 9; i++) b(-21.1 + (i % 5) * 0.8, 0.8 + Math.floor(i / 5) * 0.8, -87.5, 0.3, 0.36, 0.14, r.pick(BREW), { ...INL, shape: i % 2 ? 'sphere' : 'cyl' });
  // Guard room: a table with a game of cards, a brazier, the key board, barrels, a rack of pikes.
  table(9, 0, -88, 2.4, 1.4);
  for (const [dx, nx] of [[-1.7, -1], [1.7, 1]] as const) { chair(9 + dx, 0, -88, nx, 0); sit('Guard room', 9 + dx, 0.5, -88, -nx, 0); }
  for (let i = 0; i < 5; i++) b(8.4 + i * 0.3, 0.8, -88 + (i % 2) * 0.2, 0.2, 0.02, 0.28, i % 2 ? K.linen : C.red, ING);
  candles(9.8, 0.8, -88.3);
  b(5, 0, -90.5, 0.9, 0.7, 0.9, K.iron, { ...IN, shape: 'cyl' });
  b(5, 0.7, -90.5, 0.8, 0.4, 0.8, K.ember, { ...INL, shape: 'dome' });
  b(14.46, 1.3, -88, 0.06, 1, 1.8, K.oak, ING);
  for (let i = 0; i < 6; i++) b(14.4, 1.5 + (i % 2) * 0.4, -88.7 + i * 0.28, 0.05, 0.3, 0.1, K.brass, ING);
  for (let i = 0; i < 3; i++) barrel(13.6, 0, -91.1 + i * 0.95);
  for (let i = 0; i < 4; i++) { b(3.6, 0, -90.9 + i * 0.4, 0.07, 2.7, 0.07, K.timber, ING); b(3.6, 2.7, -90.9 + i * 0.4, 0.2, 0.4, 0.2, C.metal, { ...ING, shape: 'cone' }); }
  post('Undercroft guard', 5.2, 0, -88.9, 0, 1);
  // The vault: an antechamber, then the round door standing open and the academy's hoard behind it.
  b(3.5, 0, -99.3, 0.5, 3.4, 2.6, K.brass, { ...IN, shape: 'sphere' });
  b(3.82, 1.2, -99.3, 0.2, 1, 1, K.iron, { ...ING, shape: 'sphere' });
  for (const z of [-97.8, -95]) b(3.36, 0, z, 0.2, 3.4, 0.3, K.iron, ING);
  rug(9, 0, -96.3, 6, 4, K.night);
  armour(13.6, 0, -94, -1, 0);
  armour(13.6, 0, -98.8, -1, 0);
  for (let i = 0; i < 9; i++) {
    const x = -22 + (i % 5) * 4.6 + r.range(-0.6, 0.6), z = i < 5 ? -98.6 : -94.2, s = r.range(0.7, 1.1);
    b(x, 0, z, 2.2 * s, 0.9 * s, 1.9 * s, K.brass, { ...IN, shape: 'dome' });
    b(x + 0.3, 0.5 * s, z - 0.2, 0.9 * s, 0.6 * s, 0.9 * s, C.yellow, { ...INL, shape: 'dome' });
    for (let k = 0; k < 3; k++) b(x + r.range(-1.4, 1.4), 0, z + r.range(-1, 1), 0.3, 0.3, 0.3, r.pick([C.red, C.portal, C.blue, C.pink]), { ...INL, shape: 'sphere' });
  }
  for (const [x, z] of [[0.6, -93.2], [-1, -93.1], [1.2, -99.8]] as const) { trunk(x, 0, z, 'x', IN, K.timber); b(x, 0.58, z, 0.7, 0.2, 0.4, C.yellow, { ...INL, shape: 'round' }); }
  for (let i = 0; i < 4; i++) {
    b(-18 + i * 6, 0, -99.9, 1, 1.3, 0.8, K.stoneDark, IN);
    b(-18 + i * 6, 1.3, -99.9, 0.6, 0.7, 0.5, [K.brass, C.portal, C.pink, K.glow][i]!, { ...INL, shape: ['cone', 'sphere', 'dome', 'cyl'][i] as Block['shape'] });
  }
  chandelier(-10, H, -96.3, 1.2, 0.8, 6);
  chandelier(8, H, -88, 0.8, 0.7, 5);
}

// --- The great keep ----------------------------------------------------------------------------------------------------------------

/** Rise of one step of the grand stair: thirty-six of them from the hall floor to the gallery. */
const RISE = (KEEP.l1 - UP) / 36;

/** A stepped stone balustrade beside a flight (see flight()): one block to every two steps, a metre above their tops. */
function banister(x: number, z: number, y0: number, dx: number, dz: number, n: number, rise: number, tread: number, base: number): void {
  for (let i = 0; i < n; i += 2) {
    const m = (i + 1) * tread, top = y0 + (i + 2) * rise + 1;
    b(x + dx * m, base, z + dz * m, dx ? tread * 2 : 0.4, top - base, dz ? tread * 2 : 0.4, K.stone, IN);
  }
}

/** The shell of the great keep: walls, floors, roof, turrets, windows, and the spire over it all. */
function keepShell(): void {
  const { x0, x1, z0, z1, l1, l2, roof } = KEEP, H = roof - UP;
  wall('x', z1 - 1, x0, x1, UP, H, 2, K.stone, [door(-2.5, 5, 5.4), door(-1.5, 3, 3.2, l1 - UP)]);
  run('x', z0 + 1, 0, UP, 60, H, 2, K.stone);
  for (const x of [x0 + 1, x1 - 1]) run('z', x, (z0 + z1) / 2, UP, z1 - z0 - 4, H, 2, K.stone);
  // The porch: a pointed head over the great door, torches, the academy's banner either side.
  b(0, UP + 5.4, z1 + 0.04, 6.4, 2.2, 0.08, K.stoneLight, { ghost: true, shape: 'prismZ' });
  for (const s of [-1, 1]) {
    b(s * 2.9, UP, z1 + 0.04, 0.8, 5.6, 0.08, K.stoneLight, G);
    torch(s * 4, UP + 3, z1, 0, 1);
    b(s * 2.44, UP, z1 - 1, 0.24, 5, 1.9, K.timber);
  }
  // Floors. The stair hall in the middle is open from the ground to the underside of the second floor.
  for (const s of [-1, 1]) {
    span(s < 0 ? x0 + 2 : 16, s < 0 ? -16 : x1 - 2, l1 - 0.3, l1, z0 + 2, z1 - 2, K.plank, IN);
    span(s < 0 ? -16 : 12, s < 0 ? -12 : 16, l1 - 0.3, l1, -120, -110, K.stone, IN);
  }
  span(-16, 16, l1 - 0.3, l1, -110, z1 - 2, K.stone, IN);
  const sx = x1 - 2 - SHAFT, sz = z1 - 2 - SHAFT;
  for (const y of [l2, roof]) {
    span(x0 + 2, sx - 0.45, y - 0.3, y, z0 + 2, z1 - 2, y === roof ? K.stone : K.plank, y === roof ? {} : IN);
    span(sx - 0.45, x1 - 2, y - 0.3, y, z0 + 2, sz - 0.45, y === roof ? K.stone : K.plank, y === roof ? {} : IN);
  }
  // The stair to the second floor and the roof, in the south-east corner, with a cap-house on the leads.
  shaft(sx, sz, l1, 4, [0, 2, 4]);
  run('z', x1 - 1.8, sz + SHAFT / 2, roof, SHAFT + 0.4, 3.2, 0.4, K.stoneDark);
  run('x', z1 - 1.8, sx + SHAFT / 2, roof, SHAFT + 0.4, 3.2, 0.4, K.stoneDark);
  span(sx - 0.5, x1 - 1.5, roof + 3.2, roof + 3.5, sz - 0.5, z1 - 1.5, K.stoneLight);
  b(sx + SHAFT / 2, roof + 3.5, sz + SHAFT / 2, 5.8, 3, 5.8, K.violet, { shape: 'cone' });
  // Battlements, corner turrets corbelled out from the walls, chimneys.
  crenels('x', z1 - 0.25, x0, x1, roof);
  crenels('x', z0 + 0.25, x0, x1, roof);
  crenels('z', x0 + 0.25, z0 + 0.5, z1 - 0.5, roof);
  crenels('z', x1 - 0.25, z0 + 0.5, z1 - 0.5, roof);
  for (const sx2 of [-1, 1]) for (const sz2 of [-1, 1]) {
    // They stand just clear of the rooms inside: the walls' own corners carry them.
    const x = sx2 * 31.5, z = -126 + sz2 * 25.5, h = sz2 < 0 ? 62 : 56;
    b(x, 30, z, 6.8, h - 30, 6.8, K.stoneDark, CYL);
    b(x, 27.6, z, 5, 2.4, 5, K.stone, { shape: 'cyl', ghost: true });
    b(x, 25.6, z, 3, 2, 3, K.stone, { shape: 'cyl', ghost: true });
    b(x, h - 2.4, z, 7.8, 2.4, 7.8, K.stone, CYL);
    b(x, h, z, 9, sz2 < 0 ? 14 : 12, 9, sz2 < 0 ? K.violet : K.slate, { shape: 'cone' });
    b(x, h + (sz2 < 0 ? 13.8 : 11.8), z, 0.6, 0.6, 0.6, K.brass, { shape: 'sphere', ghost: true });
    for (const y of [34, 42, 50]) for (const [nx, nz] of FACES) if (nx === sx2 || nz === sz2) b(x + nx * 3.38, y, z + nz * 3.38, nz ? 0.8 : 0.1, 2.2, nx ? 0.8 : 0.1, K.glow, LIT);
  }
  for (const z of [-117, -137]) {
    b(x1 - 1, roof, z, 2.2, 7, 2.2, K.stoneDark);
    b(x1 - 1, roof + 7, z, 2.6, 0.4, 2.6, K.stoneLight, G);
  }
  // Buttresses up the faces, string courses at the floors.
  for (const x of [-20, -7, 7, 20]) for (const [z, n] of [[z1, 1], [z0, -1]] as const) {
    b(x, UP, z + n * 0.6, 1.8, 30, 1.2, K.stoneDark);
    b(x, UP + 30, z + n * 0.5, 1.8, 2.4, 1, K.stoneLight, { ghost: true, shape: 'prismX' });
  }
  for (const z of [-138, -126, -114]) for (const s of [-1, 1]) {
    b(s * 30.6, UP, z, 1.2, 30, 1.8, K.stoneDark);
    b(s * 30.5, UP + 30, z, 1, 2.4, 1.8, K.stoneLight, { ghost: true, shape: 'prismZ' });
  }
  for (const y of [l1, l2, roof - 0.5]) {
    for (const [z, n] of [[z1, 1], [z0, -1]] as const) b(0, y - 0.4, z + n * 0.08, 60.4, 0.4, 0.16, K.stoneLight, G);
    for (const s of [-1, 1]) b(s * 30.08, y - 0.4, -126, 0.16, 0.4, 48.4, K.stoneLight, G);
  }
  // Windows: tall lights to the ground floor, two rows of lancets above; two great stained lights flank the bridge, and
  // the great north window fills the end of the stair hall.
  for (const [z, n] of [[z1, 1], [z0, -1]] as const) for (const x of [-25, -14.6, 14.6, 25]) {
    lancet(x, UP + 4, z, 1.8, 7, 0, n);
    for (const y of [l1 + 2.4, l2 + 2.4]) lancet(x, y, z, 1.4, 3.6, 0, n);
  }
  for (const s of [-1, 1]) {
    for (const z of [-144, -132, -120, -108]) {
      lancet(s * 30, UP + 4, z, 1.8, 7, s, 0);
      for (const y of [l1 + 2.4, l2 + 2.4]) lancet(s * 30, y, z, 1.4, 3.6, s, 0);
    }
    stained(s * 10.3, UP + 8.5, z1, 3.2, 20, 0, 1, s < 0 ? 0 : 3);
    stained(s * 10.3, l1 + 1, z1 - 2, 3.2, 6, 0, -1, s < 0 ? 0 : 3, IN);
    for (const y of [l2 + 2.4]) lancet(s * 4.5, y, z1, 1.4, 3.6, 0, 1);
  }
  greatWindow(0, UP + 7, z0, 11, 25, -1, 1);
  greatWindow(0, UP + 7, z0 + 2, 11, 17, 1, 1, IN);
  for (const x of [-10, 10]) lancet(x, l2 + 2.4, z0, 1.4, 3.6, 0, -1);
}

/** The spire: a square tower through the keep's roof with a clock on every face, a belfry, and a tall hat over a lantern stage. */
function spire(): void {
  const y0 = KEEP.roof, bel = y0 + 6 * TURN, top = bel + 8.6, cz = -126;
  wall('x', cz + 8.25, -9, 9, y0, top - y0, 1.5, K.stone, [door(-1, 2, 3), { from: -5, to: 5, y0: bel - y0 + 1.2, y1: bel - y0 + 6.6 }]);
  wall('x', cz - 8.25, -9, 9, y0, top - y0, 1.5, K.stone, [{ from: -5, to: 5, y0: bel - y0 + 1.2, y1: bel - y0 + 6.6 }]);
  for (const s of [-1, 1]) wall('z', s * 8.25, cz - 7.5, cz + 7.5, y0, top - y0, 1.5, K.stone, [{ from: cz - 5, to: cz + 5, y0: bel - y0 + 1.2, y1: bel - y0 + 6.6 }]);
  const sx = 7.5 - SHAFT, sz = cz + 7.5 - SHAFT;
  shaft(sx, sz, y0, 6, [0, 6]);
  span(-7.5, sx - 0.45, bel - 0.3, bel, cz - 7.5, cz + 7.5, K.plank, IN);
  span(sx - 0.45, 7.5, bel - 0.3, bel, cz - 7.5, sz - 0.45, K.plank, IN);
  span(sx - 0.45, 7.5, bel + 3.2, bel + 3.4, sz - 0.45, cz + 7.5, K.timber, IN);
  for (const [nx, nz] of FACES) {
    const x = nx * 9.02, z = cz + nz * 9.02;
    const on = (off: number, dy: number, ww: number, hh: number, color: number, extra: X, side = 0): void => b(x + nx * off + (nz ? side : 0), y0 + 14 + dy, z + nz * off + (nx ? side : 0), nz ? ww : 0.1, hh, nx ? ww : 0.1, color, extra);
    on(0, 0, 9.6, 9.6, K.stoneLight, { ghost: true, shape: 'sphere' });
    on(0.05, 0.5, 8.6, 8.6, K.glow, { ...LIT, shape: 'sphere' });
    on(0.11, 4.7, 0.34, 3.6, K.soot, G);
    on(0.11, 4.6, 2.6, 0.34, K.soot, G, 1.2);
    on(0.13, 4.4, 0.8, 0.8, K.brass, { ghost: true, shape: 'sphere' });
    for (let i = 0; i < 12; i++) on(0.1, 4.6 + Math.cos(i * 0.5236) * 3.8, 0.3, 0.5, K.soot, G, Math.sin(i * 0.5236) * 3.8);
    for (const y of [3, 8.5]) for (const s of [-1, 1]) slit(x - nx * 0.02 + (nz ? s * 5.5 : 0), y0 + y, z - nz * 0.02 + (nx ? s * 5.5 : 0), nx, nz);
    b(x + nx * 0.05, bel + 6.6, z + nz * 0.05, nz ? 10.4 : 0.1, 2.4, nx ? 10.4 : 0.1, K.stoneLight, { ghost: true, shape: nz ? 'prismZ' : 'prismX' });
  }
  // The bell and its frame, seen through the belfry arches.
  b(0, bel + 6.3, cz, 13, 0.5, 0.5, K.timber, G);
  b(-1, bel + 3.2, cz, 3.6, 3.1, 3.6, K.brass, { shape: 'dome', ghost: true });
  b(-1, bel + 2.5, cz, 0.6, 0.9, 0.6, K.iron, { shape: 'sphere', ghost: true });
  // Cornice, corner pinnacles, the lantern stage and the hat.
  b(0, top, cz, 19.6, 0.9, 19.6, K.stoneLight);
  for (const sx2 of [-1, 1]) for (const sz2 of [-1, 1]) {
    b(sx2 * 8.4, top + 0.9, cz + sz2 * 8.4, 2.6, 3, 2.6, K.stone, CYL);
    b(sx2 * 8.4, top + 3.9, cz + sz2 * 8.4, 3.4, 9, 3.4, K.slate, { shape: 'cone' });
  }
  b(0, top + 0.9, cz, 13.4, 9.5, 13.4, K.stoneDark, CYL);
  for (let i = 0; i < 8; i++) b(Math.cos(i * 0.785) * 6.7, top + 3, cz + Math.sin(i * 0.785) * 6.7, 1.2, 4.4, 1.2, K.glow, { ...LIT, shape: 'round' });
  b(0, top + 10.4, cz, 15.4, 0.8, 15.4, K.stoneLight, CYL);
  b(0, top + 11.2, cz, 16.4, 37, 16.4, K.violet, { shape: 'cone' });
  b(0, top + 47.6, cz, 1.3, 1.3, 1.3, K.brass, { shape: 'sphere', ghost: true });
  b(0, top + 48.6, cz, 0.2, 2.6, 0.2, K.brass, G);
  // The ringers' room at roof level: ropes, the clock's works, a crate or two.
  paving(-7.5, 7.5, cz - 7.5, cz + 7.5, K.plank, y0, ING);
  for (let i = 0; i < 5; i++) b(-4 + i * 1.1, y0 + 1.4, cz - 2 + (i % 2) * 0.8, 0.07, bel - y0 - 1.7, 0.07, K.linen, ING);
  for (const [x, y, s, c] of [[-7.4, 12, 4.4, K.brass], [-7.4, 8.4, 2.6, K.copper], [-7.4, 15.4, 2, K.iron]] as const) b(x, y0 + y, cz + (s > 3 ? 0 : s > 2.2 ? 2.8 : -2.4), 0.2, s, s, c, { ...ING, shape: 'sphere' });
  bench(-5, y0, cz + 5.6, 3, 'x');
  for (const [x, z] of [[-6.4, cz - 6.4], [-5.3, cz - 6.5], [-6.3, cz - 5.3]] as const) b(x, y0, z, 0.9, 0.9, 0.9, K.oak, IN);
  torch(-7.5, y0 + 2.4, cz + 4, 1, 0, IN);
  // Up on the leads: lamps, and the academy's flag.
  for (const [x, z] of [[-20, -110], [20, -142], [-20, -142], [12, -108]] as const) lantern(x, z, y0, 2.4);
}

/** The grand staircase hall: three flights and two landings up to the gallery, under the great north window. */
function stairHall(): void {
  const r = new Rng(8801), l1 = KEEP.l1, ceil = KEEP.l2 - 0.3, y1 = UP + 14 * RISE, y2 = UP + 22 * RISE;
  span(-5.6, 5.6, y1, y1 + 1, -137, -136.6, K.stone, IN);
  for (const s of [-1, 1]) wall('z', s * 16.5, -148, -104, UP, ceil - UP, 1, K.stone, [door(-145.5, 2.4, 3.2), door(-114.5, 3, 3.6), door(-114, 2.4, 3.2, l1 - UP)], IN);
  paving(-16, 16, -148, -104, K.flag, UP, ING);
  rug(0, UP + 0.04, -112.5, 5, 13, C.violet);
  // The flights.
  flight(0, -120, UP, 0, -1, 14, 8, RISE, 0.8, K.stoneLight, IN);
  span(-5.6, 5.6, UP, y1, -137, -131.2, K.stoneLight, IN);
  for (const s of [-1, 1]) {
    flight(s * 5.6, -134.1, y1, s, 0, 8, 5.8, RISE, 0.8, K.stoneLight, IN, UP);
    span(s < 0 ? -16 : 12, s < 0 ? -12 : 16, UP, y2, -137, -131.2, K.stoneLight, IN);
    flight(s * 14, -131.2, y2, 0, 1, 14, 4, RISE, 0.8, K.stoneLight, IN, UP);
    banister(s * 4.2, -120, UP, 0, -1, 14, RISE, 0.8, UP);
    banister(s * 11.8, -131.2, y2, 0, 1, 14, RISE, 0.8, UP);
    banister(s * 5.6, -131.4, y1, s, 0, 8, RISE, 0.8, UP);
    banister(s * 5.6, -136.8, y1, s, 0, 8, RISE, 0.8, UP);
    span(s < 0 ? -16 : 12, s < 0 ? -12 : 16, y2, y2 + 1, -137, -136.6, K.stone, IN);
    span(s < 0 ? -5.6 : 4.4, s < 0 ? -4.4 : 5.6, y1, y1 + 1, -131.6, -131.2, K.stone, IN);
    // Newel posts with lamps at the foot of each flight.
    for (const [x, y, z] of [[s * 4.2, UP, -119.6], [s * 11.8, l1, -119.6], [s * 5.4, y1, -131.4]] as const) {
      b(x, y, z, 0.6, 1.6, 0.6, K.stoneLight, IN);
      b(x, y + 1.6, z, 0.5, 0.5, 0.5, K.glow, { ...INL, shape: 'sphere' });
    }
    // The gallery's balustrades.
    rail('z', s * 12.08, -119.3, -110, l1);
    rail('x', -109.92, s < 0 ? -12 : 0, s < 0 ? 0 : 12, l1);
    // Along the walls: armour between the doors, portraits up the stairs and round the gallery, tapestries, torches.
    armour(s * 15.2, UP, -107, -s, 0);
    armour(s * 15.2, UP, -117.5, -s, 0);
    armour(s * 15.3, l1, -106, -s, 0);
    for (let i = 0; i < 6; i++) portrait(s * 16, y2 + 2.6 + (i % 2) * 2.3 + i * 0.5, -130 + i * 1.9, -s, 0, i + (s > 0 ? 3 : 0));
    for (let i = 0; i < 3; i++) portrait(s * 16, UP + 4.8, -109.6 + i * 2.2, -s, 0, i + 6);
    tapestry(s * 16, UP + 16.5, -141, -s, 0, 5, 7, s < 0 ? 2 : 4);
    tapestry(s * 16, l1 + 3.6, -117.5, -s, 0, 3.4, 4.6, s < 0 ? 0 : 1);
    for (const z of [-106, -122, -139]) torch(s * 16, UP + 3.2, z, -s, 0, IN);
    for (const z of [-108, -118]) torch(s * 16, l1 + 2.6, z, -s, 0, IN);
    statue(s * 9, UP, -141.5, 0, 1, IN, K.stoneLight, 1.3);
    trunk(s * 13.5, UP, -105.2, 'x');
    trunk(s * 13.2, UP + 0.58, -105.3, 'x', ING);
    trunk(s * 11.9, UP, -105.1, 'x');
  }
  // The founder, three storeys tall, in the apse under the window.
  b(0, UP, -143, 5, 1.6, 4, K.stone, IN);
  b(0, UP + 1.6, -143, 4.4, 8.6, 3.6, K.stoneLight, { ...IN, shape: 'cone' });
  b(0, UP + 9, -143, 2, 2, 2, K.stoneLight, { ...ING, shape: 'sphere' });
  hat(0, UP + 10.7, -143, K.stoneLight, ING, 3.6);
  b(2.6, UP + 1.6, -142.4, 0.3, 11, 0.3, K.stoneLight, ING);
  b(2.6, UP + 12.6, -142.4, 1.1, 1.1, 1.1, K.glow, { ...INL, shape: 'sphere' });
  b(0, UP + 0.4, -140.96, 3, 0.8, 0.06, K.brass, ING);
  for (const s of [-1, 1]) candleStand(s * 3.4, UP, -140.6);
  // High up: chandeliers and the five banners of the academy.
  chandelier(0, ceil, -113, 2.6, 7, 12);
  chandelier(0, ceil, -127, 2.2, 5, 10);
  for (let i = 0; i < 5; i++) banner(-8 + i * 4, ceil - 1, -123.5 - (i % 2) * 5, 'x', 2.2, 6, i);
  // The notice board by the door, a long-case clock, luggage waiting to be carried up, a cat on the landing.
  b(-9, UP + 1.1, -104.04, 3.4, 1.8, 0.08, K.oak, ING);
  for (let i = 0; i < 8; i++) b(-10.3 + (i % 4) * 0.86, UP + 1.3 + Math.floor(i / 4) * 0.8, -104.1, 0.6, 0.55, 0.04, r.pick([K.linen, C.yellow, C.pink, K.linen]), ING);
  b(9, UP, -104.5, 0.9, 2.8, 0.7, K.timber, IN);
  b(9, UP + 1.9, -104.87, 0.6, 0.6, 0.06, K.linen, { ...ING, shape: 'sphere' });
  b(9, UP + 0.6, -104.87, 0.14, 1, 0.06, K.brass, ING);
  cat(-4.6, y1, -135.6, K.soot);
  bookPile(r, 4.8, y1, -136.2, 5);
  bench(-6.5, l1, -104.9, 3, 'x');
  for (const u of [-0.8, 0.8]) sit('Stair hall', -6.5 + u, l1 + 0.5, -104.9, 0, -1);
  post('Keep porter', 3.6, UP, -106.5, 0, -1);
}

/** The rooms of the great keep, either side of the stair hall and above it. */
function keepRooms(): void {
  const r = new Rng(4242), l1 = KEEP.l1, l2 = KEEP.l2, c0 = l1 - 0.3, c1 = l2 - 0.3, c2 = KEEP.roof - 0.3;
  // Cross walls: the west wing is two rooms below the long gallery, the east wing two rooms on both floors.
  wall('x', -126, -28, -17, UP, c0 - UP, 1, K.stone, [door(-23.5, 2.4, 3.2)], IN);
  wall('x', -126, 17, 28, UP, c1 - UP, 1, K.stone, [door(17.6, 2, 3.2), door(18, 2, 3.2, l1 - UP)], IN);

  // --- Ground floor, west: the armoury. Pikes and wands in racks, a row of armour, shields, a banner of every device.
  paving(-28, -17, -125.5, -104, K.flag, UP, ING);
  for (let i = 0; i < 5; i++) armour(-26.8, UP, -122.5 + i * 3.6, 1, 0);
  for (let k = 0; k < 2; k++) {
    const z = -118 + k * 8;
    run('z', -20.5, z, UP, 5, 0.9, 0.5, K.timber, IN);
    run('z', -20.5, z, UP + 2, 5, 0.12, 0.3, K.timber, ING);
    for (let i = 0; i < 9; i++) {
      b(-20.5, UP + 0.9, z - 2.1 + i * 0.52, 0.07, 2.4 + (i % 3) * 0.3, 0.07, K.oak, ING);
      b(-20.5, UP + 3.3 + (i % 3) * 0.3, z - 2.1 + i * 0.52, 0.2, 0.42, 0.2, i % 2 ? C.metal : K.brass, { ...ING, shape: 'cone' });
    }
  }
  for (let i = 0; i < 6; i++) {
    const z = -123.5 + i * 3.4;
    b(-17.06, UP + 4.6, z, 0.08, 1.5, 1.3, CLOTH[i % 5]!, { ...ING, shape: 'sphere' });
    b(-17.1, UP + 5.1, z, 0.06, 0.5, 0.5, K.brass, { ...ING, shape: 'sphere' });
    if (i < 5) for (const s of [-1, 1]) b(-17.08, UP + 6.6, z + 1.7 + s * 0.3, 0.06, 2.2, 0.12, C.metal, ING);
  }
  table(-23.5, UP, -107, 5, 1.4, IN, 0.9);
  for (let i = 0; i < 5; i++) b(-25.4 + i * 0.95, UP + 0.9, -107, 0.6, 0.12, 0.18, i % 2 ? K.oak : C.metal, ING);
  for (const [x, z] of [[-27.2, -105], [-26.2, -105], [-27.2, -106.2]] as const) barrel(x, UP, z);
  for (let i = 0; i < 5; i++) b(-26.9 + r.range(-0.2, 0.2), UP + 1, -105.4 + r.range(-0.3, 0.3), 0.06, 1.3, 0.06, K.oak, ING);
  trunk(-18.2, UP, -124.4, 'z');
  for (let i = 0; i < 3; i++) banner(-22.5, c0 - 0.6, -122 + i * 7, 'x', 2, 4.4, i + 1);
  chandelier(-22.5, c0, -114.5, 1.6, 6, 8);
  for (const z of [-109, -121]) torch(-28, UP + 3, z, 1, 0, IN);
  post('Armourer', -23.5, UP, -108.6, 0, 1);

  // --- Ground floor, west: the trophy room. Cups under glass, the hourglasses of the five houses, something's skull.
  paving(-28, -17, -148, -126.5, K.plank, UP, ING);
  rug(-22.5, UP + 0.04, -137, 5, 14, K.night);
  for (let i = 0; i < 4; i++) for (const x of [-26.6, -18.4]) {
    const z = -144.5 + i * 4.6;
    if (!i && x > -20) continue;
    b(x, UP, z, 1.3, 1, 1.3, K.timber, IN);
    b(x, UP + 1, z, 1.2, 1.1, 1.2, C.glass, IN);
    b(x, UP + 1.05, z, 0.3, 0.3, 0.3, K.brass, { ...ING, shape: 'cyl' });
    b(x, UP + 1.3, z, 0.6, 0.6, 0.6, (i + (x < -20 ? 0 : 1)) % 3 ? K.brass : C.metal, { ...ING, shape: i % 2 ? 'dome' : 'sphere' });
  }
  for (let i = 0; i < 5; i++) {
    const x = -26 + i * 1.75;
    b(x, UP, -147.4, 1.1, 0.5, 0.9, K.timber, IN);
    b(x, UP + 0.5, -147.4, 0.7, 3.2, 0.7, C.glass, { ...IN, shape: 'cyl' });
    b(x, UP + 0.55, -147.4, 0.56, 0.6 + ((i * 7) % 5) * 0.5, 0.56, CLOTH[i]!, { ...INL, shape: 'cyl' });
    b(x, UP + 3.7, -147.4, 0.9, 0.2, 0.9, K.brass, { ...ING, shape: 'cyl' });
  }
  b(-22.5, UP + 6, -127.1, 3.6, 2, 0.4, K.linen, { ...ING, shape: 'round' });
  for (const s of [-1, 1]) { b(-22.5 + s * 0.8, UP + 6.9, -127.36, 0.7, 0.7, 0.1, K.soot, { ...ING, shape: 'sphere' }); b(-22.5 + s * 1.9, UP + 7.6, -127.1, 0.4, 1.6, 0.4, K.linen, { ...ING, shape: 'cone' }); }
  for (let i = 0; i < 6; i++) b(-24.2 + i * 0.68, UP + 5.6, -127.36, 0.3, 0.6, 0.1, K.linen, { ...ING, shape: 'cone' });
  for (let i = 0; i < 8; i++) b(-27.94, UP + 2.2 + (i % 2) * 1.4, -145 + i * 2.2, 0.08, 0.9, 1.2, i % 3 ? K.brass : K.oak, { ...ING, shape: i % 2 ? 'box' : 'sphere' });
  statue(-22.5, UP, -131, 0, -1, IN, K.brass, 0.9);
  chandelier(-22.5, c0, -138, 1.6, 6, 8);
  for (const z of [-131, -143]) torch(-28, UP + 3, z, 1, 0, IN);

  // --- Ground floor, east: the charms classroom. Desks in rows, a feather over every one, cushions for the falls.
  paving(17, 28, -125.5, -104, K.plank, UP, ING);
  board(23.5, UP, -125.5, 0, 1, 6);
  beginClass('Knacks', 23.5, UP, -124.2, 0, 1);
  table(23.5, UP, -122.4, 3, 1.1);
  bookPile(r, 24.4, UP + 0.8, -122.4, 4);
  b(22.7, UP + 0.8, -122.4, 0.4, 0.4, 0.4, K.glow, { ...INL, shape: 'sphere' });
  for (const x of [20.4, 25]) for (const z of [-118.5, -115.3, -112.1, -108.9]) {
    desk2(r, 'Knacks', x, UP, z, 0, -1);
    b(x - 0.5, UP + 2 + ((x + z) % 3) * 0.3, z, 0.5, 0.06, 0.14, K.linen, { ...ING, shape: 'round' });
  }
  endClass();
  for (let i = 0; i < 7; i++) b(26.6 + (i % 2) * 0.7, UP + Math.floor(i / 2) * 0.32, -105.2 + (i % 3) * 0.5, 0.9, 0.34, 0.9, CLOTH[i % 5]!, { ...ING, shape: 'round' });
  bookcase(r, 27.5, UP, -121, 6, 'z', 3.6, 0.7, -1);
  for (const z of [-110, -120]) torch(28, UP + 3, z, -1, 0, IN);
  tapestry(17, UP + 4.2, -120.5, 1, 0, 4, 5, 3);

  // --- Ground floor, east: the alchemy laboratory. A furnace, a still, benches of glassware.
  paving(17, 28, -148, -126.5, K.flag, UP, ING);
  hearth(28, UP, -137, -1, 0, 4.4, c0 - UP);
  beginClass('Loud Chemistry', 22.5, UP, -129, 0, -1);
  for (const x of [20, 25]) for (const z of [-133, -138.5, -144]) {
    table(x, UP, z, 3, 1.2, IN, 0.95, K.timber);
    b(x - 0.9, UP + 0.95, z, 0.5, 0.5, 0.5, r.pick(BREW), { ...INL, shape: 'sphere' });
    b(x - 0.9, UP + 1.4, z, 0.14, 0.4, 0.14, C.glass, ING);
    b(x, UP + 0.95, z + 0.2, 0.3, 0.6, 0.3, r.pick(BREW), { ...INL, shape: 'cone' });
    b(x + 0.9, UP + 0.95, z - 0.1, 0.4, 0.3, 0.4, K.copper, { ...ING, shape: 'dome' });
    b(x + 0.4, UP + 1.25, z, 1, 0.06, 0.06, K.copper, ING);
    post('Loud Chemistry', x, UP, z - 1.1, 0, 1);
  }
  endClass();
  b(18.6, UP, -147, 1.8, 2.6, 1.6, K.copper, { ...IN, shape: 'cyl' });
  b(18.6, UP + 2.6, -147, 1.8, 1.1, 1.6, K.copper, { ...ING, shape: 'cone' });
  for (let i = 0; i < 4; i++) b(20 + i * 0.3, UP + 3.4 - i * 0.6, -147, 0.5, 0.1, 0.1, K.copper, ING);
  b(21.2, UP, -147, 0.8, 1, 0.8, K.oak, { ...IN, shape: 'cyl' });
  jars('x', -147.7, 22.5, 27.5, UP, 1, r);
  jars('z', 17.3, -142, -134, UP, 1, r);
  cauldron(26, UP, -129.5, 0.8, C.pink);
  for (const z of [-131, -144]) torch(28, UP + 3, z, -1, 0, IN);

  // --- First floor, west: the long gallery. Portraits both sides, armour and statues by turns, window seats.
  paving(-28, -17, -148, -104, K.plank, l1, ING);
  rug(-22.5, l1 + 0.04, -126, 3, 40, C.roofRed);
  for (let i = 0; i < 9; i++) {
    const z = -145 + i * 4.8;
    if (i % 2) armour(-27.2, l1, z, 1, 0); else statue(-27, l1, z, 1, 0, IN, i % 4 ? K.stoneLight : K.brass, 0.8);
    portrait(-28, l1 + 4.4, z + 2.4, 1, 0, i);
    if (Math.abs(z + 113) > 2.6) portrait(-17, l1 + 2.2 + (i % 2) * 2.2, z + 1.2, -1, 0, i + 3);
  }
  for (const z of [-140, -128, -108]) {
    bench(-18, l1, z, 3, 'z', IN, K.oak);
    for (const u of [-0.8, 0.8]) sit('Long Gallery', -18, l1 + 0.5, z + u, -1, 0);
  }
  cat(-18, l1 + 0.5, -126.8, C.tangerine, -1);
  b(-22.5, l1, -147, 1, 0.9, 1, K.timber, { ...IN, shape: 'cyl' });
  b(-22.5, l1 + 0.9, -147, 1.5, 1.5, 1.5, K.teal, { ...IN, shape: 'sphere' });
  b(-22.5, l1 + 1.6, -147, 1.7, 0.08, 1.7, K.brass, { ...ING, shape: 'cyl' });
  for (const z of [-140, -126, -112]) chandelier(-22.5, c1, z, 1.3, 3, 6);
  tapestry(-22.5, l1 + 2.6, -104, 0, -1, 5, 5, 2);

  // --- First floor, east: the senior snug. A fire, fat chairs, shelves, a game on the low table.
  paving(17, 28, -125.5, -104, K.plank, l1, ING);
  hearth(28, l1, -117, -1, 0, 4.4, c1 - l1);
  rug(23.4, l1 + 0.04, -117, 6, 7, C.roofRed);
  for (const [x, z, nx, nz, c] of [[24.4, -120.4, 0, -1, C.violet], [24.4, -113.6, 0, 1, C.teal], [21.2, -118.6, -1, 0, C.tangerine], [21.2, -115.4, -1, 0, C.pink], [19, -108.4, -1, 0, C.lime], [19, -111, -1, 0, C.violet]] as const) {
    armchair(x, l1, z, nx, nz, c);
    sit('Senior snug', x, l1 + 0.55, z, -nx, -nz);
  }
  b(23.6, l1, -117, 1.4, 0.5, 1.4, K.timber, { ...IN, shape: 'cyl' });
  b(23.6, l1 + 0.5, -117, 1, 0.05, 1, K.soot, ING);
  for (let i = 0; i < 6; i++) b(23.3 + (i % 3) * 0.3, l1 + 0.55, -117.2 + Math.floor(i / 3) * 0.4, 0.12, 0.2 + (i % 2) * 0.1, 0.12, i % 2 ? K.linen : C.violet, { ...ING, shape: 'cone' });
  cat(26.6, l1, -114.6, K.stoneLight, -1);
  bookcase(r, 24, l1, -124.9, 7, 'x', 4, 0.7, 1);
  table(18.6, l1, -121.5, 1.4, 2.4);
  bookPile(r, 18.6, l1 + 0.8, -121, 5);
  candles(18.6, l1 + 0.8, -122.2);
  trunk(18.4, l1, -104.6, 'x');
  chandelier(22.5, c1, -114, 1.4, 3, 6);
  tapestry(17, l1 + 2.4, -108, 1, 0, 3.4, 4.6, 0);

  // --- First floor, east: the infirmary. Six beds behind screens, the matron's desk, a cabinet of remedies.
  paving(17, 28, -148, -126.5, C.floorTile, l1, ING);
  for (let i = 0; i < 3; i++) {
    const z = -144.5 + i * 5.2;
    bed(26.5, l1, z, 1, 0, K.linen);
    bed(18.5, l1, z + 1.6, -1, 0, K.linen);
    b(24.6, l1, z + 1.7, 2.2, 2, 0.08, C.wallBlue, IN);
    b(20.4, l1, z + 3.3, 2.2, 2, 0.08, C.wallBlue, IN);
  }
  table(22.5, l1, -128.6, 2.6, 1.2);
  chair(22.5, l1, -127.5, 0, 1);
  candles(23.3, l1 + 0.8, -128.6);
  jars('x', -147.7, 20, 25, l1, 1, r);
  post('Matron', 22.5, l1, -130.2, 0, -1);
  chandelier(22.5, c1, -138, 1.4, 3, 6);

  // --- Second floor: the hall of stars, one great room for duels, dances and examinations.
  paving(-28, 28, -148, -104, K.plank, l2, ING);
  for (const x of [-16.5, 16.5]) for (const z of [-140, -126, -112]) {
    b(x, l2, z, 1.2, c2 - l2, 1.2, K.stoneLight, IN);
    b(x, c2 - 1, z, 1.8, 1, 1.8, K.stone, ING);
  }
  span(-2, 2, l2, l2 + 0.35, -142, -112, K.oak, IN);
  rug(0, l2 + 0.35, -127, 3.4, 29.4, K.night, ING, C.violet);
  for (const z of [-141.5, -112.5]) b(0, l2 + 0.37, z, 2.6, 0.03, 0.4, K.brass, ING);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 2; k++) for (const z of [-136, -127, -118]) {
      const x = s * (6.5 + k * 1.6);
      if (k) span(x - 0.8, x + 0.8, l2, l2 + 0.4, z - 3.6, z + 3.6, K.timber, IN);
      bench(x, l2 + k * 0.4, z, 7, 'z', IN, K.oak);
      for (let u = -2.8; u <= 2.8; u += 1.4) sit('Hall of Stars', x, l2 + k * 0.4 + 0.5, z + u, -s, 0);
    }
    for (const z of [-146.6, -105.4]) statue(s * 19.5, l2, z, 0, z < -126 ? 1 : -1, IN);
    for (let i = 0; i < 4; i++) banner(s * 27.9, c2 - 0.8, -142 + i * 9.6, 'z', 2.4, 5, i + (s > 0 ? 2 : 0));
    for (const z of [-137, -115]) torch(s * 28, l2 + 3, z, -s, 0, IN);
    armour(s * 26.6, l2, -126, -s, 0);
  }
  span(-7, 7, l2, l2 + 0.4, -148, -144.5, K.stoneLight, IN);
  for (let i = 0; i < 3; i++) {
    chair(-2.4 + i * 2.4, l2 + 0.4, -146.6, 0, -1, IN, i === 1 ? 2.4 : 1.6, i === 1 ? C.violet : K.timber);
    sit('Hall of Stars dais', -2.4 + i * 2.4, l2 + 0.9, -146.6, 0, 1);
  }
  tapestry(0, l2 + 3.6, -148, 0, 1, 6, 4.6, 4);
  for (const x of [-9, 9]) for (const z of [-138, -116]) chandelier(x, c2, z, 2, 3.4, 10);
  for (let i = 0; i < 40; i++) b(r.range(-27, 27), c2 - 0.06, r.range(-147, -105), 0.16, 0.05, 0.16, K.glow, { ...INL, shape: 'sphere' });
  post('Duelling master', 0, l2 + 0.35, -127, 0, 1);
}

/** The assembly hall on the west side of the upper court: a tall nave with flying buttresses and a great south window. */
function assemblyHall(): void {
  const X0 = -64, X1 = -42, Z0 = -146, Z1 = -104, H = 18, top = UP + H, cx = -53;
  wall('x', Z1 - 0.75, X0, X1, UP, H, 1.5, K.stone, [door(cx - 1.5, 3, 4.2)]);
  run('x', Z0 + 0.75, cx, UP, 22, H, 1.5, K.stone);
  run('z', X0 + 0.75, -125, UP, 39, H, 1.5, K.stone);
  wall('z', X1 - 0.75, Z0 + 1.5, Z1 - 1.5, UP, H, 1.5, K.stone, [door(-127, 2, 3.2)]);
  b(cx, top, -125, 23.4, 12, 43, K.slate, { shape: 'prismZ' });
  for (const [z, n] of [[Z1, 1], [Z0, -1]] as const) b(cx, top, z + n * 0.52, 22, 11.4, 0.1, K.stone, { ghost: true, shape: 'prismZ' });
  b(cx, top + 11.7, -125, 0.5, 0.4, 43.4, K.stoneLight, G);
  b(cx, top + 10.5, -125, 3.4, 4, 3.4, K.stoneDark);
  b(cx, top + 14.5, -125, 4.4, 15, 4.4, K.violet, { shape: 'cone' });
  b(cx, top + 29.3, -125, 0.5, 0.5, 0.5, K.brass, { shape: 'sphere', ghost: true });
  b(cx, UP + 4.2, Z1 + 0.04, 4.2, 1.4, 0.08, K.stoneLight, { ghost: true, shape: 'prismZ' });
  for (const s of [-1, 1]) torch(cx + s * 2.6, UP + 2.6, Z1, 0, 1);
  greatWindow(cx, UP + 6.6, Z1, 9, 19, 1, 4);
  greatWindow(cx, UP + 6.6, Z1 - 1.5, 9, 19, -1, 4, IN);
  greatWindow(cx, UP + 8, Z0, 7, 15, -1, 2);
  // Flying buttresses: piers standing clear of the walls with stepped flyers over to them, a pinnacle on each.
  for (const z of [-111, -120, -130, -139]) for (const s of [-1, 1]) {
    const px = s < 0 ? X0 - 4.6 : X1 + 4.6, wx0 = s < 0 ? X0 : X1;
    b(px, UP, z, 1.8, 13, 1.8, K.stoneDark);
    b(px, UP + 13, z, 2.2, 0.5, 2.2, K.stoneLight, G);
    b(px, UP + 13.5, z, 1.4, 4.5, 1.4, K.slate, { shape: 'cone' });
    for (let k = 0; k < 3; k++) b(wx0 + s * (0.7 + k * 1.3), UP + 14.6 - k * 1.5, z, 1.5, 1.3, 0.9, K.stone, G);
  }
  // Stained lights between the buttresses, inside and out.
  for (const [i, z] of [-107, -115.5, -125, -134.5, -143].entries()) {
    stained(X0, UP + 6, z, 2.2, 8, -1, 0, i);
    stained(X0 + 1.5, UP + 6, z, 2.2, 8, 1, 0, i, IN);
    stained(X1, UP + 6, z, 2.2, 8, 1, 0, i + 3);
    stained(X1 - 1.5, UP + 6, z, 2.2, 8, -1, 0, i + 3, IN);
  }
  // Inside: pews either side of the aisle, a dais with the speaker's lectern, the organ on the north wall.
  paving(X0 + 1.5, X1 - 1.5, Z0 + 1.5, Z1 - 1.5, K.flag, UP, ING);
  rug(cx, UP + 0.04, -122.5, 2.4, 32, C.violet);
  for (let i = 0; i < 10; i++) for (const s of [-1, 1]) pew('Assembly Hall', cx + s * 5.3, UP, -110 - i * 2.6, 6, -1);
  span(X0 + 1.5, X1 - 1.5, UP, UP + 0.4, Z0 + 1.5, -137.5, K.stoneLight, IN);
  b(cx, UP + 0.4, -138.6, 0.7, 1.3, 0.7, K.brass, { ...IN, shape: 'cone' });
  b(cx, UP + 1.7, -138.6, 1, 0.1, 0.8, K.timber, ING);
  owl(cx, UP + 1.8, -138.9, 0, 1, K.brass, ING);
  post('Assembly speaker', cx, UP + 0.4, -139.6, 0, 1);
  for (let i = 0; i < 4; i++) {
    const x = cx - 6.6 + i * 4.4;
    chair(x, UP + 0.4, -141.2, 0, -1, IN, 2, i % 3 ? K.timber : C.violet);
    sit('Assembly dais', x, UP + 0.9, -141.2, 0, 1);
  }
  b(cx, UP + 0.4, -144, 4, 1.3, 1, K.timber, IN);
  for (let i = 0; i < 17; i++) {
    const h = 5 + 4.5 * Math.abs(Math.cos(i * 0.39));
    b(cx - 6.4 + i * 0.8, UP + 1.7, -144.2, 0.5, h, 0.5, i % 2 ? K.brass : K.copper, { ...ING, shape: 'cyl' });
    b(cx - 6.4 + i * 0.8, UP + 1.7 + h, -144.2, 0.5, 0.5, 0.5, K.brass, { ...ING, shape: 'cone' });
  }
  for (let i = 0; i < 5; i++) {
    b(cx, top - 1.6, -109 - i * 8, 19, 0.5, 0.5, K.timber, ING);
    for (const s of [-1, 1]) {
      b(cx + s * 4.6, top - 6, -109 - i * 8, 0.06, 4.4, 0.06, K.iron, ING);
      b(cx + s * 4.6, top - 6.6, -109 - i * 8, 0.7, 0.7, 0.7, K.glow, { ...INL, shape: 'round' });
    }
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) banner(cx + s * 9.3, UP + 12, -111.2 - i * 9.4, 'z', 2, 4.6, i + (s > 0 ? 1 : 0));
    for (const z of [-112, -124, -136]) candleStand(cx + s * 1.7, UP, z);
    statue(cx + s * 8, UP, -106.6, 0, -1, IN);
    for (const z of [-120, -139]) torch(cx + s * 9.5, UP + 3, z, -s, 0, IN);
  }
}

/** One of the creatures the bestiary keeps; `kind` picks which. All of them are asleep, or pretending. */
function creature(kind: number, x: number, y: number, z: number): void {
  if (kind === 0) { // a fat furball with ears
    b(x, y, z, 1.8, 1.4, 1.6, C.tangerine, { ...IN, shape: 'sphere' });
    for (const s of [-1, 1]) b(x + s * 0.5, y + 1.2, z + 0.2, 0.4, 0.6, 0.3, C.tangerine, { ...ING, shape: 'cone' });
    for (const s of [-1, 1]) b(x + s * 0.3, y + 0.8, z - 0.76, 0.3, 0.08, 0.06, K.soot, ING);
  } else if (kind === 1) { // a mossy tortoise with a lantern on its back
    b(x, y, z, 2.2, 1.1, 1.8, C.leaf, { ...IN, shape: 'dome' });
    b(x - 1.2, y + 0.1, z, 0.7, 0.5, 0.6, C.leafAlt, { ...ING, shape: 'sphere' });
    b(x, y + 1.05, z, 0.4, 0.5, 0.4, K.glow, { ...INL, shape: 'round' });
    for (const [dx, dz] of [[0.5, 0.4], [-0.4, -0.5], [0.2, -0.3]] as const) b(x + dx, y + 0.9, z + dz, 0.3, 0.3, 0.3, C.pink, { ...ING, shape: 'dome' });
  } else if (kind === 2) { // a nest with one enormous egg
    b(x, y, z, 2.2, 0.6, 2.2, C.wallYellow, { ...IN, shape: 'cyl' });
    b(x, y + 0.3, z, 1.2, 1.7, 1.2, K.teal, { ...IN, shape: 'sphere' });
    for (const [dx, dy, dz] of [[0.3, 1.1, -0.5], [-0.4, 0.8, -0.42], [0, 1.5, -0.4]] as const) b(x + dx, y + dy, z + dz, 0.26, 0.26, 0.1, K.linen, { ...ING, shape: 'sphere' });
  } else { // three eyes on stalks over a puddle of itself
    b(x, y, z, 2, 0.6, 1.8, C.violet, { ...IN, shape: 'dome' });
    for (const [dx, h] of [[-0.5, 1], [0, 1.4], [0.5, 0.9]] as const) {
      b(x + dx, y + 0.4, z, 0.14, h, 0.14, C.violet, ING);
      b(x + dx, y + 0.3 + h, z, 0.4, 0.4, 0.4, K.linen, { ...ING, shape: 'sphere' });
      b(x + dx, y + 0.42 + h, z - 0.17, 0.16, 0.16, 0.1, K.soot, { ...ING, shape: 'sphere' });
    }
  }
}

/** The bestiary on the east side of the upper court: where the care of creatures is taught, among the creatures. */
function bestiary(): void {
  const r = new Rng(6161), X0 = 42, X1 = 64, Z0 = -146, Z1 = -116, H = 7, top = UP + H, cx = 53;
  wall('x', Z1 - 0.5, X0, X1, UP, H, 1, K.stone, [door(51.5, 3, 3.4)]);
  run('x', Z0 + 0.5, cx, UP, 22, H, 1, K.stone);
  wall('z', X0 + 0.5, Z0 + 1, Z1 - 1, UP, H, 1, K.stone, [door(-132, 2, 3.2)]);
  run('z', X1 - 0.5, -131, UP, 28, H, 1, K.stone);
  b(cx, top, -131, 23, 7.5, 31, K.teal, { shape: 'prismZ' });
  for (const [z, n] of [[Z1, 1], [Z0, -1]] as const) b(cx, top, z + n * 0.52, 22, 7.2, 0.1, K.stone, { ghost: true, shape: 'prismZ' });
  b(cx, top + 7.3, -131, 0.5, 0.4, 31.4, K.stoneLight, G);
  b(53, UP + 3.4, Z1 + 0.04, 4.2, 1.2, 0.08, K.stoneLight, { ghost: true, shape: 'prismZ' });
  b(53, top + 1.4, Z1 + 0.6, 2.2, 2.2, 0.1, K.glow, { ...LIT, shape: 'sphere' });
  for (const s of [-1, 1]) torch(53 + s * 2.6, UP + 2.6, Z1, 0, 1);
  for (const z of [-140, -124]) { lancet(X0, UP + 2, z, 1.4, 3, -1, 0); lancet(X1, UP + 2, z, 1.4, 3, 1, 0); }
  for (const x of [46, 60]) { lancet(x, UP + 2, Z1, 1.4, 3, 0, 1); lancet(x, UP + 2, Z0, 1.4, 3, 0, -1); }
  paving(X0 + 1, X1 - 1, Z0 + 1, Z1 - 1, K.plank, UP, ING);
  // Pens along the east wall, each behind a low rail, each with its tenant.
  for (let i = 0; i < 4; i++) {
    const z = -141.5 + i * 6.4;
    run('z', 57.6, z, UP, 6.4, 1.1, 0.14, K.iron, IN);
    for (let k = 0; k < 7; k++) b(57.6, UP, z - 2.8 + k * 0.93, 0.1, 1.5, 0.1, K.soot, ING);
    if (i) run('x', z - 3.2, 60.3, UP, 5.4, 1.4, 0.2, K.timber, IN);
    b(60.3, UP + 0.02, z, 5, 0.1, 5.8, C.wallYellow, { ...ING, shape: 'round' });
    creature(i, 60.4, UP, z);
    b(58.3, UP, z + 2.2, 0.7, 0.4, 0.7, K.oak, { ...IN, shape: 'cyl' });
  }
  run('x', -119.1, 60.3, UP, 5.4, 1.4, 0.2, K.timber, IN);
  // A tank along the north wall, with things in it that give their own light.
  b(49, UP, -143.7, 9, 0.8, 1.8, K.stoneDark, IN);
  b(49, UP + 0.8, -143.7, 9, 2, 1.8, C.glass, IN);
  b(49, UP + 0.85, -143.7, 8.8, 1.7, 1.6, C.water, ING);
  for (let i = 0; i < 9; i++) b(45 + i * 1 + r.range(-0.3, 0.3), UP + 1.1 + r.range(0, 1.2), -142.78, 0.4, 0.22, 0.06, r.pick([C.pink, C.yellow, C.portal, C.tangerine]), { ...INL, shape: 'round' });
  // The class: benches facing a demonstration table with something in a cage on it.
  beginClass('Beast Minding', 50, UP, -136.2, 0, 1);
  table(50, UP, -134.4, 3.4, 1.3, IN, 0.9);
  b(49.4, UP + 0.9, -134.4, 1, 1, 1, K.iron, { ...IN, shape: 'dome' });
  b(49.4, UP + 0.9, -134.4, 0.5, 0.5, 0.5, C.lime, { ...INL, shape: 'sphere' });
  bookPile(r, 51, UP + 0.9, -134.4, 3);
  for (let row = 0; row < 3; row++) for (const x of [47.4, 52.6]) {
    const z = -130.6 + row * 2.6;
    bench(x, UP, z, 4.2, 'x', IN, K.oak);
    for (const u of [-1.4, 0, 1.4]) sit('Beast Minding', x + u, UP + 0.5, z, 0, -1);
  }
  endClass();
  // Perches, hay, feed, buckets, a set of scales.
  perch(44.4, UP, -138.5, 'z', K.oak);
  perch(44.4, UP, -122, 'z', K.linen);
  perch(56, UP, -118.4, 'x', K.stoneDark);
  for (let i = 0; i < 6; i++) b(44.3 + (i % 2) * 1.5, UP + Math.floor(i / 2) * 0.8, -119 - (i % 3) * 0.3, 1.4, 0.8, 1, C.wallYellow, { ...IN, shape: 'round' });
  for (let i = 0; i < 4; i++) b(44 + (i % 2) * 0.9, UP, -126.2 - Math.floor(i / 2) * 1, 0.8, 0.9, 0.8, K.linen, { ...IN, shape: 'sphere' });
  for (let i = 0; i < 3; i++) b(56.6, UP, -126 - i * 6.4, 0.5, 0.5, 0.5, K.copper, { ...IN, shape: 'cyl' });
  cat(45, UP + 1.6, -119, K.soot, 1);
  for (let i = 0; i < 4; i++) {
    b(cx, top - 0.6, -120 - i * 7.3, 20, 0.4, 0.4, K.timber, ING);
    b(cx - 3 + (i % 2) * 6, top - 2.2, -120 - i * 7.3, 0.05, 1.6, 0.05, K.iron, ING);
    b(cx - 3 + (i % 2) * 6, top - 2.7, -120 - i * 7.3, 0.5, 0.55, 0.5, K.glow, { ...INL, shape: 'round' });
  }
  for (const z of [-121, -137]) torch(X0 + 1, UP + 2.6, z, 1, 0, IN);
}

// --- The upper court and the two side terraces --------------------------------------------------------------------------------------

/** A clipped bush in a stone tub. */
function topiary(x: number, y: number, z: number, s = 1): void {
  b(x, y, z, 1.1 * s, 0.7 * s, 1.1 * s, K.stoneLight, { detail: true, shape: 'cyl' });
  b(x, y + 0.6 * s, z, 1.2 * s, 1.2 * s, 1.2 * s, C.hedge, { ...DTG, shape: 'sphere' });
  b(x, y + 1.5 * s, z, 0.8 * s, 1.3 * s, 0.8 * s, C.hedge, { ...DTG, shape: 'cone' });
}

/** A stone bench out of doors with two seats on it, facing (fx, fz). */
function gardenSeat(name: string, x: number, y: number, z: number, fx: number, fz: number): void {
  bench(x, y, z, 2.4, fx ? 'z' : 'x', DT, K.stoneLight);
  for (const u of [-0.6, 0.6]) sit(name, x + (fx ? 0 : u), y + 0.5, z + (fx ? u : 0), fx, fz, false);
}

/** A straw practice dummy in a borrowed hat. */
function dummy(x: number, y: number, z: number, i: number): void {
  b(x, y, z, 0.2, 1.3, 0.2, K.timber, DT);
  b(x, y + 1, z, 0.75, 0.9, 0.5, K.linen, { detail: true, shape: 'round' });
  b(x, y + 1.9, z, 0.45, 0.45, 0.45, K.linen, { ...DTG, shape: 'sphere' });
  b(x, y + 1.5, z, 1.5, 0.12, 0.12, K.timber, DTG);
  hat(x, y + 2.3, z, CLOTH[i % 5]!);
  b(x + 0.2, y + 1.2, z + 0.27, 0.3, 0.3, 0.04, C.red, { ...DTG, shape: 'sphere' });
}

/** The upper court between the old north wall and the great keep, and the lanes round the keep. */
function upperCourt(): void {
  // The owl fountain, east of the bridge.
  b(28, UP, -93, 6, 0.8, 6, K.stoneLight, CYL);
  b(28, UP + 0.8, -93, 5.3, 0.06, 5.3, C.water, { shape: 'cyl', ghost: true });
  b(28, UP + 0.8, -93, 0.9, 1.8, 0.9, K.stone, CYL);
  b(28, UP + 2.6, -93, 2.6, 0.3, 2.6, K.stoneLight, CYL);
  b(28, UP + 2.9, -93, 2.2, 0.06, 2.2, C.water, { shape: 'cyl', ghost: true });
  owl(28, UP + 2.9, -93, 0, 1, K.stoneDark, G);
  for (let i = 0; i < 4; i++) b(28 + Math.cos(i * 1.57 + 0.78) * 1.7, UP + 1.3, -93 + Math.sin(i * 1.57 + 0.78) * 1.7, 0.12, 1.5, 0.12, C.water, { ...DTG, shape: 'round' });
  // West of the bridge: the armillary on its plinth.
  b(-40, UP, -93, 2.4, 1.2, 2.4, K.stoneLight, CYL);
  b(-40, UP + 1.2, -93, 0.3, 1, 0.3, K.brass, G);
  b(-40, UP + 1.9, -93, 2.4, 2.4, 2.4, K.brass, { shape: 'sphere', ghost: true });
  b(-40, UP + 2.1, -93, 2, 2, 2, K.night, { shape: 'sphere', ghost: true });
  b(-40, UP + 3.1, -93, 3, 0.08, 3, K.brass, { shape: 'cyl', ghost: true });
  // Statues either side of the keep's door, clipped bushes along its front, seats under the terrace wall.
  for (const s of [-1, 1]) {
    statue(s * 5.6, UP, -99.4, 0, 1, {}, K.stoneLight, 1.2);
    for (const x of [11, 17, 23]) topiary(s * x, UP, -100, 1.1);
    gardenSeat('Upper court', s * 9, UP, -87, 0, -1);
    gardenSeat('Upper court', s * 34, UP, -87.4, 0, -1);
    gardenSeat('Upper court', s * 47, UP, -102, 0, 1);
    for (const [x, z] of [[8.8, -99.2], [8, -88], [20, -90.5], [40, -101.5], [48, -86.6], [64, -90], [66, -102], [34, -110], [34, -140], [66, -150], [20, -152], [-2, -152.2]] as const) lantern(s * x, z, UP);
  }
  // A crooked tree in a ring of stones, in the lane between the keep and the bestiary.
  let tx = 36, tz = -104, ty = UP;
  b(tx, UP, tz, 3.2, 0.5, 3.2, K.stoneLight, CYL);
  for (const [dx, dz, h, s] of [[0, 0, 1.8, 0.9], [0.4, -0.2, 1.3, 0.7], [-0.3, 0.4, 1.1, 0.55], [0.4, 0.3, 0.9, 0.4]] as const) {
    tx += dx; tz += dz;
    b(tx, ty, tz, s, h + 0.2, s, C.trunk, { shape: 'round' });
    ty += h;
  }
  for (const [dx, dy, dz, s, c] of [[0, 0, 0, 3.4, C.autumn], [1.4, -0.8, 0.7, 2.3, C.tangerine], [-1.3, -0.5, 0.9, 2.4, C.autumn], [0.2, -1.1, -1.4, 2, C.yellow]] as const) b(tx + dx, ty - 0.7 + dy, tz + dz, s, s * 0.8, s, c, { shape: 'sphere', ghost: true });
  // North of the keep: the rampart walk, with a brazier and a look-out's telescope.
  b(0, UP, -153.4, 0.9, 0.9, 0.9, K.iron, { detail: true, shape: 'cyl' });
  b(0, UP + 0.9, -153.4, 0.8, 0.5, 0.8, K.ember, { ...DTL, shape: 'dome' });
  for (let i = 0; i < 5; i++) b(50 + i * 0.3, UP + 1.1 + i * 0.12, -153.2, 0.4, 0.3 + i * 0.02, 0.3 + i * 0.02, i % 2 ? K.copper : K.brass, { ...DTG, shape: 'round' });
  b(50.6, UP, -153.2, 0.2, 1.3, 0.2, K.iron, DT);
  for (let i = 0; i < 4; i++) b(-52 + (i % 2) * 1.1, UP + Math.floor(i / 2) * 0.9, -152.4, 1, 0.9, 1, i % 3 ? K.oak : K.timber, DT);
}

/** The physic garden on the east terrace: the great glasshouse, herb beds, hives, an orchard, and the beast paddock at the north end. */
function physicGarden(): void {
  const r = new Rng(5757);
  // Paths.
  span(59, 74, 0.01, 0.04, -55.5, -52.5, C.sand, G);
  span(70, 73, 0.01, 0.04, -95, -34, C.sand, G);
  span(73, 91, 0.01, 0.04, -41.5, -38.5, C.sand, G);
  span(76, 91, 0.01, 0.04, -121, -118, C.sand, G);
  span(76, 79, 0.01, 0.04, -121, -90, C.sand, G);
  // The glasshouse: stone footing, tall glass walls on iron ribs, a glass roof with a dome over the middle.
  const x0 = 76, x1 = 90, z0 = -88, z1 = -46, zc = (z0 + z1) / 2, xc = (x0 + x1) / 2;
  for (const x of [x0 + 0.2, x1 - 0.2]) {
    const west = x < xc;
    wall('z', x, z0, z1, 0, 0.9, 0.5, K.stone, west ? [door(zc - 1.1, 2.2, 0.9)] : []);
    wall('z', x, z0, z1, 0.9, 4.3, 0.2, C.glass, west ? [{ from: zc - 1.1, to: zc + 1.1, y0: 0, y1: 2 }] : []);
    for (let z = z0; z <= z1 + 0.01; z += 6) b(x, 0.9, z, 0.28, 4.3, 0.24, K.linen, G);
  }
  for (const z of [z0 + 0.2, z1 - 0.2]) {
    const south = z > zc;
    wall('x', z, x0, x1, 0, 0.9, 0.5, K.stone, south ? [door(xc - 1.1, 2.2, 0.9)] : []);
    wall('x', z, x0, x1, 0.9, 4.3, 0.2, C.glass, south ? [{ from: xc - 1.1, to: xc + 1.1, y0: 0, y1: 2 }] : []);
    for (let x = x0; x <= x1 + 0.01; x += 3.5) b(x, 0.9, z, 0.24, 4.3, 0.28, K.linen, G);
  }
  b(xc, 5.2, zc, 14.6, 0.16, 42.6, K.linen, G);
  b(xc, 5.2, zc, 14, 3.4, 42, C.glass, { shape: 'prismZ' });
  b(xc, 8.5, zc, 0.3, 0.2, 42.4, K.linen, G);
  b(xc, 6.4, zc, 11, 6.4, 11, C.glass, { shape: 'dome' });
  b(xc, 12.7, zc, 0.8, 1.6, 0.8, K.brass, { shape: 'cone', ghost: true });
  paving(x0 + 0.5, x1 - 0.5, z0 + 0.5, z1 - 0.5, K.flag);
  // Inside: a pool under the dome with a tree growing out of it, beds down both sides, benches, a potting table.
  b(xc, 0, zc, 5, 0.6, 5, K.stoneLight, { ...IN, shape: 'cyl' });
  b(xc, 0.6, zc, 4.4, 0.05, 4.4, C.water, { ...ING, shape: 'cyl' });
  let ty = 0.3, tx = xc, tz = zc;
  for (const [dx, dz, h, s] of [[0, 0, 2.6, 0.9], [0.3, 0.2, 2.2, 0.7], [-0.2, 0.3, 1.8, 0.5]] as const) { tx += dx; tz += dz; b(tx, ty, tz, s, h + 0.2, s, C.trunk, { ...ING, shape: 'round' }); ty += h; }
  for (let i = 0; i < 7; i++) b(tx + Math.cos(i * 0.9) * 2.2, ty - 0.6 + (i % 2) * 0.5, tz + Math.sin(i * 0.9) * 2.2, 3, 0.5, 1.6, i % 2 ? K.teal : C.leaf, { ...ING, shape: 'round' });
  b(tx, ty - 0.4, tz, 1.6, 1.6, 1.6, C.pink, { ...INL, shape: 'sphere' });
  for (const s of [-1, 1]) {
    const x = xc + s * 5.2;
    for (const [a, e] of s < 0 ? [[z0 + 1.2, zc - 2.4], [zc + 2.4, z1 - 1.2]] : [[z0 + 1.2, z1 - 1.2]]) {
      run('z', x, (a! + e!) / 2, 0, e! - a!, 0.7, 2, K.timber, IN);
      run('z', x, (a! + e!) / 2, 0.7, e! - a! - 0.2, 0.06, 1.8, C.woodDark, ING);
      for (let u = a! + 0.8; u < e! - 0.5; u += 1.3) plant(Math.floor(r.range(0, 5)), x + r.range(-0.45, 0.45), 0.72, u, r);
    }
  }
  for (const z of [zc - 9, zc + 9]) {
    bench(xc, 0, z, 2.4, 'z', IN, K.oak);
    for (const u of [-0.6, 0.6]) sit('Glasshouse', xc, 0.5, z + u, z < zc ? -1 : 1, 0);
    b(xc, 4.4, z, 0.05, 0.8, 0.05, K.iron, ING);
    b(xc, 3.9, z, 0.4, 0.5, 0.4, K.glow, { ...INL, shape: 'round' });
  }
  table(xc + 2, 0, z0 + 2, 3, 1.2, IN, 0.9);
  for (let i = 0; i < 4; i++) b(xc + 1 + i * 0.6, 0.9, z0 + 2, 0.34, 0.3, 0.34, i % 2 ? K.copper : C.rust, { ...ING, shape: 'cyl' });
  b(xc - 2.4, 0, z0 + 1.8, 1.1, 0.9, 1.1, K.copper, { ...IN, shape: 'cyl' });
  post('Gardener', xc + 2, 0, z0 + 3.4, 0, -1);
  // Herb beds in a square by the south wall, a row of hives, pumpkins, a scarecrow.
  for (let i = 0; i < 6; i++) {
    const x = [63, 77.5, 83.5][i % 3]!, z = i < 3 ? -36.2 : -44.6;
    b(x, 0, z, 4.4, 0.5, 2.6, K.timber, DT);
    b(x, 0.4, z, 4.1, 0.3, 2.3, i % 2 ? C.hedge : C.leafAlt, { ...DTG, shape: 'round' });
    for (let k = 0; k < 5; k++) b(x - 1.6 + k * 0.8, 0.6, z + r.range(-0.6, 0.6), 0.3, 0.3 + r.range(0, 0.4), 0.3, r.pick([C.pink, C.violet, C.yellow, C.tangerine, K.linen]), { ...DTG, shape: k % 2 ? 'sphere' : 'cone' });
  }
  for (let i = 0; i < 3; i++) {
    b(66.8 + i * 1.3, 0, -38.8, 0.2, 0.5, 0.2, K.timber, DT);
    b(66.8 + i * 1.3, 0.5, -38.8, 1, 1.1, 1, i % 2 ? K.linen : C.wallYellow, DT);
    b(66.8 + i * 1.3, 1.6, -38.8, 1.3, 0.5, 1.3, K.timber, { ...DTG, shape: 'cone' });
  }
  for (const [x, z, s] of [[61.5, -47, 1.2], [63, -48.4, 0.8], [61.2, -49.6, 0.9], [64.4, -46.6, 0.6]] as const) b(x, 0, z, s, s * 0.8, s, C.tangerine, { detail: true, shape: 'sphere' });
  b(66, 0, -49, 0.14, 2.2, 0.14, K.timber, DT);
  b(66, 1.5, -49, 1.8, 0.12, 0.12, K.timber, DTG);
  b(66, 1, -49, 0.7, 0.9, 0.4, C.rust, { ...DTG, shape: 'round' });
  b(66, 1.9, -49, 0.5, 0.5, 0.5, C.tangerine, { ...DTG, shape: 'sphere' });
  hat(66, 2.3, -49, K.night, DTG, 1.1);
  // An orchard of four along the lower-ward wall, a well, seats.
  for (const [i, z] of [-64, -72, -80, -42].entries()) {
    const x = 64 + (i % 2) * 2.2;
    b(x, 0, z, 0.5, 2.6, 0.5, C.trunk, { shape: 'round' });
    b(x, 2.2, z, 3.6, 3, 3.6, i % 2 ? C.pink : C.wallPink, { shape: 'sphere', ghost: true });
    b(x + 1, 1.9, z + 0.8, 2.2, 2, 2.2, i % 2 ? C.wallPink : C.pink, { shape: 'sphere', ghost: true });
  }
  gardenSeat('Physic garden', 74.6, 0, -60, -1, 0);
  gardenSeat('Physic garden', 62, 0, -32.6, 0, -1);
  gardenSeat('Physic garden', 60.4, 0, -68, 1, 0);
  // The paddock at the north end: a rail fence, a shelter, hay, a trough, and a woolly thing with tusks, asleep.
  const px0 = 77, px1 = 90.5, pz0 = -146, pz1 = -124;
  for (const z of [pz0, pz1]) for (const [a, e] of z === pz1 ? [[px0, 81], [84, px1]] : [[px0, px1]]) {
    run('x', z, (a! + e!) / 2, 0.5, e! - a!, 0.14, 0.14, K.timber);
    run('x', z, (a! + e!) / 2, 1, e! - a!, 0.14, 0.14, K.timber);
    for (let x = a!; x <= e! + 0.01; x += (e! - a!) / Math.max(1, Math.round((e! - a!) / 3))) b(x, 0, z, 0.22, 1.3, 0.22, K.timber);
  }
  run('z', px0, (pz0 + pz1) / 2, 0.5, pz1 - pz0, 0.14, 0.14, K.timber);
  run('z', px0, (pz0 + pz1) / 2, 1, pz1 - pz0, 0.14, 0.14, K.timber);
  for (let z = pz0; z <= pz1 + 0.01; z += 3) b(px0, 0, z, 0.22, 1.3, 0.22, K.timber);
  span(px0 + 0.2, px1, 0.02, 0.05, pz0 + 0.2, pz1 - 0.2, C.grassDark, G);
  b(84.5, 0, -134, 4.4, 3, 3.6, C.wallViolet, { shape: 'sphere' });
  b(82.1, 0.6, -133.4, 1.8, 1.7, 1.8, C.wallViolet, { shape: 'sphere' });
  for (const s of [-1, 1]) {
    b(81.4, 1, -133.4 + s * 0.6, 0.9, 0.2, 0.2, K.linen, { ...DTG, shape: 'cone' });
    b(81.9, 2, -133.4 + s * 0.7, 0.4, 0.6, 0.3, C.wallViolet, { ...DTG, shape: 'cone' });
  }
  for (const [x, z] of [[88.5, -144.4], [89.4, -143], [88.2, -142.2]] as const) b(x, 0, z, 1.4, 0.9, 1.1, C.wallYellow, { detail: true, shape: 'round' });
  b(80, 0, -128, 3, 0.6, 1, K.timber, DT);
  b(80, 0.55, -128, 2.7, 0.06, 0.7, C.water, DTG);
  for (const x of [84.5, 90]) b(x, 0, -145.2, 0.3, 3, 0.3, K.timber);
  b(87.25, 3, -143.6, 6.6, 0.25, 4.4, K.timber);
  b(87.25, 3.25, -143.6, 7, 1.4, 4.8, K.teal, { shape: 'prismX', ghost: true });
  post('Paddock keeper', 79, 0, -122.4, 0, -1, false);
  for (const [x, z] of [[73.6, -44], [73.6, -64], [73.6, -84], [78, -119.6], [89, -119.6], [62, -56.6], [72, -36], [88, -42]] as const) lantern(x, z);
}

/** The training yard on the west terrace: a duelling piste, dummies, archery butts, the broom lawn under the viaduct. */
function trainingYard(): void {
  span(-74, -59, 0.01, 0.04, -61.5, -58.5, C.sand, G);
  span(-73, -70, 0.01, 0.04, -95, -34, C.sand, G);
  span(-79, -76, 0.01, 0.04, -121, -90, C.sand, G);
  // The piste: a long low platform with a line down it and a post at each corner.
  span(-84, -79, 0, 0.4, -84, -52, K.oak);
  b(-81.5, 0.41, -68, 0.2, 0.02, 31, K.linen, G);
  for (const z of [-83.4, -52.6]) b(-81.5, 0.41, z, 4.6, 0.02, 0.8, z < -68 ? C.violet : C.teal, G);
  for (const x of [-84.3, -78.7]) for (const z of [-84.3, -51.7]) lantern(x, z, 0, 2.6);
  for (const z of [-76, -68, -60]) gardenSeat('Training yard', -76.4, 0, z, -1, 0);
  post('Duelling coach', -77.6, 0, -72, -1, 0, false);
  // Dummies along the outer wall, archery butts at the south end, a rack of practice staves.
  for (let i = 0; i < 6; i++) dummy(-89, 0, -80 + i * 5, i);
  for (let i = 0; i < 3; i++) {
    const x = -85 + i * 4.5, bz = -38.5;
    for (const s of [-1, 1]) b(x + s * 0.7, 0, bz + 0.1, 0.14, 2, 0.14, K.timber, DT);
    b(x, 0.6, bz, 1.8, 1.8, 0.4, C.wallYellow, { detail: true, shape: 'sphere' });
    b(x, 0.9, bz - 0.22, 1.2, 1.2, 0.06, C.red, { ...DTG, shape: 'sphere' });
    b(x, 1.2, bz - 0.26, 0.6, 0.6, 0.06, K.linen, { ...DTG, shape: 'sphere' });
    b(x, 1.4, bz - 0.3, 0.2, 0.2, 0.06, C.red, { ...DTG, shape: 'sphere' });
  }
  b(-80.5, 0.02, -50, 12, 0.03, 0.3, K.linen, G);
  for (const s of [-1, 1]) b(-66 + s * 1.6, 0, -44, 0.18, 1.6, 0.18, K.timber, DT);
  b(-66, 1.4, -44, 3.4, 0.12, 0.14, K.timber, DT);
  for (let i = 0; i < 6; i++) b(-67.4 + i * 0.56, 0, -43.8, 0.07, 2 + (i % 2) * 0.3, 0.07, K.oak, DTG);
  // The quartermaster's store: a lean-to against the lower-ward wall, shelves of pads and hoops, a counter.
  const sx0 = -68, sx1 = -59.2, sz0 = -54, sz1 = -46;
  for (const z of [sz0, sz1]) run('x', z, (sx0 + sx1) / 2, 0, sx1 - sx0, 3.4, 0.3, K.oak);
  for (const x of [sx0 + 0.2]) for (const z of [sz0 + 0.3, sz1 - 0.3]) b(x, 0, z, 0.3, 3.4, 0.3, K.timber);
  span(sx0 - 0.6, sx1, 3.4, 3.65, sz0 - 0.4, sz1 + 0.4, K.timber);
  b((sx0 + sx1) / 2 - 0.3, 3.65, (sz0 + sz1) / 2, sx1 - sx0 + 0.8, 1.6, sz1 - sz0 + 1, K.slate, { shape: 'prismZ', ghost: true });
  paving(sx0, sx1, sz0, sz1, K.plank);
  table(-66.4, 0, -50, 1.2, 5, IN, 1);
  run('z', -59.8, -50, 0, 6.6, 2.8, 0.7, K.timber, IN);
  for (let i = 0; i < 12; i++) b(-60.2, 0.5 + Math.floor(i / 4) * 0.85, -52.6 + (i % 4) * 1.7, 0.3, 0.5, 1, CLOTH[i % 5]!, { ...ING, shape: i % 3 ? 'round' : 'sphere' });
  for (let i = 0; i < 3; i++) barrel(-64.6 + i * 0.9, 0, -47);
  b(-63, 2.9, -50, 0.05, 0.5, 0.05, K.iron, ING);
  b(-63, 2.5, -50, 0.4, 0.45, 0.4, K.glow, { ...INL, shape: 'round' });
  post('Quartermaster', -65, 0, -50, -1, 0);
  // The broom lawn north of the stair: a striped green, a landing ring, a wind-sock, a rack of school brooms.
  for (let i = 0; i < 6; i++) span(-90, -77, 0.02, 0.05, -127 + i * 4.6, -127 + (i + 1) * 4.6, i % 2 ? C.grass : C.grassDark, G);
  b(-83.5, 0.06, -108, 7, 0.03, 7, C.trim, { shape: 'cyl', ghost: true });
  b(-83.5, 0.07, -108, 6.2, 0.03, 6.2, C.grassDark, { shape: 'cyl', ghost: true });
  b(-88.6, 0, -124.6, 0.2, 6, 0.2, K.timber, CYL);
  b(-87.6, 5.2, -124.6, 2, 0.7, 0.7, C.tangerine, { shape: 'cone', ghost: true });
  for (const s of [-1, 1]) b(-78.2, 0, -101 + s * 1.6, 0.18, 1.5, 0.18, K.timber, DT);
  b(-78.2, 1.3, -101, 0.14, 0.12, 3.4, K.timber, DT);
  for (let i = 0; i < 4; i++) {
    b(-78, 0.35, -102.2 + i * 0.8, 0.07, 1.7, 0.07, K.oak, DTG);
    b(-78, 0, -102.2 + i * 0.8, 0.26, 0.5, 0.26, K.plank, { ...DTG, shape: 'cone' });
  }
  gardenSeat('Broom lawn', -89.6, 0, -112, 1, 0);
  // North of the viaduct: the kitchen garden's overflow, cold frames and a compost heap nobody claims.
  for (let i = 0; i < 4; i++) {
    b(-87 + (i % 2) * 7, 0, -139.5 - Math.floor(i / 2) * 5, 5, 0.5, 3, K.timber, DT);
    b(-87 + (i % 2) * 7, 0.5, -139.5 - Math.floor(i / 2) * 5, 4.8, 0.5, 2.8, C.glass, { detail: true, shape: 'prismX' });
  }
  b(-74, 0, -150, 3, 1.3, 2.6, C.woodDark, { detail: true, shape: 'dome' });
  for (const [x, z] of [[-73.6, -44], [-73.6, -66], [-73.6, -88], [-77, -119.6], [-89, -96], [-62, -62.6], [-70, -36], [-88, -136.4]] as const) lantern(x, z);
}

// --- The academy as data -------------------------------------------------------------------------------------------------

/** Castle frame to world. */
const wx = (x: number): number => OX + x, wz = (z: number): number => OZ + z;
const fly = (pts: readonly (readonly [number, number, number])[]): [number, number, number][] => pts.map(([x, y, z]): [number, number, number] => [wx(x), TOP + y, wz(z)]);
/** A route on one floor at height y above the plateau, from [x, z] points in the castle's frame. */
const level = (name: string, loop: boolean, y: number, pts: readonly (readonly [number, number])[]): CastleRoute => ({ name, loop, pts: pts.map(([x, z]): [number, number, number] => [wx(x), TOP + y, wz(z)]) });

/** Every block of the academy and its mountain, in world coordinates. Also (re)fills the seats, posts and classes of CASTLE. */
export function buildCastle(): Block[] {
  out = [];
  SEATS.length = 0; POSTS.length = 0; CLASSES.length = 0; lesson = null;
  road();
  wilds();
  flyingField();
  tarn();
  gateRock();
  bridge();
  gatehouse();
  walls();
  refectory();
  entranceHall();
  clockTower();
  kitchens();
  library();
  cloister();
  keep();
  dormitory();
  astronomy();
  wards();
  terrace();
  grandStair();
  outerWalls();
  coveredBridge();
  viaduct();
  owlTower();
  undercroft();
  keepShell();
  spire();
  stairHall();
  keepRooms();
  assemblyHall();
  bestiary();
  upperCourt();
  physicGarden();
  trainingYard();
  const done = out;
  out = [];
  return done;
}

// The seats, posts and classes are laid out by the same code that builds the rooms: one build fills them in.
buildCastle();

const Y1 = UP + 14 * RISE, Y2 = UP + 22 * RISE;

export const CASTLE: CastleData = {
  name: 'Thistlewick Academy',
  // In the forecourt, a few steps inside the gate, looking north to the keep.
  arrive: { x: wx(0), y: TOP, z: wz(5), yaw: Math.PI },
  // In at the gate, through the cloister past the fountain, out by the north arch, along under the keep, back down the
  // east ward past the maze and home between the greenhouses and the broom shed.
  walk: ([[0, 5], [0.5, -4], [3, -12], [3, -20.6], [3, -27], [0, -34], [-3.3, -44], [-3.3, -51.5], [-3.3, -57.2], [8, -57.2], [20.8, -57.2], [20.8, -45], [20.8, -30], [20.8, -20], [28, -13], [31, -1], [31, 8.5], [18, 8], [9, 3]] as const).map(([x, z]): [number, number] => [wx(x), wz(z)]),
  routes: [
    // Up the grand stair and round the upper court, past the keep's door, the fountain and back under the bridge.
    level('Upper court', true, UP, [[-23, -79.5], [-23, -92.6], [-9, -96.4], [9, -96.4], [20, -98], [38, -98], [56, -97], [56, -89], [20, -89], [8, -90], [-8, -90], [-23, -89]]),
    level('North rampart', false, UP, [[-84, -155], [84, -155]]),
    level('East rampart', false, UP, [[92.9, -145], [92.9, -39]]),
    level('West rampart', false, UP, [[-92.9, -39], [-92.9, -145]]),
    level('Lower east wall', false, UP, [[57.4, -64], [57.4, 8]]),
    level('Viaduct', false, UP, [[-66, VZ], [-111, VZ]]),
    level('Refectory aisle', false, 0, [[-46, 8.85], [-14, 8.85]]),
    level('Physic garden', false, 0, [[62, -54], [71.5, -54], [71.5, -86], [80, -92], [80, -120]]),
    level('Training yard', false, 0, [[-62, -60], [-71.5, -60], [-71.5, -85], [-77.6, -85], [-77.6, -117]]),
    level('Assembly aisle', false, UP, [[-53, -100], [-53, -136]]),
    level('Hall of stars', true, KEEP.l2, [[-4, -108], [-4, -143], [-12, -143], [-12, -108]]),
    // In at the keep's door, up the three flights of the west side, round the gallery and down to the east landing.
    { name: 'Long stair', loop: false, pts: fly([[0, UP, -106], [0, UP, -119.5], [0, Y1, -131.7], [0, Y1, -134.1], [-14, Y2, -134.1], [-14, Y2, -131.6], [-14, KEEP.l1, -119.8], [-14, KEEP.l1, -107], [14, KEEP.l1, -107], [14, KEEP.l1, -119.8], [14, Y2, -131.6], [14, Y2, -134.1]]) },
  ],
  flight: [
    // Round the outside of the walls, high, past every tower.
    fly([[0, 46, 46], [62, 50, 40], [108, 56, -10], [120, 62, -90], [114, 74, -160], [60, 84, -180], [0, 88, -182], [-70, 86, -180], [-124, 82, -164], [-138, 72, -130], [-116, 58, -60], [-100, 50, -8], [-56, 44, 48]]),
    // Low over the wards: along the east wall, round over the graveyard, down into the cloister and out over the forecourt.
    fly([[24, 14, 2], [46, 15, -14], [48, 15, -44], [26, 16, -57], [-8, 12, -46], [-14, 10.5, -30], [2, 13, -22], [9, 14, -8]]),
    // The course of rings below the flying field.
    COURSE.map(([x, y, z]): [number, number, number] => [x, y, z]),
    // Round the great spire, climbing past the clock and the belfry and down again.
    fly([[0, 74, -92], [30, 84, -104], [42, 98, -126], [30, 110, -148], [0, 104, -160], [-30, 92, -148], [-42, 80, -126], [-30, 72, -104]]),
  ],
  brooms: [
    { x: wx(19), y: TOP, z: wz(9.4), yaw: Math.PI },
    { x: wx(-12), y: TOP, z: wz(-30), yaw: Math.PI / 2 },
    { x: wx(52.5), y: TOP + 9 * TURN, z: wz(-70.2), yaw: Math.PI / 2 },
    { x: FIELD.x1 - 8.5, y: FIELD.y, z: FIELD.z0 + 9, yaw: -Math.PI / 2 },
    { x: FIELD.x1 - 5, y: FIELD.y, z: (FIELD.z0 + FIELD.z1) / 2 + 1.5, yaw: -Math.PI / 2 },
    { x: wx(-5.6), y: TOP, z: wz(62), yaw: Math.PI },
    { x: wx(-80.5), y: TOP, z: wz(-104), yaw: Math.PI / 2 },
    { x: wx(-80.5), y: TOP, z: wz(-111), yaw: Math.PI / 2 },
    { x: wx(14), y: TOP + UP, z: wz(-92.4), yaw: Math.PI },
    { x: wx(10), y: TOP + KEEP.roof, z: wz(-108), yaw: Math.PI },
    { x: wx(-120.5), y: TOP + UP + 5 * TURN, z: wz(-128.6), yaw: -Math.PI / 2 },
  ],
  rings: RINGS,
  places: [
    { name: 'Thistlewick Academy', x: wx(0), z: wz(5), y: TOP },
    { name: 'Refectory', x: wx(-21), z: wz(3.3), y: TOP },
    { name: 'Flying Field', x: FIELD.x1 - 14, z: (FIELD.z0 + FIELD.z1) / 2 + 1.5, y: FIELD.y },
    { name: 'Star Tower', x: wx(53), z: wz(-71.5), y: TOP + 9 * TURN },
    { name: 'Academy Library', x: wx(-41), z: wz(-23.5), y: TOP },
    { name: 'Great Keep', x: wx(0), z: wz(-110), y: TOP + UP },
    { name: 'Assembly Hall', x: wx(-53), z: wz(-101), y: TOP + UP },
    { name: 'Bestiary', x: wx(53), z: wz(-113), y: TOP + UP },
    { name: 'Post Tower', x: wx(-100), z: wz(VZ), y: TOP + UP },
    { name: 'Physic Garden', x: wx(71.5), z: wz(-58), y: TOP },
    { name: 'Training Yard', x: wx(-71.5), z: wz(-64), y: TOP },
    { name: 'Undercroft', x: wx(8), z: wz(-86), y: TOP },
  ],
  hangouts: [
    { x: wx(6), z: wz(-1), alien: false }, { x: wx(-8), z: wz(-28), alien: false }, { x: wx(1), z: wz(-41), alien: true },
    { x: wx(26), z: wz(-4), alien: false }, { x: wx(21), z: wz(-56), alien: false }, { x: wx(-4), z: wz(63), alien: true },
    { x: FIELD.x1 - 16, z: FIELD.z0 + 12, alien: false }, { x: wx(30), z: wz(12), alien: false },
    { x: wx(71.5), z: wz(-70), alien: false }, { x: wx(66), z: wz(-58), alien: true }, { x: wx(-71.5), z: wz(-70), alien: false }, { x: wx(-74), z: wz(-100), alien: false },
  ],
  seats: SEATS,
  posts: POSTS,
  classes: CLASSES,
  secrets: [
    { name: "The smugglers' den", x: wx(-20.5), y: TOP, z: wz(-86.5) },
    { name: 'The vault', x: wx(-10), y: TOP, z: wz(-96.4) },
    { name: 'The belfry', x: wx(-3), y: TOP + KEEP.roof + 6 * TURN, z: wz(-121) },
    { name: 'The owl loft', x: wx(-120.6), y: TOP + UP + 5 * TURN, z: wz(-131.5) },
  ],
};
