import { query, queryOne } from './pool.js';
import { testEmailSql } from './users.js';

/**
 * Record a player's solve for a day. Returns false when they already had one:
 * the primary key makes the first solve the one that stands.
 */
export async function saveDailySolve(
  userId: string,
  day: string,
  timeMs: number,
  steps: unknown,
): Promise<boolean> {
  const row = await queryOne<{ user_id: string }>(
    `INSERT INTO daily_solves (user_id, day, time_ms, steps)
          VALUES ($1, $2, $3, $4)
     ON CONFLICT (user_id, day) DO NOTHING
       RETURNING user_id`,
    [userId, day, timeMs, JSON.stringify(steps)],
  );
  return row !== null;
}

/** The player's stored time for a day, plus whether they are a test account (left out of the pool). */
export async function getDailySolve(
  userId: string,
  day: string,
): Promise<{ timeMs: number; isTestAccount: boolean } | null> {
  const row = await queryOne<{ time_ms: number; is_test: boolean }>(
    `SELECT d.time_ms, ${testEmailSql('u.email_lower')} AS is_test
       FROM daily_solves d
       JOIN users u ON u.id = d.user_id
      WHERE d.user_id = $1 AND d.day = $2`,
    [userId, day],
  );
  return row ? { timeMs: row.time_ms, isTestAccount: row.is_test } : null;
}

/**
 * Record a guest's solve and return the time that stands: the one stored first
 * for this run (`startedMs` is its start ticket's issue time).
 */
export async function saveGuestSolve(
  day: string,
  startedMs: number,
  timeMs: number,
): Promise<{ timeMs: number; saved: boolean }> {
  const row = await queryOne<{ time_ms: number }>(
    `INSERT INTO daily_guest_solves (day, started_ms, time_ms)
          VALUES ($1, $2, $3)
     ON CONFLICT (day, started_ms) DO NOTHING
       RETURNING time_ms`,
    [day, startedMs, timeMs],
  );
  if (row) return { timeMs: row.time_ms, saved: true };
  return { timeMs: (await getGuestSolve(day, startedMs)) ?? timeMs, saved: false };
}

/** The stored time of a guest run, or null. */
export async function getGuestSolve(day: string, startedMs: number): Promise<number | null> {
  const row = await queryOne<{ time_ms: number }>(
    `SELECT time_ms FROM daily_guest_solves WHERE day = $1 AND started_ms = $2`,
    [day, startedMs],
  );
  return row ? row.time_ms : null;
}

/** Drop guest runs that now belong to an account, so nobody is counted twice. True when any was removed. */
export async function removeGuestSolves(day: string, startedMs: readonly number[]): Promise<boolean> {
  if (startedMs.length === 0) return false;
  const rows = await query(
    `DELETE FROM daily_guest_solves WHERE day = $1 AND started_ms = ANY($2::bigint[]) RETURNING started_ms`,
    [day, startedMs],
  );
  return rows.length > 0;
}

/** Note when a signed-in player first opened a day's puzzle. Later opens keep the first time. */
export async function recordDailyStart(userId: string, day: string): Promise<void> {
  await query(
    `INSERT INTO daily_starts (user_id, day) VALUES ($1, $2) ON CONFLICT (user_id, day) DO NOTHING`,
    [userId, day],
  );
}

/** Milliseconds since the player first opened the day's puzzle, by the database clock; null if never recorded. */
export async function dailyElapsedMs(userId: string, day: string): Promise<number | null> {
  const row = await queryOne<{ elapsed_ms: string | number }>(
    `SELECT EXTRACT(EPOCH FROM (now() - started_at)) * 1000 AS elapsed_ms
       FROM daily_starts WHERE user_id = $1 AND day = $2`,
    [userId, day],
  );
  return row ? Math.round(Number(row.elapsed_ms)) : null;
}

/**
 * Every solve time for a day, accounts and guests, fastest first. Test accounts (@example.test,
 * any subdomain of it, trailing dot allowed) are left out, same as the rated leaderboard.
 * TODO: at large scale, pre-aggregate (histogram per day) instead of loading every row.
 */
export async function dailySolveTimes(day: string): Promise<number[]> {
  const rows = await query<{ time_ms: number }>(
    `SELECT d.time_ms
       FROM daily_solves d
       JOIN users u ON u.id = d.user_id
      WHERE d.day = $1 AND NOT ${testEmailSql('u.email_lower')}
      UNION ALL
     SELECT time_ms FROM daily_guest_solves WHERE day = $1
   ORDER BY time_ms`,
    [day],
  );
  return rows.map((r) => r.time_ms);
}
