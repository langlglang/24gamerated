import '../env.js';
import { flushAnalytics, statsReport } from '../analytics.js';
import { closePool, isDatabaseConfigured } from './pool.js';

/**
 * `npm run stats -- [days]` — visitor and game numbers for the last N days
 * (default 14), straight from the database. Needs DATABASE_URL.
 */
async function main(): Promise<void> {
  if (!isDatabaseConfigured()) {
    console.error('DATABASE_URL is not set. Put it in .env or the environment first.');
    process.exit(1);
  }
  const days = Math.min(Math.max(Number(process.argv[2]) || 14, 1), 365);
  await flushAnalytics();
  const r = await statsReport(days);

  const sum = (f: (d: (typeof r.days)[number]) => number) => r.days.reduce((n, d) => n + f(d), 0);
  console.log(`\nLast ${days} days (UTC)\n`);
  console.log(`  Visitors          ${sum((d) => d.visitors)}`);
  console.log(`  Rooms created     ${sum((d) => d.events['room-created'] ?? 0)}`);
  console.log(`  Friend matches    ${sum((d) => d.events['friends-match-started'] ?? 0)}`);
  console.log(`  Ranked matches    ${sum((d) => d.ratedMatches)}`);
  console.log(`  New accounts      ${sum((d) => d.newAccounts)}`);
  console.log(`  Daily solves      ${sum((d) => d.dailySolves)}\n`);

  console.table(
    r.days.map((d) => ({
      day: d.day,
      visitors: d.visitors,
      views: d.views,
      rooms: d.events['room-created'] ?? 0,
      'friend matches': d.events['friends-match-started'] ?? 0,
      ranked: d.ratedMatches,
      accounts: d.newAccounts,
      'daily solves': d.dailySolves,
    })),
  );
  console.log('\nWhere visitors came from');
  console.table(r.sources);
  console.log('\nPages');
  console.table(r.pages);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => closePool().catch(() => {}));
