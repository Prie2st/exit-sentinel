// Tools Outpost offers to other AI agents over MCP (see /api/mcp). Each tool is a
// thin wrapper around the same code the website and the Telegram bot use.

import "server-only";
import { explainMove } from "./explain";
import { priceCheck } from "./price-check";
import { scanToken } from "./risk";
import { agentVerdict } from "./verdict";
import { writeMemo } from "./memo";
import { DEFAULT_RULES, scout } from "./scout";

export type McpTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (args: Record<string, unknown>) => Promise<unknown>;
};

const str = (v: unknown) => (typeof v === "string" ? v : "");
const numOrUndef = (v: unknown) => (v === undefined || v === null || v === "" ? undefined : Number(v));

export const TOOLS: McpTool[] = [
  {
    name: "price_check",
    description:
      "Before swapping on Solana, compare a live Jupiter quote with CoinGecko's on-chain market price. Returns decision allow / warn / block, how far the quote is from market (gapPct), the reason and the sources. Call it before every swap and do not trade on 'block'.",
    inputSchema: {
      type: "object",
      properties: {
        input: { type: "string", description: "Token to sell: Solana mint address, or SOL / USDC / USDT." },
        output: { type: "string", description: "Token to buy: Solana mint address, or SOL / USDC / USDT." },
        amount: { type: "number", description: "How many input tokens to sell (whole tokens, not raw units)." },
        warnPct: { type: "number", description: "Warn when the quote is this % worse than market. Default 1." },
        blockPct: { type: "number", description: "Block when the quote is this % worse than market. Default 3." },
      },
      required: ["input", "output", "amount"],
    },
    run: (a) => priceCheck({ input: str(a.input), output: str(a.output), amount: Number(a.amount), warnPct: numOrUndef(a.warnPct), blockPct: numOrUndef(a.blockPct) }),
  },
  {
    name: "token_risk",
    description:
      "Risk check for one Solana token: every warning Outpost found (creator selling, liquidity, holders leaving, Token-2022 traps, freeze and mint powers) with evidence links, the key facts, and Outpost's call: exit / watch / hold with a one-sentence reason.",
    inputSchema: {
      type: "object",
      properties: { mint: { type: "string", description: "The token's Solana mint address." } },
      required: ["mint"],
    },
    run: async (a) => {
      const t = await scanToken(str(a.mint));
      const ex = await explainMove(t).catch(() => null);
      const verdict = await agentVerdict(t, ex);
      return {
        token: { mint: t.mint, symbol: t.symbol, name: t.name, priceUsd: t.priceUsd },
        verdict,
        level: t.level,
        warnings: t.signals.map((s) => ({ severity: s.severity, title: s.title, detail: s.detail, evidence: s.evidence })),
        facts: t.facts,
        report: `https://getoutpost.vercel.app/token?mint=${t.mint}`,
      };
    },
  },
  {
    name: "token_memo",
    description:
      "Due-diligence memo on one Solana token: price history, liquidity and exit size, holder concentration, security flags and same-category peers from CoinGecko. Every figure is a numbered fact with a source link; the memo text cites them as [F3]. Takes up to 40 seconds.",
    inputSchema: {
      type: "object",
      properties: { mint: { type: "string", description: "The token's Solana mint address." } },
      required: ["mint"],
    },
    run: (a) => writeMemo(str(a.mint)),
  },
  {
    name: "new_pool_scout",
    description:
      "Screen Solana pools opened in the last 24 hours (CoinGecko megafilter) against risk rules: drops tokens with live mint or freeze authority, honeypots, thin liquidity, little trading, no successful sells, few holders or heavy top-10 concentration. Returns the pools that passed with reasons, and counts of what was dropped and why.",
    inputSchema: {
      type: "object",
      properties: {
        minLiquidityUsd: { type: "number", description: `Default ${DEFAULT_RULES.minLiquidityUsd}.` },
        minVolumeUsd: { type: "number", description: `Default ${DEFAULT_RULES.minVolumeUsd}.` },
        minHolders: { type: "number", description: `Default ${DEFAULT_RULES.minHolders}.` },
        maxTop10Pct: { type: "number", description: `Default ${DEFAULT_RULES.maxTop10Pct}.` },
      },
    },
    run: (a) =>
      scout({
        minLiquidityUsd: numOrUndef(a.minLiquidityUsd) ?? DEFAULT_RULES.minLiquidityUsd,
        minVolumeUsd: numOrUndef(a.minVolumeUsd) ?? DEFAULT_RULES.minVolumeUsd,
        minHolders: numOrUndef(a.minHolders) ?? DEFAULT_RULES.minHolders,
        maxTop10Pct: numOrUndef(a.maxTop10Pct) ?? DEFAULT_RULES.maxTop10Pct,
      }),
  },
];
