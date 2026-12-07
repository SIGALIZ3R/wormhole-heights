import * as THREE from 'three';
import type { NpcKind } from '../sim/npc';
import type { VehicleKind } from '../sim/vehicles';
import { C } from '../world/palette';
import { toonInstanced } from './toon';

type V3 = [number, number, number];
interface Opt { r?: V3; s?: V3 | number; glow?: boolean; tint?: boolean }

const O: V3 = [0, 0, 0];
const H = Math.PI / 2;
const TAU = Math.PI * 2;
// Worn, slightly greyed colours shared by the models.
const RUST = 0x8a4a2e, CHROME = 0xc9d0d8, TYRE = 0x2a2833, PRIMER = 0x8fa9a3, MUSTARD = 0xd4ae4c, LEATHER = 0x8c5a3c, CREAM = 0xf1ead2, TAPE = 0xb8bcc2, W = 0xffffff;

const paint = toonInstanced();
paint.vertexColors = true;
const glowPaint = new THREE.MeshBasicMaterial({ vertexColors: true });
const tintPaint = (color: number): THREE.MeshToonMaterial => {
  const mat = toonInstanced();
  mat.vertexColors = true;
  mat.color.setHex(color);
  return mat;
};
const glassMats = new Map<string, THREE.Material>();

/** A see-through pane: canopy, windscreen, helmet. Positioned by baking the transform into `geo`. */
function pane(target: THREE.Object3D, geo: THREE.BufferGeometry, color: number = C.glass, opacity = 0.35): void {
  const key = `${color}:${opacity}`;
  let mat = glassMats.get(key);
  if (!mat) glassMats.set(key, (mat = new THREE.MeshToonMaterial({ color, transparent: true, opacity })));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noInk = true;
  target.add(mesh);
}

const sph = (r: number, w = 24, h = 16): THREE.BufferGeometry => new THREE.SphereGeometry(r, w, h);
const lid = (r: number, open = 0.45): THREE.BufferGeometry => new THREE.SphereGeometry(r, 20, 8, 0, TAU, 0, Math.PI * open);
const cap = (r: number, len: number): THREE.BufferGeometry => new THREE.CapsuleGeometry(r, len, 6, 16);
const cyl = (rt: number, rb: number, h: number, seg = 24): THREE.BufferGeometry => new THREE.CylinderGeometry(rt, rb, h, seg);
const tor = (R: number, r: number, arc = TAU): THREE.BufferGeometry => new THREE.TorusGeometry(R, r, 10, 36, arc);

/** Spins the profile [radius, y, ...] (bottom to top) around the y axis; `smooth` runs a spline through it first. */
function lathe(pts: number[], smooth = false, seg = 36, from = 0, arc = TAU): THREE.BufferGeometry {
  let v: THREE.Vector2[] = [];
  for (let i = 0; i < pts.length; i += 2) v.push(new THREE.Vector2(pts[i]!, pts[i + 1]!));
  if (smooth) v = new THREE.SplineCurve(v).getPoints(v.length * 5).map((p) => p.setX(Math.max(0, p.x)));
  return new THREE.LatheGeometry(v, seg, from, arc);
}

/** A closed outline through [x, y, ...] with every corner rounded by up to `k`. */
function outline(pts: number[], k: number): THREE.Shape {
  const n = pts.length / 2, s = new THREE.Shape();
  const at = (i: number): THREE.Vector2 => new THREE.Vector2(pts[(i % n) * 2]!, pts[(i % n) * 2 + 1]!);
  for (let i = 0; i < n; i++) {
    const b = at(i), toA = at(i + n - 1).sub(b), toC = at(i + 1).sub(b);
    const p = b.clone().add(toA.setLength(Math.min(k, toA.length() / 2))), q = b.clone().add(toC.setLength(Math.min(k, toC.length() / 2)));
    if (i === 0) s.moveTo(p.x, p.y); else s.lineTo(p.x, p.y);
    s.quadraticCurveTo(b.x, b.y, q.x, q.y);
  }
  s.closePath();
  return s;
}

/** Extrudes a shape to `depth` along z, centred, with soft edges. */
function ext(shape: THREE.Shape, depth: number, bevel = 0.03): THREE.BufferGeometry {
  const b = Math.min(bevel, depth / 2 - 0.002);
  return new THREE.ExtrudeGeometry(shape, { depth: depth - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 8 }).translate(0, 0, b - depth / 2);
}
/** A side profile drawn as [z, y] and given a width along x. */
const side = (shape: THREE.Shape, width: number, bevel?: number): THREE.BufferGeometry => ext(shape, width, bevel).rotateY(-H);
/** A plan drawn as [x, z] and given a thickness along y. */
const flat = (shape: THREE.Shape, thick: number, bevel?: number): THREE.BufferGeometry => ext(shape, thick, bevel).rotateX(H);
/** A box with rounded corners and edges. */
function rbox(w: number, h: number, d: number, r = 0.05): THREE.BufferGeometry {
  const e = Math.min(r, w / 4, h / 4, d / 2 - 0.002), x = w / 2, y = h / 2;
  return ext(outline([-x, -y, x, -y, x, y, -x, y], e * 2), d, e);
}
const ring = (n: number, fn: (sin: number, cos: number, i: number, a: number) => void, from = 0): void => {
  for (let i = 0; i < n; i++) { const a = from + (i * TAU) / n; fn(Math.sin(a), Math.cos(a), i, a); }
};

const mat4 = new THREE.Matrix4();
const tmpColor = new THREE.Color();

/** Collects coloured parts and bakes them into one vertex-coloured mesh per material, so detail costs triangles, not draw calls. */
class Kit {
  private parts: { geo: THREE.BufferGeometry; color: number; mode: 0 | 1 | 2 }[] = [];

  /** Tinted parts use `color` as a shade multiplied into the rig's tint; pass W for the plain tint. */
  add(geo: THREE.BufferGeometry, color: number, p: V3 = O, o: Opt = {}): this {
    const s = o.s ?? 1;
    mat4.compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r ?? O))), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
    this.parts.push({ geo: geo.applyMatrix4(mat4), color, mode: o.tint ? 2 : o.glow ? 1 : 0 });
    return this;
  }

  /** A round pipe through [x, y, z, ...] with closed ends. */
  tube(pts: number[], r: number, color: number, o: Opt = {}): this {
    const v: THREE.Vector3[] = [];
    for (let i = 0; i < pts.length; i += 3) v.push(new THREE.Vector3(pts[i]!, pts[i + 1]!, pts[i + 2]!));
    this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), v.length * 6, r, 10), color, O, o);
    for (const e of [v[0]!, v[v.length - 1]!]) this.add(sph(r, 10, 8), color, [e.x, e.y, e.z], o);
    return this;
  }

  /** Adds the baked meshes to `target` and empties the kit. Tinted parts need `tintMat`. */
  bake<T extends THREE.Object3D>(target: T, tintMat?: THREE.Material): T {
    for (const mode of [0, 1, 2] as const) {
      const list = this.parts.filter((p) => p.mode === mode);
      if (!list.length) continue;
      const geos = list.map((p) => (p.geo.index ? p.geo.toNonIndexed() : p.geo));
      const count = geos.reduce((n, g) => n + g.getAttribute('position').count, 0);
      const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3);
      let at = 0;
      geos.forEach((g, i) => {
        pos.set(g.getAttribute('position').array, at * 3);
        nor.set(g.getAttribute('normal').array, at * 3);
        tmpColor.setHex(list[i]!.color);
        for (let k = 0, n = g.getAttribute('position').count; k < n; k++, at++) tmpColor.toArray(col, at * 3);
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      target.add(new THREE.Mesh(geo, mode === 2 ? tintMat ?? paint : mode === 1 ? glowPaint : paint));
    }
    this.parts = [];
    return target;
  }
}

export interface VehicleRig { root: THREE.Group; spin: THREE.Object3D[]; legs: THREE.Object3D[]; beam?: THREE.Mesh }

/** Unlockable saucer colours: [hull, trim]. */
export const PAINTS: Record<string, [number, number]> = { default: [0xa9cf5a, 0xe8894a], sunset: [0xe8894a, 0xe07aa8], void: [0x2b2d5c, C.portal] };

/** A pickup wheel turning about x; one of the four has lost its hubcap. */
function wheel(hubcap: boolean): THREE.Group {
  const k = new Kit();
  k.add(lathe([0.27, -0.16, 0.44, -0.16, 0.48, -0.1, 0.48, 0.1, 0.44, 0.16, 0.27, 0.16]), TYRE, O, { r: [0, 0, H] });
  k.add(cyl(0.28, 0.28, 0.28), C.metalDark, O, { r: [0, 0, H] });
  for (const s of [-1, 1]) {
    k.add(lathe(hubcap ? [0.27, 0, 0.24, 0.04, 0.1, 0.065, 0, 0.07] : [0.2, 0, 0.18, 0.03, 0, 0.035]), hubcap ? CHROME : RUST, [s * 0.14, 0, 0], { r: [0, 0, -s * H] });
    ring(5, (sin, cos) => k.add(sph(0.03, 8, 6), hubcap ? C.metalDark : C.black, [s * (hubcap ? 0.195 : 0.17), sin * 0.14, cos * 0.14]));
  }
  return k.bake(new THREE.Group());
}

/** The Rustbucket: an 80s pickup with its roof cut back to a hoop, one wrong door and a bed full of junk. */
function buildCar(root: THREE.Group, spin: THREE.Object3D[]): void {
  const k = new Kit(), BODY = 0xc45f45;
  k.add(rbox(1.5, 0.22, 3.7, 0.08), C.metalDark, [0, 0.45, 0]); // chassis
  k.add(side(outline([-0.76, 0.5, 2, 0.5, 2, 1, 1.75, 1.2, 1, 1.27, -0.76, 1.27], 0.14), 1.7, 0.1), BODY); // nose and cab
  k.add(rbox(0.55, 0.12, 0.55, 0.05), C.metalDark, [0, 1.25, 1.42], { r: [0.07, 0, 0] }); // bonnet scoop
  // Cab: bench, dash, wheel, windscreen frame, and a rear hoop that still carries the roof rack.
  k.add(rbox(1.5, 0.04, 1.5, 0.01), C.black, [0, 1.27, 0.15]);
  k.add(rbox(1.5, 0.55, 0.16, 0.07), LEATHER, [0, 1.52, -0.5], { r: [-0.1, 0, 0] });
  k.add(rbox(1.5, 0.16, 0.26, 0.06), C.metalDark, [0, 1.34, 0.9]);
  k.add(tor(0.17, 0.025), C.black, [0.45, 1.52, 0.7], { r: [-0.45, 0, 0] });
  k.tube([0.45, 1.52, 0.7, 0.45, 1.36, 0.9], 0.025, C.metalDark);
  for (const s of [-1, 1]) k.tube([s * 0.8, 1.25, 1, s * 0.74, 2, 0.82], 0.045, BODY);
  k.tube([-0.74, 2, 0.82, 0.74, 2, 0.82], 0.045, BODY);
  k.tube([-0.3, 1.32, 1.0, 0.25, 1.5, 0.96], 0.014, C.black); // wiper
  k.add(rbox(1.7, 0.32, 0.12, 0.04), BODY, [0, 1.41, -0.7]);
  for (const s of [-1, 1]) k.add(rbox(0.12, 0.52, 0.12, 0.04), BODY, [s * 0.79, 1.8, -0.7]);
  k.add(rbox(1.8, 0.1, 0.62, 0.05), BODY, [0, 2.06, -0.5]);
  // Body panels: the wrong door, handles, a wing mirror, rust.
  k.add(rbox(0.05, 0.66, 1.15, 0.02), PRIMER, [0.86, 0.9, 0.2]);
  for (const s of [-1, 1]) k.add(cap(0.02, 0.1), CHROME, [s * 0.89, 1.05, -0.2], { r: [H, 0, 0] });
  k.tube([0.85, 1.3, 0.95, 1.08, 1.42, 0.95], 0.02, C.metalDark);
  k.add(rbox(0.05, 0.2, 0.15, 0.02), CHROME, [1.1, 1.48, 0.95]);
  for (const [x, y, z, sx, sy, sz] of [[-0.85, 0.75, 0.45, 0.04, 0.2, 0.32], [-0.86, 1.0, -1.7, 0.04, 0.14, 0.2], [0.4, 1.19, 1.7, 0.26, 0.03, 0.18], [0.86, 0.72, -1.0, 0.04, 0.12, 0.26]] as number[][]) k.add(sph(1, 12, 8), RUST, [x!, y!, z!], { s: [sx!, sy!, sz!] });
  // Bed with its mustard tailgate.
  k.add(rbox(1.6, 0.1, 1.32, 0.03), C.metalDark, [0, 0.62, -1.38]);
  for (const s of [-1, 1]) k.add(rbox(0.12, 0.64, 1.32, 0.05), BODY, [s * 0.8, 0.93, -1.38]);
  k.add(rbox(1.72, 0.6, 0.12, 0.05), MUSTARD, [0, 0.93, -2]);
  k.add(cap(0.02, 0.2), CHROME, [0, 1.05, -2.07], { r: [0, 0, H] });
  for (const s of [-1, 1]) for (const z of [1.25, -1.25]) k.add(tor(0.56, 0.09, Math.PI).rotateY(H), s < 0 && z < 0 ? PRIMER : BODY, [s * 0.95, 0.48, z], { s: [1.7, 1, 1] }); // wheel arches
  // Front: grille, mismatched lamps (one taped), crooked bumper, plate.
  k.add(rbox(1.0, 0.3, 0.08, 0.03), C.black, [0, 0.93, 1.98]);
  for (let i = 0; i < 4; i++) k.add(cap(0.016, 0.9), CHROME, [0, 0.83 + i * 0.065, 2.025], { r: [0, 0, H] });
  for (const s of [-1, 1]) {
    k.add(cyl(0.17, 0.17, 0.08), CHROME, [s * 0.66, 0.95, 1.99], { r: [H, 0, 0] });
    k.add(sph(0.14), s > 0 ? C.yellow : 0xfff3c4, [s * 0.66, 0.95, 2.02], { s: [1, 1, 0.4], glow: true });
    k.add(rbox(0.16, 0.07, 0.05, 0.02), C.tangerine, [s * 0.66, 0.7, 2.0], { glow: true });
    k.add(rbox(0.14, 0.26, 0.06, 0.02), C.red, [s * 0.72, 0.95, -2.06], { glow: true });
  }
  k.add(rbox(0.36, 0.05, 0.02, 0.005), TAPE, [-0.66, 0.95, 2.08], { r: [0, 0, 0.6] });
  k.add(cap(0.09, 1.9), CHROME, [0, 0.52, 2.08], { r: [0, 0, H + 0.035] });
  k.add(rbox(0.42, 0.2, 0.03, 0.01), CREAM, [0.05, 0.55, 2.18], { r: [0, 0, 0.1] });
  k.add(cap(0.08, 1.9), CHROME, [0, 0.52, -2.1], { r: [0, 0, H] });
  k.add(rbox(0.42, 0.2, 0.03, 0.01), CREAM, [-0.4, 0.75, -2.07]);
  k.add(sph(0.06, 10, 8), CHROME, [0, 0.56, -2.24]); // tow ball
  // Exhaust stack up the back of the cab.
  k.tube([-0.6, 0.42, -0.3, -0.98, 0.45, -0.58, -1.01, 0.9, -0.72, -1.01, 2.2, -0.72], 0.06, C.metalDark);
  k.add(cyl(0.085, 0.07, 0.22, 16), TYRE, [-1.01, 2.26, -0.72], { r: [0, 0, 0.12] });
  // Roof rack: a rolled rug, a suitcase and an aerial made of whatever was in the kitchen.
  for (const s of [-1, 1]) {
    for (const z of [-0.74, -0.26]) k.add(cyl(0.02, 0.02, 0.14, 8), CHROME, [s * 0.8, 2.17, z]);
    k.tube([s * 0.8, 2.24, -0.78, s * 0.8, 2.24, -0.22], 0.02, CHROME);
  }
  for (const z of [-0.74, -0.26]) k.tube([-0.84, 2.24, z, 0.84, 2.24, z], 0.02, CHROME);
  k.add(cap(0.11, 0.95), 0x8a6fae, [0.05, 2.37, -0.64], { r: [0, 0, H] });
  for (const x of [-0.25, 0.35]) k.add(tor(0.115, 0.015).rotateY(H), LEATHER, [x, 2.37, -0.64]);
  k.add(rbox(0.5, 0.2, 0.3, 0.04), LEATHER, [-0.3, 2.36, -0.36], { r: [0, 0.15, 0] });
  k.add(rbox(0.52, 0.03, 0.06, 0.01), MUSTARD, [-0.3, 2.47, -0.36], { r: [0, 0.15, 0] });
  k.tube([0.66, 2.1, -0.3, 0.66, 2.55, -0.3], 0.018, C.metalDark);
  const coil: number[] = [];
  for (let i = 0; i <= 28; i++) coil.push(0.66 + Math.sin(i * 0.9) * 0.07, 2.55 + i * 0.013, -0.3 + Math.cos(i * 0.9) * 0.07);
  k.tube(coil, 0.012, CHROME);
  k.add(lathe([0.02, 0, 0.12, 0.03, 0.19, 0.1, 0.21, 0.18]), CHROME, [0.66, 2.9, -0.3], { r: [0.3, 0, -0.2] }); // colander dish
  k.add(sph(0.06, 12, 8), C.lime, [0.63, 3.08, -0.24], { glow: true });
  // Junk in the bed: barrel, crate with a glowing canister, spare tyre, fallen cone, bent pipe.
  k.add(lathe([0, 0, 0.26, 0, 0.28, 0.05, 0.28, 0.6, 0.26, 0.65, 0, 0.65]), 0x4f9c98, [-0.4, 0.67, -1.08]);
  for (const y of [0.85, 1.14]) k.add(tor(0.285, 0.018).rotateX(H), C.metalDark, [-0.4, y, -1.08]);
  k.add(rbox(0.5, 0.42, 0.5, 0.02), C.wood, [0.4, 0.88, -1.05], { r: [0, 0.2, 0] });
  for (const y of [0.78, 0.98]) k.add(rbox(0.53, 0.04, 0.53, 0.01), C.woodDark, [0.4, y, -1.05], { r: [0, 0.2, 0] });
  k.add(cap(0.08, 0.22), C.lime, [0.4, 1.18, -1.05], { r: [0, 0.5, H], glow: true });
  for (const s of [-1, 1]) k.add(cyl(0.09, 0.09, 0.05, 16), C.metalDark, [0.4 + s * 0.16 * Math.cos(0.5), 1.18, -1.05 - s * 0.16 * Math.sin(0.5)], { r: [0, 0.5, H] });
  k.add(tor(0.27, 0.12).rotateX(H), TYRE, [-0.35, 0.79, -1.66]);
  k.add(cyl(0.03, 0.15, 0.45, 16), C.tangerine, [0.38, 0.82, -1.68], { r: [0, 0.4, H - 0.1] });
  k.add(cyl(0.085, 0.105, 0.08, 16), CREAM, [0.38, 0.82, -1.68], { r: [0, 0.4, H - 0.1] });
  k.tube([-0.05, 0.7, -1.3, 0, 1.55, -1.45, 0.14, 1.72, -1.72], 0.035, C.metal);
  k.bake(root);
  pane(root, new THREE.BoxGeometry(1.44, 0.72, 0.025).rotateX(-0.235).translate(0, 1.63, 0.91));
  pane(root, new THREE.BoxGeometry(1.46, 0.5, 0.025).translate(0, 1.8, -0.7));
  let n = 0;
  for (const s of [-1, 1]) for (const z of [1.25, -1.25]) {
    const w = wheel(n++ !== 2);
    w.position.set(s * 0.92, 0.48, z);
    spin.push(w);
    root.add(w);
  }
}

/** The hoverboard: a tapered deck over two glowing lift pads, with swept tail fins and a thruster. */
function buildBoard(root: THREE.Group): void {
  const k = new Kit(), DECK = 0xd9618f, POD = 0x2f9a96;
  const plan = (w: number, l: number): THREE.Shape => outline([0, 0.92 * l, 0.24 * w, 0.62 * l, 0.3 * w, 0.1 * l, 0.28 * w, -0.55 * l, 0.2 * w, -0.85 * l, -0.2 * w, -0.85 * l, -0.28 * w, -0.55 * l, -0.3 * w, 0.1 * l, -0.24 * w, 0.62 * l], 0.2);
  k.add(flat(plan(1, 1), 0.08, 0.03), DECK, [0, 0.38, 0]);
  k.add(flat(plan(0.8, 0.9), 0.05, 0.02), C.metalDark, [0, 0.335, -0.02]);
  k.add(flat(plan(0.78, 0.74), 0.012, 0.004), TYRE, [0, 0.424, -0.08]); // grip tape
  for (const z of [0.25, -0.35]) for (const s of [-1, 1]) k.add(rbox(0.2, 0.006, 0.045, 0.002), C.yellow, [s * 0.075, 0.431, z], { r: [0, s * 0.5, 0] });
  for (const z of [0.5, -0.5]) {
    k.add(lathe([0.1, 0, 0.24, 0, 0.28, 0.05, 0.25, 0.11, 0.1, 0.12]), POD, [0, 0.2, z]);
    k.add(cyl(0.2, 0.22, 0.04), C.portal, [0, 0.195, z], { glow: true });
    k.add(tor(0.27, 0.015).rotateX(H), CHROME, [0, 0.255, z]);
  }
  for (const s of [-1, 1]) {
    k.add(side(outline([-0.9, 0, -0.45, 0, -0.82, 0.3, -0.98, 0.32], 0.05), 0.035, 0.012), POD, [s * 0.2, 0.41, 0], { r: [0, 0, -s * 0.4] });
    k.tube([s * 0.3, 0.38, 0.12, s * 0.285, 0.38, -0.5], 0.016, C.lime, { glow: true });
  }
  k.add(cyl(0.07, 0.09, 0.16, 16), C.metalDark, [0, 0.36, -0.9], { r: [H, 0, 0] });
  k.add(cyl(0.06, 0.06, 0.02, 16), C.tangerine, [0, 0.36, -0.985], { r: [H, 0, 0], glow: true });
  k.add(rbox(0.2, 0.07, 0.16, 0.02), C.metal, [0, 0.455, -0.7]); // battery pack
  k.add(sph(0.02, 8, 6), C.red, [0.06, 0.495, -0.7], { glow: true });
  k.tube([-0.07, 0.47, -0.62, -0.14, 0.5, -0.5, -0.1, 0.43, -0.4], 0.01, C.black);
  k.add(sph(0.035, 10, 8), C.portalCore, [0, 0.385, 0.9], { glow: true });
  k.bake(root);
}

/** The glorp: a lumpy six-legged grazer with drowsy eye stalks, a buck tooth and a well-used saddle. */
function buildGlorp(root: THREE.Group, legs: THREE.Object3D[]): void {
  const k = new Kit(), HIDE = 0x7d5fc4, DARK = 0x6549ab, BELLY = 0xb9a3e6, GUM = 0xe88bb5;
  k.add(sph(0.9, 32, 20), HIDE, [0, 1.05, 0], { s: [1, 0.8, 1.35] });
  k.add(sph(0.84, 28, 16), BELLY, [0, 0.9, 0.03], { s: [0.95, 0.7, 1.25] });
  k.add(sph(0.42), HIDE, [0, 1.48, 0.62], { s: [1.25, 0.7, 1] }); // shoulder hump
  k.add(sph(0.5), HIDE, [0, 1.28, -0.85], { s: [1.1, 0.9, 1] }); // rump
  for (const [a, b, r] of [[1.3, 0.2, 0.13], [1.9, 0.5, 0.1], [2.4, 0.1, 0.14], [-1.2, 0.35, 0.12], [-1.8, 0.1, 0.1], [-2.5, 0.45, 0.13], [0.6, 0.55, 0.09], [-0.5, 0.6, 0.08], [3.1, 0.6, 0.11]] as number[][]) {
    k.add(sph(r!, 12, 8), DARK, [0.88 * Math.cos(b!) * Math.sin(a!), 1.05 + 0.7 * Math.sin(b!), 1.19 * Math.cos(b!) * Math.cos(a!)], { s: [1, 0.7, 1] }); // warts
  }
  // Head: jowls, soft snout, a mouth that has given up, one tooth.
  k.add(sph(0.5, 28, 18), HIDE, [0, 1.35, 1.25]);
  for (const s of [-1, 1]) {
    k.add(sph(0.3), HIDE, [s * 0.24, 1.14, 1.48]);
    k.add(sph(0.14, 14, 10), GUM, [s * 0.5, 1.52, 1.05], { r: [0, 0, -s * 0.7], s: [0.35, 1.1, 0.8] }); // ears
    k.add(sph(0.045, 10, 8), C.black, [s * 0.11, 1.27, 1.95], { s: [1, 1.3, 0.5] });
    k.tube([s * 0.2, 1.75, 1.25, s * 0.3, 2.0, 1.3, s * 0.38, 2.2, 1.38], 0.05, HIDE);
    k.add(sph(0.16), C.white, [s * 0.4, 2.28, 1.4]);
    k.add(sph(0.065, 12, 8), C.black, [s * 0.42, 2.26, 1.54]);
    k.add(lid(0.172), HIDE, [s * 0.4, 2.28, 1.4], { r: [0.35, 0, -s * 0.2] });
  }
  k.add(sph(0.3), GUM, [0, 1.2, 1.68], { s: [1.3, 0.8, 1] });
  k.tube([-0.3, 1.1, 1.62, 0, 1.0, 1.82, 0.3, 1.1, 1.62], 0.022, C.black);
  k.add(rbox(0.09, 0.1, 0.04, 0.015), C.white, [0.07, 0.97, 1.8]);
  for (let i = 0; i < 4; i++) k.add(sph(0.09 - i * 0.012, 10, 8), DARK, [0, 1.78 - i * 0.05, 1.0 - i * 0.07 + (i ? 0 : 0.02)]); // neck nubs
  for (let i = 0; i < 7; i++) k.add(sph(0.2 - i * 0.022, 14, 10), i === 6 ? GUM : HIDE, [0, 1.2 + i * i * 0.028, -1.25 - i * 0.15 + i * i * 0.008], { s: i === 6 ? 1.9 : 1 }); // tail
  // Tack: blanket, saddle, girth, stirrups, saddlebag and bedroll.
  k.add(new THREE.SphereGeometry(0.925, 32, 10, 0, TAU, 0, 0.66), 0xe08a4a, [0, 1.05, -0.1], { s: [1, 0.8, 1.2] });
  k.add(sph(0.3), LEATHER, [0, 1.78, -0.15], { s: [1.3, 0.35, 2.2] });
  k.add(sph(0.25), LEATHER, [0, 1.86, -0.8], { s: [1.3, 0.6, 0.35] });
  k.add(cap(0.05, 0.12), LEATHER, [0, 1.9, 0.48], { r: [0.3, 0, 0] });
  k.add(sph(0.07, 12, 8), CHROME, [0, 2.0, 0.51]);
  k.add(tor(0.72, 0.035), LEATHER, [0, 1.05, 0.25], { s: [1.24, 1, 1] });
  for (const s of [-1, 1]) {
    k.tube([s * 0.78, 1.45, 0.25, s * 0.9, 0.98, 0.25], 0.02, LEATHER);
    k.add(tor(0.08, 0.018).rotateY(H), CHROME, [s * 0.9, 0.9, 0.25]);
  }
  k.add(rbox(0.16, 0.3, 0.4, 0.05), LEATHER, [-0.8, 1.3, -0.5], { r: [0, 0, -0.25] });
  k.add(rbox(0.17, 0.12, 0.42, 0.03), 0x6e452e, [-0.84, 1.4, -0.5], { r: [0, 0, -0.25] });
  k.add(cap(0.1, 0.55), 0x4f9c98, [0, 1.84, -1.0], { r: [0, 0, H] });
  for (const x of [-0.18, 0.18]) k.add(tor(0.105, 0.015).rotateY(H), LEATHER, [x, 1.84, -1.0]);
  k.bake(root);
  for (const s of [-1, 1]) for (const z of [0.8, 0, -0.8]) {
    const lk = new Kit();
    lk.add(sph(0.2, 16, 12), HIDE, [0, 0, 0], { s: [1, 1.2, 1.1] });
    lk.add(cap(0.135, 0.36), HIDE, [0, -0.32, 0]);
    lk.add(tor(0.13, 0.03).rotateX(H), DARK, [0, -0.5, 0]); // ankle wrinkle
    lk.add(sph(0.2, 16, 12), GUM, [0, -0.64, 0.05], { s: [1.1, 0.6, 1.3] });
    for (const t of [-1, 0, 1]) lk.add(sph(0.055, 10, 8), CREAM, [t * 0.11, -0.7, 0.27 - Math.abs(t) * 0.04]);
    const leg = lk.bake(new THREE.Group());
    leg.position.set(s * 0.65, 0.75, z);
    legs.push(leg);
    root.add(leg);
  }
}

/** The saucer: a squat home-built disc of mismatched panels with a bubble canopy, three odd feet and a strapped-on thruster. */
function buildSaucer(root: THREE.Group, hull: number, trim: number): THREE.Mesh {
  const k = new Kit();
  k.add(lathe([0.3, 0.2, 0.8, 0.24, 1.4, 0.42, 1.8, 0.64, 1.9, 0.76, 1.82, 0.88, 1.4, 1.0, 1.1, 1.07, 1.0, 1.08], true, 56), hull);
  k.add(tor(1.89, 0.07).rotateX(H), trim, [0, 0.76, 0]);
  // Replacement panels that never got painted to match.
  const top = [1.78, 0.905, 1.4, 1.014, 1.14, 1.076], under = [0.85, 0.232, 1.4, 0.4, 1.74, 0.59];
  for (const [from, arc, color, up] of [[0.5, 0.7, PRIMER, 1], [2.6, 0.5, trim, 1], [4.3, 0.9, RUST, 1], [1.4, 0.8, PRIMER, 0], [3.7, 0.6, CREAM, 0]] as number[][]) k.add(lathe(up ? top : under, false, 10, from, arc), color!);
  ring(30, (sin, cos) => k.add(sph(0.028, 8, 6), C.metalDark, [sin * 1.62, 0.955, cos * 1.62]));
  ring(18, (sin, cos) => k.add(sph(0.028, 8, 6), C.metalDark, [sin * 1.2, 1.065, cos * 1.2]));
  ring(22, (sin, cos) => k.add(sph(0.028, 8, 6), C.metalDark, [sin * 1.58, 0.5, cos * 1.58]));
  ring(10, (sin, cos, i) => {
    k.add(sph(0.1, 12, 8), CHROME, [sin * 1.9, 0.76, cos * 1.9]);
    k.add(sph(0.075, 12, 8), i % 2 ? C.portal : C.yellow, [sin * 1.96, 0.76, cos * 1.96], { glow: true });
  }, 0.314);
  // Belly emitter for the tractor beam.
  k.add(lathe([0, 0.1, 0.22, 0.1, 0.3, 0.14, 0.34, 0.22, 0.3, 0.27]), C.metalDark);
  k.add(sph(0.2), C.portal, [0, 0.1, 0], { s: [1, 0.3, 1], glow: true });
  k.add(tor(0.3, 0.02).rotateX(H), CHROME, [0, 0.14, 0]);
  // Three feet; the third is a block of wood.
  ring(3, (sin, cos, i) => {
    k.tube([sin * 0.9, 0.36, cos * 0.9, sin * 1.25, 0.1, cos * 1.25], 0.05, C.metal);
    k.add(sph(0.075, 10, 8), C.metalDark, [sin * 0.9, 0.36, cos * 0.9]);
    if (i < 2) k.add(cyl(0.18, 0.24, 0.07), C.metalDark, [sin * 1.27, 0.035, cos * 1.27]);
    else k.add(rbox(0.3, 0.12, 0.3, 0.02), C.wood, [sin * 1.27, 0.06, cos * 1.27], { r: [0, 0.4, 0] });
  }, Math.PI / 3);
  // Cockpit under the bubble.
  k.add(cyl(1.0, 1.0, 0.04, 36), C.black, [0, 1.085, 0]);
  k.add(tor(1.08, 0.06).rotateX(H), CHROME, [0, 1.08, 0]);
  k.add(tor(1.085, 0.022, Math.PI).rotateY(H), CHROME, [0, 1.08, 0], { s: [1, 1.25, 1] });
  k.add(rbox(1.3, 0.5, 0.14, 0.06), LEATHER, [0, 1.36, -0.44], { r: [-0.12, 0, 0] });
  k.add(rbox(1.1, 0.22, 0.28, 0.08), C.metalDark, [0, 1.2, 0.72]);
  [C.red, C.yellow, C.portal].forEach((c, i) => k.add(sph(0.035, 10, 8), c, [-0.35 + i * 0.12, 1.32, 0.7], { glow: true }));
  k.tube([0.45, 1.3, 0.68, 0.45, 1.48, 0.6], 0.02, CHROME);
  k.add(sph(0.05, 12, 8), C.red, [0.45, 1.5, 0.59]);
  k.add(cyl(0.05, 0.04, 0.09, 12), CREAM, [0.05, 1.355, 0.74]); // mug
  // Bolted on: car headlamps, an outboard thruster under a fin, a gas bottle, a TV aerial, tape.
  for (const s of [-1, 1]) {
    k.add(cyl(0.13, 0.15, 0.14, 16), CHROME, [s * 0.5, 1.02, 1.5], { r: [H - 0.25, 0, 0] });
    k.add(sph(0.11, 14, 8), 0xfff3c4, [s * 0.5, 1.035, 1.57], { s: [1, 1, 0.4], r: [-0.25, 0, 0], glow: true });
  }
  k.add(side(outline([-1.88, 0.8, -1.15, 1.0, -1.55, 1.6, -1.98, 1.7], 0.07), 0.07, 0.025), trim);
  k.add(rbox(0.3, 0.14, 0.3, 0.04), C.metalDark, [0, 0.9, -1.75]);
  k.add(cyl(0.2, 0.28, 0.5, 20), C.metalDark, [0, 0.86, -2.0], { r: [H, 0, 0] });
  k.add(tor(0.24, 0.025), CHROME, [0, 0.86, -2.02]);
  k.add(cyl(0.24, 0.24, 0.02, 20), C.tangerine, [0, 0.86, -2.245], { r: [H, 0, 0], glow: true });
  k.add(cap(0.14, 0.42), CREAM, [-1.22, 1.14, -0.55], { r: [H, 0.3, 0] });
  for (const d of [-0.14, 0.14]) k.add(tor(0.145, 0.016), LEATHER, [-1.22 + Math.sin(0.3) * d, 1.14, -0.55 + Math.cos(0.3) * d], { r: [0, 0.3, 0] });
  k.tube([-1.12, 1.14, -0.22, -1.0, 1.25, -0.05, -1.08, 1.08, 0.1], 0.02, C.red);
  k.tube([1.25, 1.02, -0.7, 1.25, 1.75, -0.7, 1.32, 1.95, -0.74], 0.018, C.metalDark);
  [0.5, 0.36, 0.22].forEach((len, i) => k.add(cap(0.012, len), CHROME, [1.25, 1.4 + i * 0.16, -0.7], { r: [H, 0.5, 0] }));
  for (const a of [0.6, -0.6]) k.add(rbox(0.4, 0.016, 0.08, 0.004).rotateY(a), TAPE, [1.5, 0.995, 0.2], { r: [0, 0, -0.28] });
  k.bake(root);
  pane(root, new THREE.SphereGeometry(1.06, 40, 16, 0, TAU, 0, H).scale(1, 1.25, 1).translate(0, 1.08, 0), 0xa9dfe8, 0.34);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 2.2, 1, 24, 1, true), new THREE.MeshBasicMaterial({ color: C.portal, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  beam.userData.noInk = true;
  beam.visible = false;
  root.add(beam);
  return beam;
}

/** All four rides are this game's own designs, built in code. Forward is +z, y = 0 is ground contact. */
export function buildVehicle(kind: VehicleKind, paint = 'default'): VehicleRig {
  const [hullColor, trimColor] = PAINTS[paint] ?? PAINTS.default!;
  const root = new THREE.Group();
  const spin: THREE.Object3D[] = [];
  const legs: THREE.Object3D[] = [];
  let beam: THREE.Mesh | undefined;
  if (kind === 'car') buildCar(root, spin);
  else if (kind === 'board') buildBoard(root);
  else if (kind === 'glorp') buildGlorp(root, legs);
  else beam = buildSaucer(root, hullColor, trimColor);
  return { root, spin, legs, beam };
}

export interface NpcRig { root: THREE.Group; inner: THREE.Group; legs: THREE.Object3D[]; tint: THREE.MeshToonMaterial[] }

/** A swinging part (leg, arm) hung from its pivot. */
function hang(parent: THREE.Object3D, k: Kit, x: number, y: number, mat: THREE.Material, lean = 0): THREE.Group {
  const g = k.bake(new THREE.Group(), mat);
  g.position.set(x, y, 0);
  g.rotation.z = lean;
  parent.add(g);
  return g;
}

/** Townsfolk: build, height, skin, hair, legwear and one personal detail all follow from the clothes colour. */
function buildHuman(inner: THREE.Group, legs: THREE.Object3D[], color: number, mat: THREE.Material): void {
  let h = Math.imul(color ^ (color >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 13), 0x45d9f3b);
  h = (h ^ (h >>> 16)) >>> 0;
  const pick = (shift: number, n: number): number => (h >>> shift) % n;
  const build = pick(3, 3), style = pick(18, 5), extra = pick(22, 5), skirt = pick(26, 3) === 0;
  const skin = [0xe8b796, 0xc68c62, 0x8d5a3b, 0xf2cdb0][pick(11, 4)]!;
  const hair = [C.woodDark, C.black, 0xb5651d, 0xd9c27a, C.hair, 0x5a3a5e][pick(14, 6)]!;
  const cloth = [0x4a4f63, 0x6b5a45, 0x39506b, 0x2f2f3a][pick(28, 4)]!;
  const chest = [0.175, 0.215, 0.285][build]!, shoulder = [0.2, 0.19, 0.26][build]!;
  const fig = new THREE.Group();
  fig.scale.setScalar([0.94, 1, 1.05][pick(7, 3)]!);
  inner.add(fig);
  const k = new Kit();
  const torso = [[0, 0.7, 0.17, 0.72, 0.18, 0.9, 0.17, 1.1, 0.2, 1.24, 0.12, 1.32, 0.06, 1.34], [0, 0.68, 0.26, 0.72, 0.29, 0.86, 0.22, 1.08, 0.19, 1.24, 0.11, 1.32, 0.06, 1.34], [0, 0.7, 0.24, 0.72, 0.3, 0.92, 0.29, 1.1, 0.26, 1.24, 0.13, 1.32, 0.06, 1.34]][build]!;
  k.add(lathe(torso, true), W, O, { s: [1, 1, 0.72], tint: true });
  k.add(tor(0.065, 0.018).rotateX(H), 0xd0d0d0, [0, 1.33, 0], { tint: true }); // collar
  if (skirt) k.add(lathe([0.25, 0.44, 0.2, 0.74, 0.16, 0.8]), 0xb0b0b0, O, { s: [1, 1, 0.8], tint: true });
  else k.add(tor(chest + 0.02, 0.02).rotateX(H), C.black, [0, 0.76, 0], { s: [1, 1, 0.72] }); // belt
  // Head and face.
  k.add(cyl(0.055, 0.06, 0.12, 12), skin, [0, 1.36, 0]);
  k.add(sph(0.19), skin, [0, 1.5, 0], { s: [0.95, 1.12, 0.95] });
  k.add(sph(0.03, 10, 8), skin, [0, 1.485, 0.185], { s: [0.8, 1, 1.3] });
  k.add(cap(0.007, 0.06), 0x6b3a3a, [0.01, 1.415, 0.166], { r: [0, 0, H + (pick(5, 3) - 1) * 0.12] });
  for (const s of [-1, 1]) {
    k.add(sph(0.055, 14, 10), C.white, [s * 0.07, 1.52, 0.15], { s: [1, 1, 0.6] });
    k.add(sph(0.015, 8, 6), C.black, [s * 0.065, 1.518, 0.175]);
    k.add(cap(0.008, 0.05), hair, [s * 0.07, 1.588, 0.158], { r: [0, 0, H + s * (pick(9, 3) - 1) * 0.25] });
    k.add(sph(0.04, 10, 8), skin, [s * 0.18, 1.5, 0], { s: [0.5, 1, 0.8] });
  }
  if (style === 0) { // balding, with a comb-over that fools nobody
    for (const s of [-1, 1]) k.add(sph(0.075, 12, 8), hair, [s * 0.15, 1.53, -0.06]);
    k.add(sph(0.1, 12, 8), hair, [0, 1.5, -0.14], { s: [1.4, 0.9, 0.6] });
    k.tube([-0.15, 1.6, -0.02, 0, 1.72, 0, 0.14, 1.63, 0], 0.012, hair);
  } else {
    k.add(lid(0.197, 0.5), hair, [0, 1.5, -0.012], { s: [0.97, 1.14, 0.97], r: [-0.6, 0, 0] });
    if (style === 2) { for (const s of [-1, 1]) k.add(sph(0.1, 12, 8), hair, [s * 0.15, 1.44, -0.05], { s: [0.6, 1.5, 1] }); k.add(sph(0.16, 14, 10), hair, [0, 1.44, -0.11], { s: [1.1, 1.2, 0.6] }); }
    if (style === 3) k.add(sph(0.09, 14, 10), hair, [0, 1.74, -0.08]);
    if (style === 4) k.add(sph(0.1, 14, 10), hair, [0, 1.69, 0.08], { s: [1.3, 0.75, 1] });
  }
  if (extra === 1) { for (const s of [-1, 1]) k.add(tor(0.052, 0.008), C.black, [s * 0.07, 1.52, 0.185]); k.add(cap(0.006, 0.03), C.black, [0, 1.525, 0.19], { r: [0, 0, H] }); }
  if (extra === 2) k.add(cap(0.02, 0.07), hair, [0, 1.447, 0.178], { r: [0, 0, H] });
  if (extra === 3) k.add(rbox(0.055, 0.3, 0.02, 0.008), 0x8c2f39, [0, 1.13, chest * 0.72 + 0.012]);
  k.bake(fig, mat);
  for (const s of [-1, 1]) {
    const lk = new Kit();
    lk.add(cap(skirt ? 0.055 : 0.075, 0.5), skirt ? skin : cloth, [0, -0.35, 0]);
    lk.add(sph(0.1, 14, 10), skirt ? 0x8c2f39 : C.black, [0, -0.72, 0.05], { s: [0.9, 0.55, 1.5] });
    legs.push(hang(fig, lk, s * 0.1, 0.775, mat));
  }
  for (const s of [1, -1]) { // right arm first so arms swing against the legs
    const ak = new Kit();
    ak.add(sph(0.07, 12, 8), W, O, { tint: true });
    ak.add(cap(0.055, 0.2), W, [0, -0.14, 0], { tint: true });
    ak.add(cap(0.042, 0.2), skin, [0, -0.38, 0]);
    ak.add(sph(0.055, 12, 8), skin, [0, -0.54, 0]);
    if (extra === 3 && s > 0) { ak.add(cyl(0.045, 0.035, 0.09, 12), CREAM, [0, -0.6, 0.07]); ak.add(tor(0.025, 0.008).rotateY(H), CREAM, [0, -0.6, 0.12]); }
    if (extra === 4 && s < 0) { ak.add(rbox(0.08, 0.2, 0.26, 0.03), LEATHER, [0, -0.72, 0]); ak.add(tor(0.07, 0.01).rotateY(H), LEATHER, [0, -0.6, 0]); }
    legs.push(hang(fig, ak, s * (shoulder + 0.04), 1.24, mat, s * 0.1));
  }
}

/** Alien visitors: gumdrop tourists with three eyes on stalks, tentacle arms and a camera they never use. */
function buildAlien(inner: THREE.Group, legs: THREE.Object3D[], mat: THREE.Material): void {
  const k = new Kit();
  k.add(lathe([0, 0.13, 0.3, 0.16, 0.41, 0.4, 0.37, 0.7, 0.3, 0.95, 0.2, 1.1, 0, 1.17], true), W, O, { tint: true });
  k.add(sph(0.3), CREAM, [0, 0.48, 0.13], { s: [1, 1.05, 1] }); // belly
  for (const [a, y, r] of [[2.4, 0.8, 0.07], [3.3, 0.6, 0.09], [3.9, 0.9, 0.06], [2.9, 0.35, 0.07], [3.6, 1.0, 0.05]] as number[][]) k.add(sph(r!, 10, 8), 0xa8a8a8, [Math.sin(a!) * 0.35, y!, Math.cos(a!) * 0.35], { s: [1, 1, 0.6], r: [0, a!, 0], tint: true });
  k.tube([0, 1.08, 0.08, 0, 1.3, 0.13], 0.05, W, { tint: true });
  k.add(sph(0.15), C.white, [0, 1.41, 0.15]);
  k.add(sph(0.06, 12, 8), C.black, [0, 1.4, 0.275]);
  k.add(lid(0.16, 0.4), 0xc4c4c4, [0, 1.41, 0.15], { r: [0.3, 0, 0], tint: true });
  for (const s of [-1, 1]) {
    k.tube([s * 0.15, 1.02, 0.05, s * 0.3, 1.24, 0.1], 0.035, W, { tint: true });
    k.add(sph(0.085, 14, 10), C.white, [s * 0.33, 1.3, 0.12]);
    k.add(sph(0.035, 10, 8), C.black, [s * 0.335, 1.295, 0.19]);
    k.tube([s * 0.37, 0.62, 0, s * 0.52, 0.47, 0.08, s * 0.5, 0.3, 0.2, s * 0.42, 0.28, 0.27], 0.042, 0xd8d8d8, { tint: true });
  }
  k.tube([-0.2, 0.86, 0.3, 0, 0.82, 0.365, 0.2, 0.84, 0.3], 0.014, C.black);
  k.add(rbox(0.05, 0.05, 0.02, 0.008), C.white, [-0.08, 0.8, 0.355]);
  k.tube([0, 1.08, -0.1, 0, 1.36, -0.24, 0, 1.5, -0.2], 0.014, 0xc4c4c4, { tint: true });
  k.add(sph(0.055, 12, 8), C.yellow, [0, 1.52, -0.19], { glow: true });
  // Tourist kit.
  k.add(tor(0.31, 0.012).rotateX(H), C.black, [0, 0.82, 0.02], { r: [0.45, 0, 0] });
  k.add(rbox(0.17, 0.11, 0.08, 0.02), C.metalDark, [0, 0.66, 0.4]);
  k.add(cyl(0.04, 0.045, 0.05, 14), CHROME, [0, 0.66, 0.45], { r: [H, 0, 0] });
  k.add(sph(0.012, 6, 4), C.red, [0.06, 0.7, 0.44], { glow: true });
  k.bake(inner, mat);
  for (const s of [-1, 1]) {
    const lk = new Kit().add(sph(0.14, 14, 10), 0xc4c4c4, [0, -0.152, 0.06], { s: [1, 0.7, 1.4], tint: true });
    legs.push(hang(inner, lk, s * 0.2, 0.25, mat));
  }
}

/** Rogue robots: a patched barrel on a ball wheel, one angry visor, a claw on one arm and a saw on the other. */
function buildRobot(inner: THREE.Group, legs: THREE.Object3D[], mat: THREE.Material): void {
  const k = new Kit(), MID = 0xbcbcbc, LOW = 0x8e8e8e, PIT = 0x666666;
  k.add(sph(0.3), TYRE, [0, 0.3, 0]);
  k.add(tor(0.3, 0.025).rotateY(H), C.black, [0, 0.3, 0]);
  k.add(lathe([0.33, 0.3, 0.46, 0.42, 0.5, 0.56, 0.47, 0.63]), LOW, O, { tint: true });
  k.add(lathe([0.3, 0.6, 0.46, 0.62, 0.5, 0.78, 0.5, 1.2, 0.44, 1.4, 0.26, 1.48], true), W, O, { tint: true });
  for (const y of [0.72, 1.3]) k.add(tor(y < 1 ? 0.495 : 0.48, 0.02).rotateX(H), LOW, [0, y, 0], { tint: true });
  k.add(cyl(0.2, 0.26, 0.1), PIT, [0, 1.5, 0], { tint: true });
  k.add(lathe([0.3, 1.52, 0.36, 1.58, 0.36, 1.72, 0.28, 1.84, 0, 1.88], true), MID, O, { tint: true });
  k.add(new THREE.CylinderGeometry(0.372, 0.372, 0.1, 24, 1, true, -0.95, 1.9), C.red, [0, 1.68, 0], { glow: true });
  k.add(sph(0.04, 10, 8), C.yellow, [0.07, 1.68, 0.365], { glow: true });
  k.add(rbox(0.56, 0.07, 0.14, 0.02), PIT, [0, 1.76, 0.3], { r: [0.3, 0, 0], tint: true }); // brow
  for (let i = 0; i < 3; i++) k.add(rbox(0.2 - i * 0.04, 0.014, 0.02, 0.004), C.black, [0, 1.6 - i * 0.03, 0.345 - i * 0.012]);
  k.tube([0.2, 1.8, 0, 0.22, 2.05, 0, 0.3, 2.15, -0.05], 0.014, PIT, { tint: true });
  k.add(sph(0.045, 10, 8), C.red, [0.31, 2.17, -0.055], { glow: true });
  // Chest: access panel, vents, warning badge, status lights, a wire that should not be loose.
  k.add(rbox(0.42, 0.34, 0.05, 0.03), LOW, [0, 1.04, 0.485], { tint: true });
  for (let i = 0; i < 3; i++) k.add(cap(0.012, 0.16), C.black, [-0.08, 0.96 + i * 0.05, 0.512], { r: [0, 0, H] });
  k.add(rbox(0.12, 0.09, 0.02, 0.008), C.yellow, [0.11, 0.98, 0.512]);
  k.add(rbox(0.13, 0.02, 0.022, 0.004), C.black, [0.11, 0.98, 0.513], { r: [0, 0, 0.6] });
  [C.red, C.red, C.yellow].forEach((c, i) => k.add(sph(0.018, 8, 6), c, [-0.14 + i * 0.05, 1.15, 0.512], { glow: true }));
  k.tube([-0.3, 0.84, 0.41, -0.4, 0.62, 0.5, -0.36, 0.46, 0.48], 0.012, 0xb8423f);
  k.add(rbox(0.22, 0.18, 0.03, 0.01), RUST, [0.39, 1.25, 0.3], { r: [0, 0.92, 0] }); // riveted patch
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as number[][]) k.add(sph(0.014, 6, 4), C.metalDark, [0.39 + dx! * 0.085 * Math.cos(0.92) + 0.016, 1.25 + dy! * 0.065, 0.3 - dx! * 0.085 * Math.sin(0.92) + 0.012]);
  k.bake(inner, mat);
  for (const s of [-1, 1]) {
    const ak = new Kit();
    ak.add(sph(0.13, 14, 10), LOW, O, { tint: true });
    ak.add(cap(0.06, 0.28), MID, [s * 0.04, -0.22, 0], { tint: true });
    ak.add(sph(0.075, 12, 8), PIT, [s * 0.04, -0.43, 0], { tint: true });
    ak.add(cap(0.052, 0.24), MID, [s * 0.04, -0.6, 0.06], { r: [0.35, 0, 0], tint: true });
    ak.add(cyl(0.06, 0.06, 0.05, 12), PIT, [s * 0.04, -0.77, 0.12], { r: [0.35, 0, 0], tint: true });
    if (s < 0) for (const c of [-1, 1]) ak.tube([s * 0.04 + c * 0.03, -0.79, 0.13, s * 0.04 + c * 0.08, -0.87, 0.16, s * 0.04 + c * 0.03, -0.96, 0.2], 0.02, PIT, { tint: true }); // claw
    else { ak.add(cyl(0.11, 0.11, 0.014, 20), CHROME, [s * 0.04, -0.88, 0.16], { r: [0, 0, H] }); ak.add(cyl(0.03, 0.03, 0.03, 10), C.black, [s * 0.04, -0.88, 0.16], { r: [0, 0, H] }); }
    legs.push(hang(inner, ak, s * 0.6, 1.3, mat));
  }
}

/** Space slugs: fat, frilled and furious, breathing through a fishbowl helmet with a bottle of air on the back. */
function buildSlug(inner: THREE.Group, mat: THREE.Material): void {
  const k = new Kit(), MID = 0xc4c4c4, LOW = 0x9a9a9a;
  k.add(lathe([0, -0.9, 0.1, -0.8, 0.26, -0.45, 0.4, 0.05, 0.4, 0.4, 0.3, 0.7, 0, 0.82], true).rotateX(H), W, [0, 0.34, 0], { s: [1.1, 0.8, 1], tint: true });
  k.add(sph(0.5, 28, 12), LOW, [0, 0.05, -0.05], { s: [0.98, 0.1, 1.65], tint: true }); // slime foot
  ring(12, (sin, cos) => k.add(sph(0.09, 10, 6), LOW, [sin * 0.47, 0.05, -0.05 + cos * 0.78], { s: [1, 0.5, 1], tint: true }));
  k.add(sph(0.3), MID, [0, 0.58, -0.08], { s: [1.1, 0.7, 1.5], tint: true }); // mantle
  for (const [x, y, z, r] of [[0.14, 0.76, -0.2, 0.06], [-0.12, 0.77, 0.02, 0.05], [0.02, 0.74, -0.38, 0.045], [-0.2, 0.68, -0.28, 0.04], [0.22, 0.68, 0.06, 0.04]] as number[][]) k.add(sph(r!, 10, 6), LOW, [x!, y!, z!], { s: [1, 0.5, 1], tint: true });
  k.add(sph(0.3), W, [0, 0.5, 0.62], { tint: true }); // head
  for (const s of [-1, 1]) {
    k.tube([s * 0.14, 0.72, 0.62, s * 0.2, 0.98, 0.7], 0.04, W, { tint: true });
    k.add(sph(0.09, 14, 10), C.red, [s * 0.2, 1.04, 0.72], { glow: true });
    k.add(sph(0.03, 8, 6), C.black, [s * 0.19, 1.035, 0.8], { s: [0.6, 1.3, 0.6] });
    k.add(lid(0.097, 0.42), MID, [s * 0.2, 1.04, 0.72], { r: [0.45, 0, s * 0.55], tint: true }); // scowl
    k.add(new THREE.ConeGeometry(0.03, 0.09, 10), C.white, [s * 0.09, 0.385, 0.885], { r: [Math.PI, 0, 0] });
  }
  k.tube([-0.2, 0.4, 0.83, 0, 0.46, 0.918, 0.2, 0.4, 0.83], 0.018, C.black);
  // Life support.
  k.add(tor(0.37, 0.04), CHROME, [0, 0.5, 0.33], { s: [1, 0.85, 1] });
  k.add(cap(0.08, 0.24), CREAM, [0, 0.86, -0.12], { r: [H, 0, 0] });
  k.add(cyl(0.03, 0.03, 0.05, 10), C.metalDark, [0, 0.86, 0.1], { r: [H, 0, 0] });
  k.tube([0, 0.86, 0.12, 0.1, 0.92, 0.2, 0.12, 0.84, 0.31], 0.018, C.metalDark);
  k.bake(inner, mat);
  pane(inner, new THREE.SphereGeometry(0.5, 32, 20).translate(0, 0.72, 0.68), 0xbfe9f2, 0.26);
}

/** Every creature carries a face and its own silhouette; `tint` holds the one material the game recolours. */
export function buildNpc(kind: NpcKind, color: number): NpcRig {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  const legs: THREE.Object3D[] = [];
  const mat = tintPaint(color);
  if (kind === 'human') buildHuman(inner, legs, color, mat);
  else if (kind === 'alien') buildAlien(inner, legs, mat);
  else if (kind === 'robot') buildRobot(inner, legs, mat);
  else buildSlug(inner, mat);
  return { root, inner, legs, tint: [mat] };
}
