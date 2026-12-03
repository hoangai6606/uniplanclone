import test from "node:test";
import assert from "node:assert/strict";
import { addDays, todayStr } from "../src/lib/date.js";

// Backend demo chạy được trong Node: cần localStorage giả trước khi import module.
function memoryStorage() {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: k => m.delete(k),
    clear: () => m.clear()
  };
}
globalThis.localStorage = memoryStorage();
globalThis.sessionStorage = memoryStorage();

const { backend } = await import("../src/services/backend-local.js");
const admin = { id: "u_admin", email: "admin@uniplan.demo" };
const demo = { id: "u_demo", name: "Bạn", email: "trainghiem@uniplan.demo" };
const first = (fn, ...args) => new Promise(resolve => {
  const off = fn(...args, value => { off(); resolve(value); });
});

test("gói Plus của tài khoản đọc được qua watchGroupPlan(user_<uid>)", async () => {
  const sub = await first(backend.watchGroupPlan, "user_u_demo");
  assert.equal(sub.tier, "plus");
  assert.equal(sub.kind, "user");
  assert.equal(sub.targetId, "u_demo");
});

test("ghi hồ sơ kiến thức khi còn Plus, đọc lại đúng dữ liệu", async () => {
  await backend.signInDemo(demo.id);
  const nodes = [{
    id: "k_t1", key: "ty-le-chuyen-doi", term: "Tỷ lệ chuyển đổi",
    definition: "Tỷ lệ chuyển đổi là phần trăm người truy cập hoàn tất một đơn hàng.",
    taskId: "t1", taskTitle: "Phân tích", projectId: "p_demo_plus", course: "Marketing căn bản",
    createdAt: todayStr(), mastery: 0, stage: 0, reviews: []
  }];
  const added = await backend.addKnowledgeNodes(demo.id, nodes);
  assert.equal(added, 1);
  const list = await first(backend.watchKnowledge, demo.id);
  assert.equal(list.length, 1);
  assert.equal(list[0].term, "Tỷ lệ chuyển đổi");

  await backend.saveKnowledgeNode(demo.id, "k_t1", { mastery: 25, stage: 1 });
  const updated = await first(backend.watchKnowledge, demo.id);
  assert.equal(updated[0].mastery, 25);

  await backend.saveKnowledgeMeta(demo.id, { tasks: { t1: { at: new Date().toISOString(), concepts: 1 } } });
  const meta = await first(backend.watchKnowledgeMeta, demo.id);
  assert.equal(meta.tasks.t1.concepts, 1);
});

test("tài khoản Free không ghi được hồ sơ kiến thức", async () => {
  await assert.rejects(() => backend.addKnowledgeNodes("u_phuong_free", [{
    id: "k_x", key: "x", term: "X", definition: "X là gì đó đủ dài.", taskId: "t9", createdAt: todayStr()
  }]), /gói Plus/);
});

test("hết hạn Plus: chỉ đọc, không ghi mới", async () => {
  await backend.adminSetGroupPlan(admin, { bid: "user_u_demo", kind: "user", id: "u_demo", name: demo.email }, { tier: "plus", until: addDays(todayStr(), -1) }, "test hết hạn");
  const sub = await first(backend.watchGroupPlan, "user_u_demo");
  assert.ok(sub.untilMs < Date.now());
  await assert.rejects(() => backend.addKnowledgeNodes(demo.id, [{
    id: "k_t2", key: "y", term: "Y", definition: "Y là khái niệm thử.", taskId: "t2", createdAt: todayStr()
  }]), /còn hạn/);
  const list = await first(backend.watchKnowledge, demo.id);
  assert.equal(list.length, 1, "dữ liệu cũ vẫn còn");
});

test("admin mở khóa Pro một lần: lưu đúng kind/targetId và không có chu kỳ gia hạn", async () => {
  await backend.adminSetGroupPlan(
    admin,
    { bid: "project_p_mkt01", kind: "project", id: "p_mkt01", name: "Marketing 01" },
    { tier: "pro", until: addDays(todayStr(), 149) },
    "Mở khóa Pro trọn môn 150 ngày",
    { oneTime: true, seats: 8, termDays: 150, price: 199000, purchasedAt: todayStr(), source: "admin_one_time" }
  );
  const sub = await first(backend.watchGroupPlan, "project_p_mkt01");
  assert.equal(sub.tier, "pro");
  assert.equal(sub.kind, "project");
  assert.equal(sub.targetId, "p_mkt01");
  assert.equal(sub.oneTime, true);
  assert.equal(sub.seats, 8);
  assert.equal(sub.termDays, 150);
  assert.equal(sub.price, 199000);
  assert.equal(sub.source, "admin_one_time");
  assert.equal(sub.autoRenew, undefined);
});

test("cấp gói Plus cho tài khoản cũng dùng chung một hàm admin", async () => {
  await backend.adminSetGroupPlan(admin, { bid: "user_u_demo", kind: "user", id: "u_demo", name: demo.email }, { tier: "plus", until: addDays(todayStr(), 29) }, "Cấp Plus");
  const sub = await first(backend.watchGroupPlan, "user_u_demo");
  assert.equal(sub.tier, "plus");
  assert.equal(sub.kind, "user");
  assert.ok(sub.untilMs > Date.now());
});

test("người không phải admin không cấp được gói", async () => {
  await assert.rejects(
    () => backend.adminSetGroupPlan({ id: "u_phuong", email: "phuong@uniplan.demo" }, { bid: "project_p_mkt01", kind: "project", id: "p_mkt01", name: "Marketing 01" }, { tier: "pro", until: todayStr() }, "x"),
    /quyền quản trị/
  );
});
