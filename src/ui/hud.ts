import { KEYS_P1, KEYS_P2, KEYS_PAD, assignPads, padName } from '../input/input';
import { ITEMS, type ActiveEffect, type ItemId } from '../sim/effects';
import { WEAPONS, type WeaponId } from '../sim/inventory';
import { icon, iconName, iconPaths } from './icons';
import { LANGS, englishPlace, getLang, onLang, placeName, setLang, t, tk, type Key, type Lang } from '../i18n';

/**
 * Everything drawn over the game: each player's HUD (SeatHud) and the screens around it (Shell).
 * One cartoon language throughout, inked like the world: chunky indigo panels with thick ink borders and hard offset
 * shadows, a display face (Luckiest Guy, public/fonts, Apache 2.0) for headings and numbers, electric green as the accent
 * with hot pink and yellow beside it, cream key caps and speech captions, and the ink-outlined pictograms from icons.ts.
 * Motion is short and stops under prefers-reduced-motion.
 */

/** One accent per character; anyone unknown gets the rift green. */
/** One accent per hero, kept clear of the green brand and of each other (no orange anywhere: the owner asked). */
const ACCENTS: Record<string, string> = { Bram: '#3fa9ff', Pip: '#ff5fb8' };
const FACES: Record<string, string> = { Bram: 'face:bram', Pip: 'face:pip' };
const BRAND = '#8cff3a';
const MONO = `ui-monospace,SFMono-Regular,Menlo,Consolas,monospace`;
/** The display face: embedded (relative to the page, so it works under any base path), then bold rounded system faces. */
const DISPLAY = `'Luckiest Guy','Arial Rounded MT Bold','Trebuchet MS',system-ui,sans-serif`;
const BODY = `ui-rounded,'SF Pro Rounded','Arial Rounded MT Bold','Nunito','Segoe UI',system-ui,-apple-system,Roboto,Arial,sans-serif`;
const RIFT = `radial-gradient(circle,#03140a 0 14%,#0000 42%),conic-gradient(from 0deg,#0b8a3e,#8cff3a,#f2ffd8,#2cf0a4,#0b8a3e,#c8ff5a,#0b8a3e)`;
const mask = (g: string): string => `-webkit-mask-image:${g}; mask-image:${g};`;
const CAP = `background:linear-gradient(#fffdf2 0 55%,#ebe3c4); color:#14161f; box-shadow:0 0 0 2px var(--ink),1px 3px 0 2px var(--ink); margin-bottom:3px;`;

const css = `
@font-face { font-family:'Luckiest Guy'; src:url(fonts/LuckiestGuy-Regular.ttf) format('truetype'); font-display:swap; }
.wh-ui { --ink:#0b0d14; --line:#ffffff24; --text:#fffbea; --dim:#cbc5e8; --mute:#8d86b6; --brand:${BRAND}; --warn:#ff4f6d; --gold:#ffd23a; --violet:#b48cff; --pink:#ff5fb8;
  --panel:linear-gradient(180deg,#2d2468f2,#191340f2); --drop:4px 5px 0 var(--ink);
  --ease:cubic-bezier(.2,.8,.2,1); --spring:cubic-bezier(.3,1.45,.5,1);
  font-family:${BODY}; font-size:13px; font-weight:600; line-height:1.4; color:var(--text); -webkit-font-smoothing:antialiased; }
.wh-ui .wh-d { font-family:${DISPLAY}; font-weight:400; letter-spacing:.04em; }
.wh-ui *, .wh-ui *::before, .wh-ui *::after { box-sizing:border-box; }
.wh-ic { display:block; flex:none; width:1em; height:1em; overflow:visible; }
.wh-ui kbd { display:inline-grid; place-items:center; min-width:21px; height:21px; padding:1px 5px 0; border-radius:6px; font:400 12px/1 ${DISPLAY}; letter-spacing:.03em; white-space:nowrap; vertical-align:middle; ${CAP} }
.wh-ui kbd.p { font-size:17px; line-height:.5; padding-bottom:5px; }
.wh-glyph { --ic-ink:#0000; display:inline-grid; place-items:center; width:22px; height:22px; border-radius:50%; font-size:17px; font-style:normal; vertical-align:middle; ${CAP} }
.wh-glyph.wide { width:30px; border-radius:7px; font-size:19px; }
.wh-mouse { --ic-ink:#0000; display:inline-grid; place-items:center; width:18px; height:22px; font-size:21px; font-style:normal; vertical-align:middle; color:var(--text); }
.wh-ui :focus-visible { outline:2px solid #fff; outline-offset:3px; }
.wh-box { background:var(--panel); border:3px solid var(--ink); border-radius:16px; box-shadow:var(--drop),inset 0 2px 0 #ffffff29,inset 0 -3px 0 #0000004d; }
.wh-btn { position:relative; display:inline-flex; align-items:center; justify-content:center; gap:9px; font-family:${DISPLAY}; font-size:18px; font-weight:400; line-height:1; letter-spacing:.05em; padding:14px 26px 12px; border-radius:16px; border:3px solid var(--ink);
  background:linear-gradient(#d6ff8c,#8cff3a 52%,#5bd21c); color:var(--ink); cursor:pointer; box-shadow:0 5px 0 var(--ink),4px 10px 0 #0b0d1459,inset 0 2.5px 0 #ffffffb3,inset 0 -4px 0 #2e8a0c66; transition:transform .12s var(--ease),filter .12s,box-shadow .12s; }
.wh-btn:hover { transform:translateY(-2px) rotate(-1deg); filter:brightness(1.06); box-shadow:0 7px 0 var(--ink),4px 13px 0 #0b0d1459,inset 0 2.5px 0 #ffffffb3,inset 0 -4px 0 #2e8a0c66; }
.wh-btn:active { transform:translateY(4px); box-shadow:0 1px 0 var(--ink),inset 0 2.5px 0 #ffffffb3; }
.wh-btn.alt { background:linear-gradient(#ffb3dd,#ff5fb8 52%,#e03893); color:var(--ink); box-shadow:0 5px 0 var(--ink),4px 10px 0 #0b0d1459,inset 0 2.5px 0 #ffffffa6,inset 0 -4px 0 #9c1c6266; }
.wh-btn .wh-ic { font-size:18px; }

.wh-seat { position:absolute; top:0; bottom:0; overflow:hidden; container:seat / size; --acc:var(--brand); }
.wh-fx, .wh-fx i, .wh-hurt, .wh-flash { position:absolute; inset:0; pointer-events:none; }
.wh-fx .t-drops { background:conic-gradient(from var(--spin,0deg),#ff7ab8,#ffd76a,#8df0a8,#6aa5ff,#c68bff,#ff7ab8); mix-blend-mode:soft-light; opacity:calc(var(--drops,0)*.6); ${mask('radial-gradient(ellipse at center,#0000 30%,#000 95%)')} }
.wh-fx .t-leaf { background:radial-gradient(ellipse at 50% 58%,#0000 42%,#173f2ce6 115%); opacity:calc(var(--leaf,0)*.85); }
.wh-fx .t-brew { background:radial-gradient(ellipse at center,#0000 46%,#5c3608e6 118%); opacity:calc(var(--brew,0)*.8); }
.wh-fx .t-turbo { background:repeating-conic-gradient(from 0deg,#ffffff33 0 .5deg,#0000 .5deg 5deg); opacity:calc(var(--turbo,0)*.55); ${mask('radial-gradient(ellipse at center,#0000 52%,#000 100%)')} }
.wh-hurt { background:radial-gradient(ellipse at center,#0000 42%,#e5484dd9 118%); opacity:0; transition:opacity .35s; }
.wh-flash { opacity:0; mix-blend-mode:screen; }

.wh-cross { position:absolute; left:50%; top:50%; width:64px; height:64px; margin:-32px 0 0 -32px; pointer-events:none; color:#fff; filter:drop-shadow(0 0 1px #000) drop-shadow(0 0 1.5px #000b); transition:color .2s,opacity .2s; }
.wh-cross svg { display:block; width:100%; height:100%; overflow:visible; }
.wh-cross .r * { fill:none; stroke:currentColor; stroke-width:1.7; stroke-linecap:round; stroke-linejoin:round; }
.wh-cross .r .d { fill:currentColor; stroke:none; }
.wh-cross .hm { opacity:0; fill:none; stroke:#fff; stroke-width:2.5; stroke-linecap:round; }
.wh-cross .hm.kill { stroke:#ff5568; stroke-width:3.2; }
.wh-cross .kr { opacity:0; fill:none; stroke:#ff5568; stroke-width:2.2; }
.wh-seat.dry .wh-cross { color:var(--gold); opacity:.55; }

.wh-compass { position:absolute; left:50%; top:12px; --side:284px; width:min(440px,calc(100% - 2*var(--side))); height:48px; transform:translateX(-50%); display:none; pointer-events:none; }
.has-compass .wh-compass { display:block; }
.wh-compass .strip { position:absolute; inset:0 0 auto 0; height:27px; overflow:hidden; background:linear-gradient(#2d2468e6,#191340e6); border:3px solid var(--ink); border-radius:10px; ${mask('linear-gradient(90deg,#0000,#000 14%,#000 86%,#0000)')} }
.wh-compass .tape { position:absolute; left:0; top:0; height:100%; width:600%; will-change:transform; }
.wh-compass .tape i { position:absolute; bottom:4px; width:1.5px; height:5px; margin-left:-.75px; border-radius:1px; background:#ffffff70; }
.wh-compass .tape b { position:absolute; top:5px; transform:translateX(-50%); font:400 11px/1 ${DISPLAY}; letter-spacing:.06em; color:#ffffffb3; text-shadow:1px 1px 0 var(--ink); }
.wh-compass .tape b.c { top:3px; font-size:15px; color:var(--text); } .wh-compass .tape b.n { color:var(--acc); }
.wh-compass .needle { position:absolute; left:50%; top:-6px; margin-left:-8px; border:8px solid #0000; border-top:10px solid var(--acc); filter:drop-shadow(0 2px 0 var(--ink)) drop-shadow(0 -1px 0 var(--ink)); }
.wh-compass .mk { position:absolute; top:3px; width:21px; height:21px; margin-left:-10.5px; display:grid; place-items:center; border-radius:7px; background:var(--gold); color:var(--ink); font-size:14px; font-style:normal; box-shadow:0 0 0 2px var(--ink),1px 2px 0 2px var(--ink); --ic-ink:#0000; transition:transform .15s var(--ease),opacity .15s; }
.wh-compass .mk.off { opacity:.6; transform:scale(.78); } .wh-compass .mk.near { transform:scale(1.14); }
.wh-compass .capn { position:absolute; left:50%; top:31px; transform:translateX(-50%); white-space:nowrap; padding:2px 10px 2px; border-radius:999px; background:#191340; border:2px solid var(--ink); box-shadow:2px 2px 0 var(--ink); font-size:11px; font-weight:800; opacity:0; transition:opacity .15s; }
.wh-compass .capn.on { opacity:1; } .wh-compass .capn span { margin-left:6px; color:var(--dim); font:600 10.5px/1 ${MONO}; }

.wh-left { position:absolute; left:16px; top:14px; width:256px; display:flex; flex-direction:column; gap:8px; }
.wh-plate { position:relative; display:flex; gap:11px; align-items:center; padding:9px 12px 10px 13px; overflow:hidden; }
.wh-plate::before { content:''; position:absolute; inset:0 auto 0 0; width:7px; background:var(--acc); box-shadow:2px 0 0 var(--ink); }
.wh-face { flex:none; width:48px; height:48px; margin-left:3px; border-radius:50%; display:grid; place-items:center; overflow:hidden; font-size:37px; font-style:normal; font-weight:800; color:var(--ink); --ic-ink:#0000;
  background:radial-gradient(circle at 34% 26%,color-mix(in srgb,var(--acc) 55%,#fff),var(--acc) 60%); box-shadow:0 0 0 3px var(--ink),2px 3px 0 3px var(--ink); }
.wh-face .wh-ic { margin-top:6px; } .wh-face span { font-size:20px; }
.wh-who { flex:1; min-width:0; }
.wh-nrow { display:flex; align-items:center; gap:7px; }
/* Luckiest Guy's umlauts and accents reach ~.2em above its ascent (Ü .87em, ascent .70em), so display text that clips
   (overflow:hidden) gets .2em more room on top, taken back with a negative margin where its box allows. */
.wh-name { padding-top:calc(2px + .2em); margin-top:-.2em; font:400 20px/1 ${DISPLAY}; letter-spacing:.05em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--text); text-shadow:2px 2px 0 var(--ink); }
.wh-pn { display:none; padding:3px 5px 1px; border-radius:5px; background:var(--acc); color:var(--ink); font:400 11px/1 ${DISPLAY}; letter-spacing:.05em; box-shadow:0 0 0 2px var(--ink); }
.half .wh-pn { display:block; }
.wh-stat { display:flex; align-items:center; gap:7px; margin-top:5px; }
.wh-stat .wh-ic { font-size:15px; } .wh-stat.h .wh-ic { color:var(--warn); } .wh-stat.e .wh-ic { color:var(--gold); }
.wh-stat span { width:26px; padding-top:2px; text-align:right; font:400 12px/1 ${DISPLAY}; letter-spacing:.03em; color:var(--text); }
.wh-bar { position:relative; flex:1; height:13px; border-radius:7px; background:#0b0d14; box-shadow:0 0 0 2px var(--ink),1px 2px 0 2px var(--ink); overflow:hidden; }
.wh-stat.e .wh-bar { height:9px; }
.wh-bar i { position:absolute; inset:0 auto 0 0; border-radius:inherit; }
.wh-bar .hp { background:linear-gradient(#ffb8c4 0 28%,#ff4f6d 30% 72%,#d62a4d 74%); transition:width .18s ease-out; }
.wh-bar .ghost { background:#fff; opacity:.9; transition:width .7s .25s var(--ease); }
.wh-bar .en { background:linear-gradient(#fff6b0 0 30%,#ffd23a 32% 70%,#e9a514 72%); transition:width .22s linear; }
.wh-stat.h .wh-bar::after { content:''; position:absolute; inset:0; background:repeating-linear-gradient(90deg,#0000 0 calc(10% - 2px),#0b0d14 calc(10% - 2px) 10%); }
.wh-low .hp { animation:wh-pulse .55s ease-in-out infinite alternate; } .wh-low .wh-stat.h .wh-ic { animation:wh-beat .55s ease-in-out infinite alternate; }
.dry .wh-stat.e .wh-ic, .dry .wh-slot .cost { animation:wh-pulse .4s ease-in-out infinite alternate; }
.wh-job { padding:9px 12px 11px; }
.wh-job.new { animation:wh-note .9s var(--ease); }
.wh-jh { display:flex; align-items:center; gap:6px; }
.wh-jh .wh-ic { font-size:14px; color:var(--acc); }
.wh-lbl { flex:1; padding-top:2px; font:400 13px/1 ${DISPLAY}; letter-spacing:.08em; text-transform:uppercase; color:var(--acc); text-shadow:1.5px 1.5px 0 var(--ink); }
.wh-cnt { padding:3px 6px 1px; border-radius:6px; background:var(--gold); color:var(--ink); font:400 12px/1 ${DISPLAY}; box-shadow:0 0 0 2px var(--ink); }
.wh-mission { margin-top:5px; font-size:12.5px; line-height:1.36; color:var(--dim); }
.wh-mission b { display:block; margin-bottom:2px; font:400 15.5px/1.15 ${DISPLAY}; letter-spacing:.03em; color:var(--text); } .wh-mission br { display:none; }
.wh-prog { display:flex; gap:4px; margin-top:9px; }
.wh-prog i { flex:1; height:7px; border-radius:4px; background:#0b0d14; box-shadow:0 0 0 1.5px var(--ink); transition:background .3s,flex-grow .3s; }
.wh-prog i.on { background:var(--acc); }
.wh-effects { display:flex; flex-wrap:wrap; gap:6px; }
.wh-chip { position:relative; display:flex; align-items:center; gap:6px; padding:4px 10px 5px 7px; border-radius:999px; background:#191340f0; border:2.5px solid var(--ink); box-shadow:2px 3px 0 var(--ink); font-size:12px; font-weight:800; overflow:hidden; animation:wh-pop .28s var(--spring); }
.wh-chip .wh-ic { font-size:15px; color:var(--c); --glow:var(--c); }
.wh-chip::after { content:''; position:absolute; left:0; bottom:0; height:3.5px; width:var(--p); background:var(--c); transition:width 1s linear; }
.wh-chip span { color:var(--dim); font:600 11px/1 ${MONO}; }

.wh-kit { position:absolute; right:16px; bottom:14px; width:268px; display:flex; flex-direction:column; gap:7px; }
.wh-slot { position:relative; display:flex; align-items:center; gap:10px; min-height:56px; padding:7px 10px 7px 8px; }
.wh-slot .ico { flex:none; width:44px; height:44px; display:grid; place-items:center; border-radius:12px; font-size:33px; color:#fffbea; --glow:var(--c,var(--acc)); background:radial-gradient(circle at 50% 22%,#4a3d99,#251c5a 70%); box-shadow:0 0 0 2.5px var(--ink),2px 3px 0 2.5px var(--ink),inset 0 2px 0 #ffffff33; }
.wh-slot .t { flex:1; min-width:0; }
.wh-slot small { display:block; font:400 11px/1.1 ${DISPLAY}; letter-spacing:.08em; text-transform:uppercase; color:var(--c,var(--dim)); }
.wh-slot b { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; padding-top:calc(1px + .2em); margin-top:-.2em; font:400 15px/1.1 ${DISPLAY}; letter-spacing:.02em; overflow:hidden; overflow-wrap:break-word; hyphens:auto; text-shadow:1.5px 1.5px 0 var(--ink); }
.wh-slot .meta { display:flex; align-items:center; gap:3px; margin-top:1px; font-size:11px; font-weight:700; color:var(--dim); white-space:nowrap; }
.wh-slot .meta .wh-ic { font-size:12px; color:var(--gold); }
.wh-slot .n { font:400 19px/1 ${DISPLAY}; letter-spacing:.02em; text-shadow:1.5px 1.5px 0 var(--ink); }
.wh-slot .k { display:flex; flex-direction:column; align-items:center; gap:2px; min-width:24px; }
.wh-slot .k em { font-style:normal; font:400 9.5px/1 ${DISPLAY}; letter-spacing:.1em; text-transform:uppercase; color:var(--mute); }
.wh-slot .k .two { display:flex; gap:4px; }
.wh-slot.item { min-height:46px; } .wh-slot.item .ico { width:34px; height:34px; margin:0 5px; border-radius:10px; font-size:25px; }
.wh-slot.none b, .wh-slot.none .n { color:var(--mute); } .wh-slot.none .ico { opacity:.45; }
.wh-slot.dest .ico { color:var(--c); }
.wh-slot.dest small { color:var(--c); }
.wh-kit .raw { padding:8px 12px; text-align:right; font-weight:600; }

/* Notices sit up under the compass and prompts down above the subtitle: the middle of the view belongs to the hero and the crosshair. */
.wh-mid, .wh-foot { position:absolute; left:50%; transform:translateX(-50%); display:flex; flex-direction:column; align-items:center; gap:9px; width:min(92%,500px); pointer-events:none; }
.wh-mid { top:70px; } .wh-foot { bottom:150px; }
.wh-toast { display:flex; align-items:center; gap:10px; max-width:100%; padding:8px 16px 8px 9px; font-size:14px; font-weight:800; line-height:1.3; opacity:0; transform:translateY(10px) scale(.96); transition:opacity .2s var(--ease),transform .26s var(--spring); }
.wh-toast.on { opacity:1; transform:none; }
.wh-toast:not(.on) { position:absolute; top:0; }
.wh-toast .ti { flex:none; width:30px; height:30px; display:grid; place-items:center; border-radius:9px; background:var(--acc); color:var(--ink); --glow:var(--ink); --ic-ink:#0000; font-size:21px; box-shadow:0 0 0 2.5px var(--ink); }
.wh-prompt { display:flex; align-items:center; flex-wrap:wrap; justify-content:center; gap:4px 7px; padding:6px 16px 6px 9px; border-radius:999px; font-size:14px; font-weight:800; animation:wh-pop .22s var(--spring); }
.wh-prompt s { text-decoration:none; color:var(--mute); }
.wh-prompt { transition:opacity .6s; } .wh-prompt.seen { opacity:0; }
.wh-sub { position:absolute; left:300px; right:300px; bottom:92px; width:fit-content; margin:0 auto; transform:translateY(8px); max-width:720px; padding:9px 18px 9px; border-radius:16px; background:#fffbea; color:#17142e; border:3px solid var(--ink); box-shadow:var(--drop); font-size:16px; font-weight:700; line-height:1.38; text-align:center; opacity:0; transition:opacity .2s,transform .24s var(--ease); pointer-events:none; }
.wh-sub.on { opacity:1; transform:none; }
.wh-sub b { display:inline-block; margin-right:9px; padding:3px 8px 1px; border-radius:6px; background:var(--who,var(--acc)); color:var(--ink); font:400 12px/1.2 ${DISPLAY}; letter-spacing:.08em; text-transform:uppercase; vertical-align:2px; box-shadow:0 0 0 2px var(--ink); transform:rotate(-3deg); }
.wh-pins { position:absolute; inset:0; pointer-events:none; }
.wh-pin { position:absolute; transform:translate(-50%,-100%); margin-top:-12px; display:flex; align-items:center; gap:6px; padding:4px 12px 4px 6px; border-radius:999px; background:#211a4f; border:2.5px solid var(--ink); box-shadow:2px 3px 0 var(--ink); font-size:12px; font-weight:800; white-space:nowrap; animation:wh-pop .2s var(--spring); }
.wh-pin::after { content:''; position:absolute; left:50%; top:100%; margin:0 0 0 -6px; border:6px solid #0000; border-top:8px solid #211a4f; filter:drop-shadow(0 2.5px 0 var(--ink)); }
.wh-pin.under { visibility:hidden; }
.wh-pin > .wh-ic { font-size:15px; color:var(--acc); --glow:var(--acc); } .wh-pin.bare { padding-left:11px; }

.wh-wheel { position:absolute; inset:0; display:grid; place-items:center; visibility:hidden; pointer-events:none; --d:min(86vw,80vh,560px); transition:visibility 0s .17s; }
@supports (width:1cqw) { .wh-wheel { --d:min(88cqw,80cqh,560px); } }
.wh-wheel.on { visibility:visible; transition-delay:0s; }
.wh-wheel .veil { position:absolute; inset:0; background:radial-gradient(circle at center,#090b12c7 0,#090b1285 60%,#090b1247 100%); -webkit-backdrop-filter:blur(5px) saturate(.8); backdrop-filter:blur(5px) saturate(.8); opacity:0; transition:opacity .16s; }
.wh-wheel.on .veil { opacity:1; }
.wh-wheel .stage { position:relative; width:var(--d); height:var(--d); font-size:calc(var(--d)*.025); opacity:0; transform:scale(.88) rotate(-7deg); transition:opacity .13s,transform .22s var(--spring); }
.wh-wheel.on .stage { opacity:1; transform:none; }
.wh-wheel svg.ring { position:absolute; inset:0; width:100%; height:100%; overflow:visible; filter:drop-shadow(0 14px 22px #0009); }
.wh-wheel .w { color:#dedbd1; --glow:var(--c); transition:transform .15s var(--spring); }
.wh-wheel .w .bg { fill:#241c58; stroke:var(--ink); stroke-width:5; stroke-linejoin:round; transition:fill .12s; }
.wh-wheel .w .rim { fill:var(--c); opacity:.5; transition:opacity .12s; }
.wh-wheel .w .ic { transition:transform .16s var(--spring); }
.wh-wheel .w .lb { fill:#cbc5e8; font-family:${DISPLAY}; letter-spacing:.04em; text-anchor:middle; transition:fill .12s; }
.wh-wheel .w .pl circle { fill:var(--ink); stroke:#ffffff38; stroke-width:1; } .wh-wheel .w .pl { color:#c4c7d4; }
.wh-wheel .w.sel { transform:translate(var(--lx),var(--ly)); color:#fff; }
.wh-wheel .w.sel .bg { fill:color-mix(in srgb,var(--c) 55%,#241c58); }
.wh-wheel .w.sel .rim { opacity:1; } .wh-wheel .w.sel .lb { fill:#fff; } .wh-wheel .w.sel .ic { transform:scale(1.14); }
.wh-wheel .w.lock { color:#666b80; --glow:#666b80; --c:#8f94a8; }
.wh-wheel .w.lock .bg { fill:#14102e; } .wh-wheel .w.lock .lb { fill:#666b80; } .wh-wheel .w.lock .rim { opacity:.14; }
.wh-wheel .w.lock.sel .bg { fill:#2c2650; } .wh-wheel .w.lock.sel .rim { opacity:.5; }
.wh-wheel .ptr { fill:var(--gold); stroke:var(--ink); stroke-width:3.5; stroke-linejoin:round; transition:transform .16s var(--ease),opacity .12s; }
.wh-wheel .hub { position:absolute; left:50%; top:50%; width:36.8%; height:36.8%; transform:translate(-50%,-50%); border-radius:50%; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:0 1.5em; text-align:center;
  background:radial-gradient(circle at 50% 24%,#3a2f80,#191340 78%); box-shadow:0 0 0 .3em var(--ink),.2em .28em 0 .3em var(--ink),inset 0 .12em 0 #ffffff2e; }
.wh-wheel .hub .kk { font:400 .85em/1 ${DISPLAY}; letter-spacing:.1em; text-transform:uppercase; color:var(--c,var(--acc)); text-shadow:.08em .08em 0 var(--ink); }
.wh-wheel .hub .hi { margin:.1em 0 .04em; font-size:2.5em; color:var(--text); --glow:var(--c,var(--acc)); }
.wh-wheel .hub b { font:400 1.45em/1.08 ${DISPLAY}; letter-spacing:.03em; text-shadow:.07em .07em 0 var(--ink); }
.wh-wheel .hub .bl { margin-top:.28em; font-size:.86em; line-height:1.26; color:var(--dim); }
.wh-wheel .hub .st { display:flex; gap:.75em; margin-top:.5em; font:400 .9em/1 ${DISPLAY}; letter-spacing:.04em; }
.wh-wheel .hub .st span { display:inline-flex; align-items:center; gap:.28em; } .wh-wheel .hub .st .wh-ic { color:var(--gold); }
.wh-wheel .ttl, .wh-wheel .hint { position:absolute; left:50%; transform:translateX(-50%); white-space:nowrap; opacity:0; transition:opacity .16s; }
.wh-wheel.on .ttl, .wh-wheel.on .hint { opacity:1; }
.wh-wheel .ttl { bottom:calc(50% + var(--d)/2 + 4px); display:flex; align-items:center; gap:8px; font:400 20px/1 ${DISPLAY}; letter-spacing:.08em; text-transform:uppercase; color:var(--text); text-shadow:2px 2px 0 var(--ink); }
.wh-wheel .ttl .wh-ic { font-size:17px; color:var(--acc); --glow:var(--acc); }
.wh-wheel .hint { top:calc(50% + var(--d)/2 + 8px); display:flex; align-items:center; gap:7px; padding:4px 13px 4px 9px; border-radius:999px; background:#191340; border:2.5px solid var(--ink); box-shadow:2px 3px 0 var(--ink); font-size:12px; font-weight:700; color:var(--dim); }
.wh-wheel .hint b { color:var(--text); font-weight:700; }
/* A lift ride: two doors slide shut over the view (--k: 0 open, 1 shut) with the floor counter on them. */
.wh-lift { position:absolute; inset:0; overflow:hidden; pointer-events:none; visibility:hidden; --k:0; --c:#d9b23c; }
.wh-lift.on { visibility:visible; }
.wh-lift .dl, .wh-lift .dr { position:absolute; top:0; bottom:0; width:50.4%; background:linear-gradient(90deg,#2a2e3a,#3b404e 46%,#313644); box-shadow:inset 0 0 0 3px #0b0d14,inset 0 0 70px #0009; }
.wh-lift .dl { left:0; border-right:5px solid var(--c); transform:translateX(calc((var(--k) - 1)*100%)); }
.wh-lift .dr { right:0; border-left:5px solid var(--c); transform:translateX(calc((1 - var(--k))*100%)); }
.wh-lift .pl { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); display:flex; flex-direction:column; align-items:center; gap:5px; min-width:150px; padding:12px 28px 14px; border-radius:14px; background:#0b0d14; box-shadow:0 0 0 2px var(--c),0 12px 32px #000b; opacity:var(--k); }
.wh-lift .pl .ar { height:20px; font-size:18px; line-height:20px; color:var(--c); }
.wh-lift .pl b { font:400 60px/1 ${DISPLAY}; letter-spacing:.03em; color:var(--c); text-shadow:0 0 20px var(--c); }
.wh-lift .pl small { font-size:12px; font-weight:800; letter-spacing:.16em; text-transform:uppercase; white-space:nowrap; color:var(--dim); }

.wh-seat.right .wh-left { left:auto; right:16px; }
.wh-seat.right .wh-kit { right:auto; left:16px; }
.half .wh-compass { --side:98px; }
.half .wh-left { width:240px; }
.half .wh-kit { width:248px; }
/* Half a screen: the notice takes the free corner beside the name plate, the prompt the strip above the subtitle, both clear of the hero. */
.half .wh-mid { left:268px; right:92px; top:66px; width:auto; transform:none; align-items:flex-end; } .half.right .wh-mid { left:92px; right:268px; align-items:flex-start; }
.half .wh-toast { font-size:13px; padding:7px 13px 7px 8px; }
.half .wh-foot { left:16px; right:280px; bottom:128px; width:auto; transform:none; align-items:flex-start; } .half.right .wh-foot { left:280px; right:16px; align-items:flex-end; }
.half .wh-prompt { justify-content:flex-start; font-size:12.5px; }
.half .wh-sub, .half.right .wh-sub { left:16px; right:280px; bottom:16px; width:auto; margin:0; max-width:none; transform:translateY(8px); font-size:15px; text-align:left; }
.half.right .wh-sub { left:280px; right:16px; }
.half .wh-sub.on { transform:none; }
@container seat (max-width:1040px) { .wh-compass { --side:208px; } .has-compass .wh-left { top:58px; } }
/* The spoken line has its own lane between the tips and the kit; where that lane is narrow the line is smaller and the prompts sit higher, so three lines of talk never reach them. */
@container seat (max-width:1180px) { .wh-seat:not(.half) .wh-sub { font-size:14px; padding:7px 14px 8px; } .wh-seat:not(.half) .wh-foot { bottom:178px; } }
/* A narrow solo window has no room between the tips and the kit: the line goes up between the name plate and the map. */
@container seat (max-width:900px) { .wh-seat:not(.half) .wh-mid { top:158px; } .wh-seat:not(.half) .wh-sub { left:286px; right:206px; top:68px; bottom:auto; width:auto; margin:0; max-width:none; transform:translateY(-8px); font-size:14.5px; } .wh-seat:not(.half) .wh-sub.on { transform:none; } }
/* A small half: keep the panels clear of the crosshair. */
@container seat (max-width:590px) { .half .wh-left { width:204px; } .half .wh-kit { width:236px; } .half .wh-sub, .half.right .wh-sub { right:264px; } .half.right .wh-sub { left:264px; right:16px; } }
/* Split screen: each half is half as wide, so every panel shrinks to what a player needs at a glance. The objective keeps
   its title and two lines (the pause menu has the rest), the kit keeps icon, name and key, and the spoken line is smaller. */
.half .wh-left { width:196px; } .half .wh-plate { padding:6px 9px 7px 6px; } .half .wh-face { width:40px; height:40px; }
.half .wh-job { padding:6px 10px 7px; } .half .wh-jh { display:none; }
.half .wh-mission { margin-top:0; font-size:11px; line-height:1.3; display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:3; overflow:hidden; } .half .wh-mission > div { display:none; } .half .wh-mission > b:first-child { margin:0; padding-top:.2em; font-size:12.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.half .wh-kit { width:206px; gap:5px; bottom:12px; }
.half .wh-slot, .half .wh-slot.item { min-height:36px; padding:4px 8px 4px 5px; gap:7px; } .half .wh-slot small, .half .wh-slot .meta, .half .wh-slot .k em { display:none; }
.half .wh-slot .ico, .half .wh-slot.item .ico { width:27px; height:27px; margin:0; border-radius:7px; font-size:20px; } .half .wh-slot b { font-size:12.5px; } .half .wh-slot .n { font-size:14px; }
.half .wh-mid { left:224px; } .half.right .wh-mid { right:224px; }
.half .wh-foot { right:228px; bottom:96px; } .half.right .wh-foot { left:228px; right:16px; }
.half .wh-sub, .half.right .wh-sub { right:228px; bottom:12px; padding:6px 11px 7px; font-size:13px; line-height:1.32; } .half.right .wh-sub { left:228px; right:16px; }
.half .wh-sub b { margin-right:6px; padding:1px 5px; font-size:9.5px; }
@container seat (max-width:590px) { .half .wh-left { width:176px; } .half .wh-kit { width:186px; } .half .wh-foot, .half .wh-sub { right:208px; } .half.right .wh-foot, .half.right .wh-sub { left:208px; right:16px; } }
/* Halves of a window under about 1000 px: kit names wrap instead of being cut, and the tips sit wide under the name plate, not squeezed beside it. */
@container seat (max-width:520px) { .half .wh-slot b { white-space:normal; overflow:visible; text-overflow:clip; line-height:1.1; } .half .wh-mid, .half.right .wh-mid { left:16px; right:16px; top:212px; } }

/* While the tips card is up (the first minute) the subtitle keeps to the gap between it and the kit. */
@container seat (min-width:901px) { .has-tips .wh-seat:not(.half) .wh-sub { left:362px; } }
.wh-split { position:absolute; top:0; bottom:0; left:50%; width:8px; margin-left:-4px; background:linear-gradient(90deg,var(--ink) 0 3px,var(--brand) 3px 5px,var(--ink) 5px); display:none; }
.wh-tips { position:absolute; left:16px; bottom:14px; width:330px; padding:10px 13px 11px; pointer-events:none; animation:wh-rise .3s var(--ease); }
.wh-tips header { display:flex; align-items:center; gap:7px; font:400 14px/1 ${DISPLAY}; letter-spacing:.08em; text-transform:uppercase; color:var(--brand); text-shadow:1.5px 1.5px 0 var(--ink); }
.wh-tips header .wh-ic { font-size:17px; } .wh-tips header span { flex:1; padding-top:2px; }
.wh-tips header i { width:16px; height:7px; border-radius:4px; background:#0b0d14; box-shadow:0 0 0 1.5px var(--ink); transition:background .3s; } .wh-tips header i.on { background:var(--brand); }
.wh-tip { display:flex; gap:11px; align-items:center; margin-top:8px; min-height:50px; }
.wh-tip.swap { animation:wh-tip .35s var(--ease); }
.wh-tip .ti { flex:none; width:42px; height:42px; display:grid; place-items:center; border-radius:12px; background:radial-gradient(circle at 50% 22%,#4a3d99,#251c5a 70%); box-shadow:0 0 0 2.5px var(--ink),2px 3px 0 2.5px var(--ink); font-size:27px; --glow:var(--brand); }
.wh-tip b { display:block; font-size:14.5px; font-weight:800; line-height:1.5; } .wh-tip span { display:block; margin-top:1px; font-size:12px; line-height:1.35; color:var(--dim); }
.wh-quick { margin-top:9px; padding-top:8px; border-top:2px dashed #ffffff26; font-size:11.5px; line-height:2.2; color:var(--dim); }
.wh-quick b, .wh-keysline b { display:inline-grid; place-items:center; min-width:21px; height:21px; padding:1px 5px 0; margin-right:3px; border-radius:6px; font:400 12px/1 ${DISPLAY}; letter-spacing:.03em; white-space:nowrap; vertical-align:middle; ${CAP} }

.wh-start, .wh-pause { position:absolute; inset:0; z-index:5; pointer-events:auto; display:flex; overflow:auto; }
.wh-start { background:linear-gradient(#0c0a2a 0%,#22145c 34%,#4a1f86 58%,#8a2a9a 78%,#d6338a 94%,#ff5fb8 100%); }
.wh-sky { position:absolute; inset:0; overflow:hidden; pointer-events:none; }
/* Comic halftone over the sky, strongest at the top. */
.wh-sky::before { content:''; position:absolute; inset:0; background:radial-gradient(circle,#ffffff1c 1.3px,#0000 1.8px) 0 0 / 13px 13px; ${mask('linear-gradient(#000,#0000 70%)')} }
.wh-stars { position:absolute; inset:0 0 40% 0; animation:wh-twinkle 5s ease-in-out infinite alternate;
  background:radial-gradient(1.5px 1.5px at 8% 22%,#fff,#0000),radial-gradient(1px 1px at 17% 61%,#fff,#0000),radial-gradient(2px 2px at 29% 14%,#fff6d8,#0000),radial-gradient(1px 1px at 38% 43%,#fff,#0000),radial-gradient(1.5px 1.5px at 52% 9%,#fff,#0000),radial-gradient(1px 1px at 61% 52%,#cfe0ff,#0000),radial-gradient(2px 2px at 74% 27%,#fff,#0000),radial-gradient(1px 1px at 86% 12%,#fff,#0000),radial-gradient(1.5px 1.5px at 93% 47%,#fff6d8,#0000),radial-gradient(1px 1px at 45% 72%,#fff,#0000); }
.wh-rift { position:absolute; right:2%; top:3%; width:min(26vh,17vw); aspect-ratio:1; border-radius:50%; opacity:.9; background:${RIFT}; animation:wh-spin 40s linear infinite; ${mask('radial-gradient(circle,#000 50%,#0000 71%)')} }
.wh-saucer { position:absolute; left:0; top:26%; width:74px; animation:wh-drift 38s linear infinite; }
.wh-town { position:absolute; left:0; bottom:0; width:100%; height:min(34vh,250px); }
.wh-town .far { fill:#3d1d66; } .wh-town .near { fill:#110b29; } .wh-town .lit { fill:#ffd23a; }
.wh-title { position:relative; display:flex; flex-direction:column; align-items:center; text-align:center; padding:14px 20px 16px; width:min(860px,100%); margin:auto; }
.wh-title > * { animation:wh-rise .5s var(--ease) backwards; }
.wh-title > :nth-child(2) { animation-delay:.05s; } .wh-title > :nth-child(3) { animation-delay:.1s; } .wh-title > :nth-child(4) { animation-delay:.15s; } .wh-title > :nth-child(5) { animation-delay:.2s; } .wh-title > :nth-child(6) { animation-delay:.25s; }
.wh-kick { display:inline-block; padding:6px 14px 3px; border-radius:9px; background:var(--gold); color:var(--ink); border:3px solid var(--ink); box-shadow:3px 4px 0 var(--ink); font:400 13px/1 ${DISPLAY}; letter-spacing:.14em; text-transform:uppercase; transform:rotate(-2deg); }
/* The logo: wobbling letters in electric green, extruded in ink, a spinning rift for the O, lightning flickering round them. */
.wh-logo { position:relative; margin:14px 0 0; font:400 clamp(44px,min(9.4vw,14.5vh),120px)/.9 ${DISPLAY}; letter-spacing:.02em; text-transform:uppercase; white-space:nowrap; }
.wh-logo .wl { position:relative; z-index:1; display:block; }
.wh-logo b { display:inline-block; font-weight:400; color:#b8ff3c; -webkit-text-stroke:.085em var(--ink); paint-order:stroke fill;
  text-shadow:0 .045em 0 #3aa81a,0 .085em 0 #1d6b10,.015em .13em 0 var(--ink),.03em .15em 0 var(--ink),0 0 .4em #8cff3a73;
  transform:rotate(var(--r)) translateY(var(--y)); animation:wh-wob 2.4s ease-in-out infinite alternate; animation-delay:calc(var(--i) * -.41s); }
.wh-logo .wl i { display:inline-block; width:.76em; height:.76em; margin:0 .02em; vertical-align:-.02em; border-radius:50%; border:.07em solid var(--ink); box-shadow:.03em .1em 0 var(--ink),0 0 .45em #8cff3aa6; background:${RIFT}; animation:wh-spin 7s linear infinite; }
.wh-logo em { position:relative; z-index:1; display:block; width:max-content; margin:.14em auto 0; padding:.2em .42em .06em .55em; font-style:normal; font-size:.4em; letter-spacing:.14em; line-height:1; background:var(--pink); border:.08em solid var(--ink); border-radius:.28em; box-shadow:.07em .12em 0 var(--ink),inset 0 .07em 0 #ffffff80; transform:rotate(-2.5deg); }
.wh-logo em b { color:#fffbea; -webkit-text-stroke:.1em var(--ink); text-shadow:.04em .07em 0 var(--ink); animation-duration:1.9s; }
.wh-logo .zap { position:absolute; z-index:2; left:-6%; top:-14%; width:112%; height:128%; overflow:visible; pointer-events:none; filter:drop-shadow(0 0 6px #8cff3a); }
.wh-logo .zap path { fill:none; stroke-linecap:round; stroke-linejoin:round; animation:wh-zap 1.7s steps(1) infinite; }
.wh-logo .zap .o { stroke:var(--ink); stroke-width:13; } .wh-logo .zap .c { stroke:#eaffc8; stroke-width:6; }
.wh-tag { margin:18px 0 0; font-size:18px; font-weight:800; color:#fff; text-shadow:2px 2px 0 var(--ink); }
.wh-tag small { display:block; margin-top:4px; font-size:13px; font-weight:700; color:#f3e9ff; text-shadow:1.5px 1.5px 0 var(--ink); }
.wh-go { display:flex; gap:16px; margin-top:20px; }
.wh-go .wh-btn { flex-direction:column; gap:6px; min-width:212px; padding:14px 26px 12px; font-size:25px; }
.wh-go .wh-btn span { display:flex; align-items:center; gap:10px; } .wh-go .wh-btn .wh-ic { font-size:22px; --ic-ink:#0000; }
.wh-go .wh-btn small { font-family:${BODY}; font-size:12px; font-weight:800; letter-spacing:.01em; opacity:.8; }
.wh-go .wh-btn.alt { transform:rotate(1deg); } .wh-go .wh-btn.alt:hover { transform:translateY(-2px) rotate(2deg); }
/* The language picker: two smaller chunky buttons above Start; the one in use is lit, the other waits in ink. */
.wh-lang { display:flex; gap:12px; margin-top:16px; } .wh-lang .wh-btn { min-width:128px; padding:8px 18px 6px; font-size:17px; }
.wh-lang .wh-btn[aria-pressed="false"] { background:#2a2550; color:#f3e9ff; }
/* A short window has no row to spare: the picker moves up into the top right corner of the title. */
@media (max-height:700px) { .wh-lang { position:fixed; top:12px; right:12px; margin:0; gap:8px; } .wh-lang .wh-btn { min-width:0; padding:6px 12px 4px; font-size:14px; } }
.wh-title .wh-pl { margin-top:18px; width:min(680px,100%); text-align:left; }
.wh-keysline { margin:14px 0 0; padding:7px 16px 6px; border-radius:14px; background:#191340e6; border:3px solid var(--ink); box-shadow:3px 4px 0 var(--ink); max-width:100%; font-size:11.5px; font-weight:700; line-height:2.25; color:#ece8ff; }

.wh-pl { padding:11px 13px 12px; container-type:inline-size; }
.wh-h { display:flex; align-items:center; gap:7px; margin:0 0 10px; font:400 14px/1 ${DISPLAY}; letter-spacing:.08em; text-transform:uppercase; color:var(--gold); text-shadow:1.5px 1.5px 0 var(--ink); }
.wh-h .wh-ic { font-size:17px; color:var(--brand); --glow:var(--text); }
.wh-pl .two { display:grid; grid-template-columns:1fr 1fr; gap:8px; }
.wh-pl .pc { position:relative; display:flex; align-items:center; gap:11px; min-width:0; padding:9px 10px 9px 15px; border-radius:12px; background:#ffffff12; border:2.5px solid var(--ink); box-shadow:2px 3px 0 var(--ink); overflow:hidden; }
.wh-pl .pc::before { content:''; position:absolute; inset:0 auto 0 0; width:6px; background:var(--acc); box-shadow:2px 0 0 var(--ink); }
.wh-pl .pc .wh-face { width:40px; height:40px; font-size:31px; } .wh-pl .pc .wh-face .wh-ic { margin-top:5px; }
.wh-pl .pc div { min-width:0; }
.wh-pl .pc small { display:block; font:400 12px/1.1 ${DISPLAY}; letter-spacing:.06em; text-transform:uppercase; color:var(--acc); text-shadow:1px 1px 0 var(--ink); }
.wh-pl .pc b { display:flex; align-items:center; gap:6px; margin-top:2px; font-size:13.5px; font-weight:800; line-height:1.25; }
.wh-pl .pc b .wh-ic { font-size:17px; color:var(--dim); --glow:var(--dim); }
.wh-pl .pc span { display:block; margin-top:1px; font-size:11.5px; line-height:1.3; color:var(--dim); }
.wh-pl .pc.idle { background:#ffffff06; } .wh-pl .pc.idle .wh-face { filter:grayscale(.7) brightness(.8); } .wh-pl .pc.idle b { color:var(--dim); }
.wh-pl .found { display:flex; align-items:center; flex-wrap:wrap; gap:5px 8px; margin-top:9px; font-size:12px; color:var(--dim); }
.wh-pl .found > .wh-ic { font-size:16px; }
.wh-pl .found b { padding:2px 9px 3px; border-radius:999px; background:var(--brand); border:2px solid var(--ink); color:var(--ink); font-size:11.5px; font-weight:800; }
.wh-pl .found em { font-style:normal; color:var(--gold); font-weight:600; }
.wh-pl ul { margin:10px 0 0; padding:9px 0 0; border-top:2px dashed #ffffff26; list-style:none; display:grid; gap:5px; font-size:12px; line-height:1.4; color:var(--dim); }
.wh-pl li { position:relative; padding-left:16px; } .wh-pl li::before { content:''; position:absolute; left:1px; top:.42em; width:7px; height:7px; border-radius:2px; background:var(--brand); box-shadow:0 0 0 1.5px var(--ink); transform:rotate(45deg); }
.wh-pl li b { color:var(--text); font-weight:700; } .wh-pl .nw { white-space:nowrap; }
.wh-pl p { margin:9px 0 0; font-size:12px; line-height:1.45; color:var(--dim); } .wh-pl p b { color:var(--text); }

.wh-pause { padding:12px; background:radial-gradient(circle,#0000 0 1.6px,#0c0a2acc 2px) 0 0 / 9px 9px,#0c0a2a99; -webkit-backdrop-filter:blur(6px) saturate(.8); backdrop-filter:blur(6px) saturate(.8); }
.wh-sheet { width:min(1220px,100%); max-height:100%; overflow:auto; margin:auto; padding:16px 20px 18px; border-radius:20px; box-shadow:6px 8px 0 var(--ink),inset 0 2px 0 #ffffff29; animation:wh-rise .24s var(--ease); }
.wh-sheet > header { display:flex; align-items:center; gap:14px; padding-bottom:12px; border-bottom:3px dashed #ffffff26; }
.wh-sheet h2 { margin:0; padding-top:4px; font:400 40px/1 ${DISPLAY}; letter-spacing:.05em; text-transform:uppercase; color:var(--brand); -webkit-text-stroke:.07em var(--ink); paint-order:stroke fill; text-shadow:.03em .08em 0 var(--ink); transform:rotate(-1.5deg); }
.wh-sheet > header > i { width:40px; height:40px; display:grid; place-items:center; border-radius:12px; background:var(--brand); color:var(--ink); font-size:23px; --ic-ink:#0000; box-shadow:0 0 0 3px var(--ink),2px 3px 0 3px var(--ink); }
.wh-sheet > header p { flex:1; margin:0; color:var(--dim); font-size:12.5px; }
.wh-sheet .padnav { display:none; white-space:nowrap; color:var(--dim); font-size:12.5px; } .wh-ui.has-pad .wh-sheet .padnav { display:block; } .wh-sheet .padnav s { margin:0 4px; text-decoration:none; color:var(--mute); }
.wh-cols { display:grid; grid-template-columns:232px minmax(290px,.8fr) minmax(500px,1.42fr); gap:18px; margin-top:14px; align-items:start; }
.wh-set { display:flex; flex-direction:column; gap:7px; }
.wh-set .wh-btn { margin-bottom:5px; }
.wh-row { display:flex; align-items:center; gap:10px; min-height:42px; padding:0 12px; border-radius:12px; border:2.5px solid var(--ink); background:#ffffff12; box-shadow:2px 3px 0 var(--ink); color:var(--text); font-family:inherit; font-size:13.5px; font-weight:800; text-align:left; cursor:pointer; transition:background .15s,transform .12s var(--ease); }
.wh-row:hover { background:#ffffff24; transform:translateX(3px) rotate(-.5deg); }
.wh-row > .wh-ic { font-size:17px; color:var(--dim); --glow:var(--dim); }
.wh-row > span { flex:1; } .wh-row em { font-style:normal; color:var(--dim); text-transform:capitalize; } .wh-row.on em { color:var(--brand); }
.wh-row > b { color:var(--mute); font-size:16px; }
.wh-row .sw { width:36px; height:21px; border-radius:11px; background:#0b0d14; box-shadow:0 0 0 2px var(--ink); position:relative; transition:background .15s; }
.wh-row .sw::after { content:''; position:absolute; left:2px; top:2px; width:17px; height:17px; border-radius:50%; background:#fffbea; box-shadow:0 0 0 2px var(--ink); transition:transform .18s var(--spring); }
.wh-row.on .sw { background:var(--brand); } .wh-row.on .sw::after { transform:translateX(15px); }
.wh-row input { flex:1.5; min-width:0; accent-color:var(--brand); cursor:pointer; } .wh-row output { width:26px; text-align:right; color:var(--dim); font:700 11.5px/1 ${MONO}; }
.wh-row.danger { margin-top:6px; color:#ffd0d7; background:#ff4f6d33; } .wh-row.danger .wh-ic { color:#ffb3bb; }
.wh-mid2 .wh-pl { background:#ffffff0a; border-radius:14px; border:2.5px solid var(--ink); }
.wh-keys table { width:100%; border-collapse:collapse; font-size:12.5px; }
.wh-keys th { padding:0 8px 6px 0; text-align:left; font:400 11.5px/1 ${DISPLAY}; letter-spacing:.07em; text-transform:uppercase; color:var(--dim); white-space:nowrap; }
.wh-keys th .wh-ic { display:inline-block; margin-right:4px; font-size:14px; vertical-align:-3px; }
.wh-keys td { height:26px; padding:1px 10px 0 0; border-top:1.5px solid #ffffff17; white-space:nowrap; color:var(--text); }
.wh-keys td:first-child { color:var(--dim); }
.wh-keys td:last-child { padding-right:0; }
.wh-keys td em, .wh-pl p em { font-style:normal; font-size:11.5px; color:var(--dim); } .wh-keys td s { margin:0 5px; text-decoration:none; color:var(--mute); }
.wh-keys td kbd + kbd, .wh-pl p kbd + kbd { margin-left:3px; }
.wh-keys tr.hot td { background:linear-gradient(90deg,color-mix(in srgb,var(--brand) 22%,#0000),#0000); } .wh-keys tr.hot td:first-child { color:var(--brand); font-weight:800; padding-left:7px; box-shadow:inset 4px 0 0 var(--brand); }
.wh-keys .legend { margin:9px 0 0; font-size:11.5px; line-height:1.5; color:var(--mute); }
/* In the pause menu's narrow column the two players sit one above the other. */
@container (max-width:470px) { .wh-pl .two { grid-template-columns:1fr; } }
@media (max-height:640px) { .wh-quick { display:none; } }
/* A short window (900x600): the title drops its small print and tightens up so the key hints bar still fits on screen. */
@media (max-height:700px) { .wh-kick, .wh-tag small { display:none; } .wh-keysline { margin-top:8px; padding:4px 12px 3px; font-size:10.5px; line-height:1.95; } }
@media (max-width:1100px) { .wh-cols { grid-template-columns:244px 1fr; } .wh-keys { grid-column:1 / -1; } }
@media (max-width:700px) { .wh-cols { grid-template-columns:1fr; } .wh-pl .two { grid-template-columns:1fr; } .wh-go { flex-direction:column; } .wh-tips { display:none; } }
@keyframes wh-spin { to { transform:rotate(360deg); } }
@keyframes wh-twinkle { from { opacity:.45; } to { opacity:.9; } }
@keyframes wh-drift { from { transform:translate(-90px,0); } 50% { transform:translate(50vw,-5vh); } to { transform:translate(calc(100vw + 90px),2vh); } }
@keyframes wh-pulse { to { opacity:.4; } }
@keyframes wh-beat { to { transform:scale(1.25); } }
@keyframes wh-pop { from { opacity:0; transform:scale(.8); } }
@keyframes wh-rise { from { opacity:0; transform:translateY(12px); } }
@keyframes wh-tip { from { opacity:0; transform:translateX(10px); } }
@keyframes wh-note { 0%,60% { border-color:var(--acc); box-shadow:var(--drop),0 0 0 5px color-mix(in srgb,var(--acc) 55%,#0000); } }
@keyframes wh-wob { to { transform:rotate(calc(var(--r) * -1)) translateY(calc(var(--y) * -1)); } }
@keyframes wh-zap { 0%,100% { opacity:1; } 12% { opacity:0; } 20% { opacity:1; } 46% { opacity:0; } 71% { opacity:1; } 78% { opacity:0; } }
@media (prefers-reduced-motion:reduce) { .wh-ui *, .wh-ui *::before, .wh-ui *::after { animation:none !important; transition:none !important; } }
`;

function ensureStyle(): void {
  if (document.getElementById('wh-style')) return;
  const style = document.createElement('style');
  style.id = 'wh-style';
  style.textContent = css;
  document.head.append(style);
}

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;'));
/**
 * A colour from the game's data as CSS. The interface has no orange: warm oranges and ambers (a rocket's paint, a malt's
 * glow) come out as the palette's yellow, reddish ones as its pink.
 */
const hex = (n: number): string => {
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255, max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max > 150 && max - min > 90 && max === r && b < g) {
    const hue = (60 * (g - b)) / (max - min);
    if (hue >= 14 && hue < 30) return '#ff5fb8';
    if (hue >= 30 && hue < 50) return '#ffd23a';
  }
  return '#' + (n & 0xffffff).toString(16).padStart(6, '0');
};
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// --- Keys and buttons as pictures -----------------------------------------------------------------------------------

const KEY_WORD = /^([A-Z0-9]|[.,;'/\\[\]=-]|F\d{1,2}|Space|Shift|Tab|Esc|Enter|Backspace|Ctrl|Alt|Arrows|[←→↑↓])$/;
/** Mouse words in the control tables (kept as these tokens in every language) to their picture; the tooltip comes from the text table. */
const MOUSE: Record<string, string> = { Mouse: 'mouse', Click: 'mouse:left', 'Right-click': 'mouse:right', Scroll: 'mouse:wheel' };
const MOUSE_TIP: Record<string, Key> = { Mouse: 'keys.tip.mouse', Click: 'keys.tip.click', 'Right-click': 'keys.tip.right_click', Scroll: 'keys.tip.scroll' };
/** Gamepad buttons by the names the game uses for them (Xbox letters, or L1 to R3), to the glyph and an optional caption. */
const PAD_GLYPH: Record<string, [string, string?]> = {
  A: ['south'], B: ['east'], X: ['west'], Y: ['north'], LB: ['l1'], RB: ['r1'], LT: ['l2'], RT: ['r2'], L1: ['l1'], R1: ['r1'], L2: ['l2'], R2: ['r2'], L3: ['l3'], R3: ['r3'],
  'Left stick': ['ls'], 'Right stick': ['rs'], 'D-pad': ['dpad'], 'D-pad ↑': ['dpad-up'], 'D-pad ↓': ['dpad-down'], 'D-pad ← →': ['dpad-lr'], 'D-pad ↑ ↓': ['dpad-ud'],
  Back: ['back', 'keys.tip.back'], Start: ['start', 'keys.tip.start'],
};
const glyph = (id: string, title = ''): string => `<i class="wh-glyph${/:[lr][12]$/.test(id) ? ' wide' : ''}"${title ? ` title="${esc(title)}"` : ''}>${icon(id)}</i>`;
/** A full stop on a key cap is a speck: these get a bigger glyph and their name as a tooltip. */
const PUNCT: Record<string, Key> = { '.': 'keys.tip.full_stop', ',': 'keys.tip.comma', ';': 'keys.tip.semicolon', "'": 'keys.tip.apostrophe' };
/** One key, mouse button ("Click") or gamepad glyph ("pad:l1") as a cap. */
const cap = (k: string): string => (k.startsWith('pad:') ? glyph(k) : MOUSE[k] ? `<i class="wh-mouse" title="${esc(t(MOUSE_TIP[k]!))}">${icon(MOUSE[k])}</i>` : `<kbd${/^[.,;']$/.test(k) ? ` class="p" title="${esc(t(PUNCT[k]!))}"` : ''}>${esc(k)}</kbd>`);
/** A keyboard cell: "Hold X", "Click / F", "I J K L". Keys become caps, mouse actions pictures, the rest stays words. */
const keyCaps = (s: string): string => s.split(' / ').map((alt) => alt.split(' ').map((w) => (MOUSE[w] || KEY_WORD.test(w) || w === t('keys.arrows') ? cap(w) : `<em>${esc(w)}</em>`)).join(' ')).join('<s>/</s>');
/** The d-pad however it is worded: "D-pad up", "D-pad ← →", "D-pad left / right". */
function dpadGlyph(name: string): string | null {
  const m = /^d-?pad\s*(.*)$/i.exec(name.trim());
  if (!m) return null;
  const w = m[1]!.toLowerCase(), up = /up|↑/.test(w), down = /down|↓/.test(w), left = /left|←/.test(w), right = /right|→/.test(w);
  return left && right ? 'dpad-lr' : up && down ? 'dpad-ud' : up ? 'dpad-up' : down ? 'dpad-down' : left ? 'dpad-left' : right ? 'dpad-right' : 'dpad';
}
/** A gamepad cell: "Hold LB", "LT / L3", "D-pad up". */
function padCaps(s: string): string {
  const one = (alt: string): string => {
    // "Hold LB" (keys.hold, keys.tap): the words round {key} as they are in the language shown, the button as a glyph.
    let name = alt, before = '', after = '';
    for (const k of ['keys.hold', 'keys.tap'] as const) {
      const [b, a = ''] = t(k).split('{key}');
      if (b !== undefined && alt.startsWith(b) && alt.endsWith(a) && alt.length > b.length + a.length) { name = alt.slice(b.length, alt.length - a.length); before = b.trim(); after = a.trim(); break; }
    }
    const d = dpadGlyph(name), g = d ? [d] : PAD_GLYPH[name];
    return (before ? `<em>${esc(before)}</em> ` : '') + (g ? glyph(`pad:${g[0]}`, name) + (g[1] ? ` <em>${tk(g[1])}</em>` : '') : `<em>${esc(name)}</em>`) + (after ? ` <em>${esc(after)}</em>` : '');
  };
  // "Tap LB / D-pad down" is two ways to do it; "D-pad left / right" is one button.
  const parts: string[] = [];
  for (const alt of s.split(' / ')) {
    const last = parts.length - 1;
    if (last >= 0 && /d-?pad/i.test(parts[last]!) && /^(left|right|up|down)$/i.test(alt)) parts[last] += ` / ${alt}`; else parts.push(alt);
  }
  return parts.map(one).join('<s>/</s>');
}

/** Key caps shown on the item and weapon slots; pass other ones for a second player. A value like "pad:l1" shows a gamepad glyph. */
export interface KeyHints { use: string; item: string; weapon: string; dial: string; /** The key in "E: ride" prompts. */ ride?: string }
/** The key that turns two players on and off (game.ts reads Digit2 itself). */
const COOP_KEY = '2';
const KEYS: KeyHints = { use: KEYS_P1.use, item: KEYS_P1.item, weapon: KEYS_P1.weapon, dial: KEYS_P1.dest, ride: KEYS_P1.ride };
const PAD_KEYS: KeyHints = { use: 'pad:dpad-up', item: 'pad:dpad-left', weapon: 'pad:l1', dial: 'pad:r3', ride: 'pad:west' };
/** Prompts are written with player one's keys; these stand in for them on a gamepad and on player two's half of the keyboard. */
const PAD_FOR: Record<string, string> = { E: 'pad:west', Q: 'pad:dpad-up', R: 'pad:dpad-left', V: 'pad:dpad-right', X: 'pad:l1', Z: 'pad:r3', F: 'pad:r2', G: 'pad:r1', Tab: 'pad:north', Space: 'pad:south', C: 'pad:east', M: 'pad:back', P: 'pad:start', Esc: 'pad:start' };
const P2_FOR: Record<string, string> = { E: KEYS_P2.ride, Q: KEYS_P2.use, R: KEYS_P2.item, X: KEYS_P2.weapon, Z: KEYS_P2.dest, F: KEYS_P2.fire, G: KEYS_P2.altFire, Space: KEYS_P2.jump, C: KEYS_P2.down, V: KEYS_P2.view };

export interface SeatState {
  name: string; health: number; energy: number; mission: string; kit: string; prompt: string; effects: ActiveEffect[];
  /** CSS colour for this character's plate; defaults by name. */
  accent?: string;
  hints?: Partial<KeyHints>;
  /** The weapon in hand (a WeaponId). Without it the weapon is read from the second line of `kit`. */
  weaponId?: string;
  /** The selected item (an ItemId) and how many are left. Without them the first line of `kit` is read. */
  itemId?: string; itemCount?: number;
  /** Where the portal gun leads right now: a wheel id ("pair", "home", "world:Candy Wasteland", "place:Diner") or a plain name. Shown while the portal gun is out. */
  destination?: string;
  /** This player holds a gamepad: show its buttons instead of key caps. */
  pad?: boolean;
  /**
   * A compass strip along the top. `yaw` is the camera's yaw; each mark's `bearing` is atan2(dx, dz) from the player
   * to the place, the same measure as yaw (so a mark is dead ahead when bearing equals yaw). `dist` is in metres.
   */
  compass?: { yaw: number; marks: { name: string; bearing: number; dist: number }[] };
}

/** One entry on a radial wheel: a weapon (id is its WeaponId) or a portal destination ("pair", "home", "world:<name>", "place:<name>"). */
export interface WheelEntry { id: string; name: string; blurb: string; color: number; owned: boolean }
/** Which wheel is up: weapons, portal destinations, or the floors the bunker lift stops at. */
export type WheelKind = 'weapon' | 'portal' | 'lift';
/** A lift ride as one seat sees it: how far the doors are shut (0 open, 1 shut), the counter ("B3") and floor name on them, and which way the cabin is going (1 down, -1 up). */
export interface LiftView { doors: number; label: string; name: string; dir: number; moving: boolean; color: number }

/** An item or weapon by the name it has in the language being shown (names are read each time: they follow a switch). */
const ITEM_BY_NAME = { get: (name: string): ItemId | undefined => (Object.keys(ITEMS) as ItemId[]).find((id) => ITEMS[id].name === name) };
const WEAPON_BY_NAME = { get: (name: string): WeaponId | undefined => (Object.keys(WEAPONS) as WeaponId[]).find((id) => WEAPONS[id].name === name) };
const isWeapon = (id: string | undefined): id is WeaponId => !!id && Object.prototype.hasOwnProperty.call(WEAPONS, id);
const isItem = (id: string | undefined): id is ItemId => !!id && Object.prototype.hasOwnProperty.call(ITEMS, id);

/** What kind of place a portal destination is, with the colour its slot and wedge take. */
function destKind(id: string): { label: string; color: string } {
  const pic = iconName(id);
  if (pic === 'pair') return { label: t('hud.kind.free'), color: 'var(--acc)' };
  if (id === 'home' || /^home$/i.test(id)) return { label: t('hud.kind.home'), color: BRAND };
  if (id.startsWith('world:') || ['candy', 'mall', 'moon', 'cat', 'world'].includes(pic)) return { label: t('hud.kind.world'), color: '#b48cff' };
  return { label: t(pic === 'academy' ? 'hud.kind.out' : 'hud.kind.in'), color: '#ffd23a' };
}
const destName = (id: string): string => (id === 'pair' || /^free aim$/i.test(id) ? t('dest.pair.name') : id === 'home' ? t('dest.home.name') : placeName(id.replace(/^(world|place):/, '')));
/** What one shot does with this destination dialled in. */
function doorLine(e: WheelEntry, fire = t('keys.click'), alt = t('keys.right_click')): string {
  if (e.id === 'pair') return t('hud.door.pair', { fire, alt });
  if (e.id === 'home') return t('hud.door.home');
  // A place in town reads "the Diner" in English; a name that is already a proper name (the academy) goes without.
  return t(e.id.startsWith('place:') && !/academy|heights|^the /i.test(e.name) ? 'hud.door.place_the' : 'hud.door.place', { name: e.name });
}

/** The words of `key` before its first {placeholder}: what a notice made from it starts with, in the language shown. */
const lead = (k: Key): string => { const x = t(k), i = x.indexOf('{'); return (i < 0 ? x : x.slice(0, i)).trim(); };
/** The picture beside a notice, read from how the game words it in the language shown: "Found the Laser Pistol: …", "Stardust: 12". */
function toastIcon(text: string): string {
  // A weapon or an item named in it (the longest name first, so "Shrink Ray" is not taken for a shorter one).
  const named = [...(Object.keys(WEAPONS) as string[]).map((id) => [id, WEAPONS[id as WeaponId].name] as const), ...(Object.keys(ITEMS) as string[]).map((id) => [id, ITEMS[id as ItemId].name] as const)]
    .sort((a, b) => b[1].length - a[1].length).find(([, n]) => n && text.includes(n));
  if (named && !text.startsWith(lead('msg.job_done'))) return named[0];
  const dl = lead('dial.dest');
  if (dl && text.startsWith(dl) && !text.startsWith(t('dial.pair'))) { const dial = text.slice(dl.length).split('.')[0]!.trim(); return iconName(englishPlace(dial)) === 'unknown' ? 'pin' : iconName(englishPlace(dial)); }
  for (const [keys, pic] of TOAST_ICONS) if (keys.some((k) => { const l = lead(k); return !!l && text.startsWith(l); })) return pic;
  if (/^Bram\b/.test(text) || text === t('msg.now_playing', { name: 'Bram' })) return 'face:bram';
  if (/^Pip\b/.test(text) || text === t('msg.now_playing', { name: 'Pip' })) return 'face:pip';
  const head = text.split(':')[0]!;
  return iconName(englishPlace(head)) !== 'unknown' ? iconName(englishPlace(head)) : 'info';
}
/** Notices by the key they are made from, and the picture each gets. */
const TOAST_ICONS: [Key[], string][] = [
  [['msg.job_done'], 'check'], [['msg.not_found'], 'lock'], [['msg.stardust'], 'star'], [['portal.door_open', 'portal.one_end'], 'door'], [['msg.world_hint', 'msg.world_edge', 'msg.welcome_world'], 'world'],
  [['pad.join', 'pad.connected', 'pad.p2_has', 'pad.p1_too', 'pad.p1_unplugged', 'pad.p2_unplugged_keys', 'pad.p2_unplugged_other', 'pad.unsupported', 'pad.press_again'], 'pad'], [['coop.solo'], 'users'], [['dial.pair'], 'portal'],
];
/** Keys and buttons named in a notice ("Hold X for the wheel", "press Start on it") drawn as caps. A lone letter is a key unless this player holds a pad. */
function keysIn(text: string, pad: boolean): string {
  // The verbs that come before a key ("hold X", "press Start") are the language's own (hud.key_verbs).
  const verbs = new RegExp(`(?<![\\p{L}])(${t('hud.key_verbs')}) (LB|RB|LT|RT|L3|R3|Start|Back|Tab|Space|Enter|Esc|[A-Z0-9.])(?=[\\s,:]|\\.?$|\\. )`, 'giu');
  return esc(text).replace(verbs, (all, verb: string, k: string) => {
    if (k.length === 1 && k !== k.toUpperCase()) return all; // "press a button"
    const g = pad || k.length > 1 ? PAD_GLYPH[k] : undefined;
    return `${verb} ${g ? glyph(`pad:${g[0]}`, k) + (g[1] ? ` ${tk(g[1])}` : '') : cap(k)}`;
  });
}

// --- Crosshairs: one small shape per way of shooting ------------------------------------------------------------------
const DOT = '<circle class="d" r="1.7"/>';
const RETICLE: Record<string, string> = {
  none: DOT,
  portal: `<circle r="7.5"/>${DOT}`,
  wrench: `<path d="M-6.4 -5.6a8.5 8.5 0 0 0 0 11.2M6.4 -5.6a8.5 8.5 0 0 1 0 11.2"/>${DOT}`,
  laser: `<path d="M0 -12v6.5M0 12v-6.5M-12 0h6.5M12 0h-6.5"/>${DOT}`,
  arc: `<circle r="9" stroke-dasharray="3.2 3.87"/>${DOT}`,
  scatter: `<circle r="13"/><path d="M0 -17v-3M0 17v3M-17 0h-3M17 0h3"/>${DOT}`,
  lob: `<path d="M-12 0h6M12 0h-6M-4.5 8h9M-2.6 13.5h5.2"/>${DOT}`,
  ray: `<path d="M0 -9.5 9.5 0 0 9.5-9.5 0z"/>${DOT}`,
};
const RETICLE_FOR: Record<string, string> = { portal: 'portal', wrench: 'wrench', laser: 'laser', arc: 'arc', scatter: 'scatter', goo: 'lob', rocket: 'lob', freeze: 'ray', shrinkray: 'ray' };

// --- The radial wheel -----------------------------------------------------------------------------------------------
const R0 = 110, R1 = 238, LIFT = 9;
/** A wedge between two angles (radians, 0 up, clockwise) whose sides run parallel to its spokes, so the gaps keep one width. */
function wedge(a0: number, a1: number, r0: number, r1: number, gap: number): string {
  const pt = (r: number, a: number): string => `${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}`;
  const i0 = Math.asin(gap / 2 / r0), i1 = Math.asin(gap / 2 / r1), big = a1 - a0 > Math.PI ? 1 : 0;
  return `M${pt(r1, a0 + i1)}A${r1} ${r1} 0 ${big} 1 ${pt(r1, a1 - i1)}L${pt(r0, a1 - i0)}A${r0} ${r0} 0 ${big} 0 ${pt(r0, a0 + i0)}Z`;
}
/** A name on at most two lines that fit a wedge. */
function twoLines(name: string, max: number): string[] {
  if (name.length <= max || !name.includes(' ')) return [name];
  const words = name.split(' ');
  let best = 1, score = Infinity;
  for (let i = 1; i < words.length; i++) {
    const s = Math.max(words.slice(0, i).join(' ').length, words.slice(i).join(' ').length);
    if (s < score) { score = s; best = i; }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

/** One player's slice of the screen: health, kit, objective, compass, prompts, the wheels and the full-view trip overlay. */
export class SeatHud {
  readonly el = document.createElement('div');
  private readonly fx: HTMLElement;
  private readonly name: HTMLElement;
  private readonly face: HTMLElement;
  private readonly pn: HTMLElement;
  private readonly health: HTMLElement;
  private readonly ghost: HTMLElement;
  private readonly energy: HTMLElement;
  private readonly hpText: HTMLElement;
  private readonly enText: HTMLElement;
  private readonly job: HTMLElement;
  private readonly count: HTMLElement;
  private readonly mission: HTMLElement;
  private readonly progress: HTMLElement;
  private readonly kit: HTMLElement;
  private readonly effects: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly hurt: HTMLElement;
  private readonly flashEl: HTMLElement;
  private readonly sub: HTMLElement;
  private readonly cross: HTMLElement;
  private readonly pins: HTMLElement;
  private readonly wheelEl: HTMLElement;
  private readonly liftEl: HTMLElement;
  private readonly compass: HTMLElement;
  private readonly tape: HTMLElement;
  private readonly capn: HTMLElement;
  private toastTimer = 0;
  private subTimer = 0;
  private hurtTimer = 0;
  private lastTrip = '';
  /** What each part of the HUD last showed, so a frame that changes nothing touches nothing. */
  private seen: Record<string, string> = {};
  private keys: KeyHints = KEYS;
  private pad = false;
  private promptTimer = 0;
  /** This seat's size on screen in pixels, kept by a ResizeObserver so placing pins never asks the browser for layout. */
  private w = 1280; private h = 720;
  private swap: Record<string, string> | null = null;
  private readonly chips = new Map<string, HTMLElement>();
  private readonly tags = new Map<string, { el: HTMLElement; text: string; x: number; y: number; under: boolean }>();
  private marks: { el: HTMLElement; name: string }[] = [];
  private wheelKey = '';
  private wheelSel = -2;
  private wedges: SVGGElement[] = [];
  private ptrTurn = 0;

  constructor(parent: HTMLElement) {
    ensureStyle();
    this.el.className = 'wh-seat';
    this.el.innerHTML = `
      <div class="wh-fx"><i class="t-drops"></i><i class="t-leaf"></i><i class="t-brew"></i><i class="t-turbo"></i></div><div class="wh-hurt"></div><div class="wh-flash"></div>
      <div class="wh-cross"><svg viewBox="-32 -32 64 64" aria-hidden="true"><g class="r">${RETICLE.portal}</g><circle class="kr" r="11"/><path class="hm" d="M7.5 -7.5l6 -6M7.5 7.5l6 6M-7.5 7.5l-6 6M-7.5 -7.5l-6 -6"/></svg></div>
      <div class="wh-pins"></div>
      <div class="wh-compass" aria-hidden="true"><div class="strip"><div class="tape">${compassTape()}</div></div><i class="needle"></i><div class="capn"></div></div>
      <div class="wh-left">
        <div class="wh-box wh-plate"><i class="wh-face" aria-hidden="true"></i><div class="wh-who"><div class="wh-nrow"><div class="wh-name" data-testid="active-name"></div><i class="wh-pn"></i></div>
          <div class="wh-stat h" title="${esc(t('hud.health'))}">${icon('heart')}<div class="wh-bar"><i class="ghost"></i><i class="hp"></i></div><span class="hpn"></span></div>
          <div class="wh-stat e" title="${esc(t('hud.energy'))}">${icon('bolt')}<div class="wh-bar"><i class="en"></i></div><span class="enn"></span></div></div></div>
        <div class="wh-box wh-job"><div class="wh-jh">${icon('flag')}<div class="wh-lbl">${t('hud.objective')}</div><div class="wh-cnt" style="display:none"></div></div><div class="wh-mission" data-testid="mission"></div><div class="wh-prog" style="display:none"></div></div>
        <div class="wh-effects" data-testid="effects"></div>
      </div>
      <div class="wh-kit" data-testid="kit"></div>
      <div class="wh-sub" role="status"></div>
      <div class="wh-mid"><div class="wh-box wh-toast" role="status" aria-live="polite"></div></div>
      <div class="wh-foot"><div class="wh-box wh-prompt" style="display:none"></div></div>
      <div class="wh-wheel" aria-hidden="true"></div>
      <div class="wh-lift" aria-hidden="true"><i class="dl"></i><i class="dr"></i><div class="pl"></div></div>`;
    parent.append(this.el);
    const q = (s: string): HTMLElement => this.el.querySelector(s)!;
    this.fx = q('.wh-fx'); this.name = q('.wh-name'); this.face = q('.wh-face'); this.pn = q('.wh-pn'); this.health = q('.hp'); this.ghost = q('.ghost'); this.energy = q('.en'); this.hpText = q('.hpn'); this.enText = q('.enn');
    this.job = q('.wh-job'); this.count = q('.wh-cnt'); this.mission = q('.wh-mission'); this.progress = q('.wh-prog'); this.kit = q('.wh-kit'); this.effects = q('.wh-effects'); this.prompt = q('.wh-prompt'); this.toast = q('.wh-toast');
    this.hurt = q('.wh-hurt'); this.flashEl = q('.wh-flash'); this.sub = q('.wh-sub'); this.cross = q('.wh-cross'); this.pins = q('.wh-pins'); this.wheelEl = q('.wh-wheel'); this.liftEl = q('.wh-lift');
    this.compass = q('.wh-compass'); this.tape = q('.tape'); this.capn = q('.capn');
    // The seats are built behind the title screen, before a language is picked: their fixed words follow a switch.
    onLang(() => {
      this.tape.innerHTML = compassTape();
      q('.wh-lbl').textContent = t('hud.objective');
      q('.wh-stat.h').title = t('hud.health');
      q('.wh-stat.e').title = t('hud.energy');
    });
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => { this.w = this.el.clientWidth || this.w; this.h = this.el.clientHeight || this.h; }).observe(this.el);
  }

  /** Where this seat sits on the screen, as fractions of its width. A seat that starts past the left edge is player two's and mirrors its panels. */
  layout(left: number, width: number, visible: boolean): void {
    this.el.style.display = visible ? '' : 'none';
    this.el.style.left = `${left * 100}%`;
    this.el.style.width = `${width * 100}%`;
    this.el.classList.toggle('half', width < 0.99);
    this.el.classList.toggle('right', left > 0.01);
    this.pn.textContent = left > 0.01 ? 'P2' : 'P1';
  }

  /** True when `value` differs from what part `k` showed last time. */
  private changed(k: string, value: string): boolean {
    if (this.seen[k] === value) return false;
    this.seen[k] = value;
    return true;
  }

  /** A key from a prompt, as this player would press it. */
  private key(k: string): string {
    return cap(this.swap?.[k] ?? k);
  }

  /** "E: ride the saucer · Space up": the keys before a colon become caps. */
  private keyed(text: string): string {
    return esc(text).replace(/(^| · )([A-Za-z0-9]+): /g, (_m, pre: string, k: string) => `${pre}${this.key(k)} `).replace(/ · /g, ' <s>·</s> ');
  }

  update(s: SeatState): void {
    const hp = clamp(s.health, 0, 100), en = clamp(s.energy, 0, 100);
    const accent = s.accent ?? ACCENTS[s.name] ?? BRAND;
    if (this.changed('who', `${s.name}|${accent}`)) {
      this.name.textContent = s.name;
      this.face.innerHTML = FACES[s.name] ? icon(FACES[s.name]!) : `<span>${esc(s.name.charAt(0))}</span>`;
      this.el.style.setProperty('--acc', accent);
    }
    const pad = !!s.pad;
    if (this.changed('keys', `${pad}|${s.hints ? Object.values(s.hints).join() : ''}`)) {
      this.pad = pad;
      this.keys = { ...(pad ? PAD_KEYS : KEYS), ...s.hints };
      // Player two on the shared keyboard is recognised by their own "use" key.
      this.swap = pad ? PAD_FOR : s.hints?.use === KEYS_P2.use ? P2_FOR : s.hints?.ride ? { E: s.hints.ride } : null;
      this.seen = { who: this.seen.who!, keys: this.seen.keys! };
    }
    if (this.changed('hp', String(Math.ceil(hp)))) {
      this.health.style.width = this.ghost.style.width = `${hp}%`;
      this.hpText.textContent = String(Math.ceil(hp));
      this.el.classList.toggle('wh-low', hp < 30);
    }
    if (this.changed('en', String(Math.ceil(en)))) {
      this.energy.style.width = `${en}%`;
      this.enText.textContent = String(Math.ceil(en));
    }

    if (this.changed('job', s.mission)) {
      const step = /\s*\((\d+)\/(\d+)\)/.exec(s.mission);
      const first = this.mission.innerHTML === '';
      this.mission.innerHTML = step ? s.mission.replace(step[0], '') : s.mission;
      this.count.style.display = this.progress.style.display = step ? '' : 'none';
      if (step) {
        const done = Number(step[1]), all = Math.max(1, Number(step[2]));
        this.count.textContent = `${done} / ${all}`;
        this.progress.innerHTML = all <= 12
          ? Array.from({ length: all }, (_, i) => `<i${i < done ? ' class="on"' : ''}></i>`).join('')
          : `<i class="on" style="flex:${Math.min(done, all)}"></i><i style="flex:${Math.max(0, all - done)}"></i>`;
      }
      // A new objective, not a tick of its counter, gets the nudge.
      if (!first && this.changed('jobText', this.mission.textContent ?? '') && !calm) { this.job.classList.remove('new'); void this.job.offsetWidth; this.job.classList.add('new'); }
      else this.seen.jobText = this.mission.textContent ?? '';
    }

    const wid = isWeapon(s.weaponId) ? s.weaponId : undefined;
    if (this.changed('kit', `${s.kit}|${s.weaponId}|${s.itemId}|${s.itemCount}|${s.destination}`)) this.kit.innerHTML = this.kitHtml(s);
    const held = wid ?? WEAPON_BY_NAME.get(this.seen.weaponName ?? '');
    const shape = (held && RETICLE_FOR[held]) || (s.weaponId || this.seen.weaponName ? 'none' : 'portal');
    if (this.changed('reticle', shape)) this.cross.querySelector('.r')!.innerHTML = RETICLE[shape]!;
    const dry = !!held && WEAPONS[held].cost > en;
    if (this.changed('dry', String(dry))) this.el.classList.toggle('dry', dry);

    if (this.changed('prompt', s.prompt)) {
      this.prompt.style.display = s.prompt ? '' : 'none';
      this.prompt.innerHTML = this.keyed(s.prompt);
      // How to steer a ride is worth a few seconds, not the whole flight: the same keys are in the pause menu.
      this.prompt.classList.remove('seen');
      clearTimeout(this.promptTimer);
      if (/get off/.test(s.prompt)) this.promptTimer = window.setTimeout(() => this.prompt.classList.add('seen'), 5000);
    }
    if (this.changed('fx', s.effects.map((e) => `${e.id}${Math.ceil(e.left)}`).join())) this.chipsUpdate(s.effects);
    this.compassUpdate(s.compass);
  }

  private chipsUpdate(effects: ActiveEffect[]): void {
    for (const [id, el] of this.chips) if (!effects.some((e) => e.id === id)) { el.remove(); this.chips.delete(id); }
    for (const e of effects) {
      const spec = ITEMS[e.id];
      let el = this.chips.get(e.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'wh-chip';
        el.dataset.effect = e.id;
        el.style.setProperty('--c', hex(spec.color));
        el.innerHTML = `${icon(e.id)}${esc(spec.name)} <span></span>`;
        this.effects.append(el);
        this.chips.set(e.id, el);
      }
      el.lastElementChild!.textContent = `${Math.ceil(e.left)}s`;
      el.style.setProperty('--p', `${clamp((e.left / spec.seconds) * 100, 0, 100).toFixed(0)}%`);
    }
  }

  /** Destination, weapon and item slots, from the ids when given and else from the kit text ("Item ×3<br>Weapon<br><small>dial: Place</small>"). */
  private kitHtml(s: SeatState): string {
    const k = this.keys;
    const lines = s.kit.split(/<br\s*\/?>/i).map((l) => l.replace(/<[^>]+>/g, '').trim());
    const im = /^(.*?)\s*×\s*(\d+)$/.exec(lines[0] ?? '');
    const itemId = isItem(s.itemId) ? s.itemId : im ? ITEM_BY_NAME.get(im[1]!) : undefined;
    const itemName = itemId ? ITEMS[itemId].name : im?.[1];
    const count = s.itemCount ?? (im ? Number(im[2]) : 0);
    const wid = isWeapon(s.weaponId) ? s.weaponId : WEAPON_BY_NAME.get(lines[1] ?? '');
    const weaponName = wid ? WEAPONS[wid].name : lines[1];
    this.seen.weaponName = weaponName ?? '';
    if (!weaponName || !itemName) return `<div class="wh-box raw">${s.kit}</div>`;
    const dest = wid === 'portal' || !wid ? s.destination ?? (lines[2]?.startsWith(lead('hud.dial')) ? lines[2].slice(lead('hud.dial').length).trim() : undefined) : undefined;
    const spec = wid ? WEAPONS[wid] : undefined;
    const two = (a: string, b: string): string => `<span class="two">${cap(a)}${cap(b)}</span>`;
    let out = '';
    if (dest) {
      const kind = destKind(dest);
      out += `<div class="wh-box wh-slot dest" style="--c:${kind.color}"><span class="ico">${icon(dest)}</span><span class="t"><small>${t('hud.kit.portal')}</small><b>${esc(destName(dest))}</b><span class="meta">${kind.label}</span></span><span class="k">${cap(k.dial)}<em>${t('hud.kit.hold')}</em></span></div>`;
    }
    out += `<div class="wh-box wh-slot weapon"${spec ? ` style="--c:${hex(spec.color)}"` : ''}><span class="ico">${icon(wid ?? 'target')}</span><span class="t"><small>${t('hud.kit.weapon')}</small><b>${esc(weaponName)}</b>${spec ? `<span class="meta cost">${icon('bolt')}${spec.cost > 0 ? t('hud.kit.cost', { n: spec.cost }) : t('hud.kit.free')}</span>` : ''}</span><span class="k">${cap(k.weapon)}<em>${t('hud.kit.hold')}</em></span></div>`;
    out += `<div class="wh-box wh-slot item${count ? '' : ' none'}"${itemId ? ` style="--c:${hex(ITEMS[itemId].color)}"` : ''}><span class="ico">${icon(itemId ?? 'unknown')}</span><span class="t"><small>${t('hud.kit.item')}</small><b>${esc(itemName)}</b></span><span class="n">×${count}</span><span class="k">${two(k.use, k.item)}</span></div>`;
    return out;
  }

  private compassUpdate(c: SeatState['compass']): void {
    if (this.changed('compassOn', c ? '1' : '')) this.el.classList.toggle('has-compass', !!c);
    if (!c) return;
    // Heading in compass degrees: north is the camera looking along -z, and turning right counts up.
    const heading = ((((180 - (c.yaw * 180) / Math.PI) % 360) + 360) % 360);
    if (this.changed('heading', heading.toFixed(1))) this.tape.style.transform = `translateX(${(((120 / 1440) - (heading + 180) / 720) * 100).toFixed(3)}%)`;
    // A door's name may carry how far its other end is ("Door: Lake pier · 35 m"): the strip shows the walk to the door itself.
    const names = c.marks.map((m) => m.name.replace(/ · [\d.]+ k?m$/, ''));
    if (this.changed('markNames', names.join('|'))) {
      for (const m of this.marks) m.el.remove();
      this.marks = names.map((name) => {
        const el = document.createElement('i');
        el.className = 'mk';
        el.innerHTML = icon(`place:${name}`);
        this.compass.append(el);
        return { el, name };
      });
    }
    let near = -1, nearOff = 9;
    const offs = c.marks.map((m, i) => {
      // Positive is to the right of where the camera looks, in degrees.
      const off = ((((c.yaw - m.bearing) * 180) / Math.PI + 540) % 360 + 360) % 360 - 180;
      if (Math.abs(off) < nearOff) { nearOff = Math.abs(off); near = i; }
      return off;
    });
    c.marks.forEach((_m, i) => {
      const el = this.marks[i]!.el, off = offs[i]!, x = clamp(50 + (off / 120) * 100, 4, 96);
      const state = `${x.toFixed(1)}|${Math.abs(off) > 55 ? 'off' : i === near ? 'near' : ''}`;
      if (el.dataset.s === state) return;
      el.dataset.s = state;
      el.style.left = `${x.toFixed(1)}%`;
      el.className = `mk ${state.slice(state.indexOf('|') + 1)}`;
    });
    const m = c.marks[near];
    const text = m ? `${names[near]}|${m.dist < 1000 ? `${Math.round(m.dist / 5) * 5} m` : `${(m.dist / 1000).toFixed(1)} km`}` : '';
    if (this.changed('capn', text)) {
      this.capn.classList.toggle('on', !!m);
      if (m) this.capn.innerHTML = `${esc(names[near]!)}<span>${text.slice(text.indexOf('|') + 1)}</span>`;
    }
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

  /** A line of dialogue under the action. */
  subtitle(who: string, text: string, seconds: number): void {
    this.sub.style.setProperty('--who', ACCENTS[who] ?? 'var(--acc)');
    this.sub.innerHTML = `<b>${esc(who)}</b>${esc(text)}`;
    this.sub.classList.add('on');
    clearTimeout(this.subTimer);
    this.subTimer = window.setTimeout(() => this.sub.classList.remove('on'), seconds * 1000);
  }

  /** A burst of colour over this view, for going through a portal. */
  flash(color: number): void {
    const el = this.flashEl;
    el.style.background = `radial-gradient(circle,#fff 0 10%,${hex(color)} 42%,#0000 78%)`;
    if (typeof el.animate !== 'function') return;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate(calm ? [{ opacity: 0.7 }, { opacity: 0 }] : [{ opacity: 0.95, transform: 'scale(.55)' }, { opacity: 0, transform: 'scale(1.9)' }], { duration: 520, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }

  /** A tick on the crosshair when a shot lands; a kill gets a bigger red one and a ring that pops. */
  hit(kill: boolean): void {
    const hm = this.cross.querySelector<SVGElement>('.hm')!, ring = this.cross.querySelector<SVGElement>('.kr')!;
    hm.classList.toggle('kill', kill);
    if (typeof hm.animate !== 'function') return;
    hm.getAnimations().forEach((a) => a.cancel());
    hm.animate(calm
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [{ opacity: 1, transform: `scale(${kill ? 1.7 : 1.35})` }, { opacity: 1, transform: 'scale(1)', offset: 0.4 }, { opacity: 0, transform: 'scale(.92)' }], { duration: kill ? 460 : 230, easing: 'ease-out' });
    if (!kill || calm) return;
    ring.getAnimations().forEach((a) => a.cancel());
    ring.animate([{ opacity: 0.95, transform: 'scale(.5)' }, { opacity: 0, transform: 'scale(2.5)' }], { duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }

  /**
   * A floating tag pinned at (x, y), each 0..1 across this seat's view: a portal's destination, "E ride broom".
   * A leading key ("E ride", "E: ride") is drawn as a cap. Pass null to take the tag away. Cheap to call every frame.
   */
  label(id: string, text: string | null, x = 0.5, y = 0.5): void {
    let tag = this.tags.get(id);
    if (text === null) { if (tag) { tag.el.remove(); this.tags.delete(id); } return; }
    if (!tag) {
      tag = { el: document.createElement('div'), text: '', x: -1, y: -1, under: false };
      this.pins.append(tag.el);
      this.tags.set(id, tag);
    }
    if (tag.text !== text) {
      tag.text = text;
      const m = /^([B-HJ-Z0-9]|Space|Tab|Click)(?:: | (?=\p{Ll}))(.+)$/u.exec(text);
      // "Back to Main Street", "Home · 35 m", "Not linked yet: fire again": the picture goes by the place named, if one is.
      const head = text.split(/[:·]/)[0]!.trim(), back = lead('portal.back_to'), place = back && head.startsWith(back) ? head.slice(back.length).trim() : head;
      const pic = m ? '' : place === t('dest.home.name') ? 'home' : iconName(englishPlace(place));
      tag.el.className = `wh-pin${m || pic !== 'unknown' ? '' : ' bare'}`;
      tag.el.innerHTML = m ? `${this.key(m[1]!)}${esc(m[2]!)}` : `${pic !== 'unknown' ? icon(pic) : ''}${esc(text)}`;
    }
    const px = clamp(x, 0.06, 0.94);
    let py = clamp(y, 0.1, 0.94);
    // Two doors in a line would stack their signs: this one steps up clear of any placed before it.
    const wide = 170 / this.w, tall = 32 / this.h;
    for (let pass = 0; pass < 4; pass++) {
      let hit = false;
      for (const o of this.tags.values()) { if (o === tag) break; if (!o.under && Math.abs(o.x - px) < wide && Math.abs(o.y - py) < tall) { py = o.y - tall; hit = true; } }
      if (!hit) break;
    }
    py = Math.max(0.06, py);
    // A sign that would lie on the name plate, the objective or the kit is left out: those panels are not see-through.
    const right = this.el.classList.contains('right'), fromLeft = px * this.w, fromRight = (1 - px) * this.w;
    const under = ((right ? fromRight : fromLeft) < 350 && py * this.h < 250) || ((right ? fromLeft : fromRight) < 362 && (1 - py) * this.h < 190);
    if (under !== tag.under) { tag.under = under; tag.el.classList.toggle('under', under); }
    if (Math.abs(px - tag.x) < 0.0008 && Math.abs(py - tag.y) < 0.0008) return;
    tag.x = px; tag.y = py;
    tag.el.style.left = `${(px * 100).toFixed(2)}%`;
    tag.el.style.top = `${(py * 100).toFixed(2)}%`;
  }

  /**
   * Shows a radial wheel with `selected` lit, or hides it when `entries` is null. Entry 0 is at the top and they run
   * clockwise. "weapon" draws each weapon's own icon and its numbers; "portal" draws destinations and says what one shot will do;
   * "lift" is the bunker lift's floor picker (an entry's id is the name of its icon), which stays open until a floor is confirmed.
   */
  wheel(entries: WheelEntry[] | null, selected = -1, kind: WheelKind = 'weapon'): void {
    if (!entries) {
      if (this.wheelKey) { this.wheelKey = ''; this.wheelEl.classList.remove('on'); }
      return;
    }
    let key = `${kind}|${this.seen.keys}`;
    for (const e of entries) key += `|${e.id ?? e.name}${e.owned ? 1 : 0}${e.name}`;
    if (key !== this.wheelKey) {
      this.wheelKey = key;
      this.wheelSel = -2;
      this.buildWheel(entries, kind);
    }
    if (selected !== this.wheelSel) {
      this.wedges[this.wheelSel]?.classList.remove('sel');
      this.wheelSel = selected;
      this.wedges[selected]?.classList.add('sel');
      this.hub(entries, selected, kind);
    }
    this.wheelEl.classList.add('on');
  }

  private buildWheel(entries: WheelEntry[], kind: WheelKind): void {
    const n = entries.length, step = (Math.PI * 2) / Math.max(1, n);
    // Past sixteen wedges a name no longer fits one: the icons grow into the room and the plate in the middle does the naming.
    const labels = n <= 16, size = n <= 10 ? 56 : labels ? 42 : n <= 22 ? 44 : 32, text = n <= 10 ? 12.5 : n <= 12 ? 10.8 : 10.2;
    const rc = (R0 + R1) / 2 + (labels ? 2 : 0);
    const wedges = entries.map((e, i) => {
      const id = e.id ?? WEAPON_BY_NAME.get(e.name) ?? e.name;
      const a = i * step, sx = Math.sin(a), sy = -Math.cos(a), cx = sx * rc, cy = sy * rc;
      const lines = labels ? twoLines(e.owned ? e.name : kind === 'weapon' ? t('msg.not_found') : e.name, n <= 10 ? 11 : 9) : [];
      // Icon over name, the pair centred on the wedge's middle.
      const block = size + (lines.length ? 5 + lines.length * text * 1.12 : 0), top = cy - block / 2;
      const label = lines.map((l, j) => `<tspan x="${cx.toFixed(1)}" y="${(top + size + 5 + text * 0.86 + j * text * 1.12).toFixed(1)}">${esc(l)}</tspan>`).join('');
      const lock = e.owned ? '' : `<g class="pl" transform="translate(${(cx + size * 0.36).toFixed(1)} ${(top + size * 0.74).toFixed(1)})"><circle r="${(size * 0.25).toFixed(1)}"/><g transform="scale(${(size / 56).toFixed(3)}) translate(-12 -12.6)">${iconPaths('lock')}</g></g>`;
      return `<g class="w${e.owned ? '' : ' lock'}" style="--c:${hex(e.color)};--lx:${(sx * LIFT).toFixed(1)}px;--ly:${(sy * LIFT).toFixed(1)}px">
        <path class="bg" d="${wedge(a - step / 2, a + step / 2, R0, R1, 7)}"/><path class="rim" d="${wedge(a - step / 2, a + step / 2, R1 - 9, R1 - 2, 11)}"/>
        <g transform="translate(${cx.toFixed(1)} ${(top + size / 2).toFixed(1)})"><g class="ic"><g transform="scale(${(size / 24).toFixed(3)}) translate(-12 -12)"${e.owned ? '' : ' opacity=".5"'}>${iconPaths(id)}</g></g></g>
        ${label ? `<text class="lb" font-size="${text}">${label}</text>` : ''}${lock}</g>`;
    }).join('');
    const k = this.keys, button = cap(kind === 'weapon' ? k.weapon : k.dial);
    if (kind === 'lift') {
      this.wheelEl.innerHTML = `<div class="veil"></div><div class="stage">
      <svg class="ring" viewBox="-262 -262 524 524">${wedges}<path class="ptr" d="M0 -${R0 - 2}L-9 -${R0 - 15}H9Z"/></svg><div class="hub"></div>
      <div class="ttl">${icon('lift')}${t('wheel.lift.title')}</div>
      <div class="hint"><span><b>${this.pad ? t('wheel.either_stick') : this.swap === P2_FOR ? 'I / K' : t('wheel.look_or_ws')}</b> ${t('wheel.to_choose')} · </span>${this.key('E')}<span>${t('wheel.lift.go')} · </span>${this.key('C')}<span>${t('wheel.lift.stay')}</span></div></div>`;
      this.wedges = Array.from(this.wheelEl.querySelectorAll<SVGGElement>('.w'));
      this.ptrTurn = 0;
      return;
    }
    this.wheelEl.innerHTML = `<div class="veil"></div><div class="stage">
      <svg class="ring" viewBox="-262 -262 524 524">${wedges}<path class="ptr" d="M0 -${R0 - 2}L-9 -${R0 - 15}H9Z"/></svg><div class="hub"></div>
      <div class="ttl">${icon(kind === 'weapon' ? 'wheel' : 'portal')}${t(kind === 'weapon' ? 'wheel.weapons' : 'wheel.dial.title')}</div>
      <div class="hint">${button}<span>${this.swap === P2_FOR ? `<b>U</b> / <b>O</b> ${t('wheel.step_round')}` : `<b>${this.pad ? t('wheel.right_stick') : t('wheel.look')}</b> ${t('wheel.to_choose')}`} · ${this.swap === P2_FOR ? t(kind === 'weapon' ? 'wheel.let_go_of_equip' : 'wheel.let_go_of_set', { key: kind === 'weapon' ? k.weapon : k.dial }) : t(kind === 'weapon' ? 'wheel.let_go_equip' : 'wheel.let_go_set')}</span></div></div>`;
    this.wedges = Array.from(this.wheelEl.querySelectorAll<SVGGElement>('.w'));
    this.ptrTurn = 0;
  }

  /** The plate in the middle of the wheel: what the lit wedge is and what it will do. */
  private hub(entries: WheelEntry[], selected: number, kind: WheelKind): void {
    const hub = this.wheelEl.querySelector<HTMLElement>('.hub')!, ptr = this.wheelEl.querySelector<SVGElement>('.ptr')!;
    const e = entries[selected];
    ptr.style.opacity = e ? '1' : '0';
    if (!e) {
      hub.style.removeProperty('--c');
      hub.innerHTML = `<span class="kk">${t(kind === 'weapon' ? 'wheel.weapons' : kind === 'lift' ? 'compass.lift' : 'wheel.dialler')}</span><b>${t(kind === 'weapon' ? 'wheel.pick_weapon' : kind === 'lift' ? 'wheel.pick_floor' : 'wheel.pick_dest')}</b><span class="bl">${t(this.swap === P2_FOR ? 'wheel.how_p2' : this.pad ? 'wheel.how_pad' : 'wheel.how_mouse')}</span>`;
      return;
    }
    // Turn the pointer the short way round.
    const want = (selected / entries.length) * 360;
    this.ptrTurn += ((want - this.ptrTurn) % 360 + 540) % 360 - 180;
    ptr.style.transform = `rotate(${this.ptrTurn.toFixed(1)}deg)`;
    const id = e.id ?? WEAPON_BY_NAME.get(e.name) ?? e.name;
    hub.style.setProperty('--c', e.owned ? hex(e.color) : '#9a9fb3');
    if (kind === 'lift') { hub.innerHTML = `<span class="kk">${selected === 0 ? t('wheel.lift.ground') : t('wheel.lift.down', { n: selected })}</span><i class="hi">${icon(id)}</i><b>${esc(e.name)}</b><span class="bl">${esc(e.blurb)}</span>`; return; }
    if (!e.owned) {
      hub.innerHTML = `<span class="kk">${t('wheel.locked')}</span><i class="hi">${icon('lock')}</i><b>${kind === 'weapon' ? t('msg.not_found') : esc(e.name)}</b><span class="bl">${kind === 'weapon' ? t('wheel.locked_weapon') : esc(e.blurb || t('wheel.locked_dest'))}</span>`;
    } else if (kind === 'portal') {
      hub.innerHTML = `<span class="kk">${destKind(id).label}</span><i class="hi">${icon(id)}</i><b>${esc(e.name)}</b><span class="bl">${esc(doorLine({ ...e, id }, ...(this.pad ? ['RT', 'RB'] : this.swap === P2_FOR ? [KEYS_P2.fire, KEYS_P2.altFire] : [])))}</span>`;
    } else {
      const w = isWeapon(id) ? WEAPONS[id] : undefined;
      const stats = w ? `<div class="st"><span title="${t('wheel.stat.energy')}">${icon('bolt')}${w.cost > 0 ? w.cost : t('wheel.stat.free')}</span>${w.damage > 0 ? `<span title="${t('wheel.stat.damage')}">${icon('burst')}${w.damage}${w.pellets ? `×${w.pellets}` : ''}</span>` : ''}<span title="${t('wheel.stat.range')}">${icon('range')}${w.range < 4 ? t('wheel.stat.melee') : `${w.range} m`}</span></div>` : '';
      hub.innerHTML = `<span class="kk">${t('wheel.weapon_n', { n: selected + 1, of: entries.length })}</span><i class="hi">${icon(id)}</i><b>${esc(e.name)}</b><span class="bl">${esc(e.blurb)}</span>${stats}`;
    }
  }

  /** The lift's doors over this view with the floor counter on them, while a ride is on; null when none is. */
  lift(v: LiftView | null): void {
    if (!v) { if (this.changed('lift', '')) this.liftEl.classList.remove('on'); return; }
    this.liftEl.classList.add('on');
    this.liftEl.style.setProperty('--k', v.doors.toFixed(3));
    if (!this.changed('lift', `${v.label}|${v.name}|${v.moving ? v.dir : 0}|${v.color}`)) return;
    this.liftEl.style.setProperty('--c', hex(v.color));
    this.liftEl.querySelector('.pl')!.innerHTML = `<span class="ar">${v.moving ? (v.dir > 0 ? '▼' : '▲') : ''}</span><b>${esc(v.label)}</b><small>${esc(v.name)}</small>`;
  }

  flashHurt(): void {
    this.hurt.style.opacity = '0.9';
    clearTimeout(this.hurtTimer);
    this.hurtTimer = window.setTimeout(() => (this.hurt.style.opacity = '0'), 160);
  }

  /** A short notice in the middle of the view. A line about a weapon, an item or a place gets its picture, and "Hold X" its key cap. */
  say(text: string, seconds = 2.8): void {
    if (this.changed('toast', text)) this.toast.innerHTML = `<i class="ti">${icon(toastIcon(text))}</i><span>${keysIn(text, this.pad)}</span>`;
    if (this.toast.classList.contains('on') && !calm) this.toast.animate?.([{ transform: 'scale(1.06)' }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    this.toast.classList.add('on');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('on'), seconds * 1000);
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
  /** Called when the browser takes the mouse back mid-game: Esc, or switching windows. */
  onPause?: () => void;
}

/** Who holds what, in words: "Keyboard and mouse", "DualSense controller", "Keyboard: I J K L". `p2` is empty while playing solo. */
export interface PlayersInfo { coop: boolean; p1: string; p2: string; /** Every connected controller. */ pads: string[] }

/** The short version, shown on the title screen and with the first tips. Text in <b> is drawn as a key. Read when drawn. */
export const help = (): string => t('help.line', {
  move: KEYS_P1.move, jump: KEYS_P1.jump, run: KEYS_P1.run, ride: KEYS_P1.ride, use: KEYS_P1.use, weapon: KEYS_P1.weapon, dest: KEYS_P1.dest,
  swap: KEYS_P1.swap, map: KEYS_P1.map, view: KEYS_P1.view, coop: COOP_KEY,
});

/** Action, player one's keys, gamepad, and player two's keys on a shared keyboard ('' where there is none): the pause menu's reference table. */
export const controls = (): [string, string, string, string?][] => {
  const hold = (key: string): string => t('keys.hold', { key }), tap = (key: string): string => t('keys.tap', { key });
  return [
    [t('ctl.move'), KEYS_P1.move, KEYS_PAD.move, KEYS_P2.move], [t('ctl.look'), `${KEYS_P1.look} / ${t('keys.arrows')}`, KEYS_PAD.look, t('keys.p2_look')],
    [t('ctl.jump'), KEYS_P1.jump, KEYS_PAD.jump, KEYS_P2.jump], [t('ctl.run'), KEYS_P1.run, KEYS_PAD.run, KEYS_P2.run],
    [t('ctl.fire'), KEYS_P1.fire, KEYS_PAD.fire, KEYS_P2.fire], [t('ctl.second_door'), KEYS_P1.altFire, KEYS_PAD.altFire, KEYS_P2.altFire],
    [t('ctl.ride'), KEYS_P1.ride, KEYS_PAD.ride, KEYS_P2.ride], [t('ctl.use'), KEYS_P1.use, KEYS_PAD.use, KEYS_P2.use], [t('ctl.next_item'), KEYS_P1.item, KEYS_PAD.item, KEYS_P2.item],
    [t('ctl.weapon_wheel'), hold(KEYS_P1.weapon), hold(KEYS_PAD.weapon), hold(KEYS_P2.weapon)], [t('ctl.next_weapon'), `${tap(KEYS_P1.weapon)} / Scroll`, `${tap(KEYS_PAD.weapon)} / D-pad ↓`, tap(KEYS_P2.weapon)],
    [t('ctl.dest_wheel'), hold(KEYS_P1.dest), hold(KEYS_PAD.dest), hold(KEYS_P2.dest)], [t('ctl.next_dest'), tap(KEYS_P1.dest), tap(KEYS_PAD.dest), tap(KEYS_P2.dest)],
    [t('ctl.fly'), `${KEYS_P1.jump} / ${KEYS_P1.down}`, `${KEYS_PAD.jump} / ${KEYS_PAD.down}`, `${KEYS_P2.jump} / ${KEYS_P2.down}`],
    [t('ctl.climb'), KEYS_P1.move, KEYS_PAD.move, KEYS_P2.move],
    [t('ctl.wall'), `${KEYS_P1.jump} / ${KEYS_P1.down}`, `${KEYS_PAD.jump} / ${KEYS_PAD.down}`, `${KEYS_P2.jump} / ${KEYS_P2.down}`],
    [t('ctl.swap'), KEYS_P1.swap, KEYS_PAD.swap, KEYS_P2.swap], [t('ctl.view'), KEYS_P1.view, KEYS_PAD.view, KEYS_P2.view], [t('ctl.map'), KEYS_P1.map, KEYS_PAD.map, KEYS_P2.map], [t('ctl.pause'), KEYS_P1.pause, KEYS_PAD.pause, KEYS_P2.pause], [t('ctl.coop'), COOP_KEY, t('ctl.in_menu'), COOP_KEY],
  ];
};
/** Rows of the table that are worth a highlight: the wheels and two players. */
const HOT_ROWS: readonly Key[] = ['ctl.weapon_wheel', 'ctl.dest_wheel', 'ctl.coop'];

/** The three things first-time players miss, shown in turn for the first minute. */
const tips = (): [string, string, string][] => [
  ['wheel', t('tip.wheel.title', { key: cap(KEYS_P1.weapon) }), t('tip.wheel.body')],
  ['world', t('tip.dest.title', { key: cap(KEYS_P1.dest) }), t('tip.dest.body')],
  ['users', t('tip.coop.title', { key: cap(COOP_KEY) }), t('tip.coop.body')],
];
const TIP_COUNT = 3;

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

/** Letters that each lean and bob on their own (a different phase each), as spans for the logo. */
function wobbly(word: string, from: number): string {
  return [...word].map((c, k) => { const i = from + k; return `<b style="--i:${i};--r:${(((i * 37) % 9) - 4) * 0.9}deg;--y:${(((i * 53) % 5) - 2) * 0.018}em">${c}</b>`; }).join('');
}
/** A jagged bolt from (x0, y0) to (x1, y1) in the logo's 1000 by 300 frame, the same every time. */
function bolt(x0: number, y0: number, x1: number, y1: number, kinks: number, amp: number, seed: number): string {
  let d = `M${x0} ${y0}`;
  for (let k = 1; k < kinks; k++) {
    const t = k / kinks, j = (((seed * 7 + k * 13) % 11) / 10 - 0.5) * 2 * amp * (k % 2 ? 1 : -1);
    d += `L${(x0 + (x1 - x0) * t - (y1 - y0) * j / 300).toFixed(1)} ${(y0 + (y1 - y0) * t + j).toFixed(1)}`;
  }
  return `${d}L${x1} ${y1}`;
}
/** WORMHOLE (its O a spinning rift) over a pink HEIGHTS banner, with lightning crackling round the letters. */
function logo(): string {
  const bolts = [bolt(30, 60, 120, 150, 5, 22, 1), bolt(880, 40, 980, 130, 5, 20, 2), bolt(960, 170, 900, 270, 4, 18, 3), bolt(40, 190, 130, 280, 4, 16, 4), bolt(420, 0, 520, 30, 4, 12, 5), bolt(640, 250, 740, 290, 4, 12, 6)];
  const zap = bolts.map((d, i) => `<path class="o" d="${d}" style="animation-delay:${(-i * 0.53).toFixed(2)}s"/><path class="c" d="${d}" style="animation-delay:${(-i * 0.53).toFixed(2)}s"/>`).join('');
  return `<svg class="zap" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">${zap}</svg>
    <span class="wl" aria-hidden="true">${wobbly('W', 0)}<i></i>${wobbly('RMHOLE', 2)}</span><em aria-hidden="true">${wobbly('HEIGHTS', 3)}</em>`;
}

const SAUCER = `<svg class="wh-saucer" viewBox="0 0 74 34" aria-hidden="true"><path d="M22 14a15 12 0 0 1 30 0z" fill="#bfe9ff" stroke="#0e1018" stroke-width="2"/><ellipse cx="37" cy="18" rx="34" ry="8" fill="#b7b9c6" stroke="#0e1018" stroke-width="2"/><ellipse cx="37" cy="23" rx="12" ry="3" fill="#8df0a8" stroke="#0e1018" stroke-width="1.5"/></svg>`;

/** The "who plays with what" card: both players' devices, the controllers found, and how joining works. */
function playersHtml(p: PlayersInfo, full: boolean): string {
  const keyboard = (text: string): boolean => text.startsWith(t('input.keyboard_mouse')) || text.startsWith(t('input.keyboard_p2'));
  const device = (text: string): string => `${icon(keyboard(text) ? 'keyboard' : 'pad')}${esc(text)}`;
  // What player two would get if they joined right now.
  const would = p.pads.length ? p.pads[Math.min(1, p.pads.length - 1)]! : t('players.would_keys');
  const one = `<div class="pc" style="--acc:${ACCENTS.Bram}"><i class="wh-face">${icon('face:bram')}</i><div><small>${t(p.coop ? 'players.p1_coop' : 'players.p1_solo')}</small><b>${device(p.p1)}</b><span>${p.coop ? t('players.mouse_p1') : t('players.swap', { key: KEYS_P1.swap })}</span></div></div>`;
  const two = p.coop
    ? `<div class="pc" style="--acc:${ACCENTS.Pip}"><i class="wh-face">${icon('face:pip')}</i><div><small>${t('players.p2_coop')}</small><b>${device(p.p2 || t('input.keyboard_p2'))}</b><span>${keyboard(p.p2 || t('input.keyboard_p2')) ? t('players.p2_keys') : t('players.p2_pad')}</span></div></div>`
    : `<div class="pc idle" style="--acc:${ACCENTS.Pip}"><i class="wh-face">${icon('face:pip')}</i><div><small>${t('players.p2_idle')}</small><b>${t('players.press_to_join', { key: cap(COOP_KEY) })}</b><span>${t('players.would', { device: esc(would) })}</span></div></div>`;
  const found = p.pads.length
    ? `${icon('pad')}<span>${t('players.found')}</span>${p.pads.map((n) => `<b>${esc(n)}</b>`).join('')}`
    : `${icon('pad')}<em>${t('players.none')}</em><span>${t('players.none_how')}</span>`;
  const how = full
    ? `<ul><li>${t('players.how_any')}</li>
        <li>${t('players.how_one')}</li>
        <li>${t('players.how_none', { move: `<span class="nw">${keyCaps(KEYS_P2.move)} ${t('players.move')}</span>`, turn: `<span class="nw">${keyCaps('U O')} ${t('players.turn')}</span>` })}</li>
        <li>${t('players.how_two')}</li></ul>`
    : `<p>${t('players.short', { keys: `<span class="nw">${keyCaps(KEYS_P2.move)}</span>` })}</p>`;
  return `<div class="wh-h">${icon('users')}${t('players.title')}</div><div class="two">${one}${two}</div><div class="found">${found}</div>${how}`;
}

/** How each language names itself on the title screen's buttons (not translated: a German player looks for "Deutsch"). */
const LANG_NAMES: Record<Lang, string> = { en: 'English', de: 'Deutsch' };

/** The compass strip's marks and winds, bearings -180 to 540 degrees, so any 120 degree window around a heading of 0..360 is on it. */
function compassTape(): string {
  let tape = '';
  const winds = t('hud.winds').split(' ');
  for (let b = -180; b <= 540; b += 15) {
    const at = `left:${(((b + 180) / 720) * 100).toFixed(3)}%`, at8 = (((b % 360) + 360) % 360) / 45, wind = winds[at8];
    tape += wind ? `<b class="${at8 % 2 === 0 ? 'c' : ''}${at8 === 0 ? ' n' : ''}" style="${at}">${wind}</b>` : `<i style="${at}"></i>`;
  }
  return tape;
}

/** Title screen, pause menu, first tips and the split-screen divider. */
export class Shell {
  readonly seats: HTMLElement;
  private readonly root: HTMLElement;
  private readonly pause: HTMLElement;
  private readonly split: HTMLElement;
  private readonly start: HTMLElement;
  private readonly tips: HTMLElement;
  private paused = false;
  private coop = false;
  /** The menu buttons a controller held down last frame, as bits, so one push is one step. */
  private padWas = 0;
  private padLoop = false;
  private tip = 0;
  private tipTimer = 0;
  /** Set once the game has told us who holds what; until then the card works it out from the browser's own list of pads. */
  private told: PlayersInfo | null = null;

  /** What the pause menu shows, kept so a redraw in another language shows the same. */
  private vol: number;
  private music = true;
  private outfit: string;
  private paint: string;

  constructor(parent: HTMLElement, private readonly onStart: (coop: boolean) => void, private readonly hooks: PauseHooks, volume: number, initial: { outfit?: string; paint?: string } = {}) {
    ensureStyle();
    this.root = parent;
    parent.classList.add('wh-ui');
    this.vol = Math.round(volume * 100);
    this.outfit = initial.outfit ?? 'default';
    this.paint = initial.paint ?? 'default';
    parent.innerHTML = `<div class="wh-box wh-tips" style="display:none"></div><div class="wh-seats"></div><div class="wh-split"></div>
      <div class="wh-pause" style="display:none" data-testid="pause"></div><div class="wh-start"></div>`;
    const q = (s: string): HTMLElement => parent.querySelector(s)!;
    this.seats = q('.wh-seats'); this.pause = q('.wh-pause'); this.split = q('.wh-split'); this.start = q('.wh-start'); this.tips = q('.wh-tips');
    // A click on the sky starts a solo game too; one on the cards or the language buttons is just someone reading them.
    this.start.addEventListener('click', (e) => { if (!(e.target as Element).closest('.wh-pl, .wh-keysline, .wh-lang')) this.go(false); });
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.started && !this.paused) hooks.onPause?.(); });
    // The browser only lists a pad once a button on it has been pressed: redraw the card the moment one shows up.
    window.addEventListener('gamepadconnected', () => this.players());
    window.addEventListener('gamepaddisconnected', () => this.players());
    document.documentElement.lang = getLang();
    this.draw();
    onLang(() => this.draw());
  }

  private go(coop: boolean): void { if (this.started) return; this.start.style.display = 'none'; this.onStart(coop); }

  /** Writes the title, the pause menu and the tips in the current language and wires their buttons. */
  private draw(): void {
    const hooks = this.hooks, vol = this.vol, onOff = (on: boolean): string => t(on ? 'pause.on' : 'pause.off'), look = (id: string): string => tk(`look.${id}`);
    const hot = (a: string): boolean => HOT_ROWS.some((k) => t(k) === a);
    this.tips.innerHTML = `<header>${icon('tip')}<span>${t('tips.title')}</span>${tips().map(() => '<i></i>').join('')}</header><div class="wh-tip"></div><div class="wh-quick">${help().split(' · ').slice(0, 6).join(' · ')}</div>`;
    this.pause.innerHTML = `<div class="wh-box wh-sheet" role="dialog" aria-modal="true" aria-label="${esc(t('pause.title'))}">
        <header><i>${icon('pause')}</i><h2>${t('pause.title')}</h2><p>${t('pause.wait', { keys: keyCaps('Esc / P') })}</p><span class="padnav">${glyph('pad:dpad-ud')} ${t('pause.pad_move')} <s>·</s> ${glyph('pad:south')} ${t('pause.pad_choose')} <s>·</s> ${glyph('pad:start')} ${t('pause.pad_close')}</span></header>
        <div class="wh-cols"><div class="wh-set">
          <button class="wh-btn" data-a="resume">${icon('play')}${t('pause.resume')}</button>
          <button class="wh-row${this.coop ? ' on' : ''}" data-a="coop" data-testid="coop" aria-pressed="${this.coop}">${icon('users')}<span>${t('pause.coop')}</span><em>${onOff(this.coop)}</em><i class="sw"></i></button>
          <label class="wh-row">${icon('volume')}<span>${t('pause.volume')}</span><input type="range" min="0" max="100" value="${vol}" data-a="volume" aria-label="${esc(t('pause.volume'))}"><output>${vol}</output></label>
          <button class="wh-row${this.music ? ' on' : ''}" data-a="music" aria-pressed="${this.music}">${icon('music')}<span>${t('pause.music')}</span><em>${onOff(this.music)}</em><i class="sw"></i></button>
          <button class="wh-row" data-a="outfit" title="${esc(t('pause.outfit_next'))}">${icon('user')}<span>${t('pause.outfit')}</span><em>${esc(look(this.outfit))}</em><b aria-hidden="true">›</b></button>
          <button class="wh-row" data-a="paint" title="${esc(t('pause.paint_next'))}">${icon('saucer')}<span>${t('pause.paint')}</span><em>${esc(look(this.paint))}</em><b aria-hidden="true">›</b></button>
          <button class="wh-row danger" data-a="reset">${icon('cross')}<span>${t('pause.reset')}</span></button>
        </div><div class="wh-mid2"><div class="wh-pl" data-testid="players"></div></div>
        <div class="wh-keys"><div class="wh-h">${icon('keyboard')}${t('pause.controls')}</div>
          <table><thead><tr><th>${t('pause.col.action')}</th><th>${icon('keyboard')}${t('pause.col.p1')}</th><th>${icon('pad')}${t('pause.col.pad')}</th><th>${icon('keyboard')}${t('pause.col.p2')}</th></tr></thead>
          <tbody>${controls().map(([a, k, p, k2]) => `<tr${hot(a) ? ' class="hot"' : ''}><td>${a}</td><td>${keyCaps(k)}</td><td>${padCaps(p)}</td><td>${k2 ? keyCaps(k2) : '<em>–</em>'}</td></tr>`).join('')}</tbody></table>
          <p class="legend">${t('pause.legend')}</p>
        </div></div></div>`;
    this.start.innerHTML = `
        <div class="wh-sky"><div class="wh-stars"></div><div class="wh-rift"></div>${SAUCER}${skyline()}</div>
        <div class="wh-title"><div class="wh-kick">${t('title.kicker')}</div>
          <h1 class="wh-logo" aria-label="Wormhole Heights">${logo()}</h1>
          <p class="wh-tag">${t('title.tagline')}<small>${t('title.small')}</small></p>
          <div class="wh-lang" role="group" aria-label="${esc(t('title.language'))}">${LANGS.map((l) => `<button class="wh-btn" type="button" data-testid="lang-${l}" data-lang="${l}" aria-pressed="${l === getLang()}" lang="${l}">${LANG_NAMES[l]}</button>`).join('')}</div>
          <div class="wh-go"><button class="wh-btn" type="button" data-testid="start"><span>${icon('play')}${t('title.start')}</span><small>${t('title.start_sub')}</small></button>
            <button class="wh-btn alt" type="button" data-testid="start-coop"><span>${icon('users')}${t('title.coop')}</span><small>${t('title.coop_sub')}</small></button></div>
          <div class="wh-box wh-pl" data-testid="players-title"></div>
          <p class="wh-keysline">${help()}</p></div>`;
    const q = (s: string): HTMLElement => this.root.querySelector(s)!;
    q('[data-testid="start"]').addEventListener('click', (e) => { e.stopPropagation(); this.go(false); });
    q('[data-testid="start-coop"]').addEventListener('click', (e) => { e.stopPropagation(); this.go(true); });
    this.start.querySelectorAll<HTMLElement>('[data-lang]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); if (b.dataset.lang === getLang()) return;
      // The title redraws at once; the page then reloads (about 1.5 s back to this screen) because the signs painted
      // round the world are built out of blocks when it loads, and only a fresh build letters them in the new language.
      setLang(b.dataset.lang as Lang);
      window.setTimeout(() => location.reload(), 60);
    }));
    const btn = (a: string): HTMLElement => this.pause.querySelector(`[data-a="${a}"]`)!;
    const val = (a: string, text: string): void => { btn(a).querySelector('em')!.textContent = text; };
    btn('resume').onclick = hooks.onResume;
    btn('coop').onclick = () => this.setSplit(hooks.onCoop());
    btn('music').onclick = () => { const on = (this.music = hooks.onMusic()); val('music', onOff(on)); btn('music').classList.toggle('on', on); btn('music').setAttribute('aria-pressed', String(on)); };
    btn('outfit').onclick = () => val('outfit', look((this.outfit = hooks.onOutfit())));
    btn('paint').onclick = () => val('paint', look((this.paint = hooks.onPaint())));
    // Wiping the save takes a second click, so a slip of the mouse costs nothing.
    let armed = 0;
    btn('reset').onclick = () => {
      if (armed) { hooks.onReset(); return; }
      const label = btn('reset').querySelector('span')!;
      label.textContent = t('pause.reset_confirm');
      armed = window.setTimeout(() => { armed = 0; label.textContent = t('pause.reset'); }, 3000);
    };
    const slider = btn('volume') as HTMLInputElement;
    slider.oninput = () => { slider.nextElementSibling!.textContent = slider.value; this.vol = Number(slider.value); hooks.onVolume(Number(slider.value) / 100); };
    delete this.root.dataset.players;
    this.players();
    this.showTip(this.tip, false);
  }

  get started(): boolean { return this.start.style.display === 'none'; }

  setPaused(on: boolean): void {
    this.paused = on;
    this.pause.style.display = on ? '' : 'none';
    if (!on) return;
    this.players();
    this.pause.querySelector<HTMLElement>('[data-a="resume"]')!.focus({ preventScroll: true });
    // Whatever is held while the menu opens (jump, say) must be let go before it counts as a press.
    this.padWas = ~0;
    if (!this.padLoop) { this.padLoop = true; this.padMenu(); }
  }

  /** While paused a controller walks the settings: up and down move, A presses, left and right turn the volume. Start closes the menu (game.ts). */
  private padMenu(): void {
    if (!this.paused) { this.padLoop = false; return; }
    requestAnimationFrame(() => this.padMenu());
    let now = 0;
    try {
      for (const g of navigator.getGamepads?.() ?? []) {
        if (!g?.connected || g.mapping !== 'standard') continue;
        const b = (i: number): boolean => !!g.buttons[i]?.pressed, x = g.axes[0] ?? 0, y = g.axes[1] ?? 0;
        now |= (b(12) || y < -0.6 ? 1 : 0) | (b(13) || y > 0.6 ? 2 : 0) | (b(14) || x < -0.6 ? 4 : 0) | (b(15) || x > 0.6 ? 8 : 0) | (b(0) ? 16 : 0);
      }
    } catch { return; /* blocked by the page's permissions */ }
    const hit = now & ~this.padWas;
    this.padWas = now;
    if (!hit) return;
    const items = Array.from(this.pause.querySelectorAll<HTMLElement>('.wh-set button, .wh-set input'));
    const at = items.indexOf(document.activeElement as HTMLElement), el = items[at];
    if (hit & 3) items[(Math.max(0, at) + (hit & 1 ? items.length - 1 : 1)) % items.length]!.focus({ preventScroll: false });
    else if (hit & 12 && el instanceof HTMLInputElement) { el.value = String(Number(el.value) + (hit & 4 ? -5 : 5)); el.dispatchEvent(new Event('input')); }
    else if (hit & 16) (el ?? items[0]!).click();
  }

  /** The tips are for the first minute of solo play; after that everything is in the pause menu. */
  setHelp(on: boolean): void {
    const want = on ? '' : 'none';
    if (this.tips.style.display === want) return;
    this.tips.style.display = want;
    this.root.classList.toggle('has-tips', on);
    clearInterval(this.tipTimer);
    if (on) this.tipTimer = window.setInterval(() => this.showTip((this.tip + 1) % TIP_COUNT, true), 8000);
  }

  private showTip(i: number, move: boolean): void {
    this.tip = i;
    const [pic, title, body] = tips()[i]!;
    const el = this.tips.querySelector<HTMLElement>('.wh-tip')!;
    el.innerHTML = `<i class="ti">${icon(pic)}</i><div><b>${title}</b><span>${body}</span></div>`;
    this.tips.querySelectorAll('header i').forEach((d, k) => d.classList.toggle('on', k === i));
    if (move && !calm) { el.classList.remove('swap'); void el.offsetWidth; el.classList.add('swap'); }
  }

  setSplit(on: boolean): void {
    this.coop = on;
    this.split.style.display = on ? 'block' : 'none';
    // The corner map moves to the seam and player two's panels mirror: see minimap.ts and .wh-seat.right.
    this.root.classList.toggle('wh-coop', on);
    const b = this.pause.querySelector<HTMLElement>('[data-a="coop"]')!;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.querySelector('em')!.textContent = t(on ? 'pause.on' : 'pause.off');
    this.players();
  }

  /** Who holds what, for the card in the pause menu and under the title buttons. Call it whenever co-op or the set of controllers changes. */
  setPlayers(info: PlayersInfo): void {
    this.told = { ...info, pads: [...info.pads] };
    this.players();
  }

  private players(): void {
    let info = this.told;
    if (!info) {
      let names: string[] = [];
      try { names = Array.from(navigator.getGamepads?.() ?? []).filter((g): g is Gamepad => !!g && g.connected && g.mapping === 'standard').map((g) => padName(g.id)); } catch { /* blocked by the page's permissions */ }
      const a = assignPads(names, this.coop);
      info = { coop: this.coop, p1: a.p1, p2: a.p2, pads: names };
    }
    const key = JSON.stringify(info);
    if (key === this.root.dataset.players) return;
    this.root.dataset.players = key;
    this.root.classList.toggle('has-pad', info.pads.length > 0);
    this.root.querySelector('[data-testid="players"]')!.innerHTML = playersHtml(info, true);
    this.root.querySelector('[data-testid="players-title"]')!.innerHTML = playersHtml(info, false);
  }
}
