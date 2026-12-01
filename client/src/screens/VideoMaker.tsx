import { useEffect, useRef, useState } from 'react';
import { rankLabel } from '@24game/shared';
import { H, INTRO_S, W, drawFrame, totalSeconds, type VideoPuzzle } from '../videoFrames.js';
import { randomHand, type HandChoice, type VideoHand } from '../videoHands.js';

const CHOICES: { value: HandChoice; label: string }[] = [
  { value: 'mix', label: 'Mix' },
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
  { value: 'none', label: 'No solution' },
];

const COUNTDOWNS = [15, 30, 45, 60] as const;

/** A short tick each second of the countdown and a buzzer at zero, through `out`. */
function scheduleSounds(audio: AudioContext, out: AudioNode, countdown: number): void {
  const start = audio.currentTime + INTRO_S;
  const beep = (at: number, freq: number, length: number, volume: number) => {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = freq;
    osc.type = 'square';
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + length);
  };
  for (let s = 0; s < countdown; s++) {
    const last5 = countdown - s <= 5;
    beep(start + s, last5 ? 1320 : 880, 0.06, last5 ? 0.25 : 0.12);
  }
  beep(start + countdown, 220, 0.7, 0.35);
}

function pickMime(): { mime: string; ext: string } {
  for (const [mime, ext] of [
    ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'mp4'],
    ['video/mp4', 'mp4'],
    ['video/webm;codecs=vp9,opus', 'webm'],
    ['video/webm', 'webm'],
  ] as const) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  }
  return { mime: '', ext: 'webm' };
}

/**
 * Makes a "can you make 24?" video from a random hand: the cards, a countdown
 * with ticks, then the answer (or "No solution!"), or a prompt to answer in
 * the comments. Not linked from anywhere and kept out of search. Random hands
 * aren't anyone's daily puzzle, so showing the answer spoils nothing.
 */
export function VideoMaker({ onHome }: { onHome: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [choice, setChoice] = useState<HandChoice>('mix');
  const [hand, setHand] = useState<VideoHand>(() => randomHand('mix'));
  const [reveal, setReveal] = useState(true);
  const [countdown, setCountdown] = useState<number>(15);
  const puzzle: VideoPuzzle = { cards: hand.cards, answer: hand.answer, difficulty: hand.difficulty, reveal };
  const [busy, setBusy] = useState<'preview' | 'recording' | null>(null);
  const [download, setDownload] = useState<{ url: string; name: string } | null>(null);
  const stopRef = useRef<() => void>(() => {});

  // Still frame (the countdown at its start) whenever nothing is playing.
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || busy) return;
    void document.fonts?.ready.then(() => drawFrame(ctx, puzzle, countdown, INTRO_S + 0.01));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hand, reveal, countdown, busy]);

  useEffect(() => () => stopRef.current(), []);

  async function play(record: boolean) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    await document.fonts?.ready;
    setDownload(null);
    setBusy(record ? 'recording' : 'preview');

    const audio = new AudioContext();
    const dest = audio.createMediaStreamDestination();
    // Hear it while previewing; record it into the file when recording.
    scheduleSounds(audio, record ? dest : audio.destination, countdown);

    let recorder: MediaRecorder | null = null;
    const chunks: Blob[] = [];
    const { mime, ext } = pickMime();
    if (record) {
      const stream = canvas.captureStream(30);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined);
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: recorder!.mimeType || mime || 'video/webm' });
        const ranks = hand.cards.map((c) => rankLabel(c.rank)).join('-');
        setDownload({ url: URL.createObjectURL(blob), name: `24-${ranks}.${ext}` });
      };
      recorder.start(250);
    }

    const total = totalSeconds(countdown, reveal);
    const t0 = performance.now();
    let frame = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      void audio.close();
      setBusy(null);
    };
    stopRef.current = finish;
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      drawFrame(ctx, puzzle, countdown, Math.min(t, total));
      if (t >= total) finish();
      else frame = requestAnimationFrame(tick);
    };
    tick();
  }

  const handLabel = hand.cards.map((c) => rankLabel(c.rank)).join(', ');
  const pill = (on: boolean) => `btn h-11 px-4 ${on ? 'bg-ink text-paper' : 'bg-tile text-ink'}`;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col gap-5 px-5 pb-10 pt-6">
      <header className="flex flex-col gap-1 border-b border-ink pb-4">
        <p className="eyebrow">For posting</p>
        <h1 className="font-display text-4xl font-extrabold">Puzzle video</h1>
        <p className="text-sm text-muted">
          A random hand as a vertical countdown video: answer or no solution? Keep this tab in front while it records.
        </p>
      </header>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm font-semibold">Hand</span>
          {CHOICES.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-pressed={choice === c.value}
              disabled={busy !== null}
              className={pill(choice === c.value)}
              onClick={() => {
                setChoice(c.value);
                setHand(randomHand(c.value));
                setDownload(null);
              }}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm font-semibold">Ending</span>
          <button type="button" aria-pressed={reveal} disabled={busy !== null} className={pill(reveal)} onClick={() => setReveal(true)}>
            Show answer
          </button>
          <button type="button" aria-pressed={!reveal} disabled={busy !== null} className={pill(!reveal)} onClick={() => setReveal(false)}>
            Ask in comments
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-24 text-sm font-semibold">Countdown</span>
          {COUNTDOWNS.map((n) => (
            <button key={n} type="button" aria-pressed={countdown === n} disabled={busy !== null} className={pill(countdown === n)} onClick={() => setCountdown(n)}>
              {n}s
            </button>
          ))}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="mx-auto h-auto w-full max-w-[22rem] rounded-md border border-line"
        aria-label={`Video frame: make 24 from ${handLabel}`}
      />

      <p className="text-center text-sm">
        <span className="text-muted">This hand ({hand.difficulty === 'none' ? 'no solution' : hand.difficulty}): </span>
        <strong>{hand.answer ? `${hand.answer} = 24` : 'No solution'}</strong>
      </p>

      <div className="grid grid-cols-3 gap-3">
        <button
          type="button"
          className="btn-secondary h-12"
          disabled={busy !== null}
          onClick={() => {
            setHand(randomHand(choice));
            setDownload(null);
          }}
        >
          New hand
        </button>
        <button type="button" className="btn-secondary h-12" disabled={busy !== null} onClick={() => void play(false)}>
          {busy === 'preview' ? 'Playing…' : 'Preview'}
        </button>
        <button type="button" className="btn-primary h-12" disabled={busy !== null} onClick={() => void play(true)}>
          {busy === 'recording' ? `Recording… ${Math.round(totalSeconds(countdown, reveal))}s` : 'Make video'}
        </button>
      </div>
      {busy && (
        <button type="button" className="btn-secondary h-11" onClick={() => stopRef.current()}>
          Stop
        </button>
      )}

      {download && (
        <div className="panel flex flex-col gap-2" role="status">
          <p className="font-semibold">Your video is ready.</p>
          <a className="btn-primary h-12" href={download.url} download={download.name}>
            Download {download.name}
          </a>
          <p className="text-xs text-muted">
            Caption idea: “Make 24 from {handLabel}. Answer or no solution? You have {countdown} seconds ⏱️”
          </p>
        </div>
      )}

      <button type="button" className="btn-secondary h-12" onClick={onHome}>
        Back to the game
      </button>
    </div>
  );
}
