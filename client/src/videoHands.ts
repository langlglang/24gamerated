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

const WHOLE = { fractions: false, negatives: true } as const;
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

const pretty = (expr: string) => expr.replace(/\*/g, '×').replace(/\//g, '÷').replace(/ - /g, ' − ');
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
    return { cards: dealRanks(ranks), answer: pretty(simplest(allSolutions(ranks, OPEN))), difficulty };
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
