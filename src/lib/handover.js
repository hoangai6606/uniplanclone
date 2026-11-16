// Rescue 3.0 – Bàn giao công việc. Cách 1 (Free): nhóm trưởng tự chọn. Cách 2 (Pro): ONTA đề xuất người phù hợp
// dựa trên 3 yếu tố có minh chứng trong ONTA: Chuyên môn (việc tương tự đã được duyệt) · Khả năng làm tiếp · Thời gian.
// Đề xuất chỉ là đánh giá dựa trên minh chứng – không bảo đảm người đó sẽ làm tốt. Không chấm điểm con người.

const fold = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");
const STOP = new Set(["va", "cua", "cho", "cac", "nhung", "mot", "la", "trong", "voi", "ve", "phan", "bai", "viet", "lam", "the", "de", "tu", "theo", "o", "tai", "nay", "do"]);
export const keywords = text => [...new Set(fold(text).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w)))];
const DAY = 86400000;
const daysLeft = (due, today) => (due ? Math.round((new Date(`${due}T00:00:00`) - new Date(`${today}T00:00:00`)) / DAY) : null);

/**
 * Đánh giá từng thành viên cho việc `task`. people = [{id,name}] (không gồm người đang phụ trách).
 * Trả về danh sách đã sắp xếp: { id, name, fit: "good"|"limited"|"busy", label, reasons[], similar[], openHours, lateCount }.
 */
export function suggestReceivers(task, tasks, people, today, dailyHours = 3) {
  const want = keywords(`${task.title} ${task.expectedOutput || ""}`);
  const left = daysLeft(task.dueDate, today);
  const remaining = Math.max(1, Math.round((Number(task.hours) || 4) * 0.6)); // phần còn lại ước tính (chưa đo được → giả định 60%)
  return people.map(p => {
    const approved = tasks.filter(t => t.id !== task.id && t.assigneeId === p.id && t.status === "approved");
    const similar = approved.map(t => ({ t, hit: keywords(`${t.title} ${t.expectedOutput || ""}`).filter(w => want.includes(w)).length })).filter(x => x.hit > 0).sort((a, b) => b.hit - a.hit).map(x => x.t);
    const open = tasks.filter(t => t.assigneeId === p.id && !["approved"].includes(t.status) && !t.deferred);
    const openHours = open.reduce((s, t) => s + (Number(t.hours) || 4), 0);
    const lateCount = open.filter(t => t.dueDate && t.dueDate < today && t.status !== "submitted").length;
    const helped = (task.rescue?.helpers || []).includes(p.id);
    const capacity = left == null ? null : Math.max(1, left) * dailyHours - openHours; // quá hạn: tính ít nhất 1 ngày làm gấp
    const reasons = [];
    // 1. Chuyên môn
    if (similar.length) reasons.push({ k: "skill", ok: true, text: `Đã hoàn thành ${similar.length} việc tương tự có minh chứng được duyệt (VD: “${similar[0].title}”)` });
    else if (approved.length) reasons.push({ k: "skill", ok: null, text: `Có ${approved.length} việc được duyệt trong nhóm, chưa có việc tương tự` });
    else reasons.push({ k: "skill", ok: false, text: "Chưa có việc được duyệt trong nhóm để làm căn cứ" });
    // 2. Khả năng làm tiếp
    if (helped) reasons.push({ k: "cont", ok: true, text: "Đã hỗ trợ chính việc này – nắm phần đang làm dở" });
    // 3. Thời gian
    if (lateCount) reasons.push({ k: "time", ok: false, text: `Đang có ${lateCount} việc quá hạn` });
    else if (capacity != null && capacity < remaining && openHours > 0) reasons.push({ k: "time", ok: false, text: `Đã có ~${openHours} giờ việc đang mở – có thể không đủ thời gian trước hạn` });
    else reasons.push({ k: "time", ok: true, text: open.length ? `Còn ${open.length} việc đang mở (~${openHours} giờ) – còn thời gian nhận thêm` : "Hiện không có việc đang mở" });

    const busy = reasons.some(r => r.k === "time" && r.ok === false);
    const score = (similar.length ? 3 + Math.min(2, similar.length - 1) : approved.length ? 1 : 0) + (helped ? 2 : 0) + (busy ? -4 : 2) - openHours / 20;
    const fit = busy ? "busy" : similar.length || helped ? "good" : "limited";
    const label = { good: "Có cơ sở phù hợp", limited: "Cơ sở còn hạn chế", busy: "Có thể không đủ thời gian" }[fit];
    return { id: p.id, name: p.name, fit, label, reasons, similar, openHours, lateCount, score };
  }).sort((a, b) => b.score - a.score);
}
