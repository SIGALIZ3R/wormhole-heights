import type { Rng } from '../core/rng';
import { box, onFloor, wall, type Block } from './blocks';
import { C } from './palette';
import { groundHeight } from './terrain';

/**
 * The shared building kit: the small helpers every part of the town is put together with.
 * Prefabs are built around the origin facing +z and then stood in the world with at().
 */

/** A named spot the portal dial, the map and the missions know. */
export interface Place { name: string; x: number; z: number; /** Where a portal drops you. */ y?: number }

/** A spot with a facing: yaw 0 looks along +z, a quarter turn (PI / 2) along +x. */
export interface Spot {
  x: number; z: number; yaw: number; name?: string;
  /** Height of the seat top (seats) or of the floor stood on (stalls), where that is not the plain ground: world y. */
  y?: number;
  /** The spot is indoors: it can only be walked to through that building's door. */
  inside?: boolean;
}

/** A box given by its base centre, bottom y and size (onFloor under a short name). */
export const P = onFloor;
/** Extra for decoration that is drawn but never collided with. */
export const G = { ghost: true } as const;
/** Quarter turns: a prefab built facing +z ends up facing +z, +x, -z, -x. */
export type Q = 0 | 1 | 2 | 3;

/** Lighter (k > 0) or darker (k < 0) version of a colour: the second tone that gives a flat thing some depth. */
export function shade(c: number, k: number): number {
  const f = (v: number): number => Math.max(0, Math.min(255, Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return (f(c >> 16) << 16) | (f((c >> 8) & 255) << 8) | f(c & 255);
}
/** A steady number in 0..1 from a spot on the map: variety for things that are built without dice. */
export function hash2(x: number, z: number, salt = 0): number {
  const v = Math.sin(x * 12.9898 + z * 78.233 + salt * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

/** Turns blocks built around the origin by q quarter turns and stands them on the ground at (x, z), dy higher. */
export function at(blocks: Block[], x: number, z: number, q: Q = 0, dy = 0): Block[] {
  const g = groundHeight(x, z) + dy;
  for (const b of blocks) {
    const bx = b.x, bz = b.z;
    if (q & 1) {
      [b.w, b.d] = [b.d, b.w];
      if (b.shape === 'prismX') b.shape = 'prismZ'; else if (b.shape === 'prismZ') b.shape = 'prismX';
    }
    b.x = x + [bx, bz, -bx, -bz][q];
    b.z = z + [bz, -bx, -bz, bx][q];
    b.y += g;
  }
  return blocks;
}

/** A spot given in a prefab's own coordinates (facing `yaw` there), carried along the way at() carries the prefab's blocks. */
export function spot(lx: number, lz: number, yaw: number, x: number, z: number, q: Q = 0, name?: string, y?: number): Spot {
  const s: Spot = { x: x + [lx, lz, -lx, -lz][q]!, z: z + [lz, -lx, -lz, lx][q]!, yaw: (yaw + (q * Math.PI) / 2) % (Math.PI * 2) };
  if (name) s.name = name;
  if (y !== undefined) s.y = y;
  return s;
}

/** A window (or a door, given a colour), framed unless told otherwise, on the wall plane through (x, z) whose outward normal is (nx, nz). */
export function pane(x: number, y0: number, z: number, w: number, h: number, nx: number, nz: number, color: number = C.glass, glow = false, frame = true): Block[] {
  const sx = nx ? 0 : 1, sz = nz ? 0 : 1;
  const glass = P(x + nx * 0.05, y0, z + nz * 0.05, sx * w + 0.1, h, sz * w + 0.1, color, { ghost: true, glow });
  return frame ? [P(x + nx * 0.03, y0 - 0.12, z + nz * 0.03, sx * (w + 0.3) + 0.06, h + 0.24, sz * (w + 0.3) + 0.06, C.trim, G), glass] : [glass];
}

/** A line of blobs standing in for lettering on a wall facing +z, centred on x. There is no text in this world. */
export function letters(r: Rng, x: number, y: number, z: number, span: number, color: number = C.lamp, size = 0.5): Block[] {
  const out: Block[] = [];
  for (let t = -span / 2; t < span / 2 - size * 0.8;) {
    const w = Math.min(r.range(1, 2.8) * size, span / 2 - t);
    out.push(P(x + t + w / 2, y, z, w, size, 0.06, color, { ghost: true, glow: color !== C.black }));
    t += w + size * 0.5;
  }
  return out;
}

/** Plinth, walls, cornice and roof deck of a flat-roofed building around the origin. The deck top is at h + 0.55. */
export function mass(w: number, d: number, h: number, wallColor: number, deck: number = C.asphalt): Block[] {
  return [P(0, 0, 0, w, h, d, wallColor), P(0, 0, 0, w + 0.2, 0.45, d + 0.2, C.concrete), P(0, h, 0, w + 0.5, 0.35, d + 0.5, C.trim), P(0, h + 0.35, 0, w - 0.5, 0.2, d - 0.5, deck)];
}

/** A simple closed building with a cornice, a coloured roof deck, framed windows and a door. */
export function shell(x: number, z: number, w: number, d: number, h: number, wallColor: number, roofColor: number, facing: 1 | -1 = 1, tag?: string): Block[] {
  const out = mass(w, d, h, wallColor, roofColor);
  if (tag) out[0]!.tag = tag;
  out.push(...pane(0, 0.45, d / 2, 1.2, 2.2, 0, 1, C.woodDark));
  for (let wx = -w / 2 + 1.6; wx <= w / 2 - 1.6; wx += 2.6) {
    if (Math.abs(wx) < 1.4) continue;
    for (let fl = 0; fl * 3 + 2.6 < h; fl++) out.push(...pane(wx, 1.1 + fl * 3, d / 2, 1.3, 1.2, 0, 1, fl % 2 ? C.lamp : C.glass, fl % 2 === 1));
  }
  return at(out, x, z, facing === 1 ? 0 : 2);
}

/** A building you can walk into: floor, four walls with a door on the facing side, windows, ceiling, roof. */
export function hollow(x: number, z: number, w: number, d: number, h: number, wallColor: number, roofColor: number, facing: 1 | -1, floorColor: number = C.floorTile): Block[] {
  const y0 = groundHeight(x, z);
  const f = 0.2, T = 0.25;
  const out: Block[] = [
    onFloor(x, y0, z, w + 0.3, f, d + 0.3, C.concrete),
    onFloor(x, y0 + f, z, w - 0.3, 0.02, d - 0.3, floorColor, { ghost: true }),
    onFloor(x, y0 + f + h, z, w + 0.3, 0.25, d + 0.3, C.trim),
    onFloor(x, y0 + f + h + 0.25, z, w + 1, 0.6, d + 1, roofColor),
  ];
  const front = z + facing * d / 2, back = z - facing * d / 2;
  const doorGap = { from: x - 1, to: x + 1, top: 2.4 };
  const wins = [];
  for (let wx = x - w / 2 + 1.2; wx + 2 <= x + w / 2 - 1; wx += 3.4) if (wx + 2 < x - 1.2 || wx > x + 1.2) wins.push({ from: wx, to: wx + 2, top: 2.4, bottom: 0.9 });
  out.push(...wall('x', front, x - w / 2, x + w / 2, y0 + f, h, T, wallColor, [doorGap, ...wins]));
  out.push(...wall('x', back, x - w / 2, x + w / 2, y0 + f, h, T, wallColor));
  out.push(...wall('z', x - w / 2, z - d / 2, z + d / 2, y0 + f, h, T, wallColor));
  out.push(...wall('z', x + w / 2, z - d / 2, z + d / 2, y0 + f, h, T, wallColor));
  out.push(onFloor(x, y0, front + facing * 1.2, 2.4, 0.1, 2, C.sidewalk)); // doorstep
  return out;
}

/** A sign on legs: glowing board with a dark cap, facing along z. */
export function sign(x: number, z: number, w: number, color: number, y = 4.6): Block[] {
  const g = groundHeight(x, z);
  return [
    P(x - w / 2 + 0.2, g, z, 0.2, y, 0.2, C.metalDark, { shape: 'cyl' }),
    P(x + w / 2 - 0.2, g, z, 0.2, y, 0.2, C.metalDark, { shape: 'cyl' }),
    P(x, g + y, z, w, 1.3, 0.3, color, { shape: 'round', glow: true }),
    P(x, g + y + 1.3, z, w + 0.3, 0.15, 0.4, C.black),
  ];
}

/**
 * A big upright cylinder that collides as it looks. Collision only knows boxes, so a wide round thing would stop you in thin air
 * at its corners: here the cylinder itself is drawn but not collided with, and three boxes hidden inside it (an octagon, near
 * enough) do the stopping. For anything round and wider than a couple of metres that a player can walk up to or step onto.
 */
export function drum(x: number, y0: number, z: number, dia: number, h: number, color: number, extra: Partial<Block> = {}): Block[] {
  const core: Partial<Block> = {};
  if (extra.inside) core.inside = true;
  if (extra.detail) core.detail = true;
  if (extra.tag) core.tag = extra.tag;
  return [
    P(x, y0, z, dia, h, dia, color, { ...extra, shape: 'cyl', ghost: true }),
    // Sized to stay inside the many-sided prism the cylinder is drawn as, not just inside the circle.
    P(x, y0, z, dia * 0.66, h - 0.01, dia * 0.66, color, core),
    P(x, y0, z, dia * 0.86, h - 0.01, dia * 0.36, color, { ...core }),
    P(x, y0, z, dia * 0.36, h - 0.01, dia * 0.86, color, { ...core }),
  ];
}

/** Extra for the small parts of a tree: drawn close up only, never bumped into. */
const TW = { ghost: true, detail: true } as const;
/**
 * The finest finish out of doors (plank seams, courses of siding, flower heads): paint too small to see from across the street.
 * It rides in the `inside` tier, which is drawn only from close by and throws no shadow. Keep such pieces thin: a ghost in that
 * tier whose middle dimension reaches 0.35 m counts as something a camera can get stuck in (see `fixtures` in game.ts).
 */
export const NEAR = { ghost: true, inside: true } as const;

/**
 * A leafy tree. The first three blocks are the trunk (solid) and the two big blobs of canopy, seen from any distance; the rest is
 * what you see close up: a root flare, boughs, side lobes in a darker tone underneath and a lighter one where the sun lands.
 * Which way the lobes lean comes from the spot it stands on, so no two in a row are alike.
 */
export function tree(x: number, z: number, s = 1, color: number = C.leaf): Block[] {
  const y0 = groundHeight(x, z), dark = shade(color, -0.16), light = shade(color, 0.14), bark = shade(C.trunk, -0.18);
  const t = Math.floor(hash2(x, z) * 4), cx = [1, 0, -1, 0][t]!, cz = [0, 1, 0, -1][t]!, k = 0.85 + hash2(x, z, 1) * 0.3;
  const L = (dx: number, dy: number, dz: number, w: number, h: number, col: number): Block =>
    P(x + (dx * cx - dz * cz) * s, y0 + dy * s, z + (dx * cz + dz * cx) * s, w * s, h * s, w * s, col, { shape: 'sphere', ...TW });
  return [
    P(x, y0 - 0.3, z, 0.55 * s, 2.9 * s, 0.55 * s, C.trunk, { shape: 'cyl' }),
    P(x, y0 + 1.9 * s, z, 3.4 * s, 2.8 * s, 3.4 * s, color, { shape: 'sphere', ghost: true }),
    P(x + 0.7 * s, y0 + 3.3 * s, z - 0.5 * s, 2.2 * s, 2 * s, 2.2 * s, color, { shape: 'sphere', ghost: true }),
    P(x, y0 - 0.3, z, 0.95 * s, 0.75 * s, 0.95 * s, bark, { shape: 'cone', ...TW }),
    P(x + cx * 0.55 * s, y0 + 1.75 * s, z + cz * 0.55 * s, cx ? 1.1 * s : 0.16 * s, 0.16 * s, cz ? 1.1 * s : 0.16 * s, bark, NEAR),
    P(x - cz * 0.5 * s, y0 + 2.05 * s, z + cx * 0.5 * s, cz ? 1 * s : 0.14 * s, 0.14 * s, cx ? 1 * s : 0.14 * s, bark, NEAR),
    L(1.25, 2.05 * k, 0.5, 1.9, 1.6, dark), L(-1.2, 2.3 * k, 0.9, 2, 1.7, color), L(-0.5, 3.45, 0.55, 1.7, 1.35, light),
  ];
}

/** A pine: a trunk under two cones, then (close up) a dark skirt, a lighter tip and a root flare. */
export function pine(x: number, z: number, s = 1): Block[] {
  const y0 = groundHeight(x, z);
  return [
    P(x, y0 - 0.3, z, 0.5 * s, 2 * s, 0.5 * s, C.trunk, { shape: 'cyl' }),
    P(x, y0 + 1.4 * s, z, 3 * s, 3 * s, 3 * s, C.grassDark, { shape: 'cone', ghost: true }),
    P(x, y0 + 3.2 * s, z, 2.1 * s, 2.8 * s, 2.1 * s, C.leaf, { shape: 'cone', ghost: true }),
    P(x, y0 + 0.75 * s, z, 3.5 * s, 1.9 * s, 3.5 * s, shade(C.grassDark, -0.18), { shape: 'cone', ...TW }),
    P(x, y0 + 4.9 * s, z, 1.2 * s, 1.7 * s, 1.2 * s, shade(C.leaf, 0.14), { shape: 'cone', ...TW }),
  ];
}

/** A birch: a slim pale trunk with dark bands under a loose stack of small light crowns. Only the trunk is solid. */
export function birch(x: number, z: number, s = 1): Block[] {
  const y0 = groundHeight(x, z), leaf = C.leafAlt, t = hash2(x, z) < 0.5 ? 1 : -1;
  const o: Block[] = [P(x, y0 - 0.3, z, 0.32 * s, 4.4 * s, 0.32 * s, C.trim, { shape: 'cyl' }), P(x, y0 + 2.5 * s, z, 2.2 * s, 2.6 * s, 2.2 * s, leaf, { shape: 'sphere', ghost: true })];
  for (const [y, w] of [[0.7, 0.34], [1.5, 0.335], [2.1, 0.33]] as const) o.push(P(x, y0 + y * s, z, w * s, 0.12 * s, w * s, C.black, { shape: 'cyl', ...TW }));
  o.push(
    P(x + t * 0.7 * s, y0 + 3.6 * s, z + 0.4 * s, 1.5 * s, 1.7 * s, 1.5 * s, shade(leaf, 0.16), { shape: 'sphere', ...TW }),
    P(x - t * 0.6 * s, y0 + 3.1 * s, z - 0.5 * s, 1.6 * s, 1.5 * s, 1.6 * s, shade(leaf, -0.14), { shape: 'sphere', ...TW }),
    P(x + t * 0.1 * s, y0 + 4.5 * s, z - 0.1 * s, 1.2 * s, 1.3 * s, 1.2 * s, leaf, { shape: 'sphere', ...TW }),
  );
  return o;
}

/** A poplar: a tall narrow flame of a tree, for lining a drive or a fence. Only the trunk is solid. */
export function poplar(x: number, z: number, s = 1): Block[] {
  const y0 = groundHeight(x, z);
  return [
    P(x, y0 - 0.3, z, 0.4 * s, 2 * s, 0.4 * s, C.trunk, { shape: 'cyl' }),
    P(x, y0 + 1 * s, z, 1.7 * s, 6.2 * s, 1.7 * s, C.hedge, { shape: 'sphere', ghost: true }),
    P(x + 0.25 * s, y0 + 1.3 * s, z + 0.25 * s, 1.3 * s, 3.2 * s, 1.3 * s, shade(C.hedge, -0.16), { shape: 'sphere', ...TW }),
    P(x - 0.15 * s, y0 + 4.2 * s, z - 0.15 * s, 1.1 * s, 3.4 * s, 1.1 * s, shade(C.hedge, 0.14), { shape: 'sphere', ...TW }),
  ];
}

/** A shrub: the bush you see is round, the bush you bump into is the box that fits inside it. `bloom` dots it with flowers; a `small` one is drawn close up only. */
export function bush(x: number, z: number, w = 1.6, h = 1.1, color: number = C.hedge, bloom?: number, small = false): Block[] {
  const g = groundHeight(x, z) - 0.2, t = hash2(x, z) < 0.5 ? 1 : -1;
  const o: Block[] = [
    P(x, g, z, w, h, w, color, small ? { shape: 'sphere', ...TW } : { shape: 'sphere', ghost: true }), P(x, g + h * 0.14, z, w * 0.64, h * 0.7, w * 0.64, color, small ? { detail: true } : {}),
    P(x + t * w * 0.34, g, z + w * 0.3, w * 0.62, h * 0.72, w * 0.62, shade(color, -0.15), { shape: 'sphere', ...TW }),
    P(x - t * w * 0.2, g + h * 0.45, z - w * 0.12, w * 0.6, h * 0.62, w * 0.6, shade(color, 0.13), { shape: 'sphere', ...TW }),
  ];
  if (bloom !== undefined) for (let i = 0; i < 4; i++) o.push(P(x + Math.cos(i * 1.9 + t) * w * 0.33, g + h * (0.52 + 0.1 * (i % 2)), z + Math.sin(i * 1.9 + t) * w * 0.33, 0.2, 0.09, 0.2, bloom, NEAR));
  return o;
}

/** A clump of flowers: small bright heads at different heights over a low mound of leaves. Decoration, close up only. */
export function flowers(x: number, z: number, color: number, n = 3, y0 = groundHeight(x, z)): Block[] {
  const o: Block[] = [P(x, y0 - 0.04, z, 0.62, 0.22, 0.62, C.hedge, { shape: 'cone', ...TW }), P(x + 0.12, y0 - 0.04, z - 0.1, 0.3, 0.3, 0.3, C.leaf, { shape: 'cone', ...NEAR })];
  const m = n + 2, eye = shade(color, color === C.yellow || color === C.trim ? -0.3 : 0.45);
  for (let i = 0; i < m; i++) {
    const a = hash2(x, z, i) * 6.283, d = 0.07 + 0.09 * (i % 3), hx = x + Math.cos(a) * d, hz = z + Math.sin(a) * d, hy = y0 + 0.15 + 0.06 * (i % 3);
    o.push(P(hx, hy, hz, 0.14, 0.06, 0.14, color, i ? NEAR : TW)); // one head is seen from afar, the rest close up
    if (i % 2 === 0) o.push(P(hx, hy + 0.06, hz, 0.06, 0.03, 0.06, eye, NEAR));
  }
  return o;
}

/** A tuft of long grass: two or three blades of a darker green. Decoration, close up only. */
export function tuft(x: number, z: number, s = 1, color: number = C.grassDark, y0 = groundHeight(x, z)): Block[] {
  const t = hash2(x, z) < 0.5 ? 1 : -1;
  return [
    P(x, y0 - 0.05, z, 0.34 * s, 0.5 * s, 0.34 * s, color, { shape: 'cone', ...TW }),
    P(x + 0.2 * s * t, y0 - 0.05, z + 0.12 * s, 0.26 * s, 0.34 * s, 0.26 * s, shade(color, 0.12), { shape: 'cone', ...TW }),
    P(x - 0.1 * s * t, y0 - 0.05, z - 0.2 * s, 0.24 * s, 0.4 * s, 0.24 * s, color, { shape: 'cone', ...(s < 1.4 ? NEAR : TW) }),
  ];
}

/** A street lamp. With an arm direction (ax, az) it leans a head over the road; without one it is a park globe. Posts are solid, heads hang out of reach. */
export function lamp(x: number, z: number, ax = 0, az = 0): Block[] {
  const y0 = groundHeight(x, z);
  if (!ax && !az) return [P(x, y0, z, 0.2, 3.4, 0.2, C.metalDark, { shape: 'cyl' }), P(x, y0, z, 0.36, 0.5, 0.36, C.metalDark, { shape: 'cyl', detail: true }), P(x, y0 + 3.3, z, 0.34, 0.14, 0.34, C.metalDark, { shape: 'cyl', ghost: true, detail: true }), P(x, y0 + 3.4, z, 0.7, 0.7, 0.7, C.lamp, { shape: 'sphere', glow: true, ghost: true })];
  return [
    P(x, y0, z, 0.24, 5.6, 0.24, C.metalDark, { shape: 'cyl' }),
    P(x, y0, z, 0.42, 0.7, 0.42, C.metalDark, { shape: 'cyl', detail: true }),
    P(x + ax * 0.9, y0 + 5.45, z + az * 0.9, ax ? 2 : 0.16, 0.16, az ? 2 : 0.16, C.metalDark, G),
    P(x + ax * 1.8, y0 + 5.2, z + az * 1.8, ax ? 1.1 : 0.5, 0.25, az ? 1.1 : 0.5, C.lamp, { shape: 'round', glow: true, ghost: true }),
  ];
}

export interface Street { axis: 'x' | 'z'; at: number; a: number; b: number }

/** The street grid. A street that ends in a T stops at the near kerb of the street it meets. */
/** The avenues (north-south) and the cross streets (east-west). The city across the river (city.ts); Hollow Lane comes over the river from town on the first.
 * Kept here, beside the town's streets, so traffic can read them without loading the city's builders. */
export const CITY_STREETS: Street[] = [
  { axis: 'x', at: 20, a: 204.5, b: 504.5 },
  { axis: 'x', at: -60, a: 295.5, b: 504.5 },
  { axis: 'x', at: 120, a: 295.5, b: 504.5 },
  { axis: 'x', at: 180, a: 295.5, b: 504.5 },
  ...[300, 350, 400, 450, 500].map((x): Street => ({ axis: 'z', at: x, a: -100, b: 200 })),
];
export const STREETS: Street[] = [
  { axis: 'x', at: 20, a: -200, b: 204.5 }, // Hollow Lane, in front of the house
  { axis: 'z', at: -60, a: 24.5, b: 200 }, // Main Street
  { axis: 'z', at: 150, a: -56, b: 15.5 }, // Hill Road, up to the observatory
  { axis: 'x', at: -85, a: -95.5, b: 49.5 }, // Lake Road
  { axis: 'z', at: -100, a: -200, b: 15.5 }, // West Road, past the lake
  { axis: 'x', at: 120, a: -55.5, b: 204.5 }, // Scrap Row, to the school and junkyard
  { axis: 'x', at: -40, a: -95.5, b: 94.5 }, // Dull Street
  { axis: 'x', at: 72, a: -55.5, b: 195.5 }, // Market Street
  { axis: 'z', at: -40, a: -80.5, b: 15.5 }, // Fern Avenue
  { axis: 'z', at: 45, a: -80.5, b: 15.5 }, // Beige Avenue
  { axis: 'z', at: 15, a: 24.5, b: 115.5 }, // Second Street
  { axis: 'z', at: 90, a: -35.5, b: 162 }, // Third Street, ending in Settlement Court
  { axis: 'z', at: 200, a: 24.5, b: 115.5 }, // East Loop
  { axis: 'z', at: -62, a: -140, b: -89.5 }, // Mallard Court
];

/** A flat slab lying along a street: `len` along it, `wide` across, centred `off` on the other axis. */
export function strip(axis: 'x' | 'z', t: number, off: number, y: number, len: number, wide: number, h: number, color: number, extra: Partial<Block> = {}): Block {
  return axis === 'x' ? box(t, y, off, len, h, wide, color, extra) : box(off, y, t, wide, h, len, color, extra);
}

/**
 * Flat road strip with sidewalks and a dashed centre line; both break where a street in `cross` goes through. Only for level ground.
 * On top of that, close up: a pale kerbstone and a dark gutter along each pavement, the seams between its slabs, and the patches and cracks of a road that has been mended more than once. All of it is paint: nothing here collides
 * but the pavement itself.
 */
export function road(axis: 'x' | 'z', at: number, a: number, b: number, width = 9, cross: { at: number; a: number; b: number }[] = []): Block[] {
  const out: Block[] = [];
  const DG = { ghost: true, detail: true } as const, kerb = shade(C.sidewalk, 0.3), seam = shade(C.sidewalk, -0.2), gutter = shade(C.road, -0.22), worn = shade(C.road, 0.07);
  // The carriageway is laid in strips side by side, all at one level so no edge shows between them: a dark gutter at each kerb,
  // the paler tracks where the tyres run, plain tarmac between. At a junction it is one plain square, the same for both streets.
  const H = width / 2, bands: readonly [number, number, number][] = [[-H, -H + 0.4, gutter], [-H + 0.4, -3.35, C.road], [-3.35, -1.25, worn], [-1.25, 1.25, C.road], [1.25, 3.35, worn], [3.35, H - 0.4, C.road], [H - 0.4, H, gutter]];
  const lay = (from: number, to: number, plain: boolean): void => {
    if (to - from < 0.01) return;
    if (plain) out.push(strip(axis, (from + to) / 2, at, 0.02, to - from, width, 0.04, C.road, G));
    else for (const [u, v, color] of bands) out.push(strip(axis, (from + to) / 2, at + (u + v) / 2, 0.02, to - from, v - u, 0.04, color, G));
  };
  let run = a;
  for (const o of [...cross].sort((p, q) => p.at - q.at)) {
    const j0 = Math.max(a, o.at - H), j1 = Math.min(b, o.at + H);
    if (j1 <= j0) continue;
    lay(run, j0, false); lay(j0, j1, true);
    run = j1;
  }
  lay(run, b, false);
  const pave = (from: number, to: number, side: number): void => {
    const off = at + side * (width / 2 + 1.1), edge = at + side * width / 2, len = to - from, mid = (from + to) / 2;
    out.push(strip(axis, mid, off, 0.06, len, 2.2, 0.12, C.sidewalk));
    out.push(strip(axis, mid, edge + side * 0.1, 0.066, len, 0.2, 0.132, kerb, G));
    out.push(strip(axis, mid, off + side * 1.13, 0.0, len, 0.08, 0.03, shade(C.grassDark, -0.12), DG)); // the dark line where the lawn starts
    const n = Math.max(1, Math.round(len / 2.4)), step = len / n;
    for (let i = 1; i < n; i++) out.push(strip(axis, from + i * step, off + side * 0.1, 0.094, 0.035, 2, 0.066, seam, NEAR));
  };
  for (const side of [-1, 1]) {
    const off = at + side * (width / 2 + 1.1);
    let from = a;
    for (const o of [...cross].sort((p, q) => p.at - q.at)) {
      if (off < o.a - 1 || off > o.b + 1) continue;
      const to = Math.min(b, o.at - 4.5);
      if (to > from) pave(from, to, side);
      from = Math.max(from, o.at + 4.5);
    }
    if (b > from) pave(from, b, side);
  }
  for (let t = a + 3; t < b - 2; t += 10) if (!cross.some((o) => Math.abs(t - o.at) < 7.5)) out.push(strip(axis, t, at, 0.045, 2.6, 0.25, 0.02, C.roadLine, G));
  // Mends and cracks, where the dice of the spot say so; never at a junction, where the crossings are painted.
  for (let t = a + 8; t < b - 8; t += 7) {
    if (cross.some((o) => Math.abs(t - o.at) < 11)) continue;
    const h = hash2(t, at, axis === 'x' ? 1 : 2), lane = hash2(t, at, 3) < 0.5 ? -1 : 1, off = at + lane * (1.2 + hash2(t, at, 4) * 2);
    if (h < 0.22) out.push(strip(axis, t, off, 0.0245, 1.6 + h * 9, 1.1 + hash2(t, at, 5) * 1.2, 0.049, shade(C.road, h < 0.11 ? -0.14 : 0.13), DG));
    else if (h < 0.42) {
      const len = 1.4 + hash2(t, at, 6) * 2.2;
      out.push(strip(axis, t, off, 0.0245, len, 0.05, 0.049, C.black, DG), strip(axis, t + len * 0.3, off + 0.3, 0.0245, 0.05, 0.6, 0.049, C.black, DG), strip(axis, t - len * 0.5 - 0.3, off - 0.2, 0.0245, 0.7, 0.05, 0.049, C.black, DG));
    }
  }
  return out;
}

/** A road laid in short slabs that follow the ground: for the hill. Run it straight at the summit, or it tilts sideways. */
export function slopeRoad(x0: number, z0: number, x1: number, z1: number, width = 9): Block[] {
  const out: Block[] = [];
  const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 1), alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
    out.push(box(x, groundHeight(x, z) - 0.1, z, alongX ? 1.2 : width, 0.6, alongX ? width : 1.2, C.road, G));
  }
  return out;
}

/** Paint for parked cars. */
export const CAR_COLORS = [C.red, C.blue, C.wallSage, C.trim, C.metal, C.yellow, C.teal, C.rust, C.roof];

/** Body types car() knows: saloon, hatchback, estate, pickup, van, bubble car, coupe. */
export const CAR_KINDS = 7;

/**
 * A parked car around the origin, nose towards +z, of body type `kind` (0..CAR_KINDS-1). Without wheels it is a wreck sitting on its belly.
 * Body and cabin are solid; nothing is wider than 1.78 m, so one parked 3.5 m from a street's centre line stays out of the traffic.
 * Drawn like a real car: a raked windscreen and rear window (gable prisms half sunk into the glass box), a roof panel, pillars,
 * wheel arches, separate bumpers, grille, mirrors and door seams. sim/vehicles.ts findParkedCars reads it back: the body
 * first, the cabin second, glowing headlamps low at the nose (the tail lamps must not glow), and four ghost spheres for tyres.
 */
export function car(color: number, wheels = true, kind = 0): Block[] {
  const y = wheels ? 0.26 : 0, D = { detail: true } as const, T = { detail: true, ghost: true } as const;
  const k = kind % CAR_KINDS;
  // Per type: length, body height, glasshouse centre z, roof length, glass height, cabin width, windscreen and rear-window run.
  const [len, bh, cz, rl, gh, cw, rf, rb] = ([
    [4.3, 0.62, -0.3, 1.25, 0.5, 1.52, 0.6, 0.5], // saloon
    [3.8, 0.62, -0.5, 1.45, 0.54, 1.52, 0.55, 0.26], // hatchback
    [4.5, 0.6, -0.55, 2.15, 0.52, 1.54, 0.55, 0.14], // estate
    [4.8, 0.7, 0.42, 1.05, 0.54, 1.56, 0.5, 0.1], // pickup
    [4.5, 0.8, -0.35, 3.5, 0.95, 1.72, 0.3, 0], // van
    [3.3, 0.6, -0.12, 1.2, 0.6, 1.46, 0.45, 0.32], // bubble car
    [4.4, 0.56, -0.55, 0.85, 0.42, 1.46, 0.75, 0.6], // coupe
  ] as const)[k]!;
  const nose = len / 2, top = y + bh, front = cz + rl / 2, back = cz - rl / 2, axle = nose - 0.85;
  const o: Block[] = [P(0, y, 0, 1.76, bh, len, color, { shape: 'round', tag: 'car' })];
  if (k === 4) { // van: a tall box behind a short sloping bonnet, windscreen and side windows let into it
    o.push(P(0, top - 0.25, cz, cw, gh + 0.25, rl, color, { shape: 'round' }), P(0, top + 0.1, front - 0.12, cw - 0.14, 0.52, 0.3, C.glassDark, { shape: 'round', ...T }));
    o.push(P(0, top - 0.25, front, cw - 0.04, 0.3, 0.7, color, { shape: 'prismX', ...T })); // the bonnet sloping up into the screen
    for (const s of [-1, 1]) o.push(P(s * (cw / 2), top + 0.14, front - 0.75, 0.05, 0.42, 0.8, C.glassDark, T), P(s * (cw / 2 + 0.01), y + 0.5, cz - 0.2, 0.04, 0.14, rl - 0.5, C.trim, T));
  } else {
    // The glass box (solid), the two raked screens (ghost prisms, their inner halves inside it), the roof panel and the pillars.
    o.push(P(0, top, cz, cw, gh, rl, C.glassDark, { shape: 'round' }));
    if (rf) o.push(P(0, top, front, cw - 0.06, gh, rf * 2, C.glassDark, { shape: 'prismX', ...T }));
    if (rb) o.push(P(0, top, back, cw - 0.06, gh, rb * 2, C.glassDark, { shape: 'prismX', ...T }));
    o.push(P(0, top + gh - 0.03, cz, cw + 0.04, 0.1, rl + 0.1, color, { shape: 'round', ...T }));
    o.push(P(0, top, k === 2 ? cz + 0.25 : cz, cw + 0.02, gh - 0.02, 0.1, color, T)); // B pillar, both sides at once
    if (k === 2) o.push(P(0, top, back + 0.5, cw + 0.02, gh - 0.02, 0.08, color, T)); // the estate's C pillar
    if (k === 2) for (const s of [-1, 1]) o.push(P(s * 0.6, top + gh + 0.06, cz, 0.05, 0.05, rl - 0.4, C.metalDark, T)); // roof rails
    if (k === 3) o.push(P(0, top, -1.25, 1.5, 0.02, 1.9, C.black, T), P(0, top, -nose + 0.06, 1.76, 0.16, 0.12, color, D), P(-0.82, top, -1.25, 0.12, 0.16, 2, color, D), P(0.82, top, -1.25, 0.12, 0.16, 2, color, D)); // the bed and its sides
    if (k === 6) o.push(P(0, top + 0.12, -nose + 0.2, 1.6, 0.05, 0.3, color, T), P(-0.7, top, -nose + 0.2, 0.06, 0.12, 0.1, color, T), P(0.7, top, -nose + 0.2, 0.06, 0.12, 0.1, color, T), P(0, top + 0.005, nose - 0.9, 0.5, 0.012, 1.6, C.trim, T)); // spoiler and a bonnet stripe
    o.push(P(0, top + 0.02, front + rf * 0.55, cw + 0.36, 0.1, 0.12, color, T)); // both wing mirrors: one bar, its middle hidden under the screen
  }
  // Bumpers front and back, grille with its surround, headlamps (glowing, low at the nose), tail lamps, number plates.
  for (const z of [nose + 0.04, -nose - 0.04]) o.push(P(0, y - 0.03, z, 1.74, 0.2, 0.16, C.metalDark, { shape: 'round', ...T }));
  o.push(P(0, y + 0.2, nose + 0.015, 0.66, 0.21, 0.04, C.black, T));
  o.push(P(-0.6, y + 0.26, nose, 0.34, 0.17, 0.06, C.lamp, { ghost: true, glow: true, detail: true }), P(0.6, y + 0.26, nose, 0.34, 0.17, 0.06, C.lamp, { ghost: true, glow: true, detail: true }));
  o.push(P(0, y + 0.3, -nose, 1.6, 0.13, 0.06, C.red, T));
  o.push(P(0, y + 0.14, -nose - 0.01, 0.42, 0.13, 0.05, C.trim, T));
  // Sides: door seams and a dark wheel arch over each wheel, each one thin block right through the body so both sides show it.
  // (findParkedCars reads at most 40 blocks per car, and the world's block budgets count every one: keep it lean.)
  const doors = k === 1 || k === 5 || k === 6 ? [front + 0.05, back + 0.1] : k === 3 ? [front + 0.05, back - 0.02] : [front + 0.05, cz, back + 0.05];
  for (const z of doors) o.push(P(0, y + 0.14, z, 1.79, bh - 0.3, 0.025, C.black, T));
  if (wheels) for (const sz of [-1, 1]) o.push(P(0, 0.24, sz * axle, 1.768, 0.36, 0.92, C.black, { shape: 'round', ...T }));
  if (wheels) for (const sx of [-1, 1]) for (const sz of [-1, 1]) o.push(P(sx * 0.78, 0, sz * axle, 0.26, 0.66, 0.66, C.tyre, { shape: 'sphere', ...T }), P(sx * 0.9, 0.2, sz * axle, 0.04, 0.26, 0.26, C.metal, { shape: 'sphere', ...T }));
  return o;
}

/**
 * A park bench around the origin, facing +z: slatted seat and back between two iron ends. Solid; the seat top is 0.48 up.
 * BENCH_SEATS are the two places to sit on it, in its own coordinates.
 */
export function bench(color: number = C.wood): Block[] {
  const o = [P(0, 0.4, 0.04, 1.8, 0.08, 0.5, color), P(0, 0.56, -0.24, 1.8, 0.46, 0.08, color), P(-0.88, 0, 0, 0.08, 0.64, 0.6, C.metalDark), P(0.88, 0, 0, 0.08, 0.64, 0.6, C.metalDark)];
  for (const s of [-1, 1]) o.push(P(s * 0.88, 0.64, 0.06, 0.1, 0.05, 0.5, C.metalDark, { ghost: true, detail: true }));
  o.push(P(0, 0.485, 0.04, 1.7, 0.01, 0.03, C.woodDark, { ghost: true, detail: true }), P(0, 0.78, -0.195, 1.7, 0.03, 0.01, C.woodDark, { ghost: true, detail: true })); // the gaps between the slats
  return o;
}
export const BENCH_SEATS: readonly [number, number][] = [[-0.45, 0.06], [0.45, 0.06]];

/** A bus shelter facing +z: glass back and ends you cannot walk through, a roof above head height, a bench inside. */
export function shelter(): Block[] {
  return [
    P(0, 0.1, -0.7, 3.6, 2.2, 0.08, C.glass), P(0, 0, -0.7, 3.7, 0.1, 0.12, C.metalDark, G), P(-1.8, 0, -0.1, 0.08, 2.4, 1.3, C.glass), P(0, 2.45, 0, 4, 0.16, 1.9, C.roofTeal, { shape: 'round', ghost: true }),
    P(-1.8, 0, 0.7, 0.12, 2.45, 0.12, C.metalDark), P(1.8, 0, 0.7, 0.12, 2.45, 0.12, C.metalDark), P(1.8, 0, -0.7, 0.12, 2.45, 0.12, C.metalDark), P(-1.8, 0, -0.7, 0.12, 2.45, 0.12, C.metalDark),
    P(0, 1.2, -0.65, 1.1, 0.9, 0.03, C.trim, { ghost: true, detail: true }), P(0, 1.75, -0.63, 0.9, 0.2, 0.02, C.tangerine, { ghost: true, detail: true }), // timetable
    ...at(bench(), 0, -0.3),
  ];
}
