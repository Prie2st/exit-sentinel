import type { ReactNode } from "react";
import { SignalArt } from "./signal-art";

type Tool = "token" | "cleanup" | "alerts" | "activity" | "exit" | "radar" | "replay" | "performance";

export function ToolIntro({ tool, title, description, compact = false, children }: {
  tool: Tool;
  title: ReactNode;
  description: string;
  compact?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className={compact ? "tool-intro condensed" : "tool-intro"}>
      <div className="tool-copy">
        <h1>{title}<span>.</span></h1>
        <p>{description}</p>
        {children}
      </div>
      <SignalArt index={tool} />
    </section>
  );
}

export function AddressField({ label, placeholder, value, onChange, action, busy, disabled }: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  action: string;
  busy: boolean;
  disabled?: boolean;
}) {
  return (
    <div className="scanner">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
        <circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>
      </svg>
      <input aria-label={label} placeholder={placeholder} spellCheck={false} autoComplete="off"
        value={value} onChange={e => onChange(e.target.value)} disabled={disabled} />
      <button type="submit" disabled={busy || disabled} aria-busy={busy}>
        {busy ? "Checking…" : action}
        <svg width="18" height="18" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="1.8" fill="none" aria-hidden>
          <path d="M2 10h15m-6-6 6 6-6 6"/>
        </svg>
      </button>
    </div>
  );
}

export function ToolGuide({ title, items }: { title: string; items: [string, string][] }) {
  return (
    <section className="tool-guide">
      <h2>{title}</h2>
      <div>
        {items.map(([heading, text], i) => (
          <details key={heading} open={i === 0}>
            <summary>{heading}</summary>
            <p>{text}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

export function Metric({ label, value, note, danger }: {
  label: string; value: string; note?: string; danger?: boolean;
}) {
  return (
    <div className="metric">
      <p>{label}</p>
      <strong className={danger ? "metric-danger" : ""}>{value}</strong>
      {note && <small>{note}</small>}
    </div>
  );
}
