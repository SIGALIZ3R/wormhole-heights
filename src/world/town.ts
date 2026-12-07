import { Rng } from '../core/rng';
import { box, onFloor, wall, type Block } from './blocks';
import { buildDimensions, dimensionGround } from './dimensions';
import { buildHouse } from './house';
import { C } from './palette';

export interface Place { name: string; x: number; z: number; /** Where a portal drops you. */ y?: number }

export interface World {
  blocks: Block[];
  ground: (x: number, z: number) => number;
  /** Half-size of the playable square. */
  extent: number;
  places: Place[];
  /** Where townsfolk and aliens hang around. */
  hangouts: { x: number; z: number; alien: boolean }[];
}

export const TOWN_EXTENT = 250;
export const HILL = { x: 150, z: -150, r: 95, h: 20 };
export const LAKE = { x: -150, z: -85, r: 46 };

/** Flat in town, rising to the observatory hill in the north-east, dipping into the lake in the north-west. */
export function groundHeight(x: number, z: number): number {
  if (Math.abs(x) > TOWN_EXTENT + 30 || Math.abs(z) > TOWN_EXTENT + 30) return dimensionGround(x, z);
  const d = Math.hypot(x - HILL.x, z - HILL.z);
  if (d < HILL.r) {
    // Flat top for the observatory, smooth shoulder down to the town.
    const t = Math.max(0, (d - 16) / (HILL.r - 16));
    return HILL.h * (0.5 + 0.5 * Math.cos(Math.min(1, t) * Math.PI));
  }
  const l = Math.hypot(x - LAKE.x, z - LAKE.z);
  if (l < LAKE.r) return -1.6 * (0.5 + 0.5 * Math.cos((l / LAKE.r) * Math.PI));
  return 0;
}

const WALLS = [C.wallCream, C.wallPink, C.wallViolet, C.wallBrick, C.wallTeal] as const;
const ROOFS = [C.roofRed, C.roofTeal, C.roof] as const;

/** A simple closed building with a coloured roof and a few stuck-on windows and a door. */
export function shell(x: number, z: number, w: number, d: number, h: number, wallColor: number, roofColor: number, facing: 1 | -1 = 1, tag?: string): Block[] {
  const y0 = groundHeight(x, z);
  const out: Block[] = [
    onFloor(x, y0, z, w, h, d, wallColor, { tag }),
    onFloor(x, y0 + h, z, w + 0.8, 0.5, d + 0.8, roofColor),
    onFloor(x, y0 + h + 0.5, z, w * 0.7, 0.45, d * 0.7, roofColor),
  ];
  const fz = z + facing * (d / 2 + 0.03);
  out.push(onFloor(x, y0, fz, 1.2, 2.2, 0.08, C.woodDark, { ghost: true }));
  for (let wx = x - w / 2 + 1.6; wx <= x + w / 2 - 1.6; wx += 2.6) {
    if (Math.abs(wx - x) < 1.4) continue;
    for (let fl = 0; fl * 3 + 2.6 < h; fl++) out.push(onFloor(wx, y0 + 1.1 + fl * 3, fz, 1.3, 1.2, 0.08, C.glass, { ghost: true, glow: fl % 2 === 1 }));
  }
  return out;
}

/** A building you can walk into: floor, four walls with a door on the facing side, windows, ceiling, roof. */
export function hollow(x: number, z: number, w: number, d: number, h: number, wallColor: number, roofColor: number, facing: 1 | -1, floorColor: number = C.floorTile): Block[] {
  const y0 = groundHeight(x, z);
  const f = 0.2, T = 0.25;
  const out: Block[] = [
    onFloor(x, y0, z, w + 0.3, f, d + 0.3, C.concrete),
    onFloor(x, y0 + f, z, w - 0.3, 0.02, d - 0.3, floorColor, { ghost: true }),
    onFloor(x, y0 + f + h, z, w + 0.3, 0.25, d + 0.3, C.white),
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

/** A sign on legs: glowing board with a coloured trim, facing along z. */
function sign(x: number, z: number, w: number, color: number, y = 4.6): Block[] {
  const g = groundHeight(x, z);
  return [
    onFloor(x - w / 2 + 0.2, g, z, 0.2, y, 0.2, C.metalDark, { shape: 'cyl' }),
    onFloor(x + w / 2 - 0.2, g, z, 0.2, y, 0.2, C.metalDark, { shape: 'cyl' }),
    onFloor(x, g + y, z, w, 1.3, 0.3, color, { glow: true }),
    onFloor(x, g + y + 1.3, z, w + 0.3, 0.15, 0.4, C.black),
  ];
}

export function tree(x: number, z: number, s = 1, color: number = C.leaf): Block[] {
  const y0 = groundHeight(x, z);
  return [
    onFloor(x, y0 - 0.3, z, 0.6 * s, 2.7 * s, 0.6 * s, C.trunk, { shape: 'cyl' }),
    onFloor(x, y0 + 1.9 * s, z, 3.2 * s, 3.0 * s, 3.2 * s, color, { shape: 'sphere', ghost: true }),
  ];
}

function pine(x: number, z: number, s = 1): Block[] {
  const y0 = groundHeight(x, z);
  return [
    onFloor(x, y0 - 0.3, z, 0.5 * s, 2 * s, 0.5 * s, C.trunk, { shape: 'cyl' }),
    onFloor(x, y0 + 1.4 * s, z, 3 * s, 3 * s, 3 * s, C.grassDark, { shape: 'cone', ghost: true }),
    onFloor(x, y0 + 3.2 * s, z, 2.1 * s, 2.6 * s, 2.1 * s, C.leaf, { shape: 'cone', ghost: true }),
  ];
}

export function lamp(x: number, z: number): Block[] {
  const y0 = groundHeight(x, z);
  return [
    onFloor(x, y0, z, 0.25, 4.2, 0.25, C.metalDark, { shape: 'cyl' }),
    onFloor(x, y0 + 4.2, z, 0.7, 0.45, 0.7, C.yellow, { shape: 'sphere', glow: true, ghost: true }),
  ];
}

/** Flat road strip with sidewalks and a dashed centre line. Only for level ground. */
export function road(axis: 'x' | 'z', at: number, a: number, b: number, width = 9): Block[] {
  const out: Block[] = [];
  const mid = (a + b) / 2, len = b - a;
  out.push(axis === 'x' ? box(mid, 0.02, at, len, 0.04, width, C.road, { ghost: true }) : box(at, 0.02, mid, width, 0.04, len, C.road, { ghost: true }));
  for (const side of [-1, 1]) {
    const off = at + side * (width / 2 + 1.1);
    out.push(axis === 'x' ? box(mid, 0.06, off, len, 0.12, 2.2, C.sidewalk) : box(off, 0.06, mid, 2.2, 0.12, len, C.sidewalk));
  }
  for (let t = a + 3; t < b - 2; t += 7) out.push(axis === 'x' ? box(t, 0.045, at, 2.6, 0.02, 0.25, C.roadLine, { ghost: true }) : box(at, 0.045, t, 0.25, 0.02, 2.6, C.roadLine, { ghost: true }));
  return out;
}

/** A road laid in short slabs that follow the ground: for the hill. */
function slopeRoad(x0: number, z0: number, x1: number, z1: number, width = 8): Block[] {
  const out: Block[] = [];
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.ceil(len / 3);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
    out.push(box(x, groundHeight(x, z) + 0.03, z, width, 0.5, width * 0.55, C.road, { ghost: true }));
  }
  return out;
}

export function buildWorld(): World {
  const b: Block[] = [];
  const rng = new Rng(4242);
  const places: Place[] = [{ name: 'Garage lab', x: 13, z: 9 }];
  const hangouts: World['hangouts'] = [];
  b.push(...buildHouse());
  b.push(...tree(22, 12), ...tree(-14, -9, 1.2, C.leafAlt), ...tree(24, -10, 1.3));
  b.push(...wall('x', -14, -9.6, 19, 0, 1.0, 0.15, C.white, [], { breakable: true }));

  // --- Roads -------------------------------------------------------------
  b.push(...road('x', 20, -200, 200)); // Hollow Lane, in front of the house
  b.push(...road('z', -60, 26, 200)); // Main Street, south from the lane
  b.push(...road('z', 90, -200, 14)); // Hill Road, north
  b.push(...road('x', -85, -100, 84)); // Lake Road
  b.push(...road('z', -100, -200, 14)); // West Road, past the lake
  b.push(...road('x', 120, -54, 200)); // Scrap Row, to the school and junkyard
  b.push(...slopeRoad(96, -150, 138, -150)); // up to the observatory

  // --- Hollow Lane: neighbours ------------------------------------------
  for (let i = 0; i < 12; i++) {
    const x = -180 + i * 30;
    if (Math.abs(x + 60) > 14 && Math.abs(x - 90) > 14) {
      if (Math.abs(x + 60) > 30) b.push(...shell(x, 36, 13, 10, 3.6 + (i % 2) * 3, WALLS[i % 5]!, ROOFS[i % 3]!, -1));
      if (Math.abs(x) > 32) b.push(...shell(x, 3, 13, 10, 3.6 + ((i + 1) % 2) * 3, WALLS[(i + 2) % 5]!, ROOFS[(i + 1) % 3]!, 1));
    }
    b.push(...lamp(x + 15, 14.2), ...lamp(x, 25.8));
    if (Math.abs(x + 9 + 60) > 12) b.push(...tree(x + 9, 30.5, 0.9 + (i % 3) * 0.15, i % 2 ? C.leafAlt : C.leaf));
  }
  hangouts.push({ x: 0, z: 26, alien: false }, { x: 40, z: 14, alien: false });

  // --- Main Street: diner, arcade, pawn shop, gas station ---------------
  // Buildings face the street (x = -60) from both sides, so their doors are on x; we build them facing z and line them along the cross lanes.
  // Diner (enterable), east side, door facing north onto a little plaza.
  b.push(...hollow(-38, 62, 16, 11, 3.4, C.wallPink, C.roofTeal, -1, C.floorTile));
  b.push(...sign(-38, 54.5, 7, C.pink));
  for (let i = 0; i < 3; i++) {
    b.push(onFloor(-43.5 + i * 5, 0.2, 65.5, 1.6, 0.8, 1.2, C.white)); // booths
    b.push(onFloor(-43.5 + i * 5, 0.2, 64.2, 1.6, 0.5, 0.5, C.red), onFloor(-43.5 + i * 5, 0.2, 66.8, 1.6, 0.5, 0.5, C.red));
  }
  b.push(onFloor(-38, 0.2, 59.6, 10, 1.0, 0.8, C.teal)); // counter
  for (let i = 0; i < 5; i++) b.push(onFloor(-42 + i * 2, 0.2, 60.8, 0.45, 0.6, 0.45, C.red, { shape: 'cyl' }));
  b.push(onFloor(-31.5, 0.2, 66.5, 0.9, 1.7, 0.7, C.violet, { glow: true })); // jukebox
  places.push({ name: 'Diner', x: -38, z: 50 });
  hangouts.push({ x: -38, z: 50, alien: false }, { x: -38, z: 63, alien: true });

  // Arcade (enterable), west side.
  b.push(...hollow(-84, 62, 16, 12, 3.6, C.wallViolet, C.roof, -1, C.black));
  b.push(...sign(-84, 54, 7, C.lime));
  const cabinetColors = [C.red, C.blue, C.yellow, C.pink, C.teal, C.tangerine];
  for (let i = 0; i < 6; i++) {
    const cx = -90.5 + (i % 3) * 3, cz = i < 3 ? 67.2 : 62;
    b.push(onFloor(cx, 0.2, cz, 0.9, 1.8, 0.8, cabinetColors[i]!));
    b.push(onFloor(cx, 1.3, cz - 0.42, 0.7, 0.5, 0.03, C.portal, { glow: true, ghost: true }));
  }
  b.push(onFloor(-79, 0.2, 65, 2.4, 0.9, 1.4, C.grassDark)); // pool table
  places.push({ name: 'Arcade', x: -84, z: 50 });
  hangouts.push({ x: -84, z: 50, alien: true });

  // Pawn shop and a row of closed shops further down.
  b.push(...hollow(-38, 92, 14, 10, 3.2, C.wallBrick, C.roofRed, -1, C.floorWood));
  b.push(...sign(-38, 85.5, 6, C.yellow));
  b.push(onFloor(-38, 0.2, 95, 9, 1.0, 0.7, C.woodDark));
  for (let i = 0; i < 4; i++) b.push(onFloor(-43 + i * 3.3, 0.2, 89, 1.1, 1.3 + (i % 2) * 0.5, 1.1, [C.metal, C.wood, C.blue, C.pink][i]!, { breakable: i % 2 === 1 }));
  for (let i = 0; i < 4; i++) {
    b.push(...shell(-84, 92 + i * 22, 14, 12, 4 + (i % 3) * 2.5, WALLS[(i + 1) % 5]!, ROOFS[i % 3]!, -1));
    if (i > 0) b.push(...shell(-38, 92 + i * 22, 14, 12, 4 + ((i + 1) % 3) * 2.5, WALLS[(i + 3) % 5]!, ROOFS[(i + 2) % 3]!, -1));
    b.push(...lamp(-66.5, 40 + i * 30), ...lamp(-53.5, 55 + i * 30));
  }
  // Gas station at the far end.
  b.push(...hollow(-84, 186, 12, 8, 3.2, C.white, C.roofRed, -1));
  b.push(onFloor(-66, 4.4, 180, 16, 0.5, 10, C.red)); // canopy
  for (const px of [-72, -60]) {
    b.push(onFloor(px, 0, 176, 0.5, 4.4, 0.5, C.metal, { shape: 'cyl' }), onFloor(px, 0, 184, 0.5, 4.4, 0.5, C.metal, { shape: 'cyl' }));
    b.push(onFloor(px, 0, 180, 0.9, 1.6, 0.6, C.yellow));
  }
  places.push({ name: 'Gas station', x: -66, z: 168 });
  hangouts.push({ x: -66, z: 168, alien: false }, { x: -60, z: 110, alien: false });

  // --- School ------------------------------------------------------------
  b.push(...hollow(40, 150, 34, 16, 4.2, C.wallCream, C.roofRed, -1, C.floorWood));
  b.push(onFloor(40, 4.4, 150, 5, 3, 5, C.wallCream), onFloor(40, 7.4, 150, 1.6, 1.6, 0.3, C.white, { shape: 'cyl', glow: true })); // clock tower
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) b.push(onFloor(28 + c * 3, 0.2, 148 + r * 2.4, 1.2, 0.75, 0.7, C.wood));
  b.push(onFloor(47, 0.2, 157.4, 8, 2.4, 0.2, C.grassDark)); // blackboard
  b.push(onFloor(52, 0.2, 147, 1, 2, 4, C.metal)); // lockers
  b.push(onFloor(64, 0, 138, 0.3, 3.2, 0.3, C.metal, { shape: 'cyl' }), onFloor(64, 3.0, 137.2, 1.4, 1.0, 0.15, C.white), onFloor(64, 2.8, 136.6, 0.8, 0.08, 0.8, C.tangerine, { shape: 'cyl' })); // hoop
  places.push({ name: 'School', x: 40, z: 134 });
  hangouts.push({ x: 40, z: 134, alien: false }, { x: 62, z: 134, alien: false });

  // --- Junkyard ----------------------------------------------------------
  const jx = 150, jz = 160;
  b.push(...wall('x', jz - 30, jx - 35, jx + 35, 0, 2.6, 0.3, C.metalDark, [{ from: jx - 4, to: jx + 4, top: 2.6 }]));
  b.push(...wall('x', jz + 30, jx - 35, jx + 35, 0, 2.6, 0.3, C.metalDark));
  b.push(...wall('z', jx - 35, jz - 30, jz + 30, 0, 2.6, 0.3, C.metalDark));
  b.push(...wall('z', jx + 35, jz - 30, jz + 30, 0, 2.6, 0.3, C.metalDark));
  const scrap = [C.metal, C.metalDark, C.wallBrick, C.roofTeal, C.yellow, C.wood];
  for (let i = 0; i < 46; i++) {
    const sx = jx + rng.range(-31, 31), sz = jz + rng.range(-24, 27);
    if (Math.abs(sx - jx) < 5 && sz < jz - 10) continue;
    const w = rng.range(1.2, 4), h = rng.range(0.6, 2.2), d = rng.range(1.2, 4);
    b.push(onFloor(sx, 0, sz, w, h, d, rng.pick(scrap), { breakable: h < 1.2 }));
    if (rng.next() < 0.5) b.push(onFloor(sx + rng.range(-0.4, 0.4), h, sz, w * 0.7, rng.range(0.6, 1.8), d * 0.7, rng.pick(scrap)));
  }
  b.push(onFloor(jx + 24, 0, jz - 20, 2, 9, 2, C.yellow), onFloor(jx + 18, 8.5, jz - 20, 14, 0.8, 0.8, C.yellow), onFloor(jx + 12, 5, jz - 20, 0.15, 3.5, 0.15, C.black, { ghost: true }), onFloor(jx + 12, 4.2, jz - 20, 1.6, 0.6, 1.6, C.metalDark, { shape: 'cyl', ghost: true })); // crane with magnet
  places.push({ name: 'Junkyard', x: jx, z: jz - 36 });
  hangouts.push({ x: jx, z: jz - 36, alien: true });

  // --- Lake and pier -----------------------------------------------------
  b.push(box(LAKE.x, -0.45, LAKE.z, LAKE.r * 1.86, 0.1, LAKE.r * 1.86, C.water, { shape: 'cyl', ghost: true }));
  for (let i = 0; i < 9; i++) {
    b.push(onFloor(LAKE.x + 44 - i * 3, -0.05, LAKE.z, 3, 0.25, 3.4, C.wood));
    if (i % 2 === 0) for (const s of [-1.6, 1.6]) b.push(onFloor(LAKE.x + 44 - i * 3, -1.8, LAKE.z + s, 0.3, 2.6, 0.3, C.woodDark, { shape: 'cyl' }));
  }
  b.push(onFloor(LAKE.x + 14, -0.6, LAKE.z + 7, 2, 0.7, 4.4, C.red), onFloor(LAKE.x + 14, 0.1, LAKE.z + 7, 1.4, 0.3, 2, C.white, { ghost: true })); // rowing boat
  b.push(...hollow(LAKE.x + 58, LAKE.z + 16, 9, 8, 3, C.wood, C.roofTeal, -1, C.floorWood)); // boathouse
  for (let i = 0; i < 26; i++) {
    const a = rng.range(0, Math.PI * 2), r = LAKE.r + rng.range(4, 26);
    const tx = LAKE.x + Math.cos(a) * r, tz = LAKE.z + Math.sin(a) * r;
    if (Math.abs(tz - LAKE.z) < 6 && tx > LAKE.x) continue;
    if (Math.abs(tz + 85) < 8 || Math.abs(tx + 100) < 8) continue;
    b.push(...(i % 3 ? pine(tx, tz, rng.range(0.9, 1.4)) : tree(tx, tz, rng.range(0.9, 1.3), C.leafAlt)));
  }
  places.push({ name: 'Lake pier', x: LAKE.x + 52, z: LAKE.z });
  hangouts.push({ x: LAKE.x + 54, z: LAKE.z + 4, alien: false });

  // --- Forest and crash site --------------------------------------------
  const fx = -160, fz = 130;
  for (let i = 0; i < 150; i++) {
    const tx = fx + rng.range(-75, 70), tz = fz + rng.range(-85, 100);
    if (Math.hypot(tx - fx, tz - fz) < 16) continue; // the clearing
    if (tx > -78) continue;
    b.push(...(i % 4 ? pine(tx, tz, rng.range(0.9, 1.7)) : tree(tx, tz, rng.range(1, 1.5))));
  }
  // The crash: a cracked pod half buried in a scorched ring, still glowing.
  b.push(box(fx, 0.03, fz, 26, 0.06, 26, C.woodDark, { shape: 'cyl', ghost: true }));
  b.push(onFloor(fx, -1.2, fz, 7, 5, 7, C.metal, { shape: 'sphere' }));
  b.push(onFloor(fx + 1.2, 2.6, fz + 1, 2.4, 1.8, 2.4, C.pink, { shape: 'sphere', glow: true }));
  b.push(onFloor(fx - 5, 0, fz + 3, 2.6, 0.5, 1.2, C.metalDark), onFloor(fx + 4.5, 0, fz - 4.5, 1.4, 1.9, 0.4, C.metalDark), onFloor(fx - 3, 0, fz - 6, 0.9, 0.9, 0.9, C.lime, { shape: 'sphere', glow: true }));
  places.push({ name: 'Crash site', x: fx + 10, z: fz - 10 });
  hangouts.push({ x: fx + 9, z: fz - 9, alien: true }, { x: fx - 8, z: fz + 8, alien: true });

  // --- Observatory on the hill ------------------------------------------
  const oy = groundHeight(HILL.x, HILL.z);
  b.push(...hollow(HILL.x, HILL.z, 14, 14, 4.5, C.white, C.metal, 1, C.floorTile));
  b.push(onFloor(HILL.x, oy + 5.2, HILL.z, 12, 8, 12, C.teal, { shape: 'sphere' })); // dome
  b.push(onFloor(HILL.x + 3, oy + 9, HILL.z + 3, 1.6, 6, 1.6, C.metalDark, { shape: 'cyl' })); // telescope barrel
  b.push(onFloor(HILL.x, oy + 0.2, HILL.z - 3, 3, 1.1, 3, C.metalDark, { shape: 'cyl' }), onFloor(HILL.x, oy + 1.3, HILL.z - 3, 1.2, 1.2, 1.2, C.violet, { shape: 'sphere', glow: true })); // star projector
  b.push(onFloor(HILL.x - 5, oy + 0.2, HILL.z + 4, 2.4, 1, 1, C.metal), onFloor(HILL.x - 5, oy + 1.2, HILL.z + 4.2, 1.6, 0.9, 0.1, C.portal, { glow: true }));
  // The old radio dish the town is named for, toppled on the slope.
  const dx = 118, dz = -112, dy = groundHeight(dx, dz);
  b.push(onFloor(dx, dy - 1, dz, 13, 3.4, 13, C.metal, { shape: 'cyl' }), onFloor(dx, dy + 2.2, dz, 9, 1.2, 9, C.white, { shape: 'cyl' }), onFloor(dx, dy + 3.2, dz, 0.5, 5, 0.5, C.red, { shape: 'cyl' }), onFloor(dx, dy + 8.2, dz, 1, 1, 1, C.red, { shape: 'sphere', glow: true }));
  places.push({ name: 'Observatory', x: HILL.x, z: HILL.z + 12, y: oy });
  hangouts.push({ x: HILL.x, z: HILL.z + 13, alien: false });

  // --- Scattered greenery so no stretch of grass is empty ---------------
  for (let i = 0; i < 90; i++) {
    const tx = rng.range(-240, 240), tz = rng.range(-240, 240);
    if (blockedForTree(tx, tz)) continue;
    b.push(...(i % 2 ? tree(tx, tz, rng.range(0.9, 1.5), i % 3 ? C.leaf : C.leafAlt) : pine(tx, tz, rng.range(0.9, 1.5))));
  }
  for (let i = 0; i < 40; i++) {
    const tx = rng.range(-230, 230), tz = rng.range(-230, 230);
    if (blockedForTree(tx, tz)) continue;
    b.push(onFloor(tx, groundHeight(tx, tz) - 0.2, tz, rng.range(1, 2.4), rng.range(0.6, 1.4), rng.range(1, 2.4), C.concrete, { shape: 'sphere' })); // boulders
  }

  // A stash only a shrunken visitor can crawl into: a low vault behind the pawn shop.
  b.push(onFloor(-38, 0.7, 104, 5, 1.6, 4, C.metalDark), ...wall('x', 106, -40.5, -35.5, 0, 0.7, 0.2, C.metalDark), ...wall('z', -40.5, 102, 106, 0, 0.7, 0.2, C.metalDark), ...wall('z', -35.5, 102, 106, 0, 0.7, 0.2, C.metalDark));
  b.push(onFloor(-38, 2.3, 104, 3, 0.6, 0.2, C.blue, { glow: true }));
  b.push(...buildDimensions());
  return { blocks: b, ground: groundHeight, extent: TOWN_EXTENT, places, hangouts };
}

/** Keeps random greenery off roads, plots and landmarks. */
function blockedForTree(x: number, z: number): boolean {
  const nearRoad = Math.abs(z - 20) < 24 || Math.abs(x + 60) < 40 && z > 20 || Math.abs(x - 90) < 9 && z < 20 || Math.abs(z + 85) < 9 && x > -105 && x < 90 || Math.abs(x + 100) < 9 && z < 20 || Math.abs(z - 120) < 9 && x > -60;
  const nearPlace = Math.hypot(x, z) < 30 || Math.hypot(x - 40, z - 150) < 34 || Math.hypot(x - 150, z - 160) < 52 || Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4 || Math.hypot(x - HILL.x, z - HILL.z) < 30 || Math.hypot(x - 118, z + 112) < 12 || (z + 150 > -8 && z + 150 < 8 && x > 90 && x < 150);
  return nearRoad || nearPlace;
}
