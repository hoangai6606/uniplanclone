// Admin Control Center – thao tác tài khoản Firebase Auth qua máy chủ (Admin SDK). Trình duyệt KHÔNG tự quản lý tài khoản người khác.
// POST { action: "list" | "disable" | "enable" | "revoke", uid? } kèm header Authorization: Bearer <Firebase ID token của admin>.
// Máy chủ kiểm tra token, kiểm tra người gọi có trong admins/{uid} (hoặc là chủ sở hữu), thực hiện, ghi adminLogs.
// Biến môi trường: FIREBASE_SERVICE_ACCOUNT (đã có).
const OWNER_UIDS = ["gmXrJXEAmchTTgce1PQILmLV4lN2"]; // phải khớp src/lib/plans.js

let apps;
async function sdk() {
  if (!apps) {
    const { initializeApp, cert, getApps } = await import("firebase-admin/app");
    if (!getApps().length) {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
      initializeApp({ credential: cert(JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"))) });
    }
    const { getAuth } = await import("firebase-admin/auth");
    const { getFirestore } = await import("firebase-admin/firestore");
    apps = { auth: getAuth(), db: getFirestore() };
  }
  return apps;
}

export default async function handler(req, res) {
  if (req.method === "GET") return res.status(200).json({ ready: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT) });
  if (req.method !== "POST") return res.status(405).json({ error: "Method" });
  try {
    const { auth, db } = await sdk();
    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ error: "Thiếu đăng nhập" });
    const caller = await auth.verifyIdToken(token, true);
    const isAdmin = OWNER_UIDS.includes(caller.uid) || (await db.collection("admins").doc(caller.uid).get()).exists;
    if (!isAdmin) return res.status(403).json({ error: "Bạn không có quyền quản trị" });

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { action, uid } = body;
    // Làm trắng dữ liệu trước khi cho người dùng thật trải nghiệm: CHỈ chủ sở hữu, phải gõ đúng câu xác nhận.
    // Xoá mọi dữ liệu + mọi tài khoản đăng nhập, GIỮ: tài khoản của chủ sở hữu (hồ sơ, quyền admin) và cấu hình hệ thống.
    if (action === "purge") {
      if (!OWNER_UIDS.includes(caller.uid)) return res.status(403).json({ error: "Chỉ chủ sở hữu ONTA được làm trắng dữ liệu" });
      if (body.confirm !== "LAM TRANG") return res.status(400).json({ error: "Câu xác nhận chưa đúng" });
      const KEEP = new Set(["config"]);
      const done = { collections: 0, accounts: 0 };
      for (const col of await db.listCollections()) {
        if (KEEP.has(col.id)) continue;
        if (col.id === "users" || col.id === "admins") {
          const snap = await col.get();
          for (const d of snap.docs) if (d.id !== caller.uid) await db.recursiveDelete(d.ref);
        } else {
          await db.recursiveDelete(col);
        }
        done.collections++;
      }
      let page;
      do {
        const r = await auth.listUsers(1000, page);
        const ids = r.users.map(u => u.uid).filter(id => id !== caller.uid);
        if (ids.length) { const out = await auth.deleteUsers(ids); done.accounts += out.successCount; }
        page = r.pageToken;
      } while (page);
      await db.collection("adminLogs").add({ adminId: caller.uid, adminEmail: caller.email || "", targetId: "all", targetEmail: "Toàn bộ dữ liệu", action: "purge", detail: `Làm trắng dữ liệu: ${done.collections} nhóm dữ liệu, ${done.accounts} tài khoản đã xoá; giữ tài khoản chủ sở hữu và cấu hình`, at: new Date().toISOString() });
      return res.status(200).json({ ok: true, ...done });
    }
    if (action === "list") {
      const out = [];
      let page;
      do {
        const r = await auth.listUsers(1000, page);
        r.users.forEach(u => out.push({ uid: u.uid, disabled: u.disabled, lastSignIn: u.metadata.lastSignInTime || "", lastRefresh: u.metadata.lastRefreshTime || "", created: u.metadata.creationTime || "", verified: u.emailVerified, provider: (u.providerData[0] || {}).providerId || "password" }));
        page = r.pageToken;
      } while (page && out.length < 10000);
      return res.status(200).json({ users: out });
    }
    if (!uid || typeof uid !== "string") return res.status(400).json({ error: "Thiếu uid" });
    if (uid === caller.uid && action === "disable") return res.status(400).json({ error: "Không thể tự vô hiệu hoá tài khoản của mình" });
    if (OWNER_UIDS.includes(uid) && action !== "enable") return res.status(400).json({ error: "Không thể thao tác trên tài khoản chủ sở hữu" });
    const target = await auth.getUser(uid);
    if (action === "disable") await auth.updateUser(uid, { disabled: true });
    else if (action === "enable") await auth.updateUser(uid, { disabled: false });
    else if (action === "revoke") await auth.revokeRefreshTokens(uid);
    else return res.status(400).json({ error: "Thao tác không hợp lệ" });
    const LABEL = { disable: "Vô hiệu hoá tài khoản", enable: "Mở lại tài khoản", revoke: "Thu hồi mọi phiên đăng nhập" };
    await db.collection("adminLogs").add({ adminId: caller.uid, adminEmail: caller.email || "", targetId: uid, targetEmail: target.email || "", action: `user_${action}`, detail: LABEL[action], at: new Date().toISOString() });
    return res.status(200).json({ ok: true });
  } catch (e) {
    const code = String(e?.code || "");
    return res.status(code.includes("id-token") ? 401 : 500).json({ error: String(e?.message || e).slice(0, 200) });
  }
}
