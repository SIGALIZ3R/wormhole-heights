/** Raw per-player controls, before the camera turns them into world directions. */
export interface Controls {
  /** Stick-like move: x right, y forward, each -1..1. */
  moveX: number; moveY: number;
  /** Camera turn this frame, radians. */
  lookX: number; lookY: number;
  jump: boolean; sprint: boolean;
  fire: boolean; altFire: boolean;
  /** One-shot presses, true for exactly one read. */
  swap: boolean; interact: boolean; useItem: boolean; nextItem: boolean; nextWeapon: boolean; pause: boolean; map: boolean;
  up: boolean; down: boolean;
}

export function emptyControls(): Controls {
  return { moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, sprint: false, fire: false, altFire: false, swap: false, interact: false, useItem: false, nextItem: false, nextWeapon: false, pause: false, map: false, up: false, down: false };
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

  constructor(private readonly canvas: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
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
    });
    window.addEventListener('mouseup', (e) => { this.buttons &= ~(1 << e.button); });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private once(code: string): boolean {
    return this.pressed.delete(code);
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
    c.sprint = d.has('ShiftLeft') || d.has('ShiftRight');
    c.fire = (this.buttons & 1) !== 0 || d.has('KeyF');
    c.altFire = (this.buttons & 4) !== 0 || d.has('KeyG');
    c.up = d.has('Space');
    c.down = d.has('ControlLeft') || d.has('KeyC');
    c.swap = this.once('Tab');
    c.interact = this.once('KeyE');
    c.useItem = this.once('KeyQ');
    c.nextItem = this.once('KeyR');
    c.nextWeapon = this.once('KeyX');
    c.pause = this.once('KeyP');
    c.map = this.once('KeyM');
    this.pressed.clear();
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
    c.pause = once(9); c.map = once(8);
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
