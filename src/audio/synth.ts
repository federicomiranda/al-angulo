import { clamp, range } from '../core/math';

type Osc = OscillatorType;

/**
 * Everything you hear is synthesised here: no samples. The context is created
 * on the first gesture, as browsers require.
 */
export class Synth {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private crowdGain!: GainNode;
  private crowdTone!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private muted: boolean;
  private bomboTimer = 0;
  private bomboStep = 0;
  private bomboLevel = 0;
  private crowdBase = 0.05;
  private hot = false;

  constructor(muted: boolean) {
    this.muted = muted;
    const unlock = (): void => {
      this.ensure();
      void this.ctx?.resume();
    };
    addEventListener('pointerdown', unlock, { capture: true });
    addEventListener('keydown', unlock, { capture: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  get isMuted(): boolean {
    return this.muted;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.04);
  }

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof AudioContext === 'undefined') return null;
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 5;
    this.master.connect(comp).connect(ctx.destination);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2.5, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let brown = 0;
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1;
      brown = (brown + 0.03 * w) / 1.03;
      d[i] = w * 0.45 + brown * 5;
    }
    this.startCrowd(ctx);
    return ctx;
  }

  private startCrowd(ctx: AudioContext): void {
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    this.crowdTone = ctx.createBiquadFilter();
    this.crowdTone.type = 'bandpass';
    this.crowdTone.frequency.value = 520;
    this.crowdTone.Q.value = 0.5;
    this.crowdGain = ctx.createGain();
    this.crowdGain.gain.value = this.crowdBase;
    // Slow swell, so the murmur never sounds like static.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const depth = ctx.createGain();
    depth.gain.value = 0.014;
    lfo.connect(depth).connect(this.crowdGain.gain);
    src.connect(this.crowdTone).connect(this.crowdGain).connect(this.master);
    src.start();
    lfo.start();
  }

  /** Background murmur and drums, 0..1. */
  ambience(level: number, bombo = level): void {
    this.crowdBase = 0.02 + level * 0.075;
    this.bomboLevel = bombo;
    this.settleCrowd();
  }

  /** "En Llamas": the stands sing louder and the drums play faster. */
  heat(on: boolean): void {
    if (this.hot === on) return;
    this.hot = on;
    this.settleCrowd();
  }

  private settleCrowd(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.crowdGain.gain.setTargetAtTime(this.crowdBase * (this.hot ? 1.7 : 1) + (this.hot ? 0.03 : 0), t, 0.4);
    this.crowdTone.frequency.setTargetAtTime(this.hot ? 680 : 520, t, 0.4);
  }

  /** Murga-style bass drum pattern from the stands. */
  update(dt: number): void {
    const level = this.hot ? Math.min(1.5, this.bomboLevel * 1.5 + 0.5) : this.bomboLevel;
    if (!this.ctx || level <= 0.02 || this.muted) return;
    this.bomboTimer -= dt;
    if (this.bomboTimer > 0) return;
    const pattern = this.hot ? [1, 0, 0.6, 0.8, 0, 0.6, 1, 0, 0.7, 0.5, 1, 0, 0.8, 0.6, 0.7, 0.4] : [1, 0, 0, 0.7, 0, 0, 1, 0, 0.6, 0, 1, 0, 0, 0.5, 0.5, 0];
    const hit = pattern[this.bomboStep % pattern.length]!;
    this.bomboStep++;
    const beat = this.hot ? 0.132 : 0.148;
    this.bomboTimer += beat;
    if (this.bomboTimer < -0.3) this.bomboTimer = beat;
    if (hit > 0) {
      const v = hit * level * 0.13;
      this.tone('sine', 82, 46, v, 0.22);
      this.hiss(300, 1, v * 0.35, 0.05, 'lowpass');
      if (this.bomboStep % 4 === 0) this.hiss(7600, 2, v * 0.2, 0.05, 'bandpass');
    }
  }

  private tone(type: Osc, from: number, to: number, vol: number, dur: number, delay = 0, attack = 0.002): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur * 0.7);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(freq: number, q: number, vol: number, dur: number, type: BiquadFilterType = 'bandpass', delay = 0, attack = 0.004, toFreq = freq): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 2);
    s.stop(t + dur + 0.03);
  }

  kick(power: number): void {
    this.tone('sine', 190 + power * 60, 48, 0.55 + power * 0.35, 0.16);
    this.tone('triangle', 420, 120, 0.16, 0.05);
    this.hiss(1800, 0.7, 0.18 + power * 0.22, 0.05);
    this.hiss(700, 0.6, 0.05 + power * 0.06, 0.35, 'bandpass', 0.03, 0.05, 1600);
  }

  pass(): void {
    this.tone('sine', 170, 60, 0.4, 0.11);
    this.hiss(1500, 0.8, 0.12, 0.04);
  }

  bounce(speed: number): void {
    const v = clamp(speed / 12);
    if (v < 0.08) return;
    this.tone('sine', 130, 55, v * 0.4, 0.1);
    this.hiss(900, 0.8, v * 0.1, 0.05);
  }

  /** A sharp swish, the snap of the strings and the cloth settling down. */
  net(speed: number): void {
    const v = clamp(speed / 26, 0.3, 1);
    this.hiss(5200, 0.7, 0.4 * v, 0.16, 'bandpass', 0, 0.003, 2600);
    this.hiss(2900, 0.6, 0.32 * v, 0.36, 'bandpass', 0.015, 0.01, 900);
    this.hiss(8200, 0.9, 0.2 * v, 0.14, 'highpass', 0.004, 0.003);
    this.tone('triangle', 260, 110, 0.16 * v, 0.07);
    for (let i = 0; i < 5; i++) this.hiss(3000 + i * 520, 5, 0.11 * v * (1 - i * 0.13), 0.035, 'bandpass', 0.075 + i * 0.045, 0.002);
  }

  /** Inharmonic partials: a hollow metal tube. */
  clang(speed: number, bar: boolean): void {
    const v = clamp(speed / 24, 0.25, 1);
    const f = bar ? 410 : 520;
    const partials: [number, number, number][] = [
      [1, 0.34, 1.5],
      [2.76, 0.22, 1.05],
      [5.4, 0.13, 0.6],
      [8.93, 0.07, 0.35],
    ];
    for (const [r, g, d] of partials) this.tone('sine', f * r * 1.004, f * r, g * v, d);
    this.tone('triangle', 180, 90, 0.3 * v, 0.08);
    this.hiss(4200, 1.4, 0.2 * v, 0.03);
  }

  glove(): void {
    this.tone('triangle', 240, 90, 0.42, 0.09);
    this.hiss(1300, 0.7, 0.34, 0.07);
    this.hiss(3600, 1, 0.1, 0.05, 'bandpass', 0.01);
  }

  body(): void {
    this.tone('sine', 150, 70, 0.45, 0.1);
    this.hiss(700, 0.8, 0.22, 0.06);
  }

  whistle(times = 1): void {
    const ctx = this.ensure();
    if (!ctx) return;
    for (let i = 0; i < times; i++) {
      const last = i === times - 1;
      const t = ctx.currentTime + i * 0.26;
      const dur = last ? 0.5 : 0.17;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.11, t + 0.018);
      g.gain.setValueAtTime(0.11, t + dur - 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      // The pea inside the whistle: fast pitch and volume flutter.
      const pea = ctx.createOscillator();
      pea.frequency.value = 38;
      const peaDepth = ctx.createGain();
      peaDepth.gain.value = 130;
      pea.connect(peaDepth);
      for (const f of [2780, 3190]) {
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        peaDepth.connect(o.frequency);
        o.connect(g);
        o.start(t);
        o.stop(t + dur);
      }
      pea.start(t);
      pea.stop(t + dur);
      g.connect(this.master);
      this.hiss(3000, 3, 0.05, dur, 'bandpass', i * 0.26, 0.02);
    }
  }

  /** Crowd explosion: noise through vowel formants, then a slow fall. */
  roar(size = 1): void {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const [f, q, v] of [
      [480, 1.3, 0.5],
      [920, 1.6, 0.36],
      [2300, 1.1, 0.14],
    ] as const) {
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const b = ctx.createBiquadFilter();
      b.type = 'bandpass';
      b.Q.value = q;
      b.frequency.setValueAtTime(f * 0.75, t);
      b.frequency.linearRampToValueAtTime(f * 1.12, t + 0.35);
      b.frequency.linearRampToValueAtTime(f * 0.9, t + 3);
      const g = ctx.createGain();
      const dur = 1.9 + size * 1.6;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(v * (0.5 + size * 0.5), t + 0.14);
      g.gain.setValueAtTime(v * (0.5 + size * 0.5), t + 0.8 * size);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(b).connect(g).connect(this.master);
      s.start(t, Math.random() * 2);
      s.stop(t + dur + 0.05);
    }
    // A few loose voices on top.
    for (let i = 0; i < 7; i++) {
      const base = range(190, 420);
      this.tone('sawtooth', base, base * range(1.15, 1.5), 0.012 * size, range(0.5, 1.1), range(0, 0.4), 0.12);
    }
  }

  /** A goal to remember: a bright run that climbs higher the more it is worth. */
  special(mult: number): void {
    const run = [784, 988, 1175, 1568, 1976, 2349].slice(0, 3 + Math.min(3, Math.round(mult / 2)));
    run.forEach((f, i) => {
      this.tone('triangle', f, f, 0.16, 0.32, i * 0.06);
      this.tone('square', f * 2, f * 2, 0.025, 0.16, i * 0.06);
    });
    this.hiss(9000, 1.2, 0.09, 0.5, 'highpass', run.length * 0.06, 0.05);
  }

  /** The streak catches fire. */
  ignite(): void {
    this.hiss(300, 0.7, 0.5, 0.9, 'bandpass', 0, 0.22, 2600);
    this.hiss(90, 0.8, 0.5, 0.8, 'lowpass', 0.1, 0.1, 400);
    for (let i = 0; i < 4; i++) this.tone('sine', 88, 46, 0.5, 0.2, 0.35 + i * 0.11);
    [330, 440, 554, 659].forEach((f, i) => this.tone('sawtooth', f, f, 0.05, 0.4, 0.35 + i * 0.09, 0.01));
  }

  /** And goes out. */
  douse(): void {
    this.hiss(2600, 0.7, 0.2, 0.7, 'bandpass', 0, 0.02, 300);
  }

  /** "Guía de tiro" switches on. */
  guide(): void {
    this.tone('sine', 620, 1480, 0.15, 0.2);
    this.tone('sine', 1480, 1480, 0.09, 0.35, 0.14);
    this.hiss(5200, 3, 0.05, 0.3, 'bandpass', 0, 0.05, 8200);
  }

  /** A tape running backwards: the squeal goes up and stops dead. */
  rewind(seconds: number): void {
    const n = Math.max(3, Math.round(seconds / 0.075));
    for (let i = 0; i < n; i++) {
      const f = 420 + (i / n) * 1100;
      this.tone('sawtooth', f * 1.35, f, 0.035, 0.085, i * 0.075, 0.01);
    }
    this.hiss(700, 1.4, 0.24, seconds, 'bandpass', 0, seconds * 0.6, 4200);
    this.tone('triangle', 240, 90, 0.35, 0.14, seconds);
    this.hiss(1800, 1, 0.16, 0.06, 'bandpass', seconds);
  }

  /** The collective "uuuh". */
  gasp(): void {
    this.hiss(360, 2.4, 0.42, 1.15, 'bandpass', 0, 0.09, 230);
    this.hiss(760, 3, 0.2, 0.95, 'bandpass', 0, 0.1, 480);
    for (let i = 0; i < 5; i++) {
      const f = range(150, 260);
      this.tone('sawtooth', f, f * 0.66, 0.014, 0.9, range(0, 0.12), 0.1);
    }
  }

  tap(): void {
    this.tone('triangle', 520, 760, 0.22, 0.08);
  }

  back(): void {
    this.tone('triangle', 560, 330, 0.2, 0.09);
  }

  tick(): void {
    this.tone('square', 1100, 900, 0.03, 0.03);
  }

  coin(delay = 0): void {
    this.tone('square', 988, 988, 0.1, 0.07, delay);
    this.tone('square', 1319, 1319, 0.12, 0.24, delay + 0.07);
  }

  ring(): void {
    [784, 988, 1175, 1568].forEach((f, i) => this.tone('triangle', f, f, 0.13, 0.28, i * 0.055));
  }

  fanfare(): void {
    const seq: [number, number, number][] = [
      [523, 0, 0.16],
      [659, 0.14, 0.16],
      [784, 0.28, 0.16],
      [1047, 0.42, 0.5],
      [784, 0.42, 0.5],
      [659, 0.42, 0.5],
    ];
    for (const [f, d, l] of seq) {
      this.tone('sawtooth', f, f, 0.05, l, d, 0.012);
      this.tone('square', f, f, 0.03, l, d, 0.012);
    }
  }

  lose(): void {
    [392, 370, 349, 262].forEach((f, i) => this.tone('sawtooth', f, f * 0.98, 0.14, i === 3 ? 0.7 : 0.22, i * 0.2, 0.02));
  }
}
