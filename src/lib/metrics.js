// Đo lường theo nhóm: chỉ ghi loại hành động, mã nhóm, người làm và thời điểm – không ghi nội dung bài.
// Mỗi sự kiện: { type, pid, uid, at, tid?, lateH? }
export const EVENT_TYPES = ["group_created", "member_joined", "task_assigned", "handoff", "approved", "active", "late_handled", "rescue_opened", "rescue_supported", "handover_accepted", "rescue_resolved"];

const DAY = 86400000;
const ms = iso => new Date(iso).getTime();
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
const median = list => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Số giờ việc đã trễ tính từ cuối ngày hạn (dueDate dạng YYYY-MM-DD, giờ máy người dùng)
export function lateHours(dueDate, now = Date.now()) {
  if (!dueDate) return 0;
  const end = new Date(`${dueDate}T23:59:59`).getTime();
  return now > end ? Math.round((now - end) / 3600000) : 0;
}

// Tính 5 chỉ số cho khoảng `days` ngày gần nhất. Trả null cho chỉ số chưa đủ dữ liệu (không bịa số).
export function groupMetrics(events, now = Date.now(), days = 30) {
  const since = now - days * DAY;
  const inWin = events.filter(e => ms(e.at) >= since && ms(e.at) <= now);
  const by = (list, type) => list.filter(e => e.type === type);

  // 1. Tạo nhóm thành công: nhóm tạo trong kỳ, đến nay có ≥1 người khác tham gia và ≥1 việc được giao
  const created = [...new Set(by(inWin, "group_created").map(e => e.pid))];
  const joined = new Set(by(events, "member_joined").map(e => e.pid));
  const assignedGroups = new Set(by(events, "task_assigned").map(e => e.pid));
  const activated = created.filter(p => joined.has(p) && assignedGroups.has(p));

  // 2. Nhóm có ≥2 người hoạt động: trong các nhóm có hoạt động trong kỳ
  const people = {};
  inWin.forEach(e => { (people[e.pid] ||= new Set()).add(e.uid); });
  const activeGroups = Object.keys(people);
  const collab = activeGroups.filter(p => people[p].size >= 2);

  // 3. Nhiệm vụ được bàn giao: việc giao trong kỳ, đến nay đã có bài nộp
  const assigned = [...new Set(by(inWin, "task_assigned").map(e => `${e.pid}/${e.tid}`))];
  const handed = new Set(by(events, "handoff").map(e => `${e.pid}/${e.tid}`));
  const delivered = assigned.filter(k => handed.has(k));

  // 4. Quay lại sau 7 ngày: nhóm có hoạt động 8–14 ngày trước, tuần này còn quay lại
  const between = (a, b) => new Set(events.filter(e => ms(e.at) > now - b * DAY && ms(e.at) <= now - a * DAY).map(e => e.pid));
  const lastWeek = [...between(7, 14)];
  const thisWeek = between(0, 7);
  const returned = lastWeek.filter(p => thisWeek.has(p));

  // 5. Thời gian xử lý việc trễ: lần xử lý đầu tiên của mỗi việc trễ (giờ, trung vị)
  const firstLate = {};
  by(inWin, "late_handled").sort((a, b) => ms(a.at) - ms(b.at)).forEach(e => { const k = `${e.pid}/${e.tid}`; if (!(k in firstLate)) firstLate[k] = Number(e.lateH) || 0; });
  const lateList = Object.values(firstLate);

  return {
    days,
    activation: { value: pct(activated.length, created.length), num: activated.length, den: created.length },
    collaboration: { value: pct(collab.length, activeGroups.length), num: collab.length, den: activeGroups.length },
    delivery: { value: pct(delivered.length, assigned.length), num: delivered.length, den: assigned.length },
    retention: { value: pct(returned.length, lastWeek.length), num: returned.length, den: lastWeek.length },
    lateFix: { hours: median(lateList), count: lateList.length }
  };
}

// Bảng theo từng nhóm: người hoạt động 7 ngày, việc giao / đã nộp trong kỳ, lần hoạt động cuối
export function perGroup(events, now = Date.now(), days = 30) {
  const since = now - days * DAY;
  const rows = {};
  events.forEach(e => {
    const r = (rows[e.pid] ||= { pid: e.pid, week: new Set(), assigned: new Set(), handed: new Set(), last: "" });
    const t = ms(e.at);
    if (t > now - 7 * DAY && t <= now) r.week.add(e.uid);
    if (t >= since && e.type === "task_assigned") r.assigned.add(e.tid);
    if (e.type === "handoff") r.handed.add(e.tid);
    if (e.at > r.last) r.last = e.at;
  });
  return Object.values(rows).map(r => ({
    pid: r.pid, activeWeek: r.week.size, assigned: r.assigned.size,
    handed: [...r.assigned].filter(t => r.handed.has(t)).length, last: r.last
  })).sort((a, b) => b.last.localeCompare(a.last));
}

// Ghi "đang hoạt động" tối đa 1 lần / người / nhóm / ngày
export function activeKey(pid, uid, now = new Date()) {
  const d = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return `onta_act_${pid}_${uid}_${d}`;
}
