import { ITEM_IDS, type ItemId } from './effects';

export type WeaponId = 'portal' | 'wrench' | 'laser' | 'arc' | 'scatter' | 'goo' | 'freeze' | 'shrinkray' | 'rocket';

export interface WeaponSpec {
  name: string; blurb: string;
  cooldown: number; cost: number; speed: number; damage: number; color: number; gravity: number;
  /** How far a shot flies, metres. */
  range: number;
  /** Shots per pull and their cone half-angle in radians. */
  pellets?: number; spread?: number;
  /** Radius of the explosion where it lands. */
  blast?: number;
  /** Keeps firing while the trigger is held. */
  auto?: boolean;
}

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  portal: { name: 'Wormhole Dialler', blurb: 'Two linked holes in space', cooldown: 0.45, cost: 0, speed: 60, damage: 0, color: 0xff8a3d, gravity: 0, range: 180 },
  wrench: { name: 'Big Wrench', blurb: 'Close range, never runs dry', cooldown: 0.4, cost: 0, speed: 30, damage: 34, color: 0xc9d2de, gravity: 0, range: 2.6 },
  laser: { name: 'Laser Pistol', blurb: 'Quick and accurate', cooldown: 0.22, cost: 6, speed: 75, damage: 20, color: 0xff4d5a, gravity: 0, range: 220 },
  arc: { name: 'Arc Caster', blurb: 'Hold to spray sparks', cooldown: 0.07, cost: 2.2, speed: 90, damage: 6, color: 0x9be7ff, gravity: 0, range: 45, spread: 0.035, auto: true },
  scatter: { name: 'Scrap Scattergun', blurb: 'Seven bolts, wide cone', cooldown: 0.85, cost: 16, speed: 70, damage: 11, color: 0xffb347, gravity: 0, range: 28, pellets: 7, spread: 0.12 },
  goo: { name: 'Goo Launcher', blurb: 'Glues them to the spot', cooldown: 0.7, cost: 14, speed: 30, damage: 5, color: 0xb8f24a, gravity: 14, range: 90 },
  freeze: { name: 'Freeze Ray', blurb: 'Stops them cold', cooldown: 0.8, cost: 18, speed: 55, damage: 4, color: 0xa8e6ff, gravity: 0, range: 160 },
  shrinkray: { name: 'Shrink Ray', blurb: 'Makes big problems small', cooldown: 0.9, cost: 22, speed: 55, damage: 0, color: 0x4a7dff, gravity: 0, range: 160 },
  rocket: { name: 'Tin-Can Launcher', blurb: 'Lobbed can, loud ending', cooldown: 1.3, cost: 38, speed: 34, damage: 70, color: 0xff7a2f, gravity: 9, range: 120, blast: 5.5 },
};

export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];

export interface Inventory {
  items: Record<ItemId, number>;
  item: ItemId;
  weapons: WeaponId[];
  weapon: WeaponId;
  /** Shared charge for the ray guns, 0..100; refills on its own. */
  energy: number;
  cooldown: number;
}

export function createInventory(): Inventory {
  return {
    items: { brew: 1, drops: 1, leaf: 1, bulk: 1, shrink: 1, turbo: 1 },
    item: 'brew', weapons: ['portal', 'wrench', 'laser'], weapon: 'portal', energy: 100, cooldown: 0,
  };
}

export function tickInventory(inv: Inventory, dt: number): void {
  inv.energy = Math.min(100, inv.energy + 9 * dt);
  inv.cooldown = Math.max(0, inv.cooldown - dt);
}

/** Moves the item selection to the next kind you actually carry (or just the next kind if you carry nothing). */
export function nextItem(inv: Inventory): void {
  const start = ITEM_IDS.indexOf(inv.item);
  for (let k = 1; k <= ITEM_IDS.length; k++) {
    const id = ITEM_IDS[(start + k) % ITEM_IDS.length]!;
    if (inv.items[id] > 0) { inv.item = id; return; }
  }
  inv.item = ITEM_IDS[(start + 1) % ITEM_IDS.length]!;
}

export function nextWeapon(inv: Inventory, step = 1): void {
  const n = inv.weapons.length;
  inv.weapon = inv.weapons[(inv.weapons.indexOf(inv.weapon) + step + n) % n]!;
}

/** Selects a weapon you own. False if you do not have it. */
export function selectWeapon(inv: Inventory, id: WeaponId): boolean {
  if (!inv.weapons.includes(id)) return false;
  inv.weapon = id;
  return true;
}

/** Uses up one of the selected item. False if there is none left. */
export function takeItem(inv: Inventory): ItemId | null {
  if (inv.items[inv.item] <= 0) return null;
  inv.items[inv.item]--;
  const used = inv.item;
  if (inv.items[used] === 0) nextItem(inv);
  return used;
}

/** True if the selected weapon may fire now; spends its energy and starts its cooldown. */
export function tryFire(inv: Inventory): boolean {
  const w = WEAPONS[inv.weapon];
  if (inv.cooldown > 0 || inv.energy < w.cost) return false;
  inv.energy -= w.cost;
  inv.cooldown = w.cooldown;
  return true;
}

export function grantWeapon(inv: Inventory, id: WeaponId): boolean {
  if (inv.weapons.includes(id)) return false;
  inv.weapons.push(id);
  inv.weapons.sort((a, b) => WEAPON_IDS.indexOf(a) - WEAPON_IDS.indexOf(b));
  return true;
}

// --- Radial menus: the weapon wheel and the portal destination wheel share this ---------------

/** A wheel held open. Entry 0 sits at the top and the rest follow clockwise. */
export interface Wheel {
  kind: 'weapon' | 'portal';
  /** Number of entries. */
  n: number;
  /** Seconds open. */
  t: number;
  /** Where the pointer has drifted from the middle, inside the unit circle (x right, y down). */
  x: number; y: number;
  /** The lit entry, and the one that was lit when the wheel opened. */
  sel: number; from: number;
}

export function openWheel(kind: Wheel['kind'], n: number, sel: number): Wheel {
  return { kind, n, t: 0, x: 0, y: 0, sel, from: sel };
}

/** The entry a direction points at (x right, y down), for a wheel of n entries. */
export function wheelSector(x: number, y: number, n: number): number {
  const turn = (Math.atan2(x, -y) + Math.PI * 2) % (Math.PI * 2);
  return Math.round((turn / (Math.PI * 2)) * n) % n;
}

/**
 * One step with the wheel open. A thumbstick (`stickX`, `stickY`, each -1..1) points straight at an entry and the
 * choice stays when the stick springs back; relative motion (`lookX`, `lookY`: mouse, turn keys) drifts a pointer
 * that picks once it has left the middle; `nudge` (-1 or 1: scroll wheel, a key) steps round the ring.
 */
export function steerWheel(w: Wheel, dt: number, lookX: number, lookY: number, stickX = 0, stickY = 0, nudge = 0): void {
  w.t += dt;
  if (Math.hypot(stickX, stickY) > 0.5) {
    w.x = stickX; w.y = stickY;
    w.sel = wheelSector(stickX, stickY, w.n);
  } else if (lookX || lookY) {
    w.x += lookX * 4; w.y += lookY * 4;
    const len = Math.hypot(w.x, w.y);
    if (len > 1) { w.x /= len; w.y /= len; }
    if (len > 0.3) w.sel = wheelSector(w.x, w.y, w.n);
  }
  if (nudge) { w.sel = (((w.sel + Math.sign(nudge)) % w.n) + w.n) % w.n; w.x = w.y = 0; }
}

// --- Aiming ----------------------------------------------------------------------------------

/**
 * Unit direction to launch a shot of `speed` under `gravity` from the origin so that it passes through
 * (dx, dy, dz). Straight at the target when there is no gravity or the target is out of reach
 * (then it will fall short, as a lob should).
 */
export function launchDirection(dx: number, dy: number, dz: number, speed: number, gravity: number): { x: number; y: number; z: number } {
  const flat = Math.hypot(dx, dz), len = Math.hypot(flat, dy) || 1;
  const direct = { x: dx / len, y: dy / len, z: dz / len };
  if (gravity <= 0 || flat < 0.5) return direct;
  const v2 = speed * speed;
  const root = v2 * v2 - gravity * (gravity * flat * flat + 2 * dy * v2);
  if (root < 0) return direct;
  // The flatter of the two arcs that reach it.
  const pitch = Math.atan2(v2 - Math.sqrt(root), gravity * flat);
  const c = Math.cos(pitch);
  return { x: (dx / flat) * c, y: Math.sin(pitch), z: (dz / flat) * c };
}
