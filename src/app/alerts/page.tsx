"use client";

import { PolicyEditor } from "@/components/policy";
import { ToolIntro, AddressField, ToolGuide } from "@/components/tools";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SiteFooter, SiteHeader, Spinner } from "@/components/ui";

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
      <SiteHeader active="alerts" onConnected={c => { setWallet(c.address); setLink(null); }} />
      <main className="workspace">
        <ToolIntro tool="alerts" title={<>Wallet alerts <br />on Telegram</>}
          description="Get a message when a new risk appears, liquidity drops or tokens arrive. Your wallet is checked every 10 minutes.">
          {status === null ? (
            <p role="status"><Spinner /> Checking alert availability…</p>
          ) : status.enabled ? (
            <form onSubmit={connect}>
              <AddressField label="Wallet to watch" placeholder="Paste a wallet address" value={wallet}
                onChange={value => { setWallet(value); setLink(null); setError(null); }}
                action="Connect Telegram" busy={busy} disabled={busy} />
              {link ? (
                <p className="tool-hint" role="status">Press Start in the chat with @{status.bot}.{" "}
                  <a className="underline" href={link} target="_blank" rel="noreferrer">Reopen Telegram ↗</a>
                </p>
              ) : <p className="tool-hint">Read-only · No signature required</p>}
              {error && <p role="alert">{error}</p>}
            </form>
          ) : (
            <div className="alert-off">
              <p>Telegram alerts aren’t enabled on this deployment.</p>
              <Link href="/" className="action">Scan a wallet →</Link>
            </div>
          )}
        </ToolIntro>
        <div className="alert-preview">
          <div>
            <h2>Inside an alert</h2>
            <p>See what changed, how much you hold and which transactions triggered the warning. Open the evidence or review a USDC exit before you sign.</p>
            <Link href="/activity">View watcher activity ↗</Link>
          </div>
          <article>
            <header><span>Example alert</span><span>MAX · DuEV…FvVn</span></header>
            <h3>Price down 46.9% in one hour</h3>
            <p>You hold $412.30 of MAX. The creator sold $998.98 in the past 24 hours.</p>
            <small>Creator sales · $926.66 + $72.32</small>
          </article>
        </div>
        <ToolGuide title="Managing alerts" items={[
          ["Start watching", "When alerts are enabled, enter your wallet address or connect it above. Choose Connect Telegram and press Start in the chat."],
          ["Add another wallet", "Send another Solana address in the same chat. You can watch up to five wallets. Use /list to see them."],
          ["Stop watching", "Send /status to review your settings or /stop to stop watching."],
        ]} />
        <PolicyEditor />
      </main>
      <SiteFooter />
    </>
  );
}
