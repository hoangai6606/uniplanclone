import test from "node:test";
import assert from "node:assert/strict";
import { cleanTemplate, templateRecord, startFlow, submitStep, decideStep, stepVersions, stepStates } from "../src/lib/workflow.js";

const TPL = { id: "wf1", version: 2, name: "Thiết kế cho khách", steps: [
  { id: "s1", name: "Viết nội dung", ownerId: "chi", output: true, approvers: [] },
  { id: "s2", name: "Thiết kế", ownerId: "minh", approvers: ["lan", "sep"] },
  { id: "s3", name: "Xuất bản", ownerId: "chi", output: false, approvers: [] }
] };

test("kiểm tra quy trình: ≥2 bước, bước có người duyệt thì bắt buộc nộp kết quả, phiên bản tăng", () => {
  assert.throws(() => cleanTemplate({ name: "X", steps: [{ name: "Một" }] }), /ít nhất 2 bước/);
  assert.throws(() => cleanTemplate({ name: "", steps: [] }), /Đặt tên/);
  const t = cleanTemplate({ name: "Q", steps: [{ name: "A", approvers: ["lan", "lan"] }, { name: "B" }] });
  assert.equal(t.steps[0].output, true); assert.deepEqual(t.steps[0].approvers, ["lan"]);
  assert.equal(templateRecord({ name: "Q", steps: t.steps }, { version: 3 }, { by: "x", now: "n" }).version, 4);
});

const run = (issue, items, fn) => { const r = fn(); const it = { ...issue, ...r.patch }; const add = [r.deliverable, r.approval].filter(Boolean).map((x, k) => ({ ...x, id: `${x.kind[0]}${items.length + k}` })); return [it, [...items, ...add]]; };

test("chạy đủ quy trình: đổi người phụ trách theo bước, duyệt 2 cấp theo thứ tự, sửa thì quay lại người làm", () => {
  let it = { ...startFlow(TPL, { title: "Banner Tết" }), id: "t1" }, items = [];
  assert.equal(it.flow.version, 2); assert.equal(it.assigneeId, "chi");
  assert.throws(() => submitStep(it, items, { by: "minh", note: "x" }), /người phụ trách bước/);
  [it, items] = run(it, items, () => submitStep(it, items, { by: "chi", note: "Nội dung xong" }));
  assert.equal(it.stepIdx, 1); assert.equal(it.assigneeId, "minh"); assert.equal(it.status, "todo");
  [it, items] = run(it, items, () => submitStep(it, items, { by: "minh", note: "V1" }));
  assert.equal(it.status, "review"); assert.equal(it.approverId, "lan");
  const v1 = () => stepVersions(items, "t1", "s2").slice(-1)[0];
  assert.throws(() => decideStep(it, v1(), { decision: "approved", by: "sep" }), /cấp hiện tại/);
  [it, items] = run(it, items, () => decideStep(it, v1(), { decision: "approved", by: "lan" }));
  assert.equal(it.approverId, "sep"); assert.equal(it.level, 1); assert.equal(it.stepIdx, 1);
  [it, items] = run(it, items, () => decideStep(it, v1(), { decision: "changes", comment: "Đổi màu", by: "sep" }));
  assert.equal(it.status, "changes"); assert.equal(it.approverId, "");
  [it, items] = run(it, items, () => submitStep(it, items, { by: "minh", note: "V2" }));
  const v2 = stepVersions(items, "t1", "s2").slice(-1)[0];
  assert.equal(v2.v, 2); assert.equal(it.approverId, "lan");
  [it, items] = run(it, items, () => decideStep(it, v2, { decision: "approved", by: "lan" }));
  [it, items] = run(it, items, () => decideStep(it, v2, { decision: "approved", by: "sep" }));
  assert.equal(it.stepIdx, 2); assert.equal(it.assigneeId, "chi");
  const vs = stepVersions(items, "t1", "s2");
  assert.deepEqual(vs.map(v => v.decisions.map(d => `${d.level}:${d.decision}`)), [["0:approved", "1:changes"], ["0:approved", "1:approved"]]);
  [it, items] = run(it, items, () => submitStep(it, items, { by: "chi" }));
  assert.equal(it.status, "done"); assert.equal(it.stepLog.length, 3);
  assert.deepEqual(stepStates(it).map(s => s.state), ["done", "done", "done"]);
});

test("cần chọn người cho mọi bước; ghi lý do khi yêu cầu sửa", () => {
  assert.throws(() => startFlow({ ...TPL, steps: [{ ...TPL.steps[0], ownerId: "" }, TPL.steps[1]] }, { title: "x" }), /người phụ trách/);
  const it = { ...startFlow(TPL, { title: "x", owners: { s1: "lan" } }), id: "t" };
  assert.equal(it.assigneeId, "lan");
  const rev = { ...it, stepIdx: 1, status: "review", approverId: "lan", assigneeId: "minh" };
  assert.throws(() => decideStep(rev, { id: "d", stepId: "s2" }, { decision: "changes", by: "lan" }), /cần sửa gì/);
});
