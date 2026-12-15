// Wallet forensics for one token: the creator and largest non-pool holders, their
// recent incoming SOL transfers (funding) and their sales on the main pool. Shared by
// /api/forensics (website) and the Telegram bot. Links are computed by links.ts.

import "server-only";
import { poolTrades, tokenInfo, tokenPools, topHolders } from "./coingecko";
import { connections, type Funding, type NodeData } from "./links";
import { rpc } from "./solana";

type Instruction = { program: string; parsed?: { type: string; info: { destination: string; source: string; lamports: number } } };
type Tx = { transaction: { message: { instructions: Instruction[] } }; blockTime?: number | null };

/** The wallet's last few incoming SOL transfers (who funded it). Null when the RPC couldn't answer. */
async function recent(address: string): Promise<Funding[] | null> {
  const sigs = await rpc<{ signature: string; err: unknown }[]>("getSignaturesForAddress", [address, { limit: 3 }], 1);
  const receipts: Funding[] = [];
  for (const { signature: tx, err } of sigs) {
    if (err) continue;
    const parsed = await rpc<Tx | null>("getTransaction", [tx, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }], 1);
    if (!parsed) return null;
    for (const ix of parsed.transaction.message.instructions) {
      const info = ix.parsed?.info;
      if (ix.program === "system" && ix.parsed?.type === "transfer" && info?.destination === address && info.lamports > 0 && info.source !== address) receipts.push({ source: info.source, tx });
    }
  }
  return receipts;
}

export type Investigation = { symbol: string; nodes: NodeData[]; trades: number | null; links: ReturnType<typeof connections> };

export async function investigate(mint: string): Promise<Investigation> {
  const [info, holders, pools] = await Promise.all([tokenInfo(mint).catch(() => null), topHolders(mint, 10), tokenPools(mint).catch(() => [])]);
  const creator = info?.developer_address;
  const owners = holders.filter((h) => !h.label || !/lp|pool|raydium|orca|meteora|pump/i.test(h.label)).slice(0, 5);
  const addresses = Array.from(new Set([...(creator ? [creator] : []), ...owners.map((h) => h.address)]));
  const [trades, funds] = await Promise.all([pools.length ? poolTrades(pools[0].address, mint).catch(() => null) : null, Promise.all(addresses.map((a) => recent(a).catch(() => null)))]);
  const nodes: NodeData[] = addresses.map((address, i) => ({
    address,
    creator: address === creator,
    pct: owners.find((h) => h.address === address)?.percentage ?? null,
    sales: trades?.filter((t) => t.sold && t.from === address) ?? [],
    funding: funds[i],
  }));
  return { symbol: info?.symbol ?? "Token", nodes, trades: trades?.length ?? null, links: connections(nodes) };
}
