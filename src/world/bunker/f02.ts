import type { Rng } from '../../core/rng';
import type { Block } from '../blocks';
import { drum, type Q } from '../kit';
import { sign } from './f01';
import { BK, G, LIT, P, catwalk, ceilingLamp, digits, hazard, lightStrip, lockers, partition, place, railing, stairs, type FloorContent, type FloorKit, type FloorPickup, type FloorSpawn } from './kit';
import { signLines } from '../../i18n';

/**
 * B2, THE GYM. Warm lamplight on black rubber and maple. From the lift you look down a running track at the boxing
 * ring, raised a metre under its lighting truss. Round it:
 *   south-west  the juice bar (beside the lift, on your right as you walk out: -x) and the weights floor: racks, benches, a lifting platform, mats
 *   west        punch bags and plyo boxes, then the gymnastics floor (trampoline, beam, rings) under the climbing wall
 *   north-west  the boulder: three big ledges to jump up, level with the top-out deck and the catwalk
 *   north       the cardio deck (3.4 m) over the locker room and showers
 *   north-east  the pool hall: a tiled deck a metre up with the pool sunk in it, a diving tower, plunge tubs, a sauna
 *   east        the half-court, its bleachers along the lift wall
 *   south-east  trophies and the front of house
 * Coordinates are local: the lift door is at the origin, +z runs into the hall (x -35..35, z 0..50). See ../bunker.ts.
 */

const Y = {
  orange: 0xff8a3d, orangeDeep: 0xc9571f, rubber: 0x2a292f, rubberLight: 0x3d3b42, wood: 0xc48f56, woodDark: 0x9c6c3c, maple: 0xd9a868, track: 0xb4553a, white: 0xf1ece2,
  red: 0xd9463e, blue: 0x3f6fae, green: 0x6fbf5a, yellow: 0xf2c84b, pink: 0xe86fa0, violet: 0x8a6fd0, iron: 0x23232a, chrome: 0xb9c2cc, mirror: 0x9fb9c4, glint: 0xd5e6ec,
  wall: 0x8c7b6e, floor: 0x39363b, tile: 0xcdd8d4, tileLine: 0x7fb4b0, water: 0x35a8e0, waterDeep: 0x1f7fc0, pad: 0x5a2f35, canvas: 0xddd5c6, rock: 0x9a8a7a, rockDark: 0x7d6e60, rockLight: 0xb0a08c,
  gold: 0xf5c542, juice: 0x8fe05c, hot: 0xff7a5a, ice: 0xaee6ff,
} as const;
const ROUTE = [Y.orange, Y.green, Y.pink, Y.blue, Y.yellow, Y.violet] as const;
export const GYM_H = 12;
/** Top of the cardio deck, the catwalk and the climbers' top-out deck; top of the pool deck; top of the ring. */
export const DECK_Y = 3.4, POOL_Y = 1, RING_Y = 1;
/** The ring's steps and the gap in its ropes are this far right of the lift's centre line. */
export const RING_IN = 2;
/** Places a walk from the lift must reach without jumping (name, local x, z and the height stood at), for the tests. */
export const GYM_ROUTES: readonly (readonly [string, number, number, number])[] = [
  ['weights floor', -26, 8.6, 0], ['stretching mats', -19, 18.2, 0.06], ['juice bar stools', -11, 6.4, 0], ['behind the bar', -10, 2.4, 0], ['ring canvas', 0, 22.5, RING_Y], ['running track', 10.1, 20, 0],
  ['half-court', 24, 12, 0], ['top of the bleachers', 22, 0.9, 1.2], ['towel corridor', 20, 27, 0], ['pool deck', 15, 32, POOL_Y], ['in the pool', 24, 40, 0], ['diving platform', 24.3, 48.6, 4], ['end of the diving board', 24.3, 44, 4.02],
  ['sauna', 33.6, 47.6, POOL_Y], ['cardio deck', 0, 45, DECK_Y], ['climbers top-out deck', -32, 47, DECK_Y], ['boulder top', -26.5, 48.6, DECK_Y], ['locker room', 0, 41.8, 0], ['showers', -8, 47.4, 0],
  ['punch bags', -13.4, 32, 0], ['crash mat under the wall', -32, 35, 0.3], ['gymnastics floor', -26, 33, 0.1],
];
/** Jumping country: the boulder's ledges, bottom to top (local x, z, height). */
export const GYM_LEDGES: readonly (readonly [number, number, number])[] = [[-26.5, 45.2, 1.2], [-26.5, 46.6, 2.3], [-26.5, 48.6, DECK_Y]];

// --- Iron ---------------------------------------------------------------------------------------------------------

/** A weight plate on a bar that runs along x or z: a disc seen edge on. */
const plate = (axis: 'x' | 'z', x: number, y: number, z: number, dia: number, c: number, t = 0.07, extra: Partial<Block> = G): Block =>
  axis === 'x' ? P(x, y - dia / 2, z, t, dia, dia, c, { shape: 'sphere', ...extra }) : P(x, y - dia / 2, z, dia, dia, t, c, { shape: 'sphere', ...extra });

/** A barbell along x centred on (x, z), bar axis at height y, with `n` plates a side. Trim: it rests on something. */
function barbell(x: number, y: number, z: number, n: number, len = 2.1, dia = 0.44, colors: readonly number[] = [Y.red, Y.blue, Y.yellow, Y.green]): Block[] {
  const o = [P(x, y - 0.025, z, len, 0.05, 0.05, Y.chrome, { shape: 'round', ghost: true })];
  for (const s of [-1, 1]) {
    for (let i = 0; i < n; i++) o.push(plate('x', x + s * (len / 2 - 0.32 + i * 0.085), y, z, dia - i * 0.05, colors[i % colors.length]!));
    o.push(P(x + s * (len / 2 - 0.4), y - 0.05, z, 0.05, 0.1, 0.1, Y.chrome, G));
  }
  return o;
}

/** A dumbbell lying along z. */
const dumbbell = (x: number, y: number, z: number, s: number, c: number = Y.iron): Block[] => [
  P(x, y + s * 0.04, z, 0.035, 0.035, 0.34, Y.chrome, G), P(x, y, z - 0.13, s * 0.16, s * 0.16, 0.1, c, { shape: 'round', ghost: true }), P(x, y, z + 0.13, s * 0.16, s * 0.16, 0.1, c, { shape: 'round', ghost: true }),
];

/** A bench press facing +z (head at -z): padded bench (top 0.5), uprights, a loaded bar on the hooks. */
function benchPress(x: number, z: number, q: Q, plates: number): Block[] {
  return place([
    P(0, 0.32, 0.15, 0.36, 0.18, 1.5, Y.pad, { shape: 'round' }), P(0, 0, -0.4, 0.5, 0.32, 0.1, Y.iron), P(0, 0, 0.75, 0.3, 0.32, 0.1, Y.iron),
    P(-0.6, 0, -0.55, 0.09, 1.25, 0.09, Y.iron), P(0.6, 0, -0.55, 0.09, 1.25, 0.09, Y.iron), P(0, 0, -0.55, 1.3, 0.06, 0.4, Y.iron, G),
    P(-0.6, 1.02, -0.48, 0.1, 0.05, 0.16, Y.orange, G), P(0.6, 1.02, -0.48, 0.1, 0.05, 0.16, Y.orange, G), ...barbell(0, 1.12, -0.46, plates),
  ], x, z, q);
}

/** A squat rack facing +z: four posts, safeties, a pull-up bar, and a bar racked at `barY`. Stand inside it. */
function squatRack(x: number, z: number, q: Q, barY: number, plates: number): Block[] {
  const o: Block[] = [P(0, 0, 0, 2.4, 0.05, 2.2, Y.rubberLight, G), P(0, 0.05, 0, 1.3, 0.012, 1.6, Y.woodDark, G)];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) o.push(P(sx * 0.72, 0, sz * 0.6 - 0.2, 0.1, 2.4, 0.1, sz < 0 ? Y.orange : Y.iron));
    o.push(P(sx * 0.72, 2.3, -0.2, 0.1, 0.1, 1.3, Y.iron, G), P(sx * 0.72, 0.62, -0.2, 0.08, 0.06, 1.2, Y.chrome, G));
    for (let k = 0; k < 6; k++) o.push(P(sx * 0.72, 0.5 + k * 0.3, -0.745, 0.06, 0.04, 0.012, Y.iron, G));
  }
  o.push(P(0, 2.34, -0.8, 1.54, 0.06, 0.06, Y.chrome, { shape: 'round', ghost: true }), ...barbell(0, barY, -0.72, plates, 2.2));
  return place(o, x, z, q);
}

/** A two-tier dumbbell rack along the wall, facing q, `w` long: the bells get bigger down the line. */
function dumbbellRack(x: number, z: number, q: Q, w: number): Block[] {
  const o = [P(-w / 2 + 0.05, 0, 0, 0.08, 1.0, 0.6, Y.iron), P(w / 2 - 0.05, 0, 0, 0.08, 1.0, 0.6, Y.iron), P(0, 0.36, 0.05, w, 0.06, 0.5, Y.iron), P(0, 0.82, -0.08, w, 0.06, 0.44, Y.iron), P(0, 0, 0, w - 0.2, 0.3, 0.3, Y.iron, G)];
  const n = Math.floor((w - 0.3) / 0.34);
  for (let i = 0; i < n; i++) {
    const t = -w / 2 + 0.3 + i * 0.34, s = 0.8 + (i / n) * 1.1;
    o.push(...dumbbell(t, 0.42, 0.05, s, i % 5 === 4 ? Y.orange : Y.iron), ...dumbbell(t, 0.88, -0.08, s * 0.8, i % 4 === 1 ? Y.orange : Y.iron));
  }
  return place(o, x, z, q);
}

/** A treadmill: the runner faces +z (before turning) on a belt 0.22 above y0. */
function treadmill(x: number, z: number, q: Q, y0: number, screen: number): Block[] {
  return place([
    P(0, 0, 0, 0.86, 0.2, 1.9, Y.iron), P(0, 0.2, -0.05, 0.6, 0.02, 1.6, Y.rubberLight), P(0, 0.2, -0.05, 0.05, 0.024, 1.5, Y.chrome, G),
    P(-0.38, 0.2, 0.8, 0.08, 1.2, 0.1, Y.chrome, G), P(0.38, 0.2, 0.8, 0.08, 1.2, 0.1, Y.chrome, G), P(-0.38, 1.05, 0.35, 0.06, 0.06, 0.9, Y.orange, G), P(0.38, 1.05, 0.35, 0.06, 0.06, 0.9, Y.orange, G),
    P(0, 1.3, 0.85, 0.8, 0.5, 0.12, Y.iron, G), P(0, 1.36, 0.785, 0.6, 0.36, 0.012, screen, LIT), P(0, 0.06, 0.96, 0.8, 0.1, 0.02, Y.orange, LIT),
  ], x, z, q, y0);
}

/** An exercise bike: the rider faces +z; saddle top 0.95 above y0. */
function bike(x: number, z: number, q: Q, y0: number, screen: number): Block[] {
  return place([
    P(0, 0, 0, 0.5, 0.08, 1.2, Y.iron), P(0, 0.08, 0.3, 0.1, 0.62, 0.62, Y.orange, { shape: 'sphere', ghost: true }), P(0, 0.08, 0.3, 0.14, 0.5, 0.5, Y.iron, { shape: 'sphere', ghost: true }),
    P(0, 0.08, -0.3, 0.09, 0.8, 0.09, Y.chrome), P(0, 0.85, -0.3, 0.26, 0.1, 0.36, Y.iron, { shape: 'round' }), P(0, 0.4, 0, 0.07, 0.07, 0.7, Y.chrome, G),
    P(0, 0.5, 0.45, 0.08, 0.75, 0.08, Y.chrome, G), P(0, 1.2, 0.45, 0.5, 0.05, 0.05, Y.iron, { shape: 'round', ghost: true }), P(0, 1.25, 0.5, 0.26, 0.2, 0.04, Y.iron, G), P(0, 1.27, 0.476, 0.2, 0.15, 0.012, screen, LIT),
    P(-0.16, 0.2, 0.02, 0.14, 0.04, 0.08, Y.iron, G), P(0.16, 0.42, 0.1, 0.14, 0.04, 0.08, Y.iron, G),
  ], x, z, q, y0);
}

/** A rowing machine: rail along z, sliding seat (top 0.36), fan wheel at +z. */
function rower(x: number, z: number, q: Q, y0: number): Block[] {
  return place([
    P(0, 0.14, -0.1, 0.12, 0.1, 2.0, Y.chrome), P(0, 0, -1.0, 0.5, 0.14, 0.08, Y.iron, G), P(0, 0, 0.9, 0.6, 0.14, 0.1, Y.iron, G), P(0, 0.24, -0.4, 0.34, 0.12, 0.3, Y.iron, { shape: 'round' }),
    P(0, 0.1, 1.0, 0.16, 0.7, 0.7, Y.iron, { shape: 'sphere', ghost: true }), P(0, 0.2, 1.0, 0.2, 0.5, 0.5, Y.orange, { shape: 'sphere', ghost: true }), P(0, 0.75, 0.75, 0.2, 0.16, 0.04, Y.orange, LIT), P(0, 0.5, 0.45, 0.5, 0.04, 0.04, Y.iron, G),
  ], x, z, q, y0);
}

/** A heavy bag hung at (x, z) from `top`: you bump into the bag, not the chain. */
const heavyBag = (x: number, z: number, top: number, c: number): Block[] => [
  P(x, 2.05, z, 0.03, top - 2.05, 0.03, Y.chrome, G), P(x, 0.75, z, 0.5, 1.3, 0.5, c, { shape: 'cyl' }), P(x, 1.9, z, 0.52, 0.08, 0.52, Y.iron, { shape: 'cyl', ghost: true }), P(x, 1.2, z, 0.52, 0.12, 0.52, Y.white, { shape: 'cyl', ghost: true }),
];

/** A round stool with a padded top (0.75). */
const barStool = (x: number, z: number, c: number): Block[] => [P(x, 0, z, 0.36, 0.03, 0.36, Y.iron, { shape: 'cyl', ghost: true }), P(x, 0, z, 0.06, 0.67, 0.06, Y.chrome, G), P(x, 0.67, z, 0.4, 0.08, 0.4, c, { shape: 'cyl' })];

/** A sun lounger along z (head at +z) standing on y0. */
const lounger = (x: number, z: number, y0: number, c: number): Block[] => [P(x, y0 + 0.22, z - 0.2, 0.7, 0.1, 1.5, c, { shape: 'round' }), P(x, y0 + 0.3, z + 0.75, 0.7, 0.36, 0.14, c, { shape: 'round', ghost: true }), P(x, y0, z - 0.7, 0.6, 0.22, 0.06, Y.chrome, G), P(x, y0, z + 0.4, 0.6, 0.22, 0.06, Y.chrome, G)];

/** A rolled towel. */
const towel = (x: number, y: number, z: number, c: number): Block => P(x, y, z, 0.34, 0.16, 0.16, c, { shape: 'round', ghost: true });

/** A poster on the wall plane through (x, z) facing q: a field of colour and a pictogram of little bars. */
function poster(x: number, y0: number, z: number, q: Q, w: number, h: number, bg: number, fig: readonly (readonly [number, number, number, number, number, Block['shape']?])[]): Block[] {
  const o = [P(0, 0, 0.02, w + 0.1, h + 0.1, 0.04, Y.iron, G), P(0, 0.05, 0.045, w, h, 0.012, bg, G)];
  for (const [fx, fy, fw, fh, c, shape] of fig) o.push(P(fx, 0.05 + fy, 0.056, fw, fh, 0.012, c, { shape: shape ?? 'box', ghost: true }));
  return place(o, x, z, q, y0);
}

export function floor02(kit: FloorKit): FloorContent {
  const H = GYM_H, rng: Rng = kit.rng;
  const b: Block[] = kit.shell({ height: H, columns: [[-21, 12.5], [-20.5, 25], [12, 12.5], [12, 25]], wall: Y.wall, floorColor: Y.floor });
  const add = (...list: Block[][]): void => { for (const l of list) for (const p of l) b.push(p); };
  const spawns: FloorSpawn[] = [], pickups: FloorPickup[] = [];
  const paint = (x0: number, x1: number, z0: number, z1: number, c: number, y = 0.012, extra: Partial<Block> = G): void => { b.push(P((x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, 0.008, z1 - z0, c, { ...extra })); };
  /** A painted ring on the floor: a disc with a slightly smaller disc of the floor's colour on top. */
  const ring = (x: number, z: number, dia: number, c: number, inner: number, y: number, t = 0.16): void => { b.push(P(x, y, z, dia, 0.008, dia, c, { shape: 'cyl', ghost: true }), P(x, y + 0.004, z, dia - t * 2, 0.008, dia - t * 2, inner, { shape: 'cyl', ghost: true })); };

  // === The running track, and the ring in the middle of it ==========================================================
  const T = { x0: -11.4, x1: 11.4, z0: 12.6, z1: 35.4, w: 2.6 } as const;
  paint(T.x0, T.x1, T.z0, T.z0 + T.w, Y.track); paint(T.x0, T.x1, T.z1 - T.w, T.z1, Y.track); paint(T.x0, T.x0 + T.w, T.z0 + T.w, T.z1 - T.w, Y.track); paint(T.x1 - T.w, T.x1, T.z0 + T.w, T.z1 - T.w, Y.track);
  for (const k of [0, 1.3, 2.6]) {
    const x0 = T.x0 + k, x1 = T.x1 - k, z0 = T.z0 + k, z1 = T.z1 - k, t = 0.07;
    paint(x0, x1, z0 - t / 2, z0 + t / 2, Y.white, 0.016); paint(x0, x1, z1 - t / 2, z1 + t / 2, Y.white, 0.016); paint(x0 - t / 2, x0 + t / 2, z0, z1, Y.white, 0.016); paint(x1 - t / 2, x1 + t / 2, z0, z1, Y.white, 0.016);
  }
  paint(-0.2, 0.2, T.z0, T.z0 + T.w, Y.white, 0.018); for (let i = 0; i < 6; i++) paint(0.3 + (i % 2) * 0.22, 0.52 + (i % 2) * 0.22, T.z0 + 0.1 + i * 0.42, T.z0 + 0.5 + i * 0.42, Y.white, 0.018);
  pickups.push({ kind: 'item', id: 'turbo', x: 10.1, z: 30 });

  const RX = 0, RZ = 24, RS = 9;
  add([P(RX, 0, RZ, RS, RING_Y, RS, 0x2c3040), P(RX, RING_Y, RZ, RS - 0.5, 0.012, RS - 0.5, Y.canvas, G), P(RX, RING_Y - 0.26, RZ, RS + 0.04, 0.2, RS + 0.04, Y.orange, G), P(RX, 0.1, RZ, RS + 0.04, 0.1, RS + 0.04, Y.iron, G)]);
  ring(RX, RZ, 3.2, Y.orange, Y.canvas, RING_Y + 0.014, 0.2); b.push(P(RX, RING_Y + 0.02, RZ, 1.2, 0.008, 0.3, Y.orange, G), P(RX, RING_Y + 0.02, RZ, 0.3, 0.008, 1.2, Y.orange, G));
  const RP = RS / 2 - 0.45;
  ([[-1, -1, Y.red], [1, 1, Y.blue], [-1, 1, Y.white], [1, -1, Y.white]] as const).forEach(([sx, sz, c]) => add([P(RX + sx * RP, RING_Y, RZ + sz * RP, 0.22, 1.5, 0.22, Y.iron), P(RX + sx * (RP - 0.08), RING_Y + 0.25, RZ + sz * (RP - 0.08), 0.34, 1.2, 0.34, c, { shape: 'round', ghost: true })]));
  for (const y of [RING_Y + 0.5, RING_Y + 0.9, RING_Y + 1.3]) {
    const c = y < RING_Y + 0.6 ? Y.red : y < RING_Y + 1 ? Y.white : Y.blue, L = RP * 2 - 0.2;
    b.push(P(RX, y, RZ + RP, L, 0.07, 0.07, c, { shape: 'round' }), P(RX - RP, y, RZ, 0.07, 0.07, L, c, { shape: 'round' }), P(RX + RP, y, RZ, 0.07, 0.07, L, c, { shape: 'round' }));
    // The south side is unhooked right of the middle: that is the way in, at the top of the steps. (Off the lift's
    // centre line on purpose: somebody who walks straight out of the lift meets the apron, not the stairs.)
    b.push(P(RX + (RING_IN - 1.25 - RP) / 2, y, RZ - RP, RING_IN - 1.25 + RP - 0.1, 0.07, 0.07, c, { shape: 'round' }), P(RX + (RING_IN + 1.25 + RP) / 2, y, RZ - RP, RP - RING_IN - 1.25 - 0.1, 0.07, 0.07, c, { shape: 'round' }));
  }
  for (const s of [-1, 1]) b.push(P(RX + RING_IN + s * 1.25, RING_Y, RZ - RP, 0.12, 1.45, 0.12, Y.chrome));
  add(stairs(RX + RING_IN, RZ - RS / 2 - 2, 0, RING_Y, 2.2, 0, 0x4a4e5c));
  // Corner stools, a bucket, the bell, the judges' table.
  add([P(RX - RP + 0.7, RING_Y, RZ - RP + 0.7, 0.4, 0.5, 0.4, Y.red, { shape: 'cyl' }), P(RX + RP - 0.7, RING_Y, RZ + RP - 0.7, 0.4, 0.5, 0.4, Y.blue, { shape: 'cyl' }), P(RX + RP - 0.6, RING_Y, RZ + RP - 1.4, 0.3, 0.3, 0.3, Y.chrome, { shape: 'cyl' }), towel(RX - RP + 0.5, RING_Y + 1.36, RZ - RP + 0.2, Y.white)]);
  add([P(-6.3, 0, 24, 0.9, 0.75, 3, Y.woodDark), P(-6.3, 0.75, 24, 1.0, 0.05, 3.1, Y.iron, G), P(-6.3, 0.8, 23, 0.3, 0.22, 0.3, Y.gold, { shape: 'dome', ghost: true, glow: true }), P(-6.3, 0.8, 23.4, 0.05, 0.05, 0.3, Y.woodDark, G)]);
  for (const [z, n] of [[24, 9], [25, 2]] as const) add(place(digits(n, 0.3, Y.orange, LIT), -5.82, z, 1, 0.26), [P(-5.84, 0.2, z, 0.02, 0.42, 0.5, Y.iron, G)]);
  // The lighting truss over the ring, with a four-sided round clock hanging in the middle.
  const TY = 7.4;
  for (const s of [-1, 1]) add([P(RX, TY, RZ + s * 3.6, 7.6, 0.3, 0.3, Y.iron, { ghost: true, detail: true }), P(RX + s * 3.6, TY, RZ, 0.3, 0.3, 7.6, Y.iron, { ghost: true, detail: true }), P(RX, TY + 0.3, RZ + s * 3.6, 7.6, 0.05, 0.05, Y.orange, LIT), P(RX + s * 3.6, TY + 0.3, RZ, 0.05, 0.05, 7.6, Y.orange, LIT)]);
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    add([P(RX + sx * 3.6, TY + 0.3, RZ + sz * 3.6, 0.06, H - TY - 0.3, 0.06, Y.iron, G), P(RX + sx * 2.4, TY - 0.5, RZ + sz * 2.4, 0.8, 0.5, 0.8, Y.iron, { shape: 'cone', ghost: true }), P(RX + sx * 2.4, TY - 0.56, RZ + sz * 2.4, 0.66, 0.07, 0.66, BK.lamp, { shape: 'cyl', ghost: true, glow: true, detail: true })]);
    add([P(RX + sx * 2.4, TY - 0.06, RZ + sz * 2.4, 0.06, 0.1, 0.06, Y.iron, G), P(RX + sx * 3, TY, RZ + sz * 3, 1.3, 0.06, 0.06, Y.iron, G), P(RX + sx * 3, TY, RZ + sz * 3, 0.06, 0.06, 1.3, Y.iron, G)]);
  }
  add([P(RX, 5.6, RZ, 1.7, 1.2, 1.7, Y.iron, { ghost: true, detail: true }), P(RX, 6.8, RZ, 0.06, H - 6.8, 0.06, Y.iron, G), P(RX, 5.5, RZ, 1.8, 0.1, 1.8, Y.orange, LIT)]);
  for (const q of [0, 1, 2, 3] as const) add(place(digits(3, 0.8, Y.orange, { ghost: true, glow: true, detail: true }), RX + [0, 0.86, 0, -0.86][q]!, RZ + [0.86, 0, -0.86, 0][q]!, q, 5.8));
  // The bout: a lanky visitor against a local, a machine keeping count, somebody's corner shouting.
  spawns.push({ kind: 'alien', variant: 1, x: RX - 0.9, z: RZ + 0.3, y: RING_Y, pose: 'fly', yaw: Math.PI / 2, color: 0x5fb7e6 }, { kind: 'human', variant: 7, x: RX + 0.9, z: RZ + 0.1, y: RING_Y, pose: 'fly', yaw: -Math.PI / 2, color: Y.red });
  spawns.push({ kind: 'robot', variant: 1, x: RX + 0.2, z: RZ + 2.4, y: RING_Y, pose: 'wave', yaw: Math.PI, color: 0xe8e2d4 }, { kind: 'human', variant: 4, x: -7.3, z: 22.6, pose: 'wave', yaw: Math.PI / 2, color: Y.pink }, { kind: 'alien', variant: 2, x: 5.3, z: 25.5, pose: 'panic', yaw: -Math.PI / 2, color: 0xf2a23c });

  // === South-west: the weights floor ==================================================================================
  paint(-34.6, -15.6, 1.4, 22.8, Y.rubber); for (const z of [1.4, 22.7]) paint(-34.6, -15.6, z, z + 0.12, Y.orange, 0.016, LIT); paint(-15.72, -15.6, 9.6, 22.8, Y.orange, 0.016, LIT);
  for (let x = -32; x < -16; x += 2.4) paint(x, x + 0.04, 1.5, 22.7, Y.rubberLight, 0.016);
  // Mirrors along the west wall with the dumbbell racks in front of them.
  for (const [z, len] of [[7, 9.4], [17.6, 8.6]] as const) {
    add([P(-34.9, 0.35, z, 0.06, 2.5, len, Y.mirror, G), P(-34.92, 0.3, z, 0.06, 2.6, len + 0.1, Y.chrome, G)]);
    for (let t = -len / 2 + 0.8; t < len / 2; t += 2.35) b.push(P(-34.86, 0.5, z + t, 0.012, 2.2, 0.16, Y.glint, G), P(-34.86, 0.5, z + t + 0.3, 0.012, 2.2, 0.05, Y.glint, G), P(-34.86, 0.35, z + t + 1.2, 0.012, 2.5, 0.03, Y.chrome, G));
    add(dumbbellRack(-34.3, z, 1, len - 1.6));
  }
  // Benches, racks and the lifting platform.
  ([[-30, 3], [-26.6, 2], [-23.2, 4]] as const).forEach(([x, n]) => add(benchPress(x, 5.6, 0, n)));
  add(squatRack(-30, 12, 0, 1.5, 3), squatRack(-26.4, 12, 0, 1.25, 2), squatRack(-23, 12, 0, 2.08, 1));
  add([P(-28.5, 0, 18, 3.6, 0.1, 2.6, Y.woodDark), P(-28.5, 0.1, 18, 1.5, 0.012, 2.5, Y.maple, G), P(-28.5, 0.1, 17.2, 2.9, 0.05, 0.05, Y.chrome, { shape: 'round' })]);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.push(plate('x', -28.5 + s * (1.05 + i * 0.14), 1.2 - i * 0.14, 17.2, 1.2 - i * 0.14, [Y.red, Y.iron, Y.yellow, Y.blue][i]!, 0.12, {}));
  add(place(digits(1000, 0.2, Y.white, G), -27.1, 17.2, 1, 0.5), [P(-30.6, 0, 19.4, 0.4, 0.8, 0.4, Y.iron, { shape: 'cyl' }), P(-30.6, 0.8, 19.4, 0.36, 0.06, 0.36, Y.white, { shape: 'cyl', ghost: true })]);
  pickups.push({ kind: 'item', id: 'bulk', x: -28.5, z: 18.4, y: 0.1 });
  // Cable tower, plate trees, kettlebells, a medicine-ball rack.
  add([P(-17.2, 0, 8, 1.0, 2.6, 0.5, Y.iron), P(-17.2, 0.2, 8.26, 0.5, 1.6, 0.03, Y.chrome, G), P(-17.2, 2.6, 8.6, 0.1, 0.1, 1.6, Y.iron, G), P(-17.2, 1.3, 9.3, 0.02, 1.3, 0.02, Y.iron, G), P(-17.2, 1.24, 9.3, 0.5, 0.05, 0.05, Y.orange, { shape: 'round', ghost: true }), P(-17.2, 0, 9.3, 0.5, 0.45, 1, Y.pad, { shape: 'round' })]);
  for (let k = 0; k < 7; k++) b.push(P(-17.2, 0.25 + k * 0.2, 8.275, 0.42, 0.14, 0.03, k === 2 ? Y.orange : Y.iron, G));
  for (const [x, z] of [[-17, 3.6], [-19.6, 3.6]] as const) {
    add([P(x, 0, z, 0.8, 0.08, 0.8, Y.iron, G), P(x, 0, z, 0.1, 1.5, 0.1, Y.chrome)]);
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) b.push(plate('x', x + s * (0.12 + k * 0.06), 0.9 + (k % 2) * 0.5, z, 0.44 - k * 0.06, [Y.red, Y.blue, Y.green][k]!));
  }
  for (let i = 0; i < 7; i++) { const s = 0.2 + i * 0.03, x = -24.6 + i * 0.5; add([P(x, 0, 21.9, s, s, s, i % 3 ? Y.iron : Y.orange, { shape: 'sphere' }), P(x, s * 0.8, 21.9, s * 0.6, s * 0.5, 0.05, Y.iron, G)]); }
  add([P(-32.8, 0, 22.2, 2.2, 1.3, 0.5, Y.iron), P(-32.8, 0.45, 22.2, 2.3, 0.05, 0.6, Y.chrome, G), P(-32.8, 0.95, 22.2, 2.3, 0.05, 0.6, Y.chrome, G)]);
  for (let i = 0; i < 5; i++) b.push(P(-33.6 + i * 0.42, 1.3, 22.2, 0.36, 0.36, 0.36, ROUTE[i]!, { shape: 'sphere', ghost: true }));
  // Mats, with somebody folded up on one and exercise balls nobody uses.
  ([[-19.4, 15.6, Y.violet], [-17.4, 18.2, Y.green], [-19.6, 20.6, Y.pink]] as const).forEach(([x, z, c]) => add([P(x, 0, z, 1.9, 0.06, 0.8, c, { shape: 'round' })]));
  add([P(-16.6, 0, 21.4, 0.7, 0.7, 0.7, Y.blue, { shape: 'sphere' }), P(-16.5, 0, 15.4, 0.6, 0.6, 0.6, Y.orange, { shape: 'sphere' })]);
  // South wall: a drinking fountain, a fan, and posters that are trying to help.
  add([P(-33, 0, 0.5, 0.5, 0.95, 0.5, Y.chrome), P(-33, 0.95, 0.5, 0.44, 0.03, 0.44, Y.iron, G), P(-33, 0.98, 0.4, 0.04, 0.16, 0.04, Y.chrome, G)]);
  add([P(-16.8, 0, 2.2, 0.6, 0.06, 0.4, Y.iron, G), P(-16.8, 0, 2.2, 0.08, 0.9, 0.08, Y.iron), P(-16.8, 0.6, 2.2, 1.1, 1.1, 0.24, Y.iron, { shape: 'sphere', ghost: true }), P(-16.8, 0.7, 2.3, 0.9, 0.9, 0.1, Y.chrome, { shape: 'sphere', ghost: true }), P(-16.8, 1.05, 2.36, 0.2, 0.2, 0.06, Y.orange, { shape: 'sphere', ghost: true })]);
  add(poster(-27.4, 1.5, 0.07, 0, 1.6, 2.1, Y.orangeDeep, [[0, 1.6, 1.2, 0.08, Y.white], [0, 0.9, 0.5, 0.7, Y.white, 'sphere'], [-0.16, 1.5, 0.08, 0.3, Y.white], [0.16, 1.5, 0.08, 0.3, Y.white], [0.1, 1.3, 0.08, 0.08, Y.iron, 'sphere'], [-0.1, 1.3, 0.08, 0.08, Y.iron, 'sphere'], [0, 0.4, 0.9, 0.1, Y.white], [0, 0.2, 0.6, 0.1, Y.white]]));
  add(poster(-24.6, 1.5, 0.07, 0, 1.6, 2.1, Y.blue, [[-0.3, 0.3, 0.2, 0.4, Y.white], [-0.05, 0.3, 0.2, 0.8, Y.white], [0.2, 0.3, 0.2, 1.3, Y.yellow], [0.2, 1.65, 0.36, 0.2, Y.yellow, 'cone']]));
  add(poster(-22.2, 1.5, 0.07, 0, 1.4, 2.1, 0x2f3340, [[0, 0.9, 0.9, 0.9, Y.yellow, 'sphere'], [-0.18, 1.45, 0.1, 0.14, Y.iron, 'sphere'], [0.18, 1.45, 0.1, 0.14, Y.iron, 'sphere'], [0, 1.15, 0.5, 0.06, Y.iron], [0, 0.4, 1.0, 0.1, Y.white]]));
  // Who is lifting.
  spawns.push({ kind: 'human', variant: 8, x: -30, z: 6.1, y: 0.5, pose: 'sit', yaw: 0, color: Y.orange }, { kind: 'alien', variant: 0, x: -30, z: 4.5, pose: 'idle', yaw: 0, color: 0x9fe07a }, { kind: 'alien', variant: 1, x: -23, z: 11.6, y: 0.06, pose: 'panic', yaw: 0, color: 0xc78bff });
  spawns.push({ kind: 'human', variant: 7, x: -26.4, z: 11.6, y: 0.06, pose: 'cower', yaw: 0, color: 0x3a3f55 }, { kind: 'alien', variant: 2, x: -28.5, z: 18.1, y: 0.1, pose: 'cower', yaw: Math.PI, color: 0x6fd6c4 }, { kind: 'alien', variant: 0, x: -19.4, z: 15.6, y: 0.06, pose: 'cower', yaw: Math.PI / 2, color: 0xf0a0c8 });
  spawns.push({ kind: 'human', variant: 4, x: -17.4, z: 18.2, y: 0.06, pose: 'sit', yaw: -Math.PI / 2, color: Y.violet }, { kind: 'human', variant: 0, x: -21, z: 8, color: Y.red });
  add(ceilingLamp(-28, 8, H, 6.4, BK.lamp, 2), ceilingLamp(-28, 17, H, 6.4, BK.lamp, 2), ceilingLamp(-19, 12.5, H, 6.4, BK.lamp, 2));

  // === The juice bar, left of the lift ================================================================================
  paint(-15.4, -6.6, 1.2, 10.4, 0x4a3a34); paint(-15, -7, 4.8, 10, 0x5c4840, 0.016);
  // Back bar on the lift wall: shelves of bottles, blenders, a lit picture of a very tall drink.
  add([P(-11, 0, 0.55, 7.4, 0.95, 0.7, Y.woodDark), P(-11, 0.95, 0.55, 7.5, 0.05, 0.8, Y.maple), P(-11, 1.5, 0.3, 7.4, 0.05, 0.36, Y.maple, G), P(-11, 2.05, 0.3, 7.4, 0.05, 0.36, Y.maple, G), P(-11, 1.0, 0.1, 7.4, 1.7, 0.06, 0x3a2c28, G)]);
  for (const y of [1.55, 2.1]) for (let x = -14.5; x < -7.6; x += rng.range(0.22, 0.4)) { const h = rng.range(0.2, 0.38); b.push(P(x, y, 0.3, 0.13, h, 0.13, rng.pick([Y.juice, Y.orange, Y.pink, Y.yellow, Y.violet, Y.red]), { shape: 'cyl', ghost: true, glow: rng.next() < 0.7 })); }
  for (const x of [-13.6, -12.6, -9.2]) add([P(x, 1.0, 0.55, 0.24, 0.14, 0.24, Y.iron, G), P(x, 1.14, 0.55, 0.2, 0.34, 0.2, rng.pick([Y.juice, Y.orange, Y.pink]), { shape: 'cyl', ghost: true, glow: true }), P(x, 1.48, 0.55, 0.22, 0.05, 0.22, Y.iron, { shape: 'cyl', ghost: true })]);
  add([P(-10.6, 1.0, 0.6, 0.6, 0.3, 0.4, Y.woodDark, G)]); for (let i = 0; i < 6; i++) b.push(P(-10.8 + (i % 3) * 0.2, 1.3 + Math.floor(i / 3) * 0.14, 0.6 + (i % 2) * 0.1, 0.18, 0.18, 0.18, [Y.orange, Y.green, Y.yellow][i % 3]!, { shape: 'sphere', ghost: true }));
  add([P(-11, 2.9, 0.1, 2.2, 2.3, 0.08, Y.iron, G), P(-11, 3.15, 0.15, 0.7, 1.4, 0.03, Y.juice, { ghost: true, glow: true, detail: true }), P(-11, 4.55, 0.15, 0.9, 0.08, 0.03, Y.white, LIT), P(-10.72, 4.5, 0.16, 0.06, 0.6, 0.03, Y.pink, LIT), P(-10.6, 4.95, 0.17, 0.5, 0.3, 0.03, Y.orange, { shape: 'sphere', ghost: true, glow: true }), P(-11.9, 3.2, 0.15, 0.08, 0.08, 0.03, Y.white, LIT), P(-10.1, 3.9, 0.15, 0.08, 0.08, 0.03, Y.white, LIT)]);
  // The counter, with a return at the west end; stools along the front; an awning on rods.
  add([P(-11, 0, 4.2, 7, 1.0, 0.8, Y.woodDark), P(-11, 1.0, 4.2, 7.2, 0.07, 1.0, Y.maple), P(-14.1, 0, 2.7, 0.8, 1.0, 2.2, Y.woodDark), P(-14.1, 1.0, 2.7, 1.0, 0.07, 2.4, Y.maple), P(-11, 0.86, 4.606, 6.8, 0.05, 0.012, Y.orange, LIT), P(-11, 0.08, 4.62, 6.6, 0.06, 0.06, Y.chrome, G)]);
  for (let x = -14; x <= -8; x += 1.5) b.push(P(x, 0.14, 4.606, 0.03, 0.7, 0.012, 0x7a5230, G));
  for (const x of [-13.5, -12, -10.5, -9, -7.9]) add(barStool(x, 5.3, Y.orange));
  for (const [x, c] of [[-13, Y.juice], [-11.4, Y.orange], [-9.6, Y.pink], [-8.2, Y.yellow]] as const) add([P(x, 1.07, 4.3, 0.12, 0.24, 0.12, c, { shape: 'cyl', ghost: true, glow: true }), P(x + 0.03, 1.2, 4.3, 0.02, 0.2, 0.02, Y.white, G)]);
  add([P(-12.2, 1.07, 4.05, 0.4, 0.1, 0.4, Y.woodDark, { shape: 'cyl', ghost: true }), P(-12.3, 1.17, 4.05, 0.16, 0.16, 0.16, Y.orange, { shape: 'sphere', ghost: true }), P(-12.1, 1.17, 4.1, 0.16, 0.16, 0.16, Y.green, { shape: 'sphere', ghost: true }), P(-12.2, 1.28, 4, 0.16, 0.16, 0.16, Y.yellow, { shape: 'sphere', ghost: true }), P(-8.9, 1.07, 4.05, 0.3, 0.36, 0.3, Y.chrome, G), P(-8.9, 1.43, 4.05, 0.2, 0.2, 0.2, Y.iron, { shape: 'cone', ghost: true })]);
  for (let i = 0; i < 6; i++) b.push(P(-13.9 + i * 1.16, 2.9, 4.4, 1.16, 0.12, 2.6, i % 2 ? Y.white : Y.orange, { shape: 'round', ghost: true }));
  for (const x of [-14.3, -7.7]) b.push(P(x, 2.96, 4.4, 0.04, H - 2.96, 0.04, Y.iron, G), P(x, 2.96, 3.3, 0.04, 0.04, 0.04, Y.iron, G));
  add(lightStrip('x', -11, 3.6, 6, 2.82, BK.lamp));
  // Two tables out front.
  for (const [x, z] of [[-12.6, 8.2], [-8.6, 8.4]] as const) add([P(x, 0, z, 0.1, 0.72, 0.1, Y.chrome), P(x, 0.72, z, 1.0, 0.05, 1.0, Y.maple, { shape: 'cyl' }), P(x, 0, z, 0.5, 0.03, 0.5, Y.iron, { shape: 'cyl', ghost: true }), P(x + 0.1, 0.77, z, 0.11, 0.22, 0.11, Y.juice, { shape: 'cyl', ghost: true, glow: true }), ...barStool(x - 0.9, z, Y.woodDark), ...barStool(x + 0.9, z + 0.1, Y.woodDark)]);
  spawns.push({ kind: 'human', variant: 3, x: -10.4, z: 2.6, pose: 'talk', yaw: 0, color: Y.white }, { kind: 'human', variant: 0, x: -12, z: 5.3, y: 0.75, pose: 'sit', yaw: Math.PI, color: Y.blue }, { kind: 'alien', variant: 2, x: -9, z: 5.3, y: 0.75, pose: 'sit', yaw: Math.PI, color: 0xff9e4a }, { kind: 'alien', variant: 0, x: -9.5, z: 8.4, y: 0.75, pose: 'sit', yaw: Math.PI / 2, color: 0x8fd0ff });
  pickups.push({ kind: 'health', x: -14.2, z: 6.6 }, { kind: 'item', id: 'leaf', x: -7.6, z: 2.4 });

  // === West: punch bags, plyo boxes, a tyre ===========================================================================
  paint(-19.2, -12.2, 25.8, 38.6, Y.pad); paint(-19.2, -12.2, 25.7, 25.82, Y.orange, 0.016, LIT);
  for (const z of [26.6, 37.6]) b.push(P(-15.6, 0, z, 0.24, 3.4, 0.24, Y.iron), P(-15.6, 0, z, 0.8, 0.1, 0.8, Y.iron, G));
  add([P(-15.6, 3.4, 32.1, 0.26, 0.26, 11.4, Y.iron, { ghost: true, detail: true }), P(-15.6, 3.36, 32.1, 0.1, 0.04, 11, Y.orange, LIT)]);
  ([[28.8, Y.red], [31, 0x3a3f55], [33.2, Y.orangeDeep], [35.4, Y.blue]] as const).forEach(([z, c]) => add(heavyBag(-15.6, z, 3.4, c)));
  add([P(-18.4, 0, 27, 0.9, 0.4, 0.9, Y.wood), P(-18.4, 0, 28.3, 0.9, 0.6, 0.9, Y.woodDark), P(-18.4, 0, 29.6, 0.9, 0.8, 0.9, Y.wood)]);
  add(drum(-18, 0, 35.6, 1.7, 0.5, Y.iron), [P(-18, 0.5, 35.6, 0.9, 0.012, 0.9, 0x111116, { shape: 'cyl', ghost: true }), P(-13, 0, 27, 0.1, 0.9, 0.1, Y.woodDark, G), P(-13, 0.9, 27, 0.34, 0.2, 0.2, Y.iron, G)]);
  for (const x of [-13.4, -12.9]) for (let i = 0; i < 7; i++) b.push(P(x + (i % 2) * 0.16, 0, 36.9 - i * 0.5, 0.09, 0.09, 0.56, Y.iron, { shape: 'round', ghost: true }));
  b.push(P(-13.1, 0, 37.5, 0.5, 0.5, 0.3, Y.iron));
  spawns.push({ kind: 'human', variant: 7, x: -14.6, z: 31, pose: 'fly', yaw: -Math.PI / 2, color: 0x2a2a33 }, { kind: 'alien', variant: 1, x: -16.6, z: 33.2, pose: 'wave', yaw: Math.PI / 2, color: 0xe86f5a });

  // === North-west: gymnastics floor, the climbing wall, the boulder ====================================================
  // Sprung floor, trampoline (somebody is on the way down), beam, horse and rings.
  add([P(-26, 0, 33, 7, 0.1, 5, Y.blue), P(-26, 0.1, 33, 6.6, 0.012, 4.6, 0x4f82c4, G)]);
  add([P(-24.5, 0.38, 28, 3, 0.12, 3, Y.blue, { shape: 'round' }), P(-24.5, 0.5, 28, 2.5, 0.012, 2.5, Y.iron, G), P(-24.5, 0.512, 28, 0.6, 0.008, 0.08, Y.orange, G), P(-24.5, 0.512, 28, 0.08, 0.008, 0.6, Y.orange, G)]);
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) b.push(P(-24.5 + sx * 1.35, 0, 28 + sz * 1.35, 0.1, 0.4, 0.1, Y.chrome));
  spawns.push({ kind: 'alien', variant: 0, x: -24.5, z: 28, y: 2.1, pose: 'panic', yaw: Math.PI / 2, color: 0x9fe07a });
  add([P(-27, 1.0, 38.5, 5, 0.14, 0.14, Y.maple), P(-29, 0, 38.5, 0.1, 1.0, 0.5, Y.chrome), P(-25, 0, 38.5, 0.1, 1.0, 0.5, Y.chrome), P(-27, 0, 38.5, 6, 0.05, 1.6, 0x4f82c4, G)]);
  add([P(-22.6, 0.85, 40.6, 1.6, 0.4, 0.5, Y.woodDark, { shape: 'round' }), P(-22.6, 0, 40.6, 0.12, 0.85, 0.3, Y.chrome), P(-22.9, 1.25, 40.6, 0.05, 0.16, 0.3, Y.chrome, G), P(-22.3, 1.25, 40.6, 0.05, 0.16, 0.3, Y.chrome, G)]);
  for (const x of [-27.6, -24.4]) b.push(P(x, 0, 41.8, 0.16, 5.2, 0.16, Y.iron), P(x, 0, 41.8, 0.6, 0.08, 1.4, Y.iron, G));
  add([P(-26, 5.2, 41.8, 3.4, 0.16, 0.16, Y.iron, G)]);
  for (const x of [-26.3, -25.7]) b.push(P(x, 3.36, 41.8, 0.03, 1.84, 0.03, Y.white, G), P(x, 3.14, 41.8, 0.06, 0.24, 0.24, Y.woodDark, { shape: 'sphere', ghost: true }));
  spawns.push({ kind: 'human', variant: 5, x: -26, z: 41.8, y: 1.15, pose: 'panic', yaw: Math.PI, color: Y.white }, { kind: 'human', variant: 9, x: -27, z: 36.9, pose: 'idle', yaw: 0, color: Y.green });
  // The wall: 10 m of panels at odd depths, six routes of holds, ropes, a crash mat along its foot.
  for (let z = 26.4; z < 43.4; z += 2.45) for (let y = 0.3, k = 0; y < 10.2; y += 2.5, k++) {
    const t = y > 7 ? rng.range(0.7, 1.5) : rng.range(0.15, 0.6);
    b.push(P(-35 + t / 2, y, z + 1.2, t, 2.46, 2.4, rng.pick([Y.rock, Y.rockDark, Y.rockLight]), y > 2.5 ? { ghost: true, detail: true } : {}));
  }
  for (let r = 0; r < 6; r++) {
    let z = 27.4 + r * 2.8;
    for (let y = 0.7; y < 10; y += rng.range(0.5, 0.8)) {
      z += rng.range(-0.5, 0.5); z = Math.min(43, Math.max(26.8, z));
      const s = rng.range(0.14, 0.26);
      b.push(P(-34.26, y, z, s, s * rng.range(0.6, 1), s * rng.range(0.8, 1.4), ROUTE[r]!, { shape: rng.next() < 0.5 ? 'sphere' : 'round', ghost: true, detail: Math.round(y * 3) % 3 === 0 }));
    }
    if (r % 2 === 0) b.push(P(-33.9, 0.6, 27.6 + r * 2.8, 0.03, 9.8, 0.03, r % 4 ? Y.orange : Y.green, G), P(-33.9, 10.3, 27.6 + r * 2.8, 0.3, 0.2, 0.3, Y.iron, G));
  }
  add([P(-32.7, 0, 35, 4.4, 0.3, 17, Y.blue, { shape: 'round' }), P(-32.7, 0.3, 35, 4.0, 0.012, 16.6, 0x4f82c4, G)]);
  for (let z = 28; z < 43; z += 3) b.push(P(-32.7, 0.3, z, 4.38, 0.014, 0.05, Y.waterDeep, G));
  spawns.push({ kind: 'alien', variant: 1, x: -34, z: 32.6, y: 3.6, pose: 'wave', yaw: -Math.PI / 2, color: 0xffb347 }, { kind: 'human', variant: 5, x: -34, z: 38.8, y: 6.2, pose: 'panic', yaw: -Math.PI / 2, color: Y.pink }, { kind: 'human', variant: 8, x: -31.6, z: 38.6, y: 0.3, pose: 'idle', yaw: -Math.PI / 2, color: Y.yellow });
  // The top-out deck in the corner, with the gear nook under it.
  add([P(-32, DECK_Y - 0.2, 47, 6, 0.2, 6, BK.steelDark), P(-32, DECK_Y - 0.002, 47, 5.7, 0.012, 5.7, Y.woodDark, G), P(-29.3, 0, 44.3, 0.3, DECK_Y - 0.2, 0.3, BK.steelDark), P(-32, DECK_Y - 0.36, 43.98, 5.8, 0.08, 0.02, Y.orange, LIT)]);
  add(railing('x', 44.05, -35, -29, DECK_Y, Y.orange), railing('z', -29.05, 44, 47.3, DECK_Y, Y.orange));
  add([P(-34.3, DECK_Y, 48.6, 0.9, 0.45, 2.2, Y.woodDark), P(-34.2, DECK_Y + 0.45, 49.2, 0.4, 0.2, 0.4, Y.orange, { shape: 'round', ghost: true }), P(-33.2, DECK_Y, 49.4, 0.5, 0.36, 0.5, Y.white, { shape: 'cyl' })]);
  pickups.push({ kind: 'star', x: -33.4, z: 45.4, y: DECK_Y });
  add([P(-34.5, 0, 47, 0.6, 2.0, 4.6, Y.woodDark), P(-34.5, 0.7, 47, 0.7, 0.05, 4.7, Y.maple, G), P(-34.5, 1.4, 47, 0.7, 0.05, 4.7, Y.maple, G)]);
  for (let i = 0; i < 7; i++) b.push(P(-34.4, 0.75 + (i % 2) * 0.7, 45.2 + i * 0.6, 0.34, 0.26, 0.4, ROUTE[i % 6]!, { shape: 'dome', ghost: true }), P(-34.15, 0.1, 45.2 + i * 0.6, 0.3, 0.12, 0.3, i % 2 ? Y.orange : Y.green, { shape: 'cyl', ghost: true }));
  add([P(-30.4, 0, 49, 0.5, 0.5, 0.5, Y.white, { shape: 'cyl' }), P(-31.6, 0, 49.2, 0.6, 0.3, 0.6, Y.orange, { shape: 'cyl' }), P(-31.6, 0.3, 49.2, 0.6, 0.2, 0.6, Y.green, { shape: 'cyl', ghost: true })], lightStrip('x', -32, 47, 3, DECK_Y - 0.34, BK.lamp));
  // The boulder: three ledges to jump up, the top one level with the deck and the catwalk.
  add([P(-26.5, 0, 45.2, 5, 1.2, 1.4, Y.rock), P(-26.5, 0, 46.6, 5, 2.3, 1.4, Y.rockDark), P(-26.5, 0, 48.65, 5, DECK_Y, 2.7, Y.rock)]);
  add([P(-27.6, 0, 44.3, 1.6, 0.6, 0.6, Y.rockLight, { shape: 'round' }), P(-24.6, 1.2, 45.3, 0.8, 0.5, 1.0, Y.rockLight, { shape: 'round', ghost: true }), P(-28.4, 2.3, 46.7, 0.9, 0.5, 1.0, Y.rockDark, { shape: 'round', ghost: true }), P(-23.94, 0.4, 47, 0.14, 2.4, 1.6, Y.rockLight, { shape: 'round', ghost: true })]);
  for (let i = 0; i < 26; i++) {
    const s = rng.range(0.14, 0.24), c = ROUTE[i % 6]!, side = i % 3;
    if (side === 0) b.push(P(-23.96, rng.range(0.4, 3.1), rng.range(45, 49.6), s * 0.8, s, s, c, { shape: 'sphere', ghost: true }));
    else if (side === 1) b.push(P(rng.range(-28.8, -24.2), rng.range(0.3, 1.0), 44.48, s, s, s * 0.8, c, { shape: 'sphere', ghost: true }));
    else b.push(P(rng.range(-28.8, -24.2), rng.range(1.4, 2.2), 45.88, s, s, s * 0.8, c, { shape: 'sphere', ghost: true }));
  }
  add([P(-26.5, 0, 43.6, 5.4, 0.2, 1.6, Y.blue, { shape: 'round' })]);
  // The catwalk along the north wall to the cardio deck, and what stands under it.
  add(catwalk('x', 48.5, -24, -12, DECK_Y, 2));
  add([P(-21.6, 0, 49.3, 1.1, 2.0, 0.9, 0x2f3340), P(-21.6, 0.5, 48.84, 0.8, 1.3, 0.012, Y.yellow, LIT), P(-21.6, 0.15, 48.84, 0.6, 0.2, 0.012, Y.iron, G), P(-21.25, 1.2, 48.83, 0.1, 0.3, 0.012, Y.orange, LIT)]);
  for (let i = 0; i < 6; i++) b.push(P(-21.85 + (i % 3) * 0.25, 0.7 + Math.floor(i / 3) * 0.5, 48.83, 0.2, 0.08, 0.012, Y.woodDark, { shape: 'round', ghost: true }));
  add([P(-19.6, 0, 49.4, 1.4, 0.5, 0.6, Y.woodDark), P(-19.6, 0.5, 49.4, 0.5, 0.3, 0.3, Y.orange, { shape: 'round', ghost: true }), P(-17, 0, 49.4, 0.44, 0.9, 0.44, Y.blue, { shape: 'cyl' })]);

  // === North: the cardio deck over the locker room ====================================================================
  add(stairs(-18.4, 44.5, 1, DECK_Y, 2));
  add([P(0, DECK_Y - 0.2, 45, 24, 0.2, 10, BK.steelDark), P(0, DECK_Y - 0.002, 45, 23.7, 0.012, 9.7, Y.rubber, G), P(0, DECK_Y - 0.5, 39.97, 24, 0.3, 0.1, BK.steel, G), P(0, DECK_Y - 0.4, 39.9, 23.6, 0.1, 0.03, Y.orange, { ghost: true, glow: true, detail: true })]);
  add(railing('x', 40.06, -12, 12, DECK_Y, Y.orange), railing('z', -11.95, 40, 43.5, DECK_Y, Y.orange), railing('z', -11.95, 45.5, 47.5, DECK_Y, Y.orange), railing('z', 11.95, 40, 41, DECK_Y, Y.orange), railing('z', 11.95, 43, 50, DECK_Y, Y.orange));
  // Front row, looking down on the ring: treadmills, bikes, cross-trainers. Back row: rowers, mats, a cooler.
  ([-9.2, -7.4, -5.6] as const).forEach((x, i) => add(treadmill(x, 41.6, 2, DECK_Y, [Y.orange, Y.juice, Y.water][i]!)));
  ([-2.6, -1.2, 0.2, 1.6] as const).forEach((x, i) => add(bike(x, 41.6, 2, DECK_Y, [Y.juice, Y.orange, Y.pink, Y.water][i]!)));
  for (const x of [4.6, 6.4, 8.2]) add(treadmill(x, 41.6, 2, DECK_Y, Y.pink));
  for (const x of [-8, -5.6, -3.2]) add(rower(x, 47.4, 3, DECK_Y));
  add([P(3, DECK_Y, 47.6, 1.9, 0.06, 0.8, Y.green, { shape: 'round' }), P(5.6, DECK_Y, 47.6, 1.9, 0.06, 0.8, Y.violet, { shape: 'round' }), P(9.6, DECK_Y, 49.2, 0.44, 1.0, 0.44, Y.white), P(9.6, DECK_Y + 1.0, 49.2, 0.36, 0.5, 0.36, Y.water, { shape: 'cyl', ghost: true, glow: true })]);
  // Screens hung over the rail, facing the machines: a heartbeat, a bar chart, the weather upstairs (always the same).
  ([[-7.4, Y.red], [-0.5, Y.juice], [6.4, Y.water]] as const).forEach(([x, c], i) => {
    add([P(x, DECK_Y + 2.7, 40.3, 2.4, 1.3, 0.1, Y.iron, G), P(x, DECK_Y + 2.76, 40.36, 2.2, 1.18, 0.012, 0x15161c, G), P(x - 0.8, DECK_Y + 4, 40.3, 0.04, H - DECK_Y - 4, 0.04, Y.iron, G), P(x + 0.8, DECK_Y + 4, 40.3, 0.04, H - DECK_Y - 4, 0.04, Y.iron, G)]);
    if (i === 0) [0.2, 0.2, 0.7, 0.1, 0.5, 0.2, 0.2, 0.9, 0.3, 0.2].forEach((h, k) => b.push(P(x + 0.9 - k * 0.2, DECK_Y + 3.0, 40.372, 0.16, 0.08 + h * 0.8, 0.012, c, LIT)));
    else if (i === 1) [0.3, 0.5, 0.4, 0.7, 0.9].forEach((h, k) => b.push(P(x + 0.7 - k * 0.35, DECK_Y + 2.9, 40.372, 0.24, h, 0.012, k === 4 ? Y.orange : c, LIT)));
    else b.push(P(x, DECK_Y + 3.0, 40.372, 0.7, 0.7, 0.012, Y.yellow, { shape: 'sphere', ghost: true, glow: true }), P(x - 0.5, DECK_Y + 2.95, 40.38, 0.9, 0.36, 0.012, Y.white, { shape: 'round', ghost: true, glow: true }));
  });
  spawns.push({ kind: 'human', variant: 0, x: -9.2, z: 41.6, y: DECK_Y + 0.22, pose: 'panic', yaw: Math.PI, color: Y.red }, { kind: 'alien', variant: 0, x: -5.6, z: 41.6, y: DECK_Y + 0.22, pose: 'walk', yaw: Math.PI, color: 0x7fd6a0 }, { kind: 'human', variant: 4, x: 6.4, z: 41.6, y: DECK_Y + 0.22, pose: 'walk', yaw: Math.PI, color: Y.violet });
  spawns.push({ kind: 'alien', variant: 1, x: -1.2, z: 41.9, y: DECK_Y + 0.95, pose: 'sit', yaw: Math.PI, color: 0xf2c84b }, { kind: 'human', variant: 6, x: 1.6, z: 41.9, y: DECK_Y + 0.95, pose: 'sit', yaw: Math.PI, color: Y.blue }, { kind: 'human', variant: 9, x: -5.2, z: 47.4, y: DECK_Y + 0.36, pose: 'sit', yaw: -Math.PI / 2, color: Y.orange }, { kind: 'alien', variant: 2, x: 3, z: 47.6, y: DECK_Y + 0.06, pose: 'cower', yaw: Math.PI, color: 0xc78bff });
  pickups.push({ kind: 'health', x: 10.6, z: 47 , y: DECK_Y });
  // Underneath: lockers, benches, showers. Two doors in the front wall.
  add(partition('x', 40.2, -12, 12, DECK_Y - 0.2, Y.wall, [{ from: -9.2, to: -7, top: 2.5 }, { from: 7, to: 9.2, top: 2.5 }], 0.3), partition('z', -12, 40.35, 50, DECK_Y - 0.2, Y.wall, [], 0.3), partition('z', 12, 40.35, 50, DECK_Y - 0.2, Y.wall, [], 0.3));
  paint(-11.8, 11.8, 40.4, 49.8, Y.tile); for (let x = -10; x < 12; x += 2) paint(x, x + 0.04, 40.4, 49.8, Y.tileLine, 0.016);
  for (const x of [-8.1, 8.1]) add([P(x, 2.56, 40.02, 1.2, 0.4, 0.04, Y.iron, G), P(x, 2.62, 39.99, 0.24, 0.28, 0.02, Y.orange, LIT), P(x - 0.3, 2.62, 39.99, 0.24, 0.28, 0.02, Y.orange, LIT), P(x + 0.3, 2.62, 39.99, 0.24, 0.28, 0.02, Y.orange, LIT)]);
  for (const x of [-5.4, 0, 5.4]) add(lockers(x, 43.4, 2, 8, Y.orangeDeep), lockers(x, 43.9, 0, 8, 0x4a6a8a));
  for (const x of [-5.4, 0, 5.4]) for (const z of [42, 45.4]) add([P(x, 0.4, z, 3.2, 0.07, 0.4, Y.maple), P(x - 1.3, 0, z, 0.08, 0.4, 0.34, Y.iron), P(x + 1.3, 0, z, 0.08, 0.4, 0.34, Y.iron)]);
  // One locker stands open, and it is not a towel in there.
  add([P(2.9, 0.1, 44.6, 0.03, 1.78, 0.46, 0x4a6a8a, G), P(2.25, 0.1, 44.156, 0.44, 1.78, 0.012, 0x15161c, G), P(2.25, 1.2, 44.17, 0.4, 0.02, 0.012, Y.chrome, G)]);
  pickups.push({ kind: 'weapon', wid: 'scatter', x: 2.3, z: 44.8 });
  add([towel(-5.8, 0.47, 42, Y.white), towel(-4.9, 0.47, 45.4, Y.orange), P(5.6, 0.47, 42, 0.5, 0.24, 0.3, 0x3a3f55, { shape: 'round', ghost: true }), P(0.4, 0, 46, 0.26, 0.1, 0.12, Y.white, { shape: 'round', ghost: true }), P(0.7, 0, 46.1, 0.26, 0.1, 0.12, Y.white, { shape: 'round', ghost: true })]);
  // Showers along the back wall on the west side: tiled stalls, one of them in use.
  for (let i = 0; i < 4; i++) {
    const x = -10.6 + i * 2.2;
    add([P(x + 1.1, 0, 48.8, 0.12, 2.3, 2.2, Y.tile), P(x, 0.012, 48.8, 2.0, 0.01, 2.2, Y.tileLine, G), P(x, 2.2, 49.7, 0.06, 0.06, 0.5, Y.chrome, G), P(x, 2.1, 49.45, 0.26, 0.08, 0.26, Y.chrome, { shape: 'cone', ghost: true }), P(x, 1.1, 49.9, 0.12, 0.12, 0.06, Y.chrome, { shape: 'sphere', ghost: true }), P(x, 0.02, 48.9, 0.3, 0.008, 0.3, Y.iron, { shape: 'cyl', ghost: true })]);
    if (i === 1) { for (let k = 0; k < 5; k++) b.push(P(x - 0.8 + k * 0.4, 0.3, 47.72, 0.36, 1.9, 0.05, k % 2 ? Y.orange : Y.white, { shape: 'round' })); b.push(P(x, 2.2, 47.72, 2.0, 0.04, 0.04, Y.chrome, G)); for (let k = 0; k < 6; k++) b.push(P(x + rng.range(-0.3, 0.3), 0.6 + k * 0.26, 49.2, 0.03, 0.14, 0.03, Y.water, LIT)); }
  }
  b.push(P(-11.7, 0, 48.8, 0.12, 2.3, 2.2, Y.tile));
  spawns.push({ kind: 'alien', variant: 1, x: -8.4, z: 48.9, pose: 'wave', yaw: Math.PI, color: 0x9fe07a }, { kind: 'human', variant: 8, x: -5.4, z: 42.05, y: 0.47, pose: 'sit', yaw: 0, color: Y.white }, { kind: 'human', variant: 0, x: 6.6, z: 46.4, pose: 'talk', yaw: -Math.PI / 2, color: Y.orange });
  // Basins and mirrors on the east side, a towel trolley, a hand dryer.
  add([P(6.6, 0, 49.5, 8, 0.85, 0.8, Y.white), P(6.6, 0.85, 49.5, 8.1, 0.06, 0.9, Y.chrome), P(6.6, 1.2, 49.93, 7.6, 1.3, 0.04, Y.mirror, G)]);
  for (let x = 3.4; x <= 10; x += 1.6) b.push(P(x, 0.9, 49.45, 0.6, 0.02, 0.44, Y.iron, { shape: 'cyl', ghost: true }), P(x, 0.91, 49.8, 0.05, 0.24, 0.05, Y.chrome, G), P(x + 0.4, 1.3, 49.9, 0.012, 1.1, 0.02, Y.glint, G));
  add([P(10.6, 0, 46.2, 1.0, 0.8, 1.4, Y.chrome), P(10.6, 0.1, 46.2, 0.9, 0.6, 1.3, Y.blue, G), towel(10.6, 0.8, 45.8, Y.white), towel(10.6, 0.8, 46.2, Y.white), towel(10.6, 0.8, 46.6, Y.orange), towel(10.6, 0.96, 46, Y.white)]);
  for (const x of [-6, 0, 6]) add(lightStrip('x', x, 44.6, 4.4, DECK_Y - 0.34, BK.lamp));
  for (const x of [-11.7, -6, 0, 6, 11.7]) b.push(P(x, 0, 39.9, 0.3, DECK_Y - 0.2, 0.3, BK.steelDark));

  // === East: the half-court ===========================================================================================
  const HZ = 12.5;
  paint(13.2, 34.6, 3.2, 23.6, Y.wood);
  for (let z = 4.4; z < 23.5; z += 1.2) paint(13.2, 34.6, z, z + 0.03, Y.woodDark, 0.016);
  for (const [x0, x1, z0, z1] of [[13.6, 34.4, 3.5, 3.6], [13.6, 34.4, 23.2, 23.3], [13.6, 13.7, 3.5, 23.3]] as const) paint(x0, x1, z0, z1, Y.white, 0.018);
  paint(26.8, 34.4, HZ - 6.8, HZ - 6.7, Y.white, 0.018); paint(26.8, 34.4, HZ + 6.7, HZ + 6.8, Y.white, 0.018); paint(26.75, 26.85, HZ - 6.8, HZ - 3.2, Y.white, 0.018); paint(26.75, 26.85, HZ + 3.2, HZ + 6.8, Y.white, 0.018); ring(28.6, HZ, 6.4, Y.white, Y.wood, 0.02, 0.1); ring(28.6, HZ, 3.6, Y.white, Y.wood, 0.024, 0.1); ring(13.65, HZ, 3.6, Y.orange, Y.wood, 0.024, 0.1);
  paint(28.6, 34.4, HZ - 1.8, HZ + 1.8, Y.orangeDeep, 0.03); for (const z of [HZ - 1.8, HZ + 1.75]) paint(28.6, 34.4, z, z + 0.08, Y.white, 0.034); paint(28.56, 28.64, HZ - 1.8, HZ + 1.8, Y.white, 0.034);
  // Hoop on the east wall: arm, backboard, rim and net; the scoreboard above it is not close.
  add([P(34.3, 3.3, HZ, 0.9, 0.16, 0.16, Y.iron, G), P(33.86, 2.85, HZ, 0.08, 1.1, 1.8, Y.white, G), P(33.81, 3.0, HZ, 0.012, 0.45, 0.6, Y.orange, G), P(33.8, 3.05, HZ, 0.012, 0.35, 0.5, Y.white, G), P(33.5, 3.02, HZ, 0.56, 0.05, 0.56, Y.orange, { shape: 'cyl', ghost: true }), P(33.5, 3.03, HZ, 0.46, 0.05, 0.46, Y.iron, { shape: 'cyl', ghost: true }), P(33.5, 2.62, HZ, 0.4, 0.4, 0.4, Y.white, { shape: 'cone', ghost: true })]);
  add([P(34.9, 5.2, HZ, 0.12, 2, 5.4, Y.iron, { ghost: true, detail: true }), P(34.83, 5.3, HZ, 0.012, 1.8, 0.06, Y.chrome, G), ...place(digits(99, 1.1, Y.orange, { ghost: true, glow: true, detail: true }), 34.82, HZ - 1.4, 3, 5.65), ...place(digits(3, 1.1, Y.water, { ghost: true, glow: true, detail: true }), 34.82, HZ + 1.4, 3, 5.65)]);
  // Bleachers on the lift wall.
  ([[0.9, 1.2], [1.7, 0.8], [2.5, 0.4]] as const).forEach(([z, h], i) => add([P(22, 0, z, 16, h, 0.8, i % 2 ? Y.woodDark : Y.wood), P(22, h, z, 16, 0.012, 0.7, Y.orangeDeep, G)]));
  for (const x of [14, 30]) b.push(P(x, 0, 1.7, 0.1, 1.9, 2.4, Y.iron, G));
  // Ball rack, loose balls, a kit bag.
  add([P(14.4, 0, 21.8, 0.5, 1.2, 1.8, Y.iron), P(14.4, 0.5, 21.8, 0.6, 0.04, 1.9, Y.chrome, G), P(14.4, 1.0, 21.8, 0.6, 0.04, 1.9, Y.chrome, G)]);
  for (let i = 0; i < 6; i++) b.push(P(14.4, 0.54 + Math.floor(i / 3) * 0.5, 21.2 + (i % 3) * 0.6, 0.4, 0.4, 0.4, Y.orange, { shape: 'sphere', ghost: true }));
  for (const [x, z] of [[18.2, 19.6], [26.4, 21.4], [31, 5.2]] as const) b.push(P(x, 0, z, 0.26, 0.26, 0.26, Y.orange, { shape: 'sphere' }));
  add([P(20, 0, 3.5, 0.9, 0.36, 0.4, Y.blue, { shape: 'round' }), P(32.3, 3.9, HZ + 0.1, 0.26, 0.26, 0.26, Y.orange, { shape: 'sphere', ghost: true, detail: true })]);
  spawns.push({ kind: 'alien', variant: 1, x: 30.4, z: HZ, pose: 'wave', yaw: Math.PI / 2, color: 0x58b7ff }, { kind: 'human', variant: 5, x: 31.7, z: HZ + 0.6, pose: 'panic', yaw: -Math.PI / 2, color: Y.orange }, { kind: 'human', variant: 0, x: 26, z: 9, pose: 'fly', yaw: Math.PI / 2, color: Y.orange }, { kind: 'alien', variant: 0, x: 27.4, z: 16.4, pose: 'idle', yaw: Math.PI / 2, color: 0x58b7ff });
  spawns.push({ kind: 'human', variant: 4, x: 18, z: 1.7, y: 0.8, pose: 'sit', yaw: 0, color: Y.pink }, { kind: 'alien', variant: 2, x: 21, z: 0.9, y: 1.2, pose: 'wave', yaw: 0, color: 0xf2c84b }, { kind: 'human', variant: 2, x: 24.6, z: 2.5, y: 0.4, pose: 'sit', yaw: 0, color: 0x3a4a6a }, { kind: 'robot', variant: 0, x: 15, z: 12.5, pose: 'idle', yaw: Math.PI / 2, color: 0xe8e2d4 });
  for (const [x, z] of [[19, 8], [19, 17], [29, 8], [29, 17]] as const) add(ceilingLamp(x, z, H, 4.6, BK.lamp, 2.2));

  // === South-east: front of house =====================================================================================
  // A trophy case (every cup is for taking part), the lost-property crate and a set of scales that has given up.
  add([P(8.6, 0, 1.0, 2.6, 0.5, 0.7, Y.woodDark), P(8.6, 2.4, 1.0, 2.6, 0.1, 0.7, Y.woodDark), P(7.35, 0.5, 1.0, 0.08, 1.9, 0.7, Y.woodDark), P(9.85, 0.5, 1.0, 0.08, 1.9, 0.7, Y.woodDark), P(8.6, 0.5, 0.7, 2.5, 1.9, 0.06, 0x3a2c28), P(8.6, 1.4, 1.0, 2.5, 0.04, 0.6, Y.chrome, G), P(8.6, 2.34, 1.1, 2.3, 0.05, 0.3, BK.lamp, LIT)]);
  for (let i = 0; i < 8; i++) { const x = 7.7 + (i % 4) * 0.6, y = i < 4 ? 0.5 : 1.44, s = 0.7 + ((i * 7) % 5) * 0.12; add([P(x, y, 1.05, 0.14 * s, 0.1 * s, 0.14 * s, Y.woodDark, G), P(x, y + 0.1 * s, 1.05, 0.05 * s, 0.14 * s, 0.05 * s, Y.gold, G), P(x, y + 0.22 * s, 1.05, 0.26 * s, 0.26 * s, 0.26 * s, Y.gold, { shape: 'dome', ghost: true, glow: true })]); }
  add([P(11.2, 0, 9.6, 1.1, 0.7, 0.8, Y.wood), P(11.2, 0.7, 9.6, 0.4, 0.5, 0.3, 0x1b222b, { shape: 'round', ghost: true }), P(11.4, 0.7, 9.7, 0.5, 0.2, 0.34, 0x1b222b, { shape: 'round', ghost: true }), towel(10.9, 0.7, 9.5, Y.pink)]);
  add([P(7.6, 0, 10.4, 0.9, 0.12, 0.9, Y.iron), P(7.6, 0.12, 10.4, 0.7, 0.012, 0.7, Y.chrome, G), P(7.6, 0, 10.95, 0.08, 1.3, 0.08, Y.chrome), P(7.6, 1.3, 10.95, 0.6, 0.3, 0.1, Y.iron, G), ...place(digits(888, 0.18, Y.red, LIT), 7.6, 10.89, 2, 1.36)]);
  spawns.push({ kind: 'alien', variant: 2, x: 7.6, z: 10.4, y: 0.12, pose: 'idle', yaw: 0, color: 0x9fe07a });
  // Pennants over the track, hung from the girders.
  for (const z of [12.5, 37.5]) for (let i = 0; i < 12; i++) { const x = -10.4 + i * 1.9; b.push(P(x, H - 2.2, z + 0.4, 1.2, 1.3, 0.04, i % 2 ? Y.orange : Y.white, { ghost: true, detail: i % 2 === 0 }), P(x, H - 1.9, z + 0.42, 0.5, 0.5, 0.02, i % 2 ? Y.white : Y.orange, { shape: 'sphere', ghost: true })); }

  // === East, between court and pool: the towel corridor ===============================================================
  add([P(34.4, 0, 26.8, 0.8, 2.2, 3.6, Y.woodDark), P(34.3, 0.7, 26.8, 0.9, 0.05, 3.7, Y.maple, G), P(34.3, 1.4, 26.8, 0.9, 0.05, 3.7, Y.maple, G)]);
  for (let i = 0; i < 18; i++) b.push(P(34.1, 0.76 + Math.floor(i / 9) * 0.7 + (i % 9 > 5 ? 0.17 : 0), 25.3 + (i % 6) * 0.6, 0.34, 0.16, 0.4, i % 4 ? Y.white : Y.orange, { shape: 'round', ghost: true }));
  add([P(31.6, 0, 27.4, 0.44, 1.0, 0.44, Y.white), P(31.6, 1.0, 27.4, 0.36, 0.5, 0.36, Y.water, { shape: 'cyl', ghost: true, glow: true }), P(26, 0, 28.4, 0.5, 0.7, 0.06, Y.yellow, { shape: 'prismX' }), P(16.4, 0, 28.5, 0.5, 0.7, 0.06, Y.yellow, { shape: 'prismX' })]);
  add([P(14.4, 0, 26.4, 0.7, 0.9, 0.7, Y.wood, { shape: 'cyl' }), P(14.4, 0.9, 26.4, 0.1, 1.2, 0.1, 0x6a5a3a, G), P(14.4, 1.9, 26.4, 1.5, 0.5, 0.2, Y.green, { shape: 'round', ghost: true }), P(14.4, 1.9, 26.4, 0.2, 0.5, 1.5, Y.green, { shape: 'round', ghost: true }), P(14.4, 2.3, 26.4, 0.9, 0.4, 0.9, Y.green, { shape: 'sphere', ghost: true })]);
  spawns.push({ kind: 'human', variant: 0, x: 9.8, z: 14, color: Y.blue }, { kind: 'human', variant: 0, x: -10, z: 30, color: Y.green }, { kind: 'alien', variant: 0, x: 22, z: 26.6, color: 0xffb347 }, { kind: 'human', variant: 5, x: 2, z: 37.4, color: Y.yellow });

  // === North-east: the pool hall =======================================================================================
  const PX0 = 12.15, PX1 = 35, PZ0 = 29.8, BX0 = 17, BX1 = 31, BZ0 = 34, BZ1 = 46;
  const tileBox = (x0: number, x1: number, z0: number, z1: number): void => { b.push(P((x0 + x1) / 2, 0, (z0 + z1) / 2, x1 - x0, POOL_Y, z1 - z0, Y.tile)); };
  tileBox(PX0, PX1, PZ0, BZ0); tileBox(PX0, PX1, BZ1, 50); tileBox(PX0, BX0, BZ0, BZ1); tileBox(BX1, PX1, BZ0, BZ1);
  for (let x = 14; x < 35; x += 2) { paint(x, x + 0.04, PZ0, BZ0, Y.tileLine, POOL_Y + 0.002); paint(x, x + 0.04, BZ1, 50, Y.tileLine, POOL_Y + 0.002); }
  for (let z = 32; z < 50; z += 2) { paint(PX0, BX0, z, z + 0.04, Y.tileLine, POOL_Y + 0.002); paint(BX1, PX1, z, z + 0.04, Y.tileLine, POOL_Y + 0.002); if (z < BZ0 || z > BZ1) paint(BX0, BX1, z, z + 0.04, Y.tileLine, POOL_Y + 0.002); }
  // Steps up from the corridor along the whole south edge, with a blue stripe at the lip.
  add([P(23.5, 0, 29.2, 21, 0.33, 0.4, Y.tile), P(23.5, 0, 29.6, 21, 0.67, 0.4, Y.tile), P(23.5, POOL_Y, PZ0 + 0.2, 21, 0.012, 0.16, Y.waterDeep, G), P(PX0 + 0.04, 0.3, 40, 0.06, 0.2, 20, Y.waterDeep, G)]);
  // The pool itself: water you wade in up to the chest, lane ropes, steps out in the south-west corner.
  add([P(24, 0, 40, BX1 - BX0, 0.8, BZ1 - BZ0, Y.water, { ghost: true, glow: true, detail: true }), P(24, 0.8, 40, BX1 - BX0, 0.01, BZ1 - BZ0, Y.water, { ghost: true, glow: true, detail: true })]);
  for (const [x, z, w, d] of [[24, BZ0 + 0.03, 14, 0.06], [24, BZ1 - 0.03, 14, 0.06], [BX0 + 0.03, 40, 0.06, 12], [BX1 - 0.03, 40, 0.06, 12]] as const) b.push(P(x, 0.8, z, w, 0.2, d, Y.waterDeep, G));
  for (const x of [20.5, 24, 27.5]) { b.push(P(x, 0.76, 40, 0.07, 0.07, 11.6, Y.white, { shape: 'round', ghost: true })); for (let z = 34.8; z < 45.8; z += 1.1) b.push(P(x, 0.74, z, 0.13, 0.13, 0.3, Y.red, { shape: 'round', ghost: true })); }
  for (const x of [18.8, 22.25, 25.75, 29.2]) b.push(P(x, 0.812, 40, 0.3, 0.004, 10.4, Y.waterDeep, G), P(x, POOL_Y, BZ0 - 0.5, 0.6, 0.4, 0.7, Y.white), ...place(digits(Math.round((x - 15.3) / 3.47), 0.24, Y.waterDeep, G), x, BZ0 - 0.14, 0, POOL_Y + 0.08));
  add([P(18, 0, 34.25, 2, 0.67, 0.5, Y.tile), P(18, 0, 34.75, 2, 0.33, 0.5, Y.tile), P(17.06, POOL_Y, 34.1, 0.05, 0.8, 0.05, Y.chrome, G), P(18.94, POOL_Y, 34.1, 0.05, 0.8, 0.05, Y.chrome, G), P(17.06, POOL_Y + 0.78, 34.5, 0.05, 0.05, 0.9, Y.chrome, G), P(18.94, POOL_Y + 0.78, 34.5, 0.05, 0.05, 0.9, Y.chrome, G)]);
  // Afloat: a duck somebody upstairs is missing, and a ring.
  add([P(28.6, 0.72, 43.6, 0.9, 0.6, 1.1, Y.yellow, { shape: 'sphere' }), P(28.6, 1.1, 44, 0.5, 0.5, 0.5, Y.yellow, { shape: 'sphere' }), P(28.6, 1.24, 44.3, 0.2, 0.1, 0.24, Y.orange, { shape: 'round', ghost: true }), P(28.44, 1.4, 44.16, 0.07, 0.07, 0.07, Y.iron, { shape: 'sphere', ghost: true }), P(28.76, 1.4, 44.16, 0.07, 0.07, 0.07, Y.iron, { shape: 'sphere', ghost: true })]);
  add([P(19.4, 0.74, 42.6, 1.1, 0.24, 1.1, Y.orange, { shape: 'cyl', ghost: true }), P(19.4, 0.78, 42.6, 0.6, 0.22, 0.6, Y.water, { shape: 'cyl', ghost: true, glow: true })]);
  spawns.push({ kind: 'human', variant: 0, x: 22.2, z: 38.4, pose: 'fly', yaw: Math.PI, color: Y.red }, { kind: 'alien', variant: 0, x: 26.6, z: 41.4, pose: 'panic', yaw: -Math.PI / 2, color: 0xff9e4a }, { kind: 'alien', variant: 1, x: 19.4, z: 42.6, pose: 'idle', yaw: Math.PI / 2, color: 0x9fe07a });
  // Poolside: loungers, the lifeguard's high chair (the lifeguard is a machine and cannot swim), a life ring on a post.
  add(lounger(13.6, 44.6, POOL_Y, Y.orange), lounger(15, 44.6, POOL_Y, Y.white), lounger(13.6, 32.4, POOL_Y, Y.white));
  add([P(15.2, POOL_Y, 38.4, 0.1, 1.9, 0.1, Y.white), P(14.2, POOL_Y, 38.4, 0.1, 1.9, 0.1, Y.white), P(14.7, POOL_Y, 37.9, 1.1, 1.9, 0.08, Y.white, G), P(14.7, POOL_Y + 1.8, 38.4, 1.2, 0.1, 1.0, Y.white), P(14.2, POOL_Y + 1.9, 38.4, 0.1, 0.8, 1.0, Y.red, G), P(14.7, POOL_Y + 2.9, 38.4, 1.6, 0.08, 1.6, Y.red, { shape: 'cone', ghost: true })]);
  for (let k = 1; k < 5; k++) b.push(P(15.2, POOL_Y + k * 0.36, 38.4, 0.06, 0.05, 0.8, Y.white, G));
  spawns.push({ kind: 'robot', variant: 0, x: 14.8, z: 38.4, y: POOL_Y + 1.9, pose: 'sit', yaw: Math.PI / 2, color: Y.red });
  add([P(16.4, POOL_Y, 46.6, 0.1, 1.5, 0.1, Y.white), P(16.4, POOL_Y + 1.0, 46.52, 0.6, 0.6, 0.12, Y.red, { shape: 'sphere', ghost: true }), P(16.4, POOL_Y + 1.15, 46.46, 0.3, 0.3, 0.1, Y.white, { shape: 'sphere', ghost: true }), towel(13.4, POOL_Y, 46.9, Y.orange), towel(13.5, POOL_Y, 47.3, Y.white)]);
  // Stairs from the pool deck up to the cardio deck.
  add(stairs(16.4, 42, 3, DECK_Y - POOL_Y, 2, POOL_Y));
  // The diving tower: stairs along the back wall, a platform 3 m over the deck, a board out over the deep end.
  add(stairs(17.4, 48.7, 1, 3, 1.8, POOL_Y));
  add([P(24.3, POOL_Y + 2.8, 48.7, 2.6, 0.2, 1.9, BK.steelDark), P(24.3, POOL_Y + 3, 48.7, 2.5, 0.012, 1.8, Y.waterDeep, G), P(25.4, POOL_Y, 49.4, 0.24, 2.8, 0.24, Y.white), P(25.4, POOL_Y, 48, 0.24, 2.8, 0.24, Y.white), P(23.2, POOL_Y, 48, 0.24, 2.8, 0.24, Y.white)]);
  add([P(24.3, POOL_Y + 2.92, 45.7, 0.7, 0.1, 4.2, Y.white), P(24.3, POOL_Y + 3.02, 45.7, 0.5, 0.012, 4.1, Y.water, G), P(24.3, POOL_Y + 2.6, 47.4, 0.9, 0.3, 0.3, Y.chrome, G)]);
  add(railing('x', 49.6, 23, 25.6, POOL_Y + 3, Y.white), railing('z', 25.55, 47.75, 49.65, POOL_Y + 3, Y.white), railing('x', 47.8, 24.75, 25.6, POOL_Y + 3, Y.white), railing('x', 47.8, 23, 23.85, POOL_Y + 3, Y.white));
  pickups.push({ kind: 'star', x: 24.3, z: 43.9, y: POOL_Y + 3.02 });
  spawns.push({ kind: 'human', variant: 5, x: 24.3, z: 46.2, y: POOL_Y + 3.02, pose: 'cower', yaw: Math.PI, color: Y.orange });
  // Plunge tubs on the east side: one hot, one full of ice. Both taken.
  ([[38, Y.hot, 0], [42.6, Y.ice, 1]] as const).forEach(([z, c, cold]) => {
    add(drum(33, POOL_Y, z, 2.6, 0.9, Y.woodDark), [P(33, POOL_Y + 0.9, z, 2.2, 0.03, 2.2, c, { shape: 'cyl', ghost: true, glow: true }), P(33, POOL_Y + 0.3, z, 2.66, 0.08, 2.66, Y.iron, { shape: 'cyl', ghost: true }), P(33, POOL_Y + 0.7, z, 2.66, 0.08, 2.66, Y.iron, { shape: 'cyl', ghost: true }), P(31.5, POOL_Y, z, 0.5, 0.45, 0.8, Y.wood)]);
    for (let i = 0; i < 6; i++) b.push(cold ? P(33 + rng.range(-0.8, 0.8), POOL_Y + 0.9, z + rng.range(-0.8, 0.8), 0.24, 0.16, 0.24, Y.white, G) : P(33 + rng.range(-0.6, 0.6), POOL_Y + 1.3 + i * 0.36, z + rng.range(-0.6, 0.6), 0.3 + i * 0.06, 0.3 + i * 0.06, 0.3 + i * 0.06, Y.white, { shape: 'sphere', ghost: true }));
  });
  spawns.push({ kind: 'alien', variant: 2, x: 33, z: 38, y: POOL_Y + 0.35, pose: 'sit', yaw: -Math.PI / 2, color: 0xff7aa8 }, { kind: 'human', variant: 4, x: 33, z: 42.6, y: POOL_Y + 0.35, pose: 'panic', yaw: -Math.PI / 2, color: Y.ice });
  pickups.push({ kind: 'weapon', wid: 'freeze', x: 31.6, z: 44.8, y: POOL_Y }, { kind: 'health', x: 33.6, z: 31.6, y: POOL_Y });
  // The sauna in the corner: a timber box with two tiers of bench, a stove of glowing stones, and somebody medium-rare.
  add(partition('x', 46.3, 30.3, 35, 2.6, Y.wood, [{ from: 32.6, to: 33.9, top: 2.1 }], 0.24, POOL_Y), partition('z', 30.4, 46.3, 50, 2.6, Y.wood, [], 0.24, POOL_Y), [P(32.7, POOL_Y + 2.6, 48.1, 4.9, 0.2, 4, Y.woodDark, { inside: true })]);
  for (let k = 0; k < 5; k++) b.push(P(32.7, POOL_Y + 0.3 + k * 0.5, 46.17, 4.7, 0.03, 0.02, Y.woodDark, G));
  add([P(32.6, POOL_Y, 49.4, 4, 0.9, 1.0, Y.maple), P(32.6, POOL_Y, 48.5, 4, 0.45, 0.8, Y.maple), P(31.2, POOL_Y, 47.1, 0.8, 0.7, 0.8, Y.iron), P(31.2, POOL_Y + 0.7, 47.1, 0.7, 0.24, 0.7, Y.hot, { shape: 'dome', ghost: true, glow: true }), P(34.4, POOL_Y, 46.9, 0.36, 0.36, 0.36, Y.wood, { shape: 'cyl' }), P(32.7, POOL_Y + 2.5, 48.1, 0.8, 0.06, 0.8, Y.hot, LIT), P(33.25, POOL_Y + 2.2, 46.16, 0.9, 0.3, 0.03, Y.hot, LIT)]);
  spawns.push({ kind: 'alien', variant: 0, x: 32, z: 49.3, y: POOL_Y + 0.9, pose: 'sit', yaw: Math.PI, color: 0xff6f5a });
  pickups.push({ kind: 'star', x: 34.2, z: 48.4, y: POOL_Y });
  // Light on the water: cool lamps over the pool, a line of blue along the back wall.
  for (const [x, z] of [[20.5, 37], [27.5, 37], [20.5, 43], [27.5, 43]] as const) add(ceilingLamp(x, z, H, 4, BK.lampCool, 2));
  add([P(23.6, 5.4, 49.92, 20, 0.2, 0.06, Y.water, { ghost: true, glow: true, detail: true }), P(34.92, 5.4, 40, 0.06, 0.2, 19, Y.water, { ghost: true, glow: true, detail: true })]);
  for (let i = 0; i < 5; i++) b.push(P(34.9, 2.4, 31.6 + i * 3.4, 0.05, 2.4, 2.2, i % 2 ? Y.tileLine : Y.waterDeep, G));

  // === Ringside and the strip in front of the locker room ==========================================================
  const chair = (x: number, z: number, q: Q, c: number): Block[] => place([P(0, 0.4, 0, 0.44, 0.06, 0.44, c), P(0, 0.46, -0.2, 0.44, 0.44, 0.05, c, G), P(-0.18, 0, 0.18, 0.04, 0.4, 0.04, Y.chrome, G), P(0.18, 0, 0.18, 0.04, 0.4, 0.04, Y.chrome, G), P(-0.18, 0, -0.18, 0.04, 0.4, 0.04, Y.chrome, G), P(0.18, 0, -0.18, 0.04, 0.4, 0.04, Y.chrome, G)], x, z, q);
  for (let i = 0; i < 6; i++) add(chair(6.4, 21 + i * 1.1, 3, i % 2 ? Y.orange : Y.iron));
  for (let i = 0; i < 7; i++) add(chair(-3.6 + i * 1.2, 30.6, 2, i % 2 ? Y.iron : Y.orange));
  spawns.push({ kind: 'human', variant: 1, x: 6.4, z: 22.1, y: 0.46, pose: 'sit', yaw: -Math.PI / 2, color: Y.blue }, { kind: 'alien', variant: 0, x: -1.2, z: 30.6, y: 0.46, pose: 'sit', yaw: Math.PI, color: 0xff9e4a }, { kind: 'human', variant: 6, x: 2.4, z: 30.6, y: 0.46, pose: 'sit', yaw: Math.PI, color: Y.green });
  for (const x of [-4.4, 0, 4.4]) add([P(x, 0.42, 39.3, 3, 0.08, 0.5, Y.maple), P(x - 1.2, 0, 39.3, 0.08, 0.42, 0.4, Y.iron), P(x + 1.2, 0, 39.3, 0.08, 0.42, 0.4, Y.iron)]);
  for (const x of [-11, 11]) add([P(x, 0, 39.2, 0.7, 0.7, 0.7, Y.wood, { shape: 'cyl' }), P(x, 0.7, 39.2, 0.08, 1.0, 0.08, 0x6a5a3a, G), P(x, 1.5, 39.2, 1.2, 0.9, 1.2, Y.green, { shape: 'sphere', ghost: true })]);
  add([towel(-4, 0.5, 39.3, Y.white), P(0.6, 0.5, 39.3, 0.5, 0.26, 0.3, Y.orangeDeep, { shape: 'round', ghost: true })]);
  spawns.push({ kind: 'human', variant: 9, x: 4.4, z: 39.25, y: 0.5, pose: 'sit', yaw: Math.PI, color: Y.yellow });

  // === Notices ==========================================================================================================
  add(place(sign(signLines('sign.f02.no_pain'), 0.3, Y.orange), -25.2, 0.07, 0, 4.2));
  add(place(sign(signLines('sign.f02.juice'), 0.5, Y.juice), -13.4, 0.12, 0, 3.4), place(sign(signLines('sign.f02.kale_is'), 0.16, Y.white), -8.6, 0.12, 0, 3.2));
  add(place(sign(signLines('sign.f02.everyone_tried'), 0.14, Y.gold), 8.6, 1.36, 0, 2.5));
  add(place(sign(signLines('sign.f02.lost_one_boot'), 0.1, Y.white), 11.2, 10.01, 0, 0.2));
  add(place(sign(signLines('sign.f02.this_scale'), 0.1, Y.red), 7.6, 10.88, 2, 1.7));
  add(place(sign(signLines('sign.f02.no_running'), 0.24, Y.water), 23.5, 49.9, 2, 6.2));
  add(place(sign(signLines('sign.f02.medium_rare'), 0.16, Y.hot), 31.6, 46.16, 2, POOL_Y + 2.1));
  add(place(sign(signLines('sign.f02.the_floor_is_further'), 0.2, Y.orange), -29.06, 45.6, 1, DECK_Y + 1.2));
  add(place(sign(signLines('sign.f02.lockers'), 0.2, Y.orange), 0, 40.02, 2, 2.2));
  add(place(sign(signLines('sign.f02.home_99'), 0.2, Y.white), 22, 0.07, 0, 3.4));

  // === By the lift ====================================================================================================
  for (const sx of [-1, 1]) add([P(sx * 6.2, 0.012, 10.2, 0.14, 0.01, 4, Y.orange, LIT), P(sx * 5, 0, 9.4, 0.3, 1.0, 0.3, Y.orange, { shape: 'cyl' }), P(sx * 5, 1.0, 9.4, 0.34, 0.06, 0.34, Y.iron, { shape: 'cyl', ghost: true })], ceilingLamp(sx * 4.5, 10.5, H, 4.4, Y.orange, 1.6));
  add(hazard('x', 12.3, -1.6, 1.6, 0.3));

  return {
    blocks: b, spawns, pickups,
    blurb: 'bunker.gym.blurb',
    light: { sky: 0x120c0a, ambient: 0xf0d4b4, ambientK: 0.95, bounce: 0x4a3a34, key: 0xfff0dc, keyK: 0.55 },
  };
}
