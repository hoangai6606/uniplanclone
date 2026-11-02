// Gói dịch vụ của ONTA. Gói được lưu ở subscriptions/{uid} – chỉ admin (sau này: máy chủ thanh toán) được ghi.
import { addDays, daysUntil, todayStr } from "./date.js";

// Chủ sở hữu ONTA: luôn là admin (theo UID, hoặc email đã xác minh). Phải khớp với isOwner() trong firestore.rules.
export const OWNER_UIDS = ["gmXrJXEAmchTTgce1PQILmLV4lN2"]; // lephuong7112006@gmail.com
export const OWNER_EMAILS = ["lephuong7112006@gmail.com"];
export const isOwnerEmail = email => OWNER_EMAILS.includes(String(email || "").toLowerCase());

export const PLANS = {
  free: { id: "free", name: "Free", color: "#64748b" },
  pro: { id: "pro", name: "Pro", color: "#7c3aed" }
};

/** Gói đang có hiệu lực: Pro chỉ còn hiệu lực tới hết ngày `until`. */
export function effectivePlan(sub, today = todayStr()) {
  if (sub?.tier === "pro" && sub.until && daysUntil(sub.until, today) >= 0) {
    return { tier: "pro", until: sub.until, daysLeft: daysUntil(sub.until, today) };
  }
  return { tier: "free", until: null, daysLeft: null, expired: sub?.tier === "pro" };
}

/** Gia hạn Pro: cộng tiếp từ ngày hết hạn nếu còn hạn, nếu không thì tính từ hôm nay. */
export function extendUntil(sub, days, today = todayStr()) {
  const cur = effectivePlan(sub, today);
  return addDays(cur.tier === "pro" ? cur.until : today, cur.tier === "pro" ? days : days - 1);
}

/** Số liệu tổng quan cho trang quản trị. */
export function adminStats(users, subs, today = todayStr()) {
  const pro = users.filter(u => effectivePlan(subs[u.id], today).tier === "pro");
  return {
    total: users.length,
    newWeek: users.filter(u => u.createdAt && daysUntil(u.createdAt.slice(0, 10), today) >= -6).length,
    pro: pro.length,
    expiring: pro.filter(u => effectivePlan(subs[u.id], today).daysLeft <= 7).length
  };
}
