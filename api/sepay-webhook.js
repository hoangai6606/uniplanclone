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
import { decidePayment, codesFromTx, txHasCode } from "../src/lib/payment.js";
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

// Ghi lại lần SePay gọi gần nhất (không lưu khoá / nội dung) để kiểm tra nhanh qua GET – biết SePay có gọi tới không, có sai khoá không.
async function noteCall(db, info) {
  try { await db.collection("sysStatus").doc("sepay").set({ ...info, at: new Date().toISOString() }, { merge: true }); } catch { /* bỏ qua */ }
}

// Kết quả đã xử lý xong thì không làm lại; "không khớp" / "bỏ qua" được xử lý lại (SePay gửi lại hoặc tự kiểm tra lại)
const FINAL = ["activate", "duplicate", "underpaid"];

async function findOrder(db, tx) {
  const codes = codesFromTx(tx).slice(0, 10);
  if (!codes.length) return null;
  const snap = await db.collection("orders").where("code", "in", codes).limit(10).get();
  if (snap.empty) return null;
  // Ưu tiên đơn còn chờ thanh toán, đúng mã đứng trước
  const docs = snap.docs.sort((a, b) => (a.data().status === "pending" ? 0 : 1) - (b.data().status === "pending" ? 0 : 1) || codes.indexOf(a.data().code) - codes.indexOf(b.data().code));
  return docs[0];
}

async function processTx(db, tx, orderDoc) {
  const txRef = db.collection("payments").doc(String(tx.id));
  let result = "";
  await db.runTransaction(async t => {
    const prev = await t.get(txRef);
    if (prev.exists && FINAL.includes(prev.data().result)) { result = prev.data().result; return; } // chống ghi trùng
    const order = orderDoc ? { id: orderDoc.id, ...(await t.get(orderDoc.ref)).data() } : null;
    const billRef = order ? db.collection("billing").doc(billingWorkspaceId(order.kind, order.targetId)) : null;
    const current = billRef ? (await t.get(billRef)).data() || null : null;
    const d = decidePayment({ tx, order, current });
    result = d.action;
    const at = new Date().toISOString();
    t.set(txRef, {
      id: tx.id, gateway: tx.gateway || "", amount: Number(tx.transferAmount) || 0, transferType: tx.transferType || "", code: d.code || codesFromTx(tx)[0] || "",
      content: String(tx.content || tx.description || "").slice(0, 200), referenceCode: tx.referenceCode || "", transactionDate: tx.transactionDate || "",
      orderId: order?.id || "", result: d.action, reason: d.reason || "", at, ...(prev.exists ? { firstAt: prev.data().firstAt || prev.data().at, retried: true } : {})
    });
    if (d.action === "activate") {
      t.set(billRef, d.billing);
      t.update(orderDoc.ref, d.order);
      t.set(db.collection("adminLogs").doc(), { adminId: "sepay", adminEmail: "Thanh toán SePay", targetId: billRef.id, targetEmail: order.groupName || order.targetId, action: `set_${d.billing.tier}`, detail: `Đã nhận ${tx.transferAmount}đ (mã ${d.code}) – ${order.months} tháng, hạn tới ${d.billing.until}`, at });
      if (order.kind === "project") t.set(db.collection("events").doc(), { type: "subscription_activated", pid: order.targetId, uid: order.by, at });
    } else if (d.action === "underpaid" && orderDoc) {
      t.update(orderDoc.ref, { status: "underpaid", note: d.reason, txId: tx.id });
    }
  });
  return result;
}

// Trang thanh toán tự kiểm tra lại: tìm giao dịch tiền vào đã nhận nhưng chưa khớp được đơn (nội dung chứa mã đơn).
// Chỉ dùng tiền đã thật sự vào tài khoản (do SePay gửi, đã xác thực), nên không cần khoá.
async function reconcile(db, orderId) {
  const ref = db.collection("orders").doc(String(orderId).slice(0, 64));
  const snap = await ref.get();
  if (!snap.exists) return { ok: false, status: "missing" };
  const order = snap.data();
  if (order.status !== "pending") return { ok: true, status: order.status };
  const pays = await db.collection("payments").where("result", "in", ["unmatched", "ignore"]).limit(300).get();
  const hit = pays.docs.map(d => d.data()).find(p => p.transferType === "in" && txHasCode(p, order.code));
  if (!hit) return { ok: true, status: "pending", found: false };
  const result = await processTx(db, { id: hit.id, gateway: hit.gateway, transferType: "in", transferAmount: hit.amount, code: "", content: hit.content, referenceCode: hit.referenceCode, transactionDate: hit.transactionDate }, snap);
  return { ok: true, status: result === "activate" ? "paid" : result, found: true };
}

export default async function handler(req, res) {
  // Kiểm tra cấu hình (không lộ khoá): GET /api/sepay-webhook → sẵn sàng chưa + lần SePay gọi gần nhất
  if (req.method === "GET") {
    const ready = Boolean(process.env.SEPAY_API_KEY && process.env.FIREBASE_SERVICE_ACCOUNT);
    let last = null;
    if (ready) { try { const s = await (await firestore()).collection("sysStatus").doc("sepay").get(); last = s.exists ? s.data() : null; } catch { /* bỏ qua */ } }
    return res.status(200).json({ ready, last });
  }
  if (req.method !== "POST") return res.status(405).json({ success: false });

  if (req.query?.reconcile) {
    try { return res.status(200).json(await reconcile(await firestore(), req.query.reconcile)); }
    catch (e) { return res.status(500).json({ ok: false, error: String(e?.message || e).slice(0, 200) }); }
  }

  if (!authorized(req)) {
    const got = String(req.headers.authorization || "");
    if (process.env.FIREBASE_SERVICE_ACCOUNT) { try { await noteCall(await firestore(), { lastAuthFail: new Date().toISOString(), authScheme: got.split(" ")[0].slice(0, 12) || "(trống)", authLen: got.length }); } catch { /* bỏ qua */ } }
    return res.status(401).json({ success: false, error: "Sai hoặc thiếu API Key" });
  }

  const tx = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  if (tx.id == null) return res.status(400).json({ success: false, error: "Thiếu id giao dịch" });
  try {
    const db = await firestore();
    const result = await processTx(db, tx, await findOrder(db, tx));
    await noteCall(db, { lastOk: new Date().toISOString(), lastResult: result });
    return res.status(200).json({ success: true });
  } catch (e) {
    // Lỗi máy chủ: trả 500 để SePay gửi lại (nếu bật "Tự động gửi lại khi server trả lỗi")
    return res.status(500).json({ success: false, error: String(e?.message || e).slice(0, 200) });
  }
}
