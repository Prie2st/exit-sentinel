"use client";
import { useEffect, useState } from "react";
import type { radar } from "@/lib/radar";
import type { ScoutBrief } from "@/lib/scout";
import { Lab, Stats } from "@/components/lab";
import { BOT, usd } from "@/components/ui";
import { Arrow } from "@/components/arrow";
import Link from "next/link";
type Rows = Awaited<ReturnType<typeof radar>>;
export default function Radar() {
  const [rows, update] = useState<Rows | null>(null);
  const [brief, show] = useState<ScoutBrief | null>(null);
  const [failed, error] = useState<string[]>([]);
  const [tab, choose] = useState("All pools");
  const [selected, highlight] = useState<string | null>(null);
  const focus = rows?.find(r => r.mint === selected);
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
      title={<>Market <br />radar</>}
      actions={<>
        <a className="action" href="#pools">Explore pools <Arrow down /></a>
        <button className="action secondary" onClick={() => {
          update(null);
          show(null);
          error([]);
          highlight(null);
          reload(id + 1);
        }}>Refresh ↻</button>
      </>}
      active="radar"
      description="Spot creator sales, liquidity changes and sell pressure in Solana pools opened in the last 24 hours."
    >
      <section className="scope radar-scope">
        <div className="lab-row">
          <h2>New pool activity</h2>
          <small>{rows?.[0] ? "Updated " + new Date(rows[0].at).toLocaleTimeString() : "Solana"} · CoinGecko</small>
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
                onPointerEnter={() => highlight(r.mint)}
                onPointerLeave={() => highlight(null)}
                onFocus={() => highlight(r.mint)}
                onBlur={() => highlight(null)}
                aria-label={r.symbol + " · " + r.pool.priceChange.h1 + "% in one hour"}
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
                <b>{r.symbol}</b>
              </Link>
            ))}
          </div>
        )}
        <p className="radar-readout">{focus
          ? `${focus.symbol} · ${focus.pool.priceChange.h1.toFixed(2)}% in 1h · ${usd(focus.pool.reserveUsd)} liquidity`
          : "1h change · orange down, white up · bars capped at 100%"}</p>
      </section>
      {failed.length > 0 && (
        <p role="alert">
          Could not load {failed.join(" and ")}. Check the data connection and
          refresh.
        </p>
      )}
      <section className="panel" id="pools">
        <h2>Pool signals</h2>
        <div className="risk-filters" role="group" aria-label="Filter by pool signal">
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
        <details className="lab-note"><summary>How signals are measured</summary><p>
          Top 10 new pools above $10k liquidity. Sales use up to 300 recent
          trades. Reserve loss ≥15%, rising holders with rising reserves, and
          rebounds from −10% to nonnegative hourly moves need a previous
          observation. A dash means unavailable.
        </p></details>
        {!rows && !failed.includes("radar")
          ? "Scanning pools…"
          : filtered?.length === 0
            ? "No observed matches for this filter."
            : filtered?.map((r) => (
                <div className="lab-row signal-line" key={r.mint}>
                  <div>
                    <Link href={"/token?mint=" + r.mint}>{r.symbol} <Arrow /></Link>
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
                        {usd(r.sold ?? 0)} sold <Arrow />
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
                  <a href={`https://t.me/${BOT}?start=t_${r.mint}`}>Watch <Arrow /></a>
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
                  <Link href={"/token?mint=" + t.mint}>{t.symbol} <Arrow /></Link>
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
