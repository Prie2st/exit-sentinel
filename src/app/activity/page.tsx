// /activity: the watcher's public log. Proof that the agent runs on its own:
// every run (when, which scheduler, how many wallets, what it sent) and the
// alerts it sent, by token and type only. No wallets or chats are ever shown.

import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/ui";
import { listJson, scard, storeConfigured, type EventLog, type RunLog } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Activity · Exit Sentinel" };

const KIND: Record<EventLog["kind"], { label: string; cls: string }> = {
  risk: { label: "Risk alert", cls: "bg-danger-fill text-on-danger" },
  drop: { label: "Price drop", cls: "bg-warning-fill text-on-warning" },
  incoming: { label: "Arrival", cls: "bg-info-fill text-on-info" },
  digest: { label: "Digest", cls: "bg-surface-2 text-ink" },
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
      <main className="mx-auto w-full max-w-[1120px] px-4 sm:px-6">
        <section className="pt-12 sm:pt-16">
          <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink-strong sm:text-[40px]">The watcher&apos;s log</h1>
          <p className="mt-3 max-w-[640px] text-[15px] leading-6 text-ink-subtle">
            Exit Sentinel checks every watched wallet on its own, every 10 minutes. Each run is recorded here: when it ran, what triggered it and what it sent.
            Wallets and chats are never shown.
          </p>
        </section>

        {error ? (
          <p className="mt-8 rounded-lg bg-surface-2 px-4 py-3 text-[14px] text-ink">{error}</p>
        ) : (
          <>
            <section className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat k="Last run" v={last ? ago(last.at) : "never"} sub={last ? `via ${last.source}` : undefined} />
              <Stat k="Runs in 24 hours" v={String(day.length)} sub="expected about 144" />
              <Stat k="Messages sent, 24h" v={String(sent24)} sub={`to ${watchers} chat${watchers === 1 ? "" : "s"} watching`} />
              <Stat k="Average run" v={avgMs !== null ? `${(avgMs / 1000).toFixed(1)}s` : "–"} sub="scan + on-chain checks" />
            </section>

            <section className="mt-10 grid gap-8 lg:grid-cols-[1fr_1fr]">
              <div>
                <h2 className="text-[17px] font-semibold text-ink-strong">Recent runs</h2>
                <div className="mt-3 overflow-hidden rounded-lg border border-hairline">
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
                      <span className={`mt-0.5 inline-flex h-5 shrink-0 items-center rounded-sm px-2 text-[12px] font-medium ${KIND[e.kind].cls}`}>{KIND[e.kind].label}</span>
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

function Stat({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-hairline px-4 py-3">
      <p className="text-[12px] text-ink-subtle">{k}</p>
      <p className="num mt-1 text-[22px] font-semibold tracking-[-0.01em] text-ink-strong">{v}</p>
      {sub && <p className="mt-0.5 text-[12px] text-ink-subtle">{sub}</p>}
    </div>
  );
}
