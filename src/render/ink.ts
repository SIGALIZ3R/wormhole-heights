import * as THREE from 'three';
import { patchToon, type Look } from './look';

const VERT = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Finds depth jumps (silhouettes) and normal jumps (creases) and lays an even dark line over the lit frame. */
const FRAG = /* glsl */ `
uniform sampler2D tColor, tSceneDepth, tNormal, tDepth, tShade;
uniform vec2 texel, nearFar, fogRange, shadeTexel;
uniform vec4 rect;
uniform vec3 ink, creaseTint, roofTint;
uniform vec4 grade; // contrast, saturation, vignette, crease shade
uniform float px, roofAmt, cloudAmt;

float viewZ(float d) { return nearFar.x * nearFar.y / (nearFar.y - d * (nearFar.y - nearFar.x)); }
vec3 normalAt(vec2 uv) { vec4 n = texture2D(tNormal, uv); return (n.xyz * 2.0 - 1.0) * step(0.5, n.a); }

float sliver(vec3 c, vec3 a, vec3 b) { return step(0.4, distance(c, a)) * step(0.4, distance(c, b)) * step(distance(a, b), 0.4); }
float same(vec3 a, vec3 b) { return step(distance(a, b), 0.4); }
/** A sample that is part of a surface, not a sliver or the end of one: the three round it on the far side are like it. */
float solid(vec3 c, vec3 a, vec3 p, vec3 q) { return same(c, a) * same(c, p) * same(c, q); }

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
  // A crease is inked only where the surface on the other side of it is more than a sliver. Grooves, laps and joints
  // thinner than a pixel are caught by the odd pixel here and there, and would show as rows of dots and beads that
  // crawl as the camera moves.
  vec3 nL = normalAt(l), nR = normalAt(r), nD = normalAt(d), nU = normalAt(u);
  vec3 nLD = normalAt(clamp(uv - o, rect.xy, rect.zw)), nRU = normalAt(clamp(uv + o, rect.xy, rect.zw));
  vec3 nLU = normalAt(clamp(uv + vec2(-o.x, o.y), rect.xy, rect.zw)), nRD = normalAt(clamp(uv + vec2(o.x, -o.y), rect.xy, rect.zw));
  vec2 o2 = o * 2.0;
  vec3 nL2 = normalAt(clamp(uv - vec2(o2.x, 0.0), rect.xy, rect.zw)), nR2 = normalAt(clamp(uv + vec2(o2.x, 0.0), rect.xy, rect.zw));
  vec3 nD2 = normalAt(clamp(uv - vec2(0.0, o2.y), rect.xy, rect.zw)), nU2 = normalAt(clamp(uv + vec2(0.0, o2.y), rect.xy, rect.zw));
  float bend = max(max(distance(nC, nL) * solid(nL, nL2, nLU, nLD), distance(nC, nR) * solid(nR, nR2, nRU, nRD)),
                   max(distance(nC, nD) * solid(nD, nD2, nLD, nRD), distance(nC, nU) * solid(nU, nU2, nLU, nRU)));
  // A sliver that runs on to either side (a tile joint, a plank's edge) keeps a line one sample thick: a fine inner
  // line. Odd specks and short dashes get none.
  float runH = max(same(nC, nL), max(same(nC, nLU), same(nC, nLD))) * max(same(nC, nR), max(same(nC, nRU), same(nC, nRD)));
  float runV = max(same(nC, nD), max(same(nC, nLD), same(nC, nRD))) * max(same(nC, nU), max(same(nC, nLU), same(nC, nRU)));
  bend *= 1.0 - max(sliver(nC, nD, nU) * (1.0 - runH), sliver(nC, nL, nR) * (1.0 - runV));
  // Far away every small thing is all creases: keep only silhouettes there.
  float crease = smoothstep(0.5, 0.9, bend) * (1.0 - smoothstep(45.0, 120.0, zNear));

  float line = max(silhouette, crease);
  line *= mix(0.92, 0.5, smoothstep(25.0, 140.0, zNear)) * (1.0 - smoothstep(fogRange.x, fogRange.y, zNear));
  // Things drawn only in the colour pass (glass, portals, beams) sit in front: no line over them.
  line *= step(zNear * 0.99 - 0.05, viewZ(texture2D(tSceneDepth, uv).x));

  vec3 col = texture2D(tColor, uv).rgb;

  // Shade from the half-size pass, smoothed over its 4 x 4 dither: r = creases and contact, g = no sky overhead, b = cloud.
  vec2 so = shadeTexel;
  vec3 sh = 0.25 * (texture2D(tShade, uv + so * vec2(-1.0, -1.0)).rgb + texture2D(tShade, uv + so * vec2(1.0, -1.0)).rgb + texture2D(tShade, uv + so * vec2(-1.0, 1.0)).rgb + texture2D(tShade, uv + so * vec2(1.0, 1.0)).rgb);
  // Only where the lit frame shows the same surface the shade was worked out for (not through glass or a portal).
  sh *= step(zNear * 0.99 - 0.05, viewZ(texture2D(tSceneDepth, uv).x));
  // Lamps, screens and sunlit white keep their punch: shade bites into mid-tones, not into what glows.
  float lum = dot(col, vec3(0.3, 0.59, 0.11));
  float keep = 1.0 - smoothstep(0.82, 1.15, lum);
  col *= mix(vec3(1.0), roofTint, sh.g * roofAmt * keep);
  col *= mix(vec3(1.0), creaseTint, sh.r * grade.w);
  col *= 1.0 - sh.b * cloudAmt * (1.0 - sh.g);

  col = mix(col, ink, line);

  // A gentle grade: a soft shoulder so nothing clips flat, a little more contrast and colour in the mid-tones, darker corners.
  col = col / (1.0 + max(col - 0.85, 0.0) * 0.9);
  vec3 g = sqrt(max(col, 0.0));
  g = mix(g, g * g * (3.0 - 2.0 * g), grade.x);
  col = g * g;
  col = mix(vec3(dot(col, vec3(0.3, 0.59, 0.11))), col, grade.y);
  vec2 vg = (uv - rect.xy) / (rect.zw - rect.xy) - 0.5;
  col *= mix(vec3(1.0), vec3(0.6, 0.58, 0.72), grade.z * smoothstep(0.38, 0.92, length(vg * vec2(1.0, 0.85)) * 1.25));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * The shade pass, at half size: for every pixel, how deep it sits in a crease or against another surface (a few depth
 * taps round it, turned by a 4 x 4 dither the composite smooths away), whether it has open sky above it (the roof map
 * from render/look.ts), and whether a cloud's shadow is passing over.
 */
const SHADE_FRAG = /* glsl */ `
uniform sampler2D tNormal, tDepth, tSky;
uniform vec2 texel, nearFar, proj;
uniform vec4 rect, rectPx, sky, cloud;
uniform mat4 camWorld;

float viewZ(float d) { return nearFar.x * nearFar.y / (nearFar.y - d * (nearFar.y - nearFar.x)); }
vec3 posAt(vec2 uv) {
  float z = viewZ(texture2D(tDepth, uv).x);
  vec2 ndc = (uv / texel - rectPx.xy) / rectPx.zw * 2.0 - 1.0;
  return vec3(ndc * proj * z, -z);
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void main() {
  vec2 uv = gl_FragCoord.xy * 2.0 * texel;
  vec4 n4 = texture2D(tNormal, uv);
  if (n4.a < 0.5) { gl_FragColor = vec4(0.0); return; }
  vec3 N = normalize(n4.xyz * 2.0 - 1.0);
  vec3 P = posAt(uv);
  float z = -P.z;

  // Creases and contact: how much of the half-metre round this point is filled by something standing in front of it.
  const float RADIUS = 0.6;
  vec2 cell = mod(floor(gl_FragCoord.xy), 4.0);
  float turn = (cell.x * 4.0 + mod(cell.y * 5.0 + cell.x * 3.0, 4.0)) / 16.0 * 6.2831853;
  float spread = min(RADIUS / (z * proj.y * 2.0), 0.09) * rectPx.w;
  float occ = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = turn + float(i) * 2.3999632;
    vec2 s = clamp(uv + vec2(cos(a), sin(a)) * spread * sqrt((float(i) + 0.5) / 8.0) * texel, rect.xy, rect.zw);
    vec3 v = posAt(s) - P;
    float d2 = dot(v, v);
    occ += max(dot(v, N) - 0.03 - 0.004 * z, 0.0) / (d2 + 0.03) * (1.0 - smoothstep(RADIUS * RADIUS * 0.6, RADIUS * RADIUS * 2.0, d2));
  }
  float crease = clamp(occ / 8.0 * 1.15, 0.0, 1.0) * (1.0 - smoothstep(45.0, 90.0, z));

  // No sky overhead: under a roof, an awning, a tree, a parked car. A step out along the normal, so a wall under open
  // sky is not shaded by its own top; four taps round it for a soft edge.
  float roof = 0.0, shadow = 0.0;
  if (sky.w > 0.5) {
    vec3 W = (camWorld * vec4(P, 1.0)).xyz, Wn = mat3(camWorld) * N;
    vec3 q = W + Wn * 0.55;
    for (int i = 0; i < 4; i++) {
      float a = turn + float(i) * 1.5707963;
      vec2 at = q.xz + vec2(cos(a), sin(a)) * (0.2 + 0.25 * float(i) / 3.0);
      vec2 suv = vec2((at.x - sky.x) / (2.0 * sky.z) + 0.5, 0.5 - (at.y - sky.y) / (2.0 * sky.z));
      vec4 h = texture2D(tSky, suv);
      float gap = h.r / max(h.g, 1e-3) - q.y;
      float inside = step(0.5, h.g) * step(abs(suv.x - 0.5), 0.5) * step(abs(suv.y - 0.5), 0.5);
      roof += inside * smoothstep(0.3, 0.9, gap) * mix(1.0, 0.6, smoothstep(6.0, 24.0, gap));
    }
    roof *= 0.25 * (1.0 - smoothstep(sky.z * 0.62, sky.z * 0.8, max(abs(W.x - sky.x), abs(W.z - sky.y))));
    // Clouds: big soft patches drifting with the wind, on open ground only (the composite leaves them off roofed places).
    vec2 cp = (W.xz - Wn.xz * 0.0) / 85.0 + cloud.xy;
    shadow = smoothstep(0.56, 0.7, noise(cp) * 0.65 + noise(cp * 2.3 + 7.0) * 0.35) * cloud.z;
  }
  gl_FragColor = vec4(crease, roof, shadow, 1.0);
}`;

/**
 * Screen-space ink: the scene is drawn once into a colour target and once more as normals + depth,
 * then both are combined on screen with a dark line along every silhouette and crease.
 * Objects with `userData.noInk` (and points, lines, sprites) skip the second pass, so they get no line.
 * Works per viewport, so split-screen calls render() once per seat.
 */
export class InkPass {
  enabled = true;
  /** Line width in CSS pixels, roughly (on a canvas about 1000 high): it is snapped to whole device pixels either side of an edge. */
  thickness = 1.5;
  private readonly color: THREE.WebGLRenderTarget;
  private readonly normal: THREE.WebGLRenderTarget;
  private readonly shade: THREE.WebGLRenderTarget;
  private readonly shadeMat: THREE.ShaderMaterial;
  private readonly shadeQuad = new THREE.Scene();
  private readonly shadeRect = new THREE.Vector4();
  /** How strong the grade is: contrast and extra colour in the mid-tones, darkening of the corners, depth of the crease shade. */
  contrast = 0.3;
  saturation = 1.1;
  vignette = 0.3;
  crease = 0.62;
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
    patchToon();
    this.shade = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.shadeMat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: SHADE_FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        tNormal: { value: null }, tDepth: { value: null }, tSky: { value: null },
        texel: { value: new THREE.Vector2(1, 1) }, nearFar: { value: new THREE.Vector2(0.1, 600) }, proj: { value: new THREE.Vector2(1, 1) },
        rect: { value: new THREE.Vector4() }, rectPx: { value: new THREE.Vector4() }, sky: { value: new THREE.Vector4() }, cloud: { value: new THREE.Vector4() },
        camWorld: { value: new THREE.Matrix4() },
      },
    });
    const shadeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.shadeMat);
    shadeMesh.frustumCulled = false;
    this.shadeQuad.add(shadeMesh);
    this.color = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
    this.normal = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(1, 1) });
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      uniforms: {
        tColor: { value: this.color.texture }, tSceneDepth: { value: this.color.depthTexture },
        tNormal: { value: this.normal.texture }, tDepth: { value: this.normal.depthTexture },
        texel: { value: new THREE.Vector2(1, 1) }, nearFar: { value: new THREE.Vector2(0.1, 600) }, fogRange: { value: new THREE.Vector2(1e6, 2e6) },
        rect: { value: new THREE.Vector4() }, ink: { value: new THREE.Color(inkColor) }, px: { value: 1 },
        tShade: { value: this.shade.texture }, shadeTexel: { value: new THREE.Vector2(1, 1) },
        creaseTint: { value: new THREE.Color(0.5, 0.47, 0.66) }, roofTint: { value: new THREE.Color(0.62, 0.6, 0.74) },
        grade: { value: new THREE.Vector4(0.3, 1.1, 0.3, 0.5) }, roofAmt: { value: 0 }, cloudAmt: { value: 0.2 },
      },
    });
    this.shadeMat.uniforms.tNormal!.value = this.normal.texture;
    this.shadeMat.uniforms.tDepth!.value = this.normal.depthTexture;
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
    const hw = Math.max(1, Math.ceil(this.size.x / 2)), hh = Math.max(1, Math.ceil(this.size.y / 2));
    this.shade.setSize(hw, hh);
    this.mat.uniforms.texel!.value.set(1 / this.size.x, 1 / this.size.y);
    this.mat.uniforms.shadeTexel!.value.set(1 / hw, 1 / hh);
    this.shadeMat.uniforms.texel!.value.set(1 / this.size.x, 1 / this.size.y);
  }

  /** Draws the scene with ink into the canvas rectangle x, y, w, h (CSS pixels, y from the bottom, as renderer.setViewport). */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, x: number, y: number, w: number, h: number): void {
    const r = this.renderer;
    // Shadows, lamp light and the roof map for this view (the real game's scene has a Look; the model viewer's has none).
    const look = this.enabled ? (scene.userData.look as Look | undefined) : undefined;
    look?.prepare(r, scene, camera);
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

    // Shade, at half size.
    const su = this.shadeMat.uniforms, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2), fr = look?.frame;
    su.nearFar!.value.set(camera.near, camera.far);
    su.proj!.value.set(tan * camera.aspect, tan);
    su.rectPx!.value.copy(rect);
    su.rect!.value.set((rect.x + 0.5) / this.size.x, (rect.y + 0.5) / this.size.y, (rect.x + rect.z - 0.5) / this.size.x, (rect.y + rect.w - 0.5) / this.size.y);
    su.camWorld!.value.copy(camera.matrixWorld);
    su.tSky!.value = fr?.sky ?? null;
    if (fr) su.sky!.value.set(fr.skyX, fr.skyZ, fr.skyHalf, fr.sky ? 1 : 0); else su.sky!.value.set(0, 0, 1, 0);
    const now = performance.now() / 1000;
    su.cloud!.value.set(now * 0.011, now * 0.006, fr ? fr.cloud : 0, 0);
    const sr = this.shadeRect.set(Math.floor(rect.x / 2), Math.floor(rect.y / 2), Math.ceil(rect.z / 2), Math.ceil(rect.w / 2));
    this.shade.viewport.copy(sr); this.shade.scissor.copy(sr); this.shade.scissorTest = true;
    r.setRenderTarget(this.shade);
    r.render(this.shadeQuad, this.quadCam);

    const u = this.mat.uniforms;
    u.grade!.value.set(this.contrast, this.saturation, this.vignette, this.crease);
    u.roofAmt!.value = fr ? fr.roof : 0;
    if (fr) u.roofTint!.value.copy(fr.roofTint);
    u.nearFar!.value.set(camera.near, camera.far);
    const fog = scene.fog as THREE.Fog | null;
    if (fog?.isFog) u.fogRange!.value.set(fog.near, fog.far); else u.fogRange!.value.set(1e6, 2e6);
    // Whole pixels (depth cannot be filtered), and the same weight in the picture whatever it is drawn on: a 4K screen
    // run at one device pixel per CSS pixel gets the two-pixel line a laptop's doubled pixels get.
    u.px!.value = Math.max(1, Math.round(this.thickness * Math.max(pr, this.size.y / 1000) * 0.5 + 0.01));
    u.rect!.value.set((rect.x + 0.5) / this.size.x, (rect.y + 0.5) / this.size.y, (rect.x + rect.z - 0.5) / this.size.x, (rect.y + rect.w - 0.5) / this.size.y);
    r.setRenderTarget(null);
    r.render(this.quad, this.quadCam);
    r.autoClear = autoClear;
  }
}
