import type { Body } from './collide';

export interface Portal {
  x: number; y: number; z: number;
  /** Unit normal pointing out of the surface the portal sits on. */
  nx: number; ny: number; nz: number;
}

/** One gun's two ends. A body entering either end comes out of the other. */
export interface PortalPair { a: Portal | null; b: Portal | null }

export const PORTAL_RADIUS = 1.25;
/** Seconds a traveller is ignored by portals after a trip, so they do not bounce straight back. */
export const PORTAL_COOLDOWN = 0.9;

export function createPair(): PortalPair {
  return { a: null, b: null };
}

/** Places one end. A portal on a wall hovers just off it; one on the floor stands upright where it landed. */
export function place(pair: PortalPair, end: 'a' | 'b', x: number, y: number, z: number, nx: number, ny: number, nz: number): Portal {
  const floor = Math.abs(ny) > 0.7;
  const p: Portal = floor ? { x, y: y + (ny > 0 ? 1.3 : -1.3), z, nx: 0, ny: 0, nz: 0 } : { x: x + nx * 0.15, y: Math.max(y, 0), z: z + nz * 0.15, nx, ny: 0, nz };
  pair[end] = p;
  return p;
}

/** If the body is inside an open end, moves it to the other end and returns true. `centreY` is the body's mid height. */
export function tryTeleport(pair: PortalPair, body: Body, facing: number): { yaw: number } | null {
  if (!pair.a || !pair.b) return null;
  const cy = body.y + body.h / 2;
  for (const [from, to] of [[pair.a, pair.b], [pair.b, pair.a]] as const) {
    const d = Math.hypot(body.x - from.x, cy - from.y, body.z - from.z);
    if (d > PORTAL_RADIUS + body.r * 0.5) continue;
    const speed = Math.hypot(body.vx, body.vz);
    const flat = to.nx === 0 && to.nz === 0;
    // Come out along the exit's normal; a free-standing exit keeps your heading.
    const ox = flat ? Math.sin(facing) : to.nx, oz = flat ? Math.cos(facing) : to.nz;
    const out = PORTAL_RADIUS + body.r + 0.6;
    body.x = to.x + ox * out;
    body.z = to.z + oz * out;
    body.y = to.y - Math.min(body.h / 2, 1.2);
    body.vx = ox * Math.max(speed, 2);
    body.vz = oz * Math.max(speed, 2);
    return { yaw: Math.atan2(ox, oz) };
  }
  return null;
}
