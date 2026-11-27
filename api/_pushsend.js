// Gửi thông báo đẩy (Web Push) cho một người – dùng chung cho api/push.js và lịch 8:00 (api/daily-nudges.js).
// Tệp bắt đầu bằng "_" nên Vercel không coi là một đường dẫn API.
// Biến môi trường (Vercel → Settings → Environment Variables): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.
import webpush from "web-push";
import { shouldSend, vnDay } from "../src/lib/push.js";
import { zaloReady, zaloSend, zaloText, zaloWhy, linkOf } from "./_zalo.js";

export const pushReady = () => Boolean((process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) || zaloReady());
let configured = false;
function setup() {
  if (configured) return true;
  if (!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)) return pushReady(); // chỉ có Zalo vẫn gửi được
  webpush.setVapidDetails(process.env.APP_URL || "https://onta-app.vercel.app", process.env.VAPID_PUBLIC_KEY.trim(), process.env.VAPID_PRIVATE_KEY.trim());
  configured = true;
  return true;
}
// Khoá chống trùng ngắn gọn (FNV-1a) – không lưu mã việc / nhóm dạng đọc được
const hash = s => { let h = 0x811c9dc5; for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };

async function devicesOf(db, uid) {
  const snap = await db.collection("users").doc(uid).collection("push").get();
  return snap.docs.map(d => ({ ref: d.ref, sub: { endpoint: d.data().endpoint, keys: d.data().keys } })).filter(x => x.sub.endpoint && x.sub.keys?.p256dh);
}

/** Gửi tới mọi thiết bị của một người, bỏ thiết bị đã huỷ đăng ký. Trả về số thiết bị nhận. */
async function deliver(devices, payload) {
  let ok = 0;
  if (!configured) return 0;
  for (const d of devices) {
    try { await webpush.sendNotification(d.sub, JSON.stringify(payload), { TTL: 12 * 3600, urgency: payload.type === "urgent" ? "high" : "normal" }); ok++; }
    catch (e) { if (e?.statusCode === 404 || e?.statusCode === 410) await d.ref.delete().catch(() => {}); }
  }
  return ok;
}

/**
 * Gửi một sự kiện cho một người theo đúng lựa chọn của họ.
 * ev: { to, type, key, title, body, url, tag }. prefs: users/{uid}.preferences.
 */
export async function pushTo(db, FieldValue, ev, prefs, now = Date.now()) {
  if (!setup()) return { ok: false, reason: "Máy chủ chưa cấu hình thông báo đẩy" };
  const day = vnDay(now);
  const sentRef = db.collection("pushSent").doc(`${ev.to}_${hash(ev.key)}`);
  const dayRef = db.collection("pushDay").doc(`${ev.to}_${day}`);
  const [devices, sentSnap, daySnap, zalo] = await Promise.all([devicesOf(db, ev.to), sentRef.get(), dayRef.get(), zaloReady() ? linkOf(db, ev.to) : null]);
  const useZalo = Boolean(zalo) && prefs?.zalo?.enabled !== false;
  const verdict = shouldSend({ ev, prefs, devices: devices.length + (useZalo ? 1 : 0), sent: sentSnap.exists ? new Set([ev.key]) : new Set(), today: daySnap.data()?.n || 0, now });
  const stat = db.collection("pushStats").doc(day);
  if (!verdict.ok) {
    await stat.set({ skipped: FieldValue.increment(1), why: { [verdict.reason]: FieldValue.increment(1) } }, { merge: true }).catch(() => {});
    return verdict;
  }
  let delivered = await deliver(devices, { title: ev.title, body: ev.body, url: ev.url, tag: ev.tag, type: ev.type });
  if (useZalo) {
    const z = await zaloSend(zalo.chatId, zaloText(ev));
    if (z.ok) { delivered++; await stat.set({ zalo: FieldValue.increment(1) }, { merge: true }).catch(() => {}); }
    else {
      await stat.set({ zaloFail: { [zaloWhy(z)]: FieldValue.increment(1) } }, { merge: true }).catch(() => {});
      if (z.code === 410) await zalo.ref.delete().catch(() => {});
    }
  }
  if (!delivered) {
    await stat.set({ failed: FieldValue.increment(1) }, { merge: true }).catch(() => {});
    return { ok: false, reason: "Không thiết bị nào nhận được" };
  }
  await Promise.all([
    sentRef.set({ at: new Date(now).toISOString(), type: ev.type }),
    dayRef.set({ n: FieldValue.increment(1), day }, { merge: true }),
    stat.set({ sent: FieldValue.increment(1), type: { [ev.type]: FieldValue.increment(1) }, users: FieldValue.arrayUnion(hash(ev.to)) }, { merge: true })
  ]);
  return { ok: true, delivered };
}

/** Gửi thử tới chính mình (bỏ qua lựa chọn loại tin / giờ yên lặng, không tính vào hạn mức). */
export async function pushTest(db, uid) {
  if (!setup()) return { ok: false, reason: "Máy chủ chưa cấu hình thông báo đẩy" };
  const devices = await devicesOf(db, uid);
  if (!devices.length) return { ok: false, reason: "Chưa có thiết bị nào bật thông báo" };
  const delivered = await deliver(devices, { title: "ONTA đã kết nối", body: "Bạn sẽ nhận thông báo công việc ở đây, kể cả khi không mở ONTA.", url: "/#/account", tag: "onta-test", type: "test" });
  return delivered ? { ok: true, delivered, devices: devices.length } : { ok: false, reason: "Không thiết bị nào nhận được" };
}
