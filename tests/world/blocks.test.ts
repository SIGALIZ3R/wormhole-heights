import { describe, expect, it } from 'vitest';
import { BlockIndex, box, onFloor, wall, type Block } from '../../src/world/blocks';

/** Everything a query over the rectangle reports, and how many times fn was called. */
function found(index: BlockIndex, minX: number, maxX: number, minZ: number, maxZ: number): { set: Set<Block>; calls: number } {
  const set = new Set<Block>();
  let calls = 0;
  index.query(minX, maxX, minZ, maxZ, (b) => { set.add(b); calls++; });
  return { set, calls };
}

/** How many cell lists still hold the block: the index's private grid, opened up for the test. */
function filedIn(index: BlockIndex, b: Block): number {
  const cells = (index as unknown as { cells: Map<number, Block[]> }).cells;
  let n = 0;
  for (const list of cells.values()) if (list.includes(b)) n++;
  return n;
}

describe('block helpers', () => {
  it('onFloor stands a box on its base and keeps the extra flags', () => {
    const b = onFloor(1, 2, 3, 4, 6, 8, 0xff, { inside: true, detail: true, shape: 'cyl' });
    expect(b).toMatchObject({ x: 1, y: 5, z: 3, w: 4, h: 6, d: 8, color: 0xff, inside: true, detail: true, shape: 'cyl' });
  });

  it('a wall leaves its door open and puts a lintel over it', () => {
    const parts = wall('x', 0, -5, 5, 0, 3, 0.2, 0, [{ from: -1, to: 1, top: 2.3 }]);
    expect(parts).toHaveLength(3);
    const blocksDoor = parts.some((p) => Math.abs(p.x) < 1 && p.y - p.h / 2 < 2.3);
    expect(blocksDoor).toBe(false);
  });
});

describe('BlockIndex', () => {
  it('finds a block from any cell it covers, once per query, and never a ghost', () => {
    const big = box(0, 1, 0, 30, 2, 30, 0); // covers many 8 m cells
    const far = box(100, 1, 100, 1, 2, 1, 0);
    const ghost = box(0, 1, 0, 2, 2, 2, 0, { ghost: true });
    const index = new BlockIndex([big, far, ghost]);
    expect(index.all).toEqual([big, far]);
    expect(index.has(big)).toBe(true);
    expect(index.has(ghost)).toBe(false);

    const wide = found(index, -20, 20, -20, 20);
    expect([...wide.set]).toEqual([big]);
    expect(wide.calls).toBe(1); // many cells, one report
    expect(found(index, 13, 14, -14, -13).set.has(big)).toBe(true); // a single cell near its corner
    expect(found(index, 99, 101, 99, 101).set).toEqual(new Set([far]));
    expect(found(index, 40, 60, 40, 60).set.size).toBe(0);
  });

  it('adding twice files a block once', () => {
    const b = box(4, 1, 4, 2, 2, 2, 0);
    const index = new BlockIndex([b]);
    index.add(b);
    expect(index.all).toEqual([b]);
    expect(found(index, 3, 5, 3, 5).calls).toBe(1);
    expect(filedIn(index, b)).toBe(1);
  });

  it('remove takes a block out of every cell it was in and leaves the others alone', () => {
    const a = box(0, 1, 0, 20, 2, 20, 0), b = box(2, 1, 2, 1, 2, 1, 0), c = box(60, 1, 0, 1, 2, 1, 0);
    const index = new BlockIndex([a, b, c]);
    index.remove(a);
    expect(index.has(a)).toBe(false);
    expect(filedIn(index, a)).toBe(0);
    expect(new Set(index.all)).toEqual(new Set([b, c]));
    expect(found(index, -12, 12, -12, 12).set).toEqual(new Set([b]));
    expect(found(index, 59, 61, -1, 1).set).toEqual(new Set([c]));
    index.remove(a); // a second time is a no-op
    index.remove(box(0, 0, 0, 1, 1, 1, 0)); // so is a stranger
    expect(index.all).toHaveLength(2);
    index.remove(c);
    index.remove(b);
    expect(index.all).toEqual([]);
    expect(found(index, -100, 100, -100, 100).calls).toBe(0);
  });

  it('remove still finds a block that was edited after it was filed', () => {
    const b = box(0, 1, 0, 2, 2, 2, 0);
    const index = new BlockIndex([b]);
    b.x = 500; // moved by hand, behind the index's back
    index.remove(b);
    expect(filedIn(index, b)).toBe(0);
    expect(found(index, -4, 4, -4, 4).calls).toBe(0);
  });

  it('move carries a block from cell to cell', () => {
    const car = box(3, 0.6, 3, 2, 1.2, 4, 0), post = box(3, 1, 30, 0.3, 2, 0.3, 0);
    const index = new BlockIndex([car, post]);
    // Within its cells: only the coordinates change.
    index.move(car, 3.5, 0.7, 3.2);
    expect(car).toMatchObject({ x: 3.5, y: 0.7, z: 3.2 });
    expect(filedIn(index, car)).toBe(1);
    // Down the road, a step at a time, as traffic does.
    for (let z = 3.2; z <= 60; z += 0.4) {
      index.move(car, 3.5, 0.7, z);
      const here = found(index, 3, 4, z - 0.5, z + 0.5);
      expect(here.set.has(car)).toBe(true);
      expect(here.calls).toBe(here.set.size);
      // Never left behind in a cell it has driven out of, never filed twice.
      const cells = Math.floor((z + 2) / 8) - Math.floor((z - 2) / 8) + 1;
      expect(filedIn(index, car)).toBe(cells);
    }
    expect(found(index, 2, 5, 0, 8).set.has(car)).toBe(false);
    expect(found(index, 2, 5, 28, 32).set).toEqual(new Set([post]));
    expect(index.all).toHaveLength(2);
  });

  it('move follows a footprint that turns, crosses the origin, and ignores blocks it does not hold', () => {
    const car = box(-3, 0.6, -3, 2, 1.2, 4, 0);
    const index = new BlockIndex([car]);
    [car.w, car.d] = [car.d, car.w]; // turned a corner
    index.move(car, 1, 0.6, 0.5); // now straddles four cells around the origin
    expect(filedIn(index, car)).toBe(4);
    for (const [x, z] of [[-1, -0.5], [1, -0.5], [-1, 0.5], [2.5, 0.5]]) expect(found(index, x - 0.1, x + 0.1, z - 0.1, z + 0.1).set.has(car)).toBe(true);
    index.remove(car);
    expect(filedIn(index, car)).toBe(0);

    const loose = box(0, 0, 0, 1, 1, 1, 0);
    index.move(loose, 9, 9, 9);
    expect(loose).toMatchObject({ x: 9, y: 9, z: 9 });
    expect(index.has(loose)).toBe(false);
    expect(found(index, 8, 10, 8, 10).calls).toBe(0);
  });

  it('keeps the order within a cell when a neighbour moves through', () => {
    const a = box(1, 1, 1, 1, 2, 1, 0), mover = box(2, 1, 2, 1, 2, 1, 0), c = box(3, 1, 3, 1, 2, 1, 0);
    const index = new BlockIndex([a, mover, c]);
    const order = (): Block[] => { const out: Block[] = []; index.query(0, 7, 0, 7, (b) => out.push(b)); return out; };
    expect(order()).toEqual([a, mover, c]);
    index.move(mover, 2.5, 1, 2.5); // same cell: its place in line is kept
    expect(order()).toEqual([a, mover, c]);
    index.move(mover, 20, 1, 2);
    expect(order()).toEqual([a, c]);
    index.move(mover, 2, 1, 2); // back again: joins at the end
    expect(order()).toEqual([a, c, mover]);
  });
});
