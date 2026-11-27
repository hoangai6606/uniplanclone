import test from "node:test";
import assert from "node:assert/strict";
import { combinePlans, billingWorkspaceId, personalBillingId } from "../src/lib/plans.js";
import { decidePayment } from "../src/lib/payment.js";

const T = "2026-11-26";
const sub = (tier, until) => ({ tier, until });

test("Plus cá nhân dùng được ở nhóm Free", () => {
  const p = combinePlans(null, sub("plus", "2026-12-20"), T);
  assert.equal(p.tier, "plus"); assert.equal(p.personal, true);
});

test("Pro của nhóm thắng Plus cá nhân; hết hạn thì về Free", () => {
  assert.equal(combinePlans(sub("pro", "2026-12-01"), sub("plus", "2026-12-20"), T).tier, "pro");
  assert.equal(combinePlans(null, sub("plus", "2026-11-20"), T).tier, "free");
  assert.equal(combinePlans(sub("pro", "2026-11-20"), sub("plus", "2026-12-20"), T).tier, "plus");
});

test("Mã billing cá nhân", () => {
  assert.equal(billingWorkspaceId("user", "u1"), "user_u1");
  assert.equal(personalBillingId("u1"), "user_u1");
  assert.equal(billingWorkspaceId("project", "p1"), "project_p1");
  assert.equal(billingWorkspaceId("work", "w1"), "workspace_w1");
});

test("Thanh toán Plus cá nhân bật gói kind user; gói cá nhân không nhận Pro", () => {
  const tx = { id: 1, transferType: "in", code: "ONTAABCDEFGH", transferAmount: 29000 };
  const d = decidePayment({ tx, order: { id: "o1", kind: "user", targetId: "u1", tier: "plus", months: 1, amount: 29000, status: "pending" }, current: null });
  assert.equal(d.action, "activate"); assert.equal(d.billing.kind, "user"); assert.equal(d.billing.targetId, "u1");
  const bad = decidePayment({ tx: { ...tx, transferAmount: 79000 }, order: { id: "o2", kind: "user", targetId: "u1", tier: "pro", months: 1, amount: 79000, status: "pending" }, current: null });
  assert.notEqual(bad.action, "activate");
});
