// New-pool scout: which new tokens are dropped, and why.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_RULES, dropReason } from "../src/lib/scout";

const pool = (over: { reserveUsd?: number; volume?: number; sells?: number } = {}) => ({
  pool: {
    reserveUsd: over.reserveUsd ?? 50_000,
    volume: { h1: 0, h24: over.volume ?? 100_000 },
    tx: { h1: { buys: 0, sells: 0, buyers: 0, sellers: 0 }, h24: { buys: 500, sells: over.sells ?? 400, buyers: 300, sellers: 200 } },
  },
});
const clean = { mint_authority: "no", freeze_authority: "no", is_honeypot: "no", holders: 2000, top10Pct: 25 };

describe("dropReason", () => {
  it("passes a token with revoked powers, real liquidity and spread-out holders", () => assert.equal(dropReason(pool(), clean, DEFAULT_RULES), null));
  it("drops a live mint authority", () => assert.match(dropReason(pool(), { ...clean, mint_authority: "Abc" }, DEFAULT_RULES)!, /Mint authority/));
  it("drops a live freeze authority", () => assert.match(dropReason(pool(), { ...clean, freeze_authority: "Abc" }, DEFAULT_RULES)!, /Freeze authority/));
  it("drops honeypots first", () => assert.match(dropReason(pool(), { ...clean, is_honeypot: "yes", mint_authority: "Abc" }, DEFAULT_RULES)!, /honeypot/));
  it("drops thin liquidity", () => assert.equal(dropReason(pool({ reserveUsd: 2000 }), clean, DEFAULT_RULES), "Thin liquidity"));
  it("drops a token nobody has managed to sell", () => assert.match(dropReason(pool({ sells: 0 }), clean, DEFAULT_RULES)!, /Nobody has sold/));
  it("drops heavy concentration", () => assert.match(dropReason(pool(), { ...clean, top10Pct: 80 }, DEFAULT_RULES)!, /Top 10/));
  it("doesn't drop when holder data isn't in yet", () => assert.equal(dropReason(pool(), { ...clean, holders: null, top10Pct: null }, DEFAULT_RULES), null));
});
