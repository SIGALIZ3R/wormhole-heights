/**
 * THE BUNKER: ten floors under the heroes' garage, reached by the lift in the garage's back wall.
 *
 * HOW IT IS BUILT
 * The world's ground is a height function and its block index is flat (x, z), so floors cannot be stacked under the
 * house. Each floor is a sealed hall of its own far outside the town, placed the way the pocket worlds are
 * (bunker/layout.ts: a grid of five by two, 300 m apart, starting at x 1000, z -1500), and the lift does the travelling.
 * A hero on a floor is `dim === floor.name` in game.ts, exactly as in a pocket world.
 *
 * THE CONTRACT FOR A FLOOR FILE (bunker/f01.ts .. f10.ts, one builder each, nobody else's files touched)
 *   export function floor07(kit: FloorKit): FloorContent
 * - Coordinates are LOCAL. The origin is the middle of the lift doorway, on the hall side of the lift wall.
 *   +z runs into the hall, +x is to the right of somebody walking out of the lift, y is height above the floor.
 *   The hall is x -35..35, z 0..50 (HALL.W by HALL.D), 10 m high unless you ask the shell for 9..12.
 *   The lift cabin is behind the wall at z -3.8..-1; the doorway is x -1.5..1.5.
 * - Keep LOBBY (x -6..6, z 0..8) clear of anything solid: that is where people step out. The shell paints it.
 * - Start with `const b = kit.shell(options)`: slab, walls, ceiling, girders, strip lights, columns, wall panelling,
 *   services, and the whole lift (doorway, cabin, sign with the floor's number). Options: height, columns ('grid',
 *   'none' or your own [x, z] list), lamps, services, wall and floor colours. Then push your own blocks onto b.
 * - bunker/kit.ts has the prefabs, all local and all returning Block[]: place() (turn and move a prefab built round the
 *   origin; use it instead of the town kit's at()), digits(), pipe(), riser(), cableTray(), ceilingLamp(),
 *   lightStrip(), railing(), catwalk(), stairs(), hazard(), partition(), column(), crate(), crates(), barrel(),
 *   lockers(), rack(), panel(), tank(), console(), cabin(), and the colours BK. P, G and LIT are the usual box-by-its-
 *   base and the ghost / glowing-ghost extras. The town kit's prefabs that are built round the origin (car(), bench(),
 *   shelter(), drum()) work too, stood with place().
 * - Return { blocks, spawns?, pickups?, rides?, name?, blurb?, icon?, mood?, light? }.
 *   spawns: creatures ({ kind, x, z, y?, color?, variant?, pose?, yaw? }): with a pose they are posted exactly there
 *   (a chef, somebody sitting: y is the seat top), without one they wander as their kind does.
 *   pickups and rides likewise. name / blurb / icon / mood / light override the defaults in bunker/layout.ts.
 * - Draw flags are set for you when the floor is stood in the world: a block with neither flag becomes `inside` if it
 *   is at most 1 m in every direction (drawn within 48 m) and `detail` otherwise (drawn within 105 m), so nothing on a
 *   floor is ever drawn from another floor or from town. Set `detail: true` yourself on small things that must read
 *   from across the hall (lamps, signs), `inside: true` on big things that need not.
 * - The usual rule holds: what looks solid where a hero can walk must collide (no `ghost` on it).
 * - Light: there is no sky. game.ts lights whoever stands on a floor from floor.light (background, fill, key); glowing
 *   blocks are how lamps read. Override it with `light: { ambient, ambientK, key, keyK, sky, bounce }`.
 *
 * LOOKING AT ONE FLOOR QUICKLY
 *   node scripts/shot.mjs "show=blocks&set=world/bunker:previewFloor&args=7&cut=9.5&ground=0" /private/tmp/wh2/<label>/f07.png
 *     (cut lifts the ceiling off; add cam=x,y,z and look=x,y,z in WORLD coordinates: floor.x + local x, floor.z + local z)
 *   node scripts/shot.mjs --game "" /private/tmp/wh2/<label>/f07-game.png --eval "__wh.goFloor(7)"
 *     (the real game, standing in that floor's lift; __wh.floors lists every floor with its lift spot and origin,
 *      __wh.warp(0, x, y, z) and __wh.look(yaw, pitch) move the hero and the camera from there)
 */
import type { Block } from './blocks';
import { C } from './palette';
import { HOUSE_FLOOR, HOUSE_LIFT } from './house';
import { floor01 } from './bunker/f01';
import { floor02 } from './bunker/f02';
import { floor03 } from './bunker/f03';
import { floor04 } from './bunker/f04';
import { floor05 } from './bunker/f05';
import { floor06 } from './bunker/f06';
import { floor07 } from './bunker/f07';
import { floor08 } from './bunker/f08';
import { floor09 } from './bunker/f09';
import { floor10 } from './bunker/f10';
import { cabin, makeKit, place, type FloorContent, type FloorKit, type FloorPickup, type FloorRide, type FloorSpawn } from './bunker/kit';
import { BUNKER, CABIN, type BunkerFloor } from './bunker/layout';
import type { LiftStop } from './bunker/lift';
import type { Q } from './kit';

export { BUNKER, HALL, LOBBY, CABIN, bunkerAt, bunkerGround, floorRect, toWorld, type BunkerFloor, type FloorLight } from './bunker/layout';
export { liftAt, liftExit, openLift, steerLift, stepRide, rideView, RIDE, type LiftState, type LiftStop, type LiftInput } from './bunker/lift';
export type { FloorContent, FloorKit, FloorSpawn, FloorPickup, FloorRide } from './bunker/kit';

const FLOORS: readonly ((kit: FloorKit) => FloorContent)[] = [floor01, floor02, floor03, floor04, floor05, floor06, floor07, floor08, floor09, floor10];

/** How the garage end of the lift shows on the floor picker. */
const GARAGE = { name: 'Garage', blurb: 'Back up to the house', color: C.teal, icon: 'home' } as const;

/**
 * How much more light every floor gets than its file asks for. The floor files were lit by eye one at a time and came
 * out near-black in play (floors and ceilings under 15 % of full brightness, against 45 to 55 % in town by day): the
 * fill and the key are raised here, in one place, so the halls read as lit rooms with dark corners.
 */
const LIFT = { ambient: 2.1, key: 1.6, bounce: 0.4 } as const;
/** The darkest a hall's big surfaces (slab, ceiling, walls, decks) are built: below this they are lifted towards it, hue kept. */
const DARKEST = 0.42;

/** A big dark surface a touch lighter, so the lamps have something to show on. Accents and small props keep their colour. */
function lighten(b: Block): void {
  if (b.glow) return;
  const [, mid, big] = [b.w, b.h, b.d].sort((p, q) => p - q) as [number, number, number];
  if (big < 4 || mid < 1) return;
  const r = (b.color >> 16) & 255, g = (b.color >> 8) & 255, bl = b.color & 255, lum = (0.3 * r + 0.59 * g + 0.11 * bl) / 255;
  if (lum >= DARKEST) return;
  // Three quarters of the way to the floor value: the darkest surfaces stay the darkest, only less so.
  const k = 1 + (DARKEST / Math.max(lum, 0.04) - 1) * 0.8, up = (v: number): number => Math.min(255, Math.round(v * k + (lum < 0.04 ? 30 : 0)));
  b.color = (up(r) << 16) | (up(g) << 8) | up(bl);
}

/** What each floor's file made, kept: the files are run once however many callers ask (the world, the creatures, the viewer). */
const authored = new Map<number, { content: FloorContent; stood: Block[] | null }>();

/** Runs one floor's file (once) and takes over whatever it renames or relights. */
function author(f: BunkerFloor): FloorContent {
  const had = authored.get(f.id);
  if (had) return had.content;
  const c = FLOORS[f.id - 1]!(makeKit(f));
  if (c.name) f.name = c.name;
  if (c.blurb) f.blurb = c.blurb;
  if (c.icon) f.icon = c.icon;
  if (c.mood) f.mood = c.mood;
  f.light = { ...f.light, ...c.light };
  f.light.ambientK *= LIFT.ambient; f.light.keyK *= LIFT.key;
  // What comes back off the floor is what lights ceilings and the undersides of things: a good part of the fill itself.
  const mix = (a: number, b: number, sh: number): number => Math.round(((a >> sh) & 255) + ((((b >> sh) & 255) - ((a >> sh) & 255)) * LIFT.bounce));
  f.light.bounce = (mix(f.light.bounce, f.light.ambient, 16) << 16) | (mix(f.light.bounce, f.light.ambient, 8) << 8) | mix(f.light.bounce, f.light.ambient, 0);
  authored.set(f.id, { content: c, stood: null });
  return c;
}

/** A floor's blocks in the world, with the flags that decide how far off they are drawn. Moved there once and kept. */
function stand(f: BunkerFloor): Block[] {
  const blocks = author(f).blocks, slot = authored.get(f.id)!;
  if (slot.stood) return slot.stood;
  for (const b of blocks) {
    b.x += f.x; b.z += f.z; b.y += f.y;
    if (!b.inside && !b.detail) { if (Math.max(b.w, b.h, b.d) <= 1) b.inside = true; else b.detail = true; }
    lighten(b);
  }
  return (slot.stood = blocks);
}

/** The cabin that stands in the garage, in world coordinates. */
function garageCabin(): Block[] {
  const q = ((Math.round(HOUSE_LIFT.yaw / (Math.PI / 2)) % 4) + 4) % 4 as Q;
  const blocks = place(cabin({ w: HOUSE_LIFT.w, d: HOUSE_LIFT.d, h: HOUSE_LIFT.h, color: GARAGE.color, level: 0, levels: 11, front: true }), HOUSE_LIFT.x, HOUSE_LIFT.z, q, HOUSE_FLOOR);
  for (const b of blocks) b.inside = true;
  return blocks;
}

/** Every block of the bunker: the ten floors in their far-off halls, and the lift cabin in the garage. */
export function buildBunker(): Block[] {
  const out = garageCabin();
  for (const f of BUNKER.floors) for (const b of stand(f)) out.push(b);
  return out;
}

/** One floor on its own, in world coordinates, for the block viewer (set=world/bunker:previewFloor&args=<id>) and the tests. */
export function previewFloor(id = 1): Block[] {
  const f = BUNKER.floors[Math.min(BUNKER.floors.length, Math.max(1, Math.round(id))) - 1]!;
  return stand(f);
}

/** A creature, pickup or ride of a floor, in world coordinates (y is the height to stand at), with the floor it belongs to. */
export type Stood<T> = Omit<T, 'y'> & { floor: number; y: number };

/** What lives on the floors: every floor file's spawns, pickups and rides, in world coordinates. */
export function bunkerContent(): { spawns: Stood<FloorSpawn>[]; pickups: (Omit<FloorPickup, 'y'> & { floor: number; y?: number })[]; rides: Stood<FloorRide>[] } {
  const spawns: Stood<FloorSpawn>[] = [], pickups: (Omit<FloorPickup, 'y'> & { floor: number; y?: number })[] = [], rides: Stood<FloorRide>[] = [];
  for (const f of BUNKER.floors) {
    const c = author(f);
    for (const s of c.spawns ?? []) spawns.push({ ...s, floor: f.id, x: f.x + s.x, z: f.z + s.z, y: f.y + (s.y ?? 0) });
    for (const p of c.pickups ?? []) pickups.push({ ...p, floor: f.id, x: f.x + p.x, z: f.z + p.z, y: p.y === undefined ? undefined : f.y + p.y });
    for (const r of c.rides ?? []) rides.push({ ...r, floor: f.id, x: f.x + r.x, z: f.z + r.z, y: f.y });
  }
  return { spawns, pickups, rides };
}

/** Everywhere the lift stops: the garage first (level 0), then B1..B10. A stop's level is its place in this list and on the picker. */
export function liftStops(): LiftStop[] {
  return [
    { level: 0, label: 'G', ...GARAGE, x: HOUSE_LIFT.x, y: HOUSE_FLOOR, z: HOUSE_LIFT.z, yaw: HOUSE_LIFT.yaw, half: HOUSE_LIFT.w / 2 - 0.1, back: HOUSE_LIFT.d / 2, front: HOUSE_LIFT.d / 2 + 0.5 },
    ...BUNKER.floors.map((f): LiftStop => ({ level: f.id, label: f.label, name: f.name, blurb: f.blurb, color: f.color, icon: f.icon, x: f.x + CABIN.x, y: f.y, z: f.z + CABIN.z, yaw: 0, half: CABIN.w / 2 - 0.1, back: CABIN.d / 2, front: CABIN.d / 2 + 1.6 })),
  ];
}

/**
 * The house's blocks without whatever stands in the lift shaft: anything that lies wholly inside the garage cabin's
 * footprint (the cabin is built by buildBunker). The house should leave that patch free; this makes sure of it.
 */
export function clearLiftShaft(house: Block[]): Block[] {
  const sideways = Math.round(HOUSE_LIFT.yaw / (Math.PI / 2)) & 1;
  const hw = (sideways ? HOUSE_LIFT.d : HOUSE_LIFT.w) / 2 + 0.03, hd = (sideways ? HOUSE_LIFT.w : HOUSE_LIFT.d) / 2 + 0.03, top = HOUSE_FLOOR + HOUSE_LIFT.h + 0.2;
  return house.filter((b) => !(Math.abs(b.x - HOUSE_LIFT.x) + b.w / 2 <= hw && Math.abs(b.z - HOUSE_LIFT.z) + b.d / 2 <= hd && b.y - b.h / 2 >= HOUSE_FLOOR - 0.01 && b.y + b.h / 2 <= top));
}
