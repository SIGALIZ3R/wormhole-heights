import { moveBody, type Body, type GroundFn, type MoveResult } from './collide';
import type { BlockIndex } from '../world/blocks';
import type { Climb } from './climb';

export type CharacterId = 'bram' | 'pip';

/** What a character wants to do this step, already in world space. */
export interface Intent {
  /** Desired horizontal direction, length 0..1. */
  mx: number; mz: number;
  jump: boolean;
  sprint: boolean;
}

/** Numbers item effects are allowed to bend. */
export interface Stats {
  speed: number;
  jump: number;
  gravity: number;
  scale: number;
  /** 0..1: how much the controls wander on their own. */
  wobble: number;
  /** Walks through breakable blocks. */
  smash: boolean;
  airJumps: number;
}

export const BASE_STATS: Record<CharacterId, Stats> = {
  // Bram covers ground on long legs; Pip is lighter on his feet and a touch quicker, and springs a little higher for his size.
  bram: { speed: 6.0, jump: 8.2, gravity: 22, scale: 1, wobble: 0, smash: false, airJumps: 1 },
  pip: { speed: 6.3, jump: 8.6, gravity: 22, scale: 1, wobble: 0, smash: false, airJumps: 1 },
};

/** Collision boxes: Bram is a tall thin professor, Pip a small kid (big head, so nearly as wide). */
export const BODY_SIZE: Record<CharacterId, { r: number; h: number }> = {
  bram: { r: 0.3, h: 1.95 },
  pip: { r: 0.27, h: 1.25 },
};

/**
 * Walk cycle length in metres (two steps): [standing start, gain per m/s walking, speed where the run begins,
 * extra gain per m/s above it, longest]. Bram strides, Pip scurries.
 */
const STRIDE: Record<CharacterId, [number, number, number, number, number]> = {
  bram: [0.8, 0.2, 3, 0.38, 4.2],
  pip: [0.4, 0.14, 2.5, 0.26, 2.6],
};

/** Ground covered by one full walk cycle at `speed`: steps lengthen as the pace picks up, and more once running. The animation plants feet by it. */
export function strideLength(id: CharacterId, speed: number): number {
  const [base, gain, runAt, runGain, max] = STRIDE[id];
  return Math.min(max, base + gain * speed + runGain * Math.max(0, speed - runAt));
}

export interface Player {
  id: CharacterId;
  body: Body;
  /** Facing angle around y, radians; 0 looks along +z. */
  facing: number;
  /** Advances by 2π per walk cycle (see strideLength): drives the leg swing. */
  walkPhase: number;
  airJumpsLeft: number;
  /** Seconds since last on the ground (coyote time). */
  airTime: number;
  jumpHeld: boolean;
  health: number;
  /** Seconds since the simulation started, for wobble. */
  clock: number;
  /** On a wall (sim/climb.ts), or null on foot. */
  climb: Climb | null;
  /** Seconds spent pushing into a climbable wall: the hands take hold at GRAB_AFTER. */
  climbPush: number;
}

export function createPlayer(id: CharacterId, x: number, y: number, z: number): Player {
  const size = BODY_SIZE[id];
  return {
    id,
    body: { x, y, z, vx: 0, vy: 0, vz: 0, r: size.r, h: size.h, grounded: false },
    facing: 0, walkPhase: 0, airJumpsLeft: 1, airTime: 0, jumpHeld: false, health: 100, clock: 0, climb: null, climbPush: 0,
  };
}

const SPRINT = 1.65;
const COYOTE = 0.12;

/** Advances one character by dt. Pure apart from mutating the player. */
export function stepPlayer(p: Player, intent: Intent, stats: Stats, dt: number, index: BlockIndex, ground: GroundFn): MoveResult {
  const b = p.body;
  p.clock += dt;
  const size = BODY_SIZE[p.id];
  b.r = size.r * Math.min(stats.scale, 2.2);
  b.h = size.h * stats.scale;

  let mx = intent.mx;
  let mz = intent.mz;
  if (stats.wobble > 0) {
    // A slow drifting push sideways, plus the stick itself rotating a little.
    const a = Math.sin(p.clock * 1.7) * 0.9 * stats.wobble;
    const c = Math.cos(a), s = Math.sin(a);
    const rx = mx * c - mz * s;
    mz = mx * s + mz * c;
    mx = rx;
  }
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }

  const target = stats.speed * (intent.sprint ? SPRINT : 1);
  const accel = b.grounded ? 14 : 5;
  const k = Math.min(1, accel * dt);
  b.vx += (mx * target - b.vx) * k;
  b.vz += (mz * target - b.vz) * k;

  if (b.grounded) { p.airTime = 0; p.airJumpsLeft = stats.airJumps; } else p.airTime += dt;

  const pressed = intent.jump && !p.jumpHeld;
  p.jumpHeld = intent.jump;
  if (pressed) {
    if (p.airTime <= COYOTE) {
      b.vy = stats.jump;
      b.grounded = false;
      p.airTime = COYOTE + 1;
    } else if (p.airJumpsLeft > 0) {
      b.vy = stats.jump * 0.9;
      p.airJumpsLeft--;
    }
  }
  // Letting go early gives a shorter hop.
  if (!intent.jump && b.vy > 3) b.vy -= 30 * dt;
  b.vy -= stats.gravity * dt;
  if (b.vy < -40) b.vy = -40;

  const res = moveBody(b, dt, index, ground);

  const speed = Math.hypot(b.vx, b.vz);
  if (len > 0.1) {
    const want = Math.atan2(mx, mz);
    let diff = want - p.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    p.facing += diff * Math.min(1, 12 * dt);
  }
  if (b.grounded) p.walkPhase += (speed * dt * Math.PI * 2) / strideLength(p.id, speed);
  return res;
}

/** The character you are not controlling tags along behind the one you are. */
export function followIntent(me: Player, leader: Player, blocked: boolean, heel?: { x: number; z: number }): Intent {
  // With a heel (a spot beside the leader, out of the camera's way) the follower walks to that spot and stops on it.
  const tx = heel ? heel.x : leader.body.x, tz = heel ? heel.z : leader.body.z;
  const dx = tx - me.body.x;
  const dz = tz - me.body.z;
  const dist = Math.hypot(dx, dz);
  const stop = heel ? 0.7 : 2.2;
  if (dist < stop) return { mx: 0, mz: 0, jump: false, sprint: false };
  const pace = Math.min(1, heel ? 0.35 + dist / 2.5 : (dist - 1.6) / 2);
  return {
    mx: (dx / dist) * pace, mz: (dz / dist) * pace,
    jump: blocked || leader.body.y - me.body.y > 0.8,
    sprint: dist > 7,
  };
}
