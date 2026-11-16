import test from "node:test";
import assert from "node:assert/strict";
import { versionsOf, dimensionsOf, submitPlan, decidePlan, moveCheck, dueChange, limitsOf, modeOf } from "../src/lib/workTask.js";

const T = { id: "t1", kind: "issue", mode: "standard", assigneeId: "minh", approverId: "lan", status: "doing", due: "2026-12-10", checklist: [{ text: "Đúng kích thước", done: true }] };

test("V1, V2 yêu cầu sửa, V3 được duyệt – mỗi bản giữ đúng quyết định của nó", () => {
  let items = [T];
  const step = (v, decision, comment) => {
    const { deliverable } = submitPlan(items[0], items, { by: "minh", note: `Bản ${v}`, now: `2026-12-0${v}T08:00:00Z` });
    const d = { ...deliverable, id: `d${v}` };
    items = [...items, d];
    const [cur] = versionsOf(items, "t1").slice(-1);
    const { approval, patch } = decidePlan(items[0], cur, { decision, comment, by: "lan", approverId: "lan", now: `2026-12-0${v}T10:00:00Z` });
    items = [{ ...items[0], ...patch }, ...items.slice(1), { ...approval, id: `a${v}` }];
  };
  step(1, "changes", "Sửa màu"); step(2, "changes", "Sửa chữ"); step(3, "approved");
  const vs = versionsOf(items, "t1");
  assert.deepEqual(vs.map(v => [v.v, v.decision.decision]), [[1, "changes"], [2, "changes"], [3, "approved"]]);
  assert.equal(items[0].status, "done"); assert.equal(items[0].finalDeliverableId, "d3"); assert.equal(items[0].reworkCount, 2);
  const dim = dimensionsOf(items[0], items, "2026-12-05");
  assert.equal(dim.approval, "approved"); assert.equal(dim.deadline, "ok");
});

test("không nộp bản mới khi bản trước chưa có quyết định; chỉ người phụ trách được nộp", () => {
  const items = [T, { id: "d1", kind: "deliverable", issueId: "t1", v: 1, by: "minh", at: "x" }];
  assert.throws(() => submitPlan(T, items, { by: "minh", note: "V2" }), /đang chờ duyệt/);
  assert.throws(() => submitPlan(T, [T], { by: "lan", note: "x" }), /người phụ trách/);
  assert.throws(() => submitPlan(T, [T], { by: "minh" }), /ít nhất một/);
});

test("chỉ người duyệt được quyết định; yêu cầu sửa phải ghi lý do; không duyệt 2 lần", () => {
  const d = { id: "d1", kind: "deliverable", issueId: "t1", v: 1, decision: null };
  assert.throws(() => decidePlan(T, d, { decision: "approved", by: "minh", approverId: "lan" }), /không phải người duyệt/);
  assert.throws(() => decidePlan(T, d, { decision: "changes", by: "lan", approverId: "lan" }), /cần sửa gì/);
  assert.throws(() => decidePlan(T, { ...d, decision: { decision: "changes" } }, { decision: "approved", by: "lan", approverId: "lan" }), /đã có quyết định/);
});

test("4 trạng thái độc lập: đang làm vẫn có thể bị chặn và có nguy cơ trễ", () => {
  const d = dimensionsOf({ ...T, blocked: true, due: "2026-12-06" }, [T], "2026-12-05");
  assert.equal(d.progress, "Đang làm"); assert.equal(d.blocker, "blocked"); assert.equal(d.deadline, "risk"); assert.equal(d.approval, "none");
  assert.equal(dimensionsOf({ ...T, due: "2026-12-01" }, [T], "2026-12-05").deadline, "late");
});

test("chuyển trạng thái trái quy tắc bị chặn; Quick Task tự hoàn thành được", () => {
  assert.match(moveCheck(T, "done", "minh", "lan"), /người duyệt/);
  assert.match(moveCheck(T, "review", "minh", "lan"), /Bàn giao kết quả/);
  assert.equal(moveCheck(T, "done", "lan", "lan"), "");
  assert.equal(moveCheck({ ...T, mode: "quick" }, "done", "minh", "lan"), "");
  assert.equal(modeOf({}), "quick");
});

test("đổi hạn có lịch sử; giới hạn gói Free", () => {
  const p = dueChange(T, "2026-12-15", { by: "lan", reason: "Khách đổi brief", now: "n" });
  assert.deepEqual(p.dueLog, [{ from: "2026-12-10", to: "2026-12-15", by: "lan", at: "n", reason: "Khách đổi brief" }]);
  assert.deepEqual(dueChange(T, "2026-12-10", { by: "lan" }), {});
  const items = [1, 2, 3].map(i => ({ kind: "project", id: "p" + i }));
  assert.deepEqual(limitsOf({ members: [1, 2], items, tier: "free" }).map(l => l.id), ["projects"]);
  assert.deepEqual(limitsOf({ members: [1, 2, 3, 4, 5, 6], items, tier: "plus" }), []);
});
