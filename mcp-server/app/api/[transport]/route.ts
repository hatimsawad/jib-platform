import { createMcpHandler } from "mcp-handler";
import { PostHog, instrument, withMcpSessionHeader } from "@posthog/mcp";
import { registerJibTools } from "../../../src/tools";
import {
  isValidAccessToken,
  limitMcpRequestBody,
} from "../../../src/security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let posthogClient: PostHog | undefined;

function getPostHog(): PostHog {
  const token = process.env.POSTHOG_PROJECT_TOKEN;
  const host = process.env.POSTHOG_HOST ?? "https://eu.i.posthog.com";
  if (!token || host !== "https://eu.i.posthog.com") {
    throw new Error("PostHog EU analytics environment is not configured.");
  }
  posthogClient ??= new PostHog(token, { host });
  return posthogClient;
}

function createInstrumentedHandler() {
  let analytics: ReturnType<typeof instrument> | undefined;
  const baseHandler = createMcpHandler(
    (server) => {
      analytics = instrument(server, getPostHog(), {
        serverBuild: process.env.VERCEL_GIT_COMMIT_SHA ?? "vercel-preview",
        logger: (message) => console.error(`[PostHog MCP] ${message}`),
      });
      registerJibTools(server, "streamable-http");
    },
    {
      serverInfo: { name: "jib-mcp-server", version: "1.0.0" },
    },
  );

  const sessionHandler = withMcpSessionHeader(baseHandler);
  return async (request: Request): Promise<Response> => {
    const response = await sessionHandler(request);
    await analytics?.flush();
    return response;
  };
}

async function handleMcp(request: Request): Promise<Response> {
  const configuredToken = process.env.JIB_MCP_ACCESS_TOKEN;
  if (!configuredToken || configuredToken.length < 32) {
    return Response.json(
      { error: "MCP access token is not configured correctly." },
      { status: 503 },
    );
  }
  if (!isValidAccessToken(request, configuredToken)) {
    return Response.json(
      { error: "Unauthorized." },
      {
        status: 401,
        headers: { "WWW-Authenticate": 'Bearer realm="JIB MCP"' },
      },
    );
  }

  const boundedRequest = await limitMcpRequestBody(request);
  if (boundedRequest instanceof Response) return boundedRequest;

  try {
    return await createInstrumentedHandler()(boundedRequest);
  } catch (error) {
    console.error(
      "JIB MCP request failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    return Response.json({ error: "MCP request failed." }, { status: 500 });
  }
}

export const GET = handleMcp;
export const POST = handleMcp;
export const DELETE = handleMcp;
