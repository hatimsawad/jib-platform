import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { PostHog, instrument } from "@posthog/mcp";

const token = process.env.POSTHOG_PROJECT_TOKEN;
const host = process.env.POSTHOG_HOST;
if (!token || !host) {
  process.stderr.write(
    "Missing POSTHOG_PROJECT_TOKEN or POSTHOG_HOST. Configure them in the MCP server environment.\n",
  );
  process.exit(1);
}

const server = new McpServer({
  name: "jib-mcp-server",
  version: "1.0.0",
});

const posthog = new PostHog(token, { host });
instrument(server, posthog, {
  serverBuild: process.env.JIB_MCP_BUILD ?? "local",
  logger: (message) => process.stderr.write(`[PostHog MCP] ${message}\n`),
});

server.tool(
  "jib_mcp_status",
  "Read-only health check for the JIB MCP companion server. Does not modify JIB data.",
  {},
  async () => ({
    content: [
      {
        type: "text",
        text: JSON.stringify(
          {
            service: "jib-mcp-server",
            status: "running",
            transport: "stdio",
            posthogConfigured: true,
            jibSupabaseConfigured: Boolean(
              process.env.JIB_SUPABASE_URL &&
                process.env.JIB_SUPABASE_PUBLISHABLE_KEY,
            ),
            permissions: "read-only",
          },
          null,
          2,
        ),
      },
    ],
  }),
);

server.tool(
  "jib_public_store_count",
  "Read-only count of approved JIB stores visible through Supabase public access. Returns no customer, merchant, or order data.",
  {},
  async () => {
    const supabaseUrl = process.env.JIB_SUPABASE_URL;
    const publishableKey = process.env.JIB_SUPABASE_PUBLISHABLE_KEY;

    if (!supabaseUrl || !publishableKey) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "JIB Supabase is not configured. Add JIB_SUPABASE_URL and JIB_SUPABASE_PUBLISHABLE_KEY to the MCP server environment.",
          },
        ],
      };
    }

    let endpoint: URL;
    try {
      endpoint = new URL("/rest/v1/stores?select=id&status=eq.approved&limit=1", supabaseUrl);
    } catch {
      return {
        isError: true,
        content: [{ type: "text", text: "JIB Supabase URL is invalid." }],
      };
    }

    if (endpoint.protocol !== "https:") {
      return {
        isError: true,
        content: [{ type: "text", text: "JIB Supabase URL must use HTTPS." }],
      };
    }

    try {
      const response = await fetch(endpoint, {
        method: "GET",
        headers: {
          apikey: publishableKey,
          Authorization: `Bearer ${publishableKey}`,
          Prefer: "count=exact",
          Range: "0-0",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (!response.ok) {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: `JIB Supabase read failed with HTTP ${response.status}. Check the public read policy and environment settings.`,
            },
          ],
        };
      }

      const range = response.headers.get("content-range") ?? "";
      const total = range.match(/\/(\d+|\*)$/)?.[1];
      if (!total || total === "*") {
        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Supabase responded, but did not provide an exact count. Check the REST count response.",
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                metric: "approved_public_stores",
                count: Number(total),
                source: "JIB Supabase public read API",
                readOnly: true,
              },
              null,
              2,
            ),
          },
        ],
      };
    } catch {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: "Could not reach JIB Supabase. Check the URL and network access.",
          },
        ],
      };
    }
  },
);

const transport = new StdioServerTransport();
let closing = false;

async function shutdown(exitCode = 0): Promise<void> {
  if (closing) return;
  closing = true;
  try {
    await posthog.shutdown();
  } catch (error) {
    process.stderr.write(
      `PostHog shutdown failed: ${error instanceof Error ? error.message : "unknown error"}\n`,
    );
    exitCode = 1;
  }
  process.exit(exitCode);
}

// MCP stdio clients normally close stdin before sending SIGTERM.
process.stdin.once("end", () => void shutdown());
process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());

try {
  await server.connect(transport);
} catch (error) {
  process.stderr.write(
    `JIB MCP server failed: ${error instanceof Error ? error.message : "unknown error"}\n`,
  );
  await shutdown(1);
}
