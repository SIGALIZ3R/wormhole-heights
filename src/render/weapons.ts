import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { WeaponId } from '../sim/inventory';
import { toon } from './toon';

const TAU = Math.PI * 2, HALF = Math.PI / 2;
const steel = 0x8f99a8, dark = 0x3a3f4c, brass = 0xc9a25a, copper = 0xb87044, wood = 0x8a5a36, rubber = 0x2c2b36, cream = 0xeadfc6, red = 0xb5483a, tape = 0xcfcabb, ink = 0x1d1b2a;
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);

/** Gathers the parts of one model and fuses all that share a colour, so a detailed gun still costs a handful of draw calls. */
class Kit {
  private readonly bins = new Map<number, THREE.BufferGeometry[]>();
  private put(geo: THREE.BufferGeometry, color: number, glow: boolean, x: number, y: number, z: number, rx: number, ry: number, rz: number): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    g.applyMatrix4(M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), ONE));
    const key = color * 2 + (glow ? 1 : 0), bin = this.bins.get(key);
    if (bin) bin.push(g); else this.bins.set(key, [g]);
    return this;
  }
  /** A part at (x, y, z), turned by (rx, ry, rz). */
  add(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): this { return this.put(geo, color, false, x, y, z, rx, ry, rz); }
  /** The same, but unlit and without an ink line: lamps, lenses, anything that glows. */
  lit(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): this { return this.put(geo, color, true, x, y, z, rx, ry, rz); }
  build(): THREE.Group {
    const out = new THREE.Group();
    for (const [key, geos] of this.bins) {
      const glow = key % 2 === 1, mesh = new THREE.Mesh(mergeGeometries(geos)!, toon((key - (glow ? 1 : 0)) / 2, glow));
      if (glow) mesh.userData.noInk = true;
      out.add(mesh);
    }
    return out;
  }
}

// Shapes are made along the barrel: +z is forward, +y is up, the hand closes round the origin.
/** A round bar along the barrel, r0 at the back and r1 at the front. */
const tube = (r0: number, r1: number, len: number, seg = 18): THREE.BufferGeometry => new THREE.CylinderGeometry(r1, r0, len, seg).rotateX(HALF);
/** A hoop round the barrel. */
const ring = (R: number, r: number, seg = 20): THREE.BufferGeometry => new THREE.TorusGeometry(R, r, 8, seg);
const ball = (r: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry => new THREE.SphereGeometry(r, 16, 12).scale(sx, sy, sz);
const box = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d);
const rbox = (w: number, h: number, d: number, r = 0.006): THREE.BufferGeometry => new RoundedBoxGeometry(w, h, d, 2, r);
/** A disc or drum whose axis runs across the gun (dials, knobs, nuts). */
const drum = (r: number, t: number, seg = 18): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, t, seg).rotateZ(HALF);
/** A solid of revolution round the barrel from (radius, z) pairs. Run the profile forward for an outside skin, backward for an inside one. */
const lathe = (pts: number[], seg = 20): THREE.BufferGeometry => {
  const v: THREE.Vector2[] = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) v.push(new THREE.Vector2(pts[i]!, -pts[i + 1]!));
  return new THREE.LatheGeometry(v, seg).rotateX(-HALF);
};
/** A flat plate cut to an outline of (z, y) pairs, t thick across the gun, with eased edges: grips, fins, jaws. */
const plate = (pts: number[], t: number, bevel = 0.004): THREE.BufferGeometry => {
  const s = new THREE.Shape();
  for (let i = 0; i < pts.length; i += 2) if (i) s.lineTo(pts[i]!, pts[i + 1]!); else s.moveTo(pts[i]!, pts[i + 1]!);
  s.closePath();
  const depth = t - bevel * 2;
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -depth / 2).rotateY(-HALF);
};
/** A cable or bent pipe through (x, y, z) triples. */
const cable = (pts: number[], r: number, seg = 18): THREE.BufferGeometry => {
  const v: THREE.Vector3[] = [];
  for (let i = 0; i < pts.length; i += 3) v.push(new THREE.Vector3(pts[i], pts[i + 1], pts[i + 2]));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), seg, r, 6);
};
class Helix extends THREE.Curve<THREE.Vector3> {
  constructor(private readonly R: number, private readonly z0: number, private readonly z1: number, private readonly turns: number) { super(); }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const a = t * this.turns * TAU;
    return target.set(Math.cos(a) * this.R, Math.sin(a) * this.R, this.z0 + (this.z1 - this.z0) * t);
  }
}
/** Wire wound round the barrel from z0 to z1. */
const coil = (R: number, r: number, z0: number, z1: number, turns: number): THREE.BufferGeometry => new THREE.TubeGeometry(new Helix(R, z0, z1, turns), Math.round(turns * 14), r, 5);
/** A pointed crystal lying along the barrel. */
const gem = (r: number, len: number): THREE.BufferGeometry => new THREE.OctahedronGeometry(r).scale(1, 1, len / (2 * r));

/** A raked pistol grip under the hand, with trigger and guard. `t` is how thick it is across. */
function grip(k: Kit, color: number, trigger = brass, t = 0.034): void {
  k.add(plate([0.022, 0.006, -0.03, 0.006, -0.062, -0.1, -0.05, -0.115, -0.012, -0.108, 0.012, -0.03], t, 0.006), color);
  for (let i = 0; i < 3; i++) k.add(box(t + 0.003, 0.004, 0.03), dark, 0, -0.045 - i * 0.02, -0.022 - i * 0.008, 0.3);
  k.add(new THREE.TorusGeometry(0.024, 0.0045, 6, 12, Math.PI).rotateZ(Math.PI).rotateY(HALF), dark, 0, -0.004, 0.042);
  k.add(box(0.008, 0.026, 0.008), trigger, 0, -0.016, 0.036, 0.3);
}

/** A round gauge on the side of a gun at x (side -1 is the left): face, bezel, needle. */
function dial(k: Kit, side: number, x: number, y: number, z: number, r: number, needle: number, turn: number): void {
  k.add(drum(r * 0.72, 0.03), brass, x - side * 0.014, y, z).add(drum(r, 0.012), cream, x, y, z);
  k.add(new THREE.TorusGeometry(r, r * 0.17, 6, 18).rotateY(HALF), brass, x + side * 0.006, y, z);
  for (let i = 0; i < 5; i++) { const a = -1.1 + i * 0.55; k.add(box(0.002, r * 0.2, r * 0.07), dark, x + side * 0.0065, y + Math.cos(a) * r * 0.76, z + Math.sin(a) * r * 0.76, a); }
  k.add(box(0.003, r * 0.8, r * 0.13), needle, x + side * 0.0075, y + Math.cos(turn) * r * 0.32, z + Math.sin(turn) * r * 0.32, turn);
  k.add(ball(r * 0.17), dark, x + side * 0.008, y, z);
}

function make(id: WeaponId, glow: number): THREE.Group {
  const k = new Kit();
  switch (id) {
    case 'portal': {
      // A home-made rift torch: an enamel flask wound with copper, a caged bulb at the back, a brass horn at the front, a tuning dial on the side.
      const y = 0.044, enamel = 0x3f7f7c;
      k.add(lathe([0, -0.078, 0.03, -0.074, 0.044, -0.056, 0.05, -0.03, 0.05, 0.1, 0.044, 0.126, 0.033, 0.15, 0.03, 0.19]), enamel, 0, y);
      k.add(tube(0.0525, 0.0525, 0.014), brass, 0, y, -0.034).add(tube(0.0525, 0.0525, 0.014), brass, 0, y, 0.102);
      k.add(coil(0.0555, 0.0055, -0.018, 0.088, 6), copper, 0, y);
      k.add(tube(0.0515, 0.0515, 0.02), tape, 0, y, -0.052);
      for (let i = 0; i < 3; i++) k.add(tube(0.041 - i * 0.003, 0.041 - i * 0.003, 0.005), dark, 0, y, 0.158 + i * 0.011);
      // The horn has a wall with two skins, so its mouth is a real hollow.
      k.add(lathe([0.03, 0.186, 0.035, 0.204, 0.048, 0.228, 0.07, 0.25, 0.08, 0.262]), brass, 0, y).add(lathe([0.08, 0.262, 0.074, 0.264, 0.062, 0.25, 0.04, 0.228, 0.024, 0.208]), 0xa8823f, 0, y);
      k.lit(ball(0.034, 1, 1, 0.5), glow, 0, y, 0.218).add(tube(0.005, 0.003, 0.05, 8), steel, 0, y, 0.25).lit(ball(0.011), glow, 0, y, 0.279);
      // The bulb, its socket and cage.
      const by = y + 0.108, bz = -0.036;
      k.add(new THREE.CylinderGeometry(0.02, 0.026, 0.034, 12), brass, 0, y + 0.06, bz).lit(ball(0.038), glow, 0, by, bz).lit(ball(0.0095), 0xffffff, -0.016, by + 0.016, bz + 0.02);
      k.add(new THREE.TorusGeometry(0.0435, 0.0028, 5, 22), steel, 0, by, bz).add(new THREE.TorusGeometry(0.0435, 0.0028, 5, 22), steel, 0, by, bz, 0, HALF).add(new THREE.TorusGeometry(0.0435, 0.0028, 5, 22), steel, 0, by, bz, HALF);
      k.add(new THREE.CylinderGeometry(0.008, 0.012, 0.012, 8), brass, 0, by + 0.047, bz);
      dial(k, -1, -0.066, y + 0.004, 0.04, 0.03, red, 0.7);
      k.add(drum(0.02, 0.022, 10), dark, 0.058, y, 0.04).add(drum(0.012, 0.008, 10), brass, 0.072, y, 0.04);
      k.add(cable([0.016, y + 0.058, bz + 0.012, 0.034, y + 0.088, 0.03, 0.032, y + 0.078, 0.11, 0.014, y + 0.036, 0.17], 0.0045), red);
      k.add(cable([-0.014, y + 0.058, bz + 0.012, -0.026, y + 0.096, 0.02, -0.022, y + 0.082, 0.1, -0.01, y + 0.04, 0.166], 0.0035), ink);
      k.add(new THREE.CylinderGeometry(0.004, 0.004, 0.022, 6), steel, 0, y + 0.058, 0.07, 0.5).add(ball(0.006), red, 0, y + 0.068, 0.076);
      grip(k, wood);
      for (const [gy, gz] of [[-0.05, -0.02], [-0.084, -0.031]] as const) k.add(box(0.038, 0.012, 0.058), tape, 0, gy, gz, 0.3);
      break;
    }
    case 'wrench': {
      // A big adjustable wrench with a rubber sleeve, still holding the last nut it met.
      k.add(rbox(0.018, 0.034, 0.37, 0.005), steel, 0, 0, 0.115).add(box(0.02, 0.014, 0.2), 0x6f7988, 0, 0, 0.19);
      k.add(rbox(0.03, 0.046, 0.15, 0.01), red, 0, 0, 0.0);
      for (let i = 0; i < 4; i++) k.add(box(0.032, 0.048, 0.007), 0x8a3229, 0, 0, -0.045 + i * 0.03);
      k.add(new THREE.TorusGeometry(0.017, 0.006, 6, 14).rotateY(HALF), steel, 0, 0, -0.086);
      k.add(plate([0.27, -0.02, 0.33, -0.058, 0.44, -0.066, 0.468, -0.046, 0.468, -0.022, 0.4, -0.022, 0.4, 0.022, 0.488, 0.022, 0.488, 0.05, 0.452, 0.074, 0.35, 0.066, 0.27, 0.02], 0.03, 0.005), steel);
      k.add(tube(0.019, 0.019, 0.034, 12), dark, 0, -0.046, 0.372);
      for (let i = 0; i < 4; i++) k.add(tube(0.0205, 0.0205, 0.003, 12), steel, 0, -0.046, 0.36 + i * 0.008);
      for (const s of [-1, 1]) k.lit(box(0.003, 0.011, 0.08), glow, s * 0.0155, 0.05, 0.4);
      k.add(drum(0.0225, 0.022, 6), brass, 0, 0, 0.44).add(drum(0.01, 0.024, 10), ink, 0, 0, 0.44);
      break;
    }
    case 'laser': {
      // The classic ray pistol: a teardrop shell, a needle barrel through a stack of cooling discs, a fin on its back.
      const y = 0.04, shell = 0xc8463c;
      k.add(lathe([0, -0.072, 0.024, -0.066, 0.042, -0.04, 0.048, -0.005, 0.044, 0.035, 0.032, 0.075, 0.02, 0.1, 0.014, 0.112]), shell, 0, y).add(ball(0.013), brass, 0, y, -0.076);
      k.add(tube(0.011, 0.009, 0.17, 10), steel, 0, y, 0.19);
      for (let i = 0; i < 4; i++) k.add(tube(0.037 - i * 0.005, 0.031 - i * 0.005, 0.009), i % 2 ? steel : cream, 0, y, 0.124 + i * 0.032);
      k.add(tube(0.014, 0.006, 0.03, 10), dark, 0, y, 0.268).lit(ball(0.015), glow, 0, y, 0.292).lit(ring(0.019, 0.004, 14), glow, 0, y, 0.257);
      for (const s of [-1, 1]) k.lit(ball(0.02, 0.5, 1, 1), glow, s * 0.041, y + 0.004, -0.008).add(new THREE.TorusGeometry(0.021, 0.0045, 6, 16).rotateY(HALF), brass, s * 0.0445, y + 0.004, -0.008);
      k.add(plate([-0.062, 0.03, 0.014, 0.04, -0.028, 0.064, -0.088, 0.088, -0.072, 0.05], 0.008, 0.002), cream, 0, y);
      k.add(box(0.004, 0.022, 0.004), dark, 0, y + 0.047, 0.124).add(ring(0.007, 0.002, 10), dark, 0, y + 0.064, 0.124);
      grip(k, dark, shell);
      k.add(cable([0, -0.108, -0.04, 0, -0.122, -0.07, 0, -0.07, -0.088, 0, y - 0.03, -0.058], 0.004), cream);
      break;
    }
    case 'arc': {
      // A pocket lightning machine: a capacitor jar on a boxy case, a wound barrel, a big top-load ring and a brass fork with a spark in it.
      const y = 0.04;
      k.add(rbox(0.07, 0.078, 0.15, 0.012), dark, 0, y, 0.025);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.add(box(0.004, 0.008, 0.07), steel, s * 0.0345, y + 0.018 - i * 0.016, 0.04);
      for (const s of [-1, 1]) for (const z of [-0.035, 0.085]) k.add(drum(0.005, 0.004, 8), steel, s * 0.036, y + 0.028, z);
      const jy = y + 0.045, jz = -0.005;
      k.add(new THREE.CylinderGeometry(0.03, 0.033, 0.012, 14), brass, 0, jy, jz).lit(new THREE.CylinderGeometry(0.026, 0.026, 0.076, 14), glow, 0, jy + 0.044, jz);
      k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 14), steel, 0, jy + 0.088, jz).add(ball(0.011), brass, 0, jy + 0.102, jz);
      for (const h of [0.026, 0.062]) k.add(new THREE.TorusGeometry(0.0265, 0.003, 5, 16).rotateX(HALF), steel, 0, jy + h, jz);
      for (let i = 0; i < 3; i++) k.add(tube(i % 2 ? 0.024 : 0.034, i % 2 ? 0.024 : 0.034, 0.012), cream, 0, y, 0.108 + i * 0.013);
      k.add(tube(0.013, 0.013, 0.17, 10), dark, 0, y, 0.22).add(coil(0.019, 0.004, 0.15, 0.285, 9), copper, 0, y);
      k.add(ring(0.04, 0.013, 22), steel, 0, y, 0.305);
      for (const s of [-1, 1]) k.add(cable([s * 0.04, y, 0.305, s * 0.047, y, 0.35, s * 0.032, y, 0.395, s * 0.013, y, 0.426], 0.005, 12), brass).add(ball(0.008), brass, s * 0.013, y, 0.426);
      k.lit(ball(0.012), glow, 0, y, 0.43).lit(gem(0.006, 0.05), glow, 0, y + 0.02, 0.428, -1.1).lit(gem(0.005, 0.04), glow, 0.004, y - 0.018, 0.432, 0.9);
      k.add(cable([0, jy + 0.1, jz, 0, jy + 0.118, 0.045, 0, y + 0.085, 0.1, 0, y + 0.03, 0.128], 0.004), red);
      k.add(drum(0.022, 0.012), brass, 0.041, y, -0.02).add(box(0.004, 0.007, 0.036), steel, 0.049, y, -0.006).add(drum(0.006, 0.022, 8), wood, 0.06, y, 0.01);
      grip(k, wood);
      break;
    }
    case 'scatter': {
      // Seven mismatched pipes clamped together on a scrap receiver, with embers in the mouths.
      const y = 0.047, rust = 0xa45a3c, pipes = [steel, dark, rust, steel, brass, dark, 0x6f7988];
      for (let i = 0; i < 7; i++) {
        const a = (i / 6) * TAU, r = i === 6 ? 0 : 0.037, len = 0.25 + ((i * 5) % 4) * 0.024, x = Math.cos(a) * r, py = y + Math.sin(a) * r;
        k.add(tube(0.0175, 0.0175, len, 10), pipes[i]!, x, py, 0.09 + len / 2);
        if (i % 3) k.add(tube(0.012, 0.012, 0.004, 10), ink, x, py, 0.091 + len); else k.lit(tube(0.012, 0.012, 0.004, 10), glow, x, py, 0.091 + len);
      }
      for (const z of [0.15, 0.3]) k.add(ring(0.057, 0.006, 20), dark, 0, y, z).add(box(0.022, 0.012, 0.016), steel, 0, y + 0.063, z).add(drum(0.004, 0.03, 6), brass, 0, y + 0.063, z);
      k.add(rbox(0.09, 0.094, 0.13, 0.01), dark, 0, y, 0.03).add(rbox(0.072, 0.012, 0.11, 0.004), rust, 0, y + 0.05, 0.03);
      for (const s of [-1, 1]) for (const z of [-0.012, 0.072]) k.add(new THREE.CylinderGeometry(0.005, 0.005, 0.005, 8), steel, s * 0.026, y + 0.058, z);
      for (const s of [-1, 1]) k.lit(box(0.004, 0.012, 0.085), glow, s * 0.0455, y - 0.01, 0.035);
      k.add(box(0.006, 0.014, 0.05), steel, 0.048, y + 0.024, 0.0, 0.3);
      k.add(box(0.03, 0.012, 0.006), steel, 0, y + 0.062, -0.012).add(new THREE.CylinderGeometry(0.003, 0.003, 0.034, 6), brass, 0, y + 0.082, 0.3, 0.35);
      k.add(rbox(0.06, 0.034, 0.1, 0.01), wood, 0, y - 0.072, 0.2);
      for (let i = 0; i < 3; i++) k.add(box(0.062, 0.004, 0.008), 0x6e4b2e, 0, y - 0.06, 0.175 + i * 0.025);
      k.add(plate([0.03, 0.004, -0.045, 0.004, -0.1, -0.055, -0.09, -0.125, -0.04, -0.118, 0.008, -0.035], 0.044, 0.008), wood);
      for (const [gy, gz] of [[-0.062, -0.05], [-0.092, -0.064]] as const) k.add(box(0.048, 0.014, 0.058), tape, 0, gy, gz, 0.55);
      k.add(new THREE.TorusGeometry(0.024, 0.0045, 6, 12, Math.PI).rotateZ(Math.PI).rotateY(HALF), dark, 0, -0.004, 0.046).add(box(0.008, 0.026, 0.008), brass, 0, -0.016, 0.04, 0.3);
      break;
    }
    case 'goo': {
      // A squirt cannon: a glowing tank on top, a bellows barrel, a funnel mouth that drips.
      const y = 0.042, green = 0x4f7a3a;
      k.add(lathe([0, -0.058, 0.03, -0.055, 0.04, -0.035, 0.044, 0, 0.044, 0.12, 0.04, 0.15, 0.048, 0.185, 0.068, 0.226]), green, 0, y).add(lathe([0.068, 0.226, 0.06, 0.228, 0.04, 0.19, 0.028, 0.16]), 0x3c5e2c, 0, y);
      k.add(ring(0.066, 0.009, 22), rubber, 0, y, 0.227);
      for (let i = 0; i < 4; i++) k.add(ring(0.045, 0.008, 18), dark, 0, y, 0.012 + i * 0.027);
      k.lit(ball(0.04, 1, 1, 0.4), glow, 0, y, 0.196).lit(ball(0.017, 1, 1.3, 1), glow, 0.012, y - 0.07, 0.228).lit(ball(0.009, 1, 1.5, 1), glow, 0.012, y - 0.104, 0.228).lit(ball(0.012, 1, 1.2, 1), glow, -0.03, y - 0.062, 0.228);
      const ty = y + 0.12, tz = 0.03;
      k.add(new THREE.CylinderGeometry(0.03, 0.038, 0.03, 14), brass, 0, y + 0.05, tz).lit(ball(0.064, 1, 0.94, 1), glow, 0, ty, tz);
      k.add(new THREE.TorusGeometry(0.0645, 0.005, 6, 24).rotateX(HALF), steel, 0, ty - 0.012, tz).add(new THREE.CylinderGeometry(0.022, 0.026, 0.018, 12), steel, 0, ty + 0.064, tz).add(ball(0.011), red, 0, ty + 0.078, tz);
      k.lit(ball(0.014), 0xffffff, -0.032, ty + 0.03, tz + 0.036).lit(ball(0.007), 0xffffff, -0.012, ty + 0.046, tz + 0.036).lit(ball(0.009), 0xffffff, 0.03, ty + 0.012, tz + 0.05);
      k.add(cable([0.03, y + 0.058, tz - 0.01, 0.076, y + 0.07, -0.005, 0.072, y + 0.02, -0.04, 0.034, y, -0.048], 0.007), cream);
      dial(k, -1, -0.054, y + 0.004, 0.11, 0.024, red, -0.5);
      k.add(box(0.012, 0.03, 0.012), dark, 0, y - 0.05, 0.085).add(tube(0.006, 0.006, 0.11, 8), steel, 0, y - 0.06, 0.135).add(drum(0.011, 0.062, 10), red, 0, y - 0.06, 0.19);
      grip(k, dark, 0x6b9a4c);
      break;
    }
    case 'freeze': {
      // A cold gun: a gas bottle on a slim white body, a wide dish with a crystal in it, icicles hanging off the cold end.
      const y = 0.04, white = 0xdfe9f2, blue = 0x4a7dff;
      k.add(lathe([0, -0.06, 0.022, -0.056, 0.03, -0.04, 0.03, 0.15, 0.026, 0.166]), white, 0, y);
      for (const z of [-0.012, 0.085]) k.add(tube(0.0315, 0.0315, 0.012), blue, 0, y, z);
      for (let i = 0; i < 3; i++) k.add(tube(0.037, 0.037, 0.004), steel, 0, y, -0.03 - i * 0.009);
      k.add(lathe([0.026, 0.16, 0.04, 0.186, 0.066, 0.222, 0.09, 0.25]), white, 0, y).add(lathe([0.09, 0.25, 0.084, 0.252, 0.06, 0.226, 0.034, 0.192, 0.01, 0.176]), 0xa8d8f0, 0, y).add(ring(0.089, 0.004, 26), steel, 0, y, 0.251);
      k.lit(gem(0.02, 0.1), glow, 0, y, 0.226);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; k.lit(gem(0.009, 0.045), glow, Math.cos(a) * 0.03, y + Math.sin(a) * 0.03, 0.214, -Math.sin(a) * 0.5, Math.cos(a) * 0.5); }
      const cy = y + 0.062;
      k.add(new THREE.CapsuleGeometry(0.025, 0.07, 4, 12).rotateX(HALF), blue, 0, cy, 0.03);
      for (const z of [0.004, 0.056]) k.add(ring(0.0262, 0.004, 16), steel, 0, cy, z);
      k.add(tube(0.008, 0.008, 0.022, 8), steel, 0, cy, 0.092).add(drum(0.012, 0.006, 8), red, 0.012, cy, 0.096);
      k.add(cable([0, cy, 0.1, 0, cy + 0.008, 0.126, 0, y + 0.046, 0.15, 0, y + 0.028, 0.156], 0.005), steel);
      k.add(ball(0.02, 1.1, 0.5, 1.6), 0xffffff, 0, cy + 0.022, 0.02).add(ball(0.013, 1, 0.6, 1.2), 0xffffff, 0.006, cy + 0.022, 0.058);
      k.add(coil(0.036, 0.004, 0.1, 0.152, 4), steel, 0, y);
      for (const [x, z, h] of [[0, 0.246, 0.055], [0.036, 0.24, 0.032], [-0.032, 0.243, 0.04], [0, 0.125, 0.03], [0.006, 0.062, 0.02]] as const) {
        const hang = z > 0.2 ? Math.sqrt(0.088 * 0.088 - x * x) : 0.03;
        k.add(new THREE.ConeGeometry(h * 0.2, h, 6).rotateX(Math.PI), 0xffffff, x, y - hang - h / 2 + 0.004, z);
      }
      k.add(box(0.004, 0.018, 0.072), steel, -0.0305, y, 0.036).lit(box(0.005, 0.008, 0.05), glow, -0.031, y, 0.03);
      grip(k, 0x2f4a8a, steel);
      break;
    }
    case 'shrinkray': {
      // Big at the back, tiny at the front: a fat ball with a lens, and a needle inside a cage of rings that get smaller and smaller.
      const y = 0.042, violet = 0x5a4fb0, lilac = 0x8f84d8;
      k.add(ball(0.05), violet, 0, y, -0.005).add(ring(0.0505, 0.005, 24), brass, 0, y, -0.005);
      k.add(tube(0.03, 0.035, 0.02), dark, 0, y, -0.052).lit(ball(0.028, 1, 1, 0.6), glow, 0, y, -0.064);
      k.add(lathe([0.03, 0.02, 0.05, 0.03, 0.08, 0.05]), lilac, 0, y).add(lathe([0.08, 0.05, 0.074, 0.052, 0.046, 0.034, 0.02, 0.03]), violet, 0, y);
      k.add(lathe([0.03, 0.03, 0.024, 0.07, 0.012, 0.2, 0.005, 0.36, 0, 0.366]), dark, 0, y);
      const R = (z: number): number => 0.074 - 0.15 * (z - 0.05);
      for (let i = 0; i < 4; i++) { const z = 0.095 + i * 0.075; k.lit(ring(R(z), 0.0065 - i * 0.001, 24), glow, 0, y, z); }
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + HALF, c = Math.cos(a), s = Math.sin(a); k.add(cable([c * R(0.05), y + s * R(0.05), 0.05, c * R(0.345), y + s * R(0.345), 0.345], 0.003, 4), steel); }
      k.lit(ball(0.011), glow, 0, y, 0.372);
      k.add(plate([-0.05, 0.035, 0.02, 0.04, -0.018, 0.078, -0.072, 0.09], 0.008, 0.002), lilac, 0, y);
      // Its two knobs make the same joke.
      k.add(drum(0.027, 0.016), brass, -0.054, y, -0.005).add(drum(0.016, 0.022, 10), dark, -0.056, y, -0.005).add(drum(0.009, 0.012, 10), brass, 0.053, y, -0.005);
      grip(k, dark, lilac);
      break;
    }
    case 'rocket': {
      // A stovepipe of tin cans taped end to end, the next can already sitting in the mouth with its fuse lit.
      const y = 0.08, olive = 0x6d7a4a, tin = 0xaab3bd;
      k.add(tube(0.058, 0.058, 0.17), olive, 0, y, -0.055).add(tube(0.062, 0.062, 0.19), tin, 0, y, 0.125).add(tube(0.058, 0.058, 0.18), olive, 0, y, 0.31);
      for (const z of [-0.14, 0.03, 0.22, 0.398]) k.add(ring(0.062, 0.006, 22), dark, 0, y, z);
      for (const z of [-0.1, -0.07, -0.04, -0.01, 0.26, 0.29, 0.32, 0.35]) k.add(ring(0.058, 0.003, 20), 0x56613a, 0, y, z);
      k.add(tube(0.0628, 0.0628, 0.11), cream, 0, y, 0.125).add(tube(0.0636, 0.0636, 0.034), red, 0, y, 0.125);
      k.add(lathe([0.058, -0.14, 0.066, -0.172, 0.086, -0.204]), dark, 0, y).add(lathe([0.086, -0.204, 0.08, -0.206, 0.05, -0.15]), ink, 0, y);
      k.add(tube(0.052, 0.052, 0.004), ink, 0, y, 0.397);
      k.add(tube(0.044, 0.044, 0.075), tin, 0, y, 0.425).add(tube(0.0448, 0.0448, 0.03), red, 0, y, 0.432).add(tube(0.044, 0.016, 0.03), red, 0, y, 0.477).lit(ball(0.014), glow, 0, y, 0.497);
      k.add(tube(0.0605, 0.0605, 0.03), tape, 0, y, -0.002).add(tube(0.0605, 0.0605, 0.024), tape, 0, y, 0.265);
      // A wire frame to aim through, and a bead at the mouth.
      const sx = -0.03, sy = y + 0.1, sz = 0.13;
      k.add(box(0.005, 0.045, 0.005), dark, sx, y + 0.07, sz).add(box(0.05, 0.004, 0.004), dark, sx, sy + 0.022, sz).add(box(0.05, 0.004, 0.004), dark, sx, sy - 0.022, sz).add(box(0.004, 0.048, 0.004), dark, sx - 0.024, sy, sz).add(box(0.004, 0.048, 0.004), dark, sx + 0.024, sy, sz);
      k.add(box(0.05, 0.002, 0.002), red, sx, sy, sz).add(box(0.002, 0.044, 0.002), red, sx, sy, sz).add(box(0.004, 0.018, 0.004), dark, 0, y + 0.07, 0.385);
      k.add(rbox(0.036, 0.03, 0.09, 0.006), dark, 0, y - 0.068, 0.0).add(rbox(0.03, 0.02, 0.04, 0.006), dark, 0, y - 0.064, 0.22);
      grip(k, wood);
      k.add(new THREE.CylinderGeometry(0.015, 0.017, 0.09, 10), wood, 0, y - 0.118, 0.22).add(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 10), dark, 0, y - 0.076, 0.22);
      k.add(box(0.014, 0.014, 0.02), dark, 0, y + 0.064, -0.1).lit(ball(0.008), glow, 0, y + 0.074, -0.1);
      break;
    }
  }
  const g = k.build();
  g.rotation.x = HALF;
  const out = new THREE.Group();
  out.add(g);
  return out;
}

const weapons = new Map<string, THREE.Group>(), shots = new Map<string, THREE.Object3D>();

/**
 * A hand-sized model of each weapon, built barrel-forward (+z, top +y) and then turned so the barrel
 * runs along -y: parented to a character's grip it points wherever the forearm points.
 * `glow` is the colour of its lit parts (each player's portal colour for the portal gun).
 * Each call returns its own group, but copies of one weapon share geometry and materials: never dispose or recolour them.
 */
export function buildWeapon(id: WeaponId, glow: number): THREE.Group {
  const key = `${id}:${glow}`;
  let model = weapons.get(key);
  if (!model) weapons.set(key, (model = make(id, glow)));
  return model.clone();
}

function makeShot(id: WeaponId, color: number): THREE.Object3D {
  const k = new Kit(), white = 0xffffff;
  switch (id) {
    case 'portal':
      // A seed of the whirlpool: a bright core inside two crossed hoops, shedding motes.
      k.lit(ball(0.085), color).lit(ball(0.045), white, 0, 0, 0.06);
      k.lit(new THREE.TorusGeometry(0.2, 0.024, 6, 24), color, 0, 0, 0, 0.5, 0.25).lit(new THREE.TorusGeometry(0.14, 0.018, 6, 20), white, 0, 0, 0, -0.45, -0.6);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.4; k.lit(ball(0.034, 1.9, 0.75, 0.75), color, Math.cos(a) * 0.115, Math.sin(a) * 0.115, 0, 0, 0, a + 1.15); }
      k.lit(ball(0.04), color, 0.07, 0.05, -0.2).lit(ball(0.028), white, -0.06, -0.04, -0.3).lit(ball(0.018), color, 0.02, 0.06, -0.39);
      // Crackle: three little forks of lightning standing off the core.
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + 1.1, c = Math.cos(a), s = Math.sin(a), pts: number[] = [];
        for (let j = 0; j <= 4; j++) { const r = 0.07 + j * 0.05, w = (j % 2 ? 1 : -1) * 0.028 * (j ? 1 : 0); pts.push(c * r - s * w, s * r + c * w, -0.02 * j); }
        k.lit(cable(pts, 0.009), i ? white : color);
      }
      break;
    case 'wrench':
      // Nothing flies: just the sweep of the swing.
      {
        const edge: number[] = [], n = 9;
        for (let i = 0; i <= n; i++) { const a = (i / n - 0.5) * 1.9; edge.push(Math.cos(a) * 0.42 - 0.3, Math.sin(a) * 0.42); }
        for (let i = n; i >= 0; i--) { const a = (i / n - 0.5) * 1.9; edge.push(Math.cos(a) * 0.42 - 0.3 - 0.11 * Math.cos(a * 1.6), Math.sin(a) * 0.42); }
        k.lit(plate(edge, 0.03, 0).rotateZ(HALF), white).lit(plate(edge, 0.012, 0).rotateZ(HALF).scale(0.86, 1, 0.86), color, 0, 0.022, -0.06);
      }
      break;
    case 'laser':
      // A white-hot bolt in a sleeve of colour.
      k.lit(lathe([0, -0.34, 0.016, -0.2, 0.024, 0.16, 0, 0.3], 10), white).lit(lathe([0, -0.2, 0.04, -0.06, 0.05, 0.08, 0.03, 0.17, 0, 0.21], 12), color);
      break;
    case 'arc':
      // A scrap of lightning.
      {
        // Two zigzags crossed at right angles, so it reads as a bolt from the side and from above.
        const zig = [-0.38, -0.05, -0.1, 0.03, -0.15, -0.045, 0.12, 0.035, 0.07, -0.04, 0.38, 0.03];
        for (let i = 0; i + 3 < zig.length; i += 2) {
          const z0 = zig[i]!, y0 = zig[i + 1]!, dz = zig[i + 2]! - z0, dy = zig[i + 3]! - y0, len = Math.hypot(dz, dy), last = i + 4 === zig.length;
          k.lit(tube(0.03, last ? 0.003 : 0.03, len, 4), color, 0, y0 + dy / 2, z0 + dz / 2, Math.atan2(-dy, dz));
          k.lit(tube(0.014, last ? 0.002 : 0.014, len * 0.8, 4), white, y0 * 0.8 + dy * 0.4, 0, z0 * 0.8 + dz * 0.4 + 0.04, 0, Math.atan2(dy, dz));
          if (i) k.lit(gem(0.036, 0.09), color, 0, y0, z0);
        }
      }
      break;
    case 'scatter':
      // A hot bolt from the scrap bin.
      k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 6).rotateX(HALF), steel).add(new THREE.CylinderGeometry(0.058, 0.058, 0.04, 6).rotateX(HALF), 0x6f7988, 0, 0, 0.085);
      k.lit(tube(0.004, 0.034, 0.2, 8), color, 0, 0, -0.17);
      break;
    case 'goo':
      // A wobbling gob with two drops in tow.
      k.add(ball(0.13, 1, 0.92, 1.15), color).add(ball(0.075), color, 0.03, 0.02, -0.17).add(ball(0.042), color, -0.02, -0.01, -0.29);
      k.lit(ball(0.035, 1.3, 0.7, 1), white, -0.05, 0.075, 0.06);
      break;
    case 'freeze':
      // A shard of ice with splinters round it.
      k.lit(gem(0.075, 0.56), color).lit(gem(0.034, 0.32), white, 0, 0, 0.15);
      for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; k.lit(gem(0.022, 0.2), white, Math.cos(a) * 0.075, Math.sin(a) * 0.075, -0.1, Math.sin(a) * 0.35, -Math.cos(a) * 0.35); }
      break;
    case 'shrinkray':
      // Rings that get smaller as they go.
      k.lit(ring(0.17, 0.022, 20), color, 0, 0, -0.16).lit(ring(0.115, 0.018, 18), color, 0, 0, 0).lit(ring(0.068, 0.014, 16), color, 0, 0, 0.13).lit(ball(0.035), white, 0, 0, 0.22);
      break;
    case 'rocket':
      // A tin can with a nose cone, three fins and a flame.
      k.add(tube(0.085, 0.085, 0.26, 14), 0xaab3bd).add(tube(0.087, 0.087, 0.1, 14), red, 0, 0, 0.02).add(tube(0.087, 0.087, 0.02, 14), cream, 0, 0, 0.02);
      k.add(tube(0.085, 0.012, 0.13, 14), red, 0, 0, 0.195).add(ring(0.085, 0.008, 16), dark, 0, 0, -0.13).add(ring(0.085, 0.008, 16), dark, 0, 0, 0.13);
      for (let i = 0; i < 3; i++) k.add(plate([-0.2, 0.07, -0.06, 0.07, -0.13, 0.17, -0.23, 0.19], 0.012, 0.003), cream, 0, 0, 0, 0, 0, (i / 3) * TAU);
      k.lit(tube(0.01, 0.075, 0.22, 10), color, 0, 0, -0.24).lit(tube(0.005, 0.04, 0.14, 8), 0xfff1a8, 0, 0, -0.21);
      break;
  }
  return k.build();
}

/**
 * A small model of what each weapon fires, flying along +z (aim it with `lookAt` at where it is heading).
 * Copies share geometry and materials: take them out of the scene when the shot lands, but never dispose them.
 */
export function buildShot(id: WeaponId, color: number): THREE.Object3D {
  const key = `${id}:${color}`;
  let model = shots.get(key);
  if (!model) shots.set(key, (model = makeShot(id, color)));
  return model.clone();
}
