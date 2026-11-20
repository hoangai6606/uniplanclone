// ONTA Admin V4.0 – giai đoạn 4: Trung tâm lỗi & phiên bản.
// Gom lỗi từ sự kiện trình duyệt (js_error, fs_error, login_fail, signup_fail, group_fail) thành từng "lỗi" có mã ổn định,
// tính phiên bị ảnh hưởng, phiên bản phát sinh, ưu tiên; so sánh lỗi giữa các phiên bản (trước / sau mỗi lần triển khai).

const DAY = 86400000;
export const ERROR_EVENTS = ["js_error", "fs_error", "login_fail", "signup_fail", "group_fail"];
export const KIND_LABEL = { js_error: "Giao diện (JavaScript)", fs_error: "Lưu dữ liệu / quyền", login_fail: "Đăng nhập", signup_fail: "Đăng ký", group_fail: "Tạo / vào nhóm" };
export const STATUS = { new: "Mới", investigating: "Đang điều tra", fixing: "Đang sửa", fixed: "Đã sửa", ignored: "Bỏ qua (không phải lỗi)" };
export const PRIORITY = { P1: "P1 – Khẩn cấp", P2: "P2 – Cao", P3: "P3 – Thường" };

/**
 * Lỗi "Ngoài ONTA": do trình duyệt trong ứng dụng (Zalo, Facebook, Instagram, TikTok…) hoặc tiện ích tự chèn mã vào trang rồi lỗi.
 * Mã ONTA không gọi các hàm này. Vẫn lưu để theo dõi nhưng không tính là lỗi của ONTA (không P1/P2, không cảnh báo, không vào tỷ lệ lỗi bản phát hành).
 */
const EXT_MSG = /zaloJSV2|ZaloJavaScriptInterface|zaloNative|__gCrWeb|webkit.messageHandlers|ReactNativeWebView|FB_IAB|_AutofillCallbackHandler|instantSearchSDKJSBridgeClearHighlight|ucbrowser|^Script error.?$/i;
export function isExternalError(e) {
  if (e.e !== "js_error") return false;
  return String(e.err || "").startsWith("ext:") || EXT_MSG.test(String(e.meta || ""));
}

/** Mã lỗi ổn định từ loại + thông điệp + vị trí (bỏ số dòng / mã động để cùng một lỗi không tách thành nhiều mã). */
export function errorKey(e) {
  const msg = String(e.e === "js_error" ? e.meta || "" : e.err || e.meta || "").replace(/\d{3,}/g, "#").slice(0, 80);
  const where = e.e === "js_error" ? String(e.err || "").replace(/-[A-Za-z0-9_]{6,}\.js/, ".js") : "";
  return `${e.e}|${msg}|${where}`;
}
export function errorId(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  return `ERR-${(h >>> 0).toString(36).toUpperCase().padStart(6, "0").slice(-6)}`;
}

/** Gom lỗi. → [{ id, key, kind, message, where, first, last, count, count24, sessions, sessions24, users, versions, firstVersion, lastVersion, sample, auto }] */
export function groupErrors(journey, now = Date.now()) {
  const m = new Map();
  for (const e of journey) {
    if (!ERROR_EVENTS.includes(e.e)) continue;
    const key = errorKey(e);
    let g = m.get(key);
    if (!g) { g = { id: errorId(key), key, kind: e.e, message: e.e === "js_error" ? e.meta || "(không có thông điệp)" : e.err || e.meta || "(không rõ mã)", where: e.e === "js_error" ? e.err || "" : e.path || "", first: e.at, last: e.at, count: 0, count24: 0, sids: new Set(), sids24: new Set(), uids: new Set(), versions: {}, sample: e }; m.set(key, g); }
    g.count++; g.sids.add(e.sid); if (e.uid) g.uids.add(e.uid);
    if (Date.parse(e.at) > now - DAY) { g.count24++; g.sids24.add(e.sid); }
    if (e.at < g.first) g.first = e.at;
    if (e.at > g.last) { g.last = e.at; g.sample = e; }
    const v = e.v || "chưa gắn";
    g.versions[v] = (g.versions[v] || 0) + 1;
  }
  return [...m.values()].map(g => {
    const vs = Object.keys(g.versions).filter(v => v !== "chưa gắn").sort();
    const auth = g.kind === "login_fail" || g.kind === "signup_fail";
    // Lỗi đăng nhập "sai mật khẩu" là hành vi người dùng, không phải lỗi hệ thống → ưu tiên thấp trừ khi tăng đột biến
    const userErr = auth && /wrong-password|invalid-credential|user-not-found|email-already|weak-password|invalid-email/i.test(g.message);
    const external = g.kind === "js_error" && (String(g.where).startsWith("ext:") || EXT_MSG.test(g.message));
    const auto = external ? "P3" : g.sids24.size >= 5 && !userErr ? "P1" : g.sids24.size >= 2 || (g.sids.size >= 5 && !userErr) ? "P2" : "P3";
    return { id: g.id, key: g.key, kind: g.kind, message: g.message, where: g.where, first: g.first, last: g.last, count: g.count, count24: g.count24, sessions: g.sids.size, sessions24: g.sids24.size, users: g.uids.size, versions: g.versions, firstVersion: vs[0] || "", lastVersion: vs[vs.length - 1] || "", userErr, external, sample: g.sample, auto };
  }).sort((a, b) => b.sessions24 - a.sessions24 || b.last.localeCompare(a.last));
}

/**
 * Thống kê theo phiên bản: phiên, phiên gặp lỗi, tỷ lệ; so sánh bản mới nhất với bản trước.
 * → { versions: [{ v, first, last, sessions, errSessions, errors, rate }], latest, prev, diff: { added, increased, decreased, gone } }
 */
export function versionStats(journey, groups) {
  const by = {};
  for (const e of journey) {
    if (!e.v) continue;
    const r = (by[e.v] ||= { v: e.v, first: e.at, last: e.at, sids: new Set(), errSids: new Set(), errors: 0 });
    r.sids.add(e.sid);
    if (e.at < r.first) r.first = e.at; if (e.at > r.last) r.last = e.at;
    if (ERROR_EVENTS.includes(e.e) && e.e !== "login_fail" && e.e !== "signup_fail" && !isExternalError(e)) { r.errors++; r.errSids.add(e.sid); }
  }
  const versions = Object.values(by).map(r => ({ v: r.v, first: r.first, last: r.last, sessions: r.sids.size, errSessions: r.errSids.size, errors: r.errors, rate: r.sids.size ? Math.round((r.errSids.size / r.sids.size) * 1000) / 10 : null })).sort((a, b) => b.v.localeCompare(a.v));
  const [latest, prev] = versions;
  const diff = { added: [], increased: [], decreased: [], gone: [] };
  if (latest && prev) {
    const per = (g, v) => (g.versions[v] || 0) / Math.max(1, (v === latest.v ? latest : prev).sessions);
    for (const g of groups) {
      if (g.userErr) continue;
      const a = g.versions[prev.v] || 0, b = g.versions[latest.v] || 0;
      if (!a && b) diff.added.push(g);
      else if (a && !b) diff.gone.push(g);
      else if (a && b) { const ra = per(g, prev.v), rb = per(g, latest.v); if (rb > ra * 1.5) diff.increased.push(g); else if (rb < ra / 1.5) diff.decreased.push(g); }
    }
  }
  return { versions, latest, prev, diff };
}
