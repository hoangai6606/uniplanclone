// Webhook thanh toán SePay (Vercel Serverless Function) – kích hoạt / gia hạn gói cho nhóm khi tiền vào tài khoản.
// Theo tài liệu SePay (docs.sepay.vn/tich-hop-webhooks.html):
//   - SePay POST JSON: id, gateway, transactionDate, accountNumber, code, content, transferType ("in"/"out"),
//     transferAmount (VND, luôn dương), referenceCode, description…
//   - Xác thực kiểu API Key: header "Authorization: Apikey <SEPAY_API_KEY>"
//   - Thành công khi trả HTTP 200 với body đúng {"success": true} trong 30 giây; `id` dùng để chống ghi trùng.
// Biến môi trường (Vercel → Settings → Environment Variables – KHÔNG dán vào chat / không commit):
//   SEPAY_API_KEY             khoá API Key đặt khi tạo webhook trên my.sepay.vn
//   FIREBASE_SERVICE_ACCOUNT  (đã có) khoá dịch vụ Firebase để ghi gói cho nhóm
import { timingSafeEqual } from "node:crypto";
import { decidePayment, codeFromTx } from "../src/lib/payment.js";
import { billingWorkspaceId } from "../src/lib/plans.js";

let admin;
async function firestore() {
  if (!admin) {
    const { initializeApp, cert, getApps } = await import("firebase-admin/app");
    const fsMod = await import("firebase-admin/firestore");
    if (!getApps().length) {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
      initializeApp({ credential: cert(JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"))) });
    }
    admin = fsMod.getFirestore();
  }
  return admin;
}

function authorized(req) {
  const key = process.env.SEPAY_API_KEY || "";
  const got = String(req.headers.authorization || "");
  const want = `Apikey ${key}`;
  if (!key || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export default async function handler(req, res) {
  // Kiểm tra cấu hình (không lộ khoá): GET /api/sepay-webhook
  if (req.method === "GET") return res.status(200).json({ ready: Boolean(process.env.SEPAY_API_KEY && process.env.FIREBASE_SERVICE_ACCOUNT) });
  if (req.method !== "POST") return res.status(405).json({ success: false });
  if (!authorized(req)) return res.status(401).json({ success: false, error: "Sai hoặc thiếu API Key" });

  const tx = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  if (tx.id == null) return res.status(400).json({ success: false, error: "Thiếu id giao dịch" });
  try {
    const db = await firestore();
    const txRef = db.collection("payments").doc(String(tx.id));
    const code = codeFromTx(tx);
    const orderSnap = code ? await db.collection("orders").where("code", "==", code).limit(1).get() : null;
    const orderDoc = orderSnap && !orderSnap.empty ? orderSnap.docs[0] : null;

    await db.runTransaction(async t => {
      // Chống ghi trùng: SePay gửi lại cùng `id` khi thử lại
      if ((await t.get(txRef)).exists) return;
      const order = orderDoc ? { id: orderDoc.id, ...(await t.get(orderDoc.ref)).data() } : null;
      const billRef = order ? db.collection("billing").doc(billingWorkspaceId(order.kind, order.targetId)) : null;
      const current = billRef ? (await t.get(billRef)).data() || null : null;
      const d = decidePayment({ tx, order, current });
      const at = new Date().toISOString();
      t.set(txRef, {
        id: tx.id, gateway: tx.gateway || "", amount: Number(tx.transferAmount) || 0, transferType: tx.transferType || "", code: code || "",
        content: String(tx.content || "").slice(0, 200), referenceCode: tx.referenceCode || "", transactionDate: tx.transactionDate || "",
        orderId: order?.id || "", result: d.action, reason: d.reason || "", at
      });
      if (d.action === "activate") {
        t.set(billRef, d.billing);
        t.update(orderDoc.ref, d.order);
        t.set(db.collection("adminLogs").doc(), { adminId: "sepay", adminEmail: "Thanh toán SePay", targetId: billRef.id, targetEmail: order.groupName || order.targetId, action: `set_${d.billing.tier}`, detail: `Đã nhận ${tx.transferAmount}đ (mã ${code}) – ${order.months} tháng, hạn tới ${d.billing.until}`, at });
        if (order.kind === "project") t.set(db.collection("events").doc(), { type: "subscription_activated", pid: order.targetId, uid: order.by, at });
      } else if (d.action === "underpaid" && orderDoc) {
        t.update(orderDoc.ref, { status: "underpaid", note: d.reason, txId: tx.id });
      }
    });
    return res.status(200).json({ success: true });
  } catch (e) {
    // Lỗi máy chủ: trả 500 để SePay gửi lại (nếu bật "Tự động gửi lại khi server trả lỗi")
    return res.status(500).json({ success: false, error: String(e?.message || e).slice(0, 200) });
  }
}
