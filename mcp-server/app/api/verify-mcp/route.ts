import { timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const formPage = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>JIB MCP one-time verification</title></head>
<body style="font:16px system-ui;max-width:34rem;margin:3rem auto;padding:1rem">
<h1>JIB MCP one-time verification</h1>
<p>This temporary protected page runs a read-only MCP status tool call and returns a sanitized result.</p>
<form method="post">
<label>One-time verification key <input type="password" name="key" required autocomplete="off" style="display:block;width:100%;padding:.7rem;margin:.5rem 0"></label>
<button type="submit" style="padding:.7rem 1rem">Run read-only MCP test</button>
</form>
</body></html>`;

function validKey(supplied: string, expected: string): boolean {
  const a = Buffer.from(supplied);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function rpc(endpoint: URL, accessToken: string, payload: object, sessionId?: string) {
  const headers = new Headers({
    authorization: `Bearer ${accessToken}`,
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  });
  if (sessionId) headers.set("mcp-session-id", sessionId);

  const response = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  const text = await response.text();
  let data: unknown = null;
  if (text.trim()) {
    const dataLines = text.split(/\r?\n/).filter((line) => line.startsWith("data:"));
    const candidate = dataLines.length
      ? dataLines[dataLines.length - 1].slice(5).trim()
      : text.trim();
    try { data = JSON.parse(candidate); } catch { data = { unparsedResponse: true }; }
  }
  return {
    status: response.status,
    ok: response.ok,
    sessionId: response.headers.get("mcp-session-id") ?? sessionId,
    data,
  };
}

export async function GET() {
  return new Response(formPage, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store, max-age=0",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}

export async function POST(request: Request) {
  const expected = process.env.JIB_MCP_VERIFY_KEY;
  const accessToken = process.env.JIB_MCP_ACCESS_TOKEN;
  if (!expected || !accessToken) {
    return Response.json({ error: "Temporary verification is not configured." }, { status: 503 });
  }

  const form = await request.formData();
  const supplied = form.get("key");
  if (typeof supplied !== "string" || !validKey(supplied, expected)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const endpoint = new URL("/api/mcp", request.url);
  const initialized = await rpc(endpoint, accessToken, {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-11-25",
      capabilities: {},
      clientInfo: { name: "JIB one-time verification", version: "1.0.0" },
    },
  });

  if (!initialized.ok) {
    return Response.json({
      initializeStatus: initialized.status,
      error: "MCP initialize failed.",
    }, { status: 502 });
  }

  const listed = await rpc(endpoint, accessToken, {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/list",
    params: {},
  }, initialized.sessionId ?? undefined);

  if (!listed.ok) {
    return Response.json({
      initializeStatus: initialized.status,
      toolsListStatus: listed.status,
      error: "MCP tools/list failed.",
    }, { status: 502 });
  }

  const called = await rpc(endpoint, accessToken, {
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: {
      name: "jib_mcp_status",
      arguments: {
        context: "Verify the JIB MCP server status and PostHog instrumentation.",
        llm_model: "unknown",
        conversation_id: "jib-mcp-one-time-verification",
      },
    },
  }, listed.sessionId ?? initialized.sessionId ?? undefined);

  return Response.json({
    initializeStatus: initialized.status,
    toolsListStatus: listed.status,
    toolCallStatus: called.status,
    listedToolNames: (listed.data as any)?.result?.tools?.map((tool: any) => tool.name) ?? [],
    toolResult: (called.data as any)?.result?.content?.map((item: any) => item.text) ?? [],
    isError: (called.data as any)?.result?.isError ?? false,
  }, { status: called.ok ? 200 : 502 });
}
