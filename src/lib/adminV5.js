// ONTA Admin V5.0 – phần tính toán cho các trang mới: phiên & đăng nhập, danh sách / vòng đời workspace, tăng trưởng,
// hiệu quả vận hành của đội Admin, quy trình phê duyệt, vòng đời dữ liệu, đa môi trường. Chỉ dữ liệu thật; thiếu → null.
import { actorOf, activityLog, activeIn, visitLog } from "./adminInsights.js";

const DAY = 86400000;
const ms = s => Date.parse(s);
const pct = (k, n) => (n ? Math.round((k / n) * 1000) / 10 : null);
const ddmm = t => { const d = new Date(t); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; };

// ---------- Đa môi trường ----------
export const ENVS = [["prod", "Production"], ["stg", "Staging"], ["dev", "Development"]];
/** Sự kiện cũ (trước khi ghi env) đều đến từ onta-app → coi là Production. */
export const envOfEvent = e => e?.env || "prod";
export const inEnv = env => e => envOfEvent(e) === env;

// ---------- 02.2 Phiên & đăng nhập ----------
export const LOGIN_METHOD = { password: "Email & mật khẩu" };
export function loginStats(journey = [], { from, to } = {}) {
  const inP = e => (!from || e.at >= from) && (!to || e.at < to);
  const ok = journey.filter(e => e.e === "login_ok" && inP(e)), fail = journey.filter(e => e.e === "login_fail" && inP(e));
  const signOk = journey.filter(e => e.e === "signup_ok" && inP(e)), signFail = journey.filter(e => e.e === "signup_fail" && inP(e));
  const codes = {};
  [...fail, ...signFail].forEach(e => { const k = e.err || "không rõ"; codes[k] = (codes[k] || 0) + 1; });
  const lastLogin = {};
  journey.filter(e => e.e === "login_ok" && e.uid).forEach(e => { if (!lastLogin[e.uid] || e.at > lastLogin[e.uid]) lastLogin[e.uid] = e.at; });
  return { ok: ok.length, fail: fail.length, signOk: signOk.length, signFail: signFail.length, failRate: pct(fail.length, ok.length + fail.length), codes: Object.entries(codes).sort((a, b) => b[1] - a[1]), lastLogin };
}

/** Mỗi phiên (session ID) – từ hành trình + heartbeat. */
export function sessionRows(journey = [], presence = []) {
  const m = {};
  for (const e of journey) {
    if (!e.sid) continue;
    const s = (m[e.sid] ||= { sid: e.sid, uid: "", first: e.at, last: e.at, events: 0, dev: e.dev || "", errors: 0, loginFail: 0, env: e.env || "prod", v: e.v || "" });
    if (e.uid) s.uid = e.uid;
    if (e.at < s.first) s.first = e.at; if (e.at > s.last) s.last = e.at;
    s.events++;
    if (/error/.test(e.e)) s.errors++;
    if (e.e === "login_fail") s.loginFail++;
  }
  for (const p of presence) {
    const s = (m[p.sid] ||= { sid: p.sid, uid: p.uid || "", first: p.startedAt, last: p.lastAt, events: 0, dev: p.dev || "", errors: 0, loginFail: 0, env: p.env || "prod", v: "" });
    s.heartbeat = p.lastAt; s.br = p.br || ""; s.state = p.state; s.page = p.page;
    if (p.uid) s.uid = p.uid;
  }
  return Object.values(m).sort((a, b) => String(b.heartbeat || b.last).localeCompare(String(a.heartbeat || a.last)));
}

/** Phiên có dấu hiệu bất thường – chỉ là cảnh báo nghi ngờ, cần Admin xác nhận. */
export function sessionAnomalies(rows = [], journey = [], now = Date.now()) {
  const out = [];
  rows.filter(s => s.loginFail >= 5).forEach(s => out.push({ sid: s.sid, uid: s.uid, why: `${s.loginFail} lần đăng nhập thất bại trong một phiên` }));
  rows.filter(s => s.errors >= 5).forEach(s => out.push({ sid: s.sid, uid: s.uid, why: `${s.errors} lỗi kỹ thuật trong một phiên` }));
  const perUser = {};
  rows.filter(s => s.uid && s.heartbeat && now - ms(s.heartbeat) < 150000).forEach(s => { (perUser[s.uid] ||= []).push(s); });
  Object.entries(perUser).filter(([, l]) => new Set(l.map(s => s.dev)).size >= 3).forEach(([uid, l]) => out.push({ sid: l[0].sid, uid, why: `Một tài khoản đang mở ${l.length} phiên trên ${new Set(l.map(s => s.dev)).size} loại thiết bị cùng lúc` }));
  const fails = journey.filter(e => e.e === "login_fail" && now - ms(e.at) < DAY);
  if (fails.length >= 20) out.push({ sid: "", uid: "", why: `${fails.length} lần đăng nhập thất bại trong 24 giờ trên toàn hệ thống` });
  return out;
}

// ---------- 02.3 Workspace & thành viên · 04.6 Phân tích workspace ----------
export const WS_LIFECYCLE = [["created", "Workspace được tạo"], ["members", "Có thành viên tham gia"], ["assigned", "Có công việc được giao"], ["handed", "Có bàn giao hợp lệ"], ["approved", "Có bàn giao được duyệt"], ["retained", "Tiếp tục hoạt động ở kỳ sau"]];
export const WS_ACTIVITY = { active: "Đang hoạt động", idle: "Chưa có hoạt động", stopped: "Không còn sử dụng", risk: "Có nguy cơ ngừng dùng" };
/**
 * Mỗi workspace: mốc vòng đời đã đạt (theo thời gian, không phải 1 trạng thái), mức hoạt động trong kỳ, gói, cờ thử nghiệm, ticket.
 * Hoạt động = sự kiện nghiệp vụ do NGƯỜI DÙNG thực hiện (actorId), không tính sự kiện hệ thống / thụ động.
 */
export function workspaceRows({ groups = [], biz = [], plans = {}, effectivePlan, testGroups = new Set(), feedback = [], days = 30, now = Date.now() }) {
  const from = now - days * DAY, prevFrom = from - days * DAY;
  const by = {};
  for (const e of biz) if (e.workspaceId) (by[e.workspaceId] ||= []).push(e);
  return groups.map(g => {
    const evs = by[g.bid] || [];
    const has = n => evs.some(e => e.eventName === n);
    const acts = evs.filter(e => actorOf(e)).map(e => ms(e.occurredAt)).filter(Number.isFinite);
    const last = acts.length ? Math.max(...acts) : null;
    const cur = acts.some(t => t >= from), prev = acts.some(t => t >= prevFrom && t < from);
    const stages = { created: true, members: (g.memberCount || 0) > 1 || has("workspace_joined"), assigned: has("task_assigned"), handed: has("task_handed_over"), approved: has("task_approved"), retained: cur && prev };
    const age = g.createdAt ? (now - ms(g.createdAt)) / DAY : null;
    const activity = cur ? (prev || age == null || age < 2 * days ? "active" : "active") : !last ? "idle" : now - last > 30 * DAY ? "stopped" : "risk";
    const plan = effectivePlan ? effectivePlan(plans[g.bid]) : { tier: "free" };
    const tickets = feedback.filter(f => f.workspaceId === g.bid && f.status !== "done").length;
    return { g, stages, reached: WS_LIFECYCLE.filter(([k]) => stages[k]).length, activity, last: last ? new Date(last).toISOString() : "", plan, test: testGroups.has(g.bid), tickets };
  });
}
export function lifecycleFunnel(rows = []) {
  return WS_LIFECYCLE.map(([k, label]) => ({ k, label, n: rows.filter(r => r.stages[k]).length, rate: pct(rows.filter(r => r.stages[k]).length, rows.length) }));
}
/** Workspace mới theo tuần. */
export function newWorkspacesByWeek(groups = [], weeks = 8, now = Date.now()) {
  return [...Array(weeks)].map((_, i) => { const to = now - (weeks - 1 - i) * 7 * DAY, f = to - 7 * DAY; return { week: ddmm(f + DAY), n: groups.filter(g => g.createdAt && ms(g.createdAt) >= f && ms(g.createdAt) < to).length }; });
}

// ---------- 04.1 Người dùng & tăng trưởng ----------
/** Theo ngày: đăng ký mới, người truy cập, người tương tác (có thao tác thật), người mới / quay lại, người kích hoạt. */
export function growthSeries({ users = [], journey = [], biz = [], days = 30, now = Date.now() }) {
  const vis = visitLog(journey), act = activityLog(journey, biz);
  const firstAct = {};
  for (const [u, t] of act) if (!firstAct[u] || t < firstAct[u]) firstAct[u] = t;
  const actFirstBiz = {};
  for (const e of biz) { const u = actorOf(e); const t = ms(e.occurredAt); if (u && Number.isFinite(t) && (!actFirstBiz[u] || t < actFirstBiz[u])) actFirstBiz[u] = t; }
  // Theo NGÀY LỊCH (giờ máy admin = giờ Việt Nam): điểm cuối luôn là hôm nay (tính tới hiện tại), nhãn = đúng ngày đó
  const n = Math.max(1, Math.min(Math.round(days), 90));
  const end0 = new Date(now); end0.setHours(24, 0, 0, 0);
  return [...Array(n)].map((_, i) => {
    const to = end0.getTime() - (n - 1 - i) * DAY, f = to - DAY;
    const a = activeIn(act, f, to);
    return {
      day: ddmm(f), signups: users.filter(u => u.createdAt && ms(u.createdAt) >= f && ms(u.createdAt) < to).length,
      visitors: activeIn(vis, f, to).size, active: a.size,
      newUsers: [...a].filter(u => firstAct[u] >= f).length, returning: [...a].filter(u => firstAct[u] < f).length,
      activated: Object.values(actFirstBiz).filter(t => t >= f && t < to).length
    };
  });
}
export function growthCompare(series) {
  const half = Math.floor(series.length / 2);
  const sum = (arr, k) => arr.reduce((s, d) => s + d[k], 0);
  const a = series.slice(half), b = series.slice(0, half);
  return Object.fromEntries(["signups", "active", "activated"].map(k => { const cur = sum(a, k), prev = sum(b, k); return [k, { cur, prev, change: prev ? Math.round(((cur - prev) / prev) * 1000) / 10 : null }]; }));
}

// ---------- Hiệu quả vận hành của đội Admin ----------
/**
 * Thời gian giải quyết sự cố (MTTR), ticket quá hạn, yêu cầu chờ xử lý, lỗi tái diễn, phê duyệt chờ.
 * errors: [{id, first}] · states: adminConfig/errors · tickets: feedback · approvals: danh sách yêu cầu phê duyệt.
 */
export function adminOpsMetrics({ errors = [], states = {}, tickets = [], approvals = [], actions = {}, now = Date.now() }) {
  const closed = errors.map(g => ({ g, s: states[g.id] || {} })).filter(({ s }) => ["closed", "fixed"].includes(s.status) && s.at);
  const hrs = closed.map(({ g, s }) => (ms(s.at) - ms(g.first)) / 3600000).filter(h => h >= 0);
  const median = hrs.length ? [...hrs].sort((a, b) => a - b)[Math.floor(hrs.length / 2)] : null;
  const recurring = errors.filter(g => { const s = states[g.id]; return s && ["closed", "fixed"].includes(s.status) && s.at && g.last > s.at; }).length;
  const today = new Date(now).toISOString().slice(0, 10);
  const openT = tickets.filter(t => t.status !== "done");
  const overdue = openT.filter(t => (t.due ? t.due < today : now - ms(t.at) > 3 * DAY));
  const doneT = tickets.filter(t => t.status === "done" && t.doneAt);
  const tHrs = doneT.map(t => (ms(t.doneAt) - ms(t.at)) / 3600000).filter(h => h >= 0);
  const pendingApprovals = approvals.filter(a => a.status === "pending").length;
  const unowned = Object.values(actions || {}).length;
  return {
    mttrHours: median == null ? null : Math.round(median * 10) / 10, closedIncidents: closed.length, recurring,
    openTickets: openT.length, overdueTickets: overdue.length, ticketHours: tHrs.length ? Math.round((tHrs.reduce((s, h) => s + h, 0) / tHrs.length) * 10) / 10 : null,
    unassignedTickets: openT.filter(t => !t.assignee).length, pendingApprovals, trackedActions: unowned,
    pending: openT.length + pendingApprovals
  };
}

// ---------- Quy trình phê duyệt thay đổi nhạy cảm ----------
export const APPROVAL_KINDS = {
  setrole: "Thay đổi quyền Admin",
  security: "Thay đổi cấu hình bảo mật / dữ liệu",
  export_large: "Xuất dữ liệu lớn",
  cms_sensitive: "Xuất bản nội dung pháp lý / giá"
};
export const APPROVAL_STATUS = { pending: "Chờ phê duyệt", approved: "Đã phê duyệt", rejected: "Từ chối", done: "Đã thực hiện", expired: "Hết hạn" };
export const LARGE_EXPORT = 500; // xuất từ 500 dòng dữ liệu cá nhân trở lên phải được phê duyệt
/**
 * Ai được phê duyệt: Super Admin KHÁC người đề nghị. Nếu hệ thống chỉ có 1 Super Admin thì người đó tự xác nhận
 * (bắt buộc gõ lại câu xác nhận + lý do) và nhật ký ghi rõ "tự phê duyệt – chỉ có 1 Super Admin".
 */
export function canApprove(req, me, superCount = 1) {
  if (!req || req.status !== "pending") return { ok: false, why: "Yêu cầu không còn chờ phê duyệt" };
  if (me.role !== "super") return { ok: false, why: "Chỉ Super Admin được phê duyệt" };
  if (req.requestedBy === me.id && superCount > 1) return { ok: false, why: "Người đề nghị không tự phê duyệt khi còn Super Admin khác" };
  return { ok: true, self: req.requestedBy === me.id };
}
export const approvalExpired = (req, now = Date.now()) => req.status === "pending" && now - ms(req.requestedAt) > 7 * DAY;

// ---------- Vòng đời dữ liệu (đúng với những gì ONTA đang làm) ----------
export const DATA_LIFECYCLE = [
  { what: "Tài khoản bị vô hiệu hoá", how: "Giữ nguyên dữ liệu, người dùng không đăng nhập được; khôi phục được bất cứ lúc nào.", mode: "auto", where: "Admin → Quản lý tài khoản" },
  { what: "Người dùng yêu cầu xoá tài khoản", how: "Tiếp nhận qua Góp ý → loại Tài khoản → xác minh đúng chủ tài khoản → vô hiệu hoá → xoá thông tin cá nhân → phản hồi. Dữ liệu đã tạo trong nhóm thuộc về nhóm và được giữ lại cho nhóm.", mode: "manual", where: "06.4 → Yêu cầu dữ liệu" },
  { what: "Người dùng yêu cầu xuất dữ liệu", how: "Xác minh chủ tài khoản → xuất hồ sơ, nhóm tham gia, việc được giao → gửi qua email hỗ trợ. Ghi Audit Log.", mode: "manual", where: "06.4 → Yêu cầu dữ liệu" },
  { what: "Nhóm học tập bị giải tán", how: "Ẩn ngay với thành viên; sau 7 ngày máy chủ xoá sạch nhóm, việc, tài liệu, tệp (lịch 8:00 hằng ngày) và ghi nhật ký.", mode: "auto", where: "api/daily-nudges.js" },
  { what: "Thành viên rời / bị xoá khỏi nhóm", how: "Mất quyền xem nhóm ngay (Firestore Rules); việc đã làm giữ lại trong lịch sử nhóm.", mode: "auto", where: "firestore.rules" },
  { what: "Sự kiện hành vi (journey, presence)", how: "Lưu lại để phân tích; Admin đọc theo “Thời hạn phân tích” trong Cài đặt. Không chứa nội dung bài, tên nhóm, email.", mode: "auto", where: "07.5 Bảo trì & cấu hình vận hành" },
  { what: "Nhật ký quản trị (Audit Log)", how: "Chỉ thêm, không sửa, không xoá (Firestore Rules).", mode: "auto", where: "06.3 Nhật ký kiểm toán" },
  { what: "Hết hạn gói Plus / Pro", how: "Nhóm về Free, không xoá dữ liệu.", mode: "auto", where: "Gói đăng ký" },
  { what: "Workspace Work / Family bị xoá", how: "Firestore Rules cho phép chủ workspace xoá; chưa có thời gian ân hạn và chưa khôi phục được.", mode: "gap", where: "Chưa có thời gian ân hạn" }
];
export const LIFECYCLE_MODE = { auto: ["ok", "Tự động"], manual: ["warn", "Xử lý theo quy trình"], gap: ["bad", "Chưa có chính sách đầy đủ"] };
export const DATA_REQ_STEPS = [["received", "Tiếp nhận"], ["verified", "Đã xác minh chủ tài khoản"], ["doing", "Đang thực hiện"], ["replied", "Đã phản hồi"], ["closed", "Đóng"]];

// ---------- Ticket hỗ trợ ----------
export const ticketCode = id => `TK-${String(id || "").slice(-6).toUpperCase()}`;
export const TICKET_STATUS = { open: "Mới", doing: "Đang xử lý", waiting: "Chờ người dùng", done: "Đã xong" };
export const ticketOverdue = (t, now = Date.now()) => t.status !== "done" && (t.due ? t.due < new Date(now).toISOString().slice(0, 10) : now - ms(t.at) > 3 * DAY);

// ---------- Sự cố: Phát hiện → Xác nhận → Phân công → Điều tra → Khắc phục → Kiểm tra → Đóng ----------
export const INCIDENT_FLOW = [["detected", "Phát hiện"], ["confirmed", "Xác nhận"], ["assigned", "Phân công"], ["investigating", "Điều tra"], ["fixing", "Khắc phục"], ["verifying", "Kiểm tra"], ["closed", "Đóng"]];
export const INCIDENT_LABEL = { ...Object.fromEntries(INCIDENT_FLOW), ignored: "Không phải lỗi (cảnh báo nghi ngờ)" };
/** Trạng thái cũ (V4) → quy trình V5. */
export const normIncident = s => ({ new: "detected", fixed: "closed" }[s] || s || "detected");
export const isConfirmed = s => !["detected", "ignored"].includes(normIncident(s));
export const isOpenIncident = s => !["closed", "ignored"].includes(normIncident(s));
