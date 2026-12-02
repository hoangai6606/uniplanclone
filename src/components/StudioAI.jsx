// Sẵn sàng nộp – khu ONTA AI (theo thiết kế): Các phần của bài | ONTA AI hỗ trợ hoàn thiện phần đang chọn | Gợi ý + tiến độ phần.
// AI thật (Claude) chạy ở máy chủ, chỉ cho nhóm Pro; kết quả lưu theo phần để cả nhóm xem lại không tốn lượt.
// Mọi kết quả ghi rõ "AI gợi ý"; chèn vào bài / lưu nguồn là do người dùng bấm, không tự sửa bài.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { copyText } from "../lib/utils.js";
import { AI_MODES, resultText, suggestionsOf } from "../lib/aiStudio.js";
import { track as jt } from "../lib/tracker.js";
import { useAiStatus, useAiConsent, ConsentCard, ruleResult, FALLBACK_CODES, errCode } from "./AiHelpers.jsx";

const ST = { approved: ["ok", "Đã duyệt"], submitted: ["info", "Chờ duyệt"], changes: ["bad", "Cần sửa"], doing: ["doing", "Đang làm"], help: ["bad", "Cần hỗ trợ"], todo: ["idle", "Chưa nộp"] };
const when = iso => (iso ? new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "");
const KIND = { missing: "Thiếu ý", weak: "Lập luận yếu", offtopic: "Lệch đề", source: "Thiếu nguồn / số liệu", format: "Trình bày" };
const WRITE_CHIPS = ["Viết nháp đoạn mở đầu", "Viết tiếp đoạn cuối", "Diễn đạt lại cho học thuật hơn", "Rút gọn còn một nửa"];
const ICON = { outline: "M4 6h16M4 12h10M4 18h7", sources: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4", write: "M4 20h4L19 9l-4-4L4 16v4z", check: "M5 12l4 4L19 6" };
const Ico = ({ d }) => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

export default function StudioAI({ project, sections, drafts, role, reqs = [] }) {
  const { backend, user, notify, forecasts } = useApp();
  const open = t => t.status !== "approved" && !t.final; // ưu tiên phần nội dung, không phải việc ghép bài cuối
  const mineFirst = sections.find(t => t.assigneeId === user.id && open(t)) || sections.find(open) || sections[0];
  const [sel, setSel] = useState(mineFirst?.id || "");
  useEffect(() => { if (!sections.some(t => t.id === sel) && mineFirst) setSel(mineFirst.id); }, [sections, sel, mineFirst]);
  const [mode, setMode] = useState("outline");
  const [notes, setNotes] = useState({});
  const status = useAiStatus();
  const consent = useAiConsent(status);
  const [local, setLocal] = useState({}); // kết quả theo quy tắc khi AI không dùng được: { [taskId]: { [mode]: note } }
  const [busy, setBusy] = useState("");
  const [ask, setAsk] = useState("");
  const [instr, setInstr] = useState("");
  const [left, setLeft] = useState(null);
  useEffect(() => backend.watchAiNotes?.(project.id, setNotes), [backend, project.id]);

  const idx = sections.findIndex(t => t.id === sel);
  const task = sections[idx];
  const label = task ? `Phần ${idx + 1}` : "";
  const note = { ...(notes[sel] || {}), ...(local[sel] || {}) };
  const draft = drafts[sel] || null;
  const canEdit = role === "leader" || [user.id, "all"].includes(task?.assigneeId);
  const check = note.check?.result || null;
  const sugg = useMemo(() => suggestionsOf(check), [check]);
  const prog = check ? check.completeness : Math.round((forecasts[project.id]?.tasks?.[sel]?.progress || (task?.status === "approved" ? 1 : 0)) * 100);
  const ready = status?.ready;

  const fallback = (m, prompt, why) => {
    const res = ruleResult(m, { project, task, draft, reqs, sections, drafts, userId: user.id, prompt });
    if (!res) { notify(`${why} ${m === "sources" ? "Tìm nguồn" : "Hỗ trợ viết"} cần AI – thử lại sau.`, "error"); return; }
    setLocal(l => ({ ...l, [task.id]: { ...(l[task.id] || {}), [m]: { result: res, at: new Date().toISOString(), rule: true, ...(prompt ? { prompt } : {}) } } }));
    if (m === "chat") setAsk("");
  };
  const run = async (m, prompt = "") => {
    if (!task || busy) return;
    if (!ready) { fallback(m, prompt, "ONTA AI chưa bật."); return; }
    if (consent.need) { notify("Bấm “Tôi đồng ý” ở khung ONTA AI trước khi dùng.", "info"); return; }
    setBusy(m);
    try {
      const r = await backend.aiRun({ pid: project.id, taskId: task.id, mode: m, prompt });
      setLeft(r.remaining ?? null);
      setLocal(l => { const x = { ...(l[task.id] || {}) }; delete x[m]; return { ...l, [task.id]: x }; });
      jt("ai_use", { meta: m });
      if (m === "chat") setAsk("");
      if (r.truncated) notify("Kết quả dài nên bị cắt bớt – hỏi cụ thể hơn để có câu trả lời đầy đủ.", "info");
    } catch (e) {
      if (FALLBACK_CODES.includes(errCode(e))) { notify(`${e.message} ONTA trả lời tạm bằng quy tắc.`, "info"); fallback(m, prompt, e.message); }
      else notify(e?.message || "ONTA AI gặp lỗi – thử lại sau.", "error");
    }
    finally { setBusy(""); }
  };
  const copy = async (text, what = "kết quả") => { const ok = await copyText(text); notify(ok ? `Đã sao chép ${what}` : "Không sao chép được", ok ? "success" : "error"); };
  const appendToDraft = async (text, what) => {
    try { await backend.saveDraft(project.id, task.id, { text: `${draft?.text ? `${draft.text.trimEnd()}\n\n` : ""}${text}`, updatedBy: user.id }); notify(`Đã thêm ${what} vào cuối ${label} – mở Tài liệu chung để chỉnh sửa.`, "success"); }
    catch (e) { notify(e?.message || "Không lưu được vào bài", "error"); }
  };
  const saveSource = async s => {
    const list = draft?.sources || [];
    if (list.some(x => x.url === s.url)) { notify("Nguồn này đã có trong phần bài", "info"); return; }
    try { await backend.saveDraft(project.id, task.id, { sources: [...list, { title: s.title, origin: s.origin, excerpt: s.why, url: s.url, at: new Date().toISOString(), by: user.id, ai: true }], updatedBy: user.id }); notify(`Đã lưu nguồn vào ${label}`, "success"); }
    catch (e) { notify(e?.message || "Không lưu được nguồn", "error"); }
  };
  const fromSuggestion = s => { setMode("write"); setInstr(`Sửa theo gợi ý: ${s.title} – ${s.detail}`); };

  if (!sections.length) return <div className="sa-empty">Nhóm chưa có phần bài nào. Tạo phần việc trước, ONTA AI sẽ hỗ trợ từng phần.</div>;
  const cur = mode === "chat" ? note.chat : note[mode];
  const r = cur?.result;

  return (
    <div className="sa">
      {status && !ready && <p className="sa-banner warn">ONTA AI chưa được bật trên máy chủ – trong lúc chờ, các nút bên dưới trả lời <b>theo quy tắc trên dữ liệu nhóm</b> (dàn ý mẫu, tự kiểm tra, hỏi đáp về bài nhóm). Tìm nguồn và Hỗ trợ viết cần AI.</p>}
      {status?.demo && <p className="sa-banner">Bản demo: kết quả là <b>ví dụ minh hoạ</b> để xem luồng, không phải AI thật. Bản chính dùng AI đọc đúng nội dung phần bài của nhóm.</p>}
      <div className="sa-grid">
        <section className="sa-col sa-parts" aria-label="Các phần của bài">
          <h4>Các phần của bài ({sections.length})</h4>
          <ul>
            {sections.map((t, i) => {
              const [tone, txt] = ST[t.status] || ST.todo;
              return (
                <li key={t.id}><button className={t.id === sel ? "on" : ""} aria-pressed={t.id === sel} onClick={() => setSel(t.id)}>
                  <i className={`sa-dot ${t.status === "approved" ? "done" : t.id === sel ? "cur" : ""}`} aria-hidden="true">{t.status === "approved" ? "✓" : ""}</i>
                  <span>Phần {i + 1} – {t.title}</span>
                  <em className={`sa-st ${tone}`}>{txt}</em>
                </button></li>
              );
            })}
          </ul>
        </section>

        <section className="sa-col sa-ai" aria-label="ONTA AI">
          <div className="sa-ai-h"><span className="sa-bot" aria-hidden="true">🤖</span><h4>ONTA AI – Hỗ trợ hoàn thiện {label}</h4><span className="sa-beta">Beta</span></div>
          <p className="sa-sub">{task?.title}{draft?.text ? ` · đã viết ${draft.text.trim().split(/\s+/).length} chữ` : " · chưa có nội dung trong ONTA"}</p>
          <div className="sa-modes" role="tablist">
            {AI_MODES.map(m => <button key={m.id} role="tab" aria-selected={mode === m.id} className={mode === m.id ? "on" : ""} onClick={() => setMode(m.id)}><Ico d={ICON[m.id]} />{m.label}</button>)}
          </div>

          {mode === "write" && (
            <div className="sa-instr">
              <div className="sa-chips">{WRITE_CHIPS.map(c => <button key={c} className={instr === c ? "on" : ""} onClick={() => setInstr(c)}>{c}</button>)}</div>
              <div className="sa-row">
                <input value={instr} onChange={e => setInstr(e.target.value)} maxLength={1500} placeholder="Hoặc nhập yêu cầu, VD: viết đoạn phân tích đối thủ cạnh tranh" aria-label="Yêu cầu viết" />
                <button className="btn btn-primary btn-small" disabled={!!busy || !instr.trim()} onClick={() => run("write", instr.trim())}>{busy === "write" ? "Đang viết…" : "Viết"}</button>
              </div>
            </div>
          )}

          {consent.need && <ConsentCard onAccept={consent.accept} />}
          <div className="sa-out" aria-live="polite">
            {busy && busy === mode ? <div className="sa-wait"><span className="ck-spin" /> ONTA AI đang {mode === "sources" ? "tìm nguồn trên mạng" : mode === "check" ? "đọc và kiểm tra phần bài" : mode === "write" ? "viết" : mode === "chat" ? "trả lời" : "lập dàn ý"}… (10–40 giây)</div>
              : !r ? (
                <div className="sa-start">
                  <b>{AI_MODES.find(m => m.id === mode)?.label || "Hỏi ONTA AI"} cho {label}</b>
                  <p>{AI_MODES.find(m => m.id === mode)?.hint || "Đặt câu hỏi ở ô bên dưới."}</p>
                  {mode !== "write" && mode !== "chat" && <button className="btn btn-primary btn-small" disabled={!!busy} onClick={() => run(mode)}>{AI_MODES.find(m => m.id === mode)?.label}</button>}
                </div>
              ) : (
                <div className="sa-res">
                  <div className="sa-res-h"><b>{mode === "outline" ? `Gợi ý dàn ý cho ${label} – ${task.title}` : mode === "sources" ? `Nguồn gợi ý cho ${label}` : mode === "write" ? "Bản nháp gợi ý" : mode === "check" ? `Kiểm tra nội dung ${label}` : `Trả lời: “${cur.prompt}”`}</b>
                    <button className="sa-ic" title="Sao chép" aria-label="Sao chép" onClick={() => copy(resultText(mode, r))}>⧉</button></div>
                  {mode === "outline" && <ol className="sa-ol">{r.items.map((x, i) => <li key={i}><b>{x.heading}</b>{x.points.length > 0 && <ul>{x.points.map((p, j) => <li key={j}>{p}</li>)}</ul>}</li>)}</ol>}
                  {mode === "sources" && (r.items.length ? <ul className="sa-src">{r.items.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a><small>{s.origin}</small><p>{s.why}</p>{canEdit && <button className="sa-link" onClick={() => saveSource(s)}>{(draft?.sources || []).some(x => x.url === s.url) ? "✓ Đã lưu" : "+ Lưu vào nguồn của phần"}</button>}</li>)}</ul> : <p className="sa-mute">Không tìm được nguồn phù hợp – thử lại hoặc nêu rõ hơn chủ đề phần.</p>)}
                  {mode === "write" && <div className="sa-text">{r.text.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div>}
                  {mode === "check" && <>
                    <div className="sa-score"><b>{r.completeness}%</b><span>{r.summary}</span></div>
                    <ul className="sa-issues">{r.issues.map((x, i) => <li key={i} className={`k-${x.kind}`}><em>{KIND[x.kind]}</em><b>{x.title}</b><p>{x.detail}</p>{x.fix && <p className="fix">→ {x.fix}</p>}</li>)}</ul>
                    {r.strengths.length > 0 && <p className="sa-good">✓ {r.strengths.join(" · ")}</p>}
                  </>}
                  {mode === "chat" && <div className="sa-text">{r.answer.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div>}
                  {r.note && <p className="sa-mute">{r.note}</p>}
                  <div className="sa-res-f">
                    <small>{cur.rule ? "ONTA trả lời theo quy tắc trên dữ liệu nhóm – không phải AI" : cur.demo ? "Ví dụ minh hoạ" : cur.provider === "gemini" ? "AI gợi ý (Gemini)" : "AI gợi ý"} · {when(cur.at)}{cur.rule ? "" : " – kiểm tra lại trước khi dùng"}</small>
                    <span>
                      {canEdit && (mode === "outline" || mode === "write" || mode === "chat") && <button className="btn btn-outline btn-small" onClick={() => appendToDraft(resultText(mode, r), mode === "outline" ? "dàn ý" : "đoạn gợi ý")}>Thêm vào cuối bài</button>}
                      {mode !== "write" && mode !== "chat" && <button className="btn btn-outline btn-small" disabled={!!busy} onClick={() => run(mode)}>Làm lại</button>}
                    </span>
                  </div>
                </div>
              )}
          </div>

          <form className="sa-ask" onSubmit={e => { e.preventDefault(); if (ask.trim()) { setMode("chat"); run("chat", ask.trim()); } }}>
            <input value={ask} onChange={e => setAsk(e.target.value)} maxLength={1500} placeholder="Hỏi ONTA AI về phần việc này…" aria-label="Hỏi ONTA AI" />
            <button className="btn btn-primary" disabled={!!busy || !ask.trim()} aria-label="Gửi câu hỏi">{busy === "chat" ? "…" : "➤"}</button>
          </form>
          <small className="sa-foot">{status?.provider === "gemini" ? "Dùng AI miễn phí Google Gemini – Google có thể dùng nội dung gửi lên để cải thiện dịch vụ, đừng ghi thông tin cá nhân vào bài. " : ""}Nội dung phần bài được gửi tới AI để xử lý, không gửi tên hay email thành viên.{left !== null ? ` Còn ${left} lượt AI hôm nay.` : status?.limit ? ` Pro: ${status.limit} lượt / ngày cho cả nhóm · Plus: ${status.plusLimit || 5} lượt / ngày mỗi người.` : ""}</small>
        </section>

        <aside className="sa-col sa-side" aria-label="Gợi ý từ ONTA AI">
          <div className="sa-card">
            <h4>Gợi ý từ ONTA AI</h4>
            {sugg.length ? sugg.map((s, i) => (
              <button key={i} className={`sa-sug t-${s.tone}`} onClick={() => fromSuggestion(s)} title="Nhờ ONTA AI sửa theo gợi ý này">
                <i aria-hidden="true">{s.tone === "warn" ? "⚠" : s.tone === "ok" ? "✓" : "💡"}</i><span><b>{s.title}</b><small>{s.detail}</small></span><em aria-hidden="true">›</em>
              </button>
            )) : <div className="sa-sug-empty"><p>Bấm <b>Kiểm tra nội dung</b> để ONTA AI đọc {label} và chỉ ra chỗ cần bổ sung.</p><button className="btn btn-outline btn-small" disabled={!!busy} onClick={() => { setMode("check"); run("check"); }}>{busy === "check" ? "Đang kiểm tra…" : "Kiểm tra nội dung"}</button></div>}
            {note.check && <small className="sa-mute">Theo lần kiểm tra {when(note.check.at)}{draft?.updatedAt && draft.updatedAt > note.check.at ? " – bài đã sửa sau đó, nên kiểm tra lại" : ""}</small>}
          </div>
          <div className="sa-card">
            <h4>Tiến độ hoàn thiện {label.toLowerCase()}</h4>
            <div className="sa-prog"><span><i style={{ width: `${prog}%` }} /></span><b>{prog}%</b></div>
            <small className="sa-mute">{check ? (note.check?.rule ? "Theo ONTA tự kiểm tra (quy tắc)" : "Theo ONTA AI kiểm tra nội dung") : "Theo tiến độ người làm cập nhật"}</small>
          </div>
        </aside>
      </div>
    </div>
  );
}
