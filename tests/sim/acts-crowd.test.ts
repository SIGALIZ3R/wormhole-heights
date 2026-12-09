import { beforeAll, describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { actKind, audienceOf, audienceSpots, onDuty } from '../../src/sim/acts';
import { Crowd, buildWalkGraph, healGraph, spawnPoints, standable, type ClearFn, type WalkGraph } from '../../src/sim/life';
import { createNpc, stepNpc } from '../../src/sim/npc';
import type { Hero } from '../../src/systems/system';
import { BlockIndex } from '../../src/world/blocks';
import { SQUARE } from '../../src/world/city';
import { CITY_STREETS, STREETS } from '../../src/world/kit';
import { buildWorld, type World } from '../../src/world/town';

const DT = 1 / 30;
const OVER_SQUARE: Hero = { x: SQUARE.x, y: 300, z: SQUARE.z, vx: 0, vz: 0, r: 0.4, h: 1.8, riding: false };

let world: World, index: BlockIndex, clear: ClearFn, graph: WalkGraph;
beforeAll(() => {
  world = buildWorld();
  index = new BlockIndex(world.blocks);
  clear = standable(index, world.ground);
  graph = buildWalkGraph([...STREETS, ...CITY_STREETS]);
  healGraph(graph, clear);
});

describe('an audience for the street acts', () => {
  it('stops some passers-by in front of the acts while they are on, and none once they have packed up', () => {
    let time = 0.5;
    const audience = world.acts.flatMap((a) => { const k = actKind(a.name); return k ? audienceSpots(k, a) : []; });
    const rng = new Rng(3), crowd = new Crowd(graph, rng, { seats: world.seats, stalls: [...world.stalls, ...audience], doors: world.doors, clear, floor: world.ground, range: 5000, open: (n) => { const k = audienceOf(n); return !k || onDuty(k, time); } });
    const sites = crowd.stands.filter((s) => audienceOf(s.name));
    expect(sites.length).toBeGreaterThan(15);
    // People out and about round the square.
    for (const [x, z] of spawnPoints(graph, rng, 400)) if (Math.hypot(x - SQUARE.x, z - SQUARE.z) < 90) crowd.add(createNpc('human', x, world.ground(x, z) + 0.3, z, 0));
    /** People stood still on an act's watching place. */
    const watching = (): number => crowd.people.filter((p) => p.stand >= 0 && audienceOf(crowd.stands[p.stand]!.name) && Math.hypot(p.npc.body.vx, p.npc.body.vz) < 0.3 && Math.hypot(p.npc.body.x - crowd.stands[p.stand]!.spot.x, p.npc.body.z - crowd.stands[p.stand]!.spot.z) < 0.6).length;
    let most = 0;
    for (let i = 0; i < 90 / DT; i++) {
      crowd.step(DT, [OVER_SQUARE], []);
      for (const p of crowd.people) stepNpc(p.npc, DT, index, world.ground, rng, []);
      most = Math.max(most, watching());
    }
    expect(most).toBeGreaterThanOrEqual(3);
    time = 0.1;
    for (let i = 0; i < 30 / DT; i++) { crowd.step(DT, [OVER_SQUARE], []); for (const p of crowd.people) stepNpc(p.npc, DT, index, world.ground, rng, []); }
    expect(watching(), 'still watching an act that has packed up').toBe(0);
  });
});
