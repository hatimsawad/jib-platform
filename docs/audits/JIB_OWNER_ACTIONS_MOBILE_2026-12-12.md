# Owner actions from a phone — JIB release baseline (2026-12-12)

This document lists owner-only actions that the connected engineering tools could not safely or technically complete. No action below has been taken.

## 1. Enable protection on release/jib-pilot (free for this public repository)

Open the repository Settings in a mobile browser:
`https://github.com/hatimsawad/jib-platform/settings/branches`

Use the browser's Desktop site if GitHub's mobile layout hides Settings.

Create a branch protection rule with:

- Branch name pattern: `release/jib-pilot`
- Require a pull request before merging.
- Require the CI status checks that have passed on PR #15: the Debug Smoke job and the Supabase Native Local job (use the exact job/check names shown in PR Checks).
- Block force pushes.
- Block branch deletion.
- Do not add a required approving review unless another reviewer is available; a solo owner cannot approve their own PR.

Do not apply the rule to `main` as part of this action. Verify the rule appears under Branch protection after saving.

## 2. Supabase test-environment choices

Current JIB production project: `eqktaqqkyubsiikelagl`. It is not to be used as the test database. JIB-Pilot-Test was not created because the connected account currently reached the Free active-project limit.

| Option | Starting cost | Effect / risk | Owner step |
|---|---:|---|---|
| Supabase Native Local in GitHub Actions | $0 | Ephemeral; each CI job creates an isolated database and throws it away afterwards. It is the immediate test environment but not a permanent shared database. Public Alpha runtime. | No account change required. |
| A second genuinely independent Supabase account | $0 Free | A Free owner gets two active projects across organizations. The owner must remain a genuine separate account/member; do not share passwords or create a paper account merely to bypass limits. Data is separate and team access needs deliberate role assignment. Free projects can pause after a week of low DB activity. | Owner creates a project from a separate account on the phone, then grants access only with a suitable least-privilege role. No secrets should be pasted in chat. |
| Pause one current Free project | $0 | A paused Free project no longer counts toward the two active-project limit and retains its data/settings, but any app relying on it will be unavailable until restored. | Owner chooses the exact project and confirms its users/services can tolerate downtime. No project is paused by engineering. |
| Pro organization | From $25/month; additional project compute from $10/month | Removes Free inactivity pausing for projects in that paid organization and provides backups/quotas, but adds recurring spend and possible usage charges. | Owner reviews the billing estimate and explicitly approves before any upgrade. |

Official references:
- https://supabase.com/docs/guides/platform/billing-on-supabase
- https://supabase.com/docs/guides/platform/free-project-pausing
- https://supabase.com/pricing

## 3. Temporary live phone preview — feasibility

Technically feasible without a Vercel upgrade:

1. A public GitHub Actions Linux runner starts Supabase Native Local with synthetic fixtures.
2. It starts Vite Preview and proxies only the local Native endpoints (REST, Auth, Storage and Realtime) through the Vite preview server. Vite supports `preview.proxy`.
3. It launches a Cloudflare Quick Tunnel to the preview. Cloudflare's `--allowed-mail` option can require a one-time email PIN before access.
4. The job is time-limited (recommended 90 minutes; maximum requested 120), and shuts down the local database and tunnel at job completion/cancellation.

Conditions and limitations:
- It must connect only to the ephemeral Native Local stack, never to `eqktaqqkyubsiikelagl`.
- It uses synthetic accounts and records only. Do not expose production data, production secrets, or KYC images.
- Quick Tunnels have no SLA, the URL changes each run, support up to 200 in-flight requests, and do not support SSE. This is a test preview, not a production hosting option.
- To protect the preview, the workflow requires a single allowed email address stored as a GitHub repository secret named `JIB_PREVIEW_ALLOWED_EMAIL`. Do not place the email or any credential in source files or chat.
- The connected GitHub integration does not have permission to create repository secrets or configure all workflow dispatch controls. The owner must add the secret from the phone's GitHub repository Settings → Secrets and variables → Actions → New repository secret. This is an owner-controlled privacy/access decision.
- The PR label can be used as the user action to start/stop a short-lived preview once the workflow is approved; do not run it against a fork or unknown head branch.

Decision: the architecture is technically suitable for a 1–2 hour controlled demo, but it is **not yet enabled or running**. Until the owner adds the email secret and approves the workflow, use Playwright screenshots/video artifacts from GitHub Actions instead.

Official references:
- https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/
- https://vite.dev/config/preview-options
- https://docs.github.com/en/actions/concepts/billing-and-usage

## 4. Current outstanding owner decisions

- Whether to create a genuinely separate Free Supabase project, pause a project (owner must identify it), or defer remote test DB until a paid plan is separately approved.
- Whether to add `JIB_PREVIEW_ALLOWED_EMAIL` as a repository secret and enable the temporary, email-protected preview workflow.
- Enable the `release/jib-pilot` branch protection rule described above.
- Review the M2 courier_purchase design before any M2 schema migration/RPC implementation.
