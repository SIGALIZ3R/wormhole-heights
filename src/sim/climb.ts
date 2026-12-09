import type { Block, BlockIndex } from '../world/blocks';
import { STEP_HEIGHT, type Body, type GroundFn } from './collide';

/**
 * Climbing, a light take on free-running: a hero who keeps pushing into a wall too tall to step over grabs on and
 * climbs it, hand over hand, up, down and sideways, rests on it without sliding, jumps off backwards, lets go, and at
 * the top edge hauls up onto the roof or ledge (the mantle). Walls are the faces of solid blocks (they are all upright
 * and square to x or z); the caller says which blocks are not for climbing (glass, furniture, things that move).
 * A ceiling or an overhang above stops the climb; there is no hanging under one.
 */

/** Metres a second, up and down; sideways a little slower. */
export const CLIMB_SPEED = 2;
const SIDE_SPEED = 1.6;
/** Seconds of pushing into a wall before the hands take hold (so brushing past one does not). */
export const GRAB_AFTER = 0.2;
/** Seconds to haul up over the top edge. */
export const MANTLE_TIME = 0.55;
/** A wall must be at least this high above the feet to be climbed rather than stepped or hopped onto. */
export const CLIMB_ABOVE = STEP_HEIGHT;
/** Kick-off from the wall: away from it and upwards, m/s. */
export const JUMP_OFF = { out: 5.5, up: 6.5 };
/** How far in front of the body's side the hands feel for the wall. */
const REACH = 0.12;
/** The top of a wall can be reached this far above the head. */
const REACH_UP = 0.35;
/** Eaves and sills sticking out up to this far from the wall are climbed round (out onto their face); more is an overhang that stops the climb. */
export const LIP = 0.6;

export type Skip = (b: Block) => boolean;

export interface Climb {
  /** The wall's outward normal (unit, along x or z): the hero faces -n. */
  nx: number; nz: number;
  /** Advances with every metre climbed, for the hand-over-hand animation. */
  phase: number;
  /** -1 while on the wall; 0 to 1 through the haul over the top. */
  mantle: number;
  /** Where the mantle starts and ends (feet). */
  from: { x: number; y: number; z: number };
  to: { x: number; y: number; z: number };
}

/** What the hero asks of the wall this step: up is W/S (-1..1), side A/D (-1..1, right positive). */
export interface ClimbInput { up: number; side: number; jump: boolean; drop: boolean }

export type ClimbResult = 'climbing' | 'mantling' | 'mantled' | 'jumped' | 'dropped' | 'off';

/** The block (not skipped) that contains a point, if any. */
function solidAt(index: BlockIndex, x: number, y: number, z: number, skip?: Skip): Block | null {
  let hit: Block | null = null;
  index.query(x, x, z, z, (b) => {
    if (hit || (skip && skip(b))) return;
    if (Math.abs(x - b.x) < b.w / 2 && Math.abs(z - b.z) < b.d / 2 && Math.abs(y - b.y) < b.h / 2) hit = b;
  });
  return hit;
}

/** Every solid block that overlaps an upright box (feet at x, y, z; half-width r; height h). */
function inTheWay(index: BlockIndex, x: number, y: number, z: number, r: number, h: number): Block[] {
  const out: Block[] = [];
  index.query(x - r, x + r, z - r, z + r, (b) => {
    if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r && b.y - b.h / 2 < y + h && b.y + b.h / 2 > y) out.push(b);
  });
  return out;
}
const roomFor = (index: BlockIndex, x: number, y: number, z: number, r: number, h: number): boolean => inTheWay(index, x, y, z, r, h).length === 0;

/**
 * The wall in front of a body facing -n, felt for at height y. On a wall the hands feel on past REACH, up to LIP
 * further in: held on to a bin or a sill standing in front of it, the wall itself is still there to climb along.
 */
function wallAt(index: BlockIndex, b: Body, nx: number, nz: number, y: number, skip?: Skip, deep = true): Block | null {
  for (const d of deep ? [REACH, REACH + LIP / 2, REACH + LIP] : [REACH]) {
    const hit = solidAt(index, b.x - nx * (b.r + d), y, b.z - nz * (b.r + d), skip);
    if (hit) return hit;
  }
  return null;
}
/** How far in front of the body's side a wall block's face is. */
const faceGap = (b: Body, nx: number, nz: number, blk: Block): number =>
  nx ? (b.x - nx * b.r - (blk.x + nx * blk.w / 2)) * nx : (b.z - nz * b.r - (blk.z + nz * blk.d / 2)) * nz;

/** The top of a wall: the block at (x, y, z) and whatever is stacked straight on it. */
function wallTop(index: BlockIndex, x: number, z: number, blk: Block, skip?: Skip): number {
  let top = blk.y + blk.h / 2;
  for (let i = 0; i < 64; i++) {
    const on = solidAt(index, x, top + 0.02, z, skip);
    if (!on) break;
    top = on.y + on.h / 2;
  }
  return top;
}

/**
 * Whether a hero pushing along (mx, mz) is up against a wall to climb: the face square to whichever axis the push is
 * mostly along, with something solid in front at knee height and its top above a step. Returns the new hold, or null.
 * It does not move the body: to take hold, call grab().
 */
export function findGrab(b: Body, mx: number, mz: number, index: BlockIndex, skip?: Skip): Climb | null {
  const len = Math.hypot(mx, mz);
  if (len < 0.5) return null;
  const axes: [number, number][] = Math.abs(mx) >= Math.abs(mz) ? [[Math.sign(mx), 0], [0, Math.sign(mz)]] : [[0, Math.sign(mz)], [Math.sign(mx), 0]];
  for (const [dx, dz] of axes) {
    if ((dx * mx + dz * mz) / len < 0.6) continue; // not pushing into this face
    const nx = dx ? -dx : 0, nz = dz ? -dz : 0;
    for (const y of [b.y + CLIMB_ABOVE + 0.05, b.y + b.h * 0.6]) {
      const blk = wallAt(index, b, nx, nz, y, skip, false);
      if (!blk) continue;
      const top = wallTop(index, b.x - nx * (b.r + REACH), b.z - nz * (b.r + REACH), blk, skip);
      if (top <= b.y + CLIMB_ABOVE) continue;
      // Where the body goes when the hands take hold: flat against the face (it may be up to REACH short of it), but
      // not into anything else (a sill or a frame standing proud of the face keeps it off). Nothing moves yet.
      let sx = nx ? blk.x + nx * (blk.w / 2 + b.r) : b.x, sz = nx ? b.z : blk.z + nz * (blk.d / 2 + b.r);
      if (!roomFor(index, sx, b.y, sz, b.r - 0.02, b.h)) { sx = b.x; sz = b.z; }
      return { nx, nz, phase: 0, mantle: -1, from: { x: sx, y: b.y, z: sz }, to: { x: sx, y: b.y, z: sz } };
    }
  }
  return null;
}

/** Takes hold: the body goes flat against the wall (where findGrab worked out) and stops. */
export function grab(b: Body, c: Climb): void {
  b.x = c.from.x; b.z = c.from.z; b.vx = b.vy = b.vz = 0;
}

/** Facing angle (as Player.facing) of a hero on this wall. */
export const climbFacing = (c: Climb): number => Math.atan2(-c.nx, -c.nz);

/**
 * One step on the wall. Moves the body directly (no gravity while holding on) and says what happened: still climbing,
 * hauling over the top, up and standing on top, jumped off, let go, or off the wall (it ran out under the hands).
 * The body's velocity is left as it should carry on from there.
 */
export function stepClimb(b: Body, c: Climb, inp: ClimbInput, dt: number, index: BlockIndex, ground: GroundFn, skip?: Skip): ClimbResult {
  b.grounded = false;
  if (c.mantle >= 0) {
    c.mantle = Math.min(1, c.mantle + dt / MANTLE_TIME);
    // Up first (the arms push the body above the edge), then forward over it onto the top.
    const up = Math.min(1, c.mantle / 0.6), over = Math.max(0, (c.mantle - 0.6) / 0.4), e = up * (2 - up), o = over * over * (3 - 2 * over);
    b.y = c.from.y + (c.to.y + 0.02 - c.from.y) * e;
    b.x = c.from.x + (c.to.x - c.from.x) * o;
    b.z = c.from.z + (c.to.z - c.from.z) * o;
    b.vx = b.vy = b.vz = 0;
    if (c.mantle < 1) return 'mantling';
    b.y = c.to.y; b.grounded = true;
    return 'mantled';
  }
  if (inp.jump) {
    b.vx = c.nx * JUMP_OFF.out; b.vz = c.nz * JUMP_OFF.out; b.vy = JUMP_OFF.up;
    return 'jumped';
  }
  if (inp.drop) {
    b.vx = c.nx * 0.8; b.vz = c.nz * 0.8; b.vy = 0;
    return 'dropped';
  }
  b.vx = b.vy = b.vz = 0;
  const r = b.r - 0.02;

  // Sideways along the face, as long as there is still wall in front there and room for the body.
  const side = Math.max(-1, Math.min(1, inp.side));
  if (Math.abs(side) > 0.1) {
    const rx = c.nz, rz = -c.nx, s = side * SIDE_SPEED * dt, x = b.x + rx * s, z = b.z + rz * s;
    const probe = { ...b, x, z };
    if (roomFor(index, x, b.y, z, r, b.h) && (wallAt(index, probe, c.nx, c.nz, b.y + b.h * 0.5, skip) || wallAt(index, probe, c.nx, c.nz, b.y + b.h * 0.9, skip))) {
      b.x = x; b.z = z; c.phase += Math.abs(s);
    }
  }

  // Up or down.
  const up = Math.max(-1, Math.min(1, inp.up));
  if (up < -0.1) {
    let y = b.y + up * CLIMB_SPEED * dt;
    const floor = ground(b.x, b.z);
    if (!roomFor(index, b.x, y, b.z, r, b.h) || y <= floor) {
      // Feet on the ground (or on whatever is under them): standing again.
      if (y <= floor) { b.y = floor; b.grounded = true; }
      return 'off';
    }
    b.y = y; c.phase += Math.abs(up) * CLIMB_SPEED * dt;
  } else if (up > 0.1) {
    // The hands feel at the top of the reach and just over the head (round an eave, that is all there is in front).
    const hands = wallAt(index, b, c.nx, c.nz, b.y + b.h * 0.92, skip) ?? wallAt(index, b, c.nx, c.nz, b.y + b.h + 0.1, skip);
    if (hands) {
      const y = b.y + up * CLIMB_SPEED * dt, over = inTheWay(index, b.x, y, b.z, r, b.h);
      if (!over.length) { b.y = y; c.phase += Math.abs(up) * CLIMB_SPEED * dt; } else {
        // Something above the head. An eave or a sill that sticks out only a little is climbed round, out onto its
        // own face; a ceiling or a real overhang stops the climb there.
        let out = 0;
        for (const o of over) out = Math.max(out, c.nx ? (o.x + c.nx * (o.w / 2 + b.r) - b.x) * c.nx : (o.z + c.nz * (o.d / 2 + b.r) - b.z) * c.nz);
        const x = b.x + c.nx * out, z = b.z + c.nz * out;
        if (out > 0 && out <= LIP && !over.some((o) => skip?.(o)) && roomFor(index, x, b.y, z, r, b.h) && roomFor(index, x, y, z, r, b.h)) {
          b.x = x; b.z = z; b.y = y; c.phase += Math.abs(up) * CLIMB_SPEED * dt;
        }
      }
    } else {
      // The hands are over the top: haul up onto it, if it can be stood on with room overhead.
      const low = wallAt(index, b, c.nx, c.nz, b.y + b.h * 0.5, skip) ?? wallAt(index, b, c.nx, c.nz, b.y + 0.15, skip);
      if (low) {
        const gap = Math.max(0, faceGap(b, c.nx, c.nz, low)), fx = b.x - c.nx * (b.r + gap + 0.05), fz = b.z - c.nz * (b.r + gap + 0.05);
        const top = wallTop(index, fx, fz, low, skip);
        const tx = b.x - c.nx * (2 * b.r + gap + 0.1), tz = b.z - c.nz * (2 * b.r + gap + 0.1);
        if (top <= b.y + b.h + REACH_UP && roomFor(index, tx, top + 0.01, tz, r, b.h) && roomFor(index, b.x, top + 0.01, b.z, r, b.h)) {
          c.mantle = 0;
          c.from = { x: b.x, y: b.y, z: b.z };
          c.to = { x: tx, y: top, z: tz };
          return 'mantling';
        }
      }
      // A ledge with no room on it (a window sill) and more wall above (the lintel): keep going, past the opening.
      const y = b.y + up * CLIMB_SPEED * dt;
      if (low && [0.5, 1, 1.5].some((k) => wallAt(index, b, c.nx, c.nz, b.y + b.h + k, skip)) && roomFor(index, b.x, y, b.z, r, b.h)) {
        b.y = y; c.phase += Math.abs(up) * CLIMB_SPEED * dt;
      }
    }
  }

  // Nothing left under the hands or the feet (it moved away, or was smashed): off the wall.
  if (!wallAt(index, b, c.nx, c.nz, b.y + b.h + 0.1, skip) && !wallAt(index, b, c.nx, c.nz, b.y + b.h * 0.92, skip) && !wallAt(index, b, c.nx, c.nz, b.y + b.h * 0.5, skip) && !wallAt(index, b, c.nx, c.nz, b.y + 0.15, skip)) return 'off';
  return 'climbing';
}
