// Phản hồi #1: người sau bị chậm vì người trước chưa xong → không bị tính là trễ hạn / thiếu trách nhiệm.
import test from "node:test";
import assert from "node:assert/strict";
import { inputBlock, dueStatus } from "../src/lib/blocking.js";
import { analyzeProject } from "../src/lib/risk.js";
import { memberStats } from "../src/lib/contribution.js";

const project = { id: "p", name: "Tiểu luận", leaderId: "lead", deadline: "2026-12-20", members: { lead: { role: "leader", name: "Trưởng" }, an: { role: "member", name: "An" }, binh: { role: "member", name: "Bình" }, chi: { role: "member", name: "Chi" }, dung: { role: "member", name: "Dũng" } }, memberIds: ["lead", "an", "binh", "chi", "dung"] };
const T = (id, who, due, deps = [], extra = {}) => ({ id, title: id, assigneeId: who, dueDate: due, dependsOn: deps, status: "todo", priority: "medium", ...extra });
const tasks = [T("tim-so-lieu", "an", "2026-12-10"), T("phan-tich", "binh", "2026-12-13", ["tim-so-lieu"]), T("ket-luan", "chi", "2026-12-16", ["phan-tich"]), T("tong-hop", "dung", "2026-12-19", ["phan-tich", "ket-luan"])];
const names = id => project.members[id]?.name || id;

test("14/12: An chưa nộp số liệu → Bình 'Bị chặn bởi đầu vào', không phải 'Trễ deadline'", () => {
  const b = inputBlock(tasks[1], tasks, "2026-12-14");
  assert.equal(b.blocked, true);
  assert.equal(b.overdueDays, 1);
  assert.equal(b.lateByInput, true);
  const s = dueStatus(tasks[1], b, "2026-12-14", names);
  assert.equal(s.chip, "Bị chặn bởi đầu vào");
  assert.equal(s.text, "Chậm 1 ngày so với kế hoạch"); // hạn gốc giữ nguyên, vẫn ghi đúng số ngày chậm
  assert.match(s.detail, /“tim-so-lieu” do An phụ trách/);
  // An thì đúng là quá hạn của chính mình
  assert.equal(dueStatus(tasks[0], inputBlock(tasks[0], tasks, "2026-12-14"), "2026-12-14").text, "Quá 4 ngày");
});

test("An đã nộp nhưng chưa duyệt → 'Đầu vào chờ duyệt' (nộp thiếu vẫn có thể chưa dùng được)", () => {
  const ts = tasks.map(t => (t.id === "tim-so-lieu" ? { ...t, status: "submitted" } : t));
  assert.equal(dueStatus(ts[1], inputBlock(ts[1], ts, "2026-12-14"), "2026-12-14").chip, "Đầu vào chờ duyệt");
});

test("Đầu vào được duyệt sau hạn của Bình → Bình chậm là do đầu vào đến muộn", () => {
  const ts = tasks.map(t => (t.id === "tim-so-lieu" ? { ...t, status: "approved", reviews: [{ decision: "approved", at: "2026-12-14T09:00:00" }] } : t));
  const b = inputBlock(ts[1], ts, "2026-12-15");
  assert.equal(b.blocked, false);
  assert.equal(b.readyAt, "2026-12-14");
  assert.equal(b.lateByInput, true);
  assert.equal(dueStatus(ts[1], b, "2026-12-15").chip, "Đầu vào đến muộn");
});

test("Bình tự xác nhận 'vẫn làm được' → không còn được miễn, hiện trễ như bình thường", () => {
  const ts = tasks.map(t => (t.id === "phan-tich" ? { ...t, blockNote: { state: "can_work" } } : t));
  const r = analyzeProject(project, ts, "2026-12-14").risks.find(x => x.taskId === "phan-tich" || x.task?.id === "phan-tich");
  assert.ok(r);
  assert.equal(r.code, "OVERDUE");
});

test("Rủi ro nhóm: Bình được ghi 'bị chặn', gợi ý nhắc An; An mới là việc quá hạn", () => {
  const rs = analyzeProject(project, tasks, "2026-12-14").risks;
  const of = id => rs.filter(x => (x.taskId || x.task?.id) === id).map(x => x.code);
  assert.ok(of("phan-tich").includes("BLOCKED"));
  assert.ok(!of("phan-tich").includes("OVERDUE"));
  assert.ok(of("tim-so-lieu").includes("OVERDUE"));
});

test("Điểm đóng góp: việc chậm do chờ đầu vào không bị tính vào 'quá hạn' của Bình", () => {
  const st = memberStats(project, tasks, "2026-12-14");
  const binh = (st.list || st.members || st).find(m => m.id === "binh");
  assert.equal(binh.overdue, 0);
  assert.equal(binh.blockedLate, 1);
  const an = (st.list || st.members || st).find(m => m.id === "an");
  assert.equal(an.overdue, 1);
});

test("Không cảnh báo thừa: người trước còn trong hạn → không gắn nhãn; người trước đã trễ → 'Có nguy cơ bị chặn'", () => {
  const b5 = inputBlock(tasks[1], tasks, "2026-12-05");    // An còn 5 ngày, Bình còn 8 ngày
  assert.equal(b5.level, "none");
  assert.equal(dueStatus(tasks[1], b5, "2026-12-05").chip, undefined);
  const b11 = inputBlock(tasks[1], tasks, "2026-12-11");   // An trễ 1 ngày, Bình còn 2 ngày
  assert.equal(b11.level, "risk");
  assert.equal(dueStatus(tasks[1], b11, "2026-12-11", names).chip, "Có nguy cơ bị chặn");
  assert.equal(inputBlock(tasks[1], tasks, "2026-12-12").level, "blocked"); // Bình còn 1 ngày, vẫn thiếu đầu vào
});
