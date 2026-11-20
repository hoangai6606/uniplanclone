// Bộ ghi hành trình người dùng của ONTA (tự lưu vào Firestore "journey", không dùng dịch vụ bên thứ ba).
// Chỉ ghi: tên sự kiện, mã phiên ẩn danh, uid (nếu đã đăng nhập), thời điểm, trang (đã bỏ mã nhóm/việc), thiết bị, nguồn vào,
// nhãn nút (data-track), mã lỗi. KHÔNG ghi nội dung bài, tên nhóm, mật khẩu, token, email.
import { areaOf, featureOf, deviceOf, browserOf, osOf, HEARTBEAT_MS, IDLE_STOP_MS } from "./live.js";

/* global __APP_VERSION__ */
export const APP_VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "dev";
/**
 * Môi trường phát sinh sự kiện (Admin V5.0 – quản trị đa môi trường): prod = onta-app.vercel.app, dev = máy lập trình,
 * stg = mọi tên miền khác (bản preview của Vercel…). Số liệu Production KHÔNG cộng sự kiện stg / dev.
 */
export function envOf(host = "") { return host === "onta-app.vercel.app" ? "prod" : /^(localhost|127.|0.0.0.0|192.168.|10.)/.test(host) ? "dev" : "stg"; }
export const ENV = typeof location !== "undefined" ? envOf(location.hostname) : "dev";
// Admin → Cài đặt → Bảo trì & cấu hình vận hành → "Ghi nhận hành vi người dùng": tắt thì chỉ còn ghi lỗi kỹ thuật
let trackingOn = true;
export function setTrackingEnabled(on) { trackingOn = on !== false; }
let sink = null;
let presenceSink = null;
let uid = "";
const queue = [];
const once = new Set();
const cut = (s, n) => String(s ?? "").slice(0, n);

function newSid() {
  const s = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  try { sessionStorage.setItem("onta_sid", s); } catch { /* bỏ qua */ }
  return s;
}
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
  if (!trackingOn && !/error/.test(e)) return;
  if (opts.onceKey) { const k = `${e}:${opts.onceKey}`; if (once.has(k)) return; once.add(k); }
  const ev = { e, sid: sid(), at: new Date().toISOString(), dev: devNow(), src: SRC, v: APP_VERSION, env: ENV };
  if (uid) ev.uid = uid;
  const path = opts.path ?? (location.hash ? location.hash.slice(1) : "/");
  if (path) ev.path = cleanPath(path);
  if (opts.meta) ev.meta = cut(opts.meta, 70);
  if (opts.err) ev.err = cut(opts.err, 100);
  if (opts.space) ev.space = cut(opts.space, 10);
  send(ev);
  touch(ev);
}

// ---------- Live Monitor: heartbeat phiên (presence/{sid}) ----------
const devNow = () => deviceOf(window.innerWidth, "ontouchstart" in window || navigator.maxTouchPoints > 0);
let pres = null, lastWrite = 0, lastInput = Date.now(), pending = null;
const viewNow = () => { try { const v = new URLSearchParams(location.hash.split("?")[1] || "").get("view") || ""; return /^[a-z0-9_-]{1,20}$/i.test(v) ? v : ""; } catch { return ""; } };
function writePresence(force = false) {
  if (!presenceSink || !pres || !trackingOn) return;
  const now = Date.now();
  if (!force && now - lastWrite < 20000) { if (!pending) pending = setTimeout(() => { pending = null; writePresence(true); }, 20000 - (now - lastWrite)); return; }
  clearTimeout(pending); pending = null;
  lastWrite = now;
  const doc = { ...pres, lastAt: new Date(now).toISOString() };
  if (!doc.uid) delete doc.uid;
  if (!doc.err) { delete doc.err; delete doc.errAt; }
  if (!doc.view) delete doc.view;
  try { Promise.resolve(presenceSink(doc)).catch(() => {}); } catch { /* không để lỗi ghi làm hỏng ứng dụng */ }
}
function touch(ev) {
  if (!presenceSink) return;
  const path = ev.path || "/";
  const view = viewNow();
  const area = areaOf(path, Boolean(uid));
  const moved = !pres || pres.page !== path || pres.area !== area || pres.view !== view || pres.sid !== ev.sid;
  if (!pres || pres.sid !== ev.sid) pres = { sid: ev.sid, startedAt: ev.at, state: "active" };
  Object.assign(pres, { env: ENV, uid, area, page: path, view, feature: cut(featureOf(path, view), 40), lastEvent: cut(ev.e === "click" && ev.meta ? `click:${ev.meta}` : ev.e, 60), dev: ev.dev, br: browserOf(navigator.userAgent), os: osOf(navigator.userAgent), state: "active" });
  if (/error|fail/.test(ev.e) && !String(ev.err || "").startsWith("ext:")) { pres.err = cut(ev.err || ev.meta || ev.e, 60); pres.errAt = ev.at; }
  writePresence(moved || /error|fail|login_ok|logout/.test(ev.e));
}
export function setPresenceSink(fn) { presenceSink = fn; }
function installPresence() {
  const wake = () => { const idle = Date.now() - lastInput > IDLE_STOP_MS; lastInput = Date.now(); if (idle && document.visibilityState === "visible") writePresence(true); };
  ["pointerdown", "keydown", "scroll", "touchstart"].forEach(t => window.addEventListener(t, wake, { passive: true, capture: true }));
  // Chỉ gửi heartbeat khi tab đang hiển thị và có tương tác trong 15 phút: đóng tab / bỏ máy → tự hết trực tuyến sau 2,5 phút.
  setInterval(() => { if (document.visibilityState === "visible" && Date.now() - lastInput < IDLE_STOP_MS) writePresence(true); }, HEARTBEAT_MS);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { lastInput = Date.now(); writePresence(true); } });
  window.addEventListener("pagehide", () => { if (pres) { pres.state = "ended"; writePresence(true); } });
}

export function setSink(fn) { sink = fn; while (queue.length) send(queue.shift()); }
export function setTrackedUser(id) {
  const next = id || "";
  // Đăng xuất / đổi tài khoản → phiên mới (phiên cũ thuộc người trước, không ghi đè)
  if (uid && next !== uid) { if (pres) { pres.state = "ended"; writePresence(true); } pres = null; newSid(); }
  uid = next;
  // Vừa đăng nhập trong cùng phiên → gắn tài khoản cho phiên ngay (không chờ sự kiện kế tiếp)
  if (uid && pres && !pres.uid) { pres.uid = uid; pres.area = areaOf(pres.page, true); pres.feature = cut(featureOf(pres.page, pres.view), 40); writePresence(true); }
  // Gắn phiên với tài khoản: các sự kiện ghi trước khi biết người dùng (vào web, mở trang) được Admin tính cho đúng người.
  // Thiếu sự kiện này thì người chỉ xem trang sẽ hiện như "đã đăng nhập nhưng không có hoạt động nào".
  if (uid && typeof window !== "undefined") track("identify", { onceKey: `${sid()}:${uid}` });
}

let installed = false;
/** Lắng nghe lỗi giao diện và nút có data-track (chỉ lấy nhãn do lập trình đặt, không lấy chữ người dùng nhập). */
export function installTracker() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  installPresence();
  track("visit", { onceKey: sid() });
  // Lỗi từ tệp không thuộc ONTA (mã do trình duyệt trong Zalo / Facebook… chèn vào) → đánh dấu "ext:" để Admin tách khỏi lỗi của ONTA
  // Lỗi đã biết do trình duyệt trong Zalo / Facebook… tự chèn mã (vd "zaloJSV2 is not defined"): bỏ qua, không phải lỗi ONTA
  const IGNORE = /zaloJSV2|ZaloJavaScriptInterface|zaloNative|__gCrWeb|webkit\.messageHandlers|ReactNativeWebView|_AutofillCallbackHandler|instantSearchSDKJSBridgeClearHighlight/i;
  window.addEventListener("error", e => { if (IGNORE.test(String(e.message || ""))) return; const f = e.filename || ""; const ext = !f || !f.startsWith(location.origin); track("js_error", { meta: e.message || "error", err: cut(`${ext ? "ext:" : ""}${f.split("/").pop() || "inline"}:${e.lineno || 0}`, 60) }); });
  window.addEventListener("unhandledrejection", e => track("js_error", { meta: (e.reason && (e.reason.code || e.reason.message)) || "promise" }));
  document.addEventListener("click", e => { const el = e.target.closest?.("[data-track]"); if (el) track("click", { meta: el.getAttribute("data-track") }); }, true);
}
