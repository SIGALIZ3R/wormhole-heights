import { tk } from '../i18n';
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
  /** Stable name for saves (the job list a save has finished); title and brief come from i18n (mission.<id>.*). */
  id: string;
  readonly title: string;
  readonly brief: string;
  /** How many matching events finish it. */
  goal: number;
  matches: (e: GameEvent) => boolean;
  /** When set, matching events only count once per answer (three different shops, not one shop three times). */
  distinct?: (e: GameEvent) => string;
  reward: Reward;
}

const placeName = (e: GameEvent): string => (e.type === 'place' ? e.name : '');

export const MISSIONS: Mission[] = ([
  { id: 'stretch', goal: 1, matches: (e) => e.type === 'swap', reward: { items: { turbo: 1 } } },
  { id: 'breakfast', goal: 1, matches: (e) => e.type === 'place' && e.name === 'Diner', reward: { items: { brew: 2 } } },
  { id: 'saddle', goal: 1, matches: (e) => e.type === 'ride' && e.kind === 'glorp', reward: { items: { leaf: 2 } } },
  { id: 'shortcut', goal: 1, matches: (e) => e.type === 'portal', reward: { items: { drops: 2 } } },
  { id: 'seeing', goal: 5, matches: (e) => e.type === 'star', reward: { weapon: 'goo', unlock: 'outfit:night' } },
  { id: 'shopping', goal: 3, matches: (e) => e.type === 'place' && !!e.shop, distinct: placeName, reward: { weapon: 'arc', items: { brew: 2 } } },
  { id: 'scrap', goal: 4, matches: (e) => e.type === 'defeat' && e.kind === 'robot', reward: { weapon: 'freeze', items: { bulk: 2 } } },
  { id: 'wrecking', goal: 6, matches: (e) => e.type === 'smash', reward: { items: { shrink: 2 }, unlock: 'paint:sunset' } },
  { id: 'school', goal: 1, matches: (e) => e.type === 'place' && e.name === 'Thistlewick Academy', reward: { items: { leaf: 2, drops: 1 } } },
  { id: 'sweep', goal: 1, matches: (e) => e.type === 'ride' && e.kind === 'broom', reward: { items: { turbo: 3 } } },
  { id: 'upup', goal: 1, matches: (e) => e.type === 'altitude' && e.metres >= 100, reward: { weapon: 'shrinkray' } },
  { id: 'stars', goal: 1, matches: (e) => e.type === 'place' && e.name === 'Observatory', reward: { items: { turbo: 2, leaf: 1 } } },
  { id: 'sugar', goal: 1, matches: (e) => e.type === 'dimension' && e.name === 'Candy Wasteland', reward: { items: { drops: 2 }, unlock: 'outfit:candy' } },
  { id: 'slugs', goal: 5, matches: (e) => e.type === 'defeat' && e.kind === 'slug', reward: { items: { brew: 2, bulk: 1 }, unlock: 'paint:void' } },
  { id: 'moon', goal: 1, matches: (e) => e.type === 'dimension' && e.name === 'Low-Gravity Moon', reward: { items: { turbo: 3 }, unlock: 'outfit:gold' } },
] as Omit<Mission, 'title' | 'brief'>[]).map((m) => Object.defineProperties(m, {
  title: { get: () => tk(`mission.${m.id}.title`), enumerable: true },
  brief: { get: () => tk(`mission.${m.id}.brief`), enumerable: true },
}) as Mission);

/** Goes up when jobs are added or moved, so a save knows which list its job number counts through. */
export const JOBS_REV = 2;
/** The job list as saves without a revision knew it. */
const JOBS_V1 = ['stretch', 'breakfast', 'saddle', 'shortcut', 'seeing', 'scrap', 'wrecking', 'upup', 'stars', 'sugar', 'slugs', 'moon'];
/**
 * Saves made before jobs had ids name finished jobs by their English title: not text anybody reads, the save's own
 * words for the jobs, turned into ids when it loads.
 */
const SAVED_TITLES: Record<string, string> = {
  'Stretch your legs': 'stretch', 'Breakfast run': 'breakfast', 'Saddle up': 'saddle', 'Shortcut': 'shortcut', 'Seeing things': 'seeing',
  'Window shopping': 'shopping', 'Scrap duty': 'scrap', 'Wrecking ball': 'wrecking', 'School trip': 'school', 'Sweep the sky': 'sweep',
  'Up, up': 'upup', 'Star gazing': 'stars', 'Sugar rush': 'sugar', 'Slug season': 'slugs', 'Moon walk': 'moon',
};

export interface MissionState {
  index: number; progress: number;
  /** Answers already counted towards a mission that wants distinct ones. */
  seen?: string[];
  /** Ids of jobs finished under an older job list: passed over when their turn comes. */
  skip?: string[];
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);
const firstOpen = (from: number, skip: readonly string[]): number => {
  let i = from;
  while (MISSIONS[i] && skip.includes(MISSIONS[i]!.id)) i++;
  return i;
};

/**
 * The side job a save was on. A save from before jobs were added keeps what it had finished and goes on with the
 * first job it has not done, which may be a new one that now comes earlier; its count is kept if that is the job it was on.
 */
export function restoreMission(index: number, progress: number, rev?: number, seen?: unknown, skip?: unknown): MissionState {
  const at = Math.max(0, Math.floor(Number(index) || 0)), count = Math.max(0, Math.floor(Number(progress) || 0));
  if (rev === JOBS_REV) return { index: Math.min(at, MISSIONS.length), progress: count, seen: strings(seen), skip: strings(skip).map((s) => SAVED_TITLES[s] ?? s) };
  const done = JOBS_V1.slice(0, at);
  const now = firstOpen(0, done);
  return { index: now, progress: MISSIONS[now]?.id === JOBS_V1[at] ? count : 0, seen: [], skip: done };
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
