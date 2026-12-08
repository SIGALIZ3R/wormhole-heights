import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { STEP_HEIGHT } from '../../src/sim/collide';
import type { Block } from '../../src/world/blocks';
import { SETBACK, buildHome, home, homeRooms, previewHomes, type HomeInfo, type HomePlan } from '../../src/world/homes';

/** The taller, wider hero: Bram. If he fits, Pip does. */
const R = 0.3, TALL = 1.95, CELL = 0.25, EDGE = 1.5;
/** No home may be more than this many blocks; the town as a whole should average about 150. */
const MOST = 220, AVERAGE = 165;

/** Every lot the town builds homes on (the row() calls in town.ts): [lot width, depth, rear fence, how many]. */
const LOTS: [number, number, boolean, number][] = [
  [23, 22, true, 4], [22, 22, true, 1], [17, 22, true, 1], [15.5, 22, true, 2], [18, 22, true, 2], // Hollow Lane, north side
  [23, 18.5, true, 2], [17.75, 18.5, true, 4], [15.5, 18.5, true, 2], // Dull Street, south side
  [23, 30, true, 2], [17.75, 30, true, 4], // Dull Street, north side
  [61 / 3, 19.3, true, 3], [19.2, 19.3, true, 5], [61 / 3, 19.3, false, 3], [19.2, 19.3, false, 5], // Hollow Lane south, Market Street
  [61 / 3, 17.3, true, 3], [19.2, 17.3, true, 5], [61 / 3, 17.3, false, 3], [19.2, 17.3, false, 5], // Market Street, Scrap Row
  [20, 21, false, 4], [19, 22.5, false, 2], [19, 21.5, false, 2], [19, 19, false, 2], [22, 19, true, 2], [24, 16, false, 2], // Hill Road, Mallard Court, the courts
];
const PLANS: HomePlan[] = ['bungalow', 'classic', 'ell', 'twoStorey', 'cottage'];

interface Case { name: string; lot: number; depth: number; rear: boolean; info: HomeInfo }
const cases: Case[] = [];
LOTS.forEach(([lot, depth, rear], i) => {
  for (const seed of [i * 7 + 1, i * 13 + 500]) cases.push({ name: `seed ${seed} on a ${lot.toFixed(1)} x ${depth} lot`, lot, depth, rear, info: buildHome(new Rng(seed), lot, depth, rear) });
});
// Each plan on purpose as well, so none is tested only when the dice happen to pick it.
PLANS.forEach((plan, i) => {
  for (const [seed, lot, depth] of [[900 + i, 23, 22], [950 + i, 19.2, 17.3], [990 + i, 17.75, 18.5]]) cases.push({ name: `a ${plan} (seed ${seed}) on a ${lot} x ${depth} lot`, lot, depth, rear: true, info: buildHome(new Rng(seed), lot, depth, true, plan) });
});

/**
 * Where a body of Bram's size can walk from the sidewalk: a flood over (cell, height it stands at), with the game's rules:
 * ledges up to STEP_HEIGHT are walked up, anything higher that overlaps the body stops it, any drop is taken.
 * `fences` are extra walls (x0, x1, z0, z1) no one can pass. Returns a test: is (x, z) reached, standing at about y?
 */
function walker(c: Case, fences: [number, number, number, number][] = []): (x: number, y: number, z: number) => boolean {
  const x0 = -c.lot / 2 - EDGE, z0 = SETBACK - c.depth - EDGE, nx = Math.ceil((c.lot + 2 * EDGE) / CELL), nz = Math.ceil((c.depth + 2 * EDGE) / CELL);
  const solid: Block[] = c.info.blocks.filter((b) => !b.ghost);
  for (const [fx0, fx1, fz0, fz1] of fences) solid.push({ x: (fx0 + fx1) / 2, y: 5, z: (fz0 + fz1) / 2, w: fx1 - fx0, h: 10, d: fz1 - fz0, color: 0 });
  // Per cell, the blocks a body centred there touches: [top, bottom] pairs.
  const over: number[][] = Array.from({ length: nx * nz }, () => []);
  for (const b of solid) {
    const i0 = Math.max(0, Math.ceil((b.x - b.w / 2 - R - x0) / CELL - 0.5)), i1 = Math.min(nx - 1, Math.floor((b.x + b.w / 2 + R - x0) / CELL - 0.5));
    const j0 = Math.max(0, Math.ceil((b.z - b.d / 2 - R - z0) / CELL - 0.5)), j1 = Math.min(nz - 1, Math.floor((b.z + b.d / 2 + R - z0) / CELL - 0.5));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL;
      if (Math.abs(x - b.x) < b.w / 2 + R - 1e-6 && Math.abs(z - b.z) < b.d / 2 + R - 1e-6) over[j * nx + i].push(b.y + b.h / 2, b.y - b.h / 2);
    }
  }
  const cell = (x: number, z: number): number => Math.floor((z - z0) / CELL) * nx + Math.floor((x - x0) / CELL);
  const key = (k: number, y: number): number => k * 4096 + Math.round(y * 100);
  const seen = new Set<number>(), at: number[][] = Array.from({ length: nx * nz }, () => []);
  const stack: [number, number][] = [[cell(c.info.front.x, SETBACK + 0.4), 0]];
  seen.add(key(stack[0][0], 0));
  at[stack[0][0]].push(0);
  while (stack.length) {
    const [k, y] = stack.pop()!, i = k % nx, j = (k - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
      const n = nj * nx + ni, list = over[n];
      let floor = 0, stop = false;
      for (let m = 0; m < list.length; m += 2) if (list[m] <= y + STEP_HEIGHT + 1e-6) floor = Math.max(floor, list[m]);
      for (let m = 0; m < list.length && !stop; m += 2) stop = list[m] > y + STEP_HEIGHT + 1e-6 && list[m + 1] < Math.max(y, floor) + TALL - 1e-6;
      if (stop || seen.has(key(n, floor))) continue;
      seen.add(key(n, floor));
      at[n].push(floor);
      stack.push([n, floor]);
    }
  }
  return (x, y, z) => at[cell(x, z)].some((h) => Math.abs(h - y) < 0.06);
}

describe('homes', () => {
  it('draws a decent spread of plans, garages and quirks across the town', () => {
    const drawn = cases.slice(0, LOTS.length * 2).map((c) => c.info);
    for (const plan of PLANS) expect(drawn.filter((h) => h.plan === plan).length, plan).toBeGreaterThan(1);
    expect(drawn.filter((h) => h.garage).length).toBeGreaterThan(10);
    expect(new Set(drawn.map((h) => h.quirk)).size).toBeGreaterThan(4);
  });

  it.each(cases)('$name: every room, the garage and the back yard can be walked to from the sidewalk', (c) => {
    const reach = walker(c);
    expect(c.info.rooms.length).toBeGreaterThan(c.info.plan === 'cottage' ? 4 : 5);
    for (const rm of c.info.rooms) expect(reach(rm.x, rm.y, rm.z), `${c.info.plan} ${rm.kind} at ${rm.x.toFixed(2)}, ${rm.y.toFixed(2)}, ${rm.z.toFixed(2)}`).toBe(true);
    expect(c.info.rooms.some((rm) => rm.kind === 'garage')).toBe(c.info.garage);
    expect(reach(c.info.back.x, 0, c.info.back.z)).toBe(true);
  });

  it.each(cases)('$name: the back yard is reached through the house when the side passages are shut', (c) => {
    const h = c.info.hull, far = c.lot / 2 + EDGE, z = (h.z0 + Math.min(h.z1, 4.4)) / 2;
    const reach = walker(c, [[-far, h.x0 + 0.05, z - 0.2, z + 0.2], [h.x1 - 0.05, far, z - 0.2, z + 0.2]]);
    expect(reach(c.info.back.x, 0, c.info.back.z), `${c.info.plan}: front door to back door`).toBe(true);
    for (const rm of c.info.rooms) if (rm.kind !== 'garage') expect(reach(rm.x, rm.y, rm.z), `${c.info.plan} ${rm.kind}`).toBe(true);
  });

  it.each(cases)('$name: stays on its lot, inside the old footprint, and within the block budget', (c) => {
    const { lot, depth, info } = c, back = SETBACK - depth;
    for (const b of info.blocks) {
      expect(Math.abs(b.x) + b.w / 2, 'x').toBeLessThanOrEqual(lot / 2 + 0.16);
      if (!b.ghost) expect(b.z + b.d / 2, 'front').toBeLessThanOrEqual(SETBACK + 0.01); // a tree's crown may lean over the sidewalk
      if (!b.ghost) expect(b.z - b.d / 2, 'back').toBeGreaterThanOrEqual(Math.min(back, -4.6) - 0.01);
    }
    // Walls keep the two metres to either side line, the old back wall line and the old front wing line.
    expect(info.hull.x0).toBeGreaterThanOrEqual(-(lot / 2 - 2) - 0.11);
    expect(info.hull.x1).toBeLessThanOrEqual(lot / 2 - 2 + 0.11);
    expect(info.hull.z0).toBeGreaterThanOrEqual(-4.51);
    expect(info.hull.z1).toBeLessThanOrEqual(7.01);
    expect(info.blocks.length).toBeLessThanOrEqual(MOST);
    expect(info.blocks.filter((b) => b.tag === 'drive').length).toBeGreaterThanOrEqual(2);
  });

  it.each(cases)('$name: is furnished like somebody lives there', (c) => {
    const has = (kind: string, thing: string): boolean => c.info.rooms.some((rm) => rm.kind === kind && rm.things.includes(thing));
    expect(has('living', 'sofa') && has('living', 'tv'), 'sofa and TV').toBe(true);
    expect(has('kitchen', 'counter') && has('kitchen', 'fridge'), 'counter and fridge').toBe(true);
    expect(has('bedroom', 'bed'), 'bed').toBe(true);
    expect(has('bathroom', 'toilet') && has('bathroom', 'sink'), 'toilet and sink').toBe(true);
    for (const rm of c.info.rooms) if (rm.kind === 'kids' && c.info.quirk !== 'fish') expect(rm.things, 'kids room').toContain('bed');
    // Furniture and fittings are flagged so they are only drawn close up; nothing indoors is left unflagged by accident.
    expect(c.info.blocks.filter((b) => b.inside).length).toBeGreaterThan(45);
  });

  it('furniture collides: nothing big indoors is a ghost', () => {
    for (const c of cases) for (const b of c.info.blocks) {
      if (!b.ghost || !b.inside || b.glow) continue;
      const dims = [b.w, b.h, b.d].sort((p, q) => p - q);
      // Flat things (rugs, pictures, curtains, duvets, floor finishes) and foliage may be ghosts; a solid-looking lump may not.
      if (dims[0] > 0.42 && b.shape !== 'sphere' && b.shape !== 'cone' && b.shape !== 'dome') throw new Error(`${c.name}: a ghost ${b.w} x ${b.h} x ${b.d} at ${b.x.toFixed(1)}, ${b.z.toFixed(1)}`);
    }
  });

  it('finishes every home indoors and out with paint that is never bumped into, and lights every room', () => {
    for (const c of cases) {
      const fin = c.info.extras, indoors = fin.filter((b) => b.inside);
      expect(indoors.length, c.name).toBeGreaterThan(30);
      for (const b of indoors) expect(b.ghost, `${c.name}: solid finish indoors`).toBe(true);
      const all = [...c.info.blocks, ...fin];
      for (const rm of c.info.rooms) {
        if (rm.kind === 'garage' || rm.kind === 'yard') continue;
        const cx = (rm.x0 + rm.x1) / 2, cz = (rm.z0 + rm.z1) / 2;
        expect(all.some((b) => b.glow && Math.abs(b.x - cx) < 0.06 && Math.abs(b.z - cz) < 0.06 && b.y > rm.y + 2.3 && b.y < rm.y + 3), `${c.name}: no ceiling light in the ${rm.kind}`).toBe(true);
        // A skirting board runs along at least one wall of every room.
        expect(indoors.some((b) => b.h > 0.1 && b.h < 0.12 && Math.abs(b.y - (rm.y + 0.075)) < 0.01 && b.x > rm.x0 - 0.05 && b.x < rm.x1 + 0.05 && b.z > rm.z0 - 0.05 && b.z < rm.z1 + 0.05), `${c.name}: no skirting in the ${rm.kind}`).toBe(true);
      }
    }
  });

  it('averages about 150 blocks over the town', () => {
    let total = 0, count = 0;
    const r = new Rng(4242);
    for (const [lot, depth, rear, n] of LOTS) for (let i = 0; i < n; i++) { total += home(r, lot, depth, rear).length; count++; }
    expect(count).toBe(70);
    expect(total / count).toBeLessThan(AVERAGE);
    expect(total / count).toBeGreaterThan(110);
  });

  it('is the same home for the same dice, takes one number from them, and reports the rooms of the home it builds', () => {
    const a = buildHome(new Rng(77), 20, 21, true), b = buildHome(new Rng(77), 20, 21, true);
    expect(a.blocks).toEqual(b.blocks);
    const r1 = new Rng(5), r2 = new Rng(5);
    home(r1, 19, 19, false); r2.next();
    expect(r1.next()).toBe(r2.next());
    expect(homeRooms(new Rng(77), 20, 21, true)).toEqual(a.rooms);
    expect(previewHomes().length).toBeGreaterThan(600);
  });
});
