import type { ItemId } from './effects';
import type { WeaponId } from './inventory';

/** Things that happen in the game that a mission might be waiting for. */
export type GameEvent =
  /** A hero walks up to a named place; `shop` marks one you can go into and buy nothing at. */
  | { type: 'place'; name: string; shop?: boolean }
  | { type: 'ride'; kind: string }
  | { type: 'altitude'; metres: number }
  /** A hero comes out of a portal: one of a pair they placed, one dialled to a destination, or a standing gate. */
  | { type: 'portal'; via?: 'pair' | 'dial' | 'gate' }
  | { type: 'dimension'; name: string }
  /** Back in town from another world. */
  | { type: 'home' }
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
  /** When set, matching events only count once per answer (three different shops, not one shop three times). */
  distinct?: (e: GameEvent) => string;
  reward: Reward;
}

const placeName = (e: GameEvent): string => (e.type === 'place' ? e.name : '');

export const MISSIONS: Mission[] = [
  { title: 'Stretch your legs', brief: 'Switch to the other character (Tab).', goal: 1, matches: (e) => e.type === 'swap', reward: { items: { turbo: 1 } } },
  { title: 'Breakfast run', brief: 'Walk or drive to the Diner on Main Street.', goal: 1, matches: (e) => e.type === 'place' && e.name === 'Diner', reward: { items: { brew: 2 } } },
  { title: 'Saddle up', brief: 'Ride the glorp grazing by the lake pier.', goal: 1, matches: (e) => e.type === 'ride' && e.kind === 'glorp', reward: { items: { leaf: 2 } } },
  { title: 'Shortcut', brief: 'Fire both ends of the wormhole dialler and step through.', goal: 1, matches: (e) => e.type === 'portal', reward: { items: { drops: 2 } } },
  { title: 'Seeing things', brief: 'Take Kaleido Drops and collect 5 hidden stardust.', goal: 5, matches: (e) => e.type === 'star', reward: { weapon: 'goo', unlock: 'outfit:night' } },
  { title: 'Window shopping', brief: 'Step up to three different shops downtown.', goal: 3, matches: (e) => e.type === 'place' && !!e.shop, distinct: placeName, reward: { weapon: 'arc', items: { brew: 2 } } },
  { title: 'Scrap duty', brief: 'Defeat 4 rogue robots at the junkyard.', goal: 4, matches: (e) => e.type === 'defeat' && e.kind === 'robot', reward: { weapon: 'freeze', items: { bulk: 2 } } },
  { title: 'Wrecking ball', brief: 'Take a Bulk Pill and smash 6 crates or fence panels.', goal: 6, matches: (e) => e.type === 'smash', reward: { items: { shrink: 2 }, unlock: 'paint:sunset' } },
  { title: 'School trip', brief: 'Visit Thistlewick Academy on the crag north of town: hold Z and dial it, or take the long way up.', goal: 1, matches: (e) => e.type === 'place' && e.name === 'Thistlewick Academy', reward: { items: { leaf: 2, drops: 1 } } },
  { title: 'Sweep the sky', brief: 'Find a broomstick at the academy and ride it.', goal: 1, matches: (e) => e.type === 'ride' && e.kind === 'broom', reward: { items: { turbo: 3 } } },
  { title: 'Up, up', brief: 'Fly the saucer above 100 metres.', goal: 1, matches: (e) => e.type === 'altitude' && e.metres >= 100, reward: { weapon: 'shrinkray' } },
  { title: 'Star gazing', brief: 'Visit the Observatory on the hill.', goal: 1, matches: (e) => e.type === 'place' && e.name === 'Observatory', reward: { items: { turbo: 2, leaf: 1 } } },
  { title: 'Sugar rush', brief: 'Hold Z, choose Candy Wasteland, fire once and walk in. Or use the pink gate by the driveway.', goal: 1, matches: (e) => e.type === 'dimension' && e.name === 'Candy Wasteland', reward: { items: { drops: 2 }, unlock: 'outfit:candy' } },
  { title: 'Slug season', brief: 'Defeat 5 space slugs (try the crash site).', goal: 5, matches: (e) => e.type === 'defeat' && e.kind === 'slug', reward: { items: { brew: 2, bulk: 1 }, unlock: 'paint:void' } },
  { title: 'Moon walk', brief: 'Reach the Low-Gravity Moon.', goal: 1, matches: (e) => e.type === 'dimension' && e.name === 'Low-Gravity Moon', reward: { items: { turbo: 3 }, unlock: 'outfit:gold' } },
];

/** Goes up when jobs are added or moved, so a save knows which list its job number counts through. */
export const JOBS_REV = 2;
/** The job list as saves without a revision knew it, by title. */
const JOBS_V1 = ['Stretch your legs', 'Breakfast run', 'Saddle up', 'Shortcut', 'Seeing things', 'Scrap duty', 'Wrecking ball', 'Up, up', 'Star gazing', 'Sugar rush', 'Slug season', 'Moon walk'];

export interface MissionState {
  index: number; progress: number;
  /** Answers already counted towards a mission that wants distinct ones. */
  seen?: string[];
  /** Titles of jobs finished under an older job list: passed over when their turn comes. */
  skip?: string[];
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
const firstOpen = (from: number, skip: readonly string[]): number => {
  let i = from;
  while (MISSIONS[i] && skip.includes(MISSIONS[i]!.title)) i++;
  return i;
};

/**
 * The side job a save was on. A save from before jobs were added keeps what it had finished and goes on with the
 * first job it has not done, which may be a new one that now comes earlier; its count is kept if that is the job it was on.
 */
export function restoreMission(index: number, progress: number, rev?: number, seen?: unknown, skip?: unknown): MissionState {
  const at = Math.max(0, Math.floor(Number(index) || 0)), count = Math.max(0, Math.floor(Number(progress) || 0));
  if (rev === JOBS_REV) return { index: Math.min(at, MISSIONS.length), progress: count, seen: strings(seen), skip: strings(skip) };
  const done = JOBS_V1.slice(0, at);
  const now = firstOpen(0, done);
  return { index: now, progress: MISSIONS[now]?.title === JOBS_V1[at] ? count : 0, seen: [], skip: done };
}

/** Feeds an event to the current mission. Returns the mission if this event completed it. */
export function advance(state: MissionState, e: GameEvent): Mission | null {
  const m = MISSIONS[state.index];
  if (!m || !m.matches(e)) return null;
  if (m.distinct) {
    const key = m.distinct(e), seen = (state.seen ??= []);
    if (seen.includes(key)) return null;
    seen.push(key);
  }
  state.progress++;
  if (state.progress < m.goal) return null;
  state.index = firstOpen(state.index + 1, state.skip ?? []);
  state.progress = 0;
  if (state.seen) state.seen.length = 0;
  return m;
}
