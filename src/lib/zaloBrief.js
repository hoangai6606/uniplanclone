// F14 – Bản tin tiến độ trung lập để dán vào Zalo. Hàm thuần, không AI, có test.
// Mục tiêu: nhóm trưởng không phải tự viết lời nhắc, và thông báo đứng dưới danh nghĩa hệ thống
// ([ONTA Bot]) thay vì lời của một cá nhân. Dữ liệu tách khỏi phần trình bày để sau này đẩy
// qua Zalo OA / push notification mà không phải viết lại logic tổng hợp.
import { formatShort, todayStr } from "./date.js";
import { isDone, memberName } from "./task.js";

export const BRIEF_PREFIX = "[ONTA Bot]";
export const BRIEF_MAX_ITEMS = 6;
const SILENT_DAYS = 3;

const short = (s, n = 64) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));

const reasonOf = (task, row, today) => {
  if (task.dueDate && task.dueDate < today) return `quá hạn ${formatShort(task.dueDate)}`;
  if (row && Number(row.silentDays) >= SILENT_DAYS) return `${row.silentDays} ngày chưa cập nhật`;
  if (row && Number(row.slack) < 0) return `dự kiến trễ ${-row.slack} ngày`;
  if (task.dueDate === today) return "hạn hôm nay";
  if (task.dueDate) return `hạn ${formatShort(task.dueDate)}`;
  return "chưa đặt hạn";
};

/**
 * Dữ liệu bản tin (không phụ thuộc kênh gửi).
 * @param {{ project?: object, tasks?: object[], forecast?: object|null, today?: string, limit?: number }} input
 */
export function composeBrief({ project = {}, tasks = [], forecast = null, today = todayStr(), limit = BRIEF_MAX_ITEMS } = {}) {
  const list = (tasks || []).filter(t => t && !t.deferred);
  const done = list.filter(isDone);
  const open = list.filter(t => !isDone(t));
  const waiting = open.filter(t => t.status === "submitted");
  const working = open.filter(t => t.status !== "submitted");
  const rows = (forecast && forecast.tasks) || {};

  const risk = working
    .map(t => ({ task: t, row: rows[t.id] || null, at: t.dueDate || "9999-99-99" }))
    .filter(({ task, row }) => {
      if (task.dueDate && task.dueDate < today) return true;
      if (task.dueDate === today) return true;
      if (row && Number(row.silentDays) >= SILENT_DAYS) return true;
      if (row && Number(row.slack) < 0) return true;
      return false;
    })
    .sort((a, b) => {
      const ao = a.task.dueDate && a.task.dueDate < today ? 0 : a.row && Number(a.row.slack) < 0 ? 1 : 2;
      const bo = b.task.dueDate && b.task.dueDate < today ? 0 : b.row && Number(b.row.slack) < 0 ? 1 : 2;
      return ao - bo || String(a.at).localeCompare(String(b.at)) || String(a.task.title).localeCompare(String(b.task.title));
    })
    .slice(0, limit);

  const pct = list.length ? Math.round((done.length / list.length) * 100) : 0;
  const finish = forecast?.finish || null;
  const onTrack = forecast?.onTrack;
  const deadline = project.deadline || null;

  const stats = {
    total: list.length,
    done: done.length,
    pct,
    waiting: waiting.length,
    working: working.length,
    risky: risk.length,
    finish,
    onTrack: typeof onTrack === "boolean" ? onTrack : null,
    deadline,
    projectName: project.name || "Nhóm",
    course: project.course || ""
  };

  const head = `Cập nhật tiến độ nhóm “${stats.projectName}”${stats.course ? ` – ${stats.course}` : ""} · ${formatShort(today)}`;
  const lines = [];

  if (!list.length) {
    lines.push({ kind: "empty", text: "Nhóm chưa có việc nào trong ONTA." });
  } else {
    const parts = [`${done.length}/${list.length} việc xong (${pct}%)`];
    if (finish) parts.push(`dự kiến xong ${formatShort(finish)}`);
    if (deadline) parts.push(`hạn nhóm ${formatShort(deadline)}`);
    if (stats.onTrack === true) parts.push("đang kịp hạn");
    if (stats.onTrack === false) parts.push("có nguy cơ trễ");
    lines.push({ kind: "overview", text: parts.join(" · ") });

    if (waiting.length) {
      lines.push({ kind: "waiting", text: `Chờ duyệt: ${waiting.length} bài (${waiting.slice(0, limit).map(t => short(t.title, 32)).join(", ")})` });
    }
    if (risk.length) {
      lines.push({ kind: "risk", text: "Việc cần chú ý:" });
      risk.forEach(({ task, row }) => {
        lines.push({ kind: "risk-item", text: `• ${short(task.title, 48)} – ${memberName(project, task.assigneeId)} – ${reasonOf(task, row, today)}` });
      });
    }
    if (working.length > risk.length) {
      lines.push({ kind: "working", text: `Đang làm: ${working.length - risk.length} việc khác` });
    }
  }

  return { prefix: BRIEF_PREFIX, title: head, lines, stats, projectId: project.id || "", today };
}

/** Kênh Zalo: văn bản thuần, xuống dòng sạch, không markdown, không emoji. */
export function renderBriefText(data, { appUrl = "" } = {}) {
  if (!data) return "";
  const open = data.projectId && appUrl ? `${appUrl.replace(/\/$/, "")}/#/projects/${data.projectId}` : "";
  const body = data.lines.map(l => l.text).join("\n");
  return [`${data.prefix} ${data.title}`, "", body, open ? `\n${open}` : ""].filter(Boolean).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Trả về đúng chuỗi để copy vào clipboard. */
export function buildZaloBrief({ project, tasks, forecast, today = todayStr(), appUrl = "", limit = BRIEF_MAX_ITEMS } = {}) {
  const data = composeBrief({ project, tasks, forecast, today, limit });
  return renderBriefText(data, { appUrl });
}

/**
 * Kênh gửi: hiện chỉ có "zalo" (copy tay). Giữ dạng đăng ký để thêm Zalo OA / push sau này
 * mà không đổi nơi tổng hợp dữ liệu.
 */
export const BRIEF_TEMPLATES = {
  zalo: {
    id: "zalo",
    label: "Zalo (copy 1 chạm)",
    compose: composeBrief,
    render: data => renderBriefText(data)
  }
};

export const briefFor = channel => BRIEF_TEMPLATES[channel] || BRIEF_TEMPLATES.zalo;
