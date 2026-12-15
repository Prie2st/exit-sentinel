"use client";
import { useSectionLink } from "./use-section-link";
import { useState } from "react";
import { connections, type NodeData } from "@/lib/links";
import { shortAddr, usd } from "./ui";
export function Forensics({ mint }: { mint: string }) {
  useSectionLink("forensics");
  const [data, set] = useState<{ nodes: NodeData[]; trades: number | null }>();
  const [focus, select] = useState(0);
  const [busy, load] = useState(false);
  const [error, fail] = useState("");
  async function inspect() {
    load(true);
    fail("");
    try {
      const r = await fetch("/api/forensics?mint=" + mint);
      const d = await r.json();
      if (!r.ok || !d.nodes?.length) throw Error();
      set(d);
    } catch {
      fail("Holder data unavailable. Try again later.");
    } finally {
      load(false);
    }
  }
  const nodes = data?.nodes ?? [];
  const edges = connections(nodes);
  const node = nodes[focus];
  const point = (i: number) => ({
    x: 320 + 216 * Math.sin((2 * Math.PI * i) / nodes.length),
    y: 176 - 124 * Math.cos((2 * Math.PI * i) / nodes.length),
  });
  const linked = new Set(
    edges.filter((e) => e.direct || e.shared).flatMap((e) => [e.i, e.j]),
  );
  return (
    <section id="forensics" className="panel">
      <div className="lab-row">
        <h2>Wallet forensics</h2>
        <button
          className="lab-btn"
          onClick={() => (data ? set(undefined) : inspect())}
          disabled={busy}
        >
          {busy ? "Tracing…" : data ? "Close map" : "Explore links ↗"}
        </button>
      </div>
      <p>
        Explore the creator and up to five major holders. Shared senders and
        sales within five minutes are clues. Neither establishes common
        ownership.
      </p>
      {error && <p role="alert">{error}</p>}
      {data && node && (
        <>
          <div className="scope map">
            <svg
              viewBox="0 0 640 360"
              width="100%"
              role="img"
              aria-label="Holder map. Select a numbered wallet below."
            >
              {nodes.map((n, i) => (
                <line
                  key={n.address}
                  x1="320"
                  y1="176"
                  x2={point(i).x}
                  y2={point(i).y}
                  stroke="#777"
                  strokeDasharray="2 5"
                />
              ))}
              {edges.map((e) => (
                <line
                  key={e.i + "-" + e.j}
                  x1={point(e.i).x}
                  y1={point(e.i).y}
                  x2={point(e.j).x}
                  y2={point(e.j).y}
                  stroke={e.direct || e.shared ? "#ff621b" : "white"}
                  strokeWidth="3"
                />
              ))}
              <text x="320" y="181" fill="white" textAnchor="middle">
                Supply
              </text>
              {nodes.map((n, i) => (
                <g
                  key={i}
                  style={{ cursor: "pointer" }}
                  onClick={() => select(i)}
                  transform={`translate(${point(i).x} ${point(i).y})`}
                >
                  <circle r="26" fill={i === focus ? "#ff621b" : "white"} />
                  <text y="6" textAnchor="middle">
                    {i + 1}
                  </text>
                  <text y="45" fill="white" textAnchor="middle">
                    {n.creator ? "Creator · " : ""}
                    {n.pct === null ? "—" : n.pct.toFixed(2) + "%"}
                  </text>
                </g>
              ))}
            </svg>
            <p>Orange · SOL transfer link &nbsp; White · closely timed sales</p>
          </div>
          <p>
            {edges.length} observed pairs. Holders with SOL links account for{" "}
            {nodes
              .reduce((s, n, i) => s + (linked.has(i) ? (n.pct ?? 0) : 0), 0)
              .toFixed(2)}
            % of measured supply (known shares only). Sample of{" "}
            {data.trades ?? "unavailable"} main-pool trades and the last three
            transactions per address. {nodes.filter((n) => !n.funding).length}{" "}
            transfer histories unavailable.
          </p>
          <div className="segments">
            {nodes.map((n, i) => (
              <button
                key={i}
                aria-pressed={focus === i}
                onClick={() => select(i)}
              >
                {i + 1} · {n.creator ? "Creator" : shortAddr(n.address)}
              </button>
            ))}
          </div>
          <a href={"https://solscan.io/account/" + node.address}>
            {node.address} ↗
          </a>
          {edges
            .filter((e) => e.i === focus || e.j === focus)
            .map((e) => (
              <p key={e.i + "-" + e.j}>
                With wallet {(e.i === focus ? e.j : e.i) + 1} ·{" "}
                {e.shared && "Shared SOL sender " + shortAddr(e.shared) + " "}
                {e.direct && (
                  <a href={"https://solscan.io/tx/" + e.direct}>
                    Direct transfer ↗{" "}
                  </a>
                )}
                {e.sale && "Sales within 5 min"}
              </p>
            ))}
          <p>
            {node.funding
              ? node.funding.length + " incoming transfers"
              : "Transfer history unavailable"}{" "}
            ·{" "}
            {data.trades === null
              ? "Trades unavailable"
              : node.sales.length + " sales"}
          </p>
          {node.funding?.map((f, i) => (
            <div key={i}>
              <a href={"https://solscan.io/tx/" + f.tx}>
                SOL from {shortAddr(f.source)} ↗
              </a>
            </div>
          ))}
          {node.sales.length > 0 && (
            <details>
              <summary>Sale evidence</summary>
              {node.sales.map((s, i) => (
                <div key={i}>
                  <a href={"https://solscan.io/tx/" + s.tx}>
                    {s.at} · {usd(s.volumeUsd)} ↗
                  </a>
                </div>
              ))}
            </details>
          )}
        </>
      )}
    </section>
  );
}
