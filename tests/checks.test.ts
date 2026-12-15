// The token check's calculations, scam-airdrop warnings and market context.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { marketLine, marketVerdict } from "../src/lib/explain";
import { receiptWarning, type Receipt } from "../src/lib/incoming";
import { alreadyRan, maxFromQuotes, multipleText } from "../src/lib/sizing";

const day = (iso: string) => Date.parse(iso) / 1000;

describe("alreadyRan", () => {
  const candles = [
    [day("2026-11-19T00:00:00Z"), 0.0001, 0.0002, 0.00009, 0.00015, 1000],
    [day("2026-11-20T00:00:00Z"), 0.00015, 0.001, 0.00014, 0.0008, 5000],
  ];
  it("measures from the first trade when the candles reach the launch", () => {
    const r = alreadyRan(candles, "2026-11-19T20:53:29Z", 0.0005);
    assert.ok(r);
    assert.equal(r.firstPrice, 0.0001);
    assert.equal(Math.round(r.multiple), 5);
  });
  it("refuses when the candles start long after the launch (old tokens)", () => {
    assert.equal(alreadyRan(candles, "2023-01-05T08:16:55Z", 0.0005), null);
  });
  it("handles missing data", () => {
    assert.equal(alreadyRan([], "2026-11-19T00:00:00Z", 1), null);
    assert.equal(alreadyRan(candles, null, 1), null);
    assert.equal(alreadyRan(candles, "2026-11-19T00:00:00Z", null), null);
  });
});

describe("multipleText", () => {
  it("words multiples plainly", () => {
    assert.equal(multipleText(44), "44×");
    assert.equal(multipleText(6.63), "6.6×");
    assert.equal(multipleText(1), "about the same");
    assert.equal(multipleText(0.014), "−99%");
  });
});

describe("maxFromQuotes (suggested max position from live sell quotes)", () => {
  it("finds the size where the extra cost crosses 2%", () => {
    // $100 costs 1% (fees), $1,000 costs 2.5% (1.5% extra), $5,000 costs 9% (8% extra)
    const r = maxFromQuotes([
      { usd: 100, outPerUsd: 0.99 },
      { usd: 1000, outPerUsd: 0.975 },
      { usd: 5000, outPerUsd: 0.91 },
    ]);
    assert.ok(r);
    assert.equal(r.capped, false);
    assert.ok(r.maxUsd > 1000 && r.maxUsd < 5000, `got ${r.maxUsd}`);
  });
  it("says 'at least' when even the largest size stays cheap", () => {
    const r = maxFromQuotes([
      { usd: 100, outPerUsd: 0.997 },
      { usd: 25000, outPerUsd: 0.99 },
    ]);
    assert.deepEqual(r, { maxUsd: 25000, capped: true });
  });
  it("needs at least two quotes", () => {
    assert.equal(maxFromQuotes([{ usd: 100, outPerUsd: 0.99 }]), null);
  });
});

describe("receiptWarning (things that arrive in a wallet)", () => {
  const r = (over: Partial<Receipt>): Receipt => ({ kind: "token", mint: "M", amount: 1, name: "Token", symbol: "TKN", sender: "S", signature: "T", valueUsd: 5, ...over });
  it("flags names that point to a website or promise a reward", () => {
    assert.match(receiptWarning(r({ name: "Claim at visit-bonk.com" }))!, /scam/);
    assert.match(receiptWarning(r({ kind: "nft", name: "$500 AIRDROP voucher" }))!, /scam/);
  });
  it("flags SOL dust as possible address poisoning", () => {
    assert.match(receiptWarning(r({ kind: "sol", amount: 0.0005, name: "Solana", symbol: "SOL" }))!, /address poisoning/);
  });
  it("warns about unsolicited NFTs, unpriced tokens and suspiciously valuable tokens", () => {
    assert.match(receiptWarning(r({ kind: "nft", name: "CAT", valueUsd: null }))!, /NFT/);
    assert.match(receiptWarning(r({ valueUsd: null }))!, /no market price/);
    assert.match(receiptWarning(r({ valueUsd: 27_494 }))!, /don't trust the value/);
  });
  it("stays quiet for ordinary arrivals", () => {
    assert.equal(receiptWarning(r({ kind: "sol", amount: 1.2, name: "Solana", symbol: "SOL", valueUsd: 70 })), null);
    assert.equal(receiptWarning(r({ valueUsd: 20 })), null);
  });
});

describe("market context", () => {
  const market = { solChange24h: -4, marketChange24h: -4.2 };
  it("tells a token's own move from the market's", () => {
    assert.equal(marketVerdict(-99.8, market), "own");
    assert.equal(marketVerdict(-6.8, market), "with-market");
    assert.equal(marketVerdict(null, market), null);
    assert.equal(marketVerdict(-10, { solChange24h: null, marketChange24h: null }), null);
  });
  it("writes one plain line", () => {
    assert.match(marketLine({ token24h: -99.8, market })!, /this token's own/);
    assert.match(marketLine({ token24h: -5, market })!, /moving with the market/);
  });
});
