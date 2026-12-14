import { createClient } from '@supabase/supabase-js';
import { randomBytes, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const url = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
const databaseUrl = process.env.SUPABASE_DB_URL;

for (const [name, value] of Object.entries({ url, publishableKey, databaseUrl })) {
  if (!value) throw new Error(`Missing required local-only environment value: ${name}`);
}

const roles = ['admin', 'customer', 'merchant', 'courier'];
const users = {};
const passwords = {};

for (const role of roles) {
  const email = `jib-e2e-${role}-${randomUUID().slice(0, 8)}@example.test`;
  const password = `JIB-Local-${randomBytes(24).toString('base64url')}aA1!`;
  users[role] = { id: randomUUID(), email };
  passwords[role] = password;
}

const ids = {
  admin_id: users.admin.id,
  customer_id: users.customer.id,
  merchant_id: users.merchant.id,
  courier_id: users.courier.id,
  customer_phone: '+212600000001',
  brand_id: randomUUID(),
  store_id: randomUUID(),
  branch_id: randomUUID(),
  branch_2_id: randomUUID(),
  brand_product_1: randomUUID(),
  brand_product_2: randomUUID(),
  brand_product_3: randomUUID(),
  brand_product_4: randomUUID(),
  brand_product_5: randomUUID(),
  product_1: randomUUID(),
  product_2: randomUUID(),
  product_3: randomUUID(),
  product_4: randomUUID(),
  product_5: randomUUID(),
  product_option_group_id: randomUUID(),
  product_option_id: randomUUID(),
};

const psqlValues = {
  ...ids,
  admin_email: users.admin.email,
  customer_email: users.customer.email,
  merchant_email: users.merchant.email,
  courier_email: users.courier.email,
  admin_password: passwords.admin,
  customer_password: passwords.customer,
  merchant_password: passwords.merchant,
  courier_password: passwords.courier,
};
const psqlArgs = [
  databaseUrl, '-X', '-v', 'ON_ERROR_STOP=1',
  ...Object.entries(psqlValues).flatMap(([key, value]) => ['-v', `${key}=${value}`]),
  '-f', 'supabase/seed-test-data.sql',
];
execFileSync('psql', psqlArgs, { stdio: 'inherit' });
console.log('PASS: isolated TEST ONLY brand, branch, five products, roles and confirmed offers seeded.');

const catalogBelowMinimumSql = `INSERT INTO public.catalog_orders
  (customer_id, customer_phone, delivery_address, delivery_city, subtotal_mad)
VALUES
  ('${users.customer.id}', '+212600000001', 'JIB E2E TEST ONLY, Rabat Centre, Rabat, Morocco', 'Rabat', 68.99);`;
let catalogBelowMinimumRejected = false;
try {
  execFileSync('psql', [databaseUrl, '-X', '-v', 'ON_ERROR_STOP=1', '-c', catalogBelowMinimumSql], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
} catch (error) {
  const output = String(error.stderr || error.stdout || error.message || '');
  if (!output.includes('MINIMUM_ORDER_AMOUNT_NOT_MET')) throw error;
  catalogBelowMinimumRejected = true;
}
if (!catalogBelowMinimumRejected) {
  throw new Error('Catalog order trigger accepted a 68.99 MAD product subtotal.');
}
console.log('PASS: catalog_orders database trigger rejected 68.99 MAD.');

const catalogExactMinimumSql = `INSERT INTO public.catalog_orders
  (customer_id, customer_phone, delivery_address, delivery_city, subtotal_mad)
VALUES
  ('${users.customer.id}', '+212600000001', 'JIB E2E TEST ONLY, Rabat Centre, Rabat, Morocco', 'Rabat', 69.00);`;
execFileSync('psql', [databaseUrl, '-X', '-v', 'ON_ERROR_STOP=1', '-c', catalogExactMinimumSql], {
  stdio: 'inherit',
});
console.log('PASS: catalog_orders database trigger accepted exactly 69.00 MAD.');

async function signIn(role) {
  const client = createClient(url, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email: users[role].email,
    password: passwords[role],
  });
  if (error) throw new Error(`Sign-in failed for ${role}: ${error.message}`);
  if (!data.session?.access_token) throw new Error(`No access token returned for ${role}`);
  return client;
}

const [adminClient, customer, merchant, courier] = await Promise.all([
  signIn('admin'), signIn('customer'), signIn('merchant'), signIn('courier'),
]);
console.log('PASS: admin, customer, merchant and courier authenticated with local Auth.');

const { data: visibleBranch, error: branchError } = await customer
  .from('customer_store_branches')
  .select('id')
  .eq('id', ids.branch_id)
  .maybeSingle();
if (branchError) throw new Error(`Customer branch discovery failed: ${branchError.message}`);
if (!visibleBranch) throw new Error('Approved TEST ONLY branch is not visible to customer.');

const { data: visibleBranches, error: branchesError } = await customer
  .from('customer_store_branches')
  .select('id')
  .eq('store_id', ids.store_id);
if (branchesError) throw new Error(`Customer branch list failed: ${branchesError.message}`);
if (visibleBranches.length !== 2) {
  throw new Error(`Expected two approved TEST ONLY Rabat branches, received ${visibleBranches.length}`);
}
console.log('PASS: customer discovered both approved TEST ONLY Rabat branches.');

const requestId = randomUUID();
const customerLatitude = 34.0200;
const customerLongitude = -6.8400;
const orderArgs = {
  p_request_id: requestId,
  p_branch_id: ids.branch_id,
  p_delivery_address: 'JIB E2E TEST ONLY, Rabat Centre, Rabat, Morocco',
  p_customer_latitude: customerLatitude,
  p_customer_longitude: customerLongitude,
  p_expected_delivery_fee: 12,
  p_items: [
    { product_id: ids.product_1, quantity: 1, expected_price_mad: 27, option_ids: [] },
    { product_id: ids.product_2, quantity: 1, expected_price_mad: 39, option_ids: [ids.product_option_id] },
  ],
};

const belowMinimumAttempt = await customer.rpc('create_order_idempotent', {
  ...orderArgs,
  p_request_id: randomUUID(),
  p_items: [
    { product_id: ids.product_1, quantity: 1, expected_price_mad: 27, option_ids: [] },
  ],
});
if (
  !belowMinimumAttempt.error ||
  !String(belowMinimumAttempt.error.message || '').includes('MINIMUM_ORDER_AMOUNT_NOT_MET')
) {
  throw new Error(
    `Below-minimum order was not rejected by the database: ${JSON.stringify(belowMinimumAttempt)}`,
  );
}
console.log('PASS: database rejected a 27.00 MAD product subtotal before creating an order.');

const missingRequiredModifier = await customer.rpc('create_order_idempotent', {
  ...orderArgs,
  p_request_id: randomUUID(),
  p_items: [
    { product_id: ids.product_1, quantity: 1, expected_price_mad: 27, option_ids: [] },
    { product_id: ids.product_2, quantity: 1, expected_price_mad: 39, option_ids: [] },
  ],
});
if (!missingRequiredModifier.error ||
    !String(missingRequiredModifier.error.message || '').includes('PRODUCT_OPTION_SELECTION_INVALID')) {
  throw new Error(`Database did not reject a missing required product option: ${JSON.stringify(missingRequiredModifier)}`);
}
console.log('PASS: database rejected an order that omitted a required product customization.');

const wrongProductOption = await customer.rpc('create_order_idempotent', {
  ...orderArgs,
  p_request_id: randomUUID(),
  p_items: [
    { product_id: ids.product_1, quantity: 1, expected_price_mad: 27, option_ids: [ids.product_option_id] },
  ],
});
if (!wrongProductOption.error ||
    !String(wrongProductOption.error.message || '').includes('INVALID_PRODUCT_OPTIONS')) {
  throw new Error(`Database accepted an option belonging to another product: ${JSON.stringify(wrongProductOption)}`);
}
console.log('PASS: database rejected a customization belonging to another product.');

const [firstCreate, concurrentCreate] = await Promise.all([
  customer.rpc('create_order_idempotent', orderArgs),
  customer.rpc('create_order_idempotent', orderArgs),
]);
if (firstCreate.error) throw new Error(`First idempotent create failed: ${firstCreate.error.message}`);
if (concurrentCreate.error) throw new Error(`Concurrent idempotent create failed: ${concurrentCreate.error.message}`);
const orderId = firstCreate.data;
if (!orderId || concurrentCreate.data !== orderId) {
  throw new Error(`Idempotency failed: returned IDs differ (${orderId} vs ${concurrentCreate.data})`);
}

const { data: placedOrder, error: placedError } = await customer
  .from('orders')
  .select('id,status,payment_method,payment_status,subtotal_mad,delivery_fee_mad,total_mad,courier_fee_mad,brand_id,pricing_version_id,distance_method,markup_total_mad')
  .eq('id', orderId)
  .single();
if (placedError) throw new Error(`Customer cannot read own placed order: ${placedError.message}`);
if (placedOrder.status !== 'placed' || placedOrder.payment_method !== 'cash_on_delivery') {
  throw new Error(`Unexpected initial order state: ${JSON.stringify(placedOrder)}`);
}
if (Number(placedOrder.subtotal_mad) !== 69) {
  throw new Error(`Exact 69.00 MAD minimum order was not accepted: ${JSON.stringify(placedOrder)}`);
}
console.log('PASS: database accepted an exact 69.00 MAD product subtotal.');
if (Number(placedOrder.delivery_fee_mad) !== 12 || Number(placedOrder.courier_fee_mad) !== 10) {
  throw new Error(`Unexpected distance tariff snapshot: ${JSON.stringify(placedOrder)}`);
}

const { data: revisedPricingVersion, error: pricingUpdateError } = await adminClient.rpc(
  'admin_publish_delivery_pricing_version',
  {
    p_version_name: 'TEST ONLY revised tariffs',
    p_effective_from: new Date(Date.now() - 5000).toISOString(),
    p_tiers: [
      { tier_code: 'D1', tier_name: 'TEST ONLY D1', min_distance_km: 0, max_distance_km: 5, min_exclusive: false, customer_fee_mad: 13, courier_fee_mad: 11 },
      { tier_code: 'D2', tier_name: 'TEST ONLY D2', min_distance_km: 5, max_distance_km: 13, min_exclusive: true, customer_fee_mad: 23, courier_fee_mad: 21 },
      { tier_code: 'D3', tier_name: 'TEST ONLY D3', min_distance_km: 13, max_distance_km: 20, min_exclusive: true, customer_fee_mad: 31, courier_fee_mad: 26 },
      { tier_code: 'D4', tier_name: 'TEST ONLY D4', min_distance_km: 20, max_distance_km: null, min_exclusive: true, customer_fee_mad: 51, courier_fee_mad: 26 },
    ],
  },
);
if (pricingUpdateError || !revisedPricingVersion) {
  throw new Error(`Admin tariff update failed: ${pricingUpdateError?.message || 'no version returned'}`);
}

const { data: liveQuoteRows, error: quoteError } = await customer.rpc('get_delivery_quote', {
  p_branch_id: ids.branch_id,
  p_customer_latitude: 34.017511,
  p_customer_longitude: -6.834716,
});
if (quoteError) throw new Error(`Server delivery quote failed: ${quoteError.message}`);
const liveQuote = Array.isArray(liveQuoteRows) ? liveQuoteRows[0] : liveQuoteRows;
if (
  Number(liveQuote?.customer_delivery_fee_mad) !== 13 ||
  Number(liveQuote?.courier_fee_mad) !== 11
) {
  throw new Error(`get_delivery_quote did not use the active server tariff version: ${JSON.stringify(liveQuote)}`);
}
console.log('PASS: get_delivery_quote returned the new customer and courier tariffs from the server.');

const { data: preservedOrder, error: snapshotError } = await adminClient
  .from('orders')
  .select('delivery_fee_mad,courier_fee_mad,pricing_version_id,total_mad')
  .eq('id', orderId)
  .single();
if (snapshotError) throw new Error(`Could not verify immutable order tariff snapshot: ${snapshotError.message}`);
if (
  Number(preservedOrder.delivery_fee_mad) !== Number(placedOrder.delivery_fee_mad) ||
  Number(preservedOrder.courier_fee_mad) !== Number(placedOrder.courier_fee_mad) ||
  preservedOrder.pricing_version_id !== placedOrder.pricing_version_id ||
  Number(preservedOrder.total_mad) !== Number(placedOrder.total_mad)
) {
  throw new Error(`Existing order changed after tariff update: ${JSON.stringify(preservedOrder)}`);
}
console.log('PASS: publishing a new tariff version did not change the existing order snapshot.');
console.log(`PASS: concurrent idempotent requests produced one placed COD order ${orderId}.`);

const { data: merchantOrder, error: merchantReadError } = await merchant
  .from('orders')
  .select('id,status')
  .eq('id', orderId)
  .single();
if (merchantReadError) throw new Error(`Merchant cannot see own store order: ${merchantReadError.message}`);
if (merchantOrder.status !== 'placed') throw new Error('Merchant did not see order in placed state.');
console.log('PASS: merchant can read the order belonging to its store.');

const { error: onlineError } = await courier.rpc('courier_set_online', {
  p_online: true,
  p_latitude: customerLatitude,
  p_longitude: customerLongitude,
});
if (onlineError) throw new Error(`Courier online transition failed: ${onlineError.message}`);

const { data: acceptedStatus, error: acceptError } = await merchant.rpc('merchant_accept_order', {
  p_order_id: orderId,
});
if (acceptError) throw new Error(`Merchant acceptance failed: ${acceptError.message}`);
if (!['accepted', 'assigned'].includes(acceptedStatus)) throw new Error(`Unexpected merchant status: ${acceptedStatus}`);

let assignedOrder;
for (let i = 0; i < 10; i++) {
  const { data, error } = await adminClient.from('orders')
    .select('id,status,courier_id,courier_assigned_at')
    .eq('id', orderId)
    .single();
  if (error) throw new Error(`Admin order read failed: ${error.message}`);
  assignedOrder = data;
  if (data.status === 'assigned' && data.courier_id === users.courier.id) break;
  await new Promise(resolve => setTimeout(resolve, 250));
}
if (assignedOrder?.status !== 'assigned' || assignedOrder?.courier_id !== users.courier.id) {
  throw new Error(`AUTO ASSIGN failed: ${JSON.stringify(assignedOrder)}`);
}
console.log('PASS: merchant acceptance triggered AUTO ASSIGN to the only online eligible courier.');

const { data: courierOrder, error: courierReadError } = await courier
  .from('orders')
  .select('id,status,courier_id')
  .eq('id', orderId)
  .single();
if (courierReadError) throw new Error(`Assigned courier cannot see order: ${courierReadError.message}`);
if (courierOrder.courier_id !== users.courier.id) throw new Error('Courier sees an order assigned to another user.');

const { error: pickupError } = await courier.rpc('courier_update_order_status', {
  p_order_id: orderId,
  p_next_status: 'picked_up',
});
if (pickupError) throw new Error(`Courier pickup failed: ${pickupError.message}`);
const { error: deliveredError } = await courier.rpc('courier_update_order_status', {
  p_order_id: orderId,
  p_next_status: 'delivered',
});
if (deliveredError) throw new Error(`Courier delivery failed: ${deliveredError.message}`);
console.log('PASS: assigned courier completed picked_up → delivered.');

const { error: reconcileError } = await adminClient.rpc('admin_reconcile_cod', {
  p_order_id: orderId,
  p_note: 'JIB E2E TEST ONLY — COD handover verified',
});
if (reconcileError) throw new Error(`COD reconciliation failed: ${reconcileError.message}`);

const localDateParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Casablanca',
  year: 'numeric', month: '2-digit', day: '2-digit',
}).formatToParts(new Date());
const localDate = `${localDateParts.find(x => x.type === 'year').value}-${localDateParts.find(x => x.type === 'month').value}-${localDateParts.find(x => x.type === 'day').value}`;

const { data: settlementId, error: settlementError } = await adminClient.rpc('admin_create_courier_settlement', {
  p_courier_id: users.courier.id,
  p_period_start: localDate,
  p_period_end: localDate,
  p_note: 'JIB E2E TEST ONLY — daily settlement',
});
if (settlementError) throw new Error(`Courier settlement creation failed: ${settlementError.message}`);

const { error: paidError } = await adminClient.rpc('admin_mark_courier_settlement_paid', {
  p_settlement_id: settlementId,
  p_note: 'JIB E2E TEST ONLY — paid in isolated local test',
});
if (paidError) throw new Error(`Settlement payment failed: ${paidError.message}`);

const { data: finalOrder, error: finalError } = await adminClient
  .from('orders')
  .select('id,status,payment_status,payment_method,subtotal_mad,delivery_fee_mad,total_mad,courier_fee_mad,courier_id,pricing_version_id,distance_method,markup_total_mad')
  .eq('id', orderId)
  .single();
if (finalError) throw new Error(`Final order query failed: ${finalError.message}`);
if (finalOrder.status !== 'delivered' || finalOrder.payment_status !== 'reconciled') {
  throw new Error(`Final COD/order state mismatch: ${JSON.stringify(finalOrder)}`);
}
if (!finalOrder.pricing_version_id || finalOrder.distance_method !== 'haversine_straight_line') {
  throw new Error('Pricing version or Haversine distance method was not snapshotted.');
}

const { data: snapshots, error: snapshotsError } = await adminClient
  .from('order_items')
  .select('product_name_snapshot,unit_price_snapshot,options_snapshot,markup_applied_snapshot,price_source_snapshot,line_total_mad')
  .eq('order_id', orderId)
  .order('created_at');
if (snapshotsError) throw new Error(`Order item snapshot query failed: ${snapshotsError.message}`);
if (snapshots.length !== 2 || snapshots.some(x => x.price_source_snapshot?.source !== 'merchant_confirmed_branch_offer')) {
  throw new Error(`Unexpected immutable item snapshots: ${JSON.stringify(snapshots)}`);
}
const customizedItem = snapshots.find(item => item.product_name_snapshot === 'TEST ONLY Chicken Burger');
const selectedOption = customizedItem?.options_snapshot?.[0];
if (!customizedItem ||
    Number(customizedItem.unit_price_snapshot) !== 39 ||
    Number(customizedItem.line_total_mad) !== 42 ||
    !selectedOption ||
    selectedOption.option_name !== 'TEST ONLY Extra Cheese' ||
    Number(selectedOption.price_delta_mad) !== 3) {
  throw new Error(`Customization price or immutable order snapshot mismatch: ${JSON.stringify(customizedItem)}`);
}
console.log('PASS: required product customization added 3.00 MAD and was preserved in the immutable order snapshot.');

const { data: customerFinalOrder, error: customerFinalError } = await customer
  .from('orders')
  .select('id,status,payment_status')
  .eq('id', orderId)
  .single();
if (customerFinalError) throw new Error(`Customer final tracking read failed: ${customerFinalError.message}`);
if (customerFinalOrder.status !== 'delivered' || customerFinalOrder.payment_status !== 'reconciled') {
  throw new Error(`Customer tracking did not reach reconciled delivery: ${JSON.stringify(customerFinalOrder)}`);
}

const { count: customerOrderCount, error: orderCountError } = await adminClient
  .from('orders')
  .select('id', { count: 'exact', head: true })
  .eq('customer_id', users.customer.id)
  .eq('branch_id', ids.branch_id);
if (orderCountError) throw new Error(`Idempotency order-count query failed: ${orderCountError.message}`);
if (customerOrderCount !== 1) throw new Error(`Idempotency created ${customerOrderCount} orders; expected exactly one.`);

const { data: codEntries, error: codEntriesError } = await adminClient
  .from('courier_wallet_ledger')
  .select('entry_type,amount_mad')
  .eq('order_id', orderId);
if (codEntriesError) throw new Error(`COD ledger query failed: ${codEntriesError.message}`);
const ledgerTypes = codEntries.map(x => x.entry_type).sort();
if (ledgerTypes.join(',') !== 'cod_collected,cod_remitted,delivery_fee_earned') {
  throw new Error(`Unexpected COD ledger entries: ${JSON.stringify(codEntries)}`);
}

const { data: settlementRow, error: settlementReadError } = await adminClient
  .from('courier_settlements')
  .select('id,status,delivery_earnings_mad')
  .eq('id', settlementId)
  .single();
if (settlementReadError) throw new Error(`Admin settlement read failed: ${settlementReadError.message}`);
if (settlementRow.status !== 'paid') throw new Error(`Settlement did not reach paid state: ${JSON.stringify(settlementRow)}`);

const { data: wallet, error: walletError } = await courier.rpc('courier_wallet_summary');
if (walletError) throw new Error(`Courier wallet summary failed: ${walletError.message}`);
const walletRow = Array.isArray(wallet) ? wallet[0] : wallet;

const { error: offlineError } = await courier.rpc('courier_set_online', {
  p_online: false,
  p_latitude: null,
  p_longitude: null,
});
if (offlineError) throw new Error(`Courier logout failed: ${offlineError.message}`);

const result = {
  status: 'PASS',
  test_only: true,
  order_id: orderId,
  request_id: requestId,
  customer_id: users.customer.id,
  merchant_id: users.merchant.id,
  courier_id: users.courier.id,
  admin_id: users.admin.id,
  order: finalOrder,
  item_snapshots: snapshots,
  customer_final_tracking: customerFinalOrder,
  cod_ledger_entries: codEntries,
  settlement: settlementRow,
  idempotency_order_count: customerOrderCount,
  courier_wallet: walletRow,
  settlement_id: settlementId,
  local_date: localDate,
  steps: [
    'auth: admin/customer/merchant/courier sign-in',
    'customer: approved branch discovery',
    'customer: required product customization validation and immutable price snapshot',
    'customer: concurrent idempotent COD order creation',
    'pricing: server quote uses active tariff version; previous order snapshot remains immutable',
    'merchant: order visibility and acceptance',
    'dispatch: AUTO ASSIGN to eligible courier',
    'courier: picked_up then delivered',
    'admin: COD reconciled',
    'admin: courier settlement created and marked paid',
    'snapshot: order pricing version, fees, distance method, item price/options/markup/source verified',
  ],
};
mkdirSync('jib-local-evidence', { recursive: true });
writeFileSync('jib-local-evidence/e2e-result.json', JSON.stringify(result, null, 2));
writeFileSync('jib-local-evidence/e2e-final-order.txt', [
  'JIB LOCAL E2E — TEST ONLY',
  `order_id=${orderId}`,
  `status=${finalOrder.status}`,
  `payment_status=${finalOrder.payment_status}`,
  `subtotal_mad=${finalOrder.subtotal_mad}`,
  `delivery_fee_mad=${finalOrder.delivery_fee_mad}`,
  `courier_fee_mad=${finalOrder.courier_fee_mad}`,
  `total_mad=${finalOrder.total_mad}`,
  `courier_id=${finalOrder.courier_id}`,
  `pricing_version_id=${finalOrder.pricing_version_id}`,
  `distance_method=${finalOrder.distance_method}`,
  `settlement_id=${settlementId}`,
].join('\n') + '\n');

console.log('PASS: final order delivered + COD reconciled; courier settlement paid.');
console.log(JSON.stringify({
  order_id: orderId,
  status: finalOrder.status,
  payment_status: finalOrder.payment_status,
  total_mad: finalOrder.total_mad,
  courier_fee_mad: finalOrder.courier_fee_mad,
  settlement_id: settlementId,
}));
