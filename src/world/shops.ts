import { Rng } from '../core/rng';
import { wall, type Block, type Gap, type Shape } from './blocks';
import { CAR_COLORS, G, NEAR, P, at, bush, car, flowers, lamp, letters, shade, spot, tree, type Place, type Q, type Spot } from './kit';
import { groundHeight } from './terrain';
import { C } from './palette';

/**
 * Downtown: every shop and public building of Wormhole Heights, hollow and furnished, and downtown(), which stands them along
 * Main Street, Market Street, Second Street, round the green and the town hall plaza.
 * A business is put together in its own frame (x across the front, the front wall on z = 0, the rooms towards -z, y = 0 on
 * the pavement) and then turned to face its street. There is no lettering in this world, so every one of them says what it
 * is with a big object on the roof and with what you find inside.
 */

/** Every business with a public door, by the name its door spots carry. Missions can pick from these. */
export const SHOP_KINDS = [
  'Diner', 'Pizza place', 'Post office', 'Bakery', 'Coffee shop', 'Barber', 'Record store', 'Comic and toy shop', 'Laundromat', 'Hardware store',
  'Pharmacy', 'Bookshop', 'Pet shop', 'Police station', 'Library', 'Clinic', 'Thrift store', 'Ice-cream parlour', 'Video rental', 'Bar', 'Florist',
  'Pawn shop', 'Greengrocer', 'Fortune teller', 'Arcade', 'Cinema', 'Bank', 'Town hall', 'Supermarket', 'Bowling alley', 'Fire station', 'Gas station',
  'Motel', 'Community hall',
] as const;
export type ShopKind = (typeof SHOP_KINDS)[number];

type X = Partial<Block>;
/** Wall thickness, and how far every shop floor lies above the pavement. */
const T = 0.25, F = 0.2;
/** Flags: fittings inside a building (IN, IG ghost, IL ghost and glowing), small clutter outside (DT, DG, DL), a glowing ghost anywhere (GL). */
const IN: X = { inside: true }, IG: X = { inside: true, ghost: true }, IL: X = { inside: true, ghost: true, glow: true };
const DT: X = { detail: true }, DG: X = { detail: true, ghost: true }, DL: X = { detail: true, ghost: true, glow: true };
const GL: X = { ghost: true, glow: true };
const sh = (shape: Shape, extra: X = {}): X => ({ ...extra, shape });
/** A fitting block standing y above a shop floor. */
const S = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, extra: X = {}): Block => P(x, F + y, z, w, h, d, color, { inside: true, ...extra });

/** Shades the town palette has no name for: plaster and paint indoors, food, brass and neon. */
const K = {
  plaster: 0xe9e1cf, butter: 0xf3e3a6, mint: 0xbfe0cf, peach: 0xf2c9a8, lilac: 0xcfc3e6, sky: 0xc5dceb, rose: 0xf0c4cf, night: 0x2a2740, plum: 0x5b3f7a,
  navy: 0x3d4f7a, felt: 0x3f8a5a, chrome: 0xc9d2da, steel: 0xb3b9bd, brass: 0xc9a24a, carpet: 0x8f4654, velvet: 0xa33a44, cocoa: 0x5b4032,
  crust: 0xd9a561, crustDark: 0xb9783c, cheese: 0xf4c95d, cream: 0xf6edd6, amber: 0xe9a33a, ink: 0x2a2833, peg: 0xd8c39a, terracotta: 0xc0704e,
  paper: 0xf7f3e8, manila: 0xe0c98f, blueLamp: 0x4d8dff, tileRed: 0xc96a5e, slate: 0x4d6072,
} as const;
/** What sits on shelves: groceries, book spines, boxed toys, tools, medicine, bottles behind a bar, loaves. */
const GOODS = [C.red, C.yellow, C.teal, C.tangerine, C.blue, C.lime, C.pink, C.trim, C.violet, C.wallSage] as const;
const BOOKS = [C.roofRed, C.roofTeal, K.navy, C.woodDark, C.wallSage, K.plum, C.rust, K.cream, C.roofSlate] as const;
const TOYS = [C.red, C.yellow, C.blue, C.lime, C.pink, C.tangerine, C.teal, C.violet] as const;
const TOOLS = [C.metal, C.metalDark, C.red, C.yellow, C.woodDark, C.rust] as const;
const PILLS = [C.trim, K.mint, K.sky, K.rose, K.butter, C.wallTeal] as const;
const BOTTLES = [K.amber, C.teal, C.roofRed, C.lime, C.wood, K.sky] as const;
const BREAD = [K.crust, K.crustDark, C.sand, C.wood, K.cream] as const;
const BOXES = [C.wood, C.sand, K.manila, C.wallCream] as const;
const DOOR = [C.roofRed, C.roofTeal, K.navy, C.woodDark, C.tangerine, C.hedge, C.violet] as const;
const CLOTHES = [C.red, C.blue, C.wallSage, C.yellow, C.pink, C.roofTeal, K.cream, C.violet, C.rust] as const;

// --- Fittings: each built round the origin on y = 0, facing +z. Biz.fit() flags them `inside` and stands them in a room. ---

/** A shop counter: a body you cannot walk through under a worktop that overhangs towards the customer. */
const counter = (len: number, body: number, top: number = C.woodDark, h = 1.05, dep = 0.7): Block[] =>
  [P(0, 0, 0, len, h - 0.06, dep, body), P(0, h - 0.06, 0.05, len + 0.1, 0.06, dep + 0.14, top, G), P(0, 0, dep / 2 + 0.005, len, 0.12, 0.02, K.ink, G)];
/** A cash register, drawn at counter height. */
const till = (y = 1.05): Block[] => [P(0, y, 0, 0.42, 0.2, 0.4, C.metalDark, G), P(0, y + 0.2, -0.1, 0.36, 0.26, 0.06, K.ink, G), P(0, y + 0.24, -0.065, 0.28, 0.18, 0.02, C.portal, GL)];
const stool = (color: number, h = 0.62): Block[] => [P(0, 0, 0, 0.1, h, 0.1, C.metal, sh('cyl', G)), P(0, 0, 0, 0.36, 0.04, 0.36, C.metalDark, sh('cyl', G)), P(0, h, 0, 0.44, 0.1, 0.44, color, sh('cyl'))];
const chair = (color: number, frame: number = C.metalDark): Block[] =>
  [P(0, 0.4, 0, 0.44, 0.08, 0.44, color), P(0, 0.48, -0.19, 0.44, 0.48, 0.07, color), P(-0.18, 0, 0, 0.04, 0.4, 0.4, frame, G), P(0.18, 0, 0, 0.04, 0.4, 0.4, frame, G)];
/** A table: a thin top you walk round, on a ghost leg. */
const table = (w: number, d: number, color: number, h = 0.75, round = false): Block[] =>
  [P(0, h - 0.07, 0, w, 0.07, d, color, round ? sh('cyl') : {}), P(0, 0, 0, round ? 0.12 : w - 0.4, h - 0.07, round ? 0.12 : 0.08, C.metalDark, round ? sh('cyl', G) : G)];
/** A booth: two upholstered benches facing each other along z across a fixed table. */
const booth = (color: number, top: number = C.trim): Block[] => [
  P(0, 0, -0.95, 1.5, 0.45, 0.55, color, sh('round')), P(0, 0.45, -1.16, 1.5, 0.7, 0.14, color, sh('round')),
  P(0, 0, 0.95, 1.5, 0.45, 0.55, color, sh('round')), P(0, 0.45, 1.16, 1.5, 0.7, 0.14, color, sh('round')),
  P(0, 0.7, 0, 1.4, 0.07, 0.8, top), P(0, 0, 0, 0.14, 0.7, 0.14, C.metal, sh('cyl', G)),
];
/** A bench with a back, solid enough to bump into. */
const seat = (len = 1.9, color: number = C.wood): Block[] =>
  [P(0, 0.36, 0, len, 0.1, 0.5, color), P(0, 0.46, -0.22, len, 0.5, 0.08, color), P(-len / 2 + 0.15, 0, 0, 0.08, 0.36, 0.46, C.metalDark, G), P(len / 2 - 0.15, 0, 0, 0.08, 0.36, 0.46, C.metalDark, G)];

/**
 * Shelving along x facing +z (and -z as well when `both`): a carcass you cannot walk through, a board edge per level and a
 * jumble of goods on each. `grain` scales how long the goods are: small for pill drawers, large for supermarket runs.
 */
function shelf(r: Rng, len: number, h: number, colors: readonly number[], both = false, dep = 0.45, body: number = C.trim, grain = 1): Block[] {
  const o: Block[] = [P(0, 0, 0, len, h, dep, body)], n = Math.max(2, Math.round(h / 0.5)), gap = (h - 0.15) / n;
  for (const s of both ? [1, -1] : [1]) for (let l = 0; l < n; l++) {
    const y = 0.12 + l * gap;
    o.push(P(0, y - 0.04, s * (dep / 2 + 0.02), len, 0.04, 0.05, C.metalDark, G));
    for (let x = -len / 2 + 0.06; x < len / 2 - 0.25;) {
      const gw = Math.min(r.range(0.35, 1) * grain, len / 2 - 0.06 - x);
      if (r.next() < 0.88) o.push(P(x + gw / 2, y, s * (dep / 2 + 0.035), gw, gap * r.range(0.5, 0.86), 0.08, r.pick(colors), G));
      x += gw + 0.05;
    }
  }
  return o;
}

/** A clump of boxes about `n` wide, some stacked: stock rooms, parcel piles, pallets. */
function pile(r: Rng, n: number, colors: readonly number[] = BOXES): Block[] {
  const o: Block[] = [];
  let x = 0;
  for (let i = 0; i < n; i++) {
    const w = r.range(0.5, 0.95), h = r.range(0.4, 0.75), d = r.range(0.5, 0.85);
    o.push(P(x + w / 2, 0, r.range(-0.08, 0.08), w, h, d, r.pick(colors), i % 3 === 2 ? { breakable: true } : {}), P(x + w / 2, h * 0.42, 0, w + 0.02, 0.07, d + 0.02, C.woodDark, G));
    if (r.next() < 0.55) o.push(P(x + w / 2, h, 0, w * 0.72, h * 0.8, d * 0.72, r.pick(colors)));
    x += w + 0.06;
  }
  for (const k of o) k.x -= x / 2;
  return o;
}

const crate = (s: number, color: number = C.wood): Block[] => [P(0, 0, 0, s, s * 0.8, s, color, { breakable: true }), P(0, s * 0.32, 0, s + 0.03, s * 0.1, s + 0.03, C.woodDark, G)];
const plant = (s = 1, pot: number = K.terracotta): Block[] =>
  [P(0, 0, 0, 0.5 * s, 0.45 * s, 0.5 * s, pot, sh('cyl')), P(0, 0.4 * s, 0, s, 1.1 * s, s, C.leaf, sh('sphere')), P(0.2 * s, 0.95 * s, -0.1 * s, 0.6 * s, 0.8 * s, 0.6 * s, C.leafAlt, sh('sphere', G))];
/** A glass-door cooler: lit inside, three rows of something cold. */
const fridge = (r: Rng, w = 1.2, colors: readonly number[] = GOODS): Block[] => [
  P(0, 0, 0, w, 2.05, 0.75, C.metal), P(0, 0.2, 0.38, w - 0.14, 1.7, 0.02, K.sky, GL),
  ...[0, 1, 2].map((i) => P(0, 0.32 + i * 0.55, 0.395, w - 0.3, 0.32, 0.02, r.pick(colors), G)), P(w / 2 - 0.1, 0.9, 0.4, 0.04, 0.5, 0.03, K.ink, G),
];
/** An arcade cabinet with a lit screen and marquee. */
const cabinet = (color: number, screen: number = C.portal): Block[] => [
  P(0, 0, 0, 0.8, 1.75, 0.75, color), P(0, 0.95, 0.36, 0.7, 0.6, 0.06, K.ink, G), P(0, 1.02, 0.395, 0.56, 0.44, 0.02, screen, GL),
  P(0, 0.8, 0.5, 0.78, 0.1, 0.3, K.ink, G), P(0, 1.56, 0.385, 0.7, 0.16, 0.02, C.lamp, GL),
];
/** A front-loading washing machine. */
const washer = (glass: number = K.sky, glow = false): Block[] =>
  [P(0, 0, 0, 0.8, 0.95, 0.75, C.trim), P(0, 0.24, 0.375, 0.54, 0.54, 0.04, C.metalDark, sh('sphere', G)), P(0, 0.31, 0.39, 0.4, 0.4, 0.04, glass, sh('sphere', glow ? GL : G)), P(0, 0.82, 0.38, 0.6, 0.07, 0.02, C.metalDark, G)];
/** A sofa: seat, back and two arms. */
const sofa = (len: number, color: number): Block[] => [
  P(0, 0, 0.05, len, 0.42, 0.7, color, sh('round')), P(0, 0.3, -0.33, len, 0.6, 0.2, color, sh('round')),
  P(-len / 2 + 0.1, 0.3, 0.05, 0.2, 0.32, 0.7, color, sh('round', G)), P(len / 2 - 0.1, 0.3, 0.05, 0.2, 0.32, 0.7, color, sh('round', G)),
];
/** A bed with its head towards -z. */
const bed = (w: number, cover: number): Block[] => [
  P(0, 0, 0, w, 0.5, 2, K.cream, sh('round')), P(0, 0.3, 0.3, w + 0.04, 0.24, 1.44, cover, sh('round', G)),
  P(0, 0, -1.04, w + 0.1, 1, 0.1, C.woodDark), ...(w > 1.3 ? [-0.35, 0.35] : [0]).map((x) => P(x, 0.48, -0.7, 0.5, 0.14, 0.34, C.trim, sh('round', G))),
];
/** A desk with a screen on it; the chair is the caller's business. */
const desk = (len = 1.5, color: number = C.wood, screen: number = C.portal): Block[] =>
  [P(0, 0.68, 0, len, 0.07, 0.75, color), P(-len / 2 + 0.3, 0, 0, 0.5, 0.68, 0.65, color), P(len / 2 - 0.06, 0, 0, 0.06, 0.68, 0.65, color, G), P(0.2, 0.75, -0.15, 0.5, 0.36, 0.06, K.ink, G), P(0.2, 0.79, -0.115, 0.42, 0.28, 0.02, screen, GL)];
/** A filing cabinet or a bank of lockers: one body, drawer lines on the front. */
const drawers = (w: number, h: number, color: number, rows = 3): Block[] =>
  [P(0, 0, 0, w, h, 0.5, color), ...Array.from({ length: rows }, (_, i) => P(0, 0.08 + (i * (h - 0.1)) / rows, 0.255, w - 0.08, (h - 0.1) / rows - 0.06, 0.02, C.trim, G))];
/** A strip light under a ceiling. */
const strip = (len: number, color: number = C.lamp): Block[] => [P(0, -0.1, 0, len, 0.08, 0.28, color, GL)];
/** A pendant lamp hanging `drop` below the ceiling. */
const pendant = (color: number, drop = 0.7, s = 0.5): Block[] => [P(0, -drop, 0, 0.03, drop, 0.03, K.ink, G), P(0, -drop - s * 0.5, 0, s, s * 0.5, s, color, sh('dome', GL))];
/** A picture, poster or mirror on a wall that faces +z. */
const picture = (w: number, h: number, color: number, frame: number = C.woodDark, glow = false): Block[] => [P(0, -0.05, 0.02, w + 0.1, h + 0.1, 0.03, frame, G), P(0, 0, 0.035, w, h, 0.03, color, glow ? GL : G)];
/** A jukebox: arched top, lit front. */
const jukebox = (): Block[] => [P(0, 0, 0, 0.9, 1.2, 0.6, C.violet), P(0, 1.2, 0, 0.9, 0.5, 0.6, C.violet, sh('dome', G)), P(0, 0.75, 0.31, 0.7, 0.7, 0.02, C.tangerine, sh('dome', GL)), P(0, 0.2, 0.31, 0.6, 0.45, 0.02, C.yellow, GL), P(0, 0.72, 0.32, 0.5, 0.05, 0.02, C.portal, GL)];
/** A gumball machine. */
const gumball = (): Block[] => [P(0, 0, 0, 0.36, 0.85, 0.36, C.red, sh('cyl')), P(0, 0.85, 0, 0.5, 0.5, 0.5, K.sky, sh('sphere', G)), P(0, 0.9, 0, 0.36, 0.3, 0.36, C.pink, sh('sphere', G)), P(0, 1.33, 0, 0.2, 0.08, 0.2, C.red, sh('cyl', G))];
/** A rail of clothes: the clothes are what you bump into. */
const rack = (r: Rng, len = 1.8): Block[] => {
  const o: Block[] = [P(0, 1.42, 0, len + 0.2, 0.05, 0.05, C.metal, G), P(-len / 2 - 0.05, 0, 0, 0.06, 1.45, 0.4, C.metal, G), P(len / 2 + 0.05, 0, 0, 0.06, 1.45, 0.4, C.metal, G), P(0, 0.5, 0, len, 0.88, 0.42, r.pick(CLOTHES), sh('round'))];
  for (let x = -len / 2 + 0.2; x < len / 2 - 0.1; x += r.range(0.3, 0.5)) o.push(P(x, 0.45 + r.range(0, 0.25), 0, 0.16, r.range(0.6, 0.95), 0.5, r.pick(CLOTHES), sh('round', G)));
  return o;
};
/** A browser bin of records or comics: a box with sleeves standing in it. */
const browser = (r: Rng, colors: readonly number[] = GOODS, len = 1.3): Block[] =>
  [P(0, 0, 0, len, 0.85, 0.7, C.wood), ...Array.from({ length: Math.floor(len / 0.26) }, (_, i) => P(-len / 2 + 0.2 + i * 0.26, 0.85, 0, 0.07, r.range(0.2, 0.32), 0.58, r.pick(colors), G))];
/** A sack tied at the neck: flour, coffee, mail, money. */
const sack = (color: number, s = 1): Block[] => [P(0, 0, 0, 0.6 * s, 0.6 * s, 0.6 * s, color, sh('sphere')), P(0, 0.5 * s, 0, 0.22 * s, 0.22 * s, 0.22 * s, color, sh('cyl', G)), P(0, 0.5 * s, 0, 0.26 * s, 0.05 * s, 0.26 * s, C.woodDark, sh('cyl', G))];
/** Straight steps from y0 up to y1, each a block down to the floor so nothing gets under them. Climbs along (dx, dz) from (x, z). */
function flight(x: number, z: number, dx: number, dz: number, y0: number, y1: number, wide: number, color: number, run = 0.55): Block[] {
  const n = Math.ceil((y1 - y0) / 0.38), rise = (y1 - y0) / n, o: Block[] = [];
  for (let k = 1; k < n; k++) o.push(P(x + dx * run * (k - 0.5), y0, z + dz * run * (k - 0.5), dx ? run : wide, rise * k, dz ? run : wide, color, IN));
  return o;
}
/** How far such a flight reaches. */
const reach = (rise: number, run = 0.55): number => (Math.ceil(rise / 0.38) - 1) * run;
/** A floor slab (bottom at y) with rectangular holes cut out of it. Holes must not overlap in x. */
function slab(x0: number, x1: number, z0: number, z1: number, y: number, th: number, color: number, holes: number[][] = [], extra: X = {}): Block[] {
  const o: Block[] = [], R = (a: number, b: number, c: number, e: number): void => { if (b - a > 0.02 && e - c > 0.02) o.push(P((a + b) / 2, y, (c + e) / 2, b - a, th, e - c, color, extra)); };
  const hs = [...holes].sort((p, q) => p[0] - q[0]);
  let from = x0;
  hs.forEach(([hx0, hx1, hz0, hz1], i) => {
    const to = i + 1 < hs.length ? (hx1 + hs[i + 1][0]) / 2 : x1;
    R(from, to, z0, hz0); R(from, to, hz1, z1); R(from, hx0, hz0, hz1); R(hx1, to, hz0, hz1);
    from = to;
  });
  if (!hs.length) R(x0, x1, z0, z1);
  return o;
}

// --- Things for outside -----------------------------------------------------

/** An A-board on the pavement. */
const board = (color: number): Block[] => [P(0, 0, 0, 0.6, 0.95, 0.5, color, sh('prismX')), P(0, 0.3, 0.14, 0.4, 0.3, 0.02, C.trim, G)];
/** A pillar box. */
const postBox = (color: number): Block[] => [P(0, 0, 0, 0.56, 1.25, 0.5, color, sh('round')), P(0, 0.9, 0.255, 0.36, 0.07, 0.02, K.ink, G), P(0, 0.5, 0.255, 0.3, 0.26, 0.02, C.trim, G)];
/** A bucket or tub with a bunch in it. */
const bucket = (color: number, s = 1): Block[] => [P(0, 0, 0, 0.42 * s, 0.45 * s, 0.42 * s, C.metal, sh('cyl')), P(0, 0.4 * s, 0, 0.6 * s, 0.5 * s, 0.6 * s, color, sh('sphere')), P(0.1 * s, 0.6 * s, 0.05 * s, 0.3 * s, 0.3 * s, 0.3 * s, C.leaf, sh('sphere', G))];
/** A cafe table with two chairs, and a parasol if asked. */
const cafeSet = (color: number, parasol?: number): Block[] => [
  ...table(0.8, 0.8, C.trim, 0.74, true), ...at(chair(color), -0.7, 0, 1), ...at(chair(color), 0.7, 0, 3),
  ...(parasol === undefined ? [] : [P(0, 0.74, 0, 0.05, 1.8, 0.05, C.metalDark, sh('cyl', G)), P(0, 2.45, 0, 2.3, 0.5, 2.3, parasol, sh('cone', G))]),
];
/** A dustbin. */
const bin = (color: number = C.metalDark): Block[] => [P(0, 0, 0, 0.55, 0.85, 0.55, color, sh('cyl')), P(0, 0.85, 0, 0.6, 0.1, 0.6, C.metal, sh('cyl', G))];
/** A skip of a dumpster for the back alleys. */
const dumpster = (color: number): Block[] => [P(0, 0, 0, 2, 1.15, 1.1, color, sh('round')), P(0, 1.15, -0.1, 2.05, 0.08, 1, K.ink, G), P(0, 0.5, 0.56, 1.2, 0.3, 0.02, C.trim, G)];

/** Things that end up on a flat roof (y is its surface, the roof spans w by d round the origin): an air conditioner, a water tank, vents, an aerial with a dish. */
export function roofKit(r: Rng, w: number, d: number, y: number): Block[] {
  const x = r.range(-w / 2 + 1.6, w / 2 - 1.6), z = r.range(-d / 2 + 1.6, d / 2 - 3), k = r.int(0, 3);
  if (k === 0) return [P(x, y, z, 1.7, 0.9, 1.2, C.metal, DT), P(x, y + 0.9, z, 0.9, 0.08, 0.9, C.metalDark, sh('cyl', DG)), P(x, y + 0.25, z + 0.61, 1.3, 0.45, 0.02, C.metalDark, DG)];
  if (k === 1) return [P(x, y, z, 1.6, 1, 1.6, C.metalDark), P(x, y + 1, z, 2, 2, 2, C.wood, sh('cyl')), P(x, y + 3, z, 2.2, 0.9, 2.2, C.roofSlate, sh('cone', G))];
  if (k === 2) return [P(x, y, z, 0.5, 1, 0.5, C.metalDark, sh('cyl', DT)), P(x, y + 1, z, 0.8, 0.4, 0.8, C.metal, sh('dome', DT)), P(x + 1.2, y, z + 0.4, 0.45, 0.7, 0.45, C.metalDark, sh('cyl', DT))];
  return [P(x, y, z, 0.1, 3.6, 0.1, C.metalDark, sh('cyl', G)), P(x, y + 2.8, z, 1.5, 0.06, 0.06, C.metalDark, G), P(x, y + 3.2, z, 1, 0.06, 0.06, C.metalDark, G), P(x + 1.2, y + 0.2, z, 1.2, 1.2, 0.3, C.trim, sh('sphere', DT))];
}

// --- The shell every business starts from ---------------------------------

/** An opening in a wall: centred at x along the wall, w wide. With a sill it is a window, without one a doorway. */
interface Hole { x: number; w: number; top?: number; sill?: number; /** A doorway with no door leaves (a roller door run up, an open shopfront). */ open?: boolean; /** A front doorway that gets no door spot. */ quiet?: boolean }

interface Sh {
  wall: number;
  /** Paint on the inside of the side and back walls; the outside colour shows indoors without it. */
  inner?: number; floor?: number; deck?: number; trim?: number; leaf?: number;
  /** Clear height of the ground floor (3.3) and, for a second storey, of the floor above. */
  H?: number; up?: number;
  doors: Hole[]; wins?: Hole[]; upWins?: Hole[];
  /** Openings in the other ground-floor walls; for the side walls x is the z they sit at. */
  back?: Hole[]; left?: Hole[]; right?: Hole[];
  /** Stairwells and the like cut out of the upper floor: [x0, x1, z0, z1]. */
  holes?: number[][];
  /** Front parapet height and what crowns it. */
  parapet?: number; crown?: 'step' | 'gable' | 'arch';
  /** Awning colour and its stripes; sign board colour and the colour of the blobs on it. */
  awn?: number; stripe?: number; sign?: number; ink?: number;
}

/** A named spot inside a building, at floor level y: somewhere a mission can send you. */
export interface Nook { name: string; /** The business it is in. */ shop: ShopKind; x: number; y: number; z: number }

const gapsOf = (list: Hole[] = []): Gap[] => list.map((g) => ({ from: g.x - g.w / 2, to: g.x + g.w / 2, top: g.top ?? (g.sill ? 2.7 : 2.5), bottom: g.sill }));

/**
 * Trim round an opening in a wall along `axis` at `at`: a frame; for a window a sill, mullions and a tinted light over a transom
 * (the pane below it is left out, so you see into the shop); for a doorway its glazed leaves folded back indoors.
 */
function dress(axis: 'x' | 'z', at: number, g: Hole, inward: 1 | -1, trim: number, leaf: number, H: number): Block[] {
  const o: Block[] = [], top = g.top ?? (g.sill ? 2.7 : 2.5), y0 = g.sill ?? 0, a = g.x - g.w / 2, z = g.x + g.w / 2;
  const fl = (mid: number, y: number, len: number, h: number, thick: number, color: number, e: X = G): Block => (axis === 'x' ? P(mid, F + y, at, len, h, thick, color, e) : P(at, F + y, mid, thick, h, len, color, e));
  o.push(fl(g.x, top, g.w + 0.3, 0.1, T + 0.12, trim), fl(a - 0.06, y0, 0.12, top - y0, T + 0.12, trim), fl(z + 0.06, y0, 0.12, top - y0, T + 0.12, trim));
  if (g.sill) {
    o.push(fl(g.x, y0 - 0.08, g.w + 0.36, 0.08, T + 0.26, trim));
    const n = Math.round(g.w / 1.7);
    for (let i = 1; i < n; i++) o.push(fl(a + (g.w * i) / n, y0, 0.07, top - y0, 0.1, trim));
    if (top - y0 > 1.7) o.push(fl(g.x, top - 0.45, g.w, 0.06, 0.1, trim), fl(g.x, top - 0.39, g.w, 0.39, 0.05, C.glass));
    return o;
  }
  if (H - top > 0.75) o.push(fl(g.x, top + 0.14, g.w, 0.4, T + 0.04, C.glass));
  if (g.open) return o;
  const lw = g.w >= 2 ? g.w / 2 : g.w, across = at + inward * (T / 2 + lw / 2);
  for (const e of g.w >= 2 ? [a + 0.04, z - 0.04] : [a + 0.04]) {
    o.push(axis === 'x' ? P(e, F, across, 0.07, top - 0.04, lw, leaf, IN) : P(across, F, e, lw, top - 0.04, 0.07, leaf, IN));
    o.push(axis === 'x' ? P(e, F + 0.95, across, 0.09, top - 1.25, lw - 0.3, C.glass, IG) : P(across, F + 0.95, e, lw - 0.3, top - 1.25, 0.09, C.glass, IG));
  }
  return o;
}

/** A business being put together in its own frame: x across the front, the front wall on z = 0, the rooms towards -z. */
class Biz {
  readonly o: Block[] = [];
  /** Just outside each public door, looking in. */
  readonly doors: Spot[] = [];
  /** Where whoever serves stands, looking at the customer. */
  readonly counters: Spot[] = [];
  readonly nooks: Nook[] = [];
  /** Clear height of the ground floor; the roof surface; the level of the upper floor (0 without one). */
  H = 3.3; top = 0; up = 0;
  /** What shell() was asked for: backsAndSides() dresses the other three walls from it. */
  spec: Sh | null = null;
  /** Inner faces of the left, right and back walls. */
  readonly L: number; readonly R: number; readonly B: number;

  constructor(readonly name: ShopKind, readonly w: number, readonly d: number) {
    this.L = -w / 2 + T; this.R = w / 2 - T; this.B = -d + T;
  }

  add(...blocks: Block[]): this { this.o.push(...blocks); return this; }
  /** Stands a fitting indoors: turned q quarter turns at (x, z), on the shop floor unless y says otherwise. */
  fit(blocks: Block[], x = 0, z = 0, q: Q = 0, y = F): this {
    for (const k of blocks) k.inside = true;
    this.o.push(...at(blocks, x, z, q, y));
    return this;
  }
  /** Stands a piece of clutter outdoors. */
  out(blocks: Block[], x = 0, z = 0, q: Q = 0, y = 0): this {
    for (const k of blocks) k.detail = true;
    this.o.push(...at(blocks, x, z, q, y));
    return this;
  }
  door(x: number, z = 1.5, yaw = Math.PI): this { this.doors.push({ x, z, yaw, name: this.name }); return this; }
  keeper(x: number, z: number, yaw = 0, y?: number): this { this.counters.push({ x, z, yaw, name: this.name, ...(y === undefined ? {} : { y }) }); return this; }
  nook(name: string, x: number, z: number, y = F): this { this.nooks.push({ name, shop: this.name, x, y, z }); return this; }

  /** Floor, walls with their openings dressed, the floor above if there is one, roof, parapet, awning and sign. */
  shell(r: Rng, s: Sh): this {
    const { w, d, o } = this, H = (this.H = s.H ?? 3.3), U = s.up ?? 0, y1 = F + H, top = (this.top = y1 + 0.25 + (U ? U + 0.25 : 0));
    this.spec = s;
    const trim = s.trim ?? C.trim, leaf = s.leaf ?? C.woodDark, full = top - 0.25 - F, wins = s.wins ?? [], ph = s.parapet ?? 0.9;
    this.up = U ? y1 + 0.25 : 0;
    o.push(P(0, 0, -d / 2, w, F, d, C.concrete), P(0, F, -d / 2, w - 2 * T, 0.02, d - 2 * T, s.floor ?? C.floorTile, IG));
    o.push(...wall('x', -T / 2, -w / 2, w / 2, F, H, T, s.wall, gapsOf([...s.doors, ...wins])), ...wall('x', -d + T / 2, -w / 2, w / 2, F, full, T, s.wall, gapsOf(s.back)));
    o.push(...wall('z', -w / 2 + T / 2, -d + T, -T, F, full, T, s.wall, gapsOf(s.left)), ...wall('z', w / 2 - T / 2, -d + T, -T, F, full, T, s.wall, gapsOf(s.right)));
    if (s.inner !== undefined) {
      o.push(...wall('x', -d + T + 0.013, -w / 2 + T, w / 2 - T, F, H, 0.024, s.inner, gapsOf(s.back), IG));
      o.push(...wall('z', -w / 2 + T + 0.013, -d + T, -T, F, H, 0.024, s.inner, gapsOf(s.left), IG), ...wall('z', w / 2 - T - 0.013, -d + T, -T, F, H, 0.024, s.inner, gapsOf(s.right), IG));
    }
    for (const g of s.doors) { o.push(...dress('x', -T / 2, g, -1, trim, leaf, H)); if (!g.quiet) this.door(g.x); }
    for (const g of wins) o.push(...dress('x', -T / 2, g, -1, trim, leaf, H));
    for (const g of s.back ?? []) o.push(...dress('x', -d + T / 2, g, 1, trim, leaf, H));
    for (const g of s.left ?? []) o.push(...dress('z', -w / 2 + T / 2, g, 1, trim, leaf, H));
    for (const g of s.right ?? []) o.push(...dress('z', w / 2 - T / 2, g, -1, trim, leaf, H));
    if (U) {
      const ups = (s.upWins ?? []).map((g) => ({ sill: 0.9, top: 2.3, ...g }));
      o.push(...wall('x', -T / 2, -w / 2, w / 2, y1 + 0.25, U, T, s.wall, gapsOf(ups)), P(0, y1, 0.06, w, 0.25, 0.12, trim, G));
      o.push(...slab(-w / 2 + T, w / 2 - T, -d + T, 0, y1, 0.25, trim, s.holes));
      for (const g of ups) o.push(...dress('x', -T / 2, g, -1, trim, leaf, U).map((k) => ((k.y += H + 0.25), k)));
    }
    // Roof slab with a lip over the street, the deck on it, a parapet along the front and kerbs round the rest.
    o.push(P(0, top - 0.25, -d / 2 + 0.1, w, 0.25, d + 0.2, trim), P(0, top, -d / 2, w - 0.7, 0.03, d - 0.7, s.deck ?? C.asphalt, G));
    o.push(P(0, top, -T / 2, w, ph, T, s.wall), P(0, top + ph, -T / 2, w, 0.1, T + 0.2, trim, G));
    o.push(P(-w / 2 + 0.1, top, -d / 2 - T / 2, 0.2, 0.3, d - T, s.wall), P(w / 2 - 0.1, top, -d / 2 - T / 2, 0.2, 0.3, d - T, s.wall), P(0, top, -d + 0.1, w, 0.3, 0.2, s.wall));
    if (s.crown === 'step') o.push(P(0, top + ph, -T / 2, w * 0.5, 0.7, T, s.wall), P(0, top + ph + 0.7, -T / 2, w * 0.5 + 0.2, 0.1, T + 0.2, trim, G));
    if (s.crown === 'gable') o.push(P(0, top + ph, -T / 2, w, 1.5, T, s.wall, sh('prismZ')));
    if (s.crown === 'arch') o.push(P(0, top + ph, -T / 2, w * 0.62, 1.3, T, s.wall, sh('dome')));
    if (s.awn !== undefined) {
      const n = s.stripe === undefined ? 1 : Math.max(3, Math.round(w / 1.3)) | 1;
      for (let i = 0; i < n; i++) o.push(P(-w / 2 + 0.15 + ((i + 0.5) * (w - 0.3)) / n, F + 2.8, 0.8, (w - 0.3) / n, 0.34, 1.6, i % 2 ? s.stripe! : s.awn, sh('round', G)));
      o.push(P(0, F + 2.62, 1.56, w - 0.3, 0.22, 0.06, s.stripe ?? s.awn, G));
    }
    if (s.sign !== undefined) {
      const y = U ? y1 - 0.08 : top + 0.12;
      o.push(P(0, y, 0.1, w * 0.8, 0.66, 0.16, s.sign, G), ...letters(r, 0, y + 0.16, 0.21, w * 0.62, s.ink ?? C.lamp, 0.34));
    }
    return this;
  }

  /**
   * The finish indoors, on the ground floor's side and back walls: a skirting board, a cornice, and high up, over the heads of the
   * shelves, what shopkeepers hang there: framed pictures, a lit sign, a clock, bunting, a shelf of trophies. A mat inside each door.
   * Call it when the shop is fitted out; nothing here is collided with.
   */
  trimmings(r: Rng): this {
    const s = this.spec;
    if (!s) return this;
    const { L, R, B, H, o } = this, paint = s.inner ?? s.wall, skirt = shade(paint, -0.28), ART = [C.wallTeal, C.tangerine, C.wallPink, C.wallBlue, C.yellow, C.wallSage, K.lilac, C.roofRed] as const;
    const walls: { alongX: boolean; face: number; n: number; a: number; b: number; holes: Hole[] }[] = [
      { alongX: false, face: L, n: 1, a: B, b: -T, holes: s.left ?? [] }, { alongX: false, face: R, n: -1, a: B, b: -T, holes: s.right ?? [] }, { alongX: true, face: B, n: 1, a: L, b: R, holes: s.back ?? [] },
    ];
    for (const wl of walls) {
      const on = (t: number, y0: number, len: number, h: number, proud: number, color: number, extra: X = IG, thick = Math.max(proud - 0.02, 0.02)): Block =>
        wl.alongX ? P(t, F + y0, wl.face + wl.n * (proud - thick / 2), len, h, thick, color, extra) : P(wl.face + wl.n * (proud - thick / 2), F + y0, t, thick, h, len, color, extra);
      const near = (t: number, pad: number): boolean => wl.holes.some((g) => Math.abs(t - g.x) < g.w / 2 + pad);
      let from = wl.a;
      for (const g of [...wl.holes].filter((k) => !k.sill).sort((p, q) => p.x - q.x)) { // the skirting stops at doorways
        if (g.x - g.w / 2 - 0.1 - from > 0.2) o.push(on((from + g.x - g.w / 2 - 0.1) / 2, 0, g.x - g.w / 2 - 0.1 - from, 0.13, 0.045, skirt));
        from = g.x + g.w / 2 + 0.1;
      }
      if (wl.b - from > 0.2) o.push(on((from + wl.b) / 2, 0, wl.b - from, 0.13, 0.045, skirt));
      o.push(on((wl.a + wl.b) / 2, H - 0.11, wl.b - wl.a, 0.11, 0.07, C.trim));
      const n = Math.floor((wl.b - wl.a) / 2.7), yb = H - 1.02;
      for (let i = 0; i < n; i++) {
        const t = wl.a + ((i + 0.5) * (wl.b - wl.a)) / n + r.range(-0.3, 0.3), kind = r.int(0, 5);
        if (near(t, 1)) continue;
        if (kind <= 1) o.push(on(t, yb, 0.92, 0.66, 0.05, kind ? C.woodDark : K.brass), on(t, yb + 0.07, 0.78, 0.52, 0.06, r.pick(ART)), on(t - 0.12, yb + 0.14, 0.34, 0.2, 0.065, r.pick(ART)), on(t + 0.2, yb + 0.34, 0.2, 0.16, 0.065, C.trim, sh('sphere', IG)));
        else if (kind === 2) o.push(on(t, yb + 0.12, 1.4, 0.44, 0.05, K.ink), on(t - 0.28, yb + 0.26, 0.6, 0.16, 0.06, r.pick([C.lamp, C.pink, C.portal, C.tangerine]), IL), on(t + 0.38, yb + 0.26, 0.34, 0.16, 0.06, C.lamp, IL));
        else if (kind === 3) o.push(on(t, yb + 0.08, 0.56, 0.56, 0.06, K.ink, sh('sphere', IG)), on(t, yb + 0.12, 0.48, 0.48, 0.07, C.trim, sh('sphere', IG)), on(t, yb + 0.35, 0.035, 0.19, 0.08, K.ink), on(t + 0.07, yb + 0.34, 0.16, 0.035, 0.08, K.ink));
        else if (kind === 4) {
          o.push(on(t, yb + 0.62, 1.9, 0.02, 0.04, K.ink));
          for (let k = 0; k < 6; k++) o.push(on(t - 0.8 + k * 0.32, yb + 0.36 + (k % 2) * 0.03, 0.22, 0.25, 0.04, TOYS[(k * 3 + i) % TOYS.length]!));
        } else {
          o.push(on(t, yb + 0.1, 1.2, 0.05, 0.24, C.wood, IG, 0.22), on(t - 0.4, yb + 0.15, 0.16, 0.3, 0.2, K.brass, sh('cyl', IG), 0.16), on(t, yb + 0.15, 0.22, 0.22, 0.22, r.pick(ART), sh('sphere', IG), 0.2), on(t + 0.38, yb + 0.15, 0.14, 0.36, 0.18, r.pick(BOTTLES), sh('cyl', IG), 0.14));
        }
      }
    }
    for (const g of s.doors) o.push(P(g.x, F + 0.002, -T - 0.55, Math.min(g.w, 1.8) * 0.85, 0.016, 0.75, shade(s.leaf ?? C.woodDark, -0.1), IG));
    return this;
  }

  /** A flight up to the floor above along a side wall, climbing towards the back from z, with a glass balustrade round its well. */
  stair(side: 1 | -1, z: number, color: number = C.wood, run = 0.55): this {
    const len = reach(this.up - F, run), edge = side > 0 ? this.R - 1.4 : this.L + 1.4, mid = side > 0 ? this.R - 0.7 : this.L + 0.7;
    this.o.push(...flight(side > 0 ? this.R - 0.65 : this.L + 0.65, z, 0, -1, F, this.up, 1.3, color, run));
    this.o.push(P(edge - side * 0.04, this.up, z - len / 2, 0.08, 1, len, C.glass, IN), P(mid, this.up, z + 0.04, 1.4, 1, 0.08, C.glass, IN));
    return this;
  }
  /** The hole such a stair needs in the floor above (for Sh.holes), given the ground floor's clear height. */
  well(side: 1 | -1, z: number, H = 3.3, run = 0.55): number[] {
    const len = reach(H + 0.25, run);
    return side > 0 ? [this.R - 1.4, this.R, z - len, z] : [this.L, this.L + 1.4, z - len, z];
  }
  /** Tiles of a second colour laid chequerwise over a patch of floor. */
  checker(x0: number, x1: number, z0: number, z1: number, color: number, size = 1.2): this {
    const nx = Math.round((x1 - x0) / size), nz = Math.round((z1 - z0) / size), sx = (x1 - x0) / nx, sz = (z1 - z0) / nz;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if ((i + j) % 2) this.o.push(S(x0 + (i + 0.5) * sx, 0.02, z0 + (j + 0.5) * sz, sx, 0.012, sz, color, G));
    return this;
  }
  /** An inner wall along x at z (or along z at x), `thick` thick, from a to b, with doorways. */
  part(axis: 'x' | 'z', at: number, a: number, b: number, color: number, gaps: Hole[] = [], h = this.H, y0 = F, thick = 0.15): this {
    this.o.push(...wall(axis, at, a, b, y0, h, thick, color, gapsOf(gaps), IN));
    return this;
  }
  /** Roof clutter from roofKit, kept behind the front `keep` metres where the big sign stands. */
  roofJunk(r: Rng, n = 1, keep = 2.5): this {
    for (let i = 0; i < n; i++) this.o.push(...roofKit(r, this.w - 0.6, this.d - keep, this.top).map((k) => ((k.z -= (this.d + keep) / 2), k)));
    return this;
  }
}

/**
 * What a business shows the alley. The side and back walls of a shell are bare; wherever one of them is open to view (`open` says
 * so for a point just outside the wall, in the shop's own frame) this gives it a darker base course, courses of brick or board,
 * pilasters with a band under the roof, and bay by bay a high window, a vent and its conduit, bills pasted up, a meter box or a
 * humming air conditioner; a downpipe at the end of each stretch, and on a back wall with no door of its own a service door
 * under a lamp. All of it is paint a hand's breadth deep at most below head height: nothing here is collided with.
 */
function backsAndSides(biz: Biz, r: Rng, open: (lx: number, lz: number) => boolean): Block[] {
  const s = biz.spec, o: Block[] = [];
  if (!s) return o;
  const { w, d } = biz, wc = s.wall, brick = wc === C.wallBrick, dark = shade(wc, -0.2), line = shade(wc, brick ? 0.2 : -0.09), pil = shade(wc, -0.1), trim = s.trim ?? C.trim, roofY = biz.top - 0.25;
  const POSTER = [C.red, C.yellow, C.teal, C.tangerine, C.pink, C.trim, C.violet, C.lime];
  const sides: { alongX: boolean; face: number; n: number; a: number; b: number; holes: Hole[] }[] = [
    { alongX: false, face: -w / 2, n: -1, a: -d, b: 0, holes: s.left ?? [] }, { alongX: false, face: w / 2, n: 1, a: -d, b: 0, holes: s.right ?? [] }, { alongX: true, face: -d, n: -1, a: -w / 2, b: w / 2, holes: s.back ?? [] },
  ];
  for (const sd of sides) {
    /** A flat piece on this wall: centred t along it, y0 its underside, its outer face `proud` of the wall. */
    const on = (t: number, y0: number, len: number, h: number, proud: number, color: number, extra: X = DG, thick = Math.max(proud, 0.05)): Block =>
      sd.alongX ? P(t, y0, sd.face + sd.n * (proud - thick / 2), len, h, thick, color, extra) : P(sd.face + sd.n * (proud - thick / 2), y0, t, thick, h, len, color, extra);
    const seen = (t: number): boolean => (sd.alongX ? open(t, sd.face + sd.n * 0.7) : open(sd.face + sd.n * 0.7, t));
    /** True if an opening (with its casing) comes within t0..t1, at height y if one is given. */
    const holed = (t0: number, t1: number, y?: number): boolean => sd.holes.some((h) => t1 > h.x - h.w / 2 - 0.3 && t0 < h.x + h.w / 2 + 0.3 && (y === undefined || (y > F + (h.sill ?? 0) - 0.2 && y < F + (h.top ?? (h.sill ? 2.7 : 2.5)) + 0.25)));
    /** Lays a horizontal piece from t0 to t1, leaving out the openings at that height. */
    const band = (t0: number, t1: number, y0: number, h: number, proud: number, color: number, thick?: number, flags: X = DG): void => {
      let from = t0;
      for (const g of [...sd.holes].sort((p, q) => p.x - q.x)) {
        const lo = g.x - g.w / 2 - 0.2, hi = g.x + g.w / 2 + 0.2;
        if (hi < t0 || lo > t1 || y0 + h < F + (g.sill ?? 0) - 0.15 || y0 > F + (g.top ?? (g.sill ? 2.7 : 2.5)) + 0.2) continue;
        if (lo - from > 0.15) o.push(on((from + lo) / 2, y0, lo - from, h, proud, color, flags, thick));
        from = Math.max(from, hi);
      }
      if (t1 - from > 0.15) o.push(on((from + t1) / 2, y0, t1 - from, h, proud, color, flags, thick));
    };
    // The stretches of this wall that can be seen.
    const runs: [number, number][] = [];
    for (let t = sd.a + 0.25; t < sd.b; t += 0.5) {
      if (!seen(t)) continue;
      const last = runs[runs.length - 1];
      if (last && t - last[1] < 0.3) last[1] = t + 0.25; else runs.push([t - 0.25, t + 0.25]);
    }
    for (const [p, q] of runs) {
      if (q - p < 1.6) continue;
      band(p, q, F, 0.5, 0.035, dark);
      band(p, q, roofY - 0.18, 0.18, 0.045, trim);
      if (biz.up) band(p, q, biz.up - 0.25, 0.22, 0.04, trim);
      for (let y = F + 0.5 + (brick ? 0.46 : 0.62); y < roofY - 0.3; y += brick ? 0.46 : 0.62) band(p, q, y, 0.04, 0.002, line, 0.06, NEAR);
      const n = Math.max(1, Math.round((q - p) / 4.4)), step = (q - p - 0.5) / n, posts: number[] = [];
      for (let i = 0; i <= n; i++) {
        const t = p + 0.25 + i * step;
        posts.push(t);
        if (holed(t - 0.25, t + 0.25)) continue;
        o.push(on(t, F, 0.42, roofY - F, 0.07, pil, DG, 0.1), on(t, roofY - 0.22, 0.54, 0.22, 0.1, trim, DG, 0.1), on(t, F, 0.54, 0.56, 0.1, dark, DG, 0.1));
      }
      let door = sd.alongX && !sd.holes.length && q - p > 4;
      for (let i = 0; i < n; i++) {
        const u = posts[i]! + 0.3, v = posts[i + 1]! - 0.3, m = (u + v) / 2, bw = v - u, y = F;
        if (biz.up && bw > 1.5 && !holed(u, v)) { // the floor above: a window in every bay, some of them lit
          const lit = r.next() < 0.25, ww = Math.min(1.3, bw - 0.3), yu = biz.up + 0.95;
          o.push(on(m, yu - 0.08, ww + 0.2, 1.36, 0.03, trim), on(m, yu, ww, 1.2, 0.045, lit ? C.lamp : C.glassDark, lit ? DL : DG), on(m, yu, 0.06, 1.2, 0.055, trim), on(m, yu + 0.62, ww, 0.05, 0.055, trim), on(m, yu - 0.15, ww + 0.3, 0.07, 0.1, trim, DG, 0.1));
        }
        if (bw < 1.1 || holed(u, v)) continue;
        if (door) { // the service door, its step and its lamp
          door = false;
          o.push(on(m, y, 1.3, 2.26, 0.035, trim), on(m, y, 1.06, 2.12, 0.05, s.leaf ?? C.woodDark), on(m + 0.38, y + 1, 0.08, 0.08, 0.085, K.brass), on(m, y + 1.2, 0.6, 0.5, 0.058, shade(s.leaf ?? C.woodDark, -0.2)), on(m, y + 2.42, 0.32, 0.2, 0.2, C.lamp, DL, 0.2), on(m, y + 2.62, 0.4, 0.05, 0.26, C.metalDark, DG, 0.26));
          o.push(sd.alongX ? P(m, 0, sd.face + sd.n * 0.42, 1.5, F - 0.04, 0.8, C.concrete, DG) : P(sd.face + sd.n * 0.42, 0, m, 0.8, F - 0.04, 1.5, C.concrete, DG));
          continue;
        }
        const pick = r.int(0, 6);
        if (pick <= 1 && bw > 1.5) { // a high window, barred
          const lit = r.next() < 0.3, ww = Math.min(1.5, bw - 0.3), yw = y + 1.95;
          o.push(on(m, yw - 0.08, ww + 0.2, 0.9, 0.03, trim), on(m, yw, ww, 0.74, 0.045, lit ? C.lamp : C.glassDark, lit ? DL : DG), on(m, yw - 0.15, ww + 0.3, 0.07, 0.1, trim, DG, 0.1));
          for (let k = 1; k < 4; k++) o.push(on(m - ww / 2 + (ww * k) / 4, yw, 0.04, 0.74, 0.06, C.metalDark));
        } else if (pick === 2) { // a louvred vent and the conduit that feeds something indoors
          o.push(on(m, y + 2.1, 0.74, 0.54, 0.04, C.metalDark), on(m, y + 2.14, 0.64, 0.46, 0.05, C.metal), on(m + 0.7, y, 0.07, roofY - y, 0.07, C.metalDark, DG, 0.07), on(m + 0.7, y + 1.2, 0.2, 0.26, 0.1, C.metal, DG, 0.1));
          for (let k = 0; k < 4; k++) o.push(on(m, y + 2.19 + k * 0.105, 0.64, 0.03, 0.062, C.metalDark));
        } else if (pick === 3) { // bills pasted up, some over others
          for (let k = 0; k < 3; k++) {
            const c = r.pick(POSTER), px = m - 0.6 + k * 0.58 + r.range(-0.08, 0.08), py = y + 1.05 + r.range(0, 0.35), ph = r.range(0.6, 0.85);
            if (px - 0.26 < u || px + 0.26 > v) continue;
            o.push(on(px, py, 0.5, ph, 0.008 + k * 0.003, c, DG, 0.05), on(px, py + ph * 0.55, 0.34, ph * 0.26, 0.013 + k * 0.003, c === C.trim ? K.ink : C.trim, DG, 0.05), on(px, py + ph * 0.18, 0.3, 0.06, 0.013 + k * 0.003, K.ink, DG, 0.05));
          }
        } else if (pick === 4) { // meters in a cabinet, the pipe up to the roof
          o.push(on(m, y + 0.85, 0.66, 0.86, 0.14, C.metal, DG, 0.14), on(m - 0.14, y + 1.2, 0.2, 0.2, 0.15, C.glassDark, DG, 0.02), on(m + 0.14, y + 1.2, 0.2, 0.2, 0.15, C.glassDark, DG, 0.02), on(m, y + 1.71, 0.07, roofY - y - 1.71, 0.07, C.metalDark, DG, 0.07), on(m, y, 0.07, 0.85, 0.07, C.metalDark, DG, 0.07));
        } else if (pick === 5) { // an air conditioner out of reach, and the stain under it
          o.push(on(m, y + 2.5, 0.84, 0.52, 0.42, C.metal, DG, 0.42), on(m, y + 2.56, 0.64, 0.4, 0.43, C.metalDark, DG, 0.02), on(m, y + 2.44, 0.9, 0.06, 0.44, C.metalDark, DG, 0.44), on(m + 0.2, y + 0.5, 0.12, 1.94, 0.008, shade(wc, -0.16), DG, 0.05));
        } else if (bw > 1.2) { // a patch of newer paint where something was painted over
          o.push(on(m, y + 0.8, Math.min(bw - 0.2, 1.8), 1.1, 0.008, shade(wc, 0.1), DG, 0.05));
        }
      }
      if (!holed(q - 0.75, q - 0.45)) o.push(on(q - 0.6, F, 0.12, roofY - F - 0.2, 0.13, C.metalDark, sh('cyl', DG), 0.12), on(q - 0.6, roofY - 0.42, 0.28, 0.24, 0.2, C.metalDark, DG, 0.2), on(q - 0.6, F, 0.2, 0.12, 0.16, C.metalDark, DG, 0.16));
    }
  }
  return o;
}

/** A chalk board of blobs: what a menu, a price list or a departures board looks like here. */
const menu = (r: Rng, w: number, h = 0.7, color: number = K.ink): Block[] => [...picture(w, h, color, C.metalDark), ...letters(r, 0, h * 0.55, 0.06, w * 0.8, C.trim, h * 0.2), ...letters(r, 0, h * 0.18, 0.06, w * 0.7, C.yellow, h * 0.16)];
/** A plate with something on it. */
const dish = (food: number, s = 1): Block[] => [P(0, 0, 0, 0.3 * s, 0.02, 0.3 * s, C.trim, sh('cyl', G)), P(0, 0.02, 0, 0.2 * s, 0.1 * s, 0.2 * s, food, sh('sphere', G))];

// --- Main Street, east side -------------------------------------------------

/** The diner on the corner: teal and chrome, a counter with stools, window booths, a kitchen behind a pass, and a burger the size of a car on a pole. */
function diner(r: Rng): Biz {
  const b = new Biz('Diner', 15, 11), { L, R } = b;
  const wins: Hole[] = [{ x: -6, w: 1.9, sill: 0.6 }, { x: -0.3, w: 3.6, sill: 0.6 }, { x: 4.6, w: 4.6, sill: 0.6 }];
  b.shell(r, { wall: C.wallTeal, inner: K.butter, leaf: C.red, doors: [{ x: -3.5, w: 1.8 }], wins, back: [{ x: -6, w: 1.4 }], awn: C.red, stripe: C.trim, sign: C.teal });
  const H = b.H, top = b.top;
  b.checker(L, R, -7.8, -T, K.mint);
  for (const g of wins) b.add(P(g.x, F, 0.012, g.w, 0.5, 0.03, K.chrome, G));
  b.add(P(0, top + 0.5, 0.02, 15.1, 0.18, T + 0.1, K.chrome, G));
  // Counter with stools, the till, a pie with a slice gone, coffee on the hob.
  b.fit(counter(9.5, K.chrome, C.red), 1.2, -6).fit(till(), 4.9, -6).keeper(1.2, -7.05);
  for (let i = 0; i < 8; i++) b.fit(stool(C.red), -2.8 + i * 1.15, -5.2);
  b.add(S(-2.4, 1.05, -6, 0.44, 0.1, 0.44, K.crust, sh('cyl', G)), S(-2.3, 1.15, -5.95, 0.2, 0.03, 0.14, C.red, G), S(-0.8, 1.05, -6.1, 0.5, 0.34, 0.3, C.metal, G), S(-0.95, 1.39, -6.1, 0.16, 0.2, 0.16, K.cocoa, sh('cyl', G)), S(-0.65, 1.39, -6.1, 0.16, 0.2, 0.16, C.tangerine, sh('cyl', G)));
  for (const x of [-2.2, 0.1, 2.4, 4.7]) b.fit(pendant(C.lamp, 0.8, 0.45), x, -6, 0, F + H);
  // Kitchen behind the pass: range under a hood, fryer, fridge, sink, a prep bench with orders up.
  b.part('x', -7.9, L, R, K.chrome, [{ x: 1.5, w: 6, sill: 1.1, top: 2.2 }, { x: 6.3, w: 1.4 }]);
  b.add(S(1.5, 1.04, -7.9, 6, 0.06, 0.42, C.metal, G), S(1.2, 2.85, -7.8, 9, 0.08, 0.06, C.pink, IL));
  for (const [i, x] of [-0.5, 1.6, 3.7].entries()) b.fit(menu(r, 1.7), x, -7.82, 0, F + 2.4).fit(dish([K.crust, C.yellow, C.red][i]), x - 0.4, -7.9, 0, F + 1.1);
  b.add(S(0, 0, -10.3, 2.4, 0.95, 0.8, C.metal), S(0, 2.1, -10.3, 2.6, 0.5, 0.9, C.metal, G), S(0, 2.6, -10.5, 0.6, H - 2.6, 0.5, C.metalDark, G), S(2.2, 0, -10.3, 0.9, 0.95, 0.8, C.metalDark), S(2.2, 0.95, -10.3, 0.7, 0.02, 0.6, C.yellow, IL));
  for (const x of [-0.75, 0, 0.75]) b.add(S(x, 0.95, -10.3, 0.42, 0.03, 0.42, K.ink, sh('cyl', G)));
  b.add(S(0.75, 0.98, -10.3, 0.36, 0.08, 0.36, C.metalDark, sh('cyl', G)), S(-0.75, 0.98, -10.3, 0.2, 0.12, 0.2, C.tangerine, sh('sphere', IL)));
  b.add(S(6.6, 0, -10.25, 1.1, 2, 0.85, C.metal), S(6.2, 0.9, -9.81, 0.05, 0.6, 0.03, K.ink, G), S(-2.8, 0, -10.3, 1.5, 0.9, 0.75, C.metal), S(-2.8, 0.88, -10.3, 1.1, 0.03, 0.5, C.metalDark, G), S(-2.8, 0.9, -10.6, 0.06, 0.3, 0.06, K.chrome, G));
  b.add(S(1.5, 0, -8.35, 5, 0.9, 0.6, C.metal)).fit(dish(K.crust, 1.4), 0.2, -8.35, 0, F + 0.9).fit(dish(C.leaf, 1.2), 2.6, -8.35, 0, F + 0.9);
  // Booths in the windows, a table for two by the door, the jukebox, a gumball machine.
  for (const x of [-0.3, 3.3, 5.85]) b.fit(booth(C.red), x, -1.05, 1).add(S(x, 0.77, -0.75, 0.08, 0.2, 0.08, C.red, sh('cyl', G)), S(x + 0.15, 0.77, -0.75, 0.08, 0.2, 0.08, C.yellow, sh('cyl', G)));
  b.fit(table(0.8, 0.8, C.trim, 0.75, true), -6.3, -1.4).fit(chair(C.red), -6.3, -2.15).fit(chair(C.red), -5.55, -1.4, 3);
  b.fit(gumball(), -6.85, -3.6).fit(jukebox(), 6.85, -3.7, 3).fit(plant(0.8), -6.8, -7.2);
  // The burger: bun, patty, a square of cheese with its corners out, lettuce, tomato, a seeded lid.
  const bx = -4.5, bz = -3.6, by = top + 2.4;
  b.add(P(bx, top, bz, 0.45, 2.4, 0.45, C.metal, sh('cyl')), P(bx, by, bz, 3, 0.55, 3, K.crust, sh('cyl')), P(bx, by + 0.55, bz, 3.2, 0.4, 3.2, K.cocoa, sh('cyl')), P(bx, by + 0.95, bz, 2.9, 0.1, 2.9, K.cheese));
  b.add(P(bx, by + 1.05, bz, 3.4, 0.18, 3.4, C.leafAlt, sh('cyl')), P(bx, by + 1.23, bz, 2.9, 0.18, 2.9, C.red, sh('cyl')), P(bx, by + 1.41, bz, 3, 1.3, 3, K.crust, sh('dome')));
  for (const [sx, sz, sy] of [[0, 0, 1.28], [0.7, 0.3, 1.1], [-0.6, 0.5, 1.08], [-0.4, -0.7, 1.05], [0.5, -0.6, 1.08]]) b.add(P(bx + sx, by + 1.41 + sy - 0.04, bz + sz, 0.2, 0.1, 0.2, K.cream, sh('sphere', G)));
  return b.roofJunk(r).nook('Diner counter', 1.2, -4.3).nook('Diner kitchen', -4.5, -9.3);
}

/** A giant slice standing on its crust, facing +z: for the pizza place's roof. */
function slice(): Block[] {
  const o: Block[] = [P(0, 0, 0, 4.2, 0.7, 0.8, K.crust, sh('round')), P(0, 0.6, 0, 3.9, 4, 0.5, K.cheese, sh('prismZ'))];
  for (const s of [1, -1]) {
    for (const [x, y] of [[-0.85, 1.1], [0.65, 1.3], [-0.1, 2.15], [0.15, 3.05]]) o.push(P(x * s, y, s * 0.24, 0.62, 0.62, 0.1, C.red, sh('sphere', G)));
    for (const [x, y] of [[0.1, 0.85], [-0.55, 1.95], [0.55, 2.2]]) o.push(P(x * s, y, s * 0.25, 0.3, 0.12, 0.06, C.leaf, G));
  }
  return o;
}

/** The pizza place on the corner by the house: brick, a chequered floor, booths, a domed oven you can see from the counter, a slice on the roof for each street. */
function pizzaPlace(r: Rng): Biz {
  const b = new Biz('Pizza place', 10, 10), { L, R } = b;
  b.shell(r, { wall: C.wallBrick, inner: K.plaster, floor: C.trim, leaf: C.roofTeal, doors: [{ x: 0.2, w: 1.8 }], wins: [{ x: -2.9, w: 2.8, sill: 0.6 }, { x: 3.2, w: 2.6, sill: 0.6 }], right: [{ x: -1.7, w: 1.6 }, { x: -4.4, w: 2.4, sill: 0.6 }], awn: C.red, stripe: C.trim, sign: C.roofRed });
  const H = b.H, top = b.top;
  b.door(R + T + 1.5, -1.7, -Math.PI / 2).checker(L, R, -5.9, -T, K.tileRed, 0.95);
  for (const z of [-1.6, -4.3]) b.fit(booth(C.roofTeal), L + 0.8, z).fit(pendant(C.red, 0.9), L + 0.8, z, 0, F + H).fit(picture(0.7, 0.5, [C.wallBlue, K.butter][z < -2 ? 0 : 1]), L + 0.02, z, 1, F + 1.7);
  b.fit(table(0.9, 0.9, C.woodDark, 0.75, true), 1.5, -3.7).fit(chair(C.wood), 0.7, -3.7, 1).fit(chair(C.wood), 2.3, -3.7, 3).fit(chair(C.wood), 1.5, -4.5).add(S(1.5, 0.75, -3.7, 0.5, 0.03, 0.5, K.cheese, sh('cyl', G)));
  // Counter with a stack of boxes and slices under glass; the drinks fridge; the board of toppings overhead.
  b.fit(counter(6, C.roofTeal, C.trim), -1.75, -6.3).fit(till(), 0.6, -6.3).keeper(-1.5, -7.2).fit(fridge(r, 1), 4.35, -6.9, 3).fit(menu(r, 4, 0.8), -1.75, -6.62, 0, F + 2.3);
  b.add(S(-3.9, 1.05, -6.3, 0.55, 0.24, 0.55, K.paper, G), S(-3.9, 1.13, -6.02, 0.5, 0.02, 0.02, C.red, G), S(-2.2, 1.05, -6.25, 1.6, 0.03, 0.5, C.metal, G));
  for (let i = 0; i < 3; i++) b.add(S(-2.75 + i * 0.55, 1.08, -6.25, 0.42, 0.04, 0.42, [K.cheese, C.tangerine, K.cheese][i], sh('cyl', G)), S(-2.7 + i * 0.55, 1.12, -6.2, 0.1, 0.03, 0.1, C.red, sh('cyl', G)));
  // The oven: a brick dome with a fire in its mouth and a flue through the roof. Prep bench with a pie in the making, a sink.
  b.add(S(-2.9, 0, -8.9, 2.8, 1, 1.6, C.wallBrick), S(-2.9, 1, -8.9, 2.8, 1.3, 1.6, C.wallBrick, sh('dome')), S(-2.9, 1.05, -8.08, 1.1, 0.5, 0.06, K.ink, sh('dome', G)), S(-2.9, 1.06, -8.06, 0.8, 0.3, 0.06, C.tangerine, sh('dome', IL)));
  b.add(S(-2.9, 2.1, -9.3, 0.7, H - 2.1, 0.7, C.wallBrick), P(-2.9, top, -9.3, 0.8, 1.7, 0.8, C.wallBrick), P(-2.9, top + 1.7, -9.3, 1, 0.15, 1, C.stone, G), S(-4.4, 0, -7.6, 0.08, 1.9, 0.08, C.wood, G), S(-4.4, 1.9, -7.6, 0.5, 0.04, 0.4, C.wood, G));
  b.add(S(1.3, 0, -9.25, 2.6, 0.9, 0.85, C.metal), S(0.8, 0.9, -9.25, 0.62, 0.04, 0.62, K.crust, sh('cyl', G)), S(0.8, 0.94, -9.25, 0.5, 0.02, 0.5, C.red, sh('cyl', G)), S(1.9, 0.9, -9.2, 0.3, 0.22, 0.3, K.cream, sh('sphere', G)), S(4.2, 0, -9.3, 0.9, 0.9, 0.75, C.metal), S(4.2, 0.88, -9.3, 0.6, 0.03, 0.45, C.metalDark, G));
  b.fit(gumball(), 4.4, -0.7).fit(strip(3), 0, -8, 0, F + H);
  b.add(...at(slice(), -0.4, -1, 0, top + 1), ...at(slice(), R - 0.8, -5.2, 1, top + 1), P(-0.4, top, -1, 3.4, 1, 0.3, C.metalDark), P(R - 0.8, top, -5.2, 0.3, 1, 3.4, C.metalDark));
  return b.roofJunk(r, 1, 3).nook('Pizza oven', -1.2, -7.4);
}

/** Video rental: aisles of tapes, new releases glowing on the back wall, a bead curtain to the staff-picks sofa, a cassette on the roof. */
function videoRental(r: Rng): Biz {
  const b = new Biz('Video rental', 8.4, 12), { L, R } = b;
  b.shell(r, { wall: C.wallCream, inner: K.lilac, floor: K.slate, leaf: C.teal, doors: [{ x: 1.5, w: 1.6 }], wins: [{ x: -1.9, w: 3.4, sill: 0.6 }, { x: 3.25, w: 1.1, sill: 0.6 }], awn: C.teal, sign: K.ink, crown: 'step' });
  const H = b.H, top = b.top;
  b.fit(counter(2.4, C.teal, K.ink), -2.5, -2.6, 1).fit(till(), -2.5, -2, 1).keeper(-3.3, -2.6, Math.PI / 2);
  b.add(S(-3.5, 2.2, -1, 0.7, 0.55, 0.5, K.ink, G), S(-3.5, 2.26, -0.74, 0.56, 0.42, 0.02, C.portalCore, IL), S(0.3, 0, -0.95, 0.6, 0.7, 0.6, C.blue), S(0.3, 0.7, -0.95, 0.4, 0.04, 0.1, K.ink, G));
  b.fit(shelf(r, 4.5, 2.1, GOODS, false, 0.4, K.ink, 0.45), L + 0.2, -6.9, 1).fit(shelf(r, 7.4, 2.1, GOODS, false, 0.4, K.ink, 0.45), R - 0.2, -5.6, 3);
  for (const x of [-1.2, 1.2]) b.fit(shelf(r, 4.4, 1.4, GOODS, true, 0.7, K.ink, 0.45), x, -6.8, 1);
  // A cardboard visitor from elsewhere in the window, and the back wall of new releases either side of the curtain.
  b.add(S(-1.6, 0, -0.9, 0.5, 1.2, 0.05, C.lime, sh('round', G)), S(-1.6, 1.15, -0.9, 0.6, 0.5, 0.05, C.lime, sh('sphere', G)), S(-1.6, 1.35, -0.87, 0.3, 0.12, 0.02, K.ink, sh('sphere', G)));
  b.part('x', -9.6, L, R, K.plum, [{ x: 0, w: 1.4 }]);
  for (const s of [-1, 1]) b.fit(shelf(r, 2.6, 2, GOODS, false, 0.3, K.ink, 0.4), s * 2.5, -9.37).add(S(s * 2.5, 2.2, -9.45, 2.6, 0.1, 0.06, C.pink, IL));
  for (let i = 0; i < 7; i++) b.add(S(-0.6 + i * 0.2, 0.5 + (i % 2) * 0.12, -9.6, 0.05, 1.95 - (i % 2) * 0.12, 0.05, [C.pink, C.yellow, C.teal][i % 3], G));
  b.fit(sofa(2.2, C.rust), -1.6, -11.2).add(S(2.2, 0, -11.2, 1, 0.6, 0.6, C.woodDark), S(2.2, 0.6, -11.2, 0.9, 0.7, 0.5, K.ink), S(2.2, 0.68, -10.94, 0.74, 0.54, 0.02, C.portalCore, IL), S(0.2, 0, -10.9, 0.4, 0.5, 0.4, C.red, sh('cyl')), S(0.2, 0.5, -10.9, 0.5, 0.3, 0.5, K.butter, sh('sphere', G)));
  for (const z of [-3.5, -7.5]) b.fit(strip(5), 0, z, 0, F + H);
  // The cassette: two reels, a label, a strip of film along the cornice.
  b.add(P(0, top + 1.3, -1, 4.4, 2.6, 0.5, K.ink, sh('round')), P(0, top + 2.9, -0.74, 3.6, 0.6, 0.04, K.paper, G), P(0, top + 1.75, -0.74, 2.6, 0.9, 0.04, K.slate, G), P(-1.2, top, -1, 0.25, 1.3, 0.25, C.metalDark), P(1.2, top, -1, 0.25, 1.3, 0.25, C.metalDark));
  for (const s of [-1, 1]) b.add(P(s * 0.75, top + 1.8, -0.72, 0.8, 0.8, 0.06, C.trim, sh('sphere', G)), P(s * 0.75, top + 2.05, -0.7, 0.3, 0.3, 0.06, K.ink, sh('sphere', G)));
  for (let i = 0; i < 9; i++) b.add(P(-3.6 + i * 0.9, F + H + 0.02, 0.14, 0.5, 0.2, 0.04, K.cream, G));
  return b.roofJunk(r, 1, 3).nook('Staff picks', -0.2, -10.4);
}

/** The laundromat: washers down one wall, stacked dryers down the other, a folding table, and one machine that leads somewhere else. */
function laundromat(r: Rng): Biz {
  const b = new Biz('Laundromat', 9.5, 12), { L, R } = b;
  b.shell(r, { wall: C.wallBlue, inner: K.sky, leaf: C.trim, doors: [{ x: 0, w: 1.8 }], wins: [{ x: -2.9, w: 2.6, sill: 0.6 }, { x: 2.9, w: 2.6, sill: 0.6 }], awn: C.trim, stripe: C.blue, sign: C.blue });
  const H = b.H, top = b.top;
  for (let i = 0; i < 8; i++) b.fit(i === 5 ? washer(C.portal, true) : washer(), L + 0.38, -1.4 - i * 0.85, 1);
  for (let i = 0; i < 7; i++) for (const y of [0, 0.98]) b.fit(washer(i === 2 && y ? C.tangerine : K.ink, i === 2 && y > 0), R - 0.38, -1.4 - i * 0.85, 3, F + y);
  // Socks that never came back, on their way to the machine that took them.
  for (const [i, [x, z]] of [[-1.2, -4.4], [-2, -5], [-2.7, -5.4], [-3.2, -5.62]].entries()) b.add(S(x, 0.02, z, 0.26, 0.04, 0.12, [C.red, C.yellow, C.pink, C.teal][i], sh('round', G)));
  b.fit(table(1, 3.2, C.trim, 0.9), 0, -3.6).add(S(0.1, 0.9, -3, 0.6, 0.16, 0.5, C.pink, sh('round', G)), S(-0.1, 0.9, -4.2, 0.5, 0.3, 0.5, C.wallSage, sh('round', G)), S(0, 0.9, -4.9, 0.4, 0.24, 0.3, C.tangerine, G));
  b.fit(seat(2.4, C.blue), 0, -6.7, 2);
  for (const [x, z, c] of [[2, -2.2, C.yellow], [-1.9, -7.4, C.red]]) b.add(S(x, 0.15, z, 0.7, 0.7, 1, C.metal, sh('round')), S(x, 0.7, z, 0.6, 0.4, 0.8, c, sh('sphere', G)), S(x, 0, z, 0.5, 0.15, 0.8, K.ink, G));
  b.add(S(R - 0.3, 0, -7.7, 0.55, 1.7, 0.8, C.red), S(R - 0.59, 0.9, -7.7, 0.02, 0.6, 0.6, C.lamp, IL), S(R - 0.3, 0, -8.6, 0.55, 1.4, 0.6, C.metalDark), S(R - 0.59, 0.9, -8.6, 0.02, 0.2, 0.3, C.portal, IL));
  b.add(S(L + 0.35, 0, -8.6, 0.65, 1.8, 0.9, C.teal), S(L + 0.69, 0.5, -8.6, 0.02, 1.1, 0.7, K.sky, IL));
  // Back room: the boiler, a mop in its bucket, detergent by the drum.
  b.part('x', -9.2, L, R, K.sky, [{ x: 2.9, w: 1.4 }]).fit(picture(1.6, 1, K.peg, C.wood), -1.5, -9.12, 0, F + 1.3);
  b.add(S(-3.2, 0, -10.6, 1.1, 2.2, 1.1, C.metal, sh('cyl')), S(-3.2, 2.2, -10.6, 0.3, H - 2.2, 0.3, C.metalDark, sh('cyl', G)), S(-1.6, 0, -10.9, 0.45, 0.4, 0.45, C.yellow, sh('cyl')), S(-1.6, 0.3, -10.9, 0.05, 1.3, 0.05, C.wood, G));
  b.fit(shelf(r, 2.4, 1.8, [C.blue, C.trim, C.tangerine, C.lime], false, 0.4), 0.8, -11.5);
  for (const z of [-3, -7]) b.fit(strip(4.5), 0, z, 0, F + H);
  // On the roof: suds, and a line of washing.
  for (const [x, y, z, s] of [[-2.6, 1.2, -1.2, 1.3], [-1.6, 2.5, -1, 0.8], [-3.1, 2.9, -1.6, 0.6], [-2.2, 3.6, -1.3, 0.45], [-1.2, 1.3, -1.8, 0.6]]) b.add(P(x, top + y, z, s, s, s, K.sky, sh('sphere', G)));
  b.add(P(0.2, top, -1.2, 0.14, 2.6, 0.14, C.wood, sh('cyl', G)), P(4.2, top, -1.2, 0.14, 2.6, 0.14, C.wood, sh('cyl', G)), P(2.2, top + 2.5, -1.2, 4, 0.04, 0.04, K.ink, G));
  for (const [x, c] of [[1, C.red], [2.3, C.yellow], [3.5, C.trim]]) b.add(P(x, top + 1.6, -1.2, 0.8, 0.9, 0.08, c, G), P(x, top + 2.2, -1.2, 1.3, 0.3, 0.08, c, G));
  b.add(P(0, top + 0.1, 0.2, 1.5, 1.5, 0.14, C.trim, sh('sphere', G)), P(0, top + 0.3, 0.28, 1.1, 1.1, 0.06, K.sky, sh('sphere', GL)));
  return b.roofJunk(r, 1, 3.5).nook('Laundromat back room', 2.9, -10.4);
}

/** The Slow Leak: a long bar with stools and a wall of bottles, a pool table under its lamp, darts, a keg room, a bucket under the drip, a lit mug on the roof. */
function bar(r: Rng): Biz {
  const b = new Biz('Bar', 9, 12), { L, R } = b;
  b.shell(r, { wall: C.roof, inner: C.woodDark, floor: C.floorWood, leaf: K.ink, doors: [{ x: 2.6, w: 1.6 }], wins: [{ x: -2.7, w: 1.5, sill: 1.2, top: 2.4 }, { x: -0.3, w: 1.5, sill: 1.2, top: 2.4 }], back: [{ x: 3.1, w: 1.4 }], awn: K.ink, sign: K.ink, ink: C.teal });
  const H = b.H, top = b.top;
  b.fit(counter(6, C.woodDark, C.wood, 1.1), -2.2, -5, 1).fit(shelf(r, 6, 2.2, BOTTLES, false, 0.35, K.ink, 0.35), L + 0.18, -5, 1).keeper(-3.2, -5, Math.PI / 2).add(S(L + 0.4, 2.3, -5, 0.06, 0.08, 6, K.amber, IL));
  for (let i = 0; i < 5; i++) b.fit(stool(C.roofRed, 0.72), -1.3, -2.6 - i * 1.2);
  for (let i = 0; i < 3; i++) b.add(S(-2.2, 1.1, -4.4 - i * 0.35, 0.06, 0.3, 0.06, K.brass, sh('cyl', G)), S(-2.2, 1.4, -4.4 - i * 0.35, 0.1, 0.12, 0.1, [C.red, C.teal, C.yellow][i], G));
  b.add(S(-2.1, 1.1, -6.6, 0.14, 0.2, 0.14, K.amber, sh('cyl', IL)), S(-2.15, 1.1, -3, 0.3, 0.1, 0.3, C.wood, sh('cyl', G)));
  for (const z of [-3, -5, -7]) b.fit(pendant(K.amber, 0.9, 0.4), -2.2, z, 0, F + H);
  // The pool table, with a frame half played.
  b.add(S(1.9, 0, -6.2, 1.5, 0.82, 2.7, C.woodDark), S(1.9, 0.82, -6.2, 1.3, 0.02, 2.5, K.felt, G), S(2.2, 0.86, -6, 0.04, 0.04, 1.5, C.wood, G)).fit(pendant(K.felt, 1.1, 0.9), 1.9, -6.2, 0, F + H);
  for (const [i, [x, z]] of [[1.7, -5.4], [2.1, -6.9], [1.6, -6.5], [2.2, -5.7], [1.9, -7.1]].entries()) b.add(S(x, 0.84, z, 0.1, 0.1, 0.1, [C.trim, C.red, C.yellow, K.ink, C.blue][i], sh('sphere', G)));
  b.add(S(R - 0.03, 1, -6.2, 0.04, 1.3, 0.9, C.wood, G), S(R - 0.06, 1.05, -6.45, 0.03, 1.2, 0.04, K.cream, G), S(R - 0.06, 1.05, -6, 0.03, 1.2, 0.04, K.cream, G));
  b.fit(table(0.7, 0.7, C.woodDark, 1.05, true), -0.3, -1.7).fit(stool(C.roofRed, 0.72), -1, -1.7).fit(stool(C.roofRed, 0.72), 0.4, -1.7).fit(jukebox(), R - 0.32, -2.9, 3);
  // The drip the place is named for.
  b.add(S(0.4, 0, -4.2, 0.4, 0.34, 0.4, C.metal, sh('cyl')), S(0.4, 1.6, -4.2, 0.07, 0.12, 0.07, C.water, sh('sphere', G)), S(0.4, H - 0.02, -4.2, 0.9, 0.02, 0.7, K.cocoa, sh('cyl', G)));
  // Neon in the window, a dartboard, and the keg room with the back door to the alley.
  b.add(S(-2.7, 1.5, -0.14, 0.4, 0.5, 0.05, K.amber, IL), S(-2.7, 2, -0.14, 0.46, 0.16, 0.05, C.trim, IL), S(-2.42, 1.65, -0.14, 0.12, 0.26, 0.05, C.trim, IL), S(-0.3, 1.7, -0.14, 0.9, 0.1, 0.05, C.teal, IL));
  b.part('x', -9.4, L, R, C.woodDark, [{ x: 3.1, w: 1.4 }]);
  for (const [s, c] of [[0.7, K.ink], [0.5, C.red], [0.26, K.cream], [0.08, C.red]]) b.add(S(-0.6, 1.75 - s / 2, -9.3 + s * 0.01, s, s, 0.04, c, sh('sphere', G)));
  for (const [x, y] of [[-3.6, 0], [-2.9, 0], [-3.25, 0.7], [-1.9, 0], [-1.2, 0]]) b.add(S(x, y, -11.1, 0.55, 0.7, 0.55, C.metal, sh('cyl')), S(x, y + 0.3, -11.1, 0.57, 0.08, 0.57, C.metalDark, sh('cyl', G)));
  b.fit(pile(r, 3, [C.wood, C.woodDark]), 0.6, -11.1).fit(strip(1.6, K.amber), 0, -10.6, 0, F + H);
  // The mug.
  const mx = -1.7, mz = -0.8;
  b.add(P(mx, top, mz, 0.4, 1, 0.4, C.metalDark), P(mx, top + 1, mz, 1.6, 2, 1.6, K.amber, sh('cyl', { glow: true })), P(mx, top + 3, mz, 1.8, 0.7, 1.8, C.trim, sh('dome')));
  for (const [x, z] of [[0.6, 0.3], [-0.5, 0.5], [0.1, -0.6]]) b.add(P(mx + x, top + 2.8, mz + z, 0.7, 0.6, 0.7, C.trim, sh('sphere', G)));
  b.add(P(mx + 1.05, top + 2.4, mz, 0.6, 0.2, 0.3, C.trim), P(mx + 1.05, top + 1.4, mz, 0.6, 0.2, 0.3, C.trim), P(mx + 1.3, top + 1.4, mz, 0.2, 1.2, 0.3, C.trim));
  return b.roofJunk(r, 1, 3).nook('Pool table', 0.4, -6.2).nook('Keg room', 2.6, -10.6);
}

const toilet = (): Block[] => [P(0, 0, 0.1, 0.4, 0.42, 0.55, C.trim, sh('round')), P(0, 0.42, -0.16, 0.44, 0.4, 0.2, C.trim), P(0, 0.42, 0.12, 0.36, 0.04, 0.44, K.cream, sh('round', G))];

/** The hardware store: tools on a pegboard, aisles of fixings, a pyramid of paint, and upstairs the garden and bathroom departments. A hammer on the roof. */
function hardware(r: Rng): Biz {
  const b = new Biz('Hardware store', 9.5, 12), { L, B } = b;
  b.shell(r, { wall: C.wallSage, inner: K.plaster, floor: C.floorWood, up: 3, holes: [b.well(1, -3.6)], doors: [{ x: -1.5, w: 1.8 }], wins: [{ x: -3.65, w: 1.3, sill: 0.6 }, { x: 2.2, w: 3.6, sill: 0.6 }], upWins: [{ x: -2.4, w: 1.6 }, { x: 2.4, w: 1.6 }], awn: C.hedge, sign: C.woodDark });
  const top = b.top, U = b.up, H = b.H;
  b.stair(1, -3.6).fit(counter(2.2, C.woodDark, C.wood), -3.4, -2.6, 1).fit(till(), -3.4, -2, 1).keeper(-4.1, -2.6, Math.PI / 2);
  b.add(S(L + 0.03, 1.3, -2.6, 0.04, 0.8, 1.2, K.peg, G), S(L + 0.06, 1.5, -2.6, 0.03, 0.08, 1, K.brass, G), S(L + 0.06, 1.75, -2.6, 0.03, 0.08, 1, K.brass, G));
  for (const x of [-1.4, 0.9]) b.fit(shelf(r, 4.4, 1.6, TOOLS, true, 0.7, C.metalDark), x, -7, 1);
  // The pegboard: hammer, saw, spanner, a level; tins of paint on the bench under it.
  const px = L + 0.07;
  b.add(S(L + 0.03, 0.9, -6.8, 0.04, 1.7, 4.4, K.peg, G), S(px, 1.2, -5.2, 0.03, 0.6, 0.07, C.wood, G), S(px, 1.75, -5.2, 0.04, 0.14, 0.32, C.metalDark, G), S(px, 1.5, -6.3, 0.03, 0.26, 0.9, C.metal, G), S(px, 1.45, -6.86, 0.04, 0.36, 0.22, C.wood, G));
  b.add(S(px, 1.1, -7.6, 0.03, 0.7, 0.08, C.metal, G), S(px, 1.76, -7.6, 0.03, 0.18, 0.2, C.metal, G), S(px, 2.2, -6.8, 0.03, 0.1, 1.1, C.yellow, G), S(px, 1.2, -8.4, 0.03, 0.5, 0.06, C.red, G), S(px, 1.2, -8.55, 0.03, 0.5, 0.06, C.red, G));
  b.add(S(L + 0.3, 0, -6.8, 0.6, 0.8, 4.4, C.wood));
  for (let i = 0; i < 6; i++) b.add(S(L + 0.3, 0.8, -5 - i * 0.7, 0.3, 0.32, 0.3, TOYS[i], sh('cyl', G)));
  for (const [i, [x, y]] of [[2, 0], [2.4, 0], [2.8, 0], [2.2, 0.4], [2.6, 0.4], [2.4, 0.8]].entries()) b.add(S(x, y, -1.2, 0.36, 0.4, 0.36, TOYS[i + 1], sh('cyl', y ? G : {})));
  b.add(S(-1.4, 0, B + 0.35, 2.4, 0.5, 0.6, C.wood), S(1.2, 0, -11, 0.7, 0.4, 0.9, C.red, sh('round')), S(1.2, 0.4, -11.4, 0.6, 0.7, 0.05, C.metalDark, G));
  for (let i = 0; i < 4; i++) b.add(S(-2.2 + i * 0.5, 0.5, B + 0.2 + i * 0.03, 0.3, 2.3 - i * 0.2, 0.08, [C.wood, C.floorWood, C.sand, C.wood][i], G));
  for (const [x, z] of [[-3.9, -11.1], [-3.15, -11.2], [2.6, -11.2]]) b.add(S(x, 0, z, 0.6, 0.8, 0.6, C.wood, sh('cyl')), S(x, 0.8, z, 0.5, 0.06, 0.5, C.metal, sh('cyl', G)));
  for (const z of [-3, -8]) b.fit(strip(4), -0.5, z, 0, F + H);
  // Upstairs: bathrooms nobody may use, doors that lead nowhere, compost, pots, two gnomes and a barrow.
  const V = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, extra: X = {}): Block => P(x, U + y, z, w, h, d, color, { inside: true, ...extra });
  for (const x of [-3.5, -2.5, -1.5]) b.fit(toilet(), x, B + 0.4, 0, U);
  b.add(V(0.7, 0, B + 0.5, 1.7, 0.55, 0.8, C.trim, sh('round')), V(0.7, 0.5, B + 0.5, 1.4, 0.06, 0.5, K.sky, sh('round', G)));
  [C.red, C.roofTeal, C.yellow].forEach((c, i) => b.add(V(-1.6 + i * 1.5, 0, -6, 0.9, 2.05, 0.08, c), V(-1.3 + i * 1.5, 1, -5.94, 0.08, 0.08, 0.06, K.brass, G)));
  b.fit(shelf(r, 5, 2, TOYS, false, 0.4), L + 0.2, -6.2, 1, U);
  for (let i = 0; i < 4; i++) b.add(V(-3.7, i * 0.25, -1.3 + (i % 2) * 0.1, 0.8, 0.25, 1.1, i % 2 ? K.cocoa : C.hedge, sh('round')));
  for (const [x, z, s] of [[-2.3, -1, 0.5], [-2.2, -1.9, 0.36]]) b.add(V(x, 0, z, s, s * 0.9, s, K.terracotta, sh('cyl')), V(x, s * 0.9, z, s * 0.8, s * 0.7, s * 0.8, K.terracotta, sh('cyl', G)));
  for (const [x, z, c] of [[-0.9, -1, C.red], [-0.3, -1.5, C.blue]]) b.add(V(x, 0, z, 0.26, 0.3, 0.26, c, sh('cyl', G)), V(x, 0.3, z, 0.22, 0.2, 0.22, C.skin1, sh('sphere', G)), V(x, 0.46, z, 0.26, 0.34, 0.26, c === C.red ? C.blue : C.red, sh('cone', G)), V(x, 0.26, z + 0.1, 0.16, 0.14, 0.06, C.trim, sh('sphere', G)));
  b.add(V(1.4, 0.3, -1.5, 0.7, 0.3, 1, C.red, sh('round')), V(1.4, 0, -0.95, 0.1, 0.36, 0.36, C.tyre, sh('sphere', G)), V(1.15, 0, -1.9, 0.05, 0.3, 0.05, C.metalDark, G), V(1.65, 0, -1.9, 0.05, 0.3, 0.05, C.metalDark, G));
  for (const z of [-2.5, -8.5]) b.fit(strip(3.5), -1, z, 0, U + 3);
  // The hammer, and the nail it is about to miss.
  b.add(P(1.6, top, -1.2, 0.36, 3, 0.36, C.wood), P(1.8, top + 3, -1.2, 1.8, 0.7, 0.7, C.metalDark), P(-1.8, top, -1.2, 0.18, 1.7, 0.18, C.metal, sh('cyl')), P(-1.8, top + 1.7, -1.2, 0.55, 0.1, 0.55, C.metal, sh('cyl')));
  b.out([P(0, 0.28, 0, 1, 0.3, 0.55, C.red, sh('round')), P(0.55, 0, 0, 0.36, 0.36, 0.1, C.tyre, sh('sphere', G)), P(-0.4, 0, 0.2, 0.05, 0.28, 0.05, C.metalDark, G), P(-0.4, 0, -0.2, 0.05, 0.28, 0.05, C.metalDark, G), P(0, 0.58, 0, 0.5, 0.3, 0.4, K.cocoa, sh('sphere', G))], 2.2, 0.38);
  return b.roofJunk(r, 1, 3).nook('Garden department', -1, -3.2, U);
}

const guitar = (color: number): Block[] => [P(0, 0, 0.03, 0.46, 0.5, 0.08, color, sh('sphere', G)), P(0, 0.36, 0.03, 0.34, 0.36, 0.08, color, sh('sphere', G)), P(0, 0.6, 0.03, 0.07, 0.75, 0.04, C.woodDark, G), P(0, 1.33, 0.03, 0.13, 0.18, 0.04, K.ink, G)];

/** The pawn shop: glass cases of trinkets, guitars, a drum kit, a suit of armour, a traffic light, a barred loans hatch, and in the back a safe with something from the sky on top. */
function pawnShop(r: Rng): Biz {
  const b = new Biz('Pawn shop', 14.5, 11), { L, R, B } = b;
  const wins: Hole[] = [{ x: -4, w: 4.4, sill: 0.7 }, { x: 4, w: 4.4, sill: 0.7 }];
  b.shell(r, { wall: C.wallBrick, inner: K.butter, floor: C.floorWood, doors: [{ x: 0, w: 1.8 }], wins, awn: C.roofRed, sign: C.yellow, ink: K.ink });
  const H = b.H;
  for (const g of wins) for (let i = 1; i < 8; i++) b.add(P(g.x - g.w / 2 + (g.w * i) / 8, F + 0.7, 0.02, 0.05, 1.55, 0.05, K.ink, G));
  b.fit(counter(9, C.woodDark, C.glass, 1), -1, -6).fit(counter(2.8, C.woodDark, C.glass, 1), 4.6, -3.6, 3).fit(till(1), 2.6, -6).keeper(-1, -7.1);
  for (let i = 0; i < 9; i++) b.add(S(-5 + i * 0.85, 1, -5.95 + (i % 2) * 0.1, 0.14, 0.1, 0.14, [C.yellow, C.teal, C.pink, C.portal][i % 4], sh(i % 2 ? 'sphere' : 'cyl', IL)));
  b.part('x', -8.2, L, R, K.butter, [{ x: 0, w: 2, sill: 1.1, top: 2.1 }, { x: 5.3, w: 1.4 }]).add(S(0, 2.3, -8.1, 1.6, 0.3, 0.06, C.red, IL));
  for (let i = 0; i < 6; i++) b.add(S(-0.85 + i * 0.34, 1.1, -8.2, 0.05, 1, 0.05, C.metalDark, G));
  // Left wall: guitars over a bench of televisions. Right: a clock that is right twice a day, armour, a traffic light.
  [C.tangerine, C.red, C.teal].forEach((c, i) => b.fit(guitar(c), L + 0.02, -1.6 - i * 1.3, 1, F + 1.3));
  b.add(S(L + 0.35, 0, -3, 0.6, 0.8, 3.6, C.wood));
  for (const z of [-1.9, -3.1, -4.2]) b.add(S(L + 0.35, 0.8, z, 0.5, 0.5, 0.7, K.ink, G), S(L + 0.61, 0.86, z, 0.02, 0.38, 0.54, z < -4 ? C.lime : C.portalCore, IL));
  b.add(S(6.6, 0, -7.3, 0.6, 2.1, 0.45, C.woodDark), S(6.6, 1.5, -7.06, 0.4, 0.4, 0.03, K.cream, sh('sphere', G)), S(6.6, 0.6, -7.06, 0.12, 0.6, 0.03, K.brass, IL));
  b.add(S(6.4, 0, -1, 0.4, 0.8, 0.3, C.metal), S(6.4, 0.8, -1, 0.56, 0.6, 0.36, C.metal, sh('round')), S(6.4, 1.4, -1, 0.34, 0.36, 0.34, C.metal, sh('sphere', G)), S(6.4, 1.72, -1, 0.08, 0.3, 0.3, C.red, sh('round', G)));
  b.add(S(-6.5, 0, -7.4, 0.12, 1.2, 0.12, C.metalDark, sh('cyl', G)), S(-6.5, 1.2, -7.4, 0.36, 0.96, 0.3, K.ink));
  [C.red, C.yellow, C.lime].forEach((c, i) => b.add(S(-6.5, 1.86 - i * 0.3, -7.24, 0.22, 0.22, 0.03, c, sh('sphere', IL))));
  // In the windows: a drum kit; tyres and a lamp of lava.
  b.add(S(-5.2, 0, -1.3, 0.75, 0.45, 0.75, C.trim, sh('cyl')), S(-5.2, 0.16, -1.3, 0.77, 0.12, 0.77, C.red, sh('cyl', G)), S(-4.3, 0.55, -1.1, 0.42, 0.18, 0.42, C.red, sh('cyl', G)), S(-4.3, 0, -1.1, 0.05, 0.55, 0.05, C.metal, G), S(-5.9, 1.05, -1, 0.55, 0.02, 0.55, K.brass, sh('cyl', G)), S(-5.9, 0, -1, 0.04, 1.05, 0.04, C.metal, G));
  for (let i = 0; i < 3; i++) b.add(S(2.3, i * 0.25, -1.1, 0.75, 0.25, 0.75, C.tyre, sh('cyl', i ? G : {})));
  b.add(S(3.6, 0, -1, 0.3, 0.5, 0.3, C.metalDark, sh('cyl', G)), S(3.6, 0.5, -1, 0.26, 0.6, 0.26, C.pink, sh('cyl', IL)));
  // Back room: the safe, with a piece of somebody's saucer on it; shelves of things nobody came back for; the desk.
  b.add(S(-5.8, 0, -10.1, 1.2, 1.3, 1, C.metalDark), S(-5.8, 0.5, -9.59, 0.4, 0.4, 0.03, C.metal, sh('sphere', G)), S(-5.8, 1.3, -10.1, 0.9, 0.12, 0.9, C.metal, sh('cyl', G)), S(-5.8, 1.42, -10.1, 0.5, 0.3, 0.5, C.lime, sh('dome', IL)));
  b.fit(shelf(r, 6, 2, GOODS), -1, B + 0.23).fit(desk(1.5), 2.6, -10.1).fit(strip(3), 0, -9.5, 0, F + H);
  for (const x of [-4, 0, 4]) b.fit(strip(2.4), x, -3.4, 0, F + H);
  // The three balls.
  b.add(P(6.3, F + 3.95, 0.6, 0.1, 0.1, 1.2, K.ink, G));
  for (const [x, y] of [[5.85, 3.35], [6.75, 3.35], [6.3, 2.85]]) b.add(P(x, y, 1.1, 0.5, 0.5, 0.5, C.yellow, sh('sphere', GL)), P(x, y + 0.5, 1.1, 0.03, 3.95 + F - y - 0.5, 0.03, K.ink, G));
  return b.roofJunk(r, 2).nook('Pawn shop back room', 4, -9.4);
}

/** The pet shop: a wall of lit tanks, puppies in the window, a parrot on the counter, a cat on its tree, and one tank nobody should tap. A bone on the roof. */
function petShop(r: Rng): Biz {
  const b = new Biz('Pet shop', 8.5, 8), { L, R } = b;
  b.shell(r, { wall: K.sky, inner: K.cream, leaf: C.tangerine, doors: [{ x: 1.8, w: 1.6 }], wins: [{ x: -1.6, w: 4, sill: 0.6 }], awn: C.tangerine, stripe: C.trim, sign: C.tangerine, ink: K.ink });
  const H = b.H, top = b.top;
  // The pen in the window.
  b.add(S(-2, 0, -1.9, 3.3, 0.62, 0.06, C.wood), S(-3.62, 0, -1.1, 0.06, 0.62, 1.6, C.wood), S(-0.38, 0, -1.1, 0.06, 0.62, 1.6, C.wood), S(-2, 0.01, -1.1, 3.1, 0.02, 1.5, C.sand, G));
  for (const [x, z, c] of [[-2.8, -1, C.sand], [-1.3, -1.3, C.trim]]) b.add(S(x, 0.1, z, 0.5, 0.3, 0.3, c, sh('round', G)), S(x + 0.28, 0.3, z, 0.26, 0.26, 0.26, c, sh('sphere', G)), S(x + 0.3, 0.5, z + 0.1, 0.08, 0.14, 0.08, K.cocoa, G), S(x + 0.3, 0.5, z - 0.1, 0.08, 0.14, 0.08, K.cocoa, G), S(x - 0.28, 0.3, z, 0.06, 0.2, 0.06, c, G));
  b.add(S(-2, 0.02, -0.7, 0.22, 0.22, 0.22, C.red, sh('sphere', G)), S(-0.8, 0.02, -0.7, 0.3, 0.08, 0.3, C.metal, sh('cyl', G)));
  // Tanks down the left wall, feed and toys down the right.
  b.add(S(L + 0.25, 0, -5, 0.5, 2, 4.6, K.ink));
  for (let i = 0; i < 4; i++) for (const y of [0.25, 1.15]) b.add(S(L + 0.51, y, -3.3 - i * 1.13, 0.02, 0.7, 0.95, K.sky, IL), S(L + 0.53, y + 0.2 + (i % 2) * 0.2, -3.1 - i * 1.13, 0.02, 0.1, 0.2, [C.tangerine, C.yellow, C.pink, C.lime][i], G), S(L + 0.53, y + 0.45 - (i % 2) * 0.2, -3.5 - i * 1.13, 0.02, 0.08, 0.16, [C.red, C.trim, C.tangerine, C.violet][i], G));
  b.fit(shelf(r, 3.6, 2, TOYS, false, 0.4), R - 0.2, -3.6, 3).fit(counter(4.4, C.tangerine, C.wood), 1.8, -6.2).fit(till(), 0.4, -6.2).keeper(1.8, -7.1);
  // The parrot, the terrariums (one of them holds a slug from somewhere else), the cat on its tree.
  b.add(S(3.4, 1.05, -6.2, 0.05, 0.7, 0.05, C.wood, G), S(3.4, 1.72, -6.2, 0.5, 0.05, 0.05, C.wood, G), S(3.4, 1.77, -6.2, 0.2, 0.36, 0.2, C.lime, sh('sphere', G)), S(3.4, 2.08, -6.16, 0.17, 0.17, 0.17, C.red, sh('sphere', G)), S(3.4, 2.1, -6.05, 0.06, 0.1, 0.08, C.yellow, sh('cone', G)));
  b.fit(table(1.8, 0.8, C.wood, 0.8), 0.7, -3.4).add(S(0.25, 0.8, -3.4, 0.7, 0.45, 0.5, K.sky, G), S(0.25, 0.8, -3.4, 0.72, 0.1, 0.52, C.sand, G), S(1.15, 0.8, -3.4, 0.7, 0.45, 0.5, K.sky, G), S(1.15, 0.9, -3.4, 0.4, 0.16, 0.2, C.lime, sh('sphere', IL)), S(1.15, 0.8, -3.4, 0.72, 0.1, 0.52, C.grassDark, G));
  b.add(S(-1.5, 0, -7.2, 0.6, 0.5, 0.6, K.carpet), S(-1.5, 0.5, -7.2, 0.16, 1.1, 0.16, C.sand, sh('cyl', G)), S(-1.5, 1.6, -7.2, 0.7, 0.08, 0.6, K.carpet), S(-1.5, 1.68, -7.2, 0.5, 0.22, 0.3, C.tangerine, sh('round', G)), S(-1.22, 1.78, -7.2, 0.22, 0.22, 0.22, C.tangerine, sh('sphere', G)));
  b.fit(sack(C.sand, 1.1), 3.5, -1).fit(sack(K.crust), 3.4, -1.7).fit(strip(3), 0, -3.5, 0, F + H);
  // The bone.
  b.add(P(0, top + 1.3, -0.9, 3.2, 0.7, 0.7, K.cream, sh('round')), P(-1.1, top, -0.9, 0.2, 1.4, 0.2, C.metalDark), P(1.1, top, -0.9, 0.2, 1.4, 0.2, C.metalDark));
  for (const sx of [-1, 1]) for (const sy of [0, 1]) b.add(P(sx * 1.7, top + 1 + sy * 0.6, -0.9, 0.95, 0.95, 0.8, K.cream, sh('sphere')));
  return b.roofJunk(r, 1, 3).nook('Fish tanks', -2, -4.5);
}

/** The greengrocer: an open front, stands of fruit and roots down both walls, melons in a pyramid, and a crate of something that glows. An apple on the roof. */
function greengrocer(r: Rng): Biz {
  const b = new Biz('Greengrocer', 8.5, 8), { R, B } = b;
  b.shell(r, { wall: K.peach, inner: K.cream, floor: C.floorWood, doors: [{ x: 0, w: 4.4, top: 2.7, open: true }], awn: C.hedge, stripe: K.cream, sign: C.hedge });
  const H = b.H, top = b.top;
  const heap = (x: number, y: number, z: number, color: number, s = 0.26, n = 4): Block[] => Array.from({ length: n }, (_, i) => S(x + ((i % 2) - 0.5) * s, y + (i > 1 ? s * 0.5 : 0), z + (i === 1 || i === 2 ? s * 0.5 : -s * 0.4), s, s, s, color, sh('sphere', G)));
  const FRUIT = [C.tangerine, C.red, C.lime, C.yellow, C.violet, C.leafAlt, C.red, C.tangerine];
  for (const s of [-1, 1]) {
    const x = s * (R - 0.45);
    b.add(S(x, 0, -3.4, 0.9, 0.5, 5.6, C.wood), S(x + s * 0.22, 0.5, -3.4, 0.45, 0.45, 5.6, C.wood));
    for (let i = 0; i < 6; i++) b.add(...heap(x - s * 0.2, 0.5, -0.9 - i * 0.95, FRUIT[i + (s > 0 ? 2 : 0)]), ...heap(x + s * 0.22, 0.95, -1.2 - i * 0.95, FRUIT[(i + 4) % 8], 0.22, 3));
  }
  // Carrots point up out of their crate; cabbages; pumpkins; a pyramid of melons; bananas on a rail.
  b.fit(crate(0.8), -1.2, -3.2).fit(crate(0.8), 1.2, -3.4).fit(table(1.3, 1.3, C.wood, 0.7, true), 0, -5);
  for (let i = 0; i < 5; i++) b.add(S(-1.45 + (i % 3) * 0.25, 0.64, -3.35 + (i % 2) * 0.3, 0.14, 0.4, 0.14, C.tangerine, sh('cone', G)), S(-1.45 + (i % 3) * 0.25, 0.6, -3.35 + (i % 2) * 0.3, 0.2, 0.1, 0.2, C.leaf, sh('sphere', G)));
  b.add(...heap(1.2, 0.64, -3.4, C.leafAlt, 0.36), ...heap(0, 0.7, -5, C.grassDark, 0.46), S(0, 1.1, -5, 0.44, 0.44, 0.44, C.grassDark, sh('sphere', G)));
  for (let i = 0; i < 5; i++) b.add(S(-1.2 + i * 0.6, 2.05, -1.2, 0.36, 0.26, 0.14, C.yellow, sh('round', G)));
  b.add(S(0, 2.34, -1.2, 3.4, 0.04, 0.04, C.metalDark, G), S(-2.9, 0, -6.9, 0.7, 0.56, 0.7, C.wood), ...heap(-2.9, 0.56, -6.9, C.portal, 0.26).map((k) => ((k.glow = true), k)));
  b.fit(counter(3.4, C.hedge, C.wood), 2, -6.4).fit(till(), 3, -6.4).keeper(2, -7.2).fit(menu(r, 2, 0.9), 1.6, B + 0.02, 0, F + 1.7).fit(sack(C.sand), -1.6, -7.1).fit(sack(K.crust, 1.1), -0.9, -7.2);
  b.add(S(0.9, 1.05, -6.4, 0.4, 0.04, 0.3, C.metal, G), S(0.9, 1.09, -6.4, 0.05, 0.3, 0.05, C.metal, G), S(0.9, 1.39, -6.4, 0.5, 0.03, 0.03, C.metal, G)).fit(strip(3), 0, -4, 0, F + H);
  // Out on the pavement, and the apple with its pear.
  for (const s of [-1, 1]) b.out([P(0, 0, 0, 1.5, 0.55, 0.5, C.wood), ...[0, 1, 2].map((i) => P(-0.5 + i * 0.5, 0.55, 0, 0.36, 0.3, 0.36, [C.red, C.tangerine, C.lime][(i + (s > 0 ? 1 : 0)) % 3], sh('sphere', G)))], s * 3.15, 0.36);
  b.add(P(-1, top + 0.9, -1.1, 2.4, 2.3, 2.4, C.red, sh('sphere')), P(-1, top + 3.1, -1.1, 0.12, 0.5, 0.12, C.woodDark, sh('cyl', G)), P(-0.6, top + 3.3, -1.1, 0.8, 0.2, 0.4, C.leaf, sh('sphere', G)), P(-1, top, -1.1, 0.5, 1, 0.5, C.metalDark, sh('cyl')));
  b.add(P(1.7, top + 0.3, -1, 1.4, 1.4, 1.4, C.lime, sh('sphere')), P(1.7, top + 1.2, -1, 0.9, 1, 0.9, C.lime, sh('sphere')), P(1.7, top + 2.1, -1, 0.08, 0.3, 0.08, C.woodDark, sh('cyl', G)));
  return b.roofJunk(r, 1, 3.2);
}

/** The fortune teller: drapes, a crystal ball that shows somewhere green, cards on the table; and behind the beads a break room with a microwave. */
function fortuneTeller(r: Rng): Biz {
  const b = new Biz('Fortune teller', 6, 8), { L, R, B } = b;
  b.shell(r, { wall: K.plum, inner: C.roof, floor: K.carpet, leaf: C.yellow, doors: [{ x: -1.2, w: 1.5 }], wins: [{ x: 1.3, w: 2, sill: 0.8 }], parapet: 1.5, crown: 'arch' });
  const H = b.H, top = b.top;
  b.fit(table(1.1, 1.1, C.violet, 0.75, true), 0.7, -2.8).fit(chair(C.roofRed, C.woodDark), 0.7, -1.9, 2).keeper(0.7, -3.8);
  b.add(S(0.7, 0.75, -2.8, 0.3, 0.12, 0.3, C.woodDark, sh('cyl', G)), S(0.7, 0.85, -2.8, 0.42, 0.42, 0.42, C.portal, sh('sphere', IL)), S(0.3, 0.76, -2.5, 0.14, 0.01, 0.2, K.cream, G), S(1.1, 0.76, -2.6, 0.14, 0.01, 0.2, K.cream, G), S(1, 0.76, -3.1, 0.2, 0.01, 0.14, C.pink, G), S(0.7, 0.01, -2.8, 3, 0.02, 3, C.violet, sh('cyl', G)));
  for (const [x, z, y] of [[-0.8, -1.2, 0.5], [1.9, -1.6, 0.8], [0.2, -3.9, 0.6], [-1.7, -3, 0.9], [2, -3.6, 0.5]]) b.add(S(x, H - y - 0.16, z, 0.16, 0.16, 0.16, C.yellow, sh('sphere', IL)), S(x, H - y, z, 0.02, y, 0.02, K.ink, G));
  for (const z of [-1.3, -3.4]) b.add(S(R - 0.08, 0.2, z, 0.14, H - 0.3, 1.5, C.violet, sh('round', G)), S(L + 0.08, 0.2, z - 0.4, 0.14, H - 0.3, 1.3, C.pink, sh('round', G)));
  b.fit(shelf(r, 1.5, 1.9, [C.lime, C.pink, C.teal, C.portal], false, 0.35, C.woodDark, 0.4), L + 0.18, -3.2, 1).fit(seat(1.4, C.woodDark), 2.2, -0.65, 2);
  // The hand in the window.
  b.add(S(1.3, 1.1, -0.14, 0.5, 0.56, 0.05, C.pink, sh('round', IL)), S(0.96, 1.2, -0.14, 0.12, 0.3, 0.05, C.pink, IL));
  for (let i = 0; i < 4; i++) b.add(S(1.12 + i * 0.13, 1.66, -0.14, 0.1, 0.34 + (i === 1 || i === 2 ? 0.08 : 0), 0.05, C.pink, IL));
  // Beads, and what is behind them.
  b.part('x', -4.7, L, R, C.roof, [{ x: 0, w: 1.4 }]);
  for (let i = 0; i < 7; i++) b.add(S(-0.6 + i * 0.2, 0.4 + (i % 2) * 0.15, -4.7, 0.05, 2.05 - (i % 2) * 0.15, 0.05, [C.yellow, C.teal, C.pink][i % 3], G));
  b.fit(desk(1.4, C.wallGrey, C.portalCore), -1.6, -7.2).add(S(1.9, 0, -7.2, 1, 0.9, 0.6, C.wallGrey), S(1.9, 0.9, -7.2, 0.6, 0.36, 0.42, C.trim), S(1.8, 0.96, -6.98, 0.32, 0.24, 0.02, C.lamp, IL), S(2.3, 0.9, -7.1, 0.1, 0.12, 0.1, C.red, sh('cyl', G)));
  b.add(S(-1.6, 0, -6.4, 0.5, 0.45, 0.5, K.ink, sh('cyl')), S(-1.6, 0.45, -6.2, 0.46, 0.5, 0.08, K.ink, G), S(0.4, 1.5, B + 0.03, 0.6, 0.7, 0.03, K.paper, G), S(0.4, 2, B + 0.04, 0.6, 0.2, 0.03, C.red, G), S(2.4, 0.3, -5.2, 0.5, 1.5, 0.3, C.violet, sh('round', G)), S(2.4, 0, -5.2, 0.05, 1.9, 0.05, C.woodDark, G));
  b.fit(strip(1.2), 0, -6.2, 0, F + H);
  // Outside: a moon, an eye, a scatter of stars.
  b.add(P(-1.4, top + 0.25, 0.08, 1.2, 1.2, 0.12, C.yellow, sh('sphere', GL)), P(-1.1, top + 0.4, 0.12, 0.95, 0.95, 0.14, K.plum, sh('sphere', G)));
  b.add(P(1, top + 0.2, 0.08, 2.2, 1.2, 0.12, C.trim, sh('sphere', G)), P(1, top + 0.4, 0.13, 0.8, 0.8, 0.1, C.teal, sh('sphere', GL)), P(1, top + 0.6, 0.17, 0.36, 0.4, 0.08, K.ink, sh('sphere', G)));
  for (const [x, y] of [[-2.4, 3.1], [-0.3, 3.3], [2.5, 3], [-2.2, 4.9], [0, 5.3], [2.3, 4.9]]) b.add(P(x, y, 0.04, 0.16, 0.16, 0.06, C.yellow, GL));
  b.out([P(0, 0, 0, 0.1, 2.2, 0.1, K.ink, sh('cyl', G)), P(0.25, 1.75, 0, 0.3, 0.4, 0.3, C.pink, sh('sphere', GL)), P(0.12, 2.15, 0, 0.3, 0.05, 0.05, K.ink, G)], -2.5, 0.3);
  return b.nook('Break room', 0, -6);
}

/** Like S, for a floor above: a fitting block standing y above the level U. */
const lift = (U: number) => (x: number, y: number, z: number, w: number, h: number, d: number, color: number, extra: X = {}): Block => P(x, U + y, z, w, h, d, color, { inside: true, ...extra });

// --- Main Street, west side -------------------------------------------------

/** The bank: a portico and a dome, a double-height hall with a teller line, a vault whose round door stands open, and the manager's mezzanine over both. */
function bank(r: Rng): Biz {
  const b = new Biz('Bank', 17, 14), { L, R, B } = b, zs = -2, ze = zs - reach(3.55);
  b.shell(r, { wall: C.stone, inner: K.plaster, leaf: K.brass, up: 3, holes: [[L, R, ze, 0]], doors: [{ x: 0, w: 2.4, top: 2.7 }], wins: [{ x: -5.2, w: 2.4, sill: 0.8, top: 2.9 }, { x: 5.2, w: 2.4, sill: 0.8, top: 2.9 }], upWins: [{ x: -5.2, w: 2.4 }, { x: 0, w: 2.4 }, { x: 5.2, w: 2.4 }], parapet: 0.6 });
  const H = b.H, U = b.up, top = b.top, V = lift(U);
  // Portico: a platform one step up, four columns, a pediment with a coin in it. The dome sits over the hall.
  b.add(P(0, 0, 1.7, 12.6, F, 3.4, C.stone), P(0, F + 5.7, 1.75, 12.6, 0.6, 3.5, C.trim), P(0, F + 6.3, 1.75, 12.6, 2, 3.5, C.stone, sh('prismZ')), P(0, F + 6.65, 3.52, 1.3, 1.3, 0.1, K.brass, sh('sphere', GL)));
  for (const x of [-5.4, -2, 2, 5.4]) b.add(P(x, F, 2.9, 0.7, 5.7, 0.7, C.trim, sh('cyl')), P(x, F, 2.9, 0.95, 0.3, 0.95, C.stone), P(x, F + 5.4, 2.9, 0.95, 0.3, 0.95, C.stone, G));
  b.add(P(0, top, -7, 5.6, 0.5, 5.6, C.trim, sh('cyl')), P(0, top + 0.5, -7, 5, 2.4, 5, C.roofTeal, sh('dome')), P(0, top + 2.9, -7, 0.3, 0.8, 0.3, K.brass, sh('cyl', G)));
  // The hall: a carpet up the middle, ropes to queue between, a desk to ask for a loan at, a cash machine, a chandelier.
  b.add(S(0, 0.02, -4, 2.4, 0.012, 7.4, K.velvet, G));
  for (const x of [-1.3, 1.3]) { for (const z of [-4.4, -6.6]) b.add(S(x, 0, z, 0.1, 0.95, 0.1, K.brass, sh('cyl', G))); b.add(S(x, 0.8, -5.5, 0.04, 0.06, 2.2, K.velvet, G)); }
  b.fit(desk(1.6, C.woodDark), -5.6, -5, 3).fit(chair(K.velvet, C.woodDark), -6.6, -5, 1).fit(chair(K.velvet, C.woodDark), -4.5, -4.6, 3).fit(chair(K.velvet, C.woodDark), -4.5, -5.5, 3);
  b.fit(sofa(2.2, K.velvet), L + 0.45, -1.8, 1).fit(plant(1.1), L + 0.5, -3.6).fit(plant(1.1), 5.6, -1).fit(table(2, 0.7, C.woodDark, 1.05), -3, -2.2);
  b.add(S(3, 0, -0.55, 0.9, 1.8, 0.6, K.navy), S(3, 1.05, -0.86, 0.5, 0.4, 0.02, C.portal, IL), S(3, 0.85, -0.87, 0.3, 0.05, 0.04, K.steel, G)).fit(pendant(K.brass, 1.6, 1.6), 0, -3.6, 0, U + 3);
  // The teller line under the mezzanine, with a brass rail over the counter and filing behind.
  b.fit(counter(7.4, C.woodDark, C.stone, 1.1), 2.9, -8.2).add(S(2.9, 2.2, -7.95, 7.4, 0.06, 0.06, K.brass, G));
  for (let i = 0; i < 4; i++) b.add(S(-0.8 + i * 2.467, 1.1, -7.95, 0.06, 1.1, 0.06, K.brass, G));
  for (const x of [0.4, 2.9, 5.3]) b.fit(till(1.1), x, -8.3).keeper(x, -9.2).add(S(x, 1.3, -7.96, 1.5, 0.8, 0.03, C.glass, G));
  for (const x of [1.2, 2.9, 4.6]) b.fit(drawers(1.2, 1.5, C.metal, 4), x, B + 0.27);
  b.add(S(-1.7, 0, -13.2, 0.42, 0.36, 0.42, C.yellow, sh('cyl')), S(-1.6, 0.3, -13.2, 0.05, 1.3, 0.05, C.wood, G)).fit(strip(5), 3, -10.6, 0, F + H);
  // The vault: thick walls, the door swung back against the hall, deposit boxes, gold, sacks, a trolley of notes.
  b.part('x', -9.6, L, -2.4, C.metalDark, [{ x: -5.6, w: 1.7, top: 2.3 }], H, F, 0.4).part('z', -2.6, B, -9.4, C.metalDark, [], H, F, 0.4);
  b.add(S(-6.72, 0.05, -8.2, 0.3, 2.3, 2.3, K.steel, sh('sphere')), S(-6.54, 0.9, -8.2, 0.1, 0.6, 0.6, K.brass, sh('sphere', G)), S(-6.52, 1.17, -8.2, 0.06, 0.06, 1.3, K.brass, G), S(-6.52, 0.55, -8.2, 0.06, 1.3, 0.06, K.brass, G), S(-5.6, 2.3, -9.38, 2.1, 0.25, 0.06, K.steel, G));
  b.fit(drawers(3.2, 2.2, K.steel, 6), L + 0.26, -11.8, 1).add(S(L + 0.56, 1, -11, 0.1, 0.2, 0.3, C.portal, IL));
  for (let i = 0; i < 3; i++) b.add(S(-4.3, i * 0.18, -13.2, 1.3 - i * 0.4, 0.18, 0.7 - i * 0.15, K.cheese, i ? GL : { glow: true }));
  b.fit(sack(K.manila, 1.2), -3.4, -11.2).fit(sack(K.manila), -3.5, -12.2).add(S(-5.9, 0, -13.1, 1, 0.7, 0.6, C.metal), S(-5.9, 0.7, -13.1, 0.8, 0.16, 0.4, K.felt, G)).fit(strip(2, K.sky), -5.5, -11.8, 0, F + H);
  // Stairs up the right wall to the mezzanine: the manager's desk, a sofa for bad news, a safe of his own, a globe.
  b.add(...flight(R - 0.65, zs, 0, -1, F, U, 1.3, C.stone), V((L + R - 1.4) / 2, 0, ze - 0.05, R - 1.4 - L, 1, 0.08, C.glass));
  b.fit(desk(1.8, C.woodDark), 2.5, -12.2, 0, U).fit(chair(K.velvet, C.woodDark), 2.5, -11.3, 2, U).fit(chair(K.velvet, C.woodDark), 2.5, -13.1, 0, U).fit(sofa(2.2, K.velvet), -4, B + 0.55, 0, U);
  b.add(V(-7.4, 0, -12.9, 0.9, 1.1, 0.8, C.metalDark), V(-7.4, 0.45, -12.49, 0.3, 0.3, 0.03, C.metal, sh('sphere', G)), V(0, 0.01, -10.5, 5, 0.012, 3.4, K.carpet, G), V(-1.2, 0, -12.9, 0.3, 0.9, 0.3, C.woodDark, sh('cyl')), V(-1.2, 0.9, -12.9, 0.55, 0.55, 0.55, C.teal, sh('sphere', G)));
  b.fit(shelf(r, 3, 2, BOOKS, false, 0.4, C.woodDark), 5.6, B + 0.21, 0, U).fit(plant(1), -7.5, -8).fit(strip(4), -4, -10.5, 0, U + 3).fit(strip(4), 4, -10.5, 0, U + 3);
  return b.nook('Bank vault', -5, -11.6).nook('Manager\'s mezzanine', 0, -10.2, U);
}

/** The arcade: rows of glowing cabinets, air hockey, a dance machine, two claw machines in the window and a prize counter. A joystick on the roof. */
function arcade(r: Rng): Biz {
  const b = new Biz('Arcade', 16, 14), { L, R, B } = b;
  b.shell(r, { wall: K.night, inner: K.plum, floor: K.navy, leaf: C.pink, H: 3.6, doors: [{ x: -0.5, w: 2.2 }], wins: [{ x: -5, w: 3.6, sill: 0.7 }, { x: 4.6, w: 4.2, sill: 0.7 }], awn: C.violet, stripe: C.pink, sign: K.ink, ink: C.portal, parapet: 1.1 });
  const H = b.H, top = b.top, SCR = [C.portal, C.pink, C.yellow, C.teal, C.tangerine, C.portalCore], BODY = [C.violet, C.red, C.blue, C.teal, C.tangerine, K.ink];
  b.checker(L, R, B, -T, K.plum, 1.9);
  for (let i = 0; i < 8; i++) b.fit(cabinet(BODY[i % 6], SCR[(i * 5) % 6]), L + 0.4, -2.6 - i * 1.3, 1);
  for (let i = 0; i < 5; i++) b.fit(cabinet(BODY[(i + 2) % 6], SCR[(i + 1) % 6]), -2.9, -4.4 - i * 1.3, 3).fit(cabinet(BODY[(i + 4) % 6], SCR[(i + 3) % 6]), -2.14, -4.4 - i * 1.3, 1);
  for (let i = 0; i < 4; i++) b.fit(cabinet(BODY[(i + 1) % 6], SCR[(i + 2) % 6]), R - 0.4, -4.2 - i * 1.3, 3);
  // Air hockey, the dance machine, the claw machines, the change machine.
  b.add(S(2.2, 0, -5.4, 1.3, 0.8, 2.4, C.trim), S(2.2, 0.8, -5.4, 1.15, 0.02, 2.25, K.sky, IL), S(2.2, 0.82, -5.4, 1.15, 0.02, 0.04, C.red, G), S(2.4, 0.82, -4.9, 0.18, 0.05, 0.18, C.red, sh('cyl', G)), S(2, 0.82, -6.2, 0.22, 0.08, 0.22, C.blue, sh('cyl', G)));
  b.add(S(0.6, 0, -12.5, 2.2, 0.2, 1.6, K.ink), S(0.6, 0, -13.4, 2.2, 2.4, 0.5, C.violet), S(0.6, 1.2, -13.14, 1.7, 1, 0.02, C.pink, IL), S(-0.4, 0, -12.5, 0.08, 1.1, 0.08, C.metal, G), S(1.6, 0, -12.5, 0.08, 1.1, 0.08, C.metal, G));
  for (const [i, [x, z]] of [[0.1, -12.2], [1.1, -12.2], [0.1, -12.9], [1.1, -12.9]].entries()) b.add(S(x, 0.2, z, 0.6, 0.02, 0.5, SCR[i], IL));
  for (const [i, x] of [5.4, 6.8].entries()) {
    b.add(S(x, 0, -1.3, 1, 2.1, 1, K.sky, { glow: true }), S(x, 0, -1.3, 1.04, 0.9, 1.04, [C.pink, C.teal][i], G), S(x, 1.9, -1.3, 1.04, 0.24, 1.04, [C.pink, C.teal][i], G), S(x, 1.5, -1.3, 0.06, 0.4, 0.06, C.metal, G));
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) b.add(S(x - 0.3 + k * 0.3, 0.9, -1.3 + s * 0.52, 0.28, 0.28, 0.03, TOYS[(k + i * 3 + (s > 0 ? 1 : 0)) % 8], sh('sphere', G)));
  }
  b.add(S(R - 0.3, 0, -2.7, 0.5, 1.6, 0.7, C.yellow), S(R - 0.56, 1, -2.7, 0.02, 0.3, 0.4, C.portal, IL));
  // The prize counter: tickets in, a giant plush out, if you live long enough.
  b.fit(counter(4, C.violet, C.pink), 4.9, -11.5).fit(till(), 6.2, -11.5).keeper(4.9, -12.5).fit(shelf(r, 4.6, 2.2, TOYS, false, 0.4, K.ink, 0.5), 5.2, B + 0.22);
  b.add(S(3.6, 1.05, -11.5, 0.6, 0.7, 0.5, C.lime, sh('sphere', G)), S(3.6, 1.65, -11.5, 0.44, 0.44, 0.44, C.lime, sh('sphere', G)), S(3.6, 1.85, -11.3, 0.24, 0.12, 0.05, K.ink, sh('sphere', G)));
  for (const [x, c] of [[-5, C.pink], [0.5, C.teal], [5.2, C.pink]]) b.add(S(x, H - 0.12, -7, 0.1, 0.08, 11, c, IL));
  // The joystick and its two buttons.
  b.add(P(-3.5, top, -2.3, 3.4, 0.7, 2.4, K.ink, sh('round')), P(-4.4, top + 0.7, -2.3, 0.3, 1.9, 0.3, C.metal, sh('cyl')), P(-4.4, top + 2.4, -2.3, 1.3, 1.3, 1.3, C.red, sh('sphere')), P(-3, top + 0.7, -1.9, 0.7, 0.25, 0.7, C.yellow, sh('cyl', GL)), P(-2.3, top + 0.7, -2.7, 0.7, 0.25, 0.7, C.portal, sh('cyl', GL)));
  for (const [x, y] of [[2, 0.5], [3.4, 1.5], [5, 0.7], [6.4, 1.7], [0.6, 1.6]]) b.add(P(x, top + y, 0.06, 0.3, 0.3, 0.08, [C.pink, C.yellow, C.portal][Math.round(x) % 3], sh('sphere', GL)));
  return b.roofJunk(r, 1, 5).nook('Prize counter', 4.9, -10.3).nook('Claw machines', 6.1, -2.8);
}

/** The cinema: a lobby with a snack bar behind a ticket booth and a marquee, and behind it a raked auditorium, seven rows climbing to the projection booth, with the screen lit. */
function cinema(r: Rng): Biz {
  const b = new Biz('Cinema', 20, 7.25), { L, R, B } = b, AW = 16.5, zb = -24.25, AH = 6.6, ay = F + AH;
  b.shell(r, { wall: K.cream, inner: K.velvet, floor: K.carpet, leaf: K.brass, H: 3.8, doors: [{ x: -3.4, w: 2.2 }, { x: 3.4, w: 2.2 }], wins: [{ x: -7.6, w: 2.8, sill: 0.7 }, { x: 7.6, w: 2.8, sill: 0.7 }], back: [{ x: -6.9, w: 1.6 }, { x: 6.9, w: 1.6 }], parapet: 0.5 });
  const H = b.H, top = b.top;
  // The auditorium shell.
  b.add(P(0, 0, -15.75, AW, F, 17, C.concrete), P(0, F, -15.75, AW - 2 * T, 0.02, 17 - T, K.night, IG), P(0, top, -7.25 + T / 2, AW, ay + 0.25 - top, T, K.plum));
  b.add(...wall('z', -AW / 2 + T / 2, zb, -7.25, F, AH, T, K.plum), ...wall('z', AW / 2 - T / 2, zb, -7.25, F, AH, T, K.plum), ...wall('x', zb + T / 2, -AW / 2 + T, AW / 2 - T, F, AH, T, K.plum));
  b.add(P(0, ay, -15.75, AW + 0.2, 0.25, 17.2, C.trim), P(0, ay + 0.25, -15.75, AW - 0.7, 0.03, 16.3, C.asphalt, G), ...roofKit(r, 12, 12, ay + 0.25).map((k) => ((k.z -= 16), k)));
  // Screen, curtains, a low stage; on the screen, a saucer over a hill.
  b.add(S(0, 0, -7.27, AW - 2 * T, AH, 0.02, K.night, G), S(0, 1.5, -7.3, 11, 4.4, 0.04, C.portalCore, IL), S(0, 5.9, -7.4, 13.2, 0.5, 0.2, K.velvet, G), S(0, 0, -8.1, 11.6, 0.4, 1.5, C.woodDark));
  for (const s of [-1, 1]) b.add(S(s * 6.1, 0.4, -7.36, 0.9, 5.5, 0.16, K.velvet, sh('round')));
  b.add(S(-1.5, 3.9, -7.33, 2.6, 0.5, 0.02, K.slate, sh('sphere', G)), S(-1.5, 4.2, -7.33, 1.1, 0.6, 0.02, K.slate, sh('dome', G)), S(2, 1.5, -7.33, 7, 1.3, 0.02, C.leafAlt, sh('dome', G)), S(3.6, 4.6, -7.33, 0.5, 0.5, 0.02, K.butter, sh('sphere', G)));
  // Seven tiers, four blocks of seats on each, aisles down both walls with lights at the steps.
  for (let k = 0; k < 7; k++) {
    const zf = -10.9 - 1.6 * k, y = 0.3 * (k + 1);
    b.add(S(0, y - 0.3, (zf + zb + T) / 2, AW - 2 * T, 0.3, zf - zb - T, k % 2 ? K.carpet : K.plum));
    for (const x of [-4.2, -1.4, 1.4, 4.2]) b.add(S(x, y, zf - 1.05, 2.6, 0.45, 0.5, K.velvet, sh('round')), S(x, y + 0.3, zf - 1.4, 2.6, 0.75, 0.16, K.velvet, sh('round')));
    for (const s of [-1, 1]) b.add(S(s * 6.8, y - 0.22, zf + 0.012, 0.5, 0.08, 0.02, K.amber, IL));
  }
  b.add(S(0, 2.1, zb + T + 0.6, 3.2, 2.4, 1.2, K.night), S(0, 3.3, zb + T + 1.21, 0.9, 0.4, 0.02, C.lamp, IL), S(0, 3.4, zb + T + 1.3, 0.3, 0.2, 0.2, C.metal, G));
  for (const s of [-1, 1]) for (const z of [-11, -15.5, -20]) b.add(S(s * 7.9, 3.4, z, 0.1, 0.5, 0.3, K.amber, sh('round', IL)));
  // The lobby: snack bar with popcorn and a soda fountain, menus, posters, benches, two cabinets and a bucket of popcorn taller than a child.
  b.checker(L, R, B, -T, K.velvet, 1.7);
  b.fit(counter(6, C.red, K.cream), 0, -4.9).fit(till(), -1.2, -4.9).fit(till(), 1.2, -4.9).keeper(0, -5.9);
  b.add(S(-2.4, 1.05, -4.9, 0.7, 0.8, 0.6, K.sky, IL), S(-2.4, 1.05, -4.9, 0.5, 0.4, 0.4, K.cheese, sh('sphere', G)), S(-2.4, 1.85, -4.9, 0.8, 0.14, 0.7, C.red, G), S(2.4, 1.05, -4.9, 0.7, 0.6, 0.5, C.metal, G));
  for (let i = 0; i < 3; i++) b.add(S(2.2 + i * 0.2, 1.3, -4.64, 0.1, 0.22, 0.03, [C.red, C.tangerine, C.lime][i], IL));
  for (let i = 0; i < 6; i++) b.add(S(-1.5 + i * 0.6, 0.35, -4.53, 0.4, 0.3, 0.03, TOYS[i], G));
  for (const s of [-1, 1]) b.fit(menu(r, 2.2, 0.8), s * 1.5, B + 0.02, 0, F + 2.5).fit(picture(1.2, 1.8, s > 0 ? C.teal : C.tangerine, K.brass, true), s * 4.6, B + 0.02, 0, F + 0.9).fit(seat(2.2, K.velvet), s * 7.6, -0.75, 2);
  b.fit(cabinet(C.violet), R - 0.4, -3.4, 3).fit(cabinet(C.teal, C.pink), L + 0.4, -3.4, 1);
  b.add(S(5.2, 0, -2.6, 0.75, 1.05, 0.75, C.red, sh('cyl')), S(5.2, 0.5, -2.6, 0.78, 0.14, 0.78, C.trim, sh('cyl', G)), S(5.2, 1, -2.6, 0.9, 0.6, 0.9, K.cheese, sh('sphere', G)));
  for (const x of [-6, -2, 2, 6]) b.fit(pendant(K.amber, 0.8, 0.5), x, -2.8, 0, F + H);
  // Out front: the ticket booth, the marquee with its bulbs, a blade sign with a star on top, two posters.
  b.add(P(0, 0, 1.15, 1.9, 2.6, 1.5, C.red, sh('round')), P(0, 1.1, 1.91, 1.2, 0.9, 0.02, C.lamp, GL), P(0, 2.6, 1.15, 2.2, 0.2, 1.8, K.brass, G));
  b.add(P(0, F + 3.05, 1.5, 15, 0.9, 3, C.trim), ...letters(r, 0, F + 3.3, 3.02, 11, K.ink, 0.36), P(0, F + 3.95, 0.5, 1.3, 5.2, 0.5, C.red), P(0, F + 9.1, 0.5, 1.5, 1.5, 0.5, C.yellow, sh('sphere', GL)));
  for (let i = 0; i < 16; i++) b.add(P(-7.13 + i * 0.95, F + 2.97, 2.9, 0.16, 0.16, 0.16, C.lamp, sh('sphere', GL)));
  for (let i = 0; i < 6; i++) b.add(P(0, F + 4.4 + i * 0.75, 0.77, 0.4, 0.4, 0.06, C.lamp, sh('sphere', GL)));
  for (const s of [-1, 1]) b.add(...at(picture(1.1, 1.7, s > 0 ? C.violet : C.lime, K.brass, true), s * 5.35, 0, 0, F + 0.8));
  return b.nook('Cinema screen', 0, -9.9).nook('Back row', 6.9, -22.4, F + 2.1);
}

/** The clinic: a waiting room with old magazines, reception, an examination room with a couch and a skeleton, and the doctor's office with a lit X-ray. */
function clinic(r: Rng): Biz {
  const b = new Biz('Clinic', 11, 11), { L, R, B } = b;
  b.shell(r, { wall: C.trim, inner: K.mint, leaf: C.teal, doors: [{ x: 2.2, w: 1.8 }], wins: [{ x: -2.4, w: 3.6, sill: 0.8 }, { x: 4.5, w: 1.1, sill: 0.8 }], awn: C.teal, sign: C.trim, ink: C.teal, crown: 'step' });
  const H = b.H, top = b.top;
  for (let i = 0; i < 4; i++) b.fit(chair(K.sky), L + 0.35, -1.2 - i * 0.8, 1);
  b.fit(seat(2.6, K.sky), -2.4, -0.7, 2).fit(table(0.9, 0.9, C.wood, 0.45, true), -2.6, -2.5).add(S(-2.7, 0.45, -2.5, 0.3, 0.03, 0.4, C.red, G), S(-2.4, 0.46, -2.4, 0.3, 0.03, 0.4, C.yellow, G));
  b.add(S(4.8, 0, -1.1, 0.4, 1, 0.4, C.trim), S(4.8, 1, -1.1, 0.34, 0.45, 0.34, K.sky, sh('cyl', IL))).fit(plant(1), 4.7, -5.2);
  b.fit(counter(3.4, C.trim, C.teal), -3.4, -4.6).keeper(-3.4, -5.35).add(S(-4.2, 1.05, -4.7, 0.5, 0.36, 0.06, K.ink, G), S(-4.2, 1.09, -4.735, 0.42, 0.28, 0.02, C.portal, IL), S(-2.4, 1.05, -4.5, 0.14, 0.14, 0.14, K.brass, sh('dome', G)));
  b.part('x', -6, L, R, K.mint, [{ x: -0.8, w: 1.3 }, { x: 3.6, w: 1.3 }]).part('z', 1.4, B, -6.07, K.mint);
  // The examination room.
  b.fit(bed(0.9, K.sky), -4.6, -8.9).fit(shelf(r, 2.4, 2, PILLS, false, 0.4, C.trim, 0.35), -1.6, B + 0.22).fit(stool(K.ink, 0.5), -3, -8.4).fit(picture(0.6, 0.9, K.paper, K.ink), L + 0.02, -7, 1, F + 1.2);
  b.add(S(0.6, 0, -10.3, 0.9, 0.9, 0.6, C.trim), S(0.6, 0.88, -10.3, 0.6, 0.03, 0.4, C.metalDark, G), S(-3.2, 0, -10.3, 0.4, 0.1, 0.5, C.metal, G), S(-3.2, 0, -10.5, 0.06, 1.3, 0.06, C.metal, G), S(-3.2, 1.3, -10.5, 0.3, 0.3, 0.05, K.paper, sh('sphere', G)));
  for (let i = 0; i < 4; i++) b.add(S(L + 0.06, 1.85 - i * 0.2, -7, 0.02, 0.08 - i * 0.012, 0.4 - i * 0.07, K.ink, G));
  const sx = 0.75, sz = -7.3;
  b.add(S(sx, 0, sz, 0.4, 0.06, 0.4, C.metalDark, sh('cyl', G)), S(sx, 0, sz - 0.1, 0.05, 1.95, 0.05, C.metal, G), S(sx, 1.58, sz, 0.24, 0.28, 0.24, K.paper, sh('sphere', G)), S(sx, 1.05, sz, 0.4, 0.5, 0.22, K.paper, sh('round')), S(sx, 0.85, sz, 0.32, 0.16, 0.18, K.paper, G));
  for (const s of [-1, 1]) b.add(S(sx + s * 0.1, 0.06, sz, 0.07, 0.8, 0.07, K.paper, G), S(sx + s * 0.27, 0.75, sz, 0.06, 0.75, 0.06, K.paper, G));
  // The doctor's office.
  b.fit(desk(1.5, C.wood), 3.5, -9.3, 2).fit(chair(K.ink), 3.5, -10.15).fit(chair(K.sky), 3.5, -8.3, 2).fit(shelf(r, 1.2, 2, BOOKS, false, 0.35, C.wood, 0.4), 2.2, B + 0.2);
  b.add(S(R - 0.03, 1.4, -8.6, 0.04, 0.7, 1.2, C.portalCore, IL), S(R - 0.06, 1.5, -8.6, 0.02, 0.5, 0.4, K.slate, sh('sphere', G)), S(3.1, 0.75, -9.3, 0.16, 0.22, 0.16, C.pink, sh('cyl', G)));
  b.fit(picture(0.5, 0.36, K.paper, K.brass), 1.49, -8, 1, F + 1.6).fit(picture(0.5, 0.36, K.paper, K.brass), 1.49, -8.8, 1, F + 1.6).fit(strip(2), 3.4, -8.4, 0, F + H).fit(strip(3), -2, -8.4, 0, F + H).fit(strip(4), 0, -3, 0, F + H);
  // A plus on a disc.
  b.add(P(0, top, -0.9, 0.3, 0.7, 0.3, C.metalDark), P(0, top + 0.5, -0.9, 2.8, 2.8, 0.3, C.trim, sh('sphere')), P(0, top + 0.9, -0.72, 0.6, 2, 0.1, C.teal, GL), P(0, top + 1.6, -0.72, 2, 0.6, 0.1, C.teal, GL));
  return b.roofJunk(r, 1, 3).nook('Examination room', -2.4, -8).nook('Doctor\'s office', 2.6, -7.2);
}

/** The pharmacy: low gondolas, a wall of remedies, the dispensary up a step behind its counter, coloured carboys in the window. A capsule on the roof. */
function pharmacy(r: Rng): Biz {
  const b = new Biz('Pharmacy', 9, 11), { L, R, B } = b;
  b.shell(r, { wall: K.mint, inner: K.paper, leaf: C.hedge, doors: [{ x: -2.2, w: 1.8 }], wins: [{ x: 1.9, w: 3.8, sill: 0.6 }], awn: C.hedge, stripe: C.trim, sign: C.trim, ink: C.hedge });
  const H = b.H, top = b.top;
  for (const x of [0.2, 2.4]) b.fit(shelf(r, 4, 1.4, PILLS, true, 0.7, C.trim, 0.5), x, -4.6, 1);
  b.fit(shelf(r, 5.4, 2.1, PILLS, false, 0.4, C.trim, 0.5), L + 0.2, -5.1, 1);
  b.add(S(0, 0, (B - 8) / 2, R - L, 0.3, -8 - B, C.trim)).fit(counter(5.6, C.trim, C.hedge), -1.3, -8.4, 0, F + 0.3).fit(till(), -2.6, -8.4, 0, F + 0.3).keeper(-1.3, -9.3, 0, F + 0.3);
  b.fit(shelf(r, 7.6, 2.2, PILLS, false, 0.4, C.trim, 0.3), 0, B + 0.22, 0, F + 0.3);
  b.add(S(0.9, 1.35, -8.4, 0.4, 0.3, 0.4, K.paper, sh('cyl', G)), S(1, 1.5, -8.4, 0.08, 0.4, 0.08, C.wood, G), S(-3.7, 0, -1, 0.5, 0.14, 0.6, C.metal), S(-3.7, 0, -0.75, 0.08, 1.3, 0.08, C.metal, G), S(-3.7, 1.3, -0.75, 0.36, 0.36, 0.06, K.paper, sh('sphere', G)));
  b.add(S(2.9, 0, -0.9, 1.7, 0.7, 0.5, C.wood), S(0.9, 0, -1.2, 0.5, 1.7, 0.5, C.metal, sh('cyl')));
  for (let i = 0; i < 3; i++) b.add(S(2.35 + i * 0.55, 0.7, -0.9, 0.38, 0.5, 0.38, [C.teal, C.pink, C.yellow][i], sh('sphere', IL)), S(2.35 + i * 0.55, 1.15, -0.9, 0.12, 0.2, 0.12, K.sky, sh('cyl', G)));
  for (let i = 0; i < 6; i++) b.add(S(0.9 + (i % 2 ? 0.26 : -0.26), 0.5 + Math.floor(i / 2) * 0.4, -1.2, 0.03, 0.12, 0.3, K.ink, G));
  for (const z of [-3, -7]) b.fit(strip(4), 0, z, 0, F + H);
  // The capsule on its two posts, and a green plus on the parapet.
  b.add(P(-1.6, top + 1.1, -1.3, 2.3, 1.5, 1.5, C.red, sh('round')), P(0.6, top + 1.1, -1.3, 2.3, 1.5, 1.5, K.cream, sh('round')), P(-1.4, top, -1.3, 0.25, 1.1, 0.25, C.metalDark), P(0.4, top, -1.3, 0.25, 1.1, 0.25, C.metalDark));
  b.add(P(3.2, top + 0.2, 0.1, 0.4, 1.4, 0.12, C.lime, GL), P(3.2, top + 0.7, 0.1, 1.4, 0.4, 0.12, C.lime, GL));
  return b.roofJunk(r, 1, 3.5).nook('Dispensary', 2.9, -9.4, F + 0.3);
}

/** The thrift store: rails of other people's clothes, shoes, fitting rooms, a bin of oddments, and upstairs furniture nobody wanted twice. An armchair and a standard lamp on the roof. */
function thrift(r: Rng): Biz {
  const b = new Biz('Thrift store', 10, 12), { L, R, B } = b;
  b.shell(r, { wall: K.rose, inner: K.cream, floor: C.floorWood, leaf: C.roofTeal, up: 3, holes: [b.well(-1, -3.6)], doors: [{ x: 1.2, w: 1.8 }], wins: [{ x: -2.7, w: 3.2, sill: 0.6 }, { x: 3.6, w: 1.6, sill: 0.6 }], upWins: [{ x: -2.5, w: 1.8 }, { x: 2.5, w: 1.8 }], awn: K.butter, stripe: C.roofTeal, sign: C.roofTeal });
  const H = b.H, top = b.top, U = b.up, V = lift(U);
  b.stair(-1, -3.6);
  for (const [x, c, hat] of [[-3.3, C.red, C.yellow], [-2.1, C.blue, K.ink]]) b.add(S(x, 0, -0.9, 0.42, 1.45, 0.3, c, sh('round')), S(x, 1.45, -0.9, 0.24, 0.28, 0.24, C.skin1, sh('sphere', G)), S(x, 1.68, -0.9, 0.4, 0.05, 0.4, hat, sh('cyl', G)), S(x, 1.7, -0.9, 0.24, 0.16, 0.24, hat, sh('cyl', G)));
  for (const x of [-1.5, 0.3, 2.1]) b.fit(rack(r, 2.4), x, -5.6, 1);
  b.fit(rack(r, 2), -1, -9.3).fit(counter(2.2, C.roofTeal, C.wood), 3.3, -2.6, 3).fit(till(), 3.3, -2, 3).keeper(4.2, -2.6, -Math.PI / 2).fit(shelf(r, 4.4, 1.8, CLOTHES, false, 0.4, C.wood, 0.5), R - 0.2, -6.6, 3);
  // Fitting rooms with their curtains half drawn, a mirror in each.
  b.part('x', -10.2, 0.6, R, K.rose, [{ x: 1.7, w: 1.1, top: 2.2 }, { x: 3.7, w: 1.1, top: 2.2 }], 2.4).part('z', 0.6, B, -10.2, K.rose, [], 2.4).part('z', 2.7, B, -10.2, K.rose, [], 2.4);
  for (const x of [1.7, 3.7]) b.add(S(x - 0.3, 0.3, -10.3, 0.5, 1.9, 0.08, C.violet, sh('round', G))).fit(picture(0.6, 1.4, K.sky, C.wood), x, B + 0.02, 0, F + 0.4);
  b.fit(pile(r, 3, TOYS), -1.6, -11.1).fit(browser(r, BOOKS), L + 0.4, -10.4, 1).add(S(-3, 0, -2.4, 0.3, 0.06, 0.3, C.woodDark, sh('cyl', G)), S(-3, 0, -2.4, 0.06, 1.8, 0.06, C.woodDark, G), S(-3, 1.6, -2.4, 0.5, 0.2, 0.5, C.tangerine, sh('dome', G)));
  for (const z of [-3, -8]) b.fit(strip(4), 0.6, z, 0, F + H);
  // Upstairs: a sofa, a bed, a table laid for nobody, a television, a piano, a rocking horse.
  b.fit(sofa(2.2, C.wallSage), 2.4, B + 0.55, 0, U).fit(sofa(1, C.rust), -1.6, -9.6, 1, U).fit(bed(1.5, K.rose), 3.6, -5.6, 0, U).fit(table(1.4, 0.9, C.woodDark), 0.6, -3, 0, U).fit(chair(C.wood), 0.6, -3.8, 0, U).fit(chair(C.wood), 0.6, -2.2, 2, U);
  b.fit(shelf(r, 2.2, 2, BOOKS, false, 0.4, C.woodDark), 0, -0.25, 2, U);
  b.add(V(-1.6, 0, -6.5, 0.9, 0.5, 0.5, C.woodDark), V(-1.6, 0.5, -6.5, 0.8, 0.6, 0.5, K.ink), V(-1.6, 0.57, -6.24, 0.64, 0.46, 0.02, C.portalCore, GL), V(-0.4, 0, B + 0.4, 1.5, 1.15, 0.6, K.ink), V(-0.4, 0.75, B + 0.75, 1.4, 0.05, 0.2, K.paper, G));
  b.add(V(3, 0.25, -2, 0.9, 0.5, 0.3, C.sand, sh('round')), V(3.5, 0.7, -2, 0.3, 0.45, 0.2, C.sand, sh('round', G)), V(3, 0, -2, 1.2, 0.08, 0.5, C.red, sh('round', G)), V(-0.4, 0, -5.2, 0.3, 0.05, 0.3, K.brass, sh('cyl', G)), V(-0.4, 0, -5.2, 0.05, 1.6, 0.05, K.brass, G), V(-0.4, 1.5, -5.2, 0.5, 0.4, 0.5, K.butter, sh('cone', GL)));
  for (const z of [-3, -9]) b.fit(strip(3.5), 1, z, 0, U + 3);
  b.add(P(1.5, top, -1.5, 2.6, 0.9, 1.6, C.red, sh('round')), P(1.5, top + 0.9, -2.1, 2.6, 1.4, 0.5, C.red, sh('round')), P(0.4, top + 0.9, -1.4, 0.5, 0.5, 1.4, C.red, sh('round')), P(2.6, top + 0.9, -1.4, 0.5, 0.5, 1.4, C.red, sh('round')));
  b.add(P(-1.8, top, -1.4, 0.15, 2.6, 0.15, K.brass, sh('cyl', G)), P(-1.8, top + 2.4, -1.4, 1.3, 0.9, 1.3, K.butter, sh('cone', GL)));
  return b.roofJunk(r, 1, 3.5).nook('Fitting rooms', 1.7, -9.3).nook('Thrift store upstairs', 1, -7.6, U);
}

/** The police station: a front desk behind a hatch, an office of desks and doughnuts, an interview room, and two cells, one open with a way out started in the floor. */
function police(r: Rng): Biz {
  const b = new Biz('Police station', 14.5, 13), { L, R, B } = b;
  b.shell(r, { wall: K.navy, inner: C.wallGrey, trim: C.stone, leaf: K.navy, doors: [{ x: -3, w: 2 }], wins: [{ x: 2.6, w: 4.2, sill: 0.9 }, { x: -6, w: 1.2, sill: 0.9 }], sign: C.trim, ink: K.navy, parapet: 1 });
  const H = b.H, top = b.top;
  for (let i = 0; i < 14; i++) b.add(P(-6.76 + i * 1.04, F + 2.95, 0.02, 0.52, 0.26, 0.04, C.trim, G));
  for (const x of [-4.4, -1.6]) b.add(P(x, F + 2.1, 0.2, 0.34, 0.4, 0.34, K.blueLamp, sh('sphere', GL)), P(x, F + 2, 0.1, 0.1, 0.1, 0.3, K.ink, G));
  // The lobby: a bench to wait on, a machine that keeps your money, the wanted board, the desk behind its hatch.
  b.fit(seat(2.4, C.wood), L + 0.3, -2.4, 1).fit(plant(1), L + 0.5, -4.3).add(S(R - 0.4, 0, -1.4, 0.7, 1.9, 0.9, C.red), S(R - 0.76, 0.6, -1.4, 0.02, 1.1, 0.7, C.lamp, IL));
  b.part('x', -5, L, R, C.wallGrey, [{ x: -3, w: 1.4 }, { x: 3.2, w: 5, sill: 1.1, top: 2.2 }]).fit(counter(5, K.navy, C.wood), 3.2, -4.6).keeper(3.2, -5.8).add(S(1.4, 1.05, -4.5, 0.14, 0.12, 0.14, K.brass, sh('dome', G)));
  b.fit(picture(1.6, 1.1, K.peg, C.wood), -0.9, -4.92, 0, F + 1.2);
  for (const [i, c] of [C.lime, C.pink, C.wallGrey].entries()) b.add(S(-1.4 + i * 0.5, 1.35, -4.86, 0.36, 0.8, 0.02, K.paper, G), S(-1.4 + i * 0.5, 1.7, -4.84, 0.24, 0.28, 0.02, c, sh('sphere', G)), S(-1.4 + i * 0.5, 1.45, -4.84, 0.26, 0.05, 0.02, K.ink, G));
  // The office: two desks, a board of string, filing, lockers, doughnuts.
  for (const x of [-0.6, 1.9]) b.fit(desk(1.5, C.wallGrey), x, -8.2).fit(chair(K.ink), x, -7.4, 2);
  b.fit(drawers(1, 1.4, C.metal), R - 0.27, -6.3, 3).fit(drawers(2.4, 1.9, K.slate, 2), L + 0.27, -6.9, 1).fit(picture(2.2, 1, K.peg, C.wood), 0.6, -8.6, 0, F + 1.55);
  b.add(S(0, 1.8, -8.54, 1.1, 0.03, 0.02, C.red, G), S(1.1, 2, -8.54, 0.03, 0.5, 0.02, C.red, G), S(-0.1, 2.05, -8.54, 0.3, 0.3, 0.02, K.paper, G), S(1.3, 1.7, -8.54, 0.3, 0.3, 0.02, C.lime, G), S(1.5, 0.75, -8.1, 0.44, 0.06, 0.32, C.pink, G), S(R - 0.3, 1.4, -6.3, 0.3, 0.4, 0.3, K.ink, G));
  for (let i = 0; i < 3; i++) b.add(S(1.38 + i * 0.13, 0.81, -8.1, 0.11, 0.04, 0.11, [K.crust, C.pink, K.cocoa][i], sh('cyl', G)));
  // Behind: the cells. Bars a person cannot get through, one door swung in, and a tunnel begun with a spoon.
  b.part('x', -8.7, L, R, C.wallGrey, [{ x: -3, w: 1.4 }, { x: 4.6, w: 1.3 }]).part('z', 1, B, -8.77, C.wallGrey).part('z', -3.2, B, -10.3, C.wallGrey, [], 2.7);
  for (let x = -6.8; x < 0.9; x += 0.4) if (x < -1.5 || x > -0.1) b.add(S(x, 0, -10.3, 0.09, 2.6, 0.09, C.metalDark, sh('cyl')));
  for (const z of [-10.7, -11.1, -11.5]) b.add(S(-0.2, 0, z, 0.09, 2.6, 0.09, C.metalDark, sh('cyl')));
  b.add(S(-3.05, 2.6, -10.3, 7.9, 0.1, 0.12, C.metalDark, G), S(-0.2, 2.6, -10.95, 0.12, 0.1, 1.2, C.metalDark, G));
  b.fit(bed(0.9, C.wallGrey), -6.4, -11.6).fit(toilet(), -3.8, -12.4).fit(bed(0.9, C.wallGrey), 0.4, -11.6).fit(toilet(), -2.7, -12.4);
  b.add(S(-1.9, 0.01, -11.9, 1, 0.02, 1, K.ink, sh('cyl', G)), S(-1.9, 0.02, -11.9, 0.6, 0.02, 0.6, C.portal, sh('cyl', IL)), S(-1.2, 0.02, -11.6, 0.3, 0.02, 0.06, C.metal, G), S(-1.5, 0, -12.3, 0.5, 0.2, 0.4, K.cocoa, sh('sphere', G)));
  for (let i = 0; i < 5; i++) b.add(S(-5.6 + i * 0.12, 1.4, B + 0.03, 0.03, 0.3, 0.02, K.ink, G));
  // The interview room: a table, two chairs, one lamp, a mirror that is not one.
  b.fit(table(1.6, 0.9, C.metal), 4, -10.9).fit(chair(K.ink), 4, -11.8).fit(chair(K.ink), 4, -10, 2).fit(pendant(C.lamp, 1.2, 0.5), 4, -10.9, 0, F + H).fit(picture(2.4, 1, K.slate, K.ink), 1.09, -10.8, 1, F + 1.1);
  b.add(S(4.4, 0.75, -10.9, 0.3, 0.08, 0.2, K.ink, G), S(4.5, 0.83, -10.9, 0.05, 0.03, 0.05, C.red, IL));
  b.fit(strip(3), -3, -2.5, 0, F + H).fit(strip(3), 3, -2.5, 0, F + H).fit(strip(4), 3, -6.8, 0, F + H).fit(strip(3), -3, -9.5, 0, F + H);
  // A beacon, a mast, a shield.
  b.add(P(-3, top, -2, 1.8, 0.5, 1.8, C.metalDark, sh('cyl')), P(-3, top + 0.5, -2, 1.5, 1.6, 1.5, K.blueLamp, sh('dome', { glow: true })), P(4, top, -3, 0.14, 4.5, 0.14, C.metalDark, sh('cyl', G)), P(4, top + 3.6, -3, 1.4, 0.06, 0.06, C.metalDark, G), P(4, top + 4.1, -3, 0.9, 0.06, 0.06, C.metalDark, G));
  b.add(P(0, top + 0.15, 0.12, 1.5, 1.2, 0.12, K.brass, sh('round', G)), P(0, top + 0.45, 0.19, 0.6, 0.6, 0.06, K.navy, sh('sphere', G)));
  return b.roofJunk(r, 1, 5).nook('Police cells', -4.5, -9.5).nook('Open cell', -2.2, -11).nook('Interview room', 5.6, -9.6);
}

/** A fire engine with its nose towards +z: cab, pump body, a ladder on the roof, a light bar, lockers down the sides. */
function fireEngine(): Block[] {
  const o: Block[] = [
    P(0, 0.35, 0, 2.4, 0.5, 7.4, C.red, sh('round')), P(0, 0.85, 2.55, 2.4, 1.6, 2.2, C.red, sh('round')), P(0, 1.55, 3.4, 2.1, 0.75, 0.56, C.glassDark, sh('round', G)), P(0, 0.85, -1.2, 2.4, 1.45, 5, C.red),
    P(0, 2.3, -1.2, 2.2, 0.08, 4.8, C.metal, G), P(-0.45, 2.45, -0.9, 0.1, 0.12, 5.6, C.metal, G), P(0.45, 2.45, -0.9, 0.1, 0.12, 5.6, C.metal, G), P(0, 2.45, 2.6, 1.6, 0.22, 0.4, K.blueLamp, GL),
    P(0, 0.3, 3.72, 2.5, 0.3, 0.2, K.chrome), P(0, 0.9, 3.67, 0.9, 0.4, 0.05, K.chrome, G), P(-0.8, 0.95, 3.67, 0.36, 0.3, 0.06, C.lamp, GL), P(0.8, 0.95, 3.67, 0.36, 0.3, 0.06, C.lamp, GL),
  ];
  for (let i = 0; i < 8; i++) o.push(P(0, 2.47, -3.5 + i * 0.75, 0.9, 0.06, 0.08, C.metal, G));
  for (const s of [-1, 1]) {
    o.push(P(s * 1.21, 1.05, -1.2, 0.03, 0.9, 4.4, K.chrome, G), P(s * 1.215, 0.6, 0, 0.03, 0.14, 7.2, C.yellow, G), P(s * 1.23, 1.25, -2.9, 0.06, 0.6, 0.6, C.tangerine, sh('sphere', G)), P(s * 1.21, 1.6, 2.5, 0.03, 0.6, 1.2, C.glassDark, G));
    for (const z of [2.4, -1.7, -2.8]) o.push(P(s * 1.1, 0, z, 0.36, 0.95, 0.95, C.tyre, sh('sphere', G)), P(s * 1.29, 0.28, z, 0.03, 0.4, 0.4, K.chrome, sh('sphere', G)));
  }
  // It works: sim/vehicles.ts finds it by these tags (the chassis first, the cab second) and it is driven as it stands.
  o.forEach((k, i) => (k.tag = i ? 'part' : 'car:fireengine'));
  return o;
}

/** The fire station: two bays with their doors run up, the engine in one, a brass pole down from the bunk room, a watch room and a mess. A hose tower and a helmet on the roof. */
function fireStation(r: Rng): Biz {
  const b = new Biz('Fire station', 21, 15), { L, B } = b;
  b.shell(r, {
    wall: C.wallBrick, inner: K.plaster, floor: C.concrete, trim: C.stone, leaf: C.red, H: 4.6, up: 2.9, holes: [[0.2, 1.6, -13.2, -11.8], b.well(1, -2, 4.6)],
    doors: [{ x: -7.1, w: 4.8, top: 4, open: true, quiet: true }, { x: -1.3, w: 4.8, top: 4, open: true }, { x: 6, w: 1.6 }], wins: [{ x: 8.6, w: 1.6, sill: 0.9 }],
    upWins: [{ x: -7.1, w: 2.4 }, { x: -1.3, w: 2.4 }, { x: 5.5, w: 2.4 }], sign: C.trim, ink: C.red, parapet: 0.8,
  });
  const H = b.H, U = b.up, top = b.top, V = lift(U);
  b.stair(1, -2).part('z', 2.4, B, -T, K.plaster, [{ x: -4.5, w: 1.4 }], H);
  for (const x of [-7.1, -1.3]) b.add(S(x, 4.02, -0.5, 4.8, 0.4, 0.4, C.metal, sh('round', G)), S(x + 2.9, 0.01, -7, 0.12, 0.012, 13, C.yellow, G));
  // The bays: the engine, lockers of kit with helmets on top, coats, a coil of hose, a bench of tools, the pole and its mat.
  b.fit(fireEngine(), -7.1, -6.6).fit(drawers(4, 2, C.red, 4), -7.4, B + 0.27);
  for (let i = 0; i < 4; i++) b.add(S(-8.9 + i, 2, B + 0.3, 0.38, 0.24, 0.38, C.yellow, sh('dome', G)), S(L + 0.1, 0.8, -3 - i * 0.7, 0.16, 1.1, 0.5, i % 2 ? K.ink : C.yellow, sh('round', G)));
  b.add(S(-1.6, 0, B + 0.4, 3, 0.9, 0.7, C.metalDark), S(-2.4, 0.9, B + 0.4, 0.5, 0.2, 0.3, C.red, G), S(-1.2, 0.9, B + 0.4, 0.6, 0.08, 0.1, C.metal, G), S(-4, 0, B + 0.55, 0.9, 0.8, 0.9, C.tangerine, sh('cyl')), S(-4, 0.8, B + 0.55, 0.5, 0.1, 0.5, K.ink, sh('cyl', G)));
  for (const [x, z] of [[-3.2, -1.2], [0.8, -1.2], [-1.3, -9]]) b.add(S(x, 0, z, 0.3, 0.5, 0.3, C.tangerine, sh('cone', G)));
  b.add(S(0.9, 0, -12.5, 0.14, H + 0.25 + 2.9, 0.14, K.brass, sh('cyl', G)), S(0.9, 0, -12.5, 1.3, 0.1, 1.3, C.red, sh('round', G)), S(-1.3, 0.005, -5, 1.6, 0.012, 1.1, K.ink, sh('cyl', G)));
  // The watch room, and the mess at the back with something on the hob.
  b.fit(desk(1.8, C.wood), 3.1, -2.4, 1).fit(chair(K.ink), 3.95, -2.4, 3).fit(picture(1.6, 1.1, C.wallSage, C.wood), 2.49, -2.4, 1, F + 1.5);
  for (const [y, z] of [[1.8, -2.1], [2.2, -2.8], [1.7, -2.6]]) b.add(S(2.55, y, z, 0.03, 0.08, 0.08, C.red, IL));
  b.add(S(7.4, 2.6, -0.32, 0.5, 0.5, 0.2, K.brass, sh('sphere', G)));
  b.fit(table(2.2, 1, C.wood), 5.6, -11).fit(chair(C.red), 5, -10.2, 2).fit(chair(C.red), 6.2, -10.2, 2).fit(chair(C.red), 5, -11.8).fit(chair(C.red), 6.2, -11.8).fit(fridge(r, 1), 3.2, B + 0.42);
  b.add(S(5.6, 0.75, -11, 0.4, 0.25, 0.4, C.metalDark, sh('cyl', G)), S(5.6, 0.98, -11, 0.34, 0.03, 0.34, C.red, sh('cyl', G)), S(6.4, 0, B + 0.4, 3.6, 0.9, 0.7, C.trim), S(5.2, 0.9, B + 0.4, 0.7, 0.03, 0.5, K.ink, G), S(7.2, 0.88, B + 0.4, 0.6, 0.03, 0.4, C.metalDark, G));
  for (const [x, z] of [[-7, -3], [-7, -10], [-1.3, -6.5], [6, -4], [6, -10.5]]) b.fit(strip(3), x, z, 0, F + H);
  // Upstairs: four bunks, lockers, a sofa before the television, a table-tennis table, weights and a bag to hit.
  for (const x of [-8.8, -6.4, -4, -1.6]) b.fit(bed(1, C.red), x, B + 1.2, 0, U);
  b.add(V(0.9, 0, -11.76, 1.5, 1, 0.08, C.glass), V(1.64, 0, -12.5, 0.08, 1, 1.4, C.glass), V(0.9, 0, -13.24, 1.5, 1, 0.08, C.glass));
  b.fit(drawers(4, 1.9, K.slate, 2), L + 0.27, -7, 1, U).fit(sofa(2.6, C.rust), -5, -5.4, 0, U);
  b.add(V(-5, 0, -2.2, 1.4, 0.5, 0.5, C.woodDark), V(-5, 0.5, -2.2, 1.3, 0.8, 0.12, K.ink), V(-5, 0.56, -2.27, 1.16, 0.66, 0.02, C.portalCore, GL));
  b.add(V(4.6, 0.72, -4.6, 1.5, 0.06, 2.7, C.hedge), V(4.6, 0, -4.6, 0.1, 0.72, 2.2, C.metalDark, G), V(4.6, 0.78, -4.6, 1.6, 0.14, 0.03, C.trim, G), V(5, 0, -10.4, 0.5, 0.45, 1.4, K.ink), V(5, 0.9, -10.8, 1.6, 0.06, 0.06, C.metal, G), V(4.25, 0.75, -10.8, 0.08, 0.36, 0.36, K.ink, sh('sphere', G)), V(5.75, 0.75, -10.8, 0.08, 0.36, 0.36, K.ink, sh('sphere', G)));
  b.add(V(7.4, 0.8, -12.6, 0.45, 1.2, 0.45, C.red, sh('cyl')), V(7.4, 2, -12.6, 0.04, 0.9, 0.04, K.ink, G));
  for (const [x, z] of [[-5, -4], [-5, -11], [5, -5], [5, -11]]) b.fit(strip(3), x, z, 0, U + 2.9);
  // The hose tower, a siren, and a helmet the size of a shed.
  b.add(P(L + 1.6, top, B + 1.6, 2.6, 5, 2.6, C.wallBrick), P(L + 1.6, top + 5, B + 1.6, 3, 0.25, 3, C.stone), P(L + 1.6, top + 5.25, B + 1.6, 2.8, 1.6, 2.8, C.roofRed, sh('cone')), P(L + 1.6, top + 3.4, B + 2.92, 1.2, 1.1, 0.06, K.ink, G));
  b.add(P(3, top, -1.6, 0.3, 1.2, 0.3, C.metalDark, sh('cyl')), P(3, top + 1.2, -1.6, 1.3, 0.9, 1.3, C.red, sh('dome', { glow: true })), P(3.9, top + 1.3, -1.6, 0.9, 0.5, 0.5, C.metal, G));
  b.add(P(-4.2, top, -2.2, 3.9, 0.3, 3.9, C.red, sh('cyl')), P(-4.2, top + 0.3, -2.2, 3, 2, 3, C.red, sh('dome')), P(-4.2, top + 0.5, -0.66, 0.9, 0.9, 0.1, K.brass, sh('sphere', GL)), P(-4.2, top + 2.2, -2.2, 0.3, 0.3, 2.4, K.brass, sh('round', G)));
  // The station dog, in stone; bollards between the bays.
  b.out([P(0, 0.3, 0, 0.42, 0.45, 0.95, C.trim, sh('round')), P(0, 0.7, 0.5, 0.36, 0.36, 0.36, C.trim, sh('sphere', G)), P(-0.17, 0.92, 0.45, 0.08, 0.2, 0.14, K.ink, G), P(0.17, 0.92, 0.45, 0.08, 0.2, 0.14, K.ink, G), P(0, 0.76, 0.7, 0.1, 0.1, 0.06, K.ink, sh('sphere', G)),
    P(0.21, 0.45, 0.1, 0.03, 0.16, 0.2, K.ink, sh('sphere', G)), P(-0.21, 0.5, -0.25, 0.03, 0.2, 0.16, K.ink, sh('sphere', G)), P(0, 0.74, -0.2, 0.2, 0.03, 0.2, K.ink, sh('sphere', G)), P(0, 0, 0, 0.5, 0.3, 1, C.stone), P(0, 0.6, -0.5, 0.07, 0.3, 0.07, C.trim, G)], 3.9, 0.8);
  for (const x of [-4.2, 1.6, -10]) b.out([P(0, 0, 0, 0.26, 0.9, 0.26, C.yellow, sh('cyl'))], x, 0.5);
  return b.nook('Fire engine bay', -3.9, -7).nook('Fire station mess', 6, -9).nook('Bunk room', -4, -9, U);
}

// --- Market Street and Second Street ----------------------------------------

/** The bakery: a glass counter of pastries, a wall of loaves, a wedding cake in the window, and the ovens behind. A loaf on the roof. */
function bakery(r: Rng): Biz {
  const b = new Biz('Bakery', 8, 10), { L, R } = b;
  b.shell(r, { wall: K.butter, inner: K.cream, floor: C.floorWood, leaf: K.crustDark, doors: [{ x: 1.9, w: 1.6 }], wins: [{ x: -1.4, w: 3.6, sill: 0.6 }], awn: K.crust, stripe: K.cream, sign: K.crustDark });
  const H = b.H, top = b.top;
  b.fit(counter(4.6, K.butter, C.glass), -0.9, -4.6).fit(till(), 0.9, -4.6).keeper(-0.9, -5.4);
  for (let i = 0; i < 7; i++) b.add(S(-2.9 + i * 0.5, 1.05, -4.55, 0.3, 0.14, 0.3, BREAD[i % 5], sh(i % 2 ? 'sphere' : 'round', G)), S(-2.9 + i * 0.5, 0.4, -4.24, 0.34, 0.24, 0.03, [C.pink, K.crust, K.cocoa, K.cream][i % 4], sh('sphere', G)));
  b.part('x', -6.6, L, R, K.peach, [{ x: 2.8, w: 1.3 }]).fit(shelf(r, 5, 2.1, BREAD, false, 0.4, C.wood, 0.6), -1.1, -6.32).fit(menu(r, 1.2, 0.6), 2.8, -6.5, 0, F + 2.6);
  // The cake, baskets of sticks, a table for two.
  b.add(S(-1.4, 0, -1.1, 0.9, 0.7, 0.9, C.wood, sh('cyl')), S(-1.4, 0.7, -1.1, 0.8, 0.3, 0.8, C.trim, sh('cyl', G)), S(-1.4, 1, -1.1, 0.58, 0.28, 0.58, K.rose, sh('cyl', G)), S(-1.4, 1.28, -1.1, 0.36, 0.26, 0.36, C.trim, sh('cyl', G)), S(-1.4, 1.54, -1.1, 0.12, 0.2, 0.12, C.pink, sh('sphere', G)));
  for (const x of [-2.8, -0.2]) { b.add(S(x, 0, -1, 0.5, 0.6, 0.5, C.wood, sh('cyl'))); for (let i = 0; i < 3; i++) b.add(S(x - 0.12 + i * 0.12, 0.5, -1 + (i % 2) * 0.1, 0.1, 0.7, 0.1, K.crust, sh('round', G))); }
  b.fit(table(0.7, 0.7, C.trim, 0.75, true), 2.9, -2.9).fit(chair(K.crustDark), 2.9, -3.6).fit(chair(K.crustDark), 2.2, -2.9, 1);
  // The bakehouse: the oven with both doors lit, a table of dough, flour.
  b.add(S(-2.5, 0, -9.2, 2.2, 2, 1, C.metalDark), S(-3, 0.5, -8.69, 0.8, 0.5, 0.03, C.tangerine, IL), S(-2, 0.5, -8.69, 0.8, 0.5, 0.03, C.tangerine, IL), S(-2.5, 1.3, -8.69, 1.8, 0.4, 0.03, K.ink, G));
  b.add(S(0.6, 0, -8.7, 1.8, 0.9, 0.9, C.wood), S(0.2, 0.9, -8.7, 0.4, 0.2, 0.4, K.cream, sh('sphere', G)), S(0.8, 0.9, -8.6, 0.5, 0.22, 0.4, K.cream, sh('sphere', G)), S(1.1, 0.9, -9, 0.6, 0.08, 0.08, C.wood, G));
  b.fit(sack(K.paper, 1.2), 3.1, -9.2).fit(sack(K.paper), 2.5, -9.3).fit(strip(2.5), 0, -8.2, 0, F + H);
  for (const x of [-2.2, 0.4]) b.fit(pendant(K.butter, 0.8, 0.5), x, -4.4, 0, F + H);
  // The loaf.
  b.add(P(0, top + 0.8, -1.3, 4.2, 1.6, 1.8, K.crust, sh('round')), P(-1.4, top, -1.3, 0.25, 0.9, 0.25, C.metalDark), P(1.4, top, -1.3, 0.25, 0.9, 0.25, C.metalDark));
  for (const x of [-1.1, 0, 1.1]) b.add(P(x, top + 2.3, -1.3, 0.5, 0.12, 1.5, K.cream, sh('round', G)));
  return b.roofJunk(r, 1, 3.5).nook('Bakehouse', 1.6, -7.6);
}

/** The bookshop: bookcases to the ceiling, a table of bestsellers, stairs to a reading room where a cat owns the good chair. A pile of books on the roof. */
function bookshop(r: Rng): Biz {
  const b = new Biz('Bookshop', 8.1, 10), { L, R, B } = b;
  b.shell(r, { wall: C.roofTeal, inner: K.cream, floor: C.floorWood, leaf: C.woodDark, up: 3, holes: [b.well(-1, -2.4)], doors: [{ x: 1.6, w: 1.6 }], wins: [{ x: -1.6, w: 3.2, sill: 0.6 }], upWins: [{ x: -1.9, w: 2 }, { x: 1.9, w: 2 }], awn: C.woodDark, sign: K.cream, ink: C.woodDark });
  const H = b.H, top = b.top, U = b.up, V = lift(U);
  b.stair(-1, -2.4).fit(shelf(r, 6, 2.2, BOOKS, false, 0.4, C.woodDark, 0.8), R - 0.2, -5.4, 3).fit(shelf(r, 5, 2.2, BOOKS, false, 0.4, C.woodDark, 0.8), 0.9, B + 0.22).fit(shelf(r, 3.2, 1.7, BOOKS, true, 0.7, C.woodDark, 0.8), 0.3, -5.9, 1);
  b.fit(counter(1.8, C.woodDark, C.wood), 0, -2.9).fit(till(), 0.5, -2.9).keeper(0, -3.65).fit(table(2.4, 0.7, C.wood, 0.8), -1.6, -0.8);
  for (let i = 0; i < 5; i++) b.add(S(-2.5 + i * 0.45, 0.8, -0.8, 0.3, 0.08 + (i % 3) * 0.08, 0.4, BOOKS[i], G));
  b.add(S(-0.5, 1.05, -2.9, 0.3, 0.2, 0.36, BOOKS[2], G), S(L + 1.7, 0, -8.9, 0.5, 0.5, 0.5, C.woodDark), S(L + 1.7, 0.5, -8.9, 0.36, 0.3, 0.4, BOOKS[0], G));
  for (const z of [-3, -7.5]) b.fit(strip(3), 0.8, z, 0, F + H);
  // Upstairs: two armchairs, the cat, a low table, bean bags for small readers, a book under glass that hums.
  b.fit(sofa(1, C.rust), 1.2, -2.6, 2, U).fit(sofa(1, C.wallSage), 2.9, -3.6, 3, U).fit(table(0.7, 0.7, C.woodDark, 0.5, true), 1.4, -3.9, 0, U).fit(shelf(r, 5, 2, BOOKS, false, 0.4, C.woodDark, 0.8), 0.9, B + 0.22, 0, U).fit(shelf(r, 3, 1.2, BOOKS, false, 0.4, C.woodDark, 0.8), R - 0.2, -7, 3, U);
  b.add(V(0, 0.01, -3.4, 4.4, 0.012, 3.4, K.carpet, sh('round', G)), V(1.2, 0.42, -2.5, 0.5, 0.22, 0.34, C.tangerine, sh('round', G)), V(0.95, 0.5, -2.5, 0.22, 0.22, 0.22, C.tangerine, sh('sphere', G)), V(1.5, 0.5, -2.6, 0.06, 0.26, 0.06, C.tangerine, G));
  b.add(V(-1.4, 0, -8.3, 0.7, 0.45, 0.7, C.lime, sh('sphere')), V(-0.5, 0, -7.6, 0.7, 0.45, 0.7, C.pink, sh('sphere')), V(-1.2, 0, -5.8, 0.7, 1.05, 0.7, C.woodDark), V(-1.2, 1.05, -5.8, 0.6, 0.5, 0.6, K.sky, GL), V(-1.2, 1.1, -5.8, 0.36, 0.1, 0.28, C.portal, sh('round', GL)));
  for (const z of [-3, -8]) b.fit(strip(3), 0.8, z, 0, U + 3);
  b.add(P(0.3, top, -1.5, 3.6, 0.7, 2.3, C.roofRed), P(0.3, top + 0.08, -0.4, 3.4, 0.54, 0.14, K.paper, G), P(-0.2, top + 0.7, -1.4, 3.1, 0.6, 2, K.navy), P(-0.2, top + 0.78, -0.45, 2.9, 0.44, 0.14, K.paper, G), P(0.5, top + 1.3, -1.6, 2.6, 0.55, 1.8, C.yellow), P(0.5, top + 1.37, -0.75, 2.4, 0.4, 0.14, K.paper, G));
  return b.nook('Reading room', 0.4, -5, U);
}

/** The record store: bins to flip through, a wall of sleeves, a turntable on the counter and a stage the size of a doormat. A record on the roof. */
function recordStore(r: Rng): Biz {
  const b = new Biz('Record store', 8, 10), { L, R } = b;
  b.shell(r, { wall: K.ink, inner: C.tangerine, floor: C.floorWood, leaf: C.tangerine, doors: [{ x: -1.8, w: 1.6 }], wins: [{ x: 1.5, w: 3.4, sill: 0.6 }], awn: C.tangerine, sign: C.tangerine, ink: K.ink });
  const H = b.H, top = b.top;
  for (let i = 0; i < 3; i++) b.fit(browser(r, GOODS), 0.4, -3.2 - i * 1.45, 1).fit(browser(r, TOYS), R - 0.4, -2.8 - i * 1.45, 3);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) b.add(S(L + 0.03, 1.2 + j * 0.75, -2.3 - i * 0.85, 0.03, 0.6, 0.6, GOODS[(i * 3 + j * 5) % 10], G), S(L + 0.05, 1.38 + j * 0.75, -2.3 - i * 0.85, 0.02, 0.24, 0.24, (i + j) % 2 ? K.ink : C.trim, sh('sphere', G)));
  b.fit(counter(2.6, K.ink, C.tangerine), -2.2, -7.7).fit(till(), -3, -7.7).keeper(-2.2, -8.6).add(S(-1.6, 1.05, -7.7, 0.5, 0.08, 0.42, C.woodDark, G), S(-1.6, 1.13, -7.7, 0.38, 0.02, 0.38, K.ink, sh('cyl', G)), S(-1.6, 1.15, -7.7, 0.12, 0.01, 0.12, C.red, sh('cyl', G)));
  // The stage: an amplifier, a guitar on its stand, a microphone, two lamps.
  b.add(S(2.2, 0, -8.6, 2.8, 0.3, 2, C.woodDark), S(3.1, 0.3, -9.2, 0.8, 0.9, 0.5, K.ink), S(3.1, 0.6, -8.94, 0.5, 0.5, 0.02, C.metalDark, sh('sphere', G)), S(1.5, 0.3, -8, 0.05, 1.4, 0.05, C.metal, G), S(1.5, 1.7, -8, 0.12, 0.16, 0.12, K.ink, sh('sphere', G)));
  b.fit(guitar(C.red), 2, -9.5, 0, F + 0.3).fit(pendant(C.pink, 0.7, 0.4), 1.6, -8.4, 0, F + H).fit(pendant(C.teal, 0.7, 0.4), 2.9, -8.4, 0, F + H);
  // In the window: a gramophone and its horn.
  b.add(S(1.5, 0, -1, 0.7, 0.8, 0.7, C.woodDark), S(1.5, 0.8, -1, 0.5, 0.06, 0.5, K.ink, sh('cyl', G)), S(1.8, 0.86, -0.9, 0.7, 0.8, 0.7, K.brass, sh('cone', G)));
  for (const z of [-3, -6]) b.fit(strip(3), 0, z, 0, F + H);
  b.add(P(0, top + 0.3, -1.1, 3.6, 3.6, 0.3, K.ink, sh('sphere')), P(0, top + 1.5, -0.93, 1.2, 1.2, 0.06, C.tangerine, sh('sphere', G)), P(0, top + 2, -0.9, 0.2, 0.2, 0.06, K.ink, sh('sphere', G)), P(0, top, -1.1, 1, 0.5, 0.4, C.metalDark));
  b.add(P(2.6, top + 0.4, -1.1, 0.8, 0.6, 0.4, C.pink, sh('sphere')), P(2.92, top + 0.7, -1.1, 0.12, 2.2, 0.12, C.pink, G), P(3.3, top + 2.5, -1.1, 0.8, 0.4, 0.12, C.pink, sh('round', G)));
  return b.roofJunk(r, 1, 3.5).nook('Record store stage', 2.2, -6.9);
}

/** Comics down one side and toys down the other, a table set for a game that never ends, and a tin robot on the roof with something to say. */
function comicShop(r: Rng): Biz {
  const b = new Biz('Comic and toy shop', 10.5, 10), { L, R } = b;
  b.shell(r, { wall: C.yellow, inner: K.sky, leaf: C.red, doors: [{ x: 0, w: 1.8 }], wins: [{ x: -3.2, w: 3, sill: 0.6 }, { x: 3.2, w: 3, sill: 0.6 }], awn: C.red, stripe: C.yellow, sign: C.red, ink: C.yellow });
  const H = b.H, top = b.top;
  b.fit(shelf(r, 6, 2.1, GOODS, false, 0.35, K.ink, 0.4), L + 0.18, -5, 1).fit(shelf(r, 6, 2.1, TOYS, false, 0.45, C.trim, 0.7), R - 0.22, -5, 3);
  for (let i = 0; i < 3; i++) b.fit(browser(r, TOYS), -2.4, -3 - i * 1.5, 1);
  // The shop robot by the door, a rocket to ride, a bin of balls, a bear in the window.
  b.add(S(2.3, 0, -2.4, 0.6, 0.5, 0.4, C.metalDark), S(2.3, 0.5, -2.4, 0.8, 0.8, 0.5, C.metal, sh('round')), S(2.3, 1.3, -2.4, 0.5, 0.45, 0.45, C.metal, sh('round', G)), S(2.18, 1.48, -2.17, 0.1, 0.1, 0.03, C.portal, IL), S(2.42, 1.48, -2.17, 0.1, 0.1, 0.03, C.portal, IL), S(2.3, 1.75, -2.4, 0.04, 0.3, 0.04, C.metalDark, G), S(2.3, 2.05, -2.4, 0.1, 0.1, 0.1, C.red, sh('sphere', IL)));
  b.add(S(2.4, 0.2, -5.2, 0.5, 0.5, 1.5, C.red, sh('round')), S(2.4, 0.3, -4.3, 0.4, 0.4, 0.5, C.trim, sh('sphere', G)), S(2.4, 0, -5.2, 0.6, 0.2, 0.4, C.metalDark), S(2.4, 0.5, -5.9, 0.06, 0.5, 0.5, C.yellow, G));
  b.fit(crate(0.9, C.blue), 0.6, -6.4).add(S(0.5, 0.7, -6.4, 0.4, 0.4, 0.4, C.red, sh('sphere', G)), S(0.8, 0.72, -6.3, 0.34, 0.34, 0.34, C.yellow, sh('sphere', G)), S(-3.2, 0, -1, 0.6, 0.6, 0.5, C.wood, sh('sphere')), S(-3.2, 0.5, -1, 0.44, 0.44, 0.44, C.wood, sh('sphere', G)), S(-3.36, 0.86, -1, 0.14, 0.14, 0.1, C.wood, sh('sphere', G)), S(-3.04, 0.86, -1, 0.14, 0.14, 0.1, C.wood, sh('sphere', G)));
  for (let i = 0; i < 4; i++) b.add(S(2.5 + (i % 2) * 0.9, 0, -1 - (i > 1 ? 0.1 : 0), 0.8, 0.18 + i * 0.04, 0.6, TOYS[i + 2], i ? G : {}));
  // The game table and the counter, with one figure too rare to touch.
  b.fit(table(2.2, 1.2, K.felt), -1.6, -8.3).fit(stool(C.red, 0.5), -2.2, -7.4).fit(stool(C.blue, 0.5), -1, -7.4).fit(stool(C.yellow, 0.5), -3, -8.3).fit(stool(C.lime, 0.5), -0.2, -8.3);
  for (const [i, [x, z]] of [[-2, -8.2], [-1.3, -8.5], [-1.7, -8], [-1.1, -8.1]].entries()) b.add(S(x, 0.75, z, 0.1, i % 2 ? 0.1 : 0.2, 0.1, TOYS[i], sh(i % 2 ? 'box' : 'cone', G)));
  b.fit(counter(3, C.red, C.yellow), 2.8, -7.8).fit(till(), 3.8, -7.8).keeper(2.8, -8.7).add(S(1.9, 1.05, -7.8, 0.4, 0.55, 0.4, K.sky, IL), S(1.9, 1.08, -7.8, 0.14, 0.36, 0.14, C.violet, sh('round', G)));
  b.add(S(0, H - 0.9, -4, 0.02, 0.9, 0.02, K.ink, G), S(0, H - 1.2, -4, 1.3, 0.3, 1.3, C.metal, sh('sphere', G)), S(0, H - 1, -4, 0.6, 0.3, 0.6, C.portal, sh('dome', IL)));
  for (const x of [-2.6, 2.6]) b.fit(strip(3), x, -4.5, 0, F + H);
  // The robot: legs, body, a head with lit eyes, a key in its back; and its speech bubble of blobs.
  const rx = -2.2, rz = -1.6;
  b.add(P(rx - 0.45, top, rz, 0.55, 0.7, 0.8, C.metalDark), P(rx + 0.45, top, rz, 0.55, 0.7, 0.8, C.metalDark), P(rx, top + 0.7, rz, 1.8, 1.7, 1.1, C.red, sh('round')), P(rx, top + 2.4, rz, 1.2, 1, 1, C.metal, sh('round')), P(rx, top + 3.4, rz, 0.08, 0.5, 0.08, C.metalDark, G), P(rx, top + 3.9, rz, 0.24, 0.24, 0.24, C.yellow, sh('sphere', GL)));
  b.add(P(rx - 0.28, top + 2.8, rz + 0.51, 0.26, 0.26, 0.04, C.portal, sh('sphere', GL)), P(rx + 0.28, top + 2.8, rz + 0.51, 0.26, 0.26, 0.04, C.portal, sh('sphere', GL)), P(rx, top + 1.2, rz + 0.56, 0.9, 0.6, 0.04, C.yellow, G), P(rx - 1.15, top + 1.2, rz, 0.4, 1.1, 0.4, C.metal, sh('round', G)), P(rx + 1.15, top + 1.2, rz, 0.4, 1.1, 0.4, C.metal, sh('round', G)), P(rx, top + 1.3, rz - 0.8, 0.1, 0.5, 0.6, K.brass, sh('sphere', G)));
  b.add(P(2, top + 2.3, -1.3, 2.8, 1.5, 0.3, C.trim, sh('round')), P(1, top + 1.9, -1.3, 0.5, 0.5, 0.2, C.trim, sh('sphere', G)), P(2.6, top, -1.3, 0.16, 2.3, 0.16, C.metalDark), ...letters(r, 2, top + 2.85, -1.14, 2, K.ink, 0.36));
  return b.roofJunk(r, 1, 4).nook('Game table', -1.6, -6.9);
}

/** The ice-cream parlour on the corner: tubs under glass, a chequered floor, pink stools, a ride for a coin, a door to each street. A lolly and a tub of three scoops on the roof. */
function iceCream(r: Rng): Biz {
  const b = new Biz('Ice-cream parlour', 10.6, 10), { L, R, B } = b;
  b.shell(r, { wall: K.rose, inner: K.mint, floor: C.trim, leaf: C.pink, doors: [{ x: -2.2, w: 1.8 }], wins: [{ x: 1.9, w: 4.4, sill: 0.6 }, { x: -4.2, w: 1, sill: 0.6 }], right: [{ x: -2.2, w: 1.6 }, { x: -5.6, w: 3, sill: 0.6 }], awn: C.pink, stripe: C.trim, sign: C.pink, ink: C.trim });
  const H = b.H, top = b.top;
  b.door(R + T + 1.5, -2.2, -Math.PI / 2).checker(L, R, -5.9, -T, K.rose, 1.05);
  b.fit(counter(6, K.rose, C.glass), -1.6, -6.4).fit(till(), 1, -6.4).keeper(-1.6, -7.3);
  for (let i = 0; i < 8; i++) b.add(S(-4.1 + i * 0.6, 1.05, -6.35, 0.44, 0.1, 0.44, [C.pink, K.mint, K.cream, K.cocoa, C.yellow, C.violet, C.tangerine, K.sky][i], sh('cyl', G)));
  b.add(S(-1.6, 0, B + 0.35, 6, 0.9, 0.6, C.trim), S(-3.6, 0.9, B + 0.35, 0.7, 1, 0.5, C.metal, G), S(-3.6, 1.2, B + 0.62, 0.3, 0.3, 0.03, C.pink, IL), S(-2.4, 0.9, B + 0.35, 0.3, 0.5, 0.3, K.crust, sh('cone', G)), S(-1.9, 0.9, B + 0.35, 0.3, 0.5, 0.3, K.crust, sh('cone', G)));
  for (let i = 0; i < 4; i++) b.add(S(-0.8 + i * 0.45, 0.9, B + 0.35, 0.22, 0.4, 0.22, TOYS[i], sh('cyl', G)));
  b.fit(menu(r, 2.6, 0.8, K.rose), -2.6, B + 0.02, 0, F + 2.2).fit(menu(r, 2.2, 0.8, K.rose), 0.4, B + 0.02, 0, F + 2.2);
  for (const [x, z] of [[2.2, -1.4], [2.2, -4.5], [-3.9, -3.2]]) b.fit(table(0.8, 0.8, C.trim, 0.75, true), x, z).fit(stool(C.pink, 0.5), x - 0.75, z).fit(stool(C.pink, 0.5), x, z + 0.75).add(S(x, 0.75, z, 0.14, 0.2, 0.14, K.sky, sh('cone', G)), S(x, 0.92, z, 0.18, 0.16, 0.18, C.pink, sh('sphere', G)));
  // The ride, a gumball machine, and a freezer of lollies by the side door.
  b.add(S(-3.9, 0, -5.1, 1.2, 0.3, 1.2, K.ink, sh('cyl')), S(-3.9, 0.3, -5.1, 1.5, 0.45, 1.5, C.metal, sh('sphere')), S(-3.9, 0.6, -5.1, 0.7, 0.45, 0.7, C.portal, sh('dome', IL)), S(-3, 0, -5.4, 0.2, 0.9, 0.2, C.red));
  b.fit(gumball(), -0.8, -0.7).add(S(4.3, 0, -7.6, 1.2, 0.9, 0.7, C.trim), S(4.3, 0.9, -7.6, 1.1, 0.04, 0.6, K.sky, IL));
  for (const x of [-2.6, 2]) b.fit(pendant(C.pink, 0.8, 0.5), x, -3, 0, F + H);
  b.fit(strip(4), -1.6, -7.6, 0, F + H);
  // On the roof.
  b.add(P(-2.6, top, -1.3, 0.3, 1.2, 0.2, C.sand), P(-2.6, top + 1.2, -1.3, 1.8, 2.8, 0.8, C.pink, sh('round')), P(-2.6, top + 3.2, -1.3, 1.84, 0.82, 0.84, K.cocoa, sh('round', G)));
  b.add(P(1.9, top, -1.5, 1.7, 1.1, 1.7, K.crust, sh('cyl')), P(1.9, top + 0.9, -1.5, 1.6, 1.3, 1.6, C.pink, sh('sphere')), P(1.9, top + 1.9, -1.5, 1.35, 1.1, 1.35, K.mint, sh('sphere')), P(1.9, top + 2.7, -1.5, 1.1, 0.95, 1.1, K.cream, sh('sphere')), P(1.9, top + 3.55, -1.5, 0.36, 0.36, 0.36, C.red, sh('sphere', GL)));
  return b.roofJunk(r, 1, 4).nook('Ice-cream counter', -1.6, -4.9);
}

/** The florist: tiers of buckets, a cooler of roses, a counter with a roll of paper, a window on the passage. A flower on the roof. */
function florist(r: Rng): Biz {
  const b = new Biz('Florist', 6.1, 8), { L, R, B } = b, FL = [C.pink, C.red, C.yellow, C.violet, C.tangerine, C.trim];
  b.shell(r, { wall: K.lilac, inner: K.mint, floor: C.floorWood, leaf: C.hedge, doors: [{ x: -1.2, w: 1.5 }], wins: [{ x: 1.3, w: 2.2, sill: 0.5 }], left: [{ x: -3.5, w: 2.4, sill: 0.7 }], awn: C.hedge, stripe: C.pink, sign: C.hedge, ink: C.pink });
  const H = b.H, top = b.top;
  b.add(S(R - 0.45, 0, -3.6, 0.9, 0.4, 4.4, C.wood), S(R - 0.25, 0.4, -3.6, 0.5, 0.4, 4.4, C.wood));
  for (let i = 0; i < 5; i++) b.fit(bucket(FL[i], 0.9), R - 0.68, -1.8 - i * 0.9, 0, F + 0.4).fit(bucket(FL[(i + 3) % 6], 0.9), R - 0.25, -1.8 - i * 0.9, 0, F + 0.8);
  b.fit(fridge(r, 1.4, FL), -1.7, B + 0.42).fit(counter(2, C.hedge, C.wood), 1.3, -6.3).fit(till(), 1.9, -6.3).keeper(1.3, -7.1).add(S(0.8, 1.05, -6.3, 0.7, 0.14, 0.14, K.rose, sh('round', G)), S(1.3, 1.05, -6.1, 0.3, 0.3, 0.2, C.red, sh('sphere', G)));
  b.fit(plant(1.2), L + 0.5, -5.6).fit(plant(0.8, C.trim), L + 0.4, -1.6).fit(bucket(C.yellow, 1.2), 1.4, -1).fit(bucket(C.violet, 1.1), 0.6, -0.8);
  for (const [x, z, c] of [[-0.6, -2.6, C.pink], [0.4, -4.4, C.leafAlt], [-1.4, -4.6, C.violet]]) b.add(S(x, H - 0.7, z, 0.02, 0.7, 0.02, K.ink, G), S(x, H - 1.15, z, 0.6, 0.5, 0.6, C.leaf, sh('sphere', G)), S(x + 0.1, H - 1, z, 0.3, 0.3, 0.3, c, sh('sphere', G)));
  b.fit(strip(2), -0.4, -4, 0, F + H);
  // The flower: a stem, two leaves, six petals round a yellow middle.
  b.add(P(0, top, -1.2, 0.25, 2.3, 0.25, C.leaf, sh('cyl')), P(-0.5, top + 0.9, -1.2, 0.9, 0.3, 0.4, C.leaf, sh('sphere', G)), P(0.5, top + 1.3, -1.2, 0.9, 0.3, 0.4, C.leaf, sh('sphere', G)), P(0, top + 2.25, -1.2, 1.1, 1.1, 0.5, C.yellow, sh('sphere')));
  for (let i = 0; i < 6; i++) b.add(P(Math.cos(i * 1.047) * 0.95, top + 2.35 + Math.sin(i * 1.047) * 0.95, -1.2, 0.9, 0.9, 0.3, C.pink, sh('sphere', G)));
  for (const [i, x] of [0.5, 1.3, 2.1].entries()) b.out(bucket(FL[i + 1]), x, 0.32);
  return b.nook('Flower cooler', -1.4, -6);
}

/** A barber's chair facing +z: a chrome foot, a padded seat and back, arms and a footrest. */
const barberChair = (): Block[] => [P(0, 0, 0, 0.5, 0.3, 0.5, K.chrome, sh('cyl')), P(0, 0.3, 0, 0.62, 0.3, 0.62, C.red, sh('round')), P(0, 0.6, -0.27, 0.6, 0.75, 0.14, C.red, sh('round')), P(0, 1.35, -0.27, 0.3, 0.2, 0.12, C.red, sh('round', G)), P(-0.33, 0.6, 0, 0.06, 0.2, 0.5, K.chrome, G), P(0.33, 0.6, 0, 0.06, 0.2, 0.5, K.chrome, G), P(0, 0.18, 0.42, 0.4, 0.05, 0.2, K.chrome, G)];

/** The barber: three chairs before three mirrors, a bench of men waiting, a dryer nobody has sat under since it was new. The pole outside, a comb and scissors on the roof. */
function barber(r: Rng): Biz {
  const b = new Biz('Barber', 8.1, 8), { L, R, B } = b;
  b.shell(r, { wall: C.trim, inner: K.sky, floor: C.trim, leaf: C.red, doors: [{ x: 2.2, w: 1.6 }], wins: [{ x: -1.3, w: 3.6, sill: 0.6 }], right: [{ x: -4.5, w: 2, sill: 0.9 }], awn: C.red, stripe: C.blue, sign: C.blue, ink: C.trim });
  const H = b.H, top = b.top;
  b.checker(L, R, B, -T, K.ink, 1.08);
  for (const [i, z] of [-2, -3.9, -5.8].entries()) {
    b.fit(barberChair(), L + 1.5, z, 3).fit(picture(1, 1.2, K.sky, K.chrome), L + 0.02, z, 1, F + 1).add(S(L + 0.22, 0, z, 0.4, 0.85, 1.1, C.trim), S(L + 0.22, 0.85, z - 0.3, 0.1, 0.24, 0.1, [C.teal, C.blue, C.lime][i], sh('cyl', G)), S(L + 0.22, 0.85, z + 0.3, 0.14, 0.16, 0.14, C.pink, sh('cyl', G)), S(L + 0.02, 2.3, z, 0.06, 0.1, 0.8, C.lamp, IL));
    b.add(S(L + 2.1 + (i % 2) * 0.3, 0.02, z + 0.5, 0.3, 0.02, 0.2, [C.woodDark, K.ink, C.rust][i], sh('sphere', G)));
  }
  b.keeper(L + 2.3, -3, Math.PI / 2).fit(seat(2.6, C.red), R - 0.3, -2.6, 3).fit(table(0.6, 0.6, C.wood, 0.45, true), 2.6, -4.5).add(S(2.6, 0.45, -4.5, 0.3, 0.03, 0.4, C.yellow, G));
  b.add(S(3, 0, -6.2, 0.55, 0.45, 0.55, K.rose, sh('round')), S(3, 0.45, -6.45, 0.55, 0.6, 0.12, K.rose, sh('round', G)), S(3, 1.25, -6.3, 0.6, 0.5, 0.6, K.chrome, sh('dome', G)), S(3, 0, -6.72, 0.06, 1.5, 0.06, K.chrome, G));
  b.add(S(-0.4, 0, B + 0.4, 1.4, 0.9, 0.7, C.trim), S(-0.4, 0.88, B + 0.4, 0.8, 0.03, 0.44, K.sky, sh('round', G)), S(-0.4, 0.9, B + 0.14, 0.06, 0.3, 0.06, K.chrome, G), S(1.2, 0, B + 0.3, 0.5, 1.2, 0.4, C.wood), S(1.2, 1.2, B + 0.3, 0.42, 0.2, 0.36, C.metalDark, G), S(1.2, 1.24, B + 0.49, 0.3, 0.12, 0.02, C.portal, IL));
  for (const z of [-2.5, -5.5]) b.fit(strip(2.5), 0.6, z, 0, F + H);
  // The pole by the door.
  const pole: Block[] = [P(0, 0.3, 0, 0.3, 0.2, 0.3, K.chrome, sh('cyl')), P(0, 0.5, 0, 0.24, 1.3, 0.24, C.trim, sh('cyl')), P(0, 1.8, 0, 0.3, 0.26, 0.3, K.chrome, sh('sphere', G))];
  for (let i = 0; i < 6; i++) pole.push(P(0, 0.56 + i * 0.21, 0, 0.26, 0.1, 0.26, i % 2 ? C.blue : C.red, sh('cyl', G)));
  b.out(pole, 3.55, 0.3);
  // The comb standing on its teeth, and the scissors.
  b.add(P(-0.9, top + 1.3, -1.3, 4.4, 0.6, 0.3, C.tangerine));
  for (let i = 0; i < 11; i++) b.add(P(-2.95 + i * 0.41, top, -1.3, 0.18, 1.3, 0.26, C.tangerine, i % 5 ? G : {}));
  b.add(P(2.7, top + 0.7, -1.3, 0.2, 2.3, 0.1, K.chrome), P(3.05, top + 0.7, -1.3, 0.2, 2.3, 0.1, K.chrome, G), P(2.55, top, -1.3, 0.5, 0.8, 0.12, C.red, sh('sphere')), P(3.2, top, -1.3, 0.5, 0.8, 0.12, C.red, sh('sphere', G)));
  return b.nook('Barber chairs', -0.6, -3.9);
}

/** A giant envelope facing +z on two posts: a fold, a seal, a stamp, an address nobody can read. */
function envelope(): Block[] {
  return [
    P(-1.3, 0, 0, 0.2, 0.9, 0.2, C.metalDark), P(1.3, 0, 0, 0.2, 0.9, 0.2, C.metalDark), P(0, 0.9, 0, 4.2, 2.6, 0.3, K.paper), P(0, 0.9, 0.16, 4.2, 1.4, 0.04, K.manila, sh('prismZ', G)), P(0, 3.36, 0.16, 4.2, 0.14, 0.04, K.manila, G),
    P(0, 2.05, 0.18, 0.5, 0.5, 0.06, C.red, sh('sphere', G)), P(1.5, 2.7, 0.17, 0.6, 0.6, 0.04, C.teal, GL), P(-1.2, 2.9, 0.17, 1.2, 0.08, 0.04, K.ink, G), P(-1.35, 2.7, 0.17, 0.9, 0.08, 0.04, K.ink, G),
  ];
}

/** The post office: brass boxes down one wall, a counter of three positions, and through the hatch the sorting room with its pigeonholes, parcels and sacks. Two envelopes on the roof, four pillar boxes outside. */
function postOffice(r: Rng): Biz {
  const b = new Biz('Post office', 14, 11), { L, R, B } = b, MAIL = [K.paper, K.manila, C.trim, K.sky, K.rose] as const;
  b.shell(r, { wall: C.wallCream, inner: K.cream, leaf: C.red, trim: C.stone, H: 3.5, doors: [{ x: -3, w: 2 }], wins: [{ x: 2.6, w: 4.4, sill: 0.8 }, { x: -5.8, w: 1, sill: 0.8 }], back: [{ x: 5.2, w: 1.4 }], sign: C.red, ink: C.trim, crown: 'step' });
  const H = b.H, top = b.top;
  b.add(P(0, F + 3.1, 0.02, 14.04, 0.16, 0.04, C.red, G));
  // The public hall: boxes with little doors, a desk to write at, a stamp machine, things to wrap a parcel in.
  b.fit(drawers(4.4, 2.1, K.brass, 7), L + 0.27, -2.8, 1).fit(table(2.4, 0.6, C.wood, 1.05), 2.6, -0.75).fit(shelf(r, 1.4, 1.8, BOXES, false, 0.4, C.wood), L + 0.22, -5.9, 1).fit(plant(1), R - 0.5, -0.8).fit(bin(), -0.7, -0.6);
  for (let i = 0; i < 5; i++) b.add(S(L + 0.53, 0.2, -4.6 + i * 0.9, 0.02, 1.9, 0.03, K.ink, G));
  b.add(S(0.5, 0, -0.5, 0.6, 1.5, 0.4, C.red), S(0.5, 0.9, -0.71, 0.36, 0.3, 0.02, C.lamp, IL), S(2, 1.05, -0.75, 0.04, 0.2, 0.04, K.ink, G), S(3.2, 1.05, -0.75, 0.04, 0.2, 0.04, K.ink, G), S(2.6, 1.05, -0.7, 0.3, 0.02, 0.4, K.paper, G));
  // What hangs on the walls: a cork board thick with notices, two stamp posters and the rates. A rope keeps the queue off the boxes, and a scale waits for parcels.
  const notices = [...picture(1.9, 1.15, K.peg, C.wood), ...Array.from({ length: 9 }, (_, i) => P(-0.72 + (i % 5) * 0.36 + r.range(-0.04, 0.04), 0.12 + (i > 4 ? 0.55 : 0) + r.range(0, 0.1), 0.06, r.range(0.22, 0.3), r.range(0.28, 0.4), 0.012, r.pick(MAIL), G)), P(0.5, 0.95, 0.07, 0.07, 0.07, 0.03, C.red, sh('sphere', G))];
  const stamp = (paper: number, ink: number): Block[] => [...picture(0.95, 1.3, paper, C.trim), P(0, 0.45, 0.06, 0.6, 0.7, 0.012, ink, G), P(0, 0.62, 0.07, 0.34, 0.34, 0.012, C.trim, sh('sphere', G)), P(0, 0.14, 0.06, 0.7, 0.07, 0.012, K.ink, G), P(0, 0.26, 0.06, 0.5, 0.05, 0.012, K.ink, G)];
  b.fit(notices, R - 0.1, -2.9, 3, F + 1.05).fit(stamp(K.paper, C.teal), R - 0.1, -5.1, 3, F + 1.1).fit(stamp(K.butter, C.red), -2.65, -6.5, 0, F + 1.1);
  b.fit([P(0, 0, 0, 1.3, 1.7, 0.03, K.navy, G), ...Array.from({ length: 6 }, (_, i) => P(-0.1, 0.2 + i * 0.24, 0.02, 0.9, 0.05, 0.012, C.trim, G)), ...Array.from({ length: 6 }, (_, i) => P(0.5, 0.2 + i * 0.24, 0.02, 0.14, 0.05, 0.012, C.yellow, G))], -5.8, -6.5, 0, F + 1.1);
  b.add(S(-1.1, 0, -3.6, 0.1, 0.92, 1.5, K.brass, { ghost: false }), S(-1.1, 0.74, -3.6, 0.07, 0.1, 1.44, C.red, G), S(-1.1, 0, -4.3, 0.3, 0.05, 0.3, K.brass, sh('cyl', G)), S(-1.1, 0, -2.9, 0.3, 0.05, 0.3, K.brass, sh('cyl', G)), S(-1.1, 0.92, -4.3, 0.14, 0.14, 0.14, K.brass, sh('sphere', G)), S(-1.1, 0.92, -2.9, 0.14, 0.14, 0.14, K.brass, sh('sphere', G)));
  b.add(S(6.2, 1.05, -5, 0.5, 0.1, 0.4, C.metalDark, G), S(6.2, 1.15, -5, 0.44, 0.03, 0.34, K.chrome, G), S(6.2, 1.15, -5.17, 0.2, 0.26, 0.04, C.metalDark, G), S(6.2, 1.3, -5.14, 0.14, 0.14, 0.02, K.paper, sh('sphere', G)), S(6.2, 1.18, -4.98, 0.26, 0.16, 0.2, K.manila, G));
  // The counter and the hatch over it.
  b.fit(counter(8.6, K.navy, C.wood), 2.4, -5).part('x', -6.6, L, R, K.cream, [{ x: -4.6, w: 1.4 }, { x: 2.4, w: 7.6, sill: 1.1, top: 2.4 }]);
  for (const [i, x] of [-0.4, 2.4, 5.2].entries()) b.fit(till(), x + 0.6, -5.1).add(S(x - 0.5, 1.05, -5, 0.5, 0.06, 0.4, C.metal, G), S(x - 0.5, 1.11, -5, 0.36, 0.24 - i * 0.06, 0.3, BOXES[i], G), S(x + 1.4, 1.05, -4.75, 0.06, 1.1, 0.06, K.brass, G));
  b.keeper(1, -5.9).keeper(4, -5.9).add(S(2.4, 2.15, -4.75, 8.6, 0.06, 0.06, K.brass, G), S(-1.84, 1.05, -4.75, 0.06, 1.1, 0.06, K.brass, G));
  // The sorting room.
  b.fit(shelf(r, 6, 2.2, MAIL, false, 0.4, C.wood, 0.45), -2.6, B + 0.22).add(S(0, 0, -8.5, 2.6, 0.9, 1, C.wood), S(-0.7, 0.9, -8.5, 0.6, 0.14, 0.7, C.red, G), S(0.2, 0.9, -8.5, 0.6, 0.1, 0.7, C.blue, G), S(0.9, 0.9, -8.3, 0.4, 0.05, 0.26, K.paper, G));
  b.fit(pile(r, 4), 2.6, -10).fit(sack(C.wallSage, 1.3), -5.9, -8).fit(sack(C.wallSage, 1.1), -5.2, -7.5).fit(sack(C.wallSage, 1.2), 4.2, -7.6).fit(crate(1.1, K.manila), 6, -8.2);
  b.add(S(5.9, 0.12, -9.9, 0.9, 0.8, 0.6, C.metal), S(5.9, 0.92, -9.9, 0.7, 0.3, 0.44, K.manila, G), S(5.9, 0, -9.9, 0.7, 0.12, 0.4, K.ink, G));
  for (const [x, z] of [[-3, -3], [3, -3], [-2, -8.6], [3.5, -8.6]]) b.fit(strip(3), x, z, 0, F + H);
  b.add(...at(envelope(), -2.2, -1.2, 0, top), ...at(envelope(), R - 0.9, -5.5, 1, top));
  for (const [i, x] of [-1.3, -0.4, 5.5, 6.3].entries()) b.out(postBox([C.red, C.blue, C.yellow, C.red][i]), x, 0.3);
  return b.roofJunk(r, 1, 4).nook('Sorting room', -3, -8.2);
}

/** The library: an issue desk under an atrium hung with planets, stacks at the back, a corner for small readers, and a gallery of desks upstairs. Two owls at the door, an open book on the roof. */
function library(r: Rng): Biz {
  const b = new Biz('Library', 19.2, 12), { L, B } = b;
  b.shell(r, {
    wall: C.wallYellow, inner: K.cream, floor: C.floorWood, trim: C.stone, leaf: C.roofTeal, H: 3.4, up: 3, holes: [[-3, 3, -6.4, -2.4], b.well(1, -2.4, 3.4)], doors: [{ x: 0, w: 2.4, top: 2.7 }],
    wins: [{ x: -5.4, w: 4.4, sill: 0.8, top: 2.8 }, { x: 5.4, w: 4.4, sill: 0.8, top: 2.8 }], upWins: [{ x: -6.4, w: 2.4 }, { x: -2.2, w: 2.4 }, { x: 2.2, w: 2.4 }, { x: 6.4, w: 2.4 }], sign: C.roofTeal, ink: K.cream, parapet: 0.7,
  });
  const H = b.H, top = b.top, U = b.up, V = lift(U);
  b.stair(1, -2.4).fit(counter(3.2, C.woodDark, C.wood), 0, -4.6).fit(till(), 1, -4.6).keeper(0, -5.4).add(S(-0.8, 1.05, -4.6, 0.4, 0.24, 0.3, BOOKS[0], G), S(-0.8, 1.29, -4.6, 0.36, 0.08, 0.28, BOOKS[4], G));
  for (const x of [-6.6, -3.4, -0.2, 3]) b.fit(shelf(r, 4.2, 2.1, BOOKS, true, 0.7, C.woodDark, 1.5), x, -9.2, 1);
  // A reading table with green lamps; the catalogue; a corner with a rug and bean bags.
  b.fit(table(2.6, 1.1, C.woodDark), -6, -2.6).fit(chair(C.wood), -6.7, -3.5).fit(chair(C.wood), -5.3, -3.5).fit(chair(C.wood), -6.7, -1.7, 2).fit(chair(C.wood), -5.3, -1.7, 2).fit(drawers(2, 1.3, C.woodDark, 5), 5.8, B + 0.27).fit(plant(1.1), L + 0.5, -5.4);
  for (const x of [-6.6, -5.4]) b.add(S(x, 0.75, -2.6, 0.06, 0.3, 0.06, K.brass, G), S(x, 1.05, -2.6, 0.4, 0.12, 0.2, K.felt, sh('round', IL)));
  b.add(S(4.6, 0.01, -3, 4.2, 0.012, 3.2, C.yellow, sh('round', G)), S(3.6, 0, -2.4, 0.75, 0.5, 0.75, C.red, sh('sphere')), S(5.2, 0, -3.6, 0.75, 0.5, 0.75, C.teal, sh('sphere')), S(6.2, 0, -2.2, 0.7, 0.45, 0.7, C.violet, sh('sphere')), S(4.4, 0.02, -3, 0.4, 0.06, 0.3, BOOKS[1], G));
  b.fit(shelf(r, 2.4, 0.9, TOYS, false, 0.35, C.red, 0.5), 5.4, -0.45, 2).fit(desk(1.4, C.woodDark), 5.9, -7.4, 3).fit(chair(C.wood), 5, -7.4, 1);
  for (const [x, z] of [[-6, -3], [5, -3], [-5, -9], [1.4, -9]]) b.fit(strip(3), x, z, 0, F + H);
  // Upstairs: a rail round the atrium, desks under the windows, more shelves, a telescope, a stone that fell on the town.
  b.add(V(0, 0, -2.36, 6, 1, 0.08, C.glass), V(0, 0, -6.44, 6, 1, 0.08, C.glass), V(-3.04, 0, -4.4, 0.08, 1, 4, C.glass), V(3.04, 0, -4.4, 0.08, 1, 4, C.glass));
  for (const [i, [y, x, z, s]] of [[0.5, -1.2, -3.6, 0.7], [1.1, 0.9, -4.8, 0.5], [0.2, 0.4, -3.4, 0.36], [0.8, -1.6, -5.4, 0.3], [1.5, -0.2, -4.4, 0.9]].entries()) b.add(V(x, 3 - y - s, z, s, s, s, [C.tangerine, C.teal, C.red, C.trim, C.yellow][i], sh('sphere', i === 4 ? GL : G)), V(x, 3 - y, z, 0.02, y, 0.02, K.ink, G));
  for (const x of [-6.4, 6.4]) b.fit(desk(1.5, C.woodDark), x, -0.7, 2, U).fit(chair(C.wood), x, -1.5, 0, U);
  b.fit(shelf(r, 7, 2, BOOKS, false, 0.4, C.woodDark, 1.5), -4.6, B + 0.22, 0, U).fit(shelf(r, 5, 2, BOOKS, false, 0.4, C.woodDark, 1.5), 2.6, B + 0.22, 0, U).fit(sofa(1.8, C.roofTeal), -8.6, -6, 1, U).fit(table(0.8, 0.8, C.woodDark, 0.5, true), -7.3, -6, 0, U);
  b.add(V(-5.4, 0, -8.4, 0.9, 1, 0.9, C.woodDark), V(-5.4, 1, -8.4, 0.8, 0.6, 0.8, K.sky, GL), V(-5.4, 1.02, -8.4, 0.4, 0.3, 0.36, C.lime, sh('sphere', GL)), V(5.6, 0, -4.2, 0.5, 0.06, 0.5, K.brass, sh('cyl', G)), V(5.6, 0, -4.2, 0.06, 1.2, 0.06, K.brass, G), V(5.6, 1.2, -4, 0.2, 0.2, 1.1, K.brass, sh('round', G)));
  for (const [x, z] of [[-6, -9], [2, -9], [-6, -1.6], [6, -1.6]]) b.fit(strip(3), x, z, 0, U + 3);
  // Outside: owls on plinths, the open book, a glass lantern over the atrium.
  for (const s of [-1, 1]) b.out([P(0, 0, 0, 0.5, 0.7, 0.5, C.stone), P(0, 0.7, 0, 0.42, 0.55, 0.36, C.roofBrown, sh('sphere', G)), P(0, 1.1, 0.02, 0.36, 0.34, 0.32, C.roofBrown, sh('sphere', G)), P(-0.08, 1.26, 0.17, 0.1, 0.1, 0.03, C.yellow, sh('sphere', GL)), P(0.08, 1.26, 0.17, 0.1, 0.1, 0.03, C.yellow, sh('sphere', GL))], s * 1.75, 0.34);
  b.add(P(0, top + 0.5, -1.2, 5.2, 3.1, 0.2, C.roofRed), P(-1.25, top + 0.65, -1.05, 2.3, 2.8, 0.14, K.paper, G), P(1.25, top + 0.65, -1.05, 2.3, 2.8, 0.14, K.paper, G), P(0.3, top + 0.4, -0.96, 0.16, 1.4, 0.04, C.red, G), P(-1.8, top, -1.2, 0.2, 0.5, 0.2, C.metalDark), P(1.8, top, -1.2, 0.2, 0.5, 0.2, C.metalDark));
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.add(P(s * 1.25, top + 1.2 + i * 0.5, -0.97, 1.7 - (i % 2) * 0.4, 0.1, 0.03, K.ink, G));
  b.add(P(0, top, -5.6, 6.6, 0.4, 4.6, C.stone), P(0, top + 0.4, -5.6, 6, 1.4, 4, K.sky, sh('prismX', { glow: true })));
  return b.nook('Library stacks', -1.8, -9.2).nook('Study gallery', -6, -4, U);
}

/** The coffee shop: a pavilion on the green with windows on three sides, a counter and its machine, a sofa, a bar to sit at in the window. A cup on the roof. */
function coffeeShop(r: Rng): Biz {
  const b = new Biz('Coffee shop', 6, 9), { L, B } = b;
  b.shell(r, { wall: K.cocoa, inner: K.cream, floor: C.floorWood, leaf: K.cream, doors: [{ x: 1.2, w: 1.6 }], wins: [{ x: -1.2, w: 2.4, sill: 0.9 }], right: [{ x: -3.4, w: 3, sill: 0.8 }], awn: K.cream, stripe: K.cocoa, sign: K.cream, ink: K.cocoa });
  const H = b.H, top = b.top;
  b.add(S(-1.2, 1, -0.5, 2.4, 0.06, 0.45, C.wood), S(-1.2, 0, -0.34, 2.2, 1, 0.06, C.wood, G)).fit(stool(K.cocoa, 0.7), -1.8, -1).fit(stool(K.cocoa, 0.7), -0.6, -1);
  b.fit(counter(3.6, K.cocoa, C.wood), -0.8, -5.6).fit(till(), 0.5, -5.6).keeper(-0.8, -6.5).add(S(-2, 1.05, -5.6, 0.8, 0.5, 0.5, K.chrome, G), S(-2, 1.25, -5.34, 0.5, 0.08, 0.03, C.red, IL), S(-0.6, 1.05, -5.55, 0.5, 0.04, 0.5, C.trim, sh('cyl', G)), S(-0.6, 1.09, -5.55, 0.44, 0.34, 0.44, K.sky, sh('dome', G)), S(-0.6, 1.09, -5.55, 0.3, 0.14, 0.3, K.crust, sh('cyl', G)));
  b.fit(shelf(r, 4, 2, [K.cocoa, K.cream, C.rust, K.amber], false, 0.35, C.wood, 0.4), -0.5, B + 0.2).fit(sack(K.crustDark, 1.1), 2.2, -8).fit(sack(K.crustDark), 2.3, -7.2).fit(menu(r, 2.4, 0.7), -0.8, B + 0.4, 0, F + 2.4);
  b.fit(sofa(1.8, C.rust), L + 0.45, -2.9, 1).fit(table(0.6, 0.6, C.woodDark, 0.45, true), -1.3, -2.9).fit(table(0.7, 0.7, C.trim, 0.75, true), 1.9, -3.3).fit(chair(C.wood), 1.9, -4).fit(chair(C.wood), 1.2, -3.3, 1);
  b.add(S(-1.3, 0.45, -2.9, 0.12, 0.1, 0.12, C.trim, sh('cyl', G)), S(1.9, 0.75, -3.3, 0.12, 0.1, 0.12, C.trim, sh('cyl', G)));
  for (const x of [-1.6, 0]) b.fit(pendant(K.amber, 0.8, 0.4), x, -5.6, 0, F + H);
  b.fit(pendant(K.amber, 0.9, 0.5), 0, -2.6, 0, F + H);
  // The cup, its saucer, the steam.
  b.add(P(0, top, -2.4, 2.6, 0.2, 2.6, C.trim, sh('cyl')), P(0, top + 0.2, -2.4, 1.8, 1.5, 1.8, C.trim, sh('cyl')), P(0, top + 1.66, -2.4, 1.6, 0.06, 1.6, K.cocoa, sh('cyl', G)), P(1.1, top + 0.6, -2.4, 0.5, 0.8, 0.25, C.trim, sh('round', G)));
  for (const [x, y, s] of [[0.1, 2, 0.6], [-0.2, 2.7, 0.45], [0.2, 3.3, 0.3]]) b.add(P(x, top + y, -2.4, s, s, s, K.paper, sh('sphere', G)));
  return b.nook('Coffee counter', 0.6, -4.4);
}

// --- The civic end, the south end, the edge of town ----------------------------

/** A flag on a pole. */
const flag = (color: number, h = 2.4): Block[] => [P(0, 0, 0, 0.08, h, 0.08, K.brass, sh('cyl', G)), P(0.4, h - 0.6, 0, 0.75, 0.5, 0.04, color, G), P(0, 0, 0, 0.3, 0.08, 0.3, K.brass, sh('cyl', G))];
/** A framed portrait of somebody with a head and a collar. */
const portrait = (skin: number, coat: number): Block[] => [...picture(0.7, 0.9, K.slate, K.brass), P(0, 0.45, 0.055, 0.3, 0.32, 0.02, skin, sh('sphere', G)), P(0, 0, 0.055, 0.56, 0.44, 0.02, coat, sh('dome', G))];

/** The town hall: a lobby with a grand stair, the council chamber, the registry and its number machine, and upstairs the records and the mayor's office. A portico and a clock tower that is right twice a day. */
function townHall(r: Rng): Biz {
  const b = new Biz('Town hall', 26, 14), { R, B } = b, len = reach(3.85);
  b.shell(r, {
    wall: C.trim, inner: K.plaster, trim: C.stone, leaf: C.roofRed, H: 3.6, up: 3.2, holes: [[-1.3, 1.3, -4.2 - len, -4.2]], doors: [{ x: 0, w: 2.6, top: 2.8 }],
    wins: [{ x: -4, w: 2, sill: 0.8 }, { x: 4, w: 2, sill: 0.8 }, { x: -9, w: 3.4, sill: 0.8 }, { x: 9, w: 3.4, sill: 0.8 }], upWins: [{ x: -9, w: 3 }, { x: -3.6, w: 2 }, { x: 3.6, w: 2 }, { x: 9, w: 3 }], parapet: 0.7,
  });
  const H = b.H, U = b.up, top = b.top, V = lift(U);
  // Portico, pediment, flags; the clock tower.
  b.add(P(0, 0, 1.5, 11.6, F, 3, C.stone), P(0, top - 0.5, 1.55, 11.6, 0.5, 3.1, C.stone), P(0, top, 1.55, 11.6, 2, 3.1, C.trim, sh('prismZ')), P(0, top + 0.5, 3.12, 1.2, 1.2, 0.08, C.roofRed, sh('sphere', G)));
  for (const x of [-5, -1.9, 1.9, 5]) b.add(P(x, F, 2.5, 0.7, top - 0.5 - F, 0.7, C.trim, sh('cyl')), P(x, F, 2.5, 0.95, 0.3, 0.95, C.stone));
  for (const s of [-1, 1]) b.add(...at(flag(s > 0 ? C.teal : C.tangerine, 3.4), s * 3.4, 0.3, 0, F));
  b.add(P(0, top, -5, 4.2, 5, 4.2, C.trim), P(0, top + 5, -5, 4.8, 0.3, 4.8, C.stone), P(0, top + 5.3, -5, 4.2, 2.2, 4.2, C.roofTeal, sh('dome')), P(0, top + 7.4, -5, 0.2, 1.6, 0.2, K.brass, sh('cyl', G)));
  b.add(P(0, top + 2.4, -2.86, 2.4, 2.4, 0.1, C.lamp, sh('sphere', GL)), P(0, top + 3.55, -2.8, 0.1, 0.9, 0.04, K.ink, G), P(0.3, top + 3.55, -2.8, 0.6, 0.1, 0.04, K.ink, G));
  // The lobby: a desk to ask at, a model of the town under glass, benches, the mayors along the walls, the stair with a rail round its well.
  b.add(...flight(0, -4.2, 0, -1, F, U, 2.4, C.stone), V(-1.34, 0, -4.2 - len / 2, 0.08, 1, len, C.glass), V(1.34, 0, -4.2 - len / 2, 0.08, 1, len, C.glass), V(0, 0, -4.16, 2.76, 1, 0.08, C.glass), S(0, 0.02, -2.2, 2.2, 0.012, 3.8, K.velvet, G));
  b.part('z', -5.1, B, -T, K.plaster, [{ x: -2.4, w: 1.6 }], H).part('z', 5.1, B, -T, K.plaster, [{ x: -6.2, w: 1.6 }], H);
  b.fit(counter(2.4, C.woodDark, C.stone), -3.2, -5.6, 1).keeper(-4.1, -5.6, Math.PI / 2).fit(seat(2.2, C.woodDark), 4.7, -2.6, 3).fit(plant(1.2), -4.4, -1).fit(plant(1.2), 4.4, -9.4);
  b.add(S(3.2, 0, -9.6, 2.2, 0.8, 1.6, C.woodDark), S(3.2, 0.8, -9.6, 2.1, 0.05, 1.5, C.grass, G), S(3.2, 0.85, -9.6, 2.1, 0.5, 1.5, K.sky, { ghost: true }));
  for (const [i, [x, z]] of [[2.6, -9.9], [3.1, -9.3], [3.7, -9.8], [3.5, -9.2]].entries()) b.add(S(x, 0.85, z, 0.24, 0.14 + (i % 2) * 0.1, 0.2, [C.wallTeal, C.wallBrick, C.wallYellow, C.wallPink][i], G));
  for (const [i, z] of [-8, -9.6, -11.2].entries()) b.fit(portrait([C.skin1, C.skin2, C.lime][i], [K.navy, C.roofRed, K.ink][i]), -5.02, z, 1, F + 1.4);
  b.fit(pendant(K.brass, 1.4, 1.2), 0, -2.2, 0, F + H);
  // The council chamber: benches for the public, two rows of desks, the dais.
  for (const z of [-1.8, -3.2]) b.fit(seat(3, C.woodDark), -9.4, z, 2);
  for (const s of [-1, 1]) { b.add(S(-9 + s * 2.3, 0, -7.4, 0.7, 0.8, 4.4, C.wood)); for (let i = 0; i < 3; i++) b.fit(chair(K.velvet, C.woodDark), -9 + s * 3.05, -6 - i * 1.4, s > 0 ? 3 : 1); }
  b.add(S(-9, 0, -12.3, 6.4, 0.3, 2.6, C.woodDark), S(-9, 0.3, -11.7, 4.6, 0.85, 0.6, C.wood), S(-9, 1.15, -11.7, 0.3, 0.1, 0.2, C.woodDark, G), S(-9, 0, -8.6, 0.5, 1.1, 0.4, C.woodDark)).fit(flag(C.teal), -11.9, -13, 0, F + 0.3).fit(flag(C.tangerine), -6.1, -13, 0, F + 0.3);
  for (const x of [-10.4, -9, -7.6]) b.fit(chair(K.velvet, C.woodDark), x, -12.7, 0, F + 0.3);
  // The registry: take a number.
  b.fit(counter(6, K.navy, C.wood), 9.4, -7, 3).keeper(10.4, -7, -Math.PI / 2).fit(drawers(5, 1.8, C.metal, 4), R - 0.27, -7, 3).fit(till(), 9.4, -5.4, 3);
  for (let i = 0; i < 3; i++) b.fit(chair(K.sky), 5.55, -9 - i * 0.9, 1);
  b.add(S(6, 0, -4.4, 0.4, 1.2, 0.4, C.red), S(6, 1.2, -4.4, 0.3, 0.2, 0.3, K.paper, G), S(9.05, 2.3, -7, 0.06, 0.4, 0.9, K.ink, G), S(9.01, 2.36, -7, 0.02, 0.28, 0.7, C.red, IL), S(8, 0, -1, 1, 1.1, 0.7, C.wallGrey), S(8, 1.1, -1, 0.9, 0.06, 0.6, K.ink, G));
  b.fit(plant(1), 12, -1).fit(strip(3), -9, -4, 0, F + H).fit(strip(3), -9, -10, 0, F + H).fit(strip(3), 9, -4, 0, F + H).fit(strip(3), 9, -10, 0, F + H);
  // Upstairs: records to the left, the mayor to the right.
  b.part('z', -5.1, B, -T, K.plaster, [{ x: -2.2, w: 1.6 }], 3.2, U).part('z', 5.1, B, -T, K.plaster, [{ x: -2.2, w: 1.6 }], 3.2, U);
  for (const x of [-11, -8.6]) b.fit(shelf(r, 5, 2, BOXES, true, 0.7, C.metalDark, 1.4), x, -9.6, 1, U);
  b.fit(table(1.8, 0.9, C.wood), -7.4, -3.4, 0, U).fit(chair(C.wood), -7.4, -4.2, 0, U).fit(pile(r, 3), -11, -1.2, 0, U).fit(seat(2, C.woodDark), 0, -0.6, 2, U);
  for (const [i, x] of [-3.4, 3.4].entries()) b.fit(portrait(C.skin1, [C.hedge, K.plum][i]), x, B + 0.02, 0, U + 1.3);
  b.fit(desk(2.2, C.woodDark), 9.4, -11, 2, U).fit(chair(K.velvet, C.woodDark), 9.4, -12, 0, U).fit(chair(K.velvet, C.woodDark), 8.7, -9.9, 2, U).fit(chair(K.velvet, C.woodDark), 10.1, -9.9, 2, U).fit(sofa(2.2, K.velvet), R - 0.5, -5, 3, U).fit(flag(C.teal), 11.8, -13, 0, U);
  b.add(V(9, 0.01, -8, 5, 0.012, 6, K.carpet, sh('round', G)), V(6, 0, -12.8, 0.7, 1, 0.7, C.woodDark), V(6, 1, -12.8, 0.6, 0.5, 0.6, K.sky, GL), V(6, 1.1, -12.8, 0.4, 0.14, 0.1, K.brass, sh('round', GL)), V(6.6, 0, -1, 0.3, 0.9, 0.3, C.woodDark, sh('cyl')), V(6.6, 0.9, -1, 0.55, 0.55, 0.55, C.teal, sh('sphere', G)));
  b.fit(portrait(C.skin2, K.navy), 9.4, B + 0.02, 0, U + 1.4);
  for (const [x, z] of [[-9, -4], [-9, -10], [0, -1.8], [9, -4], [9, -10], [0, -11.6]]) b.fit(strip(3), x, z, 0, U + 3.2);
  return b.nook('Council chamber', -9, -5).nook('Registry', 7.4, -6.4).nook('Mayor\'s office', 8, -6, U).nook('Town records', -7, -6, U);
}

/** A shopping trolley, handle towards -z. */
const trolley = (): Block[] => [P(0, 0.25, 0, 0.55, 0.55, 0.9, C.metal), P(0, 0.85, -0.5, 0.55, 0.05, 0.06, C.red, G), P(0, 0, 0.3, 0.4, 0.25, 0.12, K.ink, G), P(0, 0, -0.3, 0.4, 0.25, 0.12, K.ink, G)];

/** Bulk & Sundry: aisles, produce, a wall of fridges, freezers, a deli counter, four checkouts, a store room with a forklift, and a trolley on the roof you could park a car in. */
function supermarket(r: Rng): Biz {
  const b = new Biz('Supermarket', 44, 24), { L, R } = b;
  b.shell(r, { wall: C.wallCream, inner: K.cream, leaf: C.red, H: 4.2, doors: [{ x: -6.4, w: 3.2, top: 2.8, open: true }], wins: [{ x: 6.5, w: 14, sill: 1, top: 3 }, { x: -15.5, w: 8, sill: 1, top: 3 }], back: [{ x: 14, w: 3, top: 3, open: true }], sign: C.red, ink: C.trim, parapet: 1.5 });
  const H = b.H, top = b.top;
  b.add(P(-6.4, F + 3.2, 1.8, 8, 0.3, 3.6, C.red), P(-10, 0, 3.3, 0.25, F + 3.2, 0.25, C.metal, sh('cyl')), P(-2.8, 0, 3.3, 0.25, F + 3.2, 0.25, C.metal, sh('cyl')), P(0, F + 3.6, 0.03, 44.04, 0.3, 0.05, C.red, G));
  // The front: a dark base, piers between the windows with a band over them, offers pasted in the glass, planters under the sills.
  const pier = shade(C.wallCream, -0.1), baseC = shade(C.wallCream, -0.26);
  for (const [a, e] of [[L, -8.2], [-4.6, R]] as const) b.add(P((a + e) / 2, F, 0.03, e - a, 0.5, 0.06, baseC, DG), P((a + e) / 2, F + 0.5, 0.04, e - a, 0.07, 0.08, C.trim, DG));
  for (const x of [L + 0.3, -10.9, -1.5, 14.3, 18, R - 0.3]) b.add(P(x, F, 0.06, 0.6, 3.4, 0.12, pier, DG), P(x, F, 0.07, 0.74, 0.6, 0.14, baseC, DG), P(x, F + 3.2, 0.07, 0.74, 0.22, 0.14, C.trim, DG));
  for (const [x0, x1] of [[-0.5, 13.5], [-19.5, -11.5]] as const) {
    for (let x = x0 + 2; x < x1 - 0.5; x += 2) b.add(P(x, F + 1, 0.02, 0.08, 2, 0.1, C.trim, DG));
    for (let x = x0 + 1, i = 0; x < x1 - 0.5; x += 4, i++) b.add(P(x, F + 1.5, 0.06, 1.3, 0.9, 0.02, [C.yellow, C.red, C.trim][i % 3]!, DG), P(x, F + 1.95, 0.075, 0.9, 0.24, 0.02, [C.red, C.trim, C.red][i % 3]!, DG), P(x - 0.2, F + 1.62, 0.075, 0.5, 0.1, 0.02, K.ink, NEAR), P(x + 0.3, F + 1.62, 0.075, 0.3, 0.2, 0.02, K.ink, NEAR));
    for (let x = x0 + 1.6; x < x1 - 1; x += 3.6) b.add(P(x, 0, 0.5, 2.4, 0.5, 0.6, C.stone, DT), P(x - 0.6, 0.42, 0.5, 0.9, 0.6, 0.5, C.hedge, sh('sphere', DG)), P(x + 0.5, 0.42, 0.5, 1, 0.5, 0.5, C.leafAlt, sh('sphere', DG)), P(x + 0.1, 0.5, 0.62, 0.16, 0.2, 0.16, C.pink, NEAR), P(x - 0.2, 0.5, 0.36, 0.16, 0.24, 0.16, C.yellow, NEAR));
  }
  // Trolleys, a tower of tins on offer, flowers, four checkouts with their lights.
  for (let i = 0; i < 5; i++) b.fit(trolley(), -13.6 + i * 0.62, -1.3, 2);
  for (let i = 0; i < 3; i++) b.add(S(-6.4, i * 0.5, -6, 1.6 - i * 0.5, 0.5, 1.6 - i * 0.5, [C.red, C.yellow, C.red][i], sh('cyl', i ? G : {})));
  for (const [i, x] of [-9.6, -9, -8.4].entries()) b.fit(bucket([C.pink, C.yellow, C.red][i]), x, -3.2);
  for (const [i, x] of [1, 4.4, 7.8, 11.2].entries()) {
    b.add(S(x, 0, -3.6, 0.9, 0.9, 2.6, C.trim), S(x, 0.9, -3.9, 0.6, 0.02, 1.8, K.ink, G), S(x - 0.5, 0, -4.4, 0.08, 2.2, 0.08, C.metal, G), S(x - 0.5, 2.2, -4.4, 0.4, 0.4, 0.1, i === 2 ? C.red : C.lime, IL)).fit(till(0.9), x, -2.7, 1);
    if (i < 2) b.keeper(x + 0.9, -3.4, -Math.PI / 2);
  }
  // Six gondolas with a sign hung over each aisle.
  for (const [i, x] of [-9, -5, -1, 3, 7, 11].entries()) b.fit(shelf(r, 10, 1.7, GOODS, true, 1, C.trim, 2.2), x, -12.5, 1).add(S(x + 2, H - 0.7, -8, 1.4, 0.5, 0.06, TOYS[i], IL));
  // Produce down the left, fridges down the right, freezers, the deli, bread.
  b.add(S(L + 0.4, 0, -10, 0.8, 1.9, 12, C.trim));
  for (let i = 0; i < 3; i++) b.add(S(L + 0.82, 0.3 + i * 0.5, -10, 0.04, 0.34, 11.6, [C.leafAlt, C.tangerine, C.leaf][i], i === 1 ? IL : G));
  for (const [i, z] of [-6, -10.5, -15].entries()) {
    b.add(S(-16.5, 0, z, 2.6, 0.7, 1.8, C.wood));
    for (let k = 0; k < 6; k++) b.add(S(-17.4 + (k % 3) * 0.9, 0.7, z - 0.4 + Math.floor(k / 3) * 0.8, 0.7, 0.4, 0.6, [C.red, C.tangerine, C.lime, C.yellow, C.violet, C.leafAlt][(k + i * 2) % 6], sh('sphere')));
  }
  for (let i = 0; i < 6; i++) b.fit(fridge(r, 2.2), R - 0.4, -5.2 - i * 2.4, 3);
  for (const z of [-8, -13.5]) b.add(S(16, 0, z, 1.6, 0.9, 3.8, C.trim), S(16, 0.9, z, 1.4, 0.04, 3.6, K.sky, IL));
  b.fit(counter(10, C.red, C.glass), 1, -19.2).keeper(1, -20.1).fit(till(), 5, -19.2).fit(shelf(r, 6, 1.9, BREAD, false, 0.45, C.wood, 1), -16.5, -20.55);
  for (let i = 0; i < 8; i++) b.add(S(-3 + i * 1.1, 1.05, -19.15, 0.6, 0.16, 0.4, [C.red, K.cheese, C.pink, K.cream][i % 4], sh('round', G)));
  // The store room behind, with pallets and a forklift, and the loading door.
  b.part('x', -20.9, L, R, K.cream, [{ x: -11, w: 2 }, { x: 17, w: 1.6 }], H);
  for (const x of [-18, -6, 0, 6]) b.fit(pile(r, 3), x, -22.9);
  b.add(S(10, 0, -22.4, 1, 1.2, 1.7, C.yellow, sh('round')), S(10.9, 0, -22.4, 0.14, 2.2, 1, C.metalDark), S(11.5, 0.1, -22.4, 1, 0.06, 0.9, C.metal, G), S(9.8, 1.2, -22.4, 0.6, 0.5, 0.8, K.ink, G));
  for (const x of [-12, 0, 12]) for (const z of [-5, -12.5, -18]) b.fit(strip(5), x, z, 0, F + H);
  // The trolley on the roof.
  b.add(P(0, top + 1.3, -3, 4.4, 2, 2.6, C.metal), P(0, top + 3.4, -4.5, 4.4, 0.2, 0.3, C.red, G), P(-1, top + 3.3, -3, 1.4, 0.8, 1.2, C.tangerine, G), P(0.9, top + 3.3, -2.8, 1.2, 1.1, 1, C.teal, G), P(0, top + 3.3, -3.6, 0.6, 1.5, 0.5, C.yellow, sh('cyl', G)));
  for (const sx of [-1.6, 1.6]) for (const sz of [-2.2, -3.8]) b.add(P(sx, top, sz, 0.3, 1.3, 0.3, C.metalDark), P(sx, top, sz, 0.36, 0.7, 0.7, K.ink, sh('sphere', G)));
  for (let i = 1; i < 6; i++) b.add(P(-2.2 + i * 0.73, top + 1.4, -1.68, 0.06, 1.8, 0.04, C.metalDark, G));
  return b.roofJunk(r, 3, 8).nook('Supermarket deli', 1, -17.9).nook('Checkouts', 6.1, -6).nook('Store room', -11, -22.2);
}

/** The bowling alley: six lanes with their pins up, ball returns, benches, shoes behind a counter, a snack bar and two machines. A pin and a ball on the roof. */
function bowling(r: Rng): Biz {
  const b = new Biz('Bowling alley', 22, 18), { L } = b;
  b.shell(r, { wall: C.wallViolet, inner: K.night, floor: K.carpet, leaf: C.pink, H: 4, doors: [{ x: -6, w: 2.6 }], wins: [{ x: -9.4, w: 1.6, sill: 0.9 }, { x: 1.5, w: 4.6, sill: 0.9 }], sign: K.ink, ink: C.pink, crown: 'arch', parapet: 1.1 });
  const H = b.H, top = b.top;
  for (let i = 0; i < 6; i++) {
    const x = 0.6 + 1.7 * i;
    b.add(S(x, 0, -10.6, 1.4, 0.12, 11, C.floorWood), S(x, 0.12, -5.3, 1.4, 0.01, 0.08, C.red, G), S(x, 2.9, -5.4, 1.2, 0.6, 0.08, K.ink, G), S(x, 2.96, -5.35, 1, 0.46, 0.02, [C.portal, C.pink][i % 2], IL));
    for (const [px, pz] of [[0, 0], [-0.2, -0.3], [0.2, -0.3], [-0.4, -0.6], [0, -0.6], [0.4, -0.6]]) b.add(S(x + px, 0.12, -15 + pz, 0.13, 0.4, 0.13, C.trim, sh('cyl', G)));
  }
  b.add(S(4.85, 0, -10.6, 10.3, 0.1, 11, K.ink, G), S(4.85, 1.1, -16.9, 10.3, 1.9, 1.2, K.night), S(4.85, 1.9, -16.28, 4, 0.9, 0.03, C.pink, sh('sphere', IL)), S(4.85, 0, -16.9, 10.3, 1.1, 0.6, K.plum), S(-0.4, 0, -10.6, 0.2, 1, 11, K.plum));
  for (const [i, x] of [1.45, 4.85, 8.25].entries()) {
    b.add(S(x, 0, -4.3, 0.5, 0.6, 1.6, K.ink, sh('round')));
    for (let k = 0; k < 3; k++) b.add(S(x, 0.6, -3.8 - k * 0.4, 0.3, 0.3, 0.3, TOYS[(i * 3 + k) % 8], sh('sphere', G)));
    b.fit(seat(2.6, C.pink), x, -2, 2);
  }
  // Shoes, the trophy case, the snack bar, tables, two cabinets.
  b.fit(counter(6, C.red, C.wood), -7.6, -5.4).fit(till(), -5.4, -5.4).keeper(-7.6, -6.3).fit(shelf(r, 6, 2, [C.red, C.blue, K.cream, K.ink], false, 0.4, C.wood, 0.9), -7.6, -7.4);
  b.add(S(-2.4, 0, -0.55, 1.6, 1.9, 0.5, C.woodDark), S(-2.4, 0.5, -0.82, 1.4, 1.3, 0.03, K.sky, IL));
  for (let i = 0; i < 3; i++) b.add(S(-2.9 + i * 0.5, 0.9, -0.84, 0.2, 0.36, 0.03, K.brass, sh('cone', G)));
  b.fit(counter(5, K.chrome, C.red), -8.6, -12.6, 1).keeper(-9.6, -12.6, Math.PI / 2).fit(fridge(r, 1.2), L + 0.4, -16.8, 1).fit(menu(r, 3, 0.8), L + 0.02, -12.6, 1, F + 2.3);
  for (let i = 0; i < 4; i++) b.fit(stool(C.red, 0.7), -7.7, -10.8 - i * 1.2);
  b.add(S(-8.6, 1.05, -11, 0.5, 0.4, 0.4, C.metal, G), S(-8.6, 1.05, -13.6, 0.4, 0.5, 0.4, C.yellow, sh('cyl', G)), S(-8.6, 1.5, -13.6, 0.5, 0.3, 0.5, K.cream, sh('sphere', G)));
  for (const z of [-10.4, -14.4]) b.fit(table(0.9, 0.9, C.trim, 0.75, true), -3.6, z).fit(chair(C.pink), -4.4, z, 1).fit(chair(C.pink), -2.8, z, 3).fit(chair(C.pink), -3.6, z - 0.8);
  b.fit(cabinet(C.violet), -10, -8.05, 2).fit(cabinet(C.teal, C.pink), -8.9, -8.05, 2).fit(plant(1.1), -1.4, -3);
  for (const [x, c] of [[1.45, C.pink], [4.85, C.teal], [8.25, C.pink]]) b.add(S(x, H - 0.12, -10, 0.1, 0.08, 9, c, IL));
  for (const [x, z] of [[-7, -3], [-6, -10], [-6, -15], [4.8, -2.6]]) b.fit(strip(3, K.amber), x, z, 0, F + H);
  // The pin, wearing its two red bands, and the ball.
  b.add(P(-5, top, -3, 1.5, 2, 1.5, C.trim, sh('sphere')), P(-5, top + 1.6, -3, 0.7, 1.2, 0.7, C.trim, sh('cyl')), P(-5, top + 2.5, -3, 1, 1, 1, C.trim, sh('sphere')), P(-5, top + 1.9, -3, 0.74, 0.14, 0.74, C.red, sh('cyl', G)), P(-5, top + 2.25, -3, 0.74, 0.14, 0.74, C.red, sh('cyl', G)));
  b.add(P(-1.6, top, -3, 2.6, 2.6, 2.6, C.violet, sh('sphere')), P(-1.9, top + 1.9, -1.9, 0.3, 0.3, 0.2, K.ink, sh('sphere', G)), P(-1.3, top + 1.9, -1.9, 0.3, 0.3, 0.2, K.ink, sh('sphere', G)), P(-1.6, top + 1.4, -1.74, 0.3, 0.3, 0.2, K.ink, sh('sphere', G)));
  return b.roofJunk(r, 2, 6).nook('Bowling lanes', 4.8, -3.4).nook('Bowling snack bar', -5.6, -12.6);
}

/** The shop at the gas station: a wall of coolers, two aisles of things you only buy on a journey, two machines of coloured ice, and a hot dog on the roof. */
function gasShop(r: Rng): Biz {
  const b = new Biz('Gas station', 12, 8), { L, B } = b;
  b.shell(r, { wall: C.trim, inner: K.sky, leaf: C.blue, H: 3.2, doors: [{ x: 0, w: 2 }], wins: [{ x: -3.6, w: 3.2, sill: 0.7 }, { x: 3.6, w: 3.2, sill: 0.7 }], sign: C.blue, ink: C.trim });
  const H = b.H, top = b.top;
  b.add(P(0, F + 2.8, 0.02, 12.04, 0.3, 0.04, C.tangerine, G));
  b.fit(counter(3, C.blue, C.trim), -3.6, -5.4).fit(till(), -2.8, -5.4).keeper(-3.6, -6.3).fit(shelf(r, 3.4, 1.9, GOODS, false, 0.3, K.ink, 0.5), -3.8, B + 0.17);
  for (const x of [0.2, 1.6, 3, 4.4]) b.fit(fridge(r, 1.3, BOTTLES), x, B + 0.42);
  for (const z of [-2.5, -4.4]) b.fit(shelf(r, 3.2, 1.4, GOODS, true, 0.7, C.trim, 0.8), 2.9, z);
  // Coloured ice, coffee, sausages going round, the papers, a mop.
  b.add(S(L + 0.4, 0, -2.6, 0.7, 0.9, 2.4, C.trim), S(L + 0.4, 0.9, -1.9, 0.5, 0.7, 0.4, C.pink, IL), S(L + 0.4, 0.9, -2.5, 0.5, 0.7, 0.4, C.teal, IL), S(L + 0.4, 0.9, -3.3, 0.4, 0.4, 0.4, K.ink, G), S(L + 0.4, 1.3, -3.3, 0.2, 0.24, 0.2, K.cocoa, sh('cyl', G)));
  b.add(S(-4.6, 1.05, -5.4, 0.6, 0.3, 0.4, C.metal, G), S(-4.6, 1.2, -5.2, 0.5, 0.08, 0.03, C.red, IL), S(1.7, 0, -0.5, 0.8, 0.9, 0.4, C.metalDark), S(1.7, 0.9, -0.5, 0.7, 0.06, 0.34, K.paper, G), S(5.3, 0, -0.7, 0.4, 0.36, 0.4, C.yellow, sh('cyl')), S(5.4, 0.3, -0.7, 0.05, 1.2, 0.05, C.wood, G));
  for (const x of [-2.5, 2.5]) b.fit(strip(3.5), x, -3.6, 0, F + H);
  // Outside: ice, gas bottles in their cage, a board. On the roof, the hot dog.
  b.out([P(0, 0, 0, 1.8, 1.1, 0.8, C.trim), P(0, 0.3, 0.41, 1.2, 0.5, 0.02, K.blueLamp, GL)], 3.8, 0.5).out([P(0, 0, 0, 1.4, 1.6, 0.7, C.metalDark), P(-0.35, 0.1, 0.1, 0.4, 0.9, 0.4, C.trim, sh('cyl', G)), P(0.3, 0.1, 0.1, 0.4, 0.9, 0.4, C.trim, sh('cyl', G))], -4, 0.5).out(board(C.tangerine), 1.7, 1);
  b.out([P(0, 0, 0, 0.9, 1.9, 0.7, C.red), P(-0.1, 0.7, 0.36, 0.56, 1, 0.02, C.lamp, GL), P(0.3, 0.9, 0.36, 0.14, 0.3, 0.02, K.ink, G), P(0, 0.2, 0.36, 0.6, 0.2, 0.02, K.ink, G), P(0, 1.9, 0, 0.94, 0.06, 0.74, C.metalDark, G)], -2.3, 0.45);
  b.add(P(0, top + 1, -1.4, 3.8, 0.9, 1.1, K.crust, sh('round')), P(0, top + 1.5, -1.4, 4.4, 0.6, 0.6, C.roofRed, sh('round')), P(-1.2, top, -1.4, 0.2, 1, 0.2, C.metalDark), P(1.2, top, -1.4, 0.2, 1, 0.2, C.metalDark));
  for (let i = 0; i < 6; i++) b.add(P(-1.5 + i * 0.6, top + 2.08, -1.4 + (i % 2 ? 0.12 : -0.12), 0.6, 0.08, 0.14, C.yellow, G));
  return b.roofJunk(r, 1, 3.5).nook('Gas station coolers', 1, -6);
}

/** Things a guest left in a motel room, by room number. */
function leftovers(i: number, r: Rng): Block[] {
  switch (i % 9) {
    case 0: return [P(0, 0, 0, 0.8, 0.5, 0.5, C.rust, sh('round')), P(0, 0.5, 0, 0.3, 0.06, 0.06, K.ink, G)];
    case 1: return [P(0, 0, 0, 0.5, 0.06, 0.5, K.paper, G), P(0.3, 0, 0.5, 0.5, 0.06, 0.5, K.paper, G), P(0, 0.06, 0, 0.3, 0.03, 0.3, K.cheese, sh('cyl', G))];
    case 2: return [P(0, 0, 0, 0.6, 0.7, 0.6, C.lime, sh('sphere', { glow: true })), P(0, 0, 0, 0.9, 0.1, 0.9, C.woodDark, sh('cyl', G))];
    case 3: return [...at(guitar(C.tangerine), 0, 0, 0), P(0.5, 0, 0, 0.5, 0.5, 0.4, K.ink)];
    case 4: return [P(0, 0.1, 0, 0.9, 0.75, 0.5, C.metal), P(0, 0.85, 0, 0.5, 0.2, 0.36, C.trim, sh('dome', G)), P(0.3, 0.85, 0, 0.1, 0.2, 0.1, C.teal, sh('cyl', G))];
    case 5: return pile(r, 2, [C.wallGrey, K.manila]);
    case 6: return [P(0, 0, 0, 0.06, 1.3, 0.06, K.brass, G), P(0, 1.3, 0.2, 0.16, 0.16, 0.9, K.brass, sh('round', G)), P(0, 0, 0, 0.5, 0.05, 0.5, K.brass, sh('cyl', G))];
    case 7: return plant(1.1);
    default: return [P(0, 0, 0, 0.5, 0.9, 0.3, K.navy, sh('round')), P(0.5, 0, 0.1, 0.4, 0.6, 0.26, C.red, sh('round'))];
  }
}

interface Site { blocks: Block[]; doors: Spot[]; nooks: Nook[]; /** x0, x1, z0, z1 of the ground it stands on. */ lot: number[] }

/**
 * The Lakeview-Adjacent Motor Lodge. It does not view the lake. Eighteen rooms on two floors, every door open and every room slept in,
 * a walkway you climb to at the east end, an office with the keys on a board, a pool. Built round the same origin it always had.
 */
function motelSite(r: Rng): Site {
  // The town's dice must roll exactly as often as the old motel made them (21 times), so nothing built after it reshuffles.
  const own = new Rng(Math.floor(r.next() * 2 ** 32));
  for (let i = 0; i < 20; i++) r.next();
  const o: Block[] = [], RH = 2.8, U = F + RH + 0.25, COVER = [C.red, C.roofTeal, C.violet, C.tangerine, C.blue, C.pink], PAPER = [K.mint, K.peach, K.lilac, K.sky, K.rose, K.butter];
  const gaps: Gap[] = [];
  for (let i = 0; i < 9; i++) gaps.push({ from: -26 + i * 6, to: -24.6 + i * 6, top: 2.4 }, { from: -23.9 + i * 6, to: -22 + i * 6, top: 2.2, bottom: 0.9 });
  o.push(P(0, 0, -4, 56, F, 8, C.concrete), P(0, F + RH, -4, 56, 0.25, 8, C.trim), P(0, U + RH, -3.4, 56.6, 0.25, 9.6, C.roofBrown), ...wall('x', -8 + T / 2, -28, 28, F, U + RH - F, T, C.wallYellow));
  o.push(...wall('z', -28 + T / 2, -8 + T, 0, F, U + RH - F, T, C.wallYellow), ...wall('z', 28 - T / 2, -8 + T, 0, F, U + RH - F, T, C.wallYellow));
  // The walkway, its rail and posts, the stairs at the east end, and a machine of ice under them.
  o.push(P(0, F + RH, 0.9, 56, 0.25, 1.8, C.concrete), P(0, U, 1.76, 56, 0.9, 0.08, C.metalDark), P(28.04, U, 1.3, 0.08, 0.9, 1, C.metalDark, G));
  for (let x = -27; x <= 27; x += 9) o.push(P(x, 0, 1.7, 0.2, U + RH, 0.2, C.trim, sh('cyl')));
  o.push(...flight(32.8, 0.9, -1, 0, 0, U, 1.8, C.concrete, 0.6).map((k) => ((k.inside = false), k)), P(30.4, 0, 1.84, 4.8, 0.9, 0.08, C.metalDark, G));
  o.push(P(25.4, 0, 0.5, 1, 1.9, 0.7, C.trim, DT), P(25.4, 0.9, 0.86, 0.7, 0.7, 0.02, K.blueLamp, DL));
  for (const [fl, y] of [F, U].entries()) {
    o.push(...wall('x', -T / 2, -28, 28, y, RH, T, C.wallYellow, gaps));
    for (let i = 1; i < 9; i++) o.push(...wall('z', -27 + i * 6, -8 + T, -T, y, RH, 0.15, K.plaster, [], IN));
    for (let i = 0; i < 9; i++) {
      const n = fl * 9 + i, x = -24 + i * 6, k: Block[] = [];
      // Door folded in, a sill and half a curtain; then the room: wallpaper, bed, lamp, dresser and television, a picture, a rug, what was left.
      k.push(P(-1.96, 0, -0.85, 0.07, 2.36, 1.4, DOOR[n % DOOR.length], IN), P(1.05, 0.82, 0.02, 2.1, 0.08, 0.4, C.trim, G), P(0.5 + (n % 2), 0.9, -0.3, 0.9, 1.3, 0.06, COVER[(n + 2) % 6], sh('round', IG)));
      k.push(P(0, 0, -7.73, 5.8, RH, 0.02, PAPER[n % 6], IG), P(0, 0.005, -4, 5.8, 0.012, 7.4, n % 2 ? K.carpet : K.slate, IG));
      k.push(...at(bed(n % 3 ? 1.5 : 1, COVER[n % 6]), 1.2, -6.5), P(2.4, 0, -7.3, 0.5, 0.5, 0.45, C.woodDark, IN), P(2.4, 0.5, -7.3, 0.2, 0.3, 0.2, K.butter, sh('cone', n % 4 ? IL : IG)));
      k.push(P(-2.5, 0, -4, 0.5, 0.75, 1.6, C.woodDark, IN), P(-2.5, 0.75, -4, 0.3, 0.55, 0.8, K.ink, IN), P(-2.34, 0.8, -4, 0.02, 0.44, 0.66, n % 5 === 2 ? C.portalCore : K.slate, n % 5 === 2 ? IL : IG));
      k.push(...at(picture(0.8, 0.5, COVER[(n + 3) % 6]), 2.91, -4, 3, 1.4), ...at(chair(C.wood), -1.9, -6.8, 1), ...at(leftovers(n, own), -0.6 + (n % 3) * 0.5, -2.2 - (n % 2), (n % 4) as Q));
      for (const q of k) q.inside = true;
      o.push(...at(k, x, 0, 0, y));
    }
  }
  // The office: keys on their board, a bell, a sofa, a machine; behind the wall the manager's bed and his television.
  const f = new Biz('Motel', 9, 11), { L: OL, R: OR, B: OB } = f;
  f.shell(own, { wall: C.wallTeal, inner: K.butter, floor: K.carpet, leaf: C.woodDark, H: 3, doors: [{ x: 0, w: 1.6 }], wins: [{ x: 2.6, w: 2.2, sill: 0.8 }, { x: -2.8, w: 1.4, sill: 0.8 }], sign: C.tangerine, ink: K.ink });
  f.fit(counter(4, C.woodDark, C.wood), 1.4, -4.4).fit(till(), 2.8, -4.4).keeper(1.4, -5.3).fit(picture(1.6, 1, K.peg, C.woodDark), 1.4, -6.42, 0, F + 1.4).fit(sofa(2, C.rust), OL + 0.45, -2.2, 1).fit(plant(1), OR - 0.5, -1).part('x', -6.5, OL, OR, K.butter, [{ x: -3, w: 1.3 }], 3);
  for (let i = 0; i < 9; i++) f.add(S(0.8 + (i % 5) * 0.3, 1.6 + Math.floor(i / 5) * 0.4, -6.38, 0.08, 0.16, 0.03, K.brass, G));
  f.add(S(0.3, 1.05, -4.3, 0.14, 0.12, 0.14, K.brass, sh('dome', G)), S(OR - 0.4, 0, -3.2, 0.7, 1.9, 0.9, C.blue), S(OR - 0.76, 0.6, -3.2, 0.02, 1.1, 0.7, C.lamp, IL), S(-1.6, 0, -4.6, 0.5, 1.4, 0.4, C.wood), S(-1.6, 0.5, -4.39, 0.4, 0.7, 0.03, K.paper, G));
  f.fit(bed(1, C.wallSage), 3.4, OB + 1.2).fit(fridge(own, 0.9), -1, OB + 0.42).add(S(1, 0, OB + 0.4, 0.9, 0.6, 0.5, C.woodDark), S(1, 0.6, OB + 0.4, 0.7, 0.5, 0.4, K.ink), S(1, 0.66, OB + 0.61, 0.56, 0.38, 0.02, C.portalCore, IL)).fit(strip(2.5), 0, -3, 0, F + 3).fit(strip(2), 0, -8.6, 0, F + 3);
  o.push(...at(f.o, -33, 3.5));
  // The sign by the road, the car park, and a pool nobody has cleaned: a kerb round it, loungers, a ring, a board to dive from.
  o.push(P(38, 0, 15, 0.5, 9, 0.5, C.metalDark, sh('cyl')), P(38, 6, 15, 1, 3.2, 5, C.tangerine, sh('round', { glow: true })), P(38, 4.9, 15, 0.8, 0.8, 3.6, C.lime, sh('round', GL)), P(38, 9.2, 15, 1.6, 1.6, 1.6, C.lamp, sh('sphere', GL)));
  o.push(P(-10, 0.01, 9, 40, 0.04, 13, C.asphalt, G), P(17, 0, 9, 9, 0.16, 5, C.water, sh('round', G)), P(17, 0, 6.3, 9.8, 0.3, 0.4, C.stone), P(17, 0, 11.7, 9.8, 0.3, 0.4, C.stone), P(12.3, 0, 9, 0.4, 0.3, 5, C.stone), P(21.7, 0, 9, 0.4, 0.3, 5, C.stone));
  o.push(P(20.6, 0.3, 9, 2, 0.1, 0.6, C.trim, DT), P(21.6, 0, 9, 0.5, 0.4, 0.7, C.metalDark, DT), P(15, 0.16, 8.4, 0.9, 0.2, 0.9, C.pink, sh('sphere', DG)), P(15, 0.2, 8.4, 0.4, 0.2, 0.4, C.water, sh('sphere', DG)));
  for (let x = -28; x <= 8; x += 3) o.push(P(x, 0.045, 5, 0.14, 0.02, 4.4, C.trim, G));
  for (const x of [-23.5, -8.5, 0.5]) o.push(...at(car(own.pick(CAR_COLORS)), x, 5, 2));
  for (const [i, x] of [13, 16, 21].entries()) o.push(P(x, 0, 13.6, 0.7, 0.34, 1.9, [C.trim, C.yellow, C.trim][i], sh('round', DT)), P(x, 0.34, 14.3, 0.7, 0.3, 0.5, C.trim, sh('round', DG)));
  o.push(P(18.5, 0, 14, 0.06, 2.2, 0.06, C.metalDark, DG), P(18.5, 2.1, 14, 2.4, 0.5, 2.4, C.tangerine, sh('cone', DG)));
  // The finish: a number, a lamp and a mat at every door, casings, a rattling air conditioner under every window, a pale top rail
  // with its uprights along the walkway, and a planter at the foot of every post.
  for (const y of [F, U]) for (let i = 0; i < 9; i++) {
    const dx = -25.3 + i * 6, wx = -22.95 + i * 6, n = (y === F ? 0 : 9) + i;
    o.push(P(dx, y + 2.4, 0.03, 1.64, 0.1, 0.06, C.trim, DG), P(dx - 0.76, y, 0.03, 0.1, 2.4, 0.06, C.trim, DG), P(dx + 0.76, y, 0.03, 0.1, 2.4, 0.06, C.trim, DG));
    o.push(P(dx + 1.02, y + 1.5, 0.02, 0.2, 0.16, 0.04, K.brass, DG), P(dx, y + 2.56, 0.1, 0.3, 0.16, 0.2, C.lamp, DL), P(dx, y + 0.001, 0.55, 0.9, 0.02, 0.5, COVER[n % 6]!, DG));
    o.push(P(wx, y + 2.2, 0.03, 2.1, 0.1, 0.06, C.trim, DG), P(wx - 1.0, y + 0.9, 0.03, 0.1, 1.3, 0.06, C.trim, DG), P(wx + 1.0, y + 0.9, 0.03, 0.1, 1.3, 0.06, C.trim, DG), P(wx, y + 0.9, 0.01, 0.06, 1.3, 0.08, C.trim, DG));
    o.push(P(wx, y + 0.18, 0.15, 0.9, 0.5, 0.3, shade(C.metal, 0.1), DT), P(wx, y + 0.24, 0.305, 0.7, 0.38, 0.02, C.metalDark, DG));
  }
  o.push(P(0, U + 0.9, 1.76, 56, 0.07, 0.14, C.trim, DG), P(0, F + RH + 0.03, 1.805, 56, 0.19, 0.03, C.roofBrown, DG));
  for (let x = -27.5; x <= 27.6; x += 2.5) o.push(P(x, U, 1.805, 0.06, 0.9, 0.03, C.metal, DG));
  for (let x = -27; x <= 27; x += 9) o.push(P(x, 0, 2.3, 1.3, 0.42, 0.56, C.stone, DT), P(x - 0.3, 0.4, 2.3, 0.5, 0.42, 0.46, C.hedge, sh('sphere', DG)), P(x + 0.3, 0.4, 2.3, 0.46, 0.36, 0.44, C.leafAlt, sh('sphere', DG)));
  // The pool: a tiled rim line, steps with a rail, a hoop of rope floats across the deep end.
  o.push(P(17, 0.1, 9, 8.6, 0.07, 4.6, shade(C.water, 0.25), sh('round', DG)), P(12.9, 0.16, 10.4, 0.5, 0.75, 0.06, C.metal, DG), P(12.9, 0.16, 9.9, 0.5, 0.75, 0.06, C.metal, DG));
  for (let k = 0; k < 7; k++) o.push(P(19.4, 0.13, 7 + k * 0.66, 0.2, 0.12, 0.2, k % 2 ? C.red : C.trim, sh('sphere', DG)));
  for (const k of o) k.z += 4;
  const sp = f.doors[0];
  return { blocks: o, lot: [-38, 34, -4.2, 9.8], doors: [{ x: -33 + sp.x, z: 3.5 + sp.z + 4, yaw: sp.yaw, name: 'Motel' }], nooks: [{ name: 'Motel reception', shop: 'Motel', x: -33, y: F, z: 4.5 }, { name: 'Motel room 3', shop: 'Motel', x: -12, y: F, z: 0 }, { name: 'Motel room 14', shop: 'Motel', x: 0, y: U, z: 0 }] };
}
export function motel(r: Rng): Block[] { return motelSite(r).blocks; }
/** Where town.ts stands the motel and the community hall: downtown() needs to know to list their doors. */
export const MOTEL_SITE = { x: -152, z: -8 } as const, HALL_SITE = { x: 67.5, z: -63 } as const;

/**
 * The community hall: a steep roof, a steeple and coloured windows. Bingo on Thursdays, existential dread by appointment.
 * Inside: a stage with the bingo machine, benches, the tea table, and a gallery over the door. Round the origin, the door on +z.
 */
function hallSite(): Site {
  const o: Block[] = [], HH = 5.3, GY = F + 2.6, PANE = [C.tangerine, C.teal, C.violet, C.yellow];
  const I = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, extra: X = {}): Block => P(x, F + y, z, w, h, d, color, { inside: true, ...extra });
  const side: Gap[] = [0, 1, 2, 3].map((k) => ({ from: -7.15 + k * 4.2, to: -6.05 + k * 4.2, top: 3.8, bottom: 1.4 }));
  o.push(P(0, 0, 0, 11.3, F, 18.3, C.concrete), P(0, F, 0, 10.5, 0.02, 17.5, C.floorWood, IG), P(0, F + HH, 0, 12.2, 5, 18.8, C.roofSlate, sh('prismZ')));
  o.push(...wall('z', -5.5 + T / 2, -9, 9, F, HH, T, C.trim, side), ...wall('z', 5.5 - T / 2, -9, 9, F, HH, T, C.trim, side), ...wall('x', -9 + T / 2, -5.25, 5.25, F, HH, T, C.trim), ...wall('x', 9 - T / 2, -5.25, 5.25, F, HH, T, C.trim, [{ from: -0.9, to: 0.9, top: 2.6 }]));
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
    const z = -6.6 + k * 4.2;
    o.push(P(s * 5.38, F + 3.4, z, 0.1, 0.4, 1.1, PANE[k], k % 2 ? G : GL), P(s * 5.44, F + 3.8, z, 0.14, 0.55, 1.1, PANE[k], sh('dome', k % 2 ? G : GL)), P(s * 5.38, F + 1.32, z, 0.4, 0.08, 1.3, C.stone, G), P(s * 5.38, F + 1.4, z, 0.08, 2, 0.06, C.stone, G));
  }
  // The tower: a porch you walk through under it, the steeple above.
  o.push(P(0, 0, 10.8, 4, F, 3.6, C.concrete), ...wall('z', -2 + T / 2, 9, 12.6, F, 3, T, C.trim), ...wall('z', 2 - T / 2, 9, 12.6, F, 3, T, C.trim), ...wall('x', 12.6 - T / 2, -2 + T, 2 - T, F, 3, T, C.trim, [{ from: -0.9, to: 0.9, top: 2.6 }]));
  o.push(P(0, F + 3, 10.8, 4, 11 - F - 3, 3.6, C.trim), P(0, 11, 10.6, 4.5, 0.3, 4.5, C.stone), P(0, 11.3, 10.6, 4.4, 6.5, 4.4, C.roofSlate, sh('cone')), P(0, 17.7, 10.6, 0.5, 0.5, 0.5, C.yellow, sh('sphere', GL)));
  o.push(P(0, F + 2.6, 12.66, 2, 0.9, 0.1, C.roofRed, sh('dome', G)), P(0, 5.6, 12.66, 1.7, 1.7, 0.1, C.violet, sh('sphere', GL)), P(0, 0, 13.4, 3, F, 1.6, C.concrete), P(-0.86, F, 11.9, 0.07, 2.56, 0.9, C.roofRed, IN), P(0.86, F, 11.9, 0.07, 2.56, 0.9, C.roofRed, IN));
  for (const s of [-1, 1]) o.push(P(s * 2.04, 8.2, 10.6, 0.08, 1.6, 1, C.glassDark, G));
  // The stage: curtains, a painted sun, a piano, and the machine that picks the numbers.
  o.push(I(0, 0, -7.5, 10.5, 0.4, 2.5, C.woodDark), I(-4.7, 0.4, -6.4, 1, 4.4, 0.2, K.velvet, sh('round')), I(4.7, 0.4, -6.4, 1, 4.4, 0.2, K.velvet, sh('round')), I(0, 4.6, -6.4, 10.5, 0.6, 0.24, K.velvet, G));
  o.push(I(0, 0.4, -8.72, 10, 3.6, 0.03, K.sky, G), I(2.6, 2.2, -8.69, 1.6, 1.6, 0.03, C.yellow, sh('sphere', GL)), I(-1, 0.4, -8.69, 7, 1.5, 0.03, C.leafAlt, sh('dome', G)));
  o.push(I(-3.4, 0.4, -8, 1.5, 1.15, 0.6, K.ink), I(-3.4, 1.15, -7.65, 1.4, 0.05, 0.2, K.paper, G), I(1.2, 0.4, -7.6, 1.2, 0.8, 0.7, C.wood), I(1.2, 1.2, -7.6, 0.6, 0.6, 0.6, K.sky, sh('sphere', GL)), I(1.2, 1.3, -7.6, 0.3, 0.3, 0.3, C.red, sh('sphere', G)));
  o.push(...at(picture(1.6, 1.2, K.ink, C.wood).map((k) => ((k.inside = true), k)), 3.4, -8.66, 0, F + 1.6));
  for (let i = 0; i < 12; i++) o.push(I(2.85 + (i % 4) * 0.36, 1.75 + Math.floor(i / 4) * 0.36, -8.6, 0.22, 0.22, 0.02, i % 5 ? K.paper : C.yellow, i % 5 ? G : GL));
  // Benches, the tea table with its urn, a stack of chairs, the notices.
  for (const z of [-3.6, -1.8, 0, 1.8]) for (const s of [-1, 1]) o.push(...at(seat(2.8, C.wood).map((k) => ((k.inside = true), k)), s * 2.5, z, 2, F));
  o.push(I(-3.6, 0, 6.9, 2.6, 0.8, 0.8, C.wood), I(-4.4, 0.8, 6.9, 0.4, 0.5, 0.4, C.metal, sh('cyl', G)), I(-4.4, 1.3, 6.9, 0.3, 0.14, 0.3, K.ink, sh('dome', G)), I(-3.4, 0.8, 6.9, 0.4, 0.03, 0.4, C.trim, sh('cyl', G)), I(-3.4, 0.83, 6.9, 0.26, 0.06, 0.26, K.crust, sh('cyl', G)));
  for (let i = 0; i < 4; i++) o.push(I(-2.6 + i * 0.16, 0.8, 6.8 + (i % 2) * 0.2, 0.1, 0.1, 0.1, C.trim, sh('cyl', G)), I(-4.6, i * 0.22, 4.4, 0.5, 0.2, 0.5, C.red, i ? G : {}));
  o.push(...at(picture(1.4, 1, K.peg, C.wood).map((k) => ((k.inside = true), k)), -5.24, 2.8, 1, F + 1.3), I(-5.18, 1.5, 2.5, 0.02, 0.3, 0.24, K.paper, G), I(-5.18, 1.7, 3.1, 0.02, 0.36, 0.3, C.pink, G), I(-5.18, 1.4, 3.05, 0.02, 0.2, 0.3, C.yellow, G));
  // The gallery over the door, up a stair along the east wall: an organ, a box of bunting, chairs nobody will carry down.
  o.push(...slab(-5.25, 5.25, 5.4, 8.75, F + 2.4, 0.2, C.wood, [], IN), ...flight(4.65, 5.4 - reach(2.6), 0, 1, F, GY, 1.2, C.wood), I(-0.6, 2.6, 5.44, 9.3, 1, 0.08, C.wood), I(4.02, 2.6, 4.2, 0.06, 1, 2.4, C.wood, G));
  o.push(P(-3.6, GY, 8.3, 1.6, 1.3, 0.7, C.woodDark, IN), P(-3.6, GY + 1.3, 8.5, 1.4, 1, 0.3, K.brass, IG), P(-3.6, GY + 0.75, 7.92, 1.4, 0.05, 0.2, K.paper, IG), P(0.6, GY, 8.2, 1, 0.6, 0.8, C.wood, { inside: true, breakable: true }), P(0.6, GY + 0.6, 8.2, 0.8, 0.2, 0.6, C.pink, sh('round', IG)), P(2.4, GY, 8.2, 0.5, 0.9, 0.5, C.red, IN));
  for (const [x, z] of [[0, -3], [0, 3], [0, -7.4]]) o.push(I(x, HH - 0.9, z, 0.03, 0.9, 0.03, K.ink, G), I(x, HH - 1.3, z, 0.9, 0.4, 0.9, C.lamp, sh('dome', GL)));
  // The finish outdoors: a stone base and buttresses between the windows, boards on the walls, bands and corner stones on the
  // tower, louvres in the belfry, a round window in the back gable, lanterns and a noticeboard at the door, a path of flags.
  const stone = shade(C.stone, -0.1), boardLine = shade(C.trim, -0.12);
  for (const s of [-1, 1]) {
    o.push(P(s * 5.52, F, 0, 0.06, 0.6, 18, stone, DG), P(s * 5.53, F + 0.6, 0, 0.08, 0.08, 18, C.stone, DG), P(s * 5.53, F + HH - 0.3, 0, 0.08, 0.3, 18, C.stone, DG));
    for (const z of [-8.7, -4.5, -0.3, 3.9, 8.1]) o.push(P(s * 5.65, 0, z, 0.3, 3.5, 0.7, C.stone), P(s * 5.65, 3.5, z, 0.3, 0.5, 0.7, stone, sh('prismZ', DG)), P(s * 5.66, 0, z, 0.34, 0.7, 0.8, stone, DG));
    for (let y = F + 1.05; y < F + HH - 0.4; y += 0.45) for (const [z, len] of [[-8.2, 1.3], [-4.5, 2.9], [-0.3, 2.9], [3.9, 2.9], [7.75, 2.1]] as const) o.push(P(s * 5.505, y, z, 0.02, 0.035, len, boardLine, NEAR));
    o.push(P(s * 2.02, F + 3.2, 10.8, 0.06, 0.28, 3.6, C.stone, DG), P(s * 2.02, 8.9, 10.8, 0.06, 0.28, 3.6, C.stone, DG));
    for (let i = 0; i < 4; i++) o.push(P(s * 2.045, 7.72 + i * 0.3, 10.6, 0.05, 0.1, 1.04, C.trim, DG));
    for (let y = F + 0.3; y < 10.6; y += 1.1) o.push(P(s * 1.82, y, 12.63, 0.42, 0.5, 0.06, C.stone, DG), P(s * 2.03, y + 0.55, 12.42, 0.06, 0.5, 0.42, C.stone, DG));
    o.push(P(s * 1.45, F + 1.9, 12.75, 0.24, 0.4, 0.24, C.lamp, sh('round', DL)), P(s * 1.45, F + 2.3, 12.75, 0.32, 0.08, 0.32, K.ink, DG), P(s * 1.45, F + 1.84, 12.68, 0.1, 0.08, 0.16, K.ink, DG));
    o.push(P(s * 3.9, F, 9.02, 3.4, 0.6, 0.06, stone, DG), P(s * 3.9, F + 0.6, 9.03, 3.4, 0.08, 0.08, C.stone, DG));
  }
  o.push(P(0, F + 3.2, 12.63, 4.06, 0.28, 0.06, C.stone, DG), P(0, 8.9, 12.63, 4.06, 0.28, 0.06, C.stone, DG), P(0, 7.7, 12.63, 1, 1.6, 0.05, C.glassDark, DG), P(0, 9.3, 12.63, 1, 0.5, 0.05, C.glassDark, sh('dome', DG)));
  for (let i = 0; i < 4; i++) o.push(P(0, 7.72 + i * 0.3, 12.655, 1, 0.1, 0.05, C.trim, DG));
  o.push(P(-1.05, F, 12.64, 0.2, 2.6, 0.08, C.stone, DG), P(1.05, F, 12.64, 0.2, 2.6, 0.08, C.stone, DG), P(0, F + 3.52, 12.66, 0.3, 0.36, 0.1, C.stone, DG));
  // The back gable and its wall.
  o.push(P(0, F, -9.03, 11.1, 0.6, 0.06, stone, DG), P(0, F + 0.6, -9.04, 11.1, 0.08, 0.08, C.stone, DG), P(0, F + HH - 0.3, -9.04, 11.1, 0.3, 0.08, C.stone, DG), P(0, F + 2.4, -9.04, 1.9, 1.9, 0.06, C.stone, sh('sphere', DG)), P(0, F + 2.55, -9.06, 1.6, 1.6, 0.06, C.glassDark, sh('sphere', DG)), P(0, F + 2.55, -9.08, 0.07, 1.6, 0.05, C.stone, DG), P(0, F + 3.32, -9.08, 1.6, 0.07, 0.05, C.stone, DG));
  for (let y = F + 1.05; y < F + HH - 0.4; y += 0.45) for (const sx of [-1, 1]) o.push(P(sx * 3.3, y, -9.01, 4.2, 0.035, 0.02, boardLine, NEAR));
  // The way in: flags, a noticeboard under its own little roof, a boot scraper, two clipped yews in tubs.
  for (let i = 0; i < 4; i++) o.push(P(i % 2 ? 0.12 : -0.1, 0.012, 14.9 + i * 1.02, 2.2, 0.05, 0.92, i % 2 ? C.stone : C.sidewalk, DG));
  o.push(P(3.4, 0, 13.6, 0.1, 1.9, 0.1, C.woodDark, DT), P(4.9, 0, 13.6, 0.1, 1.9, 0.1, C.woodDark, DT), P(4.15, 0.8, 13.6, 1.5, 1, 0.08, K.peg, DT), P(4.15, 1.86, 13.6, 2, 0.3, 0.5, C.roofSlate, sh('prismX', DG)));
  for (let i = 0; i < 5; i++) o.push(P(3.68 + (i % 3) * 0.46, 0.95 + Math.floor(i / 3) * 0.42, 13.65, 0.34, 0.3, 0.02, [K.paper, C.yellow, C.pink, K.paper, C.wallBlue][i]!, DG));
  for (const s of [-1, 1]) o.push(P(s * 2.6, 0, 13.3, 0.7, 0.5, 0.7, C.stone, DT), P(s * 2.6, 0.5, 13.3, 0.56, 1.3, 0.56, C.hedge, sh('cone', DG)), P(s * 2.6, 0.45, 13.3, 0.62, 0.5, 0.62, shade(C.hedge, -0.12), sh('sphere', DG)));
  return { blocks: o, lot: [-5.8, 5.8, -9.2, 14.3], doors: [{ x: 0, z: 14.1, yaw: Math.PI, name: 'Community hall' }], nooks: [{ name: 'Community hall stage', shop: 'Community hall', x: 0, y: F + 0.4, z: -7.2 }, { name: 'Hall gallery', shop: 'Community hall', x: -1, y: GY, z: 7 }] };
}
export function communityHall(): Block[] { return hallSite().blocks; }

// --- Downtown --------------------------------------------------------------------

const BUILD: Partial<Record<ShopKind, (r: Rng) => Biz>> = {
  'Diner': diner, 'Pizza place': pizzaPlace, 'Video rental': videoRental, 'Laundromat': laundromat, 'Bar': bar, 'Hardware store': hardware, 'Pawn shop': pawnShop,
  'Pet shop': petShop, 'Greengrocer': greengrocer, 'Fortune teller': fortuneTeller, 'Bank': bank, 'Arcade': arcade, 'Cinema': cinema, 'Clinic': clinic, 'Pharmacy': pharmacy,
  'Thrift store': thrift, 'Police station': police, 'Fire station': fireStation, 'Bakery': bakery, 'Bookshop': bookshop, 'Record store': recordStore, 'Comic and toy shop': comicShop,
  'Ice-cream parlour': iceCream, 'Florist': florist, 'Barber': barber, 'Post office': postOffice, 'Library': library, 'Coffee shop': coffeeShop, 'Town hall': townHall,
  'Supermarket': supermarket, 'Bowling alley': bowling, 'Gas station': gasShop,
};

/** One business on its own, in its own frame (front wall on z = 0, or round the origin for the motel and the hall): for the model viewer. */
export function previewShop(kind: ShopKind | number = 0): Block[] {
  const name = typeof kind === 'number' ? SHOP_KINDS[kind % SHOP_KINDS.length] : kind;
  if (name === 'Motel') return motel(new Rng(7));
  if (name === 'Community hall') return communityHall();
  return BUILD[name]!(new Rng(7)).o;
}

/** Where previewShop's doors are, in the same frame: just outside each door, looking in, named after the business. */
export function previewShopDoors(kind: ShopKind): Spot[] {
  return kind === 'Motel' || kind === 'Community hall' ? [] : BUILD[kind]!(new Rng(7)).doors.map((d) => ({ ...d }));
}

/** A piece of ground downtown that a building and its forecourt stand on. */
export interface Lot { name: string; x0: number; x1: number; z0: number; z1: number }

export interface Downtown {
  blocks: Block[];
  places: Place[];
  /** Where townsfolk and aliens hang around. */
  hangouts: { x: number; z: number; alien: boolean }[];
  /** One per public doorway: 1.5 m outside it on the pavement, looking INTO the building, named after the business (a SHOP_KINDS name). */
  doors: Spot[];
  /** Behind each counter, where whoever serves stands, looking at the customer; y is the floor stood on. Same names as the doors. */
  counters: Spot[];
  /** Named spots indoors with the level of the floor there: somewhere to send a player, or to hide something. */
  nooks: Nook[];
  /** The ground every building claims, forecourt included. */
  lots: Lot[];
}

/** The same doors as sim/life.ts reads them: on the threshold, looking out of the building. */
export function thresholds(doors: readonly Spot[]): Spot[] {
  return doors.map((d) => ({ ...d, x: d.x + Math.sin(d.yaw) * 1.5, z: d.z + Math.cos(d.yaw) * 1.5, yaw: (d.yaw + Math.PI) % (Math.PI * 2) }));
}

/** Marks blocks as street clutter (drawn within 130 m). */
const clutter = (blocks: Block[]): Block[] => { for (const k of blocks) k.detail = true; return blocks; };

/**
 * Downtown. Main Street (x = -60) is lined on both sides from Hollow Lane to the turning circle; Market Street's north side and Second
 * Street's west side are shop rows too, round a green with a fountain, a bandstand and a coffee pavilion; the town hall faces a plaza
 * between Market Street and Scrap Row; the supermarket and its car park lie south of Scrap Row; the gas station is at the south end.
 * The kerbs themselves are left to streetlife.ts.
 */
export function downtown(rng: Rng): Downtown {
  // Its own dice, seeded from the town's; and the town's are rolled as often as the old downtown rolled them, so what is built after it stays put.
  const r = new Rng(Math.floor(rng.next() * 2 ** 32));
  for (let i = 0; i < 147; i++) rng.next();
  const b: Block[] = [], doors: Spot[] = [], counters: Spot[] = [], nooks: Nook[] = [], lots: Lot[] = [];
  /** Stands a business with the middle of its front wall at (x, z), facing q; `front` and `behind` widen its lot for a forecourt or a back building. */
  const put = (biz: Biz, x: number, z: number, q: Q, front = 0, behind = 0): void => {
    biz.trimmings(new Rng(9300 + lots.length * 7)); // on dice of its own: the town's are not rolled
    b.push(...at(biz.o, x, z, q));
    for (const d of biz.doors) doors.push(spot(d.x, d.z, d.yaw, x, z, q, d.name));
    for (const c of biz.counters) counters.push(spot(c.x, c.z, c.yaw, x, z, q, c.name, c.y ?? F));
    for (const n of biz.nooks) { const s = spot(n.x, n.z, 0, x, z, q); nooks.push({ name: n.name, shop: n.shop, x: s.x, y: n.y, z: s.z }); }
    const p = spot(-biz.w / 2, front, 0, x, z, q), e = spot(biz.w / 2, -biz.d - behind, 0, x, z, q);
    lots.push({ name: biz.name, x0: Math.min(p.x, e.x), x1: Math.max(p.x, e.x), z0: Math.min(p.z, e.z), z1: Math.max(p.z, e.z) });
    const c0 = spot(-biz.w / 2, 0, 0, x, z, q), c1 = spot(biz.w / 2, -biz.d, 0, x, z, q);
    placed.push({ biz, x, z, q, x0: Math.min(c0.x, c1.x), x1: Math.max(c0.x, c1.x), z0: Math.min(c0.z, c1.z), z1: Math.max(c0.z, c1.z) });
  };
  /** Every business stood so far with the footprint of its walls: the alley walls are dressed at the end, when it is known which can be seen. */
  const placed: { biz: Biz; x: number; z: number; q: Q; x0: number; x1: number; z0: number; z1: number }[] = [];

  // --- Main Street, east side (fronts on x = -52.6) ---
  put(diner(r), -52.6, 36, 3); put(videoRental(r), -52.6, 50.7, 3); put(laundromat(r), -52.6, 59.65, 3);
  put(bar(r), -52.6, 84, 3); put(hardware(r), -52.6, 93.25, 3); put(pawnShop(r), -52.6, 105.25, 3);
  put(petShop(r), -52.6, 150.75, 3); put(greengrocer(r), -52.6, 159.25, 3); put(fortuneTeller(r), -52.6, 166.5, 3); put(bowling(r), -52.6, 182.5, 3);
  // --- Main Street, west side (fronts on x = -67.4; the bank, the cinema and the fire station stand back behind a forecourt) ---
  put(bank(r), -71, 37, 1, 3.6); put(arcade(r), -67.4, 53.5, 1); put(cinema(r), -69.4, 71.5, 1, 2, 17); put(clinic(r), -67.4, 87, 1); put(pharmacy(r), -67.4, 97, 1);
  put(thrift(r), -67.4, 106.5, 1); put(police(r), -67.4, 118.75, 1); put(fireStation(r), -70.4, 136.5, 1, 3); put(gasShop(r), -89, 180, 1);
  b.push(P(-69.2, 0, 37, 3.6, 0.05, 17, C.stone, G), P(-68.4, 0, 71.5, 2, 0.06, 20, C.stone, G), P(-68.9, 0, 136.5, 3, 0.05, 21, C.concrete, G));
  for (let i = 0; i < 6; i++) b.push(P(-68.9, 0.05, 127.8 + i * 3.4, 2.6, 0.012, 0.3, C.yellow, G));
  // --- Market Street, north side (fronts on z = 64.6) and Second Street, west side (fronts on x = 7.6) ---
  put(bakery(r), -36.6, 64.6, 0); put(bookshop(r), -28.55, 64.6, 0); put(recordStore(r), -20.5, 64.6, 0); put(comicShop(r), -8.25, 64.6, 0); put(iceCream(r), 2.3, 64.6, 0);
  put(pizzaPlace(r), 7.6, 32.4, 1); put(florist(r), 7.6, 40.45, 1); put(barber(r), 7.6, 50.55, 1); put(postOffice(r), 7.6, 86.4, 1); put(library(r), 7.6, 103, 1);
  // --- The civic end and the south end ---
  put(coffeeShop(r), -31.4, 51.3, 1); put(townHall(r), -19, 95, 2, 3); put(supermarket(r), -18, 146, 2, 3.6);

  // --- The green: lawns, two paths that cross at a fountain and run on through the passages between the shops ---
  b.push(P(-21.5, 0, 37.5, 37.6, 0.04, 19.8, C.grassDark, G), P(-10.5, 0, 50.5, 19.6, 0.04, 7.8, C.grassDark, G), P(-15, 0, 40.65, 2.6, 0.06, 27.9, C.sand, G), P(-15, 0, 59.95, 3, 0.06, 10.7, C.sidewalk, G));
  b.push(P(-22.5, 0, 45, 61.6, 0.06, 2.6, C.sand, G), P(-15, 0, 45, 9, 0.07, 9, C.stone, sh('cyl', G)));
  b.push(P(-15, 0, 45, 4.6, 0.55, 4.6, C.stone, sh('cyl')), P(-15, 0.5, 45, 4, 0.08, 4, C.water, sh('cyl', G)), P(-15, 0, 45, 0.7, 1.8, 0.7, C.stone, sh('cyl')), P(-15, 1.8, 45, 2.1, 0.3, 2.1, C.stone, sh('cyl')));
  b.push(P(-15, 2.05, 45, 1.8, 0.08, 1.8, C.water, sh('cyl', G)), P(-15, 2.1, 45, 0.5, 0.9, 0.5, K.brass, sh('sphere')), P(-15, 3, 45, 0.24, 0.7, 0.24, C.water, sh('sphere', GL)));
  for (const [x, z, q] of [[-18.7, 41.3, 0], [-11.3, 41.3, 0], [-18.7, 48.7, 2], [-11.3, 48.7, 2]] as [number, number, Q][]) b.push(...clutter(at(seat(2, C.wood), x, z, q)));
  for (const [x, z] of [[-21.5, 43.2], [-8.5, 43.2], [-21.5, 46.8], [-8.5, 46.8], [-34, 46.8], [-3, 43.2]]) b.push(...lamp(x, z));
  for (const [x, z] of [[-37, 30.5], [-23.5, 30], [-20, 34.5], [-9, 31.5], [-5.5, 37], [-36, 39.5], [-25, 40], [-8, 51.5], [-3.5, 50], [-18.5, 52]]) b.push(...tree(x, z, r.range(0.85, 1.25), r.next() < 0.4 ? C.leafAlt : C.leaf));
  // The bandstand, the founder's shoes on their plinth, the column of old posters, flower beds, two chess tables.
  b.push(P(-30, 0, 35, 5.2, 0.4, 5.2, C.trim), P(-30, 3.3, 35, 6, 0.2, 6, C.trim), P(-30, 3.5, 35, 6.2, 1.6, 6.2, C.roofRed, sh('cone')), P(-30, 5.1, 35, 0.3, 0.5, 0.3, K.brass, sh('sphere', G)));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.push(P(-30 + sx * 2.35, 0.4, 35 + sz * 2.35, 0.25, 2.9, 0.25, C.trim, sh('cyl')));
  b.push(P(-30, 0.4, 32.5, 4.5, 0.9, 0.1, C.trim, DT), P(-32.5, 0.4, 35, 0.1, 0.9, 4.5, C.trim, DT), P(-27.5, 0.4, 35, 0.1, 0.9, 4.5, C.trim, DT), P(-30.8, 0.4, 34.4, 0.05, 1.2, 0.05, K.ink, DG), P(-30.8, 1.5, 34.4, 0.4, 0.3, 0.04, K.paper, DG), P(-29.2, 0.4, 34.2, 0.5, 0.9, 0.5, K.brass, sh('cone', DG)));
  b.push(P(-6.5, 0, 41, 1.6, 1.1, 1.6, C.stone), P(-6.8, 1.1, 41.1, 0.4, 0.3, 0.9, K.brass, sh('round')), P(-6.2, 1.1, 40.9, 0.4, 0.3, 0.9, K.brass, sh('round')), P(-6.5, 0.4, 41.81, 0.8, 0.4, 0.03, K.brass, G));
  b.push(P(-11.5, 0, 29.5, 1.2, 3, 1.2, C.wallCream, sh('cyl')), P(-11.5, 3, 29.5, 1.5, 0.7, 1.5, C.roofTeal, sh('cone', G)));
  for (const [i, [dx, dz]] of [[0, 0.61], [0.61, 0], [0, -0.61], [-0.61, 0]].entries()) b.push(P(-11.5 + dx, 0.9, 29.5 + dz, dx ? 0.03 : 0.7, 1.1, dx ? 0.7 : 0.03, [C.red, C.yellow, C.teal, C.violet][i], DG));
  for (const [i, [x, z]] of [[-35, 42.8], [-26, 42.8], [-4.6, 47.4], [-25, 34]].entries()) {
    b.push(P(x, 0, z, 5, 0.3, 1.4, C.hedge, sh('round')));
    for (let k = 0; k < 5; k++) b.push(P(x - 2 + k, 0.25, z, 0.5, 0.36, 0.5, [C.pink, C.yellow, C.red, C.violet, C.tangerine][(k + i) % 5], sh('sphere', DG)));
  }
  for (const [x, z] of [[-6, 51.6], [-10.5, 52.6]]) b.push(...clutter([...at(table(0.8, 0.8, C.stone, 0.75), x, z), ...at(stool(C.woodDark, 0.45), x - 0.75, z), ...at(stool(C.woodDark, 0.45), x + 0.75, z), P(x, 0.75, z, 0.5, 0.02, 0.5, K.ink, G)]));
  b.push(...clutter([...at(bin(), -17.2, 43.3), ...at(bin(), -12.8, 30), P(-13.3, 0, 33.5, 0.4, 0.9, 0.4, C.stone, sh('cyl')), P(-13.3, 0.9, 33.5, 0.5, 0.08, 0.5, C.metal, sh('cyl', G))]));
  // The coffee shop's terrace.
  b.push(P(-26, 0, 50.6, 10.9, 0.06, 7.2, C.stone, G));
  for (const [i, [x, z]] of [[-28.6, 48.3], [-25.2, 48.3], [-22.2, 48.5], [-27, 52.8], [-23.4, 52.8]].entries()) b.push(...clutter(at(cafeSet(i % 2 ? K.cocoa : C.roofTeal, i % 2 ? undefined : [C.red, K.cream, C.tangerine][i >> 1]), x, z)));
  for (const [x, z] of [[-20.9, 47.4], [-20.9, 53.8], [-30.9, 53.6]]) b.push(...clutter(at(plant(1.2, C.stone), x, z)));
  b.push(P(-31, 0, 47.3, 0.1, 3, 0.1, K.ink, DG), P(-20.7, 0, 50.6, 0.1, 3, 0.1, K.ink, DG), P(-25.85, 2.95, 48.95, 10.3, 0.03, 0.03, K.ink, DG));
  for (let i = 0; i < 7; i++) b.push(P(-30 + i * 1.4, 2.78, 47.5 + i * 0.46, 0.16, 0.16, 0.16, [C.lamp, C.pink, C.portal][i % 3], sh('sphere', DL)));

  // --- The plaza before the town hall: paving, the founder on his plinth (barefoot), trees in planters, benches ---
  b.push(P(-19.3, 0, 85.35, 29.4, 0.06, 13.3, C.stone, G), P(-19, 0.01, 85.5, 8, 0.06, 8, C.sidewalk, sh('cyl', G)), P(-19, 0.02, 85.5, 5.4, 0.06, 5.4, C.stone, sh('cyl', G)));
  b.push(P(-19, 0, 85.5, 2, 1.4, 2, C.stone), P(-19, 1.4, 85.5, 0.6, 1, 0.4, K.brass), P(-19, 2.4, 85.5, 0.85, 0.95, 0.5, K.brass, sh('round')), P(-19, 3.3, 85.5, 0.46, 0.5, 0.46, K.brass, sh('sphere', G)), P(-18.35, 3, 85.4, 0.9, 0.18, 0.18, K.brass, G), P(-19, 3.76, 85.5, 0.26, 0.2, 0.3, C.wallGrey, sh('sphere', G)));
  for (const [x, z, q] of [[-26, 85.5, 1], [-12, 85.5, 3], [-22.6, 80.4, 0], [-15.4, 80.4, 0]] as [number, number, Q][]) b.push(...clutter(at(seat(2.2, C.wood), x, z, q)));
  for (const [x, z] of [[-31, 81.5], [-7.5, 81.5], [-31, 90], [-7.5, 90]]) b.push(P(x, 0, z, 1.8, 0.5, 1.8, C.stone), ...tree(x, z, 0.8, C.leafAlt));
  for (const [x, z] of [[-24.5, 89.5], [-13.5, 89.5], [-28, 79.9], [-10, 79.9]]) b.push(...lamp(x, z));
  b.push(P(-10, 0, 87.2, 1.1, 2.2, 0.4, C.roofTeal, DT), P(-10, 0.9, 87, 0.9, 1.1, 0.02, C.lamp, DL), ...clutter(at(bin(), -27.6, 88)));

  // --- The south end: the supermarket's car park, the gas station ---
  b.push(P(-18, 0, 134.8, 46, 0.05, 15.2, C.asphalt, G));
  for (let i = 0; i < 15; i++) b.push(P(-39 + i * 3, 0.05, 131.2, 0.14, 0.012, 4.4, C.trim, G), P(-39 + i * 3, 0.05, 138.2, 0.14, 0.012, 4.4, C.trim, G));
  for (const [i, row] of [[0, 0], [2, 0], [5, 0], [8, 0], [11, 0], [13, 0], [1, 1], [4, 1], [12, 1]]) b.push(...at(car(r.pick(CAR_COLORS), true, r.int(0, 6)), -37.5 + i * 3, row ? 138.2 : 131.2, r.next() < 0.5 ? 0 : 2));
  for (const sx of [-1.2, 1.2]) for (const sz of [-2, 2]) b.push(P(-28.5 + sx, 0, 138.2 + sz, 0.12, 2.3, 0.12, C.metal, sh('cyl', DG)));
  b.push(P(-28.5, 2.3, 138.2, 3, 0.12, 4.6, C.red, DG));
  for (let i = 0; i < 3; i++) b.push(...clutter(at(trolley(), -28.5, 137 + i * 0.62, 0)));
  for (const [x, z] of [[-30, 127.9], [-6, 127.9], [-40.4, 141.4], [4.4, 141.4]]) b.push(...lamp(x, z));
  // Forecourt: two islands of pumps under a canopy, the price sign by the road, air, tyres, drums, a car filling up.
  b.push(P(-79, 0, 180, 24, 0.05, 30, C.asphalt, G), P(-78, 4.7, 180, 15, 0.6, 12, C.trim), P(-78, 4.85, 173.98, 15.04, 0.3, 0.04, C.tangerine, G), P(-70.48, 4.85, 180, 0.04, 0.3, 12.04, C.tangerine, G), P(-78, 4.85, 186.02, 15.04, 0.3, 0.04, C.tangerine, G));
  for (const z of [176.5, 183.5]) {
    b.push(P(-78, 0, z, 7.4, 0.2, 1.2, C.concrete), P(-78, 4.6, z, 5, 0.1, 0.5, C.lamp, GL));
    for (const x of [-81, -75]) b.push(P(x, 0.2, z, 0.35, 4.5, 0.35, C.trim, sh('cyl')), P(x - Math.sign(x + 78) * 0.95, 0, z, 0.26, 0.9, 0.26, C.yellow, sh('cyl', DT)));
    for (const x of [-79.2, -76.8]) b.push(P(x, 0.2, z, 0.7, 1.7, 0.55, C.trim), P(x, 1.9, z, 0.74, 0.26, 0.6, C.tangerine, DG), P(x, 1.1, z + 0.28, 0.44, 0.4, 0.02, C.portal, DL), P(x, 1.1, z - 0.28, 0.44, 0.4, 0.02, C.portal, DL), P(x + 0.38, 0.5, z, 0.06, 1, 0.1, K.ink, DG));
  }
  b.push(...at(car(r.pick(CAR_COLORS), true, r.int(0, 6)), -78.6, 178.5, 1));
  b.push(P(-68.6, 0, 166.4, 0.5, 4.6, 0.5, C.metalDark), P(-68.6, 4.6, 166.4, 0.6, 2.8, 3, C.blue, { glow: true }), P(-68.6, 7.4, 166.4, 1.2, 1.3, 1.2, C.tangerine, sh('sphere', { glow: true })), P(-68.6, 8.3, 166.4, 0.7, 1, 0.7, C.tangerine, sh('cone', GL)));
  for (let i = 0; i < 3; i++) b.push(P(-68.28, 4.9 + i * 0.8, 166.4, 0.04, 0.5, 2.3, K.ink, G), P(-68.25, 5 + i * 0.8, 166 + i * 0.2, 0.03, 0.3, 1.1, C.yellow, GL));
  b.push(P(-69.5, 0, 192.5, 0.5, 1.4, 0.4, C.red, DT), P(-69.5, 1.4, 192.5, 0.3, 0.3, 0.3, C.metal, sh('sphere', DG)), P(-69.2, 0.3, 192.5, 0.08, 0.9, 0.3, K.ink, DG));
  for (let i = 0; i < 3; i++) b.push(P(-88.4, i * 0.26, 191.5, 0.8, 0.26, 0.8, C.tyre, sh('cyl', i ? DG : DT)), P(-88.3 + (i % 2) * 0.2, 0, 169 + i * 0.75, 0.6, 0.9, 0.6, [C.blue, C.rust, C.red][i], sh('cyl', DT)));
  b.push(...lamp(-68.4, 178), ...lamp(-68.4, 190));
  // What a forecourt collects: hatching round the islands, arrows in and out, oil, a bin and a bucket with a squeegee at each island,
  // lights let into the canopy, and a planted kerb between the pumps and the pavement with the way in left open.
  const paint = (x: number, z: number, w: number, d: number, color: number, shape?: Shape): Block => P(x, 0.01, z, w, 0.052, d, color, shape ? sh(shape, DG) : DG);
  for (const z of [176.5, 183.5]) {
    b.push(paint(-78, z - 0.95, 8.2, 0.12, C.yellow), paint(-78, z + 0.95, 8.2, 0.12, C.yellow), paint(-82.1, z, 0.12, 2, C.yellow), paint(-73.9, z, 0.12, 2, C.yellow));
    b.push(P(-78, 0.2, z, 0.46, 0.82, 0.46, C.metalDark, sh('cyl', DT)), P(-78, 1.02, z, 0.5, 0.06, 0.5, C.metal, sh('cyl', DG)), P(-82.6, 0, z + 0.3, 0.34, 0.3, 0.34, C.blue, sh('cyl', DT)), P(-82.6, 0.26, z + 0.3, 0.04, 0.6, 0.04, C.yellow, DG), P(-82.6, 0.84, z + 0.3, 0.26, 0.05, 0.05, K.ink, DG));
    for (const x of [-80.4, -78, -75.6]) b.push(P(x, 4.66, z, 0.9, 0.05, 0.9, C.lamp, DL));
    for (const [dx, dz, w] of [[-1.2, 2.1, 1.3], [1.6, -2, 0.9], [0.2, 2.4, 0.7]] as const) b.push(paint(-78 + dx, z + dz, w, w * 0.7, shade(C.asphalt, -0.3), 'cyl'));
  }
  for (const [z, dir] of [[171.5, 1], [188.5, -1]] as const) b.push(paint(-71.5, z, 2, 0.34, C.trim), paint(-71.5 - dir * 1.1, z, 0.3, 1.3, C.trim), paint(-71.5 - dir * 1.4, z, 0.3, 0.86, C.trim), paint(-71.5 - dir * 1.7, z, 0.3, 0.42, C.trim));
  for (const [z0, z1] of [[168.6, 175.4], [184.6, 189.2]] as const) {
    const zm = (z0 + z1) / 2;
    b.push(P(-67.75, 0, zm, 1, 0.3, z1 - z0, C.stone, DT), P(-67.75, 0.3, zm, 0.74, 0.04, z1 - z0 - 0.26, 0x7a6250, DG));
    for (let z = z0 + 0.8, i = 0; z < z1 - 0.4; z += 1.35, i++) b.push(...(i % 2 ? flowers(-67.75, z, [C.pink, C.yellow, C.tangerine][i % 3]!, 4, 0.32) : bush(-67.75, z, 0.9, 0.95, C.hedge, undefined, true).map((k) => ((k.y += 0.3), k))));
  }

  // --- Back alleys and passages: dumpsters, bins, crates. And the shrink vault behind the pawn shop, where it always was. ---
  for (const [x, z, q, c] of [[-39.5, 86.5, 1, C.hedge], [-39.5, 95.5, 1, C.blue], [-79.3, 86, 3, C.blue], [-82.3, 50, 3, C.rust], [-44, 158, 1, C.hedge], [-45.2, 52, 1, C.rust]] as [number, number, Q, number][]) b.push(...at(dumpster(c), x, z, q));
  for (const [x, z] of [[-47, 43.85], [-16.15, 58], [5, 43.85], [-79, 96], [-44.1, 152]]) b.push(...clutter(at(bin(), x, z)));
  for (const [x, z, s] of [[-44, 46.05, 0.8], [2, 46.1, 0.7], [-13.95, 62, 0.7], [-39.4, 90.5, 0.9], [-44, 162, 0.8], [-79.2, 100.5, 0.9]]) b.push(...clutter(at(crate(s), x, z)));
  b.push(P(-38, 0.7, 104, 5, 1.6, 4, C.metalDark), ...wall('x', 106, -40.5, -35.5, 0, 0.7, 0.2, C.metalDark), ...wall('z', -40.5, 102, 106, 0, 0.7, 0.2, C.metalDark), ...wall('z', -35.5, 102, 106, 0, 0.7, 0.2, C.metalDark));
  b.push(P(-38, 2.3, 104, 3, 0.6, 0.2, C.blue, { glow: true }));

  // Backs and sides: every wall that does not stand against a neighbour's (or inside something big built behind it) gets dressed.
  placed.forEach((k, i) => {
    const big = b.filter((q) => !q.ghost && !q.inside && !q.detail && q.h > 2.2 && q.w * q.d > 6 && (q.x + q.w / 2 < k.x0 + 0.05 || q.x - q.w / 2 > k.x1 - 0.05 || q.z + q.d / 2 < k.z0 + 0.05 || q.z - q.d / 2 > k.z1 - 0.05) && q.x + q.w / 2 > k.x0 - 2 && q.x - q.w / 2 < k.x1 + 2 && q.z + q.d / 2 > k.z0 - 2 && q.z - q.d / 2 < k.z1 + 2);
    const open = (lx: number, lz: number): boolean => {
      const p = spot(lx, lz, 0, k.x, k.z, k.q);
      return !placed.some((m, j) => j !== i && p.x > m.x0 - 0.15 && p.x < m.x1 + 0.15 && p.z > m.z0 - 0.15 && p.z < m.z1 + 0.15) && !big.some((q) => Math.abs(q.x - p.x) < q.w / 2 + 0.1 && Math.abs(q.z - p.z) < q.d / 2 + 0.1 && q.y - q.h / 2 < 1.5);
    };
    b.push(...at(backsAndSides(k.biz, new Rng(7100 + i * 13), open), k.x, k.z, k.q));
  });

  // The motel and the community hall stand out of town (town.ts puts them there); their doors and rooms are listed with the rest.
  for (const [site, at0] of [[motelSite(new Rng(1)), MOTEL_SITE], [hallSite(), HALL_SITE]] as [Site, { x: number; z: number }][]) {
    const g = groundHeight(at0.x, at0.z);
    for (const d of site.doors) doors.push({ ...d, x: d.x + at0.x, z: d.z + at0.z, ...(g ? { y: g } : {}) });
    lots.push({ name: site.doors[0].name!, x0: at0.x + site.lot[0], x1: at0.x + site.lot[1], z0: at0.z + site.lot[2], z1: at0.z + site.lot[3] });
    for (const n of site.nooks) nooks.push({ ...n, x: n.x + at0.x, y: n.y + g, z: n.z + at0.z });
  }

  const places: Place[] = [
    { name: 'Diner', x: -54.4, z: 32.5 }, { name: 'Arcade', x: -65.6, z: 54 }, { name: 'Gas station', x: -66, z: 168 }, { name: 'Pizza place', x: 9.2, z: 32.2 }, { name: 'Post office', x: 9.2, z: 89.4 },
    { name: 'Cinema', x: -66, z: 71.5 }, { name: 'Town hall', x: -19, z: 89.5 }, { name: 'Supermarket', x: -11.6, z: 141 }, { name: 'Police station', x: -65.8, z: 121.75 }, { name: 'Library', x: 9.2, z: 103 },
  ];
  const hangouts: Downtown['hangouts'] = [
    { x: -56, z: 30, alien: false }, { x: -49.4, z: 36, alien: true }, { x: -65.6, z: 54, alien: true }, { x: -66, z: 168, alien: false }, { x: -15, z: 40, alien: false }, { x: -15, z: 85, alien: false }, { x: -20, z: 135, alien: false },
    { x: 9.4, z: 32, alien: false }, { x: 9.4, z: 88, alien: false }, { x: -20, z: 66.4, alien: false }, { x: 5, z: 66.4, alien: false }, { x: -66, z: 71, alien: false }, { x: -14, z: 150, alien: false },
    { x: -54.3, z: 176.5, alien: false }, { x: 9.4, z: 103, alien: false }, { x: -26, z: 50.6, alien: true }, { x: -8, z: 86, alien: false }, { x: -54.3, z: 86.6, alien: true }, { x: -65.8, z: 121, alien: false },
  ];
  return { blocks: b, places, hangouts, doors, counters, nooks, lots };
}

/** All of downtown: for the model viewer. */
export function previewShops(): Block[] { return downtown(new Rng(1)).blocks; }
