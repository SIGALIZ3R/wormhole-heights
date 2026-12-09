import type { Rng } from '../../core/rng';
import type { Block } from '../blocks';
import { drum, type Q } from '../kit';
import { board, text } from './f05';
import { BK, G, LIT, P, column, console as desk, lockers, pipe, partition, place, rack, railing, stairs, tank, type FloorContent, type FloorKit, type FloorPickup, type FloorSpawn } from './kit';
import { signLines, signText } from '../../i18n';

/**
 * B6, COLD SLEEP: the hibernation hall. Long, cold and blue; everybody in it is asleep except the night shift.
 *
 * Coordinates are local (see ../bunker.ts): the lift door is at the origin, +z runs into the hall (x -35..35, z 0..50).
 *   - Straight ahead: the nave, between two racks of upright pods three tiers high, with galleries at 3.4 m and 6.8 m,
 *     a bridge across at the middle and a balcony across the far end. Behind the balcony: the Big Sleeper's vault.
 *   - Near left: the watch desk on a raised floor, under a wall of screens. Near right: the defrost bay, the one warm room.
 *   - Left wing (through the tunnel in the rack, or round its ends): deep tanks, then the coolant plant in the far corner.
 *   - Right wing: rows of bed pods, then left luggage and the pets in the far corner.
 */

/** Cold steel and ice, with one warm room. */
const C = {
  pod: 0x5a6a80, podDark: 0x2f3a4c, podLight: 0x8194ab, deep: 0x17202e, glass: 0x4f9fd0, glassDeep: 0x2f6f9c, glassPale: 0x9fd8f5,
  frost: 0xe3f4ff, ice: 0xbfe6ff, mist: 0x7f9db8, coolant: 0x58e0ff, shade: 0x12283c, ok: 0x7dffb0, warn: 0xffc24a, bad: 0xff5a5a,
  wall: 0x4c5c72, floor: 0x2c3848, floorLine: 0x3c4c62,
  warm: 0xff9a4a, warmLight: 0xffd9a0, warmWall: 0xb07a5a, tile: 0x8a5444, cocoa: 0x6a3d2a, cream: 0xf4e8d2,
} as const;

/** A deck to walk on: a solid slab whose top is at y, with a lighter tread on top. */
function deck(x0: number, x1: number, z0: number, z1: number, y: number, thick = 0.2, color: number = C.podDark): Block[] {
  return [P((x0 + x1) / 2, y - thick, (z0 + z1) / 2, x1 - x0, thick, z1 - z0, color), P((x0 + x1) / 2, y - 0.002, (z0 + z1) / 2, x1 - x0 - 0.24, 0.012, z1 - z0 - 0.24, C.pod, G)];
}

/**
 * Who is asleep in there, as a flat shadow on the plane z = 0 facing +z, feet at y = 0: 0 a person, 1 somebody tall in a
 * hat, 2 a big-headed visitor with feelers, 3 something with eye stalks, 4 a machine, 5 a child holding a bear.
 */
function shadow(kind: number, color: number = C.shade): Block[] {
  const S = (x: number, y: number, w: number, h: number, shape?: Block['shape']): Block => P(x, y, 0, w, h, 0.03, color, shape ? { shape, ghost: true } : { ghost: true });
  switch (kind) {
    case 0: return [S(0, 0.5, 0.46, 0.9, 'round'), S(0, 1.38, 0.3, 0.32, 'sphere'), S(-0.11, 0, 0.16, 0.56), S(0.11, 0, 0.16, 0.56)];
    case 1: return [S(0, 0.5, 0.36, 1.06, 'round'), S(0, 1.54, 0.26, 0.28, 'sphere'), S(0, 1.78, 0.44, 0.05), S(0, 1.8, 0.26, 0.2), S(0, 0, 0.26, 0.56)];
    case 2: return [S(0, 0.34, 0.26, 0.76, 'round'), S(0, 1.04, 0.52, 0.44, 'sphere'), S(-0.16, 1.44, 0.03, 0.26), S(0.16, 1.44, 0.03, 0.26), S(0, 0, 0.3, 0.4)];
    case 3: return [S(0, 0, 0.7, 1.0, 'dome'), S(-0.14, 0.9, 0.04, 0.4), S(0.14, 0.9, 0.04, 0.4), S(-0.14, 1.28, 0.12, 0.12, 'sphere'), S(0.14, 1.28, 0.12, 0.12, 'sphere')];
    case 4: return [S(0, 0.36, 0.52, 0.76), S(0, 1.16, 0.36, 0.32), S(0, 1.48, 0.03, 0.2), S(-0.15, 0, 0.14, 0.36), S(0.15, 0, 0.14, 0.36)];
    default: return [S(-0.06, 0.3, 0.34, 0.6, 'round'), S(-0.06, 0.88, 0.26, 0.28, 'sphere'), S(0.2, 0.5, 0.18, 0.22, 'sphere'), S(0.2, 0.7, 0.13, 0.13, 'sphere'), S(-0.06, 0, 0.24, 0.34)];
  }
}

/**
 * An upright sleep pod around the origin, door towards +z, standing on y = 0: 1.36 wide, 2.66 tall. `who` is the shadow
 * inside (-1: nobody, the glass is dark), `state` its lamp. `fine` adds the frost and the name plate (for pods seen close).
 */
function pod(who: number, state: number, fine: boolean): Block[] {
  const o: Block[] = [
    P(0, 0, 0, 1.36, 0.22, 1.2, C.podDark), P(0, 0.22, -0.06, 1.2, 2.3, 1.0, C.pod, { shape: 'round' }),
    P(0, 0.4, 0.36, 0.84, 1.92, 0.3, who < 0 ? C.deep : C.glass, { shape: 'round', ghost: true, glow: who >= 0, detail: true }),
    P(0, 2.5, -0.05, 1.3, 0.16, 1.06, C.podDark, G), P(0.5, 0.06, 0.6, 0.12, 0.1, 0.03, [C.ok, C.ok, C.warn, C.bad][state] ?? C.ok, LIT),
  ];
  if (who >= 0) for (const s of shadow(who)) { s.y += 0.5; s.z = 0.515; o.push(s); }
  if (fine) {
    o.push(P(-0.15, 0.06, 0.6, 0.6, 0.09, 0.02, BK.ink, G), P(0, 2.64, -0.05, 1.0, 0.09, 0.8, C.frost, { shape: 'round', ghost: true }));
    o.push(P(-0.26, 2.0, 0.5, 0.36, 0.34, 0.04, C.frost, { shape: 'sphere', ghost: true }), P(0.3, 0.44, 0.5, 0.3, 0.4, 0.04, C.frost, { shape: 'sphere', ghost: true }));
  }
  return o;
}

/** A bed pod lying along x around the origin: a base and a frosted lid, the sleeper a shadow seen from above. Solid, 1.1 high. */
function bed(who: number, state: number): Block[] {
  const o: Block[] = [
    P(0, 0, 0, 2.4, 0.5, 1.1, C.podDark), P(0, 0.5, 0, 2.2, 0.6, 0.9, who < 0 ? C.deep : C.glass, { shape: 'round', glow: who >= 0 }),
    P(-1.12, 0.5, 0, 0.2, 0.5, 1.0, C.pod, { shape: 'round', ghost: true }), P(1.12, 0.5, 0, 0.2, 0.36, 1.0, C.pod, { shape: 'round', ghost: true }),
    P(1.0, 0.2, 0.56, 0.12, 0.1, 0.03, [C.ok, C.ok, C.warn, C.bad][state] ?? C.ok, LIT), P(0.4, 0.2, 0.56, 0.6, 0.1, 0.02, BK.ink, G),
  ];
  if (who >= 0) o.push(P(-0.66, 1.094, 0, 0.32, 0.02, 0.32, C.shade, { shape: 'cyl', ghost: true }), P(0.14, 1.094, 0, 1.1, 0.02, who === 3 ? 0.66 : 0.44, C.shade, { shape: 'round', ghost: true }), P(0.6, 1.1, 0.3, 0.5, 0.02, 0.24, C.frost, { shape: 'round', ghost: true }));
  return o;
}

/** A drift of frost on the floor: low, pale, soft. Walked through. */
function drift(x: number, z: number, w: number, d: number, h = 0.14): Block {
  return P(x, 0, z, w, h * 1.3, d, C.mist, { shape: 'dome', ghost: true });
}

/** A lit trace on a screen: a base line with a heartbeat kicked up in it, on the plane z = 0 facing +z, w wide. */
function trace(w: number, color: number, calm = false): Block[] {
  const o = [P(0, 0.3, 0, w, 0.03, 0.02, color, LIT)];
  if (!calm) for (const [dx, h] of [[-0.3, 0.14], [-0.22, 0.5], [-0.14, 0.2], [0.2, 0.12], [0.28, 0.44]] as const) o.push(P(dx * w, 0.3 - (h > 0.3 ? 0.1 : 0), 0, 0.04, h, 0.02, color, LIT));
  return o;
}

/** A length of frosted pipe with icicles under it, along x or z. Overhead: never collides. */
function frostPipe(rng: Rng, axis: 'x' | 'z', at: number, a: number, b: number, y: number, dia: number, hang: number): Block[] {
  const out = pipe(axis, at, a, b, y, dia, C.podLight, hang);
  for (let t = a + 0.8; t < b - 0.4; t += rng.range(0.9, 2.2)) {
    const len = rng.range(0.25, 0.8), on = rng.next() < 0.5;
    const [x, z] = axis === 'x' ? [t, at] : [at, t];
    out.push(P(x, y - len, z, 0.1, len, 0.1, C.frost, { shape: 'round', ghost: true }));
    if (on) out.push(P(x, y + dia * 0.55, z, axis === 'x' ? 0.9 : dia * 0.9, dia * 0.5, axis === 'x' ? dia * 0.9 : 0.9, C.frost, { shape: 'round', ghost: true }));
  }
  return out;
}

export function floor06(kit: FloorKit): FloorContent {
  const rng = kit.rng, H = 12;
  const b: Block[] = kit.shell({ height: H, columns: 'none', lamps: false, wall: C.wall, floorColor: C.floor });
  for (const s of [-1, 1]) for (const z of [12.5, 25, 37.5]) b.push(...column(s * 13.9, z, H, C.coolant, 1.0));
  const spawns: FloorSpawn[] = [], pickups: FloorPickup[] = [];
  const add = (...list: Block[][]): void => { for (const l of list) for (const k of l) b.push(k); };
  const who = (): number => (rng.next() < 0.14 ? -1 : rng.int(0, 5)), state = (): number => (rng.next() < 0.1 ? 2 : rng.next() < 0.03 ? 3 : 0);

  // =================================================================================================================
  // THE NAVE: guide lights in the floor, two racks of pods three tiers high, galleries, a bridge and a balcony.
  // =================================================================================================================
  const T2 = 3.4, T3 = 6.8, Z0 = 15.4, Z1 = 40, BAL = 42.2, PX = 11.9;
  for (const s of [-1, 1]) b.push(P(s * 6.2, 0.003, 26, 0.12, 0.012, 34, C.coolant, LIT), P(s * 3, 0.003, 26, 0.06, 0.01, 34, C.floorLine, G));
  for (let z = 10; z < 44; z += 3) b.push(P(0, 0.003, z, 0.5, 0.012, 1.2, C.floorLine, G));
  // Strip lights high over the nave and a row of small cold lamps under each gallery edge.
  for (const z of [8, 19, 31, 43]) b.push(P(0, H - 0.26, z, 1.0, 0.14, 6.6, BK.ink, G), P(0, H - 0.3, z, 0.5, 0.07, 6, C.glassPale, { ...LIT, detail: true }));
  // Cut-throughs in each rack at ground level: pod slots 6 and 7 are a tunnel to the wing behind.
  const slotZ = (k: number): number => 16.3 + k * 1.72;
  for (const s of [-1, 1]) {
    const q: Q = s > 0 ? 3 : 1;
    // The spine of the rack: a wall of steel behind the pods, open at the tunnel.
    add(partition('z', s * 13.0, Z0 - 0.4, BAL, 9.9, C.podDark, [{ from: 26.3, to: 28.9, top: 3.0 }], 0.3));
    b.push(P(s * 13.0, 9.9, (Z0 - 0.4 + BAL) / 2, 0.5, 0.2, BAL - Z0 + 0.4, C.pod, G));
    b.push(P(s * 12.83, 3.08, 27.6, 0.03, 0.14, 2.6, C.coolant, { ...LIT, detail: true }), P(s * 11.6, 0.003, 27.6, 3.2, 0.012, 2.4, C.floorLine, G));
    // Flight one from the floor to the first gallery; flight two from the balcony up to the second.
    add(stairs(s * 9.6, 9, 0, T2, 2.2, 0, C.pod), stairs(s * 7.65, Z1, 2, T3 - T2, 1.7, T2, C.pod));
    for (const z of [33.8, 36.8, 39.8]) b.push(P(s * 6.95, 0, z, 0.16, T2 + 0.04, 0.16, C.podDark));
    // Galleries: deck under the walkway and the pods alike.
    add(deck(s > 0 ? 8.5 : -12.85, s > 0 ? 12.85 : -8.5, Z0, Z1, T2), deck(s > 0 ? 8.5 : -12.85, s > 0 ? 12.85 : -8.5, Z0, Z1, T3), deck(s > 0 ? 6.8 : -8.5, s > 0 ? 8.5 : -6.8, 31.9, 33.6, T3));
    add(railing('z', s * 8.56, Z0, 24, T2, C.coolant), railing('z', s * 8.56, 26, 33.6, T2, C.coolant));
    add(railing('z', s * 8.56, Z0, 31.9, T3, C.coolant), railing('z', s * 8.56, 33.6, Z1, T3, C.coolant), railing('z', s * 6.86, 31.9, 33.6, T3, C.coolant), railing('x', 31.96, s > 0 ? 6.8 : -8.5, s > 0 ? 8.5 : -6.8, T3, C.coolant));
    add(railing('x', Z0 + 0.06, s > 0 ? 8.5 : -11.1, s > 0 ? 11.1 : -8.5, T3, C.coolant), railing('x', Z1 - 0.06, s > 0 ? 8.5 : -11.1, s > 0 ? 11.1 : -8.5, T3, C.coolant));
    for (const z of [Z0 + 0.2, 20.5, 23.8, 26.2, 30, 33.4, 36.6, Z1 - 0.2]) b.push(P(s * 8.62, 0, z, 0.18, T3 - 0.2, 0.18, C.podDark));
    for (const y of [T2, T3]) b.push(P(s * 8.9, y - 0.27, (Z0 + Z1) / 2, 0.3, 0.06, Z1 - Z0 - 1, C.glassPale, { ...LIT, detail: true }));
    // Pods: fourteen to a tier, three tiers. One on the ground on the right stands open and empty.
    for (let t = 0; t < 3; t++) for (let k = 0; k < 14; k++) {
      if (t === 0 && (k === 6 || k === 7)) continue;
      if (t === 0 && s > 0 && k === 2) continue;
      add(place(pod(who(), state(), true), s * PX, slotZ(k), q, [0, T2, T3][t]!));
    }
    // The end of the rack, towards the lift: a wall the tier names are painted on.
    b.push(P(s * 11.95, 0, Z0 - 0.5, 2.1, 9.9, 0.2, C.podDark));
    // Coolant feed along the top of the rack, frosted over, with a drop to every other pod.
    add(frostPipe(rng, 'z', s * 11.9, Z0, Z1, 9.7, 0.4, H - 0.2));
  }
  for (const s of [-1, 1]) [1, 2, 3].forEach((n, t) => add(place(text(`${s > 0 ? 'B' : 'A'}${n}`, 0.6, C.ice, { ...LIT, detail: true }), s * 11.95, Z0 - 0.62, 2, [0, T2, T3][t]! + 1.7)));
  // Bridge across the middle and the balcony across the far end, both at the first gallery's height.
  add(deck(-8.5, 8.5, 24, 26, T2), railing('x', 24.06, -8.5, 8.5, T2, C.coolant), railing('x', 25.94, -8.5, 8.5, T2, C.coolant));
  for (const x of [-4.2, 4.2]) for (const z of [24.06, 25.94]) b.push(P(x, T2 + 1, z, 0.05, H - T2 - 1.6, 0.05, BK.ink, G));
  b.push(P(0, T2 - 0.26, 25, 16, 0.06, 0.3, C.glassPale, { ...LIT, detail: true }));
  add(deck(-12.85, 12.85, Z1, BAL, T2), railing('x', BAL - 0.06, -12.85, 12.85, T2, C.coolant), railing('x', Z1 + 0.06, -6.8, 6.8, T2, C.coolant));
  for (const x of [-6.6, 0, 6.6]) for (const z of [Z1 + 0.2, BAL - 0.2]) b.push(P(x, 0, z, 0.2, T2 - 0.2, 0.2, C.podDark));
  // The open pod (right rack, ground, third along): lid run up on its rails, warm inside, wet footprints leading away.
  const oz = slotZ(2);
  b.push(P(PX, 0, oz, 1.2, 0.22, 1.36, C.podDark), P(PX + 0.5, 0.22, oz, 0.2, 2.3, 1.2, C.pod), P(PX - 0.1, 0.22, oz - 0.55, 1.0, 2.3, 0.1, C.pod), P(PX - 0.1, 0.22, oz + 0.55, 1.0, 2.3, 0.1, C.pod), P(PX, 2.5, oz, 1.1, 0.16, 1.3, C.podDark));
  b.push(P(PX + 0.38, 0.4, oz, 0.04, 1.9, 0.8, C.warmLight, LIT), P(PX + 0.3, 0.24, oz, 0.5, 0.1, 0.9, 0x6a8ab0, { shape: 'round', ghost: true }), P(PX - 1.02, 0.4, oz + 0.64, 0.84, 1.92, 0.14, C.glass, { shape: 'round', glow: true }));
  b.push(P(PX - 0.62, 0.06, oz + 0.5, 0.03, 0.1, 0.12, C.warn, LIT), P(PX - 0.9, 0.004, oz, 1.2, 0.012, 1.4, 0x3d5a78, { shape: 'cyl', ghost: true }));
  pickups.push({ kind: 'item', id: 'drops', x: PX - 0.1, z: oz, y: 0.22 });
  const steps: [number, number][] = [[10.3, oz], [9.6, oz - 0.3], [8.9, oz - 0.1], [8.1, oz - 0.5], [7.5, oz - 0.9], [7.2, oz - 1.7], [7.0, oz - 2.6], [7.2, oz - 3.5], [7.0, oz - 4.5], [7.2, oz - 5.5], [7.0, oz - 6.6], [7.3, oz - 7.7], [7.2, oz - 8.9], [7.5, oz - 10.1], [7.6, oz - 11.2], [8.4, oz - 11.6], [9.4, oz - 11.9], [10.4, oz - 11.6], [11.4, oz - 12.1], [12.2, oz - 12.5], [12.6, oz - 13.6], [12.7, oz - 14.6], [12.6, oz - 13.2], [13.0, oz - 12.4], [13.8, oz - 12.3]];
  steps.forEach(([x, z], i) => b.push(P(x, 0.003, z, 0.14, 0.008, 0.26, 0x1c2836, { shape: 'round', ghost: true }), P(x + (i % 2 ? 0.06 : -0.06), 0.003, z + 0.2, 0.13, 0.008, 0.1, 0x1c2836, { shape: 'round', ghost: true })));
  // HUSH, hung over the way in.
  add(place(board(signLines('sign.f06.hush'), 0.9, C.ice, C.deep, true, C.podDark), 0, 11.2, 2, 6.6));
  for (const x of [-1.6, 1.6]) b.push(P(x, 8.1, 11.26, 0.04, H - 8.3, 0.04, BK.ink, G));
  // Frost on the floor: drifts along the foot of the racks and across the nave.
  for (let i = 0; i < 34; i++) { const z = rng.range(9, 47), x = rng.range(-10.4, 10.4); b.push(drift(x, z, rng.range(1.6, 4.2), rng.range(1.2, 3), rng.range(0.07, 0.17))); }
  for (const s of [-1, 1]) for (let z = 17; z < 40; z += 3.1) b.push(drift(s * 10.8, z + rng.range(-0.6, 0.6), 1.6, 2.6, 0.2));
  spawns.push({ kind: 'human', variant: 6, color: 0x9fc8e0, x: -9.8, z: 21.5, y: T2, pose: 'idle', yaw: -Math.PI / 2 }, { kind: 'alien', variant: 0, color: 0xff8f6a, x: 1.2, z: 41.4, y: T2, pose: 'wave', yaw: 0 });
  spawns.push({ kind: 'human', variant: 6, color: 0x9fc8e0, x: -2, z: 22 }, { kind: 'human', variant: 1, color: 0x7fa8d0, x: 3, z: 33 });
  pickups.push({ kind: 'health', x: 0, z: 25, y: T2 }, { kind: 'weapon', wid: 'freeze', x: 9.6, z: 38.6, y: T3 }, { kind: 'item', id: 'shrink', x: -9.6, z: 16.6, y: T3 });

  // =================================================================================================================
  // THE BIG SLEEPER (far wall): a vault the height of the hall, something very large asleep in it, one eye not quite shut.
  // =================================================================================================================
  const VZ = 47.2;
  b.push(P(0, 0, 48.7, 14, 10.6, 2.6, C.podDark), P(0, 10.6, 48.7, 14.4, 0.3, 2.9, C.pod, G), P(0, 0, VZ + 0.1, 14.4, 0.8, 0.5, C.pod), P(0, 1.0, VZ + 0.12, 11.4, 8.8, 0.3, C.glassDeep, { ...LIT, detail: true }));
  for (const s of [-1, 1]) b.push(P(s * 6.2, 0.8, VZ + 0.1, 1.0, 9.8, 0.5, C.pod), P(s * 6.2, 1.2, VZ - 0.16, 0.3, 8.6, 0.04, C.coolant, { ...LIT, detail: true }));
  for (const x of [-3.8, 0, 3.8]) b.push(P(x, 1.0, VZ - 0.06, 0.14, 8.8, 0.1, C.podDark, G));
  b.push(P(0, 9.8, VZ + 0.08, 11.6, 0.3, 0.44, C.pod, G), P(0, 5.3, VZ - 0.06, 11.4, 0.12, 0.1, C.podDark, G));
  // The sleeper: a round body, a head with two small horns and a nightcap, four arms folded, a bear under one of them.
  const SH = (x: number, y: number, w: number, h: number, shape: Block['shape'] = 'sphere', color: number = C.shade): Block => P(x, y, VZ - 0.04, w, h, 0.05, color, { shape, ghost: true, detail: true });
  b.push(SH(0, 1.0, 8.4, 5.6), SH(0.3, 5.2, 4.2, 3.6), SH(-1.0, 8.3, 0.5, 0.9, 'cone'), SH(1.9, 8.2, 0.5, 0.9, 'cone'));
  b.push(SH(0.9, 8.3, 2.2, 1.3, 'cone', 0x1c3a58), SH(1.9, 9.3, 0.5, 0.5, 'sphere', 0x1c3a58), SH(0.9, 8.2, 2.6, 0.3, 'round', 0x1c3a58));
  for (const [x, y, w, h] of [[-3.6, 3.2, 3.4, 1.0], [3.4, 3.4, 3.4, 1.0], [-3.0, 1.9, 3.8, 1.1], [3.0, 2.0, 3.6, 1.1]] as const) b.push(SH(x, y, w, h, 'round'));
  b.push(SH(-2.3, 3.6, 1.1, 1.3, 'sphere', 0x1c3a58), SH(-2.3, 4.7, 0.8, 0.8, 'sphere', 0x1c3a58), SH(-2.65, 5.3, 0.3, 0.3, 'sphere', 0x1c3a58), SH(-1.95, 5.3, 0.3, 0.3, 'sphere', 0x1c3a58));
  // Eyes: one shut, one open a crack.
  b.push(P(-0.6, 6.9, VZ - 0.08, 0.9, 0.06, 0.03, C.glass, G), P(1.2, 6.88, VZ - 0.08, 0.9, 0.12, 0.03, C.warn, { ...LIT, detail: true }), P(1.3, 6.88, VZ - 0.1, 0.14, 0.12, 0.03, BK.ink, G));
  // Frost creeping in from the corners of the glass, and the Zs.
  for (const [x, y, w, h] of [[-5.0, 1.1, 2.2, 1.6], [4.8, 1.0, 2.6, 1.3], [-5.2, 8.6, 1.8, 1.4], [5.0, 8.8, 2.2, 1.2], [-4.4, 9.2, 2.6, 0.7], [0.4, 1.0, 3.2, 0.6]] as const) b.push(P(x, y, VZ - 0.07, w, h, 0.05, C.frost, { shape: 'sphere', ghost: true, detail: true }));
  ([[3.3, 7.6, 0.4], [4.1, 8.3, 0.56], [5.0, 9.2, 0.76]] as const).forEach(([x, y, s]) => add(place(text('Z', s, C.glassPale, { ...LIT, detail: true }), x, VZ - 0.1, 2, y)));
  // Coolant towers either side, feed pipes into the roof, and frost at its feet.
  for (const s of [-1, 1]) {
    add(tank(s * 9.2, 47.6, 2.2, 9, C.coolant));
    add(frostPipe(rng, 'x', 47.6, s > 0 ? 9.2 : -33.5, s > 0 ? 33.5 : -9.2, 9.9, 0.5, H - 0.2));
    b.push(drift(s * 4, 45.9, 5, 2.4, 0.26), drift(s * 8.4, 45.2, 3.4, 2, 0.2));
    for (const [dx, h] of [[-0.5, 0.7], [0, 1.1], [0.45, 0.5]] as const) b.push(P(s * 7.4 + dx, 0, 46.3 + dx * 0.4, 0.3, h, 0.3, C.frost, { shape: 'cone', ghost: true }));
  }
  // The snooze button, under a cage on a post, and the notice.
  b.push(P(0, 0, 44.6, 0.9, 0.9, 0.9, C.podDark), P(0, 0.9, 44.6, 1.0, 0.08, 1.0, BK.hazard, G), P(0, 0.98, 44.6, 0.5, 0.18, 0.5, C.bad, { shape: 'dome', ...LIT, detail: true }));
  for (const [dx, dz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]] as const) b.push(P(dx, 0.98, 44.6 + dz, 0.04, 0.5, 0.04, C.podLight, G));
  b.push(P(0, 1.48, 44.6, 0.92, 0.04, 0.92, C.podLight, G));
  add(place(board(signLines('sign.f06.snooze'), 0.14, BK.ink, BK.hazard), 0, 44.14, 2, 0.3));
  add(place(board(signLines('sign.f06.do_not_wake'), 0.2, C.ice, C.deep, true, C.pod), -3.6, 46.9, 2, 1.5));
  b.push(P(-3.6, 0, 46.86, 0.1, 1.5, 0.1, C.podDark, G));

  // =================================================================================================================
  // THE WATCH DESK (near left): a raised floor under a wall of screens. One of the watch is asleep.
  // =================================================================================================================
  const WF = 0.9;
  add(deck(-34.9, -17.2, 0.3, 11, WF, WF, C.podDark), stairs(-15.2, 6, 3, WF, 2.4, 0, C.pod));
  b.push(P(-26, WF, 5.6, 17.4, 0.012, 10.4, 0x263242, G), P(-17.2, 0.3, 5.6, 0.04, 0.2, 10.7, C.coolant, { ...LIT, detail: true }), P(-26, 0.3, 11.01, 17.7, 0.2, 0.04, C.coolant, { ...LIT, detail: true }));
  add(railing('z', -17.26, 0.3, 4.8, WF, C.coolant), railing('z', -17.26, 7.2, 11, WF, C.coolant), railing('x', 10.94, -34.9, -17.2, WF, C.coolant));
  const up = (list: Block[]): Block[] => { for (const k of list) k.y += WF; return list; };
  for (const z of [2.4, 5.7, 9.0]) { add(up(desk(-28.4, z, 1, 2.3, C.coolant))); b.push(P(-26.9, WF, z, 0.5, 0.46, 0.5, C.pod, { shape: 'cyl' }), P(-26.9, WF + 0.46, z, 0.56, 0.08, 0.56, 0x3d5a78, { shape: 'cyl', ghost: true }), P(-26.62, WF + 0.5, z, 0.08, 0.5, 0.5, 0x3d5a78, { shape: 'round', ghost: true })); }
  add(up(desk(-22.4, 5.7, 1, 3.4, C.warn)));
  b.push(P(-20.9, WF, 5.7, 0.5, 0.46, 0.5, C.pod, { shape: 'cyl' }), P(-20.9, WF + 0.46, 5.7, 0.56, 0.08, 0.56, 0x3d5a78, { shape: 'cyl', ghost: true }));
  // The wall of screens (west wall): four traces, and over them the board with a lamp for every pod.
  [1.8, 4.4, 7.0, 9.6].forEach((z, i) => {
    b.push(P(-34.86, WF + 1.5, z, 0.14, 1.9, 2.3, BK.ink, G), P(-34.78, WF + 1.6, z, 0.03, 1.7, 2.1, 0x10283c, { ...LIT, detail: true }));
    add(place(trace(1.8, [C.ok, C.ok, C.warn, C.ok][i]!, i === 1), -34.75, z, 1, WF + 2.0), place(trace(1.8, C.coolant, i === 3), -34.75, z, 1, WF + 1.4));
  });
  b.push(P(-34.86, WF + 3.7, 5.7, 0.14, 2.6, 10.2, BK.ink, G));
  for (let r = 0; r < 6; r++) for (let c = 0; c < 28; c++) {
    const v = rng.next(), col = r === 2 && c === 19 ? C.bad : v < 0.08 ? C.warn : v < 0.16 ? BK.dim : C.ok;
    b.push(P(-34.78, WF + 3.9 + r * 0.38, 0.9 + c * 0.355, 0.03, 0.24, 0.24, col, col === BK.dim ? G : { ...LIT, detail: true }));
  }
  add(place(board(signLines('sign.f06.all_asleep'), 0.26, C.ok, C.deep, true), -34.93, 5.7, 1, WF + 6.1));
  // Clutter: mugs, a thermos, a pillow on the desk under the sleeping watchman, a potted fern that has frozen solid.
  b.push(P(-27.9, WF + 0.95, 5.2, 0.6, 0.16, 0.4, C.cream, { shape: 'round', ghost: true }), P(-22.0, WF + 0.95, 4.6, 0.1, 0.14, 0.1, C.cream, { shape: 'cyl', ghost: true }), P(-22.1, WF + 0.95, 6.9, 0.12, 0.34, 0.12, C.bad, { shape: 'cyl', ghost: true }), P(-28.0, WF + 0.95, 9.4, 0.1, 0.14, 0.1, C.cream, { shape: 'cyl', ghost: true }));
  b.push(P(-18.2, WF, 9.9, 0.6, 0.5, 0.6, 0x6a5a4a, { shape: 'cyl' }), P(-18.2, WF + 0.5, 9.9, 0.9, 1.1, 0.9, C.ice, { shape: 'cone', ghost: true }), P(-18.2, WF + 1.0, 9.9, 0.5, 0.9, 0.5, C.frost, { shape: 'cone', ghost: true }));
  add(up(lockers(-33.2, 0.62, 0, 5, C.pod)));
  add(place(text('ZZ', 0.2, C.glassPale, LIT), -26.9, 5.7, 1, WF + 1.9));
  spawns.push({ kind: 'human', variant: 2, color: 0x3d5a78, x: -26.9, z: 5.7, y: WF + 0.54, pose: 'sit', yaw: -Math.PI / 2 }, { kind: 'human', variant: 6, color: 0x9fc8e0, x: -26.9, z: 9.0, y: WF + 0.54, pose: 'sit', yaw: -Math.PI / 2 }, { kind: 'alien', variant: 1, color: 0x7dffb0, x: -20.4, z: 3.4, y: WF, pose: 'talk', yaw: -Math.PI / 2 });
  pickups.push({ kind: 'item', id: 'turbo', x: -31.5, z: 9.2, y: WF });
  // Under the gallery stairs on this side: spare lids and crated parts.
  b.push(P(-15.4, 0, 12.6, 0.3, 1.9, 0.84, C.glass, { shape: 'round', glow: true }), P(-15.0, 0, 12.7, 0.3, 1.9, 0.84, C.glassDeep, { shape: 'round', glow: true }), P(-15.2, 0, 13.6, 1.0, 0.6, 0.8, C.pod));

  // =================================================================================================================
  // THE DEFROST BAY (near right): the one warm room. Heat lamps, blankets, cocoa, and the newly woken.
  // =================================================================================================================
  const DX = 14.6, DZ = 15;
  add(partition('z', DX, 0, DZ + 0.15, 3.4, C.warmWall, [{ from: 5.9, to: 8.3, top: 2.6 }, { from: 10, to: 13, top: 2.4, bottom: 1.1 }], 0.3), partition('x', DZ, DX, 35, 3.4, C.warmWall, [{ from: 22, to: 24.4, top: 2.6 }, { from: 28.6, to: 33, top: 2.4, bottom: 1.1 }], 0.3));
  b.push(P(24.8, 0.003, 7.5, 20.2, 0.012, 14.8, C.tile, G));
  for (let x = 16; x < 35; x += 1.5) b.push(P(x, 0.005, 7.5, 0.03, 0.01, 14.6, 0x6a3d32, G));
  for (let z = 1.5; z < 15; z += 1.5) b.push(P(24.8, 0.005, z, 20, 0.01, 0.03, 0x6a3d32, G));
  b.push(P(24.8, 0.006, 7.6, 7, 0.012, 4.4, 0xc86a4a, { shape: 'round', ghost: true }), P(24.8, 0.01, 7.6, 6, 0.012, 3.4, 0xe0a06a, { shape: 'round', ghost: true }));
  // Heat lamps on a frame over the room.
  for (const z of [3, 7.5, 12]) { b.push(P(24.8, 3.3, z, 20, 0.12, 0.6, BK.ink, G), P(24.8, 3.24, z, 18, 0.06, 0.36, C.warm, { ...LIT, detail: true })); for (const x of [18, 24.8, 31.6]) b.push(P(x, 3.42, z, 0.05, H - 3.6, 0.05, BK.ink, G)); }
  // Signs: over the door towards the nave, and inside.
  add(place(board(signLines('sign.f06.thaw'), 0.44, C.warm, 0x2a1c14, true), DX - 0.16, 7.1, 3, 2.75), place(board(signLines('sign.f06.welcome_back'), 0.2, C.cocoa, C.cream), 26.45, 14.84, 2, 1.4));
  // Cocoa: a counter on the lift wall with two urns, mugs steaming, tins.
  b.push(P(19.6, 0, 0.75, 7, 0.9, 0.9, C.cocoa), P(19.6, 0.9, 0.75, 7.2, 0.06, 1.0, C.cream));
  for (const x of [17.4, 19.2]) b.push(P(x, 0.96, 0.6, 0.6, 0.9, 0.6, BK.steelLight, { shape: 'cyl' }), P(x, 1.86, 0.6, 0.5, 0.2, 0.5, BK.steelDark, { shape: 'dome', ghost: true }), P(x, 1.1, 0.92, 0.1, 0.1, 0.1, BK.red, G), P(x + 0.2, 1.3, 0.9, 0.06, 0.4, 0.03, C.warm, LIT));
  for (const x of [20.4, 20.9, 21.5, 22.2]) b.push(P(x, 0.96, 0.8 + (x % 0.3), 0.14, 0.16, 0.14, C.cream, { shape: 'cyl', ghost: true }), P(x, 1.1, 0.8 + (x % 0.3), 0.11, 0.03, 0.11, C.cocoa, { shape: 'cyl', ghost: true }), P(x, 1.22, 0.8 + (x % 0.3), 0.14, 0.14, 0.14, 0xf0ece4, { shape: 'sphere', ghost: true }), P(x + 0.05, 1.42, 0.8 + (x % 0.3), 0.2, 0.18, 0.2, 0xf0ece4, { shape: 'sphere', ghost: true }));
  for (const [x, c] of [[16.4, C.bad], [16.75, 0x4a7ab0], [22.9, C.warn]] as const) b.push(P(x, 0.96, 0.45, 0.24, 0.34, 0.24, c, { shape: 'cyl', ghost: true }));
  add(place(board(signLines('sign.f06.cocoa'), 0.22, C.cream, C.cocoa), 19.6, 0.12, 0, 2.2));
  pickups.push({ kind: 'health', x: 21.2, z: 1.9 }, { kind: 'health', x: 30.4, z: 7.6 });
  // Recliners along the east wall, each with a blanket; two benches back to back in the middle; foot baths.
  [2.4, 5.2, 8.0, 10.8].forEach((z, i) => {
    b.push(P(32.6, 0, z, 2.2, 0.4, 0.9, C.cocoa), P(33.9, 0.4, z, 0.5, 0.7, 0.9, C.cocoa, { shape: 'round' }), P(33.7, 0.9, z, 0.3, 0.2, 0.6, C.cream, { shape: 'round', ghost: true }));
    if (i !== 1) b.push(P(32.4, 0.4, z, 1.7, 0.16, 0.94, [0xc8504a, 0, 0x4a7ab0, 0x5a9a6a][i]!, { shape: 'round', ghost: true }));
    b.push(P(31.2, 0, z + 0.5, 0.5, 0.26, 0.4, BK.steelLight, { shape: 'round' }), P(31.2, 0.26, z + 0.5, 0.4, 0.02, 0.3, 0x8fd8e8, LIT));
  });
  b.push(P(32.5, 0.56, 5.3, 0.8, 0.2, 0.6, 0xd9a03a, { shape: 'round', ghost: true }));
  for (const s of [-1, 1]) b.push(P(24.8, 0, 7.6 + s * 0.36, 4.4, 0.46, 0.6, C.cocoa), P(24.8, 0.46, 7.6 + s * 0.36, 4.3, 0.08, 0.56, 0xc86a4a, { shape: 'round', ghost: true }));
  b.push(P(24.8, 0.46, 7.6, 4.4, 0.6, 0.14, C.cocoa));
  // Blanket shelves on the north wall, a radiator by the door, slippers in a row.
  add(rack(18.4, 14.4, 2, 4, 2.2, 3));
  for (let k = 1; k <= 3; k++) for (let i = 0; i < 5; i++) { if ((k + i) % 4 === 0) continue; b.push(P(16.9 + i * 0.76, k === 1 ? 0.18 : (2.2 * (k - 1)) / 3 + 0.06, 14.4, 0.66, 0.2 + ((i + k) % 3) * 0.1, 0.5, [0xc8504a, 0x4a7ab0, 0x5a9a6a, 0xd9a03a, 0xb48cff][(i + k) % 5]!, { shape: 'round', ghost: true })); }
  for (let k = 0; k < 9; k++) b.push(P(DX + 0.34, 0.14, 1.2 + k * 0.2, 0.2, 0.9, 0.12, C.cream, { shape: 'round', ghost: true }));
  b.push(P(DX + 0.34, 0, 2.0, 0.26, 1.1, 2.0, C.cream, { ghost: false }), P(DX + 0.3, 1.1, 2.0, 0.4, 0.03, 2.1, C.warm, LIT));
  for (let k = 0; k < 6; k++) for (const d of [-0.07, 0.07]) b.push(P(DX + 0.5, 0, 9 + k * 0.5 + d, 0.26, 0.08, 0.1, [0xc8504a, 0x4a7ab0, 0xd9a03a][k % 3]!, { shape: 'round', ghost: true }));
  // A clock that shows how long you were out (it has run out of digits), and a mirror nobody likes.
  b.push(P(34.92, 1.9, 13.2, 0.1, 0.9, 1.9, BK.ink, G));
  add(place(text('99999', 0.4, C.bad, LIT), 34.86, 13.2, 3, 2.15), place(text(signText('sign.f06.days'), 0.14, C.cream), 34.86, 13.2, 3, 1.95));
  b.push(P(26.5, 1.2, 0.12, 1.2, 1.6, 0.06, C.podLight, G), P(26.5, 1.26, 0.16, 1.06, 1.48, 0.03, 0xb8d0d8, G));
  spawns.push({ kind: 'human', variant: 0, color: 0xbfe6ff, x: 23.6, z: 7.2, y: 0.54, pose: 'cower', yaw: Math.PI }, { kind: 'human', variant: 4, color: 0xc8504a, x: 25.8, z: 8.1, y: 0.54, pose: 'sit', yaw: 0 }, { kind: 'alien', variant: 0, color: 0x9fd8f5, x: 32.4, z: 5.2, y: 0.5, pose: 'sit', yaw: -Math.PI / 2 });
  spawns.push({ kind: 'human', variant: 3, color: 0xf4e8d2, x: 19.6, z: 1.9, pose: 'idle', yaw: 0 }, { kind: 'human', variant: 5, color: 0x9fc8e0, x: 28, z: 11 });
  // Outside the door: a vending machine the footprints visited first.
  b.push(P(13.9, 0, 4.6, 0.9, 2.0, 1.2, 0x3d5a78), P(13.42, 0.5, 4.6, 0.04, 1.3, 0.9, C.warmLight, LIT), P(13.4, 0.2, 4.6, 0.04, 0.2, 0.6, BK.ink, G));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) b.push(P(13.39, 0.7 + r * 0.38, 4.3 + c * 0.3, 0.03, 0.22, 0.16, [C.bad, C.ok, C.warn, C.coolant][(r + c) % 4]!, G));

  // =================================================================================================================
  // RIGHT WING: bed pods in rows, pods up the side wall, then left luggage and the pets.
  // =================================================================================================================
  for (const z of [18.2, 21.2, 24.2, 30.8, 33.8, 36.8]) for (const x of [18.2, 22.8, 27.4]) {
    const w = z === 33.8 && x === 22.8 ? -1 : who();
    add(place(bed(w, state()), x, z, 0));
    // A snore meter on a stalk over one of them: the same reading on both faces.
    if (z === 21.2 && x === 27.4) {
      b.push(P(x - 0.4, 1.1, z, 0.05, 0.36, 0.05, C.podLight, G), P(x - 0.4, 1.44, z, 1.0, 0.4, 0.05, C.deep, G));
      add(place(text('ZZZ', 0.24, C.glassPale, LIT), x - 0.4, z + 0.02, 0, 1.52), place(text('ZZZ', 0.24, C.glassPale, LIT), x - 0.4, z - 0.02, 2, 1.52));
    }
  }
  // The empty one has its lid propped open and a teddy left behind.
  b.push(P(22.8, 1.1, 34.3, 2.2, 0.9, 0.12, C.glass, { shape: 'round', ...LIT }), P(22.4, 1.1, 33.8, 0.3, 0.34, 0.26, 0xb07a4a, { shape: 'sphere', ghost: true }), P(22.4, 1.4, 33.8, 0.22, 0.22, 0.2, 0xb07a4a, { shape: 'sphere', ghost: true }));
  for (const s of [-1, 1]) {
    const q: Q = s > 0 ? 3 : 1;
    for (let t = 0; t < 3; t++) {
      if (t) b.push(P(s * 33.85, t * 2.9 - 0.2, 27, 1.5, 0.2, 21, C.podDark, G));
      for (let k = 0; k < 11; k++) {
        const z = 17.4 + k * 1.92;
        if (Math.abs(z - 25) < 1.2) continue;
        add(place(pod(who(), state(), false), s * 33.9, z, q, t * 2.9));
      }
    }
    b.push(P(s * 34.3, 8.5, 27, 0.3, 0.3, 21, C.pod, G), P(s * 33.3, 8.36, 27, 0.2, 0.06, 20, C.glassPale, { ...LIT, detail: true }));
    add(frostPipe(rng, 'z', s * 33.6, 16, 38, 9.0, 0.34, H - 0.2));
    for (let i = 0; i < 9; i++) b.push(drift(s * rng.range(15.5, 32), rng.range(17, 37), rng.range(1.6, 3.6), rng.range(1.2, 2.6), rng.range(0.07, 0.16)));
    for (const z of [19.5, 27.6, 35.4]) b.push(P(s * 24, H - 0.26, z, 6.6, 0.14, 1.0, BK.ink, G), P(s * 24, H - 0.3, z, 6, 0.07, 0.5, C.glassPale, { ...LIT, detail: true }));
  }
  // A rolling ladder against the wall pods, and a drip cart in the cross aisle.
  for (const dz of [-0.3, 0.3]) b.push(P(32.6, 0, 31.2 + dz, 0.08, 5.6, 0.08, C.podLight, G));
  for (let y = 0.4; y < 5.6; y += 0.4) b.push(P(32.6, y, 31.2, 0.05, 0.05, 0.6, C.podLight, G));
  b.push(P(32.5, 0, 31.2, 0.7, 0.2, 0.9, C.podDark), P(20.4, 0, 27.6, 0.9, 0.8, 0.6, C.pod), P(20.4, 0.8, 27.6, 0.06, 1.2, 0.06, C.podLight, G), P(20.4, 1.8, 27.6, 0.24, 0.36, 0.16, C.ok, { shape: 'round', ...LIT }), P(20.7, 0.8, 27.6, 0.2, 0.26, 0.2, C.coolant, { shape: 'cyl', ...LIT }));
  spawns.push({ kind: 'human', variant: 6, color: 0x9fc8e0, x: 21.2, z: 26.6, pose: 'idle', yaw: Math.PI }, { kind: 'wizard', variant: 2, color: 0x4a5a9a, x: 29.5, z: 27.6 });
  // Left luggage (far right corner): lockers on the far wall, a double row standing free, cases stacked like stairs.
  const LZ = 38.6;
  add(partition('x', LZ, 14.6, 35, 2.6, C.wall, [{ from: 24, to: 26.6, top: 2.6 }, { from: 29.4, to: 32, top: 2.6 }], 0.24));
  add(lockers(17.4, 49.2, 2, 6, C.pod), lockers(25, 49.2, 2, 8, C.podLight), lockers(32.6, 49.2, 2, 4, C.pod), lockers(23, 44.25, 0, 10, C.podLight), lockers(23, 43.75, 2, 10, C.pod));
  b.push(P(23, 1.9, 44, 5.04, 0.06, 1.04, C.podDark));
  const cases: [number, number, number][] = [[28.4, 0.4, 0xc8504a], [27.6, 0.8, 0x4a7ab0], [26.8, 1.2, 0xd9a03a], [26.0, 1.6, 0x5a9a6a]];
  for (const [x, top, c] of cases) for (let y = 0; y < top - 0.01; y += 0.4) b.push(P(x, y, 44, 0.8, 0.4, 1.2, y + 0.4 >= top - 0.01 ? c : [0x6a4a36, 0x3d5a78, 0x8a6ab0][Math.round(y * 5 + x) % 3]!, { shape: 'round' }), P(x, y + 0.14, 44 - 0.61, 0.3, 0.1, 0.03, BK.ink, G), P(x, y + 0.02, 44, 0.82, 0.03, 1.22, BK.ink, G));
  pickups.push({ kind: 'star', x: 22.4, z: 44, y: 1.96 });
  for (const [x, z, c, s] of [[30.6, 41.6, 0x8a6ab0, 1], [31.4, 42.5, 0x6a4a36, 0.8], [30.4, 47.2, 0x4a7ab0, 0.9], [19, 46.8, 0xc8504a, 0.8], [16.4, 41.2, 0xd9a03a, 1.1]] as const) b.push(P(x, 0, z, 0.9 * s, 0.6 * s, 0.4 * s, c, { shape: 'round' }), P(x, 0.6 * s, z, 0.3 * s, 0.08, 0.06, BK.ink, G));
  add(place(board(signLines('sign.f06.left_luggage'), 0.22, C.ice, C.deep, true), 27.9, LZ - 0.14, 2, 1.9));
  // A shelf of alarm clocks, every one of them confiscated, and the pets, napping free of charge.
  add(rack(34.3, 43, 3, 4.4, 2.2, 3));
  for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) { if ((i * 3 + k) % 5 === 0) continue; const z = 41.2 + i * 0.72, y = (k === 0 ? 0.18 : (2.2 * k) / 3 + 0.06); b.push(P(34.3, y, z, 0.2, 0.34, 0.34, [C.bad, C.warn, C.coolant, C.cream][(i + k) % 4]!, { shape: 'sphere', ghost: true }), P(34.19, y + 0.07, z, 0.03, 0.2, 0.2, C.cream, { shape: 'sphere', ghost: true }), P(34.3, y + 0.32, z, 0.06, 0.08, 0.24, BK.steelLight, G)); }
  b.push(P(19.6, 0, 39.5, 7, 0.8, 0.9, C.podDark));
  ([[16.9, 0], [18.2, 1], [19.5, 2], [20.8, 3], [22.1, 4]] as const).forEach(([x, k]) => {
    b.push(P(x, 0.8, 39.5, 0.9, 0.16, 0.8, C.pod, G), P(x, 0.96, 39.5, 0.8, 0.8, 0.7, C.glass, { shape: 'round', ...LIT, detail: true }), P(x + 0.3, 0.84, 39.92, 0.08, 0.08, 0.03, C.ok, LIT));
    const z = 39.87, sh: Partial<Block> = { ghost: true };
    if (k === 0) b.push(P(x, 1.06, z, 0.4, 0.3, 0.03, C.shade, { shape: 'sphere', ...sh }), P(x - 0.12, 1.3, z, 0.12, 0.16, 0.03, C.shade, { shape: 'cone', ...sh }), P(x + 0.12, 1.3, z, 0.12, 0.16, 0.03, C.shade, { shape: 'cone', ...sh }), P(x + 0.26, 1.1, z, 0.05, 0.3, 0.03, C.shade, sh));
    if (k === 1) b.push(P(x, 1.06, z, 0.5, 0.5, 0.03, C.glassPale, { shape: 'sphere', ...sh }), P(x + 0.02, 1.24, z - 0.01, 0.2, 0.12, 0.03, C.warn, { shape: 'sphere', ...sh }), P(x - 0.1, 1.25, z - 0.01, 0.1, 0.1, 0.03, C.warn, { shape: 'cone', ...sh }));
    if (k === 2) b.push(P(x, 1.02, z, 0.44, 0.3, 0.03, 0x4a5462, { shape: 'dome', ...sh }));
    if (k === 3) b.push(P(x, 1.04, z, 0.26, 0.34, 0.03, C.shade, { shape: 'sphere', ...sh }), P(x, 1.34, z, 0.18, 0.18, 0.03, C.shade, { shape: 'sphere', ...sh }), P(x + 0.12, 1.4, z, 0.12, 0.05, 0.03, C.warn, sh));
    if (k === 4) b.push(P(x, 1.02, z, 0.5, 0.24, 0.03, C.shade, { shape: 'dome', ...sh }), P(x + 0.16, 1.2, z, 0.03, 0.2, 0.03, C.shade, sh), P(x + 0.24, 1.2, z, 0.03, 0.16, 0.03, C.shade, sh));
  });
  add(place(board(signLines('sign.f06.pets_nap_free'), 0.16, C.cream, C.podDark), 19.6, LZ + 0.14, 0, 2.0));
  add(place(text(signText('sign.f06.rock'), 0.08, C.cream), 19.5, 39.96, 0, 0.84));
  for (const x of [20, 26]) b.push(P(x, H - 0.26, 44, 5.6, 0.14, 1.0, BK.ink, G), P(x, H - 0.3, 44, 5, 0.07, 0.5, C.glassPale, { ...LIT, detail: true }));
  spawns.push({ kind: 'human', variant: 4, color: 0x8a6ab0, x: 17.2, z: 41.2, pose: 'idle', yaw: Math.PI }, { kind: 'slug', variant: 0, color: 0x9fd8f5, x: 31, z: 45 });
  pickups.push({ kind: 'item', id: 'leaf', x: 33.2, z: 47.4 });

  // =================================================================================================================
  // LEFT WING: the deep tanks (visitors who do not sleep lying down), then the coolant plant in the far corner.
  // =================================================================================================================
  for (const z of [18.6, 23, 31.6, 36]) for (const x of [-18.6, -23.6, -28.6]) {
    const odd = (Math.round(x) + Math.round(z)) % 3 === 0;
    add(tank(x, z, 1.9, 3.6, odd ? 0x6ad0b0 : C.glass));
    b.push(P(x, 0.004, z, 3, 0.012, 3, C.floorLine, { shape: 'cyl', ghost: true }));
    // What floats in it, as a shadow on the side that faces the aisle to the east.
    const f = x + 0.97, sh: Partial<Block> = { ghost: true };
    b.push(P(f, 1.5, z, 0.03, 0.9, 0.7, C.shade, { shape: 'sphere', ...sh }), P(f, 2.3, z + 0.1, 0.03, 0.5, 0.44, C.shade, { shape: 'sphere', ...sh }));
    for (const [dz, h] of [[-0.24, 0.7], [-0.06, 0.9], [0.14, 0.6], [0.3, 0.8]] as const) b.push(P(f, 1.56 - h, z + dz, 0.03, h, 0.07, C.shade, { shape: 'round', ...sh }));
    if (odd) b.push(P(f + 0.012, 2.52, z + 0.04, 0.02, 0.1, 0.12, C.warn, { shape: 'sphere', ...LIT }), P(f + 0.012, 2.52, z + 0.22, 0.02, 0.1, 0.12, C.warn, { shape: 'sphere', ...LIT }));
  }
  add(desk(-16.2, 27.6, 3, 2.2, C.coolant), place(board(signLines('sign.f06.deep_tanks'), 0.2, C.ice, C.deep, true), -13.17, 21, 3, 2.2));
  spawns.push({ kind: 'alien', variant: 2, color: 0x6ad0b0, x: -21, z: 27.4 }, { kind: 'human', variant: 6, color: 0x9fc8e0, x: -17.3, z: 27.6, pose: 'idle', yaw: Math.PI / 2 });
  // The coolant plant: three frosted tanks, two compressors with fans, a leak that has grown a little forest of ice.
  const PZ = 38.6;
  add(partition('x', PZ, -35, -14.6, 1.2, C.podDark, [{ from: -27, to: -23.6, top: 1.2 }], 0.24));
  for (const x of [-34, -30.4, -20.2, -15.4]) b.push(P(x, 1.2, PZ, 0.1, 1.6, 0.1, BK.hazard, G));
  b.push(P(-32.2, 2.7, PZ, 3.7, 0.08, 0.08, BK.hazard, G), P(-17.8, 2.7, PZ, 4.9, 0.08, 0.08, BK.hazard, G));
  for (const x of [-31.4, -26.6, -21.8]) {
    add(drum(x, 0, 46.8, 3.6, 0.5, C.podDark), drum(x, 0.5, 46.8, 3.4, 7.2, C.podLight));
    for (const y of [1.6, 4.2, 6.8]) b.push(P(x, y, 46.8, 3.5, 0.16, 3.5, C.podDark, { shape: 'cyl', ghost: true, detail: true }));
    b.push(P(x, 7.7, 46.8, 3.4, 2.0, 3.4, C.frost, { shape: 'dome', ghost: true, detail: true }), P(x, 8.6, 46.8, 0.5, H - 8.8, 0.5, C.podLight, { shape: 'cyl', ghost: true, detail: true }));
    b.push(P(x - 0.5, 1.0, 45.06, 0.2, 5.2, 0.06, BK.ink, G), P(x - 0.5, 1.06, 45.03, 0.12, 5.08 * (x < -30 ? 0.8 : x < -25 ? 0.34 : 0.62), 0.03, C.coolant, { ...LIT, detail: true }));
    b.push(P(x + 0.6, 2.6, 45.12, 0.8, 0.6, 0.1, C.frost, { shape: 'sphere', ghost: true }), P(x, 5.4, 45.1, 1.6, 1.0, 0.08, C.frost, { shape: 'sphere', ghost: true }));
  }
  add(place(text('1', 0.9, C.deep), -30.7, 45.07, 2, 3.4), place(text('2', 0.9, C.deep), -25.9, 45.07, 2, 3.4), place(text('3', 0.9, C.deep), -21.1, 45.07, 2, 3.4));
  for (const x of [-31, -22.4]) {
    b.push(P(x, 0, 41.4, 3.2, 0.3, 1.8, C.podDark), P(x, 0.3, 41.4, 2.8, 1.5, 1.5, C.pod, { shape: 'round' }), P(x - 0.6, 0.6, 40.63, 1.1, 1.1, 0.06, BK.ink, { shape: 'sphere', ghost: true }), P(x - 0.6, 1.0, 40.6, 0.3, 0.3, 0.06, C.podLight, { shape: 'sphere', ghost: true }));
    for (const a of [0, 1, 2]) b.push(P(x - 0.6 + Math.sin(a * 2.1) * 0.28, 1.06 + Math.cos(a * 2.1) * 0.28, 40.61, 0.14, 0.34, 0.03, C.podLight, { shape: 'sphere', ghost: true }));
    b.push(P(x + 0.9, 1.2, 40.63, 0.5, 0.3, 0.04, C.coolant, LIT), P(x + 0.9, 0.8, 40.63, 0.14, 0.14, 0.04, C.ok, LIT), P(x + 1.1, 0.8, 40.63, 0.14, 0.14, 0.04, C.warn, LIT), P(x, 1.8, 41.4, 0.4, 8.0, 0.4, C.podLight, { shape: 'cyl', ghost: true }));
  }
  // The leak.
  b.push(P(-17.2, 0.004, 44.6, 3.4, 0.02, 2.6, C.coolant, { shape: 'cyl', ...LIT }), P(-18.6, 0.004, 43.4, 1.4, 0.02, 1.2, C.coolant, { shape: 'cyl', ...LIT }), P(-17.4, 3.0, 45.6, 0.1, 3.4, 0.1, C.coolant, { shape: 'round', ...LIT }), P(-17.4, 6.4, 45.6, 0.3, 0.3, 0.3, C.podLight, { shape: 'sphere', ghost: true, detail: true }));
  for (let i = 0; i < 11; i++) { const a = i * 2.4, d = 0.5 + (i % 4) * 0.42, s = 0.3 + ((i * 7) % 5) * 0.16; b.push(P(-17.2 + Math.sin(a) * d * 1.2, 0, 44.6 + Math.cos(a) * d, s * 0.6, s * 2.2, s * 0.6, i % 3 ? C.ice : C.frost, { shape: 'cone', ghost: s < 0.6 })); }
  b.push(P(-15.2, 0, 42.2, 0.4, 0.05, 0.4, BK.ink, G), P(-15.2, 0.05, 42.2, 0.32, 0.6, 0.32, BK.hazard, { shape: 'cone' }));
  add(place(board(signLines('sign.f06.mind_the'), 0.2, BK.ink, BK.hazard), -15.4, PZ - 0.14, 2, 1.3));
  add(frostPipe(rng, 'x', 44, -33.5, -13.4, 8.6, 0.46, H - 0.2), frostPipe(rng, 'z', -26.6, 39, 46, 9.3, 0.4, H - 0.2));
  for (let i = 0; i < 8; i++) b.push(drift(rng.range(-33, -16), rng.range(39.6, 44.4), rng.range(1.8, 3.6), rng.range(1.2, 2.4), rng.range(0.1, 0.2)));
  for (const x of [-30, -20]) b.push(P(x, H - 0.26, 43, 5.6, 0.14, 1.0, BK.ink, G), P(x, H - 0.3, 43, 5, 0.07, 0.5, C.coolant, { ...LIT, detail: true }));
  spawns.push({ kind: 'robot', variant: 1, color: 0x8194ab, x: -27, z: 43.4 }, { kind: 'slug', variant: 1, color: 0xbfe6ff, x: -19, z: 41 });
  pickups.push({ kind: 'weapon', wid: 'arc', x: -33.4, z: 43.6 }, { kind: 'health', x: -24.4, z: 48.9 });

  return {
    blocks: b, spawns, pickups,
    blurb: 'bunker.sleep.blurb',
    light: { sky: 0x060b14, ambient: 0x9cc0e8, ambientK: 0.74, bounce: 0x1c2c44, key: 0xcfe6ff, keyK: 0.36 },
  };
}
