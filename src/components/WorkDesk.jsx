// PLUS – Bàn làm bài: viết phần bài ngay trong nhiệm vụ, lưu nguồn, chèn trích dẫn, tự kiểm tra rồi nộp theo quy trình cũ.
// Bản nền chưa dùng AI: mọi nội dung do người viết nhập, ONTA không tự tạo nội dung hay nguồn.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "../context/AppContext.jsx";
import { memberName, canWorkOn } from "../lib/task.js";
import { formatDate, formatDateTime } from "../lib/date.js";
import { isValidUrl, normalizeUrl, uid } from "../lib/utils.js";
import { useDraft } from "../lib/draft.js";
import { searchLibrary } from "../lib/docTools.js";
import { reviewPart, insertAt, VERDICT } from "../lib/workDesk.js";

const EMPTY = { title: "", origin: "", url: "", excerpt: "", useFor: "", caution: "" };

function SourceForm({ initial, onSave, onCancel }) {
  const [f, setF] = useState({ ...EMPTY, ...initial });
  const [error, setError] = useState("");
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const save = e => {
    e.preventDefault();
    if (f.url.trim() && !isValidUrl(f.url)) { setError("Đường dẫn chưa đúng."); return; }
    onSave({ ...f, id: f.id || uid("src"), title: f.title.trim(), url: f.url.trim() ? normalizeUrl(f.url) : "" });
  };
  return (
    <form className="wd-form" onSubmit={save}>
      <label>Tên nguồn<input required value={f.title} onChange={set("title")} placeholder="Báo cáo TMĐT Việt Nam 2025" /></label>
      <label>Tác giả, tổ chức, ngày xuất bản<input value={f.origin} onChange={set("origin")} placeholder="Bộ Công Thương, 2025" /></label>
      <label>Đường dẫn truy cập<input value={f.url} onChange={set("url")} placeholder="https://…" /></label>
      <label>Đoạn thông tin liên quan<textarea rows="3" value={f.excerpt} onChange={set("excerpt")} placeholder="Chép đúng đoạn bạn định dùng" /></label>
      <label>Dùng cho phần nào của bài<input value={f.useFor} onChange={set("useFor")} /></label>
      <label>Giới hạn, điểm cần xác minh<input value={f.caution} onChange={set("caution")} placeholder="Khảo sát chỉ ở Hà Nội, dữ liệu năm 2023" /></label>
      {error && <small className="ac-err">{error}</small>}
      <div>
        <button type="button" className="btn btn-outline btn-small" onClick={onCancel}>Huỷ</button>
        <button className="btn btn-primary btn-small" disabled={!f.title.trim()}>Lưu nguồn này</button>
      </div>
    </form>
  );
}

function LibraryPick({ project, task, onPick }) {
  const { backend } = useApp();
  const [docs, setDocs] = useState([]);
  const [q, setQ] = useState(task.title);
  useEffect(() => backend.watchLibrary(project.id, list => setDocs(list.filter(d => !d.deletedAt)), () => setDocs([])), [backend, project.id]);
  const result = searchLibrary(docs, q, { limit: 3 });
  if (!docs.length) return <p className="td-muted">Thư viện nhóm chưa có tài liệu. Thêm tài liệu ở tab Thư viện để tìm được tại đây.</p>;
  return (
    <div className="wd-lib">
      <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm trong Thư viện nhóm" aria-label="Tìm trong Thư viện nhóm" />
      {!result.found && q.trim() && <p className="td-muted">Không tìm thấy trong {docs.length} tài liệu của nhóm.</p>}
      {result.hits.map(h => (
        <div key={`${h.docId}-${h.index}`} className="wd-hit">
          <b>{h.title}</b><p>{h.text}</p>
          <button className="ac-link" onClick={() => onPick({ title: h.title, origin: h.source, excerpt: h.text, libraryDocId: h.docId })}>Lưu vào nguồn của phần bài</button>
        </div>
      ))}
    </div>
  );
}

export function WorkDesk({ project, task, onClose }) {
  const { backend, actions, user, notify } = useApp();
  const canEdit = canWorkOn(project, task, user.id) && !["submitted", "approved"].includes(task.status);
  const [doc, setDoc] = useState(null);
  const [text, setText] = useDraft(`draft:${task.id}:desk`);
  const [questions, setQuestions] = useState([]);
  const [sources, setSources] = useState([]);
  const [ask, setAsk] = useState("");
  const [panel, setPanel] = useState("sources");
  const [form, setForm] = useState(null); // null | {} (thêm) | nguồn đang sửa
  const [result, setResult] = useState(null);
  const [saved, setSaved] = useState("idle"); // idle | saving | saved | error
  const [busy, setBusy] = useState(false);
  const area = useRef(null);
  const timer = useRef(null);
  const loaded = useRef(false);

  useEffect(() => backend.watchDraft(project.id, task.id, d => {
    setDoc(d || {});
    if (!loaded.current) {
      loaded.current = true;
      setQuestions(d?.questions || []);
      setSources(d?.sources || []);
      // Nháp chưa lưu trong tab này được ưu tiên hơn bản trên máy chủ
      setText(prev => prev || d?.text || "");
    }
  }, () => setDoc({})), [backend, project.id, task.id, setText]);

  const save = patch => {
    if (!canEdit) return;
    clearTimeout(timer.current);
    setSaved("saving");
    timer.current = setTimeout(async () => {
      if (navigator.onLine === false) { setSaved("error"); return; }
      try { await backend.saveDraft(project.id, task.id, { ...patch, by: user.id }); setSaved("saved"); }
      catch { setSaved("error"); }
    }, 1200);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const state = { text, questions, sources };
  const change = patch => {
    setResult(null);
    if ("text" in patch) setText(patch.text);
    if ("questions" in patch) setQuestions(patch.questions);
    if ("sources" in patch) setSources(patch.sources);
    save({ ...state, ...patch });
  };

  const addQuestion = e => { e.preventDefault(); if (ask.trim()) { change({ questions: [...questions, ask.trim()] }); setAsk(""); } };
  const saveSource = s => {
    const exists = sources.some(x => x.id === s.id);
    change({ sources: exists ? sources.map(x => (x.id === s.id ? s : x)) : [...sources, s] });
    setForm(null);
  };
  const insert = i => {
    const s = sources[i];
    const el = area.current;
    const next = insertAt(text, el?.selectionStart ?? null, `${s.excerpt ? `${s.excerpt.trim()} ` : ""}[${i + 1}]`);
    change({ text: next.text });
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(next.cursor, next.cursor); });
  };
  const check = () => { setResult(reviewPart({ text, questions, sources, checklist: task.checklist || [] })); setPanel("check"); };
  const submit = async () => {
    const r = reviewPart({ text, questions, sources, checklist: task.checklist || [] });
    if (r.verdict !== "ready" && !window.confirm(`Kết quả kiểm tra: ${VERDICT[r.verdict].label}. Vẫn gửi duyệt?`)) { setResult(r); setPanel("check"); return; }
    setBusy(true);
    try {
      clearTimeout(timer.current);
      const versions = [...(doc?.versions || []), { text, at: new Date().toISOString() }].slice(-5);
      await backend.saveDraft(project.id, task.id, { text, questions, sources, by: user.id, versions });
      await actions.submitHandoff(project, task, { url: "", note: `Nộp từ Bàn làm bài · ${r.words} từ · ${sources.length} nguồn`, draft: true });
      setText("");
      onClose();
    } catch { /* toast đã hiện */ } finally { setBusy(false); }
  };

  const previous = (doc?.versions || []).slice(-1)[0];
  const SAVE = { idle: "", saving: "Đang lưu…", saved: "Đã lưu", error: "Chưa lưu được, nội dung vẫn còn trên máy" };
  return createPortal(
    <div className="wd" role="dialog" aria-label={`Bàn làm bài: ${task.title}`}>
      <header className="wd-top">
        <div><small>Bàn làm bài · {project.name}</small><b>{task.title}</b><span>{memberName(project, task.assigneeId)} · Hạn {formatDate(task.dueDate)}</span></div>
        <em className={saved}>{SAVE[saved]}</em>
        <button className="btn btn-outline btn-small" onClick={onClose}>Đóng</button>
      </header>
      {!doc ? <span className="ad-skel wide" /> : (
        <div className="wd-body">
          <section className="wd-main">
            {!canEdit && <p className="wd-ro">{task.status === "approved" ? "Bài đã duyệt, chỉ xem." : task.status === "submitted" ? "Bài đang chờ duyệt, chỉ xem." : "Chỉ người được giao mới sửa được phần này."}</p>}
            {task.expectedOutput && <p className="wd-goal"><b>Đầu ra:</b> {task.expectedOutput}</p>}
            <div className="wd-q">
              <b>Phần này cần trả lời</b>
              {questions.map((q, i) => <span key={q}>{q}{canEdit && <button aria-label={`Bỏ câu ${q}`} onClick={() => change({ questions: questions.filter((_, n) => n !== i) })}>×</button>}</span>)}
              {!questions.length && <small>Ghi ra những câu phần bài phải trả lời và giới hạn phạm vi. “Kiểm tra phần của tôi” sẽ đối chiếu với các câu này.</small>}
              {canEdit && <form onSubmit={addQuestion}><input value={ask} onChange={e => setAsk(e.target.value)} placeholder="Ví dụ: Khách hàng mua hàng trên thiết bị nào?" aria-label="Thêm câu hỏi" /><button className="btn btn-outline btn-small" disabled={!ask.trim()}>Thêm</button></form>}
            </div>
            <textarea ref={area} className="wd-editor" value={text} readOnly={!canEdit} onChange={e => change({ text: e.target.value })} placeholder="Viết phần bài của bạn ở đây. Chưa chắc chỗ nào thì ghi [cần bổ sung] để đánh dấu." aria-label="Nội dung phần bài" />
            {canEdit && (
              <div className="wd-actions">
                <button className="btn btn-outline" onClick={check}>Kiểm tra phần của tôi</button>
                <button className="btn btn-primary" disabled={busy || !text.trim()} onClick={submit}>{busy ? "Đang nộp…" : "Nộp phần bài"}</button>
              </div>
            )}
          </section>
          <aside className="wd-side">
            <div className="td-tabs">
              {[["sources", `Nguồn (${sources.length})`], ["library", "Thư viện nhóm"], ["check", "Kết quả kiểm tra"], ...(previous ? [["prev", "Bản đã nộp"]] : [])].map(([id, label]) => <button key={id} className={panel === id ? "on" : ""} onClick={() => setPanel(id)}>{label}</button>)}
            </div>
            {panel === "sources" && (
              <div className="wd-sources">
                {form ? <SourceForm initial={form} onSave={saveSource} onCancel={() => setForm(null)} /> : canEdit && <button className="btn btn-outline btn-small" onClick={() => setForm({})}>+ Thêm nguồn</button>}
                {!sources.length && !form && <p className="td-muted">Chưa có nguồn. ONTA chưa tự tìm nguồn trên web, hãy dán nguồn bạn tìm được hoặc lấy từ Thư viện nhóm.</p>}
                {sources.map((s, i) => (
                  <article key={s.id} className="wd-src">
                    <b>[{i + 1}] {s.title}</b>
                    {s.origin && <small>{s.origin}</small>}
                    {s.excerpt && <p>{s.excerpt}</p>}
                    {s.useFor && <small>Dùng cho: {s.useFor}</small>}
                    {s.caution && <small className="wd-warn">Cần xác minh: {s.caution}</small>}
                    <div>
                      {s.url && <a href={s.url} target="_blank" rel="noopener noreferrer">Mở nguồn</a>}
                      {canEdit && <button className="ac-link" onClick={() => insert(i)}>Chèn vào bài</button>}
                      {canEdit && <button className="ac-link" onClick={() => setForm(s)}>Sửa</button>}
                      {canEdit && <button className="ac-link lb-del" onClick={() => { if (window.confirm(`Bỏ nguồn “${s.title}”?`)) change({ sources: sources.filter(x => x.id !== s.id) }); }}>Bỏ</button>}
                    </div>
                  </article>
                ))}
              </div>
            )}
            {panel === "library" && <LibraryPick project={project} task={task} onPick={s => { setForm(s); setPanel("sources"); notify("Kiểm tra lại thông tin rồi bấm Lưu nguồn này", "info"); }} />}
            {panel === "check" && (!result ? <p className="td-muted">Bấm “Kiểm tra phần của tôi” để đối chiếu bài với câu hỏi, đầu mục và nguồn. ONTA chỉ kiểm tra hình thức, không chấm điểm nội dung.</p> : (
              <div className="wd-result">
                <div className={`wd-verdict ${result.verdict}`}><b>{VERDICT[result.verdict].label}</b><span>{VERDICT[result.verdict].text}</span></div>
                <ul>{result.checks.map(c => <li key={c.label} className={c.ok ? "ok" : c.level}><b>{c.ok ? "✓" : c.level === "info" ? "i" : "!"} {c.label}</b>{c.detail && <span>{c.detail}</span>}</li>)}</ul>
              </div>
            ))}
            {panel === "prev" && previous && <div className="wd-prev"><small>Nộp lúc {formatDateTime(previous.at)}</small><pre>{previous.text}</pre></div>}
          </aside>
        </div>
      )}
    </div>,
    document.body
  );
}
