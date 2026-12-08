import { describe, expect, it } from 'vitest';
import { FLIGHT_CEILING, ROAD_KINDS, VEHICLES, crashDamage, createVehicle, findParkedCars, floorUnder, isRoadKind, lookLift, nearestVehicle, roadKindFor, stepVehicle, type Drive, type Vehicle } from '../../src/sim/vehicles';
import { at, car } from '../../src/world/kit';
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

describe('taking off', () => {
  it('a broom with somebody at the stick lifts itself clear of the ground without a key being touched', () => {
    const b = createVehicle('broom', 0, 0, 0);
    run(b, null, 1);
    expect(b.body.y).toBe(0); // nobody on it: it lies where it was left
    run(b, idle, 1.5);
    expect(b.body.y).toBeGreaterThan(0.85);
    expect(b.body.y).toBeLessThan(1.25);
    expect(b.body.grounded).toBe(false);
    run(b, idle, 3);
    expect(Math.abs(b.body.y - VEHICLES.broom.hover!)).toBeLessThan(0.12); // and stays there
  });

  it('held down it stays on the ground, and it can be landed', () => {
    const b = createVehicle('broom', 0, 0, 0);
    run(b, { ...idle, down: true }, 1);
    expect(b.body.y).toBe(0);
    run(b, { ...idle, up: true }, 1);
    run(b, { ...idle, down: true }, 3);
    expect(b.body.y).toBe(0);
    expect(b.body.grounded).toBe(true);
  });

  it('hovers over a roof it stands on, and does not climb back up to it after flying down past it', () => {
    const roof = new BlockIndex([box(0, 5, 0, 8, 1, 8, 0xffffff)]);
    const b = createVehicle('broom', 0, 5.5, 0);
    expect(floorUnder(b.body, roof, flat)).toBeCloseTo(5.5, 5);
    run(b, idle, 2, roof);
    expect(Math.abs(b.body.y - 5.5 - VEHICLES.broom.hover!)).toBeLessThan(0.12);
    run(b, { ...idle, mx: 1 }, 1, roof); // off the edge
    run(b, { ...idle, down: true }, 0.25, roof);
    const y = b.body.y;
    expect(y).toBeLessThan(5.5);
    run(b, idle, 3, roof);
    expect(b.body.y).toBeLessThan(y + 0.5); // the bit of sink that was left, not a climb back to the roof
  });

  it('says so when something overhead stops the climb', () => {
    const ceiling = new BlockIndex([box(0, 4, 0, 8, 1, 8, 0xffffff)]);
    const b = createVehicle('broom', 0, 0, 0);
    run(b, { ...idle, up: true }, 0.2, ceiling);
    expect(b.capped).toBe(false);
    run(b, { ...idle, up: true }, 2, ceiling);
    expect(b.body.y).toBeLessThan(3.5);
    expect(b.capped).toBe(true);
    run(b, idle, 0.1, ceiling);
    expect(b.capped).toBe(false);
  });

  it('banks into a turn and points its nose up in a climb', () => {
    const b = createVehicle('broom', 0, 30, 0);
    run(b, { ...idle, mz: 1 }, 2);
    expect(Math.abs(b.roll)).toBeLessThan(0.02);
    run(b, { ...idle, mx: 1 }, 0.25); // swinging round toward +x: yaw grows, a left turn
    expect(b.yawRate).toBeGreaterThan(0);
    expect(b.roll).toBeLessThan(-0.2);
    const c = createVehicle('broom', 0, 30, 0);
    run(c, { ...idle, mz: 1, up: true }, 1.5);
    expect(c.pitch).toBeGreaterThan(0.2);
    run(c, { ...idle, mz: 1, down: true }, 1.5);
    expect(c.pitch).toBeLessThan(-0.2);
  });
});

describe('the cars of the street', () => {
  const gas: Drive = { ...idle, throttle: 1 };

  it('every traffic model is a kind of its own that drives like a car', () => {
    expect(ROAD_KINDS).toEqual(['sedan', 'hatchback', 'pickup', 'van', 'taxi', 'police', 'bus', 'icecream']);
    ROAD_KINDS.forEach((k, i) => {
      const s = VEHICLES[k];
      expect(s.road).toBe(i);
      expect(isRoadKind(k)).toBe(true);
      expect(s).toMatchObject({ steers: true, flies: false, closed: true, seats: 2 });
      expect(s.horn).toBeTruthy();
      expect(s.len!).toBeGreaterThan(s.wide!);
      expect(s.r).toBeLessThanOrEqual(s.wide! / 2 + 0.1); // no wider in a collision than it looks
    });
    expect(isRoadKind('car')).toBe(false);
    expect(isRoadKind('broom')).toBe(false);
  });

  it('each handles as its size says: the patrol car is quickest, the bus slowest to go, to turn and to stop', () => {
    const top = (k: (typeof ROAD_KINDS)[number]): number => { const v = createVehicle(k, 0, 0, 0); run(v, gas, 14); return v.speed; };
    const speeds = Object.fromEntries(ROAD_KINDS.map((k) => [k, top(k)]));
    for (const k of ROAD_KINDS) { expect(speeds[k]).toBeGreaterThan(VEHICLES[k].maxSpeed * 0.9); expect(speeds[k]).toBeLessThanOrEqual(VEHICLES[k].maxSpeed + 0.01); }
    expect(speeds.police).toBeGreaterThan(speeds.taxi!);
    expect(speeds.taxi).toBeGreaterThan(speeds.van!);
    expect(speeds.van).toBeGreaterThan(speeds.bus!);
    // Off the line.
    const after2 = (k: (typeof ROAD_KINDS)[number]): number => { const v = createVehicle(k, 0, 0, 0); run(v, gas, 2); return v.body.z; };
    expect(after2('police')).toBeGreaterThan(after2('sedan'));
    expect(after2('sedan')).toBeGreaterThan(after2('bus') * 1.8);
    // Round a bend at a town pace.
    const turned = (k: (typeof ROAD_KINDS)[number]): number => { const v = createVehicle(k, 0, 0, 0); run(v, gas, 1.5); const y = v.yaw; run(v, { ...idle, throttle: 0.4, steer: 1 }, 1); return y - v.yaw; };
    expect(turned('hatchback')).toBeGreaterThan(turned('sedan'));
    expect(turned('sedan')).toBeGreaterThan(turned('bus') * 1.4);
    expect(turned('bus')).toBeGreaterThan(0.2); // steering right turns right (yaw falls)
    // Stopping from the same speed.
    const stop = (k: (typeof ROAD_KINDS)[number]): number => { const v = createVehicle(k, 0, 0, 0); v.body.vz = 14; v.body.grounded = true; const z = v.body.z; run(v, { ...idle, throttle: -1 }, 0.1); let t = 0; while (v.speed > 0.4 && t++ < 2000) stepVehicle(v, { ...idle, throttle: -1 }, dt, empty, flat); return v.body.z - z; };
    expect(stop('police')).toBeLessThan(stop('sedan'));
    expect(stop('sedan')).toBeLessThan(stop('bus') * 0.7);
  });

  it('brakes before it reverses, and backs up slowly', () => {
    const v = createVehicle('sedan', 0, 0, 0);
    run(v, gas, 3);
    expect(v.speed).toBeGreaterThan(15);
    run(v, { ...idle, throttle: -1 }, 0.3);
    expect(v.speed).toBeGreaterThan(0);
    expect(v.speed).toBeLessThan(15);
    expect(v.pitch).toBeLessThan(-0.02); // nose down under the brakes
    run(v, { ...idle, throttle: -1 }, 6);
    expect(v.speed).toBeLessThan(-5);
    expect(v.speed).toBeGreaterThanOrEqual(-VEHICLES.sedan.maxSpeed * 0.4 - 0.01);
  });

  it('rolls to a stop when nobody is in it, and stays put', () => {
    const v = createVehicle('taxi', 0, 0, 0);
    run(v, gas, 3);
    run(v, null, 6);
    expect(Math.abs(v.speed)).toBeLessThan(0.01);
    const z = v.body.z;
    run(v, null, 2);
    expect(v.body.z).toBeCloseTo(z, 3);
  });

  it('the handbrake breaks the back loose: it slides sideways, the tyres smoke, and it comes round faster', () => {
    const plain = createVehicle('sedan', 0, 0, 0), hand = createVehicle('sedan', 0, 0, 0);
    run(plain, gas, 3); run(hand, gas, 3);
    let skidded = false, slid = 0;
    for (let i = 0; i < 90; i++) {
      stepVehicle(plain, { ...gas, steer: 1 }, dt, empty, flat);
      stepVehicle(hand, { ...gas, steer: 1, handbrake: true }, dt, empty, flat);
      skidded ||= hand.skid; slid = Math.max(slid, Math.abs(hand.slip));
      expect(plain.skid && Math.abs(plain.slip) < 3).toBe(false);
    }
    expect(skidded).toBe(true);
    expect(slid).toBeGreaterThan(4);
    expect(Math.abs(hand.yaw)).toBeGreaterThan(Math.abs(plain.yaw));
    // Space is the handbrake on anything that cannot jump.
    const space = createVehicle('sedan', 0, 0, 0);
    run(space, gas, 3);
    const before = space.speed;
    run(space, { ...idle, jump: true }, 0.5);
    expect(space.speed).toBeLessThan(before - 5);
  });

  it('leans out of a turn', () => {
    const v = createVehicle('van', 0, 0, 0);
    run(v, gas, 3);
    run(v, { ...gas, steer: -1 }, 0.5); // steering left: yaw grows
    expect(v.yawRate).toBeGreaterThan(0);
    expect(v.roll).toBeGreaterThan(0.03); // tips to its right, the outside of the turn
    expect(Math.abs(v.roll)).toBeLessThanOrEqual(0.16);
  });

  it('a wall takes its speed and that is the knock; a harder one does more damage, and a bus shrugs off what dents a hatchback', () => {
    const wall = new BlockIndex([box(0, 2, 30, 40, 4, 1, 0xffffff)]);
    const v = createVehicle('sedan', 0, 0, 0);
    let knock = 0;
    for (let i = 0; i < 120 * 6; i++) { stepVehicle(v, gas, dt, wall, flat); knock = Math.max(knock, v.impact); }
    expect(knock).toBeGreaterThan(10);
    expect(v.body.z).toBeLessThan(30 - 0.5 - VEHICLES.sedan.r + 0.01);
    expect(Math.abs(v.speed)).toBeLessThan(4);
    expect(crashDamage('sedan', 2)).toBe(0);
    expect(crashDamage('sedan', 20)).toBeGreaterThan(crashDamage('sedan', 10));
    expect(crashDamage('bus', 20)).toBeLessThan(crashDamage('hatchback', 20) / 3);
    // Sliding along a wall is no crash.
    const s = createVehicle('sedan', 5, 0, 28.5, Math.PI / 2 - 0.05);
    let scrape = 0;
    for (let i = 0; i < 120 * 2; i++) { stepVehicle(s, gas, dt, wall, flat); if (i > 30) scrape = Math.max(scrape, s.impact); }
    expect(s.body.x).toBeGreaterThan(15);
    expect(scrape).toBeLessThan(3);
  });

  it('a kerb kicks its springs', () => {
    const kerb = new BlockIndex([box(0, 0.06, 30, 40, 0.12, 20, 0xffffff)]);
    const v = createVehicle('sedan', 0, 0, 0);
    let bob = 0;
    for (let i = 0; i < 120 * 3; i++) { stepVehicle(v, { ...idle, throttle: 0.5 }, dt, kerb, flat); bob = Math.max(bob, Math.abs(v.bounce)); }
    expect(v.body.y).toBeCloseTo(0.12, 3); // up on the pavement
    expect(bob).toBeGreaterThan(0.01);
    expect(bob).toBeLessThanOrEqual(0.16);
    run(v, null, 3, kerb);
    expect(Math.abs(v.bounce)).toBeLessThan(0.005); // and it settles
  });
});

describe('parked cars', () => {
  it('finds each one whole, with its paint, the model nearest its body and the way its nose points', () => {
    const blocks = [box(100, 0.5, 100, 2, 1, 2, 0x123456)];
    const want: { x: number; z: number; q: 0 | 1 | 2 | 3; kind: number; color: number; n: number }[] = [];
    for (let kind = 0; kind < 7; kind++) for (const q of [0, 1, 2, 3] as const) {
      const made = at(car(0x100 + kind, true, kind), kind * 12, q * 12, q);
      want.push({ x: kind * 12, z: q * 12, q, kind, color: 0x100 + kind, n: made.length });
      blocks.push(...made, box(kind * 12 + 5, 0.5, q * 12, 1, 1, 1, 0x654321)); // something else right after it
    }
    const found = findParkedCars(blocks);
    expect(found.length).toBe(want.length);
    const models = ['sedan', 'hatchback', 'sedan', 'pickup', 'van', 'hatchback', 'sedan'];
    found.forEach((p, i) => {
      const w = want[i]!;
      expect(p.blocks.length, `car ${i}`).toBe(w.n);
      expect(p.blocks[0]).toBe(p.body);
      expect([p.x, p.z]).toEqual([w.x, w.z]);
      expect(p.y).toBeCloseTo(0, 5);
      expect(p.color).toBe(w.color);
      expect(p.kind).toBe(models[w.kind]);
      expect(p.runs).toBe(true);
      // at() turns a prefab that faces +z a quarter at a time: +z, +x, -z, -x.
      expect(Math.sin(p.yaw)).toBeCloseTo([0, 1, 0, -1][w.q]!, 5);
      expect(Math.cos(p.yaw)).toBeCloseTo([1, 0, -1, 0][w.q]!, 5);
    });
  });

  it('a wreck on its belly is found but does not run', () => {
    const found = findParkedCars(at(car(0x999999, false, 3), 0, 0, 1));
    expect(found.length).toBe(1);
    expect(found[0]!.runs).toBe(false);
    expect(findParkedCars(car(0x999999, false).filter((k) => !k.ghost))[0]!.runs).toBe(false);
  });

  it('picks the model by the body', () => {
    expect(roadKindFor(4.3, 0.62)).toBe('sedan');
    expect(roadKindFor(3.3, 0.6)).toBe('hatchback');
    expect(roadKindFor(4.8, 0.7)).toBe('pickup');
    expect(roadKindFor(4.5, 0.8)).toBe('van');
  });
});

describe('flying where you look', () => {
  it('does nothing while the rider looks about level, or is not pushing on', () => {
    expect(lookLift(1, 0)).toBe(0);
    expect(lookLift(1, 0.1)).toBe(0);
    expect(lookLift(1, -0.1)).toBe(0);
    expect(lookLift(0, -0.8)).toBe(0);
  });

  it('climbs when pushing on while looking up, dives looking down, and the other way round going backwards', () => {
    expect(lookLift(1, -0.4)).toBeGreaterThan(0.3);
    expect(lookLift(1, -0.9)).toBe(1);
    expect(lookLift(1, 0.9)).toBe(-1);
    expect(lookLift(-1, -0.9)).toBe(-1);
    expect(lookLift(0.5, -0.9)).toBeCloseTo(0.5, 5);
  });

  it('lifts the broom without the climb key, adds to it without going past full climb, and the saucer has none of it', () => {
    expect(VEHICLES.broom.noseFly).toBe(true);
    expect(VEHICLES.saucer.noseFly).toBeUndefined();
    const a = createVehicle('broom', 0, 20, 0), b = createVehicle('broom', 0, 20, 0), c = createVehicle('broom', 0, 20, 0);
    run(a, { ...idle, mz: 1, lift: 1 }, 2);
    run(b, { ...idle, mz: 1, up: true }, 2);
    run(c, { ...idle, mz: 1, up: true, lift: 1 }, 2);
    expect(a.body.y).toBeGreaterThan(40);
    expect(a.body.y).toBeCloseTo(b.body.y, 5);
    expect(c.body.y).toBeCloseTo(b.body.y, 5);
    const d = createVehicle('broom', 0, 40, 0);
    run(d, { ...idle, mz: 1, lift: -1 }, 1);
    expect(d.body.y).toBeLessThan(32);
  });

  it('a dive stops at hover height over the ground: only the sink key lands it', () => {
    const d = createVehicle('broom', 0, 6, 0);
    run(d, { ...idle, mz: 1, lift: -1 }, 4);
    expect(d.body.y).toBeGreaterThan(0.8);
    expect(d.body.y).toBeLessThan(1.4);
    run(d, { ...idle, down: true }, 2);
    expect(d.body.y).toBe(0);
  });
});

describe('a car is as long as it looks', () => {
  const wall = (): BlockIndex => new BlockIndex([box(0, 1.5, 30, 40, 3, 1, 0xffffff)]);
  const gas: Drive = { ...idle, throttle: 1 };

  it('stops with its nose at a wall, not half a bonnet through it, and feels the knock', () => {
    const c = createVehicle('sedan', 0, 0, 0), index = wall(), len = VEHICLES.sedan.len!;
    let knock = 0;
    for (let i = 0; i < 6 * 120; i++) { stepVehicle(c, gas, dt, index, flat); knock = Math.max(knock, c.impact); }
    expect(c.body.z + len / 2).toBeLessThan(29.5 + 0.05);
    expect(c.body.z + len / 2).toBeGreaterThan(26);
    expect(knock).toBeGreaterThan(5);
  });

  it('stops its tail at a wall when backing up, and the long bus keeps all of its nose out', () => {
    const c = createVehicle('sedan', 0, 0, 60, 0), index = wall(), len = VEHICLES.sedan.len!;
    run(c, { ...idle, throttle: -1 }, 12, index);
    expect(c.body.z - len / 2).toBeGreaterThan(30.5 - 0.05);
    expect(c.body.z - len / 2).toBeLessThan(33);
    const bus = createVehicle('bus', 0, 0, 0);
    run(bus, gas, 10, index);
    expect(bus.body.z + VEHICLES.bus.len! / 2).toBeLessThan(29.5 + 0.05);
  });

  it('still mounts a kerb nose first, and slides along a wall it meets at an angle', () => {
    const kerb = new BlockIndex([box(0, 0.075, 120, 40, 0.15, 200, 0xffffff)]);
    const c = createVehicle('sedan', 0, 0, 0);
    run(c, gas, 4, kerb);
    expect(c.body.z).toBeGreaterThan(25);
    expect(c.body.y).toBeCloseTo(0.15, 3);
    const d = createVehicle('sedan', 0, 0, 20, 0.5), index = wall();
    run(d, gas, 4, index);
    expect(d.body.x).toBeGreaterThan(5);
    expect(d.body.z).toBeLessThan(29.5);
  });
});
