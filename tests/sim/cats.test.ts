import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { CAT_COUNT, CAT_SIZE, createCat, stepCat, type Range } from '../../src/sim/cats';
import { VEHICLES, createVehicle, stepVehicle, type Drive } from '../../src/sim/vehicles';
import { BlockIndex, box } from '../../src/world/blocks';

const dt = 1 / 60, flat = (): number => 0;
const idle: Drive = { mx: 0, mz: 0, throttle: 0, steer: 0, up: false, down: false, jump: false, boost: false };
const open: Range = { x: 0, z: 0, r: 80, free: () => true };

describe('the rideable kitty', () => {
  it('is a quick two-seat ride that does not fly', () => {
    expect(VEHICLES.kitty).toMatchObject({ seats: 2, flies: false, steers: false });
    expect(VEHICLES.kitty.maxSpeed).toBeGreaterThan(VEHICLES.glorp.maxSpeed);
  });

  it('jumps clear of the water bowl rim (1.4 m) and lands again', () => {
    const v = createVehicle('kitty', 0, 0, 0);
    stepVehicle(v, idle, dt, new BlockIndex([]), flat);
    let top = 0;
    stepVehicle(v, { ...idle, jump: true }, dt, new BlockIndex([]), flat);
    for (let i = 0; i < 120; i++) { stepVehicle(v, idle, dt, new BlockIndex([]), flat); top = Math.max(top, v.body.y); }
    expect(top).toBeGreaterThan(1.4 + 0.3);
    expect(v.body.y).toBe(0);
    expect(v.body.grounded).toBe(true);
  });

  it('hops up two 1 m steps, as on the cat tree, and over a 1.4 m wall', () => {
    const index = new BlockIndex([box(0, 0.5, 4, 4, 1, 2, 0), box(0, 1, 6, 4, 2, 2, 0), box(0, 0.7, -10, 6, 1.4, 0.4, 0)]);
    const v = createVehicle('kitty', 0, 0, 0);
    const hop = (mz: number, sec: number): void => { for (let i = 0; i < sec / dt; i++) stepVehicle(v, { ...idle, mz, jump: v.body.grounded && i % 30 === 0 }, dt, index, flat); };
    hop(1, 2.5);
    expect(v.body.y).toBeGreaterThan(1.8); // on the second step
    const w = createVehicle('kitty', 0, 0, -6);
    for (let i = 0; i < 2 / dt; i++) stepVehicle(w, { ...idle, mz: -1, jump: w.body.grounded && w.body.z < -8 }, dt, index, flat);
    expect(w.body.z).toBeLessThan(-11);
  });
});

describe('the cats that roam Cat World', () => {
  it('come in three sizes, the big ones huge, and in bounded numbers', () => {
    expect(CAT_SIZE.big.scale * 0.41).toBeGreaterThan(6); // several metres tall
    expect(CAT_SIZE.big.scale).toBeGreaterThan(CAT_SIZE.medium.scale);
    expect(CAT_SIZE.medium.scale).toBeGreaterThan(CAT_SIZE.small.scale);
    for (const [full, lite] of Object.values(CAT_COUNT)) { expect(full).toBeLessThanOrEqual(6); expect(lite).toBeLessThanOrEqual(full); }
  });

  it('wander, then sit, groom, nap or stand, and stay in range', () => {
    const c = createCat('medium', 0, 0), rng = new Rng(3), seen = new Set<string>();
    for (let i = 0; i < 60 * 240; i++) { stepCat(c, dt, rng, open, []); seen.add(c.mode); expect(Math.hypot(c.x, c.z)).toBeLessThan(80); }
    for (const m of ['walk', 'sit', 'scratch', 'lie']) expect(seen.has(m), m).toBe(true);
  });

  it('a big cat stops and turns slowly to look at a hero who comes close, and never goes for them', () => {
    const c = createCat('big', 0, 0, 0), hero = { x: 6, z: 0 };
    c.mode = 'walk'; c.tx = 0; c.tz = 40; c.t = 30;
    stepCat(c, dt, new Rng(1), open, [hero]);
    expect(c.mode).toBe('stand');
    const was = c.yaw;
    stepCat(c, dt, new Rng(1), open, [hero]);
    expect(c.yaw - was).toBeLessThan(0.02); // slowly
    for (let i = 0; i < 4 / dt; i++) stepCat(c, dt, new Rng(1), open, [hero]);
    expect(c.yaw).toBeCloseTo(Math.PI / 2, 1); // looking at the hero
    expect(Math.hypot(c.x, c.z)).toBeLessThan(0.5); // and still where it was
  });

  it('does not walk into what is in its way', () => {
    const wall: Range = { ...open, free: (x) => x < 10 };
    const c = createCat('small', 0, 0);
    c.mode = 'walk'; c.tx = 30; c.tz = 0; c.t = 30;
    for (let i = 0; i < 20 / dt; i++) stepCat(c, dt, new Rng(2), wall, []);
    expect(c.x).toBeLessThan(10);
  });
});
