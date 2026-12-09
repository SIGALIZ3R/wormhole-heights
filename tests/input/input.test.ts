import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEYS_P1, KEYS_P2, KEYS_PAD, KeyBook, PAD, Pads, clearOneShots, emptyControls, merge } from '../../src/input/input';

const HOLD = 180;

describe('the key book', () => {
  it('knows a fresh press from auto-repeat and a tap from a hold', () => {
    const k = new KeyBook();
    expect(k.press({ code: 'Space' }, 0)).toBe(true);
    expect(k.press({ code: 'Space' }, 30)).toBe(false);
    expect(k.down.has('Space')).toBe(true);
    expect(k.release({ code: 'Space' }, 100, HOLD)).toBe(true);
    expect(k.down.has('Space')).toBe(false);
    k.press({ code: 'KeyX' }, 200);
    expect(k.release({ code: 'KeyX' }, 600, HOLD)).toBe(false);
  });

  it('never takes a Command chord for a game key, and lets go of everything when Command comes up', () => {
    // On a Mac a key let go while Command is held never reports it: Cmd+C used to leave "down" held for ever.
    const k = new KeyBook();
    k.press({ code: 'KeyW', metaKey: false }, 0);
    k.press({ code: 'MetaLeft', metaKey: true }, 10);
    expect(k.press({ code: 'KeyC', metaKey: true }, 20)).toBe(false);
    expect(k.down.has('KeyC')).toBe(false);
    k.release({ code: 'MetaLeft', metaKey: false }, 30, HOLD);
    expect(k.down.size).toBe(0);
  });

  it('drops a modifier whose key-up went missing as soon as any event says it is not held', () => {
    const k = new KeyBook();
    k.press({ code: 'ControlLeft', ctrlKey: true }, 0);
    k.press({ code: 'ShiftLeft', ctrlKey: true, shiftKey: true }, 5);
    // The key-ups were swallowed (a system shortcut took the keyboard). The next key says neither is down.
    k.press({ code: 'Space', ctrlKey: false, shiftKey: false }, 500);
    expect([...k.down]).toEqual(['Space']);
    // An event that does not say (a synthetic one) changes nothing.
    k.press({ code: 'ControlLeft', ctrlKey: true }, 600);
    k.press({ code: 'KeyW' }, 700);
    expect(k.down.has('ControlLeft')).toBe(true);
  });

  it('of up and down held together, the one pressed last wins: a stuck sink key cannot pin a flyer down', () => {
    const k = new KeyBook();
    expect(k.latest(['Space'], ['ControlLeft', 'KeyC'])).toBe(0);
    k.press({ code: 'KeyC' }, 0); // stuck
    expect(k.latest(['Space'], ['ControlLeft', 'KeyC'])).toBe(-1);
    k.press({ code: 'Space' }, 5000);
    expect(k.latest(['Space'], ['ControlLeft', 'KeyC'])).toBe(1);
    k.release({ code: 'Space' }, 6000, HOLD);
    expect(k.latest(['Space'], ['ControlLeft', 'KeyC'])).toBe(-1);
    // And the other way round: sinking while still holding up.
    const j = new KeyBook();
    j.press({ code: 'Space' }, 0); j.press({ code: 'KeyC' }, 100);
    expect(j.latest(['Space'], ['ControlLeft', 'KeyC'])).toBe(-1);
  });
});

describe('two devices in one pair of hands', () => {
  it('either may press a button, and the stronger push wins on a stick', () => {
    const kb = emptyControls(), pad = emptyControls();
    kb.moveY = 1; pad.moveY = -0.3; pad.fire = true;
    expect(merge(kb, pad)).toMatchObject({ moveY: 1, fire: true, up: false, down: false });
  });

  it('climbs when one says up and the other says down', () => {
    const kb = emptyControls(), pad = emptyControls();
    kb.up = true; pad.down = true;
    expect(merge(kb, pad)).toMatchObject({ up: true, down: false });
    kb.up = false;
    expect(merge(kb, pad)).toMatchObject({ up: false, down: true });
  });
});

describe('the first-person switch', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('has its own key for each player, taken by nothing else on that device', () => {
    expect([KEYS_P1.view, KEYS_P2.view, KEYS_PAD.view]).toEqual(['V', '6', 'D-pad right']);
    for (const keys of [KEYS_P1, KEYS_P2, KEYS_PAD]) {
      const others = Object.entries(keys).filter(([k]) => k !== 'view').flatMap(([, v]) => v.split(/ \/ | /));
      expect(others).not.toContain(keys.view);
    }
    expect(KEYS_PAD.item).toBe('D-pad left');
  });

  it('is a one-shot that either device can press', () => {
    const kb = emptyControls(), pad = emptyControls();
    pad.view = true;
    const c = merge(kb, pad);
    expect(c.view).toBe(true);
    clearOneShots(c);
    expect(c.view).toBe(false);
  });

  it('is D-pad right on a gamepad, once per press, and D-pad left still steps the item', () => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { index: 0, id: 'Xbox Wireless Controller', connected: true, mapping: 'standard', buttons, axes: [0, 0, 0, 0] };
    vi.stubGlobal('navigator', { getGamepads: () => [pad] });
    const pads = new Pads();
    pads.poll(0);
    buttons[PAD.RIGHT]!.pressed = true;
    pads.poll(16);
    expect(pads.read(0, 1 / 60, 16)).toMatchObject({ view: true, nextItem: false });
    pads.poll(32);
    expect(pads.read(0, 1 / 60, 32).view).toBe(false); // still held: not a second press
    buttons[PAD.RIGHT]!.pressed = false; buttons[PAD.LEFT]!.pressed = true;
    pads.poll(48);
    expect(pads.read(0, 1 / 60, 48)).toMatchObject({ view: false, nextItem: true });
  });
});
