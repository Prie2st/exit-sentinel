import { test } from "node:test";
import assert from "node:assert/strict";
import { applyCost, diff } from "../src/lib/alerts";
import {
  parsePolicy,
  requestedPolicy,
  presets,
  policyCode,
} from "../src/lib/policy";
import { connections, type NodeData } from "../src/lib/links";
import { sampleCall, hour, scores, type Call } from "../src/lib/outcomes";
import { simulate } from "../src/lib/replay";
import { token } from "./helpers";

test("Replay uses only trailing highs and fills on the following close with costs", () => {
  const days = [10, 15, 12, 9, 50].map((close, t) => ({ close, t, volume: 1 }));
  const all = simulate(days, 20, 1000, 5);
  assert.deepEqual(all.slice(0, 3), simulate(days.slice(0, 3), 20, 1000, 5));
  assert.equal(all[2].first, 2);
  assert.equal(all[2].exit, null);
  assert.equal(all[3].exit, 855);
  assert.equal(all[4].exit, 855);
  assert.equal(all[4].hold, 5000);
});
const c: Call = {
  mint: "test",
  symbol: "T",
  at: 0,
  action: "exit",
  by: "ai",
  signal: "example",
  kind: "risk",
  price: 100,
  samples: {},
};
test("A late observation never backfills an earlier outcome", () => {
  const early = sampleCall(c, 95, 0.9 * hour);
  assert.deepEqual(early.samples, {});
  const late = sampleCall(early, 90, 6.2 * hour);
  assert.equal(late.samples[1], undefined);
  assert.equal(late.samples[6].at, 6.2 * hour);
  assert.equal(sampleCall(late, 10, 6.3 * hour).samples[6].at, 6.2 * hour);
  assert.equal(sampleCall(late, 30, 25 * hour).samples[24], undefined);
});
test("Scores include losing calls but exclude missing and pending samples", () => {
  const hit = sampleCall(sampleCall(c, 80, hour), 90, 24 * hour);
  const miss = sampleCall(c, 140, 24.2 * hour);
  const missing = sampleCall({ ...c, price: null }, 1, 24 * hour);
  const result = scores([hit, miss, missing, c]);
  assert.equal(result.n, 2);
  assert.equal(result.rate, 50);
  assert.equal(result.lead, 1);
  assert.equal(scores([c]).rate, null);
});
test("Policy drafts validate units and keep defaults before confirmation", () => {
  const p = requestedPolicy(
    "Alert me whenever a creator sells more than $2,000, or when selling my position would cost more than 5%.",
    presets.conservative,
  );
  assert.deepEqual(p, { drop: 10, liquidity: 15, creator: 2000, cost: 5 });
  assert.equal(
    requestedPolicy("Alert me if exit costs over $5", presets.balanced),
    null,
  );
  assert.equal(parsePolicy("10 20 300 101"), null);
  for (const preset of Object.values(presets))
    assert.deepEqual(parsePolicy(policyCode(preset)), preset);
});
test("Custom creator, liquidity and cost triggers respect repeated observations", () => {
  const t = token({ facts: { liquidityUsd: 800, creatorSales24h: 700 } });
  const base = diff([token({ facts: { liquidityUsd: 1000 } })], null).next;
  const p = presets.conservative;
  const a = diff([t], base, p.drop, p);
  assert.equal(a.findings[0].lines.length, 2);
  applyCost(t, a.findings, a.next[t.mint], 4, p.cost);
  assert.equal(a.findings[0].lines.length, 3);
  const b = diff([t], a.next, p.drop, p);
  applyCost(t, b.findings, b.next[t.mint], 5, p.cost);
  assert.equal(b.findings.length, 0);
  applyCost(t, b.findings, b.next[t.mint], 1, p.cost);
  applyCost(t, b.findings, b.next[t.mint], 3, p.cost);
  assert.equal(b.findings.length, 1);
});
test("Graph distinguishes direct transfers, common senders and timed sales", () => {
  const make = (address: string, source: string): NodeData => ({
    address,
    creator: false,
    pct: 4,
    sales: [],
    funding: [{ source, tx: address }],
  });
  const a = make("A", "F"),
    b = make("B", "F"),
    d = make("D", "B");
  assert.equal(connections([a, b])[0].shared, "F");
  assert.equal(connections([b, d])[0].direct, "D");
  assert.equal(connections([a, d]).length, 0);
  const sale = {
    tx: "one",
    at: "2026-01-01T01:00:00Z",
    sold: true,
    from: "A",
    volumeUsd: 100,
  };
  a.sales = [sale];
  d.sales = [{ ...sale, tx: "two", at: "2026-01-01T01:05:00Z" }];
  assert.equal(connections([a, d])[0].sale, "one");
  d.sales[0].tx = "one";
  assert.equal(connections([a, d]).length, 0);
});
