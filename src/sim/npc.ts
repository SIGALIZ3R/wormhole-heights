import { STEP_HEIGHT, moveBody, type Body, type GroundFn } from './collide';
import type { Rng } from '../core/rng';
import type { BlockIndex } from '../world/blocks';

export type NpcKind = 'human' | 'alien' | 'robot' | 'slug' | 'wizard';

/** What the body is doing, for whoever draws it. */
export type NpcPose = 'idle' | 'walk' | 'talk' | 'sit' | 'panic' | 'cower' | 'wave' | 'fly' | 'limp' | ActPose;
/** The street entertainers' acts (sim/acts.ts), and the audience's applause. */
export type ActPose = 'strum' | 'drum' | 'sing' | 'juggle' | 'dance' | 'statue' | 'mime' | 'fiddle' | 'sketch' | 'clap';

/**
 * Run over: a limp body thrown through the air, tumbling end over end along `heading`, bouncing and sliding to rest,
 * then lying still for `lie` seconds before it gets up. `angle` is how far it has tipped over (0 upright, ±π/2 flat).
 */
export interface Ragdoll { angle: number; spin: number; heading: number; lie: number; rest: boolean }

export interface Npc {
  kind: NpcKind;
  body: Body;
  facing: number;
  walkPhase: number;
  homeX: number; homeZ: number;
  /** A hostile creature with a leash only goes for whoever comes within this many metres of its home (a guard, not a hunter). */
  leash?: number;
  tx: number; tz: number;
  /** Seconds left standing around. */
  wait: number;
  color: number;
  health: number;
  /** Seconds left unable to act: frozen, stuck in goo, dizzy. */
  frozen: number; gooed: number;
  /** 1 normally, smaller after the shrink ray. */
  scale: number;
  shrunk: number;
  /** Being pulled up by the saucer's beam. */
  lifted: boolean;
  attackCooldown: number;
  dead: boolean;
  respawn: number;
  /** Which look of its kind this one has (hair, build, clothes); the model builder decides what the numbers mean. */
  variant: number;
  pose: NpcPose;
  /** Moved from outside (a broom rider on a flight path, somebody sitting on a bench): stepNpc only runs its timers. */
  driven: boolean;
  /**
   * Somebody else decides where this one goes (the street-life system gives townsfolk their errands): stepNpc leaves the
   * random wander out, walks to (goalX, goalZ) while `going` and otherwise stands still in whatever pose it was given.
   */
  busy: boolean;
  going: boolean;
  goalX: number; goalZ: number;
  /** Speed on the way to the goal, as a multiple of the kind's own walk (about 2 for a jog, more in a panic). */
  pace: number;
  /** The pose worn on the way to the goal: 'walk', or 'panic' for somebody running away. */
  movePose: NpcPose;
  /** Seconds left reeling from a hit that did not kill: no steering, the knock carries. Friendly kinds only. */
  stagger: number;
  /** The hit did not say which way it came from: the next step pushes away from the nearest target. */
  reel: boolean;
  /** Knocked flying by a ride (runOver): no steering, no attacks, not pushed about by `separate`. Null on its feet. */
  rag: Ragdoll | null;
  /** Seconds before a ride's slow bump can shove this one again (runOver): one shove per bump, not one per step. */
  bumped: number;
}

export const NPC_SPEC: Record<NpcKind, { r: number; h: number; speed: number; hostile: boolean; health: number; damage: number }> = {
  human: { r: 0.32, h: 1.6, speed: 1.9, hostile: false, health: 40, damage: 0 },
  alien: { r: 0.4, h: 1.2, speed: 2.4, hostile: false, health: 40, damage: 0 },
  robot: { r: 0.5, h: 1.7, speed: 4.4, hostile: true, health: 60, damage: 12 },
  slug: { r: 0.6, h: 0.8, speed: 3.0, hostile: true, health: 35, damage: 8 },
  wizard: { r: 0.34, h: 1.75, speed: 2.0, hostile: false, health: 50, damage: 0 },
};

/** How long a friendly creature reels after a hit it survives, seconds. */
export const STAGGER = 0.45;

export function createNpc(kind: NpcKind, x: number, y: number, z: number, color: number): Npc {
  const s = NPC_SPEC[kind];
  return {
    kind, body: { x, y, z, vx: 0, vy: 0, vz: 0, r: s.r, h: s.h, grounded: false }, facing: 0, walkPhase: 0,
    homeX: x, homeZ: z, tx: x, tz: z, wait: 1, color, health: s.health, frozen: 0, gooed: 0, scale: 1, shrunk: 0, lifted: false, attackCooldown: 0, dead: false, respawn: 0, variant: 0, pose: 'idle', driven: false,
    busy: false, going: false, goalX: x, goalZ: z, pace: 1, movePose: 'walk', stagger: 0, reel: false, rag: null, bumped: 0,
  };
}

/** Sends a busy creature walking to (x, z). Call it every step with a fresh point to steer it along a path. */
export function steerNpc(n: Npc, x: number, z: number, pace = 1, pose: NpcPose = 'walk'): void {
  n.going = true; n.goalX = x; n.goalZ = z; n.pace = pace; n.movePose = pose;
}

/** Stops a busy creature where it stands. */
export function haltNpc(n: Npc): void {
  n.going = false;
}

/** Shoves a creature along (dx, dz), a unit vector, hard enough to slide a couple of metres. */
export function knockNpc(n: Npc, dx: number, dz: number, force = 5): void {
  const b = n.body;
  b.vx = dx * force; b.vz = dz * force;
  if (b.grounded) b.vy = Math.max(b.vy, 2.6);
  n.reel = false;
}

export interface Target { x: number; y: number; z: number }

/**
 * Advances one creature. Friendly ones wander around home (or walk where their errand sends them: see `busy`);
 * hostile ones chase the nearest target in sight. Sets `pose` to match unless the creature is `driven`.
 * Returns damage dealt to `targets[hit]` this step, if any.
 */
export function stepNpc(n: Npc, dt: number, index: BlockIndex, ground: GroundFn, rng: Rng, targets: Target[]): { hit: number; damage: number } | null {
  const spec = NPC_SPEC[n.kind];
  const b = n.body;
  if (n.dead) {
    n.respawn -= dt;
    if (n.respawn <= 0) {
      n.dead = false; n.health = spec.health; n.scale = 1; n.frozen = n.gooed = n.shrunk = n.stagger = 0;
      n.going = n.reel = false; n.rag = null;
      if (!n.driven) n.pose = 'idle';
      b.x = n.homeX; b.z = n.homeZ; b.y = ground(b.x, b.z) + 0.2; b.vx = b.vy = b.vz = 0;
    }
    return null;
  }
  n.frozen = Math.max(0, n.frozen - dt);
  n.gooed = Math.max(0, n.gooed - dt);
  n.attackCooldown = Math.max(0, n.attackCooldown - dt);
  n.bumped = Math.max(0, n.bumped - dt);
  if (n.shrunk > 0) { n.shrunk -= dt; if (n.shrunk <= 0) n.scale = 1; }
  const reeling = n.stagger > 0;
  if (reeling) { n.stagger = Math.max(0, n.stagger - dt); if (n.stagger === 0 && n.driven) n.reel = false; }
  b.r = spec.r * n.scale; b.h = spec.h * n.scale;
  if (n.driven) { n.rag = null; return null; }
  if (n.rag && !n.lifted) { tumble(n, n.rag, dt, index, ground); return null; }
  n.rag = null;

  let result: { hit: number; damage: number } | null = null;
  let mx = 0, mz = 0, speed = spec.speed * (n.scale < 1 ? 0.6 : 1);
  if (n.lifted) {
    b.vx *= 0.9; b.vz *= 0.9;
    b.vy += (5 - b.vy) * Math.min(1, 4 * dt);
    b.grounded = false;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    n.facing += dt * 4;
    return null;
  }
  if (reeling && n.reel) {
    // Whoever shot stood where the heroes stand: fall back from the nearest of them.
    let ax = -Math.sin(n.facing), az = -Math.cos(n.facing), best = 60;
    for (const t of targets) {
      const d = Math.hypot(b.x - t.x, b.z - t.z);
      if (d < best && d > 0.05) { best = d; ax = (b.x - t.x) / d; az = (b.z - t.z) / d; }
    }
    knockNpc(n, ax, az);
  }
  if (n.frozen <= 0 && n.gooed <= 0 && !reeling) {
    let chase = -1, chaseD = 20;
    if (spec.hostile) {
      targets.forEach((t, i) => {
        const d = Math.hypot(t.x - b.x, t.z - b.z);
        if (d < chaseD && Math.abs(t.y - b.y) < 6 && (n.leash === undefined || Math.hypot(t.x - n.homeX, t.z - n.homeZ) < n.leash)) { chase = i; chaseD = d; }
      });
    }
    if (chase >= 0) {
      const t = targets[chase]!;
      const reach = b.r + 0.9;
      if (chaseD > reach) { mx = (t.x - b.x) / chaseD; mz = (t.z - b.z) / chaseD; } else if (n.attackCooldown <= 0 && Math.abs(t.y - b.y) < 1.6) {
        n.attackCooldown = 1.1;
        result = { hit: chase, damage: spec.damage * (n.scale < 1 ? 0.3 : 1) };
      }
    } else if (n.busy) {
      if (n.going) {
        const dx = n.goalX - b.x, dz = n.goalZ - b.z, d = Math.hypot(dx, dz);
        // Ease into the spot, so nobody overshoots a bench or a place in a queue.
        if (d < 0.1) n.going = false; else { mx = dx / d; mz = dz / d; speed *= n.pace * Math.min(1, 0.3 + d * 1.6); }
      }
    } else if (n.wait > 0) {
      n.wait -= dt;
      if (n.wait <= 0) {
        const a = rng.range(0, Math.PI * 2), r = rng.range(3, 14);
        n.tx = n.homeX + Math.cos(a) * r; n.tz = n.homeZ + Math.sin(a) * r;
      }
    } else {
      const dx = n.tx - b.x, dz = n.tz - b.z, d = Math.hypot(dx, dz);
      if (d < 0.6) n.wait = rng.range(1, 5); else { mx = dx / d; mz = dz / d; speed *= 0.8; }
    }
  }
  const k = Math.min(1, (reeling ? 2.4 : 10) * dt);
  b.vx += (mx * speed - b.vx) * k;
  b.vz += (mz * speed - b.vz) * k;
  b.vy -= 22 * dt;
  const res = moveBody(b, dt, index, ground);
  if (res.hitWall && !spec.hostile && !n.busy) n.wait = Math.max(n.wait, 0.5), (n.tx = b.x), (n.tz = b.z);
  if (res.hitWall && spec.hostile && b.grounded) b.vy = 7; // hop over low stuff
  const sp = Math.hypot(b.vx, b.vz);
  // Knocked backwards, a body keeps looking at what hit it.
  if (sp > 0.3 && !reeling) {
    let diff = Math.atan2(b.vx, b.vz) - n.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    n.facing += diff * Math.min(1, 8 * dt);
  }
  n.walkPhase += sp * dt * 2.4;
  if (reeling) n.pose = 'panic';
  else if (n.busy) {
    // Standing poses (talk, sit, wave) belong to whoever runs the errand; only the walk is ours.
    if (n.going && sp > 0.2) n.pose = n.movePose; else if (n.pose === 'walk' || n.pose === 'panic') n.pose = 'idle';
  } else if (sp > 0.3) n.pose = 'walk';
  else if (n.pose === 'walk' || n.pose === 'panic') n.pose = 'idle';
  return result;
}

/**
 * Takes health off a creature; true if that finished it. A friendly one that survives reels for a moment and is knocked
 * along (kx, kz) (any length; left out, it falls back from the nearest hero on its next step).
 */
export function hurtNpc(n: Npc, amount: number, kx = 0, kz = 0): boolean {
  if (n.dead) return false;
  n.health -= amount;
  if (n.health <= 0) { n.dead = true; n.respawn = NPC_SPEC[n.kind].hostile ? 25 : 12; n.lifted = false; n.stagger = 0; n.going = n.reel = false; n.rag = null; return true; }
  if (amount > 0 && !NPC_SPEC[n.kind].hostile) {
    n.stagger = STAGGER;
    const l = Math.hypot(kx, kz);
    if (l > 1e-6 && !n.driven) knockNpc(n, kx / l, kz / l, Math.min(8, 3.5 + amount * 0.1)); else n.reel = true;
  }
  return false;
}

/** Below this speed (m/s) a ride only shoves a creature aside; at or above it the creature is thrown (runOver). */
export const RUN_OVER = 6;
/** How long after a slow bump the same creature can be bumped again, seconds. */
export const BUMP_COOLDOWN = 0.8;
/** What a slow bump takes off a hostile creature, at most once per BUMP_COOLDOWN (times the ride's mass). Friendly ones take nothing. */
export const BUMP_DAMAGE = 5;
/** How long a run-over creature lies still once it has come to rest, seconds (a hostile one gets up quicker). */
export const RAG_LIE = 2.4;
export const RAG_LIE_HOSTILE = 1.4;

/**
 * A ridden ride going `speed` m/s along (ux, uz) (a unit vector) has hit this creature; `side` is which side of the ride's
 * path it stood (1 left of the direction of travel, -1 right) and `mass` how heavy the ride is (VehicleSpec.mass).
 * Slower than RUN_OVER it is one shove aside (friendly ones reel unhurt, hostile ones take BUMP_DAMAGE), then nothing again
 * for BUMP_COOLDOWN however long the ride stays against it ('none'). Faster, a friendly creature is thrown
 * limp and unhurt; a hostile one takes damage growing with speed and, if it lives, is thrown too.
 * 'held': somebody else holds it in place (a sitter, a flyer on a set path): it only flinches as if hit. True if it died.
 */
export function runOver(n: Npc, ux: number, uz: number, speed: number, mass = 1, side = 1): 'none' | 'shove' | 'thrown' | 'held' | 'dead' {
  const hostile = NPC_SPEC[n.kind].hostile, sx = -uz * side, sz = ux * side;
  if (n.driven) { if (!hostile) hurtNpc(n, 0.01); return 'held'; }
  if (speed < RUN_OVER) {
    if (n.bumped > 0) return 'none';
    n.bumped = BUMP_COOLDOWN;
    const push = 3 + speed * 0.45;
    if (hostile && hurtNpc(n, BUMP_DAMAGE * mass)) return 'dead';
    if (!hostile) n.stagger = STAGGER;
    const kx = ux + sx * 0.5, kz = uz + sz * 0.5, kl = Math.hypot(kx, kz);
    knockNpc(n, kx / kl, kz / kl, push);
    return 'shove';
  }
  if (hostile && hurtNpc(n, speed * 3 * mass)) return 'dead';
  // Along the way the ride was going, a little aside, and up: harder the faster it came. (A limp body is not hit again.)
  const throwH = Math.min(24, 2 + speed * 0.8), lift = Math.min(13, 4 + speed * 0.4), b = n.body;
  b.vx = (ux + sx * 0.3) * throwH; b.vz = (uz + sz * 0.3) * throwH; b.vy = lift; b.grounded = false;
  n.rag = { angle: 0, spin: Math.min(16, 6 + speed * 0.4), heading: Math.atan2(ux, uz), lie: hostile ? RAG_LIE_HOSTILE : RAG_LIE, rest: false };
  n.facing = n.rag.heading;
  n.stagger = 0; n.reel = false; n.going = false; n.pose = 'limp';
  return 'thrown';
}

/** One step of a limp body: falls, bounces, slides and tips over flat, then lies there until it gets up. */
function tumble(n: Npc, r: Ragdoll, dt: number, index: BlockIndex, ground: GroundFn): void {
  const b = n.body;
  n.pose = 'limp';
  if (r.rest) {
    b.vx = b.vz = 0; b.vy -= 22 * dt;
    moveBody(b, dt, index, ground);
    r.lie -= dt;
    // Gets up: stood on its feet again, facing the way it was thrown, back to whatever it was doing.
    if (r.lie <= 0) { n.rag = null; n.pose = 'idle'; n.facing = r.heading; if (!n.busy) { n.tx = b.x; n.tz = b.z; n.wait = 0.5; } }
    return;
  }
  const fall = b.vy;
  b.vy -= 22 * dt;
  const res = moveBody(b, dt, index, ground);
  if (res.hitWall) { b.vx *= -0.3; b.vz *= -0.3; r.spin *= -0.5; }
  if (b.grounded) {
    // Lands: a bounce while it is coming down hard, then it slides on the ground and stops spinning.
    if (fall < -4) { b.vy = -fall * 0.32; b.grounded = false; r.spin *= 0.6; }
    const f = Math.exp(-5 * dt);
    b.vx *= f; b.vz *= f; r.spin *= Math.exp(-6 * dt);
  }
  r.angle += r.spin * dt;
  r.angle -= Math.round(r.angle / (Math.PI * 2)) * Math.PI * 2;
  if (b.grounded && Math.hypot(b.vx, b.vz) < 0.6) {
    // Settles flat on its front or its back, whichever it is nearer, and lies there.
    const flat = r.angle >= 0 ? Math.PI / 2 : -Math.PI / 2;
    r.spin = 0; b.vx *= 0.5; b.vz *= 0.5;
    r.angle += (flat - r.angle) * Math.min(1, 12 * dt);
    if (Math.abs(flat - r.angle) < 0.03) { r.angle = flat; r.rest = true; b.vx = b.vz = 0; }
  }
}

/** True if no solid block stands in the upright box of half-width r and height h with its feet at (x, y, z). Low steps do not count. */
function roomFor(index: BlockIndex, x: number, y: number, z: number, r: number, h: number): boolean {
  let free = true;
  index.query(x - r, x + r, z - r, z + r, (b) => {
    if (Math.abs(b.x - x) < b.w / 2 + r - 1e-3 && Math.abs(b.z - z) < b.d / 2 + r - 1e-3 && b.y + b.h / 2 > y + STEP_HEIGHT && b.y - b.h / 2 < y + h - 1e-3) free = false;
  });
  return free;
}

/**
 * Keeps a walking body out of the creatures: wherever it overlaps a live one (round footprints, and their heights overlap)
 * it is moved back along the line between their centres, and a creature that walks by itself and means no harm is shouldered
 * aside a little, so a crowd can be pushed through but nobody is walked through. Nothing is ever moved into a wall.
 * Returns true if the body was touching anyone.
 */
export function separate(body: Body, npcs: readonly Npc[], index: BlockIndex, give = 0.25): boolean {
  let touched = false;
  for (const n of npcs) {
    if (n.dead || n.lifted || n.rag) continue;
    const o = n.body, reach = body.r + o.r;
    let dx = body.x - o.x, dz = body.z - o.z;
    if (Math.abs(dx) >= reach || Math.abs(dz) >= reach) continue;
    if (body.y >= o.y + o.h || o.y >= body.y + body.h) continue;
    let d = Math.hypot(dx, dz);
    if (d >= reach) continue;
    // Dead centre on one another: step back the way the body came.
    if (d < 1e-4) { const v = Math.hypot(body.vx, body.vz); dx = v > 1e-3 ? -body.vx / v : 1; dz = v > 1e-3 ? -body.vz / v : 0; d = 1; }
    const over = reach - Math.hypot(body.x - o.x, body.z - o.z), ux = dx / d, uz = dz / d;
    touched = true;
    const hx = body.x + ux * over, hz = body.z + uz * over;
    if (roomFor(index, hx, body.y, hz, body.r, body.h)) { body.x = hx; body.z = hz; }
    if (!n.driven && !NPC_SPEC[n.kind].hostile) {
      const nx = o.x - ux * over * give, nz = o.z - uz * over * give;
      if (roomFor(index, nx, o.y, nz, o.r, o.h)) { o.x = nx; o.z = nz; }
    }
  }
  return touched;
}

// --- Animals -------------------------------------------------------------------
// Pets and wildlife are not Npcs (nobody shoots the ducks): whoever runs them keeps a position, a heading, a mode and a
// stride phase, and render/props.ts (buildAnimal, animateAnimal) draws them. What follows is the part of that with no
// drawing in it: what kinds there are, how big and fast they are, and the arithmetic of a leg.

export type AnimalKind = 'dog' | 'cat' | 'squirrel' | 'rabbit' | 'pigeon' | 'duck' | 'snorf' | 'wobbit';
/**
 * What an animal is doing. 'rest' lets the animator pick for itself (sit, look about, scratch, sniff, lie down, peck),
 * changing every few seconds; the others hold one behaviour. 'fly' and 'swim' only mean anything to birds.
 */
export type AnimalMode = 'rest' | 'stand' | 'walk' | 'run' | 'sit' | 'sniff' | 'scratch' | 'lie' | 'peck' | 'fly' | 'swim';

export interface AnimalSpec {
  /** Rough half-width and height, metres. */
  r: number; h: number;
  /** Speeds, metres a second. */
  walk: number; run: number;
  /** Ground covered by one full turn of the legs: [walking, running], metres. */
  stride: [number, number];
  /** How many looks buildAnimal has for it (breeds, plumage). */
  variants: number;
  /** Coats that suit it. */
  coats: number[];
  flies: boolean; swims: boolean;
}

export const ANIMAL_SPEC: Record<AnimalKind, AnimalSpec> = {
  dog: { r: 0.28, h: 0.55, walk: 1.7, run: 5.4, stride: [0.72, 1.6], variants: 4, coats: [0xb98a5a, 0x6e4b2e, 0xf1e3c4, 0x3d3a40, 0xc9a36b, 0x8d8d92], flies: false, swims: false },
  cat: { r: 0.2, h: 0.34, walk: 1.05, run: 6.2, stride: [0.5, 1.25], variants: 3, coats: [0x2c2b36, 0xe9a45c, 0xf3efe5, 0x8d8d92, 0xb9793f], flies: false, swims: false },
  squirrel: { r: 0.12, h: 0.22, walk: 1.2, run: 4.5, stride: [0.3, 0.55], variants: 2, coats: [0xb5651d, 0x8a8f99, 0x6e4b2e], flies: false, swims: false },
  rabbit: { r: 0.16, h: 0.3, walk: 1.0, run: 5.0, stride: [0.36, 0.8], variants: 2, coats: [0xb9a58a, 0xf3efe5, 0x8d8d92, 0x5b4a3f], flies: false, swims: false },
  pigeon: { r: 0.1, h: 0.26, walk: 0.5, run: 1.2, stride: [0.15, 0.2], variants: 2, coats: [0x8d96a3, 0x767e8c, 0xa7aeb8, 0xd9d6cf, 0x6b6470], flies: true, swims: false },
  duck: { r: 0.16, h: 0.38, walk: 0.6, run: 1.6, stride: [0.22, 0.3], variants: 3, coats: [0x9a8f84, 0xf4f0e6, 0x8a6a4a], flies: true, swims: true },
  snorf: { r: 0.3, h: 0.55, walk: 1.3, run: 4.0, stride: [0.7, 1.3], variants: 2, coats: [0x6fc7b4, 0xe58fb4, 0xb7a0e8, 0xf1cf5e], flies: false, swims: false },
  wobbit: { r: 0.2, h: 0.42, walk: 1.1, run: 3.5, stride: [0.4, 0.7], variants: 2, coats: [0xf08b4c, 0x9fd3ff, 0xb5e05c, 0xec80ae], flies: false, swims: false },
};
export const ANIMAL_KINDS = Object.keys(ANIMAL_SPEC) as AnimalKind[];

/** Radians of stride phase per metre travelled: add `distance * animalPhaseRate(kind, running)` to the phase each step. */
export function animalPhaseRate(kind: AnimalKind, running: boolean): number {
  return (Math.PI * 2) / ANIMAL_SPEC[kind].stride[running ? 1 : 0];
}

/** One way of moving the legs. Quadruped legs are numbered front left, front right, hind left, hind right. */
export interface GaitDef {
  /** Where in the cycle (0..1) each leg lands. */
  off: number[];
  /** Share of the cycle a foot is on the ground. */
  duty: number;
  /** How high a foot is carried, as a share of the leg's length. */
  lift: number;
  /** Rise and fall of the body, as a share of leg length, and how many times a cycle. */
  bob: number; beats: number;
  /** Rocking of the body, radians: nose up as the hind legs push, down as the front ones land. */
  pitch: number;
  /** Height of the leap between push and landing, as a share of leg length. */
  hop: number;
}

export const GAITS = {
  /** Four beats, one foot at a time: hind left, front left, hind right, front right. */
  walk: { off: [0.25, 0.75, 0, 0.5], duty: 0.64, lift: 0.2, bob: 0.02, beats: 2, pitch: 0, hop: 0 },
  /** Two beats, diagonal pairs together. */
  trot: { off: [0, 0.5, 0.5, 0], duty: 0.5, lift: 0.28, bob: 0.045, beats: 2, pitch: 0, hop: 0 },
  /** Hind legs one after the other, then the front ones, then nothing on the ground at all. */
  gallop: { off: [0.46, 0.56, 0, 0.1], duty: 0.3, lift: 0.42, bob: 0.06, beats: 1, pitch: 0.17, hop: 0.12 },
  /** Both hind legs kick, both front legs catch: rabbits and squirrels. */
  hop: { off: [0.5, 0.5, 0, 0], duty: 0.32, lift: 0.4, bob: 0, beats: 1, pitch: 0.22, hop: 0.55 },
  /** Two legs, one at a time. */
  strut: { off: [0, 0.5], duty: 0.6, lift: 0.3, bob: 0.03, beats: 2, pitch: 0, hop: 0 },
  /** Two legs, both at once. */
  bounce: { off: [0, 0], duty: 0.4, lift: 0.35, bob: 0, beats: 1, pitch: 0.1, hop: 0.7 },
} satisfies Record<string, GaitDef>;

const cyc01 = (x: number): number => x - Math.floor(x);
const ease01 = (x: number): number => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

export interface FootStep {
  /** Along the stride: +0.5 where the foot lands, -0.5 where it leaves the ground. */
  z: number;
  /** 0 on the ground, up to 1 at the top of the swing. */
  y: number;
  /** True while the foot carries weight. */
  down: boolean;
}

/** Where a foot is `p` of the way through its cycle (0 = landing): sliding back under the body, then lifted and swung through. */
export function footCycle(p: number, duty: number, out: FootStep): FootStep {
  const q = cyc01(p);
  if (q < duty) { out.z = 0.5 - q / duty; out.y = 0; out.down = true; }
  else { const u = (q - duty) / (1 - duty); out.z = -0.5 + ease01(u); out.y = Math.sin(Math.PI * u); out.down = false; }
  return out;
}

/** How far the body is off the ground through a leaping gait, 0..1: up as the hind legs leave, down onto the front ones. */
export function leapArc(p: number, duty: number): number {
  const u = cyc01(p - duty * 0.5) / 0.5;
  return u < 1 ? Math.sin(Math.PI * u) : 0;
}

export interface LimbAngles { hip: number; knee: number }

/**
 * Two-bone leg in the plane it swings in. The foot is `down` below and `ahead` in front of the hip; `a` and `b` are the
 * upper and lower bone. `bend` +1 puts the middle joint forward (a knee), -1 backward (a hock). Angles are rotations
 * about the sideways axis as the rigs use them: hip negative swings the leg forward, knee positive folds the lower bone
 * back. A foot out of reach gets a straight leg pointing at it, so nothing ever comes apart.
 */
export function limbAngles(a: number, b: number, down: number, ahead: number, bend: number, out: LimbAngles): LimbAngles {
  const d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, Math.hypot(down, ahead)));
  const inner = Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - d * d) / (2 * a * b))));
  const lead = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
  out.hip = -(Math.atan2(ahead, down) + bend * lead);
  out.knee = bend * (Math.PI - inner);
  return out;
}

const dice = (n: number): number => cyc01(Math.sin(n * 127.1 + 31.7) * 43758.5453);

/**
 * What a resting animal does with itself at time `t`: a new idea every seven seconds or so, different for each `seed`.
 * Never returns 'rest', 'walk', 'run', 'fly' or 'swim'.
 */
export function restMode(kind: AnimalKind, t: number, seed: number): AnimalMode {
  const span = 7, at = t + seed * 3.1, slot = Math.floor(at / span), u = at - slot * span, r = dice(slot * 13.7 + seed * 5.3);
  if (kind === 'pigeon' || kind === 'duck') return r < 0.55 ? 'peck' : r < 0.85 ? 'stand' : 'sit';
  if (kind === 'wobbit') return r < 0.5 ? 'stand' : r < 0.8 ? 'sit' : 'sniff';
  if (kind === 'squirrel' || kind === 'rabbit') return r < 0.5 ? 'sit' : r < 0.7 ? (u > 1.2 && u < 4.2 ? 'scratch' : 'sit') : r < 0.9 ? 'sniff' : 'stand';
  if (r < 0.4) return 'sit';
  if (r < 0.57) return u > 1.5 && u < 4.8 ? 'scratch' : 'sit';
  if (r < 0.78) return u > 0.8 && u < 5.5 ? 'sniff' : 'stand';
  if (r < 0.9) return 'stand';
  return 'lie';
}
