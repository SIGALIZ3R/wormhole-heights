import { describe, expect, it } from 'vitest';
import { STEP_HEIGHT } from '../../src/sim/collide';
import { NPC_SPEC } from '../../src/sim/npc';
import { BASE_STATS, BODY_SIZE, createPlayer, stepPlayer } from '../../src/sim/player';
import { groundHeight } from '../../src/world/terrain';
import { BlockIndex, type Block } from '../../src/world/blocks';
import { BUNKER, bunkerContent, floorRect, liftStops, previewFloor } from '../../src/world/bunker';

/**
 * B3 The Greenhouse and B4 The Menagerie: everywhere a visitor is meant to get to can be walked to from the lift
 * (stairs, catwalks, the stile, the bridge), the pens keep what is in them, and nothing lives inside a solid.
 */

const R = Math.max(BODY_SIZE.bram.r, BODY_SIZE.pip.r);
const TALL = Math.max(BODY_SIZE.bram.h, BODY_SIZE.pip.h);
const CELL = 0.5;
const stops = liftStops();
const content = bunkerContent();

function floor(id: number) {
  const f = BUNKER.floors[id - 1]!, blocks = previewFloor(id), index = new BlockIndex(blocks, 8), rect = floorRect(f);
  return { f, blocks, index, rect, stop: stops[id]!, spawns: content.spawns.filter((s) => s.floor === id), pickups: content.pickups.filter((p) => p.floor === id) };
}
type Floor = ReturnType<typeof floor>;

/** What a body at (x, z) near height y stands on: the floor, or the top of a solid no more than `step` above y. */
function support(index: BlockIndex, x: number, z: number, y: number, ground: number, step: number): number {
  let top = ground;
  index.query(x, x, z, z, (b) => { const t = b.y + b.h / 2; if (Math.abs(x - b.x) <= b.w / 2 + 1e-6 && Math.abs(z - b.z) <= b.d / 2 + 1e-6 && t <= y + step && t > top) top = t; });
  return top;
}

function inTheWay(index: BlockIndex, x: number, y: number, z: number, r: number, tall: number, step: number): Block[] {
  const hit: Block[] = [];
  index.query(x - r, x + r, z - r, z + r, (b) => { if (Math.abs(x - b.x) < b.w / 2 + r && Math.abs(z - b.z) < b.d / 2 + r && b.y + b.h / 2 > y + step && b.y - b.h / 2 < y + tall) hit.push(b); });
  return hit;
}

/**
 * Everywhere a body can get to on foot from a spot, heights included: [x, y, z] of every half-metre cell it can stand in.
 * `step` is what it can climb in one go (a hero steps 0.45 m; a slug that hops at walls clears about 1.5 m).
 */
function roam(w: Floor, from: readonly [number, number], r = R, tall = TALL, step = STEP_HEIGHT): [number, number, number][] {
  const { rect, index, f } = w, nx = Math.ceil((rect.maxX - rect.minX) / CELL);
  const x0 = f.x + from[0], z0 = f.z + from[1];
  // Cells are counted from the start, rounded: the walk's coordinates are sums of halves and must not fall either side of a cell edge.
  const key = (x: number, z: number): number => (Math.round((z - z0) / CELL) + 400) * (nx + 800) + Math.round((x - x0) / CELL) + 400;
  const seen = new Map<number, number[]>(), out: [number, number, number][] = [];
  const stack: [number, number, number][] = [[x0, support(index, x0, z0, f.y + 12, f.y, 0), z0]];
  const visit = (x: number, y: number, z: number): boolean => {
    const k = key(x, z), ys = seen.get(k) ?? [];
    if (ys.some((v) => Math.abs(v - y) < 0.3)) return false;
    ys.push(y); seen.set(k, ys);
    return true;
  };
  stack[0]![1] = support(index, x0, z0, f.y + 0.2, f.y, step);
  visit(x0, stack[0]![1], z0);
  while (stack.length) {
    const [x, y, z] = stack.pop()!;
    out.push([x - f.x, y - f.y, z - f.z]);
    for (const [dx, dz] of [[CELL, 0], [-CELL, 0], [0, CELL], [0, -CELL]] as const) {
      const ax = x + dx, az = z + dz;
      if (ax < rect.minX || ax > rect.maxX || az < rect.minZ || az > rect.maxZ) continue;
      const ay = support(index, ax, az, y, f.y, step);
      if (inTheWay(index, ax, ay, az, r, tall, step).length) continue;
      if (visit(ax, ay, az)) stack.push([ax, ay, az]);
    }
  }
  return out;
}

const near = (cells: [number, number, number][], x: number, z: number, y: number, d = 0.8, dy = 0.6): boolean => cells.some(([cx, cy, cz]) => Math.abs(cx - x) <= d && Math.abs(cz - z) <= d && Math.abs(cy - y) <= dy);

function common(id: number, places: readonly (readonly [string, number, number, number])[]): { w: Floor; cells: [number, number, number][] } {
  const w = floor(id), cells = roam(w, [w.stop.x - w.f.x, w.stop.z - w.f.z]);
  it('can be walked to, every part of it', () => {
    for (const [name, x, z, y] of places) expect(near(cells, x, z, y), `${name} (${x}, ${z}) at ${y} m`).toBe(true);
  });
  it('never lets a walker out of the hall', () => {
    for (const [x, , z] of cells) { expect(Math.abs(x)).toBeLessThan(35); expect(z).toBeLessThan(50); expect(z).toBeGreaterThan(-3.9); }
  });
  it('puts nobody inside anything solid', () => {
    for (const s of w.spawns) {
      const spec = NPC_SPEC[s.kind], y = s.pose ? s.y : support(w.index, s.x, s.z, s.y + 0.3, w.f.y, STEP_HEIGHT);
      const hit = inTheWay(w.index, s.x, y, s.z, spec.r * 0.8, spec.h * (s.pose === 'sit' ? 0.6 : 0.95), s.pose ? 0.05 : STEP_HEIGHT);
      expect(hit.map((b) => `${b.w.toFixed(1)}x${b.h.toFixed(1)}x${b.d.toFixed(1)} at ${(b.x - w.f.x).toFixed(1)},${(b.y - b.h / 2).toFixed(1)},${(b.z - w.f.z).toFixed(1)}`), `${s.kind} at ${(s.x - w.f.x).toFixed(1)}, ${(s.z - w.f.z).toFixed(1)}`).toEqual([]);
    }
  });
  it('leaves every pickup where a hero can reach it', () => {
    for (const p of w.pickups) expect(near(cells, p.x - w.f.x, p.z - w.f.z, (p.y ?? w.f.y) - w.f.y, 1.2, 1.3), `${p.kind} ${p.id ?? p.wid ?? ''} at ${(p.x - w.f.x).toFixed(1)}, ${(p.z - w.f.z).toFixed(1)}`).toBe(true);
  });
  it('stays a reasonable size', () => {
    expect(w.blocks.length).toBeLessThan(9000);
    expect(w.blocks.filter((b) => !b.ghost).length).toBeLessThan(2500);
  });
  return { w, cells };
}

/** Both heroes, with the game's own movement, walk from a spot in a straight line for a while: where they end up (local). */
function stroll(w: Floor, from: readonly [number, number], dir: readonly [number, number], seconds: number, stop?: (x: number, z: number) => boolean): { id: string; x: number; y: number; z: number }[] {
  return (['bram', 'pip'] as const).map((id) => {
    const p = createPlayer(id, w.f.x + from[0], w.f.y + 0.05, w.f.z + from[1]);
    for (let i = 0; i < 60 * seconds && !stop?.(p.body.x - w.f.x, p.body.z - w.f.z); i++) stepPlayer(p, { mx: dir[0], mz: dir[1], jump: false, sprint: false }, BASE_STATS[id], 1 / 60, w.index, groundHeight);
    return { id, x: p.body.x - w.f.x, y: p.body.y - w.f.y, z: p.body.z - w.f.z };
  });
}

describe('B3 The Greenhouse', () => {
  const { w: g } = common(3, [
    ['the walk to the planter', 0, 20, 0], ['round the back of the planter', 0, 32.6, 0], ['the beds, cross aisle', -22, 12.4, 0], ['between two beds', -22.4, 6.3, 0],
    ['the potting shed', -30, 28.7, 0], ['the grotto, by its front mouth', -28, 40, 0], ['the grotto, far corner', -33.6, 48.4, 0], ['the grotto, side mouth', -18.5, 44.8, 0],
    ['the hydroponics aisle', 20, 12.7, 0], ['the catwalk', 20, 19.6, 3.4], ['the lookout deck', 32.4, 20.4, 3.4], ['the foot of the pond stairs', 33, 29.4, 0],
    ['the top of the bridge', 0, 35.6, 0.74], ['the orchard', 0.5, 44.6, 0], ['the pond bench', 23.5, 31.4, 0], ['the island', 19.4, 36.6, 0.37], ['the plank at the falls', 27.5, 41.5, 0.3], ['the foot of the falls', 29, 43.4, 0],
  ]);

  it('is really walked: over the bridge, up to the catwalk, out to the island', () => {
    for (const h of stroll(g, [0, 32.4], [0, 1], 5)) { expect(h.z, `${h.id} over the bridge`).toBeGreaterThan(38.5); expect(h.y).toBeLessThan(0.1); }
    for (const h of stroll(g, [2.6, 19.6], [1, 0], 6)) { expect(h.x, `${h.id} up the catwalk stairs`).toBeGreaterThan(12); expect(h.y).toBeCloseTo(3.4, 1); }
    for (const h of stroll(g, [19.4, 30.8], [0, 1], 3, (_, z) => z > 36.6)) { expect(h.z, `${h.id} on the island`).toBeGreaterThan(35.6); expect(h.y).toBeGreaterThan(0.3); }
  });
});

describe('B4 The Menagerie', () => {
  const { w, cells } = common(4, [
    ['through the turnstiles', 0, 12, 0], ['the gravity desk', 0, 15.2, 0], ['behind the tank', 0, 31.5, 0], ['the rail at the ice pen', -26, 37.2, 0], ['the rail at the lava pen', 26, 37.2, 0],
    ['the gallery, middle', 0, 35.8, 3.4], ['the gallery, left end', -32.6, 35.8, 3.4], ['the gallery, right end', 32.6, 35.8, 3.4],
    ['the petting pen, over the stile', -28, 19, 0], ['the top of the stile', -22.6, 18.7, 0.88], ['inside pen 7', -31, 4.6, 0.1], ['the nursery', 28.4, 6, 0], ['behind the feeding counter', 32.9, 18, 0],
    ['the keeper\'s desk', 13, 28.6, 0], ['the souvenir cart', -12.6, 28.6, 0], ['the ticket window', 7.4, 3.4, 0],
  ]);

  it('is really walked: over the stile, up to the gallery, and not through the bars', () => {
    for (const h of stroll(w, [-20.3, 18.7], [-1, 0], 4)) { expect(h.x, `${h.id} over the stile`).toBeLessThan(-25); expect(h.y).toBeLessThan(0.1); }
    for (const h of stroll(w, [-26, 27.4], [0, 1], 6)) { expect(h.z, `${h.id} up the gallery stairs`).toBeGreaterThan(34.8); expect(h.y).toBeCloseTo(3.4, 1); }
    for (const x of [-26, -9, 9, 26]) for (const h of stroll(w, [x, 34], [0, 1], 4)) expect(h.z, `${h.id} at the bars of the pen at ${x}`).toBeLessThan(38.8);
    for (const h of stroll(w, [0, 17.6], [0, 1], 3)) expect(h.z, `${h.id} at the tank`).toBeLessThan(19.2);
  });

  it('keeps visitors out of the big pens and the tank', () => {
    for (const [x, y, z] of cells) {
      if (y < 3) expect(z, `at ${x}, ${z}`).toBeLessThan(38.8);
      expect(Math.hypot(x, z - 24), `at ${x}, ${z}`).toBeGreaterThan(4.6);
    }
  });

  it('keeps what is in the big pens in them, hop as they may', () => {
    const penned = w.spawns.filter((s) => s.z - w.f.z > 39.5);
    expect(penned.length).toBeGreaterThanOrEqual(10);
    for (const s of penned) {
      const spec = NPC_SPEC[s.kind], lx = s.x - w.f.x, lz = s.z - w.f.z, pen = Math.floor((lx + 35) / 17.5);
      // A hostile hops about 1.1 m when it meets a wall and then steps up as usual: call it 1.6 m at a go.
      const got = roam(w, [lx, lz], spec.r, spec.h, spec.hostile ? 1.6 : STEP_HEIGHT);
      expect(got.length, `${s.kind} at ${lx}, ${lz} has room`).toBeGreaterThan(120);
      for (const [x, y, z] of got) {
        expect(z, `${s.kind} from ${lx}, ${lz} got to ${x}, ${y}, ${z}`).toBeGreaterThan(39);
        expect(Math.floor((x + 35) / 17.5), `${s.kind} from ${lx}, ${lz} got to ${x}, ${y}, ${z}`).toBe(pen);
        expect(y).toBeLessThan(6);
      }
    }
  });

  it('has a creature of its own in every big pen, and floaters in the tank', () => {
    for (let pen = 0; pen < 4; pen++) expect(w.spawns.filter((s) => s.z - w.f.z > 39.5 && Math.floor((s.x - w.f.x + 35) / 17.5) === pen).length).toBeGreaterThanOrEqual(2);
    expect(w.spawns.filter((s) => s.pose && Math.hypot(s.x - w.f.x, s.z - w.f.z - 24) < 4 && s.y - w.f.y > 1.5).length).toBe(3);
  });
});
