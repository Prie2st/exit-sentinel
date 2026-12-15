// The Telegram screens: Telegram's size limits, navigation, pagination, filters, the
// policy editor and natural-language rules, Replay controls, performance states,
// forensics wording, alert actions, and image rendering. No message is sent anywhere.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { alertButtons } from "../src/lib/alerts";
import {
  REPLAY_DEFAULT,
  SCENARIOS,
  adjustPolicy,
  exitPicks,
  exitQuoteScreen,
  exitTokenScreen,
  exitWalletScreen,
  filterRadar,
  forensicsScreen,
  groupScreen,
  homeScreen,
  performanceScreen,
  policyScreen,
  radarScreen,
  replayMenu,
  replayScreen,
  replaySummary,
} from "../src/lib/bot-features";
import { cleanButtons, fitsCallback, MAX_TEXT, type Screen } from "../src/lib/bot-ui";
import { reportCard } from "../src/lib/cards";
import type { BalanceRow } from "../src/lib/coingecko";
import type { Call } from "../src/lib/outcomes";
import { presets, requestedPolicy } from "../src/lib/policy";
import type { PoolRow } from "../src/lib/coingecko";

const MINT = "B34nXKzCgsJb9ChLuSHPRpXLE3WFSWyeT8Cqkzzmpump";
const WALLET = "DuEVXPCXvxKb66UMzqgNom4hxxXgU38SSzvrHgTEFvVn";

/** Every screen must fit Telegram: text ≤ 4,096 chars, callback data ≤ 64 bytes, every button does something. */
function assertTelegramSafe(s: Screen) {
  assert.ok(s.html.length <= MAX_TEXT, `text is ${s.html.length} chars`);
  // Telegram HTML: only these tags; any other "<" must be escaped or the whole message is rejected.
  const stray = s.html.match(/<(?!\/?(b|i|u|s|code|pre|blockquote)>|a href="|\/a>)/);
  assert.equal(stray, null, `unescaped "<" near: ${stray ? s.html.slice(stray.index!, stray.index! + 30) : ""}`);
  for (const b of (s.buttons ?? []).flat()) {
    assert.ok(b.url || b.callback_data, `button "${b.text}" does nothing`);
    if (b.callback_data) assert.ok(fitsCallback(b.callback_data), `callback "${b.callback_data}" is over 64 bytes`);
  }
}

const pool = (over: Partial<PoolRow> = {}): PoolRow => ({
  address: "Pool1111111111111111111111111111111111111111",
  name: "NEW / SOL",
  dex: "pumpswap",
  reserveUsd: 50_000,
  createdAt: new Date(Date.now() - 2 * 3600e3).toISOString(),
  priceChange: { h1: -5, h6: 10, h24: 40 },
  tx: { h1: { buys: 10, sells: 5, buyers: 8, sellers: 4 }, h24: { buys: 100, sells: 80, buyers: 60, sellers: 40 } },
  volume: { h1: 1000, h24: 90_000 },
  ...over,
});
const radarItem = (i: number, labels: string[] = [], over: Partial<PoolRow> = {}) => ({ mint: MINT, symbol: `TOK${i}<b>`, pool: pool(over), sold: labels.includes("Creator sales") ? 1200 : null, tx: undefined, labels, delta: null, gain: null, previous: undefined, at: Date.now() });

describe("navigation", () => {
  it("home and every group fit Telegram and lead somewhere", () => {
    for (const s of [homeScreen(), groupScreen("wallet"), groupScreen("research"), groupScreen("monitor"), replayMenu()]) assertTelegramSafe(s);
  });
  it("every group screen has a way home", () => {
    for (const g of ["wallet", "research", "monitor"] as const) assert.ok(groupScreen(g).buttons!.flat().some((b) => b.callback_data === "nav:home"));
  });
  it("drops buttons Telegram would reject", () => {
    const rows = cleanButtons([[{ text: "ok", callback_data: "nav:home" }, { text: "too long", callback_data: "x".repeat(65) }]]);
    assert.deepEqual(rows[0].map((b) => b.text), ["ok"]);
  });
});

describe("Market Radar", () => {
  const items = Array.from({ length: 10 }, (_, i) =>
    radarItem(i, i % 3 === 0 ? ["Creator sales", "Sell pressure"] : [], i === 1 ? { createdAt: new Date(Date.now() - 20 * 3600e3).toISOString() } : i === 2 ? { createdAt: new Date(Date.now() - 10 * 60e3).toISOString() } : {}),
  );
  it("pages four pools at a time and clamps out-of-range pages", () => {
    assert.match(radarScreen(items, 0, "all", Date.now()).html, /page 1\/3/);
    assert.match(radarScreen(items, 99, "all", Date.now()).html, /page 3\/3/);
  });
  it("filters flagged, clean and fresh pools", () => {
    assert.equal(filterRadar(items, "flagged").length, 4);
    assert.equal(filterRadar(items, "clean").length, 6);
    assert.equal(filterRadar(items, "fresh").length, 9);
  });
  it("separates measured numbers from inferred labels, and escapes token names", () => {
    const html = radarScreen(items, 0, "all", Date.now()).html;
    assert.match(html, /Measured:/);
    assert.match(html, /Inferred: Creator sales/);
    assert.ok(html.includes("TOK0&lt;b&gt;") && !html.includes("TOK0<b>"));
  });
  it("is Telegram-safe on every page and filter", () => {
    for (const f of ["all", "clean", "flagged", "fresh"] as const) for (let p = 0; p < 3; p++) assertTelegramSafe(radarScreen(items, p, f, Date.now()));
  });
  it("says so when nothing matches", () => assert.match(radarScreen([], 0, "flagged", Date.now()).html, /No pools match/));
});

describe("Exit intelligence", () => {
  const row = (address: string, symbol: string, value: number): BalanceRow => ({ address, token_type: "token", name: symbol, symbol, decimals: 6, balance: "1000", price_usd: String(value / 1000), value_usd: String(value), total_reserve_in_usd: null });
  it("leaves out SOL and stablecoins and sorts by value", () => {
    const picks = exitPicks([row("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC", 5000), row("So11111111111111111111111111111111111111112", "SOL", 9000), row(MINT, "FIONA", 1500), row(WALLET, "BIG", 3000), row("Dust111111111111111111111111111111111111111", "DUST", 0.2)]);
    assert.deepEqual(picks.map((p) => p.symbol), ["BIG", "FIONA"]);
  });
  const pick = { mint: MINT, symbol: "FIONA", balance: 7_120_003, decimals: 6, priceUsd: 0.0002, valueUsd: 1424 };
  const rows = [25, 50, 75, 100].map((pct) => ({ pct, amount: (pick.balance * pct) / 100, outUsdc: 14.24 * pct * (1 - pct / 1500), minUsdc: 14.24 * pct * (1 - pct / 1500), marketUsd: 14.24 * pct, gapPct: pct / 15, impactPct: null }));
  it("warns when selling everything costs 3% or more, and never offers to execute", () => {
    const s = exitQuoteScreen(WALLET, pick, rows, Date.now());
    assert.match(s.html, /Selling it all at once costs about <b>6\.7%/);
    assert.match(s.html, /Nothing is executed from Telegram/);
    assert.ok(s.buttons!.flat().some((b) => b.url?.includes(`/exit?mint=${MINT}&wallet=${WALLET}`)));
    assertTelegramSafe(s);
  });
  it("hides the minimum column when it equals the quote", () => assert.doesNotMatch(exitQuoteScreen(WALLET, pick, rows, Date.now()).html, /Min /));
  it("shows unavailable routes instead of numbers", () => assert.match(exitQuoteScreen(WALLET, pick, [{ ...rows[0], outUsdc: null, error: "no route" }], Date.now()).html, /no route/));
  it("wallet and token pickers are Telegram-safe", () => {
    assertTelegramSafe(exitWalletScreen([WALLET, WALLET]));
    assertTelegramSafe(exitTokenScreen(WALLET, [pick, pick, pick]));
  });
});

describe("protection policy", () => {
  it("parses the natural-language rule from the brief", () => {
    const p = requestedPolicy("Alert me if liquidity drops by 20%, the creator sells more than $5,000, or my exit cost exceeds 4%", presets.balanced);
    assert.deepEqual(p, { ...presets.balanced, liquidity: 20, creator: 5000, cost: 4 });
  });
  it("rejects anything outside the grammar instead of guessing", () => {
    assert.equal(requestedPolicy("Alert me if the moon is full", presets.balanced), null);
    assert.equal(requestedPolicy("sell everything now", presets.balanced), null);
    assert.equal(requestedPolicy("Alert me if liquidity drops by $20", presets.balanced), null);
  });
  it("buttons stay within the supported range", () => {
    let p = { ...presets.balanced, drop: 5 };
    p = adjustPolicy(p, "drop", 0);
    assert.equal(p.drop, 5);
    assert.equal(adjustPolicy({ ...presets.balanced, creator: 1000 }, "creator", 1).creator, 2000);
  });
  it("shows unsaved changes with Save and Discard, and is Telegram-safe", () => {
    const s = policyScreen({ ...presets.balanced, custom: true }, { ...presets.balanced, cost: 4 });
    assert.match(s.html, /unsaved changes/);
    assert.ok(s.buttons!.flat().some((b) => b.callback_data === "po:save"));
    assertTelegramSafe(s);
    assertTelegramSafe(policyScreen({ ...presets.aggressive, custom: true }, null));
  });
});

describe("Replay", () => {
  it("finds the first warning and the next-close exit", () => {
    const r = replaySummary({ ...REPLAY_DEFAULT, i: 0, threshold: 20 });
    assert.ok(r.first >= 0);
    assert.equal(r.exitIndex, r.first + 1);
    assert.ok(r.frames[r.first].loss >= 20);
  });
  it("labels the result hypothetical and is Telegram-safe for every setting", () => {
    for (let i = 0; i < SCENARIOS.length; i++)
      for (const threshold of [10, 20, 30, 40])
        for (const day of [null, 0, 5]) {
          const s = replayScreen({ i, threshold, stake: 1000, cost: 3, day });
          assert.match(s.html, /hypothetical/i);
          assertTelegramSafe(s);
        }
  });
  it("says when no warning would have fired", () => {
    const flat = replaySummary({ ...REPLAY_DEFAULT, threshold: 40, i: 1 });
    const s = replayScreen({ ...REPLAY_DEFAULT, threshold: 40, i: 1 });
    if (flat.first < 0) assert.match(s.html, /no warning/);
    else assert.match(s.html, /would have warned/);
  });
});

describe("performance", () => {
  const now = Date.now();
  const call = (over: Partial<Call>): Call => ({ mint: MINT, symbol: "AAA", at: now - 30 * 3600e3, action: "exit", by: "ai", signal: "x", kind: "risk", price: 1, samples: {}, ...over });
  it("shows an honest empty state", () => assert.match(performanceScreen([], 7).html, /not enough completed alerts yet/));
  it("counts a 24h fall of 10%+ as a hit, and keeps the baseline separate", () => {
    const s = performanceScreen([call({ samples: { 24: { at: now, change: -15 } } }), call({ samples: { 24: { at: now, change: -2 } } }), call({ kind: "drop", samples: { 24: { at: now, change: -12 } } })], 7);
    assert.match(s.html, /Outpost warnings: <b>1\/2<\/b> hits \(50%\)/);
    assert.match(s.html, /Baseline \(price-drop alerts\): <b>1\/1<\/b>/);
    assertTelegramSafe(s);
  });
  it("filters by period", () => assert.match(performanceScreen([call({ at: now - 3 * 24 * 3600e3 })], 1).html, /0 alerts recorded/));
});

describe("forensics", () => {
  const inv = {
    symbol: "FI<ON>A",
    trades: 300,
    nodes: [
      { address: WALLET, creator: true, pct: null, sales: [], funding: [{ source: MINT, tx: "tx1" }] },
      { address: MINT, creator: false, pct: 5.2, sales: [{ at: new Date().toISOString(), tx: "tx2", from: MINT, sold: true, volumeUsd: 900 }], funding: null },
    ],
    links: [{ i: 0, j: 1, shared: undefined, direct: "tx1", sale: undefined }],
  };
  it("shows observed links with their transaction and says correlation isn't proof", () => {
    const s = forensicsScreen(MINT, inv);
    assert.match(s.html, /direct SOL transfer/);
    assert.match(s.html, /solscan\.io\/tx\/tx1/);
    assert.match(s.html, /correlation, not proof/);
    assert.match(s.html, /funding: RPC unavailable/);
    assert.ok(s.html.includes("FI&lt;ON&gt;A"));
    assertTelegramSafe(s);
  });
  it("says so when no links were found", () => assert.match(forensicsScreen(MINT, { ...inv, links: [] }).html, /None found/));
});

describe("alerts", () => {
  it("offer check, exit, forensics, report, mute and policy, all within Telegram's limits", () => {
    const rows = alertButtons(MINT, WALLET);
    const all = rows.flat();
    for (const want of [`k:${MINT}`, `fo:${MINT}`, `rep:${MINT}`, `mute:${MINT}`, "po:menu"]) assert.ok(all.some((b) => b.callback_data === want), want);
    for (const b of all) if (b.callback_data) assert.ok(fitsCallback(b.callback_data));
  });
});

describe("image cards", () => {
  it("renders a PNG report", async () => {
    const png = await reportCard({ symbol: "TEST", name: "Test", mint: MINT, action: "watch", reason: "Holders are leaving.", stats: [{ label: "Price", value: "$1.00" }], warnings: [], qr: "data:image/gif;base64,R0lGODlhAQABAAAAACw=", at: "2026-12-15 00:00 UTC" });
    assert.deepEqual([...new Uint8Array(png).slice(0, 4)], [0x89, 0x50, 0x4e, 0x47]);
  });
});

describe("webhook security", () => {
  it("refuses updates without the right secret", async () => {
    const { POST } = await import("../src/app/api/telegram/route");
    process.env.TELEGRAM_WEBHOOK_SECRET = "right-secret";
    const body = JSON.stringify({ update_id: 1, message: { chat: { id: 1 }, text: "/menu" } });
    const none = await POST(new Request("http://x/api/telegram", { method: "POST", body }));
    const wrong = await POST(new Request("http://x/api/telegram", { method: "POST", body, headers: { "x-telegram-bot-api-secret-token": "nope" } }));
    assert.equal(none.status, 403);
    assert.equal(wrong.status, 403);
  });
});
