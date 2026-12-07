import { describe, expect, it } from 'vitest';
import { BASE_STATS, createPlayer, followIntent, stepPlayer, type Intent } from '../../src/sim/player';
import { BlockIndex } from '../../src/world/blocks';
import { SPAWN } from '../../src/world/house';
import { buildWorld } from '../../src/world/town';

const flat = (): number => 0;
const idle: Intent = { mx: 0, mz: 0, jump: false, sprint: false };
const dt = 1 / 60;

describe('stepPlayer', () => {
  it('runs faster when sprinting', () => {
    const index = new BlockIndex([]);
    const a = createPlayer('leo', 0, 0, 0), b = createPlayer('leo', 0, 0, 0);
    for (let i = 0; i < 120; i++) {
      stepPlayer(a, { ...idle, mz: 1 }, BASE_STATS.leo, dt, index, flat);
      stepPlayer(b, { ...idle, mz: 1, sprint: true }, BASE_STATS.leo, dt, index, flat);
    }
    expect(b.body.z).toBeGreaterThan(a.body.z * 1.4);
  });

  it('allows one double jump, then no more until landing', () => {
    const index = new BlockIndex([]);
    const p = createPlayer('hank', 0, 0, 0);
    const run = (n: number, jump: boolean): void => { for (let i = 0; i < n; i++) stepPlayer(p, { ...idle, jump }, BASE_STATS.hank, dt, index, flat); };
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
    const p = createPlayer('hank', SPAWN.x, SPAWN.y, SPAWN.z);
    for (let i = 0; i < 30; i++) stepPlayer(p, idle, BASE_STATS.hank, dt, index, world.ground);
    expect(p.body.y).toBeCloseTo(SPAWN.y, 5);
    for (let i = 0; i < 300; i++) stepPlayer(p, { ...idle, mz: 1 }, BASE_STATS.hank, dt, index, world.ground);
    expect(p.body.z).toBeGreaterThan(15);
  });
});

describe('followIntent', () => {
  it('stands still when close and runs when far', () => {
    const me = createPlayer('leo', 0, 0, 0), lead = createPlayer('hank', 1, 0, 0);
    expect(followIntent(me, lead, false).mx).toBe(0);
    lead.body.x = 20;
    const far = followIntent(me, lead, false);
    expect(far.mx).toBeCloseTo(1, 5);
    expect(far.sprint).toBe(true);
  });
});
