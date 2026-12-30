// Procedural WebAudio horror soundscape — NO music, no audio files.
// Design: bus routing (ambience / sfx / whisper) into a gentle limiter, one
// shared noise buffer, one generated-impulse convolver reverb (cheap: a
// single node, fed by per-sound wet sends), a formant "voice" synth for
// screams/moans/growls so they read as a throat, not an oscillator, stereo
// pan sweeps for close whispers, and per-play pitch/volume variation so
// nothing machine-guns. Every public method name/signature is the contract
// main.js already calls; reduceHorror softens the worst of it.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);

export class HorrorAudio {
  constructor() {
    this.ctx = null;
    this.reduceHorror = false;
    this.silenceUntil = 0;
    this.volume = 0.9; // user slider level (squared), restored after silence
    this._stepSide = 1; // alternate wet footsteps L/R
  }

  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    // gentle limiter so jumpscares are strong but not ear-damaging
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 12; comp.attack.value = 0.002; comp.release.value = 0.24;
    this.master.connect(comp).connect(ctx.destination);
    // Generated impulse reverb: 1.9s of decaying noise, darker tail.
    // One convolver for everything — the building/forest "space" is free.
    const verb = ctx.createConvolver();
    const vlen = Math.floor(ctx.sampleRate * 1.9);
    const impulse = ctx.createBuffer(2, vlen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < vlen; i++) {
        const w = Math.random() * 2 - 1;
        lp += 0.32 * (w - lp); // darken as it decays
        d[i] = lp * Math.pow(1 - i / vlen, 2.6) * 1.4;
      }
    }
    verb.buffer = impulse;
    this.verbIn = ctx.createGain(); this.verbIn.gain.value = 1;
    const verbOut = ctx.createGain(); verbOut.gain.value = 0.55;
    this.verbIn.connect(verb).connect(verbOut).connect(this.master);
    this.buses = {};
    for (const [name, vol] of [['ambience', 0.5], ['sfx', 0.9], ['whisper', 0.85]]) {
      const g = ctx.createGain(); g.gain.value = vol; g.connect(this.master);
      this.buses[name] = g;
    }
    // shared noise buffer (2s, pinkish-leaning so lowpass layers stay fat)
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = w * 0.55 + last * 2.2; }
    this._ambience();
  }

  setVolume(v01) {
    this.volume = clamp(v01, 0, 1) ** 2 * 1.1; // squared mapping
    if (this.master && !this.silenced) this.master.gain.value = this.volume;
  }
  get silenced() { return !!this.ctx && this.ctx.currentTime < this.silenceUntil; }
  get _soft() { return this.reduceHorror ? 0.5 : 1; }

  // Sudden total silence before an event — the scariest sound is none.
  // Hard cut (25ms, feels instant), dead air, then the room creeps back
  // unevenly instead of fading in politely. Restores the USER's volume.
  suddenSilence(seconds = 1.6) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, g = this.master.gain;
    const dur = Math.max(0.15, seconds);
    this.silenceUntil = t + dur;
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(g.value, 0.0001), t);
    g.exponentialRampToValueAtTime(0.0001, t + 0.025); // the cut itself
    g.setValueAtTime(0.0001, t + dur);
    // room tone returns in two wrong steps: a breath of it, then all of it
    g.linearRampToValueAtTime(Math.max(0.0002, this.volume * 0.16), t + dur + 0.09);
    g.setValueAtTime(Math.max(0.0002, this.volume * 0.16), t + dur + 0.16);
    g.exponentialRampToValueAtTime(Math.max(0.0002, this.volume), t + dur + 0.42);
  }

  // Route a finished node: dry to its bus + wet send to the reverb,
  // through a stereo panner that can sweep across the head.
  _out(node, { bus = 'sfx', pan = 0, panEnd = null, dur = 0.3, delay = 0, wet = null } = {}) {
    const ctx = this.ctx, t = ctx.currentTime + delay;
    let head = node;
    if ((pan || panEnd !== null) && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.setValueAtTime(clamp(pan, -1, 1), t);
      if (panEnd !== null) p.pan.linearRampToValueAtTime(clamp(panEnd, -1, 1), t + dur);
      head = node.connect(p);
    }
    head.connect(this.buses[bus] || this.buses.sfx);
    const wetAmt = wet ?? (bus === 'ambience' ? 0.35 : bus === 'whisper' ? 0.12 : 0.22);
    if (wetAmt > 0.01) {
      const send = ctx.createGain(); send.gain.value = wetAmt;
      head.connect(send).connect(this.verbIn);
    }
    return head;
  }

  _noise({ dur = 0.3, type = 'lowpass', freq = 800, q = 0.7, gain = 0.3, bus = 'sfx', pan = 0, panEnd = null, attack = 0.005, freqEnd = null, playbackRate = 1, delay = 0, wet = null, decayPow = 1 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    src.playbackRate.value = playbackRate * rnd(0.92, 1.08); // variation
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    if (decayPow !== 1) g.gain.setValueCurveAtTime(
      Float32Array.from({ length: 16 }, (_, i) => Math.max(0.0001, gain * Math.pow(1 - i / 15, decayPow))),
      t + attack, Math.max(0.01, dur - attack));
    else g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g);
    this._out(g, { bus, pan, panEnd, dur, delay, wet });
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }

  _tone({ freq = 100, freqEnd = null, dur = 0.3, type = 'sine', gain = 0.2, bus = 'sfx', pan = 0, panEnd = null, attack = 0.008, delay = 0, wet = null, detune = 0 }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.detune.value = detune;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    this._out(g, { bus, pan, panEnd, dur, delay, wet });
    o.start(t); o.stop(t + dur + 0.05);
  }

  // Formant voice: a sawtooth "throat" through 3 sweeping bandpass
  // resonances (vowel space) + breath noise + optional vibrato/tremolo.
  // This is what makes scream/moan/growl sound produced by a body.
  _voice({ f0 = 300, f0End = null, dur = 1, gain = 0.2, pan = 0, panEnd = null, bus = 'sfx', delay = 0, attack = 0.05, formants = [730, 1090, 2440], formantEnd = null, vibrato = 0, tremolo = 0, breath = 0.35, rough = 0, wet = null }) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime + delay;
    const src = ctx.createOscillator(); src.type = 'sawtooth';
    src.frequency.setValueAtTime(f0, t);
    if (f0End) { // pitch contour with a mid overshoot — voices strain, then crack
      src.frequency.exponentialRampToValueAtTime(Math.max(30, f0End * 1.12), t + dur * 0.45);
      src.frequency.exponentialRampToValueAtTime(Math.max(30, f0End), t + dur);
    }
    if (vibrato) {
      const lfo = ctx.createOscillator(); lfo.frequency.value = rnd(4.5, 6.5);
      const lg = ctx.createGain(); lg.gain.value = vibrato;
      lfo.connect(lg).connect(src.detune); lfo.start(t); lfo.stop(t + dur + 0.05);
    }
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    out.gain.setValueAtTime(Math.max(0.0002, gain), t + Math.max(attack, dur * 0.55));
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (tremolo) { // amplitude shake (fear / growl rattle)
      const lfo = ctx.createOscillator(); lfo.frequency.value = tremolo;
      const lg = ctx.createGain(); lg.gain.value = gain * 0.45;
      lfo.connect(lg).connect(out.gain); lfo.start(t); lfo.stop(t + dur + 0.05);
    }
    const dry = ctx.createGain(); dry.gain.value = 0.35; // a little raw throat under the formants
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    src.connect(lp).connect(dry).connect(out);
    formants.forEach((f, i) => {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 5 - i;
      bp.frequency.setValueAtTime(f, t);
      if (formantEnd) bp.frequency.exponentialRampToValueAtTime(Math.max(80, formantEnd[i] || f), t + dur);
      const fg = ctx.createGain(); fg.gain.value = [1, 0.55, 0.28][i] ?? 0.2;
      src.connect(bp).connect(fg).connect(out);
    });
    this._out(out, { bus, pan, panEnd, dur, delay, wet });
    src.start(t); src.stop(t + dur + 0.05);
    if (breath > 0) this._noise({
      dur, type: 'bandpass', freq: formants[0] * 1.6, freqEnd: formants[0] * 0.9, q: 1.2,
      gain: gain * breath, pan, panEnd, bus, delay, attack: attack * 1.4, wet,
    });
    if (rough > 0) { // subharmonic growl layer, an octave+ below, detuned
      this._tone({ freq: f0 * 0.5, freqEnd: (f0End || f0) * 0.48, dur, type: 'sawtooth', gain: gain * rough, pan, panEnd, bus, delay, attack, wet, detune: -14 });
    }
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
    // faint whistle through a crack, wandering in pitch — never quite steady
    const wsrc = ctx.createBufferSource(); wsrc.buffer = this.noiseBuf; wsrc.loop = true; wsrc.playbackRate.value = 0.8;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 1150; wf.Q.value = 14;
    const wg = ctx.createGain(); wg.gain.value = 0.0045;
    const wlfo = ctx.createOscillator(); wlfo.frequency.value = 0.045;
    const wlfoG = ctx.createGain(); wlfoG.gain.value = 420;
    wlfo.connect(wlfoG).connect(wf.frequency);
    const wlfo2 = ctx.createOscillator(); wlfo2.frequency.value = 0.11;
    const wlfo2G = ctx.createGain(); wlfo2G.gain.value = 0.0035;
    wlfo2.connect(wlfo2G).connect(wg.gain);
    wsrc.connect(wf).connect(wg).connect(this.buses.ambience);
    wsrc.start(); wlfo.start(); wlfo2.start();
    // sub pressure you feel more than hear, breathing very slowly
    const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = 37;
    const subG = ctx.createGain(); subG.gain.value = 0.012;
    const slfo = ctx.createOscillator(); slfo.frequency.value = 0.06;
    const slfoG = ctx.createGain(); slfoG.gain.value = 0.009;
    slfo.connect(slfoG).connect(subG.gain);
    sub.connect(subG).connect(this.buses.ambience);
    sub.start(); slfo.start();
    // fluorescent hum (very quiet, stops when lights die — set via humGain)
    const hum = ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 100;
    const hf = ctx.createBiquadFilter(); hf.type = 'bandpass'; hf.frequency.value = 300; hf.Q.value = 6;
    this.humGain = ctx.createGain(); this.humGain.gain.value = 0.006;
    hum.connect(hf).connect(this.humGain).connect(this.buses.ambience);
    hum.start();
  }
  setHum(on) { if (this.humGain) this.humGain.gain.linearRampToValueAtTime(on ? 0.006 : 0.0001, this.ctx.currentTime + 0.2); }

  // ---- player body ----
  footstep(running, crouching) { // wet floor: slap, squelch, sucking release
    const v = crouching ? 0.05 : running ? 0.30 : 0.16;
    this._stepSide *= -1;
    const pan = this._stepSide * 0.14;
    this._noise({ dur: 0.13, freq: running ? 420 : 320, freqEnd: 90, gain: v, pan, wet: 0.1 });
    this._tone({ freq: 68, freqEnd: 42, dur: 0.11, gain: v * 0.7, pan, wet: 0.08 });
    // squelch: water squeezed out, pitch slides down then a sticky peel-off
    this._noise({ dur: 0.16, type: 'bandpass', freq: rnd(700, 1000), freqEnd: 260, q: 3.2, gain: v * 0.5, pan, delay: 0.02, wet: 0.12 });
    this._noise({ dur: 0.09, type: 'bandpass', freq: 380, freqEnd: 900, q: 4, gain: v * 0.28, pan, delay: 0.13, wet: 0.1 });
    if (Math.random() < 0.4) this._noise({ dur: 0.05, type: 'highpass', freq: 3200, gain: v * 0.16, pan, delay: rnd(0.05, 0.16), wet: 0.15 }); // droplet flick
    if (Math.random() < 0.25) this._noise({ dur: 0.2, type: 'highpass', freq: 2400, gain: 0.018, pan }); // grit / debris
  }
  breath(intensity = 0.3) { // intensity 0 calm .. 1 panicked; ragged when panicked
    const v = (0.02 + intensity * 0.11) * (this.reduceHorror ? 0.8 : 1);
    const ragged = intensity > 0.55;
    // inhale through nose/throat — two formant bands, slight catch mid-way
    this._noise({ dur: 0.55 + intensity * 0.2, type: 'bandpass', freq: 620, freqEnd: 380, q: 1.1, gain: v, attack: 0.18, wet: 0.05 });
    this._noise({ dur: 0.5, type: 'bandpass', freq: 1500, freqEnd: 950, q: 2, gain: v * 0.35, attack: 0.2, wet: 0.05 });
    if (ragged) this._noise({ dur: 0.1, type: 'bandpass', freq: 900, q: 3, gain: v * 0.7, delay: 0.34, attack: 0.03, wet: 0.05 }); // gasp catch
    const exhaleAt = (620 - intensity * 220) / 1000;
    this._noise({ dur: 0.5, type: 'bandpass', freq: 480, freqEnd: 300, q: 1.1, gain: v * 0.85, attack: 0.14, delay: exhaleAt, wet: 0.05 });
    if (ragged && Math.random() < 0.6) // shaky, trembling exhale tail
      for (let i = 0; i < 3; i++)
        this._noise({ dur: 0.09, type: 'bandpass', freq: 520 - i * 60, q: 2, gain: v * 0.5, delay: exhaleAt + 0.42 + i * 0.11, attack: 0.03, wet: 0.05 });
  }
  heartbeat(danger) { // lub-dub with valve click + chest sub; rhythm sours at high danger
    const d = clamp(danger, 0, 1);
    const v = (0.10 + d * 0.42) * (this.reduceHorror ? 0.75 : 1);
    const dubAt = 0.17 + (d > 0.7 ? rnd(-0.035, 0.05) : 0); // irregular when terrified
    this._tone({ freq: 58, freqEnd: 34, dur: 0.17, gain: v, wet: 0.04 });
    this._noise({ dur: 0.04, freq: 320, freqEnd: 120, gain: v * 0.35, wet: 0.03 }); // valve thock
    this._tone({ freq: 52, freqEnd: 32, dur: 0.15, gain: v * 0.72, delay: dubAt, wet: 0.04 });
    this._noise({ dur: 0.035, freq: 280, freqEnd: 110, gain: v * 0.25, delay: dubAt, wet: 0.03 });
    if (d > 0.55) this._tone({ freq: 44, freqEnd: 28, dur: 0.3, gain: v * 0.4, delay: dubAt + 0.1, wet: 0.05 }); // blood rush under it
  }

  // ---- world ----
  doorCreak(open = true) { // stick-slip hinge squeaks, never the same twice
    const base = open ? 190 : 260;
    const squeaks = 3 + (Math.random() < 0.5 ? 1 : 0);
    for (let i = 0; i < squeaks; i++) {
      const f = base * rnd(0.85, 1.5);
      this._tone({ freq: f, freqEnd: f * (open ? rnd(1.3, 1.9) : rnd(0.5, 0.75)), dur: rnd(0.2, 0.42), type: 'sawtooth', gain: 0.02, delay: i * rnd(0.1, 0.17), wet: 0.3 });
      this._tone({ freq: f * 2.76, freqEnd: f * 2.2, dur: 0.18, type: 'sine', gain: 0.008, delay: i * 0.13, wet: 0.3 }); // hinge partial
    }
    this._noise({ dur: 0.5, type: 'bandpass', freq: 900, freqEnd: 500, q: 4, gain: 0.03 });
    this._tone({ freq: 120, freqEnd: 70, dur: 0.12, gain: 0.08, delay: open ? 0.48 : 0.06 }); // latch
  }
  doorSlam(pan = 0) {
    this._noise({ dur: 0.28, freq: 500, freqEnd: 70, gain: 0.55, pan, wet: 0.4, decayPow: 1.7 });
    this._tone({ freq: 74, freqEnd: 34, dur: 0.45, gain: 0.5, pan, wet: 0.35 });
    this._noise({ dur: 0.16, type: 'bandpass', freq: 1700, q: 3, gain: 0.06, pan, delay: 0.04, wet: 0.45 }); // frame rattle
    this._noise({ dur: 0.3, type: 'bandpass', freq: 2400, q: 6, gain: 0.03, pan, delay: 0.09, wet: 0.5 }); // loose glass/panel buzz
    this._tone({ freq: 196, freqEnd: 188, dur: 0.5, type: 'triangle', gain: 0.025, pan, delay: 0.05, wet: 0.55 }); // door panel ring
  }
  distantClank(pan = 0) { // metal somewhere, long wet tail down the corridor
    const f = rnd(700, 2100);
    this._tone({ freq: f, dur: 0.9, type: 'triangle', gain: 0.045, pan, wet: 0.85 });
    this._tone({ freq: f * 1.51, dur: 0.6, type: 'sine', gain: 0.028, pan, wet: 0.85 });
    this._tone({ freq: f * 2.94, dur: 0.35, type: 'sine', gain: 0.014, pan, wet: 0.9 });
    this._noise({ dur: 0.08, type: 'highpass', freq: 3000, gain: 0.035, pan, wet: 0.7 });
    if (Math.random() < 0.45) this._tone({ freq: f * 0.99, dur: 0.5, type: 'triangle', gain: 0.02, pan: -pan * 0.6, delay: rnd(0.28, 0.5), wet: 0.95 }); // echo off the far wall
  }
  drip(pan = 0) { // plip with a pitch chirp + its own little echo
    const f = rnd(1150, 1650);
    this._tone({ freq: f, freqEnd: f * 0.52, dur: 0.14, gain: 0.045, pan, bus: 'ambience', wet: 0.8 });
    this._noise({ dur: 0.03, type: 'highpass', freq: 3800, gain: 0.012, pan, bus: 'ambience', wet: 0.7 });
    if (Math.random() < 0.6) this._tone({ freq: f * 0.94, freqEnd: f * 0.5, dur: 0.11, gain: 0.016, pan: pan * 0.5, bus: 'ambience', delay: rnd(0.22, 0.4), wet: 0.95 });
  }
  wheelchairSqueak(pan = 0) { // one bad wheel, squeak-drag-squeak, approaching pan drift
    for (let i = 0; i < 4; i++) {
      const at = i * 0.21, p = pan + (i - 1.5) * 0.07;
      this._tone({ freq: 880 + Math.sin(i * 1.7) * 180, freqEnd: 720, dur: 0.17, type: 'sine', gain: 0.028, pan: p, delay: at, wet: 0.4 });
      this._noise({ dur: 0.14, type: 'bandpass', freq: 480, freqEnd: 300, q: 2, gain: 0.014, pan: p, delay: at + 0.05, wet: 0.35 }); // rubber drag
    }
  }
  whisper(pan = 0, close = false) {
    // Formant-swept breath syllables. Close = right at the ear: syllables
    // crawl from one side of the head to the other, one lands dead-centre
    // and too loud, consonant hiss on top. Unintelligible on purpose.
    const v = (close ? 0.17 : 0.07) * this._soft;
    const syllables = close ? 6 : 3;
    const startPan = clamp(pan, -1, 1);
    const endPan = close ? clamp(-pan * 0.85 + rnd(-0.15, 0.15), -1, 1) : startPan;
    let at = 0;
    for (let i = 0; i < syllables; i++) {
      const k = syllables > 1 ? i / (syllables - 1) : 0;
      const p = startPan + (endPan - startPan) * k;
      const centreHit = close && i === Math.floor(syllables / 2);
      const f = rnd(850, 2400); // vowel formant
      const dur = rnd(0.15, 0.3);
      const reversed = Math.random() < 0.3; // swell-then-cut syllable: wrong direction
      this._noise({
        dur, type: 'bandpass', freq: f, freqEnd: f * rnd(0.55, 1.5), q: 5.5,
        gain: v * (centreHit ? 1.5 : rnd(0.7, 1.05)), bus: 'whisper',
        pan: centreHit ? 0 : p, panEnd: centreHit ? 0 : p + rnd(-0.12, 0.12),
        attack: reversed ? dur * 0.75 : 0.03, delay: at, wet: close ? 0.05 : 0.3,
      });
      this._noise({ // second formant + sibilant hiss = mouth, not wind
        dur: dur * 0.8, type: 'bandpass', freq: f * 1.9, freqEnd: f * 1.3, q: 7,
        gain: v * 0.4, bus: 'whisper', pan: centreHit ? 0 : p, delay: at + 0.02, attack: 0.04, wet: close ? 0.05 : 0.3,
      });
      if (Math.random() < 0.5)
        this._noise({ dur: 0.07, type: 'highpass', freq: 5200, gain: v * 0.35, bus: 'whisper', pan: centreHit ? 0 : p, delay: at, attack: 0.015, wet: 0.08 });
      at += rnd(0.14, 0.28);
    }
    if (close) // hot breath on the neck after the last syllable
      this._noise({ dur: 0.5, type: 'bandpass', freq: 700, freqEnd: 420, q: 1.3, gain: v * 0.55, bus: 'whisper', pan: endPan, panEnd: 0, attack: 0.2, delay: at + 0.05, wet: 0.04 });
  }
  childHum(pan = 0) { // distant, wrong: detuned twin voice, breathy, stops mid-phrase
    const notes = [392, 370, 392, 311];
    const v = 0.028 * this._soft;
    notes.forEach((f, i) => {
      const last = i === notes.length - 1;
      const dur = last ? 0.34 : 0.55; // cut off, not finished
      const drift = last ? 0.94 : rnd(0.995, 1.008); // final note sags flat
      this._voice({
        f0: f, f0End: f * drift, dur, gain: v, pan: pan + Math.sin(i * 2.1) * 0.08, bus: 'whisper',
        delay: i * 0.52, attack: 0.12, formants: [640, 1150, 2600], vibrato: 9, breath: 0.5, wet: 0.65,
      });
      this._tone({ freq: f * 2.003, dur, type: 'sine', gain: v * 0.3, pan, bus: 'whisper', delay: i * 0.52, attack: 0.14, wet: 0.65, detune: 11 });
    });
  }
  growl(pan = 0, gain = 0.16) { // chest rattle: formant throat + tremolo + sub
    const v = gain * (this.reduceHorror ? 0.6 : 1);
    this._voice({
      f0: rnd(58, 72), f0End: rnd(42, 50), dur: 1.25, gain: v * 1.15, pan,
      attack: 0.22, formants: [420, 760, 1500], formantEnd: [300, 540, 1050],
      tremolo: rnd(19, 27), breath: 0.55, rough: 0.8, wet: 0.3,
    });
    this._noise({ dur: 1.1, type: 'bandpass', freq: 300, freqEnd: 160, q: 1.4, gain: v * 0.5, pan, attack: 0.2, wet: 0.3 });
  }
  monsterStep(pan = 0, gain = 0.1) { // wet slap, drag, sticky release, joint cracks — wrong rhythm
    const v = gain;
    this._noise({ dur: 0.26, freq: 280, freqEnd: 60, gain: v, pan, wet: 0.3 });
    this._tone({ freq: 56, freqEnd: 34, dur: 0.22, gain: v * 0.8, pan, wet: 0.25 }); // weight
    this._noise({ dur: 0.42, type: 'bandpass', freq: 650, freqEnd: 280, q: 2, gain: v * 0.45, pan, panEnd: pan * 0.8, delay: 0.03, wet: 0.3 }); // drag
    this._noise({ dur: 0.14, type: 'bandpass', freq: 420, freqEnd: 1100, q: 3.5, gain: v * 0.4, pan, delay: rnd(0.2, 0.32), wet: 0.3 }); // wet peel-off
    if (Math.random() < 0.65) this._noise({ dur: 0.045, type: 'highpass', freq: 1500, gain: v * 0.55, pan, delay: rnd(0.05, 0.2), wet: 0.35 }); // joint crack
    if (Math.random() < 0.4) this._noise({ dur: 0.04, type: 'highpass', freq: 2100, gain: v * 0.4, pan, delay: rnd(0.18, 0.34), wet: 0.35 }); // second crack, late
    if (Math.random() < 0.3) this._tone({ freq: rnd(320, 580), freqEnd: 140, dur: 0.09, type: 'sawtooth', gain: v * 0.16, pan, delay: rnd(0.12, 0.28), wet: 0.3 }); // tendon squeak
  }
  entityBreath(pan = 0, gain = 0.12) { // ragged wet breathing when it is near
    const v = gain * (this.reduceHorror ? 0.7 : 1);
    // inhale: bubbling through something wet — gurgle = chopped noise bursts
    this._noise({ dur: 0.75, type: 'bandpass', freq: 420, freqEnd: 230, q: 1.6, gain: v, pan, panEnd: pan * 0.75, attack: 0.22, wet: 0.18 });
    for (let i = 0; i < 4; i++)
      this._noise({ dur: 0.07, type: 'bandpass', freq: rnd(300, 620), q: 4, gain: v * 0.55, pan, delay: 0.12 + i * rnd(0.13, 0.19), attack: 0.02, wet: 0.18 });
    // exhale: hotter, closer, ends in a throat click
    this._noise({ dur: 0.55, type: 'bandpass', freq: 300, freqEnd: 540, q: 2.2, gain: v * 0.85, pan: pan * 0.8, panEnd: pan, attack: 0.1, delay: 0.78, wet: 0.15 });
    this._noise({ dur: 0.04, type: 'bandpass', freq: 950, q: 5, gain: v * 0.6, pan, delay: 1.32, wet: 0.15 });
    if (Math.random() < 0.5) this._voice({
      f0: rnd(95, 130), f0End: 70, dur: 0.4, gain: v * 0.5, pan, delay: 0.3, attack: 0.12,
      formants: [500, 900, 1700], tremolo: 13, breath: 0.4, wet: 0.2,
    }); // a growl trying to start inside the breath
  }
  sting(big = false) { // jumpscare — dissonant cluster + sub drop + noise, no music
    const v = (big ? 0.62 : 0.34) * this._soft;
    [1046, 1108, 1174, 1568, 2093, 2217].forEach(f =>
      this._tone({ freq: f * rnd(0.97, 1.03), freqEnd: f * 0.76, dur: big ? 1.25 : 0.6, type: 'sawtooth', gain: v * 0.15, wet: 0.35 }));
    this._voice({ // a throat inside the sting, so it feels aimed at you
      f0: 880, f0End: 420, dur: big ? 0.9 : 0.5, gain: v * 0.5, attack: 0.012,
      formants: [900, 1400, 2900], formantEnd: [600, 950, 1900], breath: 0.7, wet: 0.3,
    });
    this._tone({ freq: 62, freqEnd: 24, dur: big ? 1.5 : 0.7, gain: v * 1.15, wet: 0.2 });
    this._noise({ dur: big ? 1.0 : 0.45, type: 'highpass', freq: 1600, gain: v * 0.55, wet: 0.3 });
    this._noise({ dur: big ? 1.1 : 0.5, freq: 700, freqEnd: 50, gain: v * 0.85, wet: 0.3 });
    if (big) this._noise({ dur: 0.5, type: 'bandpass', freq: 900, freqEnd: 300, q: 2, gain: v * 0.4, delay: 0.18, wet: 0.45 });
  }
  scream() {
    // Layered inhuman scream: main formant voice that strains up and cracks,
    // a second voice a wrong interval above arriving late, guttural
    // underlayer, breath tearing at the top, and a choked-off tail.
    const v = this.reduceHorror ? 0.22 : 0.46;
    const f0 = rnd(560, 680);
    this._voice({
      f0, f0End: f0 * rnd(0.62, 0.78), dur: 1.15, gain: v * 0.95, attack: 0.03,
      formants: [850, 1250, 2750], formantEnd: [620, 980, 2000],
      vibrato: 55, tremolo: 11, breath: 0.65, rough: 0.35, wet: 0.4,
    });
    this._voice({ // the second throat
      f0: f0 * 1.48, f0End: f0 * 0.95, dur: 0.95, gain: v * 0.5, delay: 0.07, attack: 0.04,
      formants: [1050, 1600, 3200], formantEnd: [760, 1150, 2300],
      vibrato: 70, breath: 0.5, wet: 0.45,
    });
    this._voice({ // guttural underlayer, mostly chest
      f0: rnd(92, 115), f0End: 54, dur: 1.25, gain: v * 0.7, attack: 0.05,
      formants: [460, 820, 1600], formantEnd: [330, 600, 1150],
      tremolo: 17, breath: 0.45, rough: 0.7, wet: 0.35,
    });
    this._noise({ dur: 1.05, type: 'bandpass', freq: 1400, freqEnd: 2900, q: 1.1, gain: v * 0.5, attack: 0.03, wet: 0.4 });
    // choked tail: two short strangled bursts after the main scream dies
    this._voice({
      f0: f0 * 0.8, f0End: f0 * 0.45, dur: 0.28, gain: v * 0.4, delay: 1.02, attack: 0.02,
      formants: [700, 1050, 2200], tremolo: 23, breath: 0.8, wet: 0.45,
    });
    this._noise({ dur: 0.45, type: 'bandpass', freq: 500, freqEnd: 220, q: 1.8, gain: v * 0.35, attack: 0.08, delay: 0.72, wet: 0.45 });
  }
  moan(pan = 0, close = false) { // long inhuman moan, pitch bends wrong, breath inside it
    const v = (close ? 0.20 : 0.09) * this._soft;
    const base = rnd(125, 195);
    this._voice({
      f0: base, f0End: base * rnd(0.55, 0.7), dur: 2.0, gain: v * 1.05, pan,
      panEnd: close ? pan * 0.6 : pan, attack: 0.45,
      formants: [560, 980, 2100], formantEnd: [390, 700, 1500],
      vibrato: 26, breath: 0.5, rough: 0.3, wet: close ? 0.25 : 0.7,
    });
    if (Math.random() < 0.45) // a second, fainter moan answering from elsewhere
      this._voice({
        f0: base * rnd(1.3, 1.6), f0End: base * 0.9, dur: 1.4, gain: v * 0.4, pan: -pan * 0.8,
        delay: rnd(0.7, 1.1), attack: 0.5, formants: [640, 1100, 2300], vibrato: 20, breath: 0.5, wet: 0.85,
      });
  }
  owl(pan = 0) { // two hoots, breathy, pitch sagging, far off in the trees
    const v = 0.05 * (this.reduceHorror ? 0.7 : 1);
    [[0, 392], [0.46, 338]].forEach(([delay, f], i) => {
      this._voice({
        f0: f * rnd(0.97, 1.03), f0End: f * 0.82, dur: i ? 0.42 : 0.3, gain: v, pan,
        bus: 'ambience', delay, attack: 0.06, formants: [520, 900, 1800], breath: 0.55, wet: 0.75,
      });
    });
    if (Math.random() < 0.35) // a third, much farther owl answers
      this._tone({ freq: 355, freqEnd: 300, dur: 0.36, type: 'sine', gain: v * 0.4, pan: -pan * 0.7, bus: 'ambience', delay: rnd(1.1, 1.6), attack: 0.08, wet: 0.95 });
  }
  wolfHowl(pan = 0) { // rises, holds with vibrato, falls away — formant, not a siren
    const v = this.reduceHorror ? 0.03 : 0.065;
    this._voice({
      f0: 415, f0End: 705, dur: 1.15, gain: v, pan, bus: 'ambience', attack: 0.35,
      formants: [640, 1080, 2400], formantEnd: [760, 1250, 2700], vibrato: 14, breath: 0.4, wet: 0.8,
    });
    this._voice({
      f0: 705, f0End: 375, dur: 1.35, gain: v * 0.85, pan, bus: 'ambience', delay: 1.08, attack: 0.18,
      formants: [760, 1250, 2700], formantEnd: [540, 900, 1900], vibrato: 18, breath: 0.45, wet: 0.85,
    });
    if (Math.random() < 0.4) // pack answer, very far
      this._tone({ freq: 520, freqEnd: 640, dur: 0.9, type: 'sine', gain: v * 0.35, pan: -pan * 0.8, bus: 'ambience', delay: rnd(1.8, 2.4), attack: 0.4, wet: 0.95 });
  }
  windGust(pan = 0) { // gust through pines: body, leaves, branch creaks riding it
    const p0 = clamp(pan, -1, 1), p1 = clamp(-pan * 0.55, -1, 1); // wind crosses you
    this._noise({ dur: 2.8, type: 'bandpass', freq: 300, freqEnd: 760, q: 0.8, gain: 0.08, pan: p0, panEnd: p1, bus: 'ambience', attack: 0.9, wet: 0.4 });
    this._noise({ dur: 2.4, type: 'bandpass', freq: 620, freqEnd: 340, q: 1.1, gain: 0.04, pan: p0 * 0.7, panEnd: p1, bus: 'ambience', attack: 1.1, delay: 0.25, wet: 0.4 });
    this._noise({ dur: 2.2, type: 'highpass', freq: 2400, gain: 0.02, pan: p0, panEnd: p1, bus: 'ambience', attack: 0.7, wet: 0.35 }); // leaves
    for (let i = 0; i < 3; i++) // pine needles / twig ticks in the gust
      this._noise({ dur: 0.06, type: 'highpass', freq: rnd(2600, 4200), gain: 0.016, pan: rnd(-0.8, 0.8), bus: 'ambience', delay: rnd(0.4, 2.1), wet: 0.4 });
    if (Math.random() < 0.65) { // a trunk/branch groaning under the wind
      const f = rnd(120, 210);
      this._tone({ freq: f, freqEnd: f * rnd(0.7, 1.35), dur: rnd(0.7, 1.2), type: 'sawtooth', gain: 0.014, pan: p0 * 0.8, bus: 'ambience', delay: rnd(0.5, 1.2), attack: 0.3, wet: 0.55 });
    }
  }
  branchSnap(pan = 0) { // crack, splinters, debris pattering down through leaves
    const v = 0.2 * (this.reduceHorror ? 0.7 : 1);
    this._noise({ dur: 0.07, type: 'highpass', freq: 1100, gain: v, pan, wet: 0.45 });
    this._noise({ dur: 0.12, freq: 500, freqEnd: 140, gain: v * 0.5, pan, delay: 0.07, wet: 0.45 });
    this._tone({ freq: rnd(1500, 2300), freqEnd: 700, dur: 0.09, type: 'triangle', gain: v * 0.22, pan, wet: 0.5 }); // wood fibre ping
    for (let i = 0; i < 4; i++) // falling bits ticking through branches
      this._noise({ dur: 0.035, type: 'highpass', freq: rnd(2000, 3800), gain: v * rnd(0.1, 0.28), pan: pan + rnd(-0.15, 0.15), delay: 0.16 + i * rnd(0.09, 0.2), wet: 0.55 });
    this._noise({ dur: 0.5, type: 'highpass', freq: 2800, gain: v * 0.12, pan, attack: 0.12, delay: 0.25, wet: 0.5 }); // leaves settling
  }
  click() { this._noise({ dur: 0.045, type: 'highpass', freq: 2600, gain: 0.14, wet: 0.08 }); this._tone({ freq: 2100, dur: 0.03, type: 'square', gain: 0.02, wet: 0.08 }); }
  pickup() { this._tone({ freq: 880, dur: 0.12, type: 'triangle', gain: 0.09 }); this._tone({ freq: 1318, dur: 0.18, type: 'triangle', gain: 0.07, delay: 0.08 }); }
  keyJingle() { [2093, 2637, 3135, 2349].forEach((f, i) => this._tone({ freq: f * rnd(0.98, 1.02), dur: 0.22, type: 'sine', gain: 0.055, delay: i * 0.07, wet: 0.35 })); }
  lockedRattle() { for (let i = 0; i < 3; i++) { this._noise({ dur: 0.07, freq: 700, gain: 0.16, delay: i * 0.13 }); this._tone({ freq: 180, freqEnd: 110, dur: 0.09, gain: 0.1, delay: i * 0.13 }); } }
  paperRustle() { this._noise({ dur: 0.4, type: 'highpass', freq: 1800, gain: 0.06, attack: 0.06 }); this._noise({ dur: 0.25, type: 'bandpass', freq: 3200, q: 1.5, gain: 0.03, delay: 0.12, attack: 0.05 }); }
  lightBuzzDie() {
    this._tone({ freq: 120, freqEnd: 40, dur: 0.5, type: 'sawtooth', gain: 0.03 });
    this._noise({ dur: 0.1, type: 'highpass', freq: 4000, gain: 0.05 });
    for (let i = 0; i < 3; i++) this._noise({ dur: 0.03, type: 'highpass', freq: 5200, gain: 0.035, delay: 0.08 + i * rnd(0.05, 0.11) }); // dying starter clicks
  }
}
