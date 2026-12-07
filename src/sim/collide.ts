import type { Block, BlockIndex } from '../world/blocks';

/** A moving upright body: feet at (x, y, z), square footprint of half-width r, height h. */
export interface Body {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  r: number; h: number;
  grounded: boolean;
}

export type GroundFn = (x: number, z: number) => number;

/** Ledges up to this high are walked up without jumping. */
export const STEP_HEIGHT = 0.45;
const EPS = 1e-4;

export interface MoveResult {
  /** A wall stopped horizontal motion this step. */
  hitWall: boolean;
  /** Blocks touched sideways (for smashing). */
  touched: Block[];
}

/** Moves the body by its velocity for dt, sliding along blocks, stepping up low ledges, landing on tops. */
export function moveBody(b: Body, dt: number, index: BlockIndex, ground: GroundFn): MoveResult {
  const res: MoveResult = { hitWall: false, touched: [] };
  const pad = b.r + Math.abs(b.vx * dt) + Math.abs(b.vz * dt) + 0.1;
  const near: Block[] = [];
  index.query(b.x - pad, b.x + pad, b.z - pad, b.z + pad, (blk) => near.push(blk));

  const blocksSideways = (blk: Block): boolean => {
    const top = blk.y + blk.h / 2;
    const bottom = blk.y - blk.h / 2;
    if (top <= b.y + STEP_HEIGHT) return false; // low enough to step onto
    return bottom < b.y + b.h - EPS;
  };

  // X
  let nx = b.x + b.vx * dt;
  for (const blk of near) {
    if (!blocksSideways(blk)) continue;
    if (Math.abs(b.z - blk.z) >= blk.d / 2 + b.r - EPS) continue;
    const lim = blk.w / 2 + b.r;
    if (Math.abs(nx - blk.x) < lim && Math.abs(b.x - blk.x) >= lim - EPS) {
      nx = blk.x + (b.x < blk.x ? -lim : lim);
      res.hitWall = true;
      res.touched.push(blk);
      b.vx = 0;
    }
  }
  b.x = nx;

  // Z
  let nz = b.z + b.vz * dt;
  for (const blk of near) {
    if (!blocksSideways(blk)) continue;
    if (Math.abs(b.x - blk.x) >= blk.w / 2 + b.r - EPS) continue;
    const lim = blk.d / 2 + b.r;
    if (Math.abs(nz - blk.z) < lim && Math.abs(b.z - blk.z) >= lim - EPS) {
      nz = blk.z + (b.z < blk.z ? -lim : lim);
      res.hitWall = true;
      res.touched.push(blk);
      b.vz = 0;
    }
  }
  b.z = nz;

  // Y
  let floor = ground(b.x, b.z);
  let ceiling = Infinity;
  const reach = b.grounded ? STEP_HEIGHT : 0.05;
  for (const blk of near) {
    if (Math.abs(b.x - blk.x) >= blk.w / 2 + b.r - EPS) continue;
    if (Math.abs(b.z - blk.z) >= blk.d / 2 + b.r - EPS) continue;
    const top = blk.y + blk.h / 2;
    const bottom = blk.y - blk.h / 2;
    if (top <= b.y + reach + EPS) {
      if (top > floor) floor = top;
    } else if (bottom >= b.y + b.h - 0.3 && bottom < ceiling) {
      ceiling = bottom;
    }
  }
  let ny = b.y + b.vy * dt;
  const wasGrounded = b.grounded;
  b.grounded = false;
  if (ny <= floor + EPS || (wasGrounded && b.vy <= 0 && ny - floor < STEP_HEIGHT)) {
    // Landing, or walking down a small step/slope: stay glued to the floor.
    ny = floor;
    if (b.vy < 0) b.vy = 0;
    b.grounded = true;
  }
  if (ny + b.h > ceiling) {
    ny = Math.max(floor, ceiling - b.h);
    if (b.vy > 0) b.vy = 0;
  }
  b.y = ny;
  return res;
}

export interface RayHit { dist: number; block: Block | null; nx: number; ny: number; nz: number }

/** Nearest hit of a ray against solid blocks and the ground, or null within maxDist. */
export function raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number, index: BlockIndex, ground?: GroundFn, skip?: (b: Block) => boolean): RayHit | null {
  let best: RayHit | null = null;
  const ex = ox + dx * maxDist;
  const ez = oz + dz * maxDist;
  index.query(Math.min(ox, ex) - 0.1, Math.max(ox, ex) + 0.1, Math.min(oz, ez) - 0.1, Math.max(oz, ez) + 0.1, (blk) => {
    if (skip?.(blk)) return;
    let tmin = 0;
    let tmax = best ? best.dist : maxDist;
    let axis = -1;
    let sign = 0;
    const o = [ox, oy, oz];
    const d = [dx, dy, dz];
    const c = [blk.x, blk.y, blk.z];
    const half = [blk.w / 2, blk.h / 2, blk.d / 2];
    for (let i = 0; i < 3; i++) {
      const lo = c[i]! - half[i]!;
      const hi = c[i]! + half[i]!;
      if (Math.abs(d[i]!) < 1e-9) {
        if (o[i]! < lo || o[i]! > hi) return;
        continue;
      }
      let t1 = (lo - o[i]!) / d[i]!;
      let t2 = (hi - o[i]!) / d[i]!;
      let s = -1;
      if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
      if (t1 > tmin) { tmin = t1; axis = i; sign = s; }
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return;
    }
    if (axis < 0) return; // started inside
    best = { dist: tmin, block: blk, nx: axis === 0 ? sign : 0, ny: axis === 1 ? sign : 0, nz: axis === 2 ? sign : 0 };
  });
  if (ground && dy < 0) {
    // March the ground: cheap and good enough for gentle hills.
    const limit = best ? (best as RayHit).dist : maxDist;
    const stepLen = 0.5;
    for (let t = 0; t <= limit; t += stepLen) {
      const y = oy + dy * t;
      if (y <= ground(ox + dx * t, oz + dz * t)) {
        best = { dist: Math.max(0, t - stepLen / 2), block: null, nx: 0, ny: 1, nz: 0 };
        break;
      }
    }
  }
  return best;
}
