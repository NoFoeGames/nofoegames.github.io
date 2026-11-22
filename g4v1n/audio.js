'use strict';
// G4V1N placeholder sound effects, synthesised live with the Web Audio API.
//
// To use real sound files later: put them in sounds/ and list them in FILES,
// e.g. jump: 'sounds/jump.mp3'. A loaded file replaces the synth version of
// that sound automatically. The wind loop can be replaced the same way ('wind').

window.SFX = (() => {
  const FILES = {
    // step: 'sounds/step.mp3',
    // jump: 'sounds/jump.mp3',
  };

  let ac = null, master = null, noiseBuf = null, wind = null;
  const WIND_LEVEL = 0.7;   // wind volume at terminal velocity (before the master volume)
  const buffers = {};
  let muted = false;
  try { muted = localStorage.getItem('g4v1n.muted') === '1'; } catch { /* ignore */ }

  // Browsers only allow audio after a user gesture, so start on the first key/click.
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ac.destination);

    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Wind: looping noise → band-pass → low-pass (takes the hiss off) → gust → volume.
    // Louder and higher as you fall. Two slow LFOs at unrelated rates plus random gusts
    // (see wind() below) keep it moving so it never sounds like a steady hiss.
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 250; bp.Q.value = 1.1;
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 0.5;
    const gust = ac.createGain();
    gust.gain.value = 1;
    const g = ac.createGain();
    g.gain.value = 0;
    src.connect(bp).connect(lp).connect(gust).connect(g).connect(master);
    src.start();
    // Slow wobble of the filter's pitch and the gust level
    for (const [rate, fDepth, gDepth] of [[0.17, 90, 0.12], [0.43, 50, 0.08]]) {
      const lfo = ac.createOscillator();
      lfo.frequency.value = rate;
      const toFreq = ac.createGain(); toFreq.gain.value = fDepth;
      const toGust = ac.createGain(); toGust.gain.value = gDepth;
      lfo.connect(toFreq).connect(bp.frequency);
      lfo.connect(toGust).connect(gust.gain);
      lfo.start();
    }
    wind = { bp, lp, gust, g, nextGust: 0, jitter: 0 };

    for (const [name, url] of Object.entries(FILES)) {
      fetch(url).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b))
        .then(buf => { buffers[name] = buf; }).catch(() => {});
    }
  }
  addEventListener('keydown', init);
  addEventListener('pointerdown', init);
  addEventListener('touchend', init);   // iPhone/iPad only allow audio to start from these
  addEventListener('click', init);

  // --- Synth building blocks -------------------------------------------------
  function tone({ type = 'sine', f0, f1 = f0, dur, vol = 0.2, attack = 0.005, at = 0 }) {
    const t = ac.currentTime + at;
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  function noise({ dur, vol = 0.2, filter = 'lowpass', f0 = 1000, f1 = f0, q = 1, at = 0 }) {
    const t = ac.currentTime + at;
    const s = ac.createBufferSource();
    s.buffer = noiseBuf;
    const f = ac.createBiquadFilter();
    f.type = filter; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(master);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.02);
  }

  // Small random pitch factor (±8%) so repeated sounds don't sound identical.
  const VARIED = new Set(['step', 'land']);
  const vary = () => 1 + (Math.random() * 2 - 1) * 0.08;

  function sample(name, vol = 1) {
    const s = ac.createBufferSource();
    s.buffer = buffers[name];
    if (VARIED.has(name)) s.playbackRate.value = vary();
    const g = ac.createGain();
    g.gain.value = vol;
    s.connect(g).connect(master);
    s.start();
  }

  // --- The sounds ----------------------------------------------------------------
  const SOUNDS = {
    // Light metallic foot tap; alternates pitch left/right foot, plus a little random variation.
    step(alt) {
      const r = vary();
      noise({ dur: 0.05, vol: 0.04, f0: 2500 * r, f1: 600 * r });
      tone({ type: 'triangle', f0: (alt ? 210 : 170) * r, f1: 90 * r, dur: 0.05, vol: 0.04 });
    },
    // Rising "bwoop": a longer sweep over about two octaves.
    jump() {
      tone({ type: 'square', f0: 200, f1: 900, dur: 0.24, vol: 0.05 });
      tone({ type: 'sine', f0: 400, f1: 1800, dur: 0.22, vol: 0.05 });
    },
    // Soft thud; strength 0..1 comes from how far you fell (a hop is barely audible).
    land(strength = 0.3) {
      const r = vary();
      const s = strength;
      noise({ dur: 0.08 + s * 0.1, vol: 0.015 + s * 0.11, f0: 700 * r, f1: 120 * r });
      tone({ f0: 140 * r, f1: 45 * r, dur: 0.1 + s * 0.12, vol: 0.02 + s * 0.12 });
    },
    // Metal clonk, then a little circle of "tweety" dizzy chirps.
    bonk() {
      tone({ type: 'triangle', f0: 900, f1: 640, dur: 0.12, vol: 0.2 });
      tone({ type: 'sine', f0: 330, f1: 110, dur: 0.35, vol: 0.25 });
      for (let i = 0; i < 3; i++) {
        tone({ f0: 1500, f1: 2000, dur: 0.08, vol: 0.05, at: 0.15 + i * 0.13 });
      }
    },
    // Cartoon "boing".
    spring() {
      tone({ type: 'triangle', f0: 160, f1: 640, dur: 0.32, vol: 0.22 });
      tone({ f0: 320, f1: 1280, dur: 0.3, vol: 0.06 });
    },
    // Electrical crunch with a falling power-down whine.
    death() {
      noise({ dur: 0.6, vol: 0.35, filter: 'bandpass', f0: 2500, f1: 200, q: 0.8 });
      tone({ type: 'sawtooth', f0: 440, f1: 50, dur: 0.8, vol: 0.12 });
      tone({ type: 'square', f0: 1400, f1: 100, dur: 0.15, vol: 0.08 });
    },
    crumble() {
      noise({ dur: 0.35, vol: 0.18, f0: 1800, f1: 250 });
    },
    // Happy arpeggio.
    powerup() {
      [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'square', f0: f, dur: 0.1, vol: 0.05, at: i * 0.06 }));
    },
    // Shield deflecting off the spike ceiling.
    shieldHit() {
      tone({ type: 'triangle', f0: 1600, f1: 1100, dur: 0.3, vol: 0.14 });
      noise({ dur: 0.08, vol: 0.12, filter: 'highpass', f0: 3000 });
    },
    shieldOff() {
      tone({ f0: 900, f1: 300, dur: 0.25, vol: 0.1 });
    },
    // Glass: a tiny tink when it cracks, a bright shatter when it breaks.
    crack() {
      tone({ type: 'triangle', f0: 3200, f1: 2600, dur: 0.06, vol: 0.06 });
      noise({ dur: 0.06, vol: 0.06, filter: 'highpass', f0: 5000 });
    },
    shatter() {
      noise({ dur: 0.4, vol: 0.2, filter: 'highpass', f0: 4000, f1: 2500 });
      [2900, 3700, 4400, 3300].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.12, vol: 0.04, at: i * 0.04 }));
    },
    // Trapdoor: metal latch clunk and a creak.
    trapdoor() {
      tone({ type: 'square', f0: 180, f1: 90, dur: 0.1, vol: 0.08 });
      tone({ type: 'sawtooth', f0: 320, f1: 260, dur: 0.3, vol: 0.03, at: 0.05 });
    },
    // Drill smashing through a platform: gritty crunch.
    smash() {
      noise({ dur: 0.25, vol: 0.22, filter: 'bandpass', f0: 1200, f1: 300, q: 0.7 });
      tone({ type: 'sawtooth', f0: 110, f1: 70, dur: 0.2, vol: 0.08 });
    },
    // Servo whirr (robot look option): a quick rising whine.
    servo() {
      const r = vary();
      tone({ f0: 300 * r, f1: 460 * r, dur: 0.09, vol: 0.025 });
      tone({ type: 'square', f0: 150 * r, f1: 230 * r, dur: 0.08, vol: 0.008 });
    },
    // Filippo's fart: a raspy buzz whose volume flutters rapidly ("brrrapp"), plus a puff of noise.
    // Pitched high enough (160 → 85 Hz, with an octave-up layer and a resonant filter) to be
    // heard on laptop/phone speakers and over the game music.
    fart() {
      const t = ac.currentTime;
      const flutter = ac.createOscillator();
      flutter.type = 'square';
      flutter.frequency.setValueAtTime(30, t);
      flutter.frequency.linearRampToValueAtTime(17, t + 0.6);
      const depth = ac.createGain(); depth.gain.value = 0.5;
      const am = ac.createGain(); am.gain.value = 0.5;   // 0.5 ± 0.5 → flutters between silent and full
      flutter.connect(depth).connect(am.gain);
      const bp = ac.createBiquadFilter();
      bp.type = 'lowpass'; bp.Q.value = 5;               // resonant peak gives it a brassy rasp
      bp.frequency.setValueAtTime(900, t);
      bp.frequency.exponentialRampToValueAtTime(450, t + 0.6);
      for (const [type, mult, vol] of [['sawtooth', 1, 1], ['square', 2, 0.35]]) {
        const o = ac.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(160 * mult, t);
        o.frequency.exponentialRampToValueAtTime(85 * mult, t + 0.6);
        const v = ac.createGain(); v.gain.value = vol;
        o.connect(v).connect(bp);
        o.start(t); o.stop(t + 0.7);
      }
      const g = ac.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.32, t + 0.03);
      g.gain.setValueAtTime(0.32, t + 0.45);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.66);
      bp.connect(am).connect(g).connect(master);
      flutter.start(t); flutter.stop(t + 0.7);
      noise({ dur: 0.5, vol: 0.08, filter: 'bandpass', f0: 900, f1: 350, q: 1.2 });
    },
    // Filippo's laugh: "hoh-hoh-hoh-hoh", stepping down, starting just after the fart.
    laugh() {
      [330, 310, 290, 270].forEach((f, i) => {
        const at = 0.5 + i * 0.15;
        tone({ type: 'square', f0: f * 1.06, f1: f * 0.94, dur: 0.11, vol: 0.045, at });
        noise({ dur: 0.08, vol: 0.03, filter: 'bandpass', f0: 900, q: 2, at });
      });
    },
    // Extra life used: rising "reboot" bleeps.
    reboot() {
      [330, 440, 660, 880].forEach((f, i) => tone({ type: 'square', f0: f, dur: 0.09, vol: 0.05, at: i * 0.09 }));
      tone({ f0: 200, f1: 1200, dur: 0.4, vol: 0.06 });
    },
    // Level-400 celebration: a fast two-octave run and a held major chord.
    fanfare() {
      [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) =>
        tone({ type: 'square', f0: f, dur: 0.12, vol: 0.05, at: i * 0.07 }));
      [523, 659, 784, 1047].forEach(f =>
        tone({ type: 'triangle', f0: f, dur: 1.4, vol: 0.07, attack: 0.05, at: 0.5 }));
    },
    // Chime when entering a new world.
    world() {
      [392, 523, 659, 784].forEach((f, i) => tone({ f0: f, dur: 0.35, vol: 0.1, at: i * 0.12 }));
    },
  };

  return {
    play(name, arg) {
      if (!ac || muted) return;
      if (buffers[name]) return sample(name, name === 'land' ? 0.1 + (arg || 0) * 0.9 : 1);
      SOUNDS[name]?.(arg);
    },
    // intensity 0..1 — 0 silent, 1 full terminal-velocity roar.
    wind(intensity) {
      if (!wind) return;
      const t = ac.currentTime;
      // Random gusts: every 0.3–1.2s pick a new gust strength and a slight shift in tone
      if (t >= wind.nextGust) {
        wind.nextGust = t + 0.3 + Math.random() * 0.9;
        wind.jitter = Math.random() * 2 - 1;
        wind.gust.gain.setTargetAtTime(0.7 + Math.random() * 0.35, t, 0.25);
      }
      // (high gain because the band-pass + low-pass filtering removes most of the noise's energy)
      wind.g.gain.setTargetAtTime(intensity * intensity * WIND_LEVEL, t, 0.08);
      wind.bp.frequency.setTargetAtTime((250 + intensity * 750) * (1 + 0.2 * wind.jitter), t, 0.3);
      wind.lp.frequency.setTargetAtTime(500 + intensity * 900, t, 0.2);
    },
    toggleMute() {
      muted = !muted;
      try { localStorage.setItem('g4v1n.muted', muted ? '1' : '0'); } catch { /* ignore */ }
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    get muted() { return muted; },
    // Shared audio context for the music engine (null until the first key/click)
    get context() { return ac; },
  };
})();
