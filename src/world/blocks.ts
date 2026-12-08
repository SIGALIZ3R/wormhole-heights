/**
 * The world is data: a list of axis-aligned blocks. The same list is drawn and collided against,
 * so what you see is what you bump into.
 */
/**
 * box, cyl (upright), sphere, cone (upright) fill their w/h/d bounds. Also:
 * prismX / prismZ: gable roof, a triangular prism whose ridge runs along x / z (flat base at the bottom of the bounds);
 * round: a box with softened corners (cushions, cars, hedges, awnings);
 * dome: upper half of an ellipsoid, flat base at the bottom of the bounds.
 * Collision treats every shape as its bounding box.
 */
export type Shape = 'box' | 'cyl' | 'sphere' | 'cone' | 'prismX' | 'prismZ' | 'round' | 'dome';

export interface Block {
  /** Centre. */
  x: number; y: number; z: number;
  /** Full size along x, y, z. */
  w: number; h: number; d: number;
  color: number;
  shape?: Shape;
  /** Decoration only: drawn, never collided with. */
  ghost?: boolean;
  /** Glows (lamps, screens, portals of light). */
  glow?: boolean;
  /** Can be smashed by a bulked-up player. */
  breakable?: boolean;
  /** Furniture and fittings inside a building: collided with as usual, but only drawn when a camera is within about 70 m. */
  inside?: boolean;
  /** Small outdoor clutter (bins, signs, crates): collided with as usual, but only drawn within about 130 m. */
  detail?: boolean;
  tag?: string;
}

export function box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, extra: Partial<Block> = {}): Block {
  return { x, y, z, w, h, d, color, ...extra };
}

/** Box given by its base centre (x, z), bottom y and size: handier for furniture and buildings. */
export function onFloor(x: number, y0: number, z: number, w: number, h: number, d: number, color: number, extra: Partial<Block> = {}): Block {
  return { x, y: y0 + h / 2, z, w, h, d, color, ...extra };
}

export interface Gap { from: number; to: number; top: number; bottom?: number }

/**
 * A straight wall along x (axis 'x') or z (axis 'z') with door and window gaps.
 * `at` is the fixed coordinate, `a`..`b` the span, gaps are in span coordinates.
 */
export function wall(axis: 'x' | 'z', at: number, a: number, b: number, y0: number, height: number, thick: number, color: number, gaps: Gap[] = [], extra: Partial<Block> = {}): Block[] {
  const out: Block[] = [];
  const piece = (from: number, to: number, bottom: number, top: number): void => {
    if (to - from < 0.01 || top - bottom < 0.01) return;
    const mid = (from + to) / 2;
    const len = to - from;
    const y = (bottom + top) / 2;
    const h = top - bottom;
    out.push(axis === 'x' ? { x: mid, y, z: at, w: len, h, d: thick, color, ...extra } : { x: at, y, z: mid, w: thick, h, d: len, color, ...extra });
  };
  const sorted = [...gaps].sort((g1, g2) => g1.from - g2.from);
  let cursor = a;
  for (const g of sorted) {
    piece(cursor, g.from, y0, y0 + height);
    piece(g.from, g.to, y0 + g.top, y0 + height); // lintel
    if (g.bottom) piece(g.from, g.to, y0, y0 + g.bottom); // sill under a window
    cursor = g.to;
  }
  piece(cursor, b, y0, y0 + height);
  return out;
}

/** Where an indexed block sits: its place in `all` and the cell range it was filed under (the block may have been edited since). */
interface Filed { i: number; x0: number; x1: number; z0: number; z1: number }

/** Uniform grid over x/z for fast overlap queries. Ghost blocks are never filed: nothing collides with them. */
export class BlockIndex {
  private readonly cells = new Map<number, Block[]>();
  private readonly size: number;
  private stamp = 0;
  private readonly seen = new WeakMap<Block, number>();
  private readonly filed = new Map<Block, Filed>();
  /** Every indexed block, in no particular order once something has been removed. Ask has() rather than searching it. */
  readonly all: Block[] = [];

  constructor(blocks: Block[], cellSize = 8) {
    this.size = cellSize;
    for (const b of blocks) this.add(b);
  }

  private key(cx: number, cz: number): number {
    return (cx + 4096) * 8192 + (cz + 4096);
  }

  private put(b: Block, cx: number, cz: number): void {
    const k = this.key(cx, cz);
    const list = this.cells.get(k);
    if (list) list.push(b); else this.cells.set(k, [b]);
  }

  private take(b: Block, cx: number, cz: number): void {
    const k = this.key(cx, cz);
    const list = this.cells.get(k);
    if (!list) return;
    const j = list.indexOf(b);
    if (j >= 0) list.splice(j, 1); // splice, not swap: the order within a cell is the order bodies are pushed out in
    if (!list.length) this.cells.delete(k);
  }

  has(b: Block): boolean {
    return this.filed.has(b);
  }

  add(b: Block): void {
    if (b.ghost || this.filed.has(b)) return;
    const s = this.size;
    const f: Filed = { i: this.all.length, x0: Math.floor((b.x - b.w / 2) / s), x1: Math.floor((b.x + b.w / 2) / s), z0: Math.floor((b.z - b.d / 2) / s), z1: Math.floor((b.z + b.d / 2) / s) };
    this.all.push(b);
    this.filed.set(b, f);
    for (let cx = f.x0; cx <= f.x1; cx++) for (let cz = f.z0; cz <= f.z1; cz++) this.put(b, cx, cz);
  }

  /** Takes a block out again. Only its own cells are visited, so this is cheap however big the world is. */
  remove(b: Block): void {
    const f = this.filed.get(b);
    if (!f) return;
    this.filed.delete(b);
    const last = this.all.pop()!;
    if (last !== b) { this.all[f.i] = last; this.filed.get(last)!.i = f.i; }
    for (let cx = f.x0; cx <= f.x1; cx++) for (let cz = f.z0; cz <= f.z1; cz++) this.take(b, cx, cz);
  }

  /**
   * Puts a block's centre at (x, y, z) and files it again only if it now covers different cells: cheap enough to call every step
   * for things that drive around. Change w and d first if the footprint turns as well. A block that is not indexed is just moved.
   */
  move(b: Block, x: number, y: number, z: number): void {
    b.x = x; b.y = y; b.z = z;
    const f = this.filed.get(b);
    if (!f) return;
    const s = this.size;
    const x0 = Math.floor((x - b.w / 2) / s), x1 = Math.floor((x + b.w / 2) / s), z0 = Math.floor((z - b.d / 2) / s), z1 = Math.floor((z + b.d / 2) / s);
    if (x0 === f.x0 && x1 === f.x1 && z0 === f.z0 && z1 === f.z1) return;
    // Leave the cells it no longer covers, join the new ones, and stay put (same place in line) in those it keeps.
    for (let cx = f.x0; cx <= f.x1; cx++) for (let cz = f.z0; cz <= f.z1; cz++) if (cx < x0 || cx > x1 || cz < z0 || cz > z1) this.take(b, cx, cz);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) if (cx < f.x0 || cx > f.x1 || cz < f.z0 || cz > f.z1) this.put(b, cx, cz);
    f.x0 = x0; f.x1 = x1; f.z0 = z0; f.z1 = z1;
  }

  /** Calls `fn` once for each block whose cells touch the x/z rectangle. */
  query(minX: number, maxX: number, minZ: number, maxZ: number, fn: (b: Block) => void): void {
    const s = this.size;
    const x0 = Math.floor(minX / s), x1 = Math.floor(maxX / s), z0 = Math.floor(minZ / s), z1 = Math.floor(maxZ / s);
    if (x0 === x1 && z0 === z1) { // one cell: nothing can turn up twice
      const list = this.cells.get(this.key(x0, z0));
      if (list) for (const b of list) fn(b);
      return;
    }
    const stamp = ++this.stamp;
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const list = this.cells.get(this.key(cx, cz));
        if (!list) continue;
        for (const b of list) {
          if (this.seen.get(b) === stamp) continue;
          this.seen.set(b, stamp);
          fn(b);
        }
      }
    }
  }
}
