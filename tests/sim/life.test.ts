import { beforeAll, describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { Crowd, WalkGraph, buildWalkGraph, findJunctions, findTrail, healGraph, lineClear, onRoad, spawnPoints, standable, type ClearFn, type Errand, type Person } from '../../src/sim/life';
import { createNpc, stepNpc } from '../../src/sim/npc';
import type { Hero, Noise } from '../../src/systems/system';
import { BlockIndex } from '../../src/world/blocks';
import { STREETS } from '../../src/world/kit';
import { buildWorld, type World } from '../../src/world/town';

const DT = 1 / 30;
/** A hero hovering out of everybody's way: near enough (with a wide range) that the whole town is simulated. */
const ALOFT: Hero = { x: 0, y: 400, z: 0, vx: 0, vz: 0, r: 0.4, h: 1.8, riding: false };

let world: World, index: BlockIndex, clear: ClearFn, graph: WalkGraph;
beforeAll(() => {
  world = buildWorld();
  index = new BlockIndex(world.blocks);
  clear = standable(index, world.ground);
  graph = buildWalkGraph();
  healGraph(graph, clear);
});

function town(seed: number, count: number): { crowd: Crowd; rng: Rng; step: (heroes?: Hero[], noises?: Noise[]) => void } {
  const rng = new Rng(seed), crowd = new Crowd(graph, rng, { seats: world.seats, stalls: world.stalls, doors: world.doors, clear, floor: world.ground, range: 5000 });
  for (const post of crowd.posts()) crowd.addVendor(createNpc('human', post.x, world.ground(post.x, post.z) + 0.3, post.z, 0), post);
  for (const [x, z] of spawnPoints(graph, rng, count)) crowd.add(createNpc('human', x, world.ground(x, z) + 0.3, z, 0));
  const step = (heroes: Hero[] = [ALOFT], noises: Noise[] = []): void => {
    crowd.step(DT, heroes, noises);
    for (const p of crowd.people) stepNpc(p.npc, DT, index, world.ground, rng, []);
  };
  return { crowd, rng, step };
}

describe('pavements', () => {
  it('finds every junction of the street grid', () => {
    const js = findJunctions();
    expect(js.length).toBeGreaterThan(15);
    for (const j of js) expect([j.e, j.w, j.s, j.n].filter(Boolean).length).toBeGreaterThanOrEqual(2);
  });

  it('routes between far corners of town along linked nodes', () => {
    const corners = [graph.nearest(-200, -200), graph.nearest(200, 200), graph.nearest(-200, 200), graph.nearest(200, -200), graph.nearest(0, 26)];
    for (const a of corners) for (const b of corners) {
      if (a === b) continue;
      const path = graph.path(a, b);
      expect(path.length).toBeGreaterThan(3);
      expect(path[path.length - 1]).toBe(b);
      let at = a;
      for (const n of path) { if (n !== at) expect(graph.linkOf(at, n), `${at} -> ${n}`).toBeDefined(); at = n; }
    }
  });

  it('only crosses a road at a junction or a dead end, and says so', () => {
    const js = findJunctions(), ends = STREETS.flatMap((s) => (s.axis === 'x' ? [[s.a, s.at], [s.b, s.at]] : [[s.at, s.a], [s.at, s.b]]));
    let crossings = 0;
    graph.nodes.forEach((A, a) => {
      for (const l of A.links) {
        if (l.to < a) continue;
        const B = graph.nodes[l.to];
        let wet = false;
        for (let k = 0; k <= 20; k++) if (onRoad(A.x + (B.x - A.x) * (k / 20), A.z + (B.z - A.z) * (k / 20), -0.5)) wet = true;
        if (!l.crossing) { expect(wet, `pavement link ${A.x},${A.z} -> ${B.x},${B.z} is in the road`).toBe(false); continue; }
        crossings++;
        const mx = (A.x + B.x) / 2, mz = (A.z + B.z) / 2;
        const near = Math.min(...js.map((j) => Math.hypot(j.x - mx, j.z - mz)), ...ends.map(([x, z]) => Math.hypot(x - mx, z - mz)));
        expect(near, `crossing at ${mx},${mz}`).toBeLessThan(11);
      }
    });
    expect(crossings).toBeGreaterThan(40);
  });

  it('is in one piece, and clear of the furniture, once healed against the real town', () => {
    const start = graph.nearest(0, 26), seen = new Set([start]), open = [start];
    while (open.length) for (const l of graph.nodes[open.pop()!].links) if (!seen.has(l.to)) { seen.add(l.to); open.push(l.to); }
    expect(seen.size).toBe(graph.nodes.filter((n) => n.links.length).length);
    let blocked = 0;
    graph.nodes.forEach((A, a) => { for (const l of A.links) if (l.to > a && !l.crossing && !lineClear(A.x, A.z, graph.nodes[l.to].x, graph.nodes[l.to].z, clear, 0.6)) blocked++; });
    expect(blocked).toBeLessThanOrEqual(2);
  });

  it('finds a way round an obstacle, and none through a wall', () => {
    const post: ClearFn = (x, z) => Math.hypot(x, z) > 1;
    const round = findTrail(-3, 0, 3, 0, post)!;
    expect(round.length).toBeGreaterThan(1);
    let px = -3, pz = 0;
    for (const [x, z] of round) { expect(lineClear(px, pz, x, z, post)).toBe(true); px = x; pz = z; }
    expect(px).toBeCloseTo(3); expect(pz).toBeCloseTo(0);
    expect(findTrail(-3, 0, 3, 0, (x) => Math.abs(x) > 0.5)).toBeNull();
  });
});

describe('townsfolk', () => {
  it('get on with their errands, one to a seat, and keep out of the road', () => {
    const { crowd, step } = town(11, 46);
    const errands = new Set<Errand>(), poses = new Set<string>(), done = new Map<Person, number>(), last = new Map<Person, Errand | null>(), walked = new Map<Person, number>();
    const was = new Map<Person, [number, number]>();
    let inRoad = 0, samples = 0, doubled = 0, chats = 0;
    for (let i = 0; i < 300 / DT; i++) {
      step();
      if (i % 10) continue;
      const taken = new Map<number, Person>();
      for (const p of crowd.people) {
        const b = p.npc.body;
        poses.add(p.npc.pose);
        if (p.chat) chats++;
        if (p.seat >= 0) { if (taken.has(p.seat)) doubled++; taken.set(p.seat, p); }
        if (p.vendor) continue;
        if (p.errand) errands.add(p.errand);
        if (p.errand !== last.get(p)) { last.set(p, p.errand); done.set(p, (done.get(p) ?? 0) + 1); }
        const w = was.get(p);
        if (w) walked.set(p, (walked.get(p) ?? 0) + Math.hypot(b.x - w[0], b.z - w[1]));
        was.set(p, [b.x, b.z]);
        samples++;
        if (onRoad(b.x, b.z, -0.6) && !p.onCrossing && !p.npc.driven) inRoad++;
      }
      // No two people sitting in one place, whoever they are.
      const sitting = crowd.people.filter((p) => p.npc.pose === 'sit');
      for (let a = 0; a < sitting.length; a++) for (let c = a + 1; c < sitting.length; c++) if (Math.hypot(sitting[a].npc.body.x - sitting[c].npc.body.x, sitting[a].npc.body.z - sitting[c].npc.body.z) < 0.3) doubled++;
    }
    const folk = crowd.people.filter((p) => !p.vendor);
    expect(doubled).toBe(0);
    expect(errands.size).toBeGreaterThanOrEqual(5);
    expect(poses.has('sit')).toBe(true);
    expect(poses.has('talk')).toBe(true);
    expect(chats).toBeGreaterThan(0);
    // Everybody has been through more than one errand and covered some ground doing it.
    const busy = folk.filter((p) => (done.get(p) ?? 0) >= 2 && (walked.get(p) ?? 0) > 25);
    expect(busy.length).toBeGreaterThan(folk.length * 0.9);
    expect(inRoad / samples).toBeLessThan(0.004);
  }, 60_000);

  it('run from a bang, or duck', () => {
    const { crowd, step } = town(23, 60);
    for (let i = 0; i < 20 / DT; i++) step();
    // A bang right beside somebody.
    const folk = crowd.people.filter((p) => !p.vendor);
    const mid = folk[0].npc.body, bang: Noise = { x: mid.x + 3, y: mid.y + 1, z: mid.z + 2, loud: 45 };
    const before = new Map(folk.map((p) => [p, Math.hypot(p.npc.body.x - bang.x, p.npc.body.z - bang.z)] as const));
    step([ALOFT], [bang]);
    const near = folk.filter((p) => before.get(p)! < 45 * 0.4), frightened = near.filter((p) => p.mode === 'flee' || p.mode === 'cower');
    expect(near.length).toBeGreaterThan(0);
    expect(frightened.length).toBe(near.length);
    const runners = folk.filter((p) => p.mode === 'flee');
    expect(runners.length).toBeGreaterThan(0);
    for (let i = 0; i < 5 / DT; i++) step();
    let gained = 0;
    for (const p of runners) {
      const d = Math.hypot(p.npc.body.x - bang.x, p.npc.body.z - bang.z);
      gained += d - before.get(p)!;
      expect(d, 'nobody runs at the bang').toBeGreaterThan(before.get(p)! - 3);
    }
    expect(gained / runners.length).toBeGreaterThan(5);
    // And it passes: a while later everybody is back to their day.
    for (let i = 0; i < 25 / DT; i++) step();
    expect(folk.filter((p) => p.mode === 'flee' || p.mode === 'cower').length).toBe(0);
  }, 60_000);

  it('wave at a hero who stands still beside them, and leave the far ones alone', () => {
    const { crowd, step } = town(5, 30);
    for (let i = 0; i < 5 / DT; i++) step();
    const p = crowd.people.find((q) => !q.vendor && !q.npc.driven)!, b = p.npc.body;
    const hero: Hero = { ...ALOFT, x: b.x + 1.2, y: b.y, z: b.z };
    let waved = false;
    for (let i = 0; i < 6 / DT && !waved; i++) { hero.x = b.x + 1.2; hero.z = b.z; step([hero]); waved = p.npc.pose === 'wave'; }
    expect(waved).toBe(true);
    // Out of range nobody is steered at all.
    const far = new Crowd(graph, new Rng(1), { range: 50 }), n = createNpc('human', 150, 0.3, 150, 0), q = far.add(n);
    for (let i = 0; i < 100; i++) far.step(DT, [{ ...ALOFT, y: 0 }], []);
    expect(q.mode).toBe('think');
    expect(n.going).toBe(false);
  }, 30_000);

  it('vendors stay at their posts', () => {
    const { crowd, step } = town(3, 10);
    const vendors = crowd.people.filter((p) => p.vendor);
    expect(vendors.length).toBeGreaterThan(5);
    for (let i = 0; i < 20 / DT; i++) step();
    for (const v of vendors) expect(Math.hypot(v.npc.body.x - v.postX, v.npc.body.z - v.postZ)).toBeLessThan(0.3);
  }, 30_000);
});
