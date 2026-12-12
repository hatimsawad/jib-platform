# JIB release checklist — owner gates
## Branch and review
- [ ] Work on feature branches created from `release/jib-pilot`.
- [ ] Every change has tests, commit SHA, CI links, and an explicit status.
- [ ] Open PRs target `release/jib-pilot`, never `main`.
- [ ] PR #1, #2, #3, #4, and #6 remain separate owner decisions; do not auto-merge.
- [ ] Protect `release/jib-pilot`: require PR, required checks, disallow force-push and deletion.
## Red approval gates
- [ ] Written approval before any SQL/schema/data/migration operation on Production `eqktaqqkyubsiikelagl`.
- [ ] Written approval before merge to `main`, Production deploy, Production ENV/domain/Worker change.
- [ ] Written approval before pause/delete/modify any Supabase or Vercel project, or edit migration history.
- [ ] Written approval before paid spend/upgrade.
- [ ] No touch to FILOVO, BLACKNESS/ZAYRO, BLAD.
- [ ] Never disable RLS or commit a secret.
## Product / accounting
- [ ] Default `courier_purchase`; `merchant_accept` is explicitly set per brand/store or branch and retains existing guarded flow.
- [ ] No merchant commission, payable, wallet, settlement or payout UI/database workflow.
- [ ] Separate goods value, delivery fee, courier wage, purchase advance, COD collected/deposited and reimbursement.
- [ ] Customer consent snapshot and every later price/substitution approval are immutable and auditable.
- [ ] No Push, card payment, GPS background, APK signing, or concurrent-user guarantee without direct tests.
## Go / No-Go
- [ ] M1 clean 79-version baseline replay and selected upgrade parity.
- [ ] M2 local E2E balances all accounting journals and approval transitions.
- [ ] M3 every customer-visible branch and product passes readiness/rights/price gates.
- [ ] M4 manager actions and metrics are live and audited.
- [ ] M5 role-specific apps, Auth recovery, French, no electronic payment UI.
- [ ] M6 no unresolved P0/P1 and positive/negative authorization tests.
- [ ] M7 signed native APKs pass real-phone GPS and shift tests.
- [ ] M8 backup restore, field runbook, legal review, and 100/500/1000 load test complete.
- [ ] Separate written Production Go approval.
