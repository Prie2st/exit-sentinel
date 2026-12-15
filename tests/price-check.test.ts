// The price check other agents call before a swap: allow / warn / block.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALIASES, decide, resolveMint } from "../src/lib/price-check";

describe("decide", () => {
  it("allows a quote close to market", () => assert.equal(decide(0.4, 1, 3).decision, "allow"));
  it("warns between the two limits", () => assert.equal(decide(1.8, 1, 3).decision, "warn"));
  it("blocks a quote far below market", () => assert.equal(decide(6.5, 1, 3).decision, "block"));
  it("warns when there is no market price to compare with", () => assert.equal(decide(null, 1, 3).decision, "warn"));
  it("warns when the quote is suspiciously better than market", () => assert.equal(decide(-8, 1, 3).decision, "warn"));
});

describe("resolveMint", () => {
  it("accepts SOL / USDC by name, any case", () => {
    assert.equal(resolveMint("sol"), ALIASES.SOL);
    assert.equal(resolveMint("USDC"), ALIASES.USDC);
  });
  it("accepts a mint address and rejects anything else", () => {
    assert.equal(resolveMint("B34nXKzCgsJb9ChLuSHPRpXLE3WFSWyeT8Cqkzzmpump"), "B34nXKzCgsJb9ChLuSHPRpXLE3WFSWyeT8Cqkzzmpump");
    assert.equal(resolveMint("not a token"), null);
  });
});
