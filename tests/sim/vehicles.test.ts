import { describe, expect, it } from 'vitest';
import { FLIGHT_CEILING, VEHICLES, createVehicle, nearestVehicle, stepVehicle, type Drive, type Vehicle } from '../../src/sim/vehicles';
import type { GroundFn } from '../../src/sim/collide';
import { BlockIndex, box } from '../../src/world/blocks';

const flat: GroundFn = () => 0;
const dt = 1 / 120;
const idle: Drive = { mx: 0, mz: 0, throttle: 0, steer: 0, up: false, down: false, jump: false, boost: false };
const empty = new BlockIndex([]);
const run = (v: Vehicle, drive: Drive | null, seconds: number, index = empty, ground: GroundFn = flat): void => {
  for (let i = 0; i < Math.round(seconds / dt); i++) stepVehicle(v, drive, dt, index, ground);
};

describe('the broom', () => {
  it('is a small two-seat flyer that goes where the stick points', () => {
    const s = VEHICLES.broom;
    expect(s).toMatchObject({ label: 'broomstick', r: 0.5, h: 0.6, maxSpeed: 27, accel: 26, steers: false, jump: 0, flies: true, seats: 2, seatY: 0.38, camDist: 6.5 });
  });

  it('climbs while up is held and stops climbing when it is let go', () => {
    const b = createVehicle('broom', 0, 0, 0);
    run(b, { ...idle, up: true }, 3);
    expect(b.body.y).toBeGreaterThan(35);
    expect(b.body.grounded).toBe(false);
    run(b, idle, 1); // the climb bleeds off
    const y = b.body.y;
    run(b, idle, 5);
    expect(Math.abs(b.body.y - y)).toBeLessThan(0.05);
    expect(Math.abs(b.body.vy)).toBeLessThan(0.01);
  });

  it('holds its height while flying level', () => {
    const b = createVehicle('broom', 0, 40, 0);
    run(b, { ...idle, mz: 1 }, 4);
    expect(b.body.y).toBeCloseTo(40, 5);
    expect(b.body.z).toBeGreaterThan(80);
    expect(b.speed).toBeGreaterThan(26);
    expect(b.speed).toBeLessThanOrEqual(27.001);
  });

  it('sinks while down is held and lands on the ground', () => {
    const b = createVehicle('broom', 0, 30, 0);
    run(b, { ...idle, down: true }, 1);
    expect(b.body.y).toBeLessThan(20);
    expect(b.body.vy).toBeLessThan(-12);
    run(b, { ...idle, down: true }, 4);
    expect(b.body.y).toBe(0);
    expect(b.body.grounded).toBe(true);
  });

  it('lands on a roof under it instead of falling through', () => {
    const roof = new BlockIndex([box(0, 5, 0, 8, 1, 8, 0xffffff)]);
    const b = createVehicle('broom', 0, 12, 0);
    run(b, { ...idle, down: true }, 3, roof);
    expect(b.body.y).toBeCloseTo(5.5, 3);
  });

  it('never climbs past the ceiling, and the ceiling clears the academy towers', () => {
    expect(FLIGHT_CEILING).toBe(230);
    const b = createVehicle('broom', 0, FLIGHT_CEILING - 6, 0);
    run(b, { ...idle, up: true }, 6);
    expect(b.body.y).toBeGreaterThan(FLIGHT_CEILING - 0.5);
    expect(b.body.y).toBeLessThan(FLIGHT_CEILING + 0.5);
    const top = b.body.y;
    run(b, { ...idle, up: true, mz: 1 }, 3);
    expect(b.body.y).toBeLessThan(top + 0.5);
    run(b, { ...idle, down: true }, 1); // and it can still come down
    expect(b.body.y).toBeLessThan(top - 5);
  });

  it('is nimbler than the saucer: quicker off the mark, in the turn and in the climb', () => {
    const broom = createVehicle('broom', 0, 20, 0), saucer = createVehicle('saucer', 10, 20, 0);
    run(broom, { ...idle, mz: 1 }, 0.5); run(saucer, { ...idle, mz: 1 }, 0.5);
    expect(broom.speed).toBeGreaterThan(saucer.speed);
    for (const v of [broom, saucer]) { v.body.vx = 20; v.body.vz = 0; v.yaw = 0; stepVehicle(v, { ...idle, mx: 1 }, dt, empty, flat); }
    expect(broom.yaw).toBeGreaterThan(saucer.yaw);
    const a = createVehicle('broom', 0, 0, 0), b = createVehicle('saucer', 10, 0, 0);
    run(a, { ...idle, up: true }, 2); run(b, { ...idle, up: true }, 2);
    expect(a.body.y).toBeGreaterThan(b.body.y);
  });

  it('turns to face the way it flies and counts distance flown', () => {
    const b = createVehicle('broom', 0, 20, 0);
    run(b, { ...idle, mx: 1 }, 2);
    expect(b.yaw).toBeCloseTo(Math.PI / 2, 2);
    expect(b.phase).toBeGreaterThan(30);
    expect(b.body.x).toBeGreaterThan(30);
  });

  it('boost flies faster than the plain top speed', () => {
    const b = createVehicle('broom', 0, 20, 0);
    run(b, { ...idle, mz: 1, boost: true }, 4);
    expect(b.speed).toBeGreaterThan(30);
  });

  it('has room for a passenger and is found from the ground only when low enough', () => {
    const list = [createVehicle('broom', 1, 0, 0)];
    expect(nearestVehicle(list, 0, 0, 0)).toBe(0);
    list[0]!.riders.push(0);
    expect(nearestVehicle(list, 0, 0, 0)).toBe(0);
    list[0]!.riders.push(1);
    expect(nearestVehicle(list, 0, 0, 0)).toBe(-1);
    expect(nearestVehicle([createVehicle('broom', 1, 10, 0)], 0, 0, 0)).toBe(-1);
  });
});

describe('an empty flyer', () => {
  it.each(['broom', 'saucer'] as const)('%s settles gently to the ground and stays there', (kind) => {
    const v = createVehicle(kind, 0, 25, 0);
    v.body.vx = 6;
    run(v, null, 1);
    expect(v.body.y).toBeLessThan(25);
    expect(v.body.vy).toBeGreaterThan(-4.01); // gently: never faster than 4 m/s
    run(v, null, 12);
    expect(v.body.y).toBe(0);
    expect(v.body.grounded).toBe(true);
    expect(Math.hypot(v.body.vx, v.body.vz)).toBeLessThan(0.01);
    run(v, null, 2);
    expect(v.body.y).toBe(0);
  });

  it('comes down onto whatever the ground is there', () => {
    const hill: GroundFn = (x) => 3 + x * 0.1;
    const v = createVehicle('broom', 20, 30, 0);
    run(v, null, 10, empty, hill);
    expect(v.body.y).toBeCloseTo(5, 3);
  });

  it('the saucer still flies as it did', () => {
    const s = createVehicle('saucer', 0, 0, 0);
    run(s, { ...idle, up: true }, 5);
    expect(s.body.y).toBeGreaterThan(50);
    expect(s.body.y).toBeLessThan(65.01);
  });
});
