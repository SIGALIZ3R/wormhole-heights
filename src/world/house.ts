import { box, onFloor, wall, type Block } from './blocks';
import { C } from './palette';

/** Top of the house floor slab. */
export const HOUSE_FLOOR = 0.25;
/** Where the game starts: in the garage lab, facing the open door. */
export const SPAWN = { x: 13, y: HOUSE_FLOOR, z: 1 };

/**
 * Doc Hank's house: a bungalow (x -8..8, z -6..6) with an attached garage lab (x 8..18, z -6..5).
 * The street is on the +z side.
 */
export function buildHouse(): Block[] {
  const b: Block[] = [];
  const f = HOUSE_FLOOR;
  const H = 3.1; // room height
  const T = 0.25; // wall thickness
  const door = (from: number): { from: number; to: number; top: number } => ({ from, to: from + 1.3, top: 2.3 });
  const win = (from: number, width = 1.8): { from: number; to: number; top: number; bottom: number } => ({ from, to: from + width, top: 2.3, bottom: 1.0 });

  // Slabs and floors
  b.push(box(0, f / 2, 0, 16.4, f, 12.4, C.concrete));
  b.push(box(13, f / 2, -0.5, 10.4, f, 11.4, C.concrete));
  b.push(box(-3.5, f + 0.01, 2.5, 9, 0.02, 7, C.floorWood, { ghost: true })); // living room boards
  b.push(box(4.5, f + 0.01, 2.5, 7, 0.02, 7, C.floorTile, { ghost: true })); // kitchen tiles
  b.push(box(0, f + 0.01, -3.5, 16, 0.02, 5, C.wallCream, { ghost: true })); // bedroom carpet
  // Ceilings + stepped roof
  b.push(box(0, f + H + 0.15, 0, 16.6, 0.3, 12.6, C.white));
  b.push(box(0, f + H + 0.75, 0, 17.4, 0.9, 13.4, C.roof));
  b.push(box(0, f + H + 1.5, 0, 13, 0.6, 9, C.roof));
  b.push(box(0, f + H + 2.0, 0, 8, 0.4, 5, C.roof));
  b.push(box(-5, f + H + 2.4, -2, 1, 2.2, 1, C.wallBrick)); // chimney
  b.push(box(13, f + H + 0.15, -0.5, 10.6, 0.3, 11.6, C.metal));
  b.push(box(13, f + H + 0.6, -0.5, 11, 0.6, 12, C.roofTeal));
  b.push(onFloor(15.5, f + H + 0.9, -3, 1.2, 1.6, 1.2, C.metalDark, { shape: 'cyl' })); // lab vent
  b.push(onFloor(11, f + H + 0.9, -4, 0.3, 3.5, 0.3, C.metal, { shape: 'cyl' })); // antenna
  b.push(box(11, f + H + 4.6, -4, 0.7, 0.7, 0.7, C.lime, { shape: 'sphere', glow: true, ghost: true }));

  // Outer walls of the bungalow
  b.push(...wall('x', 6, -8, 8, f, H, T, C.wallTeal, [win(-6.5, 2.4), door(-1.5), win(3, 2.4)])); // front
  b.push(...wall('x', -6, -8, 8, f, H, T, C.wallTeal, [win(-6, 2), win(-0.5, 1), win(4, 2)])); // back
  b.push(...wall('z', -8, -6, 6, f, H, T, C.wallTeal, [win(-4.5), win(1.5)]));
  b.push(...wall('z', 8, -6, 6, f, H, T, C.wallTeal, [door(2)])); // door into the garage lab
  // Inner walls: bedrooms along the back, living room + kitchen at the front
  b.push(...wall('x', -1, -8, 8, f, H, T, C.wallCream, [door(-5.5), door(-0.6), door(4.5)]));
  b.push(...wall('z', -2.5, -6, -1, f, H, T, C.wallCream));
  b.push(...wall('z', 2, -6, -1, f, H, T, C.wallCream));
  b.push(...wall('z', 1, -1, 6, f, H, T, C.wallCream, [{ from: 0.5, to: 3.5, top: 2.5 }])); // wide arch to the kitchen

  // Garage lab walls: open garage door facing the street
  b.push(...wall('x', 5, 8, 18, f, H, T, C.wallViolet, [{ from: 10, to: 16, top: 2.7 }]));
  b.push(...wall('x', -6, 8, 18, f, H, T, C.wallViolet, [win(12, 2.5)]));
  b.push(...wall('z', 18, -6, 5, f, H, T, C.wallViolet, [win(-2, 2.5)]));

  // Front steps and path
  b.push(box(-0.85, 0.08, 7.2, 2.4, 0.16, 2, C.sidewalk));
  b.push(box(-0.85, 0.03, 11, 1.6, 0.06, 6, C.sidewalk, { ghost: true }));
  b.push(box(13, 0.03, 9.5, 6.4, 0.06, 9, C.concrete, { ghost: true })); // driveway

  // Living room (x -8..1, z -1..6)
  b.push(onFloor(-4.5, f, 0.2, 3.4, 0.5, 1.1, C.tangerine)); // sofa seat
  b.push(onFloor(-4.5, f + 0.5, -0.25, 3.4, 0.6, 0.3, C.tangerine)); // sofa back
  b.push(onFloor(-6.35, f, 0.2, 0.3, 0.8, 1.1, C.tangerine));
  b.push(onFloor(-2.65, f, 0.2, 0.3, 0.8, 1.1, C.tangerine));
  b.push(onFloor(-4.5, f, 2.2, 1.6, 0.4, 0.8, C.woodDark)); // coffee table
  b.push(onFloor(-4.5, f, 5.3, 2.6, 0.6, 0.6, C.woodDark)); // TV bench
  b.push(onFloor(-4.5, f + 0.7, 5.45, 2.2, 1.25, 0.12, C.black)); // TV
  b.push(onFloor(-4.5, f + 0.8, 5.38, 2.0, 1.05, 0.02, C.teal, { glow: true, ghost: true })); // screen
  b.push(onFloor(-7.4, f, 5.2, 0.7, 2.2, 0.9, C.wood)); // bookshelf
  b.push(onFloor(-7.3, f, -0.4, 0.5, 0.5, 0.5, C.wallBrick, { shape: 'cyl' })); // plant pot
  b.push(onFloor(-7.3, f + 0.5, -0.4, 0.9, 1.1, 0.9, C.leaf, { shape: 'sphere', ghost: true }));
  b.push(onFloor(0.2, f, 5.2, 0.5, 1.6, 0.5, C.metal, { shape: 'cyl' })); // floor lamp
  b.push(onFloor(0.2, f + 1.6, 5.2, 0.8, 0.5, 0.8, C.yellow, { shape: 'cone', glow: true, ghost: true }));

  // Kitchen (x 1..8, z -1..6)
  b.push(onFloor(4.8, f, -0.45, 5.2, 0.95, 0.7, C.white)); // counter along the inner wall
  b.push(onFloor(4.8, f + 0.95, -0.45, 5.3, 0.08, 0.8, C.metalDark));
  b.push(onFloor(7.4, f, 4.9, 0.9, 2.0, 0.9, C.metal)); // fridge
  b.push(onFloor(2.4, f, -0.45, 0.8, 0.95, 0.7, C.metalDark)); // stove
  b.push(onFloor(4.6, f, 3, 1.8, 0.8, 1.1, C.wood)); // table
  b.push(onFloor(3.3, f, 3, 0.5, 0.5, 0.5, C.red)); // stools
  b.push(onFloor(5.9, f, 3, 0.5, 0.5, 0.5, C.red));
  b.push(onFloor(4.6, f, 4.1, 0.5, 0.5, 0.5, C.red));
  b.push(onFloor(4.6, f + 0.8, 3, 0.4, 0.25, 0.4, C.yellow, { shape: 'sphere', ghost: true })); // fruit bowl

  // Bedroom 1: Leo (x -8..-2.5, z -6..-1)
  b.push(onFloor(-6.6, f, -4.4, 2.2, 0.55, 2.8, C.blue)); // bed
  b.push(onFloor(-6.6, f + 0.55, -5.4, 1.6, 0.2, 0.6, C.white, { ghost: true })); // pillow
  b.push(onFloor(-3.3, f, -5.3, 1.2, 0.8, 0.8, C.wood)); // desk
  b.push(onFloor(-3.3, f + 0.8, -5.4, 0.7, 0.5, 0.1, C.black));
  b.push(onFloor(-3.3, f + 0.85, -5.34, 0.6, 0.4, 0.02, C.lime, { glow: true, ghost: true }));
  // Bathroom (x -2.5..2, z -6..-1)
  b.push(onFloor(-1.5, f, -5.2, 1.6, 0.6, 1.2, C.white)); // tub
  b.push(onFloor(1.3, f, -5.4, 0.6, 0.5, 0.7, C.white)); // toilet
  b.push(onFloor(1.3, f, -3.2, 0.7, 0.9, 0.5, C.white)); // sink
  // Bedroom 2: Hank (x 2..8, z -6..-1)
  b.push(onFloor(6.4, f, -4.4, 2.4, 0.55, 2.8, C.violet));
  b.push(onFloor(6.4, f + 0.55, -5.4, 1.8, 0.2, 0.6, C.white, { ghost: true }));
  b.push(onFloor(3, f, -5.3, 1.2, 2.1, 0.8, C.woodDark)); // wardrobe
  b.push(onFloor(3.2, f, -2, 1.4, 0.5, 0.8, C.metalDark)); // crate of spare parts

  // Garage lab (x 8..18, z -6..5)
  b.push(onFloor(13, f, -5.2, 6, 0.95, 1, C.metalDark)); // workbench
  b.push(onFloor(11.2, f + 0.95, -5.2, 0.5, 0.7, 0.5, C.lime, { shape: 'cyl', glow: true })); // bubbling flask
  b.push(onFloor(12.6, f + 0.95, -5.3, 0.9, 0.6, 0.5, C.black));
  b.push(onFloor(12.6, f + 1.0, -5.03, 0.8, 0.45, 0.02, C.portal, { glow: true, ghost: true })); // monitor
  b.push(onFloor(14.6, f + 0.95, -5.2, 0.6, 0.35, 0.6, C.tangerine, { shape: 'sphere' }));
  b.push(onFloor(17.3, f, -3.5, 0.9, 2.4, 2.4, C.metal)); // tool shelves
  b.push(onFloor(17.3, f, 1.5, 0.9, 1.2, 1.2, C.wood, { breakable: true })); // crates
  b.push(onFloor(17.3, f + 1.2, 1.5, 0.8, 0.8, 0.8, C.wood, { breakable: true }));
  b.push(onFloor(8.9, f, -4.6, 1.2, 2.2, 1.6, C.teal)); // the fabricator
  b.push(onFloor(8.9, f + 2.2, -4.6, 0.6, 0.5, 0.6, C.pink, { shape: 'sphere', glow: true }));
  b.push(onFloor(9.2, f, 3.8, 1.2, 1.5, 1.2, C.metalDark, { shape: 'cyl', tag: 'missions' })); // mission board plinth
  b.push(onFloor(9.2, f + 1.5, 3.8, 1.6, 1.0, 0.15, C.yellow, { glow: true, tag: 'missions' }));
  b.push(onFloor(13, f + H - 0.25, -1, 0.4, 0.25, 4, C.white, { glow: true, ghost: true })); // strip light

  // Garden bits
  b.push(onFloor(-10.5, 0, 9, 0.6, 2.4, 0.6, C.trunk, { shape: 'cyl' }));
  b.push(onFloor(-10.5, 2.0, 9, 3.2, 3.2, 3.2, C.leaf, { shape: 'sphere', ghost: true }));
  b.push(onFloor(3.5, 0, 7.6, 3.5, 0.7, 0.9, C.leafAlt)); // hedge
  b.push(onFloor(-5.5, 0, 7.6, 3.5, 0.7, 0.9, C.leafAlt));
  b.push(onFloor(-2.6, 0, 13.3, 0.5, 1.1, 0.5, C.red)); // mailbox
  for (let i = 0; i < 9; i++) b.push(onFloor(-9 + i * 0 - 0.6, 0, -8 + i * 2, 0.15, 1.0, 1.8, C.white, { breakable: true })); // side fence
  return b;
}
