import type { Inventory } from '../sim/inventory';

const KEY = 'wormhole:save:v1';

/** What is kept between visits. Fields added after the first release are optional, so older saves still load. */
export interface Save {
  mission: number;
  progress: number;
  inventories: Inventory[];
  stars: number;
  unlocks: string[];
  outfit: string;
  paint: string;
  volume: number;
  /** Where story mode has got to; absent in saves from before it existed. `rev` is the script it counts through. */
  story?: { chapter: number; beat: number; progress: number; rev?: number };
  /** Which job list `mission` counts through (JOBS_REV), with that job's distinct answers and the jobs to pass over. */
  jobs?: number;
  seen?: string[];
  skip?: string[];
  /** Each player's portal destination, by id. */
  dests?: string[];
}

export function loadSave(): Save | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Save;
    return typeof s.mission === 'number' && Array.isArray(s.inventories) && s.inventories.length === 2 ? s : null;
  } catch { return null; }
}

export function storeSave(s: Save): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: play without saving */ }
}

/** The language the player picked on the title screen: kept under its own key, so Start over (clearSave) leaves it. */
const LANG_KEY = 'wormhole:lang';
export function loadLang(): string | null {
  try { return localStorage.getItem(LANG_KEY); } catch { return null; }
}
export function storeLang(lang: string): void {
  try { localStorage.setItem(LANG_KEY, lang); } catch { /* private mode: the choice lasts this visit */ }
}

export function clearSave(): void {
  try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}
