import { loadLang, storeLang } from '../ui/storage';
import { de } from './de';
import { en, type Key } from './en';

export type { Key } from './en';
export type Lang = 'en' | 'de';
export const LANGS: readonly Lang[] = ['en', 'de'];

const TABLES: Record<Lang, Partial<Record<Key, string>>> = { en, de };

/** The browser's own language, as far as the game has one of it. */
function guess(): Lang {
  const nav = typeof navigator === 'undefined' ? '' : navigator.language ?? '';
  return /^de\b/i.test(nav) ? 'de' : 'en';
}

let lang: Lang | null = null;
const listeners = new Set<(l: Lang) => void>();

/** The language text is shown in: the player's stored choice, else the browser's language (de* is Deutsch), else English. */
export function getLang(): Lang {
  if (!lang) { const stored = loadLang(); lang = stored === 'en' || stored === 'de' ? stored : guess(); }
  return lang;
}

/** Switches the language, remembers it for next time and tells whoever is listening (the title redraws itself). */
export function setLang(l: Lang): void {
  lang = l;
  storeLang(l);
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  for (const f of listeners) f(l);
}

export function onLang(f: (l: Lang) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export type Vars = Record<string, string | number>;

/** Fills {name} placeholders. A placeholder with no value is left as it is, so a missing one shows rather than vanishes. */
export function fill(text: string, vars?: Vars): string {
  return vars ? text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : text;
}

/** The text for `key` in the current language, falling back to English, with {placeholders} filled from `vars`. */
export function t(key: Key, vars?: Vars): string {
  return fill(TABLES[getLang()][key] ?? en[key], vars);
}

/**
 * The same for a key put together at run time (`weapon.${id}.name`). An unknown key comes back as itself, so a gap
 * shows on screen instead of breaking anything; tests check that every id has its keys.
 */
export function tk(key: string, vars?: Vars): string {
  return key in en ? t(key as Key, vars) : key;
}

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/**
 * A world's or a place's name as the player reads it ("Candy Wasteland" is "Zuckerödland" in German). The English name
 * stays the id everywhere else (events, saves, portal links); only what is shown goes through here. A name with no
 * place.* key (a shop, a street) is shown as it is.
 */
export function placeName(name: string): string {
  const k = `place.${slug(name)}`;
  return k in en ? t(k as Key) : name;
}

/** The other way: the English name behind a shown one, or the text itself (the HUD picks icons by English names). */
export function englishPlace(shown: string): string {
  for (const k of Object.keys(en) as Key[]) if (k.startsWith('place.') && t(k) === shown) return en[k];
  return shown;
}

/** The {placeholders} a text uses, sorted: German must use the same ones as English. */
export function placeholders(text: string): string[] {
  return [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort();
}

/**
 * Gives every entry of a data table getters for its text fields, read from `${prefix}.${id}.${field}` each time they
 * are read: the table keeps its shape (WEAPONS.laser.name), and a language switch shows at once.
 */
export function localize<T extends object, F extends string>(table: Record<string, T>, prefix: string, fields: readonly F[]): Record<string, T & Record<F, string>> {
  for (const [id, entry] of Object.entries(table)) {
    for (const f of fields) Object.defineProperty(entry, f, { get: () => tk(`${prefix}.${id}.${f}`), enumerable: true, configurable: true });
  }
  return table as Record<string, T & Record<F, string>>;
}

/**
 * A painted sign's text: the lettering the bunker floors build out of blocks when the world loads. A line break in the
 * text starts a new line on the board. The sign fonts have capitals, digits and a few marks only, so umlauts are
 * written out the way a sign painter without them would (Ä as AE).
 */
export function signText(key: Key): string {
  return t(key).toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/[„“”]/g, "'");
}
export function signLines(key: Key): string[] {
  return signText(key).split('\n');
}
