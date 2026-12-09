import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT, moveBody, type Body } from '../../src/sim/collide';
import { BODY_SIZE } from '../../src/sim/player';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { HOUSE_FLOOR, HOUSE_LIFT, HOUSE_POOL, HOUSE_STAIRS, HOUSE_UPPER, SPAWN, buildHouse } from '../../src/world/house';

const X0 = -14, Z0 = -16, X1 = 22, Z1 = 16;
const R = Math.max(BODY_SIZE.bram.r, BODY_SIZE.pip.r);
const TALL = Math.max(BODY_SIZE.bram.h, BODY_SIZE.pip.h);

interface Grid { cell: number; nx: number; nz: number; blocked: Uint8Array }

/** Cells a body's centre cannot occupy: solid blocks too high to step on and low enough to hit, grown by the body's half-width. */
function blockedGrid(blocks: Block[], r: number, tall: number, cell: number, upper = false): Grid {
  const nx = Math.round((X1 - X0) / cell), nz = Math.round((Z1 - Z0) / cell);
  const blocked = new Uint8Array(nx * nz);
  const feet = upper ? HOUSE_UPPER : HOUSE_FLOOR, step = upper ? HOUSE_UPPER + STEP_HEIGHT - HOUSE_FLOOR : STEP_HEIGHT;
  if (upper) {
    // Upstairs there is only floor where the slab is: everything else is a drop.
    blocked.fill(1);
    for (const b of blocks) {
      if (b.ghost || Math.abs(b.y + b.h / 2 - HOUSE_UPPER) > 0.001 || b.h > 0.3) continue;
      // Cells whose centre is over the slab.
      for (let i = Math.max(0, Math.ceil((b.x - b.w / 2 - X0) / cell - 0.5)); i <= Math.min(nx - 1, Math.floor((b.x + b.w / 2 - X0) / cell - 0.5)); i++)
        for (let j = Math.max(0, Math.ceil((b.z - b.d / 2 - Z0) / cell - 0.5)); j <= Math.min(nz - 1, Math.floor((b.z + b.d / 2 - Z0) / cell - 0.5)); j++) blocked[j * nx + i] = 0;
    }
  }
  for (const b of blocks) {
    if (b.ghost || b.y + b.h / 2 <= step || b.y - b.h / 2 >= feet + tall) continue;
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
  const r = BODY_SIZE.pip.r, bad: string[] = [];
  for (const g of blocks) {
    if (!g.ghost || g.tag === 'water' || [g.w, g.h, g.d].filter((v) => v > 0.4).length < 2) continue; // water is waded through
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
        for (const h of [BODY_SIZE.pip.h, BODY_SIZE.bram.h]) {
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

/** Ground floor and garden: places a hero must be able to walk to from the garage. */
const SPOTS: Record<string, [number, number]> = {
  'garage lab': [13, -2], 'garage, by the house door': [9.4, -0.9], 'mission board': [10.2, 3.6], workbench: [11.5, -4.3], 'the lift door': [16.75, -3.6], driveway: [13.5, 10],
  'kitchen, inside the garage door': [7.6, -0.9], 'kitchen, at the sink': [6.2, -7.3], 'kitchen, at the stove': [7.2, -4.5], 'kitchen, at the fridge': [5.75, -1.5], 'breakfast nook': [4.3, -5.6],
  'back hall': [-0.25, -2.5], 'downstairs bathroom': [-0.3, -6.5], 'dining room, by the garden door': [-5.5, -7.6], 'dining room, by the sideboard': [-7.3, -4.25],
  'living room, by the TV': [-3, 1.1], 'living room, behind the sofa': [-3, 4.8], 'living room, by the fire': [-7, 2.75], 'entry hall': [3.7, 2.7], 'foot of the stairs': [7.65, 4.8],
  'front porch': [2.5, 6.3], 'porch, west end': [-3, 6.3], 'front path': [2.5, 8.5], 'front lawn': [-5, 10], 'home gate spot': [0.5, 11.5],
  patio: [-1, -10.5], 'back garden, by the vegetable bed': [4.3, -12.4], 'foot of the pool steps': [4.4, -10.4], 'shed door': [16.4, -9.3], 'east side, by the bins': [17.6, -7.6],
};
/** Upper floor: places a hero must be able to walk to from the top of the stairs. */
const UPSTAIRS: Record<string, [number, number]> = {
  'top of the stairs': [7.65, -0.3], corridor: [0, -0.8], 'corridor, west end': [-7.2, -0.8], landing: [5.2, 2.6], 'laundry nook': [-1.4, -3.0],
  "teenager's room": [-5.6, 2.9], "teenager's desk": [-6.6, 2.75], "kid's room": [0.6, 2.7], "kid's desk": [1.8, 2.6], "parents' room": [-6.5, -4.5], "parents' room, far side of the bed": [-4.5, -7.6],
  'upstairs bathroom': [-1.6, -6.2], den: [1.9, -4.7], 'den, at the railway': [1.75, -6.2], "professor's room": [6, -4.6], "professor's bench": [5.4, -7.2],
};
/** One spot per room, for the wide-and-tall walkway check and the ceiling check. */
const ROOMS: Record<string, [number, number]> = {
  garage: [13, -2], kitchen: [4.4, -2.5], 'kitchen, round the island': [7.1, -5], 'back hall': [-0.25, -2.5], 'downstairs bathroom': [-0.3, -6.6], 'dining room': [-7.3, -2],
  'living room': [-2.4, 4.65], 'entry hall': [3.7, 2.7], 'front porch': [2.5, 6.3], driveway: [13.5, 10], patio: [-1, -10.5],
};
const UPPER_ROOMS: Record<string, [number, number]> = {
  corridor: [0, -0.8], landing: [5.2, 2.6], "teenager's room": [-5.6, 2.9], "kid's room": [0.6, 2.7], "parents' room": [-6.5, -4.5], 'upstairs bathroom': [-1.6, -6.2], den: [1.9, -4.7], "professor's room": [6, -4.6],
};
const indoors = ([, [x, z]]: [string, [number, number]]): boolean => x > -8.5 && x < 18.5 && z > -8.5 && z < 5.5 && (x < 8.5 || z > -6);

describe('the house', () => {
  const blocks = buildHouse();
  const grid = blockedGrid(blocks, R, TALL, 0.125);
  const reach = floodFrom(grid, SPAWN.x, SPAWN.z);
  const S = HOUSE_STAIRS, sx = (S.x0 + S.x1) / 2;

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

  it('keeps the spots the game parks things on clear', () => {
    for (const [x, z] of [[13, 11], [5.5, 13], [9.4, 10.8], [0.5, 11.5]] as const) expect(grid.blocked[at(grid, x, z)], `${x},${z}`).toBe(0);
    for (let i = 0; i < 6; i++) expect(grid.blocked[at(grid, 9.5 + i * 1.5, 8.5)]).toBe(0); // the starter row of items
    // The world gates stand on x 4..22, z 9..19: nothing solid of ours there.
    for (const b of blocks) if (!b.ghost) expect(b.x + b.w / 2 < 4 || b.z + b.d / 2 < 9, `${b.x},${b.z}`).toBe(true);
  });

  it('leaves the lift shaft in the garage empty, with clear floor at its door', () => {
    const L = HOUSE_LIFT;
    const inShaft = blocks.filter((b) => Math.abs(b.x - L.x) < L.w / 2 + b.w / 2 - 0.01 && Math.abs(b.z - L.z) < L.d / 2 + b.d / 2 - 0.01 && b.y + b.h / 2 > HOUSE_FLOOR + 0.05 && b.y - b.h / 2 < HOUSE_FLOOR + L.h);
    expect(inShaft.map((b) => `${b.x},${b.y},${b.z} ${b.w}x${b.h}x${b.d}`)).toEqual([]);
    for (let x = L.x - L.w / 2 + R; x <= L.x + L.w / 2 - R; x += 0.1) expect(grid.blocked[at(grid, x, L.z + L.d / 2 + 0.55)]).toBe(0);
  });

  it.each(Object.entries(SPOTS))('lets you walk from the garage to the %s', (_name, [x, z]) => {
    expect(grid.blocked[at(grid, x, z)]).toBe(0);
    expect(reach[at(grid, x, z)]).toBe(1);
  });

  it('has stairs a hero can climb: every rise within a step, nothing to hit on the way, the upper floor at the top', () => {
    expect(S.rise).toBeLessThanOrEqual(STEP_HEIGHT - 0.1);
    expect(HOUSE_FLOOR + (S.steps + 1) * S.rise).toBeCloseTo(HOUSE_UPPER, 6);
    expect(reach[at(grid, sx, S.foot + 0.45)], 'the foot of the stairs').toBe(1);
    for (const x of [S.x0 + R + 0.05, sx, S.x1 - R - 0.05]) {
      for (let i = 0; i <= S.steps + 3; i++) {
        const z = S.foot - (i - 0.5) * S.tread, feet = HOUSE_FLOOR + Math.min(i, S.steps + 1) * S.rise;
        const under = blocks.filter((b) => !b.ghost && Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2 && b.y + b.h / 2 <= feet + 0.001);
        expect(Math.max(...under.map((b) => b.y + b.h / 2)), `tread ${i} at x=${x}`).toBeCloseTo(feet, 6);
        const hit = blocks.filter((b) => !b.ghost && Math.abs(x - b.x) < b.w / 2 + R && Math.abs(z - b.z) < b.d / 2 + R && b.y + b.h / 2 > feet + STEP_HEIGHT && b.y - b.h / 2 < feet + TALL + 0.25);
        expect(hit.map((b) => `${b.x},${b.y},${b.z} ${b.w}x${b.h}x${b.d}`), `tread ${i} at x=${x}`).toEqual([]);
      }
    }
  });

  it.each(['bram', 'pip'] as const)('really is climbed: %s walks up the stairs with the real collider, along the corridor, and back down', (id) => {
    const index = new BlockIndex(blocks, 4), size = BODY_SIZE[id];
    const body: Body = { x: sx, y: HOUSE_FLOOR, z: S.foot + 0.6, vx: 0, vy: 0, vz: 0, r: size.r, h: size.h, grounded: true };
    const walk = (vx: number, vz: number, seconds: number): void => {
      for (let t = 0; t < seconds * 120; t++) { body.vx = vx; body.vz = vz; body.vy -= 20 / 120; moveBody(body, 1 / 120, index, () => 0); }
    };
    walk(0, -3, 2.2);
    expect(body.y).toBeCloseTo(HOUSE_UPPER, 2);
    expect(body.z).toBeLessThan(S.foot - S.steps * S.tread);
    walk(-3, 0, 4); // west along the corridor
    expect(body.y).toBeCloseTo(HOUSE_UPPER, 2);
    expect(body.x).toBeLessThan(-4);
    walk(0, 3, 0.2); walk(3, 0, 4.5); walk(0, 3, 2.5); // off the wall, back east, and down
    expect(body.y).toBeCloseTo(HOUSE_FLOOR, 2);
    expect(body.z).toBeGreaterThan(S.foot);
  });

  it('has a pool you wade into: a water sheet over the basin, the lawn under it, steps at the shallow end', () => {
    const P = HOUSE_POOL, water = blocks.filter((b) => b.tag === 'water' && b.w >= 6);
    expect(water.length).toBe(1);
    expect(water[0]!.ghost).toBe(true);
    expect(water[0]!.y + water[0]!.h / 2).toBeCloseTo(P.water, 2);
    const under = (x: number, z: number): number => Math.max(0, ...blocks.filter((b) => !b.ghost && Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2 && b.y - b.h / 2 < 0.05).map((b) => b.y + b.h / 2));
    for (let x = P.x0 + 0.2; x < P.x1 - 1.1; x += 0.4) for (let z = P.z0 + 0.2; z < P.z1; z += 0.4) expect(under(x, z), `basin at ${x},${z}`).toBe(0);
    for (const z of [P.z0 + 0.3, P.z1 - 0.3]) expect(under(P.x0 - 0.3, z)).toBeCloseTo(P.deck, 6); // the deck round it
    const rises = [P.x1 - 0.9, P.x1 - 0.5, P.x1 - 0.2, P.x1 + 0.2].map((x) => under(x, (P.z0 + P.z1) / 2));
    for (let i = 1; i < rises.length; i++) expect(rises[i]! - rises[i - 1]!).toBeLessThanOrEqual(STEP_HEIGHT - 0.15);
    expect(rises[rises.length - 1]).toBeCloseTo(P.deck, 6);
  });

  it.each(['bram', 'pip'] as const)('really is swum: %s climbs onto the deck, drops into the pool, wades across, climbs out and goes down by the shed', (id) => {
    const index = new BlockIndex(blocks, 4), size = BODY_SIZE[id], P = HOUSE_POOL;
    const body: Body = { x: 4.3, y: 0, z: -10.4, vx: 0, vy: 0, vz: 0, r: size.r, h: size.h, grounded: true };
    const walk = (vx: number, vz: number, seconds: number): void => {
      for (let t = 0; t < seconds * 120; t++) { body.vx = vx; body.vz = vz; body.vy -= 20 / 120; moveBody(body, 1 / 120, index, () => 0); }
    };
    walk(3, 0, 0.75);
    expect(body.y, 'up the steps onto the deck').toBeCloseTo(P.deck, 2);
    walk(3, 0, 1.0);
    expect(body.y, 'in the water, on the bottom').toBeLessThan(0.05);
    expect(body.x).toBeGreaterThan(P.x0);
    walk(3, 0, 2.5);
    expect(body.y, 'up the steps at the shallow end').toBeCloseTo(P.deck, 2);
    expect(body.x).toBeGreaterThan(P.x1);
    walk(0, 3, 1.2); walk(0, -3, 0.15); walk(3, 0, 1.2);
    expect(body.y, 'down the steps by the shed').toBeLessThan(0.05);
    expect(body.x).toBeGreaterThan(15.9);
  });

  const upper = blockedGrid(blocks, R, TALL, 0.125, true);
  const upReach = floodFrom(upper, sx, S.foot - (S.steps + 1.5) * S.tread);
  it.each(Object.entries(UPSTAIRS))('lets you walk from the top of the stairs to the %s', (_name, [x, z]) => {
    expect(upper.blocked[at(upper, x, z)]).toBe(0);
    expect(upReach[at(upper, x, z)]).toBe(1);
  });

  it('rails the stairwell off upstairs, so the only way down is the stairs', () => {
    for (let z = S.foot - S.steps * S.tread + 0.4; z < 5.3; z += 0.1) expect(upper.blocked[at(upper, S.x0 - 0.04, z)], `rail at z=${z}`).toBe(1);
    expect(upReach[at(upper, sx, 2)]).toBe(0);
  });

  // Doorways at least 1.2 m wide and 2.3 m clear, and no walkway squeezed under 1.1 m: a body 1.1 m wide and 2.3 m tall gets everywhere.
  const wide = blockedGrid(blocks, 0.55, 2.3, 0.05);
  const wideReach = floodFrom(wide, SPAWN.x, SPAWN.z);
  it.each(Object.entries(ROOMS))('leaves a 1.1 m wide, 2.3 m tall way from the garage to the %s', (_name, [x, z]) => {
    expect(wideReach[at(wide, x, z)]).toBe(1);
  });
  const wideUp = blockedGrid(blocks, 0.55, 2.3, 0.05, true);
  const wideUpReach = floodFrom(wideUp, sx, S.foot - (S.steps + 1.5) * S.tread);
  it.each(Object.entries(UPPER_ROOMS))('leaves a 1.1 m wide, 2.3 m tall way from the stairs to the %s upstairs', (_name, [x, z]) => {
    expect(wideUpReach[at(wideUp, x, z)]).toBe(1);
  });

  const ceiling = (x: number, z: number, floor: number): number => {
    const over = blocks.filter((b) => !b.ghost && Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2 && b.y - b.h / 2 > floor + 1);
    return over.length ? Math.min(...over.map((b) => b.y - b.h / 2)) - floor : 0;
  };
  it.each(Object.entries(ROOMS).filter(indoors))('has a ceiling of 3 m or more in the %s', (_name, [x, z]) => {
    expect(ceiling(x, z, HOUSE_FLOOR)).toBeGreaterThanOrEqual(3);
  });
  it.each(Object.entries(UPPER_ROOMS))('has a ceiling of 3 m or more in the %s upstairs', (_name, [x, z]) => {
    expect(ceiling(x, z, HOUSE_UPPER)).toBeGreaterThanOrEqual(3);
  });

  it('has no solid-looking prop you can walk through', () => {
    expect(walkThroughProps(blocks, () => 0)).toEqual([]);
  });

  it('marks the furniture and fittings as indoor blocks, and only those, and stays within its block budget', () => {
    const inside = blocks.filter((b) => b.inside);
    expect(inside.length).toBeGreaterThan(2000);
    for (const b of inside) expect(b.x > -8.7 && b.x < 18.6 && b.z > -8.7 && b.z < 6.1 && b.y < 7.2, `${b.x},${b.y},${b.z}`).toBe(true);
    expect(blocks.length).toBeLessThan(6500);
    expect(blocks.filter((b) => !b.inside && !b.detail).length, 'blocks drawn from any distance').toBeLessThan(600);
  });

  it('keeps its walls, roof, porch and garden on the lot', () => {
    for (const b of blocks) {
      if (b.ghost) continue;
      expect(b.x - b.w / 2).toBeGreaterThanOrEqual(-9.11);
      expect(b.x + b.w / 2).toBeLessThanOrEqual(19);
      expect(b.z - b.d / 2).toBeGreaterThanOrEqual(-13.85);
      expect(b.z + b.d / 2).toBeLessThanOrEqual(7.86);
    }
  });

  it('has a mission board in the garage', () => {
    const board = blocks.filter((b) => b.tag === 'missions');
    expect(board.length).toBeGreaterThan(0);
    for (const b of board) expect(b.x > 8.5 && b.x < 18.5 && b.z > -6 && b.z < 6).toBe(true);
  });
});
