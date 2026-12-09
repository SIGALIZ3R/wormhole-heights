import type { Rng } from '../../core/rng';
import type { Block } from '../blocks';
import type { Q } from '../kit';
import { BK, G, LIT, P, barrel, catwalk, ceilingLamp, console, crate, crates, hazard, lightStrip, partition, pipe, place, rack, railing, riser, stairs, type FloorContent, type FloorKit, type FloorPickup, type FloorSpawn } from './kit';
import { signLines } from '../../i18n';

/**
 * B1, THE LAB. Cold teal light on dark tile. From the lift you look straight at the Maybe Engine, half built on its
 * plinth under a gantry crane. Round it, clockwise from the lift's left:
 *   south-west  the wet lab: island benches of glassware, fume hoods, a reactor kettle, a safety shower
 *   west wall   stairs up to the theory loft (whiteboards, desks, a sofa) with cold storage underneath
 *   north-west  the specimen hall: square tanks with things floating in them and one long wall tank
 *   north       the particle rig: source, beamline with magnets, detector, and a service alley behind it
 *   north-east  the test chamber behind its window wall (unglazed: this world has no glass; a sill keeps you out)
 *   east        the assembly line: a conveyor tended by robot arms
 *   south-east  the server wall and the maths corner
 * A bridge at 3.2 m runs from the loft to the scaffold beside the engine.
 * Coordinates are local: the lift door is at the origin, +z runs into the hall (x -35..35, z 0..50). See ../bunker.ts.
 */

const L = {
  teal: 0x5fe0c8, tealDeep: 0x1f8f86, white: 0xe6ecee, top: 0xcfd8dc, cab: 0x3a4653, navy: 0x232c38, tile: 0x44525d, tileLight: 0x5a6a75,
  glass: 0xbfe6ea, green: 0x7dffb0, pink: 0xff6fae, amber: 0xffb347, violet: 0xa98bff, blue: 0x58b7ff, red: 0xff5a4a, yellow: 0xf2d24b,
  board: 0xf2f4ee, marker: 0x2a3a5c, wall: 0x74858c, floor: 0x36414b, shadow: 0x1b222b, skin: 0xd9c9a2,
} as const;
const LIQUIDS = [L.green, L.pink, L.amber, L.violet, L.blue, L.teal] as const;
export const LAB_H = 11;
/** Top of the loft deck, the bridge and the scaffold. */
export const LOFT_Y = 3.2;
/** Places a walk from the lift must reach (name, local x, z and the height stood at), for the tests. */
export const LAB_ROUTES: readonly (readonly [string, number, number, number])[] = [
  ['wet lab aisle', -20, 8, 0], ['reactor', -15, 19.5, 0], ['cold storage under the loft', -31.5, 30, 0], ['hidden star under the loft', -34, 46.9, 0], ['specimen hall', -18, 39, 0],
  ['engine plinth', 4.5, 21, 0.3], ['rig consoles', 3, 40.5, 0], ['service alley behind the rig', 10, 48.5, 0], ['behind the detector', 15.4, 48.8, 0], ['test chamber', 27, 43.5, 0],
  ['assembly line', 16, 30.3, 0], ['server aisle', 27.2, 8, 0], ['maths corner', 12, 6, 0], ['theory loft', -31.5, 36, LOFT_Y], ['scaffold by the engine', 2, 29.2, LOFT_Y],
];

// --- Lettering (a 3 by 5 dot face; both of this builder's floors use it) -------------------------------------------

const FONT: Record<string, string> = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100', G: '011100101101011',
  H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101',
  O: '010101101101010', P: '110101110100100', Q: '010101101111011', R: '110101110101101', S: '011100010001110', T: '111010010010010', U: '101101101101111',
  V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010', Z: '111001010100111',
  0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110', 4: '101101111001001', 5: '111100110001110', 6: '011100110101010',
  7: '111001010010010', 8: '111101111101111', 9: '111101111001110', '.': '000000000000010', '!': '010010010000010', '?': '110001010000010', '-': '000000111000000',
  ',': '000000000010100', ':': '000010000010000', "'": '010010000000000',
};

/** A line of lettering `size` tall on the plane z = 0, facing +z, centred on x = 0, standing on y = 0 (as kit.digits does). Trim. */
export function text(s: string, size: number, color: number, extra: Partial<Block> = LIT): Block[] {
  const px = size / 5, out: Block[] = [], chars = [...s.toUpperCase()], total = (chars.length * 4 - 1) * px;
  chars.forEach((ch, i) => {
    const g = FONT[ch];
    if (!g) return;
    const x0 = -total / 2 + i * 4 * px;
    for (let r = 0; r < 5; r++) for (let c = 0; c < 3;) {
      if (g[r * 3 + c] !== '1') { c++; continue; }
      let e = c;
      while (e < 3 && g[r * 3 + e] === '1') e++;
      out.push(P(x0 + ((c + e) / 2) * px, (4 - r) * px, 0, (e - c) * px, px, 0.02, color, { ...extra }));
      c = e;
    }
  });
  return out;
}

/** A sign board with lines of lettering, built like text(): facing +z, centred, bottom edge on y = 0. Turn and lift it with place(). */
export function sign(lines: readonly string[], size: number, color: number, bg: number = BK.ink, extra: Partial<Block> = LIT): Block[] {
  const px = size / 5, w = Math.max(...lines.map((l) => l.length)) * 4 * px + size * 1.2, lh = size * 1.6, h = lines.length * lh + size * 0.6;
  const out = [P(0, 0, 0.02, w + 0.08, h + 0.08, 0.04, BK.steelDark, G), P(0, 0.04, 0.045, w, h, 0.012, bg, G)];
  lines.forEach((l, i) => { for (const p of place(text(l, size, color, extra), 0, 0.062, 0, 0.04 + size * 0.6 + (lines.length - 1 - i) * lh)) out.push(p); });
  return out;
}

// --- Glassware and small things (all trim: they stand on worktops) -------------------------------------------------

const flask = (x: number, y: number, z: number, c: number, s = 1): Block[] => [
  P(x, y, z, 0.24 * s, 0.22 * s, 0.24 * s, c, { shape: 'cone', ghost: true, glow: true }), P(x, y + 0.13 * s, z, 0.07 * s, 0.2 * s, 0.07 * s, L.glass, { shape: 'cyl', ghost: true }),
];
const bulb = (x: number, y: number, z: number, c: number, s = 1): Block[] => [
  P(x, y, z, 0.24 * s, 0.24 * s, 0.24 * s, c, { shape: 'sphere', ghost: true, glow: true }), P(x, y + 0.2 * s, z, 0.07 * s, 0.18 * s, 0.07 * s, L.glass, { shape: 'cyl', ghost: true }),
];
const beaker = (x: number, y: number, z: number, c: number, s = 1): Block[] => [
  P(x, y, z, 0.17 * s, 0.16 * s, 0.17 * s, c, { shape: 'cyl', ghost: true, glow: true }), P(x, y + 0.16 * s, z, 0.19 * s, 0.07 * s, 0.19 * s, L.glass, { shape: 'cyl', ghost: true }),
];
function tubes(x: number, y: number, z: number, rng: Rng): Block[] {
  const o = [P(x, y, z, 0.5, 0.05, 0.14, BK.crate, G), P(x, y + 0.12, z, 0.5, 0.02, 0.14, BK.crate, G)];
  for (let i = 0; i < 5; i++) o.push(P(x - 0.2 + i * 0.1, y + 0.03, z, 0.05, rng.range(0.14, 0.24), 0.05, rng.pick(LIQUIDS), { shape: 'cyl', ghost: true, glow: true }));
  return o;
}
/** A retort stand: a flask over a burner, held by a clamp. */
function retort(x: number, y: number, z: number, c: number): Block[] {
  return [
    P(x, y, z, 0.34, 0.03, 0.24, BK.ink, G), P(x - 0.13, y, z, 0.03, 0.72, 0.03, BK.steelLight, G), P(x - 0.05, y + 0.46, z, 0.2, 0.03, 0.03, BK.steelLight, G),
    ...bulb(x + 0.05, y + 0.3, z, c, 0.9), P(x + 0.05, y + 0.03, z, 0.09, 0.12, 0.09, BK.steelDark, { shape: 'cyl', ghost: true }), P(x + 0.05, y + 0.15, z, 0.07, 0.14, 0.07, L.amber, { shape: 'cone', ghost: true, glow: true }),
  ];
}
/** A glass column with rings of packing and a glowing fill: the tall thing on a chemistry bench. */
function still(x: number, y: number, z: number, c: number, h = 1.1): Block[] {
  const o = [P(x, y, z, 0.3, 0.06, 0.3, BK.steelDark, { shape: 'cyl', ghost: true }), P(x, y + 0.06, z, 0.2, h, 0.2, c, { shape: 'cyl', ghost: true, glow: true }), P(x, y + h + 0.06, z, 0.26, 0.1, 0.26, BK.steelDark, { shape: 'cyl', ghost: true })];
  for (let k = 0.25; k < h; k += 0.25) o.push(P(x, y + k, z, 0.24, 0.03, 0.24, L.glass, { shape: 'cyl', ghost: true }));
  return o;
}
function glassware(rng: Rng, x: number, y: number, z: number): Block[] {
  const c = rng.pick(LIQUIDS), k = rng.int(0, 5), s = rng.range(0.85, 1.3);
  return k === 0 ? flask(x, y, z, c, s) : k === 1 ? bulb(x, y, z, c, s) : k === 2 ? beaker(x, y, z, c, s) : k === 3 ? tubes(x, y, z, rng) : k === 4 ? retort(x, y, z, c) : [...beaker(x - 0.1, y, z, c, s), ...flask(x + 0.14, y, z + 0.05, rng.pick(LIQUIDS), 0.8)];
}

/** A stool: you can hop on it. */
const stool = (x: number, z: number, c: number = BK.steelDark): Block[] => [P(x, 0, z, 0.3, 0.02, 0.3, BK.ink, { shape: 'cyl', ghost: true }), P(x, 0, z, 0.07, 0.56, 0.07, BK.steelLight, G), P(x, 0.56, z, 0.38, 0.08, 0.38, c, { shape: 'cyl' })];

/** An island bench along x: cabinets, a pale worktop, a reagent shelf down its spine, a sink, and glassware all over. */
function island(rng: Rng, cx: number, cz: number, len: number): Block[] {
  const o = [P(cx, 0.1, cz, len, 0.8, 1.2, L.cab), P(cx, 0, cz, len - 0.2, 0.1, 1.0, BK.ink), P(cx, 0.9, cz, len + 0.1, 0.07, 1.34, L.top)];
  o.push(P(cx, 1.4, cz, len - 1.8, 0.04, 0.34, L.top, G));
  for (let x = cx - len / 2 + 0.95; x <= cx + len / 2 - 0.9; x += (len - 1.85) / 3) o.push(P(x, 0.97, cz, 0.04, 0.43, 0.3, BK.steelDark, G));
  for (const s of [-1, 1]) {
    o.push(P(cx, 0.82, cz + s * 0.606, len - 0.1, 0.045, 0.012, L.teal, LIT));
    for (let x = cx - len / 2 + 0.5; x < cx + len / 2; x += 1) o.push(P(x, 0.56, cz + s * 0.606, 0.4, 0.035, 0.02, BK.steelLight, G), P(x + 0.5, 0.12, cz + s * 0.603, 0.02, 0.66, 0.01, L.navy, G));
  }
  // Sink and swan-neck tap at the +x end.
  const sx = cx + len / 2 - 0.6;
  o.push(P(sx, 0.972, cz, 0.7, 0.012, 0.6, BK.steelDark, G), P(sx, 0.975, cz, 0.56, 0.012, 0.46, BK.ink, G), P(sx - 0.42, 0.97, cz, 0.05, 0.36, 0.05, BK.steelLight, G), P(sx - 0.3, 1.3, cz, 0.28, 0.05, 0.05, BK.steelLight, G));
  // Reagent bottles along the spine shelf, glassware along both edges of the worktop.
  for (let x = cx - len / 2 + 1.1; x < cx + len / 2 - 1; x += rng.range(0.2, 0.34)) {
    const h = rng.range(0.14, 0.3);
    o.push(P(x, 1.44, cz, 0.13, h, 0.13, rng.pick([...LIQUIDS, L.white, BK.copper]), { shape: 'cyl', ghost: true, glow: rng.next() < 0.4 }), P(x, 1.44 + h, cz, 0.07, 0.05, 0.07, BK.ink, { shape: 'cyl', ghost: true }));
  }
  for (const s of [-1, 1]) for (let x = cx - len / 2 + 0.45; x < cx + len / 2 - 1.3; x += rng.range(0.55, 1.0)) o.push(...glassware(rng, x, 0.97, cz + s * rng.range(0.34, 0.44)));
  o.push(...still(cx - len / 2 + 0.45, 0.97, cz, rng.pick(LIQUIDS), rng.range(0.9, 1.4)));
  // A run of tubing from the column to the shelf.
  o.push(P(cx - len / 2 + 1.4, 1.9, cz, 1.9, 0.04, 0.04, L.glass, { shape: 'round', ghost: true }), P(cx - len / 2 + 2.35, 1.47, cz, 0.04, 0.45, 0.04, L.glass, G));
  return o;
}

/** A fume hood by the south wall, facing +z: a cupboard with a lit cave, a half-drawn sash and a duct to the ceiling. */
function hood(rng: Rng, x: number, h: number): Block[] {
  const c = rng.pick(LIQUIDS), z = 1.0;
  const o = [
    P(x, 0, z, 2.1, 0.9, 1.1, L.cab), P(x, 0.9, z, 2.16, 0.06, 1.16, L.top), P(x, 0.96, z - 0.4, 2.1, 1.5, 0.3, L.white), P(x - 0.98, 0.96, z, 0.14, 1.5, 1.1, L.white), P(x + 0.98, 0.96, z, 0.14, 1.5, 1.1, L.white),
    P(x, 2.46, z, 2.1, 0.5, 1.1, L.white), P(x, 0.98, z - 0.24, 1.8, 1.4, 0.012, c, LIT), P(x, 1.9, z + 0.52, 1.84, 0.5, 0.03, L.glass, G), P(x, 1.86, z + 0.54, 1.9, 0.06, 0.04, BK.steelDark, G),
    P(x, 2.62, z + 0.556, 0.5, 0.12, 0.012, c, LIT), P(x + 0.7, 2.6, z + 0.556, 0.14, 0.14, 0.012, L.red, LIT), P(x, 2.96, z - 0.1, 0.5, h - 2.96, 0.5, BK.steel, G),
    P(x, 0.2, z + 0.556, 0.9, 0.5, 0.012, L.navy, G), P(x, 0.45, z + 0.565, 0.2, 0.2, 0.012, L.yellow, G),
  ];
  for (let i = -1; i <= 1; i++) o.push(...glassware(rng, x + i * 0.55, 0.96, z + 0.05));
  return o;
}

/** A square specimen tank: lit liquid between a steel foot and cap, with whatever floats in it drawn as a shadow on every face. */
function specimen(x: number, z: number, w: number, h: number, c: number, kind: number): Block[] {
  const o = [P(x, 0, z, w + 0.3, 0.5, w + 0.3, BK.steelDark), P(x, 0.5, z, w, h - 1, w, c, { glow: true }), P(x, h - 0.5, z, w + 0.3, 0.5, w + 0.3, BK.steelDark), P(x, h, z, 0.3, 0.6, 0.3, BK.steel, { shape: 'cyl', ghost: true })];
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) o.push(P(x + sx * w / 2, 0.5, z + sz * w / 2, 0.1, h - 1, 0.1, BK.steelDark, G));
  o.push(P(x, 0.16, z + w / 2 + 0.156, 0.5, 0.2, 0.012, c, LIT), P(x + 0.5, 0.2, z + w / 2 + 0.156, 0.12, 0.12, 0.012, L.red, LIT));
  const cy = 0.5 + (h - 1) * 0.5, S = L.shadow;
  // The shadow: built facing +z on the front face, then copied round the other three.
  const fig: Block[] = [];
  const f = (dx: number, dy: number, fw: number, fh: number, shape: Block['shape'] = 'box', col: number = S, glow = false): void => { fig.push(P(dx, cy + dy - fh / 2, w / 2 + 0.012, fw, fh, 0.02, col, { shape, ghost: true, glow })); };
  if (kind === 0) { // something with too many arms
    f(0, 0.3, 0.8, 0.9, 'sphere'); for (let i = -2; i <= 2; i++) f(i * 0.16, -0.5 - Math.abs(i) * 0.06, 0.07, 0.9); f(-0.16, 0.42, 0.14, 0.14, 'sphere', L.white, true); f(0.16, 0.42, 0.14, 0.14, 'sphere', L.white, true); f(0, 0.6, 0.12, 0.12, 'sphere', L.white, true);
  } else if (kind === 1) { // the bones of a fish
    f(0, 0, 1.1, 0.06); for (let i = -3; i <= 3; i++) f(i * 0.14, 0, 0.04, 0.6 - Math.abs(i) * 0.12); f(-0.66, 0, 0.36, 0.4, 'sphere'); f(0.62, 0, 0.06, 0.5); f(-0.7, 0.06, 0.08, 0.08, 'sphere', c, true);
  } else if (kind === 2) { // a boot
    f(-0.1, 0.2, 0.4, 0.9); f(0.12, -0.3, 0.8, 0.34, 'round'); f(0.12, -0.5, 0.86, 0.08);
  } else if (kind === 3) { // a rubber duck, in perfect health
    f(0, -0.1, 0.9, 0.56, 'sphere', L.yellow, true); f(0.26, 0.3, 0.44, 0.44, 'sphere', L.yellow, true); f(0.52, 0.26, 0.22, 0.1, 'round', 0xff8a3d, true); f(0.3, 0.36, 0.07, 0.07, 'sphere', S);
  } else if (kind === 4) { // a brain on a stalk
    f(0, 0.4, 0.9, 0.66, 'sphere'); f(0, -0.1, 0.16, 0.7); f(-0.2, 0.44, 0.3, 0.04, 'box', c, true); f(0.18, 0.56, 0.34, 0.04, 'box', c, true); f(0.05, 0.3, 0.4, 0.04, 'box', c, true); for (let i = -1; i <= 1; i++) f(i * 0.1, -0.65, 0.04, 0.5);
  } else if (kind === 5) { // one very large eye
    f(0, 0.3, 1.0, 1.0, 'sphere', L.white, true); f(0.1, 0.3, 0.5, 0.5, 'sphere', L.tealDeep); f(0.14, 0.3, 0.24, 0.24, 'sphere', S); f(0, -0.6, 0.1, 0.9);
  } else { // gone: bubbles and a crack
    for (const [dx, dy, r] of [[-0.3, -0.6, 0.12], [0.1, -0.2, 0.16], [-0.1, 0.3, 0.1], [0.3, 0.6, 0.14], [0.25, -0.8, 0.08]] as const) f(dx, dy, r, r, 'sphere', L.white, true);
    f(-0.2, 0.4, 0.04, 0.7, 'box', BK.ink); f(-0.08, 0.5, 0.3, 0.04, 'box', BK.ink); f(-0.34, 0.1, 0.3, 0.04, 'box', BK.ink);
  }
  for (const q of [0, 1, 2, 3] as const) o.push(...place(fig.map((p) => ({ ...p })), x, z, q));
  return o;
}

/** A whiteboard on the wall plane through (x, z) facing q: scribbled sums, a graph and something boxed in red. */
function whiteboard(rng: Rng, x: number, y0: number, z: number, q: Q, w: number, h = 1.5): Block[] {
  const o = [P(0, 0, 0.03, w + 0.14, h + 0.14, 0.06, BK.steelLight, G), P(0, 0.07, 0.065, w, h, 0.012, L.board, G), P(0, -0.02, 0.1, w * 0.7, 0.04, 0.1, BK.steelLight, G)];
  const ink = [L.marker, L.marker, 0x2f7d4f, L.red] as const;
  const gx = w / 2 - 0.9;
  for (let r = 0; r * 0.17 < h - 0.75; r++) {
    for (let t = -w / 2 + 0.15 + (r % 3) * 0.1; t < gx - 0.95;) {
      const len = rng.range(0.06, 0.34);
      if (rng.next() < 0.85) o.push(P(t + len / 2, h - 0.12 - r * 0.17, 0.075, len, rng.next() < 0.2 ? 0.1 : 0.045, 0.012, rng.pick(ink), G));
      t += len + rng.range(0.05, 0.14);
    }
  }
  // A graph in the corner: axes and a curve that gets out of hand.
  o.push(P(gx - 0.6, 0.25, 0.075, 0.03, 0.9, 0.012, L.marker, G), P(gx, 0.25, 0.075, 1.2, 0.03, 0.012, L.marker, G));
  for (let i = 0; i < 8; i++) o.push(P(gx - 0.5 + i * 0.14, 0.3 + 0.012 * i * i, 0.075, 0.12, 0.04, 0.012, L.red, G));
  // The answer, boxed.
  o.push(P(-w / 2 + 0.7, 0.2, 0.075, 0.9, 0.03, 0.012, L.red, G), P(-w / 2 + 0.7, 0.5, 0.075, 0.9, 0.03, 0.012, L.red, G), P(-w / 2 + 0.26, 0.2, 0.075, 0.03, 0.33, 0.012, L.red, G), P(-w / 2 + 1.14, 0.2, 0.075, 0.03, 0.33, 0.012, L.red, G), P(-w / 2 + 0.6, 0.32, 0.075, 0.4, 0.07, 0.012, L.marker, G), P(-w / 2 + 0.95, 0.32, 0.075, 0.12, 0.07, 0.012, L.marker, G));
  for (let i = 0; i < 3; i++) o.push(P(-w * 0.2 + i * 0.16, 0.02, 0.11, 0.12, 0.035, 0.035, [L.marker, L.red, 0x2f7d4f][i]!, G));
  return place(o, x, z, q, y0);
}

/** A server cabinet facing q, 0.8 wide, 1 deep: dark, with rows of lamps of which some are having a bad day. */
function server(rng: Rng, x: number, z: number, q: Q, h = 2.2): Block[] {
  const o = [P(0, 0, 0, 0.8, h, 1, L.navy), P(0, 0.06, 0.5, 0.7, h - 0.12, 0.012, BK.ink, G), P(0, h, 0, 0.6, 0.05, 0.8, BK.steelDark, G)];
  for (let y = 0.2; y < h - 0.2; y += 0.24) {
    const n = rng.int(1, 3);
    for (let i = 0; i < n; i++) o.push(P(-0.26 + rng.range(0, 0.4), y, 0.512, rng.range(0.06, 0.22), 0.05, 0.012, rng.next() < 0.12 ? L.red : rng.next() < 0.3 ? L.amber : rng.next() < 0.5 ? L.blue : L.teal, LIT));
    o.push(P(0, y + 0.1, 0.51, 0.66, 0.02, 0.012, BK.steelDark, G));
  }
  return place(o, x, z, q);
}

/** A robot arm on a pedestal, reaching q-ward over its work: only the pedestal and column are in anybody's way. */
function arm(x: number, z: number, q: Q, color: number, holding: number, reach = 1.5): Block[] {
  return place([
    P(0, 0, 0, 0.9, 0.5, 0.9, BK.steelDark, { shape: 'cyl' }), P(0, 0.5, 0, 0.6, 0.12, 0.6, BK.hazard, { shape: 'cyl', ghost: true }), P(0, 0.5, 0, 0.36, 1.5, 0.36, color),
    P(0, 1.9, 0, 0.56, 0.56, 0.56, BK.steelDark, { shape: 'sphere', ghost: true }), P(0, 2.02, reach / 2, 0.26, 0.3, reach, color, { shape: 'round', ghost: true }),
    P(0, 1.98, reach, 0.4, 0.4, 0.4, BK.steelDark, { shape: 'sphere', ghost: true }), P(0, 1.36, reach, 0.18, 0.7, 0.18, color, G), P(0, 1.26, reach, 0.34, 0.12, 0.34, BK.steelDark, { shape: 'cyl', ghost: true }),
    P(-0.13, 1.02, reach, 0.05, 0.26, 0.1, BK.steelLight, G), P(0.13, 1.02, reach, 0.05, 0.26, 0.1, BK.steelLight, G), P(0, 1.0, reach, 0.16, 0.16, 0.16, holding, { shape: 'sphere', ghost: true, glow: true }),
    P(0.19, 0.9, 0, 0.02, 0.5, 0.1, L.teal, LIT), P(0, 0.7, -0.19, 0.05, 1.2, 0.05, BK.ink, G),
  ], x, z, q);
}

/** A desk facing q (you sit at its +z side): top, legs, a monitor, a keyboard, a mug, papers, and a swivel chair (seat top 0.54). */
function desk(rng: Rng, x: number, z: number, q: Q, screen: number = L.teal): Block[] {
  const o = [P(0, 0.7, 0, 1.6, 0.06, 0.8, L.top), P(-0.7, 0, 0, 0.08, 0.7, 0.7, BK.steelDark), P(0.7, 0, 0, 0.08, 0.7, 0.7, BK.steelDark), P(0, 0.3, -0.34, 1.4, 0.4, 0.04, BK.steelDark, G),
    P(0, 0.76, -0.2, 0.2, 0.03, 0.16, BK.ink, G), P(0, 0.78, -0.22, 0.05, 0.2, 0.05, BK.ink, G), P(0, 0.94, -0.2, 0.7, 0.44, 0.04, BK.ink, G), P(0, 0.97, -0.178, 0.62, 0.38, 0.012, screen, LIT),
    P(0, 0.76, 0.12, 0.44, 0.02, 0.15, BK.rubber, G), P(0.5, 0.76, 0.1, 0.09, 0.11, 0.09, rng.pick([L.white, L.red, L.yellow]), { shape: 'cyl', ghost: true }),
    P(-0.52, 0.76, 0.05, 0.3, 0.012, 0.4, L.board, G), P(-0.48, 0.772, 0.1, 0.3, 0.012, 0.4, L.board, G)];
  o.push(P(0, 0, 0.75, 0.5, 0.04, 0.5, BK.ink, { shape: 'cyl', ghost: true }), P(0, 0.04, 0.75, 0.07, 0.4, 0.07, BK.steelLight, G), P(0, 0.44, 0.75, 0.5, 0.1, 0.5, L.tealDeep, { shape: 'round' }), P(0, 0.54, 0.98, 0.46, 0.5, 0.08, L.tealDeep, { shape: 'round', ghost: true }));
  return place(o, x, z, q);
}

export function floor01(kit: FloorKit): FloorContent {
  const H = LAB_H, rng = kit.rng;
  const b: Block[] = kit.shell({ height: H, columns: [[-21, 12.5], [21, 12.5], [-21, 25], [21, 25], [-21, 37.5], [21, 37.5]], wall: L.wall, floorColor: L.floor });
  const add = (...list: Block[][]): void => { for (const l of list) for (const p of l) b.push(p); };
  const spawns: FloorSpawn[] = [], pickups: FloorPickup[] = [];
  /** Floor paint: a flat decal. */
  const paint = (x0: number, x1: number, z0: number, z1: number, c: number, y = 0.012, extra: Partial<Block> = G): void => { b.push(P((x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, 0.008, z1 - z0, c, { ...extra })); };

  // === The Maybe Engine: the centrepiece, on its plinth under the gantry ===========================================
  const EX = 0, EZ = 24.6;
  add([P(EX, 0, 25, 11, 0.3, 11, BK.steelDark), P(EX, 0.3, 25, 10.4, 0.012, 10.4, L.navy, G), P(EX, 0.3, EZ, 8.6, 0.02, 8.6, BK.steel, { shape: 'cyl', ghost: true }), P(EX, 0.3, EZ, 7.6, 0.03, 7.6, L.tealDeep, { shape: 'cyl', ghost: true, glow: true }), P(EX, 0.3, EZ, 7.2, 0.04, 7.2, L.navy, { shape: 'cyl', ghost: true })]);
  add(hazard('x', 19.75, -5.5, 5.5, 0.4, 0.3), hazard('x', 30.25, -5.5, 5.5, 0.4, 0.3), hazard('z', -5.25, 20, 30, 0.4, 0.3), hazard('z', 5.25, 20, 30, 0.4, 0.3));
  // Core: a pedestal, a cradle and the glowing heart.
  add([
    P(EX, 0.3, EZ, 3.2, 0.9, 3.2, BK.steelDark, { shape: 'cyl', ghost: true }), P(EX, 0.3, EZ, 2.2, 0.9, 2.2, BK.steelDark), P(EX, 1.2, EZ, 2.4, 0.5, 2.4, BK.steel, { shape: 'cyl', ghost: true }), P(EX, 1.2, EZ, 1.7, 0.5, 1.7, BK.steel),
    P(EX, 1.7, EZ, 3.4, 3.4, 3.4, L.teal, { shape: 'sphere', ghost: true, glow: true, detail: true }), P(EX, 2.3, EZ, 2.4, 2.2, 2.4, L.tealDeep, { shape: 'cyl' }),
    P(EX, 3.25, EZ, 3.9, 0.3, 3.9, BK.steelDark, { shape: 'cyl', ghost: true }), P(EX, 5.0, EZ, 1.6, 0.6, 1.6, BK.steelDark, { shape: 'cyl', ghost: true }), P(EX, 5.6, EZ, 0.7, 1.4, 0.7, BK.steel, { shape: 'cyl', ghost: true }),
    P(EX, 7.0, EZ, 1.2, 0.3, 1.2, L.teal, { shape: 'cyl', ghost: true, glow: true }),
  ]);
  // Four pylons with ring beams; the west half already wears its shell, the east half is ribs and guts.
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    add([P(EX + sx * 2.7, 0.3, EZ + sz * 2.7, 0.5, 6.2, 0.5, BK.steel), P(EX + sx * 2.7, 0.3, EZ + sz * 2.7, 0.8, 0.3, 0.8, BK.hazard, G), P(EX + sx * 2.7, 6.5, EZ + sz * 2.7, 0.7, 0.2, 0.7, BK.steelDark, G)]);
    for (let y = 1.2; y < 6; y += 1.2) b.push(P(EX + sx * 2.7 + sx * 0.26, y, EZ + sz * 2.7, 0.03, 0.5, 0.14, L.teal, LIT));
  }
  for (const y of [2.9, 4.6, 6.3]) for (const s of [-1, 1]) add([P(EX, y, EZ + s * 2.7, 5.4, 0.22, 0.22, BK.steelDark, G), P(EX + s * 2.7, y, EZ, 0.22, 0.22, 5.4, BK.steelDark, G)]);
  add([P(EX - 2.86, 0.9, EZ, 0.14, 1.9, 4.6, L.white, { shape: 'round' }), P(EX - 2.94, 1.8, EZ, 0.02, 0.1, 4.0, L.teal, LIT)]);
  for (const y of [3.15, 4.85]) add([P(EX - 2.86, y, EZ, 0.14, 1.4, 4.6, L.white, { shape: 'round', ghost: true }), P(EX - 2.94, y + 0.65, EZ, 0.02, 0.1, 4.0, L.teal, LIT)]);
  add([P(EX - 1.2, 3.15, EZ - 2.86, 2.6, 1.4, 0.14, L.white, { shape: 'round', ghost: true }), P(EX - 1.4, 4.85, EZ + 2.86, 2.2, 1.4, 0.14, L.white, { shape: 'round', ghost: true })]);
  // Guts on the open side: a stack of coils, a manifold, loose cable.
  for (let k = 0; k < 4; k++) add([P(EX + 2.2, 1.3 + k * 1.1, EZ - 0.9, 0.8, 0.5, 0.8, BK.copper, { shape: 'cyl', ghost: true }), P(EX + 2.2, 1.5 + k * 1.1, EZ - 0.9, 0.9, 0.1, 0.9, L.amber, { shape: 'cyl', ghost: true, glow: true })]);
  add([P(EX + 2.2, 0.3, EZ - 0.9, 0.5, 4.9, 0.5, BK.steelDark), P(EX + 2.3, 1.0, EZ + 1.1, 0.3, 4.6, 0.3, BK.steel, { shape: 'cyl' }), P(EX + 2.3, 0.3, EZ + 1.1, 0.5, 0.7, 0.5, BK.steelDark), P(EX + 1.6, 4.2, EZ + 1.1, 1.4, 0.2, 0.2, BK.steel, { shape: 'round', ghost: true }),
    P(EX + 3.4, 0.31, EZ + 0.4, 1.6, 0.07, 0.07, BK.ink, { shape: 'round', ghost: true }), P(EX + 4.2, 0.31, EZ - 0.6, 0.07, 0.07, 2, L.red, { shape: 'round', ghost: true }), P(EX + 3.2, 0.31, EZ - 1.6, 2, 0.06, 0.06, BK.hazard, { shape: 'round', ghost: true })]);
  // Work in progress round the plinth: a tool chest, parts, a panel waiting to go on, a drum of cable.
  add([P(4.3, 0.3, 28.6, 1.1, 0.9, 0.6, L.red), P(4.3, 1.2, 28.6, 1.14, 0.05, 0.64, BK.ink, G), P(4.3, 0.6, 28.29, 0.9, 0.03, 0.02, BK.steelLight, G), P(4.3, 0.9, 28.29, 0.9, 0.03, 0.02, BK.steelLight, G), P(4.1, 1.25, 28.6, 0.4, 0.08, 0.1, BK.steelLight, G), P(4.6, 1.25, 28.55, 0.12, 0.16, 0.12, L.teal, { shape: 'sphere', ghost: true, glow: true })]);
  add(crate(-4.4, 21, 0.9, BK.crate, 0.3), crate(-4.3, 22.1, 0.7, BK.steel, 0.3), crate(-4.4, 21, 0.6, BK.crateDark, 1.2));
  add([P(4.6, 0.3, 23.2, 0.14, 1.9, 1.9, L.white, { shape: 'round' }), P(4.5, 0.3, 23.2, 0.3, 0.1, 2.1, BK.crateDark, G), P(3.6, 0.3, 20.6, 0.9, 0.9, 0.9, BK.copper, { shape: 'cyl' }), P(3.6, 1.2, 20.6, 1.0, 0.08, 1.0, BK.steelDark, { shape: 'cyl', ghost: true })]);
  // The gantry crane: four legs, two rails, a bridge, a trolley, and a shell panel hanging on the hook.
  for (const sx of [-1, 1]) {
    for (const z of [18.2, 31.8]) add([P(sx * 7.6, 0, z, 0.6, 8.4, 0.6, BK.hazard), P(sx * 7.6, 0, z, 1.0, 0.4, 1.0, BK.steelDark), P(sx * 7.6, 3, z, 0.62, 0.3, 0.62, BK.ink, G), P(sx * 7.6, 6, z, 0.62, 0.3, 0.62, BK.ink, G)]);
    add([P(sx * 7.6, 8.4, 25, 0.7, 0.6, 14.6, BK.hazard, G), P(sx * 7.6, 8.36, 25, 0.9, 0.06, 14.6, BK.steelDark, G)]);
  }
  add([P(0, 8.7, 23.2, 16, 0.7, 0.8, BK.hazard, { ghost: true, detail: true }), P(0, 8.66, 23.2, 16, 0.06, 1.0, BK.steelDark, G), P(-1.3, 8.2, 23.2, 1.4, 0.5, 1.2, BK.steelDark, G), P(-1.3, 6.4, 23.2, 0.06, 1.8, 0.06, BK.ink, G), P(-1.3, 6.2, 23.2, 0.3, 0.3, 0.3, BK.hazard, { shape: 'sphere', ghost: true }),
    P(-1.3, 5.9, 22.55, 0.05, 0.4, 1.3, BK.ink, G), P(-1.3, 4.6, 21.9, 2.6, 1.4, 0.14, L.white, { shape: 'round', ghost: true }), P(6.9, 8.75, 23.2, 0.5, 0.3, 0.84, L.red, LIT)]);
  for (let x = -7; x <= 7; x += 2) b.push(P(x, 8.82, 23.61, 0.8, 0.4, 0.012, BK.ink, G));

  // === The bridge and the scaffold (3.2 m): loft -> engine ===========================================================
  add(catwalk('x', 29.2, -27.9, 3.6, LOFT_Y, 2), railing('z', 3.55, 28.25, 30.15, LOFT_Y));
  add([P(1.5, LOFT_Y, 28.55, 0.5, 0.36, 0.4, L.red, G), P(-1, LOFT_Y, 29.85, 0.6, 0.6, 0.3, BK.crate, G), P(0.4, LOFT_Y + 1.06, 28.24, 1.2, 0.5, 0.04, BK.ink, G), P(0.4, LOFT_Y + 1.1, 28.262, 1.1, 0.42, 0.012, L.teal, LIT)]);
  pickups.push({ kind: 'star', x: 2.6, z: 29.2, y: LOFT_Y });

  // === South-west: the wet lab ========================================================================================
  paint(-33.6, -8.6, 1.6, 20.4, L.tile); paint(-33.6, -8.6, 20.4, 20.7, L.teal, 0.014, LIT);
  for (let x = -31; x < -9; x += 3.1) paint(x, x + 0.05, 1.6, 20.4, L.tileLight, 0.016);
  for (let z = 4; z < 20; z += 3.1) paint(-33.6, -8.6, z, z + 0.05, L.tileLight, 0.016);
  for (const z of [5.5, 10.5, 15.5]) add(island(rng, -26, z, 7));
  for (const z of [5.5, 10.5]) add(island(rng, -14.5, z, 7));
  for (const [x, z] of [[-27.5, 6.7], [-24.6, 4.3], [-26.2, 11.7], [-23.8, 9.3], [-27, 16.7], [-15.5, 6.7], [-13, 4.3], [-16, 9.3], [-13.2, 11.7]] as const) add(stool(x, z, L.tealDeep));
  for (let x = -32.6; x <= -9; x += 2.36) add(hood(rng, x, H));
  add(pipe('x', 0.9, -33.8, -7.8, H - 2.2, 0.5, BK.steel, 0));
  // Jar shelves on the west wall.
  for (const z of [3.2, 6.7, 10.2]) {
    add(rack(-34.5, z, 1, 3.2, 2.6, 4));
    for (let k = 0; k < 4; k++) for (let t = -1.3; t <= 1.3; t += rng.range(0.3, 0.5)) {
      const h = rng.range(0.2, 0.42), c = rng.pick([...LIQUIDS, L.skin, L.white]);
      b.push(P(-34.5, k === 0 ? 0.18 : (2.6 * k) / 4 + 0.06, z + t, 0.24, h, 0.24, c, { shape: 'cyl', ghost: true, glow: c !== L.skin && c !== L.white && rng.next() < 0.6 }));
    }
  }
  // The reactor kettle: a fat vessel on legs, bubbling something green behind a porthole. A helper robot minds it.
  const RX = -15, RZ = 16.2;
  add([P(RX, 0.6, RZ, 3, 2.6, 3, BK.steelLight, { shape: 'cyl', ghost: true }), P(RX, 0, RZ, 2.1, 3.2, 2.1, BK.steel), P(RX, 3.2, RZ, 3, 0.9, 3, BK.steelLight, { shape: 'dome', ghost: true }),
    P(RX, 1.5, RZ, 3.08, 0.12, 3.08, BK.steelDark, { shape: 'cyl', ghost: true }), P(RX, 2.6, RZ, 3.08, 0.12, 3.08, BK.steelDark, { shape: 'cyl', ghost: true }), P(RX, 1.75, RZ + 1.46, 0.7, 0.7, 0.14, L.green, { shape: 'sphere', ghost: true, glow: true }), P(RX, 1.7, RZ + 1.44, 0.86, 0.8, 0.1, BK.steelDark, { shape: 'sphere', ghost: true }),
    P(RX, 4.0, RZ, 0.5, H - 4.2, 0.5, BK.steel, { shape: 'cyl', ghost: true }), P(RX + 1.0, 3.6, RZ, 0.2, 1.2, 0.2, BK.copper, { shape: 'cyl', ghost: true }), P(RX + 1.0, 4.8, RZ, 0.34, 0.34, 0.34, L.red, { shape: 'sphere', ghost: true, glow: true })]);
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) b.push(P(RX + sx * 1.15, 0, RZ + sz * 1.15, 0.24, 1.2, 0.24, BK.steelDark));
  add(pipe('x', RZ - 1.9, RX - 1.2, RX + 4.2, 0.03, 0.26, L.tealDeep), riser(RX + 4.3, RZ - 1.9, 0, H - 0.5, 0.3, L.tealDeep), console(RX + 3.4, RZ + 1.6, 0, 1.6, L.green));
  add(barrel(-9.5, 16.4, L.tealDeep), barrel(-9.4, 17.1, BK.steel), barrel(-9.6, 17.8, L.yellow), barrel(-9.45, 16.75, L.tealDeep, 0.9));
  spawns.push({ kind: 'robot', variant: 1, x: RX + 3.4, z: RZ + 2.75, pose: 'talk', yaw: Math.PI, color: 0x9fc8c2 });
  // Safety shower by the aisle.
  add([P(-9.4, 0, 13.2, 0.12, 2.5, 0.12, L.yellow), P(-9.4, 2.5, 12.8, 0.1, 0.1, 0.9, L.yellow, G), P(-9.4, 2.3, 12.4, 0.5, 0.16, 0.5, L.yellow, { shape: 'cone', ghost: true }), P(-9.4, 1.5, 12.9, 0.04, 0.9, 0.04, BK.ink, G), P(-9.4, 1.4, 12.9, 0.24, 0.2, 0.03, L.yellow, G)]);
  add(hazard('x', 11.6, -10.2, -8.6, 0.25), hazard('x', 13.6, -10.2, -8.6, 0.25));
  pickups.push({ kind: 'item', id: 'shrink', x: -20.2, z: 8 }, { kind: 'item', id: 'brew', x: -32, z: 12.9 });

  // === West wall: stairs, the theory loft over cold storage ============================================================
  add(stairs(-33.9, 14, 0, LOFT_Y, 2));
  add([P(-31.5, LOFT_Y - 0.2, 34, 7, 0.2, 28, BK.steelDark), P(-31.5, LOFT_Y - 0.002, 34, 6.7, 0.012, 27.7, 0x6a5a4c, G), P(-28.05, LOFT_Y - 0.5, 34, 0.14, 0.3, 28, BK.steel, G), P(-27.97, LOFT_Y - 0.36, 34, 0.02, 0.08, 27.6, L.teal, LIT)]);
  for (const z of [20.4, 25, 32, 39, 47.6]) b.push(P(-28.3, 0, z, 0.3, LOFT_Y - 0.2, 0.3, BK.steelDark));
  add(railing('z', -28.1, 20, 28.2, LOFT_Y), railing('z', -28.1, 30.2, 48, LOFT_Y), railing('x', 20.05, -32.9, -28, LOFT_Y), railing('x', 47.95, -35, -28, LOFT_Y));
  // Up top: whiteboards along the wall, desks facing the hall, a sofa, a coffee corner and a telescope aimed at the engine.
  add(whiteboard(rng, -34.94, LOFT_Y + 0.9, 22.3, 1, 3.6, 1.7), whiteboard(rng, -34.94, LOFT_Y + 0.9, 28.6, 1, 3.8, 1.7), whiteboard(rng, -34.94, LOFT_Y + 0.9, 33, 1, 3.8, 1.7));
  for (const z of [23.5, 26.5]) add(desk(rng, -29.4, z, 3, z < 25 ? L.teal : L.amber));
  add([P(-34.2, LOFT_Y, 40.5, 1, 0.45, 3, 0x7a4f63, { shape: 'round' }), P(-34.6, LOFT_Y + 0.4, 40.5, 0.3, 0.6, 3, 0x7a4f63, { shape: 'round' }), P(-34.2, LOFT_Y + 0.45, 39.5, 0.7, 0.14, 0.7, L.amber, { shape: 'round', ghost: true }),
    P(-32.2, LOFT_Y, 40.5, 1, 0.4, 1.6, BK.crateDark), P(-32.2, LOFT_Y + 0.4, 40.2, 0.5, 0.03, 0.36, L.board, G), P(-32.1, LOFT_Y + 0.4, 40.9, 0.1, 0.12, 0.1, L.white, { shape: 'cyl', ghost: true }),
    P(-31.5, LOFT_Y + 0.004, 40.5, 5.4, 0.012, 4.6, 0x3c6f73, G), P(-31.5, LOFT_Y + 0.008, 40.5, 4.8, 0.012, 4, 0x4f8f8c, G)]);
  add([P(-34.4, LOFT_Y, 45.6, 0.8, 0.9, 2.6, L.cab), P(-34.4, LOFT_Y + 0.9, 45.6, 0.86, 0.05, 2.66, L.top), P(-34.4, LOFT_Y + 0.95, 46.3, 0.4, 0.5, 0.4, BK.ink, G), P(-34.19, LOFT_Y + 1.05, 46.3, 0.02, 0.16, 0.2, L.amber, LIT), P(-34.4, LOFT_Y + 0.95, 45.6, 0.26, 0.3, 0.26, L.glass, { shape: 'cyl', ghost: true }),
    P(-34.4, LOFT_Y + 0.95, 44.9, 0.1, 0.12, 0.1, L.red, { shape: 'cyl', ghost: true }), P(-34.3, LOFT_Y + 0.95, 44.6, 0.1, 0.12, 0.1, L.white, { shape: 'cyl', ghost: true }), P(-34.94, LOFT_Y + 1.5, 45.6, 0.06, 0.9, 1.6, 0xb08a5a, G)]);
  for (let i = 0; i < 9; i++) b.push(P(-34.9, LOFT_Y + 1.6 + rng.range(0, 0.6), 44.95 + (i % 5) * 0.32 + rng.range(-0.05, 0.05), 0.012, 0.22, 0.2, rng.pick([L.yellow, L.pink, L.board, L.green]), G));
  add([P(-29, LOFT_Y, 44, 0.08, 1.3, 0.08, BK.steelDark, G), P(-29.3, LOFT_Y, 44.3, 0.05, 1.3, 0.05, BK.steelDark, G), P(-29.3, LOFT_Y, 43.7, 0.05, 1.3, 0.05, BK.steelDark, G), P(-28.8, LOFT_Y + 1.25, 44, 1.3, 0.2, 0.2, BK.copper, { shape: 'round', ghost: true }), P(-28.1, LOFT_Y + 1.22, 44, 0.16, 0.26, 0.26, BK.ink, { shape: 'round', ghost: true })]);
  add([P(-33.2, LOFT_Y, 21, 0.5, 0.5, 0.5, 0x9c5a3a, { shape: 'cyl' }), P(-33.2, LOFT_Y + 0.5, 21, 0.06, 0.7, 0.06, 0x6a5a3a, G), P(-33.2, LOFT_Y + 1.0, 21, 0.5, 0.12, 0.08, 0x6a5a3a, G)]);
  add(ceilingLamp(-31.5, 26, H, H - LOFT_Y - 3, BK.lamp, 1.3), ceilingLamp(-31.5, 40.5, H, H - LOFT_Y - 3, L.amber, 1.3));
  spawns.push({ kind: 'human', variant: 6, x: -34.05, z: 41.2, y: LOFT_Y + 0.45, pose: 'sit', yaw: Math.PI / 2, color: 0xe6ecee }, { kind: 'alien', variant: 0, x: -33.6, z: 28.6, y: LOFT_Y, pose: 'talk', yaw: -Math.PI / 2, color: 0x9fd6c8 });
  pickups.push({ kind: 'health', x: -32.6, z: 46.6, y: LOFT_Y });
  // Underneath: cold storage. Dim, with a jar wall, frosted cabinets and a chest freezer taped shut.
  paint(-34.6, -28.5, 20.6, 47.8, L.navy);
  for (const z of [22.4, 27.2, 30.4]) {
    add(rack(-34.5, z, 1, 3, 2.6, 4));
    for (let k = 0; k < 4; k++) for (let t = -1.2; t <= 1.2; t += rng.range(0.34, 0.6)) b.push(P(-34.5, k === 0 ? 0.18 : (2.6 * k) / 4 + 0.06, z + t, 0.26, rng.range(0.24, 0.44), 0.26, rng.pick(LIQUIDS), { shape: 'cyl', ghost: true, glow: true }));
  }
  for (const z of [34, 36.2, 38.4]) add([P(-34.3, 0, z, 1.2, 2.3, 2, L.white, { shape: 'round' }), P(-33.69, 0.3, z, 0.02, 1.8, 1.6, L.blue, LIT), P(-33.68, 1.1, z + 0.86, 0.06, 0.5, 0.06, BK.steelLight, G), P(-33.68, 2.05, z, 0.02, 0.1, 0.5, L.teal, LIT)]);
  add([P(-33.6, 0, 43, 2.4, 1, 1.2, L.white, { shape: 'round' }), P(-33.6, 1, 43, 2.44, 0.1, 1.24, L.top, G), P(-33.6, 0.5, 43.61, 0.5, 0.06, 0.04, BK.steelLight, G), P(-32.6, 0.5, 43.61, 0.14, 0.14, 0.012, L.red, LIT)]);
  for (const k of [-1, 0, 1]) b.push(P(-33.6 + k * 0.7, 1.1, 43, 0.3, 0.012, 1.26, L.yellow, G));
  add(hazard('x', 44.1, -34.8, -32.4, 0.16), lightStrip('z', -31.5, 27, 8, LOFT_Y - 0.32, L.blue), lightStrip('z', -31.5, 41, 8, LOFT_Y - 0.32, L.blue));
  add(crate(-30, 46.4, 1.1, BK.steel), crate(-31.3, 46.6, 0.9), crate(-30.1, 46.4, 0.7, BK.crateDark, 1.1));
  pickups.push({ kind: 'star', x: -34, z: 46.9 });

  // === North-west: the specimen hall ==================================================================================
  paint(-27.6, -9.4, 32.2, 49.4, L.navy); paint(-27.6, -9.4, 32, 32.2, L.teal, 0.014, LIT);
  const SPEC: readonly (readonly [number, number, number, number, number, number])[] = [
    [-25, 35.5, 1.8, 3.8, L.green, 0], [-17.4, 35.5, 1.8, 3.8, L.pink, 1], [-12.6, 35.5, 1.8, 3.8, L.amber, 3],
    [-25, 41.5, 1.8, 3.8, L.violet, 4], [-17.4, 41.5, 1.8, 3.8, L.blue, 2], [-12.6, 41.5, 2.2, 4.6, L.teal, 5],
  ];
  for (const [x, z, w, h, c, k] of SPEC) {
    add(specimen(x, z, w, h, c, k), [P(x, h + 0.6, (z + 49.6) / 2, 0.2, 0.2, 49.6 - z, BK.steel, { shape: 'round', ghost: true }), P(x, 0.013, z, w + 1.5, 0.008, w + 1.5, c, LIT), P(x, 0.016, z, w + 1.2, 0.008, w + 1.2, L.navy, G)]);
    b.push(P(x + w / 2 + 0.5, 0, z + w / 2 + 0.3, 0.3, 1.1, 0.3, BK.steelDark), P(x + w / 2 + 0.5, 1.1, z + w / 2 + 0.3, 0.4, 0.3, 0.34, BK.ink, G), P(x + w / 2 + 0.5, 1.14, z + w / 2 + 0.476, 0.32, 0.22, 0.012, c, LIT));
  }
  // The empty one, with its lid on the floor and wet prints leading away under the loft.
  add(specimen(-21, 46.2, 1.8, 3.4, L.green, 6), [P(-19.2, 0, 44.9, 1.9, 0.3, 1.9, BK.steelDark), P(-21, 0.013, 44.8, 2.6, 0.008, 1.2, L.green, { shape: 'sphere', ghost: true, glow: true })]);
  for (let i = 0; i < 9; i++) b.push(P(-22.4 - i * 0.75, 0.016, 44.4 - i * 0.2 + (i % 2) * 0.3, 0.3, 0.008, 0.2, L.green, { shape: 'sphere', ghost: true, glow: true }));
  // The long tank on the north wall: something big, mostly asleep.
  add([P(-18.5, 0, 49.2, 16.4, 0.7, 1.6, BK.steelDark), P(-18.5, 0.7, 49.3, 16, 3.6, 1.4, L.tealDeep, { glow: true }), P(-18.5, 4.3, 49.2, 16.4, 0.5, 1.6, BK.steelDark), P(-18.5, 4.8, 49.3, 15, 0.3, 0.3, BK.steel, { shape: 'round', ghost: true })]);
  for (let x = -26.5; x <= -10.4; x += 4) b.push(P(x, 0.7, 48.56, 0.14, 3.6, 0.1, BK.steelDark, G));
  add([P(-18, 1.3, 48.59, 9, 1.7, 0.02, L.shadow, { shape: 'sphere', ghost: true }), P(-12.6, 1.5, 48.59, 2.6, 1.2, 0.02, L.shadow, { shape: 'sphere', ghost: true }), P(-23.4, 2.0, 48.59, 2.4, 0.5, 0.02, L.shadow, { shape: 'round', ghost: true }), P(-25, 1.6, 48.59, 1.2, 1.3, 0.02, L.shadow, { shape: 'sphere', ghost: true }),
    P(-12.2, 2.1, 48.575, 0.5, 0.5, 0.02, L.yellow, { shape: 'sphere', ghost: true, glow: true }), P(-12.1, 2.18, 48.565, 0.14, 0.34, 0.02, L.shadow, { shape: 'sphere', ghost: true })]);
  for (const [x, y, r] of [[-15, 3.4, 0.2], [-14.4, 3.8, 0.14], [-20, 3.6, 0.16], [-22.6, 1.0, 0.2], [-10.8, 3.2, 0.12]] as const) b.push(P(x, y, 48.59, r, r, 0.02, L.white, { shape: 'sphere', ghost: true, glow: true }));
  add(console(-14, 46.6, 2, 2.4, L.teal), [P(-10.6, 0, 46.8, 0.6, 0.7, 0.6, BK.crate), P(-10.6, 0.7, 46.8, 0.5, 0.4, 0.3, L.amber, { shape: 'round', ghost: true })]);
  spawns.push({ kind: 'human', variant: 6, x: -14, z: 45.5, pose: 'talk', yaw: 0, color: 0xe6ecee }, { kind: 'alien', variant: 2, x: -20, z: 31, color: 0xb7e37a });

  // === Between them: the microscopy bay, with a centrifuge that has been left running ================================
  for (const x of [-25, -17]) {
    add([P(x, 0, 23.6, 3.4, 0.9, 1, L.cab), P(x, 0.9, 23.6, 3.5, 0.06, 1.1, L.top), P(x, 0.82, 24.106, 3.3, 0.045, 0.012, L.teal, LIT)]);
    for (const dx of [-1, 0.2]) add([P(x + dx, 0.96, 23.6, 0.3, 0.05, 0.36, BK.ink, G), P(x + dx, 1.0, 23.5, 0.08, 0.5, 0.08, L.white, G), P(x + dx, 1.4, 23.62, 0.1, 0.12, 0.34, L.white, G), P(x + dx, 1.5, 23.78, 0.07, 0.2, 0.07, BK.ink, { shape: 'cyl', ghost: true }), P(x + dx, 1.02, 23.66, 0.2, 0.02, 0.2, L.teal, LIT)]);
    add(glassware(rng, x + 1.2, 0.96, 23.6), stool(x - 1, 24.7, L.tealDeep));
  }
  add([P(-12.6, 0, 26.2, 1.8, 1.1, 1.8, L.white, { shape: 'round' }), P(-12.6, 1.1, 26.2, 1.5, 0.2, 1.5, BK.steelDark, { shape: 'cyl', ghost: true }), P(-12.6, 1.3, 26.2, 1.2, 0.1, 1.2, L.teal, { shape: 'cyl', ghost: true, glow: true }), P(-12.6, 0.5, 27.106, 0.6, 0.3, 0.012, L.amber, LIT)]);
  spawns.push({ kind: 'human', variant: 6, x: -26, z: 24.7, y: 0.64, pose: 'sit', yaw: Math.PI, color: 0xdfe7ea });

  // === North: the particle rig =========================================================================================
  const BZ = 45.2;
  paint(-8.4, 18, 42.6, 43, L.teal, 0.014, LIT); add(hazard('x', 43.4, -8.4, 18, 0.3));
  // Source: a fat drum wound with coils.
  add([P(-6.4, 0, BZ, 2.6, 0.5, 2.6, BK.steelDark), P(-6.4, 0.5, BZ, 2.2, 3, 2.2, BK.steel, { shape: 'cyl' }), P(-6.4, 3.5, BZ, 2.2, 0.8, 2.2, BK.steelLight, { shape: 'dome', ghost: true }), P(-6.4, 4.2, BZ, 0.3, 2.8, 0.3, L.teal, { shape: 'cyl', ghost: true, glow: true })]);
  for (let y = 0.9; y < 3.4; y += 0.5) b.push(P(-6.4, y, BZ, 2.34, 0.2, 2.34, BK.copper, { shape: 'cyl', ghost: true }));
  // Beamline with focusing magnets, on stands.
  add([P(3.2, 1.25, BZ, 17, 0.4, 0.4, BK.steelLight, { shape: 'round' }), P(3.2, 1.41, BZ, 17.02, 0.08, 0.42, L.teal, { ghost: true, glow: true, detail: true })]);
  for (let x = -3.6, i = 0; x <= 10.5; x += 2.3, i++) {
    add([P(x, 0, BZ, 0.5, 1.25, 0.5, BK.steelDark), P(x, 0.9, BZ, 1.1, 1.1, 1.3, i % 2 ? L.red : L.blue, { shape: 'round' }), P(x, 0.84, BZ, 1.2, 0.08, 1.4, BK.steelDark, G), P(x, 2.0, BZ, 0.5, 0.16, 0.5, BK.copper, { shape: 'cyl', ghost: true }), P(x, 1.3, BZ - 0.66, 0.3, 0.3, 0.012, L.yellow, LIT)]);
  }
  // Detector: a great block end-on to the beam, its face ringed with lit layers, sprouting cables.
  add([P(14.6, 0, BZ, 4.4, 0.6, 5, BK.steelDark), P(14.6, 0.6, BZ, 4, 4.4, 4.6, L.cab), P(12.58, 0.75, BZ, 0.04, 4.1, 4.3, BK.ink, G)]);
  for (const [k, c] of [[3.9, L.tealDeep], [3.1, L.navy], [2.3, L.teal], [1.5, L.navy], [0.8, L.amber]] as const) b.push(P(12.55 - (3.9 - k) * 0.004, 2.8 - k / 2, BZ, 0.03, k, k, c, { shape: 'sphere', ghost: true, glow: c !== L.navy, detail: true }));
  for (let i = 0; i < 6; i++) b.push(P(13.2 + i * 0.55, 5, BZ - 1.6 + (i % 3) * 1.4, 0.12, H - 5.6, 0.12, [BK.ink, L.red, BK.hazard][i % 3]!, G));
  add([P(14.6, 5, BZ, 3.4, 0.3, 4, BK.steelDark, G)]);
  // The beam's second leg: up from the source and over to the engine.
  add([P(-6.4, 6.9, BZ - 2, 0.3, 0.3, 4.3, L.teal, { shape: 'round', ghost: true, glow: true }), P(-3.2, 6.9, BZ - 4, 6.7, 0.3, 0.3, L.teal, { shape: 'round', ghost: true, glow: true }), P(0, 6.9, 33, 0.3, 0.3, 16.7, L.teal, { shape: 'round', ghost: true, glow: true, detail: true })]);
  for (const z of [30, 34, 38]) add([P(0, 6.75, z, 0.9, 0.6, 0.7, z === 34 ? L.red : L.blue, { shape: 'round', ghost: true }), P(0, 7.35, z, 0.06, H - 7.35, 0.06, BK.steelDark, G)]);
  add(console(-1, 41.4, 2, 3.2, L.teal), console(4.6, 41.4, 2, 2.4, L.amber), [P(8, 0, 41.4, 0.9, 1.9, 0.8, L.navy), P(8, 0.3, 40.99, 0.7, 1.4, 0.012, BK.ink, G)]);
  for (let y = 0.4; y < 1.7; y += 0.2) b.push(P(8 + rng.range(-0.2, 0.2), y, 40.98, rng.range(0.1, 0.3), 0.05, 0.012, rng.pick([L.teal, L.amber, L.red]), LIT));
  spawns.push({ kind: 'human', variant: 6, x: -1, z: 40.4, pose: 'talk', yaw: 0, color: 0xdfe7ea }, { kind: 'alien', variant: 1, x: 4.6, z: 40.4, pose: 'idle', yaw: 0, color: 0x8fd0ff });
  // The service alley behind the rig: spare magnets, a mop, and what somebody hid behind the detector.
  add(crates(rng, 2, 48.6, 3), barrel(-2.2, 48.8, BK.copper), barrel(-3, 49, BK.steel), [P(6.5, 0, 48.9, 1.1, 1.1, 1.3, L.blue, { shape: 'round' }), P(6.5, 0, 48.9, 1.3, 0.1, 1.5, BK.crate, G), P(9.3, 0, 49.5, 0.05, 1.5, 0.05, BK.crate, G), P(9.3, 0, 49.4, 0.3, 0.14, 0.2, L.white, G), P(9.9, 0, 49.3, 0.34, 0.36, 0.34, L.yellow, { shape: 'cyl' })]);
  pickups.push({ kind: 'weapon', wid: 'shrinkray', x: 15.4, z: 48.8 }, { kind: 'star', x: 11.5, z: 48.8 });

  // === North-east: the test chamber ===================================================================================
  const CX0 = 19, CZ0 = 33, CH = 5;
  add(partition('z', CX0, CZ0, 50, CH, L.wall, [{ from: 36, to: 47, top: 3.5, bottom: 1.0 }], 0.4), partition('x', CZ0, CX0, 35, CH, L.wall, [{ from: 21.5, to: 26.5, top: 3.5, bottom: 1.0 }, { from: 29.5, to: 31.7, top: 2.7 }], 0.4));
  add([P(27, CH, 41.5, 16.4, 0.3, 17.4, BK.steelDark, { inside: true }), P(27, CH - 0.07, 41.5, 15.6, 0.07, 16.6, 0x2a2f38, G)]);
  // Window frames: a sill, mullions and a lit lintel.
  for (let z = 36; z <= 47.01; z += 2.2) b.push(P(CX0, 1, z, 0.16, 2.5, 0.16, BK.steelDark, G));
  for (let x = 21.5; x <= 26.51; x += 2.5) b.push(P(x, 1, CZ0, 0.16, 2.5, 0.16, BK.steelDark, G));
  add([P(CX0, 1, 41.5, 0.5, 0.06, 11, BK.steelLight, G), P(CX0 - 0.21, 3.6, 41.5, 0.02, 0.12, 11, L.red, LIT), P(24, 1, CZ0, 5, 0.06, 0.5, BK.steelLight, G), P(24, 3.6, CZ0 - 0.21, 5, 0.12, 0.02, L.red, LIT)]);
  add([P(29.3, 0, CZ0, 0.2, 2.7, 0.5, BK.hazard, G), P(31.9, 0, CZ0, 0.2, 2.7, 0.5, BK.hazard, G), P(30.6, 2.7, CZ0, 2.8, 0.2, 0.5, BK.hazard, G), P(30.6, 3.1, CZ0 - 0.22, 0.9, 0.34, 0.03, L.red, LIT), P(32.6, 1.3, CZ0 - 0.21, 0.3, 0.4, 0.03, BK.ink, G), P(32.6, 1.4, CZ0 - 0.23, 0.14, 0.14, 0.012, L.red, LIT)]);
  add(hazard('x', CZ0 - 0.7, 29.3, 31.9, 0.5), hazard('z', CX0 - 0.6, 35.5, 47.5, 0.4));
  paint(CX0 + 0.2, 34.6, CZ0 + 0.2, 49.6, 0x2c333d);
  for (let i = 0; i < 4; i++) b.push(P(22 + i * 3.4, CH - 0.14, 41.5, 0.5, 0.07, 12, i % 2 ? BK.lampCool : L.red, LIT));
  // Emitter on a pedestal at the west end, a beam across the room, and the wall it has been arguing with.
  add([P(21.6, 0, 41.5, 1.4, 0.9, 1.4, BK.steelDark), P(21.6, 0.9, 41.5, 0.5, 0.4, 0.5, BK.steel, { shape: 'cyl', ghost: true }), P(22.1, 1.2, 41.5, 2.4, 0.7, 0.7, L.white, { shape: 'round', ghost: true }), P(23.4, 1.25, 41.5, 0.5, 0.6, 0.6, BK.copper, { shape: 'round', ghost: true }),
    P(23.8, 1.38, 41.5, 0.3, 0.34, 0.34, L.red, { shape: 'sphere', ghost: true, glow: true }), P(28.9, 1.5, 41.5, 10, 0.08, 0.08, L.red, { ghost: true, glow: true, detail: true }), P(21.2, 1.9, 41.5, 0.9, 0.3, 0.3, BK.ink, { shape: 'round', ghost: true })]);
  add([P(34.3, 0, 41.5, 1, 3.6, 6, 0x565c66), P(33.78, 0.5, 41.5, 0.03, 2.2, 2.2, L.white, { shape: 'sphere', ghost: true }), P(33.76, 0.85, 41.5, 0.03, 1.5, 1.5, L.red, { shape: 'sphere', ghost: true }), P(33.74, 1.2, 41.5, 0.03, 0.8, 0.8, L.white, { shape: 'sphere', ghost: true }), P(33.72, 1.44, 41.5, 0.03, 0.32, 0.32, L.amber, { shape: 'sphere', ghost: true, glow: true })]);
  for (const [dz, y, r] of [[-2.2, 2.6, 0.7], [1.9, 0.6, 0.9], [2.6, 2.9, 0.5], [-1.6, 0.3, 0.6], [0.6, 3.0, 0.4]] as const) b.push(P(33.77, y, 41.5 + dz, 0.03, r, r, BK.ink, { shape: 'sphere', ghost: true }));
  // Dummies that have seen things, on stands; one has lost its head (it is over by the door).
  for (const [x, z, head] of [[29, 37, 1], [30.5, 45.6, 1], [26.5, 46.5, 0]] as const) {
    add([P(x, 0, z, 0.6, 0.08, 0.6, BK.ink, { shape: 'cyl', ghost: true }), P(x, 0.08, z, 0.1, 0.8, 0.1, BK.steelDark), P(x, 0.85, z, 0.5, 0.7, 0.3, L.yellow, { shape: 'round' }), P(x, 1.1, z + 0.156, 0.2, 0.2, 0.012, BK.ink, G), P(x - 0.36, 1.0, z, 0.14, 0.5, 0.14, L.yellow, { shape: 'round', ghost: true }), P(x + 0.36, 1.0, z, 0.14, 0.5, 0.14, L.yellow, { shape: 'round', ghost: true })]);
    if (head) add([P(x, 1.55, z, 0.34, 0.34, 0.34, L.yellow, { shape: 'sphere', ghost: true }), P(x, 1.68, z + 0.165, 0.2, 0.05, 0.02, BK.ink, G)]);
  }
  add([P(31.6, 0, 34.6, 0.34, 0.34, 0.34, L.yellow, { shape: 'sphere' }), P(24.5, 0.012, 44, 2.6, 0.008, 2, BK.ink, { shape: 'sphere', ghost: true }), P(30, 0.012, 39.5, 1.8, 0.008, 2.4, BK.ink, { shape: 'sphere', ghost: true }), P(27.5, 0.012, 36, 1.4, 0.008, 1.2, BK.ink, { shape: 'sphere', ghost: true })]);
  add(crate(33.6, 48.4, 1.1, BK.steel), crate(32.4, 48.7, 0.8, BK.crate), barrel(20.4, 48.8, L.red), barrel(21.1, 49, L.red), [P(20.6, 0, 35, 0.9, 1.2, 0.9, BK.steelDark), P(20.6, 1.2, 35, 0.7, 0.06, 0.7, L.teal, LIT)]);
  pickups.push({ kind: 'weapon', wid: 'arc', x: 20.6, z: 35, y: 0.7 }, { kind: 'health', x: 33.4, z: 35.2 });
  spawns.push({ kind: 'robot', variant: 0, x: 28, z: 44 });
  // Outside the window: the observation line. Desks facing the opening, a beacon, a scorch that got out anyway.
  add(console(16.8, 37.6, 3, 2.6, L.red), console(16.8, 40.6, 3, 2.6, L.amber), [P(18.2, 0, 34.2, 0.2, 2.6, 0.2, BK.steelDark), P(18.2, 2.6, 34.2, 0.4, 0.36, 0.4, L.red, { shape: 'cyl', ghost: true, glow: true }), P(18.2, 2.96, 34.2, 0.46, 0.06, 0.46, BK.ink, { shape: 'cyl', ghost: true })]);
  add([P(17.7, 0.012, 44.4, 1.6, 0.008, 1.1, BK.ink, { shape: 'sphere', ghost: true })]);
  spawns.push({ kind: 'human', variant: 6, x: 15.7, z: 37.6, pose: 'idle', yaw: Math.PI / 2, color: 0xdfe7ea });
  // On the chamber roof: air handlers and a duct (seen from the loft and the bridge).
  add([P(24, CH + 0.3, 38, 3, 1.4, 2.4, BK.steel), P(24, CH + 0.5, 36.78, 2.4, 1, 0.03, BK.ink, G), P(30, CH + 0.3, 45, 2.4, 1.2, 3, BK.steel), P(30, CH + 1.5, 45, 1.4, 0.2, 1.4, BK.steelDark, { shape: 'cyl', ghost: true }), P(27, CH + 0.3, 41.5, 0.8, 0.8, 9, BK.steelLight, { shape: 'round', ghost: true })]);
  for (let k = 0; k < 4; k++) b.push(P(24, CH + 0.62 + k * 0.2, 36.77, 2.2, 0.06, 0.03, BK.steel, G));

  // === East: the assembly line =========================================================================================
  const AZ = 27.6;
  paint(11, 34.4, 25.6, 29.6, L.navy); add(hazard('x', 25.6, 11, 19.8, 0.25), hazard('x', 25.6, 22.2, 34.4, 0.25), hazard('x', 29.6, 11, 34.4, 0.25));
  add([P(22.5, 0.2, AZ, 22, 0.6, 1.2, BK.steelDark), P(22.5, 0.8, AZ, 22, 0.1, 1.1, BK.rubber), P(22.5, 0.8, AZ - 0.58, 22, 0.16, 0.06, BK.hazard, G), P(22.5, 0.8, AZ + 0.58, 22, 0.16, 0.06, BK.hazard, G), P(34, 0, AZ, 1.6, 2.6, 2, L.cab), P(33.19, 0.95, AZ, 0.02, 0.9, 1.1, BK.ink, G), P(33.19, 2.0, AZ, 0.02, 0.2, 1.0, L.amber, LIT)]);
  for (let x = 12; x <= 33; x += 3) b.push(P(x, 0, AZ, 0.2, 0.2, 1, BK.ink), P(x + 1.5, 0.905, AZ, 0.06, 0.012, 1.08, BK.ink, G));
  for (let x = 12.5; x < 33; x += 2.7) {
    const stage = Math.round((33 - x) / 2.7);
    add([P(x, 0.9, AZ, 0.6, 0.3, 0.6, BK.steel, { shape: 'round', ghost: true })]);
    if (stage < 6) b.push(P(x, 1.2, AZ, 0.4, 0.3, 0.4, L.white, { shape: 'sphere', ghost: true }));
    if (stage < 4) b.push(P(x, 1.3, AZ + 0.19, 0.12, 0.12, 0.05, L.teal, { shape: 'sphere', ghost: true, glow: true }));
    if (stage < 2) b.push(P(x, 1.5, AZ, 0.04, 0.3, 0.04, BK.ink, G), P(x, 1.8, AZ, 0.1, 0.1, 0.1, L.red, { shape: 'sphere', ghost: true, glow: true }));
  }
  add(arm(15.2, AZ - 1.35, 0, L.amber, L.teal, 1.35), arm(19.4, AZ + 1.35, 2, L.white, L.amber, 1.35), arm(25.4, AZ - 1.35, 0, L.white, L.red, 1.35), arm(29.6, AZ + 1.35, 2, L.amber, L.teal, 1.35));
  // The end of the line: finished gizmos in a bin by the engine, and helper robots fetching and waving them through.
  add([P(10.2, 0, AZ, 1.4, 0.9, 1.6, BK.steel), P(10.2, 0.9, AZ, 1.2, 0.02, 1.4, BK.ink, G)]);
  for (const [dx, dz] of [[-0.3, -0.3], [0.2, 0.1], [-0.1, 0.4], [0.3, -0.4]] as const) b.push(P(10.2 + dx, 0.85, AZ + dz, 0.4, 0.34, 0.4, L.white, { shape: 'sphere', ghost: true }), P(10.2 + dx, 1.02, AZ + dz + 0.16, 0.1, 0.1, 0.05, L.teal, { shape: 'sphere', ghost: true, glow: true }));
  spawns.push({ kind: 'robot', variant: 0, x: 8.4, z: 26.2, pose: 'idle', yaw: -Math.PI / 2, color: 0xc9d4d8 }, { kind: 'robot', variant: 1, x: 23, z: 30.4, pose: 'wave', yaw: Math.PI, color: 0xf2c84b });
  add(console(13.5, 30.6, 0, 2.4, L.amber), crates(rng, 32.5, 24.2, 3));

  // === South-east: the server wall and the maths corner ==============================================================
  paint(22, 34.6, 1.3, 23, 0x1e2630);
  for (let z = 2.2; z <= 22.4; z += 0.85) add(server(rng, 34.3, z, 3));
  // The upper tiers of the wall: fronts only, out of reach, and a ladder that reaches the second.
  for (let z = 2.2; z <= 22.4; z += 0.85) for (const y of [2.5, 4.9]) {
    b.push(P(34.4, y, z, 0.9, 2.2, 0.8, L.navy, G));
    for (let k = 0; k < 4; k++) b.push(P(33.94, y + 0.3 + k * 0.5 + rng.range(-0.1, 0.1), z + rng.range(-0.15, 0.15), 0.012, 0.06, rng.range(0.1, 0.4), rng.next() < 0.1 ? L.red : rng.next() < 0.4 ? L.blue : L.teal, { ghost: true, glow: true, detail: k === 0 }));
  }
  add([P(34.2, 2.36, 12.3, 1.3, 0.12, 21, BK.steelDark, G), P(34.2, 4.76, 12.3, 1.3, 0.12, 21, BK.steelDark, G), P(34.2, 7.1, 12.3, 1.3, 0.16, 21, BK.steelDark, G), P(33.6, 7.26, 12.3, 0.1, 0.1, 21, L.teal, { ghost: true, glow: true, detail: true })]);
  add([P(33.3, 0, 15.2, 0.08, 4.6, 0.08, BK.hazard), P(33.3, 0, 16, 0.08, 4.6, 0.08, BK.hazard), P(33.0, 0, 15.6, 0.7, 0.1, 1.1, BK.ink, G)]);
  for (let y = 0.4; y < 4.6; y += 0.4) b.push(P(33.3, y, 15.6, 0.05, 0.05, 0.8, BK.hazard, G));
  // Two free-standing rows with a cold aisle between them.
  for (const x of [25.2, 29.2]) for (let z = 3.4; z <= 11.2; z += 0.85) add(server(rng, x, z, x < 27 ? 1 : 3));
  add([P(27.2, 0.014, 7.3, 2.6, 0.01, 9, 0x24394a, G), P(27.2, 0.018, 7.3, 0.2, 0.01, 8.6, L.blue, LIT), P(27.2, 2.5, 7.3, 4.8, 0.1, 8.9, BK.steelDark, G), P(27.2, 2.44, 7.3, 0.3, 0.06, 8, L.blue, LIT)]);
  add(pipe('z', 31.6, 2, 22, 3.2, 0.3, L.blue), [P(23.4, 0, 14.6, 1.6, 2, 1.2, BK.steel), P(23.4, 0.3, 13.99, 1.2, 1.4, 0.012, BK.ink, G), P(23.4, 2, 14.6, 1, 0.5, 1, BK.steelDark, { shape: 'cyl', ghost: true })]);
  for (let k = 0; k < 5; k++) b.push(P(23.4, 0.45 + k * 0.26, 13.98, 1.1, 0.06, 0.012, BK.steel, G));
  // The operator's desk at the head of the aisle, and a cart of drives that have "failed".
  add(console(27.2, 14.6, 0, 3, L.blue), [P(30.6, 0, 18.6, 0.9, 0.9, 0.6, BK.steel), P(30.6, 0.9, 18.6, 0.8, 0.3, 0.5, BK.ink, G), P(30.4, 1.2, 18.6, 0.3, 0.1, 0.4, L.red, G)]);
  spawns.push({ kind: 'alien', variant: 1, x: 27.2, z: 15.7, pose: 'talk', yaw: Math.PI, color: 0x7db2ff });
  // Maths corner: whiteboards along the south wall, three desks, a meeting table with a model of the engine on it.
  paint(7.4, 21, 1.3, 12, 0x4a4250); paint(8.4, 20, 2.2, 11, 0x5a5062, 0.016);
  add(whiteboard(rng, 7.6, 1.45, 0.02, 0, 3.4, 1.6), whiteboard(rng, 12.75, 1.45, 0.02, 0, 4, 1.6), whiteboard(rng, 17.25, 1.45, 0.02, 0, 4, 1.6));
  add(whiteboard(rng, 12.3, 0.5, 12.3, 2, 2.6, 1.5), [P(12.3, 0.4, 12.33, 2.8, 1.74, 0.06, BK.steelDark), P(11.1, 0, 12.33, 0.08, 0.4, 0.7, BK.ink), P(13.5, 0, 12.33, 0.08, 0.4, 0.7, BK.ink)]);
  for (const [x, c] of [[10, L.teal], [13.4, L.green], [16.8, L.pink]] as const) add(desk(rng, x, 3.6, 0, c));
  add([P(15, 0.72, 8.4, 3.4, 0.08, 1.6, 0xb08a5a, { shape: 'round' }), P(13.8, 0, 8.4, 0.3, 0.72, 0.9, BK.steelDark), P(16.2, 0, 8.4, 0.3, 0.72, 0.9, BK.steelDark), P(15, 0.8, 8.4, 0.5, 0.06, 0.5, BK.steelDark, { shape: 'cyl', ghost: true }), P(15, 0.86, 8.4, 0.4, 0.4, 0.4, L.teal, { shape: 'sphere', ghost: true, glow: true }),
    P(15, 1.02, 8.4, 0.52, 0.04, 0.52, BK.steel, { shape: 'cyl', ghost: true }), P(14, 0.8, 8.1, 0.4, 0.012, 0.5, L.board, G), P(16, 0.8, 8.7, 0.4, 0.012, 0.5, L.board, G), P(16.3, 0.8, 8, 0.1, 0.12, 0.1, L.red, { shape: 'cyl', ghost: true })]);
  for (const [x, z] of [[14, 7], [16, 7], [14, 9.8], [16, 9.8]] as const) add(stool(x, z, 0x7a4f63));
  add([P(19.8, 0, 8.6, 0.5, 0.5, 0.5, 0x9c5a3a, { shape: 'cyl' }), P(19.8, 0.5, 8.6, 0.05, 0.9, 0.05, 0x6a5a3a, G), P(19.6, 1.1, 8.6, 0.4, 0.06, 0.06, 0x6a5a3a, G), P(19.9, 0.9, 8.7, 0.06, 0.06, 0.4, 0x6a5a3a, G)]);
  add(ceilingLamp(15, 8.4, H, H - 3, BK.lamp, 1.4));
  // Crumpled paper round a full bin: the proof is going badly.
  add([P(8.2, 0, 5.4, 0.4, 0.5, 0.4, BK.steelDark, { shape: 'cyl' })]);
  for (let i = 0; i < 9; i++) b.push(P(8.2 + rng.range(-0.8, 0.9), i < 2 ? 0.5 : 0, 5.4 + rng.range(-0.7, 0.9), 0.14, 0.12, 0.14, L.board, { shape: 'sphere', ghost: true }));
  spawns.push({ kind: 'human', variant: 6, x: 13, z: 1.7, pose: 'talk', yaw: Math.PI, color: 0xe6ecee }, { kind: 'human', variant: 7, x: 10, z: 4.35, y: 0.54, pose: 'sit', yaw: Math.PI, color: 0x6f5aa8 }, { kind: 'human', variant: 6, x: 5.6, z: 15, color: 0xdfe7ea }, { kind: 'alien', variant: 0, x: -8, z: 34.5, color: 0x9fe0b4 });

  // === East of the approach: the repair bay ===========================================================================
  // A workbench with a helper in bits, two charging pads (one holds a hoverboard), a parts trolley.
  paint(8.6, 19.4, 14.4, 23.6, L.navy); add(hazard('x', 14.4, 8.6, 19.4, 0.25), hazard('z', 8.6, 14.4, 23.6, 0.25));
  add([P(14, 0, 22.6, 5.4, 0.9, 1, L.cab), P(14, 0.9, 22.6, 5.5, 0.06, 1.1, L.top), P(14, 0.82, 22.094, 5.3, 0.045, 0.012, L.teal, LIT), P(14, 0.96, 23.0, 5.4, 1.2, 0.06, BK.steelDark, G)]);
  for (let i = 0; i < 9; i++) b.push(P(11.7 + i * 0.56, 1.3 + (i % 3) * 0.26, 22.96, 0.06, 0.3 + (i % 2) * 0.12, 0.03, i % 4 ? BK.steelLight : L.red, G));
  add([P(13.2, 0.96, 22.5, 0.8, 0.5, 0.56, 0xc9d4d8, { shape: 'round', ghost: true }), P(14.3, 0.96, 22.5, 0.5, 0.5, 0.5, 0xc9d4d8, { shape: 'sphere', ghost: true }), P(14.3, 1.16, 22.26, 0.16, 0.16, 0.05, L.red, { shape: 'sphere', ghost: true, glow: true }), P(12.2, 0.96, 22.4, 0.7, 0.12, 0.12, 0xc9d4d8, { shape: 'round', ghost: true }),
    P(15.4, 0.96, 22.5, 0.3, 0.06, 0.4, BK.ink, G), P(15.9, 0.96, 22.4, 0.05, 0.05, 0.4, BK.steelLight, G), P(16.2, 0.96, 22.6, 0.2, 0.2, 0.2, BK.copper, { shape: 'cyl', ghost: true }), P(13.6, 1.46, 22.5, 0.03, 0.5, 0.03, L.amber, G), P(13.6, 1.96, 22.5, 0.1, 0.1, 0.1, L.amber, { shape: 'sphere', ghost: true, glow: true })]);
  for (const x of [11, 16]) add([P(x, 0, 17.6, 2.4, 0.12, 2.4, BK.steelDark), P(x, 0.12, 17.6, 2, 0.012, 2, L.teal, { shape: 'cyl', ghost: true, glow: true }), P(x, 0.124, 17.6, 1.7, 0.012, 1.7, L.navy, { shape: 'cyl', ghost: true }), P(x + 1.3, 0, 18.7, 0.3, 1.3, 0.3, BK.steelDark), P(x + 1.3, 1.0, 18.54, 0.2, 0.2, 0.012, L.teal, LIT)]);
  add([P(18.2, 0, 20.6, 0.8, 0.8, 1.2, BK.steel), P(18.2, 0.8, 20.6, 0.7, 0.2, 1.0, BK.ink, G), P(18.2, 1.0, 20.3, 0.3, 0.3, 0.3, 0xc9d4d8, { shape: 'sphere', ghost: true }), P(18.2, 1.0, 20.9, 0.2, 0.36, 0.2, BK.copper, { shape: 'cyl', ghost: true })]);
  spawns.push({ kind: 'robot', variant: 1, x: 16, z: 17.6, y: 0.12, pose: 'cower', yaw: Math.PI, color: 0xc9d4d8 }, { kind: 'human', variant: 8, x: 13.2, z: 21.4, pose: 'talk', yaw: 0, color: 0xf2c84b });

  // === Notices ==========================================================================================================
  // The engine's name board stands on a solid kerb across the lift's centre line: walk straight out and you stop at it
  // and read it, rather than wandering up onto the plinth.
  add(place(sign(signLines('sign.f01.the_maybe_engine'), 0.26, L.teal), 0, 19.2, 2, 0.62), [P(0, 0, 19.25, 4.7, 0.62, 0.16, BK.steelDark), P(0, 0.24, 19.166, 4.6, 0.1, 0.012, L.teal, LIT)]);
  add(place(sign(signLines('sign.f01.if_it_glows'), 0.2, L.yellow), -8.56, 15.6, 1, 1.6), [P(-8.7, 0, 15.6, 0.12, 2.7, 0.12, BK.steelDark)]);
  add(place(sign(signLines('sign.f01.tank_7'), 0.14, L.green), -21, 45.26, 2, 1.5));
  add(place(sign(signLines('sign.f01.specimen_12'), 0.12, L.amber), -12.6, 34.56, 2, 1.5));
  add(place(sign(signLines('sign.f01.days_since_last_bang'), 0.2, L.red), 26.6, 32.76, 2, 3.75));
  add(place(sign(signLines('sign.f01.do_not_erase'), 0.16, L.red, L.board, G), 20.4, 0.52, 0, 2.6));
  add(place(sign(signLines('sign.f01.have_you_tried'), 0.16, L.blue), 27.2, 11.76, 0, 2.62));
  add(place(sign(signLines('sign.f01.quiet'), 0.14, L.amber), -28.02, 26.5, 1, LOFT_Y - 1.0));
  add(place(sign(signLines('sign.f01.beam_on'), 0.18, L.teal), 3.2, 49.92, 2, 3.2));

  // === By the lift: what you meet first ================================================================================
  // A sign-in desk to the right, a rail of lab coats to the left, teal lamps and floor lines that frame the engine.
  add([P(8.6, 0, 9.6, 2.4, 1.05, 0.8, L.cab), P(8.6, 1.05, 9.6, 2.5, 0.06, 0.9, L.top), P(8.6, 0.9, 9.196, 2.3, 0.05, 0.012, L.teal, LIT), P(8.1, 1.11, 9.6, 0.5, 0.02, 0.36, L.board, G), P(9.2, 1.11, 9.7, 0.14, 0.2, 0.14, L.teal, { shape: 'cyl', ghost: true, glow: true })]);
  add([P(-8.2, 0, 9, 0.08, 1.8, 0.08, BK.steelDark), P(-8.2, 0, 11.4, 0.08, 1.8, 0.08, BK.steelDark), P(-8.2, 1.76, 10.2, 0.06, 0.06, 2.5, BK.steelLight, G), P(-8.2, 0, 10.2, 0.5, 0.06, 2.6, BK.ink, G)]);
  for (let i = 0; i < 5; i++) b.push(P(-8.2, 0.7, 9.3 + i * 0.44, 0.5, 1.04, 0.1, i === 3 ? L.pink : L.white, { shape: 'round', ghost: true }));
  for (const sx of [-1, 1]) add([P(sx * 6.2, 0.012, 13.5, 0.14, 0.01, 9, L.teal, LIT)], ceilingLamp(sx * 4, 13, H, 3.6, L.teal, 1.6));
  add(lightStrip('x', 0, 16, 9, H - 2.2, L.teal), lightStrip('x', 0, 34, 9, H - 2.2, L.teal));

  return {
    blocks: b, spawns, pickups, rides: [{ kind: 'board', x: 11, z: 17.6, yaw: Math.PI / 2 }],
    blurb: 'bunker.lab.blurb',
    light: { sky: 0x070d12, ambient: 0xb4dcd8, ambientK: 0.92, bounce: 0x2f4a52, key: 0xeafcff, keyK: 0.5 },
  };
}
