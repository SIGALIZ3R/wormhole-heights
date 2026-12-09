import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { englishPlace, fill, getLang, placeholders, placeName, setLang, signLines, signText, t, tk } from '../../src/i18n';
import { de } from '../../src/i18n/de';
import { en, type Key } from '../../src/i18n/en';
import { OUTFITS } from '../../src/render/characters';
import { PAINTS } from '../../src/render/props';
import { ITEM_IDS, ITEMS } from '../../src/sim/effects';
import { WEAPON_IDS, WEAPONS } from '../../src/sim/inventory';
import { ACT_LINES, ACT_POSES, type ActKind } from '../../src/sim/acts';
import { MISSIONS } from '../../src/sim/missions';
import { listDestinations, placeId, worldId } from '../../src/sim/portals';
import { DIMENSIONS } from '../../src/world/dimensions';
import { VEHICLES, type VehicleKind } from '../../src/sim/vehicles';
import { BUNKER } from '../../src/world/bunker';

const keys = Object.keys(en) as Key[];

describe('t()', () => {
  afterEach(() => setLang('en'));

  it('fills placeholders and leaves an unknown one showing', () => {
    expect(fill('Hold {key} for {what}', { key: 'Z', what: 'the wheel' })).toBe('Hold Z for the wheel');
    expect(fill('Hold {key}', {})).toBe('Hold {key}');
    expect(t('keys.hold', { key: 'X' })).toBe('Hold X');
  });

  it('shows German where there is German and English where there is not', () => {
    setLang('de');
    expect(getLang()).toBe('de');
    expect(t('title.start')).toBe(de['title.start']);
    const missing = keys.find((k) => de[k] === undefined)!;
    expect(t(missing)).toBe(en[missing]);
    setLang('en');
    expect(t('title.start')).toBe('Start');
  });

  it('gives back a run-time key it does not know as itself', () => {
    expect(tk('weapon.portal.name')).toBe(en['weapon.portal.name']);
    expect(tk('no.such.key')).toBe('no.such.key');
  });
});

describe('the tables', () => {
  it('has no empty English line', () => {
    for (const k of keys) expect(en[k].trim(), k).not.toBe('');
  });

  it('has German only for keys English has, with the same placeholders', () => {
    for (const [k, v] of Object.entries(de)) {
      expect(k in en, k).toBe(true);
      expect(v!.trim(), k).not.toBe('');
      expect(placeholders(v!), k).toEqual(placeholders(en[k as Key]));
    }
  });

  it('has a line for every name the game builds a key for', () => {
    const want = [
      ...WEAPON_IDS.flatMap((id) => [`weapon.${id}.name`, `weapon.${id}.blurb`]),
      ...ITEM_IDS.flatMap((id) => [`item.${id}.name`, `item.${id}.blurb`]),
      ...MISSIONS.flatMap((m) => [`mission.${m.id}.title`, `mission.${m.id}.brief`]),
      ...(Object.keys(VEHICLES) as VehicleKind[]).map((k) => `vehicle.${k}.label`),
      ...Object.keys(OUTFITS).map((id) => `look.${id}`),
      ...Object.keys(PAINTS).map((id) => `look.${id}`),
      ...BUNKER.floors.map((f) => f.blurb),
      ...(Object.keys(ACT_POSES) as ActKind[]).flatMap((k) => Array.from({ length: ACT_LINES }, (_, i) => `act.${k}.${i + 1}`)),
    ];
    for (const k of want) expect(k in en, k).toBe(true);
    // And the getters read them: nothing shows a raw key.
    for (const id of WEAPON_IDS) expect(WEAPONS[id].name).not.toContain('.');
    for (const id of ITEM_IDS) expect(ITEMS[id].blurb).not.toMatch(/^item\./);
  });
});

describe('painted signs', () => {
  const dir = new URL('../../src/world/bunker/', import.meta.url);
  const used = readdirSync(dir).filter((f) => /^f\d\d\.ts$/.test(f)).flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/'(sign\.[a-z0-9_.]+)'/g)].map((m) => m[1]!));

  it('has a line for every sign the bunker floors letter, and no sign line nobody letters', () => {
    expect(used.length).toBeGreaterThan(150);
    for (const k of used) expect(k in en, k).toBe(true);
    const signs = keys.filter((k) => k.startsWith('sign.'));
    for (const k of signs) expect(used, k).toContain(k);
  });

  it('splits a sign into its lines and writes umlauts out for the sign fonts', () => {
    expect(signLines('sign.f08.no_refunds')).toEqual(['NO REFUNDS.', 'NO PREFUNDS.']);
    setLang('de');
    const table = de as Record<string, string | undefined>;
    const saved = table['sign.f02.juice'];
    table['sign.f02.juice'] = 'Säfte für Größe';
    expect(signText('sign.f02.juice')).toBe('SAEFTE FUER GROESSE');
    if (saved === undefined) delete table['sign.f02.juice']; else table['sign.f02.juice'] = saved;
    setLang('en');
  });
});


describe('German is complete', () => {
  it('has every key', () => {
    expect(keys.filter((k) => de[k] === undefined)).toEqual([]);
  });
});

describe('places by name', () => {
  afterEach(() => setLang('en'));
  const places = keys.filter((k) => k.startsWith('place.'));

  it('shows a world or place in the language picked and keeps its English name as the id', () => {
    const worlds = DIMENSIONS.map((d) => ({ name: d.name, x: d.x, y: 0, z: d.z }));
    setLang('de');
    const dests = listDestinations({ name: 'Home', x: 0, y: 0, z: 0 }, worlds, [{ name: 'Observatory', x: 1, y: 0, z: 1 }]);
    const candy = dests.find((d) => d.id === worldId('Candy Wasteland'))!;
    expect(candy.name).toBe(de['place.candy_wasteland']);
    expect(dests.find((d) => d.id === placeId('Observatory'))!.name).toBe(de['place.observatory']);
    expect(englishPlace(de['place.low_gravity_moon']!)).toBe('Low-Gravity Moon');
    expect(placeName('Pawn shop')).toBe('Pawn shop');
    setLang('en');
    expect(candy.name).toBe('Candy Wasteland');
  });

  it('names a place in every German line just as the wheel shows it, wherever the English line names it', () => {
    for (const k of keys) {
      if (k.startsWith('place.') || k.startsWith('sign.') || !de[k]) continue;
      for (const pk of places) {
        if (!en[k].includes(en[pk])) continue;
        expect(de[k], `${k} names ${en[pk]}`).toContain(de[pk]!);
      }
    }
  });

  it('has a place line for every world', () => {
    for (const d of DIMENSIONS) expect(places.some((k) => en[k] === d.name), d.name).toBe(true);
  });
});
