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

/** Uniform grid over x/z for fast overlap queries. */
export class BlockIndex {
  private readonly cells = new Map<number, Block[]>();
  private readonly size: number;
  private stamp = 0;
  private readonly seen = new WeakMap<Block, number>();
  readonly all: Block[] = [];

  constructor(blocks: Block[], cellSize = 8) {
    this.size = cellSize;
    for (const b of blocks) this.add(b);
  }

  private key(cx: number, cz: number): number {
    return (cx + 4096) * 8192 + (cz + 4096);
  }

  add(b: Block): void {
    if (b.ghost) return;
    this.all.push(b);
    const s = this.size;
    for (let cx = Math.floor((b.x - b.w / 2) / s); cx <= Math.floor((b.x + b.w / 2) / s); cx++) {
      for (let cz = Math.floor((b.z - b.d / 2) / s); cz <= Math.floor((b.z + b.d / 2) / s); cz++) {
        const k = this.key(cx, cz);
        let list = this.cells.get(k);
        if (!list) this.cells.set(k, (list = []));
        list.push(b);
      }
    }
  }

  remove(b: Block): void {
    const i = this.all.indexOf(b);
    if (i >= 0) this.all.splice(i, 1);
    for (const list of this.cells.values()) {
      const j = list.indexOf(b);
      if (j >= 0) list.splice(j, 1);
    }
  }

  /** Calls `fn` once for each block whose cells touch the x/z rectangle. */
  query(minX: number, maxX: number, minZ: number, maxZ: number, fn: (b: Block) => void): void {
    const s = this.size;
    const stamp = ++this.stamp;
    for (let cx = Math.floor(minX / s); cx <= Math.floor(maxX / s); cx++) {
      for (let cz = Math.floor(minZ / s); cz <= Math.floor(maxZ / s); cz++) {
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
