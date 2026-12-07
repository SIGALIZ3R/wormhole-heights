/** Raw per-player controls, before the camera turns them into world directions. */
export interface Controls {
  /** Stick-like move: x right, y forward, each -1..1. */
  moveX: number; moveY: number;
  /** Camera turn this frame, radians. */
  lookX: number; lookY: number;
  jump: boolean; sprint: boolean;
  fire: boolean; altFire: boolean;
  /** One-shot presses, true for exactly one read. */
  swap: boolean; interact: boolean; useItem: boolean; nextItem: boolean; nextWeapon: boolean; pause: boolean; map: boolean; dial: boolean;
  up: boolean; down: boolean;
  /** Held: the weapon wheel is open and looking around picks from it. */
  wheel: boolean;
  /** One-shot: step back through the weapons. */
  prevWeapon: boolean;
}

export function emptyControls(): Controls {
  return { moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, sprint: false, fire: false, altFire: false, swap: false, interact: false, useItem: false, nextItem: false, nextWeapon: false, pause: false, map: false, dial: false, up: false, down: false, wheel: false, prevWeapon: false };
}

/** Pointer lock is refused in some embeds; the game still works with drag-to-look. */
export function lockPointer(el: HTMLElement): void {
  try {
    const p = el.requestPointerLock?.() as unknown as Promise<void> | undefined;
    p?.catch?.(() => undefined);
  } catch { /* not available */ }
}

export class Keyboard {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private mouseDX = 0;
  private mouseDY = 0;
  private buttons = 0;
  locked = false;
  private wheelDownAt = 0;

  constructor(private readonly canvas: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      if (!this.down.has(e.code)) { this.pressed.add(e.code); if (e.code === 'KeyX') this.wheelDownAt = performance.now(); }
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      // A short press of the wheel key is a tap: step to the next weapon.
      if (e.code === 'KeyX' && performance.now() - this.wheelDownAt < 220) this.pressed.add('TapX');
      this.down.delete(e.code);
    });
    window.addEventListener('blur', () => { this.down.clear(); this.buttons = 0; });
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

  /** Global keys the game handles itself (co-op toggle, volume). */
  take(code: string): boolean {
    return this.pressed.delete(code);
  }

  /** Call once per frame after every read, so stale presses do not pile up. */
  endFrame(): void {
    this.pressed.clear();
  }

  /** A second player sharing the keyboard: IJKL move, U/O turn, N jump, B fire, Y interact, H use item. */
  readP2(): Controls {
    const d = this.down;
    const c = emptyControls();
    c.moveX = (d.has('KeyL') ? 1 : 0) - (d.has('KeyJ') ? 1 : 0);
    c.moveY = (d.has('KeyI') ? 1 : 0) - (d.has('KeyK') ? 1 : 0);
    c.lookX = ((d.has('KeyO') ? 1 : 0) - (d.has('KeyU') ? 1 : 0)) * 0.04;
    c.jump = c.up = d.has('KeyN');
    c.down = d.has('Comma');
    c.sprint = d.has('ShiftRight');
    c.fire = d.has('KeyB');
    c.altFire = d.has('KeyV');
    c.interact = this.once('KeyY');
    c.useItem = this.once('KeyH');
    c.nextItem = this.once('Digit8');
    c.nextWeapon = this.once('Digit9');
    c.dial = this.once('Digit0');
    return c;
  }

  /** Reads and clears this frame's input. */
  read(): Controls {
    const d = this.down;
    const c = emptyControls();
    c.moveX = (d.has('KeyD') ? 1 : 0) - (d.has('KeyA') ? 1 : 0);
    c.moveY = (d.has('KeyW') ? 1 : 0) - (d.has('KeyS') ? 1 : 0);
    const arrowX = (d.has('ArrowRight') ? 1 : 0) - (d.has('ArrowLeft') ? 1 : 0);
    const arrowY = (d.has('ArrowDown') ? 1 : 0) - (d.has('ArrowUp') ? 1 : 0);
    c.lookX = this.mouseDX * 0.0024 + arrowX * 0.04;
    c.lookY = this.mouseDY * 0.0024 + arrowY * 0.03;
    this.mouseDX = this.mouseDY = 0;
    c.jump = d.has('Space');
    c.sprint = d.has('ShiftLeft');
    // A tap shorter than one frame still counts as a shot.
    c.fire = (this.buttons & 1) !== 0 || d.has('KeyF') || this.once('KeyF') || this.once('Mouse0');
    c.altFire = (this.buttons & 4) !== 0 || d.has('KeyG') || this.once('KeyG') || this.once('Mouse2');
    c.up = d.has('Space');
    c.down = d.has('ControlLeft') || d.has('KeyC');
    c.swap = this.once('Tab');
    c.interact = this.once('KeyE');
    c.useItem = this.once('KeyQ');
    c.nextItem = this.once('KeyR');
    c.nextWeapon = this.once('WheelDown') || this.once('TapX');
    c.prevWeapon = this.once('WheelUp');
    c.wheel = d.has('KeyX');
    c.pause = this.once('KeyP');
    c.map = this.once('KeyM');
    c.dial = this.once('KeyZ');
    return c;
  }
}

const DEAD = 0.18;
const axis = (v: number | undefined): number => (v === undefined || Math.abs(v) < DEAD ? 0 : v);

/** Standard-mapping gamepad. Keeps its own edge detection for one-shot buttons. */
export class Pad {
  private last: boolean[] = [];
  constructor(readonly slot: number) {}

  get connected(): boolean {
    return !!navigator.getGamepads?.()[this.slot];
  }

  read(): Controls {
    const c = emptyControls();
    const gp = navigator.getGamepads?.()[this.slot];
    if (!gp) return c;
    const b = gp.buttons.map((x) => x.pressed);
    const once = (i: number): boolean => !!b[i] && !this.last[i];
    c.moveX = axis(gp.axes[0]);
    c.moveY = -axis(gp.axes[1]);
    c.lookX = axis(gp.axes[2]) * 0.05;
    c.lookY = axis(gp.axes[3]) * 0.035;
    c.jump = !!b[0]; c.up = !!b[0]; c.down = !!b[1];
    c.sprint = !!b[10] || !!b[6];
    c.fire = !!b[7]; c.altFire = !!b[5];
    c.interact = once(2); c.swap = once(3); c.useItem = once(4);
    c.nextItem = once(14) || once(15); c.nextWeapon = once(12) || once(13);
    c.pause = once(9); c.map = once(8); c.dial = once(11);
    this.last = b;
    return c;
  }
}

/** Keyboard and pad together for a solo player. */
export function merge(a: Controls, b: Controls): Controls {
  const out = emptyControls();
  for (const k of Object.keys(out) as (keyof Controls)[]) {
    const x = a[k], y = b[k];
    if (typeof x === 'number' && typeof y === 'number') (out[k] as number) = Math.abs(x) > Math.abs(y) ? x : y;
    else (out[k] as boolean) = (x as boolean) || (y as boolean);
  }
  return out;
}
