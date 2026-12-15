"use client";

// The due-diligence memo, drawn: stat tiles, peak / holder / peer charts, security
// checks, and the written memo with every cited figure highlighted. Hovering any
// highlighted figure (or tile, bar or chip) shows the fact and its source link.

import type { ReactNode } from "react";

export type MemoFact = { id: string; text: string; source: { label: string; href: string } };
type Tone = "good" | "warn" | "bad" | "neutral";
export type MemoData = {
  summary: string;
  sections: { title: string; body: string }[];
  facts: MemoFact[];
  visual?: {
    tiles: { label: string; value: string; sub: string | null; tone: Tone; factId: string | null }[];
    peak: { priceUsd: number; peakUsd: number; fromPeakPct: number; factId: string | null } | null;
    holders: { top10: number; next10: number; next20: number; rest: number; factId: string | null } | null;
    moves: { label: string; change24hPct: number | null; change7dPct: number | null; self: boolean; factId: string | null }[];
    checks: { label: string; ok: boolean; factId: string | null }[];
  };
  by: "ai" | "template";
};

const ORANGE = "#ff621b";
const TONE: Record<Tone, string> = { good: "#15b042", warn: "#d97706", bad: "#d92d20", neutral: "#8a857d" };
const price = (n: number) => (n >= 1 ? `$${n.toFixed(2)}` : n >= 0.01 ? `$${n.toFixed(4)}` : `$${n.toPrecision(3)}`);
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}%`;
const host = (href: string) => {
  try {
    const u = new URL(href);
    return u.hostname.replace(/^www\./, "") + (u.pathname.length > 1 ? u.pathname.slice(0, 32) + (u.pathname.length > 32 ? "…" : "") : "");
  } catch {
    return href;
  }
};

/** Anything linked to a fact: opens the source on click, shows the fact and link on hover or keyboard focus. */
function Sourced({ fact, children, className = "", block = false }: { fact: MemoFact | undefined; children: ReactNode; className?: string; block?: boolean }) {
  if (!fact) return <span className={className}>{children}</span>;
  return (
    <a href={fact.source.href} target="_blank" rel="noreferrer" className={`memo-link group relative ${block ? "block" : "inline"} ${className}`} aria-label={`${fact.text}. Source: ${fact.source.label}`}>
      {children}
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-30 mb-2 w-max max-w-[300px] -translate-x-1/2 rounded-lg bg-[#151411] px-3 py-2 text-left text-[12px] font-normal leading-[1.4] text-white opacity-0 transition-opacity duration-100 group-hover:visible group-hover:opacity-100 group-focus-visible:visible group-focus-visible:opacity-100"
      >
        <span className="block font-semibold">{fact.text}</span>
        <span className="mt-1 block text-white/70">Source: {fact.source.label}</span>
        <span className="block break-all" style={{ color: "#ffb08a" }}>
          ↗ {host(fact.source.href)}
        </span>
      </span>
    </a>
  );
}

// A figure right before a citation: a date, money, a percentage, a multiple or a plain number.
const FIGURE = /\d{4}-\d{2}-\d{2}|[−+-]?\$?\d[\d,]*(?:\.\d+)?(?:\s?[kMB])?(?:%|×|x\b)?(?:\/100)?/g;

const digits = (s: string) => s.replace(/[^\d.]/g, "");

// Numbers that are labels, not data: "24 hours", "7-day", "24h", "under 2% extra cost", "top 10".
const LABEL_AFTER = /^(\s?-?(hours?|days?|-hour|-day|h\b|d\b)|\s(extra|largest|most|wallets))/i;
const LABEL_BEFORE = /(top|last|the|its|over the last|under)\s$/i;
function figures(text: string): RegExpMatchArray[] {
  return [...text.matchAll(FIGURE)].filter((m) => {
    const i = m.index ?? 0;
    const plain = /^\d{1,2}$/.test(m[0]) || /^\d%$/.test(m[0]);
    return !(plain && (LABEL_AFTER.test(text.slice(i + m[0].length)) || LABEL_BEFORE.test(text.slice(Math.max(0, i - 16), i))));
  });
}

/** Which cited fact a figure comes from: the one whose text contains the same number. */
function factFor(figure: string, cited: MemoFact[]): MemoFact | undefined {
  const d = digits(figure);
  if (!d || d === ".") return undefined;
  return cited.find((f) => figures(f.text).some((x) => digits(x[0]) === d));
}

const HIGHLIGHT =
  "memo-fig whitespace-nowrap rounded-md bg-[rgba(255,98,27,0.14)] px-1 py-px font-semibold text-ink-strong no-underline transition-colors hover:bg-[#ff621b] hover:text-white focus-visible:bg-[#ff621b] focus-visible:text-white";

/** Memo text with each cited figure highlighted and linked to its own fact (citation markers removed). */
function Rich({ text, byId }: { text: string; byId: Map<string, MemoFact> }) {
  const norm = text.replace(/\[(F\d+(?:\s*,\s*F\d+)+)\]/g, (_, list: string) => list.split(/\s*,\s*/).map((x) => `[${x}]`).join(""));
  // Split into text chunks, each followed by the citations right after it.
  const chunks: { text: string; cited: MemoFact[] }[] = [];
  for (const piece of norm.split(/((?:\s*\[F\d+\])+)/g)) {
    if (/^(\s*\[F\d+\])+$/.test(piece)) {
      const ids = [...piece.matchAll(/F\d+/g)].map((m) => m[0]);
      const last = chunks[chunks.length - 1];
      if (last) last.cited.push(...ids.map((id) => byId.get(id)).filter((f): f is MemoFact => !!f));
    } else chunks.push({ text: piece, cited: [] });
  }
  return (
    <>
      {chunks.map((c, i) => {
        if (!c.cited.length) return <span key={i}>{c.text}</span>;
        const nodes: ReactNode[] = [];
        let pos = 0;
        let used = 0;
        for (const m of figures(c.text)) {
          const fact = factFor(m[0], c.cited);
          if (!fact || m.index === undefined) continue;
          nodes.push(c.text.slice(pos, m.index));
          nodes.push(
            <Sourced key={`${i}-${m.index}`} fact={fact} className={HIGHLIGHT}>
              {m[0]}
            </Sourced>,
          );
          pos = m.index + m[0].length;
          used++;
        }
        nodes.push(c.text.slice(pos));
        // Nothing in the sentence matched a figure: link its last number to the first citation.
        if (!used) {
          const all = figures(c.text);
          const last = all[all.length - 1];
          if (last?.index !== undefined)
            return (
              <span key={i}>
                {c.text.slice(0, last.index)}
                <Sourced fact={c.cited[0]} className={HIGHLIGHT}>
                  {last[0]}
                </Sourced>
                {c.text.slice(last.index + last[0].length)}
              </span>
            );
        }
        return <span key={i}>{nodes}</span>;
      })}
    </>
  );
}

function Tiles({ tiles, byId }: { tiles: NonNullable<MemoData["visual"]>["tiles"]; byId: Map<string, MemoFact> }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {tiles.map((t) => (
        <Sourced key={t.label} fact={t.factId ? byId.get(t.factId) : undefined} block className="rounded-xl border border-hairline bg-canvas px-3 py-2.5 hover:border-[#ff621b]">
          <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.06em] text-ink-subtle">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: TONE[t.tone] }} />
            {t.label}
          </span>
          <span className="mt-0.5 block font-mono text-[20px] font-semibold tracking-[-0.02em] text-ink-strong">{t.value}</span>
          {t.sub && <span className="block text-[12px] text-ink-subtle">{t.sub}</span>}
        </Sourced>
      ))}
    </div>
  );
}

function PeakBar({ peak, byId }: { peak: NonNullable<NonNullable<MemoData["visual"]>["peak"]>; byId: Map<string, MemoFact> }) {
  const share = Math.max(1.5, Math.min(100, (peak.priceUsd / peak.peakUsd) * 100));
  return (
    <Sourced fact={peak.factId ? byId.get(peak.factId) : undefined} block>
      <div className="flex items-baseline justify-between text-[12px] text-ink-subtle">
        <span>Now {price(peak.priceUsd)}</span>
        <span className="font-semibold" style={{ color: peak.fromPeakPct <= -70 ? TONE.bad : TONE.warn }}>
          {Math.abs(peak.fromPeakPct).toFixed(0)}% below peak
        </span>
        <span>Peak {price(peak.peakUsd)}</span>
      </div>
      <div className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full" style={{ width: `${share}%`, background: ORANGE }} />
      </div>
    </Sourced>
  );
}

function HolderBar({ h, byId }: { h: NonNullable<NonNullable<MemoData["visual"]>["holders"]>; byId: Map<string, MemoFact> }) {
  const segs = [
    { label: "Top 10", v: h.top10, c: "#d92d20" },
    { label: "11–20", v: h.next10, c: ORANGE },
    { label: "21–40", v: h.next20, c: "#f5b300" },
    { label: "Everyone else", v: h.rest, c: "#15b042" },
  ].filter((s) => s.v > 0);
  return (
    <Sourced fact={h.factId ? byId.get(h.factId) : undefined} block>
      <div className="flex h-3 w-full overflow-hidden rounded-full">
        {segs.map((s) => (
          <div key={s.label} style={{ width: `${s.v}%`, background: s.c }} />
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-subtle">
        {segs.map((s) => (
          <span key={s.label} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: s.c }} />
            {s.label} <b className="font-mono text-ink-strong">{s.v.toFixed(1)}%</b>
          </span>
        ))}
      </div>
    </Sourced>
  );
}

function Moves({ moves, byId }: { moves: NonNullable<MemoData["visual"]>["moves"]; byId: Map<string, MemoFact> }) {
  const rows = moves.filter((m) => m.change24hPct !== null);
  const max = Math.max(5, ...rows.map((m) => Math.abs(m.change24hPct!)));
  return (
    <div className="space-y-1.5">
      {rows.map((m) => {
        const v = m.change24hPct!;
        const w = (Math.abs(v) / max) * 50;
        return (
          <Sourced key={m.label} fact={m.factId ? byId.get(m.factId) : undefined} block className="grid grid-cols-[minmax(0,120px)_1fr_76px] items-center gap-2 rounded-md px-1 py-0.5 hover:bg-surface-2">
            <span className={`truncate text-[12px] ${m.self ? "font-semibold text-ink-strong" : "text-ink"}`}>{m.label}</span>
            <span className="relative block h-2.5">
              <span className="absolute inset-y-0 left-1/2 w-px bg-hairline-strong" />
              <span
                className="absolute inset-y-0 rounded-full"
                style={{ width: `${w}%`, left: v < 0 ? `${50 - w}%` : "50%", background: m.self ? ORANGE : v < 0 ? "#c9c4bb" : "#9fdcae" }}
              />
            </span>
            <span className={`text-right font-mono text-[12px] ${m.self ? "font-semibold text-ink-strong" : "text-ink-subtle"}`}>{signed(v)}</span>
          </Sourced>
        );
      })}
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-hairline bg-canvas p-4">
      <h4 className="mb-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-subtle">{title}</h4>
      {children}
    </div>
  );
}

export function MemoView({ memo }: { memo: MemoData }) {
  const byId = new Map(memo.facts.map((f) => [f.id, f]));
  const v = memo.visual;
  return (
    <div className="mt-4 space-y-4">
      <p className="text-[15px] leading-7 text-ink-strong">
        <Rich text={memo.summary} byId={byId} />
      </p>
      {v && v.tiles.length > 0 && <Tiles tiles={v.tiles} byId={byId} />}
      {v && (
        <div className="grid gap-3 md:grid-cols-2">
          {v.peak && (
            <Card title="Price vs its peak">
              <PeakBar peak={v.peak} byId={byId} />
            </Card>
          )}
          {v.holders && (
            <Card title="Who holds the supply">
              <HolderBar h={v.holders} byId={byId} />
            </Card>
          )}
          {v.moves.filter((m) => m.change24hPct !== null).length > 1 && (
            <Card title="24h move vs its category and peers">
              <Moves moves={v.moves} byId={byId} />
            </Card>
          )}
          {v.checks.length > 0 && (
            <Card title="Security checks">
              <div className="flex flex-wrap gap-2">
                {v.checks.map((c) => (
                  <Sourced key={c.label} fact={c.factId ? byId.get(c.factId) : undefined} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium ${c.ok ? "bg-success-fill text-[#0b6b28]" : "bg-danger-fill text-on-danger"}`}>
                    {c.ok ? "✓" : "✕"} {c.label}
                  </Sourced>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2">
        {memo.sections.map((s) => (
          <div key={s.title} className="rounded-xl bg-surface-2 p-4">
            <h4 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-ink-subtle">{s.title}</h4>
            <p className="mt-1.5 text-[14px] leading-[1.75] text-ink">
              <Rich text={s.body} byId={byId} />
            </p>
          </div>
        ))}
      </div>
      <details className="text-[12px] text-ink-subtle">
        <summary className="cursor-pointer">All {memo.facts.length} sourced facts</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          {memo.facts.map((f) => (
            <li key={f.id}>
              {f.text} ·{" "}
              <a href={f.source.href} target="_blank" rel="noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-ink-strong">
                {f.source.label}
              </a>
            </li>
          ))}
        </ol>
      </details>
      <p className="text-[12px] text-ink-subtle">
        Hover any highlighted figure, tile or bar to see its source; click to open it. {memo.by === "ai" ? "Written by Outpost's agent (Gemini) from the sourced facts only." : "Assembled from the sourced facts."} Data by CoinGecko API. Not financial advice.
      </p>
    </div>
  );
}
