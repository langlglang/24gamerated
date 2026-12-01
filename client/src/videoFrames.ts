import { SUIT_IS_RED, SUIT_SYMBOL, rankLabel, type Card } from '@24game/shared';
import type { Difficulty } from './videoHands.js';

/**
 * Frames for a "make 24 – answer or no solution?" short (1080×1920).
 *
 * Built around what makes puzzle shorts work:
 * - The cards and a dare are on screen from the very first frame (that frame
 *   is also the thumbnail), so there is nothing to swipe past.
 * - Short: under a second of intro, a 10-second default countdown, and the
 *   reveal in the last few seconds, so the video is watched to the end and
 *   loops cleanly back to the same cards.
 * - Everything that matters sits in the area TikTok, Reels and Shorts leave
 *   uncovered: clear of the top bar, the caption and buttons along the
 *   bottom, and the like/comment/share column on the right.
 * - The wording never hints whether the hand can be done.
 */
export const W = 1080;
export const H = 1920;
export const INTRO_S = 0.8;
export const OUTRO_S = 3;

/** Centre of the safe area (the right ~140px is under the platforms' buttons). */
const CX = 470;
const SAFE_RIGHT = 900;

const INK = '#121212';
const PAPER = '#f7f5f0';
const CARD = '#ffffff';
const TILE = '#e9e5dc';
const MUTED = '#5c5a55';
const MARK = '#f2c94c';
const RED = '#b3261e';

export const HOOKS = [
  'Most people say impossible.',
  'Is this even possible?',
  'Can you beat the clock?',
  'Answer or no solution?',
  'Your brain vs. the timer.',
  'Make 24. Or prove you can’t.',
] as const;

export interface VideoPuzzle {
  cards: readonly Card[];
  /** null: the hand has no solution. */
  answer: string | null;
  difficulty: Difficulty;
  /** Show the answer at the end; otherwise ask for it in the comments. */
  reveal: boolean;
  hook: string;
  /** Series number shown in the corner, e.g. 37 → "#37". Null hides it. */
  episode: number | null;
}

export function totalSeconds(countdown: number): number {
  return INTRO_S + countdown + OUTRO_S;
}

const display = (size: number) => `800 ${size}px Fraunces, Georgia, serif`;
const sans = (size: number, weight = 600) => `${weight} ${size}px Inter, system-ui, sans-serif`;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Set the largest font (up to `size`) at which `text` fits in `maxWidth`. */
function fit(ctx: CanvasRenderingContext2D, text: string, font: (s: number) => string, size: number, maxWidth: number) {
  let s = size;
  ctx.font = font(s);
  while (s > 28 && ctx.measureText(text).width > maxWidth) {
    s -= 3;
    ctx.font = font(s);
  }
}

function drawCards(ctx: CanvasRenderingContext2D, cards: readonly Card[], t: number, dim: boolean) {
  const gap = 34;
  const cw = 340;
  const ch = 370;
  const x0 = CX - cw - gap / 2;
  const y0 = 460;
  cards.forEach((card, i) => {
    // Already on screen at t = 0 (the thumbnail), with a quick settle.
    const k = ease((t - i * 0.08) / 0.35);
    const scale = 0.94 + 0.06 * k;
    const x = x0 + (i % 2) * (cw + gap);
    const y = y0 + Math.floor(i / 2) * (ch + gap);
    ctx.save();
    ctx.translate(x + cw / 2, y + ch / 2);
    ctx.scale(scale, scale);
    ctx.globalAlpha = dim ? 0.45 : 1;
    roundRect(ctx, -cw / 2, -ch / 2, cw, ch, 26);
    ctx.fillStyle = CARD;
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = INK;
    ctx.stroke();
    const label = rankLabel(card.rank);
    ctx.fillStyle = INK;
    ctx.font = display(label.length > 1 ? 160 : 210);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, -28, 12);
    ctx.font = sans(76, 400);
    ctx.fillStyle = SUIT_IS_RED[card.suit] ? RED : INK;
    ctx.fillText(SUIT_SYMBOL[card.suit], label.length > 1 ? 108 : 88, 12);
    // Ace and picture cards carry their value, so nobody has to know A = 1, J = 11…
    if (label !== String(card.rank)) {
      ctx.fillStyle = MUTED;
      ctx.font = sans(48, 700);
      ctx.fillText(`= ${card.rank}`, 0, ch / 2 - 52);
    }
    ctx.restore();
  });
}

/** Draw the frame at `t` seconds into a video with a `countdown`-second timer. */
export function drawFrame(ctx: CanvasRenderingContext2D, p: VideoPuzzle, countdown: number, t: number): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Series tag and the rule, small, under the platforms' top bar.
  ctx.fillStyle = MUTED;
  ctx.font = sans(40, 700);
  ctx.fillText(p.episode !== null ? `MAKE 24  ·  #${p.episode}` : 'MAKE 24', CX, 215);

  // The dare: the first thing anyone reads.
  ctx.fillStyle = INK;
  fit(ctx, p.hook, display, 92, SAFE_RIGHT - 60);
  ctx.fillText(p.hook, CX, 330);
  ctx.fillStyle = MUTED;
  ctx.font = sans(38, 500);
  ctx.fillText('Use all 4 cards once  ·  + − × ÷', CX, 410);

  const end = INTRO_S + countdown;
  const revealing = t >= end;
  drawCards(ctx, p.cards, t, revealing);

  // Lower band, y ≈ 1270–1440: still clear of captions and buttons.
  if (!revealing) {
    const left = Math.max(0, end - Math.max(t, INTRO_S));
    const secs = Math.ceil(left);
    const urgent = secs <= 3;
    const cy = 1335;
    const r = 82;
    ctx.lineWidth = 20;
    ctx.strokeStyle = TILE;
    ctx.beginPath();
    ctx.arc(CX, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = urgent ? RED : INK;
    ctx.beginPath();
    ctx.arc(CX, cy, r, -Math.PI / 2, -Math.PI / 2 + (left / countdown) * Math.PI * 2);
    ctx.stroke();
    const pulse = t >= INTRO_S ? 1 + 0.1 * Math.max(0, 1 - (secs - left) * 4) : 1;
    ctx.save();
    ctx.translate(CX, cy);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = urgent ? RED : INK;
    ctx.font = display(96);
    ctx.textBaseline = 'middle';
    ctx.fillText(String(secs), 0, 6);
    ctx.restore();
    return;
  }

  // The payoff, popped over the dimmed cards.
  const k = ease((t - end) / 0.3);
  ctx.save();
  ctx.globalAlpha = k;
  ctx.translate(CX, 1000);
  ctx.scale(0.9 + 0.1 * k, 0.9 + 0.1 * k);
  roundRect(ctx, -400, -190, 800, 380, 40);
  ctx.fillStyle = MARK;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = INK;
  if (p.reveal && p.answer === null) {
    ctx.font = sans(44, 700);
    ctx.fillText('Time’s up!', 0, -95);
    ctx.font = display(120);
    ctx.fillText('No solution', 0, 40);
    ctx.font = sans(42, 600);
    ctx.fillText('Did you call it?', 0, 125);
  } else if (p.reveal) {
    ctx.font = sans(44, 700);
    ctx.fillText('Time’s up! It’s possible:', 0, -95);
    fit(ctx, `${p.answer} = 24`, display, 100, 720);
    ctx.fillText(`${p.answer} = 24`, 0, 35);
    ctx.font = sans(42, 600);
    ctx.fillText('Did you get it?', 0, 125);
  } else {
    ctx.font = display(100);
    ctx.fillText('Time’s up!', 0, -30);
    ctx.font = sans(46, 700);
    ctx.fillText('Answer or no solution? Comment ↓', 0, 70);
  }
  ctx.restore();

  ctx.globalAlpha = k;
  ctx.fillStyle = INK;
  ctx.font = sans(46, 700);
  ctx.fillText('Race a friend: 24game.online', CX, 1370);
  ctx.globalAlpha = 1;
}
