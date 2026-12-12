# JIB M2 design — courier_purchase v1
**Status:** design for owner review only. No migration, RPC or Production change in this document.  
**Design basis:** M2 precedes M3. Use the current `stores` record as the brand-level default until M3 normalizes a `brands` table; `store_branches.fulfillment_mode` is the optional branch override. M3 then moves the inherited setting to `brands` without changing effective behavior.

## 1. Effective fulfillment mode
Resolution order:
1. `store_branches.fulfillment_mode` when not null;
2. `stores.fulfillment_mode` (brand/store default);
3. literal default `courier_purchase`.

Allowed values only:
- `courier_purchase` — JIB courier goes to store, buys the approved customer list and delivers. This is the default.
- `merchant_accept` — existing merchant acceptance flow remains intact and is only available where explicitly selected by brand/store or branch.

The effective mode is snapshotted into the order at creation. Later configuration edits do not change an existing order. Do not display a merchant accept action on a courier_purchase order. No merchant commission, merchant payable, merchant wallet, merchant settlement, or merchant payout UI/table/RPC is part of the current scope.

## 2. Server-only state machine
```text
placed -> assigned -> heading_to_store -> purchasing
                                      |          |
                                      |          +-> awaiting_customer_approval
                                      |                 |
                                      |                 +-> purchasing (approved)
                                      |                 +-> cancelled (customer/admin)
                                      |
                                      +-> purchased -> on_the_way -> delivered -> cash_reconciled

Any permitted pre-purchase state -> cancelled
Operational failure -> failed (reason + actor + timestamp)
After purchased: cancellation requires manager review and physical goods disposition;
no automatic courier compensation is created.
```

| Current | Next allowed | Actor | Server guard |
|---|---|---|---|
| placed | assigned | server dispatcher only | idempotency key; eligible courier lock; branch open; customer product subtotal ≥69 MAD (delivery fee excluded); no courier advance ceiling |
| assigned | heading_to_store | assigned courier | `auth.uid()` matches assigned courier; approved; online shift; state locked |
| heading_to_store | purchasing | assigned courier | shift still active; heartbeat ≤60s; branch open/confirmed availability |
| purchasing | purchased | assigned courier | each item disposition recorded; receipt uploaded; totals validated; no unresolved approval |
| purchasing | awaiting_customer_approval | server on price variance/substitution | snapshot item and old/new values; customer notification channel later; state blocks further purchasing |
| awaiting_customer_approval | purchasing | customer approval RPC or manager override | authenticated customer owns order OR manager; approval recorded; values immutable in audit |
| purchasing | cancelled | customer before purchase or manager | refund/reversal policy recorded; inventory state not fabricated |
| assigned/heading_to_store | cancelled | customer before purchase or manager | release reservation and courier assignment atomically |
| purchased | cancelled | manager only | require goods-disposition decision and accounting reversal; no auto compensation |
| purchased | on_the_way | assigned courier | receipt and purchase summary complete |
| on_the_way | delivered | assigned courier | delivery proof policy and customer/order checks pass |
| delivered | cash_reconciled | manager reconciliation RPC | COD and wage/advance ledgers balance; idempotent close |
| any nonterminal | failed | server/manager with reason | record failure code and event; active exposure remains visible until reconciled |

There is no courier accept/reject RPC and no direct client UPDATE of `orders.status`.

## 3. Proposed relational schema (logical; not SQL yet)
| Table | Important columns / rules |
|---|---|
| `purchase_orders` | `order_id PK/FK`, effective mode, state, branch/store/courier, city, currency MAD, `terms_version`, created/updated timestamps, failure code, idempotency key. |
| `purchase_order_items` | order, source product, customer snapshot name/quantity/expected unit price, status `requested/available/missing/substitute`, actual quantity/price, substitute reference and reason. Immutable customer snapshot. |
| `purchase_invoices` | order, private Storage path, invoice total, currency, uploaded_by, uploaded_at, checksum, review status. No public URLs. |
| `purchase_approvals` | order/item, type `price_variance/substitution/quantity_change/cancellation_after_purchase/admin_override`, requester, approver, previous/new JSON values, decision, timestamps, terms/version snapshot. |
| `purchase_settings_versions` | `price_variance_limit_pct=10`, effective_from/to, created_by, created_at, audit event. Settings are versioned; no courier advance cap setting exists. |
| `purchase_settlement_settings` | effective-dated `purchase_settlement_mode`: `offset_against_cod` or `separate_reimbursement`; test default `offset_against_cod`; every change manager-only and audited. |
| `purchase_advance_reservations` | courier, order, reserved maximum budget, reserve/release timestamps; audit and idempotency record for the order's purchase funding only. Reservations do not impose or calculate a courier-wide balance ceiling. |
| `purchase_ledger_entries` | append-only journal: account, direction, amount MAD, order/courier, event type, idempotency key, source event, created_at; no UPDATE/DELETE for application roles. |
| `purchase_terms_acceptances` | order, customer_id, terms_version, accepted_at, price summary JSON snapshot, terms checksum, later approval ids. One immutable initial acceptance; append a separate acceptance/approval event for later changed totals. |

### Accounting dimensions kept separate
Do not net different concepts into one “wallet balance”. For every order, record separate signed entries and independently reconcilable totals for:
- merchandise/invoice value;
- customer delivery fee;
- courier delivery wage;
- advance reservation and actual cash advance disbursement/clearance;
- COD collected from customer;
- COD deposited to JIB;
- reimbursement due to courier for verified out-of-pocket spend;
- offset/reimbursement settlement.

Suggested control accounts:
`goods_expense_clearing`, `customer_delivery_fee_receivable`, `courier_wage_payable`, `purchase_advance_reserved`, `purchase_advance_outstanding`, `courier_reimbursement_payable`, `cod_courier_custody`, `cod_jib_deposit`.
These are internal control labels, not merchant payable accounts.

### Settlement modes
- `offset_against_cod`: after invoice and COD reconciliation, the courier may retain only the approved, documented reimbursement due from COD before depositing the net COD amount. Record COD gross collected, reimbursement offset, net deposit, and the clearing entry separately. Never offset the courier wage silently.
- `separate_reimbursement`: courier deposits gross COD; the verified reimbursement remains a separate payable until manager marks actual reimbursement paid.
- Any advance already disbursed reduces remaining reimbursement due; it must not be reimbursed twice.
- Test default is offset mode, effective-dated. Manager changes apply only to orders created after the new effective time, not existing orders.

## 4. Server RPC proposal (names/signatures for review; do not create until approved)
| RPC | Caller | Function |
|---|---|---|
| `create_purchase_order(p_branch_id, p_items, p_delivery_location, p_terms_version, p_idempotency_key)` | customer | validate approved branch/open status, active product/price, one store/branch cart, terms, derive effective fulfillment, snapshot prices/fees, enforce product subtotal ≥69 MAD excluding delivery fees, insert once, record the order's funding reservation and auto-assign in the same transaction for courier_purchase; route merchant_accept orders to existing flow only. |
| `courier_purchase_start_trip(p_order_id)` | assigned courier | assigned-user + approved + online shift + status placed/assigned + fresh heartbeat; transition to heading_to_store. |
| `courier_purchase_start(p_order_id)` | assigned courier | state heading_to_store, fresh GPS and branch availability; transition to purchasing. |
| `courier_purchase_record_item(p_order_id,p_item_id,p_disposition,p_actual_qty,p_actual_price,p_substitute_id,p_reason)` | assigned courier | verify ownership/state/price bounds; append item event; never overwrite customer snapshot. |
| `courier_purchase_upload_invoice(p_order_id,p_storage_path,p_total,p_checksum)` | assigned courier | private bucket, path tied to order/courier, validate MIME/size/checksum, append invoice metadata. |
| `customer_respond_purchase_approval(p_order_id,p_approval_id,p_decision,p_accepted_summary_hash)` | order customer | explicit approve/reject, ownership, single-use decision, audit. |
| `admin_resolve_purchase_approval(p_order_id,p_approval_id,p_decision,p_reason)` | manager | explicit exception decision, reason required, audit. |
| `courier_purchase_mark_purchased(p_order_id)` | assigned courier | all requested items resolved, receipt present, totals agree, no pending approval; transition purchased. |
| `courier_purchase_start_delivery(p_order_id)` | assigned courier | purchased, invoice closed, advance snapshot reconciled; transition on_the_way. |
| `courier_purchase_mark_delivered(p_order_id,p_proof)` | assigned courier | assignment ownership, state on_the_way, delivery completion requirements. |
| `admin_reconcile_purchase_cash(p_order_id,p_cod_collected,p_cod_deposited,p_reimbursement,p_idempotency_key)` | manager | reconcile actual cash and journal; close only when ledger equation balances; transition cash_reconciled. |
| `admin_list_purchase_operations(p_filters)` | manager | scoped operational queue; never returns raw KYC or unrestricted GPS history. |
| `admin_set_purchase_settings(p_effective_from,p_limit_pct,p_settlement_mode)` | manager | validate settings, append effective-dated version, audit. |

All public RPCs must explicitly revoke PUBLIC/anon as appropriate and grant authenticated only where needed. Each RPC sets a pinned/empty search_path, calls `auth.uid()`, checks role and row ownership, locks the order row with `FOR UPDATE`, verifies allowed state, and writes an audit/ledger event. Admin RPCs check `private.is_admin()`. No client can create ledger rows directly.

## 5. Auto-assignment atomicity
At create time:
1. Validate branch is actually approved, open now, serviceable, and has a non-empty orderable list with meaningful prices.
2. Lock the idempotency key; duplicate submissions return the original order.
3. Select a courier in the same city who is approved, online, on an active shift, has last GPS heartbeat within 60 seconds, fewer than 3 active jobs, and without any courier-wide outstanding/reserved advance threshold; unsettled advances remain visible in the ledger but do not disqualify an otherwise eligible courier.
4. Use `FOR UPDATE SKIP LOCKED` (or an equivalent single transaction lock protocol) on the courier row and a unique active-assignment constraint to prevent concurrent double assignment.
5. Insert order, assignment, purchase advance reservation, pricing/terms snapshots, and audit event in one transaction. If no eligible courier exists, return a clear no-courier response without fabricating assignment.
6. GPS must never be considered current after 60 seconds. On reconnect, only server-validated heartbeat refreshes eligibility.

## 6. Price variance, missing items and substitutions
- Compare the current expected total to the proposed actual total on a like-for-like line basis, excluding delivery fee/wage. `variance_pct = abs(actual_goods_total - expected_goods_total) / expected_goods_total * 100`.
- If variance exceeds the effective 10% limit, any substitution changes identity, quantity or materially changes the customer-visible item, or store stock-out forces a replacement, hold in `awaiting_customer_approval`.
- Before approval, no next purchase completion, no `purchased`, no `on_the_way`. Customer sees old/new summary and reason. Manager override requires reason, actor and timestamp.
- A missing item is recorded as missing with quantity zero fulfilled; don't change it to another product without approval.
- Closed store and unavailable store stop before purchase; release assignment/reservation safely or send to manager resolution. Never invent a branch opening time.
- If customer is offline, preserve the pending state and do not silently substitute; escalation/timeout policy is owner decision, so no automatic cancellation window is assumed.
- Invoice total must equal actual item rows plus any explicitly documented charges; server verifies and snapshots the immutable invoice.

## 7. Required acceptance suite
1. Price variance above 10% → approval hold, no delivery progression.
2. Missing item → missing status and corrected total only after customer accepts the reduced list/summary.
3. Substitute → approval hold and explicit customer response.
4. Product stock-out after checkout → blocked item and safe recovery.
5. Store closed after assignment → fail/manager queue; no fake purchase.
6. Network interruption during item entry/upload → retry with same idempotency key and no duplicate entries.
7. Duplicate order submission → one order and one assignment.
8. Cancellation after purchase → manager-only goods-disposition + balanced reversal.
9. Courier off shift or GPS >60s → transition RPC rejected.
10. A courier with any outstanding advance balance remains eligible when all operational assignment conditions pass; no balance threshold blocks assignment.
11. Two concurrent assignments to one courier → assignment locks and idempotency prevent duplicate order assignment; funding reservations remain order-scoped and auditable.
12. Customer/other courier/merchant/anon negative permission tests for every protected RPC.
13. Invoice total mismatch, wrong Storage path, wrong file type/size → rejected.
14. Ledger cannot be edited/deleted by any client role; duplicate idempotency event rejected.
15. COD, wage, goods, advance and reimbursement reconciliation equation balances for both settlement modes.

## 8. Decisions still needing owner review
- **No courier advance ceiling:** do not add a 150 DH cap, a replacement numeric cap, or dispatch rejection based on unsettled advance balances. Keep order-level reservations and append-only ledgers solely for accounting, audit and duplicate-prevention.
- Customer purchase minimum is 69.00 MAD on the product subtotal, excluding delivery fees; exactly 69.00 MAD is accepted and 68.99 MAD is rejected. No maximum basket amount is imposed.
- **No choice required for test default:** `offset_against_cod`, 10%, default courier_purchase, exact fee/wage bands below.
- Confirm whether customer approval can be answered through an in-app order screen in v1 (recommended) or whether another channel is required. No Push/SMS/WhatsApp is assumed.
- Confirm policy when customer does not respond during `awaiting_customer_approval`; this design deliberately does not invent a timeout.
- Confirm post-purchase cancellation and physical goods disposition workflow. No waiting/cancellation compensation is introduced.

## 9. Pricing snapshot
Customer fee bands: ≤5km 12 DH; >5–13km 22 DH; >13–20km 30 DH; >20km 50 DH. Courier wage bands: ≤5km 10 DH; >5–13km 20 DH; >13–20km 25 DH; >20km 25 DH. Current distance is Haversine straight-line, not road routing. Version each table and snapshot on order.
`markup_dh`: product > brand_product > brand precedence; never sum tiers; disabled and zero by default.
