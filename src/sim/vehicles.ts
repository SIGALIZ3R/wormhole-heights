import { moveBody, type Body, type GroundFn } from './collide';
import type { BlockIndex } from '../world/blocks';

export type VehicleKind = 'car' | 'board' | 'glorp' | 'saucer';

export interface VehicleSpec {
  label: string;
  r: number; h: number;
  maxSpeed: number; accel: number;
  /** Steers like a car (throttle + wheel) instead of going where the stick points. */
  steers: boolean;
  jump: number;
  flies: boolean;
  seats: number;
  /** Height of the riders above the vehicle's feet. */
  seatY: number;
  camDist: number;
}

export const VEHICLES: Record<VehicleKind, VehicleSpec> = {
  car: { label: 'the Rustbucket', r: 1.1, h: 1.5, maxSpeed: 24, accel: 14, steers: true, jump: 0, flies: false, seats: 2, seatY: 0.75, camDist: 8.5 },
  board: { label: 'hoverboard', r: 0.45, h: 0.5, maxSpeed: 17, accel: 22, steers: false, jump: 9, flies: false, seats: 1, seatY: 0.42, camDist: 6 },
  glorp: { label: 'the glorp', r: 0.9, h: 1.5, maxSpeed: 13, accel: 16, steers: false, jump: 15, flies: false, seats: 2, seatY: 1.45, camDist: 7.5 },
  saucer: { label: 'the saucer', r: 1.9, h: 1.6, maxSpeed: 30, accel: 20, steers: false, jump: 0, flies: true, seats: 2, seatY: 0.75, camDist: 12 },
};

export interface Vehicle {
  kind: VehicleKind;
  body: Body;
  yaw: number;
  /** Signed speed along yaw, for steering vehicles. */
  speed: number;
  /** Player indices; the first one drives. */
  riders: number[];
  /** Distance travelled, for wheel spin and leg gallop. */
  phase: number;
  jumpHeld: boolean;
}

/** What the driver asks for. mx/mz are a world-space direction (camera-relative stick). */
export interface Drive {
  mx: number; mz: number;
  /** Stick as raw throttle/steer for steering vehicles. */
  throttle: number; steer: number;
  up: boolean; down: boolean; jump: boolean; boost: boolean;
}

export const SAUCER_CEILING = 140;

export function createVehicle(kind: VehicleKind, x: number, y: number, z: number, yaw = 0): Vehicle {
  const s = VEHICLES[kind];
  return { kind, body: { x, y, z, vx: 0, vy: 0, vz: 0, r: s.r, h: s.h, grounded: false }, yaw, speed: 0, riders: [], phase: 0, jumpHeld: false };
}

export function stepVehicle(v: Vehicle, drive: Drive | null, dt: number, index: BlockIndex, ground: GroundFn): void {
  const s = VEHICLES[v.kind];
  const b = v.body;
  const boost = drive?.boost ? 1.35 : 1;
  if (s.steers) {
    const want = (drive?.throttle ?? 0) * s.maxSpeed * boost * ((drive?.throttle ?? 0) < 0 ? 0.45 : 1);
    v.speed += (want - v.speed) * Math.min(1, (drive ? s.accel / s.maxSpeed : 1.2) * dt * 2.2);
    if (drive && Math.abs(v.speed) > 0.3) v.yaw -= drive.steer * 2.1 * dt * Math.sign(v.speed) * Math.min(1, Math.abs(v.speed) / 6);
    b.vx = Math.sin(v.yaw) * v.speed;
    b.vz = Math.cos(v.yaw) * v.speed;
  } else {
    const mx = drive?.mx ?? 0, mz = drive?.mz ?? 0;
    const k = Math.min(1, (s.accel / s.maxSpeed) * dt * (drive ? 2 : 1.2));
    b.vx += (mx * s.maxSpeed * boost - b.vx) * k;
    b.vz += (mz * s.maxSpeed * boost - b.vz) * k;
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > 1) {
      let diff = Math.atan2(b.vx, b.vz) - v.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      v.yaw += diff * Math.min(1, 8 * dt);
    }
    v.speed = sp;
  }

  if (s.flies) {
    // Driven: holds its height unless told to climb or sink. Empty: settles gently to the ground.
    const want = drive ? ((drive.up ? 1 : 0) - (drive.down ? 1 : 0)) * 13 : -4;
    b.vy += (want - b.vy) * Math.min(1, 5 * dt);
    if (b.y > SAUCER_CEILING && b.vy > 0) b.vy = 0;
  } else {
    const pressed = !!drive?.jump && !v.jumpHeld;
    if (pressed && b.grounded && s.jump > 0) { b.vy = s.jump; b.grounded = false; }
    b.vy -= 24 * dt;
    if (b.vy < -45) b.vy = -45;
  }
  v.jumpHeld = !!drive?.jump;

  const before = Math.hypot(b.vx, b.vz);
  const res = moveBody(b, dt, index, ground);
  if (res.hitWall && s.steers) v.speed *= 0.3 * Math.min(1, Math.hypot(b.vx, b.vz) / Math.max(1, before)) + 0.2;
  v.phase += Math.hypot(b.vx, b.vz) * dt;
}

/** Index of the nearest vehicle with a free seat within reach, or -1. */
export function nearestVehicle(list: Vehicle[], x: number, y: number, z: number, reach = 3.2): number {
  let best = -1, bestD = Infinity;
  list.forEach((v, i) => {
    if (v.riders.length >= VEHICLES[v.kind].seats) return;
    const d = Math.hypot(v.body.x - x, v.body.z - z) - v.body.r;
    if (d < reach && Math.abs(v.body.y - y) < 3 && d < bestD) { best = i; bestD = d; }
  });
  return best;
}
