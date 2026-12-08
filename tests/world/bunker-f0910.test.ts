import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { BODY_SIZE } from '../../src/sim/player';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { BUNKER, CABIN, HALL, bunkerContent, previewFloor } from '../../src/world/bunker';
import { disc, letters, lettersWidth, pixels } from '../../src/world/bunker/f09';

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

describe('lettering and pictures of the two deepest floors', () => {
  it('merges runs of one colour along a row', () => {
    const p = pixels(['##.#', '....', '####'], 0.5, { '#': 1 });
    expect(p.map((b) => b.w)).toEqual([1, 0.5, 2]);
    expect(p[0]!.y).toBeCloseTo(1.25);
  });
  it('writes a line as wide as it says, centred, and knows every character the signs use', () => {
    const t = letters('VAULT 9', 1, 2);
    const lo = Math.min(...t.map((b) => b.x - b.w / 2)), hi = Math.max(...t.map((b) => b.x + b.w / 2));
    expect(hi - lo).toBeCloseTo(lettersWidth('VAULT 9', 1));
    expect(lo + hi).toBeCloseTo(0);
    for (const ch of "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?-:'/+") expect(letters(ch, 1, 2).length, ch).toBeGreaterThan(0);
  });
  it('cuts a disc into slabs that stay inside its circle', () => {
    const d = disc(0, 5, 0, 2, 0.5, 1, 8);
    expect(d.length).toBe(8);
    for (const b of d) { expect(b.w).toBeLessThanOrEqual(4); expect(Math.abs(b.y - 5)).toBeLessThan(2); }
    expect(Math.max(...d.map((b) => b.w))).toBeGreaterThan(3.8);
  });
});

const T = 2.64;
const ROUTES: Record<number, [name: string, x: number, z: number, y: number][]> = {
  9: [
    ['through the checkpoint', 0, 11, 0], ['the end of the carpet', 0, 32, 0], ['through the arch', 0, 34.6, 0], ['the museum floor', -19, 20, 0], ['the armchair dais', -23.4, 30.4, 0.2],
    ['top of the museum stair', -27.9, 19.5, 3.2], ['the gallery', -32, 22, 3.2], ['the far end of the gallery', -33.4, 30.4, 3.2], ['under the gallery', -31.6, 26, 0],
    ['the guard station', 15.5, 16, 0.2], ['a robot dock', 18.7, 22.4, 0.16], ['half way down the laser lane', 27, 20, 0], ['the cage', 27.1, 31.4, 0], ['the deposit boxes', 32, 20, 0],
    ['the strongroom, west', -25, 41, 0], ['the gem gallery', -26, 46, 3], ['under the gem gallery', -27, 47, 0], ['beside the piggy bank', 22.6, 44, 0], ['the room of gold bars', 32.8, 48, 0],
    ['behind the hill of gold', 0, 49.2, 0],
  ],
  10: [
    ['the terrace, south', 0, 15, T], ['the south tunnel', 0, 15, 0], ['the top of the east stair', 5, 13.6, T], ['the terrace, north', 0, 35, T], ['a bridge to the ring', 0, 19, T], ['the ring walk, south', 0, 21.5, T], ['the ring walk, east', 3.5, 25, T], ['the ring walk, north', 0, 28.5, T],
    ['the west tunnel', -9.75, 25, 0], ['the bottom of the well', 5, 20, 0], ['the bottom of the well, north', -3, 31, 0], ['the east tunnel', 9.75, 25, 0],
    ['the bridge to the control room', 16, 20, T], ['the control room', 24, 23, T], ['the control room by its stair', 27, 15.5, T], ['under the control room', 22.4, 23.6, 0], ['the far end of the racks', 34.1, 30.4, 0],
    ['the gantry', -20.5, 25, 4.2], ['the end of the gantry', -20.5, 36.4, 4.2], ['between the towers and the terrace', -16.5, 24, 0], ['behind the towers', -33, 24.6, 0], ['the rod rack', -25.6, 4, 0],
    ['the hangar floor', 22, 41, 0], ['the ship pad', 14, 41.2, 0.25], ['the scaffold', 14, 47.6, 2.7], ['the saucer pad', 28, 41.6, 0.25], ['the spent fuel', -28, 42.5, 0], ['the crew corner', -15, 45.4, 0],
  ],
};

describe.each([9, 10])('bunker floor B%i', (id) => {
  const w = walk(id), f = BUNKER.floors[id - 1]!;

  it('is the same floor every time it is built', () => {
    const a = previewFloor(id).map((b) => [b.x, b.y, b.z, b.w, b.h, b.d, b.color].join()), c = previewFloor(id).map((b) => [b.x, b.y, b.z, b.w, b.h, b.d, b.color].join());
    expect(a).toEqual(c);
  });

  it('is full without being wasteful, and stays inside its shell', () => {
    const blocks = previewFloor(id);
    expect(blocks.length).toBeGreaterThan(3000);
    expect(blocks.length).toBeLessThan(9500);
    for (const b of blocks) {
      expect(Number.isFinite(b.x + b.y + b.z)).toBe(true); expect(Math.min(b.w, b.h, b.d)).toBeGreaterThan(0); expect(b.inside || b.detail).toBe(true);
      expect(Math.abs(b.x - f.x) - b.w / 2, `x of a ${b.w}x${b.h}x${b.d} block`).toBeLessThan(HALL.W / 2 + 1.01); expect(b.z + b.d / 2 - f.z).toBeLessThan(HALL.D + 1.01); expect(b.y + b.h / 2).toBeLessThan(f.h + 1.01);
    }
  });

  it('keeps the lobby clear', () => {
    for (const b of previewFloor(id)) {
      if (b.ghost || b.y + b.h / 2 < f.y + 0.05 || b.y - b.h / 2 > f.y + 3) continue;
      const inX = b.x + b.w / 2 > f.x - 5.9 && b.x - b.w / 2 < f.x + 5.9, inZ = b.z + b.d / 2 > f.z + 1.2 && b.z - b.d / 2 < f.z + 7.9;
      expect(inX && inZ && Math.abs(b.x - f.x) < 5 , `${b.w}x${b.h}x${b.d} at ${b.x - f.x}, ${b.z - f.z}`).toBe(false);
    }
  });

  it.each(ROUTES[id]!)('can be walked from the lift to %s', (_name, x, z, y) => {
    expect(w.at(x, z, y)).toBe(true);
  });

  it('does not let a hero walk onto what is not a floor, or out through the walls', () => {
    const tops: [number, number, number][] = id === 9 ? [[-17, 13.4, 2.08], [9.2, 33.36, 7.45], [15.5, 13.2, 3.6]] : [[27.5, 23, T + 3.65], [0, 25, 1.2], [-27.4, 24.6, 2.6]];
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

  it('stands every posted creature on something, clear of the furniture', () => {
    const index = new BlockIndex(previewFloor(id), 8);
    for (const s of content.spawns.filter((q) => q.floor === id && q.pose && q.pose !== 'sit')) {
      let top = -Infinity, hit = false;
      index.query(s.x, s.x, s.z, s.z, (b: Block) => {
        if (Math.abs(s.x - b.x) > b.w / 2 || Math.abs(s.z - b.z) > b.d / 2) return;
        const t = b.y + b.h / 2;
        if (t <= s.y + 0.3 && t > top) top = t;
        if (t > s.y + 0.3 && b.y - b.h / 2 < s.y + 1.2) hit = true;
      });
      expect(Math.abs(top - s.y), `${s.kind} ${s.pose} at ${(s.x - f.x).toFixed(1)}, ${(s.z - f.z).toFixed(1)} floats or sinks (floor ${top - f.y})`).toBeLessThan(0.25);
      expect(hit, `${s.kind} ${s.pose} at ${(s.x - f.x).toFixed(1)}, ${(s.z - f.z).toFixed(1)} stands inside something`).toBe(false);
    }
  });
});

describe('what the two floors are for', () => {
  it('B9 has guards that mean it and B10 has a saucer to take', () => {
    expect(content.spawns.filter((s) => s.floor === 9 && s.kind === 'robot' && !s.pose).length).toBeGreaterThanOrEqual(2);
    expect(content.rides.filter((r) => r.floor === 10 && r.kind === 'saucer').length).toBe(1);
    expect(content.pickups.filter((p) => p.floor === 9 && p.kind === 'weapon').length).toBeGreaterThanOrEqual(2);
    expect(content.pickups.filter((p) => p.floor === 10 && p.kind === 'weapon').length).toBeGreaterThanOrEqual(2);
  });
});
