import type { GameEvent } from './missions';
import type { WeaponId } from './inventory';

/** One step of the story: somebody says something, or the player has to do something. */
export type Beat =
  | { say: string; who: 'hank' | 'leo' | 'radio' }
  | { goal: string; count: number; matches: (e: GameEvent) => boolean; weapon?: WeaponId };

export interface Chapter { title: string; beats: Beat[] }

/**
 * Story mode. The real script is still to come: this prologue only walks a new player through
 * the basics and shows how chapters are written.
 */
export const CHAPTERS: Chapter[] = [
  {
    title: 'Prologue: Tuesday',
    beats: [
      { who: 'hank', say: 'Kid. The gun works. Mostly. Do not point it at the cat.' },
      { who: 'leo', say: 'We do not have a cat.' },
      { who: 'hank', say: 'Not any more. Open two holes and walk through one.' },
      { goal: 'Fire both ends of the portal gun and step through', count: 1, matches: (e) => e.type === 'portal' },
      { who: 'leo', say: 'I can taste colours. Is that normal?' },
      { who: 'hank', say: 'It wears off. Go and get my scattergun back from the junkyard.' },
      { goal: 'Find the Scrap Scattergun at the Junkyard', count: 1, matches: (e) => e.type === 'weapon' && e.id === 'scatter', weapon: 'scatter' },
      { who: 'radio', say: 'Attention residents: the robots at the junkyard are not a civic art project. Please stop feeding them.' },
      { goal: 'Deal with 3 rogue robots', count: 3, matches: (e) => e.type === 'defeat' && e.kind === 'robot' },
      { who: 'hank', say: 'Good. Now the real trouble can start.' },
    ],
  },
];

export interface StoryState { chapter: number; beat: number; progress: number }

export function currentBeat(s: StoryState): Beat | null {
  return CHAPTERS[s.chapter]?.beats[s.beat] ?? null;
}

/** Moves past the current beat; rolls into the next chapter at the end of one. */
export function nextBeat(s: StoryState): void {
  s.beat++;
  s.progress = 0;
  const ch = CHAPTERS[s.chapter];
  if (ch && s.beat >= ch.beats.length) { s.chapter++; s.beat = 0; }
}

/** Feeds an event to the story. True if it finished the current goal (the caller then calls nextBeat). */
export function advanceStory(s: StoryState, e: GameEvent): boolean {
  const b = currentBeat(s);
  if (!b || !('goal' in b) || !b.matches(e)) return false;
  s.progress++;
  return s.progress >= b.count;
}

export function storyDone(s: StoryState): boolean {
  return s.chapter >= CHAPTERS.length;
}
