import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { BODY_SIZE } from '../../src/sim/player';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { BUNKER, CABIN, HALL, bunkerContent, previewFloor } from '../../src/world/bunker';
import { pix, text, textWidth } from '../../src/world/bunker/f07';

const R = Math.max(BODY_SIZE.bram.r, BODY_SIZE.pip.r), TALL = Math.max(BODY_SIZE.bram.h, BODY_SIZE.pip.h);
const content = bunkerContent();

/**
 * Everywhere a tall hero can walk to from the lift without jumping, storeys included: half-metre cells, each with the
 * heights it can be stood on at. Steps up are at most STEP_HEIGHT; any drop is allowed.
 */
function walk(id: number): { at(lx: number, lz: number, y: number, slack?: number): boolean; area: number } {
  const f = BUNKER.floors[id - 1]!, blocks = previewFloor(id), index = new BlockIndex(blocks, 8);
  const cell = 0.5, x0 = f.x - HALL.W / 2 - 1, z0 = f.z - 5, nx = Math.ceil((HALL.W + 2) / cell), nz = Math.ceil((HALL.D + 6) / cell);
  const mid = (i: number, j: number): [number, number] => [x0 + (i + 0.5) * cell, z0 + (j + 0.5) * cell];
  const stand = (x: number, z: number, y: number): number => {
    let top = -Infinity;
    index.query(x, x, z, z, (b) => { const t = b.y + b.h / 2; if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2 && t <= y + STEP_HEIGHT && t > top) top = t; });
    return top;
  };
  const blocked = (x: number, z: number, y: number): boolean => {
    let hit = false;
    index.query(x - R, x + R, z - R, z + R, (b: Block) => { if (Math.abs(x - b.x) < b.w / 2 + R && Math.abs(z - b.z) < b.d / 2 + R && b.y + b.h / 2 > y + STEP_HEIGHT && b.y - b.h / 2 < y + TALL) hit = true; });
    return hit;
  };
  const seen = new Map<number, number[]>();
  const start: [number, number, number] = [Math.floor((f.x + CABIN.x - x0) / cell), Math.floor((f.z + CABIN.z - z0) / cell), f.y];
  const stack = [start];
  seen.set(start[1] * nx + start[0], [f.y]);
  while (stack.length) {
    const [i, j, y] = stack.pop()!;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
      const [x, z] = mid(ni, nj), h = stand(x, z, y);
      if (h === -Infinity || blocked(x, z, h)) continue;
      const k = nj * nx + ni, list = seen.get(k) ?? [];
      if (list.some((v) => Math.abs(v - h) < 0.05)) continue;
      list.push(h); seen.set(k, list);
      stack.push([ni, nj, h]);
    }
  }
  return {
    area: seen.size * cell * cell,
    at(lx, lz, y, slack = 0.75) {
      for (const [k, list] of seen) {
        const [x, z] = mid(k % nx, Math.floor(k / nx));
        if (Math.hypot(x - f.x - lx, z - f.z - lz) <= slack && list.some((h) => Math.abs(h - f.y - y) < 0.3)) return true;
      }
      return false;
    },
  };
}

describe('lettering and pixel pictures', () => {
  it('merges runs of one colour along a row', () => {
    const p = pix(['##.#', '....', '####'], 0.5, { '#': 1 });
    expect(p.length).toBe(3);
    expect(p.map((b) => b.w)).toEqual([1, 0.5, 2]);
    expect(p[0]!.x).toBeCloseTo(-0.5); // the top row's first two pixels, left of centre
    expect(p[0]!.y).toBeCloseTo(1.25); // top row of three, bottom row standing on y = 0
    expect(p[2]!.y).toBeCloseTo(0.25);
  });
  it('writes text of the width it says, centred', () => {
    const t = text('KOI 7', 1, 2);
    const lo = Math.min(...t.map((b) => b.x - b.w / 2)), hi = Math.max(...t.map((b) => b.x + b.w / 2));
    expect(hi - lo).toBeCloseTo(textWidth('KOI 7', 1));
    expect(lo + hi).toBeCloseTo(0);
    expect(Math.max(...t.map((b) => b.y + b.h / 2))).toBeCloseTo(1);
    expect(text('?!', 1, 2).length).toBeGreaterThan(3);
  });
});

const ROUTES: Record<number, [name: string, x: number, z: number, y: number][]> = {
  7: [
    ['through the gate', 0, 11.5, 0.05], ['crown of the bridge', 1.6, 20.6, 0.88], ['the island', 3, 25.3, 0.3], ['far shore past the planks', 2, 34.5, 0],
    ['stools at the counter', 21.1, 22, 0.15], ['behind the counter with the chef', 25.5, 22, 0.15], ['the kitchen', 32.8, 24, 0.15],
    ['tatami room one', -26, 13.2, 0.4], ['tatami room two', -30, 23, 0.4], ['tatami room three', -26, 38.5, 0.4], ['the veranda', -15, 30, 0.4],
    ['the terrace', 0, 47.6, 3.2], ['the terrace, east end', 12.5, 45, 3.2], ['the cellar', -2, 47.2, 0], ['the cold room', 10.4, 47.6, 0],
    ['the shrine', 30.4, 46, 0], ['behind the shrine', 33.4, 48.4, 0], ['the gong corner', -28, 45.5, 0], ['the waiting benches', -18, 3.2, 0], ['the tea cart', 31.5, 5.4, 0],
  ],
  8: [
    ['under the arch', 0, 11, 0], ['inside the snack bar', 0.6, 20.6, 0], ['arcade aisle one', -22, 16.2, 0], ['arcade aisle two', -22, 21.8, 0], ['the dance pad', -33, 28.4, 0.2],
    ['behind the prize counter', -31.5, 3.4, 0], ['the shoe counter', 31.5, 3.5, 0], ['the approach', 25.5, 13, 0.06], ['half way down lane 2', 23.5, 25, 0.06],
    ['behind the pins', 33.6, 36.6, 0], ['the cinema floor', -32, 40, 0], ['cinema, fourth row aisle', -23.6, 34.4, 1.6], ['cinema, top landing', -15, 37, 3.2],
    ['the projection booth', -15.4, 48.6, 3.2], ['the dance floor', -2, 46, 3.2], ['mezzanine sofas', 9, 48.3, 3.2], ['the pool tables', -4.8, 39.6, 0],
    ['under the mezzanine', 8.8, 47.6, 0], ['the ball pit', 25, 44, 0], ['foot of the slide', 19.4, 45.8, 0], ['the corner past the slide', 16.2, 48.3, 0],
  ],
};

describe.each([7, 8])('bunker floor B%i', (id) => {
  const w = walk(id), f = BUNKER.floors[id - 1]!;

  it('is the same floor every time it is built', () => {
    const a = previewFloor(id).map((b) => [b.x, b.y, b.z, b.w, b.h, b.d, b.color].join()), c = previewFloor(id).map((b) => [b.x, b.y, b.z, b.w, b.h, b.d, b.color].join());
    expect(a).toEqual(c);
  });

  it('is full without being wasteful', () => {
    const blocks = previewFloor(id);
    expect(blocks.length).toBeGreaterThan(3000);
    expect(blocks.length).toBeLessThan(9000);
    for (const b of blocks) { expect(Number.isFinite(b.x + b.y + b.z)).toBe(true); expect(Math.min(b.w, b.h, b.d)).toBeGreaterThan(0); expect(b.inside || b.detail).toBe(true); }
    // Nothing sticks out through the shell.
    for (const b of blocks) { expect(Math.abs(b.x - f.x) - b.w / 2, `x of a ${b.w}x${b.h}x${b.d} block`).toBeLessThan(HALL.W / 2 + 1.01); expect(b.z + b.d / 2 - f.z).toBeLessThan(HALL.D + 1.01); expect(b.y + b.h / 2).toBeLessThan(f.h + 1.01); }
  });

  it.each(ROUTES[id]!)('can be walked from the lift to %s', (_name, x, z, y) => {
    expect(w.at(x, z, y)).toBe(true);
  });

  it('does not let a hero walk up onto counters or out through the walls', () => {
    const tops: [number, number, number][] = id === 7 ? [[23.05, 22, 1.19], [0, 46, 0.0 + 6], [-25.5, 21, 2.9]] : [[-22, 5.6, 1.06], [-22.5, 13.94, 1.0], [25.2, 34.5, 3.4]];
    for (const [x, z, y] of tops) expect(w.at(x, z, y, 0.3), `${x}, ${z}, ${y}`).toBe(false);
    expect(w.at(0, 52, 0, 1.2)).toBe(false);
    expect(w.at(37, 25, 0, 1.2)).toBe(false);
  });

  it('lets a hero roam most of the hall', () => {
    expect(w.area).toBeGreaterThan(1500);
  });

  it('puts every pickup and every wandering creature where a hero can get to', () => {
    for (const p of content.pickups.filter((q) => q.floor === id)) expect(w.at(p.x - f.x, p.z - f.z, Math.max(0, (p.y ?? f.y) - f.y), 1.1), `${p.kind} at ${p.x - f.x}, ${p.z - f.z}`).toBe(true);
    for (const s of content.spawns.filter((q) => q.floor === id && !q.pose)) expect(w.at(s.x - f.x, s.z - f.z, s.y - f.y, 1.1), `${s.kind} at ${s.x - f.x}, ${s.z - f.z}`).toBe(true);
    expect(content.spawns.filter((q) => q.floor === id).length).toBeGreaterThan(20);
  });
});

describe('who works on B7', () => {
  it('has exactly one chef, behind the counter', () => {
    const f = BUNKER.floors[6]!, chefs = content.spawns.filter((s) => s.floor === 7 && s.kind === 'human' && s.variant === 3);
    expect(chefs.length).toBe(1);
    expect(chefs[0]!.x - f.x).toBeGreaterThan(23.6);
    expect(chefs[0]!.pose).toBeDefined();
  });
});
