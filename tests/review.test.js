import test from "node:test";
import assert from "node:assert/strict";
import { REVIEW_OFFSETS, reviewDates, nextDue, isDue, dueNodes, questionFor, gradeNode, masteryScore, masteryLabel } from "../src/lib/review.js";

const node = (extra = {}) => ({
  id: "k1", term: "Tỷ lệ chuyển đổi",
  definition: "Tỷ lệ chuyển đổi là phần trăm người truy cập hoàn tất một đơn hàng.",
  createdAt: "2026-11-01", mastery: 0, stage: 0, reviews: [], restartAt: null, ...extra
});

test("lịch ôn đúng 1–3–7–21 ngày tính từ ngày tạo", () => {
  assert.deepEqual(REVIEW_OFFSETS, [1, 3, 7, 21]);
  assert.deepEqual(reviewDates(node()), ["2026-11-02", "2026-11-04", "2026-11-08", "2026-11-22"]);
  assert.deepEqual(reviewDates(node({ createdAt: "" })), []);
});

test("mốc kế tiếp theo số lần đã ôn; hết 4 mốc thì dừng", () => {
  assert.equal(nextDue(node()), "2026-11-02");
  assert.equal(nextDue(node({ stage: 1 })), "2026-11-04");
  assert.equal(nextDue(node({ stage: 3 })), "2026-11-22");
  assert.equal(nextDue(node({ stage: 4 })), null);
});

test("đến hạn đúng ngày và sau ngày; chưa tới thì không", () => {
  assert.equal(isDue(node(), "2026-11-01"), false);
  assert.equal(isDue(node(), "2026-11-02"), true);
  assert.equal(isDue(node(), "2026-11-05"), true);
  assert.equal(isDue(node({ stage: 4 }), "2027-01-01"), false);
});

test("chọn tối đa 2 câu, ưu tiên quá hạn lâu rồi điểm làm chủ thấp", () => {
  const a = node({ id: "a", createdAt: "2026-10-01", mastery: 50 });
  const b = node({ id: "b", createdAt: "2026-11-01", mastery: 10 });
  const c = node({ id: "c", createdAt: "2026-10-20", mastery: 20 });
  const due = dueNodes([a, b, c], "2026-11-10");
  assert.equal(due.length, 2);
  assert.equal(due[0].id, "a");
  assert.equal(due[1].id, "c");
  assert.deepEqual(dueNodes([b], "2026-11-01"), []);
});

test("câu hỏi điền khuyết khi định nghĩa chứa thuật ngữ", () => {
  const q = questionFor(node());
  assert.equal(q.kind, "cloze");
  assert.match(q.question, /_____/);
  assert.doesNotMatch(q.question, /Tỷ lệ chuyển đổi là/);
  assert.equal(q.answer, "Tỷ lệ chuyển đổi");
  assert.match(q.hint, /bài đã duyệt/);
});

test("câu hỏi nhắc lại khi định nghĩa không chứa thuật ngữ", () => {
  const q = questionFor(node({ term: "ROI", definition: "Chỉ số đo mức sinh lời của khoản đầu tư." }));
  assert.equal(q.kind, "recall");
  assert.match(q.question, /“ROI” là gì/);
  assert.equal(questionFor({ term: "", definition: "x" }), null);
});

test("trả lời đúng: cộng điểm, tiến mốc, hẹn mốc kế tiếp", () => {
  const p = gradeNode(node(), true, { today: "2026-11-02", now: "2026-11-02T08:00:00.000Z" });
  assert.equal(p.mastery, 25);
  assert.equal(p.stage, 1);
  assert.equal(p.reviews.length, 1);
  assert.equal(p.nextReviewAt, "2026-11-04");
  assert.equal(p.lastReviewedAt, "2026-11-02");
  assert.equal(p.restartAt, null);

  const again = gradeNode({ ...node(), ...p }, true, { today: "2026-11-04", now: "2026-11-04T08:00:00.000Z" });
  assert.equal(again.mastery, 45);
  assert.equal(again.stage, 2);
  assert.equal(again.nextReviewAt, "2026-11-08");
  assert.equal(gradeNode({ ...node(), stage: 3, mastery: 90 }, true, { today: "2026-11-22" }).nextReviewAt, null);
});

test("trả lời sai: trừ điểm, học lại từ đầu, hẹn ngày mai", () => {
  const p = gradeNode(node({ mastery: 60, stage: 2, reviews: [{ date: "2026-11-04", correct: true }] }), false, { today: "2026-11-08" });
  assert.equal(p.mastery, 45);
  assert.equal(p.stage, 0);
  assert.deepEqual(p.reviews, []);
  assert.equal(p.restartAt, "2026-11-08");
  assert.equal(p.nextReviewAt, "2026-11-09");
  assert.equal(p.history.length, 2);
  assert.equal(gradeNode(node({ mastery: 5 }), false, { today: "2026-11-08" }).mastery, 0);
});

test("điểm làm chủ: chỉ tính khái niệm đã ôn, có nhãn", () => {
  assert.equal(masteryScore([]), 0);
  assert.equal(masteryScore([node(), node({ id: "b", mastery: 80, reviews: [{ correct: true }] })]), 80);
  assert.equal(masteryScore([node({ id: "a", mastery: 40, reviews: [{ correct: true }] }), node({ id: "b", mastery: 60, reviews: [{ correct: true }] })]), 50);
  assert.equal(masteryLabel(0), "Mới bắt đầu");
  assert.equal(masteryLabel(30), "Đang nhớ");
  assert.equal(masteryLabel(60), "Khá vững");
  assert.equal(masteryLabel(90), "Thành thạo");
});
