import { wall, type Block } from '../blocks';
import { drum, type Q } from '../kit';
import { BK, G, LIT, P, place, type FloorContent, type FloorKit, type FloorPickup, type FloorSpawn } from './kit';
import { signLines } from '../../i18n';

/**
 * B7, The Sushi Counter: a quiet restaurant somebody built ten storeys under a garage.
 * From the lift: a timber gate with a split curtain, then a garden (raked gravel, a koi pond, a red bridge to an island
 * with a blossom tree) under strings of paper lanterns, and a moon window on the far wall. To the right the long counter
 * with its one chef (Chef Ibuki) and a galley kitchen behind; to the left three tatami rooms on a raised floor behind
 * paper screens; at the back a tea terrace on stilts over the cellar and the cold room; in the far right corner a bamboo
 * grove with a small shrine.
 * Coordinates are local: the lift door is at the origin, +z runs into the hall (x -35..35, z 0..50). See ../bunker.ts.
 */

// --- Shared with f08.ts: pixel pictures and lettering ---------------------------------------------------------------

/**
 * A picture in square pixels of side `px` on the plane z = 0, facing +z, centred on x = 0 with its bottom row on y = 0.
 * `rows` run top to bottom; each character is looked up in `pal` (anything not in it is left empty). Runs of one colour
 * along a row become one block. It reads the right way round for somebody in front of it. Turn and move it with place().
 */
export function pix(rows: readonly string[], px: number, pal: Readonly<Record<string, number>>, extra: Partial<Block> = LIT, thick = 0.03): Block[] {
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

/** Capitals, figures and a little punctuation, three pixels by five, row by row. */
const FONT: Readonly<Record<string, string>> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101111011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111',
  0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001',
  5: '111100110001110', 6: '011100111101111', 7: '111001010010010', 8: '111101111101111', 9: '111101111001110',
  '.': '000000000000010', ',': '000000000010100', '!': '010010010000010', '?': '110001010000010', '-': '000000111000000',
  ':': '000010000010000', "'": '010010000000000', '+': '000010111010000', '/': '001001010100100',
};

/** A line of lettering `size` tall, as pix() makes it: on z = 0 facing +z, centred, standing on y = 0. */
export function text(s: string, size: number, color: number, extra: Partial<Block> = LIT, thick = 0.03): Block[] {
  const rows = ['', '', '', '', ''];
  for (const ch of s.toUpperCase()) {
    const g = FONT[ch] ?? '000000000000000';
    for (let r = 0; r < 5; r++) rows[r] += g.slice(r * 3, r * 3 + 3) + '0';
  }
  return pix(rows.map((r) => r.slice(0, -1)), size / 5, { 1: color }, extra, thick);
}

/** How wide text() makes a line. */
export const textWidth = (s: string, size: number): number => ((s.length * 4 - 1) * size) / 5;

/** A board with lines of lettering on it, its back on the plane through (x, z), facing q, bottom at y0. Never collides. */
export function board(lines: readonly string[], size: number, x: number, y0: number, z: number, q: Q, ink: number, back: number, lit = true): Block[] {
  const w = Math.max(...lines.map((l) => textWidth(l, size))) + size * 1.6, lh = size * 1.6, h = lines.length * lh + size * 0.8;
  const out = [P(0, 0, 0.03, w, h, 0.06, back, G)];
  lines.forEach((l, i) => { for (const t of place(text(l, size, ink, lit ? LIT : G, 0.02), 0, 0.07, 0, h - size * 0.1 - (i + 1) * lh)) out.push(t); });
  return place(out, x, z, q, y0);
}

// --- This floor -------------------------------------------------------------------------------------------------------

const K = {
  wood: 0x9a6a3e, woodDark: 0x5a3a24, woodDeep: 0x3d2819, hinoki: 0xe0bd84, red: 0xb83a2c, redDark: 0x7d2a22, lacquer: 0x2a1b1b,
  paper: 0xf0e4c6, paperLit: 0xffe3a8, plaster: 0xd8c8a2, tatami: 0xb4ad72, tatamiAlt: 0xa9a268, heri: 0x34422f,
  slate: 0x36332f, slateLight: 0x4b4741, gravel: 0xcbc4b2, gravelDark: 0xaea793, stone: 0x8a8880, stoneDark: 0x68675f, moss: 0x5f8a4a, mossDark: 0x47703c,
  water: 0x2c6f7c, waterLight: 0x4d93a0, koi: 0xf2783a, gold: 0xe8b83a, white: 0xf6f1e6, indigo: 0x27365e, indigoLight: 0x3c5290,
  bamboo: 0x86b354, bambooDark: 0x567f3c, leaf: 0x6fa24a, blossom: 0xff9fb5, blossomLight: 0xffc6d3, blossomDeep: 0xf07a98, bark: 0x4a3328,
  lantern: 0xffd68f, lanternRed: 0xf0523f, moon: 0xfff2c4, roof: 0x394453, roofDark: 0x2a323e, steel: 0xb9c4cc, ice: 0xd8f0ff,
  salmon: 0xff8f6a, tuna: 0xc4344a, egg: 0xf4d35e, rice: 0xfaf6ea, nori: 0x1f2a22, tea: 0x8fae5a, ember: 0xff7a2a,
} as const;

/** A round timber post on a stone foot with a bracket under the beam it carries. Solid. */
function post(x: number, z: number, h: number, dia = 0.6, color: number = K.redDark): Block[] {
  return [
    P(x, 0, z, dia + 0.3, 0.3, dia + 0.3, K.stone, { shape: 'round' }), P(x, 0.3, z, dia, h - 0.3, dia, color, { shape: 'cyl' }),
    P(x, h - 0.5, z, dia + 0.9, 0.25, dia + 0.3, K.woodDeep, G), P(x, h - 0.25, z, dia + 1.6, 0.25, dia + 0.3, K.woodDeep, G), P(x, 1.1, z, dia + 0.04, 0.1, dia + 0.04, K.gold, { shape: 'cyl', ghost: true }),
  ];
}

/** Timber stairs from (x, z) climbing `rise` away from their foot (q = 0: towards +z), solid, with a rail on posts each side. */
function steps(x: number, z: number, q: Q, rise: number, wide: number, y0 = 0): Block[] {
  const n = Math.ceil(rise / 0.22), s = rise / n, out: Block[] = [];
  for (let i = 0; i < n; i++) {
    out.push(P(0, 0, i * 0.4 + 0.2, wide, (i + 1) * s, 0.4, i % 2 ? K.wood : K.woodDark), P(0, (i + 1) * s, i * 0.4 + 0.03, wide, 0.012, 0.06, K.hinoki, G));
    if (i % 3 === 1 || i === n - 1) for (const sd of [-1, 1]) out.push(P(sd * (wide / 2 - 0.05), (i + 1) * s, i * 0.4 + 0.2, 0.08, 1, 0.08, K.redDark, G), P(sd * (wide / 2 - 0.05), (i + 1) * s + 0.94, i * 0.4 + 0.2, 0.1, 0.08, 1.25, K.red, G));
  }
  return place(out, x, z, q, y0);
}

/** A wooden balustrade along x or z from a to b on y0: a solid top rail, a low rail and posts with caps. */
function rail(axis: 'x' | 'z', at: number, a: number, b: number, y0: number, color: number = K.red): Block[] {
  const len = b - a, mid = (a + b) / 2, n = Math.max(1, Math.round(len / 1.6)), out: Block[] = [];
  const bar = (t: number, yy: number, l: number, wd: number, h: number, c: number, extra: Partial<Block> = {}): Block => (axis === 'x' ? P(t, yy, at, l, h, wd, c, extra) : P(at, yy, t, wd, h, l, c, extra));
  out.push(bar(mid, y0 + 0.92, len, 0.1, 0.1, color), bar(mid, y0 + 0.4, len, 0.06, 0.06, color), bar(mid, y0 + 0.05, len, 0.06, 0.06, K.redDark, G));
  for (let i = 0; i <= n; i++) out.push(bar(a + (len * i) / n, y0, 0.12, 0.12, 1.08, K.redDark, G), bar(a + (len * i) / n, y0 + 1.08, 0.16, 0.16, 0.05, K.lacquer, G));
  return out;
}

/** A paper lantern hanging with its bottom at y, on a cord up to `top` (0 for none). Glows; never collides. */
function lantern(x: number, y: number, z: number, color: number = K.lantern, s = 0.5, top = 0): Block[] {
  const out = [
    P(x, y + 0.06 * s, z, s, s * 1.25, s, color, { shape: 'sphere', ghost: true, glow: true, detail: true }),
    P(x, y, z, s * 0.5, s * 0.14, s * 0.5, K.lacquer, { shape: 'cyl', ghost: true, detail: true }), P(x, y + s * 1.24, z, s * 0.5, s * 0.14, s * 0.5, K.lacquer, { shape: 'cyl', ghost: true, detail: true }),
  ];
  if (top > y + s * 1.4) out.push(P(x, y + s * 1.38, z, 0.03, top - y - s * 1.38, 0.03, K.lacquer, G));
  return out;
}

/** A stone garden lantern, 1.5 m tall, with a lit window. The stem is solid. */
function toro(x: number, z: number, s = 1, y0 = 0): Block[] {
  return [
    P(x, y0, z, 0.7 * s, 0.16 * s, 0.7 * s, K.stoneDark, { shape: 'round' }), P(x, y0 + 0.16 * s, z, 0.26 * s, 0.7 * s, 0.26 * s, K.stone, { shape: 'cyl' }),
    P(x, y0 + 0.86 * s, z, 0.62 * s, 0.1 * s, 0.62 * s, K.stoneDark, G), P(x, y0 + 0.96 * s, z, 0.42 * s, 0.3 * s, 0.42 * s, K.stone, G), P(x, y0 + 1.0 * s, z, 0.44 * s, 0.22 * s, 0.26 * s, K.lantern, LIT), P(x, y0 + 1.0 * s, z, 0.26 * s, 0.22 * s, 0.44 * s, K.lantern, LIT),
    P(x, y0 + 1.26 * s, z, 0.86 * s, 0.26 * s, 0.86 * s, K.stoneDark, { shape: 'cone', ghost: true }), P(x, y0 + 1.48 * s, z, 0.14 * s, 0.14 * s, 0.14 * s, K.stone, { shape: 'sphere', ghost: true }),
  ];
}

/** A floor cushion. */
const cushion = (x: number, z: number, y0: number, color: number): Block => P(x, y0, z, 0.62, 0.1, 0.62, color, { shape: 'round' });

/** A low lacquer table, w by d, on y0: its top is 0.34 above y0. Solid. */
function lowTable(x: number, z: number, w: number, d: number, y0: number, color: number = K.lacquer): Block[] {
  return [P(x, y0, z, w - 0.3, 0.27, d - 0.3, K.woodDeep), P(x, y0 + 0.27, z, w, 0.07, d, color), P(x, y0 + 0.341, z, w - 0.2, 0.006, d - 0.2, K.redDark, G)];
}

/** A low table with `seats` cushions down its two long sides. Sit at (x - w/2 + w (t + 0.5) / ceil(seats / 2), z -+ (d/2 + 0.5)). */
function table(x: number, z: number, w: number, d: number, y0: number, seats: number, colors: readonly number[]): Block[] {
  const out = lowTable(x, z, w, d, y0), n = Math.ceil(seats / 2);
  for (let i = 0; i < seats; i++) out.push(cushion(x - w / 2 + (w * (Math.floor(i / 2) + 0.5)) / n, z + (i % 2 ? 1 : -1) * (d / 2 + 0.5), y0, colors[i % colors.length]!));
  return out;
}

/** Two pieces of sushi on a board, a cup of tea and a dish, laid on a top at height y. */
function setting(x: number, z: number, y: number, q: Q, n = 0): Block[] {
  const tops = [K.salmon, K.tuna, K.egg, K.white, K.koi];
  const out = [P(0, 0, 0, 0.34, 0.03, 0.2, K.hinoki, G), P(0.3, 0, 0.02, 0.09, 0.08, 0.09, K.tea, { shape: 'cyl', ghost: true }), P(-0.28, 0, 0.04, 0.12, 0.02, 0.12, K.nori, { shape: 'cyl', ghost: true })];
  for (const s of [-1, 1]) out.push(P(s * 0.08, 0.03, 0, 0.1, 0.04, 0.06, K.rice, G), P(s * 0.08, 0.07, 0, 0.12, 0.025, 0.07, tops[(n + (s > 0 ? 1 : 0)) % tops.length]!, G));
  return place(out, x, z, q, y);
}

/** A sake cask in a straw jacket with a coloured band, for a display stack: 0.9 across, its face towards q. Solid. */
function cask(x: number, y0: number, z: number, q: Q, band: number): Block[] {
  return place([
    P(0, 0, 0, 0.9, 0.9, 0.9, K.paper, { shape: 'round' }), P(0, 0.12, 0.452, 0.66, 0.66, 0.02, K.white, { shape: 'sphere', ghost: true }), P(0, 0.34, 0.47, 0.5, 0.2, 0.012, band, G),
    P(0, 0.2, 0.47, 0.3, 0.06, 0.012, K.lacquer, G), P(0, 0.62, 0.47, 0.2, 0.06, 0.012, K.lacquer, G), P(0, 0.02, 0, 0.94, 0.07, 0.94, K.wood, G), P(0, 0.8, 0, 0.94, 0.07, 0.94, K.wood, G),
  ], x, z, q, y0);
}

export function floor07(kit: FloorKit): FloorContent {
  const H = 9, rng = kit.rng, acc = kit.color;
  const b: Block[] = kit.shell({ height: H, columns: 'none', lamps: false, services: false, wall: 0x5b4a40, floorColor: K.slate });
  const spawns: FloorSpawn[] = [], pickups: FloorPickup[] = [];
  const add = (...lists: (Block | Block[])[]): void => { for (const l of lists) { if (Array.isArray(l)) for (const x of l) b.push(x); else b.push(l); } };

  // --- The room itself: timber posts under the girders, dark boards up the walls, strings of lanterns -----------------
  for (const z of [12.5, 25, 37.5]) for (const x of [-11.5, 11.25]) add(post(x, z, H - 0.86, 0.6));
  for (const z of [12.5, 25, 37.5]) add(P(0, H - 1.16, z, 70, 0.3, 0.5, K.woodDeep, G));
  // Paving: big slate flags with paler joints.
  for (let x = -32.5; x <= 32.5; x += 5) add(P(x, 0.003, 25, 0.05, 0.008, 48.6, K.slateLight, G));
  for (let z = 2.5; z < 50; z += 5) add(P(0, 0.0035, z, 68.6, 0.008, 0.05, K.slateLight, G));
  // Cedar boards over the shell's steel dado, all round, and a paper frieze above head height.
  for (const [x, z, w, d] of [[-34.86, 25, 0.1, 49.8], [34.86, 25, 0.1, 49.8], [0, 49.86, 69.6, 0.1], [-19.5, 0.14, 30.6, 0.1], [19.5, 0.14, 30.6, 0.1]] as const) {
    add(P(x, 1.36, z, w, 1.5, d, K.woodDark, G), P(x, 2.86, z, w + 0.04, 0.12, d + 0.04, K.woodDeep, G), P(x, 3.0, z, w, 0.5, d, K.paper, G), P(x, 3.5, z, w + 0.04, 0.1, d + 0.04, K.woodDeep, G));
  }
  for (let x = -33; x <= 33; x += 1.5) add(P(x, 1.36, 49.8, 0.06, 2.14, 0.06, K.woodDeep, G));
  for (let z = 1.5; z < 50; z += 1.5) for (const s of [-1, 1]) add(P(s * 34.8, 1.36, z, 0.06, 2.14, 0.06, K.woodDeep, G));
  // Lantern strings across the hall and down both aisles.
  for (const z of [10.6, 17.4, 33.4, 40.2]) {
    add(P(0, 6.42, z, 69, 0.03, 0.03, K.lacquer, G));
    for (let x = -31.5, i = 0; x <= 31.5; x += 3.5, i++) add(lantern(x, 5.7 + (i % 2) * 0.1, z, (i + Math.round(z)) % 3 === 0 ? K.lanternRed : K.lantern, 0.55, 6.42));
  }
  for (const x of [-11.5, 11.25]) {
    add(P(x + 0.55, 5.02, 26.5, 0.03, 0.03, 26, K.lacquer, G));
    for (let z = 15.5, i = 0; z <= 37; z += 3.1, i++) add(lantern(x + 0.55, 4.3, z, i % 2 ? K.lanternRed : K.lantern, 0.5, 5.02));
  }
  // Big drum lanterns high under the roof, one in each bay.
  for (const z of [6.25, 18.75, 31.25, 43.75]) for (const x of [-23, 23]) {
    add(P(x, 6.9, z, 1.5, 1.3, 1.5, K.paperLit, { shape: 'cyl', ghost: true, glow: true }), P(x, 6.84, z, 1.6, 0.08, 1.6, K.woodDeep, { shape: 'cyl', ghost: true }), P(x, 8.2, z, 1.6, 0.08, 1.6, K.woodDeep, { shape: 'cyl', ghost: true }), P(x, 8.28, z, 0.05, H - 8.28, 0.05, K.lacquer, G));
    for (const s of [-1, 1]) add(P(x + s * 0.752, 6.92, z, 0.02, 1.26, 0.1, K.woodDeep, G), P(x, 6.92, z + s * 0.752, 0.1, 1.26, 0.02, K.woodDeep, G));
  }

  // --- The gate and the fence between the lobby and the restaurant ---------------------------------------------------
  const GZ = 9.6;
  /** The pond, its island and the bridge sit this far right of the lift's axis: the walk to the bridge bends, and the tree shows beside the gate post rather than behind the curtain. */
  const OX = 1.6;
  for (const s of [-1, 1]) {
    add(P(s * 3.3, 0, GZ, 0.9, 0.3, 0.9, K.stone, { shape: 'round' }), P(s * 3.3, 0.3, GZ, 0.56, 4.5, 0.56, K.red, { shape: 'cyl' }), P(s * 3.3, 0.3, GZ, 0.6, 0.5, 0.6, K.lacquer, { shape: 'cyl', ghost: true }));
    add(toro(s * 4.9, 8.95, 1.15));
    // Bamboo fence out to the side walls, with a side way through at x 18..20.4.
    for (const [a, c] of [[3.9, 18], [20.4, 34.9]] as const) {
      const x0 = Math.min(s * a, s * c), x1 = Math.max(s * a, s * c);
      add(P((x0 + x1) / 2, 0, GZ, x1 - x0, 1.3, 0.14, K.bamboo), P((x0 + x1) / 2, 1.3, GZ, x1 - x0, 0.1, 0.2, K.woodDeep, G), P((x0 + x1) / 2, 0.3, GZ, x1 - x0 + 0.02, 0.06, 0.18, K.lacquer, G), P((x0 + x1) / 2, 0.95, GZ, x1 - x0 + 0.02, 0.06, 0.18, K.lacquer, G));
      for (let x = x0 + 0.3; x < x1; x += 0.62) add(P(x, 0, GZ, 0.05, 1.3, 0.17, K.bambooDark, G));
      for (const e of [x0, x1]) add(P(e, 0, GZ, 0.2, 1.6, 0.2, K.woodDeep), P(e, 1.6, GZ, 0.26, 0.06, 0.26, K.lacquer, G));
    }
    add(lantern(s * 19.2, 2.5, GZ, K.lanternRed, 0.5, 0), P(s * 19.2, 3.14, GZ, 2.8, 0.12, 0.12, K.woodDeep, G), P(s * 17.9, 1.6, GZ, 0.12, 1.6, 0.12, K.woodDeep, G), P(s * 20.5, 1.6, GZ, 0.12, 1.6, 0.12, K.woodDeep, G));
  }
  add(P(0, 4.8, GZ, 9.4, 0.4, 0.8, K.lacquer, G), P(0, 5.2, GZ, 10, 0.16, 0.95, K.red, G), P(0, 3.85, GZ, 7.4, 0.32, 0.5, K.red, G), P(0, 4.17, GZ, 0.4, 0.63, 0.3, K.red, G));
  add(P(0, 4.2, GZ - 0.27, 1.5, 0.56, 0.05, K.lacquer, G), kit.number(0.25, 4.29, GZ - 0.3, 2, 0.38, K.gold, true), place(pix(['.#.', '###', '.#.'], 0.1, { '#': acc }, LIT), -0.4, GZ - 0.3, 2, 4.33));
  // The curtain: five indigo cloths hanging short, so the garden shows under them, each with a white fish.
  const FISH = ['..##...#', '.####.##', '#######.', '.####.##', '..##...#'];
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 1.18;
    add(P(x, 2.8 + (i % 2) * 0.06, GZ, 1.12, 1.05 - (i % 2) * 0.06, 0.04, i % 2 ? K.indigoLight : K.indigo, G), P(x, 2.8 + (i % 2) * 0.06, GZ, 1.12, 0.05, 0.05, K.white, G));
    for (const f of [1, -1]) add(place(pix(FISH, 0.08, { '#': K.white }, G, 0.012), x, GZ + f * 0.026, f > 0 ? 0 : 2, 3.14));
  }
  // Stepping stones from the lobby through the gate to the bridge.
  for (let z = 8.7, i = 0; z < 17.9; z += 1.05, i++) add(P(Math.sin(i * 1.7) * 0.22 + OX * Math.min(1, Math.max(0, (z - 11.5) / 5)) ** 1.5, 0, z, 0.95 - (i % 3) * 0.1, 0.05, 0.8, i % 2 ? K.stone : K.stoneDark, { shape: 'round' }));

  // --- The garden: gravel, pond, island, bridge ------------------------------------------------------------------------
  const inPond = (x: number, z: number, k = 1): boolean => ((x - OX + 1.5) / (6 * k)) ** 2 + ((z - 23.5) / (4.6 * k)) ** 2 < 1 || ((x - OX - 2.2) / (4.5 * k)) ** 2 + ((z - 28) / (4 * k)) ** 2 < 1;
  add(P(0, 0.006, 24.5, 19, 0.02, 24, K.gravel, G));
  for (const sx of [-1, 1]) add(P(sx * 5.6, 0, 12.4, 8.2, 0.14, 0.3, K.stoneDark), P(sx * 5.6, 0, 36.6, 8.2, 0.14, 0.3, K.stoneDark), P(sx * 9.6, 0, 24.5, 0.3, 0.14, 24.5, K.stoneDark));
  // Raked lines: long ones down the bed, broken where the pond is, and rings round the standing stones.
  for (let x = -8.8; x <= 8.8; x += 0.55) for (const [a, c] of [[12.9, 18.4], [32.6, 36.2]] as const) if (x < -0.7 || x > OX + 1 || a > 20) add(P(x, 0.027, (a + c) / 2, 0.07, 0.006, c - a, K.gravelDark, G));
  for (const s of [-1, 1]) for (let z = 18.9; z < 32.4; z += 0.55) { const x0 = s * 8.9; let x1 = x0; while (Math.abs(x1 - OX) > 0.5 && !inPond(x1, z, 1.12)) x1 -= s * 0.25; if (Math.abs(x0 - x1) > 0.6) add(P((x0 + x1) / 2, 0.027, z, Math.abs(x0 - x1), 0.006, 0.07, K.gravelDark, G)); }
  for (let z = 18.75; z < 32.6; z += 0.5) {
    let run: number | null = null;
    for (let x = -8; x <= 9.26; x += 0.25) {
      const wet = inPond(x, z) && x < 9.2;
      if (wet && run === null) run = x;
      if (!wet && run !== null) { add(P((run + x) / 2 - 0.125, 0.02, z, x - run, 0.12, 0.5, K.water, G)); run = null; }
    }
  }
  for (let i = 0; i < 9; i++) { const x = OX + rng.range(-5.5, 5.5), z = rng.range(20.5, 30.5); if (inPond(x, z, 0.8)) add(P(x, 0.141, z, rng.range(0.8, 1.8), 0.004, 0.06, K.waterLight, G)); }
  // Rim stones round the water, left open where the bridge and the planks land.
  for (const [cx, cz, rx, rz] of [[OX - 1.5, 23.5, 6, 4.6], [OX + 2.2, 28, 4.5, 4]] as const) {
    for (let t = 0; t < Math.PI * 2; t += 0.75 / Math.max(rx, rz)) {
      const x = cx + Math.cos(t) * (rx + 0.2), z = cz + Math.sin(t) * (rz + 0.2);
      if (inPond(x, z, 1.02) || (Math.abs(x - OX) < 1.3 && z < 20) || (Math.abs(x - OX - 0.6) < 1.2 && z > 31)) continue;
      const mossy = rng.next() < 0.3;
      add(P(x + rng.range(-0.08, 0.08), 0, z + rng.range(-0.08, 0.08), rng.range(0.55, 0.95), rng.range(0.22, 0.4), rng.range(0.55, 0.95), mossy ? K.moss : rng.next() < 0.5 ? K.stone : K.stoneDark, { shape: 'round' }));
    }
  }
  // The island: two shallow steps of mossy stone, the blossom tree, a lantern.
  const IX = OX, IZ = 25.3;
  add(drum(IX, 0, IZ, 4.6, 0.3, K.stoneDark), P(IX, 0.3, IZ, 4.3, 0.03, 4.3, K.moss, { shape: 'cyl', ghost: true }), drum(IX, 0.3, IZ, 2.2, 0.28, K.mossDark));
  add(P(IX, 0.5, IZ, 0.75, 3.1, 0.75, K.bark, { shape: 'cyl' }), P(IX, 0.5, IZ, 1.1, 0.5, 1.1, K.bark, { shape: 'cone', ghost: true }));
  for (const [dx, dy, dz, w, h, d] of [[0.9, 3.0, 0.2, 2.2, 0.3, 0.3], [-1, 3.3, -0.3, 2.4, 0.28, 0.28], [0.2, 3.4, 1.1, 0.28, 0.28, 2.4], [-0.1, 3.2, -1.2, 0.26, 0.26, 2.2], [1.9, 3.25, 0.2, 0.24, 1.1, 0.24], [-2.1, 3.5, -0.3, 0.22, 1.2, 0.22], [0.2, 3.6, 2.2, 0.2, 1, 0.2], [0, 3.6, 0, 0.5, 1.6, 0.5]] as const) add(P(IX + dx, dy, IZ + dz, w, h, d, K.bark, G));
  for (const [dx, dy, dz, s, c] of [[0, 5.0, 0, 3.6, K.blossom], [2.3, 4.3, 0.4, 2.6, K.blossomLight], [-2.4, 4.5, -0.4, 2.7, K.blossom], [0.3, 4.4, 2.5, 2.4, K.blossomDeep], [-0.2, 4.2, -2.4, 2.5, K.blossomLight], [1.6, 5.4, -1.5, 2.2, K.blossomDeep], [-1.6, 5.5, 1.5, 2.3, K.blossomLight], [3.6, 3.8, -0.6, 1.5, K.blossom], [-3.6, 4.0, 0.8, 1.4, K.blossomDeep], [1.2, 3.7, 3.6, 1.3, K.blossomLight], [3.1, 2.9, 1.6, 1.5, K.blossomLight], [-3.2, 3.0, -1.4, 1.6, K.blossom], [-2.9, 2.8, 2.2, 1.2, K.blossomDeep]] as const) {
    add(P(IX + dx, dy, IZ + dz, s, s * 0.72, s, c, { shape: 'sphere', ghost: true, detail: true }));
  }
  for (let i = 0; i < 46; i++) { const a = rng.range(0, 6.28), r = rng.range(0.8, 7.5), x = IX + Math.cos(a) * r, z = IZ + Math.sin(a) * r; add(P(x, r < 1.1 ? 0.585 : r < 2.2 ? 0.335 : inPond(x, z, 0.97) ? 0.142 : 0.03, z, 0.1, 0.008, 0.08, i % 3 ? K.blossomLight : K.blossom, G)); }
  add(toro(IX + 1.6, IZ - 0.7, 0.8, 0.3));
  // The red bridge from the gate side to the island: four steps up, a flat crown, four down.
  const BW = 1.9;
  for (let i = 0; i < 12; i++) {
    const k = i < 4 ? i + 1 : i < 8 ? 4 : 12 - i, z = 18.4 + i * 0.4 + 0.2, top = k * 0.22;
    add(P(OX, 0, z, BW, top, 0.4, i % 2 ? K.wood : K.woodDark), P(OX, top, z, BW - 0.3, 0.012, 0.34, K.hinoki, G));
    for (const s of [-1, 1]) add(P(OX + s * (BW / 2 - 0.05), top + 0.9, z, 0.1, 0.1, 0.42, K.red), P(OX + s * (BW / 2 - 0.05), top + 0.42, z, 0.06, 0.06, 0.42, K.red), P(OX + s * (BW / 2 + 0.01), 0, z, 0.06, top + 0.02, 0.4, K.redDark, G));
    if (i % 3 === 0 || i === 11) for (const s of [-1, 1]) add(P(OX + s * (BW / 2 - 0.05), top, z, 0.13, 1.1, 0.13, K.redDark, G), P(OX + s * (BW / 2 - 0.05), top + 1.1, z, 0.18, 0.08, 0.18, K.gold, G));
  }
  // Zigzag planks from the island to the far shore.
  for (const [x, z] of [[OX + 0.2, 28.5], [OX + 1.4, 30.2], [OX + 0.4, 31.9]] as const) add(P(x, 0, z, 1.3, 0.25, 2.2, K.wood), P(x, 0.25, z, 0.04, 0.008, 2.2, K.woodDark, G), P(x - 0.4, 0.25, z, 0.03, 0.008, 2.2, K.woodDark, G), P(x + 0.4, 0.25, z, 0.03, 0.008, 2.2, K.woodDark, G));
  // Koi, lily pads, one very large golden fish that lives under the bridge, and somebody's bath duck.
  for (let i = 0; i < 14; i++) {
    const x = OX + rng.range(-6, 6), z = rng.range(20, 31), alongX = rng.next() < 0.5, c = [K.koi, K.white, K.gold, K.koi][i % 4]!;
    if (!inPond(x, z, 0.8) || Math.hypot(x - IX, z - IZ) < 3 || Math.abs(x - OX) < 1.4) continue;
    add(P(x, 0.1, z, alongX ? 0.55 : 0.17, 0.06, alongX ? 0.17 : 0.55, c, { shape: 'round', ghost: true }), P(x + (alongX ? 0.32 : 0), 0.11, z + (alongX ? 0 : 0.32), alongX ? 0.14 : 0.24, 0.04, alongX ? 0.24 : 0.14, c, G), P(x - (alongX ? 0.08 : 0), 0.151, z - (alongX ? 0 : 0.08), 0.12, 0.012, 0.12, i % 2 ? K.white : K.lacquer, G));
  }
  add(P(OX - 3.2, 0.09, 21.4, 1.9, 0.08, 0.6, K.gold, { shape: 'round', ghost: true }), P(OX - 2.1, 0.1, 21.4, 0.4, 0.05, 0.8, K.gold, G), P(OX - 3.5, 0.171, 21.4, 0.5, 0.01, 0.4, K.white, G), P(OX - 3.95, 0.171, 21.25, 0.08, 0.012, 0.08, K.lacquer, G));
  for (const [x, z] of [[OX - 5, 24.5], [OX - 4.3, 25.3], [OX + 4.6, 26.4], [OX + 3.4, 29.6], [OX + 5.3, 29], [OX - 3.8, 22.6]] as const) add(P(x, 0.138, z, 0.6, 0.014, 0.6, K.leaf, { shape: 'cyl', ghost: true }), P(x + 0.1, 0.15, z + 0.05, 0.16, 0.12, 0.16, K.blossom, { shape: 'sphere', ghost: true }));
  add(P(OX + 4.2, 0.13, 23.2, 0.24, 0.16, 0.3, K.egg, { shape: 'round', ghost: true }), P(OX + 4.2, 0.26, 23.32, 0.16, 0.14, 0.16, K.egg, { shape: 'sphere', ghost: true }), P(OX + 4.2, 0.3, 23.42, 0.08, 0.04, 0.08, K.koi, G));
  // Standing stones in the gravel with rings raked round them, a water spout, lanterns, moss.
  for (const [x, z, s] of [[-6.5, 15.2, 1.3], [-5.4, 16, 0.7], [6.2, 14.6, 1], [7.3, 15.6, 0.6], [-6.8, 34.3, 0.9], [6.4, 34.2, 1.4], [5.2, 34.9, 0.7]] as const) {
    add(P(x, 0, z, 1.1 * s, 1.0 * s, 0.9 * s, s > 0.9 ? K.stoneDark : K.stone, { shape: 'round' }), P(x, 0.008, z, 2 * s + 0.6, 0.022, 2 * s + 0.6, K.gravel, { shape: 'cyl', ghost: true }), P(x, 0.009, z, 1.5 * s + 0.3, 0.026, 1.5 * s + 0.3, K.gravelDark, { shape: 'cyl', ghost: true }), P(x, 0.01, z, 1.5 * s + 0.16, 0.028, 1.5 * s + 0.16, K.gravel, { shape: 'cyl', ghost: true }));
    if (s > 0.9) add(P(x - 0.1, 0.9 * s, z, 0.7 * s, 0.14, 0.6 * s, K.moss, { shape: 'round', ghost: true }));
  }
  add(toro(-7.6, 19.4), toro(8.4, 32.6), toro(-7.2, 30.8, 0.8));
  // The spout: a bamboo pipe on a frame that tips into a stone bowl.
  add(P(7.6, 0, 18.4, 0.9, 0.4, 0.9, K.stoneDark, { shape: 'round' }), P(7.6, 0.4, 18.4, 0.6, 0.02, 0.6, K.waterLight, { shape: 'cyl', ghost: true }), P(8.3, 0, 18.4, 0.1, 1.1, 0.1, K.bambooDark), P(8.3, 0, 18.9, 0.1, 0.9, 0.1, K.bambooDark, G));
  add(P(8.0, 0.92, 18.4, 1.0, 0.12, 0.12, K.bamboo, { shape: 'round', ghost: true }), P(8.3, 0.8, 18.65, 0.08, 0.08, 0.6, K.bambooDark, G), P(7.56, 0.42, 18.4, 0.03, 0.5, 0.03, K.waterLight, G));
  // Straight ahead of the gate, where the shore is: three big stones with a notice stuck among them. The walk bends right to the bridge.
  add(P(-0.35, 0, 18.7, 1.3, 1.1, 1.1, K.stoneDark, { shape: 'round' }), P(0.55, 0, 19, 0.9, 0.7, 0.9, K.stone, { shape: 'round' }), P(-1.3, 0, 19.1, 0.9, 0.6, 0.8, K.stone, { shape: 'round' }), P(-0.4, 1.06, 18.7, 0.8, 0.12, 0.7, K.moss, { shape: 'round', ghost: true }));
  add(P(-0.3, 1.1, 18.5, 0.1, 0.9, 0.1, K.woodDeep, G), board(signLines('sign.f07.koi_bite'), 0.13, -0.3, 1.6, 18.44, 2, K.lacquer, K.hinoki, false));

  // --- The counter (right) ---------------------------------------------------------------------------------------------
  const DY = 0.15;
  add(P(24, 0, 22, 22, DY, 22.6, K.wood), P(12.98, 0, 22, 0.06, DY + 0.01, 22.6, K.woodDeep, G));
  for (let z = 11.4; z < 33.2; z += 1.1) add(P(22, DY, z, 17.9, 0.006, 0.03, K.woodDark, G));
  // Counter: the long run and two returns, a thick pale top, slats down the front, a foot rail.
  const CX = 23.05;
  add(P(CX, DY, 22, 0.8, 0.95, 18, K.wood), P(CX, DY + 0.95, 22, 1.14, 0.09, 18.4, K.hinoki), P(CX - 0.42, DY + 0.86, 22, 0.05, 0.08, 18, K.woodDeep, G), P(CX - 0.48, DY + 0.28, 22, 0.06, 0.06, 18, K.gold, G));
  for (let z = 13.3; z < 31; z += 0.6) add(P(CX - 0.41, DY + 0.06, z, 0.04, 0.8, 0.12, K.woodDark, G));
  for (const z of [13.2, 30.8]) add(P(26, DY, z, 5.1, 0.95, 0.8, K.wood), P(26.1, DY + 0.95, z, 5.4, 0.09, 1.1, K.hinoki));
  // Stools along the customer side.
  const stools: number[] = [];
  for (let z = 14.2; z < 30.2; z += 1.42) {
    stools.push(z);
    add(P(21.85, DY, z, 0.4, 0.04, 0.4, K.lacquer, { shape: 'cyl', ghost: true }), P(21.85, DY, z, 0.1, 0.56, 0.1, K.lacquer, { shape: 'cyl' }), P(21.85, DY + 0.56, z, 0.44, 0.07, 0.44, K.woodDeep, { shape: 'cyl' }), P(21.85, DY + 0.63, z, 0.42, 0.05, 0.42, stools.length % 2 ? K.red : K.indigo, { shape: 'cyl', ghost: true }));
    add(setting(CX - 0.22, z, DY + 1.04, 3, stools.length));
  }
  // The fish cases on the chef's side: fillets on ice under a glass top.
  for (const zc of [17, 26.6]) {
    add(P(CX + 0.28, DY + 1.04, zc, 0.46, 0.08, 3.2, K.ice, G), P(CX + 0.28, DY + 1.4, zc, 0.52, 0.03, 3.3, BK.glass, G), P(CX + 0.03, DY + 1.04, zc, 0.03, 0.36, 3.3, BK.glass, G));
    for (const e of [-1.63, 1.63]) add(P(CX + 0.28, DY + 1.04, zc + e, 0.5, 0.38, 0.03, K.woodDeep, G));
    for (let i = 0; i < 9; i++) add(P(CX + 0.28, DY + 1.12, zc - 1.36 + i * 0.34, 0.36, 0.09, 0.22, [K.salmon, K.tuna, K.white, K.egg, K.koi, K.tuna, K.salmon, 0xb9c8d6, K.blossomDeep][i]!, { shape: 'round', ghost: true }), P(CX + 0.28, DY + 1.12, zc - 1.19 + i * 0.34, 0.3, 0.1, 0.02, K.leaf, G));
  }
  // The chef's board: a whole fish, a knife, a tub of rice, the wasabi.
  add(P(CX + 0.2, DY + 1.04, 21.8, 0.6, 0.04, 1.3, K.hinoki, G), P(CX + 0.2, DY + 1.08, 21.9, 0.26, 0.16, 0.95, 0x7f9fb8, { shape: 'round', ghost: true }), P(CX + 0.2, DY + 1.1, 22.46, 0.05, 0.22, 0.2, 0x5f7f98, G), P(CX + 0.26, DY + 1.2, 21.52, 0.04, 0.04, 0.04, K.lacquer, G));
  add(P(CX + 0.36, DY + 1.08, 21.2, 0.06, 0.012, 0.36, BK.steelLight, G), P(CX + 0.36, DY + 1.08, 20.96, 0.05, 0.03, 0.14, K.lacquer, G), P(CX + 0.15, DY + 1.04, 23.2, 0.5, 0.26, 0.5, K.wood, { shape: 'cyl', ghost: true }), P(CX + 0.15, DY + 1.3, 23.2, 0.44, 0.03, 0.44, K.rice, { shape: 'cyl', ghost: true }), P(CX + 0.3, DY + 1.04, 20.5, 0.14, 0.08, 0.14, K.leaf, { shape: 'dome', ghost: true }));
  // A little wooden boat of sashimi at the far end of the counter, and a waving cat by the till.
  add(P(CX, DY + 1.04, 29.4, 0.5, 0.14, 1.3, K.woodDark, { shape: 'round', ghost: true }), P(CX, DY + 1.16, 30.05, 0.3, 0.22, 0.2, K.woodDark, { shape: 'prismX', ghost: true }), P(CX, DY + 1.17, 29.3, 0.36, 0.05, 0.9, K.ice, G));
  for (let i = 0; i < 4; i++) add(P(CX, DY + 1.22, 28.95 + i * 0.24, 0.3, 0.06, 0.16, [K.tuna, K.salmon, K.white, K.egg][i]!, { shape: 'round', ghost: true }));
  add(P(CX, DY + 1.04, 13.6, 0.26, 0.26, 0.22, K.white, { shape: 'round', ghost: true }), P(CX, DY + 1.26, 13.6, 0.24, 0.22, 0.22, K.white, { shape: 'sphere', ghost: true }), P(CX - 0.14, DY + 1.3, 13.6, 0.07, 0.2, 0.07, K.white, G), P(CX, DY + 1.25, 13.49, 0.2, 0.03, 0.02, K.red, G), P(CX, DY + 1.2, 13.48, 0.06, 0.06, 0.03, K.gold, LIT));
  // The wall behind the chef (the kitchen is through the curtained door): a work bench, shelves of bottles, menu boards.
  const KX = 31;
  add(wall('z', KX, 10.7, 33.3, DY, 3.5, 0.2, K.plaster, [{ from: 21.1, to: 22.9, top: 2.15 }]), P(KX, DY + 3.5, 22, 0.3, 0.16, 22.6, K.woodDeep, G), P(KX - 0.12, DY, 15.9, 0.06, 1.0, 10.2, K.woodDark, G), P(KX - 0.12, DY, 28.1, 0.06, 1.0, 10.2, K.woodDark, G));
  for (const z of [10.8, 21, 23, 33.2]) add(P(KX, DY, z, 0.3, 3.5, 0.24, K.woodDeep, G));
  for (let i = 0; i < 3; i++) add(P(KX - 0.14, DY + 1.45 - (i % 2) * 0.05, 21.45 + i * 0.55, 0.03, 0.72 + (i % 2) * 0.05, 0.5, K.indigo, G));
  add(P(KX - 0.14, DY + 2.13, 22, 0.05, 0.06, 1.8, K.woodDeep, G));
  for (const [z0, z1] of [[13.9, 20.6], [23.4, 30.1]] as const) {
    const zc = (z0 + z1) / 2, len = z1 - z0;
    add(P(KX - 0.48, DY, zc, 0.7, 0.9, len, K.woodDark), P(KX - 0.5, DY + 0.9, zc, 0.78, 0.05, len + 0.1, BK.steelLight, G));
    for (const y of [1.75, 2.3]) {
      add(P(KX - 0.3, DY + y, zc, 0.36, 0.05, len, K.woodDeep, G));
      for (let z = z0 + 0.25; z < z1 - 0.1; z += 0.34) { const hgt = rng.range(0.22, 0.42); add(P(KX - 0.3, DY + y + 0.05, z, 0.13, hgt, 0.13, rng.pick([K.tea, K.white, K.indigoLight, K.redDark, 0x5a7d4a, K.gold, K.blossom]), { shape: 'cyl', ghost: true }), P(KX - 0.3, DY + y + 0.05 + hgt, z, 0.06, 0.08, 0.06, K.lacquer, { shape: 'cyl', ghost: true })); }
    }
  }
  add(P(KX - 0.5, DY + 0.95, 15, 0.5, 0.36, 0.5, K.white, { shape: 'round', ghost: true }), P(KX - 0.5, DY + 1.31, 15, 0.14, 0.05, 0.14, K.lacquer, G), P(KX - 0.5, DY + 0.95, 18.6, 0.56, 0.03, 1.0, BK.steelDark, G), P(KX - 0.24, DY + 1.0, 18.6, 0.05, 0.3, 0.05, BK.steelLight, G));
  add(P(KX - 0.5, DY + 0.95, 25, 0.4, 0.4, 0.36, K.red, { shape: 'sphere', ghost: true }), P(KX - 0.69, DY + 1.1, 25, 0.03, 0.16, 0.22, K.white, G), P(KX - 0.71, DY + 1.16, 24.94, 0.02, 0.04, 0.04, K.lacquer, G));
  for (let i = 0; i < 5; i++) add(P(KX - 0.28, DY + 1.1, 27.4 + i * 0.16, 0.02, 0.36, 0.05, BK.steelLight, G), P(KX - 0.28, DY + 0.98, 27.4 + i * 0.16, 0.03, 0.12, 0.05, K.lacquer, G));
  add(board(signLines('sign.f07.today_fish'), 0.16, KX - 0.11, DY + 2.85, 16.6, 3, K.lacquer, K.hinoki, false), board(signLines('sign.f07.also_fish'), 0.16, KX - 0.11, DY + 2.85, 25.2, 3, K.lacquer, K.hinoki, false), board(signLines('sign.f07.not_fish'), 0.13, KX - 0.11, DY + 2.78, 29.1, 3, K.redDark, K.paper, false));
  // Roof over the stools and the counter: posts, eave, a tiled pitch, lanterns under the eave.
  for (const z of [11.2, 17, 22.8, 28.6, 32.8]) add(P(20.2, DY, z, 0.28, 3.35, 0.28, K.woodDeep), P(20.2, DY, z, 0.4, 0.12, 0.4, K.stone, G));
  add(P(20.2, DY + 3.35, 22, 0.34, 0.26, 22.6, K.woodDeep, G), P(25.6, DY + 3.3, 22, 11.1, 0.1, 22.8, K.woodDark, G), P(22.9, 3.62, 22, 6.4, 1.2, 23.2, K.roof, { shape: 'prismZ', ghost: true }), P(22.9, 4.78, 22, 0.3, 0.14, 23.4, K.roofDark, G));
  for (let z = 11; z < 33.5; z += 0.9) add(P(22.9, 3.6, z, 6.5, 0.07, 0.1, K.roofDark, G));
  for (const z of [10.5, 33.5]) add(P(22.9, 4.7, z, 0.5, 0.4, 0.2, K.gold, G));
  for (let z = 12.6, i = 0; z < 32; z += 1.9, i++) add(lantern(20.35, 2.62, z, i % 3 === 1 ? K.lantern : K.lanternRed, 0.42, 3.5));
  for (const z of [15.5, 22, 28.5]) add(lantern(26.4, 2.55, z, K.lantern, 0.6, 3.4));
  // Chef Ibuki, and the people eating.
  spawns.push({ kind: 'human', variant: 3, color: K.indigo, x: 24.35, z: 22, y: DY, pose: 'talk', yaw: -Math.PI / 2 });
  const eaters: [number, FloorSpawn['kind'], number, number][] = [[1, 'human', 4, 0x7a5ec6], [2, 'alien', 0, 0x8fd66a], [5, 'human', 6, 0x3f6f8f], [6, 'wizard', 1, 0x5a4a8a], [9, 'alien', 2, 0xf2a0c0], [10, 'human', 8, 0xd98a3a]];
  for (const [i, kind, variant, color] of eaters) spawns.push({ kind, variant, color, x: 21.85, z: stools[i]!, y: DY + 0.19, pose: 'sit', yaw: Math.PI / 2 });
  pickups.push({ kind: 'health', x: 24.6, z: 28.6, y: DY });

  // --- The kitchen, a galley behind the wall -----------------------------------------------------------------------------
  add(P(33, DY, 22, 3.9, 0.008, 22.4, 0xc9c4b8, G));
  for (let z = 11.5; z < 33; z += 1) add(P(33, DY + 0.004, z, 3.9, 0.008, 0.03, K.stone, G));
  add(P(34.45, DY, 15.5, 0.8, 0.9, 8.6, BK.steel), P(34.45, DY + 0.9, 15.5, 0.86, 0.04, 8.7, BK.steelLight, G), P(34.3, DY + 2.2, 15.5, 1.1, 0.5, 8.6, BK.steelDark, G), P(34.3, DY + 2.7, 15.5, 0.6, H - 2.9, 0.6, BK.steel, G));
  for (const [z, c, s] of [[12.4, K.lacquer, 0.5], [13.6, BK.steelLight, 0.6], [15, K.lacquer, 0.7], [16.6, BK.copper, 0.5], [18.2, BK.steelLight, 0.56]] as const) add(P(34.4, DY + 0.94, z, s, s * 0.6, s, c, { shape: 'cyl', ghost: true }), P(34.4, DY + 0.94 + s * 0.6, z, s * 0.9, 0.03, s * 0.9, c === K.lacquer ? K.rice : 0xd8a860, { shape: 'cyl', ghost: true }), P(34.4, DY + 0.92, z, s + 0.1, 0.02, s + 0.1, K.ember, { shape: 'cyl', ghost: true, glow: true }));
  add(P(34.4, DY + 0.94, 19.4, 0.8, 0.2, 0.8, K.lacquer, { shape: 'dome', ghost: true }), P(34.4, DY + 1.15, 19.4, 0.3, 0.3, 0.3, K.ember, { shape: 'cone', ghost: true, glow: true }));
  add(P(34.4, DY, 25.2, 0.9, 2.1, 1.6, BK.steelLight), P(33.94, DY + 0.2, 25.2, 0.02, 1.8, 0.03, BK.steelDark, G), P(33.93, DY + 1.1, 24.9, 0.04, 0.4, 0.04, BK.steelDark, G), P(33.93, DY + 1.1, 25.5, 0.04, 0.4, 0.04, BK.steelDark, G));
  add(P(34.3, DY, 28.6, 1.0, 0.9, 3.4, K.woodDark), P(34.3, DY + 0.9, 28.6, 1.06, 0.05, 3.5, K.hinoki, G));
  for (let i = 0; i < 6; i++) add(P(34.3, DY + 0.95, 27.2 + i * 0.5, 0.36, 0.03 + (i % 3) * 0.03, 0.36, K.white, { shape: 'cyl', ghost: true }));
  for (const [x, z, y] of [[31.8, 31.6, 0], [32.5, 32.2, 0], [31.9, 32.4, 0], [32.2, 32, 0.42]] as const) add(P(x, DY + y, z, 0.8, 0.42, 0.6, K.paper, { shape: 'round', ghost: y > 0 }), P(x, DY + y + 0.15, z - 0.305, 0.3, 0.14, 0.01, K.red, G));
  // A tank of tomorrow's specials against the far end, glowing.
  add(P(33.9, DY, 32.6, 1.9, 0.8, 0.9, K.woodDeep), P(33.9, DY + 0.8, 32.6, 1.8, 1.0, 0.8, 0x3fb0b8, { glow: true }), P(33.9, DY + 1.8, 32.6, 1.9, 0.08, 0.9, K.woodDeep, G));
  for (const [dx, dy, c] of [[-0.5, 1.1, K.koi], [0.2, 1.4, K.white], [0.6, 1.05, K.egg], [-0.2, 1.55, K.tuna]] as const) add(P(33.9 + dx, DY + dy, 32.19, 0.3, 0.12, 0.012, c, G), P(33.9 + dx - 0.19, DY + dy - 0.02, 32.19, 0.1, 0.16, 0.012, c, G));
  add(P(31.6, DY, 12, 0.5, 0.4, 0.5, 0x4f8fd0, { shape: 'cyl' }), P(31.75, DY + 0.3, 12.1, 0.04, 1.1, 0.04, K.wood, G), board(signLines('sign.f07.wash_hands'), 0.1, KX + 0.11, DY + 1.7, 14.5, 1, K.lacquer, K.white, false));
  spawns.push({ kind: 'human', variant: 6, color: K.white, x: 33.2, z: 16.2, y: DY, pose: 'idle', yaw: Math.PI / 2 });
  pickups.push({ kind: 'item', id: 'turbo', x: 32.6, z: 29.4, y: DY });

  // --- The tatami rooms (left) -------------------------------------------------------------------------------------------
  const TY = 0.4, SX = -16;
  add(P(-24.5, 0, 26, 21, TY, 30, K.woodDark), P(-15, TY, 26, 1.9, 0.01, 29.9, K.wood, G), P(-13.98, 0.02, 26, 0.05, TY, 30, K.woodDeep, G));
  for (let z = 11.5; z < 41; z += 0.9) add(P(-15, TY + 0.006, z, 1.9, 0.008, 0.03, K.woodDark, G));
  const doors: [number, number][] = [[15, 17.2], [24.9, 27.1], [34.9, 37.1]];
  add(wall('z', SX, 11, 41, TY, 2.5, 0.1, K.paper, doors.map(([from, to]) => ({ from, to, top: 2.1 }))), P(SX, TY + 2.5, 26, 0.22, 0.2, 30.2, K.woodDeep, G));
  let from = 11;
  for (const [a, c] of [...doors, [41, 41] as [number, number]]) {
    const len = a - from, mid = (from + a) / 2;
    add(P(SX, TY, mid, 0.16, 0.5, len, K.wood, G));
    for (const y of [0.5, 1.1, 1.7, 2.3]) add(P(SX, TY + y, mid, 0.15, 0.045, len, K.woodDeep, G));
    for (let k = 0, n = Math.round(len / 0.6); k <= n; k++) add(P(SX, TY + 0.5, from + (len * k) / n, 0.15, 2, 0.045, K.woodDeep, G));
    add(P(SX, TY, from, 0.2, 2.5, 0.14, K.woodDeep, G), P(SX, TY, a, 0.2, 2.5, 0.14, K.woodDeep, G));
    // A stone step up to each door, and a pair of somebody's sandals left on it.
    if (c > a) add(P(-13.5, 0, (a + c) / 2, 0.9, 0.2, 1.7, K.stone, { shape: 'round' }), P(-13.5, 0.2, (a + c) / 2 - 0.3, 0.26, 0.04, 0.1, K.red, G), P(-13.5, 0.2, (a + c) / 2 - 0.1, 0.26, 0.04, 0.1, K.red, G));
    from = c;
  }
  // End walls and the two painted dividers between the rooms.
  for (const z of [11.08, 40.92]) add(P(-25.5, TY, z, 19, 2.5, 0.16, K.plaster), P(-25.5, TY + 2.5, z, 19.2, 0.2, 0.22, K.woodDeep, G), P(-25.5, TY, z, 19, 0.5, 0.2, K.wood, G));
  const WAVE = ['....................', '......##............', '....##..#.....##....', '...#.....#..##..#...', '..#.......##.....#..', '##.................#', '....................'];
  const HILL = ['.........oo.........', '........oooo........', '........oooo........', '.........oo.........', '....#..........#....', '...###...##...###...', '..#####.####.#####..', '.##################.'];
  for (const [z, art, c] of [[21, WAVE, K.indigoLight], [31, HILL, K.mossDark]] as const) {
    add(P(-25.5, TY, z, 19, 2.5, 0.14, K.paper), P(-25.5, TY + 2.5, z, 19.2, 0.2, 0.22, K.woodDeep, G), P(-25.5, TY, z, 19.02, 0.1, 0.18, K.lacquer, G));
    for (let x = -34.9; x <= -16; x += 2.36) add(P(x, TY, z, 0.07, 2.5, 0.18, K.lacquer, G));
    for (const f of [1, -1]) for (const xc of [-30.2, -25.5, -20.8]) add(place(pix(art, 0.2, { '#': c, o: K.red }, G, 0.012), xc, z + f * 0.076, f > 0 ? 0 : 2, TY + 0.7));
  }
  add(P(-34.9, TY, 26, 0.12, 2.5, 29.8, K.plaster, G), P(-34.86, TY + 2.5, 26, 0.2, 0.2, 29.8, K.woodDeep, G));
  for (let z = 12.5; z < 41; z += 3) add(P(-25.5, TY + 2.72, z, 19.4, 0.22, 0.2, K.woodDeep, G));
  add(board(signLines('sign.f07.shoes_off'), 0.12, -13.95, 1.5, 20.9, 1, K.lacquer, K.hinoki, false), P(-14, 0, 20.9, 0.1, 1.5, 0.1, K.woodDeep, G));

  /** One room: mats, an alcove with a scroll, a twisted tree in a pot, paper floor lamps. */
  const room = (z0: number, z1: number, scroll: readonly string[], pal: Readonly<Record<string, number>>): void => {
    const zc = (z0 + z1) / 2, d = z1 - z0 - 0.2;
    add(P(-25.45, TY, zc, 18.8, 0.02, d, K.tatami, G));
    for (let x = -34.8, i = 0; x < -16.2; x += 1.88, i++) {
      add(P(x, TY + 0.014, zc, 0.07, 0.012, d, K.heri, G));
      if (i % 2) add(P(x + 0.94, TY + 0.012, zc, 1.8, 0.012, d - 0.1, K.tatamiAlt, G));
      add(P(x + 0.94, TY + 0.016, zc + (i % 2 ? d / 6 : -d / 6), 1.88, 0.012, 0.07, K.heri, G));
    }
    add(P(-34.2, TY, zc, 1.2, 0.14, 3.4, K.woodDeep), P(-34.83, TY + 0.6, zc, 0.03, 1.85, 1.3, K.white, G), P(-34.82, TY + 2.42, zc, 0.06, 0.06, 1.44, K.woodDeep, G), P(-34.82, TY + 0.57, zc, 0.06, 0.06, 1.44, K.woodDeep, G));
    add(place(pix(scroll, 0.13, pal, G, 0.012), -34.8, zc, 1, TY + 0.95));
    add(P(-34.1, TY + 0.14, zc + 1.2, 0.5, 0.2, 0.36, K.indigo, G), P(-34.1, TY + 0.34, zc + 1.2, 0.1, 0.4, 0.1, K.bark, G), P(-34.0, TY + 0.66, zc + 1.2, 0.56, 0.28, 0.46, K.mossDark, { shape: 'round', ghost: true }), P(-34.2, TY + 0.86, zc + 1.12, 0.4, 0.22, 0.34, K.moss, { shape: 'round', ghost: true }));
    add(P(-34.1, TY + 0.14, zc - 1.2, 0.3, 0.44, 0.3, 0x6c8fa8, { shape: 'cyl', ghost: true }), P(-34.1, TY + 0.56, zc - 1.2, 0.04, 0.6, 0.04, K.bambooDark, G), P(-34.1, TY + 1.1, zc - 1.2, 0.2, 0.2, 0.2, K.blossom, { shape: 'sphere', ghost: true }));
    for (const [x, z] of [[-33.6, z0 + 0.9], [-17.2, z1 - 0.9]] as const) add(P(x, TY, z, 0.4, 0.3, 0.4, K.lacquer, G), P(x, TY + 0.3, z, 0.36, 0.7, 0.36, K.paperLit, { ghost: true, glow: true }), P(x, TY + 1.0, z, 0.42, 0.05, 0.42, K.lacquer, G), P(x, TY, z, 0.12, 1, 0.12, K.lacquer));
  };
  /** Somebody sitting on a cushion at (x, z), legs under the table. */
  const sitter = (x: number, z: number, yaw: number, kind: FloorSpawn['kind'], variant: number, color: number, y0 = TY): void => { spawns.push({ kind, variant, color, x, z, y: y0 - 0.4, pose: 'sit', yaw }); };

  // Room one, "Pine": tea. A sunken hearth with a kettle on a hook, one table, a pickup of tea leaves.
  const PINE = ['...##...', '..####..', '.######.', '..####..', '.######.', '########', '...bb...', '...bb...', '...bb...', '..bbbb..'];
  room(11.16, 20.93, PINE, { '#': K.mossDark, b: K.bark });
  add(P(-22, TY, 16, 1.5, 0.12, 1.5, K.woodDeep), P(-22, TY + 0.1, 16, 1.2, 0.03, 1.2, 0x8a857c, G), P(-22, TY + 0.12, 16, 0.4, 0.06, 0.4, K.ember, { shape: 'cyl', ghost: true, glow: true }), P(-22, TY + 0.5, 16, 0.42, 0.34, 0.42, K.lacquer, { shape: 'sphere', ghost: true }), P(-22, TY + 0.84, 16, 0.03, 1.9, 0.03, K.lacquer, G), P(-21.76, TY + 0.66, 16, 0.2, 0.05, 0.05, K.lacquer, G));
  for (const [dx, dz] of [[-1.25, 0], [1.25, 0], [0, 1.25], [0, -1.25]] as const) add(cushion(-22 + dx, 16 + dz, TY, K.indigo));
  add(table(-28.5, 16, 2.4, 1.1, TY, 4, [K.redDark, K.indigo]));
  add(P(-28.5, TY + 0.34, 16, 0.26, 0.18, 0.26, 0x6c4a3a, { shape: 'sphere', ghost: true }), P(-28.3, TY + 0.42, 16, 0.16, 0.04, 0.04, 0x6c4a3a, G));
  for (const dx of [-0.6, 0.5, 0.8]) add(P(-28.5 + dx, TY + 0.34, 16 + dx * 0.3, 0.1, 0.08, 0.1, K.tea, { shape: 'cyl', ghost: true }));
  sitter(-22, 14.75, 0, 'human', 4, 0x6a8f6a);
  pickups.push({ kind: 'item', id: 'leaf', x: -31.5, z: 13, y: TY });
  // A folding screen of gold leaf.
  for (let i = 0; i < 6; i++) add(P(-19 + (i % 2) * 0.16, TY, 18.4 + i * 0.36, 0.06, 1.7, 0.4, i % 2 ? K.gold : 0xd0a030), P(-19 + (i % 2) * 0.16, TY + 1.7, 18.4 + i * 0.36, 0.08, 0.04, 0.4, K.lacquer, G));

  // Room two, "Wave": a long table, a hot pot, a party of five.
  const CARP = ['...##...', '..#oo#..', '.#oooo#.', '.#o#oo#.', '.#oooo#.', '..#oo#..', '.#.##.#.', '#..##..#', '...##...', '..#..#..'];
  room(21.07, 30.93, CARP, { '#': K.lacquer, o: K.koi });
  add(table(-25, 26, 6.6, 1.3, TY, 10, [K.red, K.indigo, K.gold]));
  add(P(-25, TY + 0.34, 26, 0.7, 0.22, 0.7, K.lacquer, { shape: 'cyl', ghost: true }), P(-25, TY + 0.56, 26, 0.6, 0.03, 0.6, 0xd86a3a, { shape: 'cyl', ghost: true, glow: true }), P(-25, TY + 0.34, 26, 0.5, 0.05, 0.5, K.ember, { shape: 'cyl', ghost: true, glow: true }));
  for (let i = 0; i < 5; i++) add(setting(-27.64 + i * 1.32, 25.6, TY + 0.342, 0, i), setting(-27.64 + i * 1.32, 26.4, TY + 0.342, 2, i + 2));
  for (const dx of [-1.6, 1.7]) add(P(-25 + dx, TY + 0.34, 26, 0.1, 0.24, 0.1, K.white, { shape: 'cyl', ghost: true }), P(-25 + dx, TY + 0.58, 26, 0.05, 0.06, 0.05, K.white, { shape: 'cyl', ghost: true }));
  sitter(-27.64, 24.85, 0, 'alien', 1, 0x9a7ad8); sitter(-25, 24.85, 0, 'human', 7, 0x2a2a34); sitter(-23.68, 27.15, Math.PI, 'alien', 0, 0xf2c84b); sitter(-26.32, 27.15, Math.PI, 'human', 0, 0xd35250); sitter(-22.36, 24.85, 0, 'wizard', 2, 0x3f6f5f);
  // Casks along the back, and a big paper umbrella open in the corner.
  for (let i = 0; i < 3; i++) add(cask(-33.9, TY, 28.2 + i * 0.95, 1, [K.red, K.indigo, K.gold][i]!));
  add(cask(-33.9, TY + 0.9, 28.68, 1, K.mossDark), cask(-33.9, TY + 0.9, 29.62, 1, K.red));
  add(P(-17.6, TY, 22.4, 0.06, 1.9, 0.06, K.bambooDark), P(-17.6, TY + 1.7, 22.4, 2.2, 0.5, 2.2, K.red, { shape: 'cone', ghost: true }), P(-17.6, TY + 1.68, 22.4, 2.24, 0.04, 2.24, K.lacquer, { shape: 'cyl', ghost: true }));

  // Room three, "Moon": a board game that has been going on for a long time, a suit of armour that is only a stand.
  const MOONS = ['........', '..####..', '.######.', '.######.', '.######.', '..####..', '........', '#......#', '##....##', '########'];
  room(31.07, 40.84, MOONS, { '#': K.gold });
  add(lowTable(-22.5, 36, 1.2, 1.2, TY, K.hinoki), cushion(-22.5, 34.85, TY, K.indigo), cushion(-22.5, 37.15, TY, K.redDark));
  for (let i = 0; i < 6; i++) add(P(-22.5, TY + 0.342, 35.5 + i * 0.2, 1.04, 0.004, 0.012, K.lacquer, G), P(-23 + i * 0.2, TY + 0.342, 36, 0.012, 0.004, 1.04, K.lacquer, G));
  for (let i = 0; i < 22; i++) add(P(-23 + rng.int(0, 5) * 0.2, TY + 0.345, 35.5 + rng.int(0, 5) * 0.2, 0.13, 0.04, 0.13, i % 2 ? K.lacquer : K.white, { shape: 'cyl', ghost: true }));
  sitter(-22.5, 34.85, 0, 'wizard', 1, 0x4a5a9a); sitter(-22.5, 37.15, Math.PI, 'human', 9, 0x5f8f4f);
  add(table(-29.5, 36, 2.6, 1.1, TY, 4, [K.gold, K.indigo]), setting(-30, 36, TY + 0.342, 0, 1), setting(-29, 36, TY + 0.342, 2, 3));
  // The armour stand: a box for a chest, a helmet with a crest, nobody inside. Solid.
  add(P(-33.9, TY, 39.6, 0.7, 0.5, 0.6, K.lacquer), P(-33.9, TY + 0.5, 39.6, 0.66, 0.7, 0.4, K.redDark), P(-33.9, TY + 1.2, 39.6, 0.9, 0.16, 0.5, K.lacquer, G), P(-33.9, TY + 1.36, 39.6, 0.4, 0.36, 0.4, K.lacquer, { shape: 'sphere', ghost: true }), P(-33.9, TY + 1.62, 39.75, 0.6, 0.3, 0.03, K.gold, { shape: 'prismX', ghost: true }), P(-33.9, TY + 1.46, 39.81, 0.2, 0.08, 0.02, K.red, LIT));
  for (let i = 0; i < 4; i++) add(P(-33.9, TY + 0.56 + i * 0.16, 39.81, 0.6, 0.03, 0.012, K.gold, G));
  pickups.push({ kind: 'health', x: -18.6, z: 39.4, y: TY });
  // Somebody tidying the veranda.
  spawns.push({ kind: 'human', variant: 9, color: 0x8a6a4a, x: -15, z: 30, y: TY });

  // --- The back: tea terrace on stilts, cellar and cold room under it, the moon window -------------------------------------
  const MY = 3.2, MX0 = -12.4, MX1 = 14;
  add(P((MX0 + MX1) / 2, MY - 0.16, 46, MX1 - MX0, 0.16, 8, K.wood), P((MX0 + MX1) / 2, MY - 0.36, 42.15, MX1 - MX0, 0.2, 0.3, K.woodDeep, G), P((MX0 + MX1) / 2, MY, 46, MX1 - MX0 - 0.3, 0.008, 7.7, K.hinoki, G));
  for (let x = MX0 + 0.3; x < MX1; x += 1.1) add(P(x, MY + 0.004, 46, 0.03, 0.008, 7.7, K.woodDark, G));
  for (const x of [MX0 + 0.25, -6, 0.3, 6, MX1 - 0.25]) add(P(x, 0, 42.2, 0.36, MY - 0.16, 0.36, K.redDark), P(x, 0, 42.2, 0.5, 0.2, 0.5, K.stone, G), P(x, MY - 0.56, 42.2, 1.3, 0.2, 0.4, K.woodDeep, G));
  for (let x = MX0 + 2; x < MX1; x += 2.2) add(P(x, MY - 0.34, 46.1, 0.18, 0.18, 7.8, K.woodDeep, G));
  add(rail('x', 42.1, MX0, MX1, MY), rail('z', MX1 - 0.08, 42.1, 49.9, MY), rail('z', MX0 + 0.08, 42.1, 44.9, MY), rail('z', MX0 + 0.08, 47.1, 49.9, MY));
  add(steps(MX0 - 6, 46, 1, MY, 2.1));
  for (let x = MX0 + 3, i = 0; x < MX1; x += 4.2, i++) add(lantern(x, MY + 1.15, 42.1, i % 2 ? K.lantern : K.lanternRed, 0.4));
  // On the terrace: three low tables with a view, and a telescope pointed at the moon that is not there.
  for (const [x, n] of [[-7.5, 4], [0.5, 6], [8.5, 4]] as const) add(table(x, 45.6, n > 4 ? 3.2 : 2.2, 1.1, MY, n, [K.indigo, K.red, K.gold]), setting(x - 0.4, 45.6, MY + 0.342, 0, x > 0 ? 2 : 0), P(x + 0.5, MY + 0.34, 45.6, 0.2, 0.16, 0.2, 0x6c4a3a, { shape: 'sphere', ghost: true }));
  add(P(11.8, MY, 48.6, 0.08, 1.2, 0.08, BK.steelDark), P(11.5, MY, 48.9, 0.06, 1.1, 0.06, BK.steelDark, G), P(12.1, MY, 48.9, 0.06, 1.1, 0.06, BK.steelDark, G), P(11.8, MY + 1.2, 48.75, 0.2, 0.2, 0.9, BK.copper, { shape: 'round', ghost: true }), P(11.8, MY + 1.22, 49.2, 0.26, 0.26, 0.1, K.gold, G));
  sitter(-0.567, 44.55, 0, 'human', 1, 0x4a6fa8, MY); sitter(7.95, 46.65, Math.PI, 'alien', 2, 0x8fd6c0, MY);
  pickups.push({ kind: 'health', x: -10, z: 48.4, y: MY });
  // The moon window: a great pale disc on the far wall with a branch across it.
  add(P(1, 3.9, 49.84, 4.9, 4.9, 0.08, K.woodDeep, { shape: 'sphere', ghost: true }), P(1, 4.1, 49.8, 4.5, 4.5, 0.1, K.moon, { shape: 'sphere', ghost: true, glow: true }));
  for (const [dx, dy, w, h] of [[-1.2, 5.4, 2.6, 0.12], [0.6, 5.7, 1.6, 0.1], [-0.2, 5.46, 0.1, 0.5], [1.3, 5.76, 0.1, 0.4], [-1.9, 5.1, 0.1, 0.36]] as const) add(P(1 + dx, dy, 49.73, w, h, 0.03, K.bark, G));
  for (const [dx, dy] of [[-0.2, 5.95], [1.3, 6.15], [-1.9, 5.0], [0.2, 5.38], [-2.3, 5.5]] as const) add(P(1 + dx, dy, 49.72, 0.3, 0.22, 0.03, K.blossomDeep, { shape: 'sphere', ghost: true }));

  // Under the terrace, left: the cellar. Casks in a display stack, racks of bottles, sacks of rice.
  for (let row = 0; row < 3; row++) for (let i = 0; i < 6 - row; i++) add(cask(-11 + i * 0.95 + row * 0.475, row * 0.86, 49.25, 2, [K.red, K.indigo, K.mossDark, K.gold][(i + row) % 4]!));
  for (const x of [-3.6, -0.4]) {
    add(P(x, 0, 49.4, 2.8, 2.4, 0.5, K.woodDark));
    for (let lv = 0; lv < 4; lv++) for (let i = 0; i < 8; i++) add(P(x - 1.2 + i * 0.34, 0.2 + lv * 0.56, 49.12, 0.16, 0.16, 0.08, [K.mossDark, K.tea, K.indigo, 0x7d5a3a][(i + lv) % 4]!, { shape: 'sphere', ghost: true }));
    for (let lv = 0; lv < 5; lv++) add(P(x, 0.06 + lv * 0.56, 49.13, 2.8, 0.04, 0.06, K.woodDeep, G));
  }
  for (const [x, z, y] of [[2.6, 49, 0], [3.5, 49.1, 0], [3, 49, 0.42], [3.2, 48.2, 0]] as const) add(P(x, y, z, 0.9, 0.42, 0.7, K.paper, { shape: 'round' }), P(x, y + 0.14, z - 0.355, 0.36, 0.16, 0.01, K.indigo, G));
  add(P(-7, 0, 45.4, 1.6, 0.8, 1.0, K.wood), P(-7, 0.8, 45.4, 0.3, 0.5, 0.3, K.tea, { shape: 'cyl', ghost: true }), P(-6.5, 0.8, 45.3, 0.12, 0.1, 0.12, K.white, { shape: 'cyl', ghost: true }), P(-7.5, 0.8, 45.5, 0.4, 0.06, 0.3, K.hinoki, G));
  for (const x of [-9, -3, 3]) add(lantern(x, 2.2, 45.5, K.lantern, 0.4, MY - 0.2));
  pickups.push({ kind: 'item', id: 'brew', x: -2, z: 47.6 });
  // Under the terrace, right: the cold room, steel-clad, with a heavy door left open.
  const FX0 = 6.6, FX1 = 13.6, FZ = 43;
  add(wall('x', FZ, FX0, FX1, 0, MY - 0.16, 0.3, K.steel, [{ from: 9.2, to: 10.8, top: 2.2 }]), P(FX0, 0, 46.5, 0.3, MY - 0.16, 7.3, K.steel), P(FX1, 0, 46.5, 0.3, MY - 0.16, 7.3, K.steel));
  for (let x = FX0 + 0.9; x < FX1; x += 0.9) if (x < 9 || x > 11) add(P(x, 0, FZ - 0.16, 0.04, MY - 0.2, 0.02, BK.steelDark, G));
  add(P(11.15, 0, FZ - 0.9, 0.16, 2.2, 1.6, BK.steelLight), P(11.05, 1.0, FZ - 1.5, 0.06, 0.3, 0.06, BK.steelDark, G), board(signLines('sign.f07.fish_nap_room'), 0.14, 10, 2.36, FZ - 0.16, 2, K.ice, BK.ink, true));
  add(P(10.1, 0.002, 46.6, 6.7, 0.01, 6.6, 0xcfe4ee, G), P(10.1, MY - 0.24, 46.6, 5, 0.06, 0.3, K.ice, LIT), P(10.1, MY - 0.24, 48.6, 5, 0.06, 0.3, K.ice, LIT));
  // Inside: blocks of ice, three very large fish asleep on hooks, one in a nightcap.
  for (const [x, z, s] of [[7.4, 49, 1], [8.5, 49.2, 0.8], [7.3, 47.9, 0.7], [12.8, 49.1, 0.9], [7.5, 49, -0.8]] as const) add(P(x, s < 0 ? 1 : 0, z, Math.abs(s), Math.abs(s), Math.abs(s), K.ice, { ghost: s < 0 }));
  for (const [x, z, i] of [[8.2, 45.2, 0], [12.4, 45.6, 1], [12.4, 47.6, 2]] as const) {
    add(P(x, 2.0, z, 0.04, MY - 2.2, 0.04, BK.steelDark, G), P(x, 0.55, z, 0.55, 1.5, 0.7, [0x6f8fb0, 0x8898a8, 0x5f7fa0][i]!, { shape: 'round' }), P(x, 0.2, z, 0.1, 0.4, 0.7, [0x5f7f98, 0x78889a, 0x4f6f90][i]!, { shape: 'prismZ', ghost: true }), P(x - 0.2, 1.7, z - 0.36, 0.1, 0.1, 0.02, K.white, G), P(x, 0.9, z - 0.3, 0.3, 0.5, 0.2, K.white, { shape: 'round', ghost: true }));
    if (i === 0) add(P(x, 2.0, z, 0.5, 0.5, 0.5, K.red, { shape: 'cone', ghost: true }), P(x, 2.46, z, 0.14, 0.14, 0.14, K.white, { shape: 'sphere', ghost: true }));
  }
  pickups.push({ kind: 'weapon', wid: 'freeze', x: 10.4, z: 48.2 });
  // The corner behind the stairs: a gong on a frame, and potted bamboo.
  for (const s of [-1, 1]) add(P(-28 + s * 1.3, 0, 47.6, 0.22, 2.9, 0.22, K.red), P(-28 + s * 1.3, 0, 47.6, 0.4, 0.16, 0.8, K.lacquer, G));
  add(P(-28, 2.8, 47.6, 3.2, 0.2, 0.26, K.red, G), P(-28, 3.0, 47.6, 3.6, 0.1, 0.34, K.lacquer, G), P(-28, 0.7, 47.6, 1.9, 1.9, 0.12, K.gold, { shape: 'sphere' }), P(-28, 1.3, 47.52, 0.7, 0.7, 0.06, 0xc89a2a, { shape: 'sphere', ghost: true }), P(-28.5, 2.6, 47.6, 0.03, 0.22, 0.03, K.lacquer, G), P(-27.5, 2.6, 47.6, 0.03, 0.22, 0.03, K.lacquer, G));
  add(P(-26.2, 0, 46.9, 0.06, 1.1, 0.06, K.wood, G), P(-26.2, 1.0, 46.9, 0.24, 0.24, 0.24, K.redDark, { shape: 'sphere', ghost: true }));
  for (const [x, z] of [[-33.6, 48.8], [-32.4, 49.1], [-33.7, 43.2], [-22, 49]] as const) {
    add(P(x, 0, z, 0.8, 0.5, 0.8, K.indigo, { shape: 'cyl' }));
    for (let k = 0; k < 4; k++) { const h = 2.6 + k * 0.5; add(P(x - 0.2 + (k % 2) * 0.4, 0.5, z - 0.2 + (k >> 1) * 0.4, 0.1, h, 0.1, k % 2 ? K.bamboo : K.bambooDark, { shape: 'cyl', ghost: true }), P(x - 0.2 + (k % 2) * 0.4, h, z - 0.2 + (k >> 1) * 0.4, 0.9, 0.9, 0.9, K.leaf, { shape: 'sphere', ghost: true })); }
  }
  add(toro(-20.6, 43.4, 1.1), board(signLines('sign.f07.ring_once'), 0.11, -28, 3.2, 47.6, 2, K.lacquer, K.hinoki, false));

  // --- The bamboo grove and the shrine (far right) -----------------------------------------------------------------------
  add(P(24.9, 0.006, 42, 19.8, 0.02, 15.4, K.mossDark, G));
  const path: [number, number][] = [[15.2, 37.5], [17.5, 38.6], [20, 40.6], [22.6, 41.6], [25.2, 43.4], [27.6, 44.6], [29.2, 45.8]];
  path.forEach(([x, z], i) => add(P(x, 0, z, 1.2 - (i % 2) * 0.2, 0.06, 1.0, i % 2 ? K.stone : K.stoneDark, { shape: 'round' })));
  const nearPath = (x: number, z: number): boolean => path.some(([px, pz]) => Math.hypot(x - px, z - pz) < 1.7) || (x > 28 && z > 43 && z < 48.6) || (x > 31.5 && z > 42.5);
  for (let i = 0; i < 80; i++) {
    const x = rng.range(15.6, 34.3), z = rng.range(34.8, 49.4), h = rng.range(5, 7.6), c = rng.next() < 0.5 ? K.bamboo : K.bambooDark;
    if (nearPath(x, z) || (x < 16.8 && z < 39.5)) continue;
    add(P(x, 0, z, 0.17, h, 0.17, c, { shape: 'cyl', detail: true }), P(x + rng.range(-0.3, 0.3), h - 1.6, z + rng.range(-0.3, 0.3), rng.range(1.2, 1.9), rng.range(1.2, 2), rng.range(1.2, 1.9), rng.next() < 0.5 ? K.leaf : K.mossDark, { shape: 'sphere', ghost: true }));
    for (let y = 1.1; y < h - 1.8; y += 1.25) add(P(x, y, z, 0.2, 0.04, 0.2, K.bambooDark, { shape: 'cyl', ghost: true }));
  }
  // The shrine: stone step, a little house with a roof, a gate, a very pleased cat with a raised paw.
  add(P(31.6, 0, 46, 2.6, 0.3, 2.2, K.stoneDark), P(32, 0.3, 46, 1.4, 0.9, 1.2, K.wood), P(32, 1.2, 46, 2.0, 0.7, 1.8, K.redDark, { shape: 'prismZ', ghost: true }), P(32, 1.86, 46, 0.14, 0.12, 2, K.gold, G), P(31.29, 0.5, 46, 0.02, 0.6, 0.7, K.lacquer, G), P(31.27, 0.6, 46, 0.02, 0.3, 0.3, K.gold, LIT));
  add(P(30.9, 0.3, 46, 0.36, 0.03, 0.36, K.white, { shape: 'cyl', ghost: true }), P(30.9, 0.33, 46, 0.12, 0.05, 0.08, K.rice, G), P(30.9, 0.38, 46, 0.14, 0.03, 0.09, K.salmon, G));
  for (const s of [-1, 1]) add(P(29.6, 0, 46 + s * 1.0, 0.18, 2.3, 0.18, K.red), toro(30.6, 46 + s * 1.9, 0.75));
  add(P(29.6, 2.3, 46, 0.26, 0.18, 2.9, K.red, G), P(29.6, 2.48, 46, 0.3, 0.1, 3.2, K.lacquer, G), P(29.6, 1.9, 46, 0.14, 0.12, 2.2, K.red, G));
  add(P(33.2, 0, 43.6, 1.1, 1.2, 1.0, K.white, { shape: 'round' }), P(33.2, 1.1, 43.6, 1.0, 0.9, 0.9, K.white, { shape: 'sphere', ghost: true }), P(32.86, 1.85, 43.6, 0.3, 0.34, 0.3, K.white, { shape: 'cone', ghost: true }), P(33.54, 1.85, 43.6, 0.3, 0.34, 0.3, K.white, { shape: 'cone', ghost: true }));
  add(P(32.72, 1.1, 43.5, 0.26, 0.9, 0.26, K.white, { shape: 'round', ghost: true }), P(33.2, 1.02, 43.6, 1.02, 0.12, 0.92, K.red, { shape: 'cyl', ghost: true }), P(33.2, 0.84, 43.08, 0.2, 0.2, 0.1, K.gold, { shape: 'sphere', ghost: true, glow: true }), P(33.2, 0.3, 43.09, 0.5, 0.46, 0.04, K.gold, { shape: 'sphere', ghost: true }));
  for (const s of [-1, 1]) add(P(33.2 + s * 0.2, 1.56, 43.17, 0.1, 0.12, 0.03, K.lacquer, G), P(33.2 + s * 0.3, 1.38, 43.18, 0.22, 0.02, 0.02, K.lacquer, G));
  add(P(33.2, 1.44, 43.16, 0.1, 0.07, 0.03, K.blossomDeep, G), board(signLines('sign.f07.one_wish'), 0.1, 28.55, 0.9, 48.1, 3, K.lacquer, K.hinoki, false), P(28.6, 0, 48.1, 0.08, 0.9, 0.08, K.woodDeep));
  pickups.push({ kind: 'star', x: 33.4, z: 48.4 });
  spawns.push({ kind: 'wizard', variant: 0, color: 0x6a4a9a, x: 26.5, z: 44 });

  // --- Either side of the lobby ------------------------------------------------------------------------------------------
  // Left: somewhere to wait. Benches, a shelf for shoes, a drum, three machines that sell surprises in capsules.
  for (const x of [-12, -16.5, -21]) add(P(x, 0, 1.1, 3.6, 0.42, 0.9, K.woodDark), P(x, 0.42, 1.1, 3.7, 0.08, 1.0, K.wood), P(x - 0.9, 0.5, 1.1, 0.7, 0.08, 0.7, K.red, { shape: 'round', ghost: true }), P(x + 0.9, 0.5, 1.1, 0.7, 0.08, 0.7, K.indigo, { shape: 'round', ghost: true }));
  spawns.push({ kind: 'human', variant: 2, color: 0x3a4a6a, x: -15.6, z: 1.25, y: 0.05, pose: 'sit', yaw: 0 }, { kind: 'human', variant: 5, color: 0xf0a040, x: -18, z: 5 });
  add(P(-26.2, 0, 0.75, 3.4, 1.6, 0.5, K.woodDark));
  for (let lv = 0; lv < 4; lv++) { add(P(-26.2, 0.05 + lv * 0.4, 1.01, 3.4, 0.04, 0.04, K.woodDeep, G)); for (let i = 0; i < 6; i++) if ((i + lv) % 3) add(P(-27.6 + i * 0.56, 0.1 + lv * 0.4, 0.98, 0.3, 0.1, 0.08, [K.red, K.lacquer, K.indigo, K.white][(i * 3 + lv) % 4]!, { shape: 'round', ghost: true })); }
  add(P(-31.5, 0, 2, 1.5, 0.9, 1.2, K.woodDeep), P(-31.5, 0.9, 2, 1.7, 1.5, 1.3, K.redDark, { shape: 'round' }), P(-31.5, 1.1, 2.66, 1.2, 1.1, 0.03, K.paper, { shape: 'sphere', ghost: true }), P(-31.5, 1.48, 2.68, 0.36, 0.36, 0.02, K.lacquer, { shape: 'sphere', ghost: true }), P(-30.5, 0.9, 2.5, 0.04, 0.04, 0.6, K.hinoki, G));
  for (let i = 0; i < 3; i++) {
    const x = -32.6 + i * 1.0;
    add(P(x, 0, 7.2, 0.8, 0.9, 0.7, [K.red, K.indigoLight, K.gold][i]!), P(x, 0.9, 7.2, 0.7, 0.7, 0.6, BK.glass, { shape: 'round' }), P(x, 1.6, 7.2, 0.8, 0.1, 0.7, K.lacquer, G), P(x, 0.3, 6.84, 0.2, 0.2, 0.03, K.lacquer, G), P(x, 0.62, 6.84, 0.14, 0.14, 0.03, K.white, { shape: 'sphere', ghost: true }));
    for (let k = 0; k < 5; k++) add(P(x - 0.2 + (k % 3) * 0.2, 1.0 + Math.floor(k / 3) * 0.22, 6.9, 0.16, 0.16, 0.06, [K.blossom, K.egg, K.tea, K.koi, K.waterLight][(k + i) % 5]!, { shape: 'sphere', ghost: true }));
  }
  // A wall of wishes on wooden tags, and carp streamers on a pole.
  for (let i = 0; i < 40; i++) add(P(-34.72, 1.5 + Math.floor(i / 10) * 0.42, 3.4 + (i % 10) * 0.36 + (Math.floor(i / 10) % 2) * 0.1, 0.03, 0.3, 0.26, i % 7 === 3 ? K.red : K.hinoki, G));
  add(P(-34.72, 3.2, 5.1, 0.05, 0.08, 4, K.red, G), P(-8.4, 0, 8.7, 0.12, 5.2, 0.12, K.woodDeep), P(-8.4, 5.2, 8.7, 0.2, 0.2, 0.2, K.gold, { shape: 'sphere', ghost: true }));
  for (let i = 0; i < 3; i++) add(P(-9.4, 4.5 - i * 0.75, 8.7, 1.8, 0.4, 0.3, [K.lacquer, K.red, K.indigoLight][i]!, { shape: 'round', ghost: true }), P(-8.75, 4.62 - i * 0.75, 8.54, 0.12, 0.12, 0.02, K.white, G), P(-10.45, 4.45 - i * 0.75, 8.7, 0.4, 0.5, 0.06, [K.lacquer, K.red, K.indigoLight][i]!, { shape: 'prismZ', ghost: true }));
  // Right: the cask wall, the tea cart, and the employee of the month.
  for (let row = 0; row < 3; row++) for (let i = 0; i < 9 - row; i++) add(cask(22.2 + i * 0.95 + row * 0.475, row * 0.86, 0.9, 0, [K.indigo, K.red, K.gold, K.mossDark][(i * 2 + row) % 4]!));
  add(P(33.4, 0, 5.4, 1.2, 0.9, 2.4, K.wood), P(33.4, 0.9, 5.4, 1.3, 0.05, 2.5, K.hinoki, G), P(33.4, 0.95, 4.8, 0.36, 0.3, 0.36, 0x6c4a3a, { shape: 'sphere', ghost: true }), P(33.4, 2.3, 5.4, 1.7, 0.1, 2.9, K.indigo, G), P(32.82, 0.9, 4.25, 0.06, 1.4, 0.06, K.woodDeep, G), P(32.82, 0.9, 6.55, 0.06, 1.4, 0.06, K.woodDeep, G));
  for (let i = 0; i < 4; i++) add(P(33.3, 0.95, 5.5 + i * 0.24, 0.1, 0.08, 0.1, K.tea, { shape: 'cyl', ghost: true }));
  spawns.push({ kind: 'human', variant: 4, color: 0x9a4a6a, x: 32.2, z: 5.4, pose: 'wave', yaw: -Math.PI / 2 });
  // The tuna on the wall, in a party hat.
  add(P(14, 3.9, 0.3, 5.4, 2.2, 0.16, K.woodDeep, G), P(14, 4.3, 0.55, 3.6, 1.3, 0.5, 0x5f7fa8, { shape: 'round', ghost: true }), P(14, 4.3, 0.6, 3.2, 0.5, 0.46, 0xc8d4dc, { shape: 'round', ghost: true }), P(11.8, 4.35, 0.5, 0.8, 1.3, 0.12, 0x4f6f98, { shape: 'prismZ', ghost: true }));
  add(P(15.3, 5.0, 0.82, 0.22, 0.22, 0.04, K.white, { shape: 'sphere', ghost: true }), P(15.33, 5.06, 0.84, 0.1, 0.1, 0.03, K.lacquer, { shape: 'sphere', ghost: true }), P(15.2, 5.55, 0.56, 0.5, 0.7, 0.5, K.blossomDeep, { shape: 'cone', ghost: true }), P(15.2, 6.2, 0.56, 0.16, 0.16, 0.16, K.egg, { shape: 'sphere', ghost: true }), P(14.2, 5.55, 0.5, 0.9, 0.4, 0.1, 0x4f6f98, { shape: 'prismX', ghost: true }));
  add(board(signLines('sign.f07.employee_of_the_month'), 0.13, 14, 3.96, 0.39, 0, K.gold, K.lacquer, true));
  for (const x of [10.9, 17.1]) add(lantern(x, 4.4, 0.6, K.lanternRed, 0.45));
  pickups.push({ kind: 'item', id: 'drops', x: 30, z: 7.4 });
  // Felt-topped benches under paper parasols, banners along the fence, a stall of lucky cats under the tuna.
  for (const [x, z, shade] of [[-13.5, 5.2, 1], [-20, 5.2, 0], [-26.5, 5.2, 1], [18.5, 5.4, 0], [25, 5.4, 1]] as const) {
    add(P(x, 0, z, 2.4, 0.4, 1.2, K.woodDark), P(x, 0.4, z, 2.5, 0.06, 1.3, K.red), P(x, 0.46, z, 0.5, 0.012, 1.3, K.gold, G));
    if (shade) add(P(x + 1.5, 0, z + 0.9, 0.08, 2.9, 0.08, K.bambooDark), P(x + 1.5, 2.5, z + 0.9, 3.4, 0.6, 3.4, K.red, { shape: 'cone', ghost: true }), P(x + 1.5, 2.48, z + 0.9, 3.44, 0.04, 3.44, K.lacquer, { shape: 'cyl', ghost: true }), P(x + 1.5, 3.1, z + 0.9, 0.16, 0.16, 0.16, K.lacquer, { shape: 'sphere', ghost: true }));
    else add(P(x - 0.6, 0.46, z, 0.3, 0.02, 0.3, K.lacquer, G), P(x - 0.6, 0.48, z, 0.1, 0.08, 0.1, K.tea, { shape: 'cyl', ghost: true }), P(x - 0.3, 0.48, z + 0.1, 0.16, 0.12, 0.16, 0x6c4a3a, { shape: 'sphere', ghost: true }));
  }
  for (const s of [-1, 1]) for (const [x, i] of [[7.6, 0], [11, 1], [14.4, 2], [22.6, 3], [26, 4], [29.4, 5], [32.8, 6]] as const) {
    const c = [K.indigo, K.red, K.mossDark, K.indigoLight, K.redDark, K.indigo, K.red][i]!;
    add(P(s * x, 0, 9.2, 0.07, 3.5, 0.07, K.woodDeep), P(s * x + 0.33, 3.3, 9.2, 0.7, 0.05, 0.05, K.woodDeep, G), P(s * x + 0.33, 1.15, 9.2, 0.56, 2.15, 0.03, c, G), place(pix(FISH, 0.05, { '#': K.white }, G, 0.012), s * x + 0.33, 9.18, 2, 2.7), place(pix(['#', '#', '.', '#', '#', '#', '.', '#'], 0.09, { '#': K.white }, G, 0.012), s * x + 0.33, 9.18, 2, 1.5));
  }
  add(P(14, 0, 1.5, 4.6, 0.85, 1.0, K.wood), P(14, 0.85, 1.5, 4.8, 0.06, 1.1, K.red), P(14, 1.5, 1.1, 4.6, 0.05, 0.4, K.woodDeep, G), P(11.75, 0.9, 1.1, 0.06, 0.6, 0.06, K.woodDeep, G), P(16.25, 0.9, 1.1, 0.06, 0.6, 0.06, K.woodDeep, G));
  for (let i = 0; i < 9; i++) {
    const x = 12 + i * 0.5, big = i % 4 === 1 ? 1.4 : 1, up = i % 2 ? 0.91 : 1.55;
    add(P(x, up, i % 2 ? 1.6 : 1.1, 0.2 * big, 0.2 * big, 0.18 * big, i % 3 ? K.white : K.gold, { shape: 'round', ghost: true }), P(x, up + 0.18 * big, i % 2 ? 1.6 : 1.1, 0.18 * big, 0.17 * big, 0.17 * big, i % 3 ? K.white : K.gold, { shape: 'sphere', ghost: true }), P(x - 0.1 * big, up + 0.2 * big, i % 2 ? 1.6 : 1.1, 0.05, 0.16 * big, 0.05, i % 3 ? K.white : K.gold, G), P(x, up + 0.16 * big, (i % 2 ? 1.6 : 1.1) + 0.09 * big, 0.14 * big, 0.025, 0.02, K.red, G));
  }
  add(board(signLines('sign.f07.cats_1_coin'), 0.09, 14, 2.5, 0.4, 0, K.lacquer, K.hinoki, false));
  // A big twisted pine in a pot by the wish wall.
  add(P(-29.8, 0, 4.6, 1.3, 0.7, 1.0, K.indigo), P(-29.8, 0.7, 4.6, 1.2, 0.04, 0.9, K.mossDark, G), P(-29.8, 0.7, 4.6, 0.22, 0.9, 0.22, K.bark), P(-29.4, 1.5, 4.6, 0.9, 0.16, 0.16, K.bark, G), P(-30.2, 1.2, 4.6, 0.7, 0.14, 0.14, K.bark, G));
  for (const [dx, dy, sz] of [[0.6, 1.6, 1.1], [-0.6, 1.25, 0.9], [0, 1.9, 0.8]] as const) add(P(-29.8 + dx, dy, 4.6, sz, sz * 0.45, sz * 0.8, K.mossDark, { shape: 'round', ghost: true }));
  // A visitor on the bridge waving at the fish, and two people strolling.
  spawns.push({ kind: 'alien', variant: 0, color: 0xf2a65a, x: OX, z: 20.6, y: 0.88, pose: 'wave', yaw: -Math.PI / 2 }, { kind: 'human', variant: 4, color: 0x5a8a7a, x: 10.8, z: 30 }, { kind: 'human', variant: 0, color: 0xd35250, x: -11, z: 18 });

  return {
    blocks: b, spawns, pickups,
    blurb: 'bunker.sushi.blurb',
    light: { sky: 0x120c0a, ambient: 0xf2d2a4, ambientK: 0.86, bounce: 0x5a4636, key: 0xffe2b8, keyK: 0.42 },
  };
}
