import type { Block } from '../blocks';
import { drum } from '../kit';
import { BK, G, LIT, P, barrel, catwalk, console as desk, crate, crates, hazard, lightStrip, lockers, panel, partition, place, railing, riser, stairs, type FloorContent, type FloorKit, type FloorPickup, type FloorRide, type FloorSpawn } from './kit';
import { disc, dots, letters, pixels, signboard } from './f09';
import { signLines, signText } from '../../i18n';

/**
 * B10, THE CORE. The bottom of the bunker: dark red steel, hazard paint, and one very bright thing in the middle.
 *
 *   the reactor     a lit column, floor to roof, at (0, 25). There is no digging below a floor here, so the pit is made
 *                   the other way round: a terrace 2.64 m high (x -12..12, z 13..37) stands round a square well whose
 *                   bottom is the hall floor. A ring walk hangs round the column at terrace height, on four bridges.
 *                   Two stairs up from the lobby (x -5 and 5), one down to the hangar, one to the towers; three
 *                   tunnels (south at x 0, straight ahead of the lift; west and east at z 25) run through the terrace
 *                   into the well, which is the way out for anybody who jumps in.
 *   west            three coolant towers, pipes overhead, a gantry at 4.2 m along them (stairs by the lift wall)
 *   east            the control room on legs at terrace height: window wall to the reactor, a bridge across, map
 *                   screens, desks; under it the machine racks
 *   far end, east   the hangar bay: a half-built ship on jacks under a crane, scaffold beside it, the spare saucer
 *   far end, west   spent fuel in drums, and the crew's corner with the sign nobody wants to update
 *
 * Coordinates are local: the lift door is at the origin, +z runs into the hall (x -35..35, z 0..50). See ../bunker.ts.
 */

const K = {
  wall: 0x3d3139, wallDark: 0x271f26, floor: 0x2c2a33, deck: 0x4a4550, steel: 0x6c7180, steelDark: 0x383b46, steelLight: 0x9aa0ad,
  core: 0xa8fbff, coreHot: 0xf2ffff, coolant: 0x35d6e8, coolDark: 0x1c7f96, warn: 0xff4030, amber: 0xffb347, ink: 0x17141a,
  hull: 0xe8e2d6, hullRed: 0xd8443a, primer: 0xc9803a, tower: 0x8d8791, towerDark: 0x6e6872, sofa: 0x4a7a6a, suit: 0xf2c84b, sea: 0x10222c,
} as const;

/** Terrace height, the reactor's place, half the terrace and half the well. */
const T = 2.64, CX = 0, CZ = 25, TR = 12, PR = 7.5, RING0 = 2.6, RING1 = 4.4;

/** A warning beacon on a post: a red lamp in a cage. The post is solid. */
function beacon(x: number, z: number, h = 2.2, y0 = 0): Block[] {
  return [P(x, y0, z, 0.14, h, 0.14, K.steelDark), P(x, y0, z, 0.4, 0.08, 0.4, K.steelDark, G), P(x, y0 + h, z, 0.34, 0.34, 0.34, K.warn, { shape: 'sphere', ghost: true, glow: true, detail: true }), P(x, y0 + h + 0.3, z, 0.38, 0.06, 0.38, K.steelDark, { shape: 'cyl', ghost: true })];
}

/** A coolant tower: a waisted concrete stack 9 m tall, a lit pool in its mouth, steam, its number on the side that faces the hall. */
function tower(x: number, z: number, n: number): Block[] {
  const out = [
    ...drum(x, 0, z, 6.4, 2.6, K.tower, { detail: true }), P(x, 2.6, z, 5.6, 3.0, 5.6, K.towerDark, { shape: 'cyl', ghost: true, detail: true }), P(x, 5.6, z, 5.0, 2.6, 5.0, K.tower, { shape: 'cyl', ghost: true, detail: true }),
    P(x, 8.2, z, 5.7, 0.8, 5.7, K.towerDark, { shape: 'cyl', ghost: true, detail: true }), P(x, 9.0, z, 4.9, 0.06, 4.9, K.coolant, { shape: 'cyl', ...LIT, detail: true }),
    P(x, 2.5, z, 6.5, 0.2, 6.5, BK.hazard, { shape: 'cyl', ghost: true, detail: true }), P(x, 0, z, 6.6, 0.3, 6.6, K.steelDark, { shape: 'cyl', ghost: true }),
  ];
  // Steam, a ladder up the south side, a hatch.
  for (const [dx, dy, dz, s] of [[0, 9.0, 0, 2.6], [0.8, 10.0, -0.4, 2.0], [-0.6, 10.6, 0.5, 1.6]] as const) out.push(P(x + dx, dy, z + dz, s, s * 0.8, s, 0xdfeef0, { shape: 'sphere', ghost: true, detail: true }));
  for (let y = 0.4; y < 8.2; y += 0.4) out.push(P(x, y, z - (y < 2.6 ? 3.24 : y < 5.6 ? 2.84 : 2.54), 0.5, 0.05, 0.05, K.steelLight, G));
  out.push(P(x + 3.22, 0.2, z + 1.2, 0.06, 1.5, 0.9, K.steelDark, G), P(x + 3.26, 1.0, z + 1.5, 0.04, 0.1, 0.1, K.amber, LIT));
  for (const k of place(letters(String(n), 1.4, K.ink, { ...G, detail: true }, 0.04), x + 2.82, z, 1, 3.4)) out.push(k);
  return out;
}

export function floor10(kit: FloorKit): FloorContent {
  const H = 12, rng = kit.rng;
  const b: Block[] = kit.shell({ height: H, columns: 'none', lamps: false, wall: K.wall, floorColor: K.floor });
  const spawns: FloorSpawn[] = [], pickups: FloorPickup[] = [], rides: FloorRide[] = [];
  const add = (blocks: Block[]): void => { for (const k of blocks) b.push(k); };
  const far: Partial<Block> = { detail: true };

  // --- Light: cool strips over the lobby and the hangar, red ones on the girders, the reactor does the rest ---------
  for (const x of [-14, 14]) add(lightStrip('x', x, 5, 6, H - 0.2, BK.lampCool));
  for (const x of [10, 22, 31]) add(lightStrip('x', x, 41, 5, H - 0.2, BK.lampCool));
  for (const x of [-28, -14]) add(lightStrip('x', x, 45, 5, H - 0.2, BK.lamp));
  for (const z of [12.5, 25, 37.5]) for (const x of [-28, -17, 17, 28]) b.push(P(x, H - 0.92, z, 5, 0.06, 0.3, K.warn, { ...LIT, ...far }));
  for (const [x, z] of [[-31, 6], [31, 6], [-31, 30], [31, 36], [-5, 44], [0, 6]] as const) b.push(P(x, H - 0.5, z, 0.5, 0.3, 0.5, K.steelDark, { shape: 'cyl', ghost: true }), P(x, H - 0.86, z, 0.6, 0.4, 0.6, K.warn, { shape: 'sphere', ...LIT, ...far }));

  // --- The terrace round the well -----------------------------------------------------------------------------------
  b.push(P(CX, 0, CZ + (TR + PR) / 2, 2 * TR, T, TR - PR, K.wallDark, far), P(CX, 2.3, CZ - (TR + PR) / 2, 2, T - 2.3, TR - PR, K.wallDark));
  for (const s of [-1, 1]) b.push(P(CX + s * (TR + 1) / 2, 0, CZ - (TR + PR) / 2, TR - 1, T, TR - PR, K.wallDark, far));
  // The south tunnel, straight ahead of the lift: through the terrace to the foot of the column.
  b.push(P(CX, 2.26, CZ - (TR + PR) / 2, 0.3, 0.04, TR - PR - 0.4, K.coolant, LIT), P(CX, 0.004, CZ - (TR + PR) / 2, 1.9, 0.012, TR - PR, K.steelDark, G));
  for (const fz of [CZ - TR - 0.02, CZ - PR + 0.02]) {
    b.push(P(CX, 2.3, fz, 2.6, 0.3, 0.06, BK.hazard, { ...G, ...far }));
    for (const dx of [-1.15, 1.15]) b.push(P(CX + dx, 0, fz, 0.3, 2.3, 0.06, BK.hazard, { ...G, ...far }));
  }
  add(place(letters(signText('sign.f10.the_well'), 0.26, K.coolant, { ...LIT, ...far }), CX, CZ - TR - 0.04, 2, T - 0.3 - 0.36 + 0.4));
  for (const s of [-1, 1]) {
    const x = CX + s * (TR + PR) / 2;
    b.push(P(x, 0, CZ - 4.25, TR - PR, T, 6.5, K.wallDark, far), P(x, 0, CZ + 4.25, TR - PR, T, 6.5, K.wallDark, far), P(x, 2.3, CZ, TR - PR, T - 2.3, 2, K.wallDark));
    // The tunnel: a lit strip in its roof, hazard frames at both mouths.
    b.push(P(x, 2.26, CZ, TR - PR - 0.4, 0.04, 0.3, K.coolant, LIT), P(x, 0.004, CZ, TR - PR, 0.012, 1.9, K.steelDark, G));
    for (const fx of [CX + s * (TR + 0.02), CX + s * (PR - 0.02)]) {
      b.push(P(fx, 2.3, CZ, 0.06, 0.3, 2.6, BK.hazard, { ...G, ...far }));
      for (const dz of [-1.15, 1.15]) b.push(P(fx, 0, CZ + dz, 0.06, 2.3, 0.3, BK.hazard, { ...G, ...far }));
    }
  }
  // Deck paint, hazard edges round the well, a lit line under the lip of every outer face.
  b.push(P(CX, T, CZ - (TR + PR) / 2, 2 * TR - 0.3, 0.012, TR - PR - 0.3, K.deck, G), P(CX, T, CZ + (TR + PR) / 2, 2 * TR - 0.3, 0.012, TR - PR - 0.3, K.deck, G));
  for (const s of [-1, 1]) b.push(P(CX + s * (TR + PR) / 2, T, CZ, TR - PR - 0.3, 0.012, 2 * PR, K.deck, G));
  add(hazard('x', CZ - PR - 0.3, -PR - 0.5, PR + 0.5, 0.4, T)); add(hazard('x', CZ + PR + 0.3, -PR - 0.5, PR + 0.5, 0.4, T));
  add(hazard('z', -PR - 0.3, CZ - PR, CZ + PR, 0.4, T)); add(hazard('z', PR + 0.3, CZ - PR, CZ + PR, 0.4, T));
  for (const s of [-1, 1]) {
    b.push(P(s * 9.25, T - 0.36, CZ - TR - 0.03, 5.3, 0.1, 0.05, K.warn, { ...LIT, ...far }));
    b.push(P(s * 7.2, T - 0.36, CZ + TR + 0.03, 9.6, 0.1, 0.05, K.warn, { ...LIT, ...far }), P(s * (TR + 0.03), T - 0.36, CZ - 5, 0.05, 0.1, 13, K.warn, { ...LIT, ...far }));
    for (let x = 7; x < 12; x += 2.5) b.push(P(s * x, 0.2, CZ - TR - 0.02, 0.08, T - 0.7, 0.04, K.steelDark, G), P(s * x, 0.2, CZ + TR + 0.02, 0.08, T - 0.7, 0.04, K.steelDark, G));
  }
  // Rails: round the well (open at the four bridges) and round the outside (open at the stairs and the east bridge).
  for (const s of [-1, 1]) {
    add(railing('x', CZ + s * (PR - 0.1), -PR, -1, T)); add(railing('x', CZ + s * (PR - 0.1), 1, PR, T));
    add(railing('z', s * (PR - 0.1), CZ - PR, CZ - 1, T)); add(railing('z', s * (PR - 0.1), CZ + 1, CZ + PR, T));
  }
  add(railing('x', CZ - TR + 0.1, -TR, -6.5, T)); add(railing('x', CZ - TR + 0.1, -3.5, 3.5, T)); add(railing('x', CZ - TR + 0.1, 6.5, TR, T));
  add(railing('x', CZ + TR - 0.1, -TR, -2, T)); add(railing('x', CZ + TR - 0.1, 2, TR, T));
  add(railing('z', -TR + 0.1, CZ - TR, CZ + 4.5, T)); add(railing('z', -TR + 0.1, CZ + 7.5, CZ + TR, T));
  add(railing('z', TR - 0.1, CZ - TR, CZ - 6, T)); add(railing('z', TR - 0.1, CZ - 4, CZ + TR, T));
  // Stairs: up from the lobby, down to the hangar, down to the towers.
  add(stairs(-5, 8.2, 0, T, 3, 0, K.steel)); add(stairs(5, 8.2, 0, T, 3, 0, K.steel)); add(stairs(0, CZ + TR + 4.8, 2, T, 4, 0, K.steel)); add(stairs(-TR - 4.8, CZ + 6, 1, T, 3, 0, K.steel));
  // Four pylons on the terrace corners, up to the roof, a band of red on each.
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 10.4, z = CZ + sz * 10.4;
    b.push(P(x, T, z, 1.2, H - T, 1.2, K.wallDark, far), P(x, T, z, 1.5, 0.5, 1.5, K.steelDark), P(x, T + 2.6, z, 1.26, 0.3, 1.26, K.warn, { ...LIT, ...far }), P(x, T + 0.5, z, 1.26, 0.12, 1.26, BK.hazard, G), P(x, H - 1.6, z, 1.6, 0.5, 1.6, K.steelDark, G));
  }
  // The south face, seen from the lift: a dial that is not where it should be, and the status board.
  add(disc(-9.2, 1.3, CZ - TR - 0.06, 0.95, 0.1, K.hull, 9, { ...G, ...far }));
  add(dots(-9.2, 1.3, CZ - TR - 0.12, 0.8, 12, 0.08, K.ink));
  b.push(P(-8.65, 1.5, CZ - TR - 0.13, 0.5, 0.5, 0.02, K.warn, LIT), P(-8.9, 1.27, CZ - TR - 0.15, 0.6, 0.07, 0.02, K.ink, G), P(-9.2, 1.2, CZ - TR - 0.15, 0.2, 0.2, 0.04, K.ink, { shape: 'sphere', ghost: true }));
  add(place(letters(signText('sign.f10.normal'), 0.2, K.amber, LIT), -9.2, CZ - TR - 0.04, 2, 0.14));
  add(signboard(signLines('sign.f10.reactor_status'), 0.22, 9.2, 0.7, CZ - TR - 0.02, 2, K.amber, K.ink, true, true));

  // --- The well, the reactor, the ring walk -------------------------------------------------------------------------
  b.push(P(CX, 0.004, CZ, 2 * PR, 0.016, 2 * PR, K.coolant, { ...LIT, ...far }));
  for (let i = 0; i < 10; i++) { const o = -PR + 0.75 + i * 1.5; b.push(P(CX + o, 0.012, CZ, 1.14, 0.016, 2 * PR, K.steelDark, G)); if (i % 3 === 0) b.push(P(CX, 0.014, CZ + o, 2 * PR, 0.016, 1.14, K.steelDark, G)); }
  // The column.
  add(drum(CX, 0, CZ, 6, 1.2, K.steelDark, far));
  b.push(P(CX, 1.2, CZ, 5.0, 0.08, 5.0, K.core, { shape: 'cyl', ...LIT, ...far }), P(CX, 1.2, CZ, 3.2, 8.3, 3.2, K.core, { shape: 'cyl', glow: true, detail: true }), P(CX, 1.4, CZ, 1.6, 7.9, 3.26, K.coreHot, { shape: 'cyl', ...LIT, ...far }));
  for (const y of [1.6, 3.9, 5.9, 7.9]) b.push(P(CX, y, CZ, 3.9, 0.5, 3.9, K.steelDark, { shape: 'cyl', ghost: true, detail: true }), P(CX, y + 0.5, CZ, 3.96, 0.08, 3.96, y > 2 ? BK.hazard : K.warn, { shape: 'cyl', ghost: true, detail: true }));
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) b.push(P(CX + dx * 1.86, 1.2, CZ + dz * 1.86, 0.36, 8.3, 0.36, K.steel, { ...G, ...far }));
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; b.push(P(CX + Math.cos(a) * 2.25, 1.2, CZ + Math.sin(a) * 2.25, 0.22, 8.3, 0.22, i % 2 ? K.coreHot : K.amber, { shape: 'cyl', ...LIT, ...far })); }
  b.push(P(CX, 9.5, CZ, 5.4, 2.5, 5.4, K.steelDark, { shape: 'cyl', ghost: true, detail: true }), P(CX, 9.3, CZ, 6.2, 0.3, 6.2, BK.hazard, { shape: 'cyl', ghost: true, detail: true }), P(CX, 9.22, CZ, 5.6, 0.08, 5.6, K.core, { shape: 'cyl', ...LIT, ...far }));
  // Conduits from the cap to the walls, banded with light.
  b.push(P(-18.8, 10.1, CZ, 32.4, 0.8, 0.8, K.coolDark, { shape: 'round', ghost: true, detail: true }), P(18.8, 10.1, CZ, 32.4, 0.8, 0.8, K.coolDark, { shape: 'round', ghost: true, detail: true }), P(CX, 10.1, CZ + 13.8, 0.8, 0.8, 22.4, K.coolDark, { shape: 'round', ghost: true, detail: true }), P(CX, 10.1, CZ - 13.8, 0.8, 0.8, 22.4, K.coolDark, { shape: 'round', ghost: true, detail: true }));
  for (let d = 5; d < 34; d += 4) for (const s of [-1, 1]) { b.push(P(s * d, 10.05, CZ, 0.3, 0.9, 0.9, K.coolant, { shape: 'round', ...LIT, ...far })); if (d < 24) b.push(P(CX, 10.05, CZ + s * d, 0.9, 0.9, 0.3, K.coolant, { shape: 'round', ...LIT, ...far })); }
  // The ring walk and its four bridges.
  const slab = (x: number, z: number, w: number, d: number): void => { b.push(P(x, T - 0.2, z, w, 0.2, d, K.steelDark), P(x, T - 0.002, z, w - 0.3, 0.012, d - 0.3, K.steel, G), P(x, T - 0.26, z, Math.max(0.2, w - 0.6), 0.05, Math.max(0.2, d - 0.6), K.coolant, LIT)); };
  for (const s of [-1, 1]) {
    slab(CX, CZ + s * (RING0 + RING1) / 2, 2 * RING1, RING1 - RING0); slab(CX + s * (RING0 + RING1) / 2, CZ, RING1 - RING0, 2 * RING0);
    slab(CX, CZ + s * (RING1 + PR) / 2, 2, PR - RING1); slab(CX + s * (RING1 + PR) / 2, CZ, PR - RING1, 2);
    add(railing('x', CZ + s * (RING1 - 0.06), -RING1, -1, T)); add(railing('x', CZ + s * (RING1 - 0.06), 1, RING1, T));
    add(railing('z', s * (RING1 - 0.06), CZ - RING1, CZ - 1, T)); add(railing('z', s * (RING1 - 0.06), CZ + 1, CZ + RING1, T));
    add(railing('x', CZ + s * (RING0 + 0.06), -RING0, RING0, T, K.warn)); add(railing('z', s * (RING0 + 0.06), CZ - RING0, CZ + RING0, T, K.warn));
    for (const e of [-0.95, 0.95]) { add(railing('z', e, CZ + (s > 0 ? RING1 : -PR), CZ + (s > 0 ? PR : -RING1), T)); add(railing('x', CZ + e, s > 0 ? RING1 : -PR, s > 0 ? PR : -RING1, T)); }
    for (const e of [-1, 1]) b.push(P(CX + s * 4.2, 0, CZ + e * 4.2, 0.24, T - 0.2, 0.24, K.steelDark));
  }
  // Down in the well: feed pipes into the base, a sump, a mop.
  b.push(P(5.2, 0.2, CZ + 4.6, 4.6, 0.7, 0.7, K.coolDark, { shape: 'round' }), P(-5.2, 0.2, CZ - 4.6, 4.6, 0.7, 0.7, K.coolDark, { shape: 'round' }));
  for (const s of [-1, 1]) { add(riser(s * 7.1, CZ + s * 6.9, 0, T - 0.1, 0.5, K.coolDark)); add(riser(s * 7.1, CZ - s * 6.9, 0, T - 0.1, 0.36, K.steel)); }
  b.push(P(-5.6, 0, CZ + 5.6, 1.2, 0.5, 1.2, K.steelDark, { shape: 'cyl' }), P(-5.6, 0.5, CZ + 5.6, 1.0, 0.04, 1.0, K.coolant, { shape: 'cyl', ...LIT }), P(6.6, 0, CZ - 6.2, 0.36, 0.4, 0.36, K.suit, { shape: 'cyl' }), P(6.6, 0.3, CZ - 6.2, 0.05, 1.3, 0.05, K.primer, G));
  add(signboard(signLines('sign.f10.you_fell_in'), 0.12, 0, 1.3, CZ + PR - 0.02, 2, K.amber, K.ink, true));
  add(signboard(signLines('sign.f10.do_not_feed'), 0.16, 0, T + 1.3, CZ - RING1 + 0.1, 2, K.warn, K.ink, true, true));
  b.push(P(-0.9, T, CZ - RING1 + 0.06, 0.06, 1.3, 0.06, K.steelDark, G), P(0.9, T, CZ - RING1 + 0.06, 0.06, 1.3, 0.06, K.steelDark, G));
  pickups.push({ kind: 'weapon', wid: 'freeze', x: 4.6, z: CZ + 6.2 }, { kind: 'item', id: 'turbo', x: -6, z: CZ - 6 });
  spawns.push({ kind: 'slug', variant: 0, color: K.coolant, x: -4.5, z: CZ + 3.5 }, { kind: 'robot', variant: 2, color: K.suit, x: 6, z: CZ - 5.2, pose: 'idle', yaw: -2.2 });
  spawns.push(
    { kind: 'human', variant: 3, color: 0xe8e2d6, x: -3.2, z: CZ - 9.6, y: T, pose: 'talk', yaw: 0.3 }, { kind: 'alien', variant: 1, color: K.suit, x: -1.9, z: CZ - 9.5, y: T, pose: 'idle', yaw: -0.2 },
    { kind: 'alien', variant: 0, color: 0x9ad86a, x: 3.5, z: CZ, y: T, pose: 'panic', yaw: -Math.PI / 2 }, { kind: 'human', variant: 6, color: K.suit, x: -9.6, z: CZ + 9.5, y: T, pose: 'idle', yaw: 2.4 },
    { kind: 'wizard', variant: 3, color: 0x6a3a8a, x: 9.6, z: CZ + 3.2, y: T, pose: 'wave', yaw: -Math.PI / 2 },
  );

  // --- West: the coolant towers and the gantry ----------------------------------------------------------------------
  const TX = -27.4, towersZ = [15, 24.6, 34.2];
  towersZ.forEach((z, i) => {
    add(tower(TX, z, i + 1));
    // The feed: out of the tower overhead, along to the terrace, down into the floor; a valve wheel on the way.
    b.push(P(-18.6, 3.2, z, 11.6, 0.6, 0.6, K.coolDark, { shape: 'round', ghost: true, detail: true }));
    add(riser(-12.8, z, 0, 3.5, 0.6, K.coolDark));
    b.push(P(-12.8, 3.1, z, 0.8, 0.8, 0.8, K.coolDark, { shape: 'sphere', ghost: true }), P(-16.6, 3.8, z, 0.08, 0.3, 0.08, K.steel, G), P(-16.6, 4.02, z, 0.6, 0.06, 0.6, K.warn, { shape: 'cyl', ghost: true }));
    for (const x of [-23, -19, -15]) b.push(P(x, 3.16, z, 0.16, 0.68, 0.68, i === 1 ? K.coolant : K.steelDark, { shape: 'round', ghost: true, glow: i === 1 }));
  });
  add(catwalk('z', -20.5, 12, 37.4, 4.2, 2)); add(stairs(-20.5, 4, 0, 4.2, 2, 0, K.steel)); add(railing('x', 37.34, -21.5, -19.5, 4.2));
  b.push(P(-21.15, 4.2, 30, 0.4, 0.9, 0.9, K.steelDark), P(-21.15, 5.1, 30, 0.06, 0.4, 0.7, K.coolant, LIT));
  pickups.push({ kind: 'weapon', wid: 'arc', x: -20.5, z: 35.8, y: 4.2 });
  spawns.push({ kind: 'wizard', variant: 1, color: 0x3a5a8a, x: -20.9, z: 24.6, y: 4.2, pose: 'idle', yaw: -Math.PI / 2 }, { kind: 'human', variant: 3, color: K.suit, x: -17.4, z: 19.4, pose: 'talk', yaw: -Math.PI / 2 }, { kind: 'human', variant: 9, color: 0x7a9ab8, x: -16.5, z: 28 });
  // Along the west wall behind the towers: gauges, a puddle that glows, drums.
  add(panel(-34.9, 1.4, 19.8, 1, 3.2, 1.7, K.coolant, rng)); add(panel(-34.9, 1.4, 29.4, 1, 3.2, 1.7, K.amber, rng));
  b.push(P(-22.6, 0.004, 20, 2.4, 0.014, 1.6, K.coolant, { shape: 'cyl', ...LIT }), P(-21.8, 0.004, 21, 1.1, 0.014, 1.0, K.coolant, { shape: 'cyl', ...LIT }), P(-22.4, 0, 19.2, 0.5, 0.3, 0.5, K.suit, { shape: 'cone' }));
  for (const [x, z] of [[-33.6, 20], [-33.7, 29.2], [-33, 29.8], [-23, 29.6]] as const) add(barrel(x, z, K.coolDark));
  add(signboard(signLines('sign.f10.coolant'), 0.16, -17.9, 1.2, 21.6, 1, K.coolant, K.ink, true, true));
  b.push(P(-17.96, 0, 21.6, 0.1, 1.2, 0.1, K.steelDark));
  // The south-west corner: spare rods in a rack behind a rail, and the suit lockers.
  b.push(P(-30, 0, 4.6, 6.4, 0.3, 5, K.steelDark), P(-30, 0.3, 4.6, 6, 0.012, 4.6, BK.hazard, G), P(-30, 0.31, 4.6, 5.4, 0.012, 4, K.ink, G));
  for (let i = 0; i < 10; i++) { const x = -32.4 + (i % 5) * 1.2, z = 3.6 + Math.floor(i / 5) * 2; b.push(P(x, 0.3, z, 0.5, 0.5, 0.5, K.steelDark, { shape: 'cyl' }), P(x, 0.8, z, 0.26, 2.6, 0.26, i === 7 ? K.steel : i % 3 ? K.core : K.coreHot, { shape: 'cyl', glow: i !== 7, detail: true }), P(x, 3.4, z, 0.36, 0.14, 0.36, K.steelDark, { shape: 'cyl', ghost: true })); }
  b.push(P(-30, 3.5, 3.6, 5.6, 0.1, 0.1, K.steelDark, G), P(-30, 3.5, 5.6, 5.6, 0.1, 0.1, K.steelDark, G));
  add(railing('x', 7.3, -33.2, -26.8, 0)); add(railing('z', -26.7, 2, 7.3, 0));
  add(signboard(signLines('sign.f10.spare_rods'), 0.14, -30, 1.3, 7.4, 0, K.amber, K.ink, true));
  add(lockers(-13.5, 0.9, 0, 6, K.suit));
  add(signboard(signLines('sign.f10.suits'), 0.13, -13.5, 2.2, 0.62, 0, K.amber, K.ink, true));
  b.push(P(-10.6, 0, 1.2, 1.4, 0.1, 1.4, K.steelDark), P(-10.6, 2.5, 1.2, 0.5, 0.1, 0.5, K.steelLight, { shape: 'cone', ghost: true }), P(-10.0, 0, 0.7, 0.08, 2.6, 0.08, K.steelLight), P(-10.3, 2.56, 0.95, 0.7, 0.06, 0.06, K.steelLight, G));
  // The south-east corner: transformers that hum.
  for (const z of [3, 6.4]) {
    b.push(P(31.8, 0, z, 3, 2.4, 2.2, K.steel), P(31.8, 2.4, z, 3.1, 0.1, 2.3, K.steelDark, G), P(30.28, 1.2, z, 0.04, 0.5, 0.8, K.amber, LIT));
    for (let k = 0; k < 6; k++) b.push(P(31.8, 0.3, z - 0.9 + k * 0.36, 3.1, 1.8, 0.06, K.steelDark, G));
    for (const dx of [-0.8, 0, 0.8]) b.push(P(31.8 + dx, 2.5, z, 0.3, 0.7, 0.3, K.hull, { shape: 'cone', ghost: true }), P(31.8 + dx, 3.2, z, 0.12, 0.12, 0.12, K.core, { shape: 'sphere', ...LIT }));
  }
  add(hazard('z', 29.8, 1.4, 8, 0.4)); add(signboard(signLines('sign.f10.humming_is_normal'), 0.12, 34.9, 3.0, 4.7, 3, K.amber, K.ink, true));
  add(crates(rng, 22, 3, 4));

  // --- East: the control room on its legs ---------------------------------------------------------------------------
  const RX0 = 20, RX1 = 35, RZ0 = 14, RZ1 = 32, RH = 3.4, RM = (RZ0 + RZ1) / 2;
  b.push(P((RX0 + RX1) / 2, T - 0.25, RM, RX1 - RX0, 0.25, RZ1 - RZ0, K.steelDark, far), P((RX0 + RX1) / 2, T - 0.002, RM, RX1 - RX0 - 0.6, 0.012, RZ1 - RZ0 - 0.6, 0x3a3540, G));
  b.push(P((RX0 + RX1) / 2, T + RH, RM, RX1 - RX0 + 0.4, 0.25, RZ1 - RZ0 + 0.4, K.steelDark, far));
  for (const x of [RX0 + 0.3, 27.5]) for (const z of [RZ0 + 0.3, 20, 26, RZ1 - 0.3]) b.push(P(x, 0, z, 0.36, T - 0.25, 0.36, K.steelDark), P(x, 0, z, 0.6, 0.2, 0.6, BK.hazard, G));
  // The window wall to the reactor: sill, posts, two bars across the panes, the door at the bridge.
  const WX = RX0 + 0.15;
  b.push(P(WX, T, (RZ0 + 19) / 2, 0.3, 1.0, 19 - RZ0, K.steelDark), P(WX, T, (21 + RZ1) / 2, 0.3, 1.0, RZ1 - 21, K.steelDark), P(WX, T + 3.0, RM, 0.3, 0.4, RZ1 - RZ0, K.steelDark, far), P(WX, T + 2.3, 20, 0.3, 0.7, 2, K.steelDark));
  for (const z of [14.1, 16.5, 19, 21, 23.2, 25.4, 27.6, 29.8, 31.9]) b.push(P(WX, T + 1, z, 0.3, 2.0, 0.2, K.steelDark));
  for (const y of [1.9, 2.7]) b.push(P(WX, T + y, (RZ0 + 19) / 2, 0.12, 0.08, 19 - RZ0, K.steel), P(WX, T + y, (21 + RZ1) / 2, 0.12, 0.08, RZ1 - 21, K.steel));
  for (const z of [15.3, 17.7, 22.1, 24.3, 26.5, 28.7, 30.8]) b.push(P(WX - 0.1, T + 1.2, z - 0.5, 0.02, 0.4, 0.06, 0xcfeef2, G), P(WX - 0.1, T + 1.4, z - 0.36, 0.02, 0.3, 0.06, 0xcfeef2, G));
  b.push(P(WX - 0.17, T + 3.05, RM, 0.04, 0.12, RZ1 - RZ0 - 1, K.amber, { ...LIT, ...far }));
  add(partition('x', RZ0 + 0.15, RX0, RX1, RH, K.wallDark, [{ from: 26, to: 28, top: 2.3 }], 0.3, T)); add(partition('x', RZ1 - 0.15, RX0, RX1, RH, K.wallDark, [], 0.3, T));
  add(place(letters(signText('sign.f10.control'), 0.5, K.amber, { ...LIT, ...far }), 27, RZ0 - 0.02, 2, T + 2.6));
  // Ways in: the bridge from the terrace, and a stair up the south side.
  b.push(P(16, T - 0.2, 20, 8, 0.2, 2, K.steelDark), P(16, T - 0.002, 20, 7.8, 0.012, 1.7, K.steel, G), P(16, 0, 19.2, 0.24, T - 0.2, 0.24, K.steelDark), P(16, 0, 20.8, 0.24, T - 0.2, 0.24, K.steelDark));
  add(railing('x', 19.05, TR, RX0, T)); add(railing('x', 20.95, TR, RX0, T));
  add(stairs(27, 9.2, 0, T, 2, 0, K.steel));
  // Inside: the screen wall, the desks, the button.
  b.push(P(34.6, T, RM, 0.5, RH, RZ1 - RZ0 - 0.6, K.ink, far));
  const SX = 34.34;
  b.push(P(SX, T + 0.7, RM, 0.04, 2.5, 5.4, K.sea, { ...G, ...far }));
  add(place(pixels([
    '..............................', '...###......#####.......##....', '..#####....########....####...', '.#######....#######...######..', '.######......####......####...', '..####....o...##...........o..',
    '...##.........................', '....#....######......###......', '....##..########....#####.....', '.....#...######......###..o...', '..........####................', '......o....##.......##........',
  ], 0.17, { '#': K.amber, o: K.warn }, { ...LIT, ...far }, 0.02), SX - 0.03, RM, 3, T + 0.86));
  add(place(letters(signText('sign.f10.where_we_are_not_welcome'), 0.14, K.coolant, LIT, 0.02), SX - 0.03, RM, 3, T + 2.96));
  b.push(P(SX, T + 0.7, 17.2, 0.04, 2.5, 3.6, K.sea, { ...G, ...far }), P(SX, T + 0.7, 28.8, 0.04, 2.5, 3.6, K.sea, { ...G, ...far }));
  add(place(pixels(['....###....', '...#ooo#...', '..#o...o#..', '..#o.x.o#..', '..#o...o#..', '...#ooo#...', '....###....', '.....#.....', '..#######..'], 0.2, { '#': K.coolant, o: K.core, x: K.warn }, { ...LIT, ...far }, 0.02), SX - 0.03, 17.2, 3, T + 0.95));
  add(place(letters(signText('sign.f10.it_is_fine'), 0.14, K.coolant, LIT, 0.02), SX - 0.03, 17.2, 3, T + 2.9));
  [0.5, 0.8, 1.1, 1.3, 1.7, 2.0].forEach((h, i) => { b.push(P(SX - 0.03, T + 0.9, 27.4 + i * 0.52, 0.02, h * 0.9, 0.36, i === 5 ? K.warn : K.amber, { ...LIT, ...far })); });
  add(place(letters(signText('sign.f10.output'), 0.14, K.coolant, LIT, 0.02), SX - 0.03, 28.8, 3, T + 2.9));
  for (const [x, zs] of [[30.4, [17.6, 23, 28.4]], [26.6, [20.3, 25.7]]] as const) for (const z of zs) {
    add(place(desk(0, 0, 3, 2.4, x > 28 ? K.amber : K.coolant), x, z, 0, T));
    b.push(P(x - 1.0, T, z, 0.44, 0.5, 0.44, K.steelDark, { shape: 'cyl' }), P(x - 1.0, T + 0.5, z, 0.54, 0.1, 0.54, K.hullRed, { shape: 'cyl', ghost: true }));
  }
  spawns.push(
    { kind: 'human', variant: 2, color: 0xe8e2d6, x: 29.4, z: 17.6, y: T + 0.15, pose: 'sit', yaw: Math.PI / 2 }, { kind: 'alien', variant: 2, color: 0xe8e2d6, x: 29.4, z: 28.4, y: T + 0.15, pose: 'sit', yaw: Math.PI / 2 },
    { kind: 'human', variant: 7, color: K.hullRed, x: 25.6, z: 20.3, y: T + 0.15, pose: 'sit', yaw: Math.PI / 2 }, { kind: 'robot', variant: 1, color: K.steelLight, x: 25.6, z: 25.7, y: T + 0.15, pose: 'sit', yaw: Math.PI / 2 },
    { kind: 'human', variant: 4, color: 0x3a4a6a, x: 22.6, z: 23, y: T, pose: 'talk', yaw: Math.PI / 2 },
  );
  // The button on its own stand, a kettle on a filing cabinet, strip lights.
  b.push(P(22.4, T, 29.6, 0.6, 1.0, 0.6, K.steelDark), P(22.4, T + 1.0, 29.6, 0.7, 0.06, 0.7, BK.hazard, G), P(22.4, T + 1.06, 29.6, 0.36, 0.2, 0.36, K.warn, { shape: 'cyl', ghost: true, glow: true }));
  add(signboard(signLines('sign.f10.not_this_one'), 0.1, 22.4, T + 1.5, RZ1 - 0.32, 2, K.warn, K.ink, true));
  b.push(P(33.6, T, 15, 0.9, 1.3, 0.7, K.steel), P(33.6, T + 1.3, 15, 0.3, 0.3, 0.3, K.hull, { shape: 'cyl', ghost: true }), P(21.6, T, 15.2, 1.6, 0.8, 0.8, K.sofa, { shape: 'round' }));
  for (const z of [18.5, 27.5]) add(lightStrip('z', 27.5, z, 5, T + RH - 0.1, BK.lampCool));
  pickups.push({ kind: 'health', x: 23.4, z: 16.6, y: T });
  // On the roof: aerials and a dish nobody can reach.
  b.push(P(31, T + RH + 0.25, 17, 0.1, 2.4, 0.1, K.steelLight, G), P(31, T + RH + 2.6, 17, 0.2, 0.2, 0.2, K.warn, { shape: 'sphere', ...LIT, ...far }), P(24.5, T + RH + 0.25, 28, 1.8, 0.9, 1.8, K.hull, { shape: 'dome', ghost: true, detail: true }), P(29.5, T + RH + 0.25, 26, 2.4, 0.9, 1.6, K.steel, { ...G, ...far }));
  // Underneath: the machine racks, lamps winking, and something left at the far end.
  for (const z of [17, 21.4, 25.8, 30]) {
    b.push(P(28.6, 0, z, 9.6, 2.0, 0.8, K.ink, far), P(28.6, 2.0, z, 9.7, 0.06, 0.9, K.steelDark, G));
    for (let k = 0; k < 12; k++) for (const s of [-1, 1]) {
      const x = 24.2 + k * 0.8;
      b.push(P(x, 0.2, z + s * 0.41, 0.04, 1.7, 0.02, K.steelDark, G));
      for (let r = 0; r < 3; r++) if (rng.next() < 0.7) b.push(P(x + 0.4, 0.4 + r * 0.55 + rng.range(0, 0.2), z + s * 0.41, rng.range(0.1, 0.5), 0.05, 0.02, rng.pick([K.coolant, K.coolant, K.amber, K.warn, BK.lampCool]), LIT));
    }
  }
  b.push(P(28, T - 0.33, 23.6, 12, 0.08, 0.5, K.steelDark, G), P(28, T - 0.3, 23.6, 11.6, 0.05, 0.1, K.warn, G), P(28, T - 0.3, 23.75, 11.6, 0.05, 0.1, K.amber, G));
  for (const z of [19.2, 28]) b.push(P(28.6, T - 0.32, z, 8, 0.05, 0.3, K.coolant, LIT));
  add(signboard(signLines('sign.f10.the_thinking'), 0.12, 22.4, 1.2, 17, 3, K.coolant, K.ink, true));
  pickups.push({ kind: 'star', x: 34.1, z: 30.4 });
  spawns.push({ kind: 'alien', variant: 1, color: 0x6a8ab8, x: 22.6, z: 23.6, pose: 'idle', yaw: Math.PI / 2 });

  // --- Far end, east: the hangar bay --------------------------------------------------------------------------------
  // The big door in the far wall, shut.
  b.push(P(20, 0, 49.42, 25, 9, 0.24, K.steelDark, far));
  for (let k = 0; k < 12; k++) b.push(P(20, 0.2 + k * 0.72, 49.27, 24, 0.6, 0.08, k % 2 ? K.steel : K.steelLight, { ...G, ...far }));
  for (const x of [7.4, 32.6]) { b.push(P(x, 0, 49.3, 0.7, 9.2, 0.5, K.steelDark, far)); for (let y = 0.2; y < 9; y += 1.2) b.push(P(x, y, 49.04, 0.7, 0.6, 0.02, BK.hazard, G)); }
  b.push(P(20, 9, 49.3, 26, 0.6, 0.5, K.steelDark, far), P(20, 0, 49.2, 24, 0.5, 0.1, BK.hazard, { ...G, ...far }));
  add(place(letters(signText('sign.f10.hangar'), 1.3, K.warn, { ...LIT, ...far }, 0.05), 20, 49.2, 2, 6.6));
  add(place(letters(signText('sign.f10.the_way_out_if_it_comes'), 0.2, K.amber, LIT, 0.02), 20, 49.2, 2, 6.1));
  add(hazard('x', 38.6, 5, 34.4, 0.5));
  // Pad one: the ship that is not finished. Pad two: the saucer that is.
  const pad = (x: number, z: number, dia: number): void => {
    b.push(P(x, 0, z, dia, 0.25, dia, K.steelDark, { shape: 'cyl', detail: true }), P(x, 0.25, z, dia - 0.5, 0.012, dia - 0.5, BK.hazard, { shape: 'cyl', ghost: true, detail: true }), P(x, 0.26, z, dia - 1.3, 0.012, dia - 1.3, K.wallDark, { shape: 'cyl', ghost: true, detail: true }), P(x, 0.27, z, 1.2, 0.012, 1.2, K.warn, { shape: 'cyl', ...LIT }));
    for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; add(beacon(x + Math.cos(a) * (dia / 2 + 0.5), z + Math.sin(a) * (dia / 2 + 0.5))); }
  };
  const AX = 14, AZ = 44;
  pad(AX, AZ, 9); pad(28, 44, 7);
  rides.push({ kind: 'saucer', x: 28, z: 44, yaw: Math.PI });
  // The ship, tail towards -x: plated at the back, ribs and a seat in front, its nose on the crane.
  const Y0 = 0.25;
  for (const [x, dz] of [[11.4, 1], [11.4, -1], [16.8, 0]] as const) b.push(P(x, Y0, AZ + dz, 0.4, 1.1, 0.4, K.steel), P(x, Y0, AZ + dz, 0.8, 0.12, 0.8, BK.hazard, G));
  b.push(P(14.2, Y0 + 1.1, AZ, 8, 0.3, 0.5, K.steelDark), P(12, Y0 + 1.2, AZ, 3.6, 2.4, 3.0, K.hull, { shape: 'round', detail: true }), P(12, Y0 + 2.2, AZ, 3.64, 0.34, 3.04, K.hullRed, { shape: 'round', ghost: true, detail: true }));
  for (const s of [-1, 1]) {
    b.push(P(10.0, Y0 + 1.6, AZ + s * 0.8, 0.9, 1.1, 1.1, K.steelDark, { shape: 'sphere', ghost: true }), P(9.7, Y0 + 1.8, AZ + s * 0.8, 0.4, 0.7, 0.7, K.amber, { shape: 'sphere', ghost: true }));
    b.push(P(12.2, Y0 + 1.9, AZ + s * 2.5, 2.4, 0.16, 2.2, K.hull, { shape: 'round', ghost: true, detail: true }), P(12.2, Y0 + 1.86, AZ + s * 3.5, 1.6, 0.24, 0.3, K.hullRed, { shape: 'round', ghost: true }));
    b.push(P(16.3, Y0 + 2.0, AZ + s * 0.66, 3.6, 0.1, 0.1, K.primer));
  }
  b.push(P(11.1, Y0 + 3.6, AZ, 1.8, 1.5, 0.16, K.hullRed, { shape: 'prismZ', ghost: true, detail: true }), P(12.4, Y0 + 3.6, AZ, 1.2, 0.5, 0.9, 0x9cc3cf, { shape: 'dome', ghost: true }));
  for (const [x, hh, dd] of [[14.6, 2.3, 2.8], [15.8, 2.1, 2.5], [17, 1.7, 2.0], [18, 1.2, 1.4]] as const) {
    b.push(P(x, Y0 + 1.4 + hh, AZ, 0.14, 0.14, dd + 0.14, K.primer));
    for (const s of [-1, 1]) b.push(P(x, Y0 + 1.4, AZ + s * dd / 2, 0.14, hh, 0.14, K.primer));
  }
  b.push(P(15.2, Y0 + 1.4, AZ, 0.6, 0.5, 0.6, K.hullRed, { shape: 'round', ghost: true }), P(14.9, Y0 + 1.9, AZ, 0.14, 0.7, 0.6, K.hullRed, { shape: 'round', ghost: true }), P(16.2, Y0 + 1.5, AZ, 0.06, 0.5, 0.06, K.steel, G), P(16.2, Y0 + 2.0, AZ, 0.14, 0.14, 0.14, K.warn, { shape: 'sphere', ghost: true }));
  // The crane: a beam across the bay, the trolley, the nose cone swinging on its hook.
  b.push(P(20, 9.3, AZ, 29, 0.6, 0.7, BK.hazard, { ...G, ...far }), P(20, 9.24, AZ, 29, 0.06, 0.9, K.steelDark, G));
  for (const x of [5.7, 34.3]) b.push(P(x, 9.0, AZ, 0.6, 1.2, 1.6, K.steelDark, { ...G, ...far }), P(x, 9.9, AZ, 0.3, H - 9.9, 0.3, K.steelDark, G));
  b.push(P(19.2, 8.7, AZ, 1.3, 0.6, 1.1, K.steelDark, { ...G, ...far }), P(19.2, 6.9, AZ, 0.05, 1.8, 0.05, K.ink, G), P(19.2, 6.6, AZ, 0.3, 0.3, 0.3, BK.hazard, { shape: 'sphere', ghost: true }));
  b.push(P(19.2, 4.2, AZ, 1.5, 2.2, 1.5, K.hull, { shape: 'cone', ghost: true, detail: true }), P(19.2, 4.2, AZ, 1.56, 0.3, 1.56, K.hullRed, { shape: 'cyl', ghost: true, detail: true }));
  for (const s of [-1, 1]) b.push(P(19.2 + s * 0.4, 5.2, AZ, 0.03, 1.4, 0.03, K.ink, G));
  // Scaffold on the far side of the ship, with a stair; loose panels, a cart, drums, a hose.
  add(catwalk('x', 47.6, 10, 18.4, 2.7, 1.4)); add(stairs(4.8, 47.6, 1, 2.7, 1.4, 0, K.steel)); add(railing('z', 18.34, 46.9, 48.3, 2.7));
  pickups.push({ kind: 'item', id: 'bulk', x: 17.4, z: 47.6, y: 2.7 });
  b.push(P(17.6, 0, 40.4, 1.6, 1.3, 0.12, K.hull), P(17.9, 0, 40.2, 1.2, 1.0, 0.12, K.hullRed), P(20.6, 0.2, 40.8, 1.4, 0.7, 0.8, K.hullRed), P(20.6, 0.9, 40.8, 1.5, 0.05, 0.9, K.steelDark, G));
  for (const dx of [-0.5, 0.5]) for (const dz of [-0.3, 0.3]) b.push(P(20.6 + dx, 0, 40.8 + dz, 0.2, 0.2, 0.2, K.ink, { shape: 'sphere', ghost: true }));
  b.push(P(20.3, 0.95, 40.8, 0.5, 0.12, 0.2, K.steelLight, { shape: 'round', ghost: true }), P(20.9, 0.95, 40.7, 0.14, 0.3, 0.14, K.amber, { shape: 'cyl', ghost: true }));
  for (const [x, z, c] of [[22.6, 47.8, K.hullRed], [23.3, 47.9, K.hullRed], [22.9, 47.2, K.suit], [33.4, 47.6, K.hullRed]] as const) add(barrel(x, z, c));
  b.push(P(21, 0.03, 46.2, 3.4, 0.1, 0.1, K.ink, { shape: 'round', ghost: true }), P(19.3, 0.03, 45.6, 0.1, 0.1, 1.3, K.ink, { shape: 'round', ghost: true }));
  add(crates(rng, 32.6, 39.8, 5)); add(crate(8.4, 40, 1.2, BK.crateDark)); add(crate(9.5, 39.8, 0.8, K.steel));
  add(signboard(signLines('sign.f10.the_next_one'), 0.13, 14, 1.1, 39.2, 2, K.amber, K.ink, true));
  b.push(P(14, 0, 39.24, 0.1, 1.1, 0.1, K.steelDark));
  add(signboard(signLines('sign.f10.spare_saucer'), 0.13, 24.2, 1.1, 40.2, 2, K.amber, K.ink, true));
  b.push(P(24.2, 0, 40.24, 0.1, 1.1, 0.1, K.steelDark));
  spawns.push(
    { kind: 'human', variant: 1, color: K.hullRed, x: 16.4, z: 41.4, y: 0.25, pose: 'talk', yaw: 0 }, { kind: 'alien', variant: 2, color: K.suit, x: 21.6, z: 43.6, pose: 'wave', yaw: -Math.PI / 2 },
    { kind: 'robot', variant: 0, color: K.primer, x: 12.6, z: 41, y: 0.25, pose: 'idle', yaw: 0.2 }, { kind: 'human', variant: 5, color: 0x4a6a9a, x: 14.6, z: 47.6, y: 2.7, pose: 'idle', yaw: Math.PI }, { kind: 'human', variant: 8, color: 0x8a8a4a, x: 26, z: 39.6 },
  );

  // --- Far end, west: spent fuel, and the crew's corner ---------------------------------------------------------------
  b.push(P(-28.4, 0.003, 44.6, 12.4, 0.012, 9.6, 0x34303a, G));
  add(hazard('x', 39.7, -34.6, -22.2, 0.4)); add(hazard('z', -22.2, 39.7, 49.4, 0.4));
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
    const x = -33.4 + i * 1.5 + (j % 2) * 0.2, z = 46 + j * 1.2;
    add(barrel(x, z, (i + j) % 4 === 0 ? K.suit : K.coolDark));
    b.push(P(x, 0.92, z, 0.4, 0.03, 0.4, K.coolant, { shape: 'cyl', ...LIT }));
    if ((i * 3 + j) % 4 === 1) { add(barrel(x + 0.1, z, K.coolDark, 0.92)); b.push(P(x + 0.1, 1.84, z, 0.4, 0.03, 0.4, K.coolant, { shape: 'cyl', ...LIT })); }
  }
  b.push(P(-26.6, 0, 42.2, 0.6, 0.6, 0.9, K.coolDark, { shape: 'round' }), P(-27.6, 0.004, 42.2, 2.2, 0.014, 1.5, K.coolant, { shape: 'cyl', ...LIT }), P(-28.8, 0.004, 41.6, 0.9, 0.014, 0.8, K.coolant, { shape: 'cyl', ...LIT }));
  add(signboard(signLines('sign.f10.spent_fuel'), 0.22, -28.4, 3.2, 49.9, 2, K.warn, K.ink, true, true));
  add(beacon(-22.2, 39.7)); add(beacon(-34.4, 39.7));
  spawns.push({ kind: 'robot', variant: 3, color: K.steelDark, x: -29, z: 42.6 });
  // The crew's corner: rug, sofa, table, a machine that sells one thing, and the board.
  b.push(P(-15, 0.004, 46.6, 8, 0.014, 5.4, 0x5a3440, G), P(-15, 0.006, 46.6, 7.4, 0.014, 4.8, 0x6e4450, G));
  b.push(P(-15, 0, 48.7, 4.2, 0.5, 1.1, K.sofa, { shape: 'round' }), P(-15, 0.5, 49.2, 4.2, 0.8, 0.3, K.sofa, { shape: 'round' }), P(-17.2, 0, 48.7, 0.3, 0.8, 1.1, K.sofa, { shape: 'round' }), P(-12.8, 0, 48.7, 0.3, 0.8, 1.1, K.sofa, { shape: 'round' }));
  b.push(P(-15, 0, 46.6, 1.8, 0.4, 0.9, BK.crate), P(-15.4, 0.4, 46.6, 0.12, 0.14, 0.12, K.hull, { shape: 'cyl', ghost: true }), P(-14.6, 0.4, 46.8, 0.12, 0.14, 0.12, K.hullRed, { shape: 'cyl', ghost: true }), P(-15, 0.4, 46.4, 0.5, 0.03, 0.36, K.hull, G));
  b.push(P(-18.4, 0, 45.6, 1.0, 0.5, 1.0, K.hullRed, { shape: 'round' }), P(-18.8, 0.5, 45.6, 0.24, 0.7, 1.0, K.hullRed, { shape: 'round' }));
  b.push(P(-11.4, 0, 49.1, 1.0, 2.0, 0.8, K.steelDark), P(-11.4, 0.9, 48.68, 0.8, 0.9, 0.02, K.coolant, LIT), P(-11.4, 0.3, 48.68, 0.5, 0.2, 0.02, K.ink, G));
  add(place(letters(signText('sign.f10.soup'), 0.14, K.ink, G, 0.012), -11.4, 48.66, 2, 1.5));
  b.push(P(-18.9, 0, 49.1, 0.5, 0.5, 0.5, K.primer, { shape: 'cyl' }), P(-18.9, 0.5, 49.1, 0.9, 1.1, 0.9, 0x4a9a5a, { shape: 'sphere', ghost: true }));
  b.push(P(-15, 2.2, 49.95, 5.6, 2.6, 0.08, K.ink, { ...G, ...far }), P(-15, 2.2, 49.9, 5.7, 0.08, 0.1, BK.hazard, G), P(-15, 4.72, 49.9, 5.7, 0.08, 0.1, BK.hazard, G));
  add(place(letters(signText('sign.f10.days_since_last'), 0.22, K.hull, { ...G, ...far }, 0.02), -15.9, 49.9, 2, 4.2));
  add(place(letters(signText('sign.f10.meltdown'), 0.22, K.hull, { ...G, ...far }, 0.02), -15.9, 49.9, 2, 3.8));
  add(place(letters('0', 1.0, K.warn, { ...LIT, ...far }, 0.04), -13.2, 49.9, 2, 2.5));
  add(place(letters('2 1', 0.24, K.steel, G, 0.02), -16.4, 49.9, 2, 2.7));
  b.push(P(-16.4, 2.8, 49.86, 0.9, 0.04, 0.02, K.warn, G));
  pickups.push({ kind: 'item', id: 'brew', x: -13.4, z: 45.2 }, { kind: 'health', x: -6.4, z: 48.6 });
  spawns.push(
    { kind: 'human', variant: 0, color: K.suit, x: -16, z: 48.6, y: 0.05, pose: 'sit', yaw: Math.PI }, { kind: 'alien', variant: 0, color: 0xd86a9a, x: -14.2, z: 48.6, y: 0.05, pose: 'sit', yaw: Math.PI },
    { kind: 'human', variant: 6, color: 0x5a5a6a, x: -11.4, z: 47.8, pose: 'idle', yaw: 0 }, { kind: 'wizard', variant: 0, color: 0x8a3a3a, x: -18.3, z: 45.6, y: 0.05, pose: 'sit', yaw: Math.PI / 2 },
  );
  // Between the two: tool lockers under the hangar stair's flank, a last sign.
  add(lockers(-6.2, 49.2, 2, 5, K.steel));
  add(signboard(signLines('sign.f10.b10'), 0.2, 5.6, 2.6, 49.9, 2, K.amber, K.ink, true, true));

  return {
    blocks: b, spawns, pickups, rides,
    blurb: 'bunker.core.blurb',
    light: { sky: 0x0b0507, ambient: 0xdcaea6, ambientK: 0.86, bounce: 0x1c5560, key: 0xc8f4ff, keyK: 0.5 },
  };
}
