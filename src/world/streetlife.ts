import { Rng } from '../core/rng';
import type { Block } from './blocks';
import { BENCH_SEATS, CAR_COLORS, G, P, STREETS, at, bench, car, lamp, road, shade, spot, strip, type Q, type Spot, type Street } from './kit';
import { C } from './palette';
import { groundHeight } from './terrain';

/**
 * Everything that makes the streets look used: parked cars, bins, benches, bus stops, stalls, post boxes, clutter.
 * The prefabs come first (each built around the origin, on the surface it will stand on), then streetLife(), which stands them
 * along every street and in the public spaces, keeping clear of whatever is already there, of driveways and of the traffic.
 */

export interface StreetLife {
  blocks: Block[];
  /** Places to sit down, facing the way a sitter looks. */
  seats: Spot[];
  /** Spots where people stand and wait or queue (bus stops, carts, crossings), facing what they wait for. */
  stalls: Spot[];
}

// --- Measures of a street (kit.road): 9 m of road, kerbs 4.5 m from the centre line, 2.2 m of sidewalk beyond ---
/** Kerb to centre line. */
export const KERB = 4.5;
/** Centre line of the strip along the kerb where street furniture stands. Nothing solid there reaches past WALK. */
export const FURNITURE = 4.92;
/** Where the walking strip begins: from here to the back of the sidewalk (6.7) stays clear, 1.4 m wide. */
export const WALK = 5.3;
/** Centre of a parked car. Its body is at most 1.78 m wide, so it stays more than 2.6 m from the centre line. */
export const PARKING = 3.5;
/** Top of a sidewalk slab. */
export const PAVE = 0.12;

/** Flags: small and solid; small trim nobody bumps into; a small light. Structure-sized things carry none. */
const D = { detail: true } as const;
const T = { detail: true, ghost: true } as const;
const L = { detail: true, ghost: true, glow: true } as const;
const cyl = { shape: 'cyl', detail: true } as const;
const cylT = { shape: 'cyl', detail: true, ghost: true } as const;
const ball = { shape: 'sphere', detail: true, ghost: true } as const;
const soft = { shape: 'round', detail: true } as const;
const softT = { shape: 'round', detail: true, ghost: true } as const;
const BRIGHT = [C.red, C.blue, C.yellow, C.teal, C.tangerine, C.violet, C.pink, C.lime] as const;

/** Marks every block of a prefab as small clutter, drawn only close up. */
let propN = 0;
/** Where streetLife() starts numbering its props (whatever else is built before it numbers from 0). */
const LIFE_PROPS = 100000;
/** What a ride can knock flying: light kerb furniture, tagged as one prop per piece (game.ts runDown). */
export const PROP_KINDS = ['bin', 'recycling', 'wheelie', 'newsbox', 'meter', 'sign', 'cone', 'barrier', 'trolley'] as const;
export type PropKind = (typeof PROP_KINDS)[number];
/** Marks every block of one piece of light kerb furniture `prop:<kind>:<n>`, so a ride going fast enough can take it all away at once. */
/** Starts the prop count again: buildWorld calls it first, so the same props carry the same tags every time the town is built. */
export function resetProps(): void { propN = 0; }
export function loose(kind: PropKind, blocks: Block[]): Block[] {
  const tag = `prop:${kind}:${propN++}`;
  for (const b of blocks) b.tag = tag;
  return blocks;
}

export function small(blocks: Block[]): Block[] {
  for (const b of blocks) b.detail = true;
  return blocks;
}

// ---------------------------------------------------------------------------------------------------------------
// Prefabs. Kerb furniture is built with the road on its -z side and the walking strip on +z, x running along the kerb,
// and is never deeper than 0.76 m, so it fits between KERB and WALK.
// ---------------------------------------------------------------------------------------------------------------

/** A litter bin: a hooded drum (kind 0), a wire basket with something poking out (1), or a slatted park bin with a lid (2). */
export function bin(kind = 0, color: number = C.roofTeal): Block[] {
  if (kind === 1) return loose('bin', [P(0, 0, 0, 0.5, 0.74, 0.5, C.metalDark, cyl), P(0, 0.74, 0, 0.56, 0.05, 0.56, C.metal, cylT), P(0.06, 0.74, -0.04, 0.26, 0.16, 0.22, C.trim, ball), P(-0.1, 0.74, 0.08, 0.16, 0.12, 0.16, C.tangerine, ball)]);
  if (kind === 2) return loose('bin', [P(0, 0, 0, 0.56, 0.86, 0.56, C.wood, D), P(0, 0.86, 0, 0.5, 0.2, 0.5, C.black, T), P(0, 1.06, 0, 0.7, 0.1, 0.7, color, softT), P(0, 0.3, 0.285, 0.36, 0.3, 0.02, color, T)]);
  return loose('bin', [P(0, 0, 0, 0.52, 0.8, 0.52, color, cyl), P(0, 0.8, 0, 0.58, 0.08, 0.58, C.metalDark, cylT), P(0, 0.88, 0, 0.5, 0.26, 0.5, color, { shape: 'dome', ...T }), P(0, 0.5, 0.262, 0.3, 0.13, 0.02, C.black, T), P(0, 0.2, 0.262, 0.2, 0.2, 0.02, C.trim, ball)]);
}

/** Three sorting bins in a row. Nobody sorts. */
export function recycling(): Block[] {
  const o: Block[] = [];
  [C.blue, C.hedge, C.yellow].forEach((c, i) => o.push(P((i - 1) * 0.58, 0, 0, 0.52, 0.86, 0.52, c, soft), P((i - 1) * 0.58, 0.86, 0, 0.56, 0.07, 0.56, C.metalDark, softT), P((i - 1) * 0.58, 0.58, 0.262, 0.28, 0.1, 0.02, C.black, T)));
  return loose('recycling', o);
}

/** A wheelie bin, put out for collection. */
export function wheelie(color: number = C.hedge): Block[] {
  return loose('wheelie', [P(0, 0.06, 0, 0.56, 0.9, 0.62, color, soft), P(0, 0.96, 0.02, 0.6, 0.08, 0.68, color, softT), P(0, 0.9, -0.34, 0.5, 0.05, 0.08, C.black, T), P(-0.24, 0, -0.26, 0.06, 0.2, 0.2, C.tyre, ball), P(0.24, 0, -0.26, 0.06, 0.2, 0.2, C.tyre, ball)]);
}

/** A post box on a plinth. */
export function postBox(color: number = C.blue): Block[] {
  return [P(0, 0, 0, 0.44, 0.14, 0.4, C.metalDark, D), P(0, 0.14, 0, 0.56, 0.92, 0.5, color, soft), P(0, 0.98, 0, 0.56, 0.3, 0.5, color, { shape: 'dome', ...T }), P(0, 0.84, 0.252, 0.36, 0.06, 0.02, C.black, T), P(0, 0.44, 0.252, 0.32, 0.24, 0.02, C.trim, T), P(0, 0.5, 0.262, 0.22, 0.04, 0.01, C.black, T), P(0, 0.58, 0.262, 0.16, 0.04, 0.01, C.black, T)];
}

/** A newspaper box. The headline has not changed in years. */
export function newsBox(color: number = C.yellow): Block[] {
  return loose('newsbox', [P(0, 0, 0, 0.14, 0.5, 0.14, C.metalDark, D), P(0, 0, 0, 0.34, 0.05, 0.3, C.metalDark, T), P(0, 0.45, 0, 0.5, 0.62, 0.42, color, soft), P(0, 0.6, 0.212, 0.36, 0.34, 0.02, C.trim, T), P(0, 0.82, 0.222, 0.28, 0.07, 0.01, C.black, T), P(0, 0.66, 0.222, 0.3, 0.1, 0.01, C.metal, T), P(0.19, 0.5, 0.212, 0.06, 0.1, 0.02, C.metal, T)]);
}

/** A parking meter. */
export function meter(): Block[] {
  return loose('meter', [P(0, 0, 0, 0.08, 1.05, 0.08, C.metalDark, cyl), P(0, 1.05, 0, 0.2, 0.3, 0.14, C.metal, softT), P(0, 1.18, 0.072, 0.12, 0.08, 0.01, C.lime, L)]);
}

/** A fire hydrant. */
export function hydrant(color: number = C.red): Block[] {
  return [P(0, 0, 0, 0.4, 0.06, 0.4, C.metalDark, cylT), P(0, 0, 0, 0.3, 0.6, 0.3, color, cyl), P(0, 0.6, 0, 0.34, 0.2, 0.34, color, { shape: 'dome', ...T }), P(0, 0.34, 0, 0.52, 0.13, 0.13, color, T), P(0, 0.3, 0.17, 0.16, 0.16, 0.08, C.metal, ball), P(0, 0.8, 0, 0.1, 0.07, 0.1, C.metal, cylT)];
}

/** A bollard with a reflective band. */
export function bollard(band: number = C.lamp): Block[] {
  return [P(0, 0, 0, 0.2, 0.86, 0.2, C.metalDark, cyl), P(0, 0.86, 0, 0.22, 0.12, 0.22, C.metalDark, { shape: 'dome', ...T }), P(0, 0.62, 0, 0.23, 0.1, 0.23, band, cylT)];
}

/** A planter trough with shrubs and whatever flowers the council could afford. */
export function planter(r: Rng, len = 1.6): Block[] {
  const o: Block[] = [P(0, 0, 0, len, 0.5, 0.66, r.pick([C.stone, C.woodDark, C.concrete, C.wallBrick]), D), P(0, 0.5, 0, len + 0.06, 0.06, 0.72, C.trim, T), P(0, 0.52, 0, len - 0.12, 0.06, 0.52, C.woodDark, T)];
  for (let x = -len / 2 + 0.35; x < len / 2 - 0.2; x += 0.55) {
    if (r.next() < 0.6) o.push(P(x, 0.5, r.range(-0.05, 0.05), 0.56, r.range(0.4, 0.7), 0.54, r.pick([C.hedge, C.leaf, C.leafAlt]), ball));
    else for (const dz of [-0.14, 0.14]) o.push(P(x + dz * 0.5, 0.52, dz, 0.24, 0.28, 0.24, r.pick([C.pink, C.yellow, C.violet, C.tangerine, C.trim]), ball));
  }
  return o;
}

/** A street tree in an iron grate, staked. The crown starts above head height. Structure-sized: trunk and crown are not detail. */
export function streetTree(r: Rng): Block[] {
  const h = r.range(2.9, 3.5), w = r.range(2.5, 3.2), leaf = r.pick([C.leaf, C.leaf, C.leafAlt, C.autumn, C.hedge]);
  return [
    P(0, 0.002, 0, 1.3, 0.012, 0.74, C.metalDark, T), P(0, 0.004, 0, 0.5, 0.014, 0.5, C.woodDark, cylT),
    P(0, 0, 0, 0.26, h, 0.26, C.trunk, { shape: 'cyl' }), P(0, h - 0.55, 0, w, w * 0.82, w, leaf, { shape: 'sphere', ghost: true }), P(0.4, h + w * 0.32, -0.3, w * 0.62, w * 0.56, w * 0.62, leaf, { shape: 'sphere', ghost: true }),
    P(-w * 0.34, h - 0.1, w * 0.22, w * 0.56, w * 0.5, w * 0.56, shade(leaf, -0.16), ball), P(w * 0.3, h + 0.1, w * 0.3, w * 0.52, w * 0.46, w * 0.52, leaf, ball), P(-0.15, h + w * 0.42, 0.2, w * 0.5, w * 0.4, w * 0.5, shade(leaf, 0.14), ball),
    P(-0.34, 0, 0, 0.05, 1.2, 0.05, C.wood, T), P(0.34, 0, 0, 0.05, 1.2, 0.05, C.wood, T), P(0, 1.02, 0, 0.72, 0.05, 0.03, C.black, T),
  ];
}

/** A bicycle standing along x. The wheels are the solid part. */
export function bike(color: number): Block[] {
  const o: Block[] = [P(-0.52, 0, 0, 0.64, 0.64, 0.06, C.tyre, { shape: 'sphere', detail: true }), P(0.52, 0, 0, 0.64, 0.64, 0.06, C.tyre, { shape: 'sphere', detail: true }), P(-0.52, 0.07, 0, 0.5, 0.5, 0.07, C.wallGrey, ball), P(0.52, 0.07, 0, 0.5, 0.5, 0.07, C.wallGrey, ball)];
  o.push(P(0, 0.56, 0, 0.66, 0.05, 0.05, color, T), P(-0.26, 0.3, 0, 0.56, 0.05, 0.05, color, T), P(-0.14, 0.3, 0, 0.05, 0.56, 0.05, color, T), P(0.44, 0.3, 0, 0.05, 0.68, 0.05, color, T));
  o.push(P(0.42, 0.96, 0, 0.05, 0.05, 0.46, C.black, T), P(-0.16, 0.84, 0, 0.26, 0.06, 0.13, C.black, softT), P(0.06, 0.26, 0, 0.16, 0.16, 0.03, C.metal, ball));
  return o;
}

/** A row of n bike hoops along the kerb, some with bikes locked to them, one perhaps with only a wheel left. */
export function bikeRack(r: Rng, n = 3): Block[] {
  const o: Block[] = [];
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 1.9;
    o.push(P(x - 0.3, 0, 0, 0.05, 0.8, 0.05, C.metal, D), P(x + 0.3, 0, 0, 0.05, 0.8, 0.05, C.metal, D), P(x, 0.78, 0, 0.65, 0.05, 0.05, C.metal, D));
    const k = r.next();
    if (k < 0.62) o.push(...at(bike(r.pick(BRIGHT)), x, r.next() < 0.5 ? -0.15 : 0.15));
    else if (k < 0.74) o.push(P(x + 0.1, 0, 0.13, 0.64, 0.64, 0.06, C.tyre, { shape: 'sphere', detail: true }), P(x + 0.1, 0.26, 0.13, 0.14, 0.14, 0.08, C.metal, ball)); // the rest was not locked
  }
  return o;
}

/** A phone box. Somebody is always about to use it. Opens towards +z. */
export function phoneBooth(): Block[] {
  const o: Block[] = [P(0, 0, 0, 0.92, 0.08, 0.74, C.metalDark, D), P(0, 0.08, -0.04, 0.8, 2.06, 0.6, C.glassDark, D), P(0, 2.14, 0, 0.98, 0.2, 0.76, C.teal, softT), P(0, 2.34, 0, 0.5, 0.1, 0.4, C.teal, softT)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.push(P(sx * 0.42, 0.08, sz * 0.32, 0.07, 2.06, 0.07, C.teal, T));
  o.push(P(0, 1.94, 0.33, 0.8, 0.2, 0.03, C.lamp, L), P(0, 0.08, 0.33, 0.8, 0.5, 0.03, C.teal, T), P(0.14, 1.05, 0.27, 0.26, 0.44, 0.06, C.black, T), P(0.03, 1.22, 0.31, 0.08, 0.3, 0.06, C.metal, softT), P(-0.2, 1.1, 0.27, 0.2, 0.28, 0.03, C.trim, T));
  return o;
}

/** A grey cabinet full of other people's telephone calls. */
export function cabinet(): Block[] {
  return [P(0, 0, 0, 0.9, 1.15, 0.42, C.metal, D), P(0, 1.15, 0, 0.96, 0.05, 0.48, C.metalDark, T), P(0, 0.1, 0.212, 0.02, 0.95, 0.01, C.metalDark, T), P(0.2, 0.7, 0.215, 0.16, 0.16, 0.01, C.yellow, T), P(-0.22, 0.4, 0.215, 0.3, 0.22, 0.01, C.pink, T)];
}

/** A sign on a pole: 0 parking, 1 slow, 2 no waiting, 3 speed limit, 4 bus stop flag. The faces look along +x and -x. */
export function roadSign(kind = 0): Block[] {
  const o: Block[] = [P(0, 0, 0, 0.08, 2.9, 0.08, C.metal, cyl)];
  const face = (y: number, s: number, color: number, round: boolean): void => { o.push(P(0, y, 0, 0.05, s, s, color, round ? ball : T)); };
  if (kind === 0) { face(2.2, 0.6, C.blue, false); for (const s of [-1, 1]) o.push(P(s * 0.03, 2.3, -0.06, 0.01, 0.4, 0.1, C.trim, T), P(s * 0.03, 2.5, 0.04, 0.01, 0.2, 0.2, C.trim, T)); }
  else if (kind === 1) { face(2.15, 0.7, C.yellow, false); for (const s of [-1, 1]) o.push(P(s * 0.03, 2.3, -0.08, 0.01, 0.34, 0.12, C.black, T), P(s * 0.03, 2.3, 0.12, 0.01, 0.24, 0.1, C.black, T)); }
  else if (kind === 2) { face(2.15, 0.66, C.red, true); for (const s of [-1, 1]) o.push(P(s * 0.03, 2.25, 0, 0.01, 0.46, 0.46, C.trim, ball), P(s * 0.035, 2.43, 0, 0.01, 0.1, 0.44, C.red, T)); }
  else if (kind === 3) { face(2.15, 0.66, C.red, true); for (const s of [-1, 1]) o.push(P(s * 0.03, 2.23, 0, 0.01, 0.5, 0.5, C.trim, ball), P(s * 0.035, 2.36, -0.07, 0.01, 0.24, 0.1, C.black, T), P(s * 0.035, 2.36, 0.08, 0.01, 0.24, 0.14, C.black, T)); }
  else { face(2.25, 0.56, C.tangerine, true); for (const s of [-1, 1]) o.push(P(s * 0.03, 2.4, 0, 0.01, 0.2, 0.36, C.trim, softT), P(s * 0.03, 1.5, 0, 0.02, 0.6, 0.4, C.trim, T), P(s * 0.035, 1.9, 0, 0.01, 0.12, 0.3, C.tangerine, T)); }
  return loose('sign', o);
}

/** A stop sign with the two street names on top, facing +z. */
export function stopSign(r: Rng): Block[] {
  const o: Block[] = [P(0, 0, 0, 0.09, 3.1, 0.09, C.metal, cyl), P(0, 1.95, 0.02, 0.74, 0.74, 0.05, C.trim, ball), P(0, 1.99, 0.03, 0.66, 0.66, 0.05, C.red, ball), P(0, 2.26, 0.06, 0.46, 0.12, 0.01, C.trim, T), P(0, 1.95, -0.02, 0.7, 0.7, 0.03, C.metal, ball)];
  o.push(P(0, 2.82, 0, 1, 0.2, 0.04, C.roofTeal, T), P(0, 3.04, 0, 0.04, 0.2, 1, C.roofTeal, T));
  for (const s of [-1, 1]) o.push(P(r.range(-0.1, 0.1), 2.88, s * 0.022, r.range(0.5, 0.75), 0.08, 0.01, C.trim, T), P(s * 0.022, 3.1, r.range(-0.1, 0.1), 0.01, 0.08, r.range(0.5, 0.75), C.trim, T));
  return o;
}

/**
 * A traffic light at a corner: the pole at the origin, the arm reaching along -x over the lanes it governs, the heads facing +z
 * (towards the traffic that has to stop). `go` lights the green lamp instead of the red.
 */
export function trafficLight(go: boolean): Block[] {
  const o: Block[] = [P(0, 0, 0, 0.2, 5.5, 0.2, C.metalDark, { shape: 'cyl' }), P(0, 0, 0, 0.36, 0.6, 0.36, C.metalDark, cyl), P(-1.75, 5.2, 0, 3.5, 0.13, 0.13, C.metalDark, G), P(0, 5.5, 0, 0.26, 0.14, 0.26, C.metalDark, { shape: 'dome', ...T })];
  const head = (x: number, y: number, z: number): void => {
    o.push(P(x, y, z, 0.38, 1.02, 0.3, C.black, softT), P(x, y - 0.04, z - 0.02, 0.5, 1.1, 0.04, C.yellow, T));
    [C.lime, C.yellow, C.red].forEach((c, i) => { const on = go ? i === 0 : i === 2; o.push(P(x, y + 0.09 + i * 0.3, z + 0.14, 0.22, 0.22, 0.06, on ? c : C.metalDark, on ? { shape: 'sphere', ...L } : ball)); });
  };
  head(-3.2, 4.1, 0.02); head(0, 2.9, 0.24);
  // The walker's lamp faces the kerb opposite (-x), with a button to press and be ignored by.
  o.push(P(-0.2, 2.3, 0, 0.14, 0.42, 0.3, C.black, softT), P(-0.275, 2.42, 0, 0.01, 0.16, 0.16, go ? C.red : C.lime, L), P(-0.13, 1.1, 0, 0.08, 0.2, 0.14, C.yellow, T), P(-0.175, 1.16, 0, 0.02, 0.06, 0.06, C.metal, ball));
  return o;
}

/** A traffic cone. Its body is one block, so a bulked-up player can send it flying. */
export function cone(): Block[] {
  return loose('cone', [P(0, 0, 0, 0.34, 0.56, 0.34, C.tangerine, { shape: 'cone', detail: true, breakable: true }), P(0, 0, 0, 0.42, 0.04, 0.42, C.tangerine, T)]);
}

/** A striped barrier on two feet, along x. */
export function barrier(len = 2): Block[] {
  const o: Block[] = [P(0, 0.62, 0, len, 0.28, 0.06, C.trim, D), P(-len / 2 + 0.2, 0, 0, 0.08, 0.95, 0.4, C.metalDark, D), P(len / 2 - 0.2, 0, 0, 0.08, 0.95, 0.4, C.metalDark, D), P(len / 2 - 0.2, 0.95, 0, 0.16, 0.16, 0.16, C.tangerine, { shape: 'sphere', ...L })];
  for (let x = -len / 2 + 0.25; x < len / 2 - 0.1; x += 0.5) o.push(P(x, 0.62, 0, 0.24, 0.28, 0.07, C.red, T));
  return loose('barrier', o);
}

/** A pile of raked leaves, perhaps with the rake left in it. Low enough to wade through. */
export function leafPile(r: Rng): Block[] {
  const c = r.pick([C.autumn, C.rust, C.yellow]);
  const o: Block[] = [P(0, 0, 0, 1.3, 0.36, 1.1, c, { shape: 'dome', detail: true }), P(0.4, 0, 0.3, 0.7, 0.2, 0.6, C.autumn, { shape: 'dome', ...T })];
  for (let i = 0; i < 5; i++) o.push(P(r.range(-1.2, 1.2), 0.005, r.range(-1, 1), 0.16, 0.012, 0.11, r.pick([C.autumn, C.rust, C.yellow]), T));
  if (r.next() < 0.5) o.push(P(-0.3, 0.2, 0, 0.04, 1.35, 0.04, C.wood, T), P(-0.3, 1.5, 0, 0.4, 0.05, 0.04, C.metalDark, T));
  return o;
}

/** A garden gnome. They face the street. All of them. */
export function gnome(r: Rng): Block[] {
  const coat = r.pick([C.blue, C.teal, C.violet, C.hedge]);
  // Small, but it stands on lawns people cross: the hat is solid, so it is bumped into and not stepped over.
  return [P(0, 0, 0, 0.26, 0.28, 0.22, coat, soft), P(0, 0.26, 0, 0.2, 0.18, 0.2, C.skin1, ball), P(0, 0.2, 0.08, 0.16, 0.16, 0.1, C.trim, ball), P(0, 0.4, 0, 0.22, 0.3, 0.22, C.red, { shape: 'cone', ...D })];
}

/** Something a child dropped on the lawn: 0 a bike on its side, 1 a tricycle, 2 a skateboard, 3 a ball, 4 a toy wagon, 5 a paddling pool. */
export function toy(r: Rng, kind: number): Block[] {
  const c = r.pick(BRIGHT);
  if (kind === 0) return [P(-0.42, 0, 0, 0.5, 0.06, 0.5, C.tyre, cylT), P(0.42, 0.03, 0.1, 0.5, 0.06, 0.5, C.tyre, cylT), P(0, 0.06, 0.02, 0.8, 0.05, 0.06, c, T), P(0.1, 0.06, -0.14, 0.05, 0.05, 0.36, c, T), P(0.46, 0.1, 0.1, 0.05, 0.3, 0.05, C.metal, T), P(0.46, 0.38, 0.1, 0.05, 0.05, 0.4, C.black, T), P(-0.16, 0.08, -0.26, 0.22, 0.06, 0.12, C.black, softT)];
  if (kind === 1) return [P(0.3, 0, 0, 0.06, 0.36, 0.36, C.tyre, ball), P(-0.25, 0, -0.2, 0.06, 0.24, 0.24, C.tyre, ball), P(-0.25, 0, 0.2, 0.06, 0.24, 0.24, C.tyre, ball), P(0, 0.16, 0, 0.6, 0.07, 0.1, c, D), P(-0.2, 0.22, 0, 0.26, 0.07, 0.24, C.trim, softT), P(0.28, 0.2, 0, 0.05, 0.34, 0.05, C.metal, T), P(0.28, 0.52, 0, 0.05, 0.05, 0.4, C.black, T)];
  if (kind === 2) return [P(0, 0.07, 0, 0.78, 0.04, 0.22, c, softT), P(-0.26, 0, 0, 0.08, 0.08, 0.2, C.trim, T), P(0.26, 0, 0, 0.08, 0.08, 0.2, C.trim, T)];
  if (kind === 3) return [P(0, 0, 0, 0.3, 0.3, 0.3, c, ball), P(0, 0.1, 0, 0.31, 0.08, 0.31, C.trim, cylT)];
  if (kind === 4) return [P(0, 0.12, 0, 0.8, 0.2, 0.42, C.red, D), P(0, 0.3, 0, 0.7, 0.03, 0.32, C.black, T), P(-0.28, 0, -0.2, 0.2, 0.2, 0.05, C.tyre, ball), P(0.28, 0, -0.2, 0.2, 0.2, 0.05, C.tyre, ball), P(-0.28, 0, 0.2, 0.2, 0.2, 0.05, C.tyre, ball), P(0.28, 0, 0.2, 0.2, 0.2, 0.05, C.tyre, ball), P(0.62, 0.2, 0, 0.5, 0.04, 0.04, C.black, T), P(0.1, 0.3, 0, 0.3, 0.3, 0.3, C.wallSage, ball)];
  return [P(0, 0, 0, 1.7, 0.3, 1.7, c, cyl), P(0, 0.26, 0, 1.5, 0.05, 1.5, C.water, cylT), P(0.3, 0.3, -0.2, 0.26, 0.16, 0.2, C.yellow, ball), P(0.36, 0.42, -0.12, 0.12, 0.12, 0.12, C.yellow, ball)];
}

/** Chalk on the pavement: 0 hopscotch (along x), 1 a sun and a house, 2 a wobbly racetrack. Flat, about 3 m by 1 m. */
export function chalk(r: Rng, kind: number): Block[] {
  const o: Block[] = [], pastel = [C.wallPink, C.wallYellow, C.wallBlue, C.trim, C.wallViolet, C.wallSage];
  const dab = (x: number, z: number, w: number, d: number, color: number, round = false): void => { o.push(P(x, 0.004, z, w, 0.01, d, color, round ? cylT : T)); };
  if (kind === 0) for (let i = 0; i < 7; i++) { const pair = i === 3 || i === 5; for (const s of pair ? [-0.21, 0.21] : [0]) dab(-1.2 + i * 0.4, s, 0.36, 0.38, pastel[(i + (s > 0 ? 1 : 0)) % pastel.length]!); }
  else if (kind === 1) { dab(-0.8, 0, 0.6, 0.6, C.wallYellow, true); for (let a = 0; a < 6; a++) dab(-0.8 + Math.cos(a * 1.05) * 0.5, Math.sin(a * 1.05) * 0.5, 0.12, 0.12, C.wallYellow, true); dab(0.5, 0, 0.7, 0.6, C.wallBlue); dab(0.5, -0.42, 0.9, 0.2, C.wallPink); dab(0.45, 0.14, 0.18, 0.3, C.trim); dab(1.3, 0.1, 0.14, 0.5, C.wallSage); dab(1.3, -0.25, 0.4, 0.3, C.wallSage, true); }
  else for (let i = 0; i < 9; i++) dab(-1.4 + i * 0.35, Math.sin(i * 0.9) * 0.3, 0.3, 0.14, pastel[i % 2 ? 3 : 0]!);
  for (let i = 0; i < 3; i++) o.push(P(r.range(-1.2, 1.2), 0.01, r.range(0.45, 0.6), 0.1, 0.03, 0.03, r.pick(pastel), T)); // the chalk itself
  return o;
}

/** A basketball hoop on a weighted foot, the board facing +z. Stand it beside a drive, not in it. */
export function hoop(): Block[] {
  return [P(0, 0, -0.2, 0.9, 0.24, 0.7, C.black, soft), P(0, 0.24, -0.3, 0.12, 2.9, 0.12, C.metalDark, D), P(0, 3, -0.05, 0.1, 0.1, 0.6, C.metalDark, T), P(0, 2.75, 0.3, 1.3, 0.9, 0.06, C.trim, T), P(0, 2.95, 0.335, 0.5, 0.36, 0.01, C.red, T), P(0, 2.98, 0.34, 0.4, 0.26, 0.01, C.trim, T), P(0, 2.86, 0.56, 0.46, 0.04, 0.46, C.tangerine, cylT), P(0, 2.5, 0.56, 0.36, 0.36, 0.36, C.trim, { shape: 'cone', ...T })];
}

/** A cardboard box. Breakable, and usually full of somebody's records. */
export function carton(x: number, y: number, z: number, s = 0.5, h = 0.42): Block[] {
  return [P(x, y, z, s, h, s * 0.8, C.wood, { detail: true, breakable: true }), P(x, y + h, z, s * 0.16, 0.01, s * 0.8, C.sand, T)];
}

/** A parasol on a pole, its canopy above head height: a cone in one colour with a rim in another. */
export function parasol(x: number, z: number, a: number, b: number, r = 2.4, y = 2.45): Block[] {
  return [P(x, 0, z, 0.06, y + 0.3, 0.06, C.metal, cyl), P(x, y, z, r, 0.5, r, a, { shape: 'cone', ghost: true, detail: true }), P(x, y - 0.02, z, r * 1.02, 0.06, r * 1.02, b, cylT), P(x, y + 0.5, z, 0.12, 0.12, 0.12, b, ball)];
}

/** A hot-dog cart, the hatch towards +z. The sausage on the roof is not for sale. */
export function hotdogCart(): Block[] {
  const o: Block[] = [P(0, 0.3, 0, 1.7, 0.68, 0.84, C.metal, soft), P(0, 0.98, 0, 1.8, 0.06, 0.94, C.metalDark, T), P(0, 0.5, 0.425, 1.5, 0.3, 0.02, C.red, T), P(0, 0.56, 0.44, 0.9, 0.1, 0.01, C.yellow, T)];
  o.push(P(-0.6, 0, 0.36, 0.5, 0.5, 0.08, C.tyre, ball), P(-0.6, 0, -0.36, 0.5, 0.5, 0.08, C.tyre, ball), P(0.7, 0, 0, 0.08, 0.3, 0.08, C.metalDark, D), P(1.05, 0.8, 0, 0.4, 0.05, 0.6, C.metalDark, T));
  o.push(P(-0.45, 1.04, 0, 0.5, 0.14, 0.4, C.metalDark, softT), P(-0.45, 1.18, 0, 0.3, 0.2, 0.2, C.trim, ball), P(0.2, 1.04, 0.2, 0.09, 0.22, 0.09, C.red, cylT), P(0.36, 1.04, 0.2, 0.09, 0.22, 0.09, C.yellow, cylT), P(0.3, 1.04, -0.15, 0.4, 0.1, 0.3, C.trim, softT));
  o.push(...parasol(0.1, -0.2, C.red, C.yellow, 2.5), P(0.1, 3.02, -0.2, 1.1, 0.3, 0.42, C.sand, softT), P(0.1, 3.1, -0.2, 1.3, 0.22, 0.24, C.rust, softT), P(0.1, 3.32, -0.2, 0.9, 0.03, 0.05, C.yellow, T));
  return o;
}

/** An ice-cream cart pushed by a bicycle, the hatch towards +z. */
export function iceCart(): Block[] {
  const o: Block[] = [P(0.2, 0.32, 0, 1.3, 0.7, 0.86, C.trim, soft), P(0.2, 1.02, 0, 1.36, 0.05, 0.92, C.pink, T), P(0.2, 0.5, 0.435, 1.1, 0.34, 0.02, C.pink, T), P(0, 0.56, 0.45, 0.2, 0.2, 0.01, C.sand, T), P(0, 0.72, 0.45, 0.24, 0.18, 0.01, C.trim, ball), P(0.42, 0.62, 0.45, 0.34, 0.07, 0.01, C.teal, T)];
  o.push(P(0.55, 0, 0.4, 0.56, 0.56, 0.07, C.tyre, ball), P(0.55, 0, -0.4, 0.56, 0.56, 0.07, C.tyre, ball), P(-1.2, 0, 0, 0.6, 0.6, 0.06, C.tyre, { shape: 'sphere', detail: true }), P(-0.8, 0.4, 0, 0.9, 0.05, 0.05, C.teal, T), P(-0.9, 0.4, 0, 0.05, 0.5, 0.05, C.teal, T), P(-0.92, 0.88, 0, 0.24, 0.06, 0.14, C.black, softT), P(-0.5, 0.95, 0, 0.05, 0.05, 0.5, C.black, T));
  o.push(P(0.5, 1.07, 0.1, 0.2, 0.24, 0.2, C.sand, cylT), P(0.5, 1.29, 0.1, 0.26, 0.3, 0.26, C.pink, { shape: 'cone', ...T }), P(0.05, 1.07, -0.1, 0.34, 0.03, 0.3, C.metalDark, T), ...parasol(0.2, -0.24, C.pink, C.trim, 2.3));
  return o;
}

/** A market stall under a striped awning, counter towards +z: 0 fruit and veg, 1 flowers, 2 bread and cheese, 3 bric-a-brac, 4 honey and jam, 5 second-hand records. */
export function marketStall(r: Rng, kind: number): Block[] {
  const a = [C.red, C.teal, C.yellow, C.violet, C.tangerine, C.blue][kind % 6]!, o: Block[] = [];
  o.push(P(0, 0, 0.3, 2.8, 0.86, 0.9, C.wood, D), P(0, 0.86, 0.3, 2.9, 0.06, 1, C.trim, T), P(0, 0.2, 0.755, 2.7, 0.5, 0.02, a, T));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.push(P(sx * 1.4, 0, -0.2 + sz * 0.95, 0.08, 2.5, 0.08, C.woodDark, D));
  for (let i = 0; i < 7; i++) o.push(P(-1.26 + i * 0.42, 2.5, -0.1, 0.42, 0.14, 2.3, i % 2 ? C.trim : a, softT), P(-1.26 + i * 0.42, 2.3, 1.04, 0.42, 0.26, 0.04, i % 2 ? C.trim : a, T));
  o.push(P(0.4, 0, -1.32, 1.6, 0.5, 0.5, C.woodDark, D)); // the crate the stock came in, behind the seller (who stands at z = -0.72)
  const bx = r.next() < 0.5 ? -0.95 : 0.95;
  o.push(P(bx, 1.82, 1.04, 0.7, 0.4, 0.03, C.black, T), P(bx, 2.04, 1.06, 0.46, 0.07, 0.01, C.trim, T), P(bx - 0.08, 1.92, 1.06, 0.3, 0.05, 0.01, C.trim, T)); // today's prices, in chalk
  const top = 0.92;
  if (kind % 6 === 0) for (let i = 0; i < 4; i++) { const x = -1.02 + i * 0.68, c = [C.red, C.tangerine, C.lime, C.yellow][i]!; o.push(P(x, top, 0.3, 0.58, 0.16, 0.66, C.woodDark, T)); for (let k = 0; k < 5; k++) o.push(P(x + ((k % 3) - 1) * 0.16, top + 0.12 + (k > 2 ? 0.12 : 0), 0.14 + (k % 2) * 0.3, 0.2, 0.2, 0.2, c, ball)); }
  else if (kind % 6 === 1) for (let i = 0; i < 5; i++) { const x = -1.1 + i * 0.55; o.push(P(x, top, 0.3, 0.34, 0.3, 0.34, C.metalDark, cylT), P(x, top + 0.24, 0.3, 0.5, 0.4, 0.5, [C.pink, C.yellow, C.violet, C.trim, C.tangerine][i]!, ball), P(x, top + 0.2, 0.3, 0.4, 0.14, 0.4, C.hedge, ball)); }
  else if (kind % 6 === 2) { for (let i = 0; i < 4; i++) o.push(P(-1.05 + i * 0.5, top, 0.45, 0.4, 0.18, 0.24, C.autumn, softT)); for (let i = 0; i < 3; i++) o.push(P(0.9, top + i * 0.13, 0.2, 0.5 - i * 0.08, 0.13, 0.5 - i * 0.08, i % 2 ? C.sand : C.yellow, cylT)); o.push(P(-0.4, top, 0, 0.6, 0.3, 0.3, C.sand, softT), P(0.3, top, 0.05, 0.3, 0.26, 0.3, C.yellow, { shape: 'prismX', ...T })); }
  else if (kind % 6 === 3) { o.push(P(-0.9, top, 0.3, 0.3, 0.5, 0.3, C.metal, cylT), P(-0.9, top + 0.5, 0.3, 0.46, 0.3, 0.46, C.wallYellow, { shape: 'cone', ...T }), P(-0.3, top, 0.3, 0.4, 0.4, 0.4, C.wallBlue, ball), P(-0.3, top, 0.3, 0.2, 0.08, 0.2, C.woodDark, cylT), P(0.3, top, 0.3, 0.5, 0.36, 0.36, C.woodDark, T), P(0.3, top + 0.1, 0.485, 0.3, 0.2, 0.01, C.glassDark, T), P(0.95, top, 0.3, 0.36, 0.26, 0.2, C.red, softT), P(0.95, top + 0.26, 0.3, 0.12, 0.3, 0.06, C.metal, T)); }
  else if (kind % 6 === 4) for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) o.push(P(-1.1 + i * 0.44, top, 0.14 + k * 0.34, 0.2, 0.26, 0.2, [C.tangerine, C.yellow, C.red, C.rust][(i + k) % 4]!, cylT), P(-1.1 + i * 0.44, top + 0.26, 0.14 + k * 0.34, 0.22, 0.05, 0.22, C.trim, cylT));
  else { for (let i = 0; i < 3; i++) o.push(P(-0.95 + i * 0.7, top, 0.3, 0.56, 0.36, 0.6, C.woodDark, T), P(-0.95 + i * 0.7, top + 0.3, 0.3, 0.5, 0.2, 0.5, BRIGHT[(i * 3) % 8]!, T)); o.push(P(1.05, top, 0.3, 0.46, 0.14, 0.4, C.black, softT), P(1.05, top + 0.14, 0.3, 0.36, 0.02, 0.36, C.black, cylT), P(1.05, top + 0.16, 0.3, 0.12, 0.02, 0.12, C.red, cylT)); }
  return o;
}

/** A round cafe table with two chairs, optionally under a parasol. CAFE_SEATS are where its two guests sit (x, z, yaw); chair seats are 0.46 up. */
export function cafeTable(shade: number | null = null, cloth: number = C.trim): Block[] {
  const o: Block[] = [P(0, 0, 0, 0.44, 0.04, 0.44, C.metalDark, cylT), P(0, 0, 0, 0.09, 0.72, 0.09, C.metalDark, cyl), P(0, 0.7, 0, 0.84, 0.05, 0.84, cloth, cyl), P(0.12, 0.75, 0.1, 0.1, 0.12, 0.1, C.trim, cylT), P(-0.15, 0.75, -0.1, 0.16, 0.02, 0.16, C.trim, cylT), P(-0.15, 0.77, -0.1, 0.1, 0.06, 0.08, C.autumn, softT)];
  for (const s of [-1, 1]) o.push(P(s * 0.82, 0.4, 0, 0.4, 0.06, 0.4, C.metal, D), P(s * 1.0, 0.46, 0, 0.05, 0.42, 0.4, C.metal, D), P(s * 0.82, 0, 0, 0.3, 0.4, 0.3, C.metalDark, T));
  if (shade !== null) o.push(...parasol(0, 0, shade, C.trim, 2.5, 2.4));
  return o;
}
export const CAFE_SEATS: readonly [number, number, number][] = [[-0.8, 0, Math.PI / 2], [0.8, 0, -Math.PI / 2]];

/** A picnic table with its two benches, along x. PICNIC_SEATS are the four places at it (x, z, yaw); the benches are 0.47 up. */
export function picnicTable(): Block[] {
  const o: Block[] = [P(0, 0.68, 0, 1.9, 0.08, 0.8, C.wood, D), P(0, 0.4, -0.72, 1.9, 0.07, 0.3, C.wood, D), P(0, 0.4, 0.72, 1.9, 0.07, 0.3, C.wood, D)];
  for (const s of [-1, 1]) o.push(P(s * 0.7, 0, 0, 0.1, 0.68, 0.7, C.woodDark, D), P(s * 0.7, 0.28, 0, 0.08, 0.08, 1.7, C.woodDark, T));
  return o;
}
export const PICNIC_SEATS: readonly [number, number, number][] = [[-0.45, -0.72, 0], [0.45, -0.72, 0], [-0.45, 0.72, Math.PI], [0.45, 0.72, Math.PI]];

/** A stool: something to sit on behind a stall. The seat is 0.48 up. */
export function stool(x: number, z: number, color: number = C.woodDark): Block[] {
  return [P(x, 0, z, 0.3, 0.42, 0.3, C.metalDark, T), P(x, 0.42, z, 0.38, 0.06, 0.38, color, cyl)];
}

/** A lemonade stand run by somebody small, counter towards +z. Prices negotiable, lemons optional. */
export function lemonadeStand(): Block[] {
  const o: Block[] = [P(0, 0, 0, 1.5, 0.8, 0.6, C.wood, D), P(0, 0.8, 0, 1.6, 0.05, 0.7, C.trim, T), P(0, 0.2, 0.305, 1.3, 0.44, 0.02, C.yellow, T), P(0, 0.34, 0.32, 0.9, 0.08, 0.01, C.black, T), P(0, 0.48, 0.32, 0.6, 0.06, 0.01, C.black, T)];
  o.push(P(-0.7, 0.85, -0.25, 0.06, 1.3, 0.06, C.woodDark, T), P(0.7, 0.85, -0.25, 0.06, 1.3, 0.06, C.woodDark, T), P(0, 1.9, -0.25, 1.7, 0.34, 0.04, C.yellow, T), P(0, 1.99, -0.225, 1.1, 0.12, 0.01, C.tangerine, T));
  o.push(P(-0.35, 0.85, 0, 0.2, 0.3, 0.2, C.yellow, cylT), P(-0.35, 1.15, 0, 0.22, 0.03, 0.22, C.trim, cylT), P(0.1, 0.85, 0.1, 0.1, 0.13, 0.1, C.trim, cylT), P(0.28, 0.85, 0.05, 0.1, 0.13, 0.1, C.trim, cylT), P(0.52, 0.85, -0.05, 0.16, 0.16, 0.16, C.yellow, ball), P(0.6, 0.85, 0.14, 0.14, 0.14, 0.14, C.yellow, ball), P(-0.62, 0.85, 0.16, 0.16, 0.14, 0.12, C.metal, softT));
  o.push(...stool(0, -0.62, C.red));
  return o;
}

/** A yard sale: a trestle table of things nobody wanted the first time, a clothes rail, boxes of the rest and a deckchair for the seller. Faces +z, 4.6 m wide. */
export function yardSale(r: Rng): Block[] {
  const o: Block[] = [P(-1, 0.66, 0, 2.1, 0.06, 0.8, C.trim, D), P(-1.9, 0, 0, 0.06, 0.66, 0.7, C.metalDark, D), P(-0.1, 0, 0, 0.06, 0.66, 0.7, C.metalDark, D)];
  for (let i = 0; i < 6; i++) {
    const px = -1.85 + i * 0.34, pz = r.range(-0.2, 0.2), k = (r.int(0, 5) + i) % 6, c = r.pick(BRIGHT);
    if (k === 0) o.push(P(px, 0.72, pz, 0.14, 0.3, 0.14, C.metal, cylT), P(px, 1.0, pz, 0.3, 0.22, 0.3, c, { shape: 'cone', ...T })); // a lamp
    else if (k === 1) o.push(P(px, 0.72, pz, 0.28, 0.28, 0.28, C.wallBlue, ball), P(px, 0.72, pz, 0.14, 0.05, 0.14, C.woodDark, cylT)); // a globe
    else if (k === 2) for (let n = 0; n < 3; n++) o.push(P(px, 0.72 + n * 0.07, pz, 0.26, 0.06, 0.2, BRIGHT[(i + n * 3) % 8]!, T)); // books
    else if (k === 3) o.push(P(px, 0.72, pz, 0.3, 0.22, 0.26, C.woodDark, T), P(px, 0.78, pz + 0.135, 0.2, 0.12, 0.01, C.glassDark, T)); // a small television
    else if (k === 4) o.push(P(px, 0.72, pz, 0.2, 0.24, 0.2, c, cylT), P(px, 0.94, pz, 0.14, 0.1, 0.14, c, cylT)); // a vase
    else o.push(P(px, 0.72, pz, 0.3, 0.1, 0.3, C.black, softT), P(px, 0.82, pz, 0.26, 0.01, 0.26, C.black, cylT)); // a record player
  }
  o.push(P(0.4, 0, -0.1, 0.06, 1.5, 0.06, C.metal, D), P(1.6, 0, -0.1, 0.06, 1.5, 0.06, C.metal, D), P(1, 1.48, -0.1, 1.3, 0.05, 0.05, C.metal, T));
  for (let i = 0; i < 4; i++) o.push(P(0.62 + i * 0.25, 0.7, -0.1, 0.08, 0.76, 0.44, r.pick([...BRIGHT, C.wallSage, C.roof]), softT));
  o.push(...carton(2.2, 0, 0.2, 0.6, 0.5), ...carton(2.2, 0.5, 0.2, 0.44, 0.36), ...carton(2.15, 0, -0.5, 0.5, 0.4), P(2.15, 0.4, -0.5, 0.3, 0.3, 0.3, r.pick(BRIGHT), ball));
  o.push(P(0.1, 0, 0.75, 0.05, 0.9, 0.05, C.woodDark, T), P(0.1, 0.7, 0.76, 0.8, 0.5, 0.04, C.trim, T), P(0.1, 0.86, 0.785, 0.6, 0.1, 0.01, C.red, T), P(0.1, 0.98, 0.785, 0.4, 0.1, 0.01, C.red, T));
  o.push(P(-0.8, 0.36, -1.1, 0.6, 0.06, 0.5, C.teal, D), P(-0.8, 0.42, -1.36, 0.6, 0.5, 0.06, C.teal, D), P(-0.8, 0, -1.1, 0.5, 0.36, 0.4, C.woodDark, T)); // the deckchair
  return o;
}

/** A busker's pitch: an open guitar case with a few coins, a small amp, a stool and a microphone nobody plugged in. Faces +z. */
export function buskerSpot(): Block[] {
  const o: Block[] = [P(0, 0, 0.9, 1.15, 0.12, 0.42, C.black, soft), P(0, 0.12, 0.9, 1.05, 0.01, 0.34, C.violet, T), P(0, 0.12, 0.66, 1.15, 0.42, 0.05, C.black, T), P(0, 0.14, 0.68, 1.05, 0.36, 0.02, C.violet, T)];
  for (const [x, z] of [[-0.3, 0.86], [0.1, 0.96], [0.32, 0.84], [-0.05, 0.82]]) o.push(P(x!, 0.13, z!, 0.07, 0.02, 0.07, C.yellow, cylT));
  o.push(P(0.9, 0, -0.1, 0.5, 0.52, 0.36, C.black, D), P(0.9, 0.08, 0.085, 0.4, 0.36, 0.01, C.metalDark, T), P(0.9, 0.52, -0.1, 0.3, 0.04, 0.06, C.metal, T), ...stool(0, -0.15), P(-0.7, 0, 0.2, 0.3, 0.03, 0.3, C.metalDark, cylT), P(-0.7, 0, 0.2, 0.04, 1.4, 0.04, C.metal, cyl), P(-0.7, 1.4, 0.24, 0.08, 0.08, 0.16, C.metalDark, softT));
  return o;
}

/** A pigeon. Ghost: they would not get out of the way otherwise. */
export function pigeon(x: number, y: number, z: number, q: Q = 0, color: number = C.metal): Block[] {
  const fx = [0, 1, 0, -1][q]!, fz = [1, 0, -1, 0][q]!, w = q & 1 ? 0.26 : 0.15, d = q & 1 ? 0.15 : 0.26;
  return [P(x, y + 0.04, z, w, 0.14, d, color, ball), P(x + fx * 0.1, y + 0.14, z + fz * 0.1, 0.09, 0.09, 0.09, C.metalDark, ball), P(x + fx * 0.16, y + 0.17, z + fz * 0.16, 0.03 + Math.abs(fx) * 0.03, 0.02, 0.03 + Math.abs(fz) * 0.03, C.tangerine, T)];
}

/** The statue the pigeons chose: a bronze stargazer on a plinth, an arm raised to the sky, wearing what pigeons leave behind. Faces +z. */
export function statue(): Block[] {
  const bronze = C.roofTeal, o: Block[] = [P(0, 0, 0, 2.6, 0.25, 2.6, C.stone), P(0, 0.25, 0, 2, 0.2, 2, C.stone), P(0, 0.45, 0, 1.5, 1.2, 1.5, C.stone), P(0, 1.65, 0, 1.7, 0.14, 1.7, C.trim), P(0, 0.85, 0.755, 0.9, 0.5, 0.02, bronze, T)];
  o.push(P(-0.18, 1.79, 0, 0.24, 1.0, 0.28, bronze, { shape: 'round' }), P(0.18, 1.79, 0.08, 0.24, 1.0, 0.28, bronze, { shape: 'round' }), P(0, 2.7, 0, 0.72, 0.9, 0.42, bronze, { shape: 'round' }), P(0, 2.2, -0.1, 0.86, 1.3, 0.28, bronze, { shape: 'round', ghost: true })); // legs, chest, a long coat
  o.push(P(0, 3.62, 0.02, 0.4, 0.44, 0.4, bronze, { shape: 'sphere' }), P(0, 3.92, -0.02, 0.5, 0.3, 0.46, bronze, { shape: 'sphere', ghost: true }), P(0.46, 3.3, 0.06, 0.2, 1.1, 0.2, bronze, { shape: 'round', ghost: true }), P(0.46, 4.36, 0.3, 0.16, 0.16, 0.8, bronze, { shape: 'round', ghost: true }), P(0.46, 4.34, 0.72, 0.24, 0.24, 0.12, C.yellow, { shape: 'sphere', ghost: true }), P(-0.46, 2.5, 0.06, 0.2, 0.9, 0.22, bronze, { shape: 'round', ghost: true }), P(-0.5, 2.5, 0.26, 0.3, 0.4, 0.06, bronze, G));
  // The tenants, and their opinion of sculpture.
  o.push(...pigeon(0, 4.1, 0, 1), ...pigeon(0.46, 4.52, 0.2, 0, C.wallGrey), ...pigeon(-0.55, 1.79, 0.5, 3), ...pigeon(0.6, 1.79, -0.55, 2, C.metalDark), ...pigeon(-0.6, 0.45, -0.85, 3, C.wallGrey));
  o.push(P(0.08, 4.02, 0.12, 0.14, 0.08, 0.1, C.trim, ball), P(-0.24, 3.52, 0.14, 0.1, 0.16, 0.08, C.trim, ball), P(0.3, 3.5, 0.16, 0.08, 0.2, 0.06, C.trim, ball), P(0.5, 1.79, 0.4, 0.2, 0.02, 0.16, C.trim, cylT));
  return o;
}

/** A newspaper kiosk, hatch towards +z: racks of magazines either side, the day's bad news on a board outside. */
export function newsStand(r: Rng): Block[] {
  const o: Block[] = [P(0, 0, -0.2, 2.6, 2.5, 1.5, C.roofTeal), P(0, 2.5, -0.1, 3, 0.2, 2, C.trim, { shape: 'round', ghost: true }), P(0, 2.7, -0.2, 2.2, 0.5, 0.2, C.yellow, G), P(0, 1, 0.56, 1.5, 1.2, 0.04, C.black, G), P(0, 0.9, 0.62, 1.7, 0.1, 0.3, C.wood, T)];
  o.push(P(-0.5, 2.83, -0.09, 0.5, 0.22, 0.01, C.black, T), P(0.3, 2.83, -0.09, 0.8, 0.22, 0.01, C.black, T), P(0, 2.4, 0.9, 2.8, 0.2, 0.9, C.red, softT));
  for (const s of [-1, 1]) for (let row = 0; row < 4; row++) for (let i = 0; i < 2; i++) o.push(P(s * (0.92 + i * 0.26), 0.5 + row * 0.42, 0.57, 0.22, 0.32, 0.03, r.pick([...BRIGHT, C.trim, C.wallPink]), T));
  for (let i = 0; i < 4; i++) o.push(P(-0.6 + i * 0.4, 1.02, 0.66, 0.3, 0.04, 0.22, i % 2 ? C.trim : C.wallYellow, T));
  o.push(P(1.9, 0, 0.5, 0.6, 1.0, 0.06, C.woodDark, D), P(1.9, 0.2, 0.535, 0.5, 0.7, 0.01, C.trim, T), P(1.9, 0.7, 0.545, 0.4, 0.12, 0.01, C.black, T), P(1.9, 0.5, 0.545, 0.34, 0.08, 0.01, C.black, T), P(-1.8, 0, 0.3, 0.5, 0.3, 0.36, C.trim, D), P(-1.8, 0.3, 0.3, 0.5, 0.02, 0.08, C.wood, T));
  return o;
}

/** A supermarket trolley a long way from its supermarket. `tipped` lays it on its side. */
export function trolley(tipped = false): Block[] {
  if (tipped) return loose('trolley', [P(0, 0, 0, 0.9, 0.5, 0.56, C.metal, soft), P(0, 0.06, 0, 0.8, 0.38, 0.44, C.metalDark, T), P(-0.5, 0.2, 0, 0.1, 0.06, 0.5, C.red, T), P(0.3, 0.44, -0.3, 0.1, 0.1, 0.04, C.tyre, ball), P(-0.3, 0.44, -0.3, 0.1, 0.1, 0.04, C.tyre, ball)]);
  return loose('trolley', [P(0, 0.3, 0, 0.9, 0.5, 0.56, C.metal, soft), P(0, 0.72, 0, 0.8, 0.09, 0.46, C.metalDark, T), P(-0.5, 0.9, 0, 0.06, 0.05, 0.56, C.red, T), P(0, 0.12, 0, 0.8, 0.04, 0.4, C.metalDark, T), P(0.36, 0, -0.2, 0.12, 0.12, 0.05, C.tyre, ball), P(0.36, 0, 0.2, 0.12, 0.12, 0.05, C.tyre, ball), P(-0.36, 0, -0.2, 0.12, 0.12, 0.05, C.tyre, ball), P(-0.36, 0, 0.2, 0.12, 0.12, 0.05, C.tyre, ball)]);
}

/** A moped on its stand, along x. */
export function moped(color: number): Block[] {
  return [P(-0.55, 0, 0, 0.5, 0.5, 0.12, C.tyre, { shape: 'sphere', detail: true }), P(0.6, 0, 0, 0.5, 0.5, 0.12, C.tyre, { shape: 'sphere', detail: true }), P(-0.2, 0.3, 0, 1, 0.4, 0.34, color, soft), P(-0.4, 0.7, 0, 0.7, 0.1, 0.3, C.black, softT), P(0.5, 0.3, 0, 0.1, 0.8, 0.3, color, softT), P(0.52, 1.08, 0, 0.06, 0.05, 0.6, C.metalDark, T), P(0.58, 0.86, 0, 0.08, 0.18, 0.18, C.lamp, { shape: 'sphere', ...L }), P(0.1, 0.24, 0, 0.5, 0.06, 0.4, C.metalDark, T), P(-0.8, 0.62, 0, 0.3, 0.3, 0.34, C.trim, softT)];
}

/** A skip full of somebody's old kitchen, along x; 1.7 m wide, so it sits in a parking bay. */
export function skip(r: Rng): Block[] {
  const o: Block[] = [P(0, 0.1, 0, 3.2, 1.1, 1.7, C.yellow, D), P(0, 1.2, 0, 3.3, 0.08, 1.76, C.metalDark, T), P(0, 1.22, 0, 3, 0.04, 1.5, C.black, T), P(-1.2, 0, 0, 0.3, 0.1, 1.6, C.metalDark, T), P(1.2, 0, 0, 0.3, 0.1, 1.6, C.metalDark, T), P(0, 0.5, 0.86, 1.6, 0.3, 0.01, C.black, T)];
  for (let i = 0; i < 6; i++) o.push(P(r.range(-1.2, 1.2), 1.2, r.range(-0.5, 0.5), r.range(0.4, 0.9), r.range(0.15, 0.5), r.range(0.3, 0.7), r.pick([C.wood, C.concrete, C.wallBrick, C.trim, C.metal, C.wallSage]), T));
  o.push(P(0.6, 1.2, 0.1, 0.06, 1.1, 0.06, C.wood, T), P(-0.8, 1.3, -0.2, 0.5, 0.5, 0.06, C.wallBlue, T));
  return o;
}

/**
 * Roadworks along the kerb: a dug hole behind barriers and cones, a spoil heap, a stack of pipes and a compressor.
 * Built in kerb coordinates but 14 m long and reaching from the parking lane to the furniture strip:
 * the origin is on the FURNITURE line, y = 0 is the road surface, and nothing solid comes nearer the centre line than 2.65 m.
 */
export function roadworks(r: Rng): Block[] {
  const o: Block[] = [], lane = PARKING - FURNITURE + 0.15; // a little kerbwards of the middle of the parking lane
  o.push(P(-1, 0.02, lane, 3.7, 0.03, 1.5, C.woodDark, softT), P(-1, 0.035, lane, 3.2, 0.03, 1.1, C.black, T)); // the hole and its muddy lip
  o.push(P(-0.2, 0, lane - 0.25, 0.07, 1.5, 0.07, C.wood, D), P(-0.2, 0, lane + 0.25, 0.07, 1.5, 0.07, C.wood, D)); // a ladder coming out of it
  for (let y = 0.3; y < 1.5; y += 0.3) o.push(P(-0.2, y, lane, 0.05, 0.05, 0.5, C.wood, T));
  o.push(P(1.9, 0, lane, 1.7, 0.36, 1.3, C.woodDark, { shape: 'dome', detail: true }), P(2.3, 0.2, lane + 0.15, 0.9, 0.4, 0.8, C.rust, { shape: 'dome', ...T }), P(1.6, 0.3, lane - 0.2, 0.05, 1.1, 0.05, C.wood, T), P(1.6, 1.36, lane - 0.2, 0.26, 0.3, 0.05, C.metalDark, T)); // spoil and a spade
  for (let i = 0; i < 3; i++) o.push(P(4.4, i < 2 ? 0 : 0.36, lane - 0.26 + (i < 2 ? i * 0.42 : 0.21), 2.6, 0.4, 0.4, C.wallTeal, D), P(5.705, (i < 2 ? 0 : 0.36) + 0.08, lane - 0.26 + (i < 2 ? i * 0.42 : 0.21), 0.01, 0.24, 0.24, C.black, ball)); // pipes
  o.push(P(-4.3, 0.3, lane, 1.7, 0.9, 1.1, C.yellow, soft), P(-4.3, 1.2, lane, 0.5, 0.3, 0.5, C.metalDark, cylT), P(-4.8, 0, lane + 0.5, 0.5, 0.5, 0.1, C.tyre, ball), P(-4.8, 0, lane - 0.5, 0.5, 0.5, 0.1, C.tyre, ball), P(-3.2, 0.4, lane, 0.6, 0.06, 0.06, C.metalDark, T), P(-4.3, 0.6, lane + 0.555, 1, 0.3, 0.01, C.black, T)); // compressor
  // Barriers on the traffic side and at both ends, cones beyond them.
  for (const x of [-4.6, -2.3, 0, 2.3, 4.6]) o.push(...at(barrier(2.1), x, lane - 0.82));
  for (const x of [-5.85, 6.05]) o.push(...at(barrier(1.5), x, lane - 0.02, 1));
  for (const x of [-7.1, -6.5, 6.7, 7.3]) o.push(...at(cone(), x, lane - 0.5 + (Math.abs(x) > 6.9 ? 0.45 : 0)));
  o.push(...at(cone(), -2.9, lane + 0.62), ...at(cone(), 0.9, lane + 0.62));
  // On the pavement: a warning sign and the crate the tea gets made on.
  o.push(P(-5.2, 0, 0, 0.06, 1.3, 0.06, C.metal, D), P(-5.2, 1.0, 0, 0.7, 0.7, 0.05, C.yellow, T), P(-5.2, 1.12, 0.03, 0.1, 0.3, 0.01, C.black, T), P(-5.2, 1.5, 0.03, 0.36, 0.1, 0.01, C.black, T));
  o.push(P(3.2, 0, 0, 0.6, 0.4, 0.5, C.wood, { detail: true, breakable: true }), P(3.05, 0.4, 0, 0.1, 0.12, 0.1, C.trim, cylT), P(3.3, 0.4, 0.1, 0.1, 0.12, 0.1, C.teal, cylT), P(3.25, 0.4, -0.12, 0.16, 0.2, 0.16, C.metal, cylT));
  for (let i = 0; i < 4; i++) o.push(P(-1.6 + i * 0.5, 0.045, lane + 0.86 + r.range(-0.05, 0.05), 0.4, 0.014, 0.3, C.woodDark, T)); // mud tracked about
  return o;
}

/** A removals lorry at the kerb, its tail lift down with a wardrobe on it. Built like a parked car: nose towards +z, 1.78 m wide; the lift ends at z = -4.5. */
export function movingTruck(): Block[] {
  const o: Block[] = [P(0, 0.4, -0.9, 1.78, 2.5, 4.9, C.trim, { shape: 'round' }), P(0, 0.4, 2.35, 1.74, 1.5, 1.6, C.tangerine, { shape: 'round' }), P(0, 1.2, 2.95, 1.6, 0.6, 0.45, C.glassDark, { shape: 'round', ghost: true }), P(0, 0.3, 0, 1.6, 0.2, 6.4, C.metalDark, { shape: 'round', ghost: true })];
  for (const s of [-1, 1]) {
    o.push(P(s * 0.895, 1.2, -0.9, 0.01, 1.1, 3.6, C.tangerine, T), P(s * 0.9, 1.5, -0.9, 0.01, 0.2, 2.6, C.trim, T), P(s * 0.9, 1.25, -0.4, 0.01, 0.14, 1.6, C.trim, T), P(s * 0.875, 1.3, 2.4, 0.01, 0.44, 0.7, C.glassDark, T));
    for (const z of [2.3, -1.6, -2.6]) o.push(P(s * 0.76, 0, z, 0.26, 0.8, 0.8, C.tyre, ball));
    o.push(P(s * 0.58, 0.72, 3.15, 0.3, 0.16, 0.04, C.lamp, L), P(s * 0.6, 0.5, -3.36, 0.24, 0.2, 0.03, C.red, T), P(s * 0.7, 0.2, -3.9, 0.06, 0.3, 1.1, C.metalDark, T));
  }
  o.push(P(0, 0.72, -3.355, 1.5, 2.06, 0.02, C.black, T), P(0, 0.44, -3.95, 1.6, 0.08, 1.1, C.metal, D), P(0, 2.9, -3.3, 1.78, 0.2, 0.2, C.metalDark, T), P(0.2, 0.52, -3.95, 0.9, 1.5, 0.5, C.woodDark, D), P(0.2, 0.9, -4.21, 0.03, 0.3, 0.02, C.yellow, T), P(0.2, 0.52, -4.205, 0.02, 1.5, 0.01, C.black, T));
  // It works: found by these tags (the box first, the cab second) and driven as it stands, wardrobe and all.
  o.forEach((k, i) => (k.tag = i ? 'part' : 'car:lorry'));
  return o;
}

// ---------------------------------------------------------------------------------------------------------------
// Standing things in the town
// ---------------------------------------------------------------------------------------------------------------

/** Footprints of everything standing, so nothing new is stood inside something old. */
class Footprints {
  private readonly cells = new Map<number, number[]>();
  private readonly r: number[] = [];
  private key(cx: number, cz: number): number { return (cx + 512) * 1024 + cz + 512; }
  add(x0: number, x1: number, z0: number, z1: number): void {
    const i = this.r.length;
    this.r.push(x0, x1, z0, z1);
    for (let cx = Math.floor(x0 / 6); cx <= Math.floor(x1 / 6); cx++) for (let cz = Math.floor(z0 / 6); cz <= Math.floor(z1 / 6); cz++) {
      const k = this.key(cx, cz), list = this.cells.get(k);
      if (list) list.push(i); else this.cells.set(k, [i]);
    }
  }
  free(x0: number, x1: number, z0: number, z1: number): boolean {
    const r = this.r;
    for (let cx = Math.floor(x0 / 6); cx <= Math.floor(x1 / 6); cx++) for (let cz = Math.floor(z0 / 6); cz <= Math.floor(z1 / 6); cz++) {
      const list = this.cells.get(this.key(cx, cz));
      if (list) for (const i of list) if (x0 < r[i + 1]! && x1 > r[i]! && z0 < r[i + 3]! && z1 > r[i + 2]!) return false;
    }
    return true;
  }
}

/** The part of a prefab that takes up room on the ground: everything but flat decals and what hangs above head height. */
function footprint(blocks: Block[]): [number, number, number, number] | null {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const b of blocks) {
    if (b.h < 0.05 || b.y - b.h / 2 - groundHeight(b.x, b.z) > 2.3) continue;
    x0 = Math.min(x0, b.x - b.w / 2); x1 = Math.max(x1, b.x + b.w / 2); z0 = Math.min(z0, b.z - b.d / 2); z1 = Math.max(z1, b.z + b.d / 2);
  }
  return x1 > x0 ? [x0, x1, z0, z1] : null;
}

/** Where the town is busy: 2 downtown, 1 where people live, 0 out by the lake, the woods and the hill. */
export function bustle(x: number, z: number): 0 | 1 | 2 {
  if (x > -82 && x < 24 && z > 12 && z < 204) return 2;
  if (x < -97 || z < -90 || x > 206 || (x > 140 && z < 10)) return 0;
  return 1;
}

/** The lot of the heroes' house: its drive, front path and lawn open onto Hollow Lane here, and nothing new may stand in the way. */
export const HOME_GATE = { x0: -2, x1: 22.6, z0: 8.6, z1: 19.4 };

/** What a parked car is likely to be: mostly saloons and hatchbacks, the odd van. */
const CAR_MIX = [0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6] as const;
const PAINT = [...CAR_COLORS, C.black, C.wallTeal, C.tangerine, C.wallBlue, C.hedge, C.wallCream];

/** A car under a dust sheet. It has been "about to be restored" for eleven years. */
function tarped(): Block[] {
  const o: Block[] = [P(0, 0.2, 0, 1.78, 0.86, 4.3, C.wallGrey, { shape: 'round' }), P(0, 0.96, -0.2, 1.62, 0.52, 2.4, C.wallGrey, { shape: 'round' }), P(0, 0.7, 1.1, 1.8, 0.04, 0.05, C.black, T), P(0, 0.7, -1.5, 1.8, 0.04, 0.05, C.black, T)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.push(P(sx * 0.78, 0, sz * 1.3, 0.26, 0.5, 0.66, C.tyre, ball));
  o.forEach((k, i) => (k.tag = i ? 'part' : 'car:tarped')); // under the sheet it still runs (sim/vehicles.ts findParkedCars)
  return o;
}

/**
 * Street furniture and clutter for the whole town. `rng` is this module's own stream: draw from it freely.
 * `standing` is everything built so far: nothing is stood in it, across a block tagged 'drive', or in the water.
 */
export function streetLife(rng: Rng, standing: Block[] = [], doors: readonly { x: number; z: number; yaw: number }[] = []): StreetLife {
  propN = LIFE_PROPS; // its own run of numbers, so the street comes out the same every time it is laid out
  const out: Block[] = [], seats: Spot[] = [], stalls: Spot[] = [];
  const taken = new Footprints(), roads = new Footprints(), drives: Block[] = [];
  // The way to every front door stays open: two metres wide from the wall to 2.4 m out past the spot people arrive at
  // (a door spot is 1.5 m outside its wall, looking in). Nothing of ours is ever stood on a doorstep.
  for (const d of doors) {
    const fx = Math.sin(d.yaw), fz = Math.cos(d.yaw), ax = d.x - fx * 2.4, az = d.z - fz * 2.4, bx = d.x + fx * 1.5, bz = d.z + fz * 1.5;
    const wx = Math.abs(fz), wz = Math.abs(fx);
    taken.add(Math.min(ax, bx) - wx, Math.max(ax, bx) + wx, Math.min(az, bz) - wz, Math.max(az, bz) + wz);
  }
  for (const b of standing) {
    if (Math.abs(b.x) > 320) continue; // the pocket dimensions are somebody else's
    const g = groundHeight(b.x, b.z), top = b.y + b.h / 2 - g, bottom = b.y - b.h / 2 - g;
    if (b.tag === 'drive') drives.push(b);
    if (b.tag === 'drive' || b.color === C.water || (top > 0.3 && (b.ghost ? b.h > 0.3 && bottom < 0.8 : bottom < 2.6 || b.w * b.d > 9))) taken.add(b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2);
  }
  taken.add(HOME_GATE.x0, HOME_GATE.x1, HOME_GATE.z0, HOME_GATE.z1);
  // Roads and pavements are not obstacles to the furniture meant for them, only to things looking for a free patch of grass.
  for (const s of STREETS) { const x0 = s.axis === 'x' ? s.a - 5 : s.at - 6.8, x1 = s.axis === 'x' ? s.b + 5 : s.at + 6.8, z0 = s.axis === 'x' ? s.at - 6.8 : s.a - 5, z1 = s.axis === 'x' ? s.at + 6.8 : s.b + 5; roads.add(x0, x1, z0, z1); }
  for (const [x, z] of [[-62, -142], [90, 164], [-60, 204]]) roads.add(x! - 12.5, x! + 12.5, z! - 12.5, z! + 12.5); // turning circles
  roads.add(144, 156, -140, -56); // the road up the hill

  /** Street coordinates (t along, off across from the centre line) to the map. */
  const W = (s: Street, t: number, off: number): [number, number] => (s.axis === 'x' ? [t, s.at + off] : [s.at + off, t]);
  /** The turn that points a prefab's +z from the kerb to the walking strip. */
  const kerbQ = (s: Street, sd: number): Q => (s.axis === 'x' ? (sd > 0 ? 0 : 2) : sd > 0 ? 1 : 3);
  /** The turn that points a parked car's nose the way traffic on that side drives (on the right). */
  const laneQ = (s: Street, sd: number): Q => (s.axis === 'z' ? (sd < 0 ? 0 : 2) : sd > 0 ? 1 : 3);
  /** Streets that cross a street or end on it, as the road builder sees them. */
  const cross = new Map<Street, Street[]>(STREETS.map((s) => [s, STREETS.filter((o) => o.axis !== s.axis && o.at > s.a - 5 && o.at < s.b + 5 && s.at > o.a - 6 && s.at < o.b + 6)]));
  /** True where the sidewalk on side `sd` of `s` is whole from t0 to t1 (it breaks where another street comes through). */
  const paved = (s: Street, sd: number, t0: number, t1: number): boolean => t0 >= s.a && t1 <= s.b && !cross.get(s)!.some((o) => s.at + sd * 5.6 >= o.a - 1 && s.at + sd * 5.6 <= o.b + 1 && t1 > o.at - KERB && t0 < o.at + KERB);
  /** How far t is from the nearest junction on `s`: from the kerb of a crossing street, or from the street's own end. */
  const fromJunction = (s: Street, t: number): number => Math.min(t - s.a, s.b - t, ...cross.get(s)!.map((o) => Math.abs(t - o.at) - KERB));
  /** Where a block tagged 'drive' meets street `s` on side `sd`: [centre along the street, half-width along it], or null if it opens elsewhere. */
  const opens = (k: Block, s: Street, sd: number): [number, number] | null => {
    const across = s.axis === 'x' ? k.z : k.x, along = s.axis === 'x' ? k.x : k.z, half = (s.axis === 'x' ? k.d : k.w) / 2, len = (s.axis === 'x' ? k.w : k.d) / 2;
    const end = sd * (across - s.at) - half; // the end of the drive nearest the street
    return end > 3 && end < 9.5 && along > s.a - 2 && along < s.b + 2 ? [along, len] : null;
  };
  /** True if a driveway or garden path (or the heroes' own lot) opens onto side `sd` of `s` between t0 and t1. */
  const driveway = (s: Street, sd: number, t0: number, t1: number): boolean => {
    if (s.axis === 'x' && s.at === 20 && sd < 0 && t1 > HOME_GATE.x0 && t0 < HOME_GATE.x1) return true;
    return drives.some((k) => { const o = opens(k, s, sd); return o !== null && t1 > o[0] - o[1] - 0.4 && t0 < o[0] + o[1] + 0.4; });
  };

  /** Keeps blocks that already stand where they should, if their footprint is free (and, if asked, off every road and pavement); remembers it. `pad` is the gap they want around them. */
  const fixed = (blocks: Block[], pad = 0.05, offRoad = false): boolean => {
    const f = footprint(blocks);
    if (f) {
      if (!taken.free(f[0] - pad, f[1] + pad, f[2] - pad, f[3] + pad) || groundHeight(f[0], f[2]) < -0.05 || groundHeight(f[1], f[3]) < -0.05) return false;
      if (offRoad && !roads.free(f[0], f[1], f[2], f[3])) return false;
      taken.add(f[0], f[1], f[2], f[3]);
    }
    out.push(...blocks);
    return true;
  };
  /** Stands a prefab at (x, z) if there is room. The blocks are moved in place either way, so only hand over fresh ones. */
  const put = (blocks: Block[], x: number, z: number, q: Q = 0, dy = 0, pad = 0.05, offRoad = false): boolean => fixed(at(blocks, x, z, q, dy), pad, offRoad);
  /** Like put(), but off the roads, and trying spots further and further from (x, z), out to `reach` metres, before giving up. Returns where it ended up. */
  const near = (blocks: Block[], x: number, z: number, q: Q = 0, reach = 6, pad = 0.3): [number, number] | null => {
    const f = footprint(at(blocks.map((b) => ({ ...b })), 0, 0, q));
    if (!f) return null;
    for (let ring = 0; ring <= reach; ring++) for (let k = 0; k < (ring ? 8 : 1); k++) {
      const a = (k * Math.PI) / 4 + ring * 0.4, cx = x + Math.cos(a) * ring, cz = z + Math.sin(a) * ring, x0 = cx + f[0] - pad, x1 = cx + f[1] + pad, z0 = cz + f[2] - pad, z1 = cz + f[3] + pad;
      if (!taken.free(x0, x1, z0, z1) || !roads.free(x0, x1, z0, z1) || Math.abs(groundHeight(x0, z0) - groundHeight(x1, z1)) > 0.15 || groundHeight(cx, cz) < -0.05) continue;
      out.push(...at(blocks, cx, cz, q));
      taken.add(cx + f[0], cx + f[1], cz + f[2], cz + f[3]);
      return [cx, cz];
    }
    return null;
  };
  const sit = (lx: number, lz: number, yaw: number, x: number, z: number, q: Q, name?: string, y?: number): void => { seats.push(spot(lx, lz, yaw, x, z, q, name, y)); };
  const wait = (lx: number, lz: number, yaw: number, x: number, z: number, q: Q, name?: string, y?: number): void => { stalls.push(spot(lx, lz, yaw, x, z, q, name, y)); };
  /** Stands kerb furniture on side `sd` of `s` at t, if the pavement is whole there and no drive opens onto it. `len` is its length along the kerb. */
  const kerb = (blocks: Block[], s: Street, sd: number, t: number, len: number, off = FURNITURE): boolean => {
    if (!paved(s, sd, t - len / 2 - 0.2, t + len / 2 + 0.2) || driveway(s, sd, t - len / 2, t + len / 2)) return false;
    const [x, z] = W(s, t, sd * off);
    return put(blocks, x, z, kerbQ(s, sd), PAVE);
  };
  /** Looks for room for kerb furniture near t, stepping outwards. Returns the t it went to. */
  const kerbNear = (make: () => Block[], s: Street, sd: number, t: number, len: number, reach = 10): number | null => {
    for (let k = 0; k <= reach; k += 0.75) for (const u of k ? [t + k, t - k] : [t]) if (fromJunction(s, u) >= len / 2 + 3.6 && kerb(make(), s, sd, u, len)) return u;
    return null;
  };
  /** Stands a prefab on the verge behind the pavement of `s` (`off` from the centre line), trying places along the street either way from t. */
  const verge = (make: () => Block[], s: Street, sd: number, t: number, off: number, q: Q, reach = 16, pad = 0.2): [number, number] | null => {
    for (let k = 0; k <= reach; k++) for (const u of k ? [t + k, t - k] : [t]) {
      const [x, z] = W(s, u, sd * off);
      if (u > s.a + 3 && u < s.b - 3 && put(make(), x, z, q, 0, pad, true)) return [x, z];
    }
    return null;
  };
  const S = (at: number, axis: 'x' | 'z'): Street => STREETS.find((s) => s.at === at && s.axis === axis)!;
  const hollow = S(20, 'x'), main = S(-60, 'z'), scrap = S(120, 'x'), dull = S(-40, 'x'), market = S(72, 'x'), second = S(15, 'z'), third = S(90, 'z'), west = S(-100, 'z');

  // --- Set pieces first, so the everyday clutter fits itself around them --------------------------------------

  // Bus stops: a slim shelter in the furniture strip, open to the road, with a flag and a timetable. The bay in front stays empty for the bus.
  const busShelter = (): Block[] => {
    const o: Block[] = [P(0, 0, 0.33, 3.9, 2.3, 0.06, C.glass, D), P(0, 0, 0.33, 4, 0.12, 0.1, C.metalDark, T), P(-1.95, 0, 0.05, 0.06, 2.3, 0.62, C.glass, D), P(0, 2.45, -0.1, 4.3, 0.14, 1.2, C.roofTeal, { shape: 'round', ghost: true }), P(0, 2.36, -0.1, 4.2, 0.1, 1.1, C.trim, T)];
    for (const x of [-1.95, 0, 1.95]) o.push(P(x, 0, 0.33, 0.1, 2.45, 0.1, C.metalDark, D));
    o.push(P(0.3, 0.4, 0.06, 2.6, 0.08, 0.4, C.wood, D), P(-0.9, 0, 0.06, 0.08, 0.4, 0.36, C.metalDark, D), P(1.5, 0, 0.06, 0.08, 0.4, 0.36, C.metalDark, D)); // the bench
    o.push(P(-1.3, 0.9, 0.295, 0.9, 1.2, 0.01, C.trim, T), P(-1.3, 1.8, 0.29, 0.7, 0.16, 0.01, C.tangerine, T), P(-1.3, 1.0, 0.288, 0.6, 0.6, 0.01, C.wallBlue, T), P(0.9, 1.1, 0.295, 1.6, 0.9, 0.01, rng.pick([C.wallPink, C.wallYellow, C.teal]), T), P(0.9, 1.3, 0.288, 1, 0.3, 0.01, C.black, T)); // the map and an advert
    o.push(...at(roadSign(4), 2.5, 0.1, 1), P(0, 2.3, -0.1, 1.2, 0.08, 0.2, C.lamp, L));
    return o;
  };
  const busStop = (s: Street, sd: number, t: number, name: string): void => {
    const u = kerbNear(busShelter, s, sd, t, 5.4, 14);
    if (u === null) return;
    const [x, z] = W(s, u, sd * FURNITURE), q = kerbQ(s, sd), [lx, lz] = W(s, u, sd * PARKING), along = s.axis === 'x';
    sit(-0.3, 0.04, Math.PI, x, z, q, name, PAVE + 0.48); sit(0.9, 0.04, Math.PI, x, z, q, name, PAVE + 0.48);
    wait(-1.5, -0.12, Math.PI, x, z, q, name, PAVE); wait(3.1, 0.75, Math.PI, x, z, q, name, PAVE); wait(-2.8, 0.7, Math.PI, x, z, q, name, PAVE);
    taken.add(lx - (along ? 8 : 1), lx + (along ? 8 : 1), lz - (along ? 1 : 8), lz + (along ? 1 : 8));
    for (const k of [-6.5, 6.5]) out.push(strip(s.axis, u + k, s.at + sd * PARKING, 0.047, 0.14, 1.9, 0.012, C.yellow, T));
    out.push(strip(s.axis, u, s.at + sd * 2.62, 0.047, 13, 0.14, 0.012, C.yellow, T));
    for (const k of [-3.2, -1.6, 0, 1.6, 3.2]) out.push(strip(s.axis, u + k, s.at + sd * PARKING, 0.047, 0.9, 0.5 + Math.abs(k) * 0.12, 0.012, C.yellow, T));
  };
  busStop(main, -1, 56, 'Bus stop: Main Street'); busStop(main, 1, 134, 'Bus stop: Main Street south');
  busStop(scrap, 1, 36, 'Bus stop: School'); busStop(hollow, -1, -70, 'Bus stop: Hollow Lane'); busStop(hollow, 1, 120, 'Bus stop: Hollow Lane east');
  busStop(market, -1, 150, 'Bus stop: Market Street'); busStop(dull, 1, 10, 'Bus stop: Dull Street'); busStop(west, 1, -66, 'Bus stop: Lake'); busStop(third, -1, 45, 'Bus stop: Third Street');

  // Phone boxes, and the queue for them.
  for (const [s, sd, t] of [[main, 1, 44], [hollow, 1, -44], [scrap, 1, 54]] as const) {
    const u = kerbNear(phoneBooth, s, sd, t, 1.2);
    if (u !== null) wait(0, 0.95, Math.PI, ...W(s, u, sd * FURNITURE), kerbQ(s, sd), 'Phone box', PAVE);
  }

  // Roadworks on Second Street, across from the green. They have been "nearly finished" since spring.
  if (fromJunction(second, 50) > 16 && !driveway(second, 1, 42, 58)) {
    const [x, z] = W(second, 50, FURNITURE), q = kerbQ(second, 1), blocks = at(roadworks(rng), x, z, q);
    for (const b of blocks) if (Math.abs(b.x - second.at) > KERB) b.y += PAVE; // what stands on the pavement stands on its slab
    if (fixed(blocks)) { wait(-1, 1.05, Math.PI, x, z, q, 'Roadworks', PAVE); wait(0.7, 1.15, Math.PI, x, z, q, 'Roadworks', PAVE); }
  }

  // The removals lorry on Market Street, and the household it is failing to fit through the front door.
  for (let t = 112; t < 188; t++) {
    const s = market, sd = -1; // the north side: a lorry facing -x there has its tail lift at larger t
    if (fromJunction(s, t) < 14 || driveway(s, sd, t - 3.4, t + 4.7)) continue;
    if (!put(movingTruck(), ...W(s, t, sd * PARKING), laneQ(s, sd), 0, 0.2)) continue;
    const back = t + 5.6, kq = kerbQ(s, sd);
    if (kerb([...carton(-0.6, 0, 0, 0.6, 0.5), ...carton(-0.6, 0.5, 0.02, 0.5, 0.4), ...carton(0.2, 0, -0.05, 0.55, 0.45), ...carton(0.9, 0, 0, 0.5, 0.5), P(0.9, 0.5, 0, 0.3, 0.4, 0.3, C.wallSage, ball)], s, sd, back, 2.2)) wait(-1.6, 0.6, Math.PI / 2, ...W(s, back, sd * FURNITURE), kq, 'Removals', PAVE);
    const sofa = (): Block[] => [
      P(0, 0, 0, 2.2, 0.44, 0.9, C.wallViolet, soft), P(0, 0.4, 0.36, 2.2, 0.56, 0.24, C.wallViolet, soft), P(-1, 0.4, 0, 0.24, 0.3, 0.9, C.wallViolet, softT), P(1, 0.4, 0, 0.24, 0.3, 0.9, C.wallViolet, softT), P(-0.4, 0.44, -0.05, 0.7, 0.14, 0.6, C.wallPink, softT), // facing the street
      P(1.6, 0, 0.2, 0.3, 0.05, 0.3, C.metalDark, cylT), P(1.6, 0, 0.2, 0.06, 1.5, 0.06, C.metal, cyl), P(1.6, 1.5, 0.2, 0.6, 0.4, 0.6, C.wallYellow, { shape: 'cone', ...T }), // its standard lamp
    ];
    const rest = (): Block[] => [...carton(-0.6, 0, 0.1, 0.7, 0.55), ...carton(-0.65, 0.55, 0.1, 0.5, 0.4), ...carton(0.2, 0, -0.1, 0.55, 0.5), P(0.2, 0.5, -0.1, 0.4, 0.5, 0.4, C.hedge, ball), P(1, 0, 0.1, 0.7, 1.1, 0.6, C.woodDark, D), P(1, 1.1, 0.1, 0.5, 0.46, 0.4, C.metalDark, softT), P(1, 1.2, -0.105, 0.36, 0.3, 0.01, C.glassDark, T)];
    const p = verge(sofa, s, sd, t + 1, 8.3, kq, 14);
    if (p) { sit(-0.4, -0.05, Math.PI, p[0], p[1], kq, 'Sofa on the lawn', 0.46); sit(0.5, -0.05, Math.PI, p[0], p[1], kq, 'Sofa on the lawn', 0.46); }
    verge(rest, s, sd, t + 4, 8.4, kq, 14);
    break;
  }

  // Kiosks, carts and stalls in the public places: each takes the nearest room to where it would like to be.
  // Two places in the queue in front of the counter and, where the counter can be walked round, one behind it for whoever sells.
  const stallAt = (blocks: Block[], x: number, z: number, q: Q, name: string, reach = 8, seller = true): [number, number] | null => {
    const p = near(blocks, x, z, q, reach);
    if (!p) return null;
    // A place in the queue only where a body fits: the stall found room for itself, not for its customers.
    for (const [lx, lz] of [[0, 1.5], [0.5, 2.4]] as const) {
      const s = spot(lx, lz, Math.PI, p[0], p[1], q, name);
      if (taken.free(s.x - 0.3, s.x + 0.3, s.z - 0.3, s.z + 0.3)) stalls.push(s);
    }
    if (seller) wait(0, -0.72, 0, p[0], p[1], q, `${name} (seller)`);
    return p;
  };
  // The market on the green: six stalls in two rows facing each other across the path.
  ([[-27, 40.2, 0], [-22.4, 39.2, 0], [-8, 40.2, 0], [-27, 51.8, 2], [-7.6, 51.8, 2], [-3, 52.8, 2]] as const).forEach(([x, z, q], i) => {
    const p = stallAt(marketStall(rng, i), x, z, q, ['Greengrocer', 'Flower stall', 'Bakery stall', 'Bric-a-brac', 'Honey stall', 'Record stall'][i]!, 7);
    if (p && rng.next() < 0.7) near([...carton(0, 0, 0, 0.6, 0.5), P(0, 0.5, 0, 0.4, 0.26, 0.4, rng.pick(BRIGHT), ball)], p[0] + (q ? -1.9 : 1.9), p[1] + (q ? -0.4 : 0.4), 0, 2, 0.02);
  });
  const news = stallAt(newsStand(rng), -10, 28.4, 2, 'News stand', 9, false);
  if (news) for (const [x, z] of [[2.4, -1.4], [2.9, -2], [-2.6, -1.7]]) out.push(...small(at(pigeon(0, 0, 0, rng.int(0, 3) as Q), news[0] + x!, news[1] + z!)));
  stallAt(hotdogCart(), -24, 86.5, 2, 'Hot-dog cart', 7);
  stallAt(iceCart(), 15, -117, 3, 'Ice-cream cart', 6);
  stallAt(hotdogCart(), 47, 133.5, 2, 'Hot-dog cart: school', 6);
  stallAt(iceCart(), -109.8, -91, 3, 'Ice-cream cart: lake', 5);
  // The lemonade stand, on the lawn next door to the heroes' house, and two yard sales.
  const lemon = verge(lemonadeStand, hollow, -1, 30, 7.6, 0, 60, 0.1);
  if (lemon) { sit(0, -0.62, 0, lemon[0], lemon[1], 0, 'Lemonade stand (seller)', 0.48); wait(0, 0.95, Math.PI, lemon[0], lemon[1], 0, 'Lemonade stand'); }
  for (const [s, sd, t] of [[hollow, 1, 150], [dull, -1, 20]] as const) {
    const q = ((kerbQ(s, sd) + 2) % 4) as Q, p = verge(() => yardSale(rng), s, sd, t, 8.7, q, 30);
    if (p) { sit(-0.8, -1.1, 0, p[0], p[1], q, 'Yard sale (seller)', 0.42); wait(-1.3, 0.95, Math.PI, p[0], p[1], q, 'Yard sale'); wait(1, 0.9, Math.PI, p[0], p[1], q, 'Yard sale'); }
  }

  // Cafe tables by the hot-dog cart on the plaza and by the ice-cream cart in the park.
  for (const [x, z, shade] of [[-27.5, 83.5, C.tangerine], [-21, 88.6, C.teal], [-9, 88.6, C.tangerine], [-4, 84, C.teal], [10.5, -113.6, C.pink], [11, -120.4, C.trim], [18.5, -121, C.pink]] as const) {
    const q = rng.int(0, 1) as Q, p = near(cafeTable(shade, rng.pick([C.trim, C.wallYellow, C.wallPink])), x, z, q, 4, 0.25);
    if (p) for (const [lx, lz, yaw] of CAFE_SEATS) sit(lx, lz, yaw, p[0], p[1], q, 'Cafe table', 0.46);
  }

  // The statue on the plaza, its pigeons, and the busker on the green.
  const st = near(statue(), -15, 84, 0, 8, 0.8);
  if (st) { wait(-0.6, 3.2, Math.PI, st[0], st[1], 0, 'Statue'); wait(1.8, 2.6, Math.PI * 1.2, st[0], st[1], 0, 'Statue'); }
  const busk = near(buskerSpot(), -9.5, 43, 0, 6, 0.3);
  if (busk) { sit(0, -0.15, 0, busk[0], busk[1], 0, 'Busker', 0.48); wait(-0.9, 2.6, Math.PI, busk[0], busk[1], 0, 'Busker'); wait(0.5, 3, Math.PI, busk[0], busk[1], 0, 'Busker'); wait(1.7, 2.5, Math.PI, busk[0], busk[1], 0, 'Busker'); }
  for (const [x, z, n] of [[st?.[0] ?? -15, (st?.[1] ?? 84) + 3, 7], [-15, 50.5, 5], [-5, -114, 5], [44, 136, 4], [-112, -87, 4], [-36, 86, 3]] as const) for (let i = 0; i < n; i++) {
    const px = x + rng.range(-3, 3), pz = z + rng.range(-2.4, 2.4);
    if (taken.free(px - 0.2, px + 0.2, pz - 0.2, pz + 0.2) && roads.free(px - 0.2, px + 0.2, pz - 0.2, pz + 0.2) && groundHeight(px, pz) > -0.05) out.push(...small(at(pigeon(0, 0, 0, rng.int(0, 3) as Q, rng.pick([C.metal, C.wallGrey, C.metalDark, C.trim])), px, pz)));
  }

  // --- Street lamps: every 24 m on alternate sides, an arm over the road; on the main roads (Hollow Lane, Main Street,
  // Scrap Row, Market Street) on both sides, staggered, so a street reads as lit all the way along at night.
  const MAIN = new Set([0, 1, 5, 7]);
  /** Gateways off a pavement that are not driveways, kept clear of lamp posts: the junkyard gate on Scrap Row. */
  const gateway = (s: Street, sd: number, u: number): boolean => s.axis === 'x' && s.at === 120 && sd > 0 && u > 143 && u < 157;
  const lampAt = (s: Street, t: number, sd: number): void => {
    for (let k = 0; k < 8; k++) {
      const u = t + k * 1.7, [x, z] = W(s, u, sd * FURNITURE);
      if (!gateway(s, sd, u) && fromJunction(s, u) >= 5.5 && paved(s, sd, u - 0.3, u + 0.3) && !driveway(s, sd, u - 0.5, u + 0.5) && fixed(lamp(x, z, s.axis === 'x' ? 0 : -sd, s.axis === 'x' ? -sd : 0))) break;
    }
  };
  STREETS.forEach((s, i) => {
    for (let t = s.a + 11, n = i; t < s.b - 8; t += 24, n++) {
      const sd = n % 2 ? 1 : -1;
      lampAt(s, t, sd);
      if (MAIN.has(i) && t + 12 < s.b - 8) lampAt(s, t + 12, -sd);
    }
  });

  // --- Junctions: lights downtown, stop signs (with the street names) everywhere else -------------------------
  for (const h of STREETS) for (const v of STREETS) {
    if (h.axis !== 'x' || v.axis !== 'z' || !(v.at > h.a - 5 && v.at < h.b + 5 && h.at > v.a - 5 && h.at < v.b + 5)) continue;
    const jx = v.at, jz = h.at, lights = bustle(jx, jz) === 2;
    const arms = ([[1, 0, h], [-1, 0, h], [0, 1, v], [0, -1, v]] as const).filter(([dx, dz, s]) => (dx ? (dx > 0 ? s.b - jx : jx - s.a) : dz > 0 ? s.b - jz : jz - s.a) > 10);
    const through = (s: Street): boolean => arms.filter((a) => a[2] === s).length === 2;
    for (const [dx, dz, s] of arms) {
      if (!lights && through(s) && !(through(h) && through(v) && s === v)) continue; // the street that carries on has the right of way
      const rx = dz, rz = -dx, px = jx + dx * 5 + rx * 5, pz = jz + dz * 5 + rz * 5, t = s.axis === 'x' ? px : pz, sd = s.axis === 'x' ? rz : rx; // on the right of whoever drives up
      const q: Q = dz > 0 ? 0 : dx > 0 ? 1 : dz < 0 ? 2 : 3;
      if (!paved(s, sd, t - 0.3, t + 0.3) || !put(lights ? trafficLight(s === h) : stopSign(rng), px, pz, q, PAVE)) continue;
      if (lights) wait(0.95, 1.4, -Math.PI / 2, px, pz, q, 'Crossing', PAVE);
    }
  }

  // --- Parked cars: 3.5 m from the centre line, never within 9 m of a junction or across a drive ---------------
  for (const s of STREETS) for (const sd of [-1, 1]) {
    const q = laneQ(s, sd);
    let tick = -Infinity;
    for (let u = s.a + 12.2; u < s.b - 12; u += 6.2) {
      const [x, z] = W(s, u, sd * PARKING), zone = bustle(x, z);
      if (fromJunction(s, u) < 12 || !paved(s, sd, u - 3, u + 3) || driveway(s, sd, u - 2.95, u + 2.95) || !taken.free(x - 1, x + 1, z - 1, z + 1)) continue;
      if (zone === 2) { // marked bays, and a meter for each
        for (const e of [u - 3.1, u + 3.1]) if (Math.abs(e - tick) > 0.1) out.push(strip(s.axis, e, s.at + sd * (PARKING + 0.05), 0.047, 0.12, 1.9, 0.012, C.trim, T));
        tick = u + 3.1;
        if (rng.next() < 0.6) kerb(meter(), s, sd, u + 2.7, 0.3, 4.7);
      }
      if (zone && rng.next() < 0.22) out.push(P(x + rng.range(-0.3, 0.3), 0.045, z + rng.range(-0.3, 0.3), rng.range(0.5, 1.1), 0.012, rng.range(0.4, 0.9), C.tyre, cylT)); // where something has been leaking
      if (rng.next() > [0.07, 0.24, 0.6][zone]) continue;
      const kind = rng.pick(CAR_MIX), color = rng.pick(PAINT), [cx, cz] = W(s, u + rng.range(-0.45, 0.45), sd * (PARKING + rng.range(0, 0.09)));
      const blocks = rng.next() < (zone === 1 ? 0.06 : 0.02) ? tarped() : car(color, true, kind);
      if (blocks.length > 9) {
        if (kind === 3 && rng.next() < 0.7) blocks.push(...carton(0.3, 0.98, -1.7, 0.6, 0.45), P(-0.3, 0.98, -0.9, 0.66, 0.24, 0.66, C.tyre, cylT), P(0.35, 0.98, -0.8, 0.5, 0.3, 0.5, rng.pick([C.red, C.blue, C.metal]), cylT));
        if (kind === 4) { blocks.push(P(0.865, 1.25, -0.9, 0.01, 0.5, 1.3, rng.pick(BRIGHT), softT), P(-0.865, 1.25, -0.9, 0.01, 0.5, 1.3, rng.pick(BRIGHT), softT)); if (rng.next() < 0.6) blocks.push(P(0.2, 2.03, -0.4, 0.05, 0.05, 2.8, C.metal, T), P(0.55, 2.03, -0.4, 0.05, 0.05, 2.8, C.metal, T), P(0.375, 2.04, -0.4, 0.4, 0.03, 2.4, C.metal, T)); }
        if (kind === 2 && rng.next() < 0.3) blocks.push(P(0, 1.5, -0.6, 0.9, 0.34, 1.8, C.black, softT)); // a roof box
        if (zone === 2 && rng.next() < 0.05) blocks.push(P(0.82, 0, kind === 5 ? 0.8 : 1.3, 0.2, 0.56, 0.76, C.yellow, softT)); // clamped
      }
      put(blocks, cx, cz, rng.next() < 0.07 ? (((q + 2) % 4) as Q) : q, 0, 0.12);
    }
  }

  // --- Kerb furniture: thick downtown, thinner where people live, a sign and a hydrant now and then out of town ---
  type Item = [weight: number, len: number, make: () => Block[], then?: (x: number, z: number, q: Q) => void];
  const kerbBench: Item = [1.8, 2.1, () => small(bench(rng.pick([C.wood, C.woodDark, C.roofTeal]))), (x, z, q) => { for (const [lx, lz] of BENCH_SEATS) sit(lx, lz, 0, x, z, q, undefined, PAVE + 0.48); }];
  const newsRow = (): Block[] => { const n = rng.int(1, 3), o: Block[] = []; for (let i = 0; i < n; i++) o.push(...at(newsBox(rng.pick([C.yellow, C.red, C.teal, C.blue])), (i - (n - 1) / 2) * 0.58, 0)); return o; };
  const bollards = (): Block[] => [-0.9, 0, 0.9].flatMap((x) => at(bollard(), x, -0.2));
  const TABLES: Item[][] = [
    [[1.5, 0.3, () => roadSign(3)], [0.6, 0.5, () => hydrant(C.yellow)], [0.5, 0.6, () => bin(0)], [1.5, 1.4, () => streetTree(rng)], [0.5, 0.3, () => roadSign(1)], [0.3, 1, () => cabinet()]],
    [[3, 1.4, () => streetTree(rng)], [1.2, 0.6, () => bin(rng.int(0, 1))], [1, 0.5, () => hydrant()], [0.3, 0.6, () => postBox()], [1.3, 1.4, () => [...at(wheelie(C.hedge), -0.35, 0), ...at(wheelie(rng.pick([C.blue, C.metalDark, C.rust])), 0.35, 0.03)]],
      [kerbBench[0] * 0.25, kerbBench[1], kerbBench[2], kerbBench[3]], [0.8, 0.3, () => roadSign(rng.pick([1, 3]))], [0.3, 1, () => cabinet()], [0.25, 1.8, newsRow], [0.4, 1.7, () => planter(rng)], [0.12, 1, () => trolley(rng.next() < 0.5)]],
    [[3, 0.6, () => bin(rng.int(0, 1), rng.pick([C.roofTeal, C.metalDark, C.roofRed]))], [1, 1.8, recycling], [0.7, 0.6, () => postBox(rng.pick([C.blue, C.red]))], [1.2, 1.8, newsRow], [1.7, 1.7, () => planter(rng, rng.range(1.4, 2.2))], [2.6, 1.4, () => streetTree(rng)],
      [1.3, 5.6, () => bikeRack(rng, 3)], [0.6, 3.7, () => bikeRack(rng, 2)], kerbBench, [0.5, 0.5, () => hydrant()], [1, 2.2, bollards], [0.5, 1, () => cabinet()], [0.7, 0.3, () => roadSign(rng.pick([0, 0, 2]))], [0.6, 1.7, () => moped(rng.pick(BRIGHT))], [0.15, 1, () => trolley()]],
  ];
  const GAPS = [[16, 34], [7, 16], [1.6, 4.6]] as const;
  for (const s of STREETS) for (const sd of [-1, 1]) {
    for (let t = s.a + rng.range(3, 8); t < s.b - 4;) {
      const [x, z] = W(s, t, sd * FURNITURE), zone = bustle(x, z), table = TABLES[zone]!;
      let n = rng.next() * table.reduce((sum, it) => sum + it[0], 0), it = table[0]!;
      for (const k of table) if ((n -= k[0]) < 0) { it = k; break; }
      if (fromJunction(s, t) > it[1] / 2 + 3.6 && kerb(it[2](), s, sd, t, it[1])) it[3]?.(x, z, kerbQ(s, sd));
      t += it[1] + rng.range(GAPS[zone][0], GAPS[zone][1]);
    }
  }

  // --- Front lawns: wherever a drive or a garden path meets a street, somebody lives ---------------------------
  for (const k of drives) for (const s of STREETS) for (const sd of [-1, 1]) {
    const o = opens(k, s, sd);
    if (!o) continue;
    const [u, len] = o, wide = len > 1.7, kq = kerbQ(s, sd), out2 = ((kq + 2) % 4) as Q, [cx, cz] = W(s, u, sd * (s.axis === 'x' ? Math.abs(k.z - s.at) : Math.abs(k.x - s.at)));
    if (wide) {
      if (rng.next() < 0.3) { // a hoop beside the drive, the board over it
        const side = rng.next() < 0.5 ? -1 : 1;
        for (const e of [side, -side]) { const [x, z] = W(s, u + e * (len + 0.5), sd * 9.4); if (put(hoop(), x, z, s.axis === 'x' ? (e > 0 ? 3 : 1) : e > 0 ? 2 : 0, 0, 0.02, true)) break; }
      }
      if (rng.next() < 0.25) out.push(...at(chalk(rng, rng.int(0, 2)), cx, cz, kq, 0.065));
      if (rng.next() < 0.45) { const [x, z] = W(s, u + (rng.next() < 0.5 ? -1 : 1) * (len + rng.range(1, 3)), sd * rng.range(7.6, 10)); put(toy(rng, rng.int(0, 5)), x, z, rng.int(0, 3) as Q, 0, 0.1); }
      if (s === dull) kerb([...at(wheelie(C.hedge), -0.35, 0), ...at(wheelie(rng.pick([C.blue, C.metalDark])), 0.35, 0.03)], s, sd, u + (rng.next() < 0.5 ? -1 : 1) * (len + 1.2), 1.3); // bin day on Dull Street
    } else {
      if (rng.next() < 0.3) for (let i = rng.int(1, 3); i > 0; i--) { const [x, z] = W(s, u + (rng.next() < 0.5 ? -1 : 1) * (len + rng.range(0.4, 1.6)), sd * rng.range(7.5, 10.5)); put(gnome(rng), x, z, out2, 0, 0.05); }
      if (rng.next() < 0.2) { const [x, z] = W(s, u + (rng.next() < 0.5 ? -1 : 1) * rng.range(3, 6), sd * rng.range(8, 10)); put(leafPile(rng), x, z, rng.int(0, 3) as Q, 0, 0.1); }
      if (rng.next() < 0.2 && paved(s, sd, u - 2, u + 2)) out.push(...at(chalk(rng, rng.int(0, 2)), ...W(s, u + rng.range(-1, 1) * 3, sd * 6), kq, PAVE)); // on the pavement by the gate
      if (rng.next() < 0.15) { const [x, z] = W(s, u + (rng.next() < 0.5 ? -1 : 1) * (len + rng.range(1.5, 3)), sd * rng.range(7.6, 9.6)); put(toy(rng, rng.int(0, 4)), x, z, rng.int(0, 3) as Q, 0, 0.1); }
    }
  }

  // --- Under foot: drains at the kerb, manholes, puddles ------------------------------------------------------
  for (const s of STREETS) {
    for (const sd of [-1, 1]) for (let t = s.a + rng.range(6, 20); t < s.b - 5; t += rng.range(30, 48)) {
      if (!paved(s, sd, t - 1, t + 1)) continue;
      out.push(strip(s.axis, t, s.at + sd * 4.26, 0.047, 0.84, 0.42, 0.012, C.metalDark, T), strip(s.axis, t, s.at + sd * 4.26, 0.049, 0.7, 0.28, 0.012, C.black, T));
      if (bustle(...W(s, t, 0)) && rng.next() < 0.35) out.push(strip(s.axis, t + rng.range(1.5, 4), s.at + sd * rng.range(3.7, 4.2), 0.046, rng.range(1, 2.2), rng.range(0.5, 0.9), 0.012, C.glassDark, cylT));
    }
    for (let t = s.a + rng.range(10, 30); t < s.b - 8; t += rng.range(40, 70)) {
      const [x, z] = W(s, t, rng.pick([-1.6, 1.6, 0.4]));
      if (fromJunction(s, t) > 3) out.push(P(x, 0.044, z, 0.9, 0.014, 0.9, C.metalDark, cylT), P(x, 0.046, z, 0.66, 0.014, 0.66, C.asphalt, cylT), P(x, 0.048, z, 0.12, 0.014, 0.4, C.metalDark, T));
    }
  }

  return { blocks: out, seats, stalls };
}

/** One of everything along 76 m of street around the origin, cars of every kind at the kerb: for the preview page. */
export function previewStreet(): Block[] {
  propN = 0;
  const r = new Rng(7), o: Block[] = road('x', 0, -38, 38);
  let x = -36;
  const k = (blocks: Block[], len: number, q: Q = 0): void => { o.push(...at(blocks, x + len / 2, FURNITURE, q, PAVE)); x += len + 0.8; };
  k(bin(0), 0.6); k(bin(1), 0.6); k(bin(2), 0.6); k(recycling(), 1.8); k(wheelie(), 0.6); k(postBox(), 0.6); k(newsBox(C.yellow), 0.5); k(newsBox(C.red), 0.5); k(meter(), 0.2); k(hydrant(), 0.4); k(bollard(), 0.3);
  k(planter(r), 1.7); k(streetTree(r), 1.4); k(bikeRack(r, 3), 5.6); k(small(bench()), 2); k(phoneBooth(), 1); k(cabinet(), 1);
  for (let i = 0; i < 5; i++) k(roadSign(i), 0.3);
  k(stopSign(r), 0.9); k(moped(C.teal), 1.7); k(trolley(), 1); k(trolley(true), 1); k(cone(), 0.4); k(barrier(), 2.1); k(leafPile(r), 1.4); k(trafficLight(false), 0.5); k(lamp(0, 0, 0, -1).map((b) => ({ ...b })), 0.5);
  for (let i = 0; i < 7; i++) o.push(...at(car(CAR_COLORS[i]!, true, i), -30 + i * 6.4, PARKING, 1));
  o.push(...at(tarped(), 16, PARKING, 1), ...at(movingTruck(), -26, -PARKING, 3), ...at(skip(r), -12, -PARKING), ...at(roadworks(r), 8, -FURNITURE, 2), ...at(car(C.rust, false, 3), 27, -PARKING, 3));
  // Across the road, behind the far pavement: the stalls and the set pieces, facing the street.
  [0, 1, 2, 3, 4, 5].forEach((i) => o.push(...at(marketStall(r, i), -30 + i * 4.2, -11)));
  o.push(...at(hotdogCart(), -2, -10.5), ...at(iceCart(), 3, -10.5), ...at(lemonadeStand(), 8, -10.5), ...at(newsStand(r), 14, -11), ...at(cafeTable(C.tangerine), 19, -10), ...at(cafeTable(null), 22.5, -10, 1), ...at(picnicTable(), 26.5, -10.5), ...at(statue(), 32, -11));
  o.push(...at(yardSale(r), -27, -18), ...at(buskerSpot(), -19, -18), ...at(hoop(), -13, -18), ...at(gnome(r), -10.5, -17.5), ...at(gnome(r), -10, -18));
  for (let i = 0; i < 6; i++) o.push(...at(toy(r, i), -7 + i * 2.2, -18));
  for (let i = 0; i < 3; i++) o.push(...at(chalk(r, i), 9 + i * 4, -18));
  return o;
}
