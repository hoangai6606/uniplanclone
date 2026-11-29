import test from "node:test";
import assert from "node:assert/strict";
import { nextAction, groupPulse } from "../src/lib/nextAction.js";
import { needsAckOf } from "../src/lib/ackRule.js";

const TODAY = "2026-12-01";
const P = { id: "p", name: "Marketing", leaderId: "L", memberIds: ["L", "A", "B"], members: { L: { name: "Long", role: "leader" }, A: { name: "An", role: "member" }, B: { name: "Bình", role: "member" } } };
const t = (id, o) => ({ id, title: id, status: "todo", createdAt: "2026-11-30T00:00:00Z", createdBy: "L", ...o });

test("Xác nhận việc: chỉ việc người khác giao, mới (từ khi có tính năng), chưa động tới", () => {
  assert.equal(needsAckOf(t("x", { assigneeId: "A" }), "A", P), true);
  assert.equal(needsAckOf(t("x", { assigneeId: "A", ack: { state: "ok" } }), "A", P), false);
  assert.equal(needsAckOf(t("x", { assigneeId: "A", claimedBy: "A" }), "A", P), false); // tự nhận = đã xác nhận
  assert.equal(needsAckOf(t("x", { assigneeId: "L" }), "L", P), false); // nhóm trưởng tự giao cho mình
  assert.equal(needsAckOf(t("x", { assigneeId: "A", createdAt: "2026-10-01T00:00:00Z" }), "A", P), false); // việc cũ
  assert.equal(needsAckOf(t("x", { assigneeId: "A", createdAt: "2026-10-01T00:00:00Z", assignedAt: "2026-11-30T00:00:00Z" }), "A", P), true); // vừa giao lại
  assert.equal(needsAckOf(t("x", { assigneeId: "A", checkins: [{}] }), "A", P), false);
});

test("Việc nên làm ngay: ưu tiên cái đang chặn người khác", () => {
  const tasks = { p: [t("a1", { assigneeId: "A" }), t("open", { assigneeId: "" }), t("sub", { assigneeId: "B", status: "submitted" })] };
  assert.equal(nextAction({ userId: "A", projects: [P], tasksByProject: tasks, today: TODAY }).kind, "ack");
  // Nhóm trưởng: người xin vào trước, rồi tới bài chờ duyệt
  const req = { p: [{ uid: "C", name: "Chi", part: "open" }] };
  const a = nextAction({ userId: "L", projects: [P], tasksByProject: tasks, joinRequests: req, today: TODAY });
  assert.equal(a.kind, "approve"); assert.match(a.why, /Muốn nhận “open”/);
  assert.equal(nextAction({ userId: "L", projects: [P], tasksByProject: tasks, today: TODAY }).kind, "review");
  // Thành viên chưa có phần, nhóm còn phần trống → chọn phần
  assert.equal(nextAction({ userId: "B", projects: [P], tasksByProject: { p: [t("open", { assigneeId: "" })] }, today: TODAY }).kind, "claim");
  // Bị yêu cầu sửa
  assert.equal(nextAction({ userId: "A", projects: [P], tasksByProject: { p: [t("f", { assigneeId: "A", status: "changes", ack: { state: "ok" } })] }, today: TODAY }).kind, "changes");
  // Nhóm 1 người, còn phần trống → mời
  const solo = { ...P, memberIds: ["L"], members: { L: P.members.L } };
  assert.equal(nextAction({ userId: "L", projects: [solo], tasksByProject: { p: [t("open", { assigneeId: "" })] }, today: TODAY }).kind, "invite");
  // Không có gì gấp → null (màn hình hiện "Tiếp tục làm")
  assert.equal(nextAction({ userId: "A", projects: [P], tasksByProject: { p: [t("d", { assigneeId: "A", status: "doing" })] }, today: TODAY }), null);
});

test("Nhịp nhóm: một dòng, không xếp hạng ai", () => {
  const parts = groupPulse(P, [t("s", { assigneeId: "A", status: "submitted" }), t("h", { assigneeId: "B", status: "help" }), t("o", { assigneeId: "" }), t("late", { assigneeId: "B", dueDate: "2026-11-20", ack: { state: "ok" } })], TODAY);
  assert.deepEqual(parts, ["1 phần chờ duyệt", "1 người cần hỗ trợ", "1 phần chưa ai nhận", "1 việc quá hạn"]);
});
