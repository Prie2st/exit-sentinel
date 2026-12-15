// Shared between server and browser.

export type Severity = "critical" | "high" | "medium" | "low";
export const SEVERITY_RANK: Record<Severity, number> = { critical: 3, high: 2, medium: 1, low: 0 };

export type Evidence = { label: string; href?: string };

export type Signal = {
  id: string; // stable key, e.g. "creator-selling"
  severity: Severity;
  title: string; // "The creator is selling"
  detail: string; // one or two plain sentences with the numbers
  evidence: Evidence[];
};

export type TokenRisk = {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  balance: number;
  valueUsd: number;
  priceUsd: number | null;
  level: Severity; // worst signal, or "low" when nothing stands out
  signals: Signal[];
  facts: {
    liquidityUsd: number | null;
    lockedLiquidityPct: number | null;
    priceChange: { h1: number; h6: number; h24: number } | null;
    holders: number | null;
    holdersChange24hPct: number | null;
    holdersChange7dPct: number | null;
    top10Pct: number | null;
    creatorSales24h?: number | null;
    creator: string | null;
    creatorHoldingPct: number | null;
    creatorHoldingSource?: "solana" | "coingecko" | null; // where the creator's share was read
    mainPool: { address: string; name: string; dex: string } | null;
    program?: "token" | "token-2022" | null; // which Solana token program the mint uses
    topHolders?: { address: string; pct: number }[]; // largest holders, pools excluded
  };
  error?: string;
};

export type WalletScan = {
  wallet: string;
  scannedAt: string;
  totalValueUsd: number;
  atRiskValueUsd: number; // value held in tokens rated high or critical
  tokens: TokenRisk[]; // worst first
  skipped: { symbol: string; reason: string }[];
};
