// Action Center: gom mọi cảnh báo phát hiện TỰ ĐỘNG từ dữ liệu thật thành một danh sách thống nhất, kèm bằng chứng.
// Cảnh báo = tín hiệu hệ thống phát hiện, chưa ai xác minh. Khi Admin xác nhận / nhận xử lý → thành sự cố / công việc xử lý.
// Trạng thái xử lý (người phụ trách, hạn, lịch sử) lưu ở adminConfig/actions theo khoá ổn định của cảnh báo.
import { ONLINE_MS } from "./live.js";
import { isExternalError } from "./errorCenter.js";

const DAY = 86400000, MIN = 60000;
const ms = s => Date.parse(s);
export const SEVERITY = { high: ["bad", "Cao"], medium: ["warn", "Trung bình"], low: ["info", "Thấp"] };
export const SOURCES = ["Hệ thống", "Live Monitor", "Dữ liệu", "Hạ tầng", "Bảo mật", "Hỗ trợ", "Thanh toán", "Phê duyệt"];
export const AL_STATUS = { new: "Cần xác minh", ack: "Đã xác nhận", doing: "Đang xử lý", done: "Đã xử lý", ignored: "Không phải sự cố" };
/** Hạn xử lý mặc định theo mức độ (khi Admin chưa đặt hạn). */
export const DEFAULT_DUE_H = { high: 24, medium: 72, low: 168 };

/** Mã cảnh báo ổn định từ khoá (AL-0000 … AL-9999). */
export function alertId(key) { let h = 7; for (const c of String(key)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return `AL-${String(h % 10000).padStart(4, "0")}`; }

const LVL = { bad: "high", warn: "medium", info: "low" };
const SRC = { errors_p1: "Hệ thống", errors_24h: "Hệ thống", signup_mismatch: "Dữ liệu", login_fail: "Bảo mật", tickets_unassigned: "Hỗ trợ", skipped_events: "Dữ liệu", sync_missing: "Dữ liệu", sync_stale: "Dữ liệu", payments: "Thanh toán", plans_expiring: "Thanh toán", denied: "Bảo mật" };
const UNIT = { errors_p1: "nhóm lỗi", errors_24h: "phiên", signup_mismatch: "tài khoản", login_fail: "lần", tickets_unassigned: "ticket", skipped_events: "bản ghi", sync_missing: "nguồn dữ liệu", sync_stale: "giờ trễ", payments: "giao dịch", plans_expiring: "workspace", denied: "lần" };
const AREA = { errors_p1: "Giao diện / lưu dữ liệu", errors_24h: "Giao diện / lưu dữ liệu", signup_mismatch: "Tài khoản", login_fail: "Đăng nhập", tickets_unassigned: "Hỗ trợ khách hàng", skipped_events: "Sự kiện nghiệp vụ", sync_missing: "Sự kiện nghiệp vụ", sync_stale: "Sự kiện nghiệp vụ", payments: "Thanh toán", plans_expiring: "Gói dịch vụ", denied: "Quyền Admin" };

/**
 * Danh sách cảnh báo đang hiệu lực. ctx: { acts (actionItems), journey, presence (đã lọc theo bộ lọc), feedback, logs, payments, sync, errGroups, approvals, now }.
 * Mỗi cảnh báo: { key, id, title, desc, source, severity, impact: {n, unit}, area, detectedAt, evidence: {cols, rows}, tab }.
 */
export function buildAlerts({ acts = [], journey = [], presence = [], feedback = [], logs = [], payments = [], sync = null, errGroups = [], approvals = [], backup = undefined, now = Date.now() }) {
  const out = [];
  const d1 = journey.filter(e => ms(e.at) > now - DAY);
  for (const a of acts) {
    let ev = { cols: ["Thông tin"], rows: [[a.cause]] }, detected = null, impact = { n: a.count, unit: UNIT[a.key] || "" };
    if (a.key === "errors_24h") {
      const errs = d1.filter(e => (e.e === "js_error" || e.e === "fs_error") && !isExternalError(e)).sort((x, y) => y.at.localeCompare(x.at));
      ev = { cols: ["Thời điểm", "Loại", "Lỗi", "Phiên", "Trang"], rows: errs.slice(0, 50).map(e => [e.at, e.e === "js_error" ? "Giao diện" : "Lưu dữ liệu", e.err || e.meta || "", e.sid, e.path || ""]) };
      detected = errs[errs.length - 1]?.at; impact = { n: new Set(errs.map(e => e.sid)).size, unit: "phiên" };
    } else if (a.key === "errors_p1") {
      const g = errGroups.filter(x => x.auto === "P1");
      ev = { cols: ["Mã lỗi", "Lỗi", "Phiên 24 giờ", "Lần cuối"], rows: g.map(x => [x.id, x.message, x.sessions24, x.last]) }; detected = g.map(x => x.first).sort()[0];
    } else if (a.key === "login_fail") {
      const l = d1.filter(e => e.e === "login_fail");
      ev = { cols: ["Thời điểm", "Mã lỗi", "Phiên"], rows: l.slice(0, 50).map(e => [e.at, e.err || "", e.sid]) }; detected = l.map(e => e.at).sort()[0];
    } else if (a.key === "tickets_unassigned") {
      const f = feedback.filter(x => x.status === "open" && !x.assignee);
      ev = { cols: ["Gửi lúc", "Loại", "Nội dung", "Email"], rows: f.map(x => [x.at, x.type, String(x.text).slice(0, 120), x.email || ""]) }; detected = f.map(x => x.at).sort()[0];
    } else if (a.key === "skipped_events" || a.key === "sync_stale" || a.key === "sync_missing") {
      ev = { cols: ["Nội dung", "Giá trị"], rows: [["Lần đồng bộ gần nhất", sync?.at || "Chưa có"], ["Quét / mới / đã có", sync ? `${sync.scanned} / ${sync.created} / ${sync.existing}` : "—"], ...Object.entries(sync?.skipped || {}).map(([k, n]) => [k, n])] }; detected = sync?.at;
    } else if (a.key === "payments") {
      const p = (payments || []).filter(x => ms(x.at) > now - 7 * DAY && ["underpaid", "unmatched"].includes(x.result));
      ev = { cols: ["Thời điểm", "Số tiền", "Mã", "Kết quả", "Ghi chú"], rows: p.map(x => [x.at, x.amount, x.code || "", x.result, x.reason || ""]) }; detected = p.map(x => x.at).sort()[0];
    } else if (a.key === "denied") {
      const d = logs.filter(l => l.action === "denied" && ms(l.at) > now - 7 * DAY);
      ev = { cols: ["Thời điểm", "Admin", "Đối tượng", "Chi tiết"], rows: d.map(l => [l.at, l.adminEmail, l.targetEmail || l.targetId, l.detail]) }; detected = d.map(l => l.at).sort()[0];
    } else if (a.key === "signup_mismatch") {
      ev = { cols: ["Thông tin"], rows: [[a.cause], ["Mở 6.4 Chất lượng & quản trị dữ liệu → Đối soát tài khoản để xem chi tiết."]] };
    }
    out.push({ key: a.key, title: a.title, desc: `${a.cause} ${a.impact}`, source: SRC[a.key] || "Hệ thống", severity: LVL[a.level] || "low", impact, area: AREA[a.key] || "", detectedAt: detected || null, evidence: ev, tab: a.tab });
  }
  // Live Monitor: phiên gặp lỗi trong 60 phút, phiên mất heartbeat > 5 phút
  const errS = presence.filter(r => r.errAt && now - ms(r.errAt) < 60 * MIN);
  if (errS.length) out.push({ key: "live_errors", title: "Phiên gặp lỗi trong 60 phút", desc: `Có ${errS.length} phiên phát sinh lỗi trong 60 phút gần nhất.`, source: "Live Monitor", severity: errS.length >= 5 ? "high" : "medium", impact: { n: errS.length, unit: "phiên" }, area: [...new Set(errS.map(r => r.area))].join(", "), detectedAt: errS.map(r => r.errAt).sort()[0], evidence: { cols: ["Phiên", "UID", "Trang", "Lỗi", "Lúc"], rows: errS.map(r => [r.sid, r.uid || "Khách", r.page, r.err, r.errAt]) }, tab: "live" });
  const lost = presence.filter(r => r.state !== "ended" && now - ms(r.lastAt) > 5 * MIN && now - ms(r.lastAt) < 30 * MIN && now - ms(r.lastAt) > ONLINE_MS);
  if (lost.length) out.push({ key: "live_lost", title: "Phiên không gửi heartbeat", desc: `${lost.length} phiên không có tín hiệu > 5 phút (đóng máy, mất mạng hoặc treo tab).`, source: "Live Monitor", severity: "medium", impact: { n: lost.length, unit: "phiên" }, area: [...new Set(lost.map(r => r.area))].join(", "), detectedAt: lost.map(r => r.lastAt).sort()[0], evidence: { cols: ["Phiên", "UID", "Trang", "Heartbeat cuối"], rows: lost.map(r => [r.sid, r.uid || "Khách", r.page, r.lastAt]) }, tab: "live" });
  // Ticket quá hạn
  const over = feedback.filter(t => t.status !== "done" && (t.due ? t.due < new Date(now).toISOString().slice(0, 10) : now - ms(t.at) > 3 * DAY));
  if (over.length) out.push({ key: "tickets_overdue", title: "Ticket hỗ trợ quá hạn", desc: `${over.length} ticket quá hạn xử lý (quá hạn đặt, hoặc mở > 3 ngày chưa có hạn).`, source: "Hỗ trợ", severity: over.length >= 3 ? "high" : "medium", impact: { n: over.length, unit: "ticket" }, area: "Hỗ trợ khách hàng", detectedAt: over.map(t => t.at).sort()[0], evidence: { cols: ["Gửi lúc", "Nội dung", "Phụ trách", "Hạn"], rows: over.map(t => [t.at, String(t.text).slice(0, 120), t.assignee || "Chưa có", t.due || "—"]) }, tab: "support" });
  // Phê duyệt đang chờ
  const pend = approvals.filter(a => a.status === "pending" && now - ms(a.requestedAt) <= 7 * DAY);
  if (pend.length) out.push({ key: "approvals_pending", title: "Thay đổi chờ phê duyệt", desc: `${pend.length} thay đổi nhạy cảm đang chờ Super Admin phê duyệt.`, source: "Phê duyệt", severity: "medium", impact: { n: pend.length, unit: "yêu cầu" }, area: "Phân quyền & cấu hình", detectedAt: pend.map(a => a.requestedAt).sort()[0], evidence: { cols: ["Mã", "Nội dung", "Người đề nghị", "Lúc"], rows: pend.map(a => [a.id, a.title, a.requestedByEmail, a.requestedAt]) }, tab: "roles" });
  // Sao lưu: chưa có hoặc quá 7 ngày chưa tải bản sao lưu toàn bộ dữ liệu (backup === undefined: chưa đọc được → không cảnh báo)
  if (backup !== undefined && (!backup?.lastFullAt || now - ms(backup.lastFullAt) > 7 * DAY)) out.push({ key: "backup_due", title: backup?.lastFullAt ? "Quá 7 ngày chưa sao lưu dữ liệu" : "Chưa sao lưu dữ liệu lần nào", desc: "Firestore chưa có sao lưu tự động. Nếu dữ liệu bị xoá nhầm sẽ không khôi phục được. Tải bản sao lưu toàn bộ ở 5.5 Tài nguyên, chi phí & sao lưu.", source: "Hạ tầng", severity: backup?.lastFullAt ? "medium" : "high", impact: { n: 1, unit: "toàn hệ thống" }, area: "Dữ liệu", detectedAt: backup?.lastFullAt || null, evidence: { cols: ["Nội dung", "Giá trị"], rows: [["Lần sao lưu toàn bộ gần nhất", backup?.lastFullAt || "Chưa có"], ["Sao lưu tự động Google Cloud", "Chưa bật (cần gói Blaze)"]] }, tab: "resources" });
  return out.map(a => ({ ...a, id: alertId(a.key) }));
}

/** Gộp cảnh báo đang hiệu lực với trạng thái đã lưu. Cảnh báo đã xử lý mà số lượng tăng lại → tự mở lại (tái phát). */
export function withState(alerts, states = {}, now = Date.now()) {
  return alerts.map(a => {
    const s = states[a.key] || {};
    const reopened = ["done", "ignored"].includes(s.status) && s.count != null && a.impact.n > s.count;
    const status = reopened ? "new" : s.status || "new";
    const detectedAt = a.detectedAt || s.firstSeen || null;
    const due = s.due || (detectedAt ? new Date(ms(detectedAt) + DEFAULT_DUE_H[a.severity] * 3600000).toISOString() : null);
    return { ...a, status, reopened, owner: s.owner || "", due, dueAuto: !s.due, history: s.history || [], doneAt: s.doneAt || null, detectedAt, live: true };
  });
}
/** Cảnh báo đã xử lý xong không còn hiệu lực (giữ lại để xem lịch sử, tính KPI). */
export function closedFromStates(states = {}, activeKeys = new Set(), now = Date.now(), days = 30) {
  return Object.entries(states).filter(([k, s]) => !activeKeys.has(k) && s && s.snap && ["done", "ignored"].includes(s.status) && s.doneAt && now - ms(s.doneAt) <= days * DAY)
    .map(([k, s]) => ({ key: k, id: alertId(k), ...s.snap, status: s.status, owner: s.owner || "", due: s.due || null, history: s.history || [], doneAt: s.doneAt, detectedAt: s.firstSeen || s.snap.detectedAt || null, evidence: { cols: ["Thông tin"], rows: [["Cảnh báo không còn xuất hiện trong dữ liệu hiện tại."]] }, live: false }));
}
export const isOpen = a => !["done", "ignored"].includes(a.status);
export const isOverdue = (a, now = Date.now()) => isOpen(a) && a.due && ms(a.due) < now;

/** KPI đầu trang. all = đang hiệu lực + đã đóng (30 ngày). */
export function alertKpis(all, states = {}, now = Date.now()) {
  const open = all.filter(isOpen);
  const doneIn = (a, b) => Object.values(states).filter(s => s && ["done"].includes(s.status) && s.doneAt && ms(s.doneAt) >= a && ms(s.doneAt) < b);
  const rate = list => { const w = list.filter(s => s.due || s.dueAuto); if (!list.length) return null; const ok = list.filter(s => !s.due || ms(s.doneAt) <= ms(s.due)); return Math.round((ok.length / list.length) * 100); };
  const cur = doneIn(now - 30 * DAY, now + 1), prev = doneIn(now - 60 * DAY, now - 30 * DAY);
  const r = rate(cur), rp = rate(prev);
  return {
    urgent: open.filter(a => a.severity === "high").length,
    doing: all.filter(a => a.status === "doing").length,
    unassigned: open.filter(a => !a.owner).length,
    done30: cur.length,
    overdue: open.filter(a => isOverdue(a, now)).length,
    onTime: r, onTimeChange: r != null && rp != null ? r - rp : null
  };
}
