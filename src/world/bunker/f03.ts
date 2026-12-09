import type { Rng } from '../../core/rng';
import type { Block } from '../blocks';
import { bench, type Q } from '../kit';
import { BK, G, LIT, P, barrel, catwalk, console, crate, lightStrip, panel, pipe, place, rack, railing, riser, stairs, tank, type FloorContent, type FloorKit, type FloorPickup, type FloorSpawn } from './kit';
import { signLines } from '../../i18n';

/**
 * B3, The Greenhouse: a jungle farm twelve metres under the lawn.
 *
 * Coordinates are local: the lift door is at the origin, +z runs into the hall (x -35..35, z 0..50). See ../bunker.ts.
 * What is where ('left' is -x and 'right' is +x on the plan; walking out of the lift, -x is on your right hand):
 *   straight ahead   the gravel walk to OLD GNASHER, the plant in the round planter (0, 27), under the wall sun
 *   front left       twelve raised beds under magenta grow lamps, a pump station in the cross aisle
 *   front right      the hydroponic towers; stairs by the walk climb to a catwalk over them and a lookout deck
 *   left wall        the glass potting shed
 *   back left        the mushroom grotto: a rock cave, dark, lit by its mushrooms (two ways in)
 *   back             the orchard of odd trees, compost, hives; reached over the bridge
 *   back right       the waterfall, the pond with its island and stepping stones, the stream that runs west
 * Water is drawn a hand above the floor and not collided with: heroes wade.
 */

const H = 12;
/** Greenhouse colours: wet greens against magenta lamp light, timber and stone. */
const V = {
  floor: 0x4b5349, wall: 0x6d776b, moss: 0x3f6a3c, mossDark: 0x2f5433, gravel: 0x8f886c, gravelDark: 0x756f58,
  leaf: 0x4f9d5b, leafDark: 0x2c6b43, lime: 0x9fd95a, teal: 0x3fae9c, olive: 0x6f9440, vine: 0x3a7a3c,
  soil: 0x47332a, timber: 0x8f6843, timberDark: 0x664830, stone: 0x80837c, stoneDark: 0x5c5f5d, stoneLight: 0x9a9c94,
  water: 0x2f9aa8, waterLight: 0x7fd9da, foam: 0xdaf6f2, grow: 0xff6fd8, warm: 0xffe6b0, sun: 0xffd070, sunRim: 0xff9648,
  white: 0xe6e9e2, frame: 0xdfe5df, glass: 0x9fd8cf, brick: 0x80594a, terracotta: 0xc26a40, sack: 0xbfa77a,
  cave: 0x262a33, caveDark: 0x1a1d24, caveFloor: 0x1d2228, stem: 0xd9d2c4, cyan: 0x58e8ff, violet: 0xb47cff, pink: 0xff7ab8,
  gnash: 0x8e3fa8, gnashDark: 0x5c2470, maw: 0x3c1030, bone: 0xece6d4, orange: 0xf08a3a, melon: 0x6a78e0, yellow: 0xf2cf4e, red: 0xd9534c,
  trunk: 0x6d5140, nutrient: 0xb6f25a,
} as const;

type X = Partial<Block>;
const ball = (x: number, y0: number, z: number, w: number, h: number, d: number, c: number, e: X = G): Block => P(x, y0, z, w, h, d, c, { shape: 'sphere', ...e });
const cone = (x: number, y0: number, z: number, w: number, h: number, c: number, e: X = G): Block => P(x, y0, z, w, h, w, c, { shape: 'cone', ...e });
const cyl = (x: number, y0: number, z: number, dia: number, h: number, c: number, e: X = {}): Block => P(x, y0, z, dia, h, dia, c, { shape: 'cyl', ...e });
const soft = (x: number, y0: number, z: number, w: number, h: number, d: number, c: number, e: X = {}): Block => P(x, y0, z, w, h, d, c, { shape: 'round', ...e });
const dome = (x: number, y0: number, z: number, w: number, h: number, c: number, e: X = G): Block => P(x, y0, z, w, h, w, c, { shape: 'dome', ...e });
/** Paint on the floor: flat, never collided with. `layer` stacks decals without flicker. */
const decal = (x: number, z: number, w: number, d: number, c: number, layer = 1): Block => P(x, 0.012 * layer, z, w, 0.012, d, c, G);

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

// --- Plants ---------------------------------------------------------------------------------------------------------

/** A clump of ferns on the floor: soft, walked through. */
function fern(r: Rng, x: number, z: number, s = 1, c: number = V.leaf): Block[] {
  const out = [cone(x, 0, z, 0.7 * s, 0.9 * s, c)];
  for (let i = 0; i < 3; i++) out.push(cone(x + r.range(-0.5, 0.5) * s, 0, z + r.range(-0.5, 0.5) * s, 0.5 * s, r.range(0.4, 0.75) * s, i % 2 ? V.leafDark : V.lime));
  return out;
}

/** A palm: a ringed trunk you walk round, a crown of four long leaves well overhead. */
function palm(x: number, z: number, h: number, c: number = V.leaf): Block[] {
  const out = [cyl(x, 0, z, 0.42, h, V.trunk)];
  for (let y = 0.5; y < h - 0.2; y += 0.7) out.push(cyl(x, y, z, 0.5, 0.08, V.timberDark, G));
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    out.push(ball(x + dx * 1.5, h - 0.1, z + dz * 1.5, dx ? 3.2 : 0.9, 0.3, dz ? 3.2 : 0.9, c), ball(x + dx * 2.9, h - 0.55, z + dz * 2.9, dx ? 1.5 : 0.7, 0.3, dz ? 1.5 : 0.7, V.leafDark));
  }
  out.push(cone(x, h - 0.1, z, 0.9, 1.1, V.lime), ball(x + 0.25, h - 0.5, z + 0.2, 0.36, 0.36, 0.36, V.orange), ball(x - 0.22, h - 0.55, z + 0.1, 0.32, 0.32, 0.32, V.orange));
  return out;
}

/** An elephant-ear: a thick stalk and three great flat leaves at different heights. The stalk is solid. */
function broadleaf(x: number, z: number, s = 1, c: number = V.leaf): Block[] {
  return [
    cyl(x, 0, z, 0.22 * s, 2.3 * s, V.olive),
    ball(x + 0.8 * s, 1.3 * s, z + 0.1 * s, 1.9 * s, 0.22 * s, 1.2 * s, c), ball(x - 0.7 * s, 1.8 * s, z - 0.3 * s, 1.7 * s, 0.22 * s, 1.1 * s, V.leafDark),
    ball(x + 0.1 * s, 2.25 * s, z + 0.7 * s, 1.2 * s, 0.22 * s, 1.8 * s, V.lime), cone(x, 0, z, 0.8 * s, 0.7 * s, V.leafDark),
  ];
}

/** A stack-bulb: something from further away. Fat segments, a lit tip. Solid at the foot. */
function bulbPlant(x: number, z: number, s = 1, tip: number = V.cyan): Block[] {
  return [
    P(x, 0, z, 0.5 * s, 1.5 * s, 0.5 * s, V.teal),
    ball(x, 0, z, 0.9 * s, 0.8 * s, 0.9 * s, V.teal), ball(x, 0.6 * s, z, 0.7 * s, 0.65 * s, 0.7 * s, V.leaf), ball(x, 1.1 * s, z, 0.52 * s, 0.5 * s, 0.52 * s, V.teal),
    ball(x, 1.5 * s, z, 0.34 * s, 0.34 * s, 0.34 * s, tip, LIT), cone(x + 0.4 * s, 0, z + 0.3 * s, 0.4 * s, 0.5 * s, V.leafDark),
  ];
}

/** A bell-flower: a tall bent stalk with glowing bells hanging off it, out of reach. */
function bells(x: number, z: number, h = 3.2, c: number = V.pink): Block[] {
  const out = [cyl(x, 0, z, 0.14, h, V.leafDark), soft(x + 0.5, h - 0.1, z, 1.1, 0.12, 0.12, V.leafDark, G), cone(x, 0, z, 0.7, 0.6, V.leaf)];
  for (const [dx, dy] of [[0.35, 0.45], [0.7, 0.75], [1.02, 0.5]] as const) out.push(P(x + dx, h - dy, z, 0.03, dy - 0.05, 0.03, V.leafDark, G), cone(x + dx, h - dy - 0.3, z, 0.34, 0.36, c, LIT));
  return out;
}

/** An orchard tree that is not quite a tree: a kinked trunk, coloured canopy, fruit that glows. */
function oddTree(r: Rng, x: number, z: number, s: number, crown: number, fruit: number, y0 = 0): Block[] {
  const out = [cyl(x, y0, z, 0.5 * s, 1.7 * s, V.trunk), cyl(x + 0.22 * s, y0 + 1.5 * s, z - 0.12 * s, 0.4 * s, 1.5 * s, V.trunk, G), dome(x, y0, z, 1.1 * s, 0.3 * s, V.timberDark)];
  out.push(ball(x + 0.2 * s, y0 + 2.6 * s, z, 3 * s, 2.2 * s, 3 * s, crown, { ghost: true, detail: true }), ball(x - 0.9 * s, y0 + 3.5 * s, z + 0.5 * s, 1.9 * s, 1.6 * s, 1.9 * s, crown), ball(x + 1.1 * s, y0 + 3.7 * s, z - 0.5 * s, 1.6 * s, 1.4 * s, 1.6 * s, crown));
  for (let i = 0; i < 5; i++) {
    const a = r.range(0, 6.28), d = r.range(0.7, 1.35) * s, len = r.range(0.25, 0.7);
    out.push(P(x + Math.cos(a) * d, y0 + 2.7 * s - len, z + Math.sin(a) * d, 0.03, len, 0.03, V.timberDark, G), ball(x + Math.cos(a) * d, y0 + 2.7 * s - len - 0.28, z + Math.sin(a) * d, 0.3, 0.3, 0.3, fruit, LIT));
  }
  return out;
}

/** A vine hanging from (x, top, z): a strand with leaves down it. Keep the bottom above head height. */
function vine(r: Rng, x: number, top: number, z: number, len: number, c: number = V.vine): Block[] {
  const out = [P(x, top - len, z, 0.06, len, 0.06, c, G)];
  for (let y = top - 0.5; y > top - len; y -= r.range(0.55, 1)) out.push(soft(x + r.range(-0.15, 0.15), y, z + r.range(-0.15, 0.15), 0.34, 0.14, 0.34, r.next() < 0.3 ? V.lime : V.leaf, G));
  if (r.next() < 0.25) out.push(ball(x, top - len - 0.2, z, 0.24, 0.24, 0.24, V.pink, LIT));
  return out;
}

/** A mushroom: stem and cap, lit. Big ones are walked under, middling ones bumped into, little ones are trim. */
function mushroom(x: number, z: number, h: number, cap: number, c: number, y0 = 0): Block[] {
  const solid = h > 0.6, over = h >= 2.3;
  const out = [cyl(x, y0, z, Math.max(0.12, cap * 0.22), h, V.stem, solid ? {} : G), dome(x, y0 + h - 0.04, z, cap, cap * 0.42, c, solid && !over ? { glow: true } : LIT)];
  out.push(cyl(x, y0 + h - 0.1, z, cap * 0.9, 0.07, V.stem, G), cyl(x, y0 + h * 0.62, z, Math.max(0.16, cap * 0.3), 0.05, V.stem, G));
  if (cap > 0.9) for (const [dx, dz, k] of [[0.22, 0.1, 0.16], [-0.2, 0.2, 0.12], [0.02, -0.26, 0.14], [-0.12, -0.08, 0.1]] as const) out.push(ball(x + dx * cap, y0 + h + cap * (0.38 - Math.hypot(dx, dz) * 0.5) - k * cap * 0.3, z + dz * cap, k * cap, k * cap * 0.6, k * cap, V.white, LIT));
  return out;
}

// --- The farm -------------------------------------------------------------------------------------------------------

type Crop = 'cabbage' | 'root' | 'stalk' | 'melon' | 'eye' | 'tomato';

/** A raised bed along x: a timber box of soil with two rows of one crop, and a grow lamp hung over it. Solid; hop up if you like. */
function bed(r: Rng, x: number, z: number, crop: Crop, w = 6, d = 2.2): Block[] {
  const top = 0.56, out = [P(x, 0, z, w, 0.55, d, V.timber), P(x, 0.5, z, w - 0.24, 0.07, d - 0.24, V.soil, G)];
  for (const s of [-1, 1]) {
    out.push(P(x, 0.27, z + s * (d / 2 + 0.005), w, 0.03, 0.012, V.timberDark, G), P(x, 0.55, z + s * (d / 2 - 0.06), w + 0.04, 0.05, 0.16, V.timberDark, G));
    for (const t of [-1, 1]) out.push(P(x + t * (w / 2 - 0.05), 0, z + s * (d / 2 - 0.05), 0.16, 0.66, 0.16, V.timberDark, G));
  }
  for (const s of [-1, 1]) for (let cx = x - w / 2 + 0.55; cx < x + w / 2 - 0.3; cx += crop === 'stalk' || crop === 'eye' ? 0.62 : 0.82) {
    const cz = z + s * 0.5 + r.range(-0.06, 0.06), k = r.range(0.8, 1.15);
    if (crop === 'cabbage') out.push(ball(cx, top - 0.1, cz, 0.6 * k, 0.48 * k, 0.6 * k, V.lime), dome(cx, top - 0.02, cz, 0.85 * k, 0.22 * k, V.leaf));
    else if (crop === 'root') out.push(cone(cx, top, cz, 0.24, 0.2, V.orange, LIT), cone(cx, top + 0.12, cz, 0.42 * k, 0.6 * k, V.leaf), cone(cx + 0.1, top + 0.1, cz + 0.08, 0.24, 0.4 * k, V.lime));
    else if (crop === 'stalk') out.push(P(cx, top, cz, 0.09, 1.7 * k, 0.09, V.leafDark, G), soft(cx + 0.1, top + 0.7 * k, cz, 0.16, 0.36, 0.16, V.yellow, G), soft(cx - 0.1, top + 1.1 * k, cz, 0.16, 0.34, 0.16, V.yellow, G), cone(cx, top + 1.55 * k, cz, 0.3, 0.5, V.lime), soft(cx, top + 0.35 * k, cz, 0.5, 0.08, 0.14, V.leaf, G));
    else if (crop === 'melon') out.push(ball(cx, top - 0.04, cz, 0.52 * k, 0.46 * k, 0.52 * k, V.melon), soft(cx, top, cz + 0.3, 0.7, 0.07, 0.1, V.leafDark, G), dome(cx + 0.36, top, cz - 0.2, 0.4, 0.12, V.leaf));
    else if (crop === 'tomato') out.push(P(cx, top, cz, 0.05, 1.2, 0.05, V.timberDark, G), cone(cx, top, cz, 0.55, 1.1 * k, V.leafDark), ball(cx + 0.16, top + 0.4, cz - 0.12, 0.2, 0.2, 0.2, V.red), ball(cx - 0.14, top + 0.66, cz - 0.1, 0.18, 0.18, 0.18, V.red), ball(cx + 0.05, top + 0.2, cz + 0.16, 0.18, 0.18, 0.18, V.orange));
    else {
      // Eye flowers: every one of them faces the lift.
      const hgt = 1.15 * k;
      out.push(P(cx, top, cz, 0.07, hgt, 0.07, V.leafDark, G), ball(cx, top + hgt - 0.1, cz, 0.62, 0.62, 0.1, V.yellow), ball(cx, top + hgt + 0.03, cz - 0.04, 0.36, 0.36, 0.1, V.white), ball(cx + r.range(-0.05, 0.05), top + hgt + 0.13, cz - 0.08, 0.15, 0.15, 0.08, BK.ink), soft(cx + 0.2, top + hgt * 0.45, cz, 0.36, 0.07, 0.16, V.leaf, G));
    }
  }
  // The lamp: hung on two wires from the ceiling.
  out.push(...lightStrip('x', x, z, w - 0.8, 3.3, V.grow));
  for (const s of [-1, 1]) out.push(P(x + s * (w / 2 - 0.8), 3.5, z, 0.03, H - 3.5, 0.03, BK.ink, G));
  return out;
}

/** A hydroponic tower standing in its trough (trough top at y0): a white column with pockets of leaf up it. */
function tower(r: Rng, x: number, z: number, y0: number): Block[] {
  const h = 3, out = [cyl(x, y0, z, 0.42, h, V.white), cyl(x, y0 + h, z, 0.5, 0.1, BK.steelDark, G), cyl(x, y0, z, 0.56, 0.12, BK.steelDark, G)];
  for (let k = 0; k < 6; k++) {
    const y = y0 + 0.35 + k * 0.45, [dx, dz] = ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[(k + Math.round(x)) % 4]!;
    out.push(P(x + dx * 0.24, y, z + dz * 0.24, 0.2, 0.14, 0.2, BK.steelDark, G), cone(x + dx * 0.3, y + 0.1, z + dz * 0.3, 0.44, r.range(0.4, 0.62), ([V.leaf, V.lime, V.leafDark, V.teal] as const)[(k * 3 + Math.round(x * 2)) % 4]!));
    if (k % 3 === 1) out.push(ball(x - dx * 0.3, y + 0.05, z - dz * 0.3, 0.22, 0.22, 0.22, k === 1 ? V.red : V.pink));
  }
  return out;
}

/** A sack of soil or feed, slumped. */
const sack = (x: number, z: number, y0 = 0, c: number = V.sack): Block[] => [soft(x, y0, z, 0.8, 0.34, 0.55, c), P(x, y0 + 0.12, z + 0.28, 0.4, 0.12, 0.01, V.leafDark, G)];

/** A clay pot with something growing in it, on y0. */
const pot = (x: number, z: number, y0: number, s: number, c: number): Block[] => [cyl(x, y0, z, 0.3 * s, 0.28 * s, V.terracotta, G), cyl(x, y0 + 0.26 * s, z, 0.36 * s, 0.05 * s, V.terracotta, G), cone(x, y0 + 0.28 * s, z, 0.4 * s, 0.6 * s, c)];

export function floor03(kit: FloorKit): FloorContent {
  const r = kit.rng, acc = kit.color;
  const b: Block[] = kit.shell({
    height: H, lamps: false, wall: V.wall, floorColor: V.floor,
    columns: [[-21, 12.5], [-7, 12.5], [7, 12.5], [21, 12.5], [-21, 25], [21, 25], [-7, 37.5], [7, 37.5]],
  });
  const spawns: FloorSpawn[] = [], pickups: FloorPickup[] = [];
  const add = (...list: Block[][]): void => { for (const l of list) for (const x of l) b.push(x); };

  // --- Light: no white tubes down here. Magenta grow strips and warm ones, turn about, and one wall sun ------------------
  [6.25, 18.75, 31.25, 43.75].forEach((z, i) => [-21, -7, 7, 21].forEach((x, j) => {
    if (z > 40 && x < -15) return; // the grotto stays dark
    add(lightStrip('x', x, z, 6.4, H - 0.2, (i + j) % 2 ? V.warm : V.grow));
  }));
  {
    // The sun stands just proud of the far wall's middle pilaster; the wall's pipes cross in front of it.
    const cy = 7.4, z = kit.D - 0.6, far: X = { ghost: true, glow: true, detail: true };
    b.push(P(0, cy - 3.9, z + 0.06, 7.8, 7.8, 0.06, BK.ink, G), ball(0, cy - 2.7, z, 5.4, 5.4, 0.12, V.sunRim, far), ball(0, cy - 2.2, z - 0.05, 4.4, 4.4, 0.16, V.sun, far));
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, big = k % 3 === 0, s = big ? 0.6 : 0.34, d = big ? 3.4 : 3.2;
      b.push(ball(Math.cos(a) * d, cy + Math.sin(a) * d - s / 2, z, s, s, 0.1, V.sun, far));
    }
  }

  // --- Ground: moss over the slab everywhere but the lobby, gravel walks on the moss ---------------------------------------
  b.push(decal(-20.5, 25.2, 28.6, 48.8, V.moss), decal(20.5, 25.2, 28.6, 48.8, V.moss), decal(0, 29.6, 12.4, 40, V.moss));
  b.push(decal(-22, 11.8, 24.6, 21.4, V.soil, 2), decal(20.6, 9, 24.6, 15.4, BK.floorDark, 2));
  const walk = (x: number, z: number, w: number, d: number): void => { b.push(decal(x, z, w, d, V.gravel, 3), decal(x, z, w + 0.3, d + 0.3, V.gravelDark, 2.5)); };
  walk(0, 14.6, 4, 12.6); // lift to the planter
  b.push(cyl(0, 0.03, 27, 15, 0.012, V.gravelDark, G), cyl(0, 0.036, 27, 14.6, 0.012, V.gravel, G));
  walk(-20.5, 12.4, 27, 2.6); walk(-33.6, 12, 1.8, 20.5); // the beds' cross aisle and the wall walk
  walk(-16.8, 28.6, 19.4, 2.2); // to the potting shed
  walk(0, 38.6, 2.6, 2.4); walk(-4, 39.9, 30, 2); // over the bridge, along the orchard
  walk(-27.5, 34.8, 3, 3.4); walk(-22.4, 33.4, 9, 1.8); walk(-18.4, 31.2, 1.8, 3.2); // round to the grotto mouth
  walk(8.5, 26.5, 3, 2.2); walk(20, 27.2, 20, 2); walk(29.5, 34.4, 2, 12.6); walk(27.5, 43.6, 2, 6); // out to the pond and the falls
  for (let i = 0; i < 70; i++) { const a = r.range(0, 6.28), d = r.range(5, 7.2); b.push(soft(Math.cos(a) * d, 0.04, 27 + Math.sin(a) * d, 0.16, 0.04, 0.16, i % 3 ? V.stoneLight : V.stoneDark, G)); }

  // --- OLD GNASHER: the centrepiece. A planter you can lean on, a bulb, a neck that reaches out over the walk ----------
  {
    const cz = 27;
    // The round planter collides as a round thing: three boxes inside the drawn cylinder.
    b.push(cyl(0, 0, cz, 9, 0.9, V.stone, G), P(0, 0, cz, 5.9, 0.89, 5.9, V.stone), P(0, 0, cz, 7.7, 0.89, 3.2, V.stone), P(0, 0, cz, 3.2, 0.89, 7.7, V.stone));
    b.push(cyl(0, 0.9, cz, 9.24, 0.12, V.stoneDark, G), cyl(0, 0.98, cz, 8.5, 0.06, V.soil, G), cyl(0, 0.3, cz, 9.06, 0.07, V.stoneDark, G), cyl(0, 0.62, cz, 9.06, 0.05, V.stoneDark, G));
    // Bulb (solid core inside the sphere), stem, neck, head.
    b.push(P(0, 0.9, cz, 3, 2.6, 3, V.olive), ball(0, 0.5, cz, 4.7, 3.8, 4.7, V.olive, { ghost: true, detail: true }), ball(0, 0.7, cz, 4.76, 1.1, 4.76, V.leafDark), ball(0.6, 2.2, cz - 1.9, 1.2, 1.0, 0.8, V.lime), ball(-1.5, 1.6, cz - 1.5, 0.9, 0.8, 0.8, V.lime));
    b.push(cyl(0.1, 3.9, cz - 0.1, 1.6, 2.2, V.leaf, G), cyl(0.3, 5.8, cz - 0.5, 1.3, 1.9, V.olive, G), cyl(0.45, 7.4, cz - 1.0, 1.05, 1.5, V.leaf, G), ball(0.45, 8.4, cz - 1.0, 1.5, 1.3, 1.5, V.olive));
    for (const y of [4.6, 5.6, 6.6, 7.5]) b.push(cyl(0.2 + (y - 4.6) * 0.08, y, cz - 0.2 - (y - 4.6) * 0.27, 1.75 - (y - 4.6) * 0.2, 0.12, V.leafDark, G));
    b.push(soft(0.5, 8.2, cz - 2.3, 0.95, 0.95, 2.9, V.olive, G));
    const hz = cz - 4.3, hy = 7.1;
    b.push(ball(0.5, hy, hz, 3.4, 3.2, 3.2, V.gnash, { ghost: true, detail: true }), ball(0.5, hy + 0.5, hz - 1.3, 2.5, 2.1, 0.9, V.maw, { ghost: true, detail: true }), ball(0.5, hy + 2.6, hz + 0.2, 1.6, 0.9, 1.6, V.gnashDark));
    for (let k = -3; k <= 3; k++) b.push(cone(0.5 + k * 0.32, hy + 0.62 - Math.abs(k) * 0.03, hz - 1.72, 0.24, 0.5, V.bone), ball(0.5 + k * 0.32, hy + 1.95 + Math.abs(k) * 0.03, hz - 1.7, 0.22, 0.5, 0.22, V.bone));
    for (const s of [-1, 1]) b.push(ball(0.5 + s * 1.0, hy + 2.35, hz - 1.15, 0.6, 0.6, 0.5, V.yellow, LIT), ball(0.5 + s * 1.0, hy + 2.5, hz - 1.4, 0.24, 0.3, 0.2, BK.ink), ball(0.5 + s * 2.1, hy + 0.9, hz + 0.4, 1.5, 2.2, 0.4, V.pink), ball(0.5 + s * 1.5, hy + 2.5, hz + 0.6, 1.6, 1.5, 0.4, V.pink));
    b.push(ball(0.5, hy - 0.5, hz + 0.7, 2.4, 1.3, 0.4, V.pink), ball(0.5, hy + 3.0, hz + 0.8, 1.5, 1.4, 0.4, V.pink));
    // Lures: lit bulbs on threads, dangling over the walk where a visitor would stop to look up.
    for (const [dx, dz, len, c] of [[-1.3, -1.0, 2.6, V.lime], [1.9, -0.6, 3.3, V.pink], [0.2, -1.9, 1.9, V.cyan], [-0.6, 0.6, 3.0, V.lime]] as const) b.push(P(0.5 + dx, hy - len + 0.4, hz + dz, 0.05, len, 0.05, V.leafDark, G), ball(0.5 + dx, hy - len, hz + dz, 0.5, 0.56, 0.5, c, LIT));
    // Leaves and roots.
    for (const [dx, dz, y, len] of [[1, 0, 3.6, 6.4], [-1, 0, 4.3, 5.6], [0, 1, 4.0, 6.0], [1, 0, 5.8, 4.2], [-1, 0, 6.4, 3.6], [0, 1, 6.9, 3.8]] as const) {
      b.push(ball(dx * (len / 2 + 0.5), y, cz + dz * (len / 2 + 0.5), dx ? len : 2.4, 0.34, dz ? len : 2.4, y > 5 ? V.lime : V.leaf, { ghost: true, detail: true }), ball(dx * (len + 0.6), y - 0.7, cz + dz * (len + 0.6), dx ? 2 : 1.5, 0.3, dz ? 2 : 1.5, V.leafDark));
      b.push(soft(dx * (len / 2 + 0.4), y + 0.26, cz + dz * (len / 2 + 0.4), dx ? len * 0.9 : 0.12, 0.08, dz ? len * 0.9 : 0.12, V.leafDark, G));
    }
    for (const [dx, dz, len] of [[1, 0.3, 3.2], [-1, -0.2, 3.6], [0.3, 1, 3.3], [-0.4, -1, 2.6], [0.8, -0.9, 2.2]] as const) {
      const ax = Math.abs(dx) > Math.abs(dz);
      b.push(soft(dx * 2.6, 0.92, cz + dz * 2.6, ax ? len : 0.5, 0.4, ax ? 0.5 : len, V.trunk, G));
    }
    b.push(soft(-4.2, 0.2, cz - 2.0, 0.45, 0.8, 0.45, V.trunk, G), soft(4.3, 0.2, cz + 1.2, 0.45, 0.8, 0.45, V.trunk, G));
    // What is left of the last gardener: a boot, a hard hat, a trowel, three tidy bones.
    b.push(soft(-2.6, 1.0, cz - 2.3, 0.2, 0.2, 0.34, 0x5a4636, G), P(-2.6, 1.0, cz - 2.18, 0.18, 0.34, 0.14, 0x5a4636, G), dome(-1.9, 1.0, cz - 2.9, 0.4, 0.22, V.yellow), cyl(-1.9, 1.0, cz - 2.9, 0.48, 0.03, V.yellow, G));
    b.push(soft(-3.2, 1.02, cz - 1.5, 0.5, 0.07, 0.07, V.bone, G), soft(-3.0, 1.02, cz - 1.9, 0.07, 0.07, 0.5, V.bone, G), soft(2.6, 1.02, cz - 2.6, 0.46, 0.07, 0.07, V.bone, G), P(2.1, 1.0, cz - 3.0, 0.08, 0.02, 0.3, BK.steelLight, G), P(2.1, 1.0, cz - 3.22, 0.05, 0.04, 0.16, V.timberDark, G));
    // Do not feed: a hand in a red ring with a bar through it, on a post each side of the walk. And a feeding bucket anyway.
    for (const s of [-1, 1]) {
      b.push(P(s * 2.6, 0, 21.2, 0.1, 1.5, 0.1, BK.steelDark), ball(s * 2.6, 1.4, 21.14, 0.9, 0.9, 0.08, V.red, { ghost: true, detail: true }), ball(s * 2.6, 1.5, 21.1, 0.7, 0.7, 0.08, V.white), P(s * 2.6, 1.72, 21.04, 0.2, 0.26, 0.04, BK.ink, G), P(s * 2.6, 1.8, 21.02, 0.74, 0.1, 0.04, V.red, G));
      for (let k = 0; k < 4; k++) b.push(P(s * 2.6 - 0.09 + k * 0.06, 1.96, 21.04, 0.04, 0.12, 0.04, BK.ink, G));
    }
    b.push(cyl(3.3, 0, 22.0, 0.4, 0.4, BK.steel), soft(3.3, 0.3, 22.0, 0.3, 0.18, 0.3, V.red, G), soft(3.36, 0.42, 21.94, 0.1, 0.24, 0.1, V.bone, G));
    add(railing('x', 21.6, -2, 2, 0, V.timber), sign(signLines('sign.f03.do_not_feed'), 0.2, 0, 1.12, 21.56, 2, V.yellow), sign(signLines('sign.f03.he_is_full_of_gardeners'), 0.09, 0, 0.62, 21.56, 2, V.white));
    b.push(P(-0.9, 0.5, 21.6, 0.08, 0.7, 0.06, V.timberDark, G), P(0.9, 0.5, 21.6, 0.08, 0.7, 0.06, V.timberDark, G));
  }

  // --- Front left: the raised beds --------------------------------------------------------------------------------------
  const crops: Crop[][] = [['cabbage', 'root', 'eye'], ['tomato', 'melon', 'stalk'], ['stalk', 'cabbage', 'root'], ['melon', 'eye', 'tomato']];
  [4.3, 8.2, 16.5, 20.4].forEach((z, i) => [-29.4, -22.4, -15.4].forEach((x, j) => add(bed(r, x, z, crops[i]![j]!))));
  // Irrigation: a line down the wall, a branch along every row, a tap at every bed.
  add(pipe('z', -34.3, 2, 23, 0.9, 0.16, acc), riser(-34.3, 23.3, 0, 3, 0.3, BK.steel));
  for (const z of [6.25, 18.45]) {
    add(pipe('x', z, -34, -12.4, 0.08, 0.12, acc));
    for (const x of [-29.4, -22.4, -15.4]) b.push(P(x, 0, z, 0.1, 0.5, 0.1, BK.steelDark, G), soft(x, 0.5, z, 0.22, 0.08, 0.08, V.red, G));
  }
  // The pump station in the cross aisle: a water butt, a pump, sacks, a hand cart, and the scarecrow nobody asked for.
  add(tank(-31.5, 14.3, 1.5, 2.6, V.waterLight), barrel(-30.2, 14.6, 0x3f6f8c), barrel(-29.5, 14.4, 0x3f6f8c));
  b.push(P(-27.8, 0, 14.4, 1.3, 0.9, 0.8, BK.steelDark), cyl(-27.8, 0.9, 14.4, 0.5, 0.5, V.red), P(-27.2, 0.5, 13.99, 0.3, 0.3, 0.02, acc, LIT), soft(-28.8, 0.5, 14.4, 0.9, 0.16, 0.16, BK.steel, G));
  add(sack(-25.6, 14.5), sack(-25.5, 14.45, 0.34, 0xa8946a), sack(-24.6, 14.4), sack(-25.9, 10.2, 0, 0xa8946a), sack(-25.1, 10.15));
  b.push(soft(-17.6, 0.35, 10.4, 1.3, 0.5, 0.8, 0x4f8a5c), cyl(-17.6, 0, 10.02, 0.4, 0.4, BK.rubber, G), cyl(-17.6, 0, 10.78, 0.4, 0.4, BK.rubber, G), soft(-16.7, 0.7, 10.4, 0.7, 0.06, 0.06, V.timberDark, G), dome(-17.6, 0.8, 10.4, 1.1, 0.34, V.soil), cone(-17.4, 0.95, 10.3, 0.3, 0.5, V.lime));
  // Scarecrow: a bucket for a head, one lit eye, arms out, facing the lift.
  b.push(P(-12, 0, 14.4, 0.12, 1.9, 0.12, V.timberDark), soft(-12, 1.35, 14.4, 1.7, 0.1, 0.1, V.timberDark, G), soft(-12, 0.75, 14.4, 0.6, 0.75, 0.3, 0x7a5a8c, G), cyl(-12, 1.55, 14.4, 0.42, 0.46, BK.steel, G), cyl(-12, 2.0, 14.4, 0.62, 0.04, BK.steelDark, G), ball(-12.1, 1.72, 14.18, 0.14, 0.14, 0.06, V.grow, LIT), P(-11.9, 1.76, 14.2, 0.12, 0.03, 0.02, BK.ink, G));
  for (const s of [-1, 1]) b.push(cone(-12 + s * 0.85, 1.1, 14.4, 0.26, 0.3, V.yellow));
  // A tool rack and a seed store against the lift wall; watering cans.
  add(rack(-12.6, 1.0, 0, 3.4, 2.4, 3), rack(-28, 1.0, 0, 3.4, 2.4, 3));
  for (const [x, c] of [[-13.6, V.terracotta], [-12.8, V.lime], [-12, V.sack], [-11.4, V.red], [-29, V.sack], [-28.2, V.melon], [-27.2, V.terracotta]] as const) b.push(soft(x, 0.86, 1.0, 0.5, 0.4, 0.44, c, G), soft(x + 0.2, 1.66, 1.0, 0.44, 0.3, 0.4, c === V.sack ? V.leaf : V.sack, G));
  // Notices: one by the lobby, one for anybody the eye flowers are bothering.
  b.push(P(-10, 0, 10.6, 0.1, 2.0, 0.1, V.timberDark), P(-8.4, 0, 10.6, 0.1, 2.0, 0.1, V.timberDark), P(-12.1, 0, 4.3, 0.08, 1.4, 0.08, V.timberDark));
  add(sign(signLines('sign.f03.b3_greenhouse'), 0.14, -9.2, 1.2, 10.54, 2, V.lime, V.timberDark), sign(signLines('sign.f03.they_are_not'), 0.1, -12.05, 0.9, 4.3, 1, V.white, V.timberDark));
  for (const [x, z] of [[-11.6, 9.6], [-32.8, 22.2]] as const) b.push(cyl(x, 0, z, 0.34, 0.4, 0x5fa8a0), soft(x + 0.3, 0.26, z, 0.4, 0.06, 0.06, 0x5fa8a0, G), soft(x, 0.4, z, 0.06, 0.16, 0.3, 0x5fa8a0, G));
  for (const [x, z] of [[-33.6, 2.2], [-9.6, 2.4], [-9.4, 21.6], [-33.4, 10.6], [-10.2, 17.6]] as const) add(fern(r, x, z, r.range(0.8, 1.3)));
  add(palm(-9.4, 6.4, 5.2), broadleaf(-33.8, 6.3, 1.1), bulbPlant(-10.6, 14.6, 1.1, V.grow));

  // --- Front right: hydroponics ---------------------------------------------------------------------------------------------
  const tx = [10.4, 13, 15.6, 18.2, 20.8, 23.4, 26, 28.6, 31.2];
  for (const z of [3.4, 7.1, 10.4, 15.0]) {
    b.push(P(20.8, 0, z, 22.4, 0.34, 0.9, V.white), P(20.8, 0.3, z, 22.1, 0.05, 0.6, V.nutrient, LIT), P(20.8, 0, z, 22.5, 0.08, 1.0, BK.steelDark, G));
    for (const x of tx) { add(tower(r, x, z, 0.34)); b.push(P(x, 3.44, z, 0.05, 0.1, 0.05, BK.steelDark, G)); }
    add(pipe('x', z, 9.6, 32.4, 3.5, 0.14, V.nutrient));
  }
  add(pipe('z', 32.5, 2.6, 16, 3.62, 0.2, V.nutrient), riser(32.6, 2.4, 0, 3.7, 0.22, V.nutrient), riser(32.6, 16.2, 0, 3.7, 0.22, V.nutrient));
  add(tank(33.2, 5.2, 1.5, 3.2, V.nutrient), tank(33.2, 8.4, 1.5, 3.2, V.grow), tank(33.2, 11.2, 1.2, 2.6, V.waterLight), console(33.5, 14.2, 3, 2.2, V.nutrient), panel(34.94, 1.5, 17.2, 3, 2.4, 1.6, V.nutrient, r));
  add(crate(8.6, 3.2, 0.9), crate(8.7, 4.3, 0.7, BK.crateDark), barrel(8.4, 16.6, V.nutrient), barrel(9.2, 16.9, BK.steel));
  // A lettuce that got ambitious, at the row end nearest the walk, with its rosette.
  b.push(ball(8.2, 0, 10.4, 1.5, 1.2, 1.5, V.lime, {}), dome(8.2, 0.2, 10.4, 2.1, 0.6, V.leaf), cone(8.2, 0.9, 10.4, 0.8, 0.7, V.leafDark), P(8.2, 0, 9.3, 0.08, 1.7, 0.08, BK.steelDark), ball(8.2, 1.34, 9.27, 0.5, 0.5, 0.06, V.yellow), ball(8.2, 1.44, 9.24, 0.3, 0.3, 0.06, 0x4f7fd0), P(8.12, 1.0, 9.26, 0.1, 0.36, 0.02, 0x4f7fd0, G), P(8.28, 0.96, 9.26, 0.1, 0.4, 0.02, 0x4f7fd0, G), ...sign(signLines('sign.f03.lettuce_of'), 0.07, 8.2, 0.52, 9.25, 2, V.white));

  // The catwalk over the towers: stairs by the walk, a run east, a lookout deck, stairs down to the pond.
  const CW = 3.4;
  add(stairs(3.6, 19.6, 1, CW, 2), catwalk('x', 19.6, 10, 30, CW, 2));
  b.push(P(32.2, CW - 0.16, 19.6, 4.4, 0.16, 5, BK.steelDark), P(32.2, CW - 0.002, 19.6, 4.2, 0.012, 4.8, BK.steel, G));
  for (const [x, z] of [[30.2, 17.3], [34.2, 17.3], [30.2, 21.9], [34.2, 21.9]] as const) b.push(P(x, 0, z, 0.2, CW - 0.16, 0.2, BK.steelDark));
  add(railing('z', 34.35, 17.1, 22.1, CW), railing('x', 17.15, 30, 34.4, CW), railing('z', 30.05, 17.1, 18.6, CW), railing('z', 30.05, 20.6, 22.1, CW), railing('x', 22.05, 30, 32, CW));
  add(stairs(33, 28.5, 2, CW, 2));
  // On the deck: a deck chair, a cool box, a spotting scope aimed at the pond.
  b.push(soft(31, CW, 18, 0.7, 0.3, 1.3, 0xe0a04a), soft(31, CW + 0.25, 17.5, 0.7, 0.6, 0.2, 0xe0a04a, G), P(33.6, CW, 17.9, 0.6, 0.4, 0.5, 0x4f8fc0), P(33.6, CW + 0.4, 17.9, 0.64, 0.06, 0.54, V.white, G));
  b.push(P(33.6, CW, 21.2, 0.08, 1.3, 0.08, BK.steelDark), soft(33.6, CW + 1.3, 21.3, 0.2, 0.2, 0.8, BK.steelLight, G), ball(33.6, CW + 1.32, 21.72, 0.16, 0.16, 0.06, V.cyan, LIT));
  // Vines have found the catwalk.
  for (let x = 11; x < 30; x += r.range(1.4, 3)) add(vine(r, x, CW - 0.2, 19.6 + (r.next() < 0.5 ? -1.02 : 1.02), r.range(0.4, 0.9)));

  // --- Left wall: the glass potting shed ----------------------------------------------------------------------------------
  {
    const x0 = -34.4, x1 = -26.4, z0 = 24.7, z1 = 32.7, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, door: [number, number] = [27.7, 29.7];
    b.push(decal(xm, zm, 8, 8, 0x9a8e78, 4), decal(xm, zm, 7.6, 0.06, V.gravelDark, 5), decal(xm, zm, 0.06, 7.6, V.gravelDark, 5));
    // Knee walls (brick, solid), a frame of white steel, a frosted band at the eaves, a glass roof.
    b.push(P(xm, 0, z0, 8, 0.8, 0.24, V.brick), P(xm, 0, z1, 8, 0.8, 0.24, V.brick), P(x0, 0, zm, 0.24, 0.8, 8, V.brick), P(x1, 0, (z0 + door[0]) / 2, 0.24, 0.8, door[0] - z0, V.brick), P(x1, 0, (door[1] + z1) / 2, 0.24, 0.8, z1 - door[1], V.brick));
    for (const z of [z0, z1]) {
      b.push(P(xm, 0.8, z, 8.1, 0.06, 0.32, V.frame, G), P(xm, 2.3, z, 8, 0.4, 0.1, V.glass, G), P(xm, 1.55, z, 8, 0.05, 0.06, V.frame, G));
      for (let x = x0; x <= x1 + 0.01; x += 2) b.push(P(x, 0, z, 0.12, 2.7, 0.12, V.frame));
    }
    b.push(P(x0, 2.3, zm, 0.1, 0.4, 8, V.glass, G), P(x1, 2.3, zm, 0.1, 0.4, 8, V.glass, G), P(x0, 1.55, zm, 0.06, 0.05, 8, V.frame, G));
    for (const x of [x0, x1]) for (let z = z0 + 2; z < z1 - 0.01; z += 2) if (!(x === x1 && z > door[0] - 0.5 && z < door[1] + 0.5)) b.push(P(x, 0, z, 0.12, 2.7, 0.12, V.frame));
    for (const z of door) b.push(P(x1, 0, z, 0.14, 2.7, 0.14, V.frame));
    b.push(P(x1, 2.2, zm, 0.16, 0.1, 2.2, V.frame, G), ...sign(signLines('sign.f03.potting_shed'), 0.16, x1 + 0.06, 2.3, zm, 1, acc));
    b.push(P(xm, 2.7, zm, 8.5, 1.7, 8.5, V.glass, { shape: 'prismZ' }), P(xm, 2.66, zm, 8.6, 0.1, 8.6, V.frame, G), P(xm, 4.36, zm, 0.16, 0.1, 8.7, V.frame, G));
    // Inside: a potting bench down the wall, shelves at the back, sacks, hanging baskets, somebody at work.
    const top = 0.9;
    b.push(P(x0 + 0.75, 0, zm - 0.6, 0.7, 0.8, 6, V.timberDark), P(x0 + 0.75, 0.8, zm - 0.6, 0.9, 0.1, 6.2, V.timber));
    [V.lime, V.pink, V.leaf, V.cyan, V.leafDark, V.orange].forEach((c, i) => add(pot(x0 + 0.55 + (i % 2) * 0.36, z0 + 0.6 + i * 0.5, top, 0.8 + (i % 3) * 0.2, c)));
    // Seed trays, a trowel, a mug, and the one pot with an opinion.
    for (const z of [zm - 0.2, zm + 0.55]) { b.push(P(x0 + 0.75, top, z, 0.6, 0.07, 0.5, BK.ink, G)); for (let i = 0; i < 6; i++) b.push(cone(x0 + 0.55 + (i % 3) * 0.2, top + 0.06, z - 0.12 + Math.floor(i / 3) * 0.24, 0.12, 0.16, V.lime)); }
    b.push(cyl(x0 + 0.8, top, zm + 1.5, 0.5, 0.44, V.terracotta, G), ball(x0 + 0.8, top + 0.4, zm + 1.5, 0.6, 0.6, 0.6, V.leaf), cone(x0 + 0.8, top + 0.9, zm + 1.5, 0.3, 0.4, V.lime));
    for (const s of [-1, 1]) b.push(ball(x0 + 1.06, top + 0.62, zm + 1.5 + s * 0.14, 0.2, 0.2, 0.2, V.white), ball(x0 + 1.15, top + 0.68, zm + 1.5 + s * 0.14, 0.08, 0.08, 0.08, BK.ink));
    b.push(cyl(x0 + 1.0, top, zm + 0.98, 0.12, 0.14, V.white, G), P(x0 + 0.5, top, zm + 1.0, 0.07, 0.03, 0.3, BK.steelLight, G));
    add(rack(xm + 1.2, z1 - 0.5, 2, 3, 2.2, 3));
    [V.leaf, V.pink, V.lime, V.teal, V.orange, V.leafDark].forEach((c, i) => add(pot(xm + 0.1 + (i % 3) * 1.0, z1 - 0.5, i < 3 ? 0.79 : 1.52, 0.8, c)));
    add(sack(x1 - 0.9, z0 + 0.7), sack(x1 - 0.85, z0 + 0.72, 0.34, 0xa8946a), sack(x1 - 1.8, z0 + 0.65, 0, 0xa8946a), crate(x0 + 0.9, z1 - 0.7, 0.8));
    for (const [x, z, c] of [[xm - 1, zm - 2, V.pink], [xm + 1.6, zm - 1, V.lime], [xm - 0.4, zm + 2.2, V.cyan], [xm + 2.2, zm + 1.6, V.pink]] as const) b.push(ball(x, 2.3, z, 0.7, 0.6, 0.7, V.leafDark), cone(x, 2.7, z, 0.5, 0.4, V.leaf), ball(x + 0.22, 2.36, z + 0.2, 0.2, 0.2, 0.2, c, LIT), ball(x - 0.2, 2.26, z - 0.16, 0.18, 0.18, 0.18, c, LIT));
    b.push(P(x0 + 0.14, 1.3, zm - 0.6, 0.04, 0.9, 2.6, V.timberDark, G));
    for (let i = 0; i < 5; i++) b.push(P(x0 + 0.18, 1.45, zm - 1.6 + i * 0.5, 0.03, 0.5 + (i % 2) * 0.16, 0.08, i % 2 ? BK.steelLight : V.red, G));
    spawns.push({ kind: 'human', variant: 9, x: x0 + 1.75, z: zm + 1.5, pose: 'talk', yaw: -Math.PI / 2, color: 0x5f8f5a });
    pickups.push({ kind: 'item', id: 'leaf', x: xm + 1.2, z: zm - 1.4 });
    add(bells(x1 + 0.8, z0 + 0.6, 3.0, V.pink), bells(x1 + 0.9, z1 - 0.4, 2.6, V.cyan));
  }

  // --- Back right: waterfall, pond, stream ------------------------------------------------------------------------------------
  const lobes: [number, number, number][] = [[19, 36.6, 5], [24, 39, 3.5], [14.6, 34.6, 3]];
  const runs: [number, number, number, number][] = [[23, 40.6, 31.4, 42.4], [-13.2, 34.7, 13, 36.5], [30.2, 41, 32.4, 44.4]]; // x0, z0, x1, z1
  const pools: [number, number, number][] = [[-14.6, 35.6, 1.9], [31, 43, 2.1]];
  const wet = (x: number, z: number, pad = 0): boolean => [...lobes, ...pools].some(([cx, cz, rad]) => Math.hypot(x - cx, z - cz) < rad + pad) || runs.some(([a, c, d, e]) => x > a - pad && x < d + pad && z > c - pad && z < e + pad);
  {
    const wy = 0.07;
    for (const [cx, cz, rad] of lobes) b.push(cyl(cx, wy, cz, rad * 2, 0.06, V.water, G), cyl(cx + 0.3, wy + 0.05, cz - 0.2, rad * 1.3, 0.02, 0x3aa9b4, G));
    for (const [a, c, d, e] of runs) b.push(P((a + d) / 2, wy, (c + e) / 2, d - a, 0.06, e - c, V.water, G));
    for (const [cx, cz, rad] of pools) b.push(cyl(cx, wy, cz, rad * 2, 0.06, V.water, G));
    b.push(cyl(31, wy + 0.05, 43.9, 2.4, 0.03, V.foam, LIT));
    // Ripples running with the stream: light dashes.
    for (let x = -12; x < 12.5; x += r.range(1.1, 2.2)) b.push(P(x, wy + 0.055, 35.6 + r.range(-0.6, 0.6), r.range(0.4, 0.9), 0.012, 0.07, V.waterLight, G));
    for (let x = 24; x < 30; x += 1.3) b.push(P(x, wy + 0.055, 41.5 + r.range(-0.5, 0.5), 0.6, 0.012, 0.07, V.waterLight, G));
    // Banks: a stone wherever the edge of the water is, but for the two crossings.
    const stone = (x: number, z: number): void => {
      if (wet(x, z, 0.12) || (Math.abs(x) < 1.5 && Math.abs(z - 35.6) < 2.6) || (Math.abs(x - 27.5) < 1 && Math.abs(z - 41.5) < 1.6)) return;
      const s = r.range(0.45, 0.85);
      b.push(soft(x, 0, z, s, r.range(0.2, 0.36), s * r.range(0.8, 1.2), r.next() < 0.3 ? V.stoneLight : r.next() < 0.5 ? V.stoneDark : V.stone, { inside: true }));
      if (r.next() < 0.2) b.push(dome(x + 0.1, 0.2, z, s * 0.7, 0.14, V.moss));
    };
    for (const [cx, cz, rad] of [...lobes, ...pools]) for (let a = 0; a < 6.28; a += 0.72 / rad) stone(cx + Math.cos(a) * (rad + 0.34), cz + Math.sin(a) * (rad + 0.34));
    for (const [a, c, d, e] of runs) {
      if (d - a > e - c) for (let x = a; x <= d; x += 0.8) { stone(x, c - 0.34); stone(x + 0.3, e + 0.34); } else for (let z = c; z <= e; z += 0.8) { stone(a - 0.34, z); stone(d + 0.34, z + 0.3); }
    }
    // Lily pads with a flower on some; fish that glow just under the surface; reeds at the edges.
    for (let i = 0; i < 16; i++) {
      const [cx, cz, rad] = lobes[i % 3]!, a = r.range(0, 6.28), d = r.range(0.2, 0.8) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (Math.hypot(x - 19.4, z - 36.8) < 2.2) continue;
      b.push(cyl(x, wy + 0.06, z, r.range(0.5, 0.9), 0.03, i % 2 ? V.leaf : V.lime, G));
      if (i % 3 === 0) b.push(cone(x, wy + 0.09, z, 0.22, 0.22, V.pink, LIT));
    }
    for (let i = 0; i < 9; i++) { const [cx, cz, rad] = lobes[i % 3]!, a = r.range(0, 6.28), d = r.range(0.2, 0.75) * rad; b.push(soft(cx + Math.cos(a) * d, wy + 0.062, cz + Math.sin(a) * d, i % 2 ? 0.5 : 0.16, 0.03, i % 2 ? 0.16 : 0.5, i % 3 ? V.orange : V.grow, LIT)); }
    for (const [x, z] of [[13.2, 37.4], [22.6, 32.4], [26.6, 36.6], [16.6, 40.9], [21.4, 42.6], [12.2, 33]] as const) for (let k = 0; k < 5; k++) { const rx = x + r.range(-0.4, 0.4), rz = z + r.range(-0.4, 0.4), h = r.range(1.2, 2.1); b.push(P(rx, 0, rz, 0.05, h, 0.05, V.leafDark, G)); if (k % 2) b.push(cyl(rx, h - 0.1, rz, 0.11, 0.34, V.trunk, G)); }
    // The island and the stepping stones out to it.
    b.push(cyl(19.4, 0, 36.8, 3.4, 0.38, V.mossDark, G), P(19.4, 0, 36.8, 2.4, 0.37, 2.4, V.mossDark), dome(19.4, 0.36, 36.8, 3.0, 0.3, V.moss));
    for (const [x, z] of [[19.2, 32.1], [19.9, 33.3], [19.2, 34.4]] as const) b.push(cyl(x, 0, z, 1.0, 0.26, V.stoneLight), cyl(x, 0.26, z, 0.7, 0.02, V.moss, G));
    add(oddTree(r, 20.1, 37.3, 0.8, V.teal, V.cyan, 0.3));
    b.push(soft(18.5, 0.37, 36.2, 0.7, 0.3, 0.5, V.stone, G), cyl(18.6, 0.6, 37.6, 0.3, 0.22, V.terracotta, G));
    pickups.push({ kind: 'health', x: 18.7, z: 36.9, y: 0.5 });
    // The falls: a wall of rock in the corner, a pipe mouth, a sheet of water down the face.
    for (const [x, z, w, d, h, c] of [[32, 47.4, 6, 4.6, 5.2, V.stoneDark], [33.5, 45, 2.8, 2.6, 3.4, V.stone], [28.4, 47.9, 2.8, 3.4, 3.6, V.stone], [31.6, 47.8, 4.6, 3.6, 7.4, V.stone], [33.4, 47.2, 2.6, 4.6, 8.6, V.stoneDark], [29.6, 48.4, 2.4, 2.4, 5.6, V.stoneDark]] as const) b.push(soft(x, 0, z, w, h, d, c));
    b.push(soft(31, 6.6, 46.3, 1.8, 0.9, 1.2, BK.steelDark, G), soft(31, 6.72, 45.9, 1.4, 0.66, 0.5, V.water, G), P(31, 0.1, 45.62, 1.5, 6.76, 0.22, V.waterLight, { ghost: true, glow: true, detail: true }), P(30.6, 0.1, 45.5, 0.2, 6.7, 0.06, V.foam, LIT), P(31.4, 2, 45.5, 0.14, 4.8, 0.06, V.foam, LIT));
    for (const [x, z, s] of [[30.4, 45.2, 0.8], [31.5, 45.1, 1.0], [31, 44.8, 0.7], [32, 45.4, 0.6]] as const) b.push(ball(x, 0, z, s, s * 0.7, s, V.foam, LIT));
    b.push(dome(31.5, 7.4, 47.6, 3.2, 0.8, V.moss), dome(33.5, 8.6, 47.2, 2.2, 0.6, V.moss), dome(28.6, 3.6, 47.8, 2, 0.5, V.moss), cone(29.4, 5.6, 48.3, 1.2, 1.5, V.leaf), cone(33.4, 3.4, 45, 1, 1.2, V.lime));
    for (const [x, y, len] of [[29.2, 5.4, 2.6], [32.6, 7.2, 2.2], [28, 3.5, 1.6], [34, 8.4, 3]] as const) add(vine(r, x, y, 45.5 + (x - 28) * 0.1, len));
    // A plank over the inflow, a bench by the water with somebody watching the fish, palms and ears round the edge.
    b.push(P(27.5, 0, 41.5, 1.7, 0.3, 2.9, V.timber));
    for (const dz of [-0.7, 0, 0.7]) b.push(P(27.5, 0.3, 41.5 + dz, 1.74, 0.02, 0.06, V.timberDark, G));
    add(place(bench(V.timber), 23.5, 30.2, 0), [P(26, 0, 30.9, 0.08, 1.5, 0.08, V.timberDark)], sign(signLines('sign.f03.no_fishing'), 0.11, 26, 0.95, 30.85, 2, V.waterLight, V.timberDark));
    spawns.push({ kind: 'human', variant: 4, x: 23.05, z: 30.26, y: 0.48, pose: 'sit', yaw: 0 });
    add(palm(11, 30.2, 5.6), palm(27.8, 33.2, 4.6, V.lime), palm(13.2, 43, 6.2), broadleaf(9.8, 40.6, 1.3), broadleaf(26.4, 44.6, 1.2, V.teal), bulbPlant(16, 30.4, 1.2, V.pink), bulbPlant(24.6, 46.2, 1.5, V.cyan), bells(21.2, 46.4, 3.6, V.grow), bells(10.6, 46.8, 3.0, V.cyan));
    for (let i = 0; i < 14; i++) {
      const x = r.range(9.5, 33.5), z = r.range(24.6, 48.8);
      if (!wet(x, z, 1) && !(x > 28 && z > 43.5) && !(x > 28.4 && x < 30.6) && Math.abs(z - 27.2) > 1.6 && Math.hypot(x - 21, z - 25) > 1.6 && !(x > 31.5 && z < 29.2)) add(fern(r, x, z, r.range(0.8, 1.5), i % 3 ? V.leaf : V.teal));
    }
  }

  // The bridge over the stream, on the way to the orchard: an arch of planks with a rail each side.
  {
    const hs = [0.2, 0.4, 0.56, 0.68, 0.74, 0.74, 0.68, 0.56, 0.4, 0.2], z0 = 33.35;
    hs.forEach((h, i) => b.push(P(0, 0, z0 + 0.225 + i * 0.45, 2.6, h, 0.45, i % 2 ? V.timber : V.timberDark), P(0, h, z0 + 0.225 + i * 0.45, 2.64, 0.012, 0.05, V.timberDark, G)));
    for (const s of [-1, 1]) {
      b.push(P(s * 1.24, 1.5, z0 + 2.25, 0.1, 0.1, 4.5, V.timber), P(s * 1.24, 1.05, z0 + 2.25, 0.07, 0.07, 4.5, V.timberDark));
      for (const [dz, y0] of [[0.1, 0.2], [1.5, 0.6], [3.0, 0.6], [4.4, 0.2]] as const) b.push(P(s * 1.24, y0, z0 + dz, 0.12, 1.42 - y0, 0.12, V.timberDark, G));
      b.push(ball(s * 1.24, 1.6, z0 + 0.1, 0.24, 0.24, 0.24, V.grow, LIT), ball(s * 1.24, 1.6, z0 + 4.4, 0.24, 0.24, 0.24, V.grow, LIT));
    }
    // Where the stream ends: a sump with a grate, and the pump that sends it all back to the falls.
    b.push(cyl(-14.6, 0.1, 35.6, 1.5, 0.08, BK.ink, G), P(-16.9, 0, 35.6, 1.0, 1.3, 1.2, BK.steelDark), cyl(-16.9, 1.3, 35.6, 0.6, 0.4, acc, { glow: true }), soft(-15.9, 0.5, 35.6, 1.2, 0.26, 0.26, BK.steel, G));
    add(riser(-17.1, 36.5, 0, 3, 0.26, BK.steel));
  }

  // --- Back: the orchard -----------------------------------------------------------------------------------------------------
  {
    const trees: [number, number, number, number, number][] = [[-15, 42.2, 1, 0x7a6ad0, V.pink], [-10.2, 46.6, 1.2, V.teal, V.yellow], [-4.4, 43.4, 0.9, 0xd070a8, V.cyan], [2.6, 46.8, 1.15, 0x7a6ad0, V.lime], [6.4, 42.6, 1, 0xe08a4a, V.cyan], [-17, 47.6, 0.8, V.teal, V.pink]];
    for (const [x, z, s, c, f] of trees) add(oddTree(r, x, z, s, c, f));
    // Windfall, a ladder against one tree, a basket.
    for (let i = 0; i < 9; i++) b.push(ball(r.range(-17, 8), 0, r.range(41.5, 48.5), 0.26, 0.26, 0.26, ([V.pink, V.yellow, V.cyan] as const)[i % 3]!, LIT));
    for (const s of [-1, 1]) b.push(P(-4.4 + s * 0.26, 0, 44.6, 0.07, 2.6, 0.07, V.timber, G));
    for (let y = 0.4; y < 2.5; y += 0.42) b.push(P(-4.4, y, 44.6, 0.5, 0.05, 0.05, V.timber, G));
    b.push(cyl(-3.4, 0, 44.8, 0.6, 0.36, V.sack), ball(-3.5, 0.3, 44.8, 0.24, 0.24, 0.24, V.cyan, LIT), ball(-3.3, 0.32, 44.9, 0.22, 0.22, 0.22, V.cyan, LIT));
    // A bench facing Old Gnasher's back, with a regular on it.
    add(place(bench(V.timber), -1.6, 41.6, 2));
    spawns.push({ kind: 'wizard', variant: 2, x: -1.15, z: 41.4, y: 0.48, pose: 'sit', yaw: Math.PI });
    // Hives: three stacks of boxes with a lit slot, and what flies round them.
    for (const [x, z, n] of [[10.6, 44.2, 3], [11.6, 45.6, 2], [10.4, 46.9, 4]] as const) {
      b.push(P(x, 0, z, 0.7, 0.3, 0.7, V.timberDark));
      for (let k = 0; k < n; k++) b.push(P(x, 0.3 + k * 0.36, z, 0.62, 0.34, 0.62, ([0xe6c35a, V.white, 0x8fc0d8, V.pink] as const)[(k + n) % 4]!), P(x - 0.315, 0.38 + k * 0.36, z, 0.012, 0.05, 0.3, V.yellow, LIT));
      b.push(P(x, 0.3 + n * 0.36, z, 0.76, 0.07, 0.76, BK.steel, G));
      for (let k = 0; k < 4; k++) b.push(ball(x + r.range(-1, 0.2), r.range(0.6, 2.2), z + r.range(-0.7, 0.7), 0.1, 0.1, 0.1, V.yellow, LIT));
    }
    // Compost: three bays against the far wall, each further along. Something has come up in the last.
    [3.8, 6, 8.2].forEach((x, i) => {
      b.push(P(x - 1.05, 0, 48.5, 0.12, 1.1, 1.7, V.timberDark), P(x, 0, 49.3, 2.1, 1.1, 0.12, V.timberDark), dome(x, 0, 48.5, 1.9, 0.5 + i * 0.22, ([V.leafDark, 0x5c4a34, V.soil] as const)[i]!, {}));
      if (i === 2) add([P(x + 1.05, 0, 48.5, 0.12, 1.1, 1.7, V.timberDark)], mushroom(x + 0.3, 48.3, 0.5, 0.34, V.cyan, 0.6));
      add(sign(signLines(i === 2 ? 'sign.f03.soon' : 'sign.f03.not_yet'), 0.13, x, 1.16, 49.3, 2, i === 2 ? V.cyan : V.white, V.timberDark));
    });
    for (const [x, z] of [[-12.4, 48.6], [-7, 41.8], [0.4, 48.8], [-18, 41], [9, 41.4], [-8.2, 48.8]] as const) add(fern(r, x, z, r.range(0.8, 1.3)));
    add(bulbPlant(-12.6, 41.8, 1, V.yellow), bells(8.8, 41.2, 3.4, V.pink), broadleaf(-7.6, 44.6, 1.2, V.teal));
    pickups.push({ kind: 'item', id: 'drops', x: 2.2, z: 44.4 });
  }

  // --- Back left: the mushroom grotto ----------------------------------------------------------------------------------------
  {
    // Rock walls: along the front (z about 37) with a mouth at x -29.6..-26.4, along the side (x about -20) with one at z 43.4..46.2.
    let i = 0;
    const rock = (x: number, z: number, w: number, d: number, h: number): void => { b.push(soft(x, 0, z, w, h, d, i % 2 ? V.cave : V.caveDark)); if (i++ % 3 === 0) b.push(dome(x, h, z, Math.min(w, d) * 0.9, 0.4, V.mossDark)); };
    for (let x = -35; x < -19.5;) {
      if (x >= -29.61 && x < -26.4) { x = -26.4; continue; }
      const w = Math.min(r.range(2, 3.2), x < -29.61 ? -29.6 - x : -19.4 - x);
      rock(x + w / 2, 37.1 + r.range(-0.15, 0.15), w + 0.1, r.range(1.3, 1.7), r.range(5.3, 5.9));
      x += w;
    }
    for (let z = 37.8; z < 49.9;) {
      if (z >= 43.39 && z < 46.2) { z = 46.2; continue; }
      const d = Math.min(r.range(2, 3.2), z < 43.39 ? 43.4 - z : 50 - z);
      rock(-20 + r.range(-0.15, 0.15), z + d / 2, r.range(1.3, 1.7), d + 0.1, r.range(5.3, 5.9));
      z += d;
    }
    b.push(soft(-28, 3.1, 37.1, 3.6, 2.4, 1.5, V.caveDark), soft(-20, 3.0, 44.8, 1.5, 2.5, 3.2, V.cave));
    // Roof (solid: nothing gets in over the top), moss and a few plants that live on it.
    b.push(P(-27.4, 5.1, 43.5, 15.4, 0.6, 13.4, V.caveDark), dome(-27, 5.7, 43, 9, 0.9, V.mossDark, { ghost: true, detail: true }), dome(-31, 5.7, 46.5, 5, 0.7, V.moss), dome(-23.5, 5.7, 40.5, 4.4, 0.6, V.moss), cone(-29, 6.3, 41, 1.2, 1.6, V.leaf), cone(-24.6, 6.2, 46.2, 1, 1.3, V.leafDark));
    b.push(decal(-27.6, 43.9, 14.4, 12.4, V.caveFloor, 4), decal(-28, 37.2, 3.2, 1.6, V.caveFloor, 4), decal(-20, 44.8, 1.6, 2.8, V.caveFloor, 4));
    // Stalactites: short, well overhead.
    for (let k = 0; k < 14; k++) b.push(soft(r.range(-34, -21.5), 5.1 - r.range(0.5, 1.2), r.range(38.6, 49), 0.3, 1.2, 0.3, V.cave, G));
    // The mushrooms. Big ones to walk under, a ring of small ones, shelves of them up the rock.
    const caps = [V.cyan, V.violet, V.grow, V.lime, 0x6fa8ff] as const;
    for (const [x, z, h, cap, c] of [[-31.6, 46.6, 3.2, 4.0, 0], [-24.2, 41.2, 2.9, 3.4, 1], [-23.4, 47.4, 2.6, 2.6, 2], [-32.4, 40.6, 2.8, 3.0, 4], [-28.4, 43.0, 1.3, 1.5, 3], [-25.4, 46.4, 1.0, 1.2, 0], [-30.4, 39.6, 0.9, 1.1, 2], [-22.4, 44.6, 1.5, 1.3, 4], [-33.6, 43.6, 1.1, 1.0, 1]] as const) add(mushroom(x, z, h, cap, caps[c]!));
    for (let k = 0; k < 36; k++) {
      const x = r.range(-34.4, -21), z = r.range(38.2, 49.4);
      if (Math.hypot(x + 28, z - 39) < 1.6 || Math.hypot(x + 21.4, z - 44.8) < 1.6) continue;
      add(mushroom(x, z, r.range(0.14, 0.44), r.range(0.2, 0.5), caps[k % 5]!));
    }
    // A fairy ring round a pool that glows, in the middle.
    b.push(cyl(-27.6, 0.05, 45.4, 2.6, 0.04, 0x2a8f9a, LIT), cyl(-27.6, 0.07, 45.4, 1.5, 0.04, V.cyan, LIT));
    for (let k = 0; k < 11; k++) { const a = (k / 11) * 6.28; add(mushroom(-27.6 + Math.cos(a) * 1.7, 45.4 + Math.sin(a) * 1.7, 0.3 + (k % 3) * 0.08, 0.34, caps[(k * 2) % 5]!)); }
    for (const [x, y, z, c] of [[-34.86, 2.2, 41.8, 0], [-34.86, 3.3, 42.6, 1], [-34.86, 1.4, 45.2, 3], [-34.86, 2.9, 47.9, 2], [-25.2, 2.0, 49.86, 1], [-28.6, 3.0, 49.86, 0], [-22.2, 3.6, 49.86, 4], [-20.72, 2.4, 40.2, 3], [-20.72, 3.4, 48.2, 0]] as const) b.push(dome(x, y, z, 0.9, 0.3, caps[c]!, LIT), dome(x, y + 0.5, z + (z < 49.5 ? 0.5 : 0), 0.6, 0.22, caps[(c + 2) % 5]!, LIT));
    // Spores hang in the air.
    for (let k = 0; k < 26; k++) b.push(ball(r.range(-34, -21.5), r.range(0.6, 4.4), r.range(38.4, 49.2), 0.08, 0.08, 0.08, caps[k % 5]!, LIT));
    // Somebody lives here: sat on a cap, quite content. And what is hidden behind the biggest stem.
    spawns.push({ kind: 'alien', variant: 2, x: -28.4, z: 43.0, y: 1.86, pose: 'sit', yaw: 2.4, color: V.violet });
    pickups.push({ kind: 'item', id: 'shrink', x: -33.6, z: 48.4 }, { kind: 'star', x: -33.2, z: 38.8 });
    // Outside the mouth: glow-caps have started to spread; a hazard lamp somebody gave up on.
    for (const [x, z, h, cap, c] of [[-30.6, 35.6, 0.9, 0.9, 0], [-25.6, 35.4, 0.5, 0.6, 1], [-31.4, 34.8, 0.3, 0.4, 3], [-18.6, 42.6, 0.7, 0.8, 2], [-18.4, 47, 0.4, 0.5, 4]] as const) add(mushroom(x, z, h, cap, caps[c]!));
    b.push(P(-25.2, 0, 35.9, 0.1, 2.3, 0.1, BK.steelDark), P(-25.2, 2.3, 35.9, 0.3, 0.3, 0.3, BK.hazard, { glow: true }), ...sign(signLines('sign.f03.the_grotto'), 0.12, -25.2, 1.2, 35.84, 2, V.cyan));
  }

  // --- Things that climb and hang ------------------------------------------------------------------------------------------------
  for (const z of [12.5, 25, 37.5]) for (let x = -33; x < 33.5; x += r.range(1.2, 3.4)) {
    if (z === 25 && Math.abs(x) < 6) continue;
    add(vine(r, x, H - 0.86, z + (r.next() < 0.5 ? -0.4 : 0.4), r.range(1.2, z === 37.5 && x < -19 ? 3.4 : 5.4)));
  }
  for (const x of [-28, -14, 0, 14, 28]) for (let z = 3; z < 48; z += r.range(3, 7)) add(vine(r, x + (r.next() < 0.5 ? -0.28 : 0.28), H - 0.5, z, r.range(0.8, 3)));
  // The far wall's pipes are well wrapped.
  for (let x = -18; x < 33; x += r.range(1.6, 3.6)) {
    b.push(soft(x, H - 2.68, kit.D - 0.95, r.range(0.8, 1.6), 0.56, 0.6, r.next() < 0.5 ? V.leaf : V.leafDark, G));
    add(vine(r, x, H - 2.6, kit.D - 0.7, r.range(1, Math.abs(x) < 4 ? 1.6 : 4.2)));
  }
  // Ivy up the walls: flat patches over the panelling, thickest by the water.
  const ivy = (side: 'e' | 'w' | 'n', t: number, y: number, w: number, h: number): void => {
    const c = r.next() < 0.5 ? V.leafDark : V.vine;
    if (side === 'n') b.push(P(t, y, kit.D - 0.08, w, h, 0.05, c, G), P(t + w * 0.2, y + h * 0.5, kit.D - 0.11, w * 0.5, h * 0.7, 0.05, V.leaf, G));
    else { const x = side === 'e' ? 34.92 : -34.92, s = side === 'e' ? -1 : 1; b.push(P(x, y, t, 0.05, h, w, c, G), P(x + s * 0.03, y + h * 0.5, t + w * 0.2, 0.05, h * 0.7, w * 0.5, V.leaf, G)); }
  };
  for (let z = 22; z < 44; z += r.range(1.5, 3.2)) ivy('e', z, r.range(1.3, 4), r.range(1.2, 2.6), r.range(1.6, 5));
  for (let z = 2; z < 24; z += r.range(2.4, 4.4)) ivy('w', z, r.range(1.3, 3), r.range(1.2, 2.4), r.range(1.4, 4));
  for (let x = -18; x < 28; x += r.range(1.8, 3.6)) if (Math.abs(x) > 4.2) ivy('n', x, r.range(1.3, 3.6), r.range(1.2, 2.6), r.range(1.6, 4.4));
  // Columns get a collar of fern and a creeper each.
  for (const [x, z] of [[-21, 12.5], [-7, 12.5], [7, 12.5], [21, 25], [-21, 25], [-7, 37.5], [7, 37.5]] as const) {
    b.push(P(x + 0.58, 0.8, z - 0.2, 0.05, r.range(3, 7), 0.3, V.vine, G), P(x - 0.2, 0.8, z + 0.58, 0.34, r.range(2.5, 6), 0.05, V.leafDark, G), P(x - 0.58, 2, z + 0.1, 0.05, r.range(2, 5), 0.4, V.leaf, G));
    add(fern(r, x + 0.95, z + 0.9, 0.8), fern(r, x - 0.9, z - 0.95, 0.7, V.teal));
  }

  // --- By the lift: a tub of palm either side of the lobby, and the visitors ---------------------------------------------------
  for (const s of [-1, 1]) {
    b.push(cyl(s * 7.3, 0, 7.2, 1.3, 0.7, V.terracotta), cyl(s * 7.3, 0.7, 7.2, 1.4, 0.08, V.terracotta, G));
    add(palm(s * 7.3, 7.2, 4.4, s > 0 ? V.leaf : V.lime), fern(r, s * 7.6, 1.6, 1.1));
  }
  add(bulbPlant(7.6, 3.6, 0.9, V.grow), broadleaf(-7.8, 4.2, 0.9));
  spawns.push({ kind: 'alien', variant: 0, x: -19, z: 12.4, color: 0xf08b4c }, { kind: 'alien', variant: 2, x: 4, z: 30.5, color: 0x8fe05c }, { kind: 'human', variant: 9, x: 6, z: 17, color: 0x8a6a4a });
  spawns.push({ kind: 'human', variant: 5, x: 32.4, z: 19.4, y: CW, pose: 'wave', yaw: -Math.PI / 2 });
  pickups.push({ kind: 'item', id: 'turbo', x: 31.2, z: 21, y: CW }, { kind: 'weapon', wid: 'goo', x: 31.6, z: 12.6 }, { kind: 'health', x: -33.8, z: 16.6 });

  return {
    blocks: b, spawns, pickups,
    blurb: 'bunker.greenhouse.blurb',
    light: { sky: 0x070d09, ambient: 0xbfe6b4, ambientK: 0.86, bounce: 0x2c4a30, key: 0xffd6ea, keyK: 0.5 },
  };
}
