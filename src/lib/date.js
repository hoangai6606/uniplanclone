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

// Định dạng ngày theo Cài đặt hệ thống (Admin → Giao diện, SEO & ngôn ngữ). Mặc định dd/mm/yyyy.
let DATE_FMT = "dd/mm/yyyy";
export function setDateFormat(f) { if (["dd/mm/yyyy", "yyyy-mm-dd", "d/m/yyyy"].includes(f)) DATE_FMT = f; }
function fmtD(d) {
  const dd = String(d.getDate()).padStart(2, "0"), mm = String(d.getMonth() + 1).padStart(2, "0"), y = d.getFullYear();
  return DATE_FMT === "yyyy-mm-dd" ? `${y}-${mm}-${dd}` : DATE_FMT === "d/m/yyyy" ? `${d.getDate()}/${d.getMonth() + 1}/${y}` : `${dd}/${mm}/${y}`;
}

export function formatDate(str) {
  if (!str) return "Chưa có ngày";
  return fmtD(parseDate(str));
}

export function formatShort(str) {
  if (!str) return "—";
  const [, m, d] = str.slice(0, 10).split("-");
  return `${d}/${m}`;
}

export function formatDateTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")} ${fmtD(d)}`;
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
