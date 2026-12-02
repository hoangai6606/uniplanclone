import test from "node:test";
import assert from "node:assert/strict";
import { normTitle, headingsOf, outlineStatus, itemNo, headingHtml, stepOf, startTip, crossCheck, readyList } from "../src/lib/taskWork.js";
import { packDraft } from "../src/lib/richDoc.js";

test("chuẩn hoá tiêu đề: bỏ số thứ tự, dấu; không cắt nhầm chữ thường", () => {
  assert.equal(normTitle("2.1. Xác định đối thủ cạnh tranh"), "xac dinh doi thu canh tranh");
  assert.equal(normTitle("Chương 2 - Phân tích"), "phan tich");
  assert.equal(normTitle("Ví dụ thực tế"), "vi du thuc te");
  assert.equal(normTitle("III. Kết luận"), "ket luan");
});

test("dàn ý: nhận ra mục đã có trong bài (kể cả khi bài đánh số), đếm từ bên dưới", () => {
  const { text } = packDraft("<h3>1. Mô tả vấn đề</h3><p>Sinh viên khó sắp xếp thời gian học nhóm vì lịch học khác nhau và không có công cụ chung để chia việc rõ ràng, nên hay trễ hạn và dồn việc cho một vài người trong nhóm vào phút cuối.</p><h3>Khách hàng mục tiêu</h3><p>Sinh viên năm nhất.</p>");
  assert.equal(headingsOf(text).length, 2);
  const s = outlineStatus([{ id: "a", title: "Mô tả vấn đề" }, { id: "b", title: "Khách hàng mục tiêu" }, { id: "c", title: "Dấu hiệu cho thấy vấn đề là có thật" }], text);
  assert.deepEqual(s.map(x => x.state), ["done", "started", "missing"]);
  assert.equal(s[0].at, 0);
  assert.equal(s[2].at, -1);
  assert.equal(itemNo(2, 0), "2.1");
  assert.equal(itemNo(0, 2), "3");
  assert.match(headingHtml("2.1", "A <b>"), /<h3>2\.1\. A &lt;b&gt;<\/h3>/);
});

test("bước quy trình theo trạng thái", () => {
  assert.equal(stepOf({ status: "todo" }), 0);
  assert.equal(stepOf({ status: "todo" }, { words: 5 }), 1);
  assert.equal(stepOf({ status: "doing" }, { checkedOk: true }), 2);
  assert.equal(stepOf({ status: "submitted" }), 3);
});

test("gợi ý bắt đầu chỉ ra đúng một việc tiếp theo", () => {
  const outline = [{ title: "Mô tả vấn đề", hint: "Ai đang gặp vấn đề?", state: "missing", words: 0 }];
  assert.match(startTip({ task: { status: "todo" }, outline, words: 0 }), /Bắt đầu với mục “Mô tả vấn đề”/);
  assert.match(startTip({ task: { status: "doing" }, outline, words: 40 }), /chưa có mục/);
  assert.match(startTip({ task: { status: "changes" }, outline, words: 40, lastChange: "Thêm số liệu" }), /Thêm số liệu/);
  assert.match(startTip({ task: { status: "doing" }, outline: [], words: 100, sources: 0 }), /nguồn/);
});

test("đối chiếu dữ liệu nhóm: đúng giá trị, lệch giá trị, chưa dùng, năm số liệu cũ", () => {
  const facts = [
    { name: "Khách hàng mục tiêu", value: "Sinh viên đại học", taskIds: [] },
    { name: "Thị phần", value: "35%", source: "Báo cáo 2025", taskIds: [] },
    { name: "Phạm vi thị trường", value: "TP.HCM", taskIds: ["t1"] }
  ];
  const r = crossCheck({ text: "Khách hàng mục tiêu là sinh viên đại học. Thị phần đạt 20% năm 2022.", taskId: "t1", facts, others: [{ title: "Phần 3", text: "Theo số liệu 2025…" }] });
  assert.deepEqual(r.map(x => x.tone), ["ok", "warn", "info", "warn"]);
  assert.match(r[3].detail, /2022.*2025/);
});

test("tự kiểm tra trước khi nộp", () => {
  const items = readyList({ outline: [{ title: "A", state: "done" }, { title: "B", state: "missing" }], words: 120, sources: 0, criteria: ["Nêu rõ vấn đề"], answeredOf: () => true, pro: true, cross: [{ tone: "warn", title: "X" }] });
  assert.deepEqual(items.map(x => x.ok), [false, true, true, false, false]);
  assert.match(items[0].detail, /B/);
});
