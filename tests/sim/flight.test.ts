import { describe, expect, it } from 'vitest';
import {
  RACE_PATIENCE, TIMETABLE, bankAngle, castNearest, cornerSpeed, gapAhead, isNight, junction, makePath, nearestS, newRace, nextStop, pathPos, pathTangent, pathTurn, periodAt, placeDice, stationShare, stepRace,
  stepRiders, throughHoop, untilBell, type Hoop, type PeriodKind, type RaceEvent, type RaceMove, type Rider, type Vec3,
} from '../../src/sim/flight';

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

describe('the ring race', () => {
  // Three hoops in a row along +z, each facing down the course.
  const hoops: Hoop[] = [0, 20, 40].map((z) => ({ x: 0, y: 10, z, yaw: 0, r: 3 }));
  const fly = (z0: number, z1: number, x = 0, y = 10): RaceMove => ({ riding: true, flying: true, ax: x, ay: y, az: z0, bx: x, by: y, bz: z1 });
  const idle: RaceMove = { riding: true, flying: true, ax: 50, ay: 10, az: 50, bx: 50, by: 10, bz: 50.1 };

  it('knows a pass through the hoop from a pass beside it, either way', () => {
    const h = hoops[0]!;
    expect(throughHoop(h, 0, 10, -1, 0, 10, 1)).toBe(true);
    expect(throughHoop(h, 1, 11, 1, 1, 11, -1)).toBe(true);
    expect(throughHoop(h, 5, 10, -1, 5, 10, 1)).toBe(false); // wide
    expect(throughHoop(h, 0, 10, -3, 0, 10, -1)).toBe(false); // never reached it
    expect(throughHoop(h, 3.2, 10, -1, 3.2, 10, 1)).toBe(true); // clipped the rim: forgiven
    // A hoop turned a quarter is crossed along x.
    expect(throughHoop({ ...h, yaw: Math.PI / 2 }, -1, 10, 0, 1, 10, 0)).toBe(true);
    expect(throughHoop({ ...h, yaw: Math.PI / 2 }, 2, 10, -1, 2, 10, 1)).toBe(false);
  });

  it('starts at the first hoop, counts them in order and stops the clock at the last', () => {
    const race = newRace(), seen: RaceEvent[] = [];
    const go = (m: RaceMove, dt = 0.5): void => { seen.push(...stepRace(race, hoops, dt, [m])); };
    go(fly(19, 21)); // the second hoop first: nothing
    expect(race.racer).toBe(-1);
    go(fly(-1, 1));
    expect(race).toMatchObject({ racer: 0, next: 1, time: 0 });
    go(fly(39, 41)); // skipping one does not count
    expect(race.next).toBe(1);
    go(fly(19, 21)); go(fly(39, 41));
    expect(seen.map((e) => e.type)).toEqual(['ring', 'ring', 'ring', 'finish']);
    const end = seen[3]!;
    expect(end.type === 'finish' && end.best && end.before === Infinity).toBe(true);
    expect(end.type === 'finish' && end.time).toBeCloseTo(1.5, 6);
    expect(race).toMatchObject({ racer: -1, next: 0, laps: 1 });
    expect(race.best).toBeCloseTo(1.5, 6);
    // A slower second lap is no best, and the best stands.
    seen.length = 0;
    go(fly(-1, 1)); go(idle, 5); go(fly(19, 21)); go(fly(39, 41));
    const again = seen.find((e) => e.type === 'finish')!;
    expect(again.type === 'finish' && !again.best && again.before).toBeCloseTo(1.5, 6);
    expect(race.best).toBeCloseTo(1.5, 6);
  });

  it('gives up on a racer who dawdles or gets off, and lets the first hoop be taken again', () => {
    const race = newRace();
    stepRace(race, hoops, 0.1, [fly(-1, 1)]);
    // Back through the first hoop a moment later: the clock starts again.
    for (let i = 0; i < 20; i++) stepRace(race, hoops, 0.1, [idle]);
    expect(race.time).toBeCloseTo(2, 6);
    expect(stepRace(race, hoops, 0.1, [fly(1, -1)])).toEqual([{ type: 'ring', ring: 0, of: 3, racer: 0 }]);
    expect(race.time).toBe(0);
    let out: RaceEvent[] = [];
    for (let t = 0; t < RACE_PATIENCE + 1 && !out.length; t += 0.5) out = stepRace(race, hoops, 0.5, [idle]);
    expect(out).toEqual([{ type: 'out', why: 'slow', racer: 0 }]);
    expect(race.racer).toBe(-1);
    stepRace(race, hoops, 0.1, [fly(-1, 1)]);
    expect(stepRace(race, hoops, 0.1, [{ ...idle, riding: false, flying: false }])).toEqual([{ type: 'out', why: 'left', racer: 0 }]);
  });

  it('keeps the course for whoever started: the other flyer cannot take their hoops', () => {
    const race = newRace();
    stepRace(race, hoops, 0.1, [idle, fly(-1, 1)]);
    expect(race.racer).toBe(1);
    stepRace(race, hoops, 0.1, [fly(19, 21), idle]);
    expect(race.next).toBe(1);
    stepRace(race, hoops, 0.1, [idle, fly(19, 21)]);
    expect(race.next).toBe(2);
    expect(stepRace(newRace(), [], 0.1, [fly(-1, 1)])).toEqual([]);
  });
});

describe('the school day', () => {
  it('has a period for every moment and rings the bell between them', () => {
    for (let i = 1; i < TIMETABLE.length; i++) expect(TIMETABLE[i]!.from).toBeGreaterThan(TIMETABLE[i - 1]!.from);
    for (let t = 0; t < 1; t += 0.001) expect(TIMETABLE[periodAt(t)]).toBeDefined();
    TIMETABLE.forEach((p, i) => {
      expect(periodAt(p.from + 1e-6)).toBe(i);
      expect(periodAt(p.from - 1e-6)).toBe((i + TIMETABLE.length - 1) % TIMETABLE.length);
    });
    // Round midnight it is still last night's last period; times outside 0..1 wrap.
    expect(periodAt(0.01)).toBe(TIMETABLE.length - 1);
    expect(periodAt(1.4)).toBe(periodAt(0.4));
    expect(periodAt(-0.6)).toBe(periodAt(0.4));
    expect(TIMETABLE[periodAt(0.4)]!.kind).toBe('lesson'); // the game opens mid-morning
    expect(untilBell(0.4)).toBeCloseTo(0.06, 6);
    expect(untilBell(0.97)).toBeCloseTo(0.3, 6);
    expect(isNight(0.02) && isNight(0.9) && !isNight(0.5)).toBe(true);
  });

  it('fills the rooms a period is for and empties the others', () => {
    expect(stationShare('lesson', 'Knacks', 'teacher')).toBe(1);
    expect(stationShare('meal', 'Knacks', 'teacher')).toBe(0);
    expect(stationShare('lesson', 'Knacks', 'pupil')).toBeGreaterThan(0.5);
    expect(stationShare('free', 'Knacks', 'pupil')).toBe(0);
    expect(stationShare('meal', 'Refectory', 'seat')).toBeGreaterThan(stationShare('lesson', 'Refectory', 'seat') * 3);
    expect(stationShare('assembly', 'Assembly Hall', 'seat')).toBeGreaterThan(stationShare('lesson', 'Assembly Hall', 'seat') * 5);
    expect(stationShare('free', 'Cloister', 'seat')).toBeGreaterThan(stationShare('lesson', 'Cloister', 'seat'));
    expect(stationShare('meal', 'Cook', 'post')).toBe(1);
    expect(stationShare('sleep', 'Cook', 'post')).toBe(0);
    expect(stationShare('sleep', 'Undercroft guard', 'post')).toBe(1);
    expect(stationShare('assembly', 'Assembly speaker', 'post')).toBe(1);
    expect(stationShare('lesson', 'Assembly speaker', 'post')).toBe(0);
    expect(stationShare('lesson', 'Broom lawn', 'hover')).toBe(1);
    // A room nobody has heard of still gets somebody by day and nobody at night.
    expect(stationShare('free', 'Orangery', 'seat')).toBeGreaterThan(0);
    expect(stationShare('sleep', 'Orangery', 'seat')).toBe(0);
    for (const kind of ['sleep', 'meal', 'lesson', 'free', 'assembly'] as PeriodKind[]) for (const room of ['Refectory', 'Library', 'Cook', 'x']) for (const role of ['seat', 'post', 'pupil', 'teacher', 'hover'] as const) {
      const s = stationShare(kind, room, role);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThanOrEqual(1);
    }
  });

  it('throws the same dice for a place every time, and fair ones', () => {
    expect(placeDice(17, 3)).toBe(placeDice(17, 3));
    expect(placeDice(17, 3)).not.toBe(placeDice(17, 4));
    expect(placeDice(17, 3)).not.toBe(placeDice(18, 3));
    for (let salt = 0; salt < 9; salt++) {
      let under = 0;
      for (let i = 0; i < 400; i++) { const d = placeDice(i, salt); expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThan(1); if (d < 0.45) under++; }
      expect(under).toBeGreaterThan(400 * 0.36);
      expect(under).toBeLessThan(400 * 0.54);
    }
  });

  it('casts the nearest wanted places, no more than there are bodies, and holds on to the ones it has', () => {
    const dist = [50, 10, 30, 20, 40, 5], wanted = [1, 1, 1, 1, 1, 0], none = [0, 0, 0, 0, 0, 0];
    expect(castNearest(dist, wanted, none, 3)).toEqual([1, 3, 2]);
    expect(castNearest(dist, wanted, none, 99)).toEqual([1, 3, 2, 4, 0]);
    expect(castNearest(dist, wanted, none, 0)).toEqual([]);
    // Place 4 (40 m) is held: it counts as 32 m, not enough to beat 30; place 0 at 50 held counts as 40 and loses too.
    expect(castNearest(dist, wanted, [0, 0, 0, 0, 1, 0], 3)).toEqual([1, 3, 2]);
    expect(castNearest([50, 10, 36, 20, 40, 5], wanted, [0, 0, 0, 0, 1, 0], 3)).toEqual([1, 3, 4]);
  });

  it('walks a loop round and a line there and back', () => {
    expect(nextStop(3, 1, 4, true)).toEqual([0, 1]);
    expect(nextStop(0, -1, 4, true)).toEqual([3, -1]);
    expect(nextStop(3, 1, 4, false)).toEqual([2, -1]);
    expect(nextStop(0, -1, 4, false)).toEqual([1, 1]);
    expect(nextStop(1, 1, 4, false)).toEqual([2, 1]);
    expect(nextStop(1, 1, 2, false)).toEqual([0, -1]);
    expect(nextStop(0, 1, 1, false)).toEqual([0, 1]);
    // There and back along a line of five visits every stop.
    let at = 0, dir: 1 | -1 = 1;
    const seen: number[] = [];
    for (let i = 0; i < 8; i++) { [at, dir] = nextStop(at, dir, 5, false); seen.push(at); }
    expect(seen).toEqual([1, 2, 3, 4, 3, 2, 1, 0]);
  });
});
