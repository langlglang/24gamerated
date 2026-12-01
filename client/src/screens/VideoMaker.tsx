import { useEffect, useRef, useState } from 'react';
import type { DailyPuzzleView } from '@24game/shared';
import { H, INTRO_S, W, drawFrame, totalSeconds, type VideoPuzzle } from '../videoFrames.js';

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
 * Makes the daily-challenge video: today's cards, a countdown with ticks, and
 * "drop your answer in the comments". Not linked from anywhere and kept out of
 * search. The puzzle is fetched without signing in, so making a video never
 * starts the owner's own daily clock.
 */
export function VideoMaker({ onHome }: { onHome: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [puzzle, setPuzzle] = useState<VideoPuzzle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number>(30);
  const [busy, setBusy] = useState<'preview' | 'recording' | null>(null);
  const [download, setDownload] = useState<{ url: string; name: string } | null>(null);
  const stopRef = useRef<() => void>(() => {});

  useEffect(() => {
    fetch('/api/daily/puzzle', { credentials: 'omit' })
      .then((r) => (r.ok ? (r.json() as Promise<DailyPuzzleView>) : Promise.reject(new Error())))
      .then((p) => setPuzzle({ number: p.number, target: p.target, cards: p.cards }))
      .catch(() => setError('Couldn’t load today’s puzzle. Refresh to try again.'));
  }, []);

  // Still frame (the countdown at its start) whenever nothing is playing.
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !puzzle || busy) return;
    void document.fonts?.ready.then(() => drawFrame(ctx, puzzle, countdown, INTRO_S + 0.01));
  }, [puzzle, countdown, busy]);

  useEffect(() => () => stopRef.current(), []);

  async function play(record: boolean) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !puzzle) return;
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
        setDownload({ url: URL.createObjectURL(blob), name: `24-daily-${puzzle.number}.${ext}` });
      };
      recorder.start(250);
    }

    const total = totalSeconds(countdown);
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

  return (
    <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col gap-5 px-5 pb-10 pt-6">
      <header className="flex flex-col gap-1 border-b border-ink pb-4">
        <p className="eyebrow">For posting</p>
        <h1 className="font-display text-4xl font-extrabold">Daily video</h1>
        <p className="text-sm text-muted">
          Today’s puzzle as a vertical countdown video. The answer is never shown. Keep this tab in front while it
          records.
        </p>
      </header>

      {error && (
        <p role="alert" className="text-bad">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Countdown</span>
        {COUNTDOWNS.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={countdown === n}
            disabled={busy !== null}
            className={`btn h-11 px-4 ${countdown === n ? 'bg-ink text-paper' : 'bg-tile text-ink'}`}
            onClick={() => setCountdown(n)}
          >
            {n}s
          </button>
        ))}
      </div>

      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="mx-auto h-auto w-full max-w-[22rem] rounded-md border border-line"
        aria-label={puzzle ? `Video frame: Daily #${puzzle.number}, make ${puzzle.target}` : 'Loading'}
      />

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          className="btn-secondary h-12"
          disabled={!puzzle || busy !== null}
          onClick={() => void play(false)}
        >
          {busy === 'preview' ? 'Playing…' : 'Preview'}
        </button>
        <button
          type="button"
          className="btn-primary h-12"
          disabled={!puzzle || busy !== null}
          onClick={() => void play(true)}
        >
          {busy === 'recording' ? `Recording… (${Math.round(totalSeconds(countdown))}s)` : 'Make video'}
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
            Caption idea: “Daily #{puzzle?.number}: make {puzzle?.target} in {countdown} seconds. Answer in the comments 👇”
          </p>
        </div>
      )}

      <button type="button" className="btn-secondary h-12" onClick={onHome}>
        Back to the game
      </button>
    </div>
  );
}
