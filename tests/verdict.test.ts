// The agent's call when Gemini isn't available: fixed rules over the same evidence.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Explanation } from "../src/lib/explain";
import { factSheet, rulesVerdict } from "../src/lib/verdict";
import { signal, token } from "./helpers";

const trades = (over: Partial<Explanation> = {}): Explanation => ({
  windowHours: 2,
  soldUsd: 5000,
  boughtUsd: 1000,
  sellers: 20,
  buyers: 5,
  top: [],
  token24h: -40,
  market: { solChange24h: -2, marketChange24h: -1 },
  ...over,
});

describe("rulesVerdict", () => {
  it("says get out when a token can't be sold", () => {
    assert.equal(rulesVerdict(token({ signals: [signal("honeypot", "critical")] }), null).action, "exit");
  });

  it("says get out when the creator is selling", () => {
    assert.equal(rulesVerdict(token({ signals: [signal("creator-selling", "high")] }), null).action, "exit");
  });

  it("says get out on a big fall of the token's own with money leaving", () => {
    const t = token({ facts: { priceChange: { h1: -10, h6: -25, h24: -40 } } });
    assert.equal(rulesVerdict(t, trades()).action, "exit");
  });

  it("says no action when the token just moves with the market", () => {
    const t = token({ facts: { priceChange: { h1: -1, h6: -2, h24: -3 } } });
    assert.equal(rulesVerdict(t, trades({ token24h: -3, soldUsd: 900, boughtUsd: 1000 })).action, "hold");
  });

  it("says watch for a serious but not urgent warning", () => {
    const v = rulesVerdict(token({ signals: [signal("freeze", "high")] }), null);
    assert.equal(v.action, "watch");
    assert.equal(v.by, "rules");
  });

  it("says no action when nothing is wrong", () => {
    assert.equal(rulesVerdict(token(), null).action, "hold");
  });
});

describe("factSheet", () => {
  it("gives the model only measured facts, with no wallet addresses", () => {
    const t = token({ signals: [signal("creator-selling", "high")] });
    const sheet = factSheet(t, trades({ top: [{ wallet: "Wa11et111111111111111111111111111111111111", who: "the creator", soldUsd: 3000, txs: ["tx1"] }] }));
    assert.equal(sheet.warnings.length, 1);
    assert.deepEqual(sheet.recentTrading?.biggestSellers, [{ who: "the creator", soldUsd: 3000 }]);
    assert.ok(!JSON.stringify(sheet).includes("Wa11et1111"));
  });
});
