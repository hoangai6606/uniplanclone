// Chạy: npm test  (dùng trình kiểm thử có sẵn của Node, không cần cài thêm)
import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeProject, suggestExtension, suggestHelper } from "../src/lib/risk.js";
import { memberStats } from "../src/lib/contribution.js";
import { draftTasksFromTemplate } from "../src/lib/templates.js";
import { addDays } from "../src/lib/date.js";

const T = "2026-10-18";
const d = n => addDays(T, n);
const project = {
  id: "p", deadline: d(6), leaderId: "a",
  members: { a: { name: "Ánh", role: "leader" }, b: { name: "Bình", role: "member" }, c: { name: "Chi", role: "member" }, g: { name: "GV", role: "teacher" } }
};
const task = (id, extra) => ({ id, title: id, assigneeId: "b", dueDate: d(3), checkpointDate: "", priority: "medium", status: "todo", dependsOn: [], handoffs: [], reviews: [], ...extra });

test("phát hiện việc quá hạn", () => {
  const r = analyzeProject(project, [task("t1", { dueDate: d(-1), status: "doing" })], T);
  assert.equal(r.risks[0].code, "OVERDUE");
  assert.equal(r.status, "danger");
});

test("việc đã duyệt không bị cảnh báo", () => {
  const r = analyzeProject(project, [task("t1", { dueDate: d(-3), status: "approved" })], T);
  assert.equal(r.risks.length, 0);
  assert.equal(r.health, 100);
});

test("lỡ mốc bàn giao nháp khi chưa nộp bản nào", () => {
  const r = analyzeProject(project, [task("t1", { checkpointDate: d(-1), status: "doing" })], T);
  assert.ok(r.risks.some(x => x.code === "CHECKPOINT_MISSED"));
  const ok = analyzeProject(project, [task("t1", { checkpointDate: d(-1), status: "doing", handoffs: [{ at: `${d(-2)}T10:00:00Z` }] })], T);
  assert.ok(!ok.risks.some(x => x.code === "CHECKPOINT_MISSED"));
});

test("việc phụ thuộc bị ảnh hưởng khi việc trước trễ", () => {
  const r = analyzeProject(project, [
    task("t1", { dueDate: d(-1), status: "doing" }),
    task("t2", { assigneeId: "c", dependsOn: ["t1"], dueDate: d(4) })
  ], T);
  const blocked = r.risks.find(x => x.code === "BLOCKED");
  assert.ok(blocked);
  assert.equal(blocked.taskId, "t2");
  assert.equal(blocked.level, "high");
});

test("chờ duyệt vào hàng đợi của nhóm trưởng", () => {
  const r = analyzeProject(project, [task("t1", { status: "submitted", handoffs: [{ at: `${T}T08:00:00Z` }] })], T);
  assert.equal(r.reviewQueue.length, 1);
  assert.equal(r.risks[0].code, "WAITING_REVIEW");
});

test("quá tải khi ≥ 3 việc gấp", () => {
  const r = analyzeProject(project, [1, 2, 3].map(i => task(`t${i}`, { dueDate: d(2), status: "doing" })), T);
  assert.ok(r.risks.some(x => x.code === "OVERLOAD"));
});

test("gợi ý người hỗ trợ ít việc nhất, không gợi ý giảng viên", () => {
  const h = suggestHelper(project, [task("t1"), task("t2", { assigneeId: "a" })], "b", T);
  assert.equal(h.id, "c");
});

test("gia hạn không vượt deadline chung", () => {
  assert.equal(suggestExtension(project, task("t1", { dueDate: d(5) }), T), d(6));
  assert.equal(suggestExtension(project, task("t1", { dueDate: d(6) }), T), null);
  assert.equal(suggestExtension(project, task("t1", { dueDate: d(-3) }), T), d(2));
});

test("đóng góp tính theo trọng số ưu tiên", () => {
  const s = memberStats(project, [
    task("t1", { status: "approved", priority: "high", handoffs: [{ at: `${d(1)}T00:00:00Z` }] }),
    task("t2", { assigneeId: "c", status: "approved", priority: "low", handoffs: [{ at: `${d(9)}T00:00:00Z` }] })
  ], T);
  const b = s.find(x => x.id === "b");
  const c = s.find(x => x.id === "c");
  assert.equal(b.share, 75);
  assert.equal(c.share, 25);
  assert.equal(b.onTime, 1);
  assert.equal(c.onTime, 0);
  assert.ok(!s.some(x => x.id === "g"));
});

test("việc cả nhóm chia đều điểm, xếp hạng và đánh dấu người làm ít", () => {
  const s = memberStats(project, [
    task("t1", { status: "approved", priority: "high", handoffs: [{ at: `${d(1)}T00:00:00Z` }] }),
    task("t2", { assigneeId: "a", status: "approved", priority: "high", handoffs: [{ at: `${d(1)}T00:00:00Z` }] }),
    task("t3", { assigneeId: "all", status: "approved", priority: "high", handoffs: [{ at: `${d(1)}T00:00:00Z` }] })
  ], T);
  // a, b: 3 + 1 = 4 điểm; c: 1 điểm → tổng 9
  assert.equal(s.find(x => x.id === "a").wDone, 4);
  assert.equal(s.find(x => x.id === "c").wDone, 1);
  assert.equal(s.find(x => x.id === "c").share, 11);
  assert.equal(s.find(x => x.id === "c").level, "low");
  assert.equal(s[s.length - 1].id, "c", "xếp từ cao xuống thấp");
  assert.equal(s.reduce((sum, x) => sum + x.share, 0) >= 99, true);
});

test("mẫu công việc chia đều thời gian và nối phụ thuộc", () => {
  const drafts = draftTasksFromTemplate("Báo cáo", ["a", "b"], d(12), T);
  assert.equal(drafts.length, 6);
  assert.equal(drafts[5].dueDate, d(12));
  assert.deepEqual(drafts[1].dependsOnIndex, [0]);
  assert.equal(drafts[1].assigneeId, "b");
  drafts.forEach(x => assert.ok(x.checkpointDate <= x.dueDate));
});
