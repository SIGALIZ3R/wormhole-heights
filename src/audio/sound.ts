/**
 * Everything you hear is synthesised here, no samples: an original score (one minor-key theme, stated
 * in town and varied per area, plus a waltz of its own for the wizard academy) played by a look-ahead
 * sequencer, a bed of ambience per area, layered effects and vehicle engines.
 * Signal path: voices -> music bus (tone, trip filter, trip wobble, glue compressor) -> mix compressor -> master volume -> limiter,
 * with a shared feedback delay and a generated-impulse reverb as sends. Ambience joins at the trip filter,
 * so item effects bend it too; interface clicks go straight to the master.
 */
import { Rng } from '../core/rng';

export type Mood = 'town' | 'lab' | 'castle' | 'candy' | 'mall' | 'moon' | 'flight';
export type Sfx = 'jump' | 'land' | 'zap' | 'goo' | 'freeze' | 'shrink' | 'portal' | 'warp' | 'pickup' | 'gulp' | 'hurt' | 'smash' | 'win' | 'swap' | 'pop' | 'enter'
  | 'boom' | 'pop2' | 'splat' | 'clank' | 'whoosh' | 'honk' | 'hit' | 'kill' | 'ui' | 'wheel' | 'sparkle' | 'thud' | 'door' | 'scream' | 'bell' | 'siren' | 'airhorn' | 'jingle' | 'skid';
export type Ride = 'car' | 'board' | 'glorp' | 'saucer' | 'broom';

/** Other modules name effects loosely: the likeliest near misses land on the real thing, anything else is silence. */
const ALIAS = new Map<string, Sfx>(Object.entries({
  explode: 'boom', explosion: 'boom', blast: 'boom', burst: 'pop2', splash: 'splat', squish: 'splat', metal: 'clank', swoosh: 'whoosh', horn: 'honk',
  impact: 'hit', sting: 'kill', click: 'ui', select: 'ui', tick: 'ui', open: 'wheel', magic: 'sparkle', fall: 'thud', toll: 'bell', shop: 'door', screech: 'skid', yelp: 'scream', panic: 'scream',
}));

/** Every mood shares one tempo, so a change of area can cross over on the bar line. */
const STEP = 60 / 108 / 4; // one sixteenth
const MAX_VOICES = 40;
/** The score may use every voice; effects stop a little short of the cap and ambience well short, so a firefight thins itself out before it costs the band its bass note. */
const FX_VOICES = 36, AIR_VOICES = 28;
/** The same effect asked for twice within this many seconds plays once: a blast that pops six things is still one bang. */
const REPEAT = 0.045;
/** Bus levels on the far side of the glue compressor's make-up gain: the score, and the ambience under it. */
const MUSIC = 0.42, AMBIENCE = 0.5;

interface Song {
  root: number; // midi note of the tonic (pad register); bass sits an octave below, lead an octave above
  chords: number[][]; // one per bar, [bass, ...pad notes] in semitones from the tonic; the phrase is this long
  lead: Map<number, [number, number]>; // sixteenth within the phrase -> [semitones above the lead tonic, length]
  steps?: number; // sixteenths in a bar when it is not 16 (the waltz has 18: three slow beats of six)
  kick: string; snare: string; hat: string; // one char per step: x hit, o open hat
  bass: string; // one char per step: r root, o octave, _ hold
  bassCut: number;
  bassVol?: number; // a bowed bass holding whole bars needs far less than a plucked one
  drum: number; // drum level
  rim?: boolean; // snare is a dry rim click
  swing?: number; // off-beat sixteenths land this fraction of a step late
  arp: [mode: 0 | 1 | 2, every: number, vol: number]; // 0 never, 1 on varied passes, 2 always
  roll?: number[]; // the arpeggio's figure as chord-tone indices (past the top of the chord it climbs an octave); without one it cycles upward
  pluck?: number; // the arpeggio is a plucked string ringing this many seconds, instead of a blip
  voice: [a: OscillatorType, b: OscillatorType, cutoff: number, glide: number, vibHz: number, vibCents: number, vol: number, pluck: 0 | 1];
  keys?: [ratio: number, index: number, ring: number, vol: number, under: number]; // lead notes are also struck on an FM instrument: its tuning, seconds of ring past the note, level, and the level of a second voice under long notes
  comp?: [pattern: string, vol: number]; // the top of each chord stabbed on an electric piano, one char per step, looping (two bars in town)
  pad: [cutoff: number, vol: number, attack?: number];
  rev: number; // reverb return
  hp: number; // high-pass on the whole mix (the mall plays through ceiling speakers)
}

/** Lead lines are written as flat triplets: start sixteenth, semitone, length. */
const line = (n: number[]): Map<number, [number, number]> => {
  const m = new Map<number, [number, number]>();
  for (let i = 0; i < n.length; i += 3) m.set(n[i]!, [n[i + 1]!, n[i + 2]!]);
  return m;
};

// A chord listed twice is one array, so the pad holds through instead of retriggering.
const M1 = [0, 4, 7, 11], M2 = [9, 0, 4, 9], M3 = [8, 0, 3, 7], M4 = [10, 2, 5, 10];
const W1 = [0, -5, 0, 3, 7], W5 = [-5, -5, -1, 2, 7];

const SONGS: Record<Mood, Song> = {
  // The theme: fifth, octave, minor third, then a fall onto a raised fourth. D minor, 16 bars (A, then a lifting B).
  // Scored for electric piano over a soft reed, strings, plucked strings and a kit; the two odd notes that end each half sit on altered dominants.
  town: {
    root: 50,
    chords: [[0, 0, 7, 10, 15], [8, 0, 3, 8, 10], [5, 0, 3, 5, 8], [7, -1, 2, 5, 7], [0, 0, 3, 7, 10], [3, -2, 3, 7, 14], [2, 0, 2, 5, 8], [7, -1, 1, 5, 8],
      [8, 0, 3, 8], [10, -2, 2, 5, 12], [0, 0, 7, 10, 15], [3, 0, 3, 7, 10], [5, 0, 3, 5, 8], [1, 1, 5, 8, 13], [7, 0, 2, 5, 7], [7, -1, 1, 5, 7]],
    lead: line([0, 7, 6, 6, 12, 2, 8, 15, 8, 16, 14, 6, 22, 12, 2, 24, 8, 8, 32, 5, 4, 36, 8, 4, 40, 12, 4, 44, 10, 2, 46, 8, 2, 48, 7, 10, 58, 11, 2, 60, 14, 4,
      64, 7, 6, 70, 12, 2, 72, 15, 4, 76, 19, 4, 80, 17, 6, 86, 15, 2, 88, 10, 8, 96, 14, 4, 100, 17, 4, 104, 15, 4, 108, 14, 4, 112, 13, 12,
      128, 15, 6, 134, 17, 2, 136, 20, 8, 144, 19, 6, 150, 17, 2, 152, 14, 8, 160, 15, 4, 164, 14, 2, 166, 12, 2, 168, 7, 8, 176, 10, 4, 180, 12, 4, 184, 15, 8,
      192, 17, 6, 198, 15, 2, 200, 12, 4, 204, 10, 4, 208, 13, 8, 216, 8, 4, 220, 10, 4, 224, 12, 12, 236, 14, 4, 240, 13, 8]),
    kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.o.', bass: 'r__r..r_o_r__r_o', bassCut: 900,
    drum: 0.8, swing: 0.12, arp: [1, 2, 0.05], pluck: 0.5, voice: ['triangle', 'sawtooth', 2400, 0.012, 5.2, 7, 0.065, 0],
    keys: [1, 2, 0.3, 0.17, 0.45], comp: ['x.....x...............x...x.....', 0.045], pad: [1300, 0.034], rev: 0.55, hp: 20,
  },
  // The same three notes stretched thin over a pedal, with chromatic-mediant chords and a ticking pulse: vibraphone, a glass chord blooming on each bar.
  lab: {
    root: 52,
    chords: [[0, 0, 3, 7, 14], [0, 0, 3, 8, 10], [0, 1, 5, 8], [0, 0, 3, 7, 10], [8, -1, 3, 8], [6, 1, 6, 10], [5, 0, 3, 5, 8], [7, -1, 2, 5, 7]],
    lead: line([4, 7, 8, 24, 12, 8, 32, 13, 12, 52, 15, 4, 56, 12, 8, 64, 15, 10, 74, 11, 6, 82, 10, 10, 96, 12, 6, 102, 8, 2, 104, 5, 8, 112, 14, 4, 116, 11, 10]),
    kick: 'x.........x.....', snare: '................', hat: 'x...x...x...x.x.', bass: 'r..r..r.r..r..r.', bassCut: 420,
    drum: 0.55, arp: [2, 2, 0.024], pluck: 0.4, voice: ['sine', 'triangle', 1400, 0.02, 4.5, 10, 0.05, 0],
    keys: [4, 0.9, 1, 0.11, 0.4], comp: ['x...............', 0.03], pad: [800, 0.036], rev: 0.8, hp: 20,
  },
  // The academy's own tune, nothing to do with the town theme: a slow waltz in G minor that keeps reaching up a sixth
  // (1 to b6, falling to 5), over a major IV, a flat II and a minor flat VI. Celesta, a rolling harp, low strings.
  castle: {
    root: 55, steps: 18,
    chords: [W1, W1, [8, -4, 3, 7, 12], [9, -3, 0, 5, 9], [-5, -2, 3, 7, 10], [1, 1, 5, 8, 12], [5, 0, 5, 8, 14], W5,
      [3, -2, 3, 7, 10], [2, -2, 2, 7, 10], W1, [8, -4, -1, 3, 8], [5, 0, 3, 5, 8], [1, -4, 1, 5, 8], [-5, -5, 0, 2, 7], W5],
    lead: line([6, 12, 6, 12, 20, 6, 18, 19, 12, 30, 15, 6, 42, 12, 6, 48, 19, 6, 54, 17, 12, 66, 14, 6, 78, 15, 6, 84, 22, 6, 90, 20, 12, 102, 17, 6,
      108, 19, 3, 111, 17, 3, 114, 14, 6, 120, 12, 6, 126, 11, 18,
      144, 19, 6, 150, 22, 12, 162, 26, 6, 168, 22, 12, 180, 24, 6, 186, 19, 12, 198, 15, 6, 204, 23, 12, 216, 20, 6, 222, 19, 6, 228, 17, 6,
      234, 17, 3, 237, 20, 3, 240, 25, 12, 252, 24, 18, 270, 23, 6, 276, 19, 6, 282, 14, 6]),
    kick: 'x.................', snare: '..................', hat: '......x.....x.....', bass: 'r_________________', bassCut: 300, bassVol: 0.55,
    drum: 0.3, arp: [2, 3, 0.07], roll: [0, 1, 2, 3, 5, 2], pluck: 1.6, voice: ['sine', 'sine', 1200, 0.05, 4, 0, 0, 0],
    keys: [4, 1.5, 1.2, 0.12, 0.35], pad: [1100, 0.05, 0.5], rev: 1.1, hp: 20,
  },
  // The theme turned major on a music box, over a borrowed minor fourth, an augmented chord and a wrong last bar.
  candy: {
    root: 55,
    chords: [[0, 0, 4, 7], [0, 2, 6, 9], [5, 0, 5, 8], [0, 0, 4, 7], [9, 0, 4, 9], [8, 0, 4, 8], [2, 0, 2, 5, 9], [1, -1, 1, 5]],
    lead: line([0, 7, 2, 2, 12, 2, 4, 16, 4, 8, 14, 2, 10, 12, 2, 12, 11, 4, 16, 14, 2, 18, 18, 2, 20, 21, 4, 24, 18, 4, 28, 14, 4, 32, 15, 4, 36, 12, 2, 38, 15, 2, 40, 17, 4, 44, 15, 4,
      48, 16, 6, 54, 14, 2, 56, 12, 8, 64, 7, 2, 66, 12, 2, 68, 16, 4, 72, 19, 4, 76, 16, 4, 80, 20, 6, 86, 19, 2, 88, 16, 8,
      96, 17, 2, 98, 14, 2, 100, 12, 2, 102, 9, 2, 104, 14, 4, 108, 12, 4, 112, 13, 4, 116, 17, 4, 120, 18, 6]),
    kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', bass: 'r_..o_..r_..o_r_', bassCut: 700,
    drum: 0.5, arp: [1, 2, 0.03], voice: ['sine', 'triangle', 4200, 0.008, 1.1, 24, 0.13, 1], pad: [1700, 0.022], rev: 0.55, hp: 20,
  },
  // Major sevenths that never resolve, a lazy mallet tune and a rim click, all squeezed through small speakers.
  mall: {
    root: 48,
    chords: [[0, 4, 7, 11], [9, 4, 7, 12], [2, 5, 9, 12], [7, 2, 5, 11], [8, 0, 3, 7], [1, 0, 5, 8], [2, 5, 9, 12], [7, 0, 5, 7]],
    lead: line([2, 7, 4, 6, 12, 2, 8, 16, 6, 18, 14, 4, 22, 12, 2, 24, 9, 6, 34, 12, 2, 36, 14, 2, 38, 17, 4, 44, 16, 4, 48, 14, 10,
      66, 15, 4, 70, 19, 2, 72, 24, 6, 82, 20, 4, 86, 17, 2, 88, 12, 6, 98, 9, 2, 100, 12, 2, 102, 14, 2, 104, 17, 6, 114, 14, 10]),
    kick: 'x..x..x...x.x...', snare: '...x..x...x.x...', hat: 'x.x.x.x.x.x.x.x.', bass: 'r__r..o_r__r..r_', bassCut: 500,
    drum: 0.4, rim: true, arp: [0, 2, 0], voice: ['sine', 'sine', 1800, 0.02, 6.5, 8, 0.14, 1], pad: [1500, 0.03], rev: 0.9, hp: 340,
  },
  // No pulse to speak of: a heartbeat, two-bar chords, the theme's three notes reaching a sharp fourth, sparks on top.
  moon: {
    root: 53,
    chords: [M1, M1, M2, M2, M3, M3, M4, M4],
    lead: line([4, 7, 10, 18, 12, 4, 22, 18, 10, 36, 16, 12, 52, 14, 4, 56, 9, 8, 68, 15, 10, 82, 19, 4, 86, 20, 10, 100, 17, 6, 106, 14, 6, 116, 12, 10]),
    kick: 'x...............', snare: '................', hat: '................', bass: 'r_______________', bassCut: 260,
    drum: 0.45, arp: [2, 3, 0.03], voice: ['sine', 'triangle', 1800, 0.22, 4.2, 26, 0.09, 0], pad: [1000, 0.04], rev: 1.3, hp: 20,
  },
  // The theme in double time, climbing through the relative major over four on the floor and an octave bass.
  flight: {
    root: 50,
    chords: [[8, 0, 3, 8], [10, 2, 5, 10], [0, 0, 3, 7], [3, 3, 7, 10], [8, 0, 3, 8], [10, 2, 5, 10], [7, 0, 3, 7], [7, -1, 2, 7]],
    lead: line([0, 7, 3, 3, 12, 3, 6, 15, 10, 16, 10, 3, 19, 14, 3, 22, 17, 10, 32, 19, 6, 38, 17, 2, 40, 15, 4, 44, 17, 4, 48, 19, 12, 60, 22, 4,
      64, 24, 6, 70, 22, 2, 72, 20, 8, 80, 22, 6, 86, 19, 2, 88, 17, 4, 92, 19, 4, 96, 24, 8, 104, 27, 8, 112, 25, 12]),
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: 'x.xox.xox.xox.xo', bass: 'r.rororor.rororo', bassCut: 1100,
    drum: 1, arp: [2, 1, 0.026], voice: ['sawtooth', 'sawtooth', 3200, 0.04, 6, 12, 0.095, 0], pad: [1900, 0.028], rev: 0.6, hp: 20,
  },
};

/**
 * The air of each place, under the music: a rumble (low-pass Hz, level), a band of hiss (centre Hz, Q, level), a mains hum (Hz, level)
 * and how hard the wind gusts (0..1). The hums sit on a note of the area's key, near enough to 60 or 120 Hz to read as electrics: a drone that is out of tune with the score grates.
 */
const BEDS: Record<Mood, [number, number, number, number, number, number, number, number]> = {
  town: [240, 0.3, 4200, 0.7, 0.012, 60, 0, 0.35], // traffic a few streets off, leaves
  lab: [130, 0.22, 2300, 2, 0.02, 61.74, 0.03, 0.05], // machines idling, a fan
  castle: [420, 0.24, 1300, 7, 0.07, 60, 0, 0.8], // wind round the towers, whistling in a gap
  candy: [300, 0.08, 7200, 1.2, 0.02, 60, 0, 0.5], // fizz
  mall: [280, 0.26, 800, 0.9, 0.04, 98, 0.012, 0.3], // air handling, far voices, strip lights
  moon: [90, 0.4, 5200, 4, 0.01, 65.41, 0.03, 0.6], // nothing out there: the suit's own noises
  flight: [650, 0.2, 2400, 1, 0.03, 60, 0, 0.5], // slipstream
};

/** Per ride: oscillator shapes, base pitch, second-oscillator ratio, pitch rise with speed, tremolo rate (base, rise) and depth, filter (base, rise), wind (base, rise), level; then the filter's shape and Q and how loud the oscillators are going into it. */
const ENGINES: Record<Ride, [OscillatorType, OscillatorType, number, number, number, number, number, number, number, number, number, number, number, BiquadFilterType, number, number]> = {
  car: ['sawtooth', 'square', 46, 0.5, 1.6, 13, 34, 0.45, 320, 1900, 0.015, 0.05, 0.085, 'lowpass', 1.5, 1], // chugging four-banger
  board: ['sine', 'triangle', 170, 1.5, 0.6, 6, 4, 0.12, 1200, 2200, 0.03, 0.14, 0.05, 'lowpass', 1.5, 1], // airy fifth with wind
  glorp: ['sine', 'triangle', 62, 1.51, 0.4, 3, 6, 0.9, 480, 420, 0.02, 0.02, 0.045, 'lowpass', 1.5, 1], // wet purr
  saucer: ['sine', 'sine', 108, 2.02, 0.5, 3, 9, 0.7, 2600, 800, 0.008, 0.02, 0.06, 'lowpass', 1.5, 1], // beating wobble
  // Mostly air: wind through a narrow band that climbs with speed, two faint sines riding the same pitch a hair apart, so their beating and the flutter both quicken.
  broom: ['sine', 'sine', 760, 1.007, 1.18, 6, 11, 0.3, 760, 900, 5, 1, 0.1, 'bandpass', 5, 0.18],
};

const hz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

interface ToneOpts { to?: number; cut?: number; cutTo?: number; sus?: number }
interface Rig { a: OscillatorNode; b: OscillatorNode; lfo: OscillatorNode; depth: GainNode; tone: GainNode; wind: GainNode; filt: BiquadFilterNode; gain: GainNode }
interface Bed { lo: BiquadFilterNode; loVol: GainNode; hi: BiquadFilterNode; hiVol: GainNode; hum: OscillatorNode; hum2: OscillatorNode; humVol: GainNode; gustLo: GainNode; gustHi: GainNode }

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private mus!: GainNode; // dry music
  private amb!: GainNode; // music with reverb
  private echo!: GainNode; // music with delay and reverb
  private fx!: GainNode; // effects
  private fxWet!: GainNode; // effects with delay and more reverb
  private dry!: GainNode; // interface sounds: no room, not squeezed with the mix
  private atm!: GainNode; // ambience
  private atmWet!: GainNode; // ambience heard from far away
  private bed!: Bed;
  private air!: BiquadFilterNode;
  private trip!: BiquadFilterNode;
  private wobLfo!: OscillatorNode;
  private wobDepth!: GainNode;
  private revRet!: GainNode;
  private noiseBuf!: AudioBuffer;
  private crackBuf!: AudioBuffer;
  private leadA!: OscillatorNode;
  private leadB!: OscillatorNode;
  private leadFilt!: BiquadFilterNode;
  private leadGain!: GainNode;
  private vib!: OscillatorNode;
  private vibDepth!: GainNode;
  private padFilt!: BiquadFilterNode;
  private padPan: StereoPannerNode[] = [];
  private padNow: { oscs: OscillatorNode[]; gains: GainNode[] } | null = null;
  private padChord: number[] | null = null;
  private rig: Rig | null = null;
  private rigKind: Ride | null = null;
  private mood: Mood = 'lab';
  private pending: Mood = 'lab';
  private prev: Mood | null = null;
  private step = 0;
  private bar = 0;
  private nextTime = 0;
  private timer = 0;
  private live = 0;
  private cap = MAX_VOICES;
  private warp = 0;
  private quiet = false;
  private rng = new Rng(0x50d4);
  private last = new Map<string, number>();
  private honks = 0;
  private screams = 0;
  volume = 0.7;
  musicOn = true;

  /** Browsers only allow sound after a click or key press: call this from one. */
  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const gain = (v: number, ...to: (AudioNode | AudioParam)[]): GainNode => { const g = ctx.createGain(); g.gain.value = v; to.forEach((n) => g.connect(n as AudioNode)); return g; };
    const biquad = (type: BiquadFilterType, f: number, to: AudioNode): BiquadFilterNode => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.connect(to); return b; };
    const osc = (f: number, to: AudioNode): OscillatorNode => { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(to); o.start(); return o; };

    const limit = ctx.createDynamicsCompressor(); // last in line, after the volume: nothing may reach the speakers over full scale
    limit.threshold.value = -1.5; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.001; limit.release.value = 0.08;
    limit.connect(ctx.destination);
    this.master = gain(this.volume, limit);
    this.dry = gain(0.9, this.master);
    const comp = ctx.createDynamicsCompressor(); // catches whatever the effects pile on top of the score
    comp.threshold.value = -18; comp.knee.value = 14; comp.ratio.value = 3; comp.attack.value = 0.008; comp.release.value = 0.25;
    comp.connect(this.master);

    // Music bus: tone high-pass -> trip low-pass -> trip wobble (a modulated delay bends the pitch of everything) -> glue.
    // The glue is slow and shallow: it lets drum hits through and leans on the sustained parts, which is what makes the layers sit as one band.
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -24; glue.knee.value = 12; glue.ratio.value = 2; glue.attack.value = 0.03; glue.release.value = 0.3;
    glue.connect(gain(MUSIC, comp));
    const wob = ctx.createDelay(0.1);
    wob.delayTime.value = 0.02;
    wob.connect(glue);
    this.wobDepth = gain(0, wob.delayTime);
    this.wobLfo = osc(0.5, this.wobDepth);
    this.trip = biquad('lowpass', 16000, wob);
    this.air = biquad('highpass', 20, this.trip);
    this.mus = gain(1, this.air);

    // Sends: a dotted-eighth feedback delay with a dark loop, and a reverb whose impulse is shaped noise.
    const delay = ctx.createDelay(1);
    delay.delayTime.value = STEP * 3;
    const loop = biquad('lowpass', 2400, this.mus);
    delay.connect(loop);
    loop.connect(gain(0.36, delay));
    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(2.6);
    this.revRet = gain(0.6, this.mus);
    reverb.connect(this.revRet);
    this.amb = gain(1, this.mus, gain(0.3, reverb));
    this.echo = gain(1, this.mus, gain(0.3, delay), gain(0.25, reverb));
    this.fx = gain(0.8, comp, gain(0.16, reverb));
    this.fxWet = gain(1, this.fx, gain(0.3, delay), gain(0.3, reverb));
    this.atm = gain(AMBIENCE, this.trip);
    this.atmWet = gain(1, this.atm, gain(0.5, reverb));

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Debris, sparks and static: silence with a few dozen tiny bursts a second scattered through it.
    this.crackBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const c = this.crackBuf.getChannelData(0);
    for (let i = 0, a = 0; i < c.length; i++) {
      if (Math.random() < 0.0006) a = 0.4 + 0.6 * Math.random();
      c[i] = a * (Math.random() * 2 - 1);
      a *= 0.992;
    }

    // The lead is one analog-style voice that slides between notes; its vibrato swells in after each attack.
    this.leadGain = gain(0, this.echo);
    this.leadFilt = biquad('lowpass', 2000, this.leadGain);
    this.leadFilt.Q.value = 2.5;
    this.leadA = osc(220, this.leadFilt);
    this.leadB = osc(220, this.leadFilt);
    this.leadB.detune.value = 9;
    this.vibDepth = gain(0, this.leadA.detune, this.leadB.detune);
    this.vib = osc(5.5, this.vibDepth);
    // Pads: detuned saw pairs split left and right through one shared filter.
    this.padFilt = biquad('lowpass', 1200, this.amb);
    this.padPan = [-0.6, 0.6].map((p) => { const n = ctx.createStereoPanner(); n.pan.value = p; n.connect(this.padFilt); return n; });

    // Ambience bed: two loops of noise and a hum that are retuned per mood and breathe with two slow, unrelated LFOs.
    const loVol = gain(0, this.atm), hiVol = gain(0, this.atm), humVol = gain(0, this.atm);
    const lo = biquad('lowpass', 200, loVol), hi = biquad('bandpass', 3000, hiVol);
    [lo, hi].forEach((f) => { const n = ctx.createBufferSource(); n.buffer = this.noiseBuf; n.loop = true; n.connect(f); n.start(0, Math.random() * 2); });
    const hum = osc(100, humVol), hum2 = osc(200, gain(0.35, humVol));
    hum.type = 'triangle';
    const gustLo = gain(0, loVol.gain), gustHi = gain(0, hiVol.gain);
    [0.11, 0.29].forEach((f) => osc(f, gain(0.5, gustLo, gustHi)));
    this.bed = { lo, loVol, hi, hiVol, hum, hum2, humVol, gustLo, gustHi };

    this.mood = this.pending;
    this.applyMood(ctx.currentTime);
    this.nextTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 50);
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
  }

  /** The new area's music and ambience take over at the next bar line. */
  setMood(m: Mood): void { if (Object.hasOwn(SONGS, m)) this.pending = m; }

  /** Item effects bend the music: `muffle` 0..1 closes the filter, `warp` 0..1 makes the whole mix seasick. */
  setTrip(muffle: number, warp: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.warp = warp;
    this.trip.frequency.setTargetAtTime(16000 * Math.pow(0.05, muffle), t, 0.2);
    this.wobDepth.gain.setTargetAtTime(warp * 0.004, t, 0.3);
    this.wobLfo.frequency.setTargetAtTime(0.5 + warp * 0.8, t, 0.3);
    this.vib.frequency.setTargetAtTime(SONGS[this.mood].voice[4] * (1 - warp * 0.4), t, 0.2);
  }

  private applyMood(t: number): void {
    const s = SONGS[this.mood], b = this.bed, [loHz, loVol, hiHz, hiQ, hiVol, humHz, humVol, gust] = BEDS[this.mood];
    this.leadA.type = s.voice[0]; this.leadB.type = s.voice[1];
    this.leadFilt.frequency.setTargetAtTime(s.voice[2], t, 0.1);
    this.vib.frequency.setTargetAtTime(s.voice[4] * (1 - this.warp * 0.4), t, 0.1);
    this.padFilt.frequency.setTargetAtTime(s.pad[0], t, 0.3);
    this.revRet.gain.setTargetAtTime(s.rev, t, 0.3);
    this.air.frequency.setTargetAtTime(s.hp, t, 0.3);
    // The air changes more slowly than the band: you hear yourself walk out of one place and into the next.
    const to = (p: AudioParam, v: number): void => { p.setTargetAtTime(v, t, 0.9); };
    to(b.lo.frequency, loHz); to(b.loVol.gain, loVol); to(b.gustLo.gain, loVol * gust);
    to(b.hi.frequency, hiHz); to(b.hi.Q, hiQ); to(b.hiVol.gain, hiVol); to(b.gustHi.gain, hiVol * gust);
    to(b.hum.frequency, humHz); to(b.hum2.frequency, humHz * 2.007); to(b.humVol.gain, humVol);
    this.hush(t);
  }

  /** Lets the sustained voices (lead, pad) die away. */
  private hush(t: number): void {
    this.leadGain.gain.setTargetAtTime(0, t, 0.04);
    this.padOff(t);
  }

  private padOff(t: number): void {
    this.padNow?.gains.forEach((g) => g.gain.setTargetAtTime(0, t, 0.35));
    this.padNow?.oscs.forEach((o) => o.stop(t + 2));
    this.padNow = this.padChord = null;
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    if (this.nextTime < ctx.currentTime - 0.1) this.nextTime = ctx.currentTime + 0.05; // a throttled tab: skip, do not burst
    while (this.nextTime < ctx.currentTime + 0.2) {
      const t = this.nextTime, i = this.step;
      if (i === 0) {
        this.prev = this.pending !== this.mood ? this.mood : null;
        if (this.prev) { this.mood = this.pending; this.bar = 0; this.applyMood(t); }
      }
      const s = SONGS[this.mood], n = s.steps ?? 16;
      if (this.musicOn) {
        // Crossfade: the old area's drums fade through the first bar of the new arrangement.
        this.quiet = false;
        this.playStep(s, t, i, this.prev ? 0.4 + (0.6 * i) / (n - 1) : 1);
        if (this.prev) this.drums(SONGS[this.prev], t, i, 1 - (i + 1) / n, 0);
      } else if (!this.quiet) { this.quiet = true; this.hush(t); }
      this.stray(t);
      if (++this.step >= n) { this.step = 0; this.bar++; }
      this.nextTime += STEP;
    }
  }

  /**
   * One sixteenth of one arrangement. Odd passes through a phrase rest the lead for a half and bring the arpeggio in.
   * Nothing is played dead on the grid or at a fixed loudness: every part gets its own few milliseconds and its own touch.
   */
  private playStep(s: Song, t: number, i: number, lv: number): void {
    const steps = s.steps ?? 16, len = s.chords.length, bar = this.bar % len, vary = Math.floor(this.bar / len) % 2 === 1, ch = s.chords[bar]!, R = this.rng;
    const on = t + (i & 1 ? (s.swing ?? 0) * STEP : 0);
    this.drums(s, on, i, lv, bar === len - 1 && i >= 12 && !s.rim && s.snare.includes('x') ? (i - 10) / 5 : 0);

    const b = s.bass[i];
    if (b === 'r' || b === 'o') {
      let n = 1;
      while (i + n < steps && s.bass[i + n] === '_') n++;
      const f = hz(s.root - 12 + (ch[0]! > 7 ? ch[0]! - 12 : ch[0]!) + (b === 'o' ? 12 : 0)), v = (b === 'o' ? 0.8 : 1) * R.range(0.88, 1.08) * lv * (s.bassVol ?? 1), d = n * STEP * 0.95;
      this.tone('sawtooth', f, on, d, 0.15 * v, this.mus, { cut: s.bassCut, cutTo: s.bassCut * 0.35, sus: 0.6 });
    }

    if (ch !== this.padChord) this.pad(s, ch, t);

    const n = s.lead.get(bar * steps + i);
    if (n && !(vary && bar < len / 2)) {
      const note = s.root + 12 + n[0], f = hz(note), dur = n[1] * STEP, at = on + R.range(0, 0.009), vel = R.range(0.84, 1.08) * (i ? 1 : 1.08);
      const [, , , glide, , cents, vol, pluck] = s.voice, g = this.leadGain.gain, depth = cents + this.warp * 50;
      this.leadA.frequency.setTargetAtTime(f, at, glide);
      this.leadB.frequency.setTargetAtTime(f, at, glide);
      this.vibDepth.gain.setTargetAtTime(depth * 0.15, at, 0.01);
      this.vibDepth.gain.setTargetAtTime(depth, at + 0.14, 0.16);
      g.setTargetAtTime(vol * vel, at, s.keys ? 0.03 : 0.012);
      if (pluck) g.setTargetAtTime(vol * 0.15, at + 0.04, 0.22);
      g.setTargetAtTime(0, at + dur - 0.03, 0.05);
      if (s.keys) {
        const [ratio, index, ring, kv, under] = s.keys;
        this.fm(f, at, dur + ring, kv * vel, this.echo, ratio, index);
        // A second player on the long notes: the nearest chord tone at least a minor third under the tune.
        if (n[1] >= 4) for (let d = 3; d < 10; d++) {
          if (!ch.some((c, k) => k > 0 && (note - d - s.root - c) % 12 === 0)) continue;
          this.fm(hz(note - d), at + 0.007, dur + ring, kv * under * vel, this.amb, ratio, index * 0.8);
          break;
        }
      }
    }

    if (s.comp && s.comp[0][((this.bar % 2) * steps + i) % s.comp[0].length] === 'x') {
      const v = s.comp[1] * lv * R.range(0.75, 1.1);
      ch.slice(-3).forEach((c, k) => this.fm(hz(s.root + c), on + 0.004 + k * 0.011, 0.5, v, this.amb, 1, 1.2)); // under the tune, rolled low note first
    }

    const [mode, every, vol] = s.arp;
    if (i % every === 0 && (mode === 2 || (mode === 1 && (vary || bar >= len - 2)))) {
      const notes = ch.length - 1, k = s.roll ? s.roll[(i / every) % s.roll.length]! : i / every + bar * 3, up = Math.floor(k / notes);
      const f = hz(s.root + 12 + ch[1 + (k % notes)]! + 12 * (s.roll ? up : up % 2)), v = vol * lv * R.range(0.78, 1.12), at = on + R.range(0, 0.007);
      if (s.pluck) this.tone('sawtooth', f, at, s.pluck, v * 1.5, this.echo, { cut: Math.min(9000, f * 5), cutTo: f * 1.1 });
      else this.tone('triangle', f, at, 0.16, v, this.echo);
    }
  }

  /** The kit leans on the beat: downbeats land harder than the eighths between them, and those harder than the sixteenths; snares sit a hair late. */
  private drums(s: Song, t: number, i: number, lv: number, fill: number): void {
    const v = s.drum * lv, h = s.hat[i], r = this.rng.next();
    if (s.kick[i] === 'x') this.tone('sine', 150, t, 0.22, 0.6 * v * (i ? 0.82 + 0.12 * r : 1), this.mus, { to: 42 });
    if (s.snare[i] === 'x' || fill) {
      const sv = v * (fill || 0.9 + 0.2 * r), at = t + 0.004;
      if (s.rim) this.tone('square', 820, at, 0.035, 0.1 * sv, this.amb, { cut: 2400 });
      else { this.hiss(at, 0.15, 0.22 * sv, this.amb, 'bandpass', 1900); this.tone('triangle', 200, at, 0.07, 0.15 * sv, this.amb, { to: 130 }); }
    }
    if (h === 'x' || h === 'o') this.hiss(t + 0.003 * r, h === 'o' ? 0.2 : 0.04, (h === 'o' ? 0.08 : 0.075) * v * (i % 4 === 0 ? 1.1 : i % 2 === 0 ? 0.85 : 0.62) * (0.8 + 0.4 * r), this.mus, 'highpass', 8500);
  }

  /** Swaps the held chord: the old one releases under the new one's slow attack. */
  private pad(s: Song, ch: number[], t: number): void {
    const ctx = this.ctx!;
    this.padOff(t);
    const gains = this.padPan.map((p) => { const g = this.shut(); g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(s.pad[1], t, s.pad[2] ?? 0.25); g.connect(p); return g; });
    const oscs = ch.slice(1).flatMap((n) => gains.map((g, side) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = hz(s.root + n);
      o.detune.value = side ? 8 : -8;
      o.connect(g);
      o.start(t);
      return o;
    }));
    oscs[0]!.onended = () => gains.forEach((g) => g.disconnect());
    this.padNow = { oscs, gains };
    this.padChord = ch;
  }

  /**
   * Stray sounds of the place, a long way off and thrown in at random: at most one starts per sixteenth, none while the mix is busy.
   * They keep going with the music switched off, so a silent score still leaves a world.
   */
  private stray(t: number): void {
    const R = this.rng, r = R.next(), v = R.range(0.55, 1), a = this.atmWet;
    this.cap = AIR_VOICES;
    switch (this.mood) {
      case 'town':
        if (r < 0.02) { // a sparrow's run of chirps
          const f = R.range(3000, 4600);
          for (let k = R.int(2, 5); k-- > 0;) this.tone('sine', f * (1 + 0.04 * k), t + k * 0.085, 0.05, 0.035 * v, a, { to: f * 1.3 });
        } else if (r < 0.03) { // two falling notes from a roof
          const f = R.range(2100, 2900);
          this.tone('sine', f, t, 0.16, 0.03 * v, a, { to: f * 0.84 });
          this.tone('sine', f * 0.8, t + 0.2, 0.26, 0.03 * v, a, { to: f * 0.76 });
        } else if (r < 0.034) for (let k = R.int(1, 3); k-- > 0;) this.yelp(t + k * 0.27, 330, 420, 230, 0.1, 0.3 * v, a, 620, 1500, 0, 0); // a dog, three gardens away
        else if (r < 0.037) this.hiss(t, 2.8, 0.1 * v, a, 'bandpass', 240, 480, 0.9, 1.3); // a car on the next street
        break;
      case 'lab':
        if (r < 0.012) this.drips(t, R.int(2, 5), 0.5, 260, 820, 0.022 * v, a); // something bubbling in a flask
        else if (r < 0.018) [0, 0.09].forEach((dt, k) => this.tone('square', hz(R.pick([88, 91, 95]) + k * 5), t + dt, 0.05, 0.008 * v, a, { cut: 3200 })); // a console thinking
        else if (r < 0.022) this.grit(t, 0.3, 0.05 * v, a, 3000); // a loose wire
        break;
      case 'castle':
        if (r < 0.006) { // a bell across the valley: strike and hum
          const f = hz(R.pick([50, 55, 62]));
          this.fm(f, t, 5, 0.04 * v, a, 1.4, 1.8, 1.5);
          this.tone('sine', f / 2, t, 5, 0.035 * v, a);
        } else if (r < 0.011) for (let k = R.int(2, 3); k-- > 0;) this.yelp(t + k * 0.38, 560, 640, 430, 0.22, 0.26 * v, a, 1250, 2500, 85, 0.12); // crows
        else if (r < 0.019) this.hiss(t, 3.2, 0.12 * v, a, 'bandpass', R.range(380, 520), R.range(700, 1000), 10, 1.5); // the wind finds an arrow slit
        break;
      case 'candy':
        if (r < 0.03) { const f = R.range(420, 900); this.tone('sine', f, t, 0.07, 0.03 * v, a, { to: f * 2.2 }); } // a bubble lets go
        else if (r < 0.04) this.fm(hz(96 + R.pick([0, 2, 4, 7, 9])), t, 0.5, 0.014 * v, a, 5, 1, 0.05); // sugar crystals ringing
        break;
      case 'mall':
        if (r < 0.004) { this.fm(hz(76), t, 1.5, 0.03, a, 1, 0.6); this.fm(hz(72), t + 0.55, 1.9, 0.03, a, 1, 0.6); } // a tannoy about to say nothing
        else if (r < 0.012) this.grit(t, 0.7, 0.03 * v, a, 2400); // a trolley with one bad wheel
        break;
      case 'moon':
        if (r < 0.008) this.tone('sine', 1320, t, 1.6, 0.02 * v, a); // a beacon
        else if (r < 0.016) this.grit(t, 0.5, 0.03 * v, a, 4000); // static on the suit radio
        break;
      default:
    }
    this.cap = MAX_VOICES;
  }

  /**
   * The gain every envelope is drawn on. A gain node is wide open until its first scheduled event, and that event can
   * take effect a sample after the source it shapes has started (a full-scale tick on every hi-hat): this one starts shut.
   */
  private shut(): GainNode {
    const g = this.ctx!.createGain();
    g.gain.value = 0;
    return g;
  }

  /** Counts a one-shot source against the polyphony cap and cleans up after it. */
  private track(src: AudioScheduledSourceNode, tail: AudioNode, end: number): void {
    this.live++;
    src.onended = () => { this.live--; tail.disconnect(); };
    src.stop(end);
  }

  /** One enveloped oscillator: optional pitch slide `to`, low-pass `cut` (sweeping to `cutTo`), `sus` to hold instead of decay. */
  private tone(type: OscillatorType, f: number, t: number, len: number, vol: number, out: AudioNode, { to, cut, cutTo, sus }: ToneOpts = {}): void {
    if (this.live >= this.cap) return;
    const ctx = this.ctx!, o = ctx.createOscillator(), g = this.shut(), end = t + Math.max(len, 0.03);
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), end);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    if (sus) { g.gain.linearRampToValueAtTime(vol * sus, Math.max(t + 0.01, end - 0.04)); g.gain.linearRampToValueAtTime(0, end); } else g.gain.exponentialRampToValueAtTime(0.0006, end);
    let head: AudioNode = o;
    if (cut) {
      const fl = ctx.createBiquadFilter();
      fl.frequency.setValueAtTime(cut, t);
      if (cutTo) fl.frequency.exponentialRampToValueAtTime(cutTo, end);
      head = o.connect(fl);
    }
    head.connect(g).connect(out);
    o.start(t);
    this.track(o, g, end + 0.02);
  }

  /**
   * The struck instruments, as two-operator FM: electric piano at ratio 1, celesta and vibraphone near 4, bells and scrap metal at untidy ratios.
   * `index` is the brightness of the strike; it falls away within `bite` seconds, and high notes are kept purer, as they are on the real things.
   */
  private fm(f: number, t: number, len: number, vol: number, out: AudioNode, ratio: number, index: number, bite = 0.12): void {
    if (this.live >= this.cap) return;
    const ctx = this.ctx!, car = ctx.createOscillator(), mod = ctx.createOscillator(), dev = ctx.createGain(), g = this.shut(), end = t + Math.max(len, 0.05);
    const peak = f * ratio * index * Math.min(1, 700 / f);
    car.frequency.setValueAtTime(f, t);
    mod.frequency.setValueAtTime(f * ratio, t);
    dev.gain.setValueAtTime(peak, t);
    dev.gain.setTargetAtTime(peak * 0.12, t, bite);
    mod.connect(dev).connect(car.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(Math.max(vol * 0.3, 0.0001), t + (end - t) * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    car.connect(g).connect(out);
    car.start(t);
    mod.start(t);
    mod.stop(end + 0.02);
    this.track(car, g, end + 0.02);
  }

  /** A burst of filtered noise; the filter can sweep from `f` to `to`, and a long `atk` turns the burst into a swell. */
  private hiss(t: number, len: number, vol: number, out: AudioNode, type: BiquadFilterType, f: number, to = 0, q = 0.8, atk = 0.004, buf = this.noiseBuf): void {
    if (this.live >= this.cap) return;
    const ctx = this.ctx!, src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = this.shut();
    src.buffer = buf;
    src.loop = true;
    fl.type = type;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t);
    if (to) fl.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + atk);
    g.gain.exponentialRampToValueAtTime(0.0006, t + len);
    src.connect(fl).connect(g).connect(out);
    src.start(t, Math.random() * 1.5);
    this.track(src, g, t + len + 0.02);
  }

  /** Crackle dying away: debris coming down, sparks, static. Everything under `f` Hz is cut so it stays dry and small. */
  private grit(t: number, len: number, vol: number, out: AudioNode, f: number): void {
    this.hiss(t, len, vol, out, 'highpass', f, 0, 0.8, 0.01, this.crackBuf);
  }

  /**
   * A cartoon throat: a reed buzzing through two vowel formants. Its pitch leaps from `f0` to `f1` a quarter of the way in and
   * ends on `f2`, shaken at `shake` Hz by `depth` (a fraction of the pitch). Screams, barks and crows are all this.
   */
  private yelp(t: number, f0: number, f1: number, f2: number, len: number, vol: number, out: AudioNode, formA: number, formB: number, shake: number, depth: number): void {
    if (this.live >= this.cap) return;
    const ctx = this.ctx!, o = ctx.createOscillator(), g = this.shut(), lfo = ctx.createOscillator(), dev = ctx.createGain(), end = t + len;
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + len * 0.25);
    o.frequency.exponentialRampToValueAtTime(f2, end);
    lfo.frequency.value = shake || 1;
    dev.gain.value = f1 * depth;
    lfo.connect(dev).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.018);
    g.gain.linearRampToValueAtTime(vol * 0.8, t + len * 0.7);
    g.gain.exponentialRampToValueAtTime(0.0006, end);
    [formA, formB].forEach((f, k) => {
      const bp = ctx.createBiquadFilter(), lvl = ctx.createGain();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = 4;
      lvl.gain.value = k ? 0.6 : 1;
      o.connect(bp).connect(lvl).connect(g);
    });
    g.connect(out);
    o.start(t);
    lfo.start(t);
    lfo.stop(end + 0.02);
    this.track(o, g, end + 0.02);
  }

  /** The wormhole sound: resonant noise whose centre sweeps from `f0` to `f1` while an LFO stirs it at `rate` Hz. */
  private swirl(t: number, len: number, f0: number, f1: number, vol: number, rate: number): void {
    if (this.live >= this.cap) return;
    const ctx = this.ctx!, src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = this.shut(), lfo = ctx.createOscillator(), depth = ctx.createGain();
    src.buffer = this.noiseBuf;
    src.loop = true;
    bp.type = 'bandpass';
    bp.Q.value = 5;
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(f1, t + len);
    lfo.frequency.setValueAtTime(rate, t);
    lfo.frequency.exponentialRampToValueAtTime(rate * 0.35, t + len);
    depth.gain.setValueAtTime(f0 * 0.45, t);
    depth.gain.exponentialRampToValueAtTime(f1 * 0.45, t + len);
    lfo.connect(depth).connect(bp.frequency);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + len * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0006, t + len);
    src.connect(bp).connect(g).connect(this.fxWet);
    src.start(t, Math.random());
    lfo.start(t);
    lfo.stop(t + len + 0.02);
    this.track(src, g, t + len + 0.02);
  }

  /** A scatter of little upward chirps: liquid when low, glassy when high. */
  private drips(t: number, count: number, span: number, lo: number, hi: number, vol: number, out: AudioNode = this.fxWet): void {
    for (let i = 0; i < count; i++) {
      const f = lo + Math.random() * (hi - lo);
      this.tone('sine', f, t + (span * (i + Math.random() * 0.6)) / count, 0.07, vol, out, { to: f * 1.7 });
    }
  }

  /** One-shot effects by name. Names this mixer does not know are ignored, so callers need not check. */
  play(name: Sfx | (string & {})): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const id = ALIAS.get(name) ?? (name as Sfx), t = ctx.currentTime, o = this.fx, w = this.fxWet, d = this.dry, R = this.rng;
    if (t - (this.last.get(id) ?? -1) < (id === 'skid' ? 0.32 : id === 'bell' ? 4 : id === 'siren' || id === 'airhorn' || id === 'jingle' ? 0.8 : REPEAT)) return;
    this.last.set(id, t);
    this.cap = FX_VOICES;
    switch (id) {
      case 'jump': this.tone('triangle', 230, t, 0.17, 0.16, o, { to: 560 }); this.hiss(t, 0.14, 0.05, o, 'bandpass', 900, 3200); break;
      case 'land': this.tone('sine', 120, t, 0.12, 0.3, o, { to: 48 }); this.hiss(t, 0.09, 0.16, o, 'lowpass', 420, 120); break;
      case 'zap': this.tone('sawtooth', 1900, t, 0.16, 0.11, w, { to: 150, cut: 5000, cutTo: 600 }); this.tone('square', 2600, t, 0.09, 0.05, o, { to: 320 }); this.hiss(t, 0.07, 0.08, o, 'bandpass', 3400, 900, 2); break;
      case 'goo': this.tone('sine', 230, t, 0.3, 0.24, o, { to: 62 }); this.tone('sine', 340, t + 0.05, 0.22, 0.12, o, { to: 90 }); this.hiss(t, 0.18, 0.1, o, 'lowpass', 900, 200, 3); this.drips(t + 0.08, 3, 0.2, 260, 520, 0.08); break;
      case 'freeze': this.tone('triangle', 2100, t, 0.38, 0.09, w, { to: 3900 }); this.tone('sine', 3150, t, 0.3, 0.05, w, { to: 5200 }); this.hiss(t, 0.4, 0.06, w, 'highpass', 5000, 9000); this.drips(t + 0.05, 5, 0.3, 2400, 5200, 0.035); break;
      case 'shrink': this.tone('square', 480, t, 0.42, 0.07, w, { to: 2500, cut: 3500 }); this.tone('sine', 240, t, 0.42, 0.12, w, { to: 1250 }); this.hiss(t, 0.4, 0.05, o, 'bandpass', 600, 4200, 4); break;
      case 'portal':
        this.swirl(t, 0.75, 280, 2300, 0.3, 11);
        this.tone('sine', 170, t, 0.6, 0.16, w, { to: 700 });
        this.tone('triangle', 1500, t + 0.12, 0.5, 0.06, w, { to: 430 });
        this.tone('sine', 95, t, 0.3, 0.3, o, { to: 40 });
        this.drips(t + 0.1, 5, 0.45, 380, 1300, 0.07);
        break;
      case 'warp':
        this.swirl(t, 1.15, 2700, 190, 0.34, 13);
        this.swirl(t + 0.15, 0.9, 240, 1500, 0.16, 5);
        this.tone('sine', 420, t, 0.9, 0.22, w, { to: 46 });
        this.tone('sawtooth', 110, t, 1, 0.07, w, { to: 440, cut: 300, cutTo: 3200 });
        this.tone('sawtooth', 111.5, t, 1, 0.07, w, { to: 452, cut: 300, cutTo: 3200 });
        this.drips(t + 0.3, 6, 0.7, 500, 2200, 0.05);
        break;
      case 'pickup': [0, 7, 14].forEach((n, i) => { this.tone('sine', hz(81 + n), t + i * 0.07, 0.2, 0.11, w); this.tone('triangle', hz(93 + n), t + i * 0.07, 0.09, 0.04, o); }); break;
      case 'gulp': this.tone('sine', 310, t, 0.1, 0.3, o, { to: 135 }); this.tone('sine', 265, t + 0.14, 0.1, 0.3, o, { to: 115 }); this.hiss(t, 0.3, 0.05, o, 'lowpass', 700, 250, 4); this.tone('triangle', 480, t + 0.34, 0.28, 0.12, w, { to: 940 }); this.drips(t + 0.36, 3, 0.2, 900, 1800, 0.04); break;
      case 'hurt': this.tone('sawtooth', 330, t, 0.26, 0.2, o, { to: 78, cut: 1800, cutTo: 300 }); this.tone('square', 165, t, 0.2, 0.1, o, { to: 58, cut: 900 }); this.hiss(t, 0.1, 0.16, o, 'bandpass', 1100, 400); break;
      case 'smash': this.hiss(t, 0.36, 0.4, o, 'lowpass', 1400, 180); this.hiss(t, 0.14, 0.16, w, 'highpass', 4200); this.tone('square', 125, t, 0.2, 0.2, o, { to: 44, cut: 700 }); this.drips(t + 0.03, 5, 0.3, 1800, 4800, 0.04); break;
      case 'win': [62, 69, 74, 78, 81, 86].forEach((n, i) => { this.tone('triangle', hz(n), t + i * 0.09, i === 5 ? 0.7 : 0.24, 0.13, w); this.tone('square', hz(n + 12), t + i * 0.09, 0.12, 0.03, w, { cut: 3000 }); }); this.hiss(t + 0.45, 0.6, 0.04, w, 'highpass', 6000); break;
      case 'swap': this.tone('triangle', 480, t, 0.08, 0.15, o, { to: 820 }); this.tone('triangle', 820, t + 0.08, 0.1, 0.15, o, { to: 500 }); this.hiss(t, 0.18, 0.05, o, 'bandpass', 700, 2600, 2); break;
      case 'pop': this.tone('sine', 720, t, 0.1, 0.22, o, { to: 190 }); this.hiss(t, 0.03, 0.12, o, 'bandpass', 1600, 0, 1.5); break;
      case 'enter': this.tone('triangle', 200, t, 0.22, 0.18, w, { to: 430 }); this.tone('sine', 400, t + 0.04, 0.22, 0.08, w, { to: 860 }); this.hiss(t, 0.1, 0.14, o, 'lowpass', 380, 140); break;

      case 'boom': // crack, a thump you feel, a roar closing down, then the bits coming back to earth
        this.hiss(t, 0.07, 0.34, o, 'highpass', 1800);
        this.tone('sine', 120, t, 0.8, 0.55, o, { to: 28 });
        this.tone('square', 72, t, 0.34, 0.16, o, { to: 34, cut: 420, cutTo: 90 });
        this.hiss(t + 0.01, 1.1, 0.42, w, 'lowpass', 1500, 70, 0.7);
        this.hiss(t + 0.02, 0.5, 0.16, o, 'bandpass', 420, 150, 1.6);
        this.grit(t + 0.12, 1.3, 0.3, w, 2200);
        break;
      case 'pop2': // a cork: the pop, the cork whistling off, the fizz
        this.tone('sine', 1050, t, 0.11, 0.24, o, { to: 160 });
        this.hiss(t, 0.035, 0.16, o, 'bandpass', 2400, 0, 1.2);
        this.tone('triangle', 330, t + 0.03, 0.16, 0.11, w, { to: 1250 });
        this.hiss(t + 0.02, 0.24, 0.05, w, 'highpass', 5200, 9000);
        break;
      case 'splat': // a slap, then a resonant filter squelching shut, then drops
        this.hiss(t, 0.05, 0.3, o, 'bandpass', 1500, 500, 1.2);
        this.hiss(t + 0.02, 0.3, 0.2, o, 'lowpass', 2400, 220, 5);
        this.tone('sine', 190, t, 0.16, 0.22, o, { to: 55 });
        this.drips(t + 0.1, 4, 0.32, 240, 760, 0.07);
        break;
      case 'clank': { // a sheet of metal lands, bounces, settles; never quite the same sheet twice
        const p = R.range(0.85, 1.15);
        [[0, 1, 0.17], [0.13, 1.19, 0.1], [0.22, 0.89, 0.055]].forEach(([dt, m, v], k) => {
          this.fm(540 * p * m!, t + dt!, 0.4, v!, w, 2.76, 2.2, 0.2);
          if (k < 2) this.fm(1270 * p * m!, t + dt!, 0.2, v! * 0.5, o, 1.41, 1.5, 0.1);
          this.hiss(t + dt!, 0.025, v! * 0.8, o, 'highpass', 3200);
        });
        break;
      }
      case 'whoosh': // air swelling past the ear and away downhill
        this.hiss(t, 0.62, 0.3, w, 'bandpass', 320, 2600, 1.4, 0.34);
        this.hiss(t, 0.55, 0.1, o, 'highpass', 2600, 7000, 0.8, 0.3);
        this.hiss(t + 0.3, 0.42, 0.14, o, 'bandpass', 2200, 420, 1.2, 0.05);
        break;
      case 'honk': { // two reeds a third apart; by turns a long lean on the wheel and a hatchback's double peep
        const peep = this.honks++ & 1, lo = peep ? 494 : 392, len = peep ? 0.12 : 0.44;
        (peep ? [0, 0.17] : [0]).forEach((dt) => {
          this.tone('sawtooth', lo, t + dt, len, 0.1, o, { cut: 2600, sus: 0.9 });
          this.tone('sawtooth', lo * 1.26, t + dt, len, 0.09, o, { cut: 2600, sus: 0.9 });
          this.tone('square', lo / 2, t + dt, len, 0.04, o, { cut: 1300, sus: 0.9 });
        });
        break;
      }
      case 'hit': // short and meaty, it plays a lot
        this.hiss(t, 0.06, 0.26, o, 'bandpass', 1300, 420, 1.4);
        this.tone('sine', 250, t, 0.1, 0.26, o, { to: 85 });
        this.tone('square', R.range(1400, 2000), t, 0.035, 0.05, o, { to: 600, cut: 4000 });
        break;
      case 'kill': // the drop, then three struck notes climbing a fourth and a fifth: done, next
        this.tone('sine', 190, t, 0.12, 0.2, o, { to: 70 });
        [81, 86, 93].forEach((n, i) => this.fm(hz(n), t + 0.03 + i * 0.05, i === 2 ? 0.55 : 0.18, 0.1, w, 2, 1.2));
        this.tone('triangle', hz(105), t + 0.13, 0.3, 0.025, w);
        break;
      case 'ui': this.tone('sine', 1250, t, 0.035, 0.13, d, { to: 900 }); this.hiss(t, 0.012, 0.05, d, 'bandpass', 3600, 0, 1.5); break;
      case 'wheel': // a soft breath in and two notes up, under everything
        this.hiss(t, 0.16, 0.07, d, 'bandpass', 700, 3400, 1.2, 0.09);
        this.tone('sine', 160, t, 0.08, 0.1, d, { to: 110 });
        this.tone('sine', hz(74), t, 0.09, 0.06, d);
        this.tone('sine', hz(81), t + 0.05, 0.16, 0.06, d);
        break;
      case 'sparkle': // glass notes running up a ninth chord through a shimmer
        [0, 4, 7, 11, 14, 19].forEach((n, i) => this.fm(hz(86 + n), t + i * 0.055 + R.range(0, 0.02), 0.5, 0.09 - i * 0.008, w, 3.5, 1.1, 0.06));
        this.hiss(t, 0.6, 0.035, w, 'highpass', 7000, 11000, 0.8, 0.25);
        break;
      case 'thud': this.tone('sine', 105, t, 0.22, 0.42, o, { to: 36 }); this.hiss(t, 0.14, 0.26, o, 'lowpass', 340, 90); this.hiss(t + 0.06, 0.1, 0.08, o, 'lowpass', 700, 200); break;
      case 'door': // the door meets its frame and the bell on its spring rings itself out
        this.tone('sine', 150, t, 0.07, 0.1, o, { to: 85 });
        [[0.03, 0.13], [0.17, 0.09], [0.27, 0.06], [0.36, 0.04]].forEach(([dt, v], k) => {
          this.fm(2090, t + dt!, 0.9, v!, w, 2.4, 1.3, 0.25);
          if (k < 2) this.fm(3140, t + dt!, 0.5, v! * 0.5, w, 1.5, 0.8, 0.1);
        });
        break;
      case 'bell': // a tower bell: three slow strikes, each a low hum with a struck partial over it and a long tail
        [0, 1.25, 2.5].forEach((dt, k) => {
          const v = 0.2 - k * 0.03;
          this.fm(147, t + dt, 3.2, v, w, 2.76, 1.6, 0.3);
          this.fm(294, t + dt, 2.2, v * 0.45, w, 1.5, 0.9, 0.2);
          this.tone('sine', 73.5, t + dt, 2.6, v * 0.7, o);
        });
        break;
      case 'siren': // two rising wails
        [0, 0.42].forEach((dt) => { this.tone('sawtooth', 620, t + dt, 0.4, 0.09, o, { to: 1180, cut: 3200, sus: 0.9 }); this.tone('square', 310, t + dt, 0.4, 0.03, o, { to: 590, cut: 1800, sus: 0.9 }); });
        break;
      case 'airhorn': // a bus: two big reeds a fifth apart, held
        this.tone('sawtooth', 185, t, 0.75, 0.13, o, { cut: 1900, sus: 0.92 });
        this.tone('sawtooth', 277, t, 0.75, 0.11, o, { cut: 1900, sus: 0.92 });
        this.tone('square', 92.5, t, 0.75, 0.05, o, { cut: 900, sus: 0.92 });
        break;
      case 'jingle': // an ice-cream van's chime: seven music-box notes of our own
        [76, 79, 83, 81, 79, 76, 84].forEach((n, i) => this.fm(hz(n), t + i * 0.13, i === 6 ? 0.7 : 0.3, 0.085, w, 4, 0.9, 0.05));
        break;
      case 'skid': // rubber letting go: a narrow band of noise sliding down, with a squeal on top
        this.hiss(t, 0.5, 0.16, o, 'bandpass', 2300, 1500, 7, 0.03);
        this.tone('sawtooth', R.range(1500, 1800), t, 0.42, 0.03, o, { to: 1150, cut: 3600, sus: 0.8 });
        break;
      case 'scream': { // each one a different townsperson: the pitch walks round the circle of fifths, the shape alternates
        const k = this.screams++, f = 520 * Math.pow(2, (((k * 7) % 12) - 5) / 12);
        if (k & 1) this.yelp(t, f * 0.7, f * 1.5, f * 1.25, 0.32, 0.5, o, 1100, 2900, 13, 0.05); // "waAAH!"
        else this.yelp(t, f * 1.35, f * 1.5, f * 0.6, 0.42, 0.5, o, 950, 2600, 17, 0.07); // "aaaaah", falling away
        break;
      }
      default:
    }
    this.cap = MAX_VOICES;
  }

  /** Continuous engine for whatever you are riding; speed 0..1, null (or a ride with no engine here) to stop. */
  engine(kind: Ride | (string & {}) | null, speed = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime, set = (p: AudioParam, v: number): void => { p.setTargetAtTime(v, t, 0.08); };
    const spec = kind && Object.hasOwn(ENGINES, kind) ? ENGINES[kind as Ride] : undefined;
    if (!spec) {
      if (this.rig) { set(this.rig.gain.gain, 0); set(this.rig.depth.gain, 0); }
      return;
    }
    const r = (this.rig ??= this.buildRig(ctx)), s = Math.max(0, Math.min(1, speed));
    const [a, b, f, ratio, rise, lfo, lfoRise, trem, cut, cutRise, wind, windRise, vol, shape, q, tone] = spec;
    if (this.rigKind !== kind) { this.rigKind = kind as Ride; r.a.type = a; r.b.type = b; r.filt.type = shape; r.filt.Q.value = q; r.tone.gain.value = tone; }
    const level = vol * (0.65 + 0.35 * s);
    set(r.a.frequency, f * (1 + s * rise));
    set(r.b.frequency, f * ratio * (1 + s * rise));
    set(r.lfo.frequency, lfo + s * lfoRise);
    set(r.depth.gain, level * trem);
    set(r.filt.frequency, cut + s * cutRise);
    set(r.wind.gain, wind + s * windRise);
    set(r.gain.gain, level);
  }

  /** Two oscillators and looping noise through one filter, with a tremolo LFO on the output: built once, retuned per ride. */
  private buildRig(ctx: AudioContext): Rig {
    const gain = ctx.createGain(), filt = ctx.createBiquadFilter(), wind = ctx.createGain(), depth = ctx.createGain(), tone = ctx.createGain();
    const a = ctx.createOscillator(), b = ctx.createOscillator(), lfo = ctx.createOscillator(), noise = ctx.createBufferSource();
    gain.gain.value = depth.gain.value = wind.gain.value = 0;
    filt.Q.value = 1.5;
    noise.buffer = this.noiseBuf;
    noise.loop = true;
    a.connect(tone); b.connect(tone); tone.connect(filt); noise.connect(wind).connect(filt);
    filt.connect(gain).connect(this.fx);
    lfo.connect(depth).connect(gain.gain);
    [a, b, lfo, noise].forEach((n) => n.start());
    return { a, b, lfo, depth, tone, wind, filt, gain };
  }

  /** A stereo reverb impulse: noise that decays and darkens over `sec` seconds. */
  private impulse(sec: number): AudioBuffer {
    const ctx = this.ctx!, n = Math.floor(ctx.sampleRate * sec), buf = ctx.createBuffer(2, n, ctx.sampleRate), fade = ctx.sampleRate * 0.004;
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const x = i / n;
        lp += (Math.random() * 2 - 1 - lp) * (0.9 - 0.7 * x);
        d[i] = lp * Math.pow(1 - x, 3) * Math.min(1, i / fade);
      }
    }
    return buf;
  }

  dispose(): void {
    clearInterval(this.timer);
    void this.ctx?.close();
    this.ctx = null;
  }
}
