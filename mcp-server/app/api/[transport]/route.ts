import { timingSafeEqual } from "node:crypto";
import { createMcpHandler } from "mcp-handler";
import { PostHog, instrument, withMcpSessionHeader } from "@posthog/mcp";
import { registerJibTools } from "../../../src/tools.js";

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

function hasValidAccessToken(request: Request): boolean {
  const expected = process.env.JIB_MCP_ACCESS_TOKEN;
  const authorization = request.headers.get("authorization") ?? "";
  const supplied = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";
  if (!expected || expected.length < 32 || !supplied) return false;

  const suppliedBytes = Buffer.from(supplied);
  const expectedBytes = Buffer.from(expected);
  return suppliedBytes.length === expectedBytes.length &&
    timingSafeEqual(suppliedBytes, expectedBytes);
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
    {},
    { basePath: "/api" },
  );

  const sessionHandler = withMcpSessionHeader(baseHandler);
  return async (request: Request): Promise<Response> => {
    const response = await sessionHandler(request);
    // Serverless invocations may freeze immediately after returning.
    await analytics?.flush();
    return response;
  };
}

async function handleMcp(request: Request): Promise<Response> {
  if (!process.env.JIB_MCP_ACCESS_TOKEN) {
    return Response.json(
      { error: "MCP access token is not configured." },
      { status: 503 },
    );
  }
  if (!hasValidAccessToken(request)) {
    return Response.json(
      { error: "Unauthorized." },
      {
        status: 401,
        headers: { "WWW-Authenticate": 'Bearer realm="JIB MCP"' },
      },
    );
  }

  try {
    return await createInstrumentedHandler()(request);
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
