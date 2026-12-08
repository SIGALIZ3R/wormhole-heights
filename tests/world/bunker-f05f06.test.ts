import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { BODY_SIZE } from '../../src/sim/player';
import { BlockIndex } from '../../src/world/blocks';
import { BUNKER, bunkerContent, floorRect, liftStops, previewFloor } from '../../src/world/bunker';
import { board, text } from '../../src/world/bunker/f05';

/**
 * B5 The Still and B6 Cold Sleep: every place a hero is meant to get to can be walked to from the lift (stairs,
 * catwalks, galleries, side rooms, the hidden corners), every pickup can be reached, nobody is posted inside furniture.
 */
const R = BODY_SIZE.bram.r, TALL = BODY_SIZE.bram.h, CELL = 0.5;
const stops = liftStops(), life = bunkerContent();

function support(index: BlockIndex, x: number, z: number, y: number, ground: number): number {
  let top = ground;
  index.query(x, x, z, z, (b) => { const t = b.y + b.h / 2; if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2 && t <= y + STEP_HEIGHT && t > top) top = t; });
  return top;
}
function blocked(index: BlockIndex, x: number, y: number, z: number, r = R, tall = TALL): boolean {
  let hit = false;
  index.query(x - r, x + r, z - r, z + r, (b) => { if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r && b.y + b.h / 2 > y + STEP_HEIGHT && b.y - b.h / 2 < y + tall) hit = true; });
  return hit;
}

/** Everywhere a tall hero can walk to from the lift without jumping (dropping off an edge is allowed): [x, y, z] in local coordinates. */
function walk(id: number): { at: [number, number, number][]; index: BlockIndex } {
  const f = BUNKER.floors[id - 1]!, r = floorRect(f), stop = stops[id]!, index = new BlockIndex(previewFloor(id), 8);
  const nx = Math.ceil((r.maxX - r.minX) / CELL);
  const cell = (x: number, z: number): number => Math.floor((z - r.minZ) / CELL) * nx + Math.floor((x - r.minX) / CELL);
  const seen = new Map<number, number[]>(), at: [number, number, number][] = [];
  const visit = (x: number, y: number, z: number): boolean => {
    const c = cell(x, z), ys = seen.get(c) ?? [];
    if (ys.some((v) => Math.abs(v - y) < 0.3)) return false;
    ys.push(y); seen.set(c, ys);
    return true;
  };
  const x0 = r.minX + (Math.floor((stop.x - r.minX) / CELL) + 0.5) * CELL, z0 = r.minZ + (Math.floor((stop.z - r.minZ) / CELL) + 0.5) * CELL;
  const stack: [number, number, number][] = [[x0, f.y, z0]];
  visit(x0, f.y, z0);
  while (stack.length) {
    const [x, y, z] = stack.pop()!;
    at.push([x - f.x, y - f.y, z - f.z]);
    for (const [dx, dz] of [[CELL, 0], [-CELL, 0], [0, CELL], [0, -CELL]] as const) {
      const mx = x + dx, mz = z + dz;
      if (mx < r.minX || mx > r.maxX || mz < r.minZ || mz > r.maxZ) continue;
      const my = support(index, mx, mz, y, f.y);
      if (blocked(index, mx, my, mz)) continue;
      if (my < y - 0.01 && blocked(index, mx, y, mz)) continue; // a rail or a wall in the way before the drop
      if (visit(mx, my, mz)) stack.push([mx, my, mz]);
    }
  }
  return { at, index };
}

const near = (at: [number, number, number][], x: number, y: number, z: number, d = 0.8, dy = 0.5): boolean => at.some(([ax, ay, az]) => Math.abs(ax - x) <= d && Math.abs(az - z) <= d && Math.abs(ay - y) <= dy);

const PLACES: Record<number, [name: string, x: number, y: number, z: number][]> = {
  5: [
    ['the plinth between the stills', 0, 0.3, 24], ['the vat catwalk', -24, 4.7, 20], ['a gangway over vat 1', -26.4, 4.7, 14.5], ['the far end of the catwalk', -24, 4.7, 31.4],
    ['the yeast lab', -31, 0, 4.5], ['a cellar aisle', -22.5, 0, 45], ['behind Batch 41', 0, 0, 48.8], ['the cooperage', 8.5, 0, 46.5], ['the grain loft', 30, 3.6, 9.5],
    ['under the loft', 30.5, 0, 8], ['the footbridge over the belt', 20.4, 1.54, 19.5], ['between the belts', 26, 0, 23.4], ['the pub floor', 21, 0.12, 41], ['behind the bar', 24.6, 0.12, 48],
    ['the booth by the bar', 31.4, 0.12, 44.8], ['the hearth rug', 30.2, 0.12, 41.4], ['cask filling', -24, 0, 33.4], ['the keg yard', -20.5, 0, 4],
  ],
  6: [
    ['the left gallery', -9.6, 3.4, 20], ['the right gallery', 9.6, 3.4, 30], ['the bridge', 0, 3.4, 25], ['the balcony', 0, 3.4, 41.1], ['the top tier, right', 9.6, 6.8, 20], ['the top tier, left', -9.6, 6.8, 38],
    ['the watch desk', -24.5, 0.9, 6], ['the defrost bay', 28, 0, 5], ['the right wing', 20.5, 0, 27.6], ['the left wing', -21, 0, 27.4], ['through the right tunnel', 12, 0, 27.6], ['left luggage', 20, 0, 42],
    ['the top of the lockers', 23, 1.96, 44], ['the coolant plant', -27, 0, 43.5], ['the foot of the vault', 2, 0, 45.6], ['inside the open pod', 11.75, 0.22, 19.75],
  ],
};

describe.each([5, 6])('B%i, walked', (id) => {
  const { at, index } = walk(id), f = BUNKER.floors[id - 1]!;

  it('lets a hero walk to every part of the floor from the lift', () => {
    expect(PLACES[id]!.filter(([, x, y, z]) => !near(at, x, y, z)).map(([name]) => name)).toEqual([]);
    // And a good deal of floor altogether: more than 1500 square metres of the 3500.
    expect(at.filter(([, y]) => y < 0.5).length * CELL * CELL).toBeGreaterThan(1500);
  });

  it('puts every pickup where a hero can get to it', () => {
    const mine = life.pickups.filter((p) => p.floor === id);
    expect(mine.length).toBeGreaterThanOrEqual(8);
    expect(mine.filter((p) => !near(at, p.x - f.x, (p.y ?? f.y) - f.y, p.z - f.z, 1.3, 1.5)).map((p) => `${p.kind} ${p.id ?? p.wid ?? ''} at ${(p.x - f.x).toFixed(1)}, ${(p.z - f.z).toFixed(1)}`)).toEqual([]);
  });

  it('posts nobody inside the furniture, and stands everybody on something', () => {
    const mine = life.spawns.filter((s) => s.floor === id);
    expect(mine.length).toBeGreaterThanOrEqual(15);
    const bad: string[] = [];
    for (const s of mine) {
      const where = `${s.kind} at ${(s.x - f.x).toFixed(1)}, ${(s.z - f.z).toFixed(1)}`;
      if (blocked(index, s.x, s.y, s.z, 0.12, 1)) bad.push(`${where} is inside something`);
      if (!s.pose && !near(at, s.x - f.x, 0, s.z - f.z, 0.8)) bad.push(`${where} wanders where nobody can walk`);
      if (s.pose && Math.abs(support(index, s.x, s.z, s.y + 0.1 - STEP_HEIGHT, f.y) - s.y) > 0.3) bad.push(`${where} has nothing under it`);
    }
    expect(bad).toEqual([]);
  });

  it('stays within a sensible number of blocks', () => {
    expect(index.all.length).toBeLessThan(3000); // solid ones
    expect(previewFloor(id).length).toBeLessThan(7000);
  });
});

describe('lettering', () => {
  it('spells in dots, merged into runs, centred, the right way round', () => {
    const t = text('I', 0.5, 0xffffff);
    expect(t.length).toBe(5); // three-dot bars top and bottom are one block each
    expect(Math.max(...t.map((b) => b.w))).toBeCloseTo(0.3);
    const l = text('L.', 1, 0xffffff), xs = l.map((b) => b.x);
    expect(Math.min(...xs)).toBeLessThan(0);
    expect(Math.max(...xs)).toBeGreaterThan(0);
    expect(text('??~', 1, 0).length).toBeGreaterThan(0);
    expect(text('~', 1, 0)).toEqual([]);
    expect(board(['NO', 'SIPPING'], 0.2, 0, 0).every((b) => b.ghost)).toBe(true);
  });
});
