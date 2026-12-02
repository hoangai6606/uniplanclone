// ONTA AI (gói Pro) – máy chủ gọi Claude cho trang "Sẵn sàng nộp".
//   GET  /api/ai                                  → { ready, limit } (không lộ khoá)
//   POST /api/ai { pid, taskId, mode, prompt }    (Bearer ID token)
//        mode: outline | sources | write | check | chat
// Chỉ thành viên của nhóm có Pro còn hạn mới dùng được; giới hạn lượt mỗi nhóm / mỗi người mỗi ngày.
// Kết quả lưu ở projects/{pid}/aiNotes/{taskId} để cả nhóm xem lại, không tốn lượt khi mở lại.
// Biến môi trường (Vercel – KHÔNG dán vào chat / không commit): ANTHROPIC_API_KEY, FIREBASE_SERVICE_ACCOUNT, VITE_FIREBASE_API_KEY.
//   Tuỳ chọn: ONTA_AI_DAILY_LIMIT (mặc định 40 lượt / nhóm / ngày), ONTA_AI_MODEL (mặc định claude-opus-5-5).
import Anthropic from "@anthropic-ai/sdk";
import { AI_MODES, AI_DAILY_LIMIT, AI_USER_LIMIT, buildContext, SCHEMAS, SYSTEM, EFFORT, parseJson, normalize } from "../src/lib/aiStudio.js";
import { billingWorkspaceId } from "../src/lib/plans.js";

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
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const key = process.env.VITE_FIREBASE_API_KEY || process.env.FIREBASE_WEB_API_KEY;
  if (!token || !key) return null;
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(key)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken: token }) });
  if (!r.ok) return null;
  return (await r.json()).users?.[0]?.localId || null;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MODES = [...AI_MODES.map(m => m.id), "chat"];
const vnDay = () => new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
const limit = () => Math.max(1, Number(process.env.ONTA_AI_DAILY_LIMIT) || AI_DAILY_LIMIT);
const STATUS_VI = { todo: "chưa bắt đầu", doing: "đang làm", submitted: "đã nộp, chờ duyệt", changes: "cần sửa", approved: "đã duyệt", help: "cần hỗ trợ" };

// Một lượt gọi Claude. Có định dạng JSON cấu trúc; nếu máy chủ từ chối tham số thì gọi lại không có định dạng và tự tách JSON.
async function callClaude(client, { mode, context, prompt }) {
  const userText = `${context}\n\n${mode === "write" || mode === "chat" ? `YÊU CẦU CỦA SINH VIÊN: ${String(prompt || "").slice(0, 1500) || (mode === "write" ? "Viết nháp đoạn mở đầu cho phần này." : "Phần này nên cải thiện gì?")}` : ""}`.trim();
  const tools = mode === "sources" ? [{ type: "web_search_20260209", name: "web_search", max_uses: 4 }] : undefined;
  const base = {
    model: process.env.ONTA_AI_MODEL || "claude-opus-5-5",
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    system: SYSTEM[mode] + `\nCấu trúc JSON bắt buộc: ${JSON.stringify(SCHEMAS[mode])}`,
    ...(tools ? { tools } : {})
  };
  const run = async withFormat => {
    let messages = [{ role: "user", content: userText }];
    const found = [];
    let text = "", stop = "";
    for (let turn = 0; turn < 4; turn++) {
      const r = await client.beta.messages.create({ ...base, output_config: { effort: EFFORT[mode], ...(withFormat ? { format: { type: "json_schema", schema: SCHEMAS[mode] } } : {}) }, messages });
      for (const b of r.content) {
        if (b.type === "web_search_tool_result" && Array.isArray(b.content)) b.content.forEach(x => x?.url && found.push({ url: x.url, title: x.title || "" }));
        if (b.type === "text") text += b.text;
      }
      stop = r.stop_reason;
      if (stop !== "pause_turn") break; // tìm kiếm dài: gửi lại để Claude làm tiếp
      messages = [...messages, { role: "assistant", content: r.content }];
    }
    return { text, stop, found };
  };
  let out;
  try { out = await run(true); }
  catch (e) {
    if (e instanceof Anthropic.BadRequestError) out = await run(false);
    else throw e;
  }
  if (out.stop === "refusal") return { refused: true };
  return { data: normalize(mode, parseJson(out.text), out.found), truncated: out.stop === "max_tokens" };
}

export default async function handler(req, res) {
  const ready = Boolean(process.env.ANTHROPIC_API_KEY && process.env.FIREBASE_SERVICE_ACCOUNT);
  if (req.method === "GET") return res.status(200).json({ ready, limit: limit() });
  if (req.method !== "POST") return res.status(405).json({ error: "Chỉ GET / POST" });
  if (!ready) return res.status(503).json({ error: "ONTA AI chưa được bật trên máy chủ (quản trị cần thêm khoá AI).", code: "not_ready" });
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const { pid, taskId, mode } = body;
  if (!ID.test(pid || "") || !ID.test(taskId || "") || !MODES.includes(mode)) return res.status(400).json({ error: "Thiếu nhóm, phần bài hoặc chế độ" });
  if ((mode === "chat") && !String(body.prompt || "").trim()) return res.status(400).json({ error: "Nhập câu hỏi trước khi gửi" });
  try {
    const uid = await uidFromToken(req);
    if (!uid) return res.status(401).json({ error: "Cần đăng nhập" });
    const { db, FieldValue } = await firebase();
    const pRef = db.collection("projects").doc(pid);
    const [pSnap, tSnap, dSnap, bSnap] = await Promise.all([pRef.get(), pRef.collection("tasks").doc(taskId).get(), pRef.collection("drafts").doc(taskId).get(), db.collection("billing").doc(billingWorkspaceId("project", pid)).get()]);
    if (!pSnap.exists || !tSnap.exists) return res.status(404).json({ error: "Không tìm thấy nhóm hoặc phần bài" });
    const project = pSnap.data();
    if (!(project.memberIds || []).includes(uid)) return res.status(403).json({ error: "Bạn không ở trong nhóm này" });
    if (project.members?.[uid]?.role === "teacher") return res.status(403).json({ error: "ONTA AI dành cho thành viên làm bài" });
    const bill = bSnap.data();
    if (!(bill?.tier === "pro" && (bill.untilMs || 0) > Date.now())) return res.status(402).json({ error: "ONTA AI thuộc gói Pro của nhóm – nhóm trưởng nâng cấp để cả nhóm dùng.", code: "need_pro" });

    // Giới hạn lượt: mỗi nhóm / mỗi người mỗi ngày (giữ chi phí trong tầm kiểm soát)
    const day = vnDay();
    const uRef = db.collection("aiUsage").doc(`${pid}_${day}`);
    let used = 0;
    const okQuota = await db.runTransaction(async t => {
      const u = (await t.get(uRef)).data() || {};
      used = u.count || 0;
      if (used >= limit() || (u.by?.[uid] || 0) >= AI_USER_LIMIT) return false;
      t.set(uRef, { pid, day, count: FieldValue.increment(1), [`by.${uid}`]: FieldValue.increment(1), [`modes.${mode}`]: FieldValue.increment(1), at: new Date().toISOString() }, { merge: true });
      return true;
    });
    if (!okQuota) return res.status(429).json({ error: `Nhóm đã dùng hết lượt ONTA AI hôm nay (${limit()} lượt / nhóm, ${AI_USER_LIMIT} lượt / người). Mai dùng tiếp nhé.`, code: "quota" });

    const tasksSnap = await pRef.collection("tasks").get();
    const parts = tasksSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(t => !t.deferred).sort((a, b) => (a.order ?? 99) - (b.order ?? 99)).map(t => ({ title: t.title, status: STATUS_VI[t.status] || t.status }));
    const reqSnap = await pRef.collection("requirements").limit(40).get().catch(() => ({ docs: [] }));
    const reqs = reqSnap.docs.map(d => d.data()).filter(r => r.text);
    const context = buildContext({ project, task: tSnap.data(), parts, reqs, draft: dSnap.exists ? dSnap.data() : null });

    const client = new Anthropic();
    let r;
    try { r = await callClaude(client, { mode, context, prompt: body.prompt }); }
    catch (e) {
      await uRef.set({ count: FieldValue.increment(-1), [`by.${uid}`]: FieldValue.increment(-1) }, { merge: true }).catch(() => {}); // lỗi phía AI: trả lại lượt
      if (e instanceof Anthropic.AuthenticationError) return res.status(503).json({ error: "Khoá AI trên máy chủ không hợp lệ – báo quản trị ONTA.", code: "bad_key" });
      if (e instanceof Anthropic.RateLimitError || e instanceof Anthropic.InternalServerError) return res.status(503).json({ error: "ONTA AI đang bận – thử lại sau ít phút." });
      throw e;
    }
    if (r.refused) return res.status(200).json({ ok: false, error: "ONTA AI không trả lời yêu cầu này. Hãy hỏi về nội dung phần bài." });
    if (!r.data) return res.status(502).json({ error: "ONTA AI trả kết quả không đọc được – thử lại." });

    const at = new Date().toISOString();
    const note = { result: r.data, at, by: uid, ...(mode === "write" || mode === "chat" ? { prompt: String(body.prompt || "").slice(0, 500) } : {}) };
    await pRef.collection("aiNotes").doc(taskId).set({ [mode]: note, updatedAt: at }, { merge: true });
    await db.collection("events").doc().set({ type: "ai_use", pid, uid, meta: mode, at }).catch(() => {});
    return res.status(200).json({ ok: true, mode, ...note, remaining: Math.max(0, limit() - used - 1), truncated: r.truncated || false });
  } catch (e) {
    return res.status(500).json({ error: "ONTA AI gặp lỗi – thử lại sau.", detail: String(e?.message || e).slice(0, 160) });
  }
}
