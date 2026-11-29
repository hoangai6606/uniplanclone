import test from "node:test";
import assert from "node:assert/strict";
import { missionSummary, missionLine, missionMessage, isOpenPart, missionUrl } from "../src/lib/mission.js";
import { eventFor } from "../src/lib/push.js";

const P = { id: "p", name: "Tiểu luận Marketing", deadline: "2026-12-20", leaderId: "L", joinMode: "open", memberIds: ["L", "A"], members: { L: { name: "Trần Văn Long", role: "leader", email: "l@x.vn" }, A: { name: "Nguyễn Thị An", role: "member", email: "a@x.vn" } } };
const T = [
  { id: "t1", title: "Giới thiệu", assigneeId: "A", claimedBy: "A", claimedAt: "2026-11-29T01:00:00Z", status: "todo", createdAt: "1" },
  { id: "t2", title: "Phân tích", assigneeId: "", status: "todo", createdAt: "2" },
  { id: "t3", title: "Ghép bài", assigneeId: "L", final: true, status: "todo", createdAt: "3" }
];

test("Thẻ nhận phần: chỉ tên gọi, không lộ email; việc ghép bài không phải phần", () => {
  const s = missionSummary(P, T, "A");
  assert.equal(s.total, 2);
  assert.equal(s.open, 1);
  assert.equal(s.leader, "Long");
  assert.deepEqual(s.parts.map(p => [p.title, p.taken, p.by, p.mine]), [["Giới thiệu", true, "An", true], ["Phân tích", false, "", false]]);
  assert.ok(!JSON.stringify(s).includes("@"));
  assert.equal(missionLine(s), "Tiểu luận Marketing – còn 1/2 phần chưa có người nhận");
  const msg = missionMessage(s, missionUrl("https://onta-app.vercel.app/", "ABC123"));
  assert.match(msg, /✅ Giới thiệu – An/);
  assert.match(msg, /▫️ Phân tích/);
  assert.match(msg, /https:\/\/onta-app\.vercel\.app\/m\/ABC123/);
  assert.equal(isOpenPart(T[2]), false);
});

test("Báo nhóm trưởng khi thành viên nhận phần / trả lại phần", () => {
  const ev = eventFor({ ping: "claimed", project: P, task: T[0], callerId: "A" });
  assert.equal(ev.to, "L");
  assert.match(ev.body, /Nguyễn Thị An nhận “Giới thiệu”/);
  const back = { ...T[1], returns: [{ by: "A", at: "2026-11-29T02:00:00Z", reason: "Ốm" }] };
  const r = eventFor({ ping: "returned", project: P, task: back, callerId: "A" });
  assert.equal(r.type, "urgent");
  assert.match(r.body, /không nhận được “Phân tích”: Ốm/);
  assert.ok(eventFor({ ping: "claimed", project: P, task: T[1], callerId: "A" }).skip);
});
