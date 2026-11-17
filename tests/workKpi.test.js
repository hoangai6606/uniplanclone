import test from "node:test";
import assert from "node:assert/strict";
import { workKpis, median } from "../src/lib/workKpi.js";

const R = ["2026-12-01", "2026-12-31"];
const items = [
  // T1: nộp đúng hạn, bị sửa 1 lần, duyệt TRỄ hạn
  { id: "t1", kind: "issue", status: "done", due: "2026-12-05", createdAt: "2026-12-01T08:00:00Z", startedAt: "2026-12-01T10:00:00Z", approvedAt: "2026-12-07T10:00:00Z", doneAt: "2026-12-07" },
  { id: "d1", kind: "deliverable", issueId: "t1", v: 1, at: "2026-12-04T10:00:00Z" },
  { id: "a1", kind: "approval", issueId: "t1", deliverableId: "d1", v: 1, level: 0, levels: 1, decision: "changes", comment: "Sửa màu", at: "2026-12-04T14:00:00Z" },
  { id: "d2", kind: "deliverable", issueId: "t1", v: 2, at: "2026-12-06T10:00:00Z" },
  { id: "a2", kind: "approval", issueId: "t1", deliverableId: "d2", v: 2, level: 0, levels: 1, decision: "approved", at: "2026-12-07T10:00:00Z" },
  // T2: việc nhanh xong đúng hạn, từng bị chặn 10 giờ
  { id: "t2", kind: "issue", status: "done", due: "2026-12-10", createdAt: "2026-12-08T00:00:00Z", doneAt: "2026-12-09", blockLog: [{ from: "2026-12-08T02:00:00Z", to: "2026-12-08T12:00:00Z" }] },
  // Yêu cầu: chấp nhận sau 4 giờ
  { id: "r1", kind: "request", createdAt: "2026-12-02T08:00:00Z", history: [{ action: "create", at: "2026-12-02T08:00:00Z" }, { action: "accept", at: "2026-12-02T12:00:00Z" }] }
];

test("7 KPI có định nghĩa, công thức, nguồn, số mẫu và bản ghi gốc", () => {
  const k = Object.fromEntries(workKpis(items, R, Date.parse("2026-12-20T00:00:00Z")).map(x => [x.id, x]));
  assert.equal(Object.keys(k).length, 7);
  for (const x of Object.values(k)) { assert.ok(x.def && x.formula && x.source); assert.equal(x.rows.length, x.n); }
  assert.equal(k.acceptance.value, 4);
  assert.equal(k.submitOnTime.value, 100);   // nộp V1 trước hạn
  assert.equal(k.approvedOnTime.value, 50);  // T1 duyệt trễ, T2 đúng hạn → khác "nộp đúng hạn"
  assert.equal(k.turnaround.value, 14);      // V1 chờ 4 giờ, V2 chờ 24 giờ → trung vị 14
  assert.equal(k.rework.value, 50);
  assert.equal(k.blocked.value, 10);
});

test("không có dữ liệu thì trả null, không đoán", () => {
  const k = workKpis([], R);
  assert.ok(k.every(x => x.value === null && x.n === 0));
  assert.equal(median([]), null);
});

test("duyệt nhiều cấp: cấp 2 tính từ lúc cấp 1 duyệt", () => {
  const it = [
    { id: "t", kind: "issue", status: "review" },
    { id: "d", kind: "deliverable", issueId: "t", v: 1, at: "2026-12-02T10:00:00Z" },
    { id: "x", kind: "approval", issueId: "t", deliverableId: "d", v: 1, level: 0, levels: 2, decision: "approved", at: "2026-12-02T12:00:00Z" },
    { id: "y", kind: "approval", issueId: "t", deliverableId: "d", v: 1, level: 1, levels: 2, decision: "approved", at: "2026-12-02T18:00:00Z" }
  ];
  const t = workKpis(it, R).find(x => x.id === "turnaround");
  assert.deepEqual(t.rows.map(r => r.hours).sort((a, b) => a - b), [2, 6]);
});

test("kỳ đo theo ngày địa phương, không theo ngày UTC", async () => {
  const { localDay } = await import("../src/lib/workTask.js");
  const d = new Date(2026, 11, 3, 6, 30); // 06:30 sáng ngày 03/12 giờ máy
  assert.equal(localDay(d.toISOString()), "2026-12-03");
  assert.equal(localDay("2026-12-03"), "2026-12-03");
});
