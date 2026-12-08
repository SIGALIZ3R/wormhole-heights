import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { BODY_SIZE } from '../../src/sim/player';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { HOUSE_FLOOR, SPAWN, buildHouse } from '../../src/world/house';

const X0 = -14, Z0 = -12, X1 = 22, Z1 = 16;
const R = Math.max(BODY_SIZE.mick.r, BODY_SIZE.forty.r);
const TALL = Math.max(BODY_SIZE.mick.h, BODY_SIZE.forty.h);

interface Grid { cell: number; nx: number; nz: number; blocked: Uint8Array }

/** Cells a body's centre cannot occupy: solid blocks too high to step on and low enough to hit, grown by the body's half-width. */
function blockedGrid(blocks: Block[], r: number, tall: number, cell: number): Grid {
  const nx = Math.round((X1 - X0) / cell), nz = Math.round((Z1 - Z0) / cell);
  const blocked = new Uint8Array(nx * nz);
  for (const b of blocks) {
    if (b.ghost || b.y + b.h / 2 <= STEP_HEIGHT || b.y - b.h / 2 >= HOUSE_FLOOR + tall) continue;
    const i0 = Math.max(0, Math.floor((b.x - b.w / 2 - r - X0) / cell)), i1 = Math.min(nx - 1, Math.ceil((b.x + b.w / 2 + r - X0) / cell));
    const j0 = Math.max(0, Math.floor((b.z - b.d / 2 - r - Z0) / cell)), j1 = Math.min(nz - 1, Math.ceil((b.z + b.d / 2 + r - Z0) / cell));
    for (let i = i0; i <= i1; i++) {
      if (Math.abs(X0 + (i + 0.5) * cell - b.x) >= b.w / 2 + r) continue;
      for (let j = j0; j <= j1; j++) if (Math.abs(Z0 + (j + 0.5) * cell - b.z) < b.d / 2 + r) blocked[j * nx + i] = 1;
    }
  }
  return { cell, nx, nz, blocked };
}

const at = (g: Grid, x: number, z: number): number => Math.floor((z - Z0) / g.cell) * g.nx + Math.floor((x - X0) / g.cell);

function floodFrom(g: Grid, x: number, z: number): Uint8Array {
  const seen = new Uint8Array(g.blocked.length);
  const stack = [at(g, x, z)];
  seen[stack[0]!] = 1;
  while (stack.length) {
    const c = stack.pop()!;
    const i = c % g.nx, j = (c - i) / g.nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= g.nx || nj >= g.nz) continue;
      const n = nj * g.nx + ni;
      if (g.blocked[n] || seen[n]) continue;
      seen[n] = 1;
      stack.push(n);
    }
  }
  return seen;
}

/**
 * The collider rule: ghost blocks that look solid (over 0.4 m in two dimensions) and that a hero could stand inside.
 * A hero stands on the ground or on top of any solid; a ghost is fine when it is out of reach, tucked inside or
 * behind something solid, or only pokes up less than 0.25 m from where the feet are (trim, decals, rugs).
 */
function walkThroughProps(blocks: Block[], ground: (x: number, z: number) => number): string[] {
  const index = new BlockIndex(blocks, 4);
  const round = new Set(['cyl', 'sphere', 'dome', 'cone']);
  const r = BODY_SIZE.forty.r, bad: string[] = [];
  for (const g of blocks) {
    if (!g.ghost || [g.w, g.h, g.d].filter((v) => v > 0.4).length < 2) continue;
    const bot = g.y - g.h / 2, top = g.y + g.h / 2, isRound = round.has(g.shape ?? 'box');
    const grow = Math.min(0.12, g.w, g.d) - (isRound ? 0.04 * Math.max(g.w, g.d) : 0);
    const nx = Math.max(2, Math.ceil(g.w / 0.25) + 1), nz = Math.max(2, Math.ceil(g.d / 0.25) + 1);
    let hit = '';
    for (let i = 0; i < nx && !hit; i++) for (let j = 0; j < nz && !hit; j++) {
      const px = g.x + ((i / (nx - 1)) * 2 - 1) * (g.w / 2 + grow), pz = g.z + ((j / (nz - 1)) * 2 - 1) * (g.d / 2 + grow);
      const near: Block[] = [];
      index.query(px - r, px + r, pz - r, pz + r, (s) => { if (Math.abs(px - s.x) < s.w / 2 + r && Math.abs(pz - s.z) < s.d / 2 + r) near.push(s); });
      const floor = ground(px, pz);
      for (const level of [floor, ...near.map((s) => s.y + s.h / 2)]) {
        if (hit) break;
        if (level > top - 0.25 || level < floor - 0.01) continue;
        if (near.some((s) => s.y + s.h / 2 > level + 1e-6 && s.y + s.h / 2 <= level + STEP_HEIGHT)) continue; // a body there is stepped up onto something higher
        for (const h of [BODY_SIZE.forty.h, BODY_SIZE.mick.h]) {
          if (level + h <= bot + 0.05) continue;
          if (isRound) {
            const ta = Math.min(1, Math.max(0, (level - bot) / g.h)), tb = Math.min(1, (level + h - bot) / g.h);
            const s = g.shape === 'cyl' ? 1 : g.shape === 'cone' ? 1 - ta : g.shape === 'dome' ? Math.sqrt(1 - ta * ta)
              : ta <= 0.5 && tb >= 0.5 ? 1 : Math.sqrt(Math.max(0, 1 - (2 * Math.min(Math.abs(ta - 0.5), Math.abs(tb - 0.5))) ** 2));
            const rx = (g.w / 2) * s + grow, rz = (g.d / 2) * s + grow;
            if (rx <= 0 || rz <= 0 || ((px - g.x) / rx) ** 2 + ((pz - g.z) / rz) ** 2 > 1) continue;
          }
          if (near.some((s) => s.y + s.h / 2 > level + STEP_HEIGHT && s.y - s.h / 2 < level + h)) continue; // no room to stand there
          hit = `${g.shape ?? 'box'} ${g.w.toFixed(2)}x${g.h.toFixed(2)}x${g.d.toFixed(2)} at ${g.x.toFixed(2)},${bot.toFixed(2)},${g.z.toFixed(2)}`;
          break;
        }
      }
    }
    if (hit) bad.push(hit);
  }
  return bad;
}

const SPOTS: Record<string, [number, number]> = {
  'garage lab': [13, -2], 'garage, by the house door': [9.4, -0.9], 'mission board': [10.2, 3.6], workbench: [11.5, -4.3], driveway: [13.5, 10],
  hallway: [5, -0.9], 'entry hall': [-0.5, 3], 'living room, by the TV': [-3.4, 1.6], 'living room, behind the sofa': [-5.2, 4.6],
  'kitchen, at the stove': [5, 1.3], 'kitchen, at the fridge': [6.9, 3.8], 'dining table': [4, 3.3],
  "Forty's room": [-6, -3.8], bathroom: [-2, -3.5], 'back hall': [0.5, -4], "Mick's room": [4, -4.2], "Mick's bedside": [7, -3.6],
  'front porch': [-0.5, 6.3], 'porch bench': [-5, 6.2], 'porch, east end': [6, 6.2], 'front path': [-0.5, 10], 'front lawn': [-5, 10], 'back yard': [0.5, -9],
};
/** One spot per room, for the wide-and-tall walkway check. */
const ROOMS: Record<string, [number, number]> = {
  garage: [13, -2], hallway: [5, -0.9], 'entry hall': [-0.5, 3], 'living room': [-3.4, 1.6], kitchen: [3, 2], 'kitchen, round the island': [7.06, 2],
  "Forty's room": [-6, -3.8], bathroom: [-2, -3.5], 'back hall': [0.5, -4], "Mick's room": [4, -4.2],
  'front porch': [-0.5, 6.3], driveway: [13.5, 10], 'back yard': [0.5, -9],
};

describe('the house', () => {
  const blocks = buildHouse();
  const grid = blockedGrid(blocks, R, TALL, 0.125);
  const reach = floodFrom(grid, SPAWN.x, SPAWN.z);

  it('is sized for the taller hero', () => {
    expect(R).toBe(0.3);
    expect(TALL).toBe(1.95);
  });

  it('starts both characters on free floor in the garage', () => {
    expect(SPAWN.y).toBe(HOUSE_FLOOR);
    expect(grid.blocked[at(grid, SPAWN.x, SPAWN.z)]).toBe(0);
    expect(grid.blocked[at(grid, SPAWN.x + 1.5, SPAWN.z - 1)]).toBe(0); // the second character
    expect(grid.blocked[at(grid, 16, 3)]).toBe(0); // the hoverboard
    for (let z = SPAWN.z; z < 14; z += grid.cell) expect(grid.blocked[at(grid, SPAWN.x, z)], `straight out of the garage at z=${z}`).toBe(0);
  });

  it.each(Object.entries(SPOTS))('lets you walk from the garage to the %s', (_name, [x, z]) => {
    expect(grid.blocked[at(grid, x, z)]).toBe(0);
    expect(reach[at(grid, x, z)]).toBe(1);
  });

  // Doorways at least 1.2 m wide and 2.3 m clear, and no walkway squeezed under 1.1 m: a body 1.1 m wide and 2.3 m tall gets everywhere.
  const wide = blockedGrid(blocks, 0.55, 2.3, 0.05);
  const wideReach = floodFrom(wide, SPAWN.x, SPAWN.z);
  it.each(Object.entries(ROOMS))('leaves a 1.1 m wide, 2.3 m tall way from the garage to the %s', (_name, [x, z]) => {
    expect(wideReach[at(wide, x, z)]).toBe(1);
  });

  it.each(Object.entries(ROOMS).filter(([, [x, z]]) => x > -8.5 && x < 18.5 && z > -6 && z < 5.5))('has a ceiling of 2.7 m or more in the %s', (_name, [x, z]) => {
    const over = blocks.filter((b) => !b.ghost && Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2 && b.y - b.h / 2 > HOUSE_FLOOR + 1);
    expect(over.length).toBeGreaterThan(0);
    expect(Math.min(...over.map((b) => b.y - b.h / 2))).toBeGreaterThanOrEqual(HOUSE_FLOOR + 2.7);
  });

  it('has no solid-looking prop you can walk through', () => {
    expect(walkThroughProps(blocks, () => 0)).toEqual([]);
  });

  it('marks the furniture and fittings as indoor blocks, and only those', () => {
    const inside = blocks.filter((b) => b.inside);
    expect(inside.length).toBeGreaterThan(1000);
    for (const b of inside) expect(b.x > -8.6 && b.x < 18.6 && b.z > -6.1 && b.z < 6.1 && b.y < 3.6, `${b.x},${b.y},${b.z}`).toBe(true);
  });

  it('keeps its walls, roof and porch on the lot, and the gate lawn and driveway clear', () => {
    for (const b of blocks) {
      if (b.ghost) continue;
      expect(b.x - b.w / 2).toBeGreaterThanOrEqual(-9.01);
      expect(b.x + b.w / 2).toBeLessThanOrEqual(19);
      expect(b.z - b.d / 2).toBeGreaterThanOrEqual(-7.01);
      expect(b.z + b.d / 2).toBeLessThanOrEqual(7.01);
    }
  });

  it('has a mission board in the garage', () => {
    const board = blocks.filter((b) => b.tag === 'missions');
    expect(board.length).toBeGreaterThan(0);
    for (const b of board) expect(b.x > 8.5 && b.x < 18.5 && b.z > -6 && b.z < 6).toBe(true);
  });
});
