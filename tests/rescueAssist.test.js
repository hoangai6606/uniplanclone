import test from "node:test";
import assert from "node:assert/strict";
import { rescueAssist, hoursToOutput, missionCandidates, proposeMission, itemStatus, missionProgress, missionCode } from "../src/lib/rescueAssist.js";

const T = "2026-11-15";

test("Rescue Assist: ý đã có / còn thiếu, kế hoạch có ngày trước hạn, tự kiểm tra", () => {
  const task = { id: "t", title: "Thực trạng", dueDate: "2026-11-19", status: "doing", rescue: { cause: "materials" } };
  const a = rescueAssist({ task, draft: { text: "", sources: [] }, docTitle: "Tiểu luận: Thương mại điện tử Việt Nam", today: T });
  assert.ok(a.points.length >= 3); assert.equal(a.covered.length, 0); assert.equal(a.missing.length, a.points.length);
  assert.ok(a.plan[0].text.startsWith("Tìm và lưu ít nhất 2 nguồn"));
  assert.equal(a.plan[a.plan.length - 1].date, "2026-11-18"); assert.match(a.plan[a.plan.length - 1].text, /gửi duyệt/);
  assert.ok(a.plan.every(s => s.date >= T && s.date <= "2026-11-18"));
  assert.equal(a.check.total, 6); assert.equal(a.daysLeft, 4);
  const b = rescueAssist({ task, draft: { text: a.points[0] + ". Nội dung đã viết." }, docTitle: "Tiểu luận: Thương mại điện tử Việt Nam", today: T });
  assert.equal(b.covered.length, 1);
});

test("Rescue Assist: bị yêu cầu sửa thì bước đầu là sửa đúng lý do", () => {
  const task = { id: "t", title: "Kết luận", dueDate: "2026-11-16", status: "changes", rescue: { fix: { reason: "Thiếu hạn chế" } } };
  assert.match(rescueAssist({ task, draft: { text: "abc" }, today: T }).plan[0].text, /Thiếu hạn chế/);
  assert.equal(hoursToOutput({ openedAt: "2026-11-15T00:00:00Z", submittedAt: "2026-11-15T06:00:00Z" }), 6);
});

test("Rescue Mission: gom việc nguy cơ / hồ sơ mở / đang chặn việc khác", () => {
  const tasks = [
    { id: "a", title: "Thu thập số liệu", status: "todo", assigneeId: "A", dueDate: "2026-11-14" },
    { id: "b", title: "Phân tích số liệu", status: "todo", assigneeId: "B", dependsOn: ["a"] },
    { id: "c", title: "Slide", status: "doing", assigneeId: "C", rescue: { state: "coord" } },
    { id: "d", title: "Phụ lục", status: "approved", assigneeId: "D" }
  ];
  const c = missionCandidates(tasks, [{ level: "critical", task: tasks[0] }]);
  assert.deepEqual(c.map(x => x.task.id).sort(), ["a", "c"]);
  assert.ok(c.find(x => x.task.id === "a").why.includes("đang chặn 1 việc khác"));
});

test("Rescue Mission: đề xuất phương án từng việc", () => {
  const tasks = [
    { id: "x", title: "Phân tích hành vi khách hàng", status: "todo", assigneeId: "A", dueDate: "2026-11-18", hours: 4 },
    { id: "y", title: "Phụ lục mở rộng", status: "todo", priority: "low", assigneeId: "A", dueDate: "2026-11-10" },
    { id: "z", title: "Kết luận", status: "submitted", assigneeId: "C" },
    { id: "w", title: "Thực trạng", status: "doing", assigneeId: "C", checkins: [{ pct: 40 }] },
    { id: "b1", title: "Phân tích đối thủ", status: "approved", assigneeId: "B" }
  ];
  const people = [{ id: "A", name: "An" }, { id: "B", name: "Bình" }, { id: "C", name: "Chi" }];
  const p = proposeMission(["x", "y", "z", "w"].map(id => ({ task: tasks.find(t => t.id === id), blocks: 0, why: [] })), tasks, people, "2026-11-15");
  const by = Object.fromEntries(p.map(x => [x.tid, x]));
  assert.equal(by.x.action, "handover"); assert.equal(by.x.to, "B");
  assert.equal(by.y.action, "defer");
  assert.equal(by.z.action, "review");
  assert.equal(by.w.action, "support");
});

test("Rescue Mission: tiến độ chỉ xong khi duyệt đạt / gác / đóng", () => {
  assert.equal(missionCode(1), "M-001");
  assert.equal(itemStatus({ status: "submitted" }).label, "Chờ duyệt minh chứng");
  const m = { items: [{ tid: "a" }, { tid: "b" }] };
  assert.equal(missionProgress(m, [{ id: "a", status: "approved" }, { id: "b", status: "doing" }]).finished, false);
  assert.equal(missionProgress(m, [{ id: "a", status: "approved" }, { id: "b", deferred: true }]).finished, true);
});
