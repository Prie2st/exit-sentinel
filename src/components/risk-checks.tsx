"use client";

import { useRef, useState } from "react";
import { SignalArt } from "./signal-art";

const checks = [
  {
    label: "Creator sales",
    title: "Is the creator selling?",
    text: "We follow the wallet that launched the token. When the creator sells, you can open the transactions and see how much they sold and when.",
    rule: "We flag sales totaling $500 or more in 72 hours.",
  },
  {
    label: "Holders",
    title: "Are holders leaving?",
    text: "We compare today’s holder count with yesterday’s. A decline tells you fewer wallets hold the token, even if the price hasn’t moved yet.",
    rule: "We flag a drop of 2% or more in 24 hours.",
  },
  {
    label: "Liquidity",
    title: "Can liquidity disappear?",
    text: "We check how much liquidity is locked in the main trading pool. If the people who funded it can withdraw their share, you may struggle to find a buyer.",
    rule: "We flag pools under 30 days old with less than 50% locked.",
  },
  {
    label: "Supply",
    title: "Who controls the supply?",
    text: "We add up the shares held by the ten largest wallets, excluding known liquidity pools. When a few wallets hold most of the tokens, a single sale can move the price.",
    rule: "We flag the token if those wallets own at least 50% of the supply.",
  },
  {
    label: "Sell pressure",
    title: "Are sellers taking over?",
    text: "We count the wallets buying and selling in the main pool over the past hour. We also look for sharp price drops that can make an exit more expensive.",
    rule: "We flag at least 10 sellers when they outnumber buyers two to one or more.",
  },
  {
    label: "Exit risk",
    title: "Can you sell your tokens?",
    text: "We compare your position with available liquidity and check for frozen accounts and transfer restrictions. Before you sign an exit, we simulate the sale on Solana.",
    rule: "We flag positions worth at least 2% of one side of all pools combined.",
  },
];

export function RiskChecks() {
  const [selected, select] = useState(0);
  const [paused, pause] = useState(false);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <section id="how" aria-labelledby="checks-title" data-paused={paused}>
      <div className="checks-heading">
        <h2 id="checks-title">What we check <br />for every token <span className="whitespace-nowrap">you hold</span></h2>
        <button className="motion-control" onClick={() => pause(!paused)}
          aria-label={paused ? "Play illustrations" : "Pause illustrations"}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
            <path d={paused ? "M4 2L14 8 4 14Z" : "M3 2h3v12H3zM10 2h3v12h-3z"} />
          </svg>
        </button>
      </div>
      <div role="tablist" aria-label="Token risk checks" className="check-tabs">
        {checks.map(({ label }, i) => (
          <button key={label} role="tab" id={`check-${i}`} aria-controls={`panel-${i}`}
            aria-selected={i === selected} tabIndex={i === selected ? 0 : -1}
            ref={el => { tabs.current[i] = el; }}
            onClick={() => select(i)}
            onKeyDown={e => {
              const n = checks.length;
              const targets: Record<string, number> = {
                ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1,
              };
              const target = targets[e.key];
              if (target === undefined) return;
              e.preventDefault();
              select(target);
              tabs.current[target]?.focus();
            }}>
            {label}
          </button>
        ))}
      </div>
      {checks.map((check, i) => (
        <div key={check.label} role="tabpanel" tabIndex={0} id={`panel-${i}`}
          aria-labelledby={`check-${i}`} hidden={i !== selected}>
          {i === selected && (
            <div className="check-layout">
              <div className="check-text">
                <h3>{check.title}</h3>
                <p>{check.text}</p>
                <div className="check-rule">
                  {check.rule}
                </div>
              </div>
              <SignalArt index={i} paused={paused} />
            </div>
          )}
        </div>
      ))}
      <div className="check-note">
        <p>Based on CoinGecko and Solana data. Risk signals can’t predict future prices.</p>
        <a href="#scan" onClick={event => {
          event.preventDefault();
          window.history.replaceState(null, "", "#scan");
          document.getElementById("wallet")?.focus({ preventScroll: true });
          document.getElementById("scan")?.scrollIntoView();
        }}>Scan a wallet <span aria-hidden>↑</span></a>
      </div>
    </section>
  );
}
