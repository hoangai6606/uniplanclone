// Quyền theo hai tầng: ONTA Plus gắn với tài khoản (Knowledge Bridge) và ONTA Pro gắn với dự án
// (thanh toán một lần cho trọn môn). Xem docs/TRIEN_KHAI_F14_F19.md.
import { addDays, daysBetween, todayStr } from "./date.js";
import { untilMsOf } from "./plans.js";

export const PRO_SEAT_CAP = 8;
export const PRO_TERM_DAYS = 150;
export const PRO_TERM_PRICE = 199000;
export const PRO_MONTHLY_PRICE = 79000;
export const PLUS_MONTHLY_PRICE = 29000;

export const RENEWAL = {
  autoRenew: false,
  text: "Thanh toán một lần cho trọn môn. Hết hạn không tự động trừ tiền, dự án về gói Free và dữ liệu vẫn còn."
};

/** Gói Pro một lần: không chu kỳ, không tự gia hạn, có trần thành viên. */
export function proUnlock({ today = todayStr(), days = PRO_TERM_DAYS, seats = PRO_SEAT_CAP, price = PRO_TERM_PRICE, by = "", detail = "" } = {}) {
  const term = Math.max(1, Math.round(Number(days) || PRO_TERM_DAYS));
  const until = addDays(today, term - 1);
  return {
    tier: "pro",
    until,
    untilMs: untilMsOf(until),
    kind: "project",
    oneTime: true,
    termDays: term,
    seats: Math.max(1, Math.round(Number(seats) || PRO_SEAT_CAP)),
    price: Number(price) || PRO_TERM_PRICE,
    purchasedAt: today,
    source: "admin_one_time",
    updatedBy: by,
    detail
  };
}

/** Số chỗ đã dùng / còn lại của một dự án. */
export function seatStatus(memberIds = [], cap = PRO_SEAT_CAP) {
  const used = (memberIds || []).filter(Boolean).length;
  const limit = Math.max(1, Number(cap) || PRO_SEAT_CAP);
  return { used, cap: limit, left: Math.max(0, limit - used), full: used >= limit };
}

/** Có được thêm thành viên không (dùng trước khi mời; rules chặn lần cuối). */
export function canAddMember(memberIds = [], cap = PRO_SEAT_CAP) {
  return !seatStatus(memberIds, cap).full;
}

/** Giá chia đầu người của gói một lần – chỉ để hiển thị, không phải giá bán lẻ. */
export function perMemberPrice(price = PRO_TERM_PRICE, seats = PRO_SEAT_CAP) {
  const n = Math.max(1, Math.round(Number(seats) || 1));
  return Math.ceil((Number(price) || 0) / n);
}

/** Tóm tắt gói một lần còn hiệu lực hay đã hết, để hiển thị trong admin và trang nhóm. */
export function unlockSummary(sub, today = todayStr()) {
  if (!sub || (sub.tier !== "pro" && sub.tier !== "plus")) {
    return { active: false, tier: "free", left: 0, oneTime: Boolean(sub?.oneTime), seats: sub?.seats || null };
  }
  const left = sub.until ? daysBetween(today, sub.until) : 0;
  return {
    active: left >= 0,
    tier: sub.tier,
    left,
    oneTime: Boolean(sub.oneTime),
    seats: sub.seats || null,
    termDays: sub.termDays || null,
    price: sub.price || null
  };
}

/** 150 ngày kể từ hôm nay, dùng cho nút cấp nhanh trong admin. */
export const proTermEnd = (today = todayStr(), days = PRO_TERM_DAYS) => addDays(today, days - 1);
