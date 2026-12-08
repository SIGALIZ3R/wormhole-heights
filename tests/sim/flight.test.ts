import { describe, expect, it } from 'vitest';
import { bankAngle, cornerSpeed, gapAhead, junction, makePath, nearestS, pathPos, pathTangent, pathTurn, stepRiders, type Rider, type Vec3 } from '../../src/sim/flight';

/** An uneven, hilly loop: nothing like a circle, so nothing passes by symmetry. */
const LOOP: Vec3[] = [[0, 90, 60], [48, 96, 40], [70, 88, -5], [40, 100, -55], [-10, 104, -62], [-62, 92, -30], [-58, 86, 28], [-22, 95, 44]];
/** A flat circle whose yaw grows as it goes (starts at +z, heads toward +x... seen from above it runs clockwise), so every bend is a left turn by the game's yaw convention. */
const circle = (r: number, n = 12, dir = 1): Vec3[] => Array.from({ length: n }, (_, i): Vec3 => { const a = (dir * i * Math.PI * 2) / n; return [-Math.cos(a) * r, 80, Math.sin(a) * r]; });
const dist = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('flight path', () => {
  const p = makePath(LOOP);

  it('passes through every waypoint, at the arc length it says', () => {
    expect(p.knots).toHaveLength(LOOP.length);
    LOOP.forEach((w, i) => expect(dist(pathPos(p, p.knots[i]!), w)).toBeLessThan(1e-6));
    for (let i = 1; i < p.knots.length; i++) expect(p.knots[i]!).toBeGreaterThan(p.knots[i - 1]!);
  });

  it('is closed: any number of laps lands on the same spot', () => {
    expect(p.length).toBeGreaterThan(300);
    for (const s of [0, 17.3, 140, p.length - 0.01]) {
      expect(dist(pathPos(p, s), pathPos(p, s + p.length))).toBeLessThan(1e-6);
      expect(dist(pathPos(p, s), pathPos(p, s - 3 * p.length))).toBeLessThan(1e-6);
    }
    expect(dist(pathPos(p, p.length - 0.01), pathPos(p, 0))).toBeLessThan(0.02);
  });

  it('is continuous in position and heading all the way round, the seam included', () => {
    const step = 0.25;
    let prev = pathPos(p, -step), prevT = pathTangent(p, -step);
    for (let s = 0; s <= p.length + step; s += step) {
      const q = pathPos(p, s), t = pathTangent(p, s);
      expect(dist(q, prev)).toBeLessThan(step * 1.05);
      expect(Math.hypot(t[0], t[1], t[2])).toBeCloseTo(1, 6);
      expect(t[0] * prevT[0] + t[1] * prevT[1] + t[2] * prevT[2]).toBeGreaterThan(0.995);
      prev = q; prevT = t;
    }
  });

  it('steps evenly by arc length', () => {
    const step = 1.5;
    for (let s = 0; s < p.length; s += step) {
      const d = dist(pathPos(p, s), pathPos(p, s + step));
      expect(d).toBeGreaterThan(step * 0.99);
      expect(d).toBeLessThan(step * 1.01);
    }
  });

  it('drops repeated waypoints and refuses a loop of two', () => {
    const q = makePath([...LOOP.slice(0, 3), LOOP[2]!, ...LOOP.slice(3), LOOP[0]!]);
    expect(q.pts).toHaveLength(LOOP.length);
    expect(q.length).toBeCloseTo(p.length, 6);
    expect(() => makePath([[0, 0, 0], [1, 0, 0]])).toThrow();
  });

  it('finds the nearest point of a loop', () => {
    const w = LOOP[3]!;
    expect(Math.abs(nearestS(p, w[0], w[1] + 4, w[2], 0.5) - p.knots[3]!)).toBeLessThan(2);
  });
});

describe('banking', () => {
  it('leans into left and right turns the right way', () => {
    const left = makePath(circle(50)), right = makePath(circle(50, 12, -1));
    for (let s = 0; s < left.length; s += 7) {
      // Yaw grows round the first circle: a left turn, so the turn rate is positive and the roll negative.
      const t0 = pathTangent(left, s), t1 = pathTangent(left, s + 1);
      expect(Math.sin(Math.atan2(t1[0], t1[2]) - Math.atan2(t0[0], t0[2]))).toBeGreaterThan(0);
      expect(pathTurn(left, s)).toBeCloseTo(1 / 50, 2);
      expect(bankAngle(pathTurn(left, s), 14)).toBeLessThan(-0.2);
      expect(pathTurn(right, s)).toBeCloseTo(-1 / 50, 2);
      expect(bankAngle(pathTurn(right, s), 14)).toBeGreaterThan(0.2);
    }
  });

  it('is level on a straight, steeper when faster, and never past its limit', () => {
    expect(bankAngle(0, 20)).toBeCloseTo(0, 9);
    expect(Math.abs(bankAngle(0.02, 18))).toBeGreaterThan(Math.abs(bankAngle(0.02, 9)));
    expect(bankAngle(5, 30)).toBe(-0.9);
    expect(bankAngle(-5, 30)).toBe(0.9);
  });

  it('eases off for a tight corner before reaching it', () => {
    // A long stadium: two straights joined by tight ends.
    const p = makePath([[-80, 80, 10], [-40, 80, 10], [0, 80, 10], [40, 80, 10], [80, 80, 10], [90, 80, 0], [80, 80, -10], [40, 80, -10], [0, 80, -10], [-40, 80, -10], [-80, 80, -10], [-90, 80, 0]]);
    const mid = p.knots[2]!, bend = p.knots[5]!;
    expect(cornerSpeed(p, mid, 18)).toBeGreaterThan(17);
    expect(cornerSpeed(p, bend, 18)).toBeLessThan(12);
    expect(cornerSpeed(p, bend - 10, 18)).toBeLessThan(14);
    expect(cornerSpeed(p, bend, 18)).toBeGreaterThanOrEqual(18 * 0.45);
  });
});

describe('riders', () => {
  it('two on one loop keep their spacing for five minutes, the faster one behind', () => {
    const p = makePath(LOOP);
    const slow: Rider = { s: 40, v: 0, cruise: 11 }, fast: Rider = { s: 0, v: 0, cruise: 17 };
    const riders = [fast, slow], dt = 1 / 60;
    let min = Infinity, flown = 0, slowed = false;
    for (let i = 0; i < 5 * 60 * 60; i++) {
      stepRiders(p, riders, dt);
      flown += fast.v * dt;
      const { gap, lead } = gapAhead(p, riders, 0);
      expect(lead).toBe(slow);
      min = Math.min(min, gap);
      if (i > 1200 && fast.v < 13) slowed = true;
      expect(fast.v).toBeGreaterThanOrEqual(0);
      expect(fast.v).toBeLessThanOrEqual(17 + 1e-9);
    }
    expect(min).toBeGreaterThan(7);
    // It never got past (a pass would show as the gap collapsing to nothing), it settled in behind, and both kept flying.
    expect(gapAhead(p, riders, 0).gap).toBeLessThan(30);
    expect(slowed).toBe(true);
    expect(flown).toBeGreaterThan(5 * 60 * 7);
  });

  it('a rider alone holds its cruise on the straights and has no one ahead', () => {
    const p = makePath(circle(120, 16));
    const r: Rider = { s: 0, v: 0, cruise: 12 };
    for (let i = 0; i < 600; i++) stepRiders(p, [r], 1 / 60);
    expect(r.v).toBeCloseTo(12, 3);
    expect(gapAhead(p, [r], 0).lead).toBeNull();
  });

  it('eight riders of mixed pace never touch', () => {
    const p = makePath(LOOP);
    const riders: Rider[] = Array.from({ length: 8 }, (_, i) => ({ s: (i * p.length) / 8, v: 0, cruise: 10 + ((i * 5) % 8) }));
    let min = Infinity;
    for (let i = 0; i < 3 * 60 * 60; i++) {
      stepRiders(p, riders, 1 / 60);
      for (let k = 0; k < riders.length; k++) min = Math.min(min, gapAhead(p, riders, k).gap);
    }
    expect(min).toBeGreaterThan(6);
  });
});

describe('junction', () => {
  it('finds where two loops come close heading the same way, and nothing when they are far apart', () => {
    const a = makePath(circle(50)), b = makePath(circle(50).map(([x, y, z]): Vec3 => [x + 108, y + 3, z]));
    // Same sense of rotation side by side: at the touching point they fly in opposite directions, so no swerve there.
    expect(junction(a, b, 12)).toBeNull();
    const c = makePath(circle(50, 12, -1).map(([x, y, z]): Vec3 => [x + 108, y + 3, z]));
    const j = junction(a, c, 12)!;
    expect(j.dist).toBeLessThan(12);
    expect(dist(pathPos(a, j.sa), pathPos(c, j.sb))).toBeCloseTo(j.dist, 6);
    const ta = pathTangent(a, j.sa), tc = pathTangent(c, j.sb);
    expect(ta[0] * tc[0] + ta[1] * tc[1] + ta[2] * tc[2]).toBeGreaterThan(0.35);
    expect(junction(a, makePath(circle(50).map(([x, y, z]): Vec3 => [x + 400, y, z])))).toBeNull();
  });
});
