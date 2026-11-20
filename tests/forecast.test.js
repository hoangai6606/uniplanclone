import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastProject, buildRescuePlan, taskProgress, previewAssignment, nextNudgeLevel, nudgeMessage, DAILY_HOURS, safeDeadlineOf, suggestScopeCut } from "../src/lib/forecast.js";
import { addDays } from "../src/lib/date.js";

const T = "2026-10-18";
const d = n => addDays(T, n);
const iso = n => `${d(n)}T09:00:00`;
const project = {
  id: "p", name: "Nhóm A", deadline: d(6), leaderId: "a",
  members: { a: { name: "Ánh", role: "leader" }, b: { name: "Bình", role: "member" }, c: { name: "Chi", role: "member" }, g: { name: "GV", role: "teacher" } }
};
const task = (id, extra) => ({
  id, title: id, assigneeId: "b", dueDate: d(3), checkpointDate: "", priority: "medium", status: "todo",
  dependsOn: [], handoffs: [], reviews: [], createdAt: iso(-1), lastUpdateAt: iso(0), ...extra
});

test("tiến độ ưu tiên check-in và checklist hơn trạng thái", () => {
  assert.equal(taskProgress(task("t", { status: "doing" })), 0.25);
  assert.equal(taskProgress(task("t", { status: "doing", checkins: [{ pct: 60, at: iso(0) }] })), 0.6);
  assert.equal(taskProgress(task("t", { checklist: [{ done: true }, { done: false }] })), 0.5);
  assert.equal(taskProgress(task("t", { status: "approved" })), 1);
});

test("xếp lịch lần lượt theo người làm và theo phụ thuộc", () => {
  // 4 giờ = 2 ngày mỗi việc (2 giờ/ngày)
  const f = forecastProject(project, [
    task("t1", { hours: 4 }),
    task("t2", { hours: 4, dueDate: d(4) }),
    task("t3", { hours: 4, assigneeId: "c", dependsOn: ["t1"], dueDate: d(5) })
  ], T);
  assert.equal(DAILY_HOURS, 2);
  assert.equal(f.tasks.t1.start, d(0));
  assert.equal(f.tasks.t1.finish, d(1));
  assert.equal(f.tasks.t2.start, d(2), "Bình làm xong t1 mới tới t2");
  assert.equal(f.tasks.t3.start, d(2), "Chi chờ t1 xong");
  assert.equal(f.finish, d(3));
  assert.equal(f.slack, 3);
  assert.ok(f.onTrack);
});

test("dự báo trễ khi khối lượng vượt thời gian còn lại", () => {
  const f = forecastProject(project, [task("t1", { hours: 20, dueDate: d(3) })], T);
  assert.equal(f.tasks.t1.finish, d(9));
  assert.ok(f.tasks.t1.slack < 0);
  assert.ok(!f.onTrack);
  assert.ok(f.tasks.t1.reasons.some(r => r.text.includes("trễ")));
});

test("phát hiện thành viên im lặng", () => {
  const f = forecastProject(project, [task("t1", { status: "doing", lastUpdateAt: iso(-5), createdAt: iso(-8) })], T);
  assert.equal(f.tasks.t1.silentDays, 5);
  assert.ok(f.tasks.t1.reasons.some(r => r.text.includes("không cập nhật")));
});

test("đường găng đi qua chuỗi phụ thuộc", () => {
  const f = forecastProject(project, [
    task("t1", { hours: 6 }),
    task("t2", { hours: 6, assigneeId: "c", dependsOn: ["t1"], dueDate: d(6) }),
    task("t3", { hours: 2, assigneeId: "a", dueDate: d(6) })
  ], T);
  assert.deepEqual(f.criticalPath, ["t1", "t2"]);
});

test("kế hoạch cứu đưa nhóm về kịp hạn", () => {
  const tasks = [
    task("t1", { hours: 10, dueDate: d(4) }),
    task("t2", { hours: 8, dueDate: d(5) })
  ];
  const plan = buildRescuePlan(project, tasks, T);
  assert.ok(!plan.before.onTrack, "ban đầu Bình ôm 18 giờ → trễ");
  assert.ok(plan.steps.length > 0);
  assert.ok(plan.after.onTrack, "sau kế hoạch phải kịp deadline chung");
  assert.ok(plan.steps.every(s => s.to !== "g"), "không giao việc cho giảng viên");
});

test("việc tách ra từ việc đã quá hạn không nhận hạn trong quá khứ", () => {
  // Đã làm 50% nên không giao lại được, deadline chung sát nên không lùi hạn được → kế hoạch phải tách việc
  const tight = { ...project, deadline: d(2) };
  const plan = buildRescuePlan(tight, [task("t1", { hours: 16, dueDate: d(-1), status: "doing", checkins: [{ pct: 50, at: iso(0) }] })], T);
  const created = plan.steps.flatMap(s => s.ops).filter(o => o.kind === "create");
  assert.ok(created.length > 0);
  created.forEach(o => assert.ok(o.task.dueDate >= T, `hạn ${o.task.dueDate} phải từ hôm nay trở đi`));
  // 16 giờ, đã làm 50% → còn 8 giờ → người hỗ trợ nhận 4 giờ, không phải 8
  assert.equal(created[0].task.hours, 4);
});

test("cảnh báo ngay khi giao thêm việc gây quá tải", () => {
  const tasks = [task("t1", { hours: 8, dueDate: d(5) })];
  const p = previewAssignment(project, tasks, { title: "mới", assigneeId: "b", hours: 8, dueDate: d(4), priority: "medium" }, T);
  assert.ok(p.after.finish > p.before.finish);
});

test("hạn an toàn sớm hơn deadline, mặc định 2 ngày", () => {
  assert.equal(safeDeadlineOf(project), d(4));
  assert.equal(safeDeadlineOf({ ...project, bufferDays: 0 }), d(6));
  // xong ngày d(5): kịp deadline d(6) nhưng qua hạn an toàn d(4)
  const f = forecastProject(project, [task("t1", { hours: 12, dueDate: d(6) })], T);
  assert.equal(f.finish, d(5));
  assert.ok(f.onTrack);
  assert.ok(f.safeSlack < 0);
});

test("phát hiện báo đã làm nhưng chưa nộp kết quả", () => {
  const f = forecastProject(project, [task("t1", { status: "doing", dueDate: d(1), checkins: [{ pct: 90, at: iso(0) }] })], T);
  assert.ok(f.tasks.t1.reasons.some(r => r.text.includes("chưa nộp kết quả")));
  const ok = forecastProject(project, [task("t1", { status: "doing", dueDate: d(1), checkins: [{ pct: 90, at: iso(0) }], handoffs: [{ at: iso(0) }] })], T);
  assert.ok(!ok.tasks.t1.reasons.some(r => r.text.includes("chưa nộp")));
});

test("nhắc nhở leo thang 4 mức", () => {
  const t = task("t1", { nudges: [{ at: iso(-2) }, { at: iso(-1) }] });
  assert.equal(nextNudgeLevel(t), 3);
  assert.ok(nudgeMessage(3, project, t).includes("cả nhóm"));
  assert.ok(nudgeMessage(4, project, t).startsWith("Kính gửi"));
  assert.equal(nextNudgeLevel(task("t", { nudges: [1, 2, 3, 4, 5] })), 4);
});

test("việc đã tạm gác không tính vào dự báo", () => {
  const tasks = [task("t1", { hours: 8 }), task("t2", { hours: 8, deferred: true })];
  const f = forecastProject(project, tasks, T);
  assert.equal(f.tasks.t2, undefined);
  assert.equal(f.finish, d(3));
});

test("gợi ý cắt bớt phạm vi: gác việc ít quan trọng, không ai chờ, cho tới khi kịp", () => {
  // Bình có 3 việc × 6 giờ = 9 ngày, deadline d(6) → trễ
  const tasks = [
    task("core", { hours: 6, priority: "high" }),
    task("nice", { hours: 6, priority: "low", dueDate: d(5) }),
    task("base", { hours: 6, priority: "low", dueDate: d(4) }),
    task("next", { hours: 2, assigneeId: "c", dependsOn: ["base"], dueDate: d(6) })
  ];
  const s = suggestScopeCut(project, tasks, T);
  assert.ok(s && !s.before.onTrack);
  assert.ok(!s.candidates.includes("core") || s.candidates.indexOf("core") > s.candidates.indexOf("nice"), "việc ưu tiên cao xét sau cùng");
  assert.ok(!s.candidates.includes("base"), "có việc khác đang chờ thì không gác");
  assert.deepEqual(s.cut, ["nice"]);
  assert.ok(s.enough && s.after.onTrack);
});

test("đang kịp hạn thì không gợi ý cắt", () => {
  assert.equal(suggestScopeCut(project, [task("t1", { hours: 2 })], T), null);
});

test("việc ưu tiên cao không bị tự chọn để gác", () => {
  const tasks = [task("a", { hours: 10, priority: "high" }), task("b", { hours: 10, priority: "high", dueDate: d(5) })];
  const s = suggestScopeCut(project, tasks, T);
  assert.ok(s.candidates.length > 0, "vẫn được liệt kê");
  assert.deepEqual(s.cut, []);
  assert.equal(s.enough, false);
});

test("Phản hồi #5: dự báo đưa khoảng ngày + căn cứ; thiếu dữ liệu thì không đưa ngày cụ thể", async () => {
  const { forecastProject, forecastRange } = await import("../src/lib/forecast.js");
  const project = { id: "p", deadline: "2026-12-20", leaderId: "l", members: { l: { role: "leader", name: "L" }, a: { role: "member", name: "A" }, b: { role: "member", name: "B" } }, memberIds: ["l", "a", "b"] };
  const tasks = [
    { id: "t1", title: "Số liệu", assigneeId: "a", dueDate: "2026-12-10", status: "todo", priority: "medium", hours: 6 },
    { id: "t2", title: "Phân tích", assigneeId: "b", dueDate: "2026-12-13", status: "todo", priority: "medium", hours: 6, dependsOn: ["t1"] }
  ];
  const f = forecastProject(project, tasks, "2026-12-05");
  const blocked = id => (id === "t2" ? { blocked: true } : null);
  const r = forecastRange(project, tasks, f, "2026-12-05", blocked);
  assert.equal(r.mode, "rough");                 // chưa có lịch sử, chưa ai cập nhật → chỉ ước lượng thô
  assert.ok(r.high > r.low);                      // khoảng ngày, không phải một ngày tuyệt đối
  assert.ok(r.basis.some(b => /bị chặn/.test(b)));
  assert.ok(r.basis.some(b => /Thiếu lịch sử/.test(b)));
  const none = forecastRange(project, tasks.map(t => ({ ...t, dueDate: "" })), forecastProject(project, tasks.map(t => ({ ...t, dueDate: "" })), "2026-12-05"), "2026-12-05");
  assert.equal(none.mode, "none");                // không có hạn → từ chối đưa ngày
  assert.ok(!JSON.stringify(r).includes("% chính xác"));
});
