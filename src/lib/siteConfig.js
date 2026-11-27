// Cài đặt hệ thống ONTA (Admin V5.0 – mục VII). Lưu ở config/app (ai cũng đọc – KHÔNG chứa bí mật; chỉ Super Admin / Operations ghi).
// Mỗi thay đổi: kiểm tra → lưu → ghi Audit Log kèm lý do và giá trị trước / sau. Khoá bí mật (service account, API secret)
// chỉ nằm ở biến môi trường máy chủ Vercel, giao diện chỉ hiện "đã cấu hình / chưa cấu hình".

export const SETTINGS_DEFAULTS = {
  brand: { name: "ONTA", tagline: "Một tài khoản cho việc học, việc làm và việc nhà.", logoUrl: "", faviconUrl: "", supportEmail: "", hotline: "", facebook: "", zalo: "", address: "", footer: "© 2026 ONTA · Dự án nhóm sinh viên", color: "", bannerText: "" },
  seo: { title: "ONTA – Mọi kế hoạch, một nơi duy nhất", description: "Lập kế hoạch học nhóm, công việc và việc nhà trong một tài khoản.", ogImage: "", sitemap: true },
  locale: { lang: "vi", tz: "Asia/Ho_Chi_Minh", dateFormat: "dd/mm/yyyy" },
  signup: { open: true, education: true, work: true, family: true, methods: ["email"] },
  auth: { sendVerify: false, idleDays: 0 },
  notify: { email: true, push: true, banner: true, zalo: true, zaloBot: "Bot ONTA Nhắc Việc", zaloLink: "" },
  maintenance: { on: false, message: "", blockSignup: false, until: "" },
  data: { tracking: true, retentionDays: 180, excludeInternalDefault: true },
  security: { adminIdleMinutes: 0 },
  flags: {}
};

/** Cờ tính năng – mỗi cờ được nối vào mã thật (xem `where`). */
export const FLAGS = [
  { id: "feedback", name: "Nút Góp ý / báo lỗi", where: "Menu ? trong ứng dụng" },
  { id: "checkout", name: "Thanh toán trực tuyến (mã QR)", where: "Nút Nâng cấp ở Bảng giá và trang Thanh toán" },
  { id: "ask_onta", name: "Hỏi ONTA trong Tài liệu chung", where: "Tài liệu chung của nhóm có gói" },
  { id: "space_work", name: "Không gian Work cho người mới", where: "Trang giới thiệu và đăng ký Work" },
  { id: "space_family", name: "Không gian Family cho người mới", where: "Trang giới thiệu và đăng ký Family" }
];
export const FLAG_SCOPES = [["all", "Bật cho mọi người"], ["percent", "Phát hành dần theo % người dùng"], ["admins", "Chỉ quản trị viên (thử nghiệm nội bộ)"], ["off", "Tắt cho mọi người"]];

/** Ổn định theo UID: cùng một người luôn rơi vào cùng nhóm phát hành. */
export function bucketOf(uid = "") { let h = 0; for (const c of String(uid)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 100; }
/** Cờ có bật cho người này không. Cờ chưa cấu hình = bật (giữ hành vi hiện tại). */
export function flagOn(cfg, id, { uid = "", isAdmin = false } = {}) {
  const f = cfg?.flags?.[id];
  if (!f || !f.scope || f.scope === "all") return true;
  if (f.scope === "off") return false;
  if (f.scope === "admins") return Boolean(isAdmin);
  if (f.scope === "percent") return Boolean(isAdmin) || (uid ? bucketOf(uid) < Number(f.pct || 0) : false);
  return true;
}

export const SETTINGS_SECTIONS = [
  { id: "brand", name: "Thông tin & thương hiệu", groups: ["brand"] },
  { id: "seo", name: "Giao diện, SEO & ngôn ngữ", groups: ["seo", "locale"] },
  { id: "auth", name: "Xác thực & tích hợp", groups: ["signup", "auth", "notify"] },
  { id: "plans", name: "Tính năng, gói & giới hạn", groups: ["flags"] },
  { id: "ops", name: "Bảo trì & cấu hình vận hành", groups: ["maintenance", "data", "security"] }
];

const plain = v => v && typeof v === "object" && !Array.isArray(v);
/** Gộp cấu hình đã lưu lên mặc định. */
export function withDefaults(cfg = {}) {
  const out = {};
  for (const [k, d] of Object.entries(SETTINGS_DEFAULTS)) out[k] = plain(d) ? { ...d, ...(plain(cfg?.[k]) ? cfg[k] : {}) } : cfg?.[k] ?? d;
  // Bản cũ lưu email hỗ trợ ở config/app.supportEmail
  if (!out.brand.supportEmail && cfg?.supportEmail) out.brand.supportEmail = cfg.supportEmail;
  return { ...cfg, ...out };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URLISH = /^(https?:\/\/|\/|data:image\/)/;
/** Kiểm tra trước khi lưu – trả về danh sách lỗi (rỗng = hợp lệ). */
export function validateSettings(group, v = {}) {
  const e = [];
  const len = (x, label, max) => { if (String(x || "").length > max) e.push(`${label} dài quá ${max} ký tự`); };
  if (group === "brand") {
    if (!String(v.name || "").trim()) e.push("Tên nền tảng không được để trống");
    len(v.name, "Tên nền tảng", 40); len(v.tagline, "Khẩu hiệu", 120); len(v.footer, "Chân trang", 160); len(v.bannerText, "Banner", 160);
    if (v.supportEmail && !EMAIL.test(v.supportEmail)) e.push("Email hỗ trợ không hợp lệ");
    if (v.hotline && !/^[0-9 +().-]{6,20}$/.test(v.hotline)) e.push("Hotline chỉ gồm số và + ( ) - .");
    for (const [k, label] of [["logoUrl", "Logo"], ["faviconUrl", "Favicon"]]) if (v[k] && !URLISH.test(v[k])) e.push(`${label}: đường dẫn ảnh không hợp lệ`);
    for (const [k, label] of [["facebook", "Facebook"], ["zalo", "Zalo"]]) if (v[k] && !/^https?:\/\//.test(v[k])) e.push(`${label}: cần link bắt đầu bằng https://`);
    if (v.color && !/^#[0-9a-fA-F]{6}$/.test(v.color)) e.push("Màu thương hiệu phải có dạng #RRGGBB");
  }
  if (group === "notify") { len(v.zaloBot, "Tên bot Zalo", 60); if (v.zaloLink && !v.zaloLink.startsWith("https://")) e.push("Link bot Zalo: cần link bắt đầu bằng https://"); }
  if (group === "seo") { if (!String(v.title || "").trim()) e.push("Meta title không được để trống"); len(v.title, "Meta title", 70); len(v.description, "Meta description", 170); if (v.ogImage && !URLISH.test(v.ogImage)) e.push("Ảnh Open Graph không hợp lệ"); }
  if (group === "locale") { if (!["dd/mm/yyyy", "yyyy-mm-dd", "d/m/yyyy"].includes(v.dateFormat)) e.push("Định dạng ngày không hỗ trợ"); }
  if (group === "signup") { if (!v.education && !v.work && !v.family && v.open) e.push("Đang mở đăng ký nhưng không có không gian nào nhận người mới"); }
  if (group === "auth") { if (v.idleDays && (v.idleDays < 1 || v.idleDays > 365)) e.push("Số ngày tự đăng xuất phải từ 1 đến 365 (0 = tắt)"); }
  if (group === "maintenance") { if (v.on && !String(v.message || "").trim()) e.push("Bật bảo trì cần có nội dung thông báo"); len(v.message, "Thông báo bảo trì", 200); if (v.until && Number.isNaN(Date.parse(v.until))) e.push("Thời điểm kết thúc bảo trì không hợp lệ"); }
  if (group === "data") { if (!(v.retentionDays >= 30 && v.retentionDays <= 400)) e.push("Thời hạn phân tích phải từ 30 đến 400 ngày"); }
  if (group === "security") { if (v.adminIdleMinutes && (v.adminIdleMinutes < 5 || v.adminIdleMinutes > 480)) e.push("Tự khoá Admin phải từ 5 đến 480 phút (0 = tắt)"); }
  if (group === "flags") for (const [id, f] of Object.entries(v || {})) { if (!FLAGS.some(x => x.id === id)) e.push(`Cờ không tồn tại: ${id}`); if (f.scope === "percent" && !(f.pct >= 1 && f.pct <= 99)) e.push(`${FLAGS.find(x => x.id === id)?.name || id}: % phát hành phải từ 1 đến 99`); }
  return e;
}

/** Danh sách thay đổi giá trị (cho Audit Log: trước → sau). */
export function changesOf(before = {}, after = {}, prefix = "") {
  const out = [];
  const keys = [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])];
  for (const k of keys) {
    const a = before?.[k], b = after?.[k], path = prefix ? `${prefix}.${k}` : k;
    if (plain(a) || plain(b)) out.push(...changesOf(plain(a) ? a : {}, plain(b) ? b : {}, path));
    else if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ path, from: short(a), to: short(b) });
  }
  return out;
}
const short = v => { if (v === undefined || v === null || v === "") return "(trống)"; const s = typeof v === "string" ? v : JSON.stringify(v); return s.startsWith("data:") ? "(ảnh tải lên)" : s.length > 80 ? `${s.slice(0, 77)}…` : s; };

/** Ngày theo định dạng đã chọn. */
export function fmtDate(d, format = "dd/mm/yyyy") {
  const dd = String(d.getDate()).padStart(2, "0"), mm = String(d.getMonth() + 1).padStart(2, "0"), y = d.getFullYear();
  if (format === "yyyy-mm-dd") return `${y}-${mm}-${dd}`;
  if (format === "d/m/yyyy") return `${d.getDate()}/${d.getMonth() + 1}/${y}`;
  return `${dd}/${mm}/${y}`;
}

/** Sitemap các trang công khai (tải về từ Admin). */
export const PUBLIC_ROUTES = ["/", "/education", "/work", "/family", "/bang-gia", "/gioi-thieu", "/tro-giup", "/huong-dan", "/dieu-khoan", "/chinh-sach-bao-mat"];
export function sitemapXml(base = "https://onta-app.vercel.app", today = new Date().toISOString().slice(0, 10)) {
  const urls = PUBLIC_ROUTES.map(r => `  <url><loc>${base}/#${r}</loc><lastmod>${today}</lastmod></url>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
