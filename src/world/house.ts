import { Rng } from '../core/rng';
import { box, onFloor, wall, type Block, type Gap, type Shape } from './blocks';
import { C } from './palette';

/** Top of the house floor slab. */
export const HOUSE_FLOOR = 0.25;
/** Where the game starts: in the garage lab, facing the open door. */
export const SPAWN = { x: 13, y: HOUSE_FLOOR, z: 1 };
/**
 * THE LIFT TO THE BUNKER. Whoever rebuilds this file: this export must survive, and the patch it names must stay free.
 * The cabin stands against the garage's back (north) wall with its doorway facing +z, towards the street: (x, z) is
 * the middle of its floor, w by d its footprint, h its height. The cabin itself is built by world/bunker.ts, not here.
 * Keep x 15.8..17.7, z -5.85..-4.15 empty from floor to ceiling, and a metre of clear floor in front of its door
 * (z -4.15..-3.1); the car bay and SPAWN are well clear of it. Anything left wholly inside the footprint is dropped
 * when the world is put together (bunker.ts clearLiftShaft).
 */
export const HOUSE_LIFT = { x: 16.75, z: -5, yaw: 0, w: 1.9, d: 1.7, h: 2.7 } as const;

/** Muted house colours: pale sage siding, off-white trim, charcoal shingles, and a different mid-value wall colour in every room. */
const K = {
  siding: 0xb4c0ad, lap: 0x97a590, trim: 0xece6d8, shingle: 0x57525f, brick: 0xa5644e, door: 0x8a4a40, glass: 0x9cc3cf, deck: 0x9a8468, shutter: 0x4d6072,
  plaster: 0xd6cab2, living: 0xc7b287, entry: 0xcb9f93, kitchen: 0x9dae88, dining: 0xd2c08f, tile: 0xa9c6c4, lab: 0xa8a49c,
  teen: 0xc59fb2, boy: 0x8ea3b9, parents: 0xd5bb78, den: 0xb56f58, doc: 0xa39a86, landing: 0xcbbda3, mintWall: 0xa6c3ae,
  oak: 0xb48a5c, oakDark: 0x9a7248, walnut: 0x6e4a33, lino: 0xd2cdbf, carpet: 0x9a9384, carpetBlue: 0x7f8c9c, carpetRose: 0xb08f97, slab: 0x8f8d94,
  sofa: 0x5d7c82, rust: 0x9c5a48, mustard: 0xc09a45, cabinet: 0x74887f, stone: 0xd8d2c4, steel: 0xb3b9bd, enamel: 0xf1eee6,
  navy: 0x4c6584, taupe: 0x7b6a5b, linen: 0xe9e2d2, ink: 0x2a2833, cork: 0xb98f5f, hazard: 0xd9b23c, leaf: 0x5f8f62, leafLight: 0x6fa070,
  mint: 0x86c7a0, rose: 0xd9879f, slate: 0x4d6072, shade: 0x3a3340, board: 0x3f5a4c, chalk: 0xdfe6d8, copper: 0xc47a3d, coffee: 0x5a3d2b,
  soot: 0x6d6862, machine: 0x5f8a86, drawer: 0x6a7482, lilac: 0xc9b8ff, olive: 0x6b7a4f, plum: 0x7a5673,
} as const;
/** What a shelf of books looks like from across a room. */
const BOOKS = [K.rust, K.navy, K.mustard, K.sofa, K.taupe, K.linen, K.slate, K.brick, K.leaf, K.rose, K.walnut] as const;

/** Wall centre lines. House x W..E, z N..S, two storeys; garage x E..GE, z GN..GS, one storey. The street is on the +z side. */
const W = -8.5, E = 8.5, N = -8.5, S = 5.5, GN = -6, GE = 18.5, GS = 6;
/** Ground floor partitions: front rooms | back rooms at z MID; living | entry at x LX; dining | hall at DX; hall | kitchen at KX; bathroom | hall at z BZ. */
const MID = 0, LX = 1, DX = -2.5, KX = 2, BZ = -5;
/** Upper floor: the corridor runs z CN..CS; teenager | kid at TX, kid | landing at LDX; parents | bathroom at PX, bathroom | den at BX, den | professor at MX; bathroom | laundry nook at z UBZ. */
const CS = 0.2, CN = -1.8, TX = -2.5, LDX = 3.5, PX = -3, BX = 0, MX = 3.5, UBZ = -4.3;
/** Room height, the slab between the storeys, wall thickness, and how far a wall's painted face stands off its centre line. */
const H = 3.2, SLAB = 0.25, T = 0.2, FACE = T / 2 + 0.025;
/** Clear height of every doorway: Bram is 1.95 m and should not have to duck in his own house. */
const DOOR = 2.4;
const f = HOUSE_FLOOR;
/** Top of the upper floor. */
export const HOUSE_UPPER = f + H + SLAB;
const U = HOUSE_UPPER;
/**
 * The staircase: a straight flight up the east wall of the entry hall, x x0..x1, its foot at z `foot`, climbing north.
 * `steps` treads of `tread` metres, each `rise` higher than the last; one more rise lands on the upper floor.
 */
export const HOUSE_STAIRS = { x0: 6.9, x1: 8.4, foot: 4.2, tread: 0.36, steps: 11, rise: (H + SLAB) / 12 } as const;
const ST = HOUSE_STAIRS, STAIR_TOP = ST.foot - ST.steps * ST.tread;

type Put = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, extra?: Partial<Block>) => Block;
/** Quarter turns: a prefab built facing +z ends up facing +z, +x, -z, -x. */
type Q = 0 | 1 | 2 | 3;
/** A patch of colour on a picture: offset from the middle of its bottom edge, size, colour, shape. */
type Blob = readonly [du: number, dy: number, w: number, h: number, color: number, shape?: Shape];
/** A door or window in a wall. `leaf`: which side of the wall the open door leaf stands on; `fold`: laid flat along the wall on that side of the gap; `cur`: curtain colour. */
type Opening = Gap & { leaf?: 1 | -1; fold?: 1 | -1; cur?: number; shut?: boolean };

const g = { ghost: true } as const;
const lit = { ghost: true, glow: true } as const;
const so = (shape: Shape): Partial<Block> => ({ shape });
const gh = (shape: Shape): Partial<Block> => ({ shape, ghost: true });
const lt = (shape: Shape): Partial<Block> => ({ shape, ghost: true, glow: true });

/**
 * The furniture kit. Everything is solid unless it is flat on the floor, flush on a wall, or too small to notice walking through:
 * a body that can stand somewhere must not be able to stand inside what it sees there.
 */
function kit(b: Block[], base: number = f, seed = 1955) {
  const r = new Rng(seed);
  /** Block standing on the house floor, raised by `y`. */
  const F: Put = (x, y, z, w, h, d, color, extra) => { const k = onFloor(x, base + y, z, w, h, d, color, extra); b.push(k); return k; };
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
  /** Flask of something that glows. Bram leaves one in every room. */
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
type Room = [from: number, to: number, color: number];
const door = (from: number, width = 1.4): Opening => ({ from, to: from + width, top: DOOR });
const arch = (from: number, to: number): Opening => ({ from, to, top: 2.6 });
const win = (from: number, width: number, cur?: number, bottom = 0.9, head = 2.35): Opening => ({ from, to: from + width, top: head, bottom, cur });
/** The same colour in shadow. */
const dim = (c: number, k = 0.8): number => { const ch = (s: number): number => Math.min(255, Math.round(((c >> s) & 255) * k)); return (ch(16) << 16) | (ch(8) << 8) | ch(0); };

/** Wall-building helpers for one storey standing on `base`. */
function storey(b: Block[], base: number) {
  const paint = { ghost: true, inside: true } as const, ins = { inside: true } as const, trimOut = { ghost: true, detail: true } as const;
  /** Block on this storey's floor; decoration unless told otherwise. */
  const P: Put = (x, y, z, w, h, d, color, extra = g) => { const k = onFloor(x, base + y, z, w, h, d, color, extra); b.push(k); return k; };
  /** Box lying in a wall plane: `mid`/`len` run along the wall, `thick` across it. */
  const flat = (axis: 'x' | 'z', at: number, mid: number, y: number, len: number, h: number, thick: number, color: number, extra: Partial<Block> = g): Block =>
    axis === 'x' ? P(mid, y, at, len, h, thick, color, extra) : P(at, y, mid, thick, h, len, color, extra);
  /**
   * Frames for every gap. Windows are open: a sill, a cross of glazing bars, curtains drawn back on the room side (they collide, so
   * nothing stands inside them) and, on the street front, shutters. Doors that have a leaf get it standing open (it collides).
   */
  const dress = (axis: 'x' | 'z', at: number, gaps: Opening[], inside: 1 | -1 | 0, leafColor: number = K.trim, shutters = false): void => {
    for (const o of gaps) {
      const mid = (o.from + o.to) / 2, len = o.to - o.from, y0 = o.bottom ?? 0, h = o.top - y0;
      flat(axis, at, mid, o.top, len + 0.2, 0.09, T + 0.1, K.trim);
      for (const e of [o.from - 0.05, o.to + 0.05]) flat(axis, at, e, y0, 0.09, h, T + 0.1, K.trim);
      if (o.bottom) {
        flat(axis, at, mid, y0 - 0.07, len + 0.3, 0.07, T + 0.22, K.trim);
        flat(axis, at, mid, y0, 0.05, h, 0.07, K.trim);
        flat(axis, at, mid, y0 + h * 0.55, len, 0.05, 0.07, K.trim);
        if (inside && o.cur !== undefined) {
          const c = at + inside * (T / 2 + 0.06), pw = Math.min(0.5, len * 0.3);
          for (const s of [-1, 1]) flat(axis, c, (s < 0 ? o.from : o.to) - s * (0.24 - pw / 2), y0 - 0.15, pw, h + 0.25, 0.07, o.cur, ins);
          flat(axis, c, mid, o.top + 0.12, len + 0.6, 0.04, 0.05, K.walnut, paint);
        }
        if (inside && shutters) for (const s of [-1, 1]) flat(axis, at - inside * (T / 2 + 0.03), s < 0 ? o.from - 0.3 : o.to + 0.3, y0, 0.36, h, 0.04, K.shutter, trimOut);
      } else if (o.leaf) {
        const leaf = o.leaf;
        if (o.fold) {
          const along = o.fold < 0 ? o.from - 0.06 - len / 2 : o.to + 0.06 + len / 2, off = at + leaf * (T / 2 + 0.06);
          flat(axis, off, along, 0, len, o.top - 0.02, 0.06, leafColor, ins);
          flat(axis, off + leaf * 0.06, along + o.fold * (len / 2 - 0.15), 1, 0.08, 0.08, 0.1, K.mustard, paint);
        } else {
          // Swung right back, square to the wall beside the opening, so the whole width of the doorway stays clear.
          const far = at + leaf * (len / 2 + T / 2), knob = far + leaf * (len / 2 - 0.15), hinge = o.from - 0.04;
          if (axis === 'x') { P(hinge, 0, far, 0.06, o.top - 0.02, len, leafColor, ins); P(hinge, 1, knob, 0.16, 0.08, 0.08, K.mustard, paint); }
          else { P(far, 0, hinge, len, o.top - 0.02, 0.06, leafColor, ins); P(knob, 1, hinge, 0.08, 0.08, 0.16, K.mustard, paint); }
        }
      }
    }
  };
  /** One face of a wall painted in each room's colour, with a skirting board along the floor and a band of shadow under the ceiling. */
  const skin = (axis: 'x' | 'z', at: number, side: 1 | -1, gaps: Opening[], rooms: Room[]): void => {
    for (const [a, z, color] of rooms) {
      const cut = gaps.filter((o) => o.to > a && o.from < z).map((o) => ({ ...o, from: Math.max(o.from, a), to: Math.min(o.to, z) }));
      b.push(...wall(axis, at + side * (T / 2 + 0.012), a, z, base, H, 0.024, color, cut, paint));
      b.push(...wall(axis, at + side * (T / 2 + 0.03), a, z, base, 0.12, 0.03, K.trim, cut.filter((o) => !o.bottom).map((o) => ({ ...o, top: 1 })), paint));
      b.push(...wall(axis, at + side * (T / 2 + 0.028), a, z, base + H - 0.14, 0.14, 0.02, dim(color), [], paint));
    }
  };
  /** Lapped siding: a shadow line every 0.4 m, broken at the doors and windows. */
  const laps = (axis: 'x' | 'z', at: number, a: number, z: number, gaps: Opening[]): void => {
    for (let y = 0.4; y < H - 0.05; y += 0.4) {
      let cursor = a;
      const run = (to: number): void => { if (to - cursor > 0.05) flat(axis, at, (cursor + to) / 2, y, to - cursor, 0.025, 0.016, K.lap, trimOut); };
      for (const o of [...gaps].sort((p, q) => p.from - q.from)) {
        if (y < (o.bottom ?? 0) - 0.1 || y > o.top + 0.1) continue;
        run(o.from - 0.1);
        cursor = o.to + 0.1;
      }
      run(z);
    }
  };
  const outer = (axis: 'x' | 'z', at: number, a: number, z: number, gaps: Opening[], inside: 1 | -1, rooms: Room[], shutters = false): void => {
    b.push(...wall(axis, at, a, z, base, H, T, K.siding, gaps));
    skin(axis, at, inside, gaps, rooms);
    dress(axis, at, gaps, inside, K.door, shutters);
    laps(axis, at - inside * (T / 2 + 0.008), a, z, gaps);
  };
  /** A partition: `neg` are the rooms on its -x or -z side, `pos` those on the other. */
  const inner = (axis: 'x' | 'z', at: number, a: number, z: number, gaps: Opening[], neg: Room[], pos: Room[]): void => {
    b.push(...wall(axis, at, a, z, base, H, T, K.plaster, gaps, ins));
    skin(axis, at, -1, gaps, neg);
    skin(axis, at, 1, gaps, pos);
    dress(axis, at, gaps, 0);
  };
  /** Floor finish; `boards` lays planks along that axis. */
  const floor = (x0: number, x1: number, z0: number, z1: number, color: number, boards?: 'x' | 'z'): void => {
    b.push(box((x0 + x1) / 2, base + 0.01, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0, color, paint));
    if (boards === 'x') for (let z = z0 + 0.7; z < z1 - 0.3; z += 0.7) b.push(box((x0 + x1) / 2, base + 0.021, z, x1 - x0 - 0.2, 0.004, 0.03, dim(color, 0.86), paint));
    if (boards === 'z') for (let x = x0 + 0.7; x < x1 - 0.3; x += 0.7) b.push(box(x, base + 0.021, (z0 + z1) / 2, 0.03, 0.004, z1 - z0 - 0.2, dim(color, 0.86), paint));
  };
  const tiles = (x0: number, x1: number, z0: number, z1: number, size: number, color: number): void => {
    const nx = Math.round((x1 - x0 - T) / size), nz = Math.round((z1 - z0 - T) / size), sx = (x1 - x0 - T) / nx, sz = (z1 - z0 - T) / nz;
    for (let i = 0; i < nx; i++) for (let j = (i % 2); j < nz; j += 2) b.push(box(x0 + T / 2 + (i + 0.5) * sx, base + 0.022, z0 + T / 2 + (j + 0.5) * sz, sx, 0.004, sz, color, paint));
  };
  return { P, flat, dress, skin, laps, outer, inner, floor, tiles };
}

/** Slabs, walls with their doors and windows, the stairs, ceilings, roofs, porch: the building without its furniture. */
function shell(b: Block[]): void {
  const G = storey(b, f), UP = storey(b, U);
  const top1 = f + H + 0.2, top2 = U + H + 0.2, ins = { inside: true } as const, paint = { ghost: true, inside: true } as const;
  const A = (x: number, y0: number, z: number, w: number, h: number, d: number, color: number, extra: Partial<Block> = {}): void => { b.push(onFloor(x, y0, z, w, h, d, color, extra)); };

  // --- Slabs and floors ------------------------------------------------------------
  b.push(box(0, f / 2, (N + S) / 2, E - W + T, f, S - N + T, C.concrete));
  b.push(box((E + GE) / 2, f / 2, (GN + GS) / 2, GE - E + T, f, GS - GN + T, C.concrete));
  G.floor(W, LX, MID, S, K.oak, 'x'); G.floor(LX, E, MID, S, K.oakDark, 'z'); G.floor(W, DX, N, MID, K.oak, 'z'); G.floor(DX, KX, BZ, MID, K.oakDark, 'z');
  G.floor(DX, KX, N, BZ, K.tile); G.tiles(DX, KX, N, BZ, 0.5, 0x8fb0ad);
  G.floor(KX, E, N, MID, K.lino); G.tiles(KX, E, N, MID, 0.6, 0xb9b4a2);
  G.floor(E, GE, GN, GS, K.slab);
  // The slab between the storeys, with the stairwell left out of it. Its edge is the band board the street sees.
  const ms = f + H + SLAB / 2;
  b.push(box((W - 0.12 + ST.x0) / 2, ms, (N + S) / 2, ST.x0 - W + 0.12, SLAB, S - N + 0.24, K.trim));
  b.push(box((ST.x0 + E + 0.12) / 2, ms, (N - 0.12 + STAIR_TOP) / 2, E + 0.12 - ST.x0, SLAB, STAIR_TOP - N + 0.12, K.trim));
  b.push(box((ST.x0 + E + 0.12) / 2, ms, S + 0.01, E + 0.12 - ST.x0, SLAB, T + 0.02, K.trim), box(E + 0.01, ms, (STAIR_TOP + S) / 2, T + 0.02, SLAB, S - STAIR_TOP, K.trim)); // flush with the walls inside: no ledge to stand on over the stairs
  UP.floor(W, TX, CS, S, K.carpetRose); UP.floor(TX, LDX, CS, S, K.carpetBlue); UP.floor(LDX, ST.x0, CS, S, K.oak, 'z');
  UP.floor(W, E, CN, CS, K.oak, 'x'); UP.floor(ST.x0, E, CS, STAIR_TOP, K.oak);
  UP.floor(W, PX, N, CN, K.carpet); UP.floor(PX, BX, N, UBZ, K.tile); UP.tiles(PX, BX, N, UBZ, 0.5, 0x8fb0ad); UP.floor(PX, BX, UBZ, CN, K.lino);
  UP.floor(BX, MX, N, CN, K.oakDark, 'z'); UP.floor(MX, E, N, CN, K.oak, 'x');
  b.push(box(0, U + H + 0.1, (N + S) / 2, 18.2, 0.2, 15.2, K.trim)); // upper ceiling and soffit
  b.push(box(13.9, top1 - 0.1, 0.05, 10, 0.2, 12.9, K.trim)); // garage ceiling and soffit

  // --- Roofs: a gable along x over the house, a cross gable over the entry bay, a dormer, the garage's own gable ---
  const mz = (N + S) / 2;
  b.push({ x: 0, y: top2 + 1.7, z: mz, w: 18.2, h: 3.4, d: 15.2, color: K.shingle, shape: 'prismX' });
  b.push({ x: 0, y: top2 + 1.6, z: mz, w: 18.24, h: 3.2, d: 14.2, color: K.siding, shape: 'prismX', ghost: true }); // siding shows in the gable ends
  b.push({ x: 4.75, y: top2 + 1.35, z: 2.3, w: 8.9, h: 2.7, d: 7.6, color: K.shingle, shape: 'prismZ' });
  b.push({ x: 4.75, y: top2 + 1.25, z: 2.3, w: 8.1, h: 2.5, d: 7.64, color: K.siding, shape: 'prismZ', ghost: true });
  A(4.75, top2 + 0.7, 6.13, 1.0, 1.0, 0.04, K.trim, gh('sphere')); A(4.75, top2 + 0.8, 6.15, 0.8, 0.8, 0.04, K.shade, gh('sphere')); // attic vent
  A(4.75, top2 + 0.76, 6.17, 0.05, 0.88, 0.03, K.trim, g); A(4.75, top2 + 1.175, 6.17, 0.88, 0.05, 0.03, K.trim, g);
  A(-4, top2 + 0.4, 3.9, 2.2, 1.7, 2.4, K.siding); // dormer
  b.push({ x: -4, y: top2 + 2.5, z: 3.85, w: 2.7, h: 0.8, d: 2.7, color: K.shingle, shape: 'prismZ' });
  A(-4, top2 + 0.95, 5.11, 1.3, 1.0, 0.03, K.trim, g); A(-4, top2 + 1.02, 5.125, 1.16, 0.86, 0.03, K.glass, g); A(-4, top2 + 1.02, 5.14, 0.05, 0.86, 0.03, K.trim, g); A(-4, top2 + 1.42, 5.14, 1.16, 0.05, 0.03, K.trim, g);
  b.push({ x: 13.76, y: top1 + 1.15, z: 0.05, w: 10.28, h: 2.3, d: 12.9, color: K.shingle, shape: 'prismZ' }); // starts clear of the stairwell: roofs collide as boxes
  b.push({ x: 13.76, y: top1 + 1.05, z: 0.05, w: 9.4, h: 2.1, d: 12.94, color: K.siding, shape: 'prismZ', ghost: true });
  // Chimney up the west gable, gutters and downpipes, corner boards.
  A(-8.8, 0, 2.75, 0.44, top2 + 4.3, 1.3, K.brick);
  A(-8.8, top2 + 4.3, 2.75, 0.6, 0.12, 1.5, K.stone, g); A(-8.8, top2 + 4.42, 2.75, 0.34, 0.3, 0.34, K.ink, gh('cyl'));
  for (let y = 0.5; y < top2 + 4.2; y += 0.5) A(-9.025, y, 2.75, 0.01, 0.03, 1.3, 0x8a5240, { ghost: true, detail: true });
  A(-4.4, top2 - 0.16, 6.16, 9.5, 0.14, 0.16, K.trim, g); A(0, top2 - 0.16, -9.16, 18.2, 0.14, 0.16, K.trim, g); A(18.96, top1 - 0.16, 0.05, 0.16, 0.14, 12.9, K.trim, g);
  for (const [x, z] of [[-8.72, 5.72], [-8.72, -8.72], [8.72, -8.72]] as const) A(x, 0, z, 0.11, top2 - 0.1, 0.11, K.trim, gh('cyl'));
  for (const [x, z] of [[W, S], [W, N], [E, N]] as const) A(x + Math.sign(x) * 0.07, 0, z + Math.sign(z) * 0.07, 0.2, top2 - 0.2, 0.2, K.trim, g);
  for (const [x, z] of [[GE, GS], [GE, GN], [E, GS]] as const) A(x + (x > 10 ? 0.07 : -0.07), 0, z + Math.sign(z) * 0.07, 0.2, top1 - 0.2, 0.2, K.trim, g);
  // What the neighbours complain about: a vent stack, a dish on a mast and a home-made aerial, all on the garage roof.
  b.push(box(16.6, top1 + 1.3, -3, 0.7, 1.6, 0.7, C.metalDark, so('cyl')), box(16.6, top1 + 2.2, -3, 1.0, 0.25, 1.0, C.metal, so('dome')));
  b.push(box(10.6, top1 + 2.2, -3.6, 0.14, 3.6, 0.14, C.metal, so('cyl')), box(10.6, top1 + 3.3, -3.6, 1.3, 0.35, 1.3, K.steel, so('dome')), box(10.6, top1 + 4.1, -3.6, 0.3, 0.3, 0.3, C.lime, lt('sphere')));
  b.push(box(14.2, top1 + 3.0, 2.2, 0.1, 2.4, 0.1, C.metalDark, so('cyl')));
  for (let k = 0; k < 4; k++) b.push(box(14.2, top1 + 3.2 + k * 0.32, 2.2, 1.5 - k * 0.3, 0.05, 0.05, C.metal, g), box(14.2, top1 + 3.36 + k * 0.32, 2.2, 0.05, 0.05, 1.1 - k * 0.2, C.metal, g));
  // A weathervane on the ridge. It has not pointed downwind in years.
  b.push(box(-3, top2 + 3.8, mz, 0.06, 0.9, 0.06, C.metalDark, gh('cyl')), box(-3, top2 + 4.1, mz, 0.7, 0.04, 0.04, C.metalDark, g), box(-3, top2 + 4.3, mz, 0.4, 0.09, 0.03, K.copper, gh('sphere')));

  // --- Ground floor walls ----------------------------------------------------------
  G.outer('x', S, W, E, [win(-7.2, 2.4, K.rust), win(-3.4, 2.4, K.rust), { ...door(1.8), leaf: -1 }, win(4.6, 1.6, K.linen)], -1, [[W, LX, K.living], [LX, E, K.entry]], true);
  G.outer('x', N, W, E, [{ ...door(-6.3, 1.6), leaf: 1, fold: -1 }, win(-4.2, 1.2, K.mustard), win(-0.5, 1.0, undefined, 1.5, 2.3), { ...door(2.6), leaf: 1 }, win(5, 2.4, undefined, 1.15)], 1, [[W, DX, K.dining], [DX, KX, K.tile], [KX, E, K.kitchen]]);
  G.outer('z', W, N, S, [win(-7, 2, K.mustard), win(-3.5, 2, K.mustard), win(0.5, 1.1, K.rust), win(3.9, 1.1, K.rust)], 1, [[N, MID, K.dining], [MID, S, K.living]]);
  G.outer('z', E, N, GN - T / 2, [win(-7.9, 1.3, undefined, 1.15)], -1, [[N, GN, K.kitchen]]);
  // Shared wall, with the door from the kitchen into the garage lab.
  const toGarage: Opening[] = [{ ...door(-1.6), leaf: 1 }];
  b.push(...wall('z', E, GN - T / 2, GS, f, H, T, K.plaster, toGarage));
  G.skin('z', E, -1, toGarage, [[GN, MID, K.kitchen], [MID, S, K.entry]]);
  G.skin('z', E, 1, toGarage, [[GN, GS, K.lab]]);
  G.dress('z', E, toGarage, 0, K.steel);
  // Garage: wide open to the street, one window east.
  G.outer('x', GS, E, GE, [{ from: 10, to: 17, top: 2.6 }], -1, [[E, GE, K.lab]]);
  G.outer('x', GN, E, GE, [], 1, [[E, GE, K.lab]]);
  G.outer('z', GE, GN, GS, [win(2.6, 2, undefined, 1.1, 2.3)], -1, [[GN, GS, K.lab]]);
  G.P(13.5, 2.72, 3.4, 6.9, 0.07, 4.8, K.trim, {}); // the garage door itself, run up under the ceiling (solid: you can get up there off a crate)
  for (let z = 1.4; z < 5.8; z += 0.8) G.P(13.5, 2.7, z, 6.9, 0.02, 0.05, K.steel);
  for (const x of [10.02, 16.98]) { G.P(x, 2.62, 3.4, 0.07, 0.07, 5, C.metalDark); G.P(x, 0, 5.82, 0.07, 2.62, 0.07, C.metalDark); }
  G.P(13.5, 2.79, 0.7, 0.3, 0.2, 0.5, C.metalDark); // opener
  G.inner('x', MID, W, E, [arch(-6.5, -4.5), arch(-1.5, 0.5), door(3.6)], [[W, DX, K.dining], [DX, KX, K.plaster], [KX, E, K.kitchen]], [[W, LX, K.living], [LX, E, K.entry]]);
  G.inner('z', LX, MID, S, [arch(1.5, 4)], [[MID, S, K.living]], [[MID, S, K.entry]]);
  G.inner('z', DX, N, MID, [door(-3.2)], [[N, MID, K.dining]], [[N, BZ, K.tile], [BZ, MID, K.plaster]]);
  G.inner('z', KX, N, MID, [door(-3.2)], [[N, BZ, K.tile], [BZ, MID, K.plaster]], [[N, MID, K.kitchen]]);
  G.inner('x', BZ, DX, KX, [{ ...door(-1.0), leaf: -1, fold: 1 }], [[DX, KX, K.tile]], [[DX, KX, K.plaster]]);

  // --- Upper floor walls -----------------------------------------------------------
  UP.outer('x', S, W, E, [win(-6.7, 2.4, K.plum), win(-0.7, 2.4, K.navy), win(4.4, 1.6, K.linen)], -1, [[W, TX, K.teen], [TX, LDX, K.boy], [LDX, E, K.landing]], true);
  UP.outer('x', N, W, E, [win(-7, 2.4, K.linen), win(-2, 1.0, undefined, 1.5, 2.3), win(1, 1.6, K.mustard), win(5, 2, K.olive)], 1, [[W, PX, K.parents], [PX, BX, K.mintWall], [BX, MX, K.den], [MX, E, K.doc]]);
  UP.outer('z', W, N, S, [win(-6.2, 2, K.linen), win(-1.4, 1.2, K.linen), win(0.6, 1.2, K.plum), win(3.7, 1.2, K.plum)], 1, [[N, CN, K.parents], [CN, CS, K.landing], [CS, S, K.teen]]);
  UP.outer('z', E, N, S, [win(-6.5, 1.8, K.olive), win(-1.4, 1.2), win(1.8, 1.4)], -1, [[N, CN, K.doc], [CN, S, K.landing]]);
  UP.inner('x', CS, W, LDX, [{ ...door(-6), leaf: -1, fold: 1 }, { ...door(-0.2), leaf: -1, fold: 1 }], [[W, LDX, K.landing]], [[W, TX, K.teen], [TX, LDX, K.boy]]);
  UP.inner('x', CN, W, PX, [{ ...door(-6.5), leaf: 1, fold: 1 }], [[W, PX, K.parents]], [[W, PX, K.landing]]);
  UP.inner('x', CN, BX, E, [{ ...door(1.05), leaf: 1, fold: 1 }, { ...door(5), leaf: 1, fold: 1 }], [[BX, MX, K.den], [MX, E, K.doc]], [[BX, E, K.landing]]);
  UP.inner('z', TX, CS, S, [], [[CS, S, K.teen]], [[CS, S, K.boy]]);
  UP.inner('z', LDX, CS, S, [], [[CS, S, K.boy]], [[CS, S, K.landing]]);
  UP.inner('z', PX, N, CN, [], [[N, CN, K.parents]], [[N, UBZ, K.mintWall], [UBZ, CN, K.landing]]);
  UP.inner('z', BX, N, CN, [], [[N, UBZ, K.mintWall], [UBZ, CN, K.landing]], [[N, CN, K.den]]);
  UP.inner('z', MX, N, CN, [], [[N, CN, K.den]], [[N, CN, K.doc]]);
  UP.inner('x', UBZ, PX, BX, [door(-2.2)], [[PX, BX, K.mintWall]], [[PX, BX, K.landing]]);

  // --- Stairs: solid treads (a cupboard under them), a handrail on the open side, a rail round the stairwell upstairs ---
  const sx = (ST.x0 + ST.x1) / 2, sw = ST.x1 - ST.x0;
  for (let i = 1; i <= ST.steps; i++) {
    const z = ST.foot - (i - 0.5) * ST.tread, top = i * ST.rise;
    A(sx, f, z, sw, top, ST.tread, K.oakDark, ins);
    A(sx, f + top - 0.03, z + ST.tread / 2 - 0.02, sw, 0.035, 0.05, K.oak, paint); // nosing
    A(ST.x0 - 0.04, f + top + 0.86, z, 0.08, 0.1, ST.tread + 0.02, K.walnut, ins); // handrail
    A(ST.x0 - 0.04, f + top, z, 0.04, 0.86, 0.04, K.trim, paint);
    A(ST.x0 - 0.012, f, z, 0.012, top, ST.tread, K.plaster, paint); // the plastered side of the flight
  }
  A(ST.x0 - 0.04, f, ST.foot + 0.08, 0.14, 1.25, 0.14, K.walnut, ins); A(ST.x0 - 0.04, f + 1.25, ST.foot + 0.08, 0.2, 0.2, 0.2, K.walnut, { ...paint, shape: 'sphere' }); // newel post
  A(ST.x0 - 0.02, f + 0.06, 2.0, 0.02, 1.2, 0.8, K.trim, paint); A(ST.x0 - 0.03, f + 0.6, 2.3, 0.03, 0.06, 0.06, K.mustard, paint); // cupboard door under the stairs
  A(ST.x0 - 0.04, U + 0.86, (STAIR_TOP + S) / 2, 0.08, 0.1, S - STAIR_TOP - 0.1, K.walnut, ins);
  A(ST.x0 - 0.04, U, (STAIR_TOP + S) / 2, 0.06, 0.1, S - STAIR_TOP - 0.1, K.walnut, ins);
  for (let z = STAIR_TOP + 0.06; z < S - 0.2; z += 0.28) A(ST.x0 - 0.04, U + 0.1, z, 0.04, 0.76, 0.04, K.trim, paint);
  A(ST.x0 - 0.04, U, STAIR_TOP + 0.02, 0.14, 1.1, 0.14, K.walnut, ins);

  // --- Front porch: deck, posts and rails, its own little roof, a step down to the path ---
  b.push(box(0, f / 2, 6.3, 17.2, f, 1.4, K.deck));
  for (let x = -8.2; x < 8.5; x += 0.6) b.push(box(x, f + 0.006, 6.3, 0.03, 0.012, 1.4, K.walnut, g));
  b.push(box(-0.05, top1 - 0.1, 6.45, 17.5, 0.2, 1.9, K.trim), { x: -0.05, y: top1 + 0.3, z: 6.52, w: 17.7, h: 0.6, d: 1.8, color: K.shingle, shape: 'prismX' });
  const posts = [-8.4, -5.0, -1.6, 1.3, 3.7, 6.1, 8.2];
  for (const x of posts) { G.P(x, 0, 6.8, 0.2, H, 0.2, K.trim, so('cyl')); G.P(x, 0, 6.8, 0.3, 0.14, 0.3, K.trim); G.P(x, H - 0.14, 6.8, 0.3, 0.14, 0.3, K.trim); }
  for (let i = 0; i < posts.length - 1; i++) {
    const a = posts[i]!, z = posts[i + 1]!;
    if (a === 1.3) continue; // the way up from the front path
    G.P((a + z) / 2, 0.82, 6.8, z - a, 0.08, 0.1, K.trim, {});
    for (let x = a + 0.3; x < z - 0.1; x += 0.3) G.P(x, 0.1, 6.8, 0.05, 0.72, 0.05, K.trim);
  }
  G.P(-8.4, 0.82, 6.2, 0.1, 0.08, 1.2, K.trim, {});
  for (let z = 5.8; z < 6.7; z += 0.3) G.P(-8.4, 0.1, z, 0.05, 0.72, 0.05, K.trim);
  b.push(box(2.5, 0.06, 7.25, 2.2, 0.12, 0.5, C.concrete));
  b.push(box(3.3, 0.06, -8.95, 1.8, 0.12, 0.7, C.concrete), box(-5.5, 0.06, -8.95, 2.0, 0.12, 0.7, C.concrete)); // back steps
}

/** Whole pieces of furniture, each built against the wall behind the frame `p` (u along the wall, v out into the room). */
function furniture({ F, art }: Kit) {
  const bed = (p: Put, w: number, cover: number, frame: number = K.walnut, len = 2.1): void => {
    p(0, 0, 0.06, w + 0.1, 1.05, 0.12, frame, so('round'));
    p(0, 0, len / 2 + 0.12, w, 0.3, len, frame);
    p(0, 0.3, len / 2 + 0.12, w - 0.06, 0.22, len - 0.04, K.linen, so('round'));
    p(0, 0.5, len * 0.64 + 0.12, w + 0.02, 0.1, len * 0.7, cover, gh('round'));
    p(0, 0.5, len * 0.31 + 0.12, w + 0.02, 0.06, 0.12, K.enamel, gh('round')); // the sheet folded back
    for (const u of w > 1.3 ? [-w / 4, w / 4] : [0]) p(u, 0.52, 0.4, Math.min(0.62, w / 2 - 0.1), 0.13, 0.36, K.enamel, gh('round'));
  };
  const stand = (p: Put, u: number, color: number = K.walnut, shade: number = K.linen): void => {
    p(u, 0, 0.26, 0.5, 0.55, 0.46, color);
    p(u, 0.3, 0.494, 0.4, 0.02, 0.008, K.shade, g); p(u, 0.4, 0.5, 0.05, 0.05, 0.02, K.mustard, gh('sphere'));
    p(u, 0.55, 0.26, 0.1, 0.24, 0.1, K.stone, gh('cyl')); p(u, 0.76, 0.26, 0.3, 0.22, 0.3, shade, lt('cone'));
  };
  const wardrobe = (p: Put, u: number, w: number, color: number, h = 2.15): void => {
    p(u, 0, 0.32, w, h, 0.64, color);
    p(u, 0.08, 0.644, 0.02, h - 0.16, 0.008, K.shade, g);
    for (const s of [-0.08, 0.08]) p(u + s, h * 0.48, 0.65, 0.03, 0.22, 0.03, K.mustard, g);
    p(u, h, 0.32, w + 0.06, 0.05, 0.7, dim(color), g);
  };
  const dresser = (p: Put, u: number, w: number, color: number, h = 0.92, n = 3): void => {
    p(u, 0, 0.26, w, h, 0.52, color);
    const step = (h - 0.1) / n;
    for (let i = 0; i < n; i++) {
      p(u, 0.08 + i * step, 0.524, w - 0.1, step - 0.05, 0.008, dim(color, 0.88), g);
      for (const s of w > 1 ? [-w / 4, w / 4] : [0]) p(u + s, 0.03 + (i + 0.5) * step, 0.535, 0.05, 0.05, 0.02, K.mustard, gh('sphere'));
    }
  };
  const desk = (p: Put, u: number, w: number, color: number): void => {
    p(u, 0.7, 0.36, w, 0.06, 0.72, color);
    for (const s of [-1, 1]) p(u + s * (w / 2 - 0.03), 0, 0.36, 0.06, 0.7, 0.68, color);
    p(u + w / 2 - 0.28, 0.26, 0.36, 0.46, 0.44, 0.66, color);
    for (const y of [0.3, 0.5]) p(u + w / 2 - 0.28, y, 0.694, 0.4, 0.16, 0.008, dim(color, 0.88), g);
  };
  /** Sofa or (narrow) armchair with its back to the frame. */
  const sofa = (p: Put, w: number, color: number, cushion: number = dim(color, 1.12)): void => {
    p(0, 0, 0.58, w - 0.5, 0.42, 0.9, color, so('round'));
    p(0, 0.2, 0.16, w, 0.72, 0.32, color, so('round'));
    for (const s of [-1, 1]) p(s * (w / 2 - 0.15), 0, 0.55, 0.3, 0.64, 1.0, color, so('round'));
    const n = Math.max(1, Math.round((w - 0.6) / 0.8)), cw = (w - 0.6) / n;
    for (let i = 0; i < n; i++) p(-(w - 0.6) / 2 + (i + 0.5) * cw, 0.42, 0.62, cw - 0.04, 0.1, 0.78, cushion, gh('round'));
  };
  const rug = (x: number, z: number, w: number, d: number, c1: number, c2: number, shape: Shape = 'box'): void => {
    F(x, 0.012, z, w, 0.02, d, c1, gh(shape)); F(x, 0.014, z, w - 0.36, 0.02, d - 0.36, c2, gh(shape));
  };
  const floorLamp = (x: number, z: number, shade: number = K.linen): void => {
    F(x, 0, z, 0.3, 0.05, 0.3, K.ink, gh('cyl')); F(x, 0, z, 0.05, 1.5, 0.05, K.ink, gh('cyl')); F(x, 1.46, z, 0.4, 0.34, 0.4, shade, lt('cone'));
  };
  const tv = (p: Put, u: number, y: number, w: number, h: number, glow = 0x6aa3a8): void => {
    p(u, y, 0.06, w, h, 0.08, K.ink); p(u, y + 0.06, 0.104, w - 0.12, h - 0.12, 0.012, glow, lit);
  };
  const basket = (x: number, z: number, color: number = K.linen): void => {
    F(x, 0, z, 0.5, 0.48, 0.5, K.cork, so('cyl')); F(x, 0.42, z, 0.4, 0.16, 0.4, color, gh('sphere')); F(x + 0.1, 0.5, z - 0.06, 0.24, 0.12, 0.2, K.rose, gh('round'));
  };
  /** Clothes left where they fell. */
  const heap = (x: number, z: number, c1: number, c2: number): void => {
    F(x, 0.012, z, 0.56, 0.1, 0.44, c1, gh('round')); F(x + 0.14, 0.06, z + 0.08, 0.34, 0.1, 0.3, c2, gh('round'));
  };
  const crates = (x: number, z: number, n: number): void => {
    for (let i = 0; i < n; i++) { F(x + (i % 2) * 0.06, i * 0.5, z, 0.62 - i * 0.06, 0.5, 0.56 - i * 0.04, K.cork); F(x + (i % 2) * 0.06, i * 0.5 + 0.44, z, 0.64 - i * 0.06, 0.07, 0.1, K.linen, g); }
  };
  const toilet = (p: Put, u: number): void => {
    p(u, 0.38, 0.13, 0.48, 0.5, 0.22, K.enamel, so('round')); p(u, 0, 0.45, 0.4, 0.42, 0.58, K.enamel, so('round'));
    p(u, 0.42, 0.47, 0.42, 0.04, 0.5, K.linen, gh('round')); p(u + 0.18, 0.74, 0.25, 0.06, 0.04, 0.03, K.steel, g);
  };
  const vanity = (p: Put, u: number, w: number, color: number = K.cabinet): void => {
    p(u, 0, 0.29, w, 0.84, 0.56, color); p(u, 0.84, 0.3, w + 0.04, 0.05, 0.6, K.stone, g);
    p(u, 0.86, 0.3, 0.5, 0.04, 0.36, K.enamel, gh('round')); p(u, 0.89, 0.08, 0.04, 0.2, 0.04, K.steel, gh('cyl')); p(u, 1.06, 0.14, 0.04, 0.04, 0.14, K.steel, g);
    for (const s of [-1, 1]) p(u + s * w / 4, 0.1, 0.574, w / 2 - 0.08, 0.64, 0.008, dim(color, 0.88), g);
    art(p, u, 1.25, w - 0.3, 0.8, 0xc4dcdf, K.trim, [[-0.12, 0.2, 0.05, 0.4, K.enamel]]); // mirror
    p(u + w / 2 - 0.15, 0.89, 0.3, 0.07, 0.14, 0.07, K.mint, gh('cyl')); p(u - w / 2 + 0.16, 0.89, 0.34, 0.1, 0.05, 0.07, K.rose, gh('round'));
  };
  const plate = (x: number, y: number, z: number, c: number = K.enamel): void => { F(x, y, z, 0.26, 0.015, 0.26, c, gh('cyl')); F(x, y + 0.012, z, 0.17, 0.008, 0.17, dim(c, 0.92), gh('cyl')); };
  /** A row of small things along a shelf or a table: every other one a different shape. */
  const knick = (p: Put, u0: number, u1: number, y: number, v: number, colors: readonly number[]): void => {
    const n = colors.length;
    colors.forEach((c, i) => { const s = 0.09 + ((i * 7) % 4) * 0.03; p(u0 + (u1 - u0) * (n === 1 ? 0.5 : i / (n - 1)), y, v, s, s * (1 + (i % 3) * 0.5), s, c, gh((['cyl', 'box', 'sphere', 'cone'] as const)[i % 4]!)); });
  };
  return { bed, stand, wardrobe, dresser, desk, sofa, rug, floorLamp, tv, basket, heap, crates, toilet, vanity, plate, knick };
}
type Furn = ReturnType<typeof furniture>;
/** An abstract portrait for a family photo: a head and shoulders in two colours. */
const portrait = (shirt: number, hair: number): readonly Blob[] => [[0, 0.04, 0.26, 0.16, shirt, 'round'], [0, 0.2, 0.14, 0.14, 0xe2b79a, 'sphere'], [0, 0.29, 0.15, 0.07, hair, 'round']];

/** Living room (ground, x -8.4..0.9, z 0.1..5.4): the sofa faces the TV between the two arches, a fire on the west wall, books by the windows. */
function living(k: Kit, m: Furn): void {
  const { F, at, art, table, flask, mug, plant, bookcase, pile, ceilingLight } = k;
  const n = at(-3, MID + FACE, 0), w = at(W + FACE, 2.75, 1);
  m.rug(-3, 2.4, 5.0, 3.6, K.rust, 0xc4ad8a);
  for (const z of [1.2, 3.6]) F(-3, 0.016, z, 4.2, 0.02, 0.1, K.sofa, g);
  // TV wall: the set is left on; console under it, speakers either side.
  n(0, 0, 0.27, 2.0, 0.5, 0.5, K.walnut, so('round'));
  for (const u of [-0.5, 0.5]) { n(u, 0.08, 0.524, 0.9, 0.34, 0.008, K.oakDark, g); n(u * 0.2, 0.24, 0.534, 0.04, 0.04, 0.02, K.mustard, gh('sphere')); }
  m.tv(n, 0, 0.8, 2.0, 1.15);
  n(0.5, 1.5, 0.116, 0.3, 0.3, 0.008, 0xf2d98a, lt('sphere')); n(0, 0.86, 0.116, 1.88, 0.36, 0.008, 0x4f8a80, lit); n(0, 0.86, 0.12, 1.88, 0.08, 0.008, C.tangerine, lit);
  n(-0.7, 0.5, 0.3, 0.34, 0.07, 0.24, K.enamel, gh('round')); n(-0.62, 0.52, 0.425, 0.03, 0.03, 0.01, C.lime, lit);
  for (const [x, c] of [[-3.5, K.ink], [-3.05, K.enamel]] as const) F(x, 0.03, 1.1, 0.16, 0.04, 0.1, c, gh('round'));
  for (const u of [-1.28, 1.28]) { n(u, 0, 0.2, 0.3, 1.0, 0.3, K.ink, so('round')); n(u, 0.6, 0.354, 0.2, 0.2, 0.01, K.slate, gh('sphere')); n(u, 0.28, 0.354, 0.16, 0.16, 0.01, K.slate, gh('sphere')); }
  // Sofa, coffee table, armchair.
  const sf = at(-3, 3.95, 2);
  m.sofa(sf, 2.8, K.sofa);
  sf(-0.9, 0.52, 0.5, 0.36, 0.3, 0.14, K.mustard, gh('round')); sf(1.25, 0.64, 0.6, 0.34, 0.03, 0.7, K.rose, g); // a cushion, a blanket over the arm
  table(-3, 2.05, 1.4, 0.7, 0.42, K.walnut);
  mug(-3.4, 0.42, 2.0, K.rust); pile(-2.6, 0.42, 2.1, 3); F(-3.0, 0.42, 1.85, 0.05, 0.02, 0.16, K.ink, g); F(-3.05, 0.42, 2.2, 0.26, 0.08, 0.26, K.mustard, gh('dome'));
  m.sofa(at(-6.0, 2.45, 1), 1.3, K.rust);
  F(-1.15, 0, 3.3, 0.5, 0.55, 0.5, K.walnut, so('cyl')); F(-1.15, 0.55, 3.3, 0.1, 0.24, 0.1, K.stone, gh('cyl')); F(-1.15, 0.76, 3.3, 0.32, 0.24, 0.32, K.mustard, lt('cone'));
  m.floorLamp(-5.2, 4.6);
  // Fireplace with a fire going, the mantel and what has gathered on it.
  w(0, 0, 0.2, 1.8, 1.3, 0.4, K.brick); w(0, 0, 0.404, 0.9, 0.75, 0.008, K.shade, g); w(0, 0.04, 0.41, 0.5, 0.3, 0.008, C.tangerine, lit); w(0.05, 0.06, 0.416, 0.2, 0.4, 0.008, K.hazard, lt('cone'));
  w(0, 0, 0.6, 1.8, 0.06, 0.4, K.stone, g); w(0, 1.3, 0.25, 2.1, 0.08, 0.5, K.walnut);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) w(-0.66 + i * 0.44 + (j % 2) * 0.2, 0.86 + j * 0.14, 0.404, 0.36, 0.015, 0.008, 0x8a5240, g);
  w(0, 1.38, 0.25, 0.2, 0.26, 0.1, K.walnut, g); w(0, 1.45, 0.304, 0.14, 0.14, 0.01, K.enamel, gh('sphere'));
  w(-0.6, 1.38, 0.2, 0.18, 0.24, 0.03, K.mustard, g); w(0.62, 1.38, 0.2, 0.2, 0.18, 0.03, K.walnut, g); w(0.85, 1.38, 0.25, 0.08, 0.2, 0.08, K.navy, gh('cyl'));
  flask(-8.12, 1.38, 3.6, C.lime, 0.7);
  art(w, 0, 1.8, 1.2, 0.8, 0x7fa0a8, K.walnut, [[0, 0.06, 1.0, 0.25, K.leaf], [0.25, 0.44, 0.2, 0.2, 0xf2d98a, 'sphere'], [-0.3, 0.26, 0.4, 0.3, K.slate, 'cone']]);
  w(1.25, 0, 0.3, 0.4, 0.36, 0.4, K.cork, so('cyl')); w(1.25, 0.3, 0.3, 0.3, 0.14, 0.3, K.walnut, gh('sphere'));
  // Books by the windows, family on the wall, a plant in the corner.
  bookcase(at(-4.1, S - FACE, 2), 0, 0.8, 2.2, K.walnut);
  art(at(-0.05, S - FACE, 2), 0, 1.2, 1.1, 0.9, 0xb9a98a, K.walnut, [[0, 0.08, 0.9, 0.26, K.sofa], [-0.2, 0.34, 0.36, 0.3, K.rust, 'prismX'], [0.25, 0.34, 0.2, 0.4, K.leaf, 'cone'], [0.3, 0.66, 0.12, 0.12, 0xf2d98a, 'sphere']]);
  const ph = at(-7.5, MID + FACE, 0);
  art(ph, -0.4, 1.55, 0.36, 0.46, K.linen, K.walnut, portrait(K.navy, K.linen)); art(ph, 0.1, 1.75, 0.36, 0.46, 0xd7c9a8, K.mustard, portrait(K.rust, K.walnut));
  art(ph, 0.1, 1.15, 0.36, 0.46, K.linen, K.ink, portrait(K.mustard, K.rust)); art(ph, 0.6, 1.5, 0.36, 0.46, 0xc9d4c0, K.walnut, portrait(K.rose, K.mustard));
  plant(-7.85, 0.65, 0.8); plant(0.42, 0.55, 0.62, K.stone);
  for (const [x, z, c] of [[-4.6, 1.3, C.red], [-4.4, 1.05, C.blue], [-4.75, 0.95, K.mustard]] as const) F(x, 0.03, z, 0.14, 0.14, 0.14, c, g); // somebody's blocks
  ceilingLight(-3.5, 2.6);
}

/** Entry hall (ground, x 1.1..8.4, z 0.1..5.4): front door, the stairs up the east wall, somewhere to drop shoes, keys and the mail. */
function entry(k: Kit, m: Furn): void {
  const { F, at, art, flask, plant, ceilingLight } = k;
  const n = at(2.3, MID + FACE, 0), s = at(5.4, S - FACE, 2), hooks = at(3.75, S - FACE, 2), e = at(E - FACE, 2.2, 3);
  m.rug(3.7, 2.7, 1.5, 3.8, K.rust, 0xb98a6a);
  n(0, 0, 0.2, 1.6, 0.8, 0.36, K.walnut, so('round'));
  art(n, 0, 1.2, 0.9, 1.1, 0xc4dcdf, K.mustard, [[-0.2, 0.2, 0.06, 0.6, K.enamel]]);
  n(-0.45, 0.8, 0.2, 0.24, 0.07, 0.24, K.rust, gh('dome')); n(0.3, 0.8, 0.2, 0.26, 0.03, 0.18, K.linen, g); n(0.34, 0.83, 0.22, 0.24, 0.02, 0.16, K.rose, g);
  flask(2.9, 0.8, 0.32, K.lilac, 0.7);
  s(0, 0, 0.24, 1.4, 0.44, 0.44, K.walnut, so('round')); s(0, 0.44, 0.24, 1.3, 0.06, 0.38, K.sofa, gh('round'));
  for (const [x, c] of [[4.25, K.ink], [4.45, K.ink], [6.35, C.red], [6.55, C.red]] as const) F(x, 0.012, 5.05, 0.12, 0.09, 0.28, c, gh('round'));
  hooks(0, 1.7, 0.03, 1.0, 0.08, 0.03, K.walnut, g);
  hooks(-0.3, 0.8, 0.12, 0.4, 0.92, 0.2, K.navy, so('round')); hooks(0.12, 0.9, 0.12, 0.36, 0.82, 0.2, K.mustard, so('round')); hooks(0.4, 1.32, 0.1, 0.2, 0.4, 0.14, K.rose, gh('round'));
  F(1.42, 0, 4.6, 0.26, 0.5, 0.26, K.slate, so('cyl')); F(1.4, 0.3, 4.6, 0.04, 0.6, 0.04, K.ink, gh('cyl')); F(1.46, 0.3, 4.64, 0.04, 0.5, 0.04, C.red, gh('cyl'));
  // The family, climbing the stairs frame by frame.
  ([[K.navy, K.linen], [K.rust, K.walnut], [K.mustard, K.rust], [K.rose, K.mustard]] as const).forEach(([shirt, hair], i) => {
    const z = 3.7 - i * 0.9, y = ((ST.foot - z) / ST.tread) * ST.rise + 1.5;
    art(e, z - 2.2, y, 0.4, 0.5, i % 2 ? 0xd7c9a8 : K.linen, i % 2 ? K.mustard : K.walnut, portrait(shirt, hair));
  });
  plant(6.15, 0.7, 0.8, K.stone);
  ceilingLight(3.8, 2.75);
}

/** Dining room (ground, x -8.4..-2.6, z -8.4..-0.1): the table is set, the sideboard is full, the garden is through the glass door. */
function dining(k: Kit, m: Furn): void {
  const { F, at, art, table, chair, mug, plant, bookcase, ceilingLight } = k;
  m.rug(-5.5, -4.6, 3.4, 4.6, K.navy, 0xb7b094);
  table(-5.5, -4.6, 1.25, 2.7, 0.76, K.walnut);
  F(-5.5, 0.76, -4.6, 0.5, 0.012, 2.7, K.mustard, g); // runner
  for (const z of [-5.5, -4.6, -3.7]) {
    chair(at(-6.4, z, 1), K.navy, K.walnut); chair(at(-4.6, z, 3), K.navy, K.walnut);
    for (const x of [-5.9, -5.1]) { F(x, 0.76, z, 0.4, 0.008, 0.3, K.sofa, g); m.plate(x, 0.77, z); F(x + (x < -5.5 ? 0.12 : -0.12), 0.77, z - 0.2, 0.06, 0.12, 0.06, K.glass, gh('cyl')); F(x, 0.77, z + 0.2, 0.02, 0.01, 0.18, K.steel, g); }
  }
  chair(at(-5.5, -6.3, 0), K.navy, K.walnut); chair(at(-5.5, -2.9, 2), K.navy, K.walnut);
  F(-5.5, 0.772, -4.6, 0.36, 0.1, 0.36, K.stone, gh('dome')); for (const [dx, dz, c] of [[0, 0, C.red], [0.09, 0.05, K.mustard], [-0.08, 0.06, K.leafLight], [0.02, -0.09, C.tangerine]] as const) F(-5.5 + dx, 0.84, -4.6 + dz, 0.1, 0.1, 0.1, c, gh('sphere'));
  for (const z of [-5.2, -4.0]) { F(-5.5, 0.772, z, 0.08, 0.02, 0.08, K.mustard, gh('cyl')); F(-5.5, 0.79, z, 0.03, 0.24, 0.03, K.enamel, gh('cyl')); F(-5.5, 1.03, z, 0.03, 0.05, 0.03, K.hazard, lt('cone')); }
  F(-5.5, 0.772, -3.45, 0.34, 0.1, 0.24, K.rust, gh('round')); F(-5.5, 0.87, -3.45, 0.3, 0.03, 0.2, K.enamel, gh('round')); // the casserole
  F(-5.5, 2.35, -4.6, 0.4, 0.3, 0.4, K.mustard, lt('cone')); F(-5.5, 2.65, -4.6, 0.02, H - 2.65, 0.02, K.ink, g);
  // Sideboard between the west windows, dresser of plates on the hall wall.
  const sb = at(W + FACE, -4.25, 1);
  m.dresser(sb, 0, 1.4, K.walnut, 0.9, 2);
  sb(-0.4, 0.9, 0.26, 0.2, 0.3, 0.2, K.navy, gh('cyl')); sb(0, 0.9, 0.26, 0.3, 0.06, 0.3, K.steel, gh('cyl')); sb(0.42, 0.9, 0.26, 0.12, 0.34, 0.12, K.leaf, gh('cyl'));
  art(sb, 0, 1.5, 0.9, 0.7, 0xd9c7a0, K.walnut, [[0, 0.08, 0.3, 0.3, K.rust, 'cyl'], [0.02, 0.36, 0.4, 0.24, K.leaf, 'sphere'], [-0.1, 0.4, 0.1, 0.1, K.rose, 'sphere'], [0.14, 0.44, 0.1, 0.1, K.mustard, 'sphere']]);
  bookcase(at(DX - FACE, -6.2, 3), 0, 1.8, 2.2, K.oakDark);
  const sw = at(-3.5, MID - FACE, 2), se = at(-7.5, MID - FACE, 2);
  art(sw, 0, 1.3, 1.2, 0.9, 0x8fa9a0, K.mustard, [[0, 0.08, 1.0, 0.3, K.navy], [-0.2, 0.36, 0.5, 0.3, K.linen, 'prismX'], [0.3, 0.5, 0.16, 0.16, 0xf2d98a, 'sphere']]);
  art(se, 0, 1.4, 0.6, 0.8, K.linen, K.walnut, [[0, 0.1, 0.3, 0.5, K.leaf, 'cone'], [0, 0.06, 0.08, 0.12, K.walnut]]);
  F(-3.15, 0, -0.75, 0.7, 0.8, 0.5, K.steel, so('round')); for (const [dx, c, h] of [[-0.2, K.leaf, 0.3], [0, K.rust, 0.26], [0.2, K.mustard, 0.22]] as const) F(-3.15 + dx, 0.8, -0.75, 0.08, h, 0.08, c, gh('cyl')); // drinks trolley
  mug(-3.0, 0.8, -0.62);
  plant(-7.85, -0.7, 0.85); plant(-7.9, -7.95, 0.7, K.stone);
  F(-3.3, 0.012, -7.6, 0.5, 0.02, 0.36, K.taupe, gh('round'));
  ceilingLight(-5.5, -1.6, 0.5); ceilingLight(-5.5, -7.3, 0.5);
}

/** Back hall (ground, x -2.4..1.9, z -4.9..-0.1): the crossroads of the house, with a growth chart and whatever was dropped on the way in. */
function hall(k: Kit, m: Furn): void {
  const { F, at, art, bookcase, plant, ceilingLight } = k;
  m.rug(-0.25, -2.5, 1.3, 4.0, K.sofa, 0xa9b3a0);
  const w = at(DX + FACE, -0.95, 1), e = at(KX - FACE, -4.15, 3), e2 = at(KX - FACE, -0.95, 3);
  m.dresser(w, 0, 1.1, K.oakDark, 0.82, 2);
  w(-0.2, 0.82, 0.26, 0.2, 0.24, 0.2, K.leafLight, gh('sphere')); w(0.25, 0.82, 0.26, 0.24, 0.04, 0.18, K.linen, g);
  art(w, 0, 1.35, 0.7, 0.55, 0xd7c9a8, K.walnut, [[-0.16, 0.06, 0.2, 0.3, K.navy, 'round'], [0.14, 0.06, 0.18, 0.24, K.rose, 'round'], [0, 0.3, 0.5, 0.14, 0x9cc3cf]]);
  bookcase(e, 0, 1.1, 1.9, K.oak, 0.3);
  // Growth chart: two columns of pencil marks, one of them still climbing.
  e2(0.3, 0.5, 0.012, 0.22, 1.7, 0.008, K.linen, g);
  for (let i = 0; i < 7; i++) e2(0.3, 0.7 + i * 0.13, 0.02, 0.12 + (i % 2) * 0.04, 0.012, 0.006, i < 5 ? K.navy : C.red, g);
  art(e2, -0.4, 1.35, 0.4, 0.5, K.linen, K.ink, portrait(K.leaf, K.walnut));
  const wn = at(DX + FACE, -4.2, 1);
  art(wn, 0, 1.3, 0.8, 0.6, 0x9cb0b8, K.walnut, [[0, 0.06, 0.6, 0.2, K.leaf], [0.1, 0.24, 0.24, 0.24, K.linen, 'prismX']]);
  m.basket(-2.0, -4.5); plant(1.55, -0.5, 0.6, K.stone);
  F(1.3, 0, -4.6, 0.34, 0.42, 0.24, C.tangerine, so('round')); F(1.3, 0.3, -4.47, 0.2, 0.12, 0.02, K.ink, g); // school bag
  ceilingLight(-0.25, -2.5);
}

/** Downstairs bathroom (ground, x -2.4..1.9, z -8.4..-5.1). */
function washroom(k: Kit, m: Furn): void {
  const { F, at, art, ceilingLight } = k;
  m.toilet(at(-1.7, N + FACE, 0), 0);
  m.vanity(at(DX + FACE, -6.5, 1), 0, 1.2);
  F(1.4, 0, -7.75, 1.0, 0.1, 1.2, K.enamel); F(0.9, 0.1, -7.75, 0.06, 1.9, 1.2, 0xb7d6dc, { shape: 'round' }); // shower tray and screen
  F(1.4, 0.1, -7.75, 0.1, 0.005, 0.1, K.steel, gh('cyl')); F(1.86, 1.95, -7.75, 0.06, 0.06, 0.3, K.steel, g); F(1.74, 1.9, -7.75, 0.2, 0.05, 0.2, K.steel, gh('cyl')); F(1.86, 1.0, -7.75, 0.04, 0.95, 0.04, K.steel, g);
  F(1.72, 0.1, -8.2, 0.08, 0.2, 0.08, K.rose, gh('cyl')); F(1.56, 0.1, -8.22, 0.08, 0.16, 0.08, K.mint, gh('cyl'));
  F(-0.3, 0.012, -6.2, 0.9, 0.03, 0.6, K.sofa, gh('round'));
  const e = at(KX - FACE, -6.1, 3);
  e(0, 1.2, 0.04, 0.8, 0.04, 0.04, K.steel, g); e(-0.15, 0.7, 0.06, 0.36, 0.54, 0.05, K.rust, g); e(0.2, 0.8, 0.06, 0.3, 0.44, 0.05, K.linen, g);
  art(at(-0.3, BZ - FACE, 2), 1.3, 1.3, 0.4, 0.5, K.linen, K.ink, [[0, 0.1, 0.2, 0.26, K.sofa, 'sphere']]);
  m.basket(1.5, -5.5, K.mint);
  F(-1.05, 0.6, N + FACE + 0.04, 0.14, 0.12, 0.1, K.enamel, gh('cyl'));
  ceilingLight(-0.3, -6.8, 0.45);
}

/** Kitchen (ground, x 2.1..8.4, z -8.4..-0.1): counters on the north and east walls, an island with stools, a breakfast nook by the back door. */
function kitchen(k: Kit, m: Furn): void {
  const { F, at, art, table, chair, flask, mug, ceilingLight } = k;
  const n = at(6.35, N + FACE, 0), e = at(E - FACE, -5.3, 3), s = at(5.75, MID - FACE, 2);
  // North run with the sink under the window, east run with the stove. Wall cupboards wherever there is no window.
  n(0, 0, 0.31, 4.1, 0.88, 0.62, K.cabinet); n(0, 0.88, 0.32, 4.14, 0.05, 0.66, K.stone, g);
  for (let u = -1.8; u < 1.9; u += 0.6) { n(u, 0.1, 0.624, 0.52, 0.7, 0.008, dim(K.cabinet, 0.88), g); n(u + 0.18, 0.62, 0.635, 0.03, 0.12, 0.02, K.steel, g); }
  n(-0.15, 0.9, 0.32, 0.9, 0.035, 0.44, K.steel, gh('round')); n(-0.15, 0.93, 0.08, 0.05, 0.3, 0.05, K.steel, gh('cyl')); n(-0.15, 1.2, 0.16, 0.05, 0.05, 0.2, K.steel, g);
  n(-0.9, 0.93, 0.3, 0.36, 0.14, 0.3, K.enamel, gh('round')); for (let i = 0; i < 4; i++) n(-1.02 + i * 0.08, 0.96, 0.3, 0.02, 0.2, 0.2, i % 2 ? K.linen : K.rose, gh('cyl')); // drying rack
  n(0.7, 0.93, 0.3, 0.1, 0.22, 0.1, K.leaf, gh('cyl')); n(1.6, 0.93, 0.3, 0.3, 0.26, 0.24, K.steel, gh('round')); n(1.6, 1.19, 0.3, 0.2, 0.02, 0.05, K.ink, g); // soap, toaster
  for (const [u, w] of [[-1.75, 0.6], [1.6, 0.9]] as const) { n(u, 1.55, 0.18, w, 0.75, 0.36, K.cabinet); n(u, 1.6, 0.364, w - 0.08, 0.65, 0.008, dim(K.cabinet, 0.88), g); }
  e(0, 0, 0.31, 6.2, 0.88, 0.62, K.cabinet); e(0, 0.88, 0.32, 6.2, 0.05, 0.66, K.stone, g);
  for (let u = -2.9; u < 3; u += 0.6) if (Math.abs(u - 0.7) > 0.5) { e(u, 0.1, 0.624, 0.52, 0.7, 0.008, dim(K.cabinet, 0.88), g); e(u + 0.18, 0.62, 0.635, 0.03, 0.12, 0.02, K.steel, g); }
  e(0.8, 0, 0.33, 0.9, 0.9, 0.66, K.steel); e(0.8, 0.14, 0.664, 0.7, 0.5, 0.008, K.ink, g); e(0.8, 0.72, 0.67, 0.7, 0.04, 0.03, K.steel, g); // the stove (z -4.5)
  for (const [du, dv] of [[-0.2, -0.14], [0.2, -0.14], [-0.2, 0.16], [0.2, 0.16]] as const) e(0.8 + du, 0.9, 0.33 + dv, 0.2, 0.012, 0.2, K.ink, gh('cyl'));
  e(0.6, 0.91, 0.19, 0.26, 0.16, 0.26, K.rust, gh('cyl')); e(0.6, 1.07, 0.19, 0.28, 0.03, 0.28, K.rust, gh('cyl')); e(1.0, 0.91, 0.49, 0.28, 0.06, 0.28, K.ink, gh('cyl')); e(1.0, 0.94, 0.72, 0.04, 0.03, 0.2, K.ink, g);
  e(0.8, 1.9, 0.26, 0.9, 0.4, 0.5, K.steel); e(0.8, 2.3, 0.2, 0.4, H - 2.3, 0.36, K.steel, g); // hood
  for (const [u, w] of [[2.3, 1.5], [-0.6, 1.2]] as const) { e(u, 1.55, 0.18, w, 0.75, 0.36, K.cabinet); for (const sgn of [-1, 1]) e(u + sgn * w / 4, 1.6, 0.364, w / 2 - 0.06, 0.65, 0.008, dim(K.cabinet, 0.88), g); }
  e(2.4, 0.93, 0.3, 0.22, 0.3, 0.22, K.enamel, gh('cyl')); e(2.4, 1.23, 0.3, 0.08, 0.06, 0.08, K.ink, gh('cyl')); // the coffee maker, always on
  mug(E - 0.5, 0.93, -2.75, K.navy); mug(E - 0.35, 0.93, -2.55, K.enamel, false);
  e(-1.6, 0.93, 0.3, 0.4, 0.03, 0.28, K.oak, g); e(-1.55, 0.96, 0.3, 0.2, 0.06, 0.1, K.mustard, gh('round')); e(-1.35, 0.96, 0.24, 0.02, 0.012, 0.22, K.steel, g); // bread board
  flask(E - 0.36, 0.93, -7.2, C.lime, 0.8);
  // Fridge with its notes and magnets, pantry cupboard beside it.
  s(0, 0, 0.39, 0.9, 1.95, 0.76, 0xd9d6cc, so('round')); s(0, 1.25, 0.774, 0.88, 0.015, 0.008, K.shade, g); s(-0.36, 1.35, 0.79, 0.04, 0.36, 0.04, K.steel, g); s(-0.36, 0.7, 0.79, 0.04, 0.44, 0.04, K.steel, g);
  for (const [du, y, c, w] of [[0.1, 1.5, K.hazard, 0.16], [-0.1, 1.62, K.rose, 0.14], [0.26, 1.7, K.linen, 0.18], [0.14, 0.86, K.mint, 0.2], [-0.12, 0.6, K.linen, 0.22], [0.2, 1.36, C.red, 0.05]] as const) s(du, y, 0.778, w, w * 1.1, 0.008, c, g);
  s(-0.85, 0, 0.3, 0.7, 2.2, 0.6, K.cabinet); s(-0.85, 0.08, 0.604, 0.6, 2.04, 0.008, dim(K.cabinet, 0.88), g); s(-0.62, 1.1, 0.615, 0.03, 0.16, 0.02, K.steel, g);
  // Island with a board, fruit and two stools; lights over it.
  F(6.0, 0, -4.9, 1.0, 0.88, 2.2, K.walnut); F(6.0, 0.88, -4.9, 1.2, 0.05, 2.4, K.stone, g);
  F(6.05, 0.93, -4.3, 0.34, 0.09, 0.34, K.stone, gh('dome')); for (const [dx, dz, c] of [[0, 0, C.red], [0.08, 0.04, K.mustard], [-0.07, 0.05, C.tangerine]] as const) F(6.05 + dx, 0.99, -4.3 + dz, 0.1, 0.1, 0.1, c, gh('sphere'));
  F(5.95, 0.93, -5.3, 0.4, 0.025, 0.28, K.oak, g); F(5.9, 0.955, -5.3, 0.1, 0.07, 0.1, K.leafLight, gh('sphere')); F(6.12, 0.955, -5.24, 0.02, 0.012, 0.22, K.steel, g); mug(5.85, 0.93, -5.75, K.rust);
  for (const z of [-5.45, -4.35]) { F(5.15, 0, z, 0.36, 0.66, 0.36, K.oakDark, so('cyl')); F(5.15, 0.66, z, 0.4, 0.05, 0.4, K.rust, gh('cyl')); }
  for (const z of [-5.5, -4.3]) { F(6.0, 2.3, z, 0.34, 0.26, 0.34, K.mustard, lt('cone')); F(6.0, 2.56, z, 0.02, H - 2.56, 0.02, K.ink, g); }
  // Breakfast nook on the west wall: a bench, a round table, cereal still out.
  const nk = at(KX + FACE, -5.6, 1);
  nk(0, 0, 0.24, 2.0, 0.44, 0.46, K.oak, so('round')); nk(0, 0.44, 0.07, 2.0, 0.5, 0.12, K.oak, so('round')); nk(0, 0.44, 0.27, 1.9, 0.06, 0.36, K.rust, gh('round'));
  table(3.25, -5.6, 1.0, 1.0, 0.74, K.oak);
  chair(at(3.3, -6.5, 0), K.oak); chair(at(3.3, -4.7, 2), K.oak);
  m.plate(3.1, 0.74, -5.8); F(3.4, 0.74, -5.45, 0.18, 0.07, 0.18, K.navy, gh('dome')); F(3.5, 0.74, -5.85, 0.14, 0.28, 0.08, C.tangerine, g); F(3.05, 0.74, -5.35, 0.07, 0.2, 0.07, K.enamel, gh('cyl')); mug(3.35, 0.74, -5.72);
  art(nk, 0, 1.5, 0.7, 0.5, K.linen, K.walnut, [[0, 0.06, 0.5, 0.04, K.shade], [0, 0.16, 0.5, 0.04, K.shade], [-0.1, 0.28, 0.1, 0.1, C.red, 'sphere'], [0.12, 0.3, 0.2, 0.04, K.shade]]); // calendar
  nk(-1.6, 1.9, 0.02, 0.36, 0.36, 0.03, K.ink, gh('sphere')); nk(-1.6, 1.94, 0.04, 0.28, 0.28, 0.01, K.enamel, gh('sphere')); // clock
  F(2.35, 0, -0.5, 0.36, 0.6, 0.36, K.steel, so('cyl')); F(2.35, 0.6, -0.5, 0.38, 0.04, 0.38, K.ink, gh('cyl')); // pedal bin
  F(7.6, 0.012, -6.9, 0.3, 0.05, 0.2, C.red, gh('round')); F(7.25, 0.012, -6.9, 0.3, 0.05, 0.2, K.steel, gh('round')); // somebody's bowls
  F(6.3, 0.012, -7.4, 1.3, 0.02, 0.6, K.rust, gh('round'));
  ceilingLight(4.2, -2.0, 0.5); ceilingLight(4.2, -7.2, 0.5);
}

/** Landing, corridor and laundry nook (upper, corridor z -1.7..0.1; landing x 3.6..6.8, z 0.2..5.4; nook x -2.9..-0.1, z -4.2..-1.8). */
function landing(k: Kit, m: Furn): void {
  const { at, art, bookcase, plant, pile, ceilingLight } = k;
  m.rug(-0.8, -0.8, 12.5, 1.0, K.rust, 0xb9a27c);
  const w = at(W + FACE, -0.8, 1);
  w(0, 0, 0.2, 1.1, 0.74, 0.36, K.walnut, so('round')); w(-0.25, 0.74, 0.2, 0.2, 0.2, 0.2, K.stone, gh('cyl')); w(-0.25, 0.9, 0.2, 0.34, 0.3, 0.34, K.leafLight, gh('sphere')); w(0.3, 0.74, 0.2, 0.2, 0.26, 0.03, K.mustard, g);
  // Pictures down the corridor.
  art(at(-2.4, CS - FACE, 2), 0, 1.35, 0.9, 0.6, 0x9cb0b8, K.walnut, [[0, 0.06, 0.7, 0.18, K.sofa], [0.15, 0.24, 0.3, 0.24, K.linen, 'prismX'], [-0.2, 0.36, 0.12, 0.12, 0xf2d98a, 'sphere']]);
  art(at(-7.2, CS - FACE, 2), 0, 1.4, 0.5, 0.6, K.linen, K.mustard, portrait(K.sofa, K.rust));
  art(at(-7.4, CN + FACE, 0), 0, 1.4, 0.5, 0.6, 0xd7c9a8, K.walnut, portrait(K.plum, K.linen));
  art(at(0.5, CN + FACE, 0), 0, 1.5, 0.4, 0.4, K.linen, K.ink, [[0, 0.08, 0.24, 0.24, K.leaf, 'sphere']]);
  art(at(4.3, CN + FACE, 0), 0, 1.35, 0.8, 0.6, 0xc8b79a, K.walnut, [[0, 0.06, 0.6, 0.16, K.rust], [0, 0.22, 0.2, 0.3, K.navy, 'cone']]);
  // Landing: a reading chair by the window, the overflow bookcase, the plant nobody waters.
  m.rug(5.2, 3.6, 2.4, 2.6, K.sofa, 0xa9b3a0);
  m.sofa(at(4.5, 5.3, 2), 1.3, K.mustard);
  bookcase(at(LDX + FACE, 2.2, 1), 0, 2.2, 2.2, K.walnut);
  m.floorLamp(5.6, 5.0); pile(5.5, 0, 4.3, 5);
  plant(6.35, 0.85, 0.75, K.stone);
  art(at(LDX + FACE, 4.2, 1), 0, 1.4, 0.6, 0.7, K.linen, K.ink, [[0, 0.1, 0.36, 0.2, K.rose, 'round'], [0, 0.34, 0.2, 0.2, K.mustard, 'sphere']]);
  // Laundry nook: machine, shelves of towels, a rack, the pile that never gets smaller.
  const lw = at(PX + FACE, -2.6, 1), le = at(BX - FACE, -3.0, 3);
  lw(0, 0, 0.36, 0.7, 0.9, 0.7, K.enamel, so('round')); lw(0, 0.3, 0.716, 0.44, 0.44, 0.012, K.ink, gh('sphere')); lw(0, 0.36, 0.724, 0.32, 0.32, 0.012, 0x7fa9c9, gh('sphere')); lw(0.2, 0.8, 0.716, 0.14, 0.05, 0.012, C.lime, lit);
  lw(0, 0.9, 0.36, 0.3, 0.24, 0.2, C.tangerine, gh('round')); lw(0.8, 0, 0.3, 0.6, 0.9, 0.6, K.enamel, so('round')); lw(0.8, 0.1, 0.604, 0.5, 0.7, 0.008, K.steel, g);
  le(0, 0, 0.19, 1.7, 2.0, 0.36, K.oak); le(0, 0.08, 0.374, 1.6, 1.86, 0.008, K.shade, g);
  for (let i = 0; i < 4; i++) { le(0, 0.06 + i * 0.47, 0.39, 1.62, 0.035, 0.04, K.oak, g); for (let j = 0; j < 4; j++) le(-0.6 + j * 0.4, 0.1 + i * 0.47, 0.39, 0.34, 0.1 + ((i + j) % 3) * 0.08, 0.03, [K.linen, K.rose, K.sofa, K.mustard, K.mint][(i * 2 + j) % 5]!, g); }
  m.basket(-0.72, -1.98, K.navy); m.heap(-1.7, -2.5, K.rose, K.linen); m.heap(-0.6, -3.6, K.sofa, K.mustard);
  ceilingLight(-5, -0.8, 0.45); ceilingLight(0.5, -0.8, 0.45); ceilingLight(5.2, 2.6, 0.5); ceilingLight(-1.5, -3.0, 0.4);
}

/** The teenager's room (upper, x -8.4..-2.6, z 0.3..5.4): door shut in spirit, music up, floor optional. */
function teenRoom(k: Kit, m: Furn): void {
  const { F, at, art, chair, mug, screen, ceilingLight } = k;
  const bedAt = at(TX - FACE, 3.9, 3), w = at(W + FACE, 2.75, 1), n = at(-5.5, CS + FACE, 0), s = at(-5.5, S - FACE, 2), e = at(TX - FACE, 3.9, 3);
  m.rug(-5.6, 2.9, 2.6, 2.6, K.plum, K.rose, 'cyl');
  m.bed(bedAt, 1.5, K.plum, K.enamel);
  bedAt(0.3, 0.6, 1.5, 0.36, 0.3, 0.3, K.mustard, gh('sphere')); bedAt(-0.4, 0.6, 1.0, 0.3, 0.02, 0.2, K.ink, g); // a cushion, the laptop
  m.stand(bedAt, 1.1, K.enamel, K.rose);
  m.desk(w, 0, 1.6, K.enamel);
  screen(w, -0.2, 0.76, 0.2, 0.6, 0.4, 0xc9a2d8); w(-0.2, 0.76, 0.48, 0.4, 0.02, 0.14, K.ink, g);
  w(0.5, 0.76, 0.3, 0.1, 0.16, 0.1, K.rose, gh('cyl')); for (let i = 0; i < 3; i++) w(0.48 + i * 0.02, 0.9, 0.3, 0.012, 0.12, 0.012, [C.teal, K.mustard, K.ink][i]!, g);
  mug(W + 0.5, 0.76, 2.1, K.rose);
  chair(at(-7.35, 2.75, 3), K.rose, K.steel);
  w(0, 1.5, 0.13, 1.4, 0.04, 0.26, K.enamel, g); m.knick(w, -0.55, 0.55, 1.54, 0.13, [K.mustard, K.rose, K.steel, K.mustard, C.teal]);
  m.wardrobe(n, -1.95, 1.6, K.enamel);
  m.dresser(n, 1.95, 1.5, K.enamel, 0.8);
  art(n, 1.95, 1.0, 0.9, 0.9, 0xc4dcdf, K.rose, [[-0.2, 0.2, 0.05, 0.5, K.enamel]]);
  m.knick(n, 1.4, 2.5, 0.8, 0.26, [K.rose, K.plum, K.mint, K.mustard, K.rose, K.ink]);
  // Posters with invented bands and films on them, fairy lights along the top of the window wall.
  art(s, 2.1, 1.1, 0.7, 1.0, K.ink, K.ink, [[0, 0.1, 0.5, 0.3, C.pink, 'sphere'], [0, 0.5, 0.5, 0.06, K.enamel], [0, 0.62, 0.3, 0.06, C.teal], [0, 0.8, 0.2, 0.1, K.hazard, 'cone']]);
  art(s, -2.1, 1.2, 0.7, 0.9, K.mustard, K.ink, [[0, 0.06, 0.6, 0.3, K.plum, 'prismX'], [0.1, 0.44, 0.24, 0.24, K.enamel, 'sphere'], [0, 0.74, 0.4, 0.05, K.ink]]);
  art(e, -1.6, 1.3, 0.6, 0.8, K.sofa, K.ink, [[0, 0.1, 0.3, 0.4, K.rose, 'round'], [0, 0.56, 0.4, 0.05, K.enamel]]);
  art(e, -2.6, 1.5, 0.5, 0.5, K.rose, K.enamel, [[0, 0.1, 0.3, 0.3, K.plum, 'sphere'], [0, 0.18, 0.14, 0.14, K.mustard, 'sphere']]);
  for (let i = 0; i < 14; i++) s(-2.6 + i * 0.4, 2.62 - Math.abs((i % 4) - 1.5) * 0.04, 0.04, 0.07, 0.07, 0.07, [0xffd59a, C.pink, 0xa8e6ff][i % 3]!, lt('sphere'));
  F(-7.6, 0, 4.95, 0.9, 0.5, 0.9, K.mint, so('dome')); // beanbag
  F(-3.1, 0, 1.0, 0.4, 0.7, 0.36, K.ink, so('round')); F(-3.1, 0.38, 1.19, 0.26, 0.26, 0.012, K.slate, gh('sphere')); F(-3.1, 0.12, 1.19, 0.18, 0.18, 0.012, K.slate, gh('sphere')); // speaker
  m.heap(-6.4, 4.4, K.navy, K.rose); m.heap(-4.4, 1.5, K.linen, K.plum); m.heap(-5.3, 4.9, K.mustard, K.ink);
  for (const [x, z, c] of [[-5.9, 2.5, K.rose], [-5.6, 2.9, C.teal], [-5.2, 2.6, K.mustard]] as const) F(x, 0.03, z, 0.24, 0.02, 0.3, c, g); // magazines
  ceilingLight(-5.5, 2.8, 0.5);
}

/** The kid's room (upper, x -2.4..3.4, z 0.3..5.4): Pip's. Space on the rug, on the walls and on the ceiling. */
function kidRoom(k: Kit, m: Furn): void {
  const { F, at, art, chair, screen, spines, bookcase, ceilingLight } = k;
  const bedAt = at(TX + FACE, 4.0, 1), e = at(LDX - FACE, 2.6, 3), n = at(0.5, CS + FACE, 0), s = at(0.5, S - FACE, 2);
  F(0.6, 0.012, 2.7, 2.8, 0.02, 2.8, K.navy, gh('cyl')); F(0.6, 0.014, 2.7, 0.7, 0.02, 0.7, K.hazard, gh('cyl'));
  for (const [a, r, c, sz] of [[0.3, 0.7, C.red, 0.16], [1.9, 0.95, C.teal, 0.22], [3.4, 1.15, K.mustard, 0.3], [5.0, 0.85, K.enamel, 0.12]] as const) F(0.6 + Math.cos(a) * r, 0.016, 2.7 + Math.sin(a) * r, sz, 0.02, sz, c, gh('cyl'));
  m.bed(bedAt, 1.1, K.navy, K.oak);
  bedAt(0, 0.6, 0.9, 0.3, 0.26, 0.24, K.taupe, gh('sphere')); bedAt(0, 0.82, 0.9, 0.2, 0.18, 0.18, K.taupe, gh('sphere')); // a bear
  m.stand(bedAt, -0.85, K.oak, K.mint);
  m.desk(e, 0, 1.5, K.oak);
  screen(e, 0.1, 0.76, 0.2, 0.56, 0.4, 0x8fd0c0); e(0.1, 0.76, 0.48, 0.36, 0.02, 0.12, K.enamel, g); e(-0.5, 0.76, 0.3, 0.3, 0.03, 0.22, K.linen, g); e(-0.5, 0.79, 0.3, 0.02, 0.012, 0.16, C.red, g);
  chair(at(2.45, 2.6, 1), C.teal, K.steel);
  art(e, 0, 1.5, 1.0, 0.8, K.shade, K.ink, [[-0.2, 0.2, 0.3, 0.3, K.mustard, 'sphere'], [-0.2, 0.3, 0.5, 0.05, K.linen, 'sphere'], [0.3, 0.5, 0.08, 0.08, K.enamel, 'sphere'], [0.2, 0.14, 0.05, 0.05, K.enamel, 'sphere'], [0.36, 0.3, 0.14, 0.14, C.red, 'sphere']]);
  m.wardrobe(n, -1.9, 1.5, K.oak);
  bookcase(n, 1.95, 1.5, 1.5, K.oak);
  n(1.6, 1.5, 0.18, 0.16, 0.4, 0.16, C.red, gh('cone')); n(1.6, 1.5, 0.18, 0.2, 0.1, 0.2, K.steel, gh('cyl')); n(2.2, 1.5, 0.18, 0.3, 0.3, 0.3, 0x7fa9c9, gh('sphere')); n(2.2, 1.44, 0.18, 0.1, 0.08, 0.1, K.walnut, gh('cyl')); // rocket, globe
  s(-2.0, 0, 0.3, 1.0, 0.5, 0.56, K.navy); s(-2.0, 0.5, 0.3, 1.04, 0.06, 0.6, K.mustard, g); s(-2.0, 0.24, 0.584, 0.16, 0.1, 0.01, K.steel, g); // toy chest
  s(-2.25, 0.56, 0.3, 0.2, 0.3, 0.16, K.steel, gh('round')); s(-2.25, 0.86, 0.3, 0.16, 0.14, 0.14, K.steel, gh('round')); s(-2.25, 0.9, 0.38, 0.1, 0.04, 0.01, C.lime, lit); // robot
  for (const [x, z, c, sh] of [[1.6, 4.3, C.red, 'box'], [1.85, 4.5, C.blue, 'box'], [1.7, 4.75, K.mustard, 'box'], [0.2, 4.6, C.tangerine, 'sphere'], [-0.4, 1.3, C.lime, 'cone'], [2.2, 1.2, C.teal, 'cyl']] as const) F(x, 0.014, z, 0.2, 0.2, 0.2, c, gh(sh));
  F(1.0, 0.014, 4.2, 0.5, 0.06, 0.09, K.ink, g); F(1.3, 0.014, 4.5, 0.09, 0.06, 0.5, K.ink, g); F(0.95, 0.03, 4.2, 0.2, 0.1, 0.1, C.red, gh('round')); // train track, engine
  art(s, 2.3, 1.2, 0.6, 0.9, K.leaf, K.ink, [[0, 0.1, 0.4, 0.4, K.leafLight, 'sphere'], [0.05, 0.3, 0.1, 0.1, K.enamel, 'sphere'], [-0.08, 0.3, 0.1, 0.1, K.enamel, 'sphere'], [0, 0.7, 0.4, 0.06, K.hazard]]);
  art(at(TX + FACE, 1.6, 1), 0, 1.2, 0.8, 1.0, 0xd8c9a0, K.walnut, [[0, 0.1, 0.6, 0.04, K.walnut], [-0.1, 0.2, 0.3, 0.5, K.rust, 'cone'], [0.2, 0.5, 0.12, 0.12, C.red, 'sphere'], [0.14, 0.76, 0.3, 0.04, K.walnut]]);
  for (let i = 0; i < 12; i++) F(-1.6 + ((i * 37) % 44) / 10, H - 0.012, 0.9 + ((i * 53) % 40) / 10, 0.09, 0.01, 0.09, 0xd8f5a0, lt(i % 3 ? 'sphere' : 'box')); // stars that glow when the light is off
  for (const [dx, dz, c] of [[0, 0, K.mustard], [0.3, 0.1, C.red], [-0.25, 0.2, C.teal], [0.1, -0.3, K.enamel]] as const) { F(0.6 + dx, 2.3 - Math.abs(dx), 3.6 + dz, 0.14, 0.14, 0.14, c, gh('sphere')); F(0.6 + dx, 2.44 - Math.abs(dx), 3.6 + dz, 0.01, H - 2.44 + Math.abs(dx), 0.01, K.ink, g); }
  m.heap(-1.0, 2.2, C.red, K.navy);
  spines(at(TX + FACE, 2.9, 1), -0.3, 0.3, 0.014, 0.03, 0.24);
  ceilingLight(0.5, 1.9, 0.5);
}

/** The parents' room, kept ready for guests (upper, x -8.4..-3.1, z -8.4..-1.9): the tidy one. */
function parentsRoom(k: Kit, m: Furn): void {
  const { F, at, art, chair, mug, plant, pile, ceilingLight } = k;
  const bedAt = at(PX - FACE, -5.6, 3), w = at(W + FACE, -3.0, 1), s = at(-5.75, CN - FACE, 2), n = at(-6.6, N + FACE, 0);
  m.rug(-5.4, -5.6, 3.4, 3.6, K.sofa, 0xc9bfa6);
  m.bed(bedAt, 1.9, K.mustard, K.walnut);
  bedAt(0, 0.6, 1.9, 1.9, 0.05, 0.5, K.rust, g); // a throw across the foot
  m.stand(bedAt, 1.3); m.stand(bedAt, -1.3);
  pile(-3.3, 0.55, -4.45, 3); mug(-3.25, 0.55, -6.8);
  art(bedAt, 0, 1.5, 1.4, 0.7, 0xb9c4b0, K.walnut, [[0, 0.06, 1.2, 0.2, K.leaf], [-0.3, 0.26, 0.5, 0.3, K.slate, 'prismX'], [0.3, 0.26, 0.4, 0.22, K.taupe, 'prismX'], [0.4, 0.5, 0.1, 0.1, K.enamel, 'sphere']]);
  m.dresser(w, 0, 1.8, K.walnut);
  art(w, 0, 1.1, 1.1, 0.9, 0xc4dcdf, K.walnut, [[-0.25, 0.2, 0.06, 0.5, K.enamel]]);
  m.knick(w, -0.7, 0.7, 0.92, 0.26, [K.rose, K.steel, K.mustard, K.navy, K.linen]);
  w(0.3, 0.92, 0.3, 0.2, 0.26, 0.03, K.mustard, g); w(0.3, 0.96, 0.316, 0.14, 0.18, 0.008, K.linen, g);
  m.wardrobe(s, 1.75, 1.7, K.walnut, 2.2);
  m.sofa(at(-3.9, CN - FACE, 2), 1.2, K.taupe);
  F(-3.9, 0.52, -2.5, 0.5, 0.2, 0.4, K.linen, gh('round')); // folded washing waiting to be put away
  m.desk(n, 0, 1.5, K.walnut);
  n(-0.3, 0.76, 0.3, 0.36, 0.02, 0.26, K.steel, g); n(0.35, 0.76, 0.25, 0.1, 0.2, 0.1, K.navy, gh('cyl')); n(0.1, 0.76, 0.5, 0.2, 0.012, 0.28, K.linen, g);
  chair(at(-6.6, -7.35, 2), K.taupe, K.walnut);
  for (const [x, z] of [[-4.6, -4.4], [-4.4, -4.4]] as const) F(x, 0.012, z, 0.12, 0.08, 0.28, K.rust, gh('round')); // slippers
  plant(-7.9, -2.3, 0.6, K.stone);
  ceilingLight(-5.6, -5.0, 0.55);
}

/** Upstairs bathroom (upper, x -2.9..-0.1, z -8.4..-4.4): the one everybody queues for. */
function bathroom(k: Kit, m: Furn): void {
  const { F, at, flask, ceilingLight } = k;
  const tub = at(BX - FACE, -6.9, 3);
  tub(0, 0, 0.42, 1.8, 0.58, 0.84, K.enamel, so('round')); tub(0, 0.5, 0.42, 1.6, 0.06, 0.64, 0x9fd0d8, gh('round'));
  tub(-0.8, 0.6, 0.2, 0.06, 0.2, 0.06, K.steel, gh('cyl')); tub(-0.8, 0.78, 0.26, 0.06, 0.05, 0.18, K.steel, g);
  tub(0.3, 0.56, 0.5, 0.14, 0.12, 0.1, K.hazard, gh('round')); tub(0.3, 0.66, 0.52, 0.09, 0.09, 0.09, K.hazard, gh('sphere')); tub(0.3, 0.68, 0.58, 0.05, 0.03, 0.04, C.tangerine, g); // the duck
  tub(-0.95, 0.58, 0.42, 0.1, 0.22, 0.1, K.rose, gh('cyl')); tub(-0.95, 0.58, 0.6, 0.09, 0.18, 0.09, K.mint, gh('cyl'));
  tub(0, 2.1, 0.84, 1.9, 0.03, 0.03, K.steel, g); tub(0.72, 0.5, 0.86, 0.4, 1.6, 0.05, 0xd9c9a0, { inside: true }); // rail, curtain pushed to one end
  m.toilet(at(-2.3, N + FACE, 0), 0);
  m.vanity(at(PX + FACE, -5.6, 1), 0, 1.3);
  flask(-2.7, 0.89, -5.0, K.lilac, 0.6);
  F(-1.5, 0.012, -6.2, 0.9, 0.03, 0.6, K.mint, gh('round')); F(-1.9, 0.012, -4.9, 0.3, 0.06, 0.3, K.enamel, gh('round')); // mat, scales
  const w = at(PX + FACE, -7.2, 1);
  w(0, 1.25, 0.04, 0.7, 0.04, 0.04, K.steel, g); w(-0.12, 0.75, 0.06, 0.3, 0.54, 0.05, K.navy, g); w(0.2, 0.85, 0.06, 0.26, 0.44, 0.05, K.rose, g);
  m.heap(-1.3, -5.0, K.linen, K.sofa);
  ceilingLight(-1.5, -6.4, 0.45);
}

/** The den (upper, x 0.1..3.4, z -8.4..-1.9): the spare room that became a hobby room. A model railway that is never finished, one good chair. */
function den(k: Kit, m: Furn): void {
  const { F, at, art, mug, bookcase, ceilingLight } = k;
  const w = at(BX + FACE, -4.7, 1), e = at(MX - FACE, -4.7, 3);
  m.rug(1.75, -4.7, 1.6, 2.4, K.leaf, 0xb7a784);
  // The layout: a board on trestles, a loop of track, a hill with a tunnel, a village of three houses.
  F(1.75, 0.76, -7.45, 2.6, 0.08, 1.5, K.board); for (const x of [0.75, 2.75]) F(x, 0, -7.45, 0.08, 0.76, 1.2, K.walnut);
  F(1.75, 0.84, -7.45, 2.1, 0.012, 1.1, K.taupe, gh('cyl')); F(1.75, 0.842, -7.45, 1.8, 0.012, 0.84, K.board, gh('cyl'));
  F(2.5, 0.84, -7.75, 0.7, 0.3, 0.6, K.leaf, so('dome')); F(2.45, 0.84, -7.48, 0.2, 0.14, 0.03, K.ink, g);
  for (const [x, z, c] of [[1.2, -7.5, K.rust], [1.5, -7.3, K.linen], [1.75, -7.6, K.mustard]] as const) { F(x, 0.85, z, 0.14, 0.1, 0.12, c, g); F(x, 0.95, z, 0.16, 0.07, 0.14, K.shingle, gh('prismX')); }
  for (let i = 0; i < 3; i++) F(1.1 + i * 0.17, 0.85, -6.95, 0.15, 0.08, 0.07, i ? K.navy : C.red, gh('round'));
  for (const [x, z] of [[0.9, -7.2], [2.1, -7.9], [1.4, -7.95]] as const) { F(x, 0.85, z, 0.03, 0.1, 0.03, K.walnut, gh('cyl')); F(x, 0.93, z, 0.12, 0.14, 0.12, K.leafLight, gh('cone')); }
  F(0.5, 0.84, -6.9, 0.2, 0.08, 0.14, K.steel, gh('round')); F(0.5, 0.92, -6.9, 0.05, 0.06, 0.05, C.red, gh('cyl')); // controller
  // The chair and what it faces.
  m.sofa(w, 1.3, K.coffee, K.taupe);
  F(0.5, 0, -3.6, 0.44, 0.5, 0.44, K.walnut, so('cyl')); mug(0.5, 0.5, -3.6, K.mustard); F(0.42, 0.5, -3.5, 0.16, 0.02, 0.05, K.ink, g);
  e(0, 0, 0.24, 1.5, 0.55, 0.46, K.walnut, so('round')); m.tv(e, 0, 0.62, 1.1, 0.7, 0x7f9a6a); e(0, 0.55, 0.3, 0.3, 0.07, 0.2, K.ink, gh('round'));
  e(-0.5, 0.08, 0.474, 0.4, 0.38, 0.008, K.oakDark, g); for (let i = 0; i < 8; i++) e(0.2 + i * 0.05, 0.1, 0.474, 0.04, 0.34, 0.008, BOOKS[(i * 3) % BOOKS.length]!, g);
  bookcase(at(MX - FACE, -2.65, 3), 0, 1.2, 2.0, K.walnut);
  // Walls: a dartboard, pennants, a fish that was this big.
  w(1.9, 1.5, 0.02, 0.5, 0.5, 0.03, K.ink, gh('sphere')); w(1.9, 1.58, 0.036, 0.34, 0.34, 0.01, C.red, gh('sphere')); w(1.9, 1.65, 0.044, 0.2, 0.2, 0.01, K.enamel, gh('sphere')); w(1.9, 1.71, 0.052, 0.08, 0.08, 0.01, C.red, gh('sphere'));
  art(w, -1.8, 1.4, 0.9, 0.4, K.walnut, K.walnut, [[0, 0.1, 0.6, 0.2, K.sofa, 'sphere'], [0.34, 0.12, 0.16, 0.16, K.sofa, 'cone'], [-0.2, 0.2, 0.04, 0.04, K.ink, 'sphere']]);
  for (const [u, c] of [[-0.5, K.mustard], [0, C.red], [0.5, K.navy]] as const) { w(u, 2.1, 0.02, 0.4, 0.3, 0.012, c, gh('cone')); }
  F(0.45, 0, -2.4, 0.5, 0.8, 0.5, K.enamel, so('round')); F(0.45, 0.8, -2.4, 0.2, 0.16, 0.2, K.leaf, gh('cyl')); F(0.706, 0.4, -2.4, 0.012, 0.3, 0.04, K.steel, g); // the small fridge
  ceilingLight(1.75, -4.4, 0.5);
}

/** The professor's room (upper, x 3.6..8.4, z -8.4..-1.9): Bram's. A camp cot, a bench of half-built things, notes pinned over notes. */
function bramRoom(k: Kit, m: Furn): void {
  const { F, at, art, chair, flask, mug, jar, bookcase, pile, scribble, screen, cable, r } = k;
  const n = at(6.55, N + FACE, 0), w = at(MX + FACE, -4.2, 1), e = at(E - FACE, -3.5, 3);
  F(6.0, 0.012, -4.6, 2.2, 0.03, 2.6, K.olive, gh('round'));
  // The cot along the west wall: canvas on a folding frame, one blanket, one pillow.
  F(4.2, 0.3, -6.6, 0.9, 0.1, 2.0, K.olive, so('round')); for (const z of [-7.4, -6.6, -5.8]) { F(4.2, 0, z, 0.9, 0.3, 0.05, C.metalDark, g); }
  F(4.2, 0.4, -6.2, 0.92, 0.06, 1.1, K.taupe, gh('round')); F(4.2, 0.4, -7.35, 0.5, 0.1, 0.3, K.linen, gh('round'));
  F(4.9, 0.012, -7.2, 0.2, 0.2, 0.2, K.leaf, gh('cyl')); F(5.05, 0.012, -6.8, 0.3, 0.07, 0.07, K.leaf, gh('cyl')); mug(4.9, 0, -6.3, K.enamel, false); // bottles, a cold cup
  // The bench under the window.
  n(0, 0.86, 0.36, 3.5, 0.08, 0.72, K.walnut); for (const u of [-1.6, 0, 1.6]) n(u, 0, 0.36, 0.1, 0.86, 0.66, C.metalDark);
  n(-0.8, 0.2, 0.36, 1.4, 0.05, 0.6, C.metalDark, g); n(-0.9, 0.25, 0.36, 0.5, 0.3, 0.4, C.red, gh('round')); n(0.8, 0, 0.4, 0.5, 0.4, 0.4, K.cork, g);
  screen(n, -1.2, 0.94, 0.16, 0.6, 0.42, C.portal); n(-1.2, 0.94, 0.5, 0.4, 0.02, 0.14, K.ink, g);
  // The half-built thing: a ring on a cradle, wired to a box of dials.
  n(0, 0.94, 0.36, 0.5, 0.06, 0.4, K.steel, g); n(0, 1.0, 0.36, 0.4, 0.4, 0.1, K.steel, gh('sphere')); n(0, 1.06, 0.36, 0.28, 0.28, 0.11, C.portal, lt('sphere')); n(0.5, 0.94, 0.3, 0.3, 0.2, 0.24, C.metalDark, gh('round'));
  for (const [du, c] of [[0.42, C.red], [0.5, K.hazard], [0.58, C.lime]] as const) n(du, 1.14, 0.3, 0.04, 0.04, 0.04, c, lt('sphere'));
  n(0.25, 0.945, 0.5, 0.3, 0.012, 0.012, C.red, g); n(0.3, 0.945, 0.2, 0.2, 0.012, 0.012, K.ink, g);
  flask(7.6, 0.94, -8.1, C.lime); flask(7.9, 0.94, -7.9, K.rose, 0.8); jar(7.3, 0.94, -8.15, C.portal); jar(8.1, 0.94, -8.15, K.lilac, 0.8, 0.4);
  mug(5.9, 0.94, -7.85); mug(6.9, 0.94, -7.8, K.rust, false); mug(5.2, 0.94, -8.1, K.navy);
  n(-0.5, 0.94, 0.55, 0.3, 0.012, 0.22, K.linen, g); scribble(n, -0.62, -0.38, 0.955, 0.5, K.ink, 0.02);
  for (let i = 0; i < 5; i++) n(1.0 + r.range(-0.2, 0.2), 0.94, 0.5 + r.range(-0.1, 0.1), 0.05, 0.03, 0.05, K.steel, gh('cyl'));
  chair(at(6.3, -7.3, 2), K.taupe, C.metalDark);
  // West wall: every idea he has had this month, pinned up and joined with string.
  art(w, 0.6, 1.0, 2.4, 1.3, K.cork, K.walnut);
  for (let i = 0; i < 12; i++) { const u = -0.45 + (i % 4) * 0.7 + r.range(-0.1, 0.1), y = 1.1 + Math.floor(i / 4) * 0.4 + r.range(-0.05, 0.05); w(u, y, 0.05, 0.3, 0.26, 0.008, [K.linen, K.chalk, 0xe8dca0, K.rose][i % 4]!, g); scribble(w, u - 0.11, u + 0.11, y + 0.14, 0.056, K.ink, 0.02); w(u, y + 0.23, 0.06, 0.03, 0.03, 0.01, C.red, gh('sphere')); }
  for (const [u, y, len] of [[0.2, 1.5, 1.1], [0.9, 1.9, 0.9], [0.4, 2.05, 1.5]] as const) w(u, y, 0.062, len, 0.012, 0.006, C.red, g);
  art(w, -1.1, 1.3, 0.7, 0.9, K.navy, K.ink, [[0, 0.1, 0.5, 0.5, K.slate, 'sphere'], [0.1, 0.3, 0.06, 0.06, K.enamel, 'sphere'], [-0.14, 0.5, 0.04, 0.04, K.enamel, 'sphere'], [0.18, 0.7, 0.05, 0.05, K.hazard, 'sphere'], [-0.2, 0.2, 0.04, 0.04, K.enamel, 'sphere']]);
  // East wall: shelves that gave up, a tank of something, boxes he never unpacked.
  bookcase(e, 0, 2.0, 2.3, K.oakDark);
  flask(8.2, 2.3, -3.2, K.mint, 0.8); jar(8.2, 2.3, -3.9, C.tangerine); F(8.2, 2.3, -2.8, 0.3, 0.2, 0.22, K.cork, g);
  F(7.85, 0, -2.2, 0.6, 1.5, 0.6, K.machine, so('cyl')); F(7.85, 1.5, -2.2, 0.5, 0.3, 0.5, K.steel, so('dome')); F(7.56, 0.5, -2.2, 0.012, 0.7, 0.26, C.portal, lit); F(7.85, 1.75, -2.2, 0.08, H - 1.75, 0.08, K.copper, gh('cyl'));
  m.crates(4.0, -2.35, 2); m.crates(4.64, -2.3, 1); pile(4.64, 0.5, -2.3, 4); pile(5.4, 0, -5.2, 8); pile(7.6, 0, -5.0, 5);
  cable([[7.55, -2.2], [6.9, -2.2], [6.9, -6.4], [6.55, -6.4], [6.55, -7.7]], K.ink); cable([[4.7, -5.4], [5.6, -5.4], [5.6, -7.7]], C.red, 0.014);
  m.heap(5.2, -3.4, K.linen, K.taupe); F(6.4, 0.012, -3.0, 0.07, 0.07, 0.3, K.leaf, gh('cyl')); F(6.8, 0.012, -5.6, 0.26, 0.03, 0.2, K.linen, g); scribble(at(6.8, -5.7, 0), -0.1, 0.1, 0.045, 0.1, K.ink, 0.02);
  F(6.0, H - 0.5, -5.0, 0.012, 0.5, 0.012, K.ink, g); F(6.0, H - 0.66, -5.0, 0.16, 0.18, 0.16, 0xffe9a8, lt('sphere')); // a bare bulb
}

/** Garage lab (x 8.6..18.4, z -5.9..5.9): the bench wall, the machine, the parts rack. The middle of the floor stays clear for whatever lands next. */
function garage({ F, at, art, flask, mug, jar, screen, scribble, cable }: Kit): void {
  const n = at(13.5, GN + FACE, 0), w = at(E + FACE, 0, 1), e = at(GE - FACE, 0, 3);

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
  n(-0.25, 2.54, 0.15, 4.9, 0.05, 0.3, K.walnut);
  ([C.lime, K.rose, C.portal, K.lilac, K.hazard, C.lime] as const).forEach((c, i) => jar(10.86 + i * 0.3, 2.59, -5.72, c, 0.9, 0.35 + (i % 3) * 0.2));
  n(-0.6, 2.59, 0.15, 0.36, 0.22, 0.24, K.cork, g); n(-0.15, 2.59, 0.15, 0.3, 0.3, 0.22, K.sofa, g);
  n(0.6, 2.59, 0.15, 0.38, 0.2, 0.16, K.rust, gh('round')); n(0.74, 2.79, 0.15, 0.012, 0.22, 0.012, K.steel, g); n(0.52, 2.66, 0.234, 0.1, 0.1, 0.006, K.linen, gh('sphere'));
  ([K.enamel, C.teal, C.tangerine] as const).forEach((c, i) => { n(1.2 + i * 0.22, 2.59, 0.15, 0.16, 0.18, 0.16, K.steel, gh('cyl')); n(1.2 + i * 0.22, 2.7, 0.15, 0.165, 0.05, 0.165, c, gh('cyl')); });
  n(1.95, 2.59, 0.15, 0.3, 0.2, 0.26, K.steel, gh('dome'));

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

  // Between the bench and the parts rack the back wall is left bare: the lift cabin (HOUSE_LIFT, built by bunker.ts) stands there.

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
  F(9.0, 1.9, 1.25, 0.5, 0.3, 0.44, K.cork); flask(9.2, 2.2, 1.3, K.rose, 0.8);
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

/** What the rebuild added to the garage: a stack of tyres in the corner by the door, a jack, more oil on the floor. */
function garageExtras({ F }: Kit): void {
  for (let i = 0; i < 3; i++) { F(17.9, i * 0.22, 5.3, 0.7, 0.22, 0.7, C.tyre, so('cyl')); F(17.9, i * 0.22 + 0.2, 5.3, 0.36, 0.025, 0.36, K.steel, gh('cyl')); }
  F(17.2, 0, 5.55, 0.22, 0.7, 0.7, C.tyre, so('round')); F(17.08, 0.2, 5.55, 0.02, 0.3, 0.3, K.steel, gh('sphere')); // one more, leaning on the wall
  F(11.0, 0.013, 4.2, 0.9, 0.01, 0.7, 0x77757c, gh('cyl')); F(14.6, 0.013, 1.6, 0.5, 0.01, 0.6, 0x7a7880, gh('cyl')); F(14.1, 0.014, 4.6, 0.3, 0.01, 0.26, 0x6c6a72, gh('cyl'));
  F(10.6, 0, 5.4, 0.34, 0.16, 0.6, C.red, gh('round')); F(10.6, 0.16, 5.6, 0.05, 0.3, 0.05, K.steel, gh('cyl')); // trolley jack
}

/** Porch, driveway, front garden and back garden. Clutter is flagged `detail`; nothing solid goes on the front lawn east of the path or on the drive, the gates stand there. */
function outside({ b, F, A, mug, plant }: Kit): void {
  const dt = { detail: true } as const, dg = { detail: true, ghost: true } as const;
  const dso = (shape: Shape): Partial<Block> => ({ detail: true, shape });
  const dgs = (shape: Shape, glow = false): Partial<Block> => ({ detail: true, ghost: true, shape, glow });
  const top = f + H + 0.2;
  // Porch: a bench under the living-room windows, plants in the dead ends, baskets, the paper nobody brought in.
  F(-6.0, 0, 6.02, 1.6, 0.44, 0.5, K.walnut, dso('round')); F(-6.0, 0.44, 5.74, 1.6, 0.5, 0.1, K.walnut, dso('round'));
  F(-6.0, 0.44, 6.04, 1.5, 0.06, 0.4, K.sofa, dgs('round')); F(-6.45, 0.5, 5.88, 0.36, 0.3, 0.14, K.mustard, dgs('round'));
  F(-4.8, 0, 5.97, 0.4, 0.45, 0.4, K.walnut, dso('cyl')); mug(-4.75, 0.45, 5.92, K.rust);
  plant(-8.02, 5.98, 0.8); plant(8.0, 5.98, 0.7, K.stone);
  for (const x of [-3.3, 0, 5.0]) { F(x, 2.4, 6.6, 0.4, 0.34, 0.4, K.leaf, dgs('sphere')); F(x, 2.74, 6.6, 0.02, H - 2.74, 0.02, K.ink, dg); for (const [dx, dz, c] of [[-0.14, 0.08, K.rose], [0.12, 0.1, K.mustard], [0, -0.16, K.rose]] as const) F(x + dx, 2.56, 6.6 + dz, 0.1, 0.1, 0.1, c, dgs('sphere')); }
  F(2.5, 0.005, 6.2, 1.3, 0.03, 0.7, K.rust, g); F(2.8, 0.035, 6.32, 0.36, 0.05, 0.26, K.linen, dgs('round')); F(2.8, 0.06, 6.32, 0.38, 0.02, 0.04, K.rust, dg); // doormat, paper
  F(3.6, 2, 5.68, 0.2, 0.3, 0.16, K.mustard, { shape: 'round', ghost: true, glow: true }); F(3.6, 2.3, 5.64, 0.26, 0.06, 0.1, K.ink, dg); // porch light
  F(1.45, 1.6, 5.63, 0.3, 0.2, 0.04, K.ink, g); // house number
  for (const [x, w] of [[-6, 2.4], [-2.2, 2.4], [5.4, 1.6]] as const) {
    F(x, 0.62, 5.69, w, 0.2, 0.16, K.walnut, dg); F(x, 0.78, 5.69, w - 0.1, 0.12, 0.14, K.leaf, dgs('round'));
    for (let u = -w / 2 + 0.2; u < w / 2 - 0.1; u += 0.3) F(x + u, 0.86, 5.71, 0.1, 0.1, 0.1, [0xb56a6a, K.mustard, K.enamel][Math.round(u * 10 + 30) % 3]!, dgs('sphere'));
  }
  // Garage front: the lamp over the door, a hoop on the gable, the hose.
  F(13.5, 2.75, GS + 0.16, 0.5, 0.18, 0.2, K.mustard, { shape: 'round', ghost: true, glow: true });
  for (const x of [9.25, 17.75]) { F(x, 1.9, GS + 0.14, 0.16, 0.3, 0.1, K.ink, dg); F(x, 1.94, GS + 0.16, 0.1, 0.2, 0.1, K.linen, { detail: true, ghost: true, glow: true }); }
  A(13.6, top + 0.12, 6.56, 1.2, 0.8, 0.06, K.enamel, g); A(13.6, top + 0.28, 6.6, 0.5, 0.36, 0.02, C.tangerine, g); A(13.6, top + 0.31, 6.612, 0.42, 0.3, 0.02, K.enamel, g);
  A(13.6, top + 0.22, 6.86, 0.46, 0.04, 0.46, C.tangerine, gh('cyl')); A(13.6, top + 0.225, 6.86, 0.38, 0.04, 0.38, K.ink, gh('cyl')); A(13.6, top + 0.22, 6.62, 0.08, 0.04, 0.1, C.tangerine, g);
  for (let i = 0; i < 5; i++) A(13.6 + Math.cos(i * 1.257) * 0.17, top - 0.08, 6.86 + Math.sin(i * 1.257) * 0.17, 0.015, 0.3, 0.015, K.enamel, g); // the net
  F(9.3, 0.5, GS + 0.17, 0.44, 0.44, 0.14, 0x5f7a5f, dgs('sphere')); F(9.3, 0.62, GS + 0.246, 0.2, 0.2, 0.012, K.ink, dgs('sphere')); A(9.55, 0, 6.3, 0.06, 0.06, 0.5, 0x5f7a5f, dg);
  // Driveway: concrete, joints, an oil stain, tyre marks, and hopscotch in three colours of chalk.
  A(13.5, 0, 9.65, 7.4, 0.06, 7.3, C.concrete, g);
  for (const z of [8.4, 10.8]) A(13.5, 0.06, z, 7.4, 0.004, 0.05, K.slab, g);
  A(15.2, 0.061, 9.2, 1.1, 0.004, 0.8, K.slab, gh('cyl'));
  for (const x of [12.7, 14.3]) A(x, 0.0605, 9.9, 0.24, 0.003, 6.4, 0x9b999d, g);
  ([[0], [-0.22, 0.22], [0], [-0.22, 0.22], [0]] as const).forEach((row, i) => {
    for (const dx of row) { A(10.9 + dx, 0.061, 6.6 + i * 0.44, 0.42, 0.003, 0.42, [K.rose, K.chalk, K.mint][i % 3]!, dg); A(10.9 + dx, 0.0625, 6.6 + i * 0.44, 0.34, 0.003, 0.34, C.concrete, dg); }
  });
  A(11.9, 0.061, 7.0, 0.5, 0.003, 0.5, K.hazard, dgs('cyl')); A(11.9, 0.0625, 7.0, 0.36, 0.003, 0.36, C.concrete, dgs('cyl')); // a chalk sun
  // Front path from the porch step to the street, clipped hedges under the porch rail, things left on the lawn.
  A(2.5, 0, 8.4, 1.6, 0.06, 1.8, C.sidewalk, g); A(1.45, 0, 9.75, 3.7, 0.06, 1.3, C.sidewalk, g); A(0.4, 0, 11.9, 1.6, 0.06, 3.0, C.sidewalk, g);
  for (const [x, z] of [[2.5, 8.0], [2.5, 8.9], [0.4, 11.0], [0.4, 12.0], [0.4, 13.0]] as const) A(x, 0.06, z, 1.6, 0.004, 0.04, K.slab, dg);
  for (const [x, w] of [[-3.8, 9.4], [6.2, 4.2]] as const) {
    A(x, 0, 7.55, w, 0.7, 0.6, C.hedge, dso('round'));
    for (let u = -w / 2 + 0.4; u < w / 2 - 0.2; u += 0.7) { const kk = Math.round(u * 7 + 60); A(x + u, 0.66, 7.55 + ((kk % 3) - 1) * 0.14, 0.12, 0.1, 0.12, [K.rose, K.enamel, K.mustard][kk % 3]!, dgs('sphere')); }
  }
  A(-3.2, 0, 9.6, 0.3, 0.3, 0.3, C.tangerine, dgs('sphere')); A(-5.5, 0, 9.2, 0.16, 0.2, 0.16, K.steel, dgs('cyl')); A(-5.5, 0.2, 9.2, 0.3, 0.04, 0.04, K.steel, dg); // a ball, the sprinkler
  A(-1.6, 0, 8.6, 0.5, 0.12, 0.5, 0x5f7a5f, dgs('cyl')); A(-1.6, 0.012, 9.0, 0.05, 0.05, 0.6, 0x5f7a5f, dg); // hose, coiled
  // Back garden: patio with a table under a parasol and the grill; a washing line and the vegetable bed along the back wall;
  // behind the kitchen and the garage the pool on its deck (pool()); the shed, the water butt and the bins down the east side.
  A(-2, 0, -10.6, 13, 0.06, 3.6, K.stone, g);
  for (let x = -7.5; x < 4.4; x += 1.2) A(x, 0.06, -10.6, 0.04, 0.004, 3.6, 0xb9b3a4, dg);
  for (const z of [-11.5, -10.3, -9.4]) A(-2, 0.06, z, 13, 0.004, 0.04, 0xb9b3a4, dg);
  A(-3.5, 0.68, -10.8, 1.3, 0.06, 1.3, K.enamel, dso('cyl')); A(-3.5, 0, -10.8, 0.12, 0.68, 0.12, K.steel, dgs('cyl')); A(-3.5, 0, -10.8, 0.5, 0.05, 0.5, K.steel, dgs('cyl'));
  A(-3.5, 0.74, -10.8, 0.05, 1.5, 0.05, K.walnut, dgs('cyl')); A(-3.5, 2.15, -10.8, 2.6, 0.5, 2.6, K.rust, dso('cone')); A(-3.5, 2.12, -10.8, 2.64, 0.05, 2.64, K.linen, dgs('cyl'));
  for (const [dx, dz] of [[-1.05, 0], [1.05, 0], [0, -1.05], [0, 1.05]] as const) {
    A(-3.5 + dx, 0, -10.8 + dz, 0.5, 0.44, 0.5, K.enamel, dso('round'));
    A(-3.5 + dx * 1.22, 0.44, -10.8 + dz * 1.22, dx ? 0.08 : 0.5, 0.46, dz ? 0.08 : 0.5, K.enamel, dso('round'));
  }
  A(-3.3, 0.74, -10.6, 0.1, 0.16, 0.1, K.leaf, dgs('cyl')); A(-3.75, 0.74, -10.95, 0.09, 0.1, 0.09, K.rust, dgs('cyl'));
  A(1.6, 0, -11.7, 0.8, 0.86, 0.55, K.ink, dso('round')); A(1.6, 0.86, -11.7, 0.8, 0.34, 0.55, K.shade, dso('dome')); A(1.6, 1.0, -11.42, 0.3, 0.04, 0.04, K.steel, dg); A(2.2, 0.6, -11.7, 0.4, 0.04, 0.5, K.walnut, dg);
  // The shed, by the east hedge, its door onto the lawn.
  A(16.9, 0, -11.3, 3.6, 2.3, 2.8, 0x8c7a62); b.push({ x: 16.9, y: 2.3 + 0.55, z: -11.3, w: 4.1, h: 1.1, d: 3.3, color: K.shingle, shape: 'prismZ' });
  for (let x = 15.3; x < 18.7; x += 0.4) A(x, 0, -9.892, 0.02, 2.3, 0.016, 0x75654f, dg);
  A(16.4, 0, -9.885, 1.0, 1.95, 0.03, K.door, g); A(16.78, 0.95, -9.86, 0.06, 0.06, 0.04, K.mustard, dg); A(18.0, 1.1, -9.885, 0.8, 0.7, 0.03, K.trim, g); A(18.0, 1.15, -9.875, 0.68, 0.6, 0.03, K.glass, g);
  A(15.3, 0, -13.2, 0.05, 1.6, 0.05, K.walnut, dgs('cyl')); A(15.3, 0, -13.2, 0.36, 0.05, 0.1, K.steel, dg); A(17.9, 0, -9.45, 0.7, 0.7, 0.7, C.rust, dso('cyl')); // a rake, the water butt
  // Washing line along the back wall behind the patio.
  for (const x of [-5.6, -0.6]) { A(x, 0, -13.4, 0.1, 2.0, 0.1, K.steel, dso('cyl')); A(x, 1.9, -13.4, 0.05, 0.05, 0.8, K.steel, dg); }
  A(-3.1, 1.92, -13.4, 5.0, 0.012, 0.012, K.linen, dg);
  ([[-4.9, K.rose, 0.5], [-4.2, K.linen, 0.6], [-3.4, K.navy, 0.44], [-2.6, K.mustard, 0.56], [-1.8, K.linen, 0.5]] as const).forEach(([x, c, h]) => A(x, 1.92 - h, -13.4, 0.4, h, 0.02, c, dg));
  // The vegetable bed, and the toy car that lives beside it.
  A(2.4, 0, -13.2, 2.6, 0.22, 0.9, 0x6b5442, dso('round'));
  for (let i = 0; i < 10; i++) A(1.4 + (i % 5) * 0.5, 0.2, -13.4 + Math.floor(i / 5) * 0.4, 0.24, 0.16 + (i % 3) * 0.06, 0.24, i % 3 ? K.leafLight : K.leaf, dgs(i % 2 ? 'sphere' : 'cone'));
  A(0.2, 0.14, -12.9, 0.8, 0.26, 0.45, C.red, dso('round'));
  for (const dx of [-0.26, 0.26]) for (const dz of [-0.25, 0.25]) A(0.2 + dx, 0, -12.9 + dz, 0.2, 0.2, 0.05, K.ink, dgs('sphere'));
  A(0.75, 0.3, -12.9, 0.4, 0.04, 0.04, K.ink, dg); A(0.2, 0.4, -12.9, 0.24, 0.24, 0.24, C.tangerine, dgs('sphere'));
  // Bins against the garage, the patch of lawn that will not grow back, stepping stones to the shed.
  A(17.3, 0, -6.62, 0.6, 1.0, 0.6, 0x4d6b5a, dso('round')); A(18.05, 0, -6.62, 0.6, 1.0, 0.6, K.slate, dso('round'));
  A(17.3, 1.0, -6.62, 0.66, 0.08, 0.66, 0x3f5a4a, dgs('round')); A(18.08, 1.0, -6.68, 0.66, 0.08, 0.66, 0x3f4e5e, dgs('round')); A(18.05, 1.0, -6.4, 0.3, 0.1, 0.2, K.enamel, dgs('round'));
  A(17.2, 0, -8.0, 1.6, 0.03, 1.4, 0x6b6a52, dgs('cyl')); A(17.25, 0.005, -7.95, 0.9, 0.03, 0.8, 0x4a4a40, dgs('cyl')); A(17.25, 0.01, -7.95, 0.3, 0.03, 0.26, 0x7d9a6a, dgs('cyl', true));
  for (const [x, z] of [[16.3, -8.9], [16.5, -9.55]] as const) A(x, 0, z, 0.7, 0.04, 0.5, C.sidewalk, dgs('round'));
  A(-7.2, 0, -12.4, 0.36, 2.2, 0.36, C.trunk, { shape: 'cyl' }); A(-7.2, 1.8, -12.4, 2.8, 2.4, 2.8, C.leaf, { shape: 'sphere' }); A(-6.6, 2.9, -12.0, 1.7, 1.6, 1.7, C.leafAlt, { shape: 'sphere' });
  // Flowers along the patio's edge and under the dining-room windows.
  for (let i = 0; i < 9; i++) { const x = -8.0 + i * 0.55; if (x > -6.8 && x < -4.2) continue; A(x, 0, -8.85, 0.36, 0.3, 0.3, K.leaf, dgs('sphere')); A(x + 0.06, 0.26, -8.88, 0.12, 0.12, 0.12, [K.rose, K.mustard, K.enamel, K.lilac][i % 4]!, dgs('sphere')); }
  pool(A, dso, dgs);
  void dt;
}

/** Round 2 additions to the rooms that had floor to spare: the kid's tent and bean bag, the parents' reading chair, the professor's crates and telescope, and more of the garage lab's kit. */
function fuller(k: Kit, k2: Kit, m2: Furn): void {
  const { F, flask, cable } = k, U2 = k2.F;
  // Kid's room: a tent with a lamp inside it, a bean bag by the window, toys on the way between.
  U2(2.3, 0, 4.2, 1.1, 1.35, 1.1, K.mustard, so('cone')); U2(2.3, 0, 3.66, 0.5, 0.75, 0.02, K.shade, gh('prismZ')); U2(2.3, 1.3, 4.2, 0.12, 0.2, 0.12, K.rust, gh('cone'));
  U2(2.3, 0.02, 3.4, 0.7, 0.02, 0.3, K.linen, g); U2(2.05, 0.04, 3.45, 0.16, 0.1, 0.12, C.lime, lt('round'));
  U2(-1.7, 0, 1.3, 0.85, 0.5, 0.85, K.rose, so('sphere')); U2(-1.7, 0.38, 1.3, 0.5, 0.1, 0.5, dim(K.rose), gh('sphere'));
  for (const [x, z, c] of [[0.2, 3.9, C.red], [0.45, 4.1, C.blue], [-0.1, 4.3, K.mustard], [1.0, 1.6, C.tangerine]] as const) U2(x, 0.02, z, 0.18, 0.18, 0.18, c, g);
  U2(0.8, 0.02, 4.6, 0.9, 0.012, 0.05, K.walnut, g); U2(0.8, 0.02, 4.9, 0.9, 0.012, 0.05, K.walnut, g); U2(0.38, 0.02, 4.75, 0.05, 0.012, 0.35, K.walnut, g); U2(1.22, 0.02, 4.75, 0.05, 0.012, 0.35, K.walnut, g); // a loop of toy track
  // Parents' room: a reading chair in the corner, a lamp, a basket of laundry.
  m2.sofa(k2.at(W + FACE, -6.6, 1), 1.0, K.olive); m2.floorLamp(-8.1, -7.45, K.mustard); m2.basket(-8.1, -5.4);
  // Professor's room: what came back from the last trip, still boxed, and a telescope at the east window.
  m2.crates(3.95, -3.2, 3); m2.crates(4.6, -3.0, 1);
  for (const [dx, dz] of [[-0.25, 0.2], [0.25, 0.2], [0, -0.28]] as const) U2(7.85 + dx, 0, -5.6 + dz, 0.04, 1.2, 0.04, K.ink, gh('cyl'));
  U2(7.95, 1.18, -5.6, 0.9, 0.18, 0.18, K.copper, gh('round')); U2(8.38, 1.18, -5.6, 0.04, 0.22, 0.22, K.glass, g);
  k2.F(5.9, H - 0.9, -5.2, 0.02, 0.8, 0.02, K.ink, g); k2.F(5.9, H - 1.1, -5.2, 0.34, 0.34, 0.34, C.tangerine, gh('sphere')); k2.F(6.3, H - 0.8, -5.2, 0.02, 0.6, 0.02, K.ink, g); k2.F(6.3, H - 0.9, -5.2, 0.18, 0.18, 0.18, C.teal, gh('sphere')); // planets on strings
  // Garage lab: a rolling tool chest, a scope on a cart, a spark tower humming in the corner, and a cable tray overhead.
  F(15.0, 0, -4.5, 0.6, 1.0, 0.45, C.red, so('round'));
  for (let i = 0; i < 4; i++) F(15.0, 0.18 + i * 0.2, -4.27, 0.5, 0.14, 0.008, dim(C.red, 0.8), g);
  F(15.0, 1.0, -4.5, 0.5, 0.06, 0.36, K.steel, g); F(14.9, 1.06, -4.5, 0.3, 0.04, 0.06, C.metalDark, g); // a spanner on top
  F(9.3, 0, -2.6, 0.5, 0.8, 0.6, K.steel); F(9.3, 0.8, -2.6, 0.44, 0.34, 0.4, K.ink, g); F(9.53, 0.86, -2.6, 0.01, 0.24, 0.32, C.lime, lt('box'));
  cable([[9.3, -2.3], [9.3, -1.6], [8.7, -1.6]], K.ink);
  F(17.9, 0, 2.4, 0.6, 0.3, 0.6, K.ink, so('cyl')); F(17.9, 0.3, 2.4, 0.26, 1.6, 0.26, K.copper, so('cyl'));
  for (let i = 0; i < 5; i++) F(17.9, 0.5 + i * 0.28, 2.4, 0.42 - i * 0.03, 0.05, 0.42 - i * 0.03, K.copper, gh('cyl'));
  F(17.9, 1.9, 2.4, 0.46, 0.46, 0.46, K.lilac, { shape: 'sphere', glow: true });
  cable([[17.9, 2.1], [17.9, 1.0], [18.3, 1.0]], C.metalDark);
  F(13.5, H - 0.32, -1.5, 9.4, 0.06, 0.34, C.metalDark, g);
  for (const x of [9.2, 12.3, 15.4, 18.0]) F(x, H - 0.26, -1.5, 0.03, 0.26, 0.03, C.metalDark, g);
  ([[9.8, C.red, 0.6], [10.4, K.ink, 0.9], [11.7, C.yellow, 0.5], [13.9, K.ink, 0.7], [14.6, C.blue, 0.45], [16.8, C.red, 0.8]] as const).forEach(([x, c, len]) => F(x, H - 0.32 - len, -1.4, 0.025, len, 0.025, c, g));
  flask(14.6, H - 0.32 - 0.45 - 0.2, -1.4, C.lime, 0.6);
}

/** Where the pool is: its basin (x0..x1, z0..z1, floor on the lawn), the deck round it at `deck` and the water at `water`. */
export const HOUSE_POOL = { x0: 7.0, x1: 14.0, z0: -12.8, z1: -9.6, deck: 1.0, water: 0.86 } as const;

/**
 * The pool behind the kitchen and the garage. The back garden is only five metres deep, so it is a raised pool: a timber
 * deck a metre up, steps onto it from the patio and down again by the shed, and a basin let into it whose floor is the
 * lawn. The water is a sheet you walk through (tagged `water`), so you wade in waist deep and climb out up the steps at
 * the shallow (east) end. A diving board at the deep end, a ladder, loungers, a parasol, and two lamps for after dark.
 */
function pool(A: Put, dso: (shape: Shape) => Partial<Block>, dgs: (shape: Shape, glow?: boolean) => Partial<Block>): void {
  const P = HOUSE_POOL, D = P.deck, cx = (P.x0 + P.x1) / 2, cz = (P.z0 + P.z1) / 2, pw = P.x1 - P.x0, pd = P.z1 - P.z0;
  const dg = { detail: true, ghost: true } as const, wet = { ghost: true, glow: true, detail: true, tag: 'water' } as const;
  const tile = 0x9fd3d6, tileDark = 0x3f7f96, timber = 0xa88a64, plank = 0x8a6e4e, water = 0x56bdd3, foam = 0xbfeef2;
  // The deck: five solid pieces round the basin, with the house's back wall and the garage's to the south.
  A(10.4, 0, -13.3, 9.2, D, 1.0, timber); A(6.4, 0, -10.71, 1.2, D, 4.18, timber); A(14.5, 0, cz, 1.0, D, pd, timber);
  A(7.81, 0, -9.11, 1.62, D, 0.98, timber); A(11.81, 0, -7.86, 6.38, D, 3.48, timber);
  for (const z of [-13.55, -13.05]) A(10.4, D, z, 9.2, 0.004, 0.03, plank, dg);
  for (let z = -9.35; z < -6.3; z += 0.5) A(11.81, D, z, 6.38, 0.004, 0.03, plank, dg);
  for (let x = 6.05; x < 7; x += 0.5) A(x, D, -10.71, 0.03, 0.004, 4.18, plank, dg);
  A(10.4, 0, -13.81, 9.2, 0.14, 0.02, plank, dg); A(5.79, 0, -11.2, 0.02, 0.14, 5.2, plank, dg); A(15.01, 0, -11.2, 0.02, 0.14, 3.2, plank, dg); // kick boards
  // Coping round the basin, tiles down its sides, a dark band at the waterline, the floor with its lane line.
  A(cx, D, P.z0 - 0.15, pw + 0.7, 0.04, 0.4, K.stone, dg); A(cx, D, P.z1 + 0.15, pw + 0.7, 0.04, 0.4, K.stone, dg);
  A(P.x0 - 0.15, D, cz, 0.4, 0.04, pd - 0.1, K.stone, dg); A(P.x1 + 0.15, D, cz, 0.4, 0.04, pd - 0.1, K.stone, dg);
  for (const [x, z, w, d] of [[cx, P.z0 + 0.01, pw, 0.02], [cx, P.z1 - 0.01, pw, 0.02], [P.x0 + 0.01, cz, 0.02, pd], [P.x1 - 0.01, cz, 0.02, pd]] as const) {
    A(x, 0.02, z, w, D - 0.04, d, tile, dg);
    A(x + (w < 0.1 ? Math.sign(cx - x) * 0.006 : 0), D - 0.2, z + (d < 0.1 ? Math.sign(cz - z) * 0.006 : 0), w, 0.1, d, tileDark, dg);
  }
  A(cx, 0, cz, pw, 0.02, pd, tile, dg); A(cx - 0.4, 0.02, cz, pw - 1.6, 0.004, 0.24, tileDark, dg);
  // Steps up out of the shallow end: tiled, under the water.
  for (let k = 1; k <= 3; k++) A(P.x1 - 0.16 - (3 - k) * 0.32, 0, cz, 0.32, k * 0.25, pd, tile, dso('box'));
  // The water: a walk-through sheet that lights up the garden after dark, with the light catching on it.
  A(cx, P.water - 0.03, cz, pw, 0.03, pd, water, wet);
  for (const [x, z, w] of [[8.2, -12.2, 1.2], [9.9, -10.1, 1.6], [11.6, -11.9, 0.9], [12.7, -10.4, 1.1], [10.6, -11.2, 0.7]] as const) A(x, P.water, z, w, 0.006, 0.06, foam, wet);
  A(11.6, P.water - 0.04, -10.7, 1.0, 0.13, 1.0, C.tangerine, { shape: 'cyl', ghost: true, detail: true, tag: 'water' }); A(11.6, P.water - 0.035, -10.7, 0.5, 0.14, 0.5, water, wet); // a ring, floating
  A(9.2, P.water - 0.1, -12.0, 0.36, 0.36, 0.36, K.enamel, dgs('sphere')); A(9.2, P.water - 0.08, -12.0, 0.37, 0.1, 0.37, C.red, dgs('sphere')); // a ball
  // Steps onto the deck from the patio, and down again on the shed side.
  for (let k = 1; k <= 3; k++) A(5.8 - 0.16 - (3 - k) * 0.32, 0, -10.4, 0.32, k * 0.25, 1.4, timber, dso('box'));
  for (let k = 1; k <= 3; k++) A(15.0 + 0.16 + (3 - k) * 0.32, 0, -7.9, 0.32, k * 0.25, 1.4, timber, dso('box'));
  // The ladder at the deep end, the diving board over it.
  for (const x of [7.75, 8.3]) { A(x, 0.3, P.z0 + 0.1, 0.05, D + 0.2 - 0.3, 0.05, K.steel, dgs('cyl')); A(x, D + 0.18, P.z0 - 0.05, 0.05, 0.05, 0.3, K.steel, dg); A(x, D, P.z0 - 0.2, 0.05, 0.22, 0.05, K.steel, dgs('cyl')); }
  for (const y of [0.4, 0.65]) A(8.03, y, P.z0 + 0.1, 0.55, 0.03, 0.07, K.steel, dg);
  A(6.3, D, -11.8, 0.6, 0.3, 0.6, K.enamel, dso('round')); A(7.3, D + 0.3, -11.8, 2.6, 0.07, 0.5, C.teal, dso('round'));
  A(7.6, D + 0.37, -11.8, 1.8, 0.004, 0.36, K.enamel, dg);
  // Two loungers with towels on them, a table between, a parasol.
  ([[9.9, K.rose], [11.3, K.mint]] as const).forEach(([x, towel]) => {
    A(x, D, -8.1, 0.7, 0.32, 1.8, K.enamel, dso('round')); A(x, D + 0.32, -7.3, 0.7, 0.42, 0.26, K.enamel, dso('round'));
    A(x, D + 0.32, -8.3, 0.6, 0.03, 1.2, towel, dgs('round')); A(x, D + 0.33, -8.3, 0.6, 0.03, 0.12, K.enamel, dg);
  });
  A(10.6, D, -7.3, 0.4, 0.45, 0.4, K.enamel, dso('cyl')); A(10.55, D + 0.45, -7.3, 0.08, 0.16, 0.08, C.tangerine, dgs('cyl')); A(10.7, D + 0.45, -7.22, 0.16, 0.03, 0.06, K.ink, dg);
  A(12.9, D, -7.6, 0.4, 0.08, 0.4, K.steel, dgs('cyl')); A(12.9, D, -7.6, 0.06, 2.15, 0.06, K.steel, dgs('cyl')); A(12.9, D + 2.0, -7.6, 2.4, 0.5, 2.4, K.mint, dgs('cone'));
  A(14.4, D, -6.5, 0.9, 0.7, 0.5, 0xb9bdc0, dso('round')); A(14.4, D + 0.14, -6.756, 0.44, 0.44, 0.012, K.ink, dgs('sphere')); // the cooling unit
  // Planters on the deck's far corners.
  for (const x of [6.3, 14.5]) { A(x, D, -13.35, 0.55, 0.5, 0.55, K.brick, dso('cyl')); A(x, D + 0.42, -13.35, 0.8, 0.8, 0.8, K.leaf, dso('sphere')); }
  // Lamps for after dark: their heads light the lawn the way street lamps do.
  for (const [x, z] of [[4.9, -13.3], [15.35, -9.3]] as const) { A(x, 0, z, 0.12, 3.3, 0.12, C.metalDark, dso('cyl')); A(x, 3.3, z, 0.36, 0.36, 0.36, C.lamp, { shape: 'sphere', ghost: true, glow: true, detail: true }); }
}

/**
 * The heroes' house: a two-storey family home (x -8.5..8.5, z -8.5..5.5) with an attached two-car garage lab (x 8.5..18.5).
 * Ground floor: living room and entry hall (with the stairs) at the front; dining room, back hall with a bathroom, and kitchen behind;
 * the kitchen opens into the garage and onto the back garden. Upper floor: a corridor and landing, four bedrooms (the teenager's,
 * the kid's, the parents', the professor's), a bathroom with a laundry nook, and the den. Ceilings are 3.2 m and doorways 2.4 m.
 * Furniture and fittings are flagged `inside` (drawn only from nearby) and collide wherever a body could otherwise stand in them.
 */
export function buildHouse(): Block[] {
  const b: Block[] = [];
  shell(b);
  const start = b.length;
  const k = kit(b), m = furniture(k);
  living(k, m); entry(k, m); dining(k, m); hall(k, m); washroom(k, m); kitchen(k, m); garage(k); garageExtras(k);
  const k2 = kit(b, U, 2024), m2 = furniture(k2);
  landing(k2, m2); teenRoom(k2, m2); kidRoom(k2, m2); parentsRoom(k2, m2); bathroom(k2, m2); den(k2, m2); bramRoom(k2, m2);
  fuller(k, k2, m2);
  for (let i = start; i < b.length; i++) b[i]!.inside = true;
  outside(k);
  return b;
}
