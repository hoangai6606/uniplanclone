import { test } from "node:test";
import assert from "node:assert/strict";
import { can, cell, roleOf, checkRoleChange, GRANTABLE } from "../src/lib/adminRoles.js";
import { areaOf, featureOf, browserOf, liveSummary, stateOf, ONLINE_MS } from "../src/lib/live.js";
import { execKpis, usageEffect, cohortRetention, workspaceStatus, userHealth, featureUsage, dropoffs, finance, healthRows, actionItems, dataQuality, dauWauMau, userStatuses, searchAll } from "../src/lib/adminInsights.js";

const DAY = 86400000;
const NOW = Date.parse("2026-11-16T05:00:00Z");
const at = d => new Date(NOW - d * DAY).toISOString();

// ---------- Vai trò ----------
test("ma trận quyền: Support không cấp quyền, Analyst không vô hiệu hoá, Ops cần được cấp doanh thu", () => {
  assert.equal(can("super", "grant"), true);
  assert.equal(can("support", "grant"), false);
  assert.equal(can("analyst", "disable"), false);
  assert.equal(can("ops", "revenue"), false);
  assert.equal(can("ops", "revenue", ["revenue"]), true);
  assert.equal(cell("analyst", "users"), "aggregate");
  assert.equal(roleOf({}), "ops");
  assert.equal(roleOf({ role: "analyst" }), "analyst");
  assert.deepEqual(GRANTABLE.support, ["disable"]);
});
test("Support thử đổi quyền Super Admin → bị từ chối; chỉ chủ sở hữu cấp Super", () => {
  assert.match(checkRoleChange({ uid: "s", role: "support" }, { uid: "x", role: "super" }, { role: "analyst" }), /Chỉ Super Admin/);
  assert.match(checkRoleChange({ uid: "a", role: "super", owner: false }, { uid: "x", role: null }, { role: "super" }), /chủ sở hữu/);
  assert.match(checkRoleChange({ uid: "a", role: "super", owner: false }, { uid: "x", role: "super" }, { role: "ops" }), /chủ sở hữu/);
  assert.match(checkRoleChange({ uid: "a", role: "super", owner: true }, { uid: "a", role: "super" }, { role: "ops" }), /chính mình/);
  assert.match(checkRoleChange({ uid: "a", role: "super", owner: true }, { uid: "o", owner: true }, { role: "ops" }), /chủ sở hữu ONTA/);
  assert.equal(checkRoleChange({ uid: "a", role: "super", owner: true }, { uid: "x", role: null }, { role: "super" }), "");
  assert.equal(checkRoleChange({ uid: "a", role: "super" }, { uid: "x", role: null }, { role: "ops", grants: ["revenue"] }), "");
  assert.match(checkRoleChange({ uid: "a", role: "super" }, { uid: "x", role: null }, { role: "support", grants: ["revenue"] }), /không được cấp thêm/);
});

// ---------- Live ----------
test("khu vực và chức năng từ đường dẫn", () => {
  assert.equal(areaOf("/projects/:id", true), "education");
  assert.equal(areaOf("/", false), "home");
  assert.equal(areaOf("/", true), "education");
  assert.equal(areaOf("/app/work"), "work");
  assert.equal(areaOf("/work"), "public");
  assert.equal(areaOf("/bang-gia"), "pricing");
  assert.equal(areaOf("/auth/education"), "auth");
  assert.equal(featureOf("/app/work", "command"), "Work · command");
  assert.equal(featureOf("/projects/:id"), "Trang nhóm");
  assert.equal(browserOf("Mozilla/5.0 Chrome/120 Safari/537 Edg/120"), "Edge");
  assert.equal(browserOf("Mozilla/5.0 (iPhone) Version/17 Safari/604"), "Safari");
});
test("hai thiết bị cùng một người → 2 phiên nhưng 1 UID; đóng tab → hết trực tuyến sau thời hạn heartbeat", () => {
  const now = NOW;
  const s = [
    { sid: "a", uid: "u1", area: "education", page: "/projects", lastAt: new Date(now - 30000).toISOString(), startedAt: new Date(now - 600000).toISOString(), state: "active" },
    { sid: "b", uid: "u1", area: "pricing", page: "/bang-gia", lastAt: new Date(now - 60000).toISOString(), startedAt: new Date(now - 60000).toISOString(), state: "active" },
    { sid: "c", area: "home", page: "/", lastAt: new Date(now - ONLINE_MS - 1000).toISOString(), startedAt: new Date(now - 900000).toISOString(), state: "active" },
    { sid: "d", uid: "u2", area: "work", page: "/app/work", lastAt: new Date(now - 10000).toISOString(), startedAt: new Date(now - 20000).toISOString(), state: "ended" }
  ];
  const L = liveSummary(s, now);
  assert.equal(L.sessions, 2);
  assert.equal(L.users, 1);
  assert.equal(stateOf(s[2], now), "stale");
  assert.equal(stateOf(s[3], now), "ended");
  assert.deepEqual(L.byArea, [["education", 1], ["pricing", 1]]);
  // Người dùng chuyển từ Education sang bảng giá → trang gần nhất cập nhật
  const moved = liveSummary([{ ...s[0], area: "pricing", page: "/bang-gia" }], now);
  assert.deepEqual(moved.byArea, [["pricing", 1]]);
  // Loại người nội bộ
  assert.equal(liveSummary(s, now, r => r.uid !== "u1").sessions, 0);
});

// ---------- Insights ----------
const users = [
  { id: "u1", createdAt: at(40) }, { id: "u2", createdAt: at(20) }, { id: "u3", createdAt: at(3) }, { id: "u4", createdAt: at(35) }
];
const biz = [
  ...users.map(u => ({ eventId: `user_${u.id}:signup`, eventName: "signup_completed", userId: u.id, occurredAt: u.createdAt, schemaVersion: 1, source: "backfill" })),
  { eventId: "g1:c", eventName: "group_created", userId: "u1", workspaceId: "project_g1", occurredAt: at(39), schemaVersion: 1, source: "backfill" },
  { eventId: "g1:a", eventName: "task_assigned", userId: "u1", workspaceId: "project_g1", occurredAt: at(5), meta: { task: "t1" }, schemaVersion: 1, source: "live" },
  { eventId: "g1:h1", eventName: "task_handed_over", userId: "u2", workspaceId: "project_g1", occurredAt: at(4), meta: { task: "t1", first: true, due: "2026-11-30" }, schemaVersion: 1, source: "live" },
  { eventId: "g1:h2", eventName: "task_handed_over", userId: "u2", workspaceId: "project_g1", occurredAt: at(2), meta: { task: "t1" }, schemaVersion: 1, source: "live" },
  { eventId: "g1:ok", eventName: "task_approved", userId: "u1", workspaceId: "project_g1", occurredAt: at(1), meta: { task: "t1" }, schemaVersion: 1, source: "live" },
  { eventId: "g2:c", eventName: "group_created", userId: "u4", workspaceId: "workspace_w1", occurredAt: at(34), schemaVersion: 1, source: "backfill" }
];
const journey = [
  { e: "visit", sid: "s1", at: at(1) },
  { e: "task_create", sid: "s2", uid: "u2", at: at(13) },
  { e: "page", sid: "s3", uid: "u4", at: at(2) },
  { e: "signup_open", sid: "s9", at: at(1) }, { e: "signup_ok", sid: "s9", uid: "u3", at: at(1) }, { e: "dashboard", sid: "s9", uid: "u3", at: at(1) },
  { e: "signup_open", sid: "s8", at: at(1) }
];

test("chỉ số điều hành: bàn giao nhiều lần không nhân đôi nhiệm vụ; chỉ mở trang không tính là hoạt động", () => {
  const { cards, biz: bk } = execKpis({ users, journey, biz, days: 30, now: NOW });
  const c = Object.fromEntries(cards.map(x => [x.id, x]));
  assert.equal(c.total.value, 4);
  assert.equal(c.signups.value, 2); // u2 (20 ngày), u3 (3 ngày)
  assert.deepEqual([c.a2h.value, c.a2h.sub], [100, "1/1 nhiệm vụ"]);
  assert.equal(c.north.value, 1);
  // Chỉ tính thao tác do chính người đó làm: u1 (tạo nhóm, duyệt), u2 (bàn giao). u3 chỉ đăng ký + mở trang chính, u4 chỉ mở trang → không tính
  assert.equal(c.active.value, 2);
  const eff = Object.fromEntries(usageEffect(bk).map(x => [x.label, x.value]));
  assert.equal(eff["Đã bàn giao"], 1);
  assert.equal(eff["Đúng hạn"], 1);
});
test("Người đăng ký nhưng không làm gì không được tính là kích hoạt; không hoạt động 30 ngày", () => {
  const h = userHealth({ users, journey, biz, now: NOW });
  assert.deepEqual(h.notActivated.map(u => u.id).sort(), ["u2"]); // u3 chưa đủ 7 ngày, u1 & u4 tạo nhóm
  assert.deepEqual(h.inactive30.map(u => u.id).sort(), ["u4"]); // u1 có hoạt động 5 ngày trước
  assert.deepEqual(dauWauMau(journey, biz, NOW), { dau: 1, wau: 2, mau: 2 });
});
test("giữ chân D7 / D30 chỉ tính người đã đủ thời gian quan sát", () => {
  const r = cohortRetention({ users, journey, biz, weeks: 8, now: NOW });
  const u3week = r[r.length - 1];
  assert.equal(u3week.d7, null); // u3 mới 3 ngày
  const u2week = r.find(x => x.size && x.d7n === 1 && x.d30 == null);
  assert.ok(u2week, "tuần của u2 có D7, chưa có D30");
  assert.equal(u2week.d7, 100); // u2 tạo việc ngày thứ 7 sau đăng ký
});
test("tình trạng workspace: nhóm chưa giao việc = chưa kích hoạt", () => {
  const groups = [{ bid: "project_g1" }, { bid: "workspace_w1" }];
  const st = Object.fromEntries(workspaceStatus({ groups, biz, now: NOW }).map(x => [x.k, x.n]));
  assert.deepEqual(st, { active: 1, low: 0, stopped: 0, none: 1 });
});
test("tính năng: không có sự kiện bắt đầu thì không tính tỷ lệ hoàn thành; bỏ dở chưa đo thì nói rõ", () => {
  const f = Object.fromEntries(featureUsage({ journey, biz, from: at(30), to: new Date(NOW + 1).toISOString() }).map(x => [x.id, x]));
  assert.equal(f.signup.completion, 50);
  assert.equal(f.task_create.completion, null); // có sự kiện bắt đầu (assign_open) nhưng chưa có lượt mở trong kỳ
  assert.equal(f.task_assigned.completion, undefined);
  assert.equal(f.task_handed_over.uses, 2);
  const d = Object.fromEntries(dropoffs(journey, { from: at(30), to: new Date(NOW + 1).toISOString() }).map(x => [x.id, x]));
  assert.equal(d.signup.measured, true);
  assert.equal(d.signup.drop, 50);
  assert.equal(d.handover.measured, false);
  assert.match(d.payment.why, /Chưa có sự kiện bắt đầu/);
});
test("tài chính: doanh thu chỉ từ đơn đã thanh toán; không có quyền thì không hiện", () => {
  const ep = s => ({ tier: s?.tier || "free" });
  const groups = [{ bid: "a" }, { bid: "b" }];
  assert.equal(finance({ groups, plans: { a: { tier: "plus" } }, effectivePlan: ep, from: at(30), now: NOW }).noAccess, true);
  const f = finance({ groups, plans: { a: { tier: "plus" } }, effectivePlan: ep, orders: [{ status: "paid", paidAt: at(10), amount: 87000, months: 3 }, { status: "pending", amount: 29000, months: 1 }], payments: [{ at: at(2), result: "underpaid" }], from: at(30), now: NOW });
  assert.deepEqual([f.byPlan.plus, f.byPlan.free, f.upgrades, f.mrr, f.failed], [1, 1, 1, 29000, 1]);
  assert.equal(finance({ groups, plans: {}, effectivePlan: ep, orders: [], payments: [], from: at(30), now: NOW }).mrr, null);
});
test("sức khỏe hệ thống: không mặc định xanh khi chưa có dữ liệu", () => {
  const rows = Object.fromEntries(healthRows({ journey: [], svc: {}, sync: null, payEnabled: false, now: NOW }).map(r => [r.k, r.status]));
  assert.deepEqual(rows, { auth: "nomon", firestore: "nomon", functions: "none", vercel: "nomon", frontend: "nomon", analytics: "bad", payment: "none", notify: "nomon" });
});
test("Action Center và chất lượng dữ liệu", () => {
  const sync = { at: new Date(NOW - 3600000).toISOString(), scanned: 10, created: 0, existing: 10, skipped: { "x": 2 } };
  const items = actionItems({ users, biz, journey: [...journey, { e: "js_error", sid: "s1", at: at(0.1) }], sync, feedback: [{ status: "open" }, { status: "open", assignee: "a" }], logs: [{ action: "denied", at: at(1) }], authCount: 5, now: NOW });
  const keys = items.map(i => i.key);
  assert.deepEqual(keys, ["denied", "signup_mismatch", "errors_24h", "tickets_unassigned", "skipped_events"]);
  assert.equal(items.find(i => i.key === "tickets_unassigned").count, 1);
  const q = Object.fromEntries(dataQuality({ journey: [...journey, journey[0]], biz, users, authCount: 4, sync, now: NOW }).map(c => [c.k, c.status]));
  assert.deepEqual(q, { recon: "ok", sync: "ok", skipped: "warn", biz_schema: "ok", time: "ok", dup: "warn", ghost: "ok" });
});

test("hành trình mới: tạo nhóm, giao việc, bàn giao (bước cuối do máy chủ ghi), mời thành viên theo số lượt", () => {
  const j = [
    { e: "group_create_open", sid: "a", uid: "u9", at: at(2) }, { e: "group_create", sid: "a", uid: "u9", at: at(2) },
    { e: "group_create_open", sid: "b", uid: "u8", at: at(2) },
    { e: "handover_start", sid: "c", uid: "u2", at: at(4.01) },
    { e: "handover_start", sid: "d", uid: "u7", at: at(3) },
    { e: "invite_sent", sid: "a", uid: "u1", at: at(6) }, { e: "invite_sent", sid: "a", uid: "u1", at: at(6) }
  ];
  const joins = [...biz, { eventId: "j", eventName: "workspace_joined", userId: "u2", workspaceId: "project_g1", occurredAt: at(5), schemaVersion: 1, source: "live" }, { eventId: "j0", eventName: "workspace_joined", userId: "u1", workspaceId: "project_g1", occurredAt: at(39), schemaVersion: 1, source: "backfill" }];
  const d = Object.fromEntries(dropoffs(j, { from: at(30), to: new Date(NOW + 1).toISOString() }, joins).map(x => [x.id, x]));
  assert.deepEqual([d.workspace.measured, d.workspace.drop], [true, 50]);
  assert.deepEqual([d.handover.measured, d.handover.start, d.handover.done], [true, 2, 1]);
  assert.deepEqual([d.invite.measured, d.invite.start, d.invite.done, d.invite.drop], [true, 2, 1, 50]);
  assert.equal(d.assign.measured, false);
});
test("trạng thái tài khoản và tìm kiếm toàn cục", () => {
  const st = userStatuses({ users: [...users, { id: "u5", createdAt: at(50) }], journey, biz, internal: new Set(["u4"]), auth: { u1: { disabled: true } }, now: NOW });
  assert.deepEqual(Object.fromEntries(Object.entries(st).map(([k, v]) => [k, v.status])), { u1: "disabled", u2: "not_activated", u3: "new", u4: "internal", u5: "not_activated" });
  const r = searchAll("g1", { users, groups: [{ id: "g1", bid: "project_g1", name: "Nhóm A", kind: "project" }], biz });
  assert.equal(r[0].kind, "Workspace");
  assert.ok(r.some(x => x.kind === "Sự kiện" && x.title === "g1:c"));
  assert.deepEqual(searchAll("u", { users }), []);
});

test("hành trình tổng: mỗi người dừng ở mốc nào; nhóm trưởng tính qua việc nhóm mình", async () => {
  const { progressMap } = await import("../src/lib/adminInsights.js");
  const { steps, rows } = progressMap({ users, journey, biz, now: NOW });
  const by = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.equal(by.u1.furthest, 5); // u1 tạo nhóm, giao việc, duyệt
  assert.equal(by.u2.furthest, 5); // u2 bàn giao và được duyệt
  assert.equal(by.u3.furthest, 1); // chỉ vào trang chính
  assert.equal(by.u4.furthest, 2); // tạo workspace, chưa có việc
  assert.equal(by.u4.state, "stopped"); // u4 chỉ mở trang 2 ngày trước – không phải hoạt động hợp lệ; tạo nhóm 34 ngày trước
  assert.equal(by.u3.state, "moving");
  assert.deepEqual(steps.map(s => s.reached), [4, 4, 3, 2, 2, 2]);
  assert.deepEqual(steps.map(s => s.here), [0, 1, 1, 0, 0, 2]);
});

test("phản hồi Admin: tài khoản ≠ đăng ký ≠ hoạt động; được giao việc không phải là hoạt động", async () => {
  const { execKpis: ek, workspaceStages, taskBreakdown } = await import("../src/lib/adminInsights.js");
  // 3 người cùng đăng ký trong kỳ; chỉ 1 người tự làm việc, 1 người chỉ được giao việc, 1 người chỉ mở trang
  const U = [{ id: "a", createdAt: at(5) }, { id: "b", createdAt: at(5) }, { id: "c", createdAt: at(5) }];
  const B = [
    ...U.map(u => ({ eventId: `s${u.id}`, eventName: "signup_completed", userId: u.id, occurredAt: u.createdAt })),
    { eventId: "g", eventName: "group_created", userId: "a", workspaceId: "project_x", occurredAt: at(4) },
    { eventId: "t", eventName: "task_assigned", userId: "b", workspaceId: "project_x", occurredAt: at(3), meta: { task: "t1", due: "2026-11-01" } }
  ];
  const J = [{ e: "signup_ok", sid: "c1", uid: "c", at: at(5) }, { e: "dashboard", sid: "c1", uid: "c", at: at(5) }, { e: "page", sid: "b1", uid: "b", at: at(2) }];
  const top = Object.fromEntries(ek({ users: U, journey: J, biz: B, days: 30, now: NOW, alerts: 2 }).top.map(x => [x.id, x]));
  assert.deepEqual([top.total.value, top.signups.value, top.active.value], [3, 3, 1]);
  assert.match(top.active.sub, /1 có thao tác · 2 chỉ mở xem/);
  assert.equal(top.inactive30.value, null); // chưa ai đủ 30 ngày tuổi → không ghi 0 sai nghĩa
  assert.equal(top.alerts.value, 2);
  // Workspace: giai đoạn xa nhất
  const ws = workspaceStages({ groups: [{ bid: "project_x" }, { bid: "project_y" }], biz: B, now: NOW });
  assert.deepEqual(ws.stages.map(s => s.n), [1, 1, 0, 0]); // y chỉ mới tạo, x đã giao việc
  // Việc giao trong kỳ: hạn 01/11 đã qua, chưa bàn giao → quá hạn
  const tb = taskBreakdown({ biz: B, from: at(30), to: new Date(NOW + 1).toISOString(), now: NOW });
  assert.equal(tb.total, 1);
  assert.equal(tb.rows.find(r => r.k === "overdue").n, 1);
  const tb2 = taskBreakdown({ biz, from: at(30), to: new Date(NOW + 1).toISOString(), now: NOW });
  assert.equal(tb2.rows.find(r => r.k === "approved").n, 1); // bàn giao 2 lần, được duyệt → 1 việc đã duyệt
});
