// "Something arrived in your wallet" alerts: SOL, tokens and NFTs that someone
// else sent. Compares two on-chain snapshots; anything the wallet signed itself
// (swaps, buys, exits) is ignored, so only unsolicited arrivals are reported.

import "server-only";
import { tokenPrices } from "./coingecko";
import { getTx, signaturesFor, signers, solReceived, tokenMeta, type Snapshot } from "./solana";
import { esc } from "./telegram";

const WSOL = "So11111111111111111111111111111111111111112";
const MAX_LOOKUPS = 12; // transactions fetched per check, to stay inside the time budget

export type Receipt = {
  kind: "sol" | "token" | "nft";
  mint: string | null;
  amount: number; // in whole units (SOL, tokens, or 1 for an NFT)
  name: string | null;
  symbol: string | null;
  sender: string | null;
  signature: string | null;
  valueUsd: number | null;
};

export type SnapshotWithTime = Snapshot & { takenAt: number };

export async function findIncoming(wallet: string, prev: SnapshotWithTime, now: Snapshot): Promise<Receipt[]> {
  const receipts: Receipt[] = [];
  let lookups = 0;

  // 1. Token accounts that are new or hold more than last time.
  for (const [account, h] of Object.entries(now.accounts)) {
    const before = prev.accounts[account];
    const delta = BigInt(h.amount) - BigInt(before?.amount ?? "0");
    if (delta <= BigInt(0) || lookups >= MAX_LOOKUPS) continue;
    // What changed it? The newest transaction on that token account.
    const sigs = await signaturesFor(account, { limit: 1 }).catch(() => []);
    const sig = sigs[0]?.signature;
    const tx = sig ? await getTx(sig).catch(() => null) : null;
    lookups++;
    if (tx && tx.blockTime && tx.blockTime * 1000 < prev.takenAt - 120_000) continue; // older than our last look
    const who = tx ? signers(tx, wallet) : { payer: null, walletSigned: false };
    if (who.walletSigned) continue; // the user's own swap or purchase
    const meta = await tokenMeta(h.mint).catch(() => null);
    const isNft = h.decimals === 0 && (meta?.supply === "1" || meta?.supply == null);
    receipts.push({
      kind: isNft ? "nft" : "token",
      mint: h.mint,
      amount: Number(delta) / 10 ** h.decimals,
      name: meta?.name ?? null,
      symbol: meta?.symbol ?? null,
      sender: who.payer,
      signature: sig ?? null,
      valueUsd: null,
    });
  }

  // 2. SOL sent to the wallet by someone else, since the last transaction we saw.
  if (now.lastSig && now.lastSig !== prev.lastSig && lookups < MAX_LOOKUPS) {
    const sigs = await signaturesFor(wallet, { limit: 15, ...(prev.lastSig ? { until: prev.lastSig } : {}) }).catch(() => []);
    for (const s of sigs) {
      if (s.err || lookups >= MAX_LOOKUPS) continue;
      if (receipts.some((r) => r.signature === s.signature)) continue;
      const tx = await getTx(s.signature).catch(() => null);
      lookups++;
      if (!tx) continue;
      const who = signers(tx, wallet);
      const lamports = solReceived(tx, wallet);
      if (who.walletSigned || lamports <= 0) continue;
      receipts.push({ kind: "sol", mint: null, amount: lamports / 1e9, name: "Solana", symbol: "SOL", sender: who.payer, signature: s.signature, valueUsd: null });
    }
  }

  // 3. Dollar values from CoinGecko where it has a price.
  const mints = [...new Set(receipts.filter((r) => r.kind !== "nft").map((r) => r.mint ?? WSOL))];
  const prices = await tokenPrices(mints).catch(() => ({}) as Record<string, number>);
  for (const r of receipts) {
    const p = r.kind === "nft" ? undefined : prices[r.mint ?? WSOL];
    if (p) r.valueUsd = p * r.amount;
  }
  return receipts;
}

// ---- Messages ----

const short = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);
const usd = (n: number) => (n >= 1000 ? `$${Math.round(n).toLocaleString("en-US")}` : n >= 0.01 ? `$${n.toFixed(2)}` : "<$0.01");
const amt = (n: number) => (n >= 1000 ? Math.round(n).toLocaleString("en-US") : n >= 1 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n.toPrecision(3));
// Names come from whoever made the token, so they're escaped and never turned into links.
const LINKY = /(https?:|www\.|\.(com|io|net|org|xyz|app|fun|gg|site|online|live|claim)\b|t\.me|claim|reward|airdrop|visit|voucher|redeem)/i;

/** Plain-English warning for an arrival, or null if it looks ordinary. */
export function receiptWarning(r: Receipt): string | null {
  const label = `${r.name ?? ""} ${r.symbol ?? ""}`;
  if (LINKY.test(label)) return "Likely a scam: its name sends you to a website or promises a reward. Don't visit it and don't connect your wallet anywhere it suggests.";
  if (r.kind === "sol" && r.amount < 0.001)
    return "A tiny amount like this is often \"address poisoning\": the sender's address is made to look like one you use, hoping you copy it from your history later. Always copy addresses from the source, never from your transaction list.";
  if (r.kind === "nft") return "You didn't ask for this NFT. Unsolicited NFTs are a common scam: don't follow links in it or try to \"claim\" anything.";
  if (r.kind === "token" && r.valueUsd === null) return "This token has no market price on CoinGecko. If you didn't expect it, ignore it: don't try to sell it on a site it points to.";
  if (r.kind === "token" && r.valueUsd !== null && r.valueUsd >= 100)
    return "If you didn't expect this, don't trust the value: scam tokens often show a big price from a tiny pool that can't actually be sold into. Never approve anything to \"unlock\" or \"claim\" it.";
  return null;
}

export function incomingMessage(wallet: string, receipts: Receipt[]) {
  const lines = [`📥 <b>${receipts.length === 1 ? "Something arrived" : `${receipts.length} things arrived`}</b> in ${short(wallet)}`];
  for (const r of receipts.slice(0, 8)) {
    const what =
      r.kind === "nft"
        ? `🖼 NFT <b>${esc(r.name ?? "Unnamed")}</b>`
        : `${r.kind === "sol" ? "◎" : "🪙"} <b>${amt(r.amount)} ${esc(r.symbol ?? r.name ?? "unknown token")}</b>` + (r.valueUsd !== null ? ` (≈${usd(r.valueUsd)})` : "");
    const from = r.sender ? ` from <code>${short(r.sender)}</code>` : "";
    const link = r.signature ? ` · <a href="https://solscan.io/tx/${r.signature}">view</a>` : "";
    lines.push("", `${what}${from}${link}`);
    const warn = receiptWarning(r);
    if (warn) lines.push(`⚠️ ${warn}`);
  }
  if (receipts.length > 8) lines.push("", `…and ${receipts.length - 8} more.`);
  return lines.join("\n");
}
