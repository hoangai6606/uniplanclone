import { test } from "node:test";
import assert from "node:assert/strict";
import { pendingNudge, nudgesFor } from "../src/lib/nudges.js";

const project = { id: "p", name: "A", members: { a: { name: "Ánh", role: "leader" }, b: { name: "Bình", role: "member" } } };
const task = extra => ({ id: "t1", title: "Việc 1", assigneeId: "b", status: "doing", dueDate: "2026-10-20", handoffs: [], checkins: [], ...extra });
const nudge = at => ({ id: `n${at}`, by: "a", byName: "Ánh", at: `2026-10-${at}T09:00:00Z`, level: 1, msg: "Cập nhật giúp nhóm nhé" });

test("lời nhắc chờ phản hồi khi người làm chưa có động tĩnh sau đó", () => {
  assert.ok(pendingNudge(task({ lastUpdateAt: "2026-10-15T09:00:00Z", nudges: [nudge(18)] })));
});

test("cập nhật nhanh hoặc nộp kết quả sau lời nhắc thì thông báo tự tắt", () => {
  assert.equal(pendingNudge(task({ nudges: [nudge(18)], checkins: [{ pct: 40, at: "2026-10-19T08:00:00Z" }] })), null);
  assert.equal(pendingNudge(task({ nudges: [nudge(18)], handoffs: [{ at: "2026-10-19T08:00:00Z" }] })), null);
  assert.equal(pendingNudge(task({ nudges: [nudge(18)], status: "submitted" })), null);
});

test("chỉ người được giao thấy lời nhắc của mình", () => {
  const tasks = { p: [task({ nudges: [nudge(18)] })] };
  assert.equal(nudgesFor("b", [project], tasks).length, 1);
  assert.equal(nudgesFor("a", [project], tasks).length, 0);
});
