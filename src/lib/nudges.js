// Lời nhắc gửi trực tiếp tới người làm việc (lưu trong task.nudges).
// Một lời nhắc còn "đang chờ" khi người được nhắc chưa có động tĩnh nào sau thời điểm nhắc
// (cập nhật nhanh, nộp kết quả, đổi trạng thái) – có động tĩnh là thông báo tự biến mất.
import { isDone, isAssignedTo } from "./task.js";

export function lastActivityAt(task) {
  let at = task.lastUpdateAt || "";
  for (const c of task.checkins || []) if (c.at > at) at = c.at;
  for (const h of task.handoffs || []) if (h.at > at) at = h.at;
  return at;
}

/** Lời nhắc chưa được phản hồi của một việc (mới nhất), hoặc null. */
export function pendingNudge(task) {
  const list = task.nudges || [];
  const last = list[list.length - 1];
  if (!last || isDone(task) || task.status === "submitted") return null;
  return last.at > lastActivityAt(task) ? last : null;
}

/** Mọi lời nhắc đang chờ gửi tới userId, mới nhất trước. */
export function nudgesFor(userId, projects, tasksByProject) {
  const out = [];
  for (const p of projects) {
    if (p.members?.[userId]?.role === "teacher") continue;
    for (const t of tasksByProject[p.id] || []) {
      if (!isAssignedTo(t, userId)) continue;
      const n = pendingNudge(t);
      if (n && n.by !== userId) out.push({ project: p, task: t, nudge: n, count: (t.nudges || []).length });
    }
  }
  return out.sort((a, b) => (a.nudge.at < b.nudge.at ? 1 : -1));
}

// ---------- Phản hồi người dùng #4: thành viên mất kết nối / không phản hồi ----------
// Mỗi lời nhắc có hạn phản hồi (replyBy). Hết hạn mà chưa có động tĩnh → "Chưa phản hồi yêu cầu cập nhật".
// KHÔNG kết luận bỏ việc / thiếu trách nhiệm: không online ≠ mất liên lạc; không cập nhật ≠ không làm (có thể làm ngoài ONTA).
export const REPLY_HOURS = [12, 24, 48];
export const DEFAULT_REPLY_HOURS = 24;
/** Thời điểm động tĩnh gần nhất, gồm cả xác nhận "bị chặn" và thao tác Rescue của chính người làm. */
export function lastResponseAt(task) {
  let at = lastActivityAt(task);
  if (task.blockNote?.at > at) at = task.blockNote.at;
  for (const l of task.rescue?.log || []) if (l.by === task.assigneeId && l.at > at) at = l.at;
  return at;
}
/** → { state: "none" | "replied" | "waiting" | "no_reply", nudge, replyBy } */
export function replyState(task, now = Date.now()) {
  const list = task.nudges || [];
  const n = list[list.length - 1];
  if (!n || isDone(task) || task.status === "submitted") return { state: "none" };
  const replyBy = n.replyBy || new Date(Date.parse(n.at) + DEFAULT_REPLY_HOURS * 3600000).toISOString();
  if (lastResponseAt(task) > n.at) return { state: "replied", nudge: n, replyBy };
  return { state: now > Date.parse(replyBy) ? "no_reply" : "waiting", nudge: n, replyBy };
}
/** 4 lựa chọn trả lời yêu cầu cập nhật. */
export const REPLY_OPTIONS = [
  { id: "working", label: "Đang làm", hint: "Cập nhật nhanh % và ngày dự kiến xong" },
  { id: "blocked", label: "Bị chặn", hint: "Đang chờ đầu vào / phần của người khác" },
  { id: "help", label: "Cần hỗ trợ", hint: "Chọn lý do để nhóm trưởng xử lý" },
  { id: "cannot", label: "Không thể tiếp tục", hint: "Đề nghị bàn giao để nhóm phân công lại" }
];
/** Phương án cho nhóm trưởng khi thành viên chưa phản hồi. */
export const NO_REPLY_OPTIONS = [
  { id: "contact", label: "Liên hệ trực tiếp", hint: "Sao chép tin nhắn để gửi qua Zalo / điện thoại" },
  { id: "extend", label: "Gia hạn phản hồi thêm 24 giờ" },
  { id: "split", label: "Chia nhỏ phần việc", hint: "Mở Cứu tiến độ" },
  { id: "handover", label: "Đề xuất bàn giao cho thành viên khác", hint: "Người nhận phải đồng ý mới tính là đã bàn giao" }
];
/**
 * Gói bàn giao: phần ĐÃ LƯU trên ONTA (có thể chuyển cho người nhận) và phần CHƯA THỂ XÁC MINH.
 * draft: bản nháp trong Tài liệu chung (nếu có quyền đọc), materials: tài liệu của việc.
 */
export function handoverPackage(task, { draft = null, materials = [] } = {}) {
  const saved = [], unknown = [];
  if (task.expectedOutput) saved.push(`Yêu cầu đầu ra: ${task.expectedOutput}`);
  const sent = (task.handoffs || []).filter(h => !h.draft);
  if (sent.length) saved.push(`${sent.length} lần nộp kết quả (lần cuối ${String(sent[sent.length - 1].at).slice(0, 10).split("-").reverse().join("/")})`);
  const drafts = (task.handoffs || []).filter(h => h.draft);
  if (drafts.length) saved.push(`${drafts.length} bản nháp đã gửi`);
  if (draft?.text || draft?.html) saved.push(`Bản viết trong Tài liệu chung (lưu lúc ${String(draft.updatedAt || "").slice(0, 16).replace("T", " ")})`);
  const cl = task.checklist || [];
  if (cl.length) saved.push(`Checklist: ${cl.filter(c => c.done).length}/${cl.length} mục đã xong`);
  if (materials.length) saved.push(`${materials.length} tài liệu đính kèm`);
  const ck = (task.checkins || []).slice(-1)[0];
  if (ck) saved.push(`Cập nhật gần nhất: ${ck.pct ?? ck.percent ?? "?"}% lúc ${String(ck.at).slice(0, 10).split("-").reverse().join("/")}`);
  unknown.push("Phần người làm đã làm ngoài ONTA (máy cá nhân, Google Docs riêng…) hoặc chưa đồng bộ – ONTA không thấy và không khẳng định là có hay không.");
  if (!sent.length && !drafts.length && !draft) unknown.push("Chưa có bản nộp hay bản nháp nào trên ONTA.");
  return { saved, unknown };
}
