import test from "node:test";
import assert from "node:assert/strict";
import { effectivePlan, extendUntil, adminStats } from "../src/lib/plans.js";

const today = "2026-10-30";

test("Pro còn hiệu lực tới hết ngày hết hạn, sau đó về Free", () => {
  assert.equal(effectivePlan({ tier: "pro", until: "2026-10-30" }, today).tier, "pro");
  assert.equal(effectivePlan({ tier: "pro", until: "2026-10-29" }, today).tier, "free");
  assert.equal(effectivePlan({ tier: "pro", until: "2026-10-29" }, today).expired, true);
  assert.equal(effectivePlan(undefined, today).tier, "free");
});

test("gia hạn cộng tiếp khi còn hạn, tính từ hôm nay khi đã hết", () => {
  assert.equal(extendUntil(undefined, 30, today), "2026-11-28");
  assert.equal(extendUntil({ tier: "pro", until: "2026-11-05" }, 30, today), "2026-12-05");
  assert.equal(extendUntil({ tier: "pro", until: "2026-10-01" }, 30, today), "2026-11-28");
});

test("thống kê quản trị", () => {
  const users = [{ id: "a", createdAt: "2026-10-29T10:00:00Z" }, { id: "b", createdAt: "2026-09-01T10:00:00Z" }, { id: "c" }];
  const subs = { a: { tier: "pro", until: "2026-11-03" }, b: { tier: "pro", until: "2027-01-01" }, c: { tier: "pro", until: "2026-01-01" } };
  assert.deepEqual(adminStats(users, subs, today), { total: 3, newWeek: 1, pro: 2, expiring: 1 });
});
