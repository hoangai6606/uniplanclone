// Zalo Bot (bot.zaloplatforms.com) – kênh nhắc việc qua Zalo, tài khoản cá nhân tạo được, không cần giấy phép kinh doanh.
// Biến môi trường: ZALO_BOT_TOKEN (lấy từ tin nhắn của "Zalo Bot Manager" sau khi tạo bot). Không bao giờ trả token ra ngoài.
// Người dùng kết nối bằng cách nhắn mã ONTA-XXXXXX cho bot → máy chủ ghi users/{uid}/private/zalo { chatId, name, linkedAt }.
import { createHash } from "node:crypto";

const token = () => (process.env.ZALO_BOT_TOKEN || "").trim();
export const zaloReady = () => /^\d+:\S{10,}$/.test(token());
// Khoá bí mật webhook rút ra từ token – Zalo gửi kèm ở header X-Bot-Api-Secret-Token, kẻ khác không giả được
export const zaloSecret = () => createHash("sha256").update(`onta-zalo:${token()}`).digest("hex").slice(0, 48);

export async function zaloCall(method, body = {}) {
  const r = await fetch(`https://bot-api.zaloplatforms.com/bot${token()}/${method}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  let j = {};
  try { j = await r.json(); } catch { /* không phải JSON */ }
  if (!j.ok) return { ok: false, code: j.error_code || r.status, reason: j.description || `Zalo trả lỗi ${r.status}` };
  return { ok: true, result: j.result };
}

const WHY = { 401: "Token Zalo Bot không đúng hoặc đã hết hạn", 410: "Tài khoản Zalo này không còn nhận được tin", 422: "Zalo chưa cho bot gửi tin tới người này – hãy nhắn bot 1 tin rồi thử lại", 423: "Zalo chặn nội dung tin", 429: "Bot đã hết hạn mức tin trong tháng" };
export const zaloWhy = r => WHY[r.code] || r.reason || "Zalo chưa nhận tin";

/** Gửi 1 tin chữ (tối đa 2000 ký tự). */
export const zaloSend = (chatId, text) => zaloCall("sendMessage", { chat_id: chatId, text: String(text).slice(0, 2000) });

/** Nội dung tin nhắc việc gửi qua Zalo từ 1 sự kiện (giống thông báo đẩy, kèm đường dẫn mở đúng việc). */
export function zaloText(ev, appUrl) {
  const base = (appUrl || process.env.APP_URL || "https://onta-app.vercel.app").replace(/\/$/, "");
  return `🔔 ${ev.title}\n${ev.body}${ev.url ? `\n👉 ${base}/${String(ev.url).replace(/^\//, "")}` : ""}`;
}

export const linkOf = async (db, uid) => {
  const s = await db.collection("users").doc(uid).collection("private").doc("zalo").get();
  return s.exists && s.data().chatId ? { ref: s.ref, ...s.data() } : null;
};
