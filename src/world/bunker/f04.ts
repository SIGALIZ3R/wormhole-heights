import type { Rng } from '../../core/rng';
import type { Block } from '../blocks';
import { bench, drum, type Q } from '../kit';
import { BK, G, LIT, P, barrel, ceilingLamp, crate, crates, digits, lightStrip, lockers, panel, partition, pipe, place, rack, railing, riser, stairs, tank, console as desk, type FloorContent, type FloorKit, type FloorPickup, type FloorSpawn } from './kit';
import { signLines, signText } from '../../i18n';

/**
 * B4, The Menagerie: a zoo for things that followed the heroes home.
 *
 * Coordinates are local: the lift door is at the origin, +z runs into the hall (x -35..35, z 0..50). See ../bunker.ts.
 * What is where ('left' is -x and 'right' is +x on the plan; walking out of the lift, -x is on your right hand):
 *   straight ahead   turnstiles, then PEN 5: the zero-g tank in the middle of the hall (0, 24), its tenants adrift
 *   far wall         PENS 1 to 4 behind bars: ice, desert, swamp, lava rock, each with its own sky and its own residents
 *   in front of them a keepers' gallery 3.4 m up, the whole width of the hall, with stairs at x -26 and 26
 *   left             PEN 6, the petting pen (over the stile), the souvenir cart; by the lift wall PEN 7, which is empty
 *   right            the ticket booth, the nursery (a walled room in the corner), the feeding station, the keeper's desk
 * The pens' fronts are bars from kerb to header: residents stay in, visitors stay out, and a rail keeps hands out of reach.
 */

const H = 11;
const GY = 3.4;
/** Where the four big pens start (their fronts) and the hall's back wall. */
const PZ = 39, BACK = 50;
/** Menagerie colours: warm dark tile and brass, and each pen's own. */
const M = {
  floor: 0x64564a, wall: 0x776b60, tile: 0x7d6a58, tileLight: 0x94806a, tileDark: 0x4e4239, brass: 0xc89b3c, amber: 0xf2c84b,
  bar: 0x34333a, barLight: 0x5d5c66, wood: 0x8f6843, woodDark: 0x664830, straw: 0xd9c26a, strawDark: 0xb39748, cream: 0xefe6d0, red: 0xd9534c, dim: 0x3b3d47,
  ice: 0xdcefff, iceBlue: 0xa8dcff, iceDeep: 0x6fb4e8, snow: 0xf4fbff, frost: 0x7fd4ff, frostSky: 0x1d3360,
  sand: 0xd9b77a, sandDark: 0xbd975a, mesa: 0xb5603a, mesaDark: 0x8a4630, cactus: 0x3fae8c, sun: 0xffb050, duskA: 0xd9703a, duskB: 0x6c3a78, bone: 0xece6d4,
  mud: 0x3d4a32, murk: 0x3f7a4a, swampLeaf: 0x2a6340, swampSky: 0x10302c, spore: 0xb6f25a, bark: 0x4a3a30,
  basalt: 0x2a2428, basaltLight: 0x4a3e44, lava: 0xff6a1e, lavaHot: 0xffc04a, lavaSky: 0x3a1210,
  zero: 0xb48cff, zeroPale: 0xe6d8ff, zeroDeep: 0x2a1a4a, pink: 0xff7ab8, teal: 0x3fae9c, lime: 0x9fd95a, yellow: 0xf2cf4e, white: 0xe9ece6,
} as const;

type X = Partial<Block>;
type Icon = 'snow' | 'sun' | 'drop' | 'flame' | 'ring' | 'paw' | 'skull';
const ball = (x: number, y0: number, z: number, w: number, h: number, d: number, c: number, e: X = G): Block => P(x, y0, z, w, h, d, c, { shape: 'sphere', ...e });
const cone = (x: number, y0: number, z: number, w: number, h: number, c: number, e: X = G): Block => P(x, y0, z, w, h, w, c, { shape: 'cone', ...e });
const cyl = (x: number, y0: number, z: number, dia: number, h: number, c: number, e: X = {}): Block => P(x, y0, z, dia, h, dia, c, { shape: 'cyl', ...e });
const soft = (x: number, y0: number, z: number, w: number, h: number, d: number, c: number, e: X = {}): Block => P(x, y0, z, w, h, d, c, { shape: 'round', ...e });
const dome = (x: number, y0: number, z: number, w: number, h: number, c: number, e: X = G): Block => P(x, y0, z, w, h, w, c, { shape: 'dome', ...e });
const decal = (x: number, z: number, w: number, d: number, c: number, layer = 1, e: X = G): Block => P(x, 0.012 * layer, z, w, 0.012, d, c, { ...e });

/** Upright bars along x or z from a to b, standing on y0: what keeps a pen shut. Solid, one block a bar. `skip` leaves a gap. */
function bars(axis: 'x' | 'z', at: number, a: number, b: number, y0: number, h: number, skip?: (t: number) => boolean, c: number = M.bar): Block[] {
  const out: Block[] = [], n = Math.max(1, Math.round((b - a) / 0.45));
  for (let i = 0; i <= n; i++) {
    const t = a + ((b - a) * i) / n;
    if (skip?.(t)) continue;
    out.push(axis === 'x' ? P(t, y0, at, 0.09, h, 0.09, c) : P(at, y0, t, 0.09, h, 0.09, c));
  }
  return out;
}

/** A pictogram `s` across, flat on the plane z = 0 and facing +z, its foot at y = 0: there is no lettering down here. */
function icon(kind: Icon, s: number, c: number): Block[] {
  const f = (shape: Block['shape'], x: number, y0: number, w: number, h: number, col: number = c, z = 0.03): Block => P(x, y0, z, w, h, 0.03, col, { shape, ghost: true, glow: true });
  if (kind === 'snow') return [f('box', 0, 0, s * 0.13, s), f('box', 0, s * 0.435, s, s * 0.13), ...[-1, 1].flatMap((i) => [-1, 1].map((j) => f('sphere', i * s * 0.3, s * 0.5 + j * s * 0.3 - s * 0.09, s * 0.18, s * 0.18)))];
  if (kind === 'sun') return [f('sphere', 0, s * 0.22, s * 0.56, s * 0.56), f('box', 0, 0, s * 0.1, s * 0.16), f('box', 0, s * 0.84, s * 0.1, s * 0.16), f('box', -s * 0.42, s * 0.45, s * 0.16, s * 0.1), f('box', s * 0.42, s * 0.45, s * 0.16, s * 0.1)];
  if (kind === 'drop') return [f('sphere', 0, 0, s * 0.62, s * 0.62), f('cone', 0, s * 0.36, s * 0.5, s * 0.64)];
  if (kind === 'flame') return [f('cone', 0, 0, s * 0.66, s), f('sphere', 0, 0, s * 0.66, s * 0.4), f('cone', 0, s * 0.04, s * 0.32, s * 0.56, M.lavaHot, 0.05)];
  if (kind === 'ring') return [f('sphere', 0, 0, s, s), f('sphere', 0, s * 0.17, s * 0.66, s * 0.66, BK.ink, 0.045), f('sphere', s * 0.1, s * 0.4, s * 0.2, s * 0.2, c, 0.06)];
  if (kind === 'paw') return [f('sphere', 0, 0, s * 0.6, s * 0.5), f('sphere', -s * 0.3, s * 0.5, s * 0.24, s * 0.3), f('sphere', 0, s * 0.62, s * 0.24, s * 0.3), f('sphere', s * 0.3, s * 0.5, s * 0.24, s * 0.3)];
  return [f('sphere', 0, s * 0.25, s * 0.8, s * 0.75, M.bone), f('box', 0, 0, s * 0.44, s * 0.36, M.bone), f('sphere', -s * 0.17, s * 0.5, s * 0.22, s * 0.24, BK.ink, 0.05), f('sphere', s * 0.17, s * 0.5, s * 0.22, s * 0.24, BK.ink, 0.05), f('box', 0, s * 0.02, s * 0.05, s * 0.2, BK.ink, 0.05)];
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
  '.': '000000000000010', ',': '000000000010100', '!': '010010010000010', '?': '110001010000010', '-': '000000111000000', ':': '000010000010000',
};

/**
 * A notice: lines of capitals `size` tall, lit, on a board whose back is on the plane through (x, z), facing q, bottom at y0.
 * Never collides: hang it on something that does. One block for every run of pixels, so keep notices short.
 */
function sign(lines: readonly string[], size: number, x: number, y0: number, z: number, q: Q, ink: number, back: number = BK.ink): Block[] {
  const px = size / 5, lh = size * 1.6, w = Math.max(...lines.map((l) => l.length * 4 - 1)) * px + size * 1.4, h = lines.length * lh + size * 0.6;
  const out = [P(0, 0, 0.03, w, h, 0.06, back, G)];
  lines.forEach((l, li) => {
    const yb = h - size * 1.5 - li * lh, x0 = (-(l.length * 4 - 1) * px) / 2;
    [...l].forEach((ch, ci) => {
      const g = FONT[ch];
      if (!g) return;
      for (let rr = 0; rr < 5; rr++) for (let c = 0; c < 3;) {
        if (g[rr * 3 + c] !== '1') { c++; continue; }
        let e = c;
        while (e < 3 && g[rr * 3 + e] === '1') e++;
        out.push(P(x0 + (ci * 4 + (c + e) / 2) * px, yb + (4 - rr) * px, 0.07, (e - c) * px, px, 0.02, ink, LIT));
        c = e;
      }
    });
  });
  return place(out, x, z, q, y0);
}

/** A pen's plate, facing +z with its foot at y = 0: the pen's number, what is in it, and how many of five it will take off you. */
function plate(id: number, kind: Icon, c: number, danger: number, s = 1): Block[] {
  const out = [P(0, 0, 0, 1.7 * s, 1.05 * s, 0.06, BK.ink, G), P(0, 0.03 * s, 0.022, 1.62 * s, 0.03 * s, 0.03, c, LIT), P(0, 0.99 * s, 0.022, 1.62 * s, 0.03 * s, 0.03, c, LIT)];
  out.push(...place(digits(id, 0.6 * s, c, LIT), -0.46 * s, 0.035, 0, 0.3 * s), ...place(icon(kind, 0.5 * s, c), 0.36 * s, 0.03, 0, 0.36 * s));
  for (let k = 0; k < 5; k++) out.push(P((-0.6 + k * 0.3) * s, 0.11 * s, 0.04, 0.22 * s, 0.1 * s, 0.02, k < danger ? M.red : M.dim, k < danger ? LIT : G));
  return out;
}

/** A framed picture of something on a wall, facing q with its back on the plane through (x, z): a keeper's favourites. */
function poster(x: number, y0: number, z: number, q: Q, field: number, hide: number, eyes = 2): Block[] {
  const out = [P(0, 0, 0.03, 1.5, 1.9, 0.06, M.woodDark, G), P(0, 0.1, 0.05, 1.3, 1.7, 0.04, field, G), ball(0, 0.25, 0.07, 0.9, 0.8, 0.05, hide), ball(0, 0.85, 0.07, 0.6, 0.55, 0.05, hide)];
  for (let i = 0; i < eyes; i++) out.push(ball((i - (eyes - 1) / 2) * 0.22, 1.08, 0.09, 0.16, 0.18, 0.04, M.white), ball((i - (eyes - 1) / 2) * 0.22, 1.12, 0.1, 0.07, 0.08, 0.04, BK.ink));
  out.push(P(0, 0.14, 0.08, 0.7, 0.06, 0.02, M.cream, G));
  return place(out, x, z, q, y0);
}

/** A lamp on a stand with a hot orange bulb: what keeps eggs and lizards happy. The post is solid. */
const heatLamp = (x: number, z: number, h = 2.2, dx = 0.5): Block[] => [P(x, 0, z, 0.08, h, 0.08, BK.steelDark), soft(x + dx / 2, h - 0.06, z, Math.abs(dx) + 0.08, 0.07, 0.07, BK.steelDark, G), cone(x + dx, h - 0.4, z, 0.5, 0.34, BK.steelDark), cyl(x + dx, h - 0.44, z, 0.34, 0.05, M.sun, LIT)];

/** An egg on y0: `s` tall, speckled. */
const egg = (x: number, z: number, y0: number, s: number, c: number, spot: number): Block[] => [ball(x, y0, z, s * 0.74, s, s * 0.74, c), ball(x + s * 0.2, y0 + s * 0.5, z - s * 0.26, s * 0.2, s * 0.2, s * 0.12, spot), ball(x - s * 0.22, y0 + s * 0.3, z - s * 0.22, s * 0.16, s * 0.16, s * 0.12, spot), ball(x + s * 0.02, y0 + s * 0.74, z - s * 0.18, s * 0.14, s * 0.14, s * 0.1, spot)];

/** A plush of nothing in particular: two blobs and two eyes, facing q. */
const plush = (x: number, y0: number, z: number, s: number, c: number): Block[] => [ball(x, y0, z, s, s * 0.8, s, c), ball(x, y0 + s * 0.6, z, s * 0.7, s * 0.6, s * 0.7, c), ball(x - s * 0.14, y0 + s * 0.9, z - s * 0.3, s * 0.14, s * 0.14, s * 0.1, BK.ink), ball(x + s * 0.14, y0 + s * 0.9, z - s * 0.3, s * 0.14, s * 0.14, s * 0.1, BK.ink)];

// --- The four big pens ------------------------------------------------------------------------------------------------

interface Pen { id: number; x0: number; x1: number; kind: Icon; color: number; ground: number; sky: number; danger: number; name: string; note: readonly string[] }
const PENS: readonly Pen[] = [
  { id: 1, x0: -35, x1: -17.5, kind: 'snow', color: M.frost, ground: M.ice, sky: M.frostSky, danger: 3, name: signText('sign.f04.frost_slugs'), note: signLines('sign.f04.do_not_tap_the_bars') },
  { id: 2, x0: -17.5, x1: 0, kind: 'sun', color: M.sun, ground: M.sand, sky: M.duskB, danger: 1, name: signText('sign.f04.dune_stalkers'), note: signLines('sign.f04.please_do_not') },
  { id: 3, x0: 0, x1: 17.5, kind: 'drop', color: M.spore, ground: M.mud, sky: M.swampSky, danger: 2, name: signText('sign.f04.bog_blobs'), note: signLines('sign.f04.the_eyes_at_the_back') },
  { id: 4, x0: 17.5, x1: 35, kind: 'flame', color: M.lava, ground: M.basalt, sky: M.lavaSky, danger: 5, name: signText('sign.f04.cinder_bots'), note: signLines('sign.f04.keep_all_of_your') },
];

/** What every big pen has: ground, a painted sky, bars, a header with its number, a rail to stand at with its plate, lamps of its colour. */
function penShell(p: Pen): Block[] {
  const xm = (p.x0 + p.x1) / 2, a = p.x0 + (p.x0 < -34 ? 0 : 0.3), b = p.x1 - (p.x1 > 34 ? 0 : 0.3), w = b - a, out: Block[] = [];
  out.push(P((a + b) / 2, 0, (PZ + BACK) / 2 + 0.1, w, 0.16, BACK - PZ - 0.2, p.ground), P((a + b) / 2, 0.16, BACK - 0.56, w, 7.2, 0.06, p.sky, G));
  // Front: kerb, bars, two ties, a header beam. The keepers' hatch is the framed bay at the right-hand end, padlocked.
  out.push(P(xm, 0, PZ, p.x1 - p.x0, 0.25, 0.5, BK.steelDark), P(xm, 6, PZ, p.x1 - p.x0, 0.5, 0.4, BK.steelDark), ...bars('x', PZ, a + 0.25, b - 0.25, 0.25, 5.75));
  for (const y of [2.3, 4.3]) out.push(P(xm, y, PZ, w, 0.08, 0.13, M.barLight, G));
  const hx = b - 1.6;
  out.push(P(hx - 0.68, 0.25, PZ - 0.07, 0.1, 2.2, 0.06, M.brass, G), P(hx + 0.68, 0.25, PZ - 0.07, 0.1, 2.2, 0.06, M.brass, G), P(hx, 2.4, PZ - 0.07, 1.46, 0.1, 0.06, M.brass, G), P(hx + 0.5, 1.15, PZ - 0.1, 0.2, 0.26, 0.1, M.amber, LIT));
  // Header: the number and the pictogram, big enough to read from the lift.
  out.push(P(xm, 6.1, PZ - 0.23, 4.2, 1.5, 0.06, BK.ink, G), P(xm, 6.14, PZ - 0.265, 4.1, 0.05, 0.02, p.color, LIT), P(xm, 7.5, PZ - 0.265, 4.1, 0.05, 0.02, p.color, LIT));
  out.push(...place(digits(p.id, 1.0, p.color, LIT), xm + 1.0, PZ - 0.27, 2, 6.35), ...place(icon(p.kind, 1.0, p.color), xm - 0.9, PZ - 0.27, 2, 6.35));
  // The rail, 1.2 m off the bars, and the plate on it.
  out.push(...railing('x', PZ - 1.2, p.x0 < -34 ? -35 : p.x0 + 0.9, p.x1 > 34 ? 35 : p.x1 - 0.9, 0, M.brass), P(xm, 0, PZ - 1.2, 0.1, 1.1, 0.1, BK.steelDark), ...place(plate(p.id, p.kind, p.color, p.danger), xm, PZ - 1.27, 2, 1.1));
  out.push(...sign([p.name], 0.22, xm, 5.5, PZ - 0.2, 2, p.color), P(xm - 3.4, 0, PZ - 1.2, 0.08, 1.1, 0.08, BK.steelDark), ...sign(p.note, 0.09, xm - 3.4, 1.1, PZ - 1.26, 2, M.cream));
  // Lamps of the pen's own colour, hung over it; a feed pipe comes in over the bars (see the feeding station).
  for (const dx of [-4.2, 4.2]) out.push(...lightStrip('x', xm + dx, 44.6, 5.6, 8.4, p.color), P(xm + dx - 2, 8.6, 44.6, 0.03, H - 8.6, 0.03, BK.ink, G), P(xm + dx + 2, 8.6, 44.6, 0.03, H - 8.6, 0.03, BK.ink, G));
  return out;
}

function icePen(r: Rng): Block[] {
  const y = 0.16, out: Block[] = [];
  // Sky: mountains and an aurora.
  for (const [x, w, h, c] of [[-31, 7, 4.2, 0xbcd6f2], [-25.5, 6, 3.2, 0x9fc0e6], [-20.6, 5.4, 4.6, 0xbcd6f2], [-28, 4, 2.2, M.snow]] as const) out.push(P(x, y, BACK - 0.68, w, h, 0.14, c, { shape: 'prismZ', ghost: true }));
  for (let k = 0; k < 13; k++) out.push(P(-34 + k * 1.3, 5.0 + Math.sin(k * 0.9) * 0.7, BACK - 0.62, 1.1, 1.3 + Math.cos(k * 1.3) * 0.5, 0.04, k % 2 ? 0x7dffb0 : M.zero, LIT));
  // A frozen pool, an igloo, spires and blocks, drifts.
  out.push(cyl(-26.4, y, 43.4, 6.4, 0.03, M.iceBlue, LIT), cyl(-26.2, y + 0.02, 43.2, 3.6, 0.03, M.frost, LIT));
  for (const [x, z, w, d] of [[-27, 43, 2.2, 0.06], [-25.6, 44.2, 0.06, 1.8], [-27.6, 44.4, 1.2, 0.06]] as const) out.push(P(x, y + 0.045, z, w, 0.012, d, M.snow, G));
  out.push(dome(-31.4, y, 46.4, 4.2, 2.1, M.snow, {}), ball(-31.4, y, 44.36, 1.3, 1.5, 0.3, 0x24344e), soft(-31.4, y, 44.0, 1.7, 1.7, 0.7, M.ice), ball(-31.4, y + 0.1, 43.66, 1.1, 1.3, 0.2, 0x24344e));
  for (let k = 0; k < 3; k++) out.push(cyl(-31.4, y + 0.5 + k * 0.5, 46.4, 4.24 * Math.cos(k * 0.42 + 0.2), 0.03, M.iceBlue, G));
  for (const [x, z, w, h, c] of [[-22, 48.2, 2.3, 5.2, M.iceBlue], [-23.6, 48.6, 1.5, 3.3, M.iceDeep], [-20.2, 47.2, 1.3, 2.9, M.ice], [-26.6, 48.6, 1.6, 4.0, M.iceDeep], [-34, 48.4, 1.6, 3.6, M.iceBlue], [-19.4, 44.2, 1.0, 1.9, M.iceBlue]] as const) out.push(cone(x, y, z, w, h, c, {}));
  out.push(soft(-21.2, y, 41.6, 1.7, 0.9, 1.4, M.ice), soft(-21.4, y + 0.9, 41.7, 1.0, 0.7, 1.0, M.iceBlue), soft(-33.6, y, 41.2, 1.3, 0.7, 1.5, M.iceBlue), soft(-29.4, y, 40.6, 1.1, 0.6, 0.9, M.ice));
  for (const [x, z, s] of [[-24, 40.6, 3], [-33, 43.6, 2.6], [-19.6, 46, 2.2], [-28.6, 47.6, 3.4], [-23.4, 45.6, 2]] as const) out.push(dome(x, y, z, s, s * 0.14, M.snow));
  // The snow machine on the wall, and what comes out of it.
  out.push(P(-17.96, 3.4, 45, 0.5, 1.2, 2.2, BK.steel, G), P(-18.22, 3.6, 45, 0.04, 0.8, 1.8, M.frost, LIT), P(-17.96, 4.6, 45, 0.2, 2.6, 0.2, BK.steelDark, G));
  for (let k = 0; k < 34; k++) out.push(ball(r.range(-34, -18.6), r.range(0.6, 5.6), r.range(40, 49), 0.07, 0.07, 0.07, M.snow, LIT));
  // A fish on a string from the header. They never get it.
  out.push(P(-27, 3.4, 40.2, 0.02, 2.6, 0.02, BK.ink, G), soft(-27, 3.1, 40.2, 0.5, 0.26, 0.12, 0x8fb0c8, G), P(-26.68, 3.1, 40.2, 0.16, 0.26, 0.04, 0x8fb0c8, { shape: 'prismZ', ghost: true }));
  return out;
}

function desertPen(r: Rng): Block[] {
  const y = 0.16, out: Block[] = [];
  // Sky: dusk in bands, two moons, far dunes.
  out.push(P(-8.75, y, BACK - 0.6, 16.9, 2.6, 0.04, M.duskA, G), P(-8.75, y + 2.6, BACK - 0.6, 16.9, 0.9, 0.04, 0xa8506a, G), ball(-13.2, 4.6, BACK - 0.62, 1.9, 1.9, 0.05, 0xf6e4c0, LIT), ball(-10.6, 5.9, BACK - 0.62, 0.8, 0.8, 0.05, 0xf0b0a0, LIT));
  for (const [x, w, h] of [[-14, 8, 1.3], [-6, 9, 1.0], [-2, 5, 1.6]] as const) out.push(P(x, y, BACK - 0.68, w, h, 0.12, M.sandDark, { shape: 'prismZ', ghost: true }));
  for (let k = 0; k < 9; k++) out.push(ball(r.range(-17, -0.6), r.range(4.6, 7), BACK - 0.6, 0.09, 0.09, 0.04, M.cream, LIT));
  // Dunes, a mesa, a rock arch.
  for (const [x, z, s] of [[-13.4, 42.4, 6], [-4.4, 41.6, 5], [-9, 45.4, 4.4], [-15.2, 47.4, 4]] as const) out.push(dome(x, y, z, s, s * 0.1, M.sandDark));
  out.push(soft(-4.2, y, 47.2, 5.2, 2.3, 4, M.mesa), soft(-3.8, y + 2.3, 47.6, 3.5, 1.7, 2.9, M.mesaDark), soft(-3.6, y + 4.0, 47.8, 2.1, 1.2, 1.9, M.mesa));
  for (const [yy, w, d] of [[0.9, 5.26, 4.06], [1.6, 5.26, 4.06], [3.1, 3.56, 2.96]] as const) out.push(soft(yy > 2.3 ? -3.8 : -4.2, y + yy, yy > 2.3 ? 47.6 : 47.2, w, 0.12, d, 0xd98a5a, G));
  out.push(soft(-14.6, y, 46.4, 1.3, 3.4, 1.5, M.mesa), soft(-10.8, y, 46.6, 1.2, 3.2, 1.4, M.mesaDark), soft(-12.7, y + 3.0, 46.5, 5.4, 1.1, 1.7, M.mesa));
  // Things that grow here: tall teal ones with arms, a stack of bubbles with a lit flower.
  for (const [x, z, h] of [[-7.4, 43.4, 2.4], [-15.6, 41.2, 1.7], [-1.6, 43.6, 2.0], [-11.4, 48.6, 2.8]] as const) {
    out.push(cyl(x, y, z, 0.5, h, M.cactus), ball(x, y + h - 0.25, z, 0.5, 0.5, 0.5, M.cactus), soft(x + 0.45, y + h * 0.45, z, 0.6, 0.26, 0.26, M.cactus, G), cyl(x + 0.68, y + h * 0.45, z, 0.28, h * 0.36, M.cactus, G), soft(x - 0.42, y + h * 0.28, z, 0.56, 0.24, 0.24, M.cactus, G), cyl(x - 0.64, y + h * 0.28, z, 0.26, h * 0.3, M.cactus, G), cone(x, y + h + 0.2, z, 0.22, 0.3, M.pink, LIT));
    for (let k = 0; k < 4; k++) out.push(P(x, y + 0.3 + k * h * 0.2, z - 0.26, 0.03, 0.14, 0.03, M.cream, G));
  }
  out.push(ball(-9.2, y, 41.2, 0.8, 0.7, 0.8, 0x5fbf9a, {}), ball(-9.1, y + 0.55, 41.2, 0.6, 0.55, 0.6, M.cactus), ball(-9.25, y + 0.98, 41.25, 0.42, 0.4, 0.42, 0x5fbf9a), cone(-9.25, y + 1.34, 41.25, 0.2, 0.26, M.yellow, LIT));
  // Somebody's ribs and somebody's skull.
  for (let k = 0; k < 5; k++) for (const s of [-1, 1]) out.push(P(-11.6 + k * 0.6, y, 43.6 + s * (0.6 - k * 0.05), 0.09, 1.2 - k * 0.12, 0.09, M.bone, G));
  for (let k = 0; k < 5; k++) out.push(soft(-11.6 + k * 0.6, y + 1.14 - k * 0.12, 43.6, 0.09, 0.09, 1.3 - k * 0.1, M.bone, G));
  out.push(soft(-10.2, y + 0.08, 43.6, 3.6, 0.12, 0.12, M.bone, G), ball(-13, y, 43.6, 0.7, 0.6, 0.6, M.bone), ball(-13.26, y + 0.26, 43.42, 0.16, 0.2, 0.16, BK.ink), ball(-13.26, y + 0.26, 43.78, 0.16, 0.2, 0.16, BK.ink));
  // The heat lamp: a big hot dish on a chain.
  out.push(P(-8.75, 7.1, 44.2, 0.06, H - 7.1, 0.06, BK.ink, G), cyl(-8.75, 6.8, 44.2, 2.4, 0.3, BK.steelDark, G), cyl(-8.75, 6.74, 44.2, 2.0, 0.07, M.sun, { ghost: true, glow: true, detail: true }));
  // A parasol and a deck chair. Somebody is on holiday.
  out.push(P(-5.6, y, 41.2, 0.07, 2.2, 0.07, BK.steelLight, G), dome(-5.6, y + 2.0, 41.2, 2.6, 0.5, M.red), cyl(-5.6, y + 2.0, 41.2, 2.64, 0.04, M.cream, G), soft(-6.4, y, 41.4, 0.7, 0.3, 1.4, 0x4f8fc0), soft(-6.4, y + 0.26, 42.0, 0.7, 0.5, 0.2, 0x4f8fc0, G));
  return out;
}

function swampPen(r: Rng): Block[] {
  const y = 0.16, out: Block[] = [];
  // Sky: dark trees, and eyes. One of them has three.
  for (const [x, w, h] of [[2, 2.4, 6.4], [5.2, 1.8, 5.2], [9, 3, 6.8], [13, 2, 5.6], [16, 2.2, 6.6]] as const) out.push(P(x, y, BACK - 0.62, w * 0.3, h, 0.04, 0x0a1e1c, G), ball(x, h - 1.4, BACK - 0.62, w * 1.4, 2.6, 0.05, 0x0c2622));
  for (const [x, yy, n] of [[3.6, 2.2, 2], [7.2, 3.6, 2], [11, 1.6, 3], [14.6, 4.2, 2], [6.2, 5.6, 2], [15.6, 1.9, 2]] as const) for (let k = 0; k < n; k++) out.push(ball(x + k * 0.34, yy + (k === 2 ? 0.2 : 0), BACK - 0.6, 0.2, 0.14, 0.04, M.yellow, LIT));
  // Water in three pools, a plank of old log, pads.
  for (const [x, z, s] of [[5, 44.4, 6.4], [12.2, 46.4, 5.4], [9.4, 41.4, 3.6]] as const) out.push(cyl(x, y, z, s, 0.03, M.murk, G), cyl(x + 0.3, y + 0.02, z - 0.2, s * 0.6, 0.03, 0x4f9156, G));
  out.push(soft(7.6, y, 43, 3.2, 0.4, 0.6, M.bark), soft(13.6, y, 42.2, 0.6, 0.36, 2.6, M.bark));
  for (let k = 0; k < 9; k++) { const [x, z, s] = ([[5, 44.4, 2.6], [12.2, 46.4, 2.2], [9.4, 41.4, 1.3]] as const)[k % 3]!, a = r.range(0, 6.28), d = r.range(0.3, 1) * s; out.push(cyl(x + Math.cos(a) * d, y + 0.05, z + Math.sin(a) * d, r.range(0.5, 0.9), 0.03, k % 2 ? 0x5fa85a : M.swampLeaf, G)); }
  // Trees on stilts with moss hanging off them.
  for (const [x, z, h] of [[3.2, 47.6, 5.2], [15.2, 48, 5.8], [9.6, 48.4, 4.4], [15.8, 43.2, 3.8]] as const) {
    out.push(cyl(x, y, z, 0.5, h, M.bark), ball(x, h - 0.6, z, 3.4, 2.2, 3.4, M.swampLeaf, { ghost: true, detail: true }), ball(x + 1.1, h + 0.5, z - 0.4, 2, 1.5, 2, 0x356f48));
    for (const [dx, dz] of [[0.6, 0.3], [-0.5, 0.5], [0.2, -0.7], [-0.6, -0.3]] as const) out.push(P(x + dx, y, z + dz, 0.12, 1.5, 0.12, M.bark, G), soft(x + dx / 2, y + 1.4, z + dz / 2, Math.abs(dx) + 0.14, 0.14, Math.abs(dz) + 0.14, M.bark, G));
    for (let k = 0; k < 5; k++) { const dx = r.range(-1.4, 1.4), dz = r.range(-1.4, 1.4), len = r.range(0.7, 1.8); out.push(P(x + dx, h - 0.4 - len, z + dz, 0.07, len, 0.07, 0x6f8f4a, G), ball(x + dx, h - 0.56 - len, z + dz, 0.16, 0.16, 0.16, M.spore, LIT)); }
  }
  // Reeds, bubbles, a flower that is probably a mouth.
  for (const [x, z] of [[2, 41], [7.4, 46.8], [14.4, 40.6], [11, 43.6], [1.6, 44.6]] as const) for (let k = 0; k < 5; k++) { const h = r.range(1, 1.9), rx = x + r.range(-0.4, 0.4), rz = z + r.range(-0.4, 0.4); out.push(P(rx, y, rz, 0.05, h, 0.05, 0x5f8f4a, G)); if (k % 2) out.push(cyl(rx, y + h - 0.1, rz, 0.11, 0.32, M.bark, G)); }
  for (let k = 0; k < 16; k++) out.push(ball(r.range(1.5, 16), y + r.range(0.02, 2.4) * (k % 2), r.range(40.4, 48.6), 0.12 + (k % 3) * 0.05, 0.12 + (k % 3) * 0.05, 0.12 + (k % 3) * 0.05, M.spore, LIT));
  out.push(cyl(5.4, y, 45, 0.16, 0.7, M.swampLeaf, G), ball(5.4, y + 0.6, 45, 1.2, 0.5, 1.2, M.pink, { ghost: true, glow: true }), ball(5.4, y + 0.86, 45, 0.6, 0.3, 0.6, 0x7a1f4a));
  for (let k = 0; k < 6; k++) out.push(cone(5.4 + Math.cos(k * 1.05) * 0.42, y + 0.98, 45 + Math.sin(k * 1.05) * 0.42, 0.1, 0.2, M.bone));
  return out;
}

function lavaPen(r: Rng): Block[] {
  const y = 0.16, out: Block[] = [];
  // Sky: a red glow low down, cones on the horizon, smoke.
  out.push(P(26.25, y, BACK - 0.6, 16.9, 1.3, 0.04, 0xa83a1a, LIT), P(26.25, y + 1.3, BACK - 0.6, 16.9, 0.9, 0.04, 0x6a1f14, G));
  for (const [x, w, h] of [[21, 6, 3.4], [27.4, 8, 4.6], [32.4, 5, 2.8]] as const) out.push(P(x, y, BACK - 0.68, w, h, 0.12, 0x1c1214, { shape: 'prismZ', ghost: true }), ball(x, y + h - 0.2, BACK - 0.7, 0.5, 0.4, 0.05, M.lavaHot, LIT), ball(x + 0.4, y + h + 0.7, BACK - 0.62, 1.4, 1.0, 0.05, 0x241a1c), ball(x - 0.2, y + h + 1.5, BACK - 0.62, 1.0, 0.8, 0.05, 0x241a1c));
  // A lava river from a pool at the back, cracks across the floor.
  out.push(cyl(30.2, y, 46, 4.8, 0.03, M.lava, { ghost: true, glow: true, detail: true }), cyl(30.4, y + 0.02, 46.2, 2.6, 0.03, M.lavaHot, LIT));
  for (const [x, z, w, d] of [[29.4, 42.6, 1.2, 2.6], [27.6, 41.6, 2.6, 1.1], [26, 40.6, 1.1, 2.2]] as const) out.push(P(x, y, z, w, 0.03, d, M.lava, LIT), P(x, y + 0.02, z, w * 0.5, 0.03, d * 0.5, M.lavaHot, LIT));
  for (let k = 0; k < 16; k++) { const x = r.range(18.6, 34), z = r.range(40, 49), along = r.next() < 0.5; out.push(P(x, y, z, along ? r.range(0.8, 2.2) : 0.08, 0.02, along ? 0.08 : r.range(0.8, 2.2), k % 3 ? M.lava : M.lavaHot, LIT)); }
  for (const [x, z, s] of [[29.4, 45.4, 0.9], [31.2, 46.8, 0.7], [30.6, 44.8, 0.5]] as const) out.push(soft(x, y, z, s, 0.16, s * 0.8, M.basalt, G));
  // A cone that smokes, columns of basalt (the tall ones at the back, well away from the bars).
  out.push(cone(21.6, y, 46.6, 5.4, 3.4, M.basalt, {}), cone(21.6, y + 2.0, 46.6, 2.4, 1.6, M.basaltLight), ball(21.6, y + 3.1, 46.6, 0.9, 0.7, 0.9, M.lavaHot, LIT));
  for (let k = 0; k < 7; k++) out.push(ball(21.6 + r.range(-0.6, 0.6), y + 3.9 + k * 0.5, 46.6 + r.range(-0.5, 0.5), 0.14, 0.14, 0.14, k % 2 ? M.lava : M.lavaHot, LIT));
  for (const [x, z, h] of [[33.6, 48.6, 3.6], [32.6, 48.9, 2.8], [33.8, 47.5, 2.2], [32.9, 47.8, 1.5], [26, 48.6, 2.6], [26.9, 48.9, 1.8], [25.3, 48.9, 1.4], [19.2, 42.4, 0.9], [19.9, 42.9, 0.5], [33.6, 41.4, 0.8], [33, 42.1, 0.45], [24.4, 43.8, 0.6]] as const) out.push(cyl(x, y, z, 1.0, h, h > 2 ? M.basalt : M.basaltLight), cyl(x, y + h, z, 0.8, 0.02, 0x5a4c52, G));
  // A scorched tyre and a chewed girder: toys.
  out.push(cyl(23.6, y, 41, 1.0, 0.3, 0x18161a), cyl(23.6, y + 0.3, 41, 0.5, 0.012, M.basalt, G), soft(31.6, y, 40.6, 2.2, 0.3, 0.3, BK.steel), soft(32.6, y + 0.08, 40.6, 0.3, 0.2, 0.34, M.lavaHot, LIT));
  return out;
}

export function floor04(kit: FloorKit): FloorContent {
  const r = kit.rng, acc = kit.color;
  const b: Block[] = kit.shell({
    height: H, lamps: false, wall: M.wall, floorColor: M.floor,
    columns: [[-21, 12.5], [21, 12.5], [-21, 25], [21, 25], [-17.5, 39.3], [0, 39.3], [17.5, 39.3]],
  });
  const spawns: FloorSpawn[] = [], pickups: FloorPickup[] = [];
  const add = (...list: Block[][]): void => { for (const l of list) for (const x of l) b.push(x); };

  // --- Light: warm shades over the concourse, the pens lit their own colours (penShell) -------------------------------------
  for (const [x, z] of [[-26, 9], [-13, 12], [13, 12], [26, 9], [-28, 19], [-12, 20], [12, 20], [28, 19], [-27, 30], [-12, 30], [12, 30], [27, 30]] as const) add(ceilingLamp(x, z, H, 3.4, BK.lamp, 1.5));
  for (const x of [-21, -7, 7, 21]) add(lightStrip('x', x, 6.25, 6.4, H - 0.2, BK.lamp));

  // --- Floor: tile, a walk from the lift to the tank, a ring round it, a strip along the pens --------------------------------
  b.push(decal(-20.5, 22.8, 28.6, 31.6, M.tile), decal(20.5, 22.8, 28.6, 31.6, M.tile), decal(0, 23.4, 12.4, 30.4, M.tile));
  b.push(decal(0, 12.5, 4, 9, M.tileLight, 2), cyl(0, 0.024, 24, 17, 0.012, M.tileDark, G), cyl(0, 0.03, 24, 16.6, 0.012, M.tileLight, G), cyl(0, 0.036, 24, 12.4, 0.012, M.amber, LIT), cyl(0, 0.042, 24, 12, 0.012, M.tileDark, G));
  b.push(decal(0, 35.9, 69, 5.4, M.tileDark, 2), decal(0, 33.3, 69, 0.12, acc, 3, LIT));
  for (let x = -32; x <= 32; x += 4) if (Math.abs(x) > 9 || x === 0) b.push(decal(x, 33.3, 0.5, 0.5, M.amber, 4, LIT));
  // Brass studs every few metres: the tile grid.
  for (let x = -32; x <= 32; x += 8) for (let z = 12; z <= 30; z += 6) if (Math.hypot(x, z - 24) > 9) b.push(decal(x, z, 0.24, 0.24, M.brass, 2));

  // --- By the lift: turnstiles, the ticket booth, the map ------------------------------------------------------------------
  for (const x of [-4.5, -1.5, 1.5, 4.5]) {
    b.push(P(x, 0, 9.7, 0.42, 1.0, 1.3, BK.steelDark), P(x, 1.0, 9.7, 0.46, 0.05, 1.34, M.brass, G), P(x, 0.7, 9.04, 0.2, 0.16, 0.02, x > 0 ? 0x7dffb0 : M.red, LIT));
    if (x < 4) b.push(soft(x + 0.6, 0.86, 9.7, 0.8, 0.06, 0.06, M.brass, G), soft(x + 0.5, 0.5, 9.7, 0.06, 0.5, 0.06, M.brass, G), soft(x + 0.5, 0.86, 9.95, 0.06, 0.06, 0.5, M.brass, G));
  }
  add(railing('x', 9.7, -7.4, -4.7, 0, M.brass), railing('x', 9.7, 4.7, 6.6, 0, M.brass));
  {
    // The booth: built facing +z, stood facing the lobby (-x).
    const k: Block[] = [P(0, 0, -1.1, 3, 2.4, 0.16, 0x9a5a3c), P(-1.42, 0, 0, 0.16, 2.4, 2.2, 0x9a5a3c), P(1.42, 0, 0, 0.16, 2.4, 2.2, 0x9a5a3c), P(0, 0, 1.02, 3, 1.05, 0.3, 0x9a5a3c), P(0, 1.05, 1.06, 3.1, 0.06, 0.5, M.brass, G)];
    k.push(soft(0, 2.4, 0.2, 3.6, 0.34, 3.1, M.red), P(-1.42, 1.05, 1.02, 0.12, 1.35, 0.12, M.brass, G), P(1.42, 1.05, 1.02, 0.12, 1.35, 0.12, M.brass, G), P(0, 0.2, 1.18, 2.6, 0.6, 0.02, M.cream, G));
    for (let i = -3; i <= 3; i += 2) k.push(soft(i * 0.45, 2.41, 0.2, 0.45, 0.34, 3.12, M.cream, G));
    k.push(...sign(signLines('sign.f04.tickets'), 0.16, 0, 2.74, 1.5, 0, acc), ...place(icon('paw', 0.5, acc), 0, 1.2, 0, 0.25), P(-0.9, 1.11, 1.1, 0.5, 0.05, 0.3, BK.ink, G), P(-0.9, 1.16, 1.1, 0.3, 0.02, 0.16, 0x7dffb0, LIT));
    for (let i = 0; i < 4; i++) k.push(P(0.5 + (i % 2) * 0.3, 1.11, 1.0 + Math.floor(i / 2) * 0.16, 0.2, 0.03 + i * 0.01, 0.12, ([M.pink, M.teal, M.amber, M.zero] as const)[i]!, G));
    add(place(k, 9.6, 3.4, 3));
    spawns.push({ kind: 'alien', variant: 0, x: 9.7, z: 3.4, pose: 'wave', yaw: -Math.PI / 2, color: 0x3fae9c });
  }
  {
    // The map: a board on two legs with the hall on it in little: four pens along the top, the tank, you.
    const k: Block[] = [P(-1.5, 0, 0, 0.12, 1.0, 0.12, BK.steelDark), P(1.5, 0, 0, 0.12, 1.0, 0.12, BK.steelDark), P(0, 0.9, 0, 3.6, 2.3, 0.12, BK.ink), P(0, 0.98, 0.07, 3.44, 2.14, 0.02, M.tileDark, G)];
    PENS.forEach((p, i) => k.push(P(1.26 - i * 0.84, 2.5, 0.085, 0.78, 0.5, 0.02, p.color, LIT)));
    k.push(ball(0, 1.6, 0.085, 0.56, 0.56, 0.03, M.zero, LIT), P(1.3, 1.5, 0.085, 0.5, 0.5, 0.02, M.pink, LIT), P(1.36, 1.06, 0.085, 0.4, 0.3, 0.02, M.dim, G), P(-1.3, 1.5, 0.085, 0.4, 0.6, 0.02, M.teal, LIT), P(-1.2, 1.06, 0.085, 0.6, 0.4, 0.02, M.amber, LIT), P(0, 2.36, 0.085, 3.3, 0.06, 0.02, M.brass, G));
    k.push(P(0, 1.04, 0.09, 0.16, 0.16, 0.02, M.red, LIT), P(0, 1.2, 0.09, 0.04, 0.3, 0.02, M.red, LIT));
    add(place(k, -8.6, 9.3, 2));
  }

  // --- PEN 5: the zero-g tank. The centrepiece -----------------------------------------------------------------------------
  {
    const cz = 24, rad = 4.85;
    add(drum(0, 0, cz, 10.4, 0.9, BK.steelDark));
    b.push(cyl(0, 0.4, cz, 10.5, 0.1, M.zero, LIT), cyl(0, 0.9, cz, 10.44, 0.06, BK.hazard, G), cyl(0, 0.94, cz, 9.2, 0.05, M.zero, { ghost: true, glow: true, detail: true }), cyl(0, 0.96, cz, 5.2, 0.05, M.zeroPale, LIT), cyl(0, 0.98, cz, 1.6, 0.05, M.zeroDeep, G));
    for (let k = 0; k < 32; k++) { const a = (k / 32) * Math.PI * 2; b.push(cyl(Math.cos(a) * rad, 0.9, cz + Math.sin(a) * rad, 0.1, 7.3, M.bar)); }
    b.push(cyl(0, 8.2, cz, 10.4, 0.9, BK.steelDark, { ghost: true, detail: true }), cyl(0, 8.13, cz, 9.2, 0.07, M.zero, { ghost: true, glow: true, detail: true }), cyl(0, 8.1, cz, 5, 0.05, M.zeroPale, LIT), cyl(0, 8.5, cz, 10.5, 0.1, M.zero, LIT), cyl(0, 9.1, cz, 3, H - 9.1, BK.steelDark, G), cyl(0, 9.6, cz, 3.3, 0.2, BK.steel, G));
    for (const [dx, dz] of [[3.6, 0], [-3.6, 0], [0, 3.6], [0, -3.6]] as const) b.push(cyl(dx, 9.1, cz + dz, 0.3, H - 9.1, BK.steel, G));
    add(place(digits(5, 0.6, M.zero, LIT), 1.0, cz - 5.25, 2, 8.35), place(icon('ring', 0.6, M.zero), -1.0, cz - 5.25, 2, 8.35));
    // Adrift inside: rocks, bubbles of light, and the things that were in the tenants' pockets.
    for (const [x, y, z, s, c] of [[-2.4, 2.0, cz + 1.6, 1.3, 0x6d6a7a], [2.6, 3.4, cz - 0.6, 0.9, 0x7d7a8a], [-0.6, 5.2, cz + 2.4, 1.1, 0x5d5a6a], [1.4, 6.6, cz + 1.2, 0.7, 0x6d6a7a], [-2.8, 6.2, cz - 1.4, 0.8, 0x7d7a8a], [0.4, 1.8, cz - 2.6, 0.6, 0x5d5a6a]] as const) b.push(ball(x, y, z, s, s * 0.8, s * 0.9, c), ball(x + s * 0.2, y + s * 0.3, z - s * 0.2, s * 0.5, s * 0.5, s * 0.5, c));
    for (let k = 0; k < 22; k++) { const a = r.range(0, 6.28), d = r.range(0.4, 4.2); b.push(ball(Math.cos(a) * d, r.range(1.3, 7.9), cz + Math.sin(a) * d, 0.12, 0.12, 0.12, k % 3 ? M.zero : M.zeroPale, LIT)); }
    b.push(ball(2.9, 5.0, cz + 1.6, 0.5, 0.4, 0.6, M.yellow), ball(2.9, 5.3, cz + 1.36, 0.32, 0.3, 0.32, M.yellow), cone(2.9, 5.36, cz + 1.16, 0.14, 0.12, 0xf08a3a)); // a rubber duck
    b.push(cyl(-3.0, 4.0, cz + 0.4, 0.36, 0.3, M.white, G), soft(-2.78, 4.08, cz + 0.4, 0.14, 0.16, 0.05, M.white, G), ball(-3.1, 4.5, cz + 0.5, 0.2, 0.18, 0.2, 0x8a5a3a), ball(-2.8, 4.8, cz + 0.2, 0.12, 0.12, 0.12, 0x8a5a3a)); // a mug, and its tea
    b.push(soft(1.0, 7.2, cz - 2.2, 0.2, 0.2, 0.5, M.red, G), P(1.0, 7.2, cz - 2.02, 0.18, 0.44, 0.14, M.red, G)); // one sock
    spawns.push({ kind: 'alien', variant: 2, x: 1.3, z: cz - 1.4, y: 2.3, pose: 'sit', yaw: Math.PI, color: M.pink }, { kind: 'alien', variant: 0, x: -1.6, z: cz + 0.2, y: 4.2, pose: 'panic', yaw: 2.4, color: M.teal }, { kind: 'alien', variant: 1, x: 0.8, z: cz + 1.4, y: 5.9, pose: 'wave', yaw: Math.PI, color: M.yellow });
    // The gravity desk, facing the tank: two screens and one large lever. Up is green. It is set to up.
    add(desk(0, 16.4, 2, 2.4, M.zero));
    b.push(P(1.6, 0, 16.4, 0.5, 1.0, 0.6, BK.steelDark), P(1.6, 1.0, 16.5, 0.08, 0.7, 0.08, BK.steelLight, G), ball(1.6, 1.64, 16.5, 0.22, 0.22, 0.22, M.red, LIT), P(1.6, 0.6, 16.09, 0.2, 0.2, 0.02, 0x7dffb0, { shape: 'prismZ', ghost: true, glow: true }), P(1.6, 0.26, 16.09, 0.2, 0.08, 0.02, M.dim, G));
    add(plateOn(-3.2, 17.2, 5, 'ring', M.zero, 2), sign(signLines('sign.f04.floaters'), 0.1, -3.2, 2.2, 17.13, 2, M.zero));
    b.push(P(-3.2, 1.1, 17.2, 0.08, 1.2, 0.06, BK.steelDark, G));
    // Benches round the ring.
    for (const [x, z, q] of [[-8.6, 24, 1], [8.6, 24, 3], [-6.2, 30.4, 2], [6.2, 30.4, 2]] as const) add(place(bench(M.wood), x, z, q));
  }
  /** A pen's plate on its own post at (x, z), facing the lift. */
  function plateOn(x: number, z: number, id: number, kind: Icon, c: number, danger: number): Block[] {
    return [P(x, 0, z, 0.1, 1.1, 0.1, BK.steelDark), ...place(plate(id, kind, c, danger), x, z - 0.07, 2, 1.1)];
  }

  // --- PENS 1 to 4 along the far wall ------------------------------------------------------------------------------------------
  for (const p of PENS) add(penShell(p));
  for (const x of [-17.5, 0, 17.5]) b.push(P(x, 0, (PZ + BACK) / 2 + 0.4, 0.6, 6.9, BACK - PZ - 0.8, BK.concreteDark), P(x, 6.9, (PZ + BACK) / 2 + 0.4, 0.8, 0.14, BACK - PZ - 0.8, BK.steelDark, G));
  add(icePen(r), desertPen(r), swampPen(r), lavaPen(r));
  spawns.push({ kind: 'slug', variant: 0, x: -24, z: 42, y: 0.16, color: 0xcfeaff }, { kind: 'slug', variant: 0, x: -28.6, z: 42.4, y: 0.16, color: 0xb8dcf8 }, { kind: 'slug', variant: 1, x: -22, z: 45.4, y: 0.16, color: 0x9fc8f0 });
  spawns.push({ kind: 'alien', variant: 1, x: -9, z: 42, y: 0.16, color: 0xf08b4c }, { kind: 'alien', variant: 1, x: -13, z: 44.6, y: 0.16, color: 0xf1cf5e }, { kind: 'alien', variant: 1, x: -3, z: 41.4, y: 0.16, color: 0xd9703a });
  spawns.push({ kind: 'alien', variant: 2, x: 4, z: 42, y: 0.16, color: 0x8fe05c }, { kind: 'alien', variant: 2, x: 11, z: 44.4, y: 0.16, color: 0x3fae9c }, { kind: 'alien', variant: 2, x: 7, z: 47, y: 0.16, color: 0x6fbf5a }, { kind: 'slug', variant: 0, x: 13.6, z: 41, y: 0.16, color: 0x7fae4a });
  spawns.push({ kind: 'robot', variant: 0, x: 24, z: 43.4, y: 0.16, color: 0x6a3a30 }, { kind: 'robot', variant: 1, x: 30.6, z: 42, y: 0.16, color: 0x4a3034 });

  // --- The keepers' gallery: a deck the width of the hall, looking down into the pens ---------------------------------------------
  {
    const z0 = 34.6, z1 = 37, zm = (z0 + z1) / 2, x1 = 33.7;
    b.push(P(0, GY - 0.16, zm, x1 * 2, 0.16, z1 - z0, BK.steelDark), P(0, GY - 0.002, zm, x1 * 2 - 0.2, 0.012, z1 - z0 - 0.3, BK.steel, G), P(0, GY - 0.3, z0 + 0.05, x1 * 2, 0.14, 0.1, M.brass, G), P(0, GY - 0.3, z1 - 0.05, x1 * 2, 0.14, 0.1, M.brass, G));
    for (let x = -33; x <= 33.01; x += 6) for (const z of [z0 + 0.15, z1 - 0.15]) b.push(P(x, 0, z, 0.2, GY - 0.16, 0.2, BK.steelDark));
    add(railing('x', z1 - 0.05, -x1, x1, GY, M.brass), railing('x', z0 + 0.05, -x1, -27, GY, M.brass), railing('x', z0 + 0.05, -25, 25, GY, M.brass), railing('x', z0 + 0.05, 27, x1, GY, M.brass), railing('z', -x1 + 0.05, z0, z1, GY, M.brass), railing('z', x1 - 0.05, z0, z1, GY, M.brass));
    add(stairs(-26, 28.2, 0, GY, 2), stairs(26, 28.2, 0, GY, 2));
    // Lamps under the deck, a spotting scope over every pen, a keeper's bucket, and somebody small who should not be up here.
    for (let x = -30; x <= 30; x += 12) b.push(P(x, GY - 0.26, zm, 2.4, 0.06, 0.3, M.amber, LIT));
    for (const p of PENS) { const x = (p.x0 + p.x1) / 2 + 3; b.push(P(x, GY, z1 - 0.34, 0.08, 1.2, 0.08, BK.steelDark, G), soft(x, GY + 1.2, z1 - 0.2, 0.2, 0.2, 0.7, BK.steelLight, G), ball(x, GY + 1.22, z1 + 0.16, 0.16, 0.16, 0.06, p.color, LIT)); }
    b.push(cyl(-30.6, GY, 35.2, 0.4, 0.4, BK.steel), soft(-30.6, GY + 0.3, 35.2, 0.3, 0.16, 0.3, 0x8a4a6a, G), cyl(20, GY, 35.1, 0.36, 0.36, 0x4f8fc0), P(20.5, GY, 35.1, 0.06, 1.4, 0.06, M.woodDark, G), soft(20.5, GY, 35.1, 0.34, 0.14, 0.2, M.cream, G));
    spawns.push({ kind: 'human', variant: 5, x: 0, z: 36.2, y: GY, pose: 'wave', yaw: Math.PI });
    pickups.push({ kind: 'item', id: 'bulk', x: -32.6, z: 35.8, y: GY }, { kind: 'star', x: 32.6, z: 35.8, y: GY });
  }

  // --- The feeding station on the right-hand wall, and the pipes that carry dinner to the pens --------------------------------
  {
    add(sign(signLines('sign.f04.feeding_at_2'), 0.14, 34.9, 3.0, 18.6, 3, M.amber));
    b.push(P(33.9, 0, 18.6, 1.1, 0.9, 9.6, BK.steelDark), P(33.86, 0.9, 18.6, 1.2, 0.06, 9.7, BK.steelLight), P(34.9, 1.3, 18.6, 0.06, 1.5, 9.6, M.cream, G));
    for (let z = 14.4; z < 23; z += 1.2) b.push(P(34.86, 1.3, z, 0.02, 1.5, 0.03, M.tileDark, G));
    // On the counter: a block and a cleaver, dinner (purple, with a bone in), a bucket of something that glows, scales.
    b.push(P(33.8, 0.96, 16, 0.8, 0.1, 1.1, M.wood, G), P(33.7, 1.06, 16.3, 0.04, 0.26, 0.4, BK.steelLight, G), P(33.7, 1.2, 16.56, 0.05, 0.06, 0.2, M.woodDark, G));
    for (const [z, s] of [[15.7, 1], [17.6, 0.8], [18.1, 1.1]] as const) b.push(ball(33.8, 0.98, z, 0.34 * s, 0.3 * s, 0.44 * s, 0x8a4a9a), soft(33.8, 1.06, z + 0.3 * s, 0.08, 0.08, 0.3 * s, M.bone, G), ball(33.8, 1.03, z + 0.46 * s, 0.14, 0.14, 0.12, M.bone));
    b.push(cyl(33.8, 0.96, 20, 0.4, 0.4, BK.steel, G), cyl(33.8, 1.3, 20, 0.34, 0.07, M.spore, LIT), P(33.8, 0.96, 21.6, 0.6, 0.08, 0.6, BK.steel, G), P(34.1, 1.04, 21.6, 0.06, 0.5, 0.3, BK.ink, G), ball(33.9, 1.3, 21.5, 0.2, 0.2, 0.03, M.amber, LIT));
    // Four hoppers, one a pen, each with its number and a pipe out of the top.
    PENS.forEach((p, i) => {
      const x = 30.4, z = 14.8 + i * 2.5, top = 7.5 + i * 0.36, xm = (p.x0 + p.x1) / 2 + 2.5;
      b.push(P(x, 1.0, z, 1.5, 1.4, 1.5, p.color), P(x, 2.4, z, 1.6, 0.1, 1.6, BK.steelDark, G), P(x, 0.56, z, 0.6, 0.44, 0.6, BK.steelDark, G), P(x, 0.3, z, 0.26, 0.3, 0.26, BK.steel, G), P(x - 0.76, 1.2, z + 0.5, 0.02, 1.0, 0.16, BK.ink, G), P(x - 0.775, 1.22, z + 0.5, 0.02, 0.3 + i * 0.2, 0.1, M.amber, LIT));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.push(P(x + sx * 0.68, 0, z + sz * 0.68, 0.1, 1.0, 0.1, BK.steelDark));
      add(place(digits(p.id, 0.6, BK.ink, G), x - 0.76, z - 0.2, 3, 1.5));
      add(riser(x, z, 2.5, top - 2.5 + 0.3, 0.3, p.color), pipe('z', x, z, 40.6, top, 0.3, p.color), xm < x ? pipe('x', 40.6, xm, x, top, 0.3, p.color) : [], [P(xm, 6.7, 40.6, 0.3, top - 6.7 + 0.3, 0.3, p.color, { shape: 'cyl', ghost: true }), cone(xm, 6.3, 40.6, 0.7, 0.5, BK.steelDark)]);
      for (let k = 0; k < 3; k++) b.push(ball(xm + r.range(-0.2, 0.2), 5.8 - k * 1.1, 40.6 + r.range(-0.2, 0.2), 0.14, 0.14, 0.14, p.color, LIT));
    });
    // Sacks, drums, the cold store, a rail of fish, a cart on its way out.
    for (const [x, z, y, c] of [[28.2, 14.2, 0, M.sand], [28.3, 14.9, 0, 0xbfa77a], [28.25, 14.5, 0.34, M.sand], [28.1, 21.6, 0, 0xbfa77a], [28.2, 22.3, 0, M.sand]] as const) b.push(soft(x, y, z, 0.8, 0.34, 0.55, c), P(x - 0.41, y + 0.1, z, 0.01, 0.14, 0.3, M.red, G));
    add(barrel(32.6, 24.2, 0x3f6f8c), barrel(33.4, 24.4, M.spore), barrel(33, 24.9, 0x8a4a9a), crates(r, 31, 26.4, 4));
    b.push(P(34.1, 0, 12.6, 1.3, 2.3, 1.2, M.white), P(33.44, 0.2, 12.6, 0.02, 2.0, 1.1, 0xd0d6dc, G), P(33.42, 1.0, 12.2, 0.04, 0.5, 0.06, BK.steelDark, G), P(33.43, 2.0, 12.6, 0.02, 0.1, 0.8, M.frost, LIT));
    b.push(P(32.4, 0, 13.7, 0.1, 2.7, 0.1, BK.steelDark), P(32.4, 0, 23.3, 0.1, 2.7, 0.1, BK.steelDark), P(32.4, 2.6, 18.5, 0.08, 0.08, 9.7, BK.steelDark, G));
    for (let z = 14.6; z < 23; z += 1.05) { const fish = Math.round(z * 3) % 3; b.push(P(32.4, 2.24, z, 0.02, 0.36, 0.02, BK.ink, G)); if (fish) b.push(soft(32.4, 1.96, z, 0.12, 0.3, 0.56, fish === 1 ? 0x8fb0c8 : 0x6fbf9a, G), P(32.4, 1.98, z + 0.34, 0.04, 0.26, 0.16, fish === 1 ? 0x8fb0c8 : 0x6fbf9a, { shape: 'prismX', ghost: true })); else b.push(ball(32.4, 1.9, z, 0.3, 0.36, 0.3, 0x8a4a9a), P(32.36, 1.6, z, 0.03, 0.34, 0.03, 0x8a4a9a, G), P(32.46, 1.66, z + 0.06, 0.03, 0.28, 0.03, 0x8a4a9a, G)); }
    b.push(P(25.4, 0.3, 20.6, 1.0, 0.5, 1.6, BK.steel), P(25.4, 0.8, 21.44, 0.9, 0.5, 0.05, BK.steelDark, G));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.push(cyl(25.4 + sx * 0.4, 0, 20.6 + sz * 0.6, 0.3, 0.3, BK.rubber, G));
    b.push(cyl(25.2, 0.8, 20.3, 0.4, 0.36, M.frost, G), cyl(25.6, 0.8, 20.8, 0.4, 0.36, M.lava, G), cyl(25.6, 1.1, 20.8, 0.34, 0.06, M.lavaHot, LIT));
    spawns.push({ kind: 'human', variant: 8, x: 32.9, z: 16.2, pose: 'idle', yaw: Math.PI / 2, color: 0x8a6a4a });
    pickups.push({ kind: 'weapon', wid: 'shrinkray', x: 28.4, z: 18.4 });
  }

  // --- The keeper's desk: a notice wall, screens on every pen, and the board that counts the days ----------------------------
  {
    add(partition('x', 33.0, 9.4, 17, 2.5, M.tileDark), panel(11.2, 1.0, 32.84, 2, 2.4, 1.2, acc, r));
    // Days since the last escape: 0. Under it, the numbers it has been, struck through.
    b.push(P(14.9, 0.9, 32.82, 2.6, 1.5, 0.06, M.cream, G), ...place(digits(0, 0.8, M.red, LIT), 14.4, 32.78, 2, 1.45), ...sign(signLines('sign.f04.days_since'), 0.09, 14.4, 0.96, 32.8, 2, M.red, M.cream));
    [3, 1, 2].forEach((n, i) => add(place(digits(n, 0.26, BK.ink, G), 15.9 - i * 0.02, 32.78, 2, 1.95 - i * 0.36), [P(15.9, 2.06 - i * 0.36, 32.76, 0.3, 0.03, 0.02, M.red, G)]));
    PENS.forEach((p, i) => b.push(P(12.9 + i * 0.16, 1.5, 32.82, 0.07, 0.2, 0.04, p.color, LIT)));
    b.push(P(13.14, 1.7, 32.83, 0.8, 0.05, 0.04, M.woodDark, G));
    // Desk, screens (one a pen, in the pen's colour; the fourth shows static), what a keeper lives on.
    b.push(P(13, 0, 31.2, 4.4, 0.74, 1.2, M.wood), P(13, 0.74, 31.2, 4.5, 0.06, 1.3, M.woodDark));
    PENS.forEach((p, i) => b.push(P(11.5 + i * 1.0, 0.8, 31.55, 0.86, 0.6, 0.1, BK.ink), P(11.5 + i * 1.0, 0.86, 31.49, 0.74, 0.48, 0.02, p.sky, LIT), ball(11.5 + i * 1.0 + (i - 1.5) * 0.1, 0.92, 31.47, 0.2, 0.2, 0.02, p.color, LIT), P(11.5 + i * 1.0, 1.4, 31.55, 0.3, 0.05, 0.03, p.color, LIT)));
    b.push(cyl(11.2, 0.8, 30.9, 0.12, 0.14, M.white, G), soft(12.6, 0.8, 30.85, 0.6, 0.1, 0.4, M.pink, G), ball(12.5, 0.88, 30.85, 0.18, 0.08, 0.18, 0xd9a05a), ball(12.72, 0.88, 30.9, 0.18, 0.08, 0.18, 0x8a5a3a), P(14, 0.8, 30.85, 0.5, 0.02, 0.34, M.cream, G), P(14.6, 0.8, 30.9, 0.3, 0.16, 0.2, BK.steelDark, G), ball(14.6, 0.96, 30.9, 0.12, 0.1, 0.12, M.red, LIT));
    b.push(P(13, 0, 29.9, 0.6, 0.5, 0.6, BK.rubber), P(13, 0.5, 29.6, 0.6, 0.6, 0.1, BK.rubber, G), decal(13, 30.4, 5.4, 3.6, 0x7a3f4a, 3), decal(13, 30.4, 5, 3.2, 0x94505a, 4));
    spawns.push({ kind: 'human', variant: 2, x: 13, z: 29.95, y: 0.5, pose: 'sit', yaw: 0, color: 0x6a7a4a });
    add(lockers(16.4, 30.6, 3, 3, 0x7a8a6a), rack(10, 29.2, 1, 2.4, 2.2, 3));
    for (const [z, y, c] of [[28.6, 0.8, M.cream], [29.4, 0.8, 0xbfa77a], [29, 1.53, 0x8fb0c8]] as const) b.push(P(10, y, z, 0.5, 0.36, 0.6, c, G));
    // Lost property: a crate, and what was handed in.
    add(crate(17.6, 31.8, 0.9));
    b.push(soft(17.6, 0.9, 31.8, 0.2, 0.7, 0.2, M.pink, G), soft(17.78, 1.5, 31.8, 0.5, 0.18, 0.18, M.pink, G), ball(18.0, 1.5, 31.8, 0.24, 0.24, 0.24, M.pink), ball(18.08, 1.56, 31.72, 0.1, 0.1, 0.1, M.white), ...sign(signLines('sign.f04.lost'), 0.07, 17.6, 0.3, 31.34, 2, BK.ink, M.cream));
  }

  // --- PEN 6: the petting pen. Over the stile; count them on the way out --------------------------------------------------------
  {
    const x0 = -33.6, x1 = -22.6, z0 = 13.8, z1 = 24, sz = 18.7;
    b.push(decal((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, M.straw, 3), decal((x0 + x1) / 2 - 1, (z0 + z1) / 2 + 0.6, 6, 5, M.strawDark, 4));
    add(railing('x', z0, x0, x1, 0, M.wood), railing('x', z1, x0, x1, 0, M.wood), railing('z', x0, z0, z1, 0, M.wood), railing('z', x1, z0, sz - 0.7, 0, M.wood), railing('z', x1, sz + 0.7, z1, 0, M.wood));
    for (let x = x0; x <= x1 + 0.01; x += 0.5) b.push(P(x, 0, z0, 0.1, 0.86, 0.03, M.cream, G), P(x, 0, z1, 0.1, 0.86, 0.03, M.cream, G));
    for (let z = z0; z <= z1 + 0.01; z += 0.5) { b.push(P(x0, 0, z, 0.03, 0.86, 0.1, M.cream, G)); if (Math.abs(z - sz) > 0.8) b.push(P(x1, 0, z, 0.03, 0.86, 0.1, M.cream, G)); }
    // The stile: four steps up, four down, through the gap in the fence.
    [0.22, 0.44, 0.66, 0.88, 0.88, 0.66, 0.44, 0.22].forEach((h, i) => b.push(P(x1 + 1.4 - i * 0.4, 0, sz, 0.4, h, 1.2, i % 2 ? M.wood : M.woodDark)));
    for (const s of [-1, 1]) b.push(P(x1, 0, sz + s * 0.66, 0.12, 1.9, 0.12, M.woodDark), ball(x1, 1.9, sz + s * 0.66, 0.2, 0.2, 0.2, M.amber, LIT));
    add(plateOn(x1 + 1.2, 21, 6, 'paw', M.pink, 0), sign(signLines('sign.f04.petting_pen'), 0.1, x1 + 1.2, 2.2, 20.93, 2, M.pink), [P(x1 + 1.2, 1.1, 21, 0.08, 1.2, 0.06, BK.steelDark, G)]);
    // Inside: bales, a trough, a hutch with a round door, a ball, the pellet machine.
    for (const [x, z, y, q] of [[-32.6, 15, 0, 0], [-31.2, 14.8, 0, 0], [-31.9, 14.9, 0.6, 0], [-24, 22.8, 0, 1]] as const) b.push(soft(x, y, z, q ? 0.7 : 1.2, 0.6, q ? 1.2 : 0.7, M.straw), P(x, y + 0.2, z, q ? 0.72 : 0.06, 0.06, q ? 0.06 : 0.72, M.strawDark, G));
    b.push(P(-27.6, 0, 14.6, 2.2, 0.4, 0.7, M.woodDark), P(-27.6, 0.36, 14.6, 2.0, 0.05, 0.5, 0x61afd4, LIT));
    b.push(P(-31.6, 0, 22.6, 2.8, 1.5, 2.0, M.wood), P(-31.6, 1.5, 22.6, 3.1, 0.9, 2.3, M.red, { shape: 'prismX' }), ball(-31.6, 0.05, 21.57, 1.0, 1.1, 0.1, 0x2a2024), ball(-30.6, 0.9, 21.58, 0.3, 0.3, 0.06, 0x2a2024), ...place(icon('paw', 0.36, M.cream), -32.5, 21.58, 2, 0.9));
    b.push(ball(-28, 0, 20.6, 0.6, 0.6, 0.6, M.teal, { inside: true }), ball(-28, 0.22, 20.6, 0.62, 0.16, 0.62, M.cream), ball(-25.2, 0, 16, 0.4, 0.4, 0.4, M.yellow, { inside: true }), P(-29.6, 0, 17.6, 0.3, 1.3, 0.3, M.woodDark), soft(-29.6, 0.3, 17.6, 0.36, 0.7, 0.36, 0xbfa77a, G), P(-29.6, 1.3, 17.6, 0.9, 0.08, 0.9, M.wood, G));
    b.push(P(-23.5, 0, 14.6, 0.36, 1.0, 0.36, M.red), ball(-23.5, 1.0, 14.6, 0.6, 0.6, 0.6, M.amber, LIT), cyl(-23.5, 1.56, 14.6, 0.3, 0.08, M.red, G), P(-23.5, 0.5, 14.8, 0.16, 0.14, 0.06, BK.steelLight, G));
    for (const [x, z, c, v] of [[-28, 18, 0xffb0d0, 2], [-26, 21, 0xa8e0ff, 2], [-30.6, 19.4, 0xfff0a0, 2], [-25.6, 16.8, 0xc8f0a8, 2], [-29, 22, 0xd8b8ff, 2]] as const) spawns.push({ kind: 'alien', variant: v, x, z, color: c });
    spawns.push({ kind: 'human', variant: 5, x: -24.8, z: 20.6, pose: 'wave', yaw: Math.PI / 2 });
    add(place(bench(M.wood), -21.2, 16.2, 1));
  }

  // --- PEN 7, by the lift wall: empty. The bars are bent out and something has left prints up the wall ------------------------
  {
    const x0 = -34.3, x1 = -27.4, z0 = 1.7, z1 = 7.5, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, gap = (t: number): boolean => t > -32.5 && t < -30.3;
    b.push(P(xm, 0, zm, x1 - x0 + 0.3, 0.1, z1 - z0 + 0.3, BK.steelDark), P(xm, 3.3, zm, x1 - x0 + 0.3, 0.16, z1 - z0 + 0.3, BK.steelDark));
    add(bars('x', z0, x0, x1, 0.1, 3.2), bars('z', x0, z0, z1, 0.1, 3.2), bars('z', x1, z0, z1, 0.1, 3.2), bars('x', z1, x0, x1, 0.1, 3.2, gap));
    for (const y of [1.2, 2.3]) b.push(P(xm, y, z0, x1 - x0, 0.07, 0.12, M.barLight, G), P(x1, y, zm, 0.12, 0.07, z1 - z0, M.barLight, G), P(-33.4, y, z1, 1.8, 0.07, 0.12, M.barLight, G), P(-28.85, y, z1, 2.9, 0.07, 0.12, M.barLight, G));
    // The bars that were in the gap: stubs top and bottom, two bowed right out, three on the floor.
    for (const t of [-32.05, -31.6, -31.15, -30.7]) b.push(P(t, 2.9, z1, 0.09, 0.4, 0.09, M.bar, G), P(t, 0.1, z1, 0.09, 0.22, 0.09, M.bar, G));
    for (const t of [-32.5, -30.3]) { const s = t < -31 ? -1 : 1; b.push(P(t, 0.1, z1, 0.09, 0.9, 0.09, M.bar), P(t + s * 0.16, 0.96, z1 + 0.2, 0.09, 0.09, 0.5, M.bar, G), P(t + s * 0.32, 1.0, z1 + 0.42, 0.09, 1.3, 0.09, M.bar, G), P(t + s * 0.16, 2.26, z1 + 0.2, 0.09, 0.09, 0.5, M.bar, G), P(t, 2.3, z1, 0.09, 1.0, 0.09, M.bar)); }
    b.push(soft(-31.9, 0, 9.3, 2.3, 0.09, 0.09, M.bar, G), soft(-30.2, 0, 8.7, 0.09, 0.09, 2.0, M.bar, G), soft(-32.9, 0, 8.9, 1.6, 0.09, 0.09, M.bar, G));
    // Inside: a bowl upside down, a tyre with a bite out of it, a mattress, a chain that held for a while, and scratches.
    b.push(cyl(-29.2, 0.1, 5.8, 0.6, 0.2, M.red, G), cyl(-33, 0.1, 6.2, 1.1, 0.3, 0x18161a), cyl(-33, 0.4, 6.2, 0.56, 0.012, BK.steelDark, G), P(-32.6, 0.1, 6.66, 0.5, 0.32, 0.3, BK.steelDark, G), soft(-32.4, 0.1, 2.9, 3.0, 0.26, 1.6, 0x8a7a9a), soft(-33.4, 0.36, 2.9, 0.8, 0.16, 1.0, M.cream, G));
    for (let k = 0; k < 5; k++) b.push(soft(-28.3, 0.1 + k * 0.01, 2.2 + k * 0.3, 0.14, 0.08, 0.26, BK.steelLight, G));
    b.push(P(-28.3, 0.5, 1.72, 0.2, 0.2, 0.06, BK.steelLight, G));
    for (let k = 0; k < 4; k++) b.push(P(-31.4 + k * 0.22, 1.0 + k * 0.06, 1.66, 0.06, 1.3, 0.02, M.cream, G));
    for (let k = 0; k < 3; k++) b.push(decal(-31.7 + k * 0.3, 8.2, 0.08, 1.5, 0x2a2428, 5), decal(-31.7 + k * 0.3, 5.6, 0.08, 2.0, 0x2a2428, 9));
    // Prints, three-toed and luminous: out of the gap, round to the wall, up it, and into the vent whose cover hangs open.
    const print = (x: number, y: number, z: number, wall: boolean): void => { b.push(wall ? ball(-34.9, y, z, 0.03, 0.26, 0.3, M.spore, LIT) : ball(x, 0.022, z, 0.3, 0.02, 0.26, M.spore, LIT)); for (let k = -1; k <= 1; k++) b.push(wall ? ball(-34.9, y + 0.26, z + k * 0.11, 0.03, 0.12, 0.09, M.spore, LIT) : ball(x - 0.2, 0.022, z + k * 0.11, 0.12, 0.02, 0.09, M.spore, LIT)); };
    for (const [x, z] of [[-31.2, 8.6], [-31.9, 9.2], [-32.5, 8.5], [-33.1, 9.2], [-33.7, 8.6], [-34.3, 9.1]] as const) print(x, 0, z, false);
    for (let k = 0; k < 9; k++) print(0, 0.6 + k * 0.72, 8.8 - k * 0.3 + (k % 2) * 0.24, true);
    b.push(P(-34.92, H - 5.2, 5.3, 0.05, 1.2, 1.6, BK.steel, G), P(-34.85, H - 3.96, 6.25, 0.04, 1.1, 2.2, 0x0c0c10, G), ball(-34.82, H - 3.6, 6.5, 0.03, 0.14, 0.14, M.spore, LIT), ball(-34.82, H - 3.6, 6.0, 0.03, 0.14, 0.14, M.spore, LIT));
    // Its plate and number face the hall (+z): that is where anybody looking at the gap stands.
    add([P(-26.4, 0, 8.4, 0.1, 2.3, 0.1, BK.steelDark)], place(plate(7, 'skull', M.red, 5), -26.4, 8.47, 0, 1.1), sign(signLines('sign.f04.pen_7_empty'), 0.1, -26.4, 2.2, 8.47, 0, M.red));
    b.push(...place(digits(7, 0.7, M.red, LIT), xm, z1 + 0.2, 0, 3.5), P(xm, 3.46, z1 + 0.16, 1.4, 0.9, 0.06, BK.ink, G));
    for (let x = -34; x < -27.6; x += 0.5) b.push(decal(x, 8.0, 0.25, 0.3, BK.hazard, 4));
    pickups.push({ kind: 'weapon', wid: 'freeze', x: -29.6, z: 3.2, y: 0.1 });
  }

  // --- The nursery: a walled room in the right-hand corner by the lift ------------------------------------------------------------
  {
    const x0 = 23, z1 = 10.6, wallC = 0x9a8a78;
    add(partition('x', z1, x0, 35, 3.2, wallC, [{ from: 27.2, to: 29.4, top: 2.5 }]), partition('z', x0, 0, z1, 3.2, wallC, [{ from: 3.6, to: 7.6, top: 2.4, bottom: 1.0 }]));
    b.push(decal(29, 5.3, 11.6, 10.2, 0x8a6a58, 3), P(x0, 1.0, 5.6, 0.5, 0.06, 4.1, M.woodDark, G), ...sign(signLines('sign.f04.hatchery'), 0.13, 28.3, 2.6, z1 + 0.16, 0, M.sun), ...place(egg(0, 0, 0, 0.44, M.cream, M.pink), 27.3, z1 + 0.3, 2, 2.64), ...place(egg(0, 0, 0, 0.36, 0xd8d0ff, M.zero), 29.3, z1 + 0.3, 2, 2.66));
    // Three nests under heat lamps along the wall, eggs of three sorts; one has hatched and gone.
    ([[33.4, 5, 0xdff0c8, 0x6fbf5a], [33.4, 7, 0xffe0b0, M.mesa], [33.4, 9, 0xd8d0ff, M.zero]] as const).forEach(([x, z, c, s], i) => {
      b.push(cyl(x, 0, z, 1.9, 0.34, M.straw), cyl(x, 0.3, z, 1.4, 0.06, M.strawDark, G));
      add(heatLamp(x - 1.3, z + 0.9, 2.2, 0.9));
      if (i === 1) { b.push(dome(x - 0.1, 0.34, z, 0.5, 0.3, c), ball(x + 0.4, 0.34, z - 0.3, 0.3, 0.14, 0.26, c), ball(x - 0.5, 0.34, z + 0.36, 0.24, 0.1, 0.2, c)); for (const [px, pz] of [[32.1, 7.5], [31.4, 8.1], [30.6, 8.3], [29.8, 9.0], [29.0, 9.4], [28.5, 10.2], [28.1, 11.2], [27.2, 12]] as const) b.push(ball(px, 0.04, pz, 0.2, 0.02, 0.16, s, LIT)); }
      else for (const [dx, dz, e] of [[-0.3, -0.2, 0.56], [0.3, 0.1, 0.62], [-0.05, 0.4, 0.5]] as const) add(egg(x + dx, z + dz, 0.3, e, c, s));
    });
    // Brooding tanks and their desk on the lift wall; a crib; a shelf of bottles.
    add(tank(25, 1.6, 1.1, 2.5, 0xffd9a0), tank(26.9, 1.6, 1.1, 2.5, 0xa8f0c8), desk(30.4, 1.5, 0, 2.4, acc), rack(24.2, 9.9, 2, 2.2, 2, 3));
    for (let i = 0; i < 6; i++) b.push(cyl(23.5 + (i % 3) * 0.6, i < 3 ? 0.73 : 1.4, 9.9, 0.2, 0.34, ([M.pink, M.spore, M.frost] as const)[i % 3]!, { ghost: true, glow: true }), cyl(23.5 + (i % 3) * 0.6, (i < 3 ? 0.73 : 1.4) + 0.34, 9.9, 0.1, 0.08, M.cream, G));
    b.push(P(26, 0, 6.2, 1.8, 0.2, 1.8, M.cream), ...bars('x', 5.3, 25.1, 26.9, 0.2, 0.7, undefined, M.wood), ...bars('x', 7.1, 25.1, 26.9, 0.2, 0.7, undefined, M.wood), ...bars('z', 25.1, 5.3, 7.1, 0.2, 0.7, undefined, M.wood), ...bars('z', 26.9, 5.3, 7.1, 0.2, 0.7, undefined, M.wood), P(26, 0.9, 5.3, 1.9, 0.07, 0.1, M.wood, G), P(26, 0.9, 7.1, 1.9, 0.07, 0.1, M.wood, G), P(25.1, 0.9, 6.2, 0.1, 0.07, 1.9, M.wood, G), P(26.9, 0.9, 6.2, 0.1, 0.07, 1.9, M.wood, G));
    add(plush(26.5, 0.2, 6.7, 0.3, M.teal));
    spawns.push({ kind: 'alien', variant: 2, x: 25.8, z: 6.1, y: 0.2, pose: 'sit', yaw: -Math.PI / 2, color: 0xffb0d0 }, { kind: 'human', variant: 3, x: 28.2, z: 5.2, pose: 'talk', yaw: -Math.PI / 2, color: M.white });
    // The big one in the corner, taped off. It has started to crack and the crack is lit from inside.
    b.push(P(33.2, 0, 1.9, 0.9, 1.6, 0.9, M.cream), ...egg(33.2, 1.9, 0, 2.3, M.cream, M.zero), cyl(33.2, 0, 1.9, 2.2, 0.2, M.straw, G));
    for (const [dx, y, h] of [[-0.1, 1.2, 0.5], [0.06, 1.6, 0.34], [-0.16, 0.86, 0.4]] as const) b.push(P(33.2 + dx, y, 1.02, 0.05, h, 0.03, M.spore, LIT));
    b.push(P(33.0, 1.56, 1.02, 0.3, 0.05, 0.03, M.spore, LIT));
    for (const [x, z] of [[31.6, 0.9], [31.6, 3.5], [34.6, 3.5]] as const) b.push(P(x, 0, z, 0.1, 1.0, 0.1, BK.hazard));
    b.push(P(31.6, 0.8, 2.2, 0.03, 0.1, 2.6, BK.hazard, G), P(33.1, 0.8, 3.5, 3.0, 0.1, 0.03, BK.hazard, G), P(31.6, 0.4, 2.2, 0.03, 0.06, 2.6, BK.ink, G), P(33.1, 0.4, 3.5, 3.0, 0.06, 0.03, BK.ink, G));
    add(heatLamp(31.9, 3.2, 2.6, 0.8), lockers(31.2, 10.1, 2, 4, 0x8a9a7a));
    pickups.push({ kind: 'star', x: 23.9, z: 1.3 }, { kind: 'health', x: 30.8, z: 8.6 });
  }

  // --- The souvenir cart, and the rest of the concourse ------------------------------------------------------------------------
  {
    const x = -12.6, z = 30.6;
    b.push(P(x, 0.3, z, 2.6, 0.7, 1.2, 0x4f8a8c), P(x, 1.0, z, 2.7, 0.06, 1.3, M.cream, G), soft(x, 2.3, z, 3.2, 0.3, 1.9, M.pink, G));
    for (let i = -3; i <= 3; i += 2) b.push(soft(x + i * 0.4, 2.31, z, 0.4, 0.3, 1.92, M.cream, G));
    for (const sx of [-1, 1]) { b.push(P(x + sx * 1.24, 1.0, z - 0.54, 0.06, 1.3, 0.06, M.brass, G), P(x + sx * 1.24, 1.0, z + 0.54, 0.06, 1.3, 0.06, M.brass, G), cyl(x + sx * 0.9, 0, z - 0.66, 0.6, 0.6, BK.rubber, G)); }
    b.push(P(x, 1.5, z + 0.3, 2.3, 0.04, 0.4, M.woodDark, G), ...sign(signLines('sign.f04.gifts'), 0.08, x, 0.44, z - 0.6, 2, M.cream, 0x3a6a6c));
    [M.pink, M.teal, M.amber, M.zero, M.lime].forEach((c, i) => add(plush(x - 0.9 + i * 0.45, i % 2 ? 1.54 : 1.06, z + (i % 2 ? 0.3 : -0.2), 0.3, c)));
    // Balloons with faces, tied to the cart.
    ([[x - 1.4, 3.9, M.pink], [x - 1.7, 4.5, M.teal], [x - 1.2, 4.9, M.amber], [x + 1.5, 4.2, M.zero]] as const).forEach(([bx, by, c]) => b.push(P(bx, 1.2, z - 0.4, 0.02, by - 1.2, 0.02, BK.ink, G), ball(bx, by, z - 0.4, 0.7, 0.8, 0.7, c, { ghost: true, detail: true }), ball(bx - 0.12, by + 0.44, z - 0.72, 0.1, 0.12, 0.06, BK.ink), ball(bx + 0.12, by + 0.44, z - 0.72, 0.1, 0.12, 0.06, BK.ink)));
    spawns.push({ kind: 'alien', variant: 0, x, z: z + 1.3, pose: 'talk', yaw: Math.PI, color: 0xf08b4c });
    pickups.push({ kind: 'health', x: x + 2.4, z: z - 0.4 });
    add(place(bench(M.wood), -17.4, 30.4, 1));
  }
  // "You must be this tall": the mark is at knee height and the top of the board has been bitten off.
  b.push(P(22.6, 0, 33.2, 0.7, 2.0, 0.1, M.cream), P(22.6, 0, 33.2, 0.8, 0.1, 0.3, BK.steelDark, G), P(22.6, 0.5, 33.13, 0.7, 0.07, 0.02, M.red, LIT), P(22.38, 2.0, 33.2, 0.26, 0.3, 0.1, M.cream, G), P(22.9, 2.0, 33.2, 0.1, 0.16, 0.1, M.cream, G));
  for (let k = 1; k < 10; k++) b.push(P(22.38, k * 0.2, 33.13, k % 5 ? 0.14 : 0.26, 0.02, 0.02, BK.ink, G));
  add(sign(signLines('sign.f04.you_must_be'), 0.05, 22.66, 0.62, 33.15, 2, BK.ink, M.cream), sign(signLines('sign.f04.keepers_only'), 0.09, -27.5, 1.3, 28.0, 2, M.amber), [P(-27.5, 0, 28.06, 0.08, 1.3, 0.08, BK.steelDark)]);
  for (let k = 0; k < 4; k++) b.push(cone(22.56 + k * 0.1, 1.96, 33.14, 0.08, 0.1, M.bone));
  // Pictures on the walls, tubs with something spiky in, bins.
  ([[-34.94, 27.5, 1, M.frostSky, 0xcfeaff, 2], [-34.94, 30, 1, M.duskA, M.yellow, 3], [-34.94, 32.5, 1, M.swampSky, M.spore, 1], [34.94, 28, 3, M.lavaSky, M.lava, 2], [34.94, 30.5, 3, M.zeroDeep, M.pink, 4], [12.6, 0.06, 0, M.duskB, M.teal, 2], [16, 0.06, 0, M.frostSky, M.pink, 5], [-12.6, 0.06, 0, M.swampSky, M.amber, 1], [-16, 0.06, 0, M.lavaSky, 0xcfeaff, 3]] as const).forEach(([x, z, q, f, c, e]) => add(poster(x, 1.6, z, q, f, c, e)));
  for (const [x, z, c] of [[-7.6, 13.2, M.teal], [7.6, 13.2, M.pink], [-19, 33, M.lime], [19, 26.6, M.zero], [-23, 10.2, M.amber], [20.2, 9.6, M.teal]] as const) b.push(cyl(x, 0, z, 1.1, 0.6, 0x9a5a3c), cyl(x, 0.6, z, 1.2, 0.07, 0x9a5a3c, G), cone(x, 0.6, z, 0.7, 1.5, 0x2f6e45), cone(x + 0.26, 0.6, z + 0.1, 0.4, 0.9, 0x4f9d5b), cone(x - 0.2, 0.6, z - 0.16, 0.36, 1.1, 0x3f8a50), ball(x, 2.0, z, 0.26, 0.26, 0.26, c, LIT));
  for (const [x, z] of [[-6.8, 17.6], [18.6, 21.2], [-18.4, 27], [8.6, 33.4]] as const) b.push(cyl(x, 0, z, 0.56, 0.9, BK.steelDark), cyl(x, 0.9, z, 0.6, 0.06, M.brass, G), P(x, 0.5, z - 0.29, 0.26, 0.12, 0.02, BK.ink, G));
  add(crates(r, -24.6, 27.6, 3), crates(r, 19.4, 14.8, 3), [P(-33.9, 0, 26.6, 0.9, 1.9, 0.8, 0x4f8fc0), P(-33.44, 0.5, 26.6, 0.02, 1.2, 0.6, M.frost, LIT), P(-33.44, 0.24, 26.6, 0.04, 0.16, 0.4, BK.ink, G)]);
  // Visitors.
  spawns.push({ kind: 'alien', variant: 0, x: -9, z: 15.5, color: 0xec80ae }, { kind: 'alien', variant: 1, x: 9, z: 27.6, color: 0x3fae9c }, { kind: 'human', variant: 4, x: -14, z: 22 }, { kind: 'wizard', variant: 0, x: 14, z: 18.4 }, { kind: 'human', variant: 7, x: 4, z: 33 });

  return {
    blocks: b, spawns, pickups,
    blurb: 'bunker.menagerie.blurb',
    light: { sky: 0x0e0a08, ambient: 0xefd9b6, ambientK: 0.8, bounce: 0x4a3626, key: 0xffe2b8, keyK: 0.48 },
  };
}
