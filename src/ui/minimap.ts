import type { World } from '../world/town';

/** Corner map: the town drawn once from the block list, with live dots on top. */
export class Minimap {
  readonly canvas = document.createElement('canvas');
  private readonly base = document.createElement('canvas');
  private readonly size = 170;
  private readonly world: World;
  big = false;

  constructor(parent: HTMLElement, world: World) {
    this.world = world;
    const px = 680;
    this.base.width = this.base.height = px;
    const g = this.base.getContext('2d')!;
    const s = px / (world.extent * 2);
    g.fillStyle = '#6fcf7a';
    g.fillRect(0, 0, px, px);
    const draw = (minH: number, ghost: boolean): void => {
      for (const b of world.blocks) {
        if (!!b.ghost !== ghost) continue;
        if (ghost ? b.h > 0.6 || b.w * b.d < 12 : b.h < minH || b.w * b.d < 4) continue;
        g.fillStyle = '#' + b.color.toString(16).padStart(6, '0');
        const x = (b.x - b.w / 2 + world.extent) * s, y = (b.z - b.d / 2 + world.extent) * s;
        if (b.shape === 'cyl' || b.shape === 'sphere') { g.beginPath(); g.ellipse(x + (b.w * s) / 2, y + (b.d * s) / 2, (b.w * s) / 2, (b.d * s) / 2, 0, 0, 7); g.fill(); } else g.fillRect(x, y, Math.max(1, b.w * s), Math.max(1, b.d * s));
      }
    };
    draw(0, true); // roads, water, scorch marks
    draw(2.5, false); // buildings
    this.canvas.width = this.canvas.height = this.size * 2;
    Object.assign(this.canvas.style, { position: 'absolute', right: '16px', top: '14px', width: `${this.size}px`, height: `${this.size}px`, borderRadius: '50%', border: '4px solid #1d1b2a', boxShadow: '0 4px 0 #1d1b2a', background: '#6fcf7a' });
    this.canvas.dataset.testid = 'minimap';
    parent.append(this.canvas);
  }

  toggle(): void {
    this.big = !this.big;
    const px = this.big ? Math.min(window.innerHeight - 60, 620) : this.size;
    Object.assign(this.canvas.style, this.big ? { right: `calc(50% - ${px / 2}px)`, top: '30px', width: `${px}px`, height: `${px}px`, borderRadius: '18px' } : { right: '16px', top: '14px', width: `${px}px`, height: `${px}px`, borderRadius: '50%' });
  }

  draw(cx: number, cz: number, yaw: number, dots: { x: number; z: number; color: string; r?: number }[]): void {
    const g = this.canvas.getContext('2d')!;
    const px = this.canvas.width;
    const e = this.world.extent;
    // Small map: 120 m around you. Big map: the whole town.
    const span = this.big ? e * 2 : 120;
    const ox = this.big ? 0 : cx, oz = this.big ? 0 : cz;
    const k = this.base.width / (e * 2);
    g.fillStyle = '#4fae62';
    g.fillRect(0, 0, px, px);
    g.drawImage(this.base, (ox - span / 2 + e) * k, (oz - span / 2 + e) * k, span * k, span * k, 0, 0, px, px);
    const s = px / span;
    for (const d of dots) {
      const x = (d.x - ox) * s + px / 2, y = (d.z - oz) * s + px / 2;
      g.fillStyle = d.color;
      g.strokeStyle = '#1d1b2a';
      g.lineWidth = 3;
      g.beginPath(); g.arc(x, y, d.r ?? 7, 0, 7); g.fill(); g.stroke();
    }
    // Arrow showing where the camera looks.
    const ax = (cx - ox) * s + px / 2, ay = (cz - oz) * s + px / 2;
    g.strokeStyle = '#fff'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + Math.sin(yaw) * 26, ay + Math.cos(yaw) * 26); g.stroke();
  }
}
