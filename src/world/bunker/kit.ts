import { Rng } from '../../core/rng';
import type { ItemId } from '../../sim/effects';
import type { WeaponId } from '../../sim/inventory';
import type { NpcKind, NpcPose } from '../../sim/npc';
import type { VehicleKind } from '../../sim/vehicles';
import { onFloor, wall, type Block, type Gap } from '../blocks';
import { drum, type Q } from '../kit';
import { CABIN, HALL, LOBBY, SHAFT, WALL, type BunkerFloor, type FloorLight } from './layout';

/**
 * The bunker floor kit: what every floor file (f01.ts .. f10.ts) builds with. See ../bunker.ts for the contract.
 *
 * Everything here works in a floor's LOCAL coordinates: the origin is the middle of the lift doorway on the hall side
 * of the lift wall, +z runs into the hall, +x is to the right of somebody walking out of the lift, y is height above
 * the finished floor. The hall is x -35..35, z 0..50. The framework (bunker.ts) moves the blocks into the world and
 * sets their draw flags, so floor files never deal in world coordinates.
 *
 * Helpers return Block[]; push them onto your own list. Prefabs that have a front take a quarter turn `q`
 * (0 faces +z, 1 faces +x, 2 faces -z, 3 faces -x), like the town's kit.
 */

// --- What a floor hands back --------------------------------------------------------------------------------------

/** A creature that lives on the floor. Local x, z; y is height above the floor (a seat top, a catwalk), default 0. */
export interface FloorSpawn {
  kind: NpcKind;
  x: number; z: number; y?: number;
  color?: number; variant?: number;
  /**
   * With a pose the creature is posted: it stays exactly here, facing `yaw`, in that pose (a chef behind a counter:
   * 'idle' or 'talk'; somebody on a bench: 'sit'). Without one it wanders around this spot as its kind does
   * (robots and slugs are hostile and will hunt the heroes).
   */
  pose?: NpcPose;
  /** Facing for a posted creature: 0 looks along +z, PI / 2 along +x. */
  yaw?: number;
}

/** Something to pick up. `id` for items, `wid` for a weapon; y is height above the floor (default: floating at hand height). */
export interface FloorPickup { kind: 'item' | 'health' | 'star' | 'weapon'; id?: ItemId; wid?: WeaponId; x: number; z: number; y?: number }

/** A ride parked on the floor (anything in sim/vehicles.ts). */
export interface FloorRide { kind: VehicleKind; x: number; z: number; yaw?: number }

export interface FloorContent {
  /** Every block of the floor, shell included (call kit.shell() and add to it), in local coordinates. */
  blocks: Block[];
  spawns?: FloorSpawn[];
  pickups?: FloorPickup[];
  rides?: FloorRide[];
  /** Overrides for the defaults in layout.ts: what the lift picker and the signs call the floor, its music, its light. */
  name?: string; blurb?: string; icon?: string; mood?: string;
  light?: Partial<FloorLight>;
}

// --- Colours ------------------------------------------------------------------------------------------------------

/** Bunker colours: poured concrete and painted steel, a touch darker and greyer than the town above. */
export const BK = {
  concrete: 0x8a8c94, concreteDark: 0x6c6f78, concreteLight: 0xa3a5ab, seam: 0x5b5e67,
  floor: 0x62656e, floorDark: 0x4c4f58, floorLight: 0x767982, ceiling: 0x33353e,
  steel: 0x7d8795, steelDark: 0x464c57, steelLight: 0xa4adb8, door: 0x8b949f,
  ink: 0x22222b, rubber: 0x2c2d35, hazard: 0xd9b23c, red: 0xc8504a, lamp: 0xfff0cf, lampCool: 0xdff0ff,
  crate: 0xa9805a, crateDark: 0x8a6646, glass: 0x9cc3cf, copper: 0xc47a3d, dim: 0x3b3d47,
} as const;

/** A box by its base centre, bottom y and size. */
export const P = onFloor;
/** Extras: drawn but never collided with; the same, glowing. */
export const G = { ghost: true } as const;
export const LIT = { ghost: true, glow: true } as const;

/**
 * Turns blocks built around the origin (facing +z) by q quarter turns and moves them to (x, z), y0 above the floor.
 * Use this, not the town kit's at(): that one asks the world's ground for a height.
 */
export function place(blocks: Block[], x: number, z: number, q: Q = 0, y0 = 0): Block[] {
  for (const b of blocks) {
    const bx = b.x, bz = b.z;
    if (q & 1) {
      [b.w, b.d] = [b.d, b.w];
      if (b.shape === 'prismX') b.shape = 'prismZ'; else if (b.shape === 'prismZ') b.shape = 'prismX';
    }
    b.x = x + [bx, bz, -bx, -bz][q]!;
    b.z = z + [bz, -bx, -bz, bx][q]!;
    b.y += y0;
  }
  return blocks;
}

/** A slab lying along x or z: `t` is its middle along the axis, `at` where it sits on the other one. */
function along(axis: 'x' | 'z', t: number, at: number, y0: number, len: number, wide: number, h: number, color: number, extra: Partial<Block> = {}): Block {
  return axis === 'x' ? P(t, y0, at, len, h, wide, color, extra) : P(at, y0, t, wide, h, len, color, extra);
}

// --- Numbers ------------------------------------------------------------------------------------------------------

/** Which bars of a seven-bar figure are lit: top, upper right, lower right, bottom, lower left, upper left, middle. */
const BARS: Record<string, string> = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };

/**
 * A number in bars, `size` tall, standing on y = 0 on the plane z = 0 and facing +z, centred on x = 0: paint on a wall
 * (plain) or a lit sign (pass LIT). It reads the right way round for somebody in front of it (looking along -z, +x is
 * on their right). Turn and move it with place().
 */
export function digits(n: number | string, size: number, color: number, extra: Partial<Block> = G): Block[] {
  const text = String(n), t = size * 0.15, w = size * 0.56, pitch = w + size * 0.24, out: Block[] = [];
  [...text].forEach((ch, i) => {
    const x = (i - (text.length - 1) / 2) * pitch, on = BARS[ch] ?? '';
    const bar = (k: string, bx: number, by: number, bw: number, bh: number): void => { if (on.includes(k)) out.push(P(x + bx, by, 0, bw, bh, 0.05, color, { ...extra })); };
    bar('a', 0, size - t, w, t); bar('g', 0, (size - t) / 2, w, t); bar('d', 0, 0, w, t);
    bar('f', -(w - t) / 2, size / 2, t, size / 2); bar('b', (w - t) / 2, size / 2, t, size / 2);
    bar('e', -(w - t) / 2, 0, t, size / 2); bar('c', (w - t) / 2, 0, t, size / 2);
  });
  return out;
}

// --- Pipes, trays, lamps --------------------------------------------------------------------------------------------

/**
 * A pipe along x or z from a to b at height y (its underside), with a flange every 4 m. Overhead runs (y of 2.6 or more)
 * do not collide; lower ones do. `hang` is the ceiling height to hang it from (0 for none: it lies on brackets).
 */
export function pipe(axis: 'x' | 'z', at: number, a: number, b: number, y: number, dia = 0.3, color: number = BK.steel, hang = 0): Block[] {
  const high = y >= 2.6, len = b - a, mid = (a + b) / 2;
  const out = [along(axis, mid, at, y, len, dia, dia, color, { shape: 'round', ghost: high })];
  for (let t = a + 2; t < b - 0.5; t += 4) {
    out.push(along(axis, t, at, y - dia * 0.12, 0.16, dia * 1.24, dia * 1.24, BK.steelDark, { shape: 'round', ghost: true }));
    if (hang > y + dia) out.push(along(axis, t, at, y + dia, 0.05, 0.05, hang - y - dia, BK.steelDark, G));
  }
  return out;
}

/** An upright pipe from y0 up h, with a collar every 2.5 m. Solid. */
export function riser(x: number, z: number, y0: number, h: number, dia = 0.4, color: number = BK.steel): Block[] {
  const out = [P(x, y0, z, dia, h, dia, color, { shape: 'cyl' })];
  for (let y = y0 + 1.2; y < y0 + h - 0.3; y += 2.5) out.push(P(x, y, z, dia * 1.3, 0.14, dia * 1.3, BK.steelDark, { shape: 'cyl', ghost: true }));
  return out;
}

/** An overhead cable tray along x or z at height y: a shallow trough on brackets with three runs of cable in it. Never collides. */
export function cableTray(axis: 'x' | 'z', at: number, a: number, b: number, y: number, wide = 0.6, hang = 0): Block[] {
  const len = b - a, mid = (a + b) / 2;
  const out = [along(axis, mid, at, y, len, wide, 0.05, BK.steelDark, G)];
  for (const s of [-1, 1]) out.push(along(axis, mid, at + s * (wide / 2 - 0.02), y, len, 0.04, 0.14, BK.steelDark, G));
  ([[-0.17, BK.ink, 0.1], [0, BK.red, 0.07], [0.15, BK.hazard, 0.06]] as const).forEach(([off, c, d]) => out.push(along(axis, mid, at + off * (wide / 0.6), y + 0.05, len - 0.2, d, d, c, { shape: 'round', ghost: true })));
  for (let t = a + 2.5; t < b - 0.5; t += 5) {
    out.push(along(axis, t, at, y - 0.05, 0.08, wide + 0.16, 0.05, BK.steel, G));
    if (hang > y + 0.2) for (const s of [-1, 1]) out.push(along(axis, t, at + s * (wide / 2 + 0.04), y, 0.04, 0.04, hang - y, BK.steelDark, G));
  }
  return out;
}

/** A lamp hung from the ceiling at height `top` on a rod `drop` long: a shade with a lit underside. Keep its foot at 2.6 m or more; it does not collide. */
export function ceilingLamp(x: number, z: number, top: number, drop = 2, color: number = BK.lamp, size = 1): Block[] {
  const y = top - drop;
  return [
    P(x, y + 0.3 * size, z, 0.05, drop - 0.3 * size, 0.05, BK.ink, G),
    P(x, y + 0.05, z, 0.9 * size, 0.32 * size, 0.9 * size, BK.steelDark, { shape: 'cone', ghost: true }),
    P(x, y, z, 0.6 * size, 0.07, 0.6 * size, color, { shape: 'cyl', ghost: true, glow: true }),
  ];
}

/** A strip light along x or z with its underside at y: a dark housing and a lit tube. Does not collide. */
export function lightStrip(axis: 'x' | 'z', x: number, z: number, len: number, y: number, color: number = BK.lamp): Block[] {
  const [t, at] = axis === 'x' ? [x, z] : [z, x];
  return [along(axis, t, at, y + 0.06, len + 0.5, 0.9, 0.14, BK.ink, G), along(axis, t, at, y, len, 0.5, 0.07, color, LIT)];
}

// --- Floors to walk on ------------------------------------------------------------------------------------------------

/**
 * A handrail along x or z from a to b standing on y0: posts every 2 m, a top rail at 1.05 m and a mid rail.
 * The rails are solid (nobody walks through), the posts are trim.
 */
export function railing(axis: 'x' | 'z', at: number, a: number, b: number, y0 = 0, color: number = BK.hazard): Block[] {
  const len = b - a, mid = (a + b) / 2, n = Math.max(1, Math.round(len / 2));
  const out = [along(axis, mid, at, y0 + 0.98, len, 0.08, 0.08, color), along(axis, mid, at, y0 + 0.5, len, 0.05, 0.05, BK.steelDark)];
  for (let i = 0; i <= n; i++) out.push(along(axis, a + (len * i) / n, at, y0, 0.07, 0.07, 1, BK.steelDark, G));
  return out;
}

/**
 * A catwalk along x or z from a to b with its deck top at height y: a solid grating `wide` across, rails on both
 * sides, legs every 6 m. At 2.7 m or more people walk under it. Reach it with stairs(); the ends are open.
 */
export function catwalk(axis: 'x' | 'z', at: number, a: number, b: number, y: number, wide = 2): Block[] {
  const len = b - a, mid = (a + b) / 2;
  const out = [along(axis, mid, at, y - 0.16, len, wide, 0.16, BK.steelDark), along(axis, mid, at, y - 0.002, len - 0.1, wide - 0.3, 0.012, BK.steel, G)];
  for (const s of [-1, 1]) {
    out.push(along(axis, mid, at + s * (wide / 2 - 0.04), y - 0.3, len, 0.1, 0.14, BK.steel, G));
    out.push(...railing(axis, at + s * (wide / 2 - 0.05), a, b, y));
  }
  const legs = Math.max(1, Math.round((len - 0.8) / 6));
  for (let i = 0; i <= legs; i++) for (const s of [-1, 1]) out.push(along(axis, a + 0.4 + ((len - 0.8) * i) / legs, at + s * (wide / 2 - 0.15), 0, 0.2, 0.2, y - 0.16, BK.steelDark));
  return out;
}

/**
 * Stairs starting at (x, z) and climbing `rise` metres away from their foot: steps of about 0.22 m every 0.4 m, solid
 * all the way down, with a rail on each side. Unturned (q = 0) they climb towards +z and are ceil(rise / 0.22) * 0.4 m long.
 */
export function stairs(x: number, z: number, q: Q, rise: number, wide = 2, y0 = 0, color: number = BK.steel): Block[] {
  const n = Math.max(1, Math.ceil(rise / 0.22)), step = rise / n, out: Block[] = [];
  for (let i = 0; i < n; i++) {
    out.push(P(0, 0, i * 0.4 + 0.2, wide, (i + 1) * step, 0.4, i % 2 ? color : BK.steelDark));
    out.push(P(0, (i + 1) * step, i * 0.4 + 0.04, wide, 0.012, 0.08, BK.hazard, G));
    if (i % 3 === 1 || i === n - 1) for (const s of [-1, 1]) {
      out.push(P(s * (wide / 2 - 0.04), (i + 1) * step, i * 0.4 + 0.2, 0.06, 1, 0.06, BK.steelDark, G));
      out.push(P(s * (wide / 2 - 0.04), (i + 1) * step + 0.96, i * 0.4 + 0.2, 0.08, 0.07, Math.min(1.2, (i + 1) * 0.4), BK.hazard, G));
    }
  }
  return place(out, x, z, q, y0);
}

/** Yellow-and-black floor paint along x or z from a to b, `wide` across. Flat: a decal. */
export function hazard(axis: 'x' | 'z', at: number, a: number, b: number, wide = 0.4, y0 = 0): Block[] {
  const out: Block[] = [], n = Math.max(2, Math.round((b - a) / 0.5)), len = (b - a) / n;
  for (let i = 0; i < n; i++) out.push(along(axis, a + (i + 0.5) * len, at, y0 + 0.004, len, wide, 0.012, i % 2 ? BK.ink : BK.hazard, G));
  return out;
}

/** An inner wall along x or z from a to b, `h` high, with gaps for doors (span coordinates) and a dark skirting. Solid. */
export function partition(axis: 'x' | 'z', at: number, a: number, b: number, h: number, color: number = BK.concreteLight, gaps: Gap[] = [], thick = 0.3, y0 = 0): Block[] {
  const out = wall(axis, at, a, b, y0, h, thick, color, gaps);
  for (const p of wall(axis, at, a, b, y0, 0.16, thick + 0.06, BK.steelDark, gaps.map((g) => ({ from: g.from, to: g.to, top: 1 })), G)) out.push(p);
  return out;
}

// --- Things that stand about --------------------------------------------------------------------------------------------

/** A square structural column, floor to `h`: steel shoe with a hazard band, a capital under the ceiling, a slot of accent light on two faces. */
export function column(x: number, z: number, h: number, accent = 0, size = 1.1): Block[] {
  const out = [
    P(x, 0, z, size, h, size, BK.concrete), P(x, 0, z, size + 0.3, 0.6, size + 0.3, BK.steelDark),
    P(x, 0.6, z, size + 0.32, 0.14, size + 0.32, BK.hazard, G), P(x, 0.74, z, size + 0.32, 0.05, size + 0.32, BK.ink, G),
    P(x, h - 1.3, z, size + 0.5, 0.5, size + 0.5, BK.concreteDark, G),
  ];
  if (accent) for (const s of [-1, 1]) out.push(P(x, 1.9, z + s * (size / 2 + 0.01), 0.14, 1.5, 0.03, accent, LIT), P(x + s * (size / 2 + 0.01), 1.9, z, 0.03, 1.5, 0.14, accent, LIT));
  return out;
}

/** A wooden crate of side s with banded edges, standing on y0. Solid; stack them. */
export function crate(x: number, z: number, s = 1, color: number = BK.crate, y0 = 0): Block[] {
  const e = Math.max(0.04, s * 0.07);
  return [
    P(x, y0, z, s, s, s, color),
    P(x, y0, z, s + 0.02, e, s + 0.02, BK.crateDark, G), P(x, y0 + s - e, z, s + 0.02, e, s + 0.02, BK.crateDark, G),
    P(x, y0 + s * 0.3, z + s / 2 + 0.006, s * 0.4, s * 0.3, 0.012, BK.ink, G),
  ];
}

/** A loose pile of up to n crates around (x, z): a few on the floor, some stacked. */
export function crates(rng: Rng, x: number, z: number, n = 5): Block[] {
  const out: Block[] = [], tops: [number, number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    const s = rng.range(0.7, 1.2), on = tops.length > 1 && rng.next() < 0.4 ? rng.pick(tops) : null;
    const cx = on ? on[0] : x + (i % 3 - 1) * 1.35 + rng.range(-0.1, 0.1), cz = on ? on[1] : z + Math.floor(i / 3) * 1.35 + rng.range(-0.1, 0.1);
    const side = on ? Math.min(s, on[3] * 0.9) : s;
    out.push(...crate(cx, cz, side, rng.next() < 0.3 ? BK.steel : rng.next() < 0.5 ? BK.crateDark : BK.crate, on ? on[2] : 0));
    if (on) tops.splice(tops.indexOf(on), 1); else tops.push([cx, cz, side, side]);
  }
  return out;
}

/** A steel drum, 0.6 across and 0.9 tall, with two hoops. Solid. */
export function barrel(x: number, z: number, color: number = BK.steel, y0 = 0): Block[] {
  return [
    P(x, y0, z, 0.6, 0.9, 0.6, color, { shape: 'cyl' }),
    P(x, y0 + 0.26, z, 0.64, 0.05, 0.64, BK.steelDark, { shape: 'cyl', ghost: true }), P(x, y0 + 0.6, z, 0.64, 0.05, 0.64, BK.steelDark, { shape: 'cyl', ghost: true }),
    P(x, y0 + 0.9, z, 0.5, 0.02, 0.5, BK.steelDark, { shape: 'cyl', ghost: true }),
  ];
}

/** A row of n lockers facing q, centred on (x, z): 0.5 m each, 1.9 m tall, with vents, handles and a number plate. Solid. */
export function lockers(x: number, z: number, q: Q = 0, n = 4, color: number = BK.steel): Block[] {
  const w = n * 0.5, out = [P(0, 0.08, 0, w, 1.82, 0.5, color), P(0, 0, 0, w - 0.06, 0.08, 0.44, BK.ink)];
  for (let i = 0; i < n; i++) {
    const cx = -w / 2 + 0.25 + i * 0.5;
    out.push(P(cx + 0.24, 0.1, 0.252, 0.02, 1.78, 0.01, BK.steelDark, G), P(cx + 0.14, 0.95, 0.258, 0.04, 0.16, 0.02, BK.ink, G), P(cx, 1.62, 0.254, 0.16, 0.08, 0.008, BK.ink, G));
    for (let k = 0; k < 3; k++) out.push(P(cx, 1.36 + k * 0.06, 0.254, 0.26, 0.02, 0.008, BK.steelDark, G));
  }
  return place(out, x, z, q);
}

/** A storage rack facing q: uprights and `levels` solid shelves, w long, 0.6 deep, h tall. Fill the shelves yourself (shelf tops are at h * k / levels + 0.06). */
export function rack(x: number, z: number, q: Q = 0, w = 3, h = 2.4, levels = 3): Block[] {
  const out: Block[] = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(P(sx * (w / 2 - 0.04), 0, sz * 0.26, 0.08, h, 0.08, BK.steelDark));
  for (let k = 0; k <= levels; k++) out.push(P(0, k === 0 ? 0.12 : (h * k) / levels, 0, w, 0.06, 0.6, k === levels ? BK.steelDark : BK.steel));
  return place(out, x, z, q);
}

/** A wall panel facing q with its back on the plane through (x, z), bottom at y0: a dark board, a lit field of `color` and lines of "writing". Does not collide. */
export function panel(x: number, y0: number, z: number, q: Q, w: number, h: number, color: number, rng: Rng): Block[] {
  const out = [P(0, 0, 0.03, w, h, 0.06, BK.ink, G), P(0, 0.08, 0.065, w - 0.16, h - 0.16, 0.012, BK.rubber, G), P(-w / 2 + Math.min(0.5, w * 0.2), h * 0.2, 0.075, Math.min(0.5, w * 0.22), h * 0.6, 0.012, color, LIT)];
  const x0 = -w / 2 + Math.min(1.2, w * 0.5), rows = Math.max(1, Math.floor((h - 0.3) / 0.22));
  for (let r = 0; r < rows; r++) {
    for (let t = x0; t < w / 2 - 0.2;) {
      const len = Math.min(rng.range(0.15, 0.6), w / 2 - 0.12 - t);
      if (len < 0.08) break;
      out.push(P(t + len / 2, h - 0.22 - r * 0.22, 0.075, len, 0.08, 0.012, r === 0 ? color : BK.concreteLight, r === 0 ? LIT : G));
      t += len + 0.1;
    }
  }
  return place(out, x, z, q, y0);
}

/**
 * A specimen tank: a lit column of `liquid` between a steel foot and cap, with straps and a pipe out of the top.
 * Solid (and round: it collides as it looks). `dia` across, `h` tall overall.
 */
export function tank(x: number, z: number, dia = 1.6, h = 3, liquid = 0x7dffb0, y0 = 0): Block[] {
  const out = [
    ...drum(x, y0, z, dia + 0.3, 0.4, BK.steelDark), ...drum(x, y0 + 0.4, z, dia, h - 0.8, liquid, { glow: true }), ...drum(x, y0 + h - 0.4, z, dia + 0.3, 0.4, BK.steelDark),
    P(x, y0 + h, z, 0.24, 0.5, 0.24, BK.steel, { shape: 'cyl', ghost: true }),
  ];
  for (const k of [0.3, 0.7]) out.push(P(x, y0 + 0.4 + (h - 0.8) * k, z, dia + 0.06, 0.07, dia + 0.06, BK.steel, { shape: 'cyl', ghost: true }));
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) out.push(P(x + dx * (dia / 2 + 0.01), y0 + 0.4, z + dz * (dia / 2 + 0.01), 0.07, h - 0.8, 0.07, BK.steelDark, G));
  return out;
}

/** A control desk facing q: a solid body w long with a raised back, lit screens and rows of buttons. Stand at its front (+z before turning). */
export function console(x: number, z: number, q: Q = 0, w = 2.4, screen = 0x7dffb0): Block[] {
  const out = [P(0, 0, 0, w, 0.92, 0.8, BK.steelDark), P(0, 0.92, -0.26, w, 0.5, 0.28, BK.steelDark), P(0, 0, 0.36, w - 0.2, 0.1, 0.1, BK.ink, G), P(0, 0.92, 0.12, w - 0.12, 0.03, 0.5, BK.steel, G)];
  const n = Math.max(1, Math.round(w / 0.9));
  for (let i = 0; i < n; i++) {
    const cx = (i - (n - 1) / 2) * (w / n);
    out.push(P(cx, 1.0, -0.115, w / n - 0.14, 0.36, 0.012, BK.ink, G), P(cx, 1.03, -0.108, w / n - 0.22, 0.3, 0.012, i % 2 ? BK.lampCool : screen, LIT));
    for (let k = 0; k < 4; k++) out.push(P(cx - 0.24 + k * 0.16, 0.95, 0.2, 0.08, 0.03, 0.08, [BK.red, BK.hazard, screen, BK.steelLight][(k + i) % 4]!, k % 2 ? G : LIT));
    out.push(P(cx, 0.95, 0.04, w / n - 0.3, 0.02, 0.1, BK.ink, G));
  }
  return place(out, x, z, q);
}

// --- The lift -----------------------------------------------------------------------------------------------------

export interface CabinOptions {
  /** Outer width, depth and height. */
  w: number; d: number; h: number;
  /** Accent colour of this stop, the level it is (0 garage, 1..10) and how many stops there are, for the lamps on its button panel. */
  color: number; level: number; levels: number;
  /** Build a front of its own (posts, header, door leaves slid back): for a cabin that stands free in a room. */
  front?: boolean;
}

/** A lift cabin around the origin, its doorway facing +z: steel box, lit ceiling, handrail, a panel with one lamp per stop. */
export function cabin(o: CabinOptions): Block[] {
  const { w, d, h, color } = o, T = 0.12;
  const out = [
    P(0, 0, -d / 2 + T / 2, w, h, T, BK.steel), P(-w / 2 + T / 2, 0, 0, T, h, d, BK.steel), P(w / 2 - T / 2, 0, 0, T, h, d, BK.steel), P(0, h, 0, w, 0.14, d, BK.steelDark),
    P(0, 0.002, 0, w - 2 * T, 0.016, d - T, BK.rubber, G), P(0, 0.004, d / 2 - 0.16, w - 2 * T - 0.2, 0.018, 0.14, BK.hazard, G),
    // Back wall: kick plate, panel, handrail, a line of accent light under the ceiling.
    P(0, 0.06, -d / 2 + T + 0.012, w - 2 * T - 0.2, 0.9, 0.02, BK.steelDark, G), P(0, 1.16, -d / 2 + T + 0.012, w - 2 * T - 0.2, h - 1.6, 0.02, BK.steelLight, G),
    P(0, 1.0, -d / 2 + T + 0.07, w - 2 * T - 0.3, 0.06, 0.06, BK.steelLight, G), P(0, h - 0.34, -d / 2 + T + 0.03, w - 2 * T - 0.2, 0.08, 0.02, color, LIT),
    P(0, h - 0.05, 0, (w - 2 * T) * 0.6, 0.05, (d - T) * 0.5, BK.lamp, LIT),
  ];
  for (const s of [-1, 1]) out.push(P(s * (w / 2 - T - 0.012), 0.06, 0, 0.02, 0.9, d - T - 0.3, BK.steelDark, G), P(s * (w / 2 - T - 0.05), 1.0, -0.1, 0.06, 0.06, d - T - 0.5, BK.steelLight, G));
  // Button panel on the right-hand wall by the door: one lamp per stop, this one lit.
  const px = w / 2 - T - 0.014, pz = d / 2 - 0.5;
  out.push(P(px, 0.9, pz, 0.02, 0.86, 0.36, BK.ink, G));
  for (let k = 0; k < o.levels; k++) out.push(P(px - 0.012, 1.0 + (k % 6) * 0.115, pz - 0.08 + Math.floor(k / 6) * 0.16, 0.012, 0.075, 0.075, k === o.level ? color : BK.dim, k === o.level ? LIT : G));
  if (o.front) {
    const top = Math.min(2.3, h - 0.3);
    for (const s of [-1, 1]) {
      out.push(P(s * (w / 2 - 0.15), 0, d / 2 - T / 2, 0.3, h, T, BK.steelDark), P(s * (w / 2 - 0.37), 0, d / 2 - 0.1, 0.14, top, 0.05, BK.door, G));
      for (let k = 0; k < 5; k++) out.push(P(s * (w / 2 - 0.15), 0.1 + k * 0.2, d / 2 + 0.004, 0.3, 0.1, 0.01, BK.hazard, G));
    }
    out.push(P(0, top, d / 2 - T / 2, w - 0.6, h - top, T, BK.steelDark), P(0, top + 0.1, d / 2 + 0.006, 0.7, Math.min(0.22, h - top - 0.14), 0.012, color, LIT));
    out.push(P(w / 2 - 0.15, 1.2, d / 2 + 0.008, 0.1, 0.18, 0.016, color, LIT));
  }
  return out;
}

/** The lift doorway in the south wall: clear width and height. */
const DOOR = { w: 3, h: 2.8 } as const;

export interface ShellOptions {
  /** Clear height of the hall, 9 to 12 m (default 10). */
  height?: number;
  /** 'grid' (default): twelve columns at x -21, -7, 7, 21 and z 12.5, 25, 37.5. 'none', or your own list of [x, z]. */
  columns?: 'grid' | 'none' | readonly (readonly [number, number])[];
  /** Ceiling strip lights in a 4 by 4 grid (default true). Turn off to light the hall your own way. */
  lamps?: boolean;
  /** Pipes along the far wall, cable trays along the side walls, vents (default true). */
  services?: boolean;
  /** Concrete of the walls and paint of the floor. */
  wall?: number; floorColor?: number;
}

/**
 * The hall itself: floor slab, four walls, ceiling with beams and strip lights, columns, wall panelling with a line of
 * the floor's accent colour, and the lift: doorway, cabin, lobby markings and the big number over the door.
 * Everything a floor needs to be walked into; a floor file adds to it.
 */
export function shell(f: BunkerFloor, o: ShellOptions = {}): Block[] {
  const H = Math.min(12, Math.max(9, o.height ?? HALL.H)), W = HALL.W, D = HALL.D, hw = W / 2, acc = f.color;
  const wallC = o.wall ?? BK.concrete, floorC = o.floorColor ?? BK.floor;
  f.h = H;
  const b: Block[] = [];
  // Slab, walls, ceiling. The slab runs on under the lift wall and the cabin behind it.
  b.push(P(0, -WALL, (D - SHAFT) / 2, W + 2 * WALL, WALL, D + 2 * WALL + SHAFT, floorC));
  b.push(P(0, 0, D + WALL / 2, W + 2 * WALL, H, WALL, wallC), P(-hw - WALL / 2, 0, D / 2, WALL, H, D, wallC), P(hw + WALL / 2, 0, D / 2, WALL, H, D, wallC));
  b.push(...wall('x', -WALL / 2, -hw - WALL, hw + WALL, 0, H, WALL, wallC, [{ from: -DOOR.w / 2, to: DOOR.w / 2, top: DOOR.h }]));
  b.push(P(0, H, D / 2, W + 2 * WALL, WALL, D + 2 * WALL, BK.ceiling));

  // A band round all four walls, `proud` of them, left open at the lift.
  const band = (y0: number, h: number, proud: number, color: number, extra: Partial<Block>): void => {
    b.push(P(0, y0, D - proud / 2, W, h, proud, color, { ...extra }), P(-hw + proud / 2, y0, D / 2, proud, h, D, color, { ...extra }), P(hw - proud / 2, y0, D / 2, proud, h, D, color, { ...extra }));
    const len = hw - DOOR.w / 2 - 0.5;
    for (const s of [-1, 1]) b.push(P(s * (hw - len / 2), y0, proud / 2, len, h, proud, color, { ...extra }));
  };
  band(0, 1.2, 0.06, BK.steelDark, G);
  band(0, 0.14, 0.1, BK.ink, G);
  band(1.2, 0.1, 0.08, acc, LIT);
  band(H - 1.1, 0.5, 0.06, BK.concreteDark, G);
  band(1.3 + (H - 2.4) / 2, 0.06, 0.04, BK.seam, G);
  // Panel seams up the walls every 5 m, and pilasters every 10 m.
  for (let x = -hw + 5; x < hw - 1; x += 5) {
    b.push(P(x, 1.3, D - 0.02, 0.07, H - 2.4, 0.04, BK.seam, G));
    if (Math.abs(x) > 4) b.push(P(x, 1.3, 0.02, 0.07, H - 2.4, 0.04, BK.seam, G));
    if (Math.round(x) % 10 === 0) {
      b.push(P(x, 0, D - 0.25, 1, H, 0.5, BK.concreteDark), P(x, 0, D - 0.28, 1.1, 0.5, 0.56, BK.steelDark, G));
      if (Math.abs(x) > 8) b.push(P(x, 0, 0.25, 1, H, 0.5, BK.concreteDark), P(x, 0, 0.28, 1.1, 0.5, 0.56, BK.steelDark, G));
    }
  }
  for (let z = 5; z < D - 1; z += 5) for (const s of [-1, 1]) b.push(P(s * (hw - 0.02), 1.3, z, 0.04, H - 2.4, 0.07, BK.seam, G));
  for (const z of [12.5, 25, 37.5]) for (const s of [-1, 1]) b.push(P(s * (hw - 0.25), 0, z, 0.5, H, 1, BK.concreteDark), P(s * (hw - 0.28), 0, z, 0.56, 0.5, 1.1, BK.steelDark, G));

  // Ceiling: three girders across, four ribs along, strip lights in the bays between.
  for (const z of [12.5, 25, 37.5]) b.push(P(0, H - 0.8, z, W, 0.8, 0.7, BK.steelDark), P(0, H - 0.86, z, W, 0.06, 1, BK.steel, G));
  for (const x of [-28, -14, 14, 28]) b.push(P(x, H - 0.5, D / 2, 0.5, 0.5, D, BK.steelDark));
  b.push(P(0, H - 0.5, D / 2, 0.5, 0.5, D, BK.steelDark));
  if (o.lamps !== false) for (const z of [6.25, 18.75, 31.25, 43.75]) for (const x of [-21, -7, 7, 21]) b.push(...lightStrip('x', x, z, 6.4, H - 0.2));

  const cols = o.columns ?? 'grid';
  const spots: readonly (readonly [number, number])[] = cols === 'none' ? [] : cols === 'grid' ? [-21, -7, 7, 21].flatMap((x) => [12.5, 25, 37.5].map((z) => [x, z] as const)) : cols;
  for (const [x, z] of spots) b.push(...column(x, z, H, acc));

  // Floor: expansion joints every 10 m and a gutter round the edge.
  for (let x = -30; x <= 30; x += 10) b.push(P(x, 0.002, D / 2, 0.08, 0.01, D - 1.4, BK.floorDark, G));
  for (let z = 10; z < D; z += 10) b.push(P(0, 0.002, z, W - 1.4, 0.01, 0.08, BK.floorDark, G));
  b.push(P(0, 0.003, D - 0.55, W - 0.4, 0.01, 0.4, BK.floorDark, G), P(-hw + 0.55, 0.003, D / 2, 0.4, 0.01, D - 0.4, BK.floorDark, G), P(hw - 0.55, 0.003, D / 2, 0.4, 0.01, D - 0.4, BK.floorDark, G));

  if (o.services !== false) {
    b.push(...pipe('x', D - 0.95, -hw + 1.3, hw - 1.3, H - 2.6, 0.42, BK.steel, H - 0.2), ...pipe('x', D - 0.85, -hw + 1.3, hw - 1.3, H - 3.1, 0.24, acc, 0));
    for (const s of [-1, 1]) {
      b.push(...cableTray('z', s * (hw - 1), 1.5, D - 1.5, H - 2.1, 0.6, H - 0.2));
      b.push(...riser(s * (hw - 0.9), D - 0.95, 0, H - 2.4, 0.42, BK.steel));
      // Vents high on the side walls.
      for (const z of [6.25, 18.75, 31.25, 43.75]) {
        b.push(P(s * (hw - 0.04), H - 4, z, 0.08, 1.2, 2.4, BK.ink, G));
        for (let k = 0; k < 4; k++) b.push(P(s * (hw - 0.1), H - 3.85 + k * 0.28, z, 0.05, 0.08, 2.2, BK.steel, G));
      }
    }
  }

  // --- The lift: doorway, door leaves slid back, cabin, sign, lobby markings ---------------------------------------
  for (const s of [-1, 1]) {
    b.push(P(s * (DOOR.w / 2 + 0.25), 0, 0.1, 0.5, DOOR.h + 0.5, 0.2, BK.steelDark));
    for (let k = 0; k < 7; k++) b.push(P(s * (DOOR.w / 2 + 0.25), 0.1 + k * 0.4, 0.206, 0.5, 0.2, 0.012, BK.hazard, G));
    b.push(P(s * (DOOR.w / 2 - 0.025), 0, -WALL / 2, 0.05, DOOR.h, WALL, BK.steel, G));
    // The two leaves, slid half open for good: steel, a hazard edge, a slot of glass.
    b.push(P(s * (DOOR.w / 2 - 0.25), 0, -WALL + 0.08, 0.5, DOOR.h, 0.12, BK.door), P(s * (DOOR.w / 2 - 0.47), 0, -WALL + 0.145, 0.06, DOOR.h, 0.012, BK.hazard, G), P(s * (DOOR.w / 2 - 0.2), 1.3, -WALL + 0.145, 0.16, 0.7, 0.012, BK.ink, G));
    b.push(P(s * 3.9, 2.4, 0.12, 0.3, 1, 0.14, BK.lamp, LIT), P(s * 3.9, 2.3, 0.1, 0.42, 1.2, 0.12, BK.ink, G));
    b.push(P(s * LOBBY.x1, 0.003, (LOBBY.z0 + LOBBY.z1) / 2 + 0.3, 0.12, 0.012, LOBBY.z1 - 0.6, acc, LIT));
  }
  b.push(P(0, DOOR.h, 0.1, DOOR.w + 1, 0.5, 0.2, BK.steelDark), P(0, DOOR.h - 0.05, -WALL / 2, DOOR.w, 0.05, WALL, BK.steel, G), P(0, DOOR.h + 0.16, 0.206, 1.2, 0.18, 0.012, acc, LIT));
  b.push(P(0, 0.002, -WALL / 2 - 0.1, DOOR.w, 0.014, WALL + 0.2, BK.steelDark, G), ...hazard('x', 0.35, -DOOR.w / 2 - 0.5, DOOR.w / 2 + 0.5, 0.5));
  b.push(P(-LOBBY.x1 / 2 - 1.5, 0.003, LOBBY.z1, LOBBY.x1 - 3, 0.012, 0.12, acc, LIT), P(LOBBY.x1 / 2 + 1.5, 0.003, LOBBY.z1, LOBBY.x1 - 3, 0.012, 0.12, acc, LIT));
  for (let k = 0; k < 4; k++) b.push(P(0, 0.003, 2 + k * 1.6, 0.4, 0.012, 0.9, acc, LIT));
  // The sign over the door: the floor's number, lit in its own colour, and a pip for each floor down to this one.
  b.push(P(0, DOOR.h + 0.75, 0.06, 6, 2.3, 0.12, BK.ink, G), P(0, DOOR.h + 0.8, 0.125, 5.8, 0.06, 0.012, BK.steel, G), P(0, DOOR.h + 2.94, 0.125, 5.8, 0.06, 0.012, BK.steel, G));
  b.push(...place(digits(f.id, 1.5, acc, LIT), 1.1, 0.14, 0, DOOR.h + 1.12));
  for (let k = 0; k < 10; k++) b.push(P(-2.4 + (k % 2) * 0.5, DOOR.h + 1.1 + Math.floor(k / 2) * 0.32, 0.13, 0.36, 0.2, 0.012, k < f.id ? acc : BK.dim, k < f.id ? LIT : G));
  // Call post.
  b.push(P(2.7, 0, 0.75, 0.24, 1.2, 0.24, BK.steelDark), P(2.7, 0.95, 0.876, 0.14, 0.14, 0.012, acc, LIT));
  b.push(...place(cabin({ w: CABIN.w, d: CABIN.d, h: CABIN.h, color: acc, level: f.id, levels: 11 }), CABIN.x, CABIN.z));
  // Close the shaft above the cabin and round the back of the doorway, so nothing shows through the gaps.
  b.push(P(0, CABIN.h + 0.14, CABIN.z, CABIN.w, 0.3, CABIN.d, BK.ink, G));
  return b;
}

// --- The kit handed to a floor file -------------------------------------------------------------------------------

export interface FloorKit {
  /** This floor: id, label ("B3"), name, accent colour. */
  readonly floor: BunkerFloor;
  /** The floor's accent colour (floor.color). */
  readonly color: number;
  /** A seeded random stream of the floor's own: the same floor every run. */
  readonly rng: Rng;
  /** Hall size: x runs -W/2..W/2, z runs 0..D. */
  readonly W: number; readonly D: number;
  /** The patch in front of the lift to keep clear. */
  readonly LOBBY: typeof LOBBY;
  /** The hall with its lift. Call once; returns its blocks. */
  shell(o?: ShellOptions): Block[];
  /** The floor's number, `size` tall, painted on the wall plane through (x, z) facing q, bottom at y0. */
  number(x: number, y0: number, z: number, q: Q, size: number, color?: number, lit?: boolean): Block[];
}

export function makeKit(floor: BunkerFloor): FloorKit {
  return {
    floor, color: floor.color, rng: new Rng(7100 + floor.id * 37), W: HALL.W, D: HALL.D, LOBBY,
    shell: (o) => shell(floor, o),
    number: (x, y0, z, q, size, color = BK.concreteLight, lit = false) => place(digits(floor.id, size, color, lit ? LIT : G), x, z, q, y0),
  };
}
