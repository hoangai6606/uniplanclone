// Cột phải của "Bản làm bài chung": tab ONTA AI (gợi ý cho mục đang viết, áp dụng gợi ý, hỏi kèm đoạn chọn / tìm web)
// và tab Ghi chú & Bình luận (theo phần, trích đoạn, đánh dấu đã xử lý) + các khung thu gọn (kiểm tra, thứ tự ghép, nguồn).
// Kết quả AI luôn ghi rõ nguồn gốc; chỉ chèn vào bài khi người dùng bấm.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar } from "./ui.jsx";
import { memberName } from "../lib/task.js";
import { copyText } from "../lib/utils.js";
import { resultText, suggestionsOf } from "../lib/aiStudio.js";
import { textToHtml } from "../lib/richDoc.js";
import { track as jt } from "../lib/tracker.js";
import { useAiStatus, useAiConsent, ConsentCard, ruleResult, FALLBACK_CODES, errCode } from "./AiHelpers.jsx";

/** Phần nên mở sẵn: phần của tôi chưa xong → phần chưa xong đầu tiên (không phải việc ghép bài cuối) → phần đầu. */
export const firstPart = (sections, uid) => {
  const open = t => t.status !== "approved" && !t.final;
  return sections.find(t => t.assigneeId === uid && open(t)) || sections.find(open) || sections[0];
};
export const PART_ST = { approved: ["ok", "Đã duyệt"], submitted: ["info", "Chờ duyệt"], changes: ["bad", "Cần sửa"], doing: ["doing", "Đang làm"], help: ["bad", "Cần hỗ trợ"], todo: ["idle", "Chưa làm"] };

const when = iso => (iso ? new Date(iso).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "");
const KIND = { missing: "Thiếu ý", weak: "Lập luận yếu", offtopic: "Lệch đề", source: "Thiếu nguồn / số liệu", format: "Trình bày" };
const QUICK = [["outline", "Gợi ý dàn ý"], ["sources", "Tìm nguồn"], ["write", "Viết tiếp"], ["check", "Kiểm tra logic"]];
const TITLE = { outline: "Gợi ý dàn ý", sources: "Nguồn gợi ý", write: "Bản nháp gợi ý", check: "Kiểm tra nội dung", chat: "Trả lời" };
const I = ({ d, s = 18 }) => <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const SPARK = "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z";
const TIP_ICON = { warn: "💡", idea: "📊", ok: "📘" };

// ================= ONTA AI =================
function AiTab({ project, sections, drafts, reqs, task, label, canEdit, editorRef, selText }) {
  const { backend, user, notify } = useApp();
  const status = useAiStatus();
  const consent = useAiConsent(status);
  const [notes, setNotes] = useState({});
  const [local, setLocal] = useState({});
  const [busy, setBusy] = useState("");
  const [shown, setShown] = useState(""); // chế độ kết quả đang xem
  const [ask, setAsk] = useState("");
  const [attach, setAttach] = useState(false);
  const [web, setWeb] = useState(false);
  const [left, setLeft] = useState(null);
  useEffect(() => backend.watchAiNotes?.(project.id, setNotes), [backend, project.id]);
  useEffect(() => { setShown(""); setAttach(false); }, [task?.id]);
  const sel = task?.id;
  const note = { ...(notes[sel] || {}), ...(local[sel] || {}) };
  const draft = drafts[sel] || null;
  const tips = useMemo(() => suggestionsOf(note.check?.result || null).filter(t => t.tone !== "ok").slice(0, 3), [note.check]);
  const ready = status?.ready;

  const fallback = (m, prompt, why) => {
    const res = ruleResult(m, { project, task, draft, reqs, sections, drafts, userId: user.id, prompt });
    if (!res) { notify(`${why} ${m === "sources" ? "Tìm nguồn" : "Viết"} cần AI – thử lại sau ít phút.`, "error"); return false; }
    setLocal(l => ({ ...l, [sel]: { ...(l[sel] || {}), [m]: { result: res, at: new Date().toISOString(), rule: true, ...(prompt ? { prompt } : {}) } } }));
    return true;
  };
  const run = async (m, prompt = "") => {
    if (!task || busy) return;
    setShown(m);
    if (!ready) { if (fallback(m, prompt, "ONTA AI chưa bật.")) setAsk(""); return; }
    if (consent.need) { notify("Bấm “Tôi đồng ý” trước khi dùng ONTA AI.", "info"); return; }
    setBusy(m);
    try {
      const r = await backend.aiRun({ pid: project.id, taskId: sel, mode: m, prompt });
      setLeft(r.remaining ?? null);
      setLocal(l => { const x = { ...(l[sel] || {}) }; delete x[m]; return { ...l, [sel]: x }; });
      jt("ai_use", { meta: m });
      setAsk(""); setAttach(false);
      if (r.truncated) notify("Kết quả dài nên bị cắt bớt – hỏi cụ thể hơn.", "info");
    } catch (e) {
      if (FALLBACK_CODES.includes(errCode(e))) { notify(`${e.message} ONTA trả lời tạm bằng quy tắc.`, "info"); fallback(m, prompt, e.message); }
      else notify(e?.message || "ONTA AI gặp lỗi – thử lại sau.", "error");
    } finally { setBusy(""); }
  };
  const apply = () => run("write", `Viết lại / bổ sung ${label} theo các gợi ý sau, giữ ý đúng đã có:\n${tips.map((t, i) => `${i + 1}. ${t.title}: ${t.detail}`).join("\n")}`);
  const send = e => {
    e.preventDefault();
    const q = ask.trim();
    if (!q) return;
    const withSel = attach && selText ? `ĐOẠN ĐANG CHỌN TRONG BÀI: «${selText}»\n` : "";
    if (web) run("sources", q);
    else run(/^(viết|diễn đạt|rút gọn|sửa|mở rộng|viết lại)/i.test(q) ? "write" : "chat", `${withSel}${q}`);
  };
  const insert = (text, replace) => {
    const ok = editorRef.current?.insertHtml(textToHtml(text), { replace, block: !replace });
    notify(ok ? `Đã chèn vào ${label} – kiểm tra lại trước khi nộp.` : "Bạn không có quyền sửa phần này.", ok ? "success" : "error");
  };
  const saveSource = async s => {
    const list = draft?.sources || [];
    if (list.some(x => x.url === s.url)) { notify("Nguồn này đã có trong phần bài", "info"); return; }
    try { await backend.saveDraft(project.id, sel, { sources: [...list, { title: s.title, origin: s.origin, excerpt: s.why, url: s.url, at: new Date().toISOString(), by: user.id, ai: true }], updatedBy: user.id }); notify(`Đã lưu nguồn vào ${label} – chèn trích dẫn bằng “Thêm từ nguồn”.`, "success"); }
    catch (e) { notify(e?.message || "Không lưu được nguồn", "error"); }
  };

  const cur = shown ? note[shown] : null;
  const r = cur?.result;
  return (
    <div className="da-ai">
      <div className="da-card">
        <div className="da-hd"><span className="da-spark"><I d={SPARK} s={26} /></span><div><b>ONTA AI <span className="sa-beta">Beta</span></b><small>Hiểu ngữ cảnh bài · Gợi ý cải thiện · Kiểm tra logic</small></div></div>
        {status && !ready && !status.demo && <p className="da-warn">ONTA AI chưa bật – ONTA trả lời theo quy tắc trên dữ liệu nhóm (không phải AI).</p>}
        {status?.demo && <p className="da-note">Bản demo: kết quả là ví dụ minh hoạ, không phải AI thật.</p>}
        {consent.need && <ConsentCard onAccept={consent.accept} />}
        <b className="da-sub">Gợi ý cho mục đang viết</b>
        {tips.length ? <>
          <ul className="da-tips">{tips.map((t, i) => <li key={i}><span aria-hidden="true">{TIP_ICON[t.tone] || "💡"}</span><p><b>{t.title}</b>{t.detail ? ` – ${t.detail}` : ""}</p></li>)}</ul>
          <small className="da-mute">Theo lần kiểm tra {when(note.check.at)}{draft?.updatedAt && draft.updatedAt > note.check.at ? " · bài đã sửa sau đó" : ""}{note.check.rule ? " · theo quy tắc, không phải AI" : ""}</small>
          <div className="da-row">{canEdit && <button className="btn btn-soft btn-small" disabled={!!busy} onClick={apply}>✎ {busy === "write" ? "Đang viết…" : "Áp dụng gợi ý"}</button>}<button className="da-link" disabled={!!busy} onClick={() => run("check")}>{busy === "check" ? "Đang kiểm tra…" : "Kiểm tra lại"}</button></div>
        </> : <div className="da-empty"><p>ONTA AI đọc {label} và chỉ ra chỗ nên bổ sung: thiếu ý, thiếu số liệu, thiếu nguồn, lệch đề.</p><button className="btn btn-soft btn-small" disabled={!!busy || !task} onClick={() => run("check")}>{busy === "check" ? "Đang đọc bài…" : `Phân tích ${label}`}</button></div>}
        <div className="da-quick">{QUICK.map(([m, t]) => <button key={m} className={shown === m ? "on" : ""} disabled={!!busy || !task} onClick={() => (note[m] && shown !== m ? setShown(m) : run(m, m === "write" ? "Viết tiếp đoạn sau nội dung hiện có, đúng mạch bài." : ""))}>{busy === m ? "…" : t}</button>)}</div>
      </div>

      {busy && <div className="da-wait"><span className="ck-spin" /> ONTA AI đang {busy === "sources" ? "tìm nguồn trên mạng" : busy === "check" ? "đọc và kiểm tra" : busy === "write" ? "viết" : busy === "chat" ? "trả lời" : "lập dàn ý"}… (10–40 giây)</div>}
      {!busy && r && (
        <div className="da-res" aria-live="polite">
          <div className="da-res-h"><b>{TITLE[shown]}{shown === "chat" && cur.prompt ? `: “${cur.prompt.replace(/^ĐOẠN ĐANG CHỌN[^\n]*\n/, "").slice(0, 80)}”` : ""}</b><button className="da-x" aria-label="Sao chép" title="Sao chép" onClick={async () => { const ok = await copyText(resultText(shown, r)); notify(ok ? "Đã sao chép" : "Không sao chép được", ok ? "success" : "error"); }}>⧉</button><button className="da-x" aria-label="Đóng kết quả" onClick={() => setShown("")}>×</button></div>
          {shown === "outline" && <ol className="sa-ol">{r.items.map((x, i) => <li key={i}><b>{x.heading}</b>{x.points.length > 0 && <ul>{x.points.map((p, j) => <li key={j}>{p}</li>)}</ul>}</li>)}</ol>}
          {shown === "sources" && (r.items.length ? <ul className="sa-src">{r.items.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a><small>{s.origin}</small><p>{s.why}</p>{canEdit && <button className="sa-link" onClick={() => saveSource(s)}>{(draft?.sources || []).some(x => x.url === s.url) ? "✓ Đã lưu" : "+ Lưu vào nguồn của phần"}</button>}</li>)}</ul> : <p className="da-mute">Không tìm được nguồn phù hợp – nêu rõ hơn chủ đề.</p>)}
          {(shown === "write" || shown === "chat") && <div className="sa-text">{(shown === "write" ? r.text : r.answer).split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div>}
          {shown === "check" && <>
            <div className="sa-score"><b>{r.completeness}%</b><span>{r.summary}</span></div>
            <ul className="sa-issues">{r.issues.map((x, i) => <li key={i} className={`k-${x.kind}`}><em>{KIND[x.kind]}</em><b>{x.title}</b><p>{x.detail}</p>{x.fix && <p className="fix">→ {x.fix}</p>}</li>)}</ul>
          </>}
          {r.note && <p className="da-mute">{r.note}</p>}
          <small className="da-mute">{cur.rule ? "ONTA trả lời theo quy tắc – không phải AI" : cur.demo ? "Ví dụ minh hoạ" : cur.provider === "gemini" ? "AI gợi ý (Gemini)" : "AI gợi ý"} · {when(cur.at)}{cur.rule ? "" : " – kiểm tra lại trước khi dùng"}</small>
          {canEdit && ["outline", "write", "chat"].includes(shown) && (
            <div className="da-row">
              <button className="btn btn-primary btn-small" onClick={() => insert(resultText(shown, r), false)}>Chèn vào vị trí con trỏ</button>
              {selText && shown === "write" && <button className="btn btn-outline btn-small" onClick={() => insert(r.text, true)}>Thay đoạn đang chọn</button>}
            </div>
          )}
        </div>
      )}

      <form className="da-ask" onSubmit={send}>
        {attach && selText && <span className="da-chip">Kèm đoạn: «{selText.slice(0, 70)}{selText.length > 70 ? "…" : ""}»<button type="button" aria-label="Bỏ đoạn kèm" onClick={() => setAttach(false)}>×</button></span>}
        {web && <span className="da-chip web">Tìm nguồn trên web<button type="button" aria-label="Tắt tìm web" onClick={() => setWeb(false)}>×</button></span>}
        <textarea value={ask} onChange={e => setAsk(e.target.value)} rows={2} maxLength={1500} placeholder={web ? "Chủ đề cần tìm nguồn, VD: thị phần EdTech Việt Nam 2025" : "Hỏi ONTA AI về nội dung đang viết…"} aria-label="Hỏi ONTA AI" onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) send(e); }} />
        <div className="da-ask-f">
          <button type="button" className={`da-tool ${attach ? "on" : ""}`} title={selText ? "Kèm đoạn đang chọn trong bài" : "Bôi đen một đoạn trong bài để kèm vào câu hỏi"} aria-label="Kèm đoạn đang chọn" aria-pressed={attach} onClick={() => { if (!selText) { notify("Bôi đen một đoạn trong bài trước, rồi bấm 📎 để hỏi về đoạn đó.", "info"); return; } setAttach(a => !a); }}><I d="M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7" /></button>
          <button type="button" className={`da-tool ${web ? "on" : ""}`} title="Tìm nguồn trên web (Google)" aria-label="Tìm trên web" aria-pressed={web} onClick={() => setWeb(w => !w)}><I d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z" /></button>
          <small>{left !== null ? `Còn ${left} lượt hôm nay` : status?.limit ? `${status.limit} lượt / ngày cho cả nhóm` : ""}</small>
          <button className="da-send" disabled={!!busy || !ask.trim() || !task} aria-label="Gửi"><I d="M4 12l16-8-6 16-2-7-8-1z" s={20} /></button>
        </div>
      </form>
      <small className="da-foot">{status?.provider === "gemini" ? "AI miễn phí Google Gemini – Google có thể dùng nội dung gửi lên để cải thiện dịch vụ. " : ""}Chỉ gửi nội dung phần bài khi bạn bấm, không gửi tên hay email.</small>
    </div>
  );
}

// ================= Ghi chú & Bình luận =================
function CommentsTab({ project, task, label, sections, selText, editorRef, onPick, comments }) {
  const { backend, user, notify } = useApp();
  const [text, setText] = useState("");
  const [quote, setQuote] = useState("");
  const [all, setAll] = useState(false);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setQuote(""); }, [task?.id]);
  const lead = project.leaderId === user.id;
  const list = comments.filter(c => (all || c.taskId === task?.id) && (done || !c.resolved));
  const resolvedN = comments.filter(c => (all || c.taskId === task?.id) && c.resolved).length;
  const add = async e => {
    e.preventDefault();
    if (!text.trim() || !task) return;
    setBusy(true);
    try { await backend.addDocComment(project.id, { taskId: task.id, text: text.trim().slice(0, 2000), quote: quote.slice(0, 300), by: user.id, resolved: false }); setText(""); setQuote(""); }
    catch (err) { notify(err?.message || "Không gửi được bình luận", "error"); } finally { setBusy(false); }
  };
  const resolve = c => backend.updateDocComment(project.id, c.id, { resolved: !c.resolved, resolvedBy: c.resolved ? "" : user.id, resolvedAt: c.resolved ? "" : new Date().toISOString() }).catch(err => notify(err?.message || "Không cập nhật được", "error"));
  const del = c => backend.deleteDocComment(project.id, c.id).catch(err => notify(err?.message || "Không xoá được", "error"));
  const partOf = id => { const i = sections.findIndex(s => s.id === id); return i >= 0 ? `Phần ${i + 1}` : "Phần đã xoá"; };
  return (
    <div className="da-cm">
      <form className="da-cm-new" onSubmit={add}>
        {quote ? <span className="da-chip">Về đoạn: «{quote.slice(0, 80)}{quote.length > 80 ? "…" : ""}»<button type="button" aria-label="Bỏ trích đoạn" onClick={() => setQuote("")}>×</button></span>
          : selText ? <button type="button" className="da-link" onClick={() => setQuote(selText)}>+ Gắn với đoạn đang chọn</button> : <small className="da-mute">Mẹo: bôi đen một đoạn trong bài để bình luận đúng chỗ.</small>}
        <textarea value={text} onChange={e => setText(e.target.value)} rows={3} maxLength={2000} placeholder={`Ghi chú hoặc góp ý cho ${label}…`} aria-label="Nội dung bình luận" />
        <button className="btn btn-primary btn-small" disabled={busy || !text.trim() || !task}>{busy ? "Đang gửi…" : "Gửi bình luận"}</button>
      </form>
      <div className="da-cm-filter">
        <button className={!all ? "on" : ""} onClick={() => setAll(false)}>{label || "Phần này"}</button>
        <button className={all ? "on" : ""} onClick={() => setAll(true)}>Cả bài</button>
        {resolvedN > 0 && <label><input type="checkbox" checked={done} onChange={e => setDone(e.target.checked)} /> Hiện {resolvedN} đã xử lý</label>}
      </div>
      {list.length ? <ul className="da-cm-list">{list.slice().reverse().map(c => (
        <li key={c.id} className={c.resolved ? "done" : ""}>
          <Avatar name={memberName(project, c.by)} id={c.by} size={28} />
          <div>
            <p className="da-cm-h"><b>{memberName(project, c.by)}</b><small>{when(c.at)}{all ? ` · ${partOf(c.taskId)}` : ""}</small></p>
            {c.quote && <button className="da-q" title="Tìm đoạn này trong bài" onClick={() => { if (c.taskId !== task?.id) onPick(c.taskId, c.quote); else if (!editorRef.current?.findText(c.quote)) notify("Đoạn này đã được sửa hoặc xoá khỏi bài.", "info"); }}>«{c.quote}»</button>}
            <p className="da-cm-t">{c.text}</p>
            <div className="da-cm-a">
              <button className="da-link" onClick={() => resolve(c)}>{c.resolved ? "Mở lại" : "✓ Đã xử lý"}</button>
              {(c.by === user.id || lead) && <button className="da-link bad" onClick={() => del(c)}>Xoá</button>}
              {c.resolved && c.resolvedBy && <small>{memberName(project, c.resolvedBy)} đánh dấu đã xử lý</small>}
            </div>
          </div>
        </li>
      ))}</ul> : <p className="da-mute da-cm-empty">{all ? "Chưa có bình luận nào trong bài." : `Chưa có bình luận cho ${label}.`} Góp ý ngay tại đây để nhóm không phải tìm lại trong Zalo.</p>}
    </div>
  );
}

/** Khung thu gọn ở cột phải: Kiểm tra trước khi nộp · Thứ tự ghép bài · Tài liệu & nguồn. */
export function Fold({ icon, title, badge, open, onToggle, children }) {
  return (
    <section className={`da-fold ${open ? "open" : ""}`}>
      <button className="da-fold-h" aria-expanded={open} onClick={onToggle}><I d={icon} s={22} /><b>{title}</b>{badge}<span className="da-chev" aria-hidden="true">›</span></button>
      {open && <div className="da-fold-b">{children}</div>}
    </section>
  );
}

export default function DocAside({ project, sections, drafts, reqs, task, label, canEdit, editorRef, selText, onPick, children }) {
  const { backend } = useApp();
  const [tab, setTab] = useState("ai");
  const [comments, setComments] = useState([]);
  useEffect(() => backend.watchDocComments?.(project.id, setComments), [backend, project.id]);
  const open = comments.filter(c => c.taskId === task?.id && !c.resolved).length;
  return (
    <aside className="da" aria-label="ONTA AI và bình luận">
      <div className="da-box">
        <div className="da-tabs" role="tablist">
          <button role="tab" aria-selected={tab === "ai"} className={tab === "ai" ? "on" : ""} onClick={() => setTab("ai")}><I d="M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" s={18} />ONTA AI</button>
          <button role="tab" aria-selected={tab === "cm"} className={tab === "cm" ? "on" : ""} onClick={() => setTab("cm")}><I d="M4 5h16v11H8l-4 4zM8 9h8M8 12h5" s={18} />Ghi chú & Bình luận{open > 0 && <em>{open}</em>}</button>
        </div>
        {tab === "ai" ? <AiTab project={project} sections={sections} drafts={drafts} reqs={reqs} task={task} label={label} canEdit={canEdit} editorRef={editorRef} selText={selText} />
          : <CommentsTab project={project} task={task} label={label} sections={sections} selText={selText} editorRef={editorRef} onPick={onPick} comments={comments} />}
      </div>
      {children}
    </aside>
  );
}
