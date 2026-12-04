# JIB MCP Server

A separate, read-only MCP companion for JIB. It does not change the JIB customer app, Supabase schema, orders, stores, or merchant/courier workflows.

## Requirements

- Node.js 22.22 or newer
- A PostHog project token for project 382343
- JIB Supabase URL and publishable key for the optional public-store count tool

## Configure

Copy `.env.example` to `.env` and set:

- `POSTHOG_PROJECT_TOKEN`: the secret project token from PostHog project 382343
- `POSTHOG_HOST`: `https://eu.i.posthog.com`
- `JIB_SUPABASE_URL`: the existing JIB Supabase project URL
- `JIB_SUPABASE_PUBLISHABLE_KEY`: the public/publishable key only

Never use a Supabase service-role key. Never commit `.env`.

## Run

```sh
npm install
npm run check
npm start
```

The server uses stdio transport. Add it to an MCP client using the command `node` and the absolute path to `mcp-server/dist/index.js`, with the four environment variables above configured in that MCP client's environment.

## Read-only tools

- `jib_mcp_status`: confirms the MCP process and configuration flags; exposes no credentials.
- `jib_public_store_count`: reads only the count of approved stores visible to the Supabase public role. It does not read customer, merchant, or order records.

## PostHog

The official `@posthog/mcp` SDK instruments the MCP server. Each tool call is captured as `$mcp_tool_call`. Events are flushed with `posthog.shutdown()` when stdin closes or the process receives SIGINT/SIGTERM.

The server uses the EU ingestion host. It is not deployed or exposed over HTTP by this change.
