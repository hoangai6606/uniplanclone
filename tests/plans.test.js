import test from "node:test";
import assert from "node:assert/strict";
import { effectivePlan, extendUntil, groupStats, canUse, billingWorkspaceId, publicFeatures } from "../src/lib/plans.js";

const today = "2026-11-01";

test("Plus/Pro còn hiệu lực tới hết ngày hết hạn, sau đó về Free", () => {
  assert.equal(effectivePlan({ tier: "plus", until: "2026-11-01" }, today).tier, "plus");
  assert.equal(effectivePlan({ tier: "pro", until: "2026-10-31" }, today).tier, "free");
  assert.equal(effectivePlan({ tier: "pro", until: "2026-10-31" }, today).expired, true);
  assert.equal(effectivePlan({ tier: "gold", until: "2027-01-01" }, today).tier, "free");
  assert.equal(effectivePlan(undefined, today).tier, "free");
});

test("gia hạn cùng hạng cộng tiếp; đổi hạng hoặc hết hạn tính từ hôm nay", () => {
  assert.equal(extendUntil(undefined, "plus", 30, today), "2026-11-30");
  assert.equal(extendUntil({ tier: "plus", until: "2026-11-10" }, "plus", 30, today), "2026-12-10");
  assert.equal(extendUntil({ tier: "plus", until: "2026-11-10" }, "pro", 30, today), "2026-11-30");
  assert.equal(extendUntil({ tier: "pro", until: "2026-10-01" }, "pro", 30, today), "2026-11-30");
});

test("tính năng thử nghiệm dùng được với gói đủ hạng; sắp có thì chưa; hạng thấp không dùng tính năng hạng cao", () => {
  assert.equal(canUse("study_engine", { tier: "plus" }), true);
  assert.equal(canUse("study_engine", { tier: "pro" }), true, "Pro kế thừa Plus");
  assert.equal(canUse("study_engine", { tier: "free" }), false);
  assert.equal(canUse("requirement_checker", { tier: "plus" }), false);
  assert.equal(canUse("requirement_checker", { tier: "pro" }), true);
  assert.equal(canUse("document_repair", { tier: "plus" }), true);
  assert.equal(canUse("library", { tier: "free" }), false);
  assert.equal(canUse("project_studio", { tier: "pro" }), true);
  assert.equal(canUse("project_studio", { tier: "plus" }), false);
  assert.equal(canUse("khong_co", { tier: "pro" }), false);
});

test("thứ tự công bố đúng như đã chốt; Change Control dành cho Pro", () => {
  assert.deepEqual(publicFeatures().map(f => f.id), ["work_desk", "group_delivery", "requirement_checker", "project_studio", "study_engine", "document_repair", "library", "change_control", "knowledge_graph", "smart_review"]);
  assert.deepEqual(publicFeatures().filter(f => f.extra).map(f => f.id), ["study_engine", "document_repair", "library", "change_control", "smart_review"]);
  assert.equal(canUse("knowledge_graph", { tier: "plus" }), true);
  assert.equal(canUse("knowledge_graph", { tier: "free" }), false);
  assert.equal(canUse("smart_review", { tier: "pro" }), true);
  assert.equal(canUse("group_delivery", { tier: "pro" }), true);
  assert.equal(canUse("group_delivery", { tier: "plus" }), false);
  assert.equal(canUse("change_control", { tier: "pro" }), true);
  assert.equal(canUse("change_control", { tier: "plus" }), false);
});

test("mỗi tính năng công bố đều ghi rõ phần nào có ngay, phần nào cần AI", () => {
  for (const f of publicFeatures()) {
    assert.ok(f.bullets.length > 0, f.id);
    assert.ok(f.bullets.every(([, k]) => ["now", "soon", "ai"].includes(k)), f.id);
    if (f.status === "dev") assert.ok(f.bullets.every(([, k]) => k !== "now"), `${f.id} chưa dùng được thì không ghi Có ngay`);
    if (f.status === "soon" || f.status === "later") assert.ok(f.bullets.every(([, k]) => k === "ai"), `${f.id} chưa có phần dùng ngay`);
  }
});

test("billingWorkspaceId dùng chung cho nhóm học tập và workspace", () => {
  assert.equal(billingWorkspaceId("project", "abc"), "project_abc");
  assert.equal(billingWorkspaceId("work", "xyz"), "workspace_xyz");
  assert.equal(billingWorkspaceId("family", "xyz"), "workspace_xyz");
  assert.equal(billingWorkspaceId("user", "uid1"), "user_uid1");
});

test("thống kê nhóm cho trang quản trị", () => {
  const groups = [{ bid: "a" }, { bid: "b" }, { bid: "c" }, { bid: "d" }];
  const plans = { a: { tier: "plus", until: "2026-11-05" }, b: { tier: "pro", until: "2027-01-01" }, c: { tier: "pro", until: "2026-01-01" } };
  assert.deepEqual(groupStats(groups, plans, today), { total: 4, plus: 1, pro: 1, expiring: 1 });
});
