"use client";
import { useSectionLink } from "./use-section-link";
import { useState } from "react";
import type { TokenProfile } from "@/lib/token-profile";
import { usd } from "./ui";
export function Share({ p, decision }: { p: TokenProfile; decision: string }) {
  useSectionLink("share");
  const [status, set] = useState("");
  const url = () =>
    location.origin + "/token?mint=" + encodeURIComponent(p.mint);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url());
      set("Live token link copied.");
    } catch {
      set(url());
    }
  }
  async function save(print: boolean) {
    set("Preparing…");
    try {
      const code = await import("qrcode");
      const qr = document.createElement("canvas");
      await code.toCanvas(qr, url(), { width: 220, margin: 3 });
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 1320;
      const ctx = canvas.getContext("2d")!;
      const logo = new Image();
      logo.src = "/brand/outpost.svg";
      await Promise.all([logo.decode(), document.fonts.ready]);
      ctx.fillStyle = "#11100f";
      ctx.fillRect(0, 0, 1200, 1320);
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 1200, 152);
      ctx.drawImage(logo, 64, 38, 310, 75);
      function text(
        s: string,
        x: number,
        y: number,
        size: number,
        color = "#fff",
        width = 1070,
        mono = false,
      ) {
        ctx.fillStyle = color;
        ctx.font = `500 ${size}px "${mono ? "Azeret Mono Variable" : "Roboto Variable"}", sans-serif`;
        ctx.fillText(s, x, y, width);
      }
      text("TOKEN REPORT", 830, 96, 31, "#191817", 300, true);
      text(p.symbol.slice(0, 24), 60, 288, 93, "#fff", 780);
      text(p.mint, 64, 352, 27, "#ccc", 1060, true);
      text(decision, 60, 445, 56, "#ff762c");
      const days = p.history.daily.slice(-60);
      const high = Math.max(...days.map((d) => d.close), 1e-20);
      ctx.fillStyle = "#ff621b";
      days.forEach((d, i) => {
        for (let j = 0; j < Math.round((12 * d.close) / high); j++) {
          ctx.beginPath();
          ctx.arc(
            73 + (i * 1060) / days.length,
            652 - j * 14,
            5,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      });
      text(
        days.length
          ? days.length + " DAILY CLOSES · USD"
          : "PRICE HISTORY UNAVAILABLE",
        64,
        706,
        22,
        "#bfbdb9",
        800,
        true,
      );
      const metrics = [
        [
          "Liquidity",
          p.market.liquidityUsd == null ? "—" : usd(p.market.liquidityUsd),
        ],
        [
          "Top 10 share",
          p.holders.top10Pct == null
            ? "—"
            : p.holders.top10Pct.toFixed(1) + "%",
        ],
        [
          "24h volume",
          p.market.volume24hUsd == null ? "—" : usd(p.market.volume24hUsd),
        ],
      ];
      metrics.forEach(([label, v], i) => {
        text(label, 64 + 365 * i, 794, 30, "#ccc");
        text(v, 64 + 365 * i, 858, 48, "white", 340);
      });
      text("RISK CHECKS", 64, 958, 25, "#ff762c", 800, true);
      const warnings = p.risk.signals.map((s) => s.title);
      if (!warnings.length)
        warnings.push(p.risk.error || "No flags in available checks");
      warnings
        .slice(0, 3)
        .forEach((s, i) => text(s, 64, 1015 + 50 * i, 34, "white", 790));
      ctx.drawImage(qr, 910, 943);
      text(
        "CoinGecko · Solana · " +
          p.checkedAt.slice(0, 16).replace("T", " ") +
          " UTC",
        64,
        1220,
        24,
        "#ccc",
        1080,
        true,
      );
      text("Scan for current evidence. For information only.", 64, 1270, 26);
      const img = canvas.toDataURL();
      if (print) {
        const preview = new Image();
        preview.src = img;
        preview.className = "print-report";
        await preview.decode();
        document.body.appendChild(preview);
        try {
          window.print();
        } finally {
          preview.remove();
        }
      } else {
        const a = document.createElement("a");
        a.download = "outpost-" + p.mint + ".png";
        a.href = img;
        a.click();
      }
      set("");
    } catch {
      set("Export unavailable. Try again or copy the link.");
    }
  }
  return (
    <div id="share" className="segments">
      <button onClick={copy}>Copy live link</button>
      <button onClick={() => save(false)}>Save PNG ↓</button>
      <button onClick={() => save(true)}>Print / PDF</button>
      <small role="status">
        {status || "Token data only · no wallet details"}
      </small>
    </div>
  );
}
