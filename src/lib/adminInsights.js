// ONTA Admin V4.0 – tính các khối của Trang Tổng quan, Action Center, sức khỏe hệ thống và chất lượng dữ liệu.
// Nguồn: journey (sự kiện trình duyệt – quan sát), bizEvents (sự kiện nghiệp vụ dựng trên máy chủ), presence (Live),
// users / groups / billing / orders / payments / feedback / adminLogs. Không có mẫu → null ("Chưa đo được"), không trả 0 giả.
import { PASSIVE, funnel } from "./journey.js";
import { bizKpis, BIZ_EVENTS } from "./bizMetrics.js";

const DAY = 86400000;
const iso = t => new Date(t).toISOString();
const ms = s => Date.parse(s);
const pct = (k, n) => (n ? Math.round((k / n) * 1000) / 10 : null);
const ddmm = t => { const d = new Date(t); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; };

/** Hoạt động hợp lệ của một người: hành động có ý nghĩa trên trình duyệt (không tính chỉ mở trang / bấm / lỗi) hoặc sự kiện nghiệp vụ. */
// Chỉ những sự kiện nghiệp vụ do CHÍNH người đó làm. Không tính: được người khác giao việc (task_assigned đứng tên người nhận),
// Rescue do hệ thống / nhóm trưởng mở (rescue_*), đăng ký. Trước đây các sự kiện này làm "Người hoạt động" bị thổi phồng.
export const ACTOR_BIZ = new Set(["group_created", "workspace_joined", "task_handed_over", "task_approved", "task_changes_requested"]);
// Không phải thao tác sử dụng: mở trang chính (ghi tự động), đăng ký / đăng nhập / đăng xuất thành công.
// Đăng ký xong không có nghĩa là đang dùng ONTA – nếu tính, mọi người mới đăng ký đều thành "người hoạt động".
const NOT_ACTION = new Set([...PASSIVE, "dashboard", "signup_ok", "login_ok", "logout"]);
export function activityLog(journey = [], biz = []) {
  const out = [];
  for (const e of journey) if (e.uid && !NOT_ACTION.has(e.e)) out.push([e.uid, ms(e.at)]);
  for (const e of biz) if (e.userId && ACTOR_BIZ.has(e.eventName)) out.push([e.userId, ms(e.occurredAt)]);
  return out.filter(([, t]) => Number.isFinite(t));
}
/** Lượt truy cập của người đã đăng nhập: mọi sự kiện trình duyệt, phiên khách được gắn tài khoản nếu trong phiên có sự kiện kèm uid. */
export function visitLog(journey = []) {
  const sidUser = {};
  for (const e of journey) if (e.uid && e.sid && !sidUser[e.sid]) sidUser[e.sid] = e.uid;
  const out = [];
  for (const e of journey) { const u = e.uid || sidUser[e.sid]; const t = ms(e.at); if (u && Number.isFinite(t)) out.push([u, t]); }
  return out;
}
export const activeIn = (log, from, to) => new Set(log.filter(([, t]) => t >= from && t < to).map(([u]) => u));
const delta = (a, b) => (a == null || b == null ? null : a - b);

/** 01 – Chỉ số điều hành (6 thẻ) + các chỉ số bizKpis dùng lại cho mục 04. */
export function execKpis({ users = [], journey = [], biz = [], days = 30, now = Date.now(), alerts = null }) {
  const from = now - days * DAY, prevFrom = from - days * DAY;
  const bk = Object.fromEntries(bizKpis(biz, { from: iso(from), to: iso(now + 1), now }).map(k => [k.id, k]));
  const bp = Object.fromEntries(bizKpis(biz, { from: iso(prevFrom), to: iso(from), now: from }).map(k => [k.id, k]));
  const log = activityLog(journey, biz), vis = visitLog(journey);
  const active = activeIn(log, from, now + 1), activePrev = activeIn(log, prevFrom, from);
  const visitors = activeIn(vis, from, now + 1);
  const onlyView = [...visitors].filter(u => !active.has(u)).length;
  const ids = new Set(users.map(u => u.id));
  const act30 = activeIn(log, now - 30 * DAY, now + 1);
  const inactive30 = users.filter(u => u.createdAt && ms(u.createdAt) + 30 * DAY <= now && !act30.has(u.id)).length;
  const old30 = users.filter(u => u.createdAt && ms(u.createdAt) + 30 * DAY <= now).length;
  const a2h = bk.assign2hand;
  const k = (id, label, value, sub, def, formula, tab, extra = {}) => ({ id, label, value, sub, def, formula, tab, ...extra });
  const cmp = (cur, prev) => ({ change: delta(cur, prev), prev });
  return {
    biz: bk,
    // Hàng KPI đầu trang (theo bố cục đề xuất): mỗi thẻ có so sánh kỳ trước và mở được danh sách liên quan
    top: [
      k("total", "Tài khoản thực", users.length, "Lũy kế, đã loại nội bộ / thử nghiệm", "Tài khoản hiện có trong tập dữ liệu đang xem. Không phụ thuộc kỳ.", "Số hồ sơ người dùng", "users", { filter: "all" }),
      k("active", "Người hoạt động", active.size, `${active.size} có thao tác · ${onlyView} chỉ mở xem`, "Người đã đăng nhập và TỰ làm ít nhất một thao tác có ý nghĩa trong kỳ: tạo / vào nhóm, tạo việc, bàn giao, duyệt, thanh toán… Không tính: chỉ mở trang, được người khác giao việc, sự kiện Rescue do hệ thống tạo, đăng ký.", "Số UID duy nhất có thao tác do chính họ thực hiện trong kỳ", "users", { filter: "active", ...cmp(active.size, activePrev.size), ids: [...active].filter(x => ids.has(x)) }),
      k("inactive30", "Không hoạt động 30 ngày", old30 ? inactive30 : null, old30 ? `trên ${old30} tài khoản đã đủ 30 ngày tuổi` : "Chưa có tài khoản nào đủ 30 ngày tuổi", "Tài khoản tạo từ 30 ngày trước trở lên, không có thao tác nào trong 30 ngày gần nhất.", "Đếm tài khoản ≥ 30 ngày tuổi không có thao tác trong 30 ngày", "users", { filter: "inactive", bad: true }),
      k("signups", "Đăng ký mới", bk.signups.value, "Trong kỳ", bk.signups.def, bk.signups.formula, "users", { filter: "new", ...cmp(bk.signups.value, bp.signups.value) }),
      k("workspaces", "Workspace hoạt động", bk.groups.value, "Có sự kiện nghiệp vụ trong kỳ", bk.groups.def, bk.groups.formula, "spaces", cmp(bk.groups.value, bp.groups.value)),
      k("alerts", "Cảnh báo cần xử lý", alerts, alerts ? "Xem Action Center" : "Không có", "Số vấn đề Action Center phát hiện từ dữ liệu thật: lỗi, đăng nhập thất bại, ticket chưa phân công, dữ liệu chưa đồng bộ, giao dịch lỗi…", "Số mục trong Action Center", "actions", { bad: true })
    ],
    cards: [
      k("total", "Tổng tài khoản", users.length, "Lũy kế hợp lệ", "Tài khoản hiện có trong phạm vi báo cáo (đã loại nội bộ / thử nghiệm nếu đang xem Người dùng thực). Không phụ thuộc kỳ.", "Số hồ sơ người dùng trong tập dữ liệu", "users"),
      k("signups", "Đăng ký mới", bk.signups.value, "Trong kỳ", bk.signups.def, bk.signups.formula, "users"),
      k("active", "Người hoạt động", active.size, "Trong kỳ", "Người đã đăng nhập có ít nhất một hoạt động hợp lệ trong kỳ: hành động có ý nghĩa (tạo / tham gia nhóm, tạo việc, chọn không gian, thanh toán…) hoặc sự kiện nghiệp vụ. Chỉ mở trang, bấm hay gặp lỗi không tính.", "Số UID duy nhất có hoạt động hợp lệ trong kỳ", "users"),
      k("workspaces", "Workspace hoạt động", bk.groups.value, "Trong kỳ", bk.groups.def, bk.groups.formula, "spaces"),
      k("north", "Nhóm có bàn giao được duyệt", bk.north.value, "North Star", bk.north.def, bk.north.formula, "spaces", { star: true }),
      k("a2h", "Tỷ lệ bàn giao", a2h.value, a2h.value == null ? "Chưa có việc được giao trong kỳ" : `${a2h.num}/${a2h.n} nhiệm vụ`, a2h.def, a2h.formula, "spaces", { unit: "pct" })
    ]
  };
}

/**
 * Mỗi workspace đang ở giai đoạn nào (lấy giai đoạn xa nhất đã đạt) + cờ ngừng hoạt động 30 ngày.
 * "Đang thực hiện" chưa đo được: ONTA chưa lưu thời điểm đổi trạng thái việc – không đoán.
 */
export const WS_STAGES = [["created", "Chỉ mới tạo", "Có nhóm nhưng chưa có việc nào"], ["assigned", "Đã giao việc", "Có việc được phân công, chưa ai bàn giao"], ["handed", "Đã bàn giao", "Có bàn giao, chưa có bàn giao nào được duyệt"], ["approved", "Đã duyệt", "Có ít nhất một bàn giao được duyệt"]];
export function workspaceStages({ groups = [], biz = [], now = Date.now() }) {
  const st = {}, last = {};
  const rank = { assigned: 1, handed: 2, approved: 3 };
  for (const e of biz) {
    if (!e.workspaceId) continue;
    const t = ms(e.occurredAt); if (Number.isFinite(t) && (!last[e.workspaceId] || t > last[e.workspaceId])) last[e.workspaceId] = t;
    const s = e.eventName === "task_assigned" ? "assigned" : e.eventName === "task_handed_over" ? "handed" : e.eventName === "task_approved" ? "approved" : null;
    if (s && (!st[e.workspaceId] || rank[s] > rank[st[e.workspaceId]])) st[e.workspaceId] = s;
  }
  const rows = groups.map(g => ({ g, stage: st[g.bid] || "created", last: last[g.bid] ? iso(last[g.bid]) : "", stopped: !last[g.bid] || now - last[g.bid] > 30 * DAY }));
  return { rows, stages: WS_STAGES.map(([k, label, def]) => ({ k, label, def, n: rows.filter(r => r.stage === k).length, stopped: rows.filter(r => r.stage === k && r.stopped).length })), stopped: rows.filter(r => r.stopped).length };
}

/**
 * Tình trạng các việc được giao TRONG KỲ (cohort giao trong kỳ, tình trạng tính tới hiện tại).
 * Thứ tự ưu tiên: đã duyệt → bị yêu cầu sửa (lần duyệt gần nhất) → đã bàn giao chờ duyệt → quá hạn chưa bàn giao → chưa đến hạn → không có hạn.
 */
export const TASK_STATES = [["approved", "Đã duyệt"], ["changes", "Bị yêu cầu sửa"], ["waiting", "Đã bàn giao, chờ duyệt"], ["overdue", "Quá hạn, chưa bàn giao"], ["notdue", "Chưa đến hạn, chưa bàn giao"], ["nodue", "Không có hạn, chưa bàn giao"]];
export function taskBreakdown({ biz = [], from, to, now = Date.now() }) {
  const assigned = biz.filter(e => e.eventName === "task_assigned" && e.occurredAt >= from && e.occurredAt < to);
  const hand = {}, review = {};
  for (const e of biz) {
    const t = e.meta?.task; if (!t) continue;
    if (e.eventName === "task_handed_over") hand[t] = true;
    if ((e.eventName === "task_approved" || e.eventName === "task_changes_requested") && (!review[t] || e.occurredAt > review[t].at)) review[t] = { at: e.occurredAt, ok: e.eventName === "task_approved" };
  }
  const due = d => (d ? Date.parse(`${d}T23:59:59+07:00`) : null);
  const stateOf = a => { const t = a.meta?.task, r = review[t]; if (r?.ok) return "approved"; if (r) return "changes"; if (hand[t]) return "waiting"; const d = due(a.meta?.due); return d == null || Number.isNaN(d) ? "nodue" : d < now ? "overdue" : "notdue"; };
  const seen = new Set(), list = [];
  for (const a of assigned) { const t = a.meta?.task; if (!t || seen.has(t)) continue; seen.add(t); list.push(stateOf(a)); }
  return { total: list.length, rows: TASK_STATES.map(([k, label]) => ({ k, label, n: list.filter(x => x === k).length })) };
}

/** 04 – Hiệu quả sử dụng ONTA (từ cùng bizKpis, không đếm trùng nhiệm vụ bàn giao nhiều lần). */
export function usageEffect(bk) {
  return [
    ["Nhiệm vụ đã giao", bk.assign2hand.n, "Việc được giao trong kỳ"],
    ["Đã bàn giao", bk.assign2hand.num ?? 0, "Trong số việc giao trong kỳ, đã có ít nhất 1 lần bàn giao (mỗi việc tính 1 lần)"],
    ["Đúng hạn", bk.onTime.n ? bk.onTime.num : null, "Lần bàn giao đầu tiên trước 23:59 ngày hạn (giờ Việt Nam)"],
    ["Tỷ lệ đúng hạn", bk.onTime.value, "Đúng hạn ÷ số lần bàn giao đầu của việc có hạn", "pct"],
    ["Rescue hoàn tất", bk.rescue.value, "Hồ sơ Rescue xử lý xong trong kỳ"],
    ["Nhóm được duyệt", bk.north.value, "North Star – nhóm có việc bàn giao được duyệt"],
    ["Tỷ lệ kích hoạt", bk.activation.value, bk.activation.note ? `Tạo / tham gia nhóm trong 7 ngày đầu · ${bk.activation.note}` : "Tạo / tham gia nhóm trong 7 ngày đầu", "pct"]
  ].map(([label, value, def, unit]) => ({ label, value, def, unit }));
}

/** DAU / WAU / MAU (UID duy nhất có hoạt động hợp lệ trong 1 / 7 / 30 ngày). Không phải số trực tuyến. */
export function dauWauMau(journey, biz, now = Date.now()) {
  const log = activityLog(journey, biz);
  return { dau: activeIn(log, now - DAY, now + 1).size, wau: activeIn(log, now - 7 * DAY, now + 1).size, mau: activeIn(log, now - 30 * DAY, now + 1).size };
}

/** Biểu đồ 1 – người hoạt động và đăng ký mới theo ngày (90 ngày → theo tuần). */
export function trendSeries({ journey = [], biz = [], users = [], days = 30, now = Date.now() }) {
  const log = activityLog(journey, biz);
  const step = days > 30 ? 7 * DAY : DAY;
  const n = Math.ceil((days * DAY) / step);
  const end0 = new Date(now); end0.setHours(24, 0, 0, 0);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const to = end0.getTime() - i * step, from = to - step;
    out.push({ day: ddmm(from), active: activeIn(log, from, to).size, signups: users.filter(u => u.createdAt && ms(u.createdAt) >= from && ms(u.createdAt) < to).length });
  }
  return out;
}

/**
 * Biểu đồ 2 – giữ chân theo nhóm đăng ký (cohort theo tuần đăng ký).
 * D1 = có hoạt động hợp lệ trong ngày thứ 1 sau đăng ký; D7 = trong ngày 7–13; D30 = trong ngày 30–36. Chỉ tính người đã đủ thời gian quan sát.
 */
export function cohortRetention({ journey = [], biz = [], users = [], weeks = 6, now = Date.now() }) {
  const log = activityLog(journey, biz);
  const byUser = new Map();
  for (const [u, t] of log) { if (!byUser.has(u)) byUser.set(u, []); byUser.get(u).push(t); }
  const back = d => { const x = new Date(now); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7) - d * 7); return x.getTime(); };
  const hit = (u, t0, a, b) => (byUser.get(u) || []).some(t => t >= t0 + a * DAY && t < t0 + b * DAY);
  const out = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const from = back(w), to = from + 7 * DAY;
    const cohort = users.filter(u => u.createdAt && ms(u.createdAt) >= from && ms(u.createdAt) < to);
    const rate = (a, b) => { const el = cohort.filter(u => ms(u.createdAt) + b * DAY <= now); return { n: el.length, v: el.length ? pct(el.filter(u => hit(u.id, ms(u.createdAt), a, b)).length, el.length) : null }; };
    const d1 = rate(1, 2), d7 = rate(7, 14), d30 = rate(30, 37);
    out.push({ week: `Tuần ${ddmm(from)}`, size: cohort.length, d1: d1.v, d1n: d1.n, d7: d7.v, d7n: d7.n, d30: d30.v, d30n: d30.n });
  }
  return out;
}

/** Biểu đồ 3 – tình trạng workspace: hoạt động ≤ 7 ngày, ít hoạt động 8–30, ngừng > 30 ngày, chưa kích hoạt (chưa giao việc nào). */
export function workspaceStatus({ groups = [], biz = [], groupEvents = [], now = Date.now() }) {
  const last = {}, assigned = new Set();
  const seen = (bid, t) => { if (Number.isFinite(t) && (!last[bid] || t > last[bid])) last[bid] = t; };
  for (const e of biz) if (e.workspaceId) { seen(e.workspaceId, ms(e.occurredAt)); if (e.eventName === "task_assigned") assigned.add(e.workspaceId); }
  for (const e of groupEvents) seen(`project_${e.pid}`, ms(e.at));
  const by = { active: [], low: [], stopped: [], none: [] };
  for (const g of groups) {
    if (!assigned.has(g.bid)) { by.none.push(g); continue; }
    const age = now - (last[g.bid] || 0);
    (age <= 7 * DAY ? by.active : age <= 30 * DAY ? by.low : by.stopped).push(g);
  }
  return [["active", "Hoạt động", "Có sự kiện nghiệp vụ trong 7 ngày"], ["low", "Ít hoạt động", "Lần cuối 8–30 ngày trước"], ["stopped", "Ngừng 30 ngày", "Không có sự kiện hơn 30 ngày"], ["none", "Chưa kích hoạt", "Chưa giao việc nào"]]
    .map(([k, label, def]) => ({ k, label, def, n: by[k].length, list: by[k] }));
}

/** Người dùng chưa kích hoạt (đủ 7 ngày, chưa tạo / tham gia nhóm) và không hoạt động 30 ngày (tài khoản ≥ 30 ngày tuổi). */
export function userHealth({ users = [], journey = [], biz = [], now = Date.now() }) {
  const log = activityLog(journey, biz);
  const act30 = activeIn(log, now - 30 * DAY, now + 1);
  const joined = new Map();
  for (const e of biz) if ((e.eventName === "group_created" || e.eventName === "workspace_joined") && e.userId) { const t = ms(e.occurredAt); if (!joined.has(e.userId) || t < joined.get(e.userId)) joined.set(e.userId, t); }
  const notActivated = users.filter(u => u.createdAt && ms(u.createdAt) + 7 * DAY <= now && !(joined.has(u.id) && joined.get(u.id) <= ms(u.createdAt) + 7 * DAY));
  const inactive30 = users.filter(u => u.createdAt && ms(u.createdAt) + 30 * DAY <= now && !act30.has(u.id));
  const returned = users.filter(u => { const ts = log.filter(([x]) => x === u.id).map(([, t]) => t).sort((a, b) => a - b); for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] >= 14 * DAY && ts[i] >= now - 30 * DAY) return true; return false; });
  return { notActivated, inactive30, returned };
}

/** Tính năng: [id, tên, khu vực, sự kiện bắt đầu, sự kiện hoàn tất, sự kiện lỗi, nguồn]. Không có sự kiện bắt đầu → không tính tỷ lệ hoàn thành. */
export const FEATURES = [
  ["signup", "Đăng ký", "Chung", ["signup_open"], ["signup_ok"], ["signup_fail"], "journey"],
  ["login", "Đăng nhập", "Chung", ["login_open"], ["login_ok"], ["login_fail"], "journey"],
  ["group_create", "Tạo nhóm", "Education", ["group_create_open"], ["group_create"], ["group_fail"], "journey"],
  ["group_join", "Vào nhóm bằng mã", "Education", [], ["group_join", "group_join_request"], [], "journey"],
  ["task_create", "Tạo công việc", "Education", ["assign_open"], ["task_create"], [], "journey"],
  ["task_assigned", "Giao việc", "Mọi không gian", [], ["task_assigned"], [], "biz"],
  ["task_handed_over", "Bàn giao", "Mọi không gian", [], ["task_handed_over"], [], "biz"],
  ["task_approved", "Duyệt bàn giao", "Mọi không gian", [], ["task_approved"], [], "biz"],
  ["rescue", "Rescue", "Education", ["rescue_detail"], ["rescue_done"], [], "journey"],
  ["upgrade", "Nâng cấp gói", "Bảng giá", ["checkout_start"], ["pay_ok"], [], "journey"],
  ["feedback", "Góp ý / báo lỗi", "Chung", [], ["feedback"], [], "journey"]
];

/** 6 chỉ số cho mỗi tính năng: người dùng duy nhất, lượt dùng, hoàn thành, lỗi, tỷ lệ hoàn thành / bắt đầu, tỷ lệ quay lại dùng. */
export function featureUsage({ journey = [], biz = [], from, to }) {
  const J = journey.filter(e => e.at >= from && e.at < to);
  const B = biz.filter(e => e.occurredAt >= from && e.occurredAt < to).map(e => ({ e: e.eventName, uid: e.userId, at: e.occurredAt }));
  return FEATURES.map(([id, name, area, start, done, fail, src]) => {
    const L = src === "biz" ? B : J;
    const pick = names => L.filter(e => names.includes(e.e));
    const S = pick(start), D = pick(done), F = pick(fail);
    const usedBy = new Set([...S, ...D].map(e => e.uid || `s:${e.sid}`));
    const daysBy = {}; [...S, ...D].forEach(e => { const k = e.uid || `s:${e.sid}`; (daysBy[k] ||= new Set()).add(e.at.slice(0, 10)); });
    const back = Object.values(daysBy).filter(s => s.size >= 2).length;
    return {
      id, name, area, src,
      users: usedBy.size, uses: S.length || D.length, done: D.length, errors: fail.length ? F.length : null,
      completion: start.length ? (S.length ? pct(Math.min(D.length, S.length), S.length) : null) : undefined,
      returning: usedBy.size ? pct(back, usedBy.size) : null
    };
  });
}

/** Hành trình bỏ dở theo đặc tả. Hành trình chưa có sự kiện bắt đầu → "Chưa đo" kèm sự kiện còn thiếu. */
export const DROP_JOURNEYS = [
  ["signup", "Đăng ký", [["Mở đăng ký", ["signup_open"]], ["Đăng ký thành công", ["signup_ok"], ["signup_fail"]], ["Vào trang chính", ["dashboard"]]]],
  ["login", "Đăng nhập", [["Mở đăng nhập", ["login_open"]], ["Đăng nhập thành công", ["login_ok"], ["login_fail"]], ["Vào trang chính", ["dashboard"]]]],
  ["workspace", "Tạo workspace", [["Mở biểu mẫu tạo nhóm", ["group_create_open"]], ["Tạo nhóm thành công", ["group_create"], ["group_fail"]]]],
  ["invite", "Mời thành viên", "count"],
  ["assign", "Giao việc", [["Mở biểu mẫu giao việc", ["assign_open"]], ["Lưu việc thành công", ["task_create"]]]],
  ["handover", "Bàn giao", [["Bắt đầu bàn giao", ["handover_start"]], ["Máy chủ ghi nhận bàn giao", ["handover_sent"]]]],
  ["payment", "Thanh toán", [["Xem bảng giá", ["pricing_view"]], ["Chọn gói", ["plan_pick"]], ["Tạo mã QR", ["checkout_qr"]], ["Thanh toán thành công", ["pay_ok"]]]]
];
export function dropoffs(journey, { from, to }, biz = []) {
  // Bàn giao: bước cuối lấy từ sự kiện nghiệp vụ do máy chủ ghi (đáng tin hơn trình duyệt)
  const ev = [...journey, ...biz.filter(e => e.eventName === "task_handed_over").map(e => ({ e: "handover_sent", uid: e.userId, sid: `biz:${e.userId}`, at: e.occurredAt }))].filter(e => e.at >= from && e.at < to);
  return DROP_JOURNEYS.map(([id, name, steps, missing]) => {
    if (steps === "count") {
      // Người mời và người nhận là hai người khác nhau → đo theo số lượt, không theo từng người
      const sent = ev.filter(e => e.e === "invite_sent").length;
      if (!sent) return { id, name, measured: false, why: "Chưa có lượt sao chép lời mời / mã nhóm trong kỳ (invite_sent)" };
      const creators = new Set(biz.filter(e => e.eventName === "group_created").map(e => `${e.workspaceId}|${e.userId}`));
      const accepted = biz.filter(e => e.eventName === "workspace_joined" && e.occurredAt >= from && e.occurredAt < to && !creators.has(`${e.workspaceId}|${e.userId}`)).length;
      const asked = ev.filter(e => e.e === "group_join_request" || e.e === "group_join").length;
      return { id, name, measured: true, byCount: true, start: sent, done: Math.min(accepted, sent), drop: Math.max(0, Math.round(((sent - accepted) / sent) * 100)), worst: { at: `Gửi lời mời ${sent} → xin vào ${asked} → được chấp nhận ${accepted}`, lost: Math.max(0, Math.round(((sent - accepted) / sent) * 100)) } };
    }
    if (!steps) return { id, name, measured: false, why: missing };
    const st = funnel(ev, { steps }, 24);
    if (!st[0].reached) return { id, name, measured: false, why: `Chưa có sự kiện bắt đầu “${steps[0][0]}” trong kỳ` };
    let worst = null;
    for (let i = 0; i < st.length - 1; i++) { const lost = st[i].reached ? Math.round(((st[i].reached - st[i + 1].reached) / st[i].reached) * 100) : 0; if (!worst || lost > worst.lost) worst = { at: `${st[i].label} → ${st[i + 1].label}`, lost }; }
    const done = st[st.length - 1].reached;
    return { id, name, measured: true, start: st[0].reached, done, drop: Math.round(((st[0].reached - done) / st[0].reached) * 100), worst };
  });
}

/** 08 – Gói & tài chính. Doanh thu chỉ tính từ đơn đã thanh toán thật (không suy ra từ bảng giá / gói tặng). */
export function finance({ groups = [], plans = {}, effectivePlan, orders = null, payments = null, from, now = Date.now() }) {
  const byPlan = { free: 0, plus: 0, pro: 0 };
  for (const g of groups) byPlan[effectivePlan(plans[g.bid]).tier] = (byPlan[effectivePlan(plans[g.bid]).tier] || 0) + 1;
  if (!orders) return { byPlan, upgrades: null, mrr: null, failed: null, noAccess: true };
  const paid = orders.filter(o => o.status === "paid" && o.paidAt);
  const upgrades = paid.filter(o => o.paidAt >= from).length;
  const mrr = Math.round(paid.filter(o => ms(o.paidAt) + (o.months || 1) * 30 * DAY > now).reduce((s, o) => s + (o.paidAmount || o.amount || 0) / (o.months || 1), 0));
  const failed = (payments || []).filter(p => (p.at || "") >= from && ["underpaid", "unmatched"].includes(p.result)).length;
  return { byPlan, upgrades, mrr: paid.length ? mrr : null, paidCount: paid.length, failed };
}

/**
 * 09 – Sức khỏe hệ thống. status: ok | warn | bad | nomon (không có kết nối giám sát / chưa đủ dữ liệu) | none (chưa triển khai).
 * Không bao giờ mặc định xanh cho thứ chưa kiểm tra.
 */
export function healthRows({ journey = [], svc = {}, sync = null, payEnabled = false, now = Date.now() }) {
  const d1 = journey.filter(e => ms(e.at) > now - DAY);
  const n = name => d1.filter(e => e.e === name).length;
  const rows = [];
  const authTry = n("login_ok") + n("login_fail") + n("signup_ok") + n("signup_fail"), authFail = n("login_fail") + n("signup_fail");
  const codes = Object.entries(d1.filter(e => /^(login|signup)_fail$/.test(e.e)).reduce((m, e) => { m[e.err || "?"] = (m[e.err || "?"] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c, k]) => `${c} (${k})`).join(", ");
  const fr = authTry ? authFail / authTry : null;
  rows.push(["auth", "Firebase Auth", fr == null ? "nomon" : fr > 0.2 ? "bad" : fr > 0.05 ? "warn" : "ok", fr == null ? "Chưa có lượt đăng nhập / đăng ký trong 24 giờ để đánh giá" : `Thất bại ${Math.round(fr * 100)}% (${authFail}/${authTry}) trong 24 giờ${codes ? ` · mã lỗi: ${codes}` : ""}`]);
  const fsErr = n("fs_error"), meaningful = d1.filter(e => !PASSIVE.has(e.e)).length;
  rows.push(["firestore", "Firestore", !meaningful && !fsErr ? "nomon" : fsErr >= 20 ? "bad" : fsErr >= 3 ? "warn" : "ok", `${fsErr} lỗi lưu / bị từ chối quyền trong 24 giờ · độ trễ và mức sử dụng: chưa kết nối Google Cloud Monitoring`]);
  rows.push(["functions", "Cloud Functions", "none", "ONTA không dùng Cloud Functions – máy chủ chạy trên Vercel Functions"]);
  const api = ["users", "pay", "mail"].map(k => svc[k]);
  rows.push(["vercel", "Vercel (API máy chủ)", api.some(v => v === undefined) ? "nomon" : api.includes("bad") ? "bad" : "ok", api.some(v => v === undefined) ? "Đang kiểm tra các API…" : `${api.filter(v => v !== "bad").length}/3 API phản hồi · trạng thái deploy: chưa kết nối Vercel API`]);
  const js = d1.filter(e => e.e === "js_error"), jsS = new Set(js.map(e => e.sid)).size;
  rows.push(["frontend", "Frontend", !d1.length ? "nomon" : js.length >= 20 || jsS >= 5 ? "bad" : js.length ? "warn" : "ok", !d1.length ? "Chưa có lượt truy cập trong 24 giờ" : `${js.length} lỗi JavaScript · ${jsS} phiên bị ảnh hưởng (24 giờ) · hiệu năng trang: chưa đo`]);
  const lastJ = journey.reduce((m, e) => (e.at > m ? e.at : m), "");
  const syncAge = sync?.at ? (now - ms(sync.at)) / 3600000 : null;
  rows.push(["analytics", "Analytics", syncAge == null ? "bad" : syncAge > 24 ? "warn" : "ok", `${syncAge == null ? "Sự kiện nghiệp vụ chưa đồng bộ" : `Đồng bộ nghiệp vụ ${syncAge < 1 ? "dưới 1 giờ" : `${Math.round(syncAge)} giờ`} trước`} · sự kiện trình duyệt gần nhất: ${lastJ ? new Date(lastJ).toLocaleString("vi-VN") : "chưa có"}`]);
  rows.push(["payment", "Thanh toán (SePay)", !payEnabled ? "none" : svc.pay === undefined ? "nomon" : svc.pay === "ok" ? "ok" : svc.pay === "warn" ? "warn" : "bad", !payEnabled ? "Chưa bật thanh toán tự động trên web" : svc.pay === "ok" ? "Webhook sẵn sàng nhận giao dịch" : "Webhook chưa cấu hình đủ hoặc không phản hồi"]);
  rows.push(["notify", "Thông báo (email nhắc việc)", svc.mail === undefined ? "nomon" : svc.mail === "ok" ? "ok" : svc.mail === "warn" ? "warn" : "bad", svc.mail === "ok" ? "Đã cấu hình gửi email · số gửi thành công / thất bại xem ở mục Cấu hình" : "Email nhắc việc chưa cấu hình đủ hoặc không phản hồi"]);
  return rows.map(([k, name, status, detail]) => ({ k, name, status, detail }));
}
export const HEALTH_LABEL = { ok: "Hoạt động ổn định", warn: "Cảnh báo", bad: "Sự cố", nomon: "Không có kết nối giám sát", none: "Chưa triển khai" };

/** 05 – Action Center: việc Admin cần xử lý, chỉ hiện khi có dấu hiệu thật. */
export function actionItems({ users = [], biz = [], journey = [], sync = null, feedback = [], payments = null, plansExpiring = 0, logs = [], authCount = null, p1Errors = 0, now = Date.now() }) {
  const out = [];
  const add = (key, level, title, tag, count, cause, impact, tab) => out.push({ key, level, title, tag, count, cause, impact, tab });
  if (p1Errors) add("errors_p1", "bad", "Lỗi P1 chưa xử lý", "Trung tâm lỗi", p1Errors, "Lỗi ảnh hưởng ≥ 5 phiên trong 24 giờ, chưa được đánh dấu đã sửa.", "Nhiều người dùng đang gặp lỗi cùng lúc.", "errors");
  const signupEv = biz.filter(e => e.eventName === "signup_completed").length;
  const base = authCount ?? signupEv;
  if (sync && Math.abs(users.length - base) > 0) add("signup_mismatch", "warn", "Chênh lệch sự kiện đăng ký", "Cần đối soát", Math.abs(users.length - base), `Hồ sơ người dùng (${users.length}) khác ${authCount != null ? "tài khoản Firebase Auth" : "sự kiện đăng ký"} (${base}).`, "Số đăng ký mới và tổng tài khoản có thể lệch giữa các màn hình.", "data");
  const d1 = journey.filter(e => ms(e.at) > now - DAY);
  const errs = d1.filter(e => e.e === "js_error" || e.e === "fs_error");
  if (errs.length) add("errors_24h", errs.length >= 10 ? "bad" : "warn", "Lỗi API hoặc thao tác thất bại", "Điều tra", errs.length, `${errs.filter(e => e.e === "js_error").length} lỗi giao diện, ${errs.filter(e => e.e === "fs_error").length} lỗi lưu dữ liệu trong 24 giờ.`, `${new Set(errs.map(e => e.sid)).size} phiên bị ảnh hưởng.`, "monitor");
  const lf = d1.filter(e => e.e === "login_fail").length;
  if (lf >= 5) add("login_fail", lf >= 20 ? "bad" : "warn", "Đăng nhập thất bại tăng", "An ninh", lf, `${lf} lần đăng nhập thất bại trong 24 giờ.`, "Có thể là người dùng quên mật khẩu hoặc thử mật khẩu hàng loạt.", "security");
  const open = feedback.filter(f => f.status === "open" && !f.assignee);
  if (open.length) add("tickets_unassigned", open.length >= 5 ? "bad" : "warn", "Ticket hỗ trợ chưa có người phụ trách", "Cần phân công", open.length, `${open.length} góp ý / báo lỗi đang mở chưa ai nhận.`, "Người dùng chờ phản hồi.", "support");
  const sk = Object.values(sync?.skipped || {}).reduce((s, n) => s + n, 0);
  if (sk) add("skipped_events", "info", "Sự kiện thiếu thời điểm gốc", "Chất lượng dữ liệu", sk, "Bản ghi cũ thiếu thời điểm / người thực hiện nên không dựng được sự kiện (không tạo thời điểm giả).", "Một số chỉ số lịch sử (vd kích hoạt) thiếu mẫu.", "data");
  if (!sync) add("sync_missing", "bad", "Sự kiện nghiệp vụ chưa đồng bộ", "Dữ liệu", 1, "Chưa có lần đồng bộ nào thành công.", "Các KPI nghiệp vụ hiển thị “Chưa đo được”.", "data");
  else if (now - ms(sync.at) > DAY) add("sync_stale", "warn", "Đồng bộ nghiệp vụ đã cũ", "Dữ liệu", Math.round((now - ms(sync.at)) / 3600000), `Lần đồng bộ gần nhất cách đây ${Math.round((now - ms(sync.at)) / 3600000)} giờ.`, "Số liệu Tổng quan chưa phản ánh hoạt động mới.", "data");
  if (payments) { const bad = payments.filter(p => ms(p.at) > now - 7 * DAY && ["underpaid", "unmatched"].includes(p.result)); if (bad.length) add("payments", "bad", "Giao dịch cần đối soát", "Thanh toán", bad.length, "Chuyển thiếu hoặc không khớp mã đơn trong 7 ngày.", "Khách đã chuyển tiền nhưng chưa được bật gói.", "billing"); }
  if (plansExpiring) add("plans_expiring", "info", "Gói sắp hết hạn", "Gia hạn", plansExpiring, "Nhóm trả phí hết hạn trong ≤ 7 ngày.", "Nhóm có thể mất tính năng Plus / Pro.", "billing");
  const den = logs.filter(l => l.action === "denied" && ms(l.at) > now - 7 * DAY);
  if (den.length) add("denied", "bad", "Thao tác admin bị từ chối", "Bảo mật", den.length, "Có admin thử thao tác vượt quyền vai trò.", "Xem Audit Log để xác minh.", "security");
  const rank = { bad: 0, warn: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/** Danh mục sự kiện (Event Registry): nguồn, độ tin cậy, mô tả. */
export const REGISTRY_BIZ = {
  signup_completed: "Tài khoản tạo trên Firebase Authentication", group_created: "Nhóm / workspace được tạo", workspace_joined: "Thành viên vào nhóm (có thời điểm tham gia)",
  task_assigned: "Việc được giao cho người phụ trách", task_handed_over: "Một lần bàn giao (nộp) việc", task_approved: "Bàn giao được duyệt",
  task_changes_requested: "Bàn giao bị yêu cầu sửa", rescue_opened: "Hồ sơ Rescue mở", rescue_resolved: "Hồ sơ Rescue xử lý xong"
};
/** Danh sách sự kiện tối thiểu của đặc tả → sự kiện ONTA đang ghi (hoặc chưa ghi). */
export const SPEC_EVENTS = [
  ["Truy cập", [["page_view", "page"], ["session_started", "visit"], ["session_ended", "presence: state=ended"]]],
  ["Đăng ký", [["signup_started", "signup_open"], ["signup_completed", "signup_ok + bizEvents"], ["signup_failed", "signup_fail"]]],
  ["Đăng nhập", [["login_started", "login_open"], ["login_success", "login_ok"], ["login_failed", "login_fail"], ["logout", "logout"]]],
  ["Workspace", [["workspace_created", "bizEvents group_created"], ["workspace_joined", "bizEvents workspace_joined"]]],
  ["Công việc", [["task_created", "task_create"], ["task_assigned", "bizEvents task_assigned"], ["task_handed_over", "bizEvents task_handed_over"]]],
  ["Phê duyệt", [["task_approved", "bizEvents task_approved"], ["task_revision_requested", "bizEvents task_changes_requested"]]],
  ["Rescue", [["rescue_opened", "bizEvents rescue_opened"], ["rescue_action_selected", "rescue_option"], ["rescue_resolved", "bizEvents rescue_resolved"]]],
  ["Thanh toán", [["upgrade_started", "checkout_start"], ["payment_succeeded", "pay_ok + payments (webhook)"], ["payment_failed", "payments: underpaid / unmatched"]]],
  ["Hệ thống", [["app_error", "js_error"], ["api_error", "fs_error"], ["notification_failed", ""]]],
  ["Admin", [["admin_login", "adminLogs admin_login"], ["admin_action", "adminLogs"], ["permission_changed", "adminLogs permission_changed"]]]
];

/** Chất lượng dữ liệu: mỗi kiểm tra có trạng thái ok | warn | bad | na và chi tiết. */
export function dataQuality({ journey = [], biz = [], users = [], authCount = null, sync = null, now = Date.now() }) {
  const ids = new Set(users.map(u => u.id));
  const bad = journey.filter(e => !Number.isFinite(ms(e.at)));
  const future = journey.filter(e => ms(e.at) > now + 5 * 60000);
  const ghost = journey.filter(e => e.uid && !ids.has(e.uid));
  const keyOf = e => `${e.sid}|${e.e}|${e.at}|${e.path || ""}|${e.meta || ""}`;
  const seen = new Set(); let dup = 0; for (const e of journey) { const k = keyOf(e); if (seen.has(k)) dup++; else seen.add(k); }
  const bizBad = biz.filter(e => !e.eventId || !e.eventName || !e.userId || !Number.isFinite(ms(e.occurredAt)) || e.schemaVersion == null || !e.source);
  const bizUnknown = biz.filter(e => !BIZ_EVENTS.includes(e.eventName));
  const sk = Object.values(sync?.skipped || {}).reduce((s, n) => s + n, 0);
  const signupEv = biz.filter(e => e.eventName === "signup_completed").length;
  const c = (k, name, status, detail) => ({ k, name, status, detail });
  return [
    c("recon", "Đối soát tài khoản", authCount == null ? "na" : authCount === users.length && users.length === signupEv ? "ok" : "warn", `Firebase Auth: ${authCount ?? "chưa lấy được"} · hồ sơ Firestore: ${users.length} · sự kiện đăng ký: ${signupEv}`),
    c("sync", "Độ mới sự kiện nghiệp vụ", !sync ? "bad" : now - ms(sync.at) > DAY ? "warn" : "ok", sync ? `Đồng bộ lúc ${new Date(sync.at).toLocaleString("vi-VN")} · quét ${sync.scanned}, mới ${sync.created}, đã có ${sync.existing}` : "Chưa đồng bộ lần nào"),
    c("skipped", "Bản ghi không dựng được", sk ? "warn" : sync ? "ok" : "na", sk ? `${sk} bản ghi thiếu thời điểm / người thực hiện – không tạo thời điểm giả` : "Không có"),
    c("biz_schema", "Sự kiện nghiệp vụ đúng định dạng", bizBad.length || bizUnknown.length ? "bad" : biz.length ? "ok" : "na", `${biz.length} sự kiện · thiếu trường bắt buộc: ${bizBad.length} · tên lạ: ${bizUnknown.length}`),
    c("time", "Thời điểm hợp lệ (trình duyệt)", bad.length || future.length ? "warn" : journey.length ? "ok" : "na", `${bad.length} sai định dạng · ${future.length} ở tương lai (> 5 phút, đồng hồ máy người dùng lệch)`),
    c("dup", "Sự kiện trình duyệt trùng lặp", dup ? "warn" : journey.length ? "ok" : "na", `${dup} bản ghi trùng hoàn toàn (cùng phiên, sự kiện, thời điểm, trang)`),
    c("ghost", "Sự kiện của tài khoản không còn", ghost.length ? "warn" : journey.length ? "ok" : "na", `${ghost.length} sự kiện gắn UID không có hồ sơ (tài khoản đã xoá hoặc chưa tạo hồ sơ)`)
  ];
}

/**
 * Trạng thái tài khoản cho trang Quản lý tài khoản.
 * disabled → internal → new (< 7 ngày, chưa kích hoạt) → not_activated (đủ 7 ngày, chưa tạo / tham gia nhóm) → active (hoạt động hợp lệ ≤ 30 ngày) → inactive.
 */
export const USER_STATUS = { active: "Đang hoạt động", new: "Mới (chờ kích hoạt)", not_activated: "Chưa kích hoạt", inactive: "Không hoạt động", internal: "Nội bộ", disabled: "Đã vô hiệu hoá" };
export function userStatuses({ users = [], journey = [], biz = [], internal = new Set(), auth = null, now = Date.now() }) {
  const last = {};
  for (const [u, t] of activityLog(journey, biz)) if (!last[u] || t > last[u]) last[u] = t;
  const joined = {};
  for (const e of biz) if ((e.eventName === "group_created" || e.eventName === "workspace_joined") && e.userId) { const t = ms(e.occurredAt); if (!joined[e.userId] || t < joined[e.userId]) joined[e.userId] = t; }
  const out = {};
  for (const u of users) {
    const c = ms(u.createdAt || "");
    const act = joined[u.id] != null && (!Number.isFinite(c) || joined[u.id] <= c + 7 * DAY);
    const status = auth?.[u.id]?.disabled ? "disabled" : internal.has(u.id) ? "internal"
      : Number.isFinite(c) && now - c < 7 * DAY && !act ? "new"
      : Number.isFinite(c) && !act ? "not_activated"
      : last[u.id] && now - last[u.id] <= 30 * DAY ? "active" : "inactive";
    out[u.id] = { status, lastActive: last[u.id] ? iso(last[u.id]) : "", firstGroup: joined[u.id] ? iso(joined[u.id]) : "" };
  }
  return out;
}

/** Tìm kiếm toàn cục: UID, email, tên, workspace ID / tên, mã đơn, event ID, session ID, mã nhật ký. */
export function searchAll(q, { users = [], groups = [], orders = [], biz = [], presence = [], journey = [], logs = [] }) {
  const k = String(q || "").trim().toLowerCase();
  if (k.length < 2) return [];
  const has = (...xs) => xs.some(x => String(x || "").toLowerCase().includes(k));
  const out = [];
  users.filter(u => has(u.id, u.email, u.name)).slice(0, 6).forEach(u => out.push({ kind: "Người dùng", title: u.name || u.email || u.id, sub: `${u.email || ""} · ${u.id}`, tab: "users", u: u.id }));
  groups.filter(g => has(g.id, g.bid, g.name)).slice(0, 6).forEach(g => out.push({ kind: "Workspace", title: g.name || "(chưa đặt tên)", sub: `${g.kind === "project" ? "Education" : g.kind} · ${g.bid}`, tab: "spaces" }));
  (orders || []).filter(o => has(o.code, o.id, o.txId)).slice(0, 6).forEach(o => out.push({ kind: "Giao dịch", title: o.code, sub: `${o.groupName || ""} · ${o.status} · ${o.amount}đ`, tab: "billing" }));
  biz.filter(e => has(e.eventId)).slice(0, 6).forEach(e => out.push({ kind: "Sự kiện", title: e.eventId, sub: `${e.eventName} · ${e.occurredAt}`, tab: "users", u: e.userId }));
  const sids = new Set();
  [...presence, ...journey].filter(e => e.sid && has(e.sid) && !sids.has(e.sid) && sids.add(e.sid)).slice(0, 6).forEach(e => out.push({ kind: "Phiên", title: e.sid, sub: e.uid ? `User ${e.uid}` : "Khách", tab: e.uid ? "users" : "live", u: e.uid }));
  (logs || []).filter(l => has(l.id)).slice(0, 4).forEach(l => out.push({ kind: "Nhật ký", title: l.id, sub: `${l.action} · ${l.adminEmail}`, tab: "security" }));
  return out;
}

/**
 * Hành trình sử dụng tổng: mỗi người đã đi tới mốc nào (từ đăng ký đến có bàn giao được duyệt), dừng ở đâu, dừng bao lâu.
 * Mốc tính cho cả vai trò thành viên và nhóm trưởng:
 *  3. Có việc: được giao việc, hoặc giao việc trong nhóm mình tạo, hoặc tự tạo việc.
 *  4. Bàn giao: tự bàn giao, hoặc nhóm mình tạo có người bàn giao.
 *  5. Được duyệt: bàn giao của mình được duyệt, hoặc mình duyệt bàn giao của người khác.
 * Có mốc sau thì coi như đã qua mốc trước (người dùng cũ có thể thiếu sự kiện trình duyệt trước khi ONTA bắt đầu ghi).
 * "Dừng" = chưa tới mốc cuối và không có hoạt động hợp lệ ≥ 7 ngày.
 */
export const MILESTONES = ["Đăng ký", "Vào ONTA lần đầu", "Tạo hoặc vào nhóm", "Có việc để làm", "Bàn giao việc", "Bàn giao được duyệt"];
export const NEXT_HINT = ["Chưa mở trang chính lần nào", "Chưa tạo / tham gia nhóm nào", "Đã có nhóm nhưng chưa có việc nào", "Có việc nhưng chưa bàn giao", "Đã bàn giao, chưa được duyệt", "Đã hoàn thành chặng chính"];
export function progressMap({ users = [], journey = [], biz = [], now = Date.now() }) {
  const first = {}; // uid -> [t0..t5]
  const hit = (u, i, iso2) => { const t = ms(iso2); if (!u || !Number.isFinite(t)) return; const r = (first[u] ||= []); if (r[i] == null || t < r[i]) r[i] = t; };
  for (const u of users) hit(u.id, 0, u.createdAt);
  const creator = {}; // workspaceId -> uid
  const handBy = {}; // task -> [uid]
  for (const e of biz) {
    if (e.eventName === "signup_completed") hit(e.userId, 0, e.occurredAt);
    if (e.eventName === "group_created") { creator[e.workspaceId] = e.userId; hit(e.userId, 2, e.occurredAt); }
    if (e.eventName === "workspace_joined") hit(e.userId, 2, e.occurredAt);
    if (e.eventName === "task_handed_over") (handBy[e.meta?.task] ||= []).push(e.userId);
  }
  for (const e of biz) {
    const lead = creator[e.workspaceId];
    if (e.eventName === "task_assigned") { hit(e.userId, 3, e.occurredAt); if (lead) hit(lead, 3, e.occurredAt); }
    if (e.eventName === "task_handed_over") { hit(e.userId, 4, e.occurredAt); if (lead) hit(lead, 4, e.occurredAt); }
    if (e.eventName === "task_approved") { hit(e.userId, 5, e.occurredAt); for (const u of handBy[e.meta?.task] || []) hit(u, 5, e.occurredAt); }
  }
  for (const e of journey) {
    if (!e.uid) continue;
    if (e.e === "dashboard") hit(e.uid, 1, e.at);
    if (["group_create", "group_join", "group_join_request"].includes(e.e)) hit(e.uid, 2, e.at);
    if (e.e === "task_create") hit(e.uid, 3, e.at);
  }
  const last = {};
  for (const [u, t] of activityLog(journey, biz)) if (!last[u] || t > last[u]) last[u] = t;
  const rows = users.map(u => {
    const r = first[u.id] || [];
    let furthest = 0; for (let i = MILESTONES.length - 1; i >= 0; i--) if (r[i] != null) { furthest = i; break; }
    const lastAt = last[u.id] || r.filter(Number.isFinite).reduce((m, t) => Math.max(m, t), 0) || null;
    const idle = lastAt ? Math.floor((now - lastAt) / DAY) : null;
    const done = furthest === MILESTONES.length - 1;
    return { id: u.id, user: u, furthest, times: r, lastAt: lastAt ? iso(lastAt) : "", idleDays: idle, state: done ? "done" : idle == null || idle >= 7 ? "stopped" : "moving" };
  });
  const steps = MILESTONES.map((label, i) => {
    const reached = rows.filter(r => r.furthest >= i);
    const here = rows.filter(r => r.furthest === i);
    const gaps = rows.filter(r => i > 0 && r.times[i] != null && r.times[i - 1] != null).map(r => (r.times[i] - r.times[i - 1]) / DAY).filter(x => x >= 0).sort((a, b) => a - b);
    return { i, label, reached: reached.length, here: here.length, stopped: here.filter(r => r.state === "stopped").length, moving: here.filter(r => r.state === "moving").length, medianDays: gaps.length ? Math.round(gaps[Math.floor(gaps.length / 2)] * 10) / 10 : null };
  });
  steps.forEach((s, i) => { s.rate = i === 0 ? null : steps[i - 1].reached ? Math.round((s.reached / steps[i - 1].reached) * 100) : null; });
  return { steps, rows };
}
