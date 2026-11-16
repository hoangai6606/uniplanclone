import test from "node:test";
import assert from "node:assert/strict";
import { rescueEntries, memberSummary, disputesOf, rescueMetrics, creditReportHtml } from "../src/lib/rescueCredit.js";

// Ví dụ đúng đặc tả: An khởi tạo bản nháp, Bình tiếp nhận + nộp, Chi duyệt
const cured = {
  id: "t1", title: "Phân tích hành vi khách hàng", assigneeId: "B", status: "approved",
  handovers: [{ from: "A", to: "B", by: "C", at: "2026-11-10T00:00:00Z", done: "Xong mục 3.1", missing: "Mục 3.2" }],
  handoffs: [{ by: "B", at: "2026-11-12T00:00:00Z", url: "https://docs.google.com/x" }],
  reviews: [{ decision: "approved", by: "C", at: "2026-11-13T00:00:00Z" }],
  rescue: { caseNo: 1, state: "resolved", result: "verified", before: { words: 620, submissions: 0 }, after: { words: 1250, submissions: 1 }, openedAt: "2026-11-09T00:00:00Z", respondBy: "2026-11-10T00:00:00Z", respondedAt: "2026-11-09T05:00:00Z", submittedAt: "2026-11-12T00:00:00Z" }
};
const noEvidence = { id: "t2", title: "Phụ lục", assigneeId: "D", status: "doing", rescue: { caseNo: 2, state: "coord", before: { words: 0, submissions: 0 }, openedAt: "2026-11-14T00:00:00Z" } };

test("nhật ký đóng góp: khởi tạo / tiếp nhận / nộp / duyệt – có minh chứng", () => {
  const e = rescueEntries([cured, noEvidence]);
  const of = (uid, role) => e.find(x => x.uid === uid && x.role === role);
  assert.match(of("A", "start").evidence, /620 chữ/); assert.equal(of("A", "start").verified, true);
  assert.equal(of("B", "takeover").verified, true); assert.match(of("B", "takeover").evidence, /Mục 3.2/);
  assert.match(of("B", "submit").evidence, /1\.250 chữ/);
  assert.equal(of("C", "review").label, "Kiểm tra và duyệt");
  // Không có minh chứng → "Chưa đủ minh chứng", không phải nhãn tiêu cực
  assert.equal(of("D", "none").label, "Chưa đủ minh chứng"); assert.equal(of("D", "none").verified, false);
  const sum = memberSummary(e, [{ id: "A", name: "An" }, { id: "B", name: "Bình" }, { id: "C", name: "Chi" }, { id: "D", name: "Dũng" }, { id: "E", name: "Em" }]);
  assert.equal(sum.length, 4); assert.equal(sum.find(s => s.id === "D").onlyNone, true);
});

test("phản hồi ghi công và chỉ số hiệu quả", () => {
  const t = { ...noEvidence, comments: [{ kind: "credit", text: "Mình đã gửi bản nháp qua Zalo", by: "D", status: "open" }, { text: "bình thường" }] };
  assert.equal(disputesOf([t]).length, 1);
  const m = rescueMetrics([cured, noEvidence]);
  assert.equal(m.cases, 2); assert.equal(m.verified, 1); assert.equal(m.open, 1); assert.equal(m.successRate, 100);
  assert.equal(m.toSupportH, 5); assert.equal(m.onTimeResponse, 100); assert.equal(m.handoverAccepted, 1);
});

test("báo cáo Word: đủ 5 phần, ghi chú không chấm điểm, thoát ký tự", () => {
  const html = creditReportHtml({ project: { name: "Nhóm <A>", leaderId: "C" }, tasks: [cured], name: id => ({ A: "An", B: "Bình", C: "Chi" }[id] || id), today: "2026-11-15" });
  ["Công việc được giao", "Lịch sử bàn giao", "Đóng góp trong cứu tiến độ", "tranh chấp", "Hiệu quả cứu tiến độ", "không tự chấm điểm"].forEach(k => assert.ok(html.includes(k), k));
  assert.ok(html.includes("Nhóm &lt;A&gt;"));
});
