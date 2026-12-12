# JIB service inventory — 2026-12-12
This is a read-only inventory of JIB-associated services discovered through the connected GitHub, Supabase and Vercel tools. It is not a complete inventory of private accounts or services not visible to those connections. Nothing was deleted, paused, upgraded or reconfigured.

| Service | Observed item | Current evidence | Classification / action |
|---|---|---|---|
| GitHub | `hatimsawad/jib-platform` | Public repository; default branch `main`; release `release/jib-pilot` at `19a9c99` at audit start | Active source of truth for this release. Work branch created separately. |
| GitHub | Open PR #1 | JIB MCP read-only + PostHog | Legacy draft; no merge decision. |
| GitHub | Open PR #2 | Separate Android debug apps | Legacy draft; no merge decision. Do not treat APKs as production signed or real-device verified. |
| GitHub | Open PR #3 | Previous courier wage tiers | Legacy draft; conflicts with current 10/20/25/25 DH bands. Do not merge. |
| GitHub | Open PR #4 | Competitor catalogue staging | Legacy draft; import approval is not partnership authorization. Do not merge. |
| GitHub | Open PR #6 | Customer catalogue redesign | Legacy draft; branch/product truth and rights review required. Do not merge. |
| Supabase | `eqktaqqkyubsiikelagl` | `ACTIVE_HEALTHY`, `eu-west-1`, 79 applied migrations | JIB hosted Production only. No schema/data changes during this audit. |
| Supabase | Native Local | Workflow `JIB Supabase Native Local Bootstrap` last passed on base commit | Ephemeral CI sandbox, no hosted Production DB. Primary test environment until owner decides otherwise. |
| Supabase Edge Functions | `admin-invite-courier` v2 | Previously verified ACTIVE, JWT verification enabled | Deployed JIB function; no modification performed. |
| Supabase Edge Functions | `courier-location` v3 | Previously verified ACTIVE, JWT verification enabled | Deployed JIB function; no modification performed. |
| Vercel | `jib-platform-web` | Latest deployment READY for commit `19a9c99`; SSO protection is enabled for non-custom domains | Current JIB web preview project. Preview is not Production. |
| Vercel | `jib-platform` | Project exists in connected Vercel account | Older/legacy JIB-associated project candidate; ownership and traffic not established. Do not modify or delete. |
| Cloudflare Workers | `release-jib-pilot-jib-platform` | Prior Native/preview workflow reported READY, database disconnected | Preview-only worker; confirm latest commit-specific run before reuse. |
| PostHog / JIB MCP | Mentioned by PR #1 | PR describes project 382343 telemetry; no fresh connector verification in this audit | Optional historical integration; no change. |

## Not deleted or changed
No Vercel project, deployment, alias, domain, Worker, Supabase project, Edge Function, database row, migration history, or GitHub PR was deleted or changed by inventory. The current report deliberately does not inspect or name unrelated projects (including BLAD) beyond enforcing the no-touch boundary.

## Items that still need owner choice
- Do not pause/delete the old `jib-platform` Vercel project until the owner confirms its purpose and that no domain/build depends on it.
- Do not pause or delete any Supabase project to free the 2-project Free quota.
- Keep JIB-Pilot-Test uncreated until the owner chooses one of the documented environment options.
