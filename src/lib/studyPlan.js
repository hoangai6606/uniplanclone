// Xếp lịch ôn thi: rải đều n buổi từ hôm nay tới trước ngày thi một ngày (buổi cuối sát ngày thi nhất).
import { addDays, daysUntil, todayStr } from "./date.js";

export function planDates(examDate, n, today = todayStr()) {
  const d = daysUntil(examDate, today);
  const count = Math.min(n, Math.max(0, d));
  return Array.from({ length: count }, (_, i) => addDays(today, Math.round(((i + 1) * d) / count) - 1));
}
