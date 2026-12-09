import { Rng } from '../core/rng';
import { box, wall, type Block, type Gap, type Shape } from './blocks';
import { CASTLE, buildCastle } from './castle';
import { buildBunker, clearLiftShaft } from './bunker';
import { buildCity } from './city';
import { buildDimensions } from './dimensions';
import { SETBACK, buildHome, finishedHome as home } from './homes';
import { buildHouse } from './house';
import { BENCH_SEATS, CAR_COLORS, CAR_KINDS, G, NEAR, P, STREETS, at, bench, birch, bush, car, drum, flowers, lamp, letters, pine, poplar, road, shade, sign, slopeRoad, spot, strip, tree, tuft, type Place, type Q, type Spot } from './kit';
import { C } from './palette';
import { communityHall, downtown, motel } from './shops';
import { PICNIC_SEATS, bikeRack, bin, chalk, cone, parasol, picnicTable, planter, resetProps, roadSign, small, stool, streetLife } from './streetlife';
import { BOUNDS, HILL, LAKE, TOWN_EXTENT, groundHeight } from './terrain';

// The town used to be one file; these keep the old import paths working.
export { BOUNDS, CRAG, HILL, LAKE, TOWN_EXTENT, groundHeight } from './terrain';
export { STREETS, birch, bush, flowers, hollow, lamp, pine, poplar, road, shell, tree, tuft, type Place, type Spot, type Street } from './kit';

export interface World {
  blocks: Block[];
  ground: (x: number, z: number) => number;
  /** Half-size of the town square around the origin. The crag lies north of it: see `bounds`. */
  extent: number;
  /** The whole playable rectangle: the town and the crag. */
  bounds: typeof BOUNDS;
  places: Place[];
  /** Where townsfolk and aliens hang around. */
  hangouts: { x: number; z: number; alien: boolean }[];
  /** Places to sit down (benches, chairs, stools), facing the way a sitter looks; `y` is the top of the seat. Those with `inside` are in a building. */
  seats: Spot[];
  /** Spots where people stand and wait, queue or look at something (bus stops, carts, counters, crossings, sights), facing it. */
  stalls: Spot[];
  /** Front doors you can walk through: a spot on the pavement about 1.5 m outside each, with yaw pointing in through the door. */
  doors: Spot[];
  /** The city square's street entertainers' spots ("Entertainer: <act>"), facing the crowd: systems/acts.ts fills them. */
  acts: Spot[];
  /** Every home's front path: a spot a step or two outside its front door, with yaw pointing in through it. */
  homes: Spot[];
}

/** Flags, as in the other world files: indoor fittings (drawn close up only), small outdoor clutter, and the unsolid and glowing sorts of each. */
type X = Partial<Block>;
const IN: X = { inside: true }, IG: X = { inside: true, ghost: true }, IL: X = { inside: true, ghost: true, glow: true };
const DT: X = { detail: true }, DG: X = { detail: true, ghost: true }, DL: X = { detail: true, ghost: true, glow: true };
const GL: X = { ghost: true, glow: true };
const sh = (shape: Shape, extra: X = {}): X => ({ ...extra, shape });
/** Colours the palette has no name for. */
const K = { dirt: 0x9c8b72, gravel: 0xb7b0a2, board: 0x3f6b55, night: 0x23223a, sky: 0xbfe3f2, cork: 0xc19a6b, canvas: 0xe9e2cf, stoneFloor: 0xd9d3c4 };
const BRIGHT = [C.red, C.blue, C.yellow, C.teal, C.tangerine, C.violet, C.pink, C.lime] as const;
const BOOKS = [C.roofRed, C.roofTeal, C.woodDark, C.wallSage, C.rust, C.roofSlate, C.yellow, C.blue] as const;
const SCRAP = [C.metal, C.metalDark, C.wallBrick, C.roofTeal, C.wallYellow, C.wood, C.rust] as const;

/** What one place adds to the world: its blocks, where you can sit there and where people stand about. Built in world coordinates. */
class Part {
  readonly blocks: Block[] = [];
  readonly seats: Spot[] = [];
  readonly stalls: Spot[] = [];
  /** While set, every spot made is marked as being inside a building. */
  indoors = false;
  add(...blocks: Block[]): this { for (const b of blocks) this.blocks.push(b); return this; }
  /** Stands a prefab (built round the origin, facing +z) at (x, z), turned q and dy above the ground there. */
  put(blocks: Block[], x: number, z: number, q: Q = 0, dy = 0): this { return this.add(...at(blocks, x, z, q, dy)); }
  private mark(s: Spot): Spot { if (this.indoors) s.inside = true; return s; }
  /** A seat at a world spot; y is the top of the seat, world height. */
  seat(x: number, z: number, yaw: number, name: string, y: number): void { this.seats.push(this.mark(spot(0, 0, yaw, x, z, 0, name, y))); }
  /** A seat given in the coordinates of a prefab stood at (x, z, q), its top `up` above the ground there. */
  sit(lx: number, lz: number, yaw: number, x: number, z: number, q: Q, name: string, up: number): void { this.seats.push(this.mark(spot(lx, lz, yaw, x, z, q, name, groundHeight(x, z) + up))); }
  /** Somewhere to stand, facing yaw; y is the floor there when it is not the plain ground. */
  wait(x: number, z: number, yaw: number, name: string, y?: number): void { this.stalls.push(this.mark(spot(0, 0, yaw, x, z, 0, name, y))); }
  /** A bench with its two seats. */
  bench(x: number, z: number, q: Q, name: string, dy = 0, color?: number): void {
    this.put(this.indoors ? indoors(bench(color)) : bench(color), x, z, q, dy);
    for (const [lx, lz] of BENCH_SEATS) this.sit(lx, lz, 0, x, z, q, name, dy + 0.48);
  }
  /** A picnic table with its four seats. */
  picnic(x: number, z: number, q: Q, name: string): void {
    this.put(picnicTable(), x, z, q);
    for (const [lx, lz, yaw] of PICNIC_SEATS) this.sit(lx, lz, yaw, x, z, q, name, 0.47);
  }
  /** A chair with its seat. */
  chair(x: number, z: number, q: Q, name: string, dy: number, color: number, flags: X = IN): void {
    this.put(chair(color, flags), x, z, q, dy);
    this.sit(0, 0, 0, x, z, q, name, dy + 0.46);
  }
}

// --- Fittings the places below share. Built round the origin, facing +z, standing on the floor ---

/** Marks a prefab's blocks as indoor fittings. */
function indoors(blocks: Block[]): Block[] {
  for (const b of blocks) b.inside = true;
  return blocks;
}

/** A plain chair; the seat is 0.46 up. */
function chair(color: number, flags: X = IN): Block[] {
  const t = { ...flags, ghost: true };
  return [P(0, 0.4, 0, 0.42, 0.06, 0.42, color, flags), P(0, 0.46, -0.2, 0.42, 0.44, 0.05, color, flags), P(-0.18, 0, 0, 0.04, 0.4, 0.4, C.metalDark, t), P(0.18, 0, 0, 0.04, 0.4, 0.4, C.metalDark, t)];
}

/** A pupil's desk with its chair behind it, at (0, -0.2). */
function deskSet(color: number): Block[] {
  return [P(0, 0.66, 0.36, 0.74, 0.05, 0.5, C.floorWood, IN), P(-0.33, 0, 0.36, 0.04, 0.66, 0.44, C.metalDark, IG), P(0.33, 0, 0.36, 0.04, 0.66, 0.44, C.metalDark, IG), ...at(chair(color), 0, -0.2)];
}

/** A run of lockers against a wall, in two colours. */
function lockers(len: number, a: number, b: number): Block[] {
  const n = Math.round(len / 0.45), w = len / n;
  const o: Block[] = [P(0, 0, 0, len, 1.9, 0.45, a, IN), P(0, 1.9, 0, len + 0.04, 0.05, 0.5, C.metalDark, IG), P(0, 1, 0.234, len, 0.03, 0.02, C.metalDark, IG), P(0, 1.62, 0.234, len, 0.1, 0.01, C.metalDark, IG)];
  for (let i = 1; i < n; i += 2) o.push(P(-len / 2 + (i + 0.5) * w, 0.08, 0.228, w, 1.8, 0.01, b, IG));
  return o;
}

/** A chalkboard for a wall, with the day's lesson on it. */
function board(r: Rng, w: number): Block[] {
  return [
    P(0, 0.9, 0.02, w + 0.16, 1.4, 0.04, C.woodDark, IG), P(0, 0.98, 0.035, w, 1.24, 0.03, K.board, IG), P(0, 0.86, 0.09, w, 0.04, 0.12, C.woodDark, IG), P(w * 0.3, 0.9, 0.1, 0.2, 0.05, 0.06, C.trim, IG),
    ...indoors(letters(r, -w * 0.12, 1.85, 0.06, w * 0.6, C.trim, 0.14)), ...indoors(letters(r, -w * 0.05, 1.5, 0.06, w * 0.75, C.trim, 0.11)), ...indoors(letters(r, w * 0.1, 1.2, 0.06, w * 0.5, C.yellow, 0.11)),
  ];
}

/** Shelves against a wall: a carcass with rows of things on it. */
function shelves(r: Rng, len: number, h: number, colors: readonly number[], glow = false): Block[] {
  const o: Block[] = [P(0, 0, 0, len, h, 0.4, C.woodDark, IN)];
  for (let y = 0.22; y < h - 0.32; y += 0.46) {
    o.push(P(0, y - 0.04, 0.04, len - 0.08, 0.04, 0.4, C.wood, IG));
    for (let x = -len / 2 + 0.12; x < len / 2 - 0.4;) {
      const w = r.range(0.22, 0.6);
      o.push(P(x + w / 2, y, 0.1, w, r.range(0.2, 0.34), 0.26, r.pick(colors), glow ? IL : IG));
      x += w + r.range(0.03, 0.26);
    }
  }
  return o;
}

/** A long canteen table along x with a bench either side; the benches are 0.48 up at z = -0.72 and z = 0.72. */
function messTable(r: Rng, len: number): Block[] {
  const o: Block[] = [P(0, 0.7, 0, len, 0.06, 0.8, C.trim, IN), P(-len / 2 + 0.3, 0, 0, 0.08, 0.7, 0.6, C.metalDark, IG), P(len / 2 - 0.3, 0, 0, 0.08, 0.7, 0.6, C.metalDark, IG)];
  for (const s of [-1, 1]) o.push(P(0, 0.42, s * 0.72, len, 0.06, 0.32, C.tangerine, IN), P(0, 0, s * 0.72, len - 0.5, 0.42, 0.06, C.metalDark, IG));
  for (let i = 0; i < 2; i++) {
    const x = r.range(-len / 2 + 0.4, len / 2 - 0.4), z = r.pick([-0.2, 0.2]);
    o.push(P(x, 0.76, z, 0.42, 0.02, 0.3, r.pick([C.teal, C.wallSage, C.rust]), IG), P(x + 0.05, 0.78, z, 0.16, 0.08, 0.16, r.pick(BRIGHT), sh('cyl', IG)));
  }
  return o;
}

/** A lab bench for two with whatever was left bubbling on it; the stools are at (-0.45, -0.4) and (0.45, -0.4), 0.62 up. */
function labBench(r: Rng): Block[] {
  const o: Block[] = [P(0, 0, 0.3, 1.7, 0.9, 0.7, C.trim, IN), P(0, 0.9, 0.3, 1.8, 0.05, 0.8, C.roofSlate, IG), P(0.6, 0.95, 0.35, 0.3, 0.04, 0.3, C.metal, sh('cyl', IG))];
  for (const s of [-1, 1]) o.push(P(s * 0.45, 0, -0.4, 0.08, 0.56, 0.08, C.metal, sh('cyl', IG)), P(s * 0.45, 0.56, -0.4, 0.36, 0.06, 0.36, C.woodDark, sh('cyl', IN)));
  for (let i = 0; i < 2; i++) {
    const x = -0.55 + i * 0.5 + r.range(-0.1, 0.1);
    o.push(P(x, 0.95, 0.3, 0.2, 0.2, 0.2, r.pick([C.lime, C.pink, C.portal, C.tangerine, C.violet]), sh('sphere', IL)), P(x, 1.1, 0.3, 0.07, 0.16, 0.07, C.glass, sh('cyl', IG)));
  }
  return o;
}

/** A rail fence from a to b: three rails nobody ducks under or steps over, a post every few metres. */
function railFence(axis: 'x' | 'z', line: number, a: number, b: number, color: number = C.metal, top = 1.5, y0 = 0): Block[] {
  const o: Block[] = [];
  for (const y of [top / 3, (top * 2) / 3, top]) o.push(strip(axis, (a + b) / 2, line, y0 + y, b - a, 0.07, 0.07, color));
  const n = Math.max(1, Math.round((b - a) / 3.2));
  for (let i = 0; i <= n; i++) o.push(strip(axis, a + ((b - a) * i) / n, line, y0 + (top + 0.1) / 2, 0.1, 0.1, top + 0.1, C.metalDark, DG));
  return o;
}

/** Sill, mullion and transom for each window gap of a wall: thin trim that makes a hole read as a window. `out` is the side the sill is on. */
function glaze(axis: 'x' | 'z', line: number, gaps: Gap[], y0: number, out: 1 | -1): Block[] {
  const o: Block[] = [];
  for (const g of gaps) {
    if (!g.bottom) continue;
    const m = (g.from + g.to) / 2, w = g.to - g.from, hh = g.top - g.bottom;
    o.push(strip(axis, m, line + out * 0.16, y0 + g.bottom - 0.035, w + 0.3, 0.14, 0.07, C.trim, G), strip(axis, m, line, y0 + g.bottom + hh / 2, 0.06, 0.06, hh, C.trim, G), strip(axis, m, line, y0 + g.bottom + hh * 0.62, w, 0.05, 0.05, C.trim, G));
  }
  return o;
}

/** A wreck sitting on its belly: body and cabin only, mostly rust. */
function wreck(r: Rng, kind = r.int(0, CAR_KINDS - 1)): Block[] {
  return car(r.pick([...CAR_COLORS, C.rust, C.rust, C.rust]), false, kind).filter((k) => !k.ghost);
}

/** Every street, with zebra crossings downtown and stop lines elsewhere. */
function streets(): Block[] {
  const out: Block[] = [];
  for (const s of STREETS) {
    const cross = STREETS.filter((o) => o.axis !== s.axis && o.at > s.a - 5 && o.at < s.b + 5 && s.at > o.a - 6 && s.at < o.b + 6);
    out.push(...road(s.axis, s.at, s.a, s.b, 9, cross));
    for (const o of cross) for (const dir of [-1, 1]) {
      const t = o.at + dir * 6.4;
      if (t < s.a + 1 || t > s.b - 1) continue;
      const x = s.axis === 'x' ? t : s.at, z = s.axis === 'x' ? s.at : t;
      if (Math.abs(x + 22) < 50 && z > 10 && z < 130) for (let k = -2; k <= 2; k++) out.push(strip(s.axis, t, s.at + k * 1.8, 0.05, 2.4, 0.8, 0.02, C.trim, G));
      else out.push(strip(s.axis, t - dir * 0.8, s.at, 0.05, 0.4, 8.6, 0.02, C.trim, G));
    }
  }
  return out;
}

/** The water tower: four legs, a tank with a stripe, a pointed lid. Everything below the tank that looks solid is. */
function waterTower(): Block[] {
  const o: Block[] = [P(0, 0, 0, 0.6, 11, 0.6, C.metalDark, { shape: 'cyl' })];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.push(P(sx * 2.7, 0, sz * 2.7, 0.4, 11, 0.4, C.metalDark, { shape: 'cyl' }), P(sx * 2.7, 0, sz * 2.7, 0.8, 0.3, 0.8, C.concrete));
  for (const y of [3.5, 7]) o.push(P(0, y, 2.7, 5.4, 0.14, 0.14, C.metalDark, G), P(0, y, -2.7, 5.4, 0.14, 0.14, C.metalDark, G), P(2.7, y, 0, 0.14, 0.14, 5.4, C.metalDark, G), P(-2.7, y, 0, 0.14, 0.14, 5.4, C.metalDark, G));
  o.push(P(0, 10.2, 0, 6.4, 0.8, 6.4, C.metalDark, { shape: 'cyl' }), P(0, 11, 0, 8.4, 4.6, 8.4, C.wallTeal, { shape: 'cyl' }), P(0, 12.6, 0, 8.5, 1, 8.5, C.tangerine, { shape: 'cyl', ghost: true }), P(0, 15.6, 0, 8.8, 2, 8.8, C.roofSlate, { shape: 'cone' }));
  o.push(P(0, 17.5, 0, 0.5, 0.5, 0.5, C.red, { shape: 'sphere', ghost: true, glow: true }), P(2.9, 0, 2.9, 0.5, 11, 0.06, C.metal, G), P(0, 13, 4.22, 2.6, 1.8, 0.1, C.trim, { shape: 'sphere', ghost: true }));
  for (let y = 0.4; y < 11; y += 0.45) o.push(P(2.9, y, 2.94, 0.5, 0.04, 0.04, C.metalDark, DG)); // ladder rungs
  return o;
}

/** A roadside billboard facing +z. The copy lives in the comments; the board only gets shapes. */
function billboard(kind: number): Block[] {
  const o: Block[] = [P(-3, 0, -0.3, 0.4, 5, 0.4, C.metalDark, { shape: 'cyl' }), P(3, 0, -0.3, 0.4, 5, 0.4, C.metalDark, { shape: 'cyl' }), P(0, 4.6, -0.1, 10, 4.6, 0.3, C.black), P(0, 4.85, 0.1, 9.5, 4.1, 0.1, [C.teal, C.wallYellow, C.trim, C.wallBlue][kind % 4]!, G)];
  for (const x of [-3, 0, 3]) o.push(P(x, 9.2, 0.7, 0.4, 0.2, 0.4, C.lamp, { shape: 'round', glow: true, ghost: true }));
  const A = (x: number, y: number, w: number, h: number, color: number, extra: Partial<Block> = {}): void => { o.push(P(x, 4.85 + y, 0.18, w, h, 0.08, color, { ghost: true, ...extra })); };
  if (kind % 4 === 0) { // "SOFAS. JUST SOFAS."
    A(0, 1.3, 5, 1.6, C.tangerine, { shape: 'round' }); A(0, 0.6, 5.6, 1, C.tangerine, { shape: 'round' }); A(-2.9, 0.6, 0.9, 1.5, C.tangerine, { shape: 'round' }); A(2.9, 0.6, 0.9, 1.5, C.tangerine, { shape: 'round' }); A(0, 3.2, 6, 0.45, C.lamp, { glow: true });
  } else if (kind % 4 === 1) { // "TOMORROW: PROBABLY." A sunrise, sponsored by nobody.
    A(0, 1.3, 3.6, 1.8, C.tangerine, { shape: 'dome', glow: true }); A(0, 1, 8.4, 0.3, C.black); A(0, 0.35, 5, 0.35, C.black);
  } else if (kind % 4 === 2) { // "YOUR AD HERE. PLEASE."
    A(3.1, 0.4, 2, 0.4, C.black); A(3.6, 1, 1, 0.25, C.black);
  } else { // "MILDLY INCONVENIENCED? CALL A LAWYER."
    A(-2.7, 2, 1.5, 1.5, C.wallPink, { shape: 'sphere' }); A(-2.7, 0.3, 3, 1.7, C.black, { shape: 'dome' }); A(2, 0.5, 4.6, 0.4, C.black);
    for (let i = 0; i < 5; i++) A(0.1 + i * 0.95, 1.6, 0.7, 1, C.red, { glow: true });
  }
  return o;
}

/** Remembers the footprint of everything built so far, so scattered greenery keeps off roads, lots and landmarks. */
class Taken {
  private readonly cells = new Set<number>();
  private key(x: number, z: number): number { return Math.floor(x / 2 + 500) * 1000 + Math.floor(z / 2 + 500); }
  rect(x0: number, x1: number, z0: number, z1: number): void {
    for (let x = x0; x < x1 + 2; x += 2) for (let z = z0; z < z1 + 2; z += 2) this.cells.add(this.key(Math.min(x, x1), Math.min(z, z1)));
  }
  /** Marks blocks[from..] with a margin. */
  add(blocks: Block[], from = 0, pad = 1): void {
    for (let i = from; i < blocks.length; i++) {
      const k = blocks[i]!;
      if (k.ghost && k.detail && k.y + k.h / 2 - groundHeight(k.x, k.z) < 0.16) continue; // paint on the ground reserves nothing
      if (Math.abs(k.x) < 300) this.rect(k.x - k.w / 2 - pad, k.x + k.w / 2 + pad, k.z - k.d / 2 - pad, k.z + k.d / 2 + pad);
    }
  }
  has(x: number, z: number): boolean { return this.cells.has(this.key(x, z)); }
}

// ---------------------------------------------------------------------------------------------------------------
// The places out of the centre. Each is built on its own dice, so changing one never reshuffles another.
// ---------------------------------------------------------------------------------------------------------------

/**
 * The school on Scrap Row. A low front range under a gable (two classrooms either side of the lobby, the locker corridor behind
 * them) and a taller back range (gym and canteen). Main door on the street side, a side door to the half court, a back door from
 * the gym to the sports field.
 */
function school(rng: Rng): Part {
  const p = new Part(), N = 'School';
  const x0 = 18, x1 = 62, zf = 142, zc = 148, zg = 151.2, zb = 160, F = 0.2, h = 3.2, H = 5.6, T = 0.25, wc = C.wallCream;
  const wins = (from: number, n: number, bottom = 0.9, top = 2.4, w = 2, step = 3.4): Gap[] => Array.from({ length: n }, (_, i) => ({ from: from + i * step, to: from + i * step + w, top, bottom }));
  const front = [...wins(19.5, 5), ...wins(44.9, 5)], back = [...wins(20.5, 2, 2.9, 4.6, 3.5, 12.5), ...wins(42, 3, 0.9, 3, 3.5, 5.5)];

  // Shell: plinth, ceilings, the gable over the front range, the flat roof over the back one.
  p.add(P(40, 0, 151, 44.3, F, 18.3, C.concrete), P(40, F + h, 146.52, 44.3, 0.25, 9.35, C.trim), P(40, F + h + 0.25, 146.2, 45.4, 2.2, 9.8, C.roofRed, sh('prismX')));
  p.add(P(40, F + H, 155.6, 44.3, 0.25, 9.05, C.trim), P(40, F + H + 0.25, 155.6, 45, 0.45, 9.75, C.roofSlate), P(40, F + H + 0.7, 155.6, 44, 0.02, 8.8, C.asphalt, G), P(31, F + H + 0.7, 157, 2.2, 0.9, 1.6, C.metal), P(52, F + H + 0.7, 154.5, 1.4, 1.3, 1.4, C.metalDark, sh('cyl')));
  p.add(...wall('x', zf, x0, x1, F, h, T, wc, [{ from: 38.8, to: 41.2, top: 2.5 }, ...front]), ...glaze('x', zf, front, F, -1));
  p.add(...wall('x', zc, x0, 36.5, F, h, T, wc, [{ from: 33.2, to: 34.8, top: 2.4 }]), ...wall('x', zc, 43.5, x1, F, h, T, wc, [{ from: 45.2, to: 46.8, top: 2.4 }]));
  p.add(...wall('z', 36.5, zf, zc, F, h, T, wc), ...wall('z', 43.5, zf, zc, F, h, T, wc));
  p.add(...wall('x', zg, x0, x1, F, H, T, wc, [{ from: 29, to: 31, top: 2.5 }, { from: 50, to: 52, top: 2.5 }]));
  p.add(...wall('z', x0, zf, zg, F, h, T, wc, [{ from: 148.9, to: 150.3, top: 2.4, bottom: 0.9 }]), ...wall('z', x0, zg, zb, F, H, T, wc));
  p.add(...wall('z', x1, zf, zg, F, h, T, wc, [{ from: 148.8, to: 150.4, top: 2.4 }]), ...wall('z', x1, zg, zb, F, H, T, wc));
  p.add(...wall('x', zb, x0, x1, F, H, T, wc, [{ from: 28, to: 30, top: 2.5 }, ...back]), ...glaze('x', zb, back.slice(2), F, 1), ...wall('z', 40, zg, zb, F, H, T, wc));
  // Porch, the name over the door, the cupola with the clock that is right twice a day.
  p.add(P(40, 0, 140.7, 5.6, 0.1, 2.8, C.sidewalk), P(38, 0, 139.8, 0.5, 3.4, 0.5, C.trim, sh('cyl')), P(42, 0, 139.8, 0.5, 3.4, 0.5, C.trim, sh('cyl')), P(40, 3.4, 140.75, 5.4, 0.35, 2.7, C.trim), P(40, 3.75, 140.75, 5.8, 1.3, 2.9, C.roofRed, sh('prismX')));
  p.add(...letters(rng, 40, F + 2.72, zf - 0.16, 4.4, C.black, 0.3), P(40, 0, 160.9, 2.6, 0.1, 1.6, C.sidewalk), P(62.9, 0, 149.6, 1.6, 0.1, 2.2, C.sidewalk));
  p.add(P(40, 5, 146.2, 3.2, 2.4, 3.2, wc), P(40, 7.4, 146.2, 3.7, 0.25, 3.7, C.trim), P(40, 7.65, 146.2, 3.4, 1.7, 3.4, C.roofRed, sh('dome')), P(40, 9.3, 146.2, 0.08, 1.2, 0.08, C.metalDark, G));
  p.add(P(40, 5.5, 144.57, 1.5, 1.5, 0.08, C.lamp, sh('sphere', GL)), P(40, 6.2, 144.52, 0.06, 0.6, 0.03, C.black, G), P(40.2, 6.2, 144.52, 0.45, 0.06, 0.03, C.black, G));
  // Floors and lights.
  const floor = (xa: number, xb: number, za: number, zz: number, color: number): void => { p.add(P((xa + xb) / 2, F, (za + zz) / 2, xb - xa, 0.02, zz - za, color, IG)); };
  const light = (x: number, z: number, w: number, d: number, y = F + h): void => { p.add(P(x, y - 0.07, z, w, 0.06, d, C.lamp, IL)); };
  floor(18.13, 36.37, 142.13, 147.87, C.floorWood); floor(43.63, 61.87, 142.13, 147.87, C.floorTile); floor(36.63, 43.37, 142.13, 148.13, K.stoneFloor); floor(18.13, 61.87, 148.13, 151.07, K.stoneFloor);
  floor(18.13, 39.87, 151.33, 159.87, C.floorWood); floor(40.13, 61.87, 151.33, 159.87, C.floorTile);
  p.add(P(40, F + 0.02, 149.6, 43.7, 0.01, 0.3, C.roofTeal, IG), P(40, F + 0.02, 143.1, 2.2, 0.02, 1.2, C.roofRed, IG));
  for (const x of [23, 31, 40, 49, 57]) light(x, 149.6, 3.6, 0.3);
  for (const z of [144, 146.2]) { light(27, z, 12, 0.3); light(53, z, 12, 0.3); }
  light(40, 145, 0.4, 3);
  for (const x of [24, 34, 46, 56]) light(x, 155.6, 5, 0.5, F + H);

  p.indoors = true;
  // Classroom one: three rows of desks facing the board on the west wall.
  p.put(board(rng, 4), 18.14, 145, 1, F);
  for (const z of [143.3, 145, 146.7]) for (const x of [23.6, 26, 28.4, 30.8]) { p.put(deskSet(rng.pick([C.teal, C.tangerine, C.blue, C.red])), x, z, 3, F); p.sit(0, -0.2, 0, x, z, 3, `${N}: classroom`, F + 0.46); }
  p.add(P(20.9, F, 145, 0.8, 0.76, 1.7, C.wood, IN), P(20.9, F + 0.76, 144.6, 0.5, 0.03, 0.4, C.trim, IG), P(20.8, F + 0.76, 145.6, 0.16, 0.16, 0.16, C.red, sh('sphere', IG)));
  p.chair(19.9, 145, 1, `${N}: teacher`, F, C.woodDark);
  p.put(shelves(rng, 3.2, 1.8, BOOKS), 36.17, 144.4, 3, F);
  p.add(P(35.5, F, 147.2, 0.36, 0.9, 0.36, C.woodDark, sh('cyl', IN)), P(35.5, F + 0.9, 147.2, 0.5, 0.5, 0.5, C.blue, sh('sphere', IG)), P(35.42, F + 1.02, 147.1, 0.3, 0.26, 0.3, C.leaf, sh('sphere', IG)));
  for (let i = 0; i < 3; i++) p.add(P(22 + i * 4, F + 1.2, 147.85, 1.3, 0.9, 0.03, BRIGHT[i + 2]!, IG), P(22 + i * 4, F + 1.45, 147.83, 0.7, 0.4, 0.03, C.trim, IG));
  p.add(P(18.15, F + 2.55, 145, 0.04, 0.4, 0.4, C.trim, sh('sphere', IG)), P(21.6, F, 147.4, 0.32, 0.4, 0.32, C.metalDark, sh('cyl', { inside: true, breakable: true })));

  // Classroom two, the lab: benches for two facing the board on the east wall, things in jars, a skeleton nobody claims.
  p.put(board(rng, 4), 61.86, 145, 3, F);
  for (const z of [143.5, 146.3]) for (const x of [48.6, 52.2, 55.8]) { p.put(labBench(rng), x, z, 1, F); for (const lx of [-0.45, 0.45]) p.sit(lx, -0.4, 0, x, z, 1, `${N}: lab`, F + 0.62); }
  p.add(P(59.5, F, 145, 0.9, 0.92, 2.4, C.wood, IN), P(59.5, F + 0.92, 145, 1, 0.05, 2.5, C.roofSlate, IG), P(59.5, F + 0.97, 144.3, 0.3, 0.34, 0.3, C.lime, sh('sphere', IL)), P(59.5, F + 0.97, 145.6, 0.14, 0.3, 0.14, C.tangerine, sh('cone', IL)));
  p.put(shelves(rng, 3.6, 1.9, [C.lime, C.pink, C.portal, C.yellow, C.violet], true), 43.83, 144.8, 1, F);
  p.add(P(61, F, 142.8, 0.5, 0.06, 0.5, C.metalDark, IN), P(61, F + 0.06, 142.8, 0.05, 1.75, 0.05, C.metal, IG), P(61, F + 1.5, 142.8, 0.26, 0.28, 0.26, C.trim, sh('sphere', IG)), P(61, F + 1.0, 142.8, 0.36, 0.42, 0.2, C.trim, sh('round', IG)), P(61, F + 0.82, 142.8, 0.3, 0.14, 0.18, C.trim, IG));
  for (const s of [-1, 1]) p.add(P(61 + s * 0.24, F + 0.75, 142.8, 0.06, 0.62, 0.06, C.trim, IG), P(61 + s * 0.09, F + 0.06, 142.8, 0.07, 0.78, 0.07, C.trim, IG));
  for (let i = 0; i < 5; i++) p.add(P(48.5 + i * 1.6, F + 2.55 + (i % 2) * 0.12, 145, 0.22 + (i % 3) * 0.12, 0.22 + (i % 3) * 0.12, 0.22 + (i % 3) * 0.12, BRIGHT[(i * 3 + 1) % 8]!, sh('sphere', IG)), P(48.5 + i * 1.6, F + 2.8, 145, 0.02, 0.4, 0.02, C.black, IG));
  p.add(P(53, F + 1.1, 147.85, 4.2, 1.3, 0.03, C.trim, IG));
  for (let i = 0; i < 10; i++) p.add(P(51.3 + (i % 5) * 0.85, F + 1.3 + Math.floor(i / 5) * 0.55, 147.83, 0.6, 0.4, 0.03, BRIGHT[(i * 5 + 2) % 8]!, IG));

  // Corridor and lobby: lockers both sides, the trophy case, a fountain, the board of notices nobody reads.
  p.put(lockers(14.2, C.roofTeal, C.wallTeal), 25.5, 148.36, 0, F); p.put(lockers(13.2, C.tangerine, C.yellow), 54.2, 148.36, 0, F);
  p.put(lockers(10, C.tangerine, C.yellow), 23.4, 150.84, 2, F); p.put(lockers(7.6, C.roofTeal, C.wallTeal), 57, 150.84, 2, F);
  p.add(P(35, F, 150.87, 3.6, 2.1, 0.36, C.woodDark, IN), P(35, F + 0.3, 150.72, 3.3, 1.6, 0.1, K.night, IG), P(35, F + 1.05, 150.68, 3.3, 0.04, 0.16, C.trim, IG));
  for (let i = 0; i < 6; i++) p.add(P(33.7 + (i % 3) * 1.3, F + 0.32 + Math.floor(i / 3) * 0.78, 150.66, 0.16, 0.24 + (i % 2) * 0.1, 0.12, C.yellow, sh('cyl', IL)), P(33.7 + (i % 3) * 1.3, F + 0.56 + (i % 2) * 0.1 + Math.floor(i / 3) * 0.78, 150.66, 0.24, 0.18, 0.14, C.yellow, sh('sphere', IL)));
  p.add(P(45, F, 150.9, 0.5, 0.9, 0.34, C.metal, IN), P(45, F + 0.9, 150.86, 0.4, 0.05, 0.26, C.glass, IG), P(47.9, F + 1.1, 151.05, 2.6, 1.1, 0.04, K.cork, IG));
  for (let i = 0; i < 6; i++) p.add(P(46.95 + (i % 3) * 0.95 + rng.range(-0.1, 0.1), F + 1.2 + Math.floor(i / 3) * 0.5, 151.02, 0.5, 0.36, 0.03, rng.pick([C.trim, C.yellow, C.pink, C.wallBlue]), IG));
  p.add(P(41.3, F, 149.5, 0.34, 0.62, 0.3, C.yellow, sh('prismX', { inside: true, breakable: true })));
  p.bench(36.98, 145, 1, `${N}: lobby`, F);
  p.add(P(42.8, F, 142.7, 0.5, 0.5, 0.5, C.wallBrick, sh('cyl', IN)), P(42.8, F + 0.4, 142.7, 0.9, 1.1, 0.9, C.leaf, sh('sphere', IG)), P(43.34, F + 1.2, 145.2, 0.04, 1.3, 2.6, C.woodDark, IG), P(43.31, F + 2, 145.2, 0.03, 0.9, 0.9, C.roofTeal, sh('sphere', IG)));
  for (let i = 0; i < 4; i++) p.add(P(43.31, F + 1.3 + i * 0.22, 145.2, 0.03, 0.1, 1.2 + (i % 2) * 0.6, C.yellow, IG));

  // Gym: court lines, a hoop at either end, a few rows to watch from, the horse everybody dreads.
  const gz = 155.6;
  p.add(P(29, F + 0.022, gz, 0.1, 0.01, 8.5, C.trim, IG), P(29, F + 0.022, gz, 3.2, 0.01, 3.2, C.trim, sh('cyl', IG)), P(29, F + 0.026, gz, 3, 0.01, 3, C.floorWood, sh('cyl', IG)));
  for (const s of [-1, 1]) {
    const wx = 29 + s * 10.87;
    p.add(P(29 + s * 8.9, F + 0.022, gz, 3.9, 0.01, 3.4, C.roofTeal, IG), P(wx - s * 0.5, F + 2.8, gz, 0.9, 0.08, 0.08, C.metalDark, IG), P(wx - s * 0.95, F + 2.9, gz, 0.08, 1.05, 1.7, C.trim, IG), P(wx - s * 1.0, F + 3.05, gz, 0.02, 0.45, 0.6, C.red, IG));
    p.add(P(wx - s * 1.3, F + 3.05, gz, 0.5, 0.05, 0.5, C.tangerine, sh('cyl', IG)), P(wx - s * 1.3, F + 2.7, gz, 0.4, 0.35, 0.4, C.trim, sh('cyl', IG)));
  }
  p.add(P(36, F, 152.35, 6, 0.42, 0.7, C.wood, IN), P(36, F, 151.7, 6, 0.84, 0.6, C.wood, IN));
  for (const x of [34, 36, 38]) p.seat(x, 152.35, 0, `${N}: gym`, F + 0.42);
  for (const x of [35, 37]) p.seat(x, 151.75, 0, `${N}: gym`, F + 0.84);
  p.add(P(21.5, F, 158.3, 0.5, 0.8, 1.2, C.wood, IN), P(21.5, F + 0.8, 158.3, 0.6, 0.4, 1.6, C.rust, sh('round', IN)), P(25.2, F, 158.7, 2.2, 0.28, 1.4, C.blue, sh('round', IN)), P(25.35, F + 0.28, 158.75, 2.2, 0.16, 1.4, C.red, sh('round', IN)));
  p.add(P(19, F, 152.3, 1.3, 0.7, 0.5, C.metalDark, IN), P(31.5, F, 157.5, 0.3, 0.3, 0.3, C.tangerine, sh('sphere', { inside: true, breakable: true })), P(26, F + 1, 156.4, 0.06, H - 1, 0.06, C.sand, IG), P(39.84, F + 4.3, gz, 0.06, 0.7, 2.2, C.black, IG));
  for (let i = 0; i < 3; i++) p.add(P(18.6 + i * 0.4, F + 0.7, 152.3, 0.32, 0.32, 0.32, C.tangerine, sh('sphere', IG)));
  for (const s of [-1, 1]) p.add(P(39.8, F + 4.45, gz + s * 0.6, 0.03, 0.4, 0.5, C.red, IL));
  for (let i = 0; i < 7; i++) p.add(P(34.6, F + 0.3 + i * 0.36, 159.8, 3.6, 0.05, 0.06, C.wood, IG));
  for (const x of [32.9, 34.6, 36.3]) p.add(P(x, F, 159.82, 0.08, 2.75, 0.08, C.wood, IG));
  for (let i = 0; i < 5; i++) p.add(P(20 + i * 1.6, F + 3.5, 151.36, 1, 0.7, 0.03, BRIGHT[(i * 2) % 8]!, sh('prismX', IG)));

  // Canteen: the counter with its pans, a queue in front and somebody behind it, long tables, two machines that eat coins.
  p.add(P(59.6, F, 155.4, 0.7, 0.95, 5.6, C.trim, IN), P(59.6, F + 0.95, 155.4, 0.8, 0.05, 5.7, C.metal, IG), P(59.15, F + 0.8, 155.4, 0.25, 0.04, 5.6, C.metal, IG), P(59.45, F + 1.35, 155.4, 0.05, 0.45, 5.2, C.glass, IG));
  for (let i = 0; i < 4; i++) p.add(P(59.72, F + 1, 153.4 + i * 1.2, 0.45, 0.06, 0.9, [C.tangerine, C.leaf, C.yellow, C.rust][i]!, IG));
  p.add(P(59.6, F + 1, 157.85, 0.4, 0.25, 0.4, C.metalDark, IG), P(59.5, F + 1.25, 157.85, 0.05, 0.25, 0.3, C.portal, IL), P(61.6, F, 154.3, 0.5, 2, 2.8, C.metal, IN), P(61.33, F + 0.2, 154.3, 0.03, 1.6, 0.05, C.metalDark, IG), P(61.6, F, 157.4, 0.5, 0.95, 2.2, C.trim, IN), P(61.6, F + 0.95, 157.2, 0.36, 0.5, 0.36, C.metal, sh('cyl', IG)));
  p.add(P(61.84, F + 3, 155.4, 0.05, 1, 4.6, C.black, IG));
  p.put(indoors(letters(rng, 0, 0, 0, 3.8, C.lamp, 0.22)), 61.8, 155.4, 3, F + 3.55); p.put(indoors(letters(rng, 0, 0, 0, 3.4, C.trim, 0.16)), 61.8, 155.4, 3, F + 3.2);
  for (const z of [154.2, 155.4, 156.6]) p.wait(58.5, z, Math.PI / 2, `${N}: canteen`, F);
  p.wait(60.6, 155.4, -Math.PI / 2, `${N}: canteen (seller)`, F);
  for (const x of [43.4, 47.6]) for (const z of [153.2, 156, 158.8]) {
    p.put(messTable(rng, 3.2), x, z, 0, F);
    for (const lx of [-0.8, 0.8]) { p.sit(lx, -0.72, 0, x, z, 0, `${N}: canteen`, F + 0.48); p.sit(lx, 0.72, Math.PI, x, z, 0, `${N}: canteen`, F + 0.48); }
  }
  p.add(P(54, F, 159.5, 1, 1.9, 0.7, C.red, IN), P(54, F + 0.5, 159.14, 0.8, 1.2, 0.02, C.lamp, IL), P(55.3, F, 159.5, 1, 1.9, 0.7, C.blue, IN), P(55.3, F + 0.5, 159.14, 0.8, 1.2, 0.02, C.portal, IL), P(56.6, F, 159.5, 0.5, 0.8, 0.5, C.metalDark, sh('cyl', IN)), P(57.8, F, 159.35, 0.6, 1.3, 0.8, C.metal, IN));
  p.add(P(50, F + 2.7, 151.34, 19, 0.25, 0.02, C.tangerine, IG), P(40.14, F + 2.6, 155.6, 0.04, 0.5, 0.5, C.trim, sh('sphere', IG)));
  p.indoors = false;

  // The yard: the walk up from Scrap Row, flag, sign, bikes, the bus that is always just leaving, the half court.
  p.add(box(40, 0.03, 133.1, 4, 0.05, 12.8, C.sidewalk, G));
  p.bench(36.9, 136, 1, N); p.bench(43.1, 136, 3, N);
  p.put(small(bin(2)), 37, 138.3); p.put(small(planter(rng, 1.6)), 36.3, 141.2); p.put(small(planter(rng, 1.6)), 43.7, 141.2); p.put(bikeRack(rng, 4), 50.5, 140.9); p.put(chalk(rng, 0), 44.5, 131.5);
  p.add(P(33, 0, 137.5, 0.9, 0.3, 0.9, C.stone), P(33, 0.3, 137.5, 0.18, 7, 0.18, C.metal, sh('cyl')), P(33.8, 6.2, 137.5, 1.4, 0.9, 0.05, C.violet, G), P(33.8, 6.55, 137.5, 1.4, 0.2, 0.06, C.yellow, G), P(33, 7.3, 137.5, 0.3, 0.3, 0.3, C.yellow, sh('sphere', G)));
  p.add(P(47.5, 0, 129.2, 4.4, 0.4, 0.7, C.stone), P(47.5, 0.4, 129.2, 4, 1.1, 0.4, C.wallBrick), P(47.5, 1.5, 129.2, 4.3, 0.15, 0.6, C.trim), ...letters(rng, 47.5, 0.8, 128.97, 3.2, C.trim, 0.3));
  p.add(box(22, 0.03, 130.5, 14, 0.05, 5, C.asphalt, G), P(22, 0.35, 130.5, 9, 2.3, 2.5, C.yellow, sh('round')), P(22, 1.5, 130.5, 8.2, 0.75, 2.56, C.glassDark, sh('round', G)), P(22, 0.95, 130.5, 9.04, 0.14, 2.54, C.black, G), P(26.52, 0.6, 130.5, 0.06, 0.3, 2, C.metalDark, G));
  for (const sz of [-0.8, 0.8]) p.add(P(26.52, 0.95, 130.5 + sz, 0.05, 0.22, 0.4, C.lamp, GL), P(17.48, 0.95, 130.5 + sz, 0.05, 0.22, 0.4, C.red, GL));
  for (const sx of [-3, 3]) for (const sz of [-1.2, 1.2]) p.add(P(22 + sx, 0, 130.5 + sz, 0.8, 0.8, 0.3, C.tyre, sh('sphere', G)));
  p.add(P(24.6, 1.3, 129.1, 0.5, 0.5, 0.06, C.red, sh('sphere', G)));
  p.add(box(62.5, 0.03, 134, 9, 0.05, 10, C.asphalt, G), P(62.5, 0.056, 136.9, 3.6, 0.01, 4, C.roofTeal, G), P(62.5, 0.056, 134.9, 3.6, 0.01, 3.6, C.trim, sh('cyl', G)), P(62.5, 0.06, 134.9, 3.4, 0.01, 3.4, C.asphalt, sh('cyl', G)), P(62.5, 0.056, 129.3, 8.6, 0.01, 0.1, C.trim, G));
  p.add(P(62.5, 0, 139.3, 0.3, 3.2, 0.3, C.metal, sh('cyl')), P(62.5, 3, 139, 0.1, 0.1, 0.6, C.metal, G), P(62.5, 2.75, 138.72, 1.5, 1.05, 0.12, C.trim), P(62.5, 2.95, 138.65, 0.6, 0.45, 0.03, C.red, G), P(62.5, 2.9, 138.3, 0.5, 0.05, 0.5, C.tangerine, sh('cyl', G)), P(62.5, 2.55, 138.3, 0.4, 0.35, 0.4, C.trim, sh('cyl', G)));
  p.add(P(60.6, 0, 135.2, 0.3, 0.3, 0.3, C.tangerine, sh('sphere', { detail: true, breakable: true })));
  p.picnic(64.3, 144.4, 1, N); p.picnic(64.3, 155, 1, N);

  // Sports field: track, pitch, goals, bleachers, a scoreboard stuck on a score nobody remembers.
  p.add(box(36, 0.02, 190, 56, 0.03, 36, C.rust, sh('round', G)), box(36, 0.04, 190, 46, 0.04, 26, C.grassDark, G), box(36, 0.07, 190, 7, 0.02, 7, C.trim, sh('cyl', G)), box(36, 0.075, 190, 6.4, 0.02, 6.4, C.grassDark, sh('cyl', G)));
  for (const s of [-1, 1]) {
    p.add(box(36, 0.07, 190 + s * 12.8, 46, 0.02, 0.25, C.trim, G), box(36 + s * 22.8, 0.07, 190, 0.25, 0.02, 26, C.trim, G), box(36, 0.045, 190 + s * 15.4, 50, 0.01, 0.08, C.trim, G));
    p.add(P(36 + s * 22, 0, 187, 0.16, 2.2, 0.16, C.trim), P(36 + s * 22, 0, 193, 0.16, 2.2, 0.16, C.trim), P(36 + s * 22, 2.2, 190, 0.16, 0.16, 6.2, C.trim, G), P(36 + s * 22.9, 0, 190, 0.06, 1.6, 6, C.metal, DG));
  }
  p.add(box(36, 0.07, 190, 0.25, 0.02, 26, C.trim, G), P(36, 1.6, 168.3, 24, 0.9, 0.08, C.metalDark));
  for (let i = 0; i < 4; i++) p.add(P(36, 0, 171.2 - i * 0.8, 24, 0.4 * (i + 1), 0.8, C.metal));
  for (const [x, i] of [[27, 0], [31, 1], [35.5, 0], [40, 2], [44, 1], [29.5, 3]] as const) p.seat(x, 171.2 - i * 0.8, 0, `${N} bleachers`, 0.4 * (i + 1));
  p.add(P(31, 0, 211, 0.3, 3.4, 0.3, C.metalDark, sh('cyl')), P(41, 0, 211, 0.3, 3.4, 0.3, C.metalDark, sh('cyl')), P(36, 3.2, 211, 12, 3.2, 0.4, C.black), P(33, 4.2, 210.77, 1.8, 1.5, 0.06, C.red, GL), P(39, 4.2, 210.77, 1.8, 1.5, 0.06, C.red, GL), ...at(letters(rng, 0, 0, 0, 8, C.lamp, 0.4), 36, 210.77, 2, 3.5));
  p.add(P(50.5, 0, 174.6, 1.6, 0.75, 0.7, C.trim, DT), P(50.1, 0.75, 174.6, 0.4, 0.5, 0.4, C.tangerine, sh('cyl', DG)), P(50.9, 0.75, 174.6, 0.3, 0.12, 0.3, C.trim, sh('cyl', DG)));
  for (const x of [24, 30, 36]) p.add(P(x, 0.72, 204.6, 0.06, 0.1, 1.3, C.trim, DT), P(x, 0, 204.05, 0.06, 0.76, 0.06, C.metalDark, DG), P(x, 0, 205.15, 0.06, 0.76, 0.06, C.metalDark, DG));
  for (const [x, z] of [[14, 176], [15.2, 177.4], [58, 203], [56.7, 204.3]] as const) p.put(cone(), x, z);
  p.add(...railFence('z', 6.9, 166, 213.2), ...railFence('x', 213.2, 6.9, 65.6), ...railFence('z', 65.6, 166, 213.2));
  return p;
}

/**
 * The junkyard at the end of Scrap Row: a fenced yard with a lane down the middle and one across. Office hut by the gate,
 * rows of stacked wrecks to the west, the crane and its heap to the east, white goods and the old bus in the south-west, and
 * the crusher with its cubes in the south-east.
 */
function junkyard(rng: Rng): Part {
  const p = new Part(), jx = 150, jz = 160, N = 'Junkyard';
  p.add(...wall('x', jz - 30, jx - 35, jx + 35, 0, 2.6, 0.3, C.metalDark, [{ from: jx - 4, to: jx + 4, top: 2.6 }]));
  p.add(...wall('x', jz + 30, jx - 35, jx + 35, 0, 2.6, 0.3, C.metalDark), ...wall('z', jx - 35, jz - 30, jz + 30, 0, 2.6, 0.3, C.metalDark), ...wall('z', jx + 35, jz - 30, jz + 30, 0, 2.6, 0.3, C.metalDark));
  p.add(P(jx, 2.9, jz - 30, 9.4, 1.2, 0.3, C.rust, G), ...letters(rng, jx, 3.25, jz - 30.2, 7.5), P(jx - 4.3, 0, jz - 30, 0.6, 4.1, 0.6, C.rust), P(jx + 4.3, 0, jz - 30, 0.6, 4.1, 0.6, C.rust));
  p.add(box(jx, 0.025, 151, 8, 0.04, 42, K.dirt, G), box(jx, 0.027, 159, 62, 0.04, 6, K.dirt, G), box(jx + 20, 0.026, 176, 26, 0.04, 22, K.gravel, sh('round', G)));
  for (const x of [jx - 34.8, jx + 34.8]) for (let z = jz - 26; z < jz + 30; z += 8) p.add(P(x, 0, z, 0.5, 2.9, 0.5, C.rust, DT));

  // The office: a hut with a hatch onto the yard. Somebody sits in it all day and has seen everything.
  const ox = 136, oz = 135, F = 0.2, wy = C.wallYellow;
  p.add(P(ox, 0, oz, 8.3, F, 6.3, C.concrete), P(ox, F, oz, 7.7, 0.02, 5.7, C.floorWood, IG), P(ox, F + 2.9, oz, 8.3, 0.2, 6.3, C.trim), P(ox, F + 3.1, oz, 8.8, 1.1, 6.8, C.rust, sh('prismX')), P(140.9, 0, 135, 1.6, 0.1, 2, C.concrete));
  const hatch: Gap[] = [{ from: 135, to: 138, top: 2.3, bottom: 1 }], north: Gap[] = [{ from: 134, to: 136, top: 2.4, bottom: 0.9 }];
  p.add(...wall('z', 140, 132, 138, F, 2.9, 0.25, wy, [{ from: 134.2, to: 135.8, top: 2.4 }]), ...wall('z', 132, 132, 138, F, 2.9, 0.25, wy), ...wall('x', 132, 132, 140, F, 2.9, 0.25, wy, north), ...glaze('x', 132, north, F, -1), ...wall('x', 138, 132, 140, F, 2.9, 0.25, wy, hatch));
  p.add(P(136.5, F + 0.95, 138.2, 3.2, 0.06, 0.5, C.woodDark), ...at(letters(rng, 0, 0, 0, 3.4, C.lamp, 0.4), 140.16, 135, 1, F + 2.5));
  p.indoors = true;
  p.add(P(136.5, F, 137.5, 3, 1, 0.5, C.wood, IN), P(137.4, F + 1, 137.5, 0.4, 0.25, 0.36, C.metalDark, IG), P(137.4, F + 1.25, 137.42, 0.3, 0.2, 0.04, C.portal, IL), P(135.7, F + 1, 137.5, 0.5, 0.03, 0.36, C.trim, IG));
  p.add(P(133.3, F, 134, 0.8, 0.76, 1.8, C.wood, IN), P(133.2, F + 0.76, 133.6, 0.1, 0.5, 0.6, C.metalDark, IG), P(133.26, F + 0.82, 133.6, 0.02, 0.38, 0.5, C.portal, IL), P(133.4, F + 0.76, 134.5, 0.4, 0.03, 0.5, C.trim, IG));
  p.chair(134.3, 134, 3, `${N} office`, F, C.roofTeal);
  p.add(P(137.6, F, 132.5, 1.6, 1.3, 0.5, C.metal, IN), P(137.6, F + 0.42, 132.76, 1.5, 0.03, 0.02, C.metalDark, IG), P(137.6, F + 0.86, 132.76, 1.5, 0.03, 0.02, C.metalDark, IG), P(139.3, F, 132.6, 0.7, 0.8, 0.7, C.metalDark, IN), P(139.3, F + 0.3, 132.96, 0.2, 0.2, 0.03, C.metal, sh('sphere', IG)));
  p.add(P(135, F, 132.5, 0.5, 0.5, 0.3, C.metalDark, IN), P(135, F + 0.12, 132.66, 0.4, 0.26, 0.02, C.tangerine, IL), P(132.16, F + 1.3, 136.4, 0.04, 0.8, 1.4, C.woodDark, IG));
  for (let i = 0; i < 8; i++) p.add(P(132.2, F + 1.45 + Math.floor(i / 4) * 0.3, 135.9 + (i % 4) * 0.33, 0.03, 0.14, 0.1, BRIGHT[i]!, IG));
  for (let i = 0; i < 5; i++) p.add(P(136.4 + i * 0.7, F + 1.9 + (i % 2) * 0.25, 132.15, 0.55, 0.22, 0.03, [C.yellow, C.trim, C.blue, C.trim, C.tangerine][i]!, IG));
  p.add(P(139.35, F, 136.95, 0.8, 0.42, 1.5, C.wallSage, sh('round', IN)), P(139.7, F, 136.95, 0.2, 0.9, 1.5, C.wallSage, sh('round', IN)), P(136, F + 2.82, 135, 0.3, 0.06, 2, C.lamp, IL));
  p.seat(139.3, 136.95, -Math.PI / 2, `${N} office`, F + 0.42);
  p.wait(136.5, 136.7, 0, `${N} counter (seller)`, F);
  p.indoors = false;
  p.wait(136.5, 139.2, Math.PI, `${N} counter`);
  p.add(P(143.3, 0, 132.4, 1.2, 0.8, 1.4, C.wood), P(143.3, 0.8, 132.4, 1.5, 0.6, 1.7, C.rust, sh('prismZ')), P(143.3, 0.05, 133.11, 0.5, 0.55, 0.02, C.black, sh('dome', G)), P(144.3, 0, 133.4, 0.4, 0.14, 0.4, C.metal, sh('cyl', DG)));
  p.add(P(142.6, 0, 139.6, 0.6, 0.9, 0.6, C.rust, sh('cyl', DT)), P(142.6, 0.85, 139.6, 0.46, 0.4, 0.46, C.tangerine, sh('cone', DL)));

  // Rows of wrecks west of the lane, stacked one to three high, noses all one way like a car park that gave up.
  for (const z of [143.5, 151.5]) for (let x = 120.6; x < 144; x += 3.1) {
    const q = rng.pick([0, 2] as const);
    for (let k = 0, n = rng.int(1, 3); k < n; k++) p.put(wreck(rng), x + rng.range(-0.12, 0.12), z + rng.range(-0.25, 0.25), q, k * 0.84);
  }
  for (const x of [131, 136.6, 142.2, 160.5, 166.2]) for (let k = 0, n = rng.int(1, 2); k < n; k++) p.put(wreck(rng), x, 187 + rng.range(-0.2, 0.2), 1, k * 0.84);

  // East of the lane: the crane with a catch on its magnet, the heap under it, loose piles, drums, a container of parts.
  p.add(P(174, 0, 140, 2, 9, 2, C.yellow), P(174, 9, 140, 2.6, 1.7, 2.6, C.yellow), P(172.68, 9.5, 140, 0.04, 0.9, 1.8, C.glassDark, G), P(167, 9.7, 140, 16, 0.7, 0.7, C.yellow), P(176.8, 9.4, 140, 2, 1.2, 1.6, C.metalDark), P(161, 5.4, 140, 0.12, 4.3, 0.12, C.black, G), P(161, 4.8, 140, 1.8, 0.6, 1.8, C.metalDark, sh('cyl', G)));
  for (const k of at(wreck(rng, 1), 161, 140, 1, 3.5)) p.add({ ...k, ghost: true });
  p.put(wreck(rng), 160.4, 140.6, 0); p.put(wreck(rng), 162.7, 139.5, 1, 0.55); p.put(wreck(rng), 163.6, 142.4, 2);
  const pile = (cx: number, cz: number, n: number): void => {
    for (let i = 0; i < n; i++) {
      const x = cx + rng.range(-2.2, 2.2), z = cz + rng.range(-2.2, 2.2), w = rng.range(1.1, 2.6), hh = rng.range(0.5, 1.6), d = rng.range(1.1, 2.6);
      p.add(P(x, 0, z, w, hh, d, rng.pick(SCRAP), { breakable: hh < 0.9, shape: rng.next() < 0.3 ? 'round' : 'box' }));
      if (rng.next() < 0.55) p.add(P(x + rng.range(-0.3, 0.3), hh, z + rng.range(-0.3, 0.3), w * 0.65, rng.range(0.5, 1.3), d * 0.65, rng.pick(SCRAP)));
    }
  };
  pile(167, 149.5, 6); pile(178.5, 150, 6); pile(131.5, 176, 5); pile(141.5, 175.5, 4);
  for (let i = 0; i < 6; i++) p.add(P(183.6, 0, 141 + i * 1.1 + rng.range(-0.1, 0.1), 0.7, 1, 0.7, rng.pick([C.red, C.blue, C.yellow]), sh('cyl', { detail: true, breakable: true })));
  for (const [x, z] of [[157.6, 133.4], [159.2, 133.6], [158.3, 135]] as const) p.add(P(x, 0, z, 1.1, 0.35 * rng.int(2, 4), 1.1, C.tyre, sh('cyl')), P(x, 0, z, 0.5, 0.01, 0.5, C.black, DG));
  p.add(P(180.5, 0, 132.55, 6.5, 2.9, 0.12, C.roofTeal), P(180.5, 0, 135.45, 6.5, 2.9, 0.12, C.roofTeal), P(183.7, 0, 134, 0.12, 2.9, 3, C.roofTeal), P(180.5, 2.9, 134, 6.6, 0.12, 3.1, C.roofTeal), P(181, 0, 132.95, 4, 1.8, 0.5, C.metal, IN), P(183.2, 0, 134.6, 0.9, 0.9, 0.9, C.tyre, sh('cyl', IN)), P(180.5, 2.6, 134, 0.2, 0.25, 0.2, C.lamp, sh('sphere', IL)));
  for (let i = 0; i < 9; i++) p.add(P(179.4 + (i % 5) * 0.8, 0.25 + (i % 3) * 0.55, 133.15, 0.5, 0.3, 0.3, rng.pick(SCRAP), IG));
  for (let x = 177.8; x < 184; x += 1.3) p.add(P(x, 0.1, 135.52, 0.12, 2.7, 0.03, C.wallTeal, DG));

  // South-west: white goods in rows, the bus that has seen things, "a satellite dish", says the owner.
  for (let i = 0; i < 14; i++) {
    const x = 130 + (i % 7) * 1.7, z = 166 + Math.floor(i / 7) * 2.3, k = rng.int(0, 3);
    if (k === 0) p.add(P(x, 0, z, 0.8, 1.8, 0.75, C.trim, DT), P(x + 0.3, 1.1, z + 0.38, 0.06, 0.4, 0.03, C.metal, DG));
    else if (k === 1) p.add(P(x, 0, z, 0.75, 0.9, 0.7, C.trim, DT), P(x, 0.22, z + 0.355, 0.44, 0.44, 0.02, C.glassDark, sh('sphere', DG)));
    else if (k === 2) p.add(P(x, 0, z, 0.75, 0.95, 0.7, C.metalDark, DT), P(x, 0.95, z, 0.6, 0.03, 0.5, C.black, DG));
    else p.add(P(x, 0, z, 0.9, 0.6, 0.6, C.wood, { detail: true, breakable: true }), P(x, 0.6, z, 0.9, 0.7, 0.5, C.woodDark, DT), P(x, 0.7, z + 0.26, 0.66, 0.48, 0.02, C.metal, sh('round', DG)));
  }
  p.add(P(124, 0, 179, 0.6, 0.3, 7, C.concrete), P(124, 0.3, 179, 2.6, 2.5, 9, C.wallYellow, sh('round')), P(124, 1.6, 179, 2.66, 0.7, 8, C.glassDark, sh('round', G)), P(124, 1.2, 179, 2.64, 0.12, 9.02, C.black, G), P(124, 1.1, 183.52, 1.6, 0.7, 0.04, C.rust, G));
  p.add(P(137, 0, 182.5, 5, 1.7, 5, C.metal, sh('dome', G)), P(137, 0, 182.5, 3.9, 1.05, 3.9, C.metal), P(137, 0, 182.5, 2.5, 1.45, 2.5, C.metal), P(137, 1.6, 182.5, 0.5, 0.5, 0.5, C.lime, sh('sphere', GL)));

  // South-east, the crusher yard: feed a car in at the north end, a cube comes out on the belt. You can walk under the press. Once.
  const cx = 170, cz = 178;
  p.add(P(cx, 0, cz, 3.2, 0.4, 6.4, C.metalDark), P(cx - 1.85, 0, cz, 0.5, 2.7, 6.4, C.yellow), P(cx + 1.85, 0, cz - 0.6, 0.5, 2.7, 5.2, C.yellow), P(cx + 1.85, 1.6, cz + 2.6, 0.5, 1.1, 1.2, C.yellow));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add(P(cx + sx * 1.85, 0, cz + sz * 3.5, 0.6, 5.8, 0.6, C.metalDark));
  for (const sz of [-1, 1]) p.add(P(cx, 5.2, cz + sz * 3.5, 4.3, 0.6, 0.6, C.yellow), P(cx, 3.4, cz + sz * 1.6, 0.5, 2.1, 0.5, C.trim, sh('cyl')));
  p.add(P(cx, 5.2, cz, 0.6, 0.6, 7, C.yellow), P(cx, 2.9, cz, 3.1, 0.5, 6, C.metal), P(cx, 2.9, cz - 3.02, 3.1, 0.5, 0.03, C.yellow, G), P(cx, 0.4, cz, 1.8, 0.42, 4.2, C.red, sh('round')), P(cx, 0.82, cz - 0.3, 1.5, 0.1, 2, C.glassDark, sh('round', G)));
  for (let i = 0; i < 4; i++) p.add(P(cx - 1.2 + i * 0.8, 2.95, cz - 3.04, 0.4, 0.4, 0.03, C.black, G));
  p.add(P(175.2, 0, cz + 2.6, 6, 0.7, 1.2, C.metalDark), P(175.2, 0.7, cz + 2.6, 6, 0.04, 1, C.black, G), P(174.4, 0.74, cz + 2.6, 1.1, 1.1, 1.1, C.blue, sh('round')));
  for (let i = 0; i < 9; i++) {
    const lvl = i < 6 ? 0 : i < 8 ? 1 : 2, k = lvl === 0 ? i : lvl === 1 ? i - 6 : 0;
    p.add(P(179.3 + (lvl === 0 ? (k % 3) * 1.35 : lvl === 1 ? 0.6 + k * 1.35 : 1.3), lvl * 1.3, 179.6 + (lvl === 0 ? Math.floor(k / 3) * 1.35 : 0.65), 1.3, 1.3, 1.3, rng.pick([...CAR_COLORS, C.rust]), sh('round')));
  }
  p.add(P(176.6, 0, 172, 0.12, 2.8, 2.4, C.yellow), P(175.5, 0, 170.86, 2.3, 2.8, 0.12, C.yellow), P(175.5, 0, 173.14, 2.3, 2.8, 0.12, C.yellow), P(175.5, 2.8, 172, 2.8, 0.12, 2.8, C.metalDark), P(176.2, 0, 172, 0.5, 1, 1.6, C.metalDark, IN), P(176.2, 1, 172, 0.5, 0.3, 1.6, C.metal, sh('prismZ', IG)));
  for (let i = 0; i < 4; i++) p.add(P(176.05, 1.12, 171.4 + i * 0.4, 0.1, 0.1, 0.12, [C.red, C.lime, C.yellow, C.red][i]!, sh('sphere', IL)));
  p.wait(175.3, 172, Math.PI / 2, `${N} crusher`);
  p.add(P(163, 0, 170, 1.3, 1.1, 2, C.tangerine, sh('round')), P(163, 0, 171.2, 1.1, 2.4, 0.15, C.metalDark), P(163, 0.25, 171.8, 0.9, 0.08, 1, C.metal, DG), P(163, 1.1, 169.7, 1.1, 1.1, 0.08, C.metalDark, DG), P(163, 2.2, 170, 1.2, 0.08, 1.4, C.metalDark, DG));
  for (const [x, z] of [[145.2, 170], [157, 165.5]] as const) p.add(P(x, 0, z, 0.3, 8, 0.3, C.metalDark, sh('cyl')), P(x, 7.9, z, 1.4, 0.4, 0.6, C.lamp, sh('round', GL)));
  return p;
}

/**
 * The lake shore by West Road: the pier with its T-end, the boathouse (boat door and slipway towards the water, a small door
 * towards the pier), a strip of beach, boats, buoys and reeds. The ground dips here, so everything asks it for its height.
 */
function lakeside(rng: Rng): Part {
  const p = new Part(), lx = LAKE.x, lz = LAKE.z, gh = groundHeight, N = 'Lake';
  // Pier: planks on piles, 0.2 above the path, out to a T where people fish.
  for (let i = 0; i < 12; i++) {
    p.add(P(lx + 44 - i * 3, -0.05, lz, 3, 0.25, 3.4, C.wood));
    if (i % 2 === 0) for (const s of [-1.6, 1.6]) p.add(P(lx + 44 - i * 3, -1.8, lz + s, 0.3, 2.9, 0.3, C.woodDark, sh('cyl')));
  }
  p.add(P(lx + 9.5, -0.05, lz, 3, 0.25, 11, C.wood), ...lamp(lx + 40, lz + 3.2));
  for (const s of [-5.2, 5.2]) p.add(P(lx + 9.5, -1.8, lz + s, 0.3, 2.9, 0.3, C.woodDark, sh('cyl')));
  p.bench(lx + 10.5, lz - 3.6, 3, `${N} pier`, 0.2 - gh(lx + 10.5, lz - 3.6));
  for (const z of [lz + 3.6, lz - 0.6]) p.wait(lx + 8.6, z, -Math.PI / 2, 'Fishing spot', 0.2);
  p.add(P(lx + 9.4, 0.2, lz + 4.7, 0.4, 0.25, 0.26, C.teal, { detail: true, breakable: true }), P(lx + 9.9, 0.2, lz + 4.2, 0.3, 0.3, 0.3, C.metal, sh('cyl', DT)), P(lx + 8.2, 0.2, lz + 4.3, 0.04, 1.7, 0.04, C.woodDark, DG), P(lx + 7.5, 1.85, lz + 4.3, 1.4, 0.03, 0.03, C.woodDark, DG), P(lx + 6.8, 0.2, lz + 4.3, 0.02, 1.66, 0.02, C.trim, DG), P(lx + 6.8, -0.38, lz + 4.3, 0.16, 0.16, 0.16, C.red, sh('sphere', DG)));
  p.add(P(lx + 42.6, gh(lx + 42.6, lz + 2.4), lz + 2.4, 0.14, 1.4, 0.14, C.trim), P(lx + 42.6, gh(lx + 42.6, lz + 2.4) + 0.8, lz + 2.5, 0.6, 0.6, 0.1, C.red, sh('sphere', DG)), P(lx + 42.6, gh(lx + 42.6, lz + 2.4) + 0.95, lz + 2.52, 0.3, 0.3, 0.1, C.trim, sh('sphere', DG)));
  for (const z of [lz + 9, lz - 9]) p.bench(lx + 41.8, z, 3, `${N} shore`);
  // On the water: rowing boats, a dinghy tied to the pier, the swimming raft, buoys, reeds, ducks.
  p.add(P(lx + 14, -0.6, lz + 7, 2, 0.7, 4.4, C.red, sh('round')), P(lx + 14, 0.1, lz + 7, 1.4, 0.3, 2, C.trim, G), P(lx + 20, -0.6, lz - 6, 4.4, 0.7, 2, C.roofTeal, sh('round')), P(lx + 20, 0.1, lz - 6, 2, 0.3, 1.4, C.trim, G));
  p.add(P(lx + 26, -0.62, lz + 2.7, 3.2, 0.6, 1.5, C.wallYellow, sh('round')), P(lx + 26, -0.04, lz + 2.7, 2.6, 0.04, 1, C.wood, G), P(lx + 27.8, -0.1, lz + 2.2, 0.05, 0.3, 0.9, C.sand, DG));
  p.add(P(lx - 4, -0.55, lz + 14, 5, 0.4, 5, C.wood), P(lx - 4, -0.15, lz + 14, 0.2, 2.2, 0.2, C.metal, sh('cyl')), P(lx - 3.5, 1.5, lz + 14, 1, 0.6, 0.05, C.tangerine, G), P(lx - 1.4, -1.2, lz + 14, 0.2, 1.4, 0.8, C.metal, DG));
  for (let i = 0; i < 5; i++) p.add(P(lx + Math.cos(i * 1.4) * 22, -0.6, lz + Math.sin(i * 1.4) * 22, 0.7, 0.7, 0.7, i % 2 ? C.red : C.trim, sh('sphere')));
  for (let i = 0; i < 16; i++) {
    const a = i * 0.41 + 0.6, rr = 31 + (i % 3), x = lx + Math.cos(a) * rr, z = lz + Math.sin(a) * rr;
    p.add(P(x, gh(x, z), z, 0.3, 1.6 + (i % 2) * 0.5, 0.3, C.hedge, sh('cone', G)));
  }
  for (const [dx, dz] of [[-12, -9], [-10.6, -8.2], [6, 16], [18, 12]] as const) p.add(P(lx + dx, -0.42, lz + dz, 0.5, 0.35, 0.75, C.trim, sh('sphere', DG)), P(lx + dx, -0.16, lz + dz + 0.3, 0.26, 0.26, 0.26, C.trim, sh('sphere', DG)), P(lx + dx, -0.1, lz + dz + 0.45, 0.1, 0.06, 0.14, C.tangerine, DG));

  // Boathouse.
  const bx = lx + 36, bz = lz - 17, y0 = gh(bx, bz), F = y0 + 0.2, T = 0.25, B = `${N}: boathouse`;
  const north: Gap[] = [{ from: bx - 3, to: bx - 1, top: 2.4, bottom: 1 }, { from: bx + 1, to: bx + 3, top: 2.4, bottom: 1 }], east: Gap[] = [{ from: bz - 1, to: bz + 1, top: 2.4, bottom: 1 }];
  p.add(P(bx, y0 - 0.6, bz, 9.3, 0.8, 8.3, C.concrete), P(bx, F, bz, 8.7, 0.02, 7.7, C.floorWood, IG), P(bx, F + 3, bz, 9.3, 0.2, 8.3, C.trim), P(bx, F + 3.2, bz, 10, 1.9, 9.2, C.roofTeal, sh('prismX')));
  p.add(...wall('z', bx - 4.5, bz - 4, bz + 4, F, 3, T, C.wood, [{ from: bz - 2, to: bz + 2, top: 2.7 }]), ...wall('z', bx + 4.5, bz - 4, bz + 4, F, 3, T, C.wood, east), ...glaze('z', bx + 4.5, east, F, 1));
  p.add(...wall('x', bz + 4, bx - 4.5, bx + 4.5, F, 3, T, C.wood, [{ from: bx + 1.4, to: bx + 2.8, top: 2.4 }]), ...wall('x', bz - 4, bx - 4.5, bx + 4.5, F, 3, T, C.wood, north), ...glaze('x', bz - 4, north, F, -1));
  p.add(P(bx + 2.1, gh(bx + 2.1, bz + 4.9) - 0.3, bz + 4.9, 2, 0.4, 1.6, C.wood), ...letters(rng, bx + 2.1, F + 2.5, bz + 4.16, 1.8, C.trim, 0.26), ...lamp(bx + 5.6, bz + 5.4));
  for (let i = 0; i < 6; i++) { const x = bx - 5.2 - i * 1.2; p.add(P(x, gh(x, bz) - 0.12, bz, 1.25, 0.26, 4.2, i % 2 ? C.wood : C.woodDark)); } // slipway
  for (const s of [-1, 1]) p.add(P(bx - 4.64, F, bz + s * 2.2, 0.06, 2.7, 0.3, C.roofTeal, G));
  p.indoors = true;
  p.add(P(bx - 2.2, F, bz, 0.2, 0.7, 1.5, C.woodDark, IN), P(bx + 0.4, F, bz, 0.2, 0.7, 1.5, C.woodDark, IN), P(bx - 0.9, F + 0.7, bz, 4, 0.6, 1.4, C.red, sh('round', IN)), P(bx - 0.9, F + 1.26, bz, 3.4, 0.06, 0.9, C.wood, IG), P(bx - 1.6, F + 1.2, bz, 0.2, 0.12, 1.2, C.woodDark, IG), P(bx - 0.1, F + 1.2, bz, 0.2, 0.12, 1.2, C.woodDark, IG));
  p.add(P(bx + 3.95, F, bz - 2.4, 0.7, 0.9, 2.6, C.wood, IN), P(bx + 4.33, F + 1.3, bz - 2.4, 0.04, 0.9, 2.2, C.sand, IG), P(bx + 3.9, F + 0.9, bz - 1.4, 0.3, 0.26, 0.2, C.metalDark, IG));
  for (let i = 0; i < 3; i++) p.add(P(bx + 3.9, F + 0.9, bz - 3.4 + i * 0.5, 0.26, 0.3, 0.26, [C.red, C.trim, C.roofTeal][i]!, sh('cyl', IG)), P(bx + 4.3, F + 1.5, bz - 3.1 + i * 0.7, 0.03, 0.5, 0.12, C.metal, IG), P(bx, F + 2.56 + i * 0.13, bz - 3.82, 5 - i * 0.3, 0.06, 0.05, C.wood, IG));
  p.add(P(bx, F + 1.3, bz - 3.83, 0.7, 0.7, 0.08, C.red, sh('sphere', IG)), P(bx, F + 1.47, bz - 3.81, 0.36, 0.36, 0.08, C.wood, sh('sphere', IG)), P(bx - 2, F, bz + 3.55, 3.4, 0.46, 0.5, C.woodDark, IN));
  for (let i = 0; i < 4; i++) p.add(P(bx - 3.3 + i * 0.9, F + 1.25, bz + 3.78, 0.5, 0.65, 0.16, i % 2 ? C.yellow : C.tangerine, sh('round', IG)));
  for (const dx of [-2.7, -1.3]) p.seat(bx + dx, bz + 3.5, Math.PI, B, F + 0.46);
  p.add(P(bx + 3.6, F, bz + 1.9, 0.7, 0.22, 0.7, C.sand, sh('cyl', IN)), P(bx + 3.9, F, bz + 3.3, 0.5, 1.1, 0.5, C.metalDark, IN), P(bx + 3.9, F + 1.1, bz + 3.3, 0.4, 0.45, 0.55, C.blue, sh('round', IG)));
  p.add(P(bx - 0.9, F + 2.5, bz - 2.3, 4.2, 0.4, 0.8, C.yellow, sh('round', IG)), P(bx - 2.4, F + 2.86, bz - 2.3, 0.05, 0.14, 0.9, C.sand, IG), P(bx + 0.6, F + 2.86, bz - 2.3, 0.05, 0.14, 0.9, C.sand, IG));
  for (let i = 0; i < 3; i++) p.add(P(bx - 4.1 + i * 0.14, F, bz - 3.6 + i * 0.1, 0.04, 2.3 + i * 0.2, 0.04, C.woodDark, IG), P(bx - 3.9 + (i % 2) * 0.5, F + (i > 1 ? 0.4 : 0), bz + 2.7 - (i > 1 ? 0.2 : i * 0.5), 0.45, 0.45, 0.45, i % 2 ? C.trim : C.red, sh('sphere', IG)));
  p.add(P(bx + 1, F + 2.5, bz + 1.6, 0.3, 0.35, 0.3, C.lamp, sh('round', IL)), P(bx + 1, F + 2.85, bz + 1.6, 0.03, 0.15, 0.03, C.black, IG));
  p.indoors = false;
  // Canoes on a rack by the door.
  for (const s of [-1.5, 1.5]) p.add(P(bx - 2.2 + s, gh(bx - 2.2 + s, bz + 6.2) - 0.1, bz + 6.2, 0.12, 1.7, 1, C.woodDark));
  p.add(P(bx - 2.2, gh(bx - 2.2, bz + 6.2) + 0.45, bz + 6.2, 3.9, 0.42, 0.8, C.wallBlue, sh('round')), P(bx - 2.2, gh(bx - 2.2, bz + 6.2) + 1.05, bz + 6.2, 3.9, 0.42, 0.8, C.tangerine, sh('round')));

  // The beach: sand in patches that follow the bank, two deckchairs under a parasol, the lifeguard's chair, a castle that will not last.
  const on = (r: number, a: number): [number, number] => [lx + Math.cos(a) * r, lz + Math.sin(a) * r];
  for (const a of [0.3, 0.42, 0.54, 0.66, 0.78]) for (const r of [33.4, 36.6, 39.8]) { const [x, z] = on(r, a); p.add(P(x, gh(x, z) - 0.05, z, 4.7, 0.1, 4.9, C.sand, sh('round', G))); }
  for (const [a, color] of [[0.46, C.red], [0.56, C.blue]] as const) {
    const [x, z] = on(38.6, a), g = gh(x, z);
    p.add(...at([P(0, 0.26, 0.08, 0.56, 0.08, 0.62, color, sh('round', DT)), P(0, 0.3, -0.34, 0.56, 0.62, 0.12, color, sh('round', DT)), P(-0.3, 0, 0, 0.04, 0.5, 0.9, C.wood, DG), P(0.3, 0, 0, 0.04, 0.5, 0.9, C.wood, DG)], x, z, 3));
    p.seat(x, z, -Math.PI / 2, `${N} beach`, g + 0.34);
  }
  { const [x, z] = on(38.9, 0.51); p.put(parasol(0, 0, C.yellow, C.trim, 2.8, 2.3), x, z); }
  for (const [r, a, color] of [[35.6, 0.4, C.teal], [35, 0.62, C.pink], [36.4, 0.7, C.yellow]] as const) { const [x, z] = on(r, a); p.add(P(x, gh(x, z) + 0.04, z, 1.8, 0.03, 0.9, color, sh('round', DG)), P(x, gh(x, z) + 0.045, z, 1.8, 0.03, 0.2, C.trim, DG)); }
  { const [x, z] = on(34.2, 0.5), g = gh(x, z); p.add(P(x, g, z, 0.9, 0.3, 0.9, C.sand, sh('cyl', DT)), P(x, g + 0.3, z, 0.5, 0.45, 0.5, C.sand, sh('cone', DG)), P(x + 0.5, g, z + 0.3, 0.3, 0.4, 0.3, C.sand, sh('cone', DG)), P(x - 0.6, g, z - 0.2, 0.24, 0.26, 0.24, C.red, sh('cyl', DG)), P(x + 1.6, g, z - 0.8, 0.5, 0.5, 0.5, C.trim, sh('sphere', { detail: true, breakable: true })), P(x + 1.6, g + 0.19, z - 0.8, 0.51, 0.12, 0.51, C.red, sh('sphere', DG))); }
  { const [x, z] = on(35, 0.82); p.add(...at([P(-0.45, 0, 0, 0.1, 1.75, 1, C.trim), P(0.45, 0, 0, 0.1, 1.75, 1, C.trim), P(0, 1.7, 0, 1.1, 0.1, 1.1, C.trim), P(0, 1.8, 0.45, 1, 0.7, 0.1, C.red), P(0, 2.5, 0.45, 0.06, 1, 0.06, C.metal, G), P(0.3, 3.1, 0.45, 0.6, 0.4, 0.04, C.red, G)], x, z, 1)); for (let i = 0; i < 4; i++) p.add(P(x + 0.56, gh(x, z) + 0.35 + i * 0.4, z, 0.06, 0.05, 0.8, C.trim, DG)); }
  { const [x, z] = on(40.6, 0.25); p.put(roadSign(2), x, z, 1); }
  for (const a of [0.36, 0.6]) { const [x, z] = on(32.6, a); p.wait(x, z, Math.atan2(-Math.cos(a), -Math.sin(a)), `${N} shore`, gh(x, z)); }
  return p;
}

/**
 * The crash site in the woods: a pod that came in low from the east, ploughed a furrow and stopped. You can climb in through the
 * hatch it lost. Somebody official has taped it off and set up a tent; the aliens hang about regardless.
 */
function crashSite(rng: Rng): Part {
  const p = new Part(), fx = -160, fz = 130, F = 0.25, N = 'Crash site';
  const A = (dx: number, y: number, dz: number, w: number, h: number, d: number, color: number, extra: X = {}): Block => P(fx + dx, y, fz + dz, w, h, d, color, extra);
  p.add(box(fx, 0.03, fz, 26, 0.06, 26, C.woodDark, sh('cyl', G)), box(fx + 17, 0.035, fz, 20, 0.05, 4.4, C.woodDark, sh('round', G)), box(fx + 30, 0.035, fz, 8, 0.05, 3, C.woodDark, sh('round', G)));
  // Hull.
  p.add(A(0, 0, 0, 7, F, 5.4, C.metalDark), A(0, F, 0, 6.2, 0.02, 4.6, K.night, IG), A(0, F + 2.8, 0, 7, 0.25, 5.4, C.metal), A(0, F + 3.05, 0, 5.6, 1.6, 4.4, C.metal, sh('dome')), A(0.4, F + 3.9, 0.3, 2.2, 1.3, 2.2, C.pink, sh('sphere', GL)));
  p.add(...wall('x', fz - 2.5, fx - 3.3, fx + 3.3, F, 2.8, 0.3, C.metal), ...wall('x', fz + 2.5, fx - 3.3, fx + 3.3, F, 2.8, 0.3, C.metal, [{ from: fx - 0.2, to: fx + 1.6, top: 2.4 }]));
  p.add(...wall('z', fx - 3.3, fz - 2.5, fz + 2.5, F, 2.8, 0.3, C.metal), ...wall('z', fx + 3.3, fz - 2.5, fz + 2.5, F, 2.8, 0.3, C.metal, [{ from: fz - 0.6, to: fz + 0.6, top: 2.2, bottom: 1.1 }]));
  p.add(A(-4.4, 0.2, 0, 2.2, 2.3, 3.6, C.metal, sh('round')), A(-5.7, 0.5, 0, 1, 1.4, 2, C.metalDark, sh('round')), A(-6.3, 0.9, 0, 0.5, 0.7, 0.9, C.pink, sh('sphere', GL)), A(0.7, 0, 3.9, 1.8, 0.14, 2.4, C.metal, sh('round')));
  for (const s of [-1, 1]) p.add(A(2.4, F + 3.05, s * 1.9, 1.8, 1.4, 0.2, C.red, sh('prismZ', G)), A(3.95, 0.5, s * 1.5, 1, 1.3, 1.3, C.metalDark, sh('round')), A(4.47, 0.75, s * 1.5, 0.06, 0.8, 0.8, C.pink, sh('sphere', GL)), A(s * 2.2, F + 1.4, s * 2.66, 1.6, 0.08, 0.03, C.pink, GL), A(-1.5, 0.3, s * 2.9, 0.5, 0.9, 0.5, C.metalDark, sh('round')));
  p.add(A(0, F + 2.2, -2.66, 5.6, 0.1, 0.03, C.roofTeal, G), A(-2, F + 0.5, 2.66, 2.4, 0.1, 0.03, C.roofTeal, G), A(-3.46, F + 1.3, 0, 0.03, 0.5, 2.6, C.glassDark, G));
  p.indoors = true;
  p.add(A(-2.75, F, 0, 0.7, 0.95, 3.4, C.metalDark, IN), A(-2.85, F + 0.95, 0, 0.5, 0.4, 3.2, C.metal, sh('prismZ', IG)), A(0, F + 2.74, 0, 1.6, 0.05, 0.3, C.pink, IL));
  for (let i = 0; i < 3; i++) p.add(A(-3.12, F + 1.5, -1.1 + i * 1.1, 0.04, 0.6, 0.8, [C.portal, C.pink, C.lime][i]!, IL), A(-2.6, F + 0.97, -1.2 + i * 1.2, 0.2, 0.06, 0.5, [C.lime, C.portal, C.pink][i]!, IL));
  p.add(A(-1.7, F, 0, 0.8, 0.5, 0.8, C.violet, sh('round', IN)), A(-1.2, F, 0, 0.25, 1.4, 0.8, C.violet, sh('round', IN)));
  p.seat(fx - 1.75, fz, -Math.PI / 2, 'Crash pod', F + 0.5);
  p.add(A(2.3, F, -1.3, 1.1, 0.5, 1.1, C.metalDark, sh('cyl', IN)), A(2.3, F + 0.6, -1.3, 0.9, 0.9, 0.9, C.pink, sh('sphere', IL)), A(2.3, F + 1.6, -1.3, 1.1, 0.12, 1.1, C.metalDark, sh('cyl', IG)));
  for (const dx of [-0.6, 0.6]) p.add(A(dx, F, -1.9, 0.75, 2.2, 0.75, C.lime, sh('cyl', { inside: true, glow: true })), A(dx, F, -1.9, 0.85, 0.2, 0.85, C.metalDark, sh('cyl', IG)), A(dx, F + 2.2, -1.9, 0.85, 0.3, 0.85, C.metalDark, sh('cyl', IG)));
  p.add(A(1, F + 0.02, 0.6, 2.4, 0.02, 0.06, C.lime, IL), A(2.2, F + 0.02, 0.1, 0.06, 0.02, 1.9, C.lime, IL), A(-0.4, F + 0.02, 1.2, 0.06, 0.02, 1.4, C.pink, IL), A(2.5, F, 1.5, 0.7, 0.5, 0.7, C.metal, { inside: true, breakable: true }));
  p.indoors = false;
  // What it shed on the way in, and what it did to the trees.
  p.add(A(-5, 0, 3.8, 2.6, 0.4, 1.2, C.metalDark, DT), A(4.5, 0, -5, 1.4, 1.9, 0.4, C.metalDark), A(-3, 0, -6, 0.9, 0.9, 0.9, C.lime, sh('sphere', { glow: true })), A(22, 0, 1.6, 1.6, 0.5, 0.9, C.metal, sh('round', DT)), A(27, 0, -1.2, 1, 0.7, 0.3, C.metalDark, DT));
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7, rr = 13.5 + (i % 3) * 1.5, dx = Math.cos(a) * rr, dz = Math.sin(a) * rr;
    if (!(dx > 11 && dx < 21 && dz > 0 && dz < 13) && Math.abs(dz) > 2.6) p.add(A(dx, 0, dz, 0.6, 0.5 + (i % 3) * 0.6, 0.6, C.black, sh('cyl')));
    if (i % 3 === 0) p.add(box(fx + Math.cos(a + 0.3) * 8, 0.07, fz + Math.sin(a + 0.3) * 8, 2.2, 0.03, 1.6, C.lime, sh('cyl', GL)));
  }
  // The cordon: tape on posts, with a way in on the south side and where the furrow runs.
  const tape = (axis: 'x' | 'z', line: number, a: number, b: number): void => {
    p.add(strip(axis, (a + b) / 2, line, 0.82, b - a, 0.03, 0.1, C.yellow, DG));
    for (let i = 0, n = Math.max(1, Math.round((b - a) / 4.8)); i <= n; i++) p.add(strip(axis, a + ((b - a) * i) / n, line, 0.48, 0.14, 0.14, 0.96, C.tangerine, sh('cyl', DT)));
  };
  tape('x', fz - 9.5, fx - 9.5, fx + 9.5); tape('z', fx - 9.5, fz - 9.5, fz + 9.5); tape('z', fx + 9.5, fz - 9.5, fz - 2.8); tape('z', fx + 9.5, fz + 2.8, fz + 9.5); tape('x', fz + 9.5, fx - 9.5, fx - 2); tape('x', fz + 9.5, fx + 3.4, fx + 9.5);
  p.wait(fx - 4.5, fz + 10.7, Math.PI, N); p.wait(fx + 6.2, fz + 10.9, Math.PI, N); p.wait(fx + 10.9, fz - 5.5, -Math.PI / 2, N); p.wait(fx - 10.8, fz - 3, Math.PI / 2, N);
  // The research camp: a canopy, a table of samples, lights on stands, a generator, the van.
  for (const sx of [-1.9, 1.9]) for (const sz of [-1.9, 1.9]) p.add(A(15 + sx, 0, 9 + sz, 0.12, 2.5, 0.12, C.metal, sh('cyl', DT)));
  p.add(A(15, 2.5, 9, 4.4, 0.7, 4.4, K.canvas, sh('prismX', G)), A(15, 2.42, 9, 4.3, 0.1, 4.3, C.roofTeal, G), A(15, 0, 9.7, 2.2, 0.74, 0.8, C.trim, DT), A(14.5, 0.74, 9.7, 0.4, 0.03, 0.3, C.metalDark, DG), A(14.5, 0.76, 9.86, 0.4, 0.28, 0.03, C.portal, DL), A(16, 0.74, 9.6, 0.2, 0.3, 0.2, C.metalDark, DG));
  for (let i = 0; i < 3; i++) p.add(A(15.2 + i * 0.26, 0.74, 9.9, 0.14, 0.22, 0.14, [C.lime, C.pink, C.lime][i]!, sh('cyl', DL)));
  p.chair(fx + 14.4, fz + 8.7, 0, 'Research camp', 0, C.teal, DT); p.chair(fx + 15.7, fz + 8.7, 0, 'Research camp', 0, C.tangerine, DT);
  p.add(A(12.9, 0, 10.9, 0.9, 0.7, 0.9, C.wood, { detail: true, breakable: true }), A(13, 0.7, 10.9, 0.6, 0.5, 0.6, C.wood, { detail: true, breakable: true }), A(17.7, 0, 11.3, 1.2, 0.8, 0.7, C.red, sh('round', DT)), A(17.3, 0.8, 11.3, 0.2, 0.25, 0.2, C.metalDark, sh('cyl', DG)), A(13.4, 0.02, 11.9, 8.6, 0.03, 0.08, C.black, DG));
  for (const [dx, dz] of [[9.2, 7.2], [-7.2, 10.6]] as const) p.add(A(dx, 0, dz, 0.1, 2.2, 0.1, C.metalDark, sh('cyl', DT)), A(dx, 0, dz, 0.7, 0.06, 0.7, C.metalDark, sh('cyl', DG)), A(dx - Math.sign(dx) * 0.1, 2.1, dz - 0.1, 0.7, 0.45, 0.22, C.lamp, DL));
  p.put(car(C.trim, true, 4), fx + 19.6, fz + 6.5, 2);
  p.add(A(19.6, 2, 7.2, 1.2, 0.9, 1.2, C.metal, sh('sphere', G)), A(19.6, 1.9, 7.2, 0.1, 0.5, 0.1, C.metalDark, G), A(19.6, 1.1, 4.22, 1.2, 0.3, 0.03, C.roofTeal, G));
  p.put(cone(), fx + 12, fz + 5.2); p.put(cone(), fx + 10.6, fz + 2.9);
  for (let i = 0; i < 7; i++) p.add(A(rng.range(10.5, 33), 0, rng.range(-2.6, 2.6), rng.range(0.3, 0.9), rng.range(0.1, 0.3), rng.range(0.3, 0.9), rng.pick([C.metal, C.metalDark, C.black]), DG)); // bits along the furrow
  return p;
}

/**
 * The observatory on the hill: a tall hall under the dome with the big telescope on its pier, the control desk, racks, a star
 * chart. The dome cannot be seen from inside (nothing can), so the hall has a night-sky ceiling with the slit drawn on it.
 * Outside: the lookout over the town with benches and viewers, and whatever lines the road up.
 */
function observatory(rng: Rng): Part {
  const p = new Part(), cx = HILL.x, cz = HILL.z, oy = groundHeight(cx, cz), F = 0.2, h = 5.6, N = 'Observatory';
  const O = (dx: number, y: number, dz: number, w: number, hh: number, d: number, color: number, extra: X = {}): Block => P(cx + dx, oy + y, cz + dz, w, hh, d, color, extra);
  p.add(O(0, 0, 0, 14.4, F, 14.4, C.concrete), O(0, F, 0, 13.6, 0.02, 13.6, C.floorTile, IG), O(0, F + h, 0, 14.4, 0.3, 14.4, K.night), O(0, F + h + 0.3, 0, 15, 0.5, 15, C.trim), O(0, F + h + 0.8, 0, 13.6, 0.5, 13.6, C.metal, sh('cyl')));
  p.add(O(0, F + h + 1.3, 0, 12.6, 6, 12.6, C.wallTeal, sh('dome')), O(0, F + h + 1.3, 0.6, 1.7, 6.1, 11.6, C.glassDark, sh('dome', G)), O(0, F + h + 6.6, 3, 1.3, 2.2, 1.3, C.metalDark, sh('cyl')), O(6.5, F + h + 0.8, -6.5, 0.1, 2.6, 0.1, C.metal, G), O(6.5, F + h + 3.3, -6.5, 0.9, 0.12, 0.12, C.metalDark, G), O(6.5, F + h + 3.3, -6.5, 0.12, 0.12, 0.9, C.metalDark, G));
  p.add(...wall('x', cz + 7, cx - 7, cx + 7, oy + F, h, 0.3, C.trim, [{ from: cx - 1.1, to: cx + 1.1, top: 2.6 }]), ...wall('x', cz - 7, cx - 7, cx + 7, oy + F, h, 0.3, C.trim), ...wall('z', cx - 7, cz - 7, cz + 7, oy + F, h, 0.3, C.trim), ...wall('z', cx + 7, cz - 7, cz + 7, oy + F, h, 0.3, C.trim));
  p.add(O(0, 0, 8.1, 3.6, 0.1, 2, C.sidewalk), O(0, F + 2.75, 7.6, 3.4, 0.2, 1.2, C.wallTeal), ...letters(rng, cx, oy + F + 3.4, cz + 7.18, 5.5, C.lamp, 0.42));
  for (const [dx, dz, w, d] of [[0, 7.17, 14.4, 0.04], [0, -7.17, 14.4, 0.04], [7.17, 0, 0.04, 14.4], [-7.17, 0, 0.04, 14.4]] as const) p.add(O(dx, F + 4.4, dz, w, 0.5, d, C.wallTeal, G));
  p.indoors = true;
  // Night-sky ceiling and the slit.
  p.add(O(0, F + h - 0.04, -1.2, 1.4, 0.03, 9.6, K.sky, IL), O(0, F + 0.012, 0, 5.2, 0.02, 5.2, K.night, sh('cyl', IG)), O(0, F + 0.016, 0, 4.8, 0.02, 4.8, C.floorTile, sh('cyl', IG)));
  for (let i = 0; i < 22; i++) { const dx = rng.range(-6.4, 6.4), s = rng.range(0.08, 0.2); if (Math.abs(dx) > 1) p.add(O(dx, F + h - 0.03, rng.range(-6.4, 6.4), s, 0.02, s, rng.pick([C.lamp, C.trim, K.sky]), IL)); }
  // The telescope: pier, fork, a tube that climbs away from the door towards the slit, eyepiece at head height.
  p.add(...drum(cx, oy + F, cz, 2.4, 0.9, C.metalDark, IN), O(-1.02, F + 0.9, 0, 0.36, 2.4, 0.9, C.metal, IN), O(1.02, F + 0.9, 0, 0.36, 2.4, 0.9, C.metal, IN), O(0, F + 2.85, 0, 2.4, 0.3, 0.3, C.metalDark, IG));
  for (let i = 0; i < 9; i++) p.add(O(0, F + 1.42 + i * 0.33, 2.2 - i * 0.55, 1.15, 1.15, 0.9, C.trim, sh('round', IN)));
  for (const i of [1, 7]) p.add(O(0, F + 1.39 + i * 0.33, 2.2 - i * 0.55, 1.22, 1.22, 0.3, C.wallTeal, sh('round', IG)));
  p.add(O(0, F + 4.0, -2.7, 1.3, 1.25, 0.24, C.wallTeal, sh('round', IG)), O(0, F + 4.22, -2.84, 0.8, 0.8, 0.05, K.sky, sh('sphere', IL)), O(0, F + 1.72, 2.86, 0.34, 0.34, 0.36, C.metalDark, sh('round', IG)), O(0, F + 1.5, 3, 0.16, 0.36, 0.16, C.black, sh('cyl', IG)), O(0.74, F + 2.95, 0.5, 0.24, 0.24, 2.2, C.metalDark, sh('round', IG)));
  p.add(O(0, F, 3.6, 1.3, 0.4, 0.8, C.wood, IN));
  p.wait(cx, cz + 4.4, Math.PI, `${N} telescope`, oy + F);
  // Control desk along the west wall, racks at the back, chart and books on the east wall, an orrery, the projector.
  p.add(O(-6.2, F, 0, 0.9, 0.8, 5, C.metalDark, IN), O(-6.4, F + 0.8, 0, 0.5, 0.4, 4.8, C.metal, sh('prismZ', IG)));
  for (let i = 0; i < 4; i++) p.add(O(-6.8, F + 1.5, -1.8 + i * 1.2, 0.05, 0.7, 1, [C.portal, K.sky, C.lime, C.pink][i]!, IL), O(-6.05, F + 0.81, -1.8 + i * 1.2, 0.3, 0.03, 0.6, C.black, IG), O(-6.78, F + 1.6 + (i % 2) * 0.2, -1.8 + i * 1.2, 0.03, 0.06, 0.6, C.black, IG));
  p.chair(cx - 5.2, cz - 1.2, 3, `${N} desk`, F, C.teal); p.chair(cx - 5.2, cz + 1.2, 3, `${N} desk`, F, C.teal);
  for (const dx of [-4.7, -3.7, 3.7, 4.7]) { p.add(O(dx, F, -6.45, 0.9, 2.1, 0.7, K.night, IN)); for (let i = 0; i < 4; i++) p.add(O(dx - 0.25 + (i % 2) * 0.5, F + 0.6 + Math.floor(i / 2) * 0.7, -6.09, 0.12, 0.08, 0.02, rng.pick([C.lime, C.red, C.portal, C.yellow]), IL)); }
  p.add(O(6.82, F + 1.1, 1.8, 0.05, 2.6, 4.2, K.night, IG), O(6.84, F + 1, 1.8, 0.03, 2.8, 4.4, C.woodDark, IG));
  for (let i = 0; i < 12; i++) p.add(O(6.78, F + 1.3 + rng.range(0, 2.2), rng.range(0, 3.6), 0.02, 0.1, 0.1, rng.pick([C.lamp, C.trim, K.sky]), IL));
  p.add(O(6.78, F + 2.1, 1.2, 0.02, 0.03, 1.4, C.lamp, IL), O(6.78, F + 2.1, 2.3, 0.02, 0.9, 0.03, C.lamp, IL));
  p.put(shelves(rng, 3, 2, BOOKS), cx + 6.62, cz - 3.6, 3, F);
  p.add(O(4.4, F, 4.4, 0.8, 0.9, 0.8, C.wood, sh('cyl', IN)), O(4.4, F + 1.05, 4.4, 0.4, 0.4, 0.4, C.yellow, sh('sphere', IL)), O(4.4, F + 1.22, 4.4, 1.7, 0.03, 1.7, C.metal, sh('cyl', IG)), O(5.1, F + 1.15, 4.4, 0.18, 0.18, 0.18, C.blue, sh('sphere', IG)), O(4, F + 1.15, 5, 0.14, 0.14, 0.14, C.red, sh('sphere', IG)), O(4.3, F + 1.14, 3.7, 0.24, 0.24, 0.24, C.tangerine, sh('sphere', IG)));
  p.add(O(-4.4, F, 4.8, 1, 0.9, 1, C.metalDark, sh('cyl', IN)), O(-4.4, F + 0.9, 4.8, 0.9, 0.9, 0.9, C.violet, sh('sphere', IL)));
  for (const s of [-1, 1]) p.add(O(s * 3.4, F + 2.5, 6.8, 0.6, 0.28, 0.08, C.lamp, IL), O(s * 6.8, F + 3.2, -4, 0.08, 0.28, 0.6, C.lamp, IL));
  p.bench(cx + 4.4, cz + 6.4, 2, N, F);
  p.indoors = false;
  // The lookout on the west rim: a rail, two benches, two viewers that take coins and show you your own street.
  p.add(O(-14.6, 0.92, 0, 0.1, 0.08, 14, C.metalDark), O(-14.6, 0.48, 0, 0.07, 0.07, 14, C.metalDark));
  for (let dz = -7; dz <= 7; dz += 2.8) p.add(O(-14.6, 0, dz, 0.1, 1, 0.1, C.metalDark, DG));
  p.bench(cx - 12.2, cz - 3.4, 3, 'Lookout'); p.bench(cx - 12.2, cz + 3.4, 3, 'Lookout');
  for (const dz of [-0.9, 0.9]) { p.add(O(-13.9, 0, dz, 0.16, 1.2, 0.16, C.metalDark, sh('cyl')), O(-13.95, 1.2, dz, 0.55, 0.4, 0.34, C.metal, sh('round', DG)), O(-14.24, 1.32, dz, 0.04, 0.16, 0.2, C.black, DG)); p.wait(cx - 13.25, cz + dz, -Math.PI / 2, 'Lookout', oy); }
  p.add(O(-10.6, 0, -6.4, 0.1, 1.1, 0.1, C.woodDark, DT), O(-10.6, 0, -5, 0.1, 1.1, 0.1, C.woodDark, DT), O(-10.6, 0.8, -5.7, 0.08, 0.9, 1.7, C.wood, DT), O(-10.55, 0.9, -5.7, 0.02, 0.7, 1.5, C.trim, DG));
  p.picnic(cx + 10.6, cz - 2.5, 1, 'Lookout');
  p.add(O(10.6, 0, 3.6, 0.2, 1.5, 0.2, C.metalDark, sh('cyl')), O(10.6, 1.2, 3.6, 2.2, 2.2, 0.6, C.trim, sh('sphere', G)), ...lamp(cx - 3.4, cz + 8.4), ...lamp(cx + 3.4, cz + 8.4));
  p.put(small(bin(2)), cx + 5.2, cz + 7.9); p.put(car(C.wallSage, true, 2), cx + 7.6, cz + 12.6, 1);
  // Up the road: reflector posts, lamps, a billboard, and the old radio dish the town is named for, toppled on the slope.
  for (let z = -62; z > cz + 20; z -= 10) for (const s of [-1, 1]) {
    const g = groundHeight(cx + s * 5.3, z);
    p.add(P(cx + s * 5.3, g, z, 0.22, 0.9, 0.22, C.trim, sh('cyl', DG)), P(cx + s * 5.3, g + 0.9, z, 0.26, 0.18, 0.26, C.red, sh('cyl', DL)));
    if (z % 20 === -2 && s < 0) p.add(...lamp(cx - 6, z - 4));
  }
  p.put(billboard(1), 161, -64); // "TOMORROW: PROBABLY."
  const dx = 118, dz = -112, dy = groundHeight(dx, dz);
  p.add(...drum(dx, dy - 1, dz, 13, 3.4, C.metal), ...drum(dx, dy + 2.4, dz, 9, 1, C.trim), P(dx, dy + 3.2, dz, 0.5, 5, 0.5, C.red, sh('cyl')), P(dx, dy + 8.2, dz, 1, 1, 1, C.red, sh('sphere', GL)));
  return p;
}

/** The park north of Lake Road: bandstand at the crossing of the paths, duck pond with its bridge, playground, the ball of twine. */
function park(rng: Rng): Part {
  const p = new Part(), N = 'Park';
  p.add(box(8.5, 0.03, -121, 72, 0.05, 2.4, C.sand, G), box(-5, 0.03, -121, 2.4, 0.05, 56, C.sand, G), box(-5, 0.035, -121, 14, 0.06, 14, C.sand, sh('cyl', G)));
  // Hedge along the road with a gateway where the path comes in.
  p.add(P(-17.7, 0, -93.2, 20.6, 1, 0.9, C.hedge, sh('round')), P(21.1, 0, -93.2, 47.8, 1, 0.9, C.hedge, sh('round')), P(-7, 0, -93.2, 0.7, 2.3, 0.7, C.stone), P(-3, 0, -93.2, 0.7, 2.3, 0.7, C.stone), P(-7, 2.3, -93.2, 0.9, 0.15, 0.9, C.trim, G), P(-3, 2.3, -93.2, 0.9, 0.15, 0.9, C.trim, G));
  p.add(P(-5, 2.6, -93.2, 4.6, 0.36, 0.2, C.roofTeal, G), ...letters(rng, -5, 2.68, -93.08, 3.6, C.trim, 0.2), P(-9.2, 0, -95.4, 3.6, 0.26, 1.5, C.stone, sh('round')), P(-0.8, 0, -95.4, 3.6, 0.26, 1.5, C.stone, sh('round')));
  for (const cx of [-9.2, -0.8]) for (let i = 0; i < 6; i++) p.add(P(cx - 1.3 + i * 0.52, 0.2, -95.4 + (i % 2 ? 0.25 : -0.25), 0.4, 0.4, 0.4, BRIGHT[(i * 3 + (cx > -5 ? 1 : 0)) % 8]!, sh('sphere', DG)));
  // Bandstand: two round steps up to the deck, eight posts, a pointed roof; chairs set out for a band that is on a break.
  p.add(...drum(-5, 0, -121, 9.4, 0.3, C.stone), ...drum(-5, 0.3, -121, 8.2, 0.4, C.wood), P(-5, 3.7, -121, 8.8, 0.35, 8.8, C.trim, sh('cyl', G)), P(-5, 4.05, -121, 9.4, 2.6, 9.4, C.roofTeal, sh('cone', G)), P(-5, 6.5, -121, 0.5, 0.5, 0.5, C.yellow, sh('sphere', GL)));
  for (let i = 0; i < 8; i++) p.add(P(-5 + Math.cos((i * Math.PI) / 4 + 0.39) * 3.7, 0.7, -121 + Math.sin((i * Math.PI) / 4 + 0.39) * 3.7, 0.24, 3, 0.24, C.trim, sh('cyl')));
  for (const [dx, dz] of [[-1.7, -0.9], [0, -1.5], [1.7, -0.9]] as const) {
    p.chair(-5 + dx, -121 + dz, 0, 'Bandstand', 0.7, C.trim, DT);
    p.add(P(-5 + dx, 0.7, -121 + dz + 0.75, 0.04, 1, 0.04, C.black, DG), P(-5 + dx, 1.6, -121 + dz + 0.75, 0.44, 0.3, 0.03, C.black, DG), P(-5 + dx, 1.64, -121 + dz + 0.77, 0.36, 0.22, 0.02, C.trim, DG));
  }
  p.add(P(-2.7, 0.7, -120, 0.5, 0.9, 0.9, C.trim, sh('sphere', DT)), P(-2.7, 0.85, -120, 0.52, 0.6, 0.6, C.red, sh('sphere', DG)), P(-7.3, 0.7, -120.2, 0.3, 0.5, 0.5, C.yellow, sh('sphere', DG)), P(-7.3, 1.1, -120.2, 0.1, 0.5, 0.1, C.yellow, sh('cyl', DG)));
  p.wait(-5, -114.8, Math.PI, 'Bandstand'); p.wait(-3.4, -114.4, Math.PI, 'Bandstand');
  // Duck pond: ankle deep, a stone rim, a bridge with rails across the middle.
  p.add(box(26, 0.03, -106, 18, 0.05, 12.5, C.sand, sh('cyl', G)), box(26, 0.06, -106, 16, 0.06, 10.5, C.water, sh('cyl', G)), P(26, 0, -106, 1.8, 0.3, 12.8, C.wood), P(25.15, 0.3, -106, 0.1, 0.85, 12.8, C.woodDark), P(26.85, 0.3, -106, 0.1, 0.85, 12.8, C.woodDark));
  for (let i = 0; i < 18; i++) { const a = (i * Math.PI) / 9 + 0.17, x = 26 + Math.cos(a) * 8.35, z = -106 + Math.sin(a) * 5.6; if (Math.abs(x - 26) > 1.5) p.add(P(x, 0, z, 1.1, 0.2, 0.9, i % 2 ? C.stone : C.concrete, sh('round', DT))); }
  for (const [x, z, k] of [[20, -104, 1], [31, -108, 1], [22, -109, 1], [32, -103, 1], [29.5, -105.5, 1]] as const) p.add(k ? P(x, 0.09, z, 1, 0.03, 1, C.leaf, sh('cyl', DG)) : P(x, 0.1, z, 0.5, 0.35, 0.75, C.trim, sh('sphere', DG)), k ? P(x, 0.1, z, 0.3, 0.25, 0.3, C.pink, sh('sphere', DG)) : P(x, 0.35, z + 0.3, 0.26, 0.26, 0.26, C.trim, sh('sphere', DG)));
  p.add(P(21.6, 0.09, -106.8, 1, 0.5, 1, C.wood, DT), P(21.6, 0.59, -106.8, 1.3, 0.5, 1.3, C.roofRed, sh('prismX', DG)), P(21.6, 0.2, -106.29, 0.3, 0.3, 0.02, C.black, sh('dome', DG)));
  p.wait(26, -98.6, Math.PI, 'Duck pond'); p.wait(22.4, -98.4, Math.PI * 0.9, 'Duck pond'); p.wait(26, -106, Math.PI / 2, 'Duck pond', 0.3);
  // Playground: swings, a slide you can climb and walk down, a roundabout, a seesaw, two things on springs.
  p.add(box(28, 0.03, -138, 12, 0.05, 9, C.sand, sh('round', G)), P(23.9, 0, -140, 0.16, 2.4, 0.9, C.red), P(27.1, 0, -140, 0.16, 2.4, 0.9, C.red), P(25.5, 2.4, -140, 3.4, 0.14, 0.14, C.red, G));
  for (const x of [24.9, 26.1]) { p.add(P(x, 0.5, -140, 0.5, 0.06, 0.3, C.black, DT), P(x - 0.22, 0.56, -140, 0.03, 1.84, 0.03, C.metal, DG), P(x + 0.22, 0.56, -140, 0.03, 1.84, 0.03, C.metal, DG)); p.seat(x, -140, 0, `${N} swing`, 0.56); }
  p.add(P(31, 0, -140.2, 1.4, 1.3, 1.4, C.blue), P(29.55, 0, -140.2, 0.5, 0.43, 1.2, C.blue), P(30.05, 0, -140.2, 0.5, 0.87, 1.2, C.blue), P(31, 3, -140.2, 1.7, 0.7, 1.7, C.red, sh('prismX', G)));
  for (const sx of [-0.62, 0.62]) for (const sz of [-0.62, 0.62]) p.add(P(31 + sx, 1.3, -140.2 + sz, 0.08, 1.7, 0.08, C.yellow, DG));
  for (let i = 0; i < 3; i++) p.add(P(31, 0.86 - i * 0.38, -139.05 + i * 0.9, 1, 0.16, 1, C.yellow, sh('round')), P(31, 0, -139.05 + i * 0.9, 0.12, 0.86 - i * 0.38, 0.12, C.metal, DG));
  p.add(P(27, 0, -135.5, 2.2, 0.3, 2.2, C.tangerine, sh('cyl')), P(27, 0.3, -135.5, 0.2, 0.75, 0.2, C.metal, sh('cyl')), P(27, 1, -135.5, 1.6, 0.05, 0.05, C.metal, DG), P(27, 1, -135.5, 0.05, 0.05, 1.6, C.metal, DG));
  p.add(P(23.5, 0, -136, 0.3, 0.45, 0.5, C.metalDark, DT), P(23.5, 0.45, -136, 0.3, 0.08, 3, C.teal, DT), P(23.5, 0.53, -137.2, 0.36, 0.3, 0.04, C.metal, DG), P(23.5, 0.53, -134.8, 0.36, 0.3, 0.04, C.metal, DG));
  p.seat(23.5, -137.35, 0, `${N} seesaw`, 0.53); p.seat(23.5, -134.65, Math.PI, `${N} seesaw`, 0.53);
  for (const [x, color] of [[32.2, C.pink], [33.4, C.lime]] as const) p.add(P(x, 0, -135.2, 0.22, 0.4, 0.22, C.metal, sh('cyl', DG)), P(x, 0.4, -135.2, 0.4, 0.45, 0.9, color, sh('round', DT)), P(x, 0.75, -134.9, 0.3, 0.32, 0.34, color, sh('sphere', DG)));
  p.put(small(bin(2)), 21.4, -136.8);
  // The region's fourth-largest ball of twine, under its own roof, behind its own rope.
  p.add(P(-18, 0, -104, 2.4, 0.8, 2.4, C.stone), P(-18, 0.8, -104, 2.6, 2.6, 2.6, C.sand, sh('sphere', G)), P(-18, 1.35, -104, 1.5, 1.5, 1.5, C.sand), P(-18, 1.7, -104, 2.64, 0.12, 2.64, C.wood, sh('cyl', G)), P(-18, 2.4, -104, 2.5, 0.1, 2.5, C.wood, sh('cyl', G)), P(-18, 3.8, -104, 3.6, 0.25, 3.6, C.roofRed, sh('round', G)));
  for (const sx of [-1.5, 1.5]) for (const sz of [-1.5, 1.5]) p.add(P(-18 + sx, 0, -104 + sz, 0.16, 3.8, 0.16, C.trim));
  p.add(P(-18, 0, -101.9, 0.08, 0.8, 0.08, C.metalDark, DG), P(-18, 0.7, -101.9, 0.8, 0.5, 0.06, C.metalDark, DT), P(-18, 0.76, -101.86, 0.66, 0.36, 0.02, C.yellow, DG));
  p.wait(-18, -100.8, Math.PI, 'Ball of twine'); p.wait(-16.4, -100.6, Math.PI, 'Ball of twine');
  // Benches, tables, chess, a fountain to drink from, lamps and the trees that were here first.
  p.picnic(-18, -138, 0, N); p.picnic(-12, -141.5, 0, N); p.picnic(-20, -131, 1, N);
  p.bench(3, -118.6, 2, N); p.bench(-13, -118.6, 2, N); p.bench(16, -113, 1, N); p.bench(36, -112, 3, N); p.bench(20, -134, 1, N); p.bench(35.4, -137.5, 3, N); p.bench(-7.4, -103, 1, N); p.bench(12, -123.4, 0, N);
  for (const x of [7, 10]) {
    p.add(P(x, 0, -127.6, 0.3, 0.7, 0.3, C.stone, DT), P(x, 0.7, -127.6, 0.9, 0.08, 0.9, C.stone, DT), P(x, 0.78, -127.6, 0.6, 0.01, 0.6, C.black, DG), P(x - 0.15, 0.785, -127.75, 0.3, 0.01, 0.3, C.trim, DG), P(x + 0.15, 0.785, -127.45, 0.3, 0.01, 0.3, C.trim, DG));
    for (const s of [-1, 1]) { p.add(...stool(x, -127.6 + s * 0.85, C.stone)); p.seat(x, -127.6 + s * 0.85, s < 0 ? 0 : Math.PI, `${N} chess`, 0.48); }
  }
  p.add(P(-2.6, 0, -111.5, 0.5, 0.95, 0.5, C.stone, sh('cyl')), P(-2.6, 0.95, -111.5, 0.6, 0.08, 0.6, C.metal, sh('cyl', DG)), P(-2.6, 1.03, -111.5, 0.36, 0.02, 0.36, C.water, sh('cyl', DG)));
  p.put(small(bin(2)), 1.2, -118.6); p.put(small(bin(2)), -8.4, -98);
  for (const [x, z] of [[-7.5, -110], [-7.5, -132], [8, -123.4], [-18, -123], [24, -123], [38, -123]] as const) p.add(...lamp(x, z));
  for (const [x, z] of [[-24, -97], [-12, -98], [6, -98], [14, -97], [40, -97], [-24, -114], [-24, -146], [-9, -146], [8, -146], [22, -147], [41, -144], [41, -131], [12, -108], [8, -134], [-22, -124]] as const) p.add(...tree(x, z, 1 + ((x + z) % 3) * 0.12, (x + z) % 2 ? C.leaf : C.leafAlt));
  return p;
}

/** The water tower in its compound, with the pump house you can walk into, and next along the track the radio mast and its shack. */
function utilities(rng: Rng): Part {
  const p = new Part(), tx = -30, tz = -182, F = 0.2;
  const W = (dx: number, y: number, dz: number, w: number, h: number, d: number, color: number, extra: X = {}): Block => P(tx + dx, y, tz + dz, w, h, d, color, extra);
  p.put(waterTower(), tx, tz);
  p.add(box(tx, 0.02, tz, 16, 0.04, 16, K.gravel, G), ...railFence('x', tz + 8, tx - 8, tx + 8), ...railFence('z', tx - 8, tz - 8, tz + 8), ...railFence('z', tx + 8, tz - 8, tz + 8), ...railFence('x', tz - 8, tx - 8, tx - 1.7), ...railFence('x', tz - 8, tx + 1.7, tx + 8));
  p.put(roadSign(2), tx + 2.5, tz - 8.4, 1);
  // Pump house: x -7.6..-3.4, z 3.2..7.4, door on the side facing the gate.
  const door: Gap[] = [{ from: tx - 6.3, to: tx - 4.9, top: 2.4 }], win: Gap[] = [{ from: tz + 4.4, to: tz + 6.2, top: 2.3, bottom: 1 }];
  p.add(W(-5.5, 0, 5.3, 4.5, F, 4.5, C.concrete), W(-5.5, F, 5.3, 3.9, 0.02, 3.9, K.stoneFloor, IG), W(-5.5, F + 2.9, 5.3, 4.5, 0.2, 4.5, C.trim), W(-5.5, F + 3.1, 5.3, 4.9, 0.3, 4.9, C.roofSlate), W(-4.4, F + 3.4, 6.2, 0.5, 0.6, 0.5, C.metal, sh('cyl')));
  p.add(...wall('x', tz + 3.2, tx - 7.6, tx - 3.4, F, 2.9, 0.25, C.wallBrick, door), ...wall('x', tz + 7.4, tx - 7.6, tx - 3.4, F, 2.9, 0.25, C.wallBrick), ...wall('z', tx - 7.6, tz + 3.2, tz + 7.4, F, 2.9, 0.25, C.wallBrick), ...wall('z', tx - 3.4, tz + 3.2, tz + 7.4, F, 2.9, 0.25, C.wallBrick, win), ...glaze('z', tx - 3.4, win, F, 1));
  p.add(W(-5.6, 0, 2.6, 1.8, 0.1, 1.2, C.concrete), W(-5.6, F + 2.5, 3.04, 1, 0.3, 0.04, C.yellow, G), W(-5.6, F + 2.56, 3.02, 0.5, 0.18, 0.04, C.black, G));
  p.indoors = true;
  p.add(W(-6.6, F, 6.3, 1.1, 0.9, 1.1, C.teal, sh('cyl', IN)), W(-6.6, F + 0.9, 6.3, 0.3, 2, 0.3, C.metal, sh('cyl', IN)), W(-6.6, F + 1.5, 6.12, 0.5, 0.5, 0.06, C.red, sh('sphere', IG)), W(-5.2, F, 6.6, 1.1, 0.7, 0.7, C.metalDark, sh('round', IN)), W(-5.9, F + 0.3, 6.5, 0.5, 0.2, 0.2, C.metal, IG));
  p.add(W(-7.42, F + 1.2, 4.6, 0.06, 0.9, 1.4, C.metalDark, IG), W(-3.9, F, 3.9, 0.5, 0.8, 0.7, C.wood, IN), W(-3.9, F + 0.8, 3.9, 0.3, 0.3, 0.3, C.metal, sh('cyl', IG)), W(-4.6, F, 6.9, 0.3, 0.34, 0.3, C.red, sh('cyl', { inside: true, breakable: true })), W(-5.5, F + 2.82, 5.3, 0.3, 0.06, 1.4, C.lamp, IL));
  for (let i = 0; i < 3; i++) p.add(W(-7.38, F + 1.5, 4.15 + i * 0.45, 0.03, 0.3, 0.3, [C.lime, C.lamp, C.red][i]!, sh('sphere', IL)));
  p.wait(tx - 5.6, tz + 4.6, 0, 'Pump house', F);
  p.indoors = false;
  p.add(W(-1.7, 0, 5.3, 3.4, 0.3, 0.3, C.teal), W(0, 0, 2.8, 0.3, 0.3, 5.3, C.teal), W(0, 0.3, 5.3, 0.4, 0.14, 0.4, C.red, sh('cyl', DG)), W(5.4, 0, -5.4, 1.7, 0.5, 0.8, C.stone), W(5.4, 0.42, -5.4, 1.4, 0.06, 0.5, C.water, DG), W(5.4, 0, -4.8, 0.1, 0.9, 0.1, C.metal, DG), W(3.6, 0.025, -3, 2.6, 0.03, 1.8, C.water, sh('cyl', DG)));
  p.wait(tx, tz - 10, 0, 'Water tower');

  // The radio mast (all hum, all the time), its dish, and the shack the hum comes from.
  const mx = 32, mz = -200;
  const M = (dx: number, y: number, dz: number, w: number, h: number, d: number, color: number, extra: X = {}): Block => P(mx + dx, y, mz + dz, w, h, d, color, extra);
  for (let i = 0; i < 9; i++) p.add(M(0, i * 4, 0, 1.5 - i * 0.14, 4, 1.5 - i * 0.14, i % 2 ? C.trim : C.red, sh('cyl')));
  for (const y of [14, 26, 36]) p.add(M(0, y, 0, 0.5, 0.5, 0.5, C.red, sh('sphere', GL)));
  for (const y of [20, 29]) p.add(M(0, y, 0, 3.4, 0.12, 0.12, C.metalDark, G), M(1.5, y + 0.1, 0, 0.3, 1.3, 1.3, C.trim, sh('sphere', G)));
  p.add(M(0, 0, 0, 2.6, 0.3, 2.6, C.concrete), M(-5, 0, 2, 0.4, 1.6, 0.4, C.metalDark, sh('cyl')), M(-5, 1.4, 2, 3.2, 3.2, 0.9, C.trim, sh('sphere', G)), M(-5, 2.6, 2.5, 0.3, 0.3, 0.6, C.metalDark, G));
  const sx = mx + 6, sz = mz + 1, front: Gap[] = [{ from: sx - 1, to: sx + 0.4, top: 2.4 }, { from: sx + 1, to: sx + 2.1, top: 2.2, bottom: 1 }];
  p.add(P(sx, 0, sz, 5.3, F, 4.3, C.concrete), P(sx, F, sz, 4.7, 0.02, 3.7, C.floorWood, IG), P(sx, F + 2.9, sz, 5.3, 0.2, 4.3, C.trim), P(sx, F + 3.1, sz, 5.6, 1.2, 4.6, C.roofRed, sh('prismX')), P(sx - 0.3, 0, sz + 2.7, 1.8, 0.1, 1.2, C.concrete));
  p.add(...wall('x', sz + 2, sx - 2.5, sx + 2.5, F, 2.9, 0.25, C.wallGrey, front), ...glaze('x', sz + 2, front, F, 1), ...wall('x', sz - 2, sx - 2.5, sx + 2.5, F, 2.9, 0.25, C.wallGrey), ...wall('z', sx - 2.5, sz - 2, sz + 2, F, 2.9, 0.25, C.wallGrey), ...wall('z', sx + 2.5, sz - 2, sz + 2, F, 2.9, 0.25, C.wallGrey));
  p.add(P(sx - 0.3, F + 2.5, sz + 2.16, 1.2, 0.3, 0.05, C.red, GL), ...letters(rng, sx + 1.3, F + 2.5, sz + 2.16, 1.6, C.black, 0.22));
  p.indoors = true;
  p.add(P(sx + 0.2, F, sz - 1.52, 3.4, 0.78, 0.7, C.wood, IN), P(sx - 0.3, F + 0.78, sz - 1.5, 1.2, 0.1, 0.5, C.metalDark, IG), P(sx + 1, F + 0.78, sz - 1.75, 0.7, 0.5, 0.06, C.portal, IL), P(sx + 0.3, F + 0.78, sz - 1.3, 0.04, 0.4, 0.04, C.metal, IG), P(sx + 0.3, F + 1.16, sz - 1.22, 0.1, 0.1, 0.2, C.black, sh('round', IG)));
  for (let i = 0; i < 6; i++) p.add(P(sx - 0.75 + (i % 3) * 0.3, F + 0.88, sz - 1.62 + Math.floor(i / 3) * 0.24, 0.08, 0.03, 0.08, BRIGHT[i]!, sh('cyl', IL)));
  p.chair(sx + 0.1, sz - 0.6, 2, 'Radio shack', F, C.violet);
  p.add(P(sx - 2.02, F, sz + 0.9, 0.7, 1.9, 0.9, K.night, IN), P(sx - 1.65, F + 0.5, sz + 0.9, 0.02, 1.1, 0.7, C.metalDark, IG), P(sx, F + 2.5, sz + 1.84, 1.1, 0.26, 0.05, C.red, IL), P(sx, F + 2.82, sz, 0.3, 0.06, 1.2, C.lamp, IL));
  for (let i = 0; i < 4; i++) p.add(P(sx - 1.63, F + 0.7 + i * 0.26, sz + 0.7 + (i % 2) * 0.4, 0.02, 0.07, 0.07, i % 2 ? C.lime : C.red, IL));
  p.put(shelves(rng, 1.9, 1.8, BOOKS), sx + 2.17, sz - 0.5, 3, F);
  p.indoors = false;
  return p;
}

/** The lot beside the last billboard on Hollow Lane: somebody's caravan under an awning, a washing line, a sofa by a fire in a drum. */
function billboardLot(rng: Rng): Part {
  const p = new Part(), cx = -186, cz = 31, N = 'Billboard lot';
  const A = (dx: number, y: number, dz: number, w: number, h: number, d: number, color: number, extra: X = {}): Block => P(cx + dx, y, cz + dz, w, h, d, color, extra);
  p.add(box(cx - 0.5, 0.03, cz + 3.6, 21, 0.05, 13, K.gravel, sh('round', G)));
  p.put(billboard(0), cx, cz, 1); // "SOFAS. JUST SOFAS."
  for (const s of [-3, 3]) p.add(A(1.7, 0, s, 0.4, 0.3, 0.4, C.metalDark, DT), A(1.7, 0.3, s, 0.3, 0.16, 0.3, C.lamp, DL));
  p.add(A(-0.75, 0, 1, 0.5, 4.6, 0.06, C.metal, G), A(-1.2, 0, -2, 0.3, 0.3, 0.3, C.trim, sh('cyl', DT)), A(-1.5, 0, -1.6, 0.26, 0.26, 0.26, C.tangerine, sh('cyl', DT)));
  // The caravan, door towards the lane.
  p.add(A(-6.5, 0.5, 6, 5.2, 2.2, 2.3, C.trim, sh('round')), A(-6.5, 1.1, 6, 5.24, 0.3, 2.34, C.roofTeal, sh('round', G)), A(-5.2, 0.55, 4.84, 0.8, 1.8, 0.04, C.roofTeal, G), A(-7.6, 1.5, 4.84, 1.4, 0.7, 0.04, C.glassDark, G), A(-9.11, 1.5, 6, 0.04, 0.7, 1.4, C.glassDark, G), A(-3.3, 0.5, 6, 1.2, 0.1, 0.1, C.metalDark, DG), A(-2.8, 0, 6, 0.12, 0.6, 0.12, C.metalDark, DG));
  for (const s of [-1, 1]) p.add(A(-6.9, 0, 6 + s * 1.05, 0.7, 0.7, 0.26, C.tyre, sh('sphere', G)), A(-6.5 + s * 2.2, 0, 6, 0.3, 0.5, 1.6, C.concrete));
  p.add(A(-5.2, 0, 4.45, 0.8, 0.25, 0.5, C.metalDark, DT), A(-6.5, 2.45, 3.6, 4.6, 0.1, 2.5, C.tangerine, sh('round', G)), A(-8.6, 0, 2.5, 0.07, 2.5, 0.07, C.metal, sh('cyl', DT)), A(-4.4, 0, 2.5, 0.07, 2.5, 0.07, C.metal, sh('cyl', DT)), A(-7.6, 2.7, 6.3, 0.9, 0.2, 0.9, C.metal, sh('cyl', G)), A(-4.6, 2.7, 6.6, 0.7, 0.7, 0.2, C.trim, sh('sphere', G)));
  p.add(A(-7.3, 0, 3.4, 0.8, 0.6, 0.8, C.wood, sh('cyl', DT)), A(-7.2, 0.6, 3.5, 0.2, 0.2, 0.2, C.red, sh('cyl', DG)), A(-4.9, 0, 2.3, 0.6, 0.8, 0.6, C.black, sh('cyl', DT)), A(-4.9, 0.8, 2.3, 0.5, 0.1, 0.5, C.tangerine, sh('cyl', DL)), A(-9.6, 0, 5, 0.4, 0.7, 0.4, C.red, sh('cyl', DT)));
  p.chair(cx - 8.2, cz + 3.4, 1, N, 0, C.teal, DT); p.chair(cx - 6.3, cz + 3.4, 3, N, 0, C.red, DT);
  // Washing line, sofa, fire, the car that will run again any day now.
  p.add(A(-10.4, 0, 9.4, 0.14, 2, 0.14, C.woodDark), A(-4, 0, 9.4, 0.14, 2, 0.14, C.woodDark), A(-7.2, 1.92, 9.4, 6.4, 0.03, 0.03, C.trim, G));
  for (let i = 0; i < 5; i++) p.add(A(-9.5 + i * 1.2, 1.92 - (0.5 + (i % 3) * 0.2), 9.4, 0.7 + (i % 2) * 0.3, 0.5 + (i % 3) * 0.2, 0.03, rng.pick([C.trim, C.wallPink, C.wallBlue, C.yellow, C.red]), DG));
  p.add(A(5, 0, 7, 1.9, 0.42, 0.8, C.wallViolet, sh('round', DT)), A(5, 0, 7.5, 1.9, 0.9, 0.25, C.wallViolet, sh('round', DT)), A(4, 0, 7.05, 0.2, 0.62, 0.9, C.wallViolet, sh('round', DT)), A(6, 0, 7.05, 0.2, 0.62, 0.9, C.wallViolet, sh('round', DT)));
  for (const dx of [4.55, 5.45]) p.seat(cx + dx, cz + 6.9, Math.PI, N, 0.42);
  p.add(A(5, 0, 4.9, 0.6, 0.9, 0.6, C.rust, sh('cyl', DT)), A(5, 0.85, 4.9, 0.46, 0.4, 0.46, C.tangerine, sh('cone', DL)), A(8.7, 0, 8.6, 1, 0.9, 1, C.tyre, sh('cyl', DT)), A(6.3, 0, 1.4, 0.5, 0.3, 1.9, C.concrete, DT), A(8.3, 0, 1.4, 0.5, 0.3, 1.9, C.concrete, DT));
  p.put(wreck(rng, 0), cx + 7.3, cz + 1.4, 1, 0.3);
  for (let i = 0; i < 9; i++) { const dx = rng.range(-10.5, 9.5), dz = rng.range(8, 10.2); p.add(A(dx, 0, dz, 0.4, rng.range(0.4, 0.9), 0.4, C.hedge, sh('cone', DG))); }
  p.add(A(8, 0, -2.6, 0.1, 1.5, 0.1, C.woodDark, DT), A(8, 0.9, -2.6, 1.3, 0.8, 0.06, C.trim, DT), ...at(letters(rng, 0, 0, 0, 1, C.red, 0.2), cx + 8, cz - 2.64, 2, 1.2), ...railFence('x', cz + 10.4, cx - 11, cx + 10, C.wood, 1.2));
  return p;
}

/**
 * The finishing touches to the places above, built after them and round them: nothing here stands where something solid already
 * does, or where somebody sits or waits. Beds, borders and mown stripes in the park; cattails, lily pads, stones and deeper water
 * at the lake; wreckage, stumps and evidence markers at the crash site; a scale model of the planets up the hill road and a pair
 * of pay telescopes at the top.
 */
function finishing(rng: Rng, standing: Part[]): Part {
  const p = new Part(), gh = groundHeight, FLOWER = [C.pink, C.yellow, C.violet, C.tangerine, C.red, C.trim] as const;
  const solid = standing.flatMap((q) => q.blocks).filter((k) => !k.ghost), spots = standing.flatMap((q) => [...q.seats, ...q.stalls]);
  const clear = (x: number, z: number, r: number): boolean => {
    const g = gh(x, z);
    return !solid.some((k) => Math.abs(k.x - x) < k.w / 2 + r && Math.abs(k.z - z) < k.d / 2 + r && k.y + k.h / 2 > g + 0.08 && k.y - k.h / 2 < g + 2.4) && !spots.some((q) => Math.hypot(q.x - x, q.z - z) < r + 1);
  };
  const soil = 0x7a6250;

  // --- The park ---------------------------------------------------------------------------------------------
  // Mown stripes across the lawns (paths, sand and water lie over them).
  for (let z = -144.5; z < -96; z += 3.2) p.add(P(9, -0.1, z, 66, 0.106, 1.6, shade(C.grass, -0.05), DG));
  // Four round beds on the diagonals of the bandstand: a clipped shrub in a ring of flowers, edged with stones.
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
    const x = -5 + sx * 7.4, z = -121 + sz * 7.4;
    if (!clear(x, z, 1.9)) continue;
    p.add(P(x, -0.1, z, 3.2, 0.17, 3.2, soil, sh('cyl', DG)), ...bush(x, z, 1.5, 1.6, C.hedge, C.pink), P(x, 1.25, z, 0.9, 0.8, 0.9, shade(C.hedge, 0.1), sh('sphere', DG)));
    const a = rng.pick(FLOWER), c = rng.pick(FLOWER);
    for (let i = 0; i < 12; i++) p.add(P(x + Math.cos(i * 0.5236) * 1.15, 0.05, z + Math.sin(i * 0.5236) * 1.15, 0.34, 0.3, 0.34, i % 2 ? a : c, sh('sphere', DG)));
    for (let i = 0; i < 10; i++) p.add(P(x + Math.cos(i * 0.6283 + 0.3) * 1.62, 0, z + Math.sin(i * 0.6283 + 0.3) * 1.62, 0.42, 0.16, 0.34, i % 2 ? C.stone : C.concrete, sh('round', DG)));
  }
  // Borders along the two paths: soil, flowers and tufts by turns, wherever nothing else is.
  const border = (x: number, z: number, i: number, alongZ: boolean): void => {
    if (!clear(x, z, 0.5)) return;
    p.add(P(x, -0.1, z, alongZ ? 0.7 : 2.12, 0.135, alongZ ? 2.12 : 0.7, soil, DG));
    if (i % 3 === 2) p.add(...bush(x, z, 0.9, 0.7, rng.pick([C.hedge, C.leaf, C.leafAlt]), undefined, true)); else p.add(...flowers(x - 0.3, z, rng.pick(FLOWER), 3, 0.04), ...flowers(x + 0.35, z + 0.1, rng.pick(FLOWER), 3, 0.04));
  };
  let n = 0;
  for (const side of [-1, 1]) {
    for (let z = -99; z > -145; z -= 2.1) if (Math.abs(z + 121) > 6.5) border(-5 + side * 2.15, z, n++, true);
    for (let x = -22; x < 40; x += 2.1) if (Math.abs(x + 5) > 6.5) border(x, -121 + side * 2.15, n++, false);
  }
  // A row of poplars down the west side, birches in threes, flowering shrubs in the corners.
  for (let z = -100; z > -146; z -= 6.5) if (clear(-26.6, z, 0.8)) p.add(...poplar(-26.6, z, rng.range(0.95, 1.2)));
  for (const [x, z] of [[14, -141], [16.6, -143.2], [13.2, -144], [36.5, -99.5], [38.6, -101.4], [-20, -110], [-21.6, -112.6], [3, -140.5], [4.8, -142.6]] as const) if (clear(x, z, 0.7)) p.add(...birch(x, z, rng.range(0.95, 1.3)));
  for (const [x, z] of [[-23, -98.6], [43, -98.4], [43, -146], [-23, -143], [18, -98.2], [34, -128], [-14, -128.5], [12, -114]] as const) if (clear(x, z, 1.2)) p.add(...bush(x, z, rng.range(1.5, 2.2), rng.range(1.1, 1.5), rng.pick([C.hedge, C.leaf]), rng.pick(FLOWER)));

  // --- The lake ---------------------------------------------------------------------------------------------
  const lx = LAKE.x, lz = LAKE.z, deep = shade(C.water, -0.12), glint = shade(C.water, 0.4);
  p.add(box(lx, -0.432, lz, LAKE.r * 1.1, 0.08, LAKE.r * 1.1, deep, sh('cyl', G)), box(lx - 3, -0.426, lz + 2, LAKE.r * 0.62, 0.08, LAKE.r * 0.62, shade(C.water, -0.2), sh('cyl', G)));
  for (let i = 0; i < 16; i++) { const a = rng.range(0, 6.283), r = rng.range(4, 27); p.add(P(lx + Math.cos(a) * r, -0.41, lz + Math.sin(a) * r, rng.range(1.2, 2.8), 0.035, 0.16, glint, sh('round', DG))); }
  // Cattails in the shallows all round, except where the pier, the beach and the slipway are.
  for (let a = 1.05; a < 5.5; a += rng.range(0.09, 0.2)) {
    const r = rng.range(29.4, 31.6), x = lx + Math.cos(a) * r, z = lz + Math.sin(a) * r, g = gh(x, z);
    if (!clear(x, z, 0.6)) continue;
    for (let i = 0; i < 3; i++) {
      const sx = x + rng.range(-0.45, 0.45), sz = z + rng.range(-0.45, 0.45), h = rng.range(1.5, 2.2);
      p.add(P(sx, g, sz, 0.07, h, 0.07, C.leaf, sh('cyl', DG)));
      if (i < 2) p.add(P(sx, g + h - 0.1, sz, 0.14, 0.36, 0.14, C.woodDark, sh('cyl', DG)));
    }
    p.add(P(x, g, z, 0.5, 1, 0.5, C.hedge, sh('cone', DG)));
  }
  // Lily pads, some in flower; stones along the bank.
  for (let i = 0; i < 18; i++) {
    const a = 1.2 + i * 0.235 + rng.range(-0.05, 0.05), r = rng.range(22, 28), x = lx + Math.cos(a) * r, z = lz + Math.sin(a) * r, w = rng.range(0.7, 1.1);
    p.add(P(x, -0.395, z, w, 0.03, w, i % 3 ? C.leaf : C.leafAlt, sh('cyl', DG)));
    if (i % 3 === 0) p.add(P(x + 0.1, -0.37, z, 0.26, 0.2, 0.26, i % 2 ? C.pink : C.trim, sh('sphere', DG)), P(x + 0.5, -0.395, z + 0.4, w * 0.6, 0.03, w * 0.6, C.leaf, sh('cyl', DG)));
  }
  for (let i = 0; i < 26; i++) {
    const a = 0.95 + i * 0.178, r = rng.range(31.4, 33.2), x = lx + Math.cos(a) * r, z = lz + Math.sin(a) * r, w = rng.range(0.45, 0.95);
    if (clear(x, z, 0.5)) p.add(P(x, gh(x, z) - 0.12, z, w, w * 0.6, w * 0.85, i % 2 ? C.concrete : C.stone, sh('sphere', DG)));
  }

  // --- The crash site: what came off on the way in, what it knocked over, what the men in suits left ------------------
  const fx = -160, fz = 130;
  for (let i = 0; i < 16; i++) {
    const x = fx + rng.range(6, 34), z = fz + rng.range(-5, 5), w = rng.range(0.3, 0.9);
    if (clear(x, z, 0.6)) p.add(P(x, 0.02, z, w, rng.range(0.08, 0.5), w * rng.range(0.4, 1), rng.pick([C.metal, C.metalDark, C.metal, C.red]), sh(rng.pick(['box', 'prismX', 'prismZ'] as const), DG)));
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + rng.range(0, 0.3), r = rng.range(14.5, 19), x = fx + Math.cos(a) * r, z = fz + Math.sin(a) * r;
    if (Math.abs(z - fz) < 4 && x > fx || !clear(x, z, 0.8)) continue;
    if (i % 3) p.add(P(x, -0.1, z, 0.6, 0.6 + rng.range(0, 0.5), 0.6, 0x3a2f2a, sh('cyl', DT)), P(x + 0.1, 0.5, z, 0.3, 0.5, 0.2, 0x3a2f2a, sh('cone', DG)), P(x, -0.05, z, 1.5, 0.062, 1.5, 0x4a3d33, sh('cyl', DG)));
    else p.add(P(x, 0, z, 3, 0.5, 0.5, shade(C.trunk, -0.35), sh('round', DT)), P(x + 1.2, 0.3, z + 0.3, 0.5, 0.12, 0.9, shade(C.trunk, -0.35), DG));
  }
  for (let i = 0; i < 8; i++) {
    const x = fx + 8 + i * 3.1 + rng.range(-0.6, 0.6), z = fz + (i % 2 ? 3.4 : -3.2) + rng.range(-0.4, 0.4);
    if (clear(x, z, 0.4)) p.add(P(x, 0, z, 0.3, 0.26, 0.22, C.yellow, sh('prismX', DG)), P(x, 0.08, z + 0.112, 0.12, 0.1, 0.01, C.black, DG));
  }
  for (const [dx, dz] of [[-9, 10], [10, 11]] as const) {
    const x = fx + dx, z = fz + dz;
    if (!clear(x, z, 0.8)) continue;
    p.add(P(x, 0, z, 0.1, 2.6, 0.1, C.metalDark, sh('cyl', DT)), P(x, 2.5, z, 0.9, 0.5, 0.3, C.metalDark, DG), P(x, 2.55, z - Math.sign(dz) * 0.16, 0.76, 0.4, 0.04, C.lamp, DL));
    for (const [ex, ez] of [[0.5, 0.4], [-0.5, 0.4], [0, -0.6]] as const) p.add(P(x + ex * 0.5, 0, z + ez * 0.5, 0.05, 0.9, 0.05, C.metalDark, DG));
  }

  // --- The hill: the planets to scale (more or less) up the road, two pay telescopes at the top ---------------------------
  const PLANETS: readonly [number, number][] = [[0.3, C.metal], [0.5, C.wallYellow], [0.55, C.blue], [0.42, C.rust], [1.3, C.tangerine], [1.1, C.sand], [0.8, C.wallTeal], [0.78, C.violet]];
  PLANETS.forEach(([d, color], i) => {
    const x = HILL.x + (i % 2 ? 6.6 : -6.6), z = -64 - i * 8.5, g = gh(x, z);
    if (!clear(x, z, 0.5)) return;
    p.add(P(x, g - 0.2, z, 0.14, 1.75, 0.14, C.metalDark, sh('cyl')), P(x, g - 0.2, z, 0.5, 0.32, 0.5, C.concrete, DT), P(x, g + 1.5, z, d, d, d, color, sh('sphere', DG)), P(x, g + 0.75, z + 0.08, 0.34, 0.24, 0.03, C.trim, DG));
    if (i === 5) p.add(P(x, g + 1.5 + d / 2 - 0.03, z, d * 1.9, 0.05, d * 1.9, C.wallYellow, sh('cyl', DG)));
    if (i === 4) p.add(P(x, g + 1.5 + d * 0.42, z, d * 1.01, 0.12, d * 1.01, C.rust, sh('cyl', DG)));
  });
  const oy = gh(HILL.x, HILL.z);
  for (const sx of [-1, 1]) {
    const x = HILL.x + sx * 13.5, z = HILL.z + 13.5;
    if (Math.abs(gh(x, z) - oy) > 0.3 || !clear(x, z, 0.7)) continue;
    p.add(P(x, oy, z, 0.2, 1.25, 0.2, C.metalDark, sh('cyl')), P(x, oy, z, 0.6, 0.1, 0.6, C.concrete, DT), P(x, oy + 1.2, z + 0.1, 0.3, 0.32, 0.8, C.metal, sh('round', DT)), P(x, oy + 1.28, z + 0.52, 0.2, 0.2, 0.06, C.glassDark, sh('cyl', DG)), P(x + 0.2, oy + 0.9, z, 0.14, 0.24, 0.16, C.red, DG));
    p.wait(x, z - 0.8, 0, 'Observatory lookout');
  }
  return p;
}

/**
 * A second pass over the landmarks, built after finishing(): what makes each of them a place and not a diagram. The junkyard gets
 * a fence of odd sheets, a gate that stands open, dirt, oil and the small stuff a yard collects; the lake a wet shore, a pier with
 * rails, lamps and plank seams, a camp fire and a far jetty; the school and the observatory get the mouldings of public buildings.
 * Like finishing(), nothing solid here stands where something already does or where somebody sits or waits.
 */
function landmarks(rng: Rng, standing: Part[]): Part {
  const p = new Part(), gh = groundHeight;
  const solid = standing.flatMap((q) => q.blocks).filter((k) => !k.ghost), spots = standing.flatMap((q) => [...q.seats, ...q.stalls]);
  const clear = (x: number, z: number, r: number): boolean => {
    const g = gh(x, z);
    return !solid.some((k) => Math.abs(k.x - x) < k.w / 2 + r && Math.abs(k.z - z) < k.d / 2 + r && k.y + k.h / 2 > g + 0.08 && k.y - k.h / 2 < g + 2.4) && !spots.some((q) => Math.hypot(q.x - x, q.z - z) < r + 1);
  };
  /** Stands blocks only if the spot is free; what is stood is solid from then on for whatever comes after. */
  const stand = (x: number, z: number, r: number, blocks: Block[]): boolean => {
    if (!clear(x, z, r)) return false;
    for (const k of blocks) { p.add(k); if (!k.ghost) solid.push(k); }
    return true;
  };

  // --- The junkyard ------------------------------------------------------------------------------------------
  const jx = 150, jz = 160, J0 = jz - 30, J1 = jz + 30, JW = jx - 35, JE = jx + 35;
  // The fence: sheets of whatever came in, no two the same height, ribbed, on rusty posts, wire along the top.
  const sheets = (axis: 'x' | 'z', line: number, a: number, b: number, gap?: readonly [number, number]): void => {
    for (let t = a; t < b - 0.01; t += 2.5) {
      const len = Math.min(2.5, b - t), m = t + len / 2;
      if (gap && m > gap[0] && m < gap[1]) continue;
      for (const s of [-1, 1]) {
        const r = rng.next(), color = r < 0.5 ? shade(C.metalDark, rng.range(-0.12, 0.16)) : r < 0.72 ? C.rust : r < 0.8 ? shade(C.rust, -0.22) : r < 0.88 ? C.roofTeal : r < 0.94 ? shade(C.wallYellow, -0.1) : C.metal, hh = 2.5 + rng.range(0, 0.55);
        p.add(strip(axis, m, line + s * 0.17, hh / 2, len - 0.05, 0.04, hh, color, DG), strip(axis, m - len * 0.25, line + s * 0.2, hh / 2, 0.08, 0.03, hh, shade(color, -0.2), NEAR), strip(axis, m + len * 0.25, line + s * 0.2, hh / 2, 0.08, 0.03, hh, shade(color, -0.2), NEAR));
        if (rng.next() < 0.16) p.add(strip(axis, m + rng.range(-0.5, 0.5), line + s * 0.215, rng.range(1, 1.9), rng.range(0.5, 0.9), 0.02, rng.range(0.4, 0.7), rng.pick([C.trim, C.yellow, C.red, C.tangerine]), DG)); // a notice, or a patch
      }
    }
    for (let t = a; t <= b + 0.01; t += 5) if (!gap || t < gap[0] - 0.5 || t > gap[1] + 0.5) p.add(strip(axis, t, line, 1.6, 0.3, 0.46, 3.2, shade(C.rust, -0.12), DG));
    for (const [from, to] of gap ? [[a, gap[0] - 0.4], [gap[1] + 0.4, b]] : [[a, b]]) for (const y of [3.06, 3.22]) p.add(strip(axis, (from! + to!) / 2, line, y, to! - from!, 0.03, 0.03, C.metal, DG));
  };
  sheets('x', J0, JW, JE, [jx - 4.6, jx + 4.6]); sheets('x', J1, JW, JE); sheets('z', JW, J0, J1); sheets('z', JE, J0, J1);
  // The gate: two leaves of mesh in a frame, swung in against the lane's edges, and a chain hanging off one.
  for (const s of [-1, 1]) {
    const x = jx + s * 4.25;
    if (!stand(x, J0 + 2.3, 0.05, [P(x, 0.1, J0 + 2.3, 0.12, 2.3, 3.9, shade(C.metalDark, 0.1), DT)])) continue;
    for (const y of [0.1, 1.2, 2.32]) p.add(P(x, y, J0 + 2.3, 0.18, 0.1, 3.96, C.rust, DG));
    for (const dz of [-1.9, 0, 1.9]) p.add(P(x, 0.1, J0 + 2.3 + dz, 0.18, 2.3, 0.1, C.rust, DG));
    p.add(P(x - s * 0.1, 1.3, J0 + 3.6, 0.03, 0.5, 0.36, C.yellow, DG), P(x - s * 0.105, 1.42, J0 + 3.6, 0.03, 0.08, 0.26, C.black, DG));
  }
  // Under it all: beaten earth where the wrecks stand, wheel ruts down the lanes, oil, puddles after rain.
  const earth = shade(K.dirt, -0.07);
  p.add(box(132, 0.021, 147.5, 30, 0.04, 14, earth, sh('round', G)), box(170, 0.021, 145, 28, 0.04, 26, earth, sh('round', G)), box(135, 0.021, 172.5, 26, 0.04, 17, earth, sh('round', G)), box(150, 0.021, 186, 60, 0.04, 6, earth, sh('round', G)));
  for (const s of [-1.3, 1.3]) p.add(box(jx + s, 0.05, 151, 0.4, 0.012, 41, shade(K.dirt, -0.2), DG), box(jx, 0.05, 159 + s, 61, 0.012, 0.4, shade(K.dirt, -0.2), DG));
  for (let i = 0; i < 34; i++) {
    const x = rng.range(JW + 3, JE - 3), z = rng.range(J0 + 3, J1 - 3), w = rng.range(0.7, 2.2);
    p.add(P(x, 0.012, z, w, 0.045, w * rng.range(0.6, 1), i % 5 ? shade(C.asphalt, -0.45) : shade(C.water, -0.18), sh('cyl', DG)));
    if (i % 5 === 0) p.add(P(x + 0.1, 0.014, z - 0.05, w * 0.5, 0.045, w * 0.3, shade(C.water, 0.25), sh('cyl', DG)));
  }
  // Leaning on the inside of the fence: doors, bonnets, bumpers, sheets nobody has sorted. Out of reach of anybody's feet.
  const lean = (x: number, z: number, alongX: boolean): void => {
    if (!clear(x, z, 0.5)) return;
    const n = rng.int(2, 4);
    for (let i = 0; i < n; i++) {
      const t = (i - (n - 1) / 2) * 0.9 + rng.range(-0.1, 0.1), w = rng.range(0.7, 1.2), hh = rng.range(0.7, 1.5), color = rng.pick([...CAR_COLORS, C.rust, C.metal]);
      p.add(alongX ? P(x + t, 0, z, w, hh, 0.1, color, DG) : P(x, 0, z + t, 0.1, hh, w, color, DG));
      if (hh > 1.1) p.add(alongX ? P(x + t, hh * 0.55, z, w * 0.7, hh * 0.3, 0.12, C.glassDark, DG) : P(x, hh * 0.55, z + t, 0.12, hh * 0.3, w * 0.7, C.glassDark, DG));
    }
  };
  for (let x = JW + 4; x < JE - 3; x += 6.5) { lean(x + rng.range(-1, 1), J1 - 0.42, true); if (Math.abs(x - jx) > 8) lean(x + rng.range(-1, 1), J0 + 0.42, true); }
  for (let z = J0 + 5; z < J1 - 3; z += 6.5) { lean(JW + 0.42, z + rng.range(-1, 1), false); lean(JE - 0.42, z + rng.range(-1, 1), false); }
  // Hubcaps nailed up by the office, biggest first.
  for (let i = 0; i < 14; i++) { const d = 0.56 - (i % 7) * 0.03; p.add(P(118.5 + (i % 7) * 0.72, 1.1 + Math.floor(i / 7) * 0.72, J0 + 0.24, d, d, 0.06, i % 3 ? C.metal : C.trim, sh('sphere', DG)), P(118.5 + (i % 7) * 0.72, 1.1 + Math.floor(i / 7) * 0.72 + d * 0.32, J0 + 0.27, d * 0.36, d * 0.36, 0.05, C.metalDark, sh('sphere', DG))); }
  // Tyres in stacks, drums in clumps, pallets, an engine on a stand: all of it in your way, none of it where a lane is.
  const lane = (x: number, z: number, r: number): boolean => Math.abs(x - jx) < 4.6 + r && z < 173 || Math.abs(z - 159) < 3.6 + r;
  for (let i = 0, made = 0; i < 90 && made < 26; i++) {
    const x = rng.range(JW + 1.6, JE - 1.6), z = rng.range(J0 + 1.6, J1 - 1.6), kind = made % 5;
    if (lane(x, z, 1)) continue;
    const g: Block[] = [];
    if (kind === 0) { const n = rng.int(2, 5); g.push(P(x, 0, z, 1, 0.3 * n, 1, C.tyre, sh('cyl', DT))); for (let k = 1; k < n; k++) g.push(P(x, 0.3 * k - 0.015, z, 1.03, 0.03, 1.03, C.black, sh('cyl', DG))); g.push(P(x, 0.3 * n, z, 0.5, 0.012, 0.5, C.black, sh('cyl', DG)), P(x + 1, 0, z + 0.3, 1, 0.3, 1, C.tyre, sh('cyl', DG)), P(x + 1, 0.3, z + 0.3, 0.5, 0.012, 0.5, C.black, sh('cyl', DG))); }
    else if (kind === 1) { for (const [dx, dz] of [[0, 0], [0.8, 0.15], [0.35, 0.75]] as const) { const color = rng.pick([C.rust, C.blue, C.red, C.metalDark, C.yellow]); g.push(P(x + dx, 0, z + dz, 0.66, 0.95, 0.66, color, sh('cyl', DT)), P(x + dx, 0.3, z + dz, 0.69, 0.05, 0.69, shade(color, -0.25), sh('cyl', DG)), P(x + dx, 0.64, z + dz, 0.69, 0.05, 0.69, shade(color, -0.25), sh('cyl', DG))); } }
    else if (kind === 2) { const n = rng.int(2, 5); for (let k = 0; k < n; k++) g.push(P(x + (k % 2) * 0.05, k * 0.17, z, 1.2, 0.05, 1, C.wood, k ? DG : DT), P(x + (k % 2) * 0.05, k * 0.17 + 0.05, z, 1.2, 0.12, 0.12, C.woodDark, DG), P(x + (k % 2) * 0.05, k * 0.17 + 0.05, z - 0.42, 1.2, 0.12, 0.12, C.woodDark, DG), P(x + (k % 2) * 0.05, k * 0.17 + 0.05, z + 0.42, 1.2, 0.12, 0.12, C.woodDark, DG)); g[0] = P(x, 0, z, 1.2, n * 0.17, 1, C.wood, DT); }
    else if (kind === 3) g.push(P(x, 0, z, 0.9, 0.5, 0.7, C.metalDark, DT), P(x, 0.5, z, 0.8, 0.5, 0.6, C.metal, sh('round', DT)), P(x, 1, z, 0.5, 0.16, 0.4, C.metalDark, DG), P(x + 0.3, 0.9, z + 0.2, 0.12, 0.4, 0.12, C.rust, sh('cyl', DG)), P(x - 0.47, 0.6, z, 0.06, 0.3, 0.3, C.black, sh('sphere', DG)), P(x, 0.004, z + 0.5, 1.1, 0.045, 0.7, shade(C.asphalt, -0.45), sh('cyl', DG)));
    else { const color = rng.pick(CAR_COLORS); g.push(P(x, 0, z, 1.7, 0.5, 0.9, color, sh('round', DT)), P(x + 0.2, 0.5, z, 0.9, 0.3, 0.7, rng.pick(SCRAP), DT), P(x - 0.5, 0.5, z + 0.1, 0.5, 0.5, 0.5, C.tyre, sh('cyl', DG)), P(x + 0.9, 0, z + 0.6, 0.7, 0.14, 0.7, C.metal, sh('cyl', DG))); }
    if (stand(x, z, 0.95, g)) made++;
  }
  // The small stuff: nuts, plates, springs, glass; weeds along the fence where nothing is ever moved.
  for (let i = 0; i < 80; i++) {
    const x = rng.range(JW + 1, JE - 1), z = rng.range(J0 + 1, J1 - 1), w = rng.range(0.12, 0.3);
    if (clear(x, z, 0.3)) p.add(P(x, 0.03, z, w, rng.range(0.04, 0.16), w * rng.range(0.5, 1.1), rng.pick([...SCRAP, C.glass, C.black, C.metal]), sh(rng.pick(['box', 'box', 'cyl', 'prismX'] as const), NEAR)));
  }
  for (let i = 0; i < 56; i++) {
    const side = i % 4, t = rng.range(-33, 33), x = side === 0 ? JW + rng.range(0.5, 1.1) : side === 1 ? JE - rng.range(0.5, 1.1) : jx + t, z = side === 2 ? J0 + rng.range(0.5, 1.1) : side === 3 ? J1 - rng.range(0.5, 1.1) : jz + t * 0.85;
    if (clear(x, z, 0.3) && !lane(x, z, -0.5)) p.add(...tuft(x, z, rng.range(0.9, 1.7), i % 3 ? C.grassDark : shade(C.sand, -0.2)));
  }
  // Two containers nobody has the key to, one on the other, and a third by the back fence.
  const container = (x: number, y0: number, z: number, color: number): Block[] => {
    const o: Block[] = [P(x, y0, z, 6.1, 2.6, 2.5, color), P(x, y0 + 2.5, z, 6.16, 0.1, 2.56, shade(color, -0.25), DG), P(x, y0, z, 6.16, 0.14, 2.56, shade(color, -0.25), DG), P(x + 3.06, y0 + 0.2, z - 0.6, 0.03, 2.2, 1.1, shade(color, 0.1), DG), P(x + 3.06, y0 + 0.2, z + 0.6, 0.03, 2.2, 1.1, shade(color, 0.1), DG)];
    for (const dz of [-0.2, 0.2]) o.push(P(x + 3.09, y0 + 0.25, z + dz, 0.03, 2.1, 0.05, C.metal, DG));
    for (let i = 0; i < 11; i++) for (const s of [-1, 1]) o.push(P(x - 2.75 + i * 0.55, y0 + 0.18, z + s * 1.26, 0.2, 2.26, 0.03, shade(color, -0.12), NEAR));
    return o;
  };
  if (stand(119.5, 137, 0.5, [...container(119.5, 0, 137, C.roofRed), ...container(119.8, 2.6, 137.1, C.blue)])) p.add(P(120.6, 3.6, 135.83, 1.6, 0.5, 0.02, C.trim, DG), P(120.6, 3.78, 135.82, 1.2, 0.08, 0.02, C.black, DG));
  stand(155, 187.6, 0.4, container(155, 0, 187.6, C.roofTeal));
  // Bulbs on a wire from the gate to the office, and a board of what things cost.
  for (let i = 0; i < 9; i++) p.add(P(141 + i * 0.6, 2.95 - Math.sin((i / 8) * Math.PI) * 0.3, J0 + 0.5, 0.14, 0.16, 0.14, [C.lamp, C.red, C.lamp, C.lime, C.lamp, C.tangerine][i % 6]!, sh('sphere', DL)));
  p.add(P(143.4, 3.02, J0 + 0.5, 5.2, 0.02, 0.02, C.black, DG));
  if (stand(144.4, 137.4, 0.3, [P(144.4, 0, 137.4, 0.1, 2, 0.1, C.woodDark, DT), P(144.4, 0, 139.2, 0.1, 2, 0.1, C.woodDark, DT)])) {
    p.add(P(144.4, 0.7, 138.3, 0.08, 1.4, 1.9, C.black, DT), P(144.4, 2.1, 138.3, 0.14, 0.1, 2.1, C.woodDark, DG));
    for (let i = 0; i < 5; i++) p.add(P(144.45, 1.8 - i * 0.24, 138.05, 0.02, 0.1, rng.range(0.7, 1.1), C.trim, DG), P(144.45, 1.8 - i * 0.24, 138.95, 0.02, 0.1, 0.3, C.yellow, DG));
  }

  // --- The lake ----------------------------------------------------------------------------------------------
  const lx = LAKE.x, lz = LAKE.z, wet = shade(C.sand, -0.16), mud = shade(K.dirt, -0.22);
  // The shore: a band of wet sand at the waterline and darker mud in it, all the way round but for the beach and the slipway.
  for (let a = 0.95; a < 5.5; a += 0.08) {
    const r = 31.6 + Math.sin(a * 5) * 0.5, x = lx + Math.cos(a) * r, z = lz + Math.sin(a) * r, w = 3.1 + (Math.sin(a * 11) + 1) * 0.5;
    p.add(P(x, gh(x, z) - 0.07, z, w, 0.1, w, wet, sh('cyl', DG)));
    if (Math.sin(a * 7) > 0.2) { const mx = lx + Math.cos(a) * (r - 1.3), mz = lz + Math.sin(a) * (r - 1.3); p.add(P(mx, gh(mx, mz) - 0.06, mz, 1.6, 0.1, 1.2, mud, sh('cyl', DG))); }
  }
  // The pier: seams between the planks, a beam along each edge, a handrail on the north side and rope on posts on the south,
  // two lamps, cleats, a ladder down at the end of the T.
  for (let x = lx + 11.5; x < lx + 45.4; x += 0.5) p.add(P(x, 0.199, lz, 0.03, 0.006, 3.4, C.woodDark, NEAR));
  for (let z = lz - 5.25; z < lz + 5.4; z += 0.5) p.add(P(lx + 9.5, 0.199, z, 3, 0.006, 0.03, C.woodDark, NEAR));
  for (const s of [-1, 1]) p.add(P(lx + 28.25, 0.2, lz + s * 1.62, 34.5, 0.1, 0.14, C.woodDark, DG));
  p.add(P(lx + 8.08, 0.2, lz, 0.14, 0.1, 11, C.woodDark, DG));
  // (The piles stand 1.1 m proud of the water every six metres on both sides: the rail runs from pile to pile.)
  p.add(P(lx + 29, 1, lz + 1.62, 30, 0.09, 0.12, C.wood, DT), P(lx + 29, 0.6, lz + 1.62, 30, 0.06, 0.06, C.wood, DG));
  for (let x = lx + 17; x < lx + 44; x += 6) p.add(P(x, 0.2, lz + 1.62, 0.12, 0.8, 0.12, C.woodDark, DT));
  for (const y of [0.62, 0.98]) p.add(P(lx + 29, y, lz - 1.6, 30, 0.035, 0.035, shade(C.sand, -0.25), DG));
  for (let x = lx + 14; x < lx + 45; x += 6) for (const s of [-1.6, 1.6]) p.add(P(x, 1.1, lz + s, 0.36, 0.05, 0.36, C.trim, sh('cyl', DG)));
  for (const x of [lx + 20, lx + 32]) p.add(P(x, 1.1, lz + 1.6, 0.1, 1.8, 0.1, C.metalDark, DG), P(x, 2.9, lz + 1.35, 0.3, 0.3, 0.3, C.lamp, sh('round', DL)), P(x, 3.2, lz + 1.4, 0.4, 0.06, 0.5, C.metalDark, DG), P(x, 2.86, lz + 1.5, 0.05, 0.05, 0.3, C.metalDark, DG));
  for (const [x, z] of [[lx + 24, lz + 1.3], [lx + 28, lz + 1.3], [lx + 8.4, lz - 4.4], [lx + 8.4, lz + 2]] as const) p.add(P(x, 0.2, z, 0.12, 0.1, 0.34, C.metalDark, DG), P(x, 0.26, z, 0.08, 0.05, 0.5, C.metalDark, DG));
  for (const s of [-0.25, 0.25]) p.add(P(lx + 7.96, -1.1, lz + 0.8 + s, 0.05, 1.9, 0.05, C.metal, DG));
  for (let y = -0.9; y < 0.7; y += 0.32) p.add(P(lx + 7.96, y, lz + 0.8, 0.05, 0.04, 0.5, C.metal, DG));
  // A camp fire on the south shore: stones in a ring, three logs to sit on, somebody's kettle.
  { const x = lx - 8, z = lz + 38.5, g = gh(x, z);
    if (clear(x, z, 3.4)) {
      p.add(P(x, g - 0.04, z, 4.6, 0.07, 4.6, shade(K.dirt, -0.1), sh('cyl', DG)), P(x, g, z, 1, 0.07, 1, C.black, sh('cyl', DG)));
      for (let i = 0; i < 9; i++) p.add(P(x + Math.cos(i * 0.698) * 0.62, g - 0.05, z + Math.sin(i * 0.698) * 0.62, 0.34, 0.26, 0.3, i % 2 ? C.stone : C.concrete, sh('sphere', DG)));
      p.add(P(x - 0.12, g + 0.02, z, 0.7, 0.14, 0.14, C.woodDark, DG), P(x + 0.05, g + 0.02, z - 0.1, 0.14, 0.14, 0.7, C.trunk, DG), P(x, g + 0.1, z, 0.34, 0.5, 0.34, C.tangerine, sh('cone', DL)), P(x + 0.05, g + 0.1, z + 0.04, 0.18, 0.3, 0.18, C.yellow, sh('cone', DL)));
      p.add(P(x + 0.9, g, z + 0.5, 0.26, 0.24, 0.26, C.metalDark, sh('cyl', DG)), P(x + 0.9, g + 0.24, z + 0.5, 0.1, 0.08, 0.1, C.metalDark, sh('sphere', DG)));
      for (const [dx, dz, alongX, yaw] of [[0, 1.75, true, Math.PI], [-1.75, 0, false, Math.PI / 2], [1.75, -0.2, false, -Math.PI / 2]] as const) {
        const bark = shade(C.trunk, -0.1);
        p.add(alongX ? P(x + dx, g - 0.06, z + dz, 2.1, 0.5, 0.5, bark, sh('round', DT)) : P(x + dx, g - 0.06, z + dz, 0.5, 0.5, 2.1, bark, sh('round', DT)));
        p.add(alongX ? P(x + dx + 1.05, g + 0.02, z + dz, 0.02, 0.34, 0.34, C.floorWood, DG) : P(x + dx, g + 0.02, z + dz + 1.05, 0.34, 0.34, 0.02, C.floorWood, DG));
        p.seat(x + dx, z + dz, yaw, 'Lake camp fire', g + 0.44);
      }
    }
  }
  // A fisherman's jetty on the far side with a boat on a line, boulders at the north bank, a boat hauled out keel up,
  // a duck house on a pole.
  { const x = lx - 27.6;
    if (clear(x, lz, 2)) {
      p.add(P(x, -0.28, lz, 7.2, 0.2, 1.7, C.wood, DT));
      for (const dx of [-3.2, 0, 3.2]) for (const s of [-0.8, 0.8]) p.add(P(x + dx, -1.4, lz + s, 0.22, 1.5, 0.22, C.woodDark, sh('cyl', DG)));
      for (let dx = -3.3; dx < 3.5; dx += 0.55) p.add(P(x + dx, -0.081, lz, 0.03, 0.006, 1.7, C.woodDark, DG));
      p.add(P(x + 5.6, -0.62, lz + 1.6, 3.4, 0.6, 1.5, C.wallBlue, sh('round', DT)), P(x + 5.6, -0.06, lz + 1.6, 2.8, 0.04, 1, C.wood, DG), P(x + 5.6, -0.02, lz + 1.6, 0.2, 0.06, 1.2, C.woodDark, DG), P(x + 3.6, -0.14, lz + 1.1, 0.8, 0.03, 0.03, C.sand, DG));
      p.add(P(x - 2.6, -0.08, lz + 0.4, 0.3, 0.32, 0.3, C.metal, sh('cyl', DG)), P(x + 3.2, -0.08, lz - 0.6, 0.04, 1.5, 0.04, C.woodDark, DG), P(x + 3.9, 1.38, lz - 0.6, 1.4, 0.03, 0.03, C.woodDark, DG));
    }
  }
  for (const [a, r, w] of [[1.95, 32.6, 2.4], [2.03, 33.9, 1.5], [1.88, 34, 1.1], [3.55, 33, 1.9], [3.62, 34.1, 1.2]] as const) {
    const x = lx + Math.cos(a) * r, z = lz + Math.sin(a) * r;
    stand(x, z, w / 2, [P(x, gh(x, z) - w * 0.3, z, w, w * 0.85, w * 0.9, a > 3 ? C.concrete : C.stone, sh('sphere')), P(x + w * 0.2, gh(x, z) + w * 0.38, z - w * 0.1, w * 0.5, w * 0.2, w * 0.5, C.leaf, sh('sphere', DG))]);
  }
  { const x = lx + Math.cos(4.35) * 35.5, z = lz + Math.sin(4.35) * 35.5, g = gh(x, z);
    stand(x, z, 1.2, [P(x, g - 0.05, z, 3.6, 0.62, 1.4, C.roofRed, sh('round', DT)), P(x, g + 0.55, z, 3.2, 0.08, 0.1, C.woodDark, DG), P(x - 1.2, g - 0.02, z + 0.9, 0.08, 0.06, 1.9, C.wood, DG), P(x - 0.9, g - 0.02, z + 1, 0.08, 0.06, 1.9, C.wood, DG)]); }
  p.add(P(lx - 13, -1.4, lz - 13, 0.16, 2, 0.16, C.woodDark, sh('cyl', DG)), P(lx - 13, 0.6, lz - 13, 1.1, 0.06, 0.9, C.wood, DG), P(lx - 13, 0.66, lz - 13, 0.7, 0.5, 0.6, C.wallYellow, DG), P(lx - 13, 1.16, lz - 13, 0.9, 0.36, 0.8, C.roofRed, sh('prismX', DG)), P(lx - 13, 0.74, lz - 12.69, 0.24, 0.26, 0.02, C.black, sh('sphere', DG)));

  // --- The school: a base course, pilasters between the windows, sills and heads, a cornice, clipped hedges under the classrooms,
  // a rack of bicycles, a noticeboard, honours on the front path -----------------------------------------------------
  const sx0 = 18, sx1 = 62, zf = 142, sF = 0.2, face = zf - 0.125, base = shade(C.wallCream, -0.22), mould = shade(C.trim, -0.04);
  for (const [a, b] of [[sx0, 38.5], [41.5, sx1]] as const) p.add(P((a + b) / 2, sF, face - 0.02, b - a, 0.55, 0.05, base, DG), P((a + b) / 2, sF + 0.55, face - 0.03, b - a, 0.07, 0.07, mould, DG), P((a + b) / 2, sF + 2.95, face - 0.03, b - a, 0.25, 0.07, mould, DG));
  for (let i = 0; i < 5; i++) for (const from of [19.5, 44.9]) {
    const m = from + i * 3.4 + 1;
    p.add(P(m, sF + 0.82, face - 0.05, 2.3, 0.08, 0.12, mould, DG), P(m, sF + 2.4, face - 0.035, 2.3, 0.14, 0.08, mould, DG), P(m - 1.08, sF + 0.9, face - 0.03, 0.1, 1.5, 0.07, mould, DG), P(m + 1.08, sF + 0.9, face - 0.03, 0.1, 1.5, 0.07, mould, DG));
    if (i < 4) p.add(P(m + 1.7, sF + 0.62, face - 0.04, 0.5, 2.33, 0.09, shade(C.wallCream, -0.08), DG));
    stand(m, zf - 0.85, 0.42, [P(m, 0, zf - 0.85, 2.6, 0.78, 0.8, C.hedge, sh('round', DT)), P(m - 0.5, 0.6, zf - 0.85, 1.2, 0.3, 0.7, shade(C.hedge, 0.1), sh('round', DG)), P(m, 0.002, zf - 0.85, 3.1, 0.05, 1.2, 0x7a6250, DG)]);
  }
  for (const x of [sx0 + 0.3, 38.2, 41.8, sx1 - 0.3]) p.add(P(x, sF, face - 0.05, 0.6, 3.2, 0.11, shade(C.wallCream, -0.08), DG), P(x, sF + 3, face - 0.06, 0.74, 0.2, 0.13, mould, DG), P(x, sF, face - 0.06, 0.74, 0.6, 0.13, base, DG));
  // The side walls and the tall back range get the base course and a band at each ceiling.
  for (const [x, n] of [[sx0 - 0.125, -1], [sx1 + 0.125, 1]] as const) {
    p.add(P(x + n * 0.02, sF, 151, 0.05, 0.55, 18, base, DG), P(x + n * 0.03, sF + 0.55, 151, 0.07, 0.07, 18, mould, DG), P(x + n * 0.03, sF + 5.3, 155.6, 0.07, 0.3, 8.8, mould, DG), P(x + n * 0.03, sF + 2.95, 146.6, 0.07, 0.25, 9.2, mould, DG));
    for (const z of [151.2, 159.7]) p.add(P(x + n * 0.05, sF, z, 0.11, 5.6, 0.6, shade(C.wallCream, -0.08), DG));
  }
  p.add(P(40, sF, 160.125 + 0.02, 44, 0.55, 0.05, base, DG), P(40, sF + 5.3, 160.125 + 0.03, 44, 0.3, 0.07, mould, DG));
  for (let x = 20; x < 62; x += 6) p.add(P(x, sF, 160.125 + 0.05, 0.6, 5.6, 0.11, shade(C.wallCream, -0.08), DG));
  // Bicycles in their rack, a noticeboard under a little roof, the year the school was built set in the path.
  if (stand(33, 138.2, 0.5, [P(33, 0, 138.2, 4.6, 0.75, 0.08, C.metal, DT)])) {
    for (let i = 0; i < 5; i++) {
      const x = 31.1 + i * 0.95, color = BRIGHT[(i * 3) % BRIGHT.length]!;
      p.add(P(x, 0, 138.2, 0.06, 0.8, 0.5, C.metalDark, DG));
      if (i === 2) continue;
      p.add(P(x + 0.3, 0, 137.75, 0.06, 0.62, 0.62, C.tyre, sh('sphere', DG)), P(x + 0.3, 0, 138.75, 0.06, 0.62, 0.62, C.tyre, sh('sphere', DG)), P(x + 0.3, 0.42, 138.25, 0.06, 0.08, 0.9, color, DG), P(x + 0.3, 0.3, 138.05, 0.06, 0.34, 0.07, color, DG), P(x + 0.3, 0.72, 138.6, 0.2, 0.06, 0.26, C.black, DG), P(x + 0.3, 0.8, 137.82, 0.46, 0.05, 0.05, C.metalDark, DG));
    }
  }
  if (stand(46.2, 137.2, 0.4, [P(45.3, 0, 137.2, 0.12, 2.1, 0.12, C.woodDark, DT), P(47.1, 0, 137.2, 0.12, 2.1, 0.12, C.woodDark, DT), P(46.2, 0.9, 137.2, 1.8, 1.1, 0.1, K.cork, DT)])) {
    p.add(P(46.2, 2.05, 137.2, 2.3, 0.3, 0.6, C.roofRed, sh('prismX', DG)));
    for (let i = 0; i < 6; i++) p.add(P(45.6 + (i % 3) * 0.6, 1.05 + Math.floor(i / 3) * 0.5, 137.14, 0.42, 0.36, 0.02, [C.trim, C.yellow, C.wallBlue, C.pink, C.trim, C.lime][i]!, DG));
  }
  for (let i = 0; i < 4; i++) p.add(P(39.1 + i * 0.6, 0.05, 133, 0.42, 0.055, 0.8, C.trim, DG));

  // --- The observatory: a plinth course, pilasters, tall blind windows with keystones on the three back walls, bronze by the
  // door ------------------------------------------------------------------------------
  const ox = HILL.x, oz = HILL.z, oy = gh(ox, oz), oF = 0.2, stoneD = shade(C.trim, -0.16);
  for (const [alongX, n] of [[true, 1], [true, -1], [false, 1], [false, -1]] as const) {
    const on = (t: number, y0: number, len: number, hh: number, proud: number, color: number, extra: X = DG): Block =>
      alongX ? P(ox + t, oy + oF + y0, oz + n * (7.15 + proud / 2), len, hh, proud, color, extra) : P(ox + n * (7.15 + proud / 2), oy + oF + y0, oz + t, proud, hh, len, color, extra);
    const front = alongX && n > 0;
    for (const [a, b] of front ? [[-7.2, -1.5], [1.5, 7.2]] : [[-7.2, 7.2]]) p.add(on((a! + b!) / 2, 0, b! - a!, 0.7, 0.06, stoneD), on((a! + b!) / 2, 0.7, b! - a!, 0.09, 0.09, C.trim));
    for (const t of [-6.85, -2.4, 2.4, 6.85]) p.add(on(t, 0, 0.7, 5.6, 0.1, shade(C.trim, -0.07)), on(t, 0, 0.84, 0.8, 0.13, stoneD), on(t, 3.95, 0.84, 0.26, 0.13, C.trim));
    for (const t of front ? [-4.6, 4.6] : [-4.6, 0, 4.6]) {
      p.add(on(t, 1.2, 1.5, 2.5, 0.05, stoneD), on(t, 1.3, 1.26, 2.3, 0.06, C.glassDark), on(t, 3.5, 1.26, 0.66, 0.06, C.glassDark, sh('dome', DG)), on(t, 1.3, 0.06, 2.3, 0.075, C.trim), on(t, 2.4, 1.26, 0.06, 0.075, C.trim), on(t, 1.08, 1.8, 0.12, 0.16, C.trim), on(t, 4.05, 0.3, 0.32, 0.1, C.trim));
    }
  }
  p.add(P(ox + 1.75, oy + oF + 1.2, oz + 7.19, 0.5, 0.66, 0.04, 0xb08d57, DG), P(ox + 1.75, oy + oF + 1.62, oz + 7.2, 0.36, 0.06, 0.04, shade(0xb08d57, -0.3), DG), P(ox + 1.75, oy + oF + 1.42, oz + 7.2, 0.36, 0.06, 0.04, shade(0xb08d57, -0.3), DG));
  return p;
}

export function buildWorld(): World {
  resetProps();
  const b: Block[] = [];
  const rng = new Rng(4242);
  const oy = groundHeight(HILL.x, HILL.z), jx = 150, jz = 160, fx = -160, fz = 130;
  // Places and hangouts are listed in the order the town is built: home, downtown, the outskirts, the academy. The portal dial follows it.
  const places: Place[] = [{ name: 'Garage lab', x: 13, z: 9 }];
  const hangouts: World['hangouts'] = [{ x: 0, z: 26, alien: false }, { x: 28, z: 14.4, alien: false }];

  // --- The house lot -----------------------------------------------------
  b.push(...clearLiftShaft(buildHouse())); // the lift to the bunker stands in the garage: see bunker.ts
  b.push(...wall('x', -14, -9.6, 19, 0, 1.0, 0.15, C.trim, [], { breakable: true }));
  b.push(P(-10.6, 0, -4, 0.9, 1.2, 20, C.hedge, { shape: 'round' }), P(20.6, 0, -4, 0.9, 1.2, 20, C.hedge, { shape: 'round' }), ...tree(-6.5, 11.3, 0.9));
  b.push(P(2.2, 0, 12.6, 0.16, 1, 0.16, C.woodDark), P(2.2, 1, 12.6, 0.32, 0.3, 0.6, C.teal, { shape: 'round', ghost: true }), P(2.38, 1.2, 12.6, 0.03, 0.2, 0.12, C.red, DG));

  // --- Streets, the hill road, turning circles ---------------------------
  b.push(...streets(), ...slopeRoad(HILL.x, -56, HILL.x, HILL.z + 17), box(HILL.x, oy + 0.02, HILL.z + 11.5, 22, 0.04, 10, C.road, { shape: 'round', ghost: true }));
  for (const [x, z] of [[-62, -142], [90, 164], [-60, 204]] as const) b.push(box(x, 0.01, z, 25, 0.02, 25, C.sidewalk, { shape: 'cyl', ghost: true }), box(x, 0.02, z, 21, 0.04, 21, C.road, { shape: 'cyl', ghost: true }), P(x, 0, z, 5, 0.25, 5, C.grassDark, { shape: 'cyl' }), ...tree(x, z, 0.9, C.leafAlt));

  // --- Homes -------------------------------------------------------------
  /** A row of n homes between `from` and `to` whose sidewalk edge is the line `front`; q says which way they face. */
  const homes: Spot[] = [];
  const row = (from: number, to: number, front: number, q: Q, n: number, depth: number, rear = false): void => {
    const lot = (to - from) / n, c = front + (q < 2 ? -SETBACK : SETBACK);
    for (let i = 0; i < n; i++) {
      const t = from + lot * (i + 0.5);
      const h = buildHome(rng, lot, depth, rear), hx = q & 1 ? c : t, hz = q & 1 ? t : c;
      b.push(...at(h.blocks, hx, hz, q), ...at(h.extras, hx, hz, q));
      homes.push(spot(h.front.x, h.front.z, Math.PI, hx, hz, q));
    }
  };
  for (const [x0, x1, n] of [[-93, -47, 2], [-33, -11, 1], [21, 38, 1], [52, 83, 2], [97, 143, 2], [157, 193, 2]] as const) row(x0, x1, 13.3, 0, n, 22, true); // Hollow Lane, north side
  for (const [x0, x1, n] of [[-93, -47, 2], [-33, 38, 4], [52, 83, 2]] as const) row(x0, x1, -33.3, 2, n, 18.5, true); // Dull Street, south side
  for (const [x0, x1, n] of [[-93, -47, 2], [-33, 38, 4]] as const) row(x0, x1, -46.7, 0, n, 30, true); // Dull Street, north side: long gardens down to Lake Road
  for (const [x0, x1, n] of [[22, 83, 3], [97, 193, 5]] as const) {
    row(x0, x1, 26.7, 2, n, 19.3, true); // Hollow Lane, south side
    row(x0, x1, 65.3, 0, n, 19.3); // Market Street
    row(x0, x1, 78.7, 2, n, 17.3, true);
    row(x0, x1, 113.3, 0, n, 17.3); // Scrap Row
  }
  row(-52, -12, 143.3, 1, 2, 21); row(-52, -12, 156.7, 3, 2, 21); // Hill Road
  row(-131, -93, -68.7, 1, 2, 22.5); row(-131, -93, -55.3, 3, 2, 21.5); // Mallard Court
  b.push(...at(home(rng, 19, 19, false), -83.5, -146, 1), ...at(home(rng, 19, 19, false), -40.5, -146, 3), ...at(home(rng, 22, 19, true), -62, -164, 0));
  row(128, 152, 83.3, 1, 1, 16); row(128, 152, 96.7, 3, 1, 16); // Settlement Court, a fence away from the junkyard
  b.push(...at(home(rng, 22, 19, true), 90, 186, 2));

  // --- Downtown: Main Street, the green, town hall, the south end (shops.ts) ---
  const dt = downtown(rng);
  b.push(...dt.blocks);
  places.push(...dt.places);
  hangouts.push(...dt.hangouts);
  places.push(
    { name: 'School', x: 40, z: 134 },
    { name: 'Junkyard', x: jx, z: jz - 36 },
    { name: 'Lake pier', x: LAKE.x + 44, z: LAKE.z },
    { name: 'Crash site', x: fx + 10, z: fz - 10 },
    { name: 'Observatory', x: HILL.x, z: HILL.z + 12, y: oy },
    { name: 'Park', x: -5, z: -110 },
  );
  hangouts.push(
    { x: 40, z: 134, alien: false }, { x: 62, z: 134, alien: false },
    { x: jx, z: jz - 36, alien: true }, { x: LAKE.x + 40, z: LAKE.z + 5, alien: false }, { x: fx + 9, z: fz - 9, alien: true }, { x: fx - 8, z: fz + 8, alien: true },
    { x: HILL.x, z: HILL.z + 13, alien: false }, { x: -5, z: -110, alien: false }, { x: -150, z: 6, alien: true },
  );

  // --- The places out of the centre, each on its own dice ------------------
  const parts = [school(new Rng(4301)), junkyard(new Rng(4302)), lakeside(new Rng(4303)), crashSite(new Rng(4304)), observatory(new Rng(4305)), park(new Rng(4306)), utilities(new Rng(4307)), billboardLot(new Rng(4308))];
  parts.push(finishing(new Rng(4309), parts));
  parts.push(landmarks(new Rng(4310), parts));
  for (const part of parts) for (const k of part.blocks) b.push(k);

  // --- Out of town: community hall, the track to the tower, motel, billboards ---
  b.push(...at(communityHall(), 67.5, -63), box(84, 0.03, -59.5, 12, 0.05, 25, C.asphalt, G), ...at(car(C.wallSage), 82, -58, 0), ...at(car(C.trim, true, 2), 86, -66, 2), ...sign(57, -49, 3, C.lamp, 1.4));
  b.push(box(-29.75, 0.03, -192, 131.5, 0.05, 4.5, C.sand, G), ...at(motel(rng), -152, -8));
  b.push(...at(billboard(3), 196, 133, 3), ...at(billboard(2), -72, 153, 1), ...at(billboard(3), -112, -160, 1));
  b.push(P(-201.5, 0, 20, 0.4, 1, 9, C.trim), P(-201.3, 0.35, 20, 0.1, 0.35, 9, C.red, { ghost: true, glow: true })); // where the lane gives up

  // --- Power lines along the back fences (the kerbs are furnished by streetlife.ts) ---
  const powerLine = (z: number, x0: number, x1: number): void => {
    const n = Math.round((x1 - x0) / 28), step = (x1 - x0 - 4) / n;
    for (let i = 0; i <= n; i++) {
      const x = x0 + 2 + i * step;
      b.push(P(x, 0, z, 0.3, 8, 0.3, C.woodDark, { shape: 'cyl' }), P(x, 7.2, z, 0.14, 0.14, 2.4, C.woodDark, G));
      if (i) for (const s of [-1, 1]) b.push(P(x - step / 2, 7.35, z + s, step, 0.04, 0.04, C.black, G));
      if (i % 2) b.push(P(x + 0.4, 5.6, z, 0.5, 0.9, 0.5, C.metal, { shape: 'cyl', ghost: true }));
    }
  };
  for (const [z, x0, x1] of [[-12.4, -93, -47], [-12.4, 52, 83], [-11.5, 97, 121], [46.3, 22, 83], [46.3, 97, 193], [96.3, 22, 83], [96.3, 97, 193]] as const) powerLine(z, x0, x1);

  // --- Street life (streetlife.ts): before the greenery, so nothing grows through it; on its own dice, so it never reshuffles the rest ---
  const life = streetLife(new Rng(4243), b, [...dt.doors, ...homes]);
  for (const k of life.blocks) b.push(k);

  // --- Greenery: forest in the south-west, pines up north and on the hill, trees and shrubs wherever nothing else is ---
  const taken = new Taken();
  taken.add(b);
  for (const [x0, x1, z0, z1] of [[-38, 8, 27, 65], [-30, 0, 78, 92], [-11, 21, -14, 14], [jx - 36, jx + 36, jz - 31, jz + 31], [-28, 45, -150, -92], [-154, -146, 114, 122], [54, 62, 128, 136], [-70, -62, 164, 176], [-98, -90, -98, -90], [6, 67, 127, 214], [-40, -20, -194, -172], [24, 42, -204, -194], [-198, -175, 27, 43], [-124, -104, -112, -60], [-7, 7, -252, -192]] as const) taken.rect(x0, x1, z0, z1);
  const grow = (n: number, x0: number, x1: number, z0: number, z1: number, make: (x: number, z: number, i: number) => Block[]): void => {
    for (let i = 0; i < n; i++) {
      const x = rng.range(x0, x1), z = rng.range(z0, z1), from = b.length;
      if (taken.has(x, z) || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r - 6 || Math.hypot(x - fx, z - fz) < 17 || (x > fx + 9 && x < fx + 36 && Math.abs(z - fz) < 14) || Math.hypot(x - HILL.x, z - HILL.z) < 24) continue;
      b.push(...make(x, z, i));
      taken.add(b, from, 0.5);
    }
  };
  // One in five of the leafy ones is a birch or a poplar, by the spot it stands on: the dice are rolled the same either way.
  const leafy = (x: number, z: number): Block[] => {
    const s = rng.range(0.9, 1.5), color = rng.pick([C.leaf, C.leaf, C.leafAlt, C.autumn]), kind = Math.abs(Math.round(x * 7 + z * 13)) % 10;
    return kind === 0 ? birch(x, z, s) : kind === 1 ? poplar(x, z, s * 0.9) : tree(x, z, s, color);
  };
  grow(210, -244, -96, 30, 244, (x, z, i) => (i % 4 ? pine(x, z, rng.range(0.9, 1.7)) : tree(x, z, rng.range(1, 1.5)).slice(0, 2)));
  grow(80, -95, 70, -246, -156, (x, z, i) => (i % 5 ? pine(x, z, rng.range(0.9, 1.6)) : leafy(x, z)));
  grow(45, LAKE.x - 75, LAKE.x + 44, LAKE.z - 75, LAKE.z + 50, (x, z, i) => (i % 3 ? pine(x, z, rng.range(0.9, 1.4)) : tree(x, z, rng.range(0.9, 1.3), C.leafAlt)));
  grow(60, 50, 246, -246, -50, (x, z) => pine(x, z, rng.range(0.9, 1.6)));
  grow(150, -244, 244, -244, 244, (x, z, i) => (i % 5 ? leafy(x, z) : pine(x, z, rng.range(0.9, 1.5))));
  // Shrubs, like the boulders below: the bush you see is round, the bush you bump into is the box that fits inside it.
  grow(60, -240, 240, -240, 240, (x, z) => {
    const w = rng.range(1.2, 2.2), h = rng.range(0.9, 1.5), d = rng.range(1.2, 2.2), g = groundHeight(x, z) - 0.2;
    return [P(x, g, z, w, h, d, C.hedge, { shape: 'sphere', ghost: true }), P(x, g + h * 0.14, z, w * 0.64, h * 0.7, d * 0.64, C.hedge)];
  });
  // Boulders: the stone you see is round, the stone you bump into is the box that fits inside it.
  grow(40, -230, 230, -230, 230, (x, z) => {
    const w = rng.range(1, 2.4), h = rng.range(0.6, 1.4), d = rng.range(1, 2.4), g = groundHeight(x, z) - 0.2;
    return [P(x, g, z, w, h, d, C.concrete, { shape: 'sphere', ghost: true }), P(x, g + h * 0.16, z, w * 0.62, h * 0.68, d * 0.62, C.concrete)];
  });

  // --- Ground cover, on its own dice: meadow patches, wild flowers, stones; ferns, toadstools, logs and stumps under the pines.
  // All of it keeps to open ground (nothing built, paved or planted there) and all but the logs and stumps is only looked at.
  const wild = new Rng(4399), GC: X = { ghost: true, detail: true };
  const open = (x: number, z: number): boolean => !taken.has(x, z) && Math.hypot(x - LAKE.x, z - LAKE.z) > LAKE.r - 12 && Math.hypot(x - fx, z - fz) > 17 && !(x > fx + 9 && x < fx + 36 && Math.abs(z - fz) < 14) && Math.hypot(x - HILL.x, z - HILL.z) > 20;
  const strew = (n: number, x0: number, x1: number, z0: number, z1: number, make: (x: number, z: number, i: number) => Block[], claim = false): void => {
    for (let i = 0; i < n; i++) {
      const x = wild.range(x0, x1), z = wild.range(z0, z1), from = b.length;
      if (!open(x, z)) continue;
      b.push(...make(x, z, i));
      if (claim) taken.add(b, from, 0.5);
    }
  };
  const WILD = [C.trim, C.yellow, C.pink, C.violet, C.tangerine] as const;
  const meadow = (x: number, z: number, i: number): Block[] => {
    const g = groundHeight(x, z), flat = Math.abs(groundHeight(x + 1.2, z) - g) + Math.abs(groundHeight(x, z + 1.2) - g) < 0.02, w = wild.range(1.8, 3.4), o: Block[] = [];
    if (flat) o.push(P(x, g - 0.1, z, w, 0.11, w * wild.range(0.6, 1), shade(C.grassDark, 0.12), { shape: 'cyl', ...GC }));
    o.push(...tuft(x + wild.range(-0.6, 0.6), z + wild.range(-0.5, 0.5), wild.range(0.8, 1.4)), ...tuft(x + wild.range(-1, 1), z + wild.range(-0.8, 0.8), wild.range(0.6, 1.1), C.leaf));
    if (i % 3 === 0) o.push(...flowers(x + wild.range(-0.8, 0.8), z + wild.range(-0.6, 0.6), wild.pick(WILD), 3));
    return o;
  };
  strew(260, -200, 200, -200, 200, meadow);
  strew(130, -244, 244, -244, 244, meadow);
  strew(200, -220, 220, -220, 220, (x, z) => { // a drift of wild flowers, all of one colour
    const color = wild.pick(WILD), o: Block[] = [];
    for (let k = 0; k < 3; k++) o.push(...flowers(x + wild.range(-0.9, 0.9), z + wild.range(-0.9, 0.9), color, 2));
    return o;
  });
  strew(110, -240, 240, -240, 240, (x, z) => { const w = wild.range(0.25, 0.6); return [P(x, groundHeight(x, z) - w * 0.2, z, w, w * 0.6, w * 0.8, wild.pick([C.concrete, C.stone]), { shape: 'sphere', ...GC })]; });
  const woods: readonly [number, number, number, number][] = [[-244, -100, 34, 244], [-95, 70, -246, -158], [50, 246, -246, -52]];
  for (const [x0, x1, z0, z1] of woods) {
    const area = ((x1 - x0) * (z1 - z0)) / 30000;
    strew(Math.round(46 * area), x0, x1, z0, z1, (x, z) => [...tuft(x, z, wild.range(1.5, 2.2), C.leaf), ...tuft(x + 0.5, z + 0.3, wild.range(1, 1.6), C.hedge)]); // ferns
    strew(Math.round(34 * area), x0, x1, z0, z1, (x, z) => { // toadstools
      const g = groundHeight(x, z), o: Block[] = [];
      for (let k = 0; k < 3; k++) { const dx = wild.range(-0.4, 0.4), dz = wild.range(-0.4, 0.4), s = wild.range(0.6, 1.2); o.push(P(x + dx, g - 0.02, z + dz, 0.07 * s, 0.2 * s, 0.07 * s, C.trim, { shape: 'cyl', ...GC }), P(x + dx, g + 0.15 * s, z + dz, 0.26 * s, 0.14 * s, 0.26 * s, k ? C.red : C.tangerine, { shape: 'dome', ...GC })); }
      return o;
    });
    strew(Math.round(12 * area), x0, x1, z0, z1, (x, z, i) => { // a fallen log or a stump: these you do bump into
      const g = groundHeight(x, z), bark = shade(C.trunk, -0.12);
      if (Math.abs(groundHeight(x + 1.5, z) - g) + Math.abs(groundHeight(x, z + 1.5) - g) > 0.12) return [];
      if (i % 2) return [P(x, g - 0.08, z, 0.7, 0.55, 0.7, bark, { shape: 'cyl', detail: true }), P(x, g + 0.47, z, 0.56, 0.02, 0.56, C.floorWood, { shape: 'cyl', ...GC }), P(x, g + 0.47, z, 0.26, 0.025, 0.26, C.wood, { shape: 'cyl', ...GC })];
      const alongX = i % 4 === 0, len = wild.range(2.2, 3.6);
      return [P(x, g - 0.05, z, alongX ? len : 0.5, 0.5, alongX ? 0.5 : len, bark, { shape: 'round', detail: true }), P(x + (alongX ? len / 2 : 0), g + 0.02, z + (alongX ? 0 : len / 2), alongX ? 0.03 : 0.36, 0.36, alongX ? 0.36 : 0.03, C.floorWood, { shape: 'sphere', ...GC }), ...tuft(x + 0.4, z + 0.4, 1, C.leaf)];
    }, true);
  }

  b.push(box(LAKE.x, -0.45, LAKE.z, LAKE.r * 1.86, 0.1, LAKE.r * 1.86, C.water, { shape: 'cyl', ghost: true }));

  // --- The academy on the crag (castle.ts), then the pocket dimensions ---
  b.push(...buildCastle());
  places.push(...CASTLE.places);
  hangouts.push(...CASTLE.hangouts);
  b.push(...buildDimensions());
  for (const k of buildBunker()) b.push(k); // the ten floors under the garage (far-off halls of their own) and the lift cabin
  // Spots: street life first, then the places; whatever downtown hands out on top of its doors comes along too.
  const more = dt as { seats?: Spot[]; stalls?: Spot[] };
  const seats: Spot[] = [...life.seats, ...parts.flatMap((part) => part.seats), ...(more.seats ?? [])];
  const stalls: Spot[] = [...life.stalls, ...parts.flatMap((part) => part.stalls), ...(more.stalls ?? [])];
  // Somebody serves in every shop, and now and then somebody is being served: a keeper's post behind each counter
  // (looking at the customer) and a place to stand across it, a step back from the stools.
  for (const c of dt.counters) {
    stalls.push({ ...c, name: `${c.name} (seller)`, inside: true });
    const floor = c.y ?? groundHeight(c.x, c.z);
    for (const far of [2.1, 2.5, 1.75, 2.9]) {
      const x = c.x + Math.sin(c.yaw) * far, z = c.z + Math.cos(c.yaw) * far;
      let carried = false, free = true;
      for (const k of b) {
        if (k.ghost || Math.abs(k.x - x) >= k.w / 2 + 0.3 || Math.abs(k.z - z) >= k.d / 2 + 0.3) continue;
        const top = k.y + k.h / 2;
        if (top > floor + 0.4 && k.y - k.h / 2 < floor + 1.85) { free = false; break; }
        if (Math.abs(top - floor) < 0.06 && Math.abs(k.x - x) < k.w / 2 && Math.abs(k.z - z) < k.d / 2) carried = true;
      }
      if (!free || !carried) continue;
      stalls.push({ ...c, x, z, y: floor, yaw: c.yaw + Math.PI, name: `${c.name} (customer)`, inside: true });
      break;
    }
  }
  // The city across the river, added last so nothing above (stalls, props) is placed against it.
  const city = buildCity();
  b.push(...city.blocks);
  return { blocks: b, ground: groundHeight, extent: TOWN_EXTENT, bounds: BOUNDS, places, hangouts, seats, stalls, doors: [...dt.doors, ...city.doors], acts: city.acts, homes };
}

/** The out-of-centre places on their own, for the block viewer and the tests: no homes, no downtown, no greenery. */
export function previewPlaces(): Block[] {
  const parts = [school(new Rng(4301)), junkyard(new Rng(4302)), lakeside(new Rng(4303)), crashSite(new Rng(4304)), observatory(new Rng(4305)), park(new Rng(4306)), utilities(new Rng(4307)), billboardLot(new Rng(4308))];
  parts.push(finishing(new Rng(4309), parts));
  parts.push(landmarks(new Rng(4310), parts));
  return parts.flatMap((part) => part.blocks);
}
