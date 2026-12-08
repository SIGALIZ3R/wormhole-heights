import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { BASE_STATS, BODY_SIZE, createPlayer, stepPlayer } from '../../src/sim/player';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { BUNKER, bunkerContent, previewFloor } from '../../src/world/bunker';
import { LAB_ROUTES, LOFT_Y, sign, text } from '../../src/world/bunker/f01';
import { DECK_Y, GYM_LEDGES, GYM_ROUTES, POOL_Y, RING_IN } from '../../src/world/bunker/f02';
import { groundHeight } from '../../src/world/terrain';

/**
 * B1 The Lab and B2 The Gym: every zone can be walked to from the lift (stairs, bridges and decks included), nothing
 * that lives or lies on the floor is stuck inside a solid, and the floors stay inside their draw budget.
 */
const R = BODY_SIZE.bram.r, TALL = BODY_SIZE.bram.h, CELL = 0.25;
const content = bunkerContent();

function load(id: number) {
  const f = BUNKER.floors[id - 1]!, blocks = previewFloor(id), index = new BlockIndex(blocks, 8);
  return { f, blocks, index };
}
type Loaded = ReturnType<typeof load>;

/** What a body whose middle is at (x, z), with its feet near y, stands on: the slab, or the highest solid top within a step of y. */
function support(index: BlockIndex, x: number, z: number, y: number, ground: number): number {
  let top = ground;
  index.query(x, x, z, z, (b) => { const t = b.y + b.h / 2; if (Math.abs(x - b.x) <= b.w / 2 + 1e-6 && Math.abs(z - b.z) <= b.d / 2 + 1e-6 && t <= y + STEP_HEIGHT + 1e-6 && t > top) top = t; });
  return top;
}
/** Solids a tall hero standing at (x, y, z) would be inside of. */
function inTheWay(index: BlockIndex, x: number, y: number, z: number, r = R, tall = TALL): Block[] {
  const hit: Block[] = [];
  index.query(x - r, x + r, z - r, z + r, (b) => { if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r && b.y + b.h / 2 > y + STEP_HEIGHT + 1e-6 && b.y - b.h / 2 < y + tall) hit.push(b); });
  return hit;
}
const say = (list: Block[], f: { x: number; z: number }): string[] => list.map((b) => `${b.shape ?? 'box'} ${b.w.toFixed(2)}x${b.h.toFixed(2)}x${b.d.toFixed(2)} at ${(b.x - f.x).toFixed(2)},${(b.y - b.h / 2).toFixed(2)},${(b.z - f.z).toFixed(2)}`);

/**
 * Everywhere a hero can walk to from (lx, lz, y) without jumping: steps up of at most STEP_HEIGHT, any drop down.
 * Returns the heights stood at in every quarter-metre cell, keyed by cell.
 */
function walk(fl: Loaded, lx: number, lz: number, y0: number): Map<number, number[]> {
  const { f, index } = fl, nx = Math.ceil(72 / CELL), x0 = f.x - 36, z0 = f.z - 5;
  const key = (x: number, z: number): number => Math.floor((z - z0) / CELL) * nx + Math.floor((x - x0) / CELL);
  const seen = new Map<number, number[]>(), stack: [number, number, number][] = [];
  const visit = (x: number, z: number, from: number): void => {
    if (Math.abs(x - f.x) > 35 || z < f.z - 4 || z > f.z + 50) return;
    const y = support(index, x, z, from, f.y);
    const k = key(x, z), at = seen.get(k);
    if (at?.some((h) => Math.abs(h - y) < 0.3)) return;
    if (inTheWay(index, x, y, z).length) return;
    if (at) at.push(y); else seen.set(k, [y]);
    stack.push([x, z, y]);
  };
  visit(f.x + lx, f.z + lz, f.y + y0);
  while (stack.length) {
    const [x, z, y] = stack.pop()!;
    for (const [dx, dz] of [[CELL, 0], [-CELL, 0], [0, CELL], [0, -CELL]] as const) visit(x + dx, z + dz, y);
  }
  return Object.assign(seen, { key });
}
/** Whether the walk got within `slack` metres of local (lx, lz) at height y (or up to `below` under it: a pickup on a pedestal). */
function reached(fl: Loaded, seen: Map<number, number[]>, lx: number, lz: number, y: number, slack = 0.5, below = 0.25): boolean {
  const key = (seen as unknown as { key: (x: number, z: number) => number }).key;
  for (let dx = -slack; dx <= slack; dx += CELL) for (let dz = -slack; dz <= slack; dz += CELL) {
    if (seen.get(key(fl.f.x + lx + dx, fl.f.z + lz + dz))?.some((h) => h - fl.f.y - y < 0.25 && h - fl.f.y - y > -below)) return true;
  }
  return false;
}

const lab = load(1), gym = load(2);
const labWalk = walk(lab, 0, 2, 0), gymWalk = walk(gym, 0, 2, 0);

describe.each([['B1 The Lab', lab, labWalk, LAB_ROUTES, 1], ['B2 The Gym', gym, gymWalk, GYM_ROUTES, 2]] as const)('%s', (_name, fl, seen, routes, id) => {
  it.each(routes.map((r) => [...r]))('can be walked to from the lift: %s', (_what, lx, lz, y) => {
    expect(reached(fl, seen, lx as number, lz as number, y as number)).toBe(true);
  });

  it('is mostly floor you can walk on', () => {
    let cells = 0;
    for (const hs of seen.values()) cells += hs.length;
    expect(cells * CELL * CELL).toBeGreaterThan(1500);
  });

  it('posts and spawns nobody inside a solid', () => {
    for (const s of content.spawns.filter((c) => c.floor === id)) {
      const hit = inTheWay(fl.index, s.x, s.y, s.z, 0.2, 0.9).filter((b) => b.y - b.h / 2 > s.y - 0.05 || b.y + b.h / 2 > s.y + 0.6);
      expect(say(hit, fl.f), `${s.kind} at ${(s.x - fl.f.x).toFixed(1)}, ${(s.z - fl.f.z).toFixed(1)}, y ${s.y}`).toEqual([]);
      if (!s.pose) expect(reached(fl, seen, s.x - fl.f.x, s.z - fl.f.z, 0, 1), `wanderer at ${s.x - fl.f.x}, ${s.z - fl.f.z} starts on walkable floor`).toBe(true);
    }
  });

  it('lays every pickup where a hero can get at it', () => {
    const list = content.pickups.filter((c) => c.floor === id);
    expect(list.length).toBeGreaterThan(5);
    for (const p of list) expect(reached(fl, seen, p.x - fl.f.x, p.z - fl.f.z, (p.y ?? fl.f.y) - fl.f.y, 1.25, 1), `${p.kind} ${p.id ?? p.wid ?? ''} at ${(p.x - fl.f.x).toFixed(1)}, ${(p.z - fl.f.z).toFixed(1)}`).toBe(true);
  });

  it('is busy and stays inside the draw budget', () => {
    expect(content.spawns.filter((c) => c.floor === id).length).toBeGreaterThan(14);
    expect(fl.blocks.length).toBeGreaterThan(2500);
    expect(fl.blocks.length).toBeLessThan(9000);
    for (const b of fl.blocks) expect(b.inside || b.detail, 'every block has a draw tier').toBeTruthy();
    for (const b of fl.blocks) for (const v of [b.x, b.y, b.z, b.w, b.h, b.d]) expect(Number.isFinite(v)).toBe(true);
    for (const b of fl.blocks) expect(Math.min(b.w, b.h, b.d)).toBeGreaterThan(0);
  });

  it('keeps everything inside the hall', () => {
    for (const b of fl.blocks) {
      if (b.w > 60 || b.d > 40) continue; // the shell's own slabs and walls
      expect(Math.abs(b.x - fl.f.x) + b.w / 2, say([b], fl.f)[0]).toBeLessThanOrEqual(36.01);
      expect(b.z + b.d / 2 - fl.f.z, say([b], fl.f)[0]).toBeLessThanOrEqual(51.01);
      expect(b.y + b.h / 2 - fl.f.y, say([b], fl.f)[0]).toBeLessThanOrEqual(fl.f.h + 1.01);
    }
  });

  it('is the same floor every time it is built', () => {
    const again = previewFloor(id);
    expect(again.length).toBe(fl.blocks.length);
    for (let i = 0; i < again.length; i += 37) expect([again[i]!.x, again[i]!.y, again[i]!.z, again[i]!.color]).toEqual([fl.blocks[i]!.x, fl.blocks[i]!.y, fl.blocks[i]!.z, fl.blocks[i]!.color]);
  });
});

describe('B1 The Lab, in the simulation', () => {
  it('lets Bram climb the stairs to the loft and cross the bridge to the scaffold', () => {
    const { f, index } = lab, p = createPlayer('bram', f.x - 33.9, f.y + 0.05, f.z + 13.2);
    const go = (mx: number, mz: number, n: number): void => { for (let i = 0; i < n; i++) stepPlayer(p, { mx, mz, jump: false, sprint: false }, BASE_STATS.bram, 1 / 60, index, groundHeight); };
    go(0, 1, 60 * 3);
    expect(p.body.y - f.y).toBeCloseTo(LOFT_Y, 1);
    expect(p.body.z - f.z).toBeGreaterThan(20.5);
  });
  it('keeps a walker out of the test chamber window but lets them in by the door', () => {
    expect(reached(lab, labWalk, 27, 43.5, 0)).toBe(true);
    expect(inTheWay(lab.index, lab.f.x + 19, lab.f.y, lab.f.z + 41).length).toBeGreaterThan(0);
  });
});

describe('B2 The Gym, in the simulation', () => {
  it('lets a swimmer climb back out of the pool', () => {
    const out = walk(gym, 24, 40, 0);
    expect(reached(gym, out, 15, 32, POOL_Y)).toBe(true);
    expect(reached(gym, out, 0, 4, 0)).toBe(true);
  });
  it('has a boulder whose ledges are each a jump apart and lead to the deck', () => {
    const jump = BASE_STATS.bram.jump ** 2 / (2 * BASE_STATS.bram.gravity);
    let from = 0;
    for (const [lx, lz, y] of GYM_LEDGES) {
      expect(y - from).toBeLessThan(jump - 0.15);
      expect(support(gym.index, gym.f.x + lx, gym.f.z + lz, gym.f.y + y, gym.f.y) - gym.f.y).toBeCloseTo(y, 2);
      expect(say(inTheWay(gym.index, gym.f.x + lx, gym.f.y + y, gym.f.z + lz), gym.f)).toEqual([]);
      from = y;
    }
    expect(GYM_LEDGES[GYM_LEDGES.length - 1]![2]).toBe(DECK_Y);
  });
  it('lets Bram walk up the steps into the ring', () => {
    const { f, index } = gym, p = createPlayer('bram', f.x + RING_IN, f.y + 0.05, f.z + 16.6);
    for (let i = 0; i < 60 * 2; i++) stepPlayer(p, { mx: 0, mz: 1, jump: false, sprint: false }, BASE_STATS.bram, 1 / 60, index, groundHeight);
    expect(p.body.y - f.y).toBeCloseTo(1, 1);
    expect(p.body.z - f.z).toBeGreaterThan(20);
  });
});

describe('lettering', () => {
  it('draws every letter it is asked for, centred', () => {
    const t = text('MAYBE 7H', 0.5, 0xffffff);
    expect(t.length).toBeGreaterThan(30);
    const xs = t.flatMap((b) => [b.x - b.w / 2, b.x + b.w / 2]);
    expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(0, 5);
    expect(Math.min(...t.map((b) => b.y - b.h / 2))).toBeCloseTo(0, 5);
    expect(Math.max(...t.map((b) => b.y + b.h / 2))).toBeCloseTo(0.5, 5);
    expect(t.every((b) => b.ghost)).toBe(true);
  });
  it('makes a board big enough for its longest line', () => {
    const s = sign(['AB', 'ABCDEFGH'], 0.2, 0xffffff);
    const board = s[0]!, letters = s.slice(2);
    for (const b of letters) { expect(Math.abs(b.x) + b.w / 2).toBeLessThan(board.w / 2); expect(b.y + b.h / 2).toBeLessThan(board.h); }
  });
});
