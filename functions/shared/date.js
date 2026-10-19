// Tiện ích ngày tháng. Ngày được lưu dạng chuỗi "YYYY-MM-DD" theo giờ địa phương.

export function toDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function todayStr() {
  return toDateStr(new Date());
}

export function parseDate(str) {
  return new Date(`${str}T00:00:00`);
}

export function addDays(str, n) {
  const d = parseDate(str);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

/** Số ngày từ `today` tới `str` (âm = đã qua). */
export function daysBetween(today, str) {
  if (!str) return Infinity;
  return Math.round((parseDate(str) - parseDate(today)) / 86400000);
}

export function daysUntil(str, today = todayStr()) {
  return daysBetween(today, str);
}

export function formatDate(str) {
  if (!str) return "Chưa có ngày";
  return parseDate(str).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export function formatShort(str) {
  if (!str) return "—";
  return parseDate(str).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

export function formatDateTime(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" });
}

export function dueLabel(str, today = todayStr()) {
  const d = daysBetween(today, str);
  if (!isFinite(d)) return "Chưa có hạn";
  if (d < 0) return `Quá ${-d} ngày`;
  if (d === 0) return "Hôm nay";
  if (d === 1) return "Ngày mai";
  return `Còn ${d} ngày`;
}

/** Ngày nằm giữa hai mốc (dùng gợi ý mốc bàn giao nháp). */
export function midpoint(fromStr, toStr) {
  const span = daysBetween(fromStr, toStr);
  if (!isFinite(span) || span <= 1) return fromStr;
  return addDays(fromStr, Math.floor(span / 2));
}
