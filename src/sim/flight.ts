/**
 * Flight paths for the academy's broom riders: a closed centripetal Catmull-Rom spline through a loop of waypoints,
 * addressed by metres flown (arc length) so a rider's speed is a real speed, plus the little bit of traffic sense
 * that keeps riders on one loop from flying up each other's twigs. Pure maths, no three.js.
 *
 * Conventions (the game's): y is up, yaw 0 looks along +z and grows toward +x, so a growing yaw is a LEFT turn.
 */

export type Vec3 = [number, number, number];

export interface FlightPath {
  /** The waypoints, with repeats dropped; the loop closes from the last back to the first. */
  readonly pts: Vec3[];
  /** Metres once round. */
  readonly length: number;
  /** Arc length at each waypoint (knots[0] is 0). */
  readonly knots: number[];
  /** Table samples per segment, and the arc length at every sample (pts.length * per + 1 entries). */
  readonly per: number;
  readonly lens: Float64Array;
}

const wrap = (v: number, m: number): number => ((v % m) + m) % m;
/** Wraps an angle into (-PI, PI]. */
export const wrapAngle = (a: number): number => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };

/** The spline at curve parameter q: segment floor(q) (waypoint i to i + 1), fraction along it by knot time. */
function evalQ(pts: Vec3[], q: number, out: Vec3): Vec3 {
  const n = pts.length, i = Math.floor(q), u = q - i;
  const p0 = pts[wrap(i - 1, n)]!, p1 = pts[wrap(i, n)]!, p2 = pts[wrap(i + 1, n)]!, p3 = pts[wrap(i + 2, n)]!;
  // Centripetal knots (square root of the chord): no loops or cusps however unevenly the waypoints are spaced.
  const k = (a: Vec3, b: Vec3): number => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
  const t1 = k(p0, p1), t2 = t1 + k(p1, p2), t3 = t2 + k(p2, p3), t = t1 + (t2 - t1) * u;
  for (let c = 0; c < 3; c++) {
    const a1 = (p0[c]! * (t1 - t) + p1[c]! * t) / t1;
    const a2 = (p1[c]! * (t2 - t) + p2[c]! * (t - t1)) / (t2 - t1);
    const a3 = (p2[c]! * (t3 - t) + p3[c]! * (t - t2)) / (t3 - t2);
    const b1 = (a1 * (t2 - t) + a2 * t) / t2;
    const b2 = (a2 * (t3 - t) + a3 * (t - t1)) / (t3 - t1);
    out[c] = (b1 * (t2 - t) + b2 * (t - t1)) / (t2 - t1);
  }
  return out;
}

/** Builds the loop through `points` (at least three different ones; the first is not repeated at the end). */
export function makePath(points: readonly (readonly [number, number, number])[], per = 48): FlightPath {
  const pts: Vec3[] = [];
  for (const p of points) {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]) > 0.05) pts.push([p[0], p[1], p[2]]);
  }
  if (pts.length > 1 && Math.hypot(pts[0]![0] - pts[pts.length - 1]![0], pts[0]![1] - pts[pts.length - 1]![1], pts[0]![2] - pts[pts.length - 1]![2]) <= 0.05) pts.pop();
  if (pts.length < 3) throw new Error('a flight loop needs at least three waypoints');
  const n = pts.length, lens = new Float64Array(n * per + 1), a: Vec3 = [0, 0, 0], b: Vec3 = [0, 0, 0], knots: number[] = [];
  evalQ(pts, 0, a);
  for (let k = 1; k <= n * per; k++) {
    evalQ(pts, k / per, b);
    lens[k] = lens[k - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    a[0] = b[0]; a[1] = b[1]; a[2] = b[2];
  }
  for (let i = 0; i < n; i++) knots.push(lens[i * per]!);
  return { pts, length: lens[n * per]!, knots, per, lens };
}

/** Where the rider is after `s` metres round the loop (any s: it wraps). */
export function pathPos(p: FlightPath, s: number, out: Vec3 = [0, 0, 0]): Vec3 {
  s = wrap(s, p.length);
  let lo = 0, hi = p.lens.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (p.lens[mid]! <= s) lo = mid; else hi = mid; }
  const span = p.lens[lo + 1]! - p.lens[lo]!;
  return evalQ(p.pts, (lo + (span > 0 ? (s - p.lens[lo]!) / span : 0)) / p.per, out);
}

const ta: Vec3 = [0, 0, 0], tb: Vec3 = [0, 0, 0];

/** Unit direction of travel at s. */
export function pathTangent(p: FlightPath, s: number, out: Vec3 = [0, 0, 0]): Vec3 {
  const h = Math.min(0.5, p.length / 200);
  pathPos(p, s - h, ta); pathPos(p, s + h, tb);
  const x = tb[0] - ta[0], y = tb[1] - ta[1], z = tb[2] - ta[2], l = Math.hypot(x, y, z) || 1;
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  return out;
}

const ua: Vec3 = [0, 0, 0], ub: Vec3 = [0, 0, 0];

/** How fast the heading swings at s, radians of yaw per metre flown: positive in a left turn, negative in a right one. */
export function pathTurn(p: FlightPath, s: number, h = 2): number {
  h = Math.min(h, p.length / 50);
  pathTangent(p, s - h, ua); pathTangent(p, s + h, ub);
  return wrapAngle(Math.atan2(ub[0], ub[2]) - Math.atan2(ua[0], ua[2])) / (2 * h);
}

/**
 * The roll a rider leans into a turn with, as a rotation about their own forward (+z) axis: NEGATIVE in a left turn
 * (the left shoulder dips), positive in a right one. It is the lean that balances the turn, played up for the cartoon.
 */
export function bankAngle(turn: number, speed: number, max = 0.9, flair = 1.5): number {
  return -Math.max(-max, Math.min(max, Math.atan((speed * speed * turn) / 9.8) * flair));
}

/** The speed to hold at s so that this bend and the one `look` metres ahead pull no more than `grip` m/s² sideways. */
export function cornerSpeed(p: FlightPath, s: number, cruise: number, look = 12, grip = 7): number {
  const k = Math.max(Math.abs(pathTurn(p, s)), Math.abs(pathTurn(p, s + look * 0.5)), Math.abs(pathTurn(p, s + look)));
  return k < 1e-6 ? cruise : Math.max(cruise * 0.45, Math.min(cruise, Math.sqrt(grip / k)));
}

/** One flyer on a loop: metres round it, speed now, and the speed it likes on a straight. */
export interface Rider { s: number; v: number; cruise: number }

/** Metres of loop between rider i and whoever flies next in front of it; Infinity when it has the loop to itself. */
export function gapAhead(p: FlightPath, riders: readonly Rider[], i: number): { gap: number; lead: Rider | null } {
  let gap = Infinity, lead: Rider | null = null;
  const me = riders[i]!;
  for (let j = 0; j < riders.length; j++) {
    if (j === i) continue;
    let d = wrap(riders[j]!.s - me.s, p.length);
    if (d === 0 && j < i) d = p.length; // two on the same spot: the earlier one counts as in front
    if (d < gap) { gap = d; lead = riders[j]!; }
  }
  return { gap, lead };
}

export interface Traffic { /** Closer than this and a rider matches the one in front. */ hard: number; /** Starts easing off here. */ soft: number; accel: number; brake: number }
export const TRAFFIC: Traffic = { hard: 9, soft: 24, accel: 5, brake: 9 };

const want: number[] = [];

/**
 * Advances every rider on one loop by dt: each eases toward its corner speed, and one that is catching the rider in
 * front slows to that rider's pace before it gets within `hard` metres, so nobody overtakes or bunches up.
 */
export function stepRiders(p: FlightPath, riders: Rider[], dt: number, t: Traffic = TRAFFIC): void {
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i]!;
    let target = cornerSpeed(p, r.s, r.cruise);
    const { gap, lead } = gapAhead(p, riders, i);
    if (lead && gap < t.soft) target = Math.max(0, Math.min(target, lead.v + (gap - t.hard) * 0.6));
    want[i] = target;
  }
  for (let i = 0; i < riders.length; i++) {
    const r = riders[i]!, d = want[i]! - r.v;
    r.v += Math.max(-t.brake * dt, Math.min(t.accel * dt, d));
    r.s = wrap(r.s + r.v * dt, p.length);
  }
}

const na: Vec3 = [0, 0, 0], nb: Vec3 = [0, 0, 0], nc: Vec3 = [0, 0, 0], nd: Vec3 = [0, 0, 0];

/** The arc length on the loop that comes closest to a point. */
export function nearestS(p: FlightPath, x: number, y: number, z: number, step = 2): number {
  let best = 0, bestD = Infinity;
  for (let s = 0; s < p.length; s += step) {
    pathPos(p, s, na);
    const d = Math.hypot(na[0] - x, na[1] - y, na[2] - z);
    if (d < bestD) { bestD = d; best = s; }
  }
  return best;
}

/** A place where a rider can slip from loop a (at sa) to loop b (at sb). */
export interface Junction { sa: number; sb: number; dist: number }

/**
 * Where two loops pass closest while heading roughly the same way (so changing loops is a swerve, not a U-turn);
 * null if they never come within `maxDist` metres like that.
 */
export function junction(a: FlightPath, b: FlightPath, maxDist = 30, step = 3): Junction | null {
  let best: Junction | null = null;
  for (let sa = 0; sa < a.length; sa += step) {
    pathPos(a, sa, nb); pathTangent(a, sa, nc);
    for (let sb = 0; sb < b.length; sb += step) {
      pathPos(b, sb, na);
      const dist = Math.hypot(na[0] - nb[0], na[1] - nb[1], na[2] - nb[2]);
      if (dist > maxDist || (best && dist >= best.dist)) continue;
      pathTangent(b, sb, nd);
      if (nc[0] * nd[0] + nc[1] * nd[1] + nc[2] * nd[2] > 0.35) best = { sa, sb, dist };
    }
  }
  return best;
}

// --- The ring race ---------------------------------------------------------------------------------------------------------

/** A hoop to fly through: centre, the way it faces (yaw of its axis), radius. */
export interface Hoop { x: number; y: number; z: number; yaw: number; r: number }

/** Did the straight move from a to b go through the hoop (either way)? `slack` forgives a clipped rim. */
export function throughHoop(h: Hoop, ax: number, ay: number, az: number, bx: number, by: number, bz: number, slack = 0.35): boolean {
  const nx = Math.sin(h.yaw), nz = Math.cos(h.yaw);
  const d0 = (ax - h.x) * nx + (az - h.z) * nz, d1 = (bx - h.x) * nx + (bz - h.z) * nz;
  if (d0 === d1 || d0 * d1 > 0) return false;
  const t = d0 / (d0 - d1);
  return Math.hypot(ax + (bx - ax) * t - h.x, ay + (by - ay) * t - h.y, az + (bz - az) * t - h.z) <= h.r + slack;
}

/** racer: who is on the course (-1 nobody). next: the hoop they must take now. time: the clock. since: seconds since the last hoop. */
export interface Race { racer: number; next: number; time: number; since: number; best: number; laps: number }
export const newRace = (): Race => ({ racer: -1, next: 0, time: 0, since: 0, best: Infinity, laps: 0 });

/** One contender this step: on a broom at all, flying fast enough for a hoop to count, and where their middle was and is. */
export interface RaceMove { riding: boolean; flying: boolean; ax: number; ay: number; az: number; bx: number; by: number; bz: number }

export type RaceEvent =
  /** `ring` was taken; `of` hoops in all. The first one starts the clock. */
  | { type: 'ring'; ring: number; of: number; racer: number }
  | { type: 'finish'; time: number; best: boolean; before: number; racer: number }
  /** The clock ran out between two hoops, or the racer got off. */
  | { type: 'out'; why: 'slow' | 'left'; racer: number };

/** Seconds a racer has to reach the next hoop before the course goes dark. */
export const RACE_PATIENCE = 30;

/**
 * Advances the race by dt. Anyone flying through the first hoop while the course is free starts the clock; from then on
 * only that racer counts, hoop by hoop in order. Going back through the first hoop having taken only that one starts again.
 */
export function stepRace(race: Race, hoops: readonly Hoop[], dt: number, moves: readonly (RaceMove | null)[]): RaceEvent[] {
  const out: RaceEvent[] = [], N = hoops.length;
  if (!N) return out;
  if (race.racer >= 0) {
    race.time += dt; race.since += dt;
    const m = moves[race.racer];
    if (!m || !m.riding || race.since > RACE_PATIENCE) {
      out.push({ type: 'out', why: m && m.riding ? 'slow' : 'left', racer: race.racer });
      race.racer = -1; race.next = 0;
    }
  }
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (!m || !m.flying || (race.racer >= 0 && race.racer !== i)) continue;
    const want = race.racer === i ? race.next : 0;
    const again = race.racer === i && race.next === 1 && race.since > 1 && throughHoop(hoops[0]!, m.ax, m.ay, m.az, m.bx, m.by, m.bz);
    if (!again && !throughHoop(hoops[want]!, m.ax, m.ay, m.az, m.bx, m.by, m.bz)) continue;
    const hit = again ? 0 : want;
    if (hit === 0) { race.racer = i; race.time = 0; }
    race.next = hit + 1; race.since = 0;
    out.push({ type: 'ring', ring: hit, of: N, racer: i });
    if (race.next >= N) {
      const best = race.time < race.best;
      out.push({ type: 'finish', time: race.time, best, before: race.best, racer: i });
      if (best) race.best = race.time;
      race.laps++; race.racer = -1; race.next = 0;
    }
  }
  return out;
}

// --- The academy's day -----------------------------------------------------------------------------------------------------

export type PeriodKind = 'sleep' | 'meal' | 'lesson' | 'free' | 'assembly';
/** A stretch of the school day: it starts at `from` (fraction of the day: 0 midnight, 0.5 noon) and runs to the next one. */
export interface Period { name: string; kind: PeriodKind; from: number }

/** The bell rings at every `from`. The last period runs round midnight to the first. */
export const TIMETABLE: readonly Period[] = [
  { name: 'Breakfast', kind: 'meal', from: 0.27 },
  { name: 'Morning lessons', kind: 'lesson', from: 0.34 },
  { name: 'Break', kind: 'free', from: 0.46 },
  { name: 'Lunch', kind: 'meal', from: 0.52 },
  { name: 'Afternoon lessons', kind: 'lesson', from: 0.6 },
  { name: 'Assembly', kind: 'assembly', from: 0.72 },
  { name: 'Dinner', kind: 'meal', from: 0.78 },
  { name: 'Evening', kind: 'free', from: 0.86 },
  { name: 'Lights out', kind: 'sleep', from: 0.94 },
];

const day = (t: number): number => ((t % 1) + 1) % 1;

/** Which period of `table` the time of day t falls in. */
export function periodAt(t: number, table: readonly Period[] = TIMETABLE): number {
  t = day(t);
  let at = table.length - 1;
  for (let i = 0; i < table.length; i++) if (t >= table[i]!.from) at = i;
  return at;
}

/** Fraction of a day until the next bell. */
export function untilBell(t: number, table: readonly Period[] = TIMETABLE): number {
  const next = table[(periodAt(t, table) + 1) % table.length]!.from;
  return day(next - day(t)) || 1;
}

/** Is it dark out (lanterns lit, bats about)? */
export const isNight = (t: number): boolean => { t = day(t); return t < 0.24 || t > 0.8; };

/** What a place in the castle is for: a seat to lounge or eat in, a pupil's place in a lesson, the teacher's, somebody's work, a broom in the air. */
export type StationRole = 'seat' | 'pupil' | 'teacher' | 'post' | 'hover';

const SEAT_SHARE: [RegExp, Record<PeriodKind, number>][] = [
  [/top table|dais/i, { sleep: 0, meal: 0.8, lesson: 0, free: 0.2, assembly: 0 }],
  [/assembly/i, { sleep: 0, meal: 0, lesson: 0.02, free: 0.04, assembly: 0.34 }],
  [/refectory/i, { sleep: 0.03, meal: 0.8, lesson: 0.07, free: 0.15, assembly: 0.03 }],
  [/hall of stars/i, { sleep: 0, meal: 0.03, lesson: 0.12, free: 0.15, assembly: 0.2 }],
  [/library/i, { sleep: 0.1, meal: 0.17, lesson: 0.42, free: 0.6, assembly: 0.17 }],
  [/staff/i, { sleep: 0.25, meal: 0.25, lesson: 0.25, free: 0.75, assembly: 0.25 }],
  [/snug/i, { sleep: 0.5, meal: 0.2, lesson: 0.2, free: 0.8, assembly: 0.2 }],
  [/guard/i, { sleep: 1, meal: 0.5, lesson: 0.5, free: 0.5, assembly: 0.5 }],
  [/cloister|court|garden|yard|lawn|glasshouse/i, { sleep: 0, meal: 0.2, lesson: 0.3, free: 0.7, assembly: 0.15 }],
];
const POST_SHARE: [RegExp, Record<PeriodKind, number>][] = [
  [/cook|scullion/i, { sleep: 0, meal: 1, lesson: 0.6, free: 0.4, assembly: 0.6 }],
  [/guard|porter|matron/i, { sleep: 1, meal: 1, lesson: 1, free: 1, assembly: 1 }],
  [/speaker/i, { sleep: 0, meal: 0, lesson: 0, free: 0, assembly: 1 }],
  [/master|coach/i, { sleep: 0, meal: 0, lesson: 1, free: 1, assembly: 0 }],
];
const DAYTIME: Record<PeriodKind, number> = { sleep: 0, meal: 0.5, lesson: 1, free: 1, assembly: 0.5 };

/** How full a room is in a kind of period, 0..1: the share of its places of that role that have somebody in them. */
export function stationShare(kind: PeriodKind, room: string, role: StationRole): number {
  if (role === 'teacher') return kind === 'lesson' ? 1 : 0;
  if (role === 'pupil') return kind === 'lesson' ? 0.62 : 0;
  if (role === 'hover') return kind === 'lesson' ? 1 : kind === 'free' ? 0.5 : 0;
  for (const [re, share] of role === 'post' ? POST_SHARE : SEAT_SHARE) if (re.test(room)) return share[kind];
  return role === 'post' ? DAYTIME[kind] : DAYTIME[kind] * 0.4;
}

/** A fixed throw of the dice for place i in period `salt`, 0..1: the same every time, different for every place and period. */
export function placeDice(i: number, salt: number): number {
  let h = (Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 7, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/**
 * Which places get a body. The castle has far more places with somebody "in" them than there are bodies to go round, so
 * only those near a hero are filled: of the places that are wanted, the `cap` nearest (a place already held counts as a
 * fifth nearer, so the cast does not flicker at the edge). Returns their indices, nearest first.
 */
export function castNearest(dist: ArrayLike<number>, wanted: ArrayLike<number | boolean>, held: ArrayLike<number | boolean>, cap: number): number[] {
  const pick: number[] = [];
  for (let i = 0; i < dist.length; i++) if (wanted[i]) pick.push(i);
  const key = (i: number): number => dist[i]! * (held[i] ? 0.8 : 1);
  pick.sort((a, b) => key(a) - key(b) || a - b);
  if (pick.length > cap) pick.length = Math.max(0, cap);
  return pick;
}

/** The next stop on a walk of n points: round and round a loop, there and back along anything else. Returns [stop, direction]. */
export function nextStop(at: number, dir: 1 | -1, n: number, loop: boolean): [number, 1 | -1] {
  if (n < 2) return [0, dir];
  if (loop) return [(((at + dir) % n) + n) % n, dir];
  if (at + dir < 0) return [1, 1];
  if (at + dir >= n) return [n - 2, -1];
  return [at + dir, dir];
}
