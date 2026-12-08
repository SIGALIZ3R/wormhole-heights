/**
 * The arithmetic behind the game's lighting (render/look.ts), kept free of three.js so it can be unit tested:
 * where the sun stands, how the shadow map is held still while the camera moves, and which lamps light a view.
 */

export interface Vec3 { x: number; y: number; z: number }

/** Where the light that casts shadows stands at a time of day (0 = midnight, 0.5 = noon), and how strong its shadows are. */
export interface SunPath extends Vec3 { /** 0..1: fades to nothing while the sun hands over to the moon, so the swap is never seen. */ shadow: number; /** -1 midnight .. 1 noon. */ height: number }

/**
 * The sun never climbs straight overhead (shadows would shrink to nothing at noon) and always leans a little south, so
 * every wall has a lit side and a shaded side. After dark the same light is the moon: high, from the other side.
 */
export function sunPath(t: number): SunPath {
  const angle = (t - 0.25) * Math.PI * 2, height = Math.sin(angle), across = Math.cos(angle);
  const day = height >= 0;
  const x = day ? across * 0.78 : -across * 0.5, y = day ? 0.2 + 0.62 * height : 0.72, z = 0.45;
  const len = Math.hypot(x, y, z);
  const edge = Math.min(1, Math.max(0, (Math.abs(height) - 0.03) / 0.11));
  return { x: x / len, y: y / len, z: z / len, shadow: edge * edge * (3 - 2 * edge), height };
}

/**
 * Moves a shadow map's focus onto a whole texel of the map, measured in the light's own axes: as the camera moves the
 * map then slides by whole texels and the shadow edges on screen do not crawl. `dir` points at the light (unit length).
 */
export function snapFocus(focus: Vec3, dir: Vec3, texel: number): Vec3 {
  // right = normalize(cross((0, 0, 1), dir)) unless the light lies along z, then cross((1, 0, 0), dir).
  let rx = -dir.y, ry = dir.x, rz = 0;
  let rl = Math.hypot(rx, ry, rz);
  if (rl < 1e-4) { rx = 0; ry = -dir.z; rz = dir.y; rl = Math.hypot(rx, ry, rz); }
  rx /= rl; ry /= rl; rz /= rl;
  const ux = dir.y * rz - dir.z * ry, uy = dir.z * rx - dir.x * rz, uz = dir.x * ry - dir.y * rx;
  const a = Math.round((focus.x * rx + focus.y * ry + focus.z * rz) / texel) * texel;
  const b = Math.round((focus.x * ux + focus.y * uy + focus.z * uz) / texel) * texel;
  const c = focus.x * dir.x + focus.y * dir.y + focus.z * dir.z;
  return { x: rx * a + ux * b + dir.x * c, y: ry * a + uy * b + dir.y * c, z: rz * a + uz * b + dir.z * c };
}

/** Something that glows and should throw light on what is near it. */
export interface LightSource extends Vec3 { r: number; g: number; b: number; /** How much glowing surface it stands for. */ power: number; /** Under a roof: on all day. Outdoor ones only count after dark. */ indoor: boolean }

export interface Glowing extends Vec3 { w: number; h: number; d: number; color: number; indoor: boolean }

/**
 * Glowing blocks that stand close together (the tubes of one strip light, the panes of one sign) become one source at
 * their weighted middle, in their weighted colour. `cell` is the size of the cube they are gathered in.
 */
export function clusterLights(glowing: readonly Glowing[], cell = 3): LightSource[] {
  const groups = new Map<string, { x: number; y: number; z: number; r: number; g: number; b: number; w: number; indoor: boolean }>();
  for (const s of glowing) {
    // What counts is the lit face, not the volume: a long thin tube lights as much as a fat cube of the same length.
    const dims = [s.w, s.h, s.d].sort((p, q) => q - p), area = Math.max(0.02, dims[0]! * Math.max(dims[1]!, 0.08));
    const key = `${Math.floor(s.x / cell)}:${Math.floor(s.y / cell)}:${Math.floor(s.z / cell)}:${s.indoor ? 1 : 0}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, w: 0, indoor: s.indoor }));
    g.x += s.x * area; g.y += s.y * area; g.z += s.z * area;
    g.r += ((s.color >> 16) & 255) / 255 * area; g.g += ((s.color >> 8) & 255) / 255 * area; g.b += (s.color & 255) / 255 * area;
    g.w += area;
  }
  const out: LightSource[] = [];
  for (const g of groups.values()) {
    // Lamps are bright but light is coloured: lift the colour so its strongest channel is full, keep its hue.
    const top = Math.max(g.r, g.g, g.b, 1e-6);
    out.push({ x: g.x / g.w, y: g.y / g.w, z: g.z / g.w, r: g.r / top, g: g.g / top, b: g.b / top, power: Math.min(1, 0.35 + Math.sqrt(g.w) * 0.5), indoor: g.indoor });
  }
  return out;
}

/** Sources filed by map square, so the few near a camera are found without walking the whole town. */
export class LightGrid {
  private readonly cells = new Map<number, LightSource[]>();
  constructor(readonly sources: readonly LightSource[], private readonly size = 16) {
    for (const s of sources) {
      const k = this.key(Math.floor(s.x / size), Math.floor(s.z / size));
      const list = this.cells.get(k);
      if (list) list.push(s); else this.cells.set(k, [s]);
    }
  }

  private key(i: number, j: number): number { return (i + 4096) * 8192 + (j + 4096); }

  /**
   * The `n` sources that matter most at a point: nearest and strongest first, none further than `reach`.
   * `outdoor` (0..1) is how much the outdoor ones count (they are off by day). Each comes with a weight 0..1 that
   * falls to nothing at the edge of reach, so a lamp fades in as it is approached instead of popping on.
   */
  pick(x: number, y: number, z: number, n: number, reach: number, outdoor: number, out: { s: LightSource; k: number }[] = []): { s: LightSource; k: number }[] {
    out.length = 0;
    const s = this.size, i0 = Math.floor((x - reach) / s), i1 = Math.floor((x + reach) / s), j0 = Math.floor((z - reach) / s), j1 = Math.floor((z + reach) / s);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const list = this.cells.get(this.key(i, j));
      if (!list) continue;
      for (const src of list) {
        const on = src.indoor ? 1 : outdoor;
        if (on <= 0.01) continue;
        // Height counts double: the lamp on the floor above lights nothing down here.
        const d = Math.hypot(src.x - x, (src.y - y) * 2, src.z - z);
        if (d >= reach) continue;
        const f = 1 - d / reach, k = Math.min(1, f * 2.5) * on;
        out.push({ s: src, k: k * (0.35 + 0.65 * f) * src.power });
      }
    }
    out.sort((p, q) => q.k - p.k);
    if (out.length > n) out.length = n;
    // The sort key mixed in nearness and power; what is handed back is only the fade.
    for (const o of out) { const d = Math.hypot(o.s.x - x, (o.s.y - y) * 2, o.s.z - z), f = 1 - d / reach; o.k = Math.min(1, f * 2.5) * (o.s.indoor ? 1 : outdoor); }
    return out;
  }
}
