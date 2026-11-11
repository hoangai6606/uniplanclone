import test from "node:test";
import assert from "node:assert/strict";
import { flowIndex, canWithdraw, canCancelChanges, nextStep, progressSummary, pickNextTask, stuckNote } from "../src/lib/taskFlow.js";

const base = { leaderName: "Ánh", ownerName: "Minh" };
const step = (status, who) => nextStep({ ...base, task: { status }, isLeader: who === "leader", canWork: who === "member" });

test("vị trí trên luồng; bị yêu cầu sửa thì quay lại bước làm bài", () => {
  assert.equal(flowIndex({ status: "todo" }), 0);
  assert.equal(flowIndex({ status: "changes" }), 1);
  assert.equal(flowIndex({ status: "submitted" }), 3);
  assert.equal(flowIndex({ status: "approved" }), 4);
});

test("thành viên luôn biết bước tiếp theo", () => {
  assert.equal(step("todo", "member").action, "start");
  assert.equal(step("doing", "member").action, "submit");
  assert.equal(step("changes", "member").label, "Nộp lại bản đã sửa");
  const waiting = step("submitted", "member");
  assert.equal(waiting.action, null);
  assert.match(waiting.title, /chờ Ánh duyệt/, "biết bài đang chờ ai");
});

test("nhóm trưởng chỉ thấy hành động của mình; người xem không có nút", () => {
  assert.equal(step("submitted", "leader").action, "review");
  assert.equal(step("doing", "leader").action, null);
  assert.equal(step("help", "leader").tone, "fix");
  assert.equal(step("submitted", "viewer").action, null);
  assert.equal(step("approved", "member").tone, "done");
});

test("nhóm trưởng tự làm việc của mình: khi đã nộp thì ưu tiên duyệt", () => {
  assert.equal(nextStep({ ...base, task: { status: "submitted" }, isLeader: true, canWork: true }).action, "review");
});

test("rút bài chỉ khi chưa duyệt", () => {
  assert.equal(canWithdraw({ status: "submitted" }, true), true);
  assert.equal(canWithdraw({ status: "approved" }, true), false);
  assert.equal(canWithdraw({ status: "submitted" }, false), false);
});

test("huỷ yêu cầu sửa chỉ khi thành viên chưa nộp lại", () => {
  const reviews = [{ decision: "changes", at: "2026-11-05T10:00:00Z" }];
  assert.equal(canCancelChanges({ status: "changes", reviews, handoffs: [{ at: "2026-11-05T09:00:00Z" }] }), true);
  assert.equal(canCancelChanges({ status: "changes", reviews, handoffs: [{ at: "2026-11-05T11:00:00Z" }] }), false);
  assert.equal(canCancelChanges({ status: "doing", reviews, handoffs: [] }), false);
  assert.equal(canCancelChanges({ status: "changes", reviews: [...reviews, { decision: "cancelled", at: "2026-11-05T12:00:00Z" }] }), false);
});

test("tóm tắt tiến độ không cộng nhầm", () => {
  assert.deepEqual(progressSummary({ handoffs: [{}, {}], link: "x" }, [{}]), { submissions: 2, files: 2, label: "Đã nộp 2 lần" });
  assert.equal(progressSummary({}).label, "Chưa nộp");
});

test("file đã nộp được tính là tài liệu đính kèm", () => {
  const t = { handoffs: [{ id: "h1", url: "", file: { id: "f1", name: "bai.docx", size: 10 } }, { id: "h2", url: "https://a.vn" }] };
  assert.equal(progressSummary(t).files, 1);
  assert.equal(progressSummary(t).submissions, 2);
});

test("việc nên làm tiếp: yêu cầu sửa trước, rồi quá hạn, rồi đang làm", () => {
  const today = "2026-11-10";
  const t = (id, status, dueDate, kind = "group") => ({ id, status, dueDate, kind });
  assert.equal(pickNextTask([], today), null);
  assert.equal(pickNextTask([t("a", "submitted", "2026-11-01"), t("p", "todo", "2026-11-01", "personal")], today), null);
  const list = [t("a", "todo", "2026-11-11"), t("b", "doing", "2026-11-20"), t("c", "todo", "2026-11-05"), t("d", "changes", "2026-11-30")];
  assert.equal(pickNextTask(list, today).task.id, "d");
  assert.equal(pickNextTask(list.slice(0, 3), today).task.id, "c");
  assert.equal(pickNextTask(list.slice(0, 2), today).task.id, "b");
  assert.equal(pickNextTask(list.slice(0, 2), today).rest, 1);
});

test("ghi chú gặp khó khăn kèm lý do", () => {
  assert.equal(stuckNote("material", "thiếu số liệu khảo sát"), "Thiếu tài liệu / số liệu: thiếu số liệu khảo sát");
  assert.equal(stuckNote("time", ""), "Không kịp hạn");
  assert.equal(stuckNote("other", " abc "), "abc");
});
