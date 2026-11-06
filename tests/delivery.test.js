import test from "node:test";
import assert from "node:assert/strict";
import { reviewNotes, handoverPack, splitFeedback, matchFeedback, compareVersions, mergeParts, finalIssues, isFixTask } from "../src/lib/delivery.js";

const long = "Phân tích hành vi khách hàng của Shopee cho thấy người trẻ thường mua hàng trên điện thoại vào buổi tối. ".repeat(5);
const task = { id: "t", title: "Phân tích hành vi khách hàng", status: "submitted" };

test("không có bản nháp thì nói rõ, không đoán chất lượng", () => {
  assert.equal(reviewNotes(task, null).available, false);
});

test("nhận xét có bằng chứng: chỉ đúng chỗ dang dở, không chấm điểm", () => {
  const r = reviewNotes(task, { text: `${long} Phần số liệu bổ sung sau.`, sources: [] });
  assert.equal(r.available, true);
  assert.equal(r.verdict, "Cần bổ sung");
  assert.ok(r.notes.some(n => /bổ sung sau/.test(n.detail)));
  assert.ok(!/\d+%/.test(JSON.stringify(r)), "không có điểm phần trăm");
  assert.ok(r.notes.some(n => n.label === "Còn ghi chú dang dở"), "nêu vấn đề, không đọc ngược nghĩa");
});

test("bài viết lệch phạm vi được cảnh báo", () => {
  const r = reviewNotes({ ...task, title: "Phân tích đối thủ cạnh tranh" }, { text: "Thời tiết hôm nay rất đẹp và mọi người đều vui vẻ. ".repeat(12) });
  assert.equal(r.notes[0].label, "Đúng phạm vi");
});

test("hồ sơ bàn giao gom đúng dữ liệu đang có và phần còn thiếu", () => {
  const p = handoverPack({
    task: { id: "t", expectedOutput: "Chương 4", checklist: [{ text: "Vẽ biểu đồ", done: false }, { text: "Mở bài", done: true }], handoffs: [] },
    draft: { text: "Đã viết phần giới thiệu về thị trường.", sources: [{ title: "A" }], questions: ["Ngân sách quảng cáo thế nào?"] },
    reqs: [{ taskId: "t", text: "Có bảng số liệu" }, { taskId: "x", text: "Của phần khác" }]
  });
  assert.deepEqual(p.requirements, ["Chương 4", "Có bảng số liệu"]);
  assert.equal(p.empty, false);
  assert.ok(p.missing.includes("Đầu mục chưa xong: Vẽ biểu đồ"));
  assert.ok(p.missing.some(m => m.includes("Ngân sách")));
  assert.ok(p.steps.some(s => s.includes("Dùng lại 1 nguồn")));
});

test("hồ sơ bàn giao nêu ghi chú dang dở trong bản nháp", () => {
  const p = handoverPack({ task: { id: "t" }, draft: { text: "Phần dòng tiền bổ sung sau." } });
  assert.ok(p.missing.some(m => m.includes("bổ sung sau")));
});

test("không có dữ liệu thì không giả vờ khôi phục được", () => {
  const p = handoverPack({ task: { id: "t" } });
  assert.equal(p.empty, true);
  assert.ok(p.missing.includes("Chưa có bản nháp trong ONTA."));
});

test("tách góp ý giữ nguyên chữ gốc", () => {
  assert.deepEqual(splitFeedback("phân tích chưa sâu, nguồn yếu, chương 4 chưa liên kết chương 3"), ["phân tích chưa sâu", "nguồn yếu", "chương 4 chưa liên kết chương 3"]);
  assert.deepEqual(splitFeedback("1. Thiếu kết luận\n- Sai số liệu 1,5 tỷ"), ["Thiếu kết luận", "Sai số liệu 1,5 tỷ"]);
});

test("góp ý tìm đúng phần liên quan, không chắc thì để nhóm trưởng chọn", () => {
  const tasks = [{ id: "a", title: "Chương 3 Thực trạng" }, { id: "b", title: "Chương 4 Giải pháp" }, { id: "f", title: "Sửa theo góp ý: chương 4" }];
  assert.equal(matchFeedback("chương 4 giải pháp chưa rõ", tasks).taskId, "b");
  assert.equal(matchFeedback("lãi suất ngân hàng", tasks), null);
  assert.equal(isFixTask(tasks[2]), true);
});

test("so bản trước/sau theo đoạn", () => {
  assert.deepEqual(compareVersions("A\nB", "A\nC\nD"), { added: 2, removed: 1, changed: true });
  assert.equal(compareVersions("A", "A").changed, false);
});

test("ghép bài: đánh số lại trích dẫn, nguồn trùng gộp một, bài gốc không đổi", () => {
  const s1 = { title: "Báo cáo", url: "https://a.vn" }, s2 = { title: "Khác", url: "https://b.vn" };
  const drafts = { a: { text: "Ý A [1].", sources: [s1] }, b: { text: "Ý B [1], ý C [2].", sources: [s2, s1] } };
  const before = JSON.stringify(drafts);
  const r = mergeParts([{ id: "a" }, { id: "b" }, { id: "c", title: "Chưa có" }], drafts);
  assert.equal(r.parts[0].text, "Ý A [1].");
  assert.equal(r.parts[1].text, "Ý B [2], ý C [1].");
  assert.equal(r.parts[2].text, "");
  assert.equal(r.sources.length, 2);
  assert.equal(JSON.stringify(drafts), before);
});

test("bảng lỗi cuối đếm điều kiểm tra được, không ra điểm", () => {
  const sections = [{ id: "a", title: "Phần A", status: "approved" }, { id: "b", title: "Phần B", status: "doing", handoffs: [{ url: "x" }] }];
  const r = finalIssues({ sections, drafts: {}, reqs: [{ text: "Có khảo sát", status: "missing" }, { text: "Có kết luận", status: "ok" }] });
  assert.equal(r.evidence, "1/2 yêu cầu đã có bằng chứng");
  assert.equal(r.approved, "1/2 phần đã duyệt");
  assert.ok(r.rows.some(x => x.kind === "Yêu cầu chưa có bằng chứng" && x.where === "Có khảo sát"));
  assert.ok(r.rows.some(x => x.kind === "Phần chưa duyệt" && x.where === "Phần B"));
  assert.ok(r.rows.some(x => /link ngoài/.test(x.note)));
  assert.ok(!/\d+%/.test(JSON.stringify(r)));
});
