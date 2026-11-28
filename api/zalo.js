// ONTA Connect – kênh Zalo (Zalo Bot).
//   GET  /api/zalo                                   → { ready, bot } – kiểm tra token bằng getMe, tự đăng ký webhook nếu chưa đúng
//   POST /api/zalo (header X-Bot-Api-Secret-Token)   → webhook Zalo gửi tin người dùng nhắn bot; tin "ONTA-XXXXXX" = kết nối tài khoản
//   POST /api/zalo { mode: "code" }   (Bearer ID token) → tạo mã kết nối 15 phút
//   POST /api/zalo { mode: "test" }   (Bearer ID token) → gửi thử 1 tin Zalo tới chính mình
//   POST /api/zalo { mode: "unlink" } (Bearer ID token) → huỷ kết nối
// Biến môi trường: ZALO_BOT_TOKEN, FIREBASE_SERVICE_ACCOUNT, VITE_FIREBASE_API_KEY.
import { randomInt } from "node:crypto";
import { zaloReady, zaloSecret, zaloCall, zaloSend, zaloWhy, linkOf } from "./_zalo.js";

let cache;
async function firebase() {
  if (!cache) {
    const { initializeApp, cert, getApps } = await import("firebase-admin/app");
    const fsMod = await import("firebase-admin/firestore");
    if (!getApps().length) {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
      initializeApp({ credential: cert(JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"))) });
    }
    cache = { db: fsMod.getFirestore(), FieldValue: fsMod.FieldValue };
  }
  return cache;
}
async function uidFromToken(req) {
  const t = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const key = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_WEB_API_KEY;
  if (!t || !key) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: t }) });
  if (!r.ok) return null;
  return (await r.json()).users?.[0]?.localId || null;
}

const APP = () => (process.env.APP_URL || "https://onta-app.vercel.app").replace(/\/$/, "");
const HOOK = () => `${APP()}/api/zalo`;
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // bỏ I, O, 0, 1 cho dễ đọc
const newCode = () => Array.from({ length: 6 }, () => ALPHA[randomInt(ALPHA.length)]).join("");
const CODE_TTL = 15 * 60000;

let bot = null; // getMe đã kiểm tra trong lần chạy này
async function ensure() {
  if (!zaloReady()) return { ready: false, reason: "Chưa có ZALO_BOT_TOKEN" };
  if (bot) return { ready: true, bot };
  const me = await zaloCall("getMe");
  if (!me.ok) return { ready: false, reason: zaloWhy(me) };
  const info = await zaloCall("getWebhookInfo");
  if (!info.ok || info.result?.url !== HOOK()) {
    const set = await zaloCall("setWebhook", { url: HOOK(), secret_token: zaloSecret() });
    if (!set.ok) return { ready: false, reason: `Chưa đăng ký được webhook: ${zaloWhy(set)}` };
  }
  bot = { id: me.result?.id || "", account: me.result?.account_name || "" };
  return { ready: true, bot };
}

async function onWebhook(req, res) {
  if (req.headers["x-bot-api-secret-token"] !== zaloSecret()) return res.status(403).json({ error: "Sai khoá webhook" });
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const msg = body.result?.message || body.message;
  const chatId = msg?.chat?.id;
  if (!chatId) return res.status(200).json({ ok: true });
  const text = String(msg.text || "").toUpperCase();
  const m = text.match(/ONTA\W*([A-Z2-9]{6})\b/);
  const { db, FieldValue } = await firebase();
  if (!m) {
    await zaloSend(chatId, `Xin chào! Đây là bot nhắc việc của ONTA.\nĐể nhận nhắc việc ở đây: vào ${APP()} › Cài đặt › Thông báo › Kết nối Zalo, rồi nhắn mã ONTA-xxxxxx hiện trên màn hình cho bot.`);
    return res.status(200).json({ ok: true });
  }
  const ref = db.collection("zaloCodes").doc(m[1]);
  const snap = await ref.get();
  if (!snap.exists || snap.data().exp < Date.now()) {
    await zaloSend(chatId, "Mã kết nối không đúng hoặc đã hết hạn (15 phút). Vào ONTA › Cài đặt › Thông báo › Kết nối Zalo để lấy mã mới.");
    return res.status(200).json({ ok: true });
  }
  const uid = snap.data().uid;
  const name = String(msg.from?.display_name || "").slice(0, 80);
  await Promise.all([
    db.collection("users").doc(uid).collection("private").doc("zalo").set({ chatId: String(chatId), name, linkedAt: new Date().toISOString() }),
    // Nhận tin qua Zalo cũng là một kênh của "thông báo" – bật để lịch 8:00 và sự kiện gửi tới
    db.collection("users").doc(uid).set({ preferences: { push: { enabled: true }, zalo: { enabled: true } } }, { merge: true }),
    db.collection("pushStats").doc("zalo").set({ linked: FieldValue.increment(1) }, { merge: true }),
    ref.delete()
  ]);
  await zaloSend(chatId, `✅ Đã kết nối Zalo với ONTA${snap.data().name ? ` (tài khoản ${snap.data().name})` : ""}.\nTừ giờ bạn nhận nhắc việc tại đây: được giao việc, bài chờ duyệt, sắp đến hạn… Không gửi lúc 22:00–07:00. Đổi tuỳ chọn trong ONTA › Cài đặt › Thông báo.`);
  return res.status(200).json({ ok: true });
}

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      // ?check=1: đăng ký lại webhook và trả kết quả Zalo tự gọi thử về máy chủ (không lộ token/khoá)
      if (req.query?.check && zaloReady()) {
        const set = await zaloCall("setWebhook", { url: HOOK(), secret_token: zaloSecret() });
        const info = await zaloCall("getWebhookInfo");
        return res.status(200).json({ hook: HOOK(), set: set.ok ? set.result?.verification || true : zaloWhy(set), info: info.ok ? info.result : zaloWhy(info) });
      }
      const st = process.env.FIREBASE_SERVICE_ACCOUNT ? await ensure() : { ready: false, reason: "Thiếu FIREBASE_SERVICE_ACCOUNT" };
      return res.status(200).json(st);
    }
    if (req.method !== "POST") return res.status(405).json({ error: "Chỉ GET / POST" });
    if (!zaloReady() || !process.env.FIREBASE_SERVICE_ACCOUNT) return res.status(503).json({ error: "Máy chủ chưa cấu hình Zalo" });
    if (req.headers["x-bot-api-secret-token"] !== undefined) return onWebhook(req, res);

    const uid = await uidFromToken(req);
    if (!uid) return res.status(401).json({ error: "Cần đăng nhập" });
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { db } = await firebase();
    const st = await ensure();
    if (!st.ready) return res.status(503).json({ error: st.reason });

    if (body.mode === "code") {
      const old = await db.collection("zaloCodes").where("uid", "==", uid).get();
      await Promise.all(old.docs.map(d => d.ref.delete()));
      const u = (await db.collection("users").doc(uid).get()).data() || {};
      let code = newCode();
      while ((await db.collection("zaloCodes").doc(code).get()).exists) code = newCode();
      await db.collection("zaloCodes").doc(code).set({ uid, name: String(u.name || "").slice(0, 60), exp: Date.now() + CODE_TTL });
      return res.status(200).json({ code: `ONTA-${code}`, exp: Date.now() + CODE_TTL });
    }
    if (body.mode === "test") {
      const link = await linkOf(db, uid);
      if (!link) return res.status(200).json({ ok: false, reason: "Chưa kết nối Zalo" });
      const r = await zaloSend(link.chatId, "🔔 ONTA đã kết nối Zalo\nĐây là tin thử – bạn sẽ nhận nhắc việc ở đây, kể cả khi không mở ONTA.");
      if (!r.ok && r.code === 410) await link.ref.delete().catch(() => {});
      return res.status(200).json(r.ok ? { ok: true } : { ok: false, code: r.code, reason: zaloWhy(r) });
    }
    if (body.mode === "unlink") {
      await db.collection("users").doc(uid).collection("private").doc("zalo").delete();
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ error: "mode không hợp lệ" });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: String(e?.message || e).slice(0, 200) });
  }
}
