// Rescue 2.0 – từ cảnh báo đến giải quyết: Phát hiện nguy cơ → Hỏi nguyên nhân → Đề xuất hành động → Hỗ trợ thực hiện
// → Bàn giao hoặc phân công lại → Xác nhận đã giải quyết. Hàm thuần, không phụ thuộc trình duyệt.
// Trạng thái Rescue nằm riêng trong task.rescue, KHÔNG thay trạng thái công việc chính (task.status).

/** Trạng thái Rescue: ý nghĩa và hành động tiếp theo. "risk" không lưu, được tính từ dữ liệu việc. */
import { blockOf } from "./blocking.js";

export const RESCUE_STATES = {
  risk: { label: "Phát hiện nguy cơ", meaning: "Có dấu hiệu cần kiểm tra", next: "Đề nghị thành viên cập nhật", tone: "warn" },
  cause_wait: { label: "Chờ xác nhận nguyên nhân", meaning: "Chưa biết lý do thực tế", next: "Hỏi nguyên nhân", tone: "warn" },
  supported: { label: "Đang được hỗ trợ", meaning: "Đã có người nhận yêu cầu hỗ trợ", next: "Theo dõi phản hồi", tone: "info" },
  coord: { label: "Chờ điều phối", meaning: "Cần nhóm trưởng quyết định", next: "Hỗ trợ, điều chỉnh hoặc chuyển giao", tone: "bad" },
  handover_wait: { label: "Chờ nhận bàn giao", meaning: "Đã đề xuất người thay thế", next: "Chờ người đó chấp nhận", tone: "info" },
  fixing: { label: "Đang khắc phục", meaning: "Đã có phương án được xác nhận", next: "Tiếp tục nhiệm vụ", tone: "ok" },
  verify_wait: { label: "Chờ duyệt minh chứng", meaning: "Đã nộp kết quả sau khi cứu", next: "Người duyệt xác nhận đạt hoặc yêu cầu sửa", tone: "info" },
  resolved: { label: "Đã giải quyết", meaning: "Vấn đề đã được xử lý", next: "Trở lại quy trình bình thường", tone: "ok" }
};

/** 5 bước hiển thị trên thanh tiến trình của bảng Rescue. */
export const RESCUE_STEPS = ["Cảnh báo", "Nguyên nhân", "Hướng xử lý", "Bàn giao", "Xác nhận"];
export function stepOf(state) {
  return { risk: 0, cause_wait: 1, coord: 2, supported: 2, fixing: 2, handover_wait: 3, verify_wait: 4, resolved: 4 }[state] ?? 0;
}

/**
 * 8 nguyên nhân Rescue cần nhận biết. after: trạng thái sau khi thành viên chọn.
 * - fixing: thành viên tự xử lý được ngay (ONTA mở đúng chỗ cần làm)
 * - coord: cần nhóm trưởng quyết định / hỗ trợ
 */
export const CAUSES = [
  { id: "not_started", label: "Chưa bắt đầu", help: "Mở yêu cầu và checklist, làm bước đầu tiên.", after: "fixing" },
  { id: "unclear", label: "Không hiểu đề bài", help: "Gửi câu hỏi cụ thể đến nhóm trưởng.", after: "coord", ask: "Bạn chưa hiểu chỗ nào?" },
  { id: "materials", label: "Thiếu nguồn tài liệu", help: "Xem tài liệu nhóm và yêu cầu hỗ trợ tìm nguồn.", after: "coord", ask: "Bạn đang thiếu tài liệu gì?" },
  { id: "waiting", label: "Đang chờ người khác", help: "Chỉ ra người hoặc phần việc bạn đang chờ.", after: "coord", ask: "Bạn đang chờ gì từ người đó?" },
  { id: "not_submitted", label: "Đã làm nhưng chưa nộp", help: "Mở ngay phần bàn giao kết quả.", after: "fixing" },
  { id: "no_time", label: "Không đủ thời gian", help: "Đề nghị điều chỉnh kế hoạch hoặc chia lại đầu việc.", after: "coord", ask: "Bạn cần thêm bao lâu, hoặc phần nào nên chia cho người khác?" },
  { id: "cannot_continue", label: "Không thể tiếp tục", help: "Gửi đề nghị bàn giao để nhóm trưởng phân công lại.", after: "coord" },
  { id: "changes", label: "Bài bị yêu cầu sửa", help: "Mở đúng phản hồi và phiên bản cần chỉnh sửa.", after: "fixing" }
];
export const causeOf = id => CAUSES.find(c => c.id === id);

const ACTIVE = s => s && s !== "resolved";
const isOpen = t => t.status !== "approved" && t.status !== "submitted";
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / 86400000);

/**
 * Phát hiện nguy cơ (không kết luận trách nhiệm cá nhân):
 * - việc đã nộp chờ duyệt / đã duyệt: không cảnh báo
 * - bị yêu cầu sửa; quá hạn; hoặc còn ≤ warnDays ngày mà chưa có bản bàn giao
 * Trả về lý do ngắn hoặc null.
 */
export function detectRisk(task, today, warnDays = 2) {
  if (!isOpen(task) || task.deferred) return null;
  if (task.status === "changes") return "Bài bị yêu cầu sửa";
  if (!task.dueDate) return null;
  const d = daysBetween(today, task.dueDate);
  const noHandoff = !(task.handoffs || []).some(h => !h.draft);
  const b = blockOf(task.id);
  if (b?.blocked && b.level === "blocked" && b.note?.state !== "can_work") return `Bị chặn bởi đầu vào: đang chờ “${b.waiting[0].title}”`;
  if (d < 0) return `Quá hạn ${-d} ngày`;
  if (d <= warnDays && noHandoff) return d === 0 ? "Đến hạn hôm nay, chưa có bản bàn giao" : "Sắp đến hạn, chưa có bản bàn giao";
  return null;
}

/** Trạng thái Rescue hiện tại của việc (null = bình thường, không cần hiện Rescue). */
export function rescueState(task, today, warnDays) {
  if (ACTIVE(task.rescue?.state)) return task.rescue.state;
  return detectRisk(task, today, warnDays) ? "risk" : null;
}

const stamp = (by, now) => ({ by, at: now });
function withLog(task, patch, by, now, text) {
  const prev = task.rescue || {};
  const rescue = { ...prev, ...patch };
  return { rescue: { ...rescue, log: [...(prev.log || []), { ...stamp(by, now), state: rescue.state, text }] } };
}

/** Thành viên mở Rescue: chờ xác nhận nguyên nhân. */
export function openRescue(task, by, now, meta = {}) {
  if (ACTIVE(task.rescue?.state)) return null;
  return withLog({ ...task, rescue: { openedAt: now } }, { state: "cause_wait", openedAt: now, cause: "", note: "", caseNo: meta.caseNo || 0, before: meta.before || null, result: null, closedAt: null, respondBy: null, respondedAt: null, peer: null }, by, now, meta.caseNo ? "Mở hồ sơ #" + caseCode(meta.caseNo) + ", chờ xác nhận nguyên nhân" : "Mở Rescue, chờ xác nhận nguyên nhân");
}

/**
 * Thành viên xác nhận nguyên nhân. data: { note, waitingOn (memberId), needDate, handover: { reason, done, draftUrl, missing } }
 * Không tự gia hạn deadline, không đổi người phụ trách.
 */
export function setCause(task, causeId, data, by, now, meta = {}) {
  const c = causeOf(causeId);
  if (!c) throw new Error("Nguyên nhân không hợp lệ");
  if (causeId === "cannot_continue" && !data?.handover?.reason?.trim()) throw new Error("Hãy nêu lý do không thể tiếp tục");
  if (c.ask && causeId !== "waiting" && !data?.note?.trim()) throw new Error("Hãy ghi rõ để nhóm trưởng hỗ trợ đúng chỗ");
  const patch = {
    state: c.after, cause: causeId, note: (data?.note || "").trim(),
    waitingOn: causeId === "waiting" ? data?.waitingOn || "" : "",
    needDate: causeId === "no_time" ? data?.needDate || "" : "",
    handover: causeId === "cannot_continue" ? { reason: data.handover.reason.trim(), done: (data.handover.done || "").trim(), draftUrl: (data.handover.draftUrl || "").trim(), missing: (data.handover.missing || "").trim(), from: by, at: now } : null,
    openedAt: task.rescue?.openedAt || now,
    caseNo: task.rescue?.caseNo || meta.caseNo || 0,
    before: task.rescue?.before || meta.before || null,
    // Cần nhóm trưởng: hạn phản hồi tối đa 24 giờ, sát hạn nộp thì ngắn hơn
    respondBy: c.after === "coord" ? respondDeadline(now, task.dueDate) : null,
    respondedAt: null
  };
  return withLog(task, patch, by, now, `Nguyên nhân: ${c.label}`);
}

/** Nhóm trưởng (hoặc thành viên khác) nhận hỗ trợ: Đang được hỗ trợ. */
export function giveSupport(task, note, by, now) {
  if (!note?.trim()) throw new Error("Hãy ghi nội dung hỗ trợ");
  return withLog(task, { state: "supported", support: { by, at: now, note: note.trim() }, supportedAt: task.rescue?.supportedAt || now, respondedAt: task.rescue?.respondedAt || now }, by, now, `Hỗ trợ: ${note.trim()}`);
}

/** Nhóm trưởng đồng ý đổi hạn theo đề nghị (quyết định có chủ đích, không tự động). */
export function approveNewDate(task, date, by, now) {
  if (!date) throw new Error("Chọn ngày hạn mới");
  return { dueDate: date, ...withLog(task, { state: "fixing", respondedAt: task.rescue?.respondedAt || now }, by, now, `Nhóm trưởng đổi hạn sang ${date}`) };
}

/** Nhóm trưởng đề xuất người tiếp nhận. Người phụ trách hiện tại KHÔNG đổi cho tới khi người đó chấp nhận. */
export function proposeHandover(task, to, note, by, now) {
  if (!to) throw new Error("Chọn người tiếp nhận");
  if (to === task.assigneeId) throw new Error("Người tiếp nhận đang là người phụ trách");
  return withLog(task, { state: "handover_wait", proposal: { to, by, at: now, note: (note || "").trim() }, respondedAt: task.rescue?.respondedAt || now }, by, now, "Đề xuất người tiếp nhận");
}

/**
 * Người được đề xuất chấp nhận: đổi người phụ trách, GIỮ toàn bộ bài nộp, minh chứng, lịch sử;
 * ghi lại người trước và phần đã làm; không đổi deadline; việc tiếp tục như bình thường.
 */
export function acceptHandover(task, by, now) {
  const p = task.rescue?.proposal;
  if (!p || p.to !== by) throw new Error("Bạn không phải người được đề xuất tiếp nhận");
  const h = task.rescue?.handover || {};
  const record = { id: `hv${now.replace(/\D/g, "").slice(-10)}`, from: task.assigneeId, to: by, at: now, by: p.by, reason: h.reason || "", done: h.done || "", draftUrl: h.draftUrl || "", missing: h.missing || "", note: p.note || "" };
  return {
    assigneeId: by,
    status: task.status === "todo" ? "todo" : "doing",
    handovers: [...(task.handovers || []), record],
    lastUpdateAt: now,
    ...withLog(task, { state: "fixing", proposal: null, acceptedAt: now }, by, now, "Đã chấp nhận bàn giao")
  };
}

/** Người được đề xuất từ chối (kèm lý do): quay lại danh sách cần nhóm trưởng điều phối. */
export function declineHandover(task, reason, by, now) {
  const p = task.rescue?.proposal;
  if (!p || p.to !== by) throw new Error("Bạn không phải người được đề xuất tiếp nhận");
  if (!reason?.trim()) throw new Error("Hãy nêu lý do từ chối");
  return withLog(task, { state: "coord", proposal: null, declines: [...(task.rescue.declines || []), { by, at: now, reason: reason.trim() }], respondBy: respondDeadline(now, task.dueDate), respondedAt: null }, by, now, `Từ chối tiếp nhận: ${reason.trim()}`);
}

/** Xác nhận đã giải quyết. Không đánh dấu hoàn thành công việc. */
export function resolveRescue(task, by, now, text = "Đã giải quyết") {
  if (!task.rescue) return null;
  return withLog(task, { state: "resolved", resolvedAt: now }, by, now, text);
}

/** Việc của từng người hiện tại – để nhóm trưởng tránh chuyển việc cho người đang quá tải. */
export function loadByMember(tasks, memberIds, today) {
  return memberIds.map(id => {
    const mine = tasks.filter(t => t.assigneeId === id && t.status !== "approved");
    return { id, open: mine.length, late: mine.filter(t => t.dueDate && t.status !== "submitted" && t.dueDate < today).length, hours: mine.reduce((s, t) => s + (Number(t.hours) || 4), 0) };
  });
}

/** Nhóm trưởng huỷ đề xuất người tiếp nhận: quay lại chờ điều phối, người phụ trách không đổi. */
export function cancelProposal(task, by, now) {
  if (!task.rescue?.proposal) return null;
  return withLog(task, { state: "coord", proposal: null }, by, now, "Huỷ đề xuất người tiếp nhận");
}

// ================= Rescue 3.0 – Giai đoạn 2: khép vòng xử lý =================
export const caseCode = n => `R-${String(n || 0).padStart(3, "0")}`;
/** Mã hồ sơ kế tiếp trong nhóm. */
export const nextCaseNo = tasks => Math.max(0, ...tasks.map(t => t.rescue?.caseNo || 0)) + 1;

/** Hạn phản hồi của nhóm trưởng: tối đa 24 giờ, sát hạn nộp thì còn 1/4 thời gian còn lại (ít nhất 2 giờ). */
export function respondDeadline(openedAt, dueDate) {
  const open = Date.parse(openedAt);
  const due = dueDate ? Date.parse(`${dueDate}T23:59:00+07:00`) : Infinity;
  const hours = Math.max(2, Math.min(24, (due - open) / 3600000 / 4));
  return new Date(open + hours * 3600000).toISOString();
}

/** Tình trạng phản hồi khi đang chờ điều phối: { by, hoursLeft, overdue } hoặc null. */
export function responseStatus(task, now = Date.now()) {
  const r = task.rescue;
  if (!r || r.state !== "coord" || r.respondedAt || !r.respondBy) return null;
  const hoursLeft = (Date.parse(r.respondBy) - now) / 3600000;
  return { by: r.respondBy, hoursLeft, overdue: hoursLeft < 0 };
}

/** Thành viên nhờ một bạn cùng nhóm hỗ trợ (khi chờ điều phối). Chưa tính là đã có người nhận cho tới khi bạn đó đồng ý. */
export function askPeer(task, to, note, by, now) {
  const r = task.rescue || {};
  if (r.state !== "coord") throw new Error("Chỉ nhờ hỗ trợ khi việc đang chờ điều phối");
  if (!to || to === task.assigneeId) throw new Error("Chọn một bạn khác trong nhóm");
  if (r.peer?.status === "pending") throw new Error("Đang chờ một bạn trả lời");
  return withLog(task, { peer: { to, by, at: now, note: (note || "").trim(), status: "pending" } }, by, now, "Nhờ thành viên khác hỗ trợ");
}

/** Bạn được nhờ trả lời. Đồng ý → "Đang được hỗ trợ" (người phụ trách không đổi). */
export function answerPeer(task, by, accept, note, now) {
  const p = task.rescue?.peer;
  if (!p || p.status !== "pending" || p.to !== by) throw new Error("Lời nhờ này không gửi cho bạn");
  const n = (note || "").trim();
  if (!accept) return withLog(task, { peer: { ...p, status: "declined", answeredAt: now, reason: n } }, by, now, n ? `Không nhận hỗ trợ: ${n}` : "Không nhận hỗ trợ");
  const helpers = [...new Set([...(task.rescue.helpers || []), by])];
  return withLog(task, { state: "supported", peer: { ...p, status: "accepted", answeredAt: now }, helpers, support: { by, at: now, note: n || "Nhận hỗ trợ" }, supportedAt: task.rescue.supportedAt || now, respondedAt: task.rescue.respondedAt || now }, by, now, "Nhận hỗ trợ");
}

/** Nộp kết quả khi hồ sơ đang mở: chuyển "Chờ duyệt", KHÔNG đóng hồ sơ. */
export function submitForVerify(task, by, now, after = null) {
  if (!ACTIVE(task.rescue?.state)) return null;
  return withLog(task, { state: "verify_wait", proposal: null, submittedAt: now, after }, by, now, "Đã nộp kết quả – chờ duyệt minh chứng");
}

/** Kết quả duyệt: đạt → "Cứu thành công"; yêu cầu sửa → quay lại khắc phục kèm lý do. */
export function verifyResult(task, decision, comment, by, now, after = null) {
  if (!ACTIVE(task.rescue?.state)) return null;
  const c = (comment || "").trim();
  if (decision === "approved") return withLog(task, { state: "resolved", result: "verified", verifiedBy: by, closedAt: now, after: after || task.rescue.after || null }, by, now, "Duyệt đạt – cứu thành công");
  return withLog(task, { state: "fixing", fix: { reason: c, by, at: now }, after: null }, by, now, c ? `Cần chỉnh sửa: ${c}` : "Cần chỉnh sửa");
}

/** Nhóm trưởng đóng hồ sơ không qua xác minh – bắt buộc ghi lý do, lưu lịch sử. */
export function closeRescue(task, reason, by, now) {
  if (!ACTIVE(task.rescue?.state)) return null;
  if (!reason?.trim()) throw new Error("Hãy ghi lý do đóng hồ sơ");
  return withLog(task, { state: "resolved", result: "closed", closeReason: reason.trim(), closedAt: now, proposal: null }, by, now, `Đóng hồ sơ: ${reason.trim()}`);
}

/** Nhãn kết quả hồ sơ đã kết thúc. */
export const resultLabel = r => (r?.result === "verified" ? "Cứu thành công" : r?.result === "closed" ? "Đã đóng (không xác minh)" : r?.state === "resolved" ? "Đã giải quyết" : "");

/** Rescue Assist (Plus): lưu kế hoạch làm tiếp vào hồ sơ – để nhóm trưởng xem; KHÔNG phải minh chứng. */
export function saveAssist(task, assist, by, now) {
  if (!ACTIVE(task.rescue?.state)) throw new Error("Chỉ lưu khi hồ sơ đang mở");
  return withLog(task, { assist: { plan: (assist.plan || []).slice(0, 12), missing: (assist.missing || []).length, covered: (assist.covered || []).length, total: (assist.points || []).length, check: assist.check ? `${assist.check.score}/${assist.check.total}` : "", by, at: now } }, by, now, "Lưu kế hoạch Rescue Assist (không phải minh chứng)");
}
