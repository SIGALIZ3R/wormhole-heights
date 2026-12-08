import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { TIMETABLE, periodAt, placeDice, stationShare } from '../../src/sim/flight';
import { createNpc, type Npc } from '../../src/sim/npc';
import type { GameCtx, Hero, Noise, System } from '../../src/systems/system';
import { createWizards } from '../../src/systems/wizards';
import { BlockIndex } from '../../src/world/blocks';
import { CASTLE } from '../../src/world/castle';

/** The academy with nothing round it: a flat floor, creatures that are only numbers, effects that only count. */
function stage(lite = false): { sys: System; npcs: Npc[]; heroes: Hero[]; noises: Noise[]; said: string[]; played: string[]; fx: { n: number }; run: (seconds: number) => void; scene: THREE.Scene } {
  const scene = new THREE.Scene(), npcs: Npc[] = [], noises: Noise[] = [], said: string[] = [], played: string[] = [], fx = { n: 0 };
  const heroes: Hero[] = [{ x: 5000, y: 0, z: 5000, vx: 0, vz: 0, r: 0.3, h: 1.7, riding: false }];
  const count = (): void => { fx.n++; };
  const ctx: GameCtx = {
    scene, world: {} as GameCtx['world'], index: new BlockIndex([]), ground: () => CASTLE.arrive.y, rng: new Rng(1), lite,
    fx: { explode: count, impact: count, hit: count, muzzle: count, portal: count, puff: count, update: () => {}, shake: () => 0 },
    heroes: () => heroes, npcs,
    spawnNpc: (kind, x, z, color, variant = 0) => { const n = createNpc(kind, x, CASTLE.arrive.y, z, color); n.variant = variant; npcs.push(n); scene.add(new THREE.Group()); return n; },
    play: (s) => { played.push(s); }, emit: () => {}, say: (t) => { said.push(t); }, noises,
    dayTime: () => hook.__wh?.time ?? 0.4,
  };
  const sys = createWizards(ctx);
  const run = (seconds: number): void => { for (let t = 0; t < seconds; t += 1 / 60) { sys.step(1 / 60); noises.length = 0; } };
  return { sys, npcs, heroes, noises, said, played, fx, run, scene };
}

/** The clock the stage hands the system (GameCtx.dayTime): each test sets the hour it wants. */
const hook: { __wh?: { time: number } } = {};
const present = (npcs: Npc[]): Npc[] => npcs.filter((n) => !n.dead);
const near = (n: Npc, x: number, z: number, r: number): boolean => Math.hypot(n.body.x - x, n.body.z - z) < r;
const hall = CASTLE.places.find((p) => p.name === 'Refectory')!;

describe('the people of the academy', () => {
  beforeAll(() => { hook.__wh = { time: 0.4 }; });
  afterAll(() => { delete hook.__wh; });

  it('keeps a bounded cast, parked out of the world until a hero is near', () => {
    hook.__wh!.time = 0.4;
    const s = stage();
    // Everybody the system will ever make exists from the start: no creature is added later.
    expect(s.npcs.length).toBeGreaterThan(60);
    expect(s.npcs.length).toBeLessThanOrEqual(100);
    const made = s.npcs.length;
    s.run(1);
    // Nobody is near: the seated cast is out of the world, and no place holds anybody.
    const seatedOrPosted = s.npcs.filter((n) => n.driven && n.pose !== 'fly');
    expect(seatedOrPosted.every((n) => n.dead)).toBe(true);
    s.heroes[0]!.x = hall.x; s.heroes[0]!.y = CASTLE.arrive.y; s.heroes[0]!.z = hall.z;
    s.run(1);
    expect(s.npcs.length).toBe(made);
    expect(stage(true).npcs.length).toBeLessThan(made / 2.5);
  });

  it('sits diners down in the refectory at dinner and almost nobody there during lessons', () => {
    const dinersAt = (time: number): number => {
      hook.__wh!.time = time;
      const s = stage();
      s.heroes[0]!.x = hall.x; s.heroes[0]!.y = CASTLE.arrive.y; s.heroes[0]!.z = hall.z;
      s.run(0.5);
      const seats = CASTLE.seats.filter((q) => q.name === 'Refectory');
      const diners = present(s.npcs).filter((n) => n.pose === 'sit' && seats.some((q) => near(n, q.x, q.z, 0.05)));
      // Each sits on the seat, facing roughly the way the seat faces.
      for (const n of diners) { const q = seats.find((p) => near(n, p.x, p.z, 0.05))!; expect(n.body.y).toBeCloseTo(q.y! - 0.48, 5); expect(Math.abs(n.facing - q.yaw)).toBeLessThan(0.3); }
      // Whoever is in the world is within reach of the hero: nobody is simulated on the far side of the castle.
      for (const n of present(s.npcs).filter((q) => q.driven && q.pose !== 'fly')) expect(near(n, hall.x, hall.z, 141)).toBe(true);
      return diners.length;
    };
    const dinner = dinersAt(0.8), lessons = dinersAt(0.4);
    expect(TIMETABLE[periodAt(0.8)]!.kind).toBe('meal');
    expect(dinner).toBeGreaterThanOrEqual(15);
    expect(lessons).toBeLessThan(dinner / 2);
  });

  it('holds a lesson: a teacher at the front and pupils in their places, each facing the teacher', () => {
    hook.__wh!.time = 0.4;
    const c = CASTLE.classes.find((q) => q.seats.length >= 16)!, s = stage();
    s.heroes[0]!.x = c.teacher.x; s.heroes[0]!.y = c.teacher.y!; s.heroes[0]!.z = c.teacher.z + 1;
    s.run(0.5);
    const teacher = present(s.npcs).find((n) => near(n, c.teacher.x, c.teacher.z, 0.05) && Math.abs(n.body.y - c.teacher.y!) < 0.1);
    expect(teacher, 'the teacher is in').toBeTruthy();
    const pupils = present(s.npcs).filter((n) => c.seats.some((q) => near(n, q.x, q.z, 0.05) && Math.abs(n.body.y - (q.y! - 0.48)) < 0.6));
    expect(pupils.length).toBeGreaterThanOrEqual(6);
    expect(pupils.length).toBeLessThanOrEqual(c.seats.length);
    // The same places every time: who is in is decided by the place and the period, not by chance.
    const kind = TIMETABLE[periodAt(0.4)]!.kind;
    expect(kind).toBe('lesson');
    expect(stationShare(kind, c.name, 'pupil')).toBeGreaterThan(0.5);
    expect(placeDice(3, periodAt(0.4))).toBe(placeDice(3, periodAt(0.4)));
  });

  it('rings the bell: the class pops off in puffs and the hall fills', () => {
    hook.__wh!.time = 0.4;
    const c = CASTLE.classes.find((q) => q.seats.length >= 16)!, s = stage();
    s.heroes[0]!.x = c.teacher.x; s.heroes[0]!.y = c.teacher.y!; s.heroes[0]!.z = c.teacher.z + 1;
    s.run(0.5);
    const inClass = (): number => present(s.npcs).filter((n) => [c.teacher, ...c.seats].some((q) => near(n, q.x, q.z, 0.05))).length;
    const before = inClass(), puffs = s.fx.n;
    expect(before).toBeGreaterThan(6);
    hook.__wh!.time = 0.53; // lunch
    s.run(0.1);
    expect(s.played).toContain('bell');
    expect(s.said.some((t) => /bell/i.test(t) && /lunch/i.test(t))).toBe(true);
    // Not all at once: they go one by one over some seconds, each in a puff.
    expect(inClass()).toBeGreaterThan(0);
    s.run(11);
    expect(inClass()).toBe(0);
    expect(s.fx.n).toBeGreaterThan(puffs + before);
    expect(s.played).toContain('pop');
  });

  it('answers a bang: staff throw sparks at it, a pupil who is hit is gone, and one who is defeated stays gone a while', () => {
    hook.__wh!.time = 0.4;
    const c = CASTLE.classes.find((q) => q.seats.length >= 16)!, s = stage(), h = s.heroes[0]!;
    h.x = c.teacher.x; h.y = c.teacher.y!; h.z = c.teacher.z + 1;
    s.run(0.5);
    const teacher = present(s.npcs).find((n) => near(n, c.teacher.x, c.teacher.z, 0.05))!;
    const pupils = present(s.npcs).filter((n) => c.seats.some((q) => near(n, q.x, q.z, 0.05)));
    const fx0 = s.fx.n;
    s.noises.push({ x: h.x, y: h.y, z: h.z, loud: 16 });
    s.run(1.5);
    expect(teacher.pose).toBe('wave');
    expect(pupils.filter((n) => n.pose === 'cower').length).toBeGreaterThan(pupils.length / 2);
    expect(s.fx.n).toBeGreaterThan(fx0 + 10); // sparks in the air
    expect(s.played).toContain('sparkle');
    s.run(5);
    expect(teacher.pose).not.toBe('cower');
    expect(pupils.every((n) => n.pose !== 'cower')).toBe(true);
    // Hit but not finished: off in a puff.
    const one = pupils[0]!, two = pupils[1]!, was = { x: one.body.x, z: one.body.z };
    one.stagger = 0.45;
    s.run(0.6);
    one.stagger = 0;
    // (The body itself may already be sitting somewhere else: the cast is shared.)
    expect(present(s.npcs).some((n) => near(n, was.x, was.z, 0.05))).toBe(false);
    s.run(3);
    expect(present(s.npcs).some((n) => near(n, was.x, was.z, 0.05)), 'the seat stays empty for a while').toBe(false);
    // Finished (game.ts bursts it): the body goes back to the cast and its seat is left empty.
    const at = { x: two.body.x, z: two.body.z };
    two.dead = true; two.respawn = 12;
    s.run(2);
    expect(present(s.npcs).some((n) => near(n, at.x, at.z, 0.05))).toBe(false);
    // The staff member who is hit stands and fights (harmlessly): still there.
    teacher.stagger = 0.45;
    s.run(1);
    expect(teacher.dead).toBe(false);
    expect(teacher.health).toBeGreaterThan(0);
  });

  it('sleeps when the heroes leave, and draws a frame either way without complaint', () => {
    hook.__wh!.time = 0.8;
    const s = stage(), h = s.heroes[0]!, eye = new THREE.Vector3(hall.x, CASTLE.arrive.y + 2, hall.z);
    h.x = hall.x; h.y = CASTLE.arrive.y; h.z = hall.z;
    s.run(1);
    s.sys.render(1, 1 / 60, [eye]);
    s.sys.render(1.02, 1 / 60, [eye, new THREE.Vector3(0, 0, 0)]);
    expect(present(s.npcs).filter((n) => n.pose === 'sit').length).toBeGreaterThan(10);
    h.x = 5000; h.z = 5000;
    s.run(0.2);
    expect(present(s.npcs).filter((n) => n.pose === 'sit').length).toBe(0);
    s.sys.render(2, 1 / 60, [new THREE.Vector3(5000, 2, 5000)]);
    // And back again, by portal: everyone is simply in place, no puffs for an entrance nobody saw.
    const fx0 = s.fx.n;
    h.x = hall.x; h.z = hall.z;
    s.run(0.2);
    expect(present(s.npcs).filter((n) => n.pose === 'sit').length).toBeGreaterThan(10);
    expect(s.fx.n).toBe(fx0);
  });
});
