// Wallet cleanup, read and built directly on Solana:
//   - approvals: token accounts where another address is allowed to spend your
//     tokens (a "delegate"), a common way wallets get drained. Revoking removes it.
//   - empty token accounts: each one locks about 0.002 SOL of rent. Closing it
//     sends that SOL back to you.
// The transaction is built here, checked with a simulation, and signed by the
// user in their own wallet. Nothing else is touched.

import "server-only";
import { PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { tokenPrices } from "./coingecko";
import { rpc, TOKEN_2022, TOKEN_PROGRAM, tokenMeta } from "./solana";

const MAX_PER_TX = 14; // keeps one transaction under Solana's size limit

type Parsed = {
  pubkey: string;
  account: {
    lamports: number;
    data: {
      parsed: {
        info: {
          mint: string;
          owner: string;
          state: string;
          delegate?: string;
          delegatedAmount?: { uiAmount: number | null; amount: string };
          closeAuthority?: string;
          tokenAmount: { amount: string; uiAmount: number | null; decimals: number };
          extensions?: { extension: string; state?: { withheldAmount?: number | string } }[];
        };
      };
    };
  };
};

export type Approval = { account: string; mint: string; program: string; symbol: string | null; delegate: string; amount: number | null; valueUsd: number | null };
export type EmptyAccount = { account: string; mint: string; program: string; symbol: string | null; lamports: number };
export type CleanupScan = { approvals: Approval[]; empty: EmptyAccount[]; reclaimLamports: number; skipped: number };

export async function scanCleanup(wallet: string, withNames = true): Promise<CleanupScan> {
  const lists = await Promise.all(
    [TOKEN_PROGRAM, TOKEN_2022].map(async (programId) => ({
      programId,
      rows: (await rpc<{ value: Parsed[] }>("getTokenAccountsByOwner", [wallet, { programId }, { encoding: "jsonParsed" }])).value,
    })),
  );
  const approvals: Approval[] = [];
  const empty: EmptyAccount[] = [];
  let skipped = 0;
  for (const { programId, rows } of lists) {
    for (const r of rows) {
      const i = r.account.data.parsed.info;
      if (i.state === "frozen") continue; // frozen accounts can't be changed by the owner
      if (i.delegate) {
        approvals.push({ account: r.pubkey, mint: i.mint, program: programId, symbol: null, delegate: i.delegate, amount: i.delegatedAmount?.uiAmount ?? null, valueUsd: null });
      }
      if (i.tokenAmount.amount === "0") {
        const withheld = i.extensions?.some((e) => e.extension === "transferFeeAmount" && Number(e.state?.withheldAmount ?? 0) > 0);
        const canClose = !i.closeAuthority || i.closeAuthority === wallet;
        if (withheld || !canClose) skipped++;
        else empty.push({ account: r.pubkey, mint: i.mint, program: programId, symbol: null, lamports: r.account.lamports });
      }
    }
  }
  if (withNames) {
    // Names for the first few, so the list is readable; the rest show the mint.
    const mints = [...new Set([...approvals.map((a) => a.mint), ...empty.slice(0, 20).map((e) => e.mint)])].slice(0, 30);
    const [metas, prices] = await Promise.all([
      Promise.all(mints.map((m) => tokenMeta(m).then((x) => [m, x.symbol] as const, () => [m, null] as const))),
      tokenPrices(approvals.map((a) => a.mint)).catch(() => ({}) as Record<string, number>),
    ]);
    const sym = new Map(metas);
    for (const a of approvals) {
      a.symbol = sym.get(a.mint) ?? null;
      const p = prices[a.mint];
      a.valueUsd = p && a.amount !== null ? p * a.amount : null;
    }
    for (const e of empty) e.symbol = sym.get(e.mint) ?? null;
  }
  return { approvals, empty, reclaimLamports: empty.reduce((s, e) => s + e.lamports, 0), skipped };
}

/** One transaction that revokes approvals first, then closes empty accounts (up to MAX_PER_TX actions). */
export async function buildCleanupTx(wallet: string, scan: CleanupScan) {
  const owner = new PublicKey(wallet);
  const ixs: TransactionInstruction[] = [];
  let revoked = 0;
  let closed = 0;
  let lamports = 0;
  for (const a of scan.approvals) {
    if (ixs.length >= MAX_PER_TX) break;
    // SPL Token "Revoke" (instruction 5): [source account (writable), owner (signer)]
    ixs.push(
      new TransactionInstruction({
        programId: new PublicKey(a.program),
        keys: [
          { pubkey: new PublicKey(a.account), isSigner: false, isWritable: true },
          { pubkey: owner, isSigner: true, isWritable: false },
        ],
        data: Buffer.from([5]),
      }),
    );
    revoked++;
  }
  for (const e of scan.empty) {
    if (ixs.length >= MAX_PER_TX) break;
    // SPL Token "CloseAccount" (instruction 9): [account, destination (rent goes here), owner (signer)]
    ixs.push(
      new TransactionInstruction({
        programId: new PublicKey(e.program),
        keys: [
          { pubkey: new PublicKey(e.account), isSigner: false, isWritable: true },
          { pubkey: owner, isSigner: false, isWritable: true },
          { pubkey: owner, isSigner: true, isWritable: false },
        ],
        data: Buffer.from([9]),
      }),
    );
    closed++;
    lamports += e.lamports;
  }
  if (!ixs.length) return null;
  const { value } = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "confirmed" }]);
  const tx = new Transaction({ feePayer: owner, blockhash: value.blockhash, lastValidBlockHeight: value.lastValidBlockHeight }).add(...ixs);
  const base64 = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
  const remaining = scan.approvals.length + scan.empty.length - revoked - closed;
  return { transaction: base64, revoked, closed, lamports, remaining };
}

/** Send a wallet-signed transaction and wait (up to ~30s) for confirmation. */
export async function sendAndConfirm(signedBase64: string): Promise<{ ok: boolean; signature: string; error?: string }> {
  const signature = await rpc<string>("sendTransaction", [signedBase64, { encoding: "base64", preflightCommitment: "confirmed", maxRetries: 5 }], 1);
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const st = await rpc<{ value: ({ confirmationStatus?: string; err: unknown } | null)[] }>("getSignatureStatuses", [[signature]]).catch(() => null);
    const s = st?.value[0];
    if (s?.err) return { ok: false, signature, error: "The transaction failed on-chain. Nothing was changed." };
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return { ok: true, signature };
  }
  return { ok: false, signature, error: "Sent, but not confirmed yet. Check it on Solscan in a minute." };
}
