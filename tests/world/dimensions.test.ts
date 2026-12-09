import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { BODY_SIZE } from '../../src/sim/player';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { CAT_MAT, DIMENSIONS, buildDimensions, dimensionAt, dimensionGround } from '../../src/world/dimensions';

const R = Math.max(BODY_SIZE.bram.r, BODY_SIZE.pip.r);
const TALL = Math.max(BODY_SIZE.bram.h, BODY_SIZE.pip.h);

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

const all = buildDimensions();
const worlds = DIMENSIONS.map((d) => {
  const blocks = all.filter((b) => Math.abs(b.x - d.x) < 400);
  return { d, blocks, index: new BlockIndex(blocks, 8) };
});
type World = (typeof worlds)[number];

/** What a body at (x, z) near height y stands on: the ground, or the top of a solid no more than a step above y. */
function support(w: World, x: number, z: number, y: number): number {
  let top = dimensionGround(x, z);
  w.index.query(x, x, z, z, (b) => { const t = b.y + b.h / 2; if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2 && t <= y + STEP_HEIGHT && t > top) top = t; });
  return top;
}

/** Solid blocks that a body of radius r standing at (x, y, z) would be inside of or have to push through. */
function inTheWay(w: World, x: number, y: number, z: number, r: number, tall = TALL): Block[] {
  const hit: Block[] = [];
  w.index.query(x - r, x + r, z - r, z + r, (b) => {
    if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r && b.y + b.h / 2 > y + STEP_HEIGHT && b.y - b.h / 2 < y + tall) hit.push(b);
  });
  return hit;
}
const say = (list: Block[]): string[] => list.map((b) => `${b.shape ?? 'box'} ${b.w.toFixed(1)}x${b.h.toFixed(1)}x${b.d.toFixed(1)} at ${b.x.toFixed(1)},${(b.y - b.h / 2).toFixed(1)},${b.z.toFixed(1)}`);

/** Can a hero walk (no jumping) from one spot to another? Flood fill over the ground and anything low enough to step onto. */
function walkable(w: World, from: [number, number], to: [number, number]): boolean {
  const cell = 0.5, n = Math.round((w.d.half * 2) / cell), x0 = w.d.x - w.d.half, z0 = w.d.z - w.d.half;
  const at = (x: number, z: number): number => Math.floor((z - z0) / cell) * n + Math.floor((x - x0) / cell);
  const state = new Int8Array(n * n); // 0 unknown, 1 free, -1 blocked
  const free = (c: number): boolean => {
    if (!state[c]) {
      const x = x0 + ((c % n) + 0.5) * cell, z = z0 + (Math.floor(c / n) + 0.5) * cell, y = support(w, x, z, dimensionGround(x, z));
      state[c] = inTheWay(w, x, y, z, R).length ? -1 : 1;
    }
    return state[c] === 1;
  };
  const goal = at(...to), stack = [at(...from)], seen = new Uint8Array(n * n);
  if (!free(stack[0]!) || !free(goal)) return false;
  seen[stack[0]!] = 1;
  while (stack.length) {
    const c = stack.pop()!;
    if (c === goal) return true;
    const i = c % n, j = (c - i) / n;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= n || nj >= n) continue;
      const m = nj * n + ni;
      if (seen[m] || !free(m)) continue;
      seen[m] = 1;
      stack.push(m);
    }
  }
  return false;
}

/** Where the marked way from each arrival leads: the foot of the climb up the last lollipop, the fountain, the foot of the stack, the foot of the cat tree's spiral. */
const CENTREPIECE: Record<string, [number, number]> = { 'Candy Wasteland': [33.5, -7.5], 'Topsy-Turvy Mall': [4, 8], 'Low-Gravity Moon': [-4, -16.5], 'Cat World': [-0.1, -4.6] };

describe.each(worlds)('$d.name', (w) => {
  const { d, blocks } = w;
  const a = d.arrive;

  it('is where the lookups say it is', () => {
    expect(dimensionAt(a.x, a.z)).toBe(d);
    expect(dimensionAt(d.x, d.z)).toBe(d);
    expect(dimensionGround(d.x + d.half + 50, d.z)).toBeLessThan(-100);
  });

  it('lands you on something, and not inside anything', () => {
    for (const [x, z] of [[a.x, a.z], [a.x - 0.2, a.z - 1.5], [a.x + 1.4, a.z - 1.5]] as const) {
      expect(Math.abs(support(w, x, z, a.y) - a.y), `support under ${x},${z}`).toBeLessThanOrEqual(0.35);
      expect(say(inTheWay(w, x, support(w, x, z, a.y), z, R))).toEqual([]);
    }
  });

  it('keeps 4 m clear all round the arrival point', () => {
    expect(say(inTheWay(w, a.x, support(w, a.x, a.z, a.y), a.z, 4, 2.4))).toEqual([]);
  });

  it('keeps the spot for the gate home clear', () => {
    const x = a.x - 6, z = a.z + 6;
    expect(dimensionAt(x, z)).toBe(d);
    expect(say(inTheWay(w, x, support(w, x, z, a.y), z, 1.6, 3.2))).toEqual([]);
  });

  it('leaves the pickups by the arrival point in the open', () => {
    for (const [dx, dz] of [[4, 0], [7, -6], [6, -5]] as const) expect(say(inTheWay(w, a.x + dx, support(w, a.x + dx, a.z + dz, a.y), a.z + dz, 0.5))).toEqual([]);
  });

  it('lets you walk from the arrival point to its centrepiece', () => {
    const [cx, cz] = CENTREPIECE[d.name]!;
    expect(walkable(w, [a.x, a.z], [d.x + cx, d.z + cz])).toBe(true);
  });

  it('has no solid-looking prop you can walk through', () => {
    expect(walkThroughProps(blocks, dimensionGround)).toEqual([]);
  });

  it('marks small clutter as detail and stays inside its block budget', () => {
    expect(blocks.length).toBeGreaterThan(900);
    expect(blocks.length).toBeLessThanOrEqual(2500);
    for (const b of blocks) if (Math.max(b.w, b.h, b.d) <= 1.2) expect(b.detail, say([b])[0]).toBe(true);
  });
});

describe('things the game puts in the dimensions', () => {
  const top = (w: World, x: number, z: number): number => support(w, x, z, 1000);
  it('still has the perch for the star on the last lollipop and on the stack', () => {
    const candy = worlds[0]!, moon = worlds[2]!;
    const lolly = top(candy, candy.d.x + 20, candy.d.z - 10), stack = top(moon, moon.d.x - 20, moon.d.z - 20);
    expect(lolly).toBeGreaterThan(26); expect(lolly).toBeLessThan(29.6);
    expect(stack).toBeGreaterThan(56); expect(stack).toBeLessThan(62.7);
  });
  it('gives every dimension something tall to climb', () => {
    for (const w of worlds) expect(Math.max(...w.blocks.filter((b) => !b.ghost && Math.abs(b.x - w.d.x) < w.d.half && Math.abs(b.z - w.d.z) < w.d.half).map((b) => b.y + b.h / 2))).toBeGreaterThan(15);
  });
});

describe('Cat World', () => {
  const w = worlds.find((x) => x.d.name === 'Cat World')!;
  const { d } = w;

  it('is the fourth world, on its own island with its own sky and ground', () => {
    expect(DIMENSIONS.map((x) => x.name)).toEqual(['Candy Wasteland', 'Topsy-Turvy Mall', 'Low-Gravity Moon', 'Cat World']);
    for (const o of DIMENSIONS) if (o !== d) expect(Math.abs(o.x - d.x) + Math.abs(o.z - d.z)).toBeGreaterThan(o.half + d.half + 100);
    expect(new Set(DIMENSIONS.map((x) => x.sky)).size).toBe(DIMENSIONS.length);
    expect(new Set(DIMENSIONS.map((x) => x.groundColor)).size).toBe(DIMENSIONS.length);
    expect(d.gravity).toBe(1);
  });

  it('keeps the mat where the small cats wait open, near the arrival and walkable from it', () => {
    expect(Math.hypot(CAT_MAT.x - d.arrive.x, CAT_MAT.z - d.arrive.z)).toBeLessThan(20);
    expect(say(inTheWay(w, CAT_MAT.x, 0, CAT_MAT.z, CAT_MAT.r, 2.4))).toEqual([]);
    expect(walkable(w, [d.arrive.x, d.arrive.z], [CAT_MAT.x, CAT_MAT.z])).toBe(true);
  });

  it('has a cat tree you climb by its pads, every one a jump above the last, to a bed over 24 m up', () => {
    const tops: number[] = [];
    for (let i = 0; i < 24; i++) { const a = 1.6 + i * 0.75; tops.push(support(w, d.x + Math.cos(a) * 3.6, d.z - 10 + Math.sin(a) * 3.6, 0.4 + i)); }
    tops.forEach((t, i) => expect(t, `pad ${i}`).toBeCloseTo(0.4 + i, 6));
    expect(support(w, d.x, d.z - 10, 30)).toBeGreaterThan(24.4);
  });

  it('has a water bowl you jump into, wade through and climb out of, and boxes you walk into', () => {
    expect(support(w, d.x - 30, d.z - 14, 0)).toBe(0); // the bottom of the bowl is the ground: no standing on the water
    expect(w.blocks.some((b) => b.tag === 'water' && b.ghost && Math.abs(b.x - (d.x - 30)) < 0.01)).toBe(true);
    expect(support(w, d.x - 30 - 7 + 2.2, d.z - 14, 0.5)).toBeCloseTo(0.7, 6); // the ledge inside
    // The rim is one jump high (a hero jumps about 1.5 m), and you walk right up to it.
    expect(support(w, d.x - 30, d.z - 14 + 6.25, 1.4)).toBeLessThanOrEqual(1.45);
    expect(walkable(w, [d.arrive.x, d.arrive.z], [d.x - 30, d.z - 14 + 8])).toBe(true);
    for (const [x, z] of [[-38, 15], [-54.5, 2], [36.5, 44]] as const) expect(walkable(w, [d.arrive.x, d.arrive.z], [d.x + x, d.z + z]), `${x},${z}`).toBe(true);
  });
});
