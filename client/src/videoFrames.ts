import { SUIT_IS_RED, SUIT_SYMBOL, rankLabel, type Card } from '@24game/shared';

/**
 * Frames for the daily-challenge video (1080×1920, vertical): an intro, a
 * countdown while viewers try, and an end card asking for answers in the
 * comments. The answer is never shown, so the video can't spoil the daily.
 */
export const W = 1080;
export const H = 1920;
export const INTRO_S = 2.5;
export const OUTRO_S = 3.5;

const INK = '#121212';
const PAPER = '#f7f5f0';
const CARD = '#ffffff';
const TILE = '#e9e5dc';
const MUTED = '#5c5a55';
const MARK = '#f2c94c';
const RED = '#b3261e';

export interface VideoPuzzle {
  number: number;
  target: number;
  cards: readonly Card[];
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

function drawCards(ctx: CanvasRenderingContext2D, cards: readonly Card[], appear: number) {
  const cols = cards.length > 4 ? 3 : 2;
  const rows = Math.ceil(cards.length / cols);
  const gap = 36;
  const cw = cols === 3 ? 280 : 340;
  const ch = cols === 3 ? 360 : 380;
  const totalW = cols * cw + (cols - 1) * gap;
  const x0 = (W - totalW) / 2;
  const y0 = 600;
  cards.forEach((card, i) => {
    const t = ease(appear * cards.length - i * 0.6);
    if (t <= 0) return;
    const col = i % cols;
    const row = Math.floor(i / cols);
    // Centre a short last row.
    const inRow = row === rows - 1 ? cards.length - row * cols : cols;
    const rowOffset = ((cols - inRow) * (cw + gap)) / 2;
    const x = x0 + rowOffset + col * (cw + gap);
    const y = y0 + row * (ch + gap) + (1 - t) * 80;
    ctx.globalAlpha = t;
    roundRect(ctx, x, y, cw, ch, 24);
    ctx.fillStyle = CARD;
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = INK;
    ctx.stroke();
    const label = rankLabel(card.rank);
    ctx.fillStyle = INK;
    ctx.font = display(label.length > 1 ? 150 : 190);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + cw / 2 - 26, y + ch / 2 + 10);
    ctx.font = sans(70, 400);
    ctx.fillStyle = SUIT_IS_RED[card.suit] ? RED : INK;
    ctx.fillText(SUIT_SYMBOL[card.suit], x + cw / 2 + (label.length > 1 ? 100 : 80), y + ch / 2 + 10);
    ctx.globalAlpha = 1;
  });
}

/** Draw the frame at time `t` seconds into a video with a `countdown`-second timer. */
export function drawFrame(ctx: CanvasRenderingContext2D, p: VideoPuzzle, countdown: number, t: number): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Header, always on screen.
  ctx.fillStyle = MUTED;
  ctx.font = sans(46, 700);
  ctx.fillText(`24 DAILY #${p.number}`, W / 2, 220);
  ctx.fillStyle = INK;
  ctx.font = display(150);
  ctx.fillText(`Make ${p.target}`, W / 2, 400);
  ctx.font = sans(46, 500);
  ctx.fillStyle = MUTED;
  ctx.fillText('Use every card once · + − × ÷', W / 2, 490);

  const appear = Math.min(1, t / (INTRO_S * 0.8));
  drawCards(ctx, p.cards, appear);

  const end = INTRO_S + countdown;
  if (t < INTRO_S) {
    ctx.fillStyle = INK;
    ctx.font = display(90);
    ctx.globalAlpha = ease(t / 0.6);
    ctx.fillText(`Can you do it in ${countdown}s?`, W / 2, 1640);
    ctx.globalAlpha = 1;
  } else if (t < end) {
    const left = Math.max(0, end - t);
    const secs = Math.ceil(left);
    // Ring that drains as time runs out.
    const cx = W / 2;
    const cy = 1640;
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
  } else {
    const k = ease((t - end) / 0.5);
    ctx.globalAlpha = k;
    roundRect(ctx, 90, 1470, W - 180, 340, 40);
    ctx.fillStyle = MARK;
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = display(96);
    ctx.fillText('Time’s up!', W / 2, 1585);
    ctx.font = sans(54, 700);
    ctx.fillText('Drop your answer in the comments', W / 2, 1680);
    ctx.font = sans(46, 600);
    ctx.fillText('Play it: 24game.online/daily', W / 2, 1765);
    ctx.globalAlpha = 1;
  }
}

export function totalSeconds(countdown: number): number {
  return INTRO_S + countdown + OUTRO_S;
}
