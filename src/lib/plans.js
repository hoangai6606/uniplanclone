// Gói dịch vụ ONTA (xem docs/GOI_DICH_VU.md).
// Gói gắn với từng nhóm / workspace qua một định danh chung billingWorkspaceId; mọi thành viên của nhóm dùng chung quyền.
// Dữ liệu ở billing/{billingWorkspaceId} – chỉ admin (sau này: máy chủ thanh toán) được ghi.
import { addDays, daysUntil, todayStr } from "./date.js";

// Chủ sở hữu ONTA: luôn là admin (theo UID, hoặc email đã xác minh). Phải khớp với isOwner() trong firestore.rules.
export const OWNER_UIDS = ["gmXrJXEAmchTTgce1PQILmLV4lN2"]; // lephuong7112006@gmail.com
export const OWNER_EMAILS = ["lephuong7112006@gmail.com"];
export const isOwnerEmail = email => OWNER_EMAILS.includes(String(email || "").toLowerCase());

export const TIERS = {
  free: { id: "free", name: "Free", rank: 0, price: 0, tagline: "Tôi tự làm, ONTA giúp quản lý." },
  plus: { id: "plus", name: "Plus", rank: 1, price: 29000, tagline: "Giảm thời gian học, sửa và làm bài." },
  pro: { id: "pro", name: "Pro", rank: 2, price: 79000, tagline: "Giảm thời gian tổng hợp, kiểm tra, sửa và bàn giao." }
};
export const tierOf = id => TIERS[id] || TIERS.free;

// Trạng thái công bố: dev = đang phát triển (sau đó mở thử nghiệm), soon = sắp có, live = đang hoạt động, hidden = chưa lên bảng bán hàng.
export const STATUS_LABEL = { live: "Đang hoạt động", dev: "Đang phát triển", soon: "Sắp có" };
export const FEATURES = [
  { id: "study_engine", tier: "plus", order: 1, status: "dev", name: "Study Engine", what: "Cả nhóm dùng chung tài liệu; mỗi người làm bài chẩn đoán, có sổ lỗi sai riêng và luyện lại theo điểm yếu – nối với lịch thi và Pomodoro." },
  { id: "requirement_checker", tier: "pro", order: 2, status: "dev", name: "Requirement Checker", what: "Tách đề bài/rubric thành checklist, đối chiếu với bài nộp của cả nhóm; thiếu sót thành việc bổ sung cho đúng người → nộp → nhóm trưởng duyệt → kiểm tra lại." },
  { id: "document_repair", tier: "plus", order: 3, status: "soon", name: "Document Repair", what: "Đánh dấu đoạn cần sửa, giải thích lý do, chấp nhận hoặc bỏ qua từng đề xuất, giữ lịch sử phiên bản." },
  { id: "library", tier: "plus", order: 4, status: "soon", name: "Thư viện cá nhân / nhóm", what: "Hỏi đáp trên tài liệu của bạn hoặc của nhóm, chỉ ra vị trí nguồn; nói rõ khi không tìm thấy bằng chứng." },
  { id: "project_studio", tier: "pro", order: 5, status: "soon", name: "Project Studio", what: "Tổng hợp các phần đã duyệt thành báo cáo và slide có thể chỉnh sửa, kèm danh sách vấn đề còn cần kiểm tra." },
  { id: "change_control", tier: "pro", order: 6, status: "hidden", name: "Change Control", what: "Khi nguồn thay đổi, đánh dấu các phần báo cáo/slide bị ảnh hưởng." }
];
export const publicFeatures = () => FEATURES.filter(f => f.status !== "hidden").sort((a, b) => a.order - b.order);

/** Định danh chung cho đối tượng được nâng cấp: nhóm học tập (Education) hoặc workspace (Work / Family). */
export const billingWorkspaceId = (kind, id) => `${kind === "project" ? "project" : "workspace"}_${id}`;

/** Gói đang có hiệu lực: Plus/Pro còn hiệu lực tới hết ngày `until`, sau đó về Free (không mất dữ liệu). */
export function effectivePlan(sub, today = todayStr()) {
  if ((sub?.tier === "plus" || sub?.tier === "pro") && sub.until && daysUntil(sub.until, today) >= 0) {
    return { tier: sub.tier, until: sub.until, daysLeft: daysUntil(sub.until, today) };
  }
  return { tier: "free", until: null, daysLeft: null, expired: sub?.tier === "plus" || sub?.tier === "pro" };
}

/** Quyền dùng tính năng: gói đủ hạng VÀ tính năng đã hoạt động. */
export function canUse(featureId, plan) {
  const f = FEATURES.find(x => x.id === featureId);
  return Boolean(f && f.status === "live" && tierOf(plan?.tier).rank >= tierOf(f.tier).rank);
}

/** Gia hạn: cùng hạng và còn hạn thì cộng tiếp từ ngày hết hạn; đổi hạng hoặc đã hết hạn thì tính từ hôm nay. */
export function extendUntil(sub, tier, days, today = todayStr()) {
  const cur = effectivePlan(sub, today);
  return cur.tier === tier ? addDays(cur.until, days) : addDays(today, days - 1);
}

/** Số liệu tổng quan cho trang quản trị. */
export function groupStats(groups, plans, today = todayStr()) {
  const eff = groups.map(g => effectivePlan(plans[g.bid], today));
  return {
    total: groups.length,
    plus: eff.filter(p => p.tier === "plus").length,
    pro: eff.filter(p => p.tier === "pro").length,
    expiring: eff.filter(p => p.tier !== "free" && p.daysLeft <= 7).length
  };
}

export const formatVnd = n => `${n.toLocaleString("vi-VN")}đ`;
