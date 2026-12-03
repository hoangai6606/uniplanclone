// PLUS – Bàn làm bài theo thiết kế 3 cột: đề bài và nguồn, không gian viết, công cụ viết và nguồn nhanh.
// Bản nền chưa dùng AI: mọi nội dung do người viết nhập, ONTA không tự tạo nội dung hay nguồn.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar, AvatarStack } from "./ui.jsx";
import { Donut, Glyph, Head, RowMenu, SeeAll } from "./Glyph.jsx";
import { Ago, useGroupActivity } from "./GroupOverview.jsx";
import { canWorkOn, isDone, workers } from "../lib/task.js";
import { formatDate, formatDateTime } from "../lib/date.js";
import { isValidUrl, normalizeUrl, uid } from "../lib/utils.js";
import { navigate } from "../lib/router.js";
import { useDraft } from "../lib/draft.js";
import { searchLibrary } from "../lib/docTools.js";
import { answered, reviewPart, insertAt, overlapCheck, styleIssues, tidyText, withReferences, VERDICT, MIN_WORDS } from "../lib/workDesk.js";
import { checkPreflight, preflightSummary, confirmsWarnings } from "../lib/preflight.js";
import { PrerequisiteCard } from "./Knowledge.jsx";

const EMPTY = { title: "", origin: "", url: "", excerpt: "", useFor: "", caution: "" };
const SHARED_TOPIC = "Kho nguồn nhóm";
const wordsOf = s => (String(s).match(/[\p{L}\p{N}]+/gu) || []).length;
const clock = d => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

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

// Nguồn tham khảo nhanh: tìm trong Thư viện nhóm, bấm Trích dẫn là lưu nguồn và chèn vào bài
function QuickSources({ project, docs, canEdit, onCite }) {
  const [q, setQ] = useState("");
  const hits = q.trim() ? searchLibrary(docs, q, { limit: 3 }).hits.map(h => ({ key: `${h.docId}-${h.index}`, id: h.docId, title: h.title, source: h.source, text: h.text })) : docs.slice(0, 3).map(d => ({ key: d.id, id: d.id, title: d.title, source: d.source, text: (d.text || "").slice(0, 300) }));
  return (
    <section className="gw-card">
      <Head icon="doc">Nguồn tham khảo nhanh</Head>
      <label className="gw-find"><Glyph name="search" size={15} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm trong nguồn đã lưu..." aria-label="Tìm trong Thư viện nhóm" /></label>
      {!docs.length && <p className="td-muted">Thư viện nhóm chưa có tài liệu.</p>}
      {docs.length > 0 && q.trim() && !hits.length && <p className="td-muted">Không tìm thấy trong {docs.length} tài liệu của nhóm.</p>}
      {hits.map(h => (
        <div key={h.key} className="gw-hit">
          <i className="red">PDF</i>
          <span><b>{h.title}</b><small>{h.source || "Thư viện nhóm"}</small></span>
          {canEdit && <button onClick={() => { const d = docs.find(x => x.id === h.id); onCite({ title: h.title, origin: h.source, excerpt: h.text, url: d?.url || "", caution: d?.caution || "", libraryDocId: h.id }); }}>Trích dẫn</button>}
        </div>
      ))}
      <SeeAll onClick={() => navigate(`/projects/${project.id}?tab=library`)}>Xem tất cả nguồn</SeeAll>
    </section>
  );
}

// Tổng quan phần bài: ONTA biết gì, ba cách bắt đầu, kết quả kiểm tra
function DeskOverview({ project, task, tasks, blank, onPick, result, scan, onTidy }) {
  const topic = (project.announcements || []).find(a => a.kind === "topic");
  const before = (task.dependsOn || []).map(id => tasks.find(t => t.id === id)).filter(Boolean);
  const known = [
    `Nhiệm vụ thuộc nhóm “${project.name}”${project.course ? `, môn ${project.course}` : ""}.`,
    `Hạn nộp phần này: ${formatDate(task.dueDate)}.`,
    task.expectedOutput ? `Đầu ra cần có: ${task.expectedOutput}.` : "Nhiệm vụ chưa ghi đầu ra, nên hỏi nhóm trưởng trước khi viết.",
    topic ? `Đề bài chung: ${topic.title}.` : "Nhóm chưa có đề bài trong ONTA.",
    ...(before.length ? [`Phần liên quan cần xem: ${before.map(t => t.title).join(", ")}.`] : [])
  ];
  const ways = [
    ["question", "Tôi chưa biết phải viết gì", "Ghi ra những câu phần bài cần trả lời. ONTA dùng các câu này để kiểm tra bài của bạn."],
    ["library", "Tôi chưa có tài liệu", "Tìm trong Thư viện nhóm và lưu đoạn cần dùng làm nguồn."],
    ["write", "Tôi có tài liệu, muốn bắt đầu viết", "Lưu nguồn bạn đang có rồi bắt đầu viết, chèn trích dẫn khi cần."]
  ];
  return (
    <div className="wd-start">
      {result && (
        <div className="wd-result">
          <div className={`wd-verdict ${result.verdict}`}><b>{VERDICT[result.verdict].label}</b><span>{VERDICT[result.verdict].text}</span></div>
          <ul>{result.checks.map(c => <li key={c.label} className={c.ok ? "ok" : c.level}><b>{c.ok ? "✓" : c.level === "info" ? "i" : "!"} {c.ok ? c.label : c.problem}</b>{c.detail && <span>{c.detail}</span>}</li>)}</ul>
        </div>
      )}
      {scan?.kind === "overlap" && (
        <div className="wd-result">
          {scan.checked === 0 || scan.sources === 0
            ? <div className="wd-verdict check"><b>{scan.checked === 0 ? "Chưa có nội dung để kiểm tra" : "Chưa có nguồn để so"}</b><span>{scan.checked === 0 ? "Viết phần bài ở tab “Đang viết”, ONTA sẽ so từng câu với các nguồn nhóm đã lưu." : `Bài có ${scan.checked} câu nhưng nhóm chưa lưu nguồn nào. Thêm nguồn ở cột trái để ONTA so trùng.`}</span></div>
            : <div className={`wd-verdict ${scan.hits.some(h => !h.cited) ? "need" : "ready"}`}><b>{scan.hits.length ? `${scan.hits.length} câu trùng với nguồn của nhóm` : "Không thấy câu trùng nguyên văn"}</b><span>Đã so {scan.checked} câu với {scan.sources} nguồn trong ONTA. Chưa so với Internet, nên đây không phải kết luận về đạo văn.</span></div>}
          <ul>{scan.hits.map(h => <li key={h.sentence} className={h.cited ? "ok" : "need"}><b>{h.cited ? "✓ Đã trích dẫn" : "! Chưa trích dẫn"}: {h.title} ({h.share}%)</b><span>{h.sentence}</span></li>)}</ul>
        </div>
      )}
      {scan?.kind === "style" && (
        <div className="wd-result">
          <div className={`wd-verdict ${scan.items.length ? "need" : "ready"}`}><b>{scan.items.length ? `${scan.items.reduce((a, x) => a + x.count, 0)} lỗi trình bày` : "Không thấy lỗi trình bày"}</b><span>ONTA dò khoảng trắng, dấu câu, lặp từ, viết hoa đầu câu. Chưa kiểm tra chính tả tiếng Việt đầy đủ.</span></div>
          <ul>{scan.items.map(x => <li key={x.label} className="need"><b>! {x.label} ({x.count})</b>{x.sample && <span>Ví dụ: {x.sample}</span>}</li>)}</ul>
          {scan.items.length > 0 && onTidy && <button className="btn btn-outline btn-small" onClick={onTidy}>Sửa khoảng trắng và dấu câu</button>}
        </div>
      )}
      <section className="wd-known">
        <b>ONTA đã biết</b>
        <ul>{known.map(k => <li key={k}>{k}</li>)}</ul>
      </section>
      {blank && <>
        <b>Bắt đầu bằng một trong ba cách</b>
        <div className="wd-ways">
          {ways.map(([id, title, text]) => <button key={id} onClick={() => onPick(id)}><b>{title}</b><span>{text}</span></button>)}
        </div>
      </>}
    </div>
  );
}

export function WorkDesk({ project, task, tasks, onPickTask }) {
  const { backend, actions, user, notify, openModal, forecasts } = useApp();
  const [docs, setDocs] = useState([]);
  useEffect(() => backend.watchLibrary(project.id, list => setDocs(list.filter(d => !d.deletedAt)), () => setDocs([])), [backend, project.id]);
  const [scan, setScan] = useState(null);
  const canEdit = canWorkOn(project, task, user.id) && !["submitted", "approved"].includes(task.status);
  const activity = useGroupActivity(backend, project.id);
  const [doc, setDoc] = useState(null);
  const [text, setText] = useDraft(`draft:${task.id}:desk`);
  const [questions, setQuestions] = useState([]);
  const [sources, setSources] = useState([]);
  const [ask, setAsk] = useState("");
  const [view, setView] = useState("write");
  const [form, setForm] = useState(null); // null | {} (thêm) | nguồn đang sửa
  const [result, setResult] = useState(null);
  const [preflight, setPreflight] = useState(null);
  const [ack, setAck] = useState(false);
  const [saved, setSaved] = useState("idle"); // idle | saving | saved | error
  const [savedAt, setSavedAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const area = useRef(null);
  const askBox = useRef(null);
  const timer = useRef(null);
  const unsaved = useRef(null);
  const loaded = useRef(false);
  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => backend.watchDraft(project.id, task.id, d => {
    setDoc(d || {});
    if (!loaded.current) {
      loaded.current = true;
      setQuestions(d?.questions || []);
      setSources(d?.sources || []);
      // Nháp chưa lưu trong tab này được ưu tiên hơn bản trên máy chủ
      setText(prev => prev || d?.text || "");
      if (!d?.text && !d?.questions?.length && !d?.sources?.length && !textRef.current) setView("overview");
    }
  }, () => setDoc({})), [backend, project.id, task.id, setText]);

  const push = async data => {
    if (navigator.onLine === false) { setSaved("error"); return; }
    unsaved.current = null;
    try { await backend.saveDraft(project.id, task.id, data); setSaved("saved"); setSavedAt(new Date()); }
    catch { unsaved.current = data; setSaved("error"); }
  };
  const save = patch => {
    if (!canEdit) return;
    clearTimeout(timer.current);
    unsaved.current = { ...patch, by: user.id };
    setSaved("saving");
    timer.current = setTimeout(() => push(unsaved.current), 1200);
  };
  // Rời trang khi còn thay đổi chưa kịp lưu: lưu ngay, không để mất câu hỏi và nguồn
  useEffect(() => () => {
    clearTimeout(timer.current);
    if (unsaved.current) backend.saveDraft(project.id, task.id, unsaved.current).catch(() => {});
  }, [backend, project.id, task.id]);
  const state = { text, questions, sources };
  const change = patch => {
    setResult(null);
    setScan(null);
    setPreflight(null);
    setAck(false);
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
  const insertText = (value, list = sources) => {
    const el = area.current;
    const next = insertAt(text, el?.selectionStart ?? null, value);
    change({ text: next.text, sources: list });
    setView("write");
    requestAnimationFrame(() => { area.current?.focus(); area.current?.setSelectionRange(next.cursor, next.cursor); });
  };
  const cite = (s, i, list = sources) => insertText(`${s.excerpt ? `${s.excerpt.trim()} ` : ""}[${i + 1}]`, list);
  const citeNew = s => {
    const found = sources.findIndex(x => x.libraryDocId === s.libraryDocId && x.excerpt === s.excerpt);
    if (found >= 0) return cite(sources[found], found);
    const item = { ...EMPTY, ...s, id: uid("src") };
    const list = [...sources, item];
    return cite(item, list.length - 1, list);
  };
  // Nút định dạng: chèn dấu quanh đoạn đang chọn hoặc đầu dòng
  const wrap = (a, b = a) => {
    const el = area.current;
    if (!el) return;
    const [s, e] = [el.selectionStart, el.selectionEnd];
    change({ text: text.slice(0, s) + a + text.slice(s, e) + b + text.slice(e) });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + a.length, e + a.length); });
  };
  const line = prefix => {
    const el = area.current;
    if (!el) return;
    const at = text.lastIndexOf("\n", el.selectionStart - 1) + 1;
    change({ text: text.slice(0, at) + prefix + text.slice(at) });
    requestAnimationFrame(() => el.focus());
  };
  const outline = () => {
    const heads = questions.length ? questions : ["Mở đầu", "Nội dung chính", "Kết luận"];
    insertText(`${heads.map(h => `## ${h}\n`).join("\n")}\n`);
  };
  const soon = name => notify(`${name} cần AI, sẽ có ở bản sau.`, "info");
  const checkOverlap = () => {
    const refs = [...sources.map(s => ({ title: s.title, text: s.excerpt || "" })), ...docs.map(d => ({ title: d.title, text: d.text || "" }))];
    setResult(null);
    setScan({ kind: "overlap", ...overlapCheck(text, refs) });
    setView("overview");
  };
  const checkStyle = () => { setResult(null); setScan({ kind: "style", items: styleIssues(text) }); setView("overview"); };
  const tidy = () => { const next = tidyText(text); change({ text: next }); setScan({ kind: "style", items: styleIssues(next) }); };
  const apa = () => {
    if (!sources.length) return notify("Chưa có nguồn nào để tạo danh mục tham khảo.", "info");
    change({ text: withReferences(text, sources) });
    setView("write");
    return notify("Đã cập nhật mục Tài liệu tham khảo cuối bài theo APA.", "success");
  };
  const mention = async m => { await actions.addTaskComment(project, task, `@${m.name} nhờ bạn xem phần “${task.title}”.`); notify(`Đã gắn thẻ ${m.name} trong bình luận của việc này.`, "success"); };
  // Kho nguồn dùng chung nằm trong Thư viện nhóm: người khác tìm được ngay trong Bàn làm bài của họ
  const share = async s => {
    try {
      await backend.addLibraryDoc(project.id, { title: s.title, topic: SHARED_TOPIC, source: s.origin || "", url: s.url || "", caution: s.caution || "", text: s.excerpt || s.title, by: user.id, byName: user.name });
      change({ sources: sources.map(x => (x.id === s.id ? { ...x, shared: true } : x)) });
      notify("Đã lưu vào kho nguồn nhóm, cả nhóm tìm được trong Thư viện", "success");
    } catch (e) { notify(e.message, "error"); }
  };
  const check = () => { setScan(null); setResult(reviewPart({ text, questions, sources, checklist: task.checklist || [] })); setView("overview"); };
  const saveNow = () => { if (unsaved.current) { clearTimeout(timer.current); push(unsaved.current); } else notify("Bài đã được lưu.", "success"); };
  const submit = async (force = false) => {
    const r = reviewPart({ text, questions, sources, checklist: task.checklist || [] });
    if (!force && r.verdict !== "ready" && !window.confirm(`Kết quả kiểm tra: ${VERDICT[r.verdict].label}. Vẫn gửi duyệt?`)) { setResult(r); setView("overview"); return; }
    const pf = checkPreflight({ task, text, sources, checklist: task.checklist || [] });
    if (!pf.ok || !confirmsWarnings(pf, ack)) { setPreflight(pf); setView("write"); return; }
    setPreflight(null);
    setBusy(true);
    try {
      clearTimeout(timer.current);
      unsaved.current = null;
      const versions = [...(doc?.versions || []), { text, at: new Date().toISOString() }].slice(-5);
      await backend.saveDraft(project.id, task.id, { text, questions, sources, by: user.id, versions });
      await actions.submitHandoff(project, task, {
        url: "",
        note: `Nộp từ Bàn làm bài · ${r.words} từ · ${sources.length} nguồn`,
        draft: true,
        snapshot: text.trim() ? { text: text.slice(0, 40000), words: r.words, at: new Date().toISOString() } : null
      });
      setAck(false);
    } catch { /* toast đã hiện */ } finally { setBusy(false); }
  };

  const blank = canEdit && !text.trim() && !questions.length && !sources.length;
  const begin = way => {
    if (way === "library") { setView("write"); requestAnimationFrame(() => document.querySelector(".gw-find input")?.focus()); }
    if (way === "write") { setForm({}); setView("write"); }
    if (way === "question") requestAnimationFrame(() => askBox.current?.focus());
  };

  const topic = (project.announcements || []).find(a => a.kind === "topic");
  const team = workers(project);
  const versions = [...(doc?.versions || [])].reverse();
  const progress = t => (isDone(t) ? 100 : Math.round((forecasts[project.id]?.tasks[t.id]?.progress || 0) * 100));
  const done = tasks.filter(isDone).length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const SAVE = { idle: "Bài chỉ lưu khi bạn thay đổi nội dung", saving: "Đang lưu…", saved: `Đã lưu tự động lúc ${savedAt ? clock(savedAt) : ""}`, error: "Chưa lưu được, nội dung vẫn còn trên máy" };
  const TOOLS = [
    ["Kiểm tra phần của tôi", "shield", "green", check],
    ["Gợi ý dàn ý", "doc", "green", canEdit ? outline : null],
    ["Kiểm tra đạo văn (nguồn nhóm)", "shield", "blue", checkOverlap],
    ["Kiểm tra chính tả & ngữ pháp", "check", "green", checkStyle],
    ["Định dạng theo APA", "quote", "blue", canEdit ? apa : null],
    ["Viết tiếp bằng AI", "star", "violet", null, true],
    ["Tóm tắt nội dung", "list", "blue", null, true]
  ];

  return (
    <>
      <div className="gw-grid">
        <aside className="gw-col">
          <section className="gw-card">
            <Head icon="doc">Đề bài & yêu cầu</Head>
            <h3>Mô tả nhiệm vụ</h3>
            <p>{topic?.body || task.description || project.description || "Nhóm chưa nhập đề bài."}</p>
            {task.expectedOutput && <p><b>Đầu ra:</b> {task.expectedOutput}</p>}
            <h3>Yêu cầu</h3>
            <ul className="gw-req">
              {(task.checklist || []).map(c => <li key={c.text} className={c.done ? "on" : ""}><Glyph name="check" size={11} stroke={3.4} />{c.text}</li>)}
              {questions.map((q, i) => (
                <li key={q} className={answered(q, text) ? "on" : ""}><Glyph name="check" size={11} stroke={3.4} /><span>{q}</span>{canEdit && <button aria-label={`Bỏ câu ${q}`} onClick={() => change({ questions: questions.filter((_, n) => n !== i) })}>×</button>}</li>
              ))}
            </ul>
            {!questions.length && !(task.checklist || []).length && <small>Ghi ra những câu phần bài phải trả lời. “Kiểm tra phần của tôi” sẽ đối chiếu với các câu này.</small>}
            {canEdit && <form className="gw-ask" onSubmit={addQuestion}><input ref={askBox} value={ask} onChange={e => setAsk(e.target.value)} placeholder="Thêm câu cần trả lời" aria-label="Thêm câu hỏi" /><button disabled={!ask.trim()} aria-label="Thêm">＋</button></form>}
          </section>
          <PrerequisiteCard task={task} project={project} />
          <section className="gw-card">
            <div className="gw-h"><Head icon="doc">Nguồn đã lưu ({sources.length})</Head>{canEdit && <button className="see" onClick={() => setForm({})}>Thêm nguồn ＋</button>}</div>
            {form && <SourceForm initial={form} onSave={saveSource} onCancel={() => setForm(null)} />}
            {!sources.length && !form && <p className="td-muted">Chưa có nguồn. Thêm nguồn bạn tìm được hoặc lấy từ Thư viện nhóm.</p>}
            {sources.map((s, i) => (
              <article key={s.id} className="gw-src">
                <i className={s.url ? "blue" : "red"}>{s.url ? <Glyph name="link" size={14} /> : "PDF"}</i>
                <span>
                  <b>[{i + 1}] {s.title}</b>
                  <small>{s.origin || (s.url ? s.url.replace(/^https?:\/\//, "").split("/")[0] : "Không có đường dẫn")}</small>
                  {s.caution && <small className="wd-warn">Cần xác minh: {s.caution}</small>}
                </span>
                <RowMenu items={[
                  canEdit && ["Chèn vào bài", () => cite(s, i)],
                  s.url && ["Mở nguồn", () => window.open(s.url, "_blank", "noopener")],
                  canEdit && !s.libraryDocId && !s.shared && ["Lưu vào kho nguồn nhóm", () => share(s)],
                  canEdit && ["Sửa", () => setForm(s)],
                  canEdit && ["Bỏ", () => { if (window.confirm(`Bỏ nguồn “${s.title}”?`)) change({ sources: sources.filter(x => x.id !== s.id) }); }, true]
                ]} />
              </article>
            ))}
          </section>
        </aside>

        <section className="gw-card gw-main">
          <div className="gw-h">
            <Head icon="doc">Không gian làm bài</Head>
            <div className="gw-tabs" role="tablist">
              {[["overview", "Tổng quan"], ["write", "Đang viết"], ["history", "Lịch sử phiên bản"]].map(([id, label]) => <button key={id} role="tab" aria-selected={view === id} className={view === id ? "on" : ""} onClick={() => setView(id)}>{label}</button>)}
            </div>
          </div>
          <div className="gw-who">
            <label>Đang viết: <select value={task.id} onChange={e => onPickTask(e.target.value)} aria-label="Chọn phần đang viết">{tasks.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
            <AvatarStack members={team} max={3} />
            <button className="gw-manage" onClick={() => navigate(`/projects/${project.id}?tab=tasks`)}><Glyph name="users" size={14} />Quản lý phân công</button>
          </div>
          {!doc ? <span className="ad-skel wide" /> : <>
            {!canEdit && <p className="wd-ro">{task.status === "approved" ? "Bài đã duyệt, chỉ xem." : task.status === "submitted" ? "Bài đang chờ duyệt, chỉ xem." : "Chỉ người được giao mới sửa được phần này."}</p>}
            {view === "overview" && <DeskOverview project={project} task={task} tasks={tasks} blank={blank} onPick={begin} result={result} scan={scan} onTidy={canEdit ? tidy : null} />}
            {view === "history" && (versions.length ? <div className="gw-vers">{versions.map(v => <details key={v.at}><summary>Bản nộp lúc {formatDateTime(v.at)}</summary><pre>{v.text}</pre></details>)}</div> : <p className="td-muted">Chưa có phiên bản nào. Mỗi lần nộp, ONTA lưu lại một bản ở đây.</p>)}
            {view === "write" && <>
              <div className="gw-bar" role="toolbar" aria-label="Định dạng">
                <select aria-label="Kiểu chữ" value="" onChange={e => e.target.value && line(e.target.value)} disabled={!canEdit}><option value="">Tiêu đề 3</option><option value="## ">Tiêu đề 2</option><option value="### ">Tiêu đề 3</option></select>
                <button disabled={!canEdit} onClick={() => wrap("**")} title="In đậm"><b>B</b></button>
                <button disabled={!canEdit} onClick={() => wrap("*")} title="In nghiêng"><i>I</i></button>
                <button disabled={!canEdit} onClick={() => wrap("<u>", "</u>")} title="Gạch chân"><u>U</u></button>
                <button disabled={!canEdit} onClick={() => wrap("~~")} title="Gạch ngang"><s>S</s></button>
                <span />
                <button disabled={!canEdit} onClick={() => line("- ")} title="Danh sách" aria-label="Danh sách"><Glyph name="sort" size={15} /></button>
                <button disabled={!canEdit} onClick={() => line("1. ")} title="Danh sách số">1.</button>
                <button disabled={!canEdit} onClick={() => line("> ")} title="Trích dẫn" aria-label="Trích dẫn"><Glyph name="quote" size={15} /></button>
                <span />
                <button disabled={!canEdit} onClick={() => wrap("[", "](https://)")} title="Liên kết" aria-label="Liên kết"><Glyph name="link" size={15} /></button>
                <button disabled={!canEdit} onClick={() => insertText("| Cột 1 | Cột 2 |\n| --- | --- |\n|  |  |\n")} title="Bảng" aria-label="Bảng"><Glyph name="sheet" size={15} /></button>
              </div>
              <textarea ref={area} className="gw-editor" value={text} readOnly={!canEdit} onChange={e => change({ text: e.target.value })} placeholder="Viết phần bài của bạn ở đây. Chưa chắc chỗ nào thì ghi [cần bổ sung] để đánh dấu." aria-label="Nội dung phần bài" />
              <div className="gw-state">
                <em className={saved}>{saved === "saved" && <Glyph name="check" size={13} stroke={3} />}{SAVE[saved]}</em>
                <span>Số từ: {wordsOf(text).toLocaleString("vi-VN")}</span>
                <span>Tối thiểu: {MIN_WORDS} từ</span>
              </div>
            </>}
            {preflight && (
              <div className={`wd-pre ${preflight.ok ? "warn" : "block"}`}>
                <b>{preflightSummary(preflight)}</b>
                <ul>
                  {[...preflight.blocks, ...preflight.warns].map(c => (
                    <li key={c.id} className={c.level}>
                      <b>{c.label}</b>
                      {c.detail && <span>{c.detail}</span>}
                      {c.fix && <small>{c.fix}</small>}
                    </li>
                  ))}
                </ul>
                {preflight.ok && preflight.needsConfirm && (
                  <label className="wd-ack"><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} />Tôi đã kiểm tra các cảnh báo trên</label>
                )}
                <div className="wd-pre-a">
                  <button type="button" className="btn btn-outline btn-small" onClick={() => setPreflight(null)}>Đóng</button>
                  {preflight.ok && <button type="button" className="btn btn-primary btn-small" disabled={busy || !confirmsWarnings(preflight, ack)} onClick={() => submit(true)}>Vẫn gửi duyệt</button>}
                </div>
              </div>
            )}
            <div className="gw-foot">
              <button onClick={() => openModal("taskDetail", { projectId: project.id, taskId: task.id })}><Glyph name="comment" size={15} />Bình luận ({(task.comments || []).length})</button>
              <RowMenu label={<><Glyph name="tag" size={15} />Gắn thẻ</>} items={team.filter(m => m.id !== user.id).map(m => [m.name, () => mention(m)])} />
              <button disabled={!canEdit} onClick={() => setForm({})}><Glyph name="clip" size={15} />Đính kèm</button>
              {canEdit && <>
                <button className="gw-save" onClick={saveNow}><Glyph name="save" size={15} />Lưu nháp</button>
                <button className="btn btn-primary gw-send" disabled={busy || !text.trim()} onClick={() => submit()}><Glyph name="send" size={15} />{busy ? "Đang nộp…" : "Nộp duyệt"}</button>
              </>}
            </div>
          </>}
        </section>

        <aside className="gw-col">
          <section className="gw-card">
            <Head icon="star" tone="violet">Công cụ viết</Head>
            <div className="gw-tools">
              {TOOLS.map(([label, icon, tone, fn, later]) => (
                <button key={label} disabled={!fn && !later} onClick={() => (later ? soon(label) : fn())}>
                  <i className={tone}><Glyph name={icon} size={15} /></i><span>{label}</span>
                  {later ? <em className="soon">Sắp có</em> : <Glyph name="up" size={14} className="gw-go" />}
                </button>
              ))}
            </div>
          </section>
          <QuickSources project={project} docs={docs} canEdit={canEdit} onCite={citeNew} />
        </aside>
      </div>

      <div className="gw-low">
        <section className="gw-card">
          <Head icon="chart">Tiến độ & phân công</Head>
          <div className="gw-plan">
            <div className="wk-donut"><Donut value={pct} label={`Đã xong ${done} trên ${tasks.length} mục`} size={100} /><small>Hoàn thành ({done}/{tasks.length} mục)</small></div>
            <ol>
              {tasks.slice(0, 5).map(t => (
                <li key={t.id} className={t.id === task.id ? "on" : ""}>
                  <button onClick={() => onPickTask(t.id)}>
                    <i className={isDone(t) ? "ok" : ""}>{isDone(t) ? <Glyph name="check" size={11} stroke={3.4} /> : t.id === task.id ? <Glyph name="pen" size={11} /> : null}</i>
                    <span>{t.title}</span>
                    <u className="dh-bar"><i style={{ width: `${progress(t)}%` }} /></u>
                    <small>{progress(t)}%</small>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </section>
        <section className="gw-card">
          <div className="gw-h"><Head icon="clock">Hoạt động nhóm gần đây</Head><SeeAll onClick={() => navigate(`/projects/${project.id}?tab=activity`)} /></div>
          {activity.length ? <div className="dh-acts">{activity.slice(0, 3).map(x => <div key={x.id}><Avatar name={x.byName || "?"} id={x.by || x.byName} size={30} /><p><b>{x.byName}</b> {x.text}<small>{Ago(x.at)}</small></p></div>)}</div> : <p className="td-muted">Chưa có hoạt động nào.</p>}
        </section>
      </div>
    </>
  );
}
