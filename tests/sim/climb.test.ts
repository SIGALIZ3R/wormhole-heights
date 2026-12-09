import { describe, expect, it } from 'vitest';
import { CLIMB_SPEED, findGrab, grab, stepClimb, type Climb, type ClimbInput } from '../../src/sim/climb';
import { createPlayer, stepPlayer, BASE_STATS } from '../../src/sim/player';
import { BlockIndex, onFloor, type Block } from '../../src/world/blocks';

const dt = 1 / 60, flat = (): number => 0;
const hold = (up: number, side = 0): ClimbInput => ({ up, side, jump: false, drop: false });
/** A 6 m tall wall 8 m long, its south face at z = 2 (a hero walking +z meets it). */
const wall = (h = 6): Block => onFloor(0, 0, 4, 8, h, 4, 0);

function grabbed(blocks: Block[]): { p: ReturnType<typeof createPlayer>; c: Climb; index: BlockIndex } {
  const index = new BlockIndex(blocks), p = createPlayer('bram', 0, 0, 0);
  let c: Climb | null = null;
  for (let i = 0; i < 120 && !c; i++) { stepPlayer(p, { mx: 0, mz: 1, jump: false, sprint: false }, BASE_STATS.bram, dt, index, flat); c = findGrab(p.body, 0, 1, index); }
  if (!c) throw new Error('never grabbed');
  grab(p.body, c);
  return { p, c, index };
}

describe('climbing', () => {
  it('grabs a wall too tall to step over when pushed into, facing it', () => {
    const { p, c } = grabbed([wall()]);
    expect(c).toMatchObject({ nx: 0, nz: -1, mantle: -1 });
    expect(p.body.z).toBeCloseTo(2 - p.body.r, 2);
  });

  it('does not grab a step, glass (a skipped block), or when not pushing into the face', () => {
    const p = createPlayer('bram', 0, 0, 2 - 0.3);
    expect(findGrab(p.body, 0, 1, new BlockIndex([onFloor(0, 0, 4, 8, 0.4, 4, 0)]))).toBeNull();
    const glass = onFloor(0, 0, 4, 8, 6, 4, 0xa9d6e4);
    expect(findGrab(p.body, 0, 1, new BlockIndex([glass]), (b) => b === glass)).toBeNull();
    expect(findGrab(p.body, 1, 0, new BlockIndex([wall()]))).toBeNull(); // walking along it
    expect(findGrab(p.body, 0, 0, new BlockIndex([wall()]))).toBeNull();
  });

  it('climbs at about 2 m/s, rests without sliding, and goes down and sideways', () => {
    const { p, c, index } = grabbed([wall()]);
    for (let i = 0; i < 60; i++) expect(stepClimb(p.body, c, hold(1), dt, index, flat)).toBe('climbing');
    expect(p.body.y).toBeCloseTo(CLIMB_SPEED, 1);
    const y = p.body.y;
    for (let i = 0; i < 120; i++) stepClimb(p.body, c, hold(0), dt, index, flat);
    expect(p.body.y).toBe(y);
    for (let i = 0; i < 30; i++) stepClimb(p.body, c, hold(-1), dt, index, flat);
    expect(p.body.y).toBeCloseTo(y - 1, 1);
    for (let i = 0; i < 60; i++) stepClimb(p.body, c, hold(0, 1), dt, index, flat);
    expect(p.body.x).toBeLessThan(-1); // right, facing +z, is -x
    expect(p.body.z).toBeCloseTo(2 - p.body.r, 2); // still against the face
  });

  it('mantles onto the roof at the top and stands there', () => {
    const { p, c, index } = grabbed([wall(4)]);
    let r = '';
    for (let i = 0; i < 6 / dt && r !== 'mantled'; i++) r = stepClimb(p.body, c, hold(1), dt, index, flat);
    expect(r).toBe('mantled');
    expect(p.body.y).toBe(4);
    expect(p.body.z).toBeGreaterThan(2); // over the edge, on the roof
    for (let i = 0; i < 30; i++) stepPlayer(p, { mx: 0, mz: 0, jump: false, sprint: false }, BASE_STATS.bram, dt, index, flat);
    expect(p.body.grounded).toBe(true);
    expect(p.body.y).toBe(4);
  });

  it('is stopped by an overhang above, and cannot mantle under it', () => {
    // An eave sticking out 1 m from the wall with its underside at 4 m.
    const { p, c, index } = grabbed([wall(6), onFloor(0, 4, 1.5, 8, 0.4, 1, 0)]);
    for (let i = 0; i < 5 / dt; i++) expect(stepClimb(p.body, c, hold(1), dt, index, flat)).toBe('climbing');
    expect(p.body.y + p.body.h).toBeLessThanOrEqual(4 + 1e-6);
    expect(p.body.y + p.body.h).toBeGreaterThan(3.9);
  });

  it('lets go with C and falls; jumps off backwards with Space', () => {
    const a = grabbed([wall()]);
    for (let i = 0; i < 60; i++) stepClimb(a.p.body, a.c, hold(1), dt, a.index, flat);
    expect(stepClimb(a.p.body, a.c, { ...hold(0), drop: true }, dt, a.index, flat)).toBe('dropped');
    for (let i = 0; i < 90; i++) stepPlayer(a.p, { mx: 0, mz: 0, jump: false, sprint: false }, BASE_STATS.bram, dt, a.index, flat);
    expect(a.p.body.y).toBe(0);
    const b = grabbed([wall()]);
    expect(stepClimb(b.p.body, b.c, { ...hold(0), jump: true }, dt, b.index, flat)).toBe('jumped');
    expect(b.p.body.vz).toBeLessThan(-3); // away from the wall
    expect(b.p.body.vy).toBeGreaterThan(3);
  });

  it('climbing down to the ground puts the hero back on their feet', () => {
    const { p, c, index } = grabbed([wall()]);
    for (let i = 0; i < 30; i++) stepClimb(p.body, c, hold(1), dt, index, flat);
    let r = '';
    for (let i = 0; i < 120 && r !== 'off'; i++) r = stepClimb(p.body, c, hold(-1), dt, index, flat);
    expect(r).toBe('off');
    expect(p.body.y).toBe(0);
    expect(p.body.grounded).toBe(true);
  });

  it('climbs a tree trunk and stands on top of it, up in the canopy', () => {
    // A trunk like world/kit.ts tree(): 0.55 m square, its top 2.6 m up (the leaves are ghosts).
    const index = new BlockIndex([onFloor(0, -0.3, 1, 0.55, 2.9, 0.55, 0)]), p = createPlayer('pip', 0, 0, 0);
    let c: Climb | null = null;
    for (let i = 0; i < 120 && !c; i++) { stepPlayer(p, { mx: 0, mz: 1, jump: false, sprint: false }, BASE_STATS.pip, dt, index, flat); c = findGrab(p.body, 0, 1, index); }
    expect(c).not.toBeNull();
    grab(p.body, c!);
    let r = '';
    for (let i = 0; i < 6 / dt && r !== 'mantled'; i++) r = stepClimb(p.body, c!, hold(1), dt, index, flat);
    expect(r).toBe('mantled');
    for (let i = 0; i < 30; i++) stepPlayer(p, { mx: 0, mz: 0, jump: false, sprint: false }, BASE_STATS.pip, dt, index, flat);
    expect(p.body.y).toBeCloseTo(2.6, 5);
  });
});

describe('climbing round an eave', () => {
  it('climbs out round a roof edge that sticks out a little, then mantles onto the roof', () => {
    // A 3 m wall under a roof box 2 m deep that overhangs it by 0.4 m (the garage's roof collides as a box like this).
    const { p, c, index } = grabbed([wall(3), onFloor(0, 3, 3.8, 8.4, 2, 4.4, 0)]);
    let r = '';
    for (let i = 0; i < 8 / dt && r !== 'mantled'; i++) r = stepClimb(p.body, c, hold(1), dt, index, flat);
    expect(r).toBe('mantled');
    expect(p.body.y).toBe(5);
  });
});

describe('climbing past a window', () => {
  it('climbs on past a window opening too small to stand in, to the roof', () => {
    // A 5 m wall with a window hole from 1.1 to 2.3 m: the wall below, the lintel above, the sides either side.
    const index = new BlockIndex([onFloor(0, 0, 4, 8, 1.1, 4, 0), onFloor(0, 2.3, 4, 8, 2.7, 4, 0), onFloor(-2.5, 1.1, 4, 3, 1.2, 4, 0), onFloor(2.5, 1.1, 4, 3, 1.2, 4, 0)]);
    const p = createPlayer('bram', 0, 0, 0);
    let c: Climb | null = null;
    for (let i = 0; i < 120 && !c; i++) { stepPlayer(p, { mx: 0, mz: 1, jump: false, sprint: false }, BASE_STATS.bram, dt, index, flat); c = findGrab(p.body, 0, 1, index); }
    grab(p.body, c!);
    let r = '';
    for (let i = 0; i < 8 / dt && r !== 'mantled'; i++) r = stepClimb(p.body, c!, hold(1), dt, index, flat);
    expect(r).toBe('mantled');
    expect(p.body.y).toBe(5);
  });
});

describe('climbing sideways past something standing against the wall', () => {
  it('moves along the wall when the hold was taken on a bin in front of it', () => {
    // A bin 0.3 m deep and 1.1 m tall against the wall's face (z = 2): the hero walks into the bin first.
    const index = new BlockIndex([wall(6), onFloor(0, 0, 1.85, 0.8, 1.1, 0.3, 0)]);
    const p = createPlayer('bram', 0, 0, 0);
    let c: Climb | null = null;
    for (let i = 0; i < 120 && !c; i++) { stepPlayer(p, { mx: 0, mz: 1, jump: false, sprint: false }, BASE_STATS.bram, dt, index, flat); c = findGrab(p.body, 0, 1, index); }
    grab(p.body, c!);
    for (let i = 0; i < 45; i++) stepClimb(p.body, c!, hold(1), dt, index, flat);
    expect(p.body.y).toBeGreaterThan(1.2);
    const x = p.body.x;
    for (let i = 0; i < 60; i++) expect(stepClimb(p.body, c!, hold(0, 1), dt, index, flat)).toBe('climbing');
    expect(x - p.body.x).toBeGreaterThan(1);
  });
});
