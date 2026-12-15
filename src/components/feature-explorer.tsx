"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FeatureArt, type Scene } from "./feature-art";
import { Arrow } from "./arrow";

const token = "/token?mint=B34nXKzCgsJb9ChLuSHPRpXLE3WFSWyeT8Cqkzzmpump";
const features = [
  {
    id: "radar",
    title: "Market radar",
    href: "/radar",
    action: "Explore new pools",
    copy: "Spot creator sales, falling liquidity and sell pressure in Solana pools that opened in the last 24 hours.",
  },
  {
    id: "replay",
    title: "Outpost Replay",
    href: "/replay",
    action: "Replay FIONA",
    copy: "Rewind FIONA or BONK. Set a warning threshold and compare a hypothetical exit with holding through the move.",
  },
  {
    id: "exit",
    title: "Exit intelligence",
    href: "#scan",
    action: "Scan a wallet",
    copy: "How much could you actually get out? Scan a wallet, then compare Jupiter quotes for different sale sizes against market prices.",
  },
  {
    id: "forensics",
    title: "Wallet forensics",
    href: token + "#forensics",
    action: "Explore FIONA’s wallets",
    copy: "Trace transfers between major holders and look for sales minutes apart. Open the transactions to judge the evidence yourself.",
  },
  {
    id: "policy",
    title: "Protection policies",
    href: "/alerts#policy",
    action: "Set alert thresholds",
    copy: "Choose when Telegram should alert you about creator sales, shrinking liquidity, price drops and the cost of selling.",
  },
  {
    id: "performance",
    title: "Agent performance",
    href: "/performance",
    action: "View outcomes",
    copy: "See what happened 1, 6 and 24 hours after real alerts. Compare hits and misses with simple price warnings.",
  },
  {
    id: "report",
    title: "Shareable reports",
    href: token + "#share",
    action: "Open a sample report",
    copy: "Send a live token link or export a PNG or PDF with a QR code. Your wallet address and chat details stay private.",
  },
] satisfies {
  id: Scene;
  title: string;
  href: string;
  action: string;
  copy: string;
}[];

export function FeatureExplorer({ hasResults }: { hasResults: boolean }) {
  const [current, select] = useState(0);
  const [paused, pause] = useState(false);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const feature = features[current];
  const exit = feature.id === "exit";
  const panel = useRef<HTMLDivElement>(null);
  const hover = useRef<number | undefined>(undefined);
  function cancelHover() {
    window.clearTimeout(hover.current);
    hover.current = undefined;
  }
  useEffect(() => cancelHover, []);

  function activate(index: number) {
    cancelHover();
    select(index);
    if (matchMedia("(max-width: 760px)").matches) {
      requestAnimationFrame(() =>
        buttons.current[index]?.scrollIntoView({ block: "start" }),
      );
    }
  }
  return (
    <section id="explore" aria-labelledby="explore-title" data-paused={paused}>
      <div className="checks-heading">
        <h2 id="explore-title">
          Explore Outpost<span>.</span>
        </h2>
        <button
          className="motion-control"
          onClick={() => pause(!paused)}
          aria-label={
            paused ? "Play feature animations" : "Pause feature animations"
          }
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="currentColor"
            aria-hidden
          >
            <path
              d={paused ? "M4 2L14 8 4 14Z" : "M3 2h3v12H3zM10 2h3v12h-3z"}
            />
          </svg>
        </button>
      </div>
      <div className="feature-grid">
        {features.map(({ id, title }, i) => (
          <button
            key={id}
            id={"feature-" + id}
            className="feature-choice"
            type="button"
            ref={(el) => {
              buttons.current[i] = el;
            }}
            style={{ order: i * 2 }}
            tabIndex={i === current ? 0 : -1}
            aria-pressed={i === current}
            aria-controls="feature-preview"
            onPointerLeave={cancelHover}
            onPointerMove={(e) => {
              // Let the pointer cross adjacent rows on its way to the link.
              if (
                hover.current === undefined &&
                current !== i &&
                e.pointerType === "mouse" &&
                matchMedia("(min-width: 761px)").matches &&
                !panel.current?.querySelector(":focus-visible")
              )
                hover.current = window.setTimeout(() => {
                  hover.current = undefined;
                  select(i);
                }, 140);
            }}
            onFocus={(e) => {
              if (e.currentTarget.matches(":focus-visible")) select(i);
            }}
            onClick={() => activate(i)}
            onKeyDown={(e) => {
              cancelHover();
              const targets: Record<string, number> = {
                ArrowDown: (i + 1) % features.length,
                ArrowUp: (i + features.length - 1) % features.length,
                Home: 0,
                End: features.length - 1,
              };
              if (e.key === "ArrowRight") {
                e.preventDefault();
                panel.current?.querySelector("a")?.focus();
                return;
              }
              if (targets[e.key] !== undefined) {
                e.preventDefault();
                activate(targets[e.key]);
                buttons.current[targets[e.key]]?.focus({
                  preventScroll: matchMedia("(max-width: 760px)").matches,
                });
              }
            }}
          >
            <span>0{i + 1}</span>
            {title}
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden
            >
              <path
                d="M3 12H21M14 5L21 12L14 19"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        ))}
        <div
          className="feature-preview"
          id="feature-preview"
          ref={panel}
          style={{ order: current * 2 + 1 }}
          role="region"
          aria-labelledby={"feature-" + feature.id}
        >
          <FeatureArt scene={feature.id} paused={paused} />
          <div className="feature-caption" key={feature.id}>
            <p>{feature.copy}</p>
            <Link
              href={exit && hasResults ? "#exit-intelligence" : feature.href}
              prefetch={false}
              onClick={(e) => {
                if (exit && !hasResults) {
                  e.preventDefault();
                  document
                    .getElementById("wallet")
                    ?.focus({ preventScroll: true });
                  document.getElementById("scan")?.scrollIntoView();
                }
              }}
            >
              {exit && hasResults ? "Compare exit sizes" : feature.action}{" "}
              <Arrow />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
