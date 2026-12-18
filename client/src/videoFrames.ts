import { SUIT_IS_RED, SUIT_SYMBOL, rankLabel, type Card } from '@24game/shared';
import type { Difficulty } from './videoHands.js';

/**
 * Frames for a "make 24 – answer or no solution?" short (1080×1920).
 *
 * - Everything is centred on the frame. Content stays inside x 150–930 and
 *   y 140–1450, clear of the platforms' top bar, bottom caption and the
 *   like/comment/share column on the right.
 * - The cards and a dare are on screen from the very first frame (also the
 *   thumbnail); a short countdown; the reveal in the last few seconds, then
 *   the video loops back to the same cards.
 * - The wording never hints whether the hand can be done.
 */
export const W = 1080;
export const H = 1920;
export const INTRO_S = 0.8;
export const OUTRO_S = 3;

const CX = W / 2;
const CONTENT_W = 780;

const INK = '#121212';
const PAPER = '#f7f5f0';
const CARD = '#ffffff';
const TILE = '#e4dfd3';
const MUTED = '#5c5a55';
const MARK = '#f2c94c';
const RED = '#b3261e';

/**
 * Hooks, with " | " marking where the two lines break and {s} standing for
 * the countdown's seconds. Strongest dares first: a direct challenge with a
 * stake ("in 5 seconds", "most people") stops the scroll better than a
 * question.
 */
export const HOOKS = [
  'Bet you can’t | do this in {s}s.',
  'Only 1 in 10 | get this.',
  'Most people | say impossible.',
  'Solve this in | {s} seconds.',
  'Most people | get this wrong.',
  'Is this even | possible?',
] as const;

/** A hook with its countdown filled in. */
export const hookText = (hook: string, countdown: number) => hook.replace('{s}', String(countdown));

export interface VideoPuzzle {
  cards: readonly Card[];
  /** null: the hand has no solution. */
  answer: string | null;
  difficulty: Difficulty;
  /** Show the answer at the end; otherwise ask for it in the comments. */
  reveal: boolean;
  hook: string;
  /** Series number, e.g. 37 → "#37". Null hides it. */
  episode: number | null;
}

export function totalSeconds(countdown: number): number {
  return INTRO_S + countdown + OUTRO_S;
}

const display = (size: number) => `800 ${size}px Fraunces, Georgia, serif`;
const sans = (size: number, weight = 600) => `${weight} ${size}px Inter, system-ui, sans-serif`;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3);
const easeBack = (x: number) => {
  const t = clamp01(x);
  const c = 1.7;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * Always two lines, broken at the word boundary that balances them best, so
 * every video's headline has the same height and the layout never shifts.
 */
function twoLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  // A hand-set break wins.
  if (text.includes(' | ')) return text.split(' | ').slice(0, 2);
  const words = text.split(' ');
  if (words.length < 2) return [text];
  let best: string[] = [words.slice(0, -1).join(' '), words[words.length - 1]!];
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const wa = ctx.measureText(a).width;
    const wb = ctx.measureText(b).width;
    // Prefer lines that fit; among those, the most balanced.
    const score = Math.abs(wa - wb) + (Math.max(wa, wb) > maxWidth ? 1e6 : 0);
    if (score < bestScore) {
      best = [a, b];
      bestScore = score;
    }
  }
  return best;
}

/** Largest font size (up to `size`) at which `text` fits `maxWidth`. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, font: (s: number) => string, size: number, maxWidth: number) {
  let s = size;
  ctx.font = font(s);
  while (s > 28 && ctx.measureText(text).width > maxWidth) {
    s -= 2;
    ctx.font = font(s);
  }
  return s;
}


const CARD_W = 360;
const CARD_H = 326;
const GAP = 28;
const CARDS_TOP = 602;
const BAR_Y = 1390;
const GRID_W = 2 * CARD_W + GAP;
const SUBTLE = '#3a3a3a';

/** Mini cards the hand shrinks into on the reveal, so it stays readable next to the answer. */
const MINI = 0.4;
const MINI_GAP = 22;
const MINI_Y = 620;

const FACE: Record<number, string> = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

/**
 * Draw `text` with its ink (not its advance box) centred on (cx, cy), so
 * numerals sit in the optical middle whatever their shape.
 */
function fillCentred(ctx: CanvasRenderingContext2D, text: string, cx: number, cy: number) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText(text);
  const x = cx + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2;
  const y = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  ctx.fillText(text, x, y);
  ctx.textAlign = 'center';
}

/**
 * Serif glyphs drawn at a small font size and scaled up. The browser picks the
 * display font's optical size from the font size, and at large sizes Fraunces
 * switches to hairline strokes and an open-topped 4 that vanish on a phone.
 * Drawing at 40px keeps the sturdy small-size letterforms at any scale.
 */
const SERIF_BASE = 40;
function fillSerif(ctx: CanvasRenderingContext2D, text: string, size: number, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / SERIF_BASE, size / SERIF_BASE);
  ctx.font = display(SERIF_BASE);
  fillCentred(ctx, text, 0, 0);
  ctx.restore();
}
function serifWidth(ctx: CanvasRenderingContext2D, text: string, size: number): number {
  ctx.font = display(SERIF_BASE);
  return (ctx.measureText(text).width * size) / SERIF_BASE;
}

/** A card centred at (cx, cy), drawn at `scale`; `mini` drops detail too small to read. */
function drawCard(ctx: CanvasRenderingContext2D, card: Card, cx: number, cy: number, scale: number, mini: number, tilt = 0) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  ctx.scale(scale, scale);
  ctx.globalAlpha = 0.12;
  roundRect(ctx, -CARD_W / 2 + 6, -CARD_H / 2 + 14, CARD_W, CARD_H, 30);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.globalAlpha = 1;
  roundRect(ctx, -CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 30);
  ctx.fillStyle = CARD;
  ctx.fill();
  ctx.lineWidth = 8 + 6 * mini;
  ctx.strokeStyle = INK;
  ctx.stroke();

  const label = rankLabel(card.rank);
  const colour = SUIT_IS_RED[card.suit] ? RED : INK;
  const face = Boolean(FACE[card.rank]);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = colour;
  // Corner index, like a real card; faded out as the card shrinks.
  ctx.globalAlpha = 1 - mini;
  ctx.font = sans(42, 800);
  ctx.fillText(label, -CARD_W / 2 + 44, -CARD_H / 2 + 50);
  ctx.font = sans(36, 400);
  ctx.fillText(SUIT_SYMBOL[card.suit], -CARD_W / 2 + 44, -CARD_H / 2 + 94);
  ctx.globalAlpha = 1;
  // Big rank in the suit's colour, optically centred (raised for the value chip).
  fillSerif(ctx, label, label.length > 1 ? 172 : 210, 0, face ? -26 * (1 - mini) - 6 : -6);
  // Ace and picture cards say what they're worth (not on the mini cards: the
  // equation already uses the letters).
  if (face && mini < 1) {
    ctx.globalAlpha = 1 - mini;
    const text = `= ${card.rank}`;
    ctx.font = sans(42, 800);
    const w = ctx.measureText(text).width + 44;
    roundRect(ctx, -w / 2, CARD_H / 2 - 82, w, 60, 30);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.fillStyle = PAPER;
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, CARD_H / 2 - 51);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

const OPS = new Set(['×', '÷', '+', '−', '=']);

/** + − × ÷ = drawn as strokes, so every operator has the same weight and size. */
function drawOperator(ctx: CanvasRenderingContext2D, op: string, cx: number, cy: number, s: number) {
  const r = s * 0.17;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = s * 0.075;
  ctx.lineCap = 'round';
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  const dot = (x: number, y: number) => {
    ctx.beginPath();
    ctx.arc(x, y, s * 0.055, 0, Math.PI * 2);
    ctx.fill();
  };
  if (op === '+') {
    line(-r, 0, r, 0);
    line(0, -r, 0, r);
  } else if (op === '−') line(-r, 0, r, 0);
  else if (op === '×') {
    const d = r * 0.78;
    line(-d, -d, d, d);
    line(-d, d, d, -d);
  } else if (op === '÷') {
    line(-r, 0, r, 0);
    dot(0, -r * 0.85);
    dot(0, r * 0.85);
  } else if (op === '=') {
    line(-r, -r * 0.42, r, -r * 0.42);
    line(-r, r * 0.42, r, r * 0.42);
  }
  ctx.restore();
}

/**
 * Draw "Q × (10 + 3 − J) = 24": numbers, letters and brackets in the serif,
 * operators as heavy sans in equal-width slots so − and + match, and the final
 * 24 on an ink block as the payoff. Shrinks to fit `maxWidth`.
 */
function drawEquation(ctx: CanvasRenderingContext2D, expr: string, cx: number, cy: number, maxWidth: number, size: number) {
  const tokens = expr.replace(/-/g, '−').match(/\d+|[A-Z]|[()]|[×÷+−=]/g) ?? [];
  const last = tokens.length - 1;
  const layout = (s: number) => {
    const slot = Math.round(s * 0.78);
    return tokens.map((tok, i) => {
      if (OPS.has(tok)) return { tok, w: slot, op: true, pay: false };
      const w = (tok === '(' || tok === ')' ? s * 0.3 : serifWidth(ctx, tok, s)) + (i === last ? Math.round(s * 0.5) : 6);
      return { tok, w, op: false, pay: i === last };
    });
  };
  let s = size;
  let items = layout(s);
  while (s > 40 && items.reduce((a, b) => a + b.w, 0) > maxWidth) {
    s -= 3;
    items = layout(s);
  }
  let x = cx - items.reduce((a, b) => a + b.w, 0) / 2;
  for (const it of items) {
    if (it.op) {
      drawOperator(ctx, it.tok, x + it.w / 2, cy + s * 0.04, s);
    } else if (it.pay) {
      roundRect(ctx, x + 4, cy - s * 0.58, it.w - 8, s * 1.1, 14);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.fillStyle = PAPER;
      fillSerif(ctx, it.tok, s, x + it.w / 2, cy - 2);
    } else {
      ctx.fillStyle = INK;
      if (it.tok === '(' || it.tok === ')') {
        // Heavy sans brackets, to match the operators' weight.
        // Hug the contents: ( sits at the right of its slot, ) at the left.
        ctx.font = sans(Math.round(s * 0.95), 800);
        fillCentred(ctx, it.tok, x + it.w / 2 + (it.tok === '(' ? s * 0.06 : -s * 0.06), cy);
      } else fillSerif(ctx, it.tok, s, x + it.w / 2, cy);
    }
    x += it.w;
  }
}

/** Answer text with card values written as the cards show them (11 → J). */
function asCards(answer: string): string {
  return answer.replace(/\d+/g, (n) => FACE[Number(n)] ?? n);
}

/** Header: built up from fixed lines just above the cards, so spacing stays even. */
function drawHeader(ctx: CanvasRenderingContext2D, p: VideoPuzzle) {
  const SUB_Y = 568; // subtitle baseline
  const MAKE_Y = SUB_Y - 62; // "Make 24" baseline
  const HOOK_LAST = MAKE_Y - 108; // last hook line baseline

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = SUBTLE;
  ctx.font = sans(38, 700);
  ctx.fillText('all 4 cards once  ·  +  −  ×  ÷', CX, SUB_Y);

  const MAKE_SIZE = 66;
  const mw = serifWidth(ctx, 'Make', MAKE_SIZE);
  const space = MAKE_SIZE * 0.26;
  const nw = serifWidth(ctx, '24', MAKE_SIZE);
  const x0 = CX - (mw + space + nw + 28) / 2;
  const midY = MAKE_Y - MAKE_SIZE * 0.36;
  roundRect(ctx, x0 + mw + space, midY - 37, nw + 28, 74, 12);
  ctx.fillStyle = MARK;
  ctx.fill();
  ctx.fillStyle = INK;
  fillSerif(ctx, 'Make', MAKE_SIZE, x0 + mw / 2, midY);
  fillSerif(ctx, '24', MAKE_SIZE, x0 + mw + space + 14 + nw / 2, midY);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // The dare, up to two balanced lines.
  const maxW = 800; // keeps the headline clear of the right-hand button column
  ctx.font = display(100);
  let lines = twoLines(ctx, p.hook, maxW);
  const size = Math.min(...lines.map((l) => fitFont(ctx, l, display, 100, maxW)));
  ctx.font = display(size);
  lines = twoLines(ctx, p.hook, maxW);
  const lineH = Math.round(size * 0.98);
  const baselines = lines.map((_, i) => HOOK_LAST - (lines.length - 1 - i) * lineH);

  // Highlighter over the last word: from 35% to 85% of the x-height, 8px of
  // overhang, a slight tilt.
  const last = lines[lines.length - 1]!;
  const word = last.split(' ').pop()!.replace(/[.?!,’]+$/, '');
  ctx.textAlign = 'left';
  const lineW = ctx.measureText(last).width;
  const pre = ctx.measureText(last.slice(0, last.lastIndexOf(word))).width;
  const wm = ctx.measureText(word);
  const wx = CX - lineW / 2 + pre - wm.actualBoundingBoxLeft;
  const ww = wm.actualBoundingBoxLeft + wm.actualBoundingBoxRight;
  const xh = size * 0.5;
  const by = baselines[baselines.length - 1]!;
  ctx.save();
  ctx.translate(wx + ww / 2, by);
  ctx.rotate(-0.035);
  ctx.fillStyle = MARK;
  // A low marker swipe: from 55% of the x-height down to just under the baseline.
  ctx.fillRect(-ww / 2 - 8, -xh * 0.55, ww + 16, xh * 0.65);
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.textBaseline = 'alphabetic';
  lines.forEach((l, i) => ctx.fillText(l, CX, baselines[i]!));

  // Series label: small, outlined, 20px above the hook.
  if (p.episode !== null) {
    const tag = `Puzzle #${p.episode}`;
    ctx.font = sans(30, 700);
    const tw = ctx.measureText(tag).width + 44;
    const top = baselines[0]! - size * 0.78 - 20 - 52;
    roundRect(ctx, CX - tw / 2, top, tw, 52, 26);
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, CX, top + 27);
  }
}

/** Draw the frame at `t` seconds into a video with a `countdown`-second timer. */
export function drawFrame(ctx: CanvasRenderingContext2D, p: VideoPuzzle, countdown: number, t: number): void {
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';

  const end = INTRO_S + countdown;
  const revealing = t >= end;

  // Quiet wordmark in the bottom band (usually under the captions); it gives
  // way to the call to action on the reveal.
  ctx.fillStyle = MUTED;
  ctx.globalAlpha = 0.55 * (1 - (revealing ? clamp01((t - end) / 0.2) : 0));
  ctx.font = sans(40, 700);
  ctx.textBaseline = 'middle';
  ctx.fillText('24game.online', CX, 1640);
  ctx.globalAlpha = 1;

  drawHeader(ctx, p);

  // 0 = the 2×2 grid, 1 = a small row above the answer panel.
  const m = revealing ? easeOut((t - end) / 0.35) : 0;
  const miniW = CARD_W * MINI;
  const rowW = 4 * miniW + 3 * MINI_GAP;
  // Motion while the clock runs, so the screen is never still: the cards pop
  // on every second's tick (in turn, like a ripple), and in the last three
  // seconds they also shake. The very first frame (the thumbnail) is still.
  const counting = t >= INTRO_S && !revealing;
  const urgentNow = counting && end - t <= 3;
  p.cards.forEach((card, i) => {
    const gx = CX - GRID_W / 2 + CARD_W / 2 + (i % 2) * (CARD_W + GAP);
    const gy = CARDS_TOP + CARD_H / 2 + Math.floor(i / 2) * (CARD_H + GAP);
    const rx = CX - rowW / 2 + miniW / 2 + i * (miniW + MINI_GAP);
    const ry = MINI_Y + (CARD_H * MINI) / 2;
    let pop = 0;
    let tilt = 0;
    if (counting) {
      const since = (t - INTRO_S - i * 0.06 + 1) % 1; // seconds since this card's tick
      pop = Math.exp(-since * 9) * (urgentNow ? 0.07 : 0.045);
      if (urgentNow) tilt = Math.sin((t + i * 0.13) * 38) * 0.035 * Math.exp(-since * 4);
    }
    drawCard(ctx, card, gx + (rx - gx) * m, gy + (ry - gy) * m, (1 + pop) * (1 + (MINI - 1) * m), m, tilt);
  });

  if (revealing) {
    // The values the equation's letters stand for, under the mini row.
    const faces = [...new Set(p.cards.map((c) => c.rank).filter((r) => FACE[r]))];
    if (faces.length) {
      ctx.globalAlpha = clamp01((t - end - 0.2) / 0.3);
      ctx.fillStyle = SUBTLE;
      ctx.font = sans(30, 700);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(faces.map((r) => `${FACE[r]} = ${r}`).join('   ·   '), CX, MINI_Y + CARD_H * MINI + 38);
      ctx.globalAlpha = 1;
    }
  }

  if (!revealing) {
    // Timer: a draining bar with the seconds in a pill on top of it.
    const left = Math.max(0, end - Math.max(t, INTRO_S));
    const secs = Math.ceil(left);
    const urgent = secs <= 3;
    const frac = left / countdown;
    roundRect(ctx, CX - GRID_W / 2, BAR_Y - 12, GRID_W, 24, 12);
    ctx.fillStyle = TILE;
    ctx.fill();
    if (frac > 0.002) {
      roundRect(ctx, CX - GRID_W / 2, BAR_Y - 12, Math.max(24, GRID_W * frac), 24, 12);
      ctx.fillStyle = urgent ? RED : INK;
      ctx.fill();
    }
    const pulse = t >= INTRO_S ? 1 + 0.12 * Math.max(0, 1 - (secs - left) * 5) : 1;
    ctx.save();
    ctx.translate(CX, BAR_Y);
    ctx.scale(pulse, pulse);
    roundRect(ctx, -86, -48, 172, 96, 48);
    ctx.fillStyle = urgent ? RED : INK;
    ctx.fill();
    ctx.fillStyle = PAPER;
    fillSerif(ctx, `${secs}s`, 70, 0, 0);
    ctx.restore();
    return;
  }

  // The payoff panel, under the shrunken hand.
  const k = easeBack((t - end - 0.1) / 0.35);
  const appear = clamp01((t - end - 0.1) / 0.15);
  const panelW = GRID_W + 40;
  const panelH = 450;
  const panelY = 1058;
  ctx.save();
  ctx.translate(CX, panelY);
  ctx.scale(0.85 + 0.15 * k, 0.85 + 0.15 * k);
  ctx.globalAlpha = appear * 0.14;
  roundRect(ctx, -panelW / 2 + 8, -panelH / 2 + 16, panelW, panelH, 44);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.globalAlpha = appear;
  roundRect(ctx, -panelW / 2, -panelH / 2, panelW, panelH, 44);
  ctx.fillStyle = p.reveal && p.answer === null ? CARD : MARK;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  const inner = panelW - 120;
  if (p.reveal && p.answer === null) {
    ctx.fillStyle = MUTED;
    ctx.font = sans(40, 800);
    ctx.fillText('TIME’S UP', 0, -150);
    ctx.save();
    ctx.rotate(-0.06);
    ctx.strokeStyle = RED;
    ctx.lineWidth = 10;
    roundRect(ctx, -320, -85, 640, 170, 24);
    ctx.stroke();
    ctx.fillStyle = RED;
    fitFont(ctx, 'No solution', display, 116, 580);
    fillCentred(ctx, 'No solution', 0, 0);
    ctx.restore();
    ctx.fillStyle = INK;
    ctx.font = sans(42, 700);
    ctx.textBaseline = 'middle';
    ctx.fillText('Did you call it?', 0, 152);
  } else if (p.reveal) {
    ctx.fillStyle = INK;
    ctx.font = sans(40, 800);
    ctx.fillText('TIME’S UP  ·  IT’S POSSIBLE', 0, -150);
    drawEquation(ctx, `${asCards(p.answer!)} = 24`, 0, 0, inner, 100);
    ctx.fillStyle = INK;
    ctx.font = sans(42, 700);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText('Did you get it?', 0, 152);
  } else {
    ctx.fillStyle = INK;
    fitFont(ctx, 'Time’s up!', display, 112, inner);
    fillCentred(ctx, 'Time’s up!', 0, -50);
    fitFont(ctx, 'Possible or not? Comment ↓', (s) => sans(s, 700), 46, inner);
    ctx.textBaseline = 'middle';
    ctx.fillText('Possible or not? Comment ↓', 0, 80);
  }
  ctx.restore();

  ctx.globalAlpha = clamp01((t - end - 0.2) / 0.4);
  ctx.fillStyle = INK;
  ctx.font = sans(44, 800);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText('Race a friend  →  24game.online', CX, BAR_Y);
  ctx.globalAlpha = 1;
}
