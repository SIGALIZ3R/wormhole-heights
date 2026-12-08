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
