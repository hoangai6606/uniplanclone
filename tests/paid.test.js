import test from "node:test";
import assert from "node:assert/strict";
import { splitRequirements, parseQuestionLine, topicMastery, clozeFromNotes, readinessChecks } from "../src/lib/paid.js";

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

test("tạo câu hỏi điền khuyết từ ghi chú có đánh dấu từ khoá", () => {
  const notes = "STP gồm **phân khúc**, chọn thị trường mục tiêu và **định vị**. Luật cầu: khi giá tăng thì lượng cầu **giảm**.\nKhông có từ khoá ở dòng này.";
  const qs = clozeFromNotes(notes, "Chương 2", "Giáo trình tr.40", () => 0.5);
  assert.equal(qs.length, 3);
  for (const q of qs) {
    assert.ok(q.q.includes("_____"));
    assert.ok(!q.q.includes("**"));
    assert.equal(new Set(q.options).size, q.options.length, "không trùng đáp án");
    assert.ok(q.options[q.answer]);
    assert.equal(q.topic, "Chương 2");
  }
  assert.equal(qs[2].options[qs[2].answer], "giảm");
  assert.match(qs[2].explain, /lượng cầu giảm/);
  assert.deepEqual(clozeFromNotes("Chỉ có **một** từ khoá.", "T"), [], "cần ít nhất 2 từ khoá để có đáp án nhiễu");
});

test("kiểm tra sẵn sàng nộp: chỉ sẵn sàng khi mọi mục đều ổn", () => {
  const t = (id, extra) => ({ id, title: id, assigneeId: "a", status: "approved", handoffs: [{ url: "https://x" }], ...extra });
  const name = id => ({ a: "Ánh", b: "Bình" }[id] || id);
  const good = readinessChecks({ tasks: [t("p1"), t("p2")], reqs: [{ text: "R1", status: "ok" }], shares: [{ name: "Ánh", share: 100, total: 2 }], memberName: name, daysLeft: 3 });
  assert.equal(good.ready, true);
  assert.equal(good.score, undefined, "không có điểm phần trăm");
  const bad = readinessChecks({
    tasks: [t("p1"), t("p2", { status: "submitted", handoffs: [] }), t("Bổ sung: R2", { status: "todo", assigneeId: "b" }), t("p3", { deferred: true, status: "todo" })],
    reqs: [{ text: "R1", status: "ok" }, { text: "R2", status: "missing" }],
    shares: [{ name: "Ánh", share: 100, total: 2 }, { name: "Bình", share: 0, total: 1 }], memberName: name, daysLeft: 2
  });
  const by = Object.fromEntries(bad.checks.map(c => [c.id, c]));
  assert.equal(bad.ready, false);
  assert.equal(by.approved.detail, "1/2 phần đã duyệt", "việc bổ sung và việc tạm gác không tính là phần chính");
  assert.deepEqual(by.evidence.items, ["p2 – Ánh"]);
  assert.equal(by.requirements.level, "bad");
  assert.equal(by.fixes.level, "bad");
  assert.deepEqual(by.contribution.items, ["Bình"]);
});

test("Phản hồi #5: không có nhãn 'Sẵn sàng nộp' tuyệt đối – 3 nhóm kết quả, mục con người phải tự xác nhận", async () => {
  const { readinessOutcome, HUMAN_CHECKS } = await import("../src/lib/paid.js");
  const r = { checks: [{ id: "a", level: "ok" }, { id: "b", level: "ok" }, { id: "c", level: "bad" }] };
  const o = readinessOutcome(r, {});
  assert.equal(o.checked, "2/3");
  assert.equal(o.status, "Chưa hoàn tất kiểm tra trước khi nộp");
  const allOk = { checks: [{ id: "a", level: "ok" }] };
  assert.match(readinessOutcome(allOk, {}).status, /còn 5 mục nhóm cần tự xác nhận/);
  const conf = Object.fromEntries(HUMAN_CHECKS.map(h => [h.id, { at: "x" }]));
  assert.match(readinessOutcome(allOk, conf).status, /không bảo đảm điểm/);
});
