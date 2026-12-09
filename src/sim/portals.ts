import { t, placeName } from '../i18n';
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

// --- Destinations: where the gun can be told to open its far end ---------------------------------

/** A spot to arrive at; yaw is the heading you come out on (0 looks along +z). */
export interface Arrival { name: string; x: number; y: number; z: number; yaw?: number; blurb?: string; color?: number }

/** One entry on the destination wheel. */
export interface Destination {
  /** "pair" (two ends you place yourself), "home", "world:<name>" or "place:<name>". */
  id: string;
  kind: 'pair' | 'home' | 'world' | 'place';
  name: string;
  /** One line for the wheel. */
  blurb: string;
  color: number;
  /** Where the far end stands; null for the linked pair, whose far end is wherever you shot it. */
  at: { x: number; y: number; z: number; yaw: number } | null;
}

export const PAIR_ID = 'pair';
export const HOME_ID = 'home';
export const worldId = (name: string): string => `world:${name}`;
export const placeId = (name: string): string => `place:${name}`;

const DEST_COLORS = { pair: 0x8cff3a, home: 0x2fa69f, world: 0xec80ae, place: 0xf1cf5e } as const;

/**
 * The destination wheel in order: the linked pair, home, every other world, then the fast-travel places.
 * Places that share a name with an earlier entry are dropped, so a list built from data never shows doubles.
 */
export function listDestinations(home: Arrival, worlds: readonly Arrival[], places: readonly Arrival[]): Destination[] {
  const spot = (a: Arrival): Destination['at'] => ({ x: a.x, y: a.y, z: a.z, yaw: a.yaw ?? 0 });
  const out: Destination[] = [
    { id: PAIR_ID, kind: 'pair', get name() { return t('dest.pair.name'); }, get blurb() { return t('dest.pair.blurb'); }, color: DEST_COLORS.pair, at: null },
    { id: HOME_ID, kind: 'home', get name() { return home.name; }, get blurb() { return home.blurb ?? t('dest.home.fallback'); }, color: home.color ?? DEST_COLORS.home, at: spot(home) },
  ];
  // Names and blurbs are read from the arrival each time (it may give them as getters, in the player's language).
  for (const w of worlds) out.push({ id: worldId(w.name), kind: 'world', get name() { return placeName(w.name); }, get blurb() { return w.blurb ?? t('dest.world.fallback'); }, color: w.color ?? DEST_COLORS.world, at: spot(w) });
  for (const p of places) out.push({ id: placeId(p.name), kind: 'place', get name() { return placeName(p.name); }, get blurb() { return p.blurb ?? t('dest.place.fallback'); }, color: p.color ?? DEST_COLORS.place, at: spot(p) });
  return out.filter((d, i) => out.findIndex((o) => o.id === d.id) === i);
}

/** Position of `id` on the wheel. An id nobody knows (an old save, a place that was renamed) is the linked pair. */
export function destinationIndex(list: readonly Destination[], id: string): number {
  return Math.max(0, list.findIndex((d) => d.id === id));
}

export function findDestination(list: readonly Destination[], id: string): Destination {
  return list[destinationIndex(list, id)]!;
}

/** The entry `step` places round the wheel from `id`: what a tap of the destination key selects. */
export function nextDestination(list: readonly Destination[], id: string, step = 1): Destination {
  const n = list.length;
  return list[(((destinationIndex(list, id) + step) % n) + n) % n]!;
}

/** True when one shot of a gun set to `id` opens both ends: the door where you aim and the far end at the destination. */
export const opensBothEnds = (id: string): boolean => id !== PAIR_ID;

/**
 * Where `owner`'s far end stands at a destination. Two guns set to the same place would open in the same spot,
 * so the owners stand side by side across the arrival heading, `spread` metres apart.
 */
export function farEnd(d: Destination, owner: number, owners = 2, spread = 2.6): { x: number; y: number; z: number; yaw: number } | null {
  if (!d.at) return null;
  const side = owners > 1 ? (owner - (owners - 1) / 2) * spread : 0;
  return { x: d.at.x + Math.cos(d.at.yaw) * side, y: d.at.y, z: d.at.z - Math.sin(d.at.yaw) * side, yaw: d.at.yaw };
}

/** Remembers enough to remind a player, at the right moments, that the gun reaches other worlds. */
export interface HintState { firedPair: boolean; localTrips: number }

export function createHints(): HintState {
  return { firedPair: false, localTrips: 0 };
}

/** Call when the portal gun fires. True the first time it does so set to the linked pair. */
export function hintOnFire(h: HintState, destination: string): boolean {
  if (destination !== PAIR_ID || h.firedPair) return false;
  h.firedPair = true;
  return true;
}

/**
 * Call when a traveller comes out of a portal. `viaPair` says the trip was through a pair they placed end by end;
 * `from` and `to` name the world at each end ('' for the town). True on every second such trip in a row that
 * stayed in one world: the moment to say that other worlds exist.
 */
export function hintOnArrive(h: HintState, viaPair: boolean, from: string, to: string): boolean {
  if (!viaPair || from !== to) { h.localTrips = 0; return false; }
  if (++h.localTrips < 2) return false;
  h.localTrips = 0;
  return true;
}
