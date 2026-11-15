import test from "node:test";
import assert from "node:assert/strict";
import { flowPatch, weeklyTrend, projectReport, overdueReport, approvalReport, qualityReport, processReport, reqTransition, reqHandler, median } from "../src/lib/workReport.js";

const T = "2026-11-15"; // Chủ nhật
const I = (o) => ({ kind: "issue", status: "todo", ...o });

test("flowPatch: ghi mốc bắt đầu, gửi duyệt, đếm lần bị trả lại", () => {
  const now = "2026-11-15T10:00:00.000Z";
  assert.deepEqual(flowPatch({ status: "todo" }, { status: "doing" }, now), { status: "doing", startedAt: now });
  assert.deepEqual(flowPatch({ status: "doing", startedAt: "x" }, { status: "doing" }, now), { status: "doing" });
  assert.equal(flowPatch({ status: "doing" }, { status: "review" }, now).submittedAt, now);
  const back = flowPatch({ status: "review", reworkCount: 1, startedAt: "x" }, { status: "doing" }, now);
  assert.equal(back.reworkCount, 2); assert.equal(back.startedAt, undefined);
  assert.equal(flowPatch({ status: "review" }, { status: "done" }, now).reworkCount, undefined);
});

test("weeklyTrend: 8 tuần, tuần cuối chứa hôm nay, tỷ lệ đúng hạn", () => {
  const items = [I({ status: "done", doneAt: "2026-11-12", due: "2026-11-13" }), I({ status: "done", doneAt: "2026-11-14", due: "2026-11-10" }), I({ status: "done", doneAt: "2026-11-05" })];
  const w = weeklyTrend(items, T);
  assert.equal(w.length, 8);
  assert.deepEqual([w[7].a, w[7].b], ["2026-11-09", "2026-11-15"]);
  assert.equal(w[7].done, 2); assert.equal(w[7].onTime, 50);
  assert.equal(w[6].done, 1); assert.equal(w[6].onTime, null);
});

test("projectReport: rủi ro khi có việc quá hạn / bị chặn / vượt hạn dự án", () => {
  const items = [
    { kind: "project", id: "a", name: "A", due: "2026-11-30" }, { kind: "project", id: "b", name: "B" }, { kind: "project", id: "c", name: "C", due: "2026-11-20" },
    I({ projectId: "a", status: "done" }), I({ projectId: "a", due: "2026-11-10" }),
    I({ projectId: "b", status: "done" }),
    I({ projectId: "c", due: "2026-11-25" })
  ];
  const r = Object.fromEntries(projectReport(items, T).map(x => [x.p.id, x]));
  assert.equal(r.a.state, "risk"); assert.equal(r.a.late, 1); assert.equal(r.a.pct, 50);
  assert.equal(r.b.state, "done");
  assert.equal(r.c.state, "risk"); assert.equal(r.c.behind, true);
});

test("overdueReport: nhóm theo người và nguyên nhân", () => {
  const items = [I({ assigneeId: "u1", due: "2026-11-01", blocked: true, blockedReason: "Chờ khách duyệt" }), I({ assigneeId: "u1", due: "2026-11-02", status: "doing" }), I({ assigneeId: "u2", due: "2026-11-30" })];
  const r = overdueReport(items, T);
  assert.equal(r.late.length, 2);
  assert.deepEqual(r.byPerson, [["u1", 2]]);
  assert.ok(r.byReason.some(([k]) => k === "Chờ khách duyệt"));
});

test("approvalReport / qualityReport / processReport", () => {
  const range = ["2026-11-09", "2026-11-15"];
  const now = Date.parse("2026-11-15T12:00:00Z");
  const items = [
    I({ status: "review", submittedAt: "2026-11-14T12:00:00Z" }),
    I({ status: "done", doneAt: "2026-11-12", createdAt: "2026-11-10T00:00:00Z", startedAt: "2026-11-10T10:00:00Z", submittedAt: "2026-11-11T10:00:00Z", approvedAt: "2026-11-12T10:00:00Z", reworkCount: 1 }),
    I({ status: "done", doneAt: "2026-11-13", createdAt: "2026-11-10T00:00:00Z", startedAt: "2026-11-11T00:00:00Z", submittedAt: "2026-11-12T00:00:00Z", approvedAt: "2026-11-12T04:00:00Z" })
  ];
  const a = approvalReport(items, range, now);
  assert.equal(a.waiting.length, 1); assert.equal(Math.round(a.waiting[0].hours), 24); assert.equal(a.medianHours, 14);
  const q = qualityReport(items, range);
  assert.deepEqual([q.done, q.reworked, q.firstPass], [2, 1, 50]);
  const p = processReport(items, range);
  assert.equal(p.steps[0].hours, 17); assert.equal(p.steps[1].hours, 24); assert.equal(p.slowest.label.startsWith("Thực hiện"), true);
  assert.equal(median([]), null);
});

test("yêu cầu công việc: chấp nhận / làm rõ / từ chối cần lý do / gửi lại", () => {
  const req = { status: "new", history: [] };
  assert.equal(reqTransition(req, "accept", { by: "o", issueId: "i1" }).status, "accepted");
  assert.throws(() => reqTransition(req, "reject", { by: "o" }), /lý do/);
  const c = reqTransition(req, "clarify", { by: "o", note: "Thiếu hạn mong muốn" });
  assert.equal(c.status, "clarify"); assert.equal(c.history.length, 1);
  assert.equal(reqTransition({ ...req, ...c }, "resubmit", { by: "u" }).status, "new");
  assert.throws(() => reqTransition({ status: "accepted" }, "accept", { by: "o" }));
  assert.equal(reqHandler({ receiverId: "" }, "owner"), "owner");
  assert.equal(reqHandler({ receiverId: "r" }, "owner"), "r");
});
