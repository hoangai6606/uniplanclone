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
