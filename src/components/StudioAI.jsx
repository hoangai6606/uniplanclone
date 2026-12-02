// Sẵn sàng nộp – khung ONTA AI (cột trái theo thiết kế): hỗ trợ hoàn thiện phần đang chọn ở cột "Các phần của bài".
// AI chạy ở máy chủ (Pro); kết quả lưu theo phần để cả nhóm xem lại không tốn lượt.
// Mọi kết quả ghi rõ "AI gợi ý"; chèn vào bài / lưu nguồn là do người dùng bấm, không tự sửa bài.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { copyText } from "../lib/utils.js";
import { AI_MODES, resultText } from "../lib/aiStudio.js";
import { track as jt } from "../lib/tracker.js";
import { useAiStatus, useAiConsent, ConsentCard, ruleResult, FALLBACK_CODES, errCode } from "./AiHelpers.jsx";

/** Phần nên mở sẵn: phần của tôi chưa xong → phần chưa xong đầu tiên (không phải việc ghép bài cuối) → phần đầu. */
export const firstPart = (sections, uid) => {
  const open = t => t.status !== "approved" && !t.final;
  return sections.find(t => t.assigneeId === uid && open(t)) || sections.find(open) || sections[0];
};
export const PART_ST = { approved: ["ok", "Đã duyệt"], submitted: ["info", "Chờ duyệt"], changes: ["bad", "Cần sửa"], doing: ["doing", "Đang làm"], help: ["bad", "Cần hỗ trợ"], todo: ["idle", "Chưa nộp"] };

const when = iso => (iso ? new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "");
const KIND = { missing: "Thiếu ý", weak: "Lập luận yếu", offtopic: "Lệch đề", source: "Thiếu nguồn / số liệu", format: "Trình bày" };
const WRITE_CHIPS = ["Viết nháp đoạn mở đầu", "Viết tiếp đoạn cuối", "Diễn đạt lại cho học thuật hơn", "Rút gọn còn một nửa"];
const QUICK = ["Viết nháp đoạn mở đầu", "Diễn đạt lại cho học thuật hơn", "Phần này nên bổ sung ý gì?", "Phần nào của nhóm chưa xong?", "Hạn nộp là khi nào?"];
const ICON = { outline: "M4 6h16M4 12h10M4 18h7", sources: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4", write: "M4 20h4L19 9l-4-4L4 16v4z", check: "M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6l7-3zM9 12l2 2 4-4" };
const Ico = ({ d, s = 16 }) => <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const Bot = () => (
  <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true">
    <rect x="18.6" y="5" width="2.8" height="6" rx="1.4" fill="#2453d6" /><circle cx="20" cy="5" r="2.6" fill="#2453d6" />
    <rect x="3.5" y="17" width="3.5" height="8" rx="1.6" fill="#2453d6" /><rect x="33" y="17" width="3.5" height="8" rx="1.6" fill="#2453d6" />
    <rect x="7" y="11" width="26" height="20" rx="7" fill="#1e293b" /><circle cx="15" cy="21" r="3" fill="#38bdf8" /><circle cx="25" cy="21" r="3" fill="#38bdf8" />
  </svg>
);

export default function StudioAI({ project, sections, drafts, role, reqs = [], sel }) {
  const { backend, user, notify } = useApp();
  const [mode, setMode] = useState("outline");
  const [notes, setNotes] = useState({});
  const status = useAiStatus();
  const consent = useAiConsent(status);
  const [local, setLocal] = useState({}); // kết quả theo quy tắc khi AI không dùng được: { [taskId]: { [mode]: note } }
  const [busy, setBusy] = useState("");
  const [ask, setAsk] = useState("");
  const [instr, setInstr] = useState("");
  const [left, setLeft] = useState(null);
  const [menu, setMenu] = useState(false);
  const askRef = useRef(null);
  useEffect(() => backend.watchAiNotes?.(project.id, setNotes), [backend, project.id]);

  const idx = sections.findIndex(t => t.id === sel);
  const task = sections[idx];
  const label = task ? `Phần ${idx + 1}` : "";
  const full = task ? `${label} – ${task.title}` : "";
  const note = { ...(notes[sel] || {}), ...(local[sel] || {}) };
  const draft = drafts[sel] || null;
  const canEdit = role === "leader" || [user.id, "all"].includes(task?.assigneeId);
  const ready = status?.ready;

  const fallback = (m, prompt, why) => {
    const res = ruleResult(m, { project, task, draft, reqs, sections, drafts, userId: user.id, prompt });
    if (!res) { notify(`${why} ${m === "sources" ? "Tìm nguồn" : "Hỗ trợ viết"} cần AI – thử lại sau.`, "error"); return; }
    setLocal(l => ({ ...l, [task.id]: { ...(l[task.id] || {}), [m]: { result: res, at: new Date().toISOString(), rule: true, ...(prompt ? { prompt } : {}) } } }));
    if (m === "chat") setAsk("");
  };
  const run = async (m, prompt = "") => {
    if (!task || busy) return;
    setMode(m);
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
  const copy = async text => { const ok = await copyText(text); notify(ok ? "Đã sao chép kết quả" : "Không sao chép được", ok ? "success" : "error"); };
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
  const fixIssue = x => { setMode("write"); setInstr(`Sửa theo gợi ý: ${x.title}${x.fix ? ` – ${x.fix}` : ""}`); };
  const pick = q => {
    setMenu(false);
    if (/^(viết|diễn đạt|rút gọn)/i.test(q)) { setMode("write"); setInstr(q); return; }
    setAsk(q); askRef.current?.focus();
  };

  if (!sections.length) return <section className="sa"><div className="sa-empty">Nhóm chưa có phần bài nào. Tạo phần việc trước, ONTA AI sẽ hỗ trợ từng phần.</div></section>;
  const cur = mode === "chat" ? note.chat : note[mode];
  const r = cur?.result;
  const meta = AI_MODES.find(m => m.id === mode);

  return (
    <section className="sa" aria-label="ONTA AI">
      <div className="sa-ai-h">
        <span className="sa-bot"><Bot /></span>
        <div><h3>ONTA AI – Hỗ trợ hoàn thiện bài <span className="sa-beta">Beta</span></h3><p className="sa-sub">Làm việc theo từng phần, gợi ý dàn ý, tìm nguồn, hỗ trợ viết và kiểm tra nội dung.</p></div>
      </div>
      {status && !ready && !status.demo && <p className="sa-banner warn">ONTA AI chưa được bật trên máy chủ – các nút trả lời <b>theo quy tắc trên dữ liệu nhóm</b> (dàn ý mẫu, tự kiểm tra, hỏi đáp về bài nhóm). Tìm nguồn và Hỗ trợ viết cần AI.</p>}
      {status?.demo && <p className="sa-banner">Bản demo: kết quả là <b>ví dụ minh hoạ</b> để xem luồng, không phải AI thật.</p>}

      <div className="sa-modes" role="tablist">
        {AI_MODES.map(m => <button key={m.id} role="tab" aria-selected={mode === m.id} className={mode === m.id ? "on" : ""} onClick={() => setMode(m.id)}><Ico d={ICON[m.id]} s={18} />{m.label}</button>)}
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
        {busy && busy === mode ? <div className="sa-wait"><span className="ck-spin" /> ONTA AI đang {mode === "sources" ? "tìm nguồn trên mạng" : mode === "check" ? "đọc và kiểm tra phần bài" : mode === "write" ? "viết" : mode === "chat" ? "trả lời" : "lập dàn ý"} cho {label}… (10–40 giây)</div>
          : !r ? (
            <div className="sa-start">
              <div className="sa-res-h"><span className="sa-spark" aria-hidden="true">✦</span><b>{meta?.label || "Hỏi ONTA AI"} cho {full}</b></div>
              <p>{(meta?.hint || "Đặt câu hỏi ở ô bên dưới").replace(/\.?$/, ".")}{draft?.text ? ` Phần này đã viết ${draft.text.trim().split(/\s+/).length} chữ trong ONTA.` : " Phần này chưa có nội dung trong ONTA."}</p>
              {mode !== "write" && mode !== "chat" && <button className="btn btn-primary btn-small" disabled={!!busy} onClick={() => run(mode)}>{meta?.label}</button>}
            </div>
          ) : (
            <div className="sa-res">
              <div className="sa-res-h"><span className="sa-spark" aria-hidden="true">✦</span><b>{mode === "outline" ? `Gợi ý dàn ý cho ${full}` : mode === "sources" ? `Nguồn gợi ý cho ${full}` : mode === "write" ? `Bản nháp gợi ý cho ${label}` : mode === "check" ? `Kiểm tra nội dung ${full}` : `Trả lời: “${cur.prompt}”`}</b>
                <button className="sa-ic" title="Sao chép" aria-label="Sao chép kết quả" onClick={() => copy(resultText(mode, r))}><Ico d="M9 9h10v10H9zM5 15V5h10" s={20} /></button></div>
              {mode === "outline" && <ol className="sa-ol">{r.items.map((x, i) => <li key={i}><b>{x.heading}</b>{x.points.length > 0 && <ul>{x.points.map((p, j) => <li key={j}>{p}</li>)}</ul>}</li>)}</ol>}
              {mode === "sources" && (r.items.length ? <ul className="sa-src">{r.items.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a><small>{s.origin}</small><p>{s.why}</p>{canEdit && <button className="sa-link" onClick={() => saveSource(s)}>{(draft?.sources || []).some(x => x.url === s.url) ? "✓ Đã lưu" : "+ Lưu vào nguồn của phần"}</button>}</li>)}</ul> : <p className="sa-mute">Không tìm được nguồn phù hợp – thử lại hoặc nêu rõ hơn chủ đề phần.</p>)}
              {mode === "write" && <div className="sa-text">{r.text.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div>}
              {mode === "check" && <>
                <div className="sa-score"><b>{r.completeness}%</b><span>{r.summary}</span></div>
                <ul className="sa-issues">{r.issues.map((x, i) => <li key={i} className={`k-${x.kind}`}><em>{KIND[x.kind]}</em><b>{x.title}</b><p>{x.detail}</p>{x.fix && <p className="fix">→ {x.fix}</p>}{canEdit && <button className="sa-link" onClick={() => fixIssue(x)}>Nhờ ONTA AI sửa theo gợi ý này →</button>}</li>)}</ul>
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

      <form className="sa-ask" onSubmit={e => { e.preventDefault(); if (ask.trim()) run("chat", ask.trim()); }}>
        <button type="button" className="sa-plus" aria-label="Câu hỏi gợi ý" aria-expanded={menu} title="Câu hỏi gợi ý" onClick={() => setMenu(v => !v)}>+</button>
        {menu && <div className="sa-menu" role="menu">{QUICK.map(q => <button type="button" role="menuitem" key={q} onClick={() => pick(q)}>{q}</button>)}</div>}
        <input ref={askRef} value={ask} onChange={e => setAsk(e.target.value)} maxLength={1500} placeholder={`Hỏi ONTA AI về ${full}…`} aria-label="Hỏi ONTA AI" />
        <button className="sa-send" disabled={!!busy || !ask.trim()} aria-label="Gửi câu hỏi">{busy === "chat" ? <span className="ck-spin" /> : <Ico d="M4 12l16-8-6 16-2-7-8-1z" s={22} />}</button>
      </form>
      <small className="sa-foot">{status?.provider === "gemini" ? "Dùng AI miễn phí Google Gemini – Google có thể dùng nội dung gửi lên để cải thiện dịch vụ, đừng ghi thông tin cá nhân vào bài. " : ""}Chỉ gửi nội dung phần bài khi bạn bấm, không gửi tên hay email thành viên.{left !== null ? ` Còn ${left} lượt AI hôm nay.` : status?.limit ? ` Pro: ${status.limit} lượt / ngày cho cả nhóm.` : ""}</small>
    </section>
  );
}
