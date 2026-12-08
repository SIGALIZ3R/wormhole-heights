import type { GameEvent } from './missions';
import type { WeaponId } from './inventory';

/** One step of the story: somebody says something, or the player has to do something. */
export type Beat =
  | { say: string; who: 'mick' | 'forty' | 'radio' }
  | { goal: string; count: number; matches: (e: GameEvent) => boolean; weapon?: WeaponId };

export interface Chapter { title: string; beats: Beat[] }

/** Goes up whenever the script changes shape, so a save from an older script starts it again instead of landing mid-sentence. */
export const STORY_REV = 2;

/**
 * Story mode. The real script is still to come: this prologue only walks a new player through
 * the portal gun (a linked pair first, then dialling another world and coming home) and shows how chapters are written.
 */
export const CHAPTERS: Chapter[] = [
  {
    title: 'Prologue: Tuesday',
    beats: [
      { who: 'mick', say: 'Forty. The gun works. Mostly. Do not point it at the cat.' },
      { who: 'forty', say: 'We do not have a cat, Uncle Mick.' },
      { who: 'mick', say: 'Not any more. Fire it twice: two doors, one hole. Walk into either.' },
      { goal: 'Linked pair: fire the portal gun twice, then walk into one of the doors', count: 1, matches: (e) => e.type === 'portal' },
      { who: 'forty', say: 'I can taste colours. Is that normal?' },
      { who: 'mick', say: 'It wears off. That was the short hop. Now the long one: hold Z, pick the Candy Wasteland, fire once.' },
      { goal: 'Hold Z and choose Candy Wasteland, fire once and walk in', count: 1, matches: (e) => e.type === 'dimension' && e.name === 'Candy Wasteland' },
      { who: 'forty', say: 'Uncle Mick, the ground here is fudge.' },
      { who: 'mick', say: 'Do not eat the ground. The teal gate goes home. So does the wheel: hold Z and pick Home.' },
      { goal: 'Come home: walk into the teal gate, or hold Z and choose Home', count: 1, matches: (e) => e.type === 'home' },
      { who: 'mick', say: 'Every world is on that wheel, Forty. So is my scattergun, more or less. It is at the junkyard. Fetch.' },
      { goal: 'Find the Scrap Scattergun at the Junkyard', count: 1, matches: (e) => e.type === 'weapon' && e.id === 'scatter', weapon: 'scatter' },
      { who: 'radio', say: 'Attention residents: the robots at the junkyard are not a civic art project. Please stop feeding them.' },
      { goal: 'Deal with 3 rogue robots', count: 3, matches: (e) => e.type === 'defeat' && e.kind === 'robot' },
      { who: 'mick', say: 'Good. Now the real trouble can start.' },
    ],
  },
];

export interface StoryState { chapter: number; beat: number; progress: number; rev?: number }

export function newStory(): StoryState {
  return { chapter: 0, beat: 0, progress: 0, rev: STORY_REV };
}

/**
 * The story as a save left it. A save written against an older script, or one that points past the end of a chapter,
 * starts the story again: its beat numbers mean something else now.
 */
export function restoreStory(saved: Partial<StoryState> | null | undefined): StoryState {
  if (!saved || saved.rev !== STORY_REV) return newStory();
  const chapter = Math.max(0, Math.floor(Number(saved.chapter) || 0));
  const beats = CHAPTERS[chapter]?.beats.length ?? 0;
  if (chapter >= CHAPTERS.length) return { chapter: CHAPTERS.length, beat: 0, progress: 0, rev: STORY_REV };
  const beat = Math.floor(Number(saved.beat) || 0);
  if (beat < 0 || beat >= beats) return { chapter, beat: 0, progress: 0, rev: STORY_REV };
  return { chapter, beat, progress: Math.max(0, Math.floor(Number(saved.progress) || 0)), rev: STORY_REV };
}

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
