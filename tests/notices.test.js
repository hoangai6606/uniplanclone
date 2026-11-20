import test from "node:test";
import assert from "node:assert/strict";
import { eduNotices } from "../src/lib/notices.js";

const now = Date.parse("2026-11-15T10:00:00Z");
const ago = d => new Date(now - d * 86400000).toISOString();
const P = { id: "p1", name: "Nhóm A", leaderId: "L", members: { L: { name: "Lan", role: "leader" }, M: { name: "Minh", role: "member" }, N: { name: "Nam", role: "member" } } };
const run = (uid, tasks) => eduNotices({ userId: uid, projects: [P], tasksByProject: { p1: tasks }, now });

test("được giao việc mới (7 ngày), không báo việc tự giao hoặc đã duyệt", () => {
  const ids = run("M", [{ id: "t1", title: "Mở bài", assigneeId: "M", status: "todo", createdAt: ago(1) }, { id: "t2", title: "Cũ", assigneeId: "M", status: "todo", createdAt: ago(10) }]).map(n => n.id);
  assert.deepEqual(ids, [`as:t1:${ago(1)}`]);
  assert.equal(run("L", [{ id: "t3", title: "Tự làm", assigneeId: "L", status: "todo", createdAt: ago(1) }]).length, 0);
});

test("nhận bàn giao: báo người mới, người giao là người đề xuất", () => {
  const t = { id: "t4", title: "Kết luận", assigneeId: "N", status: "doing", createdAt: ago(20), handovers: [{ to: "N", by: "L", at: ago(0.5) }] };
  assert.equal(run("N", [t])[0].title, 'Bạn được giao: "Kết luận"');
});

test("đề nghị tiếp nhận + thành viên báo khó khăn + cần chọn nguyên nhân", () => {
  const prop = { id: "t5", title: "Slide", assigneeId: "M", status: "doing", createdAt: ago(20), rescue: { state: "handover_wait", proposal: { to: "N", by: "L", at: ago(0.1) } } };
  assert.equal(run("N", [prop])[0].level, "high");
  const coord = { id: "t6", title: "Phân tích", assigneeId: "M", status: "doing", createdAt: ago(20), rescue: { state: "coord", cause: "materials", openedAt: ago(0.2) } };
  const lead = run("L", [coord]);
  assert.equal(lead.length, 1); assert.match(lead[0].meta, /Thiếu nguồn tài liệu/);
  assert.equal(run("N", [coord]).length, 0);
  const cw = { ...coord, rescue: { state: "cause_wait", openedAt: ago(0.2) } };
  assert.equal(run("M", [cw])[0].level, "medium");
});

test("được duyệt và đã được hỗ trợ là mục 'để biết' (ẩn được)", () => {
  const ap = { id: "t7", title: "Mở bài", assigneeId: "M", status: "approved", createdAt: ago(20), reviews: [{ id: "r1", decision: "approved", by: "L", at: ago(1) }] };
  const sp = { id: "t8", title: "Thân bài", assigneeId: "M", status: "doing", createdAt: ago(20), rescue: { state: "supported", support: { by: "L", at: ago(1), note: "Đã gửi tài liệu" } } };
  const list = run("M", [ap, sp]);
  assert.equal(list.length, 2); assert.ok(list.every(n => n.seenable && n.level === "low"));
  assert.equal(run("M", [{ ...ap, reviews: [{ id: "r1", decision: "approved", by: "L", at: ago(5) }] }]).length, 0);
});

test("Rescue 3.0: được nhờ hỗ trợ; nhóm trưởng quá hạn phản hồi", () => {
  const t = { id: "t9", title: "Phân tích", assigneeId: "M", status: "doing", createdAt: ago(20), rescue: { state: "coord", cause: "materials", openedAt: ago(2), respondBy: ago(1), peer: { to: "N", by: "M", at: ago(0.5), status: "pending" } } };
  assert.equal(run("N", [t])[0].id.startsWith("pr:"), true);
  const t2 = { ...t, rescue: { ...t.rescue, peer: null } };
  assert.ok(run("M", [t2]).some(n => n.id.startsWith("ro:")));
  assert.ok(!run("M", [{ ...t2, rescue: { ...t2.rescue, respondedAt: ago(1.5) } }]).some(n => n.id.startsWith("ro:")));
});

test("Phản hồi #3: một việc = một hồ sơ thông báo; đã phản hồi thì không nhắc lại; ít ưu tiên gom một dòng", async () => {
  const { organizeNotices } = await import("../src/lib/notices.js");
  const go = id => `/projects/p?tab=tasks&task=${id}`;
  const raw = [
    { id: "due:t1", overdue: true, level: "high", title: "Phân tích – Quá 1 ngày", go: go("t1") },
    { id: "nd:n1", level: "high", title: "Nhóm trưởng nhắc bạn: Phân tích", go: go("t1") },
    { id: "p:OVERDUE:t1:x", level: "high", title: "Phân tích quá hạn", go: go("t1") },
    { id: "due:t2", overdue: false, level: "medium", title: "Slide – Ngày mai", go: go("t2") },
    { id: "ap:t3:1", level: "low", seenable: true, title: "Đã được duyệt: A", go: go("t3") },
    { id: "an:p:1", level: "low", title: "Giảng viên đăng tài liệu", go: "/docs" },
    { id: "due:t4", overdue: true, level: "high", title: "Kết luận – Quá 2 ngày", go: go("t4") }
  ];
  const tasks = { t1: { id: "t1", title: "Phân tích" }, t4: { id: "t4", title: "Kết luận", blockNote: { state: "need_input" } } };
  const blocks = { t1: { blocked: true, level: "blocked", waiting: [{ title: "Tìm số liệu" }] } };
  const out = organizeNotices(raw, { tasks, blocks });
  const t1 = out.filter(i => i.taskId === "t1");
  assert.equal(t1.length, 1); // 3 thông báo về cùng việc → 1
  assert.equal(t1[0].title, "Thiếu đầu vào để tiếp tục công việc");
  assert.equal(t1[0].tier, "action");
  assert.match(t1[0].meta, /Đã gom 3 thông báo/);
  assert.ok(!out.some(i => i.taskId === "t4")); // đã báo bị chặn → không nhắc hạn nữa
  assert.equal(out.find(i => i.taskId === "t2").tier, "watch"); // sắp đến hạn không phải khẩn cấp
  const digest = out.find(i => i.digest);
  assert.equal(digest.count, 2); // 2 tin ít ưu tiên → 1 dòng tổng hợp
  assert.equal(out[0].tier, "action");
});
