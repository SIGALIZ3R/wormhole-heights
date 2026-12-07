import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { BODY_SIZE } from '../../src/sim/player';
import { HOUSE_FLOOR, SPAWN, buildHouse } from '../../src/world/house';

const CELL = 0.25, X0 = -14, Z0 = -12, NX = 144, NZ = 112; // x -14..22, z -12..16
const R = Math.max(BODY_SIZE.hank.r, BODY_SIZE.leo.r);
const TALL = Math.max(BODY_SIZE.hank.h, BODY_SIZE.leo.h);

/** Cells the wider character's centre cannot occupy: solid blocks too high to step on and low enough to hit, grown by the body's half-width. */
function blockedGrid(): Uint8Array {
  const grid = new Uint8Array(NX * NZ);
  for (const b of buildHouse()) {
    if (b.ghost || b.y + b.h / 2 <= STEP_HEIGHT || b.y - b.h / 2 >= HOUSE_FLOOR + TALL) continue;
    for (let i = 0; i < NX; i++) {
      const x = X0 + (i + 0.5) * CELL;
      if (Math.abs(x - b.x) >= b.w / 2 + R) continue;
      for (let j = 0; j < NZ; j++) if (Math.abs(Z0 + (j + 0.5) * CELL - b.z) < b.d / 2 + R) grid[j * NX + i] = 1;
    }
  }
  return grid;
}

const cell = (x: number, z: number): number => Math.floor((z - Z0) / CELL) * NX + Math.floor((x - X0) / CELL);

function floodFrom(grid: Uint8Array, x: number, z: number): Uint8Array {
  const seen = new Uint8Array(grid.length);
  const stack = [cell(x, z)];
  seen[stack[0]!] = 1;
  while (stack.length) {
    const c = stack.pop()!;
    const i = c % NX, j = (c - i) / NX;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ) continue;
      const n = nj * NX + ni;
      if (grid[n] || seen[n]) continue;
      seen[n] = 1;
      stack.push(n);
    }
  }
  return seen;
}

const SPOTS: Record<string, [number, number]> = {
  'garage lab': [13, -2], 'garage, by the house door': [9.4, -0.9], 'mission board': [10.2, 3.6], driveway: [13.5, 10],
  hallway: [5, -0.9], 'entry hall': [-0.5, 3], 'living room, by the TV': [-3.4, 1], 'living room, behind the sofa': [-5.2, 4.6],
  'kitchen, at the stove': [5, 1.3], 'kitchen, at the fridge': [6.9, 3.8], 'dining table': [4, 3.3],
  "Leo's room": [-5.5, -3.5], bathroom: [-2, -3.5], 'back hall': [0.5, -4], "Hank's room": [4, -3.5],
  'front porch': [-0.5, 6.3], 'front path': [-0.5, 10], 'back yard': [0.5, -9],
};

describe('the house', () => {
  const grid = blockedGrid();
  const reach = floodFrom(grid, SPAWN.x, SPAWN.z);

  it('starts both characters on free floor in the garage', () => {
    expect(SPAWN.y).toBe(HOUSE_FLOOR);
    expect(grid[cell(SPAWN.x, SPAWN.z)]).toBe(0);
    expect(grid[cell(SPAWN.x + 1.5, SPAWN.z - 1)]).toBe(0); // the second character
    expect(grid[cell(16, 3)]).toBe(0); // the hoverboard
    for (let z = SPAWN.z; z < 14; z += CELL) expect(grid[cell(SPAWN.x, z)], `straight out of the garage at z=${z}`).toBe(0);
  });

  it.each(Object.entries(SPOTS))('lets you walk from the garage to the %s', (_name, [x, z]) => {
    expect(grid[cell(x, z)]).toBe(0);
    expect(reach[cell(x, z)]).toBe(1);
  });

  it('keeps its walls, roof and porch on the lot', () => {
    for (const b of buildHouse()) {
      if (b.ghost) continue;
      expect(b.x - b.w / 2).toBeGreaterThanOrEqual(-9.01);
      expect(b.x + b.w / 2).toBeLessThanOrEqual(19);
      expect(b.z - b.d / 2).toBeGreaterThanOrEqual(-7.01);
      expect(b.z + b.d / 2).toBeLessThanOrEqual(7.01);
    }
  });

  it('has a mission board in the garage', () => {
    const board = buildHouse().filter((b) => b.tag === 'missions');
    expect(board.length).toBeGreaterThan(0);
    for (const b of board) expect(b.x > 8.5 && b.x < 18.5 && b.z > -6 && b.z < 6).toBe(true);
  });
});
