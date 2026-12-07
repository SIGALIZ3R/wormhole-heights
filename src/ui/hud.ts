const css = `
.wh-panel { position:absolute; left:16px; top:14px; background:#1d1b2acc; border:3px solid #1d1b2a; border-radius:14px; padding:8px 14px; font-weight:800; letter-spacing:.02em; box-shadow:0 4px 0 #1d1b2a; }
.wh-name { font-size:20px; }
.wh-sub { font-size:12px; opacity:.8; font-weight:600; }
.wh-help { position:absolute; left:16px; bottom:14px; font-size:12px; line-height:1.6; background:#1d1b2a99; border-radius:10px; padding:8px 12px; }
.wh-help b { color:#ffd84a; }
.wh-start { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; background:radial-gradient(circle at 50% 40%, #7b4fd6cc, #0b1020ee); pointer-events:auto; cursor:pointer; text-align:center; }
.wh-start h1 { font-size:clamp(40px,8vw,96px); margin:0; color:#b8f24a; text-shadow:0 6px 0 #1d1b2a, 0 0 40px #23b5af; letter-spacing:.02em; transform:rotate(-3deg); }
.wh-start p { font-size:18px; font-weight:700; margin:18px 0 0; }
.wh-start small { opacity:.75; margin-top:10px; max-width:560px; line-height:1.5; }
.wh-toast { position:absolute; left:50%; top:16%; transform:translateX(-50%); background:#ffd84a; color:#1d1b2a; font-weight:800; padding:8px 18px; border-radius:999px; border:3px solid #1d1b2a; transition:opacity .3s; }
.wh-cross { position:absolute; left:50%; top:50%; width:8px; height:8px; margin:-6px 0 0 -6px; border:2px solid #fff; border-radius:50%; box-shadow:0 0 0 2px #1d1b2a; }
`;

export class Hud {
  private readonly root: HTMLElement;
  private readonly name: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly start: HTMLElement;
  private readonly toast: HTMLElement;
  readonly extra: HTMLElement;
  private toastTimer = 0;

  constructor(parent: HTMLElement, onStart: () => void) {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.append(style);
    this.root = parent;
    this.root.innerHTML = `
      <div class="wh-cross"></div>
      <div class="wh-panel"><div class="wh-name" data-testid="active-name"></div><div class="wh-sub"></div></div>
      <div class="wh-extra"></div>
      <div class="wh-help"><b>WASD</b> move · <b>Mouse</b> look · <b>Space</b> jump (twice for a double jump) · <b>Shift</b> run · <b>Tab</b> switch character</div>
      <div class="wh-toast" style="opacity:0"></div>
      <div class="wh-start" data-testid="start"><h1>Wormhole Heights</h1><p>Click to play</p><small>An original sci-fi cartoon sandbox. You start in Doc Hank's garage lab.</small></div>`;
    this.name = this.root.querySelector('.wh-name')!;
    this.sub = this.root.querySelector('.wh-sub')!;
    this.start = this.root.querySelector('.wh-start')!;
    this.toast = this.root.querySelector('.wh-toast')!;
    this.extra = this.root.querySelector('.wh-extra')!;
    this.start.addEventListener('click', () => { this.start.style.display = 'none'; onStart(); });
  }

  setHelp(html: string): void {
    this.root.querySelector('.wh-help')!.innerHTML = html;
  }

  setActive(name: string, sub: string): void {
    if (this.name.textContent !== name) this.name.textContent = name;
    if (this.sub.textContent !== sub) this.sub.textContent = sub;
  }

  say(text: string, seconds = 2.5): void {
    this.toast.textContent = text;
    this.toast.style.opacity = '1';
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (this.toast.style.opacity = '0'), seconds * 1000);
  }
}
