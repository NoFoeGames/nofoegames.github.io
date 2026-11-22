'use strict';
// G4V1N procedural music — retro "driving electronic", generated live with Web Audio.
//
// How it works
// - A step sequencer runs on a 16th-note grid, scheduling notes ~0.12s ahead for tight timing.
// - Harmony: each loop climbs the major scale one world at a time
//     world 1: C   2: D   3: E   4: F, then the celebration free-fall holds G (the dominant)
//   and resolves G → C, so every loop "comes home".
// - Each world picks a 4-chord progression and an instrument flavour (timbre); a seeded
//   random melody is generated per world, so its tune is consistent while you're in it.
// - Energy (how many layers play) rises as you go deeper into a world and as the game speeds
//   up: pad + arpeggio → bass → kick → hats → claps → lead melody.
// - Tempo follows the scroll speed. Slow-mo muffles, slows and detunes it. Getting near the
//   spikes adds a pulsing off-key tension note, faster hats and a heartbeat kick.
// - Death: tape-stop, then a gentle phrase that leads back into the calm title music.
//
// The game calls MUSIC.set({...}) every frame and MUSIC.event('death' | 'resolve').

window.MUSIC = (() => {
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const KEY_STEPS = [0, 2, 4, 5, 7];   // semitones above home for each world of a loop (4 per loop)
  const HOME = 48;                     // MIDI C3
  // Chord progressions as scale degrees (0 = I, 3 = IV, 4 = V, 5 = vi …), one chord per bar.
  // In-game worlds mostly sit on their home chord (I), with at most one change per 4 bars,
  // so each world's key change is what you notice.
  const PROGS = [[0, 0, 0, 0], [0, 0, 0, 3], [0, 0, 0, 4], [0, 0, 3, 0], [0, 0, 5, 4]];
  const TITLE_PROG = [0, 5, 3, 4];
  // In-game arrangement switches. The title and death screens always keep their gentle pad.
  const PAD_IN_GAME = false;   // sustained chord pad under the gameplay music
  const ARP_IN_GAME = true;    // 16th-note arpeggio
  const DEAD_PROG = [5, 3, 1, 4];      // gentle and a bit wistful; ends on V to lead back home
  // Instrument flavour per world (index matches WORLDS in game.js)
  const TIMBRES = [
    { arp: 'square',   lead: 'square',   pad: 'sawtooth', padCut: 900,  bassCut: 500 },               // The Shaft
    { arp: 'triangle', lead: 'square',   pad: 'triangle', padCut: 1400, bassCut: 650, bounce: true }, // Bounce Works
    { arp: 'sawtooth', lead: 'sawtooth', pad: 'sawtooth', padCut: 700,  bassCut: 900 },               // Shifting Halls
    { arp: 'square',   lead: 'square',   pad: 'square',   padCut: 800,  bassCut: 600 },               // Conveyor Depths
    { arp: 'triangle', lead: 'sine',     pad: 'sawtooth', padCut: 2200, bassCut: 450, bell: true },   // Frost Vault
    { arp: 'square',   lead: 'sawtooth', pad: 'sawtooth', padCut: 1000, bassCut: 750 },               // The Drop Zone
    { arp: 'sine',     lead: 'triangle', pad: 'triangle', padCut: 1800, bassCut: 500 },               // Wind Tunnel
    { arp: 'sine',     lead: 'square',   pad: 'triangle', padCut: 2400, bassCut: 500, bell: true },   // Crystal Cavern
  ];

  let ac = null, bus = null, muffle = null, out = null, delay = null, delayFb = null, delaySend = null, noiseBuf = null;
  let enabled = true;
  try { enabled = localStorage.getItem('g4v1n.music') !== '0'; } catch { /* ignore */ }

  // What the game tells us
  const G = { state: 'title', world: 0, worldId: 0, progress: 0, speed: 0, slow: false, danger: 0, dizzy: false, loop: 1 };
  // What is actually playing (changes are quantised to beats / bars)
  const S = { mode: 'title', key: 0, prog: TITLE_PROG, timbre: TIMBRES[0], seed: 1, energy: 0.12,
    worldTag: '', barInWorld: 0, curBar: 0, variation: 0 };
  let bpm = 90, step = 0, nextTime = 0, quietUntil = 0, freefallSteps = 0, resolvePending = false;
  let duckUntil = 0;        // music dips while an important sound plays (e.g. Filippo's fart)
  const live = [];          // scheduled oscillators (for the tape-stop)
  const leadCache = new Map();

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const stepDur = () => 60 / bpm / 4;

  function init() {
    ac = window.SFX && window.SFX.context;
    if (!ac) return false;
    out = ac.createGain();
    out.gain.value = enabled ? 0.45 : 0;
    out.connect(ac.destination);
    muffle = ac.createBiquadFilter();
    muffle.type = 'lowpass'; muffle.frequency.value = 18000; muffle.Q.value = 0.7;
    muffle.connect(out);
    bus = ac.createGain();
    bus.connect(muffle);
    // Tempo-synced echo for the arp/lead
    delay = ac.createDelay(1);
    delayFb = ac.createGain(); delayFb.gain.value = 0.32;
    delaySend = ac.createGain(); delaySend.gain.value = 0.22;
    delaySend.connect(delay); delay.connect(delayFb); delayFb.connect(delay); delay.connect(muffle);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    nextTime = ac.currentTime + 0.1;
    setInterval(tick, 25);
    return true;
  }

  // --- Voices ----------------------------------------------------------------------
  function detune() {
    return (G.slow ? -300 : 0) + (G.dizzy ? (Math.random() * 120 - 60) : 0);
  }

  function voice(type, midi, t, dur, vol, o = {}) {
    const osc = ac.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(mtof(midi), t);
    osc.detune.value = detune() + (o.detune || 0);
    if (o.vibrato) {
      const lfo = ac.createOscillator(), lg = ac.createGain();
      lfo.frequency.value = 5.5; lg.gain.value = o.vibrato;
      lfo.connect(lg).connect(osc.detune);
      lfo.start(t); lfo.stop(t + dur + 0.1);
    }
    const g = ac.createGain();
    if (o.pad) {
      const a = o.attack ?? 0.08, r = Math.min(0.4, dur * 0.4);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + a);
      g.gain.setValueAtTime(vol, t + Math.max(a, dur - r));
      g.gain.linearRampToValueAtTime(0, t + dur);
    } else {
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }
    let node = osc;
    if (o.cutoff) {
      const f = ac.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = o.cutoff; f.Q.value = o.q ?? 1;
      if (o.sweepTo) f.frequency.exponentialRampToValueAtTime(o.sweepTo, t + dur);
      osc.connect(f); node = f;
    }
    node.connect(g);
    g.connect(bus);
    if (o.echo) g.connect(delaySend);
    osc.start(t);
    osc.stop(t + dur + 0.05);
    live.push({ osc, end: t + dur });
  }

  function noise(t, dur, vol, type, freq, q = 0.8) {
    const s = ac.createBufferSource();
    s.buffer = noiseBuf;
    const f = ac.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(bus);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  function kick(t, vol = 0.5) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + 0.25);
  }
  const hat = (t, vol = 0.06, open = false) => noise(t, open ? 0.14 : 0.035, vol, 'highpass', 7500);
  function clap(t, vol = 0.16) {
    noise(t, 0.12, vol, 'bandpass', 1600, 0.9);
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = 190;
    g.gain.setValueAtTime(vol * 0.5, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
    o.connect(g).connect(bus); o.start(t); o.stop(t + 0.1);
  }
  const crash = (t, vol = 0.14) => noise(t, 1.6, vol, 'highpass', 3500, 0.5);

  // --- Harmony ---------------------------------------------------------------------
  // Scale degree → MIDI note in the current key. oct = octaves above HOME.
  function deg2midi(deg, oct = 0, key = S.key) {
    const o = Math.floor(deg / 7);
    return HOME + key + 12 * (oct + o) + MAJOR[((deg % 7) + 7) % 7];
  }

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A one-bar melody over a chord, generated from a seed (so it repeats consistently)
  function leadPattern(seed, chordDeg) {
    const id = 'base:' + seed + ':' + chordDeg;
    if (leadCache.has(id)) return leadCache.get(id);
    const r = rng(seed * 13 + chordDeg * 7 + 5);
    const pat = new Array(16).fill(null);
    let deg = chordDeg + [0, 2, 4][Math.floor(r() * 3)];
    for (let i = 0; i < 16; i++) {
      const strong = i % 4 === 0;
      if (r() < (strong ? 0.75 : i % 2 === 0 ? 0.35 : 0.12)) {
        if (strong) deg = chordDeg + [0, 2, 4, 7][Math.floor(r() * 4)];
        else deg += [-1, 1, 1, 2, -2][Math.floor(r() * 5)];
        pat[i] = deg;
      }
    }
    leadCache.set(id, pat);
    return pat;
  }

  // A slightly changed copy of a bar: one or two notes move by a step or two, appear, or drop out.
  // The downbeat always keeps a note so the phrase stays anchored.
  function mutate(pat, r) {
    const out = pat.slice();
    const edits = 1 + Math.floor(r() * 2);
    for (let k = 0; k < edits; k++) {
      const i = Math.floor(r() * 16);
      if (out[i] !== null) {
        const roll = r();
        if (roll < 0.65 || i === 0) out[i] += [-2, -1, 1, 2][Math.floor(r() * 4)];
        else out[i] = null;
      } else {
        let prev = 0;
        for (let j = i; j >= 0; j--) if (out[j] !== null) { prev = out[j]; break; }
        out[i] = prev + [-1, 1, 2][Math.floor(r() * 3)];
      }
    }
    return out;
  }

  // Which variation of the phrase plays at a given bar of the world. The 4-bar phrase repeats
  // 2-4 times (seeded), then the next variation takes over.
  function variationAt(seed, barInWorld) {
    const phrase = Math.floor(barInWorld / 4);
    let v = 0, start = 0;
    for (;;) {
      const reps = 2 + Math.floor(rng(seed * 97 + v * 13)() * 3);
      if (phrase < start + reps) return v;
      start += reps;
      v++;
    }
  }

  // Melody for one bar: the world's base phrase, evolved `variation` times
  function melodyBar(seed, chordDeg, barInPhrase, variation) {
    const id = `m:${seed}:${chordDeg}:${barInPhrase}:${variation}`;
    if (leadCache.has(id)) return leadCache.get(id);
    const pat = variation === 0
      ? leadPattern(seed * 4 + barInPhrase, chordDeg)
      : mutate(melodyBar(seed, chordDeg, barInPhrase, variation - 1), rng(seed * 7919 + variation * 31 + barInPhrase));
    leadCache.set(id, pat);
    return pat;
  }

  // --- Sequencer ---------------------------------------------------------------------
  function targetBpm() {
    let b;
    if (G.state === 'title') b = 90;
    else if (G.state === 'dead') b = 84;
    else b = 100 + 60 * G.speed;   // play / freefall: follows the scroll speed
    if (G.slow) b *= 0.6;
    return b;
  }

  function energyNow() {
    switch (S.mode) {
      case 'title': return 0.12;
      case 'dead': return 0.1;
      case 'freefall': return 0.5;
      default: return clamp(0.3 + 0.35 * G.progress + 0.35 * G.speed, 0, 1);
    }
  }

  function applyBar() {
    switch (S.mode) {
      case 'title': S.key = 0; S.prog = TITLE_PROG; S.timbre = TIMBRES[0]; break;
      case 'dead': S.key = 0; S.prog = DEAD_PROG; S.timbre = TIMBRES[0]; break;
      case 'freefall': S.key = 0; S.prog = [4, 4, 4, 4]; break;   // hold the dominant (G)
      default: {
        const tag = `${G.loop}:${G.world}`;
        if (S.worldTag !== tag) { S.worldTag = tag; S.barInWorld = 0; }
        S.key = KEY_STEPS[Math.min(G.world, KEY_STEPS.length - 1)];
        S.timbre = TIMBRES[G.worldId] || TIMBRES[0];
        S.seed = G.worldId * 31 + G.world * 7 + G.loop * 101;
        S.prog = PROGS[(G.worldId * 7 + G.world * 3 + G.loop) % PROGS.length];
      }
    }
    delay.delayTime.setValueAtTime(Math.min(0.9, stepDur() * 3), ac.currentTime);
  }

  // Big resolution chord at the end of the celebration: home key, I chord, everything at once
  function resolveHit(t) {
    crash(t, 0.18);
    kick(t, 0.6);
    for (const [deg, oct] of [[0, -1], [0, 0], [2, 1], [4, 1], [0, 2], [2, 2], [4, 2]]) {
      voice('sawtooth', deg2midi(deg, oct, 0), t, 2.2, 0.035, { pad: true, attack: 0.01, cutoff: 2600 });
    }
    [0, 2, 4, 7, 9, 11, 14].forEach((deg, i) =>
      voice('square', deg2midi(deg, 2, 0), t + i * stepDur() * 0.5, 0.25, 0.03, { echo: true }));
  }

  // Schedule one 16th-note step. Returns a new step number to jump to, if any.
  function scheduleStep(s, t) {
    const pos = s % 16, bar = Math.floor(s / 16);
    let jumpTo;
    if (pos % 4 === 0) {
      // Beat: mode changes and energy are quantised to beats
      if (resolvePending) {
        resolvePending = false;
        S.mode = 'play';
        applyBar();
        resolveHit(t);
        S.energy = energyNow();
        return 13; // the chord fills this beat; a fresh bar starts on the next downbeat
      }
      const want = G.state === 'paused' ? S.mode : G.state;
      if (want !== S.mode) {
        if (want === 'freefall') freefallSteps = 0;
        S.mode = want;
        applyBar();
      }
      S.energy = energyNow();
    }
    if (pos === 0) {
      applyBar();
      S.curBar = S.barInWorld++;
    }

    const e = S.energy, T = S.timbre, sd = stepDur();
    const inGame = S.mode === 'play';
    const chordDeg = S.prog[(inGame ? S.curBar : bar) % S.prog.length];
    const calm = S.mode === 'title' || S.mode === 'dead';
    const danger = S.mode === 'play' ? G.danger : 0;

    // Pad: the chord, held for the bar
    if (pos === 0 && (calm || (PAD_IN_GAME && S.mode !== 'freefall'))) {
      for (const i of [0, 2, 4]) {
        voice(calm ? 'triangle' : T.pad, deg2midi(chordDeg + i, 1), t, sd * 16, calm ? 0.028 : 0.022,
          { pad: true, attack: calm ? 0.7 : 0.08, cutoff: calm ? 1200 : T.padCut });
      }
      if (T.bell || calm) voice('sine', deg2midi(chordDeg + 4, 3), t, sd * 10, calm ? 0.02 : 0.025, { echo: true });
    }

    if (S.mode === 'freefall') {
      // Drum roll that speeds up and swells, over a rising arpeggio on the dominant
      freefallSteps++;
      const every = freefallSteps < 16 ? 4 : freefallSteps < 32 ? 2 : 1;
      if (pos % every === 0) noise(t, 0.08, Math.min(0.22, 0.05 + freefallSteps * 0.004), 'bandpass', 1800, 0.9);
      if (pos % 2 === 0) {
        const n = deg2midi(chordDeg + [0, 2, 4][(pos / 2) % 3] + 7 * Math.floor(freefallSteps / 24), 2);
        voice('square', n, t, sd * 2, 0.022, { echo: true });
      }
      return jumpTo;
    }

    // Arpeggio
    if (calm) {
      if (pos % 4 === 0 || pos === 10) {
        const n = deg2midi(chordDeg + [0, 2, 4, 2][(pos / 4) % 4 | 0], 2);
        voice('triangle', n, t, sd * 3, 0.022, { echo: true, cutoff: 2400 });
      }
    } else if (ARP_IN_GAME && e >= 0.3) {
      const pat = [0, 2, 4, 2];
      const deg = chordDeg + pat[pos % 4] + (pos >= 8 ? 7 : 0);
      const oct = T.bounce && pos % 2 ? 3 : 2;
      voice(T.arp, deg2midi(deg, oct), t, sd * 0.9, 0.018, { echo: true, cutoff: 3000 });
    }

    // Bass: driving octave-bounce 8ths
    if (!calm && e >= 0.35 && pos % 2 === 0) {
      voice('sawtooth', deg2midi(chordDeg, -1) + (pos % 4 === 2 ? 12 : 0), t, sd * 1.8, 0.07, { cutoff: T.bassCut, q: 4 });
    }

    // Drums
    if (!calm) {
      if (e >= 0.4 && pos % 4 === 0) kick(t);
      if (danger > 0.5 && (pos === 3 || pos === 11)) kick(t, 0.35 * danger);  // heartbeat
      const hats16 = danger > 0.35;
      if ((e >= 0.5 && pos % 4 === 2) || (e >= 0.75 && pos % 2 === 0) || hats16) {
        hat(t, hats16 ? 0.035 + 0.03 * danger : 0.05, pos % 4 === 2 && e >= 0.75);
      }
      if (e >= 0.6 && (pos === 4 || pos === 12)) clap(t);
    }

    // Lead melody: a 4-bar phrase that repeats 2-4 times, then evolves slightly
    if (inGame) {
      if (pos === 0) S.variation = variationAt(S.seed, S.curBar);
      const pat = melodyBar(S.seed, chordDeg, S.curBar % 4, S.variation);
      if (pat[pos] !== null) {
        let len = 1;
        while (pos + len < 16 && pat[pos + len] === null && len < 4) len++;
        voice(T.lead, deg2midi(pat[pos], 2), t, sd * len * 0.95, 0.034, { echo: true, vibrato: 12, cutoff: 3500 });
      }
    }

    // Spike tension: off-key pulse (the tritone above the key) getting louder as danger rises
    if (danger > 0.15) {
      voice('square', HOME + S.key + 6 + 36, t, sd * 0.6, 0.02 * danger, { cutoff: 2000 + 4000 * danger });
    }
    return jumpTo;
  }

  function tick() {
    if (!ac) return;
    const now = ac.currentTime;
    // Glide tempo towards the target
    bpm += (targetBpm() - bpm) * 0.06;
    // Prune finished voices
    for (let i = live.length - 1; i >= 0; i--) if (live[i].end < now - 0.1) live.splice(i, 1);
    if (now < quietUntil) {
      nextTime = quietUntil;
      step = 0;
      return;
    }
    if (nextTime < now - 0.2) nextTime = now + 0.05; // recover after the tab was hidden
    while (nextTime < now + 0.12) {
      const jump = scheduleStep(step, nextTime);
      nextTime += stepDur();
      step = jump !== undefined ? jump : step + 1;
    }
  }

  // Death: everything slows down like a tape stopping, then silence before the calm phrase
  function tapeStop() {
    const now = ac.currentTime;
    for (const v of live) {
      if (v.end <= now) continue;
      try {
        const f = v.osc.frequency;
        const cur = Math.max(30, f.value);
        f.cancelScheduledValues(now);
        f.setValueAtTime(cur, now);
        f.exponentialRampToValueAtTime(Math.max(20, cur / 5), now + 0.9);
      } catch { /* voice may already have stopped */ }
    }
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(1, now);
    bus.gain.linearRampToValueAtTime(0, now + 1.0);
    bus.gain.setValueAtTime(1, now + 1.6);
    quietUntil = now + 1.6;
    S.mode = 'dead';
  }

  return {
    set(params) {
      Object.assign(G, params);
      if (!ac && !init()) return;
      const now = ac.currentTime;
      const muffled = G.slow || G.state === 'paused';
      muffle.frequency.setTargetAtTime(muffled ? 450 : 18000, now, 0.12);
      const duck = now < duckUntil ? 0.3 : 1;
      out.gain.setTargetAtTime(enabled ? (G.state === 'paused' ? 0.25 : 0.45) * duck : 0, now, duck < 1 ? 0.04 : 0.25);
    },
    event(name) {
      if (!ac) return;
      if (name === 'death') tapeStop();
      if (name === 'resolve') resolvePending = true;
      if (name === 'duck') duckUntil = ac.currentTime + 1.3;   // long enough for the fart + laugh
    },
    toggle() {
      enabled = !enabled;
      try { localStorage.setItem('g4v1n.music', enabled ? '1' : '0'); } catch { /* ignore */ }
    },
    get enabled() { return enabled; },
    // For testing: the melody variation used at each of the first n bars of a world,
    // and how many bars' patterns actually changed from one variation to the next
    plan(seed, n = 48) {
      const vars = Array.from({ length: n }, (_, b) => variationAt(seed, b));
      let changedBars = 0;
      for (let b = 4; b < n; b++) {
        const a = melodyBar(seed, 0, b % 4, vars[b]), p = melodyBar(seed, 0, b % 4, vars[b - 4]);
        if (a.join() !== p.join()) changedBars++;
      }
      return { variationPerPhrase: vars.filter((_, b) => b % 4 === 0).join(' '), changedBars };
    },
    // For testing: what's playing right now
    get debug() {
      const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
      return { mode: S.mode, key: names[S.key % 12], prog: S.prog.join(''), bar: S.curBar, variation: S.variation,
        level: out ? +out.gain.value.toFixed(3) : null, energy: +S.energy.toFixed(2), bpm: Math.round(bpm),
        muffled: muffle ? Math.round(muffle.frequency.value) : null };
    },
  };
})();
