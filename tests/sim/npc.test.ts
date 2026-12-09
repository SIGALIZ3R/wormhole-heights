import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import type { Body } from '../../src/sim/collide';
import { BUMP_COOLDOWN, BUMP_DAMAGE, NPC_SPEC, RAG_LIE, RUN_OVER, STAGGER, createNpc, haltNpc, hurtNpc, runOver, separate, steerNpc, stepNpc, type Npc } from '../../src/sim/npc';
import { BlockIndex, box } from '../../src/world/blocks';

const DT = 1 / 60, flat = (): number => 0;
const empty = new BlockIndex([]);

function run(n: Npc, seconds: number, targets: { x: number; y: number; z: number }[] = [], index = empty, rng = new Rng(1)): { hits: number; damage: number } {
  let hits = 0, damage = 0;
  for (let i = 0; i < seconds / DT; i++) { const r = stepNpc(n, DT, index, flat, rng, targets); if (r) { hits++; damage += r.damage; } }
  return { hits, damage };
}

describe('hostile creatures', () => {
  it('chase a target in sight and hit it on a cooldown', () => {
    for (const kind of ['robot', 'slug'] as const) {
      const n = createNpc(kind, 0, 0.2, 0, 0), target = { x: 8, y: 0, z: 0 };
      expect(NPC_SPEC[kind].hostile).toBe(true);
      const out = run(n, 6, [target]);
      expect(Math.hypot(n.body.x - target.x, n.body.z - target.z)).toBeLessThan(n.body.r + 1.2);
      expect(out.hits).toBeGreaterThanOrEqual(2);
      expect(out.damage).toBeCloseTo(out.hits * NPC_SPEC[kind].damage);
      // About one swing every 1.1 s once in reach, never one a step.
      expect(out.hits).toBeLessThan(7);
    }
  });

  it('on a leash, only go for whoever comes near their home', () => {
    const guard = createNpc('robot', 0, 0.2, 0, 0);
    guard.leash = 6;
    // Twelve metres off: in sight, but not on its patch.
    expect(run(guard, 4, [{ x: 12, y: 0, z: 0 }]).hits).toBe(0);
    expect(Math.hypot(guard.body.x, guard.body.z)).toBeLessThan(9);
    // Four metres from home: fair game.
    expect(run(guard, 5, [{ x: 4, y: 0, z: 0 }]).hits).toBeGreaterThanOrEqual(1);
  });

  it('ignore a target far away or far overhead, and do nothing frozen', () => {
    const n = createNpc('robot', 0, 0.2, 0, 0);
    n.wait = 100;
    expect(run(n, 2, [{ x: 40, y: 0, z: 0 }, { x: 3, y: 30, z: 0 }]).hits).toBe(0);
    expect(Math.hypot(n.body.x, n.body.z)).toBeLessThan(0.2);
    n.frozen = 3;
    expect(run(n, 2, [{ x: 4, y: 0, z: 0 }]).hits).toBe(0);
    expect(Math.hypot(n.body.x, n.body.z)).toBeLessThan(0.2);
    expect(run(n, 4, [{ x: 4, y: 0, z: 0 }]).hits).toBeGreaterThan(0);
  });

  it('are not staggered or knocked about by a hit, and come back after dying', () => {
    const n = createNpc('robot', 5, 0.2, 5, 0);
    expect(hurtNpc(n, 10, 1, 0)).toBe(false);
    expect(n.stagger).toBe(0);
    expect(n.body.vx).toBe(0);
    expect(hurtNpc(n, 999)).toBe(true);
    expect(n.dead).toBe(true);
    n.body.x = 30;
    run(n, 26);
    expect(n.dead).toBe(false);
    expect(n.health).toBe(NPC_SPEC.robot.health);
    expect(n.body.x).toBeCloseTo(5, 0);
  });
});

describe('friendly creatures', () => {
  it('wander near home when left to themselves', () => {
    const n = createNpc('human', 10, 0.2, -4, 0), rng = new Rng(4);
    let far = 0, moved = 0, px = n.body.x, pz = n.body.z;
    for (let i = 0; i < 60 / DT; i++) {
      stepNpc(n, DT, empty, flat, rng, [{ x: 12, y: 0, z: -4 }]);
      far = Math.max(far, Math.hypot(n.body.x - 10, n.body.z + 4));
      moved += Math.hypot(n.body.x - px, n.body.z - pz); px = n.body.x; pz = n.body.z;
    }
    expect(moved).toBeGreaterThan(8);
    expect(far).toBeLessThan(15);
  });

  it('driven: only the timers run', () => {
    const n = createNpc('human', 0, 3, 0, 0);
    n.driven = true; n.pose = 'sit'; n.frozen = 1; n.gooed = 0.5;
    n.body.vx = 4;
    run(n, 2, [{ x: 1, y: 0, z: 0 }]);
    // Not moved, not dropped to the ground, pose left alone; the freeze has worn off.
    expect(n.body.x).toBe(0); expect(n.body.y).toBe(3); expect(n.pose).toBe('sit');
    expect(n.frozen).toBe(0); expect(n.gooed).toBe(0);
    // A driven creature that dies still comes back, where its home is.
    n.homeX = 7; n.homeZ = 8;
    hurtNpc(n, 999);
    run(n, 13);
    expect(n.dead).toBe(false);
    expect(n.body.x).toBe(7); expect(n.body.z).toBe(8);
  });

  it('busy: walks to its goal in the pose asked for, eases in, and stops there', () => {
    const n = createNpc('human', 0, 0.2, 0, 0);
    n.busy = true;
    run(n, 1);
    expect(Math.hypot(n.body.x, n.body.z)).toBeLessThan(0.05);
    steerNpc(n, 6, 0, 1.5, 'panic');
    run(n, 1);
    expect(n.pose).toBe('panic');
    expect(n.body.vx).toBeGreaterThan(NPC_SPEC.human.speed * 1.2);
    run(n, 6);
    expect(n.going).toBe(false);
    expect(Math.abs(n.body.x - 6)).toBeLessThan(0.15);
    expect(n.pose).toBe('idle');
    // A standing pose given by whoever runs the errand is kept.
    n.pose = 'talk';
    run(n, 1);
    expect(n.pose).toBe('talk');
    steerNpc(n, 0, 0);
    run(n, 0.5);
    expect(n.pose).toBe('walk');
    haltNpc(n);
    run(n, 0.5);
    expect(n.going).toBe(false);
    expect(Math.hypot(n.body.vx, n.body.vz)).toBeLessThan(0.2);
  });

  it('busy: a wall in the way does not send it wandering', () => {
    const n = createNpc('human', 0, 0.2, 0, 0), index = new BlockIndex([box(2, 1, 0, 0.4, 2, 8, 0)]);
    n.busy = true;
    steerNpc(n, 6, 0);
    run(n, 4, [], index);
    expect(n.body.x).toBeLessThan(2);
    expect(n.going).toBe(true);
    expect(n.goalX).toBe(6);
  });

  it('hurt but not finished: knocked back and reeling for a moment', () => {
    const n = createNpc('human', 0, 0, 0, 0);
    n.busy = true;
    run(n, 0.5);
    steerNpc(n, 0, 10);
    expect(hurtNpc(n, 10, -3, 0)).toBe(false);
    expect(n.stagger).toBe(STAGGER);
    expect(n.body.vx).toBeLessThan(-3);
    run(n, STAGGER * 0.5);
    expect(n.pose).toBe('panic');
    expect(n.body.x).toBeLessThan(-0.4);
    // No steering while reeling.
    expect(Math.abs(n.body.z)).toBeLessThan(0.3);
    run(n, 1.5);
    expect(n.stagger).toBe(0);
    expect(n.body.z).toBeGreaterThan(0.5);
    // With no direction given it falls back from the nearest hero.
    const m = createNpc('alien', 0, 0, 0, 0);
    m.wait = 100;
    run(m, 0.3);
    hurtNpc(m, 5);
    run(m, STAGGER, [{ x: 0, y: 0, z: -2 }]);
    expect(m.body.z).toBeGreaterThan(0.4);
    expect(hurtNpc(m, 999)).toBe(true);
    expect(m.stagger).toBe(0);
  });

  describe('separate: nobody is walked through', () => {
    const hero = (x: number, z: number, y = 0): Body => ({ x, y, z, vx: 0, vy: 0, vz: 0, r: 0.3, h: 1.95, grounded: true });
    const open = new BlockIndex([]);

    it('pushes a body out of a townsperson and shoulders them aside a little', () => {
      const n = createNpc('human', 0, 0, 0, 0), b = hero(0.4, 0);
      expect(separate(b, [n], open)).toBe(true);
      expect(b.x - n.body.x).toBeGreaterThanOrEqual(0.3 + NPC_SPEC.human.r - 1e-9);
      expect(b.x).toBeGreaterThan(0.4);
      expect(n.body.x).toBeLessThan(0);
      expect(separate(b, [n], open)).toBe(false);
    });

    it('holding forwards into somebody standing still never gets through them', () => {
      const n = createNpc('wizard', 0, 0, 0, 0), b = hero(-3, 0);
      const wall = new BlockIndex([box(1.2, 1, 0, 0.4, 2, 6, 0)]); // right behind them: they cannot give way
      for (let i = 0; i < 240; i++) { b.x += 5 / 60; separate(b, [n], wall); }
      expect(b.x).toBeLessThan(n.body.x);
      expect(n.body.x).toBeLessThan(1.2 - 0.2 - NPC_SPEC.wizard.r + 0.01);
    });

    it('leaves the dead, the beamed-up, and anyone above or below alone; hostile and seated ones do not budge', () => {
      const dead = createNpc('human', 0, 0, 0, 0); dead.dead = true;
      const up = createNpc('human', 0, 0, 0, 0); up.lifted = true;
      const high = createNpc('wizard', 0, 5, 0, 0);
      const b = hero(0.2, 0);
      expect(separate(b, [dead, up, high], open)).toBe(false);
      expect(b.x).toBe(0.2);
      const robot = createNpc('robot', 0, 0, 0, 0), sitter = createNpc('human', 0, 0, 3, 0);
      sitter.driven = true;
      separate(b, [robot], open);
      expect(robot.body.x).toBe(0);
      expect(b.x).toBeCloseTo(0.3 + NPC_SPEC.robot.r, 5);
      const c = hero(0, 3.3);
      separate(c, [sitter], open);
      expect(sitter.body.z).toBe(3);
      expect(c.z).toBeGreaterThan(3.6);
    });

    it('never moves a body into a wall', () => {
      const n = createNpc('robot', 0, 0, 0, 0), b = hero(0.5, 0);
      const wall = new BlockIndex([box(0.95, 1, 0, 0.2, 2, 6, 0)]); // the hero's back is against it
      separate(b, [n], wall);
      expect(b.x).toBe(0.5);
    });
  });
});

describe('run over by a ride', () => {
  it('a person hit fast is thrown ahead, tumbles, lands, lies still a while and gets up unhurt', () => {
    const n = createNpc('human', 0, 0, 0, 0);
    run(n, 0.5); // standing on the ground
    expect(runOver(n, 0, 1, 20)).toBe('thrown');
    expect(n.rag).not.toBeNull();
    expect(n.pose).toBe('limp');
    expect(n.body.vz).toBeGreaterThan(12); // along the way the ride was going
    let top = 0, spun = 0;
    for (let i = 0; i < 0.5 / DT; i++) { stepNpc(n, DT, empty, flat, new Rng(1), []); top = Math.max(top, n.body.y); spun = Math.max(spun, Math.abs(n.rag!.angle)); }
    expect(top).toBeGreaterThan(2);
    expect(spun).toBeGreaterThan(1);
    // Comes to rest flat, then lies there.
    for (let i = 0; i < 6 / DT && !n.rag?.rest; i++) stepNpc(n, DT, empty, flat, new Rng(1), []);
    expect(n.rag?.rest).toBe(true);
    expect(Math.abs(n.rag!.angle)).toBeCloseTo(Math.PI / 2, 5);
    expect(n.body.y).toBe(0);
    expect(n.body.z).toBeGreaterThan(8);
    const z = n.body.z;
    run(n, RAG_LIE - 0.3);
    expect(n.rag).not.toBeNull();
    expect(n.body.z).toBe(z);
    run(n, 0.5);
    expect(n.rag).toBeNull();
    expect(n.pose).not.toBe('limp');
    expect(n.health).toBe(NPC_SPEC.human.health);
    expect(n.dead).toBe(false);
  });

  it('while limp it does not attack, steer or get pushed aside', () => {
    const robot = createNpc('robot', 0, 0, 0, 0);
    expect(runOver(robot, 1, 0, 8)).toBe('thrown');
    expect(run(robot, 0.6, [{ x: robot.body.x + 0.5, y: 0, z: 0 }]).hits).toBe(0);
    const m = createNpc('human', 0, 0, 0, 0);
    m.busy = true; steerNpc(m, 0, -30);
    runOver(m, 1, 0, 10);
    run(m, 0.3);
    expect(m.body.x).toBeGreaterThan(2); // carried by the throw, not walking to its goal
    const hero: Body = { x: m.body.x + 0.2, y: m.body.y, z: m.body.z, vx: 0, vy: 0, vz: 0, r: 0.4, h: 1.8, grounded: true };
    expect(separate(hero, [m], empty)).toBe(false);
  });

  it('a hostile one takes damage that grows with speed, and a fast enough hit finishes it', () => {
    const a = createNpc('robot', 0, 0, 0, 0), b = createNpc('robot', 0, 0, 0, 0), c = createNpc('robot', 0, 0, 0, 0);
    expect(runOver(a, 0, 1, 8)).toBe('thrown');
    expect(runOver(b, 0, 1, 14)).toBe('thrown');
    expect(a.health).toBeLessThan(NPC_SPEC.robot.health);
    expect(b.health).toBeLessThan(a.health);
    expect(runOver(c, 0, 1, 25)).toBe('dead');
    expect(c.dead).toBe(true);
    expect(c.rag).toBeNull();
  });

  it('below the threshold it is the old shove, with no ragdoll', () => {
    const n = createNpc('human', 0, 0, 0, 0);
    expect(runOver(n, 0, 1, RUN_OVER - 1)).toBe('shove');
    expect(n.rag).toBeNull();
    expect(n.stagger).toBe(STAGGER);
    expect(n.body.vz).toBeGreaterThan(3);
    expect(n.body.vz).toBeLessThan(RUN_OVER);
  });

  it('a slow bump is one shove however long the ride stays against them: friendly ones unhurt, hostile ones a little hurt once', () => {
    const human = createNpc('human', 0, 0, 0, 0), robot = createNpc('robot', 0, 0, 0, 0), slug = createNpc('slug', 0, 0, 0, 0);
    for (const n of [human, robot, slug]) {
      // A car at 5.3 m/s up against them for 24 steps (0.4 s), as QA measured.
      const outs = [];
      for (let i = 0; i < 24; i++) { outs.push(runOver(n, 0, 1, 5.3)); stepNpc(n, DT, empty, flat, new Rng(1), []); }
      expect(outs.filter((o) => o === 'shove').length, n.kind).toBe(1);
      expect(outs.filter((o) => o === 'none').length, n.kind).toBe(23);
      expect(n.dead).toBe(false);
      expect(n.rag).toBeNull();
    }
    expect(human.health).toBe(NPC_SPEC.human.health);
    expect(robot.health).toBe(NPC_SPEC.robot.health - BUMP_DAMAGE);
    expect(slug.health).toBe(NPC_SPEC.slug.health - BUMP_DAMAGE);
    // After the cooldown the next bump counts again.
    run(human, BUMP_COOLDOWN);
    expect(runOver(human, 0, 1, 5.3)).toBe('shove');
  });

  it('somebody held in place (sitting, on a flight path) only flinches', () => {
    const n = createNpc('wizard', 0, 0, 0, 0);
    n.driven = true; n.pose = 'sit';
    expect(runOver(n, 0, 1, 20)).toBe('held');
    expect(n.rag).toBeNull();
    expect(n.stagger).toBeGreaterThan(0);
    expect(n.body.vz).toBe(0);
  });
});
