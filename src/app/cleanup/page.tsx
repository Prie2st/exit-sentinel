"use client";

// /cleanup: revoke old token approvals and close empty token accounts (getting their SOL back),
// in one transaction the user signs in their own wallet.

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ConnectButton, shortAddr, SiteFooter, SiteHeader, Spinner, usd } from "@/components/ui";
import { signTransaction, type Connected } from "@/lib/wallet";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
type Approval = { account: string; mint: string; symbol: string | null; delegate: string; amount: number | null; valueUsd: number | null };
type Empty = { account: string; mint: string; symbol: string | null; lamports: number };
type Scan = { approvals: Approval[]; empty: Empty[]; reclaimLamports: number; skipped: number };
const sol = (lamports: number) => `${(lamports / 1e9).toFixed(4)} SOL`;

export default function CleanupPage() {
  return (
    <Suspense fallback={null}>
      <Cleanup />
    </Suspense>
  );
}

function Cleanup() {
  const params = useSearchParams();
  const [wallet, setWallet] = useState(params.get("wallet") ?? "");
  const [scan, setScan] = useState<Scan | null>(null);
  const [loading, setLoading] = useState(false);
  const [connected, setConnected] = useState<Connected | null>(null);
  const [busy, setBusy] = useState<null | "build" | "sign" | "send">(null);
  const [done, setDone] = useState<{ signature: string; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (w: string) => {
    if (!BASE58.test(w)) return setError("That doesn't look like a Solana wallet address.");
    setError(null);
    setLoading(true);
    setScan(null);
    try {
      const r = await (await fetch(`/api/cleanup?wallet=${w}`)).json();
      if (r.error) throw new Error(r.error);
      setScan(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const w = params.get("wallet");
    if (!w) return;
    const timer = setTimeout(() => load(w), 0);
    return () => clearTimeout(timer);
  }, [params, load]);

  const onConnected = (c: Connected) => {
    setConnected(c);
    setWallet(c.address);
    load(c.address);
  };

  const clean = async () => {
    if (!connected) return;
    setError(null);
    setDone(null);
    try {
      setBusy("build");
      const built = await (await fetch("/api/cleanup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: connected.address }) })).json();
      if (built.error) throw new Error(built.error);
      setBusy("sign");
      const signed = await signTransaction(connected, built.transaction);
      setBusy("send");
      const sent = await (await fetch("/api/cleanup/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ signedTransaction: signed }) })).json();
      if (!sent.ok) throw new Error(sent.error ?? "The cleanup didn't go through. Nothing was changed.");
      const parts = [built.revoked ? `revoked ${built.revoked} approval${built.revoked > 1 ? "s" : ""}` : "", built.closed ? `closed ${built.closed} empty account${built.closed > 1 ? "s" : ""} and got back ${sol(built.lamports)}` : ""].filter(Boolean);
      setDone({ signature: sent.signature, text: `Done: ${parts.join(", ")}.${built.remaining ? ` ${built.remaining} more left: run it again to finish.` : ""}` });
      load(connected.address);
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setError(/reject|cancel|denied/i.test(m) ? "You cancelled in your wallet. Nothing was changed." : m || "Something went wrong. Nothing was changed.");
    } finally {
      setBusy(null);
    }
  };

  const count = scan ? scan.approvals.length + scan.empty.length : 0;
  const wrongWallet = connected && scan && connected.address !== wallet;

  return (
    <>
      <SiteHeader active="cleanup" onConnected={onConnected} />
      <main className="mx-auto w-full max-w-[880px] px-4 sm:px-6">
        <section className="pt-12 sm:pt-16">
          <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.02em] text-ink-strong sm:text-[40px]">Clean up your wallet</h1>
          <p className="mt-3 max-w-[640px] text-[15px] leading-6 text-ink-subtle">
            Two things read straight from Solana: <b className="font-medium text-ink">approvals</b> that let another address spend your tokens (a common way wallets get
            drained), and <b className="font-medium text-ink">empty token accounts</b>, each holding about 0.002 SOL you can get back. Fix both in one transaction you sign.
          </p>
        </section>

        <form
          className="mt-6 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            load(wallet.trim());
          }}
        >
          <input
            value={wallet}
            onChange={(e) => setWallet(e.target.value)}
            placeholder="Paste a Solana wallet address"
            aria-label="Solana wallet"
            className="addr h-11 w-full min-w-0 shrink-0 sm:h-10 sm:w-auto sm:flex-1 rounded-control border border-hairline-strong bg-canvas px-3 text-[14px] text-ink-strong outline-none focus:border-primary"
          />
          <button type="submit" className="h-11 sm:h-10 rounded-control border border-hairline-strong bg-canvas px-4 text-[14px] font-medium text-ink-strong hover:bg-surface-2">
            Check
          </button>
          {!connected && <ConnectButton onConnected={onConnected} />}
        </form>

        {loading && (
          <p className="mt-6 flex items-center gap-2 text-[14px] text-ink-subtle">
            <Spinner /> Reading your token accounts from Solana…
          </p>
        )}

        {scan && !loading && (
          <section className="mt-8">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Stat k="Approvals to revoke" v={String(scan.approvals.length)} danger={scan.approvals.length > 0} />
              <Stat k="Empty accounts" v={String(scan.empty.length)} />
              <Stat k="SOL you can get back" v={sol(scan.reclaimLamports)} />
            </div>

            {scan.approvals.length > 0 && (
              <>
                <h2 className="mt-8 text-[17px] font-semibold text-ink-strong">Approvals</h2>
                <p className="mt-1 text-[13px] text-ink-subtle">These addresses can move the listed tokens out of your wallet without asking again.</p>
                <ul className="mt-3 divide-y divide-hairline rounded-lg border border-hairline">
                  {scan.approvals.map((a) => (
                    <li key={a.account} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[14px]">
                      <span className="text-ink-strong">
                        <b className="font-medium">{a.symbol ?? shortAddr(a.mint)}</b>
                        <span className="text-ink-subtle">
                          {" "}
                          · up to {a.amount?.toLocaleString("en-US", { maximumFractionDigits: 4 }) ?? "?"}
                          {a.valueUsd ? ` (${usd(a.valueUsd)})` : ""}
                        </span>
                      </span>
                      <a className="addr text-[13px] text-primary hover:underline" href={`https://solscan.io/account/${a.delegate}`} target="_blank" rel="noreferrer">
                        spender {shortAddr(a.delegate)}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {scan.empty.length > 0 && (
              <>
                <h2 className="mt-8 text-[17px] font-semibold text-ink-strong">Empty token accounts</h2>
                <p className="mt-1 text-[13px] text-ink-subtle">Left behind after selling or receiving spam. Closing them is safe: they&apos;re recreated automatically if you get that token again.</p>
                <p className="mt-3 text-[13px] leading-6 text-ink">
                  {scan.empty
                    .slice(0, 40)
                    .map((e) => e.symbol ?? shortAddr(e.mint))
                    .join(", ")}
                  {scan.empty.length > 40 ? ` and ${scan.empty.length - 40} more` : ""}
                </p>
              </>
            )}

            {count === 0 && <p className="mt-8 rounded-lg bg-success-fill px-4 py-3 text-[14px] text-on-success">All clean: no approvals and no empty accounts.</p>}
            {scan.skipped > 0 && <p className="mt-3 text-[12px] text-ink-subtle">{scan.skipped} account(s) can&apos;t be closed by you (another address controls closing, or fees are still held in them).</p>}

            {count > 0 && (
              <div className="mt-8 max-w-[420px]">
                {!connected ? (
                  <ConnectButton primary onConnected={onConnected} label="Connect this wallet to clean up" />
                ) : wrongWallet ? (
                  <p className="rounded-lg bg-danger-fill px-4 py-3 text-[13px] text-on-danger">You connected {shortAddr(connected.address)}. Check that wallet instead, or connect {shortAddr(wallet)}.</p>
                ) : (
                  <button
                    onClick={clean}
                    disabled={busy !== null}
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-control bg-primary text-[14px] font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
                  >
                    {busy && <Spinner />}
                    {busy === "build"
                      ? "Preparing and testing…"
                      : busy === "sign"
                        ? "Approve in your wallet…"
                        : busy === "send"
                          ? "Sending…"
                          : `Clean up${scan.reclaimLamports ? ` and get back ${sol(scan.reclaimLamports)}` : ""}`}
                  </button>
                )}
                <p className="mt-2 text-[12px] text-ink-subtle">Up to 14 fixes per transaction. It&apos;s tested on Solana before you sign; you approve it in your own wallet.</p>
              </div>
            )}

            {done && (
              <p className="mt-4 rounded-lg bg-success-fill px-4 py-3 text-[14px] text-on-success">
                {done.text}{" "}
                <a className="underline" href={`https://solscan.io/tx/${done.signature}`} target="_blank" rel="noreferrer">
                  View on Solscan
                </a>
              </p>
            )}
          </section>
        )}

        {error && (
          <p className="mt-4 rounded-lg bg-danger-fill px-4 py-3 text-[13px] text-on-danger" role="alert">
            {error}
          </p>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

function Stat({ k, v, danger }: { k: string; v: string; danger?: boolean }) {
  return (
    <div className="rounded-lg border border-hairline px-4 py-3">
      <p className="text-[12px] text-ink-subtle">{k}</p>
      <p className={`num mt-1 text-[22px] font-semibold tracking-[-0.01em] ${danger ? "text-danger" : "text-ink-strong"}`}>{v}</p>
    </div>
  );
}
