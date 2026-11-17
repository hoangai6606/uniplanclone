// ONTA Admin – vai trò quản trị và ma trận quyền (đặc tả V4.0, mục V – Trung tâm 6).
// Ma trận này dùng chung cho giao diện, máy chủ (api/admin-users.js) và được phản chiếu trong firestore.rules.
// Giá trị ô: true = có · "limited" = có nhưng giới hạn · "aggregate" = chỉ số tổng hợp · "grant" = chỉ khi được cấp thêm · false = không.

export const ROLES = {
  super: { name: "Super Admin", desc: "Toàn quyền, cấp quyền cho admin khác (có kiểm soát)." },
  ops: { name: "Operations", desc: "Vận hành hằng ngày: gói dịch vụ, cấu hình, hỗ trợ." },
  support: { name: "Support", desc: "Xử lý ticket hỗ trợ, xem tài khoản ở mức cần thiết." },
  analyst: { name: "Analyst", desc: "Xem số liệu tổng hợp, không thao tác trên tài khoản." }
};
export const ROLE_IDS = Object.keys(ROLES);
/** Admin được thêm trước khi có vai trò (chưa có trường role) được coi là Operations – như quyền trước đây, trừ cấp quyền. */
export const DEFAULT_ROLE = "ops";

// [mã quyền, tên, super, ops, support, analyst]
export const MATRIX = [
  ["dashboard", "Xem dashboard", true, true, "limited", true],
  ["users", "Xem tài khoản", true, true, "limited", "aggregate"],
  ["disable", "Vô hiệu hoá / thu hồi phiên tài khoản", true, "grant", "grant", false],
  ["tickets", "Xử lý ticket hỗ trợ", true, true, true, false],
  ["revenue", "Xem doanh thu & thanh toán", true, "grant", false, "grant"],
  ["config", "Thay đổi cấu hình", true, "limited", false, false],
  ["grant", "Cấp quyền Admin", true, false, false, false],
  ["export", "Xuất dữ liệu cá nhân", true, "limited", "limited", "grant"]
];
export const CAPS = Object.fromEntries(MATRIX.map(([id, name]) => [id, name]));
/** Quyền có thể cấp thêm cho từng vai trò (ô "grant"). */
export const GRANTABLE = Object.fromEntries(ROLE_IDS.map((r, i) => [r, MATRIX.filter(row => row[2 + i] === "grant").map(row => row[0])]));

export const roleOf = adminDoc => (adminDoc && ROLES[adminDoc.role] ? adminDoc.role : DEFAULT_ROLE);

/** Ô ma trận của một vai trò. */
export function cell(role, cap) {
  const row = MATRIX.find(r => r[0] === cap);
  const i = ROLE_IDS.indexOf(role);
  return row && i >= 0 ? row[2 + i] : false;
}
/** Có được làm không (ô "grant" cần có trong grants). */
export function can(role, cap, grants = []) {
  const v = cell(role, cap);
  if (v === "grant") return (grants || []).includes(cap);
  return Boolean(v);
}
export const cellLabel = v => (v === true ? "Có" : v === "limited" ? "Giới hạn" : v === "aggregate" ? "Dữ liệu tổng hợp" : v === "grant" ? "Nếu được cấp" : "Không");

/**
 * Kiểm tra một thay đổi vai trò. Trả về "" nếu hợp lệ, hoặc lý do từ chối.
 * actor: { uid, role, owner } · target: { uid, role (hiện tại) | null, owner } · next: { role: id | "none", grants }
 */
export function checkRoleChange(actor, target, next) {
  if (!actor || !can(actor.role, "grant")) return "Chỉ Super Admin được cấp hoặc đổi quyền admin";
  if (!target?.uid) return "Thiếu tài khoản cần cấp quyền";
  if (target.owner) return "Không thể đổi quyền của chủ sở hữu ONTA";
  if (target.uid === actor.uid) return "Không thể tự đổi quyền của chính mình";
  if (next.role !== "none" && !ROLES[next.role]) return "Vai trò không hợp lệ";
  // Cấp / gỡ Super Admin là thao tác nhạy cảm nhất: chỉ chủ sở hữu ONTA được làm.
  if ((next.role === "super" || target.role === "super") && !actor.owner) return "Chỉ chủ sở hữu ONTA được cấp hoặc gỡ quyền Super Admin";
  const bad = (next.grants || []).filter(g => !(GRANTABLE[next.role] || []).includes(g));
  if (bad.length) return `Vai trò ${ROLES[next.role]?.name || next.role} không được cấp thêm: ${bad.join(", ")}`;
  return "";
}
