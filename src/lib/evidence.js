// Rescue 3.0 – Giai đoạn 1: tiến độ có minh chứng và phát hiện sớm.
// Hai lớp tách riêng: (1) Mức độ thực hiện – có dấu hiệu làm việc gì; (2) Mức độ được xác nhận – đầu ra đã được duyệt chưa.
// Nguyên tắc: ONTA KHÔNG kết luận ai "lười / không làm"; chỉ nói "chưa ghi nhận minh chứng" vì người đó có thể làm ngoài ONTA.
// Số chữ, lần sửa chỉ là tín hiệu bổ sung, không tự đổi thành % hoàn thành.

const DAY = 86400000;
const dayOf = iso => (iso ? String(iso).slice(0, 10) : "");
const diffDays = (a, b) => Math.round((new Date(`${b}T00:00:00`) - new Date(`${a}T00:00:00`)) / DAY);
const isExternal = url => /^https?:\/\//i.test(url || "") && !/onta/i.test(url || "");

/** Mốc cảnh báo mặc định – nhóm trưởng chỉnh được cho từng nhóm (project.rescueCfg). */
export const DEFAULT_CFG = { early: 30, mid: 60, idle: 3, sprint: 3 };
export const cfgOf = project => ({ ...DEFAULT_CFG, ...(project?.rescueCfg || {}) });

export const wordsOf = text => (String(text || "").trim().match(/\S+/g) || []).length;

/**
 * Minh chứng của một việc. draft = projects/{pid}/drafts/{taskId} (tài liệu chung / bàn làm bài) hoặc null.
 * Trả về { exec, verify, level, label, tone, lines[] }.
 */
export function evidenceOf(task, draft, today) {
  const real = (task.handoffs || []).filter(h => !h.draft);
  const last = real[real.length - 1] || null;
  const words = draft?.text ? wordsOf(draft.text) : 0;
  const sources = (draft?.sources || []).length;
  const files = real.filter(h => h.file).length;
  const links = real.filter(h => h.url).map(h => h.url);
  const outside = links.some(isExternal);
  const checkins = task.checkins || [];
  const lastEdit = [draft?.updatedAt, last?.at, checkins.length ? checkins[checkins.length - 1].at : ""].filter(Boolean).sort().pop() || "";
  const started = words > 0 || real.length > 0 || checkins.length > 0 || (task.checklist || []).some(i => i.done) || ["doing", "help", "changes", "submitted", "approved"].includes(task.status);
  const exec = { started, words, lastEdit, idleDays: lastEdit ? diffDays(dayOf(lastEdit), today) : null, submitted: real.length > 0, submissions: real.length, sources, files, outside };

  const verify = task.status === "approved" ? "approved" : task.status === "changes" ? "changes" : task.status === "submitted" ? "waiting" : "none";

  // Kết luận của ONTA (bảng 4 mức trong đặc tả Rescue 3.0) – lời lẽ trung tính
  let level, label, tone;
  if (verify === "approved") [level, label, tone] = ["verified", "Đã xác minh hoàn thành", "ok"];
  else if (verify === "waiting") [level, label, tone] = ["waiting", "Đã nộp, chờ duyệt", "info"];
  else if (verify === "changes") [level, label, tone] = ["not_passed", "Có kết quả nhưng chưa đạt", "warn"];
  else if (words > 0) [level, label, tone] = ["draft", "Có bản nháp, cần kiểm tra", "info"];
  else if (started) [level, label, tone] = ["started", "Đã bắt đầu, chưa có đầu ra", "info"];
  else [level, label, tone] = ["none", "Chưa ghi nhận đầu ra", "mute"];

  const lines = [];
  if (words) lines.push({ icon: "doc", text: `Có bản nháp ${words.toLocaleString("vi-VN")} chữ${exec.submitted ? "" : ", chưa gửi duyệt"}` });
  else if (!exec.submitted) lines.push({ icon: "doc", text: "Chưa có bản nháp trong ONTA" });
  if (checkins.length && !words && !exec.submitted) lines.push({ icon: "self", text: `Tự báo tiến độ ${checkins.length} lần (chưa phải minh chứng đầu ra)` });
  if (exec.submitted) lines.push({ icon: "send", text: `Đã nộp ${real.length} lần${files ? ` · ${files} tệp` : ""}${outside ? " · có liên kết ngoài ONTA (cần người duyệt xác nhận)" : ""}` });
  if (lastEdit) lines.push({ icon: "clock", text: `Cập nhật gần nhất: ${exec.idleDays <= 0 ? "hôm nay" : exec.idleDays === 1 ? "hôm qua" : `${exec.idleDays} ngày trước`}` });
  lines.push({ icon: "link", text: sources ? `Nguồn tham khảo: ${sources} nguồn đã lưu` : "Nguồn tham khảo: chưa có minh chứng" });
  if (verify === "changes") {
    const r = [...(task.reviews || [])].reverse().find(x => x.decision === "changes");
    lines.push({ icon: "back", text: `Bị yêu cầu sửa${r?.comment ? `: “${r.comment}”` : ""}` });
  }
  return { exec, verify, level, label, tone, lines };
}

/** Khoảng thời gian của việc: từ lúc giao (createdAt) tới hạn. */
export function windowOf(task, today) {
  const start = dayOf(task.startDate || task.createdAt) || today;
  if (!task.dueDate) return null;
  const total = Math.max(1, diffDays(start, task.dueDate));
  const elapsed = diffDays(start, today);
  return { start, total, elapsed, frac: elapsed / total, left: diffDays(today, task.dueDate) };
}

/**
 * Tín hiệu phát hiện sớm cho MỘT việc (đã có minh chứng ev). Mỗi tín hiệu nói rõ: vì sao, gửi cho ai, đề nghị gì.
 * to: "member" (người làm) | "leader" (nhóm trưởng) | "reviewer" (người cần duyệt).
 * level: low < medium < high < critical.
 */
export function earlySignals(task, ev, project, today) {
  if (task.deferred || ev.verify === "approved" || task.assigneeId === "all" && !task.dueDate) return [];
  const cfg = cfgOf(project);
  const w = windowOf(task, today);
  const out = [];
  const add = (code, level, to, why, ask) => out.push({ code, level, to, why, ask, taskId: task.id });

  // Đã nộp và đang chờ duyệt: nhắc NGƯỜI DUYỆT, không nhắc người đã nộp
  if (ev.verify === "waiting") {
    const at = (task.handoffs || []).filter(h => !h.draft).slice(-1)[0]?.at;
    const waitDays = at ? diffDays(dayOf(at), today) : 0;
    if (waitDays >= 1 || (w && w.left <= 1)) add("review_wait", w && w.left <= 1 ? "high" : "medium", "reviewer", `Đã nộp ${waitDays ? `${waitDays} ngày` : "hôm nay"}, chưa được duyệt${w && w.left <= 1 ? " – sát hạn" : ""}`, "Duyệt hoặc yêu cầu sửa");
    return out;
  }
  if (!w) return out;

  if (w.left < 0) {
    add("overdue", "critical", "leader", `Quá hạn ${-w.left} ngày, đầu ra bắt buộc chưa được duyệt`, "Mở Phòng cứu");
    return out;
  }
  if (ev.verify === "changes") add("changes", w.left <= 2 ? "high" : "medium", "member", "Bài bị yêu cầu sửa, chưa nộp lại", "Mở phản hồi và sửa");
  if (w.left <= cfg.sprint) {
    const left = w.left === 0 ? "Hạn hôm nay" : `Còn ${w.left} ngày`;
    if (ev.verify !== "changes") add("due_soon", ev.exec.started ? "medium" : "high", "leader", `${left}, ${ev.exec.started ? (ev.exec.words ? `bản nháp ${ev.exec.words} chữ, chưa nộp` : "đã bắt đầu, chưa có đầu ra") : "chưa ghi nhận bắt đầu"}`, "Kiểm tra với thành viên");
  }
  else if (w.frac * 100 >= cfg.mid && !ev.exec.submitted) add("mid", "medium", "leader", `Đã qua ${Math.round(w.frac * 100)}% thời gian, chưa có bản nộp${ev.exec.words ? ` (bản nháp ${ev.exec.words} chữ)` : ""}`, "Kiểm tra với thành viên");
  else if (w.frac * 100 >= cfg.early && !ev.exec.started) add("early", "low", "member", `Đã qua ${Math.round(w.frac * 100)}% thời gian, chưa ghi nhận bắt đầu`, "Hỏi riêng: có gặp khó khăn không?");

  // Không có hoạt động: mốc rút ngắn theo độ dài việc (việc 2 ngày không áp quy tắc 3 ngày)
  const idleLimit = Math.max(1, Math.min(cfg.idle, Math.floor(w.total / 3)));
  if (ev.exec.started && ev.exec.idleDays != null && ev.exec.idleDays >= idleLimit && !ev.exec.submitted) {
    add("idle", "low", "member", `${ev.exec.idleDays} ngày chưa có cập nhật mới, việc chưa được xác nhận`, "Đề nghị cập nhật tình trạng");
  }
  return out;
}

const RANK = { low: 0, medium: 1, high: 2, critical: 3 };
export const topLevel = list => list.reduce((m, s) => (RANK[s.level] > RANK[m] ? s.level : m), "low");

/**
 * Độ tin cậy của dự báo ngày về đích:
 * - "high_risk": khối lượng còn lại vượt thời gian (dự báo trễ)
 * - "enough": phần lớn việc đang mở có minh chứng thực hiện (bản nháp / check-in / nộp)
 * - "missing": thiếu dữ liệu – chỉ nên xem là ước tính
 */
export function forecastConfidence(forecast, tasks, drafts, today) {
  const open = tasks.filter(t => !t.deferred && t.status !== "approved");
  if (!open.length) return { kind: "enough", text: "Tất cả việc đã được duyệt", ratio: 1 };
  const withEv = open.filter(t => { const ev = evidenceOf(t, drafts?.[t.id], today); return ev.exec.words > 0 || ev.exec.submitted || (t.checkins || []).length; }).length;
  const ratio = withEv / open.length;
  if (forecast && !forecast.onTrack) return { kind: "high_risk", text: "Nguy cơ cao: khối lượng còn lại vượt thời gian", ratio };
  if (ratio >= 0.6) return { kind: "enough", text: `Đủ dữ liệu: ${withEv}/${open.length} việc đang mở có minh chứng`, ratio };
  return { kind: "missing", text: `Thiếu dữ liệu: chỉ ${withEv}/${open.length} việc đang mở có minh chứng – ngày về đích là ước tính`, ratio };
}

/** Gợi ý chế độ nước rút cho CẢ NHÓM: hạn nộp chung (hoặc nhiều việc) còn ≤ cfg.sprint ngày mà vẫn có việc chưa đạt. */
export function sprintSuggestion(project, tasks, today) {
  const cfg = cfgOf(project);
  const open = tasks.filter(t => !t.deferred && t.status !== "approved" && t.dueDate);
  const soon = open.filter(t => { const d = Math.round((new Date(`${t.dueDate}T00:00:00`) - new Date(`${today}T00:00:00`)) / DAY); return d >= 0 && d <= cfg.sprint; });
  const dl = project.deadline ? Math.round((new Date(`${project.deadline}T00:00:00`) - new Date(`${today}T00:00:00`)) / DAY) : null;
  const near = dl != null && dl >= 0 && dl <= cfg.sprint;
  if (!soon.length && !(near && open.length)) return null;
  return { days: near ? dl : Math.min(...soon.map(t => Math.round((new Date(`${t.dueDate}T00:00:00`) - new Date(`${today}T00:00:00`)) / DAY))), count: near ? open.length : soon.length, byDeadline: near };
}

/** Tất cả tín hiệu của một nhóm, sắp theo mức độ. */
export function projectSignals(project, tasks, drafts, today) {
  const out = [];
  for (const t of tasks) {
    const ev = evidenceOf(t, drafts?.[t.id], today);
    for (const s of earlySignals(t, ev, project, today)) out.push({ ...s, task: t, ev });
  }
  return out.sort((a, b) => RANK[b.level] - RANK[a.level]);
}
