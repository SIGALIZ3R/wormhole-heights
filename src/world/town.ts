import { box, onFloor, wall, type Block } from './blocks';
import { buildHouse } from './house';
import { C } from './palette';

export interface World {
  blocks: Block[];
  ground: (x: number, z: number) => number;
  /** Half-size of the playable square. */
  extent: number;
}

/** Flat in town, rising to the observatory hill in the north-east. */
export function groundHeight(x: number, z: number): number {
  const dx = x - 150, dz = z + 150;
  const d = Math.hypot(dx, dz);
  const hill = d < 90 ? 18 * (0.5 + 0.5 * Math.cos((d / 90) * Math.PI)) : 0;
  return hill;
}

/** A simple closed building with a coloured roof and a few stuck-on windows and a door. */
export function shell(x: number, z: number, w: number, d: number, h: number, wallColor: number, roofColor: number, facing: 1 | -1 = 1, tag?: string): Block[] {
  const y0 = groundHeight(x, z);
  const out: Block[] = [
    onFloor(x, y0, z, w, h, d, wallColor, { tag }),
    onFloor(x, y0 + h, z, w + 0.8, 0.5, d + 0.8, roofColor),
    onFloor(x, y0 + h + 0.5, z, w * 0.7, 0.45, d * 0.7, roofColor),
  ];
  const fz = z + facing * (d / 2 + 0.03);
  out.push(onFloor(x, y0, fz, 1.2, 2.2, 0.08, C.woodDark, { ghost: true }));
  const n = Math.max(1, Math.floor((w - 3) / 3));
  for (let i = 0; i < n; i++) {
    for (const side of [-1, 1]) {
      const wx = x + side * (1.8 + i * 2.6);
      if (Math.abs(wx - x) > w / 2 - 0.9) continue;
      for (let fl = 0; fl * 3 + 2.4 < h; fl++) out.push(onFloor(wx, y0 + 1.1 + fl * 3, fz, 1.3, 1.2, 0.08, C.glass, { ghost: true, glow: fl % 2 === 1 }));
    }
  }
  return out;
}

export function tree(x: number, z: number, s = 1, color: number = C.leaf): Block[] {
  const y0 = groundHeight(x, z);
  return [
    onFloor(x, y0, z, 0.6 * s, 2.4 * s, 0.6 * s, C.trunk, { shape: 'cyl' }),
    onFloor(x, y0 + 1.9 * s, z, 3.2 * s, 3.0 * s, 3.2 * s, color, { shape: 'sphere', ghost: true }),
  ];
}

export function lamp(x: number, z: number): Block[] {
  const y0 = groundHeight(x, z);
  return [
    onFloor(x, y0, z, 0.25, 4.2, 0.25, C.metalDark, { shape: 'cyl' }),
    onFloor(x, y0 + 4.2, z, 0.7, 0.45, 0.7, C.yellow, { shape: 'sphere', glow: true, ghost: true }),
  ];
}

/** Road strip with a dashed centre line; flat decoration slightly above the grass. */
export function road(axis: 'x' | 'z', at: number, a: number, b: number, width = 9): Block[] {
  const out: Block[] = [];
  const mid = (a + b) / 2, len = b - a;
  out.push(axis === 'x' ? box(mid, 0.02, at, len, 0.04, width, C.road, { ghost: true }) : box(at, 0.02, mid, width, 0.04, len, C.road, { ghost: true }));
  for (const side of [-1, 1]) {
    const off = at + side * (width / 2 + 1.1);
    out.push(axis === 'x' ? box(mid, 0.06, off, len, 0.12, 2.2, C.sidewalk) : box(off, 0.06, mid, 2.2, 0.12, len, C.sidewalk));
  }
  for (let t = a + 3; t < b - 2; t += 7) out.push(axis === 'x' ? box(t, 0.045, at, 2.6, 0.02, 0.25, C.roadLine, { ghost: true }) : box(at, 0.045, t, 0.25, 0.02, 2.6, C.roadLine, { ghost: true }));
  return out;
}

export function buildWorld(): World {
  const b: Block[] = [];
  b.push(...buildHouse());

  // Hollow Lane, the street in front of the house.
  b.push(...road('x', 20, -120, 120));
  const wallColors = [C.wallCream, C.wallPink, C.wallViolet, C.wallBrick, C.wallTeal];
  const roofColors = [C.roofRed, C.roofTeal, C.roof];
  for (let i = 0; i < 8; i++) {
    const x = -105 + i * 30;
    // Neighbours across the street and along our side (skipping our own plot).
    b.push(...shell(x, 34, 13, 10, 3.6 + (i % 2) * 3, wallColors[i % 5]!, roofColors[i % 3]!, -1));
    if (Math.abs(x) > 30) b.push(...shell(x, 1, 13, 10, 3.6 + ((i + 1) % 2) * 3, wallColors[(i + 2) % 5]!, roofColors[(i + 1) % 3]!, 1));
    b.push(...lamp(x + 15, 14.2), ...lamp(x, 25.8));
    b.push(...tree(x + 9, 30, 0.9 + (i % 3) * 0.15, i % 2 ? C.leafAlt : C.leaf));
  }
  b.push(...tree(22, 12), ...tree(-14, -9, 1.2, C.leafAlt), ...tree(24, -10, 1.3));
  // Back garden fence
  b.push(...wall('x', -14, -9.6, 19, 0, 1.0, 0.15, C.white, [], { breakable: true }));

  return { blocks: b, ground: groundHeight, extent: 260 };
}
