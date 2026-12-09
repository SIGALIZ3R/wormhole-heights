import type { Spot } from '../world/kit';
import { haltNpc, steerNpc, type Npc, type NpcPose } from './npc';

/**
 * The street entertainers on the city square (src/world/city.ts marks their spots "Entertainer: <act>"). Plain logic:
 * when each act is on, where its performers stand, and what brings them back there after a knock. systems/acts.ts puts
 * them in the world and builds their props.
 */

export type ActKind = 'band' | 'juggler' | 'drummer' | 'dancer' | 'statue' | 'mime' | 'fiddler' | 'caricaturist';

/** The act a spot's name marks, or null for a spot that is not an entertainer's. */
export function actKind(name: string | undefined): ActKind | null {
  const m = /^Entertainer: (.+)$/.exec(name ?? '');
  if (!m) return null;
  const k = m[1]!.toLowerCase();
  if (k === 'living statue') return 'statue';
  return (['band', 'juggler', 'drummer', 'dancer', 'mime', 'fiddler', 'caricaturist'] as const).find((a) => a === k) ?? null;
}

/** Busking hours, as fractions of the day (0.25 sunrise, 0.5 noon): from mid-morning until late in the evening. */
export const BUSK_FROM = 0.3, BUSK_TO = 0.92;
/** The band plays on while the square's lights are up, until a little after midnight. */
export const BAND_TO = 0.04;

/** Whether `kind` is performing at time of day `t` (0..1). */
export function onDuty(kind: ActKind, t: number): boolean {
  const d = ((t % 1) + 1) % 1;
  if (kind === 'band') return d >= BUSK_FROM || d < BAND_TO;
  return d >= BUSK_FROM && d < BUSK_TO;
}

/** What each performer does with their body, by act; the band's three are a guitar, the drums and a singer. */
export const ACT_POSES: Record<ActKind, readonly NpcPose[]> = {
  band: ['strum', 'drum', 'sing'], juggler: ['juggle'], drummer: ['drum'], dancer: ['dance'], statue: ['statue'], mime: ['mime'], fiddler: ['fiddle'], caricaturist: ['sketch'],
};

/** Where the band's players stand on the stage, across (along its front) and back from the spot. */
const BAND_PLACES: readonly [across: number, back: number][] = [[-2.6, 0], [0, 1.6], [2.4, 0.2]];

export interface Place { x: number; z: number; y: number; yaw: number }

/** The places one act's performers stand: one, or the band's three. */
export function actPlaces(kind: ActKind, s: Spot): Place[] {
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), y = s.y ?? 0;
  if (kind !== 'band') return [{ x: s.x, z: s.z, y, yaw: s.yaw }];
  // Across is to the performer's right as they face the crowd.
  return BAND_PLACES.map(([a, b]) => ({ x: s.x - fz * a - fx * b, z: s.z + fx * a - fz * b, y, yaw: s.yaw }));
}

/**
 * Where a performer sits on their packed case out of hours: a step and a half behind where they play, or, where
 * something stands there (the stage, a planter), the first of beside, the other side and in front that `clear` allows.
 */
export function restPlace(p: Place, clear: (x: number, z: number) => boolean = () => true): Place {
  for (const turn of [Math.PI, Math.PI / 2, -Math.PI / 2, 0]) {
    const x = p.x + Math.sin(p.yaw + turn) * 1.5, z = p.z + Math.cos(p.yaw + turn) * 1.5;
    if (clear(x, z)) return { x, z, y: p.y, yaw: p.yaw };
  }
  return { ...p };
}

/**
 * Places for a small audience in front of an act, named "Audience: <act>", each facing the performer: the town's
 * passers-by take them as a 'stand' errand (sim/life.ts) while the act is on.
 */
export function audienceSpots(kind: ActKind, s: Spot): Spot[] {
  const out: Spot[] = [], name = `Audience: ${kind}`;
  if (kind === 'band') {
    // In front of the stage, either side of its steps.
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    for (const a of [-4.2, -2.4, 2.4, 4.2]) {
      const x = s.x + fx * 6.4 - fz * a, z = s.z + fz * 6.4 + fx * a;
      out.push({ x, z, yaw: Math.atan2(s.x - x, s.z - z), name });
    }
    return out;
  }
  for (const turn of [-0.7, 0, 0.7]) {
    const x = s.x + Math.sin(s.yaw + turn) * 3.4, z = s.z + Math.cos(s.yaw + turn) * 3.4;
    out.push({ x, z, yaw: Math.atan2(s.x - x, s.z - z), name });
  }
  return out;
}

/** The act an "Audience: <act>" spot belongs to. */
export function audienceOf(name: string | undefined): ActKind | null {
  const m = /^Audience: (\w+)$/.exec(name ?? '');
  return m ? (m[1] as ActKind) : null;
}

export type PerformerState = 'act' | 'walk' | 'packed' | 'down';

export interface Performer {
  kind: ActKind;
  /** Which of the act's players (the band has three). */
  part: number;
  npc: Npc;
  at: Place;
  /** Where it sits out of hours (restPlace). */
  rest: Place;
  state: PerformerState;
  /** Walking back: the nearest it has got so far, and seconds since it last got nearer. */
  best: number; stuck: number;
}

/** Hands a townsperson over to an act: it keeps to its place from now on, and comes back there if killed. */
export function makePerformer(kind: ActKind, part: number, npc: Npc, at: Place, rest: Place = restPlace(at)): Performer {
  npc.busy = true; npc.going = false; npc.homeX = at.x; npc.homeZ = at.z; npc.facing = at.yaw;
  return { kind, part, npc, at, rest, state: 'walk', best: Infinity, stuck: 0 };
}

/** Up again this far from its place (or at the wrong height: off the stage, or respawned inside it), a performer is put back on it. */
export const SNAP_FAR = 3;
/** Walking back without getting any nearer for this long (a planter, the canal, the stage front in the way), likewise. */
export const STUCK_SECONDS = 4;

/**
 * One step of a performer: thrown, shot or beamed up, it is left alone; on its feet it walks back to its place (to its
 * case, out of hours), and there it faces the crowd and does its act, or sits. One that gets up far away or at the
 * wrong height, or makes no headway for a few seconds, is simply put back: the act goes on.
 */
export function tendPerformer(p: Performer, dayTime: number, dt = 1 / 60): PerformerState {
  const n = p.npc, b = n.body;
  if (n.dead || n.rag || n.lifted || n.stagger > 0 || n.driven) { p.best = Infinity; p.stuck = 0; return (p.state = 'down'); }
  const on = onDuty(p.kind, dayTime), to = on ? p.at : p.rest;
  let d = Math.hypot(to.x - b.x, to.z - b.z);
  const wrongFloor = Math.abs(b.y - to.y) > 0.45 && b.grounded;
  if ((p.state === 'down' && (d > SNAP_FAR || wrongFloor)) || p.stuck > STUCK_SECONDS || (wrongFloor && d < 1.5)) {
    b.x = to.x; b.z = to.z; b.y = to.y + 0.02; b.vx = b.vy = b.vz = 0;
    p.best = Infinity; p.stuck = 0; d = 0;
  }
  if (d > 0.4) {
    if (d < p.best - 0.05) { p.best = d; p.stuck = 0; } else p.stuck += dt;
    steerNpc(n, to.x, to.z, on ? 1.1 : 0.9);
    return (p.state = 'walk');
  }
  p.best = Infinity; p.stuck = 0;
  haltNpc(n);
  b.vx = b.vz = 0;
  n.facing = to.yaw;
  n.pose = on ? ACT_POSES[p.kind][p.part % ACT_POSES[p.kind].length]! : 'sit';
  return (p.state = on ? 'act' : 'packed');
}

/** How many lines each act has under act.<kind>.N in the text table. */
export const ACT_LINES = 2;

/** A hero this close to a performer (metres across, and within this height) hears it. */
export const HEAR = 5, HEAR_HEIGHT = 3;
interface At { x: number; y: number; z: number }
/**
 * Which performer a line comes from: the one nearest any hero on foot, if it is within earshot. Only that one may
 * speak, so a hero by the juggler never hears the band behind it just because the band came first in the list.
 */
export function nearestAct(performers: readonly (At | null)[], heroes: readonly (At & { riding?: unknown })[]): number {
  let best = -1, bestD = HEAR;
  performers.forEach((p, i) => {
    if (!p) return;
    for (const h of heroes) {
      if (h.riding || Math.abs(h.y - p.y) >= HEAR_HEIGHT) continue;
      const d = Math.hypot(h.x - p.x, h.z - p.z);
      if (d < bestD) { bestD = d; best = i; }
    }
  });
  return best;
}
