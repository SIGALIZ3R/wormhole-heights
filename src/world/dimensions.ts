import { Rng } from '../core/rng';
import { box, onFloor, wall, type Block } from './blocks';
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
  { name: 'Candy Wasteland', x: 1000, z: 0, half: 90, groundColor: 0xffc4dd, sky: 0xffd9a8, gravity: 1, arrive: { x: 1000, y: 0, z: 60 } },
  { name: 'Upside-Down Mall', x: 2000, z: 0, half: 70, groundColor: 0x5c6677, sky: 0x241b3a, gravity: 1, arrive: { x: 2000, y: 0.3, z: 50 } },
  { name: 'Low-Gravity Moon', x: 3000, z: 0, half: 100, groundColor: 0xc9cbd6, sky: 0x05060f, gravity: 0.28, arrive: { x: 3000, y: 0, z: 60 } },
];

export function dimensionAt(x: number, z: number): Dimension | null {
  for (const d of DIMENSIONS) if (Math.abs(x - d.x) <= d.half && Math.abs(z - d.z) <= d.half) return d;
  return null;
}

/** Height of the ground inside a dimension, or a deep void outside every island. */
export function dimensionGround(x: number, z: number): number {
  const d = dimensionAt(x, z);
  if (!d) return -400;
  if (d.name === 'Low-Gravity Moon') {
    // Craters: rings of shallow dips.
    let y = 0;
    for (const [cx, cz, r] of [[-40, -30, 22], [35, 20, 28], [-10, 50, 14], [50, -55, 18]] as const) {
      const dd = Math.hypot(x - d.x - cx, z - d.z - cz);
      if (dd < r) y -= 3 * (0.5 + 0.5 * Math.cos((dd / r) * Math.PI));
    }
    return y;
  }
  return 0;
}

export function buildDimensions(): Block[] {
  const b: Block[] = [];
  const rng = new Rng(777);

  // --- Candy Wasteland: lollipop trees, gumdrop hills, a staircase of wafers to a floating cake.
  const c = DIMENSIONS[0]!;
  const sweets = [C.pink, C.yellow, C.lime, C.blue, C.tangerine, C.violet];
  for (let i = 0; i < 60; i++) {
    const x = c.x + rng.range(-82, 82), z = c.z + rng.range(-82, 82);
    if (Math.hypot(x - c.arrive.x, z - c.arrive.z) < 8) continue;
    const kind = i % 3;
    if (kind === 0) {
      const h = rng.range(3, 7);
      b.push(onFloor(x, 0, z, 0.3, h, 0.3, C.white, { shape: 'cyl' }), onFloor(x, h - 0.6, z, 2.6, 2.6, 0.7, rng.pick(sweets), { shape: 'sphere', ghost: true }));
    } else if (kind === 1) {
      const s = rng.range(2, 6);
      b.push(onFloor(x, -s * 0.35, z, s * 1.6, s, s * 1.6, rng.pick(sweets), { shape: 'sphere' })); // gumdrop
    } else {
      const h = rng.range(2, 5);
      for (let k = 0; k < h; k++) b.push(onFloor(x, k, z, 0.7, 1, 0.7, k % 2 ? C.red : C.white, { shape: 'cyl' })); // candy cane post
    }
  }
  b.push(box(c.x - 30, 0.03, c.z, 14, 0.06, 170, C.woodDark, { ghost: true })); // chocolate river
  for (let i = 0; i < 6; i++) b.push(onFloor(c.x - 30, 0, c.z - 50 + i * 20, 15, 0.5, 3.4, C.sand)); // wafer bridges
  for (let i = 0; i < 14; i++) {
    const a = i * 0.55;
    b.push(onFloor(c.x + 20 + Math.cos(a) * 12, 1 + i * 1.5, c.z - 10 + Math.sin(a) * 12, 4.2, 0.5, 4.2, i % 2 ? C.sand : C.pink)); // spiral wafers
  }
  b.push(onFloor(c.x + 20, 22, c.z - 10, 14, 3, 14, C.wallCream, { shape: 'cyl' }), onFloor(c.x + 20, 25, c.z - 10, 9, 2.4, 9, C.pink, { shape: 'cyl' }), onFloor(c.x + 20, 27.4, c.z - 10, 1.4, 1.4, 1.4, C.red, { shape: 'sphere', glow: true }));

  // --- Upside-Down Mall: a dark hall where the shops hang from the ceiling and you climb floating escalators to reach them.
  const m = DIMENSIONS[1]!;
  const mh = 26;
  b.push(box(m.x, 0.1, m.z, 124, 0.2, 124, C.floorTile));
  b.push(box(m.x, mh + 0.3, m.z, 126, 0.6, 126, C.metalDark));
  b.push(...wall('x', m.z - 62, m.x - 62, m.x + 62, 0, mh, 0.6, C.wallViolet), ...wall('x', m.z + 62, m.x - 62, m.x + 62, 0, mh, 0.6, C.wallViolet));
  b.push(...wall('z', m.x - 62, m.z - 62, m.z + 62, 0, mh, 0.6, C.wallViolet), ...wall('z', m.x + 62, m.z - 62, m.z + 62, 0, mh, 0.6, C.wallViolet));
  for (let i = 0; i < 12; i++) {
    const x = m.x - 44 + (i % 4) * 29, z = m.z - 36 + Math.floor(i / 4) * 36;
    const w = 12, d = 9, h = 6;
    b.push(box(x, mh - h / 2, z, w, h, d, [C.wallPink, C.wallTeal, C.wallBrick, C.wallCream][i % 4]!)); // a shop, roof down
    b.push(box(x, mh - h - 0.5, z, w * 0.8, 1, 0.4, sweets[i % 6]!, { glow: true })); // its sign, below
    b.push(box(x, mh - h - 0.2, z + d / 2 + 2, 1.6, 0.4, 1.6, C.leaf, { shape: 'sphere' })); // potted plant hanging "up"
  }
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    b.push(onFloor(m.x - 50 + t * 100, 0.6 + t * 17 + Math.sin(i * 1.3) * 0.6, m.z + Math.sin(t * Math.PI * 3) * 40, 4.6, 0.5, 3.4, i % 2 ? C.metal : C.teal)); // escalator steps adrift
  }
  for (let i = 0; i < 10; i++) b.push(onFloor(m.x + rng.range(-55, 55), 0.2, m.z + rng.range(-55, 55), 2.2, 0.5, 0.8, C.wood)); // benches
  b.push(onFloor(m.x, 0.2, m.z, 9, 0.8, 9, C.teal, { shape: 'cyl' }), onFloor(m.x, 1, m.z, 2, 5, 2, C.water, { shape: 'cone', glow: true })); // fountain

  // --- Low-Gravity Moon: boulders to bound between, a tall rock stack, an old lander.
  const o = DIMENSIONS[2]!;
  for (let i = 0; i < 70; i++) {
    const x = o.x + rng.range(-92, 92), z = o.z + rng.range(-92, 92);
    if (Math.hypot(x - o.arrive.x, z - o.arrive.z) < 8) continue;
    const s = rng.range(1, 6);
    b.push(onFloor(x, dimensionGround(x, z) - s * 0.3, z, s * 1.5, s, s * 1.5, i % 4 ? C.concrete : C.metalDark, { shape: i % 3 ? 'sphere' : 'box' }));
  }
  for (let i = 0; i < 18; i++) b.push(onFloor(o.x - 20 + Math.cos(i * 0.9) * (16 - i * 0.5), 2 + i * 3.2, o.z - 20 + Math.sin(i * 0.9) * (16 - i * 0.5), 5, 0.7, 5, C.concrete, { shape: 'cyl' })); // the stack
  b.push(onFloor(o.x - 20, 2 + 18 * 3.2, o.z - 20, 2, 2, 2, C.yellow, { shape: 'sphere', glow: true }));
  b.push(onFloor(o.x + 30, 1.2, o.z + 30, 4, 3, 4, C.yellow, { shape: 'cyl' }), onFloor(o.x + 30, 4.2, o.z + 30, 2.6, 2, 2.6, C.metal, { shape: 'cone' }));
  for (const [sx, sz] of [[-2.4, -2.4], [2.4, -2.4], [-2.4, 2.4], [2.4, 2.4]] as const) b.push(onFloor(o.x + 30 + sx, 0, o.z + 30 + sz, 0.3, 1.6, 0.3, C.metalDark, { shape: 'cyl' }));
  b.push(onFloor(o.x + 30, 0, o.z + 22, 0.15, 4, 0.15, C.white, { shape: 'cyl' }), onFloor(o.x + 30.9, 3.2, o.z + 22, 1.6, 1, 0.06, C.tangerine)); // flag
  return b;
}
