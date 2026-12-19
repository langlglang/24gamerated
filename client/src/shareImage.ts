import type { SolveTimeBucket } from '@24game/shared';

/**
 * A square result card for the daily puzzle (1080×1080, Instagram-ready), drawn
 * on a canvas in the game's Paper style. Shared as an image on phones that can
 * share files; everywhere else the text result is used instead.
 */
const INK = '#121212';
const PAPER = '#f7f5f0';
const TILE = '#e9e5dc';
const MUTED = '#5c5a55';
const MARK = '#f2c94c';

export async function dailyResultImage(opts: {
  number: number;
  target: number;
  timeLabel: string;
  pct: number | null;
  buckets: readonly SolveTimeBucket[];
  /** Where the player's time falls, in buckets (0..buckets.length). */
  position: number;
}): Promise<Blob | null> {
  try {
    await document.fonts?.ready;
  } catch {
    // Draw with the fallback fonts.
  }
  const S = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const display = (size: number) => `800 ${size}px Fraunces, Georgia, serif`;
  const sans = (size: number, weight = 600) => `${weight} ${size}px Inter, system-ui, sans-serif`;

  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, S, S);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = MUTED;
  ctx.font = sans(34);
  ctx.fillText(`24 DAILY #${opts.number}  ·  MAKE ${opts.target}`, S / 2, 150);

  // Headline: how this time ranks against everyone else today.
  ctx.fillStyle = INK;
  if (opts.pct === null) {
    ctx.font = display(250);
    ctx.fillText(opts.timeLabel, S / 2, 400);
    ctx.font = sans(48, 500);
    ctx.fillText('Solved it.', S / 2, 490);
  } else {
    ctx.font = sans(48, 600);
    ctx.fillText('Faster than', S / 2, 240);
    ctx.font = display(200);
    ctx.fillText(`${opts.pct}%`, S / 2, 420);
    ctx.font = sans(48, 500);
    ctx.fillText(`of players  ·  ${opts.timeLabel}`, S / 2, 500);
  }

  // The day's solve-time curve with this player's time marked.
  const n = opts.buckets.length;
  if (n > 0) {
    const left = 120;
    const right = S - 120;
    const top = 580;
    const bottom = 850;
    const max = Math.max(1, ...opts.buckets.map((b) => b.count));
    const x = (pos: number) => left + (pos / n) * (right - left);
    const y = (count: number) => bottom - (count / max) * (bottom - top);
    ctx.beginPath();
    ctx.moveTo(x(0), bottom);
    opts.buckets.forEach((b, i) => ctx.lineTo(x(i + 0.5), y(b.count)));
    ctx.lineTo(x(n), bottom);
    ctx.closePath();
    ctx.fillStyle = TILE;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = INK;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    ctx.lineTo(right, bottom);
    ctx.stroke();
    const mx = x(Math.min(n, Math.max(0, opts.position)));
    ctx.strokeStyle = MARK;
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(mx, top - 10);
    ctx.lineTo(mx, bottom);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = sans(30, 700);
    ctx.fillText('you', Math.min(right - 30, Math.max(left + 30, mx)), top - 24);
  } else {
    // No curve yet (first solver of the day): a challenge instead.
    ctx.fillStyle = INK;
    ctx.font = display(96);
    ctx.fillText('Can you beat it?', S / 2, 740);
  }

  ctx.fillStyle = INK;
  ctx.font = sans(40, 700);
  ctx.fillText('24game.online', S / 2, 990);

  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/png'));
}
