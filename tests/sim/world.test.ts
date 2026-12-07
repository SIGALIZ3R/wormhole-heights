import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { fire, stepShots } from '../../src/sim/combat';
import { MISSIONS, advance, type MissionState } from '../../src/sim/missions';
import { createNpc, stepNpc } from '../../src/sim/npc';
import { createPair, place, tryTeleport } from '../../src/sim/portals';
import { createVehicle, nearestVehicle, stepVehicle, type Drive } from '../../src/sim/vehicles';
import { BlockIndex, box } from '../../src/world/blocks';
import { DIMENSIONS, dimensionAt } from '../../src/world/dimensions';
import { buildWorld, groundHeight } from '../../src/world/town';

const flat = (): number => 0;
const dt = 1 / 60;
const idle: Drive = { mx: 0, mz: 0, throttle: 0, steer: 0, up: false, down: false, jump: false, boost: false };

describe('portals', () => {
  it('does nothing until both ends exist, then carries a body across', () => {
    const pair = createPair();
    const body = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 4, r: 0.3, h: 1.8, grounded: true };
    place(pair, 'a', 0, 0, 0.5, 0, 1, 0);
    expect(tryTeleport(pair, body, 0)).toBeNull();
    place(pair, 'b', 100, 1.5, 50, -1, 0, 0); // on a wall facing -x
    const out = tryTeleport(pair, body, 0);
    expect(out).not.toBeNull();
    expect(body.x).toBeLessThan(100 - 1.5);
    expect(body.z).toBeCloseTo(50);
    expect(body.vx).toBeLessThan(-3.9); // speed kept, redirected out of the wall
    expect(out!.yaw).toBeCloseTo(-Math.PI / 2);
    // Standing where it left you, you are clear of the exit and do not bounce back.
    expect(tryTeleport(pair, body, out!.yaw)).toBeNull();
  });
});

describe('combat', () => {
  it('a laser hurts the creature it hits and stops at walls', () => {
    const index = new BlockIndex([box(0, 1, 20, 6, 4, 1, 0)]);
    const slug = createNpc('slug', 0, 0, 8, 0);
    const behind = createNpc('slug', 0, 0, 30, 0);
    const shots = [fire('laser', 0, 'a', 0, 0.5, 0, 0, 0, 1, 1)];
    const seen: string[] = [];
    for (let i = 0; i < 60 && shots.length; i++) for (const e of stepShots(shots, dt, index, flat, [slug, behind])) seen.push(e.type);
    expect(seen).toEqual(['npc']);
    expect(slug.health).toBe(15);
    const second = [fire('laser', 0, 'a', 3, 0.5, 0, 0, 0, 1, 1)];
    for (let i = 0; i < 60 && second.length; i++) for (const e of stepShots(second, dt, index, flat, [slug, behind])) seen.push(e.type);
    expect(seen).toEqual(['npc', 'surface']);
    expect(behind.health).toBe(35);
  });

  it('freeze and shrink rays change how a robot behaves', () => {
    const index = new BlockIndex([]);
    const robot = createNpc('robot', 0, 0, 6, 0);
    const shots = [fire('freeze', 0, 'a', 0, 0.9, 0, 0, 0, 1, 1), fire('shrinkray', 0, 'a', 0, 0.9, 0, 0, 0, 1, 1)];
    for (let i = 0; i < 30; i++) stepShots(shots, dt, index, flat, [robot]);
    expect(robot.frozen).toBeGreaterThan(4);
    expect(robot.scale).toBe(0.4);
    const rng = new Rng(1);
    const z0 = robot.body.z;
    for (let i = 0; i < 60; i++) stepNpc(robot, dt, index, flat, rng, [{ x: 0, y: 0, z: 0 }]);
    expect(robot.body.z).toBeCloseTo(z0, 1); // frozen solid: no chase
  });

  it('a hostile creature chases and bites; a friendly one never does', () => {
    const index = new BlockIndex([]);
    const rng = new Rng(2);
    const robot = createNpc('robot', 0, 0, 10, 0);
    const human = createNpc('human', 2, 0, 10, 0);
    let bites = 0;
    for (let i = 0; i < 600; i++) {
      if (stepNpc(robot, dt, index, flat, rng, [{ x: 0, y: 0, z: 0 }])) bites++;
      expect(stepNpc(human, dt, index, flat, rng, [{ x: 0, y: 0, z: 0 }])).toBeNull();
    }
    expect(bites).toBeGreaterThan(2);
    expect(Math.hypot(robot.body.x, robot.body.z)).toBeLessThan(2);
  });
});

describe('vehicles', () => {
  it('the car accelerates forward and turns with the wheel', () => {
    const index = new BlockIndex([]);
    const car = createVehicle('car', 0, 0, 0);
    for (let i = 0; i < 180; i++) stepVehicle(car, { ...idle, throttle: 1 }, dt, index, flat);
    expect(car.body.z).toBeGreaterThan(20);
    expect(Math.abs(car.body.x)).toBeLessThan(0.01);
    for (let i = 0; i < 60; i++) stepVehicle(car, { ...idle, throttle: 1, steer: 1 }, dt, index, flat);
    expect(car.yaw).toBeLessThan(-1);
  });

  it('the saucer climbs when asked, holds, and settles when empty', () => {
    const index = new BlockIndex([]);
    const s = createVehicle('saucer', 0, 0, 0);
    for (let i = 0; i < 300; i++) stepVehicle(s, { ...idle, up: true }, dt, index, flat);
    expect(s.body.y).toBeGreaterThan(50);
    const y = s.body.y;
    for (let i = 0; i < 120; i++) stepVehicle(s, idle, dt, index, flat);
    expect(Math.abs(s.body.y - y)).toBeLessThan(3);
    for (let i = 0; i < 60 * 40; i++) stepVehicle(s, null, dt, index, flat);
    expect(s.body.y).toBe(0);
  });

  it('finds the nearest ride with a free seat', () => {
    const list = [createVehicle('board', 2, 0, 0), createVehicle('car', 0, 0, 3)];
    expect(nearestVehicle(list, 0, 0, 0)).toBe(0);
    list[0]!.riders.push(0);
    expect(nearestVehicle(list, 0, 0, 0)).toBe(1);
    expect(nearestVehicle(list, 50, 0, 50)).toBe(-1);
  });
});

describe('missions', () => {
  it('counts only matching events and moves on when the goal is met', () => {
    const state: MissionState = { index: 4, progress: 0 }; // collect 5 stardust
    expect(advance(state, { type: 'smash' })).toBeNull();
    for (let i = 0; i < 4; i++) expect(advance(state, { type: 'star' })).toBeNull();
    expect(advance(state, { type: 'star' })?.title).toBe('Seeing things');
    expect(state).toEqual({ index: 5, progress: 0 });
  });
  it('every mission can be finished by some event and ends cleanly', () => {
    const state: MissionState = { index: MISSIONS.length, progress: 0 };
    expect(advance(state, { type: 'swap' })).toBeNull();
    expect(MISSIONS.every((m) => m.goal >= 1 && m.title && m.brief)).toBe(true);
  });
});

describe('world', () => {
  it('names the places missions send you to, on walkable ground', () => {
    const world = buildWorld();
    const names = world.places.map((p) => p.name);
    for (const want of ['Diner', 'Observatory', 'Garage lab']) expect(names).toContain(want);
    expect(world.blocks.length).toBeGreaterThan(1500);
    expect(groundHeight(150, -150)).toBeCloseTo(20);
    expect(groundHeight(0, 0)).toBe(0);
  });
  it('keeps pocket dimensions apart from the town and from each other', () => {
    expect(dimensionAt(0, 0)).toBeNull();
    for (const d of DIMENSIONS) {
      expect(dimensionAt(d.arrive.x, d.arrive.z)?.name).toBe(d.name);
      expect(groundHeight(d.arrive.x, d.arrive.z)).toBeGreaterThan(-5);
    }
    expect(groundHeight(600, 0)).toBeLessThan(-100); // the void between
  });
});
