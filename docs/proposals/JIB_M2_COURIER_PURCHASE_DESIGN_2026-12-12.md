# JIB M2 — courier_purchase schema and RPC design (review draft)

**Date:** 2026-12-12  
**Base commit:** `19a9c99fd973d1c8b74f33adefd0b59e4f7f936b`  
**Status:** design only — no SQL migration has been written or executed. This document is for owner review before implementation.

## 1. Invariants

- `fulfillment_mode` is resolved as `COALESCE(store_branches.fulfillment_mode_override, brands.fulfillment_mode)`.
- Brand default: `courier_purchase`. Branch override is nullable. `merchant_accept` retains its existing flow and is not globally converted.
- Server is the only authority for state transitions, assignment, invoice totals, approval thresholds, settlement, COD, and courier pay.
- No courier accept/reject action exists.
- Every RPC checks `auth.uid()`, role, ownership/membership, current state, and idempotency where it writes.
- Purchase price, delivery fee, courier fee, advance, COD collected, COD remitted, and reimbursement remain separate monetary facts.
- No merchant commission, merchant settlement, or merchant payable ledger is introduced.
- Customer terms version and acceptance are immutable order snapshots.
- No production migration, ENV change, project creation/pause, paid service, or main merge is part of this design.

## 2. Fulfillment mode

Proposed fields:
- `brands.fulfillment_mode text NOT NULL DEFAULT 'courier_purchase'`, CHECK in (`courier_purchase`, `merchant_accept`).
- `store_branches.fulfillment_mode_override text NULL`, same CHECK.
- Read-only effective value in the order-creation transaction:
  `effective_fulfillment_mode = COALESCE(branch_override, brand_mode)`.
- Snapshot effective mode onto `orders.fulfillment_mode` so later configuration edits cannot rewrite an existing order's execution contract.

The existing `merchant_accept` path remains untouched. Dispatch trigger for `courier_purchase` is a separate path at order creation; it must not fire for `merchant_accept`.

## 3. State machine

Allowed transitions (all others rejected server-side):

| From | To | Trigger / authority |
|---|---|---|
| placed | assigned | Server auto-assignment only |
| placed | cancelled | Customer before assignment/purchase, or admin |
| placed | failed | Admin/system with reason |
| assigned | heading_to_store | Assigned courier |
| assigned | cancelled / failed | Admin; customer cancellation only under explicit pre-purchase policy |
| heading_to_store | purchasing | Assigned courier |
| heading_to_store | cancelled / failed | Admin/system with reason |
| purchasing | purchased | Assigned courier after item and invoice validation |
| purchasing | awaiting_customer_approval | Server when alternative or price delta exceeds active threshold |
| purchasing | cancelled / failed | Admin after checking whether any purchase already occurred |
| awaiting_customer_approval | purchasing | Customer approves requested change, or admin decision |
| awaiting_customer_approval | cancelled / failed | Customer decline before purchase, or admin decision; after purchase requires separate financial resolution |
| purchased | on_the_way | Assigned courier after invoice and purchased items are complete |
| purchased | failed | Admin with reason and ledger treatment |
| on_the_way | delivered | Assigned courier, valid delivery proof/confirmation |
| on_the_way | failed | Admin/system with reason |
| delivered | cash_reconciled | Admin reconciliation RPC after all cash and courier-pay postings match |
| cash_reconciled | — | Terminal |
| cancelled | — | Terminal |
| failed | — | Terminal |

Terminal states are immutable. Corrections are compensating append-only ledger entries and explicit audit events, never edits to historical rows.

## 4. Proposed data model

### 4.1 Configuration and dated policy

**M2 source of truth before M3:** `stores.fulfillment_mode` plus nullable `store_branches.fulfillment_mode_override`. M3 may normalize to `brands.fulfillment_mode` only with an audited backfill preserving all effective values.

**`purchase_policy_versions`**
- `id`, `effective_from`, `effective_to`, `created_at`, `created_by`.
- `max_price_difference_pct numeric(5,2)` (default 10.00).
- `max_purchase_advance_mad numeric(10,2)` (default 150.00).
- `purchase_settlement_mode` CHECK: `offset_against_cod` | `separate_reimbursement`.
- Unique/non-overlap constraint for effective windows; immutable published versions.
- Every edit creates a new version and audit event; no hard-coded threshold in application logic.

### 4.2 Item-level purchase facts — `courier_purchase_items`

- `id`, `order_id`, `order_item_id`, `requested_product_id`.
- `availability_status`: `available` | `missing` | `substitute_proposed` | `substitute_approved` | `unavailable`.
- `requested_quantity`, `purchased_quantity`, `actual_unit_price_mad`, `actual_line_total_mad`.
- `substitute_product_id`, `substitute_description`, `created_at`, `updated_at`.
- Unique constraint on `(order_id, order_item_id)`; nonnegative quantities and amounts; purchased quantity cannot exceed approved quantity.
- Customer-visible price is not silently changed by the courier's actual purchase price.

### 4.3 Invoice — `courier_purchase_invoices`

- `id`, `order_id`, `storage_bucket` fixed to private purchase invoice bucket, `object_path`, `sha256`.
- `invoice_total_mad`, `currency='MAD'`, `uploaded_by`, `uploaded_at`.
- FK to order; unique invoice path and idempotency key; only assigned courier can upload; admin can read through short-lived signed URL.
- Storage path convention: `<order_id>/<uuid>.<ext>`; path ownership validated server-side.
- Invoice object is private, no public URL, with explicit retention and deletion policy to be approved.

### 4.4 Customer/admin approvals — `courier_purchase_approvals`

- `id`, `order_id`, `approval_type`: `price_delta` | `substitute` | `out_of_stock` | `admin_override` | `post_purchase_resolution`.
- `requested_by`, `decided_by`, `decision`, `old_value jsonb`, `new_value jsonb`, `reason`, `requested_at`, `decided_at`.
- No approval row is overwritten; each request/decision is append-only.
- Customer can decide only approvals for their own active order; admin can decide with reason and audit.

### 4.5 Immutable order terms — `order_terms_acceptances`

- `order_id` unique, `customer_id`, `terms_version`, `accepted_at`.
- `approved_price_summary jsonb` contains the customer-approved item subtotal, delivery fee, total, currency, and pricing snapshot/version; no personal address/GPS copied into the summary.
- Later approvals are separate records linked to the order; do not rewrite the initial acceptance.
- Order creation fails unless a current terms version and customer acceptance are supplied in the same transaction.

### 4.6 Append-only accounting — `courier_purchase_ledger`

Recommended shape:
- `id`, `order_id`, `courier_id`, `entry_type`, `amount_mad > 0`, `debit_account`, `credit_account`.
- `idempotency_key` UNIQUE; `source_type`, `source_id`, `created_at`, `created_by`, `metadata` with no unnecessary personal data.
- Ledger entries are append-only; UPDATE/DELETE denied to app roles; corrections are compensating entries.
- Distinct entry types/accounts for: `purchase_advance`, `goods_cost_actual`, `customer_cod_collected`, `customer_cod_remitted`, `courier_delivery_fee_earned`, `advance_offset`, `reimbursement_due`, `reimbursement_paid`.
- Delivery fee and courier pay never get merged with product cost or advance.

**Settlement mode semantics:**
- `offset_against_cod`: offset the advance against COD handover up to the amount actually collected; any remaining advance balance remains separately visible and cannot disappear.
- `separate_reimbursement`: courier remits full COD; JIB records a separate reimbursement payable/payment for the verified advance.
- Both modes produce the same gross underlying facts; only the cash-settlement route differs.

### 4.7 Transition audit — `courier_purchase_transitions`

- `id`, `order_id`, `from_state`, `to_state`, `actor_id`, `actor_role`, `reason`, `idempotency_key`, `created_at`.
- Unique idempotency key; insert-only; no user-supplied actor identity accepted.

## 5. Automatic assignment transaction

At order creation for effective `courier_purchase` only:

1. Lock eligible courier candidate rows with `FOR UPDATE SKIP LOCKED` (or equivalent deterministic advisory-lock strategy).
2. Require courier approved, online, in same city, heartbeat/GPS timestamp no older than 60 seconds, active assigned/in-progress tasks fewer than 3, and outstanding purchase advance not greater than the effective cap.
3. Choose eligible courier deterministically (freshness then distance then stable ID tie-break); record candidate snapshot and assignment.
4. Enforce one active assignment per order and a courier active-task cap with DB constraints/transactional locks.
5. If no courier qualifies, do not silently route into merchant_accept; create an explicit unassigned/dispatch-failed state or reject order creation according to the approved pilot policy. This behavior requires owner decision before implementation.

**Outstanding advance definition must be approved:** proposed amount is net unreconciled advance principal, reduced only by verified offset/reimbursement postings—not by expected future COD.

## 6. RPC catalogue (proposed)

| RPC | Caller | Required server checks |
|---|---|---|
| `customer_create_courier_purchase_order` (or extend existing idempotent create RPC) | customer | auth.uid customer; active branch/product; effective mode; price snapshot; terms version/acceptance; request idempotency; one brand/branch basket |
| `courier_purchase_start_route` | assigned courier | auth.uid = assigned courier; state=assigned; shift online; idempotency |
| `courier_purchase_begin` | assigned courier | auth.uid = assigned courier; state=heading_to_store; current assignment |
| `courier_purchase_update_item` | assigned courier | state=purchasing; item belongs to order; valid quantities/amounts; no client-supplied approval |
| `courier_purchase_request_approval` | assigned courier | state=purchasing; alternative/price delta evidence; server recomputes threshold |
| `customer_decide_purchase_approval` | order customer | auth.uid=customer_id; approval pending; decision allowed; immutable decision event |
| `courier_purchase_upload_invoice` | assigned courier | state=purchasing; storage path ownership; file type/size/checksum; invoice idempotency |
| `courier_purchase_complete` | assigned courier | state=purchasing; every line resolved; invoice exists; sum of actual lines reconciles to invoice; approvals resolved |
| `courier_purchase_mark_on_the_way` | assigned courier | state=purchased; invoice and purchase rows complete |
| `courier_purchase_mark_delivered` | assigned courier | state=on_the_way; assigned courier; delivery proof/confirmation policy |
| `admin_purchase_decide_approval` | manager | manager role; pending approval; mandatory reason; audit |
| `admin_purchase_reassign` | manager | manager role; eligible courier; order nonterminal; preserve previous assignment history |
| `admin_purchase_fail_or_cancel` | manager | manager role; reason; whether purchase occurred; ledger compensation rules |
| `admin_purchase_reconcile_cash` | manager | manager role; delivered order; invoice/advance/COD/courier fee totals reconcile; unique reconciliation key |
| `admin_purchase_publish_policy_version` | manager | manager role; effective date non-overlap; valid values; audit snapshot |

No generic client RPC may accept arbitrary `next_state`, actor role, courier ID, invoice total, COD balance, or ledger account from the caller.

## 7. State-transition RPC contract

Each dedicated RPC calls one private transition helper that:
- locks the order row;
- validates current state and allowed transition;
- validates actor via `auth.uid()`, role, order ownership, branch/brand membership, and assignment;
- checks idempotency key;
- validates preconditions for the target state;
- writes transition history and order state in one transaction;
- appends financial postings only after source facts are verified;
- returns the canonical server state and safe display summary.

The helper itself is not executable by anon/authenticated roles. Only explicit RPCs receive the minimum required EXECUTE grants.

## 8. Negative and concurrency test matrix

Required local tests before M2 migration review:
- price delta 10% boundary and greater than 10%;
- missing item; approved substitute; unapproved substitute;
- stock exhausted; store closed;
- courier disconnect / GPS older than 60 seconds;
- duplicate create request and duplicate invoice/ledger request;
- cancel after purchase;
- courier outside shift;
- advance at cap and above cap;
- two concurrent assignments to same courier; two workers racing same order;
- customer A cannot approve customer B's order;
- courier A cannot update courier B's order;
- merchant cannot access courier purchase workflow;
- anon cannot execute any protected RPC;
- invoice object cannot be read by another customer/courier;
- no duplicate ledger postings after retry.

## 9. Decisions required before implementation

1. If no courier meets dispatch rules at order creation, should the customer receive a clear retry/temporary unavailable response, or may the order wait in an explicit dispatch queue?
2. What is the exact meaning of outstanding advance for the 150 DH cap: gross unpaid advances or net after verified offsets/reimbursements? Proposed: net unreconciled principal.
3. What evidence is required to mark delivered (customer OTP, photo, or customer confirmation)? No new personal data should be collected without need.
4. Should a customer rejection after a purchase has already been made always go to manager resolution? Proposed: yes; no automatic refund or courier liability is inferred.
5. Confirm that the brand-level default is courier_purchase and branch override can select merchant_accept. This is the stated design default but must be explicitly approved before activation.

## 10. Implementation gate

No M2 SQL migration will be written until the owner reviews this design. Implementation then starts on a new child branch, with a schema-only migration proposal, RLS/RPC tests, and rollback notes; no Production apply or release merge is implied.


## 11. Pricing and settlement defaults from the owner brief

- Customer delivery fee bands remain **12 / 22 / 30 / 50 DH**; courier pay bands remain **10 / 20 / 25 / 25 DH**. M2 must read the active server-side tariff version; do not hard-code these values in a new client or migration.
- `purchase_settlement_mode` test default is `offset_against_cod`; the alternative is `separate_reimbursement`. Both modes must be testable, and neither is activated in Production by this design.
- `max_price_difference_pct` test default is 10%; `max_purchase_advance_mad` test default is 150 DH. Both are dated, versioned policy values with audit history, never source-code constants.
- `markup_dh` default is 0 and disabled. Precedence is product > brand_product > brand; values are selected, never added together.
- No merchant commission, merchant settlement, merchant payable, or merchant-facing financial settlement feature is to be created or displayed.
- The existing customer/courier tariff values above do not determine the purchase cost or the courier advance; those remain separately snapshotted amounts.
