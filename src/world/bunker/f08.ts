import type { Block } from '../blocks';
import type { Q } from '../kit';
import { board, pix, text } from './f07';
import { BK, G, LIT, P, console as desk, lockers, partition, place, railing, stairs, type FloorContent, type FloorKit, type FloorPickup, type FloorRide, type FloorSpawn } from './kit';
import { signLines, signText } from '../../i18n';

/**
 * B8, The Rec Deck: where the bunker goes to waste an afternoon. Dark carpet, neon everywhere.
 * From the lift: a neon arch, then the snack bar in the middle of the hall with a soda cup the size of a silo on its roof.
 * Left: the arcade (three double rows of cabinets, racing seats, claw machines, a dance pad, hoops, pinball) and the
 * prize counter. Right: four bowling lanes (lane 2 is haunted) with the pin machines' service corridor behind them.
 * Far left: a cinema with eight tiers of seats, whose top row opens onto the mezzanine. Far middle: the pool hall, with a
 * dance floor on the mezzanine over it. Far right: a ball pit you reach by the slide from the mezzanine, under a claw.
 * Coordinates are local: the lift door is at the origin, +z runs into the hall (x -35..35, z 0..50). See ../bunker.ts.
 */

const N = {
  // A neutral mid-tone carpet and walls, and neon one step short of full saturation: the deck is loud, not a test card.
  carpet: 0x3b3650, carpetAlt: 0x46405f, wall: 0x443e5c, dark: 0x13111d, darker: 0x0b0a12, trim: 0x4a4470,
  purple: 0xb294f0, pink: 0xf06aa8, cyan: 0x62d2e8, lime: 0xbce070, yellow: 0xf2d76a, orange: 0xf29452, red: 0xec6060, white: 0xf4f0ff, blue: 0x6480e6,
  lane: 0xd8a860, laneDark: 0x9a6c3c, felt: 0x2f9a62, seat: 0xa8324a, seatDark: 0x6e2034, velvet: 0x4a1f3c, gold: 0xe8c04a,
  chrome: 0xb8c0d0, popcorn: 0xfff0a0, cupRed: 0xe8384a, pad: 0x3a2f6a,
} as const;
const NEON = [N.pink, N.cyan, N.lime, N.yellow, N.purple, N.orange] as const;
const BODY = [0x2b2f6a, 0x5a2b5f, 0x1f4a5a, 0x5a3a1f, 0x3a1f5a, 0x1f5a3a, 0x5a1f2f] as const;

/** An upright arcade cabinet facing +z (the player stands on that side): 0.9 wide, 1.98 tall. The body is solid. */
function cabinet(body: number, screen: number, marquee: number, n: number): Block[] {
  return [
    P(0, 0, 0, 0.9, 1.0, 0.86, body), P(0, 1.0, -0.2, 0.9, 0.98, 0.46, body), P(0, 0.9, 0.24, 0.92, 0.12, 0.4, N.dark, G),
    P(0, 1.1, 0.04, 0.72, 0.56, 0.03, screen, LIT), P(-0.2 + (n % 5) * 0.1, 1.2 + (n % 3) * 0.12, 0.06, 0.12, 0.1, 0.012, NEON[(n + 2) % 6]!, LIT), P(0.1 - (n % 4) * 0.08, 1.16, 0.06, 0.2, 0.05, 0.012, N.white, LIT),
    P(0, 1.7, 0.06, 0.86, 0.22, 0.08, marquee, LIT), P(-0.16, 1.02, 0.26, 0.04, 0.1, 0.04, N.chrome, G), P(-0.16, 1.11, 0.26, 0.09, 0.09, 0.09, N.red, { shape: 'sphere', ghost: true }), P(0.14, 1.02, 0.26, 0.08, 0.03, 0.08, NEON[n % 6]!, LIT),
    P(0, 0.25, 0.432, 0.3, 0.4, 0.012, N.dark, G), P(0, 0.42, 0.44, 0.05, 0.1, 0.012, N.orange, LIT), P(-0.452, 0.2, 0, 0.012, 1.5, 0.6, marquee, G), P(0.452, 0.2, 0, 0.012, 1.5, 0.6, marquee, G),
  ];
}

/** A stool with a padded top, 0.66 high. */
const stool = (x: number, z: number, color: number, y0 = 0): Block[] => [P(x, y0, z, 0.36, 0.04, 0.36, N.chrome, { shape: 'cyl', ghost: true }), P(x, y0, z, 0.09, 0.56, 0.09, N.chrome, { shape: 'cyl' }), P(x, y0 + 0.56, z, 0.42, 0.1, 0.42, color, { shape: 'cyl' })];

/** A neon tube sign: a dark board with lit lettering, hung with its back on the plane through (x, z), facing q. */
const neon = (lines: readonly string[], size: number, x: number, y0: number, z: number, q: Q, color: number): Block[] => board(lines, size, x, y0, z, q, color, N.darker, true).map((p) => { p.detail = true; return p; });

/** A pool table around (x, z), long side along x: 2.6 by 1.4, the bed 0.86 up. Solid. */
function poolTable(x: number, z: number, n: number): Block[] {
  const out = [P(x, 0, z, 2.2, 0.7, 1.0, 0x4a2f22), P(x, 0.7, z, 2.6, 0.18, 1.4, 0x6e4630), P(x, 0.88, z, 2.3, 0.008, 1.1, N.felt, G)];
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) out.push(P(x + sx * 1.15, 0.882, z + sz * 0.55, 0.14, 0.008, 0.14, N.darker, { shape: 'cyl', ghost: true }));
  const balls = [N.yellow, N.blue, N.red, N.purple, N.orange, N.lime, 0x8a2a2a, N.darker, N.white];
  for (let i = 0; i < 9; i++) out.push(P(x - 0.9 + ((i * 7 + n * 3) % 13) * 0.14, 0.885, z - 0.4 + ((i * 5 + n) % 7) * 0.13, 0.075, 0.075, 0.075, balls[i]!, { shape: 'sphere', ghost: true }));
  out.push(P(x + 0.3, 0.9, z + 0.2 - n * 0.1, 1.5, 0.025, 0.025, 0xd8b070, G));
  // The lamp over it: a long green shade with a lit underside, on two rods from the truss.
  out.push(P(x, 2.7, z, 1.9, 0.28, 0.7, 0x1f6a4a, { shape: 'round', ghost: true }), P(x, 2.69, z, 1.6, 0.03, 0.45, BK.lamp, LIT), P(x - 0.6, 2.98, z, 0.03, 0.9, 0.03, N.dark, G), P(x + 0.6, 2.98, z, 0.03, 0.9, 0.03, N.dark, G));
  return out;
}

/** What is on at the cinema: a saucer taking something up off a hill by night, 48 pixels by 21. */
function film(): string[] {
  const rows: string[] = [];
  for (let r = 0; r < 21; r++) {
    let row = '';
    for (let c = 0; c < 48; c++) {
      const hill = 17 - Math.round(1.4 * Math.sin(c / 6) + 0.8 * Math.sin(c / 2.3));
      let ch = r < 6 ? 'a' : r < 12 ? 'b' : 'd';
      if (r < 14 && (c * 7 + r * 13 + ((c * r) % 5)) % 29 === 0) ch = 'w';
      if ((c - 8) ** 2 + (r - 5) ** 2 <= 9) ch = (c - 9) ** 2 + (r - 4) ** 2 <= 3 ? 'n' : 'm';
      if (r >= 8 && r < 18 && Math.abs(c - 30) <= (r - 8) * 0.45 + 1) ch = 'y';
      if (r >= 12 && r <= 13 && c >= 28 && c <= 31) ch = r === 12 && c === 31 ? 'w' : 'o';
      if (r === 11 && (c === 28 || c === 31)) ch = 'o';
      if (r >= hill) ch = r === hill ? 'h' : 'g';
      if (((c - 30) / 7.5) ** 2 + ((r - 6.5) / 1.7) ** 2 <= 1) ch = r === 7 && c % 3 === 0 ? 'p' : 's';
      if (r <= 5 && ((c - 30) / 3.2) ** 2 + ((r - 5.2) / 2.4) ** 2 <= 1) ch = 'c';
      if (r >= 15 && r < hill && (c === 41 || c === 42) ) ch = 'k';
      if (r === 14 && c >= 40 && c <= 43) ch = 'r';
      row += ch;
    }
    rows.push(row);
  }
  return rows;
}
const FILM_PAL = { a: 0x141a4a, b: 0x2a2468, d: 0x4a2a78, w: 0xffffff, m: 0xfff2b0, n: 0xe8d890, y: 0xfff6a0, o: 0xff8a3d, h: 0x3f9a4a, g: 0x1f5a34, s: 0xb8c4d8, p: 0xff4fa3, c: 0x7fe8ff, k: 0xe8e0d0, r: 0xc8384a } as const;

// Our own wall critter: three eye stalks, one big eye with a pupil, a fringe of feet.
const CRITTER = ['#....#....#', '.#...#...#.', '..#######..', '.#########.', '.###...###.', '.###.#.###.', '.#########.', '.#.#.#.#.#.'];
const ROCKET = ['....#....', '...###...', '...#o#...', '..#####..', '..#####..', '.#######.', '.#.###.#.', '...f.f...', '....f....'];
const HEART = ['.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'];
const PIN = ['..##..', '..##..', '.####.', '..rr..', '.####.', '######', '######', '######', '.####.'];
const STAR = ['....#....', '....#....', '...###...', '#########', '.#######.', '..#####..', '..##.##..', '.##...##.', '.#.....#.'];

export function floor08(kit: FloorKit): FloorContent {
  const H = 11, rng = kit.rng, acc = kit.color;
  const b: Block[] = kit.shell({ height: H, columns: [[-10.5, 12.5], [10.5, 12.5], [-10.5, 25], [10.5, 25]], lamps: false, wall: N.wall, floorColor: N.carpet });
  const spawns: FloorSpawn[] = [], pickups: FloorPickup[] = [], rides: FloorRide[] = [];
  const add = (...lists: (Block | Block[])[]): void => { for (const l of lists) { if (Array.isArray(l)) for (const x of l) b.push(x); else b.push(l); } };

  // --- Carpet, ceiling neon, wall murals ---------------------------------------------------------------------------------
  for (let i = 0; i < 150; i++) {
    const x = rng.range(-33.5, 33.5), z = rng.range(1, 49), k = i % 4, c = [0x3a2f7a, 0x6a2a5a, 0x1f5a6a, 0x5a4a1f][k]!;
    if (Math.abs(x) < 6.5 && z < 8.5) continue;
    if (k === 0) add(P(x, 0.003, z, 0.7, 0.008, 0.12, c, G), P(x, 0.003, z, 0.12, 0.008, 0.7, c, G));
    else if (k === 1) add(P(x, 0.003, z, 0.5, 0.008, 0.5, c, { shape: 'cyl', ghost: true }));
    else if (k === 2) add(P(x, 0.003, z, 0.9, 0.008, 0.1, c, G), P(x + 0.3, 0.003, z + 0.25, 0.9, 0.008, 0.1, c, G));
    else add(P(x, 0.003, z, 0.34, 0.008, 0.34, c, G));
  }
  for (const [z, c] of [[6.25, N.pink], [18.75, N.cyan], [31.25, N.purple], [43.75, N.pink]] as const) add(P(0, H - 1.05, z, 66, 0.1, 0.1, c, { ...LIT, detail: true }), P(0, H - 0.95, z, 66, 0.1, 0.2, N.dark, G));
  for (const [x, c] of [[-21, N.cyan], [-7, N.purple], [7, N.purple], [21, N.cyan]] as const) add(P(x, H - 1.2, 25, 0.1, 0.1, 46, c, { ...LIT, detail: true }), P(x, H - 1.1, 25, 0.2, 0.1, 46, N.dark, G));
  // Neon bands up the side walls and round the columns' heads.
  for (const s of [-1, 1]) for (const [y, c] of [[3.6, N.pink], [3.9, N.cyan]] as const) add(P(s * 34.9, y, 25, 0.06, 0.08, 49, c, { ...LIT, detail: true }));
  for (const [x, z] of [[-10.5, 12.5], [10.5, 12.5], [-10.5, 25], [10.5, 25]] as const) for (const [y, c] of [[4.2, N.pink], [4.5, N.cyan], [4.8, N.lime]] as const) add(P(x, y, z, 1.22, 0.1, 1.22, c, LIT));
  // Murals in fat pixels: left wall over the arcade, right wall over the lanes.
  add(place(pix(CRITTER, 0.42, { '#': N.lime }, { ...LIT, detail: true }, 0.05), -34.86, 14, 1, 5.0), place(pix(ROCKET, 0.4, { '#': N.cyan, o: N.white, f: N.orange }, { ...LIT, detail: true }, 0.05), -34.86, 21, 1, 4.9), place(pix(HEART, 0.42, { '#': N.pink }, { ...LIT, detail: true }, 0.05), -34.86, 27.6, 1, 5.0));
  add(place(pix(PIN, 0.45, { '#': N.white, r: N.red }, { ...LIT, detail: true }, 0.05), 34.86, 30, 3, 4.9), place(pix(STAR, 0.42, { '#': N.yellow }, { ...LIT, detail: true }, 0.05), 34.86, 24, 3, 5.0), P(34.84, 5.2, 18.6, 0.06, 2.6, 2.6, N.blue, { shape: 'sphere', ghost: true, glow: true, detail: true }));
  for (const [dy, dz] of [[1.7, 0.3], [1.9, -0.25], [1.4, -0.2]] as const) add(P(34.8, 5.2 + dy, 18.6 + dz, 0.06, 0.3, 0.3, N.darker, { shape: 'sphere', ghost: true, detail: true }));

  // --- The arch ---------------------------------------------------------------------------------------------------------
  for (const s of [-1, 1]) {
    add(P(s * 5.6, 0, 9.4, 1.1, 5.2, 1.1, N.dark), P(s * 5.6, 0, 9.4, 1.3, 0.4, 1.3, N.trim));
    for (let k = 0; k < 6; k++) add(P(s * 5.6, 0.7 + k * 0.72, 8.84, 0.5, 0.3, 0.03, NEON[k]!, { ...LIT, detail: true }));
    for (const e of [-1, 1]) add(P(s * 5.6 + e * 0.5, 0.4, 8.86, 0.08, 4.8, 0.06, s * e > 0 ? N.pink : N.cyan, { ...LIT, detail: true }));
  }
  add(P(0, 5.2, 9.4, 12.3, 1.7, 1.0, N.dark, G), P(0, 5.2, 8.88, 12.3, 0.08, 0.06, N.pink, { ...LIT, detail: true }), P(0, 6.82, 8.88, 12.3, 0.08, 0.06, N.cyan, { ...LIT, detail: true }));
  add(place(text('REC DECK', 1.0, N.yellow, { ...LIT, detail: true }, 0.06), 0, 8.87, 2, 5.55), place(text('REC DECK', 1.0, N.pink, { ...LIT, detail: true }, 0.03), 0.07, 8.9, 2, 5.49));
  add(kit.number(4.9, 5.5, 8.87, 2, 0.9, acc, true), P(-4.9, 5.95, 8.87, 0.9, 0.9, 0.05, N.lime, { shape: 'sphere', ghost: true, glow: true }), P(-4.9, 6.2, 8.84, 0.34, 0.34, 0.05, N.darker, { shape: 'sphere', ghost: true }));
  for (let i = 0; i < 16; i++) add(P(-5.6 + i * 0.75, 7.0, 9.4, 0.22, 0.22, 0.22, i % 2 ? N.yellow : N.white, { shape: 'sphere', ghost: true, glow: true }));

  // --- The snack bar, in the middle -------------------------------------------------------------------------------------
  const SX = 0, SZ = 19;
  for (const [x, z, w, d] of [[SX, SZ - 3.6, 8, 0.8], [SX - 3.6, SZ, 0.8, 6.4], [SX + 3.6, SZ, 0.8, 6.4], [SX - 1.6, SZ + 3.6, 4.8, 0.8]] as const) {
    add(P(x, 0, z, w, 1.02, d, N.trim), P(x, 1.02, z, w + (w > d ? 0 : 0.24), 0.08, d + (w > d ? 0.24 : 0), N.chrome), P(x, 0.1, z, w + (w > d ? 0 : 0.04), 0.1, d + (w > d ? 0.04 : 0), N.pink, LIT), P(x, 0.7, z, w + (w > d ? 0 : 0.04), 0.06, d + (w > d ? 0.04 : 0), N.cyan, LIT));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(P(SX + sx * 3.6, 0, SZ + sz * 3.6, 0.9, 3.5, 0.9, N.dark), P(SX + sx * 3.6, 1.2, SZ + sz * 3.6, 0.94, 0.08, 0.94, N.yellow, LIT), P(SX + sx * 3.6, 3.2, SZ + sz * 3.6, 0.94, 0.08, 0.94, N.yellow, LIT));
  add(P(SX, 3.5, SZ, 9.4, 0.5, 9.4, N.dark, G), P(SX, 3.44, SZ, 9.0, 0.06, 9.0, BK.lamp, LIT), P(SX, 3.62, SZ, 9.5, 0.1, 9.5, N.pink, { ...LIT, detail: true }), P(SX, 3.86, SZ, 9.5, 0.1, 9.5, N.cyan, { ...LIT, detail: true }));
  for (const [q, x, z] of [[2, SX, SZ - 4.76], [0, SX, SZ + 4.76], [3, SX - 4.76, SZ], [1, SX + 4.76, SZ]] as const) add(place(text(signText('sign.f08.snacks'), 0.34, N.yellow, { ...LIT, detail: true }, 0.03), x, z, q, 3.58));
  // The cup on the roof: striped, lidded, a straw through the top.
  for (let k = 0; k < 6; k++) add(P(SX, 4.0 + k * 0.66, SZ, 3.0 + k * 0.14, 0.66, 3.0 + k * 0.14, k % 2 ? N.white : N.cupRed, { shape: 'cyl', ghost: true, detail: true }));
  add(P(SX, 7.96, SZ, 4.0, 0.2, 4.0, N.white, { shape: 'cyl', ghost: true }), P(SX, 8.16, SZ, 3.5, 0.9, 3.5, 0xdfe8ff, { shape: 'dome', ghost: true }), P(SX + 0.6, 8.3, SZ, 0.3, 1.9, 0.3, N.lime, { shape: 'cyl', ghost: true, glow: true }), P(SX + 1.1, 10.0, SZ, 1.3, 0.3, 0.3, N.lime, { shape: 'round', ghost: true, glow: true }));
  add(P(SX, 5.6, SZ - 1.86, 1.5, 1.5, 0.06, N.yellow, { shape: 'sphere', ghost: true, glow: true }), place(kit.number(0, 0, 0, 2, 0.8, N.cupRed, true), SX + 0.05, SZ - 1.9, 0, 5.95));
  // Behind the counter: popcorn, slush, a soda fountain, hot dogs going round, the till.
  add(P(SX - 2.3, 0, SZ - 1.6, 1.1, 0.9, 1.1, N.cupRed), P(SX - 2.3, 0.9, SZ - 1.6, 1.0, 1.0, 1.0, N.popcorn, { glow: true }), P(SX - 2.3, 1.9, SZ - 1.6, 1.16, 0.16, 1.16, N.cupRed, G), P(SX - 2.3, 0.9, SZ - 1.6, 0.9, 0.5, 0.9, 0xffe070, { shape: 'dome', ghost: true }));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(P(SX - 2.3 + sx * 0.52, 0.9, SZ - 1.6 + sz * 0.52, 0.06, 1.0, 0.06, N.cupRed, G));
  for (let i = 0; i < 3; i++) add(P(SX + 1.4 + i * 0.7, 1.1, SZ - 3.5, 0.5, 0.16, 0.5, N.dark, G), P(SX + 1.4 + i * 0.7, 1.26, SZ - 3.5, 0.46, 0.6, 0.46, [N.cyan, N.pink, N.lime][i]!, { shape: 'cyl', ghost: true, glow: true }), P(SX + 1.4 + i * 0.7, 1.86, SZ - 3.5, 0.5, 0.1, 0.5, N.dark, { shape: 'cyl', ghost: true }));
  add(P(SX + 2.6, 0, SZ + 1.2, 0.9, 0.9, 2.2, N.chrome), P(SX + 2.6, 0.9, SZ + 1.2, 0.8, 0.5, 2.0, N.dark, G));
  for (let i = 0; i < 4; i++) add(P(SX + 2.2, 1.0, SZ + 0.5 + i * 0.46, 0.05, 0.3, 0.1, [N.red, N.orange, N.lime, N.blue][i]!, LIT));
  add(P(SX - 2.6, 0, SZ + 1.4, 0.8, 0.9, 1.6, N.chrome), P(SX - 2.6, 0.9, SZ + 1.4, 0.7, 0.3, 1.4, 0xffd890, { glow: true }));
  for (let i = 0; i < 5; i++) add(P(SX - 2.6, 1.0, SZ + 0.9 + i * 0.26, 0.5, 0.09, 0.09, 0xc8503a, { shape: 'round', ghost: true }));
  add(P(SX - 0.6, 1.1, SZ - 3.5, 0.44, 0.3, 0.4, N.dark, G), P(SX - 0.6, 1.4, SZ - 3.62, 0.36, 0.22, 0.04, N.lime, LIT));
  // On the counter: tubs of popcorn, cups, a tray of something orange.
  for (let i = 0; i < 6; i++) {
    const x = SX - 3.3 + i * 0.5 + (i > 2 ? 0.6 : 0);
    if (i % 2) add(P(x, 1.1, SZ - 3.7, 0.24, 0.3, 0.24, N.white, G), P(x, 1.1, SZ - 3.7, 0.25, 0.3, 0.08, N.cupRed, G), P(x, 1.4, SZ - 3.7, 0.26, 0.12, 0.26, N.popcorn, { shape: 'dome', ghost: true }));
    else add(P(x, 1.1, SZ - 3.7, 0.16, 0.26, 0.16, NEON[i]!, { shape: 'cyl', ghost: true }), P(x + 0.03, 1.36, SZ - 3.7, 0.025, 0.16, 0.025, N.white, G));
  }
  for (const [x, z] of [[SX - 3.6, SZ - 1], [SX + 3.6, SZ - 1.6], [SX + 3.6, SZ + 1.2]] as const) add(P(x, 1.1, z, 0.5, 0.03, 0.36, N.orange, G), P(x, 1.13, z, 0.3, 0.08, 0.2, 0xffb84a, { shape: 'round', ghost: true }));
  // Stools round the outside.
  for (let i = 0; i < 5; i++) add(stool(SX - 2.8 + i * 1.4, SZ - 4.55, i % 2 ? N.pink : N.cyan));
  for (let i = 0; i < 4; i++) add(stool(SX - 4.55, SZ - 2.1 + i * 1.4, i % 2 ? N.lime : N.pink), stool(SX + 4.55, SZ - 2.1 + i * 1.4, i % 2 ? N.cyan : N.yellow));
  add(board(signLines('sign.f08.no_refunds'), 0.1, SX - 1.6, 1.6, SZ + 4.02, 0, N.yellow, N.darker, true), P(SX - 1.6, 1.1, SZ + 3.9, 0.06, 0.5, 0.06, N.chrome, G));
  spawns.push({ kind: 'human', variant: 6, color: N.cupRed, x: SX - 0.2, z: SZ - 2.5, pose: 'talk', yaw: Math.PI });
  spawns.push({ kind: 'human', variant: 5, color: 0x4ac8ff, x: SX - 1.4, z: SZ - 4.55, y: 0.14, pose: 'sit', yaw: 0 }, { kind: 'alien', variant: 2, color: 0xffb04a, x: SX + 4.55, z: SZ - 0.7, y: 0.14, pose: 'sit', yaw: -Math.PI / 2 });
  pickups.push({ kind: 'item', id: 'bulk', x: SX + 0.6, z: SZ + 1.6 });

  // --- The arcade (left) -------------------------------------------------------------------------------------------------
  add(P(-22.2, 0.002, 21, 24.4, 0.006, 22.4, N.carpetAlt, G));
  let n = 0;
  for (const zr of [13.5, 19, 24.5]) {
    for (let x = -30; x < -14.5; x += 1.15) {
      for (const [q, dz] of [[0, 0.44], [2, -0.44]] as const) {
        const dead = n === 23;
        add(place(cabinet(BODY[(n * 3 + Math.round(zr)) % BODY.length]!, dead ? N.darker : [0x1a2a6a, 0x3a1a5a, 0x0a3a4a, 0x4a1a2a][n % 4]!, dead ? N.trim : NEON[(n * 5 + 1) % 6]!, n), x, zr + dz, q));
        if (dead) add(board(signLines('sign.f08.out_of_order'), 0.05, x, 1.2, zr + dz + (q ? -0.07 : 0.07), q, N.darker, N.white, false));
        n++;
      }
    }
    add(P(-22.3, 2.6, zr, 16.6, 0.06, 0.06, N.dark, G), P(-22.3, 2.5, zr, 16.4, 0.08, 0.08, zr > 20 ? N.pink : zr > 15 ? N.cyan : N.lime, { ...LIT, detail: true }));
    for (const x of [-30.4, -14.2]) add(P(x, 2.66, zr, 0.04, H - 3.5, 0.04, N.dark, G));
  }
  // Racing seats along the wall: a screen, a wheel, a bucket seat.
  for (const [z, c] of [[11.8, N.red], [14.4, N.blue], [17, N.yellow]] as const) {
    add(P(-34.2, 0, z, 0.6, 2.2, 1.8, N.dark), P(-33.88, 1.0, z, 0.03, 0.9, 1.4, 0x2a4a8a, LIT), P(-33.86, 1.1, z, 0.012, 0.12, 1.4, 0x5a5a6a, LIT), P(-33.86, 1.22, z - 0.1, 0.012, 0.3, 0.3, c, LIT), P(-34.2, 2.2, z, 0.64, 0.3, 1.84, c, LIT));
    add(P(-33.4, 0, z, 1.0, 0.8, 0.7, N.dark), P(-33.2, 0.86, z, 0.08, 0.4, 0.4, N.darker, { shape: 'sphere', ghost: true }), P(-32.4, 0, z, 0.7, 0.42, 0.7, c, { shape: 'round' }), P(-32.05, 0.3, z, 0.18, 0.9, 0.7, c, { shape: 'round' }), P(-32.9, 0, z, 0.5, 0.14, 0.9, N.dark, G));
  }
  // Claw machines: a lit box of prizes nobody has ever won.
  for (const [z, c] of [[20.6, N.pink], [22.2, N.cyan], [23.8, N.lime]] as const) {
    add(P(-33.9, 0, z, 1.2, 0.9, 1.2, c), P(-33.9, 0.9, z, 1.1, 1.2, 1.1, 0xdff6ff, { glow: true }), P(-33.9, 2.1, z, 1.2, 0.3, 1.2, c), P(-33.9, 2.14, z, 1.24, 0.1, 1.24, N.white, LIT), P(-33.28, 0.5, z, 0.04, 0.2, 0.5, N.dark, G), P(-33.26, 0.75, z + 0.3, 0.06, 0.1, 0.06, N.red, { shape: 'sphere', ghost: true }));
    for (const sz of [-1, 1]) add(P(-33.32, 0.9, z + sz * 0.56, 0.06, 1.2, 0.06, c, G));
    for (let k = 0; k < 5; k++) add(P(-33.32, 0.92 + (k % 2) * 0.16, z - 0.4 + k * 0.2, 0.05, 0.2, 0.2, NEON[(k + Math.round(z)) % 6]!, { shape: 'sphere', ghost: true }));
    add(P(-33.32, 1.7, z + 0.1, 0.04, 0.4, 0.04, N.chrome, G), P(-33.32, 1.6, z + 0.1, 0.05, 0.12, 0.26, N.chrome, G));
  }
  spawns.push({ kind: 'alien', variant: 0, color: 0x8fe86a, x: -32.6, z: 22.2, pose: 'panic', yaw: -Math.PI / 2 });
  // The dance pad: eight lit arrows, a tower of screen and speakers.
  add(P(-33, 0, 28.4, 2.4, 0.2, 2.4, N.dark), P(-34.3, 0, 28.4, 0.6, 2.8, 2.4, N.dark), P(-33.98, 1.3, 28.4, 0.03, 1.2, 1.9, 0x3a1a6a, LIT), P(-33.96, 1.6, 28.4, 0.012, 0.2, 1.2, N.pink, LIT), P(-33.96, 2.0, 28.1, 0.012, 0.2, 0.6, N.cyan, LIT), P(-34.3, 2.8, 28.4, 0.64, 0.16, 2.44, N.pink, LIT));
  for (let i = 0; i < 9; i++) if (i !== 4) add(P(-33 + (Math.floor(i / 3) - 1) * 0.72, 0.2, 28.4 + ((i % 3) - 1) * 0.72, 0.62, 0.012, 0.62, i % 2 ? N.cyan : N.pink, LIT));
  for (const sz of [-1, 1]) add(P(-33.9, 0.3, 28.4 + sz * 1.0, 0.3, 0.5, 0.3, N.darker, G), P(-33.74, 0.42, 28.4 + sz * 1.0, 0.012, 0.26, 0.26, N.trim, { shape: 'sphere', ghost: true }));
  add(railing('x', 29.56, -33.6, -31.9, 0.2, N.pink));
  spawns.push({ kind: 'human', variant: 0, color: 0xff6fa8, x: -33, z: 28.4, y: 0.2, pose: 'wave', yaw: -Math.PI / 2 });
  // Air hockey and table football.
  for (const x of [-28.5, -24.5]) {
    add(P(x, 0, 28.6, 2.2, 0.75, 1.1, N.trim), P(x, 0.75, 28.6, 2.5, 0.14, 1.36, N.blue, { shape: 'round' }), P(x, 0.89, 28.6, 2.3, 0.008, 1.16, 0xe8f4ff, LIT), P(x, 0.895, 28.6, 0.04, 0.008, 1.16, N.red, G), P(x, 0.895, 28.6, 0.5, 0.008, 0.5, N.red, { shape: 'cyl', ghost: true }), P(x, 0.896, 28.6, 0.42, 0.008, 0.42, 0xe8f4ff, { shape: 'cyl', ghost: true }));
    add(P(x - 0.8, 0.9, 28.5, 0.16, 0.08, 0.16, N.pink, { shape: 'cyl', ghost: true }), P(x + 0.9, 0.9, 28.8, 0.16, 0.08, 0.16, N.lime, { shape: 'cyl', ghost: true }), P(x + 0.2, 0.9, 28.3, 0.1, 0.02, 0.1, N.yellow, { shape: 'cyl', ghost: true }), P(x, 2.2, 28.6, 2.0, 0.1, 0.2, N.dark, G), P(x, 2.16, 28.6, 1.8, 0.04, 0.1, N.cyan, LIT));
    for (const sx of [-1, 1]) add(P(x + sx * 1.0, 0.89, 28.6, 0.04, 1.3, 0.04, N.dark, G));
  }
  add(P(-20.2, 0, 28.6, 1.4, 0.8, 0.8, 0x4a2f22), P(-20.2, 0.8, 28.6, 1.5, 0.16, 0.9, 0x6e4630), P(-20.2, 0.9, 28.6, 1.3, 0.07, 0.7, N.felt, G));
  for (let i = 0; i < 4; i++) { add(P(-20.7 + i * 0.34, 1.0, 28.6, 0.03, 0.03, 1.4, N.chrome, G)); for (let k = 0; k < 3; k++) add(P(-20.7 + i * 0.34, 0.96, 28.4 + k * 0.2, 0.06, 0.12, 0.05, i % 2 ? N.red : N.blue, G)); }
  // Hoops and pinball against the cinema wall.
  for (const [x, i] of [[-27.6, 0], [-25.2, 1], [-22.8, 2]] as const) {
    add(P(x, 0, 32.2, 1.5, 0.9, 1.2, N.trim), P(x, 0.9, 32.5, 1.5, 0.3, 0.6, N.dark, G), P(x, 1.9, 32.76, 1.5, 1.3, 0.1, N.dark, G), P(x, 2.2, 32.7, 0.9, 0.6, 0.02, N.white, G), P(x, 2.28, 32.68, 0.4, 0.3, 0.012, N.red, G), P(x, 2.1, 32.4, 0.5, 0.04, 0.5, N.orange, { shape: 'cyl', ghost: true }), P(x, 2.11, 32.4, 0.4, 0.04, 0.4, N.darker, { shape: 'cyl', ghost: true }));
    add(P(x, 3.2, 32.76, 1.5, 0.4, 0.1, N.darker, G), place(text(String([42, 7, 113][i]), 0.24, [N.lime, N.red, N.yellow][i]!, LIT, 0.02), x, 32.7, 2, 3.28));
    for (let k = 0; k < 3; k++) add(P(x - 0.4 + k * 0.4, 0.9, 32.0, 0.26, 0.26, 0.26, N.orange, { shape: 'sphere', ghost: true }));
    for (const sx of [-1, 1]) add(P(x + sx * 0.74, 0.9, 32.2, 0.03, 2.3, 0.03, N.chrome, G));
  }
  for (const [x, i] of [[-19.6, 0], [-18.2, 1], [-16.8, 2], [-15.4, 3]] as const) {
    add(P(x, 0, 32.0, 0.8, 0.85, 1.5, BODY[i + 1]!), P(x, 0.85, 31.9, 0.8, 0.12, 1.3, N.dark, G), P(x, 0.97, 31.9, 0.7, 0.012, 1.2, [0x2a4a9a, 0x7a2a6a, 0x2a7a5a, 0x8a5a2a][i]!, LIT), P(x, 0.9, 32.64, 0.8, 0.9, 0.2, BODY[i + 1]!, G), P(x, 1.1, 32.53, 0.7, 0.6, 0.02, NEON[i + 1]!, LIT));
    for (let k = 0; k < 4; k++) add(P(x - 0.2 + (k % 2) * 0.4, 0.985, 31.6 + k * 0.22, 0.12, 0.03, 0.12, NEON[(k + i) % 6]!, { shape: 'cyl', ghost: true, glow: true }));
    add(P(x + 0.1, 0.985, 31.42, 0.05, 0.05, 0.05, N.chrome, { shape: 'sphere', ghost: true }));
  }
  spawns.push({ kind: 'human', variant: 7, color: 0x1a1a22, x: -18.2, z: 30.8, pose: 'idle', yaw: 0 }, { kind: 'human', variant: 5, color: 0xffd04a, x: -22.5, z: 14.75, pose: 'idle', yaw: Math.PI }, { kind: 'alien', variant: 1, color: 0x7a9aff, x: -26, z: 20.2, pose: 'talk', yaw: Math.PI }, { kind: 'wizard', variant: 0, color: 0x7a4ad8, x: -17.5, z: 23.25, pose: 'idle', yaw: 0 });
  spawns.push({ kind: 'human', variant: 5, color: 0x6ad88a, x: -12.4, z: 20 }, { kind: 'human', variant: 0, color: 0x8a6aff, x: -12.6, z: 29 });
  add(neon(signLines('sign.f08.arcade'), 0.6, -22.3, 5.6, 10.3, 2, N.lime), P(-22.3, 6.9, 10.3, 0.04, H - 7.4, 0.04, N.dark, G), P(-24.3, 6.9, 10.3, 0.04, H - 7.4, 0.04, N.dark, G), P(-20.3, 6.9, 10.3, 0.04, H - 7.4, 0.04, N.dark, G));
  rides.push({ kind: 'board', x: -12.2, z: 16, yaw: 0 });

  // --- The prize counter (near left) ----------------------------------------------------------------------------------------
  add(P(-22, 0, 5.6, 19, 1.0, 0.9, N.trim), P(-22, 1.0, 5.6, 19.2, 0.06, 1.0, N.chrome), P(-22, 0.16, 6.07, 18.8, 0.7, 0.03, 0xdff6ff, { glow: true }), P(-22, 0.1, 6.08, 19, 0.06, 0.04, N.pink, LIT), P(-22, 0.88, 6.08, 19, 0.06, 0.04, N.pink, LIT));
  for (let i = 0; i < 30; i++) add(P(-31 + i * 0.62, 0.2 + (i % 3) * 0.2, 6.1, 0.2, 0.16, 0.03, NEON[i % 6]!, { shape: i % 2 ? 'sphere' : 'round', ghost: true }));
  add(P(-22.5, 0, 0.9, 20, 3.4, 0.7, N.dark));
  for (let lv = 0; lv < 5; lv++) {
    add(P(-22.5, 0.5 + lv * 0.62, 1.3, 20, 0.05, 0.14, N.cyan, lv % 2 ? LIT : G));
    for (let i = 0; i < 26; i++) {
      const x = -32 + i * 0.76 + (lv % 2) * 0.3, c = rng.pick([...NEON, N.white, N.red, N.blue]), s = rng.range(0.26, 0.46);
      if (rng.next() < 0.18) continue;
      add(P(x, 0.55 + lv * 0.62, 1.34, s, s, 0.3, c, { shape: rng.next() < 0.5 ? 'sphere' : 'round', ghost: true }));
      if (rng.next() < 0.4) add(P(x - s * 0.2, 0.55 + lv * 0.62 + s * 0.55, 1.5, 0.06, 0.06, 0.03, N.darker, G), P(x + s * 0.2, 0.55 + lv * 0.62 + s * 0.55, 1.5, 0.06, 0.06, 0.03, N.darker, G));
    }
  }
  add(neon(signLines('sign.f08.prizes'), 0.5, -22.5, 3.7, 1.26, 0, N.pink), board(signLines('sign.f08.all_prizes_9999999_ticke'), 0.09, -27, 1.5, 6.1, 0, N.yellow, N.darker, true), P(-27, 1.06, 6.0, 0.05, 0.44, 0.05, N.chrome, G));
  // The big one nobody can afford: a plush slug two and a half metres long, with a price tag.
  add(P(-10.4, 0, 3.2, 1.7, 1.3, 2.8, 0x9ae06a, { shape: 'round' }), P(-10.4, 1.0, 4.2, 1.3, 1.1, 1.2, 0xa8ec78, { shape: 'round' }), P(-10.4, 0.02, 3.2, 1.9, 0.2, 3.0, 0xd8f4a8, { shape: 'round', ghost: true }));
  for (const sx of [-1, 1]) add(P(-10.4 + sx * 0.3, 2.0, 4.5, 0.1, 0.6, 0.1, 0xa8ec78, G), P(-10.4 + sx * 0.3, 2.55, 4.5, 0.3, 0.3, 0.3, N.white, { shape: 'sphere', ghost: true }), P(-10.4 + sx * 0.3, 2.62, 4.63, 0.14, 0.14, 0.08, N.darker, { shape: 'sphere', ghost: true }));
  add(P(-10.4, 1.3, 4.81, 0.5, 0.08, 0.03, N.darker, G), P(-9.5, 1.5, 4.3, 0.3, 0.4, 0.02, N.white, G), P(-9.5, 1.9, 4.3, 0.02, 0.3, 0.02, N.darker, G));
  add(P(-12.2, 0, 7, 0.9, 1.5, 0.8, N.yellow), P(-12.2, 0.9, 7.41, 0.5, 0.1, 0.02, N.darker, G), P(-12.2, 1.1, 7.41, 0.7, 0.3, 0.02, N.lime, LIT), P(-12.2, 1.5, 7, 0.94, 0.1, 0.84, N.red, LIT));
  spawns.push({ kind: 'human', variant: 1, color: 0x7a4ad8, x: -22, z: 3.6, pose: 'idle', yaw: 0 });
  pickups.push({ kind: 'weapon', wid: 'scatter', x: -31.5, z: 3.4 });

  // --- Near right: shoes, vending, the photo booth -------------------------------------------------------------------------
  add(P(26.5, 0, 5.6, 13, 1.0, 0.9, N.trim), P(26.5, 1.0, 5.6, 13.2, 0.06, 1.0, N.chrome), P(26.5, 0.1, 6.07, 13, 0.06, 0.04, N.cyan, LIT), P(26.5, 0.88, 6.07, 13, 0.06, 0.04, N.cyan, LIT), P(27, 0, 0.9, 14, 2.6, 0.7, N.dark));
  for (let lv = 0; lv < 5; lv++) {
    add(P(27, 0.3 + lv * 0.46, 1.28, 14, 0.04, 0.1, N.trim, G));
    for (let i = 0; i < 24; i++) if ((i * 7 + lv * 3) % 5) for (const e of [0, 0.16]) add(P(20.6 + i * 0.56 + e, 0.34 + lv * 0.46, 1.36, 0.13, 0.12, 0.3, [N.red, N.blue, N.white, 0x8a5a3a][(i + lv) % 4]!, { shape: 'round', ghost: true }));
  }
  add(neon(signLines('sign.f08.shoes'), 0.4, 27, 2.8, 1.26, 0, N.cyan), board(signLines('sign.f08.ring_bell'), 0.08, 24, 1.3, 6.1, 0, N.darker, N.white, false), P(24, 1.06, 5.9, 0.16, 0.1, 0.16, N.gold, { shape: 'dome', ghost: true }));
  for (const [x, c, i] of [[9.6, N.red, 0], [11, N.blue, 1], [12.4, N.lime, 2]] as const) {
    add(P(x, 0, 1.1, 1.2, 2.1, 0.9, N.dark), P(x - 0.12, 0.7, 1.56, 0.8, 1.2, 0.02, 0xdff6ff, { glow: true }), P(x, 1.96, 1.56, 1.1, 0.1, 0.02, c, LIT), P(x + 0.42, 1.0, 1.56, 0.14, 0.5, 0.02, c, LIT), P(x - 0.12, 0.25, 1.56, 0.7, 0.2, 0.02, N.darker, G));
    for (let k = 0; k < 12; k++) add(P(x - 0.4 + (k % 4) * 0.19, 0.78 + Math.floor(k / 4) * 0.38, 1.58, 0.12, 0.26, 0.02, NEON[(k + i * 2) % 6]!, G));
  }
  add(P(16.2, 0, 1.6, 1.8, 2.3, 1.6, N.pink), P(16.2, 2.3, 1.6, 1.9, 0.2, 1.7, N.white, LIT), P(15.7, 0.5, 2.41, 0.7, 1.7, 0.03, N.velvet, G), P(16.7, 0.9, 2.41, 0.7, 0.8, 0.02, N.white, LIT), P(16.7, 0.3, 2.41, 0.5, 0.1, 0.02, N.darker, G));
  for (let k = 0; k < 4; k++) add(P(16.7, 1.52 - k * 0.19, 2.43, 0.16, 0.15, 0.012, [N.cyan, N.yellow, N.lime, N.purple][k]!, G));
  add(lockers(34.4, 3.2, 3, 6, 0x5a4a8a), lockers(18.6, 0.85, 0, 2, 0x5a4a8a));
  pickups.push({ kind: 'item', id: 'drops', x: 31.5, z: 3.5 });
  // The floor between the machines and the lanes: two tall tables with stools, a coin rocket for small astronauts, a bin.
  for (const [x, z, c] of [[9.4, 6.4, N.pink], [13.2, 7.6, N.cyan]] as const) {
    add(P(x, 0, z, 0.5, 0.05, 0.5, N.chrome, { shape: 'cyl', ghost: true }), P(x, 0, z, 0.12, 1.05, 0.12, N.chrome, { shape: 'cyl' }), P(x, 1.05, z, 1.0, 0.06, 1.0, N.dark, { shape: 'cyl' }), P(x, 1.04, z, 1.06, 0.03, 1.06, c, { shape: 'cyl', ghost: true, glow: true }));
    add(P(x + 0.2, 1.11, z - 0.1, 0.14, 0.22, 0.14, N.cupRed, { shape: 'cyl', ghost: true }), P(x - 0.2, 1.11, z + 0.15, 0.22, 0.16, 0.22, N.popcorn, { shape: 'dome', ghost: true }));
    for (const [dx, dz] of [[-0.95, 0], [0.95, 0], [0, 0.95]] as const) add(stool(x + dx, z + dz, c));
  }
  add(P(17.6, 0, 7.4, 1.0, 0.5, 1.6, N.trim, { shape: 'round' }), P(17.6, 0.5, 7.4, 0.7, 0.8, 1.5, N.white, { shape: 'round' }), P(17.6, 0.9, 8.3, 0.5, 0.5, 0.6, N.red, { shape: 'cone', ghost: true }), P(17.6, 1.1, 7.5, 0.4, 0.4, 0.5, N.cyan, { shape: 'sphere', ghost: true, glow: true }));
  for (const s of [-1, 1]) add(P(17.6 + s * 0.45, 0.5, 6.7, 0.1, 0.6, 0.5, N.red, { shape: 'prismZ', ghost: true }));
  add(P(17.6, 0.3, 6.55, 0.3, 0.3, 0.1, N.orange, { shape: 'cone', ghost: true, glow: true }), board(signLines('sign.f08.1_coin_space'), 0.07, 16.9, 0.9, 6.0, 2, N.yellow, N.darker, true), P(16.9, 0, 6.03, 0.05, 0.9, 0.05, N.chrome, G));
  add(P(7.6, 0, 1.0, 0.6, 0.9, 0.6, N.trim, { shape: 'cyl' }), P(7.6, 0.9, 1.0, 0.64, 0.08, 0.64, N.lime, { shape: 'cyl', ghost: true, glow: true }));
  spawns.push({ kind: 'human', variant: 5, color: 0xff9ad0, x: 10.35, z: 6.4, y: 0.14, pose: 'sit', yaw: -Math.PI / 2 });

  // --- The lanes (right) ----------------------------------------------------------------------------------------------------
  const LANES = [19.5, 23.5, 27.5, 31.5], LZ0 = 16, LZ1 = 33.2, LM = (LZ0 + LZ1) / 2, LL = LZ1 - LZ0;
  add(P(25.2, 0, 13.4, 19, 0.06, 5.2, N.lane), P(15.6, 0, 22.5, 0.3, 1.1, 22, N.trim), P(15.6, 1.1, 22.5, 0.36, 0.08, 22, N.pink, { ...LIT, detail: true }));
  for (let x = 16.2; x < 34.6; x += 0.5) add(P(x, 0.06, 13.4, 0.02, 0.004, 5.2, N.laneDark, G));
  add(P(25.2, 0.062, LZ0, 19, 0.006, 0.08, N.red, LIT));
  LANES.forEach((x, i) => {
    add(P(x, 0, LM, 1.3, 0.06, LL, N.lane), P(x - 0.8, 0, LM, 0.3, 0.03, LL, N.darker), P(x + 0.8, 0, LM, 0.3, 0.03, LL, N.darker));
    for (const dx of [-0.33, 0, 0.33]) add(P(x + dx, 0.06, LM, 0.015, 0.004, LL, N.laneDark, G));
    for (let k = 0; k < 5; k++) add(P(x + (k - 2) * 0.24, 0.061, LZ0 + 4.4 - Math.abs(k - 2) * 0.35, 0.07, 0.004, 0.3, N.laneDark, G));
    for (let k = 0; k < 5; k++) add(P(x + (k - 2) * 0.24, 0.061, LZ0 + 2, 0.05, 0.004, 0.05, N.laneDark, { shape: 'cyl', ghost: true }));
    add(P(x, 0.061, LZ1 - 1.4, 1.3, 0.004, 0.04, N.laneDark, G));
    // Pins. Lane 2's are a funny colour and do not all touch the floor; lane 4 has just been cleared out.
    const haunted = i === 1;
    for (let r = 0; r < 4; r++) for (let k = 0; k <= r; k++) {
      const px = x + (k - r / 2) * 0.3, pz = LZ1 - 1.2 + r * 0.28;
      if (i === 3) { if ((r + k) % 3 === 0) add(P(px + 0.1, 0.06, pz - 0.1 * r, 0.4, 0.13, 0.13, N.white, { shape: 'round' })); continue; }
      const up = haunted ? 0.06 + ((r * 3 + k * 5) % 4) * 0.22 : 0.06;
      add(P(px, up, pz, 0.13, 0.26, 0.13, haunted ? 0x9affb0 : N.white, { shape: 'cyl', glow: haunted, ghost: haunted && up > 0.1 }), P(px, up + 0.26, pz, 0.09, 0.14, 0.09, haunted ? 0x9affb0 : N.white, { shape: 'sphere', ghost: true, glow: haunted }), P(px, up + 0.24, pz, 0.1, 0.03, 0.1, haunted ? 0x2a8a4a : N.red, { shape: 'cyl', ghost: true }));
    }
    // The mask over the pins: the lane's number, and what it is thinking.
    add(place(text(String(i + 1), 0.55, haunted ? 0x9affb0 : N.yellow, { ...LIT, detail: true }, 0.03), x, 33.36, 2, 1.55), P(x, 0.06, 33.39, 1.9, 0.94, 0.02, N.darker, G), P(x, 1.0, 33.37, 1.94, 0.06, 0.04, haunted ? 0x9affb0 : NEON[i * 2]!, LIT));
    // Score screen over the approach.
    add(P(x, 3.0, 15.6, 1.9, 1.0, 0.16, N.dark, G), P(x, 3.06, 15.51, 1.7, 0.88, 0.02, haunted ? 0x0a2a1a : 0x101a4a, LIT), place(text(['087', '666', '142', '300'][i]!, 0.36, haunted ? 0x9affb0 : N.white, LIT, 0.02), x + 0.2, 15.49, 2, 3.3), P(x - 0.6, 3.36, 15.49, 0.2, 0.2, 0.02, NEON[i]!, LIT), P(x, 4.0, 15.6, 0.05, H - 4.9, 0.05, N.dark, G));
  });
  // Between the lanes: raised dividers with a line of light, ball returns at the approach end.
  for (const [x, w] of [[17.15, 2.8], [21.5, 2.1], [25.5, 2.1], [29.5, 2.1], [33.7, 2.5]] as const) add(P(x, 0, LM, w, 0.3, LL, N.trim), P(x, 0.3, LM, 0.12, 0.02, LL, x > 20 && x < 24 ? 0x9affb0 : x > 26 ? N.cyan : N.pink, { ...LIT, detail: true }));
  for (const x of [21.5, 29.5]) {
    add(P(x, 0, 14.7, 0.7, 0.8, 1.9, N.pad, { shape: 'round' }), P(x, 0.8, 14.3, 0.9, 0.06, 0.9, N.chrome, { shape: 'cyl', ghost: true }), P(x, 0.2, 15.67, 0.4, 0.3, 0.04, N.darker, G));
    for (let k = 0; k < 4; k++) add(P(x + Math.cos(k * 1.57) * 0.26, 0.84, 14.3 + Math.sin(k * 1.57) * 0.26, 0.25, 0.25, 0.25, NEON[(k + Math.round(x)) % 6]!, { shape: 'sphere', ghost: true }));
    // A bench with its back to the hall, and a table for drinks.
    add(P(x, 0.06, 11.4, 3.2, 0.4, 0.6, N.seat, { shape: 'round' }), P(x, 0.46, 11.12, 3.2, 0.5, 0.14, N.seatDark, { shape: 'round' }), P(x + 2.3, 0.06, 11.6, 0.08, 0.7, 0.08, N.chrome), P(x + 2.3, 0.76, 11.6, 0.7, 0.05, 0.7, N.dark, { shape: 'cyl', ghost: true }), P(x + 2.2, 0.81, 11.6, 0.14, 0.2, 0.14, N.cupRed, { shape: 'cyl', ghost: true }));
  }
  // Lane 2's ball, which nobody threw, hanging over the boards with a tail of light.
  add(P(23.5, 0.8, 26, 0.3, 0.3, 0.3, 0x9affb0, { shape: 'sphere', ghost: true, glow: true }));
  for (let k = 1; k < 6; k++) add(P(23.5, 0.86 - k * 0.012, 26 - k * 0.42, 0.24 - k * 0.035, 0.24 - k * 0.035, 0.24 - k * 0.035, 0x4ad880, { shape: 'sphere', ghost: true, glow: true }));
  add(neon(signLines('sign.f08.lane_2_is_haunted'), 0.16, 23.5, 4.3, 15.6, 2, 0x9affb0), neon(signLines('sign.f08.bowl'), 0.6, 25.2, 5.9, 10.5, 2, N.cyan), P(24, 6.9, 10.5, 0.04, H - 7.4, 0.04, N.dark, G), P(26.4, 6.9, 10.5, 0.04, H - 7.4, 0.04, N.dark, G));
  // The pin machines: one long housing, a striped mask, vents on top.
  add(P(25.2, 1.0, 34.5, 19, 2.4, 2.2, N.dark), P(25.2, 0, 34.9, 19, 1.0, 1.4, N.dark), P(25.2, 1.06, 33.38, 19, 1.5, 0.03, N.pad, G), P(25.2, 2.56, 33.37, 19, 0.08, 0.04, N.pink, { ...LIT, detail: true }), P(25.2, 3.4, 34.5, 19.1, 0.1, 2.3, N.trim, G));
  for (let x = 16.4; x < 34.5; x += 1.0) if (LANES.every((l) => Math.abs(l - x) > 0.7)) add(P(x, 1.1, 33.36, 0.12, 1.4, 0.02, x % 2 > 1 ? N.cyan : N.purple, LIT));
  spawns.push({ kind: 'alien', variant: 1, color: 0xff7ad0, x: 19.5, z: 15.2, y: 0.06, pose: 'wave', yaw: 0 }, { kind: 'human', variant: 8, color: 0xffa040, x: 27.5, z: 14.4, y: 0.06, pose: 'idle', yaw: 0 }, { kind: 'human', variant: 4, color: 0x6a8aff, x: 28.8, z: 11.45, y: 0.0, pose: 'sit', yaw: 0 }, { kind: 'wizard', variant: 3, color: 0x3a8a6a, x: 22.3, z: 11.45, y: 0.0, pose: 'sit', yaw: 0 });
  // Behind the pins: the service corridor. Spare pins in crates, a panel, somebody who is meant to be fixing lane 2.
  add(P(25.2, 0.003, 36.6, 19, 0.008, 1.9, 0x3a3a48, G), board(signLines('sign.f08.staff_only_ish'), 0.1, 15.9, 2.0, 35.62, 0, N.yellow, N.darker, true));
  for (const x of LANES) { add(P(x, 0.4, 35.64, 1.4, 1.6, 0.06, BK.steelDark, G), P(x - 0.4, 1.4, 35.69, 0.2, 0.2, 0.02, x === 23.5 ? N.red : N.lime, LIT), P(x + 0.2, 0.7, 35.69, 0.6, 0.5, 0.02, N.darker, G)); for (let k = 0; k < 4; k++) add(P(x + 0.2, 0.76 + k * 0.1, 35.7, 0.5, 0.03, 0.012, BK.steel, G)); }
  for (const [x, z] of [[18, 37.2], [21.4, 37.3], [30.6, 37.2]] as const) {
    add(P(x, 0, z, 0.9, 0.6, 0.7, BK.crate), P(x, 0.6, z, 0.94, 0.04, 0.74, BK.crateDark, G));
    for (let k = 0; k < 4; k++) add(P(x - 0.27 + k * 0.18, 0.6, z, 0.12, 0.26, 0.12, N.white, { shape: 'cyl', ghost: true }), P(x - 0.27 + k * 0.18, 0.86, z, 0.08, 0.12, 0.08, N.white, { shape: 'sphere', ghost: true }));
  }
  spawns.push({ kind: 'human', variant: 8, color: 0x4a6a8a, x: 24.4, z: 36.5, pose: 'talk', yaw: Math.PI });
  pickups.push({ kind: 'star', x: 33.6, z: 36.5 });

  // --- The cinema (far left) -----------------------------------------------------------------------------------------------
  const CW = 0x3a1f38, TX0 = -29.5, TD = 1.75, CZ = 41.3;
  add(partition('x', 33, -34.9, -12.85, 6.6, CW, [{ from: -33.7, to: -31, top: 2.7 }]), partition('z', -13, 33.15, 49.9, 6.6, CW, [{ from: 44, to: 46.4, top: 5.9, bottom: 3.2 }]));
  add(P(-23.9, 6.6, 33, 22.3, 0.2, 0.5, N.gold, G), P(-13, 6.6, 41.5, 0.5, 0.2, 17, N.gold, G), P(-32.35, 0.004, 33, 2.7, 0.01, 0.5, N.seat, G));
  // The marquee over the way in.
  add(P(-31.7, 2.9, 32.5, 5.6, 1.5, 0.7, N.dark, G), P(-31.7, 2.84, 32.5, 5.8, 0.08, 0.8, N.yellow, { ...LIT, detail: true }), P(-31.7, 4.4, 32.5, 5.8, 0.08, 0.8, N.yellow, { ...LIT, detail: true }), place(text(signText('sign.f08.now_showing'), 0.34, N.white, { ...LIT, detail: true }, 0.03), -31.7, 32.13, 2, 3.75), place(text(signText('sign.f08.it_came_from_b4'), 0.3, N.pink, { ...LIT, detail: true }, 0.03), -31.7, 32.13, 2, 3.2));
  for (let i = 0; i < 12; i++) add(P(-34.4 + i * 0.49, 4.62, 32.3, 0.16, 0.16, 0.16, i % 2 ? N.yellow : N.white, { shape: 'sphere', ghost: true, glow: true }));
  add(neon(signLines('sign.f08.cinema'), 0.5, -31.7, 5.0, 32.5, 2, N.red), P(-34.25, 0, 32.4, 0.5, 1.0, 0.5, N.gold, { shape: 'cyl' }), P(-30.8, 0, 32.4, 0.5, 1.0, 0.5, N.gold, { shape: 'cyl' }), P(-34.25, 1.0, 32.4, 0.3, 0.3, 0.3, N.seat, { shape: 'sphere', ghost: true }), P(-30.8, 1.0, 32.4, 0.3, 0.3, 0.3, N.seat, { shape: 'sphere', ghost: true }));
  // The screen, with drapes either side.
  add(P(-34.8, 1.6, CZ + 0.2, 0.2, 5.9, 12.8, N.darker, G), place(pix(film(), 0.25, FILM_PAL, { ...LIT, detail: true }, 0.04), -34.68, CZ + 0.2, 1, 1.9));
  for (const z of [34.3, 48.5]) for (let k = 0; k < 4; k++) add(P(-34.6 + (k % 2) * 0.12, 0, z - 0.5 + k * 0.34, 0.3, 7.6, 0.34, k % 2 ? N.seat : N.seatDark, G));
  add(P(-34.6, 7.5, CZ + 0.2, 0.5, 0.8, 15, N.seatDark, G), P(-34.3, 7.4, CZ + 0.2, 0.1, 0.16, 15, N.gold, G));
  // Tiers: eight steps of 0.4 m, the last a landing level with the mezzanine. Step lights down the aisle.
  for (let k = 1; k <= 8; k++) {
    const x0 = TX0 + TD * (k - 1), len = -13.15 - x0;
    add(P(x0 + len / 2, 0.4 * (k - 1), CZ + 0.225, len, 0.4, 16.45, k % 2 ? 0x2a1c34 : 0x34223e), P(x0 + 0.02, 0.4 * k - 0.1, 34.2, 0.05, 0.06, 1.6, N.yellow, LIT), P(x0 + 0.02, 0.4 * k - 0.1, 49.1, 0.05, 0.06, 0.6, N.yellow, LIT));
    if (k === 8) continue;
    for (let z = 36.1, i = 0; z < 48.7; z += 0.84, i++) add(P(x0 + 1.0, 0.4 * k, z, 0.6, 0.42, 0.66, N.seat, { shape: 'round' }), P(x0 + 1.4, 0.4 * k, z, 0.16, 0.98, 0.7, N.seatDark, { shape: 'round' }));
  }
  const seatZ = (i: number): number => 36.1 + i * 0.84, seatX = (k: number): number => TX0 + TD * (k - 1) + 1.0;
  const watcher = (k: number, i: number, kind: FloorSpawn['kind'], variant: number, color: number, pose: FloorSpawn['pose'] = 'sit'): void => { spawns.push({ kind, variant, color, x: seatX(k), z: seatZ(i), y: 0.4 * k - 0.1, pose, yaw: -Math.PI / 2 }); };
  watcher(2, 6, 'wizard', 1, 0x5a3a9a); watcher(3, 6, 'human', 4, 0x8a5a7a, 'talk'); watcher(4, 3, 'alien', 0, 0x7ad8a0); watcher(4, 4, 'alien', 2, 0xd87aa0); watcher(6, 10, 'human', 7, 0x22222a); watcher(1, 11, 'human', 5, 0xffb84a); watcher(7, 1, 'human', 2, 0x3a4a7a);
  // Bean bags down the front, spilled popcorn, exit lights.
  for (const [z, c] of [[37.5, N.pink], [39.6, N.cyan], [43.4, N.lime], [45.8, N.purple]] as const) add(P(-31.4, 0, z, 1.1, 0.45, 1.1, c, { shape: 'round' }));
  for (let i = 0; i < 26; i++) add(P(-30.8 + rng.range(-0.9, 0.9), 0.005, 35 + rng.range(-0.7, 0.7), 0.07, 0.05, 0.07, N.popcorn, G));
  add(P(-30.6, 0, 34.6, 0.3, 0.36, 0.3, N.cupRed, { shape: 'round', ghost: true }), neon(signLines('sign.f08.exit'), 0.14, -32.35, 2.8, 33.17, 0, N.lime), neon(signLines('sign.f08.disco'), 0.14, -13.17, 6.0, 45.2, 3, N.pink));
  // The landing: the projector on its stand, and the booth in the corner where the reels are kept.
  add(P(-15.6, 3.2, 40.4, 0.6, 1.0, 0.6, N.dark), P(-15.7, 4.2, 40.4, 1.0, 0.5, 0.6, BK.steelDark, G), P(-16.24, 4.34, 40.4, 0.1, 0.24, 0.24, 0xfff6c0, { shape: 'sphere', ghost: true, glow: true }), P(-15.5, 4.7, 40.2, 0.1, 0.5, 0.5, N.dark, { shape: 'sphere', ghost: true }), P(-15.5, 4.7, 40.62, 0.1, 0.5, 0.5, N.dark, { shape: 'sphere', ghost: true }));
  add(partition('x', 47.4, -17.2, -13.15, 2.6, CW, [{ from: -15.6, to: -14.3, top: 2.1 }], 0.2, 3.2), P(-17.15, 3.2, 48.6, 0.2, 2.6, 2.6, CW), P(-15.2, 5.8, 48.6, 4.1, 0.14, 2.7, N.darker, G), board(signLines('sign.f08.reels_real_ones'), 0.07, -16.4, 4.6, 47.28, 2, N.darker, N.white, false));
  for (let k = 0; k < 5; k++) add(P(-16.6, 3.2 + k * 0.14, 49.2, 0.7, 0.12, 0.7, k % 2 ? BK.steel : BK.steelDark, { shape: 'cyl', ghost: k > 0 }));
  add(P(-14, 3.2, 49.3, 0.9, 0.8, 0.7, BK.crate), P(-14, 4.5, 49.82, 1.4, 0.9, 0.03, 0x1a2a6a, LIT), P(-14.3, 4.7, 49.8, 0.4, 0.4, 0.02, N.orange, LIT));
  pickups.push({ kind: 'weapon', wid: 'laser', x: -15.4, z: 48.6, y: 3.2 });

  // --- The pool hall (far middle) and the mezzanine over its back half ----------------------------------------------------------
  add(P(-1, 0.002, 38, 23.4, 0.006, 9.6, 0x1f3a34, G));
  [-8, -1.5, 5].forEach((x, i) => add(poolTable(x, 37.6, i)));
  add(P(-1.5, 3.86, 37.6, 17, 0.1, 0.1, N.dark, G), P(-9.8, 3.9, 37.6, 0.05, H - 4.4, 0.05, N.dark, G), P(6.8, 3.9, 37.6, 0.05, H - 4.4, 0.05, N.dark, G));
  for (const x of [-11.6, -4.8, 1.8, 8.4]) add(stool(x, 35.2, N.lime), P(x + 0.5, 0, 35, 0.05, 1.5, 0.05, 0xd8b070, G));
  const MY = 3.2, MZ0 = 43;
  add(P(0.05, MY - 0.16, 46.5, 25.9, 0.16, 7, BK.steelDark), P(0.05, MY, 46.5, 25.7, 0.008, 6.8, N.pad, G), P(0.05, MY - 0.4, MZ0 + 0.1, 25.9, 0.24, 0.3, N.dark, G), P(0.05, MY - 0.36, MZ0 - 0.06, 25.9, 0.08, 0.04, N.pink, { ...LIT, detail: true }), P(0.05, MY - 0.24, MZ0 - 0.06, 25.9, 0.08, 0.04, N.cyan, { ...LIT, detail: true }));
  for (const x of [-12.5, -6.3, 0, 6.3, 12.7]) add(P(x, 0, MZ0 + 0.25, 0.4, MY - 0.16, 0.4, N.dark), P(x, 1.4, MZ0 + 0.25, 0.44, 0.08, 0.44, N.purple, LIT));
  add(railing('x', MZ0 + 0.06, -12.85, 10.9, MY, N.pink), railing('z', 12.94, MZ0, 45, MY, N.pink), railing('z', 12.94, 46.6, 49.9, MY, N.pink), stairs(12, 37, 0, MY, 2, 0, 0x5a4a8a));
  add(neon(signLines('sign.f08.pool'), 0.4, -1.5, 4.6, 34.4, 2, N.lime), P(-2.6, 5.5, 34.4, 0.04, H - 6, 0.04, N.dark, G), P(-0.4, 5.5, 34.4, 0.04, H - 6, 0.04, N.dark, G), neon(signLines('sign.f08.up_disco'), 0.2, 12, 4.9, 36.9, 2, N.pink), P(12, 5.4, 36.9, 0.04, H - 5.9, 0.04, N.dark, G));
  // Under the mezzanine: a card game, sofas, a jukebox, darts.
  add(P(-7.5, 0, 46.2, 1.3, 0.74, 1.3, 0x2a5a3a, { shape: 'cyl' }), P(-7.5, 0.74, 46.2, 1.5, 0.05, 1.5, N.felt, { shape: 'cyl', ghost: true }));
  for (const [dx, dz] of [[-1.1, 0], [1.1, 0], [0, 1.1], [0, -1.1]] as const) add(P(-7.5 + dx, 0, 46.2 + dz, 0.5, 0.45, 0.5, N.seat, { shape: 'round' }));
  for (let i = 0; i < 9; i++) add(P(-7.9 + (i % 3) * 0.4 + (i % 2) * 0.06, 0.79 + (i > 5 ? 0.012 : 0), 45.9 + Math.floor(i / 3) * 0.3, 0.14, 0.012, 0.2, i % 4 === 0 ? N.red : N.white, G));
  for (let i = 0; i < 6; i++) add(P(-7.2 + (i % 2) * 0.1, 0.79 + i * 0.03, 46.6, 0.1, 0.03, 0.1, NEON[i]!, { shape: 'cyl', ghost: true }));
  spawns.push({ kind: 'alien', variant: 1, color: 0x8a6aff, x: -8.6, z: 46.2, y: -0.07, pose: 'sit', yaw: Math.PI / 2 }, { kind: 'human', variant: 9, color: 0x6a8a4a, x: -6.4, z: 46.2, y: -0.07, pose: 'sit', yaw: -Math.PI / 2 }, { kind: 'wizard', variant: 2, color: 0x8a3a5a, x: -7.5, z: 47.3, y: -0.07, pose: 'sit', yaw: Math.PI });
  add(P(-11.4, 0, 49.2, 1.3, 1.5, 0.9, 0x5a2b5f), P(-11.4, 1.5, 49.2, 1.3, 0.7, 0.9, N.pink, { shape: 'prismX', glow: true }), P(-11.4, 0.5, 48.74, 1.0, 0.8, 0.02, N.yellow, LIT), P(-11.4, 0.2, 48.74, 0.9, 0.2, 0.02, N.cyan, LIT));
  for (let k = 0; k < 5; k++) add(P(-11.8 + k * 0.2, 0.6, 48.72, 0.1, 0.6, 0.012, N.darker, G));
  for (const [x, c] of [[-3.4, N.red], [-1.4, N.lime]] as const) add(P(x, 1.3, 49.82, 0.9, 0.9, 0.06, N.darker, { shape: 'sphere', ghost: true }), P(x, 1.42, 49.78, 0.66, 0.66, 0.04, N.white, { shape: 'sphere', ghost: true }), P(x, 1.56, 49.75, 0.38, 0.38, 0.04, c, { shape: 'sphere', ghost: true }), P(x, 1.68, 49.72, 0.14, 0.14, 0.04, N.yellow, { shape: 'sphere', ghost: true, glow: true }), P(x + 0.2, 1.5, 49.6, 0.02, 0.02, 0.24, N.chrome, G));
  add(board(signLines('sign.f08.8_ball_knows'), 0.09, -2.4, 2.5, 49.86, 2, N.purple, N.darker, true));
  for (const [x, z, w, d] of [[4.5, 49.1, 3.6, 0.9], [6.7, 47.4, 0.9, 2.4]] as const) add(P(x, 0, z, w, 0.42, d, N.purple, { shape: 'round' }), P(x + (w > d ? 0 : 0.36), 0.42, z + (w > d ? 0.36 : 0), w > d ? w : 0.2, 0.5, w > d ? 0.2 : d, 0x7a5ad8, { shape: 'round' }));
  add(P(4.2, 0, 47.2, 1.4, 0.36, 0.9, N.dark, { shape: 'round' }), P(4.2, 0.36, 47.2, 0.2, 0.26, 0.2, N.cupRed, { shape: 'cyl', ghost: true }), P(10.6, 0, 49.3, 0.8, 1.7, 0.7, N.chrome), P(10.6, 0.3, 48.94, 0.6, 1.2, 0.02, 0xdff6ff, { glow: true }));
  for (const x of [-9.5, -3, 3.5, 9.8]) add(P(x, MY - 0.42, 46.6, 0.9, 0.06, 0.9, N.dark, { shape: 'cyl', ghost: true }), P(x, MY - 0.46, 46.6, 0.7, 0.04, 0.7, [N.pink, N.cyan, N.lime, N.purple][Math.abs(Math.round(x)) % 4]!, { shape: 'cyl', ghost: true, glow: true }));
  pickups.push({ kind: 'item', id: 'brew', x: 8.8, z: 48 });
  // On the mezzanine: a lit dance floor, the booth, speakers, a mirror ball, sofas with a view of the tables.
  for (let i = 0; i < 7; i++) for (let k = 0; k < 3; k++) add(P(-6.6 + i * 1.4, MY + 0.008, 44.6 + k * 1.4, 1.32, 0.012, 1.32, (i + k) % 2 ? [N.pink, N.cyan, N.lime][(i + k * 2) % 3]! : 0x3a2a6a, (i + k) % 2 ? LIT : G));
  add(place(desk(0, 0, 0, 2.6, N.pink), -2.4, 48.7, 0, MY), P(-2.4, MY + 1.5, 49.84, 6, 1.6, 0.06, N.darker, G));
  for (let i = 0; i < 12; i++) add(P(-5.1 + i * 0.49, MY + 1.6, 49.8, 0.3, 0.2 + ((i * 7) % 5) * 0.26, 0.03, NEON[i % 6]!, LIT));
  for (const sx of [-1, 1]) {
    add(P(-2.4 + sx * 3.4, MY, 49.1, 1.1, 2.2, 0.9, N.darker), P(-2.4 + sx * 3.4, MY + 0.3, 48.64, 0.8, 0.8, 0.03, N.trim, { shape: 'sphere', ghost: true }), P(-2.4 + sx * 3.4, MY + 1.3, 48.64, 0.5, 0.5, 0.03, N.trim, { shape: 'sphere', ghost: true }), P(-2.4 + sx * 3.4, MY + 2.2, 49.1, 1.14, 0.06, 0.94, N.pink, LIT));
  }
  add(P(-2.4, 6.3, 46, 1.2, 1.2, 1.2, N.chrome, { shape: 'sphere', ghost: true, detail: true }), P(-2.4, 7.5, 46, 0.04, H - 8, 0.04, N.dark, G));
  for (let i = 0; i < 14; i++) { const a = i * 2.4, yy = 6.5 + Math.sin(i * 1.3) * 0.42; add(P(-2.4 + Math.cos(a) * 0.56, yy + 0.3, 46 + Math.sin(a) * 0.56, 0.14, 0.14, 0.14, i % 3 ? N.white : NEON[i % 6]!, LIT)); }
  for (const [x, c] of [[7.5, N.purple], [10.4, 0x7a5ad8]] as const) add(P(x, MY, 49.2, 2.4, 0.42, 0.9, c, { shape: 'round' }), P(x, MY + 0.42, 49.56, 2.4, 0.5, 0.2, c, { shape: 'round' }));
  add(P(9, MY, 47.6, 1.6, 0.36, 0.8, N.dark, { shape: 'round' }), P(-11.6, MY, 49.2, 1.6, 1.0, 0.9, N.dark), P(-11.6, MY + 1.0, 49.2, 1.7, 0.05, 1.0, N.chrome, G));
  for (let i = 0; i < 4; i++) add(P(-12.1 + i * 0.34, MY + 1.05, 49.2, 0.14, 0.24, 0.14, NEON[i + 1]!, { shape: 'cyl', ghost: true, glow: true }));
  spawns.push({ kind: 'alien', variant: 1, color: 0x4ae8c8, x: -2.4, z: 49.35, y: MY, pose: 'wave', yaw: Math.PI }, { kind: 'human', variant: 7, color: 0xff4fa3, x: -3.8, z: 46, y: MY + 0.02, pose: 'panic', yaw: 0.6 }, { kind: 'alien', variant: 2, color: 0xffe14a, x: -0.6, z: 45.2, y: MY + 0.02, pose: 'wave', yaw: -0.8 }, { kind: 'human', variant: 4, color: 0x8a5ad8, x: 1.2, z: 47, y: MY + 0.02, pose: 'panic', yaw: 2.6 });
  spawns.push({ kind: 'human', variant: 6, color: 0x3a3a5a, x: 7.5, z: 49.1, y: MY - 0.1, pose: 'sit', yaw: Math.PI });
  pickups.push({ kind: 'health', x: 10.6, z: 47.6, y: MY });

  // --- The ball pit (far right), the slide into it, the claw over it --------------------------------------------------------------
  const PX0 = 18, PX1 = 33, PZ0 = 39.5, PZ1 = 48.5;
  add(P(24.4, 0.002, 43.8, 20.4, 0.006, 11.6, N.pad, G), P((PX0 + PX1) / 2, 0, (PZ0 + PZ1) / 2, PX1 - PX0, 0.2, PZ1 - PZ0, 0x4a3a9a, G));
  for (let x = PX0; x < PX1; x += 3) for (const z of [PZ0, PZ1]) add(P(x + 1.5, 0, z, 3, 0.42, 0.5, NEON[Math.round(x / 3 + z) % 6]!, { shape: 'round' }));
  for (let z = PZ0; z < PZ1; z += 3) for (const x of [PX0, PX1]) if (!(x === PX0 && z > 43 && z < 46)) add(P(x, 0, z + 1.5, 0.5, 0.42, 3, NEON[Math.round(z / 3 + x) % 6]!, { shape: 'round' }));
  add(P(PX0, 0, 47.55, 0.5, 0.42, 1.9, N.orange, { shape: 'round' }));
  for (let x = PX0 + 0.55; x < PX1 - 0.3; x += 0.58) for (let z = PZ0 + 0.55; z < PZ1 - 0.3; z += 0.58) {
    if (x < 19.3 && z > 44.8 && z < 46.8) continue;
    add(P(x + rng.range(-0.12, 0.12), 0.1 + rng.range(0, 0.16), z + rng.range(-0.12, 0.12), 0.36, 0.36, 0.36, rng.pick([N.pink, N.cyan, N.lime, N.yellow, N.purple, N.red, N.blue]), { shape: 'sphere', ghost: true }));
  }
  for (let i = 0; i < 18; i++) add(P(rng.range(14.5, 34), 0, rng.range(38, 49.5) < 39.2 ? rng.range(38, 39.1) : rng.range(48.9, 49.6), 0.34, 0.34, 0.34, rng.pick(NEON), { shape: 'sphere', ghost: true }));
  // The slide: fifteen bumps from the mezzanine down into the balls, between two fat tubes.
  for (let i = 0; i < 15; i++) {
    const x = 19 - i * 0.4 - 0.2, top = ((i + 1) * MY) / 15;
    add(P(x, 0, 45.8, 0.4, top, 1.6, i % 2 ? N.yellow : 0xffc83a), P(x, top, 45.8, 0.4, 0.012, 0.5, N.white, G));
    for (const s of [-1, 1]) add(P(x, top, 45.8 + s * 0.86, 0.44, 0.34, 0.24, i % 2 ? N.pink : N.purple, { shape: 'round' }));
  }
  add(P(13.3, MY + 1.9, 45.8, 0.3, 0.3, 2.2, N.pink, { shape: 'round', ghost: true }), P(13.3, MY, 44.86, 0.2, 2.0, 0.2, N.pink, G), P(13.3, MY, 46.74, 0.2, 2.0, 0.2, N.pink, G), neon(signLines('sign.f08.this_way_down'), 0.1, 13.3, MY + 2.2, 45.8, 3, N.yellow));
  // The claw: a crane arm from the ceiling with three fingers round a very large ball, and a desk to "work" it from.
  add(P(25.5, 7.2, 44, 0.16, H - 7.2, 0.16, N.chrome, G), P(25.5, 6.6, 44, 1.2, 0.7, 1.2, N.dark, { shape: 'cyl', ghost: true }), P(25.5, 6.5, 44, 1.3, 0.12, 1.3, N.pink, { shape: 'cyl', ghost: true, glow: true }), P(25.5, 4.1, 44, 1.5, 1.5, 1.5, N.yellow, { shape: 'sphere', ghost: true, glow: true, detail: true }));
  for (const [dx, dz] of [[1, 0], [-0.5, 0.87], [-0.5, -0.87]] as const) add(P(25.5 + dx * 0.55, 6.0, 44 + dz * 0.55, 0.14 + Math.abs(dx) * 0.6, 0.14, 0.14 + Math.abs(dz) * 0.6, N.chrome, G), P(25.5 + dx * 0.95, 4.5, 44 + dz * 0.95, 0.14, 1.6, 0.14, N.chrome, G), P(25.5 + dx * 0.75, 4.4, 44 + dz * 0.75, 0.14 + Math.abs(dx) * 0.4, 0.14, 0.14 + Math.abs(dz) * 0.4, N.chrome, G));
  add(desk(16.6, 41.6, 1, 2.2, N.yellow), board(signLines('sign.f08.prize_every_time'), 0.09, 16.1, 1.7, 41.6, 1, N.yellow, N.darker, true), P(16.15, 1.4, 41.6, 0.05, 0.4, 0.05, N.chrome, G));
  // Foam blocks stacked in the corner.
  for (const [x, z, y, s, c] of [[34, 38.4, 0, 1.2, N.cyan], [33.9, 39.8, 0, 1.0, N.pink], [34, 38.5, 1.2, 0.9, N.yellow], [32.6, 38.3, 0, 0.9, N.lime], [14.4, 49, 0, 1.1, N.purple], [14.3, 47.8, 0, 0.8, N.orange]] as const) add(P(x, y, z, s, s, s, c, { shape: 'round' }));
  spawns.push({ kind: 'human', variant: 5, color: 0xff7a4a, x: 24, z: 42 }, { kind: 'alien', variant: 2, color: 0x7ae0ff, x: 29, z: 46 }, { kind: 'human', variant: 5, color: 0xb6ff4a, x: 21, z: 47.5, pose: 'wave', yaw: Math.PI });
  pickups.push({ kind: 'item', id: 'shrink', x: 31.6, z: 47.4, y: -0.5 }, { kind: 'health', x: 16.6, z: 48.4 });

  return {
    blocks: b, spawns, pickups, rides,
    blurb: 'bunker.rec.blurb',
    mood: 'mall',
    light: { sky: 0x0b0814, ambient: 0xb9a6ee, ambientK: 0.74, bounce: 0x3a2a5a, key: 0xd8c8ff, keyK: 0.38 },
  };
}
