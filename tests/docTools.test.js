import test from "node:test";
import assert from "node:assert/strict";
import { chunkText, queryTerms, searchLibrary, highlightParts, reviewDocument, applyFixes, findImpacted, factStatus } from "../src/lib/docTools.js";

const docs = [
  { id: "a", title: "Giáo trình Marketing", topic: "Chương 2", text: "Phân khúc thị trường là chia thị trường thành các nhóm khách hàng có nhu cầu giống nhau.\n\nĐịnh vị là tạo chỗ đứng khác biệt của thương hiệu trong tâm trí khách hàng." },
  { id: "b", title: "Ghi chú lớp", topic: "Chương 3", text: "Tháp nhu cầu Maslow có 5 bậc, từ sinh lý tới tự khẳng định." }
];

test("chia đoạn: giữ đoạn ngắn, cắt đoạn quá dài theo câu", () => {
  assert.equal(chunkText("Một.\n\nHai.").length, 2);
  const long = chunkText(Array(40).fill("Đây là một câu khá dài để kiểm tra việc cắt đoạn.").join(" "), 200);
  assert.ok(long.length > 1 && long.every(p => p.length <= 200));
});

test("tìm đúng đoạn, gõ không dấu vẫn ra, có trích dẫn vị trí", () => {
  const r = searchLibrary(docs, "định vị thương hiệu là gì");
  assert.equal(r.found, true);
  assert.equal(r.hits[0].docId, "a");
  assert.equal(r.hits[0].index, 2);
  assert.equal(searchLibrary(docs, "dinh vi thuong hieu").hits[0].index, 2);
  assert.match(searchLibrary(docs, "Maslow có mấy bậc").hits[0].text, /5 bậc/);
});

test("không đủ bằng chứng thì nói không tìm thấy, không đoán", () => {
  assert.equal(searchLibrary(docs, "lãi suất ngân hàng trung ương").found, false);
  assert.equal(searchLibrary(docs, "lãi suất ngân hàng").found, false, "“hàng” trong “khách hàng” không phải bằng chứng");
  assert.equal(searchLibrary([{ id: "x", title: "T", text: "Làm lại bài tập." }], "lãi").found, false, "gõ có dấu thì khớp đúng dấu");
  assert.equal(searchLibrary(docs, "là gì").found, false, "câu chỉ toàn từ phổ biến");
  assert.equal(searchLibrary([], "định vị").found, false);
});

test("lọc theo chủ đề; tô đậm đúng từ khoá dù có dấu", () => {
  assert.equal(searchLibrary(docs, "Maslow", { topic: "Chương 2" }).found, false);
  const on = highlightParts("Định vị thương hiệu", queryTerms("dinh vi")).filter(p => p.on).map(p => p.t);
  assert.deepEqual(on, ["Định", "vị"]);
});

const kinds = text => reviewDocument(text).map(i => i.kind);
const fixAll = text => { const iss = reviewDocument(text); return applyFixes(text, iss, iss.map(i => i.id)); };

test("sửa được: khoảng trắng, dấu câu, viết tắt, lặp từ, viết hoa", () => {
  assert.equal(fixAll("Nhóm  đã khảo sát , kết quả tốt."), "Nhóm đã khảo sát, kết quả tốt.");
  assert.equal(fixAll("Nhóm ko làm dc phần này của của bạn ấy vì thiếu dữ liệu khảo sát thực tế."), "Nhóm không làm được phần này của bạn ấy vì thiếu dữ liệu khảo sát thực tế.");
  assert.equal(fixAll("Kết quả tốt. nhóm tiếp tục làm phần sau."), "Kết quả tốt. Nhóm tiếp tục làm phần sau.");
  assert.equal(fixAll("Doanh thu tăng,chi phí giảm."), "Doanh thu tăng, chi phí giảm.");
});

test("không đụng vào thứ đúng: số thập phân, từ láy, tên miền, tiêu đề", () => {
  assert.deepEqual(kinds("Tỷ lệ tăng 3.5 lần, đạt 1,2 tỷ đồng."), []);
  assert.deepEqual(kinds("Giá tăng dần dần qua các năm."), []);
  assert.deepEqual(kinds("Xem chi tiết tại shop.example.com nhé."), []);
  assert.deepEqual(kinds("chương 2: thực trạng"), [], "tiêu đề ngắn không bắt buộc viết hoa hay dấu kết câu");
  assert.deepEqual(kinds("Theo TS. nguyễn, thị trường đang tăng trưởng tốt."), []);
});

test("chỉ gợi ý, không tự sửa: câu dài, văn nói, thiếu dấu đóng, câu trùng", () => {
  const long = `Nhóm ${Array(50).fill("khảo").join(" khách ")} xong.`;
  assert.ok(reviewDocument(long).some(i => i.kind === "long" && i.fix === null));
  assert.ok(reviewDocument("Sản phẩm kiểu như là tốt hơn đối thủ.").some(i => i.kind === "spoken" && i.fix === null));
  assert.ok(reviewDocument("Kết quả (xem bảng 1 đạt yêu cầu.").some(i => i.kind === "bracket"));
  const dup = "Thị trường thương mại điện tử tăng trưởng rất nhanh. Khách hàng thích mua online. Thị trường thương mại điện tử tăng trưởng rất nhanh.";
  assert.equal(reviewDocument(dup).filter(i => i.kind === "duplicate").length, 1);
});

test("chỉ áp đề xuất được chấp nhận, bản gốc giữ nguyên, các đề xuất không chồng nhau", () => {
  const text = "Nhóm ko  làm dc.";
  const iss = reviewDocument(text);
  const first = iss.find(i => i.original === "ko");
  assert.equal(applyFixes(text, iss, [first.id]), "Nhóm không  làm dc.");
  assert.equal(text, "Nhóm ko  làm dc.");
  const fix = reviewDocument("A  , b ,  c là các nhóm khách hàng được phân tích trong báo cáo này.").filter(i => i.fix !== null).sort((a, b) => a.start - b.start);
  for (let i = 1; i < fix.length; i++) assert.ok(fix[i].start >= fix[i - 1].end);
});

test("số liệu đổi: tìm đúng việc còn số cũ, ghi rõ vì sao; không khớp nhầm số dài hơn", () => {
  const fact = { taskIds: ["t1"] };
  const tasks = [
    { id: "t1", title: "Phân tích thị trường" },
    { id: "t2", title: "Kế hoạch tài chính", description: "Dựa trên quy mô 1.200 tỷ" },
    { id: "t3", title: "Slide", handoffs: [{ note: "Đã dùng số 1.200 tỷ" }] },
    { id: "t4", title: "Khảo sát", description: "Chi phí 21.200 tỷ" },
    { id: "t5", title: "Tạm gác", description: "1.200 tỷ", deferred: true }
  ];
  const r = findImpacted({ fact, oldValue: "1.200 tỷ", tasks, docs: [{ id: "d", title: "Báo cáo", text: "Quy mô 1.200 tỷ đồng." }, { id: "e", title: "Khác", text: "Không liên quan" }] });
  assert.deepEqual(r.tasks.map(x => x.task.id), ["t1", "t2", "t3"]);
  assert.deepEqual(r.tasks[0].where, ["đã gắn với số liệu này"]);
  assert.deepEqual(r.docs.map(d => d.docId), ["d"]);
});

test("tình trạng số liệu: còn việc cập nhật mở là chưa sạch; việc đã xoá không tính", () => {
  const isDone = t => t.status === "approved";
  const fact = { updates: [{ taskId: "a" }, { taskId: "b" }, { taskId: "gone" }] };
  assert.equal(factStatus(fact, [{ id: "a", status: "todo" }, { id: "b", status: "approved" }], isDone).pending.length, 1);
  assert.equal(factStatus(fact, [{ id: "a", status: "approved" }, { id: "b", status: "approved" }], isDone).clean, true);
});
