import { ITEMS, type ActiveEffect, type ItemId } from '../sim/effects';

/** One accent per character; anyone unknown gets the rift green. */
const ACCENTS: Record<string, string> = { 'Doc Hank': '#ff9a4d', Leo: '#3fd0c9' };
const BRAND = '#8df0a8';
const MONO = `ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`;
const RIFT = `radial-gradient(circle,#140a06 0 14%,#0000 42%),conic-gradient(from 0deg,#b4521c,#ff9a4d,#ffe9c9,#9b6cff,#b4521c,#ffd76a,#b4521c)`;
const mask = (g: string): string => `-webkit-mask-image:${g}; mask-image:${g};`;

const css = `
.wh-ui { --ink:#0e1018; --panel:#10121cd1; --line:#ffffff29; --text:#f3f1ea; --dim:#b7b9c6; --brand:${BRAND}; --warn:#ff6b7d; --gold:#ffd76a;
  font-family:ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif; font-size:13px; line-height:1.4; color:var(--text); -webkit-font-smoothing:antialiased; }
.wh-ui kbd, .wh-help b { display:inline-block; min-width:1.5em; padding:0 5px; box-sizing:border-box; border-radius:5px; border:1px solid #ffffff47; border-bottom-width:2px; background:#ffffff14; color:var(--text); font:600 11px/1.55 ${MONO}; text-align:center; white-space:nowrap; }
.wh-ui :focus-visible { outline:2px solid #fff; outline-offset:2px; }
.wh-box { background:var(--panel); border:1px solid var(--line); border-radius:10px; box-shadow:0 6px 18px #0006; }
.wh-btn { font-family:inherit; font-size:15px; font-weight:700; line-height:1; padding:12px 30px; border-radius:9px; border:1px solid var(--ink); background:var(--brand); color:var(--ink); cursor:pointer; box-shadow:0 3px 0 var(--ink); transition:transform .12s,filter .12s; }
.wh-btn:hover { filter:brightness(1.08); transform:translateY(-1px); } .wh-btn:active { transform:translateY(2px); box-shadow:0 1px 0 var(--ink); }

.wh-seat { position:absolute; top:0; bottom:0; overflow:hidden; --acc:var(--brand); }
.wh-fx, .wh-fx i, .wh-hurt { position:absolute; inset:0; pointer-events:none; }
.wh-fx .t-drops { background:conic-gradient(from var(--spin,0deg),#ff7ab8,#ffd76a,#8df0a8,#6aa5ff,#c68bff,#ff7ab8); mix-blend-mode:soft-light; opacity:calc(var(--drops,0)*.6); ${mask('radial-gradient(ellipse at center,#0000 30%,#000 95%)')} }
.wh-fx .t-leaf { background:radial-gradient(ellipse at 50% 58%,#0000 42%,#173f2ce6 115%); opacity:calc(var(--leaf,0)*.85); }
.wh-fx .t-brew { background:radial-gradient(ellipse at center,#0000 46%,#5c3608e6 118%); opacity:calc(var(--brew,0)*.8); }
.wh-fx .t-turbo { background:repeating-conic-gradient(from 0deg,#ffffff33 0 .5deg,#0000 .5deg 5deg); opacity:calc(var(--turbo,0)*.55); ${mask('radial-gradient(ellipse at center,#0000 52%,#000 100%)')} }
.wh-hurt { background:radial-gradient(ellipse at center,#0000 45%,#e5484dcc 120%); opacity:0; transition:opacity .3s; }
.wh-cross { position:absolute; left:50%; top:50%; width:16px; height:16px; margin:-8px 0 0 -8px; box-sizing:border-box; border-radius:50%; border:1.5px solid #ffffffd9; box-shadow:0 0 0 1px #0e101899,inset 0 0 0 1px #0e101899; }
.wh-cross::after { content:''; position:absolute; left:50%; top:50%; width:3px; height:3px; margin:-1.5px; border-radius:50%; background:#fff; box-shadow:0 0 0 1px var(--ink); }
.wh-left { position:absolute; left:16px; top:14px; width:248px; display:flex; flex-direction:column; gap:8px; }
.wh-plate { display:flex; gap:10px; align-items:center; padding:9px 12px 10px 10px; border-left:3px solid var(--acc); }
.wh-mono { flex:none; width:38px; height:38px; border-radius:50%; display:grid; place-items:center; background:var(--acc); color:var(--ink); font-size:18px; font-weight:800; font-style:normal; box-shadow:0 0 0 2px var(--ink),0 0 0 3px var(--line); }
.wh-who { flex:1; min-width:0; }
.wh-name { font-size:15px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.wh-stat { display:flex; align-items:center; gap:6px; margin-top:4px; }
.wh-stat svg { flex:none; width:12px; height:12px; }
.wh-stat span { width:24px; text-align:right; font:600 11px/1 ${MONO}; color:var(--dim); }
.wh-bar { flex:1; height:6px; border-radius:3px; background:#ffffff21; overflow:hidden; }
.wh-bar i { display:block; height:100%; border-radius:3px; transition:width .25s ease-out; }
.wh-bar .hp { background:var(--warn); } .wh-bar .en { background:var(--gold); }
.wh-low .hp { animation:wh-pulse .7s ease-in-out infinite alternate; }
.wh-job { padding:9px 12px 10px; }
.wh-lbl { font-size:10px; font-weight:700; letter-spacing:.14em; text-transform:uppercase; color:var(--acc); }
.wh-mission { margin-top:2px; font-size:12px; color:var(--dim); }
.wh-mission b { display:block; font-size:14px; color:var(--text); } .wh-mission br { display:none; }
.wh-prog { height:3px; border-radius:2px; background:#ffffff21; margin-top:8px; overflow:hidden; }
.wh-prog i { display:block; height:100%; background:var(--acc); transition:width .3s; }
.wh-effects { display:flex; flex-wrap:wrap; gap:6px; }
.wh-chip { position:relative; display:flex; align-items:center; gap:6px; padding:3px 10px 4px 8px; border-radius:999px; background:var(--panel); border:1px solid var(--line); font-size:12px; font-weight:600; overflow:hidden; }
.wh-chip::before { content:''; width:8px; height:8px; border-radius:50%; background:var(--c); }
.wh-chip::after { content:''; position:absolute; left:0; bottom:0; height:2px; width:var(--p); background:var(--c); }
.wh-chip span { color:var(--dim); font-variant-numeric:tabular-nums; }
.wh-kit { position:absolute; right:16px; bottom:14px; width:252px; display:flex; flex-direction:column; gap:6px; }
.wh-slot { display:flex; align-items:center; gap:9px; padding:7px 10px; }
.wh-slot svg { flex:none; width:28px; height:28px; padding:4px; box-sizing:border-box; border-radius:7px; background:#ffffff14; color:var(--c,var(--acc)); }
.wh-slot .t { flex:1; min-width:0; }
.wh-slot small { display:block; font-size:10px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; color:var(--dim); }
.wh-slot b { display:block; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.wh-slot .n { font:700 14px/1 ${MONO}; } .wh-slot .k { display:flex; gap:3px; }
.wh-slot.none b, .wh-slot.none .n { color:var(--dim); }
.wh-slot.dial { border-color:color-mix(in srgb,var(--acc) 55%,transparent); }
.wh-slot.dial svg g { transform-origin:12px 12px; }
.wh-kit .raw { padding:8px 12px; text-align:right; font-weight:600; }
.wh-mid { position:absolute; left:50%; bottom:max(25%,184px); transform:translateX(-50%); display:flex; flex-direction:column; align-items:center; gap:10px; width:min(92%,460px); pointer-events:none; }
.wh-toast { padding:8px 14px; border-left:3px solid var(--acc); text-align:center; font-size:14px; font-weight:600; opacity:0; transform:translateY(6px); transition:opacity .25s,transform .25s; }
.wh-toast.on { opacity:1; transform:none; }
.wh-prompt { padding:6px 14px; border-radius:999px; font-weight:600; text-align:center; }
.wh-help { position:absolute; left:16px; bottom:14px; max-width:min(540px,44vw); padding:8px 12px; font-size:12px; line-height:2; color:var(--dim); }
.wh-split { position:absolute; top:0; bottom:0; left:50%; width:2px; margin-left:-1px; background:var(--ink); box-shadow:0 0 0 1px #ffffff1f; display:none; }

.wh-start, .wh-pause { position:absolute; inset:0; z-index:5; pointer-events:auto; display:flex; overflow:auto; }
.wh-start { cursor:pointer; background:linear-gradient(#141233 0%,#2c2157 38%,#7a3f6d 68%,#e58a5e 88%,#f6c27a 100%); }
.wh-sky { position:absolute; inset:0; overflow:hidden; pointer-events:none; }
.wh-stars { position:absolute; inset:0 0 40% 0; animation:wh-twinkle 5s ease-in-out infinite alternate;
  background:radial-gradient(1.5px 1.5px at 8% 22%,#fff,#0000),radial-gradient(1px 1px at 17% 61%,#fff,#0000),radial-gradient(2px 2px at 29% 14%,#ffe9c4,#0000),radial-gradient(1px 1px at 38% 43%,#fff,#0000),radial-gradient(1.5px 1.5px at 52% 9%,#fff,#0000),radial-gradient(1px 1px at 61% 52%,#cfe0ff,#0000),radial-gradient(2px 2px at 74% 27%,#fff,#0000),radial-gradient(1px 1px at 86% 12%,#fff,#0000),radial-gradient(1.5px 1.5px at 93% 47%,#ffe9c4,#0000),radial-gradient(1px 1px at 45% 72%,#fff,#0000); }
.wh-rift { position:absolute; right:8%; top:7%; width:min(30vh,22vw); aspect-ratio:1; border-radius:50%; opacity:.85; background:${RIFT}; animation:wh-spin 48s linear infinite; ${mask('radial-gradient(circle,#000 50%,#0000 71%)')} }
.wh-saucer { position:absolute; left:0; top:26%; width:74px; animation:wh-drift 38s linear infinite; }
.wh-town { position:absolute; left:0; bottom:0; width:100%; height:min(34vh,250px); }
.wh-town .far { fill:#3a2a5e; } .wh-town .near { fill:#15122b; } .wh-town .lit { fill:#ffd76a; }
.wh-title { position:relative; display:flex; flex-direction:column; align-items:center; text-align:center; padding:16px 20px; max-width:780px; margin:auto; }
.wh-kick { font-size:12px; font-weight:700; letter-spacing:.34em; text-transform:uppercase; color:#ffe9c4; }
.wh-logo { margin:8px 0 0; font-weight:900; font-stretch:condensed; font-size:clamp(40px,min(9.5vw,15vh),116px); line-height:.92; letter-spacing:-.02em; text-transform:uppercase; white-space:nowrap; color:#f6f1dc;
  -webkit-text-stroke:.06em var(--ink); paint-order:stroke fill; text-shadow:0 .06em 0 var(--ink); }
.wh-logo i { display:inline-block; width:.74em; height:.74em; margin:0 .03em; vertical-align:-.03em; border-radius:50%; border:.045em solid var(--ink); box-sizing:border-box; box-shadow:0 .05em 0 var(--ink); background:${RIFT}; animation:wh-spin 9s linear infinite; }
.wh-logo em { display:block; width:max-content; margin:.18em auto 0; padding:.22em .5em .22em .95em; font-style:normal; font-size:.3em; font-weight:800; letter-spacing:.45em; line-height:1; color:var(--ink); background:var(--brand); border:.09em solid var(--ink); border-radius:.3em; box-shadow:0 .14em 0 var(--ink); -webkit-text-stroke:0; text-shadow:none; transform:rotate(-1.5deg); }
.wh-tag { margin:20px 0 0; font-size:17px; font-weight:500; color:#fff; text-shadow:0 1px 3px #000c; }
.wh-tag small { display:block; margin-top:3px; font-size:13px; color:#efe6f3; }
.wh-title .wh-btn { margin-top:20px; font-size:18px; padding:14px 46px; }
.wh-card { margin-top:22px; padding:11px 16px; display:grid; grid-template-columns:repeat(5,auto); gap:7px 18px; text-align:left; font-size:12px; color:var(--dim); }
.wh-card span { white-space:nowrap; }
.wh-co { margin:12px 0 0; padding:4px 12px; border-radius:999px; background:#0e101899; font-size:12.5px; color:#fff; }

.wh-pause { background:#080910c2; backdrop-filter:blur(6px) saturate(.7); -webkit-backdrop-filter:blur(6px) saturate(.7); }
.wh-sheet { width:min(880px,calc(100% - 32px)); max-height:calc(100% - 24px); overflow:auto; margin:auto; padding:18px 22px 20px; box-sizing:border-box; border-radius:14px; }
.wh-sheet header { display:flex; align-items:baseline; flex-wrap:wrap; gap:4px 14px; padding-bottom:12px; border-bottom:1px solid var(--line); }
.wh-sheet h2 { margin:0; font-size:26px; font-weight:800; letter-spacing:-.01em; }
.wh-sheet header span { color:var(--dim); font-size:12.5px; }
.wh-cols { display:grid; grid-template-columns:minmax(230px,280px) 1fr; gap:22px; margin-top:16px; }
.wh-set { display:flex; flex-direction:column; gap:8px; }
.wh-set .wh-btn { margin-bottom:4px; }
.wh-row { display:flex; align-items:center; gap:10px; min-height:40px; padding:0 12px; box-sizing:border-box; border-radius:9px; border:1px solid var(--line); background:#ffffff0d; color:var(--text); font-family:inherit; font-size:13px; font-weight:600; text-align:left; cursor:pointer; transition:background .15s,border-color .15s; }
.wh-row:hover { background:#ffffff1c; border-color:#ffffff59; }
.wh-row > span { flex:1; } .wh-row em { font-style:normal; color:var(--dim); text-transform:capitalize; } .wh-row.on em { color:var(--brand); }
.wh-row .sw { width:30px; height:16px; border-radius:8px; background:#ffffff2e; position:relative; transition:background .15s; }
.wh-row .sw::after { content:''; position:absolute; left:2px; top:2px; width:12px; height:12px; border-radius:50%; background:#fff; transition:transform .15s; }
.wh-row.on .sw { background:var(--brand); } .wh-row.on .sw::after { transform:translateX(14px); background:var(--ink); }
.wh-row input { flex:1.6; min-width:0; accent-color:var(--brand); cursor:pointer; } .wh-row output { width:28px; text-align:right; color:var(--dim); font-variant-numeric:tabular-nums; }
.wh-row.danger { margin-top:6px; color:#ffb3bb; border-color:#ff6b7d66; }
.wh-keys table { width:100%; border-collapse:collapse; font-size:12.5px; }
.wh-keys th { text-align:left; font-size:10px; letter-spacing:.14em; text-transform:uppercase; color:var(--dim); font-weight:700; padding:0 8px 5px 0; }
.wh-keys td { padding:2.5px 8px 2.5px 0; border-top:1px solid #ffffff14; white-space:nowrap; } .wh-keys td:first-child { color:var(--dim); white-space:normal; }
.wh-keys p { margin:9px 0 0; font-size:12px; line-height:1.9; color:var(--dim); } .wh-keys p b { color:var(--text); }
@media (max-width:700px) { .wh-cols { grid-template-columns:1fr; } .wh-card { grid-template-columns:repeat(2,auto); } }
@keyframes wh-spin { to { transform:rotate(360deg); } }
@keyframes wh-twinkle { from { opacity:.45; } to { opacity:.9; } }
@keyframes wh-drift { from { transform:translate(-90px,0); } 50% { transform:translate(50vw,-5vh); } to { transform:translate(calc(100vw + 90px),2vh); } }
@keyframes wh-pulse { to { opacity:.45; } }
@media (prefers-reduced-motion:reduce) { .wh-ui *, .wh-ui *::before, .wh-ui *::after { animation:none !important; transition:none !important; } }
`;

const line = (d: string): string => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="${d}"/></svg>`;
const ICON = {
  heart: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ff6b7d" d="M12 21C5 16 3 12.5 3 9.2A4.7 4.7 0 0 1 12 7a4.7 4.7 0 0 1 9 2.2C21 12.5 19 16 12 21z"/></svg>`,
  bolt: `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#ffd76a" d="M13 2 5 13h6l-1 9 9-12h-6z"/></svg>`,
  flask: line('M9 3h6M10 3v7L5 18a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 15h8'),
  gun: line('M3 8h14l4 2v3h-9l-2 3H8l-1 4H3l1-7H3zM16 8V6'),
  dial: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><g><path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 12V6"/></g><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>`,
};

const esc = (s: string): string => s.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));
const hex = (n: number): string => '#' + n.toString(16).padStart(6, '0');
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Key caps shown on the item and weapon slots; pass other ones for a second player. */
export interface KeyHints { use: string; item: string; weapon: string; dial: string }
const KEYS: KeyHints = { use: 'Q', item: 'R', weapon: 'X', dial: 'Z' };

export interface SeatState {
  name: string; health: number; energy: number; mission: string; kit: string; prompt: string; effects: ActiveEffect[];
  /** CSS colour for this character's plate; defaults by name. */
  accent?: string;
  hints?: Partial<KeyHints>;
}

/** Turns the kit text ("Item ×3<br>Weapon<br><small>dial: Place</small>") into slots; anything else is shown as it is. */
function kitHtml(kit: string, keys: KeyHints): string {
  const [itemLine = '', weapon = '', dialLine = ''] = kit.split(/<br\s*\/?>/i).map((l) => l.replace(/<[^>]+>/g, '').trim());
  const item = /^(.*?)\s*×\s*(\d+)$/.exec(itemLine);
  if (!item || !weapon) return `<div class="wh-box raw">${kit}</div>`;
  const spec = Object.values(ITEMS).find((i) => i.name === item[1]);
  const dial = /^dial:\s*(.+)$/i.exec(dialLine)?.[1];
  // The needle has no real bearing to show, so each stop just gets its own steady angle.
  let turn = 0;
  if (dial && dial !== 'free aim') { for (const ch of dial) turn = (turn * 31 + ch.charCodeAt(0)) % 11; turn = (turn + 1) * 30; }
  return `<div class="wh-box wh-slot${item[2] === '0' ? ' none' : ''}" style="--c:${spec ? hex(spec.color) : BRAND}">${ICON.flask}<span class="t"><small>Item</small><b>${esc(item[1]!)}</b></span><span class="n">×${item[2]}</span><span class="k"><kbd>${keys.use}</kbd><kbd>${keys.item}</kbd></span></div>
    <div class="wh-box wh-slot">${ICON.gun}<span class="t"><small>Weapon</small><b>${esc(weapon)}</b></span><span class="k"><kbd>${keys.weapon}</kbd></span></div>
    ${dial ? `<div class="wh-box wh-slot dial">${ICON.dial.replace('<g>', `<g style="transform:rotate(${turn}deg)">`)}<span class="t"><small>Portal dial</small><b>${esc(dial)}</b></span><span class="k"><kbd>${keys.dial}</kbd></span></div>` : ''}`;
}

/** One player's slice of the screen: health, kit, effects, prompts, and the full-view trip overlay. */
export class SeatHud {
  readonly el = document.createElement('div');
  private readonly fx: HTMLElement;
  private readonly name: HTMLElement;
  private readonly mono: HTMLElement;
  private readonly health: HTMLElement;
  private readonly energy: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly enText: HTMLElement;
  private readonly mission: HTMLElement;
  private readonly progress: HTMLElement;
  private readonly kit: HTMLElement;
  private readonly effects: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly hurt: HTMLElement;
  private toastTimer = 0;
  private last = '';
  private lastTrip = '';

  constructor(parent: HTMLElement) {
    this.el.className = 'wh-seat';
    this.el.innerHTML = `
      <div class="wh-fx"><i class="t-drops"></i><i class="t-leaf"></i><i class="t-brew"></i><i class="t-turbo"></i></div><div class="wh-hurt"></div><div class="wh-cross"></div>
      <div class="wh-left">
        <div class="wh-box wh-plate"><i class="wh-mono" aria-hidden="true"></i><div class="wh-who"><div class="wh-name" data-testid="active-name"></div>
          <div class="wh-stat" title="Health">${ICON.heart}<div class="wh-bar"><i class="hp"></i></div><span class="hpn"></span></div>
          <div class="wh-stat" title="Energy">${ICON.bolt}<div class="wh-bar"><i class="en"></i></div><span class="enn"></span></div></div></div>
        <div class="wh-box wh-job"><div class="wh-lbl">Current job</div><div class="wh-mission" data-testid="mission"></div><div class="wh-prog"><i></i></div></div>
        <div class="wh-effects" data-testid="effects"></div>
      </div>
      <div class="wh-kit" data-testid="kit"></div>
      <div class="wh-mid"><div class="wh-box wh-toast" role="status" aria-live="polite"></div><div class="wh-box wh-prompt" style="display:none"></div></div>`;
    parent.append(this.el);
    const q = (s: string): HTMLElement => this.el.querySelector(s)!;
    this.fx = q('.wh-fx'); this.name = q('.wh-name'); this.mono = q('.wh-mono'); this.health = q('.hp'); this.energy = q('.en'); this.hpText = q('.hpn'); this.enText = q('.enn');
    this.mission = q('.wh-mission'); this.progress = q('.wh-prog'); this.kit = q('.wh-kit'); this.effects = q('.wh-effects'); this.prompt = q('.wh-prompt'); this.toast = q('.wh-toast'); this.hurt = q('.wh-hurt');
  }

  layout(left: number, width: number, visible: boolean): void {
    this.el.style.display = visible ? '' : 'none';
    this.el.style.left = `${left * 100}%`;
    this.el.style.width = `${width * 100}%`;
  }

  update(s: SeatState): void {
    const hp = Math.max(0, Math.min(100, s.health)), en = Math.max(0, Math.min(100, s.energy));
    const key = [s.name, s.accent, Math.ceil(hp), Math.ceil(en), s.mission, s.kit, s.prompt, s.hints && Object.values(s.hints).join(), s.effects.map((e) => e.id + Math.ceil(e.left)).join()].join('|');
    if (key === this.last) return;
    this.last = key;
    if (this.name.textContent !== s.name) { this.name.textContent = s.name; this.mono.textContent = s.name.replace(/^Doc\s+/, '').charAt(0); }
    this.el.style.setProperty('--acc', s.accent ?? ACCENTS[s.name] ?? BRAND);
    this.health.style.width = `${hp}%`;
    this.energy.style.width = `${en}%`;
    this.hpText.textContent = String(Math.ceil(hp));
    this.enText.textContent = String(Math.ceil(en));
    this.el.classList.toggle('wh-low', hp < 30);
    this.mission.innerHTML = s.mission;
    const step = /\((\d+)\/(\d+)\)/.exec(s.mission);
    this.progress.style.display = step ? '' : 'none';
    if (step) (this.progress.firstElementChild as HTMLElement).style.width = `${Math.min(100, (Number(step[1]) / Math.max(1, Number(step[2]))) * 100)}%`;
    this.kit.innerHTML = kitHtml(s.kit, { ...KEYS, ...s.hints });
    this.prompt.style.display = s.prompt ? '' : 'none';
    this.prompt.innerHTML = esc(s.prompt).replace(/(^| · )(\w+): /g, '$1<kbd>$2</kbd> ');
    this.effects.innerHTML = s.effects.map((e) => `<div class="wh-chip" data-effect="${e.id}" style="--c:${hex(ITEMS[e.id].color)};--p:${Math.max(0, Math.min(100, (e.left / ITEMS[e.id].seconds) * 100)).toFixed(0)}%">${ITEMS[e.id].name} <span>${Math.ceil(e.left)}s</span></div>`).join('');
  }

  /** The look of each trip, layered over this player's view only. `k` maps effect to strength 0..1. */
  trip(k: Partial<Record<ItemId, number>>, time: number): void {
    const drops = k.drops ?? 0, leaf = k.leaf ?? 0, brew = k.brew ?? 0, turbo = k.turbo ?? 0;
    const t = calm ? 0.8 : time;
    const n = (v: number): string => v.toFixed(2);
    // Every term scales with its strength, so a trip eases in and out instead of snapping.
    const filters: string[] = [];
    if (drops > 0) filters.push(`hue-rotate(${Math.round(Math.sin(t * 0.7) * 40 * drops)}deg) saturate(${n(1 + drops * 0.9)})`);
    if (leaf > 0) filters.push(`blur(${n(leaf * 0.8)}px) saturate(${n(1 - leaf * 0.25)}) sepia(${n(leaf * 0.25)})`);
    if (brew > 0) filters.push(`blur(${n(brew * (0.5 + Math.sin(t * 1.6) * 0.4))}px) sepia(${n(brew * 0.2)})`);
    if (turbo > 0) filters.push(`contrast(${n(1 + turbo * 0.15)}) saturate(${n(1 + turbo * 0.3)})`);
    const f = filters.join(' ');
    const spin = drops > 0 ? Math.round(t * 24) % 360 : 0;
    const state = [f, n(drops), n(leaf), n(brew), n(turbo), spin].join('|');
    if (state === this.lastTrip) return;
    this.lastTrip = state;
    const st = this.fx.style;
    st.backdropFilter = f;
    (st as unknown as Record<string, string>).webkitBackdropFilter = f;
    st.setProperty('--drops', n(drops)); st.setProperty('--leaf', n(leaf)); st.setProperty('--brew', n(brew)); st.setProperty('--turbo', n(turbo));
    st.setProperty('--spin', `${spin}deg`);
  }

  private extra: { sub: HTMLElement; flashEl: HTMLElement; wheelEl: HTMLElement; subTimer: number; wheelKey: string } | null = null;
  private more(): NonNullable<SeatHud['extra']> {
    if (this.extra) return this.extra;
    if (!document.getElementById('wh-style2')) { const st = document.createElement('style'); st.id = 'wh-style2'; st.textContent = css2; document.head.append(st); }
    const mk = (cls: string): HTMLElement => { const d = document.createElement('div'); d.className = cls; this.el.append(d); return d; };
    return (this.extra = { flashEl: mk('wh-flash'), sub: mk('wh-sub'), wheelEl: mk('wh-wheel'), subTimer: 0, wheelKey: '' });
  }

  /** A line of dialogue under the action. */
  subtitle(who: string, text: string, seconds: number): void {
    const x = this.more();
    x.sub.innerHTML = `<b>${esc(who)}</b>${esc(text)}`;
    x.sub.classList.add('on');
    clearTimeout(x.subTimer);
    x.subTimer = window.setTimeout(() => x.sub.classList.remove('on'), seconds * 1000);
  }

  /** A burst of colour over this view, for going through a portal. */
  flash(color: number): void {
    const el = this.more().flashEl;
    el.style.transition = 'none';
    el.style.background = `radial-gradient(circle,#fff 0 12%,${hex(color)} 45%,#0000 85%)`;
    el.style.opacity = '0.95';
    void el.offsetWidth;
    el.style.transition = '';
    el.style.opacity = '0';
  }

  /** Shows the weapon wheel with `selected` lit, or hides it when `entries` is null. */
  wheel(entries: WheelEntry[] | null, selected = -1): void {
    const x = this.more();
    const key = entries ? `${selected}|${entries.map((e) => (e.owned ? 1 : 0)).join('')}` : '';
    if (key === x.wheelKey) return;
    x.wheelKey = key;
    x.wheelEl.classList.toggle('on', !!entries);
    if (!entries) return;
    const n = entries.length;
    const sel = entries[selected];
    x.wheelEl.innerHTML = entries.map((e, i) => {
      const a = (i / n) * Math.PI * 2;
      return `<div class="it${e.owned ? '' : ' lock'}${i === selected ? ' sel' : ''}" style="left:${(Math.sin(a) * 138).toFixed(0)}px;top:${(-Math.cos(a) * 138).toFixed(0)}px;--c:${hex(e.color)}"><i></i>${e.owned ? esc(e.name) : 'Not found yet'}</div>`;
    }).join('') + `<div class="mid"><b>${sel ? esc(sel.owned ? sel.name : '???') : 'Weapons'}</b><small>${sel ? esc(sel.owned ? sel.blurb : 'Out there somewhere') : 'Move the mouse, let go to pick'}</small></div>`;
  }

  flashHurt(): void {
    this.hurt.style.opacity = '0.85';
    window.setTimeout(() => (this.hurt.style.opacity = '0'), 160);
  }

  say(text: string, seconds = 2.8): void {
    this.toast.textContent = text;
    this.toast.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('on'), seconds * 1000);
  }
}

const css2 = `
.wh-sub { position:absolute; left:50%; bottom:118px; transform:translateX(-50%); max-width:min(78%,720px); padding:9px 16px; border-radius:10px; background:#0b0d15e0; border:1px solid var(--line); font-size:16px; line-height:1.35; text-align:center; opacity:0; transition:opacity .2s; pointer-events:none; }
.wh-sub.on { opacity:1; }
.wh-sub b { color:var(--acc); margin-right:8px; text-transform:uppercase; font-size:11px; letter-spacing:.12em; vertical-align:2px; }
.wh-flash { position:absolute; inset:0; opacity:0; pointer-events:none; mix-blend-mode:screen; transition:opacity .45s ease-out; }
.wh-wheel { position:absolute; left:50%; top:50%; width:0; height:0; display:none; pointer-events:none; }
.wh-wheel.on { display:block; }
.wh-wheel::before { content:''; position:absolute; left:-190px; top:-190px; width:380px; height:380px; border-radius:50%; background:radial-gradient(circle,#0b0d15f2 0 34%,#0b0d15b8 35% 100%); border:1px solid var(--line); box-shadow:0 0 0 2000px #05060c66; }
.wh-wheel .it { position:absolute; width:84px; margin:-30px 0 0 -42px; text-align:center; font-size:11px; font-weight:600; line-height:1.2; color:var(--dim); transition:transform .08s; }
.wh-wheel .it i { display:block; width:34px; height:34px; margin:0 auto 4px; border-radius:50%; background:var(--c); border:2px solid #0e1018; box-shadow:0 0 0 1px var(--line); }
.wh-wheel .it.lock { opacity:.38; } .wh-wheel .it.lock i { background:#3a3f4c; }
.wh-wheel .it.sel { color:var(--text); transform:scale(1.18); } .wh-wheel .it.sel i { box-shadow:0 0 0 3px var(--text),0 0 18px var(--c); }
.wh-wheel .mid { position:absolute; left:-62px; top:-34px; width:124px; text-align:center; }
.wh-wheel .mid b { display:block; font-size:15px; } .wh-wheel .mid small { color:var(--dim); font-size:11px; }
@media (prefers-reduced-motion:reduce) { .wh-flash { transition:none; } }
`;

/** One entry on the weapon wheel. */
export interface WheelEntry { name: string; blurb: string; color: number; owned: boolean }

export interface PauseHooks {
  onResume: () => void;
  onCoop: () => boolean;
  onVolume: (v: number) => void;
  onMusic: () => boolean;
  onOutfit: () => string;
  onPaint: () => string;
  onReset: () => void;
  /** Called when the browser takes the mouse back mid-game: Esc, or switching windows. */
  onPause?: () => void;
}

export const HELP = `<b>WASD</b> move · <b>Mouse</b> look (or drag) · <b>Space</b> jump ×2 · <b>Shift</b> run · <b>Tab</b> switch · <b>E</b> ride / get off · <b>Q</b> use item · <b>R</b> next item · <b>Hold X</b> weapon wheel (tap or scroll: next) · <b>Click / F</b> fire · <b>Right-click / G</b> second portal · <b>Z</b> portal dial · <b>M</b> map · <b>Esc / P</b> pause, co-op, settings`;

/** Action, keyboard, gamepad: the pause menu's reference table. */
export const CONTROLS: [string, string, string][] = [
  ['Move', 'W A S D', 'Left stick'], ['Look', 'Mouse / Arrows', 'Right stick'], ['Jump, twice in the air', 'Space', 'A'], ['Run', 'Shift', 'LT / L3'],
  ['Fire', 'Click / F', 'RT'], ['Second portal', 'Right-click / G', 'RB'], ['Ride, get off', 'E', 'X'], ['Use item', 'Q', 'LB'],
  ['Next item', 'R', 'D-pad ← →'], ['Weapon wheel', 'Hold X', '–'], ['Next weapon', 'X / Scroll', 'D-pad ↑ ↓'], ['Portal dial', 'Z', 'R3'], ['Switch character', 'Tab', 'Y'],
  ['Saucer up / down', 'Space / C', 'A / B'], ['Map', 'M', 'Back'], ['Pause', 'Esc / P', 'Start'], ['Two players on / off', '2', 'Pause menu'],
];

const caps = (s: string): string => s.split(' / ').map((k) => `<kbd>${k}</kbd>`).join(' ');

/** Dusk over the cul-de-sac: two rows of rooftops, a water tower and a dome on the hill. */
function skyline(): string {
  const house = (x: number, w: number, h: number): string => `<path d="M${x} 220V${220 - h}l${w / 2}-${w * 0.34}l${w / 2} ${w * 0.34}V220z"/><rect x="${x + w * 0.68}" y="${220 - h - w * 0.32}" width="${w * 0.1}" height="${w * 0.3}"/>`;
  const tree = (x: number, r: number): string => `<circle cx="${x}" cy="${214 - r * 1.5}" r="${r}"/><rect x="${x - 2}" y="${214 - r}" width="4" height="${r + 6}"/>`;
  let far = '', near = '', lit = '';
  for (let i = 0; i < 17; i++) { const x = i * 82 - 30, w = 50 + ((i * 37) % 22), h = 54 + ((i * 53) % 26); far += house(x, w, h) + tree(x + w + 14, 11 + (i % 3) * 3); }
  for (let i = 0; i < 11; i++) {
    const x = i * 128 - 46, w = 78 + ((i * 29) % 30), h = 46 + ((i * 41) % 22);
    near += house(x, w, h) + tree(x + w + 20, 16 + (i % 2) * 6);
    for (const [at, skip] of [[0.18, 1], [0.6, 2]] as const) if (i % 3 !== skip) lit += `<rect x="${x + w * at}" y="${220 - h * 0.62}" width="${w * 0.16}" height="${h * 0.26}" rx="1.5"/>`;
  }
  return `<svg class="wh-town" viewBox="0 0 1280 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <g class="far"><path d="M820 220q170-150 460-120V220z"/><path d="M1050 100a34 34 0 0 1 68 0v14h-68z"/>
      <path d="M300 60h56v34h-56zM308 94l-8 126h6l10-126zM348 94l8 126h-6l-10-126z"/><ellipse cx="328" cy="60" rx="28" ry="9"/>${far}<rect y="205" width="1280" height="15"/></g>
    <g class="near">${near}<rect y="212" width="1280" height="8"/></g><g class="lit">${lit}</g></svg>`;
}

const SAUCER = `<svg class="wh-saucer" viewBox="0 0 74 34" aria-hidden="true"><path d="M22 14a15 12 0 0 1 30 0z" fill="#bfe9ff" stroke="#0e1018" stroke-width="2"/><ellipse cx="37" cy="18" rx="34" ry="8" fill="#b7b9c6" stroke="#0e1018" stroke-width="2"/><ellipse cx="37" cy="23" rx="12" ry="3" fill="#8df0a8" stroke="#0e1018" stroke-width="1.5"/></svg>`;

/** Title screen, pause menu, help line and the split-screen divider. */
export class Shell {
  readonly seats: HTMLElement;
  private readonly pause: HTMLElement;
  private readonly split: HTMLElement;
  private readonly start: HTMLElement;
  private readonly help: HTMLElement;
  private paused = false;

  constructor(parent: HTMLElement, onStart: () => void, hooks: PauseHooks, volume: number, initial: { outfit?: string; paint?: string } = {}) {
    if (!document.getElementById('wh-style')) { const style = document.createElement('style'); style.id = 'wh-style'; style.textContent = css; document.head.append(style); }
    parent.classList.add('wh-ui');
    const vol = Math.round(volume * 100);
    const card = [['WASD', 'move'], ['Mouse', 'look'], ['Space', 'jump'], ['Shift', 'run'], ['Click', 'fire'], ['E', 'ride'], ['Q', 'use item'], ['Tab', 'switch'], ['M', 'map'], ['Esc', 'pause']];
    parent.innerHTML = `
      <div class="wh-seats"></div><div class="wh-split"></div>
      <div class="wh-box wh-help">${HELP}</div>
      <div class="wh-pause" style="display:none" data-testid="pause"><div class="wh-box wh-sheet" role="dialog" aria-modal="true" aria-label="Paused">
        <header><h2>Paused</h2><span>The town will wait. <kbd>Esc</kbd> or <kbd>P</kbd> opens and closes this menu.</span></header>
        <div class="wh-cols"><div class="wh-set">
          <button class="wh-btn" data-a="resume">Resume</button>
          <button class="wh-row" data-a="coop" data-testid="coop" aria-pressed="false"><span>Two players</span><em>off</em><i class="sw"></i></button>
          <label class="wh-row"><span>Volume</span><input type="range" min="0" max="100" value="${vol}" data-a="volume" aria-label="Volume"><output>${vol}</output></label>
          <button class="wh-row on" data-a="music" aria-pressed="true"><span>Music</span><em>on</em><i class="sw"></i></button>
          <button class="wh-row" data-a="outfit" title="Next outfit"><span>Outfit</span><em>${esc(initial.outfit ?? 'default')}</em><b aria-hidden="true">›</b></button>
          <button class="wh-row" data-a="paint" title="Next paint job"><span>Saucer paint</span><em>${esc(initial.paint ?? 'default')}</em><b aria-hidden="true">›</b></button>
          <button class="wh-row danger" data-a="reset"><span>Start over</span></button>
        </div><div class="wh-keys">
          <table><thead><tr><th>Action</th><th>Keyboard</th><th>Gamepad</th></tr></thead><tbody>${CONTROLS.map(([a, k, p]) => `<tr><td>${a}</td><td>${caps(k)}</td><td>${p}</td></tr>`).join('')}</tbody></table>
          <p><b>Player two on the keyboard:</b> <kbd>I J K L</kbd> move · <kbd>U</kbd> <kbd>O</kbd> turn · <kbd>N</kbd> jump · <kbd>Y</kbd> ride · <kbd>H</kbd> use item · <kbd>B</kbd> fire · <kbd>V</kbd> second portal · <kbd>8</kbd> <kbd>9</kbd> <kbd>0</kbd> item, weapon, dial. In the saucer, hold fire for the beam.</p>
        </div></div></div></div>
      <div class="wh-start" data-testid="start">
        <div class="wh-sky"><div class="wh-stars"></div><div class="wh-rift"></div>${SAUCER}${skyline()}</div>
        <div class="wh-title"><div class="wh-kick">Now leasing · a planned community</div>
          <h1 class="wh-logo" aria-label="Wormhole Heights"><span aria-hidden="true">W<i></i>rmhole<em>Heights</em></span></h1>
          <p class="wh-tag">Quiet streets. Good schools. A manageable number of rifts.<small>Homeowners' association fees do not cover damage from other dimensions.</small></p>
          <button class="wh-btn" type="button">Start</button>
          <div class="wh-box wh-card">${card.map(([k, v]) => `<span><kbd>${k}</kbd> ${v}</span>`).join('')}</div>
          <p class="wh-co">Two players on one screen: press <kbd>2</kbd> any time, with a second gamepad or a shared keyboard.</p></div>
      </div>`;
    const q = (s: string): HTMLElement => parent.querySelector(s)!;
    this.seats = q('.wh-seats'); this.pause = q('.wh-pause'); this.split = q('.wh-split'); this.start = q('.wh-start'); this.help = q('.wh-help');
    this.start.addEventListener('click', () => { this.start.style.display = 'none'; onStart(); });
    const btn = (a: string): HTMLElement => this.pause.querySelector(`[data-a="${a}"]`)!;
    const val = (a: string, text: string): void => { btn(a).querySelector('em')!.textContent = text; };
    btn('resume').onclick = hooks.onResume;
    btn('coop').onclick = () => this.setSplit(hooks.onCoop());
    btn('music').onclick = () => { const on = hooks.onMusic(); val('music', on ? 'on' : 'off'); btn('music').classList.toggle('on', on); btn('music').setAttribute('aria-pressed', String(on)); };
    btn('outfit').onclick = () => val('outfit', hooks.onOutfit());
    btn('paint').onclick = () => val('paint', hooks.onPaint());
    // Wiping the save takes a second click, so a slip of the mouse costs nothing.
    let armed = 0;
    btn('reset').onclick = () => {
      if (armed) { hooks.onReset(); return; }
      const label = btn('reset').firstElementChild!;
      label.textContent = 'Erase all progress? Click again';
      armed = window.setTimeout(() => { armed = 0; label.textContent = 'Start over'; }, 3000);
    };
    const slider = btn('volume') as HTMLInputElement;
    slider.oninput = () => { slider.nextElementSibling!.textContent = slider.value; hooks.onVolume(Number(slider.value) / 100); };
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.started && !this.paused) hooks.onPause?.(); });
  }

  get started(): boolean { return this.start.style.display === 'none'; }
  setPaused(on: boolean): void { this.paused = on; this.pause.style.display = on ? '' : 'none'; }
  /** The key reminder is for the first minute of solo play; after that it lives in the pause menu. */
  setHelp(on: boolean): void {
    const want = on ? '' : 'none';
    if (this.help.style.display !== want) this.help.style.display = want;
  }
  setSplit(on: boolean): void {
    this.split.style.display = on ? 'block' : 'none';
    const b = this.pause.querySelector<HTMLElement>('[data-a="coop"]')!;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.querySelector('em')!.textContent = on ? 'on' : 'off';
  }
}
