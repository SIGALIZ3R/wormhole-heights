import type { Block } from '../world/blocks';
import type { World } from '../world/town';
import { iconShapes } from './icons';
import { placeName, t } from '../i18n';

const INK = '#0b0d14', GROUND = '#2d463f', PAPER = '#f4f1e8', FONT = `ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif`;
type Rgb = [number, number, number];
const rgb = (c: number): Rgb => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const mix = (a: Rgb, b: Rgb, t: number): string => `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(',')})`;
const lerp = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Flat ground decals read as map features by their colour family, so the map keeps its own calm palette. */
function surface(c: number): { rank: number; fill: string } {
  const [r, g, b] = rgb(c);
  const hi = Math.max(r, g, b), sat = hi ? (hi - Math.min(r, g, b)) / hi : 0;
  if (sat < 0.3) return hi < 140 ? { rank: 3, fill: '#a7a3b8' } : { rank: 2, fill: '#5b6272' }; // road over pavement
  if (b > r * 1.2 && b >= g) return { rank: 1, fill: '#3f86ad' }; // water
  return { rank: 0, fill: mix([r, g, b], rgb(0x2d463f), 0.6) }; // lawns, sand, scorch marks
}

/** The corner map is a disc top right; in split-screen it sits on the seam between the two views. The big map is centred. */
const css = `
.wh-map { position:absolute; right:16px; top:14px; width:176px; height:176px; border-radius:50%; background:#18222a; border:4px solid #0b0d14; box-shadow:0 0 0 3px #8cff3a,0 0 0 6px #0b0d14,4px 7px 0 6px #0b0d14; }
.wh-coop .wh-map { right:calc(50% - 74px); top:10px; width:148px; height:148px; }
.wh-map.big, .wh-coop .wh-map.big { right:auto; left:50%; top:50%; transform:translate(-50%,-50%); border-radius:16px; z-index:4; box-shadow:0 0 0 3px #8cff3a,0 0 0 6px #0b0d14,6px 9px 0 6px #0b0d14,0 0 0 2000px #0c0a2aa6; }
`;

interface Bounds { minX: number; maxX: number; minZ: number; maxZ: number }
interface Stamp { path: Path2D; fill: boolean; rule: CanvasFillRule; width: number; color?: string; bare?: boolean; alpha?: number }

/** Corner map: the whole land drawn once from the block list and the ground heights, with live dots on top. */
export class Minimap {
  readonly canvas = document.createElement('canvas');
  private readonly base = document.createElement('canvas');
  private readonly world: World;
  /** The mapped rectangle: the town and whatever lies beyond it (the crag to the north). */
  private readonly bounds: Bounds;
  /** Base-map pixels per metre. */
  private readonly k: number;
  private readonly stamps = new Map<string, Stamp[]>();
  big = false;

  constructor(parent: HTMLElement, world: World) {
    this.world = world;
    if (!document.getElementById('wh-map-style')) { const st = document.createElement('style'); st.id = 'wh-map-style'; st.textContent = css; document.head.append(st); }
    const e = world.extent;
    const bd = this.bounds = (world as World & { bounds?: Bounds }).bounds ?? { minX: -e, maxX: e, minZ: -e, maxZ: e };
    const W = bd.maxX - bd.minX, H = bd.maxZ - bd.minZ;
    const s = this.k = Math.min(3.2, 2880 / Math.max(W, H));
    this.base.width = Math.round(W * s);
    this.base.height = Math.round(H * s);
    const g = this.base.getContext('2d')!;
    g.fillStyle = GROUND;
    g.fillRect(0, 0, this.base.width, this.base.height);
    this.relief(g);
    const put = (b: Block, grow = 0): void => {
      const w = Math.max(1.5, b.w * s) + grow * 2, d = Math.max(1.5, b.d * s) + grow * 2;
      const x = (b.x - bd.minX) * s - w / 2, y = (b.z - bd.minZ) * s - d / 2;
      g.beginPath();
      if (b.shape && b.shape !== 'box' && b.shape !== 'prismX' && b.shape !== 'prismZ' && b.shape !== 'round') g.ellipse(x + w / 2, y + d / 2, w / 2, d / 2, 0, 0, 7); else g.rect(x, y, w, d);
      g.fill();
    };
    // Furniture and street clutter would only be noise at this scale.
    const blocks = world.blocks.filter((b) => !b.inside && !b.detail && b.x + b.w / 2 > bd.minX && b.x - b.w / 2 < bd.maxX && b.z + b.d / 2 > bd.minZ && b.z - b.d / 2 < bd.maxZ);
    const flat = blocks.filter((b) => b.ghost && b.h <= 0.6 && b.w * b.d >= 12).map((b) => ({ b, ...surface(b.color) })).sort((a, c) => a.rank - c.rank);
    for (const f of flat) { g.fillStyle = f.fill; put(f.b); }
    // Tree crowns as soft dots.
    g.fillStyle = '#1f3a3080';
    for (const b of blocks) if (b.ghost && (b.shape === 'sphere' || b.shape === 'cone') && b.w >= 1.5 && b.h > 1.5 && !b.glow) put(b);
    // Buildings: one ink pass underneath gives every cluster of walls and roofs a single even outline.
    const solid = blocks.filter((b) => !b.ghost && b.h >= 2.5 && b.w * b.d >= 4);
    g.fillStyle = INK;
    for (const b of solid) put(b, 2);
    for (const b of solid) { g.fillStyle = mix(rgb(b.color), [150, 146, 168], 0.35); put(b); }
    this.canvas.className = 'wh-map';
    this.canvas.dataset.testid = 'minimap';
    parent.append(this.canvas);
    this.place();
    window.addEventListener('resize', () => { if (this.big) this.place(); });
  }

  /** Shades the land by height, lit from the north-west, so the hill and the crag read as rises and the lake as a dip. */
  private relief(g: CanvasRenderingContext2D): void {
    const bd = this.bounds, cell = 2.5;
    const cols = Math.ceil((bd.maxX - bd.minX) / cell), rows = Math.ceil((bd.maxZ - bd.minZ) / cell);
    const h = new Float32Array(cols * rows);
    let top = 0;
    try {
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const v = this.world.ground(bd.minX + (i + 0.5) * cell, bd.minZ + (j + 0.5) * cell); h[j * cols + i] = v; if (v > top) top = v; }
    } catch { return; }
    if (top < 1) return; // flat land needs no shading
    const small = document.createElement('canvas');
    small.width = cols; small.height = rows;
    const sg = small.getContext('2d')!, img = sg.createImageData(cols, rows);
    const low = rgb(0x2d463f), high = rgb(0x8a8f78), deep = rgb(0x3f86ad);
    const at = (i: number, j: number): number => h[Math.max(0, Math.min(rows - 1, j)) * cols + Math.max(0, Math.min(cols - 1, i))]!;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const v = at(i, j);
      let c = v < -0.2 ? lerp(low, deep, Math.min(1, -v / 1.2)) : lerp(low, high, Math.min(1, v / Math.max(30, top)) ** 0.8);
      // Slope towards the light brightens, away from it darkens.
      const lit = Math.max(-1, Math.min(1, ((at(i + 1, j) - at(i - 1, j)) + (at(i, j + 1) - at(i, j - 1))) / (cell * 2.2)));
      c = lit > 0 ? lerp(c, [8, 12, 16], lit * 0.5) : lerp(c, [236, 232, 205], -lit * 0.42);
      // A thin dark band every 12 m of height draws the contours.
      if (v > 2 && Math.floor(v / 12) !== Math.floor(Math.max(at(i + 1, j), at(i, j + 1)) / 12)) c = lerp(c, [10, 14, 18], 0.28);
      const o = (j * cols + i) * 4;
      img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 255;
    }
    sg.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(small, 0, 0, this.base.width, this.base.height);
  }

  private place(): void {
    const c = this.canvas;
    c.classList.toggle('big', this.big);
    if (!this.big) { c.style.width = c.style.height = ''; c.width = c.height = 352; return; }
    // The whole land, as large as the window allows.
    const bd = this.bounds, W = bd.maxX - bd.minX, H = bd.maxZ - bd.minZ;
    const s = Math.max(0.2, Math.min((window.innerWidth - 40) / W, (window.innerHeight - 36) / H, 960 / Math.max(W, H)));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.style.width = `${Math.round(W * s)}px`;
    c.style.height = `${Math.round(H * s)}px`;
    c.width = Math.round(W * s * dpr);
    c.height = Math.round(H * s * dpr);
  }

  toggle(): void {
    this.big = !this.big;
    this.place();
  }

  /** Draws an icon from icons.ts centred on (x, y), `size` canvas pixels across, in the current fill and stroke colours. */
  private stamp(g: CanvasRenderingContext2D, id: string, x: number, y: number, size: number): void {
    let shapes = this.stamps.get(id);
    if (!shapes) {
      shapes = iconShapes(id).map((s) => ({ path: new Path2D(s.d), fill: s.fill, rule: s.evenodd ? 'evenodd' : 'nonzero', width: s.width, color: s.color, bare: s.bare, alpha: s.alpha }));
      this.stamps.set(id, shapes);
    }
    g.save();
    g.translate(x - size / 2, y - size / 2);
    g.scale(size / 24, size / 24);
    g.lineCap = g.lineJoin = 'round';
    if (shapes.some((s) => s.color)) {
      // A cartoon drawing: one ink outline under all its parts, then the parts in their own colours.
      g.strokeStyle = g.fillStyle = INK;
      for (const s of shapes) if (!s.bare) { g.lineWidth = (s.fill ? 0 : s.width) + 2.4; g.stroke(s.path); if (s.fill) g.fill(s.path); }
      for (const s of shapes) { g.globalAlpha = s.alpha ?? 1; if (s.fill) { g.fillStyle = s.color!; g.fill(s.path, s.rule); } else { g.strokeStyle = s.color!; g.lineWidth = s.width; g.stroke(s.path); } }
      g.globalAlpha = 1;
    } else for (const s of shapes) if (s.fill) g.fill(s.path, s.rule); else { g.lineWidth = s.width; g.stroke(s.path); }
    g.restore();
  }

  draw(cx: number, cz: number, yaw: number, dots: { x: number; z: number; color: string; r?: number }[]): void {
    const g = this.canvas.getContext('2d')!;
    const px = this.canvas.width, py = this.canvas.height, bd = this.bounds, big = this.big;
    // Half a CSS pixel in canvas pixels: sizes below are given for the double-density corner map.
    const u = big ? px / (parseFloat(this.canvas.style.width) || px) / 2 : 1;
    // Small map: 130 m around you. Big map: everything.
    const s = big ? px / (bd.maxX - bd.minX) : px / 130;
    const ox = big ? (bd.minX + bd.maxX) / 2 : cx, oz = big ? (bd.minZ + bd.maxZ) / 2 : cz;
    const at = (x: number, z: number): [number, number] => [(x - ox) * s + px / 2, (z - oz) * s + py / 2];
    g.fillStyle = '#18222a';
    g.fillRect(0, 0, px, py);
    g.imageSmoothingQuality = 'high';
    // Clamp the source to the mapped land, so the edge of the world shows as empty map.
    const x0 = Math.max(bd.minX, ox - px / s / 2), z0 = Math.max(bd.minZ, oz - py / s / 2), x1 = Math.min(bd.maxX, ox + px / s / 2), z1 = Math.min(bd.maxZ, oz + py / s / 2);
    if (x1 > x0 && z1 > z0) g.drawImage(this.base, (x0 - bd.minX) * this.k, (z0 - bd.minZ) * this.k, (x1 - x0) * this.k, (z1 - z0) * this.k, ...at(x0, z0), (x1 - x0) * s, (z1 - z0) * s);

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    /** `size` is in CSS pixels. */
    const label = (text: string, x: number, y: number, size: number, fill = PAPER): void => {
      g.font = `700 ${size * u * 2}px ${FONT}`;
      g.strokeStyle = INK; g.lineWidth = 6 * u;
      g.strokeText(text, x, y);
      g.fillStyle = fill;
      g.fillText(text, x, y);
    };
    // Places: a badge with the place's own picture; the big map names them too.
    const r = (big ? 15 : 10.5) * u;
    const seen = this.world.places.map((p) => ({ name: placeName(p.name), xy: at(p.x, p.z) })).filter(({ xy }) => big || Math.hypot(xy[0] - px / 2, xy[1] - py / 2) < px / 2 - 18 * u);
    for (const { name, xy: [x, y] } of seen) {
      g.fillStyle = PAPER; g.strokeStyle = INK; g.lineWidth = 2.5 * u;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
      g.fillStyle = g.strokeStyle = INK;
      this.stamp(g, `place:${name}`, x, y, r * 1.5);
    }
    if (big) {
      // A name goes under its badge, or wherever beside it is still free, so neighbours never print over each other.
      const taken = seen.map(({ xy: [x, y] }): [number, number, number, number] => [x - r, y - r, r * 2, r * 2]);
      const size = 11, h = size * 2.6 * u;
      g.font = `700 ${size * u * 2}px ${FONT}`;
      for (const { name, xy: [x, y] } of seen) {
        const w = g.measureText(name).width + 10 * u, gap = r + 3 * u;
        const spot = ([[x - w / 2, y + gap], [x - w / 2, y - gap - h], [x + gap, y - h / 2], [x - gap - w, y - h / 2]] as const)
          .find(([lx, ly]) => lx >= 4 * u && ly >= 4 * u && lx + w <= px - 4 * u && ly + h <= py - 4 * u && !taken.some(([a, b, c, d]) => lx < a + c && a < lx + w && ly < b + d && b < ly + h));
        if (!spot) continue;
        taken.push([spot[0], spot[1], w, h]);
        label(name, spot[0] + w / 2, spot[1] + h / 2, size);
      }
    }

    // The view cone, then everyone on top of it.
    const [ax, ay] = at(cx, cz), heading = Math.atan2(Math.cos(yaw), Math.sin(yaw));
    g.fillStyle = '#ffffff40';
    g.beginPath(); g.moveTo(ax, ay); g.arc(ax, ay, 46 * u, heading - 0.5, heading + 0.5); g.closePath(); g.fill();
    for (const d of dots) {
      const [x, y] = at(d.x, d.z), rad = (d.r ?? 7) * u;
      g.fillStyle = d.color; g.strokeStyle = INK; g.lineWidth = 2.5 * u;
      g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); g.stroke();
      if ((d.r ?? 7) >= 8) { g.strokeStyle = '#fff'; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(x, y, rad + 3 * u, 0, 7); g.stroke(); }
    }

    // North is up. The round map carries the marker on its rim, the big one in its corner.
    const nx = big ? px - 40 * u : px / 2, ny = big ? 50 * u : 32 * u;
    if (!big) { g.strokeStyle = '#0b0d1466'; g.lineWidth = 10 * u; g.beginPath(); g.arc(px / 2, py / 2, px / 2 - 5 * u, 0, 7); g.stroke(); }
    g.fillStyle = INK;
    g.beginPath(); g.arc(nx, ny, 18 * u, 0, 7); g.fill();
    g.fillStyle = '#8cff3a';
    g.beginPath(); g.moveTo(nx, ny - 29 * u); g.lineTo(nx + 8 * u, ny - 16 * u); g.lineTo(nx - 8 * u, ny - 16 * u); g.closePath(); g.fill();
    label('N', nx, ny + u, 10, '#8cff3a');
    if (big) { g.textAlign = 'left'; label(t('map.title'), 22 * u, py - 24 * u, 10); }
  }
}
