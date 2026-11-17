import { test } from "node:test";
import assert from "node:assert/strict";
import { errorKey, errorId, groupErrors, versionStats } from "../src/lib/errorCenter.js";

const NOW = Date.parse("2026-11-16T05:00:00Z");
const ago = h => new Date(NOW - h * 3600000).toISOString();
const J = [
  { e: "page", sid: "a", at: ago(30), v: "261110-0900" }, { e: "page", sid: "b", at: ago(29), v: "261110-0900" },
  { e: "js_error", sid: "a", at: ago(30), v: "261110-0900", meta: "x is undefined", err: "index-AbCd1234.js:120" },
  { e: "page", sid: "c", at: ago(2), v: "261116-2000" }, { e: "page", sid: "d", at: ago(2), v: "261116-2000" },
  { e: "js_error", sid: "c", at: ago(2), v: "261116-2000", meta: "x is undefined", err: "index-ZzYy9876.js:120" },
  { e: "js_error", sid: "d", at: ago(1), v: "261116-2000", meta: "y is null", err: "index-ZzYy9876.js:50" },
  { e: "fs_error", sid: "d", at: ago(1), v: "261116-2000", err: "permission-denied" },
  { e: "login_fail", sid: "e", at: ago(1), err: "auth/wrong-password" }
];
test("cùng một lỗi qua 2 bản build (tên tệp có hash khác) → cùng một mã", () => {
  assert.equal(errorKey(J[2]), errorKey(J[5]));
  assert.match(errorId(errorKey(J[2])), /^ERR-[0-9A-Z]{6}$/);
  const g = groupErrors(J, NOW);
  const x = g.find(e => e.message === "x is undefined");
  assert.deepEqual([x.count, x.sessions, x.sessions24, x.firstVersion, x.lastVersion], [2, 2, 1, "261110-0900", "261116-2000"]);
  assert.equal(g.find(e => e.kind === "login_fail").userErr, true);
  assert.equal(g.find(e => e.kind === "login_fail").auto, "P3");
});
test("so sánh phiên bản: lỗi mới xuất hiện sau khi triển khai", () => {
  const g = groupErrors(J, NOW);
  const s = versionStats(J, g);
  assert.equal(s.latest.v, "261116-2000");
  assert.deepEqual([s.latest.sessions, s.latest.errSessions, s.latest.rate], [2, 2, 100]);
  assert.deepEqual(s.diff.added.map(e => e.message).sort(), ["permission-denied", "y is null"]);
  assert.equal(s.diff.gone.length, 0);
});
