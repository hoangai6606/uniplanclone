// Admin Control Center – thao tác tài khoản Firebase Auth trên máy chủ. Trình duyệt KHÔNG tự quản lý tài khoản người khác.
// POST { action: "list" | "disable" | "enable" | "revoke" | "purge" | "bizsync", uid?, confirm? }
// kèm header Authorization: Bearer <Firebase ID token của admin>. Máy chủ xác minh token, kiểm tra quyền admin, thực hiện, ghi adminLogs.
// Gọi thẳng Identity Toolkit REST bằng khoá dịch vụ (FIREBASE_SERVICE_ACCOUNT) – không dùng firebase-admin/auth
// (thư viện jose dạng ESM không chạy được trên Node 20 của Vercel).
import { deriveEvents } from "../src/lib/bizMetrics.js";

const OWNER_UIDS = ["gmXrJXEAmchTTgce1PQILmLV4lN2"]; // phải khớp src/lib/plans.js

let ctx;
async function sdk() {
  if (!ctx) {
    const { initializeApp, cert, getApps, getApp } = await import("firebase-admin/app");
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
    const sa = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
    const app = getApps().length ? getApp() : initializeApp({ credential: cert(sa) });
    const { getFirestore } = await import("firebase-admin/firestore");
    ctx = { app, db: getFirestore(), pid: sa.project_id };
  }
  return ctx;
}

async function idt(path, body) {
  const { app, pid } = await sdk();
  const { access_token: token } = await app.options.credential.getAccessToken();
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${pid}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error?.message || `Identity Toolkit ${r.status}`), { status: r.status });
  return j;
}

/** Xác minh ID token của người gọi bằng accounts:lookup (token sai / hết hạn → lỗi). */
async function verify(idToken) {
  const j = await idt("/accounts:lookup", { idToken });
  const u = (j.users || [])[0];
  if (!u) throw Object.assign(new Error("Phiên đăng nhập không hợp lệ"), { status: 401 });
  return { uid: u.localId, email: u.email || "" };
}

async function listAll() {
  const { app, pid } = await sdk();
  const out = [];
  let next = "";
  do {
    const { access_token: token } = await app.options.credential.getAccessToken();
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${pid}/accounts:batchGet?maxResults=1000${next ? `&nextPageToken=${encodeURIComponent(next)}` : ""}`, { headers: { Authorization: `Bearer ${token}` } });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error?.message || "Không lấy được danh sách tài khoản");
    (j.users || []).forEach(u => out.push(u));
    next = j.nextPageToken || "";
  } while (next && out.length < 20000);
  return out;
}

export default async function handler(req, res) {
  if (req.method === "GET") return res.status(200).json({ ready: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT) });
  if (req.method !== "POST") return res.status(405).json({ error: "Method" });
  try {
    const { db } = await sdk();
    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!token) return res.status(401).json({ error: "Thiếu đăng nhập" });
    const caller = await verify(token);
    const isAdmin = OWNER_UIDS.includes(caller.uid) || (await db.collection("admins").doc(caller.uid).get()).exists;
    if (!isAdmin) return res.status(403).json({ error: "Bạn không có quyền quản trị" });

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { action, uid } = body;
    const log = (targetId, targetEmail, act, detail) => db.collection("adminLogs").add({ adminId: caller.uid, adminEmail: caller.email, targetId, targetEmail, action: act, detail, at: new Date().toISOString() });

    if (action === "list") {
      const users = (await listAll()).map(u => ({ uid: u.localId, disabled: Boolean(u.disabled), lastSignIn: u.lastLoginAt ? new Date(Number(u.lastLoginAt)).toISOString() : "", lastRefresh: u.lastRefreshAt || "", created: u.createdAt ? new Date(Number(u.createdAt)).toISOString() : "", verified: Boolean(u.emailVerified), provider: (u.providerUserInfo || [])[0]?.providerId || "password" }));
      return res.status(200).json({ users });
    }

    // Làm trắng dữ liệu: CHỈ chủ sở hữu, phải gõ đúng câu xác nhận. Giữ tài khoản chủ sở hữu (hồ sơ, quyền admin) và cấu hình.
    if (action === "purge") {
      if (!OWNER_UIDS.includes(caller.uid)) return res.status(403).json({ error: "Chỉ chủ sở hữu ONTA được làm trắng dữ liệu" });
      if (body.confirm !== "LAM TRANG") return res.status(400).json({ error: "Câu xác nhận chưa đúng" });
      const done = { collections: 0, accounts: 0 };
      for (const col of await db.listCollections()) {
        if (col.id === "config") continue;
        if (col.id === "users" || col.id === "admins") {
          const snap = await col.get();
          for (const d of snap.docs) if (d.id !== caller.uid) await db.recursiveDelete(d.ref);
        } else await db.recursiveDelete(col);
        done.collections++;
      }
      const ids = (await listAll()).map(u => u.localId).filter(id => id !== caller.uid);
      for (let i = 0; i < ids.length; i += 1000) {
        const chunk = ids.slice(i, i + 1000);
        const r = await idt("/accounts:batchDelete", { localIds: chunk, force: true });
        done.accounts += chunk.length - (r.errors || []).length;
      }
      await log("all", "Toàn bộ dữ liệu", "purge", `Làm trắng dữ liệu: ${done.collections} nhóm dữ liệu, ${done.accounts} tài khoản đã xoá; giữ tài khoản chủ sở hữu và cấu hình`);
      return res.status(200).json({ ok: true, ...done });
    }

    // Sự kiện nghiệp vụ: dựng từ dữ liệu thật (tài khoản, nhóm, việc, bàn giao, duyệt, Rescue) – chạy lại không sinh trùng.
    if (action === "bizsync") {
      const users = (await listAll()).map(u => ({ uid: u.localId, email: u.email || "", createdAt: u.createdAt ? new Date(Number(u.createdAt)).toISOString() : "" }));
      const projects = (await db.collection("projects").get()).docs.map(d => ({ id: d.id, ...d.data() }));
      const tasks = {};
      for (const p of projects) tasks[p.id] = (await db.collection("projects").doc(p.id).collection("tasks").get()).docs.map(d => ({ id: d.id, ...d.data() }));
      const workspaces = (await db.collection("workspaces").get()).docs.map(d => ({ id: d.id, ...d.data() }));
      const items = {};
      for (const w of workspaces) items[w.id] = (await db.collection("workspaces").doc(w.id).collection("items").get()).docs.map(d => ({ id: d.id, ...d.data() }));
      const { events, skipped } = deriveEvents({ users, projects, tasks, workspaces, items });
      const cfgRef = db.collection("adminConfig").doc("analytics");
      const cfg = (await cfgRef.get()).data() || {};
      const firstSyncAt = cfg.firstSyncAt || new Date().toISOString();
      let created = 0, existing = 0;
      for (let i = 0; i < events.length; i += 300) {
        const chunk = events.slice(i, i + 300);
        const refs = chunk.map(e => db.collection("bizEvents").doc(e.eventId.replace(/\//g, "_")));
        const snaps = await db.getAll(...refs);
        const batch = db.batch();
        snaps.forEach((s, k) => {
          if (s.exists) { existing++; return; }
          created++;
          batch.set(refs[k], { ...chunk[k], source: chunk[k].occurredAt < firstSyncAt ? "backfill" : "live", syncedAt: new Date().toISOString() });
        });
        await batch.commit();
      }
      const result = { at: new Date().toISOString(), scanned: events.length, created, existing, skipped, by: caller.uid };
      await cfgRef.set({ firstSyncAt, lastSync: result }, { merge: true });
      return res.status(200).json({ ok: true, ...result });
    }

    if (!uid || typeof uid !== "string") return res.status(400).json({ error: "Thiếu uid" });
    if (uid === caller.uid && action === "disable") return res.status(400).json({ error: "Không thể tự vô hiệu hoá tài khoản của mình" });
    if (OWNER_UIDS.includes(uid) && action !== "enable") return res.status(400).json({ error: "Không thể thao tác trên tài khoản chủ sở hữu" });
    const target = ((await idt("/accounts:lookup", { localId: [uid] })).users || [])[0];
    if (!target) return res.status(404).json({ error: "Không tìm thấy tài khoản" });
    if (action === "disable") await idt("/accounts:update", { localId: uid, disableUser: true });
    else if (action === "enable") await idt("/accounts:update", { localId: uid, disableUser: false });
    else if (action === "revoke") await idt("/accounts:update", { localId: uid, validSince: String(Math.floor(Date.now() / 1000)) });
    else return res.status(400).json({ error: "Thao tác không hợp lệ" });
    const LABEL = { disable: "Vô hiệu hoá tài khoản", enable: "Mở lại tài khoản", revoke: "Thu hồi mọi phiên đăng nhập" };
    await log(uid, target.email || "", `user_${action}`, LABEL[action]);
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(e.status === 401 || e.status === 400 ? 401 : e.status === 403 ? 403 : 500).json({ error: String(e?.message || e).slice(0, 200) });
  }
}
