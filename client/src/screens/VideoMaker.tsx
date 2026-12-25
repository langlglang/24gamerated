import { useEffect, useRef, useState } from 'react';
import { rankLabel } from '@24game/shared';
import { H, HOOKS, INTRO_S, OUTRO_S, W, drawFrame, hookText, totalSeconds, type VideoPuzzle } from '../videoFrames.js';
import { MUSIC_STYLES, scheduleMusic, type MusicStyle } from '../videoMusic.js';

const MUSIC_KEY = '24game.videoMusic';

function readMusic(): MusicStyle {
  try {
    const v = localStorage.getItem(MUSIC_KEY);
    return MUSIC_STYLES.some((m) => m.value === v) ? (v as MusicStyle) : 'quiz';
  } catch {
    return 'quiz';
  }
}
import { randomHand, type HandChoice, type VideoHand } from '../videoHands.js';
import { canRenderOffline, renderVideo } from '../videoEncode.js';

const CHOICES: { value: HandChoice; label: string }[] = [
  { value: 'mix', label: 'Mix' },
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
  { value: 'none', label: 'No solution' },
];
const COUNTDOWNS = [5, 10, 15, 30] as const;
const BATCH = 5;
const EPISODE_KEY = '24game.videoEpisode';

function readEpisode(): number {
  try {
    const n = Number(localStorage.getItem(EPISODE_KEY));
    return Number.isInteger(n) && n > 0 ? n : 1;
  } catch {
    return 1;
  }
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

const labels = (h: VideoHand) => h.cards.map((c) => rankLabel(c.rank)).join(', ');

function captions(h: VideoHand, countdown: number, episode: number | null) {
  const tag = episode !== null ? ` #${episode}` : '';
  return {
    tiktok: `Make 24 from ${labels(h)}. Answer or no solution? You get ${countdown} seconds ⏱️${tag}\n#math #puzzle #brainteaser #mathchallenge #24game`,
    instagram: `Make 24 from ${labels(h)} ⏳ ${countdown} seconds 🧠\nPossible or impossible? Comment before the reveal 👇\nSend this to the friend who thinks they're good at math 👀\n24 Game${tag} · play free at 24game.online (link in bio)\n#24game #mathpuzzle #brainteaser #mathchallenge #mentalmath`,
  };
}

interface Made {
  url: string;
  name: string;
  hand: VideoHand;
  episode: number | null;
  countdown: number;
}

/**
 * Makes "make 24 – answer or no solution?" shorts from random hands. Not
 * linked from anywhere and kept out of search. Random hands aren't anyone's
 * daily puzzle, so showing the answer spoils nothing.
 */
export function VideoMaker({ onHome }: { onHome: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [choice, setChoice] = useState<HandChoice>('mix');
  const [hand, setHand] = useState<VideoHand>(() => randomHand('mix'));
  const [reveal, setReveal] = useState(true);
  const [countdown, setCountdown] = useState<number>(5);
  const [hookPick, setHookPick] = useState<number | 'rotate'>('rotate');
  const [episode, setEpisode] = useState<number>(readEpisode);
  const [numbered, setNumbered] = useState(true);
  const [music, setMusic] = useState<MusicStyle>(readMusic);
  const [busy, setBusy] = useState<string | null>(null);
  const [made, setMade] = useState<Made[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const stopRef = useRef<() => void>(() => {});

  const hookFor = (ep: number) => HOOKS[hookPick === 'rotate' ? (ep - 1) % HOOKS.length : hookPick]!;
  const puzzleFor = (h: VideoHand, ep: number): VideoPuzzle => ({
    cards: h.cards,
    answer: h.answer,
    difficulty: h.difficulty,
    reveal,
    hook: hookText(hookFor(ep), countdown),
    episode: numbered ? ep : null,
  });

  useEffect(() => {
    try {
      localStorage.setItem(EPISODE_KEY, String(episode));
    } catch {
      // Kept for this visit only.
    }
  }, [episode]);

  // The first frame (also the thumbnail) whenever nothing is playing.
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || busy) return;
    void document.fonts?.ready.then(() => drawFrame(ctx, puzzleFor(hand, episode), countdown, 0.6));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hand, reveal, countdown, hookPick, episode, numbered, busy]);

  useEffect(() => {
    try {
      localStorage.setItem(MUSIC_KEY, music);
    } catch {
      // Kept for this visit only.
    }
  }, [music]);

  useEffect(() => () => stopRef.current(), []);

  // For reviewing the design: window.__videoFrame(t) renders the current hand at t seconds as a PNG data URL.
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__videoFrame = (t: number) => {
      const c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      drawFrame(c.getContext('2d')!, puzzleFor(hand, episode), countdown, t);
      return c.toDataURL('image/png');
    };
  });

  /** Play one video on the canvas; with `record`, resolve with the recorded file. */
  async function run(h: VideoHand, ep: number, record: boolean): Promise<Blob | null> {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return null;
    await document.fonts?.ready;
    const p = puzzleFor(h, ep);
    const audio = new AudioContext();
    const dest = audio.createMediaStreamDestination();

    let recorder: MediaRecorder | null = null;
    let videoTrack: CanvasCaptureMediaStreamTrack | null = null;
    const chunks: Blob[] = [];
    const { mime } = pickMime();
    // The first frame is the thumbnail and the hook, so it must never be blank:
    // draw it before recording starts, and hold it for a moment so the encoder's
    // first frame is the real one rather than an empty canvas.
    drawFrame(ctx, p, countdown, 0);
    if (record) {
      const stream = canvas.captureStream(0);
      videoTrack = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack;
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined);
      recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      recorder.start(250);
      for (let i = 0; i < 6; i++) {
        videoTrack.requestFrame();
        await new Promise((r) => setTimeout(r, 33));
      }
    }
    scheduleMusic(audio, record ? dest : audio.destination, {
      start: audio.currentTime + 0.02,
      intro: INTRO_S,
      countdown,
      outro: OUTRO_S,
      ending: !reveal ? 'ask' : h.answer === null ? 'none' : 'solved',
      style: music,
    });

    const total = totalSeconds(countdown);
    return new Promise((resolve) => {
      const t0 = performance.now();
      let frame = 0;
      let stopped = false;
      const finish = (cancelled: boolean) => {
        if (stopped) return;
        stopped = true;
        cancelAnimationFrame(frame);
        void audio.close();
        if (!recorder || recorder.state === 'inactive') {
          resolve(null);
          return;
        }
        recorder.onstop = () =>
          resolve(cancelled ? null : new Blob(chunks, { type: recorder!.mimeType || mime || 'video/webm' }));
        recorder.stop();
      };
      stopRef.current = () => finish(true);
      const tick = () => {
        const t = (performance.now() - t0) / 1000;
        drawFrame(ctx, p, countdown, Math.min(t, total));
        // One frame per draw, so the file runs at the same pace as the clock.
        videoTrack?.requestFrame();
        if (t >= total) finish(false);
        else frame = requestAnimationFrame(tick);
      };
      tick();
    });
  }

  /**
   * One finished video file. Built frame by frame where the browser supports
   * it (exact timing, unaffected by the tab losing focus, faster than real
   * time); otherwise recorded live, which needs the tab kept in front.
   */
  async function produce(h: VideoHand, ep: number, label: string): Promise<{ blob: Blob; ext: string } | null> {
    if (canRenderOffline()) {
      let cancelled = false;
      stopRef.current = () => {
        cancelled = true;
      };
      const p = puzzleFor(h, ep);
      const blob = await renderVideo({
        puzzle: p,
        countdown,
        music,
        ending: !reveal ? 'ask' : h.answer === null ? 'none' : 'solved',
        intro: INTRO_S,
        outro: OUTRO_S,
        isCancelled: () => cancelled,
        onProgress: (f) => setBusy(`${label} ${Math.round(f * 100)}%`),
      });
      // Show the finished hand's first frame again.
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx) drawFrame(ctx, p, countdown, 0.6);
      return blob ? { blob, ext: 'mp4' } : null;
    }
    const blob = await run(h, ep, true);
    return blob ? { blob, ext: pickMime().ext } : null;
  }

  async function makeVideos(count: number) {
    let h = hand;
    let ep = episode;
    let finished = 0;
    for (let i = 0; i < count; i++) {
      if (i > 0) {
        h = randomHand(choice);
        setHand(h);
      }
      const label = count > 1 ? `Making ${i + 1} of ${count}…` : 'Making video…';
      setBusy(label);
      let made: { blob: Blob; ext: string } | null;
      try {
        made = await produce(h, ep, label);
      } catch (err) {
        console.error('[video] render failed:', err);
        setBusy(null);
        alert(`Couldn’t make the video: ${err instanceof Error ? err.message : String(err)}`);
        return;
      }
      if (!made) break;
      const { blob, ext } = made;
      const name = `24-${numbered ? `${ep}-` : ''}${h.cards.map((c) => rankLabel(c.rank)).join('-')}.${ext}`;
      const item: Made = { url: URL.createObjectURL(blob), name, hand: h, episode: numbered ? ep : null, countdown };
      setMade((m) => [item, ...m]);
      finished += 1;
      if (count > 1) {
        // Batches save themselves, so they can be left running.
        const a = document.createElement('a');
        a.href = item.url;
        a.download = name;
        a.click();
      }
      if (numbered) {
        ep += 1;
        setEpisode(ep);
      }
    }
    setBusy(null);
    if (finished) setHand(randomHand(choice));
  }

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // The caption can still be typed by hand.
    }
  }

  const pill = (on: boolean) => `btn h-11 px-4 ${on ? 'bg-ink text-paper' : 'bg-tile text-ink'}`;
  const locked = busy !== null;

  return (
    <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col gap-5 px-5 pb-10 pt-6">
      <header className="flex flex-col gap-1 border-b border-ink pb-4">
        <p className="eyebrow">For posting</p>
        <h1 className="font-display text-4xl font-extrabold">Puzzle video</h1>
        <p className="text-sm text-muted">
          Vertical “make 24: answer or no solution?” shorts. {canRenderOffline() ? 'Videos are built frame by frame, so you can switch tabs while they’re made.' : 'Keep this tab in front while it records.'}
        </p>
      </header>

      <div className="flex flex-col gap-3">
        <Row label="Hand">
          {CHOICES.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-pressed={choice === c.value}
              disabled={locked}
              className={pill(choice === c.value)}
              onClick={() => {
                setChoice(c.value);
                setHand(randomHand(c.value));
              }}
            >
              {c.label}
            </button>
          ))}
        </Row>
        <Row label="Ending">
          <button type="button" aria-pressed={reveal} disabled={locked} className={pill(reveal)} onClick={() => setReveal(true)}>
            Show answer
          </button>
          <button type="button" aria-pressed={!reveal} disabled={locked} className={pill(!reveal)} onClick={() => setReveal(false)}>
            Ask in comments
          </button>
        </Row>
        <Row label="Countdown">
          {COUNTDOWNS.map((n) => (
            <button key={n} type="button" aria-pressed={countdown === n} disabled={locked} className={pill(countdown === n)} onClick={() => setCountdown(n)}>
              {n}s
            </button>
          ))}
        </Row>
        <Row label="Music">
          {MUSIC_STYLES.map((m) => (
            <button key={m.value} type="button" aria-pressed={music === m.value} disabled={locked} className={pill(music === m.value)} onClick={() => setMusic(m.value)}>
              {m.label}
            </button>
          ))}
        </Row>
        <div className="flex flex-col gap-1">
          <label htmlFor="hook" className="text-sm font-semibold">
            Hook (top line)
          </label>
          <select
            id="hook"
            className="field"
            disabled={locked}
            value={hookPick}
            onChange={(e) => setHookPick(e.target.value === 'rotate' ? 'rotate' : Number(e.target.value))}
          >
            <option value="rotate">Rotate through all of them</option>
            {HOOKS.map((h, i) => (
              <option key={h} value={i}>
                {hookText(h, countdown).replace(' | ', ' ')}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex min-h-[44px] items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={numbered} disabled={locked} onChange={(e) => setNumbered(e.target.checked)} />
            Number the series
          </label>
          {numbered && (
            <label className="flex items-center gap-2 text-sm">
              Next video is #
              <input
                type="number"
                min={1}
                className="field w-24 py-2"
                disabled={locked}
                value={episode}
                onChange={(e) => setEpisode(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
              />
            </label>
          )}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={W}
        height={H}
        className="mx-auto h-auto w-full max-w-[22rem] rounded-md border border-line"
        aria-label={`Video frame: make 24 from ${labels(hand)}`}
      />

      <p className="text-center text-sm">
        <span className="text-muted">This hand ({hand.difficulty === 'none' ? 'no solution' : hand.difficulty}): </span>
        <strong>{hand.answer ? `${hand.answer} = 24` : 'No solution'}</strong>
      </p>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <button type="button" className="btn-secondary h-12" disabled={locked} onClick={() => setHand(randomHand(choice))}>
          New hand
        </button>
        <button
          type="button"
          className="btn-secondary h-12"
          disabled={locked}
          onClick={async () => {
            setBusy('Playing…');
            await run(hand, episode, false);
            setBusy(null);
          }}
        >
          Preview
        </button>
        <button type="button" className="btn-primary h-12" disabled={locked} onClick={() => void makeVideos(1)}>
          Make video
        </button>
        <button type="button" className="btn-primary h-12" disabled={locked} onClick={() => void makeVideos(BATCH)}>
          Make {BATCH}
        </button>
      </div>
      {busy && (
        <div className="flex items-center justify-between gap-3" role="status">
          <span className="text-sm font-semibold">
            {busy}{canRenderOffline() ? '' : ` (${Math.round(totalSeconds(countdown))}s each)`}
          </span>
          <button type="button" className="btn-secondary h-11 px-4" onClick={() => stopRef.current()}>
            Stop
          </button>
        </div>
      )}

      {made.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-xl font-extrabold">Made this visit</h2>
          {made.map((m) => {
            const c = captions(m.hand, m.countdown, m.episode);
            return (
              <div key={m.url} className="panel flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm">
                    <strong>
                      {m.episode !== null ? `#${m.episode} · ` : ''}
                      {labels(m.hand)}
                    </strong>
                    <span className="text-muted"> · {m.hand.answer ? `${m.hand.answer} = 24` : 'no solution'}</span>
                  </span>
                  <a className="btn-primary h-11 px-4" href={m.url} download={m.name}>
                    Download
                  </a>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn-secondary h-11 px-4" onClick={() => void copy(c.tiktok, `${m.url}t`)}>
                    {copied === `${m.url}t` ? 'Copied' : 'Copy TikTok / Shorts caption'}
                  </button>
                  <button type="button" className="btn-secondary h-11 px-4" onClick={() => void copy(c.instagram, `${m.url}i`)}>
                    {copied === `${m.url}i` ? 'Copied' : 'Copy Instagram caption'}
                  </button>
                </div>
              </div>
            );
          })}
          <p className="text-xs text-muted">
            Post the same file everywhere. Pin a comment like “How fast did you get it? ⏱️”, and reply to anyone who
            finds another way.
          </p>
        </section>
      )}

      <button type="button" className="btn-secondary h-12" onClick={onHome}>
        Back to the game
      </button>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-24 text-sm font-semibold">{label}</span>
      {children}
    </div>
  );
}
