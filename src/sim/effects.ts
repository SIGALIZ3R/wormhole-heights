import type { Stats } from './player';

export type ItemId = 'brew' | 'drops' | 'leaf' | 'bulk' | 'shrink' | 'turbo';

export interface ItemSpec { name: string; seconds: number; color: number; blurb: string }

/** The consumables. All are made-up cartoon concoctions from Doc Hank's fabricator. */
export const ITEMS: Record<ItemId, ItemSpec> = {
  brew: { name: 'Space Brew', seconds: 20, color: 0xffb347, blurb: 'Wobbly legs, swaying view, shots hit harder' },
  drops: { name: 'Kaleido Drops', seconds: 25, color: 0xff6fb0, blurb: 'Colours melt, friends appear, hidden stardust shows' },
  leaf: { name: 'Couch Leaf', seconds: 20, color: 0x58c98a, blurb: 'The world slows down and you float' },
  bulk: { name: 'Bulk Pill', seconds: 18, color: 0xe5484d, blurb: 'Triple size: slow, heavy, smashes crates and fences' },
  shrink: { name: 'Shrink Fizz', seconds: 18, color: 0x4a7dff, blurb: 'Tiny: fits through vents and under gaps' },
  turbo: { name: 'Turbo Slush', seconds: 15, color: 0xb8f24a, blurb: 'Double speed and an extra air jump' },
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

export interface ActiveEffect { id: ItemId; left: number }

/** Taking the same thing again tops its timer back up; different things stack. */
export function addEffect(list: ActiveEffect[], id: ItemId): void {
  // Growing and shrinking at once makes no sense: the newer one wins.
  const clash = id === 'bulk' ? 'shrink' : id === 'shrink' ? 'bulk' : null;
  if (clash) { const i = list.findIndex((e) => e.id === clash); if (i >= 0) list.splice(i, 1); }
  const have = list.find((e) => e.id === id);
  if (have) have.left = ITEMS[id].seconds; else list.push({ id, left: ITEMS[id].seconds });
}

/** Counts timers down and returns the ids that just ran out. */
export function tickEffects(list: ActiveEffect[], dt: number): ItemId[] {
  const ended: ItemId[] = [];
  for (let i = list.length - 1; i >= 0; i--) {
    list[i]!.left -= dt;
    if (list[i]!.left <= 0) { ended.push(list[i]!.id); list.splice(i, 1); }
  }
  return ended;
}

export const has = (list: ActiveEffect[], id: ItemId): boolean => list.some((e) => e.id === id);

/** How strongly an effect is felt: fades in over the first second and out over the last two. */
export function strength(list: ActiveEffect[], id: ItemId): number {
  const e = list.find((x) => x.id === id);
  if (!e) return 0;
  return Math.max(0, Math.min(1, e.left / 2, ITEMS[id].seconds - e.left));
}

export interface Modified {
  stats: Stats;
  /** Multiplier on weapon damage. */
  damage: number;
  /** How fast the rest of the world runs for this player's surroundings, 1 = normal. */
  worldSpeed: number;
}

export function modify(base: Stats, list: ActiveEffect[]): Modified {
  const s: Stats = { ...base };
  let damage = 1, worldSpeed = 1;
  for (const e of list) {
    const k = strength(list, e.id);
    switch (e.id) {
      case 'brew': s.wobble = Math.max(s.wobble, 0.8 * k); damage *= 1.5; break;
      case 'drops': break; // all in the eyes
      case 'leaf': s.gravity *= 1 - 0.65 * k; s.jump *= 1.05; worldSpeed = Math.min(worldSpeed, 1 - 0.55 * k); break;
      case 'bulk': s.scale *= 1 + 2 * k; s.speed *= 0.7; s.jump *= 0.85; s.smash = k > 0.5; break;
      case 'shrink': s.scale *= 1 - 0.65 * k; s.speed *= 0.8; s.jump *= 0.75; break;
      case 'turbo': s.speed *= 2; s.airJumps += 1; break;
    }
  }
  return { stats: s, damage, worldSpeed };
}
