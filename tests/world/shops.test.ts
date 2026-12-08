import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { STREETS, at } from '../../src/world/kit';
import { HALL_SITE, MOTEL_SITE, SHOP_KINDS, communityHall, downtown, motel, previewShop, thresholds, type Lot } from '../../src/world/shops';

/** The body the job names: Bram, 0.30 m round the middle and 1.95 m tall. */
const R = 0.3, TALL = 1.95, CELL = 0.25, BUDGET = 14_000;

const town = downtown(new Rng(1));
// The motel and the community hall are stood out of town by town.ts; here they are stood in the same places.
const world: Block[] = [...town.blocks, ...at(communityHall(), HALL_SITE.x, HALL_SITE.z), ...at(motel(new Rng(2)), MOTEL_SITE.x, MOTEL_SITE.z)];
const index = new BlockIndex(world, 2);

/** The level a body ends on when it moves to (x, z) from a floor at y, or null where something is in its way. */
function stand(x: number, z: number, y: number): number | null {
  const near: Block[] = [];
  index.query(x - R, x + R, z - R, z + R, (s) => { if (Math.abs(x - s.x) < s.w / 2 + R && Math.abs(z - s.z) < s.d / 2 + R) near.push(s); });
  let floor = 0;
  for (const s of near) { const top = s.y + s.h / 2; if (top <= y + STEP_HEIGHT + 1e-6 && top > floor) floor = top; }
  for (const s of near) if (s.y + s.h / 2 > floor + 1e-6 && s.y - s.h / 2 < floor + TALL - 1e-6) return null;
  return floor;
}

interface Reach { deepest: number; at: (x: number, z: number, y: number) => boolean }

/**
 * Everywhere a body can walk to from a door spot without leaving the building's lot: steps of a quarter metre, climbing what
 * the simulation lets it climb. Outside the lot it may only stand in the strip in front of the door it started at.
 */
function walk(door: { x: number; z: number; yaw: number }, lot: Lot): Reach {
  const fx = Math.sin(door.yaw), fz = Math.cos(door.yaw);
  const seen = new Map<string, number[]>(), key = (i: number, j: number): string => `${i},${j}`;
  const y0 = stand(door.x, door.z, 0.3);
  let deepest = -1;
  if (y0 === null) return { deepest, at: () => false };
  const queue: [number, number, number][] = [[0, 0, y0]];
  seen.set(key(0, 0), [y0]);
  while (queue.length) {
    const [i, j, y] = queue.pop()!;
    deepest = Math.max(deepest, i * CELL);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj, along = ni * CELL, lat = nj * CELL;
      const x = door.x + fx * along + fz * lat, z = door.z + fz * along - fx * lat;
      const inLot = x > lot.x0 - 0.01 && x < lot.x1 + 0.01 && z > lot.z0 - 0.01 && z < lot.z1 + 0.01;
      if (!inLot && !(along >= -0.3 && along < 1.8 && Math.abs(lat) <= 1.2)) continue;
      const ny = stand(x, z, y);
      if (ny === null) continue;
      const levels = seen.get(key(ni, nj));
      if (levels?.some((l) => Math.abs(l - ny) < 0.05)) continue;
      if (levels) levels.push(ny); else seen.set(key(ni, nj), [ny]);
      queue.push([ni, nj, ny]);
    }
  }
  return {
    deepest,
    at: (x, z, y) => {
      const along = (x - door.x) * fx + (z - door.z) * fz, lat = (x - door.x) * fz - (z - door.z) * fx;
      for (let i = Math.round(along / CELL) - 2; i <= Math.round(along / CELL) + 2; i++) for (let j = Math.round(lat / CELL) - 2; j <= Math.round(lat / CELL) + 2; j++) {
        if (seen.get(key(i, j))?.some((l) => Math.abs(l - y) < 0.12)) return true;
      }
      return false;
    },
  };
}

const lotOf = (name: string | undefined): Lot => {
  const lot = town.lots.find((l) => l.name === name);
  if (!lot) throw new Error(`no lot for ${name}`);
  return lot;
};
const reach = new Map(town.doors.map((d) => [d, walk(d, lotOf(d.name))] as const));

describe('downtown', () => {
  it('keeps to its block budget', () => {
    expect(town.blocks.length).toBeGreaterThan(5000);
    expect(town.blocks.length).toBeLessThanOrEqual(BUDGET);
  });

  it('names a door for every business, and lists the landmarks', () => {
    const kinds = new Set<string>(SHOP_KINDS);
    for (const d of town.doors) expect(kinds.has(d.name ?? ''), `door "${d.name}"`).toBe(true);
    for (const kind of SHOP_KINDS) expect(town.doors.some((d) => d.name === kind), `a door for ${kind}`).toBe(true);
    const places = town.places.map((p) => p.name);
    for (const name of ['Diner', 'Arcade', 'Gas station', 'Pizza place', 'Post office', 'Cinema', 'Town hall', 'Supermarket', 'Police station', 'Library']) expect(places).toContain(name);
    expect(town.places.find((p) => p.name === 'Diner')).toMatchObject({ x: -54.4, z: 32.5 });
    expect(town.places.find((p) => p.name === 'Arcade')).toMatchObject({ x: -65.6, z: 54 });
    expect(town.places.find((p) => p.name === 'Gas station')).toMatchObject({ x: -66, z: 168 });
    expect(new Set(places).size).toBe(places.length);
    expect(SHOP_KINDS.length).toBeGreaterThanOrEqual(34);
  });

  it('lets a body walk in at every door, at least three metres past the wall', () => {
    const shut: string[] = [];
    // A door spot is 1.5 m outside its wall, so three metres indoors is 4.5 m along the way it faces.
    for (const [d, r] of reach) if (r.deepest < 4.5) shut.push(`${d.name} (${d.x.toFixed(1)}, ${d.z.toFixed(1)}): ${r.deepest.toFixed(2)} m`);
    expect(shut).toEqual([]);
  });

  it('puts every door spot on open pavement, clear of the road', () => {
    for (const d of town.doors) {
      expect(stand(d.x, d.z, 0.3), `${d.name} door spot`).not.toBeNull();
      for (const s of STREETS) {
        const along = s.axis === 'x' ? d.x : d.z, across = s.axis === 'x' ? d.z : d.x;
        if (along > s.a && along < s.b) expect(Math.abs(across - s.at), `${d.name} door spot off ${s.axis}=${s.at}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    const out = thresholds(town.doors);
    expect(out.length).toBe(town.doors.length);
    expect(Math.hypot(out[0]!.x - town.doors[0]!.x, out[0]!.z - town.doors[0]!.z)).toBeCloseTo(1.5);
  });

  it('can reach every named nook from a door of its building, upstairs ones included', () => {
    const lost: string[] = [];
    for (const n of town.nooks) {
      const ways = [...reach].filter(([d]) => d.name === n.shop);
      if (!ways.some(([, r]) => r.at(n.x, n.z, n.y))) lost.push(`${n.name} in ${n.shop}`);
    }
    expect(lost).toEqual([]);
    expect(town.nooks.filter((n) => n.y > 2.5).length).toBeGreaterThanOrEqual(8);
  });

  it('stands a keeper behind a counter on a floor, in the open', () => {
    const bad: string[] = [];
    for (const c of town.counters) {
      const y = stand(c.x, c.z, (c.y ?? 0.2) + 0.05);
      if (y === null || Math.abs(y - (c.y ?? 0.2)) > 0.06) bad.push(`${c.name} keeper at ${c.x.toFixed(1)}, ${c.z.toFixed(1)}: ${y}`);
    }
    expect(bad).toEqual([]);
    expect(town.counters.length).toBeGreaterThanOrEqual(30);
  });

  it('leaves the streets clear: nothing solid over 0.3 m within 3.5 m of a centre line', () => {
    const bad: string[] = [];
    for (const b of town.blocks) {
      if (b.ghost || b.y + b.h / 2 <= 0.3) continue;
      for (const s of STREETS) {
        const lo = s.axis === 'x' ? b.x - b.w / 2 : b.z - b.d / 2, hi = s.axis === 'x' ? b.x + b.w / 2 : b.z + b.d / 2;
        const near = s.axis === 'x' ? Math.abs(b.z - s.at) - b.d / 2 : Math.abs(b.x - s.at) - b.w / 2;
        if (hi > s.a && lo < s.b && near < 3.5) bad.push(`${b.w}x${b.h}x${b.d} at ${b.x.toFixed(1)}, ${b.z.toFixed(1)} on ${s.axis}=${s.at}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('builds on no street or sidewalk, and no lot on another', () => {
    for (const l of town.lots) {
      expect(l.x1 - l.x0).toBeGreaterThan(3);
      for (const s of STREETS) {
        const lo = s.axis === 'x' ? l.x0 : l.z0, hi = s.axis === 'x' ? l.x1 : l.z1, c0 = s.axis === 'x' ? l.z0 : l.x0, c1 = s.axis === 'x' ? l.z1 : l.x1;
        if (hi > s.a && lo < s.b) expect(Math.max(c0 - s.at, s.at - c1), `${l.name} against ${s.axis}=${s.at}`).toBeGreaterThanOrEqual(6.7 - 1e-6);
      }
      for (const m of town.lots) if (m !== l) expect(Math.min(l.x1, m.x1) - Math.max(l.x0, m.x0) > 0.02 && Math.min(l.z1, m.z1) - Math.max(l.z0, m.z0) > 0.02, `${l.name} on ${m.name}`).toBe(false);
    }
  });

  it('rolls the town\'s dice a fixed number of times, and builds the same town from the same seed', () => {
    const a = new Rng(5), b = new Rng(5);
    downtown(a);
    for (let i = 0; i < 148; i++) b.next();
    expect(a.next()).toBe(b.next());
    const m = new Rng(9), n = new Rng(9);
    motel(m);
    for (let i = 0; i < 21; i++) n.next();
    expect(m.next()).toBe(n.next());
    const again = downtown(new Rng(1)).blocks;
    expect(again.length).toBe(town.blocks.length);
    expect(again[4000]).toEqual(town.blocks[4000]);
    expect(again[4000]).not.toBe(town.blocks[4000]);
  });

  it('flags what is indoors and keeps every prefab within reason', () => {
    for (const kind of SHOP_KINDS) {
      const blocks = previewShop(kind);
      expect(blocks.length, kind).toBeGreaterThan(100);
      expect(blocks.length, kind).toBeLessThan(1100); // the motel: eighteen furnished rooms and their finish
      expect(blocks.filter((b) => b.inside).length, `${kind} fittings`).toBeGreaterThan(40);
      for (const b of blocks) expect(Number.isFinite(b.x + b.y + b.z) && b.w > 0 && b.h > 0 && b.d > 0, `${kind} block`).toBe(true);
    }
  });
});
