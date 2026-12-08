import * as THREE from 'three';

const VERT = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Finds depth jumps (silhouettes) and normal jumps (creases) and lays an even dark line over the lit frame. */
const FRAG = /* glsl */ `
uniform sampler2D tColor, tSceneDepth, tNormal, tDepth;
uniform vec2 texel, nearFar, fogRange;
uniform vec4 rect;
uniform vec3 ink;
uniform float px;

float viewZ(float d) { return nearFar.x * nearFar.y / (nearFar.y - d * (nearFar.y - nearFar.x)); }
vec3 normalAt(vec2 uv) { vec4 n = texture2D(tNormal, uv); return (n.xyz * 2.0 - 1.0) * step(0.5, n.a); }

void main() {
  vec2 uv = gl_FragCoord.xy * texel;
  vec2 o = texel * px;
  vec2 l = clamp(uv - vec2(o.x, 0.0), rect.xy, rect.zw), r = clamp(uv + vec2(o.x, 0.0), rect.xy, rect.zw);
  vec2 d = clamp(uv - vec2(0.0, o.y), rect.xy, rect.zw), u = clamp(uv + vec2(0.0, o.y), rect.xy, rect.zw);
  float dC = texture2D(tDepth, uv).x, dL = texture2D(tDepth, l).x, dR = texture2D(tDepth, r).x, dD = texture2D(tDepth, d).x, dU = texture2D(tDepth, u).x;
  vec3 nC = normalAt(uv);

  // Raw depth is linear across a flat surface, so its second difference is zero there however steep the view.
  float jump = (abs(dL + dR - 2.0 * dC) + abs(dD + dU - 2.0 * dC)) * viewZ(dC) / nearFar.x;
  float graze = pow(1.0 - clamp(nC.z, 0.0, 1.0), 3.0);
  float silhouette = smoothstep(1.0, 2.5, jump / (0.006 * mix(1.0, 8.0, graze)));

  float zNear = viewZ(min(dC, min(min(dL, dR), min(dD, dU))));
  float bend = max(max(distance(nC, normalAt(l)), distance(nC, normalAt(r))), max(distance(nC, normalAt(d)), distance(nC, normalAt(u))));
  // Far away every small thing is all creases: keep only silhouettes there.
  float crease = smoothstep(0.5, 0.9, bend) * (1.0 - smoothstep(45.0, 120.0, zNear));

  float line = max(silhouette, crease);
  line *= mix(0.92, 0.5, smoothstep(25.0, 140.0, zNear)) * (1.0 - smoothstep(fogRange.x, fogRange.y, zNear));
  // Things drawn only in the colour pass (glass, portals, beams) sit in front: no line over them.
  line *= step(zNear * 0.99 - 0.05, viewZ(texture2D(tSceneDepth, uv).x));

  gl_FragColor = vec4(mix(texture2D(tColor, uv).rgb, ink, line), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Screen-space ink: the scene is drawn once into a colour target and once more as normals + depth,
 * then both are combined on screen with a dark line along every silhouette and crease.
 * Objects with `userData.noInk` (and points, lines, sprites) skip the second pass, so they get no line.
 * Works per viewport, so split-screen calls render() once per seat.
 */
export class InkPass {
  enabled = true;
  /** Line width in CSS pixels, roughly: it is snapped to whole device pixels either side of an edge. */
  thickness = 1.5;
  private readonly color: THREE.WebGLRenderTarget;
  private readonly normal: THREE.WebGLRenderTarget;
  private readonly normalMat = new THREE.MeshNormalMaterial();
  private readonly mat: THREE.ShaderMaterial;
  private readonly quad = new THREE.Scene();
  private readonly quadCam = new THREE.Camera();
  private readonly rect = new THREE.Vector4();
  private readonly size = new THREE.Vector2();
  private readonly buf = new THREE.Vector2();
  private readonly clear = new THREE.Color();
  private readonly hidden: THREE.Object3D[] = [];
  /**
   * Called with true just before the scene is drawn a second time for its outlines, and with false after: the owner may
   * hide what is too small or too far for a line to show (and must put it back), which makes that pass cheaper.
   */
  trim: ((on: boolean) => void) | null = null;

  constructor(private readonly renderer: THREE.WebGLRenderer, inkColor = 0x1b1a26) {
    this.color = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
    this.normal = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(1, 1) });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: this.color.texture }, tSceneDepth: { value: this.color.depthTexture },
        tNormal: { value: this.normal.texture }, tDepth: { value: this.normal.depthTexture },
        texel: { value: new THREE.Vector2(1, 1) }, nearFar: { value: new THREE.Vector2(0.1, 600) }, fogRange: { value: new THREE.Vector2(1e6, 2e6) },
        rect: { value: new THREE.Vector4() }, ink: { value: new THREE.Color(inkColor) }, px: { value: 1 },
      },
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    mesh.frustumCulled = false;
    this.quad.add(mesh);
    renderer.getDrawingBufferSize(this.size);
    this.setSize(this.size.x, this.size.y);
  }

  /** Size in device pixels. render() calls this itself when the canvas has changed. */
  setSize(w: number, h: number): void {
    this.size.set(Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h)));
    this.color.setSize(this.size.x, this.size.y);
    this.normal.setSize(this.size.x, this.size.y);
    this.mat.uniforms.texel!.value.set(1 / this.size.x, 1 / this.size.y);
  }

  /** Draws the scene with ink into the canvas rectangle x, y, w, h (CSS pixels, y from the bottom, as renderer.setViewport). */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, x: number, y: number, w: number, h: number): void {
    const r = this.renderer;
    r.setViewport(x, y, w, h);
    r.setScissor(x, y, w, h);
    if (!this.enabled) { r.render(scene, camera); return; }
    const buf = r.getDrawingBufferSize(this.buf);
    if (buf.x !== this.size.x || buf.y !== this.size.y) this.setSize(buf.x, buf.y);
    const pr = r.getPixelRatio();
    const rect = this.rect.set(x, y, w, h).multiplyScalar(pr).round();
    for (const rt of [this.color, this.normal]) { rt.viewport.copy(rect); rt.scissor.copy(rect); rt.scissorTest = true; }
    const autoClear = r.autoClear, alpha = r.getClearAlpha(), background = scene.background;
    r.getClearColor(this.clear);
    r.autoClear = false;

    r.setRenderTarget(this.color);
    r.clear();
    r.render(scene, camera);

    this.trim?.(true);
    scene.traverseVisible((o) => {
      if (o.userData.noInk || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite) this.hidden.push(o);
    });
    for (const o of this.hidden) o.visible = false;
    scene.background = null;
    scene.overrideMaterial = this.normalMat;
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.normal);
    r.clear();
    r.render(scene, camera);
    scene.overrideMaterial = null;
    scene.background = background;
    for (const o of this.hidden) o.visible = true;
    this.hidden.length = 0;
    this.trim?.(false);
    r.setClearColor(this.clear, alpha);

    const u = this.mat.uniforms;
    u.nearFar!.value.set(camera.near, camera.far);
    const fog = scene.fog as THREE.Fog | null;
    if (fog?.isFog) u.fogRange!.value.set(fog.near, fog.far); else u.fogRange!.value.set(1e6, 2e6);
    u.px!.value = Math.max(1, Math.round(this.thickness * pr * 0.5 + 0.01)); // whole pixels: depth cannot be filtered
    u.rect!.value.set((rect.x + 0.5) / this.size.x, (rect.y + 0.5) / this.size.y, (rect.x + rect.z - 0.5) / this.size.x, (rect.y + rect.w - 0.5) / this.size.y);
    r.setRenderTarget(null);
    r.render(this.quad, this.quadCam);
    r.autoClear = autoClear;
  }
}
