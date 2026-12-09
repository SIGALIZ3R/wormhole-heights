import type { Rng } from '../../core/rng';
import type { Block } from '../blocks';
import { drum, type Q } from '../kit';
import { BK, G, LIT, P, barrel, ceilingLamp, column, console as desk, crate, digits, hazard, partition, pipe, place, railing, riser, stairs, tank, type FloorContent, type FloorKit, type FloorPickup, type FloorSpawn } from './kit';
import { signLines, signText } from '../../i18n';

/**
 * B5, THE STILL: the bunker's brewery and distillery, and the pub that drinks it.
 *
 * Coordinates are local (see ../bunker.ts): the lift door is at the origin, +z runs into the hall (x -35..35, z 0..50).
 *   - Straight ahead of the lift: the still house, three copper pot stills on a brick plinth round a brass spirit safe.
 *   - Left: six open fermenting vats with a catwalk between the rows; a yeast lab and a keg yard in the near corner.
 *   - Right: the grain loft over the mill, the mash tun, then the bottling line with a footbridge over the belt.
 *   - Far wall, left and middle: the barrel cellar behind a brick arcade, the cooperage, and Batch 41.
 *   - Far right corner: the pub (The Sump): bar, stools, booths, a fire, a piano and a dart board.
 */

/** Warm, dark and coppery: brick, oak, brass, amber light. */
const S = {
  copper: 0xc9783a, copperLight: 0xe59c58, copperDark: 0x8a4f26, brass: 0xd8a848, brassDark: 0x9a7430,
  brick: 0x7c4234, brickDark: 0x5c2f27, brickLight: 0x97574a, mortar: 0x3f2a26,
  oak: 0x9a6a3c, oakLight: 0xb98a55, oakDark: 0x6a4426, wood: 0x7a4e2e, woodDark: 0x4a2e1c, plank: 0x8a5c36,
  amber: 0xffb347, fire: 0xff6a1e, ember: 0xffd27a, foam: 0xf3e3bb, foamDark: 0xd9c08a, wort: 0xc9a24a, bad: 0x9dff5a,
  bottle: 0x3f6d45, bottleAmber: 0xb5651d, label: 0xf1e6cc, sack: 0xcdb48a, sackDark: 0xa88f66, grain: 0xe0bb6c,
  leather: 0x7d2f2a, leatherDark: 0x58201d, felt: 0x2f5a44, cream: 0xf0e2c4, chalk: 0x2b3330, chalkLine: 0xe8eee6,
  wall: 0x76604f, floor: 0x4b3d38, floorTile: 0x57443c, steam: 0xe9e4da,
} as const;

// --- Lettering -----------------------------------------------------------------------------------------------------

/** A three-by-five dot face: each letter is five rows of three dots, top row first. */
const FONT: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '110101101101101', O: '111101101101111', P: '110101110100100', Q: '111101101111001', R: '110101110101101',
  S: '011100111001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100110101010', 7: '111001010010010', 8: '111101111101111', 9: '010101011001110',
  '.': '000000000000010', '!': '010010010000010', '?': '110001010000010', '-': '000000111000000', "'": '010010000000000',
};

/**
 * A line of capitals in dots, `size` tall, standing on y = 0 on the plane z = 0, facing +z and centred on x = 0, like
 * the kit's digits(): it reads the right way round for somebody in front of it. Runs of dots are one block each.
 */
export function text(s: string, size: number, color: number, extra: Partial<Block> = G): Block[] {
  const px = size / 5, out: Block[] = [], str = s.toUpperCase(), wide = str.length * 4 - 1;
  [...str].forEach((ch, i) => {
    const g = FONT[ch];
    if (!g) return;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) {
      if (g[r * 3 + c] !== '1') continue;
      let n = 1;
      while (c + n < 3 && g[r * 3 + c + n] === '1') n++;
      out.push(P((i * 4 + c + n / 2 - wide / 2) * px, (4 - r) * px, 0.02, n * px, px, 0.03, color, { ...extra }));
      c += n - 1;
    }
  });
  return out;
}

/** A sign: lines of text on a board with a rim, bottom at y = 0, its back on z = 0, facing +z. Never collides. */
export function board(lines: string[], size: number, ink: number, bg: number, lit = false, rim: number = BK.ink): Block[] {
  const px = size / 5, w = Math.max(...lines.map((l) => l.length * 4 - 1)) * px + size * 0.9, h = lines.length * size * 1.5 + size * 0.5;
  const out = [P(0, 0, 0.03, w + 0.12, h + 0.12, 0.06, rim, { ghost: true, detail: true }), P(0, 0.06, 0.05, w, h, 0.04, bg, { ghost: true, detail: true })];
  lines.forEach((l, i) => { for (const t of text(l, size, ink, lit ? { ...LIT, detail: true } : { ghost: true, detail: true })) { t.y += 0.06 + h - (i + 1) * size * 1.5 + size * 0.15; t.z += 0.06; out.push(t); } });
  return out;
}

// --- Things this floor is made of ----------------------------------------------------------------------------------

/** An oak cask standing on end: 0.8 across and 1 m tall at s = 1. Solid. */
function cask(x: number, z: number, y0 = 0, s = 1, color: number = S.oak): Block[] {
  const d = 0.8 * s, h = s;
  return [
    P(x, y0, z, d, h, d, color, { shape: 'cyl' }),
    P(x, y0 + h * 0.3, z, d * 1.07, h * 0.4, d * 1.07, color, { shape: 'cyl', ghost: true }),
    P(x, y0 + h * 0.1, z, d * 1.04, h * 0.07, d * 1.04, BK.dim, { shape: 'cyl', ghost: true }), P(x, y0 + h * 0.83, z, d * 1.04, h * 0.07, d * 1.04, BK.dim, { shape: 'cyl', ghost: true }),
  ];
}

/** A sack of grain lying flat, turned q. Solid, soft-cornered. */
function sack(x: number, z: number, y0: number, q: Q = 0, color: number = S.sack): Block[] {
  return place([P(0, 0, 0, 0.95, 0.34, 0.6, color, { shape: 'round' }), P(0.36, 0.1, 0, 0.06, 0.16, 0.5, S.sackDark, G), P(-0.05, 0.342, 0, 0.3, 0.006, 0.3, BK.red, G)], x, z, q, y0);
}

/** A heap of n sacks around (x, z) on y0, laid like bricks. */
function sacks(rng: Rng, x: number, z: number, n: number, y0 = 0): Block[] {
  const out: Block[] = [];
  let k = 0;
  for (let layer = 0; k < n; layer++) {
    const per = Math.max(1, 3 - layer);
    for (let i = 0; i < per && k < n; i++, k++) out.push(...sack(x + (i - (per - 1) / 2) * 1.0 + rng.range(-0.06, 0.06), z + rng.range(-0.08, 0.08), y0 + layer * 0.33, (layer % 2) as Q, rng.next() < 0.3 ? S.sackDark : S.sack));
  }
  return out;
}

/** A warm lamp on a long rod: shade and glowing bulb, plus a soft pool of light painted on the floor under it. */
function lamp(x: number, z: number, top: number, y: number, pool = 0, color: number = S.amber): Block[] {
  const out = ceilingLamp(x, z, top, top - y, color, 1.3);
  for (const b of out) b.detail = true;
  if (pool) out.push(P(x, 0.004, z, pool, 0.008, pool, 0x6a5040, { shape: 'cyl', ghost: true }));
  return out;
}

/** A puff of steam: a few pale blobs rising from (x, y, z). */
function steam(rng: Rng, x: number, y: number, z: number, n = 3, s = 1): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < n; i++) { const d = (0.5 + i * 0.25) * s; out.push(P(x + rng.range(-0.3, 0.3) * s, y + i * 0.55 * s, z + rng.range(-0.3, 0.3) * s, d, d * 0.8, d, S.steam, { shape: 'sphere', ghost: true, detail: true })); }
  return out;
}

/**
 * A copper pot still standing on y0: a brick firebox with a glowing door towards -z, the pot, its shoulder, a neck, the
 * onion and a tapering swan neck. Returns the blocks and the height of the top of the swan neck (where the arm leaves).
 */
function potStill(x: number, z: number, dia: number, y0: number): { blocks: Block[]; top: number } {
  const o: Block[] = [], r = dia / 2, fb = 1.1;
  o.push(...drum(x, y0, z, dia * 1.1, fb, S.brick));
  for (const k of [0.3, 0.62, 0.94]) o.push(P(x, y0 + fb * k, z, dia * 1.1 + 0.02, 0.03, dia * 1.1 + 0.02, S.mortar, { shape: 'cyl', ghost: true }));
  // Fire door and the glow that spills out of it.
  o.push(P(x, y0 + 0.16, z - r * 1.1 - 0.03, 1.1, 0.78, 0.1, BK.ink, G), P(x, y0 + 0.24, z - r * 1.1 - 0.09, 0.84, 0.5, 0.03, S.fire, { ...LIT, detail: true }), P(x, y0 + 0.24, z - r * 1.1 - 0.11, 0.5, 0.26, 0.02, S.ember, { ...LIT, detail: true }));
  for (const s of [-1, 0, 1]) o.push(P(x + s * 0.28, y0 + 0.24, z - r * 1.1 - 0.13, 0.04, 0.5, 0.03, BK.ink, G));
  o.push(P(x, y0 + 0.004, z - r * 1.1 - 0.9, 1.5, 0.008, 1.5, 0xa3552a, { shape: 'cyl', ghost: true }));
  const y1 = y0 + fb, ph = dia * 0.5;
  o.push(...drum(x, y1, z, dia, ph, S.copper));
  o.push(P(x, y1, z, dia + 0.08, 0.14, dia + 0.08, S.copperDark, { shape: 'cyl', ghost: true }), P(x, y1 + ph - 0.1, z, dia + 0.08, 0.12, dia + 0.08, S.copperDark, { shape: 'cyl', ghost: true }));
  o.push(P(x, y1 + ph * 0.5, z, dia + 0.03, 0.05, dia + 0.03, S.copperLight, { shape: 'cyl', ghost: true }));
  const y2 = y1 + ph, sh = dia * 0.41;
  o.push(P(x, y2, z, dia, sh * 2, dia, S.copper, { shape: 'dome', ghost: true, detail: true }));
  // Manhole, thermometer and a brass sight glass on the front.
  o.push(P(x, y1 + ph * 0.3, z - r - 0.01, 0.8, 0.8, 0.16, S.copperDark, { shape: 'sphere', ghost: true }), P(x, y1 + ph * 0.3 + 0.28, z - r - 0.07, 0.24, 0.24, 0.1, S.brass, { shape: 'sphere', ghost: true }));
  o.push(P(x + r * 0.55, y1 + ph * 0.55, z - r * 0.84 - 0.02, 0.3, 0.3, 0.08, S.cream, { shape: 'sphere', ghost: true }), P(x + r * 0.55, y1 + ph * 0.55 + 0.13, z - r * 0.84 - 0.06, 0.03, 0.14, 0.02, BK.red, G));
  o.push(P(x - r * 0.55, y1 + ph * 0.5, z - r * 0.84 - 0.02, 0.34, 0.5, 0.08, S.brass, { shape: 'round', ghost: true }), P(x - r * 0.55, y1 + ph * 0.5 + 0.06, z - r * 0.84 - 0.06, 0.2, 0.38, 0.03, S.amber, LIT));
  const nd = dia * 0.32, y3 = y2 + sh * 2 * 0.72, nh = dia * 0.42;
  o.push(P(x, y3, z, nd, nh, nd, S.copper, { shape: 'cyl', ghost: true, detail: true }), P(x, y3 + nh * 0.45, z, nd + 0.1, 0.12, nd + 0.1, S.brass, { shape: 'cyl', ghost: true }));
  const od = dia * 0.46, y4 = y3 + nh - od * 0.2;
  o.push(P(x, y4, z, od, od, od, S.copperLight, { shape: 'sphere', ghost: true, detail: true }), P(x, y4 + od * 0.46, z, od * 0.72, 0.1, od * 0.72, S.brass, { shape: 'cyl', ghost: true }));
  const y5 = y4 + od * 0.8, ch = dia * 0.34;
  o.push(P(x, y5, z, dia * 0.24, ch, dia * 0.24, S.copper, { shape: 'cone', ghost: true, detail: true }), P(x, y5 + ch * 0.55, z, dia * 0.14, dia * 0.14, dia * 0.14, S.copper, { shape: 'sphere', ghost: true, detail: true }));
  return { blocks: o, top: y5 + ch * 0.55 };
}

/** An open fermenting vat, `dia` across and `h` tall: staves, steel bands, a head of foam and bubbles, a tap and a hose. */
function vat(rng: Rng, x: number, z: number, dia: number, h: number, n: number, face: 1 | -1, steel: boolean): Block[] {
  const o: Block[] = [], r = dia / 2, body = steel ? BK.steelLight : S.oak;
  o.push(...drum(x, 0, z, dia * 0.94, 0.3, steel ? BK.steelDark : S.brickDark), ...drum(x, 0.3, z, dia, h - 0.3, body));
  for (const k of [0.1, 0.36, 0.64, 0.92]) o.push(P(x, 0.3 + (h - 0.3) * k, z, dia + 0.07, 0.12, dia + 0.07, steel ? S.copper : BK.dim, { shape: 'cyl', ghost: true, detail: true }));
  if (!steel) for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 + 0.3; o.push(P(x + Math.sin(a) * (r + 0.005), 0.34, z + Math.cos(a) * (r + 0.005), 0.05, h - 0.4, 0.05, S.oakDark, G)); }
  // Foam to the brim, a darker ring where it meets the staves, and bubbles.
  o.push(P(x, h - 0.02, z, dia * 0.9, 0.06, dia * 0.9, S.wort, { shape: 'cyl', ghost: true }), P(x, h, z, dia * 0.84, 0.22, dia * 0.84, steel ? 0xe9f0c9 : S.foam, { shape: 'dome', ghost: true, detail: true }));
  for (let k = 0; k < 6; k++) { const a = rng.range(0, 6.28), d = rng.range(0, r * 0.62), s = rng.range(0.3, 0.75); o.push(P(x + Math.sin(a) * d, h + 0.02, z + Math.cos(a) * d, s, s * 0.7, s, k % 3 ? S.foam : S.foamDark, { shape: 'sphere', ghost: true })); }
  // The side that faces the aisle: a number, a thermometer, a tap with a drip tray.
  const fx = x + face * (r + 0.04);
  o.push(...place(digits(n, 1.1, S.cream), fx, z, face > 0 ? 1 : 3, 2.1));
  o.push(P(fx, 1.2, z + 1.1, 0.06, 0.7, 0.22, BK.ink, G), P(fx + face * 0.03, 1.26, z + 1.1, 0.02, 0.58 * rng.range(0.4, 0.95), 0.1, n === 5 ? S.bad : BK.red, LIT));
  o.push(P(fx + face * 0.14, 0.62, z - 1.0, 0.34, 0.14, 0.14, S.brass, { shape: 'round', ghost: true }), P(fx + face * 0.26, 0.5, z - 1.0, 0.1, 0.16, 0.1, S.brass, G), P(fx + face * 0.3, 0, z - 1.0, 0.5, 0.1, 0.5, BK.steelDark, G), P(fx + face * 0.3, 0.1, z - 1.0, 0.4, 0.012, 0.4, S.wort, LIT));
  return o;
}

/** A bottle: body, neck and (when full) a label. A handful of small blocks; never collides. */
function bottle(x: number, y: number, z: number, full: boolean, color: number = S.bottle): Block[] {
  const o = [P(x, y, z, 0.11, 0.24, 0.11, full ? S.bottleAmber : color, { shape: 'cyl', ghost: true }), P(x, y + 0.24, z, 0.05, 0.11, 0.05, full ? S.bottleAmber : color, { shape: 'cyl', ghost: true })];
  if (full) o.push(P(x, y + 0.06, z, 0.118, 0.1, 0.118, S.label, { shape: 'cyl', ghost: true }));
  return o;
}

/** A bar stool at (x, z) on y0: a round leather seat 0.78 up. Solid. */
function stool(x: number, z: number, y0: number): Block[] {
  return [P(x, y0, z, 0.36, 0.04, 0.36, S.brassDark, { shape: 'cyl', ghost: true }), P(x, y0, z, 0.08, 0.72, 0.08, S.brass, { shape: 'cyl' }), P(x, y0 + 0.28, z, 0.32, 0.03, 0.32, S.brass, { shape: 'cyl', ghost: true }), P(x, y0 + 0.7, z, 0.42, 0.09, 0.42, S.leather, { shape: 'cyl' })];
}

/** A small chair facing q: seat 0.46 up, a slatted back. Solid. */
function chair(x: number, z: number, q: Q, y0: number, color: number = S.wood): Block[] {
  return place([P(0, 0.4, 0, 0.46, 0.06, 0.46, color), P(0, 0.46, -0.21, 0.46, 0.56, 0.05, color), P(0, 0.9, -0.215, 0.5, 0.1, 0.06, S.woodDark, G), ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => P(sx * 0.19, 0, sz * 0.19, 0.05, 0.4, 0.05, S.woodDark, G)))], x, z, q, y0);
}

/** A round pub table, 0.76 high, with a candle. Solid. */
function roundTable(x: number, z: number, y0: number, dia = 1.1): Block[] {
  return [P(x, y0, z, 0.5, 0.05, 0.5, S.woodDark, { shape: 'cyl', ghost: true }), P(x, y0, z, 0.12, 0.72, 0.12, S.woodDark, { shape: 'cyl' }), P(x, y0 + 0.7, z, dia, 0.06, dia, S.oak, { shape: 'cyl' }), P(x, y0 + 0.76, z, 0.09, 0.12, 0.09, S.cream, { shape: 'cyl', ghost: true }), P(x, y0 + 0.88, z, 0.05, 0.09, 0.05, S.ember, { shape: 'cone', ghost: true, glow: true })];
}

/** A pint: a glass of amber with a head on it. */
function pint(x: number, y: number, z: number): Block[] {
  return [P(x, y, z, 0.1, 0.15, 0.1, S.amber, { shape: 'cyl', ghost: true, glow: true }), P(x, y + 0.15, z, 0.11, 0.04, 0.11, S.cream, { shape: 'cyl', ghost: true })];
}

/** A deck to walk on: a solid slab from (x0, z0) to (x1, z1) whose top is at y, with a lighter tread on top. */
function deck(x0: number, x1: number, z0: number, z1: number, y: number, color: number = BK.steelDark, thick = 0.16): Block[] {
  return [P((x0 + x1) / 2, y - thick, (z0 + z1) / 2, x1 - x0, thick, z1 - z0, color), P((x0 + x1) / 2, y - 0.002, (z0 + z1) / 2, x1 - x0 - 0.3, 0.012, z1 - z0 - 0.3, BK.steel, G)];
}

/** A low wall along x at z from x0 to x1 with openings, capped in oak: the pub's front. */
function lowWall(z: number, x0: number, x1: number, gaps: [number, number][]): Block[] {
  const out: Block[] = [];
  let from = x0;
  for (const [a, c] of [...gaps, [x1, x1] as [number, number]]) {
    if (a - from > 0.05) out.push(P((from + a) / 2, 0, z, a - from, 1.1, 0.24, S.wood), P((from + a) / 2, 1.1, z, a - from + 0.1, 0.08, 0.4, S.oak, G), P((from + a) / 2, 0.2, z - 0.125, a - from - 0.3, 0.7, 0.01, S.woodDark, G));
    from = c;
  }
  return out;
}

export function floor05(kit: FloorKit): FloorContent {
  const rng = kit.rng, H = 11;
  const cols = [-11.5, 11.5].flatMap((x) => [12.5, 25, 37.5].map((z) => [x, z] as const));
  const b: Block[] = kit.shell({ height: H, columns: 'none', lamps: false, wall: S.wall, floorColor: S.floor });
  for (const [x, z] of cols) b.push(...column(x, z, H, S.amber, 1.1));
  const spawns: FloorSpawn[] = [], pickups: FloorPickup[] = [];
  const add = (...list: Block[][]): void => { for (const l of list) for (const k of l) b.push(k); };

  // Floor: a tiled walk from the lobby to the still house and on to the cellar, with brass edging.
  b.push(P(0, 0.002, 12.6, 4.4, 0.01, 9.2, S.floorTile, G), P(0, 0.002, 35.2, 4.4, 0.01, 6, S.floorTile, G));
  for (const s of [-1, 1]) b.push(P(s * 2.25, 0.003, 12.6, 0.1, 0.012, 9.2, S.brassDark, G), P(s * 2.25, 0.003, 35.2, 0.1, 0.012, 6, S.brassDark, G));

  // =================================================================================================================
  // THE STILL HOUSE (centre): a brick plinth, two spirit stills in front, the big wash still behind, the spirit safe.
  // =================================================================================================================
  const PL = 0.3;
  b.push(P(0, 0, 25, 11.6, PL, 14, S.brick), P(0, PL - 0.004, 25, 11.2, 0.012, 13.6, S.brickLight, G), P(0, 0.1, 25, 11.66, 0.06, 14.06, S.brass, G));
  for (let x = -5; x <= 5; x += 2) b.push(P(x, PL + 0.004, 25, 0.04, 0.01, 13.6, S.mortar, G));
  for (let z = 19; z <= 31; z += 2) b.push(P(0, PL + 0.004, z, 11.2, 0.01, 0.04, S.mortar, G));
  const big = potStill(0, 27.6, 4.4, PL), left = potStill(-3.5, 21.6, 3, PL), right = potStill(3.5, 21.6, 3, PL);
  add(big.blocks, left.blocks, right.blocks);
  add(steam(rng, 0.9, big.top + 0.4, 27.2, 3, 1.2), steam(rng, -3.9, left.top + 0.3, 21.4, 2), steam(rng, 3.8, right.top + 0.3, 21.9, 2));
  // Lyne arms: from each swan neck out to its condenser.
  b.push(P(4.4, big.top - 0.25, 27.6, 8.8, 0.5, 0.5, S.copper, { shape: 'round', ghost: true }), P(-4.4, big.top - 0.6, 27.6, 8.8, 0.26, 0.26, S.copperDark, { shape: 'round', ghost: true }));
  for (const s of [-1, 1]) b.push(P(s * 6.2, left.top - 0.2, 21.6, 5.4, 0.36, 0.36, S.copper, { shape: 'round', ghost: true }), P(s * 8.9, 4.3, 21.6, 0.36, left.top - 4.3 + 0.1, 0.36, S.copper, { shape: 'cyl', ghost: true }));
  // Worm tubs for the two spirit stills: oak tubs of cold water on stone, the copper worm showing through the top.
  for (const s of [-1, 1]) {
    add(drum(s * 8.9, 0, 21.6, 2.7, 0.6, S.brickDark), drum(s * 8.9, 0.6, 21.6, 2.5, 3.4, S.oak));
    for (const k of [0.9, 2.2, 3.6]) b.push(P(s * 8.9, k, 21.6, 2.58, 0.12, 2.58, BK.dim, { shape: 'cyl', ghost: true }));
    b.push(P(s * 8.9, 4.0, 21.6, 2.2, 0.05, 2.2, 0x6fb7c9, { shape: 'cyl', ghost: true, glow: true }), P(s * 8.9, 4.04, 21.6, 1.5, 0.1, 1.5, S.copper, { shape: 'cyl', ghost: true }), P(s * 8.9, 4.06, 21.6, 1.1, 0.1, 1.1, 0x6fb7c9, { shape: 'cyl', ghost: true, glow: true }));
    // A brass tap at the foot of the tub, a pail under it, and the fine run to the safe across the front of the plinth.
    b.push(P(s * 8.9, 0.9, 20.26, 0.14, 0.14, 0.3, S.brass, { shape: 'round', ghost: true }), P(s * 8.9, 0, 20.0, 0.36, 0.34, 0.36, BK.steelLight, { shape: 'cyl' }), P(s * 3.4, PL + 0.02, 18.45, 4.6, 0.1, 0.1, S.copperDark, { shape: 'round', ghost: true }), P(s * 0.9, 0.36, 18.1, 0.1, 0.1, 0.8, S.copperDark, { shape: 'round', ghost: true }));
  }
  // The wash still's condenser (right) and the rectifying column (left), both to the roof beams.
  add(drum(8.9, 0, 27.6, 2.0, 0.5, S.brickDark), drum(8.9, 0.5, 27.6, 1.7, big.top - 0.3, S.copper));
  for (let y = 1.6; y < big.top; y += 1.5) b.push(P(8.9, y, 27.6, 1.78, 0.1, 1.78, S.copperDark, { shape: 'cyl', ghost: true }));
  b.push(P(8.9, big.top + 0.2, 27.6, 1.7, 1.1, 1.7, S.copper, { shape: 'dome', ghost: true, detail: true }));
  add(drum(-8.9, 0, 27.6, 2.0, 0.5, S.brickDark), drum(-8.9, 0.5, 27.6, 1.5, H - 1.6, S.copperLight));
  for (let y = 1.5, k = 0; y < H - 1.5; y += 1.25, k++) {
    b.push(P(-8.9, y, 27.6, 1.6, 0.12, 1.6, S.copperDark, { shape: 'cyl', ghost: true }));
    b.push(P(-8.9, y + 0.4, 27.6 - 0.74, 0.44, 0.44, 0.14, S.brass, { shape: 'sphere', ghost: true }), P(-8.9, y + 0.47, 27.6 - 0.79, 0.3, 0.3, 0.1, k % 3 === 2 ? S.ember : S.amber, { shape: 'sphere', ...LIT, detail: true }));
    b.push(P(-8.9 + 0.74, y + 0.4, 27.6, 0.14, 0.44, 0.44, S.brass, { shape: 'sphere', ghost: true }), P(-8.9 + 0.79, y + 0.47, 27.6, 0.1, 0.3, 0.3, S.amber, { shape: 'sphere', ...LIT, detail: true }));
  }
  // A cage ladder up the column (to look at, not to climb).
  for (const s of [-1, 1]) b.push(P(-8.9 + s * 0.25, 0.5, 28.42, 0.05, 8, 0.05, BK.steelDark, G));
  for (let y = 0.9; y < 8.4; y += 0.4) b.push(P(-8.9, y, 28.42, 0.5, 0.04, 0.04, BK.steelDark, G));
  // The spirit safe, on the floor in front of the plinth: brass and glass, padlocked, three streams running through it.
  const safe: Block[] = [P(0, 0.85, 0, 2.6, 0.2, 0.9, S.brass), P(0, 1.05, 0, 2.4, 0.95, 0.7, 0x2a1c14), P(0, 2.0, 0, 2.6, 0.14, 0.9, S.brass), P(0, 2.14, 0, 1.4, 0.2, 0.5, S.brassDark, { shape: 'prismX', ghost: true })];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) safe.push(P(sx * 1.15, 0, sz * 0.33, 0.14, 0.85, 0.14, S.brassDark));
  for (const sx of [-1.2, -0.4, 0.4, 1.2]) safe.push(P(sx, 1.05, 0.36, 0.07, 0.95, 0.04, S.brass, G));
  for (const [sx, c] of [[-0.8, S.amber], [0, S.ember], [0.8, S.amber]] as const) safe.push(P(sx, 1.42, 0.355, 0.06, 0.58, 0.03, c, { ...LIT, detail: true }), P(sx, 1.12, 0.355, 0.5, 0.3, 0.03, c, { shape: 'dome', ...LIT, detail: true }), P(sx, 1.1, 0.36, 0.56, 0.05, 0.04, S.brassDark, G));
  safe.push(P(0, 1.45, 0.4, 0.2, 0.26, 0.08, S.brassDark, G), P(0, 1.68, 0.4, 0.14, 0.12, 0.04, BK.steelLight, G));
  add(place(safe, 0, 17.4, 2, 0));
  add(place(board(['OLD GRUMBLE'], 0.3, S.brass, 0x2a1c14), 0, 25.38, 2, 1.75 + PL));
  // Brass rail along the front of the plinth: the way up is from the sides.
  add(railing('x', 18.1, -5.7, 5.7, PL, S.brass));
  add(lamp(-6.6, 18.6, H, 6.6, 4), lamp(6.6, 18.6, H, 6.6, 4), lamp(-6.4, 31.6, H, 7.2, 4), lamp(6.4, 31.6, H, 7.2, 4), lamp(0, 23.6, H, 8.6, 0));
  // Overhead: the steam main, crossing the hall above the stills.
  add(pipe('x', 24.2, -33.5, 33.5, H - 1.9, 0.5, S.copper, H - 0.2), pipe('z', -1.6, 1.5, 47, H - 1.3, 0.34, S.copperDark, H - 0.2), pipe('z', 1.6, 1.5, 36, H - 1.4, 0.26, BK.steel, H - 0.2));
  spawns.push({ kind: 'human', variant: 8, color: 0x8a5a36, x: 2.3, z: 16.5, pose: 'idle', yaw: -1.2 }, { kind: 'wizard', variant: 1, color: 0x7a3f6a, x: 5.2, z: 24.6, y: PL, pose: 'talk', yaw: -2.2 }, { kind: 'human', variant: 8, color: 0xb0603a, x: 3.9, z: 25.6, y: PL, pose: 'talk', yaw: 0.9 });

  // =================================================================================================================
  // FERMENTING (left): two rows of three open vats, a catwalk between them 4.7 m up, stairs at the near end.
  // =================================================================================================================
  const CW = 4.7, vz = [14.5, 21.5, 28.5];
  vz.forEach((z, i) => { add(vat(rng, -29.5, z, 5.2, 4.5, i + 1, 1, false), vat(rng, -18.5, z, 5.2, 4.5, i + 4, -1, i !== 1)); });
  add(stairs(-14, 9.6, 3, CW, 2), deck(-25.2, -22.8, 8.6, 32, CW));
  for (const z of vz) add(deck(-27.3, -25.2, z - 0.8, z + 0.8, CW), deck(-22.8, -20.7, z - 0.8, z + 0.8, CW));
  // Rails: along both edges between the gangways, round the landing, round each gangway.
  const cuts = [10.6, ...vz.flatMap((z) => [z - 0.8, z + 0.8]), 32];
  for (let i = 0; i < cuts.length; i += 2) add(railing('z', -22.85, cuts[i]!, cuts[i + 1]!, CW), railing('z', -25.15, i === 0 ? 8.6 : cuts[i]!, cuts[i + 1]!, CW));
  add(railing('x', 8.65, -25.2, -22.8, CW), railing('x', 31.95, -25.2, -22.8, CW));
  for (const z of vz) for (const s of [-1, 1]) add(railing('x', z + s * 0.75, -27.3, -25.2, CW), railing('x', z + s * 0.75, -22.8, -20.7, CW));
  for (const z of vz) add(railing('z', -27.25, z - 0.8, z + 0.8, CW), railing('z', -20.75, z - 0.8, z + 0.8, CW));
  for (const z of [10.8, 18, 25, 31.8]) for (const s of [-1, 1]) b.push(P(-24 + s * 1.08, 0, z, 0.2, CW - 0.16, 0.2, BK.steelDark));
  for (const z of [18, 25]) b.push(P(-24, CW - 0.5, z, 2.2, 0.12, 0.12, BK.steelDark, G));
  // Under the catwalk: the wort main with a drop to every vat, buckets and a coiled hose in the aisle.
  add(pipe('z', -24, 11.2, 31.6, 3.5, 0.3, S.copper, CW - 0.16));
  for (const z of vz) { b.push(P(-24, 3.56, z, 5.4, 0.18, 0.18, S.copperDark, { shape: 'round', ghost: true })); for (const s of [-1, 1]) b.push(P(-24 + s * 2.74, 3.5, z, 0.3, 0.3, 0.3, S.brass, { shape: 'sphere', ghost: true })); }
  for (const [x, z] of [[-26.3, 18], [-21.7, 24.9], [-26.4, 31.9]] as const) b.push(P(x, 0, z, 0.36, 0.34, 0.36, BK.steelLight, { shape: 'cyl' }), P(x, 0.3, z, 0.3, 0.03, 0.3, S.foam, { shape: 'cyl', ghost: true }));
  b.push(P(-21.9, 0.02, 17.9, 0.9, 0.12, 0.9, 0x3a6a4a, { shape: 'cyl', ghost: true }), P(-21.9, 0.14, 17.9, 0.6, 0.1, 0.6, 0x3a6a4a, { shape: 'cyl', ghost: true }));
  // Vat 5 has gone wrong: it glows a bad green, spills over the rim and has a warning cone and a sign.
  b.push(P(-18.5, 4.5, 21.5, 4.5, 0.5, 4.5, S.bad, { shape: 'dome', ...LIT, detail: true }), P(-20.9, 2.4, 20.6, 0.5, 2.2, 0.7, S.bad, { shape: 'round', ...LIT }), P(-21.5, 0.004, 20.4, 1.6, 0.02, 1.3, S.bad, { shape: 'cyl', ...LIT }));
  for (let k = 0; k < 5; k++) b.push(P(-18.5 + rng.range(-1.4, 1.4), 4.85 + k * 0.5, 21.5 + rng.range(-1.2, 1.2), 0.3 + k * 0.06, 0.3 + k * 0.06, 0.3 + k * 0.06, S.bad, { shape: 'sphere', ...LIT, detail: true }));
  b.push(P(-22.0, 0, 21.6, 0.4, 0.05, 0.4, BK.ink, G), P(-22.0, 0.05, 21.6, 0.32, 0.6, 0.32, BK.hazard, { shape: 'cone' }));
  add(place(board(signLines('sign.f05.vat_5'), 0.22, S.chalkLine, S.chalk), -22.2, 22.9, 1, 0.9));
  b.push(P(-22.25, 0, 22.9, 0.06, 0.9, 0.06, S.woodDark, G));
  add(lamp(-24, 13, H, 8.2, 0), lamp(-24, 23, H, 8.2, 0), lamp(-24, 30.5, H, 8.2, 0), lamp(-31.5, 10.2, H, 6.5, 3.6), lamp(-15, 33.6, H, 6.2, 4));
  spawns.push({ kind: 'human', variant: 8, color: 0x6a7a4a, x: -26.4, z: 14.5, y: CW, pose: 'idle', yaw: -Math.PI / 2 }, { kind: 'human', variant: 9, color: 0x8a5a36, x: -21.6, z: 21.5, y: CW, pose: 'panic', yaw: Math.PI / 2 });
  spawns.push({ kind: 'alien', variant: 2, color: 0x9ad06a, x: -24, z: 26 });
  pickups.push({ kind: 'health', x: -24, z: 31.2, y: CW });

  // Yeast lab (near left corner): a small roofed room with a bench of flasks, a fridge and the mother culture in a jar.
  add(partition('x', 7.6, -35, -27, 3.2, S.brickLight, [{ from: -31.6, to: -30, top: 2.3 }]), partition('z', -27, 0, 7.75, 3.2, S.brickLight, [{ from: 2, to: 5.6, top: 2.4, bottom: 1 }]));
  b.push(P(-31, 3.2, 3.9, 8.4, 0.2, 8, S.brickDark), P(-31, 3.14, 3.9, 5, 0.06, 0.5, BK.lampCool, LIT), P(-27, 1.0, 3.8, 0.4, 0.06, 3.6, S.oak, G));
  b.push(P(-31.4, 0, 0.6, 6.4, 0.9, 0.9, BK.steelDark), P(-31.4, 0.9, 0.6, 6.6, 0.06, 1.0, BK.steelLight));
  for (let i = 0; i < 9; i++) {
    const x = -34.2 + i * 0.68, c = [S.bad, S.amber, 0xf0e07a, 0xff8f6a, 0xa8e0d0][i % 5]!, tall = i % 3 === 0;
    b.push(P(x, 0.96, 0.55, tall ? 0.16 : 0.3, tall ? 0.5 : 0.26, tall ? 0.16 : 0.3, c, { shape: tall ? 'cyl' : 'cone', ...LIT }), P(x, tall ? 1.46 : 1.2, 0.55, 0.08, 0.12, 0.08, BK.glass, { shape: 'cyl', ghost: true }));
  }
  b.push(P(-33.2, 0.96, 0.95, 0.3, 0.42, 0.24, BK.ink, G), P(-33.2, 1.38, 0.9, 0.12, 0.12, 0.3, BK.steelLight, G), P(-29.2, 0.96, 0.8, 0.5, 0.04, 0.36, S.cream, G));
  for (const [x0, x1] of [[-34.6, -30.7], [-29.3, -27.4]] as const) {
    b.push(P((x0 + x1) / 2, 1.95, 0.2, x1 - x0, 0.05, 0.34, S.oak, G));
    for (let x = x0 + 0.3, k = 0; x < x1 - 0.1; x += 0.46, k++) b.push(P(x, 2.0, 0.2, 0.26, 0.3 + (k % 3) * 0.06, 0.26, [0xf0e07a, S.foam, S.bad, 0xa8e0d0][k % 4]!, { shape: 'cyl', ghost: true, glow: k % 4 === 2 }), P(x, 2.3 + (k % 3) * 0.06, 0.2, 0.28, 0.05, 0.28, BK.ink, { shape: 'cyl', ghost: true }));
  }
  add(place(board(signLines('sign.f05.do_not_feed'), 0.14, BK.ink, S.cream), -34.93, 2.3, 1, 1.5));
  add(tank(-33.6, 6.1, 1.3, 2.6, 0xd6f06a));
  add(place(board(signLines('sign.f05.mother'), 0.2, S.cream, BK.ink), -34.93, 4.3, 1, 2.0));
  b.push(P(-28.0, 0, 6.6, 1.1, 2.1, 0.9, BK.steelLight), P(-28.0, 0.1, 6.14, 0.9, 1.9, 0.02, BK.steel, G), P(-28.35, 1.0, 6.12, 0.05, 0.5, 0.04, BK.ink, G), P(-27.7, 1.75, 6.12, 0.2, 0.08, 0.02, S.bad, LIT));
  add(place(board(signLines('sign.f05.yeast'), 0.24, S.amber, BK.ink, true), -30.8, 7.78, 0, 2.5));
  spawns.push({ kind: 'human', variant: 6, color: 0xe8e4da, x: -31, z: 1.75, pose: 'idle', yaw: Math.PI });
  pickups.push({ kind: 'item', id: 'drops', x: -29.2, z: 5.2 });

  // Keg yard between the lab and the stairs: steel kegs in rows and a second layer, a washer.
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
    const x = -25.2 + i * 0.72, z = 1.1 + j * 0.72;
    add(barrel(x, z, (i + j) % 4 === 0 ? S.copper : BK.steelLight));
    if (j < 2 && i < 4 && (i + j) % 3 !== 1) add(barrel(x + 0.36, z + 0.36, BK.steelLight, 0.9));
  }
  b.push(P(-19.2, 0, 1.3, 2.4, 1.5, 1.4, BK.steelDark), P(-19.2, 1.5, 1.3, 2.0, 0.5, 1.0, BK.steel, { shape: 'round' }), P(-19.2, 0.5, 2.02, 1.4, 0.7, 0.04, 0x6fb7c9, LIT), P(-19.9, 1.2, 2.02, 0.16, 0.16, 0.04, BK.red, LIT), P(-19.5, 1.2, 2.02, 0.16, 0.16, 0.04, S.bad, LIT));
  add(barrel(-17.3, 1.4, BK.steelLight), barrel(-16.5, 1.2, BK.steelLight), barrel(-16.9, 2.0, S.copper));
  add(crate(-15.2, 2.2, 1.1), crate(-15.1, 3.5, 0.9, BK.crateDark), crate(-15.2, 2.2, 0.8, BK.crate, 1.1));
  add(lamp(-21, 4.6, H, 6.4, 4));

  // Cask filling, between the vats and the cellar: a roller bed of casks under a filling gantry, empties waiting.
  b.push(P(-24, 0, 35, 9, 0.5, 1.1, BK.steelDark));
  for (let x = -28.2; x <= -19.8; x += 0.42) b.push(P(x, 0.5, 35, 0.16, 0.12, 1.0, BK.steelLight, { shape: 'round', ghost: true }));
  for (let i = 0; i < 5; i++) add(cask(-27.6 + i * 1.8, 35, 0.6, 1, i === 3 ? S.oakLight : S.oak));
  for (const x of [-28.6, -19.4]) b.push(P(x, 0, 35, 0.2, 3.2, 0.2, BK.steelDark));
  b.push(P(-24, 3.0, 35, 9.4, 0.24, 0.24, S.copper, { shape: 'round', ghost: true }));
  for (let i = 0; i < 5; i++) b.push(P(-27.6 + i * 1.8, 1.75, 35, 0.1, 1.3, 0.1, S.copperDark, { shape: 'cyl', ghost: true }), P(-27.6 + i * 1.8, 1.62, 35, 0.2, 0.14, 0.2, S.brass, { shape: 'cyl', ghost: true }));
  for (const [x, z] of [[-32.6, 33.6], [-31.7, 33.4], [-32.2, 34.4], [-33.2, 35.6], [-32.3, 36.3], [-16.6, 36.2], [-15.7, 36.5], [-16.2, 35.3]] as const) add(cask(x, z, 0, 1, rng.next() < 0.4 ? S.oakLight : S.oak));
  add(cask(-32.2, 33.9, 1.0, 1, S.oakLight));
  // Tally board on the arcade wall.
  b.push(P(-21.5, 1.3, 37.7, 3.4, 1.8, 0.08, S.woodDark, G), P(-21.5, 1.38, 37.65, 3.2, 1.64, 0.03, S.chalk, G));
  add(place(text(signText('sign.f05.casks'), 0.2, S.chalkLine), -22.2, 37.64, 2, 2.66), place(digits(418, 0.5, S.chalkLine), -22.1, 37.64, 2, 1.9), place(text(signText('sign.f05.lost'), 0.2, S.chalkLine), -20.6, 37.64, 2, 2.66), place(digits(3, 0.5, 0xf2a0a0), -20.6, 37.64, 2, 1.9));
  for (let k = 0; k < 7; k++) b.push(P(-22.9 + k * 0.14 + (k > 4 ? 0.14 : 0), 1.5, 37.63, 0.03, 0.26, 0.02, S.chalkLine, G));

  // =================================================================================================================
  // THE BARREL CELLAR (far wall): a brick arcade, six racks three tiers high, Batch 41 in the middle, the cooperage.
  // =================================================================================================================
  const AZ = 38, AH = 4.6, arches = [{ from: -29.5, to: -25.5, top: 3.5 }, { from: -19.5, to: -15.5, top: 3.5 }, { from: -2.6, to: 2.6, top: 3.9 }, { from: 5.6, to: 9.6, top: 3.5 }];
  add(partition('x', AZ, -35, 12.8, AH, S.brick, arches, 0.5));
  b.push(P(-11.1, AH, AZ, 47.8, 0.16, 0.7, S.brickDark, G));
  for (let y = 0.5; y < AH; y += 0.5) {
    let from = -35;
    for (const a of [...arches, { from: 12.8, to: 12.8, top: 99 }]) {
      const to = y < a.top + 0.3 ? a.from - 0.25 : a.to + 0.25;
      if (y < a.top + 0.3) { b.push(P((from + to) / 2, y, AZ - 0.255, to - from, 0.03, 0.01, S.mortar, G)); from = a.to + 0.25; }
    }
    if (from < 12.8) b.push(P((from + 12.8) / 2, y, AZ - 0.255, 12.8 - from, 0.03, 0.01, S.mortar, G));
  }
  for (const a of arches) {
    const m = (a.from + a.to) / 2, w = a.to - a.from;
    b.push(P(m, a.top - 0.02, AZ, w + 0.5, 0.3, 0.6, S.brickLight, G), P(m, a.top + 0.36, AZ - 0.27, 0.5, 0.5, 0.06, S.brickLight, G));
    for (const s of [-1, 1]) b.push(P(m + s * (w / 2 + 0.02), 0, AZ, 0.3, a.top, 0.62, S.brickLight, G), P(m + s * (w / 2 - 0.2), a.top - 0.4, AZ, 0.4, 0.4, 0.5, S.brick, G));
    b.push(P(m, a.top + 0.9, AZ - 0.3, 0.14, 0.3, 0.1, BK.ink, G), P(m, a.top + 0.62, AZ - 0.36, 0.3, 0.34, 0.2, S.amber, { shape: 'sphere', ...LIT, detail: true }));
  }
  // Racks: uprights, three shelves, casks two abreast. A few slots are empty; one cask leaks.
  const tiers = [0.14, 1.5, 2.86];
  [-30.2, -24.9, -20.1, -14.9, -10, -5.1].forEach((x, ri) => {
    for (const z of [40.4, 43.3, 46.2, 49.1]) for (const s of [-1, 1]) b.push(P(x + s * 0.92, 0, z, 0.1, 4.1, 0.1, BK.steelDark));
    for (const y of tiers) b.push(P(x, y - 0.14, 44.75, 1.9, 0.14, 8.9, y > 0.2 ? S.woodDark : BK.steelDark));
    b.push(P(x, 4.0, 44.75, 1.94, 0.1, 0.1, BK.steelDark, G), P(x, 0.9, 40.33, 0.5, 0.34, 0.03, S.cream, G));
    add(place(digits(ri + 1, 0.24, BK.ink), x, 40.31, 2, 0.95));
    tiers.forEach((y, t) => {
      for (let k = 0; k < 9; k++) for (const s of [-1, 1]) {
        if (ri === 2 && t === 0 && s === 1 && k === 5) continue; // the slot with the hidden bottle in it
        if (rng.next() < 0.07) continue;
        add(cask(x + s * 0.46, 40.85 + k * 0.96, y, 0.98, rng.next() < 0.25 ? S.oakLight : rng.next() < 0.2 ? S.oakDark : S.oak));
      }
    });
  });
  pickups.push({ kind: 'item', id: 'brew', x: -19.64, z: 45.65, y: -0.4 });
  b.push(P(-13.7, 0.004, 44.6, 1.5, 0.016, 1.1, S.amber, { shape: 'cyl', ...LIT }), P(-14.28, 0.5, 44.7, 0.1, 0.5, 0.06, S.amber, LIT));
  for (const x of [-27.5, -22.5, -17.5, -12.5, -7.5]) { add(lamp(x, 44.5, H, 4.6, 2.6)); b.push(P(x, 0.003, 44.8, 1.2, 0.008, 9, S.floorTile, G)); }
  // Loose things in the aisles: a ladder, a hand truck with a cask, a crate or two.
  b.push(P(-32.9, 0, 44, 0.08, 3.9, 0.08, S.oakDark, G), P(-32.9, 0, 44.5, 0.08, 3.9, 0.08, S.oakDark, G));
  for (let y = 0.4; y < 3.8; y += 0.4) b.push(P(-32.9, y, 44.25, 0.05, 0.05, 0.5, S.oakDark, G));
  add(cask(-27.4, 39.2, 0.12), crate(-12.4, 39.2, 0.8), crate(-7.4, 48.6, 0.9, BK.crateDark));
  b.push(P(-27.4, 0, 39.2, 0.7, 0.12, 0.9, BK.red), P(-27.4, 0.1, 38.75, 0.06, 1.3, 0.06, BK.red, G), P(-27.75, 0.1, 38.75, 0.06, 1.3, 0.06, BK.red, G), P(-27.05, 0.1, 38.75, 0.06, 1.3, 0.06, BK.red, G));
  spawns.push({ kind: 'slug', variant: 0, color: 0x9ad06a, x: -22.5, z: 46 }, { kind: 'slug', variant: 1, color: 0xc8d85a, x: -7.6, z: 45 });
  add(place(board(signLines('sign.f05.slug_free'), 0.22, S.chalkLine, S.chalk), -12.4, AZ - 0.26, 2, 1.5));
  b.push(P(-11.55, 2.02, AZ - 0.32, 0.9, 0.05, 0.03, 0xf2a0a0, G));

  // Batch 41: a tun twice the height of anything else, chained shut, leaking light. Seen from the lift through the arch.
  add(drum(0, 0, 45.4, 5.6, 0.5, S.brickDark), drum(0, 0.5, 45.4, 5.3, 6.6, S.oakDark));
  for (const y of [1.2, 2.9, 4.7, 6.4]) b.push(P(0, y, 45.4, 5.42, 0.2, 5.42, BK.dim, { shape: 'cyl', ghost: true, detail: true }));
  for (const y of [2.0, 3.8, 5.6]) b.push(P(0, y, 45.4, 5.5, 0.12, 5.5, BK.steelLight, { shape: 'cyl', ghost: true, detail: true }));
  for (const [sx, h] of [[-1.3, 4.2], [-0.5, 2.6], [0.9, 5.2], [1.7, 3.3]] as const) b.push(P(sx, 0.8, 45.4 - Math.sqrt(2.65 * 2.65 - sx * sx) - 0.02, 0.07, h, 0.05, S.bad, { ...LIT, detail: true }));
  b.push(P(0, 7.1, 45.4, 4.6, 1.2, 4.6, S.oakDark, { shape: 'dome', ghost: true, detail: true }), P(0, 7.5, 45.4, 0.5, 1.4, 0.5, BK.steelDark, { shape: 'cyl', ghost: true, detail: true }));
  for (let k = 0; k < 4; k++) b.push(P(rng.range(-0.4, 0.4), 9.0 + k * 0.42, 45.4 + rng.range(-0.3, 0.3), 0.4 + k * 0.1, 0.4 + k * 0.1, 0.4 + k * 0.1, S.bad, { shape: 'sphere', ...LIT, detail: true }));
  b.push(P(0.3, 0.004, 42.2, 2.4, 0.02, 1.5, S.bad, { shape: 'cyl', ...LIT }), P(0, 3.05, 42.66, 0.5, 0.6, 0.16, S.brass, { shape: 'round', ghost: true }), P(0, 3.4, 42.6, 0.3, 0.3, 0.08, BK.steelLight, { shape: 'sphere', ghost: true }));
  add(place(board(signLines('sign.f05.batch_41'), 0.34, S.bad, BK.ink, true), 0, 42.72, 2, 4.2), place(board(signLines('sign.f05.do_not_open'), 0.26, S.cream, BK.red), 0, 42.7, 2, 1.45));
  // The way round the back of it is narrow, and somebody left something there.
  pickups.push({ kind: 'star', x: 0, z: 48.75 });
  b.push(P(0.6, 0.004, 48.8, 1.3, 0.016, 0.7, S.bad, { shape: 'cyl', ...LIT }));

  // The cooperage (right end of the cellar): a bench, a cask half raised over a toasting fire, staves, hoops.
  b.push(P(8, 0, 49.0, 5.6, 0.9, 0.9, S.woodDark), P(8, 0.9, 49.0, 5.8, 0.08, 1.0, S.oak), P(8, 1.5, 49.44, 5.4, 1.5, 0.06, S.wood, G));
  for (let i = 0; i < 7; i++) b.push(P(5.9 + i * 0.7, 1.7 + (i % 3) * 0.1, 49.39, 0.08, 0.6 + (i % 2) * 0.3, 0.04, i % 2 ? BK.steelLight : S.oakDark, G), P(5.9 + i * 0.7, 2.4 + (i % 3) * 0.1 + (i % 2) * 0.3, 49.39, 0.2, 0.14, 0.05, BK.steelDark, G));
  b.push(P(6.4, 0.98, 48.9, 0.5, 0.3, 0.3, BK.steelDark), P(9.6, 0.98, 48.9, 0.9, 0.05, 0.5, S.oakLight, G), P(9.7, 1.03, 48.85, 0.9, 0.05, 0.5, S.oakLight, G));
  for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; b.push(P(7.2 + Math.sin(a) * 0.42, 0, 44.2 + Math.cos(a) * 0.42, 0.14, 1.15, 0.14, k % 2 ? S.oakLight : S.oak, G)); }
  b.push(P(7.2, 0, 44.2, 0.8, 0.9, 0.8, S.oak, { shape: 'cyl' }), P(7.2, 0.3, 44.2, 1.02, 0.07, 1.02, BK.dim, { shape: 'cyl', ghost: true }), P(7.2, 0.7, 44.2, 0.5, 0.6, 0.5, S.fire, { shape: 'cone', ...LIT }), P(7.2, 0.8, 44.2, 0.3, 0.7, 0.3, S.ember, { shape: 'cone', ...LIT }));
  for (let k = 0; k < 6; k++) b.push(P(10.9, k * 0.09, 44.6 + (k % 2) * 0.1, 0.2, 0.08, 1.2, k % 2 ? S.oakLight : S.oak, k ? G : {}));
  for (let k = 0; k < 4; k++) b.push(P(11.0, 0.01 + k * 0.05, 46.6, 0.95 - k * 0.05, 0.04, 0.95 - k * 0.05, BK.dim, { shape: 'cyl', ghost: true }));
  add(cask(5.4, 41.2), cask(6.3, 40.8, 0, 1, S.oakLight), cask(5.9, 41.9, 0, 1, S.oakDark), lamp(8, 45, H, 4.8, 4));
  b.push(P(8, 0.004, 45, 4.4, 0.008, 5, 0xb09060, { shape: 'cyl', ghost: true }));
  // On the wall it shares with the pub: hoops on pegs, a row of unfinished cask heads, and the cooper's motto.
  for (const [z, y, d] of [[40.2, 1.5, 1.0], [41.0, 2.3, 0.8], [47.4, 1.6, 0.9], [48.3, 2.4, 1.1], [47.9, 0.9, 0.7]] as const) b.push(P(12.8, y, z, 0.05, d, d, BK.dim, { shape: 'sphere', ghost: true }), P(12.77, y + 0.08, z, 0.05, d - 0.16, d - 0.16, S.wood, { shape: 'sphere', ghost: true }), P(12.78, y + d - 0.04, z, 0.14, 0.05, 0.05, S.brass, G));
  for (let k = 0; k < 4; k++) b.push(P(12.6, 0, 41.9 + k * 0.5, 0.12, 0.84, 0.8, k % 2 ? S.oakLight : S.oak, { shape: 'sphere', ghost: true }));
  add(place(board(signLines('sign.f05.mend_it'), 0.22, S.cream, S.woodDark, false, S.brassDark), 12.84, 44.4, 3, 1.7));
  spawns.push({ kind: 'human', variant: 8, color: 0x6a4a36, x: 8.3, z: 44.2, pose: 'idle', yaw: -Math.PI / 2 });
  pickups.push({ kind: 'weapon', wid: 'wrench', x: 8.6, z: 48.9, y: 0.4 });

  // =================================================================================================================
  // GRAIN AND MASH (near right): the loft over the mill, sacks above and below, the mash tun and its hot water tank.
  // =================================================================================================================
  const LF = 3.6;
  add(deck(24, 34.5, 0.3, 13, LF, S.woodDark, 0.2), stairs(17.2, 12, 1, LF, 2, 0, S.wood));
  for (const [x, z] of [[24.2, 0.6], [24.2, 6.6], [24.2, 10.9], [24.2, 12.85], [29.4, 12.85], [34.3, 12.85], [29.4, 0.6]] as const) b.push(P(x, 0, z, 0.26, LF - 0.2, 0.26, S.woodDark));
  for (const x of [26.6, 29.4, 32]) b.push(P(x, LF - 0.42, 6.6, 0.2, 0.22, 12.6, S.woodDark, G));
  add(railing('z', 24.06, 0.3, 11, LF, S.brass), railing('x', 12.94, 24, 34.5, LF, S.brass));
  // Up top: sacks by the dozen, the hopper, a hoist beam over the edge with a sack on the hook.
  add(sacks(rng, 26.5, 2.2, 6, LF), sacks(rng, 33, 2.4, 6, LF), sacks(rng, 33.2, 9.6, 5, LF), sacks(rng, 26.6, 8.4, 3, LF), sack(28.9, 10.9, LF, 1));
  b.push(P(30, LF, 5.6, 2.0, 1.1, 2.0, BK.steel), P(30, LF + 1.1, 5.6, 2.3, 0.14, 2.3, BK.steelDark, G), P(30, LF + 1.14, 5.6, 1.8, 0.14, 1.8, S.grain, G), P(30, LF + 1.2, 5.6, 1.2, 0.3, 1.2, S.grain, { shape: 'cone', ghost: true }));
  b.push(P(23, 6.7, 6.4, 5, 0.24, 0.24, BK.steelDark, G), P(25.4, LF, 6.4, 0.22, 3.2, 0.22, BK.steelDark), P(21, 5.4, 6.4, 0.04, 1.3, 0.04, BK.ink, G), P(21, 5.2, 6.4, 0.2, 0.24, 0.2, BK.steelLight, G));
  add(sack(21, 6.4, 4.86, 1).map((k) => ({ ...k, ghost: true })));
  b.push(P(27.8, LF, 12.3, 0.9, 0.12, 0.7, BK.steelDark), P(27.8, LF + 0.12, 12.55, 0.1, 0.9, 0.1, BK.steelDark, G), P(27.8, LF + 0.9, 12.5, 0.5, 0.36, 0.08, S.cream, { shape: 'sphere', ghost: true }));
  pickups.push({ kind: 'weapon', wid: 'scatter', x: 33.4, z: 6, y: LF }, { kind: 'item', id: 'bulk', x: 30.5, z: 11.4, y: LF });
  add(lamp(29, 7.4, H, 7.6, 0), lamp(21, 9.4, H, 6.6, 4));
  // Below: the roller mill under the hopper, more sacks on pallets, a cupboard, the grist pipe across to the mash tun.
  b.push(P(30, 0, 5.6, 2.2, 1.5, 1.8, 0x4d6b52), P(30, 1.5, 5.6, 1.4, LF - 1.7, 1.2, BK.steel), P(28.7, 0.5, 5.6, 0.5, 0.7, 0.9, BK.steelDark), P(30, 0.5, 4.66, 0.9, 0.9, 0.08, BK.ink, { shape: 'sphere', ghost: true }), P(30, 0.75, 4.62, 0.4, 0.4, 0.06, S.brass, { shape: 'sphere', ghost: true }));
  b.push(P(30.7, 1.0, 4.68, 0.3, 0.2, 0.03, S.bad, LIT), P(29.4, 1.0, 4.68, 0.16, 0.16, 0.03, BK.red, LIT), P(29, LF - 0.3, 3, 4, 0.06, 0.4, S.amber, LIT), P(29, LF - 0.3, 9.4, 4, 0.06, 0.4, S.amber, LIT));
  for (const [x, z, n] of [[26.6, 2.3, 5], [33.2, 2.6, 6], [33.2, 10.2, 5], [27, 10.4, 3]] as const) { b.push(P(x, 0, z, 3.2, 0.14, 1.2, S.wood)); add(sacks(rng, x, z, n, 0.14)); }
  b.push(P(33.9, 0, 6.4, 1.2, 2.6, 1.6, S.woodDark), P(33.28, 0.2, 6.4, 0.03, 2.2, 1.3, S.wood, G), P(33.26, 1.2, 6.9, 0.04, 0.14, 0.06, S.brass, G));
  b.push(P(23.4, 2.9, 5.6, 11.6, 0.3, 0.3, BK.steelLight, { shape: 'round', ghost: true }), P(17.6, 2.9, 5.9, 0.3, 0.3, 0.9, BK.steelLight, { shape: 'round', ghost: true }));
  // Mash tun: a wide steel tun under a copper dome with a stirrer motor, a hatch glowing, a flue to the roof.
  add(drum(17.6, 0, 7.4, 4.5, 0.4, BK.steelDark), drum(17.6, 0.4, 7.4, 4.3, 2.1, BK.steelLight));
  for (const y of [0.8, 2.2]) b.push(P(17.6, y, 7.4, 4.38, 0.1, 4.38, S.copper, { shape: 'cyl', ghost: true }));
  b.push(P(17.6, 2.5, 7.4, 4.3, 2.4, 4.3, S.copper, { shape: 'dome', ghost: true, detail: true }), P(17.6, 3.55, 7.4, 0.9, 0.7, 0.9, BK.steelDark, { shape: 'cyl', ghost: true }), P(17.6, 4.25, 7.4, 0.5, H - 4.4, 0.5, S.copperDark, { shape: 'cyl', ghost: true, detail: true }));
  b.push(P(17.6, 1.3, 5.22, 0.9, 0.7, 0.1, S.brass, { shape: 'round', ghost: true }), P(17.6, 1.4, 5.17, 0.66, 0.5, 0.04, S.ember, { shape: 'round', ...LIT }), P(16.2, 2.9, 6.2, 0.7, 0.5, 0.5, S.brass, { shape: 'dome', ghost: true }), P(16.2, 3.0, 6.1, 0.4, 0.26, 0.3, S.amber, { shape: 'dome', ...LIT }));
  add(steam(rng, 16.3, 3.5, 6.0, 3, 0.9), tank(22, 2.3, 1.9, 3.2, 0x7fc4d8), desk(13.2, 9.2, 1, 2.4, S.amber));
  b.push(P(20.3, 0.6, 2.3, 1.6, 0.2, 0.2, S.copper, { shape: 'round', ghost: true }));
  spawns.push({ kind: 'human', variant: 3, color: 0xe8e4da, x: 14.3, z: 9.2, pose: 'idle', yaw: -Math.PI / 2 }, { kind: 'human', variant: 8, color: 0xb0603a, x: 27.4, z: 6, y: LF, pose: 'wave', yaw: -Math.PI / 2 });
  // A chalk board by the lobby with the house rule on it, and a first delivery left by the door.
  b.push(P(8.2, 0, 8.6, 1.9, 1.5, 0.12, S.woodDark), P(8.2, 0, 9.0, 1.7, 0.08, 0.6, S.woodDark, G));
  add(place(board(signLines('sign.f05.no'), 0.2, S.chalkLine, S.chalk, false, S.wood), 8.2, 8.54, 2, 0.34));
  add(place(board(signLines('sign.f05.days_since'), 0.24, S.cream, 0x2a1c14, false, S.brassDark), 7.5, 0.04, 0, 3.3));
  b.push(P(7.5, 2.2, 0.06, 1.0, 1.0, 0.08, BK.ink, { ghost: true, detail: true }));
  add(place(digits(0, 0.7, BK.red, { ...LIT, detail: true }), 7.5, 0.12, 0, 2.35));
  for (const x of [6.2, 8.8]) b.push(P(x, 2.3, 0.1, 0.8, 0.8, 0.1, S.copper, { shape: 'sphere', ghost: true, detail: true }), P(x, 1.9, 0.06, 0.08, 0.5, 0.05, S.copperDark, G));
  add(sacks(rng, -8.6, 9.4, 5), cask(-9.9, 8.6), cask(-7.4, 10.8, 0, 1, S.oakLight));

  // =================================================================================================================
  // THE BOTTLING LINE (right): out along one belt, back along the other; rinse, fill, cap, look, label, box.
  // =================================================================================================================
  const BA = 19.5, BB = 27.4, BY = 0.9;
  for (const z of [BA, BB]) {
    b.push(P(23.3, 0, z, 18.6, BY - 0.12, 0.5, BK.steelDark), P(23.3, BY - 0.12, z, 18.6, 0.12, 0.8, BK.steel), P(23.3, BY, z, 18.4, 0.012, 0.56, BK.rubber, G));
    for (const s of [-1, 1]) b.push(P(23.3, BY, z + s * 0.36, 18.6, 0.1, 0.05, BK.steelLight, G));
    for (let x = 14.6; x <= 32; x += 2.9) b.push(P(x, 0, z, 0.3, 0.06, 1.0, BK.ink, G));
  }
  b.push(P(32.9, 0, (BA + BB) / 2, 0.8, BY, BB - BA + 0.8, BK.steel), P(32.9, BY, (BA + BB) / 2, 0.56, 0.012, BB - BA + 0.56, BK.rubber, G), P(33.33, BY, (BA + BB) / 2, 0.05, 0.1, BB - BA + 0.8, BK.steelLight, G));
  // Empties in a jumble on the feed table, then in single file.
  add(drum(14.4, 0, BA, 2.2, BY, BK.steelDark));
  b.push(P(14.4, BY, BA, 2.3, 0.04, 2.3, BK.steelLight, { shape: 'cyl', ghost: true }));
  for (let k = 0; k < 14; k++) { const a = k * 2.4, d = 0.25 + (k % 4) * 0.2; add(bottle(14.4 + Math.sin(a) * d, BY + 0.04, BA + Math.cos(a) * d, false)); }
  for (let x = 15.9; x < 32.6; x += 0.62) {
    const inRinse = x > 16.9 && x < 19.2, inFill = x > 22.5 && x < 25.3, inCap = x > 26.7 && x < 28;
    if (inRinse || inFill || inCap) continue;
    add(bottle(x, BY + 0.012, BA, x > 25));
  }
  for (let z = BA + 0.7; z < BB - 0.3; z += 0.7) add(bottle(32.9, BY + 0.012, z, true));
  for (let x = 31.9; x > 19.6; x -= 0.62) { if (x < 30 && x > 27.6) continue; add(bottle(x, BY + 0.012, BB, true)); }
  // Rinser: a steel tunnel with lit windows.
  b.push(P(18, BY, BA, 2.4, 1.3, 1.3, BK.steelLight, { shape: 'round' }), P(18, BY + 0.5, BA - 0.66, 1.6, 0.5, 0.03, 0x8fd8e8, LIT), P(18, BY + 0.5, BA + 0.66, 1.6, 0.5, 0.03, 0x8fd8e8, LIT), P(18, BY + 1.3, BA, 0.3, 1.6, 0.3, BK.steel, { shape: 'cyl', ghost: true }));
  // Filler: a carousel under a glass header tank of the good stuff.
  add(drum(23.9, 0, BA, 2.6, BY + 0.5, BK.steelDark));
  b.push(P(23.9, BY + 0.5, BA, 2.3, 0.14, 2.3, BK.steelLight, { shape: 'cyl', ghost: true }), P(23.9, BY + 1.6, BA, 0.4, 0.8, 0.4, BK.steel, { shape: 'cyl', ghost: true }), P(23.9, BY + 2.3, BA, 1.9, 1.5, 1.9, S.amber, { shape: 'cyl', ...LIT, detail: true }), P(23.9, BY + 2.24, BA, 2.0, 0.1, 2.0, S.brass, { shape: 'cyl', ghost: true }), P(23.9, BY + 3.8, BA, 2.0, 0.5, 2.0, S.brass, { shape: 'dome', ghost: true }), P(23.9, BY + 4.2, BA, 0.2, H - BY - 4.4, 0.2, S.copper, { shape: 'cyl', ghost: true }));
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; b.push(P(23.9 + Math.sin(a) * 0.95, BY + 1.0, BA + Math.cos(a) * 0.95, 0.07, 1.3, 0.07, BK.steelLight, { shape: 'cyl', ghost: true })); add(bottle(23.9 + Math.sin(a) * 0.95, BY + 0.64, BA + Math.cos(a) * 0.95, k > 3)); }
  // Capper: a press on two posts with a hopper of caps.
  for (const s of [-1, 1]) b.push(P(27.35 + s * 0.55, 0, BA - 0.6, 0.2, 2.6, 0.2, BK.steelDark));
  b.push(P(27.35, 2.2, BA - 0.3, 1.5, 0.5, 1.1, 0x4d6b52), P(27.35, 1.45, BA, 0.24, 0.75, 0.24, BK.steelLight, { shape: 'cyl', ghost: true }), P(27.35, 2.7, BA - 0.3, 1.0, 0.6, 0.8, S.brass, { shape: 'cone', ghost: true }), P(27.9, 2.35, BA + 0.26, 0.16, 0.16, 0.03, BK.red, LIT));
  // Light box: every bottle is looked at against a bright panel. Nobody is looking.
  b.push(P(30.2, BY, BA - 0.7, 1.6, 1.0, 0.2, BK.steelDark), P(30.2, BY + 0.1, BA - 0.59, 1.4, 0.8, 0.03, BK.lampCool, { ...LIT, detail: true }), P(30.2, 0, BA + 1.0, 0.5, 0.5, 0.5, S.wood, { shape: 'cyl' }), P(30.2, 0.5, BA + 1.0, 0.56, 0.08, 0.56, S.leather, { shape: 'cyl', ghost: true }));
  // Labeller on the way back, then the packing bench and pallets of full crates.
  b.push(P(28.8, BY, BB, 2.2, 1.1, 1.2, 0x4d6b52, { shape: 'round' }), P(28.2, BY + 1.1, BB - 0.2, 0.6, 0.5, 0.6, S.label, { shape: 'cyl', ghost: true }), P(29.3, BY + 1.1, BB + 0.1, 0.4, 0.34, 0.4, S.label, { shape: 'cyl', ghost: true }), P(28.8, BY + 0.5, BB - 0.62, 1.2, 0.3, 0.03, S.amber, LIT));
  b.push(P(16.6, 0, BB + 1.6, 4.4, 0.86, 1.2, S.woodDark), P(16.6, 0.86, BB + 1.6, 4.6, 0.08, 1.3, S.oak));
  for (const [x, full] of [[15.2, true], [16.6, true], [18, false]] as const) {
    b.push(P(x, 0.94, BB + 1.6, 0.9, 0.36, 0.6, BK.crate), P(x, 1.3, BB + 1.6, 0.8, 0.012, 0.5, BK.ink, G));
    if (full) for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) b.push(P(x - 0.27 + i * 0.18, 1.2, BB + 1.48 + j * 0.24, 0.05, 0.16, 0.05, S.bottleAmber, { shape: 'cyl', ghost: true }));
  }
  for (const [x, z, n] of [[21.4, 30.4, 3], [23.4, 30.6, 2], [25.6, 30.4, 3], [28, 30.7, 1]] as const) {
    b.push(P(x, 0, z, 1.5, 0.14, 1.3, S.wood));
    for (let k = 0; k < n; k++) b.push(P(x, 0.14 + k * 0.5, z, 1.3, 0.48, 1.1, k % 2 ? BK.crateDark : BK.crate), P(x, 0.3 + k * 0.5, z - 0.556, 0.5, 0.18, 0.012, S.label, G), P(x, 0.14 + k * 0.5, z, 1.34, 0.05, 1.14, BK.crateDark, G));
  }
  // Footbridge over the outward belt: up seven steps, over the bottles, down again.
  const BR = 1.54, bx = 20.4;
  add(stairs(bx, BA - 0.5 - 2.8, 0, BR, 1.3), stairs(bx, BA + 0.5 + 2.8, 2, BR, 1.3), deck(bx - 0.65, bx + 0.65, BA - 0.5, BA + 0.5, BR, BK.steelDark, 0.12));
  for (const s of [-1, 1]) add(railing('z', bx + s * 0.6, BA - 0.5, BA + 0.5, BR));
  add(hazard('x', BA - 1.0, 14, 19.6, 0.24), hazard('x', BA + 1.0, 21.2, 32, 0.24), hazard('x', BB - 1.0, 21.2, 32, 0.24));
  add(lamp(17, 23.4, H, 6.2, 4), lamp(27, 23.4, H, 6.2, 4), lamp(31, 30.4, H, 6.4, 3.4));
  add(pipe('z', 23.9, 1.5, 19, H - 1.6, 0.22, S.copper, H - 0.2));
  spawns.push({ kind: 'human', variant: 6, color: 0x4d6b52, x: 16.6, z: BB + 0.6, pose: 'idle', yaw: 0 }, { kind: 'alien', variant: 0, color: 0xe0a04a, x: 26, z: 23.4 }, { kind: 'human', variant: 5, color: 0xd9803a, x: 29, z: 23.6 });
  pickups.push({ kind: 'item', id: 'turbo', x: 31.2, z: 23.4 }, { kind: 'health', x: bx, z: BA, y: BR });

  // =================================================================================================================
  // THE SUMP (far right corner): the pub. Boards underfoot, beams overhead, a long bar, booths, a fire, darts, a piano.
  // =================================================================================================================
  const PF = 0.12, PX0 = 13, PZ0 = 34, BM = 3.5;
  b.push(P(24, 0, 42, 22, PF, 16, S.plank));
  for (let z = 34.8; z < 50; z += 0.8) b.push(P(24, PF, z, 22, 0.006, 0.03, S.woodDark, G));
  // West wall (panelled, solid); south side: a low wall with posts and two ways in.
  add(partition('z', PX0, PZ0, 50, BM, S.wood, [], 0.3));
  b.push(P(PX0 + 0.17, PF, 42, 0.04, 1.1, 16, S.woodDark, G), P(PX0 + 0.19, PF + 1.1, 42, 0.08, 0.08, 16, S.oak, G), P(PX0 + 0.16, 1.3, 42, 0.02, 2.1, 16, 0x6d3b3a, G));
  add(lowWall(PZ0, PX0, 35, [[16.6, 20.4], [26.8, 30]]));
  // Beams: a frame at BM on posts, joists across it, lamps hung low from the joists.
  for (const x of [PX0, 16.5, 20.5, 26.7, 30.1, 34.8]) b.push(P(x, 0, PZ0, 0.3, BM, 0.3, S.woodDark));
  for (const z of [PZ0, 39.3, 44.6, 49.85]) b.push(P(24, BM, z, 22.3, 0.34, 0.3, S.woodDark, G));
  for (const x of [PX0, 18.5, 24, 29.5, 34.85]) b.push(P(x, BM + 0.02, 42, 0.26, 0.3, 16.2, S.woodDark, G));
  for (const [x, z] of [[18.5, 39.3], [24, 39.3], [29.5, 39.3], [18.5, 44.6], [29.5, 44.6], [24, 44.6]] as const) b.push(P(x, 2.7, z, 0.03, 0.8, 0.03, BK.ink, G), P(x, 2.42, z, 0.5, 0.3, 0.5, 0x2f5a44, { shape: 'cone', ghost: true, detail: true }), P(x, 2.36, z, 0.26, 0.2, 0.26, S.ember, { shape: 'sphere', ...LIT, detail: true }));
  // The sign over the door, lit, and a mug on a bracket.
  add(place(board(signLines('sign.f05.the_sump'), 0.44, S.amber, 0x2a1c14, true, S.brassDark), 18.5, PZ0 - 0.2, 2, BM + 0.5));
  b.push(P(22.6, BM + 0.6, PZ0 - 0.25, 0.5, 0.66, 0.36, S.amber, { shape: 'cyl', ...LIT, detail: true }), P(22.6, BM + 1.26, PZ0 - 0.25, 0.56, 0.2, 0.42, S.cream, { shape: 'dome', ghost: true, detail: true }), P(22.95, BM + 0.72, PZ0 - 0.25, 0.24, 0.4, 0.1, S.brass, { shape: 'round', ghost: true }));
  // The bar: back bar with shelves of bottles and a mirror, the counter with taps, a brass foot rail, six stools.
  const BZ = 46.8, top = PF + 1.1;
  b.push(P(24.6, PF, 49.15, 14.8, 1.0, 0.7, S.woodDark), P(24.6, PF + 1.0, 49.15, 15, 0.06, 0.8, S.oak, G), P(24.6, PF + 1.3, 49.47, 14.6, 2.0, 0.06, S.woodDark, G), P(24.6, PF + 1.45, 49.43, 6, 1.5, 0.03, 0x9fb7b0, G));
  for (const [k, y] of [1.62, 2.14, 2.66].entries()) {
    b.push(P(24.6, PF + y, 49.3, 14.6, 0.05, 0.36, S.oak, G));
    for (let x = 17.6; x <= 31.6; x += 0.34) {
      if (rng.next() < 0.16) continue;
      const c = rng.pick([S.amber, S.ember, 0x9dff5a, 0xff7a6a, 0x8fd8e8, 0xd9a0ff, S.bottle, S.bottleAmber] as const), h = rng.range(0.22, 0.36), lit = c !== S.bottle && c !== S.bottleAmber && (k + Math.round(x * 3)) % 2 === 0;
      b.push(P(x, PF + y + 0.05, 49.3, 0.1, h, 0.1, c, { shape: 'cyl', ghost: true, glow: lit }), P(x, PF + y + 0.05 + h, 49.3, 0.04, 0.09, 0.04, c, { shape: 'cyl', ghost: true }));
    }
  }
  b.push(P(24.6, PF + 3.3, 49.3, 15, 0.14, 0.5, S.oak, G), P(24.6, PF + 3.18, 49.12, 14.4, 0.05, 0.06, S.amber, { ...LIT, detail: true }));
  for (const x of [18.6, 24.6, 30.6]) add(cask(x, 49.1, PF + 1.06, 0.7, S.oakLight).map((k) => ({ ...k, ghost: true })));
  b.push(P(23.9, PF, BZ, 13, 1.04, 0.7, S.wood), P(23.9, PF + 1.04, BZ, 13.4, 0.07, 0.96, S.oakDark), P(30.15, PF, 48.0, 0.5, 1.04, 1.7, S.wood), P(30.15, PF + 1.04, 48.0, 0.7, 0.07, 1.8, S.oakDark));
  for (let x = 18; x <= 30; x += 1.2) b.push(P(x, PF + 0.14, BZ - 0.36, 1.0, 0.76, 0.02, S.woodDark, G));
  b.push(P(23.9, PF + 0.2, BZ - 0.5, 12.8, 0.07, 0.07, S.brass, { shape: 'round', ghost: true }), P(23.9, PF + 1.0, BZ - 0.47, 13.2, 0.05, 0.03, S.brass, G));
  for (const x of [20.6, 24.6, 28.6]) {
    b.push(P(x, top + 0.07, BZ + 0.12, 0.5, 0.42, 0.16, S.brass, { shape: 'round', ghost: true }));
    for (const [dx, c] of [[-0.15, S.ember], [0, BK.red], [0.15, 0x9dff5a]] as const) b.push(P(x + dx, top + 0.49, BZ + 0.12, 0.06, 0.24, 0.06, c, { shape: 'round', ...LIT }));
  }
  add(pint(19.3, top + 0.07, BZ - 0.1), pint(21.4, top + 0.07, BZ - 0.16), pint(27.2, top + 0.07, BZ - 0.12), pint(27.5, top + 0.07, BZ - 0.02), pint(29.4, top + 0.07, BZ - 0.14));
  b.push(P(23.2, top + 0.07, BZ - 0.1, 0.3, 0.06, 0.3, S.cream, { shape: 'cyl', ghost: true }), P(25.9, top + 0.07, BZ + 0.2, 0.5, 0.04, 0.3, S.cream, G), P(29.9, top + 0.07, BZ + 0.1, 0.4, 0.3, 0.3, BK.ink, G), P(29.9, top + 0.2, BZ - 0.06, 0.3, 0.12, 0.02, S.bad, LIT));
  for (const x of [19, 21, 23, 25, 27, 29]) add(stool(x, BZ - 0.95, PF));
  spawns.push({ kind: 'human', variant: 6, color: 0x7d2f2a, x: 24.6, z: 47.95, y: PF, pose: 'idle', yaw: Math.PI });
  spawns.push({ kind: 'human', variant: 7, color: 0x3d4a6a, x: 21, z: BZ - 0.95, y: PF + 0.79, pose: 'sit', yaw: 0 }, { kind: 'alien', variant: 1, color: 0xb48cff, x: 27, z: BZ - 0.95, y: PF + 0.79, pose: 'sit', yaw: 0 }, { kind: 'human', variant: 1, color: 0x4a7ab0, x: 28.1, z: BZ - 1.3, y: PF, pose: 'talk', yaw: -1.2 });
  pickups.push({ kind: 'item', id: 'brew', x: 23.2, z: BZ - 0.1, y: top - 0.5 }, { kind: 'item', id: 'brew', x: 18.2, z: 48.1, y: PF });
  // Booths on the east wall either side of the fire: high-backed leather benches, a table, a lamp, pints.
  const booth = (z0: number): void => {
    for (const s of [-1, 1]) {
      b.push(P(33.3, PF, z0 + s * 1.0, 2.6, 0.46, 0.6, S.leather), P(33.3, PF, z0 + s * 1.32, 2.6, 1.5, 0.14, S.woodDark), P(33.3, PF + 0.5, z0 + s * 1.22, 2.5, 0.9, 0.1, S.leatherDark, { shape: 'round', ghost: true }));
      b.push(P(33.3, PF + 1.5, z0 + s * 1.32, 2.7, 0.08, 0.2, S.oak, G));
    }
    b.push(P(33.4, PF, z0, 0.14, 0.7, 0.14, S.woodDark), P(33.3, PF + 0.7, z0, 2.4, 0.07, 0.8, S.oak), P(34.4, PF + 1.9, z0, 0.1, 0.3, 0.3, S.ember, { shape: 'sphere', ...LIT, detail: true }), P(34.45, PF + 1.8, z0, 0.06, 0.1, 0.4, S.brass, G));
    add(pint(32.8, PF + 0.77, z0 - 0.15), pint(33.6, PF + 0.77, z0 + 0.2));
  };
  booth(36.0); booth(44.8);
  spawns.push({ kind: 'alien', variant: 0, color: 0x6ac8b0, x: 33, z: 35.05, y: PF + 0.46, pose: 'sit', yaw: 0 }, { kind: 'human', variant: 0, color: 0xc85a8a, x: 33.4, z: 36.95, y: PF + 0.46, pose: 'sit', yaw: Math.PI });
  pickups.push({ kind: 'health', x: 32.7, z: 44.8, y: PF + 0.2 });
  // The fire: a brick breast to the roof, a glowing hearth, a mantel with a clock that has stopped, two armchairs.
  b.push(P(34.2, 0, 41.4, 1.4, H - 0.9, 3.4, S.brick), P(33.56, PF, 41.4, 0.3, 1.5, 2.0, 0x1c1210, G), P(33.48, PF + 1.56, 41.4, 0.46, 0.14, 3.0, S.oakDark, G), P(33.5, PF, 41.4, 1.0, 0.1, 2.6, S.brickDark, G));
  for (const [dz, s, c] of [[-0.5, 0.5, S.fire], [0, 0.8, S.fire], [0.45, 0.55, S.fire], [-0.2, 0.5, S.ember], [0.25, 0.4, S.ember]] as const) b.push(P(33.3, PF + 0.12, 41.4 + dz, 0.3, s, 0.34, c, { shape: 'cone', ...LIT, detail: true }));
  b.push(P(33.3, PF + 0.1, 41.4, 0.3, 0.14, 1.4, S.woodDark, { shape: 'round', ghost: true }), P(32.6, PF + 0.004, 41.4, 2.4, 0.008, 3.4, 0xc8743a, { shape: 'cyl', ghost: true }));
  b.push(P(33.48, PF + 1.7, 41.4, 0.2, 0.44, 0.34, S.brass, { shape: 'round', ghost: true }), P(33.37, PF + 1.8, 41.4, 0.02, 0.26, 0.26, S.cream, { shape: 'sphere', ghost: true }), P(33.48, PF + 1.7, 40.4, 0.14, 0.3, 0.14, S.bottle, { shape: 'cyl', ghost: true }), P(33.48, PF + 1.7, 42.5, 0.2, 0.2, 0.2, S.copper, { shape: 'sphere', ghost: true }));
  for (let y = 0.6; y < H - 1; y += 0.5) b.push(P(33.49, y, 41.4, 0.01, 0.03, 3.4, S.mortar, G));
  for (const dz of [-1.5, 1.5]) {
    b.push(P(31.4, PF, 41.4 + dz, 0.9, 0.44, 0.9, S.felt, { shape: 'round' }), P(31.0, PF + 0.3, 41.4 + dz, 0.24, 0.9, 0.9, S.felt, { shape: 'round' }));
    for (const s of [-1, 1]) b.push(P(31.45, PF + 0.3, 41.4 + dz + s * 0.45, 0.8, 0.36, 0.18, 0x254a38, { shape: 'round', ghost: true }));
  }
  b.push(P(30.2, PF, 41.4, 3.6, 0.012, 4.6, 0x7d2f2a, G), P(30.2, PF + 0.004, 41.4, 3.0, 0.012, 4.0, 0x9a4a3a, G), P(30.2, PF + 0.008, 41.4, 1.6, 0.012, 2.4, S.brassDark, G));
  spawns.push({ kind: 'human', variant: 4, color: 0x8a6ab0, x: 31.45, z: 39.9, y: PF + 0.44, pose: 'sit', yaw: Math.PI / 2 });
  // Tables in the middle of the room.
  for (const [x, z] of [[18.6, 38.2], [24.2, 37.6], [23.2, 42.6]] as const) {
    add(roundTable(x, z, PF), chair(x - 0.95, z, 1, PF), chair(x + 0.95, z, 3, PF), chair(x, z + 0.95, 2, PF));
    add(pint(x - 0.25, PF + 0.76, z + 0.1), pint(x + 0.2, PF + 0.76, z - 0.2));
  }
  spawns.push({ kind: 'human', variant: 9, color: 0x5a8a4a, x: 24.2, z: 38.55, y: PF + 0.46, pose: 'sit', yaw: Math.PI }, { kind: 'wizard', variant: 0, color: 0x3d4a8a, x: 23.25, z: 37.6, y: PF + 0.46, pose: 'sit', yaw: Math.PI / 2 });
  // Darts on the west wall: the board in a cabinet, a chalk score, a brass line to stand behind, one dart in the beam.
  const DZ = 44;
  b.push(P(PX0 + 0.22, 1.2, DZ, 0.12, 1.5, 1.5, S.woodDark, G), P(PX0 + 0.3, 1.5, DZ, 0.06, 0.9, 0.9, BK.ink, { shape: 'sphere', ghost: true }), P(PX0 + 0.31, 1.6, DZ, 0.07, 0.7, 0.7, S.cream, { shape: 'sphere', ghost: true }), P(PX0 + 0.32, 1.7, DZ, 0.08, 0.5, 0.5, S.felt, { shape: 'sphere', ghost: true }), P(PX0 + 0.33, 1.8, DZ, 0.09, 0.3, 0.3, S.cream, { shape: 'sphere', ghost: true }), P(PX0 + 0.34, 1.89, DZ, 0.1, 0.12, 0.12, BK.red, { shape: 'sphere', ghost: true }));
  for (const [y, dz] of [[1.98, 0.05], [1.7, -0.22], [2.2, 0.26], [2.9, 0.9]] as const) b.push(P(PX0 + 0.44, y, DZ + dz, 0.22, 0.025, 0.025, BK.steelLight, G), P(PX0 + 0.58, y - 0.03, DZ + dz, 0.1, 0.09, 0.02, BK.red, G));
  for (const s of [-1, 1]) b.push(P(PX0 + 0.24, 1.2, DZ + s * 1.12, 0.06, 1.5, 0.7, S.wood, G), P(PX0 + 0.28, 1.3, DZ + s * 1.12, 0.02, 1.3, 0.56, S.chalk, G));
  add(place(digits(41, 0.3, S.chalkLine), PX0 + 0.3, DZ - 1.12, 1, 2.1), place(digits(7, 0.3, S.chalkLine), PX0 + 0.3, DZ + 1.12, 1, 2.1), place(text(signText('sign.f05.us'), 0.12, S.chalkLine), PX0 + 0.3, DZ - 1.12, 1, 1.75), place(text(signText('sign.f05.it'), 0.12, S.chalkLine), PX0 + 0.3, DZ + 1.12, 1, 1.75));
  b.push(P(15.6, PF, DZ, 0.08, 0.012, 1.2, S.brass, G), P(PX0 + 0.5, 2.9, DZ, 0.5, 0.12, 0.6, 0x2f5a44, G), P(PX0 + 0.5, 2.86, DZ, 0.3, 0.05, 0.4, S.ember, LIT));
  spawns.push({ kind: 'human', variant: 7, color: 0xd9803a, x: 15.9, z: DZ, y: PF, pose: 'wave', yaw: -Math.PI / 2 }, { kind: 'slug', variant: 1, color: 0xe0a0c0, x: 15.4, z: 46.6, y: PF, pose: 'idle', yaw: -2.2 });
  // The piano by the door, and who plays it.
  b.push(P(PX0 + 0.55, PF, 37.2, 0.7, 1.3, 1.6, 0x2a1c14), P(PX0 + 1.0, PF + 0.72, 37.2, 0.34, 0.08, 1.5, 0x2a1c14), P(PX0 + 1.02, PF + 0.8, 37.2, 0.26, 0.02, 1.4, S.cream, G), P(PX0 + 0.55, PF + 1.3, 37.2, 0.8, 0.05, 1.7, S.woodDark, G));
  for (let k = 0; k < 9; k++) b.push(P(PX0 + 0.96, PF + 0.82, 36.6 + k * 0.15, 0.14, 0.02, 0.05, BK.ink, G));
  b.push(P(PX0 + 0.6, PF + 1.35, 36.8, 0.16, 0.3, 0.16, S.brass, { shape: 'cyl', ghost: true }), P(PX0 + 0.6, PF + 1.65, 36.8, 0.1, 0.12, 0.1, S.ember, { shape: 'cone', ...LIT }));
  add(pint(PX0 + 0.5, PF + 1.35, 37.6), stool(PX0 + 1.75, 37.2, PF));
  spawns.push({ kind: 'alien', variant: 2, color: 0xff8f6a, x: PX0 + 1.75, z: 37.2, y: PF + 0.79, pose: 'sit', yaw: -Math.PI / 2 });
  // Pictures, a coat stand.
  for (const [z, c] of [[39.6, 0x4a7ab0], [41.2, S.felt], [47.6, 0x8a6ab0]] as const) b.push(P(PX0 + 0.2, 1.7, z, 0.05, 0.8, 1.0, S.brassDark, G), P(PX0 + 0.23, 1.78, z, 0.02, 0.64, 0.84, c, G), P(PX0 + 0.245, 1.84, z + 0.1, 0.012, 0.3, 0.34, S.cream, { shape: 'sphere', ghost: true }));
  b.push(P(14.2, PF, 48.9, 0.4, 0.06, 0.4, S.woodDark, { shape: 'cyl', ghost: true }), P(14.2, PF, 48.9, 0.07, 1.9, 0.07, S.woodDark, { shape: 'cyl' }), P(14.2, PF + 1.5, 48.9, 0.5, 0.5, 0.34, 0x4a7ab0, { shape: 'round', ghost: true }), P(14.2, PF + 1.9, 48.9, 0.4, 0.16, 0.4, 0x3d2a1c, { shape: 'dome', ghost: true }));
  // Outside the pub door: a barrel table, kegs, the way in marked with two brass lamps.
  add(cask(22.9, 33.0, 0, 1.1, S.oakDark), pint(22.9, 1.1, 33.0), cask(25.4, 32.8, 0, 0.6), cask(24.4, 32.2, 0, 0.6, S.oakLight));
  for (const x of [16.2, 20.8]) b.push(P(x, 0, 33.4, 0.24, 0.9, 0.24, S.brassDark, { shape: 'cyl' }), P(x, 0.9, 33.4, 0.3, 0.3, 0.3, S.amber, { shape: 'sphere', ...LIT, detail: true }));

  // Wall dressing round the hall: copper pans, hop garlands on the lift wall, risers for the steam main.
  for (const z of [17, 20.4, 30, 33.4]) for (const s of [-1, 1]) {
    if (s > 0 && z > 28) continue;
    b.push(P(s * 34.9, 3.2, z, 0.12, 1.0, 1.0, S.copper, { shape: 'sphere', ghost: true, detail: true }), P(s * 34.86, 2.5, z, 0.06, 0.8, 0.08, S.copperDark, G));
  }
  for (let x = -33; x <= -9; x += 1.6) b.push(P(x, 5.3 + Math.abs(Math.sin(x * 0.98)) * 0.5, 0.2, 0.9, 0.7, 0.3, x % 3 < -1.5 ? 0x5a8a4a : 0x6f9a4a, { shape: 'sphere', ghost: true, detail: true }));
  add(riser(-34.3, 24.2, 0, H - 1.7, 0.4, S.copper), riser(34.3, 24.2, 0, H - 1.7, 0.4, S.copper));

  return {
    blocks: b, spawns, pickups,
    rides: [{ kind: 'board', x: 12.8, z: 31.6, yaw: 0 }],
    blurb: 'bunker.still.blurb',
    light: { sky: 0x120b08, ambient: 0xd8a877, ambientK: 0.82, bounce: 0x3d2619, key: 0xffd6a0, keyK: 0.5 },
  };
}
