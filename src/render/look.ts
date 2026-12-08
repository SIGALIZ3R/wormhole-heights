import * as THREE from 'three';
import { BlockIndex, type Block } from '../world/blocks';
import { bunkerAt } from '../world/bunker/layout';
import { DIMENSIONS } from '../world/dimensions';
import { raycast } from '../sim/collide';
import { LightGrid, clusterLights, snapFocus, type LightSource } from './lookMath';

/**
 * Depth for a flat cartoon: everything that makes the picture more than evenly lit colour.
 *
 * - The sun's cast shadows: one shadow map that follows the camera (held on whole texels so edges do not crawl).
 * - Toon shading in two clean tones: a surface is either in the light or in the shade, and a cast shadow is exactly
 *   the tone of a side turned from the sun (patched into three's toon shader for every toon material at once).
 * - A height map of the roofs near the camera, read by the ink pass to darken whatever has no open sky above it:
 *   rooms, porches, the ground under awnings, trees and parked cars.
 * - A pool of a few point lights that sit on the glowing things nearest the camera (lamps, screens, signs, torches).
 * - A soft dark blob on the floor under every creature, hero, ride and loose prop, for where the sun does not reach.
 *
 * It is driven from InkPass.render, once per view, through `scene.userData.look`: the lite path never calls it, so
 * none of this is built or paid for there.
 */

// --- The toon shader, patched once for every MeshToonMaterial ------------------------------------------------------------
// Stock three multiplies the sun's colour by the shadow, so a cast shadow is black-ish while a wall turned from the
// sun still gets the ramp's dark step: two different shade tones, which reads as grey mush. Here the shadow goes into
// the ramp instead: lit = ramp * shadow, and one shade tone serves both.
let patched = false;
export function patchToon(): void {
  if (patched) return;
  patched = true;
  const chunk = THREE.ShaderChunk as Record<string, string>;
  const begin = chunk.lights_fragment_begin!;
  const stock = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;';
  const loop = 'getDirectionalLightInfo( directionalLight, directLight );';
  const after = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  if (!begin.includes(stock) || !begin.includes(loop)) { console.warn('[look] three.js light shader has changed: toon shadows fall back to the stock look'); return; }
  const at = begin.indexOf(loop), end = begin.indexOf(after, at) + after.length;
  let dir = begin.slice(at, end);
  dir = dir.replace(stock, `
		#ifdef TOON
			whSun = ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
			// The map only covers the ground near the camera: let the shadows thin out towards its rim rather than stop at a line.
			vec2 whRim = abs( vDirectionalShadowCoord[ i ].xy / vDirectionalShadowCoord[ i ].w - 0.5 ) * 2.0;
			whSun = mix( whSun, 1.0, smoothstep( 0.86, 0.99, max( whRim.x, whRim.y ) ) * directionalLightShadow.shadowIntensity );
		#else
			${stock}
		#endif`);
  dir = dir.replace(loop, `${loop}\n\t\t#ifdef TOON\n\t\t\twhKey = 1.0; whSun = 1.0;\n\t\t#endif`).replace(after, `${after}\n\t\t#ifdef TOON\n\t\t\twhKey = 0.0;\n\t\t#endif`);
  chunk.lights_fragment_begin = begin.slice(0, at) + dir + begin.slice(end);

  chunk.lights_toon_pars_fragment = chunk.lights_toon_pars_fragment!.replace(
    'vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;',
    `float whNL = dot( geometryNormal, directLight.direction );
	vec3 irradiance;
	if ( whKey > 0.5 ) {
		// The key light (sun, moon, a bunker's work light): two tones, and its cast shadow is the shade tone.
		float whLit = smoothstep( 0.02, 0.1, whNL ) * whSun;
		irradiance = mix( vec3( 0.1, 0.12, 0.2 ), vec3( 1.0 ), whLit ) * directLight.color;
	} else {
		// A lamp: a soft pool with one step in it, nothing on the far side of things.
		float whPool = smoothstep( -0.05, 0.22, whNL );
		float whAmt = max( directLight.color.r, max( directLight.color.g, directLight.color.b ) );
		float whStep = mix( 0.55, 1.0, smoothstep( 0.42, 0.5, whAmt ) ) * smoothstep( 0.0, 0.2, whAmt );
		irradiance = directLight.color / max( whAmt, 1e-4 ) * min( whAmt, 1.6 ) * whPool * whStep;
	}`,
  ).replace('void RE_Direct_Toon', 'float whSun = 1.0;\nfloat whKey = 0.0;\n\nvoid RE_Direct_Toon');
}

/** Writes each fragment's height (and a 1 beside it) into the roof map. Works for instanced and merged world chunks alike. */
const HEIGHT_MAT = new THREE.ShaderMaterial({
  vertexShader: /* glsl */ `
varying float vY;
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  p = modelMatrix * p;
  vY = p.y;
  gl_Position = projectionMatrix * viewMatrix * p;
}`,
  fragmentShader: /* glsl */ `
varying float vY;
void main() { gl_FragColor = vec4(vY, 1.0, 0.0, 1.0); }`,
  side: THREE.DoubleSide,
});

/** Half the side of the square of ground the roof map covers, metres, and how far the camera may stray before it is redrawn. */
const SKY_HALF = 72, SKY_SLACK = 14, SKY_SIZE = 1024;
/** How far up the roof map looks from. */
const SKY_TOP = 400;

/** The roof map of one view. */
interface SkyMap { rt: THREE.WebGLRenderTarget; cx: number; cz: number; fresh: number; valid: boolean }

/** What the ink pass needs to shade a view. Filled in by prepare(). */
export interface LookFrame {
  /** Roof heights round the camera (r = height, g = 1 where something stands), or null. Covers centre ± half. */
  sky: THREE.Texture | null; skyX: number; skyZ: number; skyHalf: number;
  /** How strongly having no sky overhead darkens a surface, 0..1, and the tone it is darkened towards. */
  roof: number; roofTint: THREE.Color;
  /** Drifting cloud shadows on open ground: strength 0..1. */
  cloud: number;
  /** Toward the sun (world). */
  sun: THREE.Vector3;
}

interface Adopted { root: THREE.Object3D; casters: THREE.Mesh[]; casting: boolean; radius: number; base: number; fx: number; fz: number; fy: number; floor: number; count: number }
interface Slot { src: LightSource | null; k: number }
interface ViewState { sky: SkyMap; slots: Slot[]; last: number; /** Where this view's camera was when it was last drawn. */ ex: number; ey: number; ez: number; id: number }

const POOL = 6;
const BLOBS = 160;
const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _box = new THREE.Box3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color();

export class Look {
  /** Set by applyTimeOfDay for the town: how strong the sun's shadows are (0 while sun and moon change places), and how dark it is. */
  shadow = 1;
  dark = 0;
  cloud = 0.5;
  /** Read by the ink pass after prepare(). */
  readonly frame: LookFrame = { sky: null, skyX: 0, skyZ: 0, skyHalf: SKY_HALF, roof: 0, roofTint: new THREE.Color(0.76, 0.68, 0.64), cloud: 0, sun: new THREE.Vector3(0.4, 0.8, 0.4) };
  /** Shadow map: side in texels and half the side of the ground it covers, metres. */
  readonly mapSize = 4096;
  readonly reach = 64;

  private ready = false;
  private readonly dir = new THREE.Vector3(0.4, 0.8, 0.3).normalize();
  private readonly wrote = new THREE.Vector3(NaN, NaN, NaN);
  private readonly views = new WeakMap<THREE.Camera, ViewState>();
  private readonly seen: ViewState[] = [];
  private readonly lights: THREE.PointLight[] = [];
  private grid!: LightGrid;
  private index!: BlockIndex;
  private readonly adopted = new Map<THREE.Object3D, Adopted>();
  private readonly picked: { s: LightSource; k: number }[] = [];
  private blobs: THREE.InstancedMesh | null = null;
  private blobAlpha: THREE.InstancedBufferAttribute | null = null;
  private sweep = 0;
  private tick = 0;

  constructor(private readonly scene: THREE.Scene, private readonly sun: THREE.DirectionalLight, private readonly blocks: readonly Block[], private readonly ground: (x: number, z: number) => number) {
    patchToon();
  }

  /** A block has left the world (driven off, smashed): no blob is laid on it any more and its glow lights nothing. */
  forget(b: Block): void {
    if (!this.ready) { this.gone.add(b); return; }
    this.index.remove(b);
    if (b.glow) for (const s of this.grid.sources) if (Math.abs(s.x - b.x) < 0.7 && Math.abs(s.z - b.z) < 0.7 && Math.abs(s.y - b.y) < 0.7) (s as { power: number }).power = 0;
  }

  private readonly gone = new Set<Block>();

  /** Everything that only the full-quality path pays for is made here, the first time a view is drawn with ink. */
  private start(renderer: THREE.WebGLRenderer): void {
    this.ready = true;
    // Its own index of the world as built: floors to lay blobs on. (The game's index also holds parked rides, which
    // would catch their own blobs.)
    this.index = new BlockIndex(this.blocks.filter((b) => !this.gone.has(b)));
    const glowing = this.blocks.filter((b) => b.glow && !this.gone.has(b) && Math.max(b.w, b.h, b.d) >= 0.12).map((b) => ({ x: b.x, y: b.y, z: b.z, w: b.w, h: b.h, d: b.d, color: b.color, indoor: !!b.inside || !!bunkerAt(b.x, b.z) }));
    this.grid = new LightGrid(clusterLights(glowing));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    const sh = this.sun.shadow;
    this.sun.castShadow = true;
    sh.mapSize.set(this.mapSize, this.mapSize);
    const cam = sh.camera;
    cam.left = cam.bottom = -this.reach; cam.right = cam.top = this.reach; cam.near = 1; cam.far = 620;
    cam.updateProjectionMatrix();
    sh.bias = -0.0002; sh.normalBias = 0.05; sh.radius = 1.6;
    this.scene.add(this.sun.target);

    for (let i = 0; i < POOL; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 13, 1.25);
      l.name = 'pool-light';
      this.lights.push(l);
      this.scene.add(l);
    }

    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.blobAlpha = new THREE.InstancedBufferAttribute(new Float32Array(BLOBS), 1);
    geo.setAttribute('alpha', this.blobAlpha);
    const mat = new THREE.ShaderMaterial({
      vertexShader: 'attribute float alpha; varying vec2 vUv; varying float vA; void main() { vUv = uv; vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vUv; varying float vA; void main() { float r = length(vUv - 0.5) * 2.0; float a = smoothstep(1.0, 0.35, r); gl_FragColor = vec4(0.0, 0.0, 0.02, a * vA); }',
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    const blobs = new THREE.InstancedMesh(geo, mat, BLOBS);
    blobs.count = 0; blobs.frustumCulled = false; blobs.userData.noInk = true; blobs.name = 'blob-shadows'; blobs.renderOrder = 1;
    this.blobs = blobs;
    this.scene.add(blobs);
  }

  private view(camera: THREE.Camera): ViewState {
    let v = this.views.get(camera);
    if (!v) {
      const rt = new THREE.WebGLRenderTarget(SKY_SIZE, SKY_SIZE, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
      rt.texture.generateMipmaps = false;
      v = { sky: { rt, cx: NaN, cz: NaN, fresh: 0, valid: false }, slots: Array.from({ length: POOL }, () => ({ src: null, k: 0 })), last: performance.now(), ex: 0, ey: 0, ez: 0, id: camera.id };
      this.views.set(camera, v);
      this.seen.push(v);
    }
    return v;
  }

  /**
   * Gets the scene ready for one view: call before drawing it (InkPass.render does). Leaves the renderer's target and
   * viewport for the caller to set.
   */
  prepare(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    if (!this.ready) this.start(renderer);
    const now = performance.now(), view = this.view(camera), dt = Math.min(0.1, Math.max(0, (now - view.last) / 1000));
    view.last = now;
    const eye = camera.getWorldPosition(_v), ex = eye.x, ey = eye.y, ez = eye.z;
    camera.getWorldDirection(_f);
    const fx = _f.x, fz = _f.z, fl = Math.hypot(fx, fz) || 1;

    // Where are we? A bunker floor has no sun at all; a pocket world has its own, always up; the town follows the clock.
    const bunker = !!bunkerAt(ex, ez), pocket = !bunker && DIMENSIONS.some((d) => Math.abs(ex - d.x) < d.half + 60 && Math.abs(ez - d.z) < d.half + 60);
    const shadow = bunker ? 0 : pocket ? 1 : this.shadow, dark = bunker ? 1 : pocket ? 0 : this.dark;

    // Two views on screen (split-screen) whose cameras are near one another share one shadow map laid between them,
    // drawn by the first of the two and only every other frame, exactly as a single view's is. Far apart, each view
    // has to redraw the map for itself every frame.
    view.ex = ex; view.ey = ey; view.ez = ez;
    const mate = this.seen.find((o) => o !== view && now - o.last < 250) ?? null;
    const together = !!mate && Math.hypot(mate.ex - ex, mate.ez - ez) < 44 && Math.abs(mate.ey - ey) < 30;
    const cx = together ? (ex + mate!.ex) / 2 : ex, cz = together ? (ez + mate!.ez) / 2 : ez;

    this.adopt(scene, cx, cz, shadow > 0.01);

    // --- The sun's shadow map ---------------------------------------------------------------------------------------
    // With one view on screen the map is redrawn every other frame: it is held on whole texels and covers far more
    // than a frame's travel, so a frame-old map lines up exactly. (Two views share the one map: each redraws it.)
    const alone = !mate, lead = together && view.id < mate!.id, mode = alone ? 0 : together ? 1 : 2;
    if (alone || lead) this.odd = !this.odd;
    const redraw = shadow > 0.01 && (mode === 2 || mode !== this.mode || !this.drawn || ((alone || lead) && this.odd));
    if (shadow > 0.01) this.mode = mode;
    const sun = this.sun, p = sun.position;
    // Whoever lights the scene (daynight, the bunker, a pocket world) says where the sun is by placing it relative to
    // the origin; it is moved over the camera below, so only a position that is not ours is a new direction.
    if (p.x !== this.wrote.x || p.y !== this.wrote.y || p.z !== this.wrote.z) { if (p.lengthSq() > 1e-6) this.dir.copy(p).normalize(); }
    if (this.dir.y < 0.15) { this.dir.y = 0.15; this.dir.normalize(); }
    if (!redraw && shadow > 0.01) {
      // Keep the light where the map was drawn from.
      // (Its world matrix too: the scene's matrices are not updated for us, and three reads the light's direction from
      // them. Left as whoever lit the scene placed it, the direction was wrong on every frame the map was not redrawn.)
      sun.position.copy(this.wrote);
      sun.updateMatrixWorld();
    } else {
    // Look a little ahead of the camera: what is behind it needs less shadow than what it faces.
    const ahead = this.reach * 0.55;
    const snap = together
      ? snapFocus({ x: cx, y: Math.min(ey, mate!.ey, this.ground(cx, cz) + 30), z: cz }, this.dir, (this.reach * 2) / this.mapSize)
      : snapFocus({ x: ex + (fx / fl) * ahead, y: Math.min(ey, this.ground(ex, ez) + 30), z: ez + (fz / fl) * ahead }, this.dir, (this.reach * 2) / this.mapSize);
    sun.target.position.set(snap.x, snap.y, snap.z);
    sun.position.set(snap.x + this.dir.x * 300, snap.y + this.dir.y * 300, snap.z + this.dir.z * 300);
    this.wrote.copy(sun.position);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
    }
    sun.shadow.intensity = shadow;
    this.frame.sun.copy(this.dir);

    // --- Lamps ------------------------------------------------------------------------------------------------------
    // Outdoor glow only lights anything once it is getting dark; indoors the lamps are always on.
    const outdoor = bunker ? 1 : THREE.MathUtils.smoothstep(dark, 0.3, 0.7);
    const lx = ex + (fx / fl) * 5, lz = ez + (fz / fl) * 5;
    const want = this.grid.pick(lx, ey - 0.5, lz, POOL, 26, outdoor, this.picked);
    const slots = view.slots;
    for (const sl of slots) {
      const w = sl.src ? want.find((o) => o.s === sl.src) : undefined;
      const goal = w ? w.k : 0, rate = dt * 3.5;
      sl.k += Math.max(-rate, Math.min(rate, goal - sl.k));
      if (!w && sl.k <= 0.001) sl.src = null;
    }
    for (const o of want) {
      if (slots.some((sl) => sl.src === o.s)) continue;
      const free = slots.find((sl) => !sl.src);
      if (free) { free.src = o.s; free.k = 0; }
    }
    slots.forEach((sl, i) => {
      const l = this.lights[i]!, s = sl.src;
      if (!s || sl.k <= 0.001) { l.intensity = 0; return; }
      l.position.set(s.x, s.y, s.z);
      l.color.setRGB(s.r, s.g, s.b);
      // By day a room is already lit through its windows: the lamp is a touch of warmth. After dark it is the light.
      l.intensity = sl.k * s.power * (s.indoor ? 3.4 + 1.5 * dark : 5.2);
      l.updateMatrixWorld();
    });

    // (Near-black with alpha: a blob can only darken what it lies on, whatever the floor's own tone.)
    this.blobsFor(ex, ey, ez, bunker || pocket ? 0.4 : 0.3 + 0.16 * Math.max(dark, 1 - shadow));

    // --- The roof map -----------------------------------------------------------------------------------------------
    const sky = view.sky;
    // Redrawn when the camera has strayed, and now and then anyway (things get smashed).
    if (!sky.valid || Math.abs(ex - sky.cx) > SKY_SLACK || Math.abs(ez - sky.cz) > SKY_SLACK || now - sky.fresh > 4000) this.drawSky(renderer, scene, sky, ex, ez, now);
    const fr = this.frame;
    fr.sky = sky.rt.texture; fr.skyX = sky.cx; fr.skyZ = sky.cz; fr.skyHalf = SKY_HALF;
    // Under a roof by day it is clearly dimmer than the street; at night the street is dark too and the rooms are lamplit.
    fr.roof = bunker ? 0.18 : 0.62 - 0.3 * dark;
    fr.cloud = bunker || pocket ? 0 : this.cloud * shadow * (1 - dark);

    if (redraw) { this.drawShadow(renderer, scene); this.drawn = true; }
    if (shadow <= 0.01) this.drawn = false;
  }

  private mode = 0;
  private odd = false;
  private drawn = false;

  /**
   * Draws the sun's shadow map, by itself: the world's plain shadow casters (WorldMesh.shadow) and the creatures near
   * the camera, seen by a camera that sees nothing, so the only thing three.js draws is the map. The real passes that
   * follow then leave the map alone.
   */
  private drawShadow(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    if (!this.casters(scene)) return;
    const hidden: THREE.Object3D[] = [];
    for (const o of scene.children) if (o.visible && o !== this.proxy && !(o as THREE.Light).isLight && !this.adopted.get(o)?.casting) { o.visible = false; hidden.push(o); }
    this.proxy!.visible = true;
    const target = renderer.getRenderTarget(), background = scene.background;
    scene.background = null;
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(this.nowhere);
    renderer.render(scene, this.blind);
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(target);
    scene.background = background;
    this.proxy!.visible = false;
    for (const o of hidden) o.visible = true;
  }

  /** WorldMesh's shadow casters, put in the scene (hidden) the first time they are wanted. Null until the world is in the scene. */
  private casters(scene: THREE.Scene): THREE.Object3D | null {
    if (!this.proxy) {
      const proxy = scene.getObjectByName('world')?.userData.shadow as THREE.Object3D | undefined;
      if (!proxy) return null;
      this.proxy = proxy;
      proxy.visible = false;
      scene.add(proxy);
    }
    return this.proxy;
  }

  private proxy: THREE.Object3D | null = null;
  private readonly nowhere = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly blind = (() => { const c = new THREE.PerspectiveCamera(1, 1, 0.01, 0.02); c.position.set(0, -90000, 0); c.updateMatrixWorld(); return c; })();

  /** Draws the world's blocks from straight above into a view's roof map. */
  private drawSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sky: SkyMap, x: number, z: number, now: number): void {
    const texel = (SKY_HALF * 2) / SKY_SIZE;
    sky.cx = Math.round(x / texel) * texel; sky.cz = Math.round(z / texel) * texel; sky.fresh = now; sky.valid = true;
    const cam = this.skyCam;
    cam.position.set(sky.cx, SKY_TOP, sky.cz);
    cam.updateMatrixWorld();
    // The plain shadow casters are all it needs (roofs, awnings, trees, cars); without them, the world as drawn.
    const proxy = this.casters(scene), hidden: THREE.Object3D[] = [];
    for (const o of scene.children) if (o.visible && (proxy ? true : o.name !== 'world')) { o.visible = false; hidden.push(o); }
    if (proxy) proxy.visible = true;
    const background = scene.background, alpha = renderer.getClearAlpha(), target = renderer.getRenderTarget(), needs = renderer.shadowMap.needsUpdate;
    renderer.getClearColor(_c);
    scene.background = null;
    scene.overrideMaterial = HEIGHT_MAT;
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(sky.rt);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);
    scene.overrideMaterial = null;
    scene.background = background;
    renderer.setClearColor(_c, alpha);
    renderer.setRenderTarget(target);
    renderer.shadowMap.needsUpdate = needs;
    if (proxy) proxy.visible = false;
    for (const o of hidden) o.visible = true;
  }

  private readonly skyCam = (() => {
    const cam = new THREE.OrthographicCamera(-SKY_HALF, SKY_HALF, SKY_HALF, -SKY_HALF, 1, SKY_TOP + 500);
    // Looking straight down with north (-z) at the top of the map: u runs along +x, v along -z.
    cam.up.set(0, 0, -1);
    cam.lookAt(0, -1, 0);
    cam.rotation.set(-Math.PI / 2, 0, 0);
    return cam;
  })();

  /**
   * Finds creatures, heroes, rides and props that have come into the scene and makes their lit parts cast and take
   * shadows; drops the ones that have gone. Only things near the camera cast: a shadow 80 m off is a speck.
   */
  private adopt(scene: THREE.Scene, ex: number, ez: number, sunUp: boolean): void {
    const kids = scene.children;
    // A full look round twice a second and whenever the number of things in the scene changes; in between, nothing.
    const full = kids.length !== this.sweep || ++this.tick % 30 === 0;
    if (full) {
      this.sweep = kids.length;
      for (const [root, a] of this.adopted) if (root.parent !== scene) { this.adopted.delete(root); void a; }
      for (const root of kids) {
        if (root.name === 'world' || root.userData.noInk || (root as THREE.Light).isLight || (root as THREE.InstancedMesh).isInstancedMesh) continue;
        const known = this.adopted.get(root);
        let count = 0;
        root.traverse(() => { count++; });
        if (known && known.count === count) continue;
        const casters: THREE.Mesh[] = [];
        root.traverse((o) => {
          const mesh = o as THREE.Mesh, mat = mesh.material as THREE.Material & { isMeshToonMaterial?: boolean };
          if (!mesh.isMesh || Array.isArray(mat) || !mat?.isMeshToonMaterial) return;
          mesh.receiveShadow = true;
          if (!mat.transparent && !o.userData.noInk) casters.push(mesh);
        });
        if (casters.length === 0) { if (known) this.adopted.delete(root); continue; }
        // Ground meshes take shadows but are far too big to be "a thing with a blob under it".
        let radius = 0, base = 0;
        if (known) { radius = known.radius; base = known.base; } else {
          _box.setFromObject(root);
          const sx = _box.max.x - _box.min.x, sz = _box.max.z - _box.min.z;
          radius = sx > 40 || sz > 40 || !isFinite(sx) ? 0 : THREE.MathUtils.clamp(Math.max(sx, sz) * 0.5, 0.28, 3.2);
          base = isFinite(_box.min.y) ? _box.min.y - root.position.y : 0;
        }
        for (const m of casters) m.castShadow = false;
        this.adopted.set(root, { root, casters, casting: false, radius, base, fx: NaN, fz: NaN, fy: NaN, floor: 0, count });
      }
    }
    for (const a of this.adopted.values()) {
      if (a.radius === 0) continue;
      const p = a.root.position, near = sunUp && a.root.visible && Math.abs(p.x - ex) < 36 && Math.abs(p.z - ez) < 36;
      if (near !== a.casting) { a.casting = near; for (const m of a.casters) m.castShadow = near; }
    }
  }

  /** Lays the blobs for one view: under everything adopted that is visible in it and within 45 m. */
  private blobsFor(ex: number, ey: number, ez: number, strength: number): void {
    const blobs = this.blobs!, alpha = this.blobAlpha!;
    let n = 0;
    for (const a of this.adopted.values()) {
      if (n >= BLOBS) break;
      const root = a.root, p = root.position;
      if (a.radius === 0 || !root.visible) continue;
      const dx = p.x - ex, dz = p.z - ez, d2 = dx * dx + dz * dz;
      if (d2 > 45 * 45 || Math.abs(p.y - ey) > 30) continue;
      const feet = p.y + a.base;
      // The floor under it: looked up again only when it has moved.
      if (!(Math.abs(p.x - a.fx) < 0.2 && Math.abs(p.z - a.fz) < 0.2 && Math.abs(feet - a.fy) < 0.15)) {
        a.fx = p.x; a.fz = p.z; a.fy = feet;
        const hit = raycast(p.x, feet + 0.45, p.z, 0, -1, 0, 40, this.index, this.ground);
        a.floor = hit ? feet + 0.45 - hit.dist : this.ground(p.x, p.z);
      }
      const up = Math.max(0, feet - a.floor);
      if (up > 14) continue;
      const k = 1 - up / 14, size = a.radius * 2 * (1 + up * 0.08);
      blobs.setMatrixAt(n, _m.compose(_s.set(p.x, a.floor + 0.03, p.z), _q, _f.set(size, 1, size)));
      alpha.setX(n, strength * k * k * (1 - Math.max(0, Math.sqrt(d2) - 32) / 13));
      n++;
    }
    blobs.count = n;
    blobs.visible = n > 0;
    blobs.instanceMatrix.needsUpdate = true;
    alpha.needsUpdate = true;
  }
}
