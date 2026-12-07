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

/**
 * Places one end. A portal on a wall hovers just off it and, when the shot landed within reach of the floor
 * (`floorY` is the ground below the hit), drops to standing height so you can simply walk in.
 * One shot at the floor stands upright where it landed.
 */
export function place(pair: PortalPair, end: 'a' | 'b', x: number, y: number, z: number, nx: number, ny: number, nz: number, floorY?: number): Portal {
  const floor = Math.abs(ny) > 0.7;
  const wallY = floorY !== undefined && y - floorY < 5 ? floorY + PORTAL_RADIUS + 0.1 : Math.max(y, 0);
  const p: Portal = floor ? { x, y: y + (ny > 0 ? 1.35 : -1.35), z, nx: 0, ny: 0, nz: 0 } : { x: x + nx * 0.15, y: wallY, z: z + nz * 0.15, nx, ny: 0, nz };
  pair[end] = p;
  return p;
}

/** True when the body overlaps the portal's opening: a slab in front of a wall portal, a short cylinder for a free-standing one. */
export function touches(p: Portal, body: Body): boolean {
  if (body.y > p.y + PORTAL_RADIUS || body.y + body.h < p.y - PORTAL_RADIUS) return false;
  const dx = body.x - p.x, dz = body.z - p.z;
  if (p.nx === 0 && p.nz === 0) return Math.hypot(dx, dz) < 0.85 + body.r * 0.5;
  const out = dx * p.nx + dz * p.nz;
  const side = Math.abs(dx * p.nz - dz * p.nx);
  return out > -0.6 && out < body.r + 0.5 && side < PORTAL_RADIUS * 0.85;
}

/** The end the body is stepping into and the end it will leave from, once both exist. */
export function findEntry(pair: PortalPair, body: Body): { from: Portal; to: Portal } | null {
  if (!pair.a || !pair.b) return null;
  if (touches(pair.a, body)) return { from: pair.a, to: pair.b };
  if (touches(pair.b, body)) return { from: pair.b, to: pair.a };
  return null;
}

/** Puts the body just outside `to`, moving out of it with a small hop. Returns the heading it leaves on. */
export function exitPortal(to: Portal, body: Body, facing: number, speed = 0): { yaw: number } {
  const flat = to.nx === 0 && to.nz === 0;
  // Come out along the exit's normal; a free-standing exit keeps your heading.
  const ox = flat ? Math.sin(facing) : to.nx, oz = flat ? Math.cos(facing) : to.nz;
  const out = (flat ? 0.85 : 0.5) + body.r + 0.7;
  body.x = to.x + ox * out;
  body.z = to.z + oz * out;
  body.y = to.y - Math.min(body.h / 2, PORTAL_RADIUS);
  body.vx = ox * Math.max(speed, 3.5);
  body.vz = oz * Math.max(speed, 3.5);
  body.vy = 4.5;
  return { yaw: Math.atan2(ox, oz) };
}

/** If the body is inside an open end, moves it to the other end at once and returns the new heading. */
export function tryTeleport(pair: PortalPair, body: Body, facing: number): { yaw: number } | null {
  const e = findEntry(pair, body);
  return e ? exitPortal(e.to, body, facing, Math.hypot(body.vx, body.vz)) : null;
}
