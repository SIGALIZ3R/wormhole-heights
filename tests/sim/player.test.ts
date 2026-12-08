import { describe, expect, it } from 'vitest';
import { BASE_STATS, BODY_SIZE, createPlayer, followIntent, stepPlayer, strideLength, type Intent } from '../../src/sim/player';
import { BlockIndex } from '../../src/world/blocks';
import { SPAWN } from '../../src/world/house';
import { buildWorld } from '../../src/world/town';

const flat = (): number => 0;
const idle: Intent = { mx: 0, mz: 0, jump: false, sprint: false };
const dt = 1 / 60;

describe('the two leads', () => {
  it('are a tall thin professor and a small kid', () => {
    expect(BODY_SIZE.bram).toEqual({ r: 0.3, h: 1.95 });
    expect(BODY_SIZE.pip).toEqual({ r: 0.27, h: 1.25 });
    const bram = createPlayer('bram', 0, 0, 0), pip = createPlayer('pip', 0, 0, 0);
    expect(bram.body.h).toBe(1.95);
    expect(pip.body.h).toBe(1.25);
    expect(pip.body.r).toBeLessThan(bram.body.r);
  });

  it('keep pace with each other: Pip is a touch quicker, both can jump again in the air', () => {
    expect(BASE_STATS.pip.speed).toBeGreaterThan(BASE_STATS.bram.speed);
    expect(BASE_STATS.pip.speed / BASE_STATS.bram.speed).toBeLessThan(1.1);
    expect(BASE_STATS.bram.airJumps).toBe(1);
    expect(BASE_STATS.pip.airJumps).toBe(1);
  });

  it('Bram strides and Pip scurries: his steps are shorter at every pace', () => {
    for (let speed = 0; speed <= 14; speed += 0.5) {
      expect(strideLength('pip', speed)).toBeLessThan(strideLength('bram', speed) * 0.75);
    }
  });

  it('steps lengthen with speed, faster once running, up to a longest stride', () => {
    for (const id of ['bram', 'pip'] as const) {
      const walk = strideLength(id, 2) - strideLength(id, 1), run = strideLength(id, 6) - strideLength(id, 5);
      expect(walk).toBeGreaterThan(0);
      expect(run).toBeGreaterThan(walk);
      expect(strideLength(id, 0)).toBeGreaterThan(0);
      expect(strideLength(id, 40)).toBe(strideLength(id, 80));
      // Flat out he still takes fewer than four cycles a second, so the legs never blur.
      const top = BASE_STATS[id].speed * 1.65;
      expect(top / strideLength(id, top)).toBeLessThan(4);
    }
  });
});

describe('stepPlayer', () => {
  it('turns the walk cycle once per stride of ground covered, and not at all in the air', () => {
    const index = new BlockIndex([]);
    for (const id of ['bram', 'pip'] as const) {
      const p = createPlayer(id, 0, 0, 0);
      const go = (n: number, jump = false): void => { for (let i = 0; i < n; i++) stepPlayer(p, { ...idle, mz: 1, jump }, BASE_STATS[id], dt, index, flat); };
      go(120); // up to speed
      const z = p.body.z, phase = p.walkPhase, speed = Math.hypot(p.body.vx, p.body.vz);
      expect(speed).toBeCloseTo(BASE_STATS[id].speed, 3);
      go(120);
      expect(p.walkPhase - phase).toBeCloseTo(((p.body.z - z) / strideLength(id, speed)) * Math.PI * 2, 3);
      go(3, true);
      expect(p.body.grounded).toBe(false);
      const held = p.walkPhase;
      go(5, true);
      expect(p.walkPhase).toBe(held);
    }
  });

  it('runs faster when sprinting', () => {
    const index = new BlockIndex([]);
    const a = createPlayer('pip', 0, 0, 0), b = createPlayer('pip', 0, 0, 0);
    for (let i = 0; i < 120; i++) {
      stepPlayer(a, { ...idle, mz: 1 }, BASE_STATS.pip, dt, index, flat);
      stepPlayer(b, { ...idle, mz: 1, sprint: true }, BASE_STATS.pip, dt, index, flat);
    }
    expect(b.body.z).toBeGreaterThan(a.body.z * 1.4);
  });

  it('allows one double jump, then no more until landing', () => {
    const index = new BlockIndex([]);
    const p = createPlayer('bram', 0, 0, 0);
    const run = (n: number, jump: boolean): void => { for (let i = 0; i < n; i++) stepPlayer(p, { ...idle, jump }, BASE_STATS.bram, dt, index, flat); };
    run(5, false);
    run(12, true); run(1, false);
    const first = p.body.y;
    expect(first).toBeGreaterThan(0.5);
    run(10, true); run(1, false);
    expect(p.body.vy).toBeGreaterThan(0);
    const vy = p.body.vy;
    run(1, true); // third press does nothing
    expect(p.body.vy).toBeLessThan(vy);
    run(200, false);
    expect(p.body.grounded).toBe(true);
  });

  it('starts inside the garage standing on the floor, and can walk out to the street', () => {
    const world = buildWorld();
    const index = new BlockIndex(world.blocks);
    const p = createPlayer('bram', SPAWN.x, SPAWN.y, SPAWN.z);
    for (let i = 0; i < 30; i++) stepPlayer(p, idle, BASE_STATS.bram, dt, index, world.ground);
    expect(p.body.y).toBeCloseTo(SPAWN.y, 5);
    for (let i = 0; i < 300; i++) stepPlayer(p, { ...idle, mz: 1 }, BASE_STATS.bram, dt, index, world.ground);
    expect(p.body.z).toBeGreaterThan(15);
  });
});

describe('followIntent', () => {
  it('stands still when close and runs when far', () => {
    const me = createPlayer('pip', 0, 0, 0), lead = createPlayer('bram', 1, 0, 0);
    expect(followIntent(me, lead, false).mx).toBe(0);
    lead.body.x = 20;
    const far = followIntent(me, lead, false);
    expect(far.mx).toBeCloseTo(1, 5);
    expect(far.sprint).toBe(true);
  });

  it('walks to a heel spot beside the leader and stops on it', () => {
    const me = createPlayer('bram', 0, 0, 0), lead = createPlayer('pip', 0, 0, 1);
    const go = followIntent(me, lead, false, { x: 1.7, z: 1 });
    expect(go.mx).toBeGreaterThan(0);
    me.body.x = 1.5; me.body.z = 1;
    expect(followIntent(me, lead, false, { x: 1.7, z: 1 })).toMatchObject({ mx: 0, mz: 0 });
  });
});
