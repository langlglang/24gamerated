/**
 * The background track for the puzzle videos, synthesised with Web Audio so
 * there's nothing to license: a light 120 BPM groove (kick, snare, hats,
 * bass, Am–F–C–G pads and a plucked arpeggio) under the countdown, the drums
 * dropping out under a rising sweep for the last three seconds, then a sting
 * on the reveal: bright for "it's possible", dark for "no solution".
 *
 * Everything is scheduled up front against the AudioContext clock, so it
 * stays in time with the video however the frames are drawn.
 */

const BPM = 120;
const BEAT = 60 / BPM; // 0.5 s: two beats per countdown second
const BAR = BEAT * 4;

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

// Am, F, C, G, one bar each.
const CHORDS: readonly (readonly number[])[] = [
  [57, 60, 64],
  [53, 57, 60],
  [48, 52, 55],
  [55, 59, 62],
];
const ROOTS = [45, 41, 48, 43];

export type Ending = 'solved' | 'none' | 'ask';

export function scheduleMusic(
  audio: AudioContext,
  out: AudioNode,
  opts: { start: number; intro: number; countdown: number; outro: number; ending: Ending },
): void {
  // Mix bus: headroom, then a fast compressor acting as a limiter and a
  // little make-up gain, so stacked hits never clip the recording.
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
    const len = audio.sampleRate;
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

  const kick = (at: number, vol = 0.9) => {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.setValueAtTime(150, at);
    o.frequency.exponentialRampToValueAtTime(45, at + 0.12);
    env(g, at, vol, 0.002, 0.28);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + 0.32);
  };
  const snare = (at: number, vol = 0.3) => {
    const s = audio.createBufferSource();
    s.buffer = noise;
    const f = audio.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1500;
    const g = audio.createGain();
    env(g, at, vol, 0.002, 0.16);
    s.connect(f).connect(g).connect(master);
    s.start(at);
    s.stop(at + 0.2);
    const o = audio.createOscillator();
    o.type = 'triangle';
    o.frequency.value = 190;
    const og = audio.createGain();
    env(og, at, vol * 0.6, 0.002, 0.08);
    o.connect(og).connect(master);
    o.start(at);
    o.stop(at + 0.1);
  };
  const hat = (at: number, vol = 0.08) => {
    const s = audio.createBufferSource();
    s.buffer = noise;
    const f = audio.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 8000;
    const g = audio.createGain();
    env(g, at, vol, 0.001, 0.045);
    s.connect(f).connect(g).connect(master);
    s.start(at);
    s.stop(at + 0.06);
  };
  const bass = (at: number, midi: number, len: number) => {
    const o = audio.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = hz(midi);
    const f = audio.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 420;
    const g = audio.createGain();
    env(g, at, 0.2, 0.005, len);
    o.connect(f).connect(g).connect(master);
    o.start(at);
    o.stop(at + len + 0.05);
  };
  const pad = (at: number, notes: readonly number[], len: number, vol = 0.035, cutoff = 1500) => {
    const f = audio.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = audio.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.08);
    g.gain.setValueAtTime(vol, at + len - 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    f.connect(g).connect(master);
    for (const n of notes) {
      for (const detune of [-7, 7]) {
        const o = audio.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = hz(n);
        o.detune.value = detune;
        o.connect(f);
        o.start(at);
        o.stop(at + len + 0.05);
      }
    }
  };
  const pluck = (at: number, midi: number, vol = 0.07, len = 0.22, type: OscillatorType = 'triangle') => {
    const o = audio.createOscillator();
    o.type = type;
    o.frequency.value = hz(midi);
    const g = audio.createGain();
    env(g, at, vol, 0.003, len);
    o.connect(g).connect(master);
    o.start(at);
    o.stop(at + len + 0.05);
  };
  const tick = (at: number, strong: boolean) => {
    const o = audio.createOscillator();
    o.type = 'square';
    o.frequency.value = strong ? 1760 : 1320;
    const f = audio.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = strong ? 1760 : 1320;
    const g = audio.createGain();
    env(g, at, strong ? 0.14 : 0.05, 0.001, 0.04);
    o.connect(f).connect(g).connect(master);
    o.start(at);
    o.stop(at + 0.06);
  };

  const { start, intro, countdown, outro, ending } = opts;
  const groove = start + intro;
  const end = groove + countdown;
  const tension = Math.max(groove, end - 3);

  // Pickup under the intro: a quick rising arpeggio.
  [57, 60, 64, 69].forEach((n, i) => pluck(start + i * (intro / 4), n + 12, 0.06, 0.15));

  // The groove, bar by bar, until the last three seconds.
  for (let bar = 0; groove + bar * BAR < end; bar++) {
    const b0 = groove + bar * BAR;
    const chord = CHORDS[bar % 4]!;
    const root = ROOTS[bar % 4]!;
    pad(b0, chord, Math.min(BAR, end - b0));
    for (let s = 0; s < 16; s++) {
      const at = b0 + (s * BEAT) / 4;
      if (at >= end) break;
      const calm = at >= tension;
      if (!calm) {
        if (s % 4 === 0) kick(at);
        if (s === 4 || s === 12) snare(at);
        if (s % 2 === 0) hat(at, s % 4 === 2 ? 0.1 : 0.06);
        if (s % 2 === 0) bass(at, s % 8 === 6 ? root + 12 : root, BEAT / 2 - 0.02);
      }
      // Arpeggio climbs an octave in the tension stretch.
      const arp = [chord[0]!, chord[1]!, chord[2]!, chord[1]!];
      pluck(at, arp[s % 4]! + (calm ? 24 : 12), calm ? 0.05 : 0.045, 0.16);
    }
  }

  // Seconds ticks, sharper for the last three.
  for (let s = 0; s < countdown; s++) tick(groove + s, countdown - s <= 3);

  // Rising sweep for the last three seconds.
  {
    const src = audio.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = audio.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 6;
    f.frequency.setValueAtTime(300, tension);
    f.frequency.exponentialRampToValueAtTime(6000, end);
    const g = audio.createGain();
    g.gain.setValueAtTime(0.0001, tension);
    g.gain.exponentialRampToValueAtTime(0.14, end - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.05);
    src.connect(f).connect(g).connect(master);
    src.start(tension);
    src.stop(end + 0.1);
  }

  // The sting.
  kick(end, 1);
  if (ending === 'none') {
    const o = audio.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(220, end);
    o.frequency.exponentialRampToValueAtTime(55, end + 0.6);
    const f = audio.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 700;
    const g = audio.createGain();
    env(g, end, 0.22, 0.01, 0.7);
    o.connect(f).connect(g).connect(master);
    o.start(end);
    o.stop(end + 0.8);
    pad(end + 0.1, [45, 57, 60, 64], outro - 0.2, 0.04, 900);
  } else {
    const chord = ending === 'solved' ? [60, 64, 67, 72] : [57, 60, 64, 69];
    chord.forEach((n, i) => pluck(end + i * 0.04, n + 12, 0.09, 0.9));
    pluck(end + 0.18, ending === 'solved' ? 96 : 93, 0.06, 1.2, 'sine');
    pluck(end + 0.3, ending === 'solved' ? 100 : 96, 0.05, 1.4, 'sine');
    pad(end, chord, outro - 0.1, 0.045, 2400);
    bass(end, chord[0]! - 24, 1.2);
  }
  // Soft groove back in under the end card, so the loop doesn't fall silent.
  for (let s = 0; end + 0.5 + s * BEAT < end + outro - 0.2; s++) {
    const at = end + 0.5 + s * BEAT;
    hat(at, 0.04);
    if (s % 2 === 0) kick(at, 0.4);
  }
}
