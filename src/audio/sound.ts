/**
 * Everything you hear is synthesised here, no samples: an original score (one minor-key theme, stated
 * in town and varied per area) played by a look-ahead sequencer, layered effects and vehicle engines.
 * Signal path: voices -> music bus (tone, trip filter, trip wobble) -> compressor -> master, with a
 * shared feedback delay and a generated-impulse reverb as sends.
 */
export type Mood = 'town' | 'lab' | 'candy' | 'mall' | 'moon' | 'flight';
type Sfx = 'jump' | 'land' | 'zap' | 'goo' | 'freeze' | 'shrink' | 'portal' | 'warp' | 'pickup' | 'gulp' | 'hurt' | 'smash' | 'win' | 'swap' | 'pop' | 'enter';
type Ride = 'car' | 'board' | 'glorp' | 'saucer';

/** Every mood shares one tempo, so a change of area can cross over on the bar line. */
const STEP = 60 / 108 / 4; // one sixteenth
const MAX_VOICES = 40;

interface Song {
  root: number; // midi note of the tonic (pad register); bass sits an octave below, lead an octave above
  chords: number[][]; // one per bar, [bass, ...pad notes] in semitones from the tonic; the phrase is this long
  lead: Map<number, [number, number]>; // sixteenth within the phrase -> [semitones above the lead tonic, length]
  kick: string; snare: string; hat: string; // 16 steps: x hit, o open hat
  bass: string; // 16 steps: r root, o octave, _ hold
  bassCut: number;
  drum: number; // drum level
  rim?: boolean; // snare is a dry rim click
  arp: [mode: 0 | 1 | 2, every: number, vol: number]; // 0 never, 1 on varied passes, 2 always
  voice: [a: OscillatorType, b: OscillatorType, cutoff: number, glide: number, vibHz: number, vibCents: number, vol: number, pluck: 0 | 1];
  pad: [cutoff: number, vol: number];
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

const SONGS: Record<Mood, Song> = {
  // The theme: fifth, octave, minor third, then a fall onto a raised fourth. D minor, 16 bars (A, then a lifting B).
  town: {
    root: 50,
    chords: [[0, 0, 3, 7], [8, 0, 3, 8], [5, 0, 5, 8], [7, -1, 2, 5], [0, 0, 3, 7], [3, -2, 3, 7], [2, 0, 2, 5, 8], [7, -1, 2, 5, 8],
      [8, 0, 3, 8], [10, -2, 2, 5], [0, 0, 3, 7], [3, 0, 3, 7], [5, 0, 5, 8], [1, 1, 5, 8], [7, 0, 2, 7], [7, -1, 2, 7]],
    lead: line([0, 7, 6, 6, 12, 2, 8, 15, 8, 16, 14, 6, 22, 12, 2, 24, 8, 8, 32, 5, 4, 36, 8, 4, 40, 12, 4, 44, 10, 2, 46, 8, 2, 48, 7, 10, 58, 11, 2, 60, 14, 4,
      64, 7, 6, 70, 12, 2, 72, 15, 4, 76, 19, 4, 80, 17, 6, 86, 15, 2, 88, 10, 8, 96, 14, 4, 100, 17, 4, 104, 15, 4, 108, 14, 4, 112, 13, 12,
      128, 15, 6, 134, 17, 2, 136, 20, 8, 144, 19, 6, 150, 17, 2, 152, 14, 8, 160, 15, 4, 164, 14, 2, 166, 12, 2, 168, 7, 8, 176, 10, 4, 180, 12, 4, 184, 15, 8,
      192, 17, 6, 198, 15, 2, 200, 12, 4, 204, 10, 4, 208, 13, 8, 216, 8, 4, 220, 10, 4, 224, 12, 12, 236, 14, 4, 240, 13, 8]),
    kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.o.', bass: 'r__r..r_o_r__r_o', bassCut: 900,
    drum: 0.9, arp: [1, 2, 0.035], voice: ['sawtooth', 'square', 2200, 0.05, 5.6, 14, 0.1, 0], pad: [1300, 0.03], rev: 0.5, hp: 20,
  },
  // The same three notes stretched thin over a pedal, with chromatic-mediant chords and a ticking pulse.
  lab: {
    root: 52,
    chords: [[0, 0, 3, 7], [0, 0, 3, 8], [0, 1, 5, 8], [0, 0, 3, 7], [8, -1, 3, 8], [6, 1, 6, 10], [5, 0, 5, 8], [7, -1, 2, 5]],
    lead: line([4, 7, 8, 24, 12, 8, 32, 13, 12, 52, 15, 4, 56, 12, 8, 64, 15, 10, 74, 11, 6, 82, 10, 10, 96, 12, 6, 102, 8, 2, 104, 5, 8, 112, 14, 4, 116, 11, 10]),
    kick: 'x.........x.....', snare: '................', hat: 'x...x...x...x.x.', bass: 'r..r..r.r..r..r.', bassCut: 420,
    drum: 0.6, arp: [1, 4, 0.03], voice: ['triangle', 'sawtooth', 1100, 0.12, 4.5, 20, 0.075, 0], pad: [800, 0.032], rev: 0.75, hp: 20,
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

/** Per ride: oscillator shapes, base pitch, second-oscillator ratio, pitch rise with speed, tremolo rate (base, rise) and depth, filter (base, rise), wind (base, rise), level. */
const ENGINES: Record<Ride, [OscillatorType, OscillatorType, number, number, number, number, number, number, number, number, number, number, number]> = {
  car: ['sawtooth', 'square', 46, 0.5, 1.6, 13, 34, 0.45, 320, 1900, 0.015, 0.05, 0.085], // chugging four-banger
  board: ['sine', 'triangle', 170, 1.5, 0.6, 6, 4, 0.12, 1200, 2200, 0.03, 0.14, 0.05], // airy fifth with wind
  glorp: ['sine', 'triangle', 62, 1.51, 0.4, 3, 6, 0.9, 480, 420, 0.02, 0.02, 0.045], // wet purr
  saucer: ['sine', 'sine', 108, 2.02, 0.5, 3, 9, 0.7, 2600, 800, 0.008, 0.02, 0.06], // beating wobble
};

const hz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

interface ToneOpts { to?: number; cut?: number; cutTo?: number; sus?: number }
interface Rig { a: OscillatorNode; b: OscillatorNode; lfo: OscillatorNode; depth: GainNode; wind: GainNode; filt: BiquadFilterNode; gain: GainNode }

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private mus!: GainNode; // dry music
  private amb!: GainNode; // music with reverb
  private echo!: GainNode; // music with delay and reverb
  private fx!: GainNode; // effects
  private fxWet!: GainNode; // effects with delay and more reverb
  private air!: BiquadFilterNode;
  private trip!: BiquadFilterNode;
  private wobLfo!: OscillatorNode;
  private wobDepth!: GainNode;
  private revRet!: GainNode;
  private noiseBuf!: AudioBuffer;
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
  private tick = 0;
  private bar = 0;
  private nextTime = 0;
  private timer = 0;
  private live = 0;
  private warp = 0;
  private quiet = false;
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

    this.master = gain(this.volume, ctx.destination);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 14; comp.ratio.value = 3; comp.attack.value = 0.008; comp.release.value = 0.25;
    comp.connect(this.master);

    // Music bus: tone high-pass -> trip low-pass -> trip wobble (a modulated delay bends the pitch of everything).
    const wob = ctx.createDelay(0.1);
    wob.delayTime.value = 0.02;
    wob.connect(gain(0.6, comp));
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

    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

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

    this.mood = this.pending;
    this.applyMood(ctx.currentTime);
    this.nextTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 50);
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
  }

  /** The new area's music takes over at the next bar line. */
  setMood(m: Mood): void { this.pending = m; }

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
    const s = SONGS[this.mood];
    this.leadA.type = s.voice[0]; this.leadB.type = s.voice[1];
    this.leadFilt.frequency.setTargetAtTime(s.voice[2], t, 0.1);
    this.vib.frequency.setTargetAtTime(s.voice[4] * (1 - this.warp * 0.4), t, 0.1);
    this.padFilt.frequency.setTargetAtTime(s.pad[0], t, 0.3);
    this.revRet.gain.setTargetAtTime(s.rev, t, 0.3);
    this.air.frequency.setTargetAtTime(s.hp, t, 0.3);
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
      const t = this.nextTime, i = this.tick % 16;
      if (i === 0) {
        this.prev = this.pending !== this.mood ? this.mood : null;
        if (this.prev) { this.mood = this.pending; this.bar = 0; this.applyMood(t); }
      }
      if (this.musicOn) {
        // Crossfade: the old area's drums fade through the first bar of the new arrangement.
        this.quiet = false;
        this.playStep(SONGS[this.mood], t, i, this.prev ? 0.4 + (0.6 * i) / 15 : 1);
        if (this.prev) this.drums(SONGS[this.prev], t, i, 1 - (i + 1) / 16, 0);
      } else if (!this.quiet) { this.quiet = true; this.hush(t); }
      this.tick++;
      if (i === 15) this.bar++;
      this.nextTime += STEP;
    }
  }

  /** One sixteenth of one arrangement. Odd passes through a phrase rest the lead for a half and bring the arpeggio in. */
  private playStep(s: Song, t: number, i: number, lv: number): void {
    const len = s.chords.length, bar = this.bar % len, vary = Math.floor(this.bar / len) % 2 === 1, ch = s.chords[bar]!;
    this.drums(s, t, i, lv, bar === len - 1 && i >= 12 && !s.rim && s.snare.includes('x') ? (i - 10) / 5 : 0);

    const b = s.bass[i];
    if (b === 'r' || b === 'o') {
      let n = 1;
      while (i + n < 16 && s.bass[i + n] === '_') n++;
      const note = s.root - 12 + (ch[0]! > 7 ? ch[0]! - 12 : ch[0]!) + (b === 'o' ? 12 : 0);
      this.tone('sawtooth', hz(note), t, n * STEP * 0.95, 0.17 * lv, this.mus, { cut: s.bassCut, cutTo: s.bassCut * 0.35, sus: 0.6 });
    }

    if (ch !== this.padChord) this.pad(s, ch, t);

    const n = s.lead.get(bar * 16 + i);
    if (n && !(vary && bar < len / 2)) {
      const f = hz(s.root + 12 + n[0]), [, , , glide, , cents, vol, pluck] = s.voice, g = this.leadGain.gain, depth = cents + this.warp * 50;
      this.leadA.frequency.setTargetAtTime(f, t, glide);
      this.leadB.frequency.setTargetAtTime(f, t, glide);
      this.vibDepth.gain.setTargetAtTime(depth * 0.15, t, 0.01);
      this.vibDepth.gain.setTargetAtTime(depth, t + 0.14, 0.16);
      g.setTargetAtTime(vol, t, 0.012);
      if (pluck) g.setTargetAtTime(vol * 0.15, t + 0.04, 0.22);
      g.setTargetAtTime(0, t + n[1] * STEP - 0.03, 0.05);
    }

    const [mode, every, vol] = s.arp;
    if (i % every === 0 && (mode === 2 || (mode === 1 && (vary || bar >= len - 2)))) {
      const k = i / every + bar * 3, notes = ch.length - 1;
      this.tone('triangle', hz(s.root + 12 + ch[1 + (k % notes)]! + 12 * (Math.floor(k / notes) % 2)), t, 0.16, vol * lv, this.echo);
    }
  }

  private drums(s: Song, t: number, i: number, lv: number, fill: number): void {
    const v = s.drum * lv, h = s.hat[i];
    if (s.kick[i] === 'x') this.tone('sine', 150, t, 0.22, 0.6 * v, this.mus, { to: 42 });
    if (s.snare[i] === 'x' || fill) {
      const sv = v * (fill || 1);
      if (s.rim) this.tone('square', 820, t, 0.035, 0.1 * sv, this.amb, { cut: 2400 });
      else { this.hiss(t, 0.15, 0.22 * sv, this.amb, 'bandpass', 1900); this.tone('triangle', 200, t, 0.07, 0.15 * sv, this.amb, { to: 130 }); }
    }
    if (h === 'x' || h === 'o') this.hiss(t, h === 'o' ? 0.2 : 0.04, (h === 'o' ? 0.06 : 0.05) * v * (0.7 + Math.random() * 0.5), this.mus, 'highpass', 8500);
  }

  /** Swaps the held chord: the old one releases under the new one's slow attack. */
  private pad(s: Song, ch: number[], t: number): void {
    const ctx = this.ctx!;
    this.padOff(t);
    const gains = this.padPan.map((p) => { const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.setTargetAtTime(s.pad[1], t, 0.25); g.connect(p); return g; });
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

  /** Counts a one-shot source against the polyphony cap and cleans up after it. */
  private track(src: AudioScheduledSourceNode, tail: AudioNode, end: number): void {
    this.live++;
    src.onended = () => { this.live--; tail.disconnect(); };
    src.stop(end);
  }

  /** One enveloped oscillator: optional pitch slide `to`, low-pass `cut` (sweeping to `cutTo`), `sus` to hold instead of decay. */
  private tone(type: OscillatorType, f: number, t: number, len: number, vol: number, out: AudioNode, { to, cut, cutTo, sus }: ToneOpts = {}): void {
    if (this.live >= MAX_VOICES) return;
    const ctx = this.ctx!, o = ctx.createOscillator(), g = ctx.createGain(), end = t + Math.max(len, 0.03);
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

  /** A burst of filtered noise; the filter can sweep from `f` to `to`. */
  private hiss(t: number, len: number, vol: number, out: AudioNode, type: BiquadFilterType, f: number, to = 0, q = 0.8): void {
    if (this.live >= MAX_VOICES) return;
    const ctx = this.ctx!, src = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = this.noiseBuf;
    fl.type = type;
    fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t);
    if (to) fl.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0006, t + len);
    src.connect(fl).connect(g).connect(out);
    src.start(t, Math.random() * 1.5);
    this.track(src, g, t + len + 0.02);
  }

  /** The wormhole sound: resonant noise whose centre sweeps from `f0` to `f1` while an LFO stirs it at `rate` Hz. */
  private swirl(t: number, len: number, f0: number, f1: number, vol: number, rate: number): void {
    if (this.live >= MAX_VOICES) return;
    const ctx = this.ctx!, src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain();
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
  private drips(t: number, count: number, span: number, lo: number, hi: number, vol: number): void {
    for (let i = 0; i < count; i++) {
      const f = lo + Math.random() * (hi - lo);
      this.tone('sine', f, t + (span * (i + Math.random() * 0.6)) / count, 0.07, vol, this.fxWet, { to: f * 1.7 });
    }
  }

  /** One-shot effects by name. */
  play(name: Sfx): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, o = this.fx, w = this.fxWet;
    switch (name) {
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
    }
  }

  /** Continuous engine for whatever you are riding; speed 0..1, null to stop. */
  engine(kind: Ride | null, speed = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime, set = (p: AudioParam, v: number): void => { p.setTargetAtTime(v, t, 0.08); };
    if (!kind) {
      if (this.rig) { set(this.rig.gain.gain, 0); set(this.rig.depth.gain, 0); }
      return;
    }
    const r = (this.rig ??= this.buildRig(ctx)), s = Math.max(0, Math.min(1, speed));
    const [a, b, f, ratio, rise, lfo, lfoRise, trem, cut, cutRise, wind, windRise, vol] = ENGINES[kind];
    if (this.rigKind !== kind) { this.rigKind = kind; r.a.type = a; r.b.type = b; }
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
    const gain = ctx.createGain(), filt = ctx.createBiquadFilter(), wind = ctx.createGain(), depth = ctx.createGain();
    const a = ctx.createOscillator(), b = ctx.createOscillator(), lfo = ctx.createOscillator(), noise = ctx.createBufferSource();
    gain.gain.value = depth.gain.value = wind.gain.value = 0;
    filt.Q.value = 1.5;
    noise.buffer = this.noiseBuf;
    noise.loop = true;
    a.connect(filt); b.connect(filt); noise.connect(wind).connect(filt);
    filt.connect(gain).connect(this.fx);
    lfo.connect(depth).connect(gain.gain);
    [a, b, lfo, noise].forEach((n) => n.start());
    return { a, b, lfo, depth, wind, filt, gain };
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
