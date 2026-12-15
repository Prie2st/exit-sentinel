// Solana Action ("Blink") for exiting a token to USDC.
//   GET  /api/actions/exit?mint=<token>  → the card: the token's current risk and three sell buttons
//   POST /api/actions/exit?mint=&pct=25|50|100  { account } → a ready-to-sign Jupiter sale for that wallet
// Any Blink-aware wallet or site can show it; the user signs in their own wallet.
// Spec: https://solana.com/docs/advanced/actions

import { APP_URL } from "@/lib/app-url";
import { ACTION_HEADERS } from "@/lib/actions";
import { walletBalances } from "@/lib/coingecko";
import { order } from "@/lib/jupiter";
import { scanToken } from "@/lib/risk";
import { SEVERITY_RANK } from "@/lib/types";

export const maxDuration = 60;
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const LEVEL = { critical: "🔴 Get out", high: "🟠 High risk", medium: "🟡 Watch", low: "🟢 No red flags" } as const;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: ACTION_HEADERS });
const fail = (message: string, status = 400) => json({ message }, status);

export const OPTIONS = () => new Response(null, { headers: ACTION_HEADERS });

export async function GET(request: Request) {
  const url = new URL(request.url);
  const mint = url.searchParams.get("mint") ?? "";
  if (!BASE58.test(mint)) return fail("Add ?mint=<token address> to the link.");
  const origin = APP_URL || url.origin;
  const t = await scanToken(mint).catch(() => null);
  const urgent = t ? t.signals.filter((s) => SEVERITY_RANK[s.severity] >= SEVERITY_RANK.medium).slice(0, 3) : [];
  const description = t
    ? [
        `${LEVEL[t.level]}.`,
        ...urgent.map((s) => `• ${s.title}`),
        "Sell to USDC with Jupiter. You sign in your own wallet. Outpost never holds funds. Data by CoinGecko API.",
      ].join("\n")
    : "Sell this token to USDC with Jupiter. You sign in your own wallet with Outpost.";
  const href = (pct: number) => `${origin}/api/actions/exit?mint=${mint}&pct=${pct}`;
  return json({
    type: "action",
    icon: t?.image ?? `${origin}/blink-icon.svg`,
    title: `Exit ${t?.symbol ?? "this token"} to USDC`,
    description,
    label: "Sell",
    links: {
      actions: [
        { type: "transaction", label: "Sell 25%", href: href(25) },
        { type: "transaction", label: "Sell 50%", href: href(50) },
        { type: "transaction", label: "Sell all", href: href(100) },
      ],
    },
  });
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const mint = url.searchParams.get("mint") ?? "";
  const pct = Number(url.searchParams.get("pct") ?? 100);
  const { account } = (await request.json().catch(() => ({}))) as { account?: string };
  if (!BASE58.test(mint)) return fail("Missing token.");
  if (!account || !BASE58.test(account)) return fail("Connect a Solana wallet first.");
  if (![25, 50, 100].includes(pct)) return fail("Choose 25%, 50% or all.");
  if (mint === USDC) return fail("This is already USDC.");
  try {
    const row = (await walletBalances(account)).find((r) => r.address === mint);
    if (!row || Number(row.balance) <= 0) return fail("This wallet doesn't hold this token.", 422);
    const raw = BigInt(Math.floor(Number(row.balance) * 10 ** row.decimals * (pct / 100)));
    if (raw <= BigInt(0)) return fail("Amount too small to sell.", 422);
    const o = await order({ inputMint: mint, outputMint: USDC, amount: raw.toString(), taker: account });
    if (!o.transaction) return fail(/insufficient/i.test(o.errorMessage ?? "") ? "Not enough SOL to pay the network fee." : "Jupiter couldn't build this sale.", 422);
    // A Blink is sent by the wallet itself, so the sale must need only the seller's signature.
    if (o.gasless || Buffer.from(o.transaction, "base64")[0] !== 1) return fail("This sale needs Jupiter to co-sign. Open the exit in Outpost instead.", 422);
    const out = (Number(o.outAmount) / 1e6).toLocaleString("en-US", { maximumFractionDigits: 2 });
    return json({ type: "transaction", transaction: o.transaction, message: `Selling ${pct === 100 ? "all" : `${pct}%`} of your ${row.symbol} for about ${out} USDC.` });
  } catch (err) {
    console.error("action exit failed", err);
    return fail("Couldn't get a quote right now. Please try again.", 502);
  }
}
