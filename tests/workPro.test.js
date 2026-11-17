import test from "node:test";
import assert from "node:assert/strict";
import { portfolio, capacity, changeImpact, cleanChange, deptSummary, weekStart } from "../src/lib/workPro.js";

const T = "2026-12-07"; // thứ Hai
const items = [
  { id: "p1", kind: "project", name: "Chiến dịch Tết", dept: "Marketing", due: "2026-12-31", milestones: [{ name: "Duyệt concept", date: "2026-12-05", done: false }, { name: "Ra mắt", date: "2026-12-12", done: false }] },
  { id: "p2", kind: "project", name: "Website", dept: "Kỹ thuật", due: "2027-01-31", milestones: [] },
  { id: "i1", kind: "issue", projectId: "p1", assigneeId: "minh", status: "doing", due: "2026-12-11", estimate: 30 },
  { id: "i2", kind: "issue", projectId: "p2", assigneeId: "minh", status: "todo", due: "2026-12-11", estimate: 20 },
  { id: "i3", kind: "issue", projectId: "p1", assigneeId: "lan", status: "todo", due: "2026-12-04" },
  { id: "i4", kind: "issue", projectId: "p2", assigneeId: "lan", status: "done", due: "2026-12-06", doneAt: "2026-12-05" }
];
const members = [{ id: "minh", name: "Minh" }, { id: "lan", name: "Lan" }];

test("danh mục dự án: sức khoẻ có lý do", () => {
  const pf = portfolio(items, T);
  const p1 = pf.find(x => x.p.id === "p1");
  assert.equal(p1.health, "late"); assert.ok(p1.reasons.some(r => r.includes("Duyệt concept"))); assert.equal(p1.late, 1);
  assert.equal(pf.find(x => x.p.id === "p2").health, "ok");
  assert.equal(pf[0].p.id, "p1");
});

test("nguồn lực: chia giờ theo ngày làm việc, phát hiện quá tải và xung đột 2 dự án, đếm việc chưa ước lượng", () => {
  const c = capacity(items, members, { cap: { minh: 40 }, today: T, weeks: 2 });
  const minh = c.rows.find(r => r.m.id === "minh");
  assert.equal(minh.weeks[0].hours, 50); assert.equal(minh.weeks[0].over, true);
  assert.equal(c.conflicts.length, 1); assert.equal(c.conflicts[0].multiProject, true);
  assert.equal(c.unestimated, 1);
  assert.equal(weekStart("2026-12-10"), "2026-12-07");
});

test("tác động thay đổi hạn: vượt hạn dự án, lùi qua mốc; đề xuất thiếu lý do bị chặn", () => {
  const imp = changeImpact({ type: "deadline", targetId: "i1", newDue: "2027-01-05" }, items, { today: T });
  assert.ok(imp.some(x => x.includes("Lùi hạn 25 ngày"))); assert.ok(imp.some(x => x.includes("Vượt hạn dự án"))); assert.ok(imp.some(x => x.includes("Ra mắt")));
  const pimp = changeImpact({ type: "deadline", targetId: "p2", newDue: "2026-12-10" }, items, { today: T });
  assert.ok(pimp.some(x => x.includes("1 việc")));
  assert.throws(() => cleanChange({ targetId: "i1", type: "deadline", newDue: "2027-01-05", reason: "" }, items, { by: "x", seq: 1 }), /lý do/);
  const ch = cleanChange({ targetId: "i1", type: "deadline", newDue: "2027-01-05", reason: "Khách đổi brief" }, items, { by: "x", seq: 1, now: "n" });
  assert.equal(ch.oldDue, "2026-12-11"); assert.equal(ch.status, "pending");
});

test("báo cáo lãnh đạo theo phòng ban", () => {
  const d = deptSummary(portfolio(items, T), items, T);
  assert.equal(d[0].dept, "Marketing"); assert.equal(d[0].risky, 1);
  const k = d.find(x => x.dept === "Kỹ thuật"); assert.equal(k.done30, 1); assert.equal(k.onTimeRate, 100);
});
