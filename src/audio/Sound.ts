/** Everything is synthesised. Nothing plays until the visitor asks for it. */
export class Sound {
  on = false;
  private c: AudioContext | null = null;
  private out!: GainNode;
  private noise!: AudioBuffer;
  private hum!: { g: GainNode; o: OscillatorNode[] };
  private pull!: { g: GainNode; f: BiquadFilterNode; o: OscillatorNode };
  private motor!: { g: GainNode; o: OscillatorNode; f: BiquadFilterNode; tick: number };
  private paper!: { g: GainNode; f: BiquadFilterNode };

  private visibility = () => {
    if (this.c) void (document.hidden ? this.c.suspend() : this.on && this.c.resume());
  };

  destroy() {
    document.removeEventListener('visibilitychange', this.visibility);
    void this.c?.close();
    this.c = null;
  }

  private make() {
    const c = new AudioContext();
    this.c = c;
    document.addEventListener('visibilitychange', this.visibility);
    this.out = c.createGain();
    this.out.gain.value = 0;
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -10;
    lim.ratio.value = 8;
    this.out.connect(lim).connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const loop = () => { const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true; s.start(); return s; };
    { // room
      const g = c.createGain(); g.gain.value = 0; g.connect(this.out);
      const o = [54.6, 54.95, 109.7].map((f, i) => { const q = c.createOscillator(); q.frequency.value = f; const k = c.createGain(); k.gain.value = i === 2 ? 0.12 : 0.4; q.connect(k).connect(g); q.start(); return q; });
      this.hum = { g, o };
    }
    { // tension
      const g = c.createGain(); g.gain.value = 0; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 7; f.frequency.value = 160; loop().connect(f).connect(g);
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 34; const k = c.createGain(); k.gain.value = 0.10; const lp = c.createBiquadFilter(); lp.frequency.value = 220; o.connect(lp).connect(k).connect(g); o.start(); g.connect(this.out);
      this.pull = { g, f, o };
    }
    { // belt
      const g = c.createGain(); g.gain.value = 0; const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 42; const f = c.createBiquadFilter(); f.frequency.value = 180; o.connect(f).connect(g); const n = c.createBiquadFilter(); n.type = 'bandpass'; n.frequency.value = 900; n.Q.value = 0.6; const nk = c.createGain(); nk.gain.value = 0.10; loop().connect(n).connect(nk).connect(g); o.start(); g.connect(this.out);
      this.motor = { g, o, f, tick: 0 };
    }
    { // paper
      const g = c.createGain(); g.gain.value = 0; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3400; f.Q.value = 0.8; loop().connect(f).connect(g).connect(this.out);
      this.paper = { g, f };
    }
  }

  toggle(): boolean {
    if (!this.c) this.make();
    this.on = !this.on;
    void this.c!.resume();
    this.out.gain.setTargetAtTime(this.on ? 0.8 : 0, this.c!.currentTime, 0.04);
    return this.on;
  }

  private set(p: AudioParam, v: number, t = 0.03) { p.setTargetAtTime(v, this.c!.currentTime, t); }

  /** Continuous sources, once a frame. */
  frame(s: { room: number; tension: number; belt: number; beltDir: number; peel: number }) {
    if (!this.on || !this.c) return;
    this.set(this.hum.g.gain, 0.10 * s.room, 0.2);
    this.set(this.pull.g.gain, 0.55 * s.tension * s.tension);
    this.set(this.pull.f.frequency, 140 + 900 * s.tension ** 3);
    this.set(this.pull.o.frequency, 30 + 46 * s.tension ** 2);
    const v = Math.min(1, Math.abs(s.belt));
    this.set(this.motor.g.gain, 0.16 * v);
    this.set(this.motor.o.frequency, (s.beltDir > 0 ? 40 : 52) + 26 * v);
    this.set(this.motor.f.frequency, 160 + 420 * v);
    this.set(this.paper.g.gain, Math.min(0.5, s.peel), 0.012);
  }

  private burst(o: { t?: number; d: number; f0: number; f1: number; q: number; g: number; type?: BiquadFilterType }) {
    if (!this.on || !this.c) return;
    const c = this.c; const t = c.currentTime + (o.t ?? 0);
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = o.type ?? 'bandpass'; f.Q.value = o.q; f.frequency.setValueAtTime(o.f0, t); f.frequency.exponentialRampToValueAtTime(o.f1, t + o.d);
    const g = c.createGain(); g.gain.setValueAtTime(o.g, t); g.gain.exponentialRampToValueAtTime(0.0008, t + o.d);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + o.d + 0.05);
  }
  private thump(f0: number, f1: number, d: number, g0: number, dt = 0) {
    if (!this.on || !this.c) return;
    const c = this.c; const t = c.currentTime + dt;
    const o = c.createOscillator(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d * 0.6);
    const g = c.createGain(); g.gain.setValueAtTime(g0, t); g.gain.exponentialRampToValueAtTime(0.0008, t + d);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + d + 0.05);
  }
  snap() { this.burst({ d: 0.42, f0: 5200, f1: 240, q: 0.7, g: 1.1 }); this.thump(190, 40, 0.2, 0.7); this.burst({ t: 0.05, d: 0.5, f0: 900, f1: 90, q: 1.4, g: 0.5 }); }
  slam() { this.thump(120, 31, 0.9, 1.3); this.burst({ d: 0.09, f0: 2600, f1: 500, q: 0.5, g: 0.9 }); }
  seat() { this.thump(150, 48, 0.34, 0.9); this.burst({ d: 0.05, f0: 3800, f1: 1500, q: 0.8, g: 0.6 }); this.burst({ t: 0.07, d: 0.03, f0: 5200, f1: 3000, q: 2, g: 0.2 }); }
  burstTear() { this.burst({ d: 0.16, f0: 4200, f1: 1800, q: 0.6, g: 0.8 }); }
  tick() { this.burst({ d: 0.03, f0: 2400, f1: 1200, q: 3, g: 0.25 }); }
  cut() { this.thump(70, 36, 0.4, 0.7); }
}
