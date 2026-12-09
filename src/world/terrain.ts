import { bunkerAt } from './bunker/layout';
import { dimensionGround } from './dimensions';

/** The shape of the land: where it is flat, where it rises and where it stops. No blocks here, only heights. */

/** Half-size of the town square around the origin. */
export const TOWN_EXTENT = 250;
export const HILL = { x: 150, z: -150, r: 95, h: 20 };
export const LAKE = { x: -150, z: -85, r: 46 };
/** The crag north of town that carries the academy: centre, base radius, radius of the flat summit, summit height. */
export const CRAG = { x: 0, z: -430, r: 175, top: 66, h: 68 };
/**
 * The level summit north of the centre, in the crag's own frame (x east, z south of the centre): the academy's upper wards
 * stand on it. Beyond its edge the rock falls away to the natural flank within `bank` metres.
 */
export const SUMMIT = { x0: -96, x1: 96, z0: -156, z1: -24, bank: 18 };
/** The whole playable rectangle: the town square, the crag to the north and the city across the river to the east. */
export const BOUNDS = { minX: -250, maxX: 540, minZ: -620, maxZ: 250 };
/** The river east of town, the full length of the map: its banks (x), the bed and the water surface. Shallow enough to wade. */
export const RIVER = { x0: 256, x1: 274, bed: -1.8, water: -1.2 } as const;
/** The canal from the river east through the city: its banks (z), its far end (x), the bed and the water surface. */
export const CANAL = { x1: 525, z0: 64, z1: 76, bed: -1.6, water: -1.0 } as const;

/**
 * The academy road: corners of its centre line from the sandy track at the edge of town to the rock the bridge starts from,
 * as [x, z, height]. Every leg runs along x or along z. It is level for ROAD_FLAT metres either side of every corner and
 * climbs at an even grade in between: 31 % on the rungs of the zigzag, LINK_GRADE on the short legs that join them.
 * The crag is benched to carry it, level from kerb to kerb.
 */
export const ROAD_FLAT = 8;
const LINK_GRADE = 0.125;
const TURNS: readonly (readonly [number, number])[] = [[0, -194], [0, -264], [36, -264], [36, -287], [-36, -287], [-36, -310], [36, -310], [36, -333], [-36, -333], [-36, -356], [0, -356], [0, -369]];
/** A leg of the road: from (ax, az) along the unit vector (ex, ez) for len metres, rising from h0 to h1. */
interface Leg { ax: number; az: number; ex: number; ez: number; len: number; h0: number; h1: number }
const LEGS: readonly Leg[] = ((): Leg[] => {
  const legs = TURNS.slice(1).map(([bx, bz], i): Leg => {
    const [ax, az] = TURNS[i]!, len = Math.abs(bx - ax) + Math.abs(bz - az);
    return { ax, az, ex: (bx - ax) / len, ez: (bz - az) / len, len, h0: 0, h1: 0 };
  });
  // The first and the last leg are level (town and summit); the rungs share out whatever the joining legs leave of the climb.
  const sloped = (l: Leg): number => l.len - 2 * ROAD_FLAT;
  const climbing = legs.slice(1, -1), rungs = climbing.filter((l) => l.ex), links = climbing.filter((l) => l.ez);
  const linkRise = links.reduce((n, l) => n + sloped(l) * LINK_GRADE, 0);
  const rungGrade = (CRAG.h - linkRise) / rungs.reduce((n, l) => n + sloped(l), 0);
  let h = 0;
  for (const l of legs) {
    l.h0 = h;
    if (climbing.includes(l)) h += sloped(l) * (l.ex ? rungGrade : LINK_GRADE);
    l.h1 = l === legs[legs.length - 2] ? CRAG.h : h;
    h = l.h1;
  }
  return legs;
})();
export const CRAG_ROAD: readonly (readonly [number, number, number])[] = [...LEGS.map((l): [number, number, number] => [l.ax, l.az, l.h0]), [TURNS[TURNS.length - 1]![0], TURNS[TURNS.length - 1]![1], CRAG.h]];
/** Half-width of the level bench under the road, and how far its cut and fill banks reach beyond that. */
const BENCH = 6, BANK = 5;
/** The flying field: a level terrace on the south-west shoulder, beside the second hairpin. */
export const FIELD = { x0: -126, x1: -48, z0: -318, z1: -280, y: 24.9 };
/** The tarn: a pool on a level shelf of the south-east shoulder, beside the third hairpin. `y` is the water level. */
export const TARN = { x: 84, z: -324, r: 14, y: 42.65, shelf: { x0: 48, x1: 112, z0: -340, z1: -308, y: 43.1 } };
/** The ravine between the road and the gate: full depth from z0 to z1, banks `bank` metres wide beyond, floor height under the bridge. */
export const RAVINE = { z0: -400, z1: -382.2, bank: 7, floor: 46 };

/** Past the bounds by this much the land ends and the pocket dimensions (or the void) begin. */
const MARGIN = 30;

/** A flat-topped mound: full height inside `top`, a smooth cosine shoulder down to nothing at `r`. */
function mound(d: number, top: number, r: number, h: number): number {
  const t = Math.max(0, (d - top) / (r - top));
  return h * (0.5 + 0.5 * Math.cos(Math.min(1, t) * Math.PI));
}

/** 0 below 0, 1 above 1, an S-curve in between. */
function ease(t: number): number {
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
}

/**
 * The bare flank of the crag from rim to foot, as [distance from the centre, height]: rock bands at up to 45 degrees with a
 * narrow ledge between each pair. The ledges lie where the rungs of the road run, so the road is mostly a widened natural shelf.
 */
const FLANK: readonly (readonly [number, number])[] = [[66, 68], [70.5, 65.8], [77.5, 64], [93.5, 52.7], [100.5, 50.9], [116.5, 34.9], [123.5, 33.1], [139.5, 17.1], [146.5, 15.3], [162.5, 4], [169.5, 2.2], [175, 0]];
const STEP = 0.5;
/** FLANK sampled every STEP metres with its corners rubbed down a little. A table, because the ground is asked for all day long. */
const PROFILE = ((): Float32Array => {
  const n = Math.round((CRAG.r - CRAG.top) / STEP) + 1;
  let p = new Float32Array(n);
  for (let i = 0, k = 0; i < n; i++) {
    const d = CRAG.top + i * STEP;
    while (k < FLANK.length - 2 && d > FLANK[k + 1]![0]) k++;
    const [d0, y0] = FLANK[k]!, [d1, y1] = FLANK[k + 1]!;
    p[i] = y0 + ((y1 - y0) * (d - d0)) / (d1 - d0);
  }
  for (let pass = 0; pass < 3; pass++) {
    const q = p.slice();
    for (let i = 1; i < n - 1; i++) q[i] = (p[i - 1]! + 2 * p[i]! + p[i + 1]!) / 4;
    p = q;
  }
  return p;
})();

/** Height of the bare crag at distance d from its centre. */
function flank(d: number): number {
  if (d <= CRAG.top) return CRAG.h;
  if (d >= CRAG.r) return 0;
  const t = (d - CRAG.top) / STEP, i = Math.floor(t);
  return PROFILE[i]! + (PROFILE[i + 1]! - PROFILE[i]!) * (t - i);
}

/** How much of a level pad shows s metres outside its edge, with banks `bank` metres wide. */
function pad(s: number, bank: number): number {
  return 1 - ease(s / bank);
}

/** Distance outside an axis-aligned rectangle (0 inside). */
function outside(x: number, z: number, x0: number, x1: number, z0: number, z1: number): number {
  const dx = Math.max(x0 - x, x - x1, 0), dz = Math.max(z0 - z, z - z1, 0);
  return dx && dz ? Math.hypot(dx, dz) : dx + dz;
}

/**
 * The crag in its own frame (u east, v south of the summit): a squarish mesa stepped down in rock bands, with gullies worn
 * into its flanks. The summit is stretched north to seat the castle, a ravine cuts the south rim off as a rock of its own,
 * and the south face carries the benched road, the flying field and the tarn.
 */
function crag(u: number, v: number): number {
  // Squarer than a cone (a 4-norm), so the summit has corners for towers; the circle of radius CRAG.top lies inside the flat top.
  const u2 = u * u, v2 = v * v;
  const d = Math.sqrt(Math.sqrt(u2 * u2 + v2 * v2));
  if (d >= CRAG.r) return 0;
  // Gullies and buttresses: the contours wander by a few metres, but not on the summit, at the foot, or along the east-west axis.
  const wander = d > 68 && d < 172 ? (6.5 * Math.sin(u * 0.048) * Math.sin(v * 0.037) + 3 * Math.sin(u * 0.113 + 1) * Math.sin(v * 0.094)) * ease((d - 68) / 16) * (1 - ease((d - 150) / 22)) : 0;
  let y = flank(d + wander);

  // The summit runs on north and spreads east and west, under the upper ward, the great keep and the two side terraces.
  if (v < 0 && y < CRAG.h) {
    const w = pad(outside(u, v, SUMMIT.x0, SUMMIT.x1, SUMMIT.z0, SUMMIT.z1), SUMMIT.bank);
    if (w > 0) y += (CRAG.h - y) * w;
  }
  // The ravine in front of the gate: sheer banks, a floor that falls away east and west, and no trace of it far out on the flanks.
  const x = u + CRAG.x, z = v + CRAG.z;
  if (z > RAVINE.z0 - RAVINE.bank && z < RAVINE.z1 + RAVINE.bank) {
    const au = Math.abs(u), floor = RAVINE.floor - 0.12 * au;
    if (y > floor && au < 115) {
      const k = z < RAVINE.z0 ? (z - RAVINE.z0 + RAVINE.bank) / RAVINE.bank : z > RAVINE.z1 ? (RAVINE.z1 + RAVINE.bank - z) / RAVINE.bank : 1;
      y += (floor - y) * ease(k) * (1 - ease((au - 70) / 45));
    }
  }
  if (v < 50) return y; // nothing below reaches north of here

  // Flying field and tarn shelf: level terraces let into the south shoulders.
  if (u < -30) {
    const w = pad(outside(x, z, FIELD.x0, FIELD.x1, FIELD.z0, FIELD.z1), 14);
    if (w > 0) y += (FIELD.y - y) * w;
  } else if (u > 30) {
    const s = TARN.shelf, w = pad(outside(x, z, s.x0, s.x1, s.z0, s.z1), 14);
    if (w > 0) y += (s.y - y) * w;
    const t = Math.hypot(x - TARN.x, z - TARN.z);
    if (t < TARN.r) y -= 1.7 * (0.5 + 0.5 * Math.cos((t / TARN.r) * Math.PI));
  }
  if (u > -48 && u < 48) {
    // The rock the bridge starts from.
    const w = pad(Math.hypot(u, v - 68) - 11, BANK);
    if (w > 0) y += (CRAG.h - y) * w;
    // The road: every leg within reach pulls the ground to its own height, the nearest by far the hardest, so the bench is
    // level across under each leg, the corners are level pads, and nothing jumps where two legs are equally near.
    let most = 0, sum = 0, high = 0;
    for (const l of LEGS) {
      let s = (x - l.ax) * l.ex + (z - l.az) * l.ez;
      s = s < 0 ? 0 : s > l.len ? l.len : s;
      const off = Math.hypot(x - l.ax - l.ex * s, z - l.az - l.ez * s) - BENCH;
      if (off >= BANK) continue;
      const k = off <= 0 ? 1 : pad(off, BANK), t = (s - ROAD_FLAT) / (l.len - 2 * ROAD_FLAT);
      const k2 = k * k, k8 = k2 * k2 * k2 * k2;
      if (k > most) most = k;
      sum += k8;
      high += k8 * (l.h0 + (l.h1 - l.h0) * (t <= 0 ? 0 : t >= 1 ? 1 : t));
    }
    if (most > 0) y += (high / sum - y) * most;
  }
  return y;
}

/** Flat in town, rising to the observatory hill in the north-east, dipping into the lake in the north-west; north of town stands the crag. */
export function groundHeight(x: number, z: number): number {
  if (x < BOUNDS.minX - MARGIN || x > BOUNDS.maxX + MARGIN || z < BOUNDS.minZ - MARGIN || z > BOUNDS.maxZ + MARGIN) {
    // Far outside the town: a floor of the bunker (a sealed hall of its own out there), a pocket world, or nothing.
    const floor = bunkerAt(x, z);
    return floor ? floor.y : dimensionGround(x, z);
  }
  // The river and the canal: a level bed between stone walls (the walls and bridges are blocks).
  if (x >= RIVER.x0 && x <= RIVER.x1) return RIVER.bed;
  if (x > RIVER.x1 && x <= CANAL.x1 && z >= CANAL.z0 && z <= CANAL.z1) return CANAL.bed;
  if (z < -TOWN_EXTENT) {
    const u = x - CRAG.x, v = z - CRAG.z;
    return u > -CRAG.r && u < CRAG.r && v > -CRAG.r && v < CRAG.r ? crag(u, v) : 0;
  }
  // A flat top for the observatory with a smooth shoulder down to the town.
  const d = Math.hypot(x - HILL.x, z - HILL.z);
  if (d < HILL.r) return mound(d, 16, HILL.r, HILL.h);
  const l = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (l < LAKE.r) return -1.6 * (0.5 + 0.5 * Math.cos((l / LAKE.r) * Math.PI));
  return 0;
}
