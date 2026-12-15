// /activity: the watcher's public log. Proof that the agent runs on its own:
// every run (when, which scheduler, how many wallets, what it sent) and the
// alerts it sent, by token and type only. No wallets or chats are ever shown.

import Link from "next/link";
import { ToolIntro, Metric } from "@/components/tools";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/ui";
import { listJson, scard, storeConfigured, type EventLog, type RunLog } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Activity · Outpost" };

const KIND: Record<EventLog["kind"], { label: string; cls: string }> = {
  risk: { label: "Risk alert", cls: "bg-danger-fill text-on-danger" },
  drop: { label: "Price drop", cls: "bg-warning-fill text-on-warning" },
  incoming: { label: "Arrival", cls: "bg-info-fill text-on-info" },
  digest: { label: "Digest", cls: "bg-surface-2 text-ink" },
  scout: { label: "Scout", cls: "bg-info-fill text-on-info" },
};

function ago(iso: string) {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}
const time = (iso: string) => new Date(iso).toISOString().slice(5, 16).replace("T", " ") + " UTC";

async function readActivity() {
  let runs: RunLog[] = [];
  let events: EventLog[] = [];
  let watchers = 0;
  let error: string | null = null;
  if (storeConfigured()) {
    try {
      [runs, events, watchers] = await Promise.all([listJson<RunLog>("runs", 300), listJson<EventLog>("events", 40), scard("subs")]);
    } catch {
      error = "Couldn't read the activity log right now.";
    }
  } else {
    error = "Alerts aren't set up on this deployment, so there's no activity to show.";
  }

  const dayAgo = Date.now() - 86400_000;
  const day = runs.filter((r) => Date.parse(r.at) >= dayAgo);
  const sent24 = day.reduce((s, r) => s + r.alerts + r.drops + r.incoming, 0);
  const avgMs = day.length ? Math.round(day.reduce((s, r) => s + r.ms, 0) / day.length) : null;
  const last = runs[0];
  return { runs, events, watchers, error, day, sent24, avgMs, last };
}

export default async function ActivityPage() {
  const { runs, events, watchers, error, day, sent24, avgMs, last } = await readActivity();

  return (
    <>
      <SiteHeader active="activity" />
      <main className="workspace activity">
        <ToolIntro tool="activity" title={<>Watcher <br />activity</>}
          description="Every 10 minutes, Outpost checks watched wallets. See when each check ran and what it sent. Wallet addresses and chats stay private."
          compact={!error}>
          <a className="action secondary" href="/activity">Refresh log ↻</a>
        </ToolIntro>
        <Link className="lab-btn" href="/performance">See agent performance →</Link>
        {error ? (
          <div className="unavailable" role="status">
            <div><h2>Activity unavailable</h2><p>{error}</p></div>
            <Link className="action" href="/">Scan a wallet →</Link>
          </div>
        ) : (
          <>
            <section className="metrics">
              <Metric label="Last run" value={last ? ago(last.at) : "never"} note={last ? `via ${last.source}` : undefined} />
              <Metric label="Runs in 24 hours" value={String(day.length)} note="expected about 144" />
              <Metric label="Messages sent, 24h" value={String(sent24)} note={`to ${watchers} chat${watchers === 1 ? "" : "s"} watching`} />
              <Metric label="Average run" value={avgMs !== null ? `${(avgMs / 1000).toFixed(1)}s` : "–"} note="scan + on-chain checks" />
            </section>

            <section className="report log-grid">
              <div>
                <h2 className="text-[17px] font-semibold text-ink-strong">Recent runs</h2>
                <div className="log-table">
                  <table className="num w-full text-[13px]">
                    <thead className="bg-surface text-left text-ink-subtle">
                      <tr>
                        <th className="px-3 py-2 font-medium">When</th>
                        <th className="px-3 py-2 font-medium">Trigger</th>
                        <th className="px-3 py-2 text-right font-medium">Wallets</th>
                        <th className="px-3 py-2 text-right font-medium">Sent</th>
                        <th className="hidden px-3 py-2 text-right font-medium sm:table-cell">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-hairline">
                      {runs.slice(0, 25).map((r) => (
                        <tr key={r.at}>
                          <td className="whitespace-nowrap px-3 py-2 text-ink">{time(r.at)}</td>
                          <td className="px-3 py-2 text-ink-subtle">{r.source}</td>
                          <td className="px-3 py-2 text-right text-ink">
                            {r.wallets}
                            {r.tokens ? <span className="text-ink-subtle"> + {r.tokens} tok</span> : null}
                          </td>
                          <td className="px-3 py-2 text-right text-ink">
                            {r.alerts + r.drops + r.incoming}
                            {r.errors ? <span className="ml-1 text-danger">({r.errors} err)</span> : null}
                          </td>
                          <td className="hidden px-3 py-2 text-right text-ink-subtle sm:table-cell">{(r.ms / 1000).toFixed(1)}s</td>
                        </tr>
                      ))}
                      {!runs.length && (
                        <tr>
                          <td colSpan={5} className="px-3 py-6 text-center text-ink-subtle">
                            No runs logged yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h2 className="text-[17px] font-semibold text-ink-strong">Recent messages</h2>
                <ul className="mt-3 divide-y divide-hairline rounded-lg border border-hairline">
                  {events.slice(0, 25).map((e, i) => (
                    <li key={e.at + i} className="flex items-start gap-3 px-3 py-2.5 text-[13px]">
                      <span className={`mt-0.5 inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[12px] font-medium ${KIND[e.kind].cls}`}>{KIND[e.kind].label}</span>
                      <span className="min-w-0 flex-1 text-ink">
                        {e.token ? <b className="font-medium text-ink-strong">{e.token}</b> : null}
                        {e.token ? ": " : null}
                        {e.detail}
                      </span>
                      <span className="num shrink-0 text-ink-subtle">{ago(e.at)}</span>
                    </li>
                  ))}
                  {!events.length && <li className="px-3 py-6 text-center text-[13px] text-ink-subtle">Nothing sent yet: no watched wallet has needed an alert.</li>}
                </ul>
              </div>
            </section>
          </>
        )}
      </main>
      <SiteFooter />
    </>
  );
}
