// Minimal Google Gemini client (free tier works). Every caller has a rule-based
// fallback, so a missing key, a quota limit or a timeout never breaks a report.

import "server-only";

const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

export const geminiConfigured = () => Boolean(KEY);

type Part = { text?: string };
type GenResponse = { candidates?: { content?: { parts?: Part[] } }[]; error?: { message?: string } };

// Second free model, tried once when the first is overloaded (503), rate-limited (429) or too slow.
const BACKUP = process.env.GEMINI_BACKUP_MODEL || "gemini-flash-lite-latest";

type Opts = { system: string; prompt: string; json?: boolean; maxTokens?: number; timeoutMs?: number };

/** One text generation. `json` asks Gemini for a JSON reply (parse it yourself). Throws on any failure. */
export async function generate(opts: Opts): Promise<string> {
  if (!KEY) throw new Error("GEMINI_API_KEY is not set.");
  try {
    return await call(MODEL, opts);
  } catch (err) {
    const busy = err instanceof Error && (/Gemini (429|500|503)/.test(err.message) || err.name === "TimeoutError" || /timeout|aborted/i.test(err.message));
    if (!busy || BACKUP === MODEL) throw err;
    return call(BACKUP, opts);
  }
}

async function call(model: string, opts: Opts): Promise<string> {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": KEY ?? "" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: "user", parts: [{ text: opts.prompt }] }],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: opts.maxTokens ?? 400,
        // Short, factual answers: no long hidden reasoning (keeps it fast and inside the free quota).
        thinkingConfig: { thinkingLevel: "minimal" },
        ...(opts.json ? { responseMimeType: "application/json" } : {}),
      },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(opts.timeoutMs ?? 12_000),
  });
  const j = (await res.json().catch(() => ({}))) as GenResponse;
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${j.error?.message ?? "request failed"}`);
  const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
  if (!text) throw new Error("Gemini returned no text.");
  return text;
}
