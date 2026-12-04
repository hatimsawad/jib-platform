import { McpServer } from "@modelcontextprotocol/server";
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { PostHog, instrument } from "@posthog/mcp";
import { registerJibTools } from "./tools.js";

const token = process.env.POSTHOG_PROJECT_TOKEN;
const host = process.env.POSTHOG_HOST ?? "https://eu.i.posthog.com";
if (!token || host !== "https://eu.i.posthog.com") {
  process.stderr.write(
    "Configure POSTHOG_PROJECT_TOKEN and the EU PostHog host in the MCP server environment.\n",
  );
  process.exit(1);
}

const server = new McpServer(
  { name: "jib-mcp-server", version: "1.0.0" },
  { maxToolInputElements: 64 },
);
const posthog = new PostHog(token, { host });
instrument(server, posthog, {
  serverBuild: process.env.JIB_MCP_BUILD ?? "local",
  logger: (message) => process.stderr.write(`[PostHog MCP] ${message}\n`),
});
registerJibTools(server, "stdio");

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
