// Cổng vào nhóm: biết mã mời KHÔNG đủ để xem tài liệu.
// - Mặc định "approve": nhập mã chỉ gửi yêu cầu, nhóm trưởng đồng ý mới thành thành viên.
// - "open": ai có mã vào ngay (nhóm trưởng tự chọn).
// - locked: không nhận thêm ai, kể cả có mã.
// Luật máy chủ (firestore.rules) kiểm tra đúng các điều này; file này dùng cho bản demo, giao diện và test.

export const joinModeOf = p => (p?.joinMode === "open" ? "open" : "approve");
export const isLocked = p => Boolean(p?.locked);

/** Kết quả khi `uid` nhập mã `invite` ({ projectId, role }) của nhóm `p`. */
export function decideJoin(p, uid, invite, existingRequest) {
  if (!p || !invite || invite.projectId !== p.id) return { kind: "error", msg: "Mã nhóm không đúng hoặc đã được đổi." };
  if (p.dissolvedAt) return { kind: "error", msg: "Nhóm này đã giải tán." };
  if ((p.memberIds || []).includes(uid)) return { kind: "error", msg: `Bạn đã ở trong "${p.name}".` };
  if (isLocked(p)) return { kind: "error", msg: "Nhóm đang khoá, không nhận thêm thành viên. Hãy nhắn nhóm trưởng mở khoá." };
  if (joinModeOf(p) === "open") return { kind: "member", role: invite.role };
  if (existingRequest) return { kind: "error", msg: "Bạn đã gửi yêu cầu vào nhóm này, đang chờ nhóm trưởng duyệt." };
  return { kind: "request", role: invite.role };
}

export const JOIN_ERR = {
  denied: "Không gửi được yêu cầu. Nhóm có thể đang khoá, bạn đã ở trong nhóm, hoặc đã gửi yêu cầu trước đó."
};

// Yêu cầu đang chờ của chính mình (lưu trên trình duyệt để hiện “Đang chờ duyệt”)
const key = uid => `onta_join_pending_${uid}`;
export function myPending(uid) {
  try { return JSON.parse(localStorage.getItem(key(uid)) || "[]"); } catch { return []; }
}
export function savePending(uid, list) {
  try { localStorage.setItem(key(uid), JSON.stringify(list.slice(-10))); } catch { /* bỏ qua */ }
  try { window.dispatchEvent(new Event("onta-join-pending")); } catch { /* ngoài trình duyệt */ }
}
