import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/core/rng';
import { ACT_POSES, BAND_TO, BUSK_FROM, BUSK_TO, actKind, actPlaces, audienceOf, audienceSpots, HEAR, makePerformer, nearestAct, onDuty, restPlace, STUCK_SECONDS, tendPerformer, type ActKind, type Performer } from '../../src/sim/acts';
import { createNpc, hurtNpc, runOver, stepNpc } from '../../src/sim/npc';
import { BlockIndex, box } from '../../src/world/blocks';
import { buildCity } from '../../src/world/city';

const dt = 1 / 60, flat = (): number => 0, index = new BlockIndex([]);
const NOON = 0.5, NIGHT = 0.97, LATE_EVENING = 0.95;

/** A performer on a spot at (10, 20) looking along +x, and a way to run the world for a while. */
function setUp(kind: ActKind = 'juggler'): { p: Performer; run: (seconds: number, t: number) => void } {
  const at = { x: 10, z: 20, y: 0, yaw: Math.PI / 2 };
  const n = createNpc('human', at.x, 0, at.z, 0xff7a2a);
  const p = makePerformer(kind, 0, n, at);
  const rng = new Rng(4);
  const run = (seconds: number, t: number): void => { for (let i = 0; i < seconds / dt; i++) { tendPerformer(p, t); stepNpc(n, dt, index, flat, rng, []); } };
  return { p, run };
}

describe('the city square acts', () => {
  it('finds all eight acts on the square, the band on the stage', () => {
    const acts = buildCity().acts.map((s) => [actKind(s.name), s] as const);
    expect(acts.map(([k]) => k).sort()).toEqual(['band', 'caricaturist', 'dancer', 'drummer', 'fiddler', 'juggler', 'mime', 'statue']);
    const band = acts.find(([k]) => k === 'band')![1];
    const players = actPlaces('band', band);
    expect(players).toHaveLength(3);
    for (const q of players) { expect(q.y).toBeCloseTo(1.12); expect(Math.hypot(q.x - band.x, q.z - band.z)).toBeLessThan(3); }
    expect(actKind('Busker')).toBeNull();
  });

  it('performs by day and in the evening and packs up late at night; the band plays on past midnight', () => {
    for (const k of Object.keys(ACT_POSES) as ActKind[]) {
      expect(onDuty(k, NOON), k).toBe(true);
      expect(onDuty(k, BUSK_FROM - 0.01), k).toBe(false);
      expect(onDuty(k, 0.15), k).toBe(false);
    }
    expect(onDuty('juggler', BUSK_TO - 0.01)).toBe(true);
    expect(onDuty('juggler', LATE_EVENING)).toBe(false);
    expect(onDuty('band', LATE_EVENING)).toBe(true);
    expect(onDuty('band', BAND_TO - 0.01)).toBe(true);
    expect(onDuty('band', BAND_TO + 0.01)).toBe(false);
  });

  it('does its act on its spot, facing the crowd, and sits on its case once it has packed up', () => {
    const { p, run } = setUp('fiddler');
    run(0.5, NOON);
    expect(p.state).toBe('act');
    expect(p.npc.pose).toBe('fiddle');
    expect(p.npc.facing).toBeCloseTo(Math.PI / 2);

    run(4, NIGHT);
    const rest = restPlace(p.at);
    expect(p.state).toBe('packed');
    expect(p.npc.pose).toBe('sit');
    expect(Math.hypot(p.npc.body.x - rest.x, p.npc.body.z - rest.z)).toBeLessThan(0.5);

    run(4, NOON);
    expect(p.state).toBe('act');
    expect(Math.hypot(p.npc.body.x - p.at.x, p.npc.body.z - p.at.z)).toBeLessThan(0.5);
  });

  it('flies limp when run over, gets up, walks back to its spot and carries on', () => {
    const { p, run } = setUp('juggler');
    run(0.5, NOON);
    expect(runOver(p.npc, 0, 1, 18)).toBe('thrown');
    run(0.3, NOON);
    expect(p.state).toBe('down');
    expect(p.npc.pose).toBe('limp');
    expect(Math.hypot(p.npc.body.x - p.at.x, p.npc.body.z - p.at.z)).toBeGreaterThan(1);
    // Lies a few seconds, then walks the few metres home.
    let back = -1;
    for (let s = 0; s < 30 && back < 0; s += 0.5) { run(0.5, NOON); if (p.state === 'act') back = s; }
    expect(back).toBeGreaterThan(0);
    expect(p.npc.pose).toBe('juggle');
    expect(Math.hypot(p.npc.body.x - p.at.x, p.npc.body.z - p.at.z)).toBeLessThan(0.5);
  });

  it('comes back to its own spot when it is shot down, not to wherever it fell', () => {
    const { p, run } = setUp('mime');
    run(0.5, NOON);
    p.npc.body.x += 6;
    expect(hurtNpc(p.npc, 999)).toBe(true);
    p.npc.respawn = 0.1;
    run(1, NOON);
    expect(p.state).toBe('act');
    expect(Math.hypot(p.npc.body.x - p.at.x, p.npc.body.z - p.at.z)).toBeLessThan(0.5);
  });

  it('sits its case down beside its spot when something stands behind it', () => {
    const at = { x: 0, z: 0, y: 0, yaw: 0 };
    const behind = restPlace(at);
    expect(behind.x).toBeCloseTo(0);
    expect(behind.z).toBeCloseTo(-1.5);
    const beside = restPlace(at, (_x, z) => z > -1);
    expect(Math.hypot(beside.x, beside.z)).toBeCloseTo(1.5);
    expect(beside.z).toBeGreaterThan(-1);
  });

  it('keeps a few watching places in front of each act, every one looking at the performer', () => {
    for (const s of buildCity().acts) {
      const k = actKind(s.name)!, spots = audienceSpots(k, s);
      expect(spots.length).toBeGreaterThanOrEqual(3);
      for (const a of spots) {
        expect(audienceOf(a.name)).toBe(k);
        const d = Math.hypot(a.x - s.x, a.z - s.z);
        expect(d).toBeGreaterThan(2.5);
        // Facing the act: a step forward is a step closer.
        expect(Math.hypot(a.x + Math.sin(a.yaw) - s.x, a.z + Math.cos(a.yaw) - s.z)).toBeLessThan(d);
      }
    }
  });

  describe('on the stage', () => {
    // The city's stage: a block 1 m deep standing on the paving, its top at 1.12.
    const stage = new BlockIndex([box(0, 0.62, 0, 10, 1, 6, 0)]);
    const band = (): { p: Performer; run: (seconds: number) => void } => {
      const at = { x: 0, z: 1, y: 1.12, yaw: Math.PI };
      const n = createNpc('human', at.x, 1.2, at.z, 0xd8344f);
      const p = makePerformer('band', 1, n, at, restPlace(at));
      const rng = new Rng(9);
      return { p, run: (seconds) => { for (let i = 0; i < seconds / dt; i++) { tendPerformer(p, NOON, dt); stepNpc(n, dt, stage, flat, rng, []); } } };
    };
    const onIt = (p: Performer): boolean => p.state === 'act' && Math.abs(p.npc.body.y - 1.12) < 0.2 && Math.hypot(p.npc.body.x - p.at.x, p.npc.body.z - p.at.z) < 0.5;

    it('plays on the stage, not in it', () => {
      const { p, run } = band();
      run(1);
      expect(onIt(p)).toBe(true);
    });

    it('a band player shot dead comes back on the stage, not inside it', () => {
      const { p, run } = band();
      run(1);
      expect(hurtNpc(p.npc, 999)).toBe(true);
      p.npc.respawn = 0.1;
      run(2);
      expect(onIt(p), `at y ${p.npc.body.y.toFixed(2)}`).toBe(true);
    });

    it('a band player thrown off the stage gets back up on it and plays on', () => {
      const { p, run } = band();
      run(1);
      expect(runOver(p.npc, 0, -1, 16)).toBe('thrown');
      // Watch it fly: it comes down off the front of the stage, on the paving.
      let low = Infinity;
      run(0.05);
      for (let i = 0; i < 60 && p.state === "down"; i++) { run(0.25); if (p.npc.rag?.rest) low = Math.min(low, p.npc.body.y); }
      expect(low, 'lay on the paving below the stage').toBeLessThan(0.6);
      let back = false;
      for (let s = 0; s < 20 && !back; s += 0.5) { run(0.5); back = onIt(p); }
      expect(back, `ended at ${p.npc.body.x.toFixed(1)}, ${p.npc.body.y.toFixed(2)}, ${p.npc.body.z.toFixed(1)}, ${p.state}`).toBe(true);
    });

    it('one that cannot get any nearer for a few seconds is put back on its place', () => {
      const { p, run } = band();
      run(1);
      // Stood in front of the stage, walking into its front: no way up.
      p.state = 'walk'; p.npc.body.x = 0; p.npc.body.z = -3.4; p.npc.body.y = 0;
      run(STUCK_SECONDS + 2);
      expect(onIt(p)).toBe(true);
    });
  });
});


describe('who says the line', () => {
  const places = buildCity().acts.flatMap((s) => actPlaces(actKind(s.name)!, s).map((at) => ({ kind: actKind(s.name)!, ...at })));
  const kindHeard = (h: { x: number; y: number; z: number; riding?: unknown }): ActKind | undefined => places[nearestAct(places, [h])]?.kind;

  it('a hero by the juggler hears the juggler, not the band on the stage behind it', () => {
    const j = places.find((p) => p.kind === 'juggler')!, band = places.find((p) => p.kind === 'band')!;
    const d = Math.hypot(band.x - j.x, band.z - j.z);
    expect(d).toBeLessThan(HEAR); // the stage's corner player is in earshot of the juggler's spot
    const h = { x: j.x + ((band.x - j.x) / d) * 1.5, y: j.y + 0.9, z: j.z + ((band.z - j.z) / d) * 1.5 };
    expect(kindHeard(h)).toBe('juggler');
  });

  it('every act can be heard by walking up to it, and nobody far away', () => {
    for (const p of places) expect(kindHeard({ x: p.x + Math.sin(p.yaw) * 1.2, y: p.y + 0.9, z: p.z + Math.cos(p.yaw) * 1.2 })).toBe(p.kind);
    const far = places[0]!;
    expect(nearestAct(places, [{ x: far.x + 40, y: far.y, z: far.z }])).toBe(-1);
    expect(nearestAct(places, [{ x: far.x, y: far.y, z: far.z, riding: {} }])).toBe(-1);
    expect(nearestAct(places.map(() => null), [{ x: far.x, y: far.y, z: far.z }])).toBe(-1);
  });
});
