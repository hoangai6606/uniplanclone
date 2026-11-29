// RISK ENGINE – phát hiện nguy cơ trễ bằng quy tắc đơn giản (chưa cần AI).
// Hàm thuần: nhận dữ liệu, trả về danh sách rủi ro + gợi ý cứu tiến độ.
import { inputBlock } from "./blocking.js";
import { daysBetween, addDays, todayStr, toDateStr } from "./date.js";
import { isDone, hasHandoff, lastHandoff, memberName, workers, ALL } from "./task.js";

const LEVEL_SCORE = { high: 3, medium: 2, low: 1 };

function openTasksOf(tasks, memberId) {
  return tasks.filter(t => !isDone(t) && t.assigneeId === memberId);
}

/** Khối lượng việc chưa xong trong `days` ngày tới của từng thành viên. */
export function memberLoad(project, tasks, today = todayStr(), days = 3) {
  const load = {};
  for (const w of workers(project)) {
    const open = openTasksOf(tasks, w.id);
    load[w.id] = {
      id: w.id,
      name: w.name,
      open: open.length,
      soon: open.filter(t => daysBetween(today, t.dueDate) <= days).length
    };
  }
  return load;
}

/** Gợi ý người nhận thay: ít việc gấp nhất, khác người đang làm. */
export function suggestHelper(project, tasks, excludeId, today = todayStr()) {
  const load = Object.values(memberLoad(project, tasks, today));
  const candidates = load.filter(m => m.id !== excludeId);
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.soon - b.soon || a.open - b.open || a.name.localeCompare(b.name));
  return candidates[0];
}

function risk(task, level, code, title, detail, actions) {
  return {
    id: `${code}:${task ? task.id : ""}:${title}`,
    taskId: task ? task.id : null,
    level,
    code,
    title,
    detail,
    actions
  };
}

/**
 * Phân tích một dự án.
 * @returns {{ risks: Array, health: number, status: 'danger'|'warning'|'ok', reviewQueue: Array }}
 */
export function analyzeProject(project, tasks, today = todayStr()) {
  const risks = [];
  const byId = Object.fromEntries(tasks.map(t => [t.id, t]));
  const directRisk = {}; // taskId -> level cao nhất (không tính phụ thuộc)

  const mark = (taskId, level) => {
    if (!taskId) return;
    if (!directRisk[taskId] || LEVEL_SCORE[level] > LEVEL_SCORE[directRisk[taskId]]) directRisk[taskId] = level;
  };

  for (const t of tasks) {
    if (isDone(t)) continue;
    const owner = memberName(project, t.assigneeId);
    const dueIn = daysBetween(today, t.dueDate);

    // Phần đang chờ thành viên tự nhận qua link mời: còn xa hạn thì là bình thường (thẻ nhận phần hiển thị), sát hạn mới thành rủi ro
    if (!t.assigneeId && (t.final || !t.dueDate || dueIn <= 3)) {
      const lvl = t.dueDate && dueIn <= 1 ? "high" : "medium";
      risks.push(risk(t, lvl, "UNASSIGNED", `"${t.title}" chưa có người phụ trách`,
        t.final || !t.dueDate ? "Công việc chưa được giao cho ai nên sẽ không ai chịu trách nhiệm bàn giao." : `Còn ${Math.max(dueIn, 0)} ngày tới hạn mà chưa ai nhận phần này – giao cho một bạn hoặc nhắc nhóm nhận.`, ["reassign"]));
      mark(t.id, lvl);
    } else if (!t.assigneeId) {
      // chờ nhận – không báo
    } else if (t.assigneeId !== ALL && !project.members?.[t.assigneeId]) {
      risks.push(risk(t, "high", "ORPHAN", `"${t.title}" thuộc về thành viên đã rời nhóm`,
        "Cần giao lại cho thành viên khác.", ["reassign"]));
      mark(t.id, "high");
    }

    const blk = inputBlock(t, tasks, today);
    if (dueIn < 0 && t.status !== "submitted" && blk.blocked && blk.note?.state !== "can_work") {
      risks.push(risk(t, "high", "BLOCKED", `"${t.title}" bị chặn bởi đầu vào – chậm ${-dueIn} ngày so với kế hoạch`,
        `${owner} đang chờ "${blk.waiting[0].title}" (${memberName(project, blk.waiting[0].assigneeId)}). Không phải trễ do ${owner}${blk.note?.state ? " – thành viên đã xác nhận" : " – chờ thành viên xác nhận"}.`, ["nudgeDep", "extend"]));
      mark(t.id, "high");
      continue;
    }
    if (dueIn < 0 && t.status !== "submitted") {
      risks.push(risk(t, "high", "OVERDUE", `"${t.title}" đã quá hạn ${-dueIn} ngày`,
        `${owner} chưa bàn giao dù đã qua hạn.`, ["nudge", "reassign", "split", "extend"]));
      mark(t.id, "high");
      continue;
    }

    if (t.checkpointDate && daysBetween(today, t.checkpointDate) < 0 && !hasHandoff(t) && t.status !== "submitted") {
      risks.push(risk(t, "high", "CHECKPOINT_MISSED", `"${t.title}" lỡ mốc bàn giao nháp`,
        `Mốc nháp đã qua nhưng ${owner} chưa nộp bản nào. Hạn chót còn ${Math.max(dueIn, 0)} ngày.`,
        ["nudge", "split", "reassign"]));
      mark(t.id, "high");
    }

    if (t.status === "todo" && dueIn >= 0 && dueIn <= 2) {
      risks.push(risk(t, "medium", "NOT_STARTED", `"${t.title}" sắp đến hạn nhưng chưa bắt đầu`,
        `Còn ${dueIn} ngày, ${owner} vẫn chưa nhận làm.`, ["nudge", "split"]));
      mark(t.id, "medium");
    }

    if (t.status === "help") {
      risks.push(risk(t, "medium", "HELP", `${owner} cần hỗ trợ: "${t.title}"`,
        t.helpNote ? `Ghi chú: ${t.helpNote}` : "Thành viên đã báo cần hỗ trợ.", ["split", "reassign", "extend"]));
      mark(t.id, "medium");
    }

    if (t.status === "changes" && dueIn <= 2) {
      risks.push(risk(t, "medium", "CHANGES_SOON", `"${t.title}" cần sửa và sắp hết hạn`,
        `Bản bàn giao bị yêu cầu sửa, còn ${Math.max(dueIn, 0)} ngày.`, ["nudge", "split"]));
      mark(t.id, "medium");
    }

    if (t.status === "submitted") {
      const h = lastHandoff(t);
      const waited = h ? -daysBetween(today, toDateStr(new Date(h.at))) : 0;
      risks.push(risk(t, waited >= 2 ? "medium" : "low", "WAITING_REVIEW", `Chờ duyệt: "${t.title}"`,
        `${owner} đã bàn giao${waited > 0 ? ` ${waited} ngày trước` : " hôm nay"}. Hãy kiểm tra và duyệt.`, ["review"]));
    }
  }

  // Việc bị ảnh hưởng bởi việc khác (phụ thuộc)
  for (const t of tasks) {
    if (isDone(t) || !Array.isArray(t.dependsOn)) continue;
    for (const depId of t.dependsOn) {
      const dep = byId[depId];
      if (!dep || isDone(dep)) continue;
      const depLate = directRisk[dep.id] === "high" || daysBetween(dep.dueDate, t.dueDate) < 1;
      if (!depLate) continue;
      risks.push(risk(t, directRisk[dep.id] === "high" ? "high" : "medium", "BLOCKED",
        `"${t.title}" bị ảnh hưởng bởi "${dep.title}"`,
        `${memberName(project, t.assigneeId)} cần kết quả của ${memberName(project, dep.assigneeId)} để làm tiếp.`,
        ["nudgeDep", "extend"]));
    }
  }

  // Thành viên quá tải
  for (const m of Object.values(memberLoad(project, tasks, today))) {
    if (m.soon >= 3) {
      risks.push(risk(null, "medium", "OVERLOAD", `${m.name} đang quá tải`,
        `${m.soon} việc chưa xong đến hạn trong 3 ngày tới.`, ["rebalance"]));
    }
  }

  risks.sort((a, b) => LEVEL_SCORE[b.level] - LEVEL_SCORE[a.level]);

  const high = risks.filter(r => r.level === "high").length;
  const medium = risks.filter(r => r.level === "medium").length;
  const health = Math.max(0, 100 - high * 15 - medium * 6);
  const status = high > 0 ? "danger" : medium > 0 ? "warning" : "ok";
  const reviewQueue = tasks.filter(t => t.status === "submitted");

  return { risks, health, status, high, medium, reviewQueue };
}

/** Ngày hạn mới khi gia hạn: +2 ngày nhưng không vượt deadline chung. */
export function suggestExtension(project, task, today = todayStr()) {
  const base = daysBetween(today, task.dueDate) < 0 ? today : task.dueDate;
  let next = addDays(base, 2);
  if (project.deadline && daysBetween(project.deadline, next) > 0) next = project.deadline;
  return next === task.dueDate ? null : next;
}

export const HEALTH_LABEL = {
  danger: { text: "Nguy cơ trễ", badge: "badge-red" },
  warning: { text: "Cần chú ý", badge: "badge-yellow" },
  ok: { text: "Ổn định", badge: "badge-green" }
};
