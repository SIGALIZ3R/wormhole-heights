import { Rng } from '../core/rng';
import { wall, type Block, type Gap } from './blocks';
import { CAR_COLORS, G, NEAR, P, at, bush, car, flowers, birch, poplar, tree, tuft } from './kit';
import { C } from './palette';

/**
 * The suburb's homes: every one is hollow, has a front and a back door, real rooms behind real walls, and furniture
 * that somebody chose badly. A home is drawn up in three steps: a floor plan (rooms as rectangles, doors between them),
 * walls raised from the plan, then each room furnished by a placer that never blocks a doorway or a walkway.
 */

/** How far a home's centre sits behind its sidewalk. */
export const SETBACK = 9.5;
export const HOME_WALLS = [C.wallCream, C.wallSage, C.wallBlue, C.wallYellow, C.wallGrey, C.wallPink, C.wallTeal, C.wallBrick, C.trim, C.wallViolet];
export const HOME_ROOFS = [C.roofSlate, C.roofBrown, C.roofRed, C.roofTeal, C.roof];
export const DOORS = [C.red, C.teal, C.woodDark, C.blue, C.yellow, C.violet, C.tangerine];

export type RoomKind = 'living' | 'kitchen' | 'bedroom' | 'kids' | 'bathroom' | 'hall' | 'landing' | 'garage' | 'yard';
export type HomePlan = 'bungalow' | 'classic' | 'ell' | 'twoStorey' | 'cottage';
/** A room of a home, in the home's own coordinates: a clear spot to stand on (x, y, z), its inner floor rectangle, what was put in it. */
export interface HomeRoom { kind: RoomKind; x: number; y: number; z: number; x0: number; x1: number; z0: number; z1: number; things: string[] }
export interface HomeInfo {
  blocks: Block[];
  /**
   * The finish: siding, window and door casings, shutters, gutters and downpipes, porch rails, fence posts, borders, mown stripes.
   * Nearly all paint and greenery that is drawn close up only; it is not counted in a home's block budget. Stand it with the blocks.
   */
  extras: Block[];
  /** Every room, then the garage (if any), then the back yard. */
  rooms: HomeRoom[];
  plan: HomePlan;
  /** What is odd about the people who live here ('' for nothing much). */
  quirk: string;
  garage: boolean;
  /** Outer faces of the walls, wing and garage included. */
  hull: { x0: number; x1: number; z0: number; z1: number };
  /** On the path in front of the front door, and on the grass behind the back door. */
  front: { x: number; z: number };
  back: { x: number; z: number };
}

/** Floor above the lawn, wall thickness, half the walkway furniture must leave free, doorway width and head, the ledge a body walks up. */
const F = 0.2, T = 0.2, RW = 0.55, DOOR = 1.4, HEAD = 2.4, STEP = 0.45;
/** Garage width (the lot arithmetic has always allowed 5.2), depth, how far its door sits behind the house front; how far a front wing sticks out. */
const GW = 5.2, GD = 6.4, GBACK = 0.8, WING = 2.5;
/** No home is ever more than this many blocks. */
const CAP = 216;
/** How many nice-to-haves a home gets on top of what it needs. */
const EXTRAS = 14;

/** Indoor colours: floors, paint, timber, cloth. */
const I = {
  oak: 0xb48a5c, walnut: 0x6e4a33, lino: 0xd2cdbf, tile: 0xbfd2cc, slab: 0x8f8d94, stone: 0xd8d2c4, enamel: 0xf1eee6, steel: 0xb3b9bd,
  ink: 0x2a2833, linen: 0xe9e2d2, cork: 0xb98f5f, card: 0xc2996b, clay: 0xa5644e, leaf: 0x5f8f62, leafLight: 0x78a86f, mustard: 0xc09a45, water: 0x9fc9cf,
} as const;
const PAINTS = [0xe9e2d2, 0xe4dccb, 0xdde5da, 0xe8dcd4, 0xdae2e8, 0xeadfc0];
const WOODS = [0x6e4a33, 0x8a6a48, 0xb48a5c, 0x5a4a44];
const FLOORS = [0xb48a5c, 0xa87f58, 0xc39a6b, 0x8f6f52];
const CARPETS = [0x9a9384, 0x7f8c9c, 0x8c7a8e, 0x7f9a86, 0xa88a72, 0x6f7f8f];
const FABRICS = [0x5d7c82, 0x9c5a48, 0xc09a45, 0x4c6584, 0x7b6a5b, 0x86a070, 0x8a5c7c, 0xb56a6a, 0x3f6f6a];
const CABINETS = [0x74887f, 0xe4dccb, 0x6d7f96, 0xb98f5f, 0x8a5c50, 0xd3b24a, 0x5f8a86];
const SCREENS = [0x6aa3a8, 0x86c7a0, 0x9bb6e0, 0xe7a66a, 0xd9879f];
const ART = [0x8aa39a, 0xc09a45, 0x7d8fa6, 0xb56a6a, 0x4c6584, 0xd9879f, 0x86c7a0, C.tangerine, C.violet, C.teal];
const CATS = [0xd88a4a, 0x3a3640, 0xe9e2d2, 0x8f8d94, 0xb98f5f];

/** The wall something backs onto; also the quarter turns that make a thing built facing +z look into the room from that wall. */
type Side = 0 | 1 | 2 | 3;
const BACK = 0, LEFT = 1, FRONT = 2, RIGHT = 3;
const SIDES: Side[] = [BACK, LEFT, FRONT, RIGHT];
/** Which way is into the room from each side. */
const INX = [0, 1, 0, -1], INZ = [1, 0, -1, 0];
const opposite = (s: Side): Side => ((s + 2) & 3) as Side;

interface Rect { x0: number; x1: number; z0: number; z1: number }
interface Solid extends Rect { h: number }
/** A door (sill 0) or window in one wall of a room, with the floor in front of it. */
interface Gate { side: Side; a: number; b: number; sill: number; zone: Rect }
/** Where a piece stands: its origin (the middle of its back edge, or its centre when dropped on open floor) and quarter turns. */
interface Spot { x: number; z: number; q: number; t: number; side: Side }
interface Opt { /** Height, for windows and walkways. */ h?: number; /** Wanted place along the wall. */ at?: number; /** Stand-off from the wall. */ off?: number; /** Face the wall instead of the room. */ flip?: boolean; /** How far from `at` it may end up. */ slide?: number; walk?: boolean }
/** An opening in a wall line: a doorway, a window (bottom > 0) or no wall at all (open). */
interface Cut { axis: 'x' | 'z'; at: number; lvl: number; a: number; b: number; top: number; bottom: number; open: boolean; clear: number; lit: boolean; nx: number; nz: number; floor: number }

const RND = { shape: 'round' } as const, SOFT = { shape: 'round', ghost: true } as const, LIT = { ghost: true, glow: true } as const;
const CYL = { shape: 'cyl' } as const, POLE = { shape: 'cyl', ghost: true } as const, BALL = { shape: 'sphere', ghost: true } as const;
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const mm = (v: number): number => Math.round(v * 1000);
const hit = (a: Rect, b: Rect): boolean => a.x0 < b.x1 - 0.01 && a.x1 > b.x0 + 0.01 && a.z0 < b.z1 - 0.01 && a.z1 > b.z0 + 0.01;
/** Lighter (k > 0) or darker (k < 0) version of a colour. */
const shade = (c: number, k: number): number => {
  const f = (v: number): number => clamp(Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k), 0, 255);
  return (f(c >> 16) << 16) | (f((c >> 8) & 255) << 8) | f(c & 255);
};
const mix = <V>(r: Rng, list: readonly V[]): V[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = r.int(0, i); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};
/** Joins touching stretches into longer ones. */
const join = (list: [number, number][]): [number, number][] => {
  const out: [number, number][] = [];
  for (const [a, b] of [...list].sort((p, q) => p[0] - q[0])) {
    const l = out[out.length - 1];
    if (l && mm(l[1]) >= mm(a)) l[1] = Math.max(l[1], b); else out.push([a, b]);
  }
  return out;
};

/** A furniture block in its own frame: x along the wall it backs onto, z0 how far its back face is from that wall, y0 its underside above the floor. */
const B = (x: number, y0: number, z0: number, w: number, h: number, d: number, color: number, extra: Partial<Block> = {}): Block => ({ x, y: y0 + h / 2, z: z0 + d / 2, w, h, d, color, ...extra });

/** Turns blocks built around the origin facing +z by q quarter turns and moves them to (x, y, z). */
function stand(blocks: Block[], x: number, y: number, z: number, q: number, flag?: 'inside' | 'detail'): Block[] {
  for (const b of blocks) {
    const bx = b.x, bz = b.z;
    if (q & 1) {
      [b.w, b.d] = [b.d, b.w];
      if (b.shape === 'prismX') b.shape = 'prismZ'; else if (b.shape === 'prismZ') b.shape = 'prismX';
    }
    b.x = x + [bx, bz, -bx, -bz][q]; b.z = z + [bz, -bx, -bz, bx][q]; b.y += y;
    if (flag) b[flag] = true;
  }
  return blocks;
}

/** A gable roof with the siding showing in its two ends; the ridge runs along `along`. */
const gable = (x: number, y: number, z: number, w: number, h: number, d: number, along: 'x' | 'z', roof: number, siding: number): Block[] => along === 'x'
  ? [P(x, y, z, w, h, d, roof, { shape: 'prismX' }), P(x, y, z, w + 0.04, h - 0.22, d - 1, siding, { shape: 'prismX', ghost: true })]
  : [P(x, y, z, w, h, d, roof, { shape: 'prismZ' }), P(x, y, z, w - 1, h - 0.22, d + 0.04, siding, { shape: 'prismZ', ghost: true })];

// --- Rooms and the furniture placer ---------------------------------------------

/**
 * One room: its rectangle on the wall centre lines (ax0..az1) and between the wall faces (x0..z1), its doors and windows,
 * and what already stands in it. Everything is placed through put / drop / hang, which refuse a spot that would stand in
 * front of a doorway, across a window, or leave less than a 1.1 m walkway between the doors.
 */
class Room {
  readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number;
  readonly gates: Gate[] = [];
  /** Floor that stays clear whatever happens: in front of doors, along the way from the front door to the back. */
  readonly keep: Rect[] = [];
  readonly taken: Solid[] = [];
  /** For each way in, the cells a walker may arrive on; one of them must stay reachable. */
  readonly terms: [number, number][][] = [];
  readonly hung: { side: Side; a: number; b: number }[] = [];
  /** Stretches of each side that are outside walls. */
  readonly ext: [number, number][][] = [[], [], [], []];
  readonly memo: Record<string, Spot | undefined> = {};
  readonly things: string[] = [];
  /** The cells a walker's centre may be on with what stands here now; thrown away whenever that changes. */
  private grid: Uint8Array | null = null;
  private nx = 1;
  private nz = 1;

  constructor(readonly kind: RoomKind, readonly ax0: number, readonly ax1: number, readonly az0: number, readonly az1: number, readonly lvl: number, readonly y: number, readonly high: number, readonly shell: number) {
    this.x0 = ax0 + T / 2; this.x1 = ax1 - T / 2; this.z0 = az0 + T / 2; this.z1 = az1 - T / 2;
  }

  get cx(): number { return (this.x0 + this.x1) / 2; }
  get cz(): number { return (this.z0 + this.z1) / 2; }
  get wide(): number { return this.x1 - this.x0; }
  get deep(): number { return this.z1 - this.z0; }
  /** The wall line of a side: its axis and where it lies. */
  line(s: Side): ['x' | 'z', number] { return s === BACK ? ['x', this.az0] : s === FRONT ? ['x', this.az1] : s === LEFT ? ['z', this.ax0] : ['z', this.ax1]; }
  /** A side's stretch between the wall faces. */
  span(s: Side): [number, number] { return s & 1 ? [this.z0, this.z1] : [this.x0, this.x1]; }
  /** The room's size at right angles to a side. */
  across(s: Side): number { return s & 1 ? this.wide : this.deep; }
  /** The coordinate (along the neighbouring sides) of the line `dist` in from side s. */
  inFrom(s: Side, dist: number): number { return s === BACK ? this.z0 + dist : s === FRONT ? this.z1 - dist : s === LEFT ? this.x0 + dist : this.x1 - dist; }
  /** The point at t along side s, `dist` into the room. */
  point(s: Side, t: number, dist: number): [number, number] { return s & 1 ? [this.inFrom(s, dist), t] : [t, this.inFrom(s, dist)]; }
  /** Footprint of something w wide and d deep against side s, centred at t along it, `off` from the wall. */
  rect(s: Side, t: number, w: number, d: number, off = 0): Rect {
    const p = this.inFrom(s, off), q = this.inFrom(s, off + d), lo = Math.min(p, q), hi = Math.max(p, q);
    return s & 1 ? { x0: lo, x1: hi, z0: t - w / 2, z1: t + w / 2 } : { x0: t - w / 2, x1: t + w / 2, z0: lo, z1: hi };
  }
  /** Where a piece's own x coordinate lies for a spot along the wall. */
  local(sp: Spot, t: number): number { return (sp.q === 0 || sp.q === 3 ? 1 : -1) * (t - sp.t); }

  /** Whether a walker's centre may be at (x, z) as far as the walls go: 0.55 m off them, or in a doorway. */
  private offWalls(x: number, z: number): boolean {
    for (const s of SIDES) {
      const dist = s === BACK ? z - this.z0 : s === FRONT ? this.z1 - z : s === LEFT ? x - this.x0 : this.x1 - x;
      if (dist >= RW - 1e-6) continue;
      const t = s & 1 ? z : x;
      if (!this.gates.some((g) => g.side === s && !g.sill && t > g.a + RW - 0.14 && t < g.b - RW + 0.14)) return false;
    }
    return true;
  }

  /** Something now stands on this footprint. */
  occupy(rc: Rect, h: number): void { this.taken.push({ ...rc, h }); this.grid = null; }
  /** Forgets everything placed after there were n things (see taken.length). */
  rewind(n: number): void { this.taken.length = n; this.grid = null; }
  /** Call when doors or windows change. */
  changed(): void { this.grid = null; }

  /** Floods the floor a walker can reach from the first way in, on a quarter-metre grid. */
  private flood(extra?: Rect): { seen: Uint8Array; nx: number; nz: number; free: number; got: number; cell: (x: number, z: number) => number } {
    const c = 0.25, near = (k: Rect, x: number, z: number): boolean => x > k.x0 - RW + 1e-6 && x < k.x1 + RW - 1e-6 && z > k.z0 - RW + 1e-6 && z < k.z1 + RW - 1e-6;
    if (!this.grid) {
      const solids = this.taken.filter((k) => k.h > STEP);
      this.nx = Math.max(1, Math.ceil(this.wide / c - 0.01)); this.nz = Math.max(1, Math.ceil(this.deep / c - 0.01));
      this.grid = new Uint8Array(this.nx * this.nz);
      for (let j = 0; j < this.nz; j++) for (let i = 0; i < this.nx; i++) {
        const x = this.x0 + (i + 0.5) * c, z = this.z0 + (j + 0.5) * c;
        if (this.offWalls(x, z) && !solids.some((k) => near(k, x, z))) this.grid[j * this.nx + i] = 1;
      }
    }
    const nx = this.nx, nz = this.nz, open = extra ? this.grid.slice() : this.grid, seen = new Uint8Array(nx * nz);
    if (extra) {
      const i0 = clamp(Math.floor((extra.x0 - RW - this.x0) / c) - 1, 0, nx - 1), i1 = clamp(Math.ceil((extra.x1 + RW - this.x0) / c), 0, nx - 1);
      const j0 = clamp(Math.floor((extra.z0 - RW - this.z0) / c) - 1, 0, nz - 1), j1 = clamp(Math.ceil((extra.z1 + RW - this.z0) / c), 0, nz - 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (near(extra, this.x0 + (i + 0.5) * c, this.z0 + (j + 0.5) * c)) open[j * nx + i] = 0;
    }
    let free = 0, got = 0;
    for (let k = 0; k < open.length; k++) free += open[k];
    const cell = (x: number, z: number): number => clamp(Math.floor((z - this.z0) / c), 0, nz - 1) * nx + clamp(Math.floor((x - this.x0) / c), 0, nx - 1);
    let start = -1;
    for (const list of this.terms) { for (const [x, z] of list) if (open[cell(x, z)]) { start = cell(x, z); break; } if (start >= 0) break; }
    if (start < 0 && !this.terms.length) start = open.indexOf(1);
    if (start >= 0) {
      const stack = [start];
      seen[start] = 1;
      while (stack.length) {
        const k = stack.pop()!, i = k % nx, j = (k - i) / nx;
        got++;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = i + di, nj = j + dj, n = nj * nx + ni;
          if (ni < 0 || nj < 0 || ni >= nx || nj >= nz || !open[n] || seen[n]) continue;
          seen[n] = 1; stack.push(n);
        }
      }
    }
    return { seen, nx, nz, free, got, cell };
  }

  /** True if, with `extra` added, every way in still connects and no real part of the floor is cut off. */
  walkable(extra?: Rect): boolean {
    const f = this.flood(extra);
    return f.got >= 0.85 * f.free && this.terms.every((list) => list.some(([x, z]) => f.seen[f.cell(x, z)]));
  }

  /** A clear spot to stand on, as near the middle of the room as the furniture allows. */
  spot(): [number, number] {
    const f = this.flood();
    let best: [number, number] = this.terms[0]?.[0] ?? [this.cx, this.cz], far = Infinity;
    for (let k = 0; k < f.seen.length; k++) {
      if (!f.seen[k]) continue;
      const i = k % f.nx, x = this.x0 + (i + 0.5) * 0.25, z = this.z0 + ((k - i) / f.nx + 0.5) * 0.25, d = Math.hypot(x - this.cx, z - this.cz);
      if (d < far && !this.taken.some((t) => x > t.x0 - 0.4 && x < t.x1 + 0.4 && z > t.z0 - 0.4 && z < t.z1 + 0.4)) { far = d; best = [x, z]; }
    }
    return best;
  }

  free(rc: Rect, h: number, walk: boolean): boolean {
    if (rc.x0 < this.x0 - 0.01 || rc.x1 > this.x1 + 0.01 || rc.z0 < this.z0 - 0.01 || rc.z1 > this.z1 + 0.01) return false;
    if (this.keep.some((k) => hit(k, rc)) || this.taken.some((k) => hit(k, rc))) return false;
    if (this.gates.some((g) => g.sill > 0 && h > g.sill - 0.04 && hit(g.zone, rc))) return false;
    return !walk || h <= STEP || this.walkable(rc);
  }

  /** Stands a footprint w wide and d deep against side s, as near `at` along the wall as it can get; null if nothing fits. */
  put(s: Side, w: number, d: number, o: Opt = {}): Spot | null {
    const [lo, hi] = this.span(s), a = lo + w / 2, b = hi - w / 2, off = o.off ?? 0, h = o.h ?? 1;
    if (b < a - 0.02) return null;
    const want = clamp(o.at ?? (a + b) / 2, a, Math.max(a, b)), reach = Math.min(o.slide ?? 99, b - a);
    for (let k = 0; k * 0.2 <= reach + 0.01; k++) for (const t of k ? [want - k * 0.2, want + k * 0.2] : [want]) {
      if (t < a - 0.02 || t > b + 0.02) continue;
      const rc = this.rect(s, t, w, d, off);
      if (!this.free(rc, h, o.walk !== false)) continue;
      this.occupy(rc, h);
      const [x, z] = this.point(s, t, off + (o.flip ? d : 0));
      return { x, z, q: (s + (o.flip ? 2 : 0)) & 3, t, side: s };
    }
    return null;
  }

  /** put() on whichever wall takes it, tried in random order; `corner` pushes it to an end of the wall. */
  any(r: Rng, w: number, d: number, o: Opt = {}, corner = false): Spot | null {
    for (const s of mix(r, SIDES)) {
      const [lo, hi] = this.span(s), sp = this.put(s, w, d, { ...o, at: corner ? (r.next() < 0.5 ? lo : hi) : r.range(lo, hi) });
      if (sp) return sp;
    }
    return null;
  }

  /** Stands a footprint on open floor as near (x, z) as it can; the spot is its centre. */
  drop(x: number, z: number, w: number, d: number, o: Opt = {}): Spot | null {
    const h = o.h ?? 1;
    for (let k = 0; k <= 8; k++) for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== k) continue;
      const px = x + i * 0.25, pz = z + j * 0.25, rc = { x0: px - w / 2, x1: px + w / 2, z0: pz - d / 2, z1: pz + d / 2 };
      if (!this.free(rc, h, o.walk !== false)) continue;
      this.occupy(rc, h);
      return { x: px, z: pz, q: 0, t: px, side: BACK };
    }
    return null;
  }

  /** A stretch of bare wall for something flat, w wide, whose underside is `low` above the floor: clear of doors, windows, tall furniture and other pictures. */
  hang(s: Side, w: number, low: number, at?: number, slide = 99): Spot | null {
    const [lo, hi] = this.span(s), a = lo + w / 2 + 0.1, b = hi - w / 2 - 0.1;
    if (b < a) return null;
    const want = clamp(at ?? (a + b) / 2, a, b);
    for (let k = 0; k * 0.2 <= Math.min(slide, b - a) + 0.01; k++) for (const t of k ? [want - k * 0.2, want + k * 0.2] : [want]) {
      if (t < a - 0.01 || t > b + 0.01) continue;
      const u0 = t - w / 2, u1 = t + w / 2, strip = this.rect(s, t, w, 0.12);
      if (this.gates.some((g) => g.side === s && u0 < g.b + 0.12 && u1 > g.a - 0.12) || this.hung.some((g) => g.side === s && u0 < g.b + 0.1 && u1 > g.a - 0.1)) continue;
      if (this.taken.some((k2) => k2.h > low - 0.05 && hit(k2, strip))) continue;
      this.hung.push({ side: s, a: u0, b: u1 });
      const [x, z] = this.point(s, t, 0);
      return { x, z, q: s, t, side: s };
    }
    return null;
  }
}

// --- Furniture, each piece in its own frame (see B) -------------------------------

const sofa = (w: number, c: number): Block[] => [
  B(0, 0, 0, w, 0.86, 0.3, c, RND), B(0, 0, 0.24, w - 0.5, 0.44, 0.71, shade(c, 0.14), RND),
  B(-w / 2 + 0.15, 0, 0.16, 0.3, 0.62, 0.79, c, RND), B(w / 2 - 0.15, 0, 0.16, 0.3, 0.62, 0.79, c, RND),
];
const tvSet = (wood: number, screen: number): Block[] => [B(0, 0, 0.02, 2, 0.46, 0.46, wood, RND), B(0, 0.46, 0.16, 1.5, 0.86, 0.07, I.ink, G), B(0, 0.5, 0.225, 1.4, 0.78, 0.015, screen, LIT)];
const tvFlat = (screen: number): Block[] => [B(0, 0.95, 0, 1.5, 0.86, 0.07, I.ink, G), B(0, 0.99, 0.065, 1.4, 0.78, 0.015, screen, LIT)];
const shelf = (w: number, h: number, wood: number, books: number[]): Block[] => {
  const step = (h - 0.3) / books.length;
  return [B(0, 0, 0, w, h, 0.36, wood), ...books.map((c, i) => B(0, 0.2 + i * step, 0.3, w - 0.16, step - 0.18, 0.08, c, G))];
};
const armchair = (c: number): Block[] => [B(0, 0, 0, 1, 0.86, 0.3, c, RND), B(0, 0, 0.24, 1, 0.5, 0.71, shade(c, 0.14), RND)];
// The pot is too tall to step up on to, and the plant in it is as solid as the pot: nobody walks through a ficus.
const plant = (tall: boolean): Block[] => [
  B(0, 0, 0.15, 0.42, 0.5, 0.42, I.clay, CYL),
  tall ? B(0, 0.45, 0.06, 0.6, 1.3, 0.6, I.leaf, { shape: 'cone' }) : B(0, 0.42, 0.01, 0.7, 0.8, 0.7, I.leaf, { shape: 'sphere' }),
];
const floorLamp = (c: number): Block[] => [B(0, 0, 0.17, 0.06, 1.5, 0.06, I.ink, POLE), B(0, 1.42, 0, 0.4, 0.36, 0.4, c, { shape: 'cone', ...LIT })];
const picture = (w: number, h: number, low: number, c: number, frame: number): Block[] => [B(0, low, 0, w + 0.1, h + 0.1, 0.03, frame, G), B(0, low + 0.05, 0, w, h, 0.045, c, G)];
const fridge = (): Block[] => [B(0, 0, 0.02, 0.8, 1.9, 0.7, I.enamel, RND)];
const chair = (dx: number, dz: number, c: number): Block[] => [
  P(dx * 0.82, 0, dz * 0.82, 0.42, 0.44, 0.42, c, RND),
  P(dx * 1.0, 0.44, dz * 1.0, dx ? 0.06 : 0.42, 0.46, dz ? 0.06 : 0.42, c, SOFT),
];
const bed = (w: number, cover: number, wood: number): Block[] => [
  B(0, 0, 0, w + 0.1, 1, 0.1, wood, RND), B(0, 0, 0.1, w, 0.5, 2, I.linen, RND),
  B(0, 0.44, 0.75, w + 0.05, 0.13, 1.36, cover, SOFT), B(0, 0.5, 0.18, w - 0.3, 0.12, 0.38, I.enamel, SOFT),
];
const bedside = (wood: number): Block[] => [B(0, 0, 0.02, 0.46, 0.5, 0.42, wood, RND)];
const shade2 = (c: number): Block[] => [B(0, 0.5, 0.1, 0.26, 0.3, 0.26, c, { shape: 'cone', ...LIT })];
const wardrobe = (w: number, wood: number): Block[] => [B(0, 0, 0, w, 2.05, 0.58, wood)];
const desk = (w: number, wood: number, screen: number, seat: number): Block[] => [
  B(0, 0.7, 0, w, 0.06, 0.6, wood), B(0, 0, 0.04, w - 0.1, 0.7, 0.06, wood, G),
  B(0, 0.78, 0.1, 0.56, 0.36, 0.04, screen, LIT), B(0, 0, 0.62, 0.4, 0.46, 0.4, seat, CYL),
];
const tub = (): Block[] => [B(0, 0, 0, 1.7, 0.56, 0.78, I.enamel, RND), B(0, 0.5, 0.1, 1.5, 0.07, 0.58, I.water, SOFT)];
const shower = (): Block[] => [B(0, 0, 0, 0.9, 0.1, 0.9, I.enamel), B(0.43, 0.1, 0, 0.04, 1.9, 0.9, C.glass)];
const toilet = (): Block[] => [B(0, 0, 0, 0.46, 0.84, 0.2, I.enamel, RND), B(0, 0, 0.2, 0.4, 0.42, 0.52, I.enamel, RND)];
const vanity = (cab: number): Block[] => [B(0, 0, 0, 0.9, 0.82, 0.5, cab), B(0, 0.82, 0, 0.94, 0.06, 0.54, I.enamel, SOFT)];
const cat = (c: number): Block[] => [B(0, 0, 0, 0.42, 0.2, 0.2, c, SOFT), B(0.2, 0.1, 0.02, 0.17, 0.17, 0.16, c, SOFT)];

// --- The builder: plan in, walls and furniture out -------------------------------

interface Run { axis: 'x' | 'z'; at: number; lvl: number; a: number; b: number; kind: number }

class Builder {
  readonly o: Block[] = [];
  /** Nice-to-haves, added by priority (1 first) while the block budget lasts. */
  readonly more: [number, Block[]][] = [];
  readonly rooms: Room[] = [];
  readonly cuts: Cut[] = [];
  quirk = '';

  constructor(readonly r: Rng, readonly two: boolean, readonly wallColor: number, readonly paint: number, readonly wood: number, readonly floorWood: number) {}

  room(kind: RoomKind, x0: number, x1: number, z0: number, z1: number, lvl = 0): Room {
    const gar = kind === 'garage';
    const rm = new Room(kind, x0, x1, z0, z1, lvl, gar ? 0.1 : lvl ? F + 3 : F, gar ? 2.8 : this.two ? (lvl ? 2.7 : 2.8) : 2.9, gar ? 1 : 0);
    this.rooms.push(rm);
    return rm;
  }

  private cut(rm: Room, s: Side, a: number, b: number, top: number, bottom: number, open: boolean, clear: number): void {
    const [axis, at] = rm.line(s);
    this.cuts.push({ axis, at, lvl: rm.lvl, a, b, top, bottom, open, clear, lit: bottom > 0 && this.r.next() < 0.2, nx: -INX[s], nz: -INZ[s], floor: rm.y });
  }
  /** A doorway in side s of a room, centred at `at` along it. */
  door(rm: Room, s: Side, at: number, w = DOOR, top = HEAD, clear = 1.1): void { this.cut(rm, s, at - w / 2, at + w / 2, top, 0, false, clear); }
  /** No wall at all on side s: the two rooms are one space. */
  open(rm: Room, s: Side): void { const [a, b] = rm.span(s); this.cut(rm, s, a, b, 0, 0, true, 0.5); }
  window(rm: Room, s: Side, at: number, w: number, sill: number): void { this.cut(rm, s, at - w / 2, at + w / 2, HEAD, sill, false, 0); }

  /** Adds a piece at its spot. With a priority it only goes in if the block budget allows. */
  add(rm: Room, sp: Spot, blocks: Block[], pri = 0): void {
    stand(blocks, sp.x, rm.y, sp.z, sp.q, 'inside');
    if (pri) this.more.push([pri, blocks]); else this.o.push(...blocks);
  }

  /** Raises the walls the plan implies, glazes them, and tells every room where its doors and windows ended up. */
  raise(): void {
    // Along every wall line, each stretch belongs to one room (an outside wall) or two (a partition, or the wall between house and garage).
    const lines = new Map<string, { axis: 'x' | 'z'; at: number; lvl: number; edges: { a: number; b: number; rm: Room; s: Side }[] }>();
    for (const rm of this.rooms) for (const s of SIDES) {
      const [axis, at] = rm.line(s), k = `${rm.lvl}${axis}${mm(at)}`;
      let l = lines.get(k);
      if (!l) lines.set(k, (l = { axis, at, lvl: rm.lvl, edges: [] }));
      l.edges.push({ a: s & 1 ? rm.az0 : rm.ax0, b: s & 1 ? rm.az1 : rm.ax1, rm, s });
    }
    const runs: Run[] = [];
    for (const l of lines.values()) {
      const pts = [...new Set(l.edges.flatMap((e) => [mm(e.a), mm(e.b)]))].sort((p, q) => p - q).map((v) => v / 1000);
      let last: Run | null = null;
      for (let i = 0; i + 1 < pts.length; i++) {
        const p = pts[i], q = pts[i + 1], mid = (p + q) / 2, own = l.edges.filter((e) => e.a < mid && e.b > mid);
        if (!own.length) { last = null; continue; }
        const kind = own.length > 1 && own[0].rm.shell === own[1].rm.shell ? 0 : own.every((e) => e.rm.shell) ? 2 : 1; // partition, house wall, garage wall
        if (own.length === 1) own[0].rm.ext[own[0].s].push([p, q]);
        if (last && last.kind === kind && mm(last.b) === mm(p)) last.b = q; else runs.push((last = { axis: l.axis, at: l.at, lvl: l.lvl, a: p, b: q, kind }));
      }
    }
    this.glaze();
    const on = (c: Cut, axis: 'x' | 'z', at: number, lvl: number): boolean => c.axis === axis && c.lvl === lvl && mm(c.at) === mm(at);
    for (const run of runs) {
      const ext = run.kind > 0, gar = run.kind === 2;
      const y0 = gar ? 0.1 : run.lvl ? F + 3 : F, h = gar ? 2.8 : this.two ? (run.lvl ? 2.7 : ext ? 3 : 2.8) : 2.9;
      // Outside walls along x run through the corners, walls along z stop at the faces of the ones they meet: no notches, no doubled faces.
      const grow = run.axis === 'x' ? (ext ? T / 2 : 0) : -T / 2;
      let from = run.a - grow, gaps: Gap[] = [];
      const color = ext ? this.wallColor : this.paint, extra: Partial<Block> = ext ? {} : { inside: true };
      const flush = (to: number): void => {
        if (to - from > 0.15) {
          // Several openings in one stretch share one band of wall above their heads instead of a lintel each.
          const up = gaps.length > 1 ? HEAD : h, mid = (from + to) / 2;
          this.o.push(...wall(run.axis, run.at, from, to, y0, up, T, color, gaps, extra));
          if (up < h) this.o.push(run.axis === 'x' ? P(mid, y0 + up, run.at, to - from, h - up, T, color, extra) : P(run.at, y0 + up, mid, T, h - up, to - from, color, extra));
        }
        gaps = [];
      };
      for (const c of this.cuts.filter((k) => on(k, run.axis, run.at, run.lvl) && k.b > run.a + 0.01 && k.a < run.b - 0.01).sort((p, q) => p.a - q.a)) {
        if (c.open) { flush(c.a); from = c.b; } else gaps.push({ from: c.a, to: c.b, top: c.top, bottom: c.bottom || undefined });
      }
      flush(run.b + grow);
    }
    // Glass in every window, a sill under it outside, a bar down the middle of the wide ones.
    for (const c of this.cuts) if (c.bottom) {
      const mid = (c.a + c.b) / 2, len = c.b - c.a, y = c.floor + c.bottom, hh = c.top - c.bottom, x = c.axis === 'x', glass = c.lit ? C.lamp : C.glass;
      this.o.push(x ? P(mid, y, c.at, len, hh, 0.06, glass, { ghost: true, glow: c.lit }) : P(c.at, y, mid, 0.06, hh, len, glass, { ghost: true, glow: c.lit }));
      this.more.push([c.nz > 0 ? 1 : 3, [P((x ? mid : c.at) + c.nx * 0.07, y - 0.08, (x ? c.at : mid) + c.nz * 0.07, x ? len + 0.3 : T + 0.14, 0.08, x ? T + 0.14 : len + 0.3, C.trim, { ghost: true, detail: true })]]);
      if (len > 1.45) this.more.push([3, [x ? P(mid, y, c.at, 0.07, hh, 0.1, C.trim, { ghost: true, detail: true }) : P(c.at, y, mid, 0.1, hh, 0.07, C.trim, { ghost: true, detail: true })]]);
    }
    for (const rm of this.rooms) {
      for (const s of SIDES) {
        const [axis, at] = rm.line(s), [lo, hi] = rm.span(s);
        for (const c of this.cuts) {
          if (!on(c, axis, at, rm.lvl) || c.b < lo + 0.05 || c.a > hi - 0.05) continue;
          const a = Math.max(c.a, lo), b = Math.min(c.b, hi), mid = (a + b) / 2;
          if (c.bottom) { rm.gates.push({ side: s, a, b, sill: c.bottom, zone: rm.rect(s, mid, b - a, 0.45) }); continue; }
          const zone = rm.rect(s, mid, b - a + 0.2, c.clear), ways: [number, number][] = [];
          rm.keep.push(zone);
          if (b - a < 1.3) continue; // the sliver of a doorway that mostly belongs to the room next door
          rm.gates.push({ side: s, a, b, sill: 0, zone });
          for (let t = a + RW - 0.1; t <= b - RW + 0.1 + 1e-6; t += 0.25) ways.push(rm.point(s, t, 0.13));
          rm.terms.push(ways.length ? ways : [rm.point(s, mid, 0.13)]);
        }
      }
      // Flooring from wall line to wall line, so open-plan rooms meet without a seam; a lamp on every ceiling.
      const k = rm.kind, floor = k === 'kitchen' ? I.lino : k === 'bathroom' ? I.tile : k === 'bedroom' || k === 'kids' ? this.r.pick(CARPETS) : k === 'garage' ? 0 : this.floorWood;
      if (floor) this.o.push(P((rm.ax0 + rm.ax1) / 2, rm.y, (rm.az0 + rm.az1) / 2, rm.ax1 - rm.ax0, 0.02, rm.az1 - rm.az0, floor, { ghost: true, inside: true }));
      const lamp = P(rm.cx, rm.y + rm.high - 0.12, rm.cz, k === 'garage' ? 1.6 : 0.5, 0.12, k === 'garage' ? 0.2 : 0.5, I.linen, { shape: k === 'garage' ? 'box' : 'cyl', ghost: true, glow: true, inside: true });
      if (k === 'living' || k === 'kitchen' || k === 'garage') this.o.push(lamp); else this.more.push([2, [lamp]]);
    }
  }

  /** A window for every room that has an outside wall: wide in the living room, high in the bathroom, over the sink in the kitchen. */
  private glaze(): void {
    const r = this.r;
    for (const rm of this.rooms) {
      let n = 0;
      for (const s of [FRONT, BACK, LEFT, RIGHT] as Side[]) {
        const [axis, at] = rm.line(s), [lo, hi] = rm.span(s);
        const stops = this.cuts.filter((c) => c.axis === axis && c.lvl === rm.lvl && mm(c.at) === mm(at)).sort((p, q) => p.a - q.a);
        let best: [number, number] | null = null;
        for (const [p, q] of join(rm.ext[s])) {
          let a = Math.max(p, lo);
          for (const c of [...stops, null]) {
            const b = Math.min(q, hi, c ? c.a - 0.3 : Infinity);
            if (b - a > (best ? best[1] - best[0] : 0)) best = [a, b];
            if (c) a = Math.max(a, c.b + 0.3);
          }
        }
        if (!best) continue;
        const len = best[1] - best[0], k = rm.kind;
        let w = 0, sill = 0.95;
        if (k === 'living') { if (!n) { w = Math.min(2.6, len - 0.9); sill = 0.9; } else if (n < 2 && r.next() < 0.35) w = 1.3; }
        else if (k === 'kitchen') { if (!n) { w = Math.min(rm.wide * rm.deep < 16 ? 1 : 1.6, len - 0.9); sill = 1.1; } }
        else if (k === 'bedroom' || k === 'kids') { if (!n) w = Math.min(1.6, len - 0.9); }
        else if (k === 'bathroom') { if (!n) { w = 0.8; sill = 1.5; } }
        else if (k === 'garage') { if (s === RIGHT && r.next() < 0.4) { w = 1.2; sill = 1.3; } }
        else if (!n && r.next() < 0.3) { w = 0.8; sill = 1.2; }
        if (w < 0.8 || len < w + 0.7) continue;
        const slack = (len - w) / 2 - 0.35;
        this.window(rm, s, (best[0] + best[1]) / 2 + r.range(-slack, slack) * 0.6, w, sill);
        n++;
      }
    }
  }

  furnish(rm: Room): void {
    if (rm.kind === 'living') this.living(rm);
    else if (rm.kind === 'kitchen') this.kitchen(rm);
    else if (rm.kind === 'bedroom' || rm.kind === 'kids') { if (this.quirk === 'fish' && rm.kind === 'kids') this.fishRoom(rm); else this.bedroom(rm, rm.kind === 'kids'); }
    else if (rm.kind === 'bathroom') this.bathroom(rm);
    else if (rm.kind === 'hall') this.hall(rm);
    else if (rm.kind === 'landing') this.landing(rm);
    else if (rm.kind === 'garage') this.garage(rm);
  }

  /** A rug lying on the floor of a room, clipped to it. */
  private rug(rm: Room, x: number, z: number, w: number, d: number, color: number, round = false, pri = 1): void {
    const x0 = Math.max(rm.x0 + 0.15, x - w / 2), x1 = Math.min(rm.x1 - 0.15, x + w / 2), z0 = Math.max(rm.z0 + 0.15, z - d / 2), z1 = Math.min(rm.z1 - 0.15, z + d / 2);
    if (x1 - x0 < 0.8 || z1 - z0 < 0.8) return;
    this.more.push([pri, [P((x0 + x1) / 2, rm.y + 0.02, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0, color, { ghost: true, inside: true, shape: round ? 'cyl' : 'box' })]]);
  }

  /** Pictures on whatever walls are still bare. */
  private art(rm: Room, n: number, pri = 1): void {
    const r = this.r;
    for (const s of mix(r, SIDES).slice(0, n)) {
      const w = r.range(0.6, 1.2), h = r.range(0.5, 0.9), sp = rm.hang(s, w + 0.1, 1.2, r.range(...rm.span(s)));
      if (sp) this.add(rm, sp, picture(w, h, 1.3, r.pick(ART), r.pick([I.walnut, I.ink, I.enamel, I.mustard])), pri);
    }
  }

  /** Curtains either side of every window. */
  private curtains(rm: Room, color: number): void {
    for (const g of rm.gates) if (g.sill && g.sill < 1.2) {
      const [x, z] = rm.point(g.side, (g.a + g.b) / 2, 0), half = (g.b - g.a) / 2;
      this.add(rm, { x, z, q: g.side, t: 0, side: g.side }, [-1, 1].map((k) => B(k * (half + 0.1), g.sill - 0.15, 0.01, 0.3, 2.42 - g.sill, 0.07, color, SOFT)), 2);
    }
  }

  private living(rm: Room): void {
    const r = this.r, fab = r.pick(FABRICS), screen = r.pick(SCREENS);
    let sw = Math.min(rm.wide, rm.deep) > 4.3 ? 2.3 : 1.9;
    // A fireplace on the gable wall, where the chimney can climb outside.
    if (this.quirk !== 'tub' && rm.ext[LEFT].length && r.next() < 0.55) {
      const fp = rm.put(LEFT, 1.5, 0.42, { h: 1.3 });
      if (fp) {
        rm.memo.fire = fp; rm.things.push('fireplace');
        this.add(rm, fp, [B(0, 0, 0, 1.5, 1.2, 0.42, I.clay), B(0, 0, 0.42, 0.8, 0.7, 0.02, I.ink, G), B(0, 0.02, 0.43, 0.5, 0.3, 0.03, C.tangerine, { shape: 'dome', ...LIT })]);
        this.add(rm, fp, [B(0, 1.2, 0, 1.7, 0.08, 0.5, this.wood, G)], 1);
      }
    }
    // The TV on one wall and the sofa facing it: against the far wall if that is near enough, else out on the floor.
    let tv: Spot | null = null, seat: Spot | null = null, flat = false, reach = 0;
    for (const s of mix(r, SIDES)) {
      const n = rm.taken.length, m = rm.hung.length, across = rm.across(s);
      tv = rm.put(s, 2, 0.5, { h: 1.3 });
      flat = !tv;
      if (!tv && !(tv = rm.hang(s, 1.6, 0.7))) continue;
      const base = flat ? 0.1 : 0.5;
      for (const gap of [-1, 2.4, 1.9, 1.4]) {
        if (gap < 0) {
          if (across - 0.95 - base > 3.4 || across - 0.95 - base < 1.2) continue;
          seat = rm.put(opposite(s), sw, 0.95, { h: 0.85, at: tv.t, slide: 1 }); reach = across - 0.95;
        } else { seat = rm.put(s, sw, 0.95, { h: 0.85, at: tv.t, off: base + gap, flip: true, slide: 1 }); reach = base + gap; }
        if (seat) break;
      }
      if (seat) break;
      rm.rewind(n); rm.hung.length = m; tv = null;
    }
    if (!tv) {
      tv = rm.any(r, 2, 0.5, { h: 1.3 });
      flat = !tv;
      if (!tv) for (const s of mix(r, SIDES)) if ((tv = rm.hang(s, 1.6, 0.7))) break;
      seat = rm.any(r, sw, 0.95, { h: 0.85 });
      if (!seat) { sw = 1.5; seat = rm.any(r, sw, 0.95, { h: 0.85 }); }
      reach = 0;
    }
    if (tv) { this.add(rm, tv, flat ? tvFlat(screen) : tvSet(this.wood, screen)); rm.things.push('tv'); }
    if (seat) {
      this.add(rm, seat, sofa(sw, fab));
      this.add(rm, seat, [B(r.range(-0.5, 0.5), 0.44, 0.3, 0.4, 0.36, 0.16, r.pick(FABRICS), SOFT)], 2);
      rm.memo.sofa = seat; rm.things.push('sofa');
    }
    if (tv && seat && reach) {
      const base = flat ? 0.1 : 0.5, m = (base + reach) / 2, at = (tv.t + seat.t) / 2;
      const [x, z] = rm.point(tv.side, at, m);
      this.rug(rm, x, z, tv.side & 1 ? 2 : 2.7, tv.side & 1 ? 2.7 : 2, r.pick(CARPETS));
      const tb = this.quirk === 'tub' ? null : rm.put(tv.side, 1.1, 0.6, { h: 0.4, at, off: m - 0.3, slide: 0.6, walk: false });
      if (tb) {
        this.add(rm, tb, [B(0, 0, 0, 1.1, 0.38, 0.6, this.wood, RND)]);
        this.add(rm, tb, [B(0.25, 0.38, 0.2, 0.12, 0.12, 0.12, r.pick(ART), POLE), B(-0.2, 0.38, 0.15, 0.36, 0.03, 0.26, I.enamel, G)], 2);
        rm.memo.table = tb;
      }
      // An armchair on a side wall, looking across the gap.
      for (const adj of mix(r, [(tv.side + 1) & 3, (tv.side + 3) & 3] as Side[])) {
        const ch = rm.put(adj, 1, 0.95, { h: 0.85, at: rm.inFrom(tv.side, m), slide: 1.2 });
        if (ch) { this.add(rm, ch, armchair(r.pick(FABRICS))); rm.memo.chair = ch; break; }
      }
    }
    if (this.quirk === 'tub') this.hotTub(rm);
    const bs = rm.any(r, 1.3, 0.38, { h: 1.9 });
    if (bs) { this.add(rm, bs, shelf(1.3, 1.9, this.wood, [r.pick(ART), r.pick(ART)])); rm.things.push('bookshelf'); }
    for (let i = this.quirk === 'jungle' ? 5 : 1; i-- > 0;) {
      const pl = rm.any(r, 0.72, 0.72, { h: 1.2 }, true);
      if (pl) this.add(rm, pl, plant(r.next() < 0.5), this.quirk === 'jungle' ? 0 : 1);
    }
    const lp = seat && seat.q === seat.side ? rm.put(seat.side, 0.4, 0.4, { h: 0.1, at: seat.t + (r.next() < 0.5 ? -1 : 1) * (sw / 2 + 0.3), slide: 0.4, walk: false }) : rm.any(r, 0.4, 0.4, { h: 0.1, walk: false }, true);
    if (lp) this.add(rm, lp, floorLamp(r.pick([I.linen, I.mustard, C.lamp])), 1);
    if (this.quirk === 'plot') this.plotWall(rm);
    if (this.quirk === 'pizza') this.pizza(rm);
    this.art(rm, 2);
    this.curtains(rm, shade(fab, 0.25));
  }

  /** Somebody plumbed a hot tub into the living room. The floor has opinions about it. */
  private hotTub(rm: Room): void {
    const sp = rm.drop(rm.cx + this.r.range(-0.5, 0.5), rm.cz + this.r.range(-0.5, 0.5), 2.6, 2.1, { h: 0.8 });
    if (!sp) return;
    rm.things.push('hot tub');
    this.add(rm, sp, [P(-0.25, 0, 0, 2.1, 0.8, 2.1, I.walnut, CYL), P(-0.25, 0.74, 0, 1.8, 0.08, 1.8, C.water, { shape: 'cyl', ...LIT }), P(1.02, 0, 0, 0.5, 0.4, 0.8, I.walnut), P(0.05, 0.8, 0.2, 0.3, 0.3, 0.3, C.yellow, BALL), P(-0.25, 0, 0, 2.9, 0.025, 2.9, I.water, { shape: 'cyl', ghost: true })]);
  }

  /** The wall where it all connects: cork, clippings, string. It does not connect. */
  private plotWall(rm: Room): void {
    const r = this.r;
    for (const s of mix(r, SIDES)) {
      const sp = rm.hang(s, 2.4, 0.9);
      if (!sp) continue;
      rm.things.push('conspiracy wall');
      const bits: Block[] = [B(0, 0.95, 0, 2.3, 1.35, 0.04, I.cork, G)];
      for (let i = 0; i < 5; i++) bits.push(B(-0.9 + i * 0.45, 1.1 + ((i * 7) % 3) * 0.33, 0.04, 0.3, 0.24, 0.012, i % 2 ? I.enamel : I.mustard, G));
      bits.push(B(0, 1.55, 0.05, 1.9, 0.025, 0.012, C.red, G), B(-0.45, 1.25, 0.05, 0.025, 0.8, 0.012, C.red, G), B(0.5, 1.4, 0.05, 0.025, 0.7, 0.012, C.red, G), B(0.45, 1.72, 0.05, 0.3, 0.3, 0.012, C.red, POLE));
      this.add(rm, sp, bits);
      return;
    }
  }

  /** Nobody here has cooked since the oven incident. */
  private pizza(rm: Room): void {
    const r = this.r;
    for (let i = 0; i < 3; i++) {
      const sp = rm.any(r, 0.5, 0.5, { h: 0.1, walk: false });
      if (sp) this.add(rm, sp, [B(0, 0, 0.02, 0.46, 0.06 * r.int(2, 7), 0.46, I.card, G), B(0.3, 0, 0.3, 0.08, 0.13, 0.08, r.pick([C.red, C.teal, I.steel]), POLE)]);
    }
    rm.things.push('pizza boxes');
  }

  private kitchen(rm: Room): void {
    const r = this.r, cab = r.pick(CABINETS), top = r.pick([I.stone, I.enamel, I.ink, I.oak]);
    // The counter: as long a run as fits, on an outside wall if there is one (the window lands over the sink).
    const order = mix(r, SIDES).sort((p, q) => rm.ext[q].length - rm.ext[p].length);
    let run: Spot | null = null, fr: Spot | null = null, L = 0;
    // A counter with no room left for the fridge is taken back and tried shorter or elsewhere.
    find: for (const pass of [0, 1]) for (const len of rm.wide * rm.deep < 16 ? [2.2, 1.8, 1.4] : [3.4, 2.8, 2.2, 1.8]) for (const s of order) {
      const n = rm.taken.length, c = rm.put(s, len, 0.62, { h: 0.9 });
      if (!c) continue;
      const f = rm.put(s, 0.84, 0.74, { h: 1.9, at: c.t + (r.next() < 0.5 ? -1 : 1) * (len / 2 + 0.42), slide: 1 }) ?? rm.put(s, 0.84, 0.74, { h: 1.9 }) ?? rm.any(r, 0.84, 0.74, { h: 1.9 });
      if (!f && !pass) { rm.rewind(n); continue; }
      run = c; fr = f; L = len;
      break find;
    }
    if (run) {
      rm.memo.run = run; rm.things.push('counter');
      const win = rm.gates.find((g) => g.sill && g.side === run!.side && (g.a + g.b) / 2 > run!.t - L / 2 + 0.4 && (g.a + g.b) / 2 < run!.t + L / 2 - 0.4);
      const sink = win ? rm.local(run, (win.a + win.b) / 2) : -L / 4, hob = sink > 0 ? -L / 2 + 0.45 : L / 2 - 0.45;
      this.add(rm, run, [
        B(0, 0, 0, L, 0.88, 0.6, cab), B(0, 0.88, 0, L + 0.04, 0.05, 0.64, top, G),
        B(sink, 0.9, 0.12, 0.7, 0.045, 0.4, I.steel, SOFT), B(hob, 0.925, 0.07, 0.62, 0.02, 0.5, top === I.ink ? I.steel : I.ink, G),
      ]);
      this.add(rm, run, [B(sink, 0.93, 0.03, 0.06, 0.28, 0.06, I.steel, POLE), B(hob, 0.2, 0.6, 0.56, 0.48, 0.015, I.ink, G)], 1);
      this.add(rm, run, [B(0, 0.72, 0.6, L - 0.2, 0.03, 0.02, I.steel, G)], 3);
      // Cupboards on the wall above, wherever the window is not.
      for (const [len, dx] of [[L, 0], [L / 2, -L / 4], [L / 2, L / 4]]) {
        const wc = rm.hang(run.side, len - 0.2, 1.5, run.t + (run.q === 0 || run.q === 3 ? dx : -dx), 0);
        if (wc) { this.add(rm, wc, [B(0, 1.5, 0, len - 0.1, 0.72, 0.34, cab)]); break; }
      }
      const mid = Math.abs(sink + hob) / 2 < 0.3 ? L / 4 : (sink + hob) / 2;
      this.add(rm, run, [B(mid, 0.93, 0.18, 0.3, 0.2, 0.22, r.pick([I.steel, C.red, I.mustard]), SOFT), B(mid + 0.42, 0.93, 0.2, 0.18, 0.26, 0.18, r.pick(ART), POLE)], 2);
      if (fr) {
        rm.memo.fridge = fr; rm.things.push('fridge');
        this.add(rm, fr, fridge());
        this.add(rm, fr, [B(0, 1.25, 0.72, 0.8, 0.02, 0.012, I.steel, G), B(-0.3, 1.35, 0.72, 0.04, 0.4, 0.04, I.steel, G)], 1);
        this.add(rm, fr, [B(0.15, 1.5, 0.72, 0.16, 0.2, 0.012, r.pick(ART), G)], 3);
      }
    }
    // Somewhere to eat: a round table with four chairs if the floor allows, two if not.
    const wd = r.pick(WOODS), seat = r.pick(FABRICS);
    let ate = false;
    for (const [w, d] of [[2.1, 2.1], [2.1, 1.1], [1.1, 2.1]]) {
      const sp = rm.drop(rm.cx, rm.cz, w, d, { h: 0.76 });
      if (!sp) continue;
      rm.memo.table = sp; rm.things.push('table'); ate = true;
      this.add(rm, sp, [P(0, 0.7, 0, 1.1, 0.07, 1.1, wd, CYL), P(0, 0, 0, 0.2, 0.7, 0.2, wd, POLE), ...(w > 2 ? [chair(-1, 0, seat), chair(1, 0, seat)] : [chair(0, -1, seat), chair(0, 1, seat)]).flat()]);
      if (w > 2 && d > 2) this.add(rm, sp, [chair(0, -1, seat), chair(0, 1, seat)].flat(), 1);
      this.add(rm, sp, [P(0, 0.77, 0, 0.4, 0.1, 0.4, I.cork, { shape: 'dome', ghost: true }), P(0.05, 0.82, 0, 0.16, 0.16, 0.16, r.pick([C.red, C.tangerine, C.lime]), BALL)], 2);
      break;
    }
    if (!ate) {
      // No floor for a table: a breakfast bar against a wall, a stool at each end.
      for (const len of [2.1, 1.7]) {
        const sp = rm.any(r, len, 0.72, { h: 0.76 });
        if (!sp) continue;
        rm.things.push('table');
        this.add(rm, sp, [B(0, 0.68, 0, len - 1.1, 0.07, 0.7, wd), B(0, 0, 0.06, len - 1.3, 0.68, 0.08, wd, G), B(-len / 2 + 0.25, 0, 0.15, 0.4, 0.46, 0.4, seat, CYL), B(len / 2 - 0.25, 0, 0.15, 0.4, 0.46, 0.4, seat, CYL)]);
        break;
      }
    }
    const bin = rm.any(r, 0.42, 0.42, { h: 0.6 }, true);
    if (bin) this.add(rm, bin, [B(0, 0, 0.02, 0.4, 0.6, 0.4, I.steel, CYL)], 1);
    if (this.quirk === 'pizza') this.pizza(rm);
    if (rm.wide * rm.deep > 15) this.art(rm, 1, 2);
  }

  private bedroom(rm: Room, kid: boolean): void {
    const r = this.r, cover = r.pick(FABRICS), wd = kid ? r.pick(WOODS) : this.wood, bw = kid ? 1.05 : Math.min(rm.wide, rm.deep) < 3.3 ? 1.4 : 1.6;
    let b: Spot | null = null;
    for (const s of mix(r, SIDES)) {
      const [lo, hi] = rm.span(s);
      if ((b = rm.put(s, bw + 0.1, 2.1, { h: 0.6, at: kid ? (r.next() < 0.5 ? lo : hi) : undefined }))) break;
    }
    if (b) {
      rm.memo.bed = b; rm.things.push('bed');
      this.add(rm, b, bed(bw, cover, wd));
      for (const k of kid ? [r.next() < 0.5 ? -1 : 1] : [-1, 1]) {
        const bs = rm.put(b.side, 0.5, 0.45, { h: 0.5, at: b.t + k * (bw / 2 + 0.33), slide: 0.05 });
        if (bs) { this.add(rm, bs, bedside(wd), k < 0 || kid ? 0 : 1); this.add(rm, bs, shade2(r.pick([I.linen, I.mustard, C.lamp])), 1); }
      }
      this.add(rm, b, [B(0, 0, 0.1, bw + 0.06, 0.24, 2.02, wd, G)], 3);
      if (!kid) { const p = rm.hang(b.side, 1.1, 1.2, b.t, 0.2); if (p) this.add(rm, p, picture(1, 0.6, 1.35, r.pick(ART), I.walnut), 1); }
    }
    for (const ww of kid ? [1] : [1.5, 1]) {
      const wr = rm.any(r, ww, 0.6, { h: 2.05 });
      if (!wr) continue;
      this.add(rm, wr, wardrobe(ww, wd)); rm.things.push('wardrobe');
      this.add(rm, wr, [B(0, 0.08, 0.58, 0.03, 1.9, 0.012, I.ink, G)], 2);
      break;
    }
    if (kid || r.next() < 0.4) {
      for (const [dw, dd] of [[1.3, 1.05], [1, 1.05], [1, 0.62]]) {
        const dk = rm.any(r, dw, dd, { h: 0.76 });
        if (!dk) continue;
        this.add(rm, dk, desk(dw, wd, r.pick(SCREENS), r.pick(FABRICS)).slice(0, dd > 1 ? 4 : 3)); rm.things.push('desk');
        break;
      }
    } else {
      const dr = rm.any(r, 1.1, 0.5, { h: 0.85 });
      if (dr) {
        this.add(rm, dr, [B(0, 0, 0, 1.1, 0.85, 0.48, wd, RND)]);
        this.add(rm, dr, [B(0, 0.28, 0.48, 0.9, 0.02, 0.012, I.ink, G), B(0, 0.56, 0.48, 0.9, 0.02, 0.012, I.ink, G)], 3);
        const mr = rm.hang(dr.side, 0.7, 1, dr.t, 0);
        if (mr) this.add(rm, mr, picture(0.6, 0.8, 1.05, C.glass, I.mustard), 2);
      }
    }
    this.rug(rm, rm.cx, rm.cz, kid ? 1.7 : 2.2, kid ? 1.7 : 1.5, r.pick(CARPETS), kid);
    if (kid) {
      // Posters with nothing a lawyer could object to, a ball, and the laundry heap every teenager grows.
      for (const s of mix(r, SIDES).slice(0, 3)) {
        const w = r.range(0.6, 0.9), p = rm.hang(s, w + 0.06, 1.1, r.range(...rm.span(s)));
        if (p) this.add(rm, p, [B(0, 1.15, 0, w, r.range(0.8, 1.1), 0.03, r.pick(ART), G)], 1);
      }
      const toy = rm.any(r, 0.4, 0.4, { h: 0.1, walk: false });
      if (toy) this.add(rm, toy, [B(0, 0, 0.05, 0.3, 0.3, 0.3, r.pick([C.red, C.yellow, C.blue, C.lime]), BALL)], 2);
      const heap = rm.any(r, 0.7, 0.6, { h: 0.1, walk: false }, true);
      if (heap) this.add(rm, heap, [B(0, 0, 0.02, 0.66, 0.3, 0.56, r.pick(FABRICS), { shape: 'dome', ghost: true })], 2);
    } else this.art(rm, 1, 2);
    this.curtains(rm, shade(cover, 0.3));
  }

  /** The spare room went to the fish. All of it. */
  private fishRoom(rm: Room): void {
    const r = this.r;
    let n = 0;
    for (let i = 0; i < 5; i++) {
      const w = r.pick([1.2, 1.5, 0.9]), sp = rm.any(r, w, 0.55, { h: 1.3 });
      if (!sp) continue;
      n++;
      this.add(rm, sp, [B(0, 0, 0, w, 0.7, 0.5, I.ink), B(0, 0.7, 0.03, w - 0.06, 0.55, 0.44, r.pick([0x6fd0d8, 0x7fe0b0, 0x8fb8f0]), LIT), B(r.range(-0.3, 0.3), 0.9, 0.46, 0.14, 0.09, 0.03, r.pick([C.tangerine, C.yellow, C.pink]), SOFT)]);
      this.add(rm, sp, [B(0, 1.25, 0, w, 0.06, 0.5, I.ink, G)], 2);
    }
    const st = rm.drop(rm.cx, rm.cz, 0.5, 0.5, { h: 0.5 });
    if (st) this.add(rm, st, [P(0, 0, 0, 0.42, 0.46, 0.42, r.pick(FABRICS), CYL)]);
    if (n) rm.things.push('aquariums');
  }

  private bathroom(rm: Room): void {
    const r = this.r, cab = r.pick(CABINETS), towel = r.pick(FABRICS);
    // Bath if it fits with the rest, else a shower, else just the essentials.
    for (const mode of [0, 1, 2]) {
      const n = rm.taken.length;
      let wet: Spot | null = null;
      if (mode === 0) for (const s of mix(r, SIDES)) { const [lo, hi] = rm.span(s); if ((wet = rm.put(s, 1.7, 0.8, { h: 0.56, at: r.next() < 0.5 ? lo : hi }))) break; }
      if (mode === 1) wet = rm.any(r, 0.92, 0.92, { h: 2 }, true);
      if (mode < 2 && !wet) continue;
      const wc = rm.any(r, 0.62, 0.74, { h: 0.85 }), vn = wc && rm.any(r, 0.9, 0.52, { h: 0.85 });
      if ((!wc || !vn) && mode < 2) { rm.rewind(n); continue; }
      if (wet) {
        this.add(rm, wet, mode ? shower() : tub()); rm.things.push(mode ? 'shower' : 'bath');
        const [x, z] = rm.point(wet.side, wet.t, mode ? 1.3 : 1.2);
        this.rug(rm, x, z, wet.side & 1 ? 0.6 : 1, wet.side & 1 ? 1 : 0.6, shade(towel, 0.2), false, 2);
      }
      if (wc) { this.add(rm, wc, toilet()); rm.things.push('toilet'); }
      if (vn) {
        this.add(rm, vn, vanity(cab)); rm.things.push('sink');
        const mr = rm.hang(vn.side, 0.8, 1.1, vn.t, 0);
        if (mr) this.add(rm, mr, [B(0, 1.15, 0, 0.7, 0.8, 0.04, C.glass, G)]);
        this.add(rm, vn, [B(0, 0.88, 0.05, 0.05, 0.2, 0.05, I.steel, POLE)], 2);
      }
      break;
    }
    for (const s of mix(r, SIDES)) {
      const p = rm.hang(s, 0.7, 0.9);
      if (!p) continue;
      this.add(rm, p, [B(0, 1.5, 0, 0.7, 0.04, 0.06, I.steel, G), B(0, 1, 0.01, 0.5, 0.52, 0.06, towel, SOFT)], 2);
      break;
    }
  }

  private hall(rm: Room): void {
    const r = this.r, tall = rm.deep > rm.wide, long: Side[] = tall ? [LEFT, RIGHT] : [BACK, FRONT], short: Side[] = tall ? [BACK, FRONT] : [LEFT, RIGHT];
    for (const s of [...mix(r, long), ...mix(r, short)]) {
      const sp = rm.hang(s, 1.2, 0.7);
      if (!sp) continue;
      rm.things.push('coats');
      this.add(rm, sp, [B(0, 1.6, 0, 1.1, 0.09, 0.05, this.wood, G), B(-0.3, 0.85, 0.03, 0.3, 0.76, 0.2, r.pick(FABRICS), SOFT)]);
      this.add(rm, sp, [B(0.22, 0.98, 0.03, 0.28, 0.63, 0.18, r.pick(FABRICS), SOFT), B(-0.28, 0, 0.06, 0.24, 0.1, 0.3, I.ink, SOFT), B(0.1, 0, 0.05, 0.24, 0.12, 0.3, r.pick([C.red, I.walnut, C.yellow]), SOFT)], 1);
      break;
    }
    const bench = rm.any(r, 1, 0.36, { h: 0.44, walk: false });
    if (bench) this.add(rm, bench, [B(0, 0, 0, 1, 0.42, 0.34, this.wood, RND)], 1);
    this.rug(rm, rm.cx, rm.cz, tall ? rm.wide - 0.7 : rm.wide - 1.6, tall ? rm.deep - 1.6 : rm.deep - 0.7, r.pick(FABRICS));
    this.art(rm, 2, 2);
  }

  private landing(rm: Room): void {
    const r = this.r, pl = rm.any(r, 0.72, 0.72, { h: 1.2 }, true);
    if (pl) this.add(rm, pl, plant(true), 1);
    const bs = rm.any(r, 1.1, 0.38, { h: 1.3 });
    if (bs) this.add(rm, bs, shelf(1.1, 1.3, this.wood, [r.pick(ART), r.pick(ART)]), 1);
    const ch = rm.any(r, 1, 0.95, { h: 0.85 }, true);
    if (ch) this.add(rm, ch, armchair(r.pick(FABRICS)), 1);
    this.art(rm, 2, 1);
  }

  private garage(rm: Room): void {
    const r = this.r, [lo, hi] = rm.span(BACK), band = this.quirk === 'band';
    const wb = rm.put(BACK, 2.2, 0.62, { h: 0.9, at: r.next() < 0.5 ? lo : hi });
    if (wb) {
      rm.things.push('workbench');
      this.add(rm, wb, [B(0, 0.82, 0, 2.2, 0.08, 0.62, I.oak), B(0, 0, 0.04, 2.04, 0.82, 0.52, C.metalDark), B(0.6, 0.9, 0.15, 0.45, 0.22, 0.26, C.red, SOFT)]);
      this.add(rm, wb, [B(0, 1.1, 0, 2, 0.9, 0.03, I.cork, G), B(-0.55, 1.3, 0.03, 0.08, 0.5, 0.025, I.steel, G), B(0, 1.5, 0.03, 0.45, 0.1, 0.025, C.red, G)], 1);
    }
    const sh = rm.put(BACK, 1.4, 0.45, { h: 1.9, at: wb && wb.t < (lo + hi) / 2 ? hi : lo }) ?? rm.put(RIGHT, 1.4, 0.45, { h: 1.9, at: rm.z0 });
    if (sh) { this.add(rm, sh, shelf(1.4, 1.9, C.metalDark, [C.yellow, I.steel, C.red])); rm.things.push('shelves'); }
    if (band) {
      // Thursdays, loud, until the neighbours phone.
      const kit = rm.drop(rm.cx, rm.cz - 1, 1.7, 1.4, { h: 0.9 });
      if (kit) this.add(rm, kit, [P(0, 0, 0.2, 0.62, 0.62, 0.42, C.red, RND), P(-0.55, 0.5, 0, 0.4, 0.18, 0.4, I.enamel, CYL), P(0.55, 0.45, -0.05, 0.46, 0.24, 0.46, C.red, CYL), P(-0.7, 1.05, -0.4, 0.46, 0.025, 0.46, I.mustard, POLE), P(0.72, 1.15, -0.42, 0.5, 0.025, 0.5, I.mustard, POLE), P(0, 0, -0.45, 0.36, 0.5, 0.36, I.ink, CYL)]);
      const amp = rm.any(r, 0.8, 0.45, { h: 0.9 });
      if (amp) this.add(rm, amp, [B(0, 0, 0, 0.78, 0.9, 0.42, I.ink), B(0, 0.08, 0.42, 0.66, 0.6, 0.015, I.slab, G), B(0.6, 0, 0.1, 0.1, 1.05, 0.34, r.pick([C.red, C.teal, C.yellow]), SOFT)]);
      const mic = rm.drop(rm.cx + 0.2, rm.cz + 0.9, 0.3, 0.3, { h: 0.1, walk: false });
      if (mic) this.add(rm, mic, [P(0, 0, 0, 0.05, 1.45, 0.05, I.steel, POLE), P(0, 1.42, 0, 0.1, 0.14, 0.1, I.ink, BALL)]);
      rm.things.push('band');
    } else if (r.next() < 0.28) {
      const sp = rm.drop(rm.cx, rm.cz + 0.2, 2, 4.5, { h: 1.2 });
      if (sp) { this.o.push(...stand(car(r.pick(CAR_COLORS)), sp.x, rm.y, sp.z, r.next() < 0.5 ? 0 : 2, 'detail')); rm.things.push('car'); }
    }
    for (let i = r.int(1, 3); i-- > 0;) {
      const s = r.range(0.55, 0.8), bx = rm.any(r, s + 0.1, s + 0.1, { h: s }, r.next() < 0.7);
      if (bx) this.add(rm, bx, [B(0, 0, 0.05, s, s, s, I.card, { breakable: true }), ...(r.next() < 0.5 ? [B(0.04, s, 0.1, s * 0.7, s * 0.6, s * 0.7, shade(I.card, -0.12), { breakable: true })] : [])], i ? 1 : 0);
    }
    if (!band && r.next() < 0.5) {
      const mw = rm.any(r, 0.6, 0.9, { h: 0.5 }, true);
      if (mw) this.add(rm, mw, [B(0, 0.08, 0.1, 0.52, 0.3, 0.7, r.pick([C.red, C.lime, C.tangerine]), RND), B(0, 0.3, 0, 0.5, 0.7, 0.05, I.steel, G)], 1);
    }
  }

  /** The cats live here; the people are staff. */
  cats(): void {
    const r = this.r;
    for (const rm of this.rooms) {
      if (rm.kind === 'garage') continue;
      for (const [key, y, z] of [['sofa', 0.44, 0.4], ['bed', 0.57, 1.2], ['run', 0.93, 0.2], ['chair', 0.44, 0.4]] as const) {
        const sp = rm.memo[key];
        if (sp && r.next() < 0.8) this.add(rm, sp, cat(r.pick(CATS)).map((b) => { b.x += r.range(-0.3, 0.3); b.y += y; b.z += z; return b; }));
      }
      const fl = rm.any(r, 0.5, 0.3, { h: 0.1, walk: false });
      if (fl) this.add(rm, fl, cat(r.pick(CATS)));
      if (rm.kind === 'living') {
        const post = rm.any(r, 0.5, 0.5, { h: 1.1 }, true);
        if (post) this.add(rm, post, [B(0, 0, 0.03, 0.46, 0.06, 0.46, I.card), B(0, 0.06, 0.19, 0.14, 0.9, 0.14, I.cork, POLE), B(0, 0.96, 0.06, 0.4, 0.06, 0.4, I.card, G), ...cat(r.pick(CATS)).map((b) => { b.y += 1.02; b.z += 0.15; return b; })]);
        rm.things.push('cats');
      }
      if (rm.kind === 'kitchen') { const bowl = rm.any(r, 0.5, 0.3, { h: 0.1, walk: false }); if (bowl) this.add(rm, bowl, [B(-0.12, 0, 0.06, 0.2, 0.07, 0.2, C.red, POLE), B(0.12, 0, 0.06, 0.2, 0.07, 0.2, C.blue, POLE)]); }
    }
  }
}

// --- A whole home -----------------------------------------------------------------

/**
 * A suburban home around the origin with everything known about it: front door facing +z, the street's sidewalk at
 * z = SETBACK, the lot `lot` wide and `depth` deep from the sidewalk; `rear` adds the back fence. `force` asks for a plan.
 * It takes exactly one number from `r`, so what a home turns out to be never reshuffles the rest of the town.
 */
export function buildHome(r: Rng, lot: number, depth: number, rear: boolean, force?: HomePlan): HomeInfo {
  const q = new Rng(Math.floor(r.next() * 0x100000000));
  const garage = lot >= 17 && q.next() < 0.8, side = q.next() < 0.5 ? -1 : 1, roll = q.next();
  let W = clamp(Math.min(11.5, lot - 4 - (garage ? GW : 0)) - q.range(0, 0.6), 7, 11.5);
  let plan: HomePlan = force ?? (W < 8.4 ? (roll < 0.6 ? 'twoStorey' : 'cottage') : W < 9.8 ? (roll < 0.45 ? 'bungalow' : roll < 0.85 ? 'twoStorey' : 'cottage') : roll < 0.27 ? 'bungalow' : roll < 0.55 ? 'classic' : roll < 0.8 ? 'ell' : roll < 0.95 ? 'twoStorey' : 'cottage');
  if (W < 9.8 && (plan === 'classic' || plan === 'ell')) plan = 'bungalow';
  if (W < 8.4 && plan === 'bungalow') plan = 'twoStorey';
  if (plan === 'cottage') W = Math.min(W, q.range(7.4, 8.2)); else if (plan === 'twoStorey') W = Math.min(W, 9.4); else if (plan === 'bungalow') W = Math.min(W, 10.6);
  const two = plan === 'twoStorey', D = plan === 'cottage' ? q.range(7.4, 7.8) : 8.8;
  const wallColor = q.pick(HOME_WALLS), roofColor = q.pick(HOME_ROOFS), doorColor = q.pick(DOORS);
  const b = new Builder(q, two, wallColor, q.pick(PAINTS), q.pick(WOODS), q.pick(FLOORS)), o = b.o;
  // Drawn with the garage on the +x side; a home whose garage is on the other side is mirrored at the end.
  const xa = -(W + (garage ? GW : 0)) / 2, xb = xa + W, zb = -D / 2, zf = D / 2, top = F + (two ? 5.7 : 2.9), cxm = (xa + xb) / 2;
  const gf = zf - GBACK, gb = gf - GD, gx = xb + GW / 2;
  let dx = 0, bx = 0, link: number | null = null, wing = 0, leaf: [number, number, boolean] = [0, 0, false];
  /** The way from the front door to the back stays clear of furniture. */
  const spine = (rm: Room, x: number): void => { rm.keep.push({ x0: x - 0.75, x1: x + 0.75, z0: rm.az0, z1: rm.az1 }); };

  if (plan === 'bungalow') {
    // Bedrooms and bath in a strip down one side, one big room down the other: sofa at the front, kitchen at the back.
    const xs = xa + clamp(W * 0.37, 3.4, 3.9), z1 = zf - 3.4, z2 = z1 - 2.1, zm = zf - 5.2;
    const liv = b.room('living', xs, xb, zm, zf), kit = b.room('kitchen', xs, xb, zb, zm);
    const bd = b.room('bedroom', xa, xs, z1, zf), bath = b.room('bathroom', xa, xs, z2, z1), kid = b.room('kids', xa, xs, zb, z2);
    dx = bx = xs + 0.85; leaf = [xs + 0.13, zf - 0.75, false];
    b.open(liv, BACK); b.door(liv, FRONT, dx); b.door(kit, BACK, bx);
    b.door(bd, RIGHT, z1 + 1.2); b.door(bath, RIGHT, z1 - 0.85); b.door(kid, RIGHT, (zb + z2) / 2);
    spine(liv, dx); spine(kit, dx);
    if (garage && q.next() < 0.6) link = zm - 1;
  } else if (plan === 'classic') {
    // A hallway from the front door to the back door, rooms off it left and right.
    const h0 = xa + clamp((W - 1.9) * 0.56, 4.3, 5.4), h1 = h0 + 1.9, zm = zb + 3.7, zk = zf - 3.5, zt = zk - 2.1;
    const hall = b.room('hall', h0, h1, zb, zf), liv = b.room('living', xa, h0, zm, zf), kit = b.room('kitchen', h1, xb, zk, zf);
    const bd = b.room('bedroom', xa, h0, zb, zm), bath = b.room('bathroom', h1, xb, zt, zk), kid = b.room('kids', h1, xb, zb, zt);
    dx = bx = (h0 + h1) / 2; leaf = [h0 + 0.13, zf - 0.75, false];
    b.door(hall, FRONT, dx); b.door(hall, BACK, bx);
    b.door(liv, RIGHT, zf - 2.7, 1.9); b.door(kit, LEFT, zf - 2.1); b.door(bath, LEFT, (zt + zk) / 2); b.door(bd, RIGHT, zb + 1.7); b.door(kid, LEFT, zb + 1.5);
  } else if (plan === 'ell') {
    // A front wing with the living room in it; the door sits in the crook, bedrooms along the back.
    const xs = xa + clamp(W * 0.42, 4.6, 5), zm = zb + 3.6, zt = zm + 2.5;
    wing = xs;
    const kit = b.room('kitchen', xs, xb, zm, zf), liv = b.room('living', xa, xs, zt, zf + WING), hall = b.room('hall', xs, xs + 1.7, zb, zm);
    const bd = b.room('bedroom', xa, xs, zb, zm), bath = b.room('bathroom', xa, xs, zm, zt), kid = b.room('kids', xs + 1.7, xb, zb, zm);
    dx = bx = xs + 0.85; leaf = [xs + 0.13, zf + 0.78, true];
    b.door(kit, FRONT, dx); b.door(hall, FRONT, bx); b.door(hall, BACK, bx);
    b.door(liv, RIGHT, (zt + zf) / 2, 2); b.door(bath, RIGHT, zm + 1.25); b.door(bd, RIGHT, zb + 2.6); b.door(kid, LEFT, zb + 2.6);
    spine(kit, dx);
    if (garage && q.next() < 0.6) link = 1.2;
  } else if (two) {
    // Downstairs a living room, a stair hall and a kitchen across the back; upstairs two bedrooms and a bath off the landing.
    const xs = xb - 3, zk = zb + 3.2, zs = zf - 2, sx0 = xb - 1.3, sx1 = xb - 0.1, y1 = F + 3, zm = zb + 4.3;
    const hall = b.room('hall', xs, xb, zk, zf), liv = b.room('living', xa, xs, zk, zf), kit = b.room('kitchen', xa, xb, zb, zk);
    dx = bx = xs + 0.85; leaf = [xs + 0.13, zf - 0.75, false];
    b.door(hall, FRONT, dx); b.door(hall, BACK, dx); b.door(kit, BACK, bx); b.door(liv, RIGHT, zf - 2.4, 1.8);
    if (W - 3.2 > 4.6) b.door(liv, BACK, xa + 1.4, 1.6);
    spine(kit, dx);
    const bd = b.room('bedroom', xa, xs, zm, zf, 1), kid = b.room('kids', xa, xs, zb, zm, 1), bath = b.room('bathroom', xs, xb, zs, zf, 1), land = b.room('landing', xs, xb, zb, zs, 1);
    b.door(bd, RIGHT, zm + 0.95); b.door(kid, RIGHT, zb + 1.8); b.door(bath, BACK, xs + 0.85, DOOR, HEAD, 0.9);
    // The stair: seven treads up the outside wall, boxed in above the second, a rail along the well upstairs. The well is as long as
    // the stair: a body is lifted onto a tread as soon as it touches it, so anything lower overhead would catch its head.
    for (let i = 1; i <= 7; i++) o.push(P((sx0 + sx1) / 2, F, zs - (i - 0.5) * 0.5, sx1 - sx0, i * 0.375, 0.5, i % 2 ? b.wood : shade(b.wood, 0.1), { inside: true }));
    o.push(P(sx0 - 0.05, F, zs - 2.25, 0.1, 2.8, 2.5, b.paint, { inside: true }), P(sx0 - 0.06, y1, zs - 1.75, 0.08, 0.95, 3.5, b.wood, { inside: true }));
    hall.occupy({ x0: sx0 - 0.1, x1: sx1, z0: zs - 3.5, z1: zs }, 3);
    hall.keep.push({ x0: sx0 - 0.1, x1: sx1, z0: zs, z1: zs + 1.2 });
    hall.terms.push([[sx0 + 0.3, zs + 0.6]]);
    land.occupy({ x0: sx0 - 0.1, x1: sx1, z0: zs - 3.5, z1: zs }, 3);
    land.keep.push({ x0: sx0 - 0.1, x1: sx1, z0: zs - 4.8, z1: zs - 3.5 });
    land.terms.push([[sx0 + 0.3, zs - 4.1]]);
    // The upper floor, with the stairwell left out.
    const fl = { inside: true } as const;
    o.push(P((xa + sx0 - 0.1) / 2, y1 - 0.2, 0, sx0 - 0.1 - xa, 0.2, D, C.trim, fl), P((sx0 - 0.1 + xb) / 2, y1 - 0.2, (zb + zs - 3.5) / 2, xb - sx0 + 0.1, 0.2, zs - 3.5 - zb, C.trim, fl), P((sx0 - 0.1 + xb) / 2, y1 - 0.2, (zs + zf) / 2, xb - sx0 + 0.1, 0.2, zf - zs, C.trim, fl));
  } else {
    // The cottage: one room to live in, a bedroom and a bath off it.
    const xs = xa + 3.1, zt = zb + 2.6, zm = zb + 3.5;
    const liv = b.room('living', xs, xb, zm, zf), kit = b.room('kitchen', xs, xb, zb, zm), bd = b.room('bedroom', xa, xs, zt, zf), bath = b.room('bathroom', xa, xs, zb, zt);
    dx = bx = xs + 0.85; leaf = [xs + 0.13, zf - 0.75, false];
    b.open(liv, BACK); b.door(liv, FRONT, dx); b.door(kit, BACK, bx); b.door(bd, RIGHT, zm + 1.05); b.door(bath, RIGHT, zb + 1.35);
    spine(liv, dx); spine(kit, dx);
  }
  let gar: Room | null = null;
  if (garage) {
    gar = b.room('garage', xb, xb + GW, gb, gf);
    b.door(gar, FRONT, gx, 4.4, HEAD, 0.5);
    if (link !== null) b.door(gar, LEFT, link);
  }
  const quirks = ['cats', 'tub', 'plot', 'pizza', 'jungle', ...(garage ? ['band'] : []), ...(b.rooms.some((k) => k.kind === 'kids') ? ['fish'] : []), 'gnomes'];
  const quirk = b.quirk = q.next() < 0.5 ? q.pick(quirks) : '';
  b.raise();
  for (const rm of b.rooms) b.furnish(rm);
  if (quirk === 'cats') b.cats();

  // --- Slab, ceiling and roof -------------------------------------------------------
  const style = wing ? 0 : q.int(0, 1), steep = plan === 'cottage' ? 1.3 : 1, rh = (style ? W * 0.27 : D * 0.31) * steep, ry = top + 0.2;
  o.push(P(cxm, 0, 0, W + 0.3, F, D + 0.3, C.concrete), P(cxm, top, 0, W + 0.5, 0.2, D + 0.5, C.trim));
  o.push(...gable(cxm, ry, 0, W + (style ? 1.4 : 0.8), rh, D + (style ? 0.8 : 1.4), style ? 'z' : 'x', roofColor, wallColor));
  if (wing) {
    const wx = (xa + wing) / 2, ww = wing - xa;
    o.push(P(wx, 0, zf + WING / 2 + 0.1, ww + 0.3, F, WING + 0.1, C.concrete), P(wx, top, zf + WING / 2 + 0.15, ww + 0.5, 0.2, WING + 0.2, C.trim), ...gable(wx, ry, zf, ww + 0.8, (ww + 0.8) * 0.33, 6.2, 'z', roofColor, wallColor));
  }
  const liv = b.rooms.find((k) => k.kind === 'living')!, fire = liv.memo.fire;
  if (fire) o.push(P(xa - 0.35, 0, fire.z, 0.5, ry + rh + 0.5, 1.1, wallColor === C.wallBrick ? C.stone : C.wallBrick), P(xa - 0.35, ry + rh + 0.5, fire.z, 0.66, 0.12, 1.3, C.stone, G));
  else if (q.next() < 0.7) o.push(P(xa + 1.3, ry, -D / 5, 0.9, rh + 0.6, 0.9, wallColor === C.wallBrick ? C.stone : C.wallBrick), P(xa + 1.3, ry + rh + 0.6, -D / 5, 1.06, 0.12, 1.06, C.stone, G));
  if (gar) {
    const gz = (gb + gf) / 2;
    o.push(P(gx, 0, gz, GW + 0.2, 0.1, GD + 0.2, C.concrete), P(gx + 0.1, 2.9, gz, GW + 0.2, 0.15, GD + 0.4, C.trim));
    o.push(...gable(gx + 0.25, 3.05, gz, GW + 0.3, 1.5, GD + 0.7, 'z', roofColor, wallColor));
    b.more.push([1, [P(gx, 2.5, gf - 1.7, 4.3, 0.06, 3.2, C.trim, { ghost: true, detail: true })]], [2, [P(gx, 2.56, gf + 0.14, 0.5, 0.16, 0.14, C.lamp, { shape: 'round', ghost: true, glow: true, detail: true })]]);
  }

  // --- Porch, the front door standing open, the back step ------------------------------
  const big = wing > 0 || q.next() < 0.6, pw = wing ? 3.3 : big ? 3.6 : 2, px = wing ? wing + 0.1 + pw / 2 : clamp(dx, xa + pw / 2, xb - pw / 2), pd = big ? 2 : 1.2, pz = zf + 0.1 + pd / 2, D8 = { detail: true } as const;
  o.push(P(px, 0, pz, pw, F, pd, big ? shade(b.floorWood, -0.15) : C.concrete));
  if (big) {
    o.push(P(px, 2.62, pz + 0.05, pw + 0.4, 0.26, pd + 0.4, roofColor, SOFT));
    for (const k of wing ? [1] : [-1, 1]) o.push(P(px + k * (pw / 2 - 0.14), F, zf + pd - 0.05, 0.18, 2.42, 0.18, C.trim, CYL));
    if (dx + 1.75 <= px + pw / 2 + 0.01) b.more.push([1, [P(dx + 1.3, F, zf + 0.42, 0.8, 0.44, 0.5, b.wood, { shape: 'round', detail: true }), P(dx + 1.3, F + 0.44, zf + 0.2, 0.8, 0.42, 0.07, b.wood, { shape: 'round', ghost: true, detail: true })]]);
  } else o.push(P(px, 2.5, zf + 0.5, pw + 0.2, 0.14, 0.9, roofColor, SOFT));
  o.push(leaf[2] ? P(leaf[0], F, leaf[1], 0.06, 2.3, 1.3, doorColor, { ghost: true }) : P(leaf[0], F, leaf[1], 0.06, 2.3, 1.3, doorColor, { ghost: true, inside: true }));
  b.more.push([1, [P(dx - 0.95, 2, zf + 0.15, 0.18, 0.26, 0.12, C.lamp, { shape: 'round', ghost: true, glow: true, detail: true })]], [2, [P(dx, F, zf + 0.6, 1.1, 0.02, 0.6, doorColor, { ghost: true, detail: true })]]);
  b.more.push([2, stand(plant(false), dx - 1.25, F, zf + 0.12, 0, 'detail')]);
  o.push(P(bx, 0, zb - 0.6, 1.8, F - 0.06, 1, C.concrete, D8));

  // --- Whatever the budget still allows, then mirror ------------------------------------
  const lotBlocks: Block[] = [];
  const hull = { x0: xa - 0.1, x1: (gar ? xb + GW : xb) + 0.1, z0: Math.min(zb, gar ? gb : zb) - 0.1, z1: zf + (wing ? WING : 0) + 0.1 };
  const mxs = (x: number): number => side * x;
  const plot: Lot = { lot, depth, rear, side, garage, quirk, wallColor, roofColor, doorColor, dx: mxs(dx), bx: mxs(bx), gx: mxs(gx), gf, zf, zb: hull.z0, porch: zf + 0.1 + pd, x0: Math.min(mxs(hull.x0), mxs(hull.x1)), x1: Math.max(mxs(hull.x0), mxs(hull.x1)), carIn: !!gar && gar.things.includes('car'), band: quirk === 'band', lean: false };
  const lotExtras: Block[] = [];
  yard(q, lotBlocks, plot, lotExtras);
  if (o.length + lotBlocks.length > CAP - 6) { lotBlocks.length = 0; lotExtras.length = 0; yard(q, lotBlocks, { ...plot, lean: true }, lotExtras); }
  let spare = two ? EXTRAS / 2 : EXTRAS;
  for (const [, blocks] of b.more.sort((p, k) => p[0] - k[0])) if (blocks.length <= spare && o.length + lotBlocks.length + blocks.length <= CAP) { o.push(...blocks); spare -= blocks.length; }
  // --- The finish (not in the budget: see HomeInfo.extras), on dice of its own ----------------
  const fin = new Rng(Math.floor(q.next() * 0x100000000)), ex: Block[] = [];
  facade(b, ex, wallColor, doorColor, roofColor, fin);
  roofTrim(ex, { cxm, xa, xb, zb, zf, W, D, top, ry, rh, style, wing: wing > 0, roofColor, gar: gar ? { gx, gz: (gb + gf) / 2 } : null }, fin);
  porchTrim(ex, { px, pw, pd, zf, dx, big, wing: wing > 0, wood: b.wood });
  backTrim(ex, { bx, zb, xa, xb }, fin);
  interior(b, ex, o, new Rng(7717 + o.length * 131 + Math.round((xa + zf) * 1000)));
  if (side < 0) for (const k of [...o, ...ex]) k.x = -k.x;
  garden(fin, lotExtras, { ...plot, px: mxs(px), pw, wing0: wing ? Math.min(mxs(xa), mxs(wing)) - 0.2 : 0, wing1: wing ? Math.max(mxs(xa), mxs(wing)) + 0.2 : 0, front: hull.z1 });
  ex.push(...lotExtras);
  const rooms: HomeRoom[] = b.rooms.map((rm) => {
    const [x, z] = rm.spot();
    return { kind: rm.kind, x: side * x, y: rm.y, z, x0: Math.min(side * rm.x0, side * rm.x1), x1: Math.max(side * rm.x0, side * rm.x1), z0: rm.z0, z1: rm.z1, things: rm.things };
  });
  const back = { x: side * bx, z: zb - 1.7 }, zl = SETBACK - depth;
  rooms.push({ kind: 'yard', x: back.x, y: 0, z: back.z, x0: -lot / 2, x1: lot / 2, z0: zl, z1: hull.z0, things: [] });
  o.push(...lotBlocks);
  return { blocks: o, extras: ex, rooms, plan, quirk, garage, hull: { ...hull, x0: Math.min(mxs(hull.x0), mxs(hull.x1)), x1: Math.max(mxs(hull.x0), mxs(hull.x1)) }, front: { x: side * dx, z: zf + 0.1 + pd + 0.8 }, back };
}

interface Lot { lot: number; depth: number; rear: boolean; side: number; garage: boolean; quirk: string; wallColor: number; roofColor: number; doorColor: number; dx: number; bx: number; gx: number; gf: number; zf: number; zb: number; porch: number; x0: number; x1: number; carIn: boolean; band: boolean; /** Already a lot of home: leave the big lawn and yard pieces out. */ lean: boolean }

/** The lot around the house, in the home's real (unmirrored) frame: paths, drive, fences, the lawn's one statement, the back yard. */
function yard(r: Rng, o: Block[], k: Lot, ex: Block[] = []): void {
  const { lot, side, dx, gx, gf, zf } = k, L = lot / 2 - 0.3, zl = SETBACK - k.depth, D8 = { detail: true } as const, GD8 = { ghost: true, detail: true } as const;
  o.push(P(dx, 0.01, (k.porch + SETBACK) / 2, 1.3, 0.05, SETBACK - k.porch, C.sidewalk, { ghost: true, tag: 'drive' }));
  const mx = dx + (dx > 0 ? -1.3 : 1.3);
  o.push(P(mx, 0, SETBACK - 0.5, 0.14, 1, 0.14, C.woodDark, { breakable: true, detail: true }), P(mx, 1, SETBACK - 0.5, 0.32, 0.3, 0.6, k.doorColor, { shape: 'round', ghost: true, detail: true })); // mailbox
  if (k.garage) {
    o.push(P(gx, 0.01, (gf + SETBACK) / 2, 4.6, 0.05, SETBACK - gf, C.concrete, { ghost: true, tag: 'drive' }));
    const parked = r.next();
    if (!k.carIn && !k.lean && parked < 0.36) o.push(...at(car(r.pick(CAR_COLORS)), gx + (k.band ? 0 : r.range(-0.9, 0.9)), gf + 3.4, r.next() < 0.5 ? 0 : 2));
    else if (!k.carIn && !k.lean && parked < 0.42) o.push(...at(car(C.rust), gx, gf + 3.4, 0)); // the project car: rust all over, off its blocks at last, and it runs
    else if (parked > 0.8) o.push(P(gx + 1.2, 0.011, gf + 2.6, 1, 0.05, 0.8, C.asphalt, { shape: 'cyl', ghost: true, detail: true })); // oil
    for (let i = 0; i < 2; i++) if (r.next() < 0.6) o.push(P(gx + side * (GW / 2 + 0.45), 0, gf - 1 - i * 0.8, 0.6, 1, 0.6, i ? C.metalDark : C.roofTeal, { shape: 'round', breakable: true, detail: true })); // bins
  } else {
    const sx = side * (lot / 2 - 2);
    o.push(P(sx, 0.01, SETBACK / 2, 2.8, 0.05, SETBACK, C.sand, { ghost: true, tag: 'drive' })); // a gravel strip instead
    if (r.next() < 0.3 && !k.lean && Math.abs(sx) - 1.1 > Math.max(Math.abs(k.x0), Math.abs(k.x1)) + 0.6) o.push(...at(car(r.pick(CAR_COLORS)), sx, 4.5 + r.range(0, 1.5), 0));
  }
  // Fences on the back line and one side; the neighbour's side fence closes the other.
  if (k.rear) for (const s of [-1, 1]) o.push(P((s * lot) / 4, 0, zl + 0.1, lot / 2 - 0.06, 1.7, 0.12, C.wood, { breakable: true }));
  if (k.zb - zl > 0.6) o.push(P(-lot / 2 + 0.06, 0, (zl + k.zb) / 2, 0.12, 1.7, k.zb - zl - 0.3, C.wood, { breakable: true }));
  const tx = -side * (lot / 2 - 2.6), tz = Math.min(SETBACK - 1.3, zf + 4 + r.range(0, 1.5));
  if (r.next() < 0.65 && Math.abs(tx - dx) > 1.6) { const t = tree(tx, tz, r.range(0.75, 1.05), r.pick([C.leaf, C.leaf, C.leafAlt, C.autumn])); o.push(...t.slice(0, 3)); ex.push(...t.slice(3)); }
  // The front lawn's one statement, on the side of the path away from the drive.
  const lawn = r.int(0, 9), away = dx - side * r.range(1.8, 3.2), lz = zf + r.range(3.2, 4.2);
  if (lawn < 2) o.push(P(-side * L, 0, 3.5, 0.9, 1.1, 11, C.hedge, { shape: 'round' }));
  else if (lawn === 2) o.push(...wall('x', SETBACK - 0.3, -L, L, 0, 0.9, 0.1, C.trim, [{ from: dx - 1, to: dx + 1, top: 0.9 }, ...(k.garage ? [{ from: gx - 2.5, to: gx + 2.5, top: 0.9 }] : [{ from: Math.min(side * (lot / 2 - 3.6), side * L), to: Math.max(side * (lot / 2 - 3.6), side * L), top: 0.9 }])], { breakable: true }));
  else if (lawn === 3) for (const j of [0, 0.9]) o.push(P(away + j, 0, lz, 0.05, 0.6, 0.05, C.pink, GD8), P(away + j, 0.55, lz + 0.1, 0.22, 0.3, 0.45, C.pink, { shape: 'sphere', ...GD8 })); // plastic wading birds
  else if (lawn === 4) for (let i = 0; i < 4; i++) o.push(P(dx - side * (1.3 + i * 0.7), 0, k.porch + 0.4, 0.6, 0.5, 0.6, [C.pink, C.yellow, C.violet, C.tangerine][i], { shape: 'sphere', ...GD8 })); // flower bed
  else if (lawn === 5) o.push(P(away, 0, lz, 2.2, 0.5, 0.9, C.wallViolet, { shape: 'round' }), P(away, 0.3, lz - 0.4, 2.2, 0.8, 0.3, C.wallViolet, { shape: 'round' })); // the lawn sofa. It has always been there.
  else if (lawn === 6) o.push(P(away, 0, lz, 0.1, 1.2, 0.1, C.trim, D8), P(away, 0.75, lz, 0.9, 0.6, 0.06, C.red, D8), P(away, 0.95, lz + 0.04, 0.6, 0.12, 0.02, C.trim, GD8)); // for sale. It has been for sale for a while.
  else if (lawn === 7) o.push(P(away, 0, lz, 0.5, 0.05, 0.5, C.metalDark, { shape: 'cyl', ...GD8 }), P(away, 0.05, lz, 0.08, 0.3, 0.08, C.metal, { shape: 'cyl', ...GD8 }), P(away, 0.01, lz, 3, 0.03, 3, C.grassDark, { shape: 'cyl', ...GD8 })); // the sprinkler and its dark ring
  if (k.quirk === 'gnomes') for (let i = 0; i < (k.lean ? 3 : 6); i++) {
    const x = dx - side * (1.4 + i * 0.75 + r.range(0, 0.3)), z = k.porch + 0.5 + ((i * 5) % 3) * 1.1;
    o.push(P(x, 0, z, 0.3, 0.42, 0.3, [C.blue, C.wallSage, C.yellow][i % 3], { shape: 'round', ...GD8 }), P(x, 0.4, z, 0.3, 0.42, 0.3, C.red, { shape: 'cone', ...GD8 }));
  }
  // The back yard: one thing, sized to the room there is, kept clear of the back door.
  const yd = k.zb - zl - (k.rear ? 0.2 : 0), bz = k.zb - yd / 2, room = (w: number): number => (k.bx > 0 ? Math.max(k.x0 + w / 2, k.bx - 2 - w / 2 - r.range(0, 2)) : Math.min(k.x1 - w / 2, k.bx + 2 + w / 2 + r.range(0, 2)));
  const pick = k.lean ? 7 : r.int(0, 7);
  if (yd > 5.4 && pick === 0) { const x = room(2.8); o.push(P(x, 0, bz, 2.8, 0.45, 2.8, C.blue, CYL), P(x, 0.42, bz, 2.5, 0.05, 2.5, C.water, POLE)); }
  else if (yd > 5.2 && pick === 1) o.push(...shed(room(2.6), bz - 0.3, k.roofColor)); // the shed, door open, mower inside
  else if (yd > 5.4 && pick === 2) { const x = room(2.8); o.push(P(x, 0.55, bz, 2.8, 0.12, 2.8, C.black, CYL), P(x, 0, bz, 2.2, 0.55, 2.2, C.metalDark, POLE)); } // trampoline
  else if (yd > 3.6 && pick === 3) { const x = room(1); o.push(P(x, 0, bz, 0.12, 0.8, 0.12, C.metalDark, GD8), P(x, 0.7, bz, 0.8, 0.6, 0.8, C.black, { shape: 'sphere', detail: true })); } // barbecue
  else if (yd > 3.8 && pick === 4) { const x = room(1.2); o.push(P(x, 0, bz, 1, 0.8, 1.2, C.roofRed), P(x, 0.8, bz, 1.2, 0.5, 1.4, C.roofSlate, { shape: 'prismZ', ghost: true })); } // kennel
  else if (yd > 4.4 && pick === 5) { // washing line
    const x = room(3.4);
    for (const s of [-1.6, 1.6]) o.push(P(x + s, 0, bz, 0.12, 2, 0.12, C.metal, { shape: 'cyl', breakable: true }));
    o.push(P(x, 1.95, bz, 3.3, 0.03, 0.03, C.black, GD8), P(x - 0.7, 1.15, bz, 0.9, 0.8, 0.04, C.trim, GD8), P(x + 0.5, 1.3, bz, 0.6, 0.65, 0.04, r.pick(FABRICS), GD8));
  } else if (yd > 4.4 && pick === 6) { // vegetable patch
    const x = room(3);
    o.push(P(x, 0, bz, 3, 0.12, 2, C.woodDark, D8));
    for (let i = 0; i < 4; i++) o.push(P(x - 1.05 + i * 0.7, 0.1, bz, 0.4, 0.4, 1.5, i % 2 ? C.leaf : C.leafAlt, { shape: 'round', ...GD8 }));
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The finish. Everything below is drawn close up only (detail) and, unless it says otherwise, is paint: never collided with.
// ---------------------------------------------------------------------------------------------------------------

/** FINE is the finish too small to see from across the street: see NEAR in kit.ts. */
const FINE = NEAR, FIN = { ghost: true, detail: true } as const, FINL = { ghost: true, detail: true, glow: true } as const;

/**
 * Dresses every outside wall: lap siding (courses of mortar on brick) broken at the openings, a casing round every window and
 * door, shutters and window boxes on the homes that go in for them.
 */
function facade(b: Builder, ex: Block[], wallColor: number, doorColor: number, roofColor: number, r: Rng): void {
  const brick = wallColor === C.wallBrick, line = shade(wallColor, brick ? 0.2 : -0.1), gap = brick ? 0.6 : 0.78;
  const shutters = r.next() < 0.6, boxes = r.next() < 0.45, accent = r.next() < 0.5 ? shade(doorColor, -0.18) : shade(roofColor, -0.05);
  const FLOWER = [C.pink, C.yellow, C.violet, C.tangerine, C.red, C.trim], done = new Set<Cut>();
  for (const rm of b.rooms) for (const s of SIDES) {
    const [axis, at] = rm.line(s), nx = -INX[s], nz = -INZ[s], alongX = axis === 'x', face = at + (alongX ? nz : nx) * (T / 2);
    /** A flat piece on this wall: centred t along it, y0 its underside, `proud` how far its outer face stands off the wall. */
    const on = (t: number, y0: number, len: number, h: number, proud: number, color: number, extra: Partial<Block> = FIN, thick = proud): Block =>
      alongX ? P(t, y0, face + nz * (proud - thick / 2), len, h, thick, color, extra) : P(face + nx * (proud - thick / 2), y0, t, thick, h, len, color, extra);
    const cuts = b.cuts.filter((c) => c.axis === axis && c.lvl === rm.lvl && mm(c.at) === mm(at) && !c.open).sort((p, q) => p.a - q.a);
    for (const [p, q] of join(rm.ext[s])) {
      const mine = cuts.filter((c) => c.b > p + 0.01 && c.a < q - 0.01);
      for (let y = rm.y + gap; y < rm.y + rm.high - 0.12; y += gap) {
        let from = p - T / 2;
        for (const c of mine) {
          if (y < c.floor + c.bottom - 0.14 || y > c.floor + c.top + 0.16) continue;
          if (c.a - 0.2 - from > 0.12) ex.push(on((from + c.a - 0.2) / 2, y, c.a - 0.2 - from, 0.04, 0.002, line, FINE, 0.06));
          from = c.b + 0.2;
        }
        if (q + T / 2 - from > 0.12) ex.push(on((from + q + T / 2) / 2, y, q + T / 2 - from, 0.04, 0.002, line, FINE, 0.06));
      }
      for (const c of mine) {
        if (done.has(c)) continue;
        done.add(c);
        const mid = (c.a + c.b) / 2, len = c.b - c.a, y0 = c.floor + c.bottom, hh = c.top - c.bottom;
        // Casing: head with a little cap, two jambs; a sill for a window, a threshold for a door.
        ex.push(on(mid, y0 + hh, len + 0.34, 0.14, 0.05, C.trim), on(mid, y0 + hh + 0.14, len + 0.44, 0.04, 0.08, C.trim), on(c.a - 0.07, y0, 0.14, hh, 0.05, C.trim), on(c.b + 0.07, y0, 0.14, hh, 0.05, C.trim));
        if (!c.bottom) { if (len < 2.5) ex.push(on(mid, c.floor - 0.02, len + 0.1, 0.05, 0.12, shade(C.concrete, -0.2))); continue; }
        ex.push(on(mid, y0 - 0.09, len + 0.34, 0.09, 0.14, C.trim), on(mid, y0 + hh * 0.56, len, 0.05, 0.045, C.trim, FIN, 0.09));
        const roomL = !mine.some((o) => o !== c && o.b > c.a - 0.75 && o.b <= c.a) && c.a - 0.5 > p, roomR = !mine.some((o) => o !== c && o.a < c.b + 0.75 && o.a >= c.b) && c.b + 0.5 < q;
        if (shutters && hh < 1.7 && roomL && roomR) for (const e of [c.a - 0.31, c.b + 0.31]) ex.push(on(e, y0 - 0.02, 0.32, hh + 0.04, 0.04, accent), on(e, y0 + hh * 0.5, 0.24, 0.03, 0.05, shade(accent, -0.25), FINE));
        if (boxes && nz > 0 && y0 < 1.3 + c.floor && y0 > c.floor + 0.6) {
          ex.push(on(mid, y0 - 0.33, len - 0.1, 0.24, 0.26, shade(accent, -0.1), FIN, 0.24));
          const n = Math.max(2, Math.round(len / 0.45)), col = r.pick(FLOWER);
          for (let i = 0; i < n; i++) ex.push(on(c.a + (len * (i + 0.5)) / n, y0 - 0.14, 0.26, 0.22, 0.27, i % 2 ? C.leaf : col, FINE, 0.24));
        }
      }
    }
  }
}

interface RoofPlan { cxm: number; xa: number; xb: number; zb: number; zf: number; W: number; D: number; top: number; ry: number; rh: number; style: number; wing: boolean; roofColor: number; gar: { gx: number; gz: number } | null }

/** Ridge caps, gutters under the eaves with their downpipes, a louvred vent in the gable, and on some roofs a dish or an aerial. */
function roofTrim(ex: Block[], k: RoofPlan, r: Rng): void {
  const cap = shade(k.roofColor, -0.22), pipe = shade(C.trim, -0.1), ridge = k.ry + k.rh;
  const down = (x: number, z: number, tx: number, tz: number): void => { // a downpipe at a corner, with the swan neck back from the gutter
    ex.push(P(x, F, z, 0.1, k.top - F + 0.1, 0.1, pipe, { shape: 'cyl', ...FIN }), P((x + tx) / 2, k.top + 0.02, (z + tz) / 2, Math.abs(tx - x) + 0.1, 0.1, Math.abs(tz - z) + 0.1, pipe, FIN), P(x, F, z, 0.16, 0.14, 0.16, pipe, FIN));
  };
  if (k.style) { // ridge along z: eaves down the sides
    const half = (k.W + 1.4) / 2, len = k.D + 0.8;
    ex.push(P(k.cxm, ridge - 0.07, 0, 0.24, 0.12, len + 0.06, cap, FIN));
    for (const s of [-1, 1]) ex.push(P(k.cxm + s * (half + 0.04), k.ry - 0.04, 0, 0.14, 0.12, len, C.trim, FIN));
    down(k.xa - 0.16, k.zb - 0.17, k.cxm - half - 0.04, k.zb - 0.17);
    if (!k.gar) down(k.xb + 0.16, k.zb - 0.17, k.cxm + half + 0.04, k.zb - 0.17);
    ex.push(P(k.cxm, k.ry + k.rh * 0.28, k.zf + 0.41, 0.7, 0.5, 0.04, C.trim, FIN), P(k.cxm, k.ry + k.rh * 0.28 + 0.07, k.zf + 0.43, 0.54, 0.36, 0.02, cap, FIN));
    for (let i = 0; i < 3; i++) ex.push(P(k.cxm, k.ry + k.rh * 0.28 + 0.12 + i * 0.1, k.zf + 0.445, 0.54, 0.03, 0.02, C.trim, FINE));
  } else { // ridge along x: eaves front and back
    const half = (k.D + 1.4) / 2, len = k.W + 0.8;
    ex.push(P(k.cxm, ridge - 0.07, 0, len + 0.06, 0.12, 0.24, cap, FIN));
    for (const s of k.wing ? [-1] : [-1, 1]) ex.push(P(k.cxm, k.ry - 0.04, s * (half + 0.04), len, 0.12, 0.14, C.trim, FIN));
    down(k.xa - 0.17, k.zb - 0.16, k.xa - 0.17, -half - 0.04);
    if (!k.wing) down(k.xa - 0.17, k.zf + 0.16, k.xa - 0.17, half + 0.04);
    for (const s of k.gar ? [-1] : [-1, 1]) {
      const x = s < 0 ? k.cxm - len / 2 - 0.01 : k.cxm + len / 2 + 0.01;
      ex.push(P(x, k.ry + k.rh * 0.3, 0, 0.04, 0.5, 0.7, C.trim, FIN), P(x + s * 0.02, k.ry + k.rh * 0.3 + 0.07, 0, 0.02, 0.36, 0.54, cap, FIN));
      for (let i = 0; i < 3; i++) ex.push(P(x + s * 0.035, k.ry + k.rh * 0.3 + 0.12 + i * 0.1, 0, 0.02, 0.03, 0.54, C.trim, FINE));
    }
  }
  if (k.gar) ex.push(P(k.gar.gx + 0.25, 3.05 + 1.5 - 0.07, k.gar.gz, 0.22, 0.12, GD + 0.76, cap, FIN));
  const roll = r.next(), ax = k.xb - 1.2, az = k.zb + 1.4;
  if (roll < 0.3) ex.push(P(ax, k.top, az, 0.07, 1.5, 0.07, C.metalDark, { shape: 'cyl', ...FIN }), P(ax + 0.22, k.top + 1.25, az - 0.2, 0.7, 0.7, 0.16, C.trim, { shape: 'sphere', ...FIN }), P(ax + 0.22, k.top + 1.52, az - 0.34, 0.05, 0.05, 0.3, C.metalDark, FIN)); // a dish
  else if (roll < 0.55) { // an aerial
    ex.push(P(ax, k.top, az, 0.06, k.ry + k.rh - k.top + 1.6, 0.06, C.metalDark, { shape: 'cyl', ...FIN }));
    for (let i = 0; i < 3; i++) ex.push(P(ax, k.ry + k.rh + 0.7 + i * 0.3, az, 1.1 - i * 0.25, 0.04, 0.04, C.metalDark, FIN));
  }
}

/** Steps up to the porch and, on the big ones, a balustrade between the posts: the top rail is solid, the balusters are not. */
function porchTrim(ex: Block[], k: { px: number; pw: number; pd: number; zf: number; dx: number; big: boolean; wing: boolean; wood: number }): void {
  const z1 = k.zf + 0.1 + k.pd, D8 = { detail: true } as const, x0 = k.px - k.pw / 2, x1 = k.px + k.pw / 2;
  ex.push(P(clamp(k.dx, x0 + 0.8, x1 - 0.8), 0, z1 + 0.22, 1.5, F / 2, 0.44, C.concrete, D8)); // the step
  ex.push(P(k.px, F - 0.012, z1 - 0.06, k.pw, 0.012, 0.12, shade(k.wood, -0.3), FIN));
  for (let i = 1; i * 0.5 < k.pd; i++) ex.push(P(k.px, F + 0.001, k.zf + 0.1 + i * 0.5, k.pw - 0.04, 0.006, 0.03, shade(k.wood, -0.35), FINE)); // board joints
  if (!k.big) return;
  const rail = (xa: number, xb: number, za: number, zb: number): void => {
    const len = Math.max(xb - xa, zb - za), along = xb - xa > zb - za, mx = (xa + xb) / 2, mz = (za + zb) / 2;
    if (len < 0.55) return;
    ex.push(along ? P(mx, F + 0.82, mz, len, 0.08, 0.1, C.trim, D8) : P(mx, F + 0.82, mz, 0.1, 0.08, len, C.trim, D8), along ? P(mx, F + 0.1, mz, len, 0.06, 0.07, C.trim, FIN) : P(mx, F + 0.1, mz, 0.07, 0.06, len, C.trim, FIN));
    const n = Math.max(1, Math.round(len / 0.32));
    for (let i = 0; i < n; i++) ex.push(P(along ? xa + ((i + 0.5) * len) / n : mx, F + 0.16, along ? mz : za + ((i + 0.5) * len) / n, 0.05, 0.66, 0.05, C.trim, FINE));
  };
  const zr = z1 - 0.14, edge = 0.14;
  rail(x0 + edge, k.dx - 0.85, zr, zr); rail(k.dx + 0.85, x1 - edge, zr, zr);
  if (!k.wing && Math.abs(x0 + edge - k.dx) > 1) rail(x0 + edge, x0 + edge, k.zf + 0.15, zr - 0.05);
  if (Math.abs(x1 - edge - k.dx) > 1) rail(x1 - edge, x1 - edge, k.zf + 0.15, zr - 0.05);
}

/** Behind the back door: a paved patio with its joints, a lamp over the door, the condenser humming against the wall, a coiled hose. */
function backTrim(ex: Block[], k: { bx: number; zb: number; xa: number; xb: number }, r: Rng): void {
  const z = k.zb - 0.1, stone = r.pick([C.stone, C.sidewalk, 0xc9b79a]);
  ex.push(P(k.bx, 0.004, z - 1.55, 3.4, 0.05, 2.5, stone, FIN));
  for (const dz of [0.85, 1.7]) ex.push(P(k.bx, 0.05, z - 0.3 - dz, 3.4, 0.008, 0.035, shade(stone, -0.22), FINE));
  for (const dx of [-0.85, 0, 0.85]) ex.push(P(k.bx + dx, 0.05, z - 1.55, 0.035, 0.008, 2.5, shade(stone, -0.22), FINE));
  ex.push(P(k.bx + 0.95, 2.05, z - 0.07, 0.2, 0.26, 0.14, C.lamp, { shape: 'round', ...FINL }));
  const sgn = k.bx - k.xa > k.xb - k.bx ? -1 : 1, ax = clamp(k.bx + sgn * 2.6, k.xa + 0.7, k.xb - 0.7);
  if (Math.abs(ax - k.bx) > 1.7) {
    ex.push(P(ax, 0, z - 0.45, 1, 0.08, 0.6, C.concrete, FIN), P(ax, 0.08, z - 0.42, 0.86, 0.72, 0.46, shade(C.metal, 0.1), { detail: true }), P(ax, 0.2, z - 0.66, 0.5, 0.5, 0.02, C.metalDark, { shape: 'cyl', ...FIN }), P(ax, 0.8, z - 0.42, 0.9, 0.03, 0.5, C.metalDark, FIN));
    for (let i = 0; i < 4; i++) ex.push(P(ax + 0.36, 0.16 + i * 0.14, z - 0.655, 0.1, 0.03, 0.02, C.metalDark, FINE));
  }
  const hx = clamp(k.bx - sgn * 1.6, k.xa + 0.5, k.xb - 0.5);
  if (Math.abs(hx - k.bx) > 1.1) ex.push(P(hx, 0.5, z - 0.08, 0.44, 0.44, 0.12, C.hedge, { shape: 'cyl', ...FIN }), P(hx, 0.62, z - 0.1, 0.2, 0.2, 0.14, C.metalDark, { shape: 'cyl', ...FIN }), P(hx + 0.4, 0, z - 0.4, 0.9, 0.05, 0.05, C.hedge, FIN));
}

/** Flags of the finish indoors: drawn only from close by, never collided with. */
const INF = { ghost: true, inside: true } as const, INFL = { ghost: true, inside: true, glow: true } as const;

/**
 * The finish indoors, room by room: a skirting board along every wall, a casing and a light switch at every doorway, a door
 * folded back against the wall where there is bare wall for it, a sill board, curtains on a rod (a blind in kitchens and
 * bathrooms) at every window, pictures in the rooms the budget left bare, and a ceiling light wherever it left one out.
 * All of it lies flat on a wall or a ceiling: nothing here is collided with or stands in anybody's way.
 */
function interior(b: Builder, ex: Block[], built: Block[], r: Rng): void {
  const board = shade(b.paint, -0.2), casing = shade(b.paint, 0.35), leafColor = shade(b.wood, 0.1), doored = new Set<Cut>();
  for (const rm of b.rooms) {
    if (rm.kind === 'garage' || rm.kind === 'yard') continue;
    const cloth = shade(r.pick(FABRICS), 0.25), wet = rm.kind === 'kitchen' || rm.kind === 'bathroom';
    for (const s of SIDES) {
      const [axis, at] = rm.line(s), [lo, hi] = rm.span(s), face = rm.inFrom(s, 0), alongX = axis === 'x', ix = INX[s], iz = INZ[s];
      /** A flat piece on this wall: centred t along it, y0 above the floor, its face `proud` of the wall. */
      const on = (t: number, y0: number, len: number, h: number, proud: number, color: number, extra: Partial<Block> = INF, thick = proud): Block =>
        alongX ? P(t, rm.y + y0, face + iz * (proud - thick / 2), len, h, thick, color, extra) : P(face + ix * (proud - thick / 2), rm.y + y0, t, thick, h, len, color, extra);
      const cuts = b.cuts.filter((c) => c.axis === axis && c.lvl === rm.lvl && mm(c.at) === mm(at) && c.b > lo + 0.05 && c.a < hi - 0.05).sort((p, q) => p.a - q.a);
      // Skirting, broken at doorways and where there is no wall.
      let from = lo;
      for (const c of cuts) {
        if (c.bottom) continue;
        if (c.a - 0.1 - from > 0.25) ex.push(on((from + c.a - 0.1) / 2, 0.02, c.a - 0.1 - from, 0.11, 0.025, board));
        from = Math.max(from, c.b + 0.1);
      }
      if (hi - from > 0.25) ex.push(on((from + hi) / 2, 0.02, hi - from, 0.11, 0.025, board));
      for (const c of cuts) {
        if (c.open) continue;
        const a = Math.max(c.a, lo), e = Math.min(c.b, hi), mid = (a + e) / 2, len = e - a;
        if (len < 0.6) continue;
        if (!c.bottom) { // a doorway
          if (len > 2.6) continue;
          ex.push(on(mid, c.top, len + 0.24, 0.1, 0.03, casing));
          if (a - 0.12 > lo) ex.push(on(a - 0.06, 0, 0.12, c.top, 0.03, casing));
          if (e + 0.12 < hi) ex.push(on(e + 0.06, 0, 0.12, c.top, 0.03, casing));
          const free = (t0: number, t1: number): boolean => t0 > lo + 0.02 && t1 < hi - 0.02 && !cuts.some((k) => k !== c && t1 > k.a - 0.1 && t0 < k.b + 0.1);
          const sw = free(e + 0.22, e + 0.42) ? e + 0.32 : free(a - 0.42, a - 0.22) ? a - 0.32 : null;
          if (sw !== null) ex.push(on(sw, 1.12, 0.1, 0.14, 0.015, C.trim), on(sw, 1.17, 0.03, 0.04, 0.025, I.ink));
          if (doored.has(c) || len > 1.7 || rm.kind === 'hall' || rm.kind === 'landing') continue;
          // The door itself, folded back flat against the wall beside its doorway (only where the wall is bare that far).
          for (const dir of [1, -1]) {
            const t = dir > 0 ? e + len / 2 + 0.03 : a - len / 2 - 0.03, sp = rm.hang(s, len - 0.04, 0, t, 0);
            if (!sp) continue;
            doored.add(c);
            ex.push(on(t, 0.02, len - 0.08, c.top - 0.06, 0.05, leafColor), on(t, 0.3, len - 0.4, 0.7, 0.058, shade(leafColor, -0.12)), on(t, 1.25, len - 0.4, 0.85, 0.058, shade(leafColor, -0.12)), on(t + dir * (len / 2 - 0.16), 1, 0.07, 0.07, 0.1, 0xc9a24a, { shape: 'sphere', ...INF }));
            break;
          }
          continue;
        }
        // A window: a board for a sill, a head, and what hangs in front of it.
        const y0 = c.bottom, hh = c.top - c.bottom;
        ex.push(on(mid, y0 - 0.05, len + 0.2, 0.05, 0.11, casing), on(mid, y0 + hh, len + 0.2, 0.09, 0.03, casing));
        if (wet) ex.push(on(mid, y0 + hh - 0.34, len + 0.06, 0.4, 0.04, cloth), on(mid, y0 + hh - 0.38, len + 0.06, 0.04, 0.05, casing));
        else {
          const pw = Math.min(0.42, len * 0.24);
          ex.push(on(mid, y0 + hh + 0.14, Math.min(len + 0.5, hi - lo - 0.1), 0.04, 0.07, I.ink, INF, 0.04));
          for (const [t, k] of [[a + pw / 2 - 0.06, -1], [e - pw / 2 + 0.06, 1]] as const) ex.push(on(t, y0 - 0.22, pw, hh + 0.36, 0.06, cloth), on(t + k * pw * 0.2, y0 - 0.22, pw * 0.2, hh + 0.36, 0.068, shade(cloth, -0.1)));
        }
      }
    }
    // Pictures where the walls were left bare, most in the hall, where there is little else.
    const want = rm.kind === 'hall' || rm.kind === 'landing' ? 3 : rm.kind === 'bathroom' ? 0 : 1;
    let hungUp = 0;
    for (const s of mix(r, SIDES)) {
      if (hungUp >= want) break;
      const w = r.range(0.5, 1), h = r.range(0.45, 0.8), sp = rm.hang(s, w + 0.14, 1.2, r.range(...rm.span(s)));
      if (!sp) continue;
      ex.push(...stand(picture(w, h, 1.35, r.pick(ART), r.pick([I.walnut, I.ink, I.enamel, I.mustard])), sp.x, rm.y, sp.z, sp.q, 'inside'));
      hungUp++;
    }
    // A light on every ceiling.
    const top = rm.y + rm.high;
    if (!built.some((k) => k.glow && Math.abs(k.x - rm.cx) < 0.05 && Math.abs(k.z - rm.cz) < 0.05 && k.y > top - 0.3 && k.y < top)) {
      ex.push(P(rm.cx, top - 0.12, rm.cz, 0.5, 0.12, 0.5, I.linen, { shape: 'cyl', ...INFL }));
    }
    ex.push(P(rm.cx, top - 0.025, rm.cz, 0.72, 0.025, 0.72, casing, { shape: 'cyl', ...INF }));
  }
}

interface Plot extends Lot { px: number; pw: number; wing0: number; wing1: number; front: number }

/** The garden's finish, in the home's real frame: fence posts and rails, a planted border under the front windows, mown stripes, joints in the paths, tufts and flowers where the mower cannot reach, something growing in the back corners. */
function garden(r: Rng, ex: Block[], k: Plot): void {
  const { lot, dx } = k, zl = SETBACK - k.depth, post = shade(C.wood, -0.3), FLOWER = [C.pink, C.yellow, C.violet, C.tangerine, C.red, C.trim];
  // Fences: posts, a cap, two rails.
  if (k.rear) {
    const n = Math.max(2, Math.round(lot / 2.3));
    for (let i = 0; i <= n; i++) ex.push(P(-lot / 2 + (lot * i) / n, 0, zl + 0.1, 0.16, 1.84, 0.22, post, FIN));
    ex.push(P(0, 1.7, zl + 0.1, lot, 0.06, 0.2, post, FIN), P(0, 0.4, zl + 0.1, lot, 0.1, 0.17, shade(C.wood, -0.14), FIN), P(0, 1.25, zl + 0.1, lot, 0.1, 0.17, shade(C.wood, -0.14), FIN));
  }
  if (k.zb - zl > 0.6) {
    const z0 = zl + 0.15, z1 = k.zb - 0.15, len = z1 - z0, n = Math.max(1, Math.round(len / 2.3)), x = -lot / 2 + 0.06;
    for (let i = 0; i <= n; i++) ex.push(P(x, 0, z0 + (len * i) / n, 0.22, 1.84, 0.16, post, FIN));
    ex.push(P(x, 1.7, (z0 + z1) / 2, 0.2, 0.06, len, post, FIN), P(x, 0.4, (z0 + z1) / 2, 0.17, 0.1, len, shade(C.wood, -0.14), FIN), P(x, 1.25, (z0 + z1) / 2, 0.17, 0.1, len, shade(C.wood, -0.14), FIN));
    for (let i = 0; i < 4; i++) ex.push(...tuft(x + 0.35, z0 + r.range(0.4, Math.max(0.5, len - 0.4)), r.range(0.8, 1.3)));
  }
  // Mown stripes on the front lawn.
  const lz0 = k.front + 0.15, lz1 = SETBACK - 0.1, stripes = Math.round(lot / 2.4);
  if (lz1 - lz0 > 1.5) for (let i = 0; i < stripes; i++) ex.push(P(-lot / 2 + ((i + 0.5) * lot) / stripes - lot / stripes / 4, -0.1, (lz0 + lz1) / 2, lot / stripes / 2, 0.106, lz1 - lz0, shade(C.grass, -0.05), FIN));
  // Joints across the front path and the drive.
  const pl = SETBACK - k.porch;
  for (let i = 1; i * 1.1 < pl; i++) ex.push(P(dx, 0.056, k.porch + i * 1.1, 1.3, 0.008, 0.035, shade(C.sidewalk, -0.2), FINE));
  if (k.garage) for (let i = 1; i < 3; i++) ex.push(P(k.gx, 0.056, k.gf + ((SETBACK - k.gf) * i) / 3, 4.6, 0.008, 0.04, shade(C.concrete, -0.2), FINE));
  // The border under the front windows: soil, then shrubs and flowers by turns. It keeps off the porch, the door, the wing and the garage.
  const z = k.zf + 0.75, free = (x: number): boolean => Math.abs(x - dx) > 1.5 && Math.abs(x - k.px) > k.pw / 2 + 0.6 && (!k.garage || Math.abs(x - k.gx) > GW / 2 + 0.5) && !(x > k.wing0 - 0.5 && x < k.wing1 + 0.5);
  let run: number | null = null, i = 0;
  for (let x = k.x0 + 0.7; x <= k.x1 - 0.5 + 1e-6; x += 0.95, i++) {
    if (!free(x)) { run = null; continue; }
    ex.push(P(x, 0.002, z, 1, 0.06, 0.9, 0x7a6250, FIN));
    if (i % 2) ex.push(...flowers(x, z + 0.12, r.pick(FLOWER), 4, 0.05)); else ex.push(...bush(x, z - 0.05, r.range(0.75, 1), r.range(0.6, 0.85), r.pick([C.hedge, C.leaf, C.leafAlt]), r.next() < 0.4 ? r.pick(FLOWER) : undefined, true));
    run = x;
  }
  void run;
  // Flowers round the mailbox, tufts at the foot of the lot corners.
  const mx = dx + (dx > 0 ? -1.3 : 1.3);
  ex.push(...flowers(mx + 0.3, SETBACK - 0.75, r.pick(FLOWER)), ...flowers(mx - 0.25, SETBACK - 0.4, r.pick(FLOWER), 2));
  for (let j = 0; j < 4; j++) { const x = r.range(-lot / 2 + 0.6, lot / 2 - 0.6), tz = r.range(lz0 + 0.6, lz1 - 0.6); if (Math.abs(x - dx) > 1.2 && (!k.garage || Math.abs(x - k.gx) > 2.8) && lz1 - lz0 > 1.5) ex.push(...(j % 2 ? tuft(x, tz, r.range(0.7, 1.1)) : flowers(x, tz, r.pick([C.trim, C.yellow]), 2))); }
  // The back corners, where there is a fence to grow against.
  const yd = k.zb - zl;
  if (k.rear && yd > 4.2 && !k.lean) for (const s of [-1, 1]) {
    const x = s * (lot / 2 - 1.3), bz = zl + 1.4, roll = r.next();
    if (roll < 0.3) ex.push(...bush(x, bz, r.range(1.3, 1.8), r.range(1, 1.4), r.pick([C.hedge, C.leaf]), r.next() < 0.5 ? r.pick(FLOWER) : undefined));
    else if (roll < 0.5) ex.push(...birch(x, bz, r.range(0.8, 1)));
    else if (roll < 0.62) ex.push(...poplar(x, bz, r.range(0.75, 0.95)));
    else if (roll < 0.8) for (let j = 0; j < 3; j++) ex.push(...flowers(x - s * j * 0.5, bz - 0.6 + (j % 2) * 0.4, r.pick(FLOWER)));
    for (let j = 0; j < 3; j++) ex.push(...tuft(r.range(-lot / 2 + 0.5, lot / 2 - 0.5), zl + 0.45, r.range(0.8, 1.3)));
  }
}

/** A garden shed you can stand in: three walls, an open doorway on the +z side, a mower that has not run since last year. */
function shed(x: number, z: number, roof: number): Block[] {
  const w = 2.6, d = 2.2, h = 2.4;
  return [
    P(x, 0, z, w, 0.08, d, C.woodDark), ...wall('x', z - d / 2 + 0.05, x - w / 2, x + w / 2, 0.08, h, 0.1, C.wood), ...wall('z', x - w / 2 + 0.05, z - d / 2, z + d / 2, 0.08, h, 0.1, C.wood), ...wall('z', x + w / 2 - 0.05, z - d / 2, z + d / 2, 0.08, h, 0.1, C.wood),
    ...wall('x', z + d / 2 - 0.05, x - w / 2, x + w / 2, 0.08, h, 0.1, C.wood, [{ from: x - 0.65, to: x + 0.65, top: 2.3 }]),
    P(x, h + 0.08, z, w + 0.4, 0.8, d + 0.4, roof, { shape: 'prismX' }), P(x - 0.8, 0.08, z - 0.6, 0.5, 0.35, 0.7, C.red, { shape: 'round', detail: true }),
  ];
}

/**
 * A suburban home around the origin, front door facing +z, the street's sidewalk at z = SETBACK.
 * `lot` is the plot width and `depth` its depth from the sidewalk; `rear` adds the back fence.
 */
export function home(r: Rng, lot: number, depth: number, rear: boolean): Block[] {
  return buildHome(r, lot, depth, rear).blocks;
}

/** A home as home() builds it, with its finish (HomeInfo.extras) on: what the town stands on a lot. */
export function finishedHome(r: Rng, lot: number, depth: number, rear: boolean): Block[] {
  const h = buildHome(r, lot, depth, rear);
  return [...h.blocks, ...h.extras];
}

/** The rooms of the home that home() builds from a generator in the same state: for tests and for anyone who wants to send people indoors. */
export function homeRooms(r: Rng, lot: number, depth: number, rear: boolean): HomeRoom[] {
  return buildHome(r, lot, depth, rear).rooms;
}

/** Six homes side by side along x, centred on the origin, fronts facing +z, one of each plan and a spare: for the preview page. */
export function previewHomes(): Block[] {
  const lots: [seed: number, lot: number, depth: number, plan: HomePlan][] = [[11, 15.5, 19, 'cottage'], [23, 17.75, 22, 'twoStorey'], [37, 19.2, 19.3, 'bungalow'], [41, 22, 30, 'classic'], [59, 23, 18.5, 'ell'], [73, 20.33, 21, 'twoStorey']];
  const total = lots.reduce((n, [, lot]) => n + lot, 0), out: Block[] = [];
  let x = -total / 2;
  for (const [seed, lot, depth, plan] of lots) {
    const h = buildHome(new Rng(seed), lot, depth, true, plan);
    out.push(...at([...h.blocks, ...h.extras], x + lot / 2, 0));
    x += lot;
  }
  return out;
}

/** One home on its own, for a close look: previewHome(seed, lot, depth, plan). */
export function previewHome(seed = 1, lot = 20, depth = 22, plan?: HomePlan): Block[] {
  const h = buildHome(new Rng(seed), lot, depth, true, plan || undefined);
  return [...h.blocks, ...h.extras];
}
