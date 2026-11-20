// ONTA Admin V5.0 – CMS, Cài đặt hệ thống, phê duyệt, đa môi trường, vòng đời workspace, hiệu quả vận hành Admin, KPI 5 trạng thái.
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULTS, mergeContent, validate, canEditCms, canPublishCms, faqFor, annState, activeAnnouncements, pushVersion, nextVersion, MAX_VERSIONS, parseRich, boldParts, move } from "../src/lib/cms.js";
import { withDefaults, validateSettings, changesOf, flagOn, bucketOf, sitemapXml } from "../src/lib/siteConfig.js";
import { growthSeries, canApprove, approvalExpired, adminOpsMetrics, workspaceRows, lifecycleFunnel, loginStats, sessionRows, sessionAnomalies, inEnv, envOfEvent, normIncident, isOpenIncident, isConfirmed, ticketOverdue } from "../src/lib/adminV5.js";
import { execKpis, kpiDisplayState } from "../src/lib/adminInsights.js";
import { envOf } from "../src/lib/tracker.js";

const NOW = Date.parse("2026-11-17T12:00:00Z");

// ---------- CMS ----------
test("CMS: chưa xuất bản → website dùng nội dung mặc định; xuất bản thiếu trường → lấy mặc định", () => {
  assert.equal(mergeContent("home", null).heroTitle, DEFAULTS.home.heroTitle);
  const m = mergeContent("home", { heroTitle: "Tiêu đề mới" });
  assert.equal(m.heroTitle, "Tiêu đề mới");
  assert.equal(m.ctaLabel, DEFAULTS.home.ctaLabel);
  assert.equal(mergeContent("pricing", { planDesc: { plus: "X" } }).planDesc.free, ""); // gộp sâu một cấp
});
test("CMS: FAQ ẩn / xoá mềm không hiển thị, sắp xếp theo thứ tự", () => {
  const c = { items: [{ id: "a", q: "1", a: "x", cat: "home", order: 2 }, { id: "b", q: "2", a: "x", cat: "home", order: 1 }, { id: "c", q: "3", a: "x", cat: "home", hidden: true, order: 0 }, { id: "d", q: "4", a: "x", cat: "home", deleted: true, order: 0 }, { id: "e", q: "5", a: "x", cat: "pricing", order: 0 }] };
  assert.deepEqual(faqFor(c, "home").map(x => x.id), ["b", "a"]);
  assert.deepEqual(move(c.items.filter(x => x.cat === "home"), "a", -1).find(x => x.id === "a").order < move(c.items.filter(x => x.cat === "home"), "a", -1).find(x => x.id === "b").order, true);
});
test("CMS: thông báo lên lịch / hết hạn / thu hồi", () => {
  const base = { id: "1", title: "T", ready: true };
  assert.equal(annState({ ...base, startAt: "2026-11-18T00:00:00Z" }, NOW), "scheduled");
  assert.equal(annState({ ...base, endAt: "2026-11-16T00:00:00Z" }, NOW), "ended");
  assert.equal(annState({ ...base, revoked: true }, NOW), "revoked");
  assert.equal(annState({ ...base, ready: false }, NOW), "draft");
  assert.equal(activeAnnouncements({ items: [base, { ...base, id: "2", revoked: true }] }, NOW).length, 1);
});
test("CMS: kiểm tra trước khi xuất bản", () => {
  assert.deepEqual(validate("home", DEFAULTS.home), []);
  assert.ok(validate("home", { ...DEFAULTS.home, heroTitle: "" }).length);
  assert.ok(validate("home", { ...DEFAULTS.home, ctaLink: "https://lua-dao.example" }).some(x => /bắt đầu bằng \//.test(x)));
  assert.ok(validate("privacy", { ...DEFAULTS.privacy, effectiveDate: "17/11" }).some(x => /Ngày hiệu lực/.test(x)));
  assert.ok(validate("announcements", { items: [{ id: "x", title: "A", startAt: "2026-11-18T00:00:00Z", endAt: "2026-11-17T00:00:00Z" }] }).some(x => /sau thời điểm bắt đầu/.test(x)));
  assert.deepEqual(validate("faq", DEFAULTS.faq), []);
  assert.deepEqual(validate("help", DEFAULTS.help), []);
});
test("CMS: quyền – pháp lý / giá chỉ Super Admin xuất bản; Support được cấp chỉ sửa, không xuất bản", () => {
  assert.equal(canEditCms("analyst", ["cms"]), false);
  assert.equal(canEditCms("support", []), false);
  assert.equal(canEditCms("support", ["cms"]), true);
  assert.equal(canPublishCms("support", ["cms"], "home"), false);
  assert.equal(canPublishCms("ops", ["cms"], "home"), true);
  assert.equal(canPublishCms("ops", ["cms"], "pricing"), false);
  assert.equal(canPublishCms("ops", ["cms"], "privacy"), false);
  assert.equal(canPublishCms("super", [], "terms"), true);
});
test("CMS: lịch sử phiên bản tăng dần, giữ tối đa 20", () => {
  let v = [];
  for (let i = 0; i < 25; i++) v = pushVersion(v, { v: nextVersion(v), content: {} });
  assert.equal(v.length, MAX_VERSIONS);
  assert.equal(v[0].v, 25);
});
test("CMS: văn bản định dạng an toàn – không có HTML thô", () => {
  const b = parseRich("## Mục\nĐoạn **đậm**\n- một\n- hai\n<script>alert(1)</script>");
  assert.deepEqual(b.map(x => x.t), ["h", "p", "ul", "p"]);
  assert.equal(b[2].items.length, 2);
  assert.equal(b[3].text, "<script>alert(1)</script>"); // hiển thị như chữ, React tự escape
  assert.deepEqual(boldParts("a **b** c"), [{ b: false, s: "a " }, { b: true, s: "b" }, { b: false, s: " c" }]);
});

// ---------- Cài đặt hệ thống ----------
test("Cài đặt: gộp mặc định, email hỗ trợ cũ được giữ", () => {
  const c = withDefaults({ supportEmail: "a@b.vn", brand: { name: "ONTA X" } });
  assert.equal(c.brand.name, "ONTA X");
  assert.equal(c.brand.supportEmail, "a@b.vn");
  assert.equal(c.signup.open, true);
});
test("Cài đặt: kiểm tra dữ liệu trước khi lưu", () => {
  assert.ok(validateSettings("brand", { name: "" }).length);
  assert.ok(validateSettings("brand", { name: "ONTA", supportEmail: "sai" }).some(x => /Email/.test(x)));
  assert.ok(validateSettings("brand", { name: "ONTA", color: "red" }).some(x => /#RRGGBB/.test(x)));
  assert.ok(validateSettings("maintenance", { on: true, message: "" }).length);
  assert.ok(validateSettings("signup", { open: true, education: false, work: false, family: false }).length);
  assert.ok(validateSettings("flags", { checkout: { scope: "percent", pct: 0 } }).length);
  assert.ok(validateSettings("flags", { khong_co: { scope: "all" } }).length);
  assert.deepEqual(validateSettings("data", { retentionDays: 180 }), []);
});
test("Cài đặt: Audit ghi giá trị trước → sau", () => {
  const ch = changesOf({ brand: { name: "ONTA", color: "" } }, { brand: { name: "ONTA 2", color: "" } });
  assert.deepEqual(ch, [{ path: "brand.name", from: "ONTA", to: "ONTA 2" }]);
  assert.equal(changesOf({ a: { logo: "" } }, { a: { logo: "data:image/png;base64,xxx" } })[0].to, "(ảnh tải lên)");
});
test("Feature flag: chưa cấu hình = bật; tắt; chỉ admin; phát hành theo % ổn định theo UID", () => {
  assert.equal(flagOn({}, "checkout"), true);
  assert.equal(flagOn({ flags: { checkout: { scope: "off" } } }, "checkout", { isAdmin: true }), false);
  assert.equal(flagOn({ flags: { checkout: { scope: "admins" } } }, "checkout", { uid: "u1" }), false);
  assert.equal(flagOn({ flags: { checkout: { scope: "admins" } } }, "checkout", { isAdmin: true }), true);
  const uid = "user-abc";
  const cfg = pct => ({ flags: { checkout: { scope: "percent", pct } } });
  assert.equal(flagOn(cfg(bucketOf(uid) + 1), "checkout", { uid }), true);
  assert.equal(flagOn(cfg(bucketOf(uid)), "checkout", { uid }), false);
  assert.match(sitemapXml("https://x.vn", "2026-11-17"), /https:\/\/x\.vn\/#\/bang-gia/);
});

// ---------- Phê duyệt ----------
test("Phê duyệt: người đề nghị không tự duyệt khi có Super Admin khác; chỉ 1 Super Admin → tự xác nhận (ghi rõ)", () => {
  const req = { status: "pending", requestedBy: "a", requestedAt: "2026-11-17T00:00:00Z" };
  assert.equal(canApprove(req, { id: "a", role: "super" }, 2).ok, false);
  assert.equal(canApprove(req, { id: "b", role: "super" }, 2).ok, true);
  assert.deepEqual(canApprove(req, { id: "a", role: "super" }, 1), { ok: true, self: true });
  assert.equal(canApprove(req, { id: "b", role: "ops" }, 2).ok, false);
  assert.equal(canApprove({ ...req, status: "done" }, { id: "b", role: "super" }, 2).ok, false);
  assert.equal(approvalExpired(req, Date.parse("2026-11-25T00:00:00Z")), true);
});

// ---------- Đa môi trường ----------
test("Đa môi trường: Production không cộng sự kiện Staging / Development; sự kiện cũ = Production", () => {
  assert.equal(envOf("onta-app.vercel.app"), "prod");
  assert.equal(envOf("localhost"), "dev");
  assert.equal(envOf("uniplan-git-abc.vercel.app"), "stg");
  const ev = [{ e: "page" }, { e: "page", env: "prod" }, { e: "page", env: "stg" }, { e: "page", env: "dev" }];
  assert.equal(ev.filter(inEnv("prod")).length, 2);
  assert.equal(envOfEvent({}), "prod");
});

// ---------- Workspace ----------
test("Workspace: vòng đời là các mốc theo thời gian; hoạt động chỉ tính thao tác của người dùng", () => {
  const groups = [{ bid: "project_1", kind: "project", memberCount: 3, createdAt: "2026-10-01T00:00:00Z" }, { bid: "workspace_2", kind: "work", memberCount: 1, createdAt: "2026-11-01T00:00:00Z" }];
  const biz = [
    { workspaceId: "project_1", eventName: "task_assigned", initiatorType: "user", actorId: "lead", schemaVersion: 2, occurredAt: "2026-11-10T00:00:00Z" },
    { workspaceId: "project_1", eventName: "task_handed_over", initiatorType: "user", actorId: "m", schemaVersion: 2, occurredAt: "2026-11-12T00:00:00Z" },
    { workspaceId: "workspace_2", eventName: "rescue_opened", initiatorType: "system", actorId: "", schemaVersion: 2, occurredAt: "2026-11-15T00:00:00Z" }
  ];
  const rows = workspaceRows({ groups, biz, days: 30, now: NOW });
  const p1 = rows.find(r => r.g.bid === "project_1"), w2 = rows.find(r => r.g.bid === "workspace_2");
  assert.equal(p1.activity, "active");
  assert.deepEqual([p1.stages.members, p1.stages.assigned, p1.stages.handed, p1.stages.approved], [true, true, true, false]);
  assert.equal(w2.activity, "idle"); // chỉ có sự kiện hệ thống → không phải hoạt động
  assert.deepEqual(lifecycleFunnel(rows).map(s => s.n), [2, 1, 1, 1, 0, 0]);
});

// ---------- Phiên & đăng nhập ----------
test("Phiên: đếm đăng nhập thành công / thất bại, mã lỗi, phiên bất thường", () => {
  const j = [...Array(6)].map((_, i) => ({ e: "login_fail", sid: "s1", at: `2026-11-17T0${i}:00:00Z`, err: "auth/wrong-password" })).concat([{ e: "login_ok", sid: "s2", uid: "u1", at: "2026-11-17T09:00:00Z" }]);
  const ls = loginStats(j);
  assert.deepEqual([ls.ok, ls.fail, ls.codes[0][0]], [1, 6, "auth/wrong-password"]);
  const rows = sessionRows(j, [{ sid: "s2", uid: "u1", lastAt: "2026-11-17T11:59:00Z", startedAt: "2026-11-17T09:00:00Z", dev: "d" }]);
  assert.equal(rows.find(r => r.sid === "s2").heartbeat, "2026-11-17T11:59:00Z");
  assert.ok(sessionAnomalies(rows, j, NOW).some(a => a.sid === "s1"));
});

// ---------- Sự cố & hiệu quả vận hành Admin ----------
test("Sự cố: trạng thái cũ chuyển sang quy trình 7 bước; Phát hiện = cảnh báo nghi ngờ", () => {
  assert.equal(normIncident("new"), "detected");
  assert.equal(normIncident("fixed"), "closed");
  assert.equal(isConfirmed("detected"), false);
  assert.equal(isConfirmed("investigating"), true);
  assert.equal(isOpenIncident("closed"), false);
  assert.equal(isOpenIncident("verifying"), true);
});
test("Hiệu quả vận hành Admin: MTTR, ticket quá hạn, lỗi tái diễn, phê duyệt chờ", () => {
  const errors = [{ id: "E1", first: "2026-11-10T00:00:00Z", last: "2026-11-10T05:00:00Z" }, { id: "E2", first: "2026-11-10T00:00:00Z", last: "2026-11-16T00:00:00Z" }];
  const states = { E1: { status: "closed", at: "2026-11-10T10:00:00Z" }, E2: { status: "closed", at: "2026-11-11T00:00:00Z" } };
  const tickets = [{ status: "open", at: "2026-11-01T00:00:00Z" }, { status: "open", at: "2026-11-17T00:00:00Z", due: "2026-11-20" }, { status: "done", at: "2026-11-10T00:00:00Z", doneAt: "2026-11-10T06:00:00Z" }];
  const m = adminOpsMetrics({ errors, states, tickets, approvals: [{ status: "pending" }], now: NOW });
  assert.equal(m.recurring, 1); // E2 xuất hiện lại sau khi đóng
  assert.equal(m.overdueTickets, 1);
  assert.equal(m.ticketHours, 6);
  assert.equal(m.pendingApprovals, 1);
  assert.equal(m.mttrHours, 24);
  assert.equal(ticketOverdue({ status: "open", due: "2026-11-16", at: "2026-11-15T00:00:00Z" }, NOW), true);
});

// ---------- KPI: 5 trạng thái, so sánh cùng kỳ ----------
test("KPI: chưa đủ dữ liệu ≠ chưa đo ≠ 0; cùng kỳ năm trước khi chưa có dữ liệu → không so sánh", () => {
  const users = [{ id: "u1", createdAt: "2026-11-10T00:00:00Z" }];
  const journey = [{ e: "click", uid: "u1", sid: "s", at: "2026-11-15T00:00:00Z" }];
  const k = Object.fromEntries(execKpis({ users, journey, biz: [], days: 30, now: NOW, compare: "yoy", dataStart: "2026-11-01T00:00:00Z" }).top.map(x => [x.id, x]));
  assert.equal(k.active.change, null);
  assert.equal(k.active.insufficient, true);
  assert.equal(kpiDisplayState(k.inactive30).label, "Chưa đủ dữ liệu"); // chưa ai đủ 30 ngày tuổi
  assert.equal(kpiDisplayState({ value: null }).label, "Chưa đo");
  assert.equal(kpiDisplayState({ value: 0, needs: ["journey"] }, { journey: "invalid-argument" }).label, "Lỗi dữ liệu");
  assert.equal(kpiDisplayState({ value: 0 }).label, "Đã xác minh");
  const prev = Object.fromEntries(execKpis({ users, journey, biz: [], days: 7, now: NOW }).top.map(x => [x.id, x]));
  assert.equal(prev.active.change, 1); // 1 người kỳ này, 0 kỳ trước – so với kỳ trước bình thường
});

test("Biểu đồ tăng trưởng theo ngày lịch: điểm cuối là hôm nay, gồm cả hoạt động sáng nay", () => {
  const now = new Date(2026, 10, 18, 19, 0).getTime();
  const today9 = new Date(2026, 10, 18, 9, 0).toISOString();
  const s = growthSeries({ users: [{ id: "u", createdAt: today9 }], journey: [{ e: "click", uid: "u", sid: "s", at: today9 }], biz: [], days: 30, now });
  assert.equal(s.length, 30);
  assert.equal(s[29].day, "18/11");
  assert.equal(s[29].signups, 1);
  assert.equal(s[29].active, 1);
  assert.equal(s[28].active, 0);
});

test("Xem lại DAU / WAU / MAU ngày bất kỳ (ngày lịch giờ VN) và D1 thật theo từng ngày bắt đầu", async () => {
  const { activityHistory, d1Cohorts, activityByDay, dauWauMauOn } = await import("../src/lib/adminInsights.js");
  const L = (d, h) => new Date(2026, 10, d, h, 0).toISOString(); // giờ địa phương
  const j = [
    { e: "click", uid: "a", sid: "1", at: L(18, 9) }, { e: "click", uid: "b", sid: "2", at: L(18, 23) },
    { e: "click", uid: "a", sid: "3", at: L(19, 8) },                      // a quay lại D1, b không
    { e: "click", uid: "c", sid: "4", at: L(19, 10) }, { e: "click", uid: "c", sid: "5", at: L(20, 7) }, // c bắt đầu 19, quay lại 20
    { e: "page", uid: "d", sid: "6", at: L(19, 11) }                       // chỉ mở trang → không tính
  ];
  const byDay = activityByDay(j, []);
  assert.deepEqual([dauWauMauOn(byDay, "2026-11-19").dau, dauWauMauOn(byDay, "2026-11-19").wau], [2, 3]);
  const h = activityHistory(j, [], { to: "2026-11-20", days: 3 });
  assert.deepEqual(h.map(x => [x.day, x.dau]), [["2026-11-18", 2], ["2026-11-19", 2], ["2026-11-20", 1]]);
  const r = d1Cohorts({ journey: j, biz: [], today: "2026-11-21" });
  const by = Object.fromEntries(r.rows.map(x => [x.day, x]));
  assert.deepEqual([by["2026-11-18"].n, by["2026-11-18"].back, by["2026-11-18"].rate], [2, 1, 50]);
  assert.deepEqual([by["2026-11-19"].n, by["2026-11-19"].back], [1, 1]);
  assert.equal(r.total.rate, 66.7);
  assert.equal(d1Cohorts({ journey: j, biz: [], today: "2026-11-20" }).rows.find(x => x.day === "2026-11-19").state, "measuring"); // ngày 20 chưa hết
});
