import test from "node:test";
import assert from "node:assert/strict";
import { suggestOutline, draftFrame, summarize, selfCheck, coverage, handoverBrief, answer, topicOf, overlap } from "../src/lib/assistant.js";

const project = { deadline: "2026-11-20" };
const T = (id, title, assigneeId, status, dueDate) => ({ taskId: id, title, task: { id, title, assigneeId, status, dueDate } });
const sections = [T("a", "Lời mở đầu", "minh", "approved", "2026-11-10"), T("b", "Chương 2. Thực trạng logistics", "an", "doing", "2026-11-12"), T("c", "Kết luận", "hoa", "todo", "2026-11-18")];
const drafts = { b: { text: "Logistics giúp doanh nghiệp thương mại điện tử giao hàng nhanh hơn. Chi phí vận chuyển chiếm phần lớn chi phí bán hàng trực tuyến. Nhiều doanh nghiệp đang đầu tư kho bãi tự động để giảm thời gian xử lý đơn. Hạn chế lớn là giao hàng chặng cuối còn chậm ở nông thôn." } };
const ctx = { project, sections, drafts, me: "an", today: "2026-11-15", nameOf: id => ({ minh: "Minh", an: "An", hoa: "Hoa" })[id], requirements: [{ text: "Phân tích thực trạng logistics trong thương mại điện tử" }, { text: "Đề xuất giải pháp cho giao hàng chặng cuối" }] };

test("dàn ý bám đề tài và loại phần, kèm yêu cầu liên quan", () => {
  assert.equal(topicOf("Tiểu luận: Vai trò của logistics"), "Vai trò của logistics");
  const o = suggestOutline({ docTitle: "Tiểu luận: Vai trò của logistics trong TMĐT", sectionTitle: "Chương 2. Thực trạng logistics", requirements: ctx.requirements });
  assert.ok(o.points.some(p => p.includes("Vai trò của logistics trong TMĐT")));
  assert.ok(o.points.some(p => p.startsWith("Đáp ứng yêu cầu đề bài: Phân tích thực trạng")));
  assert.ok(!o.points.some(p => p.includes("chặng cuối")));   // yêu cầu không liên quan phần này thì không chèn
});

test("khung bản nháp KHÔNG bịa nguồn: không có nguồn phù hợp thì để chỗ trống", () => {
  const none = draftFrame({ points: ["Khái niệm logistics"], sources: [] });
  assert.equal(none.covered, 0);
  assert.doesNotMatch(none.text, /Theo /);
  const src = [{ title: "Báo cáo TMĐT Việt Nam 2024", origin: "Bộ Công Thương, 2024", excerpt: "Logistics chiếm khoảng 20% chi phí của doanh nghiệp thương mại điện tử." }];
  const f = draftFrame({ points: ["Chi phí logistics trong thương mại điện tử", "Văn hoá ẩm thực"], sources: src });
  assert.equal(f.covered, 1);
  assert.match(f.text, /Theo Bộ Công Thương, 2024, “Logistics chiếm khoảng 20%/);
  assert.deepEqual(f.missing, ["Văn hoá ẩm thực"]);           // ý không liên quan nguồn thì không gán bừa
});

test("tóm tắt chỉ lấy câu có trong bài", () => {
  const s = summarize(drafts.b.text, 2);
  assert.equal(s.length, 2);
  s.forEach(x => assert.ok(drafts.b.text.includes(x)));
});

test("tự kiểm tra và đối chiếu yêu cầu", () => {
  const c = selfCheck({ text: drafts.b.text, points: ["Hạn chế, tồn tại"], requirements: ctx.requirements, sources: [{ title: "x" }], minWords: 150 });
  assert.equal(c.items.find(i => i.label.startsWith("Độ dài")).ok, false);
  assert.equal(c.items.find(i => i.label === "Có trích dẫn").ok, false);
  const cov = coverage(ctx.requirements, sections, drafts);
  assert.equal(cov[0].section.taskId, "b");
  assert.notEqual(cov[0].status, "missing");
  assert.equal(cov[1].status === "ok", false);
  const h = handoverBrief({ task: sections[1].task, draft: drafts.b, points: ["Hạn chế, tồn tại", "Giải pháp cho kho bãi miền núi"] });
  assert.match(h.done, /chữ/); assert.match(h.missing, /Giải pháp cho kho bãi miền núi/);
});

test("Hỏi ONTA trả lời đúng câu hỏi từ dữ liệu thật", () => {
  assert.match(answer("Phần nào chưa xong?", ctx).text, /Đã duyệt 1\/3/);
  assert.match(answer("Ai đang trễ hạn?", ctx).text, /Chương 2. Thực trạng logistics – An/);
  assert.match(answer("Hạn nộp bài là khi nào?", ctx).text, /20\/11\/2026/);
  assert.match(answer("Phần của tôi là gì?", ctx).text, /Chương 2/);
  assert.match(answer("Ai viết phần Kết luận?", ctx).text, /Hoa/);
  assert.match(answer("Tóm tắt phần thực trạng", ctx).text, /Logistics|Chi phí|Hạn chế/);
  assert.match(answer("Bài còn thiếu yêu cầu nào?", ctx).text, /chặng cuối/);
  assert.match(answer("Làm sao để xuất Word?", ctx).text, /Xuất file/);
});

test("câu hỏi ngoài phạm vi: nói không hiểu, không bịa", () => {
  for (const q of ["Thời tiết hôm nay thế nào?", "Cách nấu phở bò", "Bitcoin giá bao nhiêu"]) {
    const a = answer(q, ctx);
    assert.equal(a.kind, "unknown", q);
    assert.match(a.text, /chưa hiểu|chỉ trả lời/);
  }
  assert.ok(overlap("logistics", "Logistics giúp") > 0);
});

test("giữ dấu tiếng Việt khi so: 'trạng' không khớp 'trang'", () => {
  assert.equal(overlap("Thực trạng", "Slide thuyết trình 12–15 trang"), 0);
  assert.equal(overlap("thuc trang logistics", "Chương 2. Thực trạng logistics"), 1); // gõ không dấu vẫn tìm được
  const o = suggestOutline({ docTitle: "Tiểu luận: Logistics", sectionTitle: "Chương 2. Thực trạng", requirements: [{ text: "Slide thuyết trình 12–15 trang" }] });
  assert.ok(!o.points.some(p => p.includes("Slide")));
});
