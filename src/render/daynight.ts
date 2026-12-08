import * as THREE from 'three';
import { sunPath } from './lookMath';
import type { SceneKit } from './scene';

const hex = (n: number): THREE.Color => new THREE.Color(n);
/** Day, dusk and night tones: a little greyed, like painted backgrounds. */
const HORIZON = [hex(0xb4d6dc), hex(0xf0a57c), hex(0x232a4a)] as const;
const ZENITH = [hex(0x4f8fc2), hex(0x56528c), hex(0x0b0d1f)] as const;
// A warm sun against a sky-coloured fill: what is in shade goes cool and a clear step darker, not grey.
const SUNLIGHT = [hex(0xffe9c4), hex(0xffa868), hex(0x8fa5d8)] as const;
const AMBIENT = [hex(0xc3d6f2), hex(0xcfa9b8), hex(0x6f82bd)] as const;
const BOUNCE = [hex(0x8f8272), hex(0x6e5a66), hex(0x2b2c48)] as const;
const DISC = [hex(0xfff6dc), hex(0xffb46a)] as const;
const CLOUD = [hex(0xf4f1ea), hex(0xffcdb0), hex(0x39406a)] as const;
const CLOUD_SHADE = [hex(0xcfd6de), hex(0xd4909a), hex(0x2a3055)] as const;

/** Full day in seconds of play. */
export const DAY_LENGTH = 480;

/** 0 = midnight, 0.5 = noon. Returns how dark it is, 0..1, for anything that wants to glow at night. */
export function applyTimeOfDay(kit: SceneKit, t: number, tint?: THREE.Color): number {
  const angle = (t - 0.25) * Math.PI * 2;
  const sunHeight = Math.sin(angle); // -1 midnight .. 1 noon
  const light = Math.min(1, Math.max(0, sunHeight * 2.2 + 0.35));
  const dusk = Math.max(0, 1 - Math.abs(sunHeight) * 3.5);
  const blend = (out: THREE.Color, set: readonly THREE.Color[], k = 0.7): THREE.Color => out.copy(set[2]!).lerp(set[0]!, light).lerp(set[1]!, dusk * k);
  const u = kit.skyDome.uniforms;

  blend(kit.sky, HORIZON);
  blend(u.zenith.value, ZENITH, 0.5);
  if (tint) { kit.sky.lerp(tint, 0.6); u.zenith.value.lerp(tint, 0.45); }
  (kit.scene.fog as THREE.Fog).color.copy(kit.sky);
  blend(kit.sun.color, SUNLIGHT);
  blend(kit.hemi.color, AMBIENT, 0.5);
  blend(kit.hemi.groundColor, BOUNCE, 0.5);
  // Night is moonlit, not black: people and cars in the street stay readable against the lamps and windows.
  kit.sun.intensity = 0.62 + light * 1.33;
  kit.hemi.intensity = 1.0 + light * 0.5;
  // The light that casts the shadows: the sun by day, the moon after dark (render/look.ts moves it over the camera).
  const path = sunPath(t);
  kit.sun.position.set(path.x * 100, path.y * 100, path.z * 100);
  kit.look.shadow = path.shadow;
  kit.look.dark = 1 - light;
  kit.look.cloud = 0.55;

  u.sunDir.value.set(Math.cos(angle), sunHeight, 0.35).normalize();
  u.moonDir.value.set(-Math.cos(angle), -sunHeight, 0.35).normalize();
  u.sunColor.value.copy(DISC[0]).lerp(DISC[1], dusk);
  u.sunAmt.value = THREE.MathUtils.clamp(sunHeight * 6 + 0.6, 0, 1);
  u.moonAmt.value = THREE.MathUtils.clamp(-sunHeight * 6 + 0.6, 0, 1);
  u.starAmt.value = THREE.MathUtils.clamp(1 - light * 2.5, 0, 1);
  u.cloudAmt.value = 0.45 + 0.5 * light;
  blend(u.cloudColor.value, CLOUD);
  blend(u.cloudShade.value, CLOUD_SHADE);
  kit.skyDome.live = true;
  return 1 - light;
}
