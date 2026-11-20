// Phản hồi người dùng #1: "Người sau bị trễ vì người trước chưa xong thì không phải do người sau thiếu trách nhiệm".
// Việc có "việc phải chờ" (task.dependsOn). Đầu vào chỉ coi là SẴN SÀNG khi việc phụ thuộc đã được DUYỆT
// (nộp mà chưa duyệt = "đầu vào chờ duyệt" – có thể còn thiếu). Hạn gốc KHÔNG tự dời; số ngày chậm vẫn hiện đúng,
// nhưng nguyên nhân được tách riêng: "chậm do chờ đầu vào" ≠ "trễ hạn". ONTA không tự kết luận trách nhiệm cá nhân:
// thành viên xác nhận tình trạng (task.blockNote), nhóm trưởng xác nhận phương án (task.blockNote.leader).
import { todayStr, toDateStr, daysBetween } from "./date.js";

const approvedAt = t => [...(t.reviews || [])].reverse().find(r => r.decision === "approved")?.at || t.approvedAt || null;

/**
 * Tình trạng đầu vào của một việc.
 * → { deps, waiting: [{id,title,assigneeId,state:"todo"|"submitted"}], blocked, readyAt, overdueDays, lateByInput, inputLateDays, note }
 *  - blocked: còn việc phụ thuộc chưa duyệt
 *  - readyAt: ngày đầu vào cuối cùng được duyệt (nếu đã đủ)
 *  - lateByInput: việc đang / đã chậm VÀ nguyên nhân có phần do đầu vào (đang bị chặn, hoặc đầu vào được duyệt sát / sau hạn của việc này)
 *  - inputLateDays: số ngày đầu vào đến muộn so với hạn việc này (0 nếu không muộn)
 */
export function inputBlock(task, tasks = [], today = todayStr()) {
  const byId = Object.fromEntries(tasks.map(t => [t.id, t]));
  const deps = (task.dependsOn || []).map(id => byId[id]).filter(t => t && !t.deferred);
  const waiting = deps.filter(d => d.status !== "approved").map(d => ({ id: d.id, title: d.title, assigneeId: d.assigneeId, state: d.status === "submitted" ? "submitted" : "todo", dueDate: d.dueDate }));
  const readyIso = deps.length && !waiting.length ? deps.map(approvedAt).filter(Boolean).sort().pop() || null : null;
  const readyAt = readyIso ? toDateStr(new Date(readyIso)) : null;
  const done = task.status === "approved";
  const due = task.dueDate || "";
  const overdueDays = !done && due && daysBetween(today, due) < 0 ? -daysBetween(today, due) : 0;
  const inputLateDays = !due ? 0 : waiting.length ? Math.max(0, daysBetween(due, today)) : readyAt ? Math.max(0, daysBetween(due, readyAt)) : 0;
  // Đầu vào đến sát hạn (còn < 1 ngày để làm) cũng là nguyên nhân chính đáng
  const tightInput = Boolean(readyAt && due && daysBetween(readyAt, due) < 1);
  const lateByInput = (overdueDays > 0 || (done && isDoneLate(task))) && (waiting.length > 0 || tightInput || inputLateDays > 0);
  // Đầu vào đã trễ hạn của chính nó → người sau có nguy cơ bị chặn
  const depLate = waiting.some(w => w.dueDate && daysBetween(today, w.dueDate) < 0);
  const dueIn = due ? daysBetween(today, due) : Infinity;
  // Mức cảnh báo: none (đầu vào chưa tới hạn – bình thường) · risk (đầu vào đã trễ, việc này còn xa hạn) · blocked (sắp / đã tới hạn mà chưa có đầu vào)
  const level = !waiting.length ? "none" : dueIn <= 1 ? "blocked" : depLate ? "risk" : "none";
  return { deps, waiting, blocked: waiting.length > 0, level, depLate, readyAt, overdueDays, lateByInput, inputLateDays, note: task.blockNote || null };
}
function isDoneLate(task) {
  const h = [...(task.handoffs || [])].filter(x => !x.draft).pop();
  return Boolean(h && task.dueDate && toDateStr(new Date(h.at)) > task.dueDate);
}

/** Chỉ số dùng chung cho mọi màn hình: tra nhanh theo mã việc (AppContext cập nhật mỗi khi danh sách việc thay đổi). */
let INDEX = {};
export function setBlockIndex(tasksByProject, today = todayStr()) {
  const next = {};
  for (const list of Object.values(tasksByProject || {})) for (const t of list || []) if ((t.dependsOn || []).length) next[t.id] = inputBlock(t, list, today);
  INDEX = next;
}
export const blockOf = taskId => INDEX[taskId] || null;

/**
 * Nhãn hạn hiển thị: thay cho "Quá N ngày" khi việc đang bị chặn bởi đầu vào.
 * → { text, tone: "bad" | "warn" | "block" | "", chip?: "Bị chặn bởi đầu vào" | "Đầu vào chờ duyệt", detail? }
 */
export function dueStatus(task, block, today = todayStr(), names = id => id) {
  if (!task.dueDate) return { text: "Chưa có hạn", tone: "" };
  const d = daysBetween(today, task.dueDate);
  const base = d < 0 ? `Quá ${-d} ngày` : d === 0 ? "Hôm nay" : d === 1 ? "Ngày mai" : `Còn ${d} ngày`;
  if (block?.blocked && block.level === "risk") {
    const w = block.waiting[0];
    return { text: base, tone: "warn", chip: "Có nguy cơ bị chặn", detail: `“${w.title}” do ${names(w.assigneeId)} phụ trách đã quá hạn và chưa được duyệt` };
  }
  if (block?.blocked && block.level !== "none") {
    const w = block.waiting[0];
    const more = block.waiting.length > 1 ? ` và ${block.waiting.length - 1} việc khác` : "";
    const chip = block.waiting.every(x => x.state === "submitted") ? "Đầu vào chờ duyệt" : "Bị chặn bởi đầu vào";
    return { text: d < 0 ? `Chậm ${-d} ngày so với kế hoạch` : base, tone: "block", chip, detail: `Đang chờ: “${w.title}” do ${names(w.assigneeId)} phụ trách${more}` };
  }
  if (block?.blocked) return { text: base, tone: d < 0 ? "bad" : d <= 2 ? "warn" : "", detail: `Đang chờ: “${block.waiting[0].title}” (chưa tới hạn)` };
  if (block?.lateByInput && d < 0) return { text: `Chậm ${-d} ngày so với kế hoạch`, tone: "warn", chip: "Đầu vào đến muộn", detail: block.readyAt ? `Đầu vào được duyệt ngày ${block.readyAt.split("-").reverse().slice(0, 2).join("/")}` : "" };
  return { text: base, tone: d < 0 ? "bad" : d <= 2 ? "warn" : "" };
}

/** Thành viên xác nhận tình trạng khi bị chặn (ghi vào task.blockNote; nhóm trưởng xác nhận ở .leader). */
export const BLOCK_CONFIRM = [
  { id: "need_input", label: "Tôi chưa thể làm tiếp vì thiếu đầu vào" },
  { id: "partial", label: "Phần độc lập tôi đã chuẩn bị xong, chỉ còn phần cần đầu vào" },
  { id: "can_work", label: "Tôi vẫn làm được, không bị chặn" }
];
export const LEADER_DECISIONS = [
  { id: "nudge_dep", label: "Nhắc người làm đầu vào bàn giao phần tối thiểu" },
  { id: "split_input", label: "Chia đầu vào thành nhiều đợt" },
  { id: "add_helper", label: "Giao người hỗ trợ việc đầu vào" },
  { id: "shift_dates", label: "Điều chỉnh lịch các việc bị ảnh hưởng" },
  { id: "not_blocked", label: "Không bị chặn – thành viên vẫn làm được phần của mình" }
];
