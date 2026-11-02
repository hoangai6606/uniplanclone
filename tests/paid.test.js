import test from "node:test";
import assert from "node:assert/strict";
import { splitRequirements, parseQuestionLine, topicMastery } from "../src/lib/paid.js";

test("tách đề bài thành yêu cầu: bỏ ký hiệu đầu dòng, số thứ tự, dòng trống", () => {
  const text = "1. Phân tích khách hàng mục tiêu\n- Có bảng số liệu khảo sát\n\n• Tài liệu tham khảo APA\na) Slide 10–12 trang\nOK\n2) Có kết luận";
  assert.deepEqual(splitRequirements(text), ["Phân tích khách hàng mục tiêu", "Có bảng số liệu khảo sát", "Tài liệu tham khảo APA", "Slide 10–12 trang", "Có kết luận"]);
});

test("đọc câu hỏi nhập nhanh, bỏ dòng thiếu thông tin", () => {
  assert.deepEqual(parseQuestionLine("Chương 3 | Khi giá tăng, lượng cầu… | Tăng | Giảm | Không đổi | B | Luật cầu | Giáo trình tr.45"),
    { topic: "Chương 3", q: "Khi giá tăng, lượng cầu…", options: ["Tăng", "Giảm", "Không đổi"], answer: 1, explain: "Luật cầu", source: "Giáo trình tr.45" });
  assert.equal(parseQuestionLine("Chương 3 | Câu hỏi | Chỉ một đáp án | A"), null, "cần ít nhất 2 đáp án");
  assert.equal(parseQuestionLine("Chương 3 | Câu hỏi | X | Y | D"), null, "đáp án đúng phải nằm trong các lựa chọn");
  assert.equal(parseQuestionLine("không có dấu gạch"), null);
});

test("độ thành thạo theo chủ đề: câu đang sai thì chưa thể là vững", () => {
  const qs = [{ id: "a", topic: "T1" }, { id: "b", topic: "T1" }, { id: "c", topic: "T2" }, { id: "d", topic: "T3" }];
  const stats = { a: { right: 4, wrong: 0, last: "right" }, b: { right: 4, wrong: 1, last: "wrong" }, c: { right: 0, wrong: 2, last: "wrong" } };
  const m = Object.fromEntries(topicMastery(qs, stats).map(t => [t.topic, t]));
  assert.equal(m.T1.level, "mid", "89% nhưng còn 1 câu đang sai");
  assert.equal(m.T2.level, "weak");
  assert.equal(m.T3.level, "new");
  assert.equal(topicMastery(qs, stats)[0].topic, "T2", "chủ đề yếu nhất lên đầu");
});
