// ONTA AI – dùng chung cho Sẵn sàng nộp (Pro) và Bàn làm bài (Plus):
// đồng ý gửi nội dung tới AI miễn phí, và phương án dự phòng theo quy tắc khi AI chưa bật / hết lượt / quá tải.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { AI_CONSENT_V } from "../lib/aiStudio.js";

/** Trạng thái AI trên máy chủ: { ready, provider, limit, plusLimit } */
export function useAiStatus() {
  const { backend } = useApp();
  const [status, setStatus] = useState(null);
  useEffect(() => { backend.aiStatus?.().then(setStatus, () => setStatus({ ready: false })); }, [backend]);
  return status;
}

/** Đồng ý gửi nội dung tới AI miễn phí (Gemini) – lưu trong hồ sơ, máy chủ kiểm tra lại trước khi gửi. */
export function useAiConsent(status) {
  const { backend, user } = useApp();
  const [prefs, setPrefs] = useState(null);
  useEffect(() => backend.watchPreferences?.(user.id, setPrefs), [backend, user.id]);
  const need = status?.provider === "gemini" && prefs !== null && prefs?.aiConsent?.v !== AI_CONSENT_V;
  const accept = () => backend.savePreferences(user.id, { aiConsent: { v: AI_CONSENT_V, at: new Date().toISOString() } });
  return { need, accept };
}

export function ConsentCard({ onAccept }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="sa-consent" role="region" aria-label="Đồng ý dùng ONTA AI">
      <b>Trước khi dùng ONTA AI (Beta)</b>
      <ul>
        <li>ONTA AI dùng <b>Google Gemini – gói miễn phí</b>. Khi bạn bấm một nút AI, ONTA gửi <b>đề tài, yêu cầu đề bài và nội dung phần đang làm</b> tới Google để xử lý.</li>
        <li>Với gói miễn phí, <b>Google có thể dùng nội dung này để cải thiện dịch vụ</b>. Đừng đưa thông tin cá nhân (số điện thoại, mã sinh viên…) vào bài khi dùng AI.</li>
        <li>ONTA không gửi tên, email thành viên và không tự đọc toàn bộ tài liệu nhóm – chỉ gửi khi bạn bấm.</li>
        <li>AI có thể sai: kết quả luôn ghi “AI gợi ý”, bạn kiểm tra lại trước khi dùng.</li>
      </ul>
      <button className="btn btn-primary btn-small" disabled={busy} onClick={async () => { setBusy(true); try { await onAccept(); } finally { setBusy(false); } }}>{busy ? "Đang lưu…" : "Tôi đồng ý và dùng ONTA AI"}</button>
      <small>Không đồng ý? Các công cụ kiểm tra theo quy tắc của ONTA vẫn dùng bình thường.</small>
    </div>
  );
}

export { ruleResult, FALLBACK_CODES, errCode } from "../lib/aiRules.js";
import { ruleResult, FALLBACK_CODES, errCode } from "../lib/aiRules.js";

// ================= Plus – tab ONTA AI trong Bàn làm bài (Trợ lý Plus) =================
const DESK = [["outline", "Gợi ý dàn ý"], ["check", "Kiểm tra nội dung"]];
const deskText = (m, r) => (m === "outline" ? r.items.map((x, i) => `${i + 1}. ${x.heading}${x.points.length ? "\n" + x.points.map(p => `   - ${p}`).join("\n") : ""}`).join("\n") : m === "write" ? r.text : m === "chat" ? r.answer : "");
export function AiDeskTab({ project, task, draft, reqs = [], insert }) {
  const { backend, user, notify } = useApp();
  const status = useAiStatus();
  const consent = useAiConsent(status);
  const [notes, setNotes] = useState({});
  const [local, setLocal] = useState({});
  const [busy, setBusy] = useState("");
  const [mode, setMode] = useState("outline");
  const [q, setQ] = useState("");
  const [left, setLeft] = useState(null);
  useEffect(() => backend.watchAiNotes?.(project.id, setNotes), [backend, project.id]);
  const note = { ...(notes[task.id] || {}), ...local };
  const cur = note[mode];
  const fb = (m, prompt) => {
    const res = ruleResult(m, { project, task, draft, reqs, sections: [task], drafts: { [task.id]: draft }, userId: user.id, prompt });
    if (!res) { notify("Hỗ trợ viết cần AI – thử lại sau.", "error"); return; }
    setLocal(l => ({ ...l, [m]: { result: res, at: new Date().toISOString(), rule: true, ...(prompt ? { prompt } : {}) } }));
  };
  const run = async (m, prompt = "") => {
    if (busy) return;
    setMode(m);
    if (!status?.ready) { fb(m, prompt); return; }
    if (consent.need) { notify("Bấm “Tôi đồng ý” trước khi dùng ONTA AI.", "info"); return; }
    setBusy(m);
    try { const r = await backend.aiRun({ pid: project.id, taskId: task.id, mode: m, prompt }); setLeft(r.remaining ?? null); setLocal(l => { const x = { ...l }; delete x[m]; return x; }); if (m === "chat" || m === "write") setQ(""); }
    catch (e) { if (FALLBACK_CODES.includes(errCode(e))) { notify(`${e.message} ONTA trả lời tạm bằng quy tắc.`, "info"); fb(m, prompt); } else notify(e?.message || "ONTA AI gặp lỗi – thử lại sau.", "error"); }
    finally { setBusy(""); }
  };
  const r = cur?.result;
  return (
    <div className="as-body as-ai">
      {status && !status.ready && !status.demo && <p className="as-why">ONTA AI chưa bật – các nút dưới trả lời theo quy tắc trên dữ liệu nhóm.</p>}
      {status?.demo && <p className="as-why">Bản demo: kết quả là ví dụ minh hoạ, không phải AI thật.</p>}
      {consent.need && <ConsentCard onAccept={consent.accept} />}
      <div className="as-ai-btns">{DESK.map(([m, t]) => <button key={m} className={`btn btn-small ${mode === m ? "btn-primary" : "btn-outline"}`} disabled={!!busy} onClick={() => run(m)}>{busy === m ? "Đang chạy…" : t}</button>)}</div>
      <form className="as-ai-ask" onSubmit={e => { e.preventDefault(); if (q.trim()) run(/^(viết|viet|diễn đạt|rút gọn|sửa)/i.test(q.trim()) ? "write" : "chat", q.trim()); }}>
        <input value={q} onChange={e => setQ(e.target.value)} maxLength={1500} placeholder="Hỏi hoặc nhờ viết, VD: “viết đoạn mở đầu”, “ý 2 nên phân tích gì?”" aria-label="Hỏi ONTA AI" />
        <button className="btn btn-primary btn-small" disabled={!!busy || !q.trim()}>{busy === "chat" || busy === "write" ? "…" : "Gửi"}</button>
      </form>
      {r && (
        <div className="as-ai-res">
          {mode === "check" ? <>
            <b>{r.completeness}% · {r.summary}</b>
            <ul>{r.issues.map((x, i) => <li key={i}><b>{x.title}</b> – {x.fix || x.detail}</li>)}</ul>
          </> : <div className="as-ai-text">{deskText(mode, r).split(/\n/).map((l, i) => <p key={i}>{l}</p>)}</div>}
          <small>{cur.rule ? "ONTA trả lời theo quy tắc – không phải AI" : cur.demo ? "Ví dụ minh hoạ" : "AI gợi ý – kiểm tra lại trước khi dùng"}{left !== null ? ` · còn ${left} lượt hôm nay` : ""}</small>
          {mode !== "check" && insert && <button className="btn btn-outline btn-small" onClick={() => insert(deskText(mode, r), "end")}>Chèn vào phần bài</button>}
        </div>
      )}
      {!r && !consent.need && <p className="as-why">ONTA AI đọc đề tài, yêu cầu đề bài và phần bạn đang viết (chỉ khi bạn bấm). Plus: {status?.plusLimit || 5} lượt / ngày; nhóm Pro dùng chung {status?.limit || 20} lượt / ngày.</p>}
    </div>
  );
}
