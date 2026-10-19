import { PRIORITY } from "./constants.js";
import { isDone, lastHandoff, workers, isOverdue } from "./task.js";
import { todayStr, toDateStr } from "./date.js";

const weight = t => PRIORITY[t.priority]?.weight || 2;

/** Thống kê đóng góp: tính theo việc giao riêng, trọng số theo mức ưu tiên. */
export function memberStats(project, tasks, today = todayStr()) {
  const list = workers(project).map(w => {
    const mine = tasks.filter(t => t.assigneeId === w.id);
    const done = mine.filter(isDone);
    const pending = mine.filter(t => !isDone(t));
    const overdue = mine.filter(t => isOverdue(t, today));
    const onTime = done.filter(t => {
      const h = lastHandoff(t);
      return h && toDateStr(new Date(h.at)) <= t.dueDate;
    });
    const wTotal = mine.reduce((s, t) => s + weight(t), 0);
    const wDone = done.reduce((s, t) => s + weight(t), 0);
    return {
      id: w.id,
      name: w.name,
      role: w.role,
      total: mine.length,
      done: done.length,
      doneList: done,
      pending,
      overdue: overdue.length,
      onTime: onTime.length,
      percent: wTotal ? Math.round((wDone / wTotal) * 100) : 0,
      wDone
    };
  });
  const sum = list.reduce((s, m) => s + m.wDone, 0);
  return list.map(m => ({ ...m, share: sum ? Math.round((m.wDone / sum) * 100) : 0 }));
}
