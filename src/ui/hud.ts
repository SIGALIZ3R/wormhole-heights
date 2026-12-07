import { ITEMS, type ActiveEffect, type ItemId } from '../sim/effects';

const css = `
.wh-seat { position:absolute; top:0; bottom:0; overflow:hidden; }
.wh-fx { position:absolute; inset:0; pointer-events:none; }
.wh-panel { position:absolute; left:16px; top:14px; background:#1d1b2acc; border:3px solid #1d1b2a; border-radius:14px; padding:8px 14px; font-weight:800; box-shadow:0 4px 0 #1d1b2a; min-width:190px; }
.wh-name { font-size:20px; }
.wh-bar { height:9px; border-radius:6px; background:#0008; margin-top:5px; overflow:hidden; }
.wh-bar i { display:block; height:100%; border-radius:6px; }
.wh-mission { font-size:12px; font-weight:700; margin-top:7px; max-width:230px; line-height:1.35; }
.wh-mission b { color:#ffd84a; }
.wh-kit { position:absolute; right:16px; bottom:14px; text-align:right; font-weight:800; font-size:14px; background:#1d1b2acc; border:3px solid #1d1b2a; border-radius:14px; padding:8px 14px; box-shadow:0 4px 0 #1d1b2a; line-height:1.5; }
.wh-kit small { font-weight:600; opacity:.75; }
.wh-effects { position:absolute; left:16px; top:150px; display:flex; flex-direction:column; gap:5px; }
.wh-chip { font-size:12px; font-weight:800; padding:3px 10px; border-radius:999px; border:2px solid #1d1b2a; color:#1d1b2a; width:max-content; }
.wh-prompt { position:absolute; left:50%; bottom:22%; transform:translateX(-50%); background:#fff; color:#1d1b2a; font-weight:800; padding:6px 16px; border-radius:999px; border:3px solid #1d1b2a; white-space:nowrap; }
.wh-toast { position:absolute; left:50%; top:16%; transform:translateX(-50%); background:#ffd84a; color:#1d1b2a; font-weight:800; padding:8px 18px; border-radius:999px; border:3px solid #1d1b2a; transition:opacity .3s; text-align:center; max-width:80%; }
.wh-cross { position:absolute; left:50%; top:50%; width:8px; height:8px; margin:-6px 0 0 -6px; border:2px solid #fff; border-radius:50%; box-shadow:0 0 0 2px #1d1b2a; }
.wh-hurt { position:absolute; inset:0; box-shadow:inset 0 0 90px 30px #e5484d; opacity:0; transition:opacity .25s; }
.wh-help { position:absolute; left:16px; bottom:14px; font-size:11.5px; line-height:1.6; background:#1d1b2a99; border-radius:10px; padding:8px 12px; max-width:min(560px,60vw); }
.wh-help b { color:#ffd84a; }
.wh-start, .wh-pause { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; background:radial-gradient(circle at 50% 40%, #7b4fd6dd, #0b1020f2); pointer-events:auto; text-align:center; z-index:5; }
.wh-start { cursor:pointer; }
.wh-start h1, .wh-pause h1 { font-size:clamp(40px,8vw,96px); margin:0; color:#b8f24a; text-shadow:0 6px 0 #1d1b2a, 0 0 40px #23b5af; transform:rotate(-3deg); }
.wh-pause h1 { font-size:54px; }
.wh-start p { font-size:18px; font-weight:700; margin:18px 0 0; }
.wh-start small { opacity:.75; margin-top:10px; max-width:560px; line-height:1.5; }
.wh-pause .row { margin-top:16px; display:flex; gap:10px; align-items:center; flex-wrap:wrap; justify-content:center; font-weight:700; }
.wh-pause button { font:inherit; font-weight:800; padding:8px 16px; border-radius:12px; border:3px solid #1d1b2a; background:#ffd84a; color:#1d1b2a; cursor:pointer; box-shadow:0 3px 0 #1d1b2a; }
.wh-pause button.on { background:#b8f24a; }
.wh-pause button.quiet { background:#fff; }
.wh-pause .keys { margin-top:20px; font-size:12.5px; line-height:1.7; opacity:.9; max-width:720px; }
.wh-pause .keys b { color:#ffd84a; }
.wh-split { position:absolute; top:0; bottom:0; left:50%; width:4px; margin-left:-2px; background:#1d1b2a; display:none; }
`;

let styled = false;

/** One player's slice of the screen: health, kit, effects, prompts, and the full-view trip overlay. */
export class SeatHud {
  readonly el = document.createElement('div');
  private readonly fx: HTMLElement;
  private readonly name: HTMLElement;
  private readonly health: HTMLElement;
  private readonly energy: HTMLElement;
  private readonly mission: HTMLElement;
  private readonly kit: HTMLElement;
  private readonly effects: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly hurt: HTMLElement;
  private toastTimer = 0;
  private last = '';

  constructor(parent: HTMLElement) {
    this.el.className = 'wh-seat';
    this.el.innerHTML = `
      <div class="wh-fx"></div><div class="wh-hurt"></div><div class="wh-cross"></div>
      <div class="wh-panel"><div class="wh-name" data-testid="active-name"></div>
        <div class="wh-bar"><i class="hp" style="background:#ff6fb0"></i></div><div class="wh-bar"><i class="en" style="background:#7dffb0"></i></div>
        <div class="wh-mission" data-testid="mission"></div></div>
      <div class="wh-effects" data-testid="effects"></div>
      <div class="wh-kit" data-testid="kit"></div>
      <div class="wh-prompt" style="display:none"></div>
      <div class="wh-toast" style="opacity:0"></div>`;
    parent.append(this.el);
    const q = (s: string): HTMLElement => this.el.querySelector(s)!;
    this.fx = q('.wh-fx'); this.name = q('.wh-name'); this.health = q('.hp'); this.energy = q('.en'); this.mission = q('.wh-mission');
    this.kit = q('.wh-kit'); this.effects = q('.wh-effects'); this.prompt = q('.wh-prompt'); this.toast = q('.wh-toast'); this.hurt = q('.wh-hurt');
  }

  layout(left: number, width: number, visible: boolean): void {
    this.el.style.display = visible ? '' : 'none';
    this.el.style.left = `${left * 100}%`;
    this.el.style.width = `${width * 100}%`;
  }

  update(s: { name: string; health: number; energy: number; mission: string; kit: string; prompt: string; effects: ActiveEffect[] }): void {
    if (this.name.textContent !== s.name) this.name.textContent = s.name;
    this.health.style.width = `${Math.max(0, s.health)}%`;
    this.energy.style.width = `${s.energy}%`;
    const key = s.mission + '|' + s.kit + '|' + s.prompt + '|' + s.effects.map((e) => e.id + Math.ceil(e.left)).join(',');
    if (key === this.last) return;
    this.last = key;
    this.mission.innerHTML = s.mission;
    this.kit.innerHTML = s.kit;
    this.prompt.style.display = s.prompt ? '' : 'none';
    this.prompt.textContent = s.prompt;
    this.effects.innerHTML = s.effects.map((e) => `<div class="wh-chip" data-effect="${e.id}" style="background:#${ITEMS[e.id].color.toString(16).padStart(6, '0')}">${ITEMS[e.id].name} ${Math.ceil(e.left)}s</div>`).join('');
  }

  /** The look of each trip, layered over this player's view only. `k` maps effect to strength 0..1. */
  trip(k: Partial<Record<ItemId, number>>, time: number): void {
    const filters: string[] = [];
    const drops = k.drops ?? 0, leaf = k.leaf ?? 0, brew = k.brew ?? 0, turbo = k.turbo ?? 0;
    if (drops > 0) filters.push(`hue-rotate(${Math.round(time * 90) % 360}deg) saturate(${1 + drops * 1.6}) contrast(${1 + drops * 0.15})`);
    if (leaf > 0) filters.push(`blur(${(leaf * 1.2).toFixed(2)}px) sepia(${(leaf * 0.35).toFixed(2)}) hue-rotate(${Math.round(leaf * 50)}deg)`);
    if (brew > 0) filters.push(`blur(${(brew * (0.6 + Math.sin(time * 2) * 0.5)).toFixed(2)}px)`);
    if (turbo > 0) filters.push(`contrast(${1 + turbo * 0.25}) saturate(${1 + turbo * 0.5})`);
    const f = filters.join(' ');
    if (this.fx.style.backdropFilter !== f) { this.fx.style.backdropFilter = f; (this.fx.style as unknown as Record<string, string>).webkitBackdropFilter = f; }
  }

  flashHurt(): void {
    this.hurt.style.opacity = '0.8';
    window.setTimeout(() => (this.hurt.style.opacity = '0'), 180);
  }

  say(text: string, seconds = 2.8): void {
    this.toast.textContent = text;
    this.toast.style.opacity = '1';
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toast.style.opacity = '0'), seconds * 1000);
  }
}

export interface PauseHooks {
  onResume: () => void;
  onCoop: () => boolean;
  onVolume: (v: number) => void;
  onMusic: () => boolean;
  onOutfit: () => string;
  onPaint: () => string;
  onReset: () => void;
}

export const HELP = `<b>WASD</b> move · <b>Mouse</b> look (or drag) · <b>Space</b> jump ×2 · <b>Shift</b> run · <b>Tab</b> switch · <b>E</b> ride / get off · <b>Q</b> use item · <b>R</b> next item · <b>X</b> next weapon · <b>Click / F</b> fire · <b>Right-click / G</b> second portal · <b>Z</b> portal dial · <b>M</b> map · <b>P</b> pause, co-op, settings`;

/** Title screen, pause menu, help line and the split-screen divider. */
export class Shell {
  readonly seats: HTMLElement;
  private readonly pause: HTMLElement;
  private readonly split: HTMLElement;
  private readonly start: HTMLElement;

  constructor(parent: HTMLElement, onStart: () => void, hooks: PauseHooks, volume: number) {
    if (!styled) { const style = document.createElement('style'); style.textContent = css; document.head.append(style); styled = true; }
    parent.innerHTML = `
      <div class="wh-seats"></div><div class="wh-split"></div>
      <div class="wh-help">${HELP}</div>
      <div class="wh-pause" style="display:none" data-testid="pause"><h1>Paused</h1>
        <div class="row"><button data-a="resume">Back to the game</button><button data-a="coop" data-testid="coop">Two players: off</button></div>
        <div class="row">Volume <input type="range" min="0" max="100" value="${Math.round(volume * 100)}" data-a="volume"><button data-a="music" class="on">Music: on</button></div>
        <div class="row"><button data-a="outfit" class="quiet">Outfit: default</button><button data-a="paint" class="quiet">Saucer paint: default</button><button data-a="reset" class="quiet">Start over</button></div>
        <div class="keys">${HELP}<br><b>Vehicles:</b> car steers with A/D, saucer climbs with <b>Space</b> and sinks with <b>C</b>, hold fire for its beam.<br><b>Player 2:</b> a gamepad (stick, A jump, X ride, LB item, RT fire, Y nothing in co-op), or the keyboard: <b>IJKL</b> move, <b>U/O</b> turn, <b>N</b> jump, <b>Y</b> ride, <b>H</b> use item, <b>B</b> fire, <b>8/9/0</b> item, weapon, dial.</div>
      </div>
      <div class="wh-start" data-testid="start"><h1>Wormhole Heights</h1><p>Click to play</p><small>An original sci-fi cartoon sandbox. You start in Doc Hank's garage lab with a portal gun, a pocketful of questionable snacks, and a saucer in the driveway.</small></div>`;
    this.seats = parent.querySelector('.wh-seats')!;
    this.pause = parent.querySelector('.wh-pause')!;
    this.split = parent.querySelector('.wh-split')!;
    this.start = parent.querySelector('.wh-start')!;
    this.start.addEventListener('click', () => { this.start.style.display = 'none'; onStart(); });
    const btn = (a: string): HTMLButtonElement => this.pause.querySelector(`[data-a="${a}"]`)!;
    btn('resume').onclick = hooks.onResume;
    btn('coop').onclick = () => { const on = hooks.onCoop(); btn('coop').textContent = `Two players: ${on ? 'on' : 'off'}`; btn('coop').classList.toggle('on', on); };
    btn('music').onclick = () => { const on = hooks.onMusic(); btn('music').textContent = `Music: ${on ? 'on' : 'off'}`; btn('music').classList.toggle('on', on); };
    btn('outfit').onclick = () => (btn('outfit').textContent = `Outfit: ${hooks.onOutfit()}`);
    btn('paint').onclick = () => (btn('paint').textContent = `Saucer paint: ${hooks.onPaint()}`);
    btn('reset').onclick = hooks.onReset;
    (this.pause.querySelector('[data-a="volume"]') as HTMLInputElement).oninput = (e) => hooks.onVolume(Number((e.target as HTMLInputElement).value) / 100);
  }

  get started(): boolean { return this.start.style.display === 'none'; }
  setPaused(on: boolean): void { this.pause.style.display = on ? '' : 'none'; }
  /** The key reminder is for the first minute of solo play; after that it lives in the pause menu. */
  setHelp(on: boolean): void {
    const el = this.seats.parentElement!.querySelector<HTMLElement>('.wh-help')!;
    const want = on ? '' : 'none';
    if (el.style.display !== want) el.style.display = want;
  }
  setSplit(on: boolean): void { this.split.style.display = on ? 'block' : 'none'; }
}
