// Rescue 3.0 – Giai đoạn 4.
// PLUS · Rescue Assist: cứu phần bài thành viên đang làm dở (dàn ý còn thiếu, kế hoạch có ngày, nguồn, tự kiểm tra).
// PRO · Rescue Mission: nhóm trưởng cứu nhiều việc cùng lúc (gom việc nguy cơ, đề xuất phương án từng việc, duyệt, theo dõi).
// Chạy bằng quy tắc trên dữ liệu nhóm – không gọi AI, không tạo nội dung bài thay sinh viên, không bảo đảm kết quả.
import { suggestOutline, overlap, selfCheck } from "./assistant.js";
import { suggestReceivers } from "./handover.js";

const DAY = 86400000;
const toIso = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const addDays = (iso, n) => toIso(new Date(`${iso}T12:00:00`).getTime() + n * DAY);
const diff = (a, b) => Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / DAY);
const plain = t => String(t || "").replace(/<[^>]+>/g, " ");

// ===================== PLUS · Rescue Assist =====================
/**
 * @returns {{ points, covered, missing, sources, uncited, plan: {date,text}[], check, daysLeft }}
 */
export function rescueAssist({ task, draft, docTitle = "", requirements = [], today }) {
  const text = plain(draft?.text);
  const { points } = suggestOutline({ docTitle, sectionTitle: task.title, requirements });
  const covered = points.filter(p => overlap(p.replace(/^Đáp ứng yêu cầu đề bài:\s*/, ""), text) >= 0.34);
  const missing = points.filter(p => !covered.includes(p));
  const sources = draft?.sources || [];
  const uncited = missing.filter(p => !sources.some(s => overlap(p, `${s.title} ${s.excerpt || s.text || ""}`) > 0));
  const daysLeft = task.dueDate ? diff(today, task.dueDate) : null;
  const r = task.rescue || {};

  // Kế hoạch làm tiếp: các bước có ngày, dồn trước hạn 1 ngày để còn thời gian duyệt
  const lastWork = daysLeft == null ? addDays(today, 3) : daysLeft >= 2 ? addDays(task.dueDate, -1) : today;
  const span = Math.max(0, diff(today, lastWork));
  const plan = [];
  const at = k => addDays(today, Math.min(span, k));
  if (task.status === "changes" || r.fix) {
    const reason = r.fix?.reason || [...(task.reviews || [])].reverse().find(x => x.decision === "changes")?.comment || "";
    plan.push({ date: today, text: `Sửa đúng phần được yêu cầu${reason ? `: “${reason}”` : ""}` });
  }
  if (r.cause === "unclear") plan.push({ date: today, text: "Đọc lại yêu cầu đầu ra và dàn ý bên dưới; ghi cụ thể chỗ chưa hiểu vào hồ sơ để nhóm trưởng trả lời" });
  if (r.cause === "materials" || (missing.length && !sources.length)) plan.push({ date: today, text: `Tìm và lưu ít nhất 2 nguồn${uncited.length ? ` cho: ${uncited.slice(0, 2).join("; ")}` : ""}` });
  if (!text.trim()) plan.push({ date: today, text: "Chèn dàn ý vào phần bài và viết ý đầu tiên" });
  const chunk = Math.max(1, Math.ceil(missing.length / Math.max(1, span)));
  missing.forEach((p, i) => { const d = at(Math.floor(i / chunk) + (text.trim() ? 0 : 1)); const ex = plan.find(x => x.date === d && x.write); if (ex) ex.text += `; ${p}`; else plan.push({ date: d, text: `Viết ý: ${p}`, write: true }); });
  plan.push({ date: lastWork, text: "Tự kiểm tra (độ dài, chỗ trống, trích dẫn) rồi gửi duyệt" });
  const check = selfCheck({ text: draft?.text || "", points, requirements: requirements.map(x => x.text || x), sources });
  return { points, covered, missing, sources: sources.length, uncited, plan: plan.map(({ date, text: t }) => ({ date, text: t })).sort((a, b) => a.date.localeCompare(b.date)), check, daysLeft };
}

/** Thời gian từ lúc báo kẹt tới lúc có đầu ra để duyệt (giờ) – chỉ số giá trị của Rescue Assist. */
export const hoursToOutput = r => (r?.openedAt && r?.submittedAt ? Math.max(0, (Date.parse(r.submittedAt) - Date.parse(r.openedAt)) / 3600000) : null);

// ===================== PRO · Rescue Mission =====================
export const missionCode = n => `M-${String(n || 1).padStart(3, "0")}`;
export const ACTIONS = { support: "Giữ người làm + hỗ trợ", handover: "Bàn giao cho người khác", defer: "Tạm gác (cắt phạm vi)", review: "Duyệt ngay" };

/**
 * Việc cần đưa vào mission: tín hiệu cao/nguy cấp, hồ sơ cứu đang mở, hoặc đang chặn việc khác mà chưa xong.
 * signals = projectSignals(...) (Giai đoạn 1).
 */
export function missionCandidates(tasks, signals) {
  const open = tasks.filter(t => t.status !== "approved" && !t.deferred);
  const blocks = id => open.filter(t => (t.dependsOn || []).includes(id)).length;
  const hot = new Set(signals.filter(s => ["high", "critical"].includes(s.level)).map(s => s.task.id));
  return open.filter(t => hot.has(t.id) || (t.rescue?.state && t.rescue.state !== "resolved") || blocks(t.id) > 0)
    .map(t => ({ task: t, blocks: blocks(t.id), why: [hot.has(t.id) && "nguy cơ cao", t.rescue?.state && t.rescue.state !== "resolved" && "có hồ sơ cứu đang mở", blocks(t.id) && `đang chặn ${blocks(t.id)} việc khác`].filter(Boolean) }));
}

/** Đề xuất phương án cho từng việc. people = thành viên (không gồm giảng viên). */
export function proposeMission(candidates, tasks, people, today) {
  return candidates.map(({ task: t, blocks, why }) => {
    const base = { tid: t.id, title: t.title, owner: t.assigneeId, why };
    if (t.status === "submitted") return { ...base, action: "review", reason: "Đã nộp – chỉ cần duyệt hoặc yêu cầu sửa" };
    const ranked = suggestReceivers(t, tasks, people.filter(p => p.id !== t.assigneeId), today);
    const best = ranked.find(r => r.fit === "good");
    const started = ["doing", "help", "changes"].includes(t.status) || (t.handoffs || []).length || (t.checkins || []).length;
    const late = t.dueDate && t.dueDate < today;
    if (!blocks && t.priority === "low" && late) return { ...base, action: "defer", reason: "Ưu tiên thấp, đã quá hạn và không chặn việc khác – có thể gác để giữ hạn chung" };
    if (!started && best) return { ...base, action: "handover", to: best.id, reason: `Chưa ghi nhận bắt đầu; ${best.name}: ${best.reasons[0].text.toLowerCase()}` };
    if (t.rescue?.cause === "cannot_continue" && best) return { ...base, action: "handover", to: best.id, reason: `Người làm báo không thể tiếp tục; ${best.name} ${best.label.toLowerCase()}` };
    return { ...base, action: "support", to: best?.id || "", reason: started ? "Đã có tiến triển – giữ người làm để không mất phần đã làm, bổ sung hỗ trợ" : "Chưa có người phù hợp để bàn giao – giữ người làm và hỗ trợ" };
  });
}

/** Trạng thái từng việc trong mission (tính từ dữ liệu việc, không lưu riêng). */
export function itemStatus(task) {
  if (!task) return { key: "gone", label: "Việc đã bị xoá", done: true };
  if (task.status === "approved") return { key: "ok", label: "Đã duyệt đạt", done: true };
  if (task.deferred) return { key: "defer", label: "Đã tạm gác", done: true };
  if (task.rescue?.result === "closed") return { key: "closed", label: "Hồ sơ đã đóng (không xác minh)", done: true };
  if (task.status === "submitted") return { key: "wait", label: "Chờ duyệt minh chứng", done: false };
  if (task.rescue?.state === "handover_wait") return { key: "wait", label: "Chờ người nhận xác nhận", done: false };
  if (task.status === "changes") return { key: "fix", label: "Đang sửa theo yêu cầu", done: false };
  return { key: "doing", label: "Đang thực hiện", done: false };
}

export function missionProgress(mission, tasks) {
  const items = (mission?.items || []).map(i => ({ ...i, st: itemStatus(tasks.find(t => t.id === i.tid)) }));
  const done = items.filter(i => i.st.done).length;
  return { items, done, total: items.length, finished: items.length > 0 && done === items.length };
}
