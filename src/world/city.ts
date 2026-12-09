import { Rng } from '../core/rng';
import { onFloor, type Block, type Shape } from './blocks';
import { CITY_STREETS, at, bench, bush, lamp, letters, road, spot, type Spot } from './kit';

export { CITY_STREETS } from './kit';
import { C } from './palette';
import { previewShop, previewShopDoors, type ShopKind } from './shops';
import { BOUNDS, CANAL, RIVER, groundHeight } from './terrain';

/**
 * Brightwater, the city across the river: a grid of avenues east of town, joined to it by Hollow Lane on a road bridge.
 * The river runs down its west side and a canal cuts across it under the avenues. It is generated, not placed: every lot
 * between the streets gets a building from one of four generators (a tower with setbacks, a glass office, a brick or stone
 * walk-up with a fire escape, a landmark spire), and a few get a walk-in business borrowed from downtown. Where the middle
 * avenue crosses Hollow Lane the four corner lots are left open for the square, ringed by billboards.
 * Buildings are solid shells; their window bands and trim are `detail`, so from far off a tower is a few plain boxes.
 */
export const CITY = { x0: 280, x1: 525, z0: -105, z1: 205 } as const;
/**
 * Stone steps down into the water, so a hero who goes in can wade and walk out: where they are along the bank, which bank
 * (the wall's axis and inner face), and which way is down into the water. Two on each river bank, one on each canal bank, facing each other so you can wade straight across.
 */
export const BANK_STEPS: readonly { axis: 'x' | 'z'; face: number; at: number; into: 1 | -1; bed: number }[] = [
  ...[-150, 90].map((z) => ({ axis: 'z' as const, face: RIVER.x0 + 1, at: z, into: 1 as const, bed: RIVER.bed })),
  ...[-150, 90].map((z) => ({ axis: 'z' as const, face: RIVER.x1 - 1, at: z, into: -1 as const, bed: RIVER.bed })),
  { axis: 'x', face: CANAL.z0 + 1, at: 375, into: 1, bed: CANAL.bed },
  { axis: 'x', face: CANAL.z1 - 1, at: 375, into: -1, bed: CANAL.bed },
];
/** Steps: 2.4 m wide, 0.45 m deep, 0.3 m high each, from just under the bank's top down to the bed. */
export const STEP = { wide: 2.4, run: 0.45, rise: 0.3 } as const;
/** The middle of the bright square: where the middle avenue crosses Hollow Lane. */
export const SQUARE = { x: 400, z: 20 } as const;

export interface City {
  blocks: Block[];
  /** Spots in the square kept for street entertainers (named "Entertainer: <act>"), facing the crowd. systems/acts.ts puts a performer on each. */
  acts: Spot[];
  /** The blocks of the walk-in businesses, borrowed whole from downtown (shops.ts checks them). */
  borrowed: Set<Block>;
  /** Where the walk-in businesses' doors are: just outside, looking in, named after the business (as downtown's are). */
  doors: Spot[];
}

const G = { ghost: true } as const, DG = { ghost: true, detail: true } as const, D = { detail: true } as const;
const LIT = { ghost: true, glow: true, detail: true } as const;
const NEON = [0xff5fa2, 0x5fe0e0, 0xffb347, 0xb6f25c, 0xb48cff, 0xff6b5a, 0xfff07a] as const;
const SHOPS: ShopKind[] = ['Diner', 'Pizza place', 'Coffee shop', 'Bakery', 'Ice-cream parlour', 'Bar', 'Record store', 'Bookshop'];

export function buildCity(): City {
  const r = new Rng(9090);
  const b: Block[] = [];
  const acts: Spot[] = [], doors: Spot[] = [], borrowed = new Set<Block>();
  const put = (x: number, y: number, z: number, w: number, h: number, d: number, color: number, extra: Partial<Block> = {}): void => { b.push(onFloor(x, y, z, w, h, d, color, extra)); };

  // --- Ground: the city is paved; round it, out to the map's new edge, grass. (The town's own ground mesh stops at 250.) ---
  const grass = 0x7aa867, pave = C.sidewalk;
  put((250 + RIVER.x0) / 2, -0.06, 0, RIVER.x0 - 250, 0.06, BOUNDS.maxZ - BOUNDS.minZ, grass, G);
  b[b.length - 1]!.z = (BOUNDS.maxZ + BOUNDS.minZ) / 2;
  const slab = (x0: number, x1: number, z0: number, z1: number, color: number): void => put((x0 + x1) / 2, -0.06, (z0 + z1) / 2, x1 - x0, 0.06, z1 - z0, color, G);
  slab(RIVER.x1, BOUNDS.maxX, BOUNDS.minZ, CITY.z0, grass); slab(RIVER.x1, BOUNDS.maxX, CITY.z1, BOUNDS.maxZ, grass);
  slab(CANAL.x1, BOUNDS.maxX, CITY.z0, CITY.z1, grass);
  slab(RIVER.x1, CANAL.x1, CITY.z0, CANAL.z0, pave); slab(RIVER.x1, CANAL.x1, CANAL.z1, CITY.z1, pave);

  // --- Water: the river down the west side, the canal across; stone walls, railings, the bridges ----------------------
  const water = 0x5aa6c8, stone = 0xa59d8f, stoneDark = 0x857d71, rail = C.metalDark;
  const wet = (x0: number, x1: number, z0: number, z1: number, bed: number, y: number): void => {
    put((x0 + x1) / 2, bed - 0.05, (z0 + z1) / 2, x1 - x0, 0.05, z1 - z0, 0x6b6a58); // solid: the floor you wade on
    put((x0 + x1) / 2, y - 0.04, (z0 + z1) / 2, x1 - x0, 0.04, z1 - z0, water, { ghost: true, tag: 'water' });
  };
  wet(RIVER.x0, RIVER.x1, BOUNDS.minZ, BOUNDS.maxZ, RIVER.bed, RIVER.water);
  wet(RIVER.x1, CANAL.x1, CANAL.z0, CANAL.z1, CANAL.bed, CANAL.water);
  /** A stone wall lining a bank: its top is the ground's edge, its face drops to the bed. Along z at x, or along x at z. */
  const wall = (axis: 'x' | 'z', t: number, a: number, c: number, bed: number): void => {
    const len = c - a, m = (a + c) / 2;
    if (axis === 'z') put(t, bed, m, 1, -bed, len, stone); else put(m, bed, t, len, -bed, 1, stone);
    if (axis === 'z') put(t, -0.02, m, 1.1, 0.06, len, stoneDark, DG); else put(m, -0.02, t, len, 0.06, 1.1, stoneDark, DG);
  };
  /** A railing along a bank, with gaps where `gaps` cross it (from, to along its length). */
  const railing = (axis: 'x' | 'z', t: number, a: number, c: number, gaps: readonly (readonly [number, number])[]): void => {
    const runs: [number, number][] = [];
    let s = a;
    for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) { if (g0 > s) runs.push([s, g0]); s = Math.max(s, g1); }
    if (s < c) runs.push([s, c]);
    for (const [p, q] of runs) {
      if (q - p < 0.5) continue;
      const m = (p + q) / 2, len = q - p;
      if (axis === 'z') put(t, 0, m, 0.08, 1.05, len, rail); else put(m, 0, t, len, 1.05, 0.08, rail);
      for (let u = p + 1; u < q - 0.5; u += 2.5) if (axis === 'z') put(t, 0, u, 0.07, 1.0, 0.07, rail, DG); else put(u, 0, t, 0.07, 1.0, 0.07, rail, DG);
    }
  };
  const roadGap = 8, footGap = 2.2;
  // Steps down into the water, each with a gap in the railing above it.
  const stepGap = (axis: 'x' | 'z', face: number): [number, number][] => BANK_STEPS.filter((k) => k.axis === axis && Math.abs(k.face - face) < 2).map((k) => [k.at - STEP.wide / 2 - 0.1, k.at + STEP.wide / 2 + 0.1]);
  for (const k of BANK_STEPS) {
    for (let i = 0, top = -STEP.rise; top > k.bed + 0.05; i++, top -= STEP.rise) {
      const n = k.face + k.into * STEP.run * (i + 0.5);
      if (k.axis === 'z') put(n, k.bed, k.at, STEP.run, top - k.bed, STEP.wide, stone); else put(k.at, k.bed, n, STEP.wide, top - k.bed, STEP.run, stone);
    }
  }
  const riverCross: [number, number][] = [[20 - roadGap, 20 + roadGap], [-60 - footGap, -60 + footGap], [140 - footGap, 140 + footGap]];
  wall('z', RIVER.x0 + 0.5, BOUNDS.minZ, BOUNDS.maxZ, RIVER.bed);
  wall('z', RIVER.x1 - 0.5, BOUNDS.minZ, CANAL.z0, RIVER.bed); wall('z', RIVER.x1 - 0.5, CANAL.z1, BOUNDS.maxZ, RIVER.bed);
  railing('z', RIVER.x0 + 0.3, BOUNDS.minZ + 1, BOUNDS.maxZ - 1, [...riverCross, ...stepGap('z', RIVER.x0 + 1)]);
  railing('z', RIVER.x1 - 0.3, BOUNDS.minZ + 1, BOUNDS.maxZ - 1, [...riverCross, [CANAL.z0 - 1, CANAL.z1 + 1], ...stepGap('z', RIVER.x1 - 1)]);
  const avenueGaps = CITY_STREETS.filter((s) => s.axis === 'z').map((s): [number, number] => [s.at - roadGap, s.at + roadGap]);
  for (const [z, side] of [[CANAL.z0 + 0.5, -1], [CANAL.z1 - 0.5, 1]] as const) {
    wall('x', z, RIVER.x1, CANAL.x1, CANAL.bed);
    railing('x', z + side * -0.2 + (side < 0 ? -0.1 : 0.1), RIVER.x1 + 1, CANAL.x1, [...avenueGaps, [325 - footGap, 325 + footGap], [425 - footGap, 425 + footGap], ...stepGap('x', z - side * 0.5)]);
  }
  wall('z', CANAL.x1 - 0.5, CANAL.z0, CANAL.z1, CANAL.bed);
  /** A bridge: a deck flush with the road at each end, parapets, and an arch of darker stone under it for the look. */
  const bridge = (axis: 'x' | 'z', t: number, a: number, c: number, wide: number, bed: number, foot: boolean): void => {
    const m = (a + c) / 2, len = c - a, deck = foot ? 0x9a8468 : stone;
    if (axis === 'x') put(m, -0.6, t, len, 0.6, wide, deck); else put(t, -0.6, m, wide, 0.6, len, deck);
    for (const s of [-1, 1]) {
      const e = t + s * (wide / 2 - 0.2);
      if (axis === 'x') { put(m, 0, e, len, foot ? 1.05 : 1.0, foot ? 0.08 : 0.4, foot ? rail : stone); } else { put(e, 0, m, foot ? 0.08 : 0.4, foot ? 1.05 : 1.0, len, foot ? rail : stone); }
      if (!foot) for (const k of [0.25, 0.75]) {
        // On the parapet: lamp() stands on the ground, which here is the bed far below, so lift it onto the deck.
        const u = a + len * k, [lx, lz] = axis === 'x' ? [u, e] : [e, u], up = 1 - groundHeight(lx, lz);
        b.push(...(axis === 'x' ? lamp(lx, lz, 0, -s) : lamp(lx, lz, -s, 0)).map((q) => ({ ...q, y: q.y + up })));
      }
    }
    const under = (bed + -0.6) / 2;
    if (axis === 'x') put(m, bed, t, len * 0.7, under - bed, 0.3, stoneDark, D); else put(t, bed, m, 0.3, under - bed, len * 0.7, stoneDark, D);
  };
  bridge('x', 20, RIVER.x0 - 0.5, RIVER.x1 + 0.5, 15, RIVER.bed, false);
  bridge('x', -60, RIVER.x0 - 0.5, RIVER.x1 + 0.5, 3.6, RIVER.bed, true);
  bridge('x', 140, RIVER.x0 - 0.5, RIVER.x1 + 0.5, 3.6, RIVER.bed, true);
  for (const s of CITY_STREETS) if (s.axis === 'z') bridge('z', s.at, CANAL.z0 - 0.5, CANAL.z1 + 0.5, 15, CANAL.bed, false);
  for (const x of [325, 425]) bridge('z', x, CANAL.z0 - 0.5, CANAL.z1 + 0.5, 3.6, CANAL.bed, true);
  // A paved path along each bank from the footbridges, so they lead somewhere.
  for (const z of [-60, 140]) put((250 + RIVER.x0) / 2, 0, z, RIVER.x0 - 250, 0.04, 2.4, pave, G);

  // --- Streets, and a lamp every 24 m on alternate sides --------------------------------------------------------------
  for (const s of CITY_STREETS) {
    const cross = CITY_STREETS.filter((o) => o.axis !== s.axis && o.at > s.a - 5 && o.at < s.b + 5 && s.at > o.a - 6 && s.at < o.b + 6);
    b.push(...road(s.axis, s.at, s.a, s.b, 9, cross));
    let n = 0;
    for (let t = Math.max(s.a, CITY.x0 - (s.axis === 'x' ? 0 : 1e9)) + 8; t < s.b - 6; t += 24, n++) {
      if (cross.some((o) => Math.abs(o.at - t) < 9)) continue;
      if (s.axis === 'z' && t > CANAL.z0 - 9 && t < CANAL.z1 + 9) continue;
      if (s.axis === 'x' && t > RIVER.x0 - 9 && t < RIVER.x1 + 9) continue; // the bridge has its own
      for (const sd of [-1, 1]) {
        if (sd === (n % 2 ? 1 : -1) && !(Math.abs((s.axis === 'x' ? t : s.at) - SQUARE.x) < 60 && Math.abs((s.axis === 'x' ? s.at : t) - SQUARE.z) < 60)) continue; // both sides near the square
        const x = s.axis === 'x' ? t : s.at + sd * 4.92, z = s.axis === 'x' ? s.at + sd * 4.92 : t;
        b.push(...lamp(x, z, s.axis === 'x' ? 0 : -sd, s.axis === 'x' ? -sd : 0));
      }
    }
  }

  // --- Lots: every piece of ground between the streets, split in two each way where it is big enough ------------------
  const xs = [CITY.x0 + 1, ...CITY_STREETS.filter((s) => s.axis === 'z').map((s) => s.at).flatMap((a) => [a - 7, a + 7]), CITY.x1 - 1];
  const zs = [CITY.z0 + 1, -60 - 7, -60 + 7, 20 - 7, 20 + 7, CANAL.z0 - 2, CANAL.z1 + 2, 120 - 7, 120 + 7, 180 - 7, 180 + 7, CITY.z1 - 1];
  interface Lot { x0: number; x1: number; z0: number; z1: number }
  const lots: Lot[] = [];
  for (let i = 0; i < xs.length; i += 2) for (let j = 0; j < zs.length; j += 2) {
    const x0 = xs[i]!, x1 = xs[i + 1]!, z0 = zs[j]!, z1 = zs[j + 1]!;
    const nx = x1 - x0 > 28 ? 2 : 1, nz = z1 - z0 > 28 ? 2 : 1;
    for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) lots.push({ x0: x0 + ((x1 - x0) * a) / nx, x1: x0 + ((x1 - x0) * (a + 1)) / nx, z0: z0 + ((z1 - z0) * c) / nz, z1: z0 + ((z1 - z0) * (c + 1)) / nz });
  }
  /** Which side of a lot faces the nearest street: its outward normal. */
  const front = (l: Lot): [number, number] => {
    const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2;
    let best = Infinity, n: [number, number] = [0, 1];
    for (const s of CITY_STREETS) {
      if (s.axis === 'x') { if (cx < s.a || cx > s.b) continue; const e = s.at > cz ? l.z1 : l.z0, dd = Math.abs(s.at - e); if (dd < best) { best = dd; n = [0, s.at > cz ? 1 : -1]; } }
      else { if (cz < s.a || cz > s.b) continue; const e = s.at > cx ? l.x1 : l.x0, dd = Math.abs(s.at - e); if (dd < best) { best = dd; n = [s.at > cx ? 1 : -1, 0]; } }
    }
    return n;
  };
  const inSquare = (l: Lot): boolean => Math.abs((l.x0 + l.x1) / 2 - SQUARE.x) < 30 && Math.abs((l.z0 + l.z1) / 2 - SQUARE.z) < 28;
  const landmarks = [[434, -36], [318, 150], [480, -85]].map(([x, z]) => lots.reduce((p, l) => (Math.hypot((l.x0 + l.x1) / 2 - x!, (l.z0 + l.z1) / 2 - z!) < Math.hypot((p.x0 + p.x1) / 2 - x!, (p.z0 + p.z1) / 2 - z!) ? l : p)));
  let shopsLeft = [...SHOPS], stride = 0;

  for (const l of lots) {
    const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2, w = l.x1 - l.x0 - 1.5, d = l.z1 - l.z0 - 1.5;
    if (w < 6 || d < 6) continue;
    if (inSquare(l)) { plaza(l); continue; }
    const [nx, nz] = front(l), near = Math.hypot(cx - SQUARE.x, cz - SQUARE.z);
    // A walk-in business on a street-facing lot now and then, with a plain block behind it where there is room.
    if (shopsLeft.length && near > 45 && (stride++ % 5 === 2)) {
      const kind = shopsLeft.shift()!, q = nz > 0 ? 0 : nx > 0 ? 1 : nz < 0 ? 2 : 3;
      const fx = nx ? (nx > 0 ? l.x1 - 0.5 : l.x0 + 0.5) : cx, fz = nz ? (nz > 0 ? l.z1 - 0.5 : l.z0 + 0.5) : cz;
      for (const k of at(previewShop(kind), fx, fz, q as 0 | 1 | 2 | 3)) { b.push(k); borrowed.add(k); }
      for (const d of previewShopDoors(kind)) doors.push(spot(d.x, d.z, d.yaw, fx, fz, q as 0 | 1 | 2 | 3, d.name));
      const back = (nx ? w : d) - 16;
      if (back > 6) {
        const bx = nx ? (nx > 0 ? l.x0 + 0.75 + back / 2 : l.x1 - 0.75 - back / 2) : cx, bz = nz ? (nz > 0 ? l.z0 + 0.75 + back / 2 : l.z1 - 0.75 - back / 2) : cz;
        walkup(bx, bz, nx ? back : w, nz ? back : d, nx, nz);
      }
      continue;
    }
    if (landmarks.includes(l)) spire(cx, cz, w, d);
    else {
      const roll = r.next(), city = near < 110;
      if (roll < (city ? 0.45 : 0.25)) tower(cx, cz, w, d, city ? 1 : 0.7);
      else if (roll < (city ? 0.75 : 0.5)) office(cx, cz, w, d);
      else walkup(cx, cz, w, d, nx, nz);
    }
    if (near < 85) billboards(cx, cz, w, d);
  }
  return { blocks: b, acts, doors, borrowed };

  // --- The generators ----------------------------------------------------------------------------------------------
  /** Window bands round a box (detail), with a pane of ordinary glass in some bands so windowGlow lights them at night. */
  function bands(cx: number, cz: number, w: number, d: number, y0: number, y1: number, pitch: number, band: number, color: number, lit = 2): void {
    let k = 0;
    for (let y = y0 + 2.2; y + band < y1 - 0.8; y += pitch, k++) {
      for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const len = (nx ? d : w) - 1.6, fx = cx + nx * (w / 2 + 0.05), fz = cz + nz * (d / 2 + 0.05);
        put(fx, y, fz, nx ? 0.1 : len, band, nz ? 0.1 : len, color, DG);
        if ((k + (nx + 2 * nz + 4)) % lit === 0) for (const u of [-len / 4, len / 4]) {
          const off = ((((k * 7 + nx * 3 + nz * 5) % 3) + 3) % 3 - 1) * len * 0.1; // % is negative for negative faces: keep it in 0..2
          put(fx + nx * 0.06 + (nz ? u + off : 0), y + 0.1, fz + nz * 0.06 + (nx ? u + off : 0), nx ? 0.1 : 2.4, Math.min(band - 0.2, 1.8), nz ? 0.1 : 2.4, C.glass, DG);
        }
      }
    }
  }
  function tower(cx: number, cz: number, w: number, d: number, scale: number): void {
    const H = r.range(42, 85) * scale, color = r.pick([0x8d97a8, 0xb9b2a3, 0x7b8a9c, 0xa7a19a, 0x9aa59a]);
    let y = 0, iw = w, id = d;
    for (const f of [0.55, 0.3, 0.15]) {
      const h = H * f;
      put(cx, y, cz, iw, h, id, color);
      put(cx, y + h, cz, iw + 0.4, 0.4, id + 0.4, C.trim, D);
      bands(cx, cz, iw, id, y, y + h, 3.6, 1.7, C.glassDark);
      y += h + 0.4; iw = Math.max(8, iw - 5); id = Math.max(8, id - 5);
    }
    put(cx, y, cz, Math.min(4, iw - 2), 2.4, Math.min(4, id - 2), C.metalDark, D);
    if (r.next() < 0.5) { put(cx, y + 2.4, cz, 0.3, 10, 0.3, C.metal, { shape: 'cyl', ghost: true }); put(cx, y + 12.4, cz, 0.6, 0.6, 0.6, 0xff5a4a, { shape: 'sphere', ghost: true, glow: true }); }
  }
  function office(cx: number, cz: number, w: number, d: number): void {
    const H = r.range(20, 42), color = r.pick([0x7d9cb5, 0x6c8ea0, 0x8aa7a0, 0x7f93b8]);
    put(cx, 0, cz, w, H, d, color);
    put(cx, H, cz, w + 0.3, 0.6, d + 0.3, C.trim, D);
    put(cx, 0, cz, w + 0.3, 3.6, d + 0.3, C.concrete);
    for (let y = 4; y < H - 1; y += 4) for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) put(cx + nx * (w / 2 + 0.04), y, cz + nz * (d / 2 + 0.04), nx ? 0.08 : w, 0.25, nz ? 0.08 : d, C.trim, DG);
    for (const nz of [1, -1]) for (let u = -w / 2 + 3; u < w / 2 - 1; u += 3.5) put(cx + u, 3.6, cz + nz * (d / 2 + 0.05), 0.18, H - 3.6, 0.1, C.metalDark, DG);
    bands(cx, cz, w, d, 3.6, H, 8, 1.8, color, 2);
  }
  function walkup(cx: number, cz: number, w: number, d: number, nx: number, nz: number): void {
    const n = r.int(3, 6), H = n * 3.2 + 0.6, color = r.pick([C.wallBrick, 0x9c5b48, 0xa9876a, 0x8f6f5c, 0xb59a78]), trim = r.pick([C.trim, 0xd8cdb8, stoneDark]);
    put(cx, 0, cz, w, H, d, color);
    put(cx, H, cz, w + 0.7, 0.5, d + 0.7, trim, D); put(cx, H - 0.9, cz, w + 0.3, 0.3, d + 0.3, trim, DG);
    const len = nx ? d : w, fx = cx + nx * (w / 2), fz = cz + nz * (d / 2), along = (u: number): [number, number] => [fx + (nz ? u : 0), fz + (nx ? u : 0)];
    // Shop front on the street: dark glass, an awning.
    const [sx, sz] = along(0);
    put(sx + nx * 0.06, 0.4, sz + nz * 0.06, nx ? 0.1 : len - 1.2, 2.4, nz ? 0.1 : len - 1.2, C.glassDark, DG);
    put(sx + nx * 0.7, 2.9, sz + nz * 0.7, nx ? 1.3 : len - 1, 0.25, nz ? 1.3 : len - 1, r.pick(NEON), { ghost: true, detail: true, shape: 'round' });
    // Windows on the upper floors, each a framed pane of plain glass.
    for (let f = 1; f < n; f++) for (let u = -len / 2 + 1.8; u < len / 2 - 3.2; u += 2.6) {
      const [px, pz] = along(u);
      put(px + nx * 0.04, f * 3.2 + 0.85, pz + nz * 0.04, nx ? 0.08 : 1.5, 1.7, nz ? 0.08 : 1.5, C.trim, DG);
      put(px + nx * 0.09, f * 3.2 + 0.95, pz + nz * 0.09, nx ? 0.1 : 1.2, 1.5, nz ? 0.1 : 1.2, C.glass, DG);
    }
    // The fire escape at one end: a landing per floor, rails, and the ladder between them.
    const [ex, ez] = along(len / 2 - 2);
    for (let f = 1; f < n; f++) {
      put(ex + nx * 0.6, f * 3.2, ez + nz * 0.6, nx ? 1.2 : 2.8, 0.1, nz ? 1.2 : 2.8, C.metalDark, D);
      put(ex + nx * 1.18, f * 3.2 + 0.1, ez + nz * 1.18, nx ? 0.05 : 2.8, 0.9, nz ? 0.05 : 2.8, C.metalDark, D);
      for (const s of [-0.3, 0.3]) put(ex + nx * 0.9 + (nz ? s : 0), (f - 1) * 3.2 + (f === 1 ? 1.2 : 0.1), ez + nz * 0.9 + (nx ? s : 0), 0.05, f === 1 ? 2.0 : 3.1, 0.05, C.metalDark, DG);
    }
  }
  function spire(cx: number, cz: number, w: number, d: number): void {
    const color = r.pick([0xc9c2b2, 0x8fa0b8]);
    let y = 0, iw = w, id = d;
    for (const h of [40, 30, 22, 14]) {
      put(cx, y, cz, iw, h, id, color);
      put(cx, y + h, cz, iw + 0.6, 0.6, id + 0.6, C.trim, D);
      bands(cx, cz, iw, id, y, y + h, 3.6, 1.6, C.glassDark, 3);
      y += h + 0.6; iw = Math.max(6, iw - 4); id = Math.max(6, id - 4);
    }
    put(cx, y, cz, iw * 0.7, 26, id * 0.7, color, { shape: 'cone' as Shape });
    put(cx, y + 4, cz, iw * 0.8, 0.5, id * 0.8, 0xfff0a8, { ghost: true, glow: true, shape: 'cyl' });
    put(cx, y + 26, cz, 0.8, 0.8, 0.8, 0xff5a4a, { glow: true, shape: 'sphere' });
  }
  /** Glowing billboards on the faces of a building that look toward the square, each with a line of lettering. */
  function billboards(cx: number, cz: number, w: number, d: number): void {
    const dx = SQUARE.x - cx, dz = SQUARE.z - cz;
    const faces: [number, number][] = Math.abs(dx) > 8 && Math.abs(dz) > 8 ? [[Math.sign(dx), 0], [0, Math.sign(dz)]] : Math.abs(dx) > Math.abs(dz) ? [[Math.sign(dx), 0]] : [[0, Math.sign(dz)]];
    for (const [nx, nz] of faces) {
      const len = nx ? d : w, fx = cx + nx * (w / 2 + 0.3), fz = cz + nz * (d / 2 + 0.3);
      for (const [y, h, frac] of [[5, 4, 0.8], [12, 7, 0.6], [22, 5, 0.7]] as const) {
        const bw = Math.min(len - 2, len * frac), c = r.pick(NEON), u = r.range(-(len - bw) / 2, (len - bw) / 2);
        const bx = fx + (nz ? u : 0), bz = fz + (nx ? u : 0);
        put(bx - nx * 0.1, y - 0.3, bz - nz * 0.1, nx ? 0.2 : bw + 0.6, h + 0.6, nz ? 0.2 : bw + 0.6, 0x2b2733, D); // solid, so the board in front of it is out of reach
        put(bx, y, bz, nx ? 0.1 : bw, h, nz ? 0.1 : bw, c, LIT);
        // Lettering: dark blobs across the board (letters() builds along x facing +z; turned by hand for the other faces).
        const line = letters(r, 0, y + h * 0.35, 0, bw * 0.8, 0x2b2733, Math.min(1.6, h * 0.3));
        for (const k of line) { const lx = k.x; k.x = bx + (nz ? lx : nx * 0.08); k.z = bz + (nx ? lx : nz * 0.08); if (nx) [k.w, k.d] = [k.d, k.w]; k.detail = true; b.push(k); }
      }
    }
  }
  /** One corner of the bright square: paving, lamps, benches, planters, a kiosk; the stage and the big screen on two of them. */
  function plaza(l: Lot): void {
    const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2, w = l.x1 - l.x0, d = l.z1 - l.z0;
    const ox = Math.sign(cx - SQUARE.x), oz = Math.sign(cz - SQUARE.z); // which corner, away from the crossing
    put(cx, 0, cz, w, 0.12, d, 0xd8c9b0);
    for (let u = -w / 2 + 2; u < w / 2; u += 4) put(cx + u, 0.12, cz, 0.08, 0.005, d, 0xc4b398, G);
    for (let v = -d / 2 + 2; v < d / 2; v += 4) put(cx, 0.12, cz + v, w, 0.005, 0.08, 0xc4b398, G);
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) b.push(...lamp(cx + px * (w / 2 - 2), cz + pz * (d / 2 - 2), -px, 0).map((k) => ({ ...k, y: k.y + 0.12 })));
    // Planters with a bush in each, benches between them.
    for (const s of [-1, 1]) {
      const px = cx + s * (w / 2 - 4), pz = cz - oz * (d / 2 - 3.5);
      put(px, 0.12, pz, 2.2, 0.7, 2.2, stone);
      b.push(...bush(px, pz, 1.8, 1.2, C.hedge).map((k) => ({ ...k, y: k.y + 0.82, ghost: false })));
      b.push(...at(bench(C.woodDark), cx + s * 2.5, cz - oz * (d / 2 - 3.5), oz > 0 ? 0 : 2, 0.12));
    }
    // A kiosk: a booth with a glowing roof sign.
    const kx = cx + ox * (w / 2 - 6), kz = cz + oz * (d / 2 - 4);
    put(kx, 0.12, kz, 2.4, 2.4, 2.4, r.pick([C.teal, C.red, C.violet]));
    put(kx, 2.52, kz, 2.9, 0.3, 2.9, C.trim);
    put(kx, 2.82, kz, 2.6, 0.7, 0.2, r.pick(NEON), { glow: true });
    // Marquee bulbs round the paving's outer edges.
    for (let u = -w / 2 + 1; u < w / 2; u += 2) put(cx + u, 0.12, cz + oz * (d / 2 - 0.4), 0.22, 0.22, 0.22, 0xfff0a8, { ghost: true, glow: true, detail: true, shape: 'sphere' });
    for (let v = -d / 2 + 1; v < d / 2; v += 2) put(cx + ox * (w / 2 - 0.4), 0.12, cz + v, 0.22, 0.22, 0.22, 0xfff0a8, { ghost: true, glow: true, detail: true, shape: 'sphere' });
    if (ox > 0 && oz > 0) {
      // The stage: a platform with steps, a backdrop arch, lights along the front.
      const sx = cx, sz = cz + 1;
      put(sx, 0.12, sz, 10, 1.0, 6, 0x3a3346);
      for (let k = 0; k < 2; k++) put(sx, 0.12, sz - 3.4 - k * 0.4, 3, 0.34 * (2 - k), 0.4, 0x3a3346);
      for (const s of [-1, 1]) put(sx + s * 5.2, 0.12, sz + 2.8, 0.6, 7, 0.6, C.metalDark);
      put(sx, 6.6, sz + 2.8, 11, 0.8, 0.8, C.metalDark);
      put(sx, 1.12, sz + 2.9, 9.6, 5.2, 0.2, 0x8a2a4a);
      for (let u = -4.5; u <= 4.5; u += 1.5) put(sx + u, 6.3, sz + 2.4, 0.4, 0.3, 0.4, 0xfff0a8, { ghost: true, glow: true, detail: true, shape: 'cyl' });
      acts.push(spot(0, 0, Math.PI, sx, sz, 0, 'Entertainer: band', 1.12));
    }
    if (ox < 0 && oz > 0) {
      // The giant screen, on legs over the back of this corner, facing the crossing.
      const gx = cx, gz = cz + d / 2 - 2;
      for (const s of [-1, 1]) put(gx + s * 8, 0.12, gz, 0.8, 9, 0.8, C.metalDark);
      put(gx, 9, gz, 18, 10.5, 0.8, 0x2b2733);
      put(gx, 9.4, gz - 0.42, 17, 9.7, 0.06, 0x3a6fd8, LIT);
      for (const [u, v, s, c] of [[-4, 4, 5, 0xff5fa2], [3, 6, 4, 0xfff07a], [5, 2.5, 3, 0x5fe0e0], [-2, 1.5, 2.5, 0xb6f25c]] as const) put(gx + u, 9.4 + v - s / 2, gz - 0.46, s, s, 0.04, c, { ghost: true, glow: true, detail: true, shape: 'sphere' });
    }
    // Two spots here for street entertainers, out on the paving facing the crossing.
    const names = ox > 0 ? (oz > 0 ? ['juggler'] : ['drummer', 'dancer']) : oz > 0 ? ['living statue', 'mime'] : ['fiddler', 'caricaturist'];
    names.forEach((n, i) => {
      const ex = cx - ox * (w / 2 - 4) + (i ? 0 : 0), ez = cz - oz * (d / 2 - 6) + (i ? oz * 8 : 0);
      put(ex, 0.12, ez, 1.6, 0.02, 1.6, 0x8a2a4a, { ghost: true, detail: true, shape: 'cyl' });
      acts.push(spot(0, 0, Math.atan2(SQUARE.x - ex, SQUARE.z - ez), ex, ez, 0, `Entertainer: ${n}`, 0.12));
    });
  }
}
