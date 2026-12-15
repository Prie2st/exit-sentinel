// Minimal Google Gemini client (free tier works). Every caller has a rule-based
// fallback, so a missing key, a quota limit or a timeout never breaks a report.

import "server-only";

const KEY = process.env.GEMINI_API_KEY;
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

export const geminiConfigured = () => Boolean(KEY);

type Part = { text?: string };
type GenResponse = { candidates?: { content?: { parts?: Part[] } }[]; error?: { message?: string } };

/** One text generation. `json` asks Gemini for a JSON reply (parse it yourself). Throws on any failure. */
export async function generate(opts: { system: string; prompt: string; json?: boolean; maxTokens?: number; timeoutMs?: number }): Promise<string> {
  if (!KEY) throw new Error("GEMINI_API_KEY is not set.");
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: opts.system }] },
      contents: [{ role: "user", parts: [{ text: opts.prompt }] }],
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: opts.maxTokens ?? 400,
        // Short, factual answers: no long hidden reasoning (keeps it fast and inside the free quota).
        thinkingConfig: { thinkingBudget: 0 },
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
