import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { BlockIndex, box, type Block } from '../../src/world/blocks';
import { SPAWN, buildHouse } from '../../src/world/house';
import { STREETS, bush, drum, flowers, road, tree, tuft, type Spot } from '../../src/world/kit';
import { FURNITURE, KERB, PAVE, WALK, previewStreet, streetLife } from '../../src/world/streetlife';
import { BOUNDS, LAKE, groundHeight } from '../../src/world/terrain';
import { buildWorld, previewPlaces } from '../../src/world/town';

/** Built once: the checks below only read it. */
const world = buildWorld();
const solid = new BlockIndex(world.blocks);
const top = (b: Block): number => b.y + b.h / 2;
const bottom = (b: Block): number => b.y - b.h / 2;
const where = (b: Block): string => `block at ${b.x.toFixed(1)}, ${b.y.toFixed(1)}, ${b.z.toFixed(1)} (${b.w.toFixed(2)} x ${b.h.toFixed(2)} x ${b.d.toFixed(2)})`;

/** Solid blocks that reach into the box x±r, z±r between heights y0 and y1. */
function hits(x: number, z: number, r: number, y0: number, y1: number): Block[] {
  const out: Block[] = [];
  solid.query(x - r, x + r, z - r, z + r, (b) => {
    if (Math.abs(b.x - x) < b.w / 2 + r && Math.abs(b.z - z) < b.d / 2 + r && top(b) > y0 && bottom(b) < y1) out.push(b);
  });
  return out;
}

describe('the town', () => {
  it('stays under the block budget', () => {
    // The town itself, on the ground inside its bounds: the academy's crag, the bunker's halls and the pocket worlds stand elsewhere
    // and keep their own budgets. Most of the town is finish: `detail` is drawn within about a hundred metres, `inside` (interiors,
    // and the finest paint out of doors: see NEAR in kit.ts) within about fifty. What is drawn from any distance is counted apart.
    const town = world.blocks.filter((b) => Math.abs(b.x) < 260 && Math.abs(b.z) < 260 && b.y > -3);
    expect(town.length).toBeLessThan(92_000);
    expect(town.length).toBeGreaterThan(8000);
    expect(town.filter((b) => !b.detail && !b.inside).length).toBeLessThan(16_000); // what is drawn from any distance
    expect(town.filter((b) => b.detail).length).toBeLessThan(36_000); // what is drawn within a hundred metres
  });

  it('keeps the way to every front door open: nothing solid in a corridor 1.2 m wide from 2 m out to the doorstep', () => {
    const bad: string[] = [];
    for (const d of [...world.doors, ...world.homes]) {
      // A door spot is 1.5 m outside its wall, looking in: the corridor runs from 2 m behind it to 1 m ahead.
      const fx = Math.sin(d.yaw), fz = Math.cos(d.yaw), g = groundHeight(d.x, d.z);
      const cx = d.x - fx * 0.5, cz = d.z - fz * 0.5, ex = Math.abs(fx) * 1.5 + Math.abs(fz) * 0.6, ez = Math.abs(fz) * 1.5 + Math.abs(fx) * 0.6;
      solid.query(cx - ex, cx + ex, cz - ez, cz + ez, (b) => {
        if (Math.abs(b.x - cx) >= b.w / 2 + ex - 0.01 || Math.abs(b.z - cz) >= b.d / 2 + ez - 0.01) return;
        // Kerbs, pavement and doorsteps are walked up; lintels and awnings are walked under.
        if (top(b) > g + PAVE + STEP_HEIGHT && bottom(b) < g + 2.3) bad.push(`${d.name ?? 'home'} at ${d.x.toFixed(1)}, ${d.z.toFixed(1)}: ${where(b)}`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('keeps every street clear for traffic: nothing solid taller than 0.3 m within 2.6 m of a centre line', () => {
    const bad: string[] = [];
    for (const s of STREETS) {
      const x0 = s.axis === 'x' ? s.a : s.at - 2.6, x1 = s.axis === 'x' ? s.b : s.at + 2.6, z0 = s.axis === 'x' ? s.at - 2.6 : s.a, z1 = s.axis === 'x' ? s.at + 2.6 : s.b;
      solid.query(x0, x1, z0, z1, (b) => {
        if (b.x + b.w / 2 <= x0 || b.x - b.w / 2 >= x1 || b.z + b.d / 2 <= z0 || b.z - b.d / 2 >= z1) return;
        if (top(b) - groundHeight(b.x, b.z) > 0.3) bad.push(where(b));
      });
    }
    expect(bad).toEqual([]);
  });

  it('puts every seat on something to sit on, with room for the sitter', () => {
    expect(world.seats.length).toBeGreaterThan(120);
    const bad: string[] = [];
    for (const s of world.seats) {
      const name = `${s.name ?? 'bench'} at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`;
      expect(Number.isFinite(s.x + s.z + s.yaw) && s.y !== undefined, name).toBe(true);
      expect(s.x > BOUNDS.minX && s.x < BOUNDS.maxX && s.z > BOUNDS.minZ && s.z < BOUNDS.maxZ, name).toBe(true);
      const y = s.y!, g = groundHeight(s.x, s.z);
      if (y < g + 0.25 || y > g + 6.5) bad.push(`${name}: seat ${(y - g).toFixed(2)} above the ground`); // the pier's bench is over deep water
      // The seat itself is under the sitter...
      if (!hits(s.x, s.z, 0.05, y - 0.14, y + 0.02).some((b) => Math.abs(top(b) - y) < 0.12)) bad.push(`${name}: nothing to sit on at ${y.toFixed(2)}`);
      // ...and nothing solid is where the sitter's body goes.
      for (const b of hits(s.x, s.z, 0.13, y + 0.16, y + 0.9)) bad.push(`${name}: sits inside the ${where(b)}`);
    }
    expect(bad).toEqual([]);
  });

  it('puts every stall on walkable ground, clear of solid blocks', () => {
    expect(world.stalls.length).toBeGreaterThan(60);
    const bad: string[] = [];
    for (const s of world.stalls) {
      const name = `${s.name ?? 'stall'} at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`;
      expect(Number.isFinite(s.x + s.z + s.yaw), name).toBe(true);
      expect(s.x > BOUNDS.minX && s.x < BOUNDS.maxX && s.z > BOUNDS.minZ && s.z < BOUNDS.maxZ, name).toBe(true);
      const g = groundHeight(s.x, s.z), floor = s.y ?? g;
      if (floor < g - 0.02) bad.push(`${name}: below the ground`);
      if (floor < -0.38 && Math.hypot(s.x - LAKE.x, s.z - LAKE.z) < LAKE.r) bad.push(`${name}: in the lake`);
      // Something carries the floor: the ground, or a solid block whose top is there (a kerb, a deck, a doorstep).
      if (floor > g + 0.05 && !hits(s.x, s.z, 0.05, floor - 0.3, floor + 0.05).some((b) => Math.abs(top(b) - floor) < 0.06)) bad.push(`${name}: stands on nothing at ${floor.toFixed(2)}`);
      // A grown-up fits there: from above anything they would simply step onto, up to head height.
      for (const b of hits(s.x, s.z, 0.22, floor + 0.46, floor + 1.8)) bad.push(`${name}: stands inside the ${where(b)}`);
    }
    expect(bad).toEqual([]);
  });

  it('marks indoor spots, and only those under a roof', () => {
    const roofed = (s: Spot): boolean => hits(s.x, s.z, 0.05, (s.y ?? groundHeight(s.x, s.z)) + 1.9, (s.y ?? groundHeight(s.x, s.z)) + 9).length > 0;
    for (const s of [...world.seats, ...world.stalls]) if (s.inside) expect(roofed(s), `${s.name} at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`).toBe(true);
    expect(world.seats.filter((s) => s.inside).length).toBeGreaterThan(40);
  });

  it('leaves the spawn point and the gate of the home lot (x 4..22, z 9..19) clear of new solid props', () => {
    const key = (b: Block): string => [b.x, b.y, b.z, b.w, b.h, b.d].map((n) => n.toFixed(3)).join(',');
    const house = new Set(buildHouse().map(key));
    const bad: string[] = [];
    solid.query(4, 22, 9, 19, (b) => {
      if (b.x + b.w / 2 <= 4 || b.x - b.w / 2 >= 22 || b.z + b.d / 2 <= 9 || b.z - b.d / 2 >= 19) return;
      if (top(b) > 0.3 && !house.has(key(b))) bad.push(where(b));
    });
    expect(bad).toEqual([]);
    // Whoever spawns has room to stand up.
    expect(hits(SPAWN.x, SPAWN.z, 0.3, SPAWN.y + 0.5, SPAWN.y + 1.95).map(where)).toEqual([]);
  });

  it('does not park anything across a driveway or a front path', () => {
    const bad: string[] = [];
    for (const d of world.blocks) {
      if (d.tag !== 'drive') continue;
      for (const s of STREETS) {
        const along = s.axis === 'x' ? d.x : d.z, half = (s.axis === 'x' ? d.w : d.d) / 2, across = (s.axis === 'x' ? d.z : d.x) - s.at, deep = (s.axis === 'x' ? d.d : d.w) / 2;
        // Only drives that come down to this street's sidewalk, end on.
        if (along - half < s.a || along + half > s.b || Math.abs(across) - deep > 6.9 || Math.abs(across) + deep < 9 || half > 4.5) continue;
        const side = Math.sign(across), a = along - half + 0.1, b = along + half - 0.1;
        // The lane and the sidewalk in front of it, from where parked cars begin to the back of the pavement.
        const lo = s.at + side * 2.5, hi = s.at + side * 6.7;
        const x0 = s.axis === 'x' ? a : Math.min(lo, hi), x1 = s.axis === 'x' ? b : Math.max(lo, hi), z0 = s.axis === 'x' ? Math.min(lo, hi) : a, z1 = s.axis === 'x' ? Math.max(lo, hi) : b;
        solid.query(x0, x1, z0, z1, (k) => {
          if (k.x + k.w / 2 <= x0 || k.x - k.w / 2 >= x1 || k.z + k.d / 2 <= z0 || k.z - k.d / 2 >= z1) return;
          if (top(k) > 0.45 && bottom(k) < 2.3) bad.push(`${where(k)} in front of the drive at ${d.x.toFixed(1)}, ${d.z.toFixed(1)}`);
        });
      }
    }
    expect(bad).toEqual([]);
  });

  it('builds the outskirts on their own, with interiors', () => {
    const places = previewPlaces();
    expect(places.length).toBeGreaterThan(2000);
    expect(places.filter((b) => b.inside).length).toBeGreaterThan(700);
    for (const b of places) expect(Number.isFinite(b.x + b.y + b.z + b.w + b.h + b.d) && b.w > 0 && b.h > 0 && b.d > 0, where(b)).toBe(true);
    // The school door, the corridor behind it and the observatory door are open: a grown-up walks through.
    const own = new BlockIndex(places);
    const free = (x: number, z: number, y: number): boolean => {
      let ok = true;
      own.query(x - 0.3, x + 0.3, z - 0.3, z + 0.3, (b) => { if (Math.abs(b.x - x) < b.w / 2 + 0.3 && Math.abs(b.z - z) < b.d / 2 + 0.3 && top(b) > y + 0.46 && bottom(b) < y + 1.95) ok = false; });
      return ok;
    };
    for (const [x, z, y] of [[40, 141, 0.1], [40, 142, 0.2], [40, 145, 0.2], [40, 149.6, 0.2], [34, 148, 0.2], [46, 148, 0.2], [30, 151.2, 0.2], [51, 151.2, 0.2], [62, 149.6, 0.2], [29, 160, 0.2]] as const) expect(free(x, z, y), `school ${x}, ${z}`).toBe(true);
    const oy = groundHeight(150, -150);
    for (const [x, z] of [[150, -142], [150, -143], [150, -145.4]] as const) expect(free(x, z, oy + 0.2), `observatory ${x}, ${z}`).toBe(true);
    expect(free(40, 141.99, 3), 'over the school door there is wall').toBe(false);
  });

  it('gives the landmarks their second pass without blocking them', () => {
    // The junkyard: sheets on the fence, the gate leaves folded back, and the lanes still open from the gate to the crusher.
    expect(world.blocks.filter((b) => b.ghost && b.detail && Math.abs(b.z - 130) < 0.3 && b.x > 115 && b.x < 185 && b.h > 2.4).length).toBeGreaterThan(30);
    expect(hits(145.75, 132.3, 0.05, 0.5, 2).length + hits(154.25, 132.3, 0.05, 0.5, 2).length).toBe(2);
    for (let z = 128; z < 171; z += 0.5) expect(hits(150, z, 3.3, 0.35, 1.9).map(where), `junkyard lane at z ${z}`).toEqual([]);
    for (let x = 122; x < 181; x += 0.5) expect(hits(x, 159, 2.3, 0.35, 1.9).map(where), `junkyard cross lane at x ${x}`).toEqual([]);
    // The pier: a solid handrail on the north side, the deck itself and its T left clear to walk on.
    expect(hits(LAKE.x + 29, LAKE.z + 1.62, 0.03, 1, 1.1).length).toBe(1);
    for (let x = LAKE.x + 10; x < LAKE.x + 44; x += 0.5) expect(hits(x, LAKE.z, 1.1, 0.5, 2).map(where), `pier at x ${x}`).toEqual([]);
    // The camp fire by the lake has its three logs to sit on.
    expect(world.seats.filter((s) => s.name === 'Lake camp fire').length).toBe(3);
  });
});

describe('street life', () => {
  const life = streetLife(new Rng(4243));

  it('hands out blocks, seats and stalls within its budget, the same every time', () => {
    expect(life.blocks.length).toBeGreaterThan(3000);
    expect(life.blocks.length).toBeLessThan(8500);
    expect(life.seats.length).toBeGreaterThan(40);
    expect(life.stalls.length).toBeGreaterThan(40);
    expect(JSON.stringify(streetLife(new Rng(4243)).blocks)).toBe(JSON.stringify(life.blocks));
    expect(previewStreet().length).toBeGreaterThan(300);
  });

  it('keeps kerb furniture out of the road and leaves 1.4 m of sidewalk to walk on', () => {
    expect(WALK - KERB).toBeLessThan(0.85);
    expect(KERB + 2.2 - WALK).toBeGreaterThanOrEqual(1.4);
    expect(FURNITURE).toBeGreaterThan(KERB);
    const bad: string[] = [];
    for (const b of life.blocks) {
      if (b.ghost || top(b) <= PAVE + 0.3 || bottom(b) > 2.3) continue;
      for (const s of STREETS) {
        const along = s.axis === 'x' ? b.x : b.z, half = (s.axis === 'x' ? b.w : b.d) / 2, across = Math.abs((s.axis === 'x' ? b.z : b.x) - s.at), wide = (s.axis === 'x' ? b.d : b.w) / 2;
        if (along + half <= s.a || along - half >= s.b) continue;
        // Away from junctions (where the cross street's own kerb furniture stands), the strip from WALK to the back of the sidewalk is nobody's.
        const nearCross = STREETS.some((o) => o.axis !== s.axis && Math.abs(o.at - along) < 8 && s.at > o.a - 8 && s.at < o.b + 8);
        if (!nearCross && across + wide > WALK + 0.001 && across - wide < KERB + 2.2 - 0.001) bad.push(`${where(b)} in the walking strip`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('keeps clear of what already stands there, of drives and of water', () => {
    const standing = [box(60, 1, 8.5, 6, 2, 6, 0), box(-20, 0.03, 9, 3, 0.06, 9, 0, { ghost: true, tag: 'drive' }), box(120, 0.03, 30, 3, 0.06, 7, 0, { ghost: true, tag: 'drive' })];
    const made = streetLife(new Rng(9), standing);
    for (const b of made.blocks) {
      if (b.ghost || top(b) < 0.3) continue;
      for (const k of standing) expect(Math.abs(b.x - k.x) < (b.w + k.w) / 2 - 0.01 && Math.abs(b.z - k.z) < (b.d + k.d) / 2 - 0.01, `${where(b)} on the ${where(k)}`).toBe(false);
      // No car, bin or bench in front of either drive: the kerb stays open from the lane to the lawn.
      expect(Math.abs(b.x + 20) < 1.4 && b.z > 13.3 && b.z < 17.5, where(b)).toBe(false);
      expect(Math.abs(b.x - 120) < 1.4 && b.z > 22.5 && b.z < 26.7, where(b)).toBe(false);
    }
  });
});

describe('the kit', () => {
  it('keeps the near tier to thin paint: a ghost there with some body would catch the camera', () => {
    const mid = (b: Block): number => [b.w, b.h, b.d].sort((p, q) => p - q)[1]!;
    const made = [...flowers(3, 4, 0xff0000, 4), ...tuft(5, 6), ...tree(7, 8), ...bush(9, 10, 1.6, 1.1, 0x00ff00, 0xff00ff), ...road('x', 20, -40, 40)];
    const near = made.filter((b) => b.inside);
    expect(near.length).toBeGreaterThan(20);
    for (const b of near) { expect(b.ghost, where(b)).toBe(true); expect(mid(b), where(b)).toBeLessThan(0.35); }
    // Out of doors over the whole town, the same holds for everything that is not under a roof and not a lamp.
    const roofs = new BlockIndex(world.blocks.filter((b) => !b.ghost && !b.inside && !b.detail && b.w * b.d > 4));
    const bad: string[] = [];
    for (const b of world.blocks) {
      if (!b.inside || !b.ghost || b.glow || mid(b) < 0.35 || Math.abs(b.x) > 260 || Math.abs(b.z) > 260 || b.y < -3) continue;
      let under = false;
      roofs.query(b.x - 0.1, b.x + 0.1, b.z - 0.1, b.z + 0.1, (k) => { if (Math.abs(k.x - b.x) < k.w / 2 && Math.abs(k.z - b.z) < k.d / 2 && k.y + k.h / 2 > b.y + b.h / 2 - 0.05) under = true; });
      if (!under) bad.push(where(b));
    }
    expect(bad.length, bad.slice(0, 12).join('; ')).toBeLessThan(1);
  });

  it('hides the colliding boxes of a drum inside the cylinder that is drawn', () => {
    const [shell, ...core] = drum(0, 0, 0, 10, 2, 1);
    expect(shell!.ghost).toBe(true);
    expect(core.length).toBe(3);
    for (const b of core) {
      expect(b.ghost).toBeFalsy();
      expect(Math.hypot(b.w / 2, b.d / 2)).toBeLessThan(5 * Math.cos(Math.PI / 12)); // inside a 12-sided prism
      expect(top(b)).toBeLessThan(2);
    }
  });
});
