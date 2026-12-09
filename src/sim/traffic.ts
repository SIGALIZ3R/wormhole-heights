import type { Rng } from '../core/rng';
import { CITY_STREETS, STREETS, type Spot, type Street } from '../world/kit';
import { findJunctions, onStreet, type Junction } from './life';

/**
 * Cars on the street grid, with no three.js in sight. The streets become a net of one-way edges: a lane each way along
 * every stretch between two junctions, an arc for every way through a junction, and a loop at every dead end. A car is a
 * point on an edge with a speed; it looks along its own route for anything in the way and brakes for it, asks for a
 * junction before driving into it, and picks where to go next at random.
 */

/** Lane centre from the street's centre line. Traffic keeps right. */
export const LANE_OFF = 1.6;
/** Lanes stop this far short of a junction's centre; the turns are drawn in the square between. */
export const BOX = 7;
/** A car's nose stops this far from the junction's centre, clear of the zebra stripes. */
const STOP = 8.2;
const ACCEL = 3.2, BRAKE = 6.5, HARD = 16;

/** The streets cars use: the town's own, with Hill Road carried on up the slope to the observatory's forecourt. */
// Hollow Lane carries on over the river bridge as the city's first street (CITY_STREETS[0] is that extension).
export const ROADS: Street[] = [...STREETS.map((s) => (s.axis === 'z' && s.at === 150 ? { ...s, a: -134 } : s.axis === 'x' && s.at === 20 ? { ...s, b: CITY_STREETS[0]!.b } : s)), ...CITY_STREETS.slice(1)];
/** Dead ends that finish in a turning circle with an island in the middle: [x, z] of the island. Cars go round it. */
export const TURNING_CIRCLES: readonly (readonly [number, number])[] = [[-62, -142], [90, 164], [-60, 204]];

export interface Edge {
  id: number;
  kind: 'lane' | 'turn' | 'loop';
  /** The line driven, as x0, z0, x1, z1, ... and the distance along it at each point. */
  pts: number[]; cum: number[];
  len: number;
  /** Edges this one leads into. */
  next: number[];
  /** The junction a lane runs up to or a turn runs through; -1 where there is none. */
  junction: number;
  /** For a turn: -1 left, 0 straight on, 1 right. */
  bend: number;
  /** Speed limit, m/s. */
  speed: number;
  /** For a lane: how far along each bus stop on its kerb is. */
  stops: number[];
}

export interface LaneNet { edges: Edge[]; junctions: Junction[] }

function edge(net: LaneNet, kind: Edge['kind'], pts: number[], speed: number, junction = -1, bend = 0): Edge {
  const cum = [0];
  for (let i = 2; i < pts.length; i += 2) cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
  const e: Edge = { id: net.edges.length, kind, pts, cum, len: cum[cum.length - 1], next: [], junction, bend, speed, stops: [] };
  net.edges.push(e);
  return e;
}

/** The right-hand side of a heading: facing +z that is -x. */
const right = (fx: number, fz: number): [number, number] => [-fz, fx];
const ease = (k: number): number => k * k * (3 - 2 * k);

/** Builds the net of lanes, turns and loops for a set of streets. `stops` are bus stops (any spot beside a lane counts). */
export function buildLanes(streets: readonly Street[] = ROADS, stops: readonly Spot[] = [], circles: readonly (readonly [number, number])[] = TURNING_CIRCLES): LaneNet {
  const net: LaneNet = { edges: [], junctions: findJunctions(streets) };
  const js = net.junctions;
  // For each junction and each of its arms (+x, -x, +z, -z): the lane arriving and the lane leaving.
  const arms: ({ in: number; out: number } | null)[][] = js.map(() => [null, null, null, null]);
  for (const s of streets) {
    const mine = js.map((j, i) => ({ j, i })).filter(({ j }) => j.h === s || j.v === s).sort((p, q) => (s.axis === 'x' ? p.j.x - q.j.x : p.j.z - q.j.z));
    const tOf = (j: Junction): number => (s.axis === 'x' ? j.x : j.z);
    // Driving towards +t the right-hand side is +z on a street along x and -x on a street along z.
    const side = s.axis === 'x' ? 1 : -1;
    /** The two lanes of the stretch from t0 to t1: [towards +t, towards -t]. */
    const pair = (t0: number, t1: number, j0: number, j1: number): [Edge, Edge] => {
      const up = edge(net, 'lane', [...onStreet(s, t0, side * LANE_OFF), ...onStreet(s, t1, side * LANE_OFF)], 8.6, j1);
      const down = edge(net, 'lane', [...onStreet(s, t1, -side * LANE_OFF), ...onStreet(s, t0, -side * LANE_OFF)], 8.6, j0);
      return [up, down];
    };
    /** The way round at a dead end: out to the kerb, round in a half circle, back into the lane going the other way. */
    const loop = (from: Edge, to: Edge, tl: number, dir: number): void => {
      const end = dir > 0 ? s.b : s.a, [ex, ez] = onStreet(s, end, 0);
      const island = circles.find(([cx, cz]) => Math.hypot(cx - ex, cz - ez) < 8);
      const R = island ? 6.5 : 3.4, tc = island ? (s.axis === 'x' ? island[0] : island[1]) : end - dir * (R + 1.5), S = Math.abs(tc - tl);
      // In the frame of the car arriving: u ahead, v to its right. On a street along x "right" is +z when driving +x.
      const at = (u: number, v: number): [number, number] => onStreet(s, tl + dir * u, v * dir * side);
      const pts: number[] = [];
      const n = Math.max(4, Math.round(S / 1.2)), m = Math.max(10, Math.round((Math.PI * R) / 0.7));
      for (let i = 0; i <= n; i++) pts.push(...at((S * i) / n, LANE_OFF + (R - LANE_OFF) * ease(i / n)));
      for (let i = 1; i <= m; i++) { const a = (Math.PI * i) / m; pts.push(...at(S + R * Math.sin(a), R * Math.cos(a))); }
      for (let i = 1; i <= n; i++) pts.push(...at(S - (S * i) / n, -R + (R - LANE_OFF) * ease(i / n)));
      const l = edge(net, 'loop', pts, island ? 4.6 : 3.2);
      from.next.push(l.id); l.next.push(to.id);
    };
    /** Where the lane hands over to the loop at a dead end. */
    const deadEnd = (dir: number): number => {
      const end = dir > 0 ? s.b : s.a, [ex, ez] = onStreet(s, end, 0);
      const island = circles.find(([cx, cz]) => Math.hypot(cx - ex, cz - ez) < 8);
      return island ? (s.axis === 'x' ? island[0] : island[1]) - dir * 12 : end - dir * (3.4 + 1.5 + 7);
    };
    const armOf = (dir: number): number => (s.axis === 'x' ? (dir > 0 ? 0 : 1) : dir > 0 ? 2 : 3);
    if (!mine.length) {
      const t0 = deadEnd(-1), t1 = deadEnd(1), [up, down] = pair(t0, t1, -1, -1);
      loop(up, down, t1, 1); loop(down, up, t0, -1);
      continue;
    }
    for (let k = 0; k <= mine.length; k++) {
      const before = mine[k - 1], after = mine[k];
      if (!before && !(s.a < tOf(after.j) - 5)) continue;
      if (!after && !(s.b > tOf(before.j) + 5)) continue;
      const t0 = before ? tOf(before.j) + BOX : deadEnd(-1), t1 = after ? tOf(after.j) - BOX : deadEnd(1);
      const [up, down] = pair(t0, t1, before ? before.i : -1, after ? after.i : -1);
      // Seen from the junction before, this stretch is its arm towards +t: `down` arrives there, `up` leaves.
      if (before) arms[before.i][armOf(1)] = { in: down.id, out: up.id }; else loop(down, up, t0, -1);
      if (after) arms[after.i][armOf(-1)] = { in: up.id, out: down.id }; else loop(up, down, t1, 1);
    }
  }
  // Every way through every junction: straight on, or a quarter circle tangent to both lanes.
  const DIR: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  js.forEach((j, ji) => {
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      const A = arms[ji][a], B = arms[ji][b];
      if (a === b || !A || !B) continue;
      const [ax, az] = DIR[a], [bx, bz] = DIR[b];
      // Arriving on arm a the car heads at the centre (-a); it leaves along b.
      const ux = -ax, uz = -az, [rx, rz] = right(ux, uz);
      const x0 = j.x + ax * BOX + rx * LANE_OFF, z0 = j.z + az * BOX + rz * LANE_OFF;
      const pts: number[] = [x0, z0];
      let bend = 0, speed = 7.4;
      if (bx === -ax && bz === -az) pts.push(j.x + bx * BOX + rx * LANE_OFF, j.z + bz * BOX + rz * LANE_OFF);
      else {
        bend = bx === rx && bz === rz ? 1 : -1;
        const r = bend > 0 ? BOX - LANE_OFF : BOX + LANE_OFF, ox = x0 + rx * bend * r, oz = z0 + rz * bend * r, n = bend > 0 ? 12 : 16;
        for (let i = 1; i <= n; i++) { const t = (Math.PI / 2) * (i / n); pts.push(ox + r * (-rx * bend * Math.cos(t) + ux * Math.sin(t)), oz + r * (-rz * bend * Math.cos(t) + uz * Math.sin(t))); }
        speed = bend > 0 ? 4.2 : 5.2;
      }
      const t = edge(net, 'turn', pts, speed, ji, bend);
      net.edges[A.in].next.push(t.id); t.next.push(B.out);
    }
  });
  // Bus stops: a spot two to five metres to the right of a lane belongs to it.
  const seen = new Set<string>();
  for (const st of stops) {
    for (const e of net.edges) {
      if (e.kind !== 'lane') continue;
      const dx = (e.pts[2] - e.pts[0]) / e.len, dz = (e.pts[3] - e.pts[1]) / e.len, [rx, rz] = right(dx, dz);
      const along = (st.x - e.pts[0]) * dx + (st.z - e.pts[1]) * dz, off = (st.x - e.pts[0]) * rx + (st.z - e.pts[1]) * rz;
      const key = `${e.id}:${Math.round(along / 12)}`;
      if (off < 2 || off > 5.5 || along < 8 || along > e.len - 12 || seen.has(key)) continue;
      seen.add(key);
      e.stops.push(along);
    }
  }
  for (const e of net.edges) e.stops.sort((p, q) => p - q);
  return net;
}

/** The point `s` metres along an edge, and the heading of the line there: written into `out` as x, z, dx, dz. */
export function along(e: Edge, s: number, out: number[]): void {
  const c = e.cum;
  let i = 1;
  if (c.length > 2) {
    let lo = 1, hi = c.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (c[mid] < s) lo = mid + 1; else hi = mid; }
    i = lo;
  }
  const seg = c[i] - c[i - 1] || 1, k = Math.max(0, Math.min(1, (s - c[i - 1]) / seg));
  const x0 = e.pts[i * 2 - 2], z0 = e.pts[i * 2 - 1], x1 = e.pts[i * 2], z1 = e.pts[i * 2 + 1];
  out[0] = x0 + (x1 - x0) * k; out[1] = z0 + (z1 - z0) * k; out[2] = (x1 - x0) / seg; out[3] = (z1 - z0) / seg;
}

/** What the model in front of the simulation looks like, as far as driving goes. */
export interface CarSpec { len: number; wide: number; high: number; /** Stops at bus stops. */ bus: boolean; /** Cruising speed as a share of the limit. */ pace: number }

export interface Car {
  id: number;
  spec: CarSpec;
  /** Which model and paint: for whoever draws it. */
  kind: number; color: number;
  edge: number; s: number;
  /** The edge it came off (for its back axle) and the two it means to take next. */
  prev: number; next: number; next2: number;
  x: number; z: number; yaw: number;
  /** Speed along the route, m/s. */
  v: number;
  /** Sideways shift from the lane, to the right: pulling in at a bus stop, or out round somebody standing in the road. */
  lat: number; latTo: number;
  health: number;
  /** Blown up: seconds until it comes back somewhere out of sight. */
  gone: number;
  /** Near enough to a hero to be simulated this step. */
  active: boolean;
  /** Slowing hard enough for the brake lights. */
  braking: boolean;
  /** Seconds a hero has been in the way, seconds since the last honk, seconds spent not moving at all. */
  blocked: number; honked: number; waited: number;
  /** Seconds out of every hero's reach. */
  far: number;
  /** The junction it has been let into, the moment it asked for one, and whether its way out of it is full. */
  holds: number; asked: number; jammed: boolean;
  /** First in line on its lane. */
  front: boolean;
  /** At a bus stop: seconds left with the doors open, and where the last stop served was. */
  dwell: number; servedEdge: number; servedAt: number;
  /** Frozen solid, or wading through goo: seconds left. */
  frozen: number; gooed: number;
}

export type TrafficEvent = { type: 'honk'; car: Car } | { type: 'moved'; car: Car };

/** Anything on foot a driver should not run over. */
export interface OnFoot { body: { x: number; y: number; z: number; r: number }; dead: boolean }
/** A hero as a driver sees them. */
export interface InTheWay { x: number; y: number; z: number; r: number; h: number; riding: boolean }
/** Something standing in the road that is not traffic's own: a car a hero took and left there. Drivers stop for it, then go round. */
export interface Blocker { x: number; z: number; yaw: number; len: number; wide: number }

const P = [0, 0, 0, 0], Q = [0, 0, 0, 0];
/** Cars are parked along the kerb from 2.6 m out: anything wide keeps a little left of the lane's centre to clear them. */
/** How far along lane `e` a car's middle is when it waits at the junction at the end of it. A short block leaves no room to hang back. */
const stopLine = (car: Car, e: Edge): number => e.len - (STOP - BOX) - car.spec.len / 2 - (e.len > 16 ? Math.max(0, car.spec.len - 5) * 0.8 : 0);
const widen = (car: Car): number => -Math.max(0, LANE_OFF + car.spec.wide / 2 - 2.5);

export class Traffic {
  readonly cars: Car[] = [];
  private readonly holders: Car[][];
  private clock = 0;
  private readonly events: TrafficEvent[] = [];
  private readonly lanes: Edge[];
  private readonly laneLen: number;
  /** Height of the road under (x, z); flat unless told otherwise. */
  ground: (x: number, z: number) => number = () => 0;

  constructor(readonly net: LaneNet, private readonly rng: Rng) {
    this.holders = net.junctions.map(() => []);
    this.lanes = net.edges.filter((e) => e.kind === 'lane' && e.len > 14);
    this.laneLen = this.lanes.reduce((sum, e) => sum + e.len, 0);
  }

  /** Puts a new car on the road, somewhere with room. */
  add(spec: CarSpec, kind = 0, color = 0): Car {
    const car: Car = {
      id: this.cars.length, spec, kind, color, edge: 0, s: 0, prev: -1, next: -1, next2: -1, x: 0, z: 0, yaw: 0, v: 0, lat: 0, latTo: 0, health: 100, gone: 0, active: true, braking: false,
      blocked: 0, honked: 0, waited: 0, far: 0, holds: -1, asked: 0, jammed: false, front: true, dwell: 0, servedEdge: -1, servedAt: 0, frozen: 0, gooed: 0,
    };
    this.cars.push(car);
    this.place(car, [], 0, Infinity);
    return car;
  }

  /** Picks where a car goes after the edge it is on, and after that. Straight on is likelier than a turn. */
  private plan(car: Car): void {
    const pick = (id: number): number => {
      const e = this.net.edges[id];
      if (!e || !e.next.length) return -1;
      const w = e.next.map((n) => (this.net.edges[n].bend === 0 ? 2.2 : 1));
      let k = this.rng.next() * w.reduce((a, b) => a + b, 0);
      for (let i = 0; i < w.length; i++) if ((k -= w[i]) <= 0) return e.next[i];
      return e.next[e.next.length - 1];
    };
    if (car.next < 0) car.next = pick(car.edge);
    car.next2 = car.next >= 0 ? pick(car.next) : -1;
  }

  /**
   * Stands a car on a lane with room around it, at least `min` and at most `max` metres from every hero (from the nearest,
   * for the upper bound). False if a dozen tries found nowhere: try again later.
   */
  /** The cars left standing in the road as of the last step (see step): place() keeps clear of them. */
  private standing: readonly Blocker[] = [];

  place(car: Car, heroes: readonly InTheWay[], min: number, max: number): boolean {
    const r = this.rng;
    for (let tries = 0; tries < 14; tries++) {
      let k = r.next() * this.laneLen, e = this.lanes[this.lanes.length - 1];
      for (const l of this.lanes) if ((k -= l.len) <= 0) { e = l; break; }
      const s = r.range(car.spec.len, Math.max(car.spec.len, e.len - 10));
      along(e, s, P);
      let near = Infinity;
      for (const h of heroes) near = Math.min(near, Math.hypot(h.x - P[0], h.z - P[1]));
      if (near < min || (heroes.length && near > max)) continue;
      if (this.cars.some((o) => o !== car && o.gone <= 0 && Math.hypot(o.x - P[0], o.z - P[1]) < 16)) continue;
      // Nor on top of a car somebody left standing in the lane.
      if (this.standing.some((o) => Math.hypot(o.x - P[0], o.z - P[1]) < 12)) continue;
      this.release(car);
      car.edge = e.id; car.s = s; car.prev = -1; car.next = car.next2 = -1; car.v = 0; car.lat = car.latTo = 0;
      car.blocked = car.waited = car.far = car.dwell = 0; car.asked = 0; car.servedEdge = -1; car.frozen = car.gooed = 0;
      this.plan(car);
      this.pose(car);
      return true;
    }
    return false;
  }

  /** How far left of the lane's centre a car keeps: nothing for most, a little for a bus, and only where cars are parked (not near junctions). */
  private bias(car: Car): number {
    const e = this.net.edges[car.edge];
    return e.kind === 'lane' && car.spec.wide > 1.8 ? widen(car) * Math.max(0, Math.min(1, (Math.min(car.s, e.len - car.s) - 1) / 3.5)) : 0;
  }

  /** Takes health off a car; true if that was the end of it (it is then gone for a while and comes back out of sight). */
  hurt(car: Car, amount: number): boolean {
    if (car.gone > 0) return false;
    car.health -= amount;
    if (car.health > 0) return false;
    car.gone = this.rng.range(24, 40);
    car.v = 0; car.active = false;
    this.release(car);
    return true;
  }

  /**
   * A hero takes this car for themselves: it leaves the lanes where it stands (whoever draws it hands the hero a car of
   * their own in its place) and, like one that was blown up, a fresh one joins the traffic somewhere out of sight later.
   * False if it was not on the road to be taken.
   */
  take(car: Car): boolean {
    if (car.gone > 0) return false;
    car.gone = this.rng.range(18, 30);
    car.v = 0; car.active = false; car.braking = false; car.dwell = 0;
    this.release(car);
    return true;
  }

  private release(car: Car): void {
    if (car.holds >= 0) { const h = this.holders[car.holds], i = h.indexOf(car); if (i >= 0) h.splice(i, 1); }
    car.holds = -1; car.asked = 0;
  }

  /** The point d metres ahead of (or behind) a car along the route it means to take: x, z, dx, dz into `out`. */
  private probe(car: Car, d: number, out: number[]): void {
    const edges = this.net.edges;
    let e = edges[car.edge], s = car.s + d;
    if (s < 0) {
      const p = edges[car.prev];
      if (p) { e = p; s = Math.max(0, s + p.len); } else s = 0;
    } else {
      for (let hop = 0; s > e.len && hop < 2; hop++) {
        const n = edges[hop ? car.next2 : car.next];
        if (!n) { s = e.len; break; }
        s -= e.len; e = n;
      }
      if (s > e.len) s = e.len;
    }
    along(e, s, out);
  }

  /** Works out where the car's body is from where its two axles are on the line: that is what makes it swing through a turn. */
  private pose(car: Car): void {
    const wb = Math.min(1.35, car.spec.len * 0.3);
    this.probe(car, wb, P); this.probe(car, -wb, Q);
    let fx = P[0] - Q[0], fz = P[1] - Q[1];
    const l = Math.hypot(fx, fz);
    if (l < 1e-4) { fx = P[2]; fz = P[3]; } else { fx /= l; fz /= l; }
    const [rx, rz] = right(fx, fz);
    const lat = car.lat + this.bias(car);
    car.x = (P[0] + Q[0]) / 2 + rx * lat; car.z = (P[1] + Q[1]) / 2 + rz * lat;
    // Pulling out or in, the nose leads.
    const steer = Math.max(-0.35, Math.min(0.35, (car.latTo - car.lat) * 0.3)) * Math.min(1, car.v / 1.5);
    car.yaw = Math.atan2(fx, fz) - steer;
  }

  /** True if a hero's body overlaps the car's bounding box as it would be at its present pose. */
  private touches(car: Car, h: InTheWay): boolean {
    const s = Math.abs(Math.sin(car.yaw)), c = Math.abs(Math.cos(car.yaw));
    const w = s * car.spec.len + c * car.spec.wide, d = c * car.spec.len + s * car.spec.wide, y = this.ground(car.x, car.z), r = h.riding ? 1.3 : h.r;
    return Math.abs(h.x - car.x) < w / 2 + r + 0.06 && Math.abs(h.z - car.z) < d / 2 + r + 0.06 && h.y < y + car.spec.high + 0.4 && h.y + h.h > y;
  }

  /** May this car, waiting on lane `e`, drive into the junction at its end? */
  private mayEnter(car: Car, e: Edge): boolean {
    const j = e.junction, held = this.holders[j], turn = this.net.edges[car.next], out = this.net.edges[car.next2];
    car.jammed = false;
    // Only from the front of the queue (or right behind one who is already going).
    for (const o of this.cars) if (o !== car && o.gone <= 0 && o.edge === e.id && o.s > car.s && o.holds !== j) return false;
    // One stream at a time: a second car may follow the first out of the same lane, nobody else.
    if (held.length && (held.length > 1 || held[0].prev !== e.id && held[0].edge !== e.id)) return false;
    // Keep the box clear: there has to be room on the far side.
    if (out) for (const o of this.cars) if (o !== car && o.gone <= 0 && o.edge === out.id && o.s < car.spec.len + o.spec.len / 2 + 3) { car.jammed = true; return false; }
    // First come, first served among those ready to go.
    for (const o of this.cars) if (o !== car && o.gone <= 0 && o.holds < 0 && o.asked > 0 && o.asked < car.asked && !o.jammed && o.front && this.net.edges[o.edge].junction === j && o.edge !== e.id) return false;
    return !!turn;
  }

  /**
   * One step for every car within `range` metres of a hero. Cars brake for `onFoot`, for the heroes and for `blockers`
   * (cars left standing in the road, which they edge round after a moment, as they do round a hero); the rest stand
   * where they are, and one that has been out of reach for a while is moved to a street nearer the action (out of sight).
   */
  step(dt: number, heroes: readonly InTheWay[], onFoot: readonly OnFoot[], range = 220, blockers: readonly Blocker[] = []): readonly TrafficEvent[] {
    this.standing = blockers;
    const edges = this.net.edges, cars = this.cars;
    this.events.length = 0;
    for (const car of cars) {
      if (car.gone > 0) {
        car.gone -= dt;
        if (car.gone <= 0) { if (this.place(car, heroes, 95, 210) || this.place(car, heroes, 95, Infinity)) { car.health = 100; car.gone = 0; this.events.push({ type: 'moved', car }); } else car.gone = 1; }
        car.active = false;
        continue;
      }
      let near = Infinity;
      for (const h of heroes) near = Math.min(near, Math.hypot(h.x - car.x, h.z - car.z));
      car.active = near < range;
      if (!car.active) {
        // Nobody about: after a while, slip round to a street nearer the heroes, if they are in town at all.
        car.v = 0; car.braking = false;
        car.far += dt;
        if (car.far > 3 && near < 520) { car.far = 2; if (this.place(car, heroes, 100, 200)) this.events.push({ type: 'moved', car }); }
        continue;
      }
      car.far = 0;
    }

    for (const car of cars) {
      car.front = true;
      if (car.gone <= 0) for (const o of cars) if (o !== car && o.gone <= 0 && o.edge === car.edge && o.s > car.s) { car.front = false; break; }
    }
    for (const car of cars) {
      if (!car.active) continue;
      const e = edges[car.edge], half = car.spec.len / 2, hw = car.spec.wide / 2, y = this.ground(car.x, car.z);
      car.frozen = Math.max(0, car.frozen - dt); car.gooed = Math.max(0, car.gooed - dt); car.honked += dt;
      let limit = e.speed * car.spec.pace * (car.gooed > 0 ? 0.35 : 1);
      if (Math.abs(car.lat) > 0.15 || Math.abs(car.latTo) > 0.15) limit = Math.min(limit, 3.6);
      const toEnd = e.len - car.s;

      // What is coming: a slower edge, a junction to ask for, a bus stop.
      const nextE = edges[car.next];
      if (nextE && nextE.speed < limit) limit = Math.min(limit, Math.sqrt(nextE.speed * nextE.speed + 2 * 2.6 * Math.max(0, toEnd - 1)));
      if (e.kind === 'lane' && e.junction >= 0 && car.holds !== e.junction) {
        // Long vehicles hang back a little more: whoever turns in past them needs the room to swing.
        const stopAt = stopLine(car, e);
        // (Still holding the junction behind, on a short block: its tail has to clear that one first.)
        if (toEnd < 18 && car.holds < 0) {
          if (!car.asked) car.asked = ++this.clock;
          if (this.mayEnter(car, e)) { this.holders[e.junction].push(car); car.holds = e.junction; car.asked = 0; }
        }
        if (car.holds !== e.junction) limit = Math.min(limit, Math.sqrt(2 * BRAKE * 0.6 * Math.max(0, stopAt - car.s)));
      }
      if (e.kind === 'lane' && e.junction < 0 && toEnd < 30 && nextE) {
        // A dead end is turned in one at a time: wait short of it while somebody is coming round the other way.
        const out = nextE.next[0];
        for (const o of cars) {
          if (o === car || o.gone > 0 || !(o.edge === nextE.id || (o.edge === out && o.s < o.spec.len / 2 + 2))) continue;
          const holdAt = e.len - 11 - half;
          if (car.s <= holdAt + 0.5) limit = Math.min(limit, Math.sqrt(2 * BRAKE * 0.6 * Math.max(0, holdAt - car.s)));
          break;
        }
      }
      let pullIn = false;
      if (car.spec.bus && e.kind === 'lane') {
        if (car.dwell > 0) {
          car.dwell -= dt; limit = 0; pullIn = true;
          if (car.dwell <= 0) { car.servedEdge = e.id; car.servedAt = car.s; }
        } else {
          for (const st of e.stops) {
            if (st < car.s - 1 || st > car.s + 34 || (car.servedEdge === e.id && Math.abs(car.servedAt - st) < 6)) continue;
            pullIn = true;
            limit = Math.min(limit, Math.sqrt(2 * 2.4 * Math.max(0, st - car.s)));
            if (st - car.s < 0.6 && car.v < 0.4) car.dwell = this.rng.range(4, 6.5);
            break;
          }
        }
      }

      // Look along the route for anything in the way.
      const reach = (car.v * car.v) / (2 * BRAKE) + 7, steps = Math.min(16, Math.ceil(reach / 1.3));
      let gap = Infinity, heroAhead: { x: number; z: number; r: number; riding: boolean } | null = null, parkedAhead = false;
      scan: for (let k = 0; k <= steps; k++) {
        const d = half + 0.5 + k * 1.3;
        this.probe(car, d, P);
        const [rx, rz] = right(P[2], P[3]), off = this.bias(car) + car.lat + (car.latTo - car.lat) * Math.min(1, d / 6);
        const px = P[0] + rx * off, pz = P[1] + rz * off;
        for (const h of heroes) {
          const r = h.riding ? 1.3 : h.r;
          if (h.y > y + 2.6 || h.y + h.h < y - 0.5 || Math.hypot(h.x - px, h.z - pz) > hw + r + 0.4) continue;
          gap = k * 1.3; heroAhead = h;
          break scan;
        }
        for (const o of cars) {
          if (o === car || o.gone > 0 || Math.abs(o.x - px) > 8 || Math.abs(o.z - pz) > 8) continue;
          const ox = Math.sin(o.yaw), oz = Math.cos(o.yaw), ol = Math.max(0, o.spec.len / 2 - o.spec.wide / 2);
          // The other car as a capsule: the nearest point of its spine to ours.
          const t = Math.max(-ol, Math.min(ol, (px - o.x) * ox + (pz - o.z) * oz));
          // Two wide ones passing in a narrow street have a hand's breadth between them, and that is enough.
          const room = ox * P[2] + oz * P[3] < -0.8 ? -0.15 : 0.3;
          if (Math.hypot(o.x + ox * t - px, o.z + oz * t - pz) < hw + o.spec.wide / 2 + room) { gap = k * 1.3 - 0.6; break scan; }
        }
        for (const o of blockers) {
          if (Math.abs(o.x - px) > 8 || Math.abs(o.z - pz) > 8) continue;
          const ox = Math.sin(o.yaw), oz = Math.cos(o.yaw), ol = Math.max(0, o.len / 2 - o.wide / 2);
          const t = Math.max(-ol, Math.min(ol, (px - o.x) * ox + (pz - o.z) * oz));
          if (Math.hypot(o.x + ox * t - px, o.z + oz * t - pz) < hw + o.wide / 2 + 0.3) {
            // Round it like round somebody standing there: by its nearest point, as wide as it lies across the lane.
            gap = k * 1.3 - 0.6; heroAhead = { x: o.x + ox * t, z: o.z + oz * t, r: o.wide / 2, riding: false }; parkedAhead = true;
            break scan;
          }
        }
        for (const w of onFoot) {
          if (w.dead) continue;
          const b = w.body;
          if (Math.abs(b.x - px) > 3 || Math.abs(b.z - pz) > 3 || Math.abs(b.y - y) > 2.4 || Math.hypot(b.x - px, b.z - pz) > hw + b.r + 0.35) continue;
          gap = k * 1.3;
          break scan;
        }
      }
      if (gap < Infinity) limit = Math.min(limit, Math.sqrt(2 * BRAKE * Math.max(0, gap - 1.4)));

      // Somebody standing in the road: lean on the horn, then edge round them.
      let onTop = false;
      for (const h of heroes) if (this.touches(car, h)) onTop = true;
      if (heroAhead || onTop) {
        car.blocked += dt;
        // (Nobody leans on the horn at an empty car for long.)
        if (car.blocked > 2 && car.honked > 3.4 && !(parkedAhead && car.blocked > 7)) { car.honked = 0; this.events.push({ type: 'honk', car }); }
        if (heroAhead && car.blocked > 2.6 && e.kind === 'lane' && toEnd > 16 && Math.abs(car.latTo) < 0.1 && !pullIn) {
          const [rx, rz] = right(Math.sin(car.yaw), Math.cos(car.yaw));
          const side = (heroAhead.x - car.x) * rx + (heroAhead.z - car.z) * rz + car.lat + this.bias(car), need = hw + (heroAhead.riding ? 1.3 : heroAhead.r) + 0.75;
          // Left of them (into the other lane) is always open; right only if they stand well left of the lane already.
          const options = [side - need, side + need].filter((o) => o > -3.5 && o < 0.5).sort((a, b) => Math.abs(a) - Math.abs(b));
          if (options.length && this.lookAhead(car, options[0] - this.bias(car), 22)) car.latTo = options[0] - this.bias(car);
        }
      } else {
        car.blocked = Math.max(0, car.blocked - dt * 2);
        // Round them and clear: back into lane. A bus leaving its stop does the same.
        if (Math.abs(car.latTo) > 0.1 && !pullIn) {
          let clear = true;
          for (const h of heroes) {
            const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), ahead = (h.x - car.x) * fx + (h.z - car.z) * fz;
            if (ahead > -half - 1.2 && ahead < 14 && Math.abs((h.x - car.x) * -fz + (h.z - car.z) * fx + car.lat + this.bias(car)) < hw + 1.2) clear = false;
          }
          for (const o of blockers) {
            const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), ahead = (o.x - car.x) * fx + (o.z - car.z) * fz, reach = o.len / 2;
            if (ahead > -half - reach - 1.2 && ahead < 14 + reach && Math.abs((o.x - car.x) * -fz + (o.z - car.z) * fx + car.lat + this.bias(car)) < hw + reach + 0.6) clear = false;
          }
          if (clear) car.latTo = 0;
        }
      }
      if (e.kind === 'lane') { if (pullIn) car.latTo = 1.75; else if (car.latTo === 1.75) car.latTo = 0; }
      if (onTop || car.frozen > 0) limit = 0;

      // Speed, then position.
      const was = car.v;
      if (car.v > limit) car.v = Math.max(limit, car.v - (limit < car.v - 4 || gap < 2.5 ? HARD : BRAKE) * dt); else car.v = Math.min(limit, car.v + ACCEL * dt);
      car.braking = car.v < was - 1.5 * dt || (car.v < 0.3 && limit < 0.3);
      const sWas = car.s, edgeWas = car.edge, prevWas = car.prev, nextWas = car.next, next2Was = car.next2, latWas = car.lat, xWas = car.x, zWas = car.z, yawWas = car.yaw;
      car.s += car.v * dt;
      if (car.v > 0.2) car.lat += Math.max(-1.5 * dt, Math.min(1.5 * dt, car.latTo - car.lat));
      while (car.s > edges[car.edge].len && car.next >= 0) {
        car.s -= edges[car.edge].len;
        car.prev = car.edge; car.edge = car.next; car.next = car.next2; car.next2 = -1;
        this.plan(car);
      }
      if (car.s > edges[car.edge].len) { car.s = edges[car.edge].len; car.v = 0; }
      this.pose(car);
      // Never into a hero: if the new place touches one that the old place did not, stay put.
      if (!onTop && heroes.some((h) => this.touches(car, h))) {
        car.s = sWas; car.edge = edgeWas; car.prev = prevWas; car.next = nextWas; car.next2 = next2Was; car.lat = latWas; car.x = xWas; car.z = zWas; car.yaw = yawWas; car.v = 0;
      }
      // Out of the junction with the tail clear (or as far out as a short block allows): let the next one in.
      if (car.holds >= 0) {
        const on = edges[car.edge], from = edges[car.prev];
        if (on.kind === 'lane' && from && from.kind === 'turn' && from.junction === car.holds && car.s > Math.min(half + 0.5, stopLine(car, on) - 0.4)) this.release(car);
      }

      // Wedged for good (two queues facing each other, say) with nobody near to see: start again somewhere else.
      if (car.v < 0.15 && car.dwell <= 0 && (!heroAhead || parkedAhead) && !onTop && car.frozen <= 0) car.waited += dt; else car.waited = 0;
      if (car.waited > 45) {
        let near = Infinity;
        for (const h of heroes) near = Math.min(near, Math.hypot(h.x - car.x, h.z - car.z));
        if (near > 70 && this.place(car, heroes, 100, 210)) this.events.push({ type: 'moved', car }); else if (near > 70) car.waited = 40;
      }
    }
    return this.events;
  }

  /** True if nothing but heroes stands within `dist` metres ahead of a car shifted `lat` to the right of its lane. */
  private lookAhead(car: Car, lat: number, dist: number): boolean {
    const hw = car.spec.wide / 2;
    for (let d = car.spec.len / 2; d < dist; d += 1.5) {
      this.probe(car, d, P);
      const [rx, rz] = right(P[2], P[3]), off = this.bias(car) + car.lat + (lat - car.lat) * Math.min(1, d / 6), px = P[0] + rx * off, pz = P[1] + rz * off;
      for (const o of this.cars) if (o !== car && o.gone <= 0 && Math.hypot(o.x - px, o.z - pz) < hw + o.spec.len / 2 + 0.8) return false;
    }
    return true;
  }
}
