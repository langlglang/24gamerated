/**
 * Background music for the puzzle videos, synthesised with Web Audio so
 * there's nothing to license. Several styles share one toolkit of simple
 * instruments; every style follows the same shape:
 *
 *   intro pickup → groove under the countdown → a build for the last three
 *   seconds → a sting on the reveal (bright if solvable, dark if not) → a
 *   light tail under the end card so the loop never falls silent.
 *
 * Everything is scheduled up front on the AudioContext clock, so it stays in
 * time with the video however the frames are drawn. A limiter on the mix bus
 * keeps the recording from clipping.
 */

export type Ending = 'solved' | 'none' | 'ask';
export type MusicStyle = 'quiz' | 'upbeat' | 'marimba' | 'groove' | 'ticks';

export const MUSIC_STYLES: { value: MusicStyle; label: string }[] = [
  { value: 'quiz', label: 'Quiz show' },
  { value: 'upbeat', label: 'Upbeat' },
  { value: 'marimba', label: 'Marimba' },
  { value: 'groove', label: 'Chill groove' },
  { value: 'ticks', label: 'Ticks only' },
];

const BPM = 120;
const BEAT = 60 / BPM; // 0.5 s: two beats per countdown second
const BAR = BEAT * 4;
const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

interface Opts {
  start: number;
  intro: number;
  countdown: number;
  outro: number;
  ending: Ending;
  style?: MusicStyle;
}

export function scheduleMusic(audio: BaseAudioContext, out: AudioNode, opts: Opts): void {
  const kit = makeKit(audio, out);
  const style = opts.style ?? 'quiz';
  const t = {
    start: opts.start,
    groove: opts.start + opts.intro,
    end: opts.start + opts.intro + opts.countdown,
    tension: Math.max(opts.start + opts.intro, opts.start + opts.intro + opts.countdown - 3),
    tail: opts.start + opts.intro + opts.countdown + opts.outro,
    countdown: opts.countdown,
    ending: opts.ending,
  };
  // The clock tick runs under every style.
  for (let s = 0; s < t.countdown; s++) kit.tick(t.groove + s, t.countdown - s <= 3, style === 'ticks' ? 1.6 : 1);
  if (style === 'quiz') quiz(kit, t);
  else if (style === 'upbeat') upbeat(kit, t);
  else if (style === 'marimba') marimba(kit, t);
  else if (style === 'groove') groove(kit, t);
  else ticksOnly(kit, t);
}

interface Times {
  start: number;
  groove: number;
  end: number;
  tension: number;
  tail: number;
  countdown: number;
  ending: Ending;
}

type Kit = ReturnType<typeof makeKit>;

function makeKit(audio: BaseAudioContext, out: AudioNode) {
  const master = audio.createGain();
  master.gain.value = 0.5;
  const comp = audio.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 6;
  comp.ratio.value = 12;
  comp.attack.value = 0.002;
  comp.release.value = 0.12;
  const makeup = audio.createGain();
  makeup.gain.value = 1.15;
  master.connect(comp).connect(makeup).connect(out);

  const noise = (() => {
    const len = audio.sampleRate * 2;
    const buf = audio.createBuffer(1, len, audio.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  })();

  const env = (g: GainNode, at: number, peak: number, attack: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  };
  const osc = (at: number, type: OscillatorType, freq: number, dur: number, dest: AudioNode, detune = 0) => {
    const o = audio.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    o.detune.value = detune;
    o.connect(dest);
    o.start(at);
    o.stop(at + dur + 0.05);
    return o;
  };
  const noiseHit = (at: number, type: BiquadFilterType, freq: number, vol: number, decay: number, q = 1) => {
    const s = audio.createBufferSource();
    s.buffer = noise;
    const f = audio.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = audio.createGain();
    env(g, at, vol, 0.002, decay);
    s.connect(f).connect(g).connect(master);
    s.start(at, Math.random());
    s.stop(at + decay + 0.05);
  };

  return {
    audio,
    master,
    kick(at: number, vol = 0.9) {
      const g = audio.createGain();
      env(g, at, vol, 0.002, 0.3);
      g.connect(master);
      const o = osc(at, 'sine', 150, 0.32, g);
      o.frequency.setValueAtTime(150, at);
      o.frequency.exponentialRampToValueAtTime(45, at + 0.12);
    },
    snare(at: number, vol = 0.28) {
      noiseHit(at, 'highpass', 1500, vol, 0.15);
      const g = audio.createGain();
      env(g, at, vol * 0.6, 0.002, 0.08);
      g.connect(master);
      osc(at, 'triangle', 190, 0.1, g);
    },
    clap(at: number, vol = 0.3) {
      for (const d of [0, 0.012, 0.024]) noiseHit(at + d, 'bandpass', 1400, vol, 0.1, 1.5);
    },
    hat(at: number, vol = 0.07, open = false) {
      noiseHit(at, 'highpass', 8000, vol, open ? 0.18 : 0.04);
    },
    shaker(at: number, vol = 0.05) {
      noiseHit(at, 'bandpass', 6000, vol, 0.06, 2);
    },
    crash(at: number, vol = 0.18) {
      noiseHit(at, 'highpass', 5000, vol, 1.6);
    },
    /** A low boom for big hits. */
    boom(at: number, vol = 0.8) {
      const g = audio.createGain();
      env(g, at, vol, 0.003, 0.9);
      g.connect(master);
      const o = osc(at, 'sine', 90, 1, g);
      o.frequency.exponentialRampToValueAtTime(32, at + 0.6);
    },
    bass(at: number, midi: number, len: number, vol = 0.2, type: OscillatorType = 'sawtooth', cutoff = 420) {
      const f = audio.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = cutoff;
      const g = audio.createGain();
      env(g, at, vol, 0.005, len);
      f.connect(g).connect(master);
      osc(at, type, hz(midi), len, f);
    },
    pad(at: number, notes: readonly number[], len: number, vol = 0.035, cutoff = 1500, cutoffEnd?: number) {
      const f = audio.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff, at);
      if (cutoffEnd) f.frequency.exponentialRampToValueAtTime(cutoffEnd, at + len);
      const g = audio.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(vol, at + 0.08);
      g.gain.setValueAtTime(vol, at + Math.max(0.1, len - 0.12));
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      f.connect(g).connect(master);
      for (const n of notes) for (const d of [-8, 8]) osc(at, 'sawtooth', hz(n), len, f, d);
    },
    /** Short bright chord stab (synth brass / pop stab). */
    stab(at: number, notes: readonly number[], vol = 0.05, len = 0.18, cutoff = 3000) {
      const f = audio.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff, at);
      f.frequency.exponentialRampToValueAtTime(cutoff / 4, at + len);
      const g = audio.createGain();
      env(g, at, vol, 0.004, len);
      f.connect(g).connect(master);
      for (const n of notes) for (const d of [-10, 10]) osc(at, 'sawtooth', hz(n), len, f, d);
    },
    pluck(at: number, midi: number, vol = 0.07, len = 0.22, type: OscillatorType = 'triangle') {
      const g = audio.createGain();
      env(g, at, vol, 0.003, len);
      g.connect(master);
      osc(at, type, hz(midi), len, g);
    },
    /** Marimba-ish: a sine with a quickly-fading 4th harmonic for the mallet. */
    marimba(at: number, midi: number, vol = 0.12, len = 0.35) {
      const g = audio.createGain();
      env(g, at, vol, 0.002, len);
      g.connect(master);
      osc(at, 'sine', hz(midi), len, g);
      const h = audio.createGain();
      env(h, at, vol * 0.35, 0.001, 0.05);
      h.connect(master);
      osc(at, 'sine', hz(midi) * 4, 0.06, h);
    },
    bell(at: number, midi: number, vol = 0.06, len = 1.4) {
      const g = audio.createGain();
      env(g, at, vol, 0.002, len);
      g.connect(master);
      osc(at, 'sine', hz(midi), len, g);
      const h = audio.createGain();
      env(h, at, vol * 0.4, 0.002, len * 0.5);
      h.connect(master);
      osc(at, 'sine', hz(midi) * 2.76, len * 0.5, h);
    },
    tick(at: number, strong: boolean, scale = 1) {
      const f = audio.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = strong ? 1760 : 1320;
      const g = audio.createGain();
      env(g, at, (strong ? 0.14 : 0.05) * scale, 0.001, 0.04);
      f.connect(g).connect(master);
      osc(at, 'square', strong ? 1760 : 1320, 0.06, f);
    },
    riser(from: number, to: number, vol = 0.14) {
      const s = audio.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      const f = audio.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = 6;
      f.frequency.setValueAtTime(300, from);
      f.frequency.exponentialRampToValueAtTime(6000, to);
      const g = audio.createGain();
      g.gain.setValueAtTime(0.0001, from);
      g.gain.exponentialRampToValueAtTime(vol, to - 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, to + 0.05);
      s.connect(f).connect(g).connect(master);
      s.start(from);
      s.stop(to + 0.1);
    },
    /** A snare roll that speeds up from 8ths to 32nds and rises in pitch. */
    roll(from: number, to: number, vol = 0.18) {
      let at = from;
      while (at < to - 0.01) {
        const p = (at - from) / (to - from);
        noiseHit(at, 'bandpass', 1200 + 2400 * p, vol * (0.5 + 0.5 * p), 0.06, 1.2);
        at += BEAT / (p < 0.34 ? 2 : p < 0.67 ? 4 : 8);
      }
    },
    /** A falling "wah wah" for the no-solution reveal. */
    wahwah(at: number, notes: readonly number[], vol = 0.12) {
      notes.forEach((n, i) => {
        const len = i === notes.length - 1 ? 0.9 : 0.32;
        const f = audio.createBiquadFilter();
        f.type = 'lowpass';
        f.Q.value = 6;
        const t0 = at + i * 0.34;
        f.frequency.setValueAtTime(400, t0);
        f.frequency.linearRampToValueAtTime(1400, t0 + 0.12);
        f.frequency.linearRampToValueAtTime(500, t0 + len);
        const g = audio.createGain();
        env(g, t0, vol, 0.02, len);
        f.connect(g).connect(master);
        const o = osc(t0, 'sawtooth', hz(n), len, f);
        if (i === notes.length - 1) {
          const lfo = audio.createOscillator();
          lfo.frequency.value = 6;
          const depth = audio.createGain();
          depth.gain.value = 12;
          lfo.connect(depth).connect(o.detune);
          lfo.start(t0);
          lfo.stop(t0 + len);
        }
      });
    },
  };
}

/** Steps through a bar in 16ths, calling `fn(at, step)` until `until`. */
function bars(from: number, until: number, fn: (bar: number, b0: number) => void) {
  for (let bar = 0; from + bar * BAR < until; bar++) fn(bar, from + bar * BAR);
}

/**
 * Quiz show: a tense minor pulse, like a TV game-show countdown. Staccato
 * bass ostinato in D minor, a slowly-opening pad, timpani-ish booms; the last
 * three seconds climb chromatically under a snare roll; the reveal lands on a
 * brass-like major hit, or a "wah wah" when there's no solution.
 */
function quiz(k: Kit, t: Times) {
  const OSTINATO = [38, 50, 45, 50, 41, 50, 45, 50]; // D2 pedal with a little motion
  k.stab(t.start, [50, 53, 57], 0.04, 0.5, 1800);
  k.boom(t.start, 0.5);
  k.pad(t.groove, [50, 53, 57, 62], t.tension - t.groove + 0.05, 0.03, 500, 2400);
  bars(t.groove, t.tension, (bar, b0) => {
    if (bar % 2 === 0) k.boom(b0, 0.45);
    for (let s = 0; s < 16; s++) {
      const at = b0 + (s * BEAT) / 4;
      if (at >= t.tension) break;
      if (s % 2 === 0) k.bass(at, OSTINATO[(s / 2) % 8]!, BEAT / 2 - 0.05, 0.18, 'sawtooth', 700);
      k.hat(at, s % 4 === 0 ? 0.05 : 0.025);
      if (s === 8) k.snare(at, 0.12);
    }
  });
  // Build: chromatic climb in 8ths, snare roll, riser.
  let note = 38;
  for (let at = t.tension; at < t.end - 0.01; at += BEAT / 2) {
    k.bass(at, note, BEAT / 2 - 0.04, 0.2, 'sawtooth', 900);
    k.stab(at, [note + 12, note + 15], 0.018, 0.15, 2200);
    note += 1;
  }
  k.roll(t.tension, t.end, 0.16);
  k.riser(t.tension, t.end, 0.1);
  // Reveal.
  k.boom(t.end, 0.9);
  k.crash(t.end, 0.14);
  if (t.ending === 'none') {
    k.stab(t.end, [38, 50, 53, 57], 0.05, 0.6, 1200);
    k.wahwah(t.end + 0.45, [58, 57, 56, 55], 0.11);
  } else {
    const chord = t.ending === 'solved' ? [50, 54, 57, 62, 66] : [50, 53, 57, 62];
    k.stab(t.end, chord, 0.06, 1.1, 4000);
    k.stab(t.end + 0.5, chord, 0.035, 0.9, 3000);
    k.bell(t.end + 0.08, t.ending === 'solved' ? 86 : 81, 0.05);
  }
  // Tail: a soft pulse under the end card.
  for (let at = t.end + 1.2; at < t.tail - 0.2; at += BEAT) k.bass(at, 38, 0.2, 0.08, 'sawtooth', 500);
}

/**
 * Upbeat: bright electro-pop. Four-on-the-floor, claps, offbeat hats, an
 * offbeat bass and chord stabs over C–G–Am–F with a simple hook; the last
 * three seconds drop the kick for a snare-roll build, then the reveal "drops".
 */
function upbeat(k: Kit, t: Times) {
  const CHORDS = [
    [60, 64, 67],
    [55, 59, 62],
    [57, 60, 64],
    [53, 57, 60],
  ];
  const ROOTS = [36, 43, 45, 41];
  const HOOK = [72, 74, 76, 79, 76, 74, 72, 67]; // 8ths over each bar
  [60, 64, 67, 72].forEach((n, i) => k.pluck(t.start + i * 0.18, n + 12, 0.06, 0.15, 'square'));
  bars(t.groove, t.tension, (bar, b0) => {
    const chord = CHORDS[bar % 4]!;
    for (let s = 0; s < 16; s++) {
      const at = b0 + (s * BEAT) / 4;
      if (at >= t.tension) break;
      if (s % 4 === 0) k.kick(at, 0.85);
      if (s === 4 || s === 12) k.clap(at, 0.22);
      if (s % 4 === 2) {
        k.hat(at, 0.07, true);
        k.bass(at, ROOTS[bar % 4]!, BEAT / 2 - 0.03, 0.2, 'square', 600);
        k.stab(at, chord, 0.03, 0.14, 3500);
      }
      if (s % 2 === 0 && bar % 2 === 1) k.pluck(at, HOOK[s / 2]!, 0.045, 0.14, 'square');
    }
  });
  // Build.
  k.roll(t.tension, t.end, 0.2);
  k.riser(t.tension, t.end, 0.12);
  for (let at = t.tension; at < t.end - 0.01; at += BEAT) k.stab(at, [60, 64, 67], 0.022, 0.12, 2500 + 2000 * ((at - t.tension) / 3));
  // Drop.
  k.kick(t.end, 1);
  k.crash(t.end, 0.16);
  if (t.ending === 'none') {
    k.stab(t.end, [45, 57, 60, 64], 0.05, 0.5, 1500);
    k.wahwah(t.end + 0.4, [64, 63, 62, 61], 0.09);
  } else {
    const chord = t.ending === 'solved' ? [60, 64, 67, 72, 76] : [57, 60, 64, 69];
    k.stab(t.end, chord, 0.06, 0.8, 5000);
    [72, 76, 79, 84].forEach((n, i) => k.pluck(t.end + 0.1 + i * 0.09, n, 0.05, 0.3, 'square'));
  }
  for (let at = t.end + 0.5; at < t.tail - 0.2; at += BEAT) {
    k.kick(at, 0.5);
    k.hat(at + BEAT / 2, 0.05, true);
  }
}

/**
 * Marimba: playful and light, the classic puzzle-game sound. A marimba melody
 * on the C major pentatonic, pizzicato bass, shaker and finger snaps; the
 * build is a climbing marimba tremolo; the reveal is a happy arpeggio or a
 * falling one.
 */
function marimba(k: Kit, t: Times) {
  const MELODY = [72, 76, 79, 76, 74, 72, 69, 72, 74, 76, 74, 72, 67, 69, 72, 0];
  const BASS = [48, 55, 57, 53];
  [60, 64, 67, 72].forEach((n, i) => k.marimba(t.start + i * 0.15, n + 12, 0.1));
  bars(t.groove, t.tension, (bar, b0) => {
    for (let s = 0; s < 16; s++) {
      const at = b0 + (s * BEAT) / 4;
      if (at >= t.tension) break;
      k.shaker(at, s % 2 === 0 ? 0.04 : 0.025);
      if (s === 0) k.kick(at, 0.45);
      if (s === 4 || s === 12) k.clap(at, 0.12);
      if (s % 4 === 0) k.bass(at, BASS[bar % 4]! + (s === 8 ? 7 : 0), 0.18, 0.18, 'triangle', 800);
      if (s % 2 === 0) {
        const n = MELODY[(s / 2 + (bar % 2) * 8) % 16]!;
        if (n) k.marimba(at, n, 0.11, 0.3);
      }
    }
  });
  // Build: tremolo climbing the pentatonic scale.
  const SCALE = [72, 74, 76, 79, 81, 84];
  for (let at = t.tension; at < t.end - 0.01; at += BEAT / 4) {
    const p = (at - t.tension) / (t.end - t.tension);
    k.marimba(at, SCALE[Math.min(SCALE.length - 1, Math.floor(p * SCALE.length))]!, 0.06 + 0.06 * p, 0.12);
  }
  k.riser(t.tension, t.end, 0.06);
  // Reveal.
  k.kick(t.end, 0.7);
  if (t.ending === 'none') {
    [79, 76, 72, 67, 60].forEach((n, i) => k.marimba(t.end + i * 0.16, n, 0.12, 0.5));
    k.bass(t.end + 0.8, 36, 0.8, 0.18, 'triangle', 600);
  } else {
    [72, 76, 79, 84, 88].forEach((n, i) => k.marimba(t.end + i * 0.08, n, 0.12, 0.6));
    k.bell(t.end + 0.45, 96, 0.05);
    k.bass(t.end, 36, 1, 0.18, 'triangle', 800);
  }
  for (let at = t.end + 0.9; at < t.tail - 0.2; at += BEAT / 2) k.shaker(at, 0.03);
}

/** Chill groove: the original track (Am–F–C–G, kick/snare/hats, arpeggio). */
function groove(k: Kit, t: Times) {
  const CHORDS = [
    [57, 60, 64],
    [53, 57, 60],
    [48, 52, 55],
    [55, 59, 62],
  ];
  const ROOTS = [45, 41, 48, 43];
  [57, 60, 64, 69].forEach((n, i) => k.pluck(t.start + i * 0.2, n + 12, 0.06, 0.15));
  bars(t.groove, t.end, (bar, b0) => {
    const chord = CHORDS[bar % 4]!;
    k.pad(b0, chord, Math.min(BAR, t.end - b0));
    for (let s = 0; s < 16; s++) {
      const at = b0 + (s * BEAT) / 4;
      if (at >= t.end) break;
      const calm = at >= t.tension;
      if (!calm) {
        if (s % 4 === 0) k.kick(at);
        if (s === 4 || s === 12) k.snare(at);
        if (s % 2 === 0) k.hat(at, s % 4 === 2 ? 0.1 : 0.06);
        if (s % 2 === 0) k.bass(at, s % 8 === 6 ? ROOTS[bar % 4]! + 12 : ROOTS[bar % 4]!, BEAT / 2 - 0.02);
      }
      const arp = [chord[0]!, chord[1]!, chord[2]!, chord[1]!];
      k.pluck(at, arp[s % 4]! + (calm ? 24 : 12), calm ? 0.05 : 0.045, 0.16);
    }
  });
  k.riser(t.tension, t.end);
  k.kick(t.end, 1);
  if (t.ending === 'none') {
    k.wahwah(t.end + 0.1, [57, 56, 55, 54], 0.1);
    k.pad(t.end + 0.1, [45, 57, 60, 64], t.tail - t.end - 0.3, 0.04, 900);
  } else {
    const chord = t.ending === 'solved' ? [60, 64, 67, 72] : [57, 60, 64, 69];
    chord.forEach((n, i) => k.pluck(t.end + i * 0.04, n + 12, 0.09, 0.9));
    k.bell(t.end + 0.18, t.ending === 'solved' ? 96 : 93, 0.05);
    k.pad(t.end, chord, t.tail - t.end - 0.1, 0.045, 2400);
  }
  for (let at = t.end + 0.5; at < t.tail - 0.2; at += BEAT) {
    k.hat(at, 0.04);
    k.kick(at, 0.4);
  }
}

/** Ticks only: the clock and a light sting, to sit under a trending sound added in the app. */
function ticksOnly(k: Kit, t: Times) {
  k.riser(t.tension, t.end, 0.05);
  if (t.ending === 'none') k.wahwah(t.end, [60, 59, 58, 57], 0.06);
  else [72, 76, 79, 84].forEach((n, i) => k.bell(t.end + i * 0.07, n, 0.04, 0.9));
}
