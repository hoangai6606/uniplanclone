import test from "node:test";
import assert from "node:assert/strict";
import { reviewPart, answered, insertAt } from "../src/lib/workDesk.js";

const long = "Khách hàng của Shopee chủ yếu là người trẻ sống ở đô thị và thường mua hàng trên điện thoại. ".repeat(6);
const failing = (r, level) => r.checks.filter(c => !c.ok && c.level === level).map(c => c.label);

test("bài trống hoặc quá ngắn: Cần bổ sung", () => {
  assert.equal(reviewPart({ text: "" }).verdict, "need");
  assert.equal(reviewPart({ text: "Vài dòng ngắn." }).verdict, "need");
});

test("đủ nội dung, có nguồn đã dùng: Sẵn sàng gửi duyệt", () => {
  const r = reviewPart({ text: `${long} Tỷ lệ mua lại đạt 40% [1].`, sources: [{ title: "Báo cáo", url: "https://x.vn" }] });
  assert.equal(r.verdict, "ready");
  assert.equal(failing(r, "check").length, 0);
});

test("còn ghi chú dang dở hoặc đầu mục chưa xong: Cần bổ sung, nêu đúng chỗ", () => {
  const r = reviewPart({ text: `${long} Phần số liệu bổ sung sau.`, checklist: [{ text: "Vẽ biểu đồ", done: false }, { text: "Mở bài", done: true }] });
  assert.equal(r.verdict, "need");
  assert.match(r.checks.find(c => c.label.startsWith("Không còn ghi chú")).detail, /bổ sung sau/);
  assert.match(r.checks.find(c => c.label.startsWith("Hoàn thành")).detail, /Vẽ biểu đồ/);
  assert.doesNotMatch(r.checks.find(c => c.label.startsWith("Hoàn thành")).detail, /Mở bài/);
});

test("câu hỏi chưa được trả lời thì chỉ ra đúng câu đó", () => {
  const r = reviewPart({ text: long, questions: ["Khách hàng mua trên thiết bị nào?", "Chính sách hoàn tiền của đối thủ ra sao?"] });
  assert.equal(r.verdict, "need");
  const d = r.checks.find(c => c.label.startsWith("Trả lời")).detail;
  assert.match(d, /hoàn tiền/);
  assert.doesNotMatch(d, /thiết bị/);
});

test("số liệu không nguồn, trích dẫn sai số: Cần người kiểm tra, không tự kết luận sai", () => {
  assert.equal(reviewPart({ text: `${long} Thị trường đạt 1.200 tỷ đồng.` }).verdict, "check");
  const r = reviewPart({ text: `${long} Thị trường đạt 1.200 tỷ đồng [3].`, sources: [{ title: "A", url: "x" }] });
  assert.equal(r.verdict, "check");
  assert.match(r.checks.find(c => c.label.startsWith("Trích dẫn")).detail, /số 3/);
});

test("đoạn trích nhiều câu có số, trích dẫn ở cuối đoạn vẫn tính là có nguồn", () => {
  const r = reviewPart({ text: `${long} Tỷ lệ đạt 2,5% ở sinh viên. Chi phí 15 triệu đồng mỗi tháng. [1]`, sources: [{ title: "A", url: "x" }] });
  assert.equal(r.verdict, "ready");
  assert.equal(reviewPart({ text: `Tỷ lệ đạt 2,5%. ${long} Kết luận [1]`, sources: [{ title: "A", url: "x" }] }).verdict, "check", "số ở xa trích dẫn thì vẫn phải xem");
});

test("nguồn thiếu đường dẫn phải được kiểm tra, trừ nguồn lấy từ Thư viện nhóm", () => {
  assert.deepEqual(failing(reviewPart({ text: `${long} A [1].`, sources: [{ title: "A" }] }), "check"), ["Nguồn mở lại được"]);
  assert.deepEqual(failing(reviewPart({ text: `${long} A [1].`, sources: [{ title: "A", libraryDocId: "d" }] }), "check"), []);
});

test("lỗi trình bày chỉ là ghi chú, không chặn gửi duyệt", () => {
  const r = reviewPart({ text: `${long} Nhóm ko  làm thêm.` });
  assert.equal(r.verdict, "ready");
});

test("nhận biết câu trả lời, gõ không dấu vẫn khớp", () => {
  assert.equal(answered("Thiết bị mua hàng", "khach hang dung thiet bi di dong"), false, "câu hỏi có dấu thì so đúng dấu");
  assert.equal(answered("thiet bi mua hang", "Khách hàng dùng thiết bị di động để mua"), true);
  assert.equal(answered("là gì", "bất kỳ"), true, "câu không có từ khoá thì không chặn");
});

test("chèn trích dẫn đúng vị trí con trỏ", () => {
  assert.deepEqual(insertAt("Mở bài.", 7, "Trích [1]"), { text: "Mở bài. Trích [1]", cursor: 17 });
  assert.equal(insertAt("Ab", null, "c").text, "Ab c");
  assert.equal(insertAt("", 0, "c").text, "c");
});
