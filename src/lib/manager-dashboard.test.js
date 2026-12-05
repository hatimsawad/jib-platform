import test from "node:test";
import assert from "node:assert/strict";
import { getManagerAttentionOrders, getManagerDashboardMetrics } from "./manager-dashboard.js";

const NOW = Date.parse("2026-12-05T12:00:00.000Z");

test("dashboard counts only active delivery states", () => {
  const metrics = getManagerDashboardMetrics({
    now: NOW,
    orders: [
      { status: "placed" },
      { status: "accepted" },
      { status: "assigned" },
      { status: "picked_up" },
      { status: "delivered" },
      { status: "cancelled" }
    ]
  });
  assert.equal(metrics.ordersLoaded, 6);
  assert.equal(metrics.activeOrders, 4);
  assert.equal(metrics.waitingMerchant, 1);
  assert.equal(metrics.waitingCourier, 1);
  assert.equal(metrics.inDelivery, 2);
  assert.equal(metrics.deliveredOrders, 1);
  assert.equal(metrics.cancelledOrders, 1);
});

test("dashboard counts only approved, enabled and fresh operational resources", () => {
  const metrics = getManagerDashboardMetrics({
    now: NOW,
    stores: [{ status: "approved" }, { status: "pending" }],
    branches: [
      { status: "approved", is_open: true },
      { status: "approved", is_open: false },
      { status: "pending", is_open: true }
    ],
    products: [
      { status: "approved", is_available: true },
      { status: "approved", is_available: false },
      { status: "pending", is_available: true }
    ],
    couriers: [
      { is_approved: true, is_online: true, last_seen_at: new Date(NOW - 20_000).toISOString() },
      { is_approved: true, is_online: true, last_seen_at: new Date(NOW - 90_000).toISOString() },
      { is_approved: false, is_online: true, last_seen_at: new Date(NOW).toISOString() }
    ]
  });
  assert.equal(metrics.approvedStores, 1);
  assert.equal(metrics.enabledApprovedBranches, 1);
  assert.equal(metrics.availableApprovedProducts, 1);
  assert.equal(metrics.approvedCouriers, 2);
  assert.equal(metrics.onlineCouriers, 1);
});

test("dashboard counts pending approvals and COD separately", () => {
  const metrics = getManagerDashboardMetrics({
    now: NOW,
    stores: [{ status: "pending" }],
    branches: [{ status: "pending" }],
    products: [{ status: "pending" }],
    couriers: [
      { is_approved: false, kyc_status: "pending" },
      { is_approved: false, kyc_status: "rejected" }
    ],
    orders: [
      { status: "delivered", payment_status: "collected", total_mad: 42.5 },
      { status: "delivered", payment_status: "reconciled", total_mad: 30 },
      { status: "placed", payment_status: "pending", total_mad: 15 }
    ]
  });
  assert.equal(metrics.pendingReviews, 4);
  assert.equal(metrics.codAwaitingRemittance, 42.5);
});

test("manager attention flags placed orders after two minutes", () => {
  const alerts = getManagerAttentionOrders([
    { id: "fresh", status: "placed", created_at: new Date(NOW - 90_000).toISOString() },
    { id: "late", status: "placed", created_at: new Date(NOW - 180_000).toISOString() }
  ], { now: NOW });
  assert.deepEqual(alerts.map((order) => order.id), ["late"]);
  assert.equal(alerts[0].attentionCode, "merchant_response_overdue");
});

test("manager attention uses merchant acceptance time for courier assignment", () => {
  const alerts = getManagerAttentionOrders([
    {
      id: "recently-accepted",
      status: "accepted",
      created_at: new Date(NOW - 10 * 60_000).toISOString(),
      merchant_accepted_at: new Date(NOW - 20_000).toISOString()
    },
    {
      id: "waiting-courier",
      status: "accepted",
      created_at: new Date(NOW - 10 * 60_000).toISOString(),
      merchant_accepted_at: new Date(NOW - 90_000).toISOString()
    },
    {
      id: "already-assigned",
      status: "accepted",
      courier_id: "courier-1",
      created_at: new Date(NOW - 10 * 60_000).toISOString(),
      merchant_accepted_at: new Date(NOW - 3 * 60_000).toISOString()
    }
  ], { now: NOW });
  assert.deepEqual(alerts.map((order) => order.id), ["waiting-courier"]);
  assert.equal(alerts[0].attentionCode, "courier_assignment_overdue");
});

test("manager attention ignores invalid timestamps and does not flag completed orders", () => {
  const alerts = getManagerAttentionOrders([
    { id: "invalid", status: "placed", created_at: "not-a-date" },
    { id: "done", status: "delivered", created_at: new Date(NOW - 60 * 60_000).toISOString() }
  ], { now: NOW });
  assert.deepEqual(alerts, []);
});


test("3000 deterministic operational scenarios preserve dashboard and alert invariants", () => {
  const statuses = ["placed", "accepted", "assigned", "picked_up", "delivered", "cancelled"];
  for (let scenario = 0; scenario < 3000; scenario += 1) {
    const orders = Array.from({ length: 1 + (scenario % 9) }, (_, index) => {
      const status = statuses[(scenario + index * 3) % statuses.length];
      const createdAtMs = NOW - ((scenario * 37 + index * 19) % 500_000);
      const acceptedAtMs = createdAtMs + ((scenario + index) % 90_000);
      return {
        id: `scenario-${scenario}-order-${index}`,
        status,
        courier_id: (scenario + index) % 4 === 0 ? "courier-1" : null,
        payment_status: (scenario + index) % 3 === 0 ? "collected" : "pending",
        total_mad: 10 + ((scenario * 7 + index * 11) % 500),
        created_at: new Date(createdAtMs).toISOString(),
        merchant_accepted_at: new Date(acceptedAtMs).toISOString()
      };
    });
    const couriers = Array.from({ length: scenario % 5 }, (_, index) => ({
      is_approved: (scenario + index) % 3 !== 0,
      is_online: (scenario + index) % 2 === 0,
      last_seen_at: new Date(NOW - ((scenario * 13 + index * 17) % 120_000)).toISOString()
    }));

    const metrics = getManagerDashboardMetrics({ orders, couriers, now: NOW });
    const expectedActive = orders.filter((order) =>
      ["placed", "accepted", "assigned", "picked_up"].includes(order.status)
    ).length;
    const expectedWaitingCourier = orders.filter((order) =>
      order.status === "accepted" && !order.courier_id
    ).length;
    const expectedCod = orders
      .filter((order) => order.payment_status === "collected")
      .reduce((sum, order) => sum + order.total_mad, 0);
    const expectedFreshCouriers = couriers.filter((courier) =>
      courier.is_approved && courier.is_online &&
      NOW - Date.parse(courier.last_seen_at) < 60_000
    ).length;

    assert.equal(metrics.activeOrders, expectedActive, `active order count, scenario ${scenario}`);
    assert.equal(metrics.waitingCourier, expectedWaitingCourier, `waiting courier count, scenario ${scenario}`);
    assert.equal(metrics.codAwaitingRemittance, Number(expectedCod.toFixed(2)), `COD sum, scenario ${scenario}`);
    assert.equal(metrics.onlineCouriers, expectedFreshCouriers, `fresh courier count, scenario ${scenario}`);

    const alerts = getManagerAttentionOrders(orders, { now: NOW });
    const expectedAlertIds = orders.filter((order) => {
      const ageFromCreated = NOW - Date.parse(order.created_at);
      if (order.status === "placed") return ageFromCreated >= 120_000;
      if (order.status === "accepted" && !order.courier_id) {
        return NOW - Date.parse(order.merchant_accepted_at) >= 60_000;
      }
      return false;
    }).map((order) => order.id).sort();
    assert.deepEqual(alerts.map((order) => order.id).sort(), expectedAlertIds,
      `alert set, scenario ${scenario}`);
  }
});

test("manager alerts when an assigned courier is stale, offline or missing", () => {
  const couriers = [
    { user_id: "fresh", is_approved: true, is_online: true, last_seen_at: new Date(NOW - 59_000).toISOString() },
    { user_id: "stale", is_approved: true, is_online: true, last_seen_at: new Date(NOW - 61_000).toISOString() },
    { user_id: "offline", is_approved: true, is_online: false, last_seen_at: null }
  ];
  const orders = [
    { id: "fresh", status: "assigned", courier_id: "fresh", created_at: new Date(NOW - 120_000).toISOString() },
    { id: "stale", status: "picked_up", courier_id: "stale", created_at: new Date(NOW - 120_000).toISOString() },
    { id: "offline", status: "assigned", courier_id: "offline", created_at: new Date(NOW - 120_000).toISOString() },
    { id: "missing", status: "assigned", courier_id: "missing", created_at: new Date(NOW - 120_000).toISOString() }
  ];
  const alerts = getManagerAttentionOrders(orders, { now: NOW, couriers });
  assert.deepEqual(alerts.map((order) => order.id).sort(), ["missing", "offline", "stale"]);
  assert.ok(alerts.every((order) => order.attentionCode === "courier_disconnected"));
});

test("3000 deterministic courier heartbeat scenarios trigger only for stale or offline assigned couriers", () => {
  for (let scenario = 0; scenario < 3000; scenario += 1) {
    const ageMs = (scenario * 37) % 120_001;
    const courier = {
      user_id: "courier",
      is_approved: scenario % 5 !== 0,
      is_online: scenario % 3 !== 0,
      last_seen_at: new Date(NOW - ageMs).toISOString()
    };
    const order = {
      id: `courier-scenario-${scenario}`,
      status: scenario % 2 === 0 ? "assigned" : "picked_up",
      courier_id: "courier",
      created_at: new Date(NOW - 180_000).toISOString()
    };
    const shouldAlert = !(courier.is_approved && courier.is_online && ageMs < 60_000);
    const alerts = getManagerAttentionOrders([order], { now: NOW, couriers: [courier] });
    assert.equal(alerts.length, shouldAlert ? 1 : 0, `courier heartbeat scenario ${scenario}`);
  }
});
