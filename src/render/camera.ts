import * as THREE from 'three';
import { raycast, type GroundFn } from '../sim/collide';
import type { BlockIndex } from '../world/blocks';

/** How far the camera stays off whatever it backed into, metres. */
const SKIN = 0.28;
/** Closest the camera comes to its pivot when squeezed against a wall. */
const MIN_DIST = 0.45;
/** A roof this close over the head means indoors (or under a porch, a bandstand, an arch): the camera keeps near. */
const ROOF_REACH = 9;
/** How far back the camera sits under a roof, at most. */
const INDOOR_DIST = 3.4;

/**
 * One player's third-person camera, over the right shoulder.
 *
 * The view turns about a pivot that floats a little above the head and to the character's right, so the middle of
 * the screen (the crosshair) is never behind the head. The pivot trails the character on a light spring; the camera
 * sits behind it and is pulled in, and the shoulder offset folded away, wherever a wall, a ceiling or the ground
 * would otherwise come between them. Rides are followed dead centre.
 */
export class ChaseCam {
  readonly camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
  yaw = Math.PI;
  pitch = 0.24;
  distance = 5.6;
  /** Extra roll and sway from item effects, radians. */
  roll = 0;
  /** 0..1: how hard the view is being shaken. Set it (or raise it) when something goes off nearby; it dies away by itself. */
  shake = 0;
  /** Where the view turns about: on the centre line of the screen, level with the top of the head. Aim from here. */
  readonly pivot = new THREE.Vector3();
  /** Where the camera would be with no shake. */
  readonly eye = new THREE.Vector3();
  /** How far behind the pivot the camera ended up after dodging walls. Small means squeezed in: time to hide the character. */
  reach = 5.6;
  /** Seen through the hero's own eyes instead of over the shoulder (the V key). Whoever draws the view hides that hero. */
  firstPerson = false;

  private current = 5.6;
  private side = 0;
  private readonly anchor = new THREE.Vector3();
  private fresh = true;
  private clock = 0;
  /**
   * Things nobody bumps into but a lens can end up inside: open door leaves, hanging lamps, ceiling fans, signs.
   * The camera backs off from these as it does from walls. Set once by whoever owns the world.
   */
  fixtures: BlockIndex | null = null;

  look(dx: number, dy: number): void {
    this.yaw -= dx;
    this.pitch = Math.min(1.35, Math.max(-1.05, this.pitch + dy));
  }

  /** Forward on the ground plane. */
  forward(): { x: number; z: number } {
    return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
  }

  /** Where the crosshair points, as a unit vector. Shake and roll do not move it. */
  aim(out: THREE.Vector3): THREE.Vector3 {
    const cp = Math.cos(this.pitch);
    return out.set(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp);
  }

  /** Forget where the camera was: the next update starts from its target (after a teleport, or a new character). */
  snap(): void {
    this.fresh = true;
  }

  /**
   * Places the camera at a hero's eyes (x, y, z), for the first-person view. The pivot is the eye itself, so a shot
   * aimed from the pivot goes where the crosshair points; `reach` is 0. Shake and roll work as over the shoulder.
   */
  updateEye(x: number, y: number, z: number, dt: number): void {
    this.eye.set(x, y, z);
    this.pivot.set(x, y, z);
    this.reach = 0;
    // Back to over the shoulder, the camera starts again from its target instead of swinging out from the eyes.
    this.fresh = true;
    this.place(x, y, z, dt);
  }

  /**
   * Places the camera for a character whose head top is at (hx, hy, hz); that point must be in open space.
   * `wanted` is how far back to sit, `shoulder` how far right of the head the pivot floats (0 centres the view, for
   * rides) and `lift` how far above it. Pass dt = 0 to re-aim without letting time pass.
   */
  update(hx: number, hy: number, hz: number, dt: number, index: BlockIndex, ground: GroundFn, wanted = this.distance, shoulder = 0.55, lift = 0.25): void {
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    // Unit vectors: back along the view, and to the camera's right on the ground plane.
    const bx = -sy * cp, by = sp, bz = -cy * cp;
    const rx = -cy, rz = sy;

    // 1. Lift: as far above the head as the ceiling allows.
    const y0 = hy - 0.12;
    const over = raycast(hx, y0, hz, 0, 1, 0, ROOF_REACH, index);
    const roof = over && over.dist <= lift + 0.12 + SKIN ? over : null;
    const top = roof ? y0 + Math.max(0, roof.dist - SKIN) : hy + lift;
    // Indoors a long lens ends up out in the street looking at the shop front: sit close instead.
    if (over) wanted = Math.min(wanted, INDOOR_DIST);

    // 2. Follow on a light spring: quick sideways, softer up and down so steps and landings do not jolt the view.
    const a = this.anchor;
    if (this.fresh || Math.hypot(hx - a.x, top - a.y, hz - a.z) > 6) { a.set(hx, top, hz); this.side = shoulder; this.current = Math.min(this.current, wanted); this.fresh = false; }
    const kh = 1 - Math.exp(-30 * dt), kv = 1 - Math.exp(-13 * dt);
    a.x += (hx - a.x) * kh; a.z += (hz - a.z) * kh; a.y += (top - a.y) * kv;
    // Never far enough behind for the head to slide under the crosshair.
    const lag = Math.hypot(a.x - hx, a.z - hz);
    if (lag > 0.3) { a.x = hx + ((a.x - hx) / lag) * 0.3; a.z = hz + ((a.z - hz) / lag) * 0.3; }
    a.y = Math.min(top + 0.9, Math.max(top - 0.2, a.y));
    // The trailing point may have cut a corner the character walked round: keep it on the head's side of any wall.
    const tx = a.x - hx, ty = a.y - y0, tz = a.z - hz, tl = Math.hypot(tx, ty, tz);
    if (tl > 0.05) {
      const wall = raycast(hx, y0, hz, tx / tl, ty / tl, tz / tl, tl + SKIN, index);
      if (wall) { const k = Math.max(0, wall.dist - SKIN) / tl; a.set(hx + tx * k, y0 + ty * k, hz + tz * k); }
    }

    // 3. Shoulder: step right as far as there is room, folding in at once and easing back out.
    const wall = shoulder > 0 ? raycast(a.x, a.y, a.z, rx, 0, rz, shoulder + SKIN, index) : null;
    const room = wall ? Math.max(0, wall.dist - SKIN) : shoulder;
    this.side = wall && room < this.side ? room : this.side + (room - this.side) * Math.min(1, 5 * dt);
    const px = a.x + rx * this.side, py = a.y, pz = a.z + rz * this.side;

    // 4. Back off from the pivot until something is in the way. Five rays, towards the middle and the four corners
    // of the near plane, so a wall edge cannot slice into the picture between them.
    let free = wanted;
    for (const [u, v] of FEELERS) {
      const ox = rx * u * 0.3, oy = v * 0.22, oz = rz * u * 0.3;
      const dx = bx * wanted + ox, dy = by * wanted + oy, dz = bz * wanted + oz, len = Math.hypot(dx, dy, dz);
      const hit = raycast(px, py, pz, dx / len, dy / len, dz / len, len + SKIN, index, ground);
      if (hit) free = Math.min(free, Math.max(MIN_DIST, (hit.dist - SKIN) * (wanted / len)));
      const thing = this.fixtures ? raycast(px, py, pz, dx / len, dy / len, dz / len, len + SKIN, this.fixtures) : null;
      if (thing) free = Math.min(free, Math.max(MIN_DIST, (thing.dist - SKIN) * (wanted / len)));
    }
    // Under a roof the lens stays under it too: backing out through an open doorway would put the wall between it and
    // the room.
    let under = free;
    if (over) while (under > MIN_DIST && !raycast(px + bx * under, py + by * under, pz + bz * under, 0, 1, 0, ROOF_REACH + 3, index)) under = Math.max(MIN_DIST, under - 0.3);
    // Snap in when something is in the way; close in over a few frames for a doorway (no wall is cutting the picture);
    // ease back out when it clears.
    if (free < this.current) this.current = free;
    this.current += (under - this.current) * Math.min(1, (under < this.current ? 14 : 5) * dt);
    this.reach = this.current;
    let ex = px + bx * this.current, ey = py + by * this.current, ez = pz + bz * this.current;
    // Rolling hills are only sampled every half metre by the rays: never let the lens dip into the turf.
    ey = Math.max(ey, ground(ex, ez) + 0.3);
    this.eye.set(ex, ey, ez);
    // The pivot as the screen sees it: straight ahead of the lens.
    this.pivot.set(ex - bx * this.current, ey - by * this.current, ez - bz * this.current);

    this.place(ex, ey, ez, dt);
  }

  /** Puts the lens at (ex, ey, ez) facing the way of yaw and pitch, with a little wander and roll while shaking. */
  private place(ex: number, ey: number, ez: number, dt: number): void {
    this.clock += dt;
    let roll = this.roll;
    if (this.shake > 0.003) {
      const s = this.shake * this.shake, t = this.clock;
      ex += (Math.sin(t * 61) + Math.sin(t * 37.3 + 1.7)) * 0.07 * s;
      ey += (Math.sin(t * 53.1 + 0.6) + Math.sin(t * 29.7 + 4.1)) * 0.07 * s;
      ez += (Math.sin(t * 47.9 + 2.9) + Math.sin(t * 33.1 + 0.3)) * 0.07 * s;
      roll += Math.sin(t * 43.7) * 0.035 * s;
      this.shake *= Math.exp(-5 * dt);
    } else this.shake = 0;

    this.camera.position.set(ex, ey, ez);
    this.camera.rotation.set(-this.pitch, this.yaw + Math.PI, roll, 'YXZ');
  }
}

/** Near-plane corners (right, up) the camera feels for walls with, and the middle. */
const FEELERS: readonly (readonly [number, number])[] = [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]];
