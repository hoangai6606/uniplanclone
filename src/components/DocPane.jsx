// "Bản làm bài chung" (Pro – Sẵn sàng nộp): soạn phần đang chọn với định dạng đầy đủ, tự lưu, nhập file Word,
// liên kết Google Docs, chèn trích dẫn từ nguồn, lịch sử phiên bản (xem / khôi phục), xuất Word / PDF, chia sẻ link.
import { useEffect, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar } from "./ui.jsx";
import { memberName, workers } from "../lib/task.js";
import { copyText, downloadFile } from "../lib/utils.js";
import { navigate } from "../lib/router.js";
import { htmlOf, packDraft, textToHtml, esc, MAX_HTML } from "../lib/richDoc.js";
import DocEditor, { cleanHtml } from "./DocEditor.jsx";

const hm = iso => (iso ? new Date(iso).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "");
const whenText = iso => {
  if (!iso) return "";
  const d = new Date(iso), today = new Date().toDateString() === d.toDateString();
  return today ? `${hm(iso)} hôm nay` : d.toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
};
const VERSION_EVERY = 10 * 60 * 1000; // tự lưu một phiên bản tối đa mỗi 10 phút khi đang sửa
const I = ({ d, s = 18 }) => <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const IC = {
  doc: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6", up: "M12 15V4M7 9l5-5 5 5M5 20h14", link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  src: "M5 4h10l4 4v12H5zM9 12h6M9 16h4", hist: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2", share: "M12 15V3M7 8l5-5 5 5M5 13v7h14v-7", exp: "M12 4v11M7 10l5 5 5-5M5 20h14",
  full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", check: "M5 12l4 4L19 6"
};

export default function DocPane({ project, task, label, draft, canEdit, editorRef, onSelText, exportAll, sources, onSourcesChange }) {
  const { backend, user, notify, actions } = useApp();
  const [value, setValue] = useState({ html: "", k: 0 });
  const [words, setWords] = useState(0);
  const [saved, setSaved] = useState("");
  const [zoom, setZoom] = useState(100);
  const [full, setFull] = useState(false);
  const [menu, setMenu] = useState(""); // import | docs | src | hist | exp | share
  const [versions, setVersions] = useState([]);
  const [preview, setPreview] = useState(null);
  const [docUrl, setDocUrl] = useState("");
  const [newSrc, setNewSrc] = useState({ title: "", url: "", origin: "" });
  const [pending, setPending] = useState(null); // nội dung nhập từ file đang chờ chọn "thêm vào cuối" / "thay toàn bộ"
  const timer = useRef(null);
  const dirty = useRef(null); // { tid, html } chưa lưu
  const fileRef = useRef(null);
  const tid = task?.id;
  const owner = task && (task.assigneeId === user.id || task.assigneeId === "all");

  // Đổi phần: lưu ngay phần cũ còn dở, nạp phần mới
  useEffect(() => {
    const h = htmlOf(draft);
    setValue(v => ({ html: h, k: v.k + 1 }));
    setWords(draft?.words ?? packDraft(h).words);
    setSaved(""); setMenu(""); setPreview(null);
    return () => { if (dirty.current) flush(); };
  }, [tid]); // eslint-disable-line react-hooks/exhaustive-deps
  // Người khác sửa (hoặc mình sửa ở trang khác) khi mình không có thay đổi chưa lưu → cập nhật
  useEffect(() => {
    if (dirty.current || !draft) return;
    const h = htmlOf(draft);
    if (h !== editorRef.current?.html()) { setValue(v => ({ html: h, k: v.k + 1 })); setWords(packDraft(h).words); }
  }, [draft?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => (tid ? backend.watchDraftVersions?.(project.id, tid, setVersions) : undefined), [backend, project.id, tid]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => { if (!full) return undefined; const k = e => { if (e.key === "Escape") setFull(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [full]);

  const snapshot = async (html, label) => {
    const p = packDraft(html);
    try { await backend.addDraftVersion?.(project.id, { taskId: tid, html: p.html, text: p.text, words: p.words, by: user.id, label }); } catch { /* lịch sử là phụ, không chặn việc lưu */ }
  };
  const flush = async () => {
    clearTimeout(timer.current);
    const d = dirty.current; dirty.current = null;
    if (!d) return;
    const clean = cleanHtml(d.html);
    if (clean.length > MAX_HTML) { setSaved("Bài quá dài để lưu – bớt ảnh hoặc tách phần"); notify("Phần này quá nặng (nhiều ảnh lớn) – xoá bớt ảnh rồi thử lại.", "error"); return; }
    const p = packDraft(clean);
    try {
      await backend.saveDraft(project.id, d.tid, { ...p, by: draft?.by || user.id, updatedBy: user.id });
      setSaved(`Đã lưu tự động lúc ${hm(new Date().toISOString())}`);
      const last = versions[0]?.at;
      if (d.tid === tid && (!last || Date.now() - new Date(last).getTime() > VERSION_EVERY) && p.words > 0) snapshot(clean, "Tự lưu");
    } catch (e) { dirty.current = d; setSaved("Chưa lưu được – kiểm tra mạng"); notify(e?.message || "Không lưu được", "error"); }
  };
  const started = useRef("");
  const change = html => {
    dirty.current = { tid, html };
    setSaved("Đang lưu…");
    setWords(packDraft(html).words);
    if (owner && task.status === "todo" && started.current !== tid) { started.current = tid; actions.updateTask(project, task, { status: "doing" }, `bắt đầu viết "${task.title}"`, null).catch(() => { started.current = ""; }); }
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 900);
  };
  /** Thay toàn bộ nội dung (khôi phục / nhập file) – lưu phiên bản cũ trước. */
  const replaceAll = async (html, why) => {
    const cur = editorRef.current?.html() || "";
    if (packDraft(cur).words) await snapshot(cur, why);
    setValue(v => ({ html: cleanHtml(html), k: v.k + 1 }));
    change(cleanHtml(html));
    await flush();
  };

  // ---------- Nhập tài liệu ----------
  const readFile = async e => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setMenu("");
    try {
      let html = "";
      if (/\.docx$/i.test(f.name)) {
        const mammoth = (await import("mammoth")).default;
        const r = await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() });
        html = r.value.replace(/<img[^>]+src="data:[^"]{400000,}"[^>]*>/g, "<p><i>[Ảnh quá lớn – chèn lại bằng nút Ảnh]</i></p>");
      } else if (/\.(html?|htm)$/i.test(f.name)) html = await f.text();
      else if (/\.(txt|md)$/i.test(f.name)) html = textToHtml(await f.text());
      else { notify("Chọn file Word (.docx), .txt, .md hoặc .html. File .doc cũ: mở bằng Word rồi lưu lại dạng .docx.", "error"); return; }
      html = cleanHtml(html);
      if (!packDraft(html).words) { notify("File không có nội dung chữ để nhập.", "error"); return; }
      if (packDraft(editorRef.current?.html() || "").words) setPending({ name: f.name, html });
      else { await replaceAll(html, "Trước khi nhập file"); notify(`Đã nhập “${f.name}” vào ${label}.`, "success"); }
    } catch (err) { notify(`Không đọc được file: ${err?.message || err}`, "error"); }
  };
  const applyImport = async how => {
    const p = pending; setPending(null);
    if (how === "end") await replaceAll(`${editorRef.current?.html() || ""}${p.html}`, "Trước khi nhập file");
    else await replaceAll(p.html, "Trước khi nhập file");
    notify(`Đã nhập “${p.name}” ${how === "end" ? "vào cuối" : "thay nội dung"} ${label}.`, "success");
  };

  // ---------- Liên kết Google Docs ----------
  const saveDocUrl = async e => {
    e.preventDefault();
    let u = docUrl.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    try { new URL(u); } catch { notify("Link không hợp lệ", "error"); return; }
    try { await backend.saveDraft(project.id, tid, { docUrl: u, updatedBy: user.id }); setDocUrl(""); setMenu(""); notify(`Đã liên kết tài liệu với ${label}.`, "success"); }
    catch (err) { notify(err?.message || "Không lưu được link", "error"); }
  };
  const unlinkDoc = async () => { try { await backend.saveDraft(project.id, tid, { docUrl: "", updatedBy: user.id }); } catch (err) { notify(err?.message || "Không bỏ được liên kết", "error"); } };

  // ---------- Nguồn & trích dẫn [n] ----------
  const mine = draft?.sources || [];
  const cite = async s => {
    let list = mine, n = list.findIndex(x => (x.url && x.url === s.url) || (!x.url && x.title === s.title)) + 1;
    if (!n) { list = [...mine, { title: s.title, url: s.url || "", origin: s.origin || "", at: new Date().toISOString(), by: user.id }]; n = list.length; await onSourcesChange(list); }
    if (editorRef.current?.insertHtml(`&nbsp;[${n}]`)) notify(`Đã chèn trích dẫn [${n}] – ${s.title}`, "success");
    setMenu("");
  };
  const addSource = async e => {
    e.preventDefault();
    if (!newSrc.title.trim()) return;
    await cite({ ...newSrc, title: newSrc.title.trim(), url: newSrc.url.trim() && !/^https?:\/\//i.test(newSrc.url.trim()) ? `https://${newSrc.url.trim()}` : newSrc.url.trim() });
    setNewSrc({ title: "", url: "", origin: "" });
  };
  const others = sources.filter(s => !mine.some(x => (x.url || x.title) === (s.url || s.title)));

  // ---------- Xuất ----------
  const pageHtml = () => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(task.title)}</title><style>body{font-family:"Times New Roman",serif;font-size:13pt;line-height:1.5;max-width:760px;margin:24px auto}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4pt 8pt}th{background:#eef2f7}img{max-width:100%}</style></head><body><h1>${esc(label)} – ${esc(task.title)}</h1>${cleanHtml(editorRef.current?.html() || "")}${mine.length ? `<h2>Tài liệu tham khảo</h2><ol>${mine.map(s => `<li>${esc(s.title)}${s.origin ? `, ${esc(s.origin)}` : ""}${s.url ? ` – ${esc(s.url)}` : ""}</li>`).join("")}</ol>` : ""}</body></html>`;
  const exportWord = () => { downloadFile(`${task.title.replace(/[\\/:*?"<>|]/g, "")}.doc`, pageHtml(), "application/msword;charset=utf-8"); setMenu(""); };
  const exportPdf = () => {
    const w = window.open("", "_blank");
    if (!w) { notify("Trình duyệt chặn cửa sổ mới – cho phép popup rồi thử lại.", "error"); return; }
    w.document.write(pageHtml().replace("</body>", "<script>setTimeout(()=>print(),300)<\/script></body>")); w.document.close(); setMenu("");
  };
  const copyContent = async () => { const ok = await copyText(packDraft(editorRef.current?.html() || "").text); notify(ok ? "Đã sao chép nội dung phần này" : "Không sao chép được", ok ? "success" : "error"); setMenu(""); };
  const shareUrl = `${location.origin}${location.pathname}#/projects/${project.id}?tab=studio&part=${tid}`;

  if (!task) return <section className="dp dp-empty"><p>Chọn một phần ở cột “Cấu trúc bài” để bắt đầu viết.</p></section>;
  const people = workers(project);
  const btn = (id, icon, text, extra = "") => <button className={`dp-act ${extra} ${menu === id ? "on" : ""}`} aria-expanded={menu === id} onClick={() => setMenu(m => (m === id ? "" : id))}><I d={IC[icon]} />{text}{id !== "hist" && id !== "docs" && id !== "src" ? <span className="dp-caret" aria-hidden="true">▾</span> : null}</button>;

  return (
    <section className={`dp ${full ? "full" : ""}`} aria-label="Bản làm bài chung">
      <header className="dp-h">
        <span className="dp-ic"><I d={IC.doc} s={24} /></span>
        <div className="dp-t">
          <div><h3>Bản làm bài chung</h3>{saved ? <span className={`dp-saved ${/Chưa|quá/.test(saved) ? "bad" : /Đang/.test(saved) ? "wait" : ""}`}>{/Đã lưu/.test(saved) && <I d={IC.check} s={14} />}{saved}</span> : draft?.updatedAt && <span className="dp-saved"><I d={IC.check} s={14} />Đã lưu lúc {hm(draft.updatedAt)}</span>}</div>
          <small>Một tài liệu chung · Nhiều người cùng đóng góp · Có AI hỗ trợ theo ngữ cảnh bài</small>
        </div>
        <div className="dp-faces" title={people.map(m => m.name).join(", ")}>{people.slice(0, 3).map(m => <Avatar key={m.id} name={m.name} id={m.id} size={30} />)}{people.length > 3 && <span className="dp-more">+{people.length - 3}</span>}</div>
        <span className="dp-pop-w">
          <button className={`btn btn-outline btn-small dp-share ${menu === "share" ? "on" : ""}`} onClick={() => setMenu(m => (m === "share" ? "" : "share"))}><I d={IC.share} s={16} />Chia sẻ</button>
          {menu === "share" && (
            <div className="dp-pop right">
              <b>Chia sẻ {label}</b>
              <div className="dp-row"><input readOnly value={shareUrl} aria-label="Link phần bài" onFocus={e => e.target.select()} /><button className="btn btn-primary btn-small" onClick={async () => { const ok = await copyText(shareUrl); notify(ok ? "Đã sao chép link" : "Không sao chép được", ok ? "success" : "error"); }}>Sao chép</button></div>
              <small>Chỉ thành viên trong nhóm mở được link này. Người ngoài nhóm cần được mời vào nhóm trước.</small>
              {project.leaderId === user.id && <button className="dp-link" onClick={() => navigate(`/projects/${project.id}?tab=members`)}>Mời thêm thành viên →</button>}
            </div>
          )}
        </span>
      </header>

      <div className="dp-acts">
        <span className="dp-pop-w">{btn("import", "up", "Nhập tài liệu")}
          {menu === "import" && (
            <div className="dp-pop">
              <button className="dp-mi" disabled={!canEdit} onClick={() => fileRef.current?.click()}><b>Từ file Word (.docx)</b><small>Giữ tiêu đề, đậm/nghiêng, danh sách, bảng</small></button>
              <button className="dp-mi" disabled={!canEdit} onClick={() => fileRef.current?.click()}><b>Từ file .txt / .md / .html</b><small>Văn bản thường hoặc trang web đã lưu</small></button>
              <button className="dp-mi" disabled={!canEdit} onClick={() => { setMenu(""); editorRef.current?.focus(); notify("Copy nội dung từ Word / Google Docs rồi bấm Ctrl+V vào bài – định dạng được giữ lại.", "info"); }}><b>Dán từ Word / Google Docs</b><small>Copy → Ctrl+V vào bài, giữ định dạng</small></button>
              {!canEdit && <small className="dp-note">Bạn chỉ xem được phần này.</small>}
            </div>
          )}
        </span>
        <input ref={fileRef} type="file" hidden accept=".docx,.txt,.md,.html,.htm" onChange={readFile} />
        <span className="dp-pop-w">{btn("docs", "link", "Liên kết Docs")}
          {menu === "docs" && (
            <form className="dp-pop" onSubmit={saveDocUrl}>
              <b>Liên kết Google Docs / Word online</b>
              {draft?.docUrl && <p className="dp-cur">Đang liên kết: <a href={draft.docUrl} target="_blank" rel="noreferrer">{draft.docUrl.slice(0, 60)}</a></p>}
              <div className="dp-row"><input value={docUrl} onChange={e => setDocUrl(e.target.value)} placeholder="https://docs.google.com/document/…" aria-label="Link tài liệu" disabled={!canEdit} /><button className="btn btn-primary btn-small" disabled={!canEdit || !docUrl.trim()}>Lưu</button></div>
              <small>Cả nhóm mở được link từ phần này. Muốn ghép vào bài: mở Docs → Tải xuống .docx → “Nhập tài liệu”.</small>
            </form>
          )}
        </span>
        <span className="dp-pop-w">{btn("src", "src", "Thêm từ nguồn")}
          {menu === "src" && (
            <div className="dp-pop wide">
              <b>Chèn trích dẫn vào vị trí con trỏ</b>
              {mine.length > 0 && <><small className="dp-cap">Nguồn của {label}</small>{mine.map((s, i) => <button key={i} className="dp-mi" disabled={!canEdit} onClick={() => cite(s)}><b>[{i + 1}] {s.title}</b><small>{s.origin || s.url || "—"}</small></button>)}</>}
              {others.length > 0 && <><small className="dp-cap">Nguồn khác của nhóm (thêm vào phần này)</small>{others.slice(0, 8).map((s, i) => <button key={i} className="dp-mi" disabled={!canEdit} onClick={() => cite(s)}><b>{s.title}</b><small>{s.from || s.origin || s.url || ""}</small></button>)}</>}
              {!mine.length && !others.length && <small className="dp-note">Nhóm chưa có nguồn nào – thêm nguồn mới bên dưới hoặc dùng ONTA AI → Tìm nguồn.</small>}
              {canEdit && (
                <form className="dp-newsrc" onSubmit={addSource}>
                  <small className="dp-cap">Thêm nguồn mới</small>
                  <input value={newSrc.title} onChange={e => setNewSrc({ ...newSrc, title: e.target.value })} placeholder="Tên tài liệu / bài báo *" aria-label="Tên nguồn" />
                  <div className="dp-row"><input value={newSrc.origin} onChange={e => setNewSrc({ ...newSrc, origin: e.target.value })} placeholder="Tác giả, năm" aria-label="Tác giả" /><input value={newSrc.url} onChange={e => setNewSrc({ ...newSrc, url: e.target.value })} placeholder="Link (nếu có)" aria-label="Link nguồn" /></div>
                  <button className="btn btn-primary btn-small" disabled={!newSrc.title.trim()}>Thêm & chèn trích dẫn</button>
                </form>
              )}
            </div>
          )}
        </span>
        <span className="dp-pop-w">{btn("hist", "hist", "Lịch sử phiên bản")}
          {menu === "hist" && (
            <div className="dp-pop wide">
              <div className="dp-row sb"><b>Lịch sử phiên bản – {label}</b>{canEdit && <button className="btn btn-outline btn-small" onClick={async () => { await snapshot(editorRef.current?.html() || "", "Lưu thủ công"); notify("Đã lưu phiên bản hiện tại", "success"); }}>Lưu phiên bản</button>}</div>
              {versions.length ? <ul className="dp-vers">{versions.slice(0, 30).map(v => (
                <li key={v.id} className={preview?.id === v.id ? "on" : ""}>
                  <span><b>{whenText(v.at)}</b><small>{memberName(project, v.by)} · {v.words} từ · {v.label}</small></span>
                  <button className="dp-link" onClick={() => setPreview(p => (p?.id === v.id ? null : v))}>{preview?.id === v.id ? "Đóng" : "Xem"}</button>
                  {canEdit && <button className="dp-link" onClick={async () => { await replaceAll(v.html, "Trước khi khôi phục"); setMenu(""); setPreview(null); notify(`Đã khôi phục bản lúc ${whenText(v.at)}`, "success"); }}>Khôi phục</button>}
                </li>
              ))}</ul> : <small className="dp-note">Chưa có phiên bản nào. ONTA tự lưu một phiên bản mỗi 10 phút khi có người sửa, và trước khi nhập file hay khôi phục.</small>}
              {preview && <div className="dp-prev" dangerouslySetInnerHTML={{ __html: cleanHtml(preview.html) }} />}
            </div>
          )}
        </span>
        <span className="dp-pop-w dp-exp">
          <button className={`btn btn-primary btn-small dp-expb ${menu === "exp" ? "on" : ""}`} aria-expanded={menu === "exp"} onClick={() => setMenu(m => (m === "exp" ? "" : "exp"))}><I d={IC.exp} s={16} />Xuất file ▾</button>
          {menu === "exp" && (
            <div className="dp-pop right">
              <button className="dp-mi" onClick={exportWord}><b>Word – {label}</b><small>Phần đang mở, giữ định dạng</small></button>
              <button className="dp-mi" onClick={() => { setMenu(""); exportAll(); }}><b>Word – cả bài</b><small>Bìa, mục lục, các phần theo “Thứ tự ghép bài”</small></button>
              <button className="dp-mi" onClick={exportPdf}><b>PDF – {label}</b><small>Mở trang in → chọn “Lưu dưới dạng PDF”</small></button>
              <button className="dp-mi" onClick={copyContent}><b>Sao chép nội dung</b><small>Dán vào Zalo, email…</small></button>
            </div>
          )}
        </span>
      </div>

      {draft?.docUrl && <p className="dp-linked"><I d={IC.link} s={14} />Đã liên kết tài liệu ngoài: <a href={draft.docUrl} target="_blank" rel="noreferrer">Mở tài liệu ↗</a>{canEdit && <button className="dp-link" onClick={unlinkDoc}>Bỏ liên kết</button>}</p>}
      {pending && (
        <div className="dp-confirm" role="alertdialog" aria-label="Nhập tài liệu">
          <span><b>{pending.name}</b> – {label} đang có nội dung. Nhập thế nào?</span>
          <button className="btn btn-primary btn-small" onClick={() => applyImport("end")}>Thêm vào cuối</button>
          <button className="btn btn-outline btn-small" onClick={() => applyImport("replace")}>Thay toàn bộ</button>
          <button className="dp-link" onClick={() => setPending(null)}>Huỷ</button>
          <small>Nội dung cũ được lưu trong Lịch sử phiên bản.</small>
        </div>
      )}
      {!canEdit && <p className="dp-ro">Bạn đang xem {label} – chỉ người được giao, Biên tập hoặc nhóm trưởng sửa được{task.status === "approved" ? " (phần đã duyệt)" : ""}. Bạn vẫn bình luận được ở tab “Ghi chú & Bình luận”.</p>}

      <div className="dp-paper">
        <h2 className="dp-sec">{label.replace("Phần ", "")}. {task.title}</h2>
        <DocEditor ref={editorRef} value={value} readOnly={!canEdit} onChange={change} onSelect={onSelText} zoom={zoom} notify={notify}
          placeholder={canEdit ? "Bắt đầu viết phần này… (tự lưu khi gõ · dán từ Word giữ định dạng · Tab để thụt lề)" : "Phần này chưa có nội dung."} />
      </div>

      <footer className="dp-f">
        <span>{words.toLocaleString("vi-VN")} từ</span>
        <span className="dp-last">{draft?.updatedAt ? <>Lần chỉnh sửa cuối: {whenText(draft.updatedAt)}{draft.updatedBy ? <> bởi <b>{memberName(project, draft.updatedBy)}</b></> : null}</> : "Chưa có chỉnh sửa"}</span>
        <span className="dp-zoom"><button aria-label="Thu nhỏ" disabled={zoom <= 70} onClick={() => setZoom(z => z - 10)}>−</button><b>{zoom}%</b><button aria-label="Phóng to" disabled={zoom >= 160} onClick={() => setZoom(z => z + 10)}>+</button></span>
        <button className="dp-fs" aria-label={full ? "Thoát toàn màn hình" : "Toàn màn hình"} title={full ? "Thoát toàn màn hình (Esc)" : "Toàn màn hình"} onClick={() => setFull(f => !f)}><I d={IC.full} /></button>
      </footer>
    </section>
  );
}
