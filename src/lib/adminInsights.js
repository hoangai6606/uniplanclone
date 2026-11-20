// ONTA Admin V4.0 – tính các khối của Trang Tổng quan, Action Center, sức khỏe hệ thống và chất lượng dữ liệu.
// Nguồn: journey (sự kiện trình duyệt – quan sát), bizEvents (sự kiện nghiệp vụ dựng trên máy chủ), presence (Live),
// users / groups / billing / orders / payments / feedback / adminLogs. Không có mẫu → null ("Chưa đo được"), không trả 0 giả.
import { PASSIVE, funnel } from "./journey.js";
import { bizKpis, BIZ_EVENTS } from "./bizMetrics.js";
import { isExternalError } from "./errorCenter.js";
import { toDateStr, addDays } from "./date.js";

const DAY = 86400000;
const iso = t => new Date(t).toISOString();
const ms = s => Date.parse(s);
const pct = (k, n) => (n ? Math.round((k / n) * 1000) / 10 : null);
const ddmm = t => { const d = new Date(t); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; };

/**
 * Phân loại hoạt động (theo yêu cầu Admin):
 *  - Truy cập: mở trang, chuyển trang, vào trang chính, đăng nhập → "Người truy cập".
 *  - Tương tác chủ động: bấm nút, mở chức năng, chọn gói, xem hồ sơ Rescue, gửi góp ý → "Người tương tác".
 *  - Nghiệp vụ: tạo / vào nhóm, giao việc (người GIAO), bàn giao, duyệt, thanh toán → "Người thực hiện nghiệp vụ".
 *  - Thụ động (được giao việc, nhận thông báo) và tự động (Rescue hệ thống) → KHÔNG tính là hoạt động của người dùng.
 * Sự kiện nghiệp vụ dùng actorId + initiatorType ("user"); không bao giờ dùng người được giao (targetUserId) làm người thực hiện.
 */
export const INTERACT_EVENTS = new Set(["click", "space_pick", "group_create_open", "assign_open", "handover_start", "invite_sent", "group_join_request", "pricing_view", "plan_pick", "checkout_start", "checkout_qr", "rescue_detail", "rescue_option", "feedback"]);
export const BUSINESS_JOURNEY = new Set(["group_create", "group_join", "task_create", "pay_ok", "rescue_done"]);
export const ACTOR_BIZ = new Set(["group_created", "workspace_joined", "task_assigned", "task_handed_over", "task_approved", "task_changes_requested", "task_block_reported", "task_block_decided", "update_requested"]);
// Bản ghi schema v1 (chưa có actorId): task_assigned đứng tên người NHẬN, rescue đứng tên người liên quan → không tính
const ACTOR_BIZ_V1 = new Set(["group_created", "workspace_joined", "task_handed_over", "task_approved", "task_changes_requested"]);
/** Người thực hiện của một sự kiện nghiệp vụ, hoặc "" nếu là sự kiện hệ thống / thụ động / không rõ. */
export function actorOf(e) {
  if (e.initiatorType !== undefined || e.actorId !== undefined) return e.initiatorType === "user" && ACTOR_BIZ.has(e.eventName) ? e.actorId || "" : "";
  return ACTOR_BIZ_V1.has(e.eventName) ? e.userId || "" : "";
}
const t3 = (u, at, name) => [u, ms(at), name];
/** Tương tác chủ động trên trình duyệt. */
export const interactLog = (journey = []) => journey.filter(e => e.uid && INTERACT_EVENTS.has(e.e)).map(e => t3(e.uid, e.at, e.e)).filter(x => Number.isFinite(x[1]));
/** Thực hiện nghiệp vụ: sự kiện máy chủ có actor là người dùng + thao tác nghiệp vụ ghi trên trình duyệt. */
export function businessLog(journey = [], biz = []) {
  const out = journey.filter(e => e.uid && BUSINESS_JOURNEY.has(e.e)).map(e => t3(e.uid, e.at, e.e));
  for (const e of biz) { const u = actorOf(e); if (u) out.push(t3(u, e.occurredAt, e.eventName)); }
  return out.filter(x => Number.isFinite(x[1]));
}
/** Thao tác thật = tương tác chủ động ∪ nghiệp vụ (một người thuộc cả hai chỉ đếm 1 lần). */
export const activityLog = (journey = [], biz = []) => [...interactLog(journey), ...businessLog(journey, biz)];
/** Truy cập của người đã đăng nhập: mọi sự kiện trình duyệt (phiên khách được gắn tài khoản qua sự kiện có uid trong cùng phiên). */
export function visitLog(journey = []) {
  const sidUser = {};
  for (const e of journey) if (e.uid && e.sid && !sidUser[e.sid]) sidUser[e.sid] = e.uid;
  const out = [];
  for (const e of journey) { const u = e.uid || sidUser[e.sid]; const t = ms(e.at); if (u && Number.isFinite(t)) out.push([u, t, e.e]); }
  return out;
}
export const activeIn = (log, from, to) => new Set(log.filter(([, t]) => t >= from && t < to).map(([u]) => u));
const delta = (a, b) => (a == null || b == null ? null : a - b);
const FEAT = { click: "bấm nút", space_pick: "chọn không gian", group_create_open: "mở tạo nhóm", assign_open: "mở giao việc", handover_start: "bắt đầu bàn giao", invite_sent: "mời thành viên", group_join_request: "xin vào nhóm", pricing_view: "xem bảng giá", plan_pick: "chọn gói", checkout_start: "mở thanh toán", checkout_qr: "tạo QR", rescue_detail: "xem Rescue", rescue_option: "chọn phương án Rescue", feedback: "góp ý", group_create: "tạo nhóm", group_join: "vào nhóm", task_create: "tạo việc", pay_ok: "thanh toán", rescue_done: "cứu tiến độ", group_created: "tạo nhóm", workspace_joined: "vào nhóm", task_assigned: "giao việc", task_handed_over: "bàn giao", task_approved: "duyệt", task_changes_requested: "yêu cầu sửa" };
/** Dữ liệu gốc của một KPI người dùng: mỗi UID → số thao tác, lần cuối, các chức năng đã dùng. */
export function sourceRows(log, from, to) {
  const m = {};
  for (const [u, t, name] of log) { if (t < from || t >= to) continue; const r = (m[u] ||= { uid: u, n: 0, last: 0, feats: {} }); r.n++; if (t > r.last) r.last = t; const fl = FEAT[name] || name; r.feats[fl] = (r.feats[fl] || 0) + 1; }
  return Object.values(m).map(r => ({ ...r, last: iso(r.last), feats: Object.entries(r.feats).sort((x, y) => y[1] - x[1]).map(([k2, n]) => `${k2} ×${n}`) })).sort((x, y) => y.n - x.n);
}

/** Hàng KPI đầu trang + phân tầng người dùng. Mỗi KPI kèm dữ liệu gốc (src) để bấm vào kiểm tra. */
export function execKpis({ users = [], journey = [], biz = [], days = 30, now = Date.now(), alerts = null, groups = null, compare = "prev", dataStart = null }) {
  const from = now - days * DAY, to = now + 1;
  // So sánh: "prev" = kỳ liền trước cùng độ dài · "yoy" = cùng kỳ năm trước. Kỳ so sánh nằm trước thời điểm bắt đầu có dữ liệu → "Chưa đủ dữ liệu", không so với 0.
  const prevFrom = compare === "yoy" ? from - 365 * DAY : from - days * DAY;
  const prevTo = compare === "yoy" ? to - 365 * DAY : from;
  const covered = !dataStart || prevFrom >= ms(dataStart);
  const bk = Object.fromEntries(bizKpis(biz, { from: iso(from), to: iso(to), now }).map(k => [k.id, k]));
  const ids = new Set(users.map(u => u.id));
  const only = set => new Set([...set].filter(x => ids.has(x)));
  const vis = visitLog(journey), inter = interactLog(journey), busi = businessLog(journey, biz), act = [...inter, ...busi];
  const S = (log, a, b) => only(activeIn(log, a, b));
  const visitors = S(vis, from, to), interactors = S(inter, from, to), doers = S(busi, from, to), active = S(act, from, to);
  const act30 = activeIn(act, now - 30 * DAY, to);
  const old30 = users.filter(u => u.createdAt && ms(u.createdAt) + 30 * DAY <= now);
  const inactive30 = old30.filter(u => !act30.has(u.id));
  // Kích hoạt: đã từng tạo / vào một nhóm. Người TỰ làm nghiệp vụ trong nhóm (giao việc, bàn giao, duyệt) chắc chắn đã ở trong nhóm
  // → cũng tính, kể cả khi thời điểm vào nhóm không được lưu (thành viên vào trước khi ONTA ghi joinedAt).
  const activated = only(new Set([
    ...biz.map(actorOf).filter(Boolean),
    ...journey.filter(e => e.uid && ["group_create", "group_join"].includes(e.e)).map(e => e.uid)
  ]));
  // Workspace hoạt động: có thao tác CHỦ ĐỘNG của người dùng trong kỳ (không tính sự kiện hệ thống / thụ động)
  const wsActive = p => new Set(biz.filter(e => e.workspaceId && actorOf(e) && e.occurredAt >= iso(p[0]) && e.occurredAt < iso(p[1])).map(e => e.workspaceId));
  const wsNow = wsActive([from, to]), wsPrev = wsActive([prevFrom, prevTo]);
  const k = (id, label, value, sub, def, formula, tab, extra = {}) => ({ id, label, value, sub, def, formula, tab, ...extra });
  const cmp = (cur, prev) => (covered ? { change: delta(cur, prev), prev } : { change: null, prev: null, insufficient: true });
  const userSrc = (log, set) => sourceRows(log.filter(([u]) => set.has(u)), from, to);
  const top = [
    k("total", "Tổng tài khoản thực", users.length, "Lũy kế, đã loại nội bộ / thử nghiệm", "Tài khoản hợp lệ trong tập dữ liệu đang xem. Không phụ thuộc kỳ.", "Số hồ sơ người dùng", "users", { filter: "all", src: { kind: "users", rows: users.map(u => ({ uid: u.id, at: u.createdAt || "" })) } }),
    k("visitors", "Người truy cập trong kỳ", visitors.size, "Đã đăng nhập và mở ONTA", "Người đã đăng nhập có ít nhất một lượt mở trang / chuyển trang trong kỳ. Chỉ là truy cập – chưa chắc đã sử dụng.", "Số UID duy nhất có sự kiện trình duyệt trong kỳ", "users", { ...cmp(visitors.size, S(vis, prevFrom, prevTo).size), src: { kind: "people", rows: userSrc(vis, visitors) }, needs: ["journey"] }),
    k("active", "Người có thao tác thật", active.size, `${interactors.size} tương tác · ${doers.size} làm nghiệp vụ`, "Người TỰ tương tác (bấm, mở chức năng…) hoặc TỰ làm nghiệp vụ (tạo nhóm, giao việc, bàn giao, duyệt…) trong kỳ. Không tính: chỉ mở trang, được người khác giao việc, Rescue do hệ thống, đăng ký / đăng nhập.", "Số UID duy nhất (tương tác ∪ nghiệp vụ); một người tạo 3 việc vẫn là 1 người, 3 thao tác", "users", { filter: "active", ...cmp(active.size, S(act, prevFrom, prevTo).size), src: { kind: "people", rows: userSrc(act, active) }, needs: ["journey", "biz"] }),
    k("inactive30", "Không hoạt động 30 ngày", old30.length ? inactive30.length : null, old30.length ? `trên ${old30.length} tài khoản đã đủ 30 ngày tuổi` : "Chưa có tài khoản nào đủ 30 ngày tuổi", "Tài khoản tạo từ 30 ngày trước trở lên, không có thao tác thật trong 30 ngày gần nhất.", "Tài khoản ≥ 30 ngày tuổi không có thao tác trong 30 ngày", "users", { filter: "inactive", bad: true, insufficient: !old30.length, src: { kind: "users", rows: inactive30.map(u => ({ uid: u.id, at: u.createdAt })) }, needs: ["journey", "biz"] }),
    k("workspaces", "Workspace hoạt động", wsNow.size, groups ? `trên ${groups.length} nhóm / workspace` : "Có thao tác chủ động trong kỳ", "Nhóm / workspace có ít nhất một thao tác nghiệp vụ do người dùng thực hiện trong kỳ (tạo, vào nhóm, giao việc, bàn giao, duyệt). Sự kiện hệ thống không tính.", "Số workspace khác nhau có sự kiện nghiệp vụ actor = người dùng trong kỳ", "spaces", { ...cmp(wsNow.size, wsPrev.size), src: { kind: "workspaces", ids: [...wsNow] }, needs: ["biz"] }),
    k("alerts", "Sự cố cần xử lý", alerts, alerts ? "Xem Action Center" : "Không có", "Số vấn đề Action Center phát hiện từ dữ liệu thật: lỗi, đăng nhập thất bại, ticket chưa phân công, dữ liệu chưa đồng bộ, giao dịch lỗi…", "Số mục trong Action Center", "actions", { bad: true })
  ];
  const tiers = [
    k("visitors", "Người truy cập", visitors.size, "Mở ONTA trong kỳ", top[1].def, top[1].formula, "users", { src: top[1].src, needs: ["journey"] }),
    k("interactors", "Người tương tác", interactors.size, "Bấm, mở chức năng, chọn gói…", "Người có thao tác chủ động trên giao diện trong kỳ.", "Số UID có sự kiện tương tác chủ động", "users", { src: { kind: "people", rows: userSrc(inter, interactors) }, needs: ["journey"] }),
    k("doers", "Người thực hiện nghiệp vụ", doers.size, "Tạo nhóm, giao việc, bàn giao, duyệt", "Người tự thực hiện hành động có giá trị trong kỳ (theo actorId, không theo người được giao).", "Số UID là actor của sự kiện nghiệp vụ", "users", { src: { kind: "people", rows: userSrc(busi, doers) }, needs: ["biz"] }),
    k("activated", "Người đã kích hoạt", activated.size, `trên ${users.length} tài khoản`, "Đã đạt mốc sử dụng đầu tiên: tự tạo hoặc vào ít nhất một nhóm / workspace (mọi thời điểm). Người đã tự giao việc, bàn giao hoặc duyệt trong nhóm cũng tính – họ chắc chắn đã ở trong nhóm dù ONTA chưa lưu thời điểm vào nhóm.", "Số UID là người thực hiện của bất kỳ sự kiện nghiệp vụ nào (tạo / vào nhóm, giao việc, bàn giao, duyệt)", "users", { src: { kind: "users", rows: [...activated].map(uid => ({ uid, at: "" })) }, needs: ["biz"] }),
    k("inactive30", "Người không hoạt động", top[3].value, top[3].sub, top[3].def, top[3].formula, "users", { src: top[3].src, needs: ["journey", "biz"] })
  ];
  return { biz: bk, top, tiers, cards: [] };
}

/**
 * Mỗi workspace đang ở giai đoạn nào (lấy giai đoạn xa nhất đã đạt) + cờ ngừng hoạt động 30 ngày.
 * "Đang thực hiện" chưa đo được: ONTA chưa lưu thời điểm đổi trạng thái việc – không đoán.
 */
export const WS_STAGES = [["created", "Chỉ mới tạo", "Có nhóm nhưng chưa có việc nào"], ["assigned", "Đã giao việc", "Có việc được phân công, chưa ai bàn giao"], ["handed", "Đã bàn giao", "Có bàn giao, chưa có bàn giao nào được duyệt"], ["approved", "Đã duyệt", "Có ít nhất một bàn giao được duyệt"]];
/**
 * Đặc điểm workspace – KHÔNG loại trừ nhau (một nhóm đã duyệt vẫn có thể đã ngừng hoạt động).
 * "Đang hoạt động / Không hoạt động" chỉ tính thao tác CHỦ ĐỘNG của người dùng trong kỳ (actor), không tính sự kiện hệ thống.
 */
export const WS_ATTRS = [["created", "Mới tạo", "Đã tạo workspace"], ["hasAssign", "Có giao việc", "Có ít nhất một nhiệm vụ được giao"], ["hasHandover", "Có bàn giao", "Có ít nhất một bàn giao hợp lệ"], ["hasApproval", "Có phê duyệt", "Có ít nhất một bàn giao được duyệt"], ["active", "Đang hoạt động", "Có thao tác chủ động trong kỳ"], ["inactive", "Không hoạt động", "Không có thao tác chủ động trong kỳ"]];
export function workspaceAttrs({ groups = [], biz = [], from, to }) {
  const m = {};
  const r = id => (m[id] ||= { hasAssign: false, hasHandover: false, hasApproval: false, active: false, lastActor: "", tasks: new Set() });
  for (const e of biz) {
    if (!e.workspaceId) continue;
    const x = r(e.workspaceId);
    if (e.eventName === "task_assigned") { x.hasAssign = true; if (e.meta?.task) x.tasks.add(e.meta.task); }
    if (e.eventName === "task_handed_over") x.hasHandover = true;
    if (e.eventName === "task_approved") x.hasApproval = true;
    if (actorOf(e)) { if (e.occurredAt >= from && e.occurredAt < to) x.active = true; if (e.occurredAt > x.lastActor) x.lastActor = e.occurredAt; }
  }
  const rows = groups.map(g => { const x = m[g.bid] || r(g.bid); return { g, created: true, hasAssign: x.hasAssign, hasHandover: x.hasHandover, hasApproval: x.hasApproval, active: x.active, inactive: !x.active, lastActor: x.lastActor, tasks: x.tasks.size }; });
  return { rows, attrs: WS_ATTRS.map(([k, label, def]) => ({ k, label, def, n: rows.filter(x => x[k]).length })) };
}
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
    if (e.eventName === "task_handed_over") hand[t] = (hand[t] || 0) + 1;
    if ((e.eventName === "task_approved" || e.eventName === "task_changes_requested") && (!review[t] || e.occurredAt > review[t].at)) review[t] = { at: e.occurredAt, ok: e.eventName === "task_approved" };
  }
  const due = d => (d ? Date.parse(`${d}T23:59:59+07:00`) : null);
  const stateOf = a => { const t = a.meta?.task, r = review[t]; if (r?.ok) return "approved"; if (r) return "changes"; if (hand[t]) return "waiting"; const d = due(a.meta?.due); return d == null || Number.isNaN(d) ? "nodue" : d < now ? "overdue" : "notdue"; };
  const REASON = { approved: "Hoàn tất", changes: "Bàn giao bị yêu cầu sửa, chưa nộp lại được duyệt", waiting: "Đã nộp, chờ người duyệt", overdue: "Đã quá hạn mà chưa có bàn giao nào", notdue: "Chưa đến hạn – chưa bàn giao không phải là trễ", nodue: "Việc không có hạn, chưa bàn giao" };
  const seen = new Set(), list = [], items = [];
  for (const a of assigned) {
    const t = a.meta?.task; if (!t || seen.has(t)) continue; seen.add(t);
    const s = stateOf(a); list.push(s);
    // Dữ liệu gốc từng nhiệm vụ: mỗi việc tính 1 lần dù bàn giao nhiều lần
    items.push({ task: t, workspaceId: a.workspaceId, assignee: a.targetUserId || (a.schemaVersion >= 2 ? "" : a.userId), by: actorOf(a), assignedAt: a.occurredAt, due: a.meta?.due || "", state: s, handovers: hand[t] || 0, review: review[t]?.at || "", reason: REASON[s] });
  }
  return { total: list.length, items, rows: TASK_STATES.map(([k, label]) => ({ k, label, n: list.filter(x => x === k).length })) };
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
/**
 * Hoạt động theo NGÀY LỊCH (giờ máy admin = giờ Việt Nam, 00:00–23:59): ngày → tập UID có thao tác thật.
 * Dựng lại từ lịch sử sự kiện đã lưu → xem lại được mọi ngày đã có dữ liệu, không cần chụp ảnh số liệu.
 */
export function activityByDay(journey = [], biz = []) {
  const byDay = new Map();
  for (const [u, t] of activityLog(journey, biz)) { const d = toDateStr(new Date(t)); if (!byDay.has(d)) byDay.set(d, new Set()); byDay.get(d).add(u); }
  return byDay;
}
/** DAU / WAU / MAU tại một ngày: DAU = có thao tác trong ngày đó; WAU = 7 ngày kết thúc ngày đó; MAU = 30 ngày. */
export function dauWauMauOn(byDay, day) {
  const uni = n => { const s2 = new Set(); for (let i = 0; i < n; i++) for (const u of byDay.get(addDays(day, -i)) || []) s2.add(u); return s2; };
  const d = byDay.get(day) || new Set(), w = uni(7), m = uni(30);
  return { day, dau: d.size, wau: w.size, mau: m.size, dauIds: [...d], wauIds: [...w], mauIds: [...m] };
}
/** DAU / WAU / MAU của HÔM NAY (ngày lịch, tính tới hiện tại). */
export function dauWauMau(journey, biz, now = Date.now()) {
  const r = dauWauMauOn(activityByDay(journey, biz), toDateStr(new Date(now)));
  return { dau: r.dau, wau: r.wau, mau: r.mau };
}
/** Lịch sử theo ngày: [{ day, dau, wau, mau, dauIds }] cho "days" ngày, kết thúc ở ngày "to". */
export function activityHistory(journey = [], biz = [], { to = toDateStr(), days = 30 } = {}) {
  const byDay = activityByDay(journey, biz);
  return [...Array(days)].map((_, i) => dauWauMauOn(byDay, addDays(to, i - days + 1)));
}
/**
 * Giữ chân D1 thật theo từng ngày bắt đầu (cohort theo ngày).
 * basis "first_active": ngày đầu tiên người đó có thao tác thật · basis "signup": ngày tạo tài khoản.
 * Quay lại D1 = có thao tác thật vào NGÀY LỊCH tiếp theo. Ngày tiếp theo chưa kết thúc → "đang đo" (chưa tính vào tỷ lệ chung).
 * → { rows: [{ day, n, back, rate, state: "done"|"measuring"|"future", ids, backIds }], total: { n, back, rate } }
 */
export function d1Cohorts({ journey = [], biz = [], users = [], basis = "first_active", today = toDateStr(), days = 30 } = {}) {
  const byDay = activityByDay(journey, biz);
  const start = {};
  if (basis === "signup") { for (const u of users) if (u.createdAt) start[u.id] = toDateStr(new Date(u.createdAt)); }
  else for (const [d, set] of [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]))) for (const u of set) if (!start[u]) start[u] = d;
  const groups = {};
  for (const [u, d] of Object.entries(start)) if (d >= addDays(today, -days)) (groups[d] ||= []).push(u);
  const rows = Object.entries(groups).sort((a, b) => b[0].localeCompare(a[0])).map(([day, ids]) => {
    const next = addDays(day, 1);
    const act = byDay.get(next) || new Set();
    const backIds = ids.filter(u => act.has(u));
    const state = next > today ? "future" : next === today ? "measuring" : "done";
    return { day, n: ids.length, back: backIds.length, rate: state === "future" ? null : Math.round((backIds.length / ids.length) * 1000) / 10, state, ids, backIds };
  });
  const done = rows.filter(r => r.state === "done");
  const n = done.reduce((s2, r) => s2 + r.n, 0), back = done.reduce((s2, r) => s2 + r.back, 0);
  return { rows, total: { n, back, rate: n ? Math.round((back / n) * 1000) / 10 : null, cohorts: done.length } };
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
  const js = d1.filter(e => e.e === "js_error" && !isExternalError(e)), jsS = new Set(js.map(e => e.sid)).size;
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
  const errs = d1.filter(e => (e.e === "js_error" || e.e === "fs_error") && !isExternalError(e));
  if (errs.length) add("errors_24h", errs.length >= 10 ? "bad" : "warn", "Lỗi API hoặc thao tác thất bại", "Điều tra", errs.length, `${errs.filter(e => e.e === "js_error").length} lỗi giao diện, ${errs.filter(e => e.e === "fs_error").length} lỗi lưu dữ liệu trong 24 giờ.`, `${new Set(errs.map(e => e.sid)).size} phiên bị ảnh hưởng.`, "monitor");
  const lf = d1.filter(e => e.e === "login_fail").length;
  if (lf >= 5) add("login_fail", lf >= 20 ? "bad" : "warn", "Đăng nhập thất bại tăng", "An ninh", lf, `${lf} lần đăng nhập thất bại trong 24 giờ.`, "Có thể là người dùng quên mật khẩu hoặc thử mật khẩu hàng loạt.", "security");
  const open = feedback.filter(f => f.status === "open" && !f.assignee);
  if (open.length) add("tickets_unassigned", open.length >= 5 ? "bad" : "warn", "Ticket hỗ trợ chưa có người phụ trách", "Cần phân công", open.length, `${open.length} góp ý / báo lỗi đang mở chưa ai nhận.`, "Người dùng chờ phản hồi.", "support");
  const sk = Object.values(sync?.skipped || {}).reduce((s, n) => s + n, 0);
  if (sk && false) add("skipped_events", "info", "Sự kiện thiếu thời điểm gốc", "Chất lượng dữ liệu", sk, "Bản ghi cũ thiếu thời điểm / người thực hiện nên không dựng được sự kiện (không tạo thời điểm giả).", "Một số chỉ số lịch sử (vd kích hoạt) thiếu mẫu.", "data");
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
  task_block_reported: "Thành viên báo việc bị chặn bởi đầu vào", task_block_decided: "Nhóm trưởng chọn phương án cho việc bị chặn", update_requested: "Nhóm trưởng gửi yêu cầu cập nhật", update_no_reply: "Hết hạn phản hồi mà chưa có cập nhật (hệ thống)",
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

/** 4 trạng thái chất lượng dữ liệu. ok = Đã xác minh · warn = Cần đối soát · na = Chưa đo · bad = Lỗi dữ liệu. */
export const DQ_LABEL = { ok: "Đã xác minh", warn: "Cần đối soát", na: "Chưa đo", low: "Chưa đủ dữ liệu", bad: "Lỗi dữ liệu" };
export const DQ_HINT = { ok: "Có dữ liệu nguồn, đã đối soát", warn: "Có số liệu nhưng chưa xác nhận tính đúng", na: "Chưa có tracking cần thiết", low: "Chưa đủ thời gian hoặc số quan sát", bad: "Truy vấn thất bại, sai định dạng hoặc bất nhất" };
/** Giá trị KPI: nếu nguồn cần dùng bị lỗi truy vấn thì trả về lỗi, KHÔNG trả về 0. */
export function kpiState(value, needs = [], srcErr = {}) {
  const err = needs.filter(n => srcErr[n]);
  if (err.length) return { state: "error", value: null, err: err.map(n => `${n}: ${srcErr[n]}`).join(" · ") };
  return value == null ? { state: "na", value: null } : { state: "ok", value };
}
/** Trạng thái hiển thị của một KPI (5 trạng thái): lỗi nguồn → "Lỗi dữ liệu"; chưa đủ thời gian quan sát → "Chưa đủ dữ liệu"; null → "Chưa đo". */
export function kpiDisplayState(k, srcErr = {}) {
  const st = kpiState(k.value, k.needs || [], srcErr);
  if (st.state === "error") return { s: "bad", label: DQ_LABEL.bad, err: st.err };
  if (k.insufficient) return { s: "low", label: DQ_LABEL.low };
  if (k.value == null) return { s: "na", label: DQ_LABEL.na };
  return { s: k.verified === false ? "warn" : "ok", label: k.verified === false ? DQ_LABEL.warn : DQ_LABEL.ok };
}
/** Chất lượng dữ liệu: mỗi kiểm tra có trạng thái ok | warn | bad | na và chi tiết. srcErr: lỗi truy vấn theo nguồn. */
export function dataQuality({ journey = [], biz = [], users = [], authCount = null, sync = null, now = Date.now(), srcErr = {} }) {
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
  const SRC = { journey: "hành trình (journey)", biz: "sự kiện nghiệp vụ (bizEvents)", groupEvents: "sự kiện nhóm (events)" };
  const errs = Object.entries(srcErr || {});
  // Nguồn bị lỗi thì các kiểm tra dựa trên nguồn đó không được báo "Đạt" với dữ liệu rỗng
  const jErr = Boolean(srcErr?.journey), bErr = Boolean(srcErr?.biz);
  const J = (st) => (jErr ? "bad" : st), B = (st) => (bErr ? "bad" : st);
  return [
    c("query", "Truy vấn dữ liệu", errs.length ? "bad" : "ok", errs.length ? `Đọc lỗi: ${errs.map(([k2, m]) => `${SRC[k2] || k2} – ${m}`).join(" · ")}. Số liệu từ nguồn này đang THIẾU, không phải bằng 0.` : "Đọc được mọi nguồn: hành trình, sự kiện nghiệp vụ, sự kiện nhóm"),
    c("recon", "Đối soát tài khoản", authCount == null ? "na" : authCount === users.length && users.length === signupEv ? "ok" : "warn", `Firebase Auth: ${authCount ?? "chưa lấy được"} · hồ sơ Firestore: ${users.length} · sự kiện đăng ký: ${signupEv}`),
    c("sync", "Độ mới sự kiện nghiệp vụ", !sync ? "bad" : now - ms(sync.at) > DAY ? "warn" : "ok", sync ? `Đồng bộ lúc ${new Date(sync.at).toLocaleString("vi-VN")} · quét ${sync.scanned}, mới ${sync.created}, đã có ${sync.existing}` : "Chưa đồng bộ lần nào"),
    c("skipped", "Bản ghi không dựng được", sk ? "warn" : sync ? "ok" : "na", sk ? `${sk} bản ghi thiếu thời điểm / người thực hiện – không tạo thời điểm giả` : "Không có"),
    c("biz_schema", "Sự kiện nghiệp vụ đúng định dạng", B(bizBad.length || bizUnknown.length ? "bad" : biz.length ? "ok" : "na"), `${biz.length} sự kiện · thiếu trường bắt buộc: ${bizBad.length} · tên lạ: ${bizUnknown.length}`),
    c("actor", "Sự kiện nghiệp vụ có người thực hiện (actorId)", B(!biz.length ? "na" : biz.some(e => (e.schemaVersion || 1) < 2) ? "warn" : "ok"), `${biz.filter(e => (e.schemaVersion || 1) < 2).length} bản ghi schema cũ chưa có actorId / initiatorType – bấm “Đồng bộ lại” để cập nhật · ${biz.filter(e => e.initiatorType === "system").length} sự kiện hệ thống (không tính là hoạt động người dùng)`),
    c("time", "Thời điểm hợp lệ (trình duyệt)", J(bad.length || future.length ? "warn" : journey.length ? "ok" : "low"), `${bad.length} sai định dạng · ${future.length} ở tương lai (> 5 phút, đồng hồ máy người dùng lệch)`),
    c("dup", "Sự kiện trình duyệt trùng lặp", J(dup ? "warn" : journey.length ? "ok" : "na"), `${dup} bản ghi trùng hoàn toàn (cùng phiên, sự kiện, thời điểm, trang)`),
    c("ghost", "Sự kiện của tài khoản không còn", J(ghost.length ? "warn" : journey.length ? "ok" : "na"), `${ghost.length} sự kiện gắn UID không có hồ sơ (tài khoản đã xoá hoặc chưa tạo hồ sơ)`)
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
    // Có việc: người NHẬN việc (targetUserId; bản ghi v1 lưu ở userId) và người GIAO (actor / người tạo nhóm)
    if (e.eventName === "task_assigned") { hit(e.targetUserId || (e.schemaVersion >= 2 ? "" : e.userId), 3, e.occurredAt); if (actorOf(e)) hit(actorOf(e), 3, e.occurredAt); if (lead) hit(lead, 3, e.occurredAt); }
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
