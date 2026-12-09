import { t, tk } from '../i18n';
import type { GameEvent } from './missions';
import type { WeaponId } from './inventory';

/** One step of the story: somebody says something, or the player has to do something. */
export type Beat =
  | { say: string; who: 'bram' | 'pip' | 'radio' }
  | { goal: string; count: number; matches: (e: GameEvent) => boolean; weapon?: WeaponId };

export interface Chapter { readonly title: string; beats: Beat[] }

/** A spoken line, read from i18n (story.*) each time it is shown. */
const line = (who: 'bram' | 'pip' | 'radio', key: string): Beat => ({ who, get say() { return tk(key); } });
/** Something the player has to do: its text from i18n, how many times, and what counts. */
const goal = (key: string, count: number, matches: (e: GameEvent) => boolean, weapon?: WeaponId): Beat => ({ get goal() { return tk(key); }, count, matches, ...(weapon ? { weapon } : {}) });

/** Goes up whenever the script changes shape, so a save from an older script starts it again instead of landing mid-sentence. */
export const STORY_REV = 2;

/**
 * Story mode. The real script is still to come: this prologue only walks a new player through
 * the portal gun (a linked pair first, then dialling another world and coming home) and shows how chapters are written.
 */
export const CHAPTERS: Chapter[] = [
  {
    get title() { return t('story.prologue.title'); },
    beats: [
      line('bram', 'story.prologue.line01'),
      line('pip', 'story.prologue.line02'),
      line('bram', 'story.prologue.line03'),
      goal('story.prologue.goal1', 1, (e) => e.type === 'portal'),
      line('pip', 'story.prologue.line04'),
      line('bram', 'story.prologue.line05'),
      goal('story.prologue.goal2', 1, (e) => e.type === 'dimension' && e.name === 'Candy Wasteland'),
      line('pip', 'story.prologue.line06'),
      line('bram', 'story.prologue.line07'),
      goal('story.prologue.goal3', 1, (e) => e.type === 'home'),
      line('bram', 'story.prologue.line08'),
      goal('story.prologue.goal4', 1, (e) => e.type === 'weapon' && e.id === 'scatter', 'scatter'),
      line('radio', 'story.prologue.line09'),
      goal('story.prologue.goal5', 3, (e) => e.type === 'defeat' && e.kind === 'robot'),
      line('bram', 'story.prologue.line10'),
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
