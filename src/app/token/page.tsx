"use client";

// /token: check a token before you buy it. Its story from CoinGecko (age, launch,
// peak and fall, holders, who made money) plus the full risk scan.

import { ToolIntro, AddressField, ToolGuide, Metric } from "@/components/tools";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LevelBadge, LEVEL, shortAddr, signedPct, SiteFooter, SiteHeader, Spinner, TokenIcon } from "@/components/ui";
import type { TokenProfile } from "@/lib/token-profile";
import { SEVERITY_RANK } from "@/lib/types";
import { multipleText } from "@/lib/sizing";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EXAMPLES = [
  { label: "A pump.fun meme coin", mint: "B34nXKzCgsJb9ChLuSHPRpXLE3WFSWyeT8Cqkzzmpump" },
  { label: "BONK", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
];

const price = (n: number | null) => (n === null ? "–" : n >= 1 ? `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : n >= 0.01 ? `$${n.toFixed(4)}` : `$${n.toPrecision(3)}`);
const big = (n: number | null) =>
  n === null ? "–" : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k` : `$${n.toFixed(0)}`;
const date = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–");
const age = (d: number | null) => (d === null ? "unknown" : d < 1 ? `${Math.max(1, Math.round(d * 24))} hours` : d < 60 ? `${Math.round(d)} days` : d < 730 ? `${Math.round(d / 30)} months` : `${(d / 365).toFixed(1)} years`);

export default function TokenPage() {
  return (
    <Suspense fallback={null}>
      <TokenCheck />
    </Suspense>
  );
}

function TokenCheck() {
  const params = useSearchParams();
  const router = useRouter();
  const [input, setInput] = useState(params.get("mint") ?? "");
  const [p, setP] = useState<TokenProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bot, setBot] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/alerts/status")
      .then((r) => r.json())
      .then((s) => setBot(s.enabled ? s.bot : null))
      .catch(() => {});
  }, []);

  const load = useCallback(async (mint: string) => {
    setError(null);
    setLoading(true);
    setP(null);
    try {
      const r = await (await fetch(`/api/profile?mint=${mint}`)).json();
      if (r.error) throw new Error(r.error);
      setP(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const m = params.get("mint");
    if (m && BASE58.test(m)) {
      const timer = setTimeout(() => {
        setInput(m);
        load(m);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [params, load]);

  const go = (mint: string) => {
    const m = mint.trim();
    if (!BASE58.test(m)) return setError("That doesn't look like a Solana token address.");
    router.push(`/token?mint=${m}`);
  };

  return (
    <>
      <SiteHeader active="token" />
      <main className="workspace">
        <ToolIntro tool="token" title={<>Check a token <br />before you buy</>}
          description="Explore price history, holder concentration and trading risks for any Solana token."
          compact={!!p || loading}>
          <form onSubmit={e => { e.preventDefault(); go(input); }}>
            <AddressField label="Token address" placeholder="Paste a token address" value={input}
              onChange={setInput} action="Check token" busy={loading} />
          </form>
          <div className="examples">
            Try an example
            {EXAMPLES.map(x => <button key={x.mint} onClick={() => go(x.mint)}>{x.label}</button>)}
          </div>
        </ToolIntro>
        {loading && (
          <p className="mt-8 flex items-center gap-2 text-[14px] text-ink-subtle">
            <Spinner /> Gathering its history from CoinGecko and checking it on Solana…
          </p>
        )}
        {error && (
          <p className="mt-6 rounded-lg bg-danger-fill px-4 py-3 text-[13px] text-on-danger" role="alert">
            {error}
          </p>
        )}
        {p && !loading && <Profile p={p} bot={bot} />}
        {!p && !loading && <ToolGuide title="Inside a token report" items={[
          ["Price history", "See when trading started, the highest price reached and how far the token has moved since launch."],
          ["Holders and profits", "Check how much supply the largest wallets control and which traders have already taken profits."],
          ["Selling restrictions", "Find out whether transfers can be blocked or taxed, and how much you could sell without moving the price too far."],
        ]} />}
      </main>
      <SiteFooter />
    </>
  );
}

/** The plain-English "before you buy" points, most important first. */
function keyFacts(p: TokenProfile): { tone: "bad" | "warn" | "ok"; text: string }[] {
  const out: { tone: "bad" | "warn" | "ok"; text: string }[] = [];
  const h = p.history;
  for (const s of p.risk.signals.filter((s) => SEVERITY_RANK[s.severity] >= SEVERITY_RANK.high).slice(0, 3)) out.push({ tone: "bad", text: `${s.title}. ${s.detail}` });
  if (h.ageDays !== null) {
    const lp = h.launchpad?.graduated ? `, and left its launchpad on ${date(h.launchpad.graduatedAt)}` : h.launchpad ? `, and is still on its launchpad (${Math.round(h.launchpad.progressPct ?? 0)}% to graduating)` : "";
    out.push({ tone: h.ageDays < 7 ? "warn" : "ok", text: `It first traded ${age(h.ageDays)} ago (${date(h.firstSeen)})${lp}.${h.ageDays < 7 ? " Very new tokens are the most likely to collapse." : ""}` });
  }
  if (h.ran && h.ran.multiple >= 3) out.push({ tone: "warn", text: `It has already run ${multipleText(h.ran.multiple)} since its first trade at ${price(h.ran.firstPrice)}. Early buyers are sitting on big gains they can sell into you.` });
  if (h.peak && h.fromPeakPct !== null) {
    const down = -h.fromPeakPct;
    out.push({
      tone: down >= 70 ? "bad" : down >= 40 ? "warn" : "ok",
      text: down > 1 ? `It's ${down.toFixed(0)}% below its peak of ${price(h.peak.priceUsd)} on ${date(h.peak.date)}.` : `It's at or near its all-time high (${price(h.peak.priceUsd)}).`,
    });
  }
  if (h.biggestDay) out.push({ tone: "warn", text: `Its worst day fell ${Math.abs(h.biggestDay.changePct).toFixed(0)}% (${date(h.biggestDay.date)}).` });
  if (p.topTradersProfitUsd && p.topTradersProfitUsd > 1000)
    out.push({ tone: "warn", text: `Its 10 most profitable traders have already taken ${big(p.topTradersProfitUsd)} in profit${p.traders.some((t) => t.isCreator) ? ", including the creator" : ""}. Late buyers are often their exit.` });
  if (p.holders.top10Pct !== null) out.push({ tone: p.holders.top10Pct >= 50 ? "bad" : p.holders.top10Pct >= 30 ? "warn" : "ok", text: `The 10 largest wallets hold ${p.holders.top10Pct.toFixed(0)}% of the supply (pools included).` });
  if (p.holders.change7dPct !== null && Math.abs(p.holders.change7dPct) >= 1)
    out.push({ tone: p.holders.change7dPct < -3 ? "warn" : "ok", text: `Holders ${p.holders.change7dPct < 0 ? "fell" : "grew"} ${Math.abs(p.holders.change7dPct).toFixed(1)}% this week, to ${p.holders.count?.toLocaleString("en-US")}.` });
  if (p.market.maxPositionUsd !== null)
    out.push({
      tone: p.market.maxPositionUsd < 500 ? "bad" : p.market.maxPositionUsd < 2000 ? "warn" : "ok",
      text: `Suggested max position: ${p.market.maxPositionCapped ? "at least" : "about"} ${big(p.market.maxPositionUsd)}. Above that, selling it all in one go would cost over 2% more than normal pool fees (measured with live Jupiter quotes).`,
    });
  if (p.market.liquidityUsd !== null && p.market.liquidityUsd < 20_000) out.push({ tone: "bad", text: `Only ${big(p.market.liquidityUsd)} of liquidity: even a small sale moves the price a lot.` });
  if (!p.about.twitter && !p.about.websites.length && !p.about.telegram) out.push({ tone: "warn", text: "No website or social accounts are listed for it." });
  return out.slice(0, 9);
}

type Verdict = { action: "exit" | "watch" | "hold"; reason: string; by: "ai" | "rules" };
const VERDICT_UI = {
  exit: { label: "Get out now", dot: "bg-danger" },
  watch: { label: "Watch closely", dot: "bg-[#d97706]" },
  hold: { label: "No action needed", dot: "bg-success" },
} as const;

/** The agent's call on this token, loaded after the report so the page never waits for it. */
function AgentVerdict({ mint }: { mint: string }) {
  const [v, setV] = useState<Verdict | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(`/api/verdict?mint=${mint}`)
      .then((r) => r.json())
      .then((j) => live && (j.action ? setV(j) : setFailed(true)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [mint]);
  if (failed) return null;
  return (
    <div className="report-panel mt-6" aria-live="polite">
      <p className="text-[12px] font-medium uppercase tracking-[0.08em] text-ink-subtle">Outpost&apos;s call</p>
      {v ? (
        <>
          <p className="mt-2 flex items-center gap-2 text-[20px] font-semibold tracking-[-0.01em] text-ink-strong">
            <span className={`h-2.5 w-2.5 rounded-full ${VERDICT_UI[v.action].dot}`} aria-hidden />
            {VERDICT_UI[v.action].label}
          </p>
          <p className="mt-1 text-[14px] leading-6 text-ink">{v.reason}</p>
          <p className="mt-2 text-[12px] text-ink-subtle">
            {v.by === "ai" ? "Weighed by Outpost's agent (Gemini) from the facts below." : "Decided by Outpost's rules from the facts below."} Not financial advice.
          </p>
        </>
      ) : (
        <p className="mt-2 flex items-center gap-2 text-[14px] text-ink-subtle">
          <Spinner /> Weighing the evidence…
        </p>
      )}
    </div>
  );
}

type MemoFact = { id: string; text: string; source: { label: string; href: string } };
type Memo = { summary: string; sections: { title: string; body: string }[]; facts: MemoFact[]; by: "ai" | "template"; writtenAt: string };

/** Text with [F3] citations turned into numbered links to the data. */
function Cited({ text, facts }: { text: string; facts: MemoFact[] }) {
  const index = new Map(facts.map((f, i) => [f.id, { n: i + 1, f }]));
  return (
    <>
      {text.replace(/\[(F\d+(?:\s*,\s*F\d+)+)\]/g, (_, list: string) => list.split(/\s*,\s*/).map((x) => `[${x}]`).join("")).split(/(\[F\d+\])/g).map((part, i) => {
        const hit = /^\[(F\d+)\]$/.exec(part);
        const c = hit ? index.get(hit[1]) : undefined;
        if (!hit) return <span key={i}>{part}</span>;
        if (!c) return null;
        return (
          <sup key={i}>
            <a href={c.f.source.href} target="_blank" rel="noreferrer" title={`${c.f.text} (${c.f.source.label})`} className="text-primary hover:underline">
              [{c.n}]
            </a>
          </sup>
        );
      })}
    </>
  );
}

/** Due-diligence memo: written on request, every figure linked to its source. */
function MemoPanel({ mint }: { mint: string }) {
  const [memo, setMemo] = useState<Memo | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const write = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await (await fetch(`/api/memo?mint=${mint}`)).json();
      if (r.error) throw new Error(r.error);
      setMemo(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't write the memo.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="report-panel mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold text-ink-strong">Due-diligence memo</h3>
          <p className="mt-0.5 text-[13px] text-ink-subtle">Price history, liquidity, holders, security and same-category peers. Every figure links to its data.</p>
        </div>
        {!memo && (
          <button onClick={write} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-control bg-inverse px-3 text-[13px] font-medium text-on-inverse hover:bg-inverse-hover disabled:opacity-60">
            {busy ? (
              <>
                <Spinner /> Writing… (about 30 s)
              </>
            ) : (
              "Write the memo"
            )}
          </button>
        )}
      </div>
      {err && <p className="mt-3 text-[13px] text-danger">{err}</p>}
      {memo && (
        <div className="mt-4 space-y-4 text-[14px] leading-6 text-ink">
          <p className="font-medium text-ink-strong">
            <Cited text={memo.summary} facts={memo.facts} />
          </p>
          {memo.sections.map((s) => (
            <div key={s.title}>
              <h4 className="text-[13px] font-semibold uppercase tracking-[0.06em] text-ink-subtle">{s.title}</h4>
              <p className="mt-1">
                <Cited text={s.body} facts={memo.facts} />
              </p>
            </div>
          ))}
          <details className="text-[12px] text-ink-subtle">
            <summary className="cursor-pointer">Sources ({memo.facts.length})</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              {memo.facts.map((f) => (
                <li key={f.id}>
                  {f.text} ·{" "}
                  <a href={f.source.href} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                    {f.source.label}
                  </a>
                </li>
              ))}
            </ol>
          </details>
          <p className="text-[12px] text-ink-subtle">
            {memo.by === "ai" ? "Written by Outpost's agent (Gemini) from the sourced facts only." : "Assembled from the sourced facts."} Data by CoinGecko API. Not financial advice.
          </p>
        </div>
      )}
    </div>
  );
}

function Profile({ p, bot }: { p: TokenProfile; bot: string | null }) {
  const facts = keyFacts(p);
  const rest = p.risk.signals;
  return (
    <section className="token-report report">
      <div className="token-heading">
        <TokenIcon image={p.image} symbol={p.symbol} size={44} />
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-ink-strong">
            {p.name} <span className="text-[16px] font-normal text-ink-subtle">{p.symbol}</span> <LevelBadge level={p.risk.level} />
          </h2>
          <p className="addr mt-0.5 text-[12px] text-ink-subtle">{p.mint}</p>
        </div>
        {bot && (
          <a
            href={`https://t.me/${bot}?start=t_${p.mint}`}
            target="_blank"
            rel="noreferrer"
            className="ml-auto inline-flex h-9 items-center rounded-control bg-inverse px-3 text-[13px] font-medium text-on-inverse hover:bg-inverse-hover"
          >
            Watch on Telegram
          </a>
        )}
      </div>
      {bot && <p className="mt-2 text-[12px] text-ink-subtle">You don&apos;t need to hold it: you&apos;ll get a message if the creator sells, liquidity is pulled, holders leave or it drops.</p>}

      <AgentVerdict mint={p.mint} />
      <MemoPanel mint={p.mint} />

      {/* Before you buy */}
      <div className="report-panel mt-6">
        <h3 className="text-[15px] font-semibold text-ink-strong">Before you buy</h3>
        <ul className="mt-3 space-y-2">
          {facts.map((f, i) => (
            <li key={i} className="flex gap-3 text-[14px] leading-6 text-ink">
              <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${f.tone === "bad" ? "bg-danger" : f.tone === "warn" ? "bg-[#d97706]" : "bg-success"}`} aria-hidden />
              {f.text}
            </li>
          ))}
        </ul>
      </div>

      {/* Market */}
      <div className="metrics market-metrics">
        <Metric label="Price" value={price(p.market.priceUsd)} />
        <Metric label="Market cap" value={big(p.market.marketCapUsd)} note={p.about.marketCapRank ? `rank #${p.about.marketCapRank}` : undefined} />
        <Metric label="Volume, 24h" value={big(p.market.volume24hUsd)} />
        <Metric label="Liquidity" value={big(p.market.liquidityUsd)} note={`${p.market.pools} pool${p.market.pools === 1 ? "" : "s"}`} />
        <Metric label="Holders" value={p.holders.count?.toLocaleString("en-US") ?? "–"} />
        <Metric label="GeckoTerminal score" value={p.about.gtScore !== null ? `${Math.round(p.about.gtScore)}/100` : "–"} note={p.about.gtVerified ? "info verified" : undefined} />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        {/* History */}
        <div className="report-panel">
          <h3 className="text-[15px] font-semibold text-ink-strong">Price history</h3>
          <PriceChart daily={p.history.daily} />
          <dl className="num mt-4 grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] sm:grid-cols-3">
            <Fact k="24 hours" v={signedPct(p.history.change.d1)} />
            <Fact k="7 days" v={signedPct(p.history.change.d7)} />
            <Fact k="30 days" v={signedPct(p.history.change.d30)} />
            <Fact k="Peak" v={p.history.peak ? `${price(p.history.peak.priceUsd)} · ${date(p.history.peak.date)}` : "–"} />
            <Fact k="From peak" v={p.history.fromPeakPct !== null ? signedPct(p.history.fromPeakPct) : "–"} />
            <Fact k="Low" v={p.history.low ? `${price(p.history.low.priceUsd)} · ${date(p.history.low.date)}` : "–"} />
            <Fact k="Since first trade" v={p.history.ran ? `${multipleText(p.history.ran.multiple)} (from ${price(p.history.ran.firstPrice)})` : "–"} />
            <Fact k="First traded" v={date(p.history.firstSeen)} />
            <Fact k="Age" v={age(p.history.ageDays)} />
            <Fact k="Launchpad" v={p.history.launchpad ? (p.history.launchpad.graduated ? `graduated ${date(p.history.launchpad.graduatedAt)}` : `${Math.round(p.history.launchpad.progressPct ?? 0)}% to graduating`) : "–"} />
          </dl>
        </div>

        {/* Holders + traders */}
        <div className="flex flex-col gap-6">
          <div className="report-panel">
            <h3 className="text-[15px] font-semibold text-ink-strong">Who holds it</h3>
            <HolderBar h={p.holders} />
          </div>
          <div className="report-panel">
            <h3 className="text-[15px] font-semibold text-ink-strong">Who already made money</h3>
            {p.traders.length ? (
              <ul className="mt-3 divide-y divide-hairline text-[13px]">
                {p.traders.map((t) => (
                  <li key={t.address} className="flex items-center justify-between gap-3 py-2">
                    <a href={`https://solscan.io/account/${t.address}`} target="_blank" rel="noreferrer" className="addr text-primary hover:underline">
                      {shortAddr(t.address)}
                      {t.isCreator && <span className="ml-1.5 rounded-sm bg-danger-fill px-1.5 text-[11px] text-on-danger">creator</span>}
                    </a>
                    <span className="num text-ink-subtle">
                      {t.buys} buys · {t.sells} sells
                    </span>
                    <span className={`num font-medium ${t.profitUsd >= 0 ? "text-success" : "text-danger"}`}>{t.profitUsd >= 0 ? "+" : "−"}{big(Math.abs(t.profitUsd))}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[13px] text-ink-subtle">CoinGecko has no trader data for this token.</p>
            )}
          </div>
        </div>
      </div>

      {/* Warnings */}
      <div className="report-panel mt-6">
        <h3 className="text-[15px] font-semibold text-ink-strong">All checks</h3>
        {rest.length ? (
          <ul className="mt-3 space-y-3">
            {rest.map((s) => (
              <li key={s.id} className="flex gap-3">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${LEVEL[s.severity].dot}`} aria-hidden />
                <div className="min-w-0">
                  <p className="text-[14px] font-medium text-ink-strong">{s.title}</p>
                  <p className="text-[14px] text-ink">{s.detail}</p>
                  {s.evidence.some((e) => e.href) && (
                    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
                      {s.evidence
                        .filter((e) => e.href)
                        .map((e) => (
                          <a key={e.label + e.href} href={e.href} target="_blank" rel="noreferrer" className="text-primary-hover hover:underline">
                            {e.label} ↗
                          </a>
                        ))}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[14px] text-ink">
            No red flags: the creator isn&apos;t selling, the issuer can&apos;t freeze, tax or take tokens, and liquidity and holders look stable. That&apos;s not a promise
            it will go up.
          </p>
        )}
      </div>

      {/* About */}
      <div className="report-panel mt-6">
        <h3 className="text-[15px] font-semibold text-ink-strong">About</h3>
        {p.about.description && <p className="mt-2 max-w-[760px] whitespace-pre-line text-[14px] leading-6 text-ink">{p.about.description}</p>}
        {p.about.categories.length > 0 && (
          <p className="mt-3 flex flex-wrap gap-1.5">
            {p.about.categories.map((c) => (
              <span key={c} className="rounded-sm bg-surface-2 px-2 py-0.5 text-[12px] text-ink">
                {c}
              </span>
            ))}
          </p>
        )}
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
          {p.about.websites.map((w) => (
            <Ext key={w} href={w} label={w.replace(/^https?:\/\//, "")} />
          ))}
          {p.about.twitter && <Ext href={`https://x.com/${p.about.twitter}`} label={`@${p.about.twitter}`} />}
          {p.about.telegram && <Ext href={`https://t.me/${p.about.telegram}`} label="Telegram" />}
          {p.about.discord && <Ext href={p.about.discord} label="Discord" />}
          {p.about.coingeckoId && <Ext href={`https://www.coingecko.com/en/coins/${p.about.coingeckoId}`} label="CoinGecko" />}
          {p.risk.facts.mainPool && <Ext href={`https://www.geckoterminal.com/solana/pools/${p.risk.facts.mainPool.address}`} label="Chart on GeckoTerminal" />}
          <Ext href={`https://solscan.io/token/${p.mint}`} label="Solscan" />
        </p>
        <p className="mt-4 text-[12px] text-ink-subtle">
          Checked {new Date(p.checkedAt).toLocaleString("en-GB")}. Links come from the token&apos;s own listing; anyone can add a website, so judge them with care. Data by CoinGecko API.
        </p>
      </div>
    </section>
  );
}

function PriceChart({ daily }: { daily: TokenProfile["history"]["daily"] }) {
  const [cursor, setCursor] = useState<number | null>(null);
  if (daily.length < 2) return <p className="mt-3 text-[13px] text-ink-subtle">Not enough trading history to draw a chart yet.</p>;
  const W = 640;
  const H = 160;
  const closes = daily.map((d) => d.close);
  // Log scale so a 100x run-up and a 95% fall are both readable.
  const ys = closes.map((c) => Math.log10(Math.max(c, 1e-12)));
  const min = Math.min(...ys);
  const max = Math.max(...ys);
  const span = max - min || 1;
  const pts = ys.map((y, i) => [(i / (ys.length - 1)) * W, H - 8 - ((y - min) / span) * (H - 16)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const peakI = ys.indexOf(max);
  const active = Math.min(cursor ?? daily.length - 1, daily.length - 1);
  return (
    <figure className="mt-3">
      <p className="chart-price num">{price(daily[active].close)} · {date(new Date(daily[active].t * 1000).toISOString())}</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-40 w-full cursor-crosshair" preserveAspectRatio="none"
        role="img" aria-label="Daily closing price, log scale" onPointerMove={e => {
          const rect = e.currentTarget.getBoundingClientRect();
          setCursor(Math.max(0, Math.round((e.clientX - rect.left) / rect.width * (daily.length - 1))));
        }} onPointerLeave={() => setCursor(null)}>
        <defs><pattern id="dots" width="6" height="6" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="1.4" fill="#ff9d64" />
        </pattern></defs>
        <path d={`${line} L${W},${H} L0,${H} Z`} fill="url(#dots)" />
        <path d={line} fill="none" stroke="#f2621a" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {cursor !== null && <line x1={pts[active][0]} x2={pts[active][0]} y1="0" y2={H} stroke="#222" strokeDasharray="4 4"/>}
        <circle cx={pts[peakI][0]} cy={pts[peakI][1]} r="4" fill="#111" />
      </svg>
      <figcaption className="mt-1 flex justify-between text-[11px] text-ink-subtle">
        <span>{date(new Date(daily[0].t * 1000).toISOString())}</span>
        <span>daily close, log scale · ● peak close</span>
        <span>today</span>
      </figcaption>
    </figure>
  );
}

function HolderBar({ h }: { h: TokenProfile["holders"] }) {
  const parts = [
    { k: "Top 10", v: h.top10Pct, c: "bg-danger" },
    { k: "11–20", v: h.next10Pct, c: "bg-[#d97706]" },
    { k: "21–40", v: h.next20Pct, c: "bg-[#eab308]" },
    { k: "Everyone else", v: h.restPct, c: "bg-success" },
  ].filter((x) => x.v !== null) as { k: string; v: number; c: string }[];
  if (!parts.length) return <p className="mt-2 text-[13px] text-ink-subtle">No holder breakdown available.</p>;
  return (
    <>
      <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-surface-2">
        {parts.map((x) => (
          <span key={x.k} className={x.c} style={{ width: `${x.v}%` }} />
        ))}
      </div>
      <ul className="num mt-3 grid grid-cols-2 gap-1 text-[13px]">
        {parts.map((x) => (
          <li key={x.k} className="flex items-center gap-2 text-ink">
            <span className={`h-2 w-2 rounded-full ${x.c}`} aria-hidden /> {x.k}: {x.v.toFixed(1)}%
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[12px] text-ink-subtle">
        Share of supply held by the largest wallets (liquidity pools included).{" "}
        {h.change24hPct !== null && `Holders ${signedPct(h.change24hPct)} in 24h${h.change7dPct !== null ? `, ${signedPct(h.change7dPct)} in 7 days` : ""}.`}
      </p>
    </>
  );
}

function Fact({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-ink-subtle">{k}</dt>
      <dd className="text-ink-strong">{v}</dd>
    </div>
  );
}

function Ext({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer nofollow" className="text-primary hover:underline">
      {label} ↗
    </a>
  );
}
