// The memo's citations: every [F#] becomes a numbered link to the data behind it.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { memoHtml, splitCitations, type Memo } from "../src/lib/memo";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const memo: Memo = {
  mint: "Mint1111111111111111111111111111111111111111",
  symbol: "TEST",
  name: "Test Token",
  verdict: { action: "watch", reason: "Holders are leaving.", by: "rules" },
  summary: "Price is $1 [F1] and liquidity is thin [F2].",
  sections: [{ title: "Who holds it", body: "Top wallets hold 60% [F3] <b>not html</b> [F9]." }],
  facts: [
    { id: "F1", text: "Price $1", source: { label: "GT", href: "https://example.com/price" } },
    { id: "F2", text: "Liquidity $5k", source: { label: "GT", href: "https://example.com/liq" } },
    { id: "F3", text: "Top 10 hold 60%", source: { label: "GT", href: "https://example.com/holders" } },
  ],
  category: null,
  peers: [],
  visual: { tiles: [], peak: null, holders: null, moves: [], checks: [] },
  by: "ai",
  writtenAt: "2026-12-15T00:00:00Z",
};

describe("memoHtml", () => {
  const html = memoHtml(memo, esc);
  it("turns each cited figure into a link to its own source", () => {
    assert.ok(html.includes('<a href="https://example.com/price">$1</a>'));
    assert.ok(html.includes('<a href="https://example.com/holders">60%</a>'));
  });
  it("shows no citation markers", () => assert.ok(!/\[F?\d+\]/.test(html)));
  it("drops citations to facts that don't exist", () => assert.ok(!html.includes("[F9]") && !html.includes("[9]")));
  it("escapes text written by the model", () => assert.ok(html.includes("&lt;b&gt;not html&lt;/b&gt;")));
  it("starts with the agent's call", () => assert.ok(html.split("\n")[1].includes("Watch closely")));
  it("draws the holder split as a text chart", () => {
    const withChart = memoHtml({ ...memo, visual: { ...memo.visual, holders: { top10: 60, next10: 10, next20: 10, rest: 20, factId: "F3" } } }, esc);
    assert.match(withChart, /<pre>Top 10 ██████░░░░  60\.0%/);
  });
});

describe("splitCitations", () => {
  it("splits grouped citations so each becomes a link", () => assert.equal(splitCitations("powers [F17, F18,F19]."), "powers [F17][F18][F19]."));
  it("leaves single citations alone", () => assert.equal(splitCitations("price [F1]"), "price [F1]"));
});
