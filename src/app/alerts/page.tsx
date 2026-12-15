"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ConnectButton, SiteFooter, SiteHeader, Spinner } from "@/components/ui";

const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export default function AlertsPage() {
  return (
    <Suspense fallback={null}>
      <Alerts />
    </Suspense>
  );
}

function Alerts() {
  const params = useSearchParams();
  const [wallet, setWallet] = useState(params.get("wallet") ?? "");
  const [status, setStatus] = useState<{ enabled: boolean; bot: string | null } | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/alerts/status")
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus({ enabled: false, bot: null }));
  }, []);

  const connect = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = wallet.trim();
    if (!BASE58.test(w)) return setError("That doesn't look like a Solana wallet address.");
    setError(null);
    setBusy(true);
    try {
      const r = await (await fetch("/api/alerts/link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: w }) })).json();
      if (r.error) throw new Error(r.error);
      setLink(r.url);
      window.open(r.url, "_blank", "noopener");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SiteHeader active="alerts" onConnected={c => setWallet(c.address)} />
      <main className="mx-auto w-full max-w-[1120px] px-4 sm:px-6">
        <section className="pt-16 pb-10 text-center sm:pt-24">
          <h1 className="mx-auto max-w-3xl text-[clamp(2.25rem,1.4rem+3vw,3.5rem)] font-medium leading-[1.05] tracking-[-0.035em] text-ink-strong text-balance">
            Get told before it&apos;s too late.
          </h1>
          <p className="mx-auto mt-5 max-w-[620px] text-[18px] leading-7 tracking-[-0.01em] text-ink-subtle text-pretty">
            Exit Sentinel checks your wallet every 10 minutes and messages you on Telegram the moment a token you hold turns dangerous. Only new
            problems, never the same warning twice, always with the evidence and a link to exit.
          </p>
        </section>

        <div className="mx-auto grid max-w-[960px] items-start gap-8 md:grid-cols-2">
          <form onSubmit={connect} className="rounded-xl bg-canvas p-4 shadow-md sm:p-5">
            <label htmlFor="wallet" className="mb-2 block text-[13px] font-medium leading-4 text-ink-strong">
              Wallet to watch
            </label>
            <input
              id="wallet"
              value={wallet}
              onChange={(e) => setWallet(e.target.value)}
              placeholder="Paste a Solana wallet address"
              spellCheck={false}
              autoComplete="off"
              className="addr h-11 w-full rounded-control border border-control-border bg-canvas px-3 font-mono text-[13px] text-ink-strong outline-none placeholder:font-sans placeholder:text-[14px] placeholder:text-ink-subtle"
            />
            <div className="mt-2">
              <ConnectButton onConnected={(c) => setWallet(c.address)} label="Use my connected wallet" />
            </div>

            {status === null ? (
              <p className="mt-4 flex items-center gap-2 text-[13px] text-ink-subtle">
                <Spinner /> Checking…
              </p>
            ) : status.enabled ? (
              <>
                <button
                  type="submit"
                  disabled={busy}
                  aria-busy={busy}
                  className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-control bg-primary text-[14px] font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
                >
                  {busy && <Spinner />}
                  Connect Telegram
                </button>
                {link && (
                  <p className="mt-3 text-[13px] text-ink">
                    Telegram should have opened. Press <b>Start</b> in the chat with @{status.bot}.{" "}
                    <a href={link} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                      Open it again
                    </a>
                  </p>
                )}
              </>
            ) : (
              <p className="mt-4 rounded-lg bg-info-fill px-4 py-3 text-[13px] text-on-info">
                Telegram alerts aren&apos;t switched on for this deployment yet. You can still scan any wallet from the home page.
              </p>
            )}
            {error && (
              <p className="mt-3 rounded-lg bg-danger-fill px-4 py-3 text-[13px] text-on-danger" role="alert">
                {error}
              </p>
            )}
            <ul className="mt-5 space-y-1.5 border-t border-hairline pt-4 text-[13px] text-ink-subtle">
              <li>Read-only: watching a wallet never needs your signature.</li>
              <li>Up to 5 wallets per chat. Send /stop in Telegram any time.</li>
              <li>In the chat you can also send another address, /status or /list.</li>
            </ul>
          </form>

          <div>
            <p className="mb-2 text-[12px] font-medium leading-4 text-ink-subtle">Example alert</p>
            <div className="max-w-[400px] rounded-2xl rounded-bl-md bg-surface-2 px-4 py-3 text-[14px] leading-5 text-ink">
              <p>
                ⚠️ <b>MAX</b> in DuEV…FvVn (you hold $412.30)
              </p>
              <p className="mt-1">
                • <b>The price is falling fast</b>: Down 46.9% in the last hour on its main pool.
              </p>
              <p className="mt-1">
                • <b>The creator is selling</b>: The wallet that created this token sold $998.98 of it in the last 24 hours.
              </p>
              <p className="mt-1 text-primary-hover">Evidence: Creator wallet · Sale: $926.66 · Sale: $72.32</p>
              <p className="mt-1 text-primary-hover">Exit to USDC →</p>
            </div>
            <p className="mt-2 max-w-[400px] text-[12px] text-ink-subtle">
              Signals and amounts are from a real token checked during testing; the holding shown is illustrative.
            </p>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
