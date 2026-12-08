/**
 * Where the bunker's ten floors are, and nothing else: plain data and two lookups, with no imports, so the ground
 * function (terrain.ts) can ask it without pulling the building kit in. The full contract is at the top of ../bunker.ts.
 *
 * The world's ground is a height function and its block index is flat, so floors cannot be stacked under the house.
 * Each floor is its own sealed hall far outside the town (like the pocket worlds in dimensions.ts) and the lift does
 * the travelling.
 */

/** Inner size of every hall, metres: W along x, D along z (from the lift wall to the far wall), default clear height. */
export const HALL = { W: 70, D: 50, H: 10 } as const;
/** Thickness of the outer walls, the floor slab and the ceiling slab. */
export const WALL = 1;
/** How far the lift shaft reaches behind the lift wall (local z from -SHAFT to 0 is wall and cabin). */
export const SHAFT = 4;
/** The patch in front of every lift door that floor builders keep clear (local coordinates). */
export const LOBBY = { x0: -6, x1: 6, z0: 0, z1: 8 } as const;
/** Where the cabin's floor centre is, in a floor's local coordinates; it faces +z (yaw 0). */
export const CABIN = { x: 0, z: -2.4, w: 3.4, d: 2.8, h: 3 } as const;

/** What the scene is lit with on a floor: there is no sky down here. Read by game.ts every frame for whoever stands there. */
export interface FloorLight {
  /** Scene background and fog colour: the dark beyond the lamps. */
  sky: number;
  /** Colour and strength of the fill light (the hemisphere light). */
  ambient: number; ambientK: number;
  /** What bounces back off the floor (the hemisphere light's ground colour). */
  bounce: number;
  /** Colour and strength of the key light (the scene's one directional light). */
  key: number; keyK: number;
}

export interface BunkerFloor {
  /** 1..10: B1 is the first floor under the garage. */
  id: number;
  /** "B1".."B10": what the lift and the signs call it. */
  label: string;
  name: string;
  /** One line for the lift's floor picker. */
  blurb: string;
  /** The floor's accent colour: its light strips, its sign, its wedge on the picker. */
  color: number;
  /** Name of a drawing in ui/icons.ts. */
  icon: string;
  /** World position of the floor's local origin: the middle of the lift doorway, on the hall side of the lift wall. */
  x: number; z: number;
  /** Height of the finished floor. */
  y: number;
  /** Clear height of the hall as built (a floor file may ask its shell for 9 to 12 m). */
  h: number;
  /** Music played here: a Mood from audio/sound.ts. */
  mood: string;
  light: FloorLight;
}

const light = (ambient: number, sky = 0x0d0e14, ambientK = 1.05, keyK = 0.55): FloorLight => ({ sky, ambient, ambientK, bounce: 0x4a4650, key: 0xfff0dc, keyK });

/** Default names, blurbs, colours and light. A floor file may rename its floor or relight it through its FloorContent. */
// (The music is one of the seven moods audio/sound.ts knows: no two neighbouring floors share one.)
const DEFS: readonly [name: string, blurb: string, color: number, icon: string, light: FloorLight, mood: string][] = [
  ['The Lab', 'Benches, coils and things in jars', 0x5fe0c8, 'lab', light(0xcfe6e2), 'lab'],
  ['The Gym', 'Iron, mats and a ring', 0xff8a3d, 'gym', light(0xe8dccb), 'town'],
  ['The Greenhouse', 'A jungle under grow lamps', 0x8fe05c, 'plant', light(0xd8e8c4, 0x0e140f), 'candy'],
  ['The Menagerie', 'Pens for things that should not be pets', 0xf2c84b, 'paw', light(0xe6dcc0), 'flight'],
  ['The Still', 'Copper, steam and barrels', 0xd9803a, 'brew', light(0xe8cfae, 0x140f0c), 'mall'],
  ['Cold Sleep', 'Rows of frosted pods. Hush', 0x7fc8ff, 'frost', light(0xbcd3ea, 0x0a0f18, 0.9, 0.4), 'moon'],
  ['The Sushi Counter', 'One chef, tatami, paper lamps', 0xff6f7d, 'sushi', light(0xf0dcc0, 0x140e0c), 'castle'],
  ['The Rec Deck', 'Cabinets, a lane and a snack bar', 0xb48cff, 'arcade', light(0xcfc4ea, 0x0e0b16, 0.95, 0.45), 'mall'],
  ['The Vault', 'What is kept, and what guards it', 0xe5c05a, 'vault', light(0xdcd3bc), 'castle'],
  ['The Core', 'It hums. Do not touch it', 0xff5a4a, 'core', light(0xe2c2bc, 0x140a0a, 0.9, 0.45), 'moon'],
];

/** Floors stand on a grid of five by two, this far apart: further than anything on a floor is ever drawn from. */
const X0 = 1000, Z0 = -1500, PITCH = 300, COLS = 5;

export const BUNKER: { readonly floors: readonly BunkerFloor[] } = {
  floors: DEFS.map(([name, blurb, color, icon, lt, mood], i): BunkerFloor => ({
    id: i + 1, label: `B${i + 1}`, name, blurb, color, icon,
    x: X0 + (i % COLS) * PITCH, z: Z0 - Math.floor(i / COLS) * PITCH, y: 0, h: HALL.H, mood, light: { ...lt },
  })),
};

/** The whole footprint of a floor in world coordinates, outer walls and lift shaft included. */
export function floorRect(f: BunkerFloor): { minX: number; maxX: number; minZ: number; maxZ: number } {
  return { minX: f.x - HALL.W / 2 - WALL, maxX: f.x + HALL.W / 2 + WALL, minZ: f.z - WALL - SHAFT, maxZ: f.z + HALL.D + WALL };
}

/** The bunker floor whose footprint (hall, walls and lift shaft) holds (x, z), or null. Cheap: asked for with every ground lookup out there. */
export function bunkerAt(x: number, z: number): BunkerFloor | null {
  if (x < X0 - HALL.W) return null;
  const col = Math.round((x - X0) / PITCH), row = Math.round((Z0 + HALL.D / 2 - z) / PITCH);
  if (col < 0 || col >= COLS || row < 0) return null;
  const f = BUNKER.floors[row * COLS + col];
  if (!f) return null;
  return Math.abs(x - f.x) <= HALL.W / 2 + WALL && z >= f.z - WALL - SHAFT && z <= f.z + HALL.D + WALL ? f : null;
}

/** Height of the ground on a bunker floor, or the same deep void as between the pocket worlds anywhere else. */
export function bunkerGround(x: number, z: number): number {
  return bunkerAt(x, z)?.y ?? -400;
}

/** A point given in a floor's local coordinates (origin at the lift door, +z into the hall), in the world. */
export function toWorld(f: BunkerFloor, lx: number, lz: number): { x: number; z: number } {
  return { x: f.x + lx, z: f.z + lz };
}
