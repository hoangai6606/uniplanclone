import test from "node:test";
import assert from "node:assert/strict";
import { memberEmail, leaderEmail } from "../src/lib/dailyNudge.js";
import { eduNotices } from "../src/lib/notices.js";

const items = [{ title: "Chương 2", projectName: "Nhóm A", reason: "trễ 1 ngày", waiting: [], link: "https://x/#/projects/p1?tab=tasks", overdue: 1 }];

test("Email thành viên chưa bật thông báo có nút Bật thông báo; đã bật thì không", () => {
  const off = memberEmail({ name: "Minh", items, intro: "Chào", appUrl: "https://onta", pushOff: true });
  assert.match(off.text, /https:\/\/onta\/#\/account\?focus=notify/);
  assert.match(off.html, /Bật thông báo<\/a>/);
  const on = memberEmail({ name: "Minh", items, intro: "Chào", appUrl: "https://onta" });
  assert.doesNotMatch(on.text, /focus=notify/);
});

test("Email nhóm trưởng báo số thành viên chưa bật", () => {
  const g = [{ projectName: "Nhóm A", onTrack: true, overdue: 1, waitingReview: 0, issues: [], link: "x" }];
  assert.match(leaderEmail({ name: "Lan", groups: g, today: "2026-11-27", appUrl: "https://onta", noPush: 2 }).text, /2 thành viên chưa bật thông báo/);
  assert.doesNotMatch(leaderEmail({ name: "Lan", groups: g, today: "2026-11-27", appUrl: "https://onta" }).text, /chưa bật thông báo/);
});

test("Nhóm trưởng Nhắc bật → thành viên thấy trên chuông (7 ngày), nhóm trưởng thì không", () => {
  const now = Date.parse("2026-11-27T03:00:00Z");
  const p = { id: "p1", name: "Nhóm A", leaderId: "L", memberIds: ["L", "M"], members: { L: { name: "Lan", role: "leader" }, M: { name: "Minh", role: "member" } }, notifyAsk: { M: "2026-11-26T03:00:00Z" } };
  const n = eduNotices({ userId: "M", projects: [p], tasksByProject: {}, now }).find(x => x.id.startsWith("na:"));
  assert.ok(n); assert.match(n.title, /Lan nhờ bạn bật thông báo/); assert.equal(n.go, "/account?focus=notify");
  assert.ok(!eduNotices({ userId: "M", projects: [p], tasksByProject: {}, now: now + 8 * 86400000 }).some(x => x.id.startsWith("na:")));
});
