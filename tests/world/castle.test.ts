import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT, moveBody, raycast, type Body } from '../../src/sim/collide';
import { BODY_SIZE } from '../../src/sim/player';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { CASTLE, buildCastle } from '../../src/world/castle';
import { BOUNDS, CRAG, CRAG_ROAD, FIELD, groundHeight } from '../../src/world/terrain';

const blocks = buildCastle();
const index = new BlockIndex(blocks, 4);
const R = BODY_SIZE.bram.r, TALL = BODY_SIZE.bram.h;
/** Castle frame (x east, z south of the summit's centre, y above the plateau) to world. */
const wx = (x: number): number => CRAG.x + x, wz = (z: number): number => CRAG.z + z, TOP = CRAG.h;

/** The solid blocks a body standing with its feet at (x, y, z) would be inside of, or would be lifted by. */
function inTheWay(x: number, y: number, z: number): Block[] {
  const hit: Block[] = [];
  index.query(x - R, x + R, z - R, z + R, (s) => {
    if (Math.abs(x - s.x) < s.w / 2 + R - 1e-3 && Math.abs(z - s.z) < s.d / 2 + R - 1e-3 && s.y + s.h / 2 > y + 0.02 && s.y - s.h / 2 < y + TALL) hit.push(s);
  });
  return hit;
}

/** Blocks drawn at any distance (neither `inside` nor `detail`): the part of the castle the town pays for. */
const STRUCTURE_BUDGET = 4700;

const say = (s: Block): string => `${s.shape ?? 'box'} ${s.w.toFixed(2)}x${s.h.toFixed(2)}x${s.d.toFixed(2)} at ${(s.x - CRAG.x).toFixed(2)},${(s.y - s.h / 2 - TOP).toFixed(2)},${(s.z - CRAG.z).toFixed(2)} (castle frame)`;

/** Walks a body in a straight line with the game's own collision; returns where it ended up and whether a wall stopped it. */
function walkTo(b: Body, x: number, z: number): boolean {
  for (let guard = 0; guard < 4000; guard++) {
    const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz);
    if (d < 0.02) return true;
    const step = Math.min(0.1, d);
    b.vx = (dx / d) * step; b.vz = (dz / d) * step; b.vy = 0;
    if (moveBody(b, 1, index, groundHeight).hitWall || !b.grounded) return false;
  }
  return false;
}

const body = (x: number, y: number, z: number): Body => ({ x, y, z, vx: 0, vy: 0, vz: 0, r: R, h: TALL, grounded: true });

/**
 * Everywhere Bram can walk to from `start` without jumping or dropping: a flood fill over a 0.25 m grid in which every
 * move between neighbouring cells is made with moveBody, so stairs, doors and head room are judged exactly as in play.
 * Returns the places reached as [x, y, z] in the castle's frame.
 */
function reach(start: { x: number; y: number; z: number }): { x: number; y: number; z: number }[] {
  const CELL = 0.25, X0 = wx(-128), Z0 = wz(-162), NX = 230 * 4, NZ = 236 * 4;
  const seen = new Set<number>(), found: { x: number; y: number; z: number }[] = [];
  const key = (i: number, j: number, y: number): number => (Math.round(y / 0.2) + 50) * NX * NZ + j * NX + i;
  const i0 = Math.round((start.x - X0) / CELL), j0 = Math.round((start.z - Z0) / CELL);
  const stack: [number, number, number][] = [[i0, j0, start.y]];
  seen.add(key(i0, j0, start.y));
  while (stack.length) {
    const [i, j, y] = stack.pop()!;
    found.push({ x: X0 + i * CELL - CRAG.x, y: y - TOP, z: Z0 + j * CELL - CRAG.z });
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ) continue;
      // Out over the bridge the flood keeps to the bridge and the gate rock: the open mountainside is not the castle.
      const fx = X0 + ni * CELL - CRAG.x, fz = Z0 + nj * CELL - CRAG.z;
      if (fz > 20 && (Math.abs(fx) > 12 || fz > 70)) continue;
      const b = body(X0 + i * CELL, y, Z0 + j * CELL);
      let ok = true;
      for (let s = 0; s < 2 && ok; s++) {
        b.vx = di * CELL / 2; b.vz = dj * CELL / 2; b.vy = 0;
        const res = moveBody(b, 1, index, groundHeight);
        ok = !res.hitWall && b.grounded;
      }
      if (!ok) continue;
      const k = key(ni, nj, b.y);
      if (seen.has(k)) continue;
      seen.add(k);
      stack.push([ni, nj, b.y]);
    }
  }
  return found;
}

describe('Thistlewick Academy', () => {
  it('stays inside its budget of blocks and inside the world', () => {
    expect(blocks.length).toBeGreaterThan(9000);
    // Raised on purpose for the upper ward and the great keep. What the town pays for is the first number: blocks that are
    // drawn at any distance. Everything else is interiors (drawn within 48 m) and outdoor clutter (within 105 m).
    expect(blocks.filter((b) => !b.inside && !b.detail).length).toBeLessThanOrEqual(STRUCTURE_BUDGET);
    expect(blocks.length).toBeLessThanOrEqual(17500);
    for (const b of blocks) {
      expect([b.x, b.y, b.z, b.w, b.h, b.d].every(Number.isFinite) && b.w > 0 && b.h > 0 && b.d > 0, say(b)).toBe(true);
      expect(b.x - b.w / 2 >= BOUNDS.minX && b.x + b.w / 2 <= BOUNDS.maxX && b.z - b.d / 2 >= BOUNDS.minZ && b.z + b.d / 2 <= BOUNDS.maxZ, say(b)).toBe(true);
    }
    // The spire stands more than twice as high as the old clock tower did (56 m).
    const top = blocks.reduce((m, b) => Math.max(m, b.y + b.h / 2), 0) - TOP;
    expect(top).toBeGreaterThan(120);
    expect(top).toBeLessThanOrEqual(134);
    // And the walls enclose more than three times the ground they used to (115 m by 95 m).
    const solid = blocks.filter((b) => !b.ghost && b.h > 6 && b.y - b.h / 2 < TOP + 1 && Math.abs(b.x - CRAG.x) < 100 && b.z < CRAG.z + 24);
    const wide = Math.max(...solid.map((b) => b.x + b.w / 2)) - Math.min(...solid.map((b) => b.x - b.w / 2));
    const deep = Math.max(...solid.map((b) => b.z + b.d / 2)) - Math.min(...solid.map((b) => b.z - b.d / 2));
    expect(wide * deep).toBeGreaterThan(3 * 115 * 95);
  });

  it('can be walked: from the gate to the refectory, the library, the cloister and every tower top', () => {
    const got = reach(CASTLE.arrive);
    const inBox = (x0: number, x1: number, z0: number, z1: number, y: number): number => got.filter((p) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1 && Math.abs(p.y - y) < (y === 4.5 ? 4 : 0.15)).length;
    const rooms: [string, number, number, number, number, number][] = [
      ['refectory', -49, -12, 3, 18, 0], ['top table dais', -55, -50, 3, 18, 0.4], ["minstrels' balcony", -33, -25, 2.4, 4.4, 6],
      ['entrance hall', -24, -12, -17, 0, 0], ['entrance hall gallery', -31, -11, -18, -14, 6], ['kitchens', -54, -34, -17, 0, 0],
      ['library', -54, -28, -52, -20, 0], ['library gallery', -55, -52, -50, -22, 6],
      ['cloister garth', -20, 10, -47, -25, 0], ['cloister walk', -25, -23, -50, -22, 0],
      ['soup school', -9, 4, -81, -63, 0], ['classroom', -9, 4, -81, -63, 4.8], ['crystal room', -9, 4, -81, -63, 9.6], ['staff room', -9, 4, -81, -63, 14.4],
      ["provost's study", -9, 4, -81, -63, 19.2], ['keep roof', -10, 4, -82, -62, 24],
      ['dormitory snug', -58, -53, -78, -68, 0], ['top dormitory', -58, -53, -78, -68, 14.4],
      ['pendulum hall', 50, 58, -77, -69, 0], ['astronomy room', 50, 58, -77, -69, 38.4], ['astronomy tower roof', 50, 58, -77, -69, 43.2],
      ['south wall-walk', 12, 38, 17.5, 19.5, 9], ['east wall-walk', 56.5, 58.5, -60, 10, 9], ['north wall-walk', 14, 46, -77.5, -75.5, 9], ['north-west wall-walk', -44, -14, -77.5, -75.5, 9],
      ['broom shed', 14, 24, 12.2, 16.8, 0], ['greenhouse', 37, 53, 3, 9, 0], ['second greenhouse', 37, 53, -9, -3, 0], ['heart of the maze', 36, 40, -39, -35, 0], ['graveyard', 21, 37, -70, -62, 0],
      ['bridge', -3, 3, 26, 52, 0.05], ['gate rock', -8, 8, 57, 66, 0],
      // The upper ward and everything on it.
      ['upper court', -20, 20, -99, -86, 9], ['north rampart walk', -60, 60, -153.4, -150.2, 9], ['lane west of the keep', -36, -31.5, -146, -106, 9], ['lane east of the keep', 31.5, 41, -146, -118, 9],
      ['north outer wall-walk', 72, 84, -156, -153.6, 9], ['east outer wall-walk', 91.8, 94, -140, -40, 9], ['west outer wall-walk', -94, -91.8, -126, -40, 9],
      ['south-east wall-walk', 67, 85, -31.2, -29.2, 9], ['south-west wall-walk', -85, -67, -31.2, -29.2, 9],
      ['viaduct', -110, -72, -133.8, -130.8, 9], ['owl post room', -122, -119.2, -134, -126.5, 9], ['owl roost', -122, -119.2, -134, -126.5, 9 + 2 * 4.8], ['owl loft', -122, -119.2, -134, -126.5, 9 + 5 * 4.8],
      ['covered bridge', -2.3, 2.3, -101, -85, 24], ['old keep roof by the bridge', -3, 3, -83.5, -80, 24],
      ['stair hall', -15, 15, -119, -105, 9], ['first landing', -5, 5, -136.4, -131.8, 9 + (14 * 15) / 36], ['west upper landing', -15.5, -12.5, -136.4, -131.8, 9 + (22 * 15) / 36], ['east upper landing', 12.5, 15.5, -136.4, -131.8, 9 + (22 * 15) / 36],
      ['keep gallery', -15, 15, -109, -105, 24], ['apse of the founder', -15, 15, -147.5, -138, 9],
      ['armoury', -27, -18, -125, -105, 9], ['trophy room', -27, -18, -147, -127, 9], ['charms classroom', 18, 27, -125, -105, 9], ['alchemy laboratory', 18, 27, -147, -127, 9],
      ['long gallery', -27, -18, -147, -105, 24], ['senior snug', 17.5, 22.5, -125, -105, 24], ['infirmary', 18, 27, -147, -127, 24],
      ['hall of stars', -27, 22, -147, -105, 33.6], ['great keep roof', -27, 22, -147, -105, 43.2], ["ringers' room", -7, 2, -133, -119, 43.2], ['belfry', -7, 2, -133, -119, 72],
      ['assembly hall', -62, -44, -137, -106, 9], ['assembly dais', -62, -44, -144, -138, 9.4], ['bestiary', 44, 57, -144, -118, 9],
      // The side terraces, by the two posterns and by the stairs from the upper ward.
      ['physic garden', 60, 75, -84, -34, 0], ['glasshouse', 79, 87, -87, -47, 0], ['paddock', 78, 90, -145, -125, 0], ['east terrace stair', 71, 75, -112, -96, 4.5],
      ['training yard', -75, -60, -84, -34, 0], ['duelling piste', -83.5, -79.5, -83, -53, 0.4], ['broom lawn', -90, -77, -126, -100, 0], ["quartermaster's store", -65.5, -60.5, -53.5, -46.5, 0],
      // Under the upper court.
      ['guard room', 3.5, 14, -91.5, -85, 0], ['cell corridor', -15.5, 2.5, -87.8, -85.2, 0], ['the open cell', -6, -2, -91.6, -88.4, 0], ['vault antechamber', 3.5, 14, -100, -92.5, 0], ['vault', -24, 2.5, -100, -92.5, 0], ["smugglers' den", -24, -16.5, -87.8, -85.2, 0],
    ];
    const missing = rooms.filter(([, x0, x1, z0, z1, y]) => inBox(x0, x1, z0, z1, y) < 12).map((r) => r[0]);
    expect(missing).toEqual([]);
    // Nobody walks out through a wall: nothing reached lies outside the curtain except the bridge and the rock it lands on.
    // Not on the ground, and not over a battlement: the only way past the outer walls is the viaduct to the post tower.
    const beyond = got.filter((p) => p.z < 20 && (p.x > 94.6 || p.z < -156.6 || (p.x < -94.6 && !(p.z > -136 && p.z < -124))));
    expect(beyond.slice(0, 3)).toEqual([]);
    // Every seat, post, classroom, secret and broom is somewhere a walker can get to from the gate.
    const cells = new Set(got.map((p) => `${Math.round(p.x)}:${Math.round(p.z)}:${Math.round(p.y / 1.5)}`));
    const near = (x: number, y: number, z: number): boolean => {
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = -1; dy <= 1; dy++) if (cells.has(`${Math.round(x - CRAG.x) + dx}:${Math.round(z - CRAG.z) + dz}:${Math.round((y - TOP) / 1.5) + dy}`)) return true;
      return false;
    };
    const lost: string[] = [];
    for (const s of [...CASTLE.seats, ...CASTLE.posts, ...CASTLE.classes.flatMap((c) => [c.teacher, ...c.seats])]) if (s.inside && !near(s.x, s.y!, s.z)) lost.push(`${s.name} at ${(s.x - CRAG.x).toFixed(1)},${(s.y! - TOP).toFixed(1)},${(s.z - CRAG.z).toFixed(1)}`);
    for (const s of CASTLE.secrets) if (!near(s.x, s.y, s.z)) lost.push(s.name);
    for (const r of CASTLE.routes) for (const [x, y, z] of r.pts) if (!near(x, y, z)) lost.push(`${r.name} at ${(x - CRAG.x).toFixed(1)},${(y - TOP).toFixed(1)},${(z - CRAG.z).toFixed(1)}`);
    for (const p of CASTLE.places) if (p.name !== 'Flying Field' && !near(p.x, p.y ?? TOP, p.z)) lost.push(p.name);
    expect(lost).toEqual([]);
    // A flood over the whole castle: the better part of a minute on a busy machine, so not left to the default five seconds.
  }, 240_000);

  it('seats its people on something, with head room, and stands the rest on a floor', () => {
    /** Top of the highest solid block under (x, z) that is not above y + 0.3. */
    const floorAt = (x: number, y: number, z: number): number => {
      let top = groundHeight(x, z);
      index.query(x, x, z, z, (s) => { if (Math.abs(x - s.x) <= s.w / 2 && Math.abs(z - s.z) <= s.d / 2 && s.y + s.h / 2 <= y + 0.3) top = Math.max(top, s.y + s.h / 2); });
      return top;
    };
    /** Solid blocks in the space a sitter's body takes above a seat. */
    const overSeat = (x: number, y: number, z: number): Block[] => {
      const hit: Block[] = [];
      index.query(x - 0.15, x + 0.15, z - 0.15, z + 0.15, (s) => { if (Math.abs(x - s.x) < s.w / 2 + 0.15 && Math.abs(z - s.z) < s.d / 2 + 0.15 && s.y + s.h / 2 > y + 0.25 && s.y - s.h / 2 < y + 1.1) hit.push(s); });
      return hit;
    };
    const where = (s: { name?: string; x: number; y?: number; z: number }): string => `${s.name} at ${(s.x - CRAG.x).toFixed(2)},${((s.y ?? 0) - TOP).toFixed(2)},${(s.z - CRAG.z).toFixed(2)}`;
    expect(CASTLE.seats.length).toBeGreaterThanOrEqual(250);
    expect(CASTLE.posts.length).toBeGreaterThanOrEqual(10);
    expect(CASTLE.classes.length).toBeGreaterThanOrEqual(7);
    expect(CASTLE.seats.filter((s) => s.name === 'Refectory').length).toBeGreaterThanOrEqual(50);
    expect(CASTLE.seats.filter((s) => s.name === 'Library').length).toBeGreaterThanOrEqual(12);
    // Raised on something (a bench, a chair, a bed): the floor below the seat's own top is well under it. A cushion on the floor is a standing place.
    const sitting = (s: (typeof CASTLE.seats)[number]): boolean => s.y! - floorAt(s.x, s.y! - 0.45, s.z) > 0.2;
    for (const s of [...CASTLE.seats, ...CASTLE.classes.flatMap((c) => c.seats)]) {
      expect(Number.isFinite(s.yaw) && s.yaw >= 0 && s.yaw < Math.PI * 2 && !!s.name && s.y !== undefined, where(s)).toBe(true);
      if (sitting(s)) {
        // A seat: its top is the top of something solid, and nothing solid is where the sitter's body goes.
        expect(Math.abs(floorAt(s.x, s.y!, s.z) - s.y!), `${where(s)} has a seat under it`).toBeLessThan(0.12);
        expect(overSeat(s.x, s.y!, s.z).map(say), where(s)).toEqual([]);
      } else expect(inTheWay(s.x, s.y!, s.z).map(say), where(s)).toEqual([]);
    }
    for (const s of [...CASTLE.posts, ...CASTLE.classes.map((c) => c.teacher)]) {
      expect(Math.abs(floorAt(s.x, s.y!, s.z) - s.y!), `${where(s)} stands on a floor`).toBeLessThan(0.06);
      expect(inTheWay(s.x, s.y!, s.z).map(say), where(s)).toEqual([]);
    }
    for (const c of CASTLE.classes) {
      expect(c.seats.length, c.name).toBeGreaterThanOrEqual(4);
      // The class looks at the teacher, more or less: nobody has the front of the room behind them.
      for (const s of c.seats) expect(Math.sin(s.yaw) * (c.teacher.x - s.x) + Math.cos(s.yaw) * (c.teacher.z - s.z), where(s)).toBeGreaterThan(-0.5);
    }
    expect(CASTLE.classes.map((c) => c.name)).toEqual(expect.arrayContaining(['Applied Soup', 'Star Counting', 'Beast Minding', 'Knacks']));
    for (const s of CASTLE.secrets) {
      expect(Math.abs(floorAt(s.x, s.y, s.z) - s.y), s.name).toBeLessThan(0.06);
      expect(inTheWay(s.x, s.y, s.z).map(say), s.name).toEqual([]);
    }
  });

  it('lays routes a walker can follow: every leg a straight line on a floor, a stair or a wall top', () => {
    expect(CASTLE.routes.length).toBeGreaterThanOrEqual(8);
    for (const r of CASTLE.routes) {
      expect(r.pts.length, r.name).toBeGreaterThanOrEqual(2);
      const b = body(r.pts[0]![0], r.pts[0]![1], r.pts[0]![2]);
      expect(inTheWay(b.x, b.y, b.z).map(say), `${r.name} start`).toEqual([]);
      const legs = r.loop ? r.pts.length : r.pts.length - 1;
      for (let i = 0; i < legs; i++) {
        const [x, y, z] = r.pts[(i + 1) % r.pts.length]!;
        expect(walkTo(b, x, z), `${r.name} leg ${i}`).toBe(true);
        expect(Math.abs(b.y - y), `${r.name} leg ${i} ends at its height`).toBeLessThan(0.1);
      }
    }
  });

  it('gives the wizards a walk on open ground', () => {
    expect(CASTLE.walk.length).toBeGreaterThanOrEqual(16);
    const b = body(CASTLE.walk[0]![0], groundHeight(CASTLE.walk[0]![0], CASTLE.walk[0]![1]), CASTLE.walk[0]![1]);
    CASTLE.walk.forEach(([x, z], i) => {
      const y = groundHeight(x, z);
      expect(Math.abs(y - TOP), `walk point ${i} is on the summit`).toBeLessThan(0.01);
      expect(inTheWay(x, y, z).map(say), `walk point ${i}`).toEqual([]);
      const [nx, nz] = CASTLE.walk[(i + 1) % CASTLE.walk.length]!;
      // In plain sight of the next point, with room for a body all the way.
      for (let t = 0; t <= 1; t += 0.25 / Math.hypot(nx - x, nz - z)) expect(inTheWay(x + (nx - x) * t, y, z + (nz - z) * t).map(say), `walk leg ${i}`).toEqual([]);
      expect(walkTo(b, nx, nz), `walk leg ${i}`).toBe(true);
      expect(Math.abs(b.y - TOP)).toBeLessThan(0.01);
    });
  });

  it('keeps every flight path four metres clear of stone and ground', () => {
    expect(CASTLE.flight.length).toBeGreaterThanOrEqual(3);
    CASTLE.flight.forEach((loop, l) => {
      expect(loop.length).toBeGreaterThanOrEqual(3);
      loop.forEach((p, i) => {
        const q = loop[(i + 1) % loop.length]!, len = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
        expect(raycast(p[0], p[1], p[2], (q[0] - p[0]) / len, (q[1] - p[1]) / len, (q[2] - p[2]) / len, len, index, groundHeight), `loop ${l} leg ${i}`).toBeNull();
        for (let t = 0; t < 1; t += 1 / len) {
          const x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t, z = p[2] + (q[2] - p[2]) * t;
          expect(y - groundHeight(x, z), `loop ${l} leg ${i} over the ground`).toBeGreaterThanOrEqual(4);
          const close: string[] = [];
          index.query(x - 4, x + 4, z - 4, z + 4, (s) => {
            const dx = Math.max(Math.abs(x - s.x) - s.w / 2, 0), dy = Math.max(Math.abs(y - s.y) - s.h / 2, 0), dz = Math.max(Math.abs(z - s.z) - s.d / 2, 0);
            if (Math.hypot(dx, dy, dz) < 4) close.push(say(s));
          });
          expect(close.slice(0, 2), `loop ${l} leg ${i} at ${(x - CRAG.x).toFixed(1)},${(y - TOP).toFixed(1)},${(z - CRAG.z).toFixed(1)}`).toEqual([]);
        }
      });
    });
  });

  it('lays a course of rings and leaves brooms where they were promised', () => {
    expect(CASTLE.rings.length).toBeGreaterThanOrEqual(8);
    for (const r of CASTLE.rings) {
      expect(r.y - r.r - groundHeight(r.x, r.z)).toBeGreaterThan(2);
      expect(r.r).toBeGreaterThanOrEqual(3);
    }
    expect(CASTLE.brooms.length).toBeGreaterThanOrEqual(5);
    for (const [i, br] of CASTLE.brooms.entries()) {
      const floor = Math.max(groundHeight(br.x, br.z), ...blocks.filter((s) => !s.ghost && Math.abs(br.x - s.x) < s.w / 2 && Math.abs(br.z - s.z) < s.d / 2 && s.y + s.h / 2 <= br.y + 0.5).map((s) => s.y + s.h / 2));
      expect(Math.abs(br.y - floor), `broom ${i} rests on something`).toBeLessThan(0.1);
      expect(inTheWay(br.x, br.y, br.z).map(say), `broom ${i}`).toEqual([]);
    }
    const near = (x: number, z: number, d: number): boolean => CASTLE.brooms.some((br) => Math.hypot(br.x - x, br.z - z) < d);
    expect(near(wx(19), wz(10), 4) && near(wx(-5), wz(-35), 12) && near(wx(54), wz(-73), 6) && near((FIELD.x0 + FIELD.x1) / 2, (FIELD.z0 + FIELD.z1) / 2, 45) && near(wx(0), wz(40), 30)).toBe(true);
    expect(CASTLE.places.map((p) => p.name)).toEqual(expect.arrayContaining(['Thistlewick Academy', 'Refectory', 'Flying Field', 'Star Tower']));
    for (const p of CASTLE.places) expect(inTheWay(p.x, p.y ?? groundHeight(p.x, p.z), p.z).map(say), p.name).toEqual([]);
    expect(CASTLE.places.map((p) => p.name)).toEqual(expect.arrayContaining(['Academy Library', 'Great Keep', 'Assembly Hall', 'Bestiary', 'Post Tower', 'Physic Garden', 'Training Yard', 'Undercroft']));
    expect(inTheWay(CASTLE.arrive.x, CASTLE.arrive.y, CASTLE.arrive.z)).toEqual([]);
  });

  it('can be reached on foot: the road from town is unbroken ground with nothing standing on it, all the way to the gate', () => {
    // The centre line and both wheel tracks, sampled every half metre.
    for (let i = 0; i + 1 < CRAG_ROAD.length; i++) {
      const [ax, az] = CRAG_ROAD[i]!, [bx, bz] = CRAG_ROAD[i + 1]!, len = Math.hypot(bx - ax, bz - az), px = -(bz - az) / len, pz = (bx - ax) / len;
      for (const off of [-3, 0, 3]) {
        let last = groundHeight(ax + px * off, az + pz * off);
        for (let s = 0; s <= len; s += 0.5) {
          const x = ax + ((bx - ax) * s) / len + px * off, z = az + ((bz - az) * s) / len + pz * off, y = groundHeight(x, z);
          expect(Math.abs(y - last), `road step at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(0.2);
          expect(inTheWay(x, y, z).map(say), `road at ${x.toFixed(1)}, ${z.toFixed(1)}`).toEqual([]);
          last = y;
        }
      }
    }
    // And one walker, with the game's own collision, from the edge of town over the bridge to where portals arrive.
    const [sx, sz] = CRAG_ROAD[0]!;
    const b = body(sx, groundHeight(sx, sz), sz);
    for (const [x, z] of [...CRAG_ROAD.slice(1).map(([x, z]) => [x, z] as const), [CASTLE.arrive.x, CASTLE.arrive.z] as const]) expect(walkTo(b, x, z), `walking to ${x}, ${z}`).toBe(true);
    expect(Math.abs(b.y - CASTLE.arrive.y)).toBeLessThan(0.1);
    expect(STEP_HEIGHT).toBeLessThan(0.5);
  });
});
