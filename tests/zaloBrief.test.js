import test from "node:test";
import assert from "node:assert/strict";
import { buildZaloBrief, composeBrief, BRIEF_PREFIX } from "../src/lib/zaloBrief.js";

const today = "2026-11-12";
const project = { id: "p1", name: "Marketing 01", course: "Marketing căn bản", deadline: "2026-11-25", members: {} };
const tasks = [
  { id: "t1", title: "Nghiên cứu đối thủ", status: "approved", assigneeId: "u1", dueDate: "2026-11-05" },
  { id: "t2", title: "Phân tích số liệu khảo sát", status: "doing", assigneeId: "u2", dueDate: "2026-11-09" },
  { id: "t3", title: "Viết phần mở đầu", status: "submitted", assigneeId: "u1", dueDate: "2026-11-14" },
  { id: "t4", title: "Thiết kế slide", status: "doing", assigneeId: "u2", dueDate: "2026-11-20" },
  { id: "t5", title: "Dựng poster", status: "todo", assigneeId: "u3", dueDate: "2026-11-22" }
];
const members = { u1: { name: "Ngọc Ánh" }, u2: { name: "Phương" }, u3: { name: "Lan" } };
const p = { ...project, members };
const forecast = {
  finish: "2026-11-28",
  onTrack: false,
  tasks: { t2: { slack: -3, silentDays: 1 }, t4: { slack: 2, silentDays: 5 }, t5: { slack: 1, silentDays: 0 } }
};

test("bản tin có tiền tố [ONTA Bot], tên nhóm và số liệu tiến độ", () => {
  const text = buildZaloBrief({ project: p, tasks, forecast, today, appUrl: "https://onta-app.vercel.app" });
  assert.ok(text.startsWith(BRIEF_PREFIX));
  assert.match(text, /Marketing 01/);
  assert.match(text, /1\/5 việc xong \(20%\)/);
  assert.match(text, /dự kiến xong 28\/11/);
  assert.match(text, /https:\/\/onta-app\.vercel\.app\/#\/projects\/p1/);
});

test("nêu đúng việc quá hạn, việc im lặng, việc chờ duyệt; không nhắc việc đã duyệt", () => {
  const text = buildZaloBrief({ project: p, tasks, forecast, today });
  assert.match(text, /Phân tích số liệu khảo sát – Phương – quá hạn 09\/11/);
  assert.match(text, /Thiết kế slide – Phương – 5 ngày chưa cập nhật/);
  assert.match(text, /Chờ duyệt: 1 bài/);
  assert.doesNotMatch(text, /Nghiên cứu đối thủ/);
});

test("giọng trung lập: không xưng bạn, không trách móc, dạng văn bản thuần", () => {
  const text = buildZaloBrief({ project: p, tasks, forecast, today });
  assert.doesNotMatch(text, /\bbạn\b/iu);
  assert.doesNotMatch(text, /phải|trách|yêu cầu gấp/iu);
  assert.doesNotMatch(text, /[*_#]/);
});

test("nhóm chưa có việc: vẫn tạo bản tin ngắn, không bịa dữ liệu", () => {
  const data = composeBrief({ project: { ...p, deadline: "" }, tasks: [], today });
  assert.equal(data.stats.total, 0);
  assert.match(data.lines[0].text, /chưa có việc nào/);
});

test("kết quả ổn định giữa hai lần gọi và tôn trọng giới hạn dòng", () => {
  const a = buildZaloBrief({ project: p, tasks, forecast, today, limit: 1 });
  const b = buildZaloBrief({ project: p, tasks, forecast, today, limit: 1 });
  assert.equal(a, b);
  assert.equal((a.match(/\n• /g) || []).length, 1);
});

test("thiếu dự báo vẫn chạy, chỉ dựa trên dữ liệu việc", () => {
  const text = buildZaloBrief({ project: p, tasks, today, forecast: null });
  assert.match(text, /quá hạn/);
  assert.doesNotMatch(text, /dự kiến xong/);
});
