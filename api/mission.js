// Mission Card – link mời nhận phần: /m/MÃ (vercel.json chuyển về đây).
//   GET /api/mission?code=MÃ          → trang HTML có tiêu đề / mô tả xem trước (Zalo, Messenger đọc), rồi chuyển vào ONTA (#/m/MÃ)
//   GET /api/mission?code=MÃ&json=1   → { ok, mission } cho trang nhận phần (chưa đăng nhập vẫn xem được)
// Chỉ trả tên nhóm, hạn, tên các phần, đã có người nhận chưa + tên gọi người nhận. Không email, không tài liệu, không bài làm.
// Biến môi trường: FIREBASE_SERVICE_ACCOUNT.
import { missionSummary, missionLine } from "../src/lib/mission.js";

let cache;
async function firebase() {
  if (!cache) {
    const { initializeApp, cert, getApps } = await import("firebase-admin/app");
    const fsMod = await import("firebase-admin/firestore");
    if (!getApps().length) {
      const raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
      initializeApp({ credential: cert(JSON.parse(raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"))) });
    }
    cache = { db: fsMod.getFirestore() };
  }
  return cache;
}

const CODE = /^[A-Z0-9]{4,12}$/;
const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

async function load(code) {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return null;
  const { db } = await firebase();
  const inv = await db.collection("invites").doc(code).get();
  if (!inv.exists || inv.data().role !== "member") return null; // mã giảng viên không dùng làm thẻ nhận phần
  const pSnap = await db.collection("projects").doc(inv.data().projectId).get();
  if (!pSnap.exists) return null;
  const project = { id: pSnap.id, ...pSnap.data() };
  if (project.inviteCode !== code) return null; // mã đã đổi
  const tSnap = await db.collection("projects").doc(project.id).collection("tasks").get();
  return missionSummary(project, tSnap.docs.map(d => ({ id: d.id, ...d.data() })));
}

export default async function handler(req, res) {
  const code = String(req.query?.code || "").toUpperCase();
  const json = req.query?.json;
  try {
    if (!CODE.test(code)) return json ? res.status(400).json({ ok: false, error: "Mã mời không hợp lệ" }) : res.redirect(302, "/");
    const m = await load(code).catch(e => { console.error(e); return null; });
    if (json) {
      res.setHeader("Cache-Control", "no-store");
      return m ? res.status(200).json({ ok: true, mission: m }) : res.status(404).json({ ok: false, error: "Link mời không đúng hoặc nhóm đã đổi mã" });
    }
    const title = m ? missionLine(m) : "Lời mời làm bài nhóm trên ONTA";
    const desc = m ? `${m.leader} mời bạn vào nhóm${m.deadline ? ` · hạn nộp ${m.deadline.slice(8, 10)}/${m.deadline.slice(5, 7)}` : ""}. Mở link để chọn phần bạn làm.` : "Mở link để xem các phần việc và chọn phần bạn làm.";
    const to = `/#/m/${code}`;
    const host = `https://${req.headers["x-forwarded-host"] || req.headers.host || "onta-app.vercel.app"}`;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=60");
    return res.status(200).send(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="ONTA"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(`${host}/m/${code}`)}"><meta property="og:image" content="${esc(`${host}/icon-512.png`)}">
<meta http-equiv="refresh" content="0;url=${esc(to)}"><script>location.replace(${JSON.stringify(to)})</script></head>
<body style="font-family:Arial,sans-serif;padding:24px"><p>Đang mở lời mời… <a href="${esc(to)}">Bấm vào đây nếu không tự chuyển</a>.</p></body></html>`);
  } catch (e) {
    console.error(e);
    return json ? res.status(500).json({ ok: false, error: "Máy chủ lỗi, thử lại sau" }) : res.redirect(302, `/#/m/${code}`);
  }
}
