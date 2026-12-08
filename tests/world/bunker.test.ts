import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { BASE_STATS, BODY_SIZE, createPlayer, stepPlayer } from '../../src/sim/player';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { BUNKER, CABIN, HALL, LOBBY, RIDE, buildBunker, bunkerAt, bunkerContent, bunkerGround, clearLiftShaft, floorRect, liftAt, liftExit, liftStops, openLift, previewFloor, rideView, steerLift, stepRide, toWorld, type LiftInput } from '../../src/world/bunker';
import { digits } from '../../src/world/bunker/kit';
import { DIMENSIONS } from '../../src/world/dimensions';
import { HOUSE_FLOOR, HOUSE_LIFT, SPAWN, buildHouse } from '../../src/world/house';
import { BOUNDS, CRAG, groundHeight } from '../../src/world/terrain';

const R = Math.max(BODY_SIZE.bram.r, BODY_SIZE.pip.r);
const TALL = Math.max(BODY_SIZE.bram.h, BODY_SIZE.pip.h);

const all = buildBunker();
const stops = liftStops();
const floors = BUNKER.floors.map((f) => {
  const r = floorRect(f);
  const blocks = all.filter((b) => b.x > r.minX - 5 && b.x < r.maxX + 5 && b.z > r.minZ - 5 && b.z < r.maxZ + 5);
  return { f, r, blocks, index: new BlockIndex(blocks, 8), stop: stops[f.id]! };
});
type Floor = (typeof floors)[number];

/** What a body at (x, z) near height y stands on: the floor, or the top of a solid no more than a step above y. */
function support(index: BlockIndex, x: number, z: number, y: number, ground: number): number {
  let top = ground;
  index.query(x, x, z, z, (b) => { const t = b.y + b.h / 2; if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(z - b.z) <= b.d / 2 && t <= y + STEP_HEIGHT && t > top) top = t; });
  return top;
}

/** Solid blocks that a body of radius r standing at (x, y, z) would be inside of or have to push through. */
function inTheWay(index: BlockIndex, x: number, y: number, z: number, r: number, tall = TALL): Block[] {
  const hit: Block[] = [];
  index.query(x - r, x + r, z - r, z + r, (b) => {
    if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r && b.y + b.h / 2 > y + STEP_HEIGHT && b.y - b.h / 2 < y + tall) hit.push(b);
  });
  return hit;
}
const say = (list: Block[]): string[] => list.map((b) => `${b.shape ?? 'box'} ${b.w.toFixed(1)}x${b.h.toFixed(1)}x${b.d.toFixed(1)} at ${b.x.toFixed(1)},${(b.y - b.h / 2).toFixed(1)},${b.z.toFixed(1)}`);

/** Every half-metre cell a hero can walk to (no jumping) from a spot, over a rectangle: [x, z] of each cell's middle. */
function reach(index: BlockIndex, rect: { minX: number; maxX: number; minZ: number; maxZ: number }, from: [number, number], y: number): [number, number][] {
  const cell = 0.5, nx = Math.ceil((rect.maxX - rect.minX) / cell), nz = Math.ceil((rect.maxZ - rect.minZ) / cell);
  const at = (x: number, z: number): number => Math.floor((z - rect.minZ) / cell) * nx + Math.floor((x - rect.minX) / cell);
  const mid = (c: number): [number, number] => [rect.minX + ((c % nx) + 0.5) * cell, rect.minZ + (Math.floor(c / nx) + 0.5) * cell];
  const free = (c: number): boolean => { const [x, z] = mid(c); return !inTheWay(index, x, support(index, x, z, y, y), z, R).length; };
  const seen = new Uint8Array(nx * nz), stack = [at(...from)], out: [number, number][] = [];
  if (!free(stack[0]!)) return out;
  seen[stack[0]!] = 1;
  while (stack.length) {
    const c = stack.pop()!;
    out.push(mid(c));
    const i = c % nx, j = (c - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= nx || nj >= nz) continue;
      const m = nj * nx + ni;
      if (seen[m]) continue;
      seen[m] = 1;
      if (free(m)) stack.push(m);
    }
  }
  return out;
}

describe('where the bunker is', () => {
  it('has ten floors, B1 to B10, each with a name, a blurb, a colour and an icon', () => {
    expect(BUNKER.floors.map((f) => f.label)).toEqual(['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10']);
    for (const f of BUNKER.floors) { expect(f.name.length).toBeGreaterThan(2); expect(f.blurb.length).toBeGreaterThan(5); expect(f.icon.length).toBeGreaterThan(1); expect(f.color).toBeGreaterThan(0); }
    expect(new Set(BUNKER.floors.map((f) => f.name)).size).toBe(10);
  });

  it('keeps every floor well apart from every other', () => {
    for (const a of floors) for (const b of floors) {
      if (a === b) continue;
      const gapX = Math.max(a.r.minX - b.r.maxX, b.r.minX - a.r.maxX), gapZ = Math.max(a.r.minZ - b.r.maxZ, b.r.minZ - a.r.maxZ);
      expect(Math.max(gapX, gapZ), `${a.f.label} and ${b.f.label}`).toBeGreaterThan(150);
    }
  });

  it('keeps every floor clear of the town, the crag and the pocket worlds', () => {
    for (const { f, r } of floors) {
      // game.ts takes anything west of the town's east edge + 300 m for the town itself.
      expect(r.minX, f.label).toBeGreaterThan(BOUNDS.maxX + 300 + 100);
      expect(Math.hypot(f.x - CRAG.x, f.z - CRAG.z)).toBeGreaterThan(CRAG.r + 500);
      for (const d of DIMENSIONS) {
        const gapX = Math.max(r.minX - (d.x + d.half), d.x - d.half - r.maxX), gapZ = Math.max(r.minZ - (d.z + d.half), d.z - d.half - r.maxZ);
        expect(Math.max(gapX, gapZ), `${f.label} and ${d.name}`).toBeGreaterThan(900); // further than a camera sees
      }
    }
  });

  it('answers the lookups: a floor inside its walls, nothing outside them', () => {
    for (const { f, r } of floors) {
      for (const [lx, lz] of [[0, 0], [0, CABIN.z], [-HALL.W / 2 + 0.5, 0.5], [HALL.W / 2 - 0.5, HALL.D - 0.5], [0, HALL.D / 2]] as const) {
        const p = toWorld(f, lx, lz);
        expect(bunkerAt(p.x, p.z), `${f.label} at ${lx},${lz}`).toBe(f);
        expect(bunkerGround(p.x, p.z)).toBe(f.y);
        expect(groundHeight(p.x, p.z)).toBe(f.y);
      }
      for (const [x, z] of [[r.minX - 2, f.z + 10], [r.maxX + 2, f.z + 10], [f.x, r.minZ - 2], [f.x, r.maxZ + 2]] as const) {
        expect(bunkerAt(x, z)).toBeNull();
        expect(groundHeight(x, z)).toBeLessThan(-100);
      }
    }
    expect(bunkerAt(0, 0)).toBeNull();
    expect(bunkerAt(SPAWN.x, SPAWN.z)).toBeNull();
    for (const d of DIMENSIONS) expect(bunkerAt(d.x, d.z)).toBeNull();
  });

  it('flags every block of a floor so that it is only drawn from nearby', () => {
    for (const { f, blocks } of floors) expect(blocks.filter((b) => !b.inside && !b.detail).length, f.label).toBe(0);
  });

  it('hands out each floor on its own for the viewer', () => {
    const one = previewFloor(4), f = BUNKER.floors[3]!, r = floorRect(f);
    expect(one.length).toBeGreaterThan(100);
    for (const b of one) { expect(b.x).toBeGreaterThan(r.minX - 3); expect(b.x).toBeLessThan(r.maxX + 3); expect(b.z).toBeGreaterThan(r.minZ - 3); expect(b.z).toBeLessThan(r.maxZ + 3); }
  });

  it('puts whatever lives on a floor inside that floor', () => {
    const life = bunkerContent();
    for (const s of [...life.spawns, ...life.pickups, ...life.rides]) expect(bunkerAt(s.x, s.z)?.id, `${s.kind} on B${s.floor}`).toBe(s.floor);
  });
});

describe.each(floors)('$f.label $f.name', (w: Floor) => {
  const { f, index, stop, r } = w;

  it('has a lift cabin you stand in, on its floor and inside nothing', () => {
    expect(bunkerAt(stop.x, stop.z)).toBe(f);
    expect(liftAt(stops, stop.x, stop.y, stop.z)).toBe(stop);
    for (const [dx, dz] of [[0, 0], [-1, 0], [1, 0], [0, -0.8], [0, 0.9]] as const) {
      const y = support(index, stop.x + dx, stop.z + dz, f.y, f.y);
      expect(Math.abs(y - f.y), `floor under ${dx},${dz}`).toBeLessThanOrEqual(0.1);
      expect(say(inTheWay(index, stop.x + dx, y, stop.z + dz, R))).toEqual([]);
    }
    // Where the companion is put, a step out of the cabin.
    const e = liftExit(stop, stop.front - 0.2, 0.3);
    expect(say(inTheWay(index, e.x, f.y, e.z, R))).toEqual([]);
  });

  it('keeps the lobby clear', () => {
    const bad: Block[] = [];
    for (let lx = LOBBY.x0 + 0.5; lx <= LOBBY.x1 - 0.5; lx += 0.5) for (let lz = LOBBY.z0 + 1.2; lz <= LOBBY.z1; lz += 0.5) {
      const p = toWorld(f, lx, lz);
      for (const b of inTheWay(index, p.x, support(index, p.x, p.z, f.y, f.y), p.z, R)) if (!bad.includes(b)) bad.push(b);
    }
    expect(say(bad)).toEqual([]);
  });

  it('lets a hero walk from the lift through the lobby and out into the hall, and nowhere else', () => {
    const cells = reach(index, r, [stop.x, stop.z], f.y);
    const local = cells.map(([x, z]) => [x - f.x, z - f.z] as const);
    const lobbyEnd = local.some(([x, z]) => Math.abs(x) < 0.5 && Math.abs(z - (LOBBY.z1 - 0.5)) < 0.5);
    expect(lobbyEnd, 'reaches the far end of the lobby').toBe(true);
    // A good part of the hall beyond the lobby is walkable from the lift: at least 400 square metres of it.
    expect(local.filter(([, z]) => z > LOBBY.z1).length * 0.25).toBeGreaterThan(400);
    // Sealed: nobody walks out through a wall or round the back of the lift.
    for (const [x, z] of local) {
      expect(Math.abs(x), `x ${x}, z ${z}`).toBeLessThan(HALL.W / 2);
      expect(z).toBeLessThan(HALL.D);
      expect(z).toBeGreaterThan(CABIN.z - CABIN.d / 2);
    }
  });

  it('really is walked out of: a hero heading straight out of the cabin ends up in the hall', () => {
    for (const id of ['bram', 'pip'] as const) {
      const p = createPlayer(id, stop.x, stop.y + 0.05, stop.z);
      for (let i = 0; i < 60 * 4; i++) stepPlayer(p, { mx: 0, mz: 1, jump: false, sprint: false }, BASE_STATS[id], 1 / 60, index, groundHeight);
      expect(p.body.z - f.z, `${id} local z`).toBeGreaterThan(4);
      expect(Math.abs(p.body.x - f.x)).toBeLessThan(1.5);
      expect(Math.abs(p.body.y - f.y)).toBeLessThan(0.1);
    }
  });

  it('has a ceiling over all of it, at the height the floor says', () => {
    expect(f.h).toBeGreaterThanOrEqual(9);
    expect(f.h).toBeLessThanOrEqual(12);
    for (const [lx, lz] of [[0, 4], [-30, 5], [30, 45], [0, 25], [-17, 31], [20, 12]] as const) {
      const p = toWorld(f, lx, lz);
      let roof = Infinity;
      index.query(p.x, p.x, p.z, p.z, (b) => { const bot = b.y - b.h / 2; if (Math.abs(p.x - b.x) <= b.w / 2 && Math.abs(p.z - b.z) <= b.d / 2 && bot > f.y + 3 && b.w > 20 && b.d > 20 && bot < roof) roof = bot; });
      expect(roof, `roof over ${lx},${lz}`).toBeLessThanOrEqual(f.y + 12.01);
      expect(roof).toBeGreaterThanOrEqual(f.y + 9 - 0.01);
    }
  });
});

describe('the lift in the garage', () => {
  const garage = stops[0]!;
  const blocks = [...clearLiftShaft(buildHouse()), ...all.filter((b) => Math.abs(b.x) < 100 && Math.abs(b.z) < 100)];
  const index = new BlockIndex(blocks, 4);

  it('is the first stop, at the spot the house exports', () => {
    expect(garage.level).toBe(0);
    expect([garage.x, garage.y, garage.z]).toEqual([HOUSE_LIFT.x, HOUSE_FLOOR, HOUSE_LIFT.z]);
    expect(stops.map((s) => s.level)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(bunkerAt(garage.x, garage.z)).toBeNull();
  });

  it('has room to stand in, with nothing of the house left in the shaft', () => {
    expect(say(inTheWay(index, garage.x, HOUSE_FLOOR, garage.z, R))).toEqual([]);
    expect(liftAt(stops, garage.x, HOUSE_FLOOR, garage.z)).toBe(garage);
    const cabin = all.filter((b) => Math.abs(b.x) < 100 && Math.abs(b.z) < 100);
    expect(cabin.length).toBeGreaterThan(10);
    expect(cabin.every((b) => b.inside)).toBe(true);
  });

  it('can be walked to from where the game starts, and leaves the start clear', () => {
    expect(say(inTheWay(index, SPAWN.x, HOUSE_FLOOR, SPAWN.z, R))).toEqual([]);
    const cells = reach(index, { minX: 8, maxX: 19, minZ: -6.5, maxZ: 6.5 }, [SPAWN.x, SPAWN.z], HOUSE_FLOOR);
    expect(cells.some(([x, z]) => Math.abs(x - garage.x) < 0.4 && Math.abs(z - garage.z) < 0.4)).toBe(true);
  });

  it('is not somewhere you stand by accident: the start and the driveway are not in it', () => {
    expect(liftAt(stops, SPAWN.x, SPAWN.y, SPAWN.z)).toBeNull();
    expect(liftAt(stops, 13, 0, 11)).toBeNull();
    expect(liftAt(stops, garage.x, HOUSE_FLOOR + 3, garage.z)).toBeNull(); // on the roof above it
  });
});

describe('the lift itself', () => {
  const still: LiftInput = { lookX: 0, lookY: 0, stickX: 0, stickY: 0, moveX: 0, moveY: 0, nudge: 0, confirm: false, cancel: false };
  const dt = 1 / 60;

  it('steps round the floors with the move keys, and repeats while they are held', () => {
    const s = openLift(0, 11);
    expect(steerLift(s, dt, { ...still, moveY: -1 })).toBe('open');
    expect(s.sel).toBe(1);
    steerLift(s, dt, { ...still, moveY: -1 });
    expect(s.sel).toBe(1); // still the same press
    steerLift(s, dt, still);
    steerLift(s, dt, { ...still, moveY: 1 });
    expect(s.sel).toBe(0);
    steerLift(s, dt, still);
    steerLift(s, dt, { ...still, moveY: 1 });
    expect(s.sel).toBe(10); // round the top
    for (let i = 0; i < 60; i++) steerLift(s, dt, { ...still, moveX: 1 });
    expect(s.sel).toBeGreaterThan(1);
    expect(s.sel).toBeLessThan(10);
  });

  it('points with a stick or the mouse, and takes a nudge', () => {
    const s = openLift(3, 11);
    steerLift(s, dt, { ...still, stickY: 1 }); // straight down: half way round
    expect([5, 6]).toContain(s.sel);
    steerLift(s, dt, { ...still, nudge: 1 });
    expect([6, 7]).toContain(s.sel);
    const m = openLift(3, 11);
    for (let i = 0; i < 20; i++) steerLift(m, dt, { ...still, lookY: -0.05 }); // up: the garage
    expect(m.sel).toBe(0);
  });

  it('does nothing on the press that opened it, closes on cancel and on picking the floor it is at', () => {
    const s = openLift(2, 11);
    expect(steerLift(s, dt, { ...still, confirm: true })).toBe('open');
    for (let i = 0; i < 12; i++) steerLift(s, dt, still);
    expect(steerLift(s, dt, { ...still, confirm: true })).toBe('close');
    const c = openLift(2, 11);
    for (let i = 0; i < 12; i++) steerLift(c, dt, still);
    expect(steerLift(c, dt, { ...still, cancel: true })).toBe('close');
  });

  it('rides: doors shut, the counter runs through the floors, the rider is moved once, doors open', () => {
    const s = openLift(0, 11);
    for (let i = 0; i < 12; i++) steerLift(s, dt, still);
    for (let k = 0; k < 7; k++) steerLift(s, dt, { ...still, nudge: 1 });
    expect(s.sel).toBe(7);
    expect(steerLift(s, dt, { ...still, confirm: true })).toBe('go');
    expect(s.phase).toBe('ride');
    let arrived = 0, ticks = 0, steps = 0, doorsAtArrival = -1;
    const seen: number[] = [];
    for (; steps < 60 * 10; steps++) {
      const r = stepRide(s, dt);
      if (r.tick) { ticks++; seen.push(s.shown); }
      if (r.arrive) { arrived++; doorsAtArrival = rideView(s).doors; }
      if (r.done) break;
    }
    expect(arrived).toBe(1);
    expect(doorsAtArrival).toBeGreaterThan(0.98);
    expect(seen).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(ticks).toBe(7);
    expect(rideView(s).doors).toBeLessThan(0.02);
    const took = steps / 60;
    expect(took).toBeGreaterThan(RIDE.close + RIDE.base + RIDE.open);
    expect(took).toBeLessThanOrEqual(RIDE.close + RIDE.max + RIDE.open + 0.05);
  });

  it('knows who is standing in which stop', () => {
    for (const s of stops) {
      expect(liftAt(stops, s.x, s.y, s.z)).toBe(s);
      const out = liftExit(s, s.front + 3);
      expect(liftAt(stops, out.x, s.y, out.z)).toBeNull();
      const side = liftExit(s, 0, s.half + 0.6);
      expect(liftAt(stops, side.x, s.y, side.z)).toBeNull();
    }
  });
});

describe('numbers on the walls', () => {
  it('builds a figure out of bars, widest for two digits', () => {
    expect(digits(8, 1, 0xffffff).length).toBe(7);
    expect(digits(1, 1, 0xffffff).length).toBe(2);
    expect(digits(10, 1, 0xffffff).length).toBe(8);
    const span = (n: number): number => { const b = digits(n, 2, 0xffffff); return Math.max(...b.map((k) => k.x + k.w / 2)) - Math.min(...b.map((k) => k.x - k.w / 2)); };
    expect(span(10)).toBeGreaterThan(span(8));
    // Read from the front (looking along -z, +x is on the reader's right), the 1 of "10" comes first: on the -x side.
    const ten = digits(10, 2, 0xffffff), one = ten.filter((k) => k.x < 0), nought = ten.filter((k) => k.x > 0);
    expect(one.length).toBe(2);
    expect(nought.length).toBe(6);
  });
});
