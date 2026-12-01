import { SUIT_IS_RED, SUIT_SYMBOL, rankLabel, type Card } from '@24game/shared';
import type { Difficulty } from './videoHands.js';

// The same words for every hand, so nothing on screen hints whether it can be done.

/**
 * Frames for a "can you make 24?" video (1080×1920, vertical): the four cards
 * deal in, a countdown runs while viewers try, then either the answer is
 * revealed or viewers are asked to put theirs in the comments.
 */
export const W = 1080;
export const H = 1920;
export const INTRO_S = 2.5;

const INK = '#121212';
const PAPER = '#f7f5f0';
const CARD = '#ffffff';
const TILE = '#e9e5dc';
const MUTED = '#5c5a55';
const MARK = '#f2c94c';
const RED = '#b3261e';

export interface VideoPuzzle {
  cards: readonly Card[];
  /** null: the hand has no solution. */
  answer: string | null;
  difficulty: Difficulty;
  /** Show the answer at the end; otherwise ask for it in the comments. */
  reveal: boolean;
}


export function outroSeconds(reveal: boolean): number {
  return reveal ? 5 : 3.5;
}

export function totalSeconds(countdown: number, reveal: boolean): number {
  return INTRO_S + countdown + outroSeconds(reveal);
}

const display = (size: number) => `800 ${size}px Fraunces, Georgia, serif`;
const sans = (size: number, weight = 600) => `${weight} ${size}px Inter, system-ui, sans-serif`;
const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Shrink a font until `text` fits `maxWidth`. */
function fit(ctx: CanvasRenderingContext2D, text: string, font: (size: number) => string, size: number, maxWidth: number) {
  let s = size;
  ctx.font = font(s);
  while (s > 30 && ctx.measureText(text).width > maxWidth) {
    s -= 4;
    ctx.font = font(s);
  }
}

function drawCards(ctx: CanvasRenderingContext2D, cards: readonly Card[], appear: number) {
  const gap = 40;
  const cw = 380;
  const ch = 420;
  const x0 = (W - (2 * cw + gap)) / 2;
  const y0 = 600;
  cards.forEach((card, i) => {
    const t = ease(appear * cards.length - i * 0.6);
    if (t <= 0) return;
    const x = x0 + (i % 2) * (cw + gap);
    const y = y0 + Math.floor(i / 2) * (ch + gap) + (1 - t) * 80;
    ctx.globalAlpha = t;
    roundRect(ctx, x, y, cw, ch, 26);
    ctx.fillStyle = CARD;
    ctx.fill();
    ctx.lineWidth = 9;
    ctx.strokeStyle = INK;
    ctx.stroke();
    const label = rankLabel(card.rank);
    ctx.fillStyle = INK;
    ctx.font = display(label.length > 1 ? 170 : 220);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + cw / 2 - 30, y + ch / 2 + 12);
    ctx.font = sans(80, 400);
    ctx.fillStyle = SUIT_IS_RED[card.suit] ? RED : INK;
    ctx.fillText(SUIT_SYMBOL[card.suit], x + cw / 2 + (label.length > 1 ? 115 : 95), y + ch / 2 + 12);
    ctx.globalAlpha = 1;
  });
}

/** Draw the frame at `t` seconds into a video with a `countdown`-second timer. */
export function drawFrame(ctx: CanvasRenderingContext2D, p: VideoPuzzle, countdown: number, t: number): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = MUTED;
  ctx.font = sans(46, 700);
  ctx.fillText('CAN YOU MAKE 24?', W / 2, 220);
  ctx.fillStyle = INK;
  ctx.font = display(170);
  ctx.fillText('Make 24', W / 2, 410);
  ctx.font = sans(46, 500);
  ctx.fillStyle = MUTED;
  ctx.fillText('Use every card once · + − × ÷', W / 2, 500);

  drawCards(ctx, p.cards, Math.min(1, t / (INTRO_S * 0.8)));

  const end = INTRO_S + countdown;
  if (t < INTRO_S) {
    ctx.fillStyle = INK;
    ctx.font = display(90);
    ctx.globalAlpha = ease(t / 0.6);
    ctx.fillText('Answer or no solution?', W / 2, 1640);
    ctx.font = sans(50, 600);
    ctx.fillText(`You have ${countdown} seconds`, W / 2, 1730);
    ctx.globalAlpha = 1;
    return;
  }
  if (t < end) {
    const left = Math.max(0, end - t);
    const secs = Math.ceil(left);
    const cx = W / 2;
    const cy = 1660;
    const r = 120;
    ctx.lineWidth = 26;
    ctx.strokeStyle = TILE;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = secs <= 5 ? RED : INK;
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + (left / countdown) * Math.PI * 2);
    ctx.stroke();
    const pulse = 1 + 0.08 * Math.max(0, 1 - (secs - left) * 4);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = secs <= 5 ? RED : INK;
    ctx.font = display(130);
    ctx.textBaseline = 'middle';
    ctx.fillText(String(secs), 0, 8);
    ctx.restore();
    return;
  }

  const k = ease((t - end) / 0.5);
  ctx.globalAlpha = k;
  roundRect(ctx, 80, 1500, W - 160, 340, 40);
  ctx.fillStyle = MARK;
  ctx.fill();
  ctx.fillStyle = INK;
  if (p.reveal && p.answer === null) {
    ctx.font = sans(46, 700);
    ctx.fillText('Time’s up!', W / 2, 1585);
    ctx.font = display(110);
    ctx.fillText('No solution!', W / 2, 1705);
    ctx.font = sans(44, 600);
    ctx.fillText('Did you call it? 24game.online', W / 2, 1790);
  } else if (p.reveal) {
    ctx.font = sans(46, 700);
    ctx.fillText('Time’s up! The answer:', W / 2, 1585);
    fit(ctx, `${p.answer} = 24`, display, 96, W - 240);
    ctx.fillText(`${p.answer} = 24`, W / 2, 1700);
    ctx.font = sans(44, 600);
    ctx.fillText('Race a friend: 24game.online', W / 2, 1790);
  } else {
    ctx.font = display(96);
    ctx.fillText('Time’s up!', W / 2, 1610);
    ctx.font = sans(54, 700);
    ctx.fillText('Answer or no solution? Comment!', W / 2, 1705);
    ctx.font = sans(44, 600);
    ctx.fillText('Race a friend: 24game.online', W / 2, 1790);
  }
  ctx.globalAlpha = 1;
}
