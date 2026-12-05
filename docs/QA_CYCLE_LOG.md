# JIB QA cycle record

Date: 2026-12-05  
Branch: `feat/customer-order-experience`  
Pull request: #5 (still Draft; not merged)

## What was actually exercised

These are deterministic scenario batches inside automated tests or read-only SQL checks. They are **not** 3,000 complete end-to-end app-wide audit/fix/retest cycles, and must not be described as such.

| Area | Scenario count | Coverage |
|---|---:|---|
| Manager dashboard invariants | 3,000 | Active order counts, waiting courier counts, COD sums, online courier freshness, overdue merchant/courier assignment alerts |
| Manager courier disconnect alerts | 3,000 | Assigned/picked-up orders with fresh, stale, offline, and unapproved courier states |
| Cart restoration | 3,000 | Stored cart validation, quantity/price/option bounds, cross-store isolation, malformed storage |
| Branch availability | 3,000 | Approved/open state, weekly schedules, overrides, overnight windows, Casablanca timezone |
| Duplicate submit guard | 3,000 | Concurrent same-session submissions resolve through one in-flight operation |
| Checkout idempotency key | 3,000 | Same payload reuses a persisted UUID; changed payload gets a new key |
| Courier pay bands | 3,000 | Distances from 0.01 to 30.00 km; zero mismatches against 10/20/25 MAD bands |

## Verified results

- Supabase security SQL test executed in a transaction and rolled back successfully after the idempotency, courier-offline guard, and pay-band assertions were added.
- Database privilege check: anonymous cannot call the idempotent order RPC or courier online toggle; authenticated can call the approved RPCs; the legacy non-idempotent order RPC is not executable by authenticated users.
- The order idempotency table is not readable by anon/authenticated roles.
- The 3,000-distance SQL batch returned 3,000 scenarios and 0 mismatches.
- GitHub Actions run `47515560292` completed successfully for the 3,000-scenario test set before the Manager APK workspace was added.
- GitHub Actions run `47514855400` successfully built and package-verified Customer, Merchant, and Courier debug APKs. The subsequent workflow was expanded to include a separate Manager APK and is being re-run.

## Still not verified end-to-end

- No real customer order was placed. Customer delivery fees remain disabled, so production checkout is intentionally blocked.
- The live database currently has no active order or approved/online courier to exercise a real dispatch and delivery.
- The attempted temporary real-order transaction was blocked by the database safety gate; no fake auth user or business rows were created.
- Android background tracking has been compiled into APKs, but has not yet been physically tested on a phone with screen locked, app swiped away, GPS permission denied/granted, network loss, and logout.
- Vercel has not produced a fresh deployment for the latest commits because the project hit its build-rate limit. No plan upgrade or repeated deployment attempts were made.
- Remote/local Supabase migration history still has documented drift in `DATABASE_MIGRATION_DRIFT.md`; no automatic repair or destructive reset was performed.

## Release decision

JIB is **not yet ready for public launch**. The next meaningful acceptance gate is a physical Android test and a real order flow after an approved branch is open and the customer delivery fee is explicitly configured.
