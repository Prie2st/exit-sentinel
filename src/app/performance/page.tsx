import { readCalls, storeConfigured } from "@/lib/store";
import { hour, scores, windows, type Call } from "@/lib/outcomes";
import { Lab, Stats } from "@/components/lab";
import Link from "next/link";
export const dynamic = "force-dynamic";
const pct = (v: number | null) => (v == null ? "—" : v.toFixed(1) + "%");
export default async function Performance() {
  let rows: Call[] = [];
  let error = "";
  try {
    if (storeConfigured()) rows = (await readCalls()).map((x) => x.call);
    else
      error = "Connect the watcher’s Redis store to start tracking outcomes.";
  } catch {
    error = "The measurement archive is temporarily unavailable.";
  }
  const warnings = rows.filter((c) => c.kind === "risk" && c.action !== "hold");
  const s = scores(warnings);
  const groups: [string, Call[]][] = [
    ["Risk warnings", warnings],
    ["Exit", warnings.filter((c) => c.action === "exit")],
    ["Watch", warnings.filter((c) => c.action === "watch")],
    ["Price drop only", rows.filter((c) => c.kind === "drop")],
  ];
  return (
    <Lab
      active="performance"
      title="Agent performance"
      description="What happened after each warning? Follow actual alerts through the next 24 hours, including calls the market proved wrong."
    >
      <Stats
        items={[
          ["Risk warnings", warnings.length],
          ["Scored at 24h", s.n],
          ["Down 10% or more", pct(s.rate)],
          ["Mean worst move", pct(s.meanWorst)],
        ]}
      />
      <section className="panel">
        <h2>Warning outcomes</h2>
        <p>
          We count a hit when the first price sampled 24–24½ hours after a
          warning is at least 10% below the alert price. All other scored
          warnings count as misses.
        </p>
        {error && <p role="alert">{error}</p>}
        <div className="scroll-data">
          <table>
            <thead>
              <tr>
                {[
                  "Signal",
                  "Hits / scored",
                  "Hit rate",
                  "Miss rate",
                  "Time to −10%",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map(([name, list]) => {
                const g = scores(list);
                return (
                  <tr key={name}>
                    <td>{name}</td>
                    <td>
                      {g.hits} / {g.n}
                    </td>
                    <td>{pct(g.rate)}</td>
                    <td>{pct(g.rate === null ? null : 100 - g.rate)}</td>
                    <td>{g.lead === null ? "—" : g.lead.toFixed(1) + "h"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p>
          Time to −10% averages first observed falls within 24h. Worst move uses
          sampled prices. Price-only alerts are a comparison group with user-set
          thresholds, not a controlled experiment.
        </p>
      </section>
      <section className="panel">
        <h2>Decision history</h2>
        <p>
          Up to 500 recent calls, one per mint, trigger type and UTC hour.
          Missing prices are excluded from scores.{" "}
          <Link href="/activity">View watcher log ↗</Link>
        </p>
        {!rows.length ? (
          <div className="empty-lab">
            No measured calls yet. The next delivered warning will start a
            record. <Link href="/replay">Explore historical data →</Link>
          </div>
        ) : (
          <div className="scroll-data">
            <table>
              <thead>
                <tr>
                  <th>Token · UTC</th>
                  <th>Call</th>
                  <th>Initial price</th>
                  {windows.map((h) => (
                    <th key={h}>{h}h</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.mint + c.at + c.kind}>
                    <td>
                      <Link href={"/token?mint=" + c.mint}>{c.symbol} ↗</Link>
                      <small>
                        {new Date(c.at)
                          .toISOString()
                          .slice(0, 16)
                          .replace("T", " ")}
                      </small>
                    </td>
                    <td>
                      {c.action} · {c.by}
                      <small>{c.signal}</small>
                    </td>
                    <td>{c.price ? "$" + c.price.toPrecision(4) : "—"}</td>
                    {windows.map((h) => (
                      <td key={h}>
                        {c.samples[h]
                          ? pct(c.samples[h].change)
                          : !c.price || Date.now() > c.at + (h + 0.5) * hour
                            ? "No data"
                            : "Pending"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </Lab>
  );
}
