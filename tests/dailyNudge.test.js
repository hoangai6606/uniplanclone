import test from "node:test";
import assert from "node:assert/strict";
import { planDailyEmails, memberEmail, leaderEmail, defaultIntro } from "../src/lib/dailyNudge.js";
import { addDays } from "../src/lib/date.js";

const T = "2026-11-03";
const d = n => addDays(T, n);
const project = {
  id: "p", name: "Nhóm A", deadline: d(4), leaderId: "a",
  members: { a: { name: "Ánh", role: "leader" }, b: { name: "Bình", role: "member" }, c: { name: "Chi", role: "member" }, g: { name: "Cô Hạnh", role: "teacher" } }
};
const task = (id, extra) => ({ id, title: id, assigneeId: "b", dueDate: d(3), priority: "medium", status: "todo", hours: 2, dependsOn: [], handoffs: [], reviews: [], createdAt: `${d(-1)}T09:00:00`, lastUpdateAt: `${d(0)}T09:00:00`, ...extra });
const users = { a: { name: "Ngọc Ánh", email: "a@x.vn" }, b: { name: "Trần Bình", email: "b@x.vn" }, c: { name: "Chi", email: "c@x.vn", preferences: { emailNudges: false } }, g: { name: "Cô Hạnh", email: "g@x.vn" } };

test("chỉ nhắc người có việc trễ / sắp hạn / im lặng; nói rõ ai đang chờ", () => {
  const tasks = [
    task("trễ", { dueDate: d(-2) }),
    task("đang ổn", {}),
    task("im lặng", { assigneeId: "b", lastUpdateAt: `${d(-5)}T09:00:00`, createdAt: `${d(-6)}T09:00:00` }),
    task("phần sau", { assigneeId: "a", dependsOn: ["trễ"], dueDate: d(4) }),
    task("đã nộp", { dueDate: d(-1), status: "submitted" }),
    task("của Chi", { assigneeId: "c", dueDate: d(-1) })
  ];
  const plan = planDailyEmails({ projects: [project], tasksByProject: { p: tasks }, users, today: T, appUrl: "https://onta.app" });
  const bình = plan.members.find(m => m.uid === "b");
  assert.deepEqual(bình.items.map(i => i.title).sort(), ["im lặng", "trễ"]);
  const late = bình.items.find(i => i.title === "trễ");
  assert.equal(late.reason, "trễ 2 ngày");
  assert.deepEqual(late.waiting, ["Ánh"]);
  assert.ok(!plan.members.some(m => m.uid === "c"), "Chi đã tắt email nhắc");
  assert.ok(!plan.members.some(m => m.uid === "g"), "không nhắc giảng viên");
  const leader = plan.leaders.find(l => l.uid === "a");
  assert.equal(leader.groups[0].waitingReview, 1);
  assert.ok(leader.groups[0].issues.some(i => i.who === "Bình" && i.title === "trễ"));
});

test("nhóm ổn, không bài chờ duyệt → không ai nhận email", () => {
  const plan = planDailyEmails({ projects: [project], tasksByProject: { p: [task("ok", {})] }, users, today: T, appUrl: "x" });
  assert.equal(plan.members.length, 0);
  assert.equal(plan.leaders.length, 0);
});

test("nội dung email: tiêu đề nói rõ việc trễ, có link cập nhật, có cách tắt", () => {
  const items = [{ title: "Phân tích số liệu", projectName: "Nhóm A", reason: "trễ 2 ngày", overdue: 2, waiting: ["Ánh"], link: "https://onta.app/#/projects/p?tab=tasks" }];
  const e = memberEmail({ name: "Trần Bình", items, intro: defaultIntro(items), appUrl: "https://onta.app" });
  assert.match(e.subject, /1 việc cần bạn cập nhật \(1 đã trễ hạn\)/);
  assert.match(e.text, /^Chào Bình,/);
  assert.match(e.text, /Ánh đang chờ phần này/);
  assert.match(e.html, /Cập nhật tiến độ/);
  assert.match(e.html, /Tắt email nhắc/);
  const l = leaderEmail({ name: "Ngọc Ánh", groups: [{ projectName: "Nhóm A", onTrack: false, slack: -2, finish: d(6), deadline: d(4), waitingReview: 1, issues: [{ who: "Bình", title: "Phân tích", reason: "trễ 2 ngày" }], link: "x" }], today: T, appUrl: "https://onta.app" });
  assert.match(l.subject, /1 nhóm có nguy cơ trễ/);
  assert.match(l.text, /Bình: Phân tích – trễ 2 ngày/);
});

test("nhóm có việc quá hạn không bị báo \"kịp hạn\"; gửi tới email nhận nhắc riêng nếu có", () => {
  const l = leaderEmail({ name: "Ánh", groups: [{ projectName: "Nhóm A", onTrack: true, overdue: 2, waitingReview: 0, issues: [], link: "x" }], today: T, appUrl: "https://onta.app" });
  assert.match(l.text, /2 việc đã quá hạn/);
  assert.doesNotMatch(l.text, /kịp hạn/);
  assert.match(l.subject, /1 nhóm có nguy cơ trễ/);
  const users = { a: { name: "Ánh", email: "a@gmail.com" }, b: { name: "Bình", email: "b@gmail.com", preferences: { notifyEmail: "b@vanlanguni.vn" } } };
  const plan = planDailyEmails({ projects: [project], tasksByProject: { p: [task("t1", { dueDate: d(-2) })] }, users, today: T, appUrl: "https://onta.app" });
  assert.equal(plan.members[0].to, "b@vanlanguni.vn");
});

test("F19: câu ôn ngắn nằm ở cuối email nhắc việc, không có thì không chèn", () => {
  const review = {
    term: "Tỷ lệ chuyển đổi",
    question: "Điền vào chỗ trống: “_____ là phần trăm người truy cập hoàn tất đơn hàng.”",
    answer: "Tỷ lệ chuyển đổi",
    link: "https://onta.app/#/knowledge"
  };
  const plan = planDailyEmails({ projects: [project], tasksByProject: { p: [task("t1", { dueDate: d(-2) })] }, users, today: T, appUrl: "x", reviewsByUser: { b: review } });
  const m = plan.members.find(x => x.uid === "b");
  assert.equal(m.review.term, "Tỷ lệ chuyển đổi");
  const e = memberEmail({ name: "Trần Bình", items: m.items, intro: defaultIntro(m.items), review: m.review, appUrl: "https://onta.app" });
  assert.match(e.text, /Ôn nhanh – Tỷ lệ chuyển đổi/);
  assert.match(e.text, /https:\/\/onta\.app\/#\/knowledge/);
  assert.match(e.html, /Ôn nhanh – Tỷ lệ chuyển đổi/);
  assert.match(e.html, /Trả lời 30 giây/);
  const without = memberEmail({ name: "Trần Bình", items: m.items, intro: defaultIntro(m.items), appUrl: "https://onta.app" });
  assert.doesNotMatch(without.text, /Ôn nhanh/);
  assert.doesNotMatch(without.html, /Ôn nhanh/);
});
