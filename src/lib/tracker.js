// Bộ ghi hành trình người dùng của ONTA (tự lưu vào Firestore "journey", không dùng dịch vụ bên thứ ba).
// Chỉ ghi: tên sự kiện, mã phiên ẩn danh, uid (nếu đã đăng nhập), thời điểm, trang (đã bỏ mã nhóm/việc), thiết bị, nguồn vào,
// nhãn nút (data-track), mã lỗi. KHÔNG ghi nội dung bài, tên nhóm, mật khẩu, token, email.
let sink = null;
let uid = "";
const queue = [];
const once = new Set();
const cut = (s, n) => String(s ?? "").slice(0, n);

function sid() {
  try {
    let s = sessionStorage.getItem("onta_sid");
    if (!s) { s = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); sessionStorage.setItem("onta_sid", s); }
    return s;
  } catch { return "nostore"; }
}
function source() {
  try {
    const q = new URLSearchParams(location.search || (location.hash.split("?")[1] || ""));
    const utm = q.get("utm_source"); if (utm) return cut(utm.toLowerCase(), 18);
    const r = document.referrer ? new URL(document.referrer).hostname : "";
    if (!r || r === location.hostname) return "direct";
    if (/google\./.test(r)) return "google";
    if (/facebook|fb\./.test(r)) return "facebook";
    if (/zalo/.test(r)) return "zalo";
    if (/tiktok/.test(r)) return "tiktok";
    if (/bing|coccoc|yahoo/.test(r)) return "search";
    return "other";
  } catch { return "direct"; }
}
const SRC = typeof window !== "undefined" ? source() : "direct";

/** Bỏ mã định danh khỏi đường dẫn: /projects/abc123?tab=x → /projects/:id */
export function cleanPath(p) {
  const path = String(p || "/").split("?")[0];
  return cut(path.split("/").map((seg, i) => (i > 1 && (/\d/.test(seg) || seg.length > 18) ? ":id" : seg)).join("/") || "/", 70);
}

function send(ev) {
  if (!sink) { if (queue.length < 50) queue.push(ev); return; }
  try { Promise.resolve(sink(ev)).catch(() => {}); } catch { /* không để lỗi ghi làm hỏng ứng dụng */ }
}

/** Ghi một sự kiện. opts: { meta, err, path, space, onceKey } */
export function track(e, opts = {}) {
  if (typeof window === "undefined") return;
  if (opts.onceKey) { const k = `${e}:${opts.onceKey}`; if (once.has(k)) return; once.add(k); }
  const ev = { e, sid: sid(), at: new Date().toISOString(), dev: window.innerWidth < 768 ? "m" : "d", src: SRC };
  if (uid) ev.uid = uid;
  const path = opts.path ?? (location.hash ? location.hash.slice(1) : "/");
  if (path) ev.path = cleanPath(path);
  if (opts.meta) ev.meta = cut(opts.meta, 70);
  if (opts.err) ev.err = cut(opts.err, 100);
  if (opts.space) ev.space = cut(opts.space, 10);
  send(ev);
}

export function setSink(fn) { sink = fn; while (queue.length) send(queue.shift()); }
export function setTrackedUser(id) { uid = id || ""; }

let installed = false;
/** Lắng nghe lỗi giao diện và nút có data-track (chỉ lấy nhãn do lập trình đặt, không lấy chữ người dùng nhập). */
export function installTracker() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  track("visit", { onceKey: sid() });
  window.addEventListener("error", e => track("js_error", { meta: e.message || "error", err: cut(`${(e.filename || "").split("/").pop()}:${e.lineno || 0}`, 60) }));
  window.addEventListener("unhandledrejection", e => track("js_error", { meta: (e.reason && (e.reason.code || e.reason.message)) || "promise" }));
  document.addEventListener("click", e => { const el = e.target.closest?.("[data-track]"); if (el) track("click", { meta: el.getAttribute("data-track") }); }, true);
}
