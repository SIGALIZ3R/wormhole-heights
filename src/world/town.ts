import { Rng } from '../core/rng';
import { box, onFloor, wall, type Block } from './blocks';
import { buildDimensions, dimensionGround } from './dimensions';
import { buildHouse } from './house';
import { C } from './palette';

export interface Place { name: string; x: number; z: number; /** Where a portal drops you. */ y?: number }

export interface World {
  blocks: Block[];
  ground: (x: number, z: number) => number;
  /** Half-size of the playable square. */
  extent: number;
  places: Place[];
  /** Where townsfolk and aliens hang around. */
  hangouts: { x: number; z: number; alien: boolean }[];
}

export const TOWN_EXTENT = 250;
export const HILL = { x: 150, z: -150, r: 95, h: 20 };
export const LAKE = { x: -150, z: -85, r: 46 };

/** Flat in town, rising to the observatory hill in the north-east, dipping into the lake in the north-west. */
export function groundHeight(x: number, z: number): number {
  if (Math.abs(x) > TOWN_EXTENT + 30 || Math.abs(z) > TOWN_EXTENT + 30) return dimensionGround(x, z);
  const d = Math.hypot(x - HILL.x, z - HILL.z);
  if (d < HILL.r) {
    // Flat top for the observatory, smooth shoulder down to the town.
    const t = Math.max(0, (d - 16) / (HILL.r - 16));
    return HILL.h * (0.5 + 0.5 * Math.cos(Math.min(1, t) * Math.PI));
  }
  const l = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (l < LAKE.r) return -1.6 * (0.5 + 0.5 * Math.cos((l / LAKE.r) * Math.PI));
  return 0;
}

const P = onFloor;
const G = { ghost: true } as const;
/** Quarter turns: a prefab built facing +z ends up facing +z, +x, -z, -x. */
type Q = 0 | 1 | 2 | 3;

/** Turns blocks built around the origin by q quarter turns and stands them on the ground at (x, z), dy higher. */
function at(blocks: Block[], x: number, z: number, q: Q = 0, dy = 0): Block[] {
  const g = groundHeight(x, z) + dy;
  for (const b of blocks) {
    const bx = b.x, bz = b.z;
    if (q & 1) {
      [b.w, b.d] = [b.d, b.w];
      if (b.shape === 'prismX') b.shape = 'prismZ'; else if (b.shape === 'prismZ') b.shape = 'prismX';
    }
    b.x = x + [bx, bz, -bx, -bz][q];
    b.z = z + [bz, -bx, -bz, bx][q];
    b.y += g;
  }
  return blocks;
}

/** A window (or a door, given a colour), framed unless told otherwise, on the wall plane through (x, z) whose outward normal is (nx, nz). */
function pane(x: number, y0: number, z: number, w: number, h: number, nx: number, nz: number, color: number = C.glass, glow = false, frame = true): Block[] {
  const sx = nx ? 0 : 1, sz = nz ? 0 : 1;
  const glass = P(x + nx * 0.05, y0, z + nz * 0.05, sx * w + 0.1, h, sz * w + 0.1, color, { ghost: true, glow });
  return frame ? [P(x + nx * 0.03, y0 - 0.12, z + nz * 0.03, sx * (w + 0.3) + 0.06, h + 0.24, sz * (w + 0.3) + 0.06, C.trim, G), glass] : [glass];
}

/** A line of blobs standing in for lettering on a wall facing +z, centred on x. There is no text in this world. */
function letters(r: Rng, x: number, y: number, z: number, span: number, color: number = C.lamp, size = 0.5): Block[] {
  const out: Block[] = [];
  for (let t = -span / 2; t < span / 2 - size * 0.8;) {
    const w = Math.min(r.range(1, 2.8) * size, span / 2 - t);
    out.push(P(x + t + w / 2, y, z, w, size, 0.06, color, { ghost: true, glow: color !== C.black }));
    t += w + size * 0.5;
  }
  return out;
}

/** Plinth, walls, cornice and roof deck of a flat-roofed building around the origin. The deck top is at h + 0.55. */
function mass(w: number, d: number, h: number, wallColor: number, deck: number = C.asphalt): Block[] {
  return [P(0, 0, 0, w, h, d, wallColor), P(0, 0, 0, w + 0.2, 0.45, d + 0.2, C.concrete), P(0, h, 0, w + 0.5, 0.35, d + 0.5, C.trim), P(0, h + 0.35, 0, w - 0.5, 0.2, d - 0.5, deck)];
}

/** A simple closed building with a cornice, a coloured roof deck, framed windows and a door. */
export function shell(x: number, z: number, w: number, d: number, h: number, wallColor: number, roofColor: number, facing: 1 | -1 = 1, tag?: string): Block[] {
  const out = mass(w, d, h, wallColor, roofColor);
  if (tag) out[0]!.tag = tag;
  out.push(...pane(0, 0.45, d / 2, 1.2, 2.2, 0, 1, C.woodDark));
  for (let wx = -w / 2 + 1.6; wx <= w / 2 - 1.6; wx += 2.6) {
    if (Math.abs(wx) < 1.4) continue;
    for (let fl = 0; fl * 3 + 2.6 < h; fl++) out.push(...pane(wx, 1.1 + fl * 3, d / 2, 1.3, 1.2, 0, 1, fl % 2 ? C.lamp : C.glass, fl % 2 === 1));
  }
  return at(out, x, z, facing === 1 ? 0 : 2);
}

/** A building you can walk into: floor, four walls with a door on the facing side, windows, ceiling, roof. */
export function hollow(x: number, z: number, w: number, d: number, h: number, wallColor: number, roofColor: number, facing: 1 | -1, floorColor: number = C.floorTile): Block[] {
  const y0 = groundHeight(x, z);
  const f = 0.2, T = 0.25;
  const out: Block[] = [
    onFloor(x, y0, z, w + 0.3, f, d + 0.3, C.concrete),
    onFloor(x, y0 + f, z, w - 0.3, 0.02, d - 0.3, floorColor, { ghost: true }),
    onFloor(x, y0 + f + h, z, w + 0.3, 0.25, d + 0.3, C.trim),
    onFloor(x, y0 + f + h + 0.25, z, w + 1, 0.6, d + 1, roofColor),
  ];
  const front = z + facing * d / 2, back = z - facing * d / 2;
  const doorGap = { from: x - 1, to: x + 1, top: 2.4 };
  const wins = [];
  for (let wx = x - w / 2 + 1.2; wx + 2 <= x + w / 2 - 1; wx += 3.4) if (wx + 2 < x - 1.2 || wx > x + 1.2) wins.push({ from: wx, to: wx + 2, top: 2.4, bottom: 0.9 });
  out.push(...wall('x', front, x - w / 2, x + w / 2, y0 + f, h, T, wallColor, [doorGap, ...wins]));
  out.push(...wall('x', back, x - w / 2, x + w / 2, y0 + f, h, T, wallColor));
  out.push(...wall('z', x - w / 2, z - d / 2, z + d / 2, y0 + f, h, T, wallColor));
  out.push(...wall('z', x + w / 2, z - d / 2, z + d / 2, y0 + f, h, T, wallColor));
  out.push(onFloor(x, y0, front + facing * 1.2, 2.4, 0.1, 2, C.sidewalk)); // doorstep
  return out;
}

/** A sign on legs: glowing board with a dark cap, facing along z. */
function sign(x: number, z: number, w: number, color: number, y = 4.6): Block[] {
  const g = groundHeight(x, z);
  return [
    P(x - w / 2 + 0.2, g, z, 0.2, y, 0.2, C.metalDark, { shape: 'cyl' }),
    P(x + w / 2 - 0.2, g, z, 0.2, y, 0.2, C.metalDark, { shape: 'cyl' }),
    P(x, g + y, z, w, 1.3, 0.3, color, { shape: 'round', glow: true }),
    P(x, g + y + 1.3, z, w + 0.3, 0.15, 0.4, C.black),
  ];
}

/** A leafy tree: a trunk under two soft blobs of canopy. */
export function tree(x: number, z: number, s = 1, color: number = C.leaf): Block[] {
  const y0 = groundHeight(x, z);
  return [
    P(x, y0 - 0.3, z, 0.55 * s, 2.9 * s, 0.55 * s, C.trunk, { shape: 'cyl' }),
    P(x, y0 + 1.9 * s, z, 3.4 * s, 2.8 * s, 3.4 * s, color, { shape: 'sphere', ghost: true }),
    P(x + 0.7 * s, y0 + 3.3 * s, z - 0.5 * s, 2.2 * s, 2 * s, 2.2 * s, color, { shape: 'sphere', ghost: true }),
  ];
}

function pine(x: number, z: number, s = 1): Block[] {
  const y0 = groundHeight(x, z);
  return [
    P(x, y0 - 0.3, z, 0.5 * s, 2 * s, 0.5 * s, C.trunk, { shape: 'cyl' }),
    P(x, y0 + 1.4 * s, z, 3 * s, 3 * s, 3 * s, C.grassDark, { shape: 'cone', ghost: true }),
    P(x, y0 + 3.2 * s, z, 2.1 * s, 2.8 * s, 2.1 * s, C.leaf, { shape: 'cone', ghost: true }),
  ];
}

/** A street lamp. With an arm direction (ax, az) it leans a head over the road; without one it is a park globe. */
export function lamp(x: number, z: number, ax = 0, az = 0): Block[] {
  const y0 = groundHeight(x, z);
  if (!ax && !az) return [P(x, y0, z, 0.2, 3.4, 0.2, C.metalDark, { shape: 'cyl' }), P(x, y0 + 3.4, z, 0.7, 0.7, 0.7, C.lamp, { shape: 'sphere', glow: true, ghost: true })];
  return [
    P(x, y0, z, 0.24, 5.6, 0.24, C.metalDark, { shape: 'cyl' }),
    P(x + ax * 0.9, y0 + 5.45, z + az * 0.9, ax ? 2 : 0.16, 0.16, az ? 2 : 0.16, C.metalDark, G),
    P(x + ax * 1.8, y0 + 5.2, z + az * 1.8, ax ? 1.1 : 0.5, 0.25, az ? 1.1 : 0.5, C.lamp, { shape: 'round', glow: true, ghost: true }),
  ];
}

export interface Street { axis: 'x' | 'z'; at: number; a: number; b: number }

/** The street grid. A street that ends in a T stops at the near kerb of the street it meets. */
export const STREETS: Street[] = [
  { axis: 'x', at: 20, a: -200, b: 204.5 }, // Hollow Lane, in front of the house
  { axis: 'z', at: -60, a: 24.5, b: 200 }, // Main Street
  { axis: 'z', at: 150, a: -56, b: 15.5 }, // Hill Road, up to the observatory
  { axis: 'x', at: -85, a: -95.5, b: 49.5 }, // Lake Road
  { axis: 'z', at: -100, a: -200, b: 15.5 }, // West Road, past the lake
  { axis: 'x', at: 120, a: -55.5, b: 204.5 }, // Scrap Row, to the school and junkyard
  { axis: 'x', at: -40, a: -95.5, b: 94.5 }, // Dull Street
  { axis: 'x', at: 72, a: -55.5, b: 195.5 }, // Market Street
  { axis: 'z', at: -40, a: -80.5, b: 15.5 }, // Fern Avenue
  { axis: 'z', at: 45, a: -80.5, b: 15.5 }, // Beige Avenue
  { axis: 'z', at: 15, a: 24.5, b: 115.5 }, // Second Street
  { axis: 'z', at: 90, a: -35.5, b: 162 }, // Third Street, ending in Settlement Court
  { axis: 'z', at: 200, a: 24.5, b: 115.5 }, // East Loop
  { axis: 'z', at: -62, a: -140, b: -89.5 }, // Mallard Court
];

/** A flat slab lying along a street: `len` along it, `wide` across, centred `off` on the other axis. */
function strip(axis: 'x' | 'z', t: number, off: number, y: number, len: number, wide: number, h: number, color: number, extra: Partial<Block> = {}): Block {
  return axis === 'x' ? box(t, y, off, len, h, wide, color, extra) : box(off, y, t, wide, h, len, color, extra);
}

/** Flat road strip with sidewalks and a dashed centre line; both break where a street in `cross` goes through. Only for level ground. */
export function road(axis: 'x' | 'z', at: number, a: number, b: number, width = 9, cross: { at: number; a: number; b: number }[] = []): Block[] {
  const out: Block[] = [strip(axis, (a + b) / 2, at, 0.02, b - a, width, 0.04, C.road, G)];
  for (const side of [-1, 1]) {
    const off = at + side * (width / 2 + 1.1);
    let from = a;
    for (const o of [...cross].sort((p, q) => p.at - q.at)) {
      if (off < o.a - 1 || off > o.b + 1) continue;
      const to = Math.min(b, o.at - 4.5);
      if (to > from) out.push(strip(axis, (from + to) / 2, off, 0.06, to - from, 2.2, 0.12, C.sidewalk));
      from = Math.max(from, o.at + 4.5);
    }
    if (b > from) out.push(strip(axis, (from + b) / 2, off, 0.06, b - from, 2.2, 0.12, C.sidewalk));
  }
  for (let t = a + 3; t < b - 2; t += 10) if (!cross.some((o) => Math.abs(t - o.at) < 7.5)) out.push(strip(axis, t, at, 0.045, 2.6, 0.25, 0.02, C.roadLine, G));
  return out;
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

/** A road laid in short slabs that follow the ground: for the hill. Run it straight at the summit, or it tilts sideways. */
function slopeRoad(x0: number, z0: number, x1: number, z1: number, width = 9): Block[] {
  const out: Block[] = [];
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1), alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
    out.push(box(x, groundHeight(x, z) - 0.1, z, alongX ? 1.2 : width, 0.6, alongX ? width : 1.2, C.road, G));
  }
  return out;
}

const CAR_COLORS = [C.red, C.blue, C.wallSage, C.trim, C.metal, C.yellow, C.teal, C.rust, C.roof];

/** A parked car around the origin, nose towards +z. Without wheels it is a wreck sitting on its belly. */
function car(color: number, wheels = true): Block[] {
  const y = wheels ? 0.3 : 0;
  const o = [P(0, y, 0, 1.9, 0.75, 4.4, color, { shape: 'round' }), P(0, y + 0.6, -0.3, 1.7, 0.75, 2.4, C.glassDark, { shape: 'round', ghost: true }), P(0, y + 1.25, -0.3, 1.55, 0.14, 2, color, { shape: 'round', ghost: true })];
  if (wheels) for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.push(P(sx * 0.93, 0, sz * 1.4, 0.3, 0.7, 0.7, C.tyre, { shape: 'sphere', ghost: true }));
  return o;
}

function bench(): Block[] {
  return [P(0, 0.35, 0, 1.9, 0.12, 0.55, C.wood, G), P(0, 0.5, -0.28, 1.9, 0.55, 0.1, C.wood, G), P(-0.8, 0, 0, 0.1, 0.4, 0.5, C.metalDark, G), P(0.8, 0, 0, 0.1, 0.4, 0.5, C.metalDark, G)];
}

/** How far a home's centre sits behind its sidewalk. */
const SETBACK = 9.5;
const HOME_WALLS = [C.wallCream, C.wallSage, C.wallBlue, C.wallYellow, C.wallGrey, C.wallPink, C.wallTeal, C.wallBrick, C.trim, C.wallViolet];
const HOME_ROOFS = [C.roofSlate, C.roofBrown, C.roofRed, C.roofTeal, C.roof];
const DOORS = [C.red, C.teal, C.woodDark, C.blue, C.yellow, C.violet, C.tangerine];

/**
 * A suburban home around the origin, front door facing +z, the street's sidewalk at z = SETBACK.
 * `lot` is the plot width and `depth` its depth from the sidewalk; `rear` adds the back fence.
 * Gable roof (side, front or crossed), maybe a garage, a porch, a second storey, and whatever the owners left on the lawn.
 */
function home(r: Rng, lot: number, depth: number, rear: boolean): Block[] {
  const o: Block[] = [];
  const garage = lot >= 17 && r.next() < 0.85, side = r.next() < 0.5 ? -1 : 1, style = r.int(0, 2);
  const w = Math.min(11.5, lot - 4 - (garage ? 5.2 : 0)) - r.range(0, 0.8), d = r.range(7, 8.8), h = r.next() < 0.35 ? 5.9 : 3.1;
  const cx = garage ? -side * 2.6 : 0, fz = d / 2, top = 0.3 + h, rh = style === 1 ? w * 0.26 : d * 0.34;
  const wallColor = r.pick(HOME_WALLS), roofColor = r.pick(HOME_ROOFS);
  o.push(P(cx, 0, 0, w + 0.3, 0.3, d + 0.3, C.concrete), P(cx, 0.3, 0, w, h, d, wallColor), P(cx, top - 0.2, 0, w + 0.4, 0.3, d + 0.4, C.trim, G));
  o.push(P(cx, top + 0.1, 0, w + (style === 1 ? 1.3 : 0.7), rh, d + (style === 1 ? 0.7 : 1.3), roofColor, { shape: style === 1 ? 'prismZ' : 'prismX' }));
  o.push(P(cx - side * (w / 2 - 1), top, -d / 5, 0.9, rh + 0.7, 0.9, wallColor === C.wallBrick ? C.stone : C.wallBrick));
  // A front wing under its own gable makes the cross-gabled kind.
  const wx = cx - side * (w / 2 - 2.3);
  if (style === 2) o.push(P(wx, 0.3, fz + 1.2, 4.6, h, 2.6, wallColor), P(wx, top - 0.2, fz + 1.3, 5, 0.3, 2.8, C.trim, G), P(wx, top + 0.1, fz - 0.9, 5.3, 1.7, 7.4, roofColor, { shape: 'prismZ' }));
  // Front door and windows, a window on each free side wall, two at the back.
  const n = Math.max(3, Math.round((w - 2) / 2.6));
  let dx = cx, pz = fz;
  for (let fl = 0; fl * 2.8 + 3 < h + 0.2; fl++) for (let i = 0; i < n; i++) {
    const x = cx - w / 2 + 1.5 + (i * (w - 3)) / (n - 1), z = fz + (style === 2 && Math.abs(x - wx) < 2.2 ? 2.6 : 0), lit = r.next() < 0.2;
    if (!fl && i === n >> 1) { dx = x; pz = z; o.push(...pane(x, 0.3, z, 1.1, 2.2, 0, 1, r.pick(DOORS))); } else o.push(...pane(x, 1.3 + fl * 2.8, z, 1.3, 1.3, 0, 1, lit ? C.lamp : C.glass, lit));
  }
  for (const s of [-1, 1]) {
    if (!(garage && s === side) || h > 4) o.push(...pane(cx + s * w / 2, garage && s === side ? 4.1 : 1.3, r.range(-1.5, 1.5), 1.3, 1.3, s, 0, C.glassDark, false, false));
    o.push(...pane(cx + s * w / 4, 1.3, -fz, 1.3, 1.3, 0, -1, C.glassDark, false, false));
  }
  if (r.next() < 0.6) o.push(P(dx, 0, pz + 1, 3.8, 0.3, 2, C.concrete), P(dx, 2.6, pz + 1.05, 4.2, 0.28, 2.3, roofColor, { shape: 'round', ghost: true }), P(dx - 1.7, 0.3, pz + 1.8, 0.16, 2.3, 0.16, C.trim, { shape: 'cyl', ghost: true }), P(dx + 1.7, 0.3, pz + 1.8, 0.16, 2.3, 0.16, C.trim, { shape: 'cyl', ghost: true }));
  else o.push(P(dx, 0, pz + 0.5, 1.8, 0.3, 1, C.concrete));
  o.push(P(dx, 0.01, (pz + SETBACK) / 2, 1.3, 0.05, SETBACK - pz, C.sidewalk, { ghost: true, tag: 'drive' }));
  const mx = dx + (dx > 0 ? -1.3 : 1.3);
  o.push(P(mx, 0, SETBACK - 0.5, 0.12, 1, 0.12, C.woodDark, G), P(mx, 1, SETBACK - 0.5, 0.32, 0.3, 0.6, r.pick(DOORS), { shape: 'round', ghost: true })); // mailbox
  const gx = cx + side * (w / 2 + 2.6), gf = fz - 0.8;
  if (garage) {
    o.push(P(gx, 0, gf - 3.2, 5.2, 3, 6.4, wallColor), P(gx, 3, gf - 3.2, 6, 1.5, 7, roofColor, { shape: 'prismZ' }), P(gx, 0.1, gf + 0.04, 4.2, 2.3, 0.08, C.trim, G));
    o.push(P(gx, 1.2, gf + 0.06, 4.2, 0.05, 0.1, C.sidewalk, G));
    o.push(P(gx, 0.01, (gf + SETBACK) / 2, 4.6, 0.05, SETBACK - gf, C.concrete, { ghost: true, tag: 'drive' }));
    const parked = r.next();
    if (parked < 0.35) o.push(...at(car(r.pick(CAR_COLORS)), gx, gf + 3.4, r.next() < 0.5 ? 0 : 2));
    else if (parked < 0.42) o.push(...at(car(C.rust, false), gx, gf + 3.4, 0, 0.35), P(gx, 0, gf + 2.2, 1.5, 0.35, 0.4, C.concrete, G), P(gx, 0, gf + 4.8, 1.5, 0.35, 0.4, C.concrete, G)); // the project car, on blocks since forever
    for (let i = 0; i < 2; i++) if (r.next() < 0.6) o.push(P(gx + side * 3.1, 0, gf - 1 - i * 0.8, 0.6, 1, 0.6, i ? C.metalDark : C.roofTeal, { shape: 'round', breakable: true })); // bins
  } else o.push(P(side * (lot / 2 - 2), 0.01, SETBACK / 2, 2.8, 0.05, SETBACK, C.sand, { ghost: true, tag: 'drive' })); // gravel strip instead
  // The lot: fences, a tree, and the front-lawn statement.
  const L = lot / 2 - 0.3, zb = SETBACK - depth;
  if (rear) for (const s of [-1, 1]) o.push(P((s * lot) / 4, 0, zb + 0.1, lot / 2 - 0.06, 1.7, 0.12, C.wood, { breakable: true }));
  o.push(P(-lot / 2 + 0.06, 0, (zb - fz) / 2, 0.12, 1.7, -fz - zb - 0.3, C.wood, { breakable: true }));
  if (r.next() < 0.65) o.push(...at(tree(0, 0, r.range(0.75, 1.05), r.pick([C.leaf, C.leaf, C.leafAlt, C.autumn])), -side * (lot / 2 - 2.6), Math.min(SETBACK - 1.3, fz + 4 + r.range(0, 1.5))));
  const lawn = r.int(0, 8), lx = cx - side * r.range(0, w / 2 - 1), lz = fz + r.range(2.6, 4);
  if (lawn < 2) o.push(P(-side * L, 0, 3.5, 0.9, 1.1, 11, C.hedge, { shape: 'round' }));
  else if (lawn === 2) o.push(...wall('x', SETBACK - 0.3, -L, L, 0, 0.9, 0.1, C.trim, [{ from: dx - 1, to: dx + 1, top: 0.9 }, ...(garage ? [{ from: gx - 2.5, to: gx + 2.5, top: 0.9 }] : [])], { breakable: true }));
  else if (lawn === 3) for (const k of [0, 0.9]) o.push(P(lx + k, 0, lz, 0.05, 0.6, 0.05, C.pink, G), P(lx + k, 0.55, lz + 0.1, 0.22, 0.3, 0.45, C.pink, { shape: 'sphere', ghost: true })); // plastic wading birds
  else if (lawn === 4) for (let i = 0; i < 4; i++) o.push(P(cx - 1.5 + i, 0, fz + 0.5, 0.6, 0.5, 0.6, [C.pink, C.yellow, C.violet, C.tangerine][i], { shape: 'sphere', ghost: true })); // flower bed
  else if (lawn === 5) o.push(P(lx, 0, lz, 2.2, 0.5, 0.9, C.wallViolet, { shape: 'round' }), P(lx, 0.3, lz - 0.4, 2.2, 0.8, 0.3, C.wallViolet, { shape: 'round', ghost: true })); // the lawn sofa. It has always been there.
  // The back yard.
  const bx = cx + r.range(-2, 2), bz = (zb - fz) / 2, yard = r.int(0, 6);
  if (yard === 0) o.push(P(bx, 0, bz, 2.8, 0.45, 2.8, C.blue, { shape: 'cyl' }), P(bx, 0.42, bz, 2.5, 0.05, 2.5, C.water, { shape: 'cyl', ghost: true }));
  else if (yard === 1) o.push(P(bx, 0, bz, 2.4, 1.9, 2, C.wood), P(bx, 1.9, bz, 2.8, 0.9, 2.4, roofColor, { shape: 'prismX' }));
  else if (yard === 2) o.push(P(bx, 0.55, bz, 2.8, 0.12, 2.8, C.black, { shape: 'cyl' }), P(bx, 0, bz, 2.2, 0.55, 2.2, C.metalDark, { shape: 'cyl', ghost: true }));
  else if (yard === 3) o.push(P(bx, 0, bz, 0.12, 0.8, 0.12, C.metalDark, G), P(bx, 0.7, bz, 0.8, 0.6, 0.8, C.black, { shape: 'sphere', ghost: true }));
  else if (yard === 4) o.push(P(bx, 0, bz, 1, 0.8, 1.2, C.roofRed), P(bx, 0.8, bz, 1.2, 0.5, 1.4, C.roofSlate, { shape: 'prismZ', ghost: true }));
  return o;
}

/** Things that end up on a flat roof: an air conditioner, a water tank, vents, an aerial with a dish. */
function roofKit(r: Rng, w: number, d: number, y: number): Block[] {
  const x = r.range(-w / 2 + 1.6, w / 2 - 1.6), z = r.range(-d / 2 + 1.6, d / 2 - 3), k = r.int(0, 3);
  if (k === 0) return [P(x, y, z, 1.7, 0.9, 1.2, C.metal), P(x, y + 0.9, z, 0.9, 0.08, 0.9, C.metalDark, { shape: 'cyl', ghost: true })];
  if (k === 1) return [P(x, y, z, 1.6, 1, 1.6, C.metalDark, G), P(x, y + 1, z, 2, 2, 2, C.wood, { shape: 'cyl', ghost: true }), P(x, y + 3, z, 2.2, 0.9, 2.2, C.roofSlate, { shape: 'cone', ghost: true })];
  if (k === 2) return [P(x, y, z, 0.5, 1, 0.5, C.metalDark, { shape: 'cyl', ghost: true }), P(x, y + 1, z, 0.8, 0.4, 0.8, C.metal, { shape: 'dome', ghost: true }), P(x + 1.2, y, z + 0.4, 0.4, 0.7, 0.4, C.metalDark, { shape: 'cyl', ghost: true })];
  return [P(x, y, z, 0.1, 3.6, 0.1, C.metalDark, { shape: 'cyl', ghost: true }), P(x, y + 2.8, z, 1.5, 0.06, 0.06, C.metalDark, G), P(x, y + 3.2, z, 1, 0.06, 0.06, C.metalDark, G), P(x + 1.2, y + 0.2, z, 1.2, 1.2, 0.3, C.trim, { shape: 'sphere', ghost: true })];
}

/**
 * A main-street shopfront around the origin, facing +z: door between two display windows, an awning (striped if `stripe` is given),
 * a sign band with blobs for lettering, windows upstairs if it is tall enough, and clutter on the roof.
 */
function store(r: Rng, w: number, d: number, h: number, wallColor: number, awning: number, signColor: number, stripe?: number): Block[] {
  const o = mass(w, d, h, wallColor), fz = d / 2, n = Math.round(w / 1.5);
  o.push(...pane(0, 0.45, fz, 1.3, 2.3, 0, 1, C.woodDark));
  for (const s of [-1, 1]) o.push(...pane(s * (w / 4 + 0.25), 0.95, fz, w / 2 - 1.7, 1.75, 0, 1, C.glassDark));
  if (stripe === undefined) o.push(P(0, 2.9, fz + 0.85, w - 0.4, 0.45, 1.7, awning, { shape: 'round', ghost: true }));
  else for (let i = 0; i < n; i++) o.push(P(-w / 2 + ((i + 0.5) * w) / n, 2.9, fz + 0.85, w / n, 0.42, 1.7, i % 2 ? stripe : awning, { shape: 'round', ghost: true }));
  o.push(P(0, 3.5, fz + 0.1, w * 0.76, 1, 0.2, signColor, G), ...letters(r, 0, 3.75, fz + 0.22, w * 0.6));
  for (let fl = 0; 6.6 + fl * 2.8 <= h; fl++) for (let x = -w / 2 + 1.5; x <= w / 2 - 1.4; x += 2.5) {
    const lit = r.next() < 0.3;
    o.push(...pane(x, 4.9 + fl * 2.8, fz, 1.2, 1.4, 0, 1, lit ? C.lamp : C.glass, lit));
  }
  o.push(...roofKit(r, w, d, h + 0.55));
  if (w > 9) o.push(...roofKit(r, w, d, h + 0.55));
  return o;
}

/** The Grand: a picture house with a lit marquee, a blade sign and a ticket booth. */
function cinema(r: Rng): Block[] {
  const o = mass(19, 17, 9, C.wallCream), fz = 8.5;
  o.push(P(0, 9.55, 2.5, 12, 1.5, 9, C.wallCream), P(0, 11.05, 4, 6.5, 1.1, 5, C.trim));
  o.push(P(0, 3.3, fz + 1.4, 12, 1.3, 2.8, C.red), P(0, 3.45, fz + 2.82, 11.4, 1, 0.08, C.lamp, { ghost: true, glow: true }), ...letters(r, 0, 3.7, fz + 2.88, 9.5, C.black));
  for (const s of [-1, 1]) o.push(P(s * 6.02, 3.45, fz + 1.4, 0.08, 1, 2.4, C.lamp, { ghost: true, glow: true }));
  for (let i = 0; i < 6; i++) o.push(P(-5 + i * 2, 3.02, fz + 2.4, 0.3, 0.3, 0.3, C.lamp, { shape: 'sphere', ghost: true, glow: true }));
  o.push(P(0, 4.6, fz + 0.75, 1.5, 7.6, 1.3, C.teal), P(0, 5, fz + 1.42, 0.7, 6.6, 0.08, C.pink, { ghost: true, glow: true }), P(0, 12.2, fz + 0.75, 1.2, 1.2, 1.2, C.lamp, { shape: 'sphere', ghost: true, glow: true }));
  o.push(P(0, 0, fz + 1, 2, 2.5, 1.8, C.teal, { shape: 'cyl' }), P(0, 1.2, fz + 1, 2.06, 0.8, 1.86, C.lamp, { shape: 'cyl', ghost: true, glow: true }));
  for (const s of [-1, 1]) o.push(...pane(s * 3, 0.45, fz, 2, 2.4, 0, 1, C.woodDark), ...pane(s * 6.8, 0.9, fz, 1.5, 2.2, 0, 1, s < 0 ? C.tangerine : C.violet, true));
  return o;
}

/** First Reluctant Savings: stone, columns and a pediment, to look older than it is. */
function bank(r: Rng): Block[] {
  const o = mass(17, 13, 6.5, C.stone), fz = 6.5;
  o.push(P(0, 0, fz + 1.5, 12.6, 0.2, 3, C.concrete), P(0, 0.2, fz + 1.2, 12, 0.2, 2.4, C.concrete));
  for (const x of [-5, -1.7, 1.7, 5]) o.push(P(x, 0.4, fz + 1.5, 0.9, 5, 0.9, C.trim, { shape: 'cyl' }));
  o.push(P(0, 5.4, fz + 1.2, 12, 0.8, 2.6, C.stone), P(0, 6.2, fz + 1.2, 12.5, 1.9, 3, C.stone, { shape: 'prismX' }), ...letters(r, 0, 5.55, fz + 2.53, 9, C.yellow, 0.45));
  o.push(...pane(0, 0.45, fz, 1.8, 3.2, 0, 1, C.woodDark), P(7.4, 0.9, fz + 0.1, 0.9, 1.2, 0.2, C.metalDark, G), P(7.4, 1.5, fz + 0.22, 0.6, 0.4, 0.06, C.portal, { ghost: true, glow: true }));
  for (const x of [-7, -3.4, 3.4]) o.push(...pane(x, 1.2, fz, 1.2, 2.8, 0, 1));
  o.push(P(0, 7.05, -1.5, 5.5, 1.7, 5.5, C.roofTeal, { shape: 'dome' }));
  return o;
}

/** Town hall: a pillared porch, two wings and a clock tower whose clock is confidently wrong. */
function townHall(r: Rng): Block[] {
  const o: Block[] = [P(0, 0, 0, 26, 7, 12, C.stone), P(0, 0, 0, 26.3, 0.6, 12.3, C.concrete), P(0, 7, 0, 26.6, 0.4, 12.6, C.trim), P(0, 7.4, 0, 26.6, 2.4, 12.6, C.roofSlate, { shape: 'prismX' })];
  o.push(P(0, 0, 0.8, 10, 8.2, 13, C.stone), P(0, 8.2, 0.8, 10.5, 0.4, 13.5, C.trim));
  for (let i = 0; i < 3; i++) o.push(P(0, i * 0.2, 9.6 - i * 0.5, 11 - i * 0.3, 0.2, 3.4 - i, C.concrete));
  for (const x of [-4.4, -1.6, 1.6, 4.4]) o.push(P(x, 0.6, 8.5, 0.8, 6, 0.8, C.trim, { shape: 'cyl' }));
  o.push(P(0, 6.6, 8.1, 10.6, 0.8, 2.2, C.trim), P(0, 7.4, 8.1, 11, 2.2, 2.4, C.stone, { shape: 'prismX' }), ...letters(r, 0, 6.8, 9.23, 8, C.yellow, 0.4));
  for (const x of [-2.9, 0, 2.9]) o.push(...pane(x, 0.6, 7.3, 1.5, 2.8, 0, 1, C.woodDark), P(x, 3.4, 7.38, 1.5, 0.75, 0.1, C.glass, { shape: 'dome', ghost: true }));
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    for (let fl = 0; fl < 2; fl++) o.push(...pane(s * (6.8 + i * 2.6), 1.6 + fl * 3, 6, 1.2, 1.7, 0, 1, C.glass));
    o.push(P(s * (6.8 + i * 2.6), 1.6, -6.05, 1.2, 1.7, 0.1, C.glassDark, G));
  }
  // Clock tower, copper dome, and a gold ball for the pigeons.
  o.push(P(0, 8.6, 0.8, 4.4, 5.4, 4.4, C.trim), P(0, 14, 0.8, 4.9, 0.3, 4.9, C.stone), P(0, 14.3, 0.8, 4.6, 2.6, 4.6, C.roofTeal, { shape: 'dome' }));
  o.push(P(0, 16.8, 0.8, 0.15, 1.8, 0.15, C.metalDark, { shape: 'cyl', ghost: true }), P(0, 18.5, 0.8, 0.45, 0.45, 0.45, C.yellow, { shape: 'sphere', ghost: true, glow: true }));
  for (const s of [-1, 1]) o.push(P(0, 10.7, 0.8 + s * 2.22, 2.4, 2.4, 0.1, C.lamp, { shape: 'sphere', ghost: true, glow: true }), P(s * 2.22, 10.7, 0.8, 0.1, 2.4, 2.4, C.lamp, { shape: 'sphere', ghost: true, glow: true }));
  o.push(P(0, 11.9, 3.1, 0.12, 0.95, 0.04, C.black, G), P(0.35, 11.84, 3.1, 0.7, 0.12, 0.04, C.black, G));
  for (const s of [-1, 1]) o.push(P(s * 8, 0, 10, 0.14, 7, 0.14, C.metal, { shape: 'cyl', ghost: true }), P(s * 8 + 0.75, 6, 10, 1.4, 0.9, 0.05, s < 0 ? C.teal : C.tangerine, G));
  return o;
}

/** The community hall: a steep roof, a steeple and coloured windows. Bingo on Thursdays, existential dread by appointment. */
function communityHall(): Block[] {
  const o: Block[] = [P(0, 0, 0, 11, 5.5, 18, C.trim), P(0, 0, 0, 11.3, 0.5, 18.3, C.concrete), P(0, 5.5, 0, 12.2, 5, 18.8, C.roofSlate, { shape: 'prismZ' })];
  o.push(P(0, 0, 10.6, 4, 11, 4, C.trim), P(0, 11, 10.6, 4.5, 0.3, 4.5, C.stone), P(0, 11.3, 10.6, 4.4, 6.5, 4.4, C.roofSlate, { shape: 'cone' }), P(0, 17.7, 10.6, 0.5, 0.5, 0.5, C.yellow, { shape: 'sphere', ghost: true, glow: true }));
  o.push(...pane(0, 0.2, 12.6, 1.8, 2.6, 0, 1, C.roofRed), P(0, 2.8, 12.68, 1.8, 0.9, 0.1, C.roofRed, { shape: 'dome', ghost: true }), P(0, 5.6, 12.66, 1.7, 1.7, 0.1, C.violet, { shape: 'sphere', ghost: true, glow: true }), P(0, 0, 13.4, 3, 0.2, 1.6, C.concrete));
  for (const s of [-1, 1]) {
    o.push(...pane(s * 2, 8.2, 10.6, 1, 1.6, s, 0, C.glassDark));
    for (let k = 0; k < 4; k++) {
      const color = [C.tangerine, C.teal, C.violet, C.yellow][k], z = -6.6 + k * 4.2;
      o.push(...pane(s * 5.5, 1.4, z, 1.1, 2.4, s, 0, color, k % 2 === 0), P(s * 5.56, 3.8, z, 0.1, 0.6, 1.1, color, { shape: 'dome', ghost: true, glow: k % 2 === 0 }));
    }
  }
  return o;
}

/** Bulk & Sundry: a long low supermarket with a canopy, a parapet sign and its car park in front. */
function supermarket(r: Rng): Block[] {
  const o = mass(44, 24, 6, C.wallCream), fz = 12;
  o.push(P(0, 4.2, fz + 0.06, 44.2, 1.8, 0.2, C.tangerine, G), P(0, 3.4, fz + 1.8, 40, 0.4, 3.6, C.trim, { shape: 'round' }), P(0, 6, fz - 0.7, 15, 3.4, 1.2, C.trim));
  o.push(P(-5, 6.6, fz - 0.05, 2.4, 2.4, 0.12, C.tangerine, { shape: 'sphere', ghost: true, glow: true }), ...letters(r, 1.5, 7.4, fz - 0.05, 8, C.teal, 0.9));
  for (let x = -18; x <= 18; x += 9) o.push(P(x, 0, fz + 3.3, 0.3, 3.4, 0.3, C.metalDark, { shape: 'cyl' }));
  for (const s of [-1, 1]) o.push(...pane(s * 11.5, 0.6, fz, 17, 2.5, 0, 1, C.glassDark));
  o.push(...pane(0, 0.45, fz, 3.2, 2.6, 0, 1, C.glass), P(15, 0, fz + 1.2, 3.6, 0.9, 1.1, C.metal, { ghost: true }), P(15, 0.9, fz + 1.2, 3.6, 0.08, 1.1, C.red, G)); // trolleys
  for (const x of [-14, 0, 13]) o.push(...roofKit(r, 6, 20, 6.55).map((k) => ((k.x += x), k)));
  o.push(P(23.5, 0, -6, 3, 1.2, 8, C.concrete), ...pane(22, 1.2, -6, 4, 3, 1, 0, C.metal), P(-23.2, 0, -8, 1.6, 1.4, 3, C.roofTeal, { shape: 'round' }), P(-23.2, 0, -4, 1.6, 1.4, 3, C.roofTeal, { shape: 'round' }));
  // Car park: two rows of bays, a few cars, two lamps.
  o.push(P(0, 0.01, fz + 11.3, 46, 0.04, 15.4, C.asphalt, G));
  for (let x = -21; x <= 21; x += 3) o.push(P(x, 0.045, fz + 6.5, 0.14, 0.02, 4.6, C.trim, G), P(x, 0.045, fz + 16.4, 0.14, 0.02, 4.6, C.trim, G));
  for (const [x, row] of [[-16.5, 0], [-7.5, 0], [4.5, 1], [10.5, 0], [16.5, 1], [-13.5, 1]]) o.push(...at(car(r.pick(CAR_COLORS)), x, fz + (row ? 16.4 : 6.5), row ? 0 : 2));
  o.push(...lamp(-9, fz + 11.5), ...lamp(9, fz + 11.5));
  return o;
}

/** Gutter Glory Lanes: a low bowling alley with a drum of an entrance and a pin the size of a pickup on the roof. */
function bowling(r: Rng): Block[] {
  const o = mass(24, 18, 5, C.wallTeal), fz = 9;
  o.push(P(0, 0, fz, 7, 5.9, 3, C.trim, { shape: 'cyl' }), P(0, 5.9, fz, 7.6, 0.3, 3.6, C.tangerine, { shape: 'cyl' }), ...pane(0, 0.2, fz + 1.5, 2.2, 2.5, 0, 1, C.glassDark));
  o.push(P(0, 3.6, fz + 0.06, 24.1, 0.5, 0.12, C.tangerine, G), ...letters(r, 7.5, 2.2, fz + 0.1, 7, C.lamp, 0.7));
  for (let i = 0; i < 5; i++) o.push(...pane(-10 + i * 1.5, 1.4, fz, 0.9, 0.9, 0, 1, C.glass, i % 2 === 0));
  o.push(P(-6, 5.55, 2, 1.7, 2.6, 1.7, C.trim, { shape: 'sphere' }), P(-6, 7.6, 2, 0.7, 1.2, 0.7, C.trim, { shape: 'cyl' }), P(-6, 8.5, 2, 1, 1, 1, C.trim, { shape: 'sphere' }), P(-6, 7.8, 2, 0.76, 0.3, 0.76, C.red, { shape: 'cyl', ghost: true }));
  o.push(P(-3.4, 5.55, 3, 2.4, 2.4, 2.4, C.violet, { shape: 'sphere' }), ...roofKit(r, 10, 14, 5.55).map((k) => ((k.x += 6), k)));
  return o;
}

/** Engine Company 2 (there is no 1): brick, two red doors, a hose tower and a siren. */
function fireStation(r: Rng): Block[] {
  const o = mass(21, 15, 6.5, C.wallBrick), fz = 7.5;
  for (const x of [-6, 0.2]) o.push(...pane(x, 0.1, fz, 5, 4.2, 0, 1, C.red), P(x, 2.9, fz + 0.12, 4.4, 0.6, 0.06, C.lamp, { ghost: true, glow: true }));
  o.push(...pane(7.6, 0.45, fz, 1.2, 2.3, 0, 1, C.woodDark), ...pane(7.6, 4, fz, 1.4, 1.4, 0, 1), P(-3, 5, fz + 0.1, 10, 0.9, 0.16, C.trim, G), ...letters(r, -3, 5.2, fz + 0.2, 8, C.red, 0.5));
  o.push(P(7, 6.5, -3.5, 4, 5.5, 4, C.wallBrick), P(7, 12, -3.5, 4.5, 0.35, 4.5, C.trim), P(7, 12.35, -3.5, 1.2, 1, 1.2, C.red, { shape: 'dome', ghost: true, glow: true }), ...pane(7, 9.6, -1.5, 1.2, 1.6, 0, 1, C.glassDark));
  o.push(...roofKit(r, 12, 12, 7.05).map((k) => ((k.x -= 3), k)));
  return o;
}

/** The Lakeview-Adjacent Motor Lodge. It does not view the lake. Two floors of doors, a walkway you can climb to, an office, a pool. */
function motel(r: Rng): Block[] {
  const o = mass(56, 8, 6.2, C.wallYellow, C.roofBrown), fz = 4;
  for (let i = 0; i < 9; i++) for (const y of [0.45, 3.2]) {
    const x = -24 + i * 6, lit = r.next() < 0.3;
    o.push(P(x - 1.3, y, fz + 0.04, 1, 2.1, 0.08, DOORS[i % 2 ? 1 : 6], G), P(x + 1, y + 0.9, fz + 0.04, 1.9, 1.1, 0.08, lit ? C.lamp : C.glassDark, { ghost: true, glow: lit }));
  }
  o.push(P(0, 3, fz + 0.9, 56, 0.2, 1.8, C.concrete), P(0, 3.2, fz + 1.76, 56, 0.9, 0.08, C.metalDark), P(0, 6.4, fz + 1, 56.6, 0.25, 2.2, C.roofBrown, { shape: 'round', ghost: true }));
  for (let x = -27; x <= 27; x += 9) o.push(P(x, 0, fz + 1.7, 0.2, 6.4, 0.2, C.trim, { shape: 'cyl', ghost: true }));
  for (let i = 0; i < 7; i++) o.push(P(28.4 + (6 - i) * 0.8, 0, fz + 0.9, 0.8, 0.43 * (i + 1), 1.8, C.concrete)); // stairs up to the walkway
  // Office with the only working light, and the sign by the road.
  o.push(P(-33, 0, 2, 9, 3.6, 11, C.wallTeal), P(-33, 3.6, 2, 9.8, 0.4, 11.8, C.roofBrown, { shape: 'round' }), ...pane(-33, 0.3, 7.5, 1.2, 2.2, 0, 1, C.woodDark), ...pane(-30.6, 1.1, 7.5, 2.2, 1.4, 0, 1, C.lamp, true));
  o.push(P(38, 0, 19, 0.5, 9, 0.5, C.metalDark, { shape: 'cyl' }), P(38, 6, 19, 1, 3.2, 5, C.tangerine, { shape: 'round', glow: true }), P(38, 4.9, 19, 0.8, 0.8, 3.6, C.lime, { shape: 'round', ghost: true, glow: true }), P(38, 9.2, 19, 1.6, 1.6, 1.6, C.lamp, { shape: 'sphere', ghost: true, glow: true }));
  // Car park and a pool nobody has cleaned.
  o.push(P(-10, 0.01, fz + 9, 40, 0.04, 13, C.asphalt, G), P(17, 0.02, fz + 9, 11, 0.06, 7, C.stone, { shape: 'round', ghost: true }), P(17, 0.06, fz + 9, 9, 0.06, 5, C.roofTeal, { shape: 'round', ghost: true }));
  for (let x = -28; x <= 8; x += 3) o.push(P(x, 0.045, fz + 5, 0.14, 0.02, 4.4, C.trim, G));
  for (const x of [-23.5, -8.5, 0.5]) o.push(...at(car(r.pick(CAR_COLORS)), x, fz + 5, 2));
  for (const x of [13, 16, 21]) o.push(P(x, 0, fz + 13.6, 0.7, 0.3, 1.9, C.trim, { shape: 'round', ghost: true }));
  return o;
}

/** The water tower: four legs, a tank with a stripe, a pointed lid. */
function waterTower(): Block[] {
  const o: Block[] = [P(0, 0, 0, 0.6, 11, 0.6, C.metalDark, { shape: 'cyl' })];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.push(P(sx * 2.7, 0, sz * 2.7, 0.4, 11, 0.4, C.metalDark, { shape: 'cyl' }));
  for (const y of [3.5, 7]) o.push(P(0, y, 2.7, 5.4, 0.14, 0.14, C.metalDark, G), P(0, y, -2.7, 5.4, 0.14, 0.14, C.metalDark, G), P(2.7, y, 0, 0.14, 0.14, 5.4, C.metalDark, G), P(-2.7, y, 0, 0.14, 0.14, 5.4, C.metalDark, G));
  o.push(P(0, 10.2, 0, 6.4, 0.8, 6.4, C.metalDark, { shape: 'cyl' }), P(0, 11, 0, 8.4, 4.6, 8.4, C.wallTeal, { shape: 'cyl' }), P(0, 12.6, 0, 8.5, 1, 8.5, C.tangerine, { shape: 'cyl', ghost: true }), P(0, 15.6, 0, 8.8, 2, 8.8, C.roofSlate, { shape: 'cone' }));
  o.push(P(0, 17.5, 0, 0.5, 0.5, 0.5, C.red, { shape: 'sphere', ghost: true, glow: true }), P(2.9, 0, 2.9, 0.5, 11, 0.06, C.metal, G), P(0, 13, 4.22, 2.6, 1.8, 0.1, C.trim, { shape: 'sphere', ghost: true }));
  return o;
}

/** The local radio mast (all hum, all the time), its shack and its dish. */
function radioMast(): Block[] {
  const o: Block[] = [];
  for (let i = 0; i < 9; i++) o.push(P(0, i * 4, 0, 1.5 - i * 0.14, 4, 1.5 - i * 0.14, i % 2 ? C.trim : C.red, { shape: 'cyl' }));
  for (const y of [14, 26, 36]) o.push(P(0, y, 0, 0.5, 0.5, 0.5, C.red, { shape: 'sphere', ghost: true, glow: true }));
  for (const y of [20, 29]) o.push(P(0, y, 0, 3.4, 0.12, 0.12, C.metalDark, G), P(1.5, y + 0.1, 0, 0.3, 1.3, 1.3, C.trim, { shape: 'sphere', ghost: true }));
  o.push(P(6, 0, 1, 5, 2.8, 4, C.wallGrey), P(6, 2.8, 1, 5.6, 1.2, 4.6, C.roofRed, { shape: 'prismX' }), ...pane(5, 0, 3, 1, 2.1, 0, 1, C.woodDark), ...pane(7.2, 1.1, 3, 1.1, 1, 0, 1, C.lamp, true));
  o.push(P(-5, 0, 2, 0.4, 1.6, 0.4, C.metalDark, { shape: 'cyl' }), P(-5, 1.4, 2, 3.2, 3.2, 0.9, C.trim, { shape: 'sphere' }));
  return o;
}

/** A roadside billboard facing +z. The copy lives in the comments; the board only gets shapes. */
function billboard(kind: number): Block[] {
  const o: Block[] = [P(-3, 0, -0.3, 0.4, 5, 0.4, C.metalDark, { shape: 'cyl' }), P(3, 0, -0.3, 0.4, 5, 0.4, C.metalDark, { shape: 'cyl' }), P(0, 4.6, -0.1, 10, 4.6, 0.3, C.black), P(0, 4.85, 0.1, 9.5, 4.1, 0.1, [C.teal, C.wallYellow, C.trim, C.wallBlue][kind % 4], G)];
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

/** The park bandstand: two round steps, eight posts, a pointed roof. */
function bandstand(): Block[] {
  const o: Block[] = [P(0, 0, 0, 9.4, 0.3, 9.4, C.stone, { shape: 'cyl' }), P(0, 0.3, 0, 8.2, 0.4, 8.2, C.wood, { shape: 'cyl' }), P(0, 3.7, 0, 8.8, 0.35, 8.8, C.trim, { shape: 'cyl', ghost: true }), P(0, 4.05, 0, 9.4, 2.6, 9.4, C.roofTeal, { shape: 'cone', ghost: true }), P(0, 6.5, 0, 0.5, 0.5, 0.5, C.yellow, { shape: 'sphere', ghost: true, glow: true })];
  for (let i = 0; i < 8; i++) o.push(P(Math.cos((i * Math.PI) / 4 + 0.39) * 3.7, 0.7, Math.sin((i * Math.PI) / 4 + 0.39) * 3.7, 0.22, 3, 0.22, C.trim, { shape: 'cyl', ghost: true }));
  return o;
}

/** A bus shelter facing +z. */
function shelter(): Block[] {
  return [P(0, 0, -0.7, 3.6, 2.3, 0.08, C.glass, G), P(0, 2.3, 0, 4, 0.2, 1.9, C.roofTeal, { shape: 'round', ghost: true }), P(-1.7, 0, 0.7, 0.12, 2.3, 0.12, C.metalDark, G), P(1.7, 0, 0.7, 0.12, 2.3, 0.12, C.metalDark, G), ...at(bench(), 0, -0.3)];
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
      if (Math.abs(k.x) < 300) this.rect(k.x - k.w / 2 - pad, k.x + k.w / 2 + pad, k.z - k.d / 2 - pad, k.z + k.d / 2 + pad);
    }
  }
  has(x: number, z: number): boolean { return this.cells.has(this.key(x, z)); }
}

export function buildWorld(): World {
  const b: Block[] = [];
  const rng = new Rng(4242);
  const oy = groundHeight(HILL.x, HILL.z), jx = 150, jz = 160, fx = -160, fz = 130;
  const places: Place[] = [
    { name: 'Garage lab', x: 13, z: 9 },
    { name: 'Diner', x: -54.4, z: 32.5 },
    { name: 'Arcade', x: -65.6, z: 54 },
    { name: 'Gas station', x: -66, z: 168 },
    { name: 'School', x: 40, z: 134 },
    { name: 'Junkyard', x: jx, z: jz - 36 },
    { name: 'Lake pier', x: LAKE.x + 44, z: LAKE.z },
    { name: 'Crash site', x: fx + 10, z: fz - 10 },
    { name: 'Observatory', x: HILL.x, z: HILL.z + 12, y: oy },
  ];
  const hangouts: World['hangouts'] = [
    { x: 0, z: 26, alien: false }, { x: 28, z: 14.4, alien: false }, { x: -56, z: 30, alien: false }, { x: -47, z: 36, alien: true }, { x: -65.6, z: 54, alien: true },
    { x: -66, z: 168, alien: false }, { x: -15, z: 40, alien: false }, { x: -15, z: 85, alien: false }, { x: 40, z: 134, alien: false }, { x: 62, z: 134, alien: false },
    { x: jx, z: jz - 36, alien: true }, { x: LAKE.x + 40, z: LAKE.z + 5, alien: false }, { x: fx + 9, z: fz - 9, alien: true }, { x: fx - 8, z: fz + 8, alien: true },
    { x: HILL.x, z: HILL.z + 13, alien: false }, { x: -5, z: -110, alien: false }, { x: -20, z: 135, alien: false }, { x: -150, z: 6, alien: true },
  ];

  // --- The house lot -----------------------------------------------------
  b.push(...buildHouse());
  b.push(...wall('x', -14, -9.6, 19, 0, 1.0, 0.15, C.trim, [], { breakable: true }));
  b.push(P(-10.6, 0, -4, 0.9, 1.2, 20, C.hedge, { shape: 'round' }), P(20.6, 0, -4, 0.9, 1.2, 20, C.hedge, { shape: 'round' }), ...tree(-6.5, 11.3, 0.9));
  b.push(P(2.2, 0, 12.6, 0.12, 1, 0.12, C.woodDark, G), P(2.2, 1, 12.6, 0.32, 0.3, 0.6, C.teal, { shape: 'round', ghost: true }));

  // --- Streets, the hill road, turning circles ---------------------------
  b.push(...streets(), ...slopeRoad(HILL.x, -56, HILL.x, HILL.z + 17), box(HILL.x, oy + 0.02, HILL.z + 11.5, 22, 0.04, 10, C.road, { shape: 'round', ghost: true }));
  for (const [x, z] of [[-62, -142], [90, 164], [-60, 204]]) b.push(box(x, 0.01, z, 25, 0.02, 25, C.sidewalk, { shape: 'cyl', ghost: true }), box(x, 0.02, z, 21, 0.04, 21, C.road, { shape: 'cyl', ghost: true }), P(x, 0, z, 5, 0.25, 5, C.grassDark, { shape: 'cyl' }), ...tree(x, z, 0.9, C.leafAlt));

  // --- Homes -------------------------------------------------------------
  /** A row of n homes between `from` and `to` whose sidewalk edge is the line `front`; q says which way they face. */
  const row = (from: number, to: number, front: number, q: Q, n: number, depth: number, rear = false): void => {
    const lot = (to - from) / n, c = front + (q < 2 ? -SETBACK : SETBACK);
    for (let i = 0; i < n; i++) {
      const t = from + lot * (i + 0.5);
      b.push(...at(home(rng, lot, depth, rear), q & 1 ? c : t, q & 1 ? t : c, q));
    }
  };
  for (const [x0, x1, n] of [[-93, -47, 2], [-33, -11, 1], [21, 38, 1], [52, 83, 2], [97, 143, 2], [157, 193, 2]]) row(x0, x1, 13.3, 0, n, 22, true); // Hollow Lane, north side
  for (const [x0, x1, n] of [[-93, -47, 2], [-33, 38, 4], [52, 83, 2]]) row(x0, x1, -33.3, 2, n, 18.5, true); // Dull Street, south side
  for (const [x0, x1, n] of [[-93, -47, 2], [-33, 38, 4]]) row(x0, x1, -46.7, 0, n, 30, true); // Dull Street, north side: long gardens down to Lake Road
  for (const [x0, x1, n] of [[22, 83, 3], [97, 193, 5]]) {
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

  // --- Main Street -------------------------------------------------------
  // Shopfronts are built facing +z and turned to face the street from either side.
  const east = (blocks: Block[], z: number, d: number): void => { b.push(...at(blocks, -52.6 + d / 2, z, 3)); };
  const west = (blocks: Block[], z: number, d: number): void => { b.push(...at(blocks, -67.4 - d / 2, z, 1)); };

  // Diner (enterable): booths along the back, counter and stools, a jukebox.
  const diner = hollow(0, 0, 15, 11, 3.4, C.wallTeal, C.metal, 1, C.floorTile);
  for (let i = 0; i < 10; i++) diner.push(P(-6.75 + i * 1.5, 2.95, 6.4, 1.5, 0.42, 1.7, i % 2 ? C.trim : C.red, { shape: 'round', ghost: true }));
  diner.push(P(-5.5, 4.45, 3.5, 0.4, 2.6, 0.4, C.metal, { shape: 'cyl' }), P(-5.5, 6.6, 3.5, 3.2, 3.2, 0.5, C.pink, { shape: 'sphere', glow: true }), P(2, 4.45, 4.6, 8, 0.9, 0.3, C.teal, { shape: 'round', glow: true }), ...letters(rng, 2, 4.65, 4.8, 6.5));
  for (let i = 0; i < 3; i++) diner.push(P(-5 + i * 5, 0.2, -3.8, 1.6, 0.8, 1.2, C.trim), P(-5 + i * 5, 0.2, -2.6, 1.6, 0.5, 0.5, C.red, { shape: 'round' }), P(-5 + i * 5, 0.2, -5, 1.6, 0.5, 0.5, C.red, { shape: 'round' }));
  diner.push(P(1.5, 0.2, 1.4, 9, 1, 0.8, C.teal), P(6.4, 0.2, -4.4, 0.9, 1.7, 0.7, C.violet, { glow: true }));
  for (let i = 0; i < 4; i++) diner.push(P(-1.5 + i * 2, 0.2, 2.6, 0.45, 0.6, 0.45, C.red, { shape: 'cyl' }));
  east(diner, 36, 11);

  const pizza = store(rng, 9.6, 12, 4.4, C.wallCream, C.red, C.roofRed, C.trim);
  pizza.push(P(0, 4.95, 3.2, 3.4, 3.4, 0.35, C.sand, { shape: 'sphere' }), P(0, 5.15, 3.42, 3, 3, 0.1, C.tangerine, { shape: 'sphere', ghost: true, glow: true }));
  for (const [x, y] of [[-0.6, 6.9], [0.7, 7.1], [0.2, 6.1], [-0.8, 5.9], [0.9, 6.2]]) pizza.push(P(x, y, 3.5, 0.5, 0.5, 0.06, C.red, { shape: 'sphere', ghost: true }));
  east(pizza, 49, 12);

  const laundromat = store(rng, 10.2, 12, 7.2, C.wallBlue, C.trim, C.blue);
  for (const s of [-1, 1]) for (let k = 0; k < 2; k++) laundromat.push(P(s * (1.7 + k * 1.7), 1.2, 6.14, 1.1, 1.1, 0.06, C.trim, { shape: 'sphere', ghost: true }), P(s * (1.7 + k * 1.7), 1.4, 6.18, 0.7, 0.7, 0.06, C.glass, { shape: 'sphere', ghost: true, glow: k === 0 }));
  east(laundromat, 59.3, 12);

  const bar = store(rng, 8.4, 12, 4.6, C.roof, C.black, C.black); // The Slow Leak
  bar.push(P(3.2, 3.9, 6.9, 0.12, 0.12, 1.6, C.metalDark, G), P(3.2, 2.9, 7.3, 0.25, 0.9, 0.9, C.teal, { shape: 'sphere', ghost: true, glow: true }), P(3.2, 3.5, 7.3, 0.2, 0.9, 0.6, C.teal, { shape: 'cone', ghost: true, glow: true }));
  east(bar, 83.7, 12);

  const hardware = store(rng, 8.8, 12, 7.2, C.wallSage, C.hedge, C.woodDark);
  hardware.push(P(0, 7.75, 2.5, 0.35, 2.6, 0.35, C.wood), P(0.2, 10.05, 2.5, 1.5, 0.7, 0.7, C.metalDark), P(-2.8, 0, 6.7, 2.2, 0.9, 0.9, C.wood, { breakable: true }), P(3, 0, 6.6, 0.8, 1.1, 0.8, C.red, { shape: 'cyl', breakable: true }));
  east(hardware, 92.5, 12);

  // Pawn shop (enterable), with the traditional three balls.
  const pawn = hollow(0, 0, 15, 11, 3.2, C.wallBrick, C.roofRed, 1, C.floorWood);
  pawn.push(P(0, 0.2, -3.6, 9, 1, 0.7, C.woodDark), P(0, 2.9, 6.35, 14.4, 0.42, 1.7, C.roofRed, { shape: 'round', ghost: true }), P(-1, 4.25, 4.8, 8, 0.9, 0.3, C.yellow, { shape: 'round', glow: true }), ...letters(rng, -1, 4.45, 4.98, 6.5, C.black));
  [-5.6, -3.3, 3.3, 5.6].forEach((x, i) => pawn.push(P(x, 0.2, 1.5, 1.1, 1.3 + (i % 2) * 0.5, 1.1, [C.metal, C.wood, C.blue, C.pink][i], { breakable: i % 2 === 1 })));
  for (const [x, y] of [[5.05, 3], [5.95, 3], [5.5, 2.5]]) pawn.push(P(x, y, 6.8, 0.5, 0.5, 0.5, C.yellow, { shape: 'sphere', ghost: true, glow: true }));
  east(pawn, 104.75, 11);
  // A stash only a shrunken visitor can crawl into: a low vault behind the pawn shop.
  b.push(P(-38, 0.7, 104, 5, 1.6, 4, C.metalDark), ...wall('x', 106, -40.5, -35.5, 0, 0.7, 0.2, C.metalDark), ...wall('z', -40.5, 102, 106, 0, 0.7, 0.2, C.metalDark), ...wall('z', -35.5, 102, 106, 0, 0.7, 0.2, C.metalDark));
  b.push(P(-38, 2.3, 104, 3, 0.6, 0.2, C.blue, { glow: true }));

  west(bank(rng), 37, 13);
  // Arcade (enterable): cabinets along two walls, a pool table, a joystick on the roof.
  const arcade = hollow(0, 0, 15, 12, 3.6, C.wallViolet, C.roof, 1, C.black);
  const cabinets = [C.red, C.blue, C.yellow, C.pink, C.teal, C.tangerine, C.lime];
  for (let i = 0; i < 5; i++) arcade.push(P(-5.6 + i * 1.5, 0.2, -5.2, 0.9, 1.8, 0.8, cabinets[i]), P(-5.6 + i * 1.5, 1.3, -4.78, 0.7, 0.5, 0.03, C.portal, { glow: true, ghost: true }));
  for (let i = 0; i < 2; i++) arcade.push(P(6.8, 0.2, -1.6 + i * 2.6, 0.8, 1.8, 0.9, cabinets[5 + i]), P(6.38, 1.3, -1.6 + i * 2.6, 0.03, 0.5, 0.7, C.portal, { glow: true, ghost: true }));
  arcade.push(P(-3.2, 0.2, 0.4, 2.4, 0.9, 1.4, C.grassDark, { shape: 'round' }), P(0, 3.3, 6.2, 14, 0.25, 0.1, C.lime, { ghost: true, glow: true }));
  for (let i = 0; i < 6; i++) arcade.push(P(-6 + i * 1.7, 4.65 + (i % 2) * 0.5, 5.2, 1.5, 0.4, 0.3, i % 2 ? C.lime : C.pink, { glow: true }));
  arcade.push(P(4.5, 4.65, 0, 1.6, 0.5, 1.6, C.black, { shape: 'cyl' }), P(4.5, 5.15, 0, 0.25, 1.6, 0.25, C.metal, { shape: 'cyl' }), P(4.5, 6.6, 0, 0.9, 0.9, 0.9, C.red, { shape: 'sphere', glow: true }));
  west(arcade, 54, 12);
  west(cinema(rng), 72, 17);
  const clinic = store(rng, 11.4, 12, 4.6, C.trim, C.teal, C.wallTeal);
  clinic.push(P(0, 5.15, 4.5, 0.7, 2.3, 0.35, C.teal, { glow: true }), P(0, 5.95, 4.5, 2.3, 0.7, 0.35, C.teal, { glow: true }), P(3.5, 0, 7, 3, 0.2, 2, C.concrete));
  west(clinic, 88, 12);
  west(store(rng, 11.4, 12, 7.2, C.wallPink, C.violet, C.wallCream, C.trim), 100, 12); // Second Thoughts, a thrift shop
  west(fireStation(rng), 119.5, 15);
  const kiosk = store(rng, 6, 5, 3.4, C.wallYellow, C.tangerine, C.woodDark, C.trim); // coffee, served in the shadow of its own cup
  kiosk.push(P(0, 3.95, 0, 2, 2.4, 2, C.trim, { shape: 'cyl' }), P(0, 4.8, 0, 2.06, 0.7, 2.06, C.tangerine, { shape: 'cyl', ghost: true }), P(0, 6.35, 0, 2.1, 0.5, 2.1, C.woodDark, { shape: 'dome' }));
  west(kiosk, 142, 5);
  // Parking meters and street trees in planters.
  for (let z = 30; z < 113; z += 6) for (const x of [-55, -65]) {
    if (Math.abs(z - 72) < 9 && x > -60) continue;
    b.push(P(x, 0, z, 0.08, 1.1, 0.08, C.metalDark, { shape: 'cyl', ghost: true }), P(x, 1.1, z, 0.22, 0.32, 0.14, C.metal, { shape: 'round', ghost: true }));
    if (z % 4 === 0) b.push(P(x + (x > -60 ? 1 : -1), 0, z + 3, 1.2, 0.5, 1.2, C.stone, { shape: 'cyl' }), ...tree(x + (x > -60 ? 1 : -1), z + 3, 0.6, C.leafAlt));
  }

  // --- The town green: fountain, benches, and a plinth whose founder walked off and left his shoes ---
  b.push(box(-15, 0.03, 46, 44, 0.05, 2.4, C.sand, G), box(-15, 0.03, 46, 2.4, 0.05, 34, C.sand, G), box(-15, 0.035, 46, 11, 0.06, 11, C.sand, { shape: 'cyl', ghost: true }));
  b.push(P(-15, 0, 46, 6.4, 0.5, 6.4, C.stone, { shape: 'cyl' }), P(-15, 0.5, 46, 5.6, 0.06, 5.6, C.water, { shape: 'cyl', ghost: true }), P(-15, 0.5, 46, 0.7, 1.4, 0.7, C.stone, { shape: 'cyl' }), P(-15, 1.9, 46, 2.2, 0.35, 2.2, C.stone, { shape: 'cyl' }), P(-15, 2.25, 46, 0.7, 0.7, 0.7, C.water, { shape: 'sphere', ghost: true, glow: true }));
  b.push(P(-30, 0, 36, 2, 1.3, 2, C.stone), P(-30.3, 1.3, 36.2, 0.3, 0.2, 0.7, C.roofBrown, { shape: 'round', ghost: true }), P(-29.7, 1.3, 36.2, 0.3, 0.2, 0.7, C.roofBrown, { shape: 'round', ghost: true }));
  b.push(...at(bench(), -19.5, 41.5), ...at(bench(), -10.5, 50.5, 2), ...at(bench(), -27, 44), ...at(bench(), -3, 48.2, 2), ...at(shelter(), -22, 28.2, 2));
  b.push(P(-36, 0, 46, 1.4, 2.4, 1.4, C.roofTeal, { shape: 'cyl' }), P(-36, 2.4, 46, 1.8, 0.8, 1.8, C.roofSlate, { shape: 'cone', ghost: true }), P(-15, 0, 33, 6, 0.4, 1.6, C.hedge, { shape: 'round' }));
  for (let i = 0; i < 4; i++) b.push(P(-17.1 + i * 1.4, 0.3, 33, 0.6, 0.5, 0.6, [C.pink, C.yellow, C.violet, C.tangerine][i], { shape: 'sphere', ghost: true }));
  for (const [x, z] of [[-22, 39], [-8, 39], [-22, 53], [-8, 53]]) b.push(...lamp(x, z));
  for (const [x, z] of [[-34, 31], [-34, 61], [-25, 33], [4, 31], [-27, 58], [-6, 32]]) b.push(...tree(x, z, 1.1, x % 4 ? C.leaf : C.leafAlt));

  // --- Town hall and its plaza -------------------------------------------
  b.push(box(-15, 0.03, 85, 30, 0.05, 12, C.stone, G), ...at(townHall(rng), -15, 101, 2), ...at(bench(), -22, 80.2), ...at(bench(), -8, 80.2), ...lamp(-29, 90), ...lamp(-1, 90));
  for (const x of [-27, -3]) b.push(P(x, 0, 82, 1.6, 0.6, 1.6, C.stone, { shape: 'cyl' }), ...tree(x, 82, 0.7));

  // --- South end: supermarket, bowling, gas station ----------------------
  b.push(...at(supermarket(rng), -21, 158, 2), ...at(bowling(rng), -43.6, 186, 3));
  b.push(box(-79, 0.03, 180, 24, 0.05, 30, C.concrete, G));
  const kwik = hollow(0, 0, 12, 8, 3.2, C.trim, C.roofRed, 1);
  kwik.push(P(-3.5, 0.2, -2.5, 3, 1, 0.7, C.teal), P(2.4, 0.2, -1, 4, 1.5, 0.6, C.metal), P(5.4, 0.2, 0, 0.7, 2, 3, C.trim), P(5.02, 0.5, 0, 0.05, 1.5, 2.6, C.portal, { ghost: true, glow: true }));
  b.push(...at(kwik, -93, 180, 1));
  b.push(P(-77, 4.6, 180, 14, 0.7, 12, C.trim, { shape: 'round' }), P(-77, 4.75, 180, 14.2, 0.4, 12.2, C.red, { shape: 'round', ghost: true }), ...sign(-71, 196.5, 3.4, C.tangerine, 6));
  for (const pz of [176, 184]) {
    b.push(P(-77, 0, pz, 9.6, 0.2, 1.4, C.concrete));
    for (const px of [-81, -73]) b.push(P(px, 0, pz, 0.45, 4.6, 0.45, C.metal, { shape: 'cyl' }));
    for (const px of [-79, -75]) b.push(P(px, 0.2, pz, 0.9, 1.6, 0.6, C.red, { shape: 'round' }), P(px, 1.2, pz + 0.31, 0.6, 0.4, 0.04, C.lamp, { ghost: true, glow: true }));
  }
  b.push(P(-88.2, 0, 170, 0.6, 1.3, 0.5, C.blue, { shape: 'round' }), P(-88.3, 0, 189, 1.2, 1.6, 2.4, C.trim, { shape: 'round' }), P(-70, 0, 190, 0.7, 1, 0.7, C.metalDark, { shape: 'cyl', breakable: true }));

  // --- School ------------------------------------------------------------
  b.push(...hollow(40, 150, 34, 16, 4.2, C.wallCream, C.roofRed, -1, C.floorWood), P(40, 5.25, 150, 35.4, 2.6, 17.4, C.roofRed, { shape: 'prismX' }));
  b.push(P(40, 5.25, 150, 4, 5, 4, C.wallCream), P(40, 10.25, 150, 4.5, 0.3, 4.5, C.trim), P(40, 10.55, 150, 4.2, 2, 4.2, C.roofRed, { shape: 'dome' }), P(40, 7.9, 147.95, 1.9, 1.9, 0.1, C.lamp, { shape: 'sphere', ghost: true, glow: true })); // cupola and clock
  b.push(P(38.2, 0, 140.6, 0.5, 3.4, 0.5, C.trim, { shape: 'cyl' }), P(41.8, 0, 140.6, 0.5, 3.4, 0.5, C.trim, { shape: 'cyl' }), P(40, 3.4, 141.2, 5, 0.4, 2.6, C.trim), P(40, 3.8, 141.2, 5.4, 1.4, 2.8, C.roofRed, { shape: 'prismX' }));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) b.push(P(28 + c * 3, 0.2, 148 + r * 2.4, 1.2, 0.75, 0.7, C.wood));
  b.push(P(47, 0.2, 157.4, 8, 2.4, 0.2, C.grassDark), P(52, 0.2, 147, 1, 2, 4, C.metal)); // blackboard, lockers
  b.push(box(62.5, 0.03, 134, 9, 0.05, 10, C.asphalt, G), P(62.5, 0, 139, 0.3, 3.2, 0.3, C.metal, { shape: 'cyl' }), P(62.5, 3, 138.4, 1.4, 1, 0.15, C.trim), P(62.5, 2.8, 137.8, 0.8, 0.08, 0.8, C.tangerine, { shape: 'cyl', ghost: true })); // half court
  b.push(P(31, 0, 137, 0.14, 7, 0.14, C.metal, { shape: 'cyl', ghost: true }), P(31.75, 6, 137, 1.4, 0.9, 0.05, C.violet, G), ...at(shelter(), 33.5, 128.4, 2));
  b.push(box(22, 0.03, 130.5, 14, 0.05, 5, C.asphalt, G), P(22, 0.35, 130.5, 9, 2.3, 2.5, C.yellow, { shape: 'round' }), P(22, 1.5, 130.5, 8.2, 0.75, 2.56, C.glassDark, { shape: 'round', ghost: true }));
  for (const sx of [-3, 3]) for (const sz of [-1.2, 1.2]) b.push(P(22 + sx, 0, 130.5 + sz, 0.8, 0.8, 0.3, C.tyre, { shape: 'sphere', ghost: true }));
  // Sports field: track, pitch, goals, bleachers, a scoreboard stuck on a score nobody remembers.
  b.push(box(36, 0.02, 190, 56, 0.03, 36, C.rust, { shape: 'round', ghost: true }), box(36, 0.04, 190, 46, 0.04, 26, C.grassDark, G), box(36, 0.07, 190, 7, 0.02, 7, C.trim, { shape: 'cyl', ghost: true }), box(36, 0.075, 190, 6.4, 0.02, 6.4, C.grassDark, { shape: 'cyl', ghost: true }));
  for (const s of [-1, 1]) b.push(box(36, 0.07, 190 + s * 12.8, 46, 0.02, 0.25, C.trim, G), box(36 + s * 22.8, 0.07, 190, 0.25, 0.02, 26, C.trim, G), P(36 + s * 22, 0, 187, 0.15, 2.2, 0.15, C.trim, G), P(36 + s * 22, 0, 193, 0.15, 2.2, 0.15, C.trim, G), P(36 + s * 22, 2.2, 190, 0.15, 0.15, 6.2, C.trim, G));
  b.push(box(36, 0.07, 190, 0.25, 0.02, 26, C.trim, G), P(36, 1.6, 168.3, 24, 0.9, 0.08, C.metalDark));
  for (let i = 0; i < 4; i++) b.push(P(36, 0, 171.2 - i * 0.8, 24, 0.4 * (i + 1), 0.8, C.metal));
  b.push(P(31, 0, 211, 0.3, 3.4, 0.3, C.metalDark, { shape: 'cyl' }), P(41, 0, 211, 0.3, 3.4, 0.3, C.metalDark, { shape: 'cyl' }), P(36, 3.2, 211, 12, 3.2, 0.4, C.black), P(33, 4.2, 210.77, 1.8, 1.5, 0.06, C.red, { ghost: true, glow: true }), P(39, 4.2, 210.77, 1.8, 1.5, 0.06, C.red, { ghost: true, glow: true }), ...at(letters(rng, 0, 0, 0, 8, C.lamp, 0.4), 36, 210.77, 2, 3.5));

  // --- Junkyard ----------------------------------------------------------
  b.push(...wall('x', jz - 30, jx - 35, jx + 35, 0, 2.6, 0.3, C.metalDark, [{ from: jx - 4, to: jx + 4, top: 2.6 }]));
  b.push(...wall('x', jz + 30, jx - 35, jx + 35, 0, 2.6, 0.3, C.metalDark), ...wall('z', jx - 35, jz - 30, jz + 30, 0, 2.6, 0.3, C.metalDark), ...wall('z', jx + 35, jz - 30, jz + 30, 0, 2.6, 0.3, C.metalDark));
  b.push(P(jx, 2.9, jz - 30, 9.4, 1.2, 0.3, C.rust, G), ...letters(rng, jx, 3.25, jz - 30.2, 7.5), P(jx - 4.3, 0, jz - 30, 0.6, 4.1, 0.6, C.rust), P(jx + 4.3, 0, jz - 30, 0.6, 4.1, 0.6, C.rust));
  b.push(P(jx - 13, 0, jz - 25, 6, 2.8, 4.5, C.wallYellow), P(jx - 13, 2.8, jz - 25, 6.6, 1.2, 5.1, C.rust, { shape: 'prismX' }), ...pane(jx - 10, 0, jz - 25, 1, 2.1, 1, 0, C.woodDark), ...pane(jx - 13, 1.1, jz - 22.75, 1.4, 1, 0, 1, C.lamp, true)); // the office
  const scrap = [C.metal, C.metalDark, C.wallBrick, C.roofTeal, C.wallYellow, C.wood, C.rust];
  const yardSpot = (): [number, number] => {
    for (;;) {
      const sx = jx + rng.range(-31, 31), sz = jz + rng.range(-22, 27);
      if (!(Math.abs(sx - jx) < 6 && sz < jz - 8) && !(sx < jx - 8 && sz < jz - 20) && !(sx > jx + 8 && sz < jz - 16)) return [sx, sz];
    }
  };
  for (let i = 0; i < 9; i++) { // stacks of wrecks
    const [sx, sz] = yardSpot(), q = rng.int(0, 1) as Q;
    for (let k = rng.int(1, 3); k-- > 0;) b.push(...at(car(rng.pick([...CAR_COLORS, C.rust, C.rust]), false), sx + rng.range(-0.2, 0.2), sz, q, k * 0.85));
  }
  for (let i = 0; i < 34; i++) {
    const [sx, sz] = yardSpot(), w = rng.range(1.2, 3.6), h = rng.range(0.6, 2.2), d = rng.range(1.2, 3.6);
    b.push(P(sx, 0, sz, w, h, d, rng.pick(scrap), { breakable: h < 1.2, shape: rng.next() < 0.3 ? 'round' : 'box' }));
    if (rng.next() < 0.5) b.push(P(sx + rng.range(-0.4, 0.4), h, sz, w * 0.7, rng.range(0.6, 1.8), d * 0.7, rng.pick(scrap)));
  }
  for (let i = 0; i < 6; i++) { // tyre piles and oil drums
    const [sx, sz] = yardSpot();
    b.push(P(sx, 0, sz, 1.1, 0.35 * rng.int(2, 4), 1.1, C.tyre, { shape: 'cyl' }), P(sx + 0.9, 0, sz + 0.3, 0.35, 1, 1, C.tyre, { shape: 'sphere', ghost: true }));
    b.push(P(sx - 1.6, 0, sz + 1, 0.7, 1, 0.7, rng.pick([C.red, C.blue, C.yellow]), { shape: 'cyl', breakable: true }));
  }
  b.push(P(jx - 26, 0, jz + 19, 2.6, 2.5, 9, C.wallYellow, { shape: 'round' }), P(jx - 26, 1.3, jz + 19, 2.66, 0.7, 8, C.glassDark, { shape: 'round', ghost: true })); // a bus that has seen things
  b.push(P(jx + 23, 0, jz + 17, 6, 3, 5, C.metalDark), P(jx + 23, 3, jz + 17, 4, 1.4, 3, C.yellow), P(jx + 23, 4.4, jz + 17, 0.8, 2, 0.8, C.metal, { shape: 'cyl' })); // the crusher
  b.push(P(jx - 20, 0, jz - 2, 5, 1.7, 5, C.metal, { shape: 'dome' }), P(jx - 20, 1.6, jz - 2, 0.5, 0.5, 0.5, C.lime, { shape: 'sphere', ghost: true, glow: true })); // "a satellite dish", says the owner
  b.push(P(jx + 24, 0, jz - 20, 2, 9, 2, C.yellow), P(jx + 18, 8.5, jz - 20, 14, 0.8, 0.8, C.yellow), P(jx + 12, 5, jz - 20, 0.15, 3.5, 0.15, C.black, G), P(jx + 12, 4.2, jz - 20, 1.6, 0.6, 1.6, C.metalDark, { shape: 'cyl', ghost: true })); // crane with magnet

  // --- Lake, pier and boathouse ------------------------------------------
  for (let i = 0; i < 12; i++) {
    b.push(P(LAKE.x + 44 - i * 3, -0.05, LAKE.z, 3, 0.25, 3.4, C.wood));
    if (i % 2 === 0) for (const s of [-1.6, 1.6]) b.push(P(LAKE.x + 44 - i * 3, -1.8, LAKE.z + s, 0.3, 2.9, 0.3, C.woodDark, { shape: 'cyl' }));
  }
  b.push(P(LAKE.x + 9.5, -0.05, LAKE.z, 3, 0.25, 11, C.wood), ...at(bench(), LAKE.x + 9.5, LAKE.z - 4.2, 0, 0.2 - groundHeight(LAKE.x + 9.5, LAKE.z - 4.2)), ...lamp(LAKE.x + 40, LAKE.z + 3.2));
  b.push(P(LAKE.x + 14, -0.6, LAKE.z + 7, 2, 0.7, 4.4, C.red, { shape: 'round' }), P(LAKE.x + 14, 0.1, LAKE.z + 7, 1.4, 0.3, 2, C.trim, G), P(LAKE.x + 20, -0.6, LAKE.z - 6, 4.4, 0.7, 2, C.roofTeal, { shape: 'round' }), P(LAKE.x + 20, 0.1, LAKE.z - 6, 2, 0.3, 1.4, C.trim, G)); // rowing boats
  b.push(P(LAKE.x - 4, -0.55, LAKE.z + 14, 5, 0.4, 5, C.wood), P(LAKE.x - 4, -0.15, LAKE.z + 14, 0.2, 2.2, 0.2, C.metal, { shape: 'cyl', ghost: true }), P(LAKE.x - 3.5, 1.5, LAKE.z + 14, 1, 0.6, 0.05, C.tangerine, G)); // swimming raft
  for (let i = 0; i < 5; i++) b.push(P(LAKE.x + Math.cos(i * 1.4) * 22, -0.6, LAKE.z + Math.sin(i * 1.4) * 22, 0.7, 0.7, 0.7, i % 2 ? C.red : C.trim, { shape: 'sphere', ghost: true })); // buoys
  for (let i = 0; i < 16; i++) {
    const a = i * 0.41 + 0.6, rr = 31 + (i % 3);
    b.push(P(LAKE.x + Math.cos(a) * rr, groundHeight(LAKE.x + Math.cos(a) * rr, LAKE.z + Math.sin(a) * rr), LAKE.z + Math.sin(a) * rr, 0.3, 1.6 + (i % 2) * 0.5, 0.3, C.hedge, { shape: 'cone', ghost: true })); // reeds
  }
  b.push(...hollow(LAKE.x + 36, LAKE.z - 17, 9, 8, 3, C.wood, C.roofTeal, 1, C.floorWood), P(LAKE.x + 36, groundHeight(LAKE.x + 36, LAKE.z - 17) + 4.05, LAKE.z - 17, 10, 2, 9.4, C.roofTeal, { shape: 'prismX' }), P(LAKE.x + 33, groundHeight(LAKE.x + 33, LAKE.z - 11), LAKE.z - 11, 1, 0.5, 3.6, C.wallBlue, { shape: 'round' }));

  // --- Forest crash site: a cracked pod half buried in a scorched ring, still glowing ---
  b.push(box(fx, 0.03, fz, 26, 0.06, 26, C.woodDark, { shape: 'cyl', ghost: true }));
  b.push(P(fx, -1.2, fz, 7, 5, 7, C.metal, { shape: 'sphere' }), P(fx + 1.2, 2.6, fz + 1, 2.4, 1.8, 2.4, C.pink, { shape: 'sphere', glow: true }));
  b.push(P(fx - 5, 0, fz + 3, 2.6, 0.5, 1.2, C.metalDark), P(fx + 4.5, 0, fz - 4.5, 1.4, 1.9, 0.4, C.metalDark), P(fx - 3, 0, fz - 6, 0.9, 0.9, 0.9, C.lime, { shape: 'sphere', glow: true }));
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7, rr = 13.5 + (i % 3) * 1.5;
    b.push(P(fx + Math.cos(a) * rr, 0, fz + Math.sin(a) * rr, 0.6, 0.5 + (i % 3) * 0.6, 0.6, C.black, { shape: 'cyl' })); // charred stumps
    if (i % 3 === 0) b.push(box(fx + Math.cos(a + 0.3) * 8, 0.07, fz + Math.sin(a + 0.3) * 8, 2.2, 0.03, 1.6, C.lime, { shape: 'cyl', ghost: true, glow: true })); // puddles of something
  }

  // --- Observatory on the hill -------------------------------------------
  b.push(...hollow(HILL.x, HILL.z, 14, 14, 4.5, C.trim, C.metal, 1, C.floorTile));
  b.push(P(HILL.x, oy + 5.55, HILL.z, 12.5, 6.2, 12.5, C.wallTeal, { shape: 'dome' }), P(HILL.x, oy + 5.55, HILL.z, 1.6, 6.3, 12.6, C.glassDark, { shape: 'dome', ghost: true }), P(HILL.x, oy + 9, HILL.z + 3, 1.3, 5, 1.3, C.metalDark, { shape: 'cyl' }));
  b.push(P(HILL.x, oy + 0.2, HILL.z - 3, 3, 1.1, 3, C.metalDark, { shape: 'cyl' }), P(HILL.x, oy + 1.3, HILL.z - 3, 1.2, 1.2, 1.2, C.violet, { shape: 'sphere', glow: true })); // star projector
  b.push(P(HILL.x - 5, oy + 0.2, HILL.z + 4, 2.4, 1, 1, C.metal), P(HILL.x - 5, oy + 1.2, HILL.z + 4.2, 1.6, 0.9, 0.1, C.portal, { glow: true }));
  b.push(...at(bench(), HILL.x + 11, HILL.z + 11), P(HILL.x + 13.5, oy, HILL.z + 11.5, 0.2, 1.1, 0.2, C.metalDark, { shape: 'cyl', ghost: true }), P(HILL.x + 13.5, oy + 1.1, HILL.z + 11.5, 0.5, 0.35, 0.7, C.metal, { shape: 'round', ghost: true })); // lookout
  for (let z = -62; z > HILL.z + 20; z -= 10) for (const s of [-1, 1]) {
    const g = groundHeight(HILL.x + s * 5.3, z);
    b.push(P(HILL.x + s * 5.3, g, z, 0.22, 0.9, 0.22, C.trim, { shape: 'cyl', ghost: true }), P(HILL.x + s * 5.3, g + 0.9, z, 0.26, 0.18, 0.26, C.red, { shape: 'cyl', ghost: true, glow: true }));
    if (z % 20 === -2 && s < 0) b.push(...lamp(HILL.x - 6, z - 4));
  }
  b.push(...at(billboard(1), 161, -64)); // "TOMORROW: PROBABLY."
  // The old radio dish the town is named for, toppled on the slope.
  const dx = 118, dz = -112, dy = groundHeight(dx, dz);
  b.push(P(dx, dy - 1, dz, 13, 3.4, 13, C.metal, { shape: 'cyl' }), P(dx, dy + 2.2, dz, 9, 1.2, 9, C.trim, { shape: 'cyl' }), P(dx, dy + 3.2, dz, 0.5, 5, 0.5, C.red, { shape: 'cyl' }), P(dx, dy + 8.2, dz, 1, 1, 1, C.red, { shape: 'sphere', glow: true }));

  // --- Park: bandstand, pond, playground ---------------------------------
  b.push(box(8.5, 0.03, -121, 72, 0.05, 2.4, C.sand, G), box(-5, 0.03, -121, 2.4, 0.05, 56, C.sand, G), box(-5, 0.035, -121, 14, 0.06, 14, C.sand, { shape: 'cyl', ghost: true }), ...at(bandstand(), -5, -121));
  b.push(box(26, 0.03, -106, 18, 0.05, 12.5, C.sand, { shape: 'cyl', ghost: true }), box(26, 0.06, -106, 16, 0.06, 10.5, C.water, { shape: 'cyl', ghost: true }), P(26, 0, -106, 1.8, 0.3, 12.8, C.wood), P(25.2, 0.3, -106, 0.08, 0.8, 12.8, C.woodDark, G), P(26.8, 0.3, -106, 0.08, 0.8, 12.8, C.woodDark, G));
  for (const [x, z, k] of [[20, -104, 0], [31, -108, 1], [22, -109, 1], [32, -103, 0]]) b.push(k ? P(x, 0.09, z, 1, 0.03, 1, C.leaf, { shape: 'cyl', ghost: true }) : P(x, 0.1, z, 0.5, 0.35, 0.75, C.trim, { shape: 'sphere', ghost: true }), k ? P(x, 0.1, z, 0.3, 0.25, 0.3, C.pink, { shape: 'sphere', ghost: true }) : P(x, 0.35, z + 0.3, 0.26, 0.26, 0.26, C.trim, { shape: 'sphere', ghost: true })); // ducks and lilies
  b.push(box(28, 0.03, -138, 12, 0.05, 9, C.sand, { shape: 'round', ghost: true }), P(24, 0, -140, 0.14, 2.4, 0.14, C.red, G), P(27, 0, -140, 0.14, 2.4, 0.14, C.red, G), P(25.5, 2.4, -140, 3.3, 0.14, 0.14, C.red, G), P(24.9, 0.5, -140, 0.5, 0.08, 0.3, C.black, G), P(26.1, 0.5, -140, 0.5, 0.08, 0.3, C.black, G)); // swings
  b.push(P(31, 0, -139.5, 1.4, 1.3, 1.4, C.blue), P(31, 0, -137.4, 1.2, 1.3, 2.8, C.yellow, { shape: 'prismX' }), P(27, 0, -135.5, 2.2, 0.3, 2.2, C.tangerine, { shape: 'cyl' }), P(27, 0.3, -135.5, 0.2, 0.7, 0.2, C.metal, { shape: 'cyl', ghost: true })); // slide, roundabout
  b.push(P(-18, 0, -104, 2.4, 0.8, 2.4, C.stone), P(-18, 0.8, -104, 2.6, 2.6, 2.6, C.sand, { shape: 'sphere' }), P(-18, 3.8, -104, 3.6, 0.25, 3.6, C.roofRed, { shape: 'round', ghost: true })); // the region's fourth-largest ball of twine
  for (const sx of [-1.5, 1.5]) for (const sz of [-1.5, 1.5]) b.push(P(-18 + sx, 0, -104 + sz, 0.14, 3.8, 0.14, C.trim, G));
  for (const [x, z] of [[-18, -138], [-12, -141], [-20, -131]]) b.push(P(x, 0.7, z, 1.9, 0.1, 0.9, C.wood, { shape: 'round', ghost: true }), P(x, 0, z, 0.2, 0.7, 0.2, C.woodDark, G), P(x, 0.35, z - 0.8, 1.9, 0.08, 0.3, C.wood, G), P(x, 0.35, z + 0.8, 1.9, 0.08, 0.3, C.wood, G)); // picnic tables
  b.push(...at(bench(), 3, -118.6, 2), ...at(bench(), -13, -118.6, 2), ...at(bench(), 16, -113, 1), ...at(bench(), 36, -112, 3), ...at(bench(), 20, -134, 1));
  for (const [x, z] of [[-7.5, -110], [-7.5, -132], [8, -123], [-18, -123], [24, -123], [38, -123]]) b.push(...lamp(x, z));
  for (const [x, z] of [[-24, -96], [-12, -96], [6, -97], [14, -96], [40, -96], [-24, -114], [-24, -146], [-9, -146], [8, -146], [22, -147], [41, -144], [41, -131], [12, -108], [8, -134], [-22, -124]]) b.push(...tree(x, z, 1 + ((x + z) % 3) * 0.12, (x + z) % 2 ? C.leaf : C.leafAlt));

  // --- Out of town: community hall, water tower, radio mast, motel, billboards ---
  b.push(...at(communityHall(), 67.5, -63), box(84, 0.03, -59.5, 12, 0.05, 25, C.asphalt, G), ...at(car(C.wallSage), 82, -58, 0), ...at(car(C.trim), 86, -66, 2), ...sign(57, -49, 3, C.lamp, 1.4));
  b.push(box(-29.75, 0.03, -192, 131.5, 0.05, 4.5, C.sand, G), ...at(waterTower(), -30, -182), ...at(radioMast(), 32, -200), ...at(motel(rng), -152, -8));
  b.push(...at(billboard(0), -186, 31, 1), ...at(billboard(3), 196, 133, 3), ...at(billboard(2), -72, 153, 1), ...at(billboard(3), -112, -160, 1));
  b.push(P(-201.5, 0, 20, 0.4, 1, 9, C.trim), P(-201.3, 0.35, 20, 0.1, 0.35, 9, C.red, { ghost: true, glow: true })); // where the lane gives up

  // --- Street furniture: lamps and hydrants at the kerb, power lines along the back fences ---
  const drives = b.filter((k) => k.tag === 'drive');
  const clear = (x: number, z: number): boolean => !drives.some((k) => Math.abs(x - k.x) < k.w / 2 + 0.8 && Math.abs(z - k.z) < k.d / 2 + 0.8);
  STREETS.forEach((s, i) => {
    for (let t = s.a + 11, n = i; t < s.b - 8; t += 34, n++) {
      if (STREETS.some((o) => o.axis !== s.axis && Math.abs(t - o.at) < 10 && s.at > o.a - 8 && s.at < o.b + 8)) continue;
      const side = n % 2 ? 1 : -1, spot = (u: number, sd: number): [number, number] => (s.axis === 'x' ? [u, s.at + sd * 4.9] : [s.at + sd * 4.9, u]);
      let u = t;
      for (let k = 0; k < 6 && !clear(...spot(u, side)); k++) u += 1.6;
      const [x, z] = spot(u, side), [hx, hz] = spot(u + 4, -side);
      b.push(...lamp(x, z, s.axis === 'x' ? 0 : -side, s.axis === 'x' ? -side : 0));
      if (n % 3 === 0) b.push(P(hx, 0.1, hz, 0.34, 0.55, 0.34, C.red, { shape: 'cyl', ghost: true }), P(hx, 0.6, hz, 0.4, 0.28, 0.4, C.red, { shape: 'dome', ghost: true }));
    }
  });
  const powerLine = (z: number, x0: number, x1: number): void => {
    const n = Math.round((x1 - x0) / 28), step = (x1 - x0 - 4) / n;
    for (let i = 0; i <= n; i++) {
      const x = x0 + 2 + i * step;
      b.push(P(x, 0, z, 0.3, 8, 0.3, C.woodDark, { shape: 'cyl' }), P(x, 7.2, z, 0.14, 0.14, 2.4, C.woodDark, G));
      if (i) for (const s of [-1, 1]) b.push(P(x - step / 2, 7.35, z + s, step, 0.04, 0.04, C.black, G));
      if (i % 2) b.push(P(x + 0.4, 5.6, z, 0.5, 0.9, 0.5, C.metal, { shape: 'cyl', ghost: true }));
    }
  };
  for (const [z, x0, x1] of [[-12.4, -93, -47], [-12.4, 52, 83], [-11.5, 97, 121], [46.3, 22, 83], [46.3, 97, 193], [96.3, 22, 83], [96.3, 97, 193]]) powerLine(z, x0, x1);

  // --- Greenery: forest in the south-west, pines up north and on the hill, trees and shrubs wherever nothing else is ---
  const taken = new Taken();
  taken.add(b);
  for (const [x0, x1, z0, z1] of [[-38, 8, 27, 65], [-30, 0, 78, 92], [-11, 21, -14, 14], [jx - 36, jx + 36, jz - 31, jz + 31], [-28, 45, -150, -92], [-154, -146, 114, 122], [134, 142, -140, -132], [54, 62, 128, 136], [-70, -62, 164, 176], [-98, -90, -98, -90]]) taken.rect(x0, x1, z0, z1);
  const grow = (n: number, x0: number, x1: number, z0: number, z1: number, make: (x: number, z: number, i: number) => Block[]): void => {
    for (let i = 0; i < n; i++) {
      const x = rng.range(x0, x1), z = rng.range(z0, z1), from = b.length;
      if (taken.has(x, z) || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r - 6 || Math.hypot(x - fx, z - fz) < 17 || Math.hypot(x - HILL.x, z - HILL.z) < 24) continue;
      b.push(...make(x, z, i));
      taken.add(b, from, 0.5);
    }
  };
  const leafy = (x: number, z: number): Block[] => tree(x, z, rng.range(0.9, 1.5), rng.pick([C.leaf, C.leaf, C.leafAlt, C.autumn]));
  grow(210, -244, -96, 30, 244, (x, z, i) => (i % 4 ? pine(x, z, rng.range(0.9, 1.7)) : tree(x, z, rng.range(1, 1.5)).slice(0, 2)));
  grow(80, -95, 70, -246, -156, (x, z, i) => (i % 5 ? pine(x, z, rng.range(0.9, 1.6)) : leafy(x, z)));
  grow(45, LAKE.x - 75, LAKE.x + 44, LAKE.z - 75, LAKE.z + 50, (x, z, i) => (i % 3 ? pine(x, z, rng.range(0.9, 1.4)) : tree(x, z, rng.range(0.9, 1.3), C.leafAlt)));
  grow(60, 50, 246, -246, -50, (x, z) => pine(x, z, rng.range(0.9, 1.6)));
  grow(150, -244, 244, -244, 244, (x, z, i) => (i % 5 ? leafy(x, z) : pine(x, z, rng.range(0.9, 1.5))));
  grow(60, -240, 240, -240, 240, (x, z) => [P(x, groundHeight(x, z) - 0.2, z, rng.range(1.2, 2.2), rng.range(0.9, 1.5), rng.range(1.2, 2.2), C.hedge, { shape: 'sphere', ghost: true })]); // shrubs
  grow(40, -230, 230, -230, 230, (x, z) => [P(x, groundHeight(x, z) - 0.2, z, rng.range(1, 2.4), rng.range(0.6, 1.4), rng.range(1, 2.4), C.concrete, { shape: 'sphere' })]); // boulders

  b.push(box(LAKE.x, -0.45, LAKE.z, LAKE.r * 1.86, 0.1, LAKE.r * 1.86, C.water, { shape: 'cyl', ghost: true }));
  b.push(...buildDimensions());
  return { blocks: b, ground: groundHeight, extent: TOWN_EXTENT, places, hangouts };
}
