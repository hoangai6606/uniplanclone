// ONTA Family – logic việc nhà: lịch lặp, luân phiên, nhờ giúp / đổi lượt có xác nhận, đổi người phụ trách,
// ngày bận, lịch sử hoàn thành. Hàm thuần, dùng chung cho giao diện và kiểm thử.

export const AREAS = ["Bếp", "Phòng khách", "Phòng ngủ", "Phòng tắm", "Giặt giũ", "Sân & ngoài trời", "Mua sắm", "Chăm sóc", "Khác"];
const DAY = 86400000;
const toMs = iso => new Date(`${iso}T00:00:00`).getTime();
const toIso = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const addDays = (iso, n) => toIso(toMs(iso) + n * DAY + 3 * 3600000);
export const dowOf = iso => { const d = new Date(`${iso}T00:00:00`).getDay(); return d === 0 ? 7 : d; };
const log = (ch, by, text, at) => [...(ch.log || []), { at, by, text }].slice(-30);

/** Việc có lịch vào ngày `date` không (theo thứ trong tuần, không tính khi đang tạm dừng). */
export const isScheduled = (ch, date) => !ch.paused && (ch.days || []).includes(dowOf(date)) && (!ch.startDate || date >= ch.startDate);

/** Lần thứ mấy (tính từ 1) việc có lịch kể từ ngày bắt đầu luân phiên tới `date`. */
function occurrence(ch, from, date) {
  let n = 0;
  for (let d = from; d <= date; d = addDays(d, 1)) if ((ch.days || []).includes(dowOf(d))) n++;
  return n;
}

/** Người tới lượt theo vòng luân phiên (nếu có). */
export function rotationDoer(ch, date) {
  const r = ch.rotate || [];
  if (r.length < 2) return "";
  const from = ch.rotateFrom || date;
  if (date < from) return r[0];
  const n = occurrence(ch, from, date);
  return r[(Math.max(1, n) - 1) % r.length];
}

/** Ai làm việc này vào ngày `date`: đã đồng ý nhận thay → người nhận việc "ai cũng được" → luân phiên → người phụ trách. */
export function doerOf(ch, date) {
  const s = ch.swaps?.[date];
  if (s?.status === "accepted") return s.to;
  return ch.claims?.[date] || rotationDoer(ch, date) || ch.assigneeId || "";
}

/** Nhờ giúp (một lần) hoặc đổi lượt (người nhận làm hôm nay, người nhờ làm lại lượt kế tiếp của họ). Cần người kia đồng ý. */
export function requestSwap(ch, date, from, to, kind = "help", now = new Date().toISOString(), note = "") {
  if (!to || to === from) throw new Error("Chọn người khác để nhờ");
  if ((ch.doneDates || []).includes(date)) throw new Error("Việc này đã xong");
  const cur = ch.swaps?.[date];
  if (cur?.status === "pending") throw new Error("Đang chờ người khác trả lời");
  return { swaps: { ...(ch.swaps || {}), [date]: { from, to, kind, status: "pending", at: now, note: note.trim() } }, log: log(ch, from, `${kind === "turn" ? "Đề nghị đổi lượt" : "Nhờ làm giúp"} ngày ${date}`, now) };
}

/** Lượt kế tiếp của `who` sau ngày `date` (trong 60 ngày), chưa có ai đổi. */
export function nextTurnOf(ch, who, date) {
  for (let d = addDays(date, 1), i = 0; i < 60; d = addDays(d, 1), i++) {
    if (isScheduled(ch, d) && !ch.swaps?.[d] && doerOf(ch, d) === who) return d;
  }
  return "";
}

/** Người được nhờ trả lời. Đổi lượt được chấp nhận: lượt kế tiếp của người nhận chuyển cho người nhờ. */
export function answerSwap(ch, date, by, accept, now = new Date().toISOString()) {
  const s = ch.swaps?.[date];
  if (!s || s.status !== "pending") throw new Error("Không có lời nhờ nào đang chờ");
  if (s.to !== by) throw new Error("Lời nhờ này không gửi cho bạn");
  const swaps = { ...ch.swaps, [date]: { ...s, status: accept ? "accepted" : "declined", answeredAt: now } };
  let back = "";
  if (accept && s.kind === "turn") {
    back = nextTurnOf({ ...ch, swaps }, by, date);
    if (back) swaps[back] = { from: by, to: s.from, kind: "turn-back", status: "accepted", at: now };
  }
  return { swaps, log: log(ch, by, accept ? `Đồng ý ${s.kind === "turn" ? "đổi lượt" : "làm giúp"} ngày ${date}${back ? ` (trả lượt ngày ${back})` : ""}` : `Không nhận được việc ngày ${date}`, now) };
}

/** Đổi hẳn người phụ trách: người được đề nghị phải xác nhận. */
export function proposeOwner(ch, to, by, now = new Date().toISOString()) {
  if (!to || to === ch.assigneeId) throw new Error("Chọn người khác");
  return { transfer: { to, by, at: now }, log: log(ch, by, "Đề nghị đổi người phụ trách", now) };
}
export function answerOwner(ch, by, accept, now = new Date().toISOString()) {
  if (!ch.transfer || ch.transfer.to !== by) throw new Error("Đề nghị này không gửi cho bạn");
  return accept
    ? { assigneeId: by, rotate: [], transfer: null, log: log(ch, by, "Đã nhận làm người phụ trách", now) }
    : { transfer: null, log: log(ch, by, "Không nhận làm người phụ trách", now) };
}

/** Những việc đang chờ `userId` trả lời (nhờ giúp / đổi lượt / nhận phụ trách), từ hôm nay trở đi. */
export function pendingFor(chores, userId, today) {
  const out = [];
  for (const ch of chores) {
    for (const [date, s] of Object.entries(ch.swaps || {})) if (s.status === "pending" && s.to === userId && date >= today) out.push({ type: "swap", ch, date, s });
    if (ch.transfer?.to === userId) out.push({ type: "owner", ch, s: ch.transfer });
  }
  return out.sort((a, b) => (a.date || "").localeCompare(b.date || ""));
}

/** Số việc + lịch mỗi ngày; ngày bận khi từ `busyAt` mục trở lên. */
export function dayLoad(chores, events, dates, busyAt = 5) {
  return Object.fromEntries(dates.map(d => {
    const n = chores.filter(c => isScheduled(c, d)).length + events.filter(e => e.date === d).length;
    return [d, { n, busy: n >= busyAt }];
  }));
}

/** Lịch sử hoàn thành của một người (mới nhất trước). */
export function historyOf(chores, userId, since = "") {
  const out = [];
  for (const ch of chores) for (const [date, who] of Object.entries(ch.doneBy || {})) if (who === userId && date >= since) out.push({ date, ch });
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Mô tả lịch lặp ngắn gọn. */
export function scheduleText(days = []) {
  const s = [...days].sort().join(",");
  if (s === "1,2,3,4,5,6,7") return "Hằng ngày";
  if (s === "1,2,3,4,5") return "Thứ Hai – Thứ Sáu";
  if (s === "6,7") return "Cuối tuần";
  return [...days].sort().map(d => (d === 7 ? "CN" : `T${d + 1}`)).join(" · ");
}
