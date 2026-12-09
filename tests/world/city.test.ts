import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { BASE_STATS, BODY_SIZE, createPlayer, stepPlayer } from '../../src/sim/player';
import { ROADS, buildLanes } from '../../src/sim/traffic';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { BANK_STEPS, CITY, CITY_STREETS, SQUARE, STEP, buildCity } from '../../src/world/city';
import { BOUNDS, CANAL, RIVER, groundHeight } from '../../src/world/terrain';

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

const city = buildCity();
const blocks = city.blocks;
const solid = new BlockIndex(blocks.filter((b) => !b.ghost), 8);
const top = (b: Block): number => b.y + b.h / 2;

describe('the city across the river', () => {
  it('lies inside the bounds, east of the river', () => {
    for (const b of blocks) {
      expect(b.x - b.w / 2).toBeGreaterThanOrEqual(CITY_STREETS[0]!.a - 1e-6); // Hollow Lane's new stretch starts at the old end of town
      expect(b.x + b.w / 2).toBeLessThanOrEqual(BOUNDS.maxX + 1e-6);
      expect(b.z - b.d / 2).toBeGreaterThanOrEqual(BOUNDS.minZ - 1e-6);
      expect(b.z + b.d / 2).toBeLessThanOrEqual(BOUNDS.maxZ + 1e-6);
    }
    expect(CITY.x0).toBeGreaterThan(RIVER.x1);
    expect(CITY.x1).toBeLessThanOrEqual(BOUNDS.maxX);
  });

  it('stays within its block budget, most of it detail', () => {
    expect(blocks.length).toBeLessThan(20_000);
    expect(blocks.filter((b) => !b.detail && !b.inside).length).toBeLessThan(6500);
  });

  it('is reached by road: every city street joins the lane net that town cars drive', () => {
    const net = buildLanes(ROADS);
    // Walk the net from a town lane and see that it reaches a lane on every city street.
    const start = net.edges.find((e) => e.kind === 'lane' && Math.abs(e.pts[0]!) < 150 && Math.abs(e.pts[1]!) < 150)!;
    const seen = new Set([start.id]), todo = [start.id];
    while (todo.length) for (const n of net.edges[todo.pop()!]!.next) if (!seen.has(n)) { seen.add(n); todo.push(n); }
    for (const s of CITY_STREETS) {
      const on = net.edges.filter((e) => e.kind === 'lane' && seen.has(e.id) && (s.axis === 'x'
        ? Math.abs(e.pts[1]! - s.at) < 4 && e.pts[0]! > Math.max(s.a, 280) - 1
        : Math.abs(e.pts[0]! - s.at) < 4));
      expect(on.length, `street ${s.axis}=${s.at}`).toBeGreaterThan(0);
    }
    // And on foot or wheels: the road bridge carries Hollow Lane flush over the river.
    for (let x = RIVER.x0 - 1; x <= RIVER.x1 + 1; x += 0.5) {
      let deck = -Infinity;
      solid.query(x, x, 20, 20, (b) => { if (Math.abs(b.x - x) <= b.w / 2 && Math.abs(b.z - 20) <= b.d / 2 && top(b) <= 0.5) deck = Math.max(deck, top(b)); });
      expect(Math.max(deck, groundHeight(x, 20)), `x ${x}`).toBeGreaterThan(-0.05);
    }
  });

  it('has nothing to walk through: no ghost that looks solid where a hero could stand', () => {
    // The walk-in businesses are downtown's own, borrowed whole; their tests are in shops.test.ts.
    expect(walkThroughProps(blocks.filter((b) => !city.borrowed.has(b)), groundHeight)).toEqual([]);
  }, 30_000); // samples every ghost in the district: a few seconds

  it('has no floor at water level in the river or the canal, away from the bridges', () => {
    const bad: string[] = [];
    const crossings = (x: number, z: number): boolean => (x <= RIVER.x1 + 1 && [20, -60, 140].some((c) => Math.abs(z - c) < 9))
      || (x > RIVER.x1 && CITY_STREETS.some((s) => s.axis === 'z' && Math.abs(x - s.at) < 9)) || [325, 425].some((c) => Math.abs(x - c) < 3)
      || BANK_STEPS.some((k) => Math.abs((k.axis === 'z' ? z : x) - k.at) < STEP.wide / 2 + 0.5 && Math.abs((k.axis === 'z' ? x : z) - k.face) < 4);
    for (let z = BOUNDS.minZ + 2; z < BOUNDS.maxZ - 2; z += 1.5) for (let x = RIVER.x0 + 1.5; x < RIVER.x1 - 1; x += 1.5) {
      if (crossings(x, z)) continue;
      solid.query(x, x, z, z, (b) => { if (Math.abs(b.x - x) < b.w / 2 && Math.abs(b.z - z) < b.d / 2 && top(b) > RIVER.bed + 0.3) bad.push(`river ${x},${z}`); });
      expect(groundHeight(x, z)).toBe(RIVER.bed);
    }
    for (let x = RIVER.x1 + 1.5; x < CANAL.x1 - 1; x += 1.5) for (let z = CANAL.z0 + 1.5; z < CANAL.z1 - 1; z += 1.5) {
      if (crossings(x, z)) continue;
      solid.query(x, x, z, z, (b) => { if (Math.abs(b.x - x) < b.w / 2 && Math.abs(b.z - z) < b.d / 2 && top(b) > CANAL.bed + 0.3) bad.push(`canal ${x},${z}`); });
      expect(groundHeight(x, z)).toBe(CANAL.bed);
    }
    expect(bad.slice(0, 10)).toEqual([]);
    expect(blocks.filter((b) => b.tag === 'water').length).toBe(2);
  });

  it('has steps down into the river and the canal: both heroes walk in, wade across and walk out the far side', () => {
    const index = new BlockIndex(blocks, 8);
    // Straight across between each pair of facing steps, from the land on one bank to the land on the other.
    const routes: [number, number, number, number][] = [
      [250, -150, 279, -150], [250, 90, 279, 90], // the river, west to east
      [279, -150, 250, -150], // and back
      [375, 62.5, 375, 77.6], [375, 77.6, 375, 62.5], // the canal, north to south and back
    ];
    for (const who of ['bram', 'pip'] as const) for (const [x0, z0, x1, z1] of routes) {
      const pl = createPlayer(who, x0, groundHeight(x0, z0) + 0.05, z0), p = pl.body;
      const len = Math.hypot(x1 - x0, z1 - z0), mx = (x1 - x0) / len, mz = (z1 - z0) / len;
      let low = Infinity;
      for (let i = 0; i < 60 * 20 && (x1 - p.x) * mx + (z1 - p.z) * mz > 0.3; i++) {
        stepPlayer(pl, { mx, mz, jump: false, sprint: false }, BASE_STATS[who], 1 / 60, index, groundHeight);
        low = Math.min(low, p.y);
      }
      const at = `${who} ${x0},${z0} -> ${x1},${z1}: reached ${p.x.toFixed(1)},${p.y.toFixed(2)},${p.z.toFixed(1)}`;
      expect(Math.hypot(p.x - x1, p.z - z1), at).toBeLessThan(0.6);
      expect(p.y, at).toBeGreaterThan(-0.05); // back up on the bank
      expect(low, at).toBeLessThan(Math.max(RIVER.bed, CANAL.bed) + 0.1); // and it did go down to the bed
    }
  }, 30_000);

  it('keeps the streets clear: nothing solid on the carriageway', () => {
    const bad: string[] = [];
    for (const s of CITY_STREETS) for (let t = Math.max(s.a, 285); t < s.b; t += 2) for (const off of [-3, 0, 3]) {
      const x = s.axis === 'x' ? t : s.at + off, z = s.axis === 'x' ? s.at + off : t;
      solid.query(x, x, z, z, (b) => { if (Math.abs(b.x - x) < b.w / 2 && Math.abs(b.z - z) < b.d / 2 && top(b) > 0.3 && b.y - b.h / 2 < 2) bad.push(`${s.axis}=${s.at} at ${x},${z}`); });
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it('has a square with billboards, a stage, a big screen and 6 to 8 entertainer spots', () => {
    const near = blocks.filter((b) => Math.hypot(b.x - SQUARE.x, b.z - SQUARE.z) < 70);
    expect(near.filter((b) => b.glow && b.ghost && b.h >= 4).length).toBeGreaterThan(8);
    expect(city.acts.length).toBeGreaterThanOrEqual(6);
    expect(city.acts.length).toBeLessThanOrEqual(8);
    for (const a of city.acts) expect(Math.hypot(a.x - SQUARE.x, a.z - SQUARE.z)).toBeLessThan(45);
    expect(city.doors.length).toBeGreaterThanOrEqual(6);
  });
});
