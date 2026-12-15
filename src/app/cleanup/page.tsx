"use client";

// /cleanup: revoke old token approvals and close empty token accounts (getting their SOL back),
// in one transaction the user signs in their own wallet.

import { ToolIntro, AddressField, ToolGuide, Metric } from "@/components/tools";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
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

  const request = useRef(0);
  const load = useCallback(async (w: string) => {
    if (!BASE58.test(w)) return setError("That doesn't look like a Solana wallet address.");
    const id = ++request.current;
    setError(null);
    setLoading(true);
    setScan(null);
    try {
      const r = await (await fetch(`/api/cleanup?wallet=${w}`)).json();
      if (id !== request.current) return;
      if (r.error) throw new Error(r.error);
      setScan(r);
    } catch (e) {
      if (id === request.current) setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const w = params.get("wallet");
    if (!w) return;
    const timer = setTimeout(() => load(w), 0);
    return () => clearTimeout(timer);
  }, [params, load]);

  const onConnected = (c: Connected) => {
    setDone(null);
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
  const wrongWallet = connected && scan && connected.address !== wallet.trim();

  return (
    <>
      <SiteHeader active="cleanup" onConnected={onConnected} />
      <main className="workspace">
        <ToolIntro tool="cleanup" title={<>Clean up <br />your wallet</>}
          description="Find token approvals to revoke and reclaim SOL from empty accounts. Review the transaction before signing in your wallet."
          compact={!!scan || loading}>
          <form onSubmit={e => { e.preventDefault(); load(wallet.trim()); }}>
            <AddressField label="Solana wallet" placeholder="Paste a Solana wallet address"
              value={wallet} onChange={value => { setWallet(value); setScan(null); setDone(null); }}
              action="Check wallet" busy={loading} disabled={loading || !!busy} />
          </form>
          <p className="tool-hint">Read-only check · No signature required</p>
        </ToolIntro>
        {loading && (
          <p className="mt-6 flex items-center gap-2 text-[14px] text-ink-subtle">
            <Spinner /> Reading your token accounts from Solana…
          </p>
        )}

        {scan && !loading && (
          <section className="report cleanup-report">
            <div className="metrics three">
              <Metric label="Approvals to revoke" value={String(scan.approvals.length)} danger={scan.approvals.length > 0} />
              <Metric label="Empty accounts" value={String(scan.empty.length)} />
              <Metric label="SOL you can get back" value={sol(scan.reclaimLamports)} />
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
                <p className="mt-1 text-[13px] text-ink-subtle">Left behind after selling or receiving spam. A new account can be created if you receive that token again.</p>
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
              <div className="cleanup-action">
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
        {!loading && !scan && <ToolGuide title="What you can clean up" items={[
          ["Token approvals", "Some apps have permission to spend your tokens. Review the spender and amount before revoking approvals you no longer need."],
          ["Empty accounts", "Each empty token account typically holds about 0.002 SOL in rent. Closing it returns that SOL to your wallet."],
          ["Transaction review", "You can inspect any public address. To make changes, connect that wallet and review the simulated transaction before signing."],
        ]} />}
      </main>
      <SiteFooter />
    </>
  );
}
