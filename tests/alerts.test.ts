// When does the watcher message someone? Only about what's new and serious.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { diff } from "../src/lib/alerts";
import type { SeenToken } from "../src/lib/store";
import { signal, token } from "./helpers";

const seenOf = (over: Partial<SeenToken> = {}): Record<string, SeenToken> => ({
  [token().mint]: { signals: [], liquidityUsd: 100_000, holders: 1000, priceRef: 1, ...over },
});

describe("diff (what's new since the last check)", () => {
  it("on the first check, records a baseline and only reports critical signals", () => {
    const t = token({ signals: [signal("creator-selling", "critical"), signal("freeze", "high")] });
    const { findings, next } = diff([t], null);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].lines.length, 1);
    assert.match(findings[0].lines[0], /creator-selling/);
    assert.deepEqual(next[t.mint].signals.sort(), ["creator-selling", "freeze"]);
  });

  it("reports a high signal that wasn't there last time, and never repeats it", () => {
    const t = token({ signals: [signal("freeze", "high")] });
    const first = diff([t], seenOf());
    assert.equal(first.findings.length, 1);
    assert.equal(first.findings[0].risk, true);
    const again = diff([t], first.next);
    assert.equal(again.findings.length, 0);
  });

  it("ignores medium and low signals", () => {
    const t = token({ signals: [signal("thin-exit", "medium")] });
    assert.equal(diff([t], seenOf()).findings.length, 0);
  });

  it("alerts when liquidity falls 30% or more since the last check", () => {
    const t = token({ facts: { liquidityUsd: 60_000 } });
    const { findings } = diff([t], seenOf({ liquidityUsd: 100_000 }));
    assert.equal(findings.length, 1);
    assert.match(findings[0].lines[0], /Liquidity was pulled/);
    assert.equal(diff([token({ facts: { liquidityUsd: 80_000 } })], seenOf()).findings.length, 0);
  });

  it("alerts when holders fall 5% or more", () => {
    const { findings } = diff([token({ facts: { holders: 900 } })], seenOf({ holders: 1000 }));
    assert.match(findings[0].lines[0], /Holders are leaving fast/);
  });

  it("alerts on a price drop past the chat's level, then resets the reference", () => {
    const t = token({ priceUsd: 0.75 });
    const { findings, next } = diff([t], seenOf({ priceRef: 1 }), 20);
    assert.equal(findings.length, 1);
    assert.equal(findings[0].drop, true);
    assert.equal(findings[0].risk, false);
    assert.match(findings[0].lines[0], /Down 25%/);
    assert.equal(next[t.mint].priceRef, 0.75); // the next alert needs another 20% fall
    assert.equal(diff([token({ priceUsd: 0.85 })], seenOf({ priceRef: 1 }), 20).findings.length, 0);
  });

  it("raises the price reference when the price makes a new high", () => {
    const { next } = diff([token({ priceUsd: 2 })], seenOf({ priceRef: 1 }));
    assert.equal(next[token().mint].priceRef, 2);
  });

  it("escapes HTML in signal text, so a token name can't inject markup", () => {
    const t = token({ signals: [signal("x", "critical", { title: "<a href='evil'>click</a>" })] });
    const line = diff([t], null).findings[0].lines[0];
    assert.ok(!line.includes("<a href"));
    assert.ok(line.includes("&lt;a href"));
  });
});

describe("incoming lookups", () => {
  it("return what finished by the deadline instead of waiting for slow lookups", async () => {
    const { pool } = await import("../src/lib/incoming");
    const wait = (ms: number, v: number) => () => new Promise<number>((r) => setTimeout(() => r(v), ms));
    const t = Date.now();
    const out = await pool([wait(10, 1), wait(10, 2), wait(5000, 3), wait(10, 4)], 2, Date.now() + 300);
    assert.ok(Date.now() - t < 1000, "returned at the deadline");
    assert.deepEqual(out.sort(), [1, 2, 4]);
  });
});
