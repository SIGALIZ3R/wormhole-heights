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
  { name: 'Upside-Down Mall', x: 2000, z: 0, half: 70, groundColor: 0x4a4458, sky: 0x17141f, gravity: 1, arrive: { x: 2000, y: 0.3, z: 50 } },
  { name: 'Low-Gravity Moon', x: 3000, z: 0, half: 100, groundColor: 0xb4b6c2, sky: 0x05060f, gravity: 0.28, arrive: { x: 3000, y: 0, z: 60 } },
];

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
const gh = (shape: Shape = 'box', glow = false): Partial<Block> => ({ shape, ghost: true, glow });
const ramp = (v: number, from: number, len: number): number => Math.min(1, Math.max(0, (v - from) / len));

/** Places blocks by base centre, in coordinates local to a dimension's centre. */
function putter(b: Block[], d: Dimension): Put {
  return (x, y0, z, w, h, dd, color, extra) => { b.push(onFloor(d.x + x, y0, d.z + z, w, h, dd, color, extra)); };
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
    put(mx, y + 0.3, mz, r * 2.9, 0.9, r * 2.7, a, gh('dome'));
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
  put(38.5, 0, -51, 10, 2.6, 9, K.cocoa, gh('prismX')); // the other half of the roof, where it landed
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
  put(28.4, 0.1, -41, 0.5, 2.2, 0.5, K.syrup, gh('cyl', true));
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

/** Upside-Down Mall: a dead mall whose shops hang from the ceiling. Ride an escalator, hop the drifting slabs, walk the ring of shop fronts. */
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
  put(px, pg + 2.4, pz, 5.4, 0.3, 5.4, K.steelDark, gh('cyl'));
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
  for (let k = 0; k < 9; k++) {
    const x = px + 5 + k * 3.2, z = pz + 2.5 + k * 1.9;
    put(x, gy(x, z) - 0.14, z, 4.6, 0.3, 3.4, K.rockDark, gh('cyl'));
    keep.push([x, z, 2.5]);
  }
  for (let i = 0; i < 14; i++) {
    const x = px + rng.range(-12, 12), z = pz + rng.range(-12, 12), s = rng.range(0.3, 0.9);
    put(x, gy(x, z) - 0.1, z, s, s * 0.6, s, rng.pick([K.foil, K.steel, K.hull]), gh('round'));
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
    put(x, g, z, w, h, w, col, gh('dome'));
    put(x, g, z, w * 0.68, h * 0.7, w * 0.68, col, so('cyl'));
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
  put(cx, lg + 0.42, cz, 0.9, 0.1, 0.9, K.mint, gh('round'));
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

  // Boulders and low mounds; loose rock thrown up round every crater; the hills at the edge; something large in the sky.
  scatter(rng, 110, 94, keep, 3.5, (x, z, i) => {
    const s = rng.range(1, 5.5), g = gy(x, z), col = rng.pick(greys);
    if (i % 3 === 0) put(x, g - s * 0.3, z, s * 1.4, s, s * 1.3, col, so('sphere'));
    else if (i % 3 === 1) put(x, g - s * 0.2, z, s * 1.3, s * 0.8, s, col, so('round'));
    else {
      put(x, g - 0.2, z, s * 2.4, s * 0.6, s * 2, col, gh('dome'));
      put(x + s * 0.6, g, z, s * 0.4, s * 0.4, s * 0.4, K.rockDark, gh('sphere'));
    }
  });
  for (const [cx0, cz0, r] of CRATERS) for (let k = 0; k < 9; k++) {
    const t = k * 0.7 + r, x = cx0 + Math.cos(t) * r * 1.13, z = cz0 + Math.sin(t) * r * 1.13, s = rng.range(0.6, 1.8);
    put(x, gy(x, z) - 0.3, z, s, s * 0.7, s, rng.pick(greys), gh(k % 2 ? 'sphere' : 'round'));
  }
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2, reach = 98 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    const x = Math.cos(a) * reach, z = Math.sin(a) * reach, w = rng.range(14, 24), h = rng.range(7, 22);
    if (Math.hypot(x - 89, z + 18) > 22) put(x, -2, z, w, h, w * rng.range(0.7, 1), i % 2 ? K.rockDark : K.rock, gh(i % 3 ? 'dome' : 'cone'));
  }
  b.push(box(o.x - 60, 80, o.z - 150, 56, 56, 56, K.grape, gh('sphere')), box(o.x - 60, 80, o.z - 150, 100, 0.5, 100, K.wafer, gh('cyl', true)));
}

export function buildDimensions(): Block[] {
  const b: Block[] = [];
  const rng = new Rng(777);
  buildCandy(b, rng);
  buildMall(b, rng);
  buildMoon(b, rng);
  return b;
}
