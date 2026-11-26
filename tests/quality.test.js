import test from "node:test";
import assert from "node:assert/strict";
import { hashId, noticeMeta, parseNoticeMeta, noticeStats, forecastSnapMeta, forecastDoneMeta, parseForecastMeta, actualFinish, forecastAccuracy } from "../src/lib/quality.js";
import { PASSIVE } from "../src/lib/journey.js";

test("hashId ổn định, 8 ký tự, không lộ mã gốc", () => {
  assert.equal(hashId("p_mkt01"), hashId("p_mkt01"));
  assert.notEqual(hashId("p_mkt01"), hashId("p_mkt02"));
  assert.ok(hashId("p_mkt01").length <= 8 && !hashId("p_mkt01").includes("mkt"));
});

test("noticeMeta đếm theo mức, mục gom nhóm tính theo số gốc", () => {
  const m = noticeMeta([{ tier: "urgent" }, { tier: "action", count: 3 }, { tier: "info" }, { tier: "low" }]);
  assert.equal(m, "u1a3w0i1l1");
  assert.deepEqual(parseNoticeMeta(m), { urgent: 1, action: 3, watch: 0, info: 1, low: 1, total: 6, need: 4 });
});

test("noticeStats: mỗi người mỗi ngày lấy bản ghi đầu tiên", () => {
  const J = [
    { e: "notice_load", uid: "a", at: "2026-11-20T01:00:00Z", meta: "u1a1w0i0l0" },
    { e: "notice_load", uid: "a", at: "2026-11-20T09:00:00Z", meta: "u9a9w9i9l9" },
    { e: "notice_load", uid: "b", at: "2026-11-20T02:00:00Z", meta: "u0a0w2i10l0" },
    { e: "click", uid: "b", at: "2026-11-20T02:00:00Z" }
  ];
  const s = noticeStats(J, "2026-11-01");
  assert.equal(s.userDays, 2);
  assert.equal(s.users, 2);
  assert.equal(s.avg, 7);
  assert.equal(s.avgNeed, 1);
  assert.equal(s.over10, 50);
  assert.equal(noticeStats([], ""), null);
});

test("sự kiện tự ghi không tính là người hoạt động", () => {
  for (const e of ["notice_load", "forecast_snap", "forecast_done"]) assert.ok(PASSIVE.has(e));
});

test("meta dự báo gọn và đọc lại được", () => {
  const m = forecastSnapMeta({ projectId: "p1", low: "2026-12-01", high: "2026-12-04", open: 5, mode: "ok" });
  assert.ok(m.length <= 70);
  const f = parseForecastMeta(m);
  assert.equal(f.low, "2026-12-01"); assert.equal(f.high, "2026-12-04"); assert.equal(f.open, 5); assert.equal(f.rough, false);
  assert.equal(parseForecastMeta(forecastDoneMeta({ projectId: "p1", end: "2026-12-03T10:00:00Z" })).end, "2026-12-03");
});

test("actualFinish: chỉ khi mọi việc đã duyệt, lấy lần duyệt cuối", () => {
  assert.equal(actualFinish([{ status: "approved", reviews: [{ decision: "approved", at: "2026-12-02T01:00:00Z" }] }, { status: "doing" }]), null);
  assert.equal(actualFinish([{ status: "approved", reviews: [{ decision: "approved", at: "2026-12-02T01:00:00Z" }] }, { status: "approved", reviews: [{ decision: "changes", at: "2026-12-01" }, { decision: "approved", at: "2026-12-05T08:00:00Z" }] }, { status: "todo", deferred: true }]), "2026-12-05");
  assert.equal(actualFinish([]), null);
});

test("forecastAccuracy: sai số ngày, trúng khoảng, chỉ dùng dự báo ghi trước ngày xong", () => {
  const snap = (at, low, high) => ({ e: "forecast_snap", at, meta: forecastSnapMeta({ projectId: "p1", low, high, open: 3 }) });
  const J = [
    snap("2026-11-20T01:00:00Z", "2026-12-01", "2026-12-03"),
    snap("2026-11-20T05:00:00Z", "2026-11-25", "2026-11-26"), // cùng ngày → bỏ
    snap("2026-11-25T01:00:00Z", "2026-12-04", "2026-12-06"),
    snap("2026-12-10T01:00:00Z", "2026-12-20", "2026-12-21"), // sau ngày xong → bỏ
    { e: "forecast_done", at: "2026-12-03T00:00:00Z", meta: forecastDoneMeta({ projectId: "p1", end: "2026-12-03" }) },
    snap("2026-11-21T01:00:00Z", "2026-12-10", "2026-12-12").meta && { e: "forecast_snap", at: "2026-11-21T01:00:00Z", meta: forecastSnapMeta({ projectId: "p2", low: "2026-12-10", high: "2026-12-12" }) }
  ];
  const r = forecastAccuracy(J);
  assert.equal(r.tracking, 2);
  assert.equal(r.measured, 1);
  assert.equal(r.snaps, 2);
  assert.equal(r.avgErr, 1.5); // |12-01→12-03| = 2, |12-04→12-03| = 1
  assert.equal(r.inRange, 50);
  assert.equal(r.late, 50);
  assert.equal(r.early, 50);
});
