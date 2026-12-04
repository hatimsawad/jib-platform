import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export function registerJibTools(
  server: McpServer,
  transport: "stdio" | "streamable-http",
): void {
  server.tool(
    "jib_mcp_status",
    "Read-only health check for the JIB MCP companion server. Does not modify JIB data.",
    {},
    async () => ({
      content: [{
        type: "text",
        text: JSON.stringify({
          service: "jib-mcp-server",
          status: "running",
          transport,
          posthogConfigured: Boolean(process.env.POSTHOG_PROJECT_TOKEN),
          jibSupabaseConfigured: Boolean(
            process.env.JIB_SUPABASE_URL &&
            process.env.JIB_SUPABASE_PUBLISHABLE_KEY
          ),
          permissions: "read-only",
        }, null, 2),
      }],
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
          content: [{
            type: "text",
            text: "JIB Supabase is not configured. Add JIB_SUPABASE_URL and JIB_SUPABASE_PUBLISHABLE_KEY to the MCP server environment.",
          }],
        };
      }

      let endpoint: URL;
      try {
        endpoint = new URL(
          "/rest/v1/stores?select=id&status=eq.approved&limit=1",
          supabaseUrl,
        );
      } catch {
        return {
          isError: true,
          content: [{ type: "text", text: "JIB Supabase URL is invalid." }],
        };
      }

      // Restrict outbound requests to this known JIB Supabase project.
      if (
        endpoint.protocol !== "https:" ||
        endpoint.hostname !== "eqktaqqkyubsiikelagl.supabase.co"
      ) {
        return {
          isError: true,
          content: [{
            type: "text",
            text: "JIB Supabase URL does not match the configured JIB project.",
          }],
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
            content: [{
              type: "text",
              text: `JIB Supabase read failed with HTTP ${response.status}. Check the public read policy and environment settings.`,
            }],
          };
        }

        const range = response.headers.get("content-range") ?? "";
        const total = range.match(/\\/(\\d+|\\*)$/)?.[1];
        if (!total || total === "*") {
          return {
            isError: true,
            content: [{
              type: "text",
              text: "Supabase responded, but did not provide an exact count. Check the REST count response.",
            }],
          };
        }

        return {
          content: [{
            type: "text",
            text: JSON.stringify({
              metric: "approved_public_stores",
              count: Number(total),
              source: "JIB Supabase public read API",
              readOnly: true,
            }, null, 2),
          }],
        };
      } catch {
        return {
          isError: true,
          content: [{
            type: "text",
            text: "Could not reach JIB Supabase. Check the URL and network access.",
          }],
        };
      }
    },
  );
}
