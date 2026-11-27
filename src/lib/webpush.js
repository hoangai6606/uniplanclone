// ONTA Connect – bật / tắt thông báo đẩy trên thiết bị đang dùng (trình duyệt).
// Thiết bị được lưu ở users/{uid}/push/{id}; máy chủ (api/push.js) đọc để gửi.

export const pushSupported = () => typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const isIOS = () => typeof navigator !== "undefined" && (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
export const isStandalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true);
export const permission = () => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

const b64 = s => {
  const raw = atob((s + "=".repeat((4 - (s.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};
const fnv = (s, seed) => { let h = seed >>> 0; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
export const deviceId = endpoint => `d${fnv(endpoint, 0x811c9dc5)}${fnv(endpoint, 0x1234567)}`;
const LS = uid => `onta_push_dev_${uid}`;
export const thisDevice = uid => { try { return localStorage.getItem(LS(uid)) || ""; } catch { return ""; } };
const remember = (uid, id) => { try { id ? localStorage.setItem(LS(uid), id) : localStorage.removeItem(LS(uid)); } catch { /* bỏ qua */ } };

async function registration() {
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  return reg;
}

/** Tên thiết bị dễ hiểu từ user agent. */
export function deviceName(ua = "") {
  const os = /iphone/i.test(ua) ? "iPhone" : /ipad/i.test(ua) ? "iPad" : /android/i.test(ua) ? "Android" : /windows/i.test(ua) ? "Windows" : /mac os/i.test(ua) ? "Mac" : "Thiết bị";
  const br = /edg\//i.test(ua) ? "Edge" : /chrome\//i.test(ua) ? "Chrome" : /firefox\//i.test(ua) ? "Firefox" : /safari\//i.test(ua) ? "Safari" : "trình duyệt";
  return `${os} · ${br}`;
}

/** Bật thông báo trên thiết bị này. Trả về id thiết bị. Ném lỗi kèm lời giải thích dễ hiểu. */
export async function enablePush(backend, uid) {
  if (!pushSupported()) throw new Error(isIOS() && !isStandalone() ? "Trên iPhone, thêm ONTA vào Màn hình chính rồi mở từ biểu tượng đó để bật thông báo." : "Trình duyệt này chưa hỗ trợ thông báo đẩy – thử Chrome, Edge hoặc Safari bản mới.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error(perm === "denied" ? "Thông báo đang bị chặn cho ONTA. Mở cài đặt trang của trình duyệt → Thông báo → Cho phép, rồi bấm bật lại." : "Bạn chưa cho phép thông báo.");
  const reg = await registration();
  let json;
  if (backend.mode === "demo") {
    // Bản demo không có máy chủ gửi: vẫn lưu thiết bị để chạy đúng luồng, "Gửi thử" hiện thông báo ngay trên máy
    json = { endpoint: `https://demo.onta.local/${uid}/${Date.now()}`, keys: { p256dh: "demo", auth: "demo" } };
  } else {
    const j = await fetch("/api/push").then(r => r.json()).catch(() => ({}));
    if (!j.key) throw new Error("Máy chủ thông báo của ONTA đang được cấu hình – thử lại sau ít phút.");
    let sub = await reg.pushManager.getSubscription();
    const opts = { userVisibleOnly: true, applicationServerKey: b64(j.key) };
    try { if (!sub) sub = await reg.pushManager.subscribe(opts); }
    catch { if (sub) await sub.unsubscribe().catch(() => {}); sub = await reg.pushManager.subscribe(opts); }
    json = sub.toJSON();
  }
  const id = deviceId(json.endpoint);
  await backend.savePushDevice(uid, id, json);
  remember(uid, id);
  return id;
}

/** Tắt trên thiết bị này (huỷ đăng ký trình duyệt + xoá khỏi danh sách). */
export async function disablePush(backend, uid, id) {
  try { const reg = await navigator.serviceWorker?.getRegistration("/"); const sub = await reg?.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch { /* bỏ qua */ }
  if (id) await backend.removePushDevice(uid, id);
  remember(uid, "");
}

/** Gửi thử: bản thật nhờ máy chủ gửi (kiểm tra cả đường đi); bản demo hiện thông báo ngay trên máy. */
export async function testPush(backend) {
  if (backend.mode === "demo") {
    const reg = await registration();
    await reg.showNotification("ONTA đã kết nối", { body: "Bạn sẽ nhận thông báo công việc ở đây, kể cả khi không mở ONTA. (Bản demo)", icon: "/icon-192.png", tag: "onta-test", data: { url: "/#/account" } });
    return { ok: true, demo: true };
  }
  return backend.pushTest();
}
