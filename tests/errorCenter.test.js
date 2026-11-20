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

test("Lỗi do trình duyệt Zalo / Facebook chèn mã → 'Ngoài ONTA': P3, không vào tỷ lệ lỗi bản phát hành", async () => {
  const { groupErrors, isExternalError, versionStats } = await import("../src/lib/errorCenter.js");
  const now = Date.parse("2026-11-19T10:00:00Z");
  const j = [...Array(6)].map((_, i) => ({ e: "js_error", sid: `s${i}`, at: "2026-11-19T09:00:00Z", meta: "ReferenceError: zaloJSV2 is not defined", err: ":0", v: "261118-0827" }))
    .concat([{ e: "page", sid: "s0", at: "2026-11-19T09:00:00Z", v: "261118-0827" }, { e: "js_error", sid: "x", at: "2026-11-19T09:00:00Z", meta: "TypeError: a is undefined", err: "index-abc123.js:10", v: "261118-0827" }]);
  assert.equal(isExternalError(j[0]), true);
  assert.equal(isExternalError({ e: "js_error", meta: "x", err: "ext:inject.js:1" }), true);
  assert.equal(isExternalError(j[j.length - 1]), false);
  const g = groupErrors(j, now);
  const z = g.find(x => /zaloJSV2/.test(x.message));
  assert.equal(z.external, true);
  assert.equal(z.auto, "P3"); // 6 phiên trong 24 giờ nhưng không phải lỗi ONTA → không lên P1
  const vs = versionStats(j, g);
  const row = vs.versions.find(v => v.v === "261118-0827");
  assert.equal(row.errSessions, 1); // chỉ phiên có lỗi của chính ONTA
});

test("Sai mật khẩu / lỗi Zalo không phải sự cố đang mở của ONTA; cảnh báo sao lưu khi quá 7 ngày", async () => {
  const { groupErrors } = await import("../src/lib/errorCenter.js");
  const { buildAlerts } = await import("../src/lib/alerts.js");
  const now = Date.parse("2026-11-19T10:00:00Z");
  const g = groupErrors([{ e: "login_fail", sid: "a", at: "2026-11-19T09:00:00Z", err: "auth/wrong-password" }, { e: "js_error", sid: "b", at: "2026-11-19T09:00:00Z", meta: "zaloJSV2 is not defined", err: ":0" }], now);
  assert.ok(g.every(x => x.userErr || x.external));
  assert.ok(buildAlerts({ backup: null, now }).some(a => a.key === "backup_due"));
  assert.ok(buildAlerts({ backup: { lastFullAt: "2026-11-01T00:00:00Z" }, now }).some(a => a.key === "backup_due"));
  assert.ok(!buildAlerts({ backup: { lastFullAt: "2026-11-18T00:00:00Z" }, now }).some(a => a.key === "backup_due"));
  assert.ok(!buildAlerts({ now }).some(a => a.key === "backup_due")); // chưa đọc được thông tin sao lưu → không cảnh báo bừa
});
