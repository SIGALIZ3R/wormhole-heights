/**
 * Everything you hear is synthesised here: an original wobbly-theremin theme over a walking bass,
 * a different mood per area, and squelchy effects. No samples.
 */
export type Mood = 'town' | 'lab' | 'candy' | 'mall' | 'moon' | 'flight';

interface MoodSpec { bpm: number; root: number; scale: number[]; lead: number[]; bass: number[]; wave: OscillatorType }

// Scale degrees index into `scale`; -1 is a rest. Each pattern is 16 steps.
const MOODS: Record<Mood, MoodSpec> = {
  town: { bpm: 112, root: 50, scale: [0, 2, 3, 5, 7, 9, 10], lead: [4, -1, 6, 4, 2, -1, 3, -1, 4, -1, 7, 6, 4, 2, 0, -1], bass: [0, -1, 0, 4, 0, -1, 3, 4, 5, -1, 5, 4, 3, -1, 2, 4], wave: 'sine' },
  lab: { bpm: 96, root: 45, scale: [0, 1, 4, 5, 7, 8, 11], lead: [0, -1, 2, -1, 4, 2, -1, 5, 4, -1, 2, -1, 1, 0, -1, -1], bass: [0, 0, -1, 0, 3, -1, 0, -1, 0, 0, -1, 4, 3, -1, 1, -1], wave: 'triangle' },
  candy: { bpm: 138, root: 55, scale: [0, 2, 4, 7, 9], lead: [0, 2, 4, 2, 3, 4, 2, -1, 4, 3, 2, 0, 1, 2, 0, -1], bass: [0, -1, 2, -1, 0, -1, 3, -1, 0, -1, 2, -1, 3, 2, 1, -1], wave: 'square' },
  mall: { bpm: 84, root: 48, scale: [0, 2, 3, 6, 7, 8, 11], lead: [6, -1, -1, 4, -1, 3, -1, -1, 2, -1, 3, -1, 0, -1, -1, -1], bass: [0, -1, -1, 0, -1, -1, 3, -1, 0, -1, -1, 2, -1, -1, 1, -1], wave: 'sawtooth' },
  moon: { bpm: 70, root: 52, scale: [0, 2, 4, 6, 7, 9, 11], lead: [0, -1, -1, 4, -1, -1, 6, -1, 3, -1, -1, 2, -1, -1, -1, -1], bass: [0, -1, -1, -1, 4, -1, -1, -1, 3, -1, -1, -1, 2, -1, -1, -1], wave: 'sine' },
  flight: { bpm: 126, root: 52, scale: [0, 2, 4, 5, 7, 9, 11], lead: [0, 2, 4, 6, 4, -1, 7, 6, 4, -1, 2, 4, 6, 4, 2, -1], bass: [0, 0, 4, 0, 3, 3, 4, 3, 5, 5, 4, 5, 3, 3, 4, 2], wave: 'sine' },
};

const hz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicGain!: GainNode;
  private sfxGain!: GainNode;
  private filter!: BiquadFilterNode;
  private lead!: OscillatorNode;
  private leadGain!: GainNode;
  private vibrato!: OscillatorNode;
  private vibratoGain!: GainNode;
  private hum: { osc: OscillatorNode; gain: GainNode } | null = null;
  private mood: Mood = 'lab';
  private step = 0;
  private nextTime = 0;
  private timer = 0;
  volume = 0.7;
  musicOn = true;

  /** Browsers only allow sound after a click or key press: call this from one. */
  start(): void {
    if (this.ctx) { void this.ctx.resume(); return; }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 9000;
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = 0.5;
    this.musicGain.connect(this.filter).connect(this.master);
    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = 0.8;
    this.sfxGain.connect(this.master);
    // The lead is one oscillator that slides between notes, with vibrato: a theremin, more or less.
    this.lead = ctx.createOscillator();
    this.leadGain = ctx.createGain();
    this.leadGain.gain.value = 0;
    this.vibrato = ctx.createOscillator();
    this.vibrato.frequency.value = 5.5;
    this.vibratoGain = ctx.createGain();
    this.vibratoGain.gain.value = 6;
    this.vibrato.connect(this.vibratoGain).connect(this.lead.frequency);
    this.lead.connect(this.leadGain).connect(this.musicGain);
    this.lead.start(); this.vibrato.start();
    this.nextTime = ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 60);
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
  }

  setMood(m: Mood): void {
    if (m !== this.mood) { this.mood = m; this.step = 0; if (this.ctx) this.lead.type = MOODS[m].wave; }
  }

  /** Item effects bend the music: `muffle` 0..1 closes the filter, `warp` 0..1 widens the vibrato. */
  setTrip(muffle: number, warp: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.filter.frequency.setTargetAtTime(9000 - muffle * 8200, t, 0.2);
    this.vibratoGain.gain.setTargetAtTime(6 + warp * 60, t, 0.2);
    this.vibrato.frequency.setTargetAtTime(5.5 - warp * 3, t, 0.2);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const m = MOODS[this.mood];
    const stepLen = 60 / m.bpm / 2;
    while (this.nextTime < ctx.currentTime + 0.15) {
      const t = this.nextTime, i = this.step % 16;
      if (this.musicOn) {
        const l = m.lead[i]!, bs = m.bass[i]!;
        if (l >= 0) {
          const f = hz(m.root + 12 + m.scale[l % m.scale.length]! + (l >= m.scale.length ? 12 : 0));
          this.lead.frequency.setTargetAtTime(f, t, 0.035);
          this.leadGain.gain.setTargetAtTime(0.16, t, 0.02);
        } else this.leadGain.gain.setTargetAtTime(0.0, t, 0.08);
        if (bs >= 0) this.blip(hz(m.root - 12 + m.scale[bs % m.scale.length]!), t, stepLen * 0.9, 'square', 0.1, this.musicGain);
        if (i % 4 === 0) this.noise(t, 0.09, 0.22, 140, this.musicGain); // kick-ish thump
        if (i % 4 === 2) this.noise(t, 0.04, 0.07, 6000, this.musicGain); // hat
      } else this.leadGain.gain.setTargetAtTime(0, t, 0.05);
      this.step++;
      this.nextTime += stepLen;
    }
  }

  private blip(freq: number, t: number, len: number, type: OscillatorType, vol: number, out: AudioNode, slideTo?: number): void {
    const ctx = this.ctx!;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + len);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    o.connect(g).connect(out);
    o.start(t); o.stop(t + len + 0.02);
  }

  private noise(t: number, len: number, vol: number, cutoff: number, out: AudioNode): void {
    const ctx = this.ctx!;
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = buf;
    f.type = cutoff < 1000 ? 'lowpass' : 'highpass';
    f.frequency.value = cutoff;
    g.gain.value = vol;
    src.connect(f).connect(g).connect(out);
    src.start(t);
  }

  /** One-shot effects by name. */
  play(name: 'jump' | 'land' | 'zap' | 'goo' | 'freeze' | 'shrink' | 'portal' | 'warp' | 'pickup' | 'gulp' | 'hurt' | 'smash' | 'win' | 'swap' | 'pop' | 'enter'): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime, o = this.sfxGain;
    switch (name) {
      case 'jump': this.blip(260, t, 0.16, 'square', 0.12, o, 620); break;
      case 'land': this.noise(t, 0.08, 0.25, 220, o); break;
      case 'zap': this.blip(1400, t, 0.14, 'sawtooth', 0.14, o, 180); break;
      case 'goo': this.blip(180, t, 0.3, 'sine', 0.25, o, 60); this.noise(t, 0.12, 0.1, 500, o); break;
      case 'freeze': this.blip(2200, t, 0.35, 'triangle', 0.14, o, 3600); this.noise(t, 0.3, 0.06, 7000, o); break;
      case 'shrink': this.blip(500, t, 0.4, 'square', 0.12, o, 2400); break;
      case 'portal': this.blip(140, t, 0.45, 'sawtooth', 0.14, o, 900); this.blip(900, t + 0.1, 0.4, 'sine', 0.12, o, 220); break;
      case 'warp': this.blip(1200, t, 0.5, 'sine', 0.2, o, 90); this.noise(t, 0.4, 0.12, 2500, o); break;
      case 'pickup': this.blip(880, t, 0.08, 'square', 0.12, o); this.blip(1320, t + 0.08, 0.14, 'square', 0.12, o); break;
      case 'gulp': this.blip(300, t, 0.1, 'sine', 0.3, o, 140); this.blip(260, t + 0.14, 0.1, 'sine', 0.3, o, 120); this.blip(500, t + 0.34, 0.25, 'triangle', 0.15, o, 900); break;
      case 'hurt': this.blip(300, t, 0.25, 'sawtooth', 0.2, o, 80); break;
      case 'smash': this.noise(t, 0.3, 0.4, 400, o); this.blip(120, t, 0.2, 'square', 0.2, o, 50); break;
      case 'win': [0, 4, 7, 12].forEach((n, i) => this.blip(hz(72 + n), t + i * 0.1, 0.25, 'square', 0.13, o)); break;
      case 'swap': this.blip(500, t, 0.07, 'triangle', 0.15, o, 800); this.blip(800, t + 0.07, 0.09, 'triangle', 0.15, o, 500); break;
      case 'pop': this.blip(700, t, 0.1, 'sine', 0.2, o, 200); break;
      case 'enter': this.blip(200, t, 0.2, 'triangle', 0.2, o, 420); break;
    }
  }

  /** Continuous engine hum for whatever you are riding; speed 0..1, null to stop. */
  engine(kind: 'car' | 'board' | 'glorp' | 'saucer' | null, speed = 0): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (!kind || kind === 'glorp') {
      if (this.hum) this.hum.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      return;
    }
    if (!this.hum) {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(gain).connect(this.sfxGain);
      osc.start();
      this.hum = { osc, gain };
    }
    const base = kind === 'car' ? 55 : kind === 'board' ? 180 : 110;
    this.hum.osc.type = kind === 'car' ? 'sawtooth' : 'triangle';
    this.hum.osc.frequency.setTargetAtTime(base * (1 + speed * 1.2), ctx.currentTime, 0.08);
    this.hum.gain.gain.setTargetAtTime(kind === 'car' ? 0.07 : 0.05, ctx.currentTime, 0.1);
  }

  dispose(): void { clearInterval(this.timer); }
}
