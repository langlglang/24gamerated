import { useEffect, useState } from 'react';
import { BackLink } from '../components/PageLinks.js';

interface DayStats {
  day: string;
  visitors: number;
  views: number;
  newAccounts: number;
  ratedMatches: number;
  dailySolves: number;
  events: Record<string, number>;
}
interface Report {
  days: DayStats[];
  sources: { source: string; visitors: number }[];
  pages: { path: string; views: number }[];
}

const TOKEN_KEY = '24game.statsToken';

function readToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

/**
 * The site owner's numbers. Needs the STATS_TOKEN set on the server; the
 * token is kept in this browser only.
 */
export function Stats({ onHome }: { onHome: () => void }) {
  const [token, setToken] = useState(readToken);
  const [draft, setDraft] = useState('');
  const [days, setDays] = useState(14);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let live = true;
    setError(null);
    fetch(`/api/admin/stats?days=${days}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (r.status === 404) throw new Error('That token didn’t work, or STATS_TOKEN isn’t set on the server.');
        if (!r.ok) throw new Error('Couldn’t load the stats. Try again in a moment.');
        return (await r.json()) as Report;
      })
      .then((data) => live && setReport(data))
      .catch((err: Error) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [token, days]);

  function saveToken(value: string) {
    try {
      localStorage.setItem(TOKEN_KEY, value);
    } catch {
      // Kept for this visit only.
    }
    setToken(value);
  }

  const totals = report?.days.reduce(
    (t, d) => ({
      visitors: t.visitors + d.visitors,
      accounts: t.accounts + d.newAccounts,
      matches: t.matches + (d.events['friends-match-started'] ?? 0) + d.ratedMatches,
      solves: t.solves + d.dailySolves,
    }),
    { visitors: 0, accounts: 0, matches: 0, solves: 0 },
  );

  return (
    <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-6 px-5 pb-10 pt-6">
      <header className="flex flex-col gap-1 border-b border-ink pb-4">
        <p className="eyebrow">Owner only</p>
        <h1 className="font-display text-4xl font-extrabold">Stats</h1>
      </header>

      {!token || (error && !report) ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            saveToken(draft.trim());
          }}
        >
          <label htmlFor="stats-token" className="text-sm font-semibold">
            Stats token
          </label>
          <input
            id="stats-token"
            type="password"
            className="field"
            autoComplete="off"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <p className="text-xs text-muted">The STATS_TOKEN value from Render. It stays in this browser.</p>
          {error && (
            <p role="alert" className="text-sm text-bad">
              {error}
            </p>
          )}
          <button type="submit" className="btn-primary h-12" disabled={!draft.trim()}>
            Show stats
          </button>
        </form>
      ) : !report ? (
        <p className="text-muted" role="status">
          Loading…
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {[7, 14, 30, 90].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={days === n}
                className={`btn h-11 px-4 ${days === n ? 'bg-ink text-paper' : 'bg-tile text-ink'}`}
                onClick={() => setDays(n)}
              >
                {n} days
              </button>
            ))}
          </div>

          {totals && (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Visitors', totals.visitors],
                ['New accounts', totals.accounts],
                ['Matches started', totals.matches],
                ['Daily solves', totals.solves],
              ].map(([label, value]) => (
                <div key={label} className="panel">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="font-display text-3xl font-extrabold tabular-nums">{Number(value).toLocaleString()}</dd>
                </div>
              ))}
            </dl>
          )}

          <section className="flex flex-col gap-2">
            <h2 className="font-display text-xl font-extrabold">By day</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm tabular-nums">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1 pr-3 font-semibold">Day</th>
                    <th className="py-1 pr-3 text-right font-semibold">Visitors</th>
                    <th className="py-1 pr-3 text-right font-semibold">Page views</th>
                    <th className="py-1 pr-3 text-right font-semibold">Rooms</th>
                    <th className="py-1 pr-3 text-right font-semibold">Friend matches</th>
                    <th className="py-1 pr-3 text-right font-semibold">Ranked</th>
                    <th className="py-1 pr-3 text-right font-semibold">Accounts</th>
                    <th className="py-1 text-right font-semibold">Daily solves</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line border-y border-ink">
                  {report.days.map((d) => (
                    <tr key={d.day}>
                      <td className="py-1.5 pr-3">{d.day}</td>
                      <td className="py-1.5 pr-3 text-right font-semibold">{d.visitors}</td>
                      <td className="py-1.5 pr-3 text-right">{d.views}</td>
                      <td className="py-1.5 pr-3 text-right">{d.events['room-created'] ?? 0}</td>
                      <td className="py-1.5 pr-3 text-right">{d.events['friends-match-started'] ?? 0}</td>
                      <td className="py-1.5 pr-3 text-right">{d.ratedMatches}</td>
                      <td className="py-1.5 pr-3 text-right">{d.newAccounts}</td>
                      <td className="py-1.5 text-right">{d.dailySolves}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted">Days are UTC. Visitors are counted once per day.</p>
          </section>

          <div className="grid gap-6 sm:grid-cols-2">
            <section className="flex flex-col gap-2">
              <h2 className="font-display text-xl font-extrabold">Where visitors came from</h2>
              <List rows={report.sources.map((s) => [s.source, s.visitors])} empty="No visitors yet." />
            </section>
            <section className="flex flex-col gap-2">
              <h2 className="font-display text-xl font-extrabold">Pages</h2>
              <List rows={report.pages.map((p) => [p.path, p.views])} empty="No page views yet." />
            </section>
          </div>

          <button
            type="button"
            className="self-start text-sm text-muted underline min-h-[44px]"
            onClick={() => {
              saveToken('');
              setReport(null);
              setDraft('');
            }}
          >
            Forget the token on this browser
          </button>
        </>
      )}

      <BackLink onHome={onHome} />
    </div>
  );
}

function List({ rows, empty }: { rows: [string, number][]; empty: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-line border-y border-ink text-sm">
      {rows.map(([label, n]) => (
        <li key={label} className="flex justify-between gap-3 py-1.5">
          <span className="truncate">{label}</span>
          <span className="font-semibold tabular-nums">{n.toLocaleString()}</span>
        </li>
      ))}
    </ul>
  );
}
