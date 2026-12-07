import { moveBody, type Body, type GroundFn } from './collide';
import type { Rng } from '../core/rng';
import type { BlockIndex } from '../world/blocks';

export type NpcKind = 'human' | 'alien' | 'robot' | 'slug';

export interface Npc {
  kind: NpcKind;
  body: Body;
  facing: number;
  walkPhase: number;
  homeX: number; homeZ: number;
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
}

export const NPC_SPEC: Record<NpcKind, { r: number; h: number; speed: number; hostile: boolean; health: number; damage: number }> = {
  human: { r: 0.32, h: 1.6, speed: 1.9, hostile: false, health: 40, damage: 0 },
  alien: { r: 0.4, h: 1.2, speed: 2.4, hostile: false, health: 40, damage: 0 },
  robot: { r: 0.5, h: 1.7, speed: 4.4, hostile: true, health: 60, damage: 12 },
  slug: { r: 0.6, h: 0.8, speed: 3.0, hostile: true, health: 35, damage: 8 },
};

export function createNpc(kind: NpcKind, x: number, y: number, z: number, color: number): Npc {
  const s = NPC_SPEC[kind];
  return {
    kind, body: { x, y, z, vx: 0, vy: 0, vz: 0, r: s.r, h: s.h, grounded: false }, facing: 0, walkPhase: 0,
    homeX: x, homeZ: z, tx: x, tz: z, wait: 1, color, health: s.health, frozen: 0, gooed: 0, scale: 1, shrunk: 0, lifted: false, attackCooldown: 0, dead: false, respawn: 0,
  };
}

export interface Target { x: number; y: number; z: number }

/**
 * Advances one creature. Friendly ones wander around home; hostile ones chase the nearest target in sight.
 * Returns damage dealt to `targets[hit]` this step, if any.
 */
export function stepNpc(n: Npc, dt: number, index: BlockIndex, ground: GroundFn, rng: Rng, targets: Target[]): { hit: number; damage: number } | null {
  const spec = NPC_SPEC[n.kind];
  const b = n.body;
  if (n.dead) {
    n.respawn -= dt;
    if (n.respawn <= 0) {
      n.dead = false; n.health = spec.health; n.scale = 1; n.frozen = n.gooed = n.shrunk = 0;
      b.x = n.homeX; b.z = n.homeZ; b.y = ground(b.x, b.z) + 0.2; b.vx = b.vy = b.vz = 0;
    }
    return null;
  }
  n.frozen = Math.max(0, n.frozen - dt);
  n.gooed = Math.max(0, n.gooed - dt);
  n.attackCooldown = Math.max(0, n.attackCooldown - dt);
  if (n.shrunk > 0) { n.shrunk -= dt; if (n.shrunk <= 0) n.scale = 1; }
  b.r = spec.r * n.scale; b.h = spec.h * n.scale;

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
  if (n.frozen <= 0 && n.gooed <= 0) {
    let chase = -1, chaseD = 20;
    if (spec.hostile) {
      targets.forEach((t, i) => {
        const d = Math.hypot(t.x - b.x, t.z - b.z);
        if (d < chaseD && Math.abs(t.y - b.y) < 6) { chase = i; chaseD = d; }
      });
    }
    if (chase >= 0) {
      const t = targets[chase]!;
      const reach = b.r + 0.9;
      if (chaseD > reach) { mx = (t.x - b.x) / chaseD; mz = (t.z - b.z) / chaseD; } else if (n.attackCooldown <= 0 && Math.abs(t.y - b.y) < 1.6) {
        n.attackCooldown = 1.1;
        result = { hit: chase, damage: spec.damage * (n.scale < 1 ? 0.3 : 1) };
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
  const k = Math.min(1, 10 * dt);
  b.vx += (mx * speed - b.vx) * k;
  b.vz += (mz * speed - b.vz) * k;
  b.vy -= 22 * dt;
  const res = moveBody(b, dt, index, ground);
  if (res.hitWall && !spec.hostile) n.wait = Math.max(n.wait, 0.5), (n.tx = b.x), (n.tz = b.z);
  if (res.hitWall && spec.hostile && b.grounded) b.vy = 7; // hop over low stuff
  const sp = Math.hypot(b.vx, b.vz);
  if (sp > 0.3) {
    let diff = Math.atan2(b.vx, b.vz) - n.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    n.facing += diff * Math.min(1, 8 * dt);
  }
  n.walkPhase += sp * dt * 2.4;
  return result;
}

export function hurtNpc(n: Npc, amount: number): boolean {
  if (n.dead) return false;
  n.health -= amount;
  if (n.health <= 0) { n.dead = true; n.respawn = NPC_SPEC[n.kind].hostile ? 25 : 12; n.lifted = false; return true; }
  return false;
}
