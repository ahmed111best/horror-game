// Procedural WebAudio horror soundscape — NO music, no audio files.
// audio-design skill: bus routing (ambience / sfx / voice-ish whispers),
// squared volume-slider mapping, per-play pitch/volume variation (no machine-gun repeats),
// one shared noise buffer (performance: no per-sound allocation of buffers).
export class HorrorAudio {
  constructor() { this.ctx = null; this.reduceHorror = false; this.silenceUntil = 0; }

  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.9;
    // gentle limiter so jumpscares are strong but not ear-damaging
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 12; comp.attack.value = 0.002; comp.release.value = 0.24;
    this.master.connect(comp).connect(ctx.destination);
    this.buses = {};
    for (const [name, vol] of [['ambience', 0.5], ['sfx', 0.9], ['whisper', 0.8]]) {
      const g = ctx.createGain(); g.gain.value = vol; g.connect(this.master);
      this.buses[name] = g;
    }
    // shared noise buffer (2s white noise, reused by everything)
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.55 + last * 2.2; }
    this._ambience();
  }

  setVolume(v01) { if (this.master) this.master.gain.value = v01 * v01 * 1.1; } // squared mapping
  get silenced() { return this.ctx && this.ctx.currentTime < this.silenceUntil; }

  // Sudden total silence before an event — the scariest sound is none.
  suddenSilence(seconds = 1.6) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.silenceUntil = t + seconds;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(this.master.gain.value, t);
    this.master.gain.linearRampToValueAtTime(0.0001, t + 0.06);
    this.master.gain.setValueAtTime(0.0001, t + seconds);
    this.master.gain.exponentialRampToValueAtTime(0.9, t + seconds + 0.35);
  }

  _noise({ dur = 0.3, type = 'lowpass', freq = 800, q = 0.7, gain = 0.3, bus = 'sfx', pan = 0, attack = 0.005, freqEnd = null, playbackRate = 1 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    src.playbackRate.value = playbackRate * (0.92 + Math.random() * 0.16); // variation
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = src.connect(f).connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node = g.connect(p); }
    node.connect(this.buses[bus]);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }

  _tone({ freq = 100, freqEnd = null, dur = 0.3, type = 'sine', gain = 0.2, bus = 'sfx', pan = 0, attack = 0.008 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = o.connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node = g.connect(p); }
    node.connect(this.buses[bus]);
    o.start(t); o.stop(t + dur + 0.05);
  }

  _ambience() {
    const ctx = this.ctx;
    // low room tone / wind through broken windows
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true; src.playbackRate.value = 0.35;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 240;
    const g = ctx.createGain(); g.gain.value = 0.055;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain(); lfoG.gain.value = 90;
    lfo.connect(lfoG).connect(f.frequency);
    src.connect(f).connect(g).connect(this.buses.ambience);
    src.start(); lfo.start();
    // fluorescent hum (very quiet, stops when lights die — set via humGain)
    const hum = ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 100;
    const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 300; hf.Q.value = 6;
    this.humGain = ctx.createGain(); this.humGain.gain.value = 0.006;
    hum.connect(hf).connect(this.humGain).connect(this.buses.ambience);
    hum.start();
  }
  setHum(on) { if (this.humGain) this.humGain.gain.linearRampToValueAtTime(on ? 0.006 : 0.0001, this.ctx.currentTime + 0.2); }

  // ---- player body ----
  footstep(running, crouching) {
    const v = crouching ? 0.05 : running ? 0.30 : 0.16;
    this._noise({ dur: 0.13, freq: running ? 420 : 320, freqEnd: 90, gain: v });
    this._tone({ freq: 68, freqEnd: 42, dur: 0.11, gain: v * 0.7 });
    if (Math.random() < 0.25) this._noise({ dur: 0.2, type: 'highpass', freq: 2400, gain: 0.018 }); // grit / debris
  }
  breath(intensity = 0.3) { // intensity 0 calm .. 1 panicked
    const v = 0.02 + intensity * 0.11;
    this._noise({ dur: 0.55 + intensity * 0.2, type: 'bandpass', freq: 620, freqEnd: 380, q: 1.1, gain: v, attack: 0.18 });
    setTimeout(() => this._noise({ dur: 0.5, type: 'bandpass', freq: 480, freqEnd: 300, q: 1.1, gain: v * 0.85, attack: 0.14 }), 620 - intensity * 220);
  }
  heartbeat(danger) {
    const v = 0.10 + danger * 0.42;
    this._tone({ freq: 58, freqEnd: 36, dur: 0.16, gain: v });                       // lub
    setTimeout(() => this._tone({ freq: 52, freqEnd: 34, dur: 0.14, gain: v * 0.72 }), 170); // dub
  }

  // ---- world ----
  doorCreak(open = true) {
    const base = open ? 190 : 260;
    for (let i = 0; i < 3; i++) setTimeout(() =>
      this._tone({ freq: base + Math.random() * 90, freqEnd: base * (open ? 1.7 : 0.6), dur: 0.34, type: 'sawtooth', gain: 0.022 }), i * 130);
    this._noise({ dur: 0.5, type: 'bandpass', freq: 900, freqEnd: 500, q: 4, gain: 0.03 });
    setTimeout(() => this._tone({ freq: 120, freqEnd: 70, dur: 0.12, gain: 0.08 }), open ? 480 : 60); // latch
  }
  doorSlam(pan = 0) {
    this._noise({ dur: 0.28, freq: 500, freqEnd: 70, gain: 0.55, pan });
    this._tone({ freq: 74, freqEnd: 34, dur: 0.4, gain: 0.5, pan });
    setTimeout(() => this._noise({ dur: 0.16, type: 'bandpass', freq: 1700, q: 3, gain: 0.06, pan }), 40);
  }
  distantClank(pan = 0) {
    const f = 700 + Math.random() * 1400;
    this._tone({ freq: f, dur: 0.7, type: 'triangle', gain: 0.05, pan });
    this._tone({ freq: f * 1.51, dur: 0.45, type: 'sine', gain: 0.03, pan });
    this._noise({ dur: 0.08, type: 'highpass', freq: 3000, gain: 0.04, pan });
  }
  drip(pan = 0) {
    this._tone({ freq: 1150 + Math.random() * 500, freqEnd: 620, dur: 0.14, gain: 0.045, pan, bus: 'ambience' });
  }
  wheelchairSqueak(pan = 0) {
    for (let i = 0; i < 4; i++) setTimeout(() =>
      this._tone({ freq: 880 + Math.sin(i) * 160, freqEnd: 760, dur: 0.16, type: 'sine', gain: 0.028, pan }), i * 210);
  }
  whisper(pan = 0, close = false) {
    // formant-swept bandpassed noise ≈ unintelligible whispering, close to the ear
    const syllables = close ? 5 : 3;
    for (let i = 0; i < syllables; i++) {
      setTimeout(() => {
        const f = 900 + Math.random() * 1600;
        this._noise({ dur: 0.16 + Math.random() * 0.14, type: 'bandpass', freq: f, freqEnd: f * (0.6 + Math.random() * 0.9), q: 5.5, gain: (close ? 0.16 : 0.07) * (this.reduceHorror ? 0.5 : 1), bus: 'whisper', pan: pan + (Math.random() - 0.5) * 0.3, attack: 0.03 });
      }, i * (150 + Math.random() * 130));
    }
  }
  childHum(pan = 0) { // distant, wrong, a few notes then stops mid-phrase
    const notes = [392, 370, 392, 311];
    notes.forEach((f, i) => setTimeout(() =>
      this._tone({ freq: f, dur: 0.55, type: 'sine', gain: 0.028 * (this.reduceHorror ? 0.5 : 1), pan, bus: 'whisper', attack: 0.12 }), i * 520));
  }
  growl(pan = 0, gain = 0.16) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(64, t); o.frequency.linearRampToValueAtTime(47, t + 1.1);
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(128);
    for (let i = 0; i < 128; i++) { const x = i / 64 - 1; curve[i] = Math.tanh(3.2 * x); }
    shaper.curve = curve;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 380;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain * (this.reduceHorror ? 0.6 : 1), t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.25);
    let node = o.connect(shaper).connect(f).connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node = g.connect(p); }
    node.connect(this.buses.sfx);
    o.start(t); o.stop(t + 1.3);
    this._noise({ dur: 1.1, type: 'bandpass', freq: 300, freqEnd: 160, q: 1.4, gain: gain * 0.5, pan, attack: 0.2 });
  }
  monsterStep(pan = 0, gain = 0.1) { // wet drag + joint cracks, wrong rhythm
    this._noise({ dur: 0.26, freq: 280, freqEnd: 60, gain, pan });
    this._noise({ dur: 0.38, type: 'bandpass', freq: 650, freqEnd: 300, q: 2, gain: gain * 0.4, pan });
    if (Math.random() < 0.55) setTimeout(() =>
      this._noise({ dur: 0.045, type: 'highpass', freq: 1500, gain: gain * 0.55, pan }), 60 + Math.random() * 130);
    if (Math.random() < 0.3) setTimeout(() =>
      this._tone({ freq: 320 + Math.random() * 260, freqEnd: 140, dur: 0.09, type: 'sawtooth', gain: gain * 0.16, pan }), 120 + Math.random() * 160);
  }
  entityBreath(pan = 0, gain = 0.12) { // ragged wet breathing when it is near
    this._noise({ dur: 0.7, type: 'bandpass', freq: 420, freqEnd: 240, q: 1.6, gain, pan, attack: 0.22 });
    setTimeout(() => this._noise({ dur: 0.5, type: 'bandpass', freq: 300, freqEnd: 520, q: 2.2, gain: gain * 0.8, pan, attack: 0.1 }), 720);
    if (Math.random() < 0.5) setTimeout(() =>
      this._tone({ freq: 180, freqEnd: 90, dur: 0.22, type: 'sawtooth', gain: gain * 0.22, pan }), 300);
  }
  sting(big = false) { // jumpscare — dissonant cluster + sub drop + noise, no music
    const v = (big ? 0.62 : 0.34) * (this.reduceHorror ? 0.5 : 1);
    [1046, 1108, 1174, 1568, 2093, 2217].forEach(f =>
      this._tone({ freq: f * (0.97 + Math.random() * 0.06), freqEnd: f * 0.76, dur: big ? 1.25 : 0.6, type: 'sawtooth', gain: v * 0.15 }));
    this._tone({ freq: 62, freqEnd: 24, dur: big ? 1.5 : 0.7, gain: v * 1.15 });
    this._noise({ dur: big ? 1.0 : 0.45, type: 'highpass', freq: 1600, gain: v * 0.55 });
    this._noise({ dur: big ? 1.1 : 0.5, freq: 700, freqEnd: 50, gain: v * 0.85 });
    if (big) setTimeout(() => this._noise({ dur: 0.5, type: 'bandpass', freq: 900, freqEnd: 300, q: 2, gain: v * 0.4 }), 180);
  }
  scream() { // inhuman layered scream: rising shriek + guttural underlayer
    const v = this.reduceHorror ? 0.22 : 0.46;
    [620, 930, 1240, 1860].forEach((f, i) =>
      this._tone({ freq: f, freqEnd: f * (1.7 - i * 0.12), dur: 1.0, type: 'sawtooth', gain: v * (0.34 - i * 0.07), attack: 0.035 }));
    this._tone({ freq: 98, freqEnd: 52, dur: 1.1, type: 'sawtooth', gain: v * 0.55, attack: 0.05 });
    this._noise({ dur: 1.05, type: 'bandpass', freq: 1400, freqEnd: 2900, q: 1.1, gain: v * 0.55, attack: 0.03 });
    setTimeout(() => this._noise({ dur: 0.45, type: 'bandpass', freq: 500, freqEnd: 220, q: 1.8, gain: v * 0.35, attack: 0.08 }), 650);
  }
  moan(pan = 0, close = false) { // long inhuman moan, pitch bends wrong
    const v = (close ? 0.20 : 0.09) * (this.reduceHorror ? 0.5 : 1);
    const base = 130 + Math.random() * 70;
    this._tone({ freq: base, freqEnd: base * 0.62, dur: 1.9, type: 'sawtooth', gain: v * 0.5, pan, attack: 0.45 });
    this._tone({ freq: base * 2.02, freqEnd: base * 1.24, dur: 1.7, type: 'sine', gain: v * 0.42, pan, attack: 0.5 });
    this._tone({ freq: base * 3.11, freqEnd: base * 1.9, dur: 1.4, type: 'sine', gain: v * 0.18, pan, attack: 0.6 });
    this._noise({ dur: 1.8, type: 'bandpass', freq: 480, freqEnd: 260, q: 2.4, gain: v * 0.45, pan, attack: 0.4 });
  }
  owl(pan = 0) {
    [0, 420].forEach((delay, i) => setTimeout(() =>
      this._tone({ freq: i ? 340 : 392, freqEnd: 300, dur: 0.34, type: 'sine', gain: 0.05, pan, bus: 'ambience', attack: 0.06 }), delay));
  }
  wolfHowl(pan = 0) {
    const v = this.reduceHorror ? 0.03 : 0.065;
    this._tone({ freq: 420, freqEnd: 720, dur: 1.1, type: 'sine', gain: v, pan, bus: 'ambience', attack: 0.35 });
    setTimeout(() => this._tone({ freq: 720, freqEnd: 380, dur: 1.3, type: 'sine', gain: v * 0.85, pan, bus: 'ambience', attack: 0.2 }), 1050);
  }
  windGust(pan = 0) {
    this._noise({ dur: 2.6, type: 'bandpass', freq: 320, freqEnd: 720, q: 0.8, gain: 0.075, pan, bus: 'ambience', attack: 0.9 });
    this._noise({ dur: 2.2, type: 'highpass', freq: 2400, gain: 0.018, pan, bus: 'ambience', attack: 0.7 }); // leaves
  }
  branchSnap(pan = 0) {
    this._noise({ dur: 0.07, type: 'highpass', freq: 1100, gain: 0.20, pan });
    setTimeout(() => this._noise({ dur: 0.12, freq: 500, freqEnd: 140, gain: 0.10, pan }), 70);
  }
  click() { this._noise({ dur: 0.045, type: 'highpass', freq: 2600, gain: 0.14 }); }
  pickup() { this._tone({ freq: 880, dur: 0.12, type: 'triangle', gain: 0.09 }); setTimeout(() => this._tone({ freq: 1318, dur: 0.18, type: 'triangle', gain: 0.07 }), 80); }
  keyJingle() { [2093, 2637, 3135, 2349].forEach((f, i) => setTimeout(() => this._tone({ freq: f, dur: 0.22, type: 'sine', gain: 0.055 }), i * 70)); }
  lockedRattle() { for (let i = 0; i < 3; i++) setTimeout(() => { this._noise({ dur: 0.07, freq: 700, gain: 0.16 }); this._tone({ freq: 180, freqEnd: 110, dur: 0.09, gain: 0.1 }); }, i * 130); }
  paperRustle() { this._noise({ dur: 0.4, type: 'highpass', freq: 1800, gain: 0.06, attack: 0.06 }); }
  lightBuzzDie() { this._tone({ freq: 120, freqEnd: 40, dur: 0.5, type: 'sawtooth', gain: 0.03 }); this._noise({ dur: 0.1, type: 'highpass', freq: 4000, gain: 0.05 }); }
}
