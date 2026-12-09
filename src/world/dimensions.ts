import { Rng } from '../core/rng';
import { box, onFloor, wall, type Block, type Shape } from './blocks';
import { C } from './palette';

export interface Dimension {
  name: string;
  /** Centre of the island in world space; islands sit far outside the town. */
  x: number; z: number;
  half: number;
  groundColor: number;
  sky: number;
  /** Multiplier on gravity while you are here. */
  gravity: number;
  arrive: { x: number; y: number; z: number };
}

export const DIMENSIONS: Dimension[] = [
  { name: 'Candy Wasteland', x: 1000, z: 0, half: 90, groundColor: 0xe6c3bd, sky: 0xd9a48c, gravity: 1, arrive: { x: 1000, y: 0, z: 60 } },
  { name: 'Topsy-Turvy Mall', x: 2000, z: 0, half: 70, groundColor: 0x4a4458, sky: 0x17141f, gravity: 1, arrive: { x: 2000, y: 0.3, z: 50 } },
  { name: 'Low-Gravity Moon', x: 3000, z: 0, half: 100, groundColor: 0xb4b6c2, sky: 0x05060f, gravity: 0.28, arrive: { x: 3000, y: 0, z: 60 } },
  { name: 'Cat World', x: 4000, z: 0, half: 90, groundColor: 0xefd3dc, sky: 0xbfe0ef, gravity: 1, arrive: { x: 4000, y: 0, z: 60 } },
];

/** In Cat World: the mat by the arrival point where the small rideable cats wait (world x, z and how far round it is kept clear). */
export const CAT_MAT = { x: 3986, z: 54, r: 5 } as const;

/** Flat, slightly greyed colours of the pocket dimensions. */
const K = {
  cream: 0xefe3cf, bone: 0xe6dfd2, licorice: 0x2b2530, cherry: 0xb5484f, rasp: 0xc76a8e, mint: 0x86b8a4, lemon: 0xd9c36a, grape: 0x7a5c9c, orange: 0xd98a52, sky: 0x7f9fc4,
  syrup: 0xd9902e, caramel: 0x9c6233, cocoa: 0x5d4034, brick: 0xa86a5c, wafer: 0xd9b98a,
  tile: 0xb7b2a6, tileDark: 0x8f8a84, terracotta: 0xa0766a, mauve: 0x6f6485, ceiling: 0x35313f, stone: 0x9c978f, wood: 0x8a6a4c, steel: 0x8a93a1, steelDark: 0x4d5462,
  glass: 0x8fb1b5, murk: 0x4f8f86, dead: 0x3d3948, mannequin: 0xd9cdbf, deadLeaf: 0x7a6a45, lamp: 0xe9e2c4,
  neonPink: 0xff5fa2, neonCyan: 0x5fe0e0, neonAmber: 0xffb347, neonLime: 0xb6f25c,
  rock: 0x9d9fab, rockDark: 0x6c6e7c, rockPale: 0xc4c5cf, foil: 0xb89b4a, panel: 0x2f3f66, hull: 0xd8d6cf, warm: 0xffd58a, beacon: 0xff5a4a, sprout: 0x9db8a0, isotope: 0x9fd67a,
} as const;

type Put = (x: number, y0: number, z: number, w: number, h: number, d: number, color: number, extra?: Partial<Block>) => void;
type Spot = readonly [x: number, z: number, r: number];

const so = (shape: Shape): Partial<Block> => ({ shape });
/**
 * Dressing that does not need to collide. The collider rule is applied where the block is placed (see putter): anything
 * asked for as a ghost that is over 0.4 m in two dimensions and stands more than 0.3 m tall is made solid anyway, so a
 * thing that looks solid never lets you through. Only flat decals and thin or tiny trim stay ghosts.
 */
const gh = (shape: Shape = 'box', glow = false): Partial<Block> => ({ shape, ghost: true, glow });
/** Never collides, whatever its size: light, smoke, liquid, the hide of a mound whose solid core is built inside it, scenery beyond the edge. */
const AIR = new WeakSet<object>();
const air = (shape: Shape = 'box', glow = false): Partial<Block> => { const e = { shape, ghost: true, glow }; AIR.add(e); return e; };
const ramp = (v: number, from: number, len: number): number => Math.min(1, Math.max(0, (v - from) / len));

/** Places blocks by base centre, in coordinates local to a dimension's centre. */
function putter(b: Block[], d: Dimension): Put {
  return (x, y0, z, w, h, dd, color, extra) => {
    let e = extra;
    if (e?.ghost && !AIR.has(e) && h > 0.3 && (w > 0.4 ? 1 : 0) + (h > 0.4 ? 1 : 0) + (dd > 0.4 ? 1 : 0) >= 2) e = { ...e, ghost: false };
    if (Math.max(w, h, dd) <= 1.2 && e?.detail === undefined) e = { ...e, detail: true }; // small clutter: drawn near, skipped far away
    b.push(onFloor(d.x + x, y0, d.z + z, w, h, dd, color, e));
  };
}

/**
 * A dome you cannot walk into. Collision is boxes, and one box round a dome is a wall of air at its corners, so the
 * smooth hide is a ghost and the solid is a stack of discs just inside it, close enough that nobody gets under the skin.
 */
function mound(put: Put, x: number, y0: number, z: number, w: number, h: number, d: number, color: number): void {
  put(x, y0, z, w, h, d, color, air('dome'));
  const n = Math.max(3, Math.ceil(w / (0.08 * w + 0.4)) + 1);
  let t0 = 0;
  for (let k = 0; k < n; k++) {
    const r = 1 - (k + 0.5) / n, t1 = Math.sqrt(1 - r * r);
    put(x, y0 + t0 * h, z, w * r, (t1 - t0) * h, d * r, color, so('cyl'));
    t0 = t1;
  }
}

/** The same, turned to face (fx, fz): x runs along the front, z is the distance out from it. */
function facing(put: Put, cx: number, cz: number, fx: number, fz: number): Put {
  return (u, y0, v, wu, h, wv, color, extra) => (fz ? put(cx + u, y0, cz + v * fz, wu, h, wv, color, extra) : put(cx + v * fx, y0, cz + u, wv, h, wu, color, extra));
}

/** Calls fn at up to n random spots that stay r clear of every kept circle, and keeps those too. */
function scatter(rng: Rng, n: number, span: number, keep: Spot[], r: number, fn: (x: number, z: number, i: number) => void, bad?: (x: number, z: number) => boolean): void {
  for (let i = 0; i < n; i++) {
    const x = rng.range(-span, span), z = rng.range(-span, span);
    if (bad?.(x, z) || keep.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr + r)) continue;
    keep.push([x, z, r]);
    fn(x, z, i);
  }
}

/** A row of sign letters, some of them burnt out. */
function neon(rng: Rng, at: Put, n: number, pitch: number, y0: number, v: number, w: number, h: number, color: number, live = 0.65): void {
  for (let k = 0; k < n; k++) {
    const lit = rng.next() < live;
    at((k - (n - 1) / 2) * pitch, y0, v, w, h, 0.2, lit ? color : K.dead, gh('box', lit));
  }
}

/** Where the syrup river runs (local x for a local z). */
const syrupX = (z: number): number => -30 + 9 * Math.sin(z / 24);

/** Sugar dunes, pressed flat around the river, the arrival point and the big landmarks. */
function candyGround(x: number, z: number): number {
  const calm = Math.min(
    ramp(Math.abs(x - syrupX(z)), 9, 12), ramp(Math.hypot(x, z - 60), 13, 14), ramp(Math.hypot(x - 48, z + 46), 26, 12),
    ramp(Math.hypot(x - 20, z + 10), 16, 10), ramp(Math.hypot(x + 62, z - 30), 14, 8), x < 36 ? ramp(Math.abs(z + 40), 8, 8) : 1,
    ramp(Math.hypot(x - 28, z - 58), 13, 8), ramp(Math.hypot(x + 48, z - 60), 10, 8), ramp(Math.hypot(x + 74, z + 34), 9, 8),
  );
  return 1.6 * calm * (0.5 + 0.5 * Math.sin(x * 0.09 + Math.sin(z * 0.06) * 2.2));
}

/** Moon craters as local [x, z, radius]: a smooth bowl with a low raised rim. */
const CRATERS: readonly Spot[] = [[-40, -30, 22], [35, 20, 28], [-14, 46, 14], [50, -55, 18], [70, 72, 13], [-78, -70, 12], [-86, 14, 9]];

export function dimensionAt(x: number, z: number): Dimension | null {
  for (const d of DIMENSIONS) if (Math.abs(x - d.x) <= d.half && Math.abs(z - d.z) <= d.half) return d;
  return null;
}

/** Height of the ground inside a dimension, or a deep void outside every island. */
export function dimensionGround(x: number, z: number): number {
  const d = dimensionAt(x, z);
  if (!d) return -400;
  if (d === DIMENSIONS[0]) return candyGround(x - d.x, z - d.z);
  if (d === DIMENSIONS[2]) {
    let y = 0;
    for (const [cx, cz, r] of CRATERS) {
      const dd = Math.hypot(x - d.x - cx, z - d.z - cz);
      if (dd < r) y -= 3 * (0.5 + 0.5 * Math.cos((dd / r) * Math.PI));
      else if (dd < r * 1.3) y += 0.7 * Math.sin(((dd - r) / (r * 0.3)) * Math.PI);
    }
    return y;
  }
  return 0;
}

/** Candy Wasteland: a sugar desert going bad. Melted lollipop mesas, a syrup river, a gumball factory that fell in. */
function buildCandy(b: Block[], rng: Rng): void {
  const c = DIMENSIONS[0]!, put = putter(b, c), gy = candyGround;
  const sweets = [K.rasp, K.mint, K.lemon, K.grape, K.orange, K.sky];
  const keep: Spot[] = [[0, 60, 13], [-6, 66, 5], [20, -10, 17], [48, -46, 26], [-62, 30, 14], [64, 19, 17], [0, -58, 11], [10, 44, 5]];
  const wet = (x: number, z: number): boolean => Math.abs(x - syrupX(z)) < 11 || (x < 36 && Math.abs(z + 40) < 8);

  // The syrup river, and the leak from the factory that feeds it.
  for (let z = -88; z <= 88; z += 4) {
    const x = syrupX(z), w = 9 + 2 * Math.sin(z * 0.3);
    put(x, 0, z, w + 2.6, 0.05, 7.6, K.caramel, gh('cyl'));
    put(x, 0, z, w, 0.12, 7, K.syrup, gh('cyl', true));
  }
  for (let x = -26; x <= 30; x += 4) {
    const z = -40 + 2.5 * Math.sin(x / 7);
    put(x, 0, z, 7.6, 0.05, 6.4, K.caramel, gh('cyl'));
    put(x, 0, z, 7, 0.12, 4.6, K.syrup, gh('cyl', true));
  }

  // Licorice bridges: a humped deck you can walk, laced rails.
  for (const z of [-66, -22, 22, 66]) {
    for (let k = -3; k <= 3; k++) {
      const top = [1.3, 1.15, 0.8, 0.4][Math.abs(k)]!, x = syrupX(z) + k * 2.6;
      put(x, 0, z, 2.7, top, 3.6, K.licorice, so('round'));
      for (const s of [-1.7, 1.7]) {
        put(x, top + 0.85, z + s, 2.7, 0.16, 0.16, K.cherry, gh('round'));
        if (k % 2 === 0) put(x, top, z + s, 0.14, 0.9, 0.14, K.licorice, gh('cyl'));
      }
    }
  }

  // Melted lollipop mesas: sagging discs to climb, a puddle round the foot, the snapped stick on top.
  const mesas: Spot[] = [[-68, -58, 9], [-60, -12, 8], [-70, 68, 10], [-14, -76, 9], [6, 22, 7], [40, 40, 10], [72, -2, 8], [30, 72, 7], [70, 66, 9], [-8, -22, 6]];
  for (const [mx, mz, r] of mesas) {
    keep.push([mx, mz, r * 1.5]);
    const n = rng.int(3, 5), a = rng.pick(sweets), a2 = rng.pick(sweets);
    let y = gy(mx, mz) - 0.5, ox = 0, oz = 0;
    put(mx, -0.05, mz, r * 2.9, 0.2, r * 2.7, a, air('cyl')); // the puddle it stands in
    for (let k = 0; k < n; k++) {
      const w = r * 2 * (1 - k * 0.17), col = k % 2 ? a2 : a;
      put(mx + ox, y, mz + oz, w, 2, w, col, so('cyl'));
      for (let j = 0; j < 2; j++) { // drips
        const t = rng.range(0, 6.28), len = rng.range(0.8, 1.8);
        put(mx + ox + Math.cos(t) * w * 0.49, y + 2 - len, mz + oz + Math.sin(t) * w * 0.49, 0.9, len + 0.3, 0.9, col, gh('sphere'));
      }
      y += 2; ox += rng.range(-0.5, 0.5); oz += rng.range(-0.5, 0.5);
    }
    put(mx + ox + 1, y, mz + oz, 0.6, rng.range(2, 4.5), 0.6, K.bone, so('cyl'));
    put(mx + ox - 1.5, y, mz + oz + 1, 3.2, 0.5, 0.5, K.bone, gh('round'));
  }

  // The last lollipop standing: hard-candy shards wind up the stick to a head that is running down its own sides.
  const tx = 20, tz = -10;
  put(tx, 0, tz, 1.6, 22, 1.6, K.bone, so('cyl'));
  for (let i = 0; i < 20; i++) put(tx + Math.cos(i * 0.55) * 12, 0.6 + i * 1.2, tz + Math.sin(i * 0.55) * 12, 4.2, 0.5, 4.2, i % 2 ? K.wafer : K.rasp, so('round'));
  put(tx, 22, tz, 14, 3, 14, K.rasp, so('cyl'));
  put(tx, 25, tz, 9, 2.4, 9, K.cream, so('cyl'));
  put(tx, 27.4, tz, 6, 0.08, 6, K.rasp, gh('cyl'));
  put(tx, 27.4, tz, 3.4, 0.16, 3.4, K.cream, gh('cyl'));
  put(tx, 27.4, tz, 1.4, 1.4, 1.4, K.cherry, { shape: 'sphere', glow: true });
  for (let i = 0; i < 9; i++) {
    const len = rng.range(1.5, 6);
    put(tx + Math.cos(i * 0.7 + 0.3) * 6.6, 22.8 - len, tz + Math.sin(i * 0.7 + 0.3) * 6.6, 1.3, len + 1, 1.3, K.rasp, gh('sphere'));
  }

  // The collapsed gumball factory: two walls up, two down, half a roof, the big globe off its stand.
  const X0 = c.x + 33, X1 = c.x + 63, Z0 = c.z - 57, Z1 = c.z - 35;
  b.push(...wall('x', Z0, X0, X1, 0, 9, 0.7, K.brick, [{ from: X0 + 4, to: X0 + 8, top: 6, bottom: 3 }, { from: X0 + 13, to: X0 + 17, top: 6, bottom: 3 }, { from: X0 + 22, to: X0 + 26, top: 6, bottom: 3 }]));
  b.push(...wall('z', X1, Z0, Z1, 0, 9, 0.7, K.brick, [{ from: Z0 + 5, to: Z0 + 9, top: 6, bottom: 3 }, { from: Z0 + 13, to: Z0 + 17, top: 6, bottom: 3 }]));
  b.push(...wall('x', Z1, X0 + 18, X1, 0, 9, 0.7, K.brick, [{ from: X0 + 21, to: X0 + 25, top: 4.5 }]));
  [7, 5, 3.2, 1.6].forEach((h, i) => { put(48.75 - i * 4.5, 0, -35, 4.5, h, 0.7, K.brick); });
  [9, 6.5, 4, 2, 1].forEach((h, i) => { put(33, 0, -54.8 + i * 4.4, 0.7, h, 4.4, K.brick); });
  put(56, 9, -46, 14.6, 4, 23, K.cocoa, gh('prismX'));
  [[9, 0.9], [6, 0.9], [3, 0.8]].forEach(([d, h], i) => { put(38.5, i * 0.9, -51, 10, h!, d!, K.cocoa, so('round')); }); // the other half of the roof, where it landed
  for (let i = 0; i < 16; i++) {
    const s = rng.range(0.8, 2.2);
    put(rng.range(35, 50), 0, rng.range(-56, -37), s, s * 0.7, s, i % 3 ? K.brick : K.cocoa, s > 1.5 ? so('round') : gh('round'));
  }
  for (let i = 0; i < 5; i++) put(59, i * 3, -53, 3, 3, 3, i % 2 ? K.cherry : K.cream, so('cyl'));
  put(59, 15, -53, 3.6, 0.5, 3.6, K.cocoa, so('cyl'));
  for (let i = 0; i < 4; i++) put(70 + (i % 2) * 0.5, 0, -50 + i * 3.5, 2.8, 2.8, 3.2, i % 2 ? K.cream : K.cherry, so('round')); // the second stack, lying down
  put(44, 0, -41, 5, 2.6, 5, K.cherry, so('cyl'));
  put(44, 2.3, -41, 7.6, 7.6, 7.6, K.glass, gh('sphere'));
  put(44, 9.6, -41, 3.2, 1, 3.2, K.cherry, gh('dome'));
  put(44, 0.8, -38.4, 1.2, 1, 0.5, K.steel, gh());
  for (let i = 0; i < 9; i++) {
    const t = i * 0.7, u = 0.6 + (i % 3) * 0.9;
    put(44 + Math.cos(t) * Math.sin(u) * 3.6, 5.6 + Math.cos(u) * 3.4, -41 + Math.sin(t) * Math.sin(u) * 3.6, 1, 1, 1, sweets[i % 6]!, gh('sphere'));
  }
  for (const [vx, vz] of [[54, -50], [58, -45], [53, -41]] as const) {
    put(vx, 0, vz, 4, 3.4, 4, K.steel, so('cyl'));
    put(vx, 3.4, vz, 3.4, 0.1, 3.4, K.syrup, gh('cyl', true));
  }
  put(31, 2.2, -41, 6, 1.2, 1.2, K.steel, so('round'));
  put(28.4, 0.1, -41, 0.4, 2.2, 0.4, K.syrup, air('cyl', true));
  for (let i = 0; i < 44; i++) { // the stock, rolling out of the front door
    const t = rng.range(0.9, 2.3), dist = rng.range(1, 22), s = rng.range(0.5, 1.7);
    const x = 56 + Math.cos(t) * dist, z = -34 + Math.sin(t) * dist;
    put(x, gy(x, z) - s * 0.15, z, s, s, s, rng.pick(sweets), s < 1.1 ? gh('sphere') : so('sphere'));
  }
  put(7, 0, 44, 0.4, 5, 0.4, K.cocoa, so('cyl'));
  put(13, 0, 44, 0.4, 5, 0.4, K.cocoa, so('cyl'));
  put(10, 2.8, 44, 7.4, 2.4, 0.3, K.cream);
  neon(rng, facing(put, 10, 44, 0, 1), 5, 1.3, 3.4, 0.2, 0.9, 1.2, K.neonAmber, 0.55);

  // The tar pit: gummy bears going under, arms up.
  put(-62, 0, 30, 25, 0.05, 23, K.caramel, gh('cyl'));
  put(-62, 0, 30, 23, 0.12, 21, K.syrup, gh('cyl', true));
  ([[-5, -3], [4, 2], [-1, 6], [6, -5]] as const).forEach(([dx, dz], i) => {
    const x = -62 + dx, z = 30 + dz, s = 2 + i * 0.25, col = [K.cherry, K.mint, K.lemon, K.orange][i]!, sunk = -1.1 + i * 0.3;
    put(x, sunk, z, s, s * 1.2, s * 0.8, col, so('round'));
    put(x, sunk + s * 1.1, z, s * 0.9, s * 0.8, s * 0.8, col, gh('sphere'));
    for (const e of [-1, 1]) {
      put(x + e * s * 0.33, sunk + s * 1.75, z, s * 0.32, s * 0.32, s * 0.25, col, gh('sphere'));
      put(x + e * s * 0.62, sunk + s * 0.7, z, s * 0.3, s * 0.95, s * 0.3, col, gh('round'));
    }
  });
  for (let i = 0; i < 7; i++) put(-62 + rng.range(-9, 9), -0.2, 30 + rng.range(-8, 8), 0.8, 0.6, 0.8, K.syrup, gh('sphere', true));

  // The dentists' graveyard: molars for headstones, one for everybody.
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
    const x = 54 + i * 5, z = 11 + j * 6, g = gy(x, z);
    put(x, g + 0.5, z, 1.7, 1.7, 1.1, K.bone, so('round'));
    for (const e of [-0.45, 0.45]) put(x + e, g, z, 0.5, 0.7, 0.6, K.bone, gh('cyl'));
    if ((i + j) % 2) put(x + 0.3, g + 1.5, z + 0.5, 0.4, 0.4, 0.2, K.cocoa, gh('sphere'));
    put(x, g - 0.15, z + 1.9, 1.6, 0.5, 2.4, K.caramel, gh('dome'));
  }
  const mg = gy(64, 29);
  put(64, mg, 29, 5.4, 0.8, 4.2, K.cocoa, so('round'));
  put(64, mg + 1.6, 29, 4, 3.6, 3, K.bone, so('round'));
  for (const e of [-1.1, 1.1]) put(64 + e, mg + 0.8, 29, 1.2, 0.9, 1.4, K.bone, gh('cyl'));
  for (let i = 0; i < 8; i++) for (const z of [7, 33]) put(50 + i * 4, gy(50 + i * 4, z), z, 0.25, 1.4, 0.25, K.licorice, gh('cyl'));
  for (let i = 1; i < 6; i++) for (const x of [50, 78]) put(x, gy(x, 7 + i * 4.33), 7 + i * 4.33, 0.25, 1.4, 0.25, K.licorice, gh('cyl'));

  // Sugar-cube ruins: what is left of a colonnade.
  [[4, 4, 2], [3, 0, 1], [4, 2, 3]].forEach((row, j) => row.forEach((n, i) => {
    for (let k = 0; k < n; k++) put(-6 + i * 6 + rng.range(-0.15, 0.15), k * 2, -64 + j * 6 + rng.range(-0.15, 0.15), 2, 2, 2, k % 2 ? K.bone : K.cream, so('round'));
  }));
  put(-3, 8, -64, 8.4, 1.4, 2.2, K.cream, so('round'));

  candyLife(put, gy, keep);

  // Jawbreaker boulders, some split to the rings; rock candy; candy canes giving up; gumdrop cactus.
  scatter(rng, 46, 84, keep, 3, (x, z, i) => {
    const s = rng.range(2, 6), g = gy(x, z), col = rng.pick([K.bone, K.cream, ...sweets]);
    if (i % 4) { put(x, g - s * 0.3, z, s, s, s, col, so('sphere')); return; }
    put(x, g - 0.3, z, s, s * 0.5, s, col, so('cyl'));
    for (let k = 1; k < 5; k++) put(x, g - 0.3 + s * 0.5 + (k - 1) * 0.06, z, s * (1 - k * 0.2), 0.06, s * (1 - k * 0.2), sweets[(i + k) % 6]!, gh('cyl'));
  }, wet);
  scatter(rng, 36, 86, keep, 1.5, (x, z, i) => {
    const col = rng.pick([K.grape, K.sky, K.rasp]);
    for (let k = 0; k < 3; k++) {
      const s = rng.range(1.2, 3.6);
      put(x + rng.range(-0.9, 0.9), gy(x, z) - 0.2, z + rng.range(-0.9, 0.9), s * 0.45, s, s * 0.45, col, gh('cone', i % 5 === 0 && k === 0));
    }
  }, wet);
  scatter(rng, 20, 84, keep, 2, (x, z, i) => {
    const dir = i % 2 ? 1 : -1, g = gy(x, z);
    for (let k = 0; k < 7; k++) put(x + dir * k * k * 0.06, g + k * 0.8, z, 0.6, 0.82, 0.6, k % 2 ? K.cherry : K.bone, k < 3 ? so('cyl') : gh('cyl'));
    put(x + dir * 3.5, g + 5.2, z, 0.6, 0.7, 0.6, K.bone, gh('sphere'));
    put(x + dir * 3.9, g + 4.6, z, 0.6, 0.7, 0.6, K.cherry, gh('sphere'));
  }, wet);
  scatter(rng, 20, 84, keep, 2, (x, z) => {
    const col = rng.pick([K.mint, K.lemon, K.orange]), g = gy(x, z);
    put(x, g - 0.2, z, 2.2, 3.4, 2.2, col, so('dome'));
    put(x - 1.3, g + 1.1, z, 1, 1.6, 1, col, gh('sphere'));
    put(x + 1.3, g + 0.5, z, 1, 1.4, 1, col, gh('sphere'));
  }, wet);
}

/** Topsy-Turvy Mall: a dead mall whose shops hang from the ceiling. Ride an escalator, hop the drifting slabs, walk the ring of shop fronts. */
function buildMall(b: Block[], rng: Rng): void {
  const m = DIMENSIONS[1]!, put = putter(b, m), H = 26, F = 0.2;
  const lights = [K.neonPink, K.neonCyan, K.neonAmber, K.neonLime];
  const fronts = [K.terracotta, K.murk, K.mauve, K.cream, K.stone, K.cherry];
  const keep: Spot[] = [[-3, 53, 11], [0, 0, 14], [-42, -42, 21], [-26, -46, 3]];

  put(0, 0, 0, 124, F, 124, K.tile);
  put(0, H, 0, 126, 0.6, 126, K.ceiling);
  for (const s of [-62, 62]) {
    b.push(...wall('x', m.z + s, m.x - 62, m.x + 62, 0, H, 0.6, K.mauve), ...wall('z', m.x + s, m.z - 62, m.z + 62, 0, H, 0.6, K.mauve));
    put(0, F, s * 0.992, 123, 1.4, 0.3, K.tileDark, gh());
    put(s * 0.992, F, 0, 0.3, 1.4, 123, K.tileDark, gh());
  }
  put(0, F, 0, 124, 0.02, 7, K.terracotta, gh());
  put(0, F, 0, 7, 0.02, 124, K.terracotta, gh());
  for (const x of [-40, -20, 20, 40]) for (let k = 0; k < 6; k++) { // strip lights, the usual number of them working
    const lit = rng.next() < 0.6;
    put(x, H - 0.15, -35 + k * 14, 1, 0.15, 11, lit ? K.lamp : K.dead, gh('box', lit));
  }
  for (const [x, z] of [[-24, -30], [24, -30], [-24, 30], [24, 30], [-24, 0], [24, 0], [0, -24], [0, 24]] as const) {
    keep.push([x, z, 2]);
    put(x, F, z, 2.4, 0.8, 2.4, K.tileDark, so('cyl'));
    put(x, F + 0.8, z, 1.5, H - F - 1.6, 1.5, K.cream, so('cyl'));
    put(x, H - 0.8, z, 2.4, 0.8, 2.4, K.tileDark, so('cyl'));
  }

  // Shops on the ceiling: door at the top, sign at your feet, a strip of pavement out front to stand on.
  const top = H - 8.5;
  const shop = (cx: number, cz: number, fx: number, fz: number, i: number): void => {
    const at = facing(put, cx, cz, fx, fz);
    at(0, top, 0, 13, 8.5, 8, fronts[i % 6]!);
    at(0, H - 3.6, 4.05, 2.2, 3.6, 0.15, K.dead, gh());
    for (const u of [-3.7, 3.7]) at(u, H - 6.2, 4.05, 3.4, 3.4, 0.15, K.glass, gh());
    at(0, H - 7, 4.9, 12.4, 0.5, 1.8, fronts[(i + 2) % 6]!, gh('round'));
    neon(rng, at, 5, 1.5, top + 0.4, 4.15, 1.1, 1.2, lights[i % 4]!);
    at(0, top - 0.4, 5.6, 13, 0.4, 3.2, K.tile);
    for (const u of [-6, 6]) at(u, top, 7, 0.12, 8.5, 0.12, K.steelDark, gh('cyl'));
    at(0, top + 1, 7.1, 13, 0.12, 0.12, K.steelDark, gh('round'));
    at(-5, H - 0.9, 5.4, 0.9, 0.9, 0.9, K.terracotta, gh('cyl'));
    at(-5, H - 2.3, 5.4, 1.5, 1.5, 1.5, K.deadLeaf, gh('sphere'));
  };
  [-45, -15, 15, 45].forEach((x, i) => { shop(x, -54, 0, 1, i); shop(x, 54, 0, -1, i + 3); });
  [-22, 22].forEach((z, i) => { shop(54, z, -1, 0, i + 1); shop(-54, z, 1, 0, i + 4); });
  // Loose slabs that drift between the shop fronts and close the ring.
  const slab = (x: number, z: number, i: number): void => put(x, top - 0.4 + [0.3, -0.2, 0.2][i % 3]!, z, 3, 0.4, 3, i % 2 ? K.tile : K.tileDark, so(i % 2 ? 'round' : 'cyl'));
  for (const s of [-48.4, 48.4]) {
    for (const g of [-30, 0, 30]) [-4.5, 0, 4.5].forEach((o, i) => { slab(g + o, s, i); });
    for (const e of [-1, 1]) [42.5, 37.6, 32.7].forEach((z, i) => { slab(s, e * z, i + 1); });
    for (let i = 0; i < 6; i++) slab(s, -11.5 + i * 4.6, i);
  }

  // Escalators. Two lead to a line of slabs up to the shops; the third leads nowhere, and says so with a cone.
  const escalator = (x0: number, z0: number, dir: number): number => {
    for (let i = 0; i < 30; i++) put(x0 + dir * i * 0.9, F, z0, 0.9, (i + 1) * 0.4, 3, i % 2 ? K.steel : K.steelDark);
    for (let g = 0; g < 10; g++) for (const s of [-1.6, 1.6]) put(x0 + dir * (g * 2.7 + 0.9), F + g * 1.2 + 0.2, z0 + s, 2.7, 2, 0.14, K.glass, gh());
    put(x0 + dir * 28.3, F + 11.6, z0, 3.4, 0.4, 3, K.steelDark);
    for (let k = 0; k < 4; k++) keep.push([x0 + dir * (2 + k * 8.5), z0, 5]);
    return x0 + dir * 28.3;
  };
  const hop = (x0: number, z0: number, x1: number, z1: number): void => {
    for (let k = 1; k <= 6; k++) put(x0 + ((x1 - x0) * k) / 7, F + 12 + ((top - F - 12) * k) / 7 - 0.4, z0 + ((z1 - z0) * k) / 7, 3, 0.4, 3, k % 2 ? K.tile : K.steel, so('round'));
  };
  hop(escalator(-40, 20, 1), 20, -15, 48.4);
  hop(escalator(40, -20, -1), -20, 15, -48.4);
  put(escalator(22, 8, 1), F + 12, 8, 0.6, 0.9, 0.6, K.neonAmber, gh('cone'));

  // The fountain still runs, upwards, into its twin on the ceiling.
  put(0, F, 0, 13, 0.9, 13, K.stone, so('cyl'));
  put(0, F + 0.9, 0, 11.6, 0.1, 11.6, K.murk, gh('cyl', true));
  put(0, F + 0.9, 0, 3, 2.2, 3, K.stone, so('cyl'));
  put(0, F + 3.1, 0, 6, 0.5, 6, K.stone, so('cyl'));
  put(0, F + 3.6, 0, 5.2, 0.1, 5.2, K.murk, gh('cyl', true));
  put(0, F + 3.6, 0, 1.2, 1.6, 1.2, K.stone, so('cyl'));
  put(0, F + 5.2, 0, 0.6, H - F - 10.4, 0.6, K.murk, gh('cyl', true));
  put(0, H - 0.9, 0, 13, 0.9, 13, K.stone, gh('cyl'));
  put(0, H - 1, 0, 11.6, 0.1, 11.6, K.murk, gh('cyl', true));
  put(0, H - 3.1, 0, 3, 2.2, 3, K.stone, gh('cyl'));
  put(0, H - 3.6, 0, 6, 0.5, 6, K.stone, gh('cyl'));
  put(0, H - 5.2, 0, 1.2, 1.6, 1.2, K.stone, gh('cyl'));
  for (const s of [-10, 10]) {
    put(0, F, s, 3.4, 0.55, 1.1, K.wood, so('round'));
    put(s, F, 0, 1.1, 0.55, 3.4, K.wood, so('round'));
    for (const t of [-8, 8]) { // planters, and what the palms have come to
      put(s * 0.8, F, t, 1.8, 1.1, 1.8, K.terracotta, so('cyl'));
      put(s * 0.8, F + 1.1, t, 0.3, 3.2, 0.3, K.deadLeaf, gh('cyl'));
      for (const e of [-0.9, 0.9]) {
        put(s * 0.8 + e, F + 3.9, t, 1.8, 0.2, 0.5, K.deadLeaf, gh('round'));
        put(s * 0.8, F + 4.1, t + e, 0.5, 0.2, 1.8, K.deadLeaf, gh('round'));
      }
    }
  }

  // Food court: three stalls nobody staffs, nine tables nobody wipes, one coin ride.
  [-52, -42, -32].forEach((z, i) => {
    put(-56, F, z, 2, 1.1, 7, K.tileDark, so('round'));
    put(-60.6, F, z, 1.6, 3, 8, fronts[i]!);
    put(-58.5, F + 5.2, z, 4.5, 0.8, 8, K.steelDark, gh('round'));
    put(-55.4, F + 1.1, z, 0.1, 0.7, 6, K.glass, gh());
    neon(rng, facing(put, -59.7, z, 1, 0), 3, 2.4, F + 3.3, 0, 2.1, 1.4, lights[i]!, 0.5);
  });
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const x = -48 + i * 8, z = -52 + j * 9;
    put(x, F, z, 0.4, 0.9, 0.4, K.steelDark, gh('cyl'));
    put(x, F + 0.9, z, 2.2, 0.14, 2.2, K.cream, so('cyl'));
    for (const [dx, dz] of [[1.7, 0], [-1.7, 0], [0, 1.7], [0, -1.7]] as const) put(x + dx, F, z + dz, 0.7, 0.55, 0.7, fronts[(i + j) % 3]!, gh('cyl'));
    if ((i + j) % 2) put(x + 0.3, F + 1.04, z, 0.7, 0.06, 0.5, K.cherry, gh());
  }
  put(-26, F, -46, 2.4, 0.4, 1.4, K.steelDark, so('round'));
  put(-26, F + 0.4, -46, 0.9, 1.2, 0.9, K.cherry, gh('cyl'));
  put(-26, F + 1.6, -46, 0.9, 0.9, 0.9, K.cream, gh('cone'));
  neon(rng, facing(put, -61.6, -42, 1, 0), 4, 4, F + 8, 0, 3, 3.5, K.neonAmber, 0.5);

  // Kiosk islands: a counter, a canopy you can get onto, a sign.
  ([[-34, -6], [30, -40], [-30, 42], [36, 34], [0, -36], [14, 30]] as const).forEach(([x, z], i) => {
    keep.push([x, z, 4]);
    put(x, F, z, 4, 1.1, 4, fronts[(i + 1) % 6]!, so('round'));
    put(x, F + 1.1, z, 2.6, 0.05, 2.6, K.dead, gh());
    for (const dx of [-1.8, 1.8]) for (const dz of [-1.8, 1.8]) put(x + dx, F + 1.1, z + dz, 0.14, 2.1, 0.14, K.steelDark, gh('cyl'));
    put(x, F + 3.2, z, 4.8, 0.45, 4.8, K.cream, so('round'));
    const lit = rng.next() < 0.6;
    put(x, F + 3.65, z, 1.6, 1, 1.6, lit ? lights[i % 4]! : K.dead, gh('round', lit));
    for (let k = 0; k < 3; k++) put(x - 1.5 + k * 1.5, F + 1.1, z + 1.5, 0.4, 0.5, 0.4, rng.pick(fronts), gh('sphere'));
  });

  // Shuttered units along the walls, each with most of a sign.
  const unit = (cx: number, cz: number, fx: number, fz: number, i: number): void => {
    const at = facing(put, cx, cz, fx, fz);
    at(0, F, 0.15, 9, 4, 0.12, K.steel, gh());
    for (let k = 0; k < 3; k++) at(0, F + 1 + k, 0.25, 9, 0.1, 0.1, K.steelDark, gh());
    at(0, F + 4, 0.3, 10, 1.3, 0.6, fronts[i % 6]!, gh());
    at(5, F, 0.4, 0.9, 5.3, 0.9, K.tileDark, so('round'));
    neon(rng, at, 4, 1.6, F + 4.2, 0.66, 1.1, 0.9, lights[i % 4]!, 0.25);
  };
  for (let i = 0; i < 7; i++) unit(61.7, -45 + i * 15, -1, 0, i);
  for (let i = 0; i < 5; i++) unit(-61.7, -15 + i * 15, 1, 0, i + 2);
  [-45, -30, -15, 15, 30, 45].forEach((x, i) => { unit(x, 61.7, 0, -1, i + 4); });
  neon(rng, facing(put, 61.6, 0, -1, 0), 8, 4, F + 9, 0, 3, 3.5, K.neonCyan, 0.45);

  // The anchor store: shutter half down, the closing-down banners still lit.
  const at = facing(put, 0, -61.7, 0, 1);
  at(0, F, 0.1, 16, 9, 0.2, C.black, gh());
  at(0, F + 5, 0.3, 16, 4, 0.15, K.steel, gh());
  for (const u of [-8.6, 8.6]) at(u, F, 0.5, 1.4, 10, 1.4, K.tileDark, so('round'));
  at(0, F + 9, 0.5, 18.6, 1.6, 1.4, K.tileDark, gh('round'));
  neon(rng, at, 9, 1.7, F + 9.3, 1.25, 1.2, 1, K.neonPink, 0.5);
  for (const u of [-4.5, 4.5]) at(u, F + 0.6, 0.45, 2.4, 4.2, 0.1, K.neonAmber, gh('box', true));

  mallLife(put, keep, H, F);

  // What got left behind: benches, trolleys, wet-floor cones, ceiling tiles, and the mannequins.
  scatter(rng, 9, 54, keep, 3, (x, z, i) => {
    put(x, F, z, i % 2 ? 1 : 3, 0.55, i % 2 ? 3 : 1, K.wood, so('round'));
    put(x - (i % 2 ? 0.45 : 0), F + 0.55, z - (i % 2 ? 0 : 0.45), i % 2 ? 0.15 : 3, 0.6, i % 2 ? 3 : 0.15, K.wood, gh());
  });
  scatter(rng, 9, 56, keep, 1.5, (x, z) => {
    put(x, F, z, 0.8, 0.4, 1.3, K.steelDark, gh('round'));
    put(x, F + 0.5, z, 0.9, 0.7, 1.5, K.steel, gh('round'));
    put(x, F + 1.2, z + 0.85, 0.9, 0.08, 0.08, K.cherry, gh('round'));
  });
  scatter(rng, 14, 56, keep, 1, (x, z) => {
    put(x, F, z, 0.8, 0.06, 0.8, K.neonAmber, gh());
    put(x, F, z, 0.6, 0.9, 0.6, K.neonAmber, gh('cone'));
  });
  for (let i = 0; i < 22; i++) put(rng.range(-58, 58), F, rng.range(-58, 58), 1.2, 0.05, 1.2, K.cream, gh());
  const mannequin = (x: number, z: number, up: boolean): void => {
    ([[0, 0.5, 0.9, 0.4, 'round'], [0.9, 0.7, 0.8, 0.45, 'round'], [1.72, 0.36, 0.42, 0.36, 'sphere']] as const).forEach(([y, w, h, d, shape]) => {
      put(x, up ? H - y - h : F + y, z, w, h, d, K.mannequin, gh(shape));
    });
  };
  scatter(rng, 14, 56, keep, 1, (x, z) => { mannequin(x, z, false); });
  for (let i = 0; i < 8; i++) mannequin(rng.range(-40, 40), rng.range(-40, 40), true);
}

/** Low-Gravity Moon: craters, ledged spires for long jumps, an antenna farm, dome habitats, a probe that came in hard, and a landing site somebody left. */
function buildMoon(b: Block[], rng: Rng): void {
  const o = DIMENSIONS[2]!, put = putter(b, o);
  const gy = (x: number, z: number): number => dimensionGround(o.x + x, o.z + z);
  const greys = [K.rock, K.rockDark, K.rockPale];
  const keep: Spot[] = [[-3, 63, 13], [-20, -20, 20], [35, 20, 14], [-62, 48, 19], [-46, 34, 5], [72, -22, 13], [89, -18, 7], [75, -39, 7], [64, -32, 6], [71, -4, 9], [58, -12, 4], [-12, 12, 9], [-17, 21, 3]];

  // The stack: free ledges winding up a needle to the lamp at the top.
  for (let k = 0; k < 9; k++) put(-20, -3 + k * 6.6, -20, 5 - k * 0.35, 6.7, 5 - k * 0.35, k % 2 ? K.rock : K.rockDark, so('cyl'));
  put(-20, 56.4, -20, 2, 3.2, 2, K.rockDark, so('cone'));
  put(-20, 59.6, -20, 2, 2, 2, K.warm, { shape: 'sphere', glow: true });
  for (let i = 0; i < 18; i++) put(-20 + Math.cos(i * 0.9) * (16 - i * 0.5), 2 + i * 3.2, -20 + Math.sin(i * 0.9) * (16 - i * 0.5), 5, 0.7, 5, K.rockPale, so('cyl'));

  // Thin spires with a ledge every quarter turn.
  const spires = [[-78, -12, 8], [-84, 80, 11], [20, -70, 6], [-30, -78, 9], [84, 40, 7], [86, -72, 12], [14, 86, 6], [44, 64, 10], [-46, 10, 8], [2, -42, 5], [60, -88, 9], [-90, -40, 7]] as const;
  spires.forEach(([sx, sz, n], i) => {
    keep.push([sx, sz, 5]);
    const y0 = gy(sx, sz) - 1, tall = n * 3.4 + 3, segs = Math.ceil(tall / 7), h = tall / segs;
    for (let k = 0; k < segs; k++) put(sx, y0 + k * h, sz, 3.4 - (1.6 * k) / segs, h + 0.05, 3.4 - (1.6 * k) / segs, (k + i) % 2 ? K.rock : K.rockDark, so('cyl'));
    put(sx, y0 + tall, sz, 1.8, 4, 1.8, K.rockDark, so('cone'));
    if (i % 3 === 0) put(sx, y0 + tall + 3.8, sz, 0.5, 0.5, 0.5, K.beacon, gh('sphere', true));
    for (let k = 0; k < n; k++) put(sx + [2.9, 0, -2.9, 0][k % 4]!, y0 + 3.2 + k * 3.4, sz + [0, 2.9, 0, -2.9][k % 4]!, 3, 0.5, 3, K.rockPale, so('round'));
  });

  // The probe that did not slow down, at the bottom of the crater it made, and the groove it cut on the way.
  const px = 35, pz = 20, pg = gy(px, pz);
  put(px, pg - 1, pz, 5, 3.4, 5, K.foil, so('cyl'));
  put(px, pg + 2.4, pz, 5.4, 0.24, 5.4, K.steelDark, gh('cyl'));
  put(px + 1, pg + 2.7, pz - 0.6, 6.4, 0.4, 6.4, K.hull, gh('cyl'));
  put(px + 1, pg + 3.1, pz - 0.6, 0.7, 1.6, 0.7, K.steel, gh('cone'));
  put(px - 5.5, pg + 1.6, pz, 7, 0.3, 0.3, K.steel, gh('round'));
  put(px - 9, pg + 1.2, pz, 1.2, 1.2, 1.2, K.foil, gh('round'));
  put(px + 2, gy(px + 2, pz + 7.5), pz + 7.5, 9, 0.15, 3.4, K.panel);
  for (let k = 0; k < 3; k++) put(px - 1 + k * 3, gy(px + 2, pz + 7.5) + 0.15, pz + 7.5, 0.08, 0.02, 3.4, K.steel, gh());
  put(px - 1, pg - 0.5, pz - 6, 0.2, 6.5, 3.4, K.panel);
  put(px + 3, pg, pz + 2.6, 0.9, 0.9, 0.9, K.isotope, gh('sphere', true));
  put(px, pg + 2.7, pz + 1.6, 0.14, 1.9, 0.14, K.steel, gh('cyl'));
  put(px, pg + 4.6, pz + 1.6, 0.4, 0.4, 0.4, K.beacon, gh('sphere', true));
  for (let k = 0; k < 16; k++) {
    const x = px + 5 + k * 1.6, z = pz + 2.5 + k * 0.95;
    put(x, gy(x, z) - 0.15, z, 2.2, 0.17, 1.7, K.rockDark, gh('cyl'));
    if (k % 2 === 0) keep.push([x, z, 2.5]);
  }
  for (let i = 0; i < 14; i++) {
    const x = px + rng.range(-12, 12), z = pz + rng.range(-12, 12), s = rng.range(0.3, 0.9);
    put(x, gy(x, z) - 0.1, z, s, s * 0.6, s, rng.pick([K.foil, K.steel, K.hull]), so('round'));
  }

  // Antenna farm: dishes flat on their backs (good to land on), lattice masts, radomes, and the hut that listens.
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const x = -74 + i * 8, z = 36 + j * 8, g = gy(x, z), kind = (i + j * 2) % 3;
    if (kind === 0) {
      put(x, g, z, 1.6, 0.8, 1.6, K.steelDark, so('cyl'));
      put(x, g + 0.8, z, 0.5, 3.6, 0.5, K.steel, so('cyl'));
      put(x, g + 4.4, z, 5, 0.4, 5, K.hull, so('cyl'));
      put(x, g + 4.8, z, 0.5, 1.5, 0.5, K.steel, gh('cone'));
    } else if (kind === 1) {
      const h = rng.range(12, 18);
      put(x, g, z, 0.4, h, 0.4, K.steel, so('cyl'));
      for (let k = 0; k < 3; k++) put(x, g + 4 + k * 3.5, z, 2.6 - k * 0.6, 0.12, 0.12, K.steel, gh('round'));
      put(x, g + h, z, 0.5, 0.5, 0.5, K.beacon, gh('sphere', true));
    } else {
      put(x, g, z, 2.6, 1.6, 2.6, K.steelDark, so('cyl'));
      put(x, g + 1.2, z, 3.6, 3.6, 3.6, K.hull, so('sphere'));
    }
    if (i === 0) put(-62, g, z, 26, 0.08, 0.3, K.rockDark, gh());
  }
  const hg = gy(-46, 34);
  put(-46, hg, 34, 6, 3, 4.4, K.hull, so('round'));
  put(-46, hg + 1.5, 36.25, 3, 0.9, 0.1, K.warm, gh('box', true));
  put(-44.5, hg + 3, 34, 1.4, 0.5, 1.4, K.steel, gh('cyl'));
  put(-47.5, hg + 3, 34, 0.14, 3, 0.14, K.steel, gh('cyl'));

  // Dome habitats: lit portholes, crawl tubes, an airlock with a doormat and a mailbox.
  const dome = (x: number, z: number, w: number, h: number, col: number): void => {
    const g = gy(x, z) - 0.2;
    mound(put, x, g, z, w, h, w, col);
    put(x, g, z, w + 0.6, 0.6, w + 0.6, K.steelDark, gh('cyl'));
    for (let k = 0; k < 6; k++) put(x + Math.cos(k * 1.047 + 0.5) * w * 0.46, g + h * 0.3 - 0.45, z + Math.sin(k * 1.047 + 0.5) * w * 0.46, 1.5, 0.9, 1.5, K.warm, gh('round', true));
  };
  dome(72, -22, 16, 8, K.hull);
  dome(89, -18, 10, 5, K.hull);
  dome(75, -39, 9, 4.5, K.sprout);
  const g0 = gy(72, -22) - 0.2;
  put(82, g0, -19.5, 6, 2.4, 2.4, K.hull, so('round'));
  put(74, g0, -32.5, 2.4, 2.4, 5, K.hull, so('round'));
  put(62.6, g0, -22, 3.4, 3, 3, K.hull, so('round'));
  put(60.85, g0 + 0.2, -22, 0.1, 2.2, 1.4, K.neonAmber, gh('box', true));
  put(60, g0, -22, 1.6, 0.45, 2.4, K.steelDark);
  put(58.5, g0 + 0.2, -22, 1.2, 0.04, 1.8, K.caramel, gh());
  put(59, g0, -19, 0.12, 1.3, 0.12, K.steel, gh('cyl'));
  put(59, g0 + 1.3, -19, 0.4, 0.4, 0.8, K.sky, gh('round'));
  put(59.25, g0 + 1.6, -19, 0.05, 0.3, 0.25, K.beacon, gh());
  for (const [x, z] of [[66, -34], [63, -31]] as const) {
    put(x, g0, z, 2.2, 4, 2.2, K.hull, so('cyl'));
    put(x, g0 + 4, z, 2.2, 1, 2.2, K.hull, gh('dome'));
  }
  put(68, g0, -10.5, 5, 2, 2, K.hull, so('round'));
  put(80, g0, -31, 0.4, 12, 0.4, K.steel, so('cyl'));
  put(80, g0 + 12, -31, 0.5, 0.5, 0.5, K.beacon, gh('sphere', true));
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) {
    const x = 66 + i * 5, z = -6 + j * 5, g = gy(x, z);
    put(x, g, z, 0.25, 1.4, 0.25, K.steel, gh('cyl'));
    put(x, g + 1.4, z, 4, 0.15, 2.6, K.panel);
  }
  for (let i = 0; i < 6; i++) put(64.5 + (i % 3) * 1.3, g0 + 0.2 + Math.floor(i / 3) * 1.1, -26.5, 1.2, 1.1, 1.2, i % 2 ? K.foil : K.steel, so('round'));
  const rg = gy(58, -12);
  put(58, rg + 0.6, -12, 3.2, 0.9, 1.9, K.hull, so('round'));
  put(58.6, rg + 1.5, -12, 1.4, 0.8, 1.6, K.glass, gh('round'));
  for (let k = -1; k <= 1; k++) for (const s of [-1.05, 1.05]) put(58 + k * 1.2, rg, -12 + s, 0.9, 0.9, 0.4, C.black, gh('sphere'));
  put(57, rg + 1.5, -12, 0.1, 1.6, 0.1, K.steel, gh('cyl'));
  put(57, rg + 3.1, -12, 0.5, 0.3, 0.3, K.steelDark, gh('round'));

  // The landing site: the half of the lander that stays, a pole with nothing on it, a lawn chair, a cooler, a grill.
  const lx = -12, lz = 12, lg = gy(lx, lz);
  put(lx, lg, lz, 10, 0.04, 10, K.rockDark, gh('cyl'));
  for (const sx of [-2.6, 2.6]) for (const sz of [-2.6, 2.6]) {
    put(lx + sx, lg, lz + sz, 1.3, 0.15, 1.3, K.foil, gh('cyl'));
    put(lx + sx, lg + 0.15, lz + sz, 0.22, 1.9, 0.22, K.steel, gh('cyl'));
  }
  put(lx, lg + 1.2, lz, 4.6, 2, 4.6, K.foil, so('cyl'));
  put(lx, lg + 3.2, lz, 3.6, 0.25, 3.6, K.steelDark, so('cyl'));
  put(lx, lg + 0.3, lz, 1.6, 0.9, 1.6, K.steelDark, gh('cone'));
  for (const e of [-0.3, 0.3]) put(lx + e, lg + 0.2, lz + 2.5, 0.07, 2.9, 0.07, K.steel, gh('cyl'));
  for (let k = 0; k < 5; k++) put(lx, lg + 0.5 + k * 0.55, lz + 2.5, 0.6, 0.06, 0.06, K.steel, gh());
  put(lx + 6, lg, lz + 3, 0.12, 3.6, 0.12, K.hull, gh('cyl'));
  put(lx + 6.7, lg + 3.5, lz + 3, 1.5, 0.07, 0.07, K.hull, gh('round'));
  for (let k = 0; k < 22; k++) { // boot prints: ladder to chair, chair to the crater rim, and no further
    const t = k < 9 ? k / 9 : (k - 9) / 13;
    const x = k < 9 ? lx - t * 5 : lx - 5.5 + t * 3, z = k < 9 ? lz + 3.5 + t * 5 : lz + 10 + t * 8;
    put(x + (k % 2 ? 0.2 : -0.2), gy(x, z), z, 0.26, 0.03, 0.5, K.rockDark, gh('cyl'));
  }
  const cx = lx - 5.5, cz = lz + 9;
  put(cx, lg + 0.42, cz, 0.9, 0.1, 0.9, K.mint, so('round'));
  put(cx, lg + 0.5, cz + 0.45, 0.9, 0.9, 0.1, K.mint, gh());
  for (const e of [-0.4, 0.4]) put(cx + e, lg, cz, 0.06, 0.45, 0.9, K.steel, gh());
  put(cx + 1.2, lg, cz, 0.9, 0.55, 0.6, K.cherry, gh('round'));
  put(cx + 1.2, lg + 0.55, cz, 0.94, 0.12, 0.64, K.hull, gh('round'));
  put(cx - 1.6, lg, cz - 0.6, 0.5, 0.7, 0.5, K.steel, gh('cone'));
  put(cx - 1.6, lg + 0.6, cz - 0.6, 0.9, 0.7, 0.9, C.black, gh('sphere'));
  put(cx + 0.55, lg, cz - 0.6, 0.12, 0.2, 0.12, K.steel, gh('cyl'));
  put(lx + 9, lg, lz - 4, 0.7, 0.8, 0.7, K.steel, gh('cone'));
  put(lx + 9, lg + 0.8, lz - 4, 1, 0.7, 0.2, K.glass, gh());
  put(lx - 8, lg, lz - 5, 1, 0.5, 1, K.foil, gh('cyl'));
  put(lx - 8, lg + 0.5, lz - 5, 0.3, 0.3, 0.3, K.warm, gh('sphere', true));

  // Lit survey stakes: arrival to the landing site, landing site to the airlock.
  const stakes = (x0: number, z0: number, x1: number, z1: number, n: number): void => {
    for (let k = 1; k < n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n, g = gy(x, z);
      put(x, g, z, 0.1, 1.1, 0.1, K.steel, gh('cyl'));
      put(x, g + 1.1, z, 0.22, 0.22, 0.22, K.warm, gh('sphere', true));
      keep.push([x, z, 1]);
    }
  };
  stakes(0, 60, -8, 18, 8);
  stakes(-6, 8, 58, -20, 12);

  stakes(-10, 4, -5, -18, 5);
  moonLife(put, gy, keep);

  // Boulders and low mounds; loose rock thrown up round every crater; the hills beyond the edge; something large in the sky.
  scatter(rng, 110, 94, keep, 3.5, (x, z, i) => {
    const s = rng.range(1, 5.5), g = gy(x, z), col = rng.pick(greys);
    if (i % 3 === 0) put(x, g - s * 0.3, z, s * 1.4, s, s * 1.3, col, so('sphere'));
    else if (i % 3 === 1) put(x, g - s * 0.2, z, s * 1.3, s * 0.8, s, col, so('round'));
    else {
      put(x, g - 0.2, z, s * 2.4, s * 0.6, s * 2, col, so('round'));
      put(x + s * 0.6, g + s * 0.4 - 0.25, z, s * 0.4, s * 0.4, s * 0.4, K.rockDark, gh('sphere'));
    }
  });
  for (const [cx0, cz0, r] of CRATERS) for (let k = 0; k < 9; k++) {
    const t = k * 0.7 + r, x = cx0 + Math.cos(t) * r * 1.13, z = cz0 + Math.sin(t) * r * 1.13, s = rng.range(0.6, 1.8);
    const col = rng.pick(greys);
    if (Math.hypot(x, z - 60) > 8 && Math.hypot(x + 6, z - 66) > 4) put(x, gy(x, z) - 0.3, z, s, s * 0.7, s, col, gh(k % 2 ? 'sphere' : 'round')); // none where you arrive, none on the gate home
  }
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2, w = rng.range(14, 24), h = rng.range(7, 22), reach = (102 + w / 2) / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    put(Math.cos(a) * reach, -2, Math.sin(a) * reach, w, h, w * rng.range(0.7, 1), i % 2 ? K.rockDark : K.rock, air(i % 3 ? 'dome' : 'cone')); // past the edge: nobody gets there
  }
  b.push(box(o.x - 60, 80, o.z - 150, 56, 56, 56, K.grape, air('sphere')), box(o.x - 60, 80, o.z - 150, 100, 0.5, 100, K.wafer, air('cyl', true)));
}

/** Walks a polyline, calling fn every `step` metres with the point and the unit direction there. */
function along(points: readonly (readonly [number, number])[], step: number, fn: (x: number, z: number, dx: number, dz: number, i: number) => void): void {
  let i = 0, carry = 0;
  for (let k = 1; k < points.length; k++) {
    const [x0, z0] = points[k - 1]!, [x1, z1] = points[k]!, len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len;
    for (let t = carry; t < len; t += step) fn(x0 + dx * t, z0 + dz * t, dx, dz, i++);
    carry = (carry + Math.ceil((len - carry) / step) * step) - len;
  }
}

/** Candy Wasteland, the lived-in part: a wafer road from the arrival to the last lollipop, a gingerbread hamlet, a cake to climb, a dropped ice cream, and what stands on the horizon. */
function candyLife(put: Put, gy: (x: number, z: number) => number, keep: Spot[]): void {
  const rng = new Rng(7781);
  const sweets = [K.rasp, K.mint, K.lemon, K.grape, K.orange, K.sky];
  /** Candy-cane lamp: striped post, lit gumdrop. */
  const lamp = (x: number, z: number, col: number): void => {
    const g = gy(x, z) - 0.2;
    put(x, g, z, 0.45, 3.4, 0.45, K.bone, so('cyl'));
    for (let k = 0; k < 4; k++) put(x, g + 0.5 + k * 0.8, z, 0.47, 0.3, 0.47, K.cherry, air('cyl'));
    put(x, g + 3.4, z, 0.9, 0.8, 0.9, col, { shape: 'dome', glow: true });
    keep.push([x, z, 1.2]);
  };
  /** Candy-floss tree: a stick and a cloud well over head height. */
  const floss = (x: number, z: number, s: number, col: number): void => {
    const g = gy(x, z) - 0.3;
    put(x, g, z, 0.5, 2.6 * s + 0.3, 0.5, K.bone, so('cyl'));
    put(x, g + 2.5 * s, z, 2.6 * s, 2.2 * s, 2.6 * s, col, so('sphere'));
    put(x + 0.8 * s, g + 3.6 * s, z + 0.4 * s, 1.6 * s, 1.5 * s, 1.6 * s, col, so('sphere'));
    keep.push([x, z, 1.6]);
  };

  // The wafer road: under the arch, past the sign, round the mesa and up to the first shard of the climb.
  const road = [[0, 55], [9, 47], [16, 32], [20, 14], [27, 4], [32, -5]] as const;
  along(road, 2.2, (x, z, dx, dz, i) => {
    put(x, gy(x, z) - 0.02, z, 1.9, 0.08, 1.9, i % 2 ? K.wafer : K.cream, air('round'));
    if (i % 2 === 0) keep.push([x, z, 2.4]);
    if (i % 5 === 2) for (const s of [-1, 1]) lamp(x - dz * 2.5 * s, z + dx * 2.5 * s, sweets[(i + (s > 0 ? 1 : 0)) % 6]!);
    if (i % 5 === 4 && i > 4) floss(x - dz * 4.6, z + dx * 4.6, 1 + (i % 3) * 0.15, i % 2 ? K.rasp : K.sky);
  });
  for (const sx of [-3.4, 3.4]) {
    put(sx, -0.2, 54.5, 0.8, 5.4, 0.8, K.bone, so('cyl'));
    for (let k = 0; k < 5; k++) put(sx, 0.5 + k, 54.5, 0.83, 0.3, 0.83, K.cherry, air('cyl'));
  }
  put(0, 5.2, 54.5, 8.4, 0.9, 0.9, K.cherry, so('round'));
  for (let k = -3; k <= 3; k++) put(k * 1.05, 4.5 + Math.abs(k) * 0.12, 54.5, 0.5, 0.6, 0.5, sweets[(k + 6) % 6]!, { shape: 'sphere', glow: k % 2 === 0, ghost: false });
  keep.push([0, 54.5, 4.5]);

  // The hamlet: four gingerbread houses round a chocolate fountain. Roofs are iced in layers you can stand on.
  const house = (x: number, z: number, fx: number, fz: number, trim: number): void => {
    const g = -0.4, at = facing(put, x, z, fx, fz);
    at(0, g, 0, 4.4, 3.4, 3.6, K.caramel, so('round'));
    [[4.2, K.cream], [2.8, trim], [1.4, K.cream]].forEach(([d, col], i) => { at(0, g + 3.4 + i * 0.75, 0, 4.9, 0.75, d!, col!, so('round')); });
    at(-0.2, g + 0.4, 1.81, 1.1, 2, 0.08, K.cocoa); at(0.15, g + 1.3, 1.87, 0.12, 0.12, 0.06, K.lemon, air('sphere'));
    for (const u of [-1.45, 1.35]) { at(u, g + 1.5, 1.81, 0.8, 0.8, 0.08, K.warm, { glow: true }); at(u, g + 1.38, 1.86, 1, 0.12, 0.1, K.cream, air()); }
    for (const u of [-1.9, -0.95, 0, 0.95, 1.9]) at(u, g + 3.1, 1.86, 0.5, 0.3, 0.1, K.cream, air('sphere')); // icing along the eaves
    for (let k = -1; k <= 1; k++) at(k * 1.5, g + 5.65, 0, 0.5, 0.45, 0.5, sweets[(k + 4 + trim) % 6]!, so('dome'));
    at(1.5, g + 4.1, -0.9, 0.7, 2.2, 0.7, K.brick, so('round'));
    for (let k = 0; k < 3; k++) at(1.5 + k * 0.35, g + 8.7 + k * 1.1, -0.9, 0.7 + k * 0.3, 0.6 + k * 0.2, 0.7 + k * 0.3, K.cream, air('sphere')); // smoke
    at(0, g + 0.38, 2.5, 1.6, 0.06, 1.2, K.wafer, air('round'));
    keep.push([x, z, 4.2]);
  };
  house(20, 62, 1, 0, K.rasp); house(22, 53, 0, 1, K.mint); house(31, 50.5, 0, 1, K.lemon); house(36, 59, -1, 0, K.grape);
  put(28, -0.3, 58, 5.4, 0.9, 5.4, K.cocoa, so('cyl')); put(28, 0.6, 58, 4.8, 0.08, 4.8, K.syrup, air('cyl', true));
  put(28, 0.6, 58, 1.2, 1.5, 1.2, K.cocoa, so('cyl')); put(28, 2.1, 58, 2.8, 0.4, 2.8, K.cocoa, so('cyl')); put(28, 2.5, 58, 2.4, 0.06, 2.4, K.syrup, air('cyl', true));
  put(28, 2.5, 58, 0.6, 1.1, 0.6, K.cocoa, so('cyl')); put(28, 3.6, 58, 1.3, 0.3, 1.3, K.cocoa, so('cyl')); put(28, 3.9, 58, 0.7, 0.7, 0.7, K.cherry, { shape: 'sphere', glow: true });
  keep.push([28, 58, 4.5]);
  for (const [x, z, w, d] of [[24.2, 60.5, 0.8, 2.4], [29, 62.4, 2.4, 0.8], [31.8, 56, 0.8, 2.4]] as const) { put(x, -0.2, z, w, 0.75, d, K.wafer, so('round')); keep.push([x, z, 1.6]); }
  lamp(24.5, 55.5, K.lemon); lamp(32.5, 61.5, K.mint); lamp(24.5, 65.5, K.rasp);
  floss(16.5, 57, 1.2, K.rasp); floss(38, 53.5, 1.1, K.sky); floss(34, 65, 1.3, K.rasp); floss(26.5, 47.5, 1, K.sky);
  for (let k = 0; k < 9; k++) put(22.6 + k * 1.05, 4.3 - Math.sin((k / 8) * Math.PI) * 0.7, 55.3 + k * 0.5, 0.3, 0.4, 0.06, sweets[k % 6]!, air('prismX')); // bunting, house to house
  // Sign at the turning, and somebody's stall with nobody at it.
  put(12.5, -0.2, 49.5, 0.3, 2.9, 0.3, K.cocoa, so('cyl')); put(13.3, 2.1, 49.5, 1.7, 0.5, 0.1, K.cream, so('round')); put(11.8, 1.5, 49.5, 1.5, 0.5, 0.1, K.wafer, so('round'));
  put(5, -0.2, 40.5, 3, 1.2, 1.3, K.wafer, so('round')); put(5, 1.0, 40.5, 3.2, 0.1, 1.5, K.cream, air('round'));
  for (const u of [-1.4, 1.4]) put(5 + u, 1, 40.5, 0.14, 1.9, 0.14, K.bone, air('cyl'));
  put(5, 2.9, 40.5, 3.6, 0.5, 2, K.rasp, so('round'));
  for (let k = 0; k < 5; k++) put(3.9 + k * 0.55, 1.1, 40.5, 0.36, 0.36, 0.36, sweets[k]!, air('sphere'));
  keep.push([5, 40.5, 3]);

  // The birthday nobody came to: three tiers, a ledge every metre, candles still lit.
  const cx = -48, cz = 60;
  [[15, 3.2, K.cream], [10.5, 3, K.rasp], [6.5, 2.6, K.cream]].forEach(([w, h, col], t) => {
    const y = -0.4 + [0, 3.2, 6.2][t]!;
    put(cx, y, cz, w!, h!, w!, col!, so('cyl'));
    put(cx, y + h! - 0.5, cz, w! + 0.5, 0.5, w! + 0.5, t === 1 ? K.cream : K.rasp, so('cyl'));
    for (let k = 0; k < 10; k++) { const a = k * 0.628 + t; put(cx + Math.cos(a) * (w! / 2 + 0.1), y + h! - 0.5 - 0.5 - (k % 3) * 0.4, cz + Math.sin(a) * (w! / 2 + 0.1), 0.5, 0.6 + (k % 3) * 0.4, 0.5, t === 1 ? K.cream : K.rasp, air('sphere')); }
    for (let k = 0; k < 3; k++) { const a = 1.2 + t * 2.1 + k * 0.5, r = w! / 2 + 1.5; put(cx + Math.cos(a) * r, y + 0.5 + k * 0.95, cz + Math.sin(a) * r, 2.4, 0.4, 2.4, K.wafer, so('round')); }
  });
  for (let k = 0; k < 6; k++) { const a = k * 1.047; put(cx + Math.cos(a) * 2.3, 8.4, cz + Math.sin(a) * 2.3, 0.45, 1.5, 0.45, sweets[k]!, so('cyl')); put(cx + Math.cos(a) * 2.3, 9.9, cz + Math.sin(a) * 2.3, 0.3, 0.5, 0.3, K.warm, air('cone', true)); }
  put(cx, 8.4, cz, 1.8, 1.8, 1.8, K.cherry, { shape: 'sphere', glow: true });
  keep.push([cx, cz, 11]);
  for (let k = 0; k < 6; k++) { const a = 2.2 + k * 0.5; floss(cx + Math.cos(a) * 12.5, cz + Math.sin(a) * 12.5, 0.9 + (k % 2) * 0.3, k % 2 ? K.sky : K.rasp); }

  // Somebody dropped theirs: one scoop the size of a house, the cone standing on it, the cherry rolled off.
  const ix = -74, iz = -34;
  put(ix, -0.05, iz, 19, 0.16, 17, K.rasp, air('cyl'));
  mound(put, ix, -0.5, iz, 13, 7.5, 13, K.rasp);
  put(ix + 0.6, 6.6, iz - 0.4, 5.6, 9, 5.6, K.wafer, so('cone'));
  for (let k = 0; k < 4; k++) put(ix + 0.6, 7.4 + k * 1.7, iz - 0.4, 4.9 - k * 1.05, 0.12, 4.9 - k * 1.05, K.caramel, air('cyl'));
  for (let k = 0; k < 14; k++) { const a = k * 2.4, r = 3 + (k % 5) * 0.7, t = r / 6.5; put(ix + Math.cos(a) * r, -0.5 + Math.sqrt(1 - t * t) * 7.5 - 0.05, iz + Math.sin(a) * r, 0.5, 0.16, 0.18, sweets[k % 6]!, air('round')); }
  put(ix + 9.5, -0.3, iz + 5, 2.2, 2.2, 2.2, K.cherry, { shape: 'sphere', glow: true }); put(ix + 9.9, 1.8, iz + 5, 0.12, 1.3, 0.12, K.cocoa, air('cyl'));
  keep.push([ix, iz, 11], [ix + 9.5, iz + 5, 2.5]);

  // On the horizon, past the edge where nobody walks: giant canes, sundae peaks.
  for (let k = 0; k < 9; k++) {
    const a = k * 0.698 + 0.3, reach = 104 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * reach, z = Math.sin(a) * reach, n = rng.int(6, 9), lean = k % 2 ? 1 : -1;
    for (let j = 0; j < n; j++) put(x, -2 + j * 4, z, 2.6, 4.05, 2.6, j % 2 ? K.cherry : K.bone, air('cyl'));
    for (let j = 0; j < 3; j++) put(x + lean * (1.6 + j * 2.2), -2 + n * 4 - j * j * 1.1, z, 2.6, 2.6, 2.6, (n + j) % 2 ? K.cherry : K.bone, air('sphere'));
  }
  for (let k = 0; k < 7; k++) {
    const a = k * 0.898 + 0.75, w = rng.range(26, 40), reach = (106 + w / 2) / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * reach, z = Math.sin(a) * reach, h = rng.range(14, 26);
    put(x, -3, z, w, h, w, [K.cream, K.rasp, K.wafer][k % 3]!, air('dome'));
    put(x, -3 + h * 0.82, z, w * 0.42, h * 0.3, w * 0.42, k % 2 ? K.cocoa : K.cream, air('dome'));
    put(x, -3 + h * 1.08, z, 2.4, 2.4, 2.4, K.cherry, air('sphere', true));
  }
}

/** Topsy-Turvy Mall, the part still switched on: arrows to the fountain, an arcade, vending machines, a staircase of parcels up to the shops, the clock. */
function mallLife(put: Put, keep: Spot[], H: number, F: number): void {
  const rng = new Rng(7782);
  const lights = [K.neonPink, K.neonCyan, K.neonAmber, K.neonLime];
  // From where you arrive to the fountain: lit chevrons in the floor, banners overhead, a directory.
  for (let z = 44; z >= 9; z -= 3.5) for (const e of [-1, 1]) put(e * 0.42, F + 0.02, z + 0.2, 0.8, 0.02, 0.28, K.neonLime, air('box', true));
  [38, 26, 14, -14, -26, -38].forEach((z, n) => {
    put(0, H - 6.5, z, 9, 0.14, 0.14, K.steelDark, air('round'));
    for (const e of [-1, 1]) { put(e * 3, H - 6.5, z, 0.06, 6.5, 0.06, K.steelDark, air('cyl')); put(e * 2.2, H - 12.5, z, 2.6, 6, 0.1, lights[(n + (e > 0 ? 1 : 0)) % 4]!, air('box', (n + (e > 0 ? 1 : 0)) % 2 === 0)); put(e * 2.2, H - 11.9, z, 1.6, 0.9, 0.12, K.cream, air('sphere')); }
  });
  put(-4.6, F, 42, 1.5, 3.2, 0.5, K.steelDark, so('round')); put(-4.6, F + 1, 42.28, 1.2, 1.9, 0.06, K.neonCyan, { glow: true }); put(-4.6, F + 3.2, 42, 1.9, 0.5, 0.7, K.neonAmber, { glow: true, shape: 'round' });
  for (let k = 0; k < 5; k++) put(-5 + (k % 2) * 0.5, F + 1.3 + k * 0.3, 42.32, 0.3, 0.1, 0.02, K.ceiling, air());
  keep.push([-4.6, 42, 2.2]);
  // Vending machines along the wall behind you, lit and humming.
  [-3.3, -1.1, 1.1, 3.3].forEach((x, i) => {
    put(x, F, 60.9, 1.9, 3.4, 1.2, i % 2 ? K.cherry : K.steelDark, so('round'));
    put(x - 0.25, F + 1.1, 60.28, 1.1, 2, 0.06, lights[i]!, { glow: true });
    put(x + 0.65, F + 1.6, 60.28, 0.3, 0.9, 0.06, K.dead); put(x, F + 0.3, 60.28, 1.3, 0.4, 0.06, C.black);
    for (let k = 0; k < 6; k++) put(x - 0.6 + (k % 3) * 0.35, F + 1.5 + Math.floor(k / 3) * 0.8, 60.24, 0.2, 0.4, 0.03, [K.neonAmber, K.cream, K.cherry][(k + i) % 3]!, air('round'));
  });
  // The arcade: two rows of cabinets back to back on their own carpet, a claw machine, air hockey, the sign.
  put(50, F, -9, 15, 0.03, 22, K.mauve, air());
  for (let k = 0; k < 24; k++) put(44 + (k % 4) * 4 + ((k >> 2) % 2) * 2, F + 0.03, -18.5 + (k >> 2) * 3.8, 1.1, 0.01, 1.1, lights[k % 4]!, air(k % 3 ? 'box' : 'cyl'));
  for (let k = 0; k < 6; k++) for (const e of [-1, 1]) {
    const x = 50 + e * 0.55, z = -15.5 + k * 2.6, col = lights[(k + (e > 0 ? 2 : 0)) % 4]!;
    put(x, F, z, 1, 1.5, 1.1, K.licorice, so('round')); put(x - e * 0.1, F + 1.5, z, 0.8, 0.9, 1.1, K.licorice, so('round'));
    put(x + e * 0.52, F + 1.05, z, 0.3, 0.12, 1, K.steelDark, air('round')); put(x + e * 0.3, F + 1.5, z, 0.06, 0.6, 0.8, col, air('box', true));
    put(x - e * 0.1, F + 2.4, z, 0.84, 0.36, 1.14, col, { glow: true, shape: 'round' });
    for (const s of [-0.2, 0.2]) put(x + e * 0.56, F + 1.17, z + s, 0.1, 0.1, 0.1, [K.cherry, K.lemon][s > 0 ? 1 : 0]!, air('sphere'));
  }
  put(45.5, F, -17, 1.5, 0.9, 1.5, K.cherry, so('round')); put(45.5, F + 0.9, -17, 1.4, 1.5, 1.4, K.glass); put(45.5, F + 2.4, -17, 1.5, 0.3, 1.5, K.cherry, so('round'));
  for (let k = 0; k < 5; k++) put(45.1 + (k % 3) * 0.4, F + 0.9, -17.3 + (k % 2) * 0.5, 0.36, 0.36, 0.36, lights[k % 4]!, air('sphere'));
  put(55, F, -3.5, 1.6, 0.95, 2.8, K.steelDark, so('round')); put(55, F + 0.95, -3.5, 1.4, 0.04, 2.6, K.neonCyan, air('box', true)); put(55, F + 0.99, -3.8, 0.24, 0.05, 0.24, K.cherry, air('cyl'));
  for (const z of [-14, -8]) put(56, F, z, 0.9, 0.5, 0.9, K.cherry, so('cyl'));
  neon(rng, facing(put, 50, 2.6, 0, 1), 6, 1.7, F + 4.4, 0, 1.3, 1.6, K.neonPink, 0.8);
  for (const x of [44, 56]) put(x, F, 2.6, 0.3, 6.2, 0.3, K.steelDark, so('cyl'));
  put(50, F + 4.1, 2.6, 12.3, 0.2, 0.2, K.steelDark, air('round'));
  keep.push([50, -9, 12], [50, 2, 8]);
  // Parcels, drifting like the slabs do: a second way up to the shop fronts, from by the anchor store.
  for (let k = 0; k < 15; k++) {
    const x = 11 - k * 2.3, z = -43.6 - k * 0.33, y = F + (k ? k * 1.14 - 0.5 : 0), col = [K.cherry, K.murk, K.lemon, K.mauve][k % 4]!;
    put(x, y, z, 2.1, k ? 0.9 : 1, 2.1, col, so('round'));
    put(x, y + (k ? 0.9 : 1), z, 0.3, 0.02, 2.14, K.cream, air()); put(x, y + (k ? 0.9 : 1), z, 2.14, 0.02, 0.3, K.cream, air());
    if (k < 3) keep.push([x, z, 2.4]);
  }
  put(12.6, F, -41.4, 1.2, 0.7, 1.2, K.lemon, so('round')); put(9.2, F, -46.2, 0.9, 0.9, 0.9, K.murk, so('round'));
  // The clock over the anchor store, which is right twice a day everywhere except here.
  put(0, F + 12.2, -61.3, 7.4, 7.4, 0.3, K.steelDark, air('sphere')); put(0, F + 12.5, -61.2, 6.8, 6.8, 0.3, K.lamp, air('sphere', true));
  put(0, F + 15.9, -61, 0.3, 2.6, 0.1, K.licorice, air()); put(1, F + 15.75, -61, 2, 0.3, 0.1, K.licorice, air());
  for (let k = 0; k < 12; k++) put(Math.sin(k * 0.5236) * 3, F + 15.75 + Math.cos(k * 0.5236) * 3, -61, 0.3, 0.3, 0.1, K.licorice, air('sphere'));
  // Balloons that outlived the sale, one bunch to a kiosk roof corner; the floor robots still doing their rounds.
  ([[-34, -6], [30, -40], [-30, 42], [36, 34], [0, -36], [14, 30]] as const).forEach(([x, z], i) => {
    for (let k = 0; k < 3; k++) { put(x + 2 + k * 0.35, F + 5.6 + k * 0.6, z - 2 + (k % 2) * 0.4, 0.7, 0.85, 0.7, lights[(i + k) % 4]!, air('sphere', k === 1)); put(x + 2 + k * 0.35, F + 3.65, z - 2 + (k % 2) * 0.4, 0.03, 1.95 + k * 0.6, 0.03, K.lamp, air('cyl')); }
  });
  for (const [x, z] of [[-10, 30], [12, 12], [-16, -12], [34, 10], [-44, 16], [20, -52], [-8, 54], [40, -26]] as const) { put(x, F, z, 0.7, 0.16, 0.7, K.steelDark, air('cyl')); put(x, F + 0.16, z + 0.2, 0.12, 0.04, 0.12, K.neonLime, air('cyl', true)); put(x, F + 0.005, z - 3, 0.5, 0.01, 5.4, K.tileDark, air()); }
  // Planters round the pillars nearest the door, with whatever grows without light.
  for (const [x, z] of [[-24, 30], [24, 30]] as const) for (let k = 0; k < 6; k++) {
    const a = k * 1.047, px = x + Math.cos(a) * 2.1, pz = z + Math.sin(a) * 2.1;
    put(px, F, pz, 0.9, 0.5, 0.9, K.terracotta, so('cyl')); put(px, F + 0.5, pz, 0.24, 0.5 + (k % 3) * 0.2, 0.24, K.bone, air('cyl')); put(px, F + 0.9 + (k % 3) * 0.2, pz, 0.4, 0.3, 0.4, [K.neonCyan, K.neonPink, K.neonLime][k % 3]!, air('dome', true));
  }
}

/** Low-Gravity Moon, the part somebody is still working: a dish tower to climb, a drill and its ore line, standing stones in a crater, rocks that never came down, a lookout on the highest of them. */
function moonLife(put: Put, gy: (x: number, z: number) => number, keep: Spot[]): void {
  // The big ear: half-decks zigzag up inside four legs to the dish.
  const tx = -56, tz = -50, tg = gy(tx, tz) - 0.3;
  for (const sx of [-3.4, 3.4]) for (const sz of [-3.4, 3.4]) { put(tx + sx, tg, tz + sz, 0.7, 20.3, 0.7, K.steel, so('cyl')); put(tx + sx, tg, tz + sz, 1.6, 0.5, 1.6, K.steelDark, so('cyl')); }
  for (let k = 0; k < 6; k++) {
    put(tx + (k % 2 ? 1.75 : -1.75), tg + 3 + k * 3.1, tz, 3.6, 0.4, 7.4, k % 2 ? K.hull : K.steelDark, so('round'));
    for (const sz of [-3.4, 3.4]) put(tx, tg + 4.4 + k * 3.1, tz + sz, 6.8, 0.12, 0.12, K.steel, air('round'));
    for (const sx of [-3.4, 3.4]) put(tx + sx, tg + 4.4 + k * 3.1, tz, 0.12, 0.12, 6.8, K.steel, air('round'));
  }
  put(tx, tg + 20.3, tz, 9, 0.5, 9, K.steelDark, so('round'));
  put(tx, tg + 20.8, tz, 1.4, 2.6, 1.4, K.steel, so('cyl'));
  put(tx, tg + 23.4, tz, 15, 0.6, 15, K.hull, so('cyl')); put(tx, tg + 24, tz, 16, 0.18, 16, K.steel, air('cyl')); put(tx, tg + 24.02, tz, 13.6, 0.18, 13.6, K.rockPale, air('cyl'));
  for (let k = 0; k < 3; k++) put(tx + Math.cos(k * 2.094) * 3.2, tg + 24, tz + Math.sin(k * 2.094) * 3.2, 0.16, 4.6, 0.16, K.steel, air('cyl'));
  put(tx, tg + 28.4, tz, 1.3, 1, 1.3, K.steelDark, so('cyl')); put(tx, tg + 29.4, tz, 0.7, 0.7, 0.7, K.beacon, { shape: 'sphere', glow: true });
  put(tx + 6, tg + 0.1, tz + 5, 3.2, 2.4, 2.4, K.hull, so('round')); put(tx + 6, tg + 1.2, tz + 6.22, 1.6, 0.7, 0.06, K.warm, air('box', true)); put(tx + 4.6, tg + 2.5, tz + 5, 0.1, 2.2, 0.1, K.steel, air('cyl'));
  keep.push([tx, tz, 9], [tx + 6, tz + 5, 3.5]);

  // The drill, its hopper, and the ore line down to the airlock.
  const dx = 26, dz = -27, dg = gy(dx, dz) - 0.2;
  for (const sx of [-2.2, 2.2]) for (const sz of [-2.2, 2.2]) put(dx + sx, dg, dz + sz, 0.5, 13, 0.5, K.steel, so('cyl'));
  for (const y of [4, 8.4]) put(dx, dg + y, dz, 5.2, 0.4, 5.2, K.steelDark, so('round'));
  put(dx, dg + 12.6, dz, 3.4, 1.8, 3.4, K.steelDark, so('round')); put(dx, dg + 14.4, dz, 0.5, 0.5, 0.5, K.beacon, gh('sphere', true));
  put(dx, dg - 1, dz, 0.9, 13.6, 0.9, K.isotope, { shape: 'cyl', glow: true });
  put(dx, dg, dz, 3, 0.5, 3, K.rockDark, so('cyl'));
  for (let k = 0; k < 3; k++) put(dx - 3.4, dg + 0.9 + k * 1.05, dz - 1 + k * 0.9, 1.6, 0.3, 1.2, K.steel, so('round')); // the way up to the first deck
  put(dx + 7, dg, dz + 1, 3.2, 2.6, 3.2, K.hull, so('round')); put(dx + 7, dg + 2.6, dz + 1, 2.6, 0.5, 2.6, K.isotope, { shape: 'dome', glow: true });
  put(dx + 3.8, dg + 1.9, dz + 0.6, 4.4, 0.45, 1.3, K.steelDark, so('round'));
  for (const [ox, oz, s] of [[-5, 4, 2.6], [-6.5, 1.2, 1.8], [-3.4, 6.2, 1.5], [9.5, 4.5, 2.2]] as const) { put(dx + ox, gy(dx + ox, dz + oz) - 0.3, dz + oz, s * 1.3, s * 0.7, s * 1.2, K.rockDark, so('round')); put(dx + ox + 0.2, gy(dx + ox, dz + oz) + s * 0.4 - 0.2, dz + oz, s * 0.45, s * 0.3, s * 0.45, K.isotope, air('round', true)); }
  for (const [mx, mz] of [[dx - 6, dz - 5], [dx + 9, dz - 5]] as const) { put(mx, gy(mx, mz), mz, 0.3, 6, 0.3, K.steel, so('cyl')); put(mx, gy(mx, mz) + 6, mz + 0.3, 1.3, 0.5, 0.7, K.warm, gh('round', true)); }
  const line = [[dx + 9, dz + 3], [44, -18], [57, -16]] as const;
  along(line, 1.6, (x, z, ux, uz, i) => {
    for (const e of [-0.5, 0.5]) put(x - uz * e, gy(x, z) + 0.02, z + ux * e, 0.14 + Math.abs(ux) * 1.5, 0.08, 0.14 + Math.abs(uz) * 1.5, K.steel, air());
    if (i % 2 === 0) put(x, gy(x, z), z, 0.3 + Math.abs(uz) * 1.3, 0.06, 0.3 + Math.abs(ux) * 1.3, K.rockDark, air());
    if (i === 4 || i === 9 || i === 15) { put(x, gy(x, z) + 0.2, z, 1.9, 0.9, 1.3, K.foil, so('round')); put(x, gy(x, z) + 1, z, 1.5, 0.45, 1, K.isotope, { shape: 'dome', glow: i === 9, ghost: false }); keep.push([x, z, 2]); }
  });
  keep.push([dx, dz, 6], [dx + 7, dz + 1, 3], [dx - 5, dz + 4, 3]);

  // Standing stones at the bottom of the crater nobody made a map of. They were here first.
  const sx0 = 50, sz0 = -55;
  for (let k = 0; k < 7; k++) {
    const a = k * 0.898 + 0.3, x = sx0 + Math.cos(a) * 7.5, z = sz0 + Math.sin(a) * 7.5, g = gy(x, z) - 0.5, h = 4.6 + (k % 3) * 1.1, wide = Math.abs(Math.cos(a)) < 0.7;
    put(x, g, z, wide ? 1.9 : 1, h, wide ? 1 : 1.9, K.licorice, so('round'));
    put(x - Math.cos(a) * 0.5, g + h * 0.45, z - Math.sin(a) * 0.5, wide ? 0.5 : 0.08, 1.3, wide ? 0.08 : 0.5, K.neonCyan, air('round', true));
    if (k % 3 === 0) put(x, g + h, z, wide ? 2.6 : 1.3, 0.6, wide ? 1.3 : 2.6, K.licorice, so('round'));
  }
  const sg = gy(sx0, sz0);
  put(sx0, sg - 0.2, sz0, 3.4, 0.7, 3.4, K.rockDark, so('cyl')); put(sx0, sg + 0.5, sz0, 2.6, 0.06, 2.6, K.neonCyan, air('cyl', true));
  put(sx0, sg + 2.2, sz0, 1.5, 1.5, 1.5, K.isotope, { shape: 'sphere', glow: true });
  keep.push([sx0, sz0, 10]);

  // Rocks that never came down: a stair of them from near the arrival to the lookout.
  const drift = [[9, 50, 2.2], [13.5, 47, 4.6], [18.5, 46, 7.2], [23, 48.5, 9.8], [27, 52, 12.4], [31.5, 54, 15], [36.5, 53, 17.6]] as const;
  drift.forEach(([x, z, y], i) => {
    put(x, y, z, 3.2 - (i % 2) * 0.5, 0.9, 3 - (i % 3) * 0.3, i % 2 ? K.rock : K.rockPale, so('round'));
    put(x + 0.2, y - 0.7, z - 0.1, 1.9, 0.75, 1.7, K.rockDark, so('dome'));
  });
  put(43, 19.6, 50, 9, 1.5, 7.4, K.rockDark, so('round')); put(43, 18, 50, 6, 1.7, 5, K.rock, so('round')); put(43.4, 16.6, 50.2, 3, 1.5, 2.6, K.rockDark, so('round'));
  put(45.6, 21.1, 51.6, 0.12, 1.3, 0.12, K.steel, air('cyl')); put(45.6, 22.3, 51.3, 0.5, 0.5, 1.9, K.hull, so('round')); put(45.6, 22.4, 50.3, 0.56, 0.3, 0.12, K.glass, air('cyl'));
  put(41.4, 21.1, 48.2, 2.2, 0.5, 0.7, K.steelDark, so('round'));
  put(46.6, 21.1, 47.4, 0.14, 3.4, 0.14, K.steel, air('cyl')); put(46.6, 24.5, 47.4, 0.5, 0.5, 0.5, K.beacon, air('sphere', true));
  put(40, 21.1, 52.4, 0.9, 0.6, 0.7, K.cherry, so('round')); put(40, 21.7, 52.4, 0.94, 0.1, 0.74, K.hull, air('round'));
  for (const [x, z, y, s] of [[-30, 70, 9, 4], [22, 78, 14, 5], [58, 66, 24, 3.5], [-58, 20, 20, 4.5], [8, -6, 26, 4], [80, 8, 16, 5], [-10, -64, 13, 4.2], [64, -66, 22, 3.6]] as const) {
    put(x, y, z, s * 1.4, s * 0.7, s * 1.2, K.rock, so('round')); put(x + 0.3, y - s * 0.4, z, s * 0.8, s * 0.5, s * 0.7, K.rockDark, so('dome'));
  }
  keep.push([9, 50, 2.6], [13.5, 47, 2.2]);

  // The scarecrow by the lawn chair (for the meteors), and the buggy's tracks home.
  put(-22.5, gy(-22.5, 18), 18, 0.1, 1.5, 0.1, K.steel, air('cyl')); put(-22.5, gy(-22.5, 18) + 0.9, 18, 0.75, 0.8, 0.45, K.hull, so('round'));
  put(-22.5, gy(-22.5, 18) + 1.7, 18, 0.6, 0.6, 0.6, K.glass, so('sphere')); put(-22.5, gy(-22.5, 18) + 1.3, 18, 1.9, 0.14, 0.14, K.hull, air('round'));
  keep.push([-22.5, 18, 1.6]);
  along([[55, -11], [30, -2], [4, 9], [-4, 14]], 1.3, (x, z, ux, uz) => {
    for (const e of [-0.95, 0.95]) put(x - uz * e, gy(x - uz * e, z + ux * e) + 0.01, z + ux * e, 0.34 + Math.abs(ux) * 0.5, 0.03, 0.34 + Math.abs(uz) * 0.5, K.rockDark, air());
  });
  // Relay masts out on the plain past the edge, for the look of the horizon.
  for (let k = 0; k < 8; k++) {
    const a = k * 0.785 + 0.2, reach = 108 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * reach, z = Math.sin(a) * reach, h = 26 + (k % 3) * 9;
    put(x, -2, z, 0.8, h, 0.8, K.steel, air('cyl')); put(x, -2 + h, z, 1.6, 1.6, 1.6, K.beacon, air('sphere', true));
    for (let j = 1; j < 4; j++) put(x, -2 + (h * j) / 4, z, 5 - j, 0.3, 0.3, K.steel, air('round'));
  }
}

/** Soft cat-world pastels. */
const P = {
  pink: 0xf4b6c8, rose: 0xe58fab, lilac: 0xc9b6e8, mint: 0xb3e2cd, butter: 0xf5e2a0, peach: 0xf6c4a2, sky: 0x9fcbe6, cream: 0xfbf1e2,
  box: 0xcf9f66, boxDark: 0xa57946, tape: 0xe3c48c, sisal: 0xd9c08c, sisalDark: 0xb39663, carpet: 0xa9a4d6, carpetDark: 0x8a85bd,
  bowlBlue: 0x7ea8e2, bowlPink: 0xe7889f, milk: 0x8fd0ea, kibble: 0xb0743f, kibbleDark: 0x8a5530, rock: 0xb7c3d0, rockDark: 0x93a2b3,
  grey: 0xa8a4b0, nose: 0xe57a98, leaf: 0x7fc79a, sun: 0xfff1b0, frame: 0xfbf6ee, curtain: 0xb9a6e0, ink: 0x3a3346,
} as const;

/**
 * Cat World: everything a cat could want, at the size a cat sees it. A cat tree you climb by its spiral of pads to a bed at
 * the top, scratching posts, cardboard boxes big enough to walk into, yarn balls, a water bowl you wade into and a food bowl
 * you can stand on, fish-shaped rocks, paw prints leading everywhere, a hill with ears, and a sunny window sill to nap on.
 * The arrival is at the south (+z) end; the mat west of it is where the small cats wait (CAT_MAT).
 */
function buildCat(b: Block[], rng: Rng): void {
  const o = DIMENSIONS[3]!, put = putter(b, o);
  const keep: Spot[] = [[0, 60, 9], [-6, 66, 3], [5, 56, 4], [CAT_MAT.x - o.x, CAT_MAT.z - o.z, CAT_MAT.r + 1]];
  const wet = (): Partial<Block> => { const e = air('cyl'); e.tag = 'water'; return e; };
  /** A ball you cannot walk into: a round skin and stacked discs just inside it. */
  const ball = (cx: number, cz: number, dia: number, color: number, band: number): void => {
    put(cx, 0, cz, dia, dia, dia, color, air('sphere'));
    const n = Math.max(6, Math.ceil(dia / 0.4));
    for (let k = 0; k < n; k++) {
      const rr = Math.sqrt(Math.max(0, 1 - (2 * ((k + 0.5) / n) - 1) ** 2));
      put(cx, (k / n) * dia, cz, dia * rr, dia / n, dia * rr, color, so('cyl'));
    }
    for (const t of [0.22, 0.4, 0.6, 0.78]) { const rr = Math.sqrt(1 - (2 * t - 1) ** 2); put(cx, t * dia - 0.12, cz, dia * rr + 0.06, 0.24, dia * rr + 0.06, band, air('cyl')); }
  };
  /** A cat's ear: a solid cone (it collides as its box, high on a hill where nobody stands at its corners). */
  const peak = (cx: number, y0: number, cz: number, w: number, h: number, d: number, color: number): void => {
    put(cx, y0, cz, w, h, d, color, so('cone'));
  };
  /** A paw print: the big pad and four toes, flat on the ground, pointing along (dx, dz). */
  const paw = (x: number, z: number, dx: number, dz: number, s: number, color: number): void => {
    put(x, 0.01, z, 1.0 * s, 0.02, 0.9 * s, color, air('sphere'));
    for (const [u, v] of [[-0.55, 0.55], [-0.2, 0.85], [0.2, 0.85], [0.55, 0.55]] as const) put(x + (u * dz + v * dx) * s, 0.012, z + (-u * dx + v * dz) * s, 0.36 * s, 0.02, 0.36 * s, color, air('sphere'));
  };
  /** Paw prints walking from a to b, left and right in turn. */
  const trail = (pts: readonly (readonly [number, number])[], color: number): void => {
    along(pts, 2.3, (x, z, ux, uz, i) => { const side = i % 2 ? 0.55 : -0.55; paw(x + uz * side, z - ux * side, ux, uz, 1.1, color); });
  };
  /** A cardboard box big enough to walk into: open top with its flaps folded out, a doorway cut in the front. */
  const cardboard = (cx: number, cz: number, fx: number, fz: number, w: number, d: number, h: number): void => {
    const at = facing(put, cx, cz, fx, fz), t = 0.3, door = Math.min(3, w - 2), side = (w - door) / 2;
    at(0, 0, -d / 2 + t / 2, w, h, t, P.box);
    for (const s of [-1, 1]) at(s * (w / 2 - t / 2), 0, 0, t, h, d - 2 * t, P.box);
    for (const s of [-1, 1]) at(s * (door / 2 + side / 2), 0, d / 2 - t / 2, side, h, t, P.box);
    at(0, 3.2, d / 2 - t / 2, door, h - 3.2, t, P.box);
    at(0, h, -d / 2 - d * 0.22, w, 0.1, d * 0.44, P.boxDark, so('box')); at(0, h, d / 2 + d * 0.22, w, 0.1, d * 0.44, P.boxDark, so('box'));
    for (const s of [-1, 1]) at(s * (w / 2 + w * 0.2), h, 0, w * 0.4, 0.1, d, P.boxDark, so('box'));
    at(0, h - 0.4, d / 2 + 0.01, door + 0.6, 0.5, 0.02, P.tape, air()); at(0, h - 0.6, -d / 2 - 0.01, 1.2, 0.8, 0.02, P.tape, air());
    for (const s of [-1, 1]) at(s * w * 0.25, 0.02, 0, 1.6, 0.04, 1.1, s > 0 ? P.cream : P.pink, air('round')); // a blanket and somebody's sock inside
    keep.push([cx, cz, Math.max(w, d) * 0.75]);
  };
  /** A bowl the size of a pond. Water: a rim of posts under a round skin you wade through. Food: solid, heaped with kibble. */
  const bowl = (cx: number, cz: number, r: number, h: number, color: number, water: boolean): void => {
    const skin = (): Partial<Block> => (water ? wet() : air('cyl'));
    put(cx, 0, cz, 2 * r + 1.2, 0.2, 2 * r + 1.2, dim2(color), air('cyl')); // the foot ring
    put(cx, 0, cz, 2 * r, h, 2 * r, color, skin());
    put(cx, h - 0.32, cz, 2 * r + 0.1, 0.26, 2 * r + 0.1, P.cream, skin()); // the white band under the rim
    const rr = r - 0.75, n = Math.ceil((2 * Math.PI * rr) / 0.9);
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; put(cx + Math.cos(a) * rr, 0, cz + Math.sin(a) * rr, 1.0, h, 1.0, color, so('box')); }
    if (water) {
      put(cx, h, cz, 2 * r - 1.0, 0.03, 2 * r - 1.0, P.milk, { ...wet(), glow: false });
      put(cx - r + 2.2, 0, cz, 1.6, 0.7, 2.4, color, so('round')); // a ledge inside, to climb out by
    } else {
      mound(put, cx, h - 0.6, cz, 2 * r - 0.9, 1.4, 2 * r - 0.9, P.kibble);
      for (let k = 0; k < 18; k++) { const a = k * 2.4, q = Math.sqrt((k + 0.5) / 18) * (r - 1.6); put(cx + Math.cos(a) * q, h + 0.55 - (q / r) * 0.6, cz + Math.sin(a) * q, 0.7, 0.4, 0.6, k % 3 ? P.kibble : P.kibbleDark, gh('round')); }
    }
    keep.push([cx, cz, r + 2]);
  };
  /** A round cat bed: a soft rim you hop over and a puffed cushion inside it. */
  const bed = (cx: number, cz: number, r: number, rim: number, cushion: number): void => {
    put(cx, 0, cz, 2 * r, 0.8, 2 * r, rim, air('cyl'));
    put(cx, 0.5, cz, 2 * r + 0.08, 0.16, 2 * r + 0.08, dim2(rim), air('cyl'));
    const rr = r - 0.6, n = Math.ceil((2 * Math.PI * rr) / 0.9);
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; put(cx + Math.cos(a) * rr, 0, cz + Math.sin(a) * rr, 0.9, 0.8, 0.9, rim, so('box')); }
    mound(put, cx, 0, cz, 2 * r - 1.6, 1.0, 2 * r - 1.6, cushion);
    keep.push([cx, cz, r + 1.5]);
  };
  /** A rock shaped like a fish, lying on its side: a body, a tail, a fin and one eye. Pointing along +x when fx is 1. */
  const fish = (cx: number, cz: number, fx: 1 | -1, s: number): void => {
    mound(put, cx, -0.2, cz, 6 * s, 2.6 * s, 3 * s, P.rock);
    put(cx - fx * 3.4 * s, 0, cz, 1.6 * s, 2.4 * s, 0.7 * s, P.rockDark, so('prismZ'));
    put(cx - fx * 0.4 * s, 2.0 * s, cz, 1.6 * s, 0.8 * s, 0.3 * s, P.rockDark, gh('prismZ'));
    for (const e of [-1, 1]) put(cx + fx * 2.0 * s, 1.0 * s, cz + e * 1.18 * s, 0.4 * s, 0.4 * s, 0.1 * s, P.ink, air('sphere'));
    for (const e of [-1, 1]) put(cx + fx * 1.2 * s, 0.6 * s, cz + e * 1.3 * s, 0.1 * s, 1.2 * s, 0.06 * s, P.rockDark, air()); // the gill line
    keep.push([cx, cz, 4.5 * s]);
  };

  // --- The arrival: a cat-faced arch over the paw path, the waiting mat for the small cats to the west ------------------
  for (const s of [-1, 1]) { put(s * 4.6, 0, 46, 0.9, 6.4, 0.9, P.sisal, so('cyl')); put(s * 4.6, 0, 46, 1.6, 0.4, 1.6, P.carpet, so('cyl')); }
  put(0, 6.2, 46, 10.6, 1.1, 1.1, P.pink, so('round'));
  put(0, 6.8, 46, 3.2, 2.8, 1.2, P.cream, so('sphere'));
  for (const s of [-1, 1]) { put(s * 1.0, 8.6, 46, 1.2, 1.3, 0.5, P.cream, gh('cone')); put(s * 1.0, 8.7, 46.28, 0.6, 0.8, 0.1, P.pink, air('cone')); put(s * 0.6, 8.1, 46.62, 0.36, 0.5, 0.06, P.ink, air('sphere')); }
  put(0, 7.6, 46.64, 0.4, 0.3, 0.06, P.nose, air('sphere'));
  for (const s of [-1, 1]) for (const k of [-1, 1]) put(s * 1.7, 7.6 + k * 0.15, 46.64, 1.4, 0.05, 0.04, P.ink, air());
  const mx = CAT_MAT.x - o.x, mz = CAT_MAT.z - o.z;
  put(mx, 0.01, mz, 10, 0.03, 10, P.lilac, air('cyl')); put(mx, 0.02, mz, 8.4, 0.03, 8.4, P.cream, air('cyl'));
  paw(mx, mz - 0.6, 0, -1, 3.2, P.lilac);
  for (let k = 0; k < 6; k++) { const a = k * 1.047 + 0.5; put(mx + Math.cos(a) * 7.4, 0, mz + Math.sin(a) * 7.4, 1.8, 0.5, 1.4, [P.pink, P.mint, P.butter][k % 3]!, so('round')); } // cushions round the mat

  // --- The cat tree: a sisal trunk, four carpeted decks, a spiral of pads up the outside, a bed at the top ------------
  const tx = 0, tz = -10;
  put(tx, 0, tz, 4.4, 0.6, 4.4, P.carpetDark, so('round'));
  put(tx, 0, tz, 2.0, 24.4, 2.0, P.sisal, so('cyl'));
  for (let y = 1; y < 24; y += 1.4) put(tx, y, tz, 2.06, 0.12, 2.06, P.sisalDark, air('cyl'));
  for (const y of [6.4, 12.4, 18.4, 24.4]) { put(tx, y - 0.5, tz, 5, 0.5, 5, P.carpet, so('round')); put(tx, y - 0.56, tz, 5.1, 0.1, 5.1, P.carpetDark, air('round')); }
  for (let i = 0; i < 24; i++) {
    const a = 1.6 + i * 0.75, top = 0.4 + i;
    put(tx + Math.cos(a) * 3.6, top - 0.4, tz + Math.sin(a) * 3.6, 2.2, 0.4, 2.2, i % 2 ? P.carpet : P.lilac, so('round'));
    put(tx + Math.cos(a) * 2.6, top - 0.6, tz + Math.sin(a) * 2.6, 0.3, 0.3, 0.3, P.sisalDark, air('cyl'));
  }
  put(tx, 24.4, tz, 4.2, 0.9, 4.2, P.pink, so('round')); put(tx, 24.8, tz, 3.0, 0.2, 3.0, P.cream, air('cyl')); // the bed at the top, sunk in
  put(tx + 2.2, 17.9, tz, 0.08, 3.4, 0.08, P.ink, air('cyl')); put(tx + 2.2, 16.6, tz, 1.0, 1.0, 1.0, P.rose, gh('sphere')); // a pompom on a string
  put(tx - 2.2, 11.9, tz + 0.5, 0.08, 2.6, 0.08, P.ink, air('cyl')); put(tx - 2.2, 11.3, tz + 0.5, 0.8, 0.6, 0.8, P.butter, gh('sphere'));
  keep.push([tx, tz, 7.5]);

  // --- Scratching posts, the condo, and the window-sill plateau with the sun coming in ---------------------------------
  for (const [x, z, h, c] of [[-24, 30, 8, P.mint], [24, 26, 10, P.pink], [-40, -36, 7, P.butter], [30, -54, 9, P.lilac]] as const) {
    put(x, 0, z, 3.2, 0.4, 3.2, c, so('round')); put(x, 0.4, z, 1.3, h, 1.3, P.sisal, so('cyl'));
    for (let y = 1; y < h; y += 0.9) put(x, y, z, 1.36, 0.1, 1.36, P.sisalDark, air('cyl'));
    put(x, h + 0.4, z, 2.8, 0.45, 2.8, c, so('round'));
    put(x + 1.0, h - 1.4, z, 0.06, 2.0, 0.06, P.ink, air('cyl')); put(x + 1.0, h - 1.9, z, 0.7, 0.7, 0.7, P.rose, air('sphere'));
    keep.push([x, z, 3]);
  }
  // The sill: a long white plateau under a window as tall as a house, sun lying across it in squares.
  const wx0 = 54, wx1 = 71, wz0 = -46, wz1 = -14, wh = 4;
  put((wx0 + wx1) / 2, 0, (wz0 + wz1) / 2, wx1 - wx0, wh, wz1 - wz0, P.frame);
  put((wx0 + wx1) / 2, wh - 0.3, wz1 + 0.06, wx1 - wx0, 0.3, 0.12, P.cream, air());
  for (let k = 0; k < 10; k++) put(wx0 - 0.3 - k * 0.6, 0, -36, 0.6, wh - 0.4 - k * 0.4, 4, P.carpet, so('box')); // the steps up
  put(wx1 + 0.4, wh, (wz0 + wz1) / 2, 0.6, 22, wz1 - wz0, P.sun, { glow: true });
  for (const z of [wz0 + 0.5, (wz0 + wz1) / 2, wz1 - 0.5]) put(wx1, wh, z, 1.2, 22, 1.0, P.frame);
  for (const y of [wh + 7, wh + 14.5, wh + 22]) put(wx1, y - 0.5, (wz0 + wz1) / 2, 1.2, 1.0, wz1 - wz0, P.frame);
  for (const z of [wz0 - 1.4, wz1 + 1.4]) put(wx1 - 0.6, 0, z, 2.2, wh + 22, 1.6, P.curtain, so('round'));
  for (const [x, z] of [[58, -40], [64, -32], [58, -24], [66, -20]] as const) put(x, wh + 0.01, z, 5.2, 0.02, 5.2, 0xfff6c8, air('box', true));
  for (const [x, z] of [[48, -36], [46, -26]] as const) put(x, 0.012, z, 4, 0.02, 5, 0xfff6c8, air('box', true));
  put(60, wh, -42, 4.4, 0.8, 3.2, P.peach, so('round')); put(60, wh + 0.8, -42, 3.6, 0.2, 2.4, P.cream, air('round')); // a bed in the sun
  put(67, wh, -18, 1.6, 1.4, 1.6, P.bowlPink, so('cyl')); put(67, wh + 1.4, -18, 2.6, 2.2, 2.6, P.leaf, so('sphere')); // catnip in a pot
  keep.push([62, -30, 20], [49, -36, 4]);

  // --- The hill with ears, at the far end ---------------------------------------------------------------------------
  mound(put, 0, -0.4, -72, 36, 7.4, 22, P.peach);
  for (const s of [-1, 1]) { peak(s * 9.5, 4.2, -72, 9, 11, 5, P.peach); put(s * 9.5, 4.6, -69.4, 5, 7.2, 0.8, P.pink, gh('cone')); }
  put(0, 2.2, -61.6, 2.4, 1.6, 1.2, P.nose, gh('sphere'));
  for (const s of [-1, 1]) put(s * 6, 3.6, -62.6, 2.2, 2.4, 0.8, P.ink, gh('sphere'));
  mound(put, -64, -0.4, -58, 18, 4, 12, P.butter);
  for (const s of [-1, 1]) peak(-64 + s * 4.8, 2.2, -58, 5, 6, 3, P.butter);
  keep.push([0, -72, 20], [-64, -58, 11]);

  // --- Bowls, boxes, yarn, fish -----------------------------------------------------------------------------------------
  bowl(-30, -14, 7, 1.4, P.bowlBlue, true);
  bowl(-14, -26, 5.5, 1.3, P.bowlPink, false);
  cardboard(-38, 16, 0, 1, 9, 6, 5);
  cardboard(-54, 2, 1, 0, 6, 5, 4.2);
  cardboard(36, 44, -1, 0, 7, 6, 4.6);
  for (const [x, z, dia, c, band] of [[24, 6, 5, P.pink, P.rose], [-18, -46, 3.6, P.mint, P.leaf], [48, 60, 6, P.butter, P.peach], [-58, -30, 4.2, P.lilac, P.carpetDark], [14, -34, 3, P.sky, P.bowlBlue]] as const) {
    ball(x, z, dia, c, band);
    keep.push([x, z, dia * 0.6 + 1]);
  }
  trail([[24, 8.5], [20, 14], [15, 15], [11, 20]], P.rose); // a strand of the pink one, pulled out across the grass
  for (const [x, z, r, rim, c] of [[-46, 46, 3.6, P.lilac, P.cream], [18, 64, 3, P.mint, P.pink], [44, 6, 4, P.peach, P.cream], [-70, -10, 3.4, P.sky, P.butter], [40, -70, 3.8, P.pink, P.cream], [-30, -64, 3.2, P.butter, P.lilac], [72, 52, 3.4, P.lilac, P.mint]] as const) bed(x, z, r, rim, c);
  cardboard(-70, 64, 0, -1, 7, 5, 4.4); cardboard(56, -68, 0, 1, 8, 6, 5); cardboard(-22, -80, 0, 1, 6, 5, 4);
  for (const [x, z, dia, c, band] of [[-76, 22, 5, P.peach, P.rose], [80, -2, 4.6, P.mint, P.leaf], [-36, 70, 3.4, P.pink, P.rose]] as const) { ball(x, z, dia, c, band); keep.push([x, z, dia * 0.6 + 1]); }
  for (const [x, z, h, c] of [[-74, -78, 9, P.pink], [78, 78, 8, P.mint]] as const) {
    put(x, 0, z, 3.2, 0.4, 3.2, c, so('round')); put(x, 0.4, z, 1.3, h, 1.3, P.sisal, so('cyl'));
    for (let y = 1; y < h; y += 0.9) put(x, y, z, 1.36, 0.1, 1.36, P.sisalDark, air('cyl'));
    put(x, h + 0.4, z, 2.8, 0.45, 2.8, c, so('round')); keep.push([x, z, 3]);
  }
  fish(16, -46, 1, 1); fish(-62, 36, -1, 1.2); fish(70, 22, -1, 0.9); fish(-8, 30, 1, 0.7);

  // --- Paw prints from the arch to everything worth seeing -------------------------------------------------------------
  trail([[0, 54], [0, 40], [1, 24], [2, 4]], P.rose);
  trail([[3, -4], [16, -12], [32, -22], [44, -34]], P.lilac);
  trail([[-4, -14], [-14, -16], [-21, -15]], P.bowlBlue);
  trail([[-2, 4], [-14, 10], [-30, 14], [-36, 11]], P.carpetDark);
  trail([[0, -16], [0, -40], [0, -58]], P.rose);

  // --- What is lying about: cushions, toy mice, feather wands, bells, catnip, soft patches of colour --------------------
  const soft = [P.pink, P.mint, P.butter, P.lilac, P.peach, P.sky];
  scatter(rng, 14, 80, keep, 2.2, (x, z, i) => put(x, 0, z, 2.6, 0.7, 2.2, soft[i % soft.length]!, so('round')));
  scatter(rng, 12, 80, keep, 1.6, (x, z, i) => {
    const f = i % 2 ? 1 : -1;
    put(x, 0, z, 1.6, 0.9, 1.0, P.grey, so('round')); put(x + f * 0.8, 0.3, z, 0.5, 0.4, 0.5, P.grey, gh('sphere'));
    for (const e of [-0.3, 0.3]) put(x + f * 0.45, 0.8, z + e, 0.4, 0.4, 0.12, P.pink, air('sphere'));
    put(x + f * 1.06, 0.45, z, 0.14, 0.12, 0.14, P.nose, air('sphere')); put(x - f * 1.4, 0.04, z, 1.4, 0.06, 0.06, P.ink, air());
  });
  scatter(rng, 7, 80, keep, 1.4, (x, z, i) => {
    put(x, 0, z, 0.14, 4.2, 0.14, P.sisalDark, so('cyl')); put(x, 4.2, z, 0.06, 1.2, 0.06, P.ink, air('cyl'));
    put(x, 3.4, z, 0.9, 1.1, 0.9, soft[(i + 2) % soft.length]!, gh('cone')); put(x, 3.0, z, 0.5, 0.6, 0.5, soft[(i + 4) % soft.length]!, gh('cone'));
  });
  scatter(rng, 10, 80, keep, 1.2, (x, z) => { put(x, 0, z, 1.0, 1.0, 1.0, P.butter, so('sphere')); put(x, 0.3, z, 1.04, 0.1, 1.04, P.sisalDark, air('cyl')); put(x, 0.08, z + 0.5, 0.2, 0.2, 0.06, P.ink, air('round')); });
  scatter(rng, 26, 84, keep, 0.8, (x, z, i) => { for (let k = 0; k < 4; k++) put(x + Math.cos(k * 1.6) * 0.3, 0, z + Math.sin(k * 1.6) * 0.3, 0.24, 0.6 + (k % 2) * 0.3, 0.24, i % 3 ? P.leaf : 0x5fae80, air('cone')); });
  scatter(rng, 30, 86, [], 0, (x, z, i) => put(x, 0.004, z, 9 + (i % 4) * 3, 0.012, 8 + (i % 3) * 3, [0xf4cfe0, 0xd9ccef, 0xd3ecdc, 0xf6e8c2][i % 4]!, air('cyl')));
  // Clouds past the edge, for the horizon.
  for (let k = 0; k < 9; k++) {
    const a = k * 0.698 + 0.3, x = Math.cos(a) * 128, z = Math.sin(a) * 128, y = 10 + (k % 3) * 8;
    for (const [dx, dy, s] of [[0, 0, 14], [9, -2, 10], [-9, -3, 9]] as const) put(x + dx * Math.sin(a), y + dy, z - dx * Math.cos(a), s, s * 0.6, s, k % 2 ? P.cream : 0xf8e1ea, air('sphere'));
  }
}

/** A colour a little darker. */
const dim2 = (c: number): number => (((c >> 16) & 255) * 0.85) << 16 | (((c >> 8) & 255) * 0.85) << 8 | ((c & 255) * 0.85);

export function buildDimensions(): Block[] {
  const b: Block[] = [];
  const rng = new Rng(777);
  buildCandy(b, rng);
  buildMall(b, rng);
  buildMoon(b, rng);
  buildCat(b, new Rng(778));
  return b;
}
