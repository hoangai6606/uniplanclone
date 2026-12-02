import test from "node:test";
import assert from "node:assert/strict";
import { textToHtml, htmlToText, htmlOf, packDraft, textSig, outlineOf, countWords, renumberCites } from "../src/lib/richDoc.js";

test("text → html: tiêu đề, đậm, danh sách, bảng", () => {
  const h = textToHtml("# 2.1. Xác định đối thủ\nĐoạn **quan trọng** và *nghiêng*.\n\n- Notion\n- Google Classroom\n\n| Đối thủ | Điểm mạnh |\n| --- | --- |\n| Notion | Linh hoạt |");
  assert.match(h, /<h2>2\.1\. Xác định đối thủ<\/h2>/);
  assert.match(h, /<strong>quan trọng<\/strong>/);
  assert.match(h, /<em>nghiêng<\/em>/);
  assert.match(h, /<ul><li>Notion<\/li><li>Google Classroom<\/li><\/ul>/);
  assert.match(h, /<th>Đối thủ<\/th>/);
  assert.match(h, /<td>Linh hoạt<\/td>/);
  assert.doesNotMatch(h, /---/);
});

test("text → html escape mã độc", () => {
  assert.doesNotMatch(textToHtml("<script>alert(1)</script>"), /<script>/);
});

test("html → text giữ cấu trúc cho AI và đếm chữ", () => {
  const t = htmlToText('<h2>2.1. Xác định</h2><p style="text-align:justify">Thị trường <b>EdTech</b> &amp; <i>học tập</i></p><ul><li>Notion</li><li>Teams</li></ul><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><p><img src="data:x"></p>');
  assert.match(t, /^# 2\.1\. Xác định/);
  assert.match(t, /Thị trường \*\*EdTech\*\* & \*học tập\*/);
  assert.match(t, /- Notion\n- Teams/);
  assert.match(t, /\| A \| B \|\n\| --- \| --- \|\n\| 1 \| 2 \|/);
  assert.match(t, /\[Hình ảnh\]/);
});

test("khứ hồi text → html → text không mất nội dung", () => {
  const src = "# Mở đầu\nCâu một **đậm**.\n\n- ý 1\n- ý 2";
  const once = htmlToText(textToHtml(src));
  assert.equal(once, "# Mở đầu\n\nCâu một **đậm**.\n\n- ý 1\n- ý 2");
  assert.equal(htmlToText(textToHtml(once)), once);
});

test("htmlOf: dùng html khi còn khớp, dựng lại khi text bị sửa nơi khác", () => {
  const p = packDraft("<h2>Tiêu đề</h2><p style=\"color:red\">Nội dung</p>");
  assert.equal(htmlOf(p), p.html);
  const edited = { ...p, text: p.text + "\n\nThêm ở Bàn làm bài" };
  assert.match(htmlOf(edited), /Thêm ở Bàn làm bài/);
  assert.equal(htmlOf({ text: "Chỉ có chữ" }), "<p>Chỉ có chữ</p>");
  assert.equal(htmlOf(null), "");
  assert.notEqual(textSig("a"), textSig("b"));
});

test("outline + đếm chữ + đánh lại trích dẫn", () => {
  assert.deepEqual(outlineOf("<h2>2.1 A</h2><p>x</p><h3>2.1.1 <b>B</b></h3>").map(x => [x.level, x.text]), [[2, "2.1 A"], [3, "2.1.1 B"]]);
  assert.equal(countWords("# Tiêu đề\nhai **chữ**"), 4);
  const all = [];
  const idx = s => { let i = all.indexOf(s); if (i < 0) { all.push(s); i = all.length - 1; } return i + 1; };
  const A = { url: "a" }, B = { url: "b" };
  idx(B);
  assert.equal(renumberCites("x [1] y [2] z [9]", [A, B], idx), "x [2] y [1] z [9]");
});
