import test from "node:test";
import assert from "node:assert/strict";
import { evidenceOf, earlySignals, windowOf, forecastConfidence, projectSignals, wordsOf, sprintSuggestion } from "../src/lib/evidence.js";

const T = "2026-11-20";
const P = { id: "p", rescueCfg: {} };
const task = o => ({ id: "t", status: "todo", createdAt: "2026-11-10T08:00:00Z", dueDate: "2026-11-30", ...o });

test("4 mức kết luận trung tính theo minh chứng", () => {
  assert.equal(evidenceOf(task(), null, T).label, "Chưa ghi nhận đầu ra");
  assert.equal(evidenceOf(task(), { text: "một hai ba", updatedAt: "2026-11-19T10:00:00Z" }, T).label, "Có bản nháp, cần kiểm tra");
  assert.equal(evidenceOf(task({ status: "changes", handoffs: [{ at: "2026-11-18T00:00:00Z" }] }), null, T).label, "Có kết quả nhưng chưa đạt");
  assert.equal(evidenceOf(task({ status: "approved" }), null, T).label, "Đã xác minh hoàn thành");
  assert.equal(evidenceOf(task({ status: "submitted", handoffs: [{ at: "2026-11-19T00:00:00Z" }] }), null, T).label, "Đã nộp, chờ duyệt");
});

test("dòng minh chứng: số chữ, chưa gửi duyệt, lần sửa, nguồn, liên kết ngoài", () => {
  const ev = evidenceOf(task(), { text: "a ".repeat(620), updatedAt: "2026-11-17T09:00:00Z" }, T);
  const t = ev.lines.map(l => l.text);
  assert.ok(t.includes("Có bản nháp 620 chữ, chưa gửi duyệt"));
  assert.ok(t.includes("Cập nhật gần nhất: 3 ngày trước"));
  assert.ok(t.includes("Nguồn tham khảo: chưa có minh chứng"));
  const ev2 = evidenceOf(task({ status: "submitted", handoffs: [{ at: "2026-11-19T00:00:00Z", url: "https://docs.google.com/x" }] }), { sources: [{}, {}] }, T);
  assert.ok(ev2.exec.outside); assert.ok(ev2.lines.some(l => /liên kết ngoài ONTA/.test(l.text)));
  assert.equal(wordsOf("  xin   chào bạn "), 3);
});

test("mốc 30% → hỏi riêng thành viên; 60% → báo nhóm trưởng", () => {
  // giao 10/11, hạn 30/11 (20 ngày): 20/11 là 50%
  const s30 = earlySignals(task(), evidenceOf(task(), null, T), P, T);
  assert.deepEqual(s30.map(s => [s.code, s.to]), [["early", "member"]]);
  const s60 = earlySignals(task(), evidenceOf(task(), { text: "x y" }, "2026-11-23"), P, "2026-11-23");
  assert.equal(s60[0].code, "mid"); assert.equal(s60[0].to, "leader");
});

test("đã nộp chờ duyệt: nhắc người duyệt, không nhắc người nộp", () => {
  const t = task({ status: "submitted", handoffs: [{ at: "2026-11-18T00:00:00Z" }] });
  const s = earlySignals(t, evidenceOf(t, null, T), P, T);
  assert.equal(s.length, 1); assert.equal(s[0].to, "reviewer"); assert.equal(s[0].code, "review_wait");
});

test("quá hạn → nguy cấp; còn ≤3 ngày → gợi ý nước rút; đã duyệt → không cảnh báo", () => {
  assert.equal(earlySignals(task({ dueDate: "2026-11-18" }), evidenceOf(task(), null, T), P, T)[0].level, "critical");
  const soon = earlySignals(task({ dueDate: "2026-11-22" }), evidenceOf(task(), null, T), P, T)[0];
  assert.equal(soon.code, "due_soon"); assert.equal(soon.level, "high"); assert.match(soon.why, /chưa ghi nhận bắt đầu/);
  assert.deepEqual(sprintSuggestion({ deadline: "2026-11-22" }, [task({ dueDate: "2026-11-22" }), task({ id: "x", dueDate: "2026-11-21" })], T), { days: 2, count: 2, byDeadline: true });
  assert.equal(sprintSuggestion({ deadline: "2026-12-30" }, [task()], T), null);
  const ck = evidenceOf(task({ status: "doing", checkins: [{ at: "2026-11-19T00:00:00Z", pct: 40 }] }), null, T);
  assert.equal(ck.label, "Đã bắt đầu, chưa có đầu ra"); assert.ok(ck.lines.some(l => /Tự báo tiến độ 1 lần/.test(l.text)));
  const ok = task({ status: "approved" });
  assert.equal(earlySignals(ok, evidenceOf(ok, null, T), P, T).length, 0);
});

test("không hoạt động: mốc rút ngắn cho việc ngắn, cấu hình được", () => {
  const short = task({ createdAt: "2026-11-17T00:00:00Z", dueDate: "2026-11-23", status: "doing" }); // 6 ngày → mốc 2
  const ev = evidenceOf(short, { text: "abc", updatedAt: "2026-11-18T00:00:00Z" }, T);
  assert.ok(earlySignals(short, ev, P, T).some(s => s.code === "idle"));
  const long = task({ status: "doing" }); // 20 ngày
  const ev3 = evidenceOf(long, { text: "abc", updatedAt: "2026-11-17T00:00:00Z" }, T); // 3 ngày không sửa
  assert.ok(earlySignals(long, ev3, P, T).some(s => s.code === "idle"));
  assert.ok(!earlySignals(long, ev3, { rescueCfg: { idle: 5 } }, T).some(s => s.code === "idle"));
  assert.deepEqual(windowOf(task(), T), { start: "2026-11-10", total: 20, elapsed: 10, frac: 0.5, left: 10 });
});

test("độ tin cậy dự báo", () => {
  const tasks = [task({ id: "a" }), task({ id: "b" }), task({ id: "c", status: "approved" })];
  assert.equal(forecastConfidence({ onTrack: true }, tasks, {}, T).kind, "missing");
  assert.equal(forecastConfidence({ onTrack: true }, tasks, { a: { text: "x" }, b: { text: "y" } }, T).kind, "enough");
  assert.equal(forecastConfidence({ onTrack: false }, tasks, {}, T).kind, "high_risk");
  assert.equal(projectSignals(P, tasks, {}, T).length, 2);
});
