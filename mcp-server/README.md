# JIB MCP Server

A separate, read-only MCP companion for JIB. The customer app, Supabase schema, orders, stores, and merchant/courier workflows are not changed by this service.

## Remote endpoint (Vercel)

- Transport: Streamable HTTP using MCP SDK v2 and `mcp-handler` v2
- Endpoint: `/api/mcp`
- Authentication: required static bearer token (`JIB_MCP_ACCESS_TOKEN`, minimum 32 characters)
- Runtime: Node.js 22+
- Remote POST body limit: 64 KiB, enforced before MCP JSON parsing; compressed request bodies are rejected.
- Local stdio tool input ceiling: 64 combined array elements/object members per tool call.
- PostHog: project 382343, EU ingestion host `https://eu.i.posthog.com`

Set these environment variables on the dedicated Vercel project:

- `POSTHOG_PROJECT_TOKEN`: secret project token for PostHog project 382343
- `POSTHOG_HOST`: exactly `https://eu.i.posthog.com`
- `JIB_MCP_ACCESS_TOKEN`: long random secret; keep it private and provide it only to authorized MCP clients
- `JIB_SUPABASE_URL`: `https://eqktaqqkyubsiikelagl.supabase.co`
- `JIB_SUPABASE_PUBLISHABLE_KEY`: public/publishable key only (optional tool)

Do not use a Supabase service-role key. Never commit `.env` or secrets.

## Local development

```sh
npm install
npm run check
npm run dev
```

The local stdio mode remains available for desktop MCP clients:

```sh
npm run build:stdio
npm run start:stdio
```

## Read-only tools

- `jib_mcp_status`: confirms service and configuration flags; exposes no credentials.
- `jib_public_store_count`: reads only the count of approved stores visible to the Supabase public role. It does not read customer, merchant, or order records.

The Supabase request is restricted to JIB's known project hostname and uses only the public/publishable key.

## PostHog

The official `@posthog/mcp` SDK instruments tool calls as `$mcp_tool_call`. The remote route flushes queued analytics before returning each invocation. The stdio mode shuts down the PostHog client when stdin closes or the process receives SIGINT/SIGTERM.

The remote endpoint is hosted as a separate Vercel project rooted at this directory. It does not share or change the JIB frontend's Vercel project settings.
