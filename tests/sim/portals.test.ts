import { describe, expect, it } from 'vitest';
import {
  HOME_ID, PAIR_ID, createHints, destinationIndex, farEnd, findDestination, hintOnArrive, hintOnFire, listDestinations, nextDestination, opensBothEnds, placeId, worldId,
  type Arrival,
} from '../../src/sim/portals';

const home: Arrival = { name: 'Home', x: 1, y: 0, z: 2, yaw: 0 };
const worlds: Arrival[] = [
  { name: 'Candy Wasteland', x: 1000, y: 0, z: 60, yaw: Math.PI, color: 0xff6fb0, blurb: 'Sugar dunes' },
  { name: 'Topsy-Turvy Mall', x: 2000, y: 0, z: 50 },
  { name: 'Low-Gravity Moon', x: 3000, y: 0, z: 60 },
];
const places: Arrival[] = [
  { name: 'Main Street', x: -60, y: 0, z: 30, yaw: -Math.PI / 2 },
  { name: 'Thistlewick Academy', x: 0, y: 68, z: -380 },
  { name: 'Observatory', x: 150, y: 20, z: -140 },
  { name: 'Lake pier', x: -110, y: 0, z: -85 },
  { name: 'Junkyard', x: 150, y: 0, z: 125 },
];
const list = listDestinations(home, worlds, places);

describe('the destination wheel', () => {
  it('lists the linked pair, home, the worlds and then the places, in that order', () => {
    expect(list.map((d) => d.id)).toEqual([
      'pair', 'home', 'world:Candy Wasteland', 'world:Topsy-Turvy Mall', 'world:Low-Gravity Moon',
      'place:Main Street', 'place:Thistlewick Academy', 'place:Observatory', 'place:Lake pier', 'place:Junkyard',
    ]);
    expect(list.map((d) => d.kind)).toEqual(['pair', 'home', 'world', 'world', 'world', 'place', 'place', 'place', 'place', 'place']);
    expect(list[0]!.name).toBe('Linked pair');
    expect(list[0]!.id).toBe(PAIR_ID);
    expect(list[1]!.id).toBe(HOME_ID);
    expect(worldId('Candy Wasteland')).toBe(list[2]!.id);
    expect(placeId('Junkyard')).toBe(list[9]!.id);
  });

  it('gives every entry a name, a line of description and a colour', () => {
    for (const d of list) {
      expect(d.name.length).toBeGreaterThan(2);
      expect(d.blurb.length).toBeGreaterThan(2);
      expect(d.color).toBeGreaterThan(0);
    }
    expect(list[2]!.color).toBe(0xff6fb0);
    expect(list[2]!.blurb).toBe('Sugar dunes');
    // Worlds and places that bring no colour of their own still differ from each other by kind.
    expect(list[3]!.color).not.toBe(list[5]!.color);
  });

  it('only the linked pair has no fixed far end', () => {
    expect(list.filter((d) => d.at === null).map((d) => d.id)).toEqual(['pair']);
    expect(list[2]!.at).toEqual({ x: 1000, y: 0, z: 60, yaw: Math.PI });
    expect(list[6]!.at).toEqual({ x: 0, y: 68, z: -380, yaw: 0 });
  });

  it('never shows the same destination twice', () => {
    const doubled = listDestinations(home, worlds, [...places, { name: 'Junkyard', x: 9, y: 9, z: 9 }]);
    expect(doubled.length).toBe(list.length);
    expect(findDestination(doubled, 'place:Junkyard').at!.x).toBe(150);
  });

  it('falls back to the linked pair for an id it does not know', () => {
    expect(destinationIndex(list, 'world:Candy Wasteland')).toBe(2);
    expect(destinationIndex(list, 'place:Somewhere that was renamed')).toBe(0);
    expect(findDestination(list, '').id).toBe('pair');
    expect(findDestination(list, 'home').name).toBe('Home');
  });

  it('a tap steps round the wheel and wraps at both ends', () => {
    expect(nextDestination(list, 'pair').id).toBe('home');
    expect(nextDestination(list, 'home').id).toBe('world:Candy Wasteland');
    expect(nextDestination(list, 'place:Junkyard').id).toBe('pair');
    expect(nextDestination(list, 'pair', -1).id).toBe('place:Junkyard');
    expect(nextDestination(list, 'unknown').id).toBe('home');
    let id = 'pair';
    for (let i = 0; i < list.length; i++) id = nextDestination(list, id).id;
    expect(id).toBe('pair');
  });

  it('one shot opens both ends for everything but the linked pair', () => {
    expect(opensBothEnds('pair')).toBe(false);
    for (const d of list.slice(1)) expect(opensBothEnds(d.id)).toBe(true);
  });
});

describe('where the far end stands', () => {
  it('has none for the linked pair', () => {
    expect(farEnd(list[0]!, 0)).toBeNull();
  });

  it('keeps two players\' doors to the same place apart, side by side across the way they face', () => {
    for (const d of list.slice(1)) {
      const a = farEnd(d, 0)!, b = farEnd(d, 1)!;
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(2.6, 5);
      expect(a.yaw).toBe(d.at!.yaw);
      expect(a.y).toBe(d.at!.y);
      // The line between them is square to the heading, and the arrival point is half-way.
      const fx = Math.sin(d.at!.yaw), fz = Math.cos(d.at!.yaw);
      expect((b.x - a.x) * fx + (b.z - a.z) * fz).toBeCloseTo(0, 5);
      expect((a.x + b.x) / 2).toBeCloseTo(d.at!.x, 5);
      expect((a.z + b.z) / 2).toBeCloseTo(d.at!.z, 5);
    }
  });

  it('stands right on the spot when only one player owns a gun', () => {
    const d = findDestination(list, 'home');
    expect(farEnd(d, 0, 1)).toEqual({ x: 1, y: 0, z: 2, yaw: 0 });
  });
});

describe('reminding a player that there are other worlds', () => {
  it('speaks up the first time the gun fires as a linked pair, and only then', () => {
    const h = createHints();
    expect(hintOnFire(h, 'world:Candy Wasteland')).toBe(false);
    expect(hintOnFire(h, 'pair')).toBe(true);
    expect(hintOnFire(h, 'pair')).toBe(false);
    expect(hintOnFire(h, 'pair')).toBe(false);
  });

  it('speaks up on every second hop in a row that stays in one world', () => {
    const h = createHints();
    expect(hintOnArrive(h, true, '', '')).toBe(false);
    expect(hintOnArrive(h, true, '', '')).toBe(true);
    expect(hintOnArrive(h, true, '', '')).toBe(false);
    expect(hintOnArrive(h, true, '', '')).toBe(true);
    // Hopping about inside another world counts just the same.
    expect(hintOnArrive(h, true, 'Candy Wasteland', 'Candy Wasteland')).toBe(false);
    expect(hintOnArrive(h, true, 'Candy Wasteland', 'Candy Wasteland')).toBe(true);
  });

  it('starts counting again after a trip that went somewhere else or used a dialled door or a gate', () => {
    const h = createHints();
    expect(hintOnArrive(h, true, '', '')).toBe(false);
    expect(hintOnArrive(h, false, '', 'Candy Wasteland')).toBe(false);
    expect(hintOnArrive(h, true, 'Candy Wasteland', 'Candy Wasteland')).toBe(false);
    expect(hintOnArrive(h, true, 'Candy Wasteland', '')).toBe(false);
    expect(hintOnArrive(h, true, '', '')).toBe(false);
    expect(hintOnArrive(h, false, '', '')).toBe(false);
    expect(hintOnArrive(h, true, '', '')).toBe(false);
    expect(hintOnArrive(h, true, '', '')).toBe(true);
  });
});
