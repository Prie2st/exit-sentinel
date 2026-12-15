// Branded PNGs for Telegram: token report, replay chart, performance chart and the
// wallet-connection graph. Rendered on the server with Next's built-in ImageResponse
// (Satori + resvg), which runs on Vercel without a browser or a filesystem.
// Visual language follows the site: Roboto / Azeret Mono, brand orange on warm
// neutrals, a halftone dot texture, strong type and minimal chart decoration.

import "server-only";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";
import { LOGO_DARK, LOGO_LIGHT, LOGO_RATIO } from "./brand-logo";

export const ORANGE = "#ff621b";
const INK = "#151411";
const CREAM = "#fbf7f1";
const MUTED = "#6f6a62";
const LINE = "#e6e0d6";
const RED = "#d92d20";
const GREEN = "#15a03c";
const AMBER = "#d97706";

// ---- Fonts (TTF; Satori can't read WOFF2). Loaded once per server instance. ----
type Font = { name: string; data: ArrayBuffer; weight: 400 | 500 | 700; style: "normal" };
let fontsPromise: Promise<Font[]> | null = null;
async function ttf(family: string, weight: number): Promise<ArrayBuffer> {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}:wght@${weight}`, { signal: AbortSignal.timeout(8000) })).text();
  const url = css.match(/src:\s*url\(([^)]+\.ttf)\)/)?.[1];
  if (!url) throw new Error(`No TTF for ${family}`);
  return (await fetch(url, { signal: AbortSignal.timeout(8000) })).arrayBuffer();
}
export function loadFonts(): Promise<Font[]> {
  fontsPromise ??= Promise.all([ttf("Roboto", 400), ttf("Roboto", 700), ttf("Azeret+Mono", 500)])
    .then(([r4, r7, m5]) => [
      { name: "Roboto", data: r4, weight: 400 as const, style: "normal" as const },
      { name: "Roboto", data: r7, weight: 700 as const, style: "normal" as const },
      { name: "Azeret Mono", data: m5, weight: 500 as const, style: "normal" as const },
    ])
    .catch((err) => {
      fontsPromise = null; // try again next time
      throw err;
    });
  return fontsPromise;
}

/** Render JSX to PNG bytes. Falls back to the built-in font if Google Fonts is unreachable. */
export async function renderPng(node: ReactNode, width: number, height: number): Promise<ArrayBuffer> {
  const fonts = await loadFonts().catch(() => []);
  const res = new ImageResponse(node as React.ReactElement, { width, height, fonts });
  return res.arrayBuffer();
}

const mono = { fontFamily: "Azeret Mono" };
const HALFTONE = { backgroundImage: `radial-gradient(circle, ${ORANGE} 2.2px, transparent 2.8px)`, backgroundSize: "16px 16px" };

/** The shared frame: logo, kicker, title, body, and a footer with source and time. */
function Frame({ kicker, title, subtitle, children, footer, width }: { kicker: string; title: string; subtitle?: string; children: ReactNode; footer: string; width: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: CREAM, color: INK, fontFamily: "Roboto", padding: 56 }}>
      <div style={{ display: "flex", position: "absolute", top: 0, right: 0, width: 260, height: 150, opacity: 0.22, ...HALFTONE }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_DARK} width={44 * LOGO_RATIO} height={44} alt="" />
        <div style={{ display: "flex", ...mono, fontSize: 20, color: MUTED, letterSpacing: 3, textTransform: "uppercase" }}>{kicker}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 40 }}>
        <div style={{ display: "flex", fontSize: 62, fontWeight: 700, letterSpacing: -2, lineHeight: 1.05, maxWidth: width - 112 }}>{title}</div>
        {subtitle ? <div style={{ display: "flex", ...mono, fontSize: 21, color: MUTED, marginTop: 14 }}>{subtitle}</div> : null}
      </div>
      <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, marginTop: 36 }}>{children}</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: `2px solid ${LINE}`, paddingTop: 20, fontSize: 20, color: MUTED }}>
        <div style={{ display: "flex" }}>{footer}</div>
        <div style={{ display: "flex", ...mono }}>getoutpost.vercel.app</div>
      </div>
    </div>
  );
}

function Stat({ label, value, tone, w }: { label: string; value: string; tone?: "good" | "warn" | "bad"; w: number }) {
  const c = tone === "bad" ? RED : tone === "warn" ? AMBER : tone === "good" ? GREEN : INK;
  return (
    <div style={{ display: "flex", flexDirection: "column", width: w, background: "#ffffff", border: `2px solid ${LINE}`, borderRadius: 18, padding: "18px 22px" }}>
      <div style={{ display: "flex", ...mono, fontSize: 17, color: MUTED, letterSpacing: 1.5, textTransform: "uppercase" }}>{label}</div>
      <div style={{ display: "flex", ...mono, fontSize: 38, fontWeight: 500, color: c, marginTop: 8 }}>{value}</div>
    </div>
  );
}

const pill = (text: string, bg: string, fg: string) => (
  <div style={{ display: "flex", background: bg, color: fg, borderRadius: 999, padding: "10px 22px", fontSize: 26, fontWeight: 700 }}>{text}</div>
);

// ---------------- Token report ----------------
export type ReportCardData = {
  symbol: string;
  name: string;
  mint: string;
  action: "exit" | "watch" | "hold";
  reason: string;
  stats: { label: string; value: string; tone?: "good" | "warn" | "bad" }[];
  warnings: string[];
  qr: string; // PNG data URI
  at: string;
};
const ACTION = { exit: { t: "Get out now", bg: RED }, watch: { t: "Watch closely", bg: AMBER }, hold: { t: "No action needed", bg: GREEN } } as const;

export function reportCard(d: ReportCardData) {
  const W = 1080;
  const H = 1200;
  return renderPng(
    <Frame kicker="Token report" title={`${d.symbol}`} subtitle={`${d.name} · ${d.mint.slice(0, 6)}…${d.mint.slice(-6)}`} footer={`Data by CoinGecko API · ${d.at}`} width={W}>
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        {pill(ACTION[d.action].t, ACTION[d.action].bg, "#fff")}
        <div style={{ display: "flex", fontSize: 22, color: MUTED }}>Outpost&apos;s call</div>
      </div>
      <div style={{ display: "flex", fontSize: 30, lineHeight: 1.35, marginTop: 20, maxWidth: W - 112 }}>{d.reason}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginTop: 34 }}>
        {d.stats.slice(0, 6).map((s) => (
          <Stat key={s.label} {...s} w={(W - 112 - 32) / 3} />
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 34, flexGrow: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", width: W - 112 - 260 }}>
          <div style={{ display: "flex", ...mono, fontSize: 18, color: MUTED, letterSpacing: 1.5, textTransform: "uppercase" }}>Warnings</div>
          {(d.warnings.length ? d.warnings.slice(0, 4) : ["No warning sign in Outpost's checks right now."]).map((w, i) => (
            <div key={i} style={{ display: "flex", fontSize: 25, lineHeight: 1.35, marginTop: 12 }}>
              <div style={{ display: "flex", width: 14, height: 14, borderRadius: 7, background: d.warnings.length ? ORANGE : GREEN, marginTop: 11, marginRight: 14, flexShrink: 0 }} />
              <div style={{ display: "flex", flexShrink: 1 }}>{w}</div>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={d.qr} width={220} height={220} alt="" style={{ borderRadius: 12 }} />
          <div style={{ display: "flex", ...mono, fontSize: 16, color: MUTED, marginTop: 10 }}>Scan for the live report</div>
        </div>
      </div>
      <div style={{ display: "flex", fontSize: 18, color: MUTED, marginBottom: 18 }}>Grounded in measured on-chain and market data. Not financial advice.</div>
    </Frame>,
    W,
    H,
  );
}

// ---------------- Replay chart ----------------
export type ReplayChartData = {
  symbol: string;
  closes: { t: number; close: number }[];
  warnIndex: number; // -1 if no warning
  exitIndex: number; // -1 if no exit
  threshold: number;
  holdValue: number;
  exitValue: number | null;
  stake: number;
  cursor: number | null;
};
export function replayChart(d: ReplayChartData) {
  const W = 1200;
  const H = 960;
  const cw = W - 112;
  const ch = 400;
  const max = Math.max(...d.closes.map((c) => c.close));
  const min = Math.min(...d.closes.map((c) => c.close));
  const x = (i: number) => (i / Math.max(1, d.closes.length - 1)) * cw;
  const y = (v: number) => ch - ((v - min) / Math.max(max - min, 1e-12)) * (ch - 20) - 10;
  const pts = d.closes.map((c, i) => `${x(i).toFixed(1)},${y(c.close).toFixed(1)}`).join(" ");
  const day = (t: number) => new Date(t * 1000).toISOString().slice(5, 10);
  const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
  const diff = d.exitValue !== null ? d.exitValue - d.holdValue : null;
  return renderPng(
    <Frame kicker="Outpost Replay · hypothetical" title={`${d.symbol}: warn at ${d.threshold}% off the high`} subtitle={`${day(d.closes[0].t)} → ${day(d.closes[d.closes.length - 1].t)} · daily closes · ${money(d.stake)} starting position`} footer="Hypothetical: fills assumed at the next daily close less your cost" width={W}>
      <div style={{ display: "flex", position: "relative", width: cw, height: ch }}>
        <svg width={cw} height={ch} viewBox={`0 0 ${cw} ${ch}`}>
          <line x1="0" y1={ch - 1} x2={cw} y2={ch - 1} stroke={LINE} strokeWidth="2" />
          <polyline points={pts} fill="none" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
          {d.warnIndex >= 0 ? <line x1={x(d.warnIndex)} y1="0" x2={x(d.warnIndex)} y2={ch} stroke={ORANGE} strokeWidth="3" strokeDasharray="10 8" /> : null}
          {d.warnIndex >= 0 ? <circle cx={x(d.warnIndex)} cy={y(d.closes[d.warnIndex].close)} r="12" fill={ORANGE} /> : null}
          {d.exitIndex >= 0 ? <circle cx={x(d.exitIndex)} cy={y(d.closes[d.exitIndex].close)} r="12" fill={GREEN} stroke="#fff" strokeWidth="4" /> : null}
          {d.cursor !== null ? <line x1={x(d.cursor)} y1="0" x2={x(d.cursor)} y2={ch} stroke={MUTED} strokeWidth="2" /> : null}
        </svg>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", ...mono, fontSize: 18, color: MUTED, marginTop: 8 }}>
        <div style={{ display: "flex" }}>{day(d.closes[0].t)}</div>
        <div style={{ display: "flex", gap: 24 }}>
          <div style={{ display: "flex", color: ORANGE }}>● warning</div>
          <div style={{ display: "flex", color: GREEN }}>● hypothetical exit</div>
        </div>
        <div style={{ display: "flex" }}>{day(d.closes[d.closes.length - 1].t)}</div>
      </div>
      <div style={{ display: "flex", gap: 16, marginTop: 30 }}>
        <Stat label="Held to the end" value={money(d.holdValue)} tone={d.holdValue < d.stake ? "bad" : "good"} w={(cw - 32) / 3} />
        <Stat label="Exited on warning" value={d.exitValue !== null ? money(d.exitValue) : "no warning"} w={(cw - 32) / 3} />
        <Stat label="Difference" value={diff !== null ? `${diff >= 0 ? "+" : "−"}${money(Math.abs(diff))}` : "—"} tone={diff === null ? undefined : diff >= 0 ? "good" : "bad"} w={(cw - 32) / 3} />
      </div>
    </Frame>,
    W,
    H,
  );
}

// ---------------- Performance chart ----------------
export type PerformanceChartData = {
  period: string;
  groups: { label: string; n: number; hits: number; rate: number | null; meanWorst: number | null }[];
  windows: { h: number; measured: number; pending: number }[];
};
export function performanceChart(d: PerformanceChartData) {
  const W = 1200;
  const H = 820;
  const cw = W - 112;
  return renderPng(
    <Frame kicker="Agent performance" title="Did the warnings come true?" subtitle={`${d.period} · a hit = price down 10%+ 24 hours after the alert`} footer="Measured from sampled CoinGecko prices. Small samples are noisy." width={W}>
      <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
        {d.groups.map((g) => (
          <div key={g.label} style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26 }}>
              <div style={{ display: "flex", fontWeight: 700 }}>{g.label}</div>
              <div style={{ display: "flex", ...mono, color: MUTED }}>{g.n ? `${g.hits}/${g.n} hits · ${g.rate!.toFixed(0)}%` : "not enough data yet"}</div>
            </div>
            <div style={{ display: "flex", width: cw, height: 34, background: "#ece6dc", borderRadius: 10, marginTop: 10 }}>
              <div style={{ display: "flex", width: g.rate ? (g.rate / 100) * cw : 0, height: 34, background: g.label.startsWith("Outpost") ? ORANGE : "#a8a196", borderRadius: 10 }} />
            </div>
            {g.meanWorst !== null ? <div style={{ display: "flex", ...mono, fontSize: 18, color: MUTED, marginTop: 8 }}>{`average worst move within 24h: ${g.meanWorst.toFixed(1)}%`}</div> : null}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 16, marginTop: 34 }}>
        {d.windows.map((w) => (
          <Stat key={w.h} label={`${w.h}h after`} value={`${w.measured} measured`} w={(cw - 32) / 3} />
        ))}
      </div>
    </Frame>,
    W,
    H,
  );
}

// ---------------- Wallet connection graph ----------------
export type GraphNode = { label: string; sub: string; creator: boolean; sold: boolean };
export type GraphEdge = { i: number; j: number; kind: "funding" | "direct" | "timing" };
export function forensicsGraph(d: { symbol: string; nodes: GraphNode[]; edges: GraphEdge[] }) {
  const W = 1200;
  const H = 980;
  const cw = W - 112;
  const gh = 560;
  const cx = cw / 2;
  const cy = gh / 2;
  const r = Math.min(cx, cy) - 80;
  const pos = d.nodes.map((_, i) => {
    const a = (i / Math.max(1, d.nodes.length)) * Math.PI * 2 - Math.PI / 2;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });
  const color = { funding: ORANGE, direct: RED, timing: "#2f6fb3" } as const;
  return renderPng(
    <Frame kicker="Wallet forensics" title={`${d.symbol}: who is connected?`} subtitle="Creator and largest holders · observed links only" footer="A link shows correlation in public data, not proof of common ownership" width={W}>
      <div style={{ display: "flex", position: "relative", width: cw, height: gh }}>
        <svg width={cw} height={gh} viewBox={`0 0 ${cw} ${gh}`}>
          {d.edges.map((e, k) => (
            <line key={k} x1={pos[e.i].x} y1={pos[e.i].y} x2={pos[e.j].x} y2={pos[e.j].y} stroke={color[e.kind]} strokeWidth="5" strokeDasharray={e.kind === "timing" ? "12 10" : undefined} />
          ))}
        </svg>
        {d.nodes.map((n, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", position: "absolute", left: pos[i].x - 95, top: pos[i].y - 20, width: 190 }}>
            <div style={{ display: "flex", width: 30, height: 30, borderRadius: 15, background: n.creator ? ORANGE : INK, border: n.sold ? `5px solid ${RED}` : "5px solid #fff" }} />
            <div style={{ display: "flex", ...mono, fontSize: 18, marginTop: 6, background: CREAM }}>{n.label}</div>
            <div style={{ display: "flex", fontSize: 16, color: MUTED, background: CREAM }}>{n.sub}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", gap: 28, fontSize: 20, color: MUTED, marginTop: 12, flexWrap: "wrap" }}>
        {[
          { c: ORANGE, t: "shared funding source" },
          { c: RED, t: "direct SOL transfer" },
          { c: "#2f6fb3", t: "sold within 5 minutes" },
        ].map((l) => (
          <div key={l.t} style={{ display: "flex", alignItems: "center", gap: 10, color: l.c }}>
            <div style={{ display: "flex", width: 34, height: 5, background: l.c, borderRadius: 3 }} />
            {l.t}
          </div>
        ))}
        <div style={{ display: "flex" }}>Orange dot = creator · red ring = sold recently</div>
      </div>
      {d.edges.length === 0 ? <div style={{ display: "flex", fontSize: 24, marginTop: 18 }}>No links found between these wallets in the data checked.</div> : null}
    </Frame>,
    W,
    H,
  );
}

export { LOGO_LIGHT };
