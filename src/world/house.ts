import { Rng } from '../core/rng';
import { box, onFloor, wall, type Block, type Gap, type Shape } from './blocks';
import { C } from './palette';

/** Top of the house floor slab. */
export const HOUSE_FLOOR = 0.25;
/** Where the game starts: in the garage lab, facing the open door. */
export const SPAWN = { x: 13, y: HOUSE_FLOOR, z: 1 };

/** Muted house colours: sage siding, off-white trim, charcoal shingles, lived-in interiors. */
const K = {
  siding: 0xa9b8a6, trim: 0xece6d8, shingle: 0x57525f, brick: 0xa5644e, door: 0x8a4a40, glass: 0x9cc3cf, deck: 0x9a8468,
  plaster: 0xe4dccb, living: 0xd3c3a3, kitchen: 0xd9d2b4, tile: 0xbfd2cc, boy: 0x9fb3c4, doc: 0xb4a892, lab: 0xa8a49c,
  oak: 0xb48a5c, oakDark: 0x9a7248, walnut: 0x6e4a33, lino: 0xd2cdbf, carpet: 0x9a9384, carpetBlue: 0x7f8c9c, slab: 0x8f8d94,
  sofa: 0x5d7c82, rust: 0x9c5a48, mustard: 0xc09a45, cabinet: 0x74887f, stone: 0xd8d2c4, steel: 0xb3b9bd, enamel: 0xf1eee6,
  navy: 0x4c6584, taupe: 0x7b6a5b, linen: 0xe9e2d2, ink: 0x2a2833, cork: 0xb98f5f, hazard: 0xd9b23c, leaf: 0x5f8f62, leafLight: 0x6fa070,
  mint: 0x86c7a0, rose: 0xd9879f, slate: 0x4d6072, shade: 0x3a3340, board: 0x3f5a4c, chalk: 0xdfe6d8, copper: 0xc47a3d, coffee: 0x5a3d2b,
  soot: 0x6d6862, machine: 0x5f8a86, drawer: 0x6a7482, lilac: 0xc9b8ff,
} as const;
/** What a shelf of books looks like from across a room. */
const BOOKS = [K.rust, K.navy, K.mustard, K.sofa, K.taupe, K.linen, K.slate, K.brick, K.leaf, K.rose, K.walnut] as const;

/** Wall centre lines. House x W..E, z N..S; garage x E..GE, z N..GS. The street is on the +z side. */
const W = -8.5, E = 8.5, N = -6, S = 5.5, GE = 18.5, GS = 6;
/** Inner partitions: hallway z HN..HS, entry hall x LE..KW, bathroom x BATH..BW, back hall x BW..BE. */
const HN = -1.8, HS = 0, LE = -2, KW = 1, BATH = -3.5, BW = -0.5, BE = 1.5;
/** Room height, wall thickness, and how far a wall's painted face stands off its centre line. */
const H = 3.1, T = 0.2, FACE = T / 2 + 0.025;
/** Clear height of every doorway: Mick is 1.95 m and should not have to duck in his own house. */
const DOOR = 2.4;
const f = HOUSE_FLOOR;

type Put = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, extra?: Partial<Block>) => Block;
/** Quarter turns: a prefab built facing +z ends up facing +z, +x, -z, -x. */
type Q = 0 | 1 | 2 | 3;
/** A patch of colour on a picture: offset from the middle of its bottom edge, size, colour, shape. */
type Blob = readonly [du: number, dy: number, w: number, h: number, color: number, shape?: Shape];

const g = { ghost: true } as const;
const lit = { ghost: true, glow: true } as const;
const so = (shape: Shape): Partial<Block> => ({ shape });
const gh = (shape: Shape): Partial<Block> => ({ shape, ghost: true });
const lt = (shape: Shape): Partial<Block> => ({ shape, ghost: true, glow: true });

/**
 * The furniture kit. Everything is solid unless it is flat on the floor, flush on a wall, or too small to notice walking through:
 * a body that can stand somewhere must not be able to stand inside what it sees there.
 */
function kit(b: Block[]) {
  const r = new Rng(1955);
  /** Block standing on the house floor, raised by `y`. */
  const F: Put = (x, y, z, w, h, d, color, extra) => { const k = onFloor(x, f + y, z, w, h, d, color, extra); b.push(k); return k; };
  /** Block standing on the lawn (absolute height). */
  const A: Put = (x, y, z, w, h, d, color, extra) => { const k = onFloor(x, y, z, w, h, d, color, extra); b.push(k); return k; };
  /** F in a prefab's own frame, stood at (cx, cz) and turned: u runs along its front (to the right as you face it), v out of it. */
  const at = (cx: number, cz: number, q: Q): Put => (u, y, v, wu, h, wv, color, extra) => {
    const odd = q % 2 === 1, shape = extra?.shape;
    const turned = odd && (shape === 'prismX' || shape === 'prismZ') ? { ...extra, shape: (shape === 'prismX' ? 'prismZ' : 'prismX') as Shape } : extra;
    return F(cx + [u, v, -u, -v][q]!, y, cz + [v, -u, -v, u][q]!, odd ? wv : wu, h, odd ? wu : wv, color, turned);
  };
  /** Picture, poster, mirror or pinboard hung on the wall behind `p`: a frame, a flat colour and blobs standing in for the subject. */
  const art = (p: Put, u: number, y: number, w: number, h: number, color: number, frame: number = K.walnut, blobs: readonly Blob[] = [], glow = false): void => {
    p(u, y - 0.04, 0.015, w + 0.08, h + 0.08, 0.03, frame, g);
    p(u, y, 0.025, w, h, 0.03, color, glow ? lit : g);
    for (const [du, dy, bw, bh, c, shape] of blobs) p(u + du, y + dy, 0.046, bw, bh, 0.012, c, { ghost: true, shape: shape ?? 'box' });
  };
  /** Table: a solid top (so you walk around it) on thin legs. */
  const table = (x: number, z: number, w: number, d: number, h: number, color: number, legs: number = color): void => {
    F(x, h - 0.06, z, w, 0.06, d, color, so('round'));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) F(x + sx * (w / 2 - 0.1), 0, z + sz * (d / 2 - 0.1), 0.07, h - 0.06, 0.07, legs, gh('cyl'));
  };
  /** Chair facing +v. */
  const chair = (p: Put, color: number, legs: number = color): void => {
    p(0, 0.42, 0, 0.44, 0.06, 0.44, color, so('round'));
    p(0, 0.48, -0.2, 0.44, 0.52, 0.05, color, so('round'));
    for (const su of [-0.18, 0.18]) for (const sv of [-0.18, 0.18]) p(su, 0, sv, 0.045, 0.42, 0.045, legs, gh('cyl'));
  };
  /** Flask of something that glows. Mick leaves one in every room. */
  const flask = (x: number, y: number, z: number, color: number, s = 1): void => {
    F(x, y, z, 0.22 * s, 0.2 * s, 0.22 * s, color, lt('sphere'));
    F(x, y + 0.16 * s, z, 0.08 * s, 0.2 * s, 0.08 * s, K.glass, gh('cyl'));
  };
  const mug = (x: number, y: number, z: number, color: number = K.enamel, full = true): void => {
    F(x, y, z, 0.09, 0.1, 0.09, color, gh('cyl'));
    if (full) F(x, y + 0.092, z, 0.07, 0.012, 0.07, K.coffee, gh('cyl'));
  };
  /** A jar: blocks are opaque, so it is drawn as its glowing contents with clear glass above and a lid. */
  const jar = (x: number, y: number, z: number, liquid: number, s = 1, level = 0.6): void => {
    const h = 0.26 * s, w = 0.15 * s;
    F(x, y, z, w, h * level, w, liquid, lt('cyl'));
    F(x, y + h * level, z, w - 0.01, h * (1 - level), w - 0.01, K.glass, gh('cyl'));
    F(x, y + h, z, w + 0.01, 0.03 * s, w + 0.01, K.ink, gh('cyl'));
  };
  /** Bushy pot plant: the leaves collide too, they are at shoulder height. */
  const plant = (x: number, z: number, s = 1, pot: number = K.brick): void => {
    F(x, 0, z, 0.42 * s, 0.42 * s, 0.42 * s, pot, so('cyl'));
    F(x, 0.36 * s, z, 0.86 * s, 1.0 * s, 0.86 * s, K.leaf, so('sphere'));
    F(x + 0.16 * s, 0.9 * s, z - 0.08 * s, 0.52 * s, 0.7 * s, 0.52 * s, K.leafLight, so('sphere'));
  };
  /** Upright spiky pot plant: all pot as far as walking goes. */
  const spiky = (x: number, y: number, z: number, s = 1, pot: number = K.stone): void => {
    F(x, y, z, 0.3 * s, 0.3 * s, 0.3 * s, pot, so('cyl'));
    for (const [dx, dz, h] of [[0, 0, 0.8], [0.07, 0.04, 0.6], [-0.07, 0.03, 0.66], [0.02, -0.08, 0.5], [-0.04, -0.06, 0.72]] as const) F(x + dx * s, y + 0.26 * s, z + dz * s, 0.09 * s, h * s, 0.09 * s, h > 0.62 ? K.leaf : K.leafLight, gh('cone'));
  };
  const ceilingLight = (x: number, z: number, s = 0.6): void => { F(x, H - 0.16, z, s, 0.16, s, K.linen, lt('cyl')); };
  /** A run of book spines along a shelf edge: skins on the front of whatever they stand in. */
  const spines = (p: Put, u0: number, u1: number, y: number, v: number, tall: number): void => {
    for (let u = u0; u < u1 - 0.05;) {
      const roll = r.next();
      if (roll < 0.1) { u += r.range(0.05, 0.14); continue; } // somebody took one out
      if (roll > 0.9 && u1 - u > 0.3) { // a few lying flat
        const n = r.int(2, 4);
        for (let k = 0; k < n; k++) p(u + 0.13, y + k * 0.046, v, 0.25 - k * 0.02, 0.04, 0.03, r.pick(BOOKS), g);
        u += 0.29;
        continue;
      }
      const w = Math.min(r.range(0.05, 0.12), u1 - u);
      p(u + w / 2, y, v, w - 0.01, tall * r.range(0.62, 0.97), 0.03, r.pick(BOOKS), g);
      u += w;
    }
  };
  /** Bookcase against the wall behind `p`: a solid carcass, a dark inside, and shelf after shelf of spines. */
  const bookcase = (p: Put, u: number, w: number, h: number, wood: number, depth = 0.36): void => {
    p(u, 0, depth / 2, w, h, depth, wood);
    p(u, 0.1, depth + 0.004, w - 0.1, h - 0.16, 0.008, K.shade, g);
    const n = Math.round((h - 0.2) / 0.4), step = (h - 0.2) / n;
    for (let k = 0; k < n; k++) {
      p(u, 0.07 + k * step, depth + 0.02, w - 0.08, 0.035, 0.04, wood, g);
      spines(p, u - w / 2 + 0.08, u + w / 2 - 0.08, 0.105 + k * step, depth + 0.022, step - 0.09);
    }
  };
  /** A pile of books, each a little off the last. Tall piles get a core you bump into. */
  const pile = (x: number, y: number, z: number, n: number): void => {
    if (n >= 7) F(x, y, z, 0.2, n * 0.055 - 0.01, 0.15, K.linen);
    for (let k = 0; k < n; k++) F(x + r.range(-0.03, 0.03), y + k * 0.055, z + r.range(-0.03, 0.03), r.range(0.24, 0.32), 0.05, r.range(0.18, 0.24), r.pick(BOOKS), g);
  };
  /** A monitor facing +v: the case collides, the picture is a glowing skin. */
  const screen = (p: Put, u: number, y: number, v: number, w: number, h: number, glow: number, tone: number = K.ink): void => {
    p(u, y, v, 0.2, 0.03, 0.16, tone, g);
    p(u, y, v - 0.03, 0.05, 0.12, 0.04, tone, g);
    p(u, y + 0.1, v, w, h, 0.07, tone);
    p(u, y + 0.14, v + 0.04, w - 0.08, h - 0.08, 0.012, glow, lit);
  };
  /** A line of handwriting: there is no text in this world, only dashes of the right rhythm. */
  const scribble = (p: Put, u0: number, u1: number, y: number, v: number, color: number, size = 0.05): void => {
    for (let u = u0; u < u1 - size;) {
      const w = Math.min(r.range(1, 4) * size, u1 - u);
      p(u + w / 2, y, v, w, size, 0.008, color, g);
      u += w + size * r.range(0.6, 1.3);
    }
  };
  /** Cable lying on the floor along a path of right-angle turns. Flat: you walk over it. */
  const cable = (pts: readonly (readonly [number, number])[], color: number, y = 0.012): void => {
    for (let i = 1; i < pts.length; i++) {
      const [x0, z0] = pts[i - 1]!, [x1, z1] = pts[i]!;
      F((x0 + x1) / 2, y, (z0 + z1) / 2, Math.abs(x1 - x0) + 0.05, 0.016, Math.abs(z1 - z0) + 0.05, color, g);
    }
  };
  return { b, r, F, A, at, art, table, chair, flask, mug, jar, plant, spiky, ceilingLight, spines, bookcase, pile, screen, scribble, cable };
}
type Kit = ReturnType<typeof kit>;

/** Slabs, walls with their doors and windows, ceilings, roof, porch deck: everything that is seen from the street. */
function shell({ b, F }: Kit): void {
  const top = f + H + 0.2; // roof base
  const paint = { ghost: true, inside: true } as const;
  /** Box lying in a wall plane: `mid`/`len` run along the wall, `thick` across it. */
  const flat = (axis: 'x' | 'z', at: number, mid: number, y: number, len: number, h: number, thick: number, color: number, extra: Partial<Block> = g): Block =>
    axis === 'x' ? F(mid, y, at, len, h, thick, color, extra) : F(at, y, mid, thick, h, len, color, extra);
  /** `fold` lays the open leaf flat along the wall on that side of the gap instead of standing it square to the wall. */
  const door = (from: number, width = 1.4, fold: 0 | 1 | -1 = 0): Gap & { fold: 0 | 1 | -1 } => ({ from, to: from + width, top: DOOR, fold });
  const win = (from: number, width: number, bottom = 0.95, head = 2.3): Gap => ({ from, to: from + width, top: head, bottom });
  const arch: Gap = { from: 1.5, to: 4, top: 2.55 };

  /** Frames for every gap, a pane you cannot climb through in every window, and an open door (it collides) on `leaf`'s side of each doorway. */
  const dress = (axis: 'x' | 'z', at: number, gaps: Gap[], leaf: 0 | 1 | -1 = 0, leafColor: number = K.trim): void => {
    for (const o of gaps) {
      const mid = (o.from + o.to) / 2, len = o.to - o.from, y0 = o.bottom ?? 0, h = o.top - y0;
      flat(axis, at, mid, o.top, len + 0.2, 0.09, T + 0.1, K.trim);
      for (const e of [o.from - 0.05, o.to + 0.05]) flat(axis, at, e, y0, 0.09, h, T + 0.1, K.trim);
      if (o.bottom) {
        flat(axis, at, mid, y0 - 0.07, len + 0.3, 0.07, T + 0.22, K.trim);
        flat(axis, at, mid, y0, len, h, 0.05, K.glass, {});
        flat(axis, at, mid, y0, 0.05, h, 0.09, K.trim);
        if (len > 1.5) flat(axis, at, mid, y0 + h / 2, len, 0.05, 0.09, K.trim);
      } else if (leaf && len < 2) {
        // Swung right back beside the opening, so the whole width of the doorway stays clear.
        const far = at + leaf * (len / 2 + T / 2), knob = far + leaf * (len / 2 - 0.15), hinge = o.from - 0.04;
        const fold = (o as Gap & { fold?: number }).fold ?? 0;
        if (fold) {
          const along = fold < 0 ? o.from - 0.06 - len / 2 : o.to + 0.06 + len / 2, off = at + leaf * (T / 2 + 0.06);
          if (axis === 'x') { F(along, 0, off, len, o.top - 0.02, 0.06, leafColor); F(along + fold * (len / 2 - 0.15), 1, off + leaf * 0.06, 0.08, 0.08, 0.1, K.mustard, g); }
          else { F(off, 0, along, 0.06, o.top - 0.02, len, leafColor); F(off + leaf * 0.06, 1, along + fold * (len / 2 - 0.15), 0.1, 0.08, 0.08, K.mustard, g); }
        } else if (axis === 'x') { F(hinge, 0, far, 0.06, o.top - 0.02, len, leafColor); F(hinge, 1, knob, 0.16, 0.08, 0.08, K.mustard, g); }
        else { F(far, 0, hinge, len, o.top - 0.02, 0.06, leafColor); F(knob, 1, hinge, 0.08, 0.08, 0.16, K.mustard, g); }
      }
    }
  };
  /** Thin coloured skin on one face of a wall, one colour per room, with the wall's gaps cut out. */
  const skin = (axis: 'x' | 'z', at: number, side: 1 | -1, gaps: Gap[], rooms: [number, number, number][]): void => {
    for (const [a, z, color] of rooms) {
      const cut = gaps.filter((o) => o.to > a && o.from < z).map((o) => ({ ...o, from: Math.max(o.from, a), to: Math.min(o.to, z) }));
      b.push(...wall(axis, at + side * (T / 2 + 0.012), a, z, f, H, 0.024, color, cut, paint));
    }
  };
  const outer = (axis: 'x' | 'z', at: number, a: number, z: number, gaps: Gap[], inside: 1 | -1, rooms: [number, number, number][]): void => {
    b.push(...wall(axis, at, a, z, f, H, T, K.siding, gaps));
    skin(axis, at, inside, gaps, rooms);
    dress(axis, at, gaps, inside, K.door);
  };
  const inner = (axis: 'x' | 'z', at: number, a: number, z: number, gaps: Gap[] = [], leaf: 0 | 1 | -1 = 0): void => {
    b.push(...wall(axis, at, a, z, f, H, T, K.plaster, gaps));
    dress(axis, at, gaps, leaf);
  };
  const floor = (x0: number, x1: number, z0: number, z1: number, color: number): void => {
    b.push(box((x0 + x1) / 2, f + 0.01, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0, color, paint));
  };

  // --- Slabs, floors, ceilings ---------------------------------------------------
  b.push(box(0, f / 2, (N + S) / 2, E - W + T, f, S - N + T, C.concrete)); // house slab
  b.push(box((E + GE) / 2, f / 2, (N + GS) / 2, GE - E + T, f, GS - N + T, C.concrete)); // garage slab
  floor(W, LE, HS, S, K.oak); // living room
  floor(LE, KW, HN, S, K.oak); // entry hall
  floor(W, LE, HN, HS, K.oak); floor(KW, E, HN, HS, K.oak); // hallway
  floor(KW, E, HS, S, K.lino); // kitchen
  floor(W, BATH, N, HN, K.carpetBlue); // Forty
  floor(BATH, BW, N, HN, K.tile); // bathroom
  floor(BW, BE, N, HN, K.lino); // back hall
  floor(BE, E, N, HN, K.carpet); // Mick
  floor(E, GE, N, GS, K.slab); // garage
  for (let x = KW + 0.4; x < 7.5; x += 1.2) for (let z = HS + 0.4; z < 4.5; z += 1.2) b.push(box(x, f + 0.022, z, 0.6, 0.004, 0.6, K.stone, paint), box(x + 0.6, f + 0.022, z + 0.6, 0.6, 0.004, 0.6, K.stone, paint)); // checkered lino
  for (let x = BATH + 0.35; x < BW - 0.2; x += 0.5) for (let z = N + 0.35; z < HN - 0.2; z += 0.5) if ((Math.round(x * 2) + Math.round(z * 2)) % 2) b.push(box(x, f + 0.022, z, 0.5, 0.004, 0.5, 0xa9c2bb, paint)); // bathroom tiles
  b.push(box(0, f + H + 0.1, 0.3, 17.8, 0.2, 13.4, K.trim)); // ceiling, soffit and porch ceiling in one
  b.push(box(13.9, f + H + 0.1, 0.05, 10, 0.2, 12.9, K.trim));

  // --- Roof: gable along x over the house, front-facing gable over the garage -----
  b.push({ x: 0, y: top + 1.3, z: 0.3, w: 17.8, h: 2.6, d: 13.4, color: K.shingle, shape: 'prismX' });
  b.push({ x: 0, y: top + 1.2, z: 0.3, w: 17.84, h: 2.4, d: 12.4, color: K.siding, shape: 'prismX', ghost: true }); // siding shows in the gable ends
  b.push({ x: 13.6, y: top + 1.15, z: 0.05, w: 10.6, h: 2.3, d: 12.9, color: K.shingle, shape: 'prismZ' });
  b.push({ x: 13.6, y: top + 1.05, z: 0.05, w: 9.7, h: 2.1, d: 12.94, color: K.siding, shape: 'prismZ', ghost: true });
  b.push(box(-8.78, (top + 3.3) / 2, 4.3, 0.44, top + 3.3, 1.1, K.brick)); // chimney stack up the west gable
  b.push(box(-8.78, top + 3.36, 4.3, 0.6, 0.12, 1.3, K.stone, g), box(-8.78, top + 3.55, 4.3, 0.34, 0.3, 0.34, K.ink, gh('cyl')));
  // What the neighbours complain about: a vent stack, a dish on a mast and a home-made aerial, all on the garage roof.
  b.push(box(16.6, top + 1.3, -3, 0.7, 1.6, 0.7, C.metalDark, so('cyl')), box(16.6, top + 2.2, -3, 1.0, 0.25, 1.0, C.metal, so('dome')));
  b.push(box(10.6, top + 2.2, -3.6, 0.14, 3.6, 0.14, C.metal, so('cyl')), box(10.6, top + 3.3, -3.6, 1.3, 0.35, 1.3, K.steel, so('dome')), box(10.6, top + 4.1, -3.6, 0.3, 0.3, 0.3, C.lime, lt('sphere')));
  b.push(box(14.2, top + 3.0, 2.2, 0.1, 2.4, 0.1, C.metalDark, so('cyl')));
  for (let k = 0; k < 4; k++) b.push(box(14.2, top + 3.2 + k * 0.32, 2.2, 1.5 - k * 0.3, 0.05, 0.05, C.metal, g), box(14.2, top + 3.36 + k * 0.32, 2.2, 0.05, 0.05, 1.1 - k * 0.2, C.metal, g));
  // A weathervane on the ridge. It has not pointed downwind in years.
  b.push(box(-3, top + 2.95, 0.3, 0.06, 0.9, 0.06, C.metalDark, gh('cyl')), box(-3, top + 3.25, 0.3, 0.7, 0.04, 0.04, C.metalDark, g), box(-3, top + 3.46, 0.3, 0.44, 0.09, 0.03, K.copper, gh('sphere')), box(-3, top + 3.53, 0.3, 0.2, 0.14, 0.03, K.copper, gh('sphere')));

  // --- Outer walls ---------------------------------------------------------------
  outer('x', S, W, E, [win(-7, 3.2, 0.7), door(-1.25, 1.5), win(2.9, 2.2, 1.05), win(6.3, 1.2, 1.05)], -1, [[W, LE, K.living], [LE, KW, K.plaster], [KW, E, K.kitchen]]);
  outer('x', N, W, E, [win(-7.2, 1.8), win(-2.5, 0.9, 1.5, 2.2), door(-0.2), win(4, 2)], 1, [[W, BATH, K.boy], [BATH, BW, K.tile], [BW, BE, K.plaster], [BE, E, K.doc]]);
  outer('z', W, N, S, [win(-4.9, 1.6, 1.1), win(-1.35, 0.9), win(1.1, 1.8, 0.8)], 1, [[N, HN, K.boy], [HN, HS, K.plaster], [HS, S, K.living]]);
  // Shared wall, with the door from the hallway into the garage lab.
  const toGarage = [door(-1.6)];
  b.push(...wall('z', E, N, GS, f, H, T, K.plaster, toGarage));
  skin('z', E, -1, toGarage, [[N, HN, K.doc], [HS, S, K.kitchen]]);
  skin('z', E, 1, toGarage, [[N, GS, K.lab]]);
  dress('z', E, toGarage, 1, K.steel);
  // Garage: wide open to the street, one window east.
  outer('x', GS, E, GE, [{ from: 10, to: 17, top: 2.6 }], -1, [[E, GE, K.lab]]);
  outer('x', N, E, GE, [], 1, [[E, GE, K.lab]]);
  outer('z', GE, N, GS, [win(2.6, 2, 1.1)], -1, [[N, GS, K.lab]]);
  F(13.5, 2.72, 3.4, 6.9, 0.07, 4.8, K.trim); // the garage door itself, run up under the ceiling (solid: you can get up there off a crate)
  for (let z = 1.4; z < 5.8; z += 0.8) F(13.5, 2.7, z, 6.9, 0.02, 0.05, K.steel, g);
  for (const x of [10.02, 16.98]) { F(x, 2.62, 3.4, 0.07, 0.07, 5, C.metalDark, g); F(x, 0, 5.82, 0.07, 2.62, 0.07, C.metalDark, g); }
  F(13.5, 2.79, 0.7, 0.3, 0.2, 0.5, C.metalDark, g); // opener

  // --- Inner walls ---------------------------------------------------------------
  inner('x', HS, W, LE); // TV wall
  inner('x', HS, KW, E); // kitchen counter wall
  inner('z', LE, HS, S, [arch]); // entry <-> living room
  inner('z', KW, HS, S, [arch]); // entry <-> kitchen
  inner('x', HN, W, BW, [door(-5.4, 1.4, -1), door(-2.7)], -1); // Forty's room, bathroom
  inner('x', HN, BE, E, [door(2.3)], -1); // Mick's room
  inner('z', BATH, N, HN);
  inner('z', BW, N, HN);
  inner('z', BE, N, HN);

  // --- Porch deck, posts and rails; the back stoop ----------------------------------
  b.push(box(0, f / 2, 6.3, 17.2, f, 1.4, K.deck)); // porch deck under the front eave
  for (let x = -8.2; x < 8.5; x += 0.6) b.push(box(x, f + 0.006, 6.3, 0.03, 0.012, 1.4, K.walnut, g));
  const posts = [-8.4, -5.2, -1.9, 0.9, 4.7, 8.4];
  for (const x of posts) { F(x, 0, 6.8, 0.2, H, 0.2, K.trim, so('cyl')); F(x, 0, 6.8, 0.3, 0.14, 0.3, K.trim, g); F(x, H - 0.14, 6.8, 0.3, 0.14, 0.3, K.trim, g); }
  for (let i = 0; i < posts.length - 1; i++) {
    const a = posts[i]!, z = posts[i + 1]!;
    if (a === -1.9) continue; // the way up from the front path
    F((a + z) / 2, 0.82, 6.8, z - a, 0.08, 0.1, K.trim);
    for (let x = a + 0.3; x < z - 0.1; x += 0.3) F(x, 0.1, 6.8, 0.05, 0.72, 0.05, K.trim, g);
  }
  F(-8.4, 0.82, 6.2, 0.1, 0.08, 1.2, K.trim);
  for (let z = 5.8; z < 6.7; z += 0.3) F(-8.4, 0.1, z, 0.05, 0.72, 0.05, K.trim, g);
  b.push(box(0.5, 0.06, -6.55, 2.4, 0.12, 0.9, C.concrete)); // back stoop
}

/** Living room (x -8.4..-2.1, z 0.1..5.4): sofa facing the TV on the hall wall, an armchair by the window, a fire going. */
function living({ F, at, art, flask, mug, plant, bookcase, ceilingLight }: Kit): void {
  const n = at(-5.2, HS + FACE, 0), w = at(W + FACE, 2.75, 1), e = at(LE - FACE, 2.75, 3), s = at(-5.25, S - FACE, 2);
  F(-5.0, 0.012, 2.45, 4.6, 0.02, 3.3, K.rust, g); F(-5.0, 0.014, 2.45, 4.2, 0.02, 2.9, 0xc9b79a, g); // rug
  for (const z of [1.35, 3.55]) F(-5.0, 0.016, z, 3.8, 0.02, 0.12, K.sofa, g);

  // TV wall: the set is left on, the console under it has two controllers out and a record on the turntable.
  F(-5.2, 0, 0.42, 2.8, 0.48, 0.5, K.walnut, so('round'));
  for (const u of [-0.68, 0.68]) { n(u, 0.08, 0.548, 1.25, 0.32, 0.012, K.oakDark, g); n(u * 0.12, 0.22, 0.558, 0.04, 0.04, 0.02, K.mustard, gh('sphere')); }
  n(0, 0.78, 0.06, 2.3, 1.3, 0.08, K.ink);
  n(0, 0.84, 0.104, 2.14, 1.18, 0.012, 0x6aa3a8, lit);
  n(0, 0.84, 0.112, 2.14, 0.42, 0.008, 0x4f8a80, lit); n(0.6, 1.5, 0.112, 0.34, 0.34, 0.008, 0xf2d98a, lt('sphere')); // a weather map nobody is watching
  n(-0.55, 0.96, 0.118, 0.5, 0.46, 0.008, 0x3d5a74, lt('round')); n(-0.55, 1.4, 0.118, 0.26, 0.3, 0.008, 0xe2b79a, lt('sphere'));
  n(0, 0.84, 0.122, 2.14, 0.1, 0.008, C.tangerine, lit);
  for (const x of [-6.85, -3.55]) { F(x, 0, 0.36, 0.3, 0.95, 0.32, K.ink, so('round')); F(x, 0.56, 0.525, 0.2, 0.2, 0.012, K.slate, gh('sphere')); F(x, 0.24, 0.525, 0.16, 0.16, 0.012, K.slate, gh('sphere')); }
  F(-6.1, 0.48, 0.45, 0.36, 0.08, 0.26, K.enamel, gh('round')); F(-6.0, 0.5, 0.585, 0.03, 0.03, 0.012, C.lime, lit); // console
  F(-6.1, 0.014, 1.0, 0.03, 0.012, 0.75, K.ink, g);
  F(-6.2, 0.03, 1.42, 0.16, 0.04, 0.1, K.ink, gh('round')); F(-5.75, 0.03, 1.5, 0.16, 0.04, 0.1, K.enamel, gh('round')); // controllers
  F(-4.35, 0.48, 0.45, 0.42, 0.1, 0.34, K.walnut, g); F(-4.38, 0.58, 0.45, 0.28, 0.015, 0.28, K.ink, gh('cyl')); F(-4.38, 0.596, 0.45, 0.09, 0.006, 0.09, K.rust, gh('cyl'));
  for (let i = 0; i < 6; i++) F(-4.04 + i * 0.022, 0.48, 0.45, 0.016, 0.3, 0.3, BOOKS[(i * 3) % BOOKS.length]!, g); // records

  // Sofa, coffee table, armchair.
  F(-5.0, 0, 3.5, 2.6, 0.44, 0.95, K.sofa, so('round'));
  F(-5.0, 0.3, 4.0, 3.1, 0.68, 0.32, K.sofa, so('round'));
  for (const x of [-6.42, -3.58]) F(x, 0, 3.55, 0.34, 0.66, 1.12, K.sofa, so('round'));
  for (const x of [-5.85, -5.0, -4.15]) F(x, 0.4, 3.45, 0.82, 0.14, 0.82, 0x6b8b91, gh('round'));
  F(-6.0, 0.54, 3.72, 0.4, 0.36, 0.18, K.mustard, gh('round')); F(-4.3, 0.54, 3.72, 0.4, 0.34, 0.18, K.rust, gh('round'));
  F(-3.58, 0.66, 3.5, 0.4, 0.05, 0.9, K.linen, gh('round')); F(-3.388, 0.2, 3.5, 0.04, 0.48, 0.8, K.linen, gh('round')); // a blanket over the arm
  F(-5.0, 0, 2.15, 1.5, 0.38, 0.65, K.walnut, so('round')); // coffee table
  F(-5.38, 0.38, 2.15, 0.36, 0.035, 0.36, K.enamel, g); F(-5.38, 0.416, 2.15, 0.2, 0.006, 0.2, K.rust, gh('cyl')); // last night's pizza box
  mug(-4.78, 0.38, 2.0); mug(-4.55, 0.38, 2.32, K.mustard, false);
  F(-5.0, 0.38, 2.36, 0.05, 0.02, 0.17, K.ink, g); F(-4.68, 0.38, 2.12, 0.3, 0.012, 0.22, K.slate, g); F(-4.66, 0.392, 2.13, 0.3, 0.012, 0.22, K.rose, g);
  F(-7.7, 0, 1.6, 0.95, 0.44, 0.95, K.mustard, so('round')); F(-8.1, 0.3, 1.6, 0.26, 0.75, 0.95, K.mustard, so('round')); // armchair
  for (const dz of [-0.4, 0.4]) F(-7.68, 0.3, 1.6 + dz, 0.8, 0.3, 0.17, K.mustard, so('round'));
  F(-7.62, 0.44, 1.6, 0.4, 0.02, 0.5, K.linen, g); // the paper, folded to the crossword
  F(-7.75, 0, 2.62, 0.45, 0.5, 0.45, K.walnut, so('cyl')); // side table and its lamp
  F(-7.75, 0.5, 2.62, 0.1, 0.26, 0.1, K.steel, gh('cyl')); F(-7.75, 0.72, 2.62, 0.32, 0.24, 0.32, K.linen, lt('cone')); mug(-7.6, 0.5, 2.5, K.rust);

  // Fireplace under the chimney: brick surround and breast, a mantel of family things, logs to hand.
  const fp = at(-7.9, 4.3, 1);
  F(-8.15, 0, 4.3, 0.5, 1.3, 1.7, K.brick); F(-8.22, 1.38, 4.3, 0.36, H - 1.38, 1.3, K.brick);
  F(-8.08, 1.3, 4.3, 0.66, 0.08, 1.9, K.walnut); F(-7.68, 0, 4.3, 0.44, 0.05, 1.5, K.stone);
  fp(0, 0.06, 0.006, 0.9, 0.56, 0.012, K.ink, g); fp(0, 0.44, 0.006, 0.9, 0.38, 0.012, K.ink, gh('sphere'));
  fp(0, 0.1, 0.02, 0.46, 0.44, 0.012, C.tangerine, lt('cone')); fp(0.04, 0.1, 0.03, 0.24, 0.26, 0.012, C.yellow, lt('cone')); fp(-0.2, 0.1, 0.024, 0.2, 0.24, 0.012, C.tangerine, lt('cone'));
  fp(0, 0.05, 0.06, 0.62, 0.09, 0.09, K.walnut, gh('round')); fp(0.1, 0.12, 0.05, 0.5, 0.08, 0.08, K.oakDark, gh('round'));
  F(-8.08, 1.38, 4.3, 0.12, 0.26, 0.22, K.walnut, gh('round')); F(-8.015, 1.46, 4.3, 0.012, 0.14, 0.14, K.enamel, gh('sphere')); // mantel clock
  for (const [z, c] of [[3.62, K.mustard], [3.86, K.steel], [4.72, K.walnut]] as const) { F(-8.08, 1.38, z, 0.03, 0.2, 0.16, c, g); F(-8.062, 1.4, z, 0.012, 0.16, 0.12, 0x8aa39a, g); }
  flask(-8.05, 1.38, 5.0, C.lime, 0.8);
  art(at(-8.04, 4.3, 1), 0, 1.78, 0.9, 0.66, 0x8aa39a, K.walnut, [[0, 0, 0.9, 0.22, 0x6f8f6a], [-0.18, 0.14, 0.5, 0.3, 0x5f7f62, 'sphere'], [0.24, 0.4, 0.16, 0.16, 0xf2d98a, 'sphere']]);
  F(-8.08, 0, 3.15, 0.46, 0.4, 0.46, K.cork, so('cyl'));
  for (const [dx, dz] of [[-0.08, 0.06], [0.1, -0.04], [0, -0.1]] as const) F(-8.08 + dx, 0.34, 3.15 + dz, 0.12, 0.2, 0.12, K.walnut, gh('cyl'));

  bookcase(e, -1.97, 1.25, 2.15, K.walnut);
  F(-2.33, 2.15, 0.6, 0.26, 0.26, 0.26, K.sofa, gh('sphere')); F(-2.33, 2.15, 0.6, 0.12, 0.05, 0.12, K.walnut, gh('cyl')); // a globe nobody can reach
  F(-2.55, 0, 5.0, 0.3, 0.04, 0.3, K.ink, gh('cyl')); F(-2.55, 0.04, 5.0, 0.05, 1.55, 0.05, K.ink, gh('cyl')); F(-2.55, 1.55, 5.0, 0.4, 0.36, 0.4, K.linen, lt('cone')); // floor lamp
  plant(-7.9, 0.62);
  art(n, -2.2, 1.7, 0.46, 0.6, 0x8aa39a); art(n, -2.2, 2.42, 0.46, 0.3, K.mustard);
  n(1.85, 1.66, 0.02, 0.44, 0.44, 0.03, K.ink, gh('sphere')); n(1.85, 1.69, 0.034, 0.38, 0.38, 0.012, K.enamel, gh('sphere')); // clock
  n(1.85, 1.87, 0.044, 0.02, 0.14, 0.008, K.ink, g); n(1.9, 1.87, 0.044, 0.1, 0.02, 0.008, K.ink, g);
  // The family portrait: one tall, one small, both squinting.
  art(e, 1.95, 1.25, 0.8, 0.9, 0x7d8fa6, K.walnut, [[-0.14, 0, 0.3, 0.5, K.shade, 'round'], [-0.14, 0.5, 0.2, 0.24, 0xe2b79a, 'sphere'], [0.2, 0, 0.24, 0.3, C.tangerine, 'round'], [0.2, 0.3, 0.22, 0.24, 0xe2b79a, 'sphere']]);
  for (const u of [1.97, -1.67]) s(u, 0.3, 0.03, 0.4, 2.2, 0.06, K.rust, gh('round')); // curtains
  s(0.15, 2.5, 0.05, 3.9, 0.04, 0.04, K.walnut, g);
  for (const u of [1.82, -0.32]) w(u, 0.4, 0.03, 0.3, 2.1, 0.06, K.rust, gh('round'));
  w(0.75, 2.5, 0.05, 2.5, 0.04, 0.04, K.walnut, g);
  // Ceiling fan, and the robot vacuum that has been stuck in this corner since Tuesday.
  F(-5, H - 0.3, 2.5, 0.05, 0.3, 0.05, K.steel, gh('cyl')); F(-5, H - 0.42, 2.5, 0.26, 0.14, 0.26, K.walnut, gh('cyl'));
  F(-5, H - 0.36, 2.5, 2.3, 0.025, 0.16, K.walnut, g); F(-5, H - 0.36, 2.5, 0.16, 0.025, 2.3, K.walnut, g); F(-5, H - 0.56, 2.5, 0.3, 0.14, 0.3, K.linen, lt('sphere'));
  F(-2.42, 0, 4.4, 0.34, 0.09, 0.34, K.ink, gh('cyl')); F(-2.42, 0.09, 4.33, 0.05, 0.012, 0.05, C.red, lt('cyl')); F(-2.5, 0.09, 4.46, 0.2, 0.03, 0.09, K.enamel, gh('round'));
  ceilingLight(-3.2, 1.2, 0.5);
}

/** Entry hall (x -1.9..0.9, z 0..5.4): somewhere to drop shoes, keys and the mail. */
function entry({ F, at, art, mug, ceilingLight }: Kit): void {
  const e = at(KW - FACE, 2.75, 3), w = at(LE + FACE, 2.75, 1);
  F(-0.5, 0.012, 4.7, 1.3, 0.02, 0.8, K.taupe, g); F(-0.5, 0.012, 1.4, 1.1, 0.02, 3.4, K.navy, g); // mat, runner
  for (const dx of [-0.42, 0.42]) F(-0.5 + dx, 0.014, 1.4, 0.06, 0.02, 3.4, K.mustard, g);
  F(0.66, 0, 4.75, 0.4, 0.42, 1.1, K.walnut, so('round')); F(0.66, 0.42, 4.75, 0.36, 0.06, 1.0, K.rust, gh('round')); // shoe bench
  for (const [z, c] of [[4.4, K.ink], [4.62, K.ink], [5.0, C.tangerine], [5.16, C.tangerine]] as const) F(0.3, 0, z, 0.24, 0.08, 0.1, c, gh('round')); // two pairs kicked off
  e(2.0, 1.6, 0.02, 1.1, 0.08, 0.03, K.walnut, g);
  for (const u of [1.6, 2.0, 2.4]) e(u, 1.57, 0.06, 0.05, 0.05, 0.08, K.ink, g);
  e(1.6, 0.85, 0.11, 0.3, 0.75, 0.2, K.taupe, gh('round')); e(2.4, 0.95, 0.11, 0.28, 0.65, 0.2, K.navy, gh('round')); // coats
  F(0.66, 0.48, 5.05, 0.26, 0.16, 0.26, C.teal, gh('dome')); // a skate helmet
  // Console table under the mirror: keys, three days of mail, a lamp.
  F(0.66, 0.74, 0.75, 0.4, 0.05, 1.1, K.walnut);
  for (const dz of [-0.48, 0.48]) for (const dx of [-0.14, 0.14]) F(0.66 + dx, 0, 0.75 + dz, 0.05, 0.74, 0.05, K.walnut, gh('cyl'));
  F(0.66, 0.79, 0.5, 0.18, 0.05, 0.18, K.sofa, gh('cyl')); F(0.66, 0.83, 0.5, 0.08, 0.02, 0.05, K.mustard, g);
  for (let i = 0; i < 4; i++) F(0.64 + i * 0.012, 0.79 + i * 0.012, 0.86 + i * 0.015, 0.2, 0.012, 0.28, i % 2 ? K.linen : K.enamel, g);
  F(0.72, 0.79, 1.14, 0.1, 0.2, 0.1, K.steel, gh('cyl')); F(0.72, 0.96, 1.14, 0.26, 0.2, 0.26, K.linen, lt('cone')); mug(0.6, 0.79, 1.02, K.mustard, false);
  e(-2.0, 1.25, 0.02, 0.64, 0.64, 0.03, K.mustard, gh('sphere')); e(-2.0, 1.29, 0.034, 0.56, 0.56, 0.012, K.glass, gh('sphere')); e(-2.1, 1.62, 0.042, 0.2, 0.06, 0.006, K.enamel, gh('sphere'));
  art(w, -1.95, 0.7, 0.5, 1.5, K.glass, K.mustard, [[0.1, 1.0, 0.1, 0.36, K.enamel, 'round']]); // long mirror by the door
  art(w, 2.0, 1.5, 0.5, 0.4, 0x8aa39a); art(w, 2.0, 1.0, 0.3, 0.36, K.mustard); art(w, 2.4, 1.08, 0.3, 0.3, 0x7d8fa6);
  F(-1.68, 0, 5.12, 0.28, 0.55, 0.28, K.steel, so('cyl')); F(-1.72, 0.3, 5.1, 0.05, 0.75, 0.05, K.navy, gh('cyl')); F(-1.63, 0.3, 5.16, 0.05, 0.6, 0.05, K.rust, gh('cyl')); // umbrellas
  F(-1.5, 0.05, 2.9, 0.2, 0.03, 0.74, K.rust, gh('round')); // skateboard left where it stopped
  for (const dz of [-0.24, 0.24]) for (const dx of [-0.08, 0.08]) F(-1.5 + dx, 0, 2.9 + dz, 0.04, 0.05, 0.07, K.enamel, gh('sphere'));
  ceilingLight(-0.5, 2.8);
}

/** Kitchen-diner (x 1.1..8.4, z 0.1..5.4): counters on two walls, an island, breakfast still on the table by the window. */
function kitchen({ F, at, art, table, chair, flask, mug, ceilingLight }: Kit): void {
  const n = at(4.75, HS + FACE, 0), s = at(4.75, S - FACE, 2), wv = at(KW + FACE, 2.75, 1);
  // Cabinets, cooker, worktops. Wall cabinets collide too: you can stand on a counter.
  F(3.83, 0, 0.44, 0.77, 0.9, 0.62, K.cabinet); F(6.67, 0, 0.44, 3.37, 0.9, 0.62, K.cabinet); F(8.07, 0, 2.02, 0.62, 0.9, 2.5, K.cabinet);
  F(3.83, 0.9, 0.46, 0.8, 0.05, 0.68, K.stone); F(6.685, 0.9, 0.46, 3.37, 0.05, 0.68, K.stone); F(8.05, 0.9, 2.02, 0.68, 0.05, 2.5, K.stone);
  F(3.83, 1.5, 0.31, 0.77, 0.8, 0.36, K.cabinet); F(6.67, 1.5, 0.31, 3.37, 0.8, 0.36, K.cabinet);
  for (let x = 5.3; x < 8.2; x += 0.56) { n(x - 4.75, 0.6, 0.634, 0.03, 0.14, 0.02, K.steel, g); n(x - 4.75 + 0.28, 0.05, 0.628, 0.012, 0.82, 0.006, K.shade, g); n(x - 4.75, 1.58, 0.374, 0.03, 0.14, 0.02, K.steel, g); n(x - 4.75 + 0.28, 1.52, 0.368, 0.012, 0.76, 0.006, K.shade, g); }
  for (const z of [1.2, 2.0, 2.8]) F(7.752, 0.6, z, 0.02, 0.14, 0.03, K.steel, g);
  n(1.92, 0.95, 0.006, 3.4, 0.55, 0.012, K.tile, g); n(-0.92, 0.95, 0.006, 0.8, 0.55, 0.012, K.tile, g); // splashback
  F(4.6, 0, 0.45, 0.76, 0.92, 0.64, K.enamel); // cooker
  n(-0.15, 0.2, 0.648, 0.56, 0.36, 0.012, K.ink, g); n(-0.15, 0.66, 0.66, 0.5, 0.03, 0.03, K.steel, g);
  for (let i = 0; i < 4; i++) n(-0.39 + i * 0.16, 0.78, 0.652, 0.05, 0.05, 0.02, K.ink, gh('sphere'));
  F(4.6, 0.92, 0.45, 0.72, 0.015, 0.58, K.ink, g);
  for (const x of [4.42, 4.78]) for (const z of [0.3, 0.58]) F(x, 0.936, z, 0.2, 0.008, 0.2, K.taupe, gh('cyl'));
  F(4.42, 0.944, 0.3, 0.24, 0.16, 0.24, K.steel, gh('cyl')); F(4.42, 1.104, 0.3, 0.26, 0.03, 0.26, K.steel, gh('cyl')); F(4.42, 1.134, 0.3, 0.05, 0.04, 0.05, K.ink, gh('sphere'));
  F(4.78, 0.944, 0.58, 0.26, 0.04, 0.26, K.ink, gh('cyl')); F(4.78, 0.955, 0.8, 0.03, 0.02, 0.2, K.ink, g); F(4.78, 0.975, 0.58, 0.16, 0.012, 0.14, K.enamel, gh('cyl')); F(4.79, 0.985, 0.58, 0.06, 0.02, 0.06, C.yellow, gh('sphere')); // an egg, abandoned
  F(4.6, 1.6, 0.36, 0.8, 0.3, 0.46, K.steel); F(4.6, 1.9, 0.26, 0.3, H - 1.9, 0.26, K.steel); // hood
  // Sink full of dishes, rack, coffee machine (the only appliance that gets serviced).
  F(6.2, 0.935, 0.46, 0.7, 0.02, 0.44, K.steel, g); F(6.2, 0.94, 0.46, 0.56, 0.02, 0.32, K.slate, g);
  F(6.2, 0.95, 0.2, 0.04, 0.26, 0.04, K.steel, gh('cyl')); F(6.2, 1.19, 0.28, 0.04, 0.04, 0.2, K.steel, g);
  for (let i = 0; i < 4; i++) F(6.08 + i * 0.012, 0.96 + i * 0.022, 0.46, 0.2, 0.02, 0.2, i % 2 ? K.sofa : K.enamel, gh('cyl'));
  mug(6.34, 0.96, 0.5, K.rust, false);
  F(6.98, 0.95, 0.46, 0.42, 0.04, 0.3, K.steel, g);
  for (let i = 0; i < 4; i++) F(6.84 + i * 0.08, 0.99, 0.46, 0.016, 0.2, 0.2, K.enamel, gh('sphere'));
  F(6.62, 0.95, 0.24, 0.07, 0.16, 0.07, C.teal, gh('cyl')); F(6.52, 0.95, 0.62, 0.1, 0.03, 0.07, C.yellow, gh('round'));
  F(5.45, 0.95, 0.38, 0.26, 0.36, 0.3, K.ink, gh('round')); F(5.45, 0.97, 0.52, 0.14, 0.14, 0.12, K.coffee, gh('cyl')); F(5.53, 1.24, 0.535, 0.03, 0.03, 0.012, C.red, lit);
  mug(5.14, 0.95, 0.5); mug(5.24, 0.95, 0.36, C.tangerine); mug(5.74, 0.95, 0.44, K.sofa, false);
  n(2.9, 1.2, 0.04, 0.6, 0.03, 0.07, K.walnut, g);
  for (let i = 0; i < 5; i++) n(2.66 + i * 0.12, 1.23, 0.04, 0.07, 0.1, 0.06, [K.rust, K.mustard, K.leaf, K.enamel, K.brick][i]!, gh('cyl'));
  F(7.72, 0.95, 0.4, 0.12, 0.26, 0.12, K.enamel, gh('cyl')); F(7.4, 0.95, 0.3, 0.14, 0.2, 0.1, K.walnut, g); // paper towel, knife block
  // East counter: toaster, kettle, microwave, fruit.
  F(8.08, 0.95, 1.1, 0.26, 0.2, 0.36, K.steel, gh('round')); F(8.08, 1.13, 1.04, 0.14, 0.08, 0.03, K.oak, g); F(8.08, 1.13, 1.16, 0.14, 0.06, 0.03, K.oak, g);
  F(8.08, 0.95, 1.7, 0.2, 0.24, 0.2, K.rust, gh('cyl')); F(8.08, 1.19, 1.7, 0.08, 0.04, 0.08, K.ink, gh('sphere'));
  F(8.1, 0.95, 2.5, 0.46, 0.3, 0.56, K.enamel); F(7.866, 1.0, 2.44, 0.012, 0.2, 0.36, K.ink, g); F(7.866, 1.14, 2.7, 0.012, 0.04, 0.1, C.lime, lit);
  F(8.05, 0.95, 3.05, 0.3, 0.1, 0.3, K.cork, gh('cyl'));
  for (const [dx, dz, c] of [[-0.06, 0, C.red], [0.07, 0.04, K.mustard], [0, -0.08, C.tangerine], [0.02, 0.06, K.leafLight]] as const) F(8.05 + dx, 1.02, 3.05 + dz, 0.12, 0.12, 0.12, c, gh('sphere'));
  // Fridge: magnets, a shopping list, Forty's drawing of the saucer. Pantry beside it.
  const fr = at(7.55, 3.87, 3);
  F(7.95, 0, 3.87, 0.8, 1.95, 0.84, K.enamel, so('round'));
  fr(0, 1.25, 0.004, 0.8, 0.015, 0.008, K.shade, g); fr(0.3, 1.36, 0.03, 0.03, 0.4, 0.04, K.steel, g); fr(0.3, 0.72, 0.03, 0.03, 0.4, 0.04, K.steel, g);
  fr(-0.14, 1.44, 0.006, 0.28, 0.22, 0.01, K.linen, g); fr(-0.14, 1.5, 0.012, 0.18, 0.05, 0.006, K.steel, gh('sphere')); fr(-0.14, 1.54, 0.012, 0.08, 0.06, 0.006, C.portal, gh('sphere')); fr(-0.22, 1.6, 0.012, 0.05, 0.05, 0.006, C.yellow, gh('sphere'));
  fr(0.08, 1.5, 0.006, 0.12, 0.3, 0.01, K.enamel, g);
  for (const [u, y, c] of [[-0.14, 1.67, C.red], [0.08, 1.81, C.blue], [-0.3, 1.34, C.yellow], [0.02, 1.36, C.tangerine]] as const) fr(u, y, 0.014, 0.04, 0.04, 0.012, c, gh('sphere'));
  F(7.9, 1.95, 3.7, 0.08, 0.3, 0.2, C.tangerine, g); F(7.95, 1.95, 4.05, 0.34, 0.16, 0.3, K.cork, gh('round'));
  F(8.05, 0, 4.88, 0.6, 2.15, 0.98, K.cabinet); F(7.746, 0.08, 4.88, 0.008, 2.0, 0.012, K.shade, g);
  for (const z of [4.8, 4.96]) F(7.74, 1.0, z, 0.02, 0.3, 0.03, K.steel, g);
  // Island: solid block, overhanging stone top, two pendants, a stool at the end.
  F(5.55, 0, 2.45, 1.6, 0.9, 0.7, K.walnut, so('round')); F(5.55, 0.9, 2.45, 1.74, 0.06, 0.8, K.stone, so('round')); // kept slim: 1.25 m of aisle on three sides
  F(4.35, 0, 2.45, 0.36, 0.64, 0.36, K.rust, so('cyl'));
  F(6.05, 0.96, 2.3, 0.26, 0.32, 0.18, K.cork, gh('round')); F(6.02, 1.26, 2.3, 0.16, 0.14, 0.14, K.leafLight, gh('sphere')); F(6.12, 1.2, 2.3, 0.06, 0.24, 0.06, K.oak, gh('round')); // groceries
  F(5.2, 0.96, 2.5, 0.3, 0.1, 0.3, K.cork, gh('cyl'));
  for (const [dx, dz, c] of [[-0.05, 0.02, K.mustard], [0.06, -0.03, C.red], [0.01, 0.07, K.mustard]] as const) F(5.2 + dx, 1.03, 2.5 + dz, 0.12, 0.12, 0.12, c, gh('sphere'));
  flask(5.72, 0.96, 2.72, C.lime, 0.8);
  F(5.55, 0.96, 2.2, 0.34, 0.02, 0.22, K.oak, g); F(5.5, 0.98, 2.2, 0.1, 0.09, 0.1, C.red, gh('sphere')); F(5.68, 0.98, 2.24, 0.16, 0.012, 0.03, K.steel, g);
  for (const x of [5.15, 6.05]) { F(x, 2.08, 2.45, 0.02, H - 2.08, 0.02, K.ink, gh('cyl')); F(x, 1.86, 2.45, 0.34, 0.24, 0.34, K.mustard, lt('dome')); }
  // Dining table: bench under the window, a chair at each end, breakfast as it was left.
  table(4, 4.55, 1.9, 0.9, 0.75, K.oak, K.walnut);
  F(4, 0, 5.15, 1.9, 0.48, 0.4, K.walnut, so('round')); F(4, 0.48, 5.15, 1.8, 0.06, 0.36, K.rust, gh('round'));
  chair(at(2.72, 4.55, 1), K.walnut); chair(at(5.28, 4.55, 3), K.walnut);
  for (const x of [3.45, 4.5]) { F(x, 0.75, 4.48, 0.4, 0.008, 0.3, K.sofa, g); F(x, 0.758, 4.48, 0.17, 0.06, 0.17, K.enamel, gh('cyl')); F(x + 0.16, 0.758, 4.52, 0.02, 0.012, 0.14, K.steel, g); }
  F(3.95, 0.75, 4.78, 0.2, 0.3, 0.07, C.tangerine, g); F(3.95, 0.86, 4.742, 0.12, 0.12, 0.006, C.yellow, gh('sphere')); // cereal
  F(4.24, 0.75, 4.74, 0.08, 0.2, 0.08, K.enamel, g); F(4.24, 0.95, 4.74, 0.08, 0.05, 0.08, C.blue, gh('prismX'));
  F(4.74, 0.751, 4.3, 0.3, 0.006, 0.2, K.enamel, gh('cyl')); // spilt milk; nobody is crying
  F(3.95, 0.75, 4.32, 0.1, 0.16, 0.1, K.sofa, gh('cyl')); F(3.95, 0.9, 4.32, 0.05, 0.14, 0.05, K.leaf, gh('cyl')); F(3.95, 1.02, 4.32, 0.12, 0.1, 0.12, K.rose, gh('sphere'));
  F(3.2, 0.75, 4.76, 0.22, 0.008, 0.3, K.enamel, g); F(3.24, 0.76, 4.84, 0.09, 0.004, 0.09, C.red, gh('cyl')); // homework, marked
  F(4.0, 2.1, 4.55, 0.02, H - 2.1, 0.02, K.ink, gh('cyl')); F(4.0, 1.86, 4.55, 0.4, 0.26, 0.4, K.linen, lt('dome'));
  F(3.05, 0, 0.42, 0.4, 0.6, 0.4, K.steel, so('cyl')); F(3.05, 0.6, 0.42, 0.42, 0.04, 0.42, K.ink, gh('cyl')); // pedal bin
  F(6.2, 0.012, 1.25, 1.3, 0.02, 0.6, K.sofa, gh('round'));
  // Walls: clock, noticeboard, short curtains.
  wv(1.95, 1.6, 0.02, 0.46, 0.46, 0.03, K.ink, gh('sphere')); wv(1.95, 1.63, 0.034, 0.4, 0.4, 0.012, K.enamel, gh('sphere')); wv(1.95, 1.82, 0.044, 0.02, 0.16, 0.008, K.ink, g); wv(2.0, 1.82, 0.044, 0.12, 0.02, 0.008, K.ink, g);
  art(wv, -1.95, 1.15, 0.86, 0.9, K.cork, K.walnut, [[-0.24, 0.52, 0.22, 0.28, K.enamel], [0.06, 0.48, 0.2, 0.2, C.yellow], [0.26, 0.12, 0.2, 0.3, K.enamel], [-0.2, 0.1, 0.3, 0.24, K.rose], [0.28, 0.6, 0.16, 0.2, K.mint], [-0.24, 0.78, 0.04, 0.04, C.red, 'sphere'], [0.06, 0.66, 0.04, 0.04, C.blue, 'sphere']]);
  s(0.75, 2.3, 0.03, 2.5, 0.26, 0.06, K.mustard, gh('round')); s(-2.15, 2.3, 0.03, 1.5, 0.26, 0.06, K.mustard, gh('round'));
  ceilingLight(3.0, 2.2);
}

/** Hallway (z -1.7..-0.1): pictures, a runner and a growth chart; nothing to trip over. */
function hallway({ F, at, art, ceilingLight }: Kit): void {
  const hn = at(0, HN + FACE, 0), hs = at(0, HS - FACE, 2), he = at(E - FACE, -0.9, 3);
  for (const x of [-5.0, 4.9]) { F(x, 0.012, -0.9, 5.6, 0.02, 0.9, K.rust, g); F(x, 0.014, -0.9, 5.2, 0.02, 0.6, 0xb0705c, g); }
  ([[7.2, 0.5, 0.65, 0x8aa39a], [5.6, 0.44, 0.44, K.mustard], [4.2, 0.5, 0.65, 0x7d8fa6], [-3.0, 0.6, 0.5, K.rust], [-4.8, 0.44, 0.6, 0x8aa39a], [-6.6, 0.5, 0.5, K.linen]] as const).forEach(([u, w, h, c], i) => {
    art(hs, u, 1.35 + (i % 2) * 0.1, w, h, c, i % 3 ? K.walnut : K.ink, [[0, 0, w, h * 0.3, K.taupe], [w * 0.1, h * 0.3, w * 0.3, h * 0.34, K.shade, 'sphere']]);
  });
  // Pencil marks by Forty's door, one a year. The one near the top is Mick's, done once, for scale.
  hn(-3.35, 0.6, 0.01, 0.22, 1.5, 0.012, K.linen, g);
  for (const [y, c] of [[0.86, K.navy], [0.97, K.navy], [1.05, K.navy], [1.14, K.navy], [1.2, K.navy], [1.24, K.navy], [1.95, C.red]] as const) hn(-3.35, y, 0.018, 0.14, 0.014, 0.006, c, g);
  // Framed patent, rejected: the stamp is the biggest thing on it.
  art(hn, 5.6, 1.15, 1.1, 0.8, K.slate, K.steel, [[-0.2, 0.3, 0.36, 0.36, K.chalk, 'sphere'], [-0.2, 0.35, 0.26, 0.26, K.slate, 'sphere'], [0.12, 0.47, 0.3, 0.02, K.chalk], [0.26, 0.14, 0.34, 0.24, C.red, 'round']]);
  hn(1.9, 1.4, 0.02, 0.12, 0.16, 0.04, K.enamel, g); hn(1.9, 1.5, 0.042, 0.03, 0.03, 0.008, C.lime, lit); // thermostat
  hn(7.9, 0.9, 0.08, 0.14, 0.46, 0.14, C.red, gh('cyl')); hn(7.9, 1.36, 0.08, 0.06, 0.08, 0.06, K.ink, gh('cyl')); // extinguisher, by the lab door, well used
  // Round the lab door: warning stripes and what the last bang left on the paint.
  he(0.1, 2.72, 0.006, 1.1, 0.34, 0.008, K.soot, gh('sphere')); he(-0.5, 2.6, 0.006, 0.5, 0.3, 0.008, K.soot, gh('sphere'));
  for (let i = 0; i < 7; i++) he(-0.6 + i * 0.2, 2.51, 0.012, 0.2, 0.12, 0.012, i % 2 ? K.ink : K.hazard, g);
  F(2.6, H - 0.05, -0.9, 0.16, 0.05, 0.16, K.enamel, gh('cyl')); F(2.6, H - 0.06, -0.9, 0.03, 0.012, 0.03, C.red, lit); // smoke detector, tested weekly
  F(-2.9, H - 0.012, -0.9, 0.9, 0.012, 0.7, K.trim, g); F(-2.9, H - 0.4, -0.6, 0.015, 0.4, 0.015, K.ink, g); // attic hatch
  F(-2.2, 0.3, -0.142, 0.08, 0.1, 0.03, K.enamel, lit); // night light
  F(6.4, 0, -0.5, 0.2, 0.04, 0.2, K.steel, gh('cyl')); F(6.4, 0.04, -0.5, 0.1, 0.05, 0.1, C.portal, lt('dome')); // toy saucer, parked
  for (const x of [-5.5, -0.5, 5]) ceilingLight(x, -0.9, 0.5);
}

/** Forty's room (x -8.4..-3.6, z -5.9..-1.9): a bunk with a ladder you can climb, homework under the window, toys on the rug. */
function fortyRoom({ F, at, art, chair, spines, screen, ceilingLight }: Kit): void {
  const n = at(-6.0, N + FACE, 0), s = at(-6.0, HN - FACE, 2), w = at(W + FACE, -3.9, 1), e = at(BATH - FACE, -3.9, 3);
  F(-6.3, 0.012, -3.75, 2.3, 0.02, 2.3, 0x66788c, gh('cyl')); F(-6.3, 0.014, -3.75, 1.7, 0.02, 1.7, 0x7a8ea4, gh('cyl')); // round rug

  // Bunk against the bathroom wall: he sleeps below; the top is a fort, and Mick does not fit up there.
  F(-4.2, 0, -4.8, 1.1, 0.3, 2.1, K.oak); F(-4.2, 0.3, -4.8, 1.0, 0.2, 2.0, K.linen, so('round'));
  F(-4.2, 1.38, -4.8, 1.1, 0.12, 2.1, K.oak); F(-4.2, 1.5, -4.8, 1.0, 0.18, 2.0, K.linen, so('round'));
  for (const sx of [-0.52, 0.52]) for (const sz of [-1.02, 1.02]) F(-4.2 + sx, 0, -4.8 + sz, 0.08, 1.98, 0.08, K.oak, g);
  F(-4.74, 1.68, -5.05, 0.05, 0.26, 1.5, K.oak, g); F(-4.2, 1.5, -5.83, 1.1, 0.46, 0.04, K.oak, g);
  F(-4.2, 0.48, -4.5, 0.95, 0.12, 1.3, K.navy, gh('round')); F(-4.3, 0.5, -3.95, 0.7, 0.16, 0.3, K.navy, gh('round')); F(-4.2, 0.5, -5.5, 0.6, 0.12, 0.4, K.enamel, gh('round'));
  F(-3.95, 0.62, -5.5, 0.2, 0.2, 0.18, K.cork, gh('sphere')); F(-3.95, 0.8, -5.5, 0.14, 0.14, 0.14, K.cork, gh('sphere')); // a bear, older than he is
  F(-4.2, 1.66, -4.9, 0.95, 0.1, 1.4, C.teal, gh('round')); F(-4.2, 1.68, -5.52, 0.55, 0.12, 0.36, K.enamel, gh('round'));
  F(-4.4, 1.77, -4.3, 0.24, 0.012, 0.3, C.red, g); F(-4.1, 1.77, -4.45, 0.24, 0.012, 0.3, C.yellow, g); F(-3.9, 1.77, -4.1, 0.2, 0.06, 0.06, K.steel, gh('round')); F(-3.9, 1.78, -3.99, 0.05, 0.05, 0.02, K.linen, lit); // comics and a torch
  const bk = at(-4.75, -4.8, 3);
  for (const u of [-0.5, 0.5]) { bk(u, 0.04, 0.004, 0.9, 0.22, 0.008, K.oakDark, g); bk(u, 0.13, 0.012, 0.16, 0.03, 0.02, K.walnut, g); }
  // The ladder leans, so each rung starts a little further in: that is what lets you walk up it.
  for (let k = 0; k < 4; k++) {
    const z = -3.3 - k * 0.13;
    F(-3.94, 0.34 + k * 0.4, z, 0.5, 0.06, 0.16, K.oak);
    for (const dx of [-0.27, 0.27]) F(-3.94 + dx, Math.max(0, k * 0.4 - 0.06), z, 0.04, k ? 0.46 : 0.4, 0.05, K.oak, g);
  }

  // Desk under the window: homework half done, a papier-mache volcano that works rather too well.
  F(-6.55, 0.7, -5.52, 1.8, 0.05, 0.66, K.oak); F(-7.2, 0, -5.52, 0.46, 0.7, 0.6, K.oak);
  for (const z of [-5.78, -5.26]) F(-5.72, 0, z, 0.06, 0.7, 0.06, K.steel, gh('cyl'));
  for (const y of [0.1, 0.4]) { F(-7.2, y, -5.216, 0.38, 0.24, 0.008, K.oakDark, g); F(-7.2, y + 0.12, -5.205, 0.12, 0.03, 0.02, K.steel, g); }
  screen(at(-7.05, -5.62, 0), 0, 0.75, 0, 0.56, 0.4, K.mint);
  F(-7.05, 0.75, -5.36, 0.4, 0.02, 0.13, K.ink, g);
  F(-6.35, 0.75, -5.42, 0.36, 0.012, 0.26, K.enamel, g); F(-6.35, 0.764, -5.42, 0.012, 0.004, 0.26, K.steel, g);
  for (let i = 0; i < 3; i++) { F(-6.44, 0.764, -5.5 + i * 0.07, 0.12, 0.003, 0.014, K.navy, g); F(-6.26, 0.764, -5.48 + i * 0.07, 0.1 - i * 0.02, 0.003, 0.014, K.navy, g); }
  F(-6.1, 0.75, -5.3, 0.15, 0.012, 0.012, K.hazard, g);
  F(-6.62, 0.75, -5.74, 0.12, 0.02, 0.12, C.teal, gh('cyl')); F(-6.62, 0.77, -5.74, 0.025, 0.3, 0.025, C.teal, gh('cyl')); F(-6.56, 1.05, -5.68, 0.2, 0.1, 0.16, C.teal, gh('round')); F(-6.54, 1.035, -5.64, 0.08, 0.02, 0.08, K.linen, lit);
  F(-5.95, 0.75, -5.6, 0.38, 0.015, 0.32, K.leaf, g); F(-5.95, 0.765, -5.6, 0.3, 0.24, 0.3, K.taupe, gh('cone')); F(-5.95, 0.95, -5.6, 0.1, 0.08, 0.1, C.tangerine, lt('sphere')); F(-5.84, 0.84, -5.52, 0.05, 0.1, 0.05, C.tangerine, lt('sphere'));
  F(-6.82, 0.75, -5.36, 0.08, 0.1, 0.08, K.rust, gh('cyl')); F(-6.82, 0.85, -5.36, 0.02, 0.08, 0.02, K.hazard, gh('cyl'));
  chair(at(-6.45, -4.7, 2), C.teal, K.steel);
  F(-6.95, 0.012, -4.25, 0.2, 0.006, 0.28, K.enamel, g); F(-6.9, 0.018, -4.33, 0.09, 0.004, 0.09, C.red, gh('cyl')); // the last test, under the chair
  for (const [x, z] of [[-5.9, -4.95], [-5.82, -5.08], [-6.0, -5.12]] as const) F(x, 0, z, 0.08, 0.08, 0.08, K.enamel, gh('sphere'));

  // Toy shelf under the west window, laundry in the corner.
  const ts = at(-7.97, -4.1, 1);
  F(-8.17, 0, -4.1, 0.4, 0.9, 1.7, K.enamel); F(-8.16, 0.9, -4.1, 0.44, 0.04, 1.76, K.oak, g);
  for (const u of [-0.56, 0, 0.56]) for (const y of [0.06, 0.48]) ts(u, y, 0.004, 0.5, 0.36, 0.008, K.shade, g);
  ts(-0.56, 0.08, 0.012, 0.26, 0.26, 0.012, C.red, gh('sphere'));
  ts(-0.07, 0.06, 0.012, 0.14, 0.14, 0.012, C.yellow, g); ts(0.08, 0.06, 0.012, 0.14, 0.14, 0.012, C.blue, g); ts(0, 0.2, 0.012, 0.14, 0.14, 0.012, C.red, g);
  ts(0.56, 0.06, 0.012, 0.18, 0.2, 0.012, K.steel, g); ts(0.56, 0.26, 0.012, 0.12, 0.1, 0.012, K.steel, g); ts(0.53, 0.29, 0.02, 0.03, 0.03, 0.008, C.red, lit);
  spines(ts, -0.78, -0.34, 0.49, 0.012, 0.3);
  ts(0, 0.48, 0.012, 0.3, 0.18, 0.012, K.leaf, gh('round')); ts(0.14, 0.6, 0.012, 0.08, 0.16, 0.012, K.leaf, gh('round'));
  ts(0.56, 0.48, 0.012, 0.4, 0.2, 0.012, C.tangerine, gh('round'));
  F(-8.15, 0.94, -3.5, 0.14, 0.34, 0.14, K.enamel, gh('cyl')); F(-8.15, 1.28, -3.5, 0.14, 0.16, 0.14, C.red, gh('cone')); // rocket
  F(-8.15, 0.94, -4.1, 0.32, 0.28, 0.32, K.glass, gh('sphere')); F(-8.02, 1.06, -4.06, 0.03, 0.05, 0.08, C.tangerine, gh('sphere')); // fish bowl, fish
  F(-8.15, 0.94, -4.7, 0.14, 0.06, 0.14, K.steel, gh('cyl')); F(-8.15, 1.0, -4.7, 0.1, 0.24, 0.1, K.rose, lt('cyl')); F(-8.15, 1.24, -4.7, 0.1, 0.06, 0.1, K.steel, gh('cone'));
  F(-8.05, 0, -5.5, 0.5, 0.5, 0.5, K.cork, so('cyl')); F(-8.05, 0.46, -5.5, 0.46, 0.2, 0.46, K.navy, gh('dome')); F(-7.82, 0.3, -5.4, 0.06, 0.22, 0.12, K.enamel, gh('round'));

  // Dresser with a drawer left out, beanbag in the corner the door hides.
  const dr = at(-7.6, -2.45, 2);
  F(-7.6, 0, -2.2, 1.4, 1.2, 0.5, K.oak, so('round'));
  for (const y of [0.1, 0.84]) { dr(0, y, 0.004, 1.3, 0.3, 0.008, K.oakDark, g); for (const u of [-0.36, 0.36]) dr(u, y + 0.13, 0.014, 0.05, 0.05, 0.03, K.mustard, gh('sphere')); }
  dr(0.36, 0.48, 0.004, 0.62, 0.3, 0.008, K.oakDark, g);
  F(-7.25, 0.48, -2.6, 0.62, 0.26, 0.3, K.oakDark); F(-7.25, 0.72, -2.62, 0.5, 0.1, 0.24, C.tangerine, gh('round')); F(-7.05, 0.5, -2.77, 0.14, 0.24, 0.04, C.tangerine, gh('round'));
  F(-7.9, 1.2, -2.2, 0.44, 0.22, 0.16, K.ink, gh('round'));
  for (const dx of [-0.13, 0.13]) F(-7.9 + dx, 1.25, -2.286, 0.12, 0.12, 0.012, K.steel, gh('sphere'));
  F(-7.3, 1.2, -2.15, 0.1, 0.03, 0.1, K.walnut, gh('cyl')); F(-7.3, 1.23, -2.15, 0.04, 0.08, 0.04, K.mustard, gh('cyl')); F(-7.3, 1.31, -2.15, 0.12, 0.1, 0.12, K.mustard, gh('sphere'));
  F(-7.0, 1.2, -2.2, 0.2, 0.16, 0.14, K.rose, gh('sphere')); F(-6.92, 1.26, -2.2, 0.06, 0.06, 0.06, K.rose, gh('sphere'));
  F(-6.42, 0, -2.5, 0.9, 0.55, 0.9, K.mustard, so('dome')); F(-6.37, 0.5, -2.5, 0.24, 0.012, 0.3, C.blue, g);

  // What is out on the rug: a train on its loop, a tower, a saucer, a ball.
  F(-6.5, 0.03, -3.9, 1.1, 0.012, 1.1, K.walnut, gh('cyl')); F(-6.5, 0.032, -3.9, 0.92, 0.012, 0.92, 0x7a8ea4, gh('cyl'));
  F(-6.0, 0.042, -3.9, 0.08, 0.09, 0.18, C.red, g); F(-6.0, 0.13, -3.84, 0.05, 0.05, 0.05, K.ink, gh('cyl')); F(-6.03, 0.042, -3.68, 0.08, 0.07, 0.15, C.blue, g); F(-6.1, 0.042, -3.52, 0.08, 0.07, 0.14, C.yellow, g);
  ([[C.yellow, 0, 0], [C.blue, 0.012, 0.01], [C.red, -0.01, 0.006], [C.lime, 0.006, -0.01]] as const).forEach(([c, dx, dz], i) => F(-5.6 + dx, i * 0.12, -3.2 + dz, 0.12, 0.12, 0.12, c, g));
  for (const [x, z, c] of [[-5.3, -3.45, C.red], [-5.75, -2.95, C.blue], [-5.2, -3.0, C.yellow]] as const) F(x, 0, z, 0.12, 0.12, 0.12, c, g);
  F(-6.9, 0, -3.05, 0.26, 0.05, 0.26, K.steel, gh('cyl')); F(-6.9, 0.05, -3.05, 0.14, 0.08, 0.14, C.portal, lt('dome'));
  F(-5.35, 0, -4.4, 0.28, 0.28, 0.28, C.tangerine, gh('sphere'));

  // Posters: a rocket, a ringed planet, a monster, a dinosaur. Glow stars over the bunk, planets on strings.
  art(w, -1.3, 1.15, 0.8, 1.1, K.navy, K.ink, [[0, 0.3, 0.16, 0.44, K.enamel, 'round'], [0, 0.74, 0.16, 0.16, C.red, 'prismZ'], [0, 0.14, 0.12, 0.18, C.tangerine, 'sphere'], [-0.26, 0.82, 0.05, 0.05, K.hazard, 'sphere'], [0.24, 0.56, 0.05, 0.05, K.hazard, 'sphere'], [0.2, 0.92, 0.04, 0.04, K.enamel, 'sphere'], [-0.22, 0.4, 0.04, 0.04, K.enamel, 'sphere']]);
  art(s, 1.95, 1.5, 0.7, 0.8, K.ink, K.ink, [[0, 0.22, 0.36, 0.36, K.mustard, 'sphere'], [0, 0.35, 0.62, 0.1, K.rose, 'sphere'], [-0.24, 0.66, 0.04, 0.04, K.enamel, 'sphere'], [0.22, 0.1, 0.04, 0.04, K.enamel, 'sphere']]);
  art(s, 1.12, 1.55, 0.6, 0.7, C.teal, K.ink, [[0, 0.06, 0.4, 0.42, C.violet, 'round'], [-0.09, 0.3, 0.1, 0.1, K.enamel, 'sphere'], [0.09, 0.3, 0.1, 0.1, K.enamel, 'sphere'], [0, 0.12, 0.22, 0.06, K.enamel]]);
  art(e, 1.3, 1.25, 0.7, 0.9, K.mustard, K.ink, [[-0.04, 0.14, 0.4, 0.26, K.leaf, 'round'], [0.14, 0.36, 0.12, 0.3, K.leaf, 'round'], [0.2, 0.62, 0.2, 0.12, K.leaf, 'round'], [-0.2, 0.1, 0.08, 0.14, K.leaf]]);
  art(n, 0.94, 1.3, 0.46, 0.56, K.cork, K.oak, [[-0.08, 0.3, 0.2, 0.2, K.enamel], [0.1, 0.08, 0.16, 0.2, C.yellow], [-0.1, 0.06, 0.14, 0.14, K.rose]]);
  for (const [x, z] of [[-4.5, -5.5], [-4.0, -5.2], [-4.4, -4.7], [-3.9, -4.3], [-4.6, -4.1], [-4.1, -3.6], [-5.0, -5.0], [-5.2, -4.2]] as const) F(x, H - 0.012, z, 0.08, 0.012, 0.08, C.lime, lt('cyl'));
  F(-7.2, H - 0.5, -4.6, 0.02, 0.5, 0.02, K.ink, gh('cyl')); F(-7.2, H - 0.5, -4.6, 0.7, 0.015, 0.015, K.ink, g); F(-7.2, H - 0.5, -4.6, 0.015, 0.015, 0.7, K.ink, g);
  for (const [dx, dz, sz, c] of [[-0.35, 0, 0.2, K.mustard], [0.35, 0, 0.14, C.blue], [0, -0.35, 0.16, C.red], [0, 0.35, 0.22, K.rose]] as const) { F(-7.2 + dx, H - 0.5 - 0.16 - sz, -4.6 + dz, sz, sz, sz, c, gh('sphere')); F(-7.2 + dx, H - 0.5 - 0.16, -4.6 + dz, 0.01, 0.16, 0.01, K.ink, g); }
  // On the door, his side: keep out.
  const dp = at(-5.41, -2.6, 1);
  dp(0, 1.35, 0.004, 0.44, 0.3, 0.008, K.hazard, g);
  for (const u of [-0.14, 0, 0.14]) dp(u, 1.35, 0.01, 0.06, 0.3, 0.006, K.ink, g);
  F(-5.5, 0.05, -5.4, 0.2, 0.03, 0.74, K.rust, gh('round'));
  for (const dz of [-0.24, 0.24]) for (const dx of [-0.08, 0.08]) F(-5.5 + dx, 0, -5.4 + dz, 0.04, 0.05, 0.07, K.enamel, gh('sphere'));
  ceilingLight(-6.2, -3.2);
}

/** Bathroom (x -3.4..-0.6, z -5.9..-1.9). */
function bathroom({ F, at, art, flask, ceilingLight }: Kit): void {
  const bw = at(BATH + FACE, -3.7, 1), be = at(BW - FACE, -3.4, 3);
  F(-2.45, 0, -5.45, 1.8, 0.56, 0.82, K.enamel, so('round')); F(-2.45, 0.5, -5.45, 1.56, 0.07, 0.58, 0x9fc9cf, gh('round')); // tub, run and forgotten
  for (const [x, z, sz] of [[-2.9, -5.5, 0.2], [-2.75, -5.36, 0.14], [-3.0, -5.34, 0.12]] as const) F(x, 0.55, z, sz, sz * 0.6, sz, K.enamel, gh('sphere'));
  F(-2.0, 0.56, -5.42, 0.1, 0.08, 0.12, K.hazard, gh('sphere')); F(-2.0, 0.62, -5.37, 0.07, 0.07, 0.07, K.hazard, gh('sphere')); F(-2.0, 0.64, -5.32, 0.03, 0.02, 0.04, C.tangerine, g); // duck
  F(-3.2, 0.56, -5.45, 0.06, 0.2, 0.06, K.steel, gh('cyl')); F(-3.12, 0.72, -5.45, 0.18, 0.04, 0.04, K.steel, g);
  F(-2.45, 2.1, -5.02, 1.9, 0.04, 0.04, K.steel, g); F(-1.72, 0.5, -5.02, 0.5, 1.6, 0.07, 0xc7b98f, so('round'));
  for (const [x, c] of [[-3.2, C.teal], [-3.05, K.rose], [-2.9, K.enamel]] as const) F(x, 0.56, -5.8, 0.07, 0.16, 0.07, c, gh('cyl'));
  F(-0.95, 0, -5.3, 0.45, 0.42, 0.6, K.enamel, so('round')); F(-0.95, 0.2, -5.74, 0.5, 0.65, 0.24, K.enamel, so('round')); F(-0.95, 0.42, -5.3, 0.4, 0.03, 0.5, K.stone, gh('round'));
  flask(-1.05, 0.85, -5.74, C.lime, 0.7);
  for (let i = 0; i < 3; i++) F(-0.82, 0.85 + i * 0.1, -5.74, 0.1, 0.1, 0.1, K.enamel, gh('cyl'));
  F(-1.38, 0, -5.72, 0.14, 0.08, 0.14, K.rust, gh('dome')); F(-1.38, 0.08, -5.72, 0.03, 0.44, 0.03, K.oak, gh('cyl')); // plunger
  F(-3.1, 0, -3.7, 0.52, 0.85, 1.0, K.cabinet); F(-3.09, 0.85, -3.7, 0.56, 0.05, 1.04, K.enamel, g); F(-3.08, 0.86, -3.7, 0.36, 0.05, 0.5, K.steel, gh('round')); // vanity
  F(-3.3, 0.9, -3.7, 0.04, 0.16, 0.04, K.steel, gh('cyl')); F(-3.24, 1.04, -3.7, 0.14, 0.03, 0.03, K.steel, g);
  F(-3.2, 0.9, -3.3, 0.08, 0.1, 0.08, K.glass, gh('cyl')); F(-3.21, 1.0, -3.3, 0.015, 0.1, 0.015, C.red, g); F(-3.18, 1.0, -3.29, 0.015, 0.12, 0.015, C.blue, g);
  F(-3.1, 0.9, -4.1, 0.1, 0.03, 0.07, K.rose, gh('round'));
  for (const u of [-0.24, 0.24]) F(-2.836, 0.1, -3.7 - u, 0.008, 0.66, 0.44, K.drawer, g);
  art(bw, 0, 1.2, 0.8, 0.8, K.glass, K.steel, [[0.2, 0.4, 0.06, 0.3, K.enamel, 'round'], [0.28, 0.5, 0.04, 0.16, K.enamel, 'round']]);
  F(-3.1, 0, -2.5, 0.44, 0.6, 0.44, K.cork, so('cyl')); F(-3.1, 0.56, -2.5, 0.4, 0.14, 0.4, K.rust, gh('dome')); // hamper
  be(0, 1.2, 0.05, 0.8, 0.03, 0.03, K.steel, g); be(-0.2, 0.75, 0.05, 0.3, 0.5, 0.07, K.rust, gh('round')); be(0.2, 0.85, 0.05, 0.3, 0.4, 0.07, K.sofa, gh('round'));
  F(-2.1, 0.012, -4.5, 1.0, 0.03, 0.6, 0x7f9aa0, gh('round')); F(-1.2, 0, -2.4, 0.3, 0.04, 0.3, K.ink, gh('round')); F(-1.2, 0.04, -2.32, 0.1, 0.006, 0.06, K.enamel, g);
  F(-1.7, 0.012, -4.05, 0.5, 0.008, 0.36, 0xa9cdd2, gh('cyl')); // somebody got out in a hurry
  ceilingLight(-2, -3.4, 0.5);
}

/** Back hall (x -0.4..1.4): coats, boots, the door to the yard. */
function backHall({ F, at, art, ceilingLight }: Kit): void {
  const e = at(BE - FACE, -3.9, 3), w = at(BW + FACE, -3.2, 1);
  F(0.5, 0.012, -5.3, 1.1, 0.02, 0.7, K.taupe, g);
  e(0, 1.6, 0.02, 1.6, 0.08, 0.03, K.walnut, g);
  for (const u of [-0.5, 0.1, 0.6]) e(u, 1.57, 0.06, 0.05, 0.05, 0.08, K.ink, g);
  e(-0.5, 0.85, 0.11, 0.3, 0.75, 0.2, K.mustard, gh('round')); e(0.1, 0.95, 0.11, 0.3, 0.65, 0.2, K.sofa, gh('round')); e(0.6, 0.7, 0.11, 0.32, 0.9, 0.2, K.enamel, gh('round')); // the lab coat that is allowed outside
  e(0, 2.0, 0.13, 1.7, 0.04, 0.26, K.walnut);
  e(-0.5, 2.04, 0.13, 0.36, 0.26, 0.22, K.cork, g); e(0.2, 2.04, 0.13, 0.3, 0.2, 0.2, K.sofa, g); e(0.62, 2.04, 0.13, 0.24, 0.14, 0.22, C.teal, gh('dome'));
  F(1.2, 0, -3.9, 0.32, 0.04, 1.2, K.ink, gh('round'));
  F(1.2, 0.04, -4.25, 0.2, 0.3, 0.26, K.taupe, gh('round')); F(1.2, 0.04, -3.95, 0.2, 0.3, 0.26, K.taupe, gh('round')); F(1.2, 0.04, -3.55, 0.18, 0.18, 0.24, K.walnut, gh('round'));
  art(w, 0, 1.3, 0.5, 0.6, 0x8aa39a, K.walnut, [[0, 0, 0.5, 0.2, K.leaf], [0.1, 0.3, 0.12, 0.12, C.yellow, 'sphere']]);
  w(0.9, 1.3, 0.02, 0.3, 0.1, 0.03, K.walnut, g);
  for (const u of [0.8, 0.9, 1.0]) w(u, 1.2, 0.04, 0.02, 0.1, 0.02, K.mustard, g); // keys, most of them unlabelled
  F(-0.15, 0, -2.3, 0.3, 0.22, 0.4, K.linen, gh('round')); F(-0.15, 0.1, -2.3, 0.32, 0.02, 0.03, K.rust, g); // newspapers for recycling
  ceilingLight(0.5, -4, 0.5);
}

/** Mick's room (x 1.6..8.4, z -5.9..-1.9): an unmade bed, books in piles, a desk he thinks at, and more coffee cups than anyone needs. */
function mickRoom({ F, at, art, chair, flask, mug, bookcase, pile, scribble, r }: Kit): void {
  const n = at(5.0, N + FACE, 0), s = at(5.0, HN - FACE, 2), w = at(BE + FACE, -3.9, 1), e = at(E - FACE, -3.9, 3);
  F(4.3, 0.012, -3.85, 2.4, 0.02, 1.7, 0x7f6f5f, g); F(4.3, 0.014, -3.85, 2.1, 0.02, 1.4, 0x8d7c6a, g);
  F(3.9, 0.036, -3.6, 0.5, 0.006, 0.4, 0x7d9a6a, lt('cyl')); // something burnt through the rug, and is still warm

  // The bed, as he got out of it: duvet half on the floor, one pillow gone over the side.
  F(7.15, 0, -4.95, 2.3, 0.28, 1.8, K.walnut); F(7.15, 0.28, -4.95, 2.22, 0.26, 1.72, K.linen, so('round')); F(8.3, 0, -4.95, 0.08, 1.15, 1.8, K.walnut, so('round'));
  F(6.8, 0.5, -5.15, 1.4, 0.2, 1.25, K.taupe, gh('round')); F(6.4, 0.52, -4.45, 0.8, 0.22, 0.7, K.taupe, gh('round'));
  F(6.5, 0.12, -4.02, 1.1, 0.44, 0.06, K.taupe, gh('round')); F(6.5, 0, -3.78, 1.0, 0.2, 0.46, K.taupe, gh('round'));
  F(7.6, 0.53, -4.5, 0.5, 0.03, 0.8, 0xdcd4c2, gh('round')); F(7.5, 0.545, -4.2, 0.2, 0.004, 0.16, 0xb89878, gh('cyl'));
  F(7.85, 0.54, -5.35, 0.5, 0.14, 0.7, K.enamel, gh('round')); F(7.7, 0.6, -4.7, 0.55, 0.14, 0.6, K.enamel, gh('round')); F(7.35, 0, -3.55, 0.55, 0.14, 0.42, K.enamel, gh('round'));
  F(7.1, 0.7, -5.2, 0.28, 0.04, 0.2, K.rust, g); // the book he fell asleep under
  F(8.05, 0, -3.72, 0.5, 0.52, 0.5, K.walnut, so('round')); // nightstand
  F(8.15, 0.52, -3.62, 0.1, 0.22, 0.1, K.steel, gh('cyl')); F(8.15, 0.72, -3.62, 0.3, 0.22, 0.3, K.linen, lt('cone'));
  F(7.92, 0.52, -3.86, 0.12, 0.09, 0.07, K.ink, g); F(7.92, 0.545, -3.822, 0.08, 0.04, 0.006, C.red, lit);
  mug(7.9, 0.52, -3.58); mug(8.0, 0.52, -3.72, K.mustard); flask(8.2, 0.52, -3.9, C.portal, 0.7);

  // Desk: a terminal that is never off, papers, and the cups.
  const dk = at(5.55, -2.4, 2);
  F(5.2, 0.72, -2.3, 2.0, 0.06, 0.72, K.walnut); F(4.47, 0, -2.3, 0.5, 0.72, 0.66, K.walnut);
  for (const z of [-2.58, -2.02]) F(6.12, 0, z, 0.06, 0.72, 0.06, K.walnut, gh('cyl'));
  for (const y of [0.08, 0.3, 0.52]) { F(4.47, y, -2.634, 0.42, 0.18, 0.008, K.oakDark, g); F(4.47, y + 0.09, -2.644, 0.1, 0.025, 0.02, K.mustard, g); }
  F(5.55, 0.78, -2.2, 0.5, 0.42, 0.4, K.enamel, so('round'));
  dk(0, 0.86, 0.006, 0.38, 0.28, 0.012, K.shade, g); dk(0, 0.88, 0.014, 0.34, 0.24, 0.008, 0x2f4a3c, lit);
  for (let i = 0; i < 4; i++) scribble(dk, -0.15, 0.15 - (i % 2) * 0.08, 1.07 - i * 0.05, 0.02, C.portal, 0.022);
  F(5.55, 0.78, -2.54, 0.42, 0.03, 0.14, K.linen, gh('round'));
  for (let i = 0; i < 6; i++) F(4.78 + r.range(-0.03, 0.03), 0.78 + i * 0.012, -2.28 + r.range(-0.03, 0.03), 0.22, 0.012, 0.3, i % 3 ? K.enamel : K.linen, g);
  F(4.8, 0.855, -2.26, 0.12, 0.004, 0.1, 0x7d9a6a, lt('cyl'));
  for (let i = 0; i < 3; i++) F(6.0, 0.78 + i * 0.012, -2.12, 0.3, 0.012, 0.22, K.enamel, g);
  mug(4.36, 0.78, -2.52); mug(4.5, 0.78, -2.4, K.mustard); mug(5.08, 0.78, -2.1, K.rust, false); mug(5.08, 0.88, -2.1, K.sofa); mug(5.2, 0.78, -2.5, K.enamel, false);
  F(5.95, 0.78, -2.5, 0.1, 0.09, 0.09, K.enamel, gh('round')); F(6.03, 0.781, -2.52, 0.22, 0.004, 0.14, K.coffee, gh('cyl')); // and one on its side
  F(4.32, 0.78, -2.08, 0.12, 0.02, 0.12, K.steel, gh('cyl')); F(4.32, 0.8, -2.08, 0.025, 0.32, 0.025, K.steel, gh('cyl')); F(4.38, 1.1, -2.14, 0.2, 0.1, 0.16, K.steel, gh('round')); F(4.4, 1.085, -2.18, 0.08, 0.02, 0.08, K.linen, lit);
  chair(at(4.55, -2.85, 0), K.slate, K.steel);
  at(4.55, -3.05, 0)(0, 0.5, -0.24, 0.48, 0.52, 0.03, K.enamel, gh('round')); // yesterday's coat over the back
  F(3.95, 0, -2.2, 0.3, 0.36, 0.3, K.steel, gh('cyl'));
  for (const [x, y, z] of [[3.95, 0.36, -2.2], [4.02, 0.4, -2.16], [3.86, 0, -2.5], [4.12, 0, -2.62], [3.7, 0, -2.7]] as const) F(x, y, z, 0.09, 0.09, 0.09, K.enamel, gh('sphere'));
  // Over the desk: the wall he argues with. Notes, photographs, and string from each to the green thing in the middle.
  art(s, -0.2, 1.3, 1.8, 1.0, K.cork, K.walnut, [
    [0, 0.34, 0.3, 0.3, C.portal, 'sphere'], [0, 0.4, 0.18, 0.18, K.cork, 'sphere'],
    [-0.66, 0.66, 0.24, 0.2, K.enamel], [-0.62, 0.14, 0.2, 0.26, K.shade], [-0.3, 0.72, 0.16, 0.16, C.yellow], [0.4, 0.7, 0.26, 0.2, K.shade], [0.68, 0.36, 0.2, 0.24, K.enamel], [0.5, 0.08, 0.22, 0.16, K.rose], [0.1, 0.06, 0.16, 0.14, C.yellow], [-0.3, 0.1, 0.14, 0.18, K.enamel],
  ]);
  for (const [u, y, wu, h] of [[-0.6, 1.79, 0.42, 0.012], [-0.39, 1.69, 0.012, 0.11], [0.02, 1.86, 0.52, 0.012], [-0.24, 1.7, 0.012, 0.17], [0.35, 1.78, 0.26, 0.012], [0.22, 1.69, 0.012, 0.1], [-0.56, 1.56, 0.012, 0.16], [-0.4, 1.56, 0.34, 0.012], [0.4, 1.5, 0.012, 0.14], [0.2, 1.5, 0.42, 0.012]] as const) s(u, y, 0.056, wu, h, 0.006, C.red, g);

  bookcase(s, -2.4, 1.7, 2.2, K.walnut);
  for (const [u, n2] of [[-2.9, 3], [-2.3, 2], [-1.9, 4]] as const) for (let i = 0; i < n2; i++) s(u + i * 0.01, 2.2 + i * 0.05, 0.18, 0.3, 0.045, 0.22, r.pick(BOOKS), g);
  pile(7.0, 0, -2.6, 9); pile(7.38, 0, -2.56, 14); pile(7.9, 0, -2.62, 5);
  mug(7.38, 14 * 0.055, -2.56, K.rust);

  // Wardrobe, open: five identical coats. Dresser with the sock drawer out.
  const wd = at(2.26, -4.9, 1), dd = at(3.3, -5.35, 0);
  F(1.95, 0, -4.9, 0.62, 2.15, 1.6, K.walnut); F(2.56, 0, -4.12, 0.6, 2.0, 0.04, K.walnut);
  wd(-0.39, 0.1, 0.004, 0.74, 1.95, 0.008, K.shade, g); wd(-0.39, 1.84, 0.012, 0.7, 0.03, 0.012, K.steel, g);
  for (let i = 0; i < 5; i++) { wd(-0.67 + i * 0.14, 0.6, 0.012, 0.12, 1.2, 0.012, K.enamel, gh('round')); wd(-0.67 + i * 0.14, 0.14, 0.012, 0.1, 0.08, 0.012, K.ink, gh('round')); }
  wd(0.01, 0.1, 0.006, 0.012, 1.95, 0.008, K.shade, g); wd(0.1, 1.05, 0.02, 0.04, 0.04, 0.03, K.mustard, gh('sphere'));
  F(1.95, 2.15, -5.2, 0.5, 0.26, 0.8, K.taupe, gh('round')); F(1.95, 2.15, -4.5, 0.4, 0.2, 0.4, K.cork, g);
  F(3.3, 0, -5.6, 1.5, 0.9, 0.5, K.walnut, so('round'));
  for (let i = 0; i < 3; i++) { dd(0, 0.08 + i * 0.27, 0.004, 1.38, 0.22, 0.008, K.oakDark, g); for (const u of [-0.4, 0.4]) dd(u, 0.17 + i * 0.27, 0.014, 0.05, 0.05, 0.03, K.mustard, gh('sphere')); }
  F(3.7, 0.36, -5.22, 0.66, 0.2, 0.26, K.oakDark);
  for (const [dx, c] of [[-0.2, K.enamel], [-0.02, K.slate], [0.16, K.enamel], [0.26, C.tangerine]] as const) F(3.7 + dx, 0.54, -5.2, 0.14, 0.08, 0.16, c, gh('round'));
  pile(2.85, 0.9, -5.6, 4); mug(3.2, 0.9, -5.5, K.sofa); mug(3.32, 0.9, -5.66, K.enamel, false);
  F(3.5, 0.9, -5.7, 0.2, 0.26, 0.03, K.walnut, g); F(3.5, 0.93, -5.682, 0.15, 0.2, 0.008, 0x8aa39a, g);
  // An orrery: brass sun, three planets, one of them not from round here.
  F(3.85, 0.9, -5.6, 0.16, 0.03, 0.16, K.walnut, gh('cyl')); F(3.85, 0.93, -5.6, 0.025, 0.2, 0.025, K.mustard, gh('cyl')); F(3.85, 1.12, -5.6, 0.1, 0.1, 0.1, K.hazard, lt('sphere'));
  F(3.85, 1.16, -5.6, 0.4, 0.012, 0.012, K.mustard, g); F(3.67, 1.13, -5.6, 0.06, 0.06, 0.06, K.sofa, gh('sphere')); F(4.03, 1.13, -5.6, 0.05, 0.05, 0.05, K.rust, gh('sphere')); F(3.93, 1.2, -5.52, 0.05, 0.05, 0.05, C.portal, lt('sphere'));
  art(n, -1.7, 1.2, 0.9, 0.7, K.glass, K.walnut, [[0.2, 0.3, 0.06, 0.3, K.enamel, 'round']]);
  // Under the window: the piles that did not fit the shelves.
  pile(4.45, 0, -5.6, 16); pile(4.85, 0, -5.55, 9); pile(5.25, 0, -5.62, 12); pile(5.62, 0, -5.5, 4);
  F(4.85, 9 * 0.055, -5.55, 0.14, 0.12, 0.14, K.brick, gh('cyl')); F(4.85, 9 * 0.055 + 0.12, -5.55, 0.1, 0.2, 0.1, K.leaf, gh('round'));
  mug(5.25, 12 * 0.055, -5.62, K.mustard, false);
  n(-1.17, 0.5, 0.03, 0.4, 2.0, 0.06, K.slate, gh('round')); n(0.72, 0.9, 0.03, 0.9, 1.6, 0.06, K.slate, gh('round')); n(0, 2.5, 0.05, 2.6, 0.04, 0.04, K.walnut, g); // one curtain never opened
  F(5.55, 0, -4.8, 0.6, 0.46, 0.5, K.cork); F(5.5, 0.46, -4.82, 0.3, 0.16, 0.26, K.steel, gh('dome')); F(5.72, 0.46, -4.7, 0.03, 0.34, 0.03, K.steel, gh('cyl')); F(5.72, 0.8, -4.7, 0.06, 0.06, 0.06, C.red, lt('sphere')); // box of parts that never made it back to the lab
  for (let i = 0; i < 5; i++) F(3.1 + i * 0.17, 0.036, -3.3 + i * 0.05, 0.28, 0.05, 0.2, r.pick(BOOKS), g); // a pile that went over
  F(7.2, 0, -3.3, 0.1, 0.07, 0.24, K.rust, gh('round')); F(6.95, 0, -3.15, 0.1, 0.07, 0.24, K.rust, gh('round')); // slippers, not together
  F(5.0, 0.036, -4.2, 0.22, 0.012, 0.22, K.enamel, gh('cyl')); F(5.03, 0.048, -4.2, 0.14, 0.03, 0.05, K.oak, gh('round')); mug(5.3, 0.036, -4.05, K.enamel, false);
  // Walls: a blueprint, three diplomas (one on the floor), and a chart of elements with a few of his own added.
  art(w, -0.2, 1.3, 0.7, 0.9, K.slate, K.steel, [[0, 0.3, 0.4, 0.4, K.chalk, 'sphere'], [0, 0.34, 0.32, 0.32, K.slate, 'sphere'], [0, 0.49, 0.6, 0.012, K.chalk], [0, 0.14, 0.4, 0.012, K.chalk], [0.22, 0.14, 0.012, 0.2, K.chalk]]);
  art(e, 0.02, 1.3, 0.4, 0.3, K.linen, K.walnut, [[0.1, 0.04, 0.08, 0.08, C.red, 'sphere']]); art(e, 0.52, 1.42, 0.4, 0.3, K.linen, K.walnut, [[0.1, 0.04, 0.08, 0.08, K.mustard, 'sphere']]);
  F(8.3, 0, -2.9, 0.04, 0.34, 0.44, K.walnut, g); F(8.278, 0.04, -2.9, 0.008, 0.26, 0.36, K.linen, g);
  const tones = [K.rust, K.mustard, K.sofa, K.rose, K.mint, K.navy, C.portal];
  art(e, -1.05, 1.35, 1.36, 0.8, K.linen, K.walnut);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) if ((i > 1 && i < 6 ? j < 3 : true) && !(j === 3 && i === 1)) e(-1.05 - 0.56 + i * 0.16, 1.41 + j * 0.18, 0.046, 0.13, 0.14, 0.01, i === 7 && j === 3 ? C.portal : tones[(i + j * 2) % 6]!, i === 7 && j === 3 ? lit : g);
  F(4.6, H - 0.5, -3.9, 0.015, 0.5, 0.015, K.ink, gh('cyl')); F(4.6, H - 0.64, -3.9, 0.14, 0.16, 0.14, K.linen, lt('sphere')); // a bare bulb
}

/** Garage lab (x 8.6..18.4, z -5.9..5.9): the bench wall, the machine, the parts rack. The middle of the floor stays clear for whatever lands next. */
function garage({ F, at, art, flask, mug, jar, screen, scribble, cable }: Kit): void {
  const n = at(13.5, N + FACE, 0), w = at(E + FACE, 0, 1), e = at(GE - FACE, 0, 3);

  // --- Floor: paint, stains, chalk, cables -----------------------------------------
  F(13.5, 0.012, 2.6, 0.08, 0.01, 6.2, K.enamel, g);
  for (let i = 0; i < 10; i++) F(10.8 + i * 0.6, 0.012, -3.55, 0.6, 0.01, 0.14, i % 2 ? K.ink : K.hazard, g);
  F(11.6, 0.013, 2.2, 1.2, 0.01, 0.9, 0x77757c, gh('cyl')); F(12.2, 0.013, 0.4, 0.3, 0.01, 0.3, K.ink, g); // oil, drain
  F(15.2, 0.013, -2.6, 1.5, 0.01, 1.3, 0x7a7880, gh('cyl')); F(15.25, 0.015, -2.55, 0.8, 0.01, 0.7, 0x5f5d66, gh('cyl')); F(15.2, 0.017, -2.6, 0.3, 0.01, 0.26, 0x7d9a6a, lt('cyl')); // where the last one went off
  F(12.3, 0.013, -1.7, 1.7, 0.008, 1.7, K.chalk, gh('cyl')); F(12.3, 0.015, -1.7, 1.56, 0.008, 1.56, K.slab, gh('cyl')); // chalk ring: stand here, do not stand here
  for (let k = 0; k < 8; k++) F(12.3 + Math.cos(k * 0.785) * 1.0, 0.013, -1.7 + Math.sin(k * 0.785) * 1.0, 0.1, 0.008, 0.1, K.chalk, gh('cyl'));
  F(13.0, 0.012, -4.45, 3.4, 0.03, 0.8, 0x3b3944, gh('round')); // rubber mat at the bench
  cable([[9.5, 0.55], [10.9, 0.55], [10.9, -2.9], [14.3, -2.9], [14.3, -4.9]], C.red);
  cable([[16.7, -1.2], [14.9, -1.2], [14.9, -3.2], [16.5, -3.2], [16.5, -4.9]], K.ink, 0.014);
  cable([[16.75, -0.7], [15.6, -0.7], [15.6, 0.6], [17.2, 0.6]], C.teal, 0.016);
  F(15.6, 0.02, 0.9, 0.5, 0.05, 0.5, C.tangerine, gh('cyl')); F(15.6, 0.022, 0.9, 0.3, 0.06, 0.3, K.slab, gh('cyl'));

  // --- North wall: fabricator, the long bench under the chalkboard and pegboard, coil, parts rack ---
  const fb = at(9.75, -5.05, 1);
  F(9.2, 0, -5.05, 1.1, 2.15, 1.5, K.machine, so('round'));
  fb(0, 1.0, 0.004, 0.9, 0.65, 0.008, K.ink, g); fb(0, 1.05, 0.01, 0.8, 0.55, 0.008, C.portal, lit); fb(0, 1.12, 0.018, 0.26, 0.06, 0.006, C.portalCore, lit); fb(0, 1.18, 0.018, 0.12, 0.08, 0.006, C.portalCore, lt('sphere'));
  ([C.red, C.lime, K.hazard] as const).forEach((c, i) => fb(0.6, 1.5 - i * 0.14, 0.01, 0.07, 0.07, 0.02, c, lt('sphere')));
  for (let i = 0; i < 3; i++) fb(0, 0.14 + i * 0.1, 0.004, 0.9, 0.04, 0.008, K.ink, g);
  F(9.97, 0.6, -5.05, 0.44, 0.06, 0.9, C.metalDark); F(9.97, 0.66, -5.0, 0.2, 0.04, 0.2, K.steel, gh('cyl')); F(9.97, 0.7, -5.0, 0.1, 0.06, 0.1, C.portal, lt('dome')); // what it printed last: another small saucer
  F(9.2, 2.15, -5.3, 0.5, 0.3, 0.5, K.steel, gh('cyl')); F(9.2, 2.45, -5.3, 0.24, H - 2.45, 0.24, K.steel, gh('cyl'));
  F(9.1, 0, -3.3, 0.7, 1.7, 0.7, K.enamel, so('cyl')); // water heater, re-plumbed
  for (const y of [0.5, 1.3]) F(9.1, y, -3.3, 0.72, 0.05, 0.72, K.steel, gh('cyl'));
  F(9.1, 1.7, -3.3, 0.1, H - 1.7, 0.1, K.copper, gh('cyl')); F(8.95, 1.7, -3.46, 0.08, H - 1.7, 0.08, K.steel, gh('cyl')); F(9.46, 0.14, -3.3, 0.02, 0.06, 0.1, C.tangerine, lit);
  for (const y of [2.3, 2.6]) w(3.05, y, 0.04, 2.3, 0.05, 0.05, K.mustard, g); // ladder on its hooks
  for (let i = 0; i < 7; i++) w(2.06 + i * 0.33, 2.3, 0.04, 0.04, 0.3, 0.04, K.mustard, g);

  F(13.0, 0.88, -5.4, 5.5, 0.1, 0.92, K.walnut); // bench top, drawer units, lower shelf
  F(10.72, 0, -5.4, 0.86, 0.88, 0.84, C.metalDark); F(15.28, 0, -5.4, 0.86, 0.88, 0.84, C.red); F(13.0, 0.2, -5.45, 3.68, 0.06, 0.74, C.metalDark);
  for (const [x, c] of [[10.72, K.drawer], [15.28, 0xb3413f]] as const) for (let i = 0; i < 4; i++) { F(x, 0.06 + i * 0.2, -4.976, 0.76, 0.16, 0.008, c, g); F(x, 0.13 + i * 0.2, -4.966, 0.3, 0.025, 0.02, K.steel, g); }
  for (const x of [12.2, 13.8]) F(x, 0, -5.0, 0.1, 0.88, 0.1, C.metalDark, g);
  F(11.7, 0.26, -5.45, 0.7, 0.34, 0.4, C.red, gh('round')); F(11.7, 0.6, -5.45, 0.3, 0.05, 0.05, K.ink, g);
  F(12.6, 0.26, -5.5, 0.4, 0.28, 0.28, K.ink, g); for (const dx of [-0.1, 0.1]) F(12.6 + dx, 0.54, -5.5, 0.05, 0.05, 0.05, dx < 0 ? C.red : K.steel, gh('cyl'));
  F(13.3, 0.26, -5.4, 0.36, 0.36, 0.36, K.steel, gh('cyl')); F(14.2, 0.26, -5.4, 0.5, 0.1, 0.5, C.tangerine, gh('cyl')); F(14.2, 0.36, -5.4, 0.5, 0.1, 0.5, K.ink, gh('cyl'));

  // The chalkboard: where it is all worked out. A door between two places, a box round the answer, a curve that only goes up.
  n(-1.6, 1.16, 0.015, 3.1, 1.32, 0.03, K.walnut, g); n(-1.6, 1.22, 0.025, 2.98, 1.2, 0.03, K.board, g); n(-1.6, 1.14, 0.06, 2.6, 0.04, 0.1, K.walnut, g);
  n(-2.3, 1.18, 0.07, 0.1, 0.02, 0.02, K.chalk, g); n(-2.0, 1.18, 0.07, 0.07, 0.02, 0.02, K.rose, g); n(-0.9, 1.18, 0.07, 0.18, 0.05, 0.07, K.taupe, g);
  n(-2.5, 1.72, 0.045, 0.56, 0.56, 0.008, K.chalk, gh('sphere')); n(-2.5, 1.77, 0.05, 0.46, 0.46, 0.008, K.board, gh('sphere')); n(-2.5, 1.86, 0.055, 0.28, 0.28, 0.008, C.portal, gh('sphere')); n(-2.5, 1.93, 0.06, 0.14, 0.14, 0.008, K.board, gh('sphere'));
  n(-2.02, 1.99, 0.045, 0.3, 0.024, 0.008, K.chalk, g);
  for (const [u, y, wu, h] of [[-1.5, 1.8, 0.66, 0.02], [-1.5, 2.16, 0.66, 0.02], [-1.83, 1.8, 0.02, 0.38], [-1.17, 1.8, 0.02, 0.38]] as const) n(u, y, 0.045, wu, h, 0.008, K.chalk, g);
  scribble(n, -1.76, -1.24, 2.04, 0.045, K.chalk); scribble(n, -1.76, -1.3, 1.9, 0.045, K.hazard);
  for (const y of [1.56, 1.44, 1.32]) scribble(n, -3.0, -1.3 - (y < 1.4 ? 0.5 : 0), y, 0.045, K.chalk);
  n(-2.3, 1.458, 0.05, 1.5, 0.016, 0.006, K.rose, g); // that line was wrong
  n(-0.98, 1.36, 0.045, 0.02, 0.62, 0.008, K.chalk, g); n(-0.62, 1.36, 0.045, 0.74, 0.02, 0.008, K.chalk, g);
  for (let i = 0; i < 7; i++) n(-0.9 + i * 0.1, 1.4 + 0.013 * i * i, 0.045, 0.045, 0.045, 0.008, K.rose, gh('sphere'));
  n(-0.3, 2.16, 0.045, 0.2, 0.2, 0.008, K.hazard, gh('sphere'));
  // Two figures in the corner of the board, one tall, one not.
  n(-0.62, 2.26, 0.045, 0.11, 0.11, 0.008, K.chalk, gh('sphere')); n(-0.62, 2.04, 0.045, 0.02, 0.22, 0.008, K.chalk, g); n(-0.62, 2.14, 0.045, 0.16, 0.016, 0.008, K.chalk, g);
  n(-0.8, 2.14, 0.045, 0.11, 0.11, 0.008, K.chalk, gh('sphere')); n(-0.8, 2.04, 0.045, 0.02, 0.1, 0.008, K.chalk, g);
  // Pegboard: every tool has its outline, and one outline has no tool.
  n(1.2, 1.2, 0.02, 2.0, 1.15, 0.03, K.cork, g);
  n(0.45, 1.42, 0.045, 0.04, 0.5, 0.02, K.walnut, g); n(0.45, 1.9, 0.045, 0.2, 0.08, 0.03, K.steel, g);
  n(0.78, 1.46, 0.045, 0.05, 0.5, 0.02, K.steel, g); n(0.78, 1.94, 0.045, 0.13, 0.13, 0.02, K.steel, gh('sphere'));
  n(1.26, 1.96, 0.045, 0.6, 0.14, 0.012, K.steel, g); n(1.62, 1.94, 0.045, 0.14, 0.18, 0.03, K.walnut, gh('round'));
  ([C.red, K.hazard, C.teal] as const).forEach((c, i) => { n(1.05 + i * 0.13, 1.3, 0.045, 0.03, 0.26, 0.02, K.steel, g); n(1.05 + i * 0.13, 1.54, 0.045, 0.05, 0.13, 0.03, c, g); });
  n(1.86, 1.36, 0.045, 0.2, 0.2, 0.04, K.hazard, gh('sphere')); n(1.86, 1.42, 0.066, 0.08, 0.08, 0.006, K.cork, gh('sphere'));
  n(1.96, 1.72, 0.036, 0.09, 0.4, 0.004, 0x9c7548, g); n(1.96, 2.1, 0.036, 0.2, 0.09, 0.004, 0x9c7548, g);
  n(1.55, 1.3, 0.045, 0.03, 0.3, 0.02, C.red, g); n(1.63, 1.3, 0.045, 0.03, 0.3, 0.02, C.red, g); n(1.59, 1.56, 0.045, 0.06, 0.12, 0.02, K.steel, g);
  // The shelf over it all: jars, tins, a radio that only gets one station.
  n(0, 2.54, 0.15, 5.4, 0.05, 0.3, K.walnut);
  ([C.lime, K.rose, C.portal, K.lilac, K.hazard, C.lime] as const).forEach((c, i) => jar(10.86 + i * 0.3, 2.59, -5.72, c, 0.9, 0.35 + (i % 3) * 0.2));
  n(-0.6, 2.59, 0.15, 0.36, 0.22, 0.24, K.cork, g); n(-0.15, 2.59, 0.15, 0.3, 0.3, 0.22, K.sofa, g);
  n(0.6, 2.59, 0.15, 0.38, 0.2, 0.16, K.rust, gh('round')); n(0.74, 2.79, 0.15, 0.012, 0.22, 0.012, K.steel, g); n(0.52, 2.66, 0.234, 0.1, 0.1, 0.006, K.linen, gh('sphere'));
  ([K.enamel, C.teal, C.tangerine] as const).forEach((c, i) => { n(1.2 + i * 0.22, 2.59, 0.15, 0.16, 0.18, 0.16, K.steel, gh('cyl')); n(1.2 + i * 0.22, 2.7, 0.15, 0.165, 0.05, 0.165, c, gh('cyl')); });
  n(2.2, 2.59, 0.15, 0.3, 0.2, 0.26, K.steel, gh('dome'));

  // On the bench, west to east: specimen jars, soldering, the thinking cap, two screens, the thing with the violet core.
  n(-2.6, 0.98, 0.3, 0.9, 0.04, 0.22, K.walnut, g);
  ([C.lime, K.rose, C.portal, K.lilac] as const).forEach((c, i) => jar(10.57 + i * 0.22, 1.02, -5.58, c, 1, 0.4 + (i % 2) * 0.3));
  n(-2.2, 0.98, 0.76, 0.5, 0.06, 0.06, K.slate, gh('round')); n(-2.4, 0.98, 0.66, 0.4, 0.06, 0.06, K.linen, gh('round')); // rolled drawings
  n(-1.75, 0.98, 0.5, 0.26, 0.12, 0.2, K.ink, gh('round')); n(-1.8, 1.02, 0.604, 0.06, 0.05, 0.006, C.tangerine, lit); // soldering station
  n(-1.5, 0.98, 0.5, 0.06, 0.16, 0.06, K.steel, gh('cyl')); n(-1.5, 1.12, 0.54, 0.04, 0.04, 0.2, C.tangerine, g); n(-1.5, 1.125, 0.66, 0.02, 0.02, 0.05, K.hazard, lit);
  n(-1.62, 0.98, 0.74, 0.34, 0.015, 0.22, K.leaf, g);
  for (const [du, dv, c] of [[-0.08, 0, K.ink], [0.06, 0.04, K.ink], [0.02, -0.06, K.mustard], [-0.12, 0.06, K.steel]] as const) n(-1.62 + du, 0.995, 0.74 + dv, 0.06, 0.02, 0.04, c, g);
  n(-1.92, 0.98, 0.74, 0.1, 0.08, 0.1, K.steel, gh('cyl'));
  n(-1.3, 0.98, 0.78, 0.03, 0.26, 0.03, K.steel, gh('cyl')); n(-1.3, 1.22, 0.78, 0.2, 0.02, 0.02, K.steel, g); n(-1.38, 1.1, 0.78, 0.14, 0.14, 0.012, K.glass, gh('sphere'));
  n(-1.0, 0.98, 0.42, 0.16, 0.06, 0.16, K.walnut, gh('cyl')); n(-1.0, 1.02, 0.42, 0.24, 0.3, 0.24, K.linen, gh('sphere')); n(-1.0, 1.2, 0.42, 0.32, 0.18, 0.32, K.steel, gh('dome')); // the thinking cap on its block
  ([C.red, C.lime, K.hazard] as const).forEach((c, i) => n(-1.1 + i * 0.1, 1.35 - Math.abs(i - 1) * 0.04, 0.42, 0.05, 0.06, 0.05, c, lt('sphere')));
  n(-0.62, 0.98, 0.4, 0.26, 0.16, 0.2, K.sofa, g); n(-0.68, 1.04, 0.504, 0.05, 0.05, 0.006, K.enamel, gh('sphere')); n(-0.56, 1.06, 0.504, 0.03, 0.03, 0.006, C.lime, lit); n(-0.82, 1.1, 0.42, 0.16, 0.012, 0.012, C.red, g);
  screen(n, -0.1, 0.98, 0.28, 0.9, 0.6, 0x2f4a3c); screen(n, 0.72, 0.98, 0.3, 0.6, 0.45, K.mint);
  for (let i = 0; i < 6; i++) scribble(n, -0.46, 0.26 - (i % 3) * 0.14, 1.52 - i * 0.065, 0.33, C.portal, 0.026);
  for (let i = 0; i < 8; i++) n(0.5 + i * 0.062, 1.26 + Math.sin(i * 1.1) * 0.08, 0.35, 0.03, 0.03, 0.006, K.slate, gh('sphere'));
  n(0.3, 1.62, 0.32, 0.07, 0.07, 0.01, C.yellow, g); n(0.98, 1.44, 0.34, 0.06, 0.06, 0.01, K.rose, g); // notes to self
  n(-0.1, 0.98, 0.72, 0.5, 0.025, 0.16, K.ink, gh('round')); n(0.3, 0.98, 0.74, 0.06, 0.03, 0.1, K.ink, gh('round'));
  n(1.25, 0.98, 0.5, 0.4, 0.04, 0.3, C.metalDark, g);
  for (const du of [-0.13, 0.13]) n(1.25 + du, 1.02, 0.5, 0.04, 0.3, 0.04, K.steel, gh('cyl'));
  n(1.25, 1.1, 0.5, 0.18, 0.18, 0.18, C.violet, lt('sphere')); n(1.25, 1.18, 0.5, 0.3, 0.03, 0.3, K.copper, gh('cyl')); n(1.25, 1.3, 0.5, 0.02, 0.24, 0.02, K.steel, gh('cyl')); n(1.25, 1.54, 0.5, 0.05, 0.05, 0.05, C.red, lt('sphere'));
  n(1.95, 0.98, 0.76, 0.2, 0.16, 0.3, C.metalDark, gh('round')); n(1.95, 1.06, 0.93, 0.03, 0.03, 0.14, K.steel, g); // vise
  n(2.05, 0.98, 0.2, 0.12, 0.02, 0.12, K.hazard, gh('cyl')); n(2.05, 1.0, 0.2, 0.025, 0.34, 0.025, K.hazard, gh('cyl')); n(1.98, 1.3, 0.28, 0.2, 0.1, 0.18, K.hazard, gh('round')); n(1.96, 1.285, 0.32, 0.08, 0.02, 0.08, K.linen, lit);
  mug(13.95, 0.98, -5.12); mug(12.2, 0.98, -5.06, K.rust, false); mug(14.48, 0.98, -5.3, K.mustard);
  n(0.48, 0.98, 0.78, 0.22, 0.012, 0.22, K.enamel, gh('cyl')); n(0.48, 0.992, 0.78, 0.12, 0.025, 0.1, K.mustard, gh('round'));
  flask(15.1, 0.98, -5.62, K.rose, 1.3);
  F(12.75, 0, -4.35, 0.38, 0.62, 0.38, K.steel, so('cyl')); F(12.75, 0.62, -4.35, 0.4, 0.06, 0.4, K.rust, gh('cyl')); // stool

  // The coil. It is on. It is always on.
  F(16.55, 0, -5.3, 0.8, 0.28, 0.8, C.metalDark, so('round')); F(16.55, 0.28, -5.3, 0.3, 1.36, 0.3, K.enamel, so('cyl'));
  F(16.55, 0.28, -5.3, 0.62, 0.05, 0.62, K.copper, gh('cyl')); F(16.55, 0.33, -5.3, 0.46, 0.04, 0.46, K.copper, gh('cyl'));
  for (let i = 0; i < 10; i++) F(16.55, 0.42 + i * 0.12, -5.3, 0.34, 0.05, 0.34, K.copper, gh('cyl'));
  F(16.55, 1.64, -5.3, 0.84, 0.26, 0.84, K.steel, so('sphere')); F(16.55, 1.88, -5.3, 0.14, 0.14, 0.14, K.lilac, lt('sphere'));
  for (const [dx, dy, dz, sx, sy, sz] of [[0.52, 1.74, 0.1, 0.22, 0.02, 0.02], [0.63, 1.76, 0.1, 0.02, 0.14, 0.02], [-0.5, 1.82, 0.2, 0.2, 0.02, 0.02], [-0.6, 1.72, 0.2, 0.02, 0.12, 0.02], [0.1, 2.02, 0.3, 0.02, 0.2, 0.02], [0.1, 2.2, 0.38, 0.02, 0.02, 0.18]] as const) F(16.55 + dx, dy, -5.3 + dz, sx, sy, sz, K.lilac, lit);

  // Saucer spares: canopy, a landing leg, hull plate, cells. The bottom tier is crates, so nobody stands in the rack.
  for (const x of [17.78, 18.34]) for (const z of [-5.82, -4.55, -3.28]) F(x, 0, z, 0.06, 2.35, 0.06, C.metalDark, g);
  for (const y of [0.82, 1.52, 2.25]) F(18.06, y, -4.55, 0.62, 0.05, 2.6, C.metalDark);
  F(18.05, 0, -5.4, 0.58, 0.6, 0.8, K.hazard); for (let i = 0; i < 3; i++) F(17.756, 0.06, -5.66 + i * 0.26, 0.008, 0.48, 0.1, K.ink, g);
  F(18.05, 0, -4.55, 0.56, 0.74, 0.56, K.machine, so('cyl')); F(18.05, 0.36, -4.55, 0.58, 0.05, 0.58, K.steel, gh('cyl')); F(18.05, 0, -3.7, 0.56, 0.5, 0.7, K.cork);
  F(18.05, 0.87, -5.5, 0.3, 0.3, 0.3, K.steel, gh('cyl')); F(18.05, 1.17, -5.5, 0.3, 0.22, 0.3, C.metalDark, gh('cone')); F(18.05, 1.15, -5.5, 0.34, 0.03, 0.34, C.tangerine, lt('cyl'));
  for (let i = 0; i < 4; i++) F(18.05 + i * 0.02, 0.87 + i * 0.05, -4.75, 0.5, 0.04, 0.6 - i * 0.05, i % 2 ? K.steel : 0x8fa3a0, gh('round'));
  for (let i = 0; i < 3; i++) { F(18.05, 0.87, -4.1 + i * 0.22, 0.14, 0.3, 0.14, K.ink, gh('cyl')); F(18.05, 1.17, -4.1 + i * 0.22, 0.1, 0.04, 0.1, C.portal, lt('cyl')); }
  F(18.05, 1.57, -5.35, 0.6, 0.04, 0.6, K.steel, gh('cyl')); F(18.05, 1.61, -5.35, 0.54, 0.36, 0.54, K.glass, gh('dome'));
  F(18.05, 1.57, -4.5, 0.4, 0.05, 0.4, K.steel, gh('cyl')); F(18.05, 1.62, -4.5, 0.08, 0.5, 0.08, K.steel, gh('cyl')); F(18.05, 1.84, -4.5, 0.14, 0.14, 0.14, C.tangerine, gh('sphere'));
  F(18.05, 1.57, -3.75, 0.5, 0.14, 0.7, 0x8fa3a0, gh('round')); for (let i = 0; i < 3; i++) F(17.796, 1.62, -3.95 + i * 0.2, 0.012, 0.05, 0.08, C.lime, lit);
  F(18.05, 2.3, -5.3, 0.5, 0.34, 0.7, K.cork, g); F(18.0, 2.3, -4.6, 0.1, 0.1, 0.8, K.slate, gh('round')); F(18.14, 2.3, -4.5, 0.1, 0.1, 0.8, K.linen, gh('round')); F(18.0, 2.3, -3.75, 0.04, 0.5, 0.5, K.steel, gh('sphere'));
  F(18.05, 1.88, -3.238, 0.4, 0.26, 0.016, C.tangerine, g); F(18.05, 1.96, -3.226, 0.28, 0.07, 0.008, K.ink, gh('sphere')); F(18.05, 2.0, -3.226, 0.13, 0.09, 0.008, K.ink, gh('sphere'));

  // --- East wall: the machine, crates, specimens along the window ------------------
  F(17.45, 0, -1.2, 1.6, 0.2, 1.6, C.metalDark, so('cyl')); F(17.45, 0.2, -1.2, 1.0, 0.42, 1.0, K.steel, so('dome'));
  F(17.45, 0.95, -1.2, 0.38, 0.38, 0.38, C.portal, lt('sphere')); // the core hangs there on its own; nobody is sure why
  F(17.45, 0.2, -1.92, 0.2, 2.0, 0.2, K.steel, so('cyl')); F(17.45, 0.2, -0.48, 0.2, 1.25, 0.2, K.steel, so('cyl')); F(17.45, 2.2, -1.92, 0.28, 0.28, 0.28, C.lime, lt('sphere'));
  for (const [z, ys] of [[-1.92, [0.6, 1.2, 1.8]], [-0.48, [0.6, 1.1]]] as const) for (const y of ys) F(17.45, y, z, 0.24, 0.06, 0.24, K.copper, gh('cyl'));
  for (const [dx, c] of [[-0.04, C.red], [0.02, K.hazard], [0.06, C.teal]] as const) F(17.45 + dx, 1.45, -0.48, 0.02, 0.16, 0.02, c, g);
  e(-1.2, 0.3, 0.03, 1.5, 1.5, 0.06, C.metalDark, g);
  for (const [u, c] of [[-1.7, K.enamel], [-1.3, K.enamel], [-0.9, K.hazard]] as const) { e(u, 1.3, 0.066, 0.26, 0.26, 0.012, c, gh('sphere')); e(u + 0.03, 1.42, 0.074, 0.02, 0.1, 0.006, K.ink, g); }
  for (let i = 0; i < 6; i++) e(-1.75 + i * 0.22, 0.9, 0.066, 0.06, 0.12, 0.02, i % 3 ? K.steel : C.red, g);
  for (let i = 0; i < 4; i++) e(-1.6 + i * 0.26, 0.56, 0.066, 0.07, 0.07, 0.012, [C.lime, C.red, C.lime, K.hazard][i]!, lt('sphere'));
  F(16.6, 0, -2.45, 0.44, 0.95, 0.44, C.metalDark, so('round')); F(16.6, 0.95, -2.45, 0.5, 0.06, 0.5, K.ink, gh('round')); // the button, and the lever beside it
  F(16.55, 1.01, -2.5, 0.18, 0.07, 0.18, C.red, lt('cyl')); F(16.76, 1.01, -2.36, 0.03, 0.2, 0.03, K.steel, gh('cyl')); F(16.76, 1.2, -2.36, 0.07, 0.07, 0.07, K.hazard, gh('sphere'));
  for (let i = 0; i < 8; i++) F(16.4, 0.012, -2.0 + i * 0.27, 0.12, 0.01, 0.27, i % 2 ? K.ink : K.hazard, g);
  F(16.2, 0, 0.0, 0.7, 0.05, 0.9, K.steel, gh('round')); for (const [dx, dz] of [[-0.25, -0.35], [0.25, -0.35], [-0.25, 0.35], [0.25, 0.35]] as const) F(16.2 + dx, 0.05, dz, 0.04, 0.012, 0.04, K.ink, gh('cyl')); // the panel that has to come off first
  F(15.95, 0, -1.0, 0.5, 0.22, 0.26, C.red, so('round')); F(15.95, 0.22, -1.13, 0.5, 0.2, 0.03, C.red, g); F(15.9, 0.2, -1.0, 0.3, 0.04, 0.04, K.steel, g);
  F(17.8, 0, 1.55, 1, 1, 1, K.cork, { breakable: true }); F(17.85, 1, 1.5, 0.7, 0.7, 0.7, 0xa9805a, { breakable: true }); F(17.2, 0, 0.75, 0.56, 0.56, 0.56, 0xa9805a, { breakable: true }); // crates
  const jc = at(17.85, 3.6, 3);
  F(18.1, 0, 3.6, 0.5, 0.98, 2.0, 0x566270); F(18.08, 0.98, 3.6, 0.56, 0.04, 2.06, K.steel, g);
  for (let i = 0; i < 3; i++) { jc(-0.66 + i * 0.66, 0.08, 0.004, 0.6, 0.82, 0.008, K.drawer, g); jc(-0.44 + i * 0.66, 0.5, 0.014, 0.03, 0.16, 0.02, K.steel, g); }
  jc(0.66, 0.2, 0.012, 0.24, 0.22, 0.006, K.hazard, gh('prismZ')); jc(0.66, 0.25, 0.018, 0.05, 0.08, 0.006, K.ink, gh('sphere'));
  // Five jars in the window light. The labels came off; so did some of the lids, once.
  ([[C.lime, 0], [K.rose, 1], [C.portal, 2], [K.lilac, 3], [K.hazard, 4]] as const).forEach(([c, i]) => {
    const z = 2.86 + i * 0.37;
    F(18.1, 1.02, z, 0.28, 0.03, 0.28, K.ink, gh('cyl')); F(18.1, 1.05, z, 0.26, 0.26, 0.26, c, lt('cyl')); F(18.1, 1.31, z, 0.25, 0.07, 0.25, K.glass, gh('cyl')); F(18.1, 1.38, z, 0.28, 0.04, 0.28, K.ink, gh('cyl'));
    if (i === 0) { F(17.966, 1.12, z, 0.008, 0.13, 0.13, K.enamel, gh('sphere')); F(17.96, 1.155, z + 0.01, 0.008, 0.06, 0.06, K.ink, gh('sphere')); } // it looks back
    else if (i === 1) { F(17.966, 1.1, z - 0.03, 0.008, 0.12, 0.12, 0xb86a84, gh('sphere')); F(17.966, 1.11, z + 0.05, 0.008, 0.11, 0.1, 0xb86a84, gh('sphere')); }
    else if (i === 2) for (let k = 0; k < 4; k++) F(17.966, 1.07 + k * 0.05, z + Math.sin(k * 1.3) * 0.04, 0.008, 0.06, 0.06, 0x3f8f6a, gh('sphere'));
    else if (i === 3) F(17.966, 1.09, z, 0.008, 0.07, 0.16, K.enamel, gh('round')); // the other sock
    else { F(17.966, 1.08, z, 0.008, 0.16, 0.03, K.leaf, g); F(17.966, 1.2, z + 0.03, 0.008, 0.07, 0.08, K.leaf, gh('sphere')); }
  });
  F(18.0, 0, 5.45, 0.56, 0.9, 0.56, 0x5f7a5f, so('cyl')); F(18.0, 0.9, 5.45, 0.6, 0.06, 0.6, K.ink, gh('cyl')); F(17.9, 0.96, 5.4, 0.06, 0.4, 0.06, K.slate, gh('round')); // bin
  for (const [x, z] of [[17.5, 4.95], [17.62, 5.12], [17.36, 5.0]] as const) F(x, 0, z, 0.09, 0.09, 0.09, K.enamel, gh('sphere'));
  F(17.3, 0, 5.64, 0.3, 1.35, 0.3, C.tangerine, so('cyl')); F(17.3, 0, 5.3, 0.3, 1.35, 0.3, K.machine, so('cyl')); // gas bottles, strapped
  for (const z of [5.64, 5.3]) F(17.3, 1.35, z, 0.14, 0.14, 0.14, K.steel, gh('cyl'));
  F(17.3, 0.8, 5.47, 0.34, 0.06, 0.7, K.ink, gh('round'));
  art(at(17.75, GS - FACE, 2), 0, 1.4, 0.7, 0.6, K.navy, K.steel, [[0, 0.2, 0.44, 0.1, K.steel, 'sphere'], [0, 0.26, 0.2, 0.16, C.portal, 'sphere'], [-0.24, 0.46, 0.04, 0.04, K.enamel, 'sphere'], [0.2, 0.5, 0.04, 0.04, K.enamel, 'sphere']]);

  // --- West wall: fuse box, the fridge nobody opens, mission board, and the assistant that was never finished ---
  w(-0.05, 1.2, 0.006, 0.76, 0.76, 0.006, K.soot, gh('sphere'));
  w(-0.05, 1.3, 0.04, 0.34, 0.46, 0.08, 0xb9bdc0, g); w(-0.05, 1.76, 0.03, 0.05, H - 1.76, 0.05, K.steel, g); w(-0.12, 1.62, 0.084, 0.04, 0.04, 0.008, C.red, lit); w(0.04, 1.42, 0.09, 0.04, 0.14, 0.02, K.ink, g);
  const hf = at(9.45, 1.3, 1);
  F(9.05, 0, 1.3, 0.8, 1.9, 0.8, 0xdcd3b8, so('round'));
  hf(0, 1.3, 0.004, 0.78, 0.015, 0.008, K.shade, g); hf(-0.3, 1.38, 0.03, 0.04, 0.34, 0.04, K.steel, g); hf(-0.3, 0.74, 0.03, 0.04, 0.4, 0.04, K.steel, g);
  hf(0.06, 0.5, 0.006, 0.46, 0.46, 0.012, K.hazard, gh('sphere')); hf(0.06, 0.695, 0.014, 0.07, 0.07, 0.008, K.ink, gh('sphere'));
  for (const a of [Math.PI / 2, Math.PI * 7 / 6, Math.PI * 11 / 6]) hf(0.06 + Math.cos(a) * 0.125, 0.665 + Math.sin(a) * 0.125, 0.014, 0.13, 0.13, 0.008, K.ink, gh('sphere'));
  hf(0, 1.06, 0.02, 0.84, 0.05, 0.03, C.metalDark, g); hf(0.12, 0.98, 0.04, 0.1, 0.12, 0.04, K.mustard, gh('round'));
  hf(0, 0.03, 0.008, 0.7, 0.03, 0.012, C.lime, lit); F(9.78, 0.012, 1.36, 0.7, 0.012, 0.5, C.lime, lt('cyl')); F(10.1, 0.012, 1.1, 0.2, 0.012, 0.16, C.lime, lt('cyl'));
  F(9.0, 1.9, 1.25, 0.5, 0.3, 0.44, K.cork, g); flask(9.2, 2.2, 1.3, K.rose, 0.8);
  w(-2.2, 0.7, 0.09, 0.16, 0.5, 0.16, C.red, gh('cyl')); w(-2.2, 1.2, 0.09, 0.06, 0.08, 0.06, K.ink, gh('cyl')); // extinguisher
  F(9.1, 0, 3.6, 0.8, 1.2, 0.8, C.metalDark, { shape: 'cyl', tag: 'missions' }); // mission board on its plinth
  F(9.1, 0.3, 3.6, 0.84, 0.1, 0.84, K.hazard, gh('cyl')); F(9.1, 1.14, 3.6, 0.9, 0.06, 0.9, K.steel, gh('cyl'));
  F(9.1, 1.2, 3.6, 0.14, 1.1, 1.7, K.cork, { tag: 'missions' }); F(9.19, 1.3, 3.6, 0.02, 0.9, 1.5, C.yellow, lit);
  for (const [z, y, c] of [[3.1, 1.9, K.enamel], [3.6, 1.6, K.rose], [4.05, 1.85, K.enamel], [3.4, 1.45, C.portal], [4.1, 1.45, K.enamel]] as const) F(9.21, y, z, 0.02, 0.26, 0.2, c, g);
  F(9.215, 2.06, 3.1, 0.02, 0.05, 0.05, C.red, gh('sphere')); F(9.215, 2.02, 4.05, 0.02, 0.05, 0.05, C.blue, gh('sphere'));
  F(9.24, 2.34, 3.6, 0.12, 0.06, 0.6, K.steel, g); F(9.26, 2.32, 3.6, 0.06, 0.02, 0.5, K.linen, lit);
  // The assistant: a torso on a crate, one arm on, one eye in, a party hat from the day it nearly worked.
  F(9.15, 0, 5.3, 0.8, 0.5, 0.8, K.cork); F(9.15, 0.5, 5.32, 0.5, 0.6, 0.4, K.steel, so('round')); F(9.15, 1.1, 5.32, 0.16, 0.06, 0.16, C.metalDark, gh('cyl')); F(9.15, 1.14, 5.32, 0.4, 0.34, 0.36, K.steel, so('dome'));
  F(9.07, 1.24, 5.136, 0.1, 0.1, 0.02, C.red, lt('sphere')); F(9.25, 1.24, 5.136, 0.1, 0.1, 0.02, K.ink, gh('sphere'));
  F(9.15, 0.62, 5.116, 0.3, 0.34, 0.012, K.ink, g); F(9.1, 0.84, 5.108, 0.03, 0.03, 0.008, C.lime, lit);
  for (const [dx, c] of [[-0.08, C.red], [0, K.hazard], [0.08, C.teal]] as const) F(9.15 + dx, 0.66, 5.108, 0.02, 0.16, 0.008, c, g);
  F(8.84, 0.6, 5.32, 0.1, 0.48, 0.12, C.metalDark, gh('round')); F(8.84, 0.52, 5.32, 0.12, 0.1, 0.14, K.steel, gh('sphere')); F(9.44, 0.5, 5.08, 0.1, 0.1, 0.4, C.metalDark, gh('round'));
  F(9.15, 1.46, 5.32, 0.18, 0.26, 0.18, C.tangerine, gh('cone')); F(9.15, 1.7, 5.32, 0.06, 0.06, 0.06, K.enamel, gh('sphere'));
  F(8.72, 0, 4.55, 0.05, 1.6, 0.05, K.walnut, gh('cyl')); F(8.72, 0, 4.55, 0.1, 0.22, 0.34, K.mustard, gh('round')); // broom
  const ds = at(9.3, GS - FACE, 2);
  ds(0, 1.55, 0.02, 0.5, 0.5, 0.03, K.ink, gh('sphere')); ds(0, 1.63, 0.036, 0.34, 0.34, 0.01, C.red, gh('sphere')); ds(0, 1.7, 0.044, 0.2, 0.2, 0.01, K.enamel, gh('sphere')); ds(0, 1.76, 0.052, 0.08, 0.08, 0.01, C.red, gh('sphere'));
  ds(0.3, 1.6, 0.1, 0.02, 0.02, 0.16, K.hazard, g); // one dart, in the wall

  // --- Overhead: strip lights, and the model that showed the saucer would fly ----------
  for (const x of [11.3, 15.7]) F(x, H - 0.1, -1.6, 0.3, 0.1, 3.6, K.enamel, lit);
  F(13.5, H - 0.1, -4.4, 3, 0.1, 0.25, K.enamel, lit);
  F(12.0, 2.62, -0.2, 0.012, H - 2.62, 0.012, K.ink, g); F(12.0, 2.5, -0.2, 0.5, 0.07, 0.5, K.steel, gh('cyl')); F(12.0, 2.57, -0.2, 0.24, 0.12, 0.24, C.portal, lt('dome'));
  art(n, -4.5, 1.5, 0.5, 0.6, K.linen, K.steel, [[0, 0.1, 0.36, 0.02, K.navy], [0, 0.2, 0.3, 0.02, K.navy], [0, 0.3, 0.36, 0.02, K.navy], [0, 0.42, 0.2, 0.08, C.red]]);
}

/** Porch, driveway and yard: what the street sees. Clutter is flagged `detail`; nothing solid goes on the lawn or the drive, the gates stand there. */
function outside({ F, A, mug, plant }: Kit): void {
  const dt = { detail: true } as const, dg = { detail: true, ghost: true } as const;
  const dgs = (shape: Shape, glow = false): Partial<Block> => ({ detail: true, ghost: true, shape, glow });
  const top = f + H + 0.2;
  // Porch: bench by the living-room window, plants by the door, baskets, the paper nobody brought in.
  F(-6.9, 0, 6.02, 1.6, 0.44, 0.5, K.walnut, { shape: 'round', ...dt }); F(-6.9, 0.44, 5.72, 1.6, 0.5, 0.1, K.walnut, { shape: 'round', ...dt });
  F(-6.9, 0.44, 6.04, 1.5, 0.06, 0.4, K.sofa, dgs('round')); F(-7.35, 0.5, 5.86, 0.36, 0.3, 0.14, K.mustard, dgs('round'));
  F(-5.7, 0, 5.95, 0.4, 0.45, 0.4, K.walnut, { shape: 'cyl', ...dt }); mug(-5.65, 0.45, 5.9, K.rust);
  plant(-8.02, 5.98, 0.8); plant(8.0, 5.98, 0.7, K.stone); // in the two dead ends, so the way along the porch stays clear
  for (const x of [-3.5, 2.8, 6.6]) { F(x, 2.4, 6.6, 0.4, 0.34, 0.4, K.leaf, dgs('sphere')); F(x, 2.74, 6.6, 0.02, H - 2.74, 0.02, K.ink, dg); for (const [dx, dz, c] of [[-0.14, 0.08, K.rose], [0.12, 0.1, K.mustard], [0, -0.16, K.rose]] as const) F(x + dx, 2.56, 6.6 + dz, 0.1, 0.1, 0.1, c, dgs('sphere')); }
  F(-0.5, 0.005, 6.2, 1.3, 0.03, 0.7, K.rust, g); F(-0.22, 0.035, 6.32, 0.36, 0.05, 0.26, K.linen, dgs('round')); F(-0.22, 0.06, 6.32, 0.38, 0.02, 0.04, K.rust, dg); // doormat, paper
  F(-1.6, 2, 5.68, 0.2, 0.3, 0.16, K.mustard, { shape: 'round', ghost: true, glow: true }); // porch light
  F(0.55, 1.6, 5.63, 0.3, 0.2, 0.04, K.ink, g); // house number
  for (const [x, w, y] of [[-5.4, 3.2, 0.42], [4, 2.2, 0.76], [6.9, 1.2, 0.76]] as const) {
    F(x, y, 5.67, w, 0.2, 0.14, K.walnut, dg); F(x, y + 0.16, 5.67, w - 0.1, 0.12, 0.12, K.leaf, dgs('round'));
    for (let u = -w / 2 + 0.2; u < w / 2 - 0.1; u += 0.3) F(x + u, y + 0.24, 5.69, 0.1, 0.1, 0.1, [0xb56a6a, K.mustard, K.enamel][Math.round(u * 10 + 30) % 3]!, dgs('sphere'));
  }
  // Garage front: the lamp over the door, a hoop on the gable, the hose.
  F(13.5, 2.75, GS + 0.16, 0.5, 0.18, 0.2, K.mustard, { shape: 'round', ghost: true, glow: true });
  for (const x of [9.25, 17.75]) { F(x, 1.9, GS + 0.14, 0.16, 0.3, 0.1, K.ink, dg); F(x, 1.94, GS + 0.16, 0.1, 0.2, 0.1, K.linen, { detail: true, ghost: true, glow: true }); }
  A(13.6, top + 0.12, 6.56, 1.2, 0.8, 0.06, K.enamel, g); A(13.6, top + 0.28, 6.6, 0.5, 0.36, 0.02, C.tangerine, g); A(13.6, top + 0.31, 6.612, 0.42, 0.3, 0.02, K.enamel, g);
  A(13.6, top + 0.22, 6.86, 0.46, 0.04, 0.46, C.tangerine, gh('cyl')); A(13.6, top + 0.225, 6.86, 0.38, 0.04, 0.38, K.ink, gh('cyl')); A(13.6, top + 0.22, 6.62, 0.08, 0.04, 0.1, C.tangerine, g);
  F(9.3, 0.5, GS + 0.17, 0.44, 0.44, 0.14, 0x5f7a5f, dgs('sphere')); F(9.3, 0.62, GS + 0.246, 0.2, 0.2, 0.012, K.ink, dgs('sphere')); A(9.55, 0, 6.3, 0.06, 0.06, 0.5, 0x5f7a5f, dg);
  // Driveway: concrete, joints, an oil stain, tyre marks, and hopscotch in three colours of chalk.
  A(-0.5, 0, 10.15, 1.6, 0.06, 6.3, C.sidewalk, g); A(13.5, 0, 9.65, 7.4, 0.06, 7.3, C.concrete, g);
  for (const z of [8.4, 10.8]) A(13.5, 0.06, z, 7.4, 0.004, 0.05, K.slab, g);
  A(15.2, 0.061, 9.2, 1.1, 0.004, 0.8, K.slab, gh('cyl'));
  for (const x of [12.7, 14.3]) A(x, 0.0605, 9.9, 0.24, 0.003, 6.4, 0x9b999d, g);
  ([[0], [-0.22, 0.22], [0], [-0.22, 0.22], [0]] as const).forEach((row, i) => {
    for (const dx of row) { A(10.9 + dx, 0.061, 6.6 + i * 0.44, 0.42, 0.003, 0.42, [K.rose, K.chalk, K.mint][i % 3]!, dg); A(10.9 + dx, 0.0625, 6.6 + i * 0.44, 0.34, 0.003, 0.34, C.concrete, dg); }
  });
  A(11.9, 0.061, 7.0, 0.5, 0.003, 0.5, K.hazard, dgs('cyl')); A(11.9, 0.0625, 7.0, 0.36, 0.003, 0.36, C.concrete, dgs('cyl')); // a chalk sun
  // Flower beds along the porch: low enough to step over.
  for (const [x, w] of [[-5.15, 6.3], [4.65, 7.3]] as const) {
    A(x, 0, 7.4, w, 0.14, 0.6, 0x6b5442, { shape: 'round', ...dg });
    for (let u = -w / 2 + 0.3; u < w / 2 - 0.2; u += 0.42) { const k = Math.round(u * 7 + 40); A(x + u, 0.1, 7.4 + ((k % 3) - 1) * 0.12, 0.22, 0.13, 0.22, k % 4 ? K.leafLight : K.leaf, dgs('sphere')); if (k % 2) A(x + u, 0.2, 7.4 + ((k % 3) - 1) * 0.12, 0.09, 0.05, 0.09, [K.rose, K.mustard, K.enamel][k % 3]!, dgs('sphere')); }
  }
  // Round the back: bins, the air conditioner, Forty's cart, and a patch of lawn that will not grow back.
  A(3.2, 0, -6.5, 0.6, 1.0, 0.6, 0x4d6b5a, { shape: 'round', ...dt }); A(3.95, 0, -6.5, 0.6, 1.0, 0.6, K.slate, { shape: 'round', ...dt });
  A(3.2, 1.0, -6.5, 0.66, 0.08, 0.66, 0x3f5a4a, dgs('round')); A(3.98, 1.0, -6.56, 0.66, 0.08, 0.66, 0x3f4e5e, dgs('round')); A(3.95, 1.0, -6.3, 0.3, 0.1, 0.2, K.enamel, dgs('round'));
  A(6.5, 0, -6.46, 0.9, 0.7, 0.5, 0xb9bdc0, { shape: 'round', ...dt }); A(6.5, 0.14, -6.716, 0.44, 0.44, 0.012, K.ink, dgs('sphere')); A(6.9, 0.3, -6.2, 0.05, 0.05, 0.2, K.copper, dg);
  A(-6.3, 0.14, -6.6, 0.8, 0.26, 0.45, C.red, { shape: 'round', ...dt });
  for (const dx of [-0.26, 0.26]) for (const dz of [-0.25, 0.25]) A(-6.3 + dx, 0, -6.6 + dz, 0.2, 0.2, 0.05, K.ink, dgs('sphere'));
  A(-5.75, 0.3, -6.6, 0.4, 0.04, 0.04, K.ink, dg); A(-6.3, 0.4, -6.6, 0.24, 0.24, 0.24, C.tangerine, dgs('sphere'));
  A(-3.2, 0, -9.2, 2.6, 0.03, 2.2, 0x6b6a52, dgs('cyl')); A(-3.1, 0.005, -9.1, 1.5, 0.03, 1.3, 0x4a4a40, dgs('cyl')); A(-3.1, 0.01, -9.1, 0.4, 0.03, 0.34, 0x7d9a6a, dgs('cyl', true));
  for (const [x, z] of [[0.5, -7.6], [0.7, -8.5], [0.4, -9.4]] as const) A(x, 0, z, 0.7, 0.04, 0.5, C.sidewalk, dgs('round')); // stepping stones to nowhere in particular
}

/**
 * Mick's house: a single-storey family home (x -8.5..8.5) with an attached two-car garage lab (x 8.5..18.5).
 * Front: living room, entry hall, kitchen-diner. A hallway runs east-west behind them to the door into the garage.
 * Back: Forty's room, bathroom, back hall to the yard, Mick's room. Ceilings are 3.1 m and doorways 2.4 m: Mick is tall.
 * Furniture and fittings are flagged `inside` (drawn only from nearby) and collide wherever a body could otherwise stand in them.
 */
export function buildHouse(): Block[] {
  const b: Block[] = [];
  const k = kit(b);
  shell(k);
  const rooms = b.length;
  living(k); entry(k); kitchen(k); hallway(k); fortyRoom(k); bathroom(k); backHall(k); mickRoom(k); garage(k);
  for (let i = rooms; i < b.length; i++) b[i]!.inside = true;
  outside(k);
  return b;
}
