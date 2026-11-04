// Máy chủ nhắc việc tự động (Vercel Serverless Function).
// - Vercel Cron gọi mỗi sáng (vercel.json) với Authorization: Bearer CRON_SECRET → gửi thật.
// - Admin gọi từ trang Quản trị với Firebase ID token: ?mode=status | preview (mặc định) | send.
// Biến môi trường (Vercel → Settings → Environment Variables):
//   FIREBASE_SERVICE_ACCOUNT  JSON khoá dịch vụ Firebase (dán nguyên văn hoặc base64)
//   GMAIL_USER, GMAIL_APP_PASSWORD  hộp thư gửi + mật khẩu ứng dụng Gmail
//   ANTHROPIC_API_KEY  (tuỳ chọn) để Claude viết lời nhắc theo hoàn cảnh từng người
//   CRON_SECRET  chuỗi bí mật bất kỳ – Vercel gửi kèm khi chạy lịch
//   APP_URL  (tuỳ chọn) mặc định https://onta-app.vercel.app
import nodemailer from "nodemailer";
import { resolveMx } from "node:dns/promises";
import Anthropic from "@anthropic-ai/sdk";
import { planDailyEmails, memberEmail, leaderEmail, defaultIntro } from "../src/lib/dailyNudge.js";
import { OWNER_UIDS } from "../src/lib/plans.js";

const REQUIRED = ["FIREBASE_SERVICE_ACCOUNT", "GMAIL_USER", "GMAIL_APP_PASSWORD"];
const MAX_EMAILS = 200;

// Bỏ qua địa chỉ không nhận được thư (tên miền gõ sai / không có máy chủ thư) – tránh thư bị trả về làm Gmail gửi bị đánh dấu spam
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const mxCache = {};
async function canReceive(email) {
  const domain = String(email).split("@")[1]?.toLowerCase();
  if (!domain) return false;
  if (!(domain in mxCache)) mxCache[domain] = resolveMx(domain).then(r => r.length > 0, () => false);
  return mxCache[domain];
}

function todayVN() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

// firebase-admin chỉ nạp khi cần (không dùng firebase-admin/auth – không chạy được trên môi trường Vercel)
let FieldValue;
async function firebase() {
  const { initializeApp, cert, getApps } = await import("firebase-admin/app");
  const fsMod = await import("firebase-admin/firestore");
  FieldValue = fsMod.FieldValue;
  if (!getApps().length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
    const json = JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
    initializeApp({ credential: cert(json) });
  }
  return { db: fsMod.getFirestore() };
}

// Xác minh ID token Firebase bằng dịch vụ xác thực của Google (REST) → { uid, email }, hoặc null
async function userFromToken(token) {
  const key = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_WEB_API_KEY;
  if (!key) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token })
  });
  if (!r.ok) return null;
  const j = await r.json();
  const u = j.users?.[0];
  return u?.localId ? { uid: u.localId, email: u.email } : null;
}

// Trả về { uid, email } của admin đang gọi, hoặc null
async function adminFromRequest(req) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token || !process.env.FIREBASE_SERVICE_ACCOUNT) return null;
  try {
    const me = await userFromToken(token);
    if (!me) return null;
    if (OWNER_UIDS.includes(me.uid)) return me;
    const { db } = await firebase();
    return (await db.collection("admins").doc(me.uid).get()).exists ? me : null;
  } catch { return null; }
}

async function loadData(db) {
  const [projSnap, userSnap] = await Promise.all([db.collection("projects").get(), db.collection("users").get()]);
  const projects = projSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const tasksByProject = {};
  await Promise.all(projects.map(async p => {
    const s = await db.collection("projects").doc(p.id).collection("tasks").get();
    tasksByProject[p.id] = s.docs.map(d => ({ id: d.id, ...d.data() }));
  }));
  const users = Object.fromEntries(userSnap.docs.map(d => [d.id, d.data()]));
  return { projects, tasksByProject, users };
}

// Claude viết 2–3 câu mở đầu dựa đúng trên dữ kiện; lỗi / từ chối → dùng câu mẫu.
const SYSTEM = "Bạn viết lời nhắc việc ngắn gửi qua email cho một sinh viên trong nhóm làm bài tập. "
  + "Viết 2–3 câu tiếng Việt, xưng \"bạn\", giọng thân thiện như một người bạn cùng nhóm; không trách móc, không doạ, không dùng chữ in hoa để nhấn mạnh. "
  + "Nêu điều quan trọng nhất trước (việc trễ lâu nhất hoặc có người đang chờ), rồi gợi ý một bước nhỏ làm được ngay: cập nhật % đã làm, báo \"cần hỗ trợ\", hoặc nộp bản nháp. "
  + "Chỉ dùng dữ kiện được cung cấp, không bịa thêm. Không chào hỏi, không ký tên, không dùng markdown hay gạch đầu dòng.";

async function aiIntro(client, member) {
  const facts = member.items.map(i => ({ viec: i.title, nhom: i.projectName, tinh_trang: i.reason, nguoi_dang_cho: i.waiting }));
  const response = await client.beta.messages.create({
    model: "claude-opus-5-5",
    max_tokens: 4000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low" },
    system: SYSTEM,
    messages: [{ role: "user", content: `Tên người nhận: ${member.name}\nCác việc cần nhắc (JSON): ${JSON.stringify(facts)}` }]
  });
  if (response.stop_reason === "refusal") return null;
  const text = response.content.filter(b => b.type === "text").map(b => b.text).join("").trim();
  return text || null;
}

async function buildEmails(plan, today, appUrl) {
  const client = process.env.ANTHROPIC_API_KEY ? new Anthropic() : null;
  const out = [];
  for (const m of plan.members) {
    let intro = null, ai = false;
    if (client) {
      try { intro = await aiIntro(client, m); ai = Boolean(intro); }
      catch (e) {
        if (e instanceof Anthropic.AuthenticationError) console.error("ANTHROPIC_API_KEY không hợp lệ");
        else if (e instanceof Anthropic.RateLimitError) console.error("Claude API giới hạn tốc độ – dùng câu mẫu");
        else console.error("Claude API lỗi:", e?.message);
      }
    }
    out.push({ kind: "member", uid: m.uid, to: m.to, ai, items: m.items, ...memberEmail({ name: m.name, items: m.items, intro: intro || defaultIntro(m.items), appUrl }) });
  }
  for (const l of plan.leaders) out.push({ kind: "leader", uid: l.uid, to: l.to, ai: false, groups: l.groups, ...leaderEmail({ name: l.name, groups: l.groups, today, appUrl }) });
  return out.slice(0, MAX_EMAILS);
}

export default async function handler(req, res) {
  const missing = REQUIRED.filter(k => !process.env[k]);
  const isCron = Boolean(process.env.CRON_SECRET) && req.headers.authorization === `Bearer ${process.env.CRON_SECRET}`;
  const mode = isCron ? "send" : String(req.query?.mode || "preview");

  // Trạng thái cấu hình: chỉ cho biết biến nào còn thiếu, không lộ dữ liệu
  if (mode === "status") {
    // Nạp thử thư viện máy chủ (không cần khoá) để biết môi trường chạy được trước khi cấu hình
    const libs = {};
    for (const [name, load] of [["firebase", () => import("firebase-admin/firestore")], ["email", () => import("nodemailer")]]) {
      try { await load(); libs[name] = true; } catch (e) { libs[name] = e?.message || false; }
    }
    return res.status(200).json({ configured: !missing.length, missing, ai: Boolean(process.env.ANTHROPIC_API_KEY), cron: Boolean(process.env.CRON_SECRET), webKey: Boolean(process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_WEB_API_KEY), libs });
  }
  if (missing.length) return res.status(503).json({ error: "Máy chủ nhắc việc chưa được cấu hình", missing });
  const admin = isCron ? null : await adminFromRequest(req);
  if (!isCron && !admin) return res.status(401).json({ error: "Chỉ quản trị ONTA hoặc lịch chạy tự động mới gọi được" });

  const appUrl = process.env.APP_URL || "https://onta-app.vercel.app";
  const today = todayVN();
  try {
    const { db } = await firebase();
    const data = await loadData(db);
    // Không nhắc lại việc đã được nhắc qua email hôm nay (bấm Gửi 2 lần cũng không trùng)
    for (const list of Object.values(data.tasksByProject)) {
      for (const t of list) if ((t.nudges || []).some(n => n.channel === "email" && String(n.at).slice(0, 10) === today)) t.__emailedToday = true;
    }
    const plan = planDailyEmails({ ...data, today, appUrl });
    plan.members = plan.members.map(m => ({ ...m, items: m.items.filter(i => !data.tasksByProject[i.projectId].find(t => t.id === i.taskId)?.__emailedToday) })).filter(m => m.items.length);
    // Admin gửi thử: ?only=a@x.com,b@y.com → chỉ giữ thư tới các địa chỉ này
    const only = isCron ? [] : String(req.query?.only || "").toLowerCase().split(",").map(x => x.trim()).filter(Boolean);
    if (only.length) { plan.members = plan.members.filter(m => only.includes(m.to.toLowerCase())); plan.leaders = plan.leaders.filter(l => only.includes(l.to.toLowerCase())); }
    const reach = async list => (await Promise.all(list.map(async x => [x, await canReceive(x.to)]))).filter(([, ok]) => ok).map(([x]) => x);
    const before = plan.members.length + plan.leaders.length;
    plan.members = await reach(plan.members); plan.leaders = await reach(plan.leaders);
    const skipped = before - plan.members.length - plan.leaders.length;
    const emails = await buildEmails(plan, today, appUrl);

    if (mode !== "send" && mode !== "test") {
      return res.status(200).json({ mode: "preview", today, count: emails.length, skipped, emails: emails.map(e => ({ kind: e.kind, to: e.to, subject: e.subject, text: e.text, ai: e.ai })) });
    }

    const mailer = nodemailer.createTransport({ service: "gmail", auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD } });

    // Gửi thử: toàn bộ email sáng nay gửi về MỘT địa chỉ admin chọn (mặc định email admin), tiêu đề có [THỬ].
    // Không ai khác nhận, không ghi lời nhắc vào việc.
    if (mode === "test") {
      const to = String(req.query?.to || admin.email || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !(await canReceive(to))) return res.status(400).json({ error: `Địa chỉ ${to || "(trống)"} không nhận được thư` });
      const list = emails.slice(0, 5);
      if (!list.length) list.push({ to, subject: "Kiểm tra kết nối", text: "Hôm nay không ai cần nhắc. Email này chỉ để kiểm tra ONTA gửi được thư tới hộp thư của bạn.", html: "<p>Hôm nay không ai cần nhắc. Email này chỉ để kiểm tra ONTA gửi được thư tới hộp thư của bạn.</p>" });
      try {
        for (const e of list) await mailer.sendMail({ from: `ONTA <${process.env.GMAIL_USER}>`, to, replyTo: process.env.GMAIL_USER, subject: `[THỬ] ${e.subject}`, text: `(Bản gửi thử – thư thật sẽ tới ${e.to})\n\n${e.text}`, html: `<p style="color:#64748b;font-size:13px">Bản gửi thử – thư thật sẽ tới ${esc(e.to)}</p>${e.html}` });
      } catch (err) {
        const badLogin = /Invalid login|BadCredentials|535/i.test(err?.message || "");
        return res.status(502).json({ error: badLogin ? "Gmail từ chối đăng nhập: GMAIL_USER hoặc mật khẩu ứng dụng 16 chữ chưa đúng" : `Gửi thất bại: ${err?.message}` });
      }
      return res.status(200).json({ mode: "test", today, to, sent: list.length, of: emails.length });
    }
    const results = [];
    for (const e of emails) {
      try {
        await mailer.sendMail({ from: `ONTA <${process.env.GMAIL_USER}>`, to: e.to, replyTo: process.env.GMAIL_USER, subject: e.subject, text: e.text, html: e.html, headers: { "List-Unsubscribe": `<${appUrl}/#/account>`, "X-Entity-Ref-ID": `onta-${today}-${e.uid}` } });
        results.push({ to: e.to, ok: true });
        if (e.kind === "member") {
          // Ghi lời nhắc vào việc: người được nhắc mở ONTA sẽ thấy banner “Bạn đang được nhắc”
          for (const i of e.items) {
            await db.collection("projects").doc(i.projectId).collection("tasks").doc(i.taskId).update({
              nudges: FieldValue.arrayUnion({ id: `email-${today}-${i.taskId}`, by: "onta-bot", byName: "ONTA (tự động)", at: new Date().toISOString(), level: 1, msg: e.subject, channel: "email" })
            });
          }
        }
      } catch (err) { results.push({ to: e.to, ok: false, error: err?.message }); }
    }
    await db.collection("adminLogs").add({ adminId: isCron ? "cron" : "admin", adminEmail: isCron ? "Lịch tự động" : "Quản trị", targetId: "daily-nudges", targetEmail: `${results.filter(r => r.ok).length} email`, action: "daily_nudges", detail: `Nhắc việc ${today}: gửi ${results.filter(r => r.ok).length}/${results.length} email (${emails.filter(e => e.ai).length} lời nhắc do AI viết)`, at: new Date().toISOString() });
    return res.status(200).json({ mode: "send", today, skipped, sent: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok) });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err?.message || "Lỗi máy chủ" });
  }
}
