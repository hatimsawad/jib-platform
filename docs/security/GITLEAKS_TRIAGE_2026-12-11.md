# JIB Gitleaks triage — 2026-12-11

## Scope
A Gitleaks v8.30.1 scan covered 876 Git commits and all fetched repository branches on the `release/jib-pilot` branch. The first scan reported four `generic-api-key` matches. The JSON report was downloaded and inspected with secret values redacted.

## Triage

| Fingerprint location | Classification | Reason for exact allowlist |
|---|---|---|
| `.github/workflows/jib-android-apks.yml` lines 38, 42, 45 across three commits | Verified Supabase publishable client key | The value format begins with `sb_publishable_`, which is a public client key intended for browser/mobile client configuration. It is not a `service_role` key or a secret key. Keep RLS and least-privilege grants as the actual protection boundary. |
| `docs/catalog/mcdonalds-rabat-jib-pricing.v1.json` line 417 | Catalog identifier, not a credential | The JSON uses `key` as a repeated product/option identifier field. The dataset contains 50 such identifiers with 18 distinct values; this is catalogue identity metadata, not an API credential or connection secret. |

## Guardrails
- Only the four exact Gitleaks fingerprints above are allowlisted in the repository-root `.gitleaksignore`.
- No rule-wide allowlist, path-wide ignore, or blanket `generic-api-key` suppression was added.
- New or changed matches continue to fail the history-scan workflow.
- This does not prove GitHub's native Secret Scanning feature is enabled; that setting remains unverified through the available GitHub connection.
- If the published Supabase client key is ever replaced by a secret/service-role key, treat it as a credential incident and rotate it immediately. Never place `service_role` or secret keys in client code or public workflows.

## Evidence
- Initial scan: GitHub Actions run 48850681241 (Gitleaks v8.30.1, checksum verified).
- Report artifact: `jib-gitleaks-history-report` (redacted values).
- Scan commit: 80075b9925cbd1d8c47999bb1720335db189e243.
