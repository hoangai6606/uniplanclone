import { PRIORITY } from "./constants.js";
import { inputBlock } from "./blocking.js";
import { isDone, lastHandoff, workers, isOverdue, ALL } from "./task.js";
import { todayStr, toDateStr } from "./date.js";

const weight = t => PRIORITY[t.priority]?.weight || 2;

/**
 * Thống kê đóng góp.
 * - Điểm = tổng trọng số các việc ĐÃ ĐƯỢC DUYỆT (Cao 3, Vừa 2, Thấp 1). Việc "cả nhóm" chia đều điểm cho mọi người.
 * - Tỷ lệ đóng góp (share) = điểm của người đó / tổng điểm cả nhóm.
 * - Kế hoạch (planShare) = phần việc được giao / tổng việc được giao – để so "được giao bao nhiêu, làm được bao nhiêu".
 * - Mức: so với phần chia đều (100% / số người): "Gánh nhiều" ≥ 1,3 lần, "Làm ít" ≤ 0,6 lần.
 */
export function memberStats(project, tasks, today = todayStr()) {
  const people = workers(project);
  const n = Math.max(1, people.length);
  const list = people.map(w => {
    const mine = tasks.filter(t => t.assigneeId === w.id);
    const sharedTasks = tasks.filter(t => t.assigneeId === ALL);
    const done = mine.filter(isDone);
    const pending = mine.filter(t => !isDone(t));
    const lateInput = t => inputBlock(t, tasks, today).lateByInput;
    const overdue = mine.filter(t => isOverdue(t, today) && t.status !== "submitted" && !lateInput(t));
    const blockedLate = mine.filter(t => lateInput(t)).length;
    const onTime = done.filter(t => {
      const h = lastHandoff(t);
      return h && toDateStr(new Date(h.at)) <= t.dueDate;
    });
    const late = done.filter(t => !onTime.includes(t) && !lateInput(t)).length;
    const sharedDone = sharedTasks.filter(isDone).reduce((s, t) => s + weight(t) / n, 0);
    const sharedAll = sharedTasks.reduce((s, t) => s + weight(t) / n, 0);
    const wTotal = mine.reduce((s, t) => s + weight(t), 0) + sharedAll;
    const wDone = done.reduce((s, t) => s + weight(t), 0) + sharedDone;
    const changes = mine.reduce((s, t) => s + (t.reviews || []).filter(r => r.decision === "changes").length - (t.reviews || []).filter(r => r.decision === "cancelled").length, 0);
    const nudged = mine.reduce((s, t) => s + (t.nudges || []).length, 0);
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
      late,
      blockedLate,
      changes,
      nudged,
      percent: wTotal ? Math.round((wDone / wTotal) * 100) : 0,
      wDone: Math.round(wDone * 10) / 10,
      wTotal: Math.round(wTotal * 10) / 10
    };
  });
  const sum = list.reduce((s, m) => s + m.wDone, 0);
  const planSum = list.reduce((s, m) => s + m.wTotal, 0);
  const fair = 100 / n;
  return list
    .map(m => {
      const share = sum ? Math.round((m.wDone / sum) * 100) : 0;
      const planShare = planSum ? Math.round((m.wTotal / planSum) * 100) : 0;
      const ref = sum ? share : planShare;
      const level = !m.total && !m.wTotal ? "none" : ref >= fair * 1.3 ? "high" : ref <= fair * 0.6 ? "low" : "even";
      return { ...m, share, planShare, level };
    })
    .sort((a, b) => b.share - a.share || b.planShare - a.planShare);
}

export const LEVEL_LABEL = {
  high: { text: "Gánh nhiều", cls: "lv-hi" },
  even: { text: "Đều tay", cls: "lv-even" },
  low: { text: "Làm ít", cls: "lv-lo" },
  none: { text: "Chưa có việc", cls: "lv-none" }
};
