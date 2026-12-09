import type { Rng } from '../core/rng';
import type { Hero, Noise } from '../systems/system';
import type { BlockIndex } from '../world/blocks';
import { STREETS, type Spot, type Street } from '../world/kit';
import type { GroundFn } from './collide';
import { haltNpc, steerNpc, type Npc, type NpcPose } from './npc';

/**
 * Townsfolk with something to do. Three layers, none of which knows about three.js:
 * the pavement as a graph (built from the street grid, with crossings at the junctions), a way-finder for the last
 * metres between the pavement and a bench or a stall, and the crowd itself: people who pick an errand, walk it, get
 * interrupted by each other, by the heroes and by anything loud. They stay ordinary Npc bodies: this module only
 * decides where each one is headed this step (steerNpc) and what pose it stands in.
 */

/** Kerb to centre line of every street. */
export const ROAD_HALF = 4.5;
/**
 * How far from a street's centre line people walk: the middle of the strip the street furniture leaves clear
 * (bins, lamps and benches stand between 4.5 and 5.3 m, the slab ends at 6.7 m).
 */
export const WALK_OFF = 6;

// ---------------------------------------------------------------------------------------------------------------
// The street grid as junctions
// ---------------------------------------------------------------------------------------------------------------

/** Where a street along x (h) meets one along z (v), and which of the four arms are really there. */
export interface Junction { x: number; z: number; h: Street; v: Street; /** Arms towards +x, -x, +z, -z. */ e: boolean; w: boolean; s: boolean; n: boolean }

/** Every place two streets meet: crossings, T junctions and corners. A street that ends at another's kerb has no arm beyond it. */
export function findJunctions(streets: readonly Street[] = STREETS): Junction[] {
  const out: Junction[] = [];
  for (const h of streets) {
    if (h.axis !== 'x') continue;
    for (const v of streets) {
      if (v.axis !== 'z' || !(v.at > h.a - 5 && v.at < h.b + 5 && h.at > v.a - 5 && h.at < v.b + 5)) continue;
      out.push({ x: v.at, z: h.at, h, v, e: h.b > v.at + 5, w: h.a < v.at - 5, s: v.b > h.at + 5, n: v.a < h.at - 5 });
    }
  }
  return out;
}

/** Street coordinates (t along it, off across from its centre line) to the map. */
export function onStreet(s: Street, t: number, off: number): [number, number] {
  return s.axis === 'x' ? [t, s.at + off] : [s.at + off, t];
}

/** True on the carriageway of any street (grown by `margin` metres). */
export function onRoad(x: number, z: number, margin = 0, streets: readonly Street[] = STREETS): boolean {
  for (const s of streets) {
    const t = s.axis === 'x' ? x : z, off = (s.axis === 'x' ? z : x) - s.at;
    if (Math.abs(off) < ROAD_HALF + margin && t > s.a - margin && t < s.b + margin) return true;
  }
  return false;
}

/** The heading that looks straight away from the nearest street within `reach` metres (towards the shop fronts), or null out in the open. */
export function awayFromRoad(x: number, z: number, reach = 12, streets: readonly Street[] = STREETS): number | null {
  let best = reach, yaw: number | null = null;
  for (const s of streets) {
    const t = s.axis === 'x' ? x : z, off = (s.axis === 'x' ? z : x) - s.at;
    if (t < s.a - 2 || t > s.b + 2 || Math.abs(off) >= best) continue;
    best = Math.abs(off);
    yaw = s.axis === 'x' ? (off >= 0 ? 0 : Math.PI) : off >= 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  return yaw;
}

/** Where the town is busy: downtown counts triple, the edges hardly at all. Used to spread people out. */
export function townWeight(x: number, z: number): number {
  if (x > -82 && x < 24 && z > 12 && z < 204) return 3;
  if (x < -104 || z < -96 || x > 206 || (x > 140 && z < 10)) return 0.35;
  return 1;
}

// ---------------------------------------------------------------------------------------------------------------
// The pavement graph
// ---------------------------------------------------------------------------------------------------------------

export interface WalkLink { to: number; len: number; /** Leads over a carriageway: only ever at a junction or a dead end. */ crossing: boolean }
export interface WalkNode { x: number; z: number; links: WalkLink[] }

/** What crossing the road costs a route planner on top of the distance: people keep to their side unless it saves a walk. */
const CROSS_COST = 7;

export class WalkGraph {
  readonly nodes: WalkNode[] = [];
  private readonly where = new Map<number, number>();

  /** The node at (x, z), made if there is none within a hand's breadth. */
  node(x: number, z: number): number {
    const key = Math.round(x * 4) * 100003 + Math.round(z * 4);
    const have = this.where.get(key);
    if (have !== undefined) return have;
    this.nodes.push({ x, z, links: [] });
    this.where.set(key, this.nodes.length - 1);
    return this.nodes.length - 1;
  }

  link(a: number, b: number, crossing = false): void {
    if (a === b || a < 0 || b < 0) return;
    const A = this.nodes[a], B = this.nodes[b], len = Math.hypot(A.x - B.x, A.z - B.z);
    if (!A.links.some((l) => l.to === b)) A.links.push({ to: b, len, crossing });
    if (!B.links.some((l) => l.to === a)) B.links.push({ to: a, len, crossing });
  }

  cut(a: number, b: number): void {
    const A = this.nodes[a], B = this.nodes[b];
    A.links = A.links.filter((l) => l.to !== b);
    B.links = B.links.filter((l) => l.to !== a);
  }

  linkOf(a: number, b: number): WalkLink | undefined {
    return this.nodes[a]?.links.find((l) => l.to === b);
  }

  /** Plain pavement from a to b with a node every `gap` metres or so, so there is always one near a front door. */
  run(a: number, b: number, gap = 14): void {
    const A = this.nodes[a], B = this.nodes[b], n = Math.max(1, Math.ceil(Math.hypot(A.x - B.x, A.z - B.z) / gap));
    let last = a;
    for (let i = 1; i < n; i++) {
      const m = this.node(A.x + ((B.x - A.x) * i) / n, A.z + ((B.z - A.z) * i) / n);
      this.link(last, m);
      last = m;
    }
    this.link(last, b);
  }

  /** The node nearest (x, z) that leads somewhere, or -1 if none lies within `reach`. */
  nearest(x: number, z: number, reach = Infinity): number {
    let best = -1, bestD = reach * reach;
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i], d = (n.x - x) * (n.x - x) + (n.z - z) * (n.z - z);
      if (d < bestD && n.links.length) { bestD = d; best = i; }
    }
    return best;
  }

  /**
   * The node on the pavement abreast of (x, z): the nearest point of any plain link, made into a node of its own unless
   * an end of that link is close enough. -1 if no pavement comes within `reach`.
   */
  attach(x: number, z: number, reach = 45): number {
    let a = -1, b = -1, bestD = reach, bt = 0;
    for (let i = 0; i < this.nodes.length; i++) {
      const A = this.nodes[i];
      for (const l of A.links) {
        if (l.to < i || l.crossing || l.len < 1e-6) continue;
        const B = this.nodes[l.to], t = Math.max(0, Math.min(1, ((x - A.x) * (B.x - A.x) + (z - A.z) * (B.z - A.z)) / (l.len * l.len)));
        const d = Math.hypot(A.x + (B.x - A.x) * t - x, A.z + (B.z - A.z) * t - z);
        if (d < bestD) { bestD = d; a = i; b = l.to; bt = t; }
      }
    }
    if (a < 0) return -1;
    const A = this.nodes[a], B = this.nodes[b], len = Math.hypot(A.x - B.x, A.z - B.z);
    if (bt * len < 1.5) return a;
    if ((1 - bt) * len < 1.5) return b;
    const m = this.node(A.x + (B.x - A.x) * bt, A.z + (B.z - A.z) * bt);
    this.cut(a, b);
    this.link(a, m); this.link(m, b);
    return m;
  }

  /** The shortest way from one node to another along the pavement (A*), both ends included; empty if there is none. */
  path(from: number, to: number): number[] {
    const n = this.nodes.length;
    if (from < 0 || to < 0 || from >= n || to >= n) return [];
    if (from === to) return [from];
    const g = new Float64Array(n).fill(Infinity), f = new Float64Array(n), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    const T = this.nodes[to], heap: number[] = [];
    const push = (i: number): void => {
      let k = heap.length;
      heap.push(i);
      while (k > 0) { const up = (k - 1) >> 1; if (f[heap[up]] <= f[i]) break; heap[k] = heap[up]; k = up; }
      heap[k] = i;
    };
    const pop = (): number => {
      const top = heap[0], last = heap.pop()!;
      if (heap.length) {
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && f[heap[c + 1]] < f[heap[c]]) c++;
          if (f[heap[c]] >= f[last]) break;
          heap[k] = heap[c]; k = c;
        }
        heap[k] = last;
      }
      return top;
    };
    g[from] = 0; f[from] = Math.hypot(this.nodes[from].x - T.x, this.nodes[from].z - T.z);
    push(from);
    while (heap.length) {
      const i = pop();
      if (done[i]) continue;
      if (i === to) {
        const out: number[] = [];
        for (let k = to; k >= 0; k = prev[k]) out.push(k);
        return out.reverse();
      }
      done[i] = 1;
      for (const l of this.nodes[i].links) {
        const c = g[i] + l.len + (l.crossing ? CROSS_COST : 0);
        if (done[l.to] || c >= g[l.to]) continue;
        const N = this.nodes[l.to];
        g[l.to] = c; prev[l.to] = i; f[l.to] = c + Math.hypot(N.x - T.x, N.z - T.z);
        push(l.to);
      }
    }
    return [];
  }

  /** The way to the node, among those within `reach` metres of walking, that lies farthest from (x, z): where somebody runs to get away from it. */
  away(from: number, x: number, z: number, reach = 90): number[] {
    const n = this.nodes.length;
    if (from < 0 || from >= n) return [];
    const dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), open = [from];
    dist[from] = 0;
    let best = from, bestD = Math.hypot(this.nodes[from].x - x, this.nodes[from].z - z);
    // Few hundred nodes at most: a plain relaxing queue is quick enough and keeps this short.
    for (let q = 0; q < open.length; q++) {
      const i = open[q];
      for (const l of this.nodes[i].links) {
        const c = dist[i] + l.len;
        if (c >= dist[l.to] || c > reach) continue;
        dist[l.to] = c; prev[l.to] = i;
        open.push(l.to);
      }
    }
    for (let i = 0; i < n; i++) {
      if (dist[i] === Infinity) continue;
      const d = Math.hypot(this.nodes[i].x - x, this.nodes[i].z - z);
      if (d > bestD) { bestD = d; best = i; }
    }
    const out: number[] = [];
    for (let k = best; k >= 0; k = prev[k]) out.push(k);
    return out.reverse();
  }
}

/**
 * Footpaths that are not pavement: across the town green and round its fountain, through the park and over its bandstand,
 * up the hill beside the road to the observatory, out along the pier. Each is a line of points; its ends join the nearest pavement.
 */
export const FOOTPATHS: readonly (readonly (readonly [number, number])[])[] = [
  [[-33, 46], [-20.2, 46], [-15, 51.2], [-9.8, 46], [7, 46]],
  [[-20.2, 46], [-15, 40.8], [-9.8, 46]],
  [[-15, 51.2], [-15, 63.5]],
  [[-5, -93.5], [-5, -110], [-5, -121], [-5, -135], [-5, -148]],
  [[-27, -121], [-5, -121], [10, -121], [26, -121], [44, -121]],
  [[156, -57], [156, -128], [150.5, -137]],
  [[-108, -85], [-139, -85]],
];

/** The pavement of every street, the crossings at every junction and dead end, and the footpaths. */
export function buildWalkGraph(streets: readonly Street[] = STREETS, paths: readonly (readonly (readonly [number, number])[])[] = FOOTPATHS): WalkGraph {
  const g = new WalkGraph(), js = findJunctions(streets), W = WALK_OFF;
  const corner = (j: Junction, sx: number, sz: number): number => g.node(j.x + sx * W, j.z + sz * W);
  for (const j of js) {
    // Round the junction corner to corner: over the road where an arm leaves that way, along the pavement where none does.
    for (const sz of [-1, 1]) g.link(corner(j, -1, sz), corner(j, 1, sz), sz > 0 ? j.s : j.n);
    for (const sx of [-1, 1]) g.link(corner(j, sx, -1), corner(j, sx, 1), sx > 0 ? j.e : j.w);
  }
  for (const s of streets) {
    const mine = js.filter((j) => j.h === s || j.v === s).sort((p, q) => (s.axis === 'x' ? p.x - q.x : p.z - q.z));
    const tOf = (j: Junction): number => (s.axis === 'x' ? j.x : j.z);
    const first = mine[0], last = mine[mine.length - 1];
    const ends: number[][] = [[], []];
    for (const sd of [-1, 1]) {
      const at = (t: number): number => g.node(...onStreet(s, t, sd * W));
      if (!first) { g.run(at(s.a + 0.5), at(s.b - 0.5)); ends[0].push(at(s.a + 0.5)); ends[1].push(at(s.b - 0.5)); continue; }
      for (let i = 0; i + 1 < mine.length; i++) g.run(at(tOf(mine[i]) + W), at(tOf(mine[i + 1]) - W));
      if (s.a < tOf(first) - W - 1) { g.run(at(s.a + 0.5), at(tOf(first) - W)); ends[0].push(at(s.a + 0.5)); }
      if (s.b > tOf(last) + W + 1) { g.run(at(tOf(last) + W), at(s.b - 0.5)); ends[1].push(at(s.b - 0.5)); }
    }
    // Where a street just stops, its two pavements join round the end.
    for (const e of ends) if (e.length === 2) g.link(e[0], e[1], true);
  }
  for (const line of paths) {
    const a = line[0], b = line[line.length - 1];
    const joinA = g.attach(a[0], a[1], 14), joinB = g.attach(b[0], b[1], 14);
    const ids = line.map(([x, z]) => g.node(x, z));
    for (let i = 0; i + 1 < ids.length; i++) g.run(ids[i], ids[i + 1]);
    g.link(joinA, ids[0]); g.link(joinB, ids[ids.length - 1]);
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------
// The last few metres: a way round whatever stands between here and there
// ---------------------------------------------------------------------------------------------------------------

/** Can somebody stand at (x, z)? The game answers from the block index; tests answer however they like. */
export type ClearFn = (x: number, z: number) => boolean;
export type Trail = [number, number][];

/**
 * The game's answer to "can somebody stand here": dry ground (or a deck over the water), and nothing solid between shin
 * and head height in a body's footprint. A wide low platform (a bandstand, a stage) counts as ground with steps, not as
 * an obstacle. Cars come and go, so they do not count either.
 */
export function standable(index: BlockIndex, ground: GroundFn, r = 0.34, h = 1.6): ClearFn {
  return (x, z) => {
    let y = ground(x, z), free = true;
    if (y < -0.3) {
      // Over water only a pier will do.
      let deck = -Infinity;
      index.query(x, x, z, z, (b) => { const top = b.y + b.h / 2; if (Math.abs(b.x - x) < b.w / 2 && Math.abs(b.z - z) < b.d / 2 && top > -0.3 && top < 0.8 && top > deck) deck = top; });
      if (deck === -Infinity) return false;
      y = deck;
    }
    index.query(x - r, x + r, z - r, z + r, (b) => {
      if (!free || b.tag === 'traffic' || Math.abs(b.x - x) >= b.w / 2 + r || Math.abs(b.z - z) >= b.d / 2 + r) return;
      const top = b.y + b.h / 2;
      if (top > y + 0.5 && b.y - b.h / 2 < y + h && !(top <= y + 0.9 && Math.min(b.w, b.d) >= 2.9)) free = false;
    });
    return free;
  };
}

/** True if every step of the straight line from a to b can be stood on (a itself is taken on trust). */
export function lineClear(ax: number, az: number, bx: number, bz: number, clear: ClearFn, step = 0.3): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / step));
  for (let i = 1; i <= n; i++) if (!clear(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
  return true;
}

/**
 * A walkable line of points from a to b (a left out, b last), found on a fine grid and pulled taut, or null if there is no
 * way within `pad` metres of the straight line. If b itself cannot be stood on, the trail ends beside it.
 */
export function findTrail(ax: number, az: number, bx: number, bz: number, clear: ClearFn, cell = 0.35, pad = 5, budget = 6000): Trail | null {
  if (lineClear(ax, az, bx, bz, clear)) return [[bx, bz]];
  const x0 = Math.min(ax, bx) - pad, z0 = Math.min(az, bz) - pad;
  const w = Math.ceil((Math.abs(ax - bx) + 2 * pad) / cell) + 1, h = Math.ceil((Math.abs(az - bz) + 2 * pad) / cell) + 1;
  if (w * h > 90000) return null;
  const state = new Int8Array(w * h), px = (i: number): number => x0 + (i % w) * cell, pz = (i: number): number => z0 + Math.floor(i / w) * cell;
  const ok = (i: number): boolean => (state[i] || (state[i] = clear(px(i), pz(i)) ? 1 : -1)) > 0;
  const cellOf = (x: number, z: number): number => Math.round((z - z0) / cell) * w + Math.round((x - x0) / cell);
  const start = cellOf(ax, az);
  let goal = cellOf(bx, bz), exact = true;
  state[start] = 1;
  if (!ok(goal)) {
    exact = false;
    let found = -1, fd = Infinity;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const c = goal + dz * w + dx, d = dx * dx + dz * dz;
      if (c >= 0 && c < w * h && Math.abs((c % w) - (goal % w)) <= 3 && d < fd && ok(c)) { fd = d; found = c; }
    }
    if (found < 0) return null;
    goal = found;
  }
  const g = new Float32Array(w * h).fill(Infinity), f = new Float32Array(w * h), prev = new Int32Array(w * h).fill(-1), heap: number[] = [];
  const gx = goal % w, gz = Math.floor(goal / w);
  const est = (i: number): number => { const dx = Math.abs((i % w) - gx), dz = Math.abs(Math.floor(i / w) - gz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz); };
  const push = (i: number): void => {
    let k = heap.length;
    heap.push(i);
    while (k > 0) { const up = (k - 1) >> 1; if (f[heap[up]] <= f[i]) break; heap[k] = heap[up]; k = up; }
    heap[k] = i;
  };
  const pop = (): number => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && f[heap[c + 1]] < f[heap[c]]) c++;
        if (f[heap[c]] >= f[last]) break;
        heap[k] = heap[c]; k = c;
      }
      heap[k] = last;
    }
    return top;
  };
  g[start] = 0; f[start] = est(start);
  push(start);
  let reached = false;
  for (let spent = 0; heap.length && spent < budget; spent++) {
    const i = pop();
    if (i === goal) { reached = true; break; }
    if (state[i] === 2) continue;
    state[i] = 2;
    const cx = i % w, cz = Math.floor(i / w);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue;
      const j = nz * w + nx;
      if (state[j] === 2 || !ok(j)) continue;
      // No squeezing between two obstacles that touch at a corner.
      if (dx && dz && (!ok(cz * w + nx) || !ok(nz * w + cx))) continue;
      const c = g[i] + (dx && dz ? 1.414 : 1);
      if (c >= g[j]) continue;
      g[j] = c; prev[j] = i; f[j] = c + est(j);
      push(j);
    }
  }
  if (!reached) return null;
  const raw: Trail = [];
  for (let k = goal; k >= 0 && k !== start; k = prev[k]) raw.push([px(k), pz(k)]);
  raw.reverse();
  if (exact) raw.push([bx, bz]);
  // Pull it taut: from each point go straight to the farthest one in plain sight.
  const out: Trail = [];
  let cx = ax, cz = az;
  for (let i = 0; i < raw.length;) {
    let j = raw.length - 1;
    while (j > i && !lineClear(cx, cz, raw[j][0], raw[j][1], clear, 0.2)) j--;
    out.push(raw[j]);
    [cx, cz] = raw[j];
    i = j + 1;
  }
  return out;
}

/**
 * Fits the pavement graph to the world as built: nodes that ended up inside something are nudged to free ground, links
 * something stands on are led round it, and links with no way round are dropped. Returns how many of each.
 */
export function healGraph(g: WalkGraph, clear: ClearFn, streets: readonly Street[] = STREETS): { moved: number; bent: number; cut: number } {
  const count = { moved: 0, bent: 0, cut: 0 };
  for (const n of g.nodes) {
    if (!n.links.length || clear(n.x, n.z)) continue;
    const road = onRoad(n.x, n.z, 0, streets);
    search: for (const r of [0.4, 0.8, 1.2, 1.7, 2.3]) for (let k = 0; k < 8; k++) {
      const x = n.x + Math.cos((k * Math.PI) / 4) * r, z = n.z + Math.sin((k * Math.PI) / 4) * r;
      if (!clear(x, z) || (!road && onRoad(x, z, 0.3, streets))) continue;
      n.x = x; n.z = z;
      count.moved++;
      break search;
    }
  }
  for (const n of g.nodes) for (const l of n.links) l.len = Math.hypot(g.nodes[l.to].x - n.x, g.nodes[l.to].z - n.z);
  const todo: [number, number, boolean][] = [];
  g.nodes.forEach((A, a) => { for (const l of A.links) if (l.to > a && !lineClear(A.x, A.z, g.nodes[l.to].x, g.nodes[l.to].z, clear)) todo.push([a, l.to, l.crossing]); });
  for (const [a, b, crossing] of todo) {
    const A = g.nodes[a], B = g.nodes[b];
    // A detour may leave the pavement by a step or two, but never wanders across a road it was not crossing anyway.
    const trail = clear(B.x, B.z) ? findTrail(A.x, A.z, B.x, B.z, (x, z) => clear(x, z) && (crossing || !onRoad(x, z, -0.2, streets)), 0.35, 4) : null;
    g.cut(a, b);
    if (!trail) { count.cut++; continue; }
    let last = a;
    for (let i = 0; i + 1 < trail.length; i++) { const m = g.node(trail[i][0], trail[i][1]); g.link(last, m, crossing); last = m; }
    g.link(last, b, crossing);
    count.bent++;
  }
  return count;
}

// ---------------------------------------------------------------------------------------------------------------
// The crowd
// ---------------------------------------------------------------------------------------------------------------

/** What shows over a head for a moment: startled, pleased, chatting, puzzled, dozing. */
export type EmoteKind = 'alert' | 'note' | 'dots' | 'query' | 'zed';

/** Things the crowd wants heard or shown that it cannot do itself. */
export type CrowdEvent = { type: 'scream'; x: number; y: number; z: number } | { type: 'door'; x: number; y: number; z: number };

export interface CrowdOptions {
  seats?: readonly Spot[];
  stalls?: readonly Spot[];
  doors?: readonly Spot[];
  /** Can a body stand at (x, z)? With it people find their way round whatever stands between the pavement and a bench. */
  clear?: ClearFn;
  /** Height of the ground at (x, z): where somebody sitting has their feet. */
  floor?: (x: number, z: number) => number;
  /** Is a car on, or about to reach, the crossing from (ax, az) to (bx, bz)? People wait at the kerb while it is. */
  traffic?: (ax: number, az: number, bx: number, bz: number) => boolean;
  /** People farther than this from every hero stand still and think of nothing. Metres. */
  range?: number;
  /** Is the standing place called `name` worth going to now? (An act's audience spots are only while the act is on.) */
  open?: (name: string) => boolean;
}

type Step =
  | { do: 'walk'; to: number }
  | { do: 'trail'; pts: Trail }
  | { do: 'wait'; t: number; pose: NpcPose; face?: number | null; emote?: EmoteKind }
  | { do: 'sit'; seat: number; t: number; phase: number }
  | { do: 'queue'; q: number; t: number; patience: number }
  | { do: 'stand'; at: number; t: number }
  | { do: 'pace'; k: number }
  | { do: 'emote'; kind: EmoteKind }
  | { do: 'door' };

/** What somebody is out to do: 'shop' walks into a building, 'sit' takes a bench, 'queue' lines up at a counter, 'stand' waits for a bus or watches the busker. */
export type Errand = 'shop' | 'sit' | 'queue' | 'stand' | 'browse' | 'jog' | 'home' | 'stroll';

export interface Person {
  npc: Npc;
  /** A vendor keeps to a post behind a counter; everybody else runs errands. */
  vendor: boolean;
  /** Personality: walking pace (1 is average), how readily they stop to talk, how little a bang upsets them. */
  pace: number; chatty: number; brave: number;
  /** Out for a run more often than not. */
  jogger: boolean;
  /** Not from round here: does everything a little wrong. */
  odd: boolean;
  /** Pavement node they live by, and the one they last walked through. */
  home: number; at: number;
  mode: 'think' | 'plan' | 'flee' | 'cower' | 'calm' | 'post' | 'dead';
  errand: Errand | null;
  plan: Step[];
  /** Seconds left in the current mode, where it is timed. */
  t: number;
  /** Shown over the head while emoteT > 0. */
  emote: EmoteKind; emoteT: number;
  /** A claimed bench place, standing place or queue: indices into the crowd's sites, -1 for none. */
  seat: number; stand: number; queue: number;
  chat: Person | null; chatT: number; chatCd: number;
  waveT: number; waveCd: number; waveAt: number;
  flinchT: number;
  /** A sidestep out of a hero's way: where to, and for how long. */
  sideT: number; sideX: number; sideZ: number;
  // The walk in hand.
  route: number[] | null; leg: number; fromX: number; fromZ: number; onCrossing: boolean; hold: number; haste: number;
  detour: Trail | null;
  progT: number; progX: number; progZ: number; progAt: number; stuck: number; fails: number;
  /** A vendor's post, and whether they sit at it. */
  postX: number; postZ: number; postY: number; postYaw: number; postSeated: boolean; postQueue: number;
  /** How long this one has been sitting: for the slide on and off the seat. */
  sitK: number; outX: number; outZ: number;
  spin: number;
}

interface Site { x: number; z: number; node: number; trail: Trail | null | undefined }
interface SeatSite extends Site { spot: Spot; by: Person | null; reserved: boolean }
interface StandSite extends Site { spot: Spot; by: Person | null; name: string }
interface QueueSite extends Site { name: string; spots: Spot[]; line: Person[]; cap: number; seller: Person | null; serving: boolean }
interface DoorSite extends Site { spot: Spot; inX: number; inZ: number }

const fwd = (yaw: number): [number, number] => [Math.sin(yaw), Math.cos(yaw)];
const wrap = (a: number): number => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const SELLER = /\(seller\)$/;
/** A place to stand at a shop counter, across from whoever serves. */
const CUSTOMER = /\(customer\)$/;
/** Names of places where people line up at a counter rather than just stand about. */
const COUNTER = /cart|stall|stand|grocer|bakery|bric|phone|sale|kiosk/i;

/** Distance from (x, z) to the nearest street's centre line. */
function streetDistance(x: number, z: number, streets: readonly Street[]): number {
  let best = Infinity;
  for (const s of streets) {
    const t = s.axis === 'x' ? x : z, off = (s.axis === 'x' ? z : x) - s.at;
    best = Math.min(best, Math.hypot(off, t - Math.max(s.a, Math.min(s.b, t))));
  }
  return best;
}

/**
 * Doors as the crowd wants them: on the threshold, looking out of the building. Lists that give them the other way round
 * (a spot on the pavement 1.5 m in front of the door, looking in) are turned about. Which way a list is written is read
 * off the doors that stand by a street: a door looks out if a step forward from it is a step towards the road.
 */
export function facingOut(doors: readonly Spot[], streets: readonly Street[] = STREETS): Spot[] {
  let out = 0, inward = 0;
  for (const d of doors) {
    const [fx, fz] = fwd(d.yaw), here = streetDistance(d.x, d.z, streets);
    if (here > 14) continue;
    if (streetDistance(d.x + fx * 2, d.z + fz * 2, streets) < here) out++; else inward++;
  }
  if (inward <= out) return [...doors];
  return doors.map((d) => ({ ...d, x: d.x + Math.sin(d.yaw) * 1.5, z: d.z + Math.cos(d.yaw) * 1.5, yaw: wrap(d.yaw + Math.PI) }));
}

export class Crowd {
  readonly people: Person[] = [];
  readonly seats: SeatSite[] = [];
  readonly stands: StandSite[] = [];
  readonly queues: QueueSite[] = [];
  readonly doors: DoorSite[] = [];
  private readonly clear?: ClearFn;
  private readonly floor: (x: number, z: number) => number;
  private readonly traffic?: (ax: number, az: number, bx: number, bz: number) => boolean;
  private readonly range: number;
  private readonly open: (name: string) => boolean;
  private readonly events: CrowdEvent[] = [];
  private readonly cells = new Map<number, Person[]>();
  private readonly still: number[] = [];
  private readonly sellers: Spot[];
  private readonly indoors: Spot[];
  private screamCd = 0;
  private tick = 0;

  constructor(readonly graph: WalkGraph, private readonly rng: Rng, opts: CrowdOptions = {}) {
    this.clear = opts.clear; this.traffic = opts.traffic; this.floor = opts.floor ?? (() => 0); this.range = opts.range ?? 140; this.open = opts.open ?? (() => true);
    this.sellers = (opts.stalls ?? []).filter((s) => SELLER.test(s.name ?? ''));
    // Indoors is only reached through a door: nobody is sent there on an errand, but some people are simply found there.
    this.indoors = (opts.seats ?? []).filter((s) => s.inside && !SELLER.test(s.name ?? ''));
    this.indoors.push(...(opts.stalls ?? []).filter((s) => s.inside && CUSTOMER.test(s.name ?? '')));
    for (const spot of opts.seats ?? []) {
      if (spot.inside && !SELLER.test(spot.name ?? '')) continue;
      const node = graph.attach(spot.x, spot.z);
      if (node >= 0) this.seats.push({ spot, node, x: spot.x, z: spot.z, trail: undefined, by: null, reserved: SELLER.test(spot.name ?? '') || spot.name === 'Busker' });
    }
    const groups = new Map<string, Spot[]>();
    for (const spot of opts.stalls ?? []) {
      const name = spot.name ?? '';
      if (SELLER.test(name) || spot.inside) continue;
      const sold = (opts.stalls ?? []).some((s) => s.name === `${name} (seller)`) || (opts.seats ?? []).some((s) => s.name === `${name} (seller)`);
      if (name && (sold || COUNTER.test(name))) { const g = groups.get(name); if (g) g.push(spot); else groups.set(name, [spot]); continue; }
      const node = graph.attach(spot.x, spot.z);
      if (node >= 0) this.stands.push({ spot, node, x: spot.x, z: spot.z, trail: undefined, by: null, name });
    }
    for (const [name, spots] of groups) {
      const back = spots[spots.length - 1], node = graph.attach(back.x, back.z);
      if (node >= 0) this.queues.push({ name, spots, node, x: back.x, z: back.z, trail: undefined, line: [], cap: spots.length + 2, seller: null, serving: false });
    }
    for (const spot of facingOut(opts.doors ?? [])) {
      const [fx, fz] = fwd(spot.yaw), x = spot.x + fx * 1.5, z = spot.z + fz * 1.5, node = graph.attach(x, z, 30);
      if (node >= 0) this.doors.push({ spot, node, x, z, trail: undefined, inX: spot.x - fx * 3, inZ: spot.z - fz * 3 });
    }
  }

  /** The posts a vendor should be stood at: behind every counter that has a place for one, and on the busker's stool. */
  posts(): { x: number; z: number; y: number | undefined; yaw: number; seated: boolean; name: string; inside: boolean }[] {
    return [...this.sellers.map((s) => ({ ...s, seated: false })), ...this.seats.filter((s) => s.reserved).map((s) => ({ ...s.spot, seated: true }))]
      .map((s) => ({ x: s.x, z: s.z, y: s.y, yaw: s.yaw, seated: s.seated, name: s.name ?? '', inside: !!s.inside }));
  }

  /** Outdoor seats nobody has (benches, cafe chairs, the lookout): seat a few people with addVendor and the town is sat in from the first minute. */
  benches(): { x: number; z: number; y: number | undefined; yaw: number; seated: boolean; name: string }[] {
    return this.seats.filter((s) => !s.reserved && !s.by).map((s) => ({ x: s.spot.x, z: s.spot.z, y: s.spot.y, yaw: s.spot.yaw, seated: true, name: s.spot.name ?? '' }));
  }

  /** Seats inside buildings (cafe chairs, waiting rooms, pews): give some of them to addVendor and there is somebody in when a hero looks in. */
  regulars(): { x: number; z: number; y: number | undefined; yaw: number; seated: boolean; name: string }[] {
    return this.indoors.map((s) => ({ x: s.x, z: s.z, y: s.y, yaw: s.yaw, seated: !CUSTOMER.test(s.name ?? ''), name: s.name ?? '' }));
  }

  /** Takes a creature on as one of the townsfolk. Its home is the pavement nearest where it stands. */
  add(npc: Npc, odd = npc.kind === 'alien'): Person {
    const r = this.rng, home = this.graph.nearest(npc.body.x, npc.body.z);
    const p: Person = {
      npc, vendor: false, pace: odd ? r.range(0.8, 1.2) : r.range(0.78, 1.18), chatty: r.range(0.15, 1), brave: r.next(), jogger: !odd && r.next() < 0.09, odd,
      home, at: home, mode: 'think', errand: null, plan: [], t: r.range(0, 3), emote: 'dots', emoteT: 0, seat: -1, stand: -1, queue: -1,
      chat: null, chatT: 0, chatCd: r.range(0, 12), waveT: 0, waveCd: r.range(0, 6), waveAt: 0, flinchT: 0, sideT: 0, sideX: 0, sideZ: 0,
      route: null, leg: 0, fromX: npc.body.x, fromZ: npc.body.z, onCrossing: false, hold: 0, haste: 1, detour: null,
      progT: 0, progX: npc.body.x, progZ: npc.body.z, progAt: -9, stuck: 0, fails: 0,
      postX: 0, postZ: 0, postY: 0, postYaw: 0, postSeated: false, postQueue: -1, sitK: 0, outX: 0, outZ: 0, spin: 0,
    };
    npc.busy = true; npc.going = false;
    npc.facing = r.range(-Math.PI, Math.PI);
    this.people.push(p);
    return p;
  }

  /** Takes a creature on as the keeper of a post (from posts()): it stays there, serves whoever queues, and ducks rather than runs. */
  addVendor(npc: Npc, post: { x: number; z: number; y?: number; yaw: number; seated: boolean; name: string }): Person {
    const p = this.add(npc, false);
    p.vendor = true; p.mode = 'post'; p.jogger = false;
    p.postX = post.x; p.postZ = post.z; p.postYaw = post.yaw; p.postSeated = post.seated;
    p.postY = post.seated ? (post.y ?? this.floor(post.x, post.z) + 0.48) - 0.48 : post.y ?? this.floor(post.x, post.z);
    const name = post.name.replace(SELLER, '').trim();
    p.postQueue = this.queues.findIndex((q) => q.name === name);
    if (p.postQueue >= 0) this.queues[p.postQueue].seller = p;
    // Whatever seat they were given is theirs: nobody on an errand sits down on top of them.
    const seat = this.seats.findIndex((s) => s.spot.x === post.x && s.spot.z === post.z);
    if (seat >= 0) this.seats[seat].by = p;
    npc.homeX = post.x; npc.homeZ = post.z;
    npc.facing = post.yaw;
    return p;
  }

  // --- Small helpers ---------------------------------------------------------------------------------------------

  private say(p: Person, kind: EmoteKind, seconds = 1.6): void { p.emote = kind; p.emoteT = seconds; }

  private face(p: Person, yaw: number, dt: number): void { p.npc.facing += wrap(yaw - p.npc.facing) * Math.min(1, 9 * dt); }

  /** The pavement node this person can be taken to stand at: the one they last passed if still near it, else the nearest. */
  private nodeOf(p: Person): number {
    const b = p.npc.body, n = this.graph.nodes[p.at];
    if (n && n.links.length && Math.hypot(n.x - b.x, n.z - b.z) < 2.5) return p.at;
    const near = this.graph.nearest(b.x, b.z);
    return near >= 0 ? near : p.at;
  }

  private trailTo(site: Site): Trail | null {
    if (site.trail === undefined) {
      const base = this.graph.nodes[site.node], clear = this.clear, road = onRoad(site.x, site.z, -0.3);
      // The way from the pavement to a bench or a counter never takes a short cut over a road.
      site.trail = clear ? findTrail(base.x, base.z, site.x, site.z, road ? clear : (x, z) => clear(x, z) && !onRoad(x, z, -0.3)) : [[site.x, site.z]];
      if (site.trail && !site.trail.length) site.trail = null;
    }
    return site.trail;
  }

  /** There and back again: the steps that take somebody from the pavement to a site, do `mid` there, and bring them back. */
  private visit(site: Site, mid: Step[]): Step[] | null {
    const trail = this.trailTo(site);
    if (!trail) return null;
    const base = this.graph.nodes[site.node], back: Trail = [...trail].reverse().slice(1);
    back.push([base.x, base.z]);
    return [{ do: 'walk', to: site.node }, { do: 'trail', pts: [...trail] }, ...mid, { do: 'trail', pts: back }];
  }

  /** Where the k-th in a queue stands, and which way they look: the marked places first, then on behind the last of them. */
  private slot(q: QueueSite, k: number): [number, number, number] {
    const n = q.spots.length;
    if (k < n) return [q.spots[k].x, q.spots[k].z, q.spots[k].yaw];
    const last = q.spots[n - 1], [fx, fz] = fwd(last.yaw);
    let dx = -fx, dz = -fz;
    if (n > 1) { const l = Math.hypot(last.x - q.spots[0].x, last.z - q.spots[0].z) || 1; dx = (last.x - q.spots[0].x) / l; dz = (last.z - q.spots[0].z) / l; }
    return [last.x + dx * 0.95 * (k - n + 1), last.z + dz * 0.95 * (k - n + 1), Math.atan2(-dx, -dz)];
  }

  /** Where to stand to sit down on a seat: in front of it if there is room, else beside it. */
  private approach(s: SeatSite): void {
    if (s.trail !== undefined) return;
    const yaw = s.spot.yaw, base = this.graph.nodes[s.node], clear = this.clear;
    let best: Trail | null = null;
    for (const [turn, r] of [[0, 0.7], [0.6, 0.8], [-0.6, 0.8], [Math.PI / 2, 0.75], [-Math.PI / 2, 0.75], [0, 1.1], [2.2, 0.9], [-2.2, 0.9], [Math.PI, 0.8]] as const) {
      const x = s.spot.x + Math.sin(yaw + turn) * r, z = s.spot.z + Math.cos(yaw + turn) * r;
      if (onRoad(x, z, 0.2)) continue;
      if (!clear) { s.x = x; s.z = z; s.trail = [[x, z]]; return; }
      if (!clear(x, z)) continue;
      const trail = findTrail(base.x, base.z, x, z, (px, pz) => clear(px, pz) && !onRoad(px, pz, -0.3));
      if (trail && trail.length && Math.hypot(trail[trail.length - 1][0] - x, trail[trail.length - 1][1] - z) < 0.1) { s.x = x; s.z = z; best = trail; break; }
    }
    s.trail = best;
  }

  /** Lets go of everything a person holds (seat, place, queue, chat) and forgets the errand. */
  private drop(p: Person): void {
    const n = p.npc;
    if (p.seat >= 0 && !p.vendor) {
      const s = this.seats[p.seat];
      if (s.by === p) s.by = null;
      if (n.driven) { n.driven = false; n.body.x = p.outX; n.body.z = p.outZ; n.body.vx = n.body.vy = n.body.vz = 0; }
      p.seat = -1;
    }
    if (p.stand >= 0) { if (this.stands[p.stand].by === p) this.stands[p.stand].by = null; p.stand = -1; }
    if (p.queue >= 0) { const q = this.queues[p.queue], i = q.line.indexOf(p); if (i >= 0) q.line.splice(i, 1); p.queue = -1; }
    this.hangUp(p);
    p.plan = []; p.errand = null; p.route = null; p.detour = null; p.onCrossing = false; p.hold = 0; p.haste = 1; p.sideT = 0; p.waveT = 0;
    haltNpc(n);
  }

  private hangUp(p: Person): void {
    const o = p.chat;
    p.chat = null;
    p.chatCd = this.rng.range(25, 55);
    if (o && o.chat === p) { o.chat = null; o.chatCd = this.rng.range(25, 55); }
  }

  // --- Errands ---------------------------------------------------------------------------------------------------

  /** One of the sites near a person, the nearer the likelier. */
  private near<T extends Site>(list: T[], p: Person, reach: number, ok: (s: T) => boolean): number {
    const b = p.npc.body, found: number[] = [], weight: number[] = [];
    let sum = 0;
    for (let i = 0; i < list.length; i++) {
      const s = list[i], d = Math.hypot(s.x - b.x, s.z - b.z);
      if (d > reach || s.trail === null || !ok(s)) continue;
      found.push(i); weight.push(1 / (10 + d)); sum += weight[weight.length - 1];
    }
    let k = this.rng.next() * sum;
    for (let i = 0; i < found.length; i++) if ((k -= weight[i]) <= 0) return found[i];
    return found.length ? found[found.length - 1] : -1;
  }

  /** A pavement node between `min` and `max` metres off, busier parts of town first. */
  private somewhere(p: Person, min: number, max: number, busy = false): number {
    const b = p.npc.body, nodes = this.graph.nodes;
    for (let tries = 0; tries < 24; tries++) {
      const i = this.rng.int(0, nodes.length - 1), n = nodes[i], d = Math.hypot(n.x - b.x, n.z - b.z);
      if (d < min || d > max || !n.links.length || n.links.every((l) => l.crossing)) continue;
      if (onRoad(n.x, n.z)) continue;
      if (busy && tries < 16 && townWeight(n.x, n.z) < 3) continue;
      if (this.rng.next() * 3 < townWeight(n.x, n.z) || tries > 16) return i;
    }
    return -1;
  }

  private choose(p: Person): void {
    const r = this.rng, here = this.nodeOf(p);
    p.at = here;
    // A street act going on nearby draws people: stopping to watch is a lot likelier then.
    const b = p.npc.body, show = this.stands.some((s) => !s.by && /^audience: /i.test(s.name) && Math.hypot(s.x - b.x, s.z - b.z) < 50 && this.open(s.name));
    const options: [Errand, number][] = [['shop', this.doors.length ? 3 : 0], ['sit', 3.4], ['queue', 1.7], ['stand', show ? 6 : 1.5], ['browse', 2.4], ['jog', p.jogger ? 4 : 0.12], ['home', 1], ['stroll', 1.2]];
    for (let attempt = 0; attempt < 4; attempt++) {
      let k = r.next() * options.reduce((s, o) => s + o[1], 0), pick: Errand = 'stroll';
      for (const [name, w] of options) if ((k -= w) < 0) { pick = name; break; }
      const plan = this.make(p, pick);
      if (plan) { p.plan = plan; p.errand = pick; p.mode = 'plan'; p.route = null; return; }
      const o = options.find((x) => x[0] === pick);
      if (o) o[1] = 0;
    }
    p.t = r.range(2, 5);
  }

  private make(p: Person, errand: Errand): Step[] | null {
    const r = this.rng;
    switch (errand) {
      case 'shop': {
        const i = this.near(this.doors, p, 170, () => true);
        if (i < 0) return null;
        const d = this.doors[i];
        return this.visit(d, [{ do: 'door' }, { do: 'trail', pts: [[d.spot.x, d.spot.z], [d.inX, d.inZ]] }, { do: 'wait', t: r.range(6, 18), pose: r.next() < 0.4 ? 'talk' : 'idle' }, { do: 'trail', pts: [[d.spot.x, d.spot.z], [d.x, d.z]] }, { do: 'door' }]);
      }
      case 'sit': {
        const i = this.near(this.seats, p, 110, (s) => !s.by && !s.reserved);
        if (i < 0) return null;
        const s = this.seats[i];
        this.approach(s);
        const plan = this.visit(s, [{ do: 'sit', seat: i, t: r.range(22, 70), phase: 0 }]);
        if (!plan) return null;
        s.by = p; p.seat = i;
        return plan;
      }
      case 'queue': {
        const i = this.near(this.queues, p, 120, (q) => q.line.length < q.cap);
        if (i < 0) return null;
        const q = this.queues[i], plan = this.visit(q, [{ do: 'queue', q: i, t: r.range(3, 7), patience: r.range(40, 70) }, { do: 'emote', kind: p.odd ? 'query' : 'note' }]);
        if (!plan) return null;
        q.line.push(p); p.queue = i;
        return plan;
      }
      case 'stand': {
        const i = this.near(this.stands, p, 120, (s) => !s.by && this.open(s.name));
        if (i < 0) return null;
        const s = this.stands[i], bus = /^bus stop/i.test(s.name), plan = this.visit(s, [{ do: 'stand', at: i, t: bus ? r.range(12, 34) : /crossing/i.test(s.name) ? r.range(4, 8) : r.range(8, 20) }]);
        if (!plan) return null;
        s.by = p; p.stand = i;
        return plan;
      }
      case 'browse': {
        const first = this.somewhere(p, 20, 130, true);
        if (first < 0) return null;
        const plan: Step[] = [];
        let at = first;
        for (let k = r.int(1, 3); k > 0; k--) {
          const n = this.graph.nodes[at];
          plan.push({ do: 'walk', to: at }, { do: 'wait', t: r.range(3, 8), pose: 'idle', face: p.odd ? null : awayFromRoad(n.x, n.z) });
          const on = n.links.filter((l) => !l.crossing);
          if (!on.length) break;
          at = r.pick(on).to;
        }
        return plan;
      }
      case 'jog': {
        const plan: Step[] = [{ do: 'pace', k: 1.9 }];
        for (let k = r.int(2, 3); k > 0; k--) { const n = this.somewhere(p, 50, 150); if (n >= 0) plan.push({ do: 'walk', to: n }); }
        if (plan.length < 2) return null;
        plan.push({ do: 'walk', to: p.home }, { do: 'pace', k: 1 }, { do: 'wait', t: r.range(4, 8), pose: 'idle' });
        return plan;
      }
      case 'home': {
        const h = this.graph.nodes[p.home];
        if (!h || Math.hypot(h.x - p.npc.body.x, h.z - p.npc.body.z) < 12) return null;
        return [{ do: 'walk', to: p.home }, { do: 'wait', t: r.range(8, 20), pose: 'idle', face: p.odd ? null : awayFromRoad(h.x, h.z) }];
      }
      default: {
        const n = this.somewhere(p, 30, 120);
        return n < 0 ? null : [{ do: 'walk', to: n }, { do: 'wait', t: r.range(1, 4), pose: 'idle' }];
      }
    }
  }

  // --- Walking ---------------------------------------------------------------------------------------------------

  /**
   * Steers a person along the leg from (ax, az) to (tx, tz) for one step, keeping right, giving way and staying on the
   * pavement. 1 when they are there, 2 when they cannot get there, 0 otherwise.
   */
  private follow(p: Person, ax: number, az: number, tx: number, tz: number, dt: number, kind: 'pave' | 'cross' | 'free', heroes: readonly Hero[], last: boolean, pose: NpcPose = 'walk', rush = 1): 0 | 1 | 2 {
    const n = p.npc, b = n.body, pace = p.pace * p.haste * rush;
    // Checking in once a second: no ground gained means something is in the way.
    if (p.progAt !== this.tick - 1) { p.progT = 0; p.progX = b.x; p.progZ = b.z; }
    p.progAt = this.tick;
    p.progT += dt;
    if (p.progT >= 1) {
      const moved = Math.hypot(b.x - p.progX, b.z - p.progZ);
      p.progT = 0; p.progX = b.x; p.progZ = b.z;
      if (moved < 0.35 * pace) {
        // First look for a way round; if there is none, or it did not help either, say so.
        if (++p.stuck >= 3) { p.stuck = 0; p.detour = null; return 2; }
        p.detour = this.clear ? findTrail(b.x, b.z, tx, tz, this.clear, 0.35, 4, 2500) : null;
        if (!p.detour && p.stuck >= 2) { p.stuck = 0; return 2; }
      } else p.stuck = 0;
    }
    if (p.detour) {
      const d = p.detour[0];
      if (!d) p.detour = null;
      else {
        if (Math.hypot(d[0] - b.x, d[1] - b.z) < 0.35) p.detour.shift();
        else steerNpc(n, d[0], d[1], pace, pose);
        return 0;
      }
    }
    let lx = tx - ax, lz = tz - az;
    const len = Math.hypot(lx, lz) || 1;
    lx /= len; lz /= len;
    // Keep to the right of the leg, so two streams pass each other.
    const rx = -lz, rz = lx, keep = kind === 'free' ? 0 : 0.32;
    const gx = tx + rx * keep, gz = tz + rz * keep;
    const dx = gx - b.x, dz = gz - b.z, dist = Math.hypot(dx, dz);
    const past = (b.x - gx) * lx + (b.z - gz) * lz;
    if (dist < (last || kind === 'free' ? 0.28 : 0.6) || (kind !== 'free' && !last && past > -0.15 && Math.abs((b.x - tx) * rx + (b.z - tz) * rz) < 1.3)) return 1;
    let sx = dx / dist, sz = dz / dist;
    // Give way: to heroes generously, to each other just enough.
    let push = 0;
    const cx = Math.floor(b.x / 2), cz = Math.floor(b.z / 2);
    for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
      const list = this.cells.get(ix * 4099 + iz);
      if (list) for (const o of list) {
        if (o === p) continue;
        const ox = o.npc.body.x - b.x, oz = o.npc.body.z - b.z, ahead = ox * sx + oz * sz, side = ox * rx + oz * rz, d = Math.hypot(ox, oz);
        if (ahead > -0.1 && d < 1.3) push += (side > 0.05 ? -1 : 1) * (1.3 - d);
      }
    }
    for (const h of heroes) {
      const ox = h.x - b.x, oz = h.z - b.z, ahead = ox * sx + oz * sz, side = ox * rx + oz * rz, d = Math.hypot(ox, oz);
      if (ahead > -0.2 && d < 2.1 && Math.abs(h.y - b.y) < 2.5) push += (side > 0 ? -1 : 1) * (2.1 - d) * 1.4;
    }
    push = Math.max(-1, Math.min(1, push));
    sx += rx * push * 1.1; sz += rz * push * 1.1;
    const sl = Math.hypot(sx, sz) || 1, ahead = Math.min(1.6, Math.max(dist, 0.6));
    let px = b.x + (sx / sl) * ahead, pz = b.z + (sz / sl) * ahead;
    if (!push && dist < 1.6) { px = gx; pz = gz; }
    if (kind !== 'free') {
      // However hard somebody is dodging, they stay on the strip of pavement (or the stripes of the crossing).
      const along = (px - ax) * lx + (pz - az) * lz, off = (px - ax) * rx + (pz - az) * rz, lim = kind === 'cross' ? 0.9 : 0.72;
      const fromLine = (b.x - ax) * rx + (b.z - az) * rz;
      // Somebody who is off the line already (pushed, or coming back from a bench) is led back, not held to it.
      if (Math.abs(fromLine) < 1.4) { const o = Math.max(-lim, Math.min(lim, off)); px = ax + lx * along + rx * o; pz = az + lz * along + rz * o; }
    }
    steerNpc(n, px, pz, pace, pose);
    return 0;
  }

  /** Runs the step at the head of a person's plan. */
  private act(p: Person, dt: number, heroes: readonly Hero[]): void {
    const n = p.npc, b = n.body, s = p.plan[0], g = this.graph;
    if (!s) { p.mode = 'think'; p.t = this.rng.range(0.4, 2.5); p.errand = null; haltNpc(n); return; }
    const next = (): void => { p.plan.shift(); p.route = null; p.leg = 0; p.fromX = b.x; p.fromZ = b.z; p.stuck = 0; p.progT = 0; p.progX = b.x; p.progZ = b.z; p.hold = 0; p.detour = null; };
    const giveUp = (): void => {
      this.drop(p);
      p.mode = 'think'; p.t = this.rng.range(1, 3);
      p.fails++;
    };
    switch (s.do) {
      case 'walk': {
        if (!p.route) {
          const from = this.nodeOf(p);
          p.route = g.path(from, s.to);
          if (!p.route.length) { giveUp(); return; }
          p.leg = Math.hypot(g.nodes[from].x - b.x, g.nodes[from].z - b.z) < 0.9 && p.route.length > 1 ? 1 : 0;
          p.fromX = b.x; p.fromZ = b.z; p.onCrossing = false; p.hold = 0;
        }
        if (p.leg >= p.route.length) { p.at = s.to; p.fails = 0; next(); return; }
        const id = p.route[p.leg], T = g.nodes[id], prev = p.leg > 0 ? p.route[p.leg - 1] : -1;
        const crossing = prev >= 0 && !!g.linkOf(prev, id)?.crossing;
        const ax = prev >= 0 ? g.nodes[prev].x : p.fromX, az = prev >= 0 ? g.nodes[prev].z : p.fromZ;
        if (crossing && !p.onCrossing) {
          // Look both ways. Nobody waits for ever, though: the cars brake for whoever is on the road.
          if (this.traffic?.(ax, az, T.x, T.z) && p.hold < 5) { p.hold += dt; haltNpc(n); this.face(p, Math.atan2(T.x - b.x, T.z - b.z), dt); return; }
          p.onCrossing = true; p.hold = 0;
        }
        const res = this.follow(p, ax, az, T.x, T.z, dt, crossing ? 'cross' : prev >= 0 ? 'pave' : 'free', heroes, p.leg === p.route.length - 1);
        if (res === 1) { p.at = id; p.leg++; p.onCrossing = false; p.stuck = 0; } else if (res === 2) giveUp();
        return;
      }
      case 'trail': {
        if (p.leg >= s.pts.length) { next(); return; }
        const T = s.pts[p.leg], A = p.leg > 0 ? s.pts[p.leg - 1] : [p.fromX, p.fromZ];
        const res = this.follow(p, A[0], A[1], T[0], T[1], dt, 'free', heroes, true);
        if (res === 1) p.leg++; else if (res === 2) giveUp();
        return;
      }
      case 'wait': {
        haltNpc(n);
        if (p.sideT <= 0) n.pose = s.pose;
        if (s.face !== undefined && s.face !== null) this.face(p, s.face, dt);
        else if (p.odd) n.facing += dt * 1.3 * Math.sin(p.spin += dt * 0.7); // looking at everything, slowly
        s.t -= dt;
        if (s.t <= 0) { if (s.emote) this.say(p, s.emote); next(); }
        return;
      }
      case 'sit': {
        const seat = this.seats[s.seat];
        if (!seat || seat.by !== p) { giveUp(); return; }
        const y = (seat.spot.y ?? this.floor(seat.spot.x, seat.spot.z) + 0.48) - 0.48;
        if (s.phase === 0) { p.outX = b.x; p.outZ = b.z; p.sitK = 0; n.driven = true; haltNpc(n); s.phase = 1; }
        // Slide on, sit, slide off: the body is carried, so the bench it sits in cannot shove it about.
        const up = s.phase === 2;
        p.sitK = Math.max(0, Math.min(1, p.sitK + (up ? -dt : dt) / 0.35));
        const k = p.sitK * p.sitK * (3 - 2 * p.sitK);
        b.x = p.outX + (seat.spot.x - p.outX) * k; b.z = p.outZ + (seat.spot.z - p.outZ) * k;
        b.y += (y - b.y) * Math.min(1, 12 * dt);
        b.vx = b.vy = b.vz = 0;
        n.pose = p.sitK > 0.3 ? 'sit' : 'idle';
        this.face(p, p.odd ? seat.spot.yaw + Math.PI : seat.spot.yaw, dt);
        if (!up) {
          s.t -= dt;
          if (s.t < 6 && s.t + dt >= 6 && this.rng.next() < 0.25) this.say(p, 'zed', 2.4);
          if (s.t <= 0) s.phase = 2;
        } else if (p.sitK <= 0) {
          n.driven = false; n.pose = 'idle';
          seat.by = null; p.seat = -1;
          next();
        }
        return;
      }
      case 'queue': {
        const q = this.queues[s.q], k = q ? q.line.indexOf(p) : -1;
        if (k < 0) { giveUp(); return; }
        const [x, z, yaw] = this.slot(q, k), d = Math.hypot(x - b.x, z - b.z);
        s.patience -= dt;
        if (d > 0.3) { if (this.follow(p, b.x, b.z, x, z, dt, 'free', heroes, true) === 2 || s.patience <= 0) giveUp(); return; }
        haltNpc(n);
        this.face(p, p.odd ? yaw + Math.PI : yaw, dt);
        if (k === 0) {
          q.serving = true;
          n.pose = 'talk';
          s.t -= dt;
          if (s.t <= 0) { q.line.shift(); p.queue = -1; next(); }
        } else {
          n.pose = 'idle';
          if (s.patience <= 0) { this.say(p, 'dots'); giveUp(); }
        }
        return;
      }
      case 'stand': {
        const st = this.stands[s.at];
        if (!st || st.by !== p) { giveUp(); return; }
        const d = Math.hypot(st.spot.x - b.x, st.spot.z - b.z);
        if (d > 0.35 && p.sideT <= 0) { if (this.follow(p, b.x, b.z, st.spot.x, st.spot.z, dt, 'free', heroes, true) === 2) giveUp(); return; }
        haltNpc(n);
        // An act's audience claps now and then (a couple of seconds in every six), and drifts off if the act packs up.
        const show = /^audience: /i.test(st.name);
        if (p.sideT <= 0) n.pose = show && s.t % 6 < 1.6 ? 'clap' : 'idle';
        if (show && !this.open(st.name)) s.t = Math.min(s.t, 0.5);
        this.face(p, p.odd ? st.spot.yaw + Math.PI : st.spot.yaw, dt);
        s.t -= dt;
        if ((show || /busker/i.test(st.name)) && this.rng.next() < dt * 0.12) this.say(p, 'note');
        if (s.t <= 0) { st.by = null; p.stand = -1; next(); }
        return;
      }
      case 'pace': p.haste = s.k; next(); return;
      case 'door': this.events.push({ type: 'door', x: b.x, y: b.y + 1, z: b.z }); next(); return;
      default: this.say(p, s.kind); next();
    }
  }

  // --- Fright ----------------------------------------------------------------------------------------------------

  /** Something terrible happened at (x, z): run from it, or curl up where you are. */
  private panic(p: Person, x: number, z: number): void {
    const r = this.rng, n = p.npc, b = n.body, was = p.mode;
    if (was === 'flee' || was === 'cower') { p.t = Math.max(p.t, r.range(3, 5)); return; }
    this.say(p, 'alert', 1.4);
    if (this.screamCd <= 0 && r.next() < 0.22) { this.screamCd = 1.6; this.events.push({ type: 'scream', x: b.x, y: b.y + b.h, z: b.z }); }
    if (p.vendor) { p.mode = 'cower'; p.t = r.range(4, 8); return; }
    this.drop(p);
    // The bold ones duck; the rest are off down the street.
    if (r.next() < 0.12 + p.brave * 0.3) { p.mode = 'cower'; p.t = r.range(4, 8); return; }
    const from = this.nodeOf(p);
    p.route = this.graph.away(from, x, z, 110);
    p.leg = 0; p.fromX = b.x; p.fromZ = b.z;
    p.mode = 'flee'; p.t = r.range(7, 11);
  }

  // --- One step --------------------------------------------------------------------------------------------------

  /** Advances everybody near a hero by dt seconds. The events returned are only good until the next call. */
  step(dt: number, heroes: readonly Hero[], noises: readonly Noise[]): readonly CrowdEvent[] {
    const r = this.rng, g = this.graph;
    this.tick++;
    this.events.length = 0;
    this.screamCd = Math.max(0, this.screamCd - dt);
    heroes.forEach((h, i) => { this.still[i] = !h.riding && Math.hypot(h.vx, h.vz) < 0.5 ? (this.still[i] ?? 0) + dt : 0; });
    for (const q of this.queues) q.serving = false;

    // Who is near whom, on a coarse grid.
    this.cells.clear();
    const active: Person[] = [];
    for (const p of this.people) {
      const n = p.npc, b = n.body;
      if (n.dead) { if (p.mode !== 'dead') { this.drop(p); p.mode = 'dead'; } continue; }
      if (p.mode === 'dead') {
        // Back from wherever the departed go: stepNpc has stood them at home again.
        p.mode = p.vendor ? 'post' : 'think'; p.t = r.range(1, 3); p.at = p.home; p.fails = 0;
        n.driven = false; n.busy = true;
        if (p.vendor && p.postSeated) { const seat = this.seats.find((s) => s.reserved && s.spot.x === p.postX && s.spot.z === p.postZ); if (seat) seat.by = p; }
      }
      let near = Infinity;
      for (const h of heroes) near = Math.min(near, Math.hypot(h.x - b.x, h.z - b.z));
      if (near > this.range) { if (n.going) haltNpc(n); continue; }
      active.push(p);
      const key = Math.floor(b.x / 2) * 4099 + Math.floor(b.z / 2), list = this.cells.get(key);
      if (list) list.push(p); else this.cells.set(key, [p]);
    }

    for (const p of active) {
      const n = p.npc, b = n.body;
      p.emoteT = Math.max(0, p.emoteT - dt);
      p.chatCd = Math.max(0, p.chatCd - dt);
      p.waveCd = Math.max(0, p.waveCd - dt);
      if (n.lifted) { this.drop(p); n.driven = false; p.mode = p.vendor ? 'post' : 'think'; p.t = 2; continue; }
      // Knocked flying by a ride (Npc.rag): the plan waits until they are back on their feet, so nothing sits them down mid-air.
      if (n.rag) continue;

      // Fright first: a hit, then anything loud.
      if (n.stagger > 0 && p.mode !== 'flee' && p.mode !== 'cower') {
        let hx = b.x - Math.sin(n.facing), hz = b.z - Math.cos(n.facing), best = Infinity;
        for (const h of heroes) { const d = Math.hypot(h.x - b.x, h.z - b.z); if (d < best) { best = d; hx = h.x; hz = h.z; } }
        this.panic(p, hx, hz);
      }
      for (const s of noises) {
        const d = Math.hypot(s.x - b.x, s.y - (b.y + 1), s.z - b.z);
        if (d >= s.loud) continue;
        if (d < s.loud * (0.62 - p.brave * 0.2)) this.panic(p, s.x, s.z);
        else if (p.flinchT <= 0 && p.mode !== 'flee' && p.mode !== 'cower') { p.flinchT = r.range(0.5, 0.9); this.say(p, 'alert', 1); }
      }
      if (n.frozen > 0 || n.gooed > 0 || n.stagger > 0) { haltNpc(n); continue; }

      if (p.mode === 'flee') {
        p.t -= dt;
        const route = p.route ?? [];
        if (p.t <= 0 || p.leg >= route.length) { p.mode = 'calm'; p.t = r.range(2, 4); p.at = this.nodeOf(p); p.route = null; haltNpc(n); n.pose = 'idle'; this.say(p, 'dots', 2); continue; }
        const id = route[p.leg], T = g.nodes[id], prev = p.leg > 0 ? route[p.leg - 1] : -1;
        const ax = prev >= 0 ? g.nodes[prev].x : p.fromX, az = prev >= 0 ? g.nodes[prev].z : p.fromZ;
        const res = this.follow(p, ax, az, T.x, T.z, dt, prev < 0 ? 'free' : g.linkOf(prev, id)?.crossing ? 'cross' : 'pave', heroes, false, 'panic', 2.35 / Math.max(0.6, p.pace));
        if (res === 1) { p.at = id; p.leg++; } else if (res === 2) { p.mode = 'cower'; p.t = r.range(3, 6); }
        continue;
      }
      if (p.mode === 'cower') {
        haltNpc(n);
        n.pose = 'cower';
        if (p.vendor && p.postSeated) n.pose = 'sit';
        p.t -= dt;
        if (p.t <= 0) { p.mode = p.vendor ? 'post' : 'calm'; p.t = r.range(1.5, 3); n.pose = 'idle'; this.say(p, 'dots', 2); }
        continue;
      }
      if (p.flinchT > 0) {
        p.flinchT -= dt;
        haltNpc(n);
        if (!n.driven) n.pose = p.flinchT > 0 ? 'cower' : 'idle';
        continue;
      }

      // A hero standing right there, doing nothing: say hello.
      if (p.waveT > 0) {
        p.waveT -= dt;
        const h = heroes[p.waveAt];
        haltNpc(n);
        if (h && !n.driven) this.face(p, Math.atan2(h.x - b.x, h.z - b.z), dt);
        if (!n.driven) n.pose = p.waveT > 0 ? 'wave' : 'idle';
        continue;
      }
      if (p.waveCd <= 0 && !p.chat && !p.onCrossing && !n.driven && p.mode !== 'calm' && !(p.mode === 'plan' && p.haste > 1.3)) {
        for (let i = 0; i < heroes.length; i++) {
          const h = heroes[i];
          if ((this.still[i] ?? 0) < 1 || Math.hypot(h.x - b.x, h.z - b.z) > 3 || Math.abs(h.y - b.y) > 1.5) continue;
          p.waveT = r.range(1.6, 2.4); p.waveAt = i; p.waveCd = r.range(18, 34);
          this.say(p, p.odd ? 'query' : 'note', 1.8);
          break;
        }
        if (p.waveT > 0) continue;
      }

      if (p.chat) {
        const o = p.chat, ob = o.npc.body;
        p.chatT -= dt;
        if (p.chatT <= 0 || o.chat !== p || o.npc.dead || Math.hypot(ob.x - b.x, ob.z - b.z) > 3.5) { this.hangUp(p); n.pose = 'idle'; continue; }
        haltNpc(n);
        this.face(p, Math.atan2(ob.x - b.x, ob.z - b.z), dt);
        n.pose = 'talk';
        // Speech bubbles take turns.
        if (p.emoteT <= 0 && o.emoteT <= 0 && r.next() < dt * 1.2) this.say(p, p.odd ? 'query' : 'dots', 1.5);
        continue;
      }

      if (p.mode === 'post') { this.keepPost(p, dt); continue; }

      // Standing in a hero's way: take a step to the side.
      if (p.sideT > 0) {
        p.sideT -= dt;
        if (Math.hypot(p.sideX - b.x, p.sideZ - b.z) > 0.15 && p.sideT > 0) steerNpc(n, p.sideX, p.sideZ, 1.2); else { p.sideT = 0; haltNpc(n); }
        continue;
      }
      const head = p.plan[0];
      if (p.mode !== 'plan' || head?.do === 'wait' || head?.do === 'stand') {
        for (const h of heroes) {
          const dx = b.x - h.x, dz = b.z - h.z, d = Math.hypot(dx, dz), sp = Math.hypot(h.vx, h.vz);
          if (d > 1.05 || d < 1e-3 || sp < 0.9 || h.vx * dx + h.vz * dz < 0 || Math.abs(h.y - b.y) > 1.5) continue;
          // Off to whichever side of the hero's path we are already on, unless that is the road.
          const side = (h.vx * dz - h.vz * dx) / sp >= 0 ? 1 : -1;
          for (const k of [side, -side]) {
            const x = b.x + (-h.vz / sp) * k * 1.1, z = b.z + (h.vx / sp) * k * 1.1;
            if (onRoad(x, z, 0.3) || (this.clear && !this.clear(x, z))) continue;
            p.sideX = x; p.sideZ = z; p.sideT = 1.4;
            break;
          }
          break;
        }
        if (p.sideT > 0) continue;
      }

      if (p.mode === 'calm') {
        haltNpc(n);
        p.t -= dt;
        if (p.t <= 0) { p.mode = 'think'; p.t = r.range(0.3, 1.5); }
        continue;
      }
      if (p.mode === 'think') {
        haltNpc(n);
        p.t -= dt;
        if (p.t > 0) continue;
        // Wedged somewhere there is no walking out of, and nobody watching: start again from home.
        if (p.fails > 3) {
          let near = Infinity;
          for (const h of heroes) near = Math.min(near, Math.hypot(h.x - b.x, h.z - b.z));
          const home = g.nodes[p.home];
          if (near > 30 && home) { b.x = home.x; b.z = home.z; b.y = this.floor(home.x, home.z) + 0.2; b.vx = b.vy = b.vz = 0; p.at = p.home; p.fails = 0; }
        }
        this.choose(p);
        continue;
      }
      this.act(p, dt, heroes);
    }

    // People who meet and feel like it stop for a word.
    for (const p of active) {
      if (!this.chatty(p)) continue;
      const b = p.npc.body, cx = Math.floor(b.x / 2), cz = Math.floor(b.z / 2);
      meet: for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const list = this.cells.get(ix * 4099 + iz);
        if (list) for (const o of list) {
          if (o === p || !this.chatty(o)) continue;
          const d = Math.hypot(o.npc.body.x - b.x, o.npc.body.z - b.z);
          if (d > 1.9 || d < 0.5) continue;
          if (r.next() < p.chatty * o.chatty * 1.5) {
            p.chat = o; o.chat = p;
            p.chatT = o.chatT = r.range(4, 9);
            haltNpc(p.npc); haltNpc(o.npc);
            this.say(p, 'dots', 1.4);
          } else p.chatCd = o.chatCd = r.range(3, 6);
          break meet;
        }
      }
    }
    return this.events;
  }

  /** Free to stop and talk: walking the pavement or standing about, not in a hurry, not just done talking. */
  private chatty(p: Person): boolean {
    if (p.chat || p.chatCd > 0 || p.mode !== 'plan' || p.vendor || p.onCrossing || p.haste > 1.3 || p.waveT > 0 || p.flinchT > 0 || p.sideT > 0 || p.npc.driven || p.npc.stagger > 0) return false;
    const s = p.plan[0], b = p.npc.body;
    if (!s || (s.do !== 'walk' && s.do !== 'wait')) return false;
    if (s.do === 'walk' && p.route && p.leg > 0 && p.leg < p.route.length && this.graph.linkOf(p.route[p.leg - 1], p.route[p.leg])?.crossing) return false;
    return !onRoad(b.x, b.z, 0.2);
  }

  /** A vendor minds the counter: back to the post if shoved off it, turned to the customers, talking while one is served. */
  private keepPost(p: Person, dt: number): void {
    const n = p.npc, b = n.body;
    // Placed, not walked: the spot behind a counter is as often as not a gap no body could be steered into.
    n.driven = true;
    b.x += (p.postX - b.x) * Math.min(1, 6 * dt); b.z += (p.postZ - b.z) * Math.min(1, 6 * dt); b.y += (p.postY - b.y) * Math.min(1, 10 * dt);
    b.vx = b.vy = b.vz = 0;
    this.face(p, p.postYaw, dt);
    n.pose = p.postSeated ? 'sit' : p.postQueue >= 0 && this.queues[p.postQueue].serving ? 'talk' : 'idle';
  }
}

/**
 * Where to stand `count` people to begin with: on the pavement, three times as thick downtown as elsewhere, never two on
 * one spot. Each is [x, z].
 */
export function spawnPoints(g: WalkGraph, rng: Rng, count: number): [number, number][] {
  const pool: number[] = [], weight: number[] = [];
  let sum = 0;
  g.nodes.forEach((n, i) => {
    if (!n.links.length || onRoad(n.x, n.z) || n.z < -250) return;
    pool.push(i); weight.push(townWeight(n.x, n.z)); sum += weight[weight.length - 1];
  });
  const out: [number, number][] = [];
  for (let tries = 0; out.length < count && tries < count * 30 && pool.length; tries++) {
    let k = rng.next() * sum, pick = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i++) if ((k -= weight[i]) <= 0) { pick = pool[i]; break; }
    const n = g.nodes[pick], l = n.links.find((x) => !x.crossing);
    // Somewhere along one of the node's pavements, not all on the node itself.
    const t = l ? rng.range(0, 0.45) : 0, o = l ? g.nodes[l.to] : n;
    const x = n.x + (o.x - n.x) * t, z = n.z + (o.z - n.z) * t;
    if (out.every(([ox, oz]) => Math.hypot(ox - x, oz - z) > 1.6)) out.push([x, z]);
  }
  return out;
}
