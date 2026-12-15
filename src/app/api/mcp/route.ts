// POST /api/mcp → a stateless MCP server (Streamable HTTP, JSON responses), so any AI agent
// (Solana Agent Kit, Cursor, desktop AI assistants…) can add Outpost by URL and call its tools.
// Read-only: no tool signs or sends anything.
import { TOOLS } from "@/lib/mcp-tools";

export const maxDuration = 60;
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type, mcp-protocol-version, mcp-session-id" };

type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method?: string; params?: Record<string, unknown> };

const reply = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
const fail = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function handle(m: Rpc): Promise<object | null> {
  if (m.id === undefined) return null; // a notification: nothing to answer
  switch (m.method) {
    case "initialize": {
      const asked = typeof m.params?.protocolVersion === "string" ? m.params.protocolVersion : "";
      return reply(m.id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "outpost", title: "Outpost: Solana token risk", version: "1.0.0" },
        instructions: "Call price_check before any Solana swap and don't trade on 'block'. Call token_risk before buying or to decide whether to exit a token.",
      });
    }
    case "ping":
      return reply(m.id, {});
    case "tools/list":
      return reply(m.id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case "tools/call": {
      const tool = TOOLS.find((t) => t.name === m.params?.name);
      if (!tool) return fail(m.id, -32602, `Unknown tool: ${String(m.params?.name)}`);
      try {
        const out = await tool.run((m.params?.arguments as Record<string, unknown>) ?? {});
        return reply(m.id, { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out });
      } catch (err) {
        return reply(m.id, { content: [{ type: "text", text: err instanceof Error ? err.message : "Tool failed." }], isError: true });
      }
    }
    default:
      return fail(m.id, -32601, `Method not found: ${m.method}`);
  }
}

export function OPTIONS() {
  return new Response(null, { headers: CORS });
}

export function GET() {
  // This server doesn't open server-sent event streams.
  return new Response("Outpost MCP server: POST JSON-RPC here. Tools: " + TOOLS.map((t) => t.name).join(", "), { status: 405, headers: { ...CORS, allow: "POST" } });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Rpc | Rpc[] | null;
  if (!body) return Response.json(fail(null, -32700, "Parse error"), { status: 400, headers: CORS });
  const msgs = Array.isArray(body) ? body : [body];
  const out = (await Promise.all(msgs.map(handle))).filter((x): x is object => x !== null);
  if (!out.length) return new Response(null, { status: 202, headers: CORS });
  return Response.json(Array.isArray(body) ? out : out[0], { headers: CORS });
}
