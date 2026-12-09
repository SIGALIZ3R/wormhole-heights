import type { Rng } from '../core/rng';
import type { AnimalMode } from './npc';

/**
 * The cats of Cat World (world/dimensions.ts) that roam on their own: three sizes of the town cat (ANIMAL_SPEC.cat) scaled
 * up. Big ones are huge (a hero walks between their legs) and stand in the world as solid blocks (systems/cats.ts);
 * medium and small ones are only seen. None of them can be ridden: the small rideable cats are rides ('kitty' in
 * sim/vehicles.ts). No drawing in here.
 */
export type CatSize = 'big' | 'medium' | 'small';

/** How many times the town cat each size is, how fast it walks and runs (m/s), and how near a hero has to come to be looked at. */
export const CAT_SIZE: Record<CatSize, { scale: number; walk: number; run: number; notice: number }> = {
  big: { scale: 18, walk: 2.2, run: 0, notice: 9 },
  medium: { scale: 7, walk: 1.6, run: 5, notice: 5 },
  small: { scale: 2.6, walk: 1.1, run: 4, notice: 3 },
};
/** Bounded for the frame rate: how many of each roam, at full quality and in lite. */
export const CAT_COUNT: Record<CatSize, [number, number]> = { big: [3, 2], medium: [6, 3], small: [4, 2] };

export interface Cat {
  size: CatSize;
  x: number; z: number; yaw: number;
  /** What it is doing: walking somewhere, sitting, grooming ('scratch'), napping ('lie'), standing about. */
  mode: AnimalMode;
  /** Seconds left in the mode. */
  t: number;
  tx: number; tz: number;
  /** Stride phase for the leg animation, and how fast it is going now. */
  phase: number; speed: number;
  /** Seconds left looking round at a hero who walked into it. */
  look: number;
}

export function createCat(size: CatSize, x: number, z: number, yaw = 0): Cat {
  return { size, x, z, yaw, mode: 'stand', t: 1, tx: x, tz: z, phase: 0, speed: 0, look: 0 };
}

/** The ground a cat roams: a circle round the middle of its world. `free` says whether a cat of radius r can stand at (x, z). */
export interface Range { x: number; z: number; r: number; free(x: number, z: number, r: number): boolean }

/** Radius of the round footprint a cat of this size stands in, metres. */
export const catRadius = (size: CatSize): number => 0.2 * CAT_SIZE[size].scale;

const turnTo = (c: Cat, yaw: number, rate: number, dt: number): void => {
  let d = yaw - c.yaw;
  d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
  c.yaw += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
};

/**
 * One step of a roaming cat: wander to a spot, then sit, groom, nap or stand a while, and again. A hero that comes within
 * `notice` makes it stop and turn (its whole self, slowly for a big one) to look; nothing ever attacks or runs off.
 * `heroes` are feet positions.
 */
export function stepCat(c: Cat, dt: number, rng: Rng, range: Range, heroes: readonly { x: number; z: number }[]): void {
  const sz = CAT_SIZE[c.size], r = catRadius(c.size);
  let near: { x: number; z: number } | null = null, nd = sz.notice;
  for (const h of heroes) { const d = Math.hypot(h.x - c.x, h.z - c.z) - r; if (d < nd) { nd = d; near = h; } }
  if (near && c.mode !== 'lie') {
    if (c.look <= 0 && c.mode === 'walk') { c.mode = 'stand'; c.t = 2; }
    c.look = 2.5;
    // Big cats turn slowly, as big things do.
    turnTo(c, Math.atan2(near.x - c.x, near.z - c.z), c.size === 'big' ? 0.6 : 2, dt);
  } else c.look = Math.max(0, c.look - dt);

  if (c.mode === 'walk' || c.mode === 'run') {
    const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz), want = c.mode === 'run' ? sz.run : sz.walk;
    if (d < r * 0.5 + 0.3 || c.t <= 0) { settle(c, rng); return; }
    c.speed += (want - c.speed) * Math.min(1, 3 * dt);
    turnTo(c, Math.atan2(dx, dz), c.size === 'big' ? 0.8 : 3, dt);
    const nx = c.x + Math.sin(c.yaw) * c.speed * dt, nz = c.z + Math.cos(c.yaw) * c.speed * dt;
    if (range.free(nx, nz, r)) { c.x = nx; c.z = nz; c.phase += (c.speed * dt) / sz.scale; } else { c.speed = 0; settle(c, rng); return; }
    c.t -= dt;
    return;
  }
  c.speed = Math.max(0, c.speed - 4 * dt);
  c.t -= dt;
  if (c.t > 0 || c.look > 0) return;
  // Off somewhere new: a spot in range, nearer the middle the further out it already is.
  for (let k = 0; k < 6; k++) {
    const a = rng.range(0, Math.PI * 2), d = rng.range(6, 26) * (c.size === 'big' ? 1.4 : 1);
    const tx = c.x + Math.sin(a) * d, tz = c.z + Math.cos(a) * d;
    if (Math.hypot(tx - range.x, tz - range.z) > range.r - r || !range.free(tx, tz, r)) continue;
    c.tx = tx; c.tz = tz; c.mode = sz.run > 0 && rng.next() < 0.15 ? 'run' : 'walk'; c.t = 30;
    return;
  }
  c.t = 1;
}

/** Comes to a stop and picks something to do there: sit, groom, nap or stand, for a while. */
function settle(c: Cat, rng: Rng): void {
  const roll = rng.next();
  c.mode = roll < 0.3 ? 'sit' : roll < 0.5 ? 'scratch' : roll < 0.75 ? 'lie' : 'stand';
  c.t = c.mode === 'lie' ? rng.range(8, 16) : rng.range(3, 8);
}
