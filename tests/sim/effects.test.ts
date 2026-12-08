import { describe, expect, it } from 'vitest';
import { ITEMS, addEffect, has, modify, strength, tickEffects, type ActiveEffect } from '../../src/sim/effects';
import { createInventory, grantWeapon, nextItem, nextWeapon, takeItem, tickInventory, tryFire } from '../../src/sim/inventory';
import { BASE_STATS } from '../../src/sim/player';

describe('effects', () => {
  it('stacks different items and refreshes a repeated one', () => {
    const list: ActiveEffect[] = [];
    addEffect(list, 'brew'); addEffect(list, 'turbo');
    tickEffects(list, 5);
    addEffect(list, 'brew');
    expect(list).toHaveLength(2);
    expect(list.find((e) => e.id === 'brew')!.left).toBe(ITEMS.brew.seconds);
    expect(list.find((e) => e.id === 'turbo')!.left).toBe(ITEMS.turbo.seconds - 5);
  });

  it('growing cancels shrinking and the other way round', () => {
    const list: ActiveEffect[] = [];
    addEffect(list, 'bulk'); addEffect(list, 'shrink');
    expect(has(list, 'bulk')).toBe(false);
    expect(has(list, 'shrink')).toBe(true);
  });

  it('expires and reports what ended', () => {
    const list: ActiveEffect[] = [];
    addEffect(list, 'turbo');
    expect(tickEffects(list, ITEMS.turbo.seconds - 1)).toEqual([]);
    expect(tickEffects(list, 2)).toEqual(['turbo']);
    expect(list).toHaveLength(0);
  });

  it('bends the stats in the advertised direction at full strength', () => {
    const at = (id: Parameters<typeof addEffect>[1]): ReturnType<typeof modify> => {
      const list: ActiveEffect[] = [];
      addEffect(list, id);
      tickEffects(list, 3); // past the fade-in
      expect(strength(list, id)).toBe(1);
      return modify(BASE_STATS.mick, list);
    };
    expect(at('bulk').stats.scale).toBeCloseTo(3);
    expect(at('bulk').stats.smash).toBe(true);
    expect(at('shrink').stats.scale).toBeCloseTo(0.35);
    expect(at('turbo').stats.speed).toBeCloseTo(BASE_STATS.mick.speed * 2);
    expect(at('turbo').stats.airJumps).toBe(2);
    expect(at('leaf').stats.gravity).toBeLessThan(BASE_STATS.mick.gravity * 0.4);
    expect(at('leaf').worldSpeed).toBeLessThan(0.5);
    expect(at('brew').stats.wobble).toBeGreaterThan(0.7);
    expect(at('brew').damage).toBe(1.5);
    expect(modify(BASE_STATS.mick, []).stats).toEqual(BASE_STATS.mick);
  });
});

describe('inventory', () => {
  it('uses items up and moves on to one you still have', () => {
    const inv = createInventory();
    expect(takeItem(inv)).toBe('brew');
    expect(inv.items.brew).toBe(0);
    expect(inv.item).toBe('drops');
    for (const id of Object.keys(inv.items) as (keyof typeof inv.items)[]) inv.items[id] = 0;
    expect(takeItem(inv)).toBeNull();
    nextItem(inv);
    expect(inv.item).toBe('leaf');
  });

  it('fires within cooldown and energy limits', () => {
    const inv = createInventory();
    inv.weapon = 'laser';
    expect(tryFire(inv)).toBe(true);
    expect(tryFire(inv)).toBe(false); // cooling down
    inv.cooldown = 0; inv.energy = 2;
    expect(tryFire(inv)).toBe(false); // flat
    tickInventory(inv, 5);
    expect(tryFire(inv)).toBe(true);
  });

  it('cycles only weapons you own', () => {
    const inv = createInventory();
    nextWeapon(inv); expect(inv.weapon).toBe('wrench');
    nextWeapon(inv); expect(inv.weapon).toBe('laser');
    nextWeapon(inv); expect(inv.weapon).toBe('portal');
    expect(grantWeapon(inv, 'goo')).toBe(true);
    expect(grantWeapon(inv, 'goo')).toBe(false);
    nextWeapon(inv); nextWeapon(inv); nextWeapon(inv); expect(inv.weapon).toBe('goo');
  });
});
