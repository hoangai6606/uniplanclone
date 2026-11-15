// ONTA Work – số liệu cho trang Báo cáo và Yêu cầu công việc. Hàm thuần, chỉ đọc dữ liệu thật của workspace.
const H = 3600000;
const DAY = 24 * H;
const ms = s => (s ? new Date(s.length === 10 ? `${s}T12:00:00` : s).getTime() : NaN);
const iso = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const addDays = (s, n) => iso(ms(s) + n * DAY);
export const median = arr => {
  const a = arr.filter(x => Number.isFinite(x) && x >= 0).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};
const pct = (n, d) => (d ? Math.round((n / d) * 100) : null);
const isIssue = i => i.kind === "issue";
const isDoneIn = (i, [a, b]) => i.status === "done" && i.doneAt && i.doneAt >= a && i.doneAt <= b;

/**
 * Mốc quy trình khi đổi trạng thái: bắt đầu làm (startedAt), gửi duyệt (submittedAt),
 * bị trả lại để sửa từ "Chờ review" (reworkCount). Không ghi đè mốc đã có.
 */
export function flowPatch(item, patch, now = new Date().toISOString()) {
  const from = item?.status, to = patch.status;
  if (!to || to === from) return patch;
  const out = { ...patch };
  if (to === "doing" && !item?.startedAt) out.startedAt = now;
  if (to === "review") out.submittedAt = now;
  if (from === "review" && ["todo", "doing", "backlog"].includes(to)) { out.reworkCount = (item?.reworkCount || 0) + 1; out.reworkAt = now; }
  return out;
}

/** Xu hướng theo tuần (thứ Hai → Chủ nhật), `weeks` tuần gần nhất: số việc xong và tỷ lệ đúng hạn. */
export function weeklyTrend(items, today, weeks = 8) {
  const d = new Date(`${today}T12:00:00`);
  const monday = addDays(today, -((d.getDay() + 6) % 7));
  return Array.from({ length: weeks }, (_, k) => {
    const a = addDays(monday, -7 * (weeks - 1 - k)), b = addDays(a, 6);
    const done = items.filter(i => isIssue(i) && isDoneIn(i, [a, b]));
    const withDue = done.filter(i => i.due);
    return { a, b, done: done.length, onTime: pct(withDue.filter(i => i.doneAt <= i.due).length, withDue.length) };
  });
}

/** Tiến độ dự án: % hoàn thành, việc quá hạn, việc bị chặn, có kịp hạn dự án không. */
export function projectReport(items, today) {
  const issues = items.filter(isIssue);
  return items.filter(i => i.kind === "project").map(p => {
    const mine = issues.filter(i => i.projectId === p.id);
    const done = mine.filter(i => i.status === "done").length;
    const late = mine.filter(i => i.status !== "done" && i.due && i.due < today).length;
    const blocked = mine.filter(i => i.status !== "done" && i.blocked).length;
    const lastDue = mine.filter(i => i.status !== "done" && i.due).map(i => i.due).sort().pop() || null;
    const behind = Boolean(p.due && lastDue && lastDue > p.due) || Boolean(p.due && p.due < today && done < mine.length);
    const state = !mine.length ? "empty" : done === mine.length ? "done" : late || blocked || behind ? "risk" : "ok";
    return { p, total: mine.length, done, pct: pct(done, mine.length) ?? 0, late, blocked, behind, state };
  }).sort((x, y) => ({ risk: 0, ok: 1, empty: 2, done: 3 }[x.state] - { risk: 0, ok: 1, empty: 2, done: 3 }[y.state]));
}

/** Việc quá hạn: theo người phụ trách và theo nguyên nhân (lý do bị chặn nếu có). */
export function overdueReport(items, today) {
  const late = items.filter(i => isIssue(i) && i.status !== "done" && i.due && i.due < today);
  const count = key => Object.entries(late.reduce((m, i) => { const k = key(i); m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const reason = i => (i.blocked ? (i.blockedReason || "Bị chặn – chưa ghi nguyên nhân") : i.status === "review" ? "Đã bàn giao, đang chờ duyệt" : i.status === "doing" ? "Đang làm, chưa xong" : "Chưa bắt đầu");
  return { late, byPerson: count(i => i.assigneeId || ""), byReason: count(reason) };
}

/** Phê duyệt: việc đang chờ (lâu nhất trước) và thời gian duyệt trung vị trong kỳ (giờ). */
export function approvalReport(items, range, now = Date.now()) {
  const issues = items.filter(isIssue);
  const waiting = issues.filter(i => i.status === "review").map(i => ({ i, hours: i.submittedAt ? (now - ms(i.submittedAt)) / H : null })).sort((a, b) => (b.hours ?? -1) - (a.hours ?? -1));
  const times = issues.filter(i => isDoneIn(i, range) && i.approvedAt && i.submittedAt).map(i => (ms(i.approvedAt) - ms(i.submittedAt)) / H);
  return { waiting, medianHours: median(times), sample: times.length };
}

/** Chất lượng bàn giao: trong số việc hoàn thành trong kỳ, bao nhiêu việc từng bị trả lại sửa. */
export function qualityReport(items, range) {
  const done = items.filter(i => isIssue(i) && isDoneIn(i, range));
  const reworked = done.filter(i => (i.reworkCount || 0) > 0);
  return { done: done.length, reworked: reworked.length, firstPass: pct(done.length - reworked.length, done.length), totalReworks: reworked.reduce((s, i) => s + i.reworkCount, 0), list: reworked };
}

/** Hiệu quả quy trình: thời gian trung vị (giờ) ở từng bước, chỉ tính việc có đủ mốc. */
export function processReport(items, range) {
  const done = items.filter(i => isIssue(i) && isDoneIn(i, range));
  const step = (label, from, to) => {
    const xs = done.map(i => (ms(to(i)) - ms(from(i))) / H).filter(Number.isFinite);
    return { label, hours: median(xs), n: xs.filter(x => x >= 0).length };
  };
  const steps = [
    step("Chờ bắt đầu (tạo → bắt đầu làm)", i => i.createdAt, i => i.startedAt),
    step("Thực hiện (bắt đầu → gửi duyệt)", i => i.startedAt, i => i.submittedAt),
    step("Chờ duyệt (gửi duyệt → được duyệt)", i => i.submittedAt, i => i.approvedAt)
  ];
  const known = steps.filter(s => s.hours != null);
  const slowest = known.length ? known.reduce((a, b) => (b.hours > a.hours ? b : a)) : null;
  return { steps, slowest, done: done.length };
}

export const fmtHours = h => (h == null ? "—" : h < 1 ? "dưới 1 giờ" : h < 48 ? `${Math.round(h)} giờ` : `${(h / 24).toFixed(1).replace(".0", "")} ngày`);

// ---------- Yêu cầu công việc ----------
export const REQ_STATUS = { new: "Chờ tiếp nhận", clarify: "Cần làm rõ", accepted: "Đã chấp nhận", rejected: "Đã từ chối" };

/** Ai xử lý yêu cầu: người tiếp nhận được chỉ định, nếu chưa chỉ định thì chủ workspace. */
export const reqHandler = (req, ownerId) => req.receiverId || ownerId;

/** Chuyển trạng thái yêu cầu + ghi lịch sử. Trả về patch hoặc ném lỗi nếu không hợp lệ. */
export function reqTransition(req, action, { by, note = "", issueId = "", now = new Date().toISOString() } = {}) {
  const allowed = { accept: ["new"], clarify: ["new"], reject: ["new", "clarify"], resubmit: ["clarify"] };
  if (!allowed[action]?.includes(req.status)) throw new Error("Yêu cầu không ở trạng thái phù hợp.");
  if ((action === "reject" || action === "clarify") && !note.trim()) throw new Error(action === "reject" ? "Cần ghi lý do từ chối." : "Cần ghi rõ thông tin còn thiếu.");
  const status = { accept: "accepted", clarify: "clarify", reject: "rejected", resubmit: "new" }[action];
  return { status, ...(issueId ? { issueId } : {}), decidedAt: now, history: [...(req.history || []), { at: now, by, action, note: note.trim() }] };
}
