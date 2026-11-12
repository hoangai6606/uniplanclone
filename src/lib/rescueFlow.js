// Rescue 2.0 – từ cảnh báo đến giải quyết: Phát hiện nguy cơ → Hỏi nguyên nhân → Đề xuất hành động → Hỗ trợ thực hiện
// → Bàn giao hoặc phân công lại → Xác nhận đã giải quyết. Hàm thuần, không phụ thuộc trình duyệt.
// Trạng thái Rescue nằm riêng trong task.rescue, KHÔNG thay trạng thái công việc chính (task.status).

/** Trạng thái Rescue: ý nghĩa và hành động tiếp theo. "risk" không lưu, được tính từ dữ liệu việc. */
export const RESCUE_STATES = {
  risk: { label: "Phát hiện nguy cơ", meaning: "Có dấu hiệu cần kiểm tra", next: "Đề nghị thành viên cập nhật", tone: "warn" },
  cause_wait: { label: "Chờ xác nhận nguyên nhân", meaning: "Chưa biết lý do thực tế", next: "Hỏi nguyên nhân", tone: "warn" },
  supported: { label: "Đang được hỗ trợ", meaning: "Đã có người nhận yêu cầu hỗ trợ", next: "Theo dõi phản hồi", tone: "info" },
  coord: { label: "Chờ điều phối", meaning: "Cần nhóm trưởng quyết định", next: "Hỗ trợ, điều chỉnh hoặc chuyển giao", tone: "bad" },
  handover_wait: { label: "Chờ nhận bàn giao", meaning: "Đã đề xuất người thay thế", next: "Chờ người đó chấp nhận", tone: "info" },
  fixing: { label: "Đang khắc phục", meaning: "Đã có phương án được xác nhận", next: "Tiếp tục nhiệm vụ", tone: "ok" },
  resolved: { label: "Đã giải quyết", meaning: "Vấn đề đã được xử lý", next: "Trở lại quy trình bình thường", tone: "ok" }
};

/** 5 bước hiển thị trên thanh tiến trình của bảng Rescue. */
export const RESCUE_STEPS = ["Cảnh báo", "Nguyên nhân", "Hướng xử lý", "Bàn giao", "Xác nhận"];
export function stepOf(state) {
  return { risk: 0, cause_wait: 1, coord: 2, supported: 2, fixing: 2, handover_wait: 3, resolved: 4 }[state] ?? 0;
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
export function openRescue(task, by, now) {
  if (ACTIVE(task.rescue?.state)) return null;
  return withLog({ ...task, rescue: { openedAt: now } }, { state: "cause_wait", openedAt: now, cause: "", note: "" }, by, now, "Mở Rescue, chờ xác nhận nguyên nhân");
}

/**
 * Thành viên xác nhận nguyên nhân. data: { note, waitingOn (memberId), needDate, handover: { reason, done, draftUrl, missing } }
 * Không tự gia hạn deadline, không đổi người phụ trách.
 */
export function setCause(task, causeId, data, by, now) {
  const c = causeOf(causeId);
  if (!c) throw new Error("Nguyên nhân không hợp lệ");
  if (causeId === "cannot_continue" && !data?.handover?.reason?.trim()) throw new Error("Hãy nêu lý do không thể tiếp tục");
  if (c.ask && causeId !== "waiting" && !data?.note?.trim()) throw new Error("Hãy ghi rõ để nhóm trưởng hỗ trợ đúng chỗ");
  const patch = {
    state: c.after, cause: causeId, note: (data?.note || "").trim(),
    waitingOn: causeId === "waiting" ? data?.waitingOn || "" : "",
    needDate: causeId === "no_time" ? data?.needDate || "" : "",
    handover: causeId === "cannot_continue" ? { reason: data.handover.reason.trim(), done: (data.handover.done || "").trim(), draftUrl: (data.handover.draftUrl || "").trim(), missing: (data.handover.missing || "").trim(), from: by, at: now } : null,
    openedAt: task.rescue?.openedAt || now
  };
  return withLog(task, patch, by, now, `Nguyên nhân: ${c.label}`);
}

/** Nhóm trưởng (hoặc thành viên khác) nhận hỗ trợ: Đang được hỗ trợ. */
export function giveSupport(task, note, by, now) {
  if (!note?.trim()) throw new Error("Hãy ghi nội dung hỗ trợ");
  return withLog(task, { state: "supported", support: { by, at: now, note: note.trim() }, supportedAt: task.rescue?.supportedAt || now }, by, now, `Hỗ trợ: ${note.trim()}`);
}

/** Nhóm trưởng đồng ý đổi hạn theo đề nghị (quyết định có chủ đích, không tự động). */
export function approveNewDate(task, date, by, now) {
  if (!date) throw new Error("Chọn ngày hạn mới");
  return { dueDate: date, ...withLog(task, { state: "fixing" }, by, now, `Nhóm trưởng đổi hạn sang ${date}`) };
}

/** Nhóm trưởng đề xuất người tiếp nhận. Người phụ trách hiện tại KHÔNG đổi cho tới khi người đó chấp nhận. */
export function proposeHandover(task, to, note, by, now) {
  if (!to) throw new Error("Chọn người tiếp nhận");
  if (to === task.assigneeId) throw new Error("Người tiếp nhận đang là người phụ trách");
  return withLog(task, { state: "handover_wait", proposal: { to, by, at: now, note: (note || "").trim() } }, by, now, "Đề xuất người tiếp nhận");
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
  return withLog(task, { state: "coord", proposal: null, declines: [...(task.rescue.declines || []), { by, at: now, reason: reason.trim() }] }, by, now, `Từ chối tiếp nhận: ${reason.trim()}`);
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
