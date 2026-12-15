// Direct Solana reads (JSON-RPC): what a wallet holds right now, who sent a
// transfer, and token/NFT names from on-chain metadata. Uses SOLANA_RPC_URL if
// set (e.g. a Helius URL), otherwise Solana's public endpoint.

import "server-only";
import { PublicKey } from "@solana/web3.js";

const RPC = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const METADATA_PROGRAM = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

export async function rpc<T>(method: string, params: unknown[], tries = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(RPC, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (res.status === 429 || res.status >= 500) throw new Error(`RPC ${res.status}`);
      const j = (await res.json()) as { result?: T; error?: { message: string } };
      if (j.error) throw new Error(j.error.message);
      return j.result as T;
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise((r) => setTimeout(r, 800 * i * i)); // 0.8s, 3.2s, 7.2s: public RPC rate limits clear slowly
    }
  }
}

/** One token account the wallet owns. `amount` is the raw integer as a string. */
export type Holding = { mint: string; amount: string; decimals: number; program: string };
/** Everything a wallet holds: SOL (lamports) plus token accounts keyed by account address. */
export type Snapshot = { lamports: number; accounts: Record<string, Holding>; lastSig: string | null };

type ParsedTokenAccount = {
  pubkey: string;
  account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number } } } } };
};

export async function snapshot(wallet: string): Promise<Snapshot> {
  const [bal, classic, t22, sigs] = await Promise.all([
    rpc<{ value: number }>("getBalance", [wallet, { commitment: "confirmed" }]),
    rpc<{ value: ParsedTokenAccount[] }>("getTokenAccountsByOwner", [wallet, { programId: TOKEN_PROGRAM }, { encoding: "jsonParsed", commitment: "confirmed" }]),
    rpc<{ value: ParsedTokenAccount[] }>("getTokenAccountsByOwner", [wallet, { programId: TOKEN_2022 }, { encoding: "jsonParsed", commitment: "confirmed" }]),
    rpc<{ signature: string }[]>("getSignaturesForAddress", [wallet, { limit: 1, commitment: "confirmed" }]),
  ]);
  const accounts: Record<string, Holding> = {};
  for (const [list, program] of [
    [classic.value, TOKEN_PROGRAM],
    [t22.value, TOKEN_2022],
  ] as const) {
    for (const a of list) {
      const info = a.account.data.parsed.info;
      if (info.tokenAmount.amount === "0") continue;
      accounts[a.pubkey] = { mint: info.mint, amount: info.tokenAmount.amount, decimals: info.tokenAmount.decimals, program };
    }
  }
  return { lamports: bal.value, accounts, lastSig: sigs[0]?.signature ?? null };
}

type TxMeta = {
  blockTime: number | null;
  meta: { err: unknown; preBalances: number[]; postBalances: number[] } | null;
  transaction: { message: { accountKeys: { pubkey: string; signer: boolean }[] }; signatures: string[] };
};

export const getTx = (sig: string) =>
  rpc<TxMeta | null>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]);

export const signaturesFor = (address: string, opts: { limit: number; until?: string }) =>
  rpc<{ signature: string; err: unknown }[]>("getSignaturesForAddress", [address, { ...opts, commitment: "confirmed" }]);

/** Who started a transaction (the fee payer) and whether `wallet` signed it. */
export function signers(tx: TxMeta, wallet: string) {
  const keys = tx.transaction.message.accountKeys;
  return { payer: keys[0]?.pubkey ?? null, walletSigned: keys.some((k) => k.pubkey === wallet && k.signer) };
}

/** SOL that arrived in `wallet` in this transaction (lamports, 0 if none). */
export function solReceived(tx: TxMeta, wallet: string) {
  const i = tx.transaction.message.accountKeys.findIndex((k) => k.pubkey === wallet);
  if (i < 0 || !tx.meta || tx.meta.err) return 0;
  return Math.max(0, tx.meta.postBalances[i] - tx.meta.preBalances[i]);
}

export type TokenMeta = { name: string | null; symbol: string | null; uri: string | null; supply: string | null; decimals: number | null };

/** Name/symbol from Metaplex metadata, or from Token-2022's built-in metadata. */
export async function tokenMeta(mint: string): Promise<TokenMeta> {
  const out: TokenMeta = { name: null, symbol: null, uri: null, supply: null, decimals: null };
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from("metadata"), METADATA_PROGRAM.toBuffer(), new PublicKey(mint).toBuffer()], METADATA_PROGRAM);
  type MintAcc = { value: { data: { parsed?: { info: { supply: string; decimals: number; extensions?: { extension: string; state: { name?: string; symbol?: string; uri?: string } }[] } } } } | null };
  const [meta, mintAcc] = await Promise.all([
    rpc<{ value: { data: [string, string] } | null }>("getAccountInfo", [pda.toBase58(), { encoding: "base64" }]).catch(() => null),
    rpc<MintAcc>("getAccountInfo", [mint, { encoding: "jsonParsed" }]).catch(() => null),
  ]);
  const info = mintAcc?.value?.data.parsed?.info;
  if (info) {
    out.supply = info.supply;
    out.decimals = info.decimals;
    const ext = info.extensions?.find((e) => e.extension === "tokenMetadata")?.state;
    if (ext) Object.assign(out, { name: ext.name ?? null, symbol: ext.symbol ?? null, uri: ext.uri ?? null });
  }
  if (meta?.value && !out.name) {
    // Metaplex layout: key(1) update_authority(32) mint(32) name(4+n) symbol(4+n) uri(4+n)
    const buf = Buffer.from(meta.value.data[0], "base64");
    let o = 65;
    const str = () => {
      const len = buf.readUInt32LE(o);
      o += 4;
      const s = buf.subarray(o, o + len).toString("utf8").replace(/\0/g, "").trim();
      o += len;
      return s || null;
    };
    try {
      out.name = str();
      out.symbol = str();
      out.uri = str();
    } catch {
      /* malformed metadata: leave names empty */
    }
  }
  return out;
}

/**
 * What share of a token's supply a wallet holds right now, read from Solana.
 * Used for the creator's share: CoinGecko's figure can lag on new tokens.
 */
export async function walletShareOfMint(owner: string, mint: string): Promise<number> {
  type Acc = { account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } } };
  const [accs, supply] = await Promise.all([
    rpc<{ value: Acc[] }>("getTokenAccountsByOwner", [owner, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }]),
    rpc<{ value: { amount: string } }>("getTokenSupply", [mint, { commitment: "confirmed" }]),
  ]);
  const held = accs.value.reduce((s, a) => s + BigInt(a.account.data.parsed.info.tokenAmount.amount), BigInt(0));
  const total = BigInt(supply.value.amount);
  if (total === BigInt(0)) return 0;
  // Basis points of supply, kept in integers until the end.
  return Number((held * BigInt(1_000_000)) / total) / 10_000;
}
