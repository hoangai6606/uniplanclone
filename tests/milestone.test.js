import test from "node:test";
import assert from "node:assert/strict";
import { milestonesOf, milestoneShare } from "../src/lib/milestone.js";

test("Mốc chung của nhóm: từ dữ liệu thật, theo thứ tự", () => {
  const T = (s, a = "A") => ({ id: Math.random().toString(36), title: "x", status: s, assigneeId: a });
  assert.deepEqual(milestonesOf([T("todo"), T("todo", "")]).map(m => m.id), []);
  assert.deepEqual(milestonesOf([T("todo"), T("doing", "B")]).map(m => m.id), ["claimed"]);
  assert.deepEqual(milestonesOf([T("submitted"), T("approved", "B")]).map(m => m.id), ["claimed", "submitted"]);
  assert.deepEqual(milestonesOf([T("approved"), T("approved", "B"), { id: "f", final: true, status: "approved", assigneeId: "L" }]).map(m => m.id), ["claimed", "submitted", "approved", "done"]);
  assert.deepEqual(milestonesOf([T("approved")]), []); // 1 phần không phải "cả nhóm"
  const txt = milestoneShare({ name: "Marketing", deadline: "" }, milestonesOf([T("todo"), T("todo", "B")])[0], "https://onta-app.vercel.app");
  assert.match(txt, /Nhóm "Marketing" – cả nhóm đã nhận đủ phần trên ONTA/);
  assert.ok(!/A|B/.test(txt.replace(/ONTA|Marketing|Bài/g, ""))); // không có tên thành viên
});
