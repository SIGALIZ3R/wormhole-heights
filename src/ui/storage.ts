import type { Inventory } from '../sim/inventory';

const KEY = 'wormhole:save:v1';

export interface Save {
  mission: number;
  progress: number;
  inventories: Inventory[];
  stars: number;
  unlocks: string[];
  outfit: string;
  paint: string;
  volume: number;
  /** Where story mode has got to; absent in saves from before it existed. */
  story?: { chapter: number; beat: number; progress: number };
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

export function clearSave(): void {
  try { localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}
