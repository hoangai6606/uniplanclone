import test from "node:test";
import assert from "node:assert/strict";
import { buildContext, normalize, parseJson, suggestionsOf, resultText, demoResult, SCHEMAS } from "../src/lib/aiStudio.js";

test("ngữ cảnh gửi AI: có đề tài, phần, yêu cầu, nội dung – không có tên / email thành viên", () => {
  const ctx = buildContext({ project: { name: "Khởi nghiệp số", course: "KNS", members: { u1: { name: "Nguyễn Văn A", email: "a@x.vn" } } }, task: { title: "Phân tích thị trường", assigneeId: "u1" }, parts: [{ title: "Giới thiệu", status: "đã duyệt" }], reqs: [{ text: "Có số liệu 3 năm" }], draft: { text: "Thị trường tăng mạnh.", sources: [{ title: "GSO", url: "https://gso.gov.vn" }] } });
  assert.match(ctx, /Khởi nghiệp số/); assert.match(ctx, /Phân tích thị trường/); assert.match(ctx, /Có số liệu 3 năm/); assert.match(ctx, /Thị trường tăng mạnh/);
  assert.doesNotMatch(ctx, /Nguyễn Văn A|a@x\.vn/);
});

test("Tìm nguồn: chỉ giữ link có thật trong kết quả tìm kiếm", () => {
  const r = normalize("sources", { items: [{ title: "GSO", url: "https://gso.gov.vn/so-lieu/", why: "x" }, { title: "Bịa", url: "https://khong-co-that.vn/a", why: "y" }, { title: "Sai", url: "javascript:alert(1)", why: "z" }], note: "" }, [{ url: "https://gso.gov.vn/so-lieu", title: "GSO" }]);
  assert.equal(r.items.length, 1); assert.equal(r.items[0].origin, "gso.gov.vn");
});

test("Kiểm tra nội dung: chặn số ngoài 0–100, loại vấn đề lạ, gợi ý cột phải", () => {
  const r = normalize("check", { completeness: 140, summary: "ok", issues: [{ kind: "source", title: "Thiếu số liệu", detail: "d", fix: "Thêm số liệu" }, { kind: "lạ", title: "Khác", detail: "", fix: "" }], strengths: ["Bố cục rõ"] });
  assert.equal(r.completeness, 100); assert.equal(r.issues[1].kind, "weak");
  const s = suggestionsOf(r);
  assert.equal(s[0].tone, "warn"); assert.equal(s[0].detail, "Thêm số liệu"); assert.equal(s.at(-1).tone, "ok");
  assert.match(resultText("check", r), /100%/);
});

test("JSON lẫn chữ vẫn đọc được; schema đủ các chế độ; demo ghi rõ minh hoạ", () => {
  assert.deepEqual(parseJson('Đây: {"answer":"hi"} xong'), { answer: "hi" });
  assert.equal(parseJson("không có"), null);
  for (const m of ["outline", "sources", "write", "check", "chat"]) assert.ok(SCHEMAS[m]);
  assert.match(demoResult("outline", { task: { title: "Phần 3" } }).note, /minh hoạ/);
  assert.match(demoResult("chat", { prompt: "?" }).answer, /minh hoạ/);
});

test("Dự phòng không AI: dàn ý / tự kiểm tra / hỏi đáp theo quy tắc, ghi rõ không phải AI", async () => {
  const { ruleResult, FALLBACK_CODES, errCode } = await import("../src/lib/aiRules.js");
  const project = { id: "p", name: "Khởi nghiệp số", members: { u1: { name: "Lan" } } };
  const task = { id: "t1", title: "Phân tích thị trường", status: "doing", assigneeId: "u1", dueDate: "2026-12-10" };
  const o = ruleResult("outline", { project, task });
  assert.ok(o.items.length >= 2); assert.match(o.note, /không phải AI/);
  const c = ruleResult("check", { project, task, draft: { text: "Ngắn." } });
  assert.ok(c.completeness < 100); assert.match(c.summary, /không phải AI/); assert.ok(c.issues.length);
  const a = ruleResult("chat", { project, task, sections: [task], drafts: {}, userId: "u1", prompt: "Phần nào chưa xong?" });
  assert.ok(a.answer.length > 5);
  assert.equal(ruleResult("sources", { project, task }), null);
  assert.ok(FALLBACK_CODES.includes(errCode({ status: 503 })));
});

test("Dự phòng: câu hỏi nội dung bài → nói rõ cần AI, không trả lời lạc đề", async () => {
  const { ruleResult } = await import("../src/lib/aiRules.js");
  const task = { id: "t", title: "Phân tích đối thủ", status: "todo" };
  const a = ruleResult("chat", { project: { name: "X", members: {} }, task, sections: [task], drafts: {}, prompt: "đối thủ ảnh hưởng thế nào tới thị trường" });
  assert.match(a.answer, /cần ONTA AI/);
});
