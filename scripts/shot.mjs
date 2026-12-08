#!/usr/bin/env node
/**
 * Photographs one thing from the game in headless Chrome and saves a PNG.
 *
 *   node scripts/shot.mjs "<query>" /abs/out.png [width=1280 height=800] [flags]
 *   node scripts/shot.mjs --game "<query>" /abs/out.png [width height] [--eval "<js>"] [--wait 1500]
 *
 * Without --game it opens preview.html?<query> (src/preview.ts: one model, block set or effect, drawn with the
 * game's toon shading and ink lines). With --game it opens the real game (index.html?full&<query>), presses Start,
 * waits for window.__wh, runs --eval in the page, waits --wait ms and then shoots.
 * It starts its own Vite server on a free port and its own Chrome, so any number can run side by side.
 *
 * PREVIEW QUERIES (show=...)
 *   show=character  id=mick|forty|both  pose=idle|walk|run|jump|aim|swing  outfit=<name>  weapon=<WeaponId>  glow=<hex>
 *                   phase=<radians>  speed=<m/s>  aimpitch=<degrees up>  recoil=0..1  swing=0..1
 *                   body=1 draws the collision box the simulation uses for that hero
 *   show=npc        kind=human|alien|robot|slug|wizard  variant=<n>  color=<hex>  pose=idle|walk|talk|sit|panic|...
 *                   lineup=<n> (variants n side by side, each in another colour)  phase=<radians>  body=1
 *   show=vehicle    kind=car|board|glorp|saucer|broom  paint=<name>  speed=<m/s> (wheels, legs, loose bits)  beam=1
 *   show=traffic    kind=<n>  color=<hex>  speed=<m/s>
 *   show=weapon     id=<WeaponId>|all|a,b,c  glow=<hex>
 *   show=blocks     set=house|homes|shops|streetlife|castle|dimensions|town, or set=<module>:<export> for any function
 *                   that returns Block[] or { blocks }, e.g. set=world/castle:previewGate.  variant=<n> or args=a,b,c
 *                   are passed to it.  Which part is drawn and framed:
 *                     at=x,z[,r] (and r=<m>): only blocks within r metres (default 40) of a spot on the map
 *                     dim=0|1|2|<name>: one pocket dimension (set=dimensions shows 0 unless told)
 *                     cut=<y>: drop every block whose underside is at or above y (lift the roof off: cut=2.9)
 *                     above=<y>: drop every block whose top is at or below y
 *                     tag=<text>, inside=0, detail=0, ghost=0: filter by Block.tag and by those flags
 *                     collide=1: collision view, every solid block as its plain bounding box, ghosts gone
 *                     cull=1: hide interiors beyond 70 m and street clutter beyond 130 m of the camera, as the game
 *                             does (the viewer shows everything by default)
 *                     ref=x,y,z: the two heroes' collision boxes standing there, for scale (pink Mick, yellow Forty)
 *                     ground=0: no ground mesh.  pad=<fraction>: how far the ground reaches past the blocks
 *   show=fx         kind=explode:<robot|human|slug|alien|wizard|car|rocket|prop>|impact|hit|muzzle|portal|puff
 *                   t=<seconds after the trigger, default 0.25>  color=<hex>  scale=<n>  weapon=<WeaponId>  size=<m framed>
 *   show=portal     color=<hex>  t=<seconds since it opened, default 1.5>
 * COMMON
 *   cam=x,y,z  look=x,y,z   place the camera (world metres). Without cam the subject is framed automatically from
 *   yaw=<deg> pitch=<deg>   a three-quarter angle: yaw is measured round the subject from its front (+z) toward +x,
 *   zoom=<n>                pitch above the horizon; zoom > 1 moves closer. look alone keeps the automatic distance.
 *   turn=<deg>              spins the subject (block sets, fx, portal: orbits the camera the other way)
 *   sheet=<n> [cols=<n>]    n views a fraction of a turn apart in one picture (sheet=4: front, side, back, side)
 *   fov=<deg>  t=<seconds of animation time>  ink=0|1  line=<px>  bg=<hex>  ground=<hex>|0  fog=0 | fog=near,far
 *   label=1 (caption with the query, block counts and camera)  live=1 (keeps animating; drag to orbit, by hand)
 *
 * FLAGS
 *   --game             the real game instead of the viewer (see above)
 *   --nohud            with --game: hide the HUD for the picture
 *   --eval "<js>"      run in the page before the shot (after Start in the game). May await; a `return` value is printed.
 *   --wait <ms>        pause between the eval and the shot (default 1500 with --game, else 0)
 *   --seq n,dtMs       n shots dtMs apart, saved as out-1.png, out-2.png, ... In the viewer the animation time is
 *                      stepped by exactly dtMs between shots; in the game real time passes.
 *   --also "<query>" /abs/other.png   one more shot from the same browser (repeatable; much faster than a second run)
 *   --scale <n>        device pixel ratio (default 1: the PNG is width x height)
 *   --gl hw|sw         force the graphics card or the software renderer (default: card if Chrome gets one)
 *   --timeout <s>      how long to wait for the page to be ready (default 180)
 *
 * Exit code 0 when every picture was saved and nothing went wrong; 1 when the page reported an error (window.__error,
 * an uncaught exception, a timeout): the picture is still saved when possible, so you can look at the error screen.
 * Console errors from the page are printed to stderr but do not fail the run on their own.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const say = (text) => process.stderr.write(`${text}\n`);

function usage(problem) {
  if (problem) say(`shot: ${problem}\n`);
  say(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0].split('\n').slice(2).map((l) => l.replace(/^ \* ?/, '')).join('\n'));
  process.exit(problem ? 2 : 0);
}

// --- Arguments ----------------------------------------------------------------
const opt = { game: false, eval: '', wait: null, seq: null, scale: 1, gl: process.env.WH_SHOT_GL || 'auto', timeout: 180, also: [], hud: true };
const rest = [];
{
  const argv = process.argv.slice(2);
  const value = (flag) => { if (!argv.length) usage(`${flag} needs a value`); return argv.shift(); };
  while (argv.length) {
    const a = argv.shift();
    if (a === '--help' || a === '-h') usage();
    else if (a === '--game') opt.game = true;
    else if (a === '--nohud') opt.hud = false;
    else if (a === '--eval') opt.eval = value(a);
    else if (a === '--wait') opt.wait = Number(value(a));
    else if (a === '--scale') opt.scale = Number(value(a));
    else if (a === '--gl') opt.gl = value(a);
    else if (a === '--timeout') opt.timeout = Number(value(a));
    else if (a === '--seq') { const [n, dt] = value(a).split(',').map(Number); opt.seq = { n: Math.max(1, Math.round(n || 1)), dt: dt >= 0 ? dt : 100 }; }
    else if (a === '--also') opt.also.push({ query: value(a), out: value(a) });
    else if (/^--[a-z]/.test(a)) usage(`unknown flag ${a}`);
    else rest.push(a);
  }
}
// "<query>" out.png [w h]; the query may be left out (a lone .png is the output).
if (rest.length && /\.png$/i.test(rest[0]) && !/[=&]/.test(rest[0])) rest.unshift('');
if (rest.length < 2) usage('give a query and an output file: node scripts/shot.mjs "show=character&id=mick" /abs/out.png');
// A leading ? is fine; a # (bg=#fff) would start the fragment and cut the query short.
const clean = (query) => String(query).trim().replace(/^[?&]+/, '').replace(/#/g, '%23').replace(/\s/g, '%20');
const shots = [{ query: clean(rest[0]), out: resolve(rest[1]) }, ...opt.also.map((s) => ({ query: clean(s.query), out: resolve(s.out) }))];
const width = Math.round(Number(rest[2]) || 1280), height = Math.round(Number(rest[3]) || 800);
for (const s of shots) if (!/\.png$/i.test(s.out)) usage(`the output must be a .png file, got ${s.out}`);
const waitMs = Number.isFinite(opt.wait) ? opt.wait : opt.game ? 1500 : 0;
const timeoutMs = Math.max(5, opt.timeout || 180) * 1000;

let server = null, browser = null, failed = false, pageErrors = 0;
const closeAll = async () => {
  await Promise.race([Promise.allSettled([browser?.close(), server?.close()]), sleep(4000)]);
  browser = server = null;
};
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { closeAll().finally(() => process.exit(130)); });
// Nothing may hang a caller for ever, whatever Chrome or the page does.
const budget = timeoutMs + 60_000 + shots.length * (waitMs + 20_000 + (opt.seq ? opt.seq.n * (opt.seq.dt + 5000) : 0));
setTimeout(() => { say(`shot: gave up after ${Math.round(budget / 1000)} s`); closeAll().finally(() => process.exit(1)); }, budget).unref();

// --- The dev server -------------------------------------------------------------
async function serve() {
  const { createServer } = await import('vite');
  const quiet = () => {};
  // The compile error and its code frame, without the server's own stack.
  const loud = (msg) => say(`[vite] ${String(msg).replace(/\x1b\[[0-9;]*m/g, '').split('\n').filter((l) => !/^\s+at .*(node_modules|node:)/.test(l)).join('\n')}`);
  const s = await createServer({
    root: ROOT,
    // No config file and no dependency pre-bundling: nothing is written to node_modules/.vite, so runs side by side
    // (and the game's own dev server) cannot trip over each other, and the page never reloads half-way.
    configFile: false,
    cacheDir: join(tmpdir(), 'wh-shot-vite'),
    optimizeDeps: { noDiscovery: true, include: [] },
    // Others are editing the sources while this runs: a picture is of the files as they were when the page loaded.
    server: { port: 5300 + (process.pid % 600), strictPort: false, host: '127.0.0.1', hmr: false, watch: null, open: false, forwardConsole: false },
    clearScreen: false,
    logLevel: 'error',
    customLogger: { info: quiet, warn: quiet, warnOnce: quiet, error: loud, clearScreen: quiet, hasErrorLogged: () => false, hasWarned: false },
  });
  await s.listen();
  const port = s.httpServer?.address()?.port ?? s.config.server.port;
  return { s, base: `http://127.0.0.1:${port}` };
}

// --- The browser ----------------------------------------------------------------
const SOFT = /swiftshader|llvmpipe|software|basic render/i;
const GL_ARGS = {
  hw: process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'],
  sw: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
};
const GL_NOTE = join(tmpdir(), 'wh-shot-gl.json');

async function probe(b) {
  const page = await b.newPage();
  try {
    return await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return '';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    });
  } finally { await page.close(); }
}

/** Chrome with the graphics card when headless Chrome is given one, else with its software renderer. */
async function launch() {
  const { chromium } = await import('@playwright/test');
  const open = (mode) => chromium.launch({ channel: 'chrome', headless: true, args: [...GL_ARGS[mode], '--hide-scrollbars', '--mute-audio'] });
  let want = opt.gl === 'hw' || opt.gl === 'sw' ? opt.gl : 'auto';
  if (want === 'auto') {
    // Remember for a while that there is no usable card, so every run does not pay for finding out.
    try { const n = JSON.parse(readFileSync(GL_NOTE, 'utf8')); if (n.mode === 'sw' && Date.now() - n.at < 2 * 3600_000) want = 'sw'; } catch { /* no note */ }
  }
  if (want !== 'sw') {
    let b = null;
    try {
      b = await open('hw');
      const gpu = await probe(b);
      if (gpu && !SOFT.test(gpu)) return { b, gpu, mode: 'hw' };
      if (opt.gl === 'hw') say(`shot: --gl hw asked for, but Chrome reports "${gpu || 'no WebGL'}"`);
      // A clear answer (not a crash, which may be a one-off): worth remembering.
      else { try { writeFileSync(GL_NOTE, JSON.stringify({ mode: 'sw', gpu, at: Date.now() })); } catch { /* best effort */ } }
    } catch (e) { say(`shot: Chrome would not start with the graphics card (${String(e.message).split('\n')[0]}), trying the software renderer`); }
    await b?.close().catch(() => {});
  }
  const b = await open('sw');
  return { b, gpu: await probe(b), mode: 'sw' };
}

/** Polls an expression in the page until it is truthy. Survives the page reloading under it. */
async function until(page, expr, ms, what) {
  const end = Date.now() + ms;
  for (;;) {
    let v = null;
    try { v = await page.evaluate(expr); } catch { /* navigating */ }
    if (v) return v;
    if (page.isClosed()) throw new Error(`the page closed while waiting for ${what}`);
    if (Date.now() > end) throw new Error(`timed out after ${Math.round(ms / 1000)} s waiting for ${what}`);
    await sleep(80);
  }
}

async function take(page, base, shot) {
  const t0 = Date.now();
  const url = opt.game ? `${base}/index.html?full${shot.query ? `&${shot.query}` : ''}` : `${base}/preview.html?${shot.query}`;
  let note = '';
  const errorsBefore = pageErrors;
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
    if (opt.game) {
      // The Start button, or the start screen itself if the button has moved (the whole screen starts the game).
      const start = page.locator('[data-testid="start"] button:visible, [data-testid="start"]:visible').first();
      const end = Date.now() + timeoutMs;
      for (let since = 0; !(await start.isVisible().catch(() => false)); await sleep(100)) {
        // An exception before the start screen exists means the game's modules did not load: waiting will not help.
        if (pageErrors > errorsBefore && !since) since = Date.now();
        if (since && Date.now() - since > 2500) throw new Error('the game did not boot (page error above): some module it imports is broken or half-edited right now. Try again in a minute, or use the viewer (no --game), which only loads what it shows.');
        if (Date.now() > end) throw new Error(`timed out after ${Math.round(timeoutMs / 1000)} s waiting for the Start button ([data-testid="start"])`);
      }
      await start.click();
      await until(page, 'Boolean(window.__wh)', Math.min(timeoutMs, 60_000), 'window.__wh (the game did not start)');
    } else {
      await until(page, 'Boolean(window.__ready || window.__error)', timeoutMs, 'window.__ready (the viewer did not finish building)');
      await until(page, 'Boolean(window.__ready)', 1500, 'window.__ready').catch(() => {});
      const err = await page.evaluate('window.__error ? String(window.__error) : ""').catch(() => '');
      if (err) { failed = true; say(`shot: the viewer reported an error for "${shot.query}":\n${err}`); }
      note = await page.evaluate('window.__preview ? window.__preview.note : ""').catch(() => '');
    }
    if (opt.eval) {
      const result = await page.evaluate(`(async () => { ${opt.eval}\n })()`);
      if (result !== undefined) console.log(typeof result === 'string' ? result : JSON.stringify(result));
    }
    if (waitMs > 0) await sleep(waitMs);
    if (opt.game && !opt.hud) await page.evaluate(`{ const ui = document.getElementById('ui'); if (ui) ui.style.visibility = 'hidden'; }`);
  } catch (e) {
    failed = true;
    say(`shot: ${e.message}`);
  }
  mkdirSync(dirname(shot.out), { recursive: true });
  const n = opt.seq ? opt.seq.n : 1;
  const stepped = !opt.game && !/(^|&)live=1/.test(shot.query);
  const from = stepped ? await page.evaluate('window.__preview ? window.__preview.time : 0').catch(() => 0) : 0;
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      if (stepped) await page.evaluate(`window.__preview && window.__preview.set(${from + (i * opt.seq.dt) / 1000})`).catch((e) => { failed = true; say(`shot: ${e.message}`); });
      else await sleep(opt.seq.dt);
    }
    const file = opt.seq ? shot.out.replace(/\.png$/i, `-${i + 1}.png`) : shot.out;
    try {
      await page.screenshot({ path: file, type: 'png', timeout: 60_000 });
      console.log(`saved ${file} (${width}x${height}${opt.scale !== 1 ? ` @${opt.scale}x` : ''}, ${((Date.now() - t0) / 1000).toFixed(1)} s)${note && i === 0 ? `\n  ${note}` : ''}`);
    } catch (e) { failed = true; say(`shot: could not save ${file}: ${e.message}`); }
  }
}

try {
  const [{ s, base }, { b, gpu, mode }] = await Promise.all([serve().then((r) => { server = r.s; return r; }), launch().then((r) => { browser = r.b; return r; })]);
  server = s; browser = b;
  say(`shot: ${mode === 'hw' ? 'graphics card' : 'software renderer'}: ${gpu || 'no WebGL at all'}`);
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: opt.scale > 0 ? opt.scale : 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => { failed = true; pageErrors++; say(`[page error] ${e.stack || e.message}`); });
  page.on('console', (m) => {
    const text = m.text();
    // Left out: failed requests (reported with their address below) and the viewer's own error (reported once, in full).
    if (m.type() === 'error') { if (!text.startsWith('Failed to load resource') && !text.startsWith('[preview]')) say(`[console error] ${text}`); }
    else if (m.type() === 'warning' && (text.startsWith('[preview]') || text.startsWith('THREE.'))) say(`[console warning] ${text}`);
  });
  page.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) say(`[http ${r.status()}] ${r.url().replace(base, '')}`); });
  for (const shot of shots) await take(page, base, shot);
} catch (e) {
  failed = true;
  say(`shot: ${e.stack || e.message}`);
}
await closeAll();
process.exit(failed ? 1 : 0);
