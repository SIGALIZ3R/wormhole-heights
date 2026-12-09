import { t } from '../i18n';
/** Raw per-player controls, before the camera turns them into world directions. */
export interface Controls {
  /** Stick-like move: x right, y forward, each -1..1. */
  moveX: number; moveY: number;
  /** Camera turn this frame, radians. */
  lookX: number; lookY: number;
  /** Where a thumbstick points right now (x right, y down), each -1..1; zero for mouse and keys. An open wheel picks by it directly. */
  stickX: number; stickY: number;
  jump: boolean; sprint: boolean;
  fire: boolean; altFire: boolean;
  up: boolean; down: boolean;
  /** Held long enough to count as a hold: the weapon wheel, or the portal destination wheel, is open. */
  wheel: boolean; destWheel: boolean;
  /** One-shot presses, true for exactly one read. */
  swap: boolean; interact: boolean; useItem: boolean; nextItem: boolean; pause: boolean; map: boolean;
  /** One-shot: switch this player's camera between over the shoulder and first person. */
  view: boolean;
  /** One-shot: a tap of the weapon wheel button (or the scroll wheel) steps through the weapons. */
  nextWeapon: boolean; prevWeapon: boolean;
  /** One-shot: a tap of the destination wheel button steps to the next portal destination. */
  nextDest: boolean;
  /** One-shot: nudge the open wheel one entry round, -1 or 1 (scroll wheel, turn keys). */
  wheelStep: number;
}

export function emptyControls(): Controls {
  return {
    moveX: 0, moveY: 0, lookX: 0, lookY: 0, stickX: 0, stickY: 0, jump: false, sprint: false, fire: false, altFire: false, up: false, down: false,
    wheel: false, destWheel: false, swap: false, interact: false, useItem: false, nextItem: false, pause: false, map: false, view: false,
    nextWeapon: false, prevWeapon: false, nextDest: false, wheelStep: 0,
  };
}

/** True if the player is doing anything at all with this device: it is the one they are holding. */
export function anyInput(c: Controls): boolean {
  for (const v of Object.values(c) as (number | boolean)[]) if (v) return true;
  return false;
}

/** Clears everything that must only be acted on once, after a simulation step has seen it. */
export function clearOneShots(c: Controls): void {
  c.swap = c.interact = c.useItem = c.nextItem = c.pause = c.map = c.view = c.nextWeapon = c.prevWeapon = c.nextDest = false;
  c.wheelStep = 0;
  c.lookX = c.lookY = 0;
}

/** A wheel button held this long (ms) is a hold that opens the wheel; let go sooner and it was a tap. */
const HOLD_MS = 180;
/** Turn speed of keys and sticks, radians per second. */
const KEY_TURN = 2.5, KEY_TILT = 1.9, STICK_TURN = 3.3, STICK_TILT = 2.3;

/** Pointer lock is refused in some embeds; the game still works with drag-to-look. */
export function lockPointer(el: HTMLElement): void {
  // A browser driven by a test must never take the real mouse of the person at the machine.
  if (navigator.webdriver) return;
  try {
    const p = el.requestPointerLock?.() as unknown as Promise<void> | undefined;
    p?.catch?.(() => undefined);
  } catch { /* not available */ }
}

/** What each action is called on one device, for prompts and menus. */
export type KeyNames = Record<'move' | 'look' | 'jump' | 'run' | 'fire' | 'altFire' | 'ride' | 'use' | 'item' | 'weapon' | 'dest' | 'swap' | 'down' | 'map' | 'pause' | 'view', string>;

/**
 * Player one's keys. The destination wheel is on Z and on Y, so the key marked Z opens it whether the keyboard is
 * laid out QWERTY or QWERTZ.
 */
export const KEYS_P1: KeyNames = {
  move: 'W A S D', look: 'Mouse', jump: 'Space', run: 'Shift', fire: 'Click / F', altFire: 'Right-click / G', ride: 'E', use: 'Q', item: 'R',
  weapon: 'X', dest: 'Z', swap: 'Tab', down: 'C', map: 'M', pause: 'Esc / P', view: 'V',
};

/** Player two's half of a shared keyboard: everything sits around I J K L, and none of it is a key player one uses. */
export const KEYS_P2: KeyNames = {
  move: 'I J K L', look: 'U O turn, 8 and , up and down', jump: 'N', run: 'Right Shift', fire: 'Enter', altFire: 'Backspace', ride: 'H', use: '7', item: '9',
  weapon: '0', dest: '.', swap: '', down: 'B', map: 'M', pause: 'P', view: '6',
};

/** The same actions on a standard gamepad, by their Xbox names (a PlayStation pad's Cross, Circle, Square and Triangle sit where A, B, X and Y do). */
export const KEYS_PAD: KeyNames = {
  move: 'Left stick', look: 'Right stick', jump: 'A', run: 'LT / L3', fire: 'RT', altFire: 'RB', ride: 'X', use: 'D-pad up', item: 'D-pad left',
  weapon: 'LB', dest: 'R3', swap: 'Y', down: 'B', map: 'Back', pause: 'Start', view: 'D-pad right',
};

const MODS: readonly (readonly [string, 'ctrlKey' | 'shiftKey' | 'altKey' | 'metaKey'])[] = [['Control', 'ctrlKey'], ['Shift', 'shiftKey'], ['Alt', 'altKey'], ['Meta', 'metaKey']];
/** What a key event says about the modifier keys, as far as the key book needs it. */
export interface KeyEventLike { code: string; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; metaKey?: boolean }

/**
 * Which keys are held, kept honest. Browsers lose key-ups: on a Mac every key let go while Command is held (a screenshot
 * shortcut, Cmd+C) never reports it, and a modifier let go while another window has the keys is not reported either. A key
 * that sticks like that is invisible on foot and fatal in the air (a stuck "down" key cancels "up" for good), so:
 * every event's own modifier flags correct the book, a Command chord is never a game key, and letting go of Command lets go
 * of everything. No DOM in here: Keyboard feeds it.
 */
export class KeyBook {
  readonly down = new Set<string>();
  /** When each held key went down (ms). */
  readonly downAt = new Map<string, number>();

  /** A key went down. True if it is a fresh press of a game key (not auto-repeat, not part of a Command chord). */
  press(e: KeyEventLike, now: number): boolean {
    this.sync(e);
    if (e.code.startsWith('Meta')) { this.clear(); return false; }
    if (e.metaKey) return false;
    if (this.down.has(e.code)) return false;
    this.down.add(e.code); this.downAt.set(e.code, now);
    return true;
  }

  /** A key came up. True if it had been held for less than `tapMs`: a tap. */
  release(e: KeyEventLike, now: number, tapMs: number): boolean {
    const tap = this.down.has(e.code) && now - (this.downAt.get(e.code) ?? 0) < tapMs;
    this.down.delete(e.code);
    this.sync(e);
    if (e.code.startsWith('Meta')) this.clear();
    return tap;
  }

  /** Drops any modifier the event says is not held (except the key the event is about). */
  private sync(e: KeyEventLike): void {
    for (const [name, flag] of MODS) {
      if (e[flag] !== false || e.code.startsWith(name)) continue;
      this.down.delete(`${name}Left`); this.down.delete(`${name}Right`);
    }
  }

  clear(): void { this.down.clear(); }

  /** Of two keys that pull opposite ways, the one pressed last wins while both are down: 1 for `plus`, -1 for `minus`, 0 for neither. */
  latest(plus: readonly string[], minus: readonly string[]): number {
    let p = -1, m = -1;
    for (const k of plus) if (this.down.has(k)) p = Math.max(p, this.downAt.get(k) ?? 0);
    for (const k of minus) if (this.down.has(k)) m = Math.max(m, this.downAt.get(k) ?? 0);
    return p < 0 && m < 0 ? 0 : p >= m ? 1 : -1;
  }
}

export class Keyboard {
  private readonly book = new KeyBook();
  private readonly down = this.book.down;
  private readonly pressed = new Set<string>();
  /** When each held key went down, to tell a tap from a hold. */
  private readonly downAt = this.book.downAt;
  private mouseDX = 0;
  private mouseDY = 0;
  private buttons = 0;
  locked = false;

  constructor(private readonly canvas: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      // A menu button that was clicked and then hidden (Start, Resume, a setting) can keep the keyboard's focus in some
      // browsers; Space and Enter would then press it again instead of flying or firing.
      const el = document.activeElement;
      if (el instanceof HTMLElement && el !== document.body && el.getClientRects().length === 0) el.blur();
      const typing = el instanceof HTMLInputElement && el.getClientRects().length > 0;
      if (!e.metaKey && !e.ctrlKey && !typing && (e.code === 'Tab' || e.code === 'Space' || e.code === 'Backspace')) e.preventDefault();
      if (this.book.press(e, performance.now())) this.pressed.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      // Noted here and not in read(), so a tap shorter than one frame still counts.
      if (this.book.release(e, performance.now(), HOLD_MS)) this.pressed.add(`Tap${e.code}`);
    });
    window.addEventListener('blur', () => { this.book.clear(); this.buttons = 0; });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') { this.book.clear(); this.buttons = 0; } });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.canvas; if (!this.locked) this.buttons = 0; });
    window.addEventListener('mousemove', (e) => {
      // Without pointer lock (embedded previews, or before the first click) dragging looks around.
      if (!this.locked && !(e.buttons & 1)) return;
      this.mouseDX += e.movementX;
      this.mouseDY += e.movementY;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (!this.locked) lockPointer(this.canvas);
      this.buttons |= 1 << e.button;
      this.pressed.add(`Mouse${e.button}`);
    });
    window.addEventListener('mouseup', (e) => { this.buttons &= ~(1 << e.button); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => { this.pressed.add(e.deltaY > 0 ? 'WheelDown' : 'WheelUp'); }, { passive: true });
  }

  private once(code: string): boolean {
    return this.pressed.delete(code);
  }

  private axis(plus: string, minus: string): number {
    return (this.down.has(plus) ? 1 : 0) - (this.down.has(minus) ? 1 : 0);
  }

  /** Down, and for long enough that it is no longer a tap. */
  private held(code: string): boolean {
    return this.down.has(code) && performance.now() - (this.downAt.get(code) ?? 0) >= HOLD_MS;
  }

  /** Global keys the game handles itself (co-op toggle). */
  take(code: string): boolean {
    return this.pressed.delete(code);
  }

  /** Call once per frame after every read, so stale presses do not pile up. */
  endFrame(): void {
    this.pressed.clear();
  }

  /** A second player sharing the keyboard (KEYS_P2). `dt` is the time since the last read, for the turn keys. */
  readP2(dt: number): Controls {
    const d = this.down;
    const c = emptyControls();
    c.moveX = this.axis('KeyL', 'KeyJ');
    c.moveY = this.axis('KeyI', 'KeyK');
    c.wheel = this.held('Digit0');
    c.destWheel = this.held('Period');
    c.nextWeapon = this.once('TapDigit0');
    c.nextDest = this.once('TapPeriod');
    const left = this.once('KeyU'), right = this.once('KeyO');
    // With a wheel open the turn keys step round it instead of turning the view.
    if (c.wheel || c.destWheel) c.wheelStep = (right ? 1 : 0) - (left ? 1 : 0);
    else { c.lookX = this.axis('KeyO', 'KeyU') * KEY_TURN * dt; c.lookY = this.axis('Comma', 'Digit8') * KEY_TILT * dt; }
    c.jump = d.has('KeyN');
    // Up and down at once is whichever was pressed last, so a key that sticks can never pin a flyer to the ground.
    const lift2 = this.book.latest(['KeyN'], ['KeyB']);
    c.up = lift2 > 0; c.down = lift2 < 0;
    c.sprint = d.has('ShiftRight');
    c.fire = d.has('Enter') || d.has('NumpadEnter') || this.once('Enter');
    c.altFire = d.has('Backspace') || this.once('Backspace');
    c.interact = this.once('KeyH');
    c.useItem = this.once('Digit7');
    c.nextItem = this.once('Digit9');
    c.view = this.once('Digit6');
    return c;
  }

  /** Reads and clears this frame's input for player one (KEYS_P1). `dt` is the time since the last read, for the arrow keys. */
  read(dt: number): Controls {
    const d = this.down;
    const c = emptyControls();
    c.moveX = this.axis('KeyD', 'KeyA');
    c.moveY = this.axis('KeyW', 'KeyS');
    c.lookX = this.mouseDX * 0.0024 + this.axis('ArrowRight', 'ArrowLeft') * KEY_TURN * dt;
    c.lookY = this.mouseDY * 0.0024 + this.axis('ArrowDown', 'ArrowUp') * KEY_TILT * dt;
    this.mouseDX = this.mouseDY = 0;
    c.jump = d.has('Space');
    c.sprint = d.has('ShiftLeft');
    // A tap shorter than one frame still counts as a shot.
    c.fire = (this.buttons & 1) !== 0 || d.has('KeyF') || this.once('KeyF') || this.once('Mouse0');
    c.altFire = (this.buttons & 4) !== 0 || d.has('KeyG') || this.once('KeyG') || this.once('Mouse2');
    // Up and down at once is whichever was pressed last, so a key that sticks can never pin a flyer to the ground.
    const lift = this.book.latest(['Space'], ['ControlLeft', 'KeyC']);
    c.up = lift > 0; c.down = lift < 0;
    c.swap = this.once('Tab');
    c.interact = this.once('KeyE');
    c.useItem = this.once('KeyQ');
    c.nextItem = this.once('KeyR');
    c.wheel = this.held('KeyX');
    c.destWheel = !c.wheel && (this.held('KeyZ') || this.held('KeyY'));
    c.nextDest = this.once('TapKeyZ') || this.once('TapKeyY');
    const scroll = (this.once('WheelDown') ? 1 : 0) - (this.once('WheelUp') ? 1 : 0);
    // The scroll wheel steps through the weapons, or round whichever wheel is open.
    if (c.wheel || c.destWheel) c.wheelStep = scroll;
    c.nextWeapon = this.once('TapKeyX') || (!c.wheelStep && scroll > 0);
    c.prevWeapon = !c.wheelStep && scroll < 0;
    c.pause = this.once('KeyP');
    c.map = this.once('KeyM');
    c.view = this.once('KeyV');
    return c;
  }
}

/** A readable name for a controller from the id the browser reports, without the vendor and product numbers. */
export function padName(id: string): string {
  if (/dualsense/i.test(id)) return t('input.pad_brand', { brand: 'DualSense' });
  if (/dualshock|playstation|\b054c\b/i.test(id)) return t('input.pad_brand', { brand: 'PlayStation' });
  if (/xbox|xinput|\b045e\b/i.test(id)) return t('input.pad_brand', { brand: 'Xbox' });
  if (/pro controller|joy-?con|nintendo|\b057e\b/i.test(id)) return t('input.pad_brand', { brand: 'Switch' });
  const plain = id
    .replace(/\([^)]*\)/g, ' ') // "(STANDARD GAMEPAD Vendor: 046d Product: c21d)"
    .replace(/\b[0-9a-f]{4}-[0-9a-f]{4}-?/gi, ' ') // "046d-c21d-" in front of the name
    .replace(/\b(vendor|product):?\s*[0-9a-f]{4}\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
  return plain ? (plain.length > 28 ? `${plain.slice(0, 27).trimEnd()}…` : plain) : t('input.pad');
}

/** Who holds what. Pads are counted in the order they were connected. */
export interface Assignment {
  /** Index into the list of connected pads for player one and player two, or -1 for no pad. */
  pads: [number, number];
  /** Player two plays on the right-hand half of the keyboard (KEYS_P2). */
  sharedKeys: boolean;
  /** How each player is controlled, in words for the menus; `p2` is empty when playing solo. */
  p1: string; p2: string;
}

/**
 * Hands out the devices. The mouse and the left of the keyboard are always player one's.
 * Solo: player one also has the first pad. Two players: with two pads or more each gets one, with a single pad it
 * goes to player two, and with none player two shares the keyboard.
 * `keep` is the pad already in player two's hands (its place in `pads`), which stays there when another one arrives.
 */
export function assignPads(pads: readonly string[], coop: boolean, keep = -1): Assignment {
  const keys = t('input.keyboard_mouse'), or = (pad: string): string => t('input.keys_or_pad', { keys, pad });
  if (!coop) return { pads: [pads.length ? 0 : -1, -1], sharedKeys: false, p1: pads.length ? or(pads[0]!) : keys, p2: '' };
  if (pads.length >= 2) {
    const two = keep >= 0 && keep < pads.length ? keep : 1, one = two === 0 ? 1 : 0;
    // Two pads of one make would read the same in a menu: call the later one "second".
    const name = (i: number, other: number): string => (pads[i] === pads[other] && i > other ? t('input.second_pad', { pad: pads[i]! }) : pads[i]!);
    return { pads: [one, two], sharedKeys: false, p1: or(name(one, two)), p2: name(two, one) };
  }
  if (pads.length === 1) return { pads: [-1, 0], sharedKeys: false, p1: keys, p2: pads[0]! };
  return { pads: [-1, -1], sharedKeys: true, p1: keys, p2: t('input.keyboard_p2') };
}

const DEAD = 0.18;
const axis = (v: number | undefined): number => (v === undefined || Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));
/** Gentle near the middle for fine aim, full speed at the rim. */
const curve = (v: number): number => Math.sign(v) * Math.abs(v) ** 1.6;

/** Standard-mapping button numbers (the layout Xbox, PlayStation and Switch Pro pads all report in Chrome). */
export const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;

interface PadSlot { index: number; name: string; now: boolean[]; before: boolean[]; axes: readonly number[]; downAt: number[]; taps: Set<number> }

/**
 * Every controller that is plugged in, found among navigator.getGamepads() as they come and go, in connection order.
 * Call poll() once a frame, then read() for each pad a player holds.
 */
export class Pads {
  private slots: PadSlot[] = [];
  /** Browser numbers of pads that were turned away, so each is only reported once. */
  private readonly refused = new Set<number>();

  constructor() {
    // Chrome only lists a pad once one of its buttons has been pressed; listening makes sure the page is told.
    if (typeof window === 'undefined') return;
    window.addEventListener('gamepadconnected', () => undefined);
    window.addEventListener('gamepaddisconnected', () => undefined);
  }

  /** Readable names of the connected pads, first connected first. */
  get names(): string[] {
    return this.slots.map((s) => s.name);
  }

  /** The browser's own number for each connected pad, in the same order as `names`: it stays the same while others come and go. */
  get ids(): number[] {
    return this.slots.map((s) => s.index);
  }

  /**
   * Takes this frame's snapshot of every pad. Returns the names of pads that arrived and left since the last call, and of
   * any that were plugged in but cannot be used: read() assumes the standard layout, and a pad the browser reports any other
   * way has its triggers on the stick axes (resting at -1, which would spin the camera) and its buttons in another order.
   */
  poll(now = performance.now()): { added: string[]; removed: string[]; unsupported: string[] } {
    const added: string[] = [], removed: string[] = [], unsupported: string[] = [];
    let list: (Gamepad | null)[] = [];
    try { list = Array.from(navigator.getGamepads?.() ?? []); } catch { /* blocked by the page's permissions */ }
    const there = list.filter((g): g is Gamepad => !!g && g.connected);
    const live = there.filter((g) => g.mapping === 'standard' && g.buttons.length >= 10);
    for (const g of there) if (!live.includes(g) && !this.refused.has(g.index)) { this.refused.add(g.index); unsupported.push(padName(g.id)); }
    for (const i of this.refused) if (!there.some((g) => g.index === i && !live.includes(g))) this.refused.delete(i);
    this.slots = this.slots.filter((s) => {
      if (live.some((g) => g.index === s.index)) return true;
      removed.push(s.name);
      return false;
    });
    for (const g of live) {
      let s = this.slots.find((o) => o.index === g.index);
      if (!s) {
        s = { index: g.index, name: padName(g.id), now: [], before: [], axes: [], downAt: [], taps: new Set() };
        this.slots.push(s);
        added.push(s.name);
      }
      s.before = s.now;
      s.now = g.buttons.map((b) => b.pressed || b.value > 0.4);
      s.axes = g.axes;
      s.taps.clear();
      s.now.forEach((on, i) => {
        if (on && !s.before[i]) s.downAt[i] = now;
        if (!on && s.before[i] && now - (s.downAt[i] ?? 0) < HOLD_MS) s.taps.add(i);
      });
    }
    return { added, removed, unsupported };
  }

  /** True on the frame `button` of the pad in `slot` goes down. */
  pressed(slot: number, button: number): boolean {
    const s = this.slots[slot];
    return !!s && !!s.now[button] && !s.before[button];
  }

  /** This frame's controls from the pad in `slot` (its place in connection order). `dt` is the time since the last read, for the look stick. */
  read(slot: number, dt: number, now = performance.now()): Controls {
    const c = emptyControls();
    const s = this.slots[slot];
    if (!s) return c;
    const b = s.now;
    const once = (i: number): boolean => !!b[i] && !s.before[i];
    const held = (i: number): boolean => !!b[i] && now - (s.downAt[i] ?? 0) >= HOLD_MS;
    c.moveX = axis(s.axes[0]);
    c.moveY = -axis(s.axes[1]);
    c.wheel = held(PAD.LB);
    c.destWheel = !c.wheel && held(PAD.R3);
    c.nextWeapon = s.taps.has(PAD.LB) || once(PAD.DOWN);
    c.nextDest = s.taps.has(PAD.R3);
    c.stickX = axis(s.axes[2]);
    c.stickY = axis(s.axes[3]);
    c.lookX = curve(c.stickX) * STICK_TURN * dt;
    c.lookY = curve(c.stickY) * STICK_TILT * dt;
    c.jump = !!b[PAD.A];
    // Both at once: the one pressed last.
    c.up = !!b[PAD.A] && (!b[PAD.B] || (s.downAt[PAD.A] ?? 0) >= (s.downAt[PAD.B] ?? 0));
    c.down = !!b[PAD.B] && !c.up;
    c.sprint = !!b[PAD.LT] || !!b[PAD.L3];
    c.fire = !!b[PAD.RT];
    c.altFire = !!b[PAD.RB];
    c.interact = once(PAD.X);
    c.swap = once(PAD.Y);
    c.useItem = once(PAD.UP);
    c.nextItem = once(PAD.LEFT);
    c.view = once(PAD.RIGHT);
    c.map = once(PAD.BACK);
    c.pause = once(PAD.START);
    return c;
  }
}

/** Two devices in one player's hands: the stronger push wins on each axis, either may press a button. */
export function merge(a: Controls, b: Controls): Controls {
  const out = emptyControls();
  for (const k of Object.keys(out) as (keyof Controls)[]) {
    const x = a[k], y = b[k];
    if (typeof x === 'number' && typeof y === 'number') (out[k] as number) = Math.abs(x) > Math.abs(y) ? x : y;
    else (out[k] as boolean) = (x as boolean) || (y as boolean);
  }
  // Climb on one device and sink on the other (a pad button that sticks, say): climbing wins, so nothing can pin a flyer down.
  if (out.up && out.down) out.down = false;
  return out;
}
