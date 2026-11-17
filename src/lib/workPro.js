// ONTA Work V3 – Pro (đặc tả V.3): danh mục dự án, nguồn lực & sức chứa, kiểm soát thay đổi, báo cáo lãnh đạo.
// Nguyên tắc: chỉ dùng dữ liệu có căn cứ. Việc chưa ước lượng giờ không bị đoán – được đếm riêng để người quản lý bổ sung.
import { localDay } from "./workTask.js";

const DAY = 86400000;
const d0 = iso => new Date(`${iso}T00:00:00`);
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (s, n) => { const d = d0(s); d.setDate(d.getDate() + n); return iso(d); };
export const weekStart = s => { const d = d0(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
const open = i => i.kind === "issue" && i.status !== "done";

export const DEFAULT_CAPACITY = 40; // giờ / tuần

/** Danh mục dự án: tiến độ, mốc, sức khoẻ + lý do (giải thích được). */
export function portfolio(items, today) {
  const issues = items.filter(i => i.kind === "issue");
  return items.filter(i => i.kind === "project").map(p => {
    const t = issues.filter(i => i.projectId === p.id);
    const done = t.filter(i => i.status === "done").length;
    const late = t.filter(i => open(i) && i.due && i.due < today);
    const blocked = t.filter(i => open(i) && i.blocked);
    const ms = [...(p.milestones || [])].sort((a, b) => (a.date < b.date ? -1 : 1));
    const overdueMs = ms.filter(m => !m.done && m.date < today);
    const nextMs = ms.find(m => !m.done && m.date >= today) || null;
    const progress = t.length ? Math.round((done / t.length) * 100) : null;
    const reasons = [];
    if (overdueMs.length) reasons.push(`${overdueMs.length} mốc đã quá ngày: ${overdueMs.map(m => m.name).join(", ")}`);
    if (p.due && p.due < today && t.some(open)) reasons.push("Đã quá hạn dự án mà còn việc chưa xong");
    if (late.length) reasons.push(`${late.length} việc quá hạn`);
    if (blocked.length) reasons.push(`${blocked.length} việc đang bị chặn`);
    const dueSoon = nextMs && (d0(nextMs.date) - d0(today)) / DAY <= 7;
    const openBefore = nextMs ? t.filter(i => open(i) && i.due && i.due <= nextMs.date).length : 0;
    if (dueSoon && openBefore) reasons.push(`Mốc “${nextMs.name}” (${nextMs.date}) còn ${openBefore} việc chưa xong`);
    const health = !t.length && !ms.length ? "empty" : overdueMs.length || (p.due && p.due < today && t.some(open)) ? "late" : reasons.length ? "risk" : "ok";
    return { p, total: t.length, done, open: t.length - done, late: late.length, blocked: blocked.length, progress, milestones: ms, nextMs, overdueMs, health, reasons, dept: (p.dept || "").trim() || "Chưa gán phòng ban" };
  }).sort((a, b) => ({ late: 0, risk: 1, ok: 2, empty: 3 }[a.health] - { late: 0, risk: 1, ok: 2, empty: 3 }[b.health]));
}

/** Nguồn lực: giờ ước lượng của việc đang mở chia đều theo ngày làm việc từ hôm nay (hoặc ngày bắt đầu) tới hạn,
 *  cộng theo tuần cho từng người. Quá sức chứa = quá tải; quá tải với việc của ≥2 dự án = xung đột nguồn lực. */
export function capacity(items, members, { cap = {}, today, weeks = 4 }) {
  const ws = Array.from({ length: weeks }, (_, k) => addDays(weekStart(today), 7 * k));
  const end = addDays(ws[ws.length - 1], 6);
  const rows = members.map(m => ({ m, cap: Number(cap[m.id]) > 0 ? Number(cap[m.id]) : DEFAULT_CAPACITY, weeks: ws.map(w => ({ w, hours: 0, tasks: [] })), unestimated: [] }));
  const byId = Object.fromEntries(rows.map(r => [r.m.id, r]));
  for (const i of items.filter(open)) {
    const r = byId[i.assigneeId];
    if (!r) continue;
    const est = Number(i.estimate);
    if (!(est > 0) || !i.due) { r.unestimated.push(i); continue; }
    const from = i.due < today ? i.due : (i.startOn && i.startOn > today ? i.startOn : today);
    const days = [];
    for (let d = from; d <= i.due; d = addDays(d, 1)) { const wd = d0(d).getDay(); if (wd !== 0 && wd !== 6) days.push(d); }
    if (!days.length) days.push(i.due);
    const per = est / days.length;
    for (const d of days) {
      if (d < ws[0] || d > end) continue;
      const wk = r.weeks[Math.floor((d0(d) - d0(ws[0])) / (7 * DAY))];
      wk.hours += per;
      if (!wk.tasks.includes(i)) wk.tasks.push(i);
    }
  }
  const conflicts = [];
  for (const r of rows) for (const wk of r.weeks) {
    wk.hours = Math.round(wk.hours * 10) / 10;
    wk.over = wk.hours > r.cap;
    const projects = [...new Set(wk.tasks.map(t => t.projectId || ""))];
    if (wk.over) conflicts.push({ member: r.m, week: wk.w, hours: wk.hours, cap: r.cap, tasks: wk.tasks, multiProject: projects.filter(Boolean).length >= 2 });
  }
  return { weeks: ws, rows, conflicts, unestimated: rows.reduce((s, r) => s + r.unestimated.length, 0) };
}

/** Tác động của một đề xuất thay đổi (đổi hạn / phạm vi) – để người duyệt quyết định có căn cứ. */
export function changeImpact(ch, items, { today }) {
  const out = [];
  const target = items.find(i => i.id === ch.targetId);
  if (!target) return ["Không tìm thấy đối tượng – có thể đã bị xoá."];
  if (ch.type === "deadline") {
    const from = target.due || "", to = ch.newDue || "";
    if (from && to) { const n = Math.round((d0(to) - d0(from)) / DAY); out.push(n > 0 ? `Lùi hạn ${n} ngày (${from} → ${to})` : n < 0 ? `Kéo sớm ${-n} ngày (${from} → ${to})` : "Không đổi ngày"); }
    if (target.kind === "issue") {
      const proj = items.find(p => p.id === target.projectId);
      if (proj?.due && to > proj.due) out.push(`Vượt hạn dự án “${proj.name}” (${proj.due})`);
      const ms = (proj?.milestones || []).filter(m => !m.done && from <= m.date && to > m.date);
      ms.forEach(m => out.push(`Lùi qua mốc “${m.name}” (${m.date}) của dự án`));
    } else if (target.kind === "project") {
      const after = items.filter(i => open(i) && i.projectId === target.id && i.due && i.due > to);
      if (after.length) out.push(`${after.length} việc của dự án có hạn sau ngày mới – cần dời hạn theo`);
      const ms = (target.milestones || []).filter(m => !m.done && m.date > to);
      if (ms.length) out.push(`${ms.length} mốc nằm sau hạn mới: ${ms.map(m => m.name).join(", ")}`);
    }
    if (to && to < today) out.push("Hạn mới đã ở quá khứ");
  } else {
    if (Number(ch.extraHours) > 0) out.push(`Phát sinh thêm khoảng ${ch.extraHours} giờ công`);
    const t = target.kind === "issue" ? [target] : items.filter(i => open(i) && i.projectId === target.id);
    if (target.kind === "project") out.push(`Ảnh hưởng dự án có ${t.length} việc đang mở`);
  }
  return out.length ? out : ["Chưa thấy tác động đáng kể từ dữ liệu hiện có"];
}

export const CHANGE_STATUS = { pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối" };

/** Kiểm tra đề xuất thay đổi trước khi gửi. */
export function cleanChange(input, items, { by, now = new Date().toISOString(), seq }) {
  const target = items.find(i => i.id === input.targetId);
  if (!target) throw new Error("Chọn dự án hoặc việc cần thay đổi.");
  if (!["deadline", "scope"].includes(input.type)) throw new Error("Chọn loại thay đổi.");
  if (!String(input.reason || "").trim()) throw new Error("Ghi lý do thay đổi.");
  if (input.type === "deadline" && !/^\d{4}-\d{2}-\d{2}$/.test(input.newDue || "")) throw new Error("Chọn hạn mới.");
  if (input.type === "scope" && !String(input.detail || "").trim()) throw new Error("Mô tả phạm vi thay đổi.");
  return {
    kind: "change", seq, targetId: target.id, targetKind: target.kind, targetName: target.kind === "project" ? target.name : target.title,
    type: input.type, oldDue: input.type === "deadline" ? target.due || "" : "", newDue: input.type === "deadline" ? input.newDue : "",
    detail: String(input.detail || "").trim(), extraHours: Number(input.extraHours) > 0 ? Number(input.extraHours) : 0,
    reason: String(input.reason).trim(), status: "pending", by, at: now
  };
}

/** Báo cáo lãnh đạo: gom theo phòng ban (từ dự án). */
export function deptSummary(pf, items, today) {
  const map = {};
  for (const x of pf) {
    const d = (map[x.dept] ||= { dept: x.dept, projects: 0, open: 0, late: 0, blocked: 0, risky: 0, done30: 0, onTime30: 0, due30: 0 });
    d.projects++; d.open += x.open; d.late += x.late; d.blocked += x.blocked; if (x.health === "late" || x.health === "risk") d.risky++;
  }
  const from = addDays(today, -29);
  for (const i of items.filter(i => i.kind === "issue" && i.status === "done")) {
    const p = items.find(q => q.id === i.projectId);
    const d = map[(p?.dept || "").trim() || "Chưa gán phòng ban"];
    const day = localDay(i.approvedAt || i.doneAt);
    if (!d || day < from || day > today) continue;
    d.done30++; if (i.due) { d.due30++; if (day <= i.due) d.onTime30++; }
  }
  return Object.values(map).map(d => ({ ...d, onTimeRate: d.due30 ? Math.round((d.onTime30 / d.due30) * 100) : null })).sort((a, b) => b.risky - a.risky || b.late - a.late);
}
