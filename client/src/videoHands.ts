import { SUITS, allSolutions, type Card } from '@24game/shared';

/** `none`: the hand can't make 24 at all, even with fractions. */
export type Difficulty = 'easy' | 'medium' | 'hard' | 'none';
/** What the page offers: one kind, or a random mix that keeps viewers guessing. */
export type HandChoice = Difficulty | 'mix';

export interface VideoHand {
  cards: Card[];
  /** The simplest answer, already prettified (× ÷ −); null when there is none. */
  answer: string | null;
  difficulty: Difficulty;
}

// Answers avoid negative steps (J − K = −2 reads as a trick). That never
// changes whether a hand is solvable, only which answer is shown.
const WHOLE = { fractions: false, negatives: false } as const;
const OPEN = { fractions: true, negatives: true } as const;

/**
 * The 16 hands from a 1–13 deck that can only make 24 through a fraction
 * (see the README). The hardest-looking ones, and the best for "only ONE
 * answer exists" videos.
 */
const FRACTION_ONLY: readonly (readonly number[])[] = [
  [1, 3, 4, 6], [1, 4, 5, 6], [1, 5, 5, 5], [1, 6, 6, 8], [1, 8, 12, 12], [2, 2, 11, 11],
  [2, 2, 13, 13], [2, 3, 5, 12], [2, 4, 10, 10], [2, 5, 5, 10], [2, 7, 7, 10], [3, 3, 7, 7],
  [3, 3, 8, 8], [4, 4, 7, 7], [5, 5, 7, 11], [5, 7, 7, 11],
];

type Node = { n: string } | { op: string; l: Node; r: Node };

/** Parse the solver's "a + b * (c - d)" into a tree. */
function parse(expr: string): Node {
  const toks = expr.match(/\d+|[-+*/()]/g) ?? [];
  let i = 0;
  const atom = (): Node => {
    const t = toks[i++]!;
    if (t === '(') {
      const e = sum();
      i++; // ')'
      return e;
    }
    return { n: t };
  };
  const product = (): Node => {
    let l = atom();
    while (toks[i] === '*' || toks[i] === '/') {
      const op = toks[i++]!;
      l = { op, l, r: atom() };
    }
    return l;
  };
  const sum = (): Node => {
    let l = product();
    while (toks[i] === '+' || toks[i] === '-') {
      const op = toks[i++]!;
      l = { op, l, r: product() };
    }
    return l;
  };
  return sum();
}

const PREC: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2 };
const SYMBOL: Record<string, string> = { '+': '+', '-': '−', '*': '×', '/': '÷' };

/**
 * Write the answer so it is also right read strictly left to right, as most
 * viewers read it: a × or ÷ that comes after a + or − gets its own brackets
 * ("4 + (4 × J)"), on top of the brackets precedence needs.
 */
function render(node: Node): string {
  if ('n' in node) return node.n;
  // a + (b × c) reads more simply as b × c + a, which is right both ways
  // without extra brackets. Only for +, which can swap its operands freely.
  if (node.op === '+' && !('n' in node.r) && PREC[node.r.op] === 2 && ('n' in node.l || PREC[node.l.op] === 1)) {
    return render({ op: '+', l: node.r, r: node.l });
  }
  const side = (child: Node, right: boolean) => {
    const text = render(child);
    if ('n' in child) return text;
    const needs =
      PREC[child.op]! < PREC[node.op]! ||
      (right && PREC[child.op] === PREC[node.op] && (node.op === '-' || node.op === '/')) ||
      (right && PREC[node.op] === 1 && PREC[child.op] === 2);
    return needs ? `(${text})` : text;
  };
  return `${side(node.l, false)} ${SYMBOL[node.op]} ${side(node.r, true)}`;
}

const pretty = (expr: string) => render(parse(expr));
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;

/** Four real cards (distinct suits per rank) for these ranks, in shuffled order. */
function dealRanks(ranks: readonly number[]): Card[] {
  const used = new Set<string>();
  const cards = ranks.map((rank) => {
    const free = SUITS.filter((s) => !used.has(`${s}${rank}`));
    const suit = pick(free);
    used.add(`${suit}${rank}`);
    return { id: `${suit}${rank}`, rank, suit };
  });
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j]!, cards[i]!];
  }
  return cards;
}

const simplest = (list: string[]) => list.sort((a, b) => a.length - b.length || a.localeCompare(b))[0]!;

/**
 * A random hand for a video. Easy: whole numbers, many ways. Medium: whole
 * numbers, only one or two ways. Hard: needs a fraction. None: impossible.
 * Mix: one of those at random, about a quarter of them impossible.
 */
export function randomHand(choice: HandChoice): VideoHand {
  const difficulty: Difficulty =
    choice === 'mix' ? pick(['easy', 'easy', 'medium', 'medium', 'medium', 'hard', 'none', 'none'] as const) : choice;
  if (difficulty === 'none') {
    for (let tries = 0; tries < 5000; tries++) {
      const ranks = Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 13));
      if (allSolutions(ranks, OPEN, 1).length === 0) return { cards: dealRanks(ranks), answer: null, difficulty };
    }
  }
  if (difficulty === 'hard') {
    const ranks = pick(FRACTION_ONLY);
    const ways = allSolutions(ranks, { fractions: true, negatives: false });
    return { cards: dealRanks(ranks), answer: pretty(simplest(ways.length ? ways : allSolutions(ranks, OPEN))), difficulty };
  }
  for (let tries = 0; tries < 5000; tries++) {
    const ranks = Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 13));
    const ways = allSolutions(ranks, WHOLE, 8);
    const fits = difficulty === 'easy' ? ways.length >= 6 : ways.length >= 1 && ways.length <= 2;
    if (fits) return { cards: dealRanks(ranks), answer: pretty(simplest(ways)), difficulty };
  }
  // Practically unreachable; a classic easy hand.
  return { cards: dealRanks([4, 6, 1, 1]), answer: '4 × 6 × 1 × 1', difficulty };
}
