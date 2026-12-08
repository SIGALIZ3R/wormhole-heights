import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { LANE_OFF, ROADS, Traffic, along, buildLanes, type Car, type CarSpec, type InTheWay } from '../../src/sim/traffic';

const CAR: CarSpec = { len: 4.2, wide: 1.9, high: 1.5, bus: false, pace: 1 };
const BUS: CarSpec = { len: 8.3, wide: 2.5, high: 3.1, bus: true, pace: 0.8 };
const HERO: InTheWay = { x: 0, y: 0, z: 0, r: 0.4, h: 1.8, riding: false };

/** How far a point is from the nearest street's centre line (Infinity off the ends), and whether it is inside a junction box. */
function offCentre(x: number, z: number): number {
  let best = Infinity;
  for (const s of ROADS) {
    const t = s.axis === 'x' ? x : z, o = Math.abs((s.axis === 'x' ? z : x) - s.at);
    if (t > s.a - 14 && t < s.b + 14) best = Math.min(best, o);
  }
  return best;
}

/** Do two cars' boxes overlap? Separating axes of two oriented rectangles, shrunk a touch so brushing mirrors do not count. */
function overlap(a: Car, b: Car): boolean {
  const axes = [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2];
  for (const ang of axes) {
    const ax = Math.sin(ang), az = Math.cos(ang);
    const half = (c: Car): number => Math.abs(Math.sin(c.yaw) * ax + Math.cos(c.yaw) * az) * (c.spec.len / 2 - 0.15) + Math.abs(Math.cos(c.yaw) * ax - Math.sin(c.yaw) * az) * (c.spec.wide / 2 - 0.15);
    if (Math.abs((b.x - a.x) * ax + (b.z - a.z) * az) > half(a) + half(b)) return false;
  }
  return true;
}

describe('lane net', () => {
  const net = buildLanes();
  it('gives every edge somewhere to go, and every lane a way back', () => {
    expect(net.edges.length).toBeGreaterThan(100);
    for (const e of net.edges) {
      expect(e.next.length, `edge ${e.id} (${e.kind})`).toBeGreaterThan(0);
      expect(e.len).toBeGreaterThan(1);
      for (const n of e.next) {
        const m = net.edges[n];
        expect(Math.hypot(m.pts[0] - e.pts[e.pts.length - 2], m.pts[1] - e.pts[e.pts.length - 1]), `${e.kind} ${e.id} -> ${m.kind} ${m.id}`).toBeLessThan(0.05);
      }
    }
    // From any lane every other lane can be reached.
    const seen = new Set<number>([0]), todo = [0];
    while (todo.length) for (const n of net.edges[todo.pop()!].next) if (!seen.has(n)) { seen.add(n); todo.push(n); }
    expect(seen.size).toBe(net.edges.length);
  });
  it('keeps traffic on the right', () => {
    const P = [0, 0, 0, 0];
    for (const e of net.edges) {
      if (e.kind !== 'lane') continue;
      along(e, e.len / 2, P);
      // The centre line is LANE_OFF to the left of the heading: left of (dx, dz) is (dz, -dx).
      expect(offCentre(P[0] + P[3] * LANE_OFF, P[1] - P[2] * LANE_OFF)).toBeLessThan(0.01);
    }
  });
  it('finds the bus stops beside its lanes', () => {
    const e = net.edges.find((l) => l.kind === 'lane' && l.len > 60)!, P = [0, 0, 0, 0];
    along(e, 30, P);
    // 3.4 m to the right of the lane: right of (dx, dz) is (-dz, dx).
    const withStops = buildLanes(ROADS, [{ x: P[0] - P[3] * 3.4, z: P[1] + P[2] * 3.4, yaw: 0 }]);
    expect(withStops.edges.reduce((n, l) => n + l.stops.length, 0)).toBe(1);
    expect(withStops.edges[e.id].stops[0]).toBeCloseTo(30, 3);
  });
});

describe('traffic', () => {
  it('stays in lane, never overlaps and keeps moving over ten minutes', () => {
    const t = new Traffic(buildLanes(), new Rng(7));
    for (let i = 0; i < 28; i++) t.add(i % 9 === 0 ? BUS : CAR);
    const start = t.cars.map((c) => ({ x: c.x, z: c.z })), moved = t.cars.map(() => 0);
    const dt = 1 / 30;
    let worst = 0, hits = 0, relocated = 0;
    for (let step = 0; step < 600 * 30; step++) {
      // No heroes: everything is simulated only if within range, so put one far overhead of everything.
      const ev = t.step(dt, [{ ...HERO, y: 500 }], [], 2000);
      relocated += ev.filter((e) => e.type === 'moved').length;
      t.cars.forEach((c, i) => { moved[i] += c.v * dt; });
      if (step % 6) continue;
      for (const c of t.cars) worst = Math.max(worst, offCentre(c.x, c.z));
      for (let i = 0; i < t.cars.length; i++) for (let j = i + 1; j < t.cars.length; j++) if (overlap(t.cars[i], t.cars[j])) hits++;
    }
    // Road half-width is 4.5 (turning circles 10.5): a car's centre never gets near the kerb.
    expect(worst).toBeLessThan(7.2);
    expect(hits).toBe(0);
    expect(relocated).toBeLessThan(6);
    for (let i = 0; i < moved.length; i++) expect(moved[i], `car ${i} from ${start[i].x},${start[i].z}`).toBeGreaterThan(900);
  });

  it('stops for somebody standing in the lane, honks, then goes round', () => {
    const t = new Traffic(buildLanes(), new Rng(3)), car = t.add(CAR);
    const P = [0, 0, 0, 0], e = t.net.edges.find((l) => l.kind === 'lane' && l.len > 90)!;
    car.edge = e.id; car.s = 6; car.next = car.next2 = -1; car.prev = -1;
    along(e, 40, P);
    const hero: InTheWay = { ...HERO, x: P[0], z: P[1] };
    let honks = 0, closest = Infinity, stopped = false;
    for (let i = 0; i < 30 * 30; i++) {
      for (const ev of t.step(1 / 30, [hero], [])) if (ev.type === 'honk') honks++;
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), ahead = (hero.x - car.x) * fx + (hero.z - car.z) * fz, side = Math.abs((hero.x - car.x) * -fz + (hero.z - car.z) * fx);
      if (Math.abs(ahead) < CAR.len / 2 + hero.r) closest = Math.min(closest, side);
      if (car.v === 0 && ahead > 0 && ahead < 8) stopped = true;
    }
    expect(stopped).toBe(true);
    expect(honks).toBeGreaterThan(0);
    // It went past, and not through.
    expect(car.edge !== e.id || car.s > 48).toBe(true);
    expect(closest).toBeGreaterThan(CAR.wide / 2 + hero.r);
  });

  it('stops for a pedestrian in the road and waits until they are gone', () => {
    const t = new Traffic(buildLanes(), new Rng(5)), car = t.add(CAR), P = [0, 0, 0, 0];
    const e = t.net.edges.find((l) => l.kind === 'lane' && l.len > 90)!;
    car.edge = e.id; car.s = 6; car.next = car.next2 = -1; car.prev = -1;
    along(e, 45, P);
    const walker = { body: { x: P[0], y: 0, z: P[1], r: 0.34 }, dead: false };
    for (let i = 0; i < 20 * 30; i++) t.step(1 / 30, [{ ...HERO, y: 500 }], [walker], 2000);
    expect(car.v).toBe(0);
    expect(car.s).toBeGreaterThan(30);
    expect(car.s + CAR.len / 2).toBeLessThan(45 - 0.34);
    walker.dead = true;
    for (let i = 0; i < 6 * 30; i++) t.step(1 / 30, [{ ...HERO, y: 500 }], [walker], 2000);
    expect(car.edge !== e.id || car.s > 50).toBe(true);
  });

  it('is destroyed by enough damage and comes back whole, away from the heroes', () => {
    const t = new Traffic(buildLanes(), new Rng(9)), car = t.add(CAR);
    expect(t.hurt(car, 60)).toBe(false);
    expect(t.hurt(car, 60)).toBe(true);
    expect(car.gone).toBeGreaterThan(0);
    const hero: InTheWay = { ...HERO, x: car.x, z: car.z };
    let back = false;
    for (let i = 0; i < 60 * 30 && !back; i++) back = t.step(1 / 30, [hero], []).some((ev) => ev.type === 'moved');
    expect(back).toBe(true);
    expect(car.health).toBe(100);
    expect(Math.hypot(car.x - hero.x, car.z - hero.z)).toBeGreaterThan(90);
  });

  it('a bus pulls in at its stop and waits there', () => {
    const lanes = buildLanes(), e0 = lanes.edges.find((l) => l.kind === 'lane' && l.len > 90)!, P = [0, 0, 0, 0];
    along(e0, 50, P);
    const net = buildLanes(ROADS, [{ x: P[0] - P[3] * 3.4, z: P[1] + P[2] * 3.4, yaw: 0 }]), e = net.edges[e0.id];
    expect(e.stops.length).toBe(1);
    const t = new Traffic(net, new Rng(2)), bus = t.add(BUS);
    bus.edge = e.id; bus.s = 8; bus.next = bus.next2 = -1; bus.prev = -1;
    let dwelt = 0, lat = 0;
    for (let i = 0; i < 40 * 30; i++) { t.step(1 / 30, [{ ...HERO, y: 500 }], [], 2000); if (bus.dwell > 0) { dwelt += 1 / 30; lat = Math.max(lat, bus.lat); } }
    expect(dwelt).toBeGreaterThan(3.5);
    expect(lat).toBeGreaterThan(1.2);
    expect(bus.edge !== e.id || bus.s > 60).toBe(true);
  });
});
