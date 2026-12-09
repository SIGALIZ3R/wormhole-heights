import * as THREE from 'three';
import { ANIMAL_SPEC, GAITS, footCycle, leapArc, limbAngles, restMode, type AnimalKind, type AnimalMode, type FootStep, type GaitDef, type LimbAngles, type NpcKind, type NpcPose } from '../sim/npc';
import type { VehicleKind } from '../sim/vehicles';
import { C } from '../world/palette';
import { toonInstanced } from './toon';

type V3 = [number, number, number];
/** r: turn, s: stretch, tint: multiplied by the rig's colour, glow: unlit, lamp: unlit and free of ink (a separate mesh; root joint only). */
interface Opt { r?: V3; s?: V3 | number; glow?: boolean; tint?: boolean; lamp?: boolean }

const O: V3 = [0, 0, 0];
const H = Math.PI / 2;
const TAU = Math.PI * 2;
// Worn, slightly greyed colours shared by the models.
const RUST = 0x8a4a2e, CHROME = 0xc9d0d8, TYRE = 0x2a2833, PRIMER = 0x8fa9a3, MUSTARD = 0xd4ae4c, LEATHER = 0x8c5a3c, CREAM = 0xf1ead2, TAPE = 0xb8bcc2, W = 0xffffff;

/**
 * The one paint for every model here. Parts are coloured per vertex, and the colour's fourth number says how:
 * 0 is plain, 1 is multiplied by the material's colour (the tint a rig hands the game), 0.5 is unlit (it glows).
 * That keeps a whole creature, tinted clothes and all, in a single draw call.
 */
function modelPaint(color = 0xffffff): THREE.MeshToonMaterial {
  const mat = toonInstanced();
  mat.vertexColors = true;
  mat.color.setHex(color);
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( mix( vec3( 1.0 ), diffuse, step( 0.75, vColor.a ) ), opacity );')
      .replace('#include <opaque_fragment>', 'outgoingLight = mix( outgoingLight, vColor.rgb, step( 0.25, vColor.a ) * step( vColor.a, 0.75 ) );\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'wh-model';
  return mat;
}
const paint = modelPaint();
const lampPaint = new THREE.MeshBasicMaterial({ vertexColors: true });
const glassMats = new Map<string, THREE.Material>();
function glass(color: number, opacity: number): THREE.Material {
  const key = `${color}:${opacity}`;
  let mat = glassMats.get(key);
  if (!mat) glassMats.set(key, (mat = new THREE.MeshToonMaterial({ color, transparent: true, opacity })));
  return mat;
}

/** Roundness of whatever is being built: 1 for the handful of hero rides, less for crowds and traffic. */
let Q = 1;
const n = (seg: number, least = 5): number => Math.max(least, Math.round(seg * Q));

const sph = (r: number, w = 24, h = 16): THREE.BufferGeometry => new THREE.SphereGeometry(r, n(w, 6), n(h, 4));
const lid = (r: number, open = 0.45, w = 20): THREE.BufferGeometry => new THREE.SphereGeometry(r, n(w, 8), n(8, 3), 0, TAU, 0, Math.PI * open);
const cap = (r: number, len: number): THREE.BufferGeometry => new THREE.CapsuleGeometry(r, len, n(6, 2), n(16, 6));
const cyl = (rt: number, rb: number, h: number, seg = 24): THREE.BufferGeometry => new THREE.CylinderGeometry(rt, rb, h, n(seg, 6));
const cone = (r: number, h: number, seg = 16): THREE.BufferGeometry => new THREE.ConeGeometry(r, h, n(seg, 5));
const tor = (R: number, r: number, arc = TAU): THREE.BufferGeometry => new THREE.TorusGeometry(R, r, Q < 1 ? 5 : 10, n(Q < 1 ? 30 * (arc / TAU) : 36, 5), arc);
const bx = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d);

/** Spins the profile [radius, y, ...] (bottom to top) around the y axis; `smooth` runs a spline through it first. */
function lathe(pts: number[], smooth = false, seg = 36, from = 0, arc = TAU): THREE.BufferGeometry {
  let v: THREE.Vector2[] = [];
  for (let i = 0; i < pts.length; i += 2) v.push(new THREE.Vector2(pts[i]!, pts[i + 1]!));
  if (smooth) v = new THREE.SplineCurve(v).getPoints(v.length * n(5, 2)).map((p) => p.setX(Math.max(0, p.x)));
  return new THREE.LatheGeometry(v, n(seg * (arc / TAU), 3), from, arc);
}

/** A closed outline through [x, y, ...] with every corner rounded by up to `k`. */
function outline(pts: number[], k: number): THREE.Shape {
  const count = pts.length / 2, s = new THREE.Shape();
  const at = (i: number): THREE.Vector2 => new THREE.Vector2(pts[(i % count) * 2]!, pts[(i % count) * 2 + 1]!);
  for (let i = 0; i < count; i++) {
    const b = at(i), toA = at(i + count - 1).sub(b), toC = at(i + 1).sub(b);
    const p = b.clone().add(toA.setLength(Math.min(k, toA.length() / 2))), q = b.clone().add(toC.setLength(Math.min(k, toC.length() / 2)));
    if (i === 0) s.moveTo(p.x, p.y); else s.lineTo(p.x, p.y);
    if (k > 0) s.quadraticCurveTo(b.x, b.y, q.x, q.y);
  }
  s.closePath();
  return s;
}

/** Extrudes a shape to `depth` along z, centred, with soft edges. */
function ext(shape: THREE.Shape, depth: number, bevel = 0.03): THREE.BufferGeometry {
  const b = Math.min(bevel, depth / 2 - 0.002);
  return new THREE.ExtrudeGeometry(shape, { depth: depth - b * 2, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: Q < 0.5 ? 1 : Q < 1 ? 2 : 3, curveSegments: n(8, 2) }).translate(0, 0, b - depth / 2);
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
const ring = (count: number, fn: (sin: number, cos: number, i: number, a: number) => void, from = 0): void => {
  for (let i = 0; i < count; i++) { const a = from + (i * TAU) / count; fn(Math.sin(a), Math.cos(a), i, a); }
};

const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3(), vD = new THREE.Vector3(), vE = new THREE.Vector3();
const quat = new THREE.Quaternion(), euler = new THREE.Euler();

/** A round pipe through [x, y, z, radius, ...] whose thickness follows the radii: horns, tails, hat tips, tentacles, twigs. Ends are closed flat. */
function horn(pts: number[], seg = 10): THREE.BufferGeometry {
  const v: THREE.Vector3[] = [], rad: number[] = [];
  for (let i = 0; i < pts.length; i += 4) { v.push(new THREE.Vector3(pts[i]!, pts[i + 1]!, pts[i + 2]!)); rad.push(pts[i + 3]!); }
  const curve = new THREE.CatmullRomCurve3(v), m = n((v.length - 1) * 5, (v.length - 1) * 2), ns = n(seg, 5);
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const t = vA, prev = vB, nrm = vC, bin = vD, p = vE;
  for (let i = 0; i <= m; i++) {
    const u = i / m, f = u * (v.length - 1), a = Math.min(v.length - 2, Math.floor(f)), r = rad[a]! + (rad[a + 1]! - rad[a]!) * (f - a);
    curve.getPoint(u, p);
    curve.getTangent(u, t);
    // The ring's first spoke is carried along the bends so the pipe never twists.
    if (i === 0) { nrm.set(1, 0, 0).cross(t); if (nrm.lengthSq() < 0.01) nrm.set(0, 0, 1).cross(t); nrm.normalize(); } else nrm.applyQuaternion(quat.setFromUnitVectors(prev, t)).normalize();
    prev.copy(t);
    bin.crossVectors(t, nrm);
    for (let j = 0; j < ns; j++) {
      const an = (j / ns) * TAU, c = Math.cos(an), s = Math.sin(an), x = nrm.x * c + bin.x * s, y = nrm.y * c + bin.y * s, z = nrm.z * c + bin.z * s;
      pos.push(p.x + x * r, p.y + y * r, p.z + z * r);
      nor.push(x, y, z);
    }
    if (i === 0 || i === m) { pos.push(p.x, p.y, p.z); nor.push(i ? t.x : -t.x, i ? t.y : -t.y, i ? t.z : -t.z); }
  }
  // Rings sit at i * ns, shifted by one after the first because of the cap centre stored behind ring 0.
  const at = (i: number, j: number): number => i * ns + (i > 0 ? 1 : 0) + (j % ns);
  for (let i = 0; i < m; i++) for (let j = 0; j < ns; j++) idx.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j));
  const c0 = ns, c1 = (m + 1) * ns + 1;
  for (let j = 0; j < ns; j++) { if (rad[0]! > 0.002) idx.push(c0, at(0, j + 1), at(0, j)); if (rad[rad.length - 1]! > 0.002) idx.push(c1, at(m, j), at(m, j + 1)); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

/** A flat four-cornered sheet through a, b, c, d given anticlockwise as seen from its front. */
function quad(a: V3, b: V3, c: V3, d: V3): THREE.BufferGeometry {
  const nrm = vA.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(vB.set(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [nrm.x, nrm.y, nrm.z]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  return geo;
}

/** A square bar from a to b, `w` across and `d` deep. */
function bar(a: V3, b: V3, w: number, d = w): THREE.BufferGeometry {
  const dir = vA.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = dir.length();
  return bx(w, len, d).applyQuaternion(quat.setFromUnitVectors(vB.set(0, 1, 0), dir.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
}

const mat4 = new THREE.Matrix4();
const tmpColor = new THREE.Color();
const IDENTITY = new THREE.Matrix4();

interface Part { geo: THREE.BufferGeometry; color: number; mode: number; joint: number }
/** A pivot in model space. Parts riding it turn about it; `tag` is how rigs find it again. */
interface Joint { tag: string; parent: number; p: V3 }
/** A finished model: one geometry shared by every instance, and what is needed to stand an instance up. */
interface Model {
  geo: THREE.BufferGeometry; lamps: THREE.BufferGeometry | null;
  panes: { geo: THREE.BufferGeometry; mat: THREE.Material; joint: number }[];
  joints: Joint[]; inverses: THREE.Matrix4[]; sphere: THREE.Sphere; box: THREE.Box3;
  /** For creatures: how this one stands and what its hands are doing. */
  stance?: Stance;
}

/** Joins parts into one indexed geometry: positions, normals, colour + paint mode, and (for jointed models) the joint each vertex rides. */
function weld(parts: Part[], jointed: boolean): THREE.BufferGeometry {
  let nv = 0, ni = 0;
  for (const p of parts) { const c = p.geo.getAttribute('position').count; nv += c; ni += p.geo.index ? p.geo.index.count : c; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 4);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const rides = jointed ? new Uint16Array(nv * 4) : null, weight = jointed ? new Float32Array(nv * 4) : null;
  let v = 0, i = 0;
  for (const p of parts) {
    const g = p.geo, c = g.getAttribute('position').count;
    pos.set(g.getAttribute('position').array, v * 3);
    nor.set(g.getAttribute('normal').array, v * 3);
    tmpColor.setHex(p.color);
    for (let k = v; k < v + c; k++) {
      col[k * 4] = tmpColor.r; col[k * 4 + 1] = tmpColor.g; col[k * 4 + 2] = tmpColor.b; col[k * 4 + 3] = p.mode;
      if (rides) { rides[k * 4] = p.joint; weight![k * 4] = 1; }
    }
    if (g.index) for (let k = 0, a = g.index.array; k < a.length; k++) idx[i++] = a[k]! + v; else for (let k = 0; k < c; k++) idx[i++] = v + k;
    v += c;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  if (rides) { geo.setAttribute('skinIndex', new THREE.BufferAttribute(rides, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(weight!, 4)); }
  return geo;
}

/**
 * Collects coloured parts in model space and welds them into one mesh, so detail costs triangles, not draw calls.
 * Parts added after on(joint) ride that joint: the finished model is skinned to a skeleton of the joints, which is
 * what lets wheels spin and limbs swing inside that single mesh.
 */
class Kit {
  private parts: Part[] = [];
  private lamps: Part[] = [];
  private panes: { geo: THREE.BufferGeometry; mat: THREE.Material; joint: number }[] = [];
  private joints: Joint[] = [{ tag: 'root', parent: -1, p: O }];
  private cur = 0;
  private org: V3 = O;

  /** Declares a pivot at `p` (model space) hanging from `parent`. */
  joint(tag: string, p: V3, parent = 0): number {
    this.joints.push({ tag, parent, p });
    return this.joints.length - 1;
  }

  /** What follows rides `joint`; with `local`, positions are measured from its pivot. */
  on(joint = 0, local = false): this {
    this.cur = joint;
    this.org = local ? this.joints[joint]!.p : O;
    return this;
  }

  /** Tinted parts use `color` as a shade multiplied into the rig's tint; pass W for the plain tint. */
  add(geo: THREE.BufferGeometry, color: number, p: V3 = O, o: Opt = {}): this {
    const s = o.s ?? 1, g = this.org;
    mat4.compose(new THREE.Vector3(p[0] + g[0], p[1] + g[1], p[2] + g[2]), quat.setFromEuler(euler.set(...(o.r ?? O))), typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
    (o.lamp ? this.lamps : this.parts).push({ geo: geo.applyMatrix4(mat4), color, mode: o.tint ? 1 : o.glow ? 0.5 : 0, joint: this.cur });
    return this;
  }

  /** A round pipe through [x, y, z, ...] with closed ends. */
  tube(pts: number[], r: number, color: number, o: Opt = {}): this {
    const v: THREE.Vector3[] = [];
    for (let i = 0; i < pts.length; i += 3) v.push(new THREE.Vector3(pts[i]!, pts[i + 1]!, pts[i + 2]!));
    this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), v.length * n(6, 2), r, n(10, 5)), color, O, o);
    for (const e of [v[0]!, v[v.length - 1]!]) this.add(sph(r, 10, 8), color, [e.x, e.y, e.z], o);
    return this;
  }

  /** A see-through pane (canopy, windscreen, helmet), already placed in model space. */
  pane(geo: THREE.BufferGeometry, color: number = C.glass, opacity = 0.35): this {
    const p = this.joints[this.cur]!.p;
    this.panes.push({ geo: geo.translate(this.org[0] - p[0], this.org[1] - p[1], this.org[2] - p[2]), mat: glass(color, opacity), joint: this.cur });
    return this;
  }

  /** Welds everything collected into a model. */
  model(): Model {
    const geo = weld(this.parts, this.joints.length > 1);
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    // Room for limbs to move: the bounds are only ever used to decide whether the model is on screen.
    const sphere = geo.boundingSphere!.clone(), box = geo.boundingBox!.clone();
    sphere.radius = sphere.radius * 1.25 + 0.2;
    // Panes of the same glass on the same joint become one mesh.
    const panes: Model['panes'] = [];
    for (const p of this.panes) {
      const same = panes.find((q) => q.mat === p.mat && q.joint === p.joint);
      if (same) same.geo = weld([{ geo: same.geo, color: W, mode: 0, joint: 0 }, { geo: p.geo, color: W, mode: 0, joint: 0 }], false); else panes.push({ ...p });
    }
    return {
      geo, lamps: this.lamps.length ? weld(this.lamps, false) : null, panes, joints: this.joints,
      inverses: this.joints.map((j) => new THREE.Matrix4().makeTranslation(-j.p[0], -j.p[1], -j.p[2])), sphere, box,
    };
  }
}

const models = new Map<string, Model>();
/** Builds a model once per key, at roundness `q`; every later rig of that key shares its geometry. */
function model(key: string, q: number, make: (k: Kit) => Stance | void): Model {
  let m = models.get(key);
  if (!m) {
    const k = new Kit(), was = Q;
    let stance: Stance | void;
    Q = q;
    try { stance = make(k); } finally { Q = was; }
    m = k.model();
    if (stance) m.stance = stance;
    models.set(key, m);
  }
  return m;
}

/** Stands an instance of `m` up under `target` and returns its joints, in the order they were declared. */
function spawn(m: Model, target: THREE.Object3D, mat: THREE.Material): THREE.Object3D[] {
  const bones: THREE.Object3D[] = [];
  if (m.joints.length > 1) {
    const mesh = new THREE.SkinnedMesh(m.geo, mat);
    m.joints.forEach((j, i) => {
      const bone = new THREE.Bone(), up = j.parent >= 0 ? m.joints[j.parent]!.p : O;
      bone.position.set(j.p[0] - up[0], j.p[1] - up[1], j.p[2] - up[2]);
      (i ? bones[j.parent]! : mesh).add(bone);
      bones.push(bone);
    });
    mesh.bind(new THREE.Skeleton(bones as THREE.Bone[], m.inverses), IDENTITY);
    // Given here so nothing ever measures the skinned mesh vertex by vertex.
    mesh.boundingSphere = m.sphere.clone();
    mesh.boundingBox = m.box.clone();
    target.add(mesh);
  } else {
    const mesh = new THREE.Mesh(m.geo, mat);
    target.add(mesh);
    bones.push(mesh);
  }
  if (m.lamps) {
    const lamps = new THREE.Mesh(m.lamps, lampPaint);
    lamps.userData.noInk = true;
    target.add(lamps);
  }
  for (const p of m.panes) {
    const mesh = new THREE.Mesh(p.geo, p.mat);
    mesh.userData.noInk = true;
    (p.joint ? bones[p.joint]! : target).add(mesh);
  }
  return bones;
}
const tagged = (m: Model, bones: THREE.Object3D[], tag: string): THREE.Object3D[] => bones.filter((_, i) => m.joints[i]!.tag === tag);

// --- Rides -------------------------------------------------------------------

/** dangle: loose bits (a lantern, bristles) that animateVehicle lets swing; tint: paint the game may recolour (traffic bodywork). */
export interface VehicleRig { root: THREE.Group; spin: THREE.Object3D[]; legs: THREE.Object3D[]; beam?: THREE.Mesh; dangle?: THREE.Object3D[]; tint?: THREE.MeshToonMaterial[] }

/** Unlockable saucer colours: [hull, trim]. */
export const PAINTS: Record<string, [number, number]> = { default: [0xa9cf5a, 0xe8894a], sunset: [0xe8894a, 0xe07aa8], void: [0x2b2d5c, C.portal] };

/** A pickup wheel turning about x; one of the four has lost its hubcap. */
function wheel(k: Kit, x: number, y: number, z: number, hubcap: boolean): void {
  k.on(k.joint('spin', [x, y, z]), true);
  k.add(lathe([0.27, -0.16, 0.44, -0.16, 0.48, -0.1, 0.48, 0.1, 0.44, 0.16, 0.27, 0.16]), TYRE, O, { r: [0, 0, H] });
  k.add(cyl(0.28, 0.28, 0.28), C.metalDark, O, { r: [0, 0, H] });
  for (const s of [-1, 1]) {
    k.add(lathe(hubcap ? [0.27, 0, 0.24, 0.04, 0.1, 0.065, 0, 0.07] : [0.2, 0, 0.18, 0.03, 0, 0.035]), hubcap ? CHROME : RUST, [s * 0.14, 0, 0], { r: [0, 0, -s * H] });
    ring(5, (sin, cos) => k.add(sph(0.03, 8, 6), hubcap ? C.metalDark : C.black, [s * (hubcap ? 0.195 : 0.17), sin * 0.14, cos * 0.14]));
  }
  k.on();
}

/** The Rustbucket: an 80s pickup with its roof cut back to a hoop, one wrong door and a bed full of junk. */
function buildCar(k: Kit): void {
  const BODY = 0xc45f45;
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
  k.pane(new THREE.BoxGeometry(1.44, 0.72, 0.025).rotateX(-0.235).translate(0, 1.63, 0.91));
  k.pane(new THREE.BoxGeometry(1.46, 0.5, 0.025).translate(0, 1.8, -0.7));
  let i = 0;
  for (const s of [-1, 1]) for (const z of [1.25, -1.25]) wheel(k, s * 0.92, 0.48, z, i++ !== 2);
}

/** The hoverboard: a tapered deck over two glowing lift pads, with swept tail fins and a thruster. */
function buildBoard(k: Kit): void {
  const DECK = 0xd9618f, POD = 0x2f9a96;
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
}

/** The glorp: a lumpy six-legged grazer with drowsy eye stalks, a buck tooth and a well-used saddle. */
function buildGlorp(k: Kit): void {
  const HIDE = 0x7d5fc4, DARK = 0x6549ab, BELLY = 0xb9a3e6, GUM = 0xe88bb5;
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
  }
  for (const s of [-1, 1]) {
    k.on(k.joint('stalk', [s * 0.2, 1.72, 1.25]));
    k.tube([s * 0.2, 1.7, 1.25, s * 0.3, 2.0, 1.3, s * 0.38, 2.2, 1.38], 0.05, HIDE);
    k.add(sph(0.16), C.white, [s * 0.4, 2.28, 1.4]);
    k.add(sph(0.065, 12, 8), C.black, [s * 0.42, 2.26, 1.54]);
    k.add(lid(0.172), HIDE, [s * 0.4, 2.28, 1.4], { r: [0.35, 0, -s * 0.2] });
  }
  k.on();
  k.add(sph(0.3), GUM, [0, 1.2, 1.68], { s: [1.3, 0.8, 1] });
  k.tube([-0.3, 1.1, 1.62, 0, 1.0, 1.82, 0.3, 1.1, 1.62], 0.022, C.black);
  k.add(rbox(0.09, 0.1, 0.04, 0.015), C.white, [0.07, 0.97, 1.8]);
  for (let i = 0; i < 4; i++) k.add(sph(0.09 - i * 0.012, 10, 8), DARK, [0, 1.78 - i * 0.05, 1.0 - i * 0.07 + (i ? 0 : 0.02)]); // neck nubs
  let tj = 0;
  for (let i = 0; i < 7; i++) {
    const at: V3 = [0, 1.2 + i * i * 0.028, -1.25 - i * 0.15 + i * i * 0.008];
    if (i === 1 || i === 3 || i === 5) tj = k.joint('tail', [0, at[1] - 0.05, at[2] + 0.08], tj);
    k.on(tj).add(sph(0.2 - i * 0.022, 14, 10), i === 6 ? GUM : HIDE, at, { s: i === 6 ? 1.9 : 1 }); // tail
  }
  k.on();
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
  // Six legs, each with a hip buried in the flank, a knee and a flat pink foot. animateVehicle walks them.
  const legs: LegPlan[] = [], a = 0.42, b = 0.38, ankle = 0.11;
  for (const s of [1, -1]) for (const z of [0.8, 0, -0.8]) {
    const x = s * 0.65, y = 0.78;
    const up = k.joint('legU', [x, y, z]), low = k.joint('legL', [x, y - a, z], up), paw = k.joint('paw', [x, y - a - b, z], low);
    k.on(up).add(sph(0.21, 16, 12), HIDE, [x, y, z], { s: [1, 1.2, 1.1] });
    k.add(cyl(0.16, 0.14, a, 14), HIDE, [x, y - a / 2, z]);
    k.add(sph(0.14, 14, 10), HIDE, [x, y - a, z]);
    k.on(low).add(sph(0.138, 14, 10), HIDE, [x, y - a, z]);
    k.add(cyl(0.136, 0.125, b, 14), HIDE, [x, y - a - b / 2, z]);
    k.add(tor(0.125, 0.03).rotateX(H), DARK, [x, y - a - b + 0.07, z]); // ankle wrinkle
    k.add(sph(0.125, 12, 8), HIDE, [x, y - a - b, z]);
    k.on(paw).add(sph(0.2, 16, 12), GUM, [x, y - a - b - ankle + 0.12, z + 0.05], { s: [1.1, 0.6, 1.3] });
    for (const t of [-1, 0, 1]) k.add(sph(0.055, 10, 8), CREAM, [x + t * 0.11, y - a - b - ankle + 0.06, z + 0.27 - Math.abs(t) * 0.04]);
    legs.push({ up, low, paw, a, b, x, y, z, ankle, front: z >= 0, bend: z > 0.1 ? 1 : -1 });
  }
  k.on();
  glorpLegs = legs;
}
let glorpLegs: LegPlan[] = [];
/** A walking ride's legs and how far through their stride they are; found again by the rig's root. */
interface Strider { legs: LegPlan[]; bones: Beast['legs']; body: THREE.Object3D; stalks: THREE.Object3D[]; tail: THREE.Object3D[]; phase: number; last: number; move: number }
const striders = new WeakMap<THREE.Object3D, Strider>();

/** The saucer: a squat home-built disc of mismatched panels with a bubble canopy, three odd feet and a strapped-on thruster. */
function buildSaucer(k: Kit, hull: number, trim: number): void {
  // Hull first: a lathe, a trim ring, then everything bolted to it.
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
  k.pane(new THREE.SphereGeometry(1.06, 40, 16, 0, TAU, 0, H).scale(1, 1.25, 1).translate(0, 1.08, 0), 0xa9dfe8, 0.34);
}

/** Repeatable scatter for twigs, sprinkles and the like: the same model comes out every time. */
function scatter(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/**
 * The broom: a branch that was never straight, a fat besom of twigs bound on with twine, a saddle blanket strapped
 * over the handle, iron foot pegs, and a little lantern swinging under the nose. It hovers at knee height when parked,
 * so the blanket's top is the seat (y 0.38).
 */
function buildBroom(k: Kit): void {
  const WOOD = 0xa9794d, KNOT = 0x7a5536, STRAW = 0xd6b25c, DRY = 0xb48a3c, PALE = 0xe6cd7e, TWINE = 0x6e5236, IRON = 0x4a4e5c, Y = 0.34;
  const rnd = scatter(7);
  // Handle, thick end aft, kinked up at the nose and worn to a knob where hands have held it.
  k.add(horn([0, Y, -0.8, 0.037, 0.008, Y - 0.006, -0.3, 0.036, -0.016, Y + 0.004, 0.2, 0.032, 0.016, Y + 0.012, 0.6, 0.029, 0, Y + 0.05, 0.86, 0.027, 0.02, Y + 0.13, 1.04, 0.031], 12), WOOD);
  k.add(sph(0.046, 14, 10), WOOD, [0.022, Y + 0.142, 1.062], { s: [1, 1.05, 1.25], r: [-0.5, 0, 0] });
  for (const [x, y, z, r] of [[0.03, 0.01, 0.33, 0.022], [-0.03, 0.016, 0.7, 0.018], [0.012, 0.035, -0.02, 0.02], [-0.014, 0.085, 0.93, 0.016]] as number[][]) k.add(sph(r!, 10, 8), KNOT, [x!, Y + y!, z!], { s: [1, 0.7, 1.5] });
  k.add(horn([0.012, Y + 0.02, 0.47, 0.02, 0.055, Y + 0.062, 0.51, 0.016, 0.082, Y + 0.09, 0.525, 0.014], 8), WOOD); // a sawn-off side branch
  k.add(sph(0.0135, 8, 6), PALE, [0.086, Y + 0.094, 0.527], { s: [1, 0.5, 1], r: [0, 0, -0.8] });
  // Besom: a bound bundle that swells and frays, with single twigs lying over it and a few that got away.
  k.add(lathe([0.05, 0, 0.078, 0.05, 0.11, 0.13, 0.175, 0.32, 0.2, 0.5, 0.18, 0.63, 0.12, 0.7, 0, 0.69], true, 20).rotateX(-H), STRAW, [0, Y, -0.43], { s: [1, 0.92, 1] });
  for (let i = 0; i < 22; i++) {
    const a = i * 2.39996 + rnd() * 0.3, stray = i % 7 === 3, out = stray ? 0.3 + rnd() * 0.08 : 0.15 + rnd() * 0.09, mid = 0.2 + rnd() * 0.03, len = stray ? 0.5 + rnd() * 0.2 : 0.66 + rnd() * 0.2;
    const s = Math.sin(a), c = Math.cos(a) * 0.92, kink = stray ? 0.06 : 0;
    k.add(horn([s * 0.055, Y + c * 0.055, -0.47, 0.013, s * mid * 0.8, Y + c * mid * 0.8, -0.66, 0.014, s * (mid + kink), Y + c * (mid + kink), -0.88, 0.012, s * out, Y + c * out, -0.47 - len, 0.004], 5), [STRAW, DRY, PALE][i % 3]!);
  }
  [0.074, 0.09, 0.106].forEach((r, i) => k.add(tor(r, 0.015), i === 1 ? C.red : TWINE, [0, Y, -0.475 - i * 0.06], { s: [1, 0.92, 1] }));
  const coil: number[] = [];
  for (let i = 0; i <= 30; i++) coil.push(Math.sin(i * 1.05) * 0.043, Y + Math.cos(i * 1.05) * 0.043, -0.42 + i * 0.0045);
  k.tube(coil, 0.008, TWINE);
  k.tube([0.04, Y + 0.02, -0.29, 0.07, Y - 0.03, -0.27, 0.06, Y - 0.09, -0.3], 0.007, TWINE); // loose end
  // Saddle: a folded blanket over the handle, flaps down both sides, held by two belts.
  k.add(rbox(0.25, 0.055, 0.62, 0.025), C.violet, [0, Y + 0.052, -0.09]);
  for (const s of [-1, 1]) {
    k.add(rbox(0.035, 0.17, 0.58, 0.015), C.violet, [s * 0.118, Y - 0.02, -0.09], { r: [0, 0, s * 0.16] });
    for (const z of [-0.33, 0.15]) k.add(rbox(0.04, 0.175, 0.05, 0.012), C.tangerine, [s * 0.119, Y - 0.02, z], { r: [0, 0, s * 0.16] });
    for (let i = 0; i < 6; i++) k.add(cyl(0.004, 0.004, 0.035, 5), C.tangerine, [s * 0.133, Y - 0.115, -0.34 + i * 0.1], { r: [0, 0, s * 0.16] }).add(sph(0.012, 8, 6), i % 2 ? MUSTARD : C.tangerine, [s * 0.136, Y - 0.138, -0.34 + i * 0.1]); // tassels
  }
  for (const z of [-0.33, 0.15]) {
    k.add(rbox(0.254, 0.058, 0.05, 0.012), C.tangerine, [0, Y + 0.053, z]);
    k.add(tor(0.092, 0.012), LEATHER, [0, Y + 0.018, z + 0.07], { s: [1.4, 0.85, 1] });
    k.add(rbox(0.04, 0.035, 0.018, 0.006), MUSTARD, [0.13, Y + 0.02, z + 0.07]);
  }
  // Foot pegs on a bent iron hanger.
  k.tube([-0.31, Y - 0.2, 0.36, -0.22, Y - 0.19, 0.38, -0.07, Y - 0.05, 0.4, 0, Y - 0.01, 0.4, 0.07, Y - 0.05, 0.4, 0.22, Y - 0.19, 0.38, 0.31, Y - 0.2, 0.36], 0.016, IRON);
  k.add(tor(0.036, 0.012), IRON, [0, Y, 0.4]);
  for (const s of [-1, 1]) {
    k.add(cap(0.024, 0.09), TYRE, [s * 0.335, Y - 0.2, 0.355], { r: [0, 0, H] });
    k.add(cyl(0.032, 0.032, 0.012, 10), IRON, [s * 0.395, Y - 0.2, 0.355], { r: [0, 0, H] });
  }
  // Under the nose: a hook, and the lantern that swings from it.
  k.tube([0.02, Y + 0.09, 0.99, 0.02, Y + 0.035, 1.02, 0.02, Y + 0.005, 0.995, 0.02, Y + 0.02, 0.975], 0.007, IRON);
  k.on(k.joint('dangle', [0.02, Y + 0.008, 0.995]), true);
  k.add(tor(0.016, 0.005).rotateY(H), IRON, [0, -0.02, 0]);
  k.add(lathe([0.008, 0, 0.012, 0.012, 0.05, 0.03, 0.055, 0.036]).rotateX(Math.PI), IRON, [0, -0.034, 0]);
  k.add(cyl(0.036, 0.042, 0.085, 10), 0xffd27a, [0, -0.115, 0], { glow: true });
  k.add(lathe([0, 0, 0.05, 0, 0.054, 0.012, 0.044, 0.022]), IRON, [0, -0.18, 0]);
  ring(4, (sin, cos) => k.add(cyl(0.004, 0.004, 0.09, 5), IRON, [sin * 0.044, -0.115, cos * 0.044]), 0.785);
  k.add(sph(0.012, 8, 6), IRON, [0, -0.186, 0]);
  // Behind the saddle: a cord with a moon charm and a feather that trail in the wind.
  k.on(k.joint('dangle', [-0.06, Y + 0.06, -0.5]), true);
  k.tube([0, 0, 0, -0.012, -0.07, -0.01, -0.006, -0.14, -0.012], 0.005, C.red);
  k.add(tor(0.032, 0.009, 4.3).rotateZ(1.0), C.yellow, [-0.006, -0.18, -0.012], { glow: true });
  k.on(k.joint('dangle', [0.07, Y + 0.05, -0.53]), true);
  k.tube([0, 0, 0, 0.012, -0.06, -0.012, 0.008, -0.1, -0.02], 0.005, TWINE);
  k.add(sph(0.016, 8, 6), C.teal, [0.008, -0.112, -0.02]);
  k.add(sph(0.05, 10, 6), CREAM, [0.01, -0.21, -0.03], { s: [0.5, 1.9, 0.12], r: [0.15, 0.3, 0.1] });
  k.add(sph(0.03, 8, 5), C.teal, [0.012, -0.275, -0.036], { s: [0.5, 1.2, 0.14], r: [0.15, 0.3, 0.1] });
  k.on();
}

const beamGeo = new THREE.CylinderGeometry(0.4, 2.2, 1, 24, 1, true);
const beamMat = new THREE.MeshBasicMaterial({ color: C.portal, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });

/** All five rides are this game's own designs, built in code. Forward is +z, y = 0 is ground contact. */
export function buildVehicle(kind: VehicleKind, paintName = 'default'): VehicleRig {
  const [hull, trim] = PAINTS[paintName] ?? PAINTS.default!;
  // Seven brooms wait about the map and each is mostly twigs: theirs are cut coarser than the one-off rides.
  const m = model(kind === 'saucer' ? `saucer:${hull}:${trim}` : kind, kind === 'broom' ? 0.6 : 1, (k) => {
    if (kind === 'car') buildCar(k);
    else if (kind === 'board') buildBoard(k);
    else if (kind === 'glorp') buildGlorp(k);
    else if (kind === 'broom') buildBroom(k);
    else buildSaucer(k, hull, trim);
  });
  const root = new THREE.Group(), bones = spawn(m, root, paint);
  const rig: VehicleRig = { root, spin: tagged(m, bones, 'spin'), legs: tagged(m, bones, 'leg'), dangle: tagged(m, bones, 'dangle') };
  if (kind === 'glorp') striders.set(root, { legs: glorpLegs, bones: glorpLegs.map((l) => ({ up: bones[l.up]!, low: bones[l.low]!, paw: bones[l.paw]! })), body: bones[0]!, stalks: tagged(m, bones, 'stalk'), tail: tagged(m, bones, 'tail'), phase: 0, last: -1, move: 0 });
  if (kind === 'saucer') {
    rig.beam = new THREE.Mesh(beamGeo, beamMat);
    rig.beam.userData.noInk = true;
    rig.beam.visible = false;
    root.add(rig.beam);
  }
  return rig;
}

/**
 * Six legs in two tripods: front and rear of one side with the middle of the other. The stride lengthens with speed
 * and above a trot the whole animal bounds. Legs reach for their footsteps, so the feet stay under it and on the ground.
 */
function stride(st: Strider, time: number, speed: number): void {
  const dt = st.last < 0 ? 0 : Math.min(0.1, Math.max(0, time - st.last)), v = Math.abs(speed);
  st.last = time;
  const cycle = 1.5 + v * 0.3;
  st.phase += (v * dt) / cycle;
  st.move += (Math.min(1, v / 1.2) - st.move) * (dt > 0 ? Math.min(1, dt * 8) : 1);
  const mv = st.move, cyc = fract(st.phase), fast = Math.min(1, Math.max(0, (v - 5) / 5)), duty = 0.58 - fast * 0.18, reach = 0.7;
  const bob = Math.cos(TAU * 2 * cyc) * 0.025 * mv + Math.abs(Math.sin(TAU * cyc)) * 0.09 * fast * mv + Math.sin(time * 1.6) * 0.008 * (1 - mv), th = Math.sin(TAU * 2 * cyc + 1) * 0.02 * mv;
  st.body.position.y = bob;
  st.body.rotation.set(th, 0, Math.sin(TAU * cyc) * 0.03 * mv);
  const stance = Math.min(duty * cycle, reach * 1.05), c = Math.cos(th), s = Math.sin(th);
  st.legs.forEach((L, i) => {
    const row = i % 3, side = i < 3 ? 0 : 1, hipY = bob + L.y * c - L.z * s, hipZ = L.y * s + L.z * c;
    footCycle(cyc + ((row + side) % 2) * 0.5, duty, step);
    // The body's own bob and tilt are already in the bones' parent: the leg is solved in the body's frame.
    plant(st.bones[i]!, L, hipY, hipZ, L.ankle + step.y * (0.18 + fast * 0.14) * mv, L.z + step.z * stance * mv + (row === 0 ? 0.06 : row === 2 ? -0.06 : 0), th, 0, step.y * 0.5 * mv, 0);
  });
  st.stalks.forEach((o, i) => o.rotation.set(Math.sin(time * 0.9 + i * 2.1) * 0.12 - mv * 0.25 - fast * 0.3 + Math.sin(TAU * 2 * cyc + i) * 0.08 * mv, 0, Math.sin(time * 0.7 + i * 1.3) * 0.1));
  st.tail.forEach((o, i) => o.rotation.set(Math.sin(TAU * 2 * cyc - i * 0.8) * 0.12 * mv - fast * 0.15, Math.sin(time * (2.2 + mv * 4) - i * 0.9) * (0.18 + mv * 0.12), 0));
}

/**
 * Optional life for a ride, once per drawn frame: loose bits (the broom's lantern and charms) swing with time and
 * trail back with speed. Wheels and legs stay the game's business.
 */
export function animateVehicle(rig: VehicleRig, time: number, speed = 0): void {
  const st = striders.get(rig.root);
  if (st) stride(st, time, speed);
  rig.dangle?.forEach((d, i) => {
    const trail = Math.min(0.95, Math.abs(speed) * 0.04);
    d.rotation.x = trail + Math.sin(time * (2.6 + i * 0.7) + i * 2.1) * (0.1 + trail * 0.18);
    d.rotation.z = Math.sin(time * (1.9 + i * 0.5) + i) * (0.08 + trail * 0.1);
  });
}

// --- Creatures -----------------------------------------------------------------

/** arms and head are there for anything that walks on two legs; animateNpc moves every joint, named here or not. */
export interface NpcRig { root: THREE.Group; inner: THREE.Group; legs: THREE.Object3D[]; tint: THREE.MeshToonMaterial[]; arms?: THREE.Object3D[]; head?: THREE.Object3D }

const shade = (color: number, f: number): number => new THREE.Color(color).multiplyScalar(f).getHex();
const SKINS = [0xf2cdb0, 0xe3b08c, 0xc68c62, 0x8d5a3b];
const INK = 0x2b2430, BROWN = 0x6e4b2e, GINGER = 0xb5651d, BLOND = 0xd9c27a, GREY = 0xb9bcc6, SNOW = 0xe9e6df;
const NAVY = 0x39506b, CHARCOAL = 0x3a3d4d, DENIM = 0x4f6a94, PLUM = 0x6b4a6b, BONE = 0xf4f0e6, BRASS = 0xc9a14a, LIP = 0xc4505a;

/** Heights of a two-legged figure's joints and its half-widths, metres. */
interface Dims { hip: number; waist: number; sh: number; shW: number; neck: number; hipW: number; arm: number; head: number }
/** Joint numbers of a two-legged figure. Index 0 of each pair is the figure's right side (x < 0). */
interface Frame { hips: number; spine: number; head: number; arm: number[]; elbow: number[]; leg: number[]; knee: number[] }
/** Where a head ended up: centre height, radius, stretch, and the skull's surface z at an offset from the centre. */
interface Head { y: number; r: number; s: V3; z: (dx: number, dy: number) => number }
/** How a figure stands when it does nothing, and what its hands are busy with. */
interface Stance {
  /** Hip height, for sitting and crouching. */
  hip: number;
  /** Arms hang this far out from the body, radians. */
  armOut?: number;
  /** Forward hunch at the waist. */
  stoop?: number;
  /** Leg swing, 1 for trousers; long robes take shorter steps. */
  stride?: number;
  /** How bent the elbows hang, radians. */
  elbow?: number;
  /** [shoulder, elbow, out?] angles an arm keeps because it carries something; index 0 is the right arm. */
  hold?: ([number, number, number?] | null)[];
}

const kneeOf = (d: Dims): number => d.hip * 0.5 + 0.045;
const wristOf = (d: Dims): number => d.sh - d.arm * 1.92;

function frame(k: Kit, d: Dims): Frame {
  const hips = k.joint('hips', [0, d.hip, 0]), spine = k.joint('spine', [0, d.waist, 0], hips), head = k.joint('head', [0, d.neck, 0], spine);
  const arm = [-1, 1].map((s) => k.joint('arm', [s * d.shW, d.sh, 0], spine));
  const elbow = arm.map((a, i) => k.joint('elbow', [(i ? 1 : -1) * d.shW, d.sh - d.arm, 0], a));
  const leg = [-1, 1].map((s) => k.joint('leg', [s * d.hipW, d.hip, 0], hips));
  const knee = leg.map((l, i) => k.joint('knee', [(i ? 1 : -1) * d.hipW, kneeOf(d), 0], l));
  return { hips, spine, head, arm, elbow, leg, knee };
}

interface Leg {
  r: number; col: number; tint?: boolean;
  /** Shin colour when it differs (bare legs, socks). */
  shin?: number;
  /** Shorts: [colour, share of the thigh covered, tinted]. */
  shorts?: [number, number, boolean?];
  shoe: number; sole?: number;
  /** Height of a boot shaft. */
  boot?: number;
}
function legs(k: Kit, f: Frame, d: Dims, o: Leg): void {
  const knee = kneeOf(d), thigh = d.hip - knee;
  [-1, 1].forEach((s, i) => {
    const x = s * d.hipW;
    k.on(f.leg[i]!).add(cap(o.r, thigh), o.col, [x, (d.hip + knee) / 2, 0], { tint: o.tint });
    if (o.shorts) k.add(cyl(o.r * 1.2, o.r * 1.36, thigh * o.shorts[1], 12), o.shorts[0], [x, d.hip - (thigh * o.shorts[1]) / 2 + 0.01, 0], { tint: o.shorts[2] });
    k.on(f.knee[i]!).add(cap(o.r * 0.86, knee - 0.11), o.shin ?? o.col, [x, (knee + 0.11) / 2, 0], { tint: o.shin === undefined && o.tint });
    k.add(sph(o.r * 1.22, 14, 10), o.shoe, [x, 0.06, 0.045], { s: [1, 0.66, 1.75] });
    if (o.sole !== undefined) k.add(cyl(o.r * 1.2, o.r * 1.24, 0.03, 12), o.sole, [x, 0.015, 0.045], { s: [1, 1, 1.72] });
    if (o.boot) k.add(cyl(o.r * 1.04, o.r * 1.1, o.boot, 12), o.shoe, [x, 0.08 + o.boot / 2, 0]);
  });
  k.on();
}

interface Arm {
  r: number; col: number; tint?: boolean;
  /** Forearm colour when it differs (short or rolled sleeves). */
  fore?: number;
  hand: number; cuff?: number;
}
function arms(k: Kit, f: Frame, d: Dims, o: Arm): void {
  const elbow = d.sh - d.arm, wrist = wristOf(d);
  [-1, 1].forEach((s, i) => {
    const x = s * d.shW;
    k.on(f.arm[i]!).add(sph(o.r * 1.1, 12, 10), o.col, [x - s * 0.008, d.sh - 0.004, 0], { tint: o.tint });
    k.add(cap(o.r, d.arm), o.col, [x, d.sh - d.arm / 2, 0], { tint: o.tint });
    k.on(f.elbow[i]!).add(cap(o.r * 0.86, elbow - wrist), o.fore ?? o.col, [x, (elbow + wrist) / 2, 0], { tint: o.fore === undefined && o.tint });
    k.add(sph(o.r * 1.2, 12, 10), o.hand, [x, wrist - o.r * 0.85, 0.005], { s: [0.78, 1.15, 1] });
    k.add(sph(o.r * 0.5, 8, 6), o.hand, [x - s * o.r * 0.3, wrist - o.r * 0.5, o.r * 0.95]);
    if (o.cuff !== undefined) k.add(cyl(o.r * 0.98, o.r * 0.98, 0.035, 10), o.cuff, [x, wrist + 0.012, 0]);
  });
  k.on();
}

interface Trunk {
  hipR: number; waistR: number; chestR: number;
  /** Front-to-back squash. */
  deep?: number;
  top: number; topTint?: boolean; bottom: number; bottomTint?: boolean;
  /** Radius of a paunch pushed out in front. */
  belly?: number;
}
/** A built trunk, so clothes can be laid on it: its radius at a height, its squash, and the point on its skin `a` radians round from the front. */
interface Body { rad: (y: number) => number; deep: number; at: (y: number, a: number, off?: number) => V3 }

function trunk(k: Kit, f: Frame, d: Dims, o: Trunk): Body {
  const deep = o.deep ?? 0.74, w = o.waistR, c = o.chestR, span = d.sh - d.waist;
  const low = [0, d.hip - 0.085, o.hipR * 0.62, d.hip - 0.07, o.hipR, d.hip + 0.01, (o.hipR + w) / 2, (d.hip + d.waist) / 2, w, d.waist + 0.02];
  const high = [w * 0.96, d.waist - 0.04, w, d.waist + 0.02, c, d.waist + span * 0.55, Math.min(c, d.shW) * 0.97, d.sh - 0.03, d.shW * 0.62, d.sh + 0.045, 0.062, d.neck - 0.005, 0.05, d.neck + 0.01];
  k.on(f.hips).add(lathe(low, true, 34), o.bottom, O, { s: [1, 1, deep], tint: o.bottomTint });
  k.on(f.spine).add(lathe(high, true, 34), o.top, O, { s: [1, 1, deep], tint: o.topTint });
  if (o.belly) k.add(sph(o.belly, 22, 14), o.top, [0, d.waist + 0.05, w * deep * 0.5], { s: [1.05, 0.95, 0.9], tint: o.topTint });
  k.on();
  // The same curves the lathes were spun from, read back by height.
  const curve = (pts: number[]): THREE.Vector2[] => { const v: THREE.Vector2[] = []; for (let i = 0; i < pts.length; i += 2) v.push(new THREE.Vector2(pts[i]!, pts[i + 1]!)); return new THREE.SplineCurve(v).getPoints(48); };
  const lo = curve(low), hi = curve(high);
  const read = (prof: THREE.Vector2[], y: number): number => {
    for (let i = 1; i < prof.length; i++) { const a = prof[i - 1]!, b = prof[i]!; if (y <= b.y) return b.y - a.y < 1e-6 ? b.x : a.x + ((b.x - a.x) * Math.max(0, y - a.y)) / (b.y - a.y); }
    return prof[prof.length - 1]!.x;
  };
  const rad = (y: number): number => (y >= d.waist ? read(hi, y) : Math.max(read(lo, y), y > d.waist - 0.04 ? read(hi, y) : 0));
  return { rad, deep, at: (y, a, off = 0) => [(rad(y) + off) * Math.sin(a), y, (rad(y) + off) * Math.cos(a) * deep] };
}

/** Cloth lying on a body between two heights: an arc `arc` wide, centred `at` radians round from the front, standing `off` proud of the skin. */
function wrap(body: Body, y0: number, y1: number, arc = TAU, at = 0, off = 0.008): THREE.BufferGeometry {
  const pts: number[] = [], steps = n(8, 3);
  for (let i = 0; i <= steps; i++) { const y = y0 + ((y1 - y0) * i) / steps; pts.push(body.rad(y) + off, y); }
  return lathe(pts, false, 40, at - arc / 2, arc).scale(1, 1, body.deep);
}

interface Face {
  skin: number;
  /** Skull stretch. */
  s?: V3;
  /** Eye size and spacing, as shares of the head radius. */
  eye?: number; gap?: number;
  /** How far the lids come down (0 wide awake, 1 shut) and their slant (+ scowl, - worry). */
  lid?: [number, number];
  /** Brows: colour, slant, thickness. */
  brow?: [number, number, number?];
  /** 0 button, 1 long, 2 bulb, 3 hook, 4 none. */
  nose?: number;
  /** 0 flat, 1 smile, 2 frown, 3 open, 4 grin with teeth, 5 small pursed. */
  mouth?: number;
  lips?: number;
  /** Rosy cheeks. */
  blush?: boolean;
}
function face(k: Kit, f: Frame, d: Dims, o: Face): Head {
  const r = d.head, s = o.s ?? [0.96, 1.1, 0.98], y = d.neck + r * s[1] * 0.9;
  const z = (dx: number, dy: number): number => s[2] * r * Math.sqrt(Math.max(0.04, 1 - (dx / (s[0] * r)) ** 2 - (dy / (s[1] * r)) ** 2));
  const dark = shade(o.skin, 0.86);
  k.on(f.spine).add(cyl(r * 0.36, r * 0.42, 0.13, 12), dark, [0, d.neck, 0]);
  k.on(f.head).add(sph(r, 34, 22), o.skin, [0, y, 0], { s });
  const er = r * (o.eye ?? 0.3), gap = r * (o.gap ?? 0.4), ey = r * 0.12, [drop, slant] = o.lid ?? [0.25, 0];
  for (const side of [-1, 1]) {
    const x = side * gap, ez = z(x, ey) - er * 0.16;
    k.add(sph(er, 16, 12), C.white, [x, y + ey, ez], { s: [1, 1.06, 0.55] });
    k.add(sph(er * 0.27, 8, 6), C.black, [x - side * er * 0.12, y + ey - er * 0.05, ez + er * 0.5]);
    k.add(lid(er * 1.09, 0.2 + drop * 0.34, 12).rotateX(0.62).rotateZ(side * slant), dark, [x, y + ey, ez], { s: [1, 1.06, 0.58] });
    if (o.brow) k.add(cap(r * (o.brow[2] ?? 0.035), er * 1.1), o.brow[0], [x, y + ey + er * 1.32, ez + er * 0.32], { r: [0, 0, H + side * o.brow[1]] });
    k.add(sph(r * 0.24, 10, 8), o.skin, [side * r * s[0] * 0.98, y - r * 0.04, -r * 0.05], { s: [0.45, 1, 0.75] });
    if (o.blush) k.add(sph(r * 0.17, 10, 6), 0xe89a8c, [side * r * 0.56, y - r * 0.24, z(r * 0.56, -r * 0.24) - r * 0.11], { s: [1, 0.75, 0.6] });
  }
  const ny = -r * 0.1, nz = z(0, ny);
  if (o.nose === 1) k.add(sph(r * 0.13, 10, 8), dark, [0, y + ny, nz + r * 0.1], { s: [0.9, 1.1, 2.1], r: [0.25, 0, 0] });
  else if (o.nose === 2) k.add(sph(r * 0.2, 12, 10), 0xe39a84, [0, y + ny - r * 0.02, nz + r * 0.08]);
  else if (o.nose === 3) k.add(horn([0, y + ny + r * 0.16, nz - 0.01, r * 0.07, 0, y + ny + r * 0.02, nz + r * 0.2, r * 0.1, 0, y + ny - r * 0.2, nz + r * 0.2, r * 0.075, 0, y + ny - r * 0.24, nz + r * 0.06, r * 0.04], 8), dark);
  else if (o.nose !== 4) k.add(sph(r * 0.13, 10, 8), dark, [0, y + ny, nz + r * 0.06], { s: [1, 0.9, 1.1] });
  const my = -r * 0.5, mz = z(0, my) + 0.004, lip = o.lips ?? 0x5a2a33;
  if (o.mouth === 1) k.add(tor(r * 0.26, r * 0.032, 2.2).rotateZ(-H - 1.1), lip, [0, y + my + r * 0.2, mz - r * 0.02], { r: [0.22, 0, 0] });
  else if (o.mouth === 2) k.add(tor(r * 0.24, r * 0.032, 1.9).rotateZ(H - 0.95), lip, [0, y + my - r * 0.26, mz - r * 0.03], { r: [-0.1, 0, 0] });
  else if (o.mouth === 3) { k.add(sph(r * 0.17, 12, 8), 0x4a1f2a, [0, y + my, mz - r * 0.07], { s: [1, 0.8, 0.5] }); k.add(sph(r * 0.1, 8, 6), 0xd9707a, [0, y + my - r * 0.05, mz - r * 0.04], { s: [1, 0.5, 0.5] }); }
  else if (o.mouth === 4) { k.add(sph(r * 0.26, 14, 8), 0x4a1f2a, [0, y + my + r * 0.03, mz - r * 0.1], { s: [1, 0.55, 0.5] }); k.add(rbox(r * 0.36, r * 0.09, r * 0.05, 0.004), C.white, [0, y + my + r * 0.09, mz + r * 0.005]); }
  else if (o.mouth === 5) k.add(sph(r * 0.09, 10, 6), lip, [0, y + my, mz - r * 0.03], { s: [1.3, 0.8, 0.6] });
  else k.add(cap(r * 0.03, r * 0.3), lip, [0, y + my, mz - r * 0.012], { r: [0, 0, H] });
  return { y, r, s, z };
}

/** The usual head of hair: a cap pulled back off the forehead. */
const crop = (k: Kit, hd: Head, col: number, back = 0.6, open = 0.5, puff = 1.045): Kit => k.add(lid(hd.r * puff, open, 24).rotateX(-back), col, [0, hd.y, -0.006], { s: hd.s });
const headTop = (hd: Head): number => hd.y + hd.r * hd.s[1];

/** Spectacles: 1 round wire, 2 heavy square, 3 dark aviators, 4 cat-eye. */
function specs(k: Kit, hd: Head, kind: number, col: number, eye = 0.3, gap = 0.4): void {
  const r = hd.r, er = r * eye, ey = r * 0.12;
  for (const side of [-1, 1]) {
    const x = side * r * gap, ez = hd.z(x, ey) + er * 0.42;
    if (kind === 3) k.add(sph(er * 1.12, 12, 8), 0x23262f, [x, hd.y + ey - er * 0.08, ez - er * 0.1], { s: [1.05, 0.95, 0.3] });
    if (kind === 2) k.add(rbox(er * 2.3, er * 1.9, 0.012, er * 0.4), col, [x, hd.y + ey, ez - 0.004]);
    if (kind === 2) k.add(rbox(er * 1.8, er * 1.4, 0.014, er * 0.3), 0xcfe6ee, [x, hd.y + ey, ez - 0.002]);
    if (kind === 1 || kind === 3) k.add(tor(er * 1.12, r * 0.022), col, [x, hd.y + ey - (kind === 3 ? er * 0.08 : 0), ez]);
    if (kind === 4) k.add(tor(er * 1.08, r * 0.03), col, [x, hd.y + ey, ez], { s: [1.15, 0.9, 1], r: [0, 0, side * 0.25] });
    if (kind === 4) k.add(cone(r * 0.045, r * 0.16, 5), col, [x + side * er * 1.25, hd.y + ey + er * 0.7, ez - 0.004], { r: [0, 0, -side * 1.0] });
    k.add(bar([x + side * er * 1.1, hd.y + ey, ez - 0.01], [side * r * hd.s[0] * 0.98, hd.y + ey * 0.6, -r * 0.05], r * 0.03), col);
  }
  k.add(cap(r * 0.02, r * gap * 2 - er * 2.2), col, [0, hd.y + ey + (kind === 3 ? er * 0.3 : 0), hd.z(0, ey) + er * 0.2], { r: [0, 0, H] });
}

/** A moustache: 0 neat bar, 1 walrus droop, 2 curled tips. */
function stache(k: Kit, hd: Head, col: number, kind = 0): void {
  const r = hd.r, y = hd.y - r * 0.33, z = hd.z(0, -r * 0.33) + r * 0.03;
  for (const side of [-1, 1]) {
    if (kind === 0) k.add(sph(r * 0.15, 10, 8), col, [side * r * 0.14, y, z], { s: [1.3, 0.55, 0.6], r: [0, 0, -side * 0.2] });
    if (kind === 1) k.add(horn([0, y + r * 0.03, z + r * 0.04, r * 0.09, side * r * 0.2, y - r * 0.02, z, r * 0.1, side * r * 0.33, y - r * 0.24, z - r * 0.08, r * 0.07, side * r * 0.34, y - r * 0.36, z - r * 0.1, r * 0.01], 7), col);
    if (kind === 2) k.add(horn([0, y, z + r * 0.03, r * 0.07, side * r * 0.22, y - r * 0.03, z, r * 0.06, side * r * 0.42, y + r * 0.04, z - r * 0.1, r * 0.035, side * r * 0.45, y + r * 0.16, z - r * 0.12, r * 0.008], 7), col);
  }
}

/** A cap with a stiff peak and a badge: post, police. */
function peaked(k: Kit, hd: Head, col: number, band: number, badge: number): void {
  const r = hd.r, y = headTop(hd) - r * 0.52;
  k.add(lathe([r * 0.98, 0, r * 1.0, r * 0.28, r * 1.26, r * 0.5, r * 1.24, r * 0.6, r * 0.6, r * 0.7, 0, r * 0.72]), col, [0, y, 0], { r: [-0.08, 0, 0] });
  k.add(cyl(r * 1.01, r * 1.01, r * 0.16, 20), band, [0, y + r * 0.1, 0], { r: [-0.08, 0, 0] });
  k.add(sph(r * 0.78, 16, 6), C.black, [0, y + r * 0.02, r * 0.78], { s: [1, 0.09, 0.72], r: [0.22, 0, 0] });
  k.add(sph(r * 0.15, 10, 8), badge, [0, y + r * 0.36, r * 1.04], { s: [1, 1.2, 0.4] });
}

// Townsfolk. Each is one person you could describe to a friend; `look` shuffles skin and hair between four casts.

/** Jogger: all legs, headband, ponytail, a race number still pinned on from Sunday. */
function jogger(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.86, waist: 1.0, sh: 1.35, shW: 0.18, neck: 1.41, hipW: 0.082, arm: 0.27, head: 0.16 };
  const skin = SKINS[(look + 1) % 4]!, hair = [BROWN, INK, BLOND, GINGER][look % 4]!, f = frame(k, d);
  const body = trunk(k, f, d, { hipR: 0.15, waistR: 0.122, chestR: 0.16, top: W, topTint: true, bottom: CHARCOAL });
  legs(k, f, d, { r: 0.06, col: skin, shorts: [CHARCOAL, 0.42], shoe: C.lime, sole: C.white });
  arms(k, f, d, { r: 0.045, col: skin, hand: skin });
  const hd = face(k, f, d, { skin, lid: [0.2, 0.1], brow: [hair, 0.12], mouth: 3, blush: true }), r = hd.r;
  crop(k, hd, hair, 0.55, 0.52);
  k.add(tor(r, 0.026).rotateX(H), 0xc8c8c8, [0, hd.y + r * 0.45, -0.004], { s: [0.99, 1, 1.01], r: [-0.14, 0, 0], tint: true });
  for (const s of [-1, 1]) k.add(sph(0.018, 8, 6), C.white, [s * r * 0.97, hd.y - r * 0.06, 0.01]); // earbuds
  k.on(k.joint('dangle', [0, hd.y + r * 0.4, -r * 0.9], f.head));
  k.add(horn([0, hd.y + r * 0.4, -r * 0.8, 0.036, 0, hd.y + r * 0.5, -r * 1.3, 0.055, 0, hd.y + r * 0.1, -r * 1.7, 0.05, 0, hd.y - r * 0.55, -r * 1.72, 0.012], 8), hair);
  k.add(tor(0.042, 0.016), C.tangerine, [0, hd.y + r * 0.44, -r * 1.02], { r: [0.25, 0, 0] });
  // Race number.
  const by = d.waist + 0.19, bz = body.at(by, 0, 0.01)[2];
  k.on(f.spine).add(rbox(0.15, 0.11, 0.012, 0.012), BONE, [0, by, bz], { r: [-0.06, 0, 0] });
  k.add(bx(0.05, 0.015, 0.004), C.black, [0, by + 0.028, bz + 0.008]).add(bar([0.022, by + 0.028, bz + 0.008], [-0.012, by - 0.035, bz + 0.01], 0.015, 0.004), C.black);
  for (const s of [-1, 1]) k.add(sph(0.008, 6, 4), CHROME, [s * 0.062, by + 0.042, bz + 0.008]);
  k.add(wrap(body, d.sh - 0.02, d.neck - 0.02, 0.9, 0, 0.003), skin); // scoop neck
  for (const s of [-1, 1]) k.on(f.knee[s < 0 ? 0 : 1]!).add(cyl(0.056, 0.054, 0.07, 10), C.white, [s * d.hipW, 0.14, 0]); // socks
  k.on(f.elbow[0]!).add(cyl(0.044, 0.044, 0.045, 10), C.white, [-d.shW, wristOf(d) + 0.035, 0]);
  k.on(f.arm[1]!).add(cyl(0.05, 0.05, 0.03, 10), CHARCOAL, [d.shW, d.sh - 0.14, 0]).add(rbox(0.02, 0.1, 0.06, 0.008), C.black, [d.shW + 0.048, d.sh - 0.14, 0]);
  k.on();
  return { hip: d.hip, armOut: 0.1, elbow: 1.2 };
}

/** Postie: peaked cap, shorts in all weathers, a satchel that is never quite shut. */
function postie(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.78, waist: 0.9, sh: 1.25, shW: 0.2, neck: 1.31, hipW: 0.09, arm: 0.26, head: 0.168 };
  const skin = SKINS[(look + 2) % 4]!, hair = [GINGER, INK, BROWN, GREY][look % 4]!, f = frame(k, d);
  const body = trunk(k, f, d, { hipR: 0.178, waistR: 0.175, chestR: 0.192, deep: 0.78, top: W, topTint: true, bottom: NAVY });
  legs(k, f, d, { r: 0.068, col: skin, shin: 0xdfe3e6, shorts: [NAVY, 0.66], shoe: C.black });
  arms(k, f, d, { r: 0.052, col: W, tint: true, fore: skin, hand: skin });
  const hd = face(k, f, d, { skin, lid: [0.3, -0.05], brow: [hair, -0.1, 0.045], nose: 2, mouth: 1 });
  crop(k, hd, hair, 0.9, 0.55);
  stache(k, hd, hair, 0);
  peaked(k, hd, NAVY, C.red, BRASS);
  k.on(f.spine).add(lathe([0.07, d.neck - 0.05, 0.088, d.neck + 0.012], false, 16), 0xc0c0c0, [0, 0, 0.008], { tint: true });
  k.add(wrap(body, d.waist + 0.0, d.sh + 0.03, 0.16, 0, 0.006), 0xd4d4d4, O, { tint: true });
  for (let i = 0; i < 3; i++) k.add(sph(0.012, 6, 4), BONE, body.at(d.waist + 0.06 + i * 0.1, 0, 0.012));
  k.add(wrap(body, d.waist + 0.17, d.waist + 0.26, 0.4, 0.52, 0.007), 0xc4c4c4, O, { tint: true });
  k.add(wrap(body, d.waist + 0.2, d.waist + 0.235, 0.3, -0.52, 0.008), C.red);
  for (const s of [-1, 1]) k.on(f.arm[s < 0 ? 0 : 1]!).add(cyl(0.056, 0.06, 0.03, 10), 0xc0c0c0, [s * d.shW, d.sh - d.arm + 0.03, 0], { tint: true });
  // Satchel on the right hip, strap over the left shoulder.
  k.on(f.spine).add(tor(0.262, 0.016).rotateX(H), LEATHER, [0.01, d.waist + 0.16, 0], { s: [1, 1, 0.7], r: [0, 0, -0.78] });
  k.add(rbox(0.11, 0.25, 0.32, 0.03), 0xb28a52, [-0.265, d.hip + 0.02, 0.02], { r: [0, 0, 0.1] });
  k.add(rbox(0.125, 0.13, 0.33, 0.02), LEATHER, [-0.273, d.hip + 0.1, 0.02], { r: [0, 0, 0.1] });
  k.add(rbox(0.03, 0.04, 0.03, 0.006), BRASS, [-0.34, d.hip + 0.05, 0.02]);
  [[-0.08, 0.3], [0.02, -0.2], [0.1, 0.12]].forEach(([z, a]) => k.add(bx(0.012, 0.13, 0.085), BONE, [-0.25, d.hip + 0.18, z!], { r: [a!, 0, 0.1] }));
  k.on(f.elbow[1]!).add(bx(0.008, 0.11, 0.17), BONE, [d.shW + 0.03, wristOf(d) - 0.08, 0.03], { r: [0.3, 0, 0] });
  k.add(bx(0.01, 0.03, 0.03), C.red, [d.shW + 0.032, wristOf(d) - 0.05, 0.09], { r: [0.3, 0, 0] });
  k.on();
  return { hip: d.hip, armOut: 0.16, hold: [null, [-0.25, -0.5]] };
}

/** Officer: barrel chest, moustache, mirrored shades, a belt with too much on it. */
function officer(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.76, waist: 0.9, sh: 1.27, shW: 0.228, neck: 1.33, hipW: 0.1, arm: 0.26, head: 0.17 };
  const skin = SKINS[look % 4]!, hair = [BROWN, INK, INK, GREY][look % 4]!, f = frame(k, d), DARK = 0x2c3650;
  const body = trunk(k, f, d, { hipR: 0.195, waistR: 0.215, chestR: 0.228, deep: 0.8, top: W, topTint: true, bottom: DARK });
  legs(k, f, d, { r: 0.078, col: DARK, shoe: C.black, boot: 0.09 });
  arms(k, f, d, { r: 0.06, col: W, tint: true, fore: skin, hand: skin });
  const hd = face(k, f, d, { skin, s: [1, 1.06, 0.98], lid: [0.3, 0.2], brow: [hair, 0.25, 0.05], nose: 1, mouth: 2 });
  crop(k, hd, hair, 1.0, 0.5);
  stache(k, hd, hair, 1);
  specs(k, hd, 3, CHROME);
  peaked(k, hd, DARK, C.black, BRASS);
  k.on(f.spine).add(lathe([0.075, d.neck - 0.05, 0.094, d.neck + 0.012], false, 16), 0xc0c0c0, [0, 0, 0.01], { tint: true });
  k.add(wrap(body, d.waist + 0.04, d.neck - 0.04, 0.2, 0, 0.012), C.black); // tie
  k.add(sph(0.03, 8, 6), C.black, body.at(d.neck - 0.045, 0, 0.012), { s: [1, 0.8, 0.6] });
  for (const s of [-1, 1]) {
    k.add(wrap(body, d.waist + 0.18, d.waist + 0.27, 0.36, s * 0.55, 0.007), 0xc4c4c4, O, { tint: true }); // pockets
    k.add(wrap(body, d.waist + 0.25, d.waist + 0.275, 0.38, s * 0.55, 0.011), 0xa8a8a8, O, { tint: true });
    k.add(rbox(0.09, 0.02, 0.05, 0.008), DARK, [s * 0.17, d.sh + 0.052, 0], { r: [0, 0, -s * 0.3] }); // epaulettes
    k.on(f.arm[s < 0 ? 0 : 1]!).add(cyl(0.064, 0.068, 0.03, 10), 0xc0c0c0, [s * d.shW, d.sh - d.arm + 0.03, 0], { tint: true });
    k.on(f.spine);
  }
  k.add(cone(0.04, 0.014, 6).rotateX(H), BRASS, body.at(d.waist + 0.31, 0.55, 0.012), { r: [-0.1, 0.55, 0] }); // badge
  k.add(rbox(0.05, 0.085, 0.035, 0.01), C.black, [0.2, d.sh + 0.01, 0.07], { r: [0, 0, -0.3] }); // shoulder radio
  k.tube([0.21, d.sh + 0.05, 0.07, 0.22, d.sh + 0.16, 0.06], 0.006, C.black);
  // Duty belt.
  k.on(f.hips).add(wrap(body, d.waist - 0.07, d.waist - 0.005, TAU, 0, 0.014), C.black);
  k.add(rbox(0.07, 0.055, 0.02, 0.008), BRASS, body.at(d.waist - 0.04, 0, 0.02));
  k.add(rbox(0.07, 0.16, 0.1, 0.02), C.black, [-0.245, d.waist - 0.11, 0.02], { r: [0, 0, 0.08] }); // holster
  k.add(rbox(0.03, 0.05, 0.04, 0.01), 0x4a4e5c, [-0.262, d.waist - 0.03, 0.03]);
  for (const a of [0.55, -0.6]) k.add(rbox(0.07, 0.085, 0.04, 0.012), C.black, body.at(d.waist - 0.05, a, 0.03), { r: [0, a, 0] });
  for (const s of [-1, 1]) k.add(tor(0.028, 0.007).rotateY(H), CHROME, [0.1 + s * 0.02, d.waist - 0.09, -0.19], { r: [0, 0, s * 0.3] }); // cuffs
  k.on(k.joint('dangle', [0.245, d.waist - 0.03, -0.02], f.hips), true).add(cyl(0.018, 0.018, 0.34, 8), C.black, [0, -0.15, 0]).add(cyl(0.01, 0.01, 0.09, 6), C.black, [0, -0.04, 0.045], { r: [H, 0, 0] });
  for (const s of [-1, 1]) for (const [j, y0, y1] of [[f.leg[s < 0 ? 0 : 1]!, d.hip - 0.04, kneeOf(d)], [f.knee[s < 0 ? 0 : 1]!, kneeOf(d), 0.2]] as number[][]) k.on(j!).add(bar([s * (d.hipW + 0.074), y0!, 0], [s * (d.hipW + 0.068), y1!, 0], 0.012, 0.03), 0x8fa0b3);
  k.on();
  return { hip: d.hip, armOut: 0.26, elbow: 0.3 };
}

/** Chef: tall toque, curled moustache, neckerchief, apron, and the ladle never leaves the hand. */
function chef(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.72, waist: 0.86, sh: 1.2, shW: 0.21, neck: 1.26, hipW: 0.1, arm: 0.25, head: 0.175 };
  const skin = SKINS[(look + 1) % 4]!, hair = [INK, BROWN, GREY, INK][look % 4]!, f = frame(k, d), CHECK = 0x4a4f63;
  const body = trunk(k, f, d, { hipR: 0.225, waistR: 0.255, chestR: 0.225, deep: 0.9, top: W, topTint: true, bottom: CHECK });
  legs(k, f, d, { r: 0.076, col: CHECK, shoe: BONE, sole: 0x9a8f80 });
  arms(k, f, d, { r: 0.058, col: W, tint: true, hand: skin, cuff: 0xc8c8c8 });
  const hd = face(k, f, d, { skin, s: [1.02, 1.04, 1], lid: [0.45, -0.12], brow: [hair, -0.2, 0.05], nose: 2, mouth: 1, blush: true }), r = hd.r, top = headTop(hd);
  crop(k, hd, hair, 1.1, 0.5);
  stache(k, hd, hair, 2);
  k.add(cyl(r * 0.99, r * 0.97, r * 0.5, 20), BONE, [0, top - r * 0.2, 0], { r: [-0.1, 0, 0] });
  k.add(lathe([r * 0.95, 0, r * 1.22, r * 0.25, r * 1.32, r * 0.7, r * 1.15, r * 1.1, r * 0.6, r * 1.3, 0, r * 1.34], true, 24), BONE, [0, top, -0.02], { r: [-0.16, 0, 0.08] });
  ring(7, (sin, cos) => k.add(cap(r * 0.05, r * 0.5), 0xdcd6c8, [sin * r * 1.2, top + r * 0.42, cos * r * 1.2 - 0.045], { r: [-0.16, 0, 0.08] })); // pleats
  k.on(f.spine).add(tor(0.085, 0.03).rotateX(H), C.red, [0, d.neck - 0.01, 0.008], { s: [1, 1.2, 1] });
  k.add(sph(0.036, 8, 6), C.red, [0, d.neck - 0.045, 0.1]).add(cone(0.03, 0.09, 6), C.red, [-0.025, d.neck - 0.1, 0.118], { r: [0.3, 0, 0.25] }).add(cone(0.03, 0.09, 6), C.red, [0.03, d.neck - 0.095, 0.118], { r: [0.3, 0, -0.35] });
  k.add(wrap(body, d.waist + 0.02, d.sh - 0.02, 0.05, -0.02, 0.006), 0xb8b8b8, O, { tint: true }); // jacket overlap
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.add(sph(0.017, 8, 6), BRASS, body.at(d.waist + 0.08 + i * 0.085, s * 0.3, 0.01));
  // Apron: tied at the waist, down past the knees.
  const ap = [0.27, 0.36, 0.275, 0.52, body.rad(d.hip) + 0.03, d.hip, body.rad(d.waist) + 0.012, d.waist + 0.015];
  k.on(f.hips).add(wrap(body, d.waist - 0.015, d.waist + 0.02, TAU, 0, 0.016), 0xe2dccd);
  for (const s of [-1, 1]) k.add(sph(0.045, 8, 6), 0xe2dccd, [s * 0.045, d.waist, -body.rad(d.waist) * body.deep - 0.02], { s: [1.3, 0.8, 0.5], r: [0, 0, s * 0.5] });
  k.on(k.joint('skirt', [0, d.hip + 0.08, 0], f.hips)).add(lathe(ap, false, 40, -1.3, 2.6), BONE, O, { s: [1, 1, body.deep] });
  k.add(lathe([ap[4]! + 0.012, d.hip - 0.12, ap[4]! + 0.012, d.hip - 0.01], false, 40, 0.15, 0.55), 0xe2dccd, O, { s: [1, 1, body.deep] }); // apron pocket
  // Ladle, held up.
  const w = wristOf(d);
  k.on(f.elbow[0]!).add(cyl(0.011, 0.011, 0.34, 6).rotateX(H), 0xb9bec6, [-d.shW, w - 0.05, 0.14]);
  k.add(lid(0.055, 0.5, 10).rotateX(Math.PI - 0.5), 0xb9bec6, [-d.shW, w - 0.035, 0.335]);
  k.on();
  return { hip: d.hip, armOut: 0.24, stride: 0.75, hold: [[-0.2, -1.2], null] };
}

/** Gran: short and stooped, set curls, glasses on a chain, cardigan, and a handbag held like a shield. */
function gran(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.6, waist: 0.74, sh: 1.02, shW: 0.172, neck: 1.08, hipW: 0.085, arm: 0.225, head: 0.162 };
  const skin = SKINS[look % 4]!, hair = [SNOW, 0xc9b8dc, GREY, 0xa9c4d8][look % 4]!, f = frame(k, d);
  const body = trunk(k, f, d, { hipR: 0.2, waistR: 0.175, chestR: 0.182, deep: 0.82, top: W, topTint: true, bottom: PLUM });
  legs(k, f, d, { r: 0.058, col: 0xc9a58c, shoe: 0x6e4a3a, sole: 0x3b2a22 });
  arms(k, f, d, { r: 0.047, col: W, tint: true, hand: skin });
  const hd = face(k, f, d, { skin, s: [0.98, 1.02, 0.98], eye: 0.26, lid: [0.5, -0.15], brow: [hair, -0.2, 0.03], nose: 1, mouth: 5, lips: LIP, blush: true }), r = hd.r;
  // Curls: a set-and-rinse helmet of them.
  crop(k, hd, hair, 0.7, 0.5, 1.03);
  ring(9, (sin, cos, i) => k.add(sph(r * 0.36, 10, 8), hair, [sin * r * 0.78, hd.y + r * (0.62 + (i % 2) * 0.1), cos * r * 0.72 - r * 0.12]));
  ring(8, (sin, cos) => k.add(sph(r * 0.33, 10, 8), hair, [sin * r * 0.95, hd.y + r * 0.2, Math.min(cos, 0.25) * r * 0.95 - r * 0.1]), 0.39);
  k.add(sph(r * 0.48, 12, 8), hair, [0, hd.y + r * 1.0, -r * 0.1]);
  specs(k, hd, 4, C.red, 0.26);
  for (const s of [-1, 1]) k.tube([s * r * 0.95, hd.y, -r * 0.1, s * r * 0.9, hd.y - r * 0.8, -r * 0.05, s * r * 0.45, hd.y - r * 1.15, r * 0.5], 0.005, BRASS); // glasses chain
  k.on(f.spine);
  ring(11, (sin, cos) => k.add(sph(0.014, 6, 4), BONE, [sin * 0.082, d.neck - 0.035 - cos * 0.02, cos * 0.075 + 0.01])); // pearls
  k.add(wrap(body, d.waist - 0.02, d.neck - 0.04, 0.42, 0, 0.004), BONE); // blouse showing down the front
  for (const s of [-1, 1]) k.add(wrap(body, d.waist - 0.03, d.neck - 0.03, 0.09, s * 0.25, 0.009), 0xb4b4b4, O, { tint: true });
  for (let i = 0; i < 3; i++) k.add(sph(0.017, 8, 6), BRASS, body.at(d.waist + 0.03 + i * 0.08, 0.25, 0.016));
  k.add(sph(0.022, 8, 6), C.teal, body.at(d.sh - 0.08, -0.5, 0.008)); // brooch
  // Skirt to the shins, with a hem band.
  k.on(k.joint('skirt', [0, d.hip + 0.06, 0], f.hips)).add(lathe([0.255, 0.24, 0.245, 0.42, 0.218, d.hip, 0.18, d.waist], true, 40), PLUM, O, { s: [1, 1, 0.86] });
  k.add(lathe([0.262, 0.235, 0.258, 0.29], false, 40), shade(PLUM, 0.7), O, { s: [1, 1, 0.86] });
  // Handbag in the crook of the left arm.
  const e = d.sh - d.arm, bx0 = d.shW + 0.005;
  k.on(f.elbow[1]!).add(tor(0.06, 0.009).rotateY(H), 0x5a3a2a, [bx0, e - 0.09, -0.045]);
  k.add(rbox(0.085, 0.15, 0.2, 0.03).rotateX(H), 0x8c3f4a, [bx0, e - 0.09, -0.18]).add(rbox(0.09, 0.05, 0.21, 0.012).rotateX(H), 0x6e2f3a, [bx0, e - 0.09, -0.115]).add(sph(0.014, 6, 4), BRASS, [bx0 + 0.046, e - 0.09, -0.13]);
  k.on();
  return { hip: d.hip, armOut: 0.16, stoop: 0.26, stride: 0.5, hold: [null, [-0.1, -1.5]] };
}

/** Kid: big head, pigtails, a gap where a tooth was, dungaree dress, and a lollipop the size of her face. */
function kid(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.44, waist: 0.54, sh: 0.77, shW: 0.148, neck: 0.82, hipW: 0.07, arm: 0.168, head: 0.185 };
  const skin = SKINS[(look + 3) % 4]!, hair = [GINGER, INK, BLOND, BROWN][look % 4]!, f = frame(k, d), TEE = BONE;
  const body = trunk(k, f, d, { hipR: 0.14, waistR: 0.13, chestR: 0.14, deep: 0.82, top: TEE, bottom: W, bottomTint: true });
  legs(k, f, d, { r: 0.048, col: skin, shin: C.white, shoe: C.red, sole: C.white });
  arms(k, f, d, { r: 0.04, col: TEE, fore: skin, hand: skin });
  const hd = face(k, f, d, { skin, s: [1.02, 1, 1], eye: 0.3, gap: 0.42, lid: [0.05, 0], brow: [hair, -0.12, 0.03], mouth: 4, blush: true }), r = hd.r;
  k.add(bx(r * 0.09, r * 0.1, r * 0.03), 0x4a1f2a, [-r * 0.06, hd.y - r * 0.41, hd.z(0, -r * 0.4) + r * 0.012]); // the gap
  for (const [x, y] of [[-0.55, -0.12], [-0.42, -0.2], [-0.62, -0.26], [0.55, -0.12], [0.42, -0.2], [0.62, -0.26]] as number[][]) k.add(sph(r * 0.028, 6, 4), shade(skin, 0.7), [x! * r, hd.y + y! * r, hd.z(x! * r, y! * r) - r * 0.012]); // freckles
  crop(k, hd, hair, 0.35, 0.5, 1.05);
  k.add(sph(r * 0.5, 12, 8), hair, [0, hd.y + r * 0.7, r * 0.62], { s: [1.5, 0.45, 0.7], r: [0.5, 0, 0] }); // fringe
  for (const s of [-1, 1]) {
    k.on(k.joint('dangle', [s * r * 0.95, hd.y + r * 0.45, -r * 0.1], f.head));
    k.add(sph(0.032, 8, 6), C.tangerine, [s * r * 1.02, hd.y + r * 0.45, -r * 0.1]);
    k.add(horn([s * r * 1.05, hd.y + r * 0.45, -r * 0.1, 0.04, s * r * 1.42, hd.y + r * 0.4, -r * 0.14, 0.065, s * r * 1.62, hd.y - r * 0.05, -r * 0.16, 0.05, s * r * 1.6, hd.y - r * 0.42, -r * 0.14, 0.012], 8), hair);
  }
  // Striped tee under a dungaree dress.
  k.on(f.spine);
  for (const y of [d.waist + 0.03, d.waist + 0.1, d.waist + 0.17]) k.add(wrap(body, y, y + 0.03, TAU, 0, 0.003), C.teal);
  k.add(wrap(body, d.waist - 0.02, d.waist + 0.15, 1.25, 0, 0.01), W, O, { tint: true });
  k.add(wrap(body, d.waist + 0.04, d.waist + 0.1, 0.55, 0, 0.016), 0xc0c0c0, O, { tint: true });
  k.add(wrap(body, d.waist - 0.02, d.waist + 0.06, 1.3, Math.PI, 0.01), W, O, { tint: true });
  for (const s of [-1, 1]) {
    k.add(bar(body.at(d.waist + 0.14, s * 0.5, 0.012), [s * 0.085, d.sh + 0.035, 0.025], 0.03, 0.012), W, O, { tint: true });
    k.add(bar([s * 0.085, d.sh + 0.035, 0.025], body.at(d.waist + 0.05, Math.PI - s * 0.5, 0.012), 0.03, 0.012), W, O, { tint: true });
    k.add(sph(0.013, 6, 4), BRASS, body.at(d.waist + 0.135, s * 0.5, 0.022));
    k.on(f.arm[s < 0 ? 0 : 1]!).add(tor(0.042, 0.009).rotateX(H), C.teal, [s * d.shW, d.sh - 0.1, 0]);
    k.on(f.spine);
  }
  k.on(f.hips).add(lathe([0.205, d.hip - 0.13, 0.172, d.hip, 0.136, d.waist + 0.01], false, 40), W, O, { s: [1, 1, 0.88], tint: true });
  // Lollipop, held up.
  const w = wristOf(d);
  k.on(f.elbow[0]!).add(cyl(0.006, 0.006, 0.2, 5).rotateX(H), BONE, [-d.shW, w - 0.035, 0.1]);
  k.add(cyl(0.075, 0.075, 0.022, 16), C.pink, [-d.shW, w - 0.035, 0.25]);
  for (const s of [-1, 1]) k.add(tor(0.042, 0.009, 4.6).rotateX(H), C.white, [-d.shW, w - 0.035 + s * 0.011, 0.25], { r: [0, s * 1.2, 0] });
  k.on();
  return { hip: d.hip, armOut: 0.2, hold: [[-0.3, -1.45], null] };
}

/** Office worker: jacket, loosened tie, a comb-over, coffee in one hand and the briefcase in the other. */
function clerk(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.8, waist: 0.93, sh: 1.28, shW: 0.196, neck: 1.34, hipW: 0.086, arm: 0.265, head: 0.162 };
  const skin = SKINS[(look + 2) % 4]!, hair = [BROWN, INK, GREY, GINGER][look % 4]!, f = frame(k, d), w = wristOf(d);
  const body = trunk(k, f, d, { hipR: 0.165, waistR: 0.158, chestR: 0.185, top: W, topTint: true, bottom: CHARCOAL });
  legs(k, f, d, { r: 0.066, col: CHARCOAL, shoe: 0x3b2a22 });
  arms(k, f, d, { r: 0.052, col: W, tint: true, hand: skin, cuff: BONE });
  const hd = face(k, f, d, { skin, s: [0.94, 1.14, 0.97], lid: [0.6, -0.1], brow: [hair, -0.15], nose: 1, mouth: 0 }), r = hd.r;
  // Balding, with a comb-over that fools nobody.
  for (const s of [-1, 1]) k.add(sph(r * 0.46, 10, 8), hair, [s * r * 0.76, hd.y + r * 0.2, -r * 0.3], { s: [0.6, 1.2, 1.3] });
  k.add(sph(r * 0.62, 12, 8), hair, [0, hd.y + r * 0.05, -r * 0.7], { s: [1.4, 1.1, 0.6] });
  for (const z of [-0.1, 0.12, 0.34]) k.tube([-r * 0.85, hd.y + r * 0.66, z * r, 0, hd.y + r * 1.13, z * r + 0.01, r * 0.8, hd.y + r * 0.74, z * r + 0.02], 0.011, hair);
  specs(k, hd, 2, C.black);
  // Jacket skirt, shirt front, lapels, tie pulled loose.
  k.on(f.spine).add(lathe([0.19, d.hip - 0.07, 0.186, d.hip + 0.02, 0.166, d.waist + 0.02], false, 40, 0.14, TAU - 0.28), 0xe6e6e6, O, { s: [1, 1, 0.78], tint: true });
  k.add(wrap(body, d.waist + 0.1, d.neck - 0.01, 0.52, 0, 0.004), BONE);
  for (const s of [-1, 1]) k.add(wrap(body, d.waist + 0.08, d.sh + 0.035, 0.13, s * 0.31, 0.009), 0xb0b0b0, O, { tint: true });
  k.add(wrap(body, d.waist + 0.13, d.neck - 0.06, 0.13, 0.03, 0.01), C.red).add(sph(0.019, 8, 6), C.red, body.at(d.neck - 0.07, 0.02, 0.008), { s: [1, 0.9, 0.6] });
  k.add(lathe([0.068, d.neck - 0.045, 0.082, d.neck + 0.012], false, 16), BONE, [0, 0, 0.006]);
  k.add(wrap(body, d.sh - 0.115, d.sh - 0.1, 0.26, -0.68, 0.011), BONE); // pocket square
  for (const y of [d.waist + 0.0, d.waist + 0.06]) k.add(sph(0.012, 6, 4), C.black, body.at(y, 0.06, 0.012));
  // Briefcase hangs from the left hand; a paper cup rides in the right.
  k.on(f.elbow[1]!).add(rbox(0.075, 0.25, 0.36, 0.03), 0x5a3a2a, [d.shW + 0.01, w - 0.24, 0.02]);
  k.add(tor(0.045, 0.01, Math.PI).rotateY(H), C.black, [d.shW + 0.01, w - 0.115, 0.02]);
  for (const z of [-0.1, 0.14]) k.add(rbox(0.082, 0.04, 0.03, 0.006), BRASS, [d.shW + 0.01, w - 0.13, z]);
  k.on(f.elbow[0]!).add(cyl(0.034, 0.028, 0.1, 10).rotateX(H), BONE, [-d.shW, w - 0.03, 0.07]);
  k.add(cyl(0.036, 0.036, 0.016, 10).rotateX(H), C.black, [-d.shW, w - 0.03, 0.125]).add(cyl(0.0335, 0.031, 0.04, 10).rotateX(H), 0xb28a52, [-d.shW, w - 0.03, 0.07]);
  k.on();
  return { hip: d.hip, armOut: 0.12, stoop: 0.1, hold: [[-0.25, -1.3], [0, 0]] };
}

/** Punk: mohawk, studded vest, torn black jeans, boots made for stamping. */
function punk(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.84, waist: 0.97, sh: 1.32, shW: 0.186, neck: 1.38, hipW: 0.084, arm: 0.27, head: 0.158 };
  const skin = SKINS[look % 4]!, hair = [C.pink, C.lime, C.teal, C.tangerine][look % 4]!, f = frame(k, d), JEANS = 0x26242e;
  const body = trunk(k, f, d, { hipR: 0.146, waistR: 0.13, chestR: 0.165, top: W, topTint: true, bottom: JEANS });
  legs(k, f, d, { r: 0.056, col: JEANS, shoe: C.black, sole: MUSTARD, boot: 0.13 });
  arms(k, f, d, { r: 0.045, col: skin, hand: skin });
  const hd = face(k, f, d, { skin, s: [0.95, 1.12, 0.98], lid: [0.55, 0.25], brow: [INK, 0.3, 0.04], nose: 1, mouth: 2 }), r = hd.r;
  k.add(lid(r * 1.02, 0.52, 20).rotateX(-0.55), shade(skin, 0.7), [0, hd.y, -0.004], { s: hd.s }); // shaved sides
  for (let i = 0; i < 7; i++) { const a = -0.8 + i * 0.4, tall = r * (1.5 - Math.abs(i - 2) * 0.13); k.add(cone(r * 0.26, tall, 6), hair, [0, hd.y + Math.cos(a) * (r * 1.0 + tall * 0.42), -Math.sin(a) * (r * 0.95 + tall * 0.42) - 0.01], { r: [-a, 0, 0], s: [0.5, 1, 1.2] }); }
  k.add(tor(r * 0.07, r * 0.018), CHROME, [0, hd.y - r * 0.26, hd.z(0, -r * 0.2) + r * 0.08], { r: [0.3, 0, 0] }); // nose ring
  for (const y of [0.1, -0.08]) k.add(tor(r * 0.07, r * 0.02).rotateY(H), CHROME, [-r * 1.0, hd.y + y * r - r * 0.1, -r * 0.05]);
  // Vest: popped collar, studs, pins, a patch on the back.
  k.on(f.spine).add(lathe([0.085, d.neck - 0.04, 0.11, d.neck + 0.05], false, 30, 0.5, TAU - 1.0), 0xa8a8a8, O, { tint: true });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.add(cone(0.016, 0.04, 5), CHROME, [s * (0.1 + i * 0.035), d.sh + 0.058 - i * 0.014, 0.0], { r: [0, 0, -s * (0.25 + i * 0.2)] });
  k.add(wrap(body, d.waist, d.sh + 0.02, 0.07, 0, 0.006), CHROME); // zip
  [[-0.55, 0.26, C.yellow], [-0.4, 0.19, C.red], [0.5, 0.12, BONE]].forEach(([a, y, c]) => k.add(cyl(0.02, 0.02, 0.008, 8).rotateX(H), c!, body.at(d.waist + y!, a!, 0.005), { r: [-0.1, a!, 0] }));
  k.add(cyl(0.085, 0.085, 0.008, 14).rotateX(H), BONE, body.at(d.waist + 0.2, Math.PI, 0.006));
  for (const a of [0.78, -0.78]) k.add(bx(0.13, 0.022, 0.006), C.black, body.at(d.waist + 0.2, Math.PI, 0.012), { r: [0, 0, a] });
  for (const s of [-1, 1]) {
    k.on(f.arm[s < 0 ? 0 : 1]!).add(tor(0.046, 0.007).rotateX(H), JEANS, [s * d.shW, d.sh - 0.13, 0]).add(tor(0.046, 0.005).rotateX(H), JEANS, [s * d.shW, d.sh - 0.16, 0]);
    k.on(f.elbow[s < 0 ? 0 : 1]!).add(cyl(0.045, 0.045, 0.05, 10), C.black, [s * d.shW, wristOf(d) + 0.035, 0]);
    ring(5, (sin, cos) => k.add(cone(0.01, 0.03, 4), CHROME, [s * d.shW + sin * 0.052, wristOf(d) + 0.035, cos * 0.052], { r: [cos * H, 0, -sin * H] }));
  }
  k.on(f.knee[0]!).add(sph(0.045, 8, 6), skin, [-d.hipW, kneeOf(d) - 0.01, 0.028], { s: [1, 0.8, 0.6] }); // torn knee
  k.on(f.hips).add(wrap(body, d.waist - 0.05, d.waist - 0.005, TAU, 0, 0.01), C.black);
  ring(8, (sin, cos, _i, a) => k.add(cone(0.012, 0.03, 4), CHROME, body.at(d.waist - 0.03, a, 0.02), { r: [cos * H, 0, -sin * H] }));
  k.add(tor(0.1, 0.007, 2.6).rotateZ(-H - 1.3).rotateY(H), CHROME, [0.158, d.waist - 0.03, 0.0]); // wallet chain
  k.on();
  return { hip: d.hip, armOut: 0.12, stoop: 0.06 };
}

/** Builder: hard hat, hi-vis vest, forearms like hams, a hammer swinging from the belt and lunch in hand. */
function builder(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.78, waist: 0.92, sh: 1.3, shW: 0.242, neck: 1.36, hipW: 0.1, arm: 0.27, head: 0.172 };
  const skin = SKINS[(look + 2) % 4]!, hair = [INK, BROWN, GINGER, INK][look % 4]!, f = frame(k, d), SHIRT = 0x8fa0b3, BOOT = 0xb8864e, w = wristOf(d), PALE = 0xeef1f3;
  const body = trunk(k, f, d, { hipR: 0.19, waistR: 0.205, chestR: 0.242, deep: 0.76, top: SHIRT, bottom: DENIM });
  legs(k, f, d, { r: 0.08, col: DENIM, shoe: BOOT, sole: 0x3b2a22, boot: 0.1 });
  arms(k, f, d, { r: 0.066, col: SHIRT, fore: skin, hand: 0xd9a441 });
  const hd = face(k, f, d, { skin, s: [1.02, 1.04, 1], lid: [0.35, 0.08], brow: [hair, 0.1, 0.05], nose: 2, mouth: 0 }), r = hd.r, top = headTop(hd);
  k.add(sph(r * 0.99, 18, 10), shade(skin, 0.78), [0, hd.y - r * 0.28, 0.0], { s: [0.99, 0.72, 0.98] }); // stubble
  k.add(lid(r * 1.03, 0.5, 20).rotateX(-1.0), hair, [0, hd.y, -0.004], { s: hd.s });
  k.add(lid(r * 1.16, 0.46, 26), C.yellow, [0, top - r * 1.0, -0.005], { s: [1, 1.02, 1.08] });
  k.add(cyl(r * 1.2, r * 1.24, r * 0.07, 24), C.yellow, [0, top - r * 0.86, r * 0.1], { s: [1, 1, 1.18], r: [-0.06, 0, 0] });
  for (const x of [-0.3, 0, 0.3]) k.add(cap(r * 0.07, r * 1.3).rotateX(H), 0xd9b84a, [x * r, top + r * (0.16 - Math.abs(x) * 0.25), -0.005], { s: [1, 0.6, 1] });
  k.add(cyl(0.008, 0.008, 0.11, 5).rotateX(H), MUSTARD, [r * 1.0, hd.y + r * 0.08, 0.0]); // pencil behind the ear
  // Hi-vis vest, open down the front, two bright bands and braces.
  k.on(f.spine).add(wrap(body, d.waist - 0.05, d.sh + 0.045, TAU - 0.5, Math.PI, 0.014), W, O, { tint: true });
  for (const y of [d.waist + 0.0, d.waist + 0.12]) k.add(wrap(body, y, y + 0.045, TAU - 0.52, Math.PI, 0.019), PALE);
  for (const s of [-1, 1]) k.add(wrap(body, d.waist + 0.165, d.sh + 0.035, 0.11, s * 0.7, 0.019), PALE);
  for (const s of [-1, 1]) k.on(f.arm[s < 0 ? 0 : 1]!).add(tor(0.062, 0.014).rotateX(H), shade(SHIRT, 0.8), [s * d.shW, d.sh - d.arm + 0.02, 0]); // rolled sleeves
  // Tool belt: pouch, tape, and a hammer on a loop.
  k.on(f.hips).add(wrap(body, d.waist - 0.08, d.waist - 0.02, TAU, 0, 0.018), LEATHER);
  k.add(rbox(0.1, 0.12, 0.06, 0.02), LEATHER, body.at(d.waist - 0.12, -0.6, 0.04), { r: [0, -0.6, 0] });
  k.add(rbox(0.055, 0.055, 0.03, 0.012), C.yellow, body.at(d.waist - 0.06, 0.4, 0.03), { r: [0, 0.4, 0] });
  k.add(rbox(0.06, 0.045, 0.02, 0.008), BRASS, body.at(d.waist - 0.05, 0, 0.024));
  k.on(k.joint('dangle', [0.225, d.waist - 0.05, 0], f.hips), true).add(cyl(0.014, 0.016, 0.26, 6), C.wood, [0, -0.12, 0]).add(rbox(0.045, 0.045, 0.13, 0.01), 0x6a707c, [0, 0.01, 0.01]);
  // Lunchbox.
  k.on(f.elbow[1]!).add(rbox(0.1, 0.13, 0.2, 0.025), C.teal, [d.shW + 0.01, w - 0.17, 0.01]).add(tor(0.04, 0.008, Math.PI).rotateY(H), CHROME, [d.shW + 0.01, w - 0.105, 0.01]).add(bx(0.104, 0.012, 0.204), 0x237a75, [d.shW + 0.01, w - 0.14, 0.01]);
  k.on();
  return { hip: d.hip, armOut: 0.26, elbow: 0.3, hold: [null, [0, -0.1]] };
}

/** Gardener: straw hat with a flower in it, white beard, dungarees, wellies, and a watering can that drips. */
function gardener(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.7, waist: 0.84, sh: 1.16, shW: 0.21, neck: 1.22, hipW: 0.1, arm: 0.245, head: 0.172 };
  const skin = SKINS[(look + 1) % 4]!, hair = [SNOW, GREY, SNOW, 0xd8cfc0][look % 4]!, f = frame(k, d), SHIRT = 0xe9dfc8, WELLY = 0x4a8853, w = wristOf(d);
  const body = trunk(k, f, d, { hipR: 0.225, waistR: 0.25, chestR: 0.22, deep: 0.9, top: SHIRT, bottom: W, bottomTint: true });
  legs(k, f, d, { r: 0.08, col: W, tint: true, shin: WELLY, shoe: WELLY, sole: 0x2f5a37, boot: 0.2 });
  arms(k, f, d, { r: 0.057, col: SHIRT, fore: skin, hand: 0xc9963c });
  const hd = face(k, f, d, { skin, s: [1.02, 1.02, 1], lid: [0.5, -0.2], brow: [hair, -0.25, 0.06], nose: 2, mouth: 4, blush: true }), r = hd.r, top = headTop(hd);
  k.add(sph(r * 0.98, 18, 10), hair, [0, hd.y - r * 0.56, r * 0.03], { s: [1.03, 0.72, 0.98] }); // beard
  k.add(sph(r * 0.5, 12, 8), hair, [0, hd.y - r * 1.08, r * 0.4], { s: [1.1, 0.8, 0.8] });
  stache(k, hd, hair, 0);
  k.add(lid(r * 1.03, 0.5, 20).rotateX(-1.1), hair, [0, hd.y, -0.004], { s: hd.s });
  // Straw hat.
  k.add(lathe([r * 0.9, 0, r * 2.0, -r * 0.1, r * 2.08, -r * 0.06, r * 0.9, r * 0.06], false, 40), 0xdcc27a, [0, top - r * 0.42, 0], { r: [-0.1, 0, 0.04] });
  k.add(lathe([r * 0.93, 0, r * 0.86, r * 0.5, r * 0.6, r * 0.62, 0, r * 0.64], true, 30), 0xdcc27a, [0, top - r * 0.4, 0], { r: [-0.1, 0, 0.04] });
  k.add(cyl(r * 0.9, r * 0.935, r * 0.16, 24), W, [0, top - r * 0.3, 0.005], { r: [-0.1, 0, 0.04], tint: true });
  ring(5, (sin, cos) => k.add(sph(r * 0.11, 8, 6), C.pink, [r * 0.62 + sin * r * 0.13, top - r * 0.22 + cos * r * 0.13, r * 0.74]), 0.3);
  k.add(sph(r * 0.09, 8, 6), C.yellow, [r * 0.62, top - r * 0.22, r * 0.78]);
  // Dungarees: bib, pocket, straps and buttons; shirt sleeves rolled.
  k.on(f.spine).add(wrap(body, d.waist - 0.04, d.sh - 0.09, 1.7, 0, 0.012), W, O, { tint: true });
  k.add(wrap(body, d.waist + 0.08, d.waist + 0.17, 0.7, 0, 0.02), 0xc0c0c0, O, { tint: true });
  k.add(wrap(body, d.waist - 0.04, d.waist + 0.1, 1.7, Math.PI, 0.012), W, O, { tint: true });
  for (const s of [-1, 1]) {
    k.add(wrap(body, d.sh - 0.1, d.sh + 0.045, 0.2, s * 0.6, 0.013), W, O, { tint: true });
    k.add(wrap(body, d.waist + 0.08, d.sh + 0.045, 0.2, Math.PI + s * 0.55, 0.013), W, O, { tint: true });
    k.add(sph(0.018, 8, 6), BRASS, body.at(d.sh - 0.105, s * 0.6, 0.024));
    k.on(f.arm[s < 0 ? 0 : 1]!).add(tor(0.054, 0.013).rotateX(H), shade(SHIRT, 0.82), [s * d.shW, d.sh - d.arm + 0.02, 0]);
    k.on(f.spine);
  }
  k.add(lathe([0.07, d.neck - 0.05, 0.09, d.neck + 0.012], false, 16), shade(SHIRT, 0.86), [0, 0, 0.01]);
  k.on(f.hips).add(cyl(0.012, 0.01, 0.12, 5), C.wood, [0.1, d.hip + 0.09, -0.215], { r: [0.15, 0, 0.1] }).add(sph(0.03, 8, 6), 0x9aa3ad, [0.105, d.hip + 0.17, -0.225], { s: [0.9, 1.5, 0.25] }); // trowel in the back pocket
  // Watering can.
  const x = d.shW + 0.01;
  k.on(f.elbow[1]!).add(cyl(0.085, 0.095, 0.17, 14), C.teal, [x, w - 0.22, 0.03]);
  k.add(tor(0.07, 0.01, Math.PI).rotateY(H), C.teal, [x, w - 0.13, 0.03]);
  k.add(horn([x, w - 0.27, 0.1, 0.022, x, w - 0.2, 0.2, 0.018, x, w - 0.12, 0.27, 0.014], 7), C.teal).add(cone(0.035, 0.04, 8).rotateX(-2.2), 0x237a75, [x, w - 0.105, 0.283]);
  k.on();
  return { hip: d.hip, armOut: 0.22, stride: 0.85, hold: [null, [0, -0.12]] };
}

const PEOPLE = [jogger, postie, officer, chef, gran, kid, clerk, punk, builder, gardener];

// Academy folk. Robes take the tint; hats, beards and what they carry tell them apart.

/** A pointed hat that has stopped standing straight: brim `brim` head-radii wide, `tall` head-radii high, its top half flopping toward `crook` (-1 or 1). */
function pointy(k: Kit, f: Frame, hd: Head, tall: number, brim: number, crook: number, col: number, tint: boolean, band: number): void {
  const r = hd.r, y = headTop(hd) - r * 0.5, t = tall * r, c = crook * t;
  k.on(f.head);
  if (brim > 0) k.add(lathe([r * 0.9, 0.0, r * brim, -r * 0.1, r * (brim + 0.07), -r * 0.05, r * 0.9, r * 0.09], false, 44), col, [0, y, 0], { r: [-0.12, 0, 0.05 * crook], tint });
  k.add(horn([0, y - r * 0.02, 0, r * 0.99, 0, y + t * 0.16, -t * 0.02, r * 0.86, 0, y + t * 0.34, -t * 0.045, r * 0.68, c * 0.03, y + t * 0.56, -t * 0.08, r * 0.47], 18), col, O, { tint });
  k.add(cyl(r * 0.965, r * 1.0, r * 0.2, 24), band, [0, y + r * 0.1, -0.002], { r: [-0.08, 0, 0] });
  k.add(rbox(r * 0.34, r * 0.3, r * 0.1, 0.01), BRASS, [0, y + r * 0.1, r * 0.97], { r: [-0.08, 0, 0] });
  k.add(rbox(r * 0.18, r * 0.15, r * 0.12, 0.006), band, [0, y + r * 0.1, r * 0.975], { r: [-0.08, 0, 0] });
  k.on(k.joint('dangle', [c * 0.03, y + t * 0.54, -t * 0.08], f.head));
  k.add(horn([c * 0.025, y + t * 0.52, -t * 0.075, r * 0.5, c * 0.07, y + t * 0.7, -t * 0.1, r * 0.36, c * 0.2, y + t * 0.86, -t * 0.1, r * 0.22, c * 0.38, y + t * 0.93, -t * 0.06, r * 0.11, c * 0.52, y + t * 0.86, -t * 0.01, r * 0.03], 12), col, O, { tint });
  k.on(f.head);
}

/** Wide sleeves that hang open at the wrist. */
function bells(k: Kit, f: Frame, d: Dims, r0: number, r1: number, shadeOf = 0xd8d8d8): void {
  const e = d.sh - d.arm, w = wristOf(d);
  [-1, 1].forEach((s, i) => k.on(f.elbow[i]!).add(lathe([r1, w - 0.015, r1 * 0.96, w + 0.03, r0, e - 0.01], true, 20), shadeOf, [s * d.shW, 0, -r1 * 0.25], { s: [0.8, 1, 1.25], tint: true }));
  k.on();
}

/** Apprentice: robe a size too big, striped scarf, floppy cap, a wand held like it might go off and a library book overdue. */
function apprentice(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.66, waist: 0.78, sh: 1.08, shW: 0.165, neck: 1.14, hipW: 0.075, arm: 0.225, head: 0.172 };
  const skin = SKINS[(look + 1) % 4]!, hair = [GINGER, INK, BROWN, BLOND][look % 4]!, f = frame(k, d), w = wristOf(d);
  const body = trunk(k, f, d, { hipR: 0.15, waistR: 0.135, chestR: 0.16, deep: 0.78, top: W, topTint: true, bottom: CHARCOAL });
  legs(k, f, d, { r: 0.055, col: CHARCOAL, shoe: 0x5a3a2a, sole: 0x2b2430 });
  arms(k, f, d, { r: 0.045, col: W, tint: true, hand: skin });
  bells(k, f, d, 0.05, 0.085);
  const hd = face(k, f, d, { skin, s: [1, 1.02, 0.99], eye: 0.31, lid: [0.1, -0.1], brow: [hair, -0.2, 0.03], mouth: 3, blush: true }), r = hd.r;
  for (const [x, y] of [[-0.5, -0.14], [-0.36, -0.22], [0.5, -0.14], [0.36, -0.22], [0, -0.02]] as number[][]) k.add(sph(r * 0.028, 6, 4), shade(skin, 0.7), [x! * r, hd.y + y! * r, hd.z(x! * r, y! * r) - r * 0.012]);
  crop(k, hd, hair, 0.75, 0.52, 1.05);
  for (const [x, a] of [[-0.5, 0.5], [-0.15, 0.15], [0.2, -0.2], [0.55, -0.55]] as number[][]) k.add(cone(r * 0.2, r * 0.5, 5), hair, [x! * r, hd.y + r * 0.72, hd.z(x! * r, r * 0.6) + r * 0.05], { r: [2.3, 0, a!], s: [1, 1, 0.5] }); // fringe
  pointy(k, f, hd, 2.3, 0, look % 2 ? 1 : -1, 0x9a9a9a, true, C.tangerine);
  // Shirt collar, robe open below the belt, scarf.
  k.on(f.spine).add(wrap(body, d.waist + 0.06, d.neck - 0.02, 0.4, 0, 0.004), BONE);
  for (const s of [-1, 1]) k.add(wrap(body, d.waist + 0.02, d.sh + 0.03, 0.1, s * 0.24, 0.009), 0xb0b0b0, O, { tint: true });
  k.add(wrap(body, d.waist - 0.03, d.waist + 0.025, TAU, 0, 0.012), LEATHER).add(rbox(0.05, 0.05, 0.02, 0.008), BRASS, body.at(d.waist, 0, 0.018));
  [0, 1, 2].forEach((i) => k.add(tor(0.085, 0.03 - i * 0.002).rotateX(H), i % 2 ? BONE : C.teal, [0, d.neck - 0.025 + i * 0.026, 0.004], { s: [1, 0.75, 1.05] }));
  k.on(k.joint('dangle', [0.07, d.neck - 0.04, 0.09], f.spine), true);
  for (let i = 0; i < 6; i++) k.add(rbox(0.075, 0.052, 0.022, 0.006), i % 2 ? BONE : C.teal, [0.004 * i, -0.02 - i * 0.05, 0.012 + Math.min(i, 2) * 0.012]);
  for (const x of [-0.025, 0, 0.025]) k.add(cyl(0.005, 0.003, 0.04, 4), C.teal, [0.024 + x, -0.31, 0.036]);
  k.on(k.joint('skirt', [0, d.hip + 0.05, 0], f.hips)).add(lathe([0.23, 0.33, 0.215, 0.48, 0.172, d.hip, 0.142, d.waist], true, 40, 0.2, TAU - 0.4), W, O, { s: [1, 1, 0.82], tint: true });
  k.add(lathe([0.236, 0.325, 0.232, 0.37], false, 40, 0.2, TAU - 0.4), 0xa8a8a8, O, { s: [1, 1, 0.82], tint: true });
  // Wand up, book under the other arm.
  k.on(f.elbow[0]!).add(horn([-d.shW, w - 0.04, -0.03, 0.012, -d.shW, w - 0.04, 0.12, 0.009, -d.shW, w - 0.035, 0.3, 0.005], 5), C.woodDark);
  k.add(sph(0.022, 8, 6), C.portal, [-d.shW, w - 0.034, 0.31], { glow: true });
  k.on(f.spine).add(rbox(0.06, 0.21, 0.16, 0.012), 0x8c3f4a, [d.shW - 0.005, d.waist + 0.1, 0.06], { r: [0.25, 0, -0.08] }).add(bx(0.045, 0.19, 0.012), BONE, [d.shW - 0.003, d.waist + 0.123, 0.138], { r: [0.25, 0, -0.08] });
  k.on();
  return { hip: d.hip, armOut: 0.16, stride: 0.8, hold: [[-0.3, -1.3], [0.12, -0.75]] };
}

/** Archmage: tall, thin, a beard to the belt, a hat with one patch too many and a staff that hums. */
function archmage(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.88, waist: 1.02, sh: 1.4, shW: 0.185, neck: 1.46, hipW: 0.08, arm: 0.29, head: 0.165 };
  const skin = SKINS[look % 4]!, hair = [SNOW, GREY, SNOW, 0xd8d2c4][look % 4]!, f = frame(k, d), w = wristOf(d);
  const body = trunk(k, f, d, { hipR: 0.15, waistR: 0.135, chestR: 0.168, top: W, topTint: true, bottom: W, bottomTint: true });
  legs(k, f, d, { r: 0.055, col: CHARCOAL, shoe: 0x4a3328 });
  arms(k, f, d, { r: 0.046, col: W, tint: true, hand: skin });
  bells(k, f, d, 0.052, 0.115);
  const hd = face(k, f, d, { skin, s: [0.93, 1.16, 0.97], eye: 0.27, lid: [0.55, -0.12], nose: 3, mouth: 4 }), r = hd.r;
  for (const s of [-1, 1]) k.add(horn([s * r * 0.12, hd.y + r * 0.5, hd.z(r * 0.2, r * 0.45) + r * 0.02, r * 0.07, s * r * 0.45, hd.y + r * 0.58, hd.z(r * 0.45, r * 0.5) + r * 0.05, r * 0.1, s * r * 0.82, hd.y + r * 0.42, hd.z(r * 0.8, r * 0.4) + r * 0.02, r * 0.03], 6), hair); // brows like awnings
  k.add(lid(r * 1.04, 0.56, 24).rotateX(-1.25), hair, [0, hd.y, -0.004], { s: hd.s });
  for (const a of [-1.05, -0.52, 0, 0.52, 1.05]) k.add(horn([Math.sin(a) * r * 0.62, hd.y + r * 0.35, -Math.cos(a) * r * 0.62, r * 0.34, Math.sin(a) * r * 0.86, hd.y - r * 0.6, -Math.cos(a) * r * 0.8 - r * 0.1, r * 0.3, Math.sin(a) * r * 0.8, hd.y - r * (1.5 + Math.cos(a * 3) * 0.2), -Math.cos(a) * r * 0.7 - r * 0.3, r * 0.2, Math.sin(a) * r * 0.9, hd.y - r * (2.0 + Math.cos(a * 3) * 0.25), -Math.cos(a) * r * 0.74 - r * 0.42, r * 0.03], 7), hair); // hair down the back, in locks
  // Beard: wide at the jaw, tapering to a point at the belt.
  k.add(horn([0, hd.y - r * 0.38, r * 0.5, r * 0.62, 0, hd.y - r * 1.2, r * 0.72, r * 0.6, 0, hd.y - r * 2.3, r * 0.74, r * 0.36, 0.01, hd.y - r * 3.2, r * 0.66, r * 0.14, 0.03, hd.y - r * 3.7, r * 0.62, r * 0.02], 12), hair, O, { s: [1.25, 1, 1] });
  stache(k, hd, hair, 1);
  pointy(k, f, hd, 3.4, 1.85, look % 2 ? -1 : 1, 0xb4b4b4, true, 0x7a7a7a);
  k.add(rbox(r * 0.36, r * 0.34, r * 0.06, 0.01), MUSTARD, [-r * 0.5, headTop(hd) + r * 0.55, r * 0.5], { r: [-0.3, -0.75, 0.2] }); // the patch
  // Rope belt, stars round the hem, a long robe on a skirt joint.
  k.on(f.spine).add(wrap(body, d.waist + 0.0, d.sh + 0.03, 0.12, 0, 0.008), 0xa0a0a0, O, { tint: true });
  k.on(f.hips).add(wrap(body, d.waist - 0.035, d.waist + 0.01, TAU, 0, 0.014), MUSTARD);
  k.on(k.joint('dangle', [0.09, d.waist - 0.02, 0.1], f.hips), true).add(cyl(0.012, 0.012, 0.26, 5), MUSTARD, [0, -0.13, 0.01]).add(cone(0.03, 0.08, 6), MUSTARD, [0, -0.29, 0.01], { r: [Math.PI, 0, 0] }).add(sph(0.022, 8, 6), MUSTARD, [0, -0.255, 0.01]);
  const robe = [0.275, 0.05, 0.262, 0.3, 0.2, d.hip, 0.142, d.waist + 0.01];
  k.on(k.joint('skirt', [0, d.hip + 0.06, 0], f.hips)).add(lathe(robe, true, 40), W, O, { s: [1, 1, 0.86], tint: true });
  k.add(lathe([0.282, 0.045, 0.277, 0.12], false, 40), 0x9a9a9a, O, { s: [1, 1, 0.86], tint: true });
  ring(9, (sin, cos, i) => k.add(cone(0.02, 0.012, 5).rotateX(H), C.yellow, [sin * 0.277, 0.2 + (i % 3) * 0.06, cos * 0.277 * 0.86], { r: [0, Math.atan2(sin, cos), 0] }), 0.3);
  // Staff: taller than he is, a knot at the top with something alight in it.
  // Built leaning the way the arm that holds it leans, so it stands straight in his grip.
  const sx = -d.shW - 0.005, sy = w - 0.045, at = (t: number, dx = 0, dy = 0): number[] => [sx - 0.366 * t + dx, sy - 0.025 * t + dy, 0.93 * t];
  k.on(f.elbow[0]!).add(horn([...at(-1.16), 0.02, ...at(-0.4, 0.01), 0.024, ...at(0.3, -0.01), 0.022, ...at(0.7), 0.026, ...at(0.84, 0.03, 0.04), 0.03, ...at(0.91, 0.02, 0.1), 0.024, ...at(0.86, -0.03, 0.11), 0.016], 8), C.woodDark);
  k.add(sph(0.045, 12, 8), 0xffd27a, [at(0.84)[0]! + 0.005, at(0.84)[1]! + 0.06, at(0.84)[2]!], { glow: true });
  k.add(tor(0.03, 0.008), MUSTARD, at(0.62) as V3, { r: [0, -0.37, 0] });
  k.on();
  return { hip: d.hip, armOut: 0.14, stoop: 0.08, stride: 0.42, hold: [[-0.35, -1.22, 0.4], null] };
}

/** Hedge witch: wide hat, shawl, a grin with one tooth in it, a basket of mushrooms and a cat that rides for free. */
function witch(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.7, waist: 0.84, sh: 1.16, shW: 0.19, neck: 1.22, hipW: 0.09, arm: 0.24, head: 0.175 };
  const skin = SKINS[(look + 2) % 4]!, hair = [GINGER, GREY, INK, SNOW][look % 4]!, f = frame(k, d), w = wristOf(d), DUSK = 0x3d3550, WOOL = 0xddd5c2;
  const body = trunk(k, f, d, { hipR: 0.22, waistR: 0.205, chestR: 0.205, deep: 0.86, top: W, topTint: true, bottom: W, bottomTint: true });
  legs(k, f, d, { r: 0.058, col: BONE, shoe: C.black });
  arms(k, f, d, { r: 0.05, col: W, tint: true, hand: skin });
  const hd = face(k, f, d, { skin, s: [1.02, 1.02, 1], eye: 0.3, lid: [0.4, 0.12], brow: [hair, 0.2, 0.04], nose: 3, mouth: 4, blush: true }), r = hd.r;
  k.add(sph(r * 0.05, 6, 4), shade(skin, 0.72), [r * 0.1, hd.y - r * 0.1, hd.z(0, -r * 0.1) + r * 0.2]); // wart
  k.add(bx(r * 0.16, r * 0.1, r * 0.03), 0x4a1f2a, [r * 0.08, hd.y - r * 0.41, hd.z(0, -r * 0.4) + r * 0.012]).add(bx(r * 0.1, r * 0.1, r * 0.03), 0x4a1f2a, [-r * 0.13, hd.y - r * 0.41, hd.z(0, -r * 0.4) + r * 0.012]); // one tooth left
  crop(k, hd, hair, 0.8, 0.5, 1.04);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) k.add(sph(r * (0.34 - i * 0.03), 10, 8), hair, [s * r * (0.95 + (i % 2) * 0.16), hd.y + r * (0.3 - i * 0.3), -r * 0.12 - (i % 2) * r * 0.1]); // frizz
  pointy(k, f, hd, 2.9, 2.0, look % 2 ? 1 : -1, DUSK, false, 0xd0d0d0);
  k.on(f.spine);
  // Shawl: over the shoulders, a point down the back, pinned in front.
  k.add(wrap(body, d.sh - 0.13, d.sh + 0.05, TAU, 0, 0.022), WOOL);
  k.add(wrap(body, d.waist + 0.02, d.sh - 0.12, 1.5, Math.PI, 0.018), WOOL).add(wrap(body, d.waist - 0.08, d.waist + 0.03, 0.7, Math.PI, 0.016), WOOL);
  ring(9, (_s, _c, i) => k.add(cyl(0.006, 0.004, 0.05, 4), WOOL, body.at(d.waist + (Math.abs(i - 4) > 1 ? 0.0 : -0.1), Math.PI + (i - 4) * 0.17, 0.018)));
  for (const s of [-1, 1]) k.on(f.arm[s < 0 ? 0 : 1]!).add(sph(0.075, 12, 8), WOOL, [s * (d.shW + 0.005), d.sh - 0.02, 0], { s: [1, 0.9, 1.1] });
  k.on(f.spine).add(sph(0.026, 8, 6), C.teal, body.at(d.sh - 0.1, 0, 0.03), { glow: true }).add(tor(0.03, 0.008), BRASS, body.at(d.sh - 0.1, 0, 0.028));
  // Long skirt with a patch; striped stockings and curled toes under it.
  k.on(k.joint('skirt', [0, d.hip + 0.06, 0], f.hips)).add(lathe([0.31, 0.13, 0.3, 0.3, 0.232, d.hip, 0.21, d.waist], true, 40), W, O, { s: [1, 1, 0.9], tint: true });
  k.add(lathe([0.317, 0.125, 0.313, 0.18], false, 40), 0xa0a0a0, O, { s: [1, 1, 0.9], tint: true });
  k.add(lathe([0.306, 0.24, 0.286, 0.36], false, 40, 0.35, 0.42), 0xb8b8b8, O, { s: [1, 1, 0.9], tint: true });
  for (const s of [-1, 1]) {
    const i = s < 0 ? 0 : 1;
    k.on(f.knee[i]!);
    for (const y of [0.13, 0.19, 0.25]) k.add(cyl(0.052, 0.052, 0.028, 8), CHARCOAL, [s * d.hipW, y, 0]);
    k.add(horn([s * d.hipW, 0.05, 0.1, 0.045, s * d.hipW, 0.06, 0.19, 0.03, s * d.hipW, 0.11, 0.23, 0.016, s * d.hipW, 0.14, 0.2, 0.006], 6), C.black);
  }
  // Basket of mushrooms on the left arm.
  const x = d.shW + 0.01;
  k.on(f.elbow[1]!).add(cyl(0.1, 0.08, 0.1, 12), 0xb28a52, [x, w - 0.2, 0.03]).add(tor(0.1, 0.01).rotateX(H), LEATHER, [x, w - 0.15, 0.03]).add(tor(0.085, 0.009, Math.PI).rotateY(H), LEATHER, [x, w - 0.15, 0.03]);
  [[-0.035, 0.0, C.red], [0.04, 0.04, C.red], [0.01, -0.02, 0xc9a58c]].forEach(([dx, dz, c]) => k.add(lid(0.036, 0.5, 8), c!, [x + dx!, w - 0.15, 0.03 + dz!]).add(cyl(0.012, 0.014, 0.04, 5), BONE, [x + dx!, w - 0.16, 0.03 + dz!]));
  // The cat, in whatever coat shows up against her hair.
  const cx = -d.shW - 0.035, cy = d.sh + 0.085, fur = hair === GINGER ? INK : hair === INK ? SNOW : 0xd9853b, bib = fur === SNOW ? GREY : BONE;
  k.on(f.spine).add(sph(0.095, 12, 8), fur, [cx, cy, -0.01], { s: [0.9, 1, 1.3] }).add(sph(0.072, 12, 8), fur, [cx - 0.005, cy + 0.105, 0.085]).add(sph(0.04, 8, 6), bib, [cx - 0.005, cy + 0.085, 0.135], { s: [1.1, 0.8, 0.8] }).add(sph(0.05, 8, 6), bib, [cx, cy - 0.01, 0.09], { s: [1, 1.2, 0.7] });
  for (const s of [-1, 1]) {
    k.add(cone(0.03, 0.06, 4), fur, [cx - 0.005 + s * 0.042, cy + 0.175, 0.075], { r: [0, 0, -s * 0.3] });
    k.add(sph(0.016, 6, 4), C.lime, [cx - 0.005 + s * 0.03, cy + 0.118, 0.147], { glow: true });
    k.add(sph(0.03, 6, 4), bib, [cx + s * 0.04, cy - 0.075, 0.09]);
  }
  k.on(k.joint('dangle', [cx, cy - 0.04, -0.12], f.spine)).add(horn([cx, cy - 0.04, -0.11, 0.024, cx - 0.02, cy - 0.16, -0.19, 0.022, cx - 0.06, cy - 0.3, -0.17, 0.02, cx - 0.1, cy - 0.34, -0.12, 0.014], 6), fur);
  k.on();
  return { hip: d.hip, armOut: 0.2, stoop: 0.12, stride: 0.45, hold: [null, [0, -0.15]] };
}

/** Gatekeeper: short, wide, hood up, a walrus moustache, every key in the place on one ring and a lantern held out ahead. */
function gatekeeper(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.62, waist: 0.78, sh: 1.1, shW: 0.232, neck: 1.15, hipW: 0.1, arm: 0.24, head: 0.178 };
  const skin = SKINS[(look + 3) % 4]!, hair = [GINGER, GREY, BROWN, SNOW][look % 4]!, f = frame(k, d), w = wristOf(d), IRON = 0x4a4e5c;
  const body = trunk(k, f, d, { hipR: 0.24, waistR: 0.265, chestR: 0.25, deep: 0.9, top: W, topTint: true, bottom: W, bottomTint: true });
  legs(k, f, d, { r: 0.078, col: 0x4a4038, shoe: 0x5a3a2a, sole: 0x2b2430, boot: 0.14 });
  arms(k, f, d, { r: 0.062, col: W, tint: true, hand: skin, cuff: 0x9a9a9a });
  const hd = face(k, f, d, { skin, s: [1.04, 1, 1], eye: 0.27, lid: [0.5, 0.2], brow: [hair, 0.22, 0.07], nose: 2, mouth: 2 }), r = hd.r;
  stache(k, hd, hair, 1);
  k.add(sph(r * 0.98, 18, 10), shade(skin, 0.8), [0, hd.y - r * 0.3, 0], { s: [1, 0.7, 0.98] });
  // Hood: over the crown and down the back, a cowl round the neck, a point that droops behind.
  k.add(lid(r * 1.14, 0.6, 26).rotateX(-0.42), 0xd8d8d8, [0, hd.y + r * 0.02, -r * 0.03], { s: [1.04, 1.06, 1.06], tint: true });
  k.add(tor(r * 1.02, r * 0.11, 3.9).rotateZ(-0.38).rotateX(-0.35), 0xb0b0b0, [0, hd.y + r * 0.08, r * 0.2], { s: [1.04, 1.12, 1], tint: true }); // hood rim framing the face
  k.add(horn([0, hd.y + r * 0.9, -r * 0.7, r * 0.5, 0, hd.y + r * 1.0, -r * 1.25, r * 0.3, 0, hd.y + r * 0.7, -r * 1.6, r * 0.14, 0, hd.y + r * 0.3, -r * 1.66, r * 0.03], 8), 0xd8d8d8, O, { tint: true });
  k.on(f.spine).add(tor(0.15, 0.055).rotateX(H), 0xc4c4c4, [0, d.neck - 0.01, 0.0], { s: [1.1, 1, 1], tint: true });
  // Short cape over the shoulders, clasped at the throat.
  k.add(wrap(body, d.waist + 0.1, d.sh + 0.05, TAU - 0.7, Math.PI, 0.024), 0xbcbcbc, O, { tint: true });
  for (const s of [-1, 1]) k.on(f.arm[s < 0 ? 0 : 1]!).add(sph(0.088, 12, 8), 0xbcbcbc, [s * (d.shW + 0.004), d.sh - 0.02, 0], { s: [1, 0.95, 1.1], tint: true });
  k.on(f.spine).add(sph(0.03, 8, 6), BRASS, body.at(d.sh - 0.02, 0, 0.03));
  // Belt, tunic skirt to the knee, the keys.
  k.on(f.hips).add(wrap(body, d.waist - 0.07, d.waist - 0.005, TAU, 0, 0.014), LEATHER).add(rbox(0.07, 0.07, 0.02, 0.01), BRASS, body.at(d.waist - 0.04, 0, 0.02));
  k.on(k.joint('skirt', [0, d.hip + 0.06, 0], f.hips)).add(lathe([0.275, 0.3, 0.27, 0.42, 0.246, d.hip, 0.262, d.waist - 0.03], true, 40), 0xe2e2e2, O, { s: [1, 1, 0.9], tint: true });
  k.add(lathe([0.25, 0.36, 0.268, 0.46], false, 40, -0.9, 0.4), 0x9a9a9a, O, { s: [1, 1, 0.9], tint: true }); // patch
  k.on(k.joint('dangle', [0.2, d.waist - 0.07, 0.15], f.hips), true).add(tor(0.05, 0.007).rotateY(0.6), CHROME, [0, -0.05, 0]);
  [-0.4, 0, 0.45].forEach((a, i) => k.add(cyl(0.007, 0.007, 0.1, 4), i === 1 ? BRASS : IRON, [Math.sin(a) * 0.05, -0.15, 0.01 * i], { r: [0, 0, a * 0.6] }).add(rbox(0.03, 0.022, 0.008, 0.003), i === 1 ? BRASS : IRON, [Math.sin(a) * 0.08 + 0.012, -0.19, 0.01 * i], { r: [0, 0, a * 0.6] }));
  // Lantern, held out in front: built behind the hand so it hangs straight when the arm is up.
  const lx = -d.shW, ly = w - 0.05;
  k.on(f.elbow[0]!).add(tor(0.03, 0.007).rotateY(H), IRON, [lx, ly, -0.04]);
  k.add(lathe([0.012, 0, 0.02, 0.015, 0.07, 0.04, 0.078, 0.05], false, 12).rotateX(-H), IRON, [lx, ly, -0.065]);
  k.add(cyl(0.055, 0.062, 0.12, 10).rotateX(H), 0xffd27a, [lx, ly, -0.175], { glow: true });
  ring(4, (sin, cos) => k.add(cyl(0.006, 0.006, 0.125, 4).rotateX(H), IRON, [lx + sin * 0.062, ly + cos * 0.062, -0.175]), 0.785);
  k.add(cyl(0.075, 0.07, 0.025, 10).rotateX(H), IRON, [lx, ly, -0.248]);
  k.on();
  return { hip: d.hip, armOut: 0.26, stoop: 0.1, stride: 0.7, hold: [[-0.95, -0.45], null] };
}

const WIZARDS = [apprentice, archmage, witch, gatekeeper];

// Visitors from further away. The hide takes the tint.

/** An eye on the end of something: white, pupil, and a lid in the hide's colour. */
function eyeball(k: Kit, p: V3, r: number, lidShade: number, drop = 0.4, slant = 0, pupil = 0.4): void {
  k.add(sph(r, 16, 12), C.white, p);
  k.add(sph(r * pupil, 8, 6), C.black, [p[0], p[1] - r * 0.05, p[2] + r * 0.82]);
  k.add(lid(r * 1.07, 0.22 + drop * 0.3, 12).rotateX(0.35).rotateZ(slant), lidShade, p, { tint: true });
}

/** Reads a smoothed lathe profile [radius, y, ...] back by height. */
function radOf(pts: number[]): (y: number) => number {
  const v: THREE.Vector2[] = [];
  for (let i = 0; i < pts.length; i += 2) v.push(new THREE.Vector2(pts[i]!, pts[i + 1]!));
  const prof = new THREE.SplineCurve(v).getPoints(48);
  return (y) => {
    for (let i = 1; i < prof.length; i++) { const a = prof[i - 1]!, b = prof[i]!; if (y <= b.y) return b.y - a.y < 1e-6 ? b.x : a.x + ((b.x - a.x) * Math.max(0, y - a.y)) / (b.y - a.y); }
    return prof[prof.length - 1]!.x;
  };
}

/** A lens-shaped patch lying on a lathed body (stretched sx, sz): `arc` radians wide at height y, `h` tall in the middle, its ends lifted by `smile`. Mouths, mostly. */
function lens(rad: (y: number) => number, sx: number, sz: number, y: number, arc: number, h: number, smile: number, off = 0.006): THREE.BufferGeometry {
  const cols = n(16, 8), rows = 3, pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let i = 0; i <= cols; i++) {
    const u = (i / cols) * 2 - 1, a = (u * arc) / 2, mid = y + smile * u * u, half = (h / 2) * Math.sqrt(Math.max(0, 1 - u * u));
    for (let j = 0; j <= rows; j++) {
      const yy = mid + half * ((j / rows) * 2 - 1), r = rad(yy) + off, nx = Math.sin(a) / sx, nz = Math.cos(a) / sz, l = Math.hypot(nx, nz);
      pos.push(r * Math.sin(a) * sx, yy, r * Math.cos(a) * sz);
      nor.push(nx / l, 0, nz / l);
    }
  }
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const a = i * (rows + 1) + j, b = a + rows + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex(idx);
  return geo;
}

/** Gumdrop tourist: three eyes on stalks, tentacle arms, socks in sandals, a camera it never uses and a garland from the airport. */
function tourist(k: Kit, look: number): Stance {
  const hips = k.joint('hips', [0, 0.15, 0]);
  k.on(hips).add(lathe([0, 0.13, 0.3, 0.16, 0.41, 0.4, 0.37, 0.7, 0.3, 0.95, 0.2, 1.1, 0, 1.17], true, 40), W, O, { tint: true });
  k.add(sph(0.3, 22, 14), CREAM, [0, 0.48, 0.13], { s: [1, 1.05, 1] }); // belly
  for (const [a, y, r] of [[2.4, 0.8, 0.07], [3.3, 0.6, 0.09], [3.9, 0.9, 0.06], [2.9, 0.35, 0.07], [3.6, 1.0, 0.05], [2.0, 0.5, 0.05]] as number[][]) k.add(sph(r!, 10, 8), 0xa8a8a8, [Math.sin(a!) * 0.35, y!, Math.cos(a!) * 0.35], { s: [1, 1, 0.6], r: [0, a!, 0], tint: true });
  k.tube([-0.2, 0.86, 0.3, 0, 0.82, 0.365, 0.2, 0.84, 0.3], 0.014, C.black);
  k.add(rbox(0.05, 0.05, 0.02, 0.008), C.white, [-0.08, 0.8, 0.355]);
  ring(11, (sin, cos, i) => k.add(sph(0.045, 8, 6), [C.pink, C.yellow, C.white, C.tangerine][(i + look) % 4]!, [sin * 0.31, 0.96 - cos * 0.05, cos * 0.3 + 0.01], { s: [1, 0.7, 1] })); // garland
  // Camera on a strap.
  k.add(tor(0.31, 0.012).rotateX(H), C.black, [0, 0.8, 0.02], { r: [0.5, 0, 0] });
  k.add(rbox(0.18, 0.12, 0.08, 0.02), C.metalDark, [0, 0.62, 0.4]).add(cyl(0.045, 0.05, 0.06, 14), CHROME, [0, 0.62, 0.455], { r: [H, 0, 0] }).add(cyl(0.03, 0.03, 0.01, 10), 0x23262f, [0, 0.62, 0.487], { r: [H, 0, 0] });
  k.add(rbox(0.05, 0.03, 0.03, 0.006), CHROME, [0.05, 0.69, 0.4]).add(sph(0.012, 6, 4), C.red, [-0.06, 0.67, 0.445], { glow: true });
  // Bum bag at the back, because of course.
  k.add(rbox(0.2, 0.1, 0.08, 0.03), [C.teal, C.violet, C.tangerine, C.red][look % 4]!, [0, 0.36, -0.4]).add(tor(0.405, 0.012).rotateX(H), C.black, [0, 0.38, 0]);
  // Eyes: the middle stalk is the head; it wears the hat.
  const head = k.joint('head', [0, 1.1, 0.08], hips);
  k.on(head).add(horn([0, 1.06, 0.07, 0.055, 0, 1.2, 0.11, 0.045, 0, 1.32, 0.13, 0.05], 8), W, O, { tint: true });
  eyeball(k, [0, 1.42, 0.15], 0.15, 0xc4c4c4, 0.35);
  k.add(lathe([0.1, 0, 0.26, -0.02, 0.27, 0, 0.1, 0.03], false, 20), 0xdcc27a, [0, 1.53, 0.12], { r: [-0.2, 0, 0.12] }).add(lathe([0.105, 0, 0.1, 0.07, 0, 0.09], true, 16), 0xdcc27a, [0, 1.54, 0.115], { r: [-0.2, 0, 0.12] }).add(cyl(0.104, 0.107, 0.025, 14), C.red, [0, 1.555, 0.113], { r: [-0.2, 0, 0.12] });
  for (const s of [-1, 1]) {
    k.on(k.joint('stalk', [s * 0.15, 1.02, 0.05], hips)).add(horn([s * 0.14, 0.98, 0.04, 0.04, s * 0.24, 1.14, 0.08, 0.033, s * 0.31, 1.25, 0.1, 0.036], 7), W, O, { tint: true });
    eyeball(k, [s * 0.33, 1.31, 0.12], 0.088, 0xc4c4c4, 0.3, s * 0.2);
  }
  k.on(k.joint('dangle', [0, 1.08, -0.1], hips)).add(horn([0, 1.05, -0.09, 0.016, 0, 1.36, -0.24, 0.013, 0, 1.5, -0.2, 0.012], 5), 0xc4c4c4, O, { tint: true }).add(sph(0.055, 12, 8), C.yellow, [0, 1.52, -0.19], { glow: true });
  // Tentacle arms in two pieces.
  for (const s of [-1, 1]) {
    const a = k.joint('arm', [s * 0.36, 0.64, 0], hips), e = k.joint('elbow', [s * 0.52, 0.42, 0.1], a);
    k.on(a).add(horn([s * 0.33, 0.66, -0.01, 0.055, s * 0.46, 0.56, 0.04, 0.048, s * 0.525, 0.41, 0.1, 0.042], 8), 0xd8d8d8, O, { tint: true });
    k.on(e).add(horn([s * 0.52, 0.43, 0.095, 0.043, s * 0.52, 0.3, 0.19, 0.038, s * 0.44, 0.25, 0.27, 0.03, s * 0.4, 0.3, 0.31, 0.016], 8), 0xd8d8d8, O, { tint: true });
  }
  // Folded map in the left tentacle.
  k.add(bx(0.16, 0.2, 0.008), BONE, [0.4, 0.36, 0.33], { r: [-0.5, -0.3, 0.1] }).add(bx(0.008, 0.2, 0.01), 0xc9c2b0, [0.4, 0.36, 0.335], { r: [-0.5, -0.3, 0.1] }).add(bx(0.1, 0.012, 0.01), C.red, [0.41, 0.38, 0.338], { r: [-0.5, -0.3, 0.5] });
  // Feet: socks and sandals.
  for (const s of [-1, 1]) {
    k.on(k.joint('leg', [s * 0.2, 0.26, 0]));
    k.add(cyl(0.085, 0.1, 0.12, 10), BONE, [s * 0.2, 0.2, 0.0]).add(sph(0.14, 14, 10), BONE, [s * 0.2, 0.075, 0.07], { s: [1, 0.62, 1.4] });
    k.add(cyl(0.15, 0.155, 0.03, 12), LEATHER, [s * 0.2, 0.016, 0.07], { s: [1, 1, 1.42] });
    for (const z of [0.0, 0.14]) k.add(tor(0.14, 0.018, Math.PI), LEATHER, [s * 0.2, 0.03, z + 0.02], { s: [1, 0.62, 1] });
  }
  k.on();
  return { hip: 0.28 };
}

/** The commuter: one eye, a long neck, a collar and tie, and a drink from a place with no chairs. Walks on two legs like everybody else. */
function stalker(k: Kit, look: number): Stance {
  const d: Dims = { hip: 0.56, waist: 0.66, sh: 0.92, shW: 0.125, neck: 1.2, hipW: 0.065, arm: 0.25, head: 0.15 };
  const f = frame(k, d), w = wristOf(d), tie = [C.red, C.teal, C.violet, C.tangerine][look % 4]!;
  const body = trunk(k, f, d, { hipR: 0.15, waistR: 0.13, chestR: 0.125, deep: 0.86, top: W, topTint: true, bottom: 0xd0d0d0, bottomTint: true });
  // Limbs: thin, two-toed feet, three-fingered hands.
  const knee = kneeOf(d), e = d.sh - d.arm;
  [-1, 1].forEach((s, i) => {
    const x = s * d.hipW, ax = s * d.shW;
    k.on(f.leg[i]!).add(cap(0.036, d.hip - knee), 0xd0d0d0, [x, (d.hip + knee) / 2, 0], { tint: true });
    k.on(f.knee[i]!).add(cap(0.03, knee - 0.07), 0xd0d0d0, [x, (knee + 0.07) / 2, 0], { tint: true });
    for (const t of [-1, 1]) k.add(sph(0.06, 10, 8), 0xb8b8b8, [x + t * 0.04, 0.04, 0.07], { s: [0.75, 0.6, 1.7], r: [0, t * 0.3, 0], tint: true });
    k.on(f.arm[i]!).add(sph(0.04, 10, 8), W, [ax, d.sh, 0], { tint: true }).add(cap(0.028, d.arm), 0xd8d8d8, [ax, d.sh - d.arm / 2, 0], { tint: true });
    k.on(f.elbow[i]!).add(cap(0.025, e - w), 0xd8d8d8, [ax, (e + w) / 2, 0], { tint: true });
    for (const t of [-1, 0, 1]) k.add(cap(0.014, 0.06), 0xb8b8b8, [ax + t * 0.028, w - 0.045, 0.006 * (1 - Math.abs(t))], { r: [0, 0, t * 0.3], tint: true });
  });
  // Neck and the one-eyed head.
  k.on(f.spine).add(horn([0, d.sh - 0.02, 0, 0.06, 0, d.sh + 0.1, 0.005, 0.04, 0, d.neck + 0.02, 0.01, 0.036], 10), W, O, { tint: true });
  k.add(lathe([0.062, d.sh - 0.035, 0.12, d.sh + 0.03], false, 20), BONE, [0, 0, 0.004]); // collar
  k.add(wrap(body, d.waist + 0.02, d.sh + 0.0, 0.26, 0, 0.012), tie).add(sph(0.026, 8, 6), tie, [0, d.sh + 0.005, 0.105], { s: [1, 0.9, 0.7] });
  k.add(wrap(body, d.waist - 0.02, d.sh - 0.02, 0.9, 0, 0.004), BONE);
  const hy = d.neck + 0.12;
  k.on(f.head).add(sph(d.head, 26, 16), W, [0, hy, 0], { s: [1.3, 0.92, 1.05], tint: true });
  eyeball(k, [0, hy + 0.03, 0.09], 0.105, 0xc0c0c0, 0.45, 0, 0.36);
  k.add(cap(0.007, 0.06), C.black, [0, hy - 0.1, 0.13], { r: [0, 0, H] });
  for (const s of [-1, 1]) k.add(horn([s * 0.1, hy + 0.11, -0.02, 0.016, s * 0.15, hy + 0.2, -0.03, 0.012, s * 0.14, hy + 0.27, -0.01, 0.01], 5), 0xc4c4c4, O, { tint: true }).add(sph(0.022, 8, 6), C.yellow, [s * 0.14, hy + 0.28, -0.01], { glow: true });
  for (const [a, r] of [[2.6, 0.03], [3.5, 0.04], [3.1, 0.025]] as number[][]) k.add(sph(r!, 8, 6), 0xa8a8a8, [Math.sin(a!) * d.head * 1.2, hy + 0.04, Math.cos(a!) * d.head], { s: [1, 1, 0.5], r: [0, a!, 0], tint: true });
  // Takeaway cup, and a lanyard pass.
  k.on(f.elbow[0]!).add(cyl(0.036, 0.028, 0.11, 10).rotateX(H), BONE, [-d.shW, w - 0.03, 0.07]).add(cyl(0.038, 0.038, 0.016, 10).rotateX(H), C.teal, [-d.shW, w - 0.03, 0.13]).add(cyl(0.004, 0.004, 0.1, 4).rotateX(H), C.red, [-d.shW + 0.01, w - 0.03, 0.18]);
  k.on(f.spine).add(rbox(0.06, 0.08, 0.008, 0.006), BONE, body.at(d.waist + 0.06, 0.5, 0.016), { r: [0, 0.5, 0] }).add(bx(0.04, 0.02, 0.004), C.black, body.at(d.waist + 0.075, 0.5, 0.022), { r: [0, 0.5, 0] });
  k.on();
  return { hip: d.hip, armOut: 0.16, hold: [[-0.25, -1.3], null] };
}

/** The big one: mostly mouth, four arms (two of them busy with shopping and an ice cream), a fez, and antennae that light up when it is pleased. */
function blob(k: Kit, look: number): Stance {
  const hips = k.joint('hips', [0, 0.2, 0]), prof = [0, 0.16, 0.36, 0.2, 0.5, 0.42, 0.5, 0.66, 0.4, 0.92, 0.22, 1.06, 0, 1.1], rad = radOf(prof), SX = 1.08, SZ = 0.9;
  const on = (a: number, y: number, off = 0): V3 => [(rad(y) + off) * Math.sin(a) * SX, y, (rad(y) + off) * Math.cos(a) * SZ];
  k.on(hips).add(lathe(prof, true, 44), W, O, { s: [SX, 1, SZ], tint: true });
  for (const [a, y, r] of [[2.3, 0.75, 0.09], [3.0, 0.5, 0.11], [3.7, 0.8, 0.08], [3.3, 0.95, 0.06], [2.6, 0.38, 0.07], [4.0, 0.45, 0.06], [1.5, 0.9, 0.05], [-1.4, 0.3, 0.06]] as number[][]) k.add(sph(r!, 10, 8), 0xa0a0a0, on(a!, y!, -r! * 0.35), { s: [1, 1, 0.5], r: [0, a!, 0], tint: true });
  // The mouth: a wide dark grin with an underbite of mismatched teeth, a tongue, and a lip under it.
  k.add(lens(rad, SX, SZ, 0.5, 1.7, 0.2, 0.1), 0x4a1f2a);
  k.add(lens(rad, SX, SZ, 0.455, 0.8, 0.09, 0.03, 0.01), 0xd9707a);
  k.add(lens(rad, SX, SZ, 0.395, 1.9, 0.05, 0.13, 0.012), 0xb0b0b0, O, { tint: true });
  [-0.62, -0.36, -0.1, 0.2, 0.47, 0.68].forEach((u, i) => { const h = 0.07 + (i % 2) * 0.035, p = on(u * 0.85, 0.5 + 0.1 * u * u - 0.1 * Math.sqrt(1 - u * u) + h / 2, 0.012); k.add(cone(0.032, h, 5), BONE, p, { r: [0, u * 0.85, 0], s: [1, 1, 0.6] }); });
  // Three eyes along the brow, the middle one in charge.
  [-0.5, 0, 0.5].forEach((a, i) => { const r = i === 1 ? 0.105 : 0.08, p = on(a, 0.8 - Math.abs(a) * 0.08, -r * 0.45); eyeball(k, p, r, 0xc4c4c4, i === 1 ? 0.3 : 0.5, a * 0.6); });
  // Fez with a tassel; antennae.
  const head = k.joint('head', [0, 1.06, 0], hips);
  k.on(head).add(cyl(0.085, 0.11, 0.14, 16), [C.red, C.violet, C.teal, C.red][look % 4]!, [0.02, 1.15, -0.02], { r: [0.1, 0, -0.12] }).add(sph(0.016, 6, 4), C.black, [0.035, 1.225, -0.012]);
  k.on(k.joint('dangle', [0.035, 1.225, -0.012], head), true).add(cyl(0.005, 0.005, 0.12, 4), C.black, [0.05, -0.04, 0], { r: [0, 0, 0.9] }).add(cone(0.016, 0.05, 5), MUSTARD, [0.1, -0.1, 0], { r: [0, 0, 0.2] });
  for (const s of [-1, 1]) k.on(k.joint('stalk', [s * 0.25, 0.96, -0.02], hips)).add(horn([s * 0.24, 0.93, -0.02, 0.028, s * 0.36, 1.16, -0.04, 0.02, s * 0.44, 1.3, 0, 0.016], 6), 0xc4c4c4, O, { tint: true }).add(sph(0.045, 10, 8), C.portal, [s * 0.445, 1.32, 0.005], { glow: true });
  // Upper arms wave; the lower pair carry.
  for (const s of [-1, 1]) {
    const a = k.joint('arm', [s * 0.47, 0.76, 0], hips), e = k.joint('elbow', [s * 0.66, 0.6, 0.06], a);
    k.on(a).add(horn([s * 0.44, 0.78, 0, 0.065, s * 0.57, 0.71, 0.02, 0.058, s * 0.665, 0.59, 0.06, 0.05], 8), 0xd8d8d8, O, { tint: true });
    k.on(e).add(horn([s * 0.66, 0.6, 0.06, 0.05, s * 0.7, 0.46, 0.12, 0.045, s * 0.68, 0.38, 0.17, 0.04], 8), 0xd8d8d8, O, { tint: true });
    for (const t of [-1, 1]) k.add(sph(0.032, 8, 6), 0xb8b8b8, [s * 0.68 + t * 0.03, 0.335, 0.19], { tint: true });
    k.on(hips).add(horn([s * 0.5, 0.46, 0.08, 0.055, s * 0.6, 0.38, 0.2, 0.045, s * 0.56, 0.36, 0.32, 0.04], 8), 0xd8d8d8, O, { tint: true });
  }
  k.add(cone(0.05, 0.14, 8).rotateX(Math.PI), 0xd9a441, [-0.55, 0.39, 0.36]).add(sph(0.062, 10, 8), C.pink, [-0.55, 0.49, 0.36]).add(sph(0.05, 10, 8), BONE, [-0.54, 0.56, 0.365]).add(sph(0.016, 6, 4), C.red, [-0.54, 0.61, 0.37]);
  k.add(rbox(0.2, 0.24, 0.1, 0.02), 0xc9a57a, [0.56, 0.2, 0.34]).add(tor(0.05, 0.007, Math.PI), BONE, [0.56, 0.32, 0.34]).add(cyl(0.018, 0.018, 0.2, 5), 0xd9b45a, [0.6, 0.36, 0.33], { r: [0, 0, -0.3] }).add(sph(0.045, 8, 6), C.leaf, [0.5, 0.34, 0.35]);
  for (const s of [-1, 1]) {
    k.on(k.joint('leg', [s * 0.24, 0.26, 0]));
    k.add(cyl(0.11, 0.13, 0.14, 12), 0xc4c4c4, [s * 0.24, 0.2, 0], { tint: true }).add(sph(0.17, 14, 10), 0xc4c4c4, [s * 0.24, 0.085, 0.07], { s: [1, 0.55, 1.35], tint: true });
    for (const t of [-1, 0, 1]) k.add(sph(0.04, 8, 6), BONE, [s * 0.24 + t * 0.09, 0.05, 0.27 - Math.abs(t) * 0.03]);
  }
  k.on();
  return { hip: 0.36 };
}

const ALIENS = [tourist, stalker, blob];

// Things that want to hurt you.

/** A rogue robot's arm: shoulder ball, upper arm, elbow, forearm, and whatever is bolted to the wrist. */
function robotArm(k: Kit, hips: number, s: number, y: number, tool: 'claw' | 'saw' | 'drill'): void {
  const MID = 0xbcbcbc, LOW = 0x8e8e8e, PIT = 0x666666, x = s * 0.64;
  const a = k.joint('arm', [s * 0.56, y, 0], hips), e = k.joint('elbow', [x, y - 0.43, 0], a);
  k.on(a).add(sph(0.14, 16, 12), LOW, [s * 0.58, y, 0], { tint: true }).add(lathe([0.17, 0, 0.19, 0.05, 0.12, 0.13, 0, 0.15], true, 16), MID, [s * 0.58, y + 0.03, 0], { r: [0, 0, -s * 0.5], tint: true }); // pauldron
  k.add(cap(0.062, 0.3), MID, [x, y - 0.22, 0], { tint: true });
  for (const d of [-1, 1]) k.add(cyl(0.012, 0.012, 0.3, 5), C.black, [x + d * 0.03, y - 0.22, -0.06]); // hydraulics
  k.on(e).add(sph(0.08, 12, 8), PIT, [x, y - 0.43, 0], { tint: true }).add(cap(0.055, 0.24), MID, [x, y - 0.6, 0.06], { r: [0.35, 0, 0], tint: true }).add(cyl(0.065, 0.065, 0.06, 12), PIT, [x, y - 0.77, 0.12], { r: [0.35, 0, 0], tint: true });
  for (let i = 0; i < 2; i++) k.add(bx(0.118, 0.022, 0.118), i ? C.black : C.yellow, [x, y - 0.56 - i * 0.045, 0.045 + i * 0.016], { r: [0.35, 0, 0] }); // hazard bands
  if (tool === 'claw') for (const c of [-1, 1]) k.add(horn([x + c * 0.03, y - 0.79, 0.13, 0.024, x + c * 0.1, y - 0.87, 0.16, 0.022, x + c * 0.07, y - 0.97, 0.2, 0.018, x + c * 0.015, y - 1.02, 0.22, 0.004], 6), PIT, O, { tint: true });
  else if (tool === 'saw') {
    k.on(k.joint('saw', [x, y - 0.88, 0.16], e), true).add(cyl(0.13, 0.13, 0.012, 20), CHROME, O, { r: [0, 0, H] }).add(cyl(0.035, 0.035, 0.04, 10), C.black, O, { r: [0, 0, H] });
    ring(10, (sin, cos, _i, an) => k.add(cone(0.022, 0.045, 3), CHROME, [0, sin * 0.14, cos * 0.14], { r: [H - an, 0, 0], s: [0.3, 1, 1] }));
  } else {
    k.on(k.joint('drill', [x, y - 0.8, 0.14], e), true).add(cone(0.06, 0.26, 10).rotateX(Math.PI), CHROME, [0, -0.13, 0]);
    for (let i = 0; i < 3; i++) k.add(tor(0.052 - i * 0.015, 0.008).rotateX(H), 0x6a707c, [0, -0.05 - i * 0.07, 0], { r: [0.25, 0, 0] });
  }
}

/** Bruiser: a patched barrel balanced on a ball, one angry visor, a claw on one arm and a saw on the other. */
function bruiser(k: Kit, look: number): Stance {
  const MID = 0xbcbcbc, LOW = 0x8e8e8e, PIT = 0x666666;
  k.on(k.joint('wheel', [0, 0.3, 0]), true).add(sph(0.3, 22, 14), TYRE).add(tor(0.3, 0.03).rotateY(H), C.black).add(tor(0.3, 0.02), 0x4a4e5c);
  const hips = k.joint('hips', [0, 0.36, 0]);
  k.on(hips).add(lathe([0.33, 0.3, 0.46, 0.42, 0.5, 0.56, 0.47, 0.63], false, 30), LOW, O, { tint: true });
  k.add(lathe([0.3, 0.6, 0.46, 0.62, 0.5, 0.78, 0.5, 1.2, 0.44, 1.4, 0.26, 1.48], true, 34), W, O, { tint: true });
  for (const y of [0.72, 1.3]) k.add(tor(y < 1 ? 0.495 : 0.48, 0.022).rotateX(H), LOW, [0, y, 0], { tint: true });
  ring(12, (sin, cos) => k.add(sph(0.018, 6, 4), PIT, [sin * 0.505, 0.8, cos * 0.505], { tint: true }), 0.2);
  for (let i = 0; i < 6; i++) k.add(bx(0.07, 0.05, 0.02), i % 2 ? C.black : C.yellow, [Math.sin(-0.5 + i * 0.2) * 0.475, 0.5, Math.cos(-0.5 + i * 0.2) * 0.475], { r: [0.3, -0.5 + i * 0.2, 0] }); // hazard skirt
  // Chest: access panel, vents, warning badge, status lights, a wire that should not be loose.
  k.add(rbox(0.42, 0.34, 0.05, 0.03), LOW, [0, 1.04, 0.485], { tint: true });
  for (let i = 0; i < 3; i++) k.add(cap(0.012, 0.16), C.black, [-0.08, 0.96 + i * 0.05, 0.512], { r: [0, 0, H] });
  k.add(rbox(0.12, 0.09, 0.02, 0.008), C.yellow, [0.11, 0.98, 0.512]).add(rbox(0.13, 0.02, 0.022, 0.004), C.black, [0.11, 0.98, 0.513], { r: [0, 0, 0.6] });
  [C.red, C.red, C.yellow].forEach((c, i) => k.add(sph(0.018, 8, 6), c, [-0.14 + i * 0.05, 1.15, 0.512], { glow: true }));
  for (const s of [-1, 1]) for (const y of [0.9, 1.18]) k.add(sph(0.014, 6, 4), C.metalDark, [s * 0.185, y, 0.513]);
  k.tube([-0.3, 0.84, 0.41, -0.4, 0.62, 0.5, -0.36, 0.46, 0.48], 0.012, 0xb8423f);
  k.add(rbox(0.22, 0.18, 0.03, 0.01), RUST, [0.39, 1.25, 0.3], { r: [0, 0.92, 0] }); // riveted patch
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as number[][]) k.add(sph(0.014, 6, 4), C.metalDark, [0.39 + dx! * 0.085 * Math.cos(0.92) + 0.016, 1.25 + dy! * 0.065, 0.3 - dx! * 0.085 * Math.sin(0.92) + 0.012]);
  // Twin exhausts up the back, glowing at the lip.
  for (const s of [-1, 1]) k.add(horn([s * 0.2, 0.9, -0.44, 0.05, s * 0.24, 1.3, -0.5, 0.05, s * 0.26, 1.62, -0.46, 0.055], 8), PIT, O, { tint: true }).add(cyl(0.045, 0.045, 0.012, 10), C.tangerine, [s * 0.262, 1.645, -0.456], { glow: true });
  // Head: a turret with a visor slit, a brow plate, a grille and a bent aerial.
  k.add(cyl(0.2, 0.26, 0.1, 18), PIT, [0, 1.5, 0], { tint: true });
  const head = k.joint('head', [0, 1.52, 0], hips);
  k.on(head).add(lathe([0.3, 1.52, 0.36, 1.58, 0.36, 1.72, 0.28, 1.84, 0, 1.88], true, 30), MID, O, { tint: true });
  k.add(new THREE.CylinderGeometry(0.372, 0.372, 0.1, 16, 1, true, -0.95, 1.9), look % 2 ? C.tangerine : C.red, [0, 1.68, 0], { glow: true });
  k.add(sph(0.04, 10, 8), C.yellow, [0.07, 1.68, 0.365], { glow: true });
  k.add(rbox(0.56, 0.07, 0.14, 0.02), PIT, [0, 1.76, 0.3], { r: [0.3, 0, 0], tint: true }); // brow
  for (let i = 0; i < 3; i++) k.add(rbox(0.2 - i * 0.04, 0.014, 0.02, 0.004), C.black, [0, 1.6 - i * 0.03, 0.345 - i * 0.012]);
  for (const s of [-1, 1]) k.add(cyl(0.05, 0.05, 0.05, 10), PIT, [s * 0.37, 1.66, 0], { r: [0, 0, H], tint: true });
  k.on(k.joint('dangle', [0.2, 1.8, 0], head)).add(horn([0.2, 1.8, 0, 0.014, 0.22, 2.05, 0, 0.012, 0.3, 2.15, -0.05, 0.01], 5), PIT, O, { tint: true }).add(sph(0.045, 10, 8), C.red, [0.31, 2.17, -0.055], { glow: true });
  robotArm(k, hips, -1, 1.3, 'claw');
  robotArm(k, hips, 1, 1.3, look % 2 ? 'drill' : 'saw');
  k.on();
  return { hip: 0.36 };
}

/** Scrapper: a furnace on two piston legs. One red eye in a box of a head, a grate full of fire, a drill and a saw. */
function scrapper(k: Kit, look: number): Stance {
  const MID = 0xbcbcbc, LOW = 0x8e8e8e, PIT = 0x666666;
  const hips = k.joint('hips', [0, 0.62, 0]);
  k.on(hips).add(rbox(0.8, 0.72, 0.6, 0.09), W, [0, 1.0, 0], { tint: true });
  k.add(rbox(0.7, 0.14, 0.5, 0.05), LOW, [0, 0.62, 0], { tint: true });
  // Furnace door: bars over a fire.
  k.add(rbox(0.46, 0.36, 0.04, 0.04), PIT, [0, 0.94, 0.3], { tint: true }).add(rbox(0.38, 0.28, 0.03, 0.03), C.tangerine, [0, 0.94, 0.318], { glow: true });
  k.add(sph(0.08, 8, 6), C.yellow, [0.02, 0.88, 0.325], { s: [1.6, 1, 0.3], glow: true });
  for (let i = 0; i < 5; i++) k.add(cyl(0.014, 0.014, 0.3, 5), C.black, [-0.16 + i * 0.08, 0.94, 0.34]);
  for (const s of [-1, 1]) for (const y of [0.74, 1.14]) k.add(sph(0.02, 6, 4), C.metalDark, [s * 0.3, y, 0.305]);
  k.add(rbox(0.16, 0.1, 0.02, 0.008), C.yellow, [0.24, 1.25, 0.302]).add(bx(0.17, 0.022, 0.022), C.black, [0.24, 1.25, 0.304], { r: [0, 0, 0.55] });
  [C.red, C.yellow, C.red].forEach((c, i) => k.add(sph(0.02, 8, 6), c, [-0.3 + i * 0.06, 1.26, 0.305], { glow: true }));
  k.add(rbox(0.3, 0.2, 0.03, 0.01), RUST, [-0.405, 1.05, 0.05], { r: [0, H, 0] });
  // Chimney and a tank on the back.
  k.add(horn([0.22, 1.3, -0.2, 0.075, 0.24, 1.6, -0.24, 0.07, 0.25, 1.85, -0.2, 0.08], 10), PIT, O, { tint: true }).add(cyl(0.065, 0.065, 0.012, 10), C.tangerine, [0.252, 1.88, -0.196], { glow: true });
  k.add(cap(0.13, 0.36), CREAM, [-0.12, 1.0, -0.36]).add(tor(0.135, 0.016).rotateX(H), LEATHER, [-0.12, 1.1, -0.36]).add(tor(0.135, 0.016).rotateX(H), LEATHER, [-0.12, 0.9, -0.36]);
  // Head: a box with one lens, a jaw plate and ear aerials.
  const head = k.joint('head', [0, 1.38, 0.02], hips);
  k.on(head).add(cyl(0.1, 0.13, 0.08, 12), PIT, [0, 1.4, 0.02], { tint: true }).add(rbox(0.5, 0.3, 0.4, 0.06), MID, [0, 1.58, 0.04], { tint: true });
  k.add(cyl(0.11, 0.12, 0.08, 16).rotateX(H), PIT, [0, 1.6, 0.25], { tint: true }).add(sph(0.085, 14, 10), look % 2 ? C.tangerine : C.red, [0, 1.6, 0.27], { s: [1, 1, 0.5], glow: true }).add(sph(0.03, 8, 6), C.yellow, [0.02, 1.61, 0.305], { glow: true });
  k.add(rbox(0.54, 0.07, 0.16, 0.02), PIT, [0, 1.72, 0.2], { r: [0.3, 0, 0], tint: true });
  k.add(rbox(0.36, 0.07, 0.06, 0.02), PIT, [0, 1.46, 0.22], { tint: true });
  for (let i = 0; i < 4; i++) k.add(bx(0.03, 0.05, 0.02), BONE, [-0.12 + i * 0.08, 1.5, 0.245]);
  for (const s of [-1, 1]) k.on(k.joint('dangle', [s * 0.26, 1.6, 0], head)).add(cyl(0.05, 0.05, 0.04, 10), PIT, [s * 0.265, 1.6, 0], { r: [0, 0, H], tint: true }).add(horn([s * 0.28, 1.6, 0, 0.012, s * 0.33, 1.8, -0.02, 0.009, s * 0.32, 1.95, -0.06, 0.007], 5), PIT, O, { tint: true }).add(sph(0.026, 8, 6), C.red, [s * 0.32, 1.96, -0.062], { glow: true });
  robotArm(k, hips, -1, 1.22, 'drill');
  robotArm(k, hips, 1, 1.22, 'saw');
  // Piston legs with flat stamping feet.
  for (const s of [-1, 1]) {
    const l = k.joint('leg', [s * 0.22, 0.6, 0], hips), kn = k.joint('knee', [s * 0.22, 0.34, 0.02], l);
    k.on(l).add(sph(0.1, 12, 8), LOW, [s * 0.22, 0.6, 0], { tint: true }).add(cyl(0.075, 0.075, 0.24, 10), MID, [s * 0.22, 0.46, 0.01], { tint: true });
    k.on(kn).add(cyl(0.05, 0.05, 0.3, 8), CHROME, [s * 0.22, 0.24, 0.02]).add(rbox(0.26, 0.1, 0.4, 0.04), PIT, [s * 0.22, 0.055, 0.07], { tint: true });
    for (let i = 0; i < 3; i++) k.add(bx(0.262, 0.03, 0.05), i % 2 ? C.black : C.yellow, [s * 0.22, 0.1, -0.05 + i * 0.12]);
  }
  k.on();
  return { hip: 0.6, stride: 0.6 };
}

const ROBOTS = [bruiser, scrapper];

/** Space slug: fat, frilled and furious. Breathes through a fishbowl with a bottle of air on its back; the armoured ones trade the bowl for a muzzle and spines. */
function slug(k: Kit, look: number, armoured: boolean): Stance {
  const MID = 0xc4c4c4, LOW = 0x9a9a9a;
  const hips = k.joint('hips', [0, 0.05, 0]);
  k.on(hips).add(lathe([0, -0.9, 0.1, -0.8, 0.26, -0.45, 0.4, 0.05, 0.4, 0.4, 0.3, 0.7, 0, 0.82], true, 34).rotateX(H), W, [0, 0.34, 0], { s: [1.1, 0.8, 1], tint: true });
  k.add(sph(0.5, 28, 12), LOW, [0, 0.05, -0.05], { s: [0.98, 0.1, 1.65], tint: true }); // slime foot
  ring(14, (sin, cos) => k.add(sph(0.09, 10, 6), LOW, [sin * 0.47, 0.05, -0.05 + cos * 0.78], { s: [1, 0.5, 1], tint: true }));
  k.add(sph(0.3, 22, 14), MID, [0, 0.58, -0.08], { s: [1.1, 0.7, 1.5], tint: true }); // mantle
  for (const [x, y, z, r] of [[0.14, 0.76, -0.2, 0.06], [-0.12, 0.77, 0.02, 0.05], [0.02, 0.74, -0.38, 0.045], [-0.2, 0.68, -0.28, 0.04], [0.22, 0.68, 0.06, 0.04]] as number[][]) k.add(sph(r!, 10, 6), LOW, [x!, y!, z!], { s: [1, 0.5, 1], tint: true });
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) k.add(tor(0.1, 0.02, 2.2).rotateZ(H - 1.1).rotateY(H), LOW, [s * (0.4 - i * 0.02), 0.26, -0.1 - i * 0.16], { r: [0, 0, -s * 0.5], s: [1, 0.8, 1], tint: true }); // side frills
  if (armoured) {
    for (let i = 0; i < 5; i++) k.add(cone(0.07 - i * 0.006, 0.26 - i * 0.03, 6), BONE, [0, 0.8 - i * 0.05, 0.05 - i * 0.17], { r: [-0.5 - i * 0.12, 0, 0] });
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.add(cone(0.04, 0.14, 5), BONE, [s * 0.26, 0.64 - i * 0.05, -0.05 - i * 0.2], { r: [-0.4, 0, -s * 0.9] });
    k.add(lathe([0.2, 0, 0.36, 0.08, 0.38, 0.2, 0.3, 0.3], true, 24).rotateX(H), 0x6a707c, [0, 0.42, 0.06], { s: [1.1, 0.85, 1] }); // collar plate
  }
  // Tail tip wags.
  k.on(k.joint('tail', [0, 0.2, -0.6], hips)).add(horn([0, 0.22, -0.55, 0.16, 0, 0.2, -0.85, 0.1, 0, 0.26, -1.05, 0.05, 0, 0.36, -1.14, 0.015], 8), MID, O, { s: [1.2, 1, 1], tint: true });
  // Head.
  const head = k.joint('head', [0, 0.42, 0.4], hips);
  k.on(head).add(sph(0.3, 24, 16), W, [0, 0.5, 0.62], { tint: true });
  k.add(sph(0.2, 16, 10), 0x4a1f2a, [0, 0.4, 0.78], { s: [1.15, 0.5, 0.7] });
  k.tube([-0.22, 0.42, 0.82, 0, 0.47, 0.92, 0.22, 0.42, 0.82], 0.022, LOW, { tint: true });
  for (const s of [-1, 1]) {
    k.add(cone(0.032, 0.1, 6), C.white, [s * 0.09, 0.385, 0.9], { r: [Math.PI, 0, 0] }).add(cone(0.024, 0.07, 6), C.white, [s * 0.17, 0.39, 0.86], { r: [Math.PI, 0, 0] });
    if (armoured) k.add(cone(0.03, 0.09, 6), C.white, [s * 0.13, 0.34, 0.89]);
    k.on(k.joint('stalk', [s * 0.14, 0.72, 0.62], head)).add(horn([s * 0.14, 0.7, 0.62, 0.045, s * 0.18, 0.86, 0.66, 0.04, s * 0.2, 0.98, 0.7, 0.042], 7), W, O, { tint: true });
    k.add(sph(0.09, 14, 10), look % 2 ? C.tangerine : C.red, [s * 0.2, 1.04, 0.72], { glow: true }).add(sph(0.03, 8, 6), C.black, [s * 0.19, 1.035, 0.8], { s: [0.6, 1.3, 0.6] });
    k.add(lid(0.097, 0.42, 12).rotateX(0.45).rotateZ(s * 0.55), MID, [s * 0.2, 1.04, 0.72], { tint: true }); // scowl
    k.on(head);
  }
  if (armoured) {
    k.add(lathe([0.2, 0, 0.26, 0.06, 0.24, 0.16, 0.14, 0.22], true, 20).rotateX(H), 0x6a707c, [0, 0.52, 0.7], { s: [1, 0.9, 1] }); // muzzle
    for (const s of [-1, 1]) k.add(cyl(0.05, 0.05, 0.06, 10), 0x4a4e5c, [s * 0.24, 0.5, 0.8], { r: [0, 0, H] }).add(cyl(0.035, 0.035, 0.01, 8), C.lime, [s * 0.275, 0.5, 0.8], { r: [0, 0, H], glow: true });
    k.add(rbox(0.5, 0.04, 0.04, 0.012), LEATHER, [0, 0.62, 0.52]);
  } else {
    k.on(hips).add(tor(0.37, 0.04), CHROME, [0, 0.5, 0.33], { s: [1, 0.85, 1] });
    k.add(cap(0.08, 0.24), CREAM, [0, 0.86, -0.12], { r: [H, 0, 0] }).add(cyl(0.03, 0.03, 0.05, 10), C.metalDark, [0, 0.86, 0.1], { r: [H, 0, 0] });
    for (const z of [-0.2, -0.04]) k.add(tor(0.085, 0.012), LEATHER, [0, 0.86, z]);
    k.tube([0, 0.86, 0.12, 0.1, 0.92, 0.2, 0.12, 0.84, 0.31], 0.018, C.metalDark);
    k.add(sph(0.022, 6, 4), C.red, [0.06, 0.93, -0.12], { glow: true });
    k.on(head).pane(new THREE.SphereGeometry(0.5, 24, 16).translate(0, 0.72, 0.68), 0xbfe9f2, 0.26);
  }
  k.on();
  return { hip: 0.3 };
}

const SLUGS = [(k: Kit, look: number): Stance => slug(k, look, false), (k: Kit, look: number): Stance => slug(k, look, true)];

const CAST: Record<NpcKind, ((k: Kit, look: number) => Stance)[]> = { human: PEOPLE, wizard: WIZARDS, alien: ALIENS, robot: ROBOTS, slug: SLUGS };
/** How many different individuals each kind has; buildNpc takes `variant` modulo this. */
export const NPC_VARIANTS: Record<NpcKind, number> = { human: PEOPLE.length, wizard: WIZARDS.length, alien: ALIENS.length, robot: ROBOTS.length, slug: SLUGS.length };

/** What the animator knows about a rig beyond the plain record the game holds; found again by the rig's root. */
interface Puppet {
  /** How it gets about: on two legs, as a gumdrop on flat feet, as a machine on a ball or pistons, on its belly. */
  gait: 'biped' | 'gumdrop' | 'machine' | 'crawler';
  /** Joints by tag. */
  j: Record<string, THREE.Object3D[]>;
  stance: Stance;
  /** Offsets idle fidgets so a crowd does not move as one. */
  seed: number;
  last: number;
  /** Angle of anything that whirs (saws, drills). */
  whir: number;
  /** The walk phase last frame, and how much of a jog the walk has become (0..1), judged by how fast the phase runs. */
  phase: number; jog: number;
}
const puppets = new WeakMap<THREE.Object3D, Puppet>();
let born = 0;

function mix32(v: number): number {
  let h = Math.imul(v ^ (v >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 13), 0x45d9f3b);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Every creature carries a face and its own silhouette. `variant` picks which of its kind it is (modulo NPC_VARIANTS;
 * going round again changes skin, hair and trim); `color` is the main garment or hide, and the one material in `tint`
 * is what the game recolours (frozen, gooed). Models are built once per look and shared: a rig owns only its joints
 * and its tint, and the whole creature is one draw call.
 */
export function buildNpc(kind: NpcKind, color: number, variant = 0): NpcRig {
  const root = new THREE.Group(), inner = new THREE.Group();
  root.add(inner);
  const mat = modelPaint(color), cast = CAST[kind] ?? PEOPLE;
  const v = Math.abs(Math.floor(variant)) || 0, which = v % cast.length, look = (mix32(color) + Math.floor(v / cast.length)) % 4;
  const m = model(`${kind}:${which}:${look}`, 0.5, (k) => cast[which]!(k, look));
  const bones = spawn(m, inner, mat);
  const j: Record<string, THREE.Object3D[]> = {};
  m.joints.forEach((jt, i) => (j[jt.tag] ??= []).push(bones[i]!));
  const gait: Puppet['gait'] = kind === 'slug' ? 'crawler' : kind === 'robot' ? 'machine' : j.spine ? 'biped' : 'gumdrop';
  puppets.set(root, { gait, j, stance: m.stance ?? { hip: 0.8 }, seed: (born++ * 2.399) % 50, last: -1, whir: 0, phase: 0, jog: 0 });
  const rig: NpcRig = { root, inner, legs: j.leg ?? [], tint: [mat], arms: j.arm ?? [], head: j.head?.[0] };
  // Models are built arms-down with whatever they carry laid out for the pose that holds it, so stand it up once now.
  animateNpc(rig, 'idle', 0, 0);
  return rig;
}

// The animator keeps its own eased state on each joint (userData), so nothing else writing to a joint can drag a pose off.

/** Eases a joint toward an angle; k = 1 snaps. */
function turn(o: THREE.Object3D | undefined, x: number, y: number, z: number, k: number): void {
  if (!o) return;
  const a = (o.userData.a ??= [x, y, z]) as number[];
  a[0]! += (x - a[0]!) * k; a[1]! += (y - a[1]!) * k; a[2]! += (z - a[2]!) * k;
  o.rotation.set(a[0]!, a[1]!, a[2]!);
}
/** Eases a joint toward an offset from where it was built. */
function shift(o: THREE.Object3D | undefined, x: number, y: number, z: number, k: number): void {
  if (!o) return;
  const home = (o.userData.home ??= o.position.clone()) as THREE.Vector3, a = (o.userData.p ??= [x, y, z]) as number[];
  a[0]! += (x - a[0]!) * k; a[1]! += (y - a[1]!) * k; a[2]! += (z - a[2]!) * k;
  o.position.set(home.x + a[0]!, home.y + a[1]!, home.z + a[2]!);
}
/** Eases a joint's stretch. */
function size(o: THREE.Object3D | undefined, x: number, y: number, z: number, k: number): void {
  if (o) o.scale.set(o.scale.x + (x - o.scale.x) * k, o.scale.y + (y - o.scale.y) * k, o.scale.z + (z - o.scale.z) * k);
}

/** Poses the biped plays out with act() (drum is sat, so it has its own branch). */
const ACT_POSES = new Set<NpcPose>(['strum', 'sing', 'juggle', 'dance', 'statue', 'mime', 'fiddle', 'sketch', 'clap']);

/** Two-legged figures: townsfolk, wizards, the taller aliens. */
function biped(p: Puppet, pose: NpcPose, phase: number, t: number, k: number, jog: number): void {
  const st = p.stance, j = p.j, stride = st.stride ?? 1, stoop = st.stoop ?? 0, out = st.armOut ?? 0.1, bend = st.elbow ?? 0.15;
  const s = Math.sin(phase), c = Math.cos(phase), breath = Math.sin(t * 1.7);
  let hipY = 0, lean = 0, sway = 0, hipTurn = 0, spX = stoop, spY = 0, spZ = 0, hdX = -stoop * 0.7, hdY = 0, hdZ = 0, skirt = 0, skirtLen = 1, flap = Math.sin(t * 1.3) * 0.03, trail = 0;
  const leg = [0, 0], legZ = [0, 0], knee = [0, 0], arm = [0, 0], armZ = [out, out], elb = [-bend * 0.35 - 0.1, -bend * 0.35 - 0.1], elbZ = [0, 0];
  // An arm that carries something keeps its angles and only sways.
  const held = (i: number, swing: number): void => { const h = st.hold?.[i]; if (h) { arm[i] = h[0] + swing * 0.25; elb[i] = h[1]; if (h[2] !== undefined) armZ[i] = h[2]; } };
  const free = st.hold?.[0] ? (st.hold?.[1] ? -1 : 1) : 0;
  const look = (): void => { hdY = Math.sin(t * 0.53) * 0.32 + Math.sin(t * 0.21 + 1.3) * 0.22; hdX += Math.sin(t * 0.37 + 2) * 0.05; };
  /** The standing acts (sim/acts.ts): arm 0 is the left, a negative arm angle swings it forward and up. */
  const act = (a: NpcPose, t: number): void => {
    const bob = Math.sin(t * 6);
    knee[0] = knee[1] = 0.08 + Math.max(0, bob) * 0.08; hipY = -Math.max(0, bob) * 0.02 * st.hip;
    if (a === 'strum') {
      arm[0] = -1.0; armZ[0] = 0.55; elb[0] = -1.25;
      arm[1] = -0.55; armZ[1] = 0.2; elb[1] = -1.35 + Math.sin(t * 12) * 0.28;
      hdX = 0.1 + bob * 0.07; spZ = Math.sin(t * 3) * 0.05;
    } else if (a === 'sing') {
      arm[0] = -2.0; armZ[0] = 0.15; elb[0] = -1.95;
      arm[1] = -0.7 + Math.sin(t * 1.7) * 0.5; armZ[1] = 0.6 + Math.sin(t * 2.3) * 0.3; elb[1] = -0.5;
      hdX = -0.15 + Math.sin(t * 2.1) * 0.08; spY = Math.sin(t * 1.3) * 0.15; sway = Math.sin(t * 3) * 0.04;
    } else if (a === 'juggle') {
      // Hands low and forward, each tossing in turn as the balls come round (systems/acts.ts flies them).
      for (const i of [0, 1]) { const toss = Math.max(0, Math.sin(t * 5 * Math.PI / 2.5 + i * Math.PI)); arm[i] = -0.75 - toss * 0.35; armZ[i] = 0.28; elb[i] = -1.0 - toss * 0.25; }
      hdX = -0.35; hdY = Math.sin(t * 2) * 0.06;
    } else if (a === 'dance') {
      // A routine of three moves, four seconds each: the bounce, the kick and the spin-and-point.
      const move = Math.floor(t / 4) % 3, beat = t * Math.PI * 2;
      if (move === 0) {
        hipY = -Math.abs(Math.sin(beat)) * 0.08 * st.hip; knee[0] = knee[1] = 0.25 + Math.abs(Math.sin(beat)) * 0.25; leg[0] = leg[1] = -0.12;
        for (const i of [0, 1]) { arm[i] = -1.2 + Math.sin(beat + i * Math.PI) * 0.6; elb[i] = -1.4; armZ[i] = 0.4; }
        spY = Math.sin(beat) * 0.2;
      } else if (move === 1) {
        const kick = Math.max(0, Math.sin(beat)), side = Math.sin(beat / 2) > 0 ? 0 : 1;
        leg[side] = -kick * 1.1; knee[side] = kick * 0.3; knee[1 - side] = 0.15;
        for (const i of [0, 1]) { armZ[i] = 1.3 + Math.sin(beat + i) * 0.3; elb[i] = -0.2; }
        hdX = -0.1;
      } else {
        spY = Math.sin(t * 3) * 0.9; hipTurn = Math.sin(t * 3) * 0.4;
        arm[0] = -2.6; armZ[0] = 0.3; elb[0] = 0; arm[1] = -0.3; armZ[1] = 1.1; elb[1] = -0.2;
        hdY = -spY * 0.5;
      }
    } else if (a === 'statue') {
      // Holds a pose without a breath; every few seconds snaps to another one, and now and then gives a wink.
      knee[0] = knee[1] = 0; hipY = 0; sway = 0;
      const which = Math.floor(t / 7) % 3, into = t % 7;
      if (which === 0) { arm[1] = -2.9; armZ[1] = 0.2; elb[1] = 0; armZ[0] = 0.9; elb[0] = -1.8; }
      else if (which === 1) { arm[0] = -1.5; armZ[0] = 0.1; elb[0] = 0; arm[1] = -0.2; armZ[1] = 0.25; elb[1] = -0.3; hdY = 0.4; }
      else { arm[0] = arm[1] = -0.4; armZ[0] = armZ[1] = 0.9; elb[0] = elb[1] = -2; leg[0] = -0.35; hdX = -0.2; }
      if (into > 4 && into < 4.35) { hdZ = 0.22; hdX -= 0.08; }
    } else if (a === 'mime') {
      // Palms flat on a wall nobody else can see, feeling along it; then the box, a hand on each side of it.
      const box = Math.floor(t / 5) % 2 === 1, slide = Math.sin(t * 1.6);
      if (!box) { for (const i of [0, 1]) { arm[i] = -1.45 + (i ? slide : -slide) * 0.18; armZ[i] = 0.25 + slide * (i ? 0.12 : -0.12); elb[i] = -0.55; } spY = slide * 0.12; }
      else { arm[0] = -1.2; armZ[0] = 0.9; elb[0] = -0.4; arm[1] = -1.2 + Math.sin(t * 2) * 0.4; armZ[1] = 0.9; elb[1] = -0.4; hdY = Math.sin(t * 2) * 0.3; }
      hdX = -0.1;
    } else if (a === 'fiddle') {
      arm[0] = -1.55; armZ[0] = 0.75; elb[0] = -1.75; hdZ = 0.32; hdX = 0.12;
      const bow = Math.sin(t * 3.2);
      arm[1] = -1.05; armZ[1] = 0.45 + bow * 0.38; elb[1] = -0.85 + bow * 0.45;
      spZ = bow * 0.05;
    } else if (a === 'sketch') {
      arm[1] = -1.25 + Math.sin(t * 5) * 0.12; armZ[1] = 0.25 + Math.cos(t * 5) * 0.1; elb[1] = -0.55;
      arm[0] = -0.6; armZ[0] = 0.3; elb[0] = -1.3;
      hdY = Math.sin(t * 0.8) > 0.4 ? -0.5 : -0.1; hdX = -0.1;
    } else if (a === 'clap') {
      for (const i of [0, 1]) { arm[i] = -1.1; elb[i] = -1.25; armZ[i] = 0.08 + Math.abs(Math.sin(t * 7)) * 0.32; }
      hdX = -0.08; hdY = Math.sin(t * 0.9) * 0.1;
    }
  };
  if (pose === 'walk' || pose === 'panic') {
    // A hurried walk turns into a jog: longer stride, knees up, a bounce, elbows bent and pumping.
    const run = pose === 'panic', a = (run ? 0.95 : 0.6 + jog * 0.28) * stride, lift = run ? 1.5 : 0.95 + jog * 0.6;
    leg[0] = s * a - jog * 0.12; leg[1] = -s * a - jog * 0.12;
    knee[0] = (Math.max(0, -c) * lift + jog * 0.2) * stride; knee[1] = (Math.max(0, c) * lift + jog * 0.2) * stride;
    hipY = (-Math.abs(s) * 0.035 + jog * 0.03 * Math.cos(phase * 2)) * stride * st.hip;
    hipTurn = -s * 0.07 * stride;
    spY = s * 0.1 - hipTurn; sway = c * 0.025;
    flap = Math.sin(phase * 2) * (run ? 0.45 : 0.22);
    skirt = Math.sin(phase * 2 + 1) * 0.04;
    if (run) {
      lean = 0.16; hdX -= 0.3;
      for (const i of [0, 1]) { arm[i] = -2.75 + Math.sin(t * 13 + i * 2.2) * 0.3; armZ[i] = 0.3 + Math.sin(t * 11 + i) * 0.18; elb[i] = -0.3 + Math.sin(t * 15 + i * 1.3) * 0.25; }
    } else {
      const pump = 0.5 + jog * 0.35, fold = bend + 0.2 + jog * Math.max(0, 1.35 - bend);
      arm[0] = -s * pump * stride; arm[1] = s * pump * stride;
      elb[0] = -fold - Math.max(0, s) * 0.3; elb[1] = -fold - Math.max(0, -s) * 0.3;
      lean = jog * 0.1; spX += 0.03 + jog * 0.07; hdX -= jog * 0.12; hdY = -s * 0.06;
      held(0, arm[0]); held(1, arm[1]);
    }
  } else if (pose === 'sit') {
    hipY = 0.53 - st.hip;
    leg[0] = leg[1] = -H + 0.06; knee[0] = knee[1] = H - 0.04; legZ[0] = legZ[1] = 0.07;
    arm[0] = arm[1] = -0.5; elb[0] = elb[1] = -0.85; armZ[0] = armZ[1] = out * 0.5;
    held(0, 0); held(1, 0);
    spX += 0.04 + breath * 0.008; skirt = -1.4; skirtLen = 0.62;
    look();
  } else if (pose === 'cower') {
    hipY = -0.586 * st.hip;
    leg[0] = leg[1] = -1.25; knee[0] = knee[1] = 2.3; legZ[0] = legZ[1] = 0.12;
    spX = 0.75; hdX = 0.3; spZ = Math.sin(t * 37) * 0.012;
    for (const i of [0, 1]) { arm[i] = -2.6; elb[i] = -2.1 + Math.sin(t * 31 + i) * 0.04; armZ[i] = -0.3; }
    skirt = -1.0; skirtLen = 0.7;
  } else if (pose === 'limp') {
    // Run over (sim/npc.ts Ragdoll; game.ts tumbles the whole body): arms and legs flung out and flopping, head loose.
    leg[0] = 0.35 + Math.sin(t * 7.3) * 0.3; leg[1] = -0.25 + Math.sin(t * 6.1 + 2) * 0.3; legZ[0] = legZ[1] = 0.32;
    knee[0] = 0.5 + Math.sin(t * 8.7) * 0.25; knee[1] = 0.3 + Math.sin(t * 7.9 + 1) * 0.25;
    for (const i of [0, 1]) { arm[i] = -2.3 + Math.sin(t * 9.1 + i * 2.4) * 0.5; armZ[i] = 0.95 + Math.sin(t * 7.7 + i) * 0.25; elb[i] = -0.25 + Math.sin(t * 10.3 + i) * 0.2; }
    spX = 0.1; spZ = Math.sin(t * 5.3) * 0.1; hdX = 0.35 + Math.sin(t * 6.7) * 0.2; hdZ = Math.sin(t * 5.9) * 0.25;
    skirt = -0.6; skirtLen = 0.75; flap = Math.sin(t * 12) * 0.4; trail = 0.6;
  } else if (pose === 'fly') {
    // Astride a broom: hips half a metre over whatever the rig stands on, hands down on the handle.
    hipY = 0.5 - st.hip; lean = 0.38;
    leg[0] = leg[1] = -1.0; knee[0] = knee[1] = 1.55; legZ[0] = legZ[1] = 0.34;
    for (const i of [0, 1]) { arm[i] = -1.2; elb[i] = -0.3; armZ[i] = -0.12; }
    held(0, 0); held(1, 0);
    spX = stoop * 0.5 + 0.12 + breath * 0.01; hdX = -0.42; hdY = Math.sin(t * 0.6) * 0.2;
    // The robe rides up over the knees; hat tips, scarves and tails stream behind.
    skirt = -0.75 + Math.sin(t * 9) * 0.05; skirtLen = 0.6; flap = 0; trail = 0.9 + Math.sin(t * 8) * 0.12;
  } else if (pose === 'drum') {
    // Sat on an upturned bucket (or the band's stool), both sticks going, head nodding to it.
    hipY = 0.48 - st.hip;
    leg[0] = leg[1] = -H + 0.06; knee[0] = knee[1] = H - 0.04; legZ[0] = legZ[1] = 0.16;
    for (const i of [0, 1]) { const b = Math.sin(t * 10 + i * Math.PI); arm[i] = -0.95 + b * 0.32; elb[i] = -1.25 + b * 0.35; armZ[i] = 0.32; }
    spX += 0.12; hdX = Math.sin(t * 10) * 0.08; skirt = -1.4; skirtLen = 0.62;
  } else if (ACT_POSES.has(pose)) {
    act(pose, t);
  } else {
    // idle, talk, wave: standing, breathing, shifting weight.
    // The weight drifts from one foot to the other and the knee of the idle leg goes soft.
    const drift = Math.sin(t * 0.31);
    spX += breath * 0.012; sway = drift * 0.03; spZ = -sway;
    knee[0] = Math.max(0, drift) * 0.16; knee[1] = Math.max(0, -drift) * 0.16; leg[0] = -knee[0] * 0.55; leg[1] = -knee[1] * 0.55;
    armZ[0] += breath * 0.012; armZ[1] += breath * 0.012;
    held(0, 0); held(1, 0);
    if (pose === 'talk') {
      hdX += Math.sin(t * 3.1) * 0.09 + Math.sin(t * 1.3) * 0.04; hdY = Math.sin(t * 0.9) * 0.14; spY = Math.sin(t * 1.1) * 0.06;
      if (free >= 0) { arm[free] = -0.5 + Math.sin(t * 4.2) * 0.2; elb[free] = -1.55 + Math.sin(t * 5.3 + 1) * 0.35; armZ[free] = out + 0.12 + Math.sin(t * 2.6) * 0.1; }
    } else if (pose === 'wave') {
      hdZ = 0.1; hdY = 0.1; spZ = 0.05;
      if (free >= 0) { armZ[free] = 1.95; arm[free] = -0.1; elb[free] = -0.15; elbZ[free] = 1.05 + Math.sin(t * 9) * 0.42; }
    } else look();
  }
  shift(j.hips?.[0], 0, hipY, 0, k);
  turn(j.hips?.[0], lean, hipTurn, sway, k);
  turn(j.spine?.[0], spX, spY, spZ, k);
  turn(j.head?.[0], hdX, hdY, hdZ, k);
  for (const i of [0, 1]) {
    const side = i ? 1 : -1;
    turn(j.leg?.[i], leg[i]!, 0, side * legZ[i]!, k);
    turn(j.knee?.[i], knee[i]!, 0, 0, k);
    turn(j.arm?.[i], arm[i]!, 0, side * armZ[i]!, k);
    turn(j.elbow?.[i], elb[i]!, 0, side * elbZ[i]!, k);
  }
  const sk = j.skirt?.[0];
  if (sk) { turn(sk, skirt, 0, 0, k); size(sk, 1, skirtLen, 1, k); }
  j.dangle?.forEach((d, i) => turn(d, trail + flap * (i % 2 ? -1 : 1) + Math.sin(t * 2.1 + i * 1.7) * 0.03, 0, Math.sin(t * 1.6 + i) * 0.04, k));
  j.stalk?.forEach((d, i) => turn(d, Math.sin(t * 0.9 + i * 2) * 0.1 - lean, 0, Math.sin(t * 0.7 + i) * 0.1, k));
}

/** Gumdrops and blobs: a soft body bobbing on two flat feet, eyes on stalks, arms like rope. */
function gumdrop(p: Puppet, pose: NpcPose, phase: number, t: number, k: number): void {
  const j = p.j, s = Math.sin(phase), c = Math.cos(phase), breath = Math.sin(t * 1.9);
  let y = 0, lean = 0, roll = 0, tall = 1 + breath * 0.012, wide = 1 - breath * 0.006, hdX = 0, hdY = 0, sink = 0, stX = 0, spread = 0, footY = 0, footZ = 0;
  const foot = [0, 0], lift = [0, 0], arm = [0, 0], armZ = [0, 0], elb = [0, 0];
  if (pose === 'walk' || pose === 'panic') {
    const run = pose === 'panic' ? 1.5 : 1;
    roll = s * 0.075 * run; y = Math.abs(c) * 0.035 * run;
    foot[0] = s * 0.5 * run; foot[1] = -s * 0.5 * run; lift[0] = Math.max(0, c) * 0.05; lift[1] = Math.max(0, -c) * 0.05;
    arm[0] = -s * 0.4; arm[1] = s * 0.4; stX = Math.sin(phase * 2) * 0.1;
    tall = 1 + Math.sin(phase * 2) * 0.03; wide = 1 - Math.sin(phase * 2) * 0.015;
    if (run > 1) {
      lean = 0.14; spread = 0.3; hdX = -0.2 + Math.sin(t * 19) * 0.08;
      for (const i of [0, 1]) { armZ[i] = 2.2 + Math.sin(t * 13 + i * 2) * 0.35; elb[i] = Math.sin(t * 16 + i) * 0.5; }
    }
  } else if (pose === 'sit') {
    // Up on the seat, feet swinging clear of the ground.
    y = 0.45 - p.stance.hip; footY = y - 0.06; footZ = 0.2;
    foot[0] = -0.7 + Math.sin(t * 2.1) * 0.25; foot[1] = -0.7 - Math.sin(t * 2.1) * 0.25;
    tall = 0.96; wide = 1.03; hdY = Math.sin(t * 0.5) * 0.4; stX = Math.sin(t * 0.8) * 0.08;
  } else if (pose === 'cower') {
    tall = 0.72; wide = 1.13; sink = 0.16; spread = 0.35; stX = 0.5; hdX = 0.5; roll = Math.sin(t * 39) * 0.014;
    for (const i of [0, 1]) { arm[i] = -1.5; armZ[i] = 0.5; elb[i] = -1.3; }
  } else if (pose === 'fly') {
    y = 0.5 - p.stance.hip; footY = y; lean = 0.3; stX = -0.7; hdX = -0.5;
    foot[0] = foot[1] = 0.6; arm[0] = arm[1] = -0.9;
  } else {
    roll = Math.sin(t * 0.4) * 0.025;
    hdY = Math.sin(t * 0.53) * 0.4 + Math.sin(t * 0.21 + 1.3) * 0.25; hdX = Math.sin(t * 0.37) * 0.08;
    if (pose === 'talk') { arm[0] = -0.8 + Math.sin(t * 4.2) * 0.25; elb[0] = -0.7 + Math.sin(t * 5.3) * 0.4; armZ[0] = 0.3; hdX = Math.sin(t * 3.1) * 0.14; hdY = Math.sin(t * 0.9) * 0.15; }
    if (pose === 'wave') { armZ[0] = 2.3 + Math.sin(t * 9) * 0.4; elb[0] = Math.sin(t * 9 + 1) * 0.3; hdY = -0.2; spread = 0.12; }
  }
  const hips = j.hips?.[0];
  shift(hips, 0, y, 0, k);
  turn(hips, lean, 0, roll, k);
  size(hips, wide, tall, wide, k);
  shift(j.head?.[0], 0, -sink, 0, k);
  turn(j.head?.[0], hdX, hdY, 0, k);
  for (const i of [0, 1]) {
    const side = i ? 1 : -1;
    shift(j.leg?.[i], 0, footY + lift[i]!, footZ, k);
    turn(j.leg?.[i], foot[i]!, 0, 0, k);
    turn(j.arm?.[i], arm[i]!, 0, side * armZ[i]!, k);
    turn(j.elbow?.[i], elb[i]!, 0, 0, k);
    shift(j.stalk?.[i], 0, -sink * 0.8, 0, k);
    turn(j.stalk?.[i], stX + Math.sin(t * 0.9 + i * 2.1) * 0.1, 0, side * (spread + Math.sin(t * 0.7 + i * 1.3) * 0.09), k);
  }
  j.dangle?.forEach((d, i) => turn(d, -lean * 2 + stX * 0.5 + Math.sin(t * 2.3 + i * 1.7) * 0.08, 0, Math.sin(t * 1.7 + i) * 0.1 - roll * 2, k));
}

/** Rogue machines, on a ball or on pistons: a turret that scans, arms that end in tools, and something always whirring. */
function machine(p: Puppet, pose: NpcPose, phase: number, t: number, k: number, dt: number): void {
  const j = p.j, st = p.stance, s = Math.sin(phase), c = Math.cos(phase), stride = st.stride ?? 1;
  let y = Math.sin(t * 23) * 0.003, lean = 0, roll = Math.sin(t * 0.6) * 0.015, hdX = 0, hdY = Math.sin(t * 0.7) * 0.55, hdDrop = 0, whir = 5, aerial = 0;
  const leg = [0, 0], knee = [0, 0], arm = [0, 0], armZ = [0.04, 0.04], elb = [0, 0], elbZ = [0, 0];
  if (pose === 'walk' || pose === 'panic') {
    const run = pose === 'panic';
    lean = run ? 0.2 : 0.1; roll = s * 0.05; whir = run ? 40 : 24; aerial = -0.3;
    leg[0] = s * 0.55 * stride; leg[1] = -s * 0.55 * stride; knee[0] = Math.max(0, -c) * 0.7; knee[1] = Math.max(0, c) * 0.7;
    if (j.leg) y -= Math.abs(s) * 0.03;
    hdY = Math.sin(t * 1.3) * 0.3;
    if (run) { hdY = Math.sin(t * 17) * 1.1; for (const i of [0, 1]) { arm[i] = -2.5 + Math.sin(t * 12 + i * 2) * 0.3; armZ[i] = 0.35; elb[i] = Math.sin(t * 15 + i) * 0.4; } }
    else { arm[0] = -0.35 + s * 0.25; arm[1] = -0.35 - s * 0.25; elb[0] = elb[1] = -0.45; } // tools up and ready
  } else if (pose === 'sit') {
    // Powered down: slumped, head on its chest, nothing turning.
    if (j.leg) { y = 0.53 - st.hip; leg[0] = leg[1] = -H + 0.05; knee[0] = knee[1] = H; } else y = -0.05;
    lean = 0.07; hdX = 0.5; hdY = 0; whir = 0; arm[0] = arm[1] = 0.08; aerial = 0.5;
  } else if (pose === 'cower') {
    lean = 0.3; hdDrop = 0.1; hdX = 0.45; hdY = 0; whir = 0; roll = Math.sin(t * 35) * 0.02; aerial = 0.8;
    if (j.leg) { y = -0.25 * st.hip; leg[0] = leg[1] = -1.0; knee[0] = knee[1] = 1.7; }
    for (const i of [0, 1]) { arm[i] = -2.5; armZ[i] = -0.15; elb[i] = -1.3; }
  } else if (pose === 'fly') {
    lean = 0.35; whir = 30; arm[0] = arm[1] = 0.8; aerial = -0.8; hdX = -0.3; hdY = 0;
    leg[0] = leg[1] = 0.5; knee[0] = knee[1] = 0.3;
  } else if (pose === 'talk') {
    arm[0] = -0.9 + Math.sin(t * 3.3) * 0.25; elb[0] = -0.5 + Math.sin(t * 4.1) * 0.3; hdX = Math.sin(t * 2.7) * 0.08; hdY = Math.sin(t * 0.9) * 0.2; whir = 9;
  } else if (pose === 'wave') {
    armZ[0] = 2.3; elbZ[0] = 0.5 + Math.sin(t * 8) * 0.45; hdY = -0.25; whir = 14;
  } else elb[0] = -(Math.max(0, Math.sin(t * 1.1)) ** 4) * 0.5; // the claw flexes now and then
  p.whir += whir * dt;
  const wheel = j.wheel?.[0];
  if (wheel) wheel.rotation.x = phase * 1.6;
  shift(j.hips?.[0], 0, y, 0, k);
  turn(j.hips?.[0], lean, 0, roll, k);
  shift(j.head?.[0], 0, -hdDrop, 0, k);
  turn(j.head?.[0], hdX, hdY, 0, k);
  for (const i of [0, 1]) {
    const side = i ? 1 : -1;
    turn(j.leg?.[i], leg[i]!, 0, 0, k);
    turn(j.knee?.[i], knee[i]!, 0, 0, k);
    turn(j.arm?.[i], arm[i]!, 0, side * armZ[i]!, k);
    turn(j.elbow?.[i], elb[i]!, 0, side * elbZ[i]!, k);
  }
  j.saw?.forEach((o) => (o.rotation.x = p.whir));
  j.drill?.forEach((o) => (o.rotation.y = p.whir * 1.4));
  j.dangle?.forEach((d, i) => turn(d, aerial + Math.sin(t * 3.1 + i * 1.7) * 0.07, 0, Math.sin(t * 2.3 + i) * 0.07 - roll * 2, k));
}

/** Slugs: a body that bunches and stretches, a tail that wags, a head that rears, eyes on stalks. */
function crawler(p: Puppet, pose: NpcPose, phase: number, t: number, k: number): void {
  const j = p.j, breath = Math.sin(t * 1.6);
  let long = 1, tall = 1 + breath * 0.02, wide = 1, hdX = 0, hdY = Math.sin(t * 0.5) * 0.22, tail = Math.sin(t * 1.2) * 0.2, tailX = 0, stX = 0, spread = 0, sink = 0, whip = 0.12;
  if (pose === 'walk' || pose === 'panic') {
    const a = pose === 'panic' ? 1.7 : 1, w = Math.sin(phase * 2);
    long = 1 + w * 0.07 * a; tall = 1 - w * 0.05 * a; hdX = Math.sin(phase * 2 + 1) * 0.08 * a - (a > 1 ? 0.2 : 0); hdY = Math.sin(phase) * 0.1;
    tail = Math.sin(phase) * 0.4 * a; stX = Math.sin(phase * 2 + 2) * 0.12;
    if (a > 1) { spread = 0.45; whip = 0.4; }
  } else if (pose === 'sit') { tall = 0.9; wide = 1.05; stX = 0.55; hdX = 0.12; tail = 0.9; hdY *= 0.4; }
  else if (pose === 'cower') { tall = 0.76; wide = 1.1; long = 0.92; hdX = 0.3; hdY = 0; sink = 0.2; spread = 0.3; stX = 0.4; tail = Math.sin(t * 30) * 0.08; wide += Math.sin(t * 37) * 0.008; }
  else if (pose === 'fly') { stX = -0.8; hdX = -0.2; tail = 0; tailX = -0.3; long = 1.06; }
  else if (pose === 'talk') { hdX = -0.3 + Math.sin(t * 3) * 0.08; hdY = Math.sin(t * 0.9) * 0.15; stX = Math.sin(t * 3) * 0.15; }
  else if (pose === 'wave') { hdX = -0.45; hdY = 0; spread = 0.3 + Math.sin(t * 8) * 0.3; tail = Math.sin(t * 6) * 0.5; }
  const hips = j.hips?.[0];
  size(hips, wide, tall, long, k);
  turn(j.head?.[0], hdX, hdY, 0, k);
  turn(j.tail?.[0], tailX, tail, 0, k);
  j.stalk?.forEach((o, i) => {
    const side = i ? 1 : -1;
    shift(o, 0, -sink, 0, k);
    turn(o, stX + Math.sin(t * (whip > 0.2 ? 14 : 0.8) + i * 2.1) * whip, 0, side * (spread + Math.sin(t * 0.6 + i) * 0.1) * -1, k);
  });
}

/**
 * Poses a creature for this frame. `phase` is its walk phase (Npc.walkPhase), `time` the running clock in seconds.
 * Poses ease into one another, so it can be called with a different pose from one frame to the next. Every kind
 * answers every pose in its own way: a slug cannot sit, but it can flatten and sulk.
 */
export function animateNpc(rig: NpcRig, pose: NpcPose, phase: number, time: number): void {
  const p = puppets.get(rig.root);
  if (!p) {
    const a = pose === 'walk' || pose === 'panic' ? 0.7 : 0;
    rig.legs.forEach((leg, i) => (leg.rotation.x = Math.sin(phase + i * Math.PI) * a));
    return;
  }
  const dt = time - p.last, fresh = p.last < 0 || dt <= 0 || dt > 0.4, k = fresh ? 1 : Math.min(1, dt * 14), t = time + p.seed;
  p.last = time;
  // The game says 'walk' for a stroll and for a jog alike; the legs can tell by how fast the phase is turning over.
  const cadence = fresh ? 0 : (phase - p.phase) / dt;
  p.phase = phase;
  p.jog += (Math.min(1, Math.max(0, (cadence - 6.2) / 2.2)) - p.jog) * (fresh ? 0 : Math.min(1, dt * 5));
  if (p.gait === 'biped') biped(p, pose, phase, t, k, pose === 'walk' ? p.jog : 0);
  else if (p.gait === 'gumdrop') gumdrop(p, pose, phase, t, k);
  else if (p.gait === 'machine') machine(p, pose, phase, t, k, fresh ? 0 : dt);
  else crawler(p, pose, phase, t, k);
}

// --- Animals -------------------------------------------------------------------
// Pets and wildlife: one skinned mesh each, like the townsfolk, standing on legs with real joints. Every leg is posed
// by reaching for a footstep on the ground from a hip that sits inside the body, so a leg cannot come away from it.

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const fract = (x: number): number => x - Math.floor(x);
const PINK = 0xe9a0a8, NOSE = 0x2b2430;

/** One leg as built: joint numbers, bone lengths, where the hip is in model space, how high the ankle rides over the sole. */
interface LegPlan { up: number; low: number; paw: number; a: number; b: number; x: number; y: number; z: number; ankle: number; front: boolean; bend: number }
/** What the animator needs to know about a built animal. */
interface Anatomy {
  form: 'quad' | 'bird';
  /** The body joint's place in model space (y, z). */
  py: number; pz: number;
  legs: LegPlan[];
  walk: GaitDef; run: GaitDef;
  /** Quadrupeds: shoulder and hip joint heights standing, sitting and lying, and half the distance between them. */
  sy: number; hy: number; zl: number; sitS: number; sitH: number; lieS: number; lieH: number;
  /** Sits up on its haunches with its front paws at its mouth. */
  upright: boolean;
  tail: 'wag' | 'swish' | 'bush' | 'bob' | 'curl' | 'fan';
  ear: 'flop' | 'prick' | 'long' | 'round' | 'none';
  /** Birds: side-to-side roll of the walk, how far the body sinks to float, whether the head pumps as it walks. */
  waddle: number; float: number; pump: number;
}

interface Tail { style: Anatomy['tail']; /** [up, back] steps from the root for each of three bones. */ run: number[]; r: number[]; col?: number; tip?: number }
interface QuadSpec {
  /** Shoulder and hip joint heights, half the distance between them. */
  ys: number; yh: number; zl: number;
  /** Chest and rump radius, sideways squash, how much the waist tucks in (1 none). */
  cr: number; rr: number; wide?: number; waist?: number;
  /** Leg and paw radius; hind bone length when the hind legs are folded haunches; thigh thickness. */
  lr: number; paw: number; hind?: number; thigh?: number;
  /** Neck: length, lean forward from upright (radians), radius. */
  neck: [number, number, number];
  /** Head radius and stretch. */
  head: number; skull?: V3;
  /** Snout: length, radius, how far below the middle of the head. */
  snout: [number, number, number];
  ear: Anatomy['ear']; earSize: number;
  /** Eye radius and spacing as shares of the head radius; lid droop. */
  eye: number; gap?: number; lid?: number;
  tail: Tail;
  /** Fixed colours over the tinted coat: chest and belly, lower legs, muzzle, ears. Left out, the part takes the coat. */
  bib?: number; sock?: number; muzzle?: number; earCol?: number;
  /** Shade of the coat itself (W plain). */
  shade?: number;
  /** A mouth that opens, with a tongue in it. */
  jaw?: boolean;
  whiskers?: boolean;
  upright?: boolean;
  walk: GaitDef; run: GaitDef;
  extra?: (k: Kit, at: { body: number; neck: number; head: number; hc: V3; hr: number; coat: number }) => void;
}

/** A four-legged animal, nose toward +z, standing on y = 0. */
function quadruped(k: Kit, q: QuadSpec): Anatomy {
  const { ys, yh, zl, cr, rr, lr } = q, wide = q.wide ?? 0.9, coat = q.shade ?? W, T = { tint: true } as const;
  const ankle = q.paw * 0.62, py = (ys + yh) / 2, body = k.joint('body', [0, py, 0]);
  const cy = ys + cr * 0.3, cz = zl - cr * 0.12, ry = yh + rr * 0.3, rz = -zl + rr * 0.12;
  k.on(body);
  k.add(sph(cr, 22, 14), coat, [0, cy, cz], { s: [wide, 1, 1.05], tint: true });
  k.add(sph(rr, 22, 14), coat, [0, ry, rz], { s: [wide, 1, 1.05], tint: true });
  k.add(horn([0, ry, rz, rr * 0.98, 0, (cy + ry) / 2, (cz + rz) / 2, ((cr + rr) / 2) * (q.waist ?? 0.94), 0, cy, cz, cr * 0.98], 16), coat, O, { s: [wide, 1, 1], tint: true });
  if (q.bib !== undefined) k.add(sph(cr * 0.8, 16, 10), q.bib, [0, cy - cr * 0.2, cz + cr * 0.26], { s: [wide * 0.85, 0.95, 0.9] });

  const legs: LegPlan[] = [];
  for (const front of [true, false]) for (const s of [1, -1]) {
    const y = front ? ys : yh, z = front ? zl : -zl, x = s * (front ? cr : rr) * wide * 0.6;
    const bone = !front && q.hind ? q.hind : (y - ankle) / 1.88, fat = front ? 1 : q.thigh ?? 1.45;
    const up = k.joint('legU', [x, y, z], body), low = k.joint('legL', [x, y - bone, z], up), paw = k.joint('paw', [x, y - bone * 2, z], low);
    // Shoulder or haunch: a ball round the pivot, most of it inside the trunk, so the joint never shows a gap.
    k.on(up).add(sph(lr * 1.4 * fat, 14, 10), coat, [x, y - lr * 0.3 * fat, z], { s: [0.8, 1.2, 1.1], tint: true });
    k.add(cyl(lr * 1.12 * (front ? 1 : 1.2), lr, bone, 12), coat, [x, y - bone / 2, z], T);
    k.add(sph(lr, 12, 8), coat, [x, y - bone, z], T);
    const lowCol = q.sock ?? coat, lowT = q.sock === undefined;
    k.on(low).add(sph(lr * 0.98, 12, 8), coat, [x, y - bone, z], T);
    k.add(cyl(lr * 0.97, lr * 0.8, bone, 12), lowCol, [x, y - bone * 1.5, z], { tint: lowT });
    k.add(sph(lr * 0.8, 10, 8), lowCol, [x, y - bone * 2, z], { tint: lowT });
    k.on(paw).add(sph(q.paw, 14, 10), lowCol, [x, y - bone * 2, z + q.paw * 0.34], { s: [1, 0.62, 1.38], tint: lowT });
    for (const t of [-1, 0, 1]) k.add(sph(q.paw * 0.36, 8, 6), lowCol, [x + t * q.paw * 0.55, y - bone * 2 - ankle * 0.35, z + q.paw * (1.4 - Math.abs(t) * 0.22)], { tint: lowT });
    legs.push({ up, low, paw, a: bone, b: bone, x, y, z, ankle, front, bend: front || q.hind ? 1 : -1 });
  }

  const [nl, lean, nr] = q.neck, n0: V3 = [0, ys + cr * 0.5, zl + cr * 0.15], n1: V3 = [0, n0[1] + Math.cos(lean) * nl, n0[2] + Math.sin(lean) * nl];
  const neck = k.joint('neck', n0, body), head = k.joint('head', n1, neck), hr = q.head, sk = q.skull ?? [1, 0.94, 1];
  const hc: V3 = [0, n1[1] + hr * 0.3, n1[2] + hr * 0.25];
  k.on(neck).add(horn([0, n0[1] - cr * 0.35, n0[2] - cr * 0.3, nr * 1.3, n0[0], n0[1], n0[2], nr * 1.18, n1[0], n1[1], n1[2], nr], 12), coat, O, T);
  k.on(head).add(sph(hr, 24, 16), coat, hc, { s: sk, tint: true });
  const [sl, sr, drop] = q.snout, sz = hc[2] + hr * sk[2] * 0.62 + sl / 2, sy = hc[1] - hr * drop, long = (sl / 2 + sr * 0.6) / sr, tip = sz + sr * long;
  k.add(sph(sr, 16, 12), q.muzzle ?? coat, [0, sy, sz], { s: [1, 0.86, long], tint: q.muzzle === undefined });
  k.add(sph(sr * 0.36, 10, 8), NOSE, [0, sy + sr * 0.3, tip - sr * 0.14], { s: [1.2, 0.85, 0.8] });
  if (q.jaw) {
    k.on(k.joint('jaw', [0, sy - sr * 0.35, hc[2] + hr * 0.4], head));
    k.add(sph(sr * 0.8, 14, 8), q.muzzle ?? coat, [0, sy - sr * 0.5, sz - sl * 0.1], { s: [0.9, 0.42, long * 0.86], tint: q.muzzle === undefined });
    k.add(sph(sr * 0.5, 10, 6), 0xe0707e, [0, sy - sr * 0.34, sz + sl * 0.12], { s: [0.8, 0.25, long * 0.8] });
    k.on(head);
  } else k.add(cap(sr * 0.05, sr * 0.7), NOSE, [0, sy - sr * 0.42, tip - sr * 0.5], { r: [0, 0, H] });
  if (q.whiskers) for (const s of [-1, 1]) for (const a of [-0.25, 0.2]) k.add(bar([s * sr * 0.6, sy, tip - sr * 0.5], [s * (sr * 0.6 + hr * 0.9), sy + a * hr, tip - sr * 0.9], 0.004), C.white);
  if (q.eye > 0) for (const s of [-1, 1]) eyeball(k, [s * hr * (q.gap ?? 0.42), hc[1] + hr * 0.2, hc[2] + hr * sk[2] * 0.7], hr * q.eye, shade(coat, 0.86), q.lid ?? 0.3, 0, 0.46);
  const es = q.earSize, inner = q.earCol ?? PINK;
  if (q.ear !== 'none') for (const s of [-1, 1]) {
    const e: V3 = q.ear === 'flop' ? [s * hr * sk[0] * 0.78, hc[1] + hr * 0.5, hc[2] - hr * 0.1] : [s * hr * sk[0] * 0.55, hc[1] + hr * sk[1] * 0.72, hc[2] - hr * 0.12];
    k.on(k.joint('ear', e, head));
    if (q.ear === 'flop') k.add(sph(es, 14, 10), q.earCol ?? shade(coat, 0.72), [e[0] + s * es * 0.22, e[1] - es * 0.72, e[2]], { s: [0.34, 1, 0.72], r: [0, 0, s * 0.22], tint: q.earCol === undefined });
    else if (q.ear === 'prick') { k.add(cone(es * 0.55, es * 1.25, 8), coat, [e[0], e[1] + es * 0.45, e[2]], { s: [1, 1, 0.5], r: [0, 0, -s * 0.2], tint: true }); k.add(cone(es * 0.36, es * 0.9, 6), inner, [e[0], e[1] + es * 0.36, e[2] + es * 0.14], { s: [1, 1, 0.3], r: [0, 0, -s * 0.2] }); }
    else if (q.ear === 'long') { k.add(sph(es * 0.5, 12, 10), coat, [e[0] + s * es * 0.08, e[1] + es * 0.8, e[2] - es * 0.1], { s: [0.5, 1.9, 0.3], r: [-0.18, 0, -s * 0.12], tint: true }); k.add(sph(es * 0.34, 10, 8), inner, [e[0] + s * es * 0.08, e[1] + es * 0.8, e[2] - es * 0.04], { s: [0.45, 1.9, 0.2], r: [-0.18, 0, -s * 0.12] }); }
    else { k.add(sph(es * 0.6, 12, 8), coat, [e[0], e[1] + es * 0.3, e[2]], { s: [1, 1, 0.45], tint: true }); k.add(sph(es * 0.38, 10, 6), inner, [e[0], e[1] + es * 0.3, e[2] + es * 0.14], { s: [1, 1, 0.3] }); }
  }
  // Tail: three bones from the top of the rump, each carrying a length of it.
  const tl = q.tail, pts: V3[] = [[0, yh + rr * 0.62, -zl - rr * 0.5]];
  for (let i = 0; i < 3; i++) pts.push([0, pts[i]![1] + tl.run[i * 2]!, pts[i]![2] - tl.run[i * 2 + 1]!]);
  let tj = body;
  for (let i = 0; i < 3; i++) {
    const a = pts[i]!, b = pts[i + 1]!, col = i === 2 && tl.tip !== undefined ? tl.tip : tl.col ?? coat, tt = !(i === 2 && tl.tip !== undefined) && tl.col === undefined;
    tj = k.joint('tail', a, tj);
    k.on(tj).add(sph(tl.r[i]!, 12, 8), col, a, { tint: tt });
    k.add(horn([a[0], a[1], a[2], tl.r[i]!, b[0], b[1], b[2], tl.r[i + 1]!], 10), col, O, { tint: tt });
    if (i === 2) k.add(sph(tl.r[3]!, 12, 8), col, b, { tint: tt });
  }
  q.extra?.(k, { body, neck, head, hc, hr, coat });
  k.on();
  const span = Math.hypot(ys - yh, 2 * zl), reach = legs[2]!.a * 2;
  return {
    form: 'quad', py, pz: 0, legs, walk: q.walk, run: q.run, sy: ys, hy: yh, zl,
    sitH: Math.min(yh, rr * 0.78), sitS: q.upright ? Math.min(yh, rr * 0.78) + span * 0.8 : Math.max(ys * 0.98, rr * 0.78 + span * 0.42),
    lieS: cr * 0.78, lieH: Math.min(yh, rr * 0.74 + reach * 0), upright: !!q.upright, tail: tl.style, ear: q.ear, waddle: 0, float: 0, pump: 0,
  };
}

interface FowlSpec {
  /** Height of the middle of the body, its radius and stretch. */
  by: number; br: number; s: V3;
  /** Legs: how far apart, bone radius, toe length, colour; webbed feet. */
  legX: number; lr: number; toe: number; legCol: number; web?: boolean;
  /** Neck: length, lean, radius. */
  neck: [number, number, number];
  head: number; headCol?: number;
  /** Beak: length, radius, flatness, colour. */
  beak: [number, number, number, number];
  /** Wings: span of one, chord, shade. */
  wing: [number, number, number];
  tailLen: number;
  eye: number; cyclops?: boolean;
  breast?: number; band?: number;
  walk: GaitDef; run: GaitDef;
  waddle?: number; float?: number; pump?: number;
  extra?: (k: Kit, at: { body: number; head: number; hc: V3 }) => void;
}

/** A two-legged bird (or something shaped like one), beak toward +z. Wings are built spread; the animator folds them. */
function fowl(k: Kit, f: FowlSpec): Anatomy {
  const { by, br, s } = f, T = { tint: true } as const, body = k.joint('body', [0, by, 0]);
  k.on(body).add(sph(br, 22, 16), W, [0, by, 0], { s, r: [-0.16, 0, 0], tint: true });
  if (f.breast !== undefined) k.add(sph(br * 0.82, 16, 12), f.breast, [0, by - br * 0.05, br * s[2] * 0.3], { s: [s[0] * 0.9, s[1] * 0.92, s[2] * 0.72], r: [-0.16, 0, 0] });
  const legs: LegPlan[] = [], hipY = by - br * s[1] * 0.45, ankle = f.lr * 1.1, a = (hipY - ankle) * 0.46, b = (hipY - ankle) * 0.7;
  for (const sd of [1, -1]) {
    const x = sd * f.legX, z = -br * 0.08;
    const up = k.joint('legU', [x, hipY, z], body), low = k.joint('legL', [x, hipY - a, z], up), paw = k.joint('paw', [x, hipY - a - b, z], low);
    k.on(up).add(sph(f.lr * 2.6, 10, 8), W, [x, hipY - a * 0.3, z], { s: [0.9, 1.3, 1], tint: true }); // feathered thigh
    k.add(cyl(f.lr * 1.8, f.lr * 1.1, a, 8), W, [x, hipY - a / 2, z], T);
    k.on(low).add(cyl(f.lr, f.lr * 0.9, b, 8), f.legCol, [x, hipY - a - b / 2, z]);
    k.add(sph(f.lr * 1.15, 8, 6), f.legCol, [x, hipY - a, z]);
    k.on(paw).add(sph(f.lr * 1.2, 8, 6), f.legCol, [x, hipY - a - b, z]);
    const fy = hipY - a - b - ankle + f.lr * 0.55;
    if (f.web) k.add(sph(f.toe * 0.62, 10, 6), f.legCol, [x, fy, z + f.toe * 0.5], { s: [1.15, 0.16, 1.2] });
    else for (const t of [-1, 0, 1]) k.add(cap(f.lr * 0.62, f.toe), f.legCol, [x + t * f.toe * 0.32, fy, z + f.toe * (0.5 - Math.abs(t) * 0.08)], { r: [H, 0, -t * 0.55] });
    if (!f.web) k.add(cap(f.lr * 0.55, f.toe * 0.45), f.legCol, [x, fy, z - f.toe * 0.25], { r: [H, 0, 0] });
    legs.push({ up, low, paw, a, b, x, y: hipY, z, ankle, front: false, bend: -1 });
  }
  const [nl, lean, nr] = f.neck, n0: V3 = [0, by + br * s[1] * 0.45, br * s[2] * 0.55], n1: V3 = [0, n0[1] + Math.cos(lean) * nl, n0[2] + Math.sin(lean) * nl];
  const neck = k.joint('neck', n0, body), head = k.joint('head', n1, neck), hr = f.head, hc: V3 = [0, n1[1] + hr * 0.35, n1[2] + hr * 0.15];
  k.on(neck).add(horn([0, n0[1] - br * 0.3, n0[2] - br * 0.25, nr * 1.5, n0[0], n0[1], n0[2], nr * 1.25, n1[0], n1[1], n1[2], nr], 12), f.band ?? W, O, { tint: f.band === undefined });
  k.on(head).add(sph(hr, 18, 12), f.headCol ?? W, hc, { tint: f.headCol === undefined });
  const [bl, bk, flat, bc] = f.beak;
  if (flat < 0.7) k.add(sph(bk, 12, 8), bc, [0, hc[1] - hr * (f.cyclops ? 0.5 : 0.15), hc[2] + hr * 0.75 + bl * 0.4], { s: [1.15, flat, (bl * 0.62) / bk] });
  else k.add(cone(bk, bl, 8).rotateX(H), bc, [0, hc[1] - hr * (f.cyclops ? 0.5 : 0.12), hc[2] + hr * 0.82 + bl * 0.42], { s: [1, flat, 1] });
  if (f.cyclops) eyeball(k, [0, hc[1] + hr * 0.28, hc[2] + hr * 0.6], hr * f.eye, 0xd0d0d0, 0.25, 0, 0.5);
  else for (const sd of [-1, 1]) { k.add(sph(hr * f.eye, 10, 8), C.black, [sd * hr * 0.72, hc[1] + hr * 0.14, hc[2] + hr * 0.42]); k.add(sph(hr * f.eye * 0.38, 6, 5), C.white, [sd * hr * 0.83, hc[1] + hr * 0.2, hc[2] + hr * 0.5]); }
  const [span, chord, wshade] = f.wing;
  for (const sd of [1, -1]) {
    const w0: V3 = [sd * br * s[0] * 0.72, by + br * s[1] * 0.3, br * s[2] * 0.25], r = chord / 2;
    const wing = k.joint('wing', w0, body);
    k.on(wing).add(sph(r, 14, 8), wshade, [w0[0] + sd * span * 0.27, w0[1], w0[2] - r * 0.15], { s: [(span * 0.33) / r, 0.2, 1], tint: true });
    k.on(k.joint('wingtip', [w0[0] + sd * span * 0.5, w0[1], w0[2]], wing));
    k.add(sph(r, 14, 8), shade(wshade, 0.8), [w0[0] + sd * span * 0.72, w0[1], w0[2] - r * 0.4], { s: [(span * 0.33) / r, 0.14, 0.8], tint: true });
  }
  const t0: V3 = [0, by + br * s[1] * 0.1, -br * s[2] * 0.8];
  k.on(k.joint('tail', t0, body)).add(sph(br * 0.55, 12, 8), shade(wshade, 0.85), [0, t0[1] + f.tailLen * 0.12, t0[2] - f.tailLen * 0.5], { s: [0.9, 0.16, f.tailLen / (br * 0.55)], r: [0.22, 0, 0], tint: true });
  f.extra?.(k, { body, head, hc });
  k.on();
  return { form: 'bird', py: by, pz: 0, legs, walk: f.walk, run: f.run, sy: by, hy: by, zl: 0, sitS: 0, sitH: 0, lieS: 0, lieH: 0, upright: false, tail: 'fan', ear: 'none', waddle: f.waddle ?? 0, float: f.float ?? 0, pump: f.pump ?? 0 };
}

const WHIP: Tail = { style: 'wag', run: [0.05, 0.07, 0.06, 0.06, 0.06, 0.04], r: [0.026, 0.022, 0.017, 0.011] };

/** Dogs: a scruffy mutt, a sausage dog, a great shaggy thing that cannot see where it is going, and a small round one that snores. */
const DOGS: ((k: Kit) => Anatomy)[] = [
  (k) => quadruped(k, {
    ys: 0.33, yh: 0.32, zl: 0.17, cr: 0.105, rr: 0.09, lr: 0.03, paw: 0.04, neck: [0.13, 0.72, 0.058], head: 0.092, snout: [0.1, 0.05, 0.28],
    ear: 'flop', earSize: 0.085, eye: 0.3, tail: WHIP, bib: CREAM, sock: CREAM, muzzle: CREAM, jaw: true, walk: GAITS.trot, run: GAITS.gallop,
    extra: (kk, at) => { kk.on(at.head).add(sph(at.hr * 0.5, 12, 8), 0x9a9a9a, [-at.hr * 0.42, at.hc[1] + at.hr * 0.28, at.hc[2] + at.hr * 0.5], { s: [1, 1, 0.75], tint: true }); kk.on(at.body).add(sph(0.075, 14, 8), 0x9a9a9a, [0.02, 0.4, -0.06], { s: [1.1, 0.6, 1.3], tint: true }); },
  }),
  (k) => quadruped(k, {
    ys: 0.17, yh: 0.165, zl: 0.24, cr: 0.092, rr: 0.085, wide: 0.92, waist: 1, lr: 0.027, paw: 0.036, neck: [0.1, 0.6, 0.055], head: 0.082, skull: [0.95, 0.9, 1.05], snout: [0.13, 0.04, 0.22],
    ear: 'flop', earSize: 0.1, eye: 0.28, tail: { ...WHIP, run: [0.03, 0.08, 0.04, 0.07, 0.05, 0.05] }, jaw: true, walk: GAITS.trot, run: GAITS.gallop,
    extra: (kk, at) => { kk.on(at.neck).add(tor(0.058, 0.012).rotateX(H), C.red, [0, 0.268, 0.288], { r: [0.6, 0, 0] }); },
  }),
  (k) => quadruped(k, {
    ys: 0.46, yh: 0.45, zl: 0.24, cr: 0.17, rr: 0.16, wide: 0.95, waist: 1.04, lr: 0.05, paw: 0.062, thigh: 1.3, neck: [0.13, 0.8, 0.1], head: 0.14, skull: [1.05, 1, 1], snout: [0.09, 0.07, 0.3],
    ear: 'flop', earSize: 0.12, eye: 0.2, lid: 0.6, tail: { style: 'wag', run: [0.08, 0.08, 0.09, 0.05, 0.08, 0.0], r: [0.05, 0.055, 0.05, 0.035], tip: CREAM }, bib: CREAM, sock: CREAM, muzzle: CREAM, jaw: true, walk: GAITS.trot, run: GAITS.gallop,
    extra: (kk, at) => {
      // The fringe, and a ruff of shag round the neck and along the back.
      kk.on(at.head).add(sph(at.hr * 0.8, 16, 10), CREAM, [0, at.hc[1] + at.hr * 0.42, at.hc[2] + at.hr * 0.42], { s: [1.1, 0.6, 0.9] });
      for (const s of [-1, 1]) kk.add(sph(at.hr * 0.4, 10, 8), CREAM, [s * at.hr * 0.5, at.hc[1] + at.hr * 0.12, at.hc[2] + at.hr * 0.78], { s: [1, 1.2, 0.6] });
      kk.on(at.body);
      for (let i = 0; i < 5; i++) kk.add(sph(0.11 - i * 0.006, 12, 8), W, [(i % 2 ? 0.05 : -0.05), 0.6 - i * 0.012, 0.2 - i * 0.11], { s: [1.2, 0.7, 1], tint: true });
    },
  }),
  (k) => quadruped(k, {
    ys: 0.2, yh: 0.19, zl: 0.115, cr: 0.105, rr: 0.095, wide: 1, waist: 1.02, lr: 0.03, paw: 0.038, thigh: 1.3, neck: [0.06, 0.7, 0.07], head: 0.1, skull: [1.1, 0.92, 0.95], snout: [0.035, 0.055, 0.25],
    ear: 'prick', earSize: 0.06, eye: 0.34, gap: 0.5, lid: 0.45, tail: { style: 'curl', run: [0.04, 0.02, 0.035, -0.02, -0.01, -0.03], r: [0.02, 0.018, 0.015, 0.012] }, muzzle: 0x3d3a40, earCol: 0x3d3a40, jaw: true, walk: GAITS.trot, run: GAITS.gallop,
  }),
];

const CAT_TAIL: Tail = { style: 'swish', run: [0.015, 0.08, 0.04, 0.07, 0.065, 0.035], r: [0.02, 0.019, 0.018, 0.016] };
/** Cats: a sleek one, one with white socks and a white tail tip, and a fat fluffy one. */
const CATS: ((k: Kit) => Anatomy)[] = [
  (k) => quadruped(k, { ys: 0.2, yh: 0.205, zl: 0.13, cr: 0.068, rr: 0.066, waist: 0.9, lr: 0.019, paw: 0.026, neck: [0.07, 0.75, 0.04], head: 0.07, skull: [1.08, 0.92, 0.95], snout: [0.025, 0.03, 0.3], ear: 'prick', earSize: 0.055, eye: 0.3, gap: 0.46, lid: 0.35, tail: CAT_TAIL, whiskers: true, walk: GAITS.walk, run: GAITS.gallop }),
  (k) => quadruped(k, { ys: 0.2, yh: 0.205, zl: 0.13, cr: 0.07, rr: 0.068, waist: 0.92, lr: 0.02, paw: 0.027, neck: [0.07, 0.75, 0.042], head: 0.072, skull: [1.08, 0.92, 0.95], snout: [0.025, 0.03, 0.3], ear: 'prick', earSize: 0.055, eye: 0.3, gap: 0.46, lid: 0.35, tail: { ...CAT_TAIL, tip: BONE }, bib: BONE, sock: BONE, muzzle: BONE, whiskers: true, walk: GAITS.walk, run: GAITS.gallop }),
  (k) => quadruped(k, {
    ys: 0.19, yh: 0.19, zl: 0.13, cr: 0.095, rr: 0.1, wide: 1, waist: 1.08, lr: 0.026, paw: 0.032, thigh: 1.3, neck: [0.05, 0.8, 0.06], head: 0.085, skull: [1.15, 0.92, 0.95], snout: [0.022, 0.034, 0.3],
    ear: 'prick', earSize: 0.05, eye: 0.27, gap: 0.46, lid: 0.55, tail: { style: 'swish', run: [0.04, 0.09, 0.07, 0.07, 0.09, 0.02], r: [0.035, 0.045, 0.045, 0.03] }, bib: BONE, whiskers: true, walk: GAITS.walk, run: GAITS.gallop,
    extra: (kk, at) => { for (const s of [-1, 1]) kk.on(at.head).add(sph(at.hr * 0.5, 10, 8), W, [s * at.hr * 0.8, at.hc[1] - at.hr * 0.3, at.hc[2] + at.hr * 0.2], { s: [1, 0.8, 0.7], tint: true }); },
  }),
];

/** Squirrels (the tail is most of it) and rabbits (the ears are): both sit on folded haunches and get about in hops. */
const SQUIRRELS: ((k: Kit) => Anatomy)[] = [0, 1].map((v) => (k: Kit) => quadruped(k, {
  ys: 0.075, yh: 0.062, zl: 0.065, cr: 0.042, rr: 0.05, wide: 0.95, lr: 0.011, paw: 0.015, hind: 0.055, thigh: 2.1, neck: [0.03, 0.7, 0.028], head: 0.042, skull: [1, 0.95, 1.05], snout: [0.022, 0.02, 0.2],
  ear: 'round', earSize: v ? 0.03 : 0.024, eye: 0.3, gap: 0.55, lid: 0.15, tail: { style: 'bush', run: [0.07, 0.035, 0.075, -0.01, 0.05, -0.045], r: [0.022, 0.045, 0.05, 0.03], tip: v ? BONE : undefined }, bib: BONE, whiskers: true, upright: true, walk: GAITS.hop, run: GAITS.hop,
}));
const RABBITS: ((k: Kit) => Anatomy)[] = [0, 1].map((v) => (k: Kit) => quadruped(k, {
  ys: 0.1, yh: 0.08, zl: 0.085, cr: 0.062, rr: 0.078, wide: 0.98, waist: 1.05, lr: 0.015, paw: 0.021, hind: 0.075, thigh: 2.2, neck: [0.035, 0.6, 0.04], head: 0.06, skull: [0.98, 0.98, 1.05], snout: [0.022, 0.03, 0.22],
  ear: 'long', earSize: v ? 0.075 : 0.085, eye: 0.26, gap: 0.6, lid: 0.2, tail: { style: 'bob', run: [0.01, 0.012, 0.008, 0.01, 0.004, 0.006], r: [0.024, 0.03, 0.03, 0.022], col: BONE }, bib: v ? BONE : undefined, sock: v ? BONE : undefined, whiskers: true, upright: true, walk: GAITS.hop, run: GAITS.hop,
}));

/** Pigeons: plain, and one with a white head who thinks a lot of itself. */
const PIGEONS: ((k: Kit) => Anatomy)[] = [0, 1].map((v) => (k: Kit) => fowl(k, {
  by: 0.125, br: 0.07, s: [0.88, 0.9, 1.4], legX: 0.028, lr: 0.006, toe: 0.034, legCol: 0xd9707a, neck: [0.055, 0.25, 0.026], head: 0.036, headCol: v ? BONE : undefined,
  beak: [0.03, 0.011, 0.8, 0x3a3d4d], wing: [0.2, 0.1, 0xc4c4c4], tailLen: 0.11, eye: 0.2, band: v ? 0x8f7fb5 : 0x4f9c7a, walk: GAITS.strut, run: GAITS.strut, pump: 1,
}));
/** Ducks: a drake with a green head, a white farmyard duck, a brown hen. */
const DUCKS: ((k: Kit) => Anatomy)[] = [0, 1, 2].map((v) => (k: Kit) => fowl(k, {
  by: 0.17, br: 0.105, s: [0.9, 0.82, 1.42], legX: 0.045, lr: 0.008, toe: 0.06, legCol: 0xf08b4c, web: true, neck: [0.11, 0.2, 0.034], head: 0.05, headCol: v === 0 ? 0x2f7d4f : undefined,
  beak: [0.065, 0.024, 0.4, v === 2 ? 0xc98a3a : MUSTARD], wing: [0.26, 0.14, v === 2 ? 0xb0b0b0 : 0xd0d0d0], tailLen: 0.1, eye: 0.17, band: v === 0 ? BONE : undefined, breast: v === 0 ? 0x7a4a36 : undefined,
  walk: GAITS.strut, run: GAITS.strut, waddle: 0.16, float: 1,
}));

/** The snorf: somebody's pet from somewhere else. Six stubby... no, four; but three eyes on stalks, a trunk and a knob on its tail. */
const SNORFS: ((k: Kit) => Anatomy)[] = [0, 1].map((v) => (k: Kit) => quadruped(k, {
  ys: 0.27, yh: 0.25, zl: 0.15, cr: 0.14, rr: 0.125, wide: 1, waist: 1.05, lr: 0.036, paw: 0.05, thigh: 1.25, neck: [0.07, 0.9, 0.08], head: 0.115, skull: [1.1, 0.9, 1], snout: [0.07, 0.045, 0.3],
  ear: v ? 'long' : 'round', earSize: v ? 0.07 : 0.06, earCol: 0xf1cf5e, eye: 0, tail: { style: 'wag', run: [0.05, 0.06, 0.07, 0.03, 0.06, -0.01], r: [0.03, 0.022, 0.016, 0.045], tip: 0xf1cf5e }, bib: BONE, sock: 0x4a4466, walk: GAITS.trot, run: GAITS.gallop,
  extra: (kk, at) => {
    const { hc, hr } = at;
    // The trunk hangs off the snout and swings; the eyes ride stalks.
    kk.on(kk.joint('dangle', [0, hc[1] - hr * 0.3, hc[2] + hr * 1.1], at.head));
    kk.add(horn([0, hc[1] - hr * 0.3, hc[2] + hr * 1.0, 0.036, 0, hc[1] - hr * 0.75, hc[2] + hr * 1.3, 0.03, 0, hc[1] - hr * 1.25, hc[2] + hr * 1.32, 0.024, 0, hc[1] - hr * 1.5, hc[2] + hr * 1.5, 0.028], 8), 0xd8d8d8, O, { tint: true });
    [-1, 0, 1].forEach((s) => {
      const top: V3 = [s * hr * 0.62, hc[1] + hr * (s ? 1.25 : 1.6), hc[2] + hr * 0.25];
      kk.on(kk.joint('stalk', [s * hr * 0.4, hc[1] + hr * 0.7, hc[2] + hr * 0.1], at.head));
      kk.tube([s * hr * 0.4, hc[1] + hr * 0.6, hc[2] + hr * 0.1, top[0], top[1] - hr * 0.1, top[2]], 0.014, 0xd8d8d8, { tint: true });
      eyeball(kk, top, hr * 0.3, 0xd0d0d0, 0.35, 0, 0.45);
    });
    kk.on(at.body);
    for (let i = 0; i < 4; i++) kk.add(sph(0.035 - i * 0.004, 10, 6), 0xf1cf5e, [0, 0.41 - i * 0.012, 0.1 - i * 0.085], { s: [1, 0.7, 1.2] }); // a row of knobs down the back
  },
}));

/** The wobbit: a ball of fluff with one eye, two big feet, two useless little flippers and a bobble on a wire. */
const WOBBITS: ((k: Kit) => Anatomy)[] = [0, 1].map((v) => (k: Kit) => fowl(k, {
  by: 0.22, br: 0.13, s: [1, 1, 1], legX: 0.06, lr: 0.013, toe: 0.075, legCol: 0xf1cf5e, neck: [0.02, 0, 0.09], head: 0.1,
  beak: [0.04, 0.03, v ? 0.45 : 0.8, 0xf1cf5e], wing: [0.1, 0.07, 0xc8c8c8], tailLen: 0.06, eye: 0.5, cyclops: true, breast: BONE, walk: GAITS.bounce, run: GAITS.bounce,
  extra: (kk, at) => {
    const top = at.hc[1] + 0.1;
    kk.on(kk.joint('dangle', [0, top, at.hc[2] - 0.02], at.head));
    kk.tube([0, top - 0.02, at.hc[2] - 0.02, 0.01, top + 0.09, at.hc[2] - 0.04, 0, top + 0.15, at.hc[2] + 0.02], 0.006, C.black);
    kk.add(sph(0.026, 10, 8), v ? C.portal : C.pink, [0, top + 0.16, at.hc[2] + 0.03], { glow: true });
  },
}));

const ANIMALS: Record<AnimalKind, ((k: Kit) => Anatomy)[]> = { dog: DOGS, cat: CATS, squirrel: SQUIRRELS, rabbit: RABBITS, pigeon: PIGEONS, duck: DUCKS, snorf: SNORFS, wobbit: WOBBITS };
const plans = new Map<string, Anatomy>();

export interface AnimalRig { root: THREE.Group; inner: THREE.Group; tint: THREE.MeshToonMaterial[]; kind: AnimalKind; variant: number }

/** Eased state of one animal, found again by the rig's root. */
interface Beast {
  kind: AnimalKind; plan: Anatomy; j: Record<string, THREE.Object3D[]>;
  legs: { up: THREE.Object3D; low: THREE.Object3D; paw: THREE.Object3D }[];
  seed: number; last: number;
  /** How much of each behaviour is in the pose right now, 0..1. */
  w: { move: number; run: number; sit: number; lie: number; sniff: number; scratch: number; fly: number; swim: number; peck: number };
}
const beasts = new WeakMap<THREE.Object3D, Beast>();

/**
 * A pet or a wild thing. `coat` tints the fur or feathers (ANIMAL_SPEC[kind].coats has ones that suit); `variant` picks
 * the breed (modulo ANIMAL_SPEC[kind].variants). `far` builds a coarser model, about three quarters of the triangles, for
 * crowds of them or ones that are never seen close. One draw call either way; geometry is shared between rigs.
 */
export function buildAnimal(kind: AnimalKind, coat?: number, variant = 0, far = false): AnimalRig {
  const cast = ANIMALS[kind] ?? DOGS, which = (Math.abs(Math.floor(variant)) || 0) % cast.length, key = `animal:${kind}:${which}:${far ? 'far' : 'near'}`;
  const m = model(key, far ? 0.26 : 0.5, (k) => { plans.set(key, cast[which]!(k)); });
  const plan = plans.get(key)!, root = new THREE.Group(), inner = new THREE.Group(), mat = modelPaint(coat ?? ANIMAL_SPEC[kind].coats[which % ANIMAL_SPEC[kind].coats.length]!);
  root.add(inner);
  const bones = spawn(m, inner, mat), j: Record<string, THREE.Object3D[]> = {};
  m.joints.forEach((jt, i) => (j[jt.tag] ??= []).push(bones[i]!));
  beasts.set(root, {
    kind, plan, j, legs: plan.legs.map((l) => ({ up: bones[l.up]!, low: bones[l.low]!, paw: bones[l.paw]! })), seed: (born++ * 2.399) % 50, last: -1,
    w: { move: 0, run: 0, sit: 0, lie: 0, sniff: 0, scratch: 0, fly: 0, swim: 0, peck: 0 },
  });
  const rig: AnimalRig = { root, inner, tint: [mat], kind, variant: which };
  animateAnimal(rig, 'stand', 0, 0);
  return rig;
}

const step: FootStep = { z: 0, y: 0, down: true }, bendA: LimbAngles = { hip: 0, knee: 0 }, bendB: LimbAngles = { hip: 0, knee: 0 };
const qFlap = new THREE.Quaternion(), qFold = new THREE.Quaternion(), qRoll = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);

/**
 * Stands one leg on its footstep. The hip is at (hipY, hipZ) and the ankle should be at (footY, footZ), all in the
 * animal's own frame; `th` is the pitch of the body the leg hangs from. `flip` (0..1) blends toward the other way of
 * bending, for a hind leg folding under a sitting dog. `toe` tips the paw.
 */
function plant(B: Beast['legs'][number], L: LegPlan, hipY: number, hipZ: number, footY: number, footZ: number, th: number, flip: number, toe: number, splay: number): void {
  const vy = footY - hipY, vz = footZ - hipZ, c = Math.cos(th), s = Math.sin(th);
  // Into the body's frame, where the bones turn.
  const down = -(vy * c + vz * s), ahead = -vy * s + vz * c;
  limbAngles(L.a, L.b, down, ahead, L.bend, bendA);
  let hip = bendA.hip, knee = bendA.knee;
  if (flip > 0.001) {
    limbAngles(L.a, L.b, down, ahead, -L.bend, bendB); hip = lerp(hip, bendB.hip, flip); knee = lerp(knee, bendB.knee, flip);
    // Half way between the two bends the leg is straighter than either and would poke through the floor: swing it
    // from the hip until the ankle is back at the height it was aiming for.
    for (let n = 0; n < 4 && flip < 0.999; n++) {
      const at = th + hip, y = hipY - L.a * Math.cos(at) - L.b * Math.cos(at + knee), slope = L.a * Math.sin(at) + L.b * Math.sin(at + knee);
      if (y >= footY - 0.002 || Math.abs(slope) < 0.02) break;
      hip += Math.max(-0.4, Math.min(0.4, (footY - y) / slope));
    }
  }
  B.up.rotation.set(hip, 0, splay);
  B.low.rotation.set(knee, 0, 0);
  B.paw.rotation.set(toe - th - hip - knee, 0, -splay);
}

/** Four legs. */
function beast(b: Beast, phase: number, t: number): void {
  const p = b.plan, w = b.w, j = b.j, mv = w.move, g = w.run > 0.5 ? p.run : p.walk, cyc = fract(phase / TAU), still = 1 - mv;
  const reach = p.legs[0]!.a + p.legs[0]!.b, span = Math.hypot(p.sy - p.hy, 2 * p.zl), phi0 = Math.atan2(p.sy - p.hy, 2 * p.zl);
  const sit = w.sit, lie = w.lie, breath = Math.sin(t * 2.3);
  // Shoulders and hips each find their height; the trunk is slung between them.
  const leap = g.hop ? leapArc(cyc, g.duty) * g.hop * reach : 0, bob = g.bob * reach * Math.cos(TAU * g.beats * cyc), rock = g.pitch * Math.sin(TAU * (cyc - 0.05)) * p.zl;
  let sy = p.sy + (leap + bob + rock) * mv + breath * 0.002 * still, hy = p.hy + (leap + bob - rock) * mv;
  sy = lerp(sy, p.sitS + breath * 0.002, sit); hy = lerp(hy, p.sitH, sit);
  sy = lerp(sy, p.lieS + breath * 0.003, lie); hy = lerp(hy, p.lieH, lie);
  sy -= p.sy * 0.1 * w.sniff;
  const elev = Math.asin(Math.min(0.97, Math.max(-0.97, (sy - hy) / span))), th = phi0 - elev, half = (span * Math.cos(elev)) / 2;
  const mid = (p.zl - half) * 0.55, sz = mid + half, hz = mid - half, c = Math.cos(th), s = Math.sin(th);
  const ly = p.sy - p.py, lz = p.zl - p.pz, py = sy - (ly * c - lz * s), pz = sz - (ly * s + lz * c);
  const sway = Math.sin(TAU * cyc) * mv * (1 - w.run);
  const body = j.body?.[0];
  if (body) { body.position.set(0, py, pz); body.rotation.set(th, sway * 0.05, sway * 0.035 + Math.sin(t * 31) * 0.02 * w.scratch); }

  const stance = Math.min(g.duty * ANIMAL_SPEC[b.kind].stride[w.run > 0.5 ? 1 : 0], reach * 1.0);
  p.legs.forEach((L, i) => {
    const hipY = L.front ? sy : hy, hipZ = L.front ? sz : hz;
    footCycle(cyc + g.off[i]!, g.duty, step);
    let fy = L.ankle + step.y * g.lift * reach * mv, fz = hipZ + step.z * stance * mv, flip = 0, toe = step.y * (L.front ? 0.9 : 0.5) * mv, splay = 0;
    const len = L.a + L.b;
    if (L.front) {
      fz = lerp(fz, hipZ + len * 0.85, lie);
      if (p.upright) {
        // Up on its haunches: front paws at the mouth, busy with something.
        const nib = Math.sin(t * 17 + i) * 0.006 * sit;
        fy = lerp(fy, hipY - len * 0.1 + nib, sit); fz = lerp(fz, hipZ + len * 0.62, sit); flip = sit; splay = -Math.sign(L.x) * 0.35 * sit;
      }
    } else {
      // Haunches fold under: the foot comes forward and the knee goes up beside the belly.
      fz = lerp(lerp(fz, hipZ + len * (p.upright ? 0.3 : 0.52), sit), hipZ + len * (p.upright ? 0.3 : 0.9), lie);
      splay = Math.sign(L.x) * 0.3 * lie;
      if (L.bend < 0) flip = Math.max(sit, lie);
      if (i === 3 && w.scratch > 0.001) {
        const k = w.scratch;
        fy = lerp(fy, sy * 0.98 + Math.sin(t * 26) * len * 0.09, k); fz = lerp(fz, sz - p.zl * 0.1 + Math.cos(t * 26) * len * 0.05, k); splay = -0.75 * k; toe += 0.6 * k;
      }
    }
    plant(b.legs[i]!, L, hipY, hipZ, fy, fz, th, flip, toe, splay);
  });

  // Head: level whatever the trunk does, nodding with the stride, looking about when there is nothing else on.
  const idle = still * (1 - w.sniff) * (1 - w.scratch), look = (Math.sin(t * 0.53) * 0.5 + Math.sin(t * 0.21 + 1.3) * 0.35) * idle;
  const nod = Math.sin(TAU * cyc * g.beats + 0.6) * 0.06 * mv, snuff = Math.sin(t * 6.3) * w.sniff;
  const neck = j.neck?.[0], head = j.head?.[0];
  if (neck) neck.rotation.set(-th * 0.9 + nod + w.sniff * (p.upright ? 0.35 : 1.0) + lie * 0.5 - w.run * 0.12 + w.scratch * 0.45, look * 0.45 + snuff * 0.12 - w.scratch * 0.35, 0);
  if (head) head.rotation.set(w.sniff * 0.3 + lie * 0.1 + Math.sin(t * 0.37 + 2) * 0.06 * idle, look * 0.55 + snuff * 0.1 - w.scratch * 0.3, -w.scratch * 0.5 + Math.sin(t * 0.29) * 0.12 * idle * sit);
  // A dog pants when it has been running and now and then when it has not; the tongue comes with the jaw.
  const pant = Math.max(w.run * mv, Math.max(0, Math.sin(t * 0.23 + 1) - 0.3) * still);
  const jaw = j.jaw?.[0];
  if (jaw) jaw.rotation.x = pant * (0.32 + Math.sin(t * 11) * 0.08) + 0.03;
  j.ear?.forEach((e, i) => {
    const side = i ? 1 : -1, twitch = Math.max(0, Math.sin(t * 0.9 + i * 2.6 + b.seed) - 0.93) * 9;
    if (p.ear === 'flop') e.rotation.set(Math.sin(TAU * cyc * g.beats) * 0.25 * mv - w.run * 0.7 * mv - w.sniff * 0.6, 0, side * (Math.abs(Math.sin(TAU * cyc * g.beats + 1)) * 0.3 * mv + w.scratch * Math.sin(t * 26) * 0.3));
    else if (p.ear === 'long') e.rotation.set(-w.run * 1.0 * mv - twitch * 0.2 + Math.sin(TAU * cyc) * 0.12 * mv, 0, side * (twitch * 0.15 - lie * 0.4));
    else e.rotation.set(-w.run * 0.35 * mv, 0, side * twitch * 0.35);
  });
  j.tail?.forEach((tb, i) => {
    let x = 0, y = 0;
    if (p.tail === 'wag') { const glad = 0.35 + still * 0.65 * (1 - lie * 0.7); x = (i === 0 ? 0.45 - th * 0.6 - sit * 0.75 - lie * 0.5 - w.run * 0.3 : 0.12); y = Math.sin(t * (10 + still * 4) - i * 0.9) * (i === 0 ? 0.5 : 0.3) * glad; }
    else if (p.tail === 'swish') { x = i === 0 ? mv * 0.45 * (1 - w.run) - th * 0.7 - sit * 0.55 - lie * 0.15 + w.run * 0.15 : mv * (1 - w.run) * 0.25 + still * 0.08; y = Math.sin(t * 1.4 - i * 0.8 + b.seed) * (0.12 + still * 0.28) * (i ? 1 : 0.5) + (sit + lie) * (i === 0 ? 0.5 : 0.35); }
    else if (p.tail === 'bush') { x = (i === 0 ? -th * 0.85 - mv * 0.9 : -mv * 0.25) + Math.sin(t * 7 + i) * 0.05 * still; y = Math.sin(t * 2.1 - i) * 0.08; }
    else if (p.tail === 'curl') { x = 0; y = Math.sin(t * 12 - i) * 0.25 * (0.3 + still * 0.7); }
    else { x = i === 0 ? th * 0.5 : 0; y = Math.sin(t * 9) * 0.06 * still; }
    tb.rotation.set(x, y, 0);
  });
  j.dangle?.forEach((d, i) => d.rotation.set(Math.sin(t * 2.2 + i) * 0.18 + nod * 2 - w.sniff * 0.5 + Math.sin(TAU * cyc * 2) * 0.2 * mv, 0, Math.sin(t * 1.5 + i * 2) * 0.2));
  j.stalk?.forEach((d, i) => d.rotation.set(Math.sin(t * 0.9 + i * 2.1) * 0.14 - w.run * 0.4 * mv, 0, Math.sin(t * 0.7 + i * 1.3) * 0.14));
}

/** Two legs and wings. */
function bird(b: Beast, phase: number, t: number): void {
  const p = b.plan, w = b.w, j = b.j, mv = w.move * (1 - w.fly) * (1 - w.swim), g = w.run > 0.5 ? p.run : p.walk, cyc = fract(phase / TAU), still = 1 - mv;
  const L0 = p.legs[0]!, reach = L0.a + L0.b, aloft = Math.max(w.fly, w.swim);
  // Pecking: head down three times, then a look round.
  const pc = (t * 1.0) % 3.1, peck = pc < 1.5 ? Math.max(0, Math.sin(pc * Math.PI * 2)) * w.peck : 0;
  const leap = g.hop ? leapArc(cyc, g.duty) * g.hop * reach * mv : 0, bob = g.bob * reach * Math.cos(TAU * g.beats * cyc) * mv;
  const squat = w.sit * reach * 0.55 * (1 - aloft), drop = w.swim * (L0.y - L0.ankle + p.float * (p.py - L0.y) * 0.5);
  const th = peck * 0.75 + w.fly * 0.2 - g.pitch * Math.sin(TAU * (cyc - 0.05)) * mv + w.sniff * 0.4;
  const y = p.py + leap + bob - squat - drop + Math.sin(t * 2.1) * 0.006 * w.swim + Math.sin(t * 26) * 0.012 * w.fly, roll = Math.sin(TAU * cyc) * p.waddle * mv + Math.sin(t * 1.3) * 0.04 * w.swim;
  const c = Math.cos(th), s = Math.sin(th);
  const body = j.body?.[0];
  if (body) { body.position.set(0, y, 0); body.rotation.set(th, -Math.sin(TAU * cyc) * p.waddle * 0.6 * mv, roll); }
  const stance = Math.min(g.duty * ANIMAL_SPEC[b.kind].stride[w.run > 0.5 ? 1 : 0], reach * 1.3);
  p.legs.forEach((L, i) => {
    const ly = L.y - p.py, lz = L.z - p.pz, hipY = y + ly * c - lz * s, hipZ = ly * s + lz * c;
    footCycle(cyc + g.off[i]!, g.duty, step);
    let fy = L.ankle + step.y * g.lift * reach * mv, fz = L.z + step.z * stance * mv, toe = step.y * 0.7 * mv;
    // In the air or on the water the feet trail behind, tucked up; on the water they paddle.
    const paddle = Math.sin(t * 5 + i * Math.PI) * w.swim * reach * 0.25;
    fy = lerp(fy, hipY - reach * 0.45, aloft); fz = lerp(fz, hipZ - reach * 0.55 + paddle, aloft); toe = lerp(toe, 1.1, aloft);
    plant(b.legs[i]!, L, hipY, hipZ, fy, fz, th, 0, toe, 0);
  });
  // A pigeon's head stays put while the body walks past it, then snaps forward: twice a stride.
  const pump = (0.5 - fract(cyc * 2)) * 0.5 * p.pump * mv, look = (Math.sin(t * 0.7) * 0.5 + Math.sin(t * 0.31 + 1) * 0.4) * still * (1 - w.peck * 0.6);
  const neck = j.neck?.[0], head = j.head?.[0];
  if (neck) neck.rotation.set(-th * 0.5 + peck * 1.0 - pump + w.fly * 0.5 + w.sit * 0.25 + w.sniff * 0.5, look * 0.5, 0);
  if (head) head.rotation.set(peck * 0.5 - w.fly * 0.3 + Math.sin(t * 6) * 0.05 * w.sniff, look * 0.7, Math.sin(t * 0.43 + b.seed) * 0.2 * still * (1 - peck));
  // Wings: folded flat against the flank, or out and beating. A leap gets a little flap for balance.
  const beat = Math.sin(t * 26 + b.seed), open = Math.max(w.fly, g.hop ? leapArc(cyc, g.duty) * mv * 0.6 : 0, w.run * mv * 0.35);
  j.wing?.forEach((wing, i) => {
    const side = i ? -1 : 1;
    qFlap.setFromAxisAngle(AZ, side * (beat * 0.95 * open + 0.1));
    qFold.setFromAxisAngle(AY, side * 1.42).multiply(qRoll.setFromAxisAngle(AX, -1.25)).premultiply(qRoll.setFromAxisAngle(AZ, side * -0.12));
    wing.quaternion.copy(qFold).slerp(qFlap, Math.min(1, open * 1.2));
    wing.scale.setScalar(lerp(0.74, 1, open));
    const tip = j.wingtip?.[i];
    if (tip) tip.rotation.set(0, side * 0.2 * (1 - open), side * Math.sin(t * 26 + b.seed - 0.9) * 0.5 * open);
  });
  j.tail?.forEach((tb) => tb.rotation.set(-peck * 0.5 + w.fly * 0.1 + Math.sin(t * 9) * 0.1 * w.swim * still, Math.sin(TAU * cyc) * 0.25 * mv * (p.waddle ? 2 : 1) + Math.max(0, Math.sin(t * 0.8 + b.seed) - 0.8) * Math.sin(t * 14) * 1.2 * still, 0));
  j.dangle?.forEach((d, i) => d.rotation.set(Math.sin(t * 2.6 + i) * 0.15 - leap * 3 + Math.sin(TAU * cyc * 2) * 0.25 * mv, 0, Math.sin(t * 1.9 + i) * 0.2));
}

/**
 * Poses an animal for this frame. `phase` is its stride phase in radians (add distance * animalPhaseRate(kind, running)
 * as it moves), `time` the running clock. Modes ease into one another. 'rest' picks idle behaviours by itself; a bird
 * in 'fly' tucks its feet and beats its wings (move the root up yourself), in 'swim' sinks to float with the root at
 * the water's surface.
 */
export function animateAnimal(rig: AnimalRig, mode: AnimalMode, phase: number, time: number): void {
  const b = beasts.get(rig.root);
  if (!b) return;
  const dt = time - b.last, fresh = b.last < 0 || dt <= 0 || dt > 0.4, k = fresh ? 1 : 1 - Math.exp(-dt * 8), t = time + b.seed, w = b.w;
  b.last = time;
  const m = mode === 'rest' ? restMode(b.kind, time, b.seed) : mode, on = (v: boolean): number => (v ? 1 : 0);
  w.move += (on(m === 'walk' || m === 'run') - w.move) * k;
  w.run += (on(m === 'run') - w.run) * (fresh ? 1 : Math.min(1, k * 2));
  w.sit += (on(m === 'sit' || m === 'scratch') - w.sit) * k * 0.7;
  w.lie += (on(m === 'lie') - w.lie) * k * 0.6;
  w.sniff += (on(m === 'sniff') - w.sniff) * k * 0.6;
  w.scratch += (on(m === 'scratch') - w.scratch) * k;
  w.fly += (on(m === 'fly') - w.fly) * k;
  w.swim += (on(m === 'swim') - w.swim) * k;
  w.peck += (on(m === 'peck') - w.peck) * k;
  if (fresh) { w.sit = on(m === 'sit' || m === 'scratch'); w.lie = on(m === 'lie'); w.sniff = on(m === 'sniff'); }
  if (b.plan.form === 'bird') bird(b, phase, t); else beast(b, phase, t);
}

let flock: { body: THREE.BufferGeometry; wing: THREE.BufferGeometry; material: THREE.MeshToonMaterial } | null = null;
/**
 * A pigeon for flocks drawn as instanced meshes (dozens of birds, two draw calls): a body standing on y = 0 with its
 * beak toward +z, head, beak, tail and feet all in one geometry, and a wing hinged at its own origin reaching out along
 * +x (mirror it for the other side). Use the material given: it multiplies each instance's colour into the feathers.
 */
export function flockBird(): { body: THREE.BufferGeometry; wing: THREE.BufferGeometry; material: THREE.MeshToonMaterial } {
  if (flock) return flock;
  const was = Q;
  Q = 0.34;
  try {
    const k = new Kit(), LEG = 0xe58a92;
    k.add(sph(0.07, 16, 10), W, [0, 0.118, 0], { s: [0.88, 0.9, 1.38], r: [-0.18, 0, 0] });
    k.add(sph(0.05, 12, 8), 0xdedede, [0, 0.105, 0.045], { s: [0.9, 0.9, 1] }); // breast
    k.add(horn([0, 0.13, 0.05, 0.036, 0, 0.17, 0.078, 0.03, 0, 0.2, 0.088, 0.026], 8), 0x9fb8a8);
    k.add(sph(0.037, 12, 8), W, [0, 0.215, 0.092]);
    k.add(cone(0.011, 0.032, 6).rotateX(H), 0x5a5d6a, [0, 0.21, 0.136]);
    for (const sd of [-1, 1]) k.add(sph(0.007, 6, 4), 0x1d1b2a, [sd * 0.027, 0.222, 0.108]);
    k.add(sph(0.04, 10, 6), 0xbcbcbc, [0, 0.118, -0.13], { s: [0.85, 0.16, 1.7], r: [0.2, 0, 0] }); // tail
    for (const sd of [-1, 1]) {
      k.add(cyl(0.011, 0.007, 0.03, 6), W, [sd * 0.027, 0.062, -0.006]);
      k.add(cyl(0.0055, 0.005, 0.05, 6), LEG, [sd * 0.027, 0.028, -0.006]);
      for (const t of [-1, 0, 1]) k.add(bar([sd * 0.027, 0.005, -0.006], [sd * 0.027 + t * 0.016, 0.004, 0.028 - Math.abs(t) * 0.005], 0.007, 0.006), LEG);
    }
    const w = new Kit();
    w.add(sph(0.05, 12, 6), 0xcfcfcf, [0.05, 0, -0.008], { s: [1.15, 0.14, 1] });
    w.add(sph(0.045, 12, 6), 0xa8a8a8, [0.118, 0, -0.022], { s: [1.25, 0.1, 0.8] });
    flock = { body: k.model().geo, wing: w.model().geo, material: modelPaint() };
  } finally { Q = was; }
  return flock;
}

// --- Traffic -------------------------------------------------------------------

/** What buildTrafficCar's `kind` counts through. */
export const TRAFFIC_KINDS = ['sedan', 'hatchback', 'pickup', 'van', 'taxi', 'police', 'bus', 'icecream'] as const;

const PANE = 0x6fa3b8, LAMP = 0xfff3c4, STOP = 0xff4a3d, AMBER = 0xffb347, WELL = 0x1d1c24, TRIM = 0x3a3d4d;

/** What the traffic bodies share. Metres, nose toward +z, wheels on the ground at y = 0. */
interface Plan {
  /** Half-width. */
  w: number;
  /** Wheel radius, and the z of each axle. */
  wr: number; axles: number[];
  /** The body's top line from nose to tail, [z, y, ...]. */
  top: number[];
  /** Glasshouse: sill and roof heights, then the z of the windscreen's foot and head and of the back window's head and foot. */
  cab: number[];
  /** z of the posts between the side windows, and of the door seams below them. */
  posts: number[]; doors: number[];
  /** Bodywork: a fixed colour for a livery, or W to take the rig's tint. */
  body: number;
  /** How far the glass leans in toward the roof. */
  lean?: number;
  /** Height of the lamps, front and rear. */
  lamps: [number, number];
  bumper?: number;
}

/** A patch lying on a flank at x, facing outward. */
const flank = (x: number, y0: number, y1: number, z0: number, z1: number): THREE.BufferGeometry =>
  x > 0 ? quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1]) : quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]);
/** A patch at z facing forward (dir 1) or back (dir -1). */
const facing = (z: number, dir: number, x0: number, x1: number, y0: number, y1: number): THREE.BufferGeometry =>
  dir > 0 ? quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]) : quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]);

/** A road wheel on its own joint, turning about x. The five-sided hub is what makes the turning show. */
function tyre(k: Kit, x: number, z: number, r: number, wide = 0.24): void {
  const out = Math.sign(x);
  k.on(k.joint('spin', [x, r, z]), true);
  k.add(cyl(r, r, wide, 30).rotateZ(H), TYRE);
  k.add(new THREE.CircleGeometry(r * 0.64, 5).rotateY(out * H), CHROME, [out * (wide / 2 + 0.006), 0, 0]);
  k.add(new THREE.CircleGeometry(r * 0.2, 6).rotateY(out * H), TRIM, [out * (wide / 2 + 0.012), 0, 0]);
  k.on();
}

/** Body, arches, wheels, bumpers, lamps and plates: everything below the glass. Returns the z of the nose and of the tail. */
function chassis(k: Kit, p: Plan): [number, number] {
  const { w, wr, top } = p, tint = p.body === W, floor = wr * 0.86, arch = wr + 0.085, zn = top[0]!, zt = top[top.length - 2]!, sill = p.cab[0]!;
  const pts = [zn - 0.04, floor, ...top, zt + 0.04, floor], axles = [...p.axles].sort((a, b) => a - b), a0 = Math.asin((floor - wr) / arch);
  for (const z of axles) for (let i = 0; i <= 5; i++) { const a = a0 + ((Math.PI - 2 * a0) * i) / 5; pts.push(z - arch * Math.cos(a), wr + arch * Math.sin(a)); }
  k.add(side(outline(pts, 0), w * 2, 0.07), p.body, O, { tint });
  for (const z of axles) {
    k.add(bx(w * 2 - 0.52, wr + arch - floor + 0.03, arch * 2 - 0.06), WELL, [0, (floor - 0.06 + wr + arch - 0.03) / 2, z]);
    for (const s of [-1, 1]) tyre(k, s * (w - 0.125), z, wr);
  }
  for (let i = 1; i < axles.length; i++) k.add(bx(w * 2 + 0.02, 0.07, axles[i]! - axles[i - 1]! - arch * 2 - 0.04), TRIM, [0, floor + 0.035, (axles[i]! + axles[i - 1]!) / 2]); // sills
  const bump = p.bumper ?? TRIM, [yf, yr] = p.lamps;
  k.add(bx(w * 2 + 0.03, 0.13, 0.16), bump, [0, floor + 0.09, zn - 0.03]).add(bx(w * 2 + 0.03, 0.13, 0.16), bump, [0, floor + 0.09, zt + 0.03]);
  k.add(bx(0.44, 0.1, 0.02), BONE, [0, floor + 0.09, zn + 0.055]).add(bx(0.44, 0.1, 0.02), MUSTARD, [0, floor + 0.09, zt - 0.055]); // plates
  k.add(bx(w * 0.8, 0.11, 0.05), WELL, [0, yf, zn - 0.02], { r: [-0.15, 0, 0] }); // grille
  for (const s of [-1, 1]) {
    k.add(bx(w * 0.36, 0.12, 0.06), LAMP, [s * w * 0.68, yf, zn - 0.035], { lamp: true });
    k.add(bx(0.1, 0.05, 0.06), AMBER, [s * (w - 0.1), yf - 0.11, zn - 0.03], { lamp: true });
    k.add(bx(w * 0.3, 0.11, 0.06), STOP, [s * w * 0.7, yr, zt + 0.03], { lamp: true });
    for (const z of p.doors) k.add(bx(0.012, sill - floor - 0.2, 0.016), TRIM, [s * (w + 0.002), (sill + floor) / 2 + 0.02, z]).add(bx(0.03, 0.03, 0.12), CHROME, [s * (w + 0.004), sill - 0.14, z + (z > 0 ? -0.16 : 0.16) + 0.3]);
  }
  k.add(cyl(0.035, 0.035, 0.16, 12).rotateX(H), TRIM, [-w * 0.55, floor - 0.02, zt + 0.02]); // exhaust
  return [zn, zt];
}

/** Roof, posts and glass over the sill. */
function glasshouse(k: Kit, p: Plan, roofCol = p.body): void {
  const [yb, yr, zA, zA1, zC1, zC] = p.cab as [number, number, number, number, number, number], tint = roofCol === W, wb = p.w - 0.075, wt = wb - (p.lean ?? 0.12), P = 0.055;
  k.add(side(outline([zA1 + 0.07, yr - 0.035, zA1 - 0.02, yr + 0.035, zC1 + 0.02, yr + 0.035, zC1 - 0.07, yr - 0.035], 0), wt * 2 + 0.07, 0.03), roofCol, O, { tint });
  for (const s of [-1, 1]) {
    k.add(bar([s * wb, yb - 0.02, zA], [s * wt, yr, zA1], P), roofCol, O, { tint });
    k.add(bar([s * wb, yb - 0.02, zC], [s * wt, yr, zC1], P), roofCol, O, { tint });
    for (const z of p.posts) k.add(bar([s * wb, yb - 0.02, z], [s * wt, yr, z], P * 0.9), TRIM);
    k.add(bx(0.13, 0.09, 0.07), roofCol, [s * (wb + 0.13), yb + 0.07, zA - 0.14], { tint }).add(bx(0.1, 0.03, 0.03), TRIM, [s * (wb + 0.05), yb + 0.04, zA - 0.14]); // mirrors
  }
  k.pane(quad([-wb, yb, zA], [wb, yb, zA], [wt, yr, zA1], [-wt, yr, zA1]), PANE, 0.55);
  k.pane(quad([wb, yb, zC], [-wb, yb, zC], [-wt, yr, zC1], [wt, yr, zC1]), PANE, 0.55);
  k.pane(quad([wb, yb, zA], [wb, yb, zC], [wt, yr, zC1], [wt, yr, zA1]), PANE, 0.55);
  k.pane(quad([-wb, yb, zC], [-wb, yb, zA], [-wt, yr, zA1], [-wt, yr, zC1]), PANE, 0.55);
}

/** Someone at the wheel, and the seats seen through the glass. */
function crew(k: Kit, yb: number, z: number, skin: number, shirt: number, x = 0.36): void {
  for (const s of [-1, 1]) k.add(bx(0.42, 0.56, 0.12), CHARCOAL, [s * 0.36, yb + 0.06, z - 0.2], { r: [-0.12, 0, 0] });
  k.add(sph(0.125, 14, 10), skin, [x, yb + 0.33, z - 0.02]).add(sph(0.21, 14, 8), shirt, [x, yb + 0.03, z - 0.04], { s: [1, 0.8, 0.6] });
  k.add(cyl(0.15, 0.15, 0.025, 18).rotateX(1.1), WELL, [x, yb + 0.05, z + 0.3]);
}

const SALOON: Plan = { w: 0.9, wr: 0.33, axles: [1.38, -1.32], top: [2.2, 0.52, 2.13, 0.74, 1.02, 0.86, 0.92, 0.92, -1.28, 0.92, -1.4, 0.88, -2.13, 0.84, -2.2, 0.6], cab: [0.92, 1.42, 0.95, 0.38, -0.78, -1.3], posts: [-0.2], doors: [0.86, -0.2], body: W, lamps: [0.63, 0.72] };

function sedan(k: Kit, p: Plan = SALOON, skin = 0, shirt: number = C.teal): void {
  chassis(k, p);
  glasshouse(k, p);
  crew(k, p.cab[0]!, 0.18, SKINS[skin]!, shirt);
  k.add(bar([-0.5, 1.44, -0.7], [-0.52, 1.75, -0.86], 0.014), WELL); // aerial
  for (const s of [-1, 1]) k.add(flank(s * (p.w + 0.012), 0.56, 0.6, -2.0, 2.0), 0xb4b4b4, O, { tint: p.body === W }); // crease along the flank
}

function hatchback(k: Kit): void {
  const p: Plan = { w: 0.86, wr: 0.31, axles: [1.2, -1.15], top: [1.95, 0.5, 1.89, 0.74, 0.96, 0.87, 0.86, 0.93, -1.78, 0.93, -1.93, 0.86, -1.97, 0.55], cab: [0.93, 1.5, 0.89, 0.36, -1.3, -1.8], posts: [-0.28], doors: [0.8, -0.28], body: W, lamps: [0.62, 0.78] };
  chassis(k, p);
  glasshouse(k, p);
  crew(k, 0.93, 0.12, SKINS[2]!, C.pink);
  k.add(bx(1.3, 0.04, 0.2), W, [0, 1.54, -1.3], { r: [0.12, 0, 0], tint: true }); // roof lip
  k.add(bar([0.25, 0.95, -1.82], [-0.2, 1.2, -1.6], 0.016), WELL); // back wiper
  for (const s of [-1, 1]) k.add(bar([s * 0.5, 1.54, -0.9], [s * 0.5, 1.54, 0.2], 0.035), TRIM); // roof rails
  // Somebody's luggage on the rails.
  k.add(bx(0.7, 0.2, 0.5), 0x8c5a3c, [0, 1.67, -0.35]).add(bx(0.72, 0.03, 0.06), BONE, [0, 1.68, -0.25]).add(bx(0.5, 0.14, 0.36), C.teal, [0.05, 1.84, -0.4], { r: [0, 0.2, 0] });
}

function pickup(k: Kit): void {
  const p: Plan = { w: 0.95, wr: 0.38, axles: [1.5, -1.5], top: [2.42, 0.62, 2.37, 0.92, 0.98, 1.0, 0.86, 1.04, -0.68, 1.04, -0.7, 0.72, -2.42, 0.72, -2.45, 0.68], cab: [1.04, 1.62, 0.9, 0.46, -0.55, -0.68], posts: [], doors: [0.84, -0.6], body: W, lamps: [0.8, 0.86], bumper: CHROME };
  chassis(k, p);
  glasshouse(k, p);
  crew(k, 1.04, 0.14, SKINS[1]!, C.red);
  // The bed: walls, tailgate, and whatever is being moved today.
  for (const s of [-1, 1]) k.add(bx(0.1, 0.36, 1.76), W, [s * 0.9, 0.87, -1.57], { tint: true }).add(bx(0.12, 0.04, 1.78), TRIM, [s * 0.9, 1.06, -1.57]);
  k.add(bx(1.9, 0.36, 0.08), 0xd0d0d0, [0, 0.87, -2.41], { tint: true }).add(bx(0.3, 0.04, 0.02), CHROME, [0, 0.95, -2.46]);
  k.add(bx(0.6, 0.5, 0.6), 0xb28a52, [-0.35, 0.97, -1.2], { r: [0, 0.15, 0] }).add(bx(0.62, 0.05, 0.62), 0x8a6a3c, [-0.35, 1.1, -1.2], { r: [0, 0.15, 0] });
  k.add(cyl(0.24, 0.24, 0.62, 20), 0x4f6a94, [0.4, 1.03, -1.1]).add(cyl(0.245, 0.245, 0.05, 20), 0x39506b, [0.4, 1.2, -1.1]);
  k.add(bx(0.9, 0.26, 0.5), 0x7a8a5c, [0.1, 0.85, -1.95], { r: [0, -0.1, 0] });
  // Roll hoop with spot lamps.
  for (const s of [-1, 1]) k.add(bar([s * 0.82, 1.04, -0.82], [s * 0.72, 1.76, -0.78], 0.06), TRIM).add(cyl(0.09, 0.09, 0.08, 14).rotateX(H), TRIM, [s * 0.4, 1.86, -0.76]).add(new THREE.CircleGeometry(0.075, 8), LAMP, [s * 0.4, 1.86, -0.715], { lamp: true });
  k.add(bar([-0.72, 1.76, -0.78], [0.72, 1.76, -0.78], 0.06), TRIM);
  k.add(bx(1.5, 0.1, 0.1), CHROME, [0, 0.74, 2.5]); // bull bar
  for (const s of [-1, 1]) k.add(bar([s * 0.5, 0.5, 2.46], [s * 0.5, 0.98, 2.46], 0.06), CHROME);
}

/** A tall box on wheels: a short nose, a cab, and a load space behind it. Returns the plan so liveries can build on it. */
function vanBody(k: Kit, body: number, skin: number, shirt: number): Plan {
  const p: Plan = { w: 0.98, wr: 0.36, axles: [1.55, -1.45], top: [2.38, 0.56, 2.35, 0.86, 1.97, 1.04, -2.36, 1.04, -2.4, 0.6], cab: [1.04, 1.95, 1.94, 1.46, 0.7, 0.7], posts: [], doors: [1.9, 0.68], body, lean: 0.07, lamps: [0.7, 0.8] };
  const tint = body === W;
  chassis(k, p);
  glasshouse(k, p);
  crew(k, 1.04, 1.05, SKINS[skin]!, shirt, 0.4);
  k.add(side(outline([0.74, 1.0, 0.74, 2.06, 0.6, 2.12, -2.26, 2.12, -2.36, 2.02, -2.38, 1.0], 0), 1.9, 0.07), body, O, { tint });
  // Back doors with their windows, hinges and a handle.
  for (const s of [-1, 1]) k.pane(facing(-2.39, -1, s * 0.46 - 0.32, s * 0.46 + 0.32, 1.45, 1.92), PANE, 0.55);
  k.add(bx(0.014, 1.5, 0.016), TRIM, [0, 1.3, -2.385]).add(bx(0.05, 0.16, 0.03), CHROME, [0.08, 1.25, -2.4]);
  return p;
}

function van(k: Kit): void {
  vanBody(k, W, 3, C.yellow);
  // Sliding door rail, a ladder on the roof, a stripe.
  for (const s of [-1, 1]) k.add(flank(s * 0.992, 1.2, 1.32, -2.3, 0.7), BONE).add(flank(s * 0.994, 1.32, 1.36, -2.3, 0.7), TRIM);
  k.add(bx(0.02, 0.03, 1.5), TRIM, [-0.975, 1.62, -0.6]).add(bx(0.014, 0.95, 0.016), TRIM, [-0.975, 1.56, -0.9]);
  for (const x of [-0.6, 0.6]) k.add(bar([x, 2.2, -2.1], [x, 2.2, 0.3], 0.045), CHROME);
  for (const z of [-1.9, 0.1]) k.add(bar([-0.7, 2.17, z], [0.7, 2.17, z], 0.04), TRIM);
  for (const x of [-0.22, 0.22]) k.add(bar([x, 2.26, -2.0], [x, 2.26, 0.2], 0.04), MUSTARD);
  for (let i = 0; i < 6; i++) k.add(bar([-0.22, 2.26, -1.9 + i * 0.4], [0.22, 2.26, -1.9 + i * 0.4], 0.03), MUSTARD);
}

function taxi(k: Kit): void {
  const body = 0xf0c132, p: Plan = { ...SALOON, body };
  sedan(k, p, 3, C.white);
  // Chequers down both flanks, and a lit sign on the roof.
  for (const s of [-1, 1]) for (let i = 0; i < 14; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) k.add(flank(s * 0.912, 0.74 + j * 0.065, 0.805 + j * 0.065, -1.0 + i * 0.13, -0.87 + i * 0.13), C.black);
  k.add(bx(0.5, 0.05, 0.22), C.black, [0, 1.48, -0.1]).add(side(outline([-0.2, 1.5, -0.14, 1.66, 0.0, 1.66, 0.06, 1.5], 0), 0.46, 0.02), LAMP, O, { lamp: true });
  k.add(bx(0.47, 0.05, 0.3), C.black, [0, 1.575, -0.07], { lamp: true });
}

function police(k: Kit): void {
  const p: Plan = { ...SALOON, body: 0xf2f1ea };
  sedan(k, p, 1, NAVY);
  // Dark doors and bonnet band, a tinted stripe, a shield on each door.
  for (const s of [-1, 1]) {
    k.add(flank(s * 0.912, 0.42, 0.86, -0.2, 0.86), NAVY).add(flank(s * 0.914, 0.6, 0.68, -2.05, 2.05), W, O, { tint: true });
    k.add(new THREE.CircleGeometry(0.11, 6).rotateY(s * H), MUSTARD, [s * 0.916, 0.76, 0.34]);
  }
  k.add(bx(1.2, 0.02, 0.5), NAVY, [0, 0.815, 1.6], { r: [0.106, 0, 0] });
  // Light bar, push bar, aerials.
  k.add(bx(1.1, 0.05, 0.24), TRIM, [0, 1.48, -0.15]).add(bx(0.2, 0.1, 0.2), C.white, [0, 1.55, -0.15]);
  k.add(bx(0.42, 0.12, 0.22), STOP, [-0.32, 1.56, -0.15], { lamp: true }).add(bx(0.42, 0.12, 0.22), 0x4a7dff, [0.32, 1.56, -0.15], { lamp: true });
  for (const s of [-1, 1]) k.add(bar([s * 0.42, 0.34, 2.3], [s * 0.42, 0.84, 2.27], 0.06), TRIM);
  for (const y of [0.5, 0.72]) k.add(bar([-0.5, y, 2.29], [0.5, y, 2.29], 0.05), TRIM);
  k.add(bar([0.5, 0.86, -1.8], [0.52, 1.5, -1.95], 0.014), WELL);
}

function bus(k: Kit): void {
  const p: Plan = { w: 1.25, wr: 0.48, axles: [2.55, -2.3], top: [4.0, 0.62, 4.0, 1.22, 3.96, 1.28, -3.96, 1.28, -4.0, 1.22, -4.0, 0.62], cab: [1.28, 2.82, 3.95, 3.8, -3.88, -3.96], posts: [2.9, 1.75, 0.6, -0.55, -1.7, -2.85], doors: [], body: W, lean: 0.05, lamps: [0.84, 0.92] };
  chassis(k, p);
  glasshouse(k, p, BONE);
  const wide = p.w + 0.012;
  for (const s of [-1, 1]) k.add(flank(s * wide, 1.0, 1.16, -3.9, 3.9), BONE).add(flank(s * (wide + 0.002), 0.62, 0.68, -3.9, 3.9), 0xa0a0a0, O, { tint: true });
  // Doors on the kerb side, a driver, and a few passengers looking out.
  for (const z of [3.25, -0.9]) k.add(flank(-wide - 0.002, 0.5, 1.26, z - 0.42, z + 0.42), TRIM).add(flank(-wide - 0.004, 0.56, 1.22, z - 0.36, z - 0.02), 0x54748a).add(flank(-wide - 0.004, 0.56, 1.22, z + 0.02, z + 0.36), 0x54748a);
  k.add(bx(0.45, 0.62, 0.12), CHARCOAL, [0.7, 1.4, 3.05]).add(sph(0.13, 14, 10), SKINS[0]!, [0.7, 1.82, 3.22]).add(sph(0.22, 14, 8), NAVY, [0.7, 1.5, 3.2], { s: [1, 0.8, 0.6] }).add(cyl(0.2, 0.2, 0.03, 18).rotateX(0.7), WELL, [0.7, 1.5, 3.55]);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) k.add(bx(0.9, 0.55, 0.1), [0x4f6a94, 0x6b4a6b][i % 2]!, [s * 0.68, 1.4, 2.25 - i * 1.02]);
  ([[-0.8, 2.4, 1, C.red], [0.75, 1.38, 3, C.lime], [-0.6, 0.36, 0, C.yellow], [0.8, -1.7, 2, C.pink], [-0.85, -2.7, 1, C.white]] as number[][]).forEach(([x, z, sk, shirt]) => k.add(sph(0.13, 14, 10), SKINS[sk!]!, [x!, 1.84, z!]).add(sph(0.2, 14, 8), shirt!, [x!, 1.55, z!], { s: [1, 0.8, 0.6] }));
  // Roof: vents, the route board over the screen, big mirrors.
  k.add(bx(1.5, 0.14, 1.8), BONE, [0, 2.92, -0.8]).add(bx(1.2, 0.1, 0.8), 0xd9d5c8, [0, 2.9, 2.0]);
  k.add(bx(1.7, 0.3, 0.12), TRIM, [0, 2.99, 3.74]).add(bx(1.5, 0.2, 0.04), AMBER, [0, 2.99, 3.81], { lamp: true });
  for (const s of [-1, 1]) k.add(bar([s * 1.18, 2.5, 3.9], [s * 1.5, 2.3, 4.1], 0.04), TRIM).add(bx(0.08, 0.4, 0.2), TRIM, [s * 1.5, 2.1, 4.1]);
  k.add(bar([-0.9, 1.4, 4.0], [0.2, 2.0, 3.92], 0.03), WELL); // wiper
}

function icecream(k: Kit): void {
  vanBody(k, CREAM, 0, C.pink);
  // The tint is the trim: a band round the skirt, the awning, the stripes.
  for (const s of [-1, 1]) {
    k.add(flank(s * 0.992, 0.42, 0.74, -2.3, 2.3), W, O, { tint: true });
    for (let i = 0; i < 7; i++) k.add(flank(s * 0.992, 1.9, 2.06, -2.2 + i * 0.42, -1.99 + i * 0.42), W, O, { tint: true });
  }
  // Serving hatch on the kerb side with a counter and a striped awning held out on stays.
  k.pane(flank(-0.985, 1.22, 1.82, -1.7, -0.1), PANE, 0.55);
  k.add(bx(0.03, 0.66, 0.05), TRIM, [-0.975, 1.52, -1.72]).add(bx(0.03, 0.66, 0.05), TRIM, [-0.975, 1.52, -0.08]).add(bx(0.28, 0.04, 1.7), BONE, [-1.08, 1.2, -0.9]);
  for (let i = 0; i < 6; i++) {
    const z0 = -1.8 + i * 0.3, z1 = z0 + 0.3, col = i % 2 ? BONE : W, o = { tint: i % 2 === 0 };
    k.add(quad([-0.96, 1.92, z0], [-1.5, 1.7, z0], [-1.5, 1.7, z1], [-0.96, 1.92, z1]), col, O, o).add(quad([-0.96, 1.91, z1], [-1.5, 1.69, z1], [-1.5, 1.69, z0], [-0.96, 1.91, z0]), col, O, o);
    k.add(quad([-1.5, 1.7, z1], [-1.5, 1.7, z0], [-1.5, 1.6, z0], [-1.5, 1.6, z1]), col, O, o);
  }
  for (const z of [-1.8, 0.0]) k.add(bar([-0.98, 1.6, z], [-1.5, 1.7, z], 0.025), TRIM);
  // The cone on the roof: wafer, two scoops, a cherry, and a horn for the chime.
  k.add(cone(0.34, 0.9, 20).rotateX(Math.PI), 0xd9a441, [0, 2.57, -1.0]).add(cyl(0.36, 0.34, 0.06, 20), 0xc48a34, [0, 3.0, -1.0]);
  k.add(sph(0.37, 22, 14), C.pink, [0, 3.2, -1.0]).add(sph(0.29, 20, 12), BONE, [0.03, 3.58, -1.0]).add(sph(0.08, 10, 8), C.red, [0.05, 3.88, -1.0], { glow: true });
  for (const [a, y] of [[0.4, 3.3], [2.2, 3.25], [4.1, 3.32], [5.3, 3.2], [1.2, 3.68], [3.6, 3.7]] as number[][]) k.add(bx(0.07, 0.025, 0.025), [C.teal, C.yellow, C.violet][Math.floor(a! * 2) % 3]!, [Math.sin(a!) * (y! > 3.5 ? 0.27 : 0.36), y!, -1.0 + Math.cos(a!) * (y! > 3.5 ? 0.27 : 0.36)], { r: [a!, a!, 0] });
  k.add(cone(0.16, 0.3, 14).rotateX(-H), CHROME, [0.5, 2.25, 0.3]).add(bx(0.06, 0.16, 0.06), TRIM, [0.5, 2.16, 0.2]);
  k.add(bx(0.5, 0.34, 0.02), C.pink, [0.3, 1.55, -2.4]).add(new THREE.CircleGeometry(0.1, 8).rotateY(Math.PI), BONE, [0.3, 1.58, -2.412]); // price board on the back door
}

const TRAFFIC: ((k: Kit) => void)[] = [(k) => sedan(k), hatchback, pickup, van, taxi, police, bus, icecream];

/**
 * A car for the streets: `kind` counts through TRAFFIC_KINDS, `color` is its paint (the trim, where a livery owns the body).
 * Nose toward +z, wheels in `spin` (turn them about x), the paint in `tint`. Three draw calls: body, lamps, glass.
 */
export function buildTrafficCar(kind: number, color: number = 0xc8553d): VehicleRig {
  const count = TRAFFIC.length, which = (((Math.floor(kind) || 0) % count) + count) % count;
  const m = model(`traffic:${which}`, 0.4, (k) => TRAFFIC[which]!(k)), root = new THREE.Group(), mat = modelPaint(color);
  return { root, spin: tagged(m, spawn(m, root, mat), 'spin'), legs: [], tint: [mat] };
}
