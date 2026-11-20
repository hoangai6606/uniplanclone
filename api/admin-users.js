// Admin Control Center – thao tác tài khoản Firebase Auth trên máy chủ. Trình duyệt KHÔNG tự quản lý tài khoản người khác.
// POST { action: "list" | "disable" | "enable" | "revoke" | "purge" | "bizsync" | "admins" | "setrole", uid?, confirm?, role?, grants? }
// Quyền theo vai trò (src/lib/adminRoles.js) được kiểm tra Ở ĐÂY, không chỉ ở giao diện. Bị từ chối → ghi adminLogs "denied".
// kèm header Authorization: Bearer <Firebase ID token của admin>. Máy chủ xác minh token, kiểm tra quyền admin, thực hiện, ghi adminLogs.
// Gọi thẳng Identity Toolkit REST bằng khoá dịch vụ (FIREBASE_SERVICE_ACCOUNT) – không dùng firebase-admin/auth
// (thư viện jose dạng ESM không chạy được trên Node 20 của Vercel).
import { deriveEvents, SCHEMA_VERSION } from "../src/lib/bizMetrics.js";
import { can, roleOf, checkRoleChange, ROLES } from "../src/lib/adminRoles.js";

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
    const owner = OWNER_UIDS.includes(caller.uid);
    const adminSnap = await db.collection("admins").doc(caller.uid).get();
    if (!owner && !adminSnap.exists) return res.status(403).json({ error: "Bạn không có quyền quản trị" });
    const role = owner ? "super" : roleOf(adminSnap.data());
    const grants = owner ? [] : adminSnap.data()?.grants || [];

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { action, uid } = body;
    const log = (targetId, targetEmail, act, detail) => db.collection("adminLogs").add({ adminId: caller.uid, adminEmail: caller.email, targetId, targetEmail, action: act, detail, role, at: new Date().toISOString() });
    // Từ chối theo vai trò: trả 403 VÀ ghi nhật ký an ninh (sự kiện bị từ chối)
    const deny = async (why, targetId = "", targetEmail = "") => { await log(targetId, targetEmail, "denied", `Từ chối "${action}" (${ROLES[role].name}): ${why}`); return res.status(403).json({ error: why }); };
    const need = { disable: "disable", enable: "disable", revoke: "disable", setrole: "grant" }[action];
    if (need && !can(role, need, grants)) return deny(`Vai trò ${ROLES[role].name} không có quyền này`, uid || "", "");

    // Danh sách admin và vai trò (Super Admin, Operations xem được)
    if (action === "admins") {
      if (!["super", "ops"].includes(role)) return deny("Chỉ Super Admin / Operations xem danh sách quyền admin");
      const docs = (await db.collection("admins").get()).docs;
      const ids = [...new Set([...OWNER_UIDS, ...docs.map(d => d.id)])];
      const info = ids.length ? ((await idt("/accounts:lookup", { localId: ids })).users || []) : [];
      const email = Object.fromEntries(info.map(u => [u.localId, u.email || ""]));
      const admins = ids.map(id => { const d = docs.find(x => x.id === id)?.data() || {}; const own = OWNER_UIDS.includes(id); return { uid: id, email: email[id] || "", owner: own, role: own ? "super" : roleOf(d), grants: own ? [] : d.grants || [], since: d.since || "", by: d.by || "" }; });
      return res.status(200).json({ admins, me: { uid: caller.uid, role, grants, owner } });
    }

    // Cấp / đổi / gỡ quyền admin: chỉ Super Admin; cấp / gỡ Super Admin chỉ chủ sở hữu. Tìm theo email hoặc uid.
    if (action === "setrole") {
      const key = String(body.email || uid || "").trim();
      if (!key) return res.status(400).json({ error: "Thiếu email hoặc UID" });
      const found = ((await idt("/accounts:lookup", key.includes("@") ? { email: [key] } : { localId: [key] })).users || [])[0];
      if (!found) return res.status(404).json({ error: "Không tìm thấy tài khoản ONTA với email / UID này" });
      const ref = db.collection("admins").doc(found.localId);
      const cur = await ref.get();
      const target = { uid: found.localId, owner: OWNER_UIDS.includes(found.localId), role: cur.exists ? roleOf(cur.data()) : null };
      const next = { role: String(body.role || ""), grants: Array.isArray(body.grants) ? body.grants.map(String) : [] };
      const why = checkRoleChange({ uid: caller.uid, role, owner }, target, next);
      if (why) return deny(why, found.localId, found.email || "");
      if (next.role === "none") { if (cur.exists) await ref.delete(); }
      else await ref.set({ role: next.role, grants: next.grants, since: cur.data()?.since || new Date().toISOString(), by: caller.uid, updatedAt: new Date().toISOString() });
      const detail = next.role === "none" ? `Gỡ quyền admin (trước: ${target.role ? ROLES[target.role].name : "không"})` : `${target.role ? "Đổi" : "Cấp"} quyền ${ROLES[next.role].name}${next.grants.length ? ` + ${next.grants.join(", ")}` : ""}${target.role ? ` (trước: ${ROLES[target.role].name})` : ""}`;
      await log(found.localId, found.email || "", "permission_changed", detail);
      return res.status(200).json({ ok: true, uid: found.localId, email: found.email || "" });
    }

    if (action === "list") {
      const users = (await listAll()).map(u => ({ uid: u.localId, disabled: Boolean(u.disabled), lastSignIn: u.lastLoginAt ? new Date(Number(u.lastLoginAt)).toISOString() : "", lastRefresh: u.lastRefreshAt || "", created: u.createdAt ? new Date(Number(u.createdAt)).toISOString() : "", verified: Boolean(u.emailVerified), provider: (u.providerUserInfo || [])[0]?.providerId || "password" }));
      return res.status(200).json({ users });
    }

    // Làm trắng dữ liệu: CHỈ chủ sở hữu, phải gõ đúng câu xác nhận. Giữ tài khoản chủ sở hữu (hồ sơ, quyền admin) và cấu hình.
    if (action === "purge") {
      if (!owner) return deny("Chỉ chủ sở hữu ONTA được làm trắng dữ liệu");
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

    // Sao lưu toàn bộ dữ liệu nghiệp vụ (chỉ Super Admin). Bỏ dữ liệu phân tích lớn (journey, presence, bizEvents – dựng lại được)
    // và nội dung nhị phân của tệp (chunks). Có danh sách tài khoản Auth (không có mật khẩu). Ghi Audit Log và thời điểm sao lưu.
    if (action === "backup_all") {
      if (role !== "super") return deny("Chỉ Super Admin được tải sao lưu toàn bộ dữ liệu");
      const SKIP = new Set(["journey", "presence", "bizEvents"]);
      let docs = 0;
      const dump = async ref => {
        const o = {};
        for (const d of (await ref.get()).docs) {
          docs++;
          const sub = {};
          for (const c of await d.ref.listCollections()) sub[c.id] = c.id === "chunks" ? { skipped: "nội dung tệp (nhị phân)" } : await dump(c);
          o[d.id] = Object.keys(sub).length ? { data: d.data(), sub } : { data: d.data() };
        }
        return o;
      };
      const collections = {};
      for (const col of await db.listCollections()) collections[col.id] = SKIP.has(col.id) ? { skipped: "dữ liệu phân tích – dựng lại được" } : await dump(col);
      const authUsers = (await listAll()).map(u => ({ uid: u.localId, email: u.email || "", name: u.displayName || "", created: u.createdAt ? new Date(Number(u.createdAt)).toISOString() : "", verified: Boolean(u.emailVerified), disabled: Boolean(u.disabled) }));
      const at = new Date().toISOString();
      const text = JSON.stringify({ kind: "onta-full-backup", version: 1, at, by: caller.email, collections, authUsers }, (k, v) => (v && typeof v === "object" && typeof v.toDate === "function" ? v.toDate().toISOString() : v));
      if (text.length > 4200000) return res.status(413).json({ error: `Bản sao lưu ${Math.round(text.length / 1048576)} MB vượt giới hạn tải về của máy chủ – cần sao lưu tự động của Google Cloud (gói Blaze)` });
      await db.collection("adminConfig").doc("backup").set({ lastFullAt: at, lastFullBy: caller.email, lastFullSize: text.length, lastFullDocs: docs }, { merge: true });
      await log("backup", "Sao lưu toàn bộ dữ liệu", "backup_full", `Tải sao lưu toàn bộ: ${docs} bản ghi, ${authUsers.length} tài khoản, ${Math.round(text.length / 1024)} KB`);
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.status(200).send(text);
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
      let created = 0, existing = 0, upgraded = 0;
      for (let i = 0; i < events.length; i += 300) {
        const chunk = events.slice(i, i + 300);
        const refs = chunk.map(e => db.collection("bizEvents").doc(e.eventId.replace(/\//g, "_")));
        const snaps = await db.getAll(...refs);
        const batch = db.batch();
        let writes = 0;
        snaps.forEach((s, k) => {
          // Đã có và đúng schema hiện tại → giữ nguyên (chạy lại không sinh trùng)
          if (s.exists && (s.data().schemaVersion || 1) >= SCHEMA_VERSION) { existing++; return; }
          // Bản ghi schema cũ (thiếu actorId / initiatorType) → ghi lại cùng mã, giữ nguồn và thời điểm đồng bộ gốc
          if (s.exists) { upgraded++; writes++; batch.set(refs[k], { ...chunk[k], source: s.data().source || "backfill", syncedAt: s.data().syncedAt || new Date().toISOString(), upgradedAt: new Date().toISOString() }); return; }
          created++; writes++;
          batch.set(refs[k], { ...chunk[k], source: chunk[k].occurredAt < firstSyncAt ? "backfill" : "live", syncedAt: new Date().toISOString() });
        });
        if (writes) await batch.commit();
      }
      const result = { at: new Date().toISOString(), scanned: events.length, created, existing, upgraded, skipped, by: caller.uid, byEmail: caller.email };
      // Lịch sử backfill / đồng bộ (30 lần gần nhất) cho mục Chất lượng dữ liệu
      await cfgRef.set({ firstSyncAt, lastSync: result, history: [result, ...(cfg.history || [])].slice(0, 30) }, { merge: true });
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
