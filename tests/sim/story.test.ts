import { describe, expect, it } from 'vitest';
import { JOBS_REV, MISSIONS, advance, restoreMission, type GameEvent } from '../../src/sim/missions';
import { CHAPTERS, STORY_REV, advanceStory, currentBeat, newStory, nextBeat, restoreStory, storyDone, type StoryState } from '../../src/sim/story';

/** Plays spoken lines until the story waits for the player; returns that goal's text, or '' at the end. */
function toGoal(s: StoryState): string {
  for (let guard = 0; guard < 100; guard++) {
    const b = currentBeat(s);
    if (!b) return '';
    if ('goal' in b) return b.goal;
    nextBeat(s);
  }
  throw new Error('the story never reaches a goal');
}
/** Feeds one event; moves on if it finished the goal. */
function feed(s: StoryState, e: GameEvent): boolean {
  if (!advanceStory(s, e)) return false;
  nextBeat(s);
  return true;
}

describe('the prologue', () => {
  it('teaches the linked pair, then dialling another world, then coming home, in that order', () => {
    const s = newStory();
    expect(toGoal(s)).toMatch(/Linked pair.*fire.*twice/i);
    // Nothing but a trip through a portal will do.
    expect(feed(s, { type: 'dimension', name: 'Candy Wasteland' })).toBe(false);
    expect(feed(s, { type: 'home' })).toBe(false);
    expect(feed(s, { type: 'portal', via: 'pair' })).toBe(true);

    expect(toGoal(s)).toBe('Hold {dest} and choose Candy Wasteland, fire once and walk in');
    expect(feed(s, { type: 'portal', via: 'pair' })).toBe(false);
    expect(feed(s, { type: 'dimension', name: 'Low-Gravity Moon' })).toBe(false);
    expect(feed(s, { type: 'dimension', name: 'Candy Wasteland' })).toBe(true);

    expect(toGoal(s)).toMatch(/Come home.*teal gate.*hold \{dest\}.*Home/i);
    expect(feed(s, { type: 'portal', via: 'dial' })).toBe(false);
    expect(feed(s, { type: 'home' })).toBe(true);

    expect(toGoal(s)).toMatch(/Scattergun/);
    expect(feed(s, { type: 'weapon', id: 'laser' })).toBe(false);
    expect(feed(s, { type: 'weapon', id: 'scatter' })).toBe(true);

    expect(toGoal(s)).toMatch(/3 rogue robots/);
    expect(feed(s, { type: 'defeat', kind: 'slug' })).toBe(false);
    expect(feed(s, { type: 'defeat', kind: 'robot' })).toBe(false);
    expect(s.progress).toBe(1);
    expect(feed(s, { type: 'defeat', kind: 'robot' })).toBe(false);
    expect(feed(s, { type: 'defeat', kind: 'robot' })).toBe(true);

    expect(toGoal(s)).toBe('');
    expect(storyDone(s)).toBe(true);
  });

  it('a door of any kind counts as the first trip, so nobody gets stuck on the lesson', () => {
    for (const via of ['pair', 'dial', 'gate', undefined] as const) {
      const s = newStory();
      toGoal(s);
      expect(feed(s, { type: 'portal', via })).toBe(true);
    }
  });

  it('tells the player which key to hold before it asks for another world', () => {
    const beats = CHAPTERS[0]!.beats;
    const ask = beats.findIndex((b) => 'goal' in b && /Candy Wasteland/.test(b.goal));
    expect(ask).toBeGreaterThan(0);
    const before = beats[ask - 1]!;
    expect('say' in before && /hold \{dest\}/i.test(before.say)).toBe(true);
  });

  it('only ever has Bram, Pip or the radio speak, in short lines', () => {
    for (const ch of CHAPTERS) {
      for (const b of ch.beats) {
        if (!('say' in b)) { expect(b.count).toBeGreaterThan(0); continue; }
        expect(['bram', 'pip', 'radio']).toContain(b.who);
        expect(b.say.length).toBeGreaterThan(5);
        expect(b.say.length).toBeLessThan(130);
      }
    }
  });
});

describe('the story in a save', () => {
  it('starts at the beginning without a save', () => {
    expect(restoreStory(undefined)).toEqual({ chapter: 0, beat: 0, progress: 0, rev: STORY_REV });
    expect(restoreStory(null)).toEqual(newStory());
  });

  it('picks up where a save of this script left off', () => {
    expect(restoreStory({ chapter: 0, beat: 6, progress: 0, rev: STORY_REV })).toEqual({ chapter: 0, beat: 6, progress: 0, rev: STORY_REV });
    const last = CHAPTERS[0]!.beats.length - 2;
    expect(restoreStory({ chapter: 0, beat: last, progress: 2, rev: STORY_REV })).toEqual({ chapter: 0, beat: last, progress: 2, rev: STORY_REV });
  });

  it('starts again from a save written against an older script', () => {
    expect(restoreStory({ chapter: 0, beat: 4, progress: 1 })).toEqual(newStory());
    expect(restoreStory({ chapter: 0, beat: 4, progress: 1, rev: STORY_REV - 1 })).toEqual(newStory());
    // Even a finished older story: the lessons are new.
    expect(restoreStory({ chapter: 1, beat: 0, progress: 0 })).toEqual(newStory());
  });

  it('keeps a finished story finished, and mends numbers that point nowhere', () => {
    expect(storyDone(restoreStory({ chapter: CHAPTERS.length, beat: 0, progress: 0, rev: STORY_REV }))).toBe(true);
    expect(storyDone(restoreStory({ chapter: 99, beat: 3, progress: 0, rev: STORY_REV }))).toBe(true);
    expect(restoreStory({ chapter: 0, beat: 999, progress: 0, rev: STORY_REV })).toEqual(newStory());
    expect(restoreStory({ chapter: 0, beat: -3, progress: 0, rev: STORY_REV })).toEqual(newStory());
    expect(restoreStory({ chapter: 0, beat: Number.NaN, progress: Number.NaN, rev: STORY_REV })).toEqual(newStory());
  });
});

describe('side jobs', () => {
  const at = (title: string): number => MISSIONS.findIndex((m) => m.title === title);

  it('adds the academy, the broomstick and the shops without moving the early jobs', () => {
    expect(MISSIONS.slice(0, 5).map((m) => m.title)).toEqual(['Stretch your legs', 'Breakfast run', 'Saddle up', 'Shortcut', 'Seeing things']);
    for (const title of ['Window shopping', 'School trip', 'Sweep the sky']) expect(at(title), title).toBeGreaterThan(4);
    expect(new Set(MISSIONS.map((m) => m.title)).size).toBe(MISSIONS.length);
  });

  it('School trip wants the academy and nowhere else', () => {
    const s = restoreMission(at('School trip'), 0, JOBS_REV);
    expect(advance(s, { type: 'place', name: 'Diner', shop: true })).toBeNull();
    expect(advance(s, { type: 'place', name: 'Thistlewick Academy' })?.title).toBe('School trip');
    expect(MISSIONS[s.index]!.title).toBe('Sweep the sky');
  });

  it('Sweep the sky wants a ride on a broom', () => {
    const s = restoreMission(at('Sweep the sky'), 0, JOBS_REV);
    expect(advance(s, { type: 'ride', kind: 'saucer' })).toBeNull();
    expect(advance(s, { type: 'ride', kind: 'broom' })?.title).toBe('Sweep the sky');
  });

  it('Window shopping wants three different shops, not one shop three times', () => {
    const s = restoreMission(at('Window shopping'), 0, JOBS_REV);
    expect(advance(s, { type: 'place', name: 'Diner', shop: true })).toBeNull();
    expect(advance(s, { type: 'place', name: 'Diner', shop: true })).toBeNull();
    expect(advance(s, { type: 'place', name: 'Diner', shop: true })).toBeNull();
    expect(s.progress).toBe(1);
    expect(advance(s, { type: 'place', name: 'Observatory' })).toBeNull(); // not a shop
    expect(advance(s, { type: 'place', name: 'Arcade', shop: true })).toBeNull();
    expect(s.progress).toBe(2);
    expect(s.seen).toEqual(['Diner', 'Arcade']);
    expect(advance(s, { type: 'place', name: 'Comic shop', shop: true })?.title).toBe('Window shopping');
    expect(s.progress).toBe(0);
    expect(s.seen).toEqual([]);
  });

  it('remembers which shops were seen across a save', () => {
    const s = restoreMission(at('Window shopping'), 2, JOBS_REV, ['Diner', 'Arcade', 7], undefined);
    expect(s.seen).toEqual(['Diner', 'Arcade']);
    expect(advance(s, { type: 'place', name: 'Arcade', shop: true })).toBeNull();
    expect(advance(s, { type: 'place', name: 'Bakery', shop: true })?.title).toBe('Window shopping');
  });

  it('a save of this job list comes back as it was', () => {
    expect(restoreMission(7, 3, JOBS_REV)).toEqual({ index: 7, progress: 3, seen: [], skip: [] });
    expect(restoreMission(999, 0, JOBS_REV).index).toBe(MISSIONS.length);
    expect(restoreMission(-4, -2, JOBS_REV)).toEqual({ index: 0, progress: 0, seen: [], skip: [] });
  });

  it('a save that named finished jobs by their English title still passes over them', () => {
    const s = restoreMission(0, 0, JOBS_REV, [], ['Stretch your legs', 'Breakfast run', 'saddle']);
    expect(s.skip).toEqual(['stretch', 'breakfast', 'saddle']);
  });

  it('a save from before the new jobs keeps what it finished and gets the new ones in turn', () => {
    // Old list: job 5 was "Scrap duty", with 2 robots down.
    const s = restoreMission(5, 2);
    expect(MISSIONS[s.index]!.title).toBe('Window shopping');
    expect(s.progress).toBe(0);
    expect(s.skip).toEqual(['stretch', 'breakfast', 'saddle', 'shortcut', 'seeing']);

    // Old list: job 9 was "Sugar rush"; everything before it is done, the three new jobs are not.
    const late = restoreMission(9, 0);
    const played: string[] = [];
    const events: GameEvent[] = [
      { type: 'place', name: 'A', shop: true }, { type: 'place', name: 'B', shop: true }, { type: 'place', name: 'C', shop: true },
      { type: 'place', name: 'Thistlewick Academy' }, { type: 'ride', kind: 'broom' }, { type: 'dimension', name: 'Candy Wasteland' },
    ];
    for (const e of events) { const done = advance(late, e); if (done) played.push(done.title); }
    expect(played).toEqual(['Window shopping', 'School trip', 'Sweep the sky', 'Sugar rush']);
    expect(MISSIONS[late.index]!.title).toBe('Slug season');
  });

  it('a save on the very first old job starts where it was, count and all', () => {
    expect(restoreMission(0, 0)).toEqual({ index: 0, progress: 0, seen: [], skip: [] });
    const s = restoreMission(4, 3); // "Seeing things", three stardust in
    expect(MISSIONS[s.index]!.title).toBe('Seeing things');
    expect(s.progress).toBe(3);
  });
});
