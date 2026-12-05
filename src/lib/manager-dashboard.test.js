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
