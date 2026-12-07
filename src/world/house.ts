import { box, onFloor, wall, type Block, type Gap } from './blocks';
import { C } from './palette';

/** Top of the house floor slab. */
export const HOUSE_FLOOR = 0.25;
/** Where the game starts: in the garage lab, facing the open door. */
export const SPAWN = { x: 13, y: HOUSE_FLOOR, z: 1 };

/** Muted house colours: sage siding, off-white trim, charcoal shingles, lived-in interiors. */
const K = {
  siding: 0xa9b8a6, trim: 0xece6d8, shingle: 0x57525f, brick: 0xa5644e, door: 0x8a4a40, glass: 0x9cc3cf, deck: 0x9a8468,
  plaster: 0xe4dccb, living: 0xd3c3a3, kitchen: 0xd9d2b4, tile: 0xbfd2cc, boy: 0x9fb3c4, doc: 0xb4a892, lab: 0xa8a49c,
  oak: 0xb48a5c, walnut: 0x6e4a33, lino: 0xd2cdbf, carpet: 0x9a9384, carpetBlue: 0x7f8c9c, slab: 0x8f8d94,
  sofa: 0x5d7c82, rust: 0x9c5a48, mustard: 0xc09a45, cabinet: 0x74887f, stone: 0xd8d2c4, steel: 0xb3b9bd, enamel: 0xf1eee6,
  navy: 0x4c6584, taupe: 0x7b6a5b, linen: 0xe9e2d2, ink: 0x2a2833, cork: 0xb98f5f, hazard: 0xd9b23c, leaf: 0x5f8f62, leafLight: 0x6fa070,
  mint: 0x86c7a0, rose: 0xd9879f, slate: 0x4d6072,
} as const;

/** Wall centre lines. House x W..E, z N..S; garage x E..GE, z N..GS. The street is on the +z side. */
const W = -8.5, E = 8.5, N = -6, S = 5.5, GE = 18.5, GS = 6;
/** Inner partitions: hallway z HN..HS, entry hall x LE..KW, bathroom x BATH..BW, back hall x BW..BE. */
const HN = -1.8, HS = 0, LE = -2, KW = 1, BATH = -3.5, BW = -0.5, BE = 1.5;

/**
 * Doc Hank's house: a single-storey family home (x -8.5..8.5) with an attached two-car garage lab (x 8.5..18.5).
 * Front: living room, entry hall, kitchen-diner. A hallway runs east-west behind them to the door into the garage.
 * Back: Leo's room, bathroom, back hall to the yard, Hank's room. Furniture hugs the walls; decoration is ghost.
 */
export function buildHouse(): Block[] {
  const b: Block[] = [];
  const f = HOUSE_FLOOR;
  const H = 3.1; // room height
  const T = 0.2; // wall thickness
  const top = f + H + 0.2; // roof base
  const g = { ghost: true } as const;
  const lit = { ghost: true, glow: true } as const;
  /** Block standing on the house floor, raised by `y`. */
  const F = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, extra: Partial<Block> = {}): Block => onFloor(x, f + y, z, w, h, d, color, extra);
  /** Ghost box lying in a wall plane: `mid`/`len` run along the wall, `thick` across it. */
  const flat = (axis: 'x' | 'z', at: number, mid: number, y: number, len: number, h: number, thick: number, color: number): Block =>
    axis === 'x' ? F(mid, y, at, len, h, thick, color, g) : F(at, y, mid, thick, h, len, color, g);
  const door = (from: number, width = 1.4): Gap => ({ from, to: from + width, top: 2.35 });
  const win = (from: number, width: number, bottom = 0.95, head = 2.3): Gap => ({ from, to: from + width, top: head, bottom });
  const arch: Gap = { from: 1.5, to: 4, top: 2.5 };

  /** Frames and glass for every gap; `leaf` hangs an open door on that side of each doorway. */
  const dress = (axis: 'x' | 'z', at: number, gaps: Gap[], leaf: 0 | 1 | -1 = 0, leafColor: number = K.trim): void => {
    for (const o of gaps) {
      const mid = (o.from + o.to) / 2, len = o.to - o.from, y0 = o.bottom ?? 0, h = o.top - y0;
      b.push(flat(axis, at, mid, o.top, len + 0.2, 0.09, T + 0.1, K.trim));
      for (const e of [o.from - 0.05, o.to + 0.05]) b.push(flat(axis, at, e, y0, 0.09, h, T + 0.1, K.trim));
      if (o.bottom) {
        b.push(flat(axis, at, mid, y0 - 0.07, len + 0.3, 0.07, T + 0.22, K.trim), flat(axis, at, mid, y0, len, h, 0.04, K.glass), flat(axis, at, mid, y0, 0.05, h, 0.09, K.trim));
        if (len > 1.5) b.push(flat(axis, at, mid, y0 + h / 2, len, 0.05, 0.09, K.trim));
      } else if (leaf && len < 2) {
        const far = at + leaf * (len / 2 + T / 2), knob = far + leaf * (len / 2 - 0.15), hinge = o.from + 0.03;
        b.push(axis === 'x' ? F(hinge, 0, far, 0.06, o.top, len, leafColor, g) : F(far, 0, hinge, len, o.top, 0.06, leafColor, g));
        b.push(axis === 'x' ? F(hinge, 1, knob, 0.16, 0.08, 0.08, K.mustard, g) : F(knob, 1, hinge, 0.08, 0.08, 0.16, K.mustard, g));
      }
    }
  };
  /** Thin coloured skin on one face of a wall, one colour per room, with the wall's gaps cut out. */
  const skin = (axis: 'x' | 'z', at: number, side: 1 | -1, gaps: Gap[], rooms: [number, number, number][]): void => {
    for (const [a, z, color] of rooms) {
      const cut = gaps.filter((o) => o.to > a && o.from < z).map((o) => ({ ...o, from: Math.max(o.from, a), to: Math.min(o.to, z) }));
      b.push(...wall(axis, at + side * (T / 2 + 0.012), a, z, f, H, 0.024, color, cut, g));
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
  /** Picture, poster or mirror hung on a wall face. */
  const picture = (axis: 'x' | 'z', face: number, mid: number, y: number, w: number, h: number, color: number, frame: number = K.walnut): void => {
    b.push(flat(axis, face, mid, y - 0.04, w + 0.08, h + 0.08, 0.03, frame), flat(axis, face, mid, y, w, h, 0.05, color));
  };
  /** Table: a thin solid top (so you walk around it) on ghost legs. */
  const table = (x: number, z: number, w: number, d: number, h: number, color: number, legs: number = color): void => {
    b.push(F(x, h - 0.07, z, w, 0.07, d, color, { shape: 'round' }));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.push(F(x + sx * (w / 2 - 0.1), 0, z + sz * (d / 2 - 0.1), 0.08, h - 0.07, 0.08, legs, { shape: 'cyl', ghost: true }));
  };
  /** Bed lying along x with its head towards `head`: solid mattress, ghost frame, headboard, cover and pillows. */
  const bed = (x: number, z: number, w: number, d: number, head: 1 | -1, cover: number): void => {
    b.push(F(x, 0, z, w + 0.06, 0.26, d + 0.06, K.walnut, g), F(x, 0.24, z, w, 0.3, d, K.linen, { shape: 'round' }));
    b.push(F(x - head * w * 0.14, 0.27, z, w * 0.74, 0.3, d + 0.04, cover, { shape: 'round', ghost: true }));
    b.push(F(x + head * (w / 2 + 0.03), 0, z, 0.08, 1.05, d + 0.1, K.walnut, { shape: 'round', ghost: true }));
    for (const off of d > 1.5 ? [-0.45, 0.45] : [0]) b.push(F(x + head * (w / 2 - 0.35), 0.52, z + off, 0.42, 0.14, 0.7, K.enamel, { shape: 'round', ghost: true }));
  };
  /** Flask of something that glows. */
  const flask = (x: number, y: number, z: number, color: number, s = 1): void => {
    b.push(F(x, y, z, 0.22 * s, 0.2 * s, 0.22 * s, color, { shape: 'sphere', ...lit }), F(x, y + 0.16 * s, z, 0.08 * s, 0.2 * s, 0.08 * s, K.glass, { shape: 'cyl', ghost: true }));
  };
  const plant = (x: number, z: number, solid = true): void => {
    b.push(F(x, 0, z, 0.45, 0.45, 0.45, K.brick, { shape: 'cyl', ghost: !solid }), F(x, 0.4, z, 0.95, 1.1, 0.95, K.leaf, { shape: 'sphere', ghost: true }), F(x + 0.2, 0.9, z - 0.1, 0.6, 0.8, 0.6, K.leafLight, { shape: 'sphere', ghost: true }));
  };
  const ceilingLight = (x: number, z: number, s = 0.6): void => {
    b.push(F(x, H - 0.16, z, s, 0.16, s, K.linen, { shape: 'cyl', ...lit }));
  };
  const floor = (x0: number, x1: number, z0: number, z1: number, color: number): void => {
    b.push(box((x0 + x1) / 2, f + 0.01, (z0 + z1) / 2, x1 - x0, 0.02, z1 - z0, color, g));
  };

  // --- Slabs, floors, ceilings ---------------------------------------------------
  b.push(box(0, f / 2, (N + S) / 2, E - W + T, f, S - N + T, C.concrete)); // house slab
  b.push(box((E + GE) / 2, f / 2, (N + GS) / 2, GE - E + T, f, GS - N + T, C.concrete)); // garage slab
  floor(W, LE, HS, S, K.oak); // living room
  floor(LE, KW, HN, S, K.oak); // entry hall
  floor(W, LE, HN, HS, K.oak); floor(KW, E, HN, HS, K.oak); // hallway
  floor(KW, E, HS, S, K.lino); // kitchen
  floor(W, BATH, N, HN, K.carpetBlue); // Leo
  floor(BATH, BW, N, HN, K.tile); // bathroom
  floor(BW, BE, N, HN, K.lino); // back hall
  floor(BE, E, N, HN, K.carpet); // Hank
  floor(E, GE, N, GS, K.slab); // garage
  for (let x = KW + 0.4; x < 7.5; x += 1.2) for (let z = HS + 0.4; z < 4.5; z += 1.2) b.push(box(x, f + 0.022, z, 0.6, 0.004, 0.6, K.stone, g), box(x + 0.6, f + 0.022, z + 0.6, 0.6, 0.004, 0.6, K.stone, g)); // checkered lino
  b.push(box(0, f + H + 0.1, 0.3, 17.8, 0.2, 13.4, K.trim)); // ceiling, soffit and porch ceiling in one
  b.push(box(13.9, f + H + 0.1, 0.05, 10, 0.2, 12.9, K.trim));

  // --- Roof: gable along x over the house, front-facing gable over the garage -----
  b.push({ x: 0, y: top + 1.3, z: 0.3, w: 17.8, h: 2.6, d: 13.4, color: K.shingle, shape: 'prismX' });
  b.push({ x: 0, y: top + 1.2, z: 0.3, w: 17.84, h: 2.4, d: 12.4, color: K.siding, shape: 'prismX', ghost: true }); // siding shows in the gable ends
  b.push({ x: 13.6, y: top + 1.15, z: 0.05, w: 10.6, h: 2.3, d: 12.9, color: K.shingle, shape: 'prismZ' });
  b.push({ x: 13.6, y: top + 1.05, z: 0.05, w: 9.7, h: 2.1, d: 12.94, color: K.siding, shape: 'prismZ', ghost: true });
  b.push(box(13.6, top + 0.75, 6.53, 1.0, 0.7, 0.05, K.trim, g), box(13.6, top + 0.75, 6.55, 0.8, 0.5, 0.05, K.ink, g)); // gable vent
  b.push(box(-8.78, (top + 3.3) / 2, 4.3, 0.44, top + 3.3, 1.1, K.brick)); // chimney stack up the west gable
  b.push(box(-8.78, top + 3.36, 4.3, 0.6, 0.12, 1.3, K.stone, g), box(-8.78, top + 3.55, 4.3, 0.34, 0.3, 0.34, K.ink, { shape: 'cyl', ghost: true }));
  // What the neighbours complain about: a vent stack and a dish on a mast, both on the garage roof.
  b.push(box(16.6, top + 1.3, -3, 0.7, 1.6, 0.7, C.metalDark, { shape: 'cyl', ghost: true }), box(16.6, top + 2.2, -3, 1.0, 0.25, 1.0, C.metal, { shape: 'dome', ghost: true }));
  b.push(box(10.6, top + 2.2, -3.6, 0.12, 3.6, 0.12, C.metal, { shape: 'cyl', ghost: true }), box(10.6, top + 3.3, -3.6, 1.3, 0.35, 1.3, K.steel, { shape: 'dome', ghost: true }), box(10.6, top + 4.1, -3.6, 0.3, 0.3, 0.3, C.lime, { shape: 'sphere', ...lit }));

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
  b.push(F(13.5, 2.72, 3.4, 6.9, 0.07, 4.8, K.trim, g)); // the garage door itself, run up under the ceiling
  for (let z = 1.4; z < 5.8; z += 0.8) b.push(F(13.5, 2.7, z, 6.9, 0.02, 0.05, K.steel, g));
  for (const x of [10.02, 16.98]) b.push(F(x, 2.62, 3.4, 0.07, 0.07, 5, C.metalDark, g), F(x, 0, 5.82, 0.07, 2.62, 0.07, C.metalDark, g));
  b.push(F(13.5, 2.79, 0.7, 0.3, 0.2, 0.5, C.metalDark, g)); // opener
  b.push(F(13.5, 2.75, GS + 0.16, 0.5, 0.18, 0.2, K.mustard, { shape: 'round', ...lit })); // light over the garage door

  // --- Inner walls ---------------------------------------------------------------
  inner('x', HS, W, LE); // TV wall
  inner('x', HS, KW, E); // kitchen counter wall
  inner('z', LE, HS, S, [arch]); // entry <-> living room
  inner('z', KW, HS, S, [arch]); // entry <-> kitchen
  inner('x', HN, W, BW, [door(-5.4), door(-2.7)], -1); // Leo's room, bathroom
  inner('x', HN, BE, E, [door(2.3)], -1); // Hank's room
  inner('z', BATH, N, HN);
  inner('z', BW, N, HN);
  inner('z', BE, N, HN);

  // --- Porch, paths, driveway ----------------------------------------------------
  b.push(box(0, f / 2, 6.3, 17.2, f, 1.4, K.deck)); // porch deck under the front eave
  for (let x = -8.2; x < 8.5; x += 0.6) b.push(box(x, f + 0.006, 6.3, 0.03, 0.012, 1.4, K.walnut, g));
  const posts = [-8.4, -5.2, -1.9, 0.9, 4.7, 8.4];
  for (const x of posts) b.push(F(x, 0, 6.8, 0.2, H, 0.2, K.trim, { shape: 'cyl' }), F(x, 0, 6.8, 0.3, 0.14, 0.3, K.trim, g), F(x, H - 0.14, 6.8, 0.3, 0.14, 0.3, K.trim, g));
  for (let i = 0; i < posts.length - 1; i++) {
    const a = posts[i]!, z = posts[i + 1]!;
    if (a === -1.9) continue; // the way up from the front path
    b.push(F((a + z) / 2, 0.82, 6.8, z - a, 0.08, 0.1, K.trim));
    for (let x = a + 0.3; x < z - 0.1; x += 0.3) b.push(F(x, 0.1, 6.8, 0.05, 0.72, 0.05, K.trim, g));
  }
  b.push(F(-8.4, 0.82, 6.2, 0.1, 0.08, 1.2, K.trim));
  for (let z = 5.8; z < 6.7; z += 0.3) b.push(F(-8.4, 0.1, z, 0.05, 0.72, 0.05, K.trim, g));
  b.push(F(-0.5, 0.005, 6.2, 1.3, 0.03, 0.7, K.rust, g)); // doormat: the lettering wore off years ago
  b.push(F(-1.6, 2, 5.68, 0.2, 0.3, 0.16, K.mustard, { shape: 'round', ...lit })); // porch light
  b.push(F(0.55, 1.6, 5.63, 0.3, 0.2, 0.04, K.ink, g)); // house number
  b.push(F(-7.3, 0, 6.05, 1.5, 0.42, 0.5, K.walnut, { shape: 'round' }), F(-7.3, 0.42, 5.75, 1.5, 0.5, 0.08, K.walnut, { shape: 'round', ghost: true })); // porch bench
  plant(6.9, 5.95, false);
  for (const [x, w] of [[-5.4, 3.2], [4, 2.2]] as const) b.push(F(x, 0.5, 5.72, w, 0.2, 0.22, K.walnut, g), F(x, 0.66, 5.72, w - 0.1, 0.18, 0.2, 0xb56a6a, { shape: 'round', ghost: true })); // window boxes
  b.push(box(-0.5, 0.03, 10.15, 1.6, 0.06, 6.3, C.sidewalk, g)); // front path
  b.push(box(13.5, 0.03, 9.65, 7.4, 0.06, 7.3, C.concrete, g)); // driveway
  for (const z of [8.4, 10.8]) b.push(box(13.5, 0.062, z, 7.4, 0.004, 0.05, K.slab, g)); // expansion joints
  b.push(box(15.2, 0.063, 9.2, 1.1, 0.004, 0.8, K.slab, { shape: 'cyl', ghost: true })); // oil stain
  b.push(box(0.5, 0.06, -6.55, 2.4, 0.12, 0.9, C.concrete)); // back stoop

  // --- Living room (x -8.4..-2.1, z 0.1..5.4): sofa facing the TV on the hall wall ---
  b.push(F(-5.2, 0.012, 2.1, 4.4, 0.02, 3.2, K.rust, g), F(-5.2, 0.014, 2.1, 4, 0.02, 2.8, 0xc9b79a, g)); // rug
  b.push(F(-5.2, 0, 0.4, 2.8, 0.5, 0.5, K.walnut, { shape: 'round' })); // TV bench
  b.push(F(-5.2, 0.62, 0.22, 2.3, 1.3, 0.08, K.ink, g), F(-5.2, 0.68, 0.27, 2.14, 1.18, 0.02, 0x6aa3a8, lit), F(-5.2, 0.5, 0.3, 0.6, 0.12, 0.25, K.ink, g)); // TV
  b.push(F(-6.2, 0.5, 0.45, 0.4, 0.1, 0.3, K.ink, g), F(-4.2, 0.5, 0.45, 0.25, 0.3, 0.2, K.mustard, g));
  b.push(F(-5.2, 0, 3.3, 3, 0.45, 1, K.sofa, { shape: 'round' }), F(-5.2, 0.3, 3.74, 3.3, 0.65, 0.3, K.sofa, { shape: 'round' })); // sofa seat and back
  for (const x of [-6.82, -3.58]) b.push(F(x, 0, 3.32, 0.32, 0.68, 1.1, K.sofa, { shape: 'round' }));
  for (const x of [-6.15, -5.2, -4.25]) b.push(F(x, 0.4, 3.2, 0.9, 0.16, 0.8, 0x6b8b91, { shape: 'round', ghost: true }));
  b.push(F(-6.3, 0.55, 3.45, 0.42, 0.4, 0.2, K.mustard, { shape: 'round', ghost: true }), F(-4.1, 0.55, 3.45, 0.42, 0.4, 0.2, K.rust, { shape: 'round', ghost: true }));
  b.push(F(-5.2, 0, 1.75, 1.5, 0.36, 0.7, K.walnut, { shape: 'round' })); // coffee table
  b.push(F(-5.6, 0.36, 1.7, 0.4, 0.03, 0.3, K.enamel, g), F(-4.8, 0.36, 1.8, 0.12, 0.12, 0.12, K.rust, { shape: 'cyl', ghost: true }), F(-5.15, 0.36, 1.9, 0.3, 0.04, 0.1, K.ink, g));
  b.push(F(-7.7, 0, 1.6, 0.95, 0.45, 0.95, K.mustard, { shape: 'round' }), F(-8.08, 0.3, 1.6, 0.28, 0.7, 0.95, K.mustard, { shape: 'round' })); // armchair
  b.push(F(-8.15, 0, 4.3, 0.45, 1.25, 1.7, K.brick)); // fireplace under the chimney
  b.push(F(-7.93, 0, 4.3, 0.04, 0.75, 0.9, K.ink, g), F(-7.9, 0.02, 4.3, 0.04, 0.25, 0.6, C.tangerine, { shape: 'dome', ...lit }), F(-8.1, 1.25, 4.3, 0.6, 0.08, 1.9, K.walnut, g));
  b.push(F(-8.1, 1.33, 3.8, 0.12, 0.3, 0.12, K.steel, { shape: 'cyl', ghost: true }), F(-8.1, 1.33, 4.7, 0.3, 0.22, 0.3, K.enamel, { shape: 'dome', ghost: true }));
  b.push(F(-2.34, 0, 0.75, 0.42, 2.1, 1.2, K.walnut)); // bookshelf
  for (let i = 0; i < 4; i++) b.push(F(-2.56, 0.25 + i * 0.45, 0.75, 0.04, 0.3, 1, [K.rust, K.navy, K.mustard, K.sofa][i]!, g));
  b.push(F(-2.6, 0, 5, 0.3, 0.04, 0.3, K.ink, { shape: 'cyl', ghost: true }), F(-2.6, 0, 5, 0.05, 1.6, 0.05, K.ink, { shape: 'cyl', ghost: true }), F(-2.6, 1.55, 5, 0.5, 0.4, 0.5, K.linen, { shape: 'cone', ...lit })); // floor lamp
  plant(-7.95, 0.55);
  picture('x', HS + 0.13, -7.2, 1.3, 0.7, 0.9, 0x8aa39a); picture('x', HS + 0.13, -3.3, 1.4, 0.5, 0.5, K.mustard);
  picture('z', LE - 0.13, 4.7, 1.3, 0.8, 0.6, 0x7d8fa6);
  ceilingLight(-5.2, 2.6, 0.8);

  // --- Entry hall (x -1.9..0.9, z 0..5.4) ------------------------------------------
  b.push(F(-0.5, 0.012, 4.6, 1.3, 0.02, 0.8, K.taupe, g), F(-0.5, 0.012, 1.6, 1.1, 0.02, 3, K.navy, g)); // mat, runner
  b.push(F(0.68, 0, 4.75, 0.36, 0.4, 1.1, K.walnut, { shape: 'round', ghost: true })); // shoe bench
  for (const z of [4.4, 4.7, 5]) b.push(F(0.84, 1.55, z, 0.1, 0.06, 0.06, K.ink, g));
  b.push(F(0.72, 0.9, 4.4, 0.24, 0.7, 0.3, K.taupe, { shape: 'round', ghost: true }), F(0.72, 1, 5, 0.22, 0.6, 0.28, K.navy, { shape: 'round', ghost: true })); // coats
  picture('z', LE + 0.13, 4.7, 1, 0.6, 1.1, K.glass, K.mustard); // mirror
  b.push(F(-1.72, 0, 5.15, 0.28, 0.55, 0.28, K.steel, { shape: 'cyl', ghost: true })); // umbrella stand
  ceilingLight(-0.5, 2.8);

  // --- Kitchen-diner (x 1.1..8.4, z 0.1..5.4): counters on two walls, island, table by the window ---
  b.push(F(5.9, 0, 0.42, 4.9, 0.9, 0.62, K.cabinet), F(5.9, 0.9, 0.44, 5, 0.05, 0.68, K.stone, g)); // back counter
  b.push(F(8.07, 0, 2, 0.62, 0.9, 2.5, K.cabinet), F(8.05, 0.9, 2, 0.68, 0.05, 2.56, K.stone, g)); // east counter
  for (let x = 3.9; x < 7.6; x += 0.8) b.push(F(x, 0.45, 0.74, 0.1, 0.03, 0.03, K.steel, g));
  b.push(F(5.9, 1.5, 0.28, 4.9, 0.75, 0.34, K.cabinet, g)); // wall cabinets
  b.push(F(4.6, 0.95, 0.42, 0.75, 0.02, 0.55, K.ink, g), F(4.6, 1.38, 0.32, 0.8, 0.12, 0.45, K.steel, g)); // hob and hood
  for (const x of [4.42, 4.78]) for (const z of [0.3, 0.56]) b.push(F(x, 0.97, z, 0.18, 0.01, 0.18, K.taupe, { shape: 'cyl', ghost: true }));
  b.push(F(6.7, 0.93, 0.44, 0.8, 0.03, 0.45, K.steel, g), F(6.7, 0.95, 0.2, 0.05, 0.28, 0.05, K.steel, { shape: 'cyl', ghost: true })); // sink and tap
  b.push(F(8.05, 0.95, 1.2, 0.3, 0.2, 0.36, K.steel, { shape: 'round', ghost: true }), F(8.05, 0.95, 2.6, 0.2, 0.26, 0.2, K.rust, { shape: 'cyl', ghost: true })); // toaster, kettle
  b.push(F(7.95, 0, 3.85, 0.8, 1.95, 0.9, K.enamel, { shape: 'round' })); // fridge
  b.push(F(7.53, 0.9, 3.55, 0.04, 0.7, 0.05, K.steel, g), F(7.53, 1.4, 4, 0.03, 0.25, 0.2, K.mustard, g), F(7.53, 1.1, 4.1, 0.03, 0.12, 0.12, K.rust, g));
  b.push(F(5.6, 0, 2.35, 1.7, 0.9, 0.85, K.walnut, { shape: 'round' }), F(5.6, 0.9, 2.35, 1.85, 0.06, 1, K.stone, { shape: 'round', ghost: true })); // island
  b.push(F(5.3, 0.96, 2.35, 0.45, 0.14, 0.45, K.cork, { shape: 'dome', ghost: true }), F(5.3, 1, 2.35, 0.16, 0.16, 0.16, K.mustard, { shape: 'sphere', ghost: true }), F(5.42, 1, 2.42, 0.15, 0.15, 0.15, K.rust, { shape: 'sphere', ghost: true }));
  flask(6.1, 0.96, 2.3, C.lime, 0.8); // Hank leaves one in every room
  for (const x of [5.1, 6.1]) b.push(F(x, 2.1, 2.35, 0.03, H - 2.1, 0.03, K.ink, { shape: 'cyl', ghost: true }), F(x, 1.9, 2.35, 0.34, 0.24, 0.34, K.mustard, { shape: 'dome', ...lit }));
  table(4, 4.4, 1.9, 0.95, 0.75, K.oak, K.walnut); // dining table, bench under the window, a chair at each end
  b.push(F(4, 0, 5.12, 1.9, 0.5, 0.45, K.walnut, { shape: 'round' }), F(4, 0.5, 5.12, 1.8, 0.08, 0.4, K.rust, { shape: 'round', ghost: true }));
  for (const side of [-1, 1]) {
    const x = 4 + side * 1.28;
    b.push(F(x, 0.4, 4.4, 0.44, 0.07, 0.44, K.walnut, { shape: 'round' }), F(x + side * 0.2, 0.47, 4.4, 0.05, 0.5, 0.44, K.walnut, { shape: 'round', ghost: true }));
    for (const sx of [-0.17, 0.17]) for (const sz of [-0.17, 0.17]) b.push(F(x + sx, 0, 4.4 + sz, 0.05, 0.4, 0.05, K.walnut, { shape: 'cyl', ghost: true }));
  }
  for (const x of [3.6, 4.4]) b.push(F(x, 0.75, 4.4, 0.3, 0.02, 0.3, K.enamel, { shape: 'cyl', ghost: true }));
  b.push(F(4, 0.75, 4.4, 0.14, 0.3, 0.14, K.leafLight, { shape: 'cyl', ghost: true }));
  b.push(F(3.1, 0, 0.42, 0.44, 0.6, 0.44, K.steel, { shape: 'cyl' })); // pedal bin
  picture('z', KW + 0.13, 0.8, 1.5, 0.5, 0.5, K.enamel, K.ink); // clock
  picture('z', KW + 0.13, 4.75, 1.2, 0.7, 0.9, K.linen, K.cork); // calendar nobody has turned since March
  ceilingLight(3.2, 2.6);

  // --- Hallway (z -1.7..-0.1): pictures and a runner, nothing to trip over -----------
  b.push(F(-4.8, 0.012, -0.9, 5.6, 0.02, 0.9, K.rust, g), F(4.8, 0.012, -0.9, 5.6, 0.02, 0.9, K.rust, g));
  for (const [x, c] of [[-6.6, 0x8aa39a], [-4.9, K.mustard], [-3.2, 0x7d8fa6], [3.4, K.rust], [5.2, 0x8aa39a], [7, K.linen]] as const) picture('x', HS - 0.13, x, 1.35, 0.5, 0.65, c);
  picture('x', HN + 0.13, 6.2, 1.2, 1.1, 0.8, K.slate, K.steel); // framed patent, rejected
  for (const x of [-5.5, -0.5, 5]) ceilingLight(x, -0.9, 0.5);

  // --- Leo's room (x -8.4..-3.6, z -5.9..-1.9) ---------------------------------------
  bed(-7.2, -5.15, 2.3, 1.25, -1, K.navy);
  table(-7.5, -2.25, 1.6, 0.6, 0.76, K.oak, K.steel); // desk
  b.push(F(-7.5, 0.82, -2.05, 0.75, 0.48, 0.06, K.ink, g), F(-7.5, 0.86, -2.09, 0.67, 0.4, 0.02, K.mint, lit), F(-7.5, 0.76, -2.4, 0.5, 0.03, 0.16, K.ink, g), F(-6.95, 0.76, -2.2, 0.12, 0.4, 0.12, K.rust, { shape: 'cyl', ghost: true }));
  b.push(F(-7.5, 0, -3, 0.44, 0.48, 0.44, K.rust, { shape: 'cyl' })); // desk stool
  b.push(F(-3.84, 0, -5.1, 0.42, 1.9, 1.4, K.oak)); // bookshelf
  for (let i = 0; i < 4; i++) b.push(F(-4.06, 0.2 + i * 0.42, -5.1, 0.04, 0.28, 1.2, [K.mustard, K.sofa, K.rust, K.navy][i]!, g));
  b.push(F(-5.1, 0, -5.3, 1, 0.6, 1, K.mustard, { shape: 'dome' })); // beanbag
  b.push(F(-6.2, 0.012, -3.6, 2.2, 0.02, 2.2, 0x66788c, { shape: 'cyl', ghost: true })); // round rug
  b.push(F(-8.2, 0, -3.4, 0.2, 0.1, 0.8, K.walnut, { shape: 'round', ghost: true }), F(-6.3, 0, -3.9, 0.6, 0.25, 0.5, K.taupe, { shape: 'dome', ghost: true })); // skateboard, laundry
  picture('x', N + 0.13, -4.75, 1.2, 0.8, 1, K.rust, K.ink); picture('x', HN - 0.13, -6.1, 1.5, 0.6, 0.5, K.mint, K.ink); // posters
  picture('z', BATH - 0.13, -2.9, 1.2, 0.8, 1, K.navy, K.ink);
  ceilingLight(-6, -3.9);

  // --- Bathroom (x -3.4..-0.6, z -5.9..-1.9) -----------------------------------------
  b.push(F(-2.45, 0, -5.45, 1.8, 0.55, 0.8, K.enamel, { shape: 'round' }), F(-2.45, 0.5, -5.45, 1.6, 0.06, 0.6, 0x9fc9cf, { shape: 'round', ghost: true })); // tub
  b.push(F(-3.3, 0.6, -5.45, 0.06, 0.2, 0.06, K.steel, { shape: 'cyl', ghost: true }), F(-2.45, 2.1, -5.02, 1.9, 0.04, 0.04, K.steel, g), F(-1.7, 0.6, -5.02, 0.4, 1.5, 0.08, 0xc7b98f, { shape: 'round', ghost: true })); // tap, rail, curtain
  b.push(F(-0.95, 0, -5.3, 0.45, 0.42, 0.6, K.enamel, { shape: 'round' }), F(-0.95, 0.2, -5.74, 0.5, 0.65, 0.24, K.enamel, { shape: 'round' })); // toilet
  b.push(F(-3.12, 0, -3.7, 0.5, 0.85, 1, K.cabinet), F(-3.12, 0.85, -3.7, 0.55, 0.05, 1.05, K.enamel, g), F(-3.1, 0.82, -3.7, 0.36, 0.1, 0.5, K.steel, { shape: 'round', ghost: true })); // vanity
  picture('z', BATH + 0.13, -3.7, 1.2, 0.8, 0.8, K.glass, K.steel); // mirror
  b.push(F(-0.68, 1.1, -3.4, 0.08, 0.6, 0.5, K.rust, { shape: 'round', ghost: true }), F(-2, 0.012, -4.6, 1, 0.03, 0.6, 0x7f9aa0, { shape: 'round', ghost: true })); // towel, mat
  b.push(F(-0.8, 0.5, -4.7, 0.14, 0.14, 0.14, K.linen, { shape: 'cyl', ghost: true }));
  ceilingLight(-2, -3.6, 0.5);

  // --- Back hall (x -0.4..1.4): coats, boots, the door to the yard ---------------------
  b.push(F(0.5, 0.012, -5.3, 1.2, 0.02, 0.7, K.taupe, g));
  for (const z of [-4.6, -4.2, -3.8]) b.push(F(1.36, 1.55, z, 0.08, 0.06, 0.06, K.ink, g));
  b.push(F(1.27, 0.85, -4.6, 0.22, 0.75, 0.32, K.mustard, { shape: 'round', ghost: true }), F(1.27, 0.95, -3.8, 0.22, 0.65, 0.3, K.sofa, { shape: 'round', ghost: true }));
  b.push(F(1.22, 0, -4.2, 0.3, 0.04, 1.1, K.ink, g), F(1.22, 0.04, -4.45, 0.22, 0.3, 0.26, K.taupe, { shape: 'round', ghost: true }), F(1.22, 0.04, -4, 0.22, 0.2, 0.26, K.walnut, { shape: 'round', ghost: true })); // boot tray
  ceilingLight(0.5, -4, 0.5);

  // --- Hank's room (x 1.6..8.4, z -5.9..-1.9) ----------------------------------------
  bed(7.1, -4, 2.4, 1.9, 1, K.taupe);
  for (const z of [-5.4, -2.6]) b.push(F(8.07, 0, z, 0.5, 0.5, 0.5, K.walnut, { shape: 'round' })); // nightstands
  b.push(F(8.07, 0.5, -5.4, 0.2, 0.3, 0.2, K.steel, { shape: 'cyl', ghost: true }), F(8.07, 0.75, -5.4, 0.36, 0.26, 0.36, K.linen, { shape: 'cone', ...lit }));
  flask(8.07, 0.5, -2.6, C.portal);
  b.push(F(3.6, 0, -5.6, 1.8, 0.85, 0.5, K.walnut, { shape: 'round' })); // dresser
  for (const y of [0.15, 0.42, 0.68]) b.push(F(3.6, y, -5.34, 1.5, 0.02, 0.02, K.ink, g));
  b.push(F(3.2, 0.85, -5.6, 0.3, 0.36, 0.06, K.cork, g), F(4, 0.85, -5.6, 0.16, 0.22, 0.16, K.steel, { shape: 'cyl', ghost: true }));
  b.push(F(1.95, 0, -4.9, 0.6, 2.1, 1.6, K.walnut), F(2.26, 0.05, -4.9, 0.02, 2, 0.03, K.ink, g)); // wardrobe
  b.push(F(5, 0, -2.25, 0.7, 0.5, 0.6, K.cork), F(5, 0.5, -2.25, 0.5, 0.2, 0.4, K.steel, { shape: 'dome', ghost: true })); // box of parts that never made it back to the lab
  b.push(F(4.6, 0.012, -3.8, 2.4, 0.02, 1.8, 0x7f6f5f, g));
  picture('x', N + 0.13, 6.9, 1.4, 0.9, 0.6, K.slate, K.steel); // blueprint
  picture('x', HN - 0.13, 6.9, 1.3, 0.7, 0.9, K.linen);
  ceilingLight(4.6, -3.9);

  // --- Garage lab (x 8.6..18.4, z -5.9..5.9): everything against the walls, the floor stays clear ---
  b.push(F(13, 0.86, -5.42, 5.6, 0.1, 0.9, K.walnut)); // workbench top (solid), frame and shelf under it
  for (const x of [10.35, 12.2, 13.8, 15.65]) for (const z of [-5.8, -5.05]) b.push(F(x, 0, z, 0.1, 0.86, 0.1, C.metalDark, g));
  b.push(F(13, 0.25, -5.42, 5.4, 0.05, 0.8, C.metalDark, g), F(11.2, 0.3, -5.45, 0.9, 0.4, 0.6, C.red, { shape: 'round', ghost: true }), F(14.6, 0.3, -5.45, 0.5, 0.45, 0.5, K.steel, { shape: 'cyl', ghost: true }));
  b.push(F(13, 1.25, -5.86, 5, 1.2, 0.04, K.cork, g)); // pegboard and what hangs on it
  for (let i = 0; i < 9; i++) b.push(F(10.9 + i * 0.52, 1.5 + (i % 3) * 0.25, -5.82, 0.08 + (i % 2) * 0.16, 0.5 - (i % 3) * 0.1, 0.04, [K.steel, C.red, K.ink, K.hazard][i % 4]!, g));
  b.push(F(12.9, 0.96, -5.6, 0.95, 0.62, 0.08, K.ink, g), F(12.9, 1, -5.55, 0.85, 0.52, 0.02, C.portal, lit), F(13.85, 0.96, -5.6, 0.6, 0.45, 0.08, K.ink, g), F(13.85, 1, -5.55, 0.5, 0.35, 0.02, K.mint, lit)); // monitors
  b.push(F(12.9, 0.96, -5.2, 0.6, 0.03, 0.2, K.ink, g), F(11.7, 0.96, -5.3, 0.3, 0.22, 0.4, C.metalDark, { shape: 'round', ghost: true }), F(15.3, 0.96, -5.25, 0.14, 0.14, 0.14, K.enamel, { shape: 'cyl', ghost: true })); // keyboard, vise, cold coffee
  [C.lime, C.portal, K.rose, C.lime].forEach((c, i) => flask(10.45 + i * 0.3, 0.96, -5.6 + (i % 2) * 0.3, c, 1 + (i % 2) * 0.4));
  flask(14.75, 0.96, -5.55, K.rose, 1.5);
  b.push(F(12.3, 0, -4.5, 0.4, 0.6, 0.4, K.steel, { shape: 'cyl' })); // stool
  b.push(F(18.05, 0, -4.5, 0.6, 2.2, 2.4, C.metalDark)); // tool shelves and their bins
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) b.push(F(17.72, 0.3 + i * 0.55, -5.4 + j * 0.6, 0.06, 0.3, 0.45, [K.hazard, K.steel, C.red, K.sofa][(i + j * 3) % 4]!, g));
  // The half-built machine: a pad, two pylons of different heights, a core that hums, a panel still off.
  b.push(F(17.6, 0, -1.2, 1.5, 0.5, 1.5, C.metalDark, { shape: 'cyl' }), F(17.6, 0.5, -1.2, 1.2, 0.5, 1.2, K.steel, { shape: 'dome' }));
  b.push(F(17.6, 0.75, -1.2, 0.5, 0.5, 0.5, C.portal, { shape: 'sphere', ...lit }));
  b.push(F(17.6, 0.5, -1.85, 0.16, 1.9, 0.16, K.steel, { shape: 'cyl', ghost: true }), F(17.6, 0.5, -0.55, 0.16, 1.1, 0.16, K.steel, { shape: 'cyl', ghost: true }), F(17.6, 2.4, -1.85, 0.3, 0.3, 0.3, C.lime, { shape: 'sphere', ...lit }));
  b.push(F(16.7, 0, -0.3, 0.06, 0.9, 0.7, K.steel, g), F(16.6, 0, -2.2, 0.5, 0.25, 0.3, C.red, { shape: 'round', ghost: true })); // loose panel, toolbox
  for (let i = 0; i < 8; i++) b.push(F(16.45, 0.012, -2.25 + i * 0.3, 0.12, 0.01, 0.3, i % 2 ? K.ink : K.hazard, g)); // hazard tape
  b.push(F(18, 0.02, -2.4, 0.06, 0.04, 1.2, K.ink, g), F(18.2, 0.02, -2.6, 0.06, 0.04, 1.4, C.red, g), F(18.36, 0, -3.1, 0.06, 1.2, 0.06, K.ink, g)); // cables to the wall
  b.push(F(17.8, 0, 1.6, 1, 1, 1, K.cork, { breakable: true }), F(17.85, 1, 1.55, 0.7, 0.7, 0.7, K.cork, { breakable: true })); // crates
  b.push(F(17.9, 0, 5.3, 0.6, 0.95, 0.6, 0x5f7a5f, { shape: 'cyl' }), F(17.9, 0.95, 5.3, 0.66, 0.08, 0.66, K.ink, { shape: 'cyl', ghost: true })); // bin
  // West wall: fabricator, water heater, (door from the hallway), chest freezer, mission board.
  b.push(F(9.15, 0, -5, 1, 2.1, 1.5, 0x5f8a86, { shape: 'round' }), F(9.67, 1, -5, 0.03, 0.6, 0.8, C.portal, lit), F(9.67, 0.5, -5, 0.04, 0.3, 0.9, K.ink, g), F(9.15, 2.1, -5.3, 0.25, H - 2.1, 0.25, K.steel, { shape: 'cyl', ghost: true }));
  b.push(F(9.1, 0, -3.3, 0.7, 1.7, 0.7, K.enamel, { shape: 'cyl' }), F(9.1, 1.7, -3.3, 0.12, H - 1.7, 0.12, K.steel, { shape: 'cyl', ghost: true }));
  b.push(F(8.64, 1.45, 0.05, 0.05, 0.4, 0.3, K.enamel, g), F(8.67, 1.6, 0.05, 0.02, 0.06, 0.06, C.red, lit)); // fuse box by the house door
  b.push(F(9.05, 0, 1.2, 0.8, 0.9, 1.5, K.enamel, { shape: 'round' }), F(9.47, 0.6, 1.2, 0.02, 0.2, 0.3, K.hazard, g)); // chest freezer with a warning label; do not ask
  b.push(F(9.1, 0, 3.6, 0.8, 1.2, 0.8, C.metalDark, { shape: 'cyl', tag: 'missions' })); // mission board on its plinth
  b.push(F(9.1, 1.2, 3.6, 0.14, 1.1, 1.7, K.cork, { tag: 'missions' }), F(9.19, 1.3, 3.6, 0.02, 0.9, 1.5, C.yellow, lit));
  for (const [z, y, c] of [[3.1, 1.9, K.enamel], [3.6, 1.6, K.rose], [4.05, 1.85, K.enamel], [3.4, 1.45, C.portal]] as const) b.push(F(9.21, y, z, 0.02, 0.26, 0.2, c, g));
  b.push(F(8.9, 0.3, 5.3, 0.1, 1.5, 0.1, K.walnut, { shape: 'cyl', ghost: true }), F(9.2, 0.3, 5.6, 0.1, 1.3, 0.1, K.walnut, { shape: 'cyl', ghost: true }), F(9.2, 1.55, 5.6, 0.4, 0.3, 0.08, K.steel, g)); // broom, shovel
  // Floor paint, stains, lights.
  b.push(F(13.5, 0.012, 2.5, 0.08, 0.01, 6.4, K.enamel, g), F(11.6, 0.013, 2.2, 1.2, 0.01, 0.9, 0x77757c, { shape: 'cyl', ghost: true }), F(15.4, 0.013, -2.5, 0.8, 0.01, 0.6, 0x7d9a6a, { shape: 'cyl', ...lit }));
  for (const x of [11.3, 15.7]) b.push(F(x, H - 0.1, -1.6, 0.3, 0.1, 3.6, K.enamel, lit));
  b.push(F(13.5, H - 0.1, -4.6, 3, 0.1, 0.25, K.enamel, lit));
  return b;
}
