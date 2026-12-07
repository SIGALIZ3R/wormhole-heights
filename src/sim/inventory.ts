import { ITEM_IDS, type ItemId } from './effects';

export type WeaponId = 'portal' | 'laser' | 'goo' | 'shrinkray' | 'freeze';

export interface WeaponSpec { name: string; cooldown: number; cost: number; speed: number; damage: number; color: number; gravity: number }

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  portal: { name: 'Portal Gun', cooldown: 0.45, cost: 0, speed: 60, damage: 0, color: 0x7dffb0, gravity: 0 },
  laser: { name: 'Laser Pistol', cooldown: 0.22, cost: 6, speed: 75, damage: 20, color: 0xff4d5a, gravity: 0 },
  goo: { name: 'Goo Launcher', cooldown: 0.7, cost: 14, speed: 30, damage: 5, color: 0xb8f24a, gravity: 14 },
  shrinkray: { name: 'Shrink Ray', cooldown: 0.9, cost: 22, speed: 55, damage: 0, color: 0x4a7dff, gravity: 0 },
  freeze: { name: 'Freeze Ray', cooldown: 0.8, cost: 18, speed: 55, damage: 4, color: 0xa8e6ff, gravity: 0 },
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
    item: 'brew', weapons: ['portal', 'laser'], weapon: 'portal', energy: 100, cooldown: 0,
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

export function nextWeapon(inv: Inventory): void {
  inv.weapon = inv.weapons[(inv.weapons.indexOf(inv.weapon) + 1) % inv.weapons.length]!;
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
  return true;
}
