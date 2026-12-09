import type { Rng } from '../../core/rng';
import type { Block } from '../blocks';
import { drum, type Q } from '../kit';
import { BK, G, LIT, P, barrel, console as desk, crate, crates, lockers, partition, place, rack, railing, stairs, type FloorContent, type FloorKit, type FloorPickup, type FloorSpawn } from './kit';
import { signLines, signText } from '../../i18n';

/**
 * B9, THE VAULT. Dark green stone and gold light: what the heroes kept, and what they should not have built.
 *
 *   lobby (z 0..8)      then a checkpoint arch on a red carpet that runs straight to the vault door
 *   centre aisle        six trophies from other worlds on plinths behind velvet ropes
 *   west wing           the Museum of Failed Inventions: a dozen cased gadgets with plaques, two big failures on the
 *                       floor, a flapping machine hung from the roof, a gallery of trophies up a stair (y 3.2)
 *   east wing           the guard station (desks, a wall of screens, robot docks), the laser lane with its cage at
 *                       the far end, and the deposit boxes along the wall
 *   strongroom wall     z 34..35.2, an arched way through; its round door, 7.4 m across, is rolled aside towards +x
 *   strongroom (z 35+)  the gold: a hill of it with the accountant on top, bar stacks, chests, a giant piggy bank,
 *                       a gallery with the big gem, and a little room walled off with bars of gold in the far corner
 *
 * Coordinates are local: the lift door is at the origin, +z runs into the hall (x -35..35, z 0..50). See ../bunker.ts.
 */

// --- Lettering (also used by f10.ts) ----------------------------------------------------------------------------------

/** Capitals, figures and some punctuation on a grid three wide and five high, read row by row from the top. */
const GLYPHS: Readonly<Record<string, string>> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '111101101101101', O: '111101101101111', P: '110101110100100', Q: '111101101111001', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111',
  0: '010101101101010', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001',
  5: '111100110001110', 6: '011100110101010', 7: '111001010010010', 8: '010101010101010', 9: '010101011001110',
  '.': '000000000000010', ',': '000000000010100', '!': '010010010000010', '?': '110001010000010', '-': '000000111000000',
  ':': '000010000010000', "'": '010010000000000', '/': '001001010100100', '+': '000010111010000',
};

/**
 * A picture in square pixels of side `px` on the plane z = 0, facing +z, centred on x = 0, bottom row on y = 0.
 * Rows run top to bottom; each character is looked up in `pal`; runs of one colour become one block.
 */
export function pixels(rows: readonly string[], px: number, pal: Readonly<Record<string, number>>, extra: Partial<Block> = LIT, thick = 0.03): Block[] {
  const out: Block[] = [], n = Math.max(...rows.map((r) => r.length));
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length;) {
      const ch = row[c]!, col = pal[ch];
      let e = c + 1;
      while (e < row.length && row[e] === ch) e++;
      if (col !== undefined) out.push(P(((c + e - n) / 2) * px, (rows.length - 1 - r) * px, 0, (e - c) * px, px, thick, col, { ...extra }));
      c = e;
    }
  });
  return out;
}

/** A line of lettering `size` tall: on z = 0 facing +z, centred, standing on y = 0. Turn and move it with place(). */
export function letters(s: string, size: number, color: number, extra: Partial<Block> = LIT, thick = 0.03): Block[] {
  const rows = ['', '', '', '', ''];
  for (const ch of s.toUpperCase()) {
    const g = GLYPHS[ch] ?? '000000000000000';
    for (let r = 0; r < 5; r++) rows[r] += g.slice(r * 3, r * 3 + 3) + '0';
  }
  return pixels(rows.map((r) => r.slice(0, -1)), size / 5, { 1: color }, extra, thick);
}

/** How wide letters() makes a line. */
export const lettersWidth = (s: string, size: number): number => ((s.length * 4 - 1) * size) / 5;

/** A signboard with lines of lettering, its back on the plane through (x, z), facing q, bottom at y0. Never collides. */
export function signboard(lines: readonly string[], size: number, x: number, y0: number, z: number, q: Q, ink: number, back: number, lit = true, far = false): Block[] {
  const w = Math.max(...lines.map((l) => lettersWidth(l, size))) + size * 1.6, lh = size * 1.6, h = lines.length * lh + size * 0.6;
  const ex: Partial<Block> = far ? { detail: true } : {};
  const out = [P(0, 0, 0.03, w, h, 0.06, back, { ...G, ...ex })];
  lines.forEach((l, i) => { for (const t of place(letters(l, size, ink, { ...(lit ? LIT : G), ...ex }, 0.02), 0, 0.07, 0, h - (i + 1) * lh + size * 0.1)) out.push(t); });
  return place(out, x, z, q, y0);
}

/** A disc standing upright in the plane z = const (it faces along z), cut into `n` slabs: the nearest thing to a wheel on its side. */
export function disc(cx: number, cy: number, z: number, r: number, d: number, color: number, n: number, extra: Partial<Block> = {}): Block[] {
  const out: Block[] = [], s = (2 * r) / n;
  for (let i = 0; i < n; i++) {
    const y = -r + (i + 0.5) * s, hw = Math.sqrt(Math.max(0, r * r - y * y));
    out.push(P(cx, cy + y - s / 2, z, 2 * hw, s, d, color, { ...extra }));
  }
  return out;
}

/** Dots round a circle in the plane z = const. */
export function dots(cx: number, cy: number, z: number, r: number, n: number, size: number, color: number, extra: Partial<Block> = G, turn = 0): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < n; i++) { const a = turn + (i / n) * Math.PI * 2; out.push(P(cx + Math.cos(a) * r, cy + Math.sin(a) * r - size / 2, z, size, size, size, color, { shape: 'sphere', ...extra })); }
  return out;
}

/** Lifts blocks by dy. */
export function raise(blocks: Block[], dy: number): Block[] {
  for (const k of blocks) k.y += dy;
  return blocks;
}

// --- This floor -------------------------------------------------------------------------------------------------------

const V = {
  wall: 0x3c4a44, wallDark: 0x2a3531, floor: 0x2e3a37, inlay: 0x8f7a3a, stone: 0xd8d2c0, stoneDark: 0xa9a28e,
  gold: 0xf2c84b, goldDark: 0xb8862e, goldLight: 0xffe88a, brass: 0xc9a04a, carpet: 0x8a2430, carpetDark: 0x5e1722, rope: 0xb02a3c,
  steel: 0x9aa3ad, steelDark: 0x59616c, laser: 0xff3040, glass: 0xbfe2e6, ink: 0x1d2420, wood: 0x7a5236, woodDark: 0x553622,
  ruby: 0xff4a6a, emerald: 0x4ae08a, sapphire: 0x4a9aff, amethyst: 0xb46aff, pig: 0xf29ab0, pigDark: 0xd9728e, bone: 0xe8e2cc, green: 0x7dffb0,
} as const;

/** A plinth with a brass band and something on top (built round the origin, standing on y = 0 of the plinth top). */
function plinth(x: number, z: number, size: number, h: number, on: Block[]): Block[] {
  const out = [P(0, 0, 0, size + 0.2, 0.16, size + 0.2, V.stoneDark), P(0, 0.16, 0, size, h - 0.16, size, V.stone), P(0, h - 0.14, 0, size + 0.04, 0.06, size + 0.04, V.brass, G)];
  for (const b of on) { b.y += h; out.push(b); }
  return place(out, x, z);
}

/** A small plaque on a stand: lines of dark lettering on brass, facing +z, at reading height. Solid. */
function plaque(lines: readonly string[], size = 0.075): Block[] {
  const w = Math.max(0.6, ...lines.map((l) => lettersWidth(l, size))) + 0.14, h = lines.length * size * 1.7 + 0.1;
  const out = [P(0, 0, 0, 0.08, 0.86, 0.08, V.steelDark), P(0, 0, 0, 0.3, 0.04, 0.3, V.steelDark, G), P(0, 0.84, 0, w, h, 0.07, V.brass)];
  lines.forEach((l, i) => { for (const t of place(letters(l, size, V.ink, G, 0.012), 0, 0.04, 0, 0.84 + h - 0.05 - (i + 1) * size * 1.7 + size * 0.5)) out.push(t); });
  return out;
}

/** A display case on a plinth, facing q, with its plaque in front: brass posts, a lid, a pale back board, the thing inside. */
function showcase(x: number, z: number, q: Q, thing: Block[], lines: readonly string[]): Block[] {
  const out = [
    P(0, 0, 0, 1.36, 0.14, 1.36, V.stoneDark), P(0, 0.14, 0, 1.2, 0.76, 1.2, V.stone), P(0, 0.84, 0, 1.24, 0.06, 1.24, V.brass, G),
    P(0, 2.0, 0, 1.24, 0.08, 1.24, V.brass), P(0, 0.9, -0.57, 1.1, 1.1, 0.02, V.glass, G), P(0, 1.96, 0, 0.5, 0.04, 0.5, BK.lamp, LIT),
  ];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push(P(sx * 0.58, 0.9, sz * 0.58, 0.05, 1.1, 0.05, V.brass, G));
  for (const b of thing) { b.y += 0.9; b.ghost = true; out.push(b); }
  for (const b of place(plaque(lines), 0, 1.05)) out.push(b);
  return place(out, x, z, q);
}

/** The failed inventions: each is built round the origin on y = 0 and fits a case (0.9 across, 1 m high). */
const INVENTIONS: readonly [lines: readonly string[], make: () => Block[]][] = [
  [signLines('sign.f09.self_stirring'), () => [P(0, 0, 0, 0.36, 0.3, 0.36, 0xe8e2d6, { shape: 'cyl' }), P(0.2, 0.08, 0, 0.1, 0.16, 0.05, 0xe8e2d6), P(0.05, 0.2, 0.05, 0.05, 0.62, 0.05, V.steel), P(0.05, 0.8, 0.05, 0.2, 0.16, 0.2, V.steelDark, { shape: 'cyl' }), P(0.05, 0.96, 0.05, 0.08, 0.08, 0.08, V.laser, { shape: 'sphere', glow: true })]],
  [signLines('sign.f09.toaster'), () => { const o = [P(0, 0, 0, 0.8, 0.34, 0.34, V.steel, { shape: 'round' }), P(0.42, 0.1, 0, 0.06, 0.2, 0.08, V.ink), P(0, 0.34, 0, 0.72, 0.02, 0.2, V.ink)]; for (let i = 0; i < 9; i++) o.push(P(-0.32 + i * 0.08, 0.3 + (i % 3) * 0.16 + (i === 4 ? 0.3 : 0), 0, 0.03, 0.2, 0.18, i === 4 ? 0x3a2a1a : 0xd9a55a)); return o; }],
  [signLines('sign.f09.umbrella'), () => [P(0, 0, 0, 0.5, 0.36, 0.5, 0x6ac8e8, { shape: 'sphere', glow: true }), P(0, 0.08, 0, 0.16, 0.1, 0.08, 0xff9a3a, { shape: 'round' }), P(0, 0.3, 0, 0.03, 0.5, 0.03, V.ink), P(0, 0.76, 0, 0.8, 0.2, 0.8, V.rope, { shape: 'cone' })]],
  [signLines('sign.f09.perpetual'), () => [P(0, 0, 0, 0.7, 0.1, 0.4, V.wood), P(-0.24, 0.1, 0, 0.06, 0.5, 0.06, V.brass), P(0.24, 0.1, 0, 0.06, 0.5, 0.06, V.brass), ...disc(0, 0.56, 0, 0.36, 0.06, V.goldDark, 7), ...dots(0, 0.56, 0.05, 0.28, 6, 0.1, V.steel), P(0, 0.52, 0.04, 0.1, 0.1, 0.1, V.ink, { shape: 'sphere' })]],
  [signLines('sign.f09.invisible_hat'), () => [P(0, 0, 0, 0.3, 0.02, 0.3, V.rope, { shape: 'cyl' }), P(0, 0.02, 0, 0.05, 0.4, 0.05, V.wood, { shape: 'cyl' }), P(0, 0.42, 0, 0.2, 0.2, 0.2, V.wood, { shape: 'sphere' })]],
  [signLines('sign.f09.clock_always'), () => [P(0, 0, 0, 0.3, 0.16, 0.2, V.wood), ...disc(0, 0.5, 0, 0.36, 0.1, V.stone, 7), P(0, 0.48, 0.06, 0.04, 0.26, 0.02, V.ink), P(-0.1, 0.48, 0.06, 0.2, 0.04, 0.02, V.ink), ...dots(0, 0.5, 0.05, 0.3, 12, 0.04, V.ink)]],
  [signLines('sign.f09.shrink_ray'), () => [P(0, 0, 0, 0.1, 0.3, 0.1, V.steelDark), P(0, 0.3, 0, 0.7, 0.2, 0.2, V.sapphire, { shape: 'round' }), P(0.4, 0.3, 0, 0.14, 0.3, 0.3, V.steel, { shape: 'round' }), P(0.5, 0.36, 0, 0.1, 0.16, 0.16, V.green, { shape: 'sphere', glow: true }), P(-0.2, 0.5, 0, 0.3, 0.3, 0.3, 0xe84a3a, { shape: 'sphere' }), P(-0.2, 0.8, 0, 0.03, 0.08, 0.03, V.emerald)]],
  [signLines('sign.f09.rocket_skate'), () => [P(0, 0.12, 0, 0.6, 0.06, 0.24, V.steelDark), P(0.02, 0.18, 0, 0.5, 0.2, 0.22, V.rope, { shape: 'round' }), P(-0.14, 0.3, 0, 0.2, 0.26, 0.2, V.rope, { shape: 'round' }), ...[-0.2, 0.2].map((dx) => P(dx, 0, 0.1, 0.12, 0.12, 0.05, V.ink, { shape: 'sphere' })), ...[-0.2, 0.2].map((dx) => P(dx, 0, -0.1, 0.12, 0.12, 0.05, V.ink, { shape: 'sphere' })), P(-0.4, 0.2, 0, 0.24, 0.14, 0.14, V.steel, { shape: 'round' }), P(-0.6, 0.2, 0, 0.2, 0.12, 0.12, 0xffa030, { shape: 'sphere', glow: true })]],
  [signLines('sign.f09.doorbell'), () => [P(0, 0, 0, 0.4, 0.6, 0.12, V.wood), P(0, 0.34, 0.07, 0.14, 0.14, 0.04, V.brass, { shape: 'sphere' }), P(0, 0.6, 0, 0.03, 0.3, 0.03, V.steel), P(0, 0.86, 0, 0.3, 0.16, 0.3, V.gold, { shape: 'dome' }), P(0, 0.1, 0.07, 0.06, 0.06, 0.02, V.laser, { glow: true })]],
  [signLines('sign.f09.solar_torch'), () => [P(0, 0, 0, 0.16, 0.5, 0.16, V.gold, { shape: 'cyl' }), P(0, 0.5, 0, 0.26, 0.14, 0.26, V.steel, { shape: 'cyl' }), P(0, 0.64, 0, 0.2, 0.03, 0.2, BK.dim, { shape: 'cyl' }), P(0, 0.2, 0.09, 0.1, 0.2, 0.02, V.sapphire)]],
  [signLines('sign.f09.anti_gravity'), () => [P(0, 0.76, 0, 0.44, 0.2, 0.22, 0xb8533a), P(0, 0.82, 0.115, 0.4, 0.02, 0.01, V.stone), P(0, 0, 0, 0.4, 0.02, 0.4, V.ink, { shape: 'cyl' })]],
  [signLines('sign.f09.bread_helmet'), () => [P(0, 0, 0, 0.26, 0.3, 0.26, V.wood, { shape: 'cyl' }), P(0, 0.3, 0, 0.6, 0.4, 0.5, 0xc98a45, { shape: 'dome' }), P(0, 0.3, 0, 0.64, 0.06, 0.54, 0xa86c30, { shape: 'round' }), P(0.1, 0.62, 0, 0.2, 0.05, 0.04, 0xe8c58a), P(-0.1, 0.6, 0.1, 0.16, 0.05, 0.04, 0xe8c58a)]],
];

/** The six trophies along the carpet, each on y = 0 of its plinth. */
const TROPHIES: readonly [lines: readonly string[], make: () => Block[]][] = [
  [signLines('sign.f09.egg_unknown'), () => [P(0, 0, 0, 0.7, 0.14, 0.7, V.goldDark, { shape: 'cyl' }), P(0, 0.1, 0, 1.1, 1.6, 1.1, 0xd8e6c8, { shape: 'sphere' }), ...dots(0, 0.9, 0.5, 0.3, 5, 0.16, 0x7aa86a), ...place(dots(0, 0.9, 0.5, 0.32, 4, 0.14, 0x7aa86a), 0, 0, 2), P(0.3, 1.3, 0.3, 0.04, 0.3, 0.04, V.ink, G)]],
  [signLines('sign.f09.singing_crystal'), () => [P(0, 0, 0, 0.9, 0.2, 0.9, 0x4a4458, { shape: 'dome' }), P(0, 0.1, 0, 0.5, 1.7, 0.5, V.amethyst, { shape: 'cone', glow: true }), P(0.3, 0.1, 0.1, 0.34, 1.0, 0.34, 0xd09aff, { shape: 'cone', glow: true }), P(-0.26, 0.1, -0.1, 0.3, 1.2, 0.3, 0x9a5aff, { shape: 'cone', glow: true }), P(0.05, 0.1, -0.3, 0.26, 0.7, 0.26, 0xd09aff, { shape: 'cone', glow: true })]],
  [signLines('sign.f09.tooth_of_a'), () => [P(0, 0, 0, 0.8, 0.3, 0.8, 0xc85a6a, { shape: 'dome' }), P(0, 0.2, 0, 0.7, 1.7, 0.6, V.bone, { shape: 'cone' }), P(0, 0.2, 0, 0.72, 0.3, 0.62, 0xd8cfae, { shape: 'cyl' })]],
  [signLines('sign.f09.the_monolith'), () => [P(0, 0, 0, 0.8, 2.0, 0.26, 0x16161c), P(0, 1.2, 0.135, 0.3, 0.3, 0.01, V.green, LIT), P(0, 1.0, 0.135, 0.06, 0.16, 0.01, V.green, LIT), P(0, 0.5, 0.135, 0.4, 0.04, 0.01, V.green, LIT), P(0, 1.2, -0.135, 0.3, 0.3, 0.01, V.green, LIT)]],
  [signLines('sign.f09.left_boot_of'), () => [P(0, 0, 0.1, 0.6, 0.4, 1.1, V.gold, { shape: 'round' }), P(0, 0.3, -0.2, 0.56, 1.1, 0.56, V.gold, { shape: 'round' }), P(0, 1.3, -0.2, 0.64, 0.16, 0.64, V.rope, { shape: 'round' }), P(0, 0, 0.1, 0.64, 0.08, 1.14, V.goldDark), ...[0.5, 0.7, 0.9].map((y) => P(0, y, 0.09, 0.2, 0.05, 0.02, V.ink))]],
  [signLines('sign.f09.a_small_moon'), () => [P(0, 0, 0, 0.5, 0.5, 0.5, V.steelDark, { shape: 'cone' }), P(0, 0.4, 0, 1.3, 1.3, 1.3, 0x8a8478, { shape: 'sphere' }), P(0.3, 1.0, 0.44, 0.3, 0.3, 0.12, 0x6a655c, { shape: 'sphere' }), P(-0.3, 0.7, 0.5, 0.2, 0.2, 0.1, 0x6a655c, { shape: 'sphere' }), P(0.1, 1.5, 0.2, 0.26, 0.1, 0.26, 0x6a655c, { shape: 'sphere' }), P(0.5, 1.5, 0, 0.05, 0.3, 0.05, V.steel), P(0.5, 1.7, 0.08, 0.02, 0.14, 0.2, V.rope)]],
];

/** A heap of gold: a dome of it over solid tiers a hero can hop up (each as wide as the dome is at its middle, so nobody wades into the heap), loose coins and glints. */
function goldHeap(rng: Rng, x: number, z: number, w: number, d: number, h: number): Block[] {
  const out = [P(x, 0, z, w, h, d, V.gold, { shape: 'dome', ghost: true, detail: true }), P(x + w * 0.2, 0, z - d * 0.25, w * 0.5, h * 0.6, d * 0.5, V.goldDark, { shape: 'dome', ghost: true, detail: true }), P(x - w * 0.28, 0, z + d * 0.2, w * 0.45, h * 0.5, d * 0.5, V.goldLight, { shape: 'dome', ghost: true, detail: true })];
  const tiers = Math.max(1, Math.round(h / 1.0));
  for (let k = 0; k < tiers; k++) { const f = Math.max(0.26, 0.68 * Math.sqrt(1 - (((k + 0.5) * 0.92) / tiers) ** 2)); out.push(P(x, (h * 0.92 * k) / tiers, z, w * f, (h * 0.92) / tiers, d * f, V.goldDark)); }
  for (let i = 0; i < Math.round(w * d * 0.7); i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(0.42, 0.62), cx = x + Math.cos(a) * w * r, cz = z + Math.sin(a) * d * r, n = rng.int(1, 5);
    out.push(P(cx, 0, cz, 0.22, 0.035 * n, 0.22, rng.next() < 0.3 ? V.goldLight : V.gold, { shape: 'cyl', ghost: true }));
  }
  for (let i = 0; i < Math.round(w * d * 0.25); i++) {
    const a = rng.range(0, Math.PI * 2), r = rng.range(0, 0.36), y = h * (1 - r * r * 4.6) * 0.96;
    out.push(P(x + Math.cos(a) * w * r, Math.max(0.05, y), z + Math.sin(a) * d * r, 0.12, 0.12, 0.12, rng.pick([V.goldLight, V.goldLight, V.ruby, V.emerald, V.sapphire]), { shape: 'sphere', ghost: true, glow: true }));
  }
  return out;
}

/** A stepped stack of gold bars, `n` bars along the bottom row. Solid. */
function barStack(x: number, z: number, q: Q, n: number, rows = n): Block[] {
  const out: Block[] = [];
  for (let k = 0; k < rows; k++) {
    const len = (n - k) * 0.62;
    if (len <= 0) break;
    out.push(P(0, k * 0.24, 0, len, 0.24, 1.3 - k * 0.12, k % 2 ? V.gold : V.goldLight));
    for (let i = 0; i <= n - k; i++) out.push(P(-len / 2 + i * 0.62, k * 0.24, 0, 0.03, 0.245, 1.31 - k * 0.12, V.goldDark, G));
  }
  return place(out, x, z, q);
}

/** A sea chest standing open, facing q, heaped with `fill`. */
function chest(x: number, z: number, q: Q, fill: number): Block[] {
  const out = [P(0, 0, 0, 1.3, 0.7, 0.8, V.wood), P(0, 0.7, -0.42, 1.3, 0.7, 0.12, V.woodDark), P(0, 1.38, -0.3, 1.3, 0.1, 0.3, V.woodDark, { shape: 'round', ghost: true }), P(0, 0.62, 0, 1.16, 0.26, 0.66, fill, { shape: 'dome', ghost: true, glow: true })];
  for (const s of [-0.5, 0, 0.5]) out.push(P(s, 0, 0, 0.1, 0.72, 0.82, V.brass, G), P(s, 0.7, -0.42, 0.1, 0.72, 0.14, V.brass, G));
  out.push(P(0, 0.4, 0.41, 0.16, 0.2, 0.03, V.gold, G));
  return place(out, x, z, q);
}

/** A rope barrier along x or z between two brass posts. Solid. */
function rope(axis: 'x' | 'z', at: number, a: number, b: number): Block[] {
  const mid = (a + b) / 2, len = b - a, out: Block[] = [];
  for (const t of [a, b]) {
    const [x, z] = axis === 'x' ? [t, at] : [at, t];
    out.push(P(x, 0, z, 0.3, 0.05, 0.3, V.brass, { shape: 'cyl', ghost: true }), P(x, 0, z, 0.1, 1.0, 0.1, V.brass, { shape: 'cyl' }), P(x, 1.0, z, 0.18, 0.18, 0.18, V.gold, { shape: 'sphere', ghost: true }));
  }
  out.push(axis === 'x' ? P(mid, 0.72, at, len, 0.1, 0.1, V.rope, { shape: 'round' }) : P(at, 0.72, mid, 0.1, 0.1, len, V.rope, { shape: 'round' }));
  return out;
}

export function floor09(kit: FloorKit): FloorContent {
  const H = 10, rng = kit.rng;
  const b: Block[] = kit.shell({
    height: H, wall: V.wall, floorColor: V.floor,
    columns: [[-7, 12.5], [7, 12.5], [-7, 25], [7, 25], [-21, 12.5], [-21, 25], [-21, 42], [21, 42]],
  });
  const spawns: FloorSpawn[] = [], pickups: FloorPickup[] = [];
  const add = (blocks: Block[]): void => { for (const k of blocks) b.push(k); };
  const far: Partial<Block> = { detail: true };

  // --- The carpet, the checkpoint, the ropes ------------------------------------------------------------------------
  b.push(P(0, 0.004, 21.2, 5, 0.014, 25.2, V.carpet, G));
  for (const s of [-1, 1]) b.push(P(s * 2.3, 0.006, 21.2, 0.16, 0.014, 25.2, V.gold, G), P(s * 1.9, 0.006, 21.2, 0.05, 0.014, 25.2, V.carpetDark, G));
  for (let z = 11.5; z < 33; z += 3) b.push(P(0, 0.006, z, 0.9, 0.014, 0.9, V.carpetDark, G), P(0, 0.008, z, 0.5, 0.014, 0.5, V.gold, G));
  // Gold inlay in the floor round each wing.
  for (const s of [-1, 1]) { b.push(P(s * 21, 0.004, 9.2, 24, 0.012, 0.12, V.inlay, G), P(s * 21, 0.004, 33.2, 24, 0.012, 0.12, V.inlay, G), P(s * 9, 0.004, 21.2, 0.12, 0.012, 24, V.inlay, G), P(s * 33, 0.004, 21.2, 0.12, 0.012, 24, V.inlay, G)); }
  // The checkpoint: an arch you walk through, a desk each side, a tray of confiscated things.
  for (const s of [-1, 1]) {
    b.push(P(s * 2.9, 0, 9.6, 0.6, 3.4, 0.6, V.steelDark), P(s * 2.58, 0.4, 9.6, 0.05, 2.6, 0.3, V.gold, LIT));
    b.push(P(s * 4.9, 0, 9.6, 3.2, 1.0, 0.9, V.wood), P(s * 4.9, 1.0, 9.6, 3.4, 0.06, 1.0, V.stone, G), P(s * 4.9, 0.1, 9.14, 3, 0.7, 0.02, V.woodDark, G));
  }
  b.push(P(0, 3.4, 9.6, 6.4, 0.9, 0.6, V.steelDark, far), P(0, 3.38, 9.6, 5.2, 0.04, 0.3, V.gold, LIT));
  add(place(letters(signText('sign.f09.declare_all_loot'), 0.4, V.gold, { ...LIT, ...far }), 0, 9.28, 2, 3.65));
  add(place(letters(signText('sign.f09.thank_you_for_not_steali'), 0.22, V.gold, LIT), 0, 9.92, 0, 3.74));
  b.push(P(4.4, 1.06, 9.6, 0.9, 0.08, 0.6, V.steel, G), P(4.2, 1.14, 9.6, 0.24, 0.1, 0.12, V.gold, { shape: 'round', ghost: true }), P(4.6, 1.14, 9.5, 0.12, 0.2, 0.12, V.ruby, { shape: 'cone', ghost: true, glow: true }), P(5.6, 1.06, 9.6, 0.3, 0.36, 0.3, V.steelDark, G), P(5.6, 1.42, 9.6, 0.24, 0.04, 0.24, V.laser, LIT));
  b.push(P(-4.9, 1.06, 9.7, 0.5, 0.3, 0.4, V.steelDark, G), P(-4.9, 1.1, 9.49, 0.4, 0.22, 0.02, V.green, LIT), P(-3.8, 1.06, 9.6, 0.3, 0.02, 0.4, V.stone, G));
  spawns.push({ kind: 'human', variant: 2, color: 0x2f4a6a, x: 4.9, z: 10.7, pose: 'idle', yaw: Math.PI }, { kind: 'robot', variant: 1, color: V.brass, x: -4.9, z: 10.8, pose: 'idle', yaw: Math.PI });
  // Ropes down both sides of the carpet, with ways through between them.
  for (const s of [-1, 1]) for (const z of [12, 18, 24, 30]) add(rope('z', s * 3.3, z, z + 3.2));

  // --- Trophies from other worlds, along the carpet -----------------------------------------------------------------
  TROPHIES.forEach(([lines, make], i) => {
    const s = i % 2 ? 1 : -1, z = 14.5 + Math.floor(i / 2) * 6.6, x = s * 5.2;
    add(plinth(x, z, 1.5, 1.0, make()));
    add(place(plaque(lines, 0.07), x - s * 1.05, z + 0.2, s > 0 ? 3 : 1));
    b.push(P(x, H - 3.2, z, 0.05, 2.34, 0.05, BK.ink, G), P(x, H - 3.4, z, 0.7, 0.26, 0.7, V.steelDark, { shape: 'cone', ghost: true }), P(x, H - 3.44, z, 0.46, 0.05, 0.46, V.goldLight, { shape: 'cyl', ...LIT, ...far }));
  });

  // --- West wing: the Museum of Failed Inventions -------------------------------------------------------------------
  // The banner, hung where you see it from the lift.
  b.push(P(-20.5, 4.6, 10.2, 13, 1.5, 0.1, V.carpetDark, { ...G, ...far }), P(-20.5, 4.6, 10.2, 13.2, 0.1, 0.14, V.gold, { ...G, ...far }), P(-20.5, 6.0, 10.2, 13.2, 0.1, 0.14, V.gold, { ...G, ...far }));
  for (const x of [-26.5, -14.5]) b.push(P(x, 6.1, 10.2, 0.05, H - 6.1, 0.05, BK.ink, G));
  add(place(letters(signText('sign.f09.museum_of'), 0.42, V.goldLight, { ...LIT, ...far }), -20.5, 10.14, 2, 5.4));
  add(place(letters(signText('sign.f09.failed_inventions'), 0.5, V.goldLight, { ...LIT, ...far }), -20.5, 10.14, 2, 4.76));
  add(place(letters(signText('sign.f09.mind_your_fingers'), 0.3, V.goldLight, LIT), -20.5, 10.26, 0, 5.2));
  // Twelve cases in three rows, plaques towards the lift.
  const spots: [number, number][] = [];
  for (const z of [13.4, 18.2, 23, 27.8]) for (const x of [-24.6, -17, -12.2]) spots.push([x, z]);
  INVENTIONS.forEach(([lines, make], i) => { const [x, z] = spots[i]!; add(showcase(x, z, 2, make(), lines)); });
  // Too big for a case: the rocket armchair on its scorched dais, and the Big Magnet with what it caught.
  b.push(P(-25, 0, 31.2, 4, 0.2, 3, V.stoneDark), P(-25, 0.2, 31.2, 2.6, 0.012, 2, 0x1a1a1a, G), P(-25, 0.2, 31.4, 1.3, 0.5, 1.2, V.rope, { shape: 'round' }), P(-25, 0.7, 31.9, 1.3, 1.0, 0.3, V.rope, { shape: 'round' }));
  for (const s of [-1, 1]) b.push(P(-25 + s * 0.75, 0.5, 31.4, 0.24, 0.5, 1.2, V.carpetDark, { shape: 'round' }), P(-25 + s * 0.95, 0.3, 31.9, 0.3, 1.5, 0.3, V.steel, { shape: 'cyl' }), P(-25 + s * 0.95, 1.8, 31.9, 0.3, 0.4, 0.3, V.laser, { shape: 'cone', ghost: true }), P(-25 + s * 0.95, 0.2, 31.9, 0.4, 0.14, 0.4, V.ink, { shape: 'cone', ghost: true }));
  add(place(plaque(signLines('sign.f09.rocket_armchair'), 0.07), -22.4, 30.2, 2));
  b.push(P(-25, H - 0.06, 31.6, 2.4, 0.05, 2.4, 0x1a1a1a, { shape: 'cyl', ghost: true }), P(-25, H - 0.5, 31.6, 0.9, 0.5, 0.9, 0x2a2a2a, { shape: 'dome', ghost: true }));
  // The Big Magnet: a horseshoe on end, hung with everything iron that came too close.
  b.push(P(-14.5, 0, 31.4, 4.4, 0.2, 3, V.stoneDark));
  for (const s of [-1, 1]) b.push(P(-14.5 + s * 1.0, 0.2, 31.6, 0.8, 2.3, 0.8, V.laser), P(-14.5 + s * 1.0, 0.2, 31.6, 0.82, 0.6, 0.82, V.steel));
  b.push(P(-14.5, 2.5, 31.6, 2.8, 0.8, 0.8, V.laser, { shape: 'round' }));
  b.push(P(-15.9, 1.1, 31.6, 0.4, 0.06, 0.3, V.steel, { shape: 'round', ghost: true }), P(-13.1, 1.6, 31.2, 0.3, 0.3, 0.06, V.steelDark, G), P(-13.0, 0.9, 31.9, 0.16, 0.5, 0.16, V.steel, { shape: 'cyl', ghost: true }), P(-15.9, 1.9, 31.3, 0.2, 0.36, 0.2, BK.steel, { shape: 'cyl', ghost: true }), P(-14.5, 0.86, 31.18, 0.5, 0.5, 0.04, V.steelDark, { shape: 'sphere', ghost: true }), P(-14.5, 1.5, 31.16, 0.06, 0.5, 0.06, V.steel, G), P(-16.0, 0.5, 32.0, 0.5, 0.3, 0.3, 0x4a6a9a, { shape: 'round', ghost: true }));
  add(place(plaque(signLines('sign.f09.the_big_magnet'), 0.07), -11.7, 30.2, 2));
  // The flapping machine, hung from the roof over the middle of the wing.
  {
    const x = -17, z = 20.6, y = 6.2;
    b.push(P(x, y, z, 1.0, 0.9, 3.4, V.wood, { shape: 'round', ghost: true, detail: true }), P(x, y + 0.9, z + 0.6, 0.7, 0.5, 0.7, V.steel, { shape: 'dome', ghost: true }), P(x, y + 0.3, z + 1.9, 0.5, 0.5, 0.5, V.brass, { shape: 'cone', ghost: true }));
    for (const s of [-1, 1]) {
      b.push(P(x + s * 2.6, y + 0.8, z + 0.2, 4.4, 0.08, 1.6, 0xe8dcb8, { ...G, ...far }), P(x + s * 5.4, y + 0.5, z + 0.2, 1.4, 0.08, 1.3, 0xe8dcb8, { ...G, ...far }), P(x + s * 2.6, y + 0.88, z + 0.9, 4.4, 0.06, 0.08, V.woodDark, G));
      for (let k = 0; k < 4; k++) b.push(P(x + s * (1 + k * 1.1), y + 0.88, z + 0.2, 0.05, 0.05, 1.6, V.woodDark, G));
      b.push(P(x + s * 2.4, y + 0.9, z + 0.2, 0.03, H - y - 0.9, 0.03, BK.ink, G));
    }
    b.push(P(x, y + 0.6, z - 2.2, 2.2, 0.06, 0.9, 0xe8dcb8, G), P(x, y + 0.6, z - 2.2, 0.06, 0.9, 0.9, V.rope, G), P(x, y - 0.4, z + 0.4, 0.5, 0.5, 0.08, V.ink, { shape: 'sphere', ghost: true }), P(x, y - 0.5, z - 0.6, 0.06, 0.5, 0.06, V.steel, G));
    add(signboard(signLines('sign.f09.flapping_machine'), 0.12, -21, 1.6, 24.44, 2, V.ink, V.brass, false));
  }
  // The gallery up the stair: deck at 3.2 along the west wall, a landing for the stair.
  const GY = 3.2;
  b.push(P(-32, GY - 0.2, 21.5, 6, 0.2, 23, V.steelDark), P(-27.9, GY - 0.2, 19.5, 2.2, 0.2, 3, V.steelDark), P(-32, GY - 0.002, 21.5, 5.6, 0.012, 22.6, V.carpetDark, G));
  for (const z of [10.4, 15, 20, 25, 30, 32.6]) b.push(P(-29.2, 0, z, 0.24, GY - 0.2, 0.24, V.steelDark));
  b.push(P(-26.95, 0, 20.8, 0.24, GY - 0.2, 0.24, V.steelDark));
  add(stairs(-27.9, 12, 0, GY, 2, 0, V.steel));
  add(railing('z', -29.05, 10.05, 18, GY, V.gold)); add(railing('z', -29.05, 21, 32.95, GY, V.gold));
  add(railing('x', 10.1, -35, -29, GY, V.gold)); add(railing('x', 32.9, -35, -29, GY, V.gold));
  add(railing('z', -26.85, 18, 21, GY, V.gold)); add(railing('x', 20.95, -29, -26.85, GY, V.gold));
  // On the gallery: bigger trophies. A sky-whale's ribs on the wall, masks, a spear rack, a jar with something in it.
  for (let k = 0; k < 7; k++) { const z = 14 + k * 1.3, r = 1.9 - Math.abs(k - 3) * 0.22; b.push(P(-34.6, GY + 2.2, z, 0.5, r, 0.16, V.bone, { shape: 'round', ghost: true }), P(-34.2, GY + 2.2 + r, z, 1.2, 0.16, 0.16, V.bone, { shape: 'round', ghost: true }), P(-34.2, GY + 2.1, z, 1.2, 0.16, 0.16, V.bone, { shape: 'round', ghost: true })); }
  b.push(P(-34.5, GY + 3.2, 18, 0.3, 0.3, 9.6, V.bone, { shape: 'round', ghost: true, detail: true }), P(-34.2, GY + 2.6, 24.2, 1.3, 1.5, 2.4, V.bone, { shape: 'round', ghost: true, detail: true }), P(-33.56, GY + 3.3, 24.8, 0.06, 0.4, 0.4, V.ink, { shape: 'sphere', ghost: true }), P(-34.1, GY + 2.5, 25.5, 1.1, 0.14, 0.9, 0xcfc8ae, G));
  add(signboard(signLines('sign.f09.ribs_of_a_sky_whale'), 0.1, -34.9, GY + 0.9, 18, 1, V.ink, V.brass, false));
  const mask = (z: number, rows: string[], pal: Record<string, number>): void => { add(place(pixels(rows, 0.16, pal, G), -34.86, z, 1, GY + 1.5)); };
  mask(27.6, ['.#####.', '#######', '#o###o#', '#######', '##.#.##', '.#####.', '..#.#..'], { '#': 0x3a8a6a, o: V.gold });
  mask(29.6, ['#.....#', '##...##', '#######', '#x###x#', '###.###', '.#####.', '.#.#.#.'], { '#': 0xb8533a, x: V.goldLight });
  mask(31.4, ['..###..', '.#####.', '#o#.#o#', '#######', '.#...#.', '.#####.', '..###..'], { '#': 0x6a5ab8, o: V.green });
  add(signboard(signLines('sign.f09.masks'), 0.09, -34.9, GY + 0.75, 29.6, 1, V.ink, V.brass, false));
  add(raise(plinth(-33, 12, 1.2, 0.8, [...drum(0, 0, 0, 0.8, 1.2, V.green, { glow: true }), P(0, 1.2, 0, 0.9, 0.12, 0.9, V.steelDark, { shape: 'cyl', ghost: true }), P(0, 0.3, 0, 0.36, 0.5, 0.36, 0x3a6a4a, { shape: 'sphere', ghost: true }), P(0.1, 0.66, 0.12, 0.1, 0.1, 0.1, 0xffffff, { shape: 'sphere', ghost: true })]), GY));
  add(raise(place(plaque(signLines('sign.f09.it_winks'), 0.07), -31.9, 12, 1), GY));
  b.push(P(-34.3, GY, 21.6, 0.5, 1.4, 1.8, V.wood));
  for (let k = 0; k < 4; k++) b.push(P(-34.2, GY + 0.1, 20.94 + k * 0.44, 0.06, 2.4 + (k % 2) * 0.3, 0.06, V.woodDark, G), P(-34.2, GY + 2.5 + (k % 2) * 0.3, 20.94 + k * 0.44, 0.1, 0.36, 0.1, [V.steel, V.green, V.amethyst, V.gold][k]!, { shape: 'cone', ghost: true, glow: k > 0 }));
  add(crate(-33.9, 31.9, 1.1, BK.crateDark, GY)); add(crate(-32.7, 32.1, 0.8, BK.crate, GY));
  pickups.push({ kind: 'star', x: -33.6, z: 30.6, y: GY }, { kind: 'weapon', wid: 'shrinkray', x: -31.6, z: 16.6, y: GY });
  // Under the gallery: the returns desk and the archive of things that did not even get a case.
  add(rack(-33.9, 14, 1, 4, 2.6, 3)); add(rack(-33.9, 19.4, 1, 4, 2.6, 3)); add(rack(-33.9, 28.5, 1, 5, 2.6, 3));
  for (const [z, n] of [[14, 6], [19.4, 6], [28.5, 8]] as const) for (let i = 0; i < n; i++) for (const y of [0.18, 0.93, 1.8]) {
    if (rng.next() < 0.25) continue;
    const s = rng.range(0.3, 0.5);
    b.push(P(-33.9 + rng.range(-0.05, 0.05), y, z - (n * 0.6) / 2 + 0.3 + i * 0.6, s, s * rng.range(0.6, 1.2), s, rng.pick([BK.crate, BK.crateDark, V.steel, V.sapphire, V.rope, V.gold]), { shape: rng.pick(['box', 'round', 'cyl'] as const), ghost: true }));
  }
  b.push(P(-31.2, 0, 23, 1, 1.0, 3, V.wood), P(-31.2, 1.0, 23, 1.14, 0.06, 3.14, V.stone, G), P(-31.2, 1.06, 22.2, 0.3, 0.2, 0.3, V.brass, { shape: 'dome', ghost: true }));
  add(signboard(signLines('sign.f09.returns'), 0.14, -30.66, 0.2, 23, 1, V.gold, V.woodDark, false));
  spawns.push({ kind: 'alien', variant: 1, color: 0x8a6ad8, x: -32.6, z: 23, pose: 'idle', yaw: Math.PI / 2 });
  add(crates(rng, -31.6, 30.6, 4));
  pickups.push({ kind: 'item', id: 'shrink', x: -32.6, z: 11.4 });
  // Benches for tired visitors, and who is looking at what.
  for (const z of [16.2, 20.8]) b.push(P(-20.9, 0, z, 0.6, 0.45, 2.2, V.carpet, { shape: 'round' }), P(-20.9, 0, z, 0.5, 0.1, 2, V.goldDark, G));
  spawns.push(
    { kind: 'human', variant: 4, color: 0xc85a4a, x: -24.6, z: 11.5, pose: 'idle', yaw: 0 }, { kind: 'human', variant: 6, color: 0x4a8ac8, x: -17.5, z: 16.4, pose: 'talk', yaw: 0.2 },
    { kind: 'alien', variant: 0, color: 0xffb04a, x: -16.3, z: 16.5, pose: 'talk', yaw: -0.3 }, { kind: 'wizard', variant: 1, color: 0x5a3a8a, x: -12.2, z: 25.9, pose: 'idle', yaw: 0 },
    { kind: 'human', variant: 5, color: 0x6ad88a, x: -20.9, z: 20.8, y: 0, pose: 'sit', yaw: Math.PI / 2 }, { kind: 'alien', variant: 2, color: 0x7ae0ff, x: -14.5, z: 29.3, pose: 'wave', yaw: 0 },
    { kind: 'human', variant: 8, color: 0x8a6a4a, x: -32, z: 17.5, y: GY, pose: 'idle', yaw: -Math.PI / 2 }, { kind: 'human', variant: 1, color: 0xd8a04a, x: -22, z: 21.5 }, { kind: 'alien', variant: 1, color: 0xff7ad0, x: -10.5, z: 15.8 },
  );

  // --- East wing: guard station, robot docks, laser lane, deposit boxes ---------------------------------------------
  // The station: a low dais, three desks facing a wall of screens.
  b.push(P(15.5, 0, 17.1, 9, 0.2, 8, V.steelDark), P(15.5, 0.2, 17.1, 8.6, 0.012, 7.6, BK.rubber, G));
  add(partition('x', 21.3, 10.5, 20.5, 4.2, V.wallDark, [], 0.4));
  for (let k = 0; k < 8; k++) {
    const x = 11.5 + (k % 4) * 2.34 + 0.5, y = 1.5 + Math.floor(k / 4) * 1.3, c = [V.green, BK.lampCool, V.gold, V.green, BK.lampCool, V.laser, V.green, V.gold][k]!;
    b.push(P(x, y, 21.07, 2.1, 1.1, 0.06, V.ink, G), P(x, y + 0.08, 21.03, 1.94, 0.94, 0.02, 0x16201c, G));
    // Each screen shows a corner of the floor: a floor line, a doorway or a heap, a blip.
    b.push(P(x, y + 0.2, 21.01, 1.8, 0.03, 0.02, c, LIT), P(x - 0.5 + (k % 3) * 0.4, y + 0.23, 21.01, 0.3 + (k % 2) * 0.2, 0.3 + (k % 3) * 0.12, 0.02, c, LIT), P(x + 0.6 - (k % 4) * 0.1, y + 0.7, 21.01, 0.1, 0.1, 0.02, k === 5 ? V.laser : V.goldLight, LIT));
  }
  add(place(letters(signText('sign.f09.all_quiet_too_quiet'), 0.22, V.green, LIT), 15.5, 21.06, 2, 3.56));
  for (const x of [12.6, 15.5, 18.4]) {
    add(place(desk(0, 0, 2, 2.2, V.green), x, 18.6, 0, 0.2));
    b.push(P(x, 0.2, 17.3, 0.5, 0.5, 0.5, V.steelDark, { shape: 'cyl' }), P(x, 0.7, 17.3, 0.6, 0.1, 0.6, V.carpet, { shape: 'cyl', ghost: true }));
  }
  spawns.push({ kind: 'human', variant: 2, color: 0x2f4a6a, x: 12.6, z: 17.3, y: 0.35, pose: 'sit', yaw: 0 }, { kind: 'alien', variant: 2, color: 0x2f4a6a, x: 18.4, z: 17.3, y: 0.35, pose: 'sit', yaw: 0 });
  b.push(P(15.5, 0, 13.2, 9, 3.6, 0.3, V.steelDark), P(15.5, 3.6, 13.2, 9.1, 0.1, 0.4, V.gold, G), P(15.5, 0.5, 13.04, 9, 0.08, 0.02, V.gold, LIT));
  add(raise(lockers(12.5, 13.6, 0, 5, V.steelDark), 0.2)); add(raise(lockers(18, 13.6, 0, 4, V.goldDark), 0.2));
  b.push(P(15.4, 0.2, 14.3, 0.9, 0.8, 0.9, V.steel, { shape: 'cyl' }), P(15.4, 1.0, 14.3, 0.3, 0.3, 0.3, 0xffffff, { shape: 'cyl', ghost: true }), P(15.4, 1.0, 14.3, 0.6, 0.04, 0.6, V.stone, { shape: 'cyl', ghost: true }));
  add(signboard(signLines('sign.f09.guard_station'), 0.2, 15.5, 2.3, 13.04, 2, V.gold, V.ink, true, true));
  // Robot docks on the back of the screen wall: two at home, one out.
  for (let k = 0; k < 3; k++) {
    const x = 12.3 + k * 3.2;
    b.push(P(x, 0, 22.1, 2.2, 0.16, 1.4, V.steelDark), P(x, 0.16, 22.1, 1.6, 0.02, 1.0, k === 2 ? BK.dim : V.green, LIT), P(x, 3.0, 21.8, 2.2, 0.3, 0.6, V.steelDark, G), P(x, 2.94, 21.9, 1.6, 0.06, 0.3, k === 2 ? BK.dim : V.green, LIT));
    for (const s of [-1, 1]) b.push(P(x + s * 1.1, 0, 21.8, 0.16, 3.3, 0.5, V.steelDark));
    add(place(letters(`G${k + 1}`, 0.3, V.gold, LIT), x, 21.52, 0, 3.4));
  }
  add(signboard(signLines('sign.f09.out'), 0.12, 18.7, 1.4, 21.52, 0, V.laser, V.ink, true));
  spawns.push({ kind: 'robot', variant: 0, color: V.steel, x: 12.3, z: 22.2, y: 0.18, pose: 'idle', yaw: 0 }, { kind: 'robot', variant: 2, color: V.brass, x: 15.5, z: 22.2, y: 0.18, pose: 'idle', yaw: 0 });
  spawns.push({ kind: 'robot', variant: 3, color: V.steelDark, x: 14, z: 28.6 });

  // The laser lane: x 25.5..28.5 between two parapets, z 11..30, beams across it at every height, a cage at the end.
  const LX0 = 25.5, LX1 = 28.5;
  for (const x of [LX0 - 0.15, LX1 + 0.15]) {
    b.push(P(x, 0, 20.5, 0.3, 1.1, 19, V.wallDark), P(x, 1.1, 20.5, 0.36, 0.06, 19, V.gold, G));
    for (let z = 11.4; z <= 29.8; z += 2.04) b.push(P(x, 1.1, z, 0.3, 2.3, 0.3, V.steelDark), P(x, 3.4, z, 0.4, 0.2, 0.4, V.laser, { ...LIT, ...far }));
  }
  for (let i = 0; i < 46; i++) {
    const z = 11.6 + i * 0.4 + rng.range(-0.08, 0.08), y = [0.35, 1.5, 2.6, 0.9, 2.05, 0.6, 3.0, 1.2, 2.3][i % 9]!;
    b.push(P((LX0 + LX1) / 2, y, z, LX1 - LX0, 0.04, 0.04, V.laser, { ...LIT, detail: i % 2 === 0 }));
    if (i % 5 === 2) for (const x of [LX0 + 0.7, LX1 - 0.7]) b.push(P(x, 0.02, z + 0.2, 0.03, 3.2, 0.03, V.laser, LIT));
  }
  for (const x of [LX0 + 0.4, 27, LX1 - 0.4]) b.push(P(x, 3.3, 20.5, 0.04, 0.04, 18.6, V.laser, { ...LIT, ...far }));
  for (let i = 0; i < 6; i++) b.push(P(25.75 + i * 0.5, 0.004, 10.5, 0.5, 0.012, 0.5, i % 2 ? BK.ink : V.laser, G));
  add(signboard(signLines('sign.f09.laser_lane'), 0.16, 23.4, 1.5, 10.86, 2, V.laser, V.ink, true, true));
  b.push(P(23.4, 0, 10.9, 0.12, 1.5, 0.12, V.steelDark));
  spawns.push({ kind: 'alien', variant: 0, color: 0x3a3a4a, x: 27, z: 20.5, pose: 'cower', yaw: Math.PI });
  // The cage at the end of the lane: bars all round, the only way in is the lane.
  for (let x = 24.2; x <= 30.01; x += 0.4) { if (x < LX0 - 0.2 || x > LX1 + 0.2) b.push(P(x, 0, 30.1, 0.1, 3.4, 0.1, V.brass)); }
  for (let z = 30.5; z < 33.9; z += 0.4) for (const x of [24.2, 30]) b.push(P(x, 0, z, 0.1, 3.4, 0.1, V.brass));
  b.push(P(27.1, 3.4, 32, 6.1, 0.14, 4, V.brass), P(24.2, 0, 32, 0.14, 0.3, 3.9, V.brass), P(30, 0, 32, 0.14, 0.3, 3.9, V.brass), P(24.2, 1.7, 32, 0.12, 0.1, 3.9, V.brass), P(30, 1.7, 32, 0.12, 0.1, 3.9, V.brass));
  b.push(P(24.75, 1.7, 30.1, 1.2, 0.1, 0.12, V.brass), P(29.4, 1.7, 30.1, 1.3, 0.1, 0.12, V.brass));
  add(plinth(27.1, 32.8, 1.0, 0.7, [P(0, 0, 0, 0.8, 0.06, 0.8, V.carpet, { shape: 'cyl', ghost: true })]));
  pickups.push({ kind: 'weapon', wid: 'rocket', x: 27.1, z: 31.4 });
  add(place(letters(signText('sign.f09.top_shelf'), 0.2, V.gold, LIT), 27.1, 33.9, 2, 2.6));
  // Deposit boxes along the east wall, a rolling ladder, a few boxes left open.
  for (let z = 10.6; z < 33.4; z += 1.14) {
    if (Math.abs(z - 12.5) < 0.9 || Math.abs(z - 25) < 0.9) continue;
    b.push(P(34.6, 0.2, z, 0.5, 4.2, 1.06, V.steelDark));
    for (let k = 0; k < 7; k++) b.push(P(34.33, 0.3 + k * 0.58, z, 0.02, 0.5, 0.96, k === 6 ? V.goldDark : V.steel, G), P(34.31, 0.5 + k * 0.58, z + 0.3, 0.02, 0.08, 0.08, V.gold, G));
  }
  b.push(P(34.0, 1.46, 16.3, 0.7, 0.3, 0.9, V.steel), P(34.0, 1.6, 16.3, 0.5, 0.2, 0.7, V.gold, { shape: 'dome', ghost: true, glow: true }), P(34.0, 2.62, 28.9, 0.7, 0.3, 0.9, V.steel), P(33.9, 2.9, 28.9, 0.2, 0.2, 0.2, 0xe8e2d6, { shape: 'sphere', ghost: true }));
  b.push(P(33.3, 0, 21, 0.8, 0.3, 0.9, V.wood), P(33.5, 0.3, 21, 0.4, 0.3, 0.9, V.wood), P(33.7, 0.6, 21, 0.3, 0.3, 0.9, V.wood));
  for (const s of [-1, 1]) b.push(P(33.9, 0.9, 21 + s * 0.4, 0.08, 3.2, 0.08, V.woodDark, G));
  for (let y = 1.2; y < 4; y += 0.4) b.push(P(33.9, y, 21, 0.06, 0.05, 0.8, V.woodDark, G));
  add(signboard(signLines('sign.f09.box_12_is_empty'), 0.1, 34.7, 1.6, 12.5, 3, V.ink, V.brass, false));
  pickups.push({ kind: 'item', id: 'drops', x: 31.6, z: 17 }, { kind: 'health', x: 32, z: 31.6 });
  spawns.push({ kind: 'wizard', variant: 2, color: 0x3a6a5a, x: 32.6, z: 27, pose: 'idle', yaw: Math.PI / 2 }, { kind: 'human', variant: 7, color: 0x8a5ad8, x: 22.6, z: 27.5 });
  // Loot waiting to be filed, between the docks and the strongroom wall.
  add(crates(rng, 11.5, 26.2, 6)); add(crates(rng, 19.5, 30.4, 5));
  for (const [x, z] of [[16.2, 31.2], [16.9, 32], [22, 24.6]] as const) add(barrel(x, z, V.goldDark));
  add(chest(13.6, 30.8, 2, V.emerald));

  // --- The strongroom wall and its door ----------------------------------------------------------------------------
  const WZ = 34.6, AR = 3.2;
  for (const s of [-1, 1]) b.push(P(s * (35 + AR) / 2, 0, WZ, 35 - AR, H, 1.2, V.wallDark, { detail: true }));
  b.push(P(0, 2 * AR, WZ, 2 * AR, H - 2 * AR, 1.2, V.wallDark));
  // The arch: the square corners above the springing filled in, and a brass collar on both faces.
  for (let i = 0; i < 6; i++) {
    const y0 = AR + (i * AR) / 6, hw = Math.sqrt(Math.max(0, AR * AR - ((i + 0.5) * AR / 6) ** 2));
    if (AR - hw > 0.02) for (const s of [-1, 1]) b.push(P(s * (hw + AR) / 2, y0, WZ, AR - hw, AR / 6, 1.2, V.wallDark));
  }
  for (const fz of [WZ - 0.66, WZ + 0.66]) {
    for (const s of [-1, 1]) b.push(P(s * (AR + 0.35), 0, fz, 0.7, AR, 0.14, V.brass, { ...G, ...far }));
    for (let i = 0; i < 8; i++) {
      const dy = (i + 0.5) * (3.9 / 8), ho = Math.sqrt(3.9 * 3.9 - dy * dy), hi = dy < AR ? Math.sqrt(AR * AR - dy * dy) : 0;
      if (hi > 0.3) { for (const s of [-1, 1]) b.push(P(s * (ho + hi) / 2, AR + (i * 3.9) / 8, fz, ho - hi, 3.9 / 8, 0.14, V.brass, { ...G, ...far })); } else b.push(P(0, AR + (i * 3.9) / 8, fz, 2 * ho, 3.9 / 8, 0.14, V.brass, { ...G, ...far }));
    }
  }
  for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; b.push(P(Math.cos(a) * 3.55, AR + Math.sin(a) * 3.55 - 0.12, WZ - 0.74, 0.24, 0.24, 0.1, V.goldLight, { shape: 'sphere', ghost: true })); }
  b.push(P(0, 0.004, WZ, 2 * AR, 0.02, 1.5, V.steelDark, G), P(0, 0.008, WZ, 2 * AR - 0.4, 0.02, 0.3, V.gold, LIT));
  // The door, rolled aside on its track: a steel wheel 7.4 m across.
  const DX = 9.2, DY = 3.75, DR = 3.7, DZ = 33.36;
  add(disc(DX, DY, DZ, DR, 0.9, V.steel, 15, far));
  add(disc(DX, DY, DZ - 0.5, 3.0, 0.12, BK.steelLight, 12, { ...G, ...far }));
  add(disc(DX, DY, DZ - 0.58, 1.0, 0.1, V.brass, 6, { ...G, ...far }));
  add(dots(DX, DY, DZ - 0.5, 3.36, 18, 0.3, V.steelDark, { ...G, ...far }));
  add(dots(DX, DY, DZ - 0.62, 1.9, 20, 0.22, V.brass, G));
  b.push(P(DX, DY - 0.09, DZ - 0.66, 3.8, 0.18, 0.14, V.brass, G), P(DX, DY - 1.9, DZ - 0.66, 0.18, 3.8, 0.14, V.brass, G), P(DX, DY - 0.4, DZ - 0.76, 0.8, 0.8, 0.4, V.gold, { shape: 'sphere', ghost: true, detail: true }));
  for (const dy of [-1.6, 0, 1.6]) { const ex = DX - Math.sqrt(DR * DR - dy * dy); b.push(P(ex - 0.3, DY + dy - 0.22, DZ, 1.0, 0.44, 0.44, V.steelDark, { shape: 'round' })); }
  for (let k = 0; k < 3; k++) b.push(P(DX - 1.1 + k * 1.1, DY + 1.3, DZ - 0.56, 0.7, 0.7, 0.06, V.ink, { shape: 'sphere', ghost: true }), P(DX - 1.1 + k * 1.1, DY + 1.62, DZ - 0.6, 0.04, 0.26, 0.04, V.goldLight, LIT));
  b.push(P(4.6, 0, DZ, 17.6, 0.08, 1.2, V.steelDark, G), P(4.6, 0.08, DZ - 0.4, 17.6, 0.03, 0.1, V.steel, G), P(4.6, 0.08, DZ + 0.4, 17.6, 0.03, 0.1, V.steel, G));
  b.push(P(4.6, 7.56, DZ + 0.1, 17.6, 0.44, 0.7, V.steelDark, { ...G, ...far }));
  for (const dx of [-2, 2]) b.push(P(DX + dx, 7.2, DZ, 0.5, 0.5, 0.6, V.brass, { shape: 'sphere', ghost: true }));
  for (const x of [DX - DR - 0.3, DX + DR + 0.3]) b.push(P(x, 0.08, DZ, 0.4, 0.4, 0.8, BK.hazard, { shape: 'prismZ' }));
  add(place(letters('THE VAULT', 0.9, V.goldLight, { ...LIT, ...far }, 0.06), 0, WZ - 0.64, 2, 8.4));
  b.push(P(0, 8.2, WZ - 0.62, 7.4, 0.08, 0.06, V.gold, { ...LIT, ...far }));
  add(signboard(signLines('sign.f09.open'), 0.13, -5.9, 1.3, WZ - 0.6, 2, V.ink, V.brass, false));
  spawns.push({ kind: 'robot', variant: 1, color: V.goldDark, x: -8.2, z: 32.4, pose: 'idle', yaw: Math.PI });

  // --- The strongroom -----------------------------------------------------------------------------------------------
  b.push(P(0, 0.003, 42.7, 69, 0.012, 14.4, 0x25302d, G));
  for (const x of [-28, -14, 14, 28]) b.push(P(x, H - 2.2, 42.6, 0.05, 1.34, 0.05, BK.ink, G), P(x, H - 2.5, 42.6, 1.4, 0.4, 1.4, V.brass, { shape: 'cone', ghost: true, detail: true }), P(x, H - 2.55, 42.6, 1.0, 0.06, 1.0, V.goldLight, { shape: 'cyl', ...LIT, ...far }));
  // The hill of gold, straight through the arch, and the accountant who lives on it.
  add(goldHeap(rng, 0, 44.4, 12, 8, 3.3));
  b.push(P(0, 3.0, 44.4, 1.0, 0.5, 0.9, V.carpet, { shape: 'round' }), P(0, 3.5, 44.86, 1.0, 0.9, 0.2, V.carpet, { shape: 'round', ghost: true }), P(0.9, 3.0, 44.2, 0.5, 0.7, 0.4, V.wood, G), P(0.9, 3.7, 44.2, 0.56, 0.06, 0.46, 0xe8e2d6, G));
  spawns.push({ kind: 'wizard', variant: 0, color: 0x2f6a4a, x: 0, z: 44.3, y: 3.05, pose: 'sit', yaw: Math.PI });
  add(signboard(signLines('sign.f09.please_count'), 0.3, 0, 5.4, 49.46, 2, V.goldLight, V.ink, true, true));
  // Smaller heaps, bar stacks, chests, coin towers.
  add(goldHeap(rng, -11.5, 39.6, 5, 4, 1.5)); add(goldHeap(rng, 12, 47, 6, 4.4, 1.9)); add(goldHeap(rng, -29, 39, 4.4, 4, 1.3));
  add(barStack(-9.6, 47.6, 0, 6)); add(barStack(8.4, 38.6, 1, 5)); add(barStack(17.2, 37.4, 0, 7, 4)); add(barStack(-17, 37.6, 0, 5, 3));
  add(chest(-6.6, 37.2, 0, V.ruby)); add(chest(7.6, 44, 3, V.sapphire)); add(chest(-15.4, 45.6, 1, V.amethyst)); add(chest(25, 37.2, 0, V.gold));
  for (let i = 0; i < 34; i++) {
    const x = rng.range(-33, 33), z = rng.range(36.6, 49), n = rng.int(3, 16);
    if (Math.abs(x) < 4.2 && z < 39.4) continue;
    b.push(P(x, 0, z, 0.22, 0.035 * n, 0.22, rng.next() < 0.4 ? V.goldLight : V.gold, { shape: 'cyl', ghost: true }));
  }
  // Crates of loot from other worlds, stencilled.
  add(crates(rng, -25.4, 37.4, 6)); add(crates(rng, 31.6, 37.6, 4));
  add(crate(21.6, 47.6, 1.6, BK.crateDark)); add(crate(23.4, 47.9, 1.2, BK.crate)); add(crate(21.8, 47.7, 1.0, BK.steel, 1.6));
  add(place(letters(signText('sign.f09.loot'), 0.3, V.ink, G, 0.012), 21.6, 46.79, 2, 0.9));
  b.push(P(23.4, 1.2, 47.9, 0.8, 0.5, 0.8, V.emerald, { shape: 'dome', ghost: true, glow: true }));
  // The giant piggy bank, cracked, coins running out of it.
  {
    const x = 27, z = 44.2;
    b.push(P(x, 0.7, z, 4.2, 3.2, 3.2, V.pig, { shape: 'sphere', ghost: true, detail: true }), P(x, 0.9, z, 3.0, 2.6, 2.3, V.pigDark), P(x - 2.2, 1.9, z, 1.0, 1.0, 1.0, V.pigDark, { shape: 'sphere', ghost: true }), P(x - 2.7, 2.1, z, 0.12, 0.5, 0.7, 0x8a3a52, G));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.push(P(x + sx * 1.1, 0, z + sz * 0.9, 0.7, 0.9, 0.7, V.pigDark, { shape: 'cyl' }));
    for (const sz of [-1, 1]) b.push(P(x - 1.3, 3.5, z + sz * 0.8, 0.6, 0.8, 0.5, V.pigDark, { shape: 'cone', ghost: true }), P(x - 1.9, 2.9, z + sz * 0.5, 0.2, 0.26, 0.26, V.ink, { shape: 'sphere', ghost: true }));
    b.push(P(x + 0.2, 3.86, z, 1.0, 0.06, 0.2, V.ink, G), P(x + 0.2, 3.8, z, 0.7, 0.7, 0.08, V.gold, { shape: 'sphere', ghost: true }), P(x + 2.2, 2.3, z, 0.3, 0.3, 0.3, V.pig, { shape: 'sphere', ghost: true }));
    b.push(P(x + 0.6, 1.0, z - 1.5, 1.0, 1.1, 0.2, 0x3a1a24, { shape: 'sphere', ghost: true }));
    add(goldHeap(rng, x + 0.6, z - 2.7, 3, 2.4, 0.8));
    add(signboard(signLines('sign.f09.rainy_day_fund'), 0.13, x - 1.8, 0.9, z - 2.2, 2, V.ink, V.brass, false));
    b.push(P(x - 1.8, 0, z - 2.16, 0.1, 0.9, 0.1, V.steelDark));
  }
  // The gallery of the big gem, up a stair in the west corner.
  const SY = 3;
  b.push(P(-28.5, SY - 0.2, 46.8, 13, 0.2, 6.4, V.steelDark), P(-28.5, SY - 0.002, 46.8, 12.6, 0.012, 6, V.carpet, G));
  for (const x of [-34.6, -28.5, -22.3]) b.push(P(x, 0, 43.9, 0.3, SY - 0.2, 0.3, V.brass, { shape: 'cyl' }));
  add(stairs(-16.4, 47, 3, SY, 2.4, 0, V.goldDark));
  add(railing('x', 43.7, -35, -22, SY, V.gold)); add(railing('z', -22.05, 43.7, 45.7, SY, V.gold)); add(railing('z', -22.05, 48.3, 50, SY, V.gold));
  add(raise(plinth(-29, 47.4, 1.4, 1.0, [P(0, 0, 0, 0.9, 0.2, 0.9, V.carpet, { shape: 'round' }), P(0, 0.2, 0, 1.0, 0.7, 1.0, V.ruby, { shape: 'cone', glow: true }), P(0, 0.2, 0, 1.04, 0.3, 1.04, 0xff7a90, { shape: 'dome', ghost: true, glow: true })]), SY));
  add(raise(place(plaque(signLines('sign.f09.the_big_red_one'), 0.07), -27.6, 47.4, 1), SY));
  b.push(P(-29, H - 2.2, 47.4, 0.05, 1.34, 0.05, BK.ink, G), P(-29, H - 2.45, 47.4, 1.0, 0.36, 1.0, V.brass, { shape: 'cone', ghost: true }), P(-29, H - 2.5, 47.4, 0.7, 0.05, 0.7, V.ruby, { shape: 'cyl', ...LIT, ...far }));
  for (const [x, z] of [[-33.6, 45], [-33.8, 48.8], [-24.4, 49.2]] as const) add(raise(chest(x, z, x < -30 ? 1 : 2, rng.pick([V.gold, V.emerald, V.sapphire])), SY));
  pickups.push({ kind: 'health', x: -31.6, z: 47.4, y: SY });
  spawns.push({ kind: 'alien', variant: 1, color: 0xd8c04a, x: -26.4, z: 46.2, y: SY, pose: 'talk', yaw: -Math.PI / 2 });
  // Under it: shelves of bars.
  for (const x of [-32.6, -28, -23.4]) { add(rack(x, 48.9, 2, 4, 2.4, 3)); for (const y of [0.18, 0.86, 1.66]) for (let k = 0; k < 5; k++) if ((k + Math.round(x)) % 4) b.push(P(x - 1.5 + k * 0.76, y, 48.9, 0.66, 0.2 + ((k + Math.round(y * 3)) % 2) * 0.2, 0.44, V.gold, G)); }
  // The little room in the far east corner, walled with bars of gold: the way in is round the end, against the hall wall.
  for (let k = 0; k < 9; k++) b.push(P(30.6, k * 0.3, 47.9, 0.7, 0.3, 4.2, k % 2 ? V.gold : V.goldLight));
  for (let k = 0; k < 9; k++) b.push(P(32.3, k * 0.3, 45.7, 2.7, 0.3, 0.7, k % 2 ? V.goldLight : V.gold));
  b.push(P(32.8, 2.7, 47.9, 3.8, 0.12, 4.4, V.goldDark));
  pickups.push({ kind: 'star', x: 32.8, z: 48 }, { kind: 'item', id: 'bulk', x: -9.6, z: 49.2 });
  add(signboard(signLines('sign.f09.nothing'), 0.12, 30.22, 1.2, 47.9, 3, V.ink, V.goldLight, false));
  // Who is in the strongroom: a guard robot on its rounds, someone counting, a slug asleep on its own small heap.
  spawns.push(
    { kind: 'robot', variant: 0, color: V.goldDark, x: -8, z: 43 }, { kind: 'human', variant: 3, color: 0x4a4a5a, x: 9.6, z: 41.2, pose: 'talk', yaw: -Math.PI / 2 },
    { kind: 'alien', variant: 2, color: 0x6ad8c8, x: 8, z: 41.3, pose: 'idle', yaw: Math.PI / 2 }, { kind: 'slug', variant: 1, color: V.goldLight, x: -11.5, z: 39.6, y: 1.4, pose: 'idle', yaw: Math.PI * 0.75 },
    { kind: 'human', variant: 0, color: 0xc86a8a, x: 20, z: 40 },
  );

  return {
    blocks: b, spawns, pickups,
    blurb: 'bunker.vault.blurb',
    light: { sky: 0x080b09, ambient: 0xe8d8a0, ambientK: 0.82, bounce: 0x4a4020, key: 0xffe6a8, keyK: 0.5 },
  };
}
