/**
 * Elo ratings for rated 1v1 play.
 *
 * Kept pure and dependency-free so it can be unit tested exhaustively and
 * reused by the server without dragging in database types. Ratings are stored
 * as integers; all rounding happens here, in one place.
 */

/** Everyone starts here. */
export const STARTING_RATING = 1200;

/** Below this many rated games a player's rating moves faster. */
export const PROVISIONAL_GAMES = 30;

export const K_PROVISIONAL = 40;
export const K_STANDARD = 24;
export const K_ELITE = 16;

/** Above this rating, ratings move more slowly to reduce churn at the top. */
export const ELITE_THRESHOLD = 2400;

/** Ratings never fall below this, so a losing streak cannot spiral forever. */
export const RATING_FLOOR = 100;

export interface RatedPlayer {
  readonly rating: number;
  /** Completed rated games. Drives the provisional K-factor. */
  readonly ratedGames: number;
}

/** 1 = win, 0.5 = draw, 0 = loss. Draws are possible in theory only. */
export type MatchScore = 0 | 0.5 | 1;

export function kFactor(player: RatedPlayer): number {
  if (player.ratedGames < PROVISIONAL_GAMES) return K_PROVISIONAL;
  if (player.rating >= ELITE_THRESHOLD) return K_ELITE;
  return K_STANDARD;
}

/**
 * Probability that `rating` beats `opponentRating`. A 400-point gap gives the
 * favourite roughly a 10:1 edge, which is what the 400 constant encodes.
 */
export function expectedScore(rating: number, opponentRating: number): number {
  return 1 / (1 + 10 ** ((opponentRating - rating) / 400));
}

export interface RatingChange {
  readonly before: number;
  readonly after: number;
  /** Signed, already rounded. `after - before`. */
  readonly delta: number;
}

export interface RatedOutcome {
  readonly a: RatingChange;
  readonly b: RatingChange;
}

/** The winning margin that counts as "a normal win" (multiplier 1). */
export const TYPICAL_MARGIN = 3;
export const MARGIN_MULTIPLIER_MIN = 0.5;
export const MARGIN_MULTIPLIER_MAX = 2;

/**
 * How much a win's margin scales the rating change, in the style of
 * margin-of-victory Elo (as used for sports ratings):
 *
 * - log-shaped, so each extra point matters less: winning by 1 moves ratings
 *   half as much as a normal 3-point win, by 7 about 1.5×, a 13–0 about 1.9×;
 * - damped when the favourite wins big and boosted when the underdog does,
 *   so beating much weaker players by a lot can't be farmed for rating.
 *
 * Clamped to [0.5, 2]. A margin of 0 (a draw) or a forfeit uses 1.
 */
export function marginMultiplier(margin: number, winnerRating: number, loserRating: number): number {
  if (!(margin > 0)) return 1;
  const shape = Math.log(margin + 1) / Math.log(TYPICAL_MARGIN + 1);
  const favourite = 2.2 / ((winnerRating - loserRating) * 0.001 + 2.2);
  return Math.min(MARGIN_MULTIPLIER_MAX, Math.max(MARGIN_MULTIPLIER_MIN, shape * favourite));
}

function changeFor(player: RatedPlayer, opponent: RatedPlayer, score: MatchScore, multiplier: number): RatingChange {
  const expected = expectedScore(player.rating, opponent.rating);
  const raw = kFactor(player) * (score - expected) * multiplier;
  // Round away from zero so a decided game always moves the rating by at
  // least a point; rounding toward zero would make tiny edges score nothing.
  const delta = raw >= 0 ? Math.ceil(raw) : Math.floor(raw);
  const after = Math.max(RATING_FLOOR, player.rating + delta);
  return { before: player.rating, after, delta: after - player.rating };
}

/**
 * Both players' new ratings, computed from the ratings they held BEFORE the
 * match — never sequentially, which would let move order change the result.
 * `margin` is the winner's lead in points (omit it for a forfeit or a draw);
 * the same multiplier applies to both players, so the swing stays balanced.
 */
export function ratedOutcome(a: RatedPlayer, b: RatedPlayer, scoreA: MatchScore, margin?: number): RatedOutcome {
  const scoreB = (1 - scoreA) as MatchScore;
  const multiplier =
    margin === undefined || scoreA === 0.5
      ? 1
      : scoreA === 1
        ? marginMultiplier(margin, a.rating, b.rating)
        : marginMultiplier(margin, b.rating, a.rating);
  return {
    a: changeFor(a, b, scoreA, multiplier),
    b: changeFor(b, a, scoreB, multiplier),
  };
}

/** "+18" / "−12" / "0" — sign always explicit, for the result screen. */
export function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  if (delta < 0) return `−${Math.abs(delta)}`;
  return '0';
}

export function isProvisional(player: RatedPlayer): boolean {
  return player.ratedGames < PROVISIONAL_GAMES;
}
