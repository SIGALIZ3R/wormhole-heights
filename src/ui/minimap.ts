import type { Block } from '../world/blocks';
import type { World } from '../world/town';

const INK = '#0e1018', GROUND = '#2d463f', FONT = `ui-sans-serif,system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif`;
type Rgb = [number, number, number];
const rgb = (c: number): Rgb => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const mix = (a: Rgb, b: Rgb, t: number): string => `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * t)).join(',')})`;

/** Flat ground decals read as map features by their colour family, so the map keeps its own calm palette. */
function surface(c: number): { rank: number; fill: string } {
  const [r, g, b] = rgb(c);
  const hi = Math.max(r, g, b), sat = hi ? (hi - Math.min(r, g, b)) / hi : 0;
  if (sat < 0.3) return hi < 140 ? { rank: 3, fill: '#a7a3b8' } : { rank: 2, fill: '#5b6272' }; // road over pavement
  if (b > r * 1.2 && b >= g) return { rank: 1, fill: '#3f86ad' }; // water
  return { rank: 0, fill: mix([r, g, b], rgb(0x2d463f), 0.6) }; // lawns, sand, scorch marks
}

/** Corner map: the town drawn once from the block list, with live dots on top. */
export class Minimap {
  readonly canvas = document.createElement('canvas');
  private readonly base = document.createElement('canvas');
  private readonly size = 176;
  private readonly world: World;
  big = false;

  constructor(parent: HTMLElement, world: World) {
    this.world = world;
    const px = 1600, e = world.extent;
    this.base.width = this.base.height = px;
    const g = this.base.getContext('2d')!;
    const s = px / (e * 2);
    g.fillStyle = GROUND;
    g.fillRect(0, 0, px, px);
    const put = (b: Block, grow = 0): void => {
      const w = Math.max(1.5, b.w * s) + grow * 2, d = Math.max(1.5, b.d * s) + grow * 2;
      const x = (b.x + e) * s - w / 2, y = (b.z + e) * s - d / 2;
      g.beginPath();
      if (b.shape && b.shape !== 'box' && b.shape !== 'prismX' && b.shape !== 'prismZ' && b.shape !== 'round') g.ellipse(x + w / 2, y + d / 2, w / 2, d / 2, 0, 0, 7); else g.rect(x, y, w, d);
      g.fill();
    };
    const flat = world.blocks.filter((b) => b.ghost && b.h <= 0.6 && b.w * b.d >= 12).map((b) => ({ b, ...surface(b.color) })).sort((a, c) => a.rank - c.rank);
    for (const f of flat) { g.fillStyle = f.fill; put(f.b); }
    // Tree crowns as soft dots.
    g.fillStyle = '#1f3a3080';
    for (const b of world.blocks) if (b.ghost && (b.shape === 'sphere' || b.shape === 'cone') && b.w >= 1.5 && b.h > 1.5 && !b.glow) put(b);
    // Buildings: one ink pass underneath gives every cluster of walls and roofs a single even outline.
    const solid = world.blocks.filter((b) => !b.ghost && b.h >= 2.5 && b.w * b.d >= 4);
    g.fillStyle = INK;
    for (const b of solid) put(b, 2);
    for (const b of solid) { g.fillStyle = mix(rgb(b.color), [150, 146, 168], 0.35); put(b); }
    this.canvas.width = this.canvas.height = this.size * 2;
    Object.assign(this.canvas.style, { position: 'absolute', border: '1px solid #ffffff59', boxShadow: `0 0 0 3px ${INK}d9, 0 6px 18px #0008`, background: GROUND });
    this.canvas.dataset.testid = 'minimap';
    parent.append(this.canvas);
    this.place();
  }

  private place(): void {
    const px = this.big ? Math.max(240, Math.min(window.innerHeight - 60, window.innerWidth - 40, 640)) : this.size;
    this.canvas.width = this.canvas.height = Math.round(px * (this.big ? Math.min(2, window.devicePixelRatio || 1) : 2));
    Object.assign(this.canvas.style, { right: this.big ? `calc(50% - ${px / 2}px)` : '16px', top: this.big ? '30px' : '14px', width: `${px}px`, height: `${px}px`, borderRadius: this.big ? '14px' : '50%' });
  }

  toggle(): void {
    this.big = !this.big;
    this.place();
  }

  draw(cx: number, cz: number, yaw: number, dots: { x: number; z: number; color: string; r?: number }[]): void {
    const g = this.canvas.getContext('2d')!;
    const px = this.canvas.width, e = this.world.extent;
    // Half a CSS pixel in canvas pixels: dot sizes are given for the double-density corner map.
    const u = px / (parseFloat(this.canvas.style.width) || this.size) / 2;
    // Small map: 130 m around you. Big map: the whole town.
    const span = this.big ? e * 2 : 130;
    const ox = this.big ? 0 : cx, oz = this.big ? 0 : cz;
    const k = this.base.width / (e * 2), s = px / span;
    const at = (x: number, z: number): [number, number] => [(x - ox) * s + px / 2, (z - oz) * s + px / 2];
    g.fillStyle = '#18222a';
    g.fillRect(0, 0, px, px);
    g.imageSmoothingQuality = 'high';
    // Clamp the source to the drawn town, so the edge of the world shows as empty map.
    const x0 = Math.max(-e, ox - span / 2), z0 = Math.max(-e, oz - span / 2), x1 = Math.min(e, ox + span / 2), z1 = Math.min(e, oz + span / 2);
    if (x1 > x0 && z1 > z0) g.drawImage(this.base, (x0 + e) * k, (z0 + e) * k, (x1 - x0) * k, (z1 - z0) * k, ...at(x0, z0), (x1 - x0) * s, (z1 - z0) * s);

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    /** `size` is in CSS pixels. */
    const label = (text: string, x: number, y: number, size: number, fill = '#f3f1ea'): void => {
      g.font = `700 ${size * u * 2}px ${FONT}`;
      g.strokeStyle = INK; g.lineWidth = 6 * u;
      g.strokeText(text, x, y);
      g.fillStyle = fill;
      g.fillText(text, x, y);
    };
    if (this.big) for (const p of this.world.places) {
      const [x, y] = at(p.x, p.z);
      g.fillStyle = '#f3f1ea'; g.strokeStyle = INK; g.lineWidth = 2 * u;
      g.beginPath(); g.moveTo(x, y - 8 * u); g.lineTo(x + 8 * u, y); g.lineTo(x, y + 8 * u); g.lineTo(x - 8 * u, y); g.closePath(); g.fill(); g.stroke();
      label(p.name, Math.max(90 * u, Math.min(px - 90 * u, x)), y - 24 * u, 11);
    }

    // The view cone, then everyone on top of it.
    const [ax, ay] = at(cx, cz), heading = Math.atan2(Math.cos(yaw), Math.sin(yaw));
    g.fillStyle = '#ffffff38';
    g.beginPath(); g.moveTo(ax, ay); g.arc(ax, ay, 46 * u, heading - 0.5, heading + 0.5); g.closePath(); g.fill();
    for (const d of dots) {
      const [x, y] = at(d.x, d.z), r = (d.r ?? 7) * u;
      g.fillStyle = d.color; g.strokeStyle = INK; g.lineWidth = 2.5 * u;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
      if ((d.r ?? 7) >= 8) { g.strokeStyle = '#fff'; g.lineWidth = 1.5 * u; g.beginPath(); g.arc(x, y, r + 3 * u, 0, 7); g.stroke(); }
    }

    // North is up. The round map carries the marker on its rim, the big one in its corner.
    const nx = this.big ? px - 44 * u : px / 2, ny = this.big ? 52 * u : 32 * u;
    if (!this.big) { g.strokeStyle = '#0e101866'; g.lineWidth = 10 * u; g.beginPath(); g.arc(px / 2, px / 2, px / 2 - 5 * u, 0, 7); g.stroke(); }
    g.fillStyle = INK;
    g.beginPath(); g.arc(nx, ny, 18 * u, 0, 7); g.fill();
    g.fillStyle = '#8df0a8';
    g.beginPath(); g.moveTo(nx, ny - 29 * u); g.lineTo(nx + 8 * u, ny - 16 * u); g.lineTo(nx - 8 * u, ny - 16 * u); g.closePath(); g.fill();
    label('N', nx, ny + u, 10, '#8df0a8');
    if (this.big) { g.textAlign = 'left'; label('Wormhole Heights · town map · M to close', 24 * u, px - 28 * u, 10); }
  }
}
