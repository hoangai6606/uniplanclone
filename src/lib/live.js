// ONTA Admin – Live Monitor: phiên đang hoạt động theo heartbeat (Firestore "presence/{sid}").
// Một phiên = một tab trình duyệt. Một tài khoản có thể có nhiều phiên (2 thiết bị → 2 phiên, 1 UID).
// Chỉ ghi khu vực, trang (đã bỏ mã nhóm / việc), chức năng, tên sự kiện gần nhất, thiết bị, trình duyệt, mã lỗi gần nhất.
// KHÔNG ghi nội dung người dùng đang gõ.

export const HEARTBEAT_MS = 60000;      // tab đang hiển thị gửi heartbeat mỗi 60 giây
export const ONLINE_MS = 150000;        // quá 2,5 phút không có heartbeat → hết trực tuyến
export const IDLE_STOP_MS = 15 * 60000; // không tương tác 15 phút → ngừng heartbeat (không giữ trực tuyến vô hạn)

export const AREAS = {
  education: "Education", work: "Work", family: "Family", pricing: "Bảng giá", checkout: "Thanh toán",
  auth: "Đăng ký / Đăng nhập", home: "Trang chủ", account: "Tài khoản", admin: "Admin", public: "Trang công khai"
};
export const AREA_ORDER = ["education", "work", "family", "pricing", "checkout", "auth", "home", "account", "public", "admin"];

const EDU = { "/projects": "Nhóm của tôi", "/projects/:id": "Trang nhóm", "/tasks": "Việc của tôi", "/docs": "Tài liệu", "/study": "Học tập", "/calendar": "Lịch & Deadline", "/rescue": "Cứu tiến độ", "/teacher": "Teacher View", "/": "Trang chính", "/app/education": "Trang chính" };

/** Khu vực từ đường dẫn đã làm sạch (vd "/projects/:id", "/app/work"). */
export function areaOf(path = "/", signedIn = false) {
  const p = String(path || "/").split("?")[0];
  if (p.startsWith("/admin")) return "admin";
  if (p.startsWith("/app/work") || p === "/work") return p === "/work" ? "public" : "work";
  if (p.startsWith("/app/family") || p === "/family") return p === "/family" ? "public" : "family";
  if (p === "/bang-gia") return "pricing";
  if (p.startsWith("/thanh-toan")) return "checkout";
  if (/^\/(auth|login|signup|dang-nhap|dang-ky)/.test(p)) return "auth";
  if (p === "/account") return "account";
  if (p === "/welcome") return "home";
  if (["/education", "/demo", "/huong-dan", "/chinh-sach-bao-mat"].includes(p) || p.startsWith("/f/")) return "public";
  if (p === "/" && !signedIn) return "home";
  return "education";
}

/** Chức năng (tên dễ đọc) từ đường dẫn + view (Work / Family dùng ?view=). */
export function featureOf(path = "/", view = "") {
  const p = String(path || "/").split("?")[0];
  const a = areaOf(p, true);
  if (a === "work") return `Work · ${view || "tổng quan"}`;
  if (a === "family") return `Family · ${view || "trang chính"}`;
  if (a === "education") return EDU[p] || p;
  return AREAS[a] || p;
}

export function deviceOf(width, touch) { return width < 768 ? "m" : width < 1100 && touch ? "t" : "d"; }
export const DEVICE = { m: "Điện thoại", t: "Máy tính bảng", d: "Máy tính" };

export function browserOf(ua = "") {
  if (/Zalo/i.test(ua)) return "Zalo";
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return "Facebook";
  if (/coc_coc|CocCoc/i.test(ua)) return "Cốc Cốc";
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\//.test(ua)) return "Opera";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Chrome\//.test(ua) || /CriOS/.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Khác";
}

/** Hệ điều hành (chỉ tên họ, không ghi phiên bản chi tiết). */
export function osOf(ua = "") {
  if (/Android/i.test(ua)) return "Android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  if (/Windows/i.test(ua)) return "Windows";
  if (/Mac OS X|Macintosh/i.test(ua)) return "macOS";
  if (/Linux/i.test(ua)) return "Linux";
  return "";
}

/** Trạng thái phiên: "active" | "stale" (không còn heartbeat) | "ended" (đã đóng tab / đăng xuất). */
export function stateOf(s, now = Date.now()) {
  if (s.state === "ended") return "ended";
  return now - Date.parse(s.lastAt) <= ONLINE_MS ? "active" : "stale";
}
export const STATE_LABEL = { active: "Đang hoạt động", stale: "Không còn heartbeat", ended: "Kết thúc" };

/**
 * Tổng hợp Live. sessions: bản ghi presence. exclude(uid) → true để loại (người nội bộ khi xem "Người dùng thực").
 * → { sessions, users, guests, withErr, byArea:[[area,n]], byFeature:[[f,n]], byPage:[[area,[[page,n]]]], rows }
 */
export function liveSummary(sessions, now = Date.now(), keep = () => true) {
  const rows = sessions.filter(keep).map(s => ({ ...s, status: stateOf(s, now), durMs: Math.max(0, Date.parse(s.lastAt) - Date.parse(s.startedAt || s.lastAt)) }))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
  const act = rows.filter(r => r.status === "active");
  const count = (list, key) => { const m = {}; list.forEach(x => { const k = key(x); m[k] = (m[k] || 0) + 1; }); return m; };
  const areaM = count(act, r => r.area || "home");
  const byArea = AREA_ORDER.filter(a => areaM[a]).map(a => [a, areaM[a]]);
  const byFeature = Object.entries(count(act, r => r.feature || featureOf(r.page, r.view))).sort((a, b) => b[1] - a[1]);
  const byPage = byArea.map(([a]) => [a, Object.entries(count(act.filter(r => (r.area || "home") === a), r => r.page || "/")).sort((x, y) => y[1] - x[1])]);
  return {
    sessions: act.length,
    users: new Set(act.filter(r => r.uid).map(r => r.uid)).size,
    guests: act.filter(r => !r.uid).length,
    withErr: act.filter(r => r.err && r.errAt && now - Date.parse(r.errAt) < 30 * 60000).length,
    byArea, byFeature, byPage, rows
  };
}

export const dur = ms => { const m = Math.round(ms / 60000); return m < 1 ? "< 1 phút" : m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ ${m % 60} phút`; };
