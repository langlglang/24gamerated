import { createHash, randomBytes } from 'node:crypto';
import { isDatabaseConfigured, query, queryOne } from './db/pool.js';

/**
 * Cookie-free visitor counts, in the style of Plausible:
 *
 * - A visitor is sha256(daily key + IP + browser string). The daily key is
 *   random and is deleted once its day is over, so yesterday's ids can't be
 *   linked to anyone or to today's.
 * - Only the page, where the visit came from (another site's host name or a
 *   utm_source) and counts are stored. Raw visitor ids are rolled up into
 *   daily totals and deleted after two days.
 * - Counts are kept in memory and written in batches, so a busy page costs
 *   one small write a minute, not one per view.
 *
 * Off when there is no database.
 */

const FLUSH_MS = 60_000;
const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|quora|pinterest|whatsapp|telegram|discord|curl|wget|python|node-fetch|axios|headless|lighthouse|uptime|monitor/i;

const today = (): string => new Date().toISOString().slice(0, 10);

let salt: { day: string; value: string } | null = null;
const views = new Map<string, number>(); // `${day}|${path}`
const visitors = new Map<string, string>(); // `${day}|${hash}` -> source
const events = new Map<string, number>(); // `${day}|${name}`
let flushing: Promise<void> | null = null;

async function dailySalt(day: string): Promise<string> {
  if (salt?.day === day) return salt.value;
  // Shared through the database so a restart keeps the same key for the day.
  const fresh = randomBytes(16).toString('hex');
  const row = await queryOne<{ salt: string }>(
    `INSERT INTO visitor_salts (day, salt) VALUES ($1, $2)
       ON CONFLICT (day) DO UPDATE SET salt = visitor_salts.salt
     RETURNING salt`,
    [day, fresh],
  );
  salt = { day, value: row?.salt ?? fresh };
  return salt.value;
}

/** Where a visit came from: utm_source, else the referring site's host, else "direct". */
export function sourceOf(ref: unknown, utm: unknown, ownHost: string): string {
  if (typeof utm === 'string' && /^[\w.-]{1,40}$/.test(utm.trim())) return utm.trim().toLowerCase();
  if (typeof ref === 'string' && ref) {
    try {
      const host = new URL(ref).hostname.replace(/^www\./, '').toLowerCase();
      if (host && host !== ownHost.replace(/^www\./, '')) return host.slice(0, 60);
    } catch {
      // Not a URL.
    }
  }
  return 'direct';
}

export function isBot(ua: string): boolean {
  return !ua || BOT_UA.test(ua);
}

/** One page view. `path` must already be one of the site's known paths. */
export async function recordView(path: string, ip: string, ua: string, source: string): Promise<void> {
  if (!isDatabaseConfigured() || isBot(ua)) return;
  const day = today();
  views.set(`${day}|${path}`, (views.get(`${day}|${path}`) ?? 0) + 1);
  const key = await dailySalt(day);
  const hash = createHash('sha256').update(`${key}|${ip}|${ua}`).digest('hex').slice(0, 20);
  // The first source of the day is the one that brought them.
  if (!visitors.has(`${day}|${hash}`)) visitors.set(`${day}|${hash}`, source);
}

/** A game event worth counting (a room created, a ranked match started...). */
export function recordEvent(name: string): void {
  if (!isDatabaseConfigured()) return;
  const k = `${today()}|${name}`;
  events.set(k, (events.get(k) ?? 0) + 1);
}

async function writeBatch(): Promise<void> {
  const v = [...views];
  const s = [...visitors];
  const e = [...events];
  views.clear();
  visitors.clear();
  events.clear();
  try {
    if (v.length) {
      await query(
        `INSERT INTO page_views (day, path, views)
              SELECT * FROM unnest($1::date[], $2::text[], $3::int[])
         ON CONFLICT (day, path) DO UPDATE SET views = page_views.views + EXCLUDED.views`,
        [v.map(([k]) => k.split('|')[0]), v.map(([k]) => k.split('|')[1]), v.map(([, n]) => n)],
      );
    }
    if (s.length) {
      await query(
        `INSERT INTO visitors_seen (day, visitor, source)
              SELECT * FROM unnest($1::date[], $2::text[], $3::text[])
         ON CONFLICT (day, visitor) DO NOTHING`,
        [s.map(([k]) => k.split('|')[0]), s.map(([k]) => k.split('|')[1]), s.map(([, src]) => src)],
      );
    }
    if (e.length) {
      await query(
        `INSERT INTO game_events (day, name, count)
              SELECT * FROM unnest($1::date[], $2::text[], $3::int[])
         ON CONFLICT (day, name) DO UPDATE SET count = game_events.count + EXCLUDED.count`,
        [e.map(([k]) => k.split('|')[0]), e.map(([k]) => k.split('|')[1]), e.map(([, n]) => n)],
      );
    }
    // Roll finished days into totals, then forget the ids and old keys.
    await query(
      `INSERT INTO visitor_totals (day, source, visitors)
            SELECT day, source, count(*) FROM visitors_seen WHERE day < current_date - 1 GROUP BY day, source
       ON CONFLICT (day, source) DO UPDATE SET visitors = visitor_totals.visitors + EXCLUDED.visitors`,
    );
    await query(`DELETE FROM visitors_seen WHERE day < current_date - 1`);
    await query(`DELETE FROM visitor_salts WHERE day < current_date`);
  } catch (err) {
    console.error('[analytics] write failed:', err instanceof Error ? err.message : err);
  }
}

/** Write anything pending. Safe to call at any time (e.g. on shutdown). */
export function flushAnalytics(): Promise<void> {
  if (!isDatabaseConfigured()) return Promise.resolve();
  flushing ??= writeBatch().finally(() => {
    flushing = null;
  });
  return flushing;
}

export function startAnalytics(): void {
  if (!isDatabaseConfigured()) return;
  setInterval(() => void flushAnalytics(), FLUSH_MS).unref();
}

export interface DayStats {
  day: string;
  visitors: number;
  views: number;
  newAccounts: number;
  ratedMatches: number;
  dailySolves: number;
  events: Record<string, number>;
}

export interface StatsReport {
  days: DayStats[];
  sources: { source: string; visitors: number }[];
  pages: { path: string; views: number }[];
}

/** The last `n` days (today included), newest first. */
export async function statsReport(n: number): Promise<StatsReport> {
  await flushAnalytics();
  const since = `current_date - ${Math.max(0, n - 1)}`;
  const [days, sources, pages] = await Promise.all([
    query<DayStats & { events: Record<string, number> | null }>(
      `WITH d AS (SELECT generate_series(${since}, current_date, '1 day')::date AS day),
            vis AS (
              SELECT day, sum(visitors)::int AS n FROM visitor_totals GROUP BY day
              UNION ALL
              SELECT day, count(*)::int FROM visitors_seen GROUP BY day
            )
       SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
              coalesce((SELECT sum(n) FROM vis WHERE vis.day = d.day), 0)::int AS visitors,
              coalesce((SELECT sum(views) FROM page_views p WHERE p.day = d.day), 0)::int AS views,
              (SELECT count(*) FROM users u WHERE u.created_at::date = d.day)::int AS "newAccounts",
              (SELECT count(*) FROM matches m WHERE m.played_at::date = d.day)::int AS "ratedMatches",
              ((SELECT count(*) FROM daily_solves s WHERE s.day = d.day)
                + (SELECT count(*) FROM daily_guest_solves g WHERE g.day = d.day))::int AS "dailySolves",
              (SELECT jsonb_object_agg(name, count) FROM game_events g WHERE g.day = d.day) AS events
         FROM d ORDER BY d.day DESC`,
    ),
    query<{ source: string; visitors: number }>(
      `SELECT source, sum(n)::int AS visitors FROM (
         SELECT source, visitors AS n FROM visitor_totals WHERE day >= ${since}
         UNION ALL
         SELECT source, 1 FROM visitors_seen WHERE day >= ${since}
       ) x GROUP BY source ORDER BY visitors DESC LIMIT 20`,
    ),
    query<{ path: string; views: number }>(
      `SELECT path, sum(views)::int AS views FROM page_views WHERE day >= ${since}
        GROUP BY path ORDER BY views DESC LIMIT 20`,
    ),
  ]);
  return { days: days.map((d) => ({ ...d, events: d.events ?? {} })), sources, pages };
}

/** One line for the logs, e.g. "2026-11-28: 152 visitors (reddit.com 80, direct 40) · 410 page views · …". */
export async function daySummary(day: string): Promise<string> {
  const [totals, sources] = await Promise.all([
    queryOne<{ visitors: number; views: number; accounts: number; ranked: number; solves: number; events: Record<string, number> | null }>(
      `SELECT
         (SELECT coalesce(sum(visitors), 0) FROM visitor_totals WHERE day = $1::date)::int
           + (SELECT count(*) FROM visitors_seen WHERE day = $1::date)::int AS visitors,
         (SELECT coalesce(sum(views), 0) FROM page_views WHERE day = $1::date)::int AS views,
         (SELECT count(*) FROM users WHERE created_at::date = $1::date)::int AS accounts,
         (SELECT count(*) FROM matches WHERE played_at::date = $1::date)::int AS ranked,
         ((SELECT count(*) FROM daily_solves WHERE day = $1::date)
           + (SELECT count(*) FROM daily_guest_solves WHERE day = $1::date))::int AS solves,
         (SELECT jsonb_object_agg(name, count) FROM game_events WHERE day = $1::date) AS events`,
      [day],
    ),
    query<{ source: string; visitors: number }>(
      `SELECT source, sum(n)::int AS visitors FROM (
         SELECT source, visitors AS n FROM visitor_totals WHERE day = $1::date
         UNION ALL SELECT source, 1 FROM visitors_seen WHERE day = $1::date
       ) x GROUP BY source ORDER BY visitors DESC LIMIT 5`,
      [day],
    ),
  ]);
  const t = totals ?? { visitors: 0, views: 0, accounts: 0, ranked: 0, solves: 0, events: null };
  const ev = t.events ?? {};
  const from = sources.length ? ` (${sources.map((s) => `${s.source} ${s.visitors}`).join(', ')})` : '';
  return (
    `${day}: ${t.visitors} visitors${from} · ${t.views} page views · ${ev['room-created'] ?? 0} rooms · ` +
    `${ev['friends-match-started'] ?? 0} friend matches · ${t.ranked} ranked · ${t.accounts} sign-ups · ${t.solves} daily solves`
  );
}

/**
 * Write yesterday's summary to the server log once, shortly after midnight
 * UTC, so the numbers can be read in Render's logs without running anything.
 */
export function startDailySummary(): void {
  if (!isDatabaseConfigured()) return;
  let logged = today();
  setInterval(() => {
    const now = today();
    if (now === logged) return;
    logged = now;
    const yesterday = new Date(Date.parse(`${now}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    void flushAnalytics()
      .then(() => daySummary(yesterday))
      .then((line) => console.log(`[stats] ${line}`))
      .catch((err) => console.error('[stats] summary failed:', err instanceof Error ? err.message : err));
  }, 5 * 60_000).unref();
}
