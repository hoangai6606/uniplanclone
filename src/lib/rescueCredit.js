// Rescue 3.0 – Giai đoạn 5: ghi công minh bạch và đo hiệu quả cứu tiến độ.
// Nguyên tắc: chỉ ghi hoạt động CÓ MINH CHỨNG; phân biệt người nộp / người tiếp nhận / người hỗ trợ / người duyệt;
// không tự chấm điểm cá nhân, không gắn nhãn "lười / bỏ dở"; thành viên được phản hồi khi ghi nhận chưa đúng.

const H = 3600000;
export const ROLE = {
  start: "Đóng góp phần khởi tạo",
  submit: "Nộp đầu ra",
  takeover: "Tiếp nhận và hoàn thiện",
  helper: "Hỗ trợ hoàn thiện",
  coord: "Hỗ trợ điều phối",
  review: "Kiểm tra và duyệt",
  none: "Chưa đủ minh chứng"
};

const snap = s => (s ? [s.words ? `${s.words.toLocaleString("vi-VN")} chữ` : "", s.submissions ? `nộp ${s.submissions} lần` : "", s.sources ? `${s.sources} nguồn` : ""].filter(Boolean).join(" · ") : "");

/**
 * Nhật ký đóng góp của các việc có hồ sơ cứu hoặc có bàn giao.
 * entry: { tid, task, caseNo, uid, role, label, evidence, verified, at }
 */
export function rescueEntries(tasks) {
  const out = [];
  for (const t of tasks) {
    const r = t.rescue || {};
    const hv = t.handovers || [];
    if (!r.caseNo && !hv.length) continue;
    const approved = t.status === "approved";
    const verified = approved || r.result === "verified";
    const add = (uid, role, evidence, at, ok = verified) => { if (uid && uid !== "all") out.push({ tid: t.id, task: t.title, caseNo: r.caseNo || 0, uid, role, label: ROLE[role], evidence, verified: ok, at: at || "" }); };
    const firstOwner = hv[0]?.from || t.assigneeId;
    // Người làm ban đầu: có minh chứng trước khi cứu thì ghi "khởi tạo", chưa có thì "chưa đủ minh chứng" (trung tính)
    const before = r.before;
    const hasStart = Boolean(before && (before.words || before.submissions)) || hv[0]?.done || (t.handoffs || []).some(h => !h.draft && h.by === firstOwner && (!hv[0] || h.at <= hv[0].at));
    if (hv.length || r.caseNo) add(firstOwner, hasStart ? "start" : "none", hasStart ? (snap(before) || hv[0]?.done || "Có bài nộp trước khi bàn giao") : "Chưa ghi nhận đầu ra trước khi cứu", r.openedAt || hv[0]?.at, hasStart);
    // Người tiếp nhận qua bàn giao
    hv.forEach(h => add(h.to, "takeover", `Nhận bàn giao từ người trước${h.missing ? ` · phần cần làm: ${h.missing}` : ""}`, h.at));
    // Người hỗ trợ (được nhờ / được phân công)
    (r.helpers || []).forEach(id => { if (id !== t.assigneeId) add(id, "helper", r.support?.by === id && r.support?.note ? `“${r.support.note}”` : "Nhận hỗ trợ trong hồ sơ", r.support?.at); });
    // Nhóm trưởng hỗ trợ điều phối (không phải người phụ trách / người hỗ trợ)
    if (r.support?.by && r.support.by !== t.assigneeId && !(r.helpers || []).includes(r.support.by)) add(r.support.by, "coord", r.support.note ? `“${r.support.note}”` : "Hỗ trợ trong hồ sơ", r.support.at);
    // Người nộp đầu ra (người nộp có thể khác người viết – chỉ ghi đúng là "đã nộp")
    const subs = (t.handoffs || []).filter(h => !h.draft);
    const byUser = {};
    subs.forEach(h => { byUser[h.by] = (byUser[h.by] || 0) + 1; });
    Object.entries(byUser).forEach(([uid, n]) => add(uid, "submit", `Nộp ${n} lần${r.after ? ` · sau khi cứu: ${snap(r.after)}` : ""}`, subs.filter(h => h.by === uid).slice(-1)[0]?.at));
    // Người duyệt
    const rv = [...(t.reviews || [])].reverse().find(x => x.decision === "approved");
    if (rv) add(rv.by, "review", "Duyệt đạt đầu ra", rv.at, true);
  }
  return out;
}

/** Tổng hợp theo thành viên – chỉ đếm hoạt động, không quy đổi điểm. */
export function memberSummary(entries, people) {
  return people.map(p => {
    const mine = entries.filter(e => e.uid === p.id);
    const byRole = {};
    mine.forEach(e => { byRole[e.role] = (byRole[e.role] || 0) + 1; });
    return { id: p.id, name: p.name, total: mine.length, verified: mine.filter(e => e.verified).length, byRole, onlyNone: mine.length > 0 && mine.every(e => e.role === "none") };
  }).filter(x => x.total > 0);
}

/** Phản hồi ghi công: lưu như bình luận đặc biệt trên việc (thành viên nào cũng ghi được). */
export const disputesOf = tasks => tasks.flatMap(t => (t.comments || []).filter(c => c.kind === "credit").map(c => ({ ...c, tid: t.id, task: t.title })));

const median = xs => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); if (!a.length) return null; const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const hrs = (a, b) => (a && b ? (Date.parse(b) - Date.parse(a)) / H : NaN);

/** Đo hiệu quả cứu tiến độ của nhóm (đặc tả: Rescue được giải quyết, thời gian tới khi có hỗ trợ, tới khi có đầu ra…). */
export function rescueMetrics(tasks) {
  const cases = tasks.filter(t => t.rescue?.caseNo);
  const closed = cases.filter(t => t.rescue.state === "resolved");
  const verified = closed.filter(t => t.rescue.result === "verified");
  const withDue = cases.filter(t => t.rescue.respondBy && t.rescue.respondedAt);
  const declines = cases.reduce((s, t) => s + (t.rescue.declines || []).length, 0);
  const accepted = tasks.reduce((s, t) => s + (t.handovers || []).length, 0);
  return {
    cases: cases.length,
    open: cases.length - closed.length,
    verified: verified.length,
    closedNoVerify: closed.length - verified.length,
    successRate: closed.length ? Math.round((verified.length / closed.length) * 100) : null,
    toSupportH: median(cases.map(t => hrs(t.rescue.openedAt, t.rescue.respondedAt || t.rescue.supportedAt))),
    toOutputH: median(cases.map(t => hrs(t.rescue.openedAt, t.rescue.submittedAt))),
    onTimeResponse: withDue.length ? Math.round((withDue.filter(t => t.rescue.respondedAt <= t.rescue.respondBy).length / withDue.length) * 100) : null,
    handoverAccepted: accepted,
    handoverDeclined: declines
  };
}

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmt = iso => (iso ? new Date(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");

/** Báo cáo đóng góp có minh chứng (HTML mở được bằng Word). name(uid) → tên. */
export function creditReportHtml({ project, tasks, name, today }) {
  const entries = rescueEntries(tasks);
  const disputes = disputesOf(tasks);
  const m = rescueMetrics(tasks);
  const row = cells => `<tr>${cells.map(c => `<td>${c}</td>`).join("")}</tr>`;
  const table = (head, rows) => `<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%"><tr>${head.map(h => `<th style="background:#eef2ff">${h}</th>`).join("")}</tr>${rows.join("") || `<tr><td colspan="${head.length}">Không có</td></tr>`}</table>`;
  const STATUS = { todo: "Chưa bắt đầu", doing: "Đang làm", help: "Cần hỗ trợ", submitted: "Đã nộp, chờ duyệt", changes: "Bị yêu cầu sửa", approved: "Đã duyệt" };
  const assigned = tasks.filter(t => !t.deferred).map(t => {
    const subs = (t.handoffs || []).filter(h => !h.draft);
    return row([esc(t.title), esc(name(t.assigneeId)), esc(STATUS[t.status] || t.status), subs.length ? `${subs.length} lần · lần cuối ${fmt(subs[subs.length - 1].at)}${subs.some(h => h.url) ? " · có liên kết ngoài ONTA" : ""}` : "Chưa nộp"]);
  });
  const hvRows = tasks.flatMap(t => (t.handovers || []).map(h => row([esc(t.title), esc(name(h.from)), esc(name(h.to)), fmt(h.at), esc(h.done || ""), esc(h.missing || "")])));
  const crRows = entries.map(e => row([esc(name(e.uid)), esc(e.task) + (e.caseNo ? ` (#R-${String(e.caseNo).padStart(3, "0")})` : ""), esc(e.label), esc(e.evidence), e.verified ? "Đã xác nhận" : "Chưa xác nhận"]));
  const dpRows = disputes.map(d => row([esc(name(d.by)), esc(d.task), esc(d.text), d.status === "resolved" ? `Đã xem xét: ${esc(d.resolution || "")}` : "Đang mở"]));
  return `<!doctype html><html><head><meta charset="utf-8"><title>Báo cáo đóng góp – ${esc(project.name)}</title></head><body style="font-family:'Times New Roman',serif;font-size:13pt">
<h1 style="font-size:18pt">Báo cáo đóng góp có minh chứng</h1>
<p><b>Nhóm:</b> ${esc(project.name)}${project.course ? ` · <b>Môn:</b> ${esc(project.course)}` : ""}<br><b>Nhóm trưởng:</b> ${esc(name(project.leaderId))} · <b>Ngày xuất:</b> ${esc(today)}</p>
<h2 style="font-size:15pt">1. Công việc được giao và sản phẩm nộp</h2>${table(["Công việc", "Người phụ trách hiện tại", "Trạng thái", "Bài nộp"], assigned)}
<h2 style="font-size:15pt">2. Lịch sử bàn giao</h2>${table(["Công việc", "Từ", "Sang", "Thời điểm", "Phần đã làm", "Phần còn thiếu"], hvRows)}
<h2 style="font-size:15pt">3. Đóng góp trong cứu tiến độ</h2>${table(["Thành viên", "Công việc", "Ghi nhận", "Minh chứng", "Xác nhận"], crRows)}
<h2 style="font-size:15pt">4. Phần còn tranh chấp / phản hồi của thành viên</h2>${table(["Người phản hồi", "Công việc", "Nội dung", "Tình trạng"], dpRows)}
<h2 style="font-size:15pt">5. Hiệu quả cứu tiến độ</h2><p>${m.cases} hồ sơ · ${m.verified} cứu thành công (duyệt đạt) · ${m.closedNoVerify} đóng không xác minh · ${m.open} đang mở.</p>
<p style="font-size:11pt;color:#555">Ghi chú: “Người nộp” không đồng nghĩa với người viết toàn bộ nội dung. ONTA chỉ ghi hoạt động có minh chứng trong ONTA, không tự chấm điểm đóng góp cá nhân từ số chữ, số lần chỉnh sửa hay số việc nhận thay. Báo cáo dùng để hỗ trợ giảng viên đánh giá.</p>
</body></html>`;
}
