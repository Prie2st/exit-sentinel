import type { Severity, Signal, TokenRisk } from "../src/lib/types";

export const signal = (id: string, severity: Severity, extra: Partial<Signal> = {}): Signal => ({
  id,
  severity,
  title: `Title ${id}`,
  detail: `Detail ${id}`,
  evidence: [],
  ...extra,
});

/** A token with sensible defaults; override what a test cares about. */
export function token(over: Omit<Partial<TokenRisk>, "facts"> & { facts?: Partial<TokenRisk["facts"]> } = {}): TokenRisk {
  const { facts, ...rest } = over;
  const signals = rest.signals ?? [];
  return {
    mint: "Mint1111111111111111111111111111111111111111",
    symbol: "TEST",
    name: "Test Token",
    image: null,
    balance: 1000,
    valueUsd: 500,
    priceUsd: 1,
    level: signals[0]?.severity ?? "low",
    signals,
    ...rest,
    facts: {
      liquidityUsd: 100_000,
      lockedLiquidityPct: null,
      priceChange: { h1: 0, h6: 0, h24: 0 },
      holders: 1000,
      holdersChange24hPct: null,
      holdersChange7dPct: null,
      top10Pct: null,
      creator: null,
      creatorHoldingPct: null,
      mainPool: null,
      ...facts,
    },
  };
}
