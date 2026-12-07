import type { ItemId } from './effects';
import type { WeaponId } from './inventory';

/** Things that happen in the game that a mission might be waiting for. */
export type GameEvent =
  | { type: 'place'; name: string }
  | { type: 'ride'; kind: string }
  | { type: 'altitude'; metres: number }
  | { type: 'portal' }
  | { type: 'dimension'; name: string }
  | { type: 'item'; id: ItemId }
  | { type: 'defeat'; kind: string }
  | { type: 'star' }
  | { type: 'smash' }
  | { type: 'swap' }
  | { type: 'weapon'; id: WeaponId };

export interface Reward { items?: Partial<Record<ItemId, number>>; weapon?: WeaponId; unlock?: string }

export interface Mission {
  title: string;
  brief: string;
  /** How many matching events finish it. */
  goal: number;
  matches: (e: GameEvent) => boolean;
  reward: Reward;
}

export const MISSIONS: Mission[] = [
  { title: 'Stretch your legs', brief: 'Switch to the other character (Tab).', goal: 1, matches: (e) => e.type === 'swap', reward: { items: { turbo: 1 } } },
  { title: 'Breakfast run', brief: 'Walk or drive to the Diner on Main Street.', goal: 1, matches: (e) => e.type === 'place' && e.name === 'Diner', reward: { items: { brew: 2 } } },
  { title: 'Saddle up', brief: 'Ride the glorp grazing by the lake pier.', goal: 1, matches: (e) => e.type === 'ride' && e.kind === 'glorp', reward: { items: { leaf: 2 } } },
  { title: 'Shortcut', brief: 'Fire both ends of the portal gun and step through.', goal: 1, matches: (e) => e.type === 'portal', reward: { items: { drops: 2 } } },
  { title: 'Seeing things', brief: 'Take Kaleido Drops and collect 5 hidden stardust.', goal: 5, matches: (e) => e.type === 'star', reward: { weapon: 'goo', unlock: 'outfit:night' } },
  { title: 'Scrap duty', brief: 'Defeat 4 rogue robots at the junkyard.', goal: 4, matches: (e) => e.type === 'defeat' && e.kind === 'robot', reward: { weapon: 'freeze', items: { bulk: 2 } } },
  { title: 'Wrecking ball', brief: 'Take a Bulk Pill and smash 6 crates or fence panels.', goal: 6, matches: (e) => e.type === 'smash', reward: { items: { shrink: 2 }, unlock: 'paint:sunset' } },
  { title: 'Up, up', brief: 'Fly the saucer above 100 metres.', goal: 1, matches: (e) => e.type === 'altitude' && e.metres >= 100, reward: { weapon: 'shrinkray' } },
  { title: 'Star gazing', brief: 'Visit the Observatory on the hill.', goal: 1, matches: (e) => e.type === 'place' && e.name === 'Observatory', reward: { items: { turbo: 2, leaf: 1 } } },
  { title: 'Sugar rush', brief: 'Dial the portal gun to the Candy Wasteland and go there.', goal: 1, matches: (e) => e.type === 'dimension' && e.name === 'Candy Wasteland', reward: { items: { drops: 2 }, unlock: 'outfit:candy' } },
  { title: 'Slug season', brief: 'Defeat 5 space slugs (try the crash site).', goal: 5, matches: (e) => e.type === 'defeat' && e.kind === 'slug', reward: { items: { brew: 2, bulk: 1 }, unlock: 'paint:void' } },
  { title: 'Moon walk', brief: 'Reach the Low-Gravity Moon.', goal: 1, matches: (e) => e.type === 'dimension' && e.name === 'Low-Gravity Moon', reward: { items: { turbo: 3 }, unlock: 'outfit:gold' } },
];

export interface MissionState { index: number; progress: number }

/** Feeds an event to the current mission. Returns the mission if this event completed it. */
export function advance(state: MissionState, e: GameEvent): Mission | null {
  const m = MISSIONS[state.index];
  if (!m || !m.matches(e)) return null;
  state.progress++;
  if (state.progress < m.goal) return null;
  state.index++;
  state.progress = 0;
  return m;
}
