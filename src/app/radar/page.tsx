"use client";
import { useEffect, useState } from "react";
import type { radar } from "@/lib/radar";
import type { ScoutBrief } from "@/lib/scout";
import { Lab, Stats } from "@/components/lab";
import { BOT, usd } from "@/components/ui";
import Link from "next/link";
type Rows = Awaited<ReturnType<typeof radar>>;
export default function Radar() {
  const [rows, update] = useState<Rows | null>(null);
  const [brief, show] = useState<ScoutBrief | null>(null);
  const [failed, error] = useState<string[]>([]);
  const [tab, choose] = useState("All pools");
  const [id, reload] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    for (const key of ["radar", "scout"])
      fetch("/api/" + key, { signal: c.signal })
        .then((r) => {
          if (!r.ok) throw Error();
          return r.json();
        })
        .then((data) => (key === "radar" ? update(data) : show(data)))
        .catch(() => {
          if (!c.signal.aborted) error((a) => [...a, key]);
        });
    return () => c.abort();
  }, [id]);
  const filtered = rows?.filter(
    (r) => tab === "All pools" || r.labels.includes(tab),
  );
  return (
    <Lab
      title="Market radar"
      active="radar"
      description="Follow high-volume Solana pools opened in the last 24 hours. Spot creator sales, falling reserves and shifts in trading pressure."
    >
      <div className="scope">
        <div className="lab-row">
          <div>
            <small>Solana / CoinGecko</small>
            <h2>New pool activity</h2>
          </div>
          <button
            className="lab-btn"
            onClick={() => {
              update(null);
              show(null);
              error([]);
              reload(id + 1);
            }}
          >
            Refresh ↻
          </button>
        </div>
        <Stats
          items={[
            ["Pools", rows?.length ?? "—"],
            [
              "More sellers",
              rows?.filter((r) => r.labels.includes("Sell pressure")).length ??
                "—",
            ],
            ["Screened", brief?.screened ?? "—"],
            ["Scout picks", brief?.passed.length ?? "—"],
          ]}
        />
        {rows && (
          <div className="pressure">
            {rows.map((r) => (
              <Link
                key={r.mint}
                href={"/token?mint=" + r.mint}
                title={r.symbol + " · " + r.pool.priceChange.h1 + "%"}
              >
                <span
                  style={{
                    height:
                      Math.max(
                        8,
                        Math.min(100, Math.abs(r.pool.priceChange.h1)),
                      ) + "%",
                    backgroundColor:
                      r.pool.priceChange.h1 < 0 ? "#ff621b" : "#eee",
                  }}
                />
                {r.symbol}
              </Link>
            ))}
          </div>
        )}
        <p>
          {rows?.[0] &&
            "Updated " + new Date(rows[0].at).toLocaleString() + " · "}
          1h change · orange down, white up · bars capped at 100%
        </p>
      </div>
      {failed.length > 0 && (
        <p role="alert">
          Could not load {failed.join(" and ")}. Check the data connection and
          refresh.
        </p>
      )}
      <section className="panel">
        <h2>Pool signals</h2>
        <div className="segments">
          {[
            "All pools",
            "Creator sales",
            "Liquidity loss",
            "Accumulation",
            "Recovery",
            "Sell pressure",
          ].map((k) => (
            <button key={k} aria-pressed={k === tab} onClick={() => choose(k)}>
              {k}
            </button>
          ))}
        </div>
        <p>
          Top 10 new pools above $10k liquidity. Sales use up to 300 recent
          trades. Reserve loss ≥15%, rising holders with rising reserves, and
          rebounds from −10% to nonnegative hourly moves need a previous
          observation. A dash means unavailable.
        </p>
        {!rows && !failed.includes("radar")
          ? "Scanning pools…"
          : filtered?.length === 0
            ? "No observed matches for this filter."
            : filtered?.map((r) => (
                <div className="lab-row signal-line" key={r.mint}>
                  <div>
                    <Link href={"/token?mint=" + r.mint}>{r.symbol} ↗</Link>
                    <small>{r.labels.join(" · ") || "New launch"}</small>
                  </div>
                  <div>
                    {r.pool.priceChange.h1.toFixed(1)}% ·{" "}
                    {usd(r.pool.reserveUsd)} liquidity
                    <small>
                      Buyers {r.pool.tx.h1.buyers} / sellers{" "}
                      {r.pool.tx.h1.sellers} · 1h
                    </small>
                  </div>
                  <div>
                    Creator{" "}
                    {r.tx ? (
                      <a href={"https://solscan.io/tx/" + r.tx}>
                        {usd(r.sold ?? 0)} sold ↗
                      </a>
                    ) : r.sold === null ? (
                      "—"
                    ) : (
                      "$0 observed"
                    )}
                    <small>
                      Reserves{" "}
                      {r.delta == null ? "—" : r.delta.toFixed(1) + "%"} ·
                      holders {r.gain ?? "—"}
                      {r.previous
                        ? " vs " + new Date(r.previous).toLocaleTimeString()
                        : ""}
                    </small>
                  </div>
                  <a href={`https://t.me/${BOT}?start=t_${r.mint}`}>Watch ↗</a>
                </div>
              ))}
      </section>
      <section className="panel">
        <h2>Scout shortlist</h2>
        <p>
          Hourly screening for volume, ownership, liquidity and selling
          activity. Passing these checks never guarantees safety.
        </p>
        {!brief && !failed.includes("scout")
          ? "Screening new launches…"
          : brief?.passed.length === 0
            ? "No pools passed this screen."
            : brief?.passed.map((t) => (
                <div className="signal-line" key={t.mint}>
                  <Link href={"/token?mint=" + t.mint}>{t.symbol} ↗</Link>
                  <p>{t.why}</p>
                </div>
              ))}
        {brief && (
          <p>
            Excluded ·{" "}
            {brief.dropped
              .map((d) => d.reason + " (" + d.count + ")")
              .join(" · ") || "None"}
          </p>
        )}
      </section>
    </Lab>
  );
}
