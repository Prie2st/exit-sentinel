"use client";
import { useSectionLink } from "./use-section-link";
import { useState } from "react";
import { presets, type Policy } from "@/lib/policy";
import { BOT } from "./ui";
export function PolicyEditor() {
  useSectionLink("policy");
  const [p, set] = useState<Policy>(presets.balanced);
  const fields = [
    ["drop", "Price drop from high (%)", 5, 90],
    ["liquidity", "Liquidity loss per scan (%)", 5, 90],
    ["creator", "Creator sales in 24h ($)", 1, 10000000],
    ["cost", "Exit cost (%)", 1, 90],
  ] as const;
  const valid = fields.every(
    ([key, , min, max]) =>
      Number.isInteger(p[key]) && p[key] >= min && p[key] <= max,
  );
  return (
    <section id="policy" className="panel">
      <h2>Protection policy</h2>
      <p>
        Choose extra triggers for all watched wallets and tokens in your
        Telegram chat. The exit cost check rotates through one scanned holding
        per wallet on each run. Standard token risk checks stay on.
      </p>
      <div className="segments">
        {Object.entries(presets).map(([name, v]) => (
          <button
            key={name}
            aria-pressed={fields.every(([k]) => p[k] === v[k])}
            onClick={() => set(v)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="lab-grid">
        {fields.map(([key, label, min, max]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              min={min}
              max={max}
              value={p[key] || ""}
              onChange={(e) => set({ ...p, [key]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      {valid ? (
        <a
          className="lab-btn"
          href={`https://t.me/${BOT}?start=policy_${p.drop}_${p.liquidity}_${p.creator}_${p.cost}`}
          target="_blank"
          rel="noreferrer"
        >
          Review in Telegram ↗
        </a>
      ) : (
        <p role="alert">
          Use whole numbers, 5–90% for drops, 1–90% for costs and $1–10,000,000
          for sales.
        </p>
      )}
      <p>
        Press Start, then confirm in the bot. Send /policy to review saved
        settings. Outpost never signs a trade.
      </p>
    </section>
  );
}
