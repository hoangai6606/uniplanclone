// Các hàm thuần (không phụ thuộc trình duyệt) về công việc. Dùng chung cho web và Cloud Functions.
import { daysBetween, todayStr } from "./date.js";

export const ALL = "all";

export function isDone(task) {
  return task.status === "approved";
}

export function isOverdue(task, today = todayStr()) {
  return !isDone(task) && !!task.dueDate && daysBetween(today, task.dueDate) < 0;
}

export function hasHandoff(task) {
  return Array.isArray(task.handoffs) && task.handoffs.length > 0;
}

export function lastHandoff(task) {
  return hasHandoff(task) ? task.handoffs[task.handoffs.length - 1] : null;
}

export function lastReview(task) {
  return Array.isArray(task.reviews) && task.reviews.length ? task.reviews[task.reviews.length - 1] : null;
}

export function isAssignedTo(task, userId) {
  return task.assigneeId === userId || task.assigneeId === ALL;
}

export function memberName(project, userId) {
  if (userId === ALL) return "Cả nhóm";
  if (!userId) return "Chưa giao";
  return project?.members?.[userId]?.name || "Thành viên đã rời";
}

/** Danh sách người có thể nhận việc (không gồm giảng viên). */
export function workers(project) {
  return Object.entries(project?.members || {})
    .filter(([, m]) => m.role !== "teacher")
    .map(([id, m]) => ({ id, ...m }));
}

export function roleOf(project, userId) {
  return project?.members?.[userId]?.role || null;
}

export function progressOf(tasks) {
  if (!tasks.length) return 0;
  return Math.round((tasks.filter(isDone).length / tasks.length) * 100);
}

/** Thành viên được phép cập nhật trạng thái công việc này? */
export function canWorkOn(project, task, userId) {
  const role = roleOf(project, userId);
  if (role === "leader") return true;
  if (role !== "member") return false;
  return isAssignedTo(task, userId);
}
