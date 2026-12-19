import { describe, expect, it } from 'vitest';
import { dailyKey } from './daily.js';
import {
  bucketSolveTimes,
  checkPuzzleSolution,
  dailyPuzzle,
  puzzleCardCount,
  PUZZLE_24_CUTOVER,
  PUZZLE_RULES,
} from './puzzle.js';
import { solveCards } from './solver.js';

const DAY_MS = 86_400_000;

describe('dailyPuzzle sweep', () => {
  it('generates a valid 3-digit puzzle for every day from launch to the 24 cutover', () => {
    const start = Date.UTC(2026, 10, 17);
    let worst = 0;
    let worstDay = '';
    let days = 0;
    for (let i = 0; ; i++) {
      const day = dailyKey(new Date(start + i * DAY_MS));
      if (day >= PUZZLE_24_CUTOVER) break;
      days++;
      const t0 = performance.now();
      const p = dailyPuzzle(day);
      const ms = performance.now() - t0;
      if (ms > worst) {
        worst = ms;
        worstDay = day;
      }
      const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
      expect(p.cards).toHaveLength(weekday === 0 || weekday >= 5 ? 6 : 5);
      expect(p.cards).toHaveLength(puzzleCardCount(day));
      expect(p.target).toBeGreaterThanOrEqual(100);
      expect(p.target).toBeLessThanOrEqual(999);
    }
    expect(days).toBe(33);
    console.log(`[sweep] worst-case old dailyPuzzle: ${worst.toFixed(1)} ms on ${worstDay}`);
  }, 60_000);

  it('deals a solvable 4-card 24 every day for two years from the cutover', () => {
    const start = Date.parse(`${PUZZLE_24_CUTOVER}T00:00:00Z`);
    const seen = new Set<string>();
    let worst = 0;
    for (let i = 0; i < 731; i++) {
      const day = dailyKey(new Date(start + i * DAY_MS));
      const t0 = performance.now();
      const p = dailyPuzzle(day);
      worst = Math.max(worst, performance.now() - t0);
      expect(p.day).toBe(day);
      expect(p.cards).toHaveLength(4);
      expect(puzzleCardCount(day)).toBe(4);
      expect(p.target).toBe(24);
      expect(p.ways).toBeGreaterThan(0);
      // Exact (rational) solver under the daily rules, then replay its answer
      // through the same check the server uses on a submitted solve.
      const solved = solveCards(p.cards, PUZZLE_RULES);
      expect(solved.solvable, day).toBe(true);
      expect(checkPuzzleSolution(p, solved.steps!), day).toEqual({ ok: true });
      seen.add(p.cards.map((c) => c.rank).sort((a, b) => a - b).join(','));
    }
    // Plenty of variety, not the same few hands on repeat.
    expect(seen.size).toBeGreaterThan(200);
    console.log(`[sweep] 24 daily: ${seen.size} distinct hands in 731 days, worst ${worst.toFixed(1)} ms`);
  }, 30_000);
});

describe('bucketSolveTimes at scale', () => {
  it('handles 200k unsorted times without overflowing the stack', () => {
    const times = Array.from({ length: 200_000 }, (_, i) => 3_000 + ((i * 7919) % 600_000));
    const b = bucketSolveTimes(times);
    expect(b.reduce((s, x) => s + x.count, 0)).toBe(200_000);
  });
});
