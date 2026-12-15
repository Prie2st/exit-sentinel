"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import history from "./history.json";
import { Lab, Stats } from "@/components/lab";
import { simulate } from "@/lib/replay";
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const money = (v: number) =>
  v.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
function Parameter({
  label,
  value,
  update,
  min,
  max,
}: {
  label: string;
  value: number;
  update: (n: number) => void;
  min: number;
  max: number;
}) {
  const [draft, setDraft] = useState(String(value));
  return (
    <label>
      {label}
      <input
        type="number"
        min={min}
        max={max}
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = e.target.valueAsNumber;
          if (Number.isFinite(n) && n >= min && n <= max) update(n);
        }}
        onBlur={() => setDraft(String(value))}
      />
    </label>
  );
}
export default function Replay() {
  const [which, pick] = useState(0);
  const [threshold, change] = useState(20);
  const [amount, size] = useState(1000);
  const [fee, cost] = useState(3);
  const [play, start] = useState(false);
  const { days, symbol, mint, checkedAt } = history[which];
  const last = days.length - 1;
  const [index, seek] = useState(history[0].days.length - 1);
  const frames = simulate(days, threshold, amount, fee);
  const f = frames[index];
  const top = Math.max(...days.map((d) => d.close));
  const bottom = Math.min(...days.map((d) => d.close));
  const maxVolume = Math.max(...days.map((d) => d.volume), 1);
  const x = (i: number) => 16 + (968 * i) / last;
  const y = (i: number) =>
    24 + (210 * (top - days[i].close)) / (top - bottom || 1);
  const line = days
    .slice(0, index + 1)
    .map((_, i) => x(i) + "," + y(i))
    .join(" ");
  useEffect(() => {
    if (!play) return;
    const id = setTimeout(() => {
      if (index >= last) start(false);
      else seek(index + 1);
    }, 460);
    return () => clearTimeout(id);
  }, [play, index, last]);
  return (
    <Lab
      active="replay"
      title="Outpost Replay"
      description="Rewind a real market move. Choose your warning threshold and see what a hypothetical exit would have changed."
    >
      <section className="scope">
        <div className="lab-row">
          <div className="segments">
            {history.map((h, i) => (
              <button
                key={h.mint}
                aria-pressed={which === i}
                onClick={() => {
                  pick(i);
                  seek(h.days.length - 1);
                  start(false);
                }}
              >
                {h.symbol}
              </button>
            ))}
          </div>
          <small>Reconstruction · Daily / UTC</small>
        </div>
        <div className="lab-row">
          <div>
            <small>
              {day(f.t)} · {symbol}
            </small>
            <h2>{money(f.hold)}</h2>
          </div>
          <div>
            <small>Below trailing high</small>
            <h2>−{f.loss.toFixed(1)}%</h2>
          </div>
        </div>
        <svg
          viewBox="0 0 1000 310"
          role="img"
          aria-label={`${symbol} price history through ${day(f.t)}`}
          style={{ cursor: "crosshair", width: "100%" }}
          onClick={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            seek(
              Math.min(
                last,
                Math.max(
                  0,
                  Math.round(
                    ((((e.clientX - b.left) / b.width) * 1000 - 16) / 968) *
                      last,
                  ),
                ),
              ),
            );
            start(false);
          }}
        >
          <defs>
            <pattern
              id="dots"
              width="7"
              height="7"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="3" cy="3" r="1.7" fill="#ff681f" />
            </pattern>
            <linearGradient id="fade" x2="0" y2="1">
              <stop stopColor="white" />
              <stop offset="1" stopColor="#171613" />
            </linearGradient>
            <mask id="m">
              <rect width="1000" height="310" fill="url(#fade)" />
            </mask>
          </defs>
          {[25, 95, 165, 235].map((v) => (
            <path
              key={v}
              d={`M16 ${v}H984`}
              stroke="#41403e"
              strokeDasharray="4 8"
            />
          ))}
          <polygon
            points={`16,246 ${line} ${x(index)},246`}
            fill="url(#dots)"
            mask="url(#m)"
          />
          <polyline
            points={line}
            fill="none"
            stroke="#ff702e"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          {days.slice(0, index + 1).map((d, i) => (
            <rect
              key={d.t}
              x={x(i) - 4}
              y={302 - (46 * d.volume) / maxVolume}
              width={8}
              height={(46 * d.volume) / maxVolume}
              fill="#aaa69c"
            />
          ))}
          {f.first >= 0 && (
            <g>
              <path
                d={`M${x(f.first)} 10V305`}
                stroke="#ffab36"
                strokeWidth="2"
                strokeDasharray="5 5"
              />
              <circle cx={x(f.first)} cy={y(f.first)} r="8" fill="#ffab36" />
            </g>
          )}
          <path d={`M${x(index)} 10V305`} stroke="#fff" />
          <circle cx={x(index)} cy={y(index)} r="7" fill="white" />
        </svg>
        <div className="lab-row">
          <button
            className="lab-btn"
            onClick={() => {
              if (index === last) seek(0);
              start(!play);
            }}
          >
            {play ? "Ⅱ Pause" : index === last ? "↻ Replay" : "▶ Play"}
          </button>
          <input
            type="range"
            aria-label="Trading day"
            min="0"
            max={last}
            value={index}
            onChange={(e) => {
              start(false);
              seek(+e.target.value);
            }}
          />
          <small>
            {index + 1} / {days.length}
          </small>
        </div>
        <p>
          {f.first < 0
            ? "Watching · No threshold crossed yet."
            : `Warning on ${day(days[f.first].t)} · ${frames[f.first].loss.toFixed(1)}% below the high. ${f.exit === null ? "Waiting for the next close." : "Modelled exit on " + day(days[f.first + 1].t) + "."}`}{" "}
          Volume {money(f.volume)}.
        </p>
      </section>
      <section className="panel">
        <h2>Compare outcomes</h2>
        <div className="lab-grid">
          <Parameter
            label="Starting USD"
            value={amount}
            update={size}
            min={1}
            max={1000000}
          />
          <Parameter
            label="Alert at loss (%)"
            value={threshold}
            update={change}
            min={1}
            max={95}
          />
          <Parameter
            label="Assumed cost (%)"
            value={fee}
            update={cost}
            min={0}
            max={100}
          />
        </div>
        <Stats
          items={[
            ["If held", money(f.hold)],
            ["After exit", f.exit === null ? "—" : money(f.exit)],
            ["Difference", f.exit === null ? "—" : money(f.exit - f.hold)],
          ]}
        />
        <p>
          CoinGecko daily closes from {day(days[0].t)}, archived{" "}
          {checkedAt.slice(0, 10)}. Bars show USD volume. This price-only
          scenario assumes a fill at the next daily close less your cost. Actual
          liquidity, fills and intraday signals are unknown. No live alert or
          trade occurred here.{" "}
          <Link href={"/token?mint=" + mint}>Check {symbol} now ↗</Link>
        </p>
      </section>
    </Lab>
  );
}
