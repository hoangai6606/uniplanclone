// Trình soạn thảo có định dạng cho "Bản làm bài chung" (Pro): contentEditable + thanh công cụ.
// Mọi HTML vào/ra (dán, nhập file, AI, của người khác) đều qua DOMPurify – không chạy được mã lạ trong bài.
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import DOMPurify from "dompurify";

const TAGS = ["p", "br", "h1", "h2", "h3", "h4", "strong", "b", "em", "i", "u", "s", "strike", "del", "sub", "sup", "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "a", "img", "span", "div", "blockquote", "hr", "font"];
const ATTR = ["href", "src", "alt", "style", "colspan", "rowspan", "face", "size", "target", "rel", "width", "height"];
let hooked = false;
/** Lọc HTML an toàn: chỉ giữ thẻ định dạng; link mở tab mới; ảnh chỉ http(s) hoặc data:image. */
export function cleanHtml(html) {
  if (!hooked) {
    DOMPurify.addHook("afterSanitizeAttributes", n => {
      if (n.tagName === "A") { n.setAttribute("target", "_blank"); n.setAttribute("rel", "noopener noreferrer"); }
      if (n.tagName === "IMG" && !/^(https?:|data:image\/(png|jpe?g|gif|webp);)/i.test(n.getAttribute("src") || "")) n.remove();
    });
    hooked = true;
  }
  return DOMPurify.sanitize(String(html || ""), { ALLOWED_TAGS: TAGS, ALLOWED_ATTR: ATTR, ALLOW_DATA_ATTR: false });
}

/** Nén ảnh trong trình duyệt (tối đa 1000px, JPEG) để bài vẫn lưu được. */
export function compressImage(file, max = 1000) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.72));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Không đọc được ảnh")); };
    img.src = url;
  });
}

const BLOCKS = [["p", "Văn bản"], ["h2", "Heading 1"], ["h3", "Heading 2"], ["h4", "Heading 3"], ["blockquote", "Trích dẫn"]];
const FONTS = ["Times New Roman", "Arial", "Calibri", "Cambria", "Roboto", "Georgia"];
const SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28];
const P = {
  undo: "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11", redo: "m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13",
  bold: "M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z", italic: "M19 4h-9M14 20H5M15 4 9 20", underline: "M6 4v6a6 6 0 0 0 12 0V4M4 21h16",
  align: "M4 6h16M4 10h10M4 14h16M4 18h10", list: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
  image: "M4 5h16v14H4zM4 15l4-4 5 5 3-3 4 4M15.5 9.5h.01", table: "M4 5h16v14H4zM4 10h16M4 15h16M10 5v14M15 5v14", more: "M5 12h.01M12 12h.01M19 12h.01"
};
const I = ({ d }) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

/**
 * @param value HTML đang lưu (đã lọc) · @param readOnly chỉ xem · @param onChange(html) khi người dùng sửa
 * @param onSelect(text) đoạn đang chọn (cho AI / bình luận) · @param zoom phần trăm
 * ref: insertHtml(html, {replace}), selectedText(), scrollToHeading(i), findText(s), html(), focus()
 */
const DocEditor = forwardRef(function DocEditor({ value, readOnly, onChange, onSelect, zoom = 100, placeholder, notify, compact = false }, ref) {
  const box = useRef(null);
  const range = useRef(null);
  const shown = useRef(null);
  const [state, setState] = useState({ block: "p", font: "", size: "", bold: false, italic: false, underline: false });
  const [pop, setPop] = useState(""); // link | image | table | align | more
  const [link, setLink] = useState("");
  const [grid, setGrid] = useState([0, 0]);
  const fileRef = useRef(null);

  // Nội dung từ ngoài (đổi phần, người khác sửa, khôi phục…) – không ghi đè khi người dùng đang gõ trong ô
  // value = { html, k }: k đổi = nạp lại (đổi phần, người khác sửa khi mình không gõ, khôi phục, nhập file…)
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.innerHTML = value?.html || "";
    shown.current = el.innerHTML;
    range.current = null;
  }, [value?.k]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { try { document.execCommand("styleWithCSS", false, true); document.execCommand("defaultParagraphSeparator", false, "p"); } catch { /* bỏ qua */ } }, []);
  // Bài trống: bắt đầu bằng một đoạn <p> để dòng đầu cũng là đoạn văn (đúng định dạng khi xuất Word)
  const onFocus = () => {
    const el = box.current;
    if (readOnly || !el || el.innerHTML.trim()) return;
    el.innerHTML = "<p><br></p>";
    const r = document.createRange(); r.setStart(el.firstChild, 0); r.collapse(true);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  };

  const emit = () => { const h = box.current.innerHTML; shown.current = h; onChange?.(h); };
  const inBox = n => n && box.current && (n === box.current || box.current.contains(n));
  const save = () => { const s = window.getSelection(); if (s.rangeCount && inBox(s.anchorNode)) range.current = s.getRangeAt(0).cloneRange(); };
  const restore = () => {
    box.current.focus();
    const s = window.getSelection();
    if (range.current) { s.removeAllRanges(); s.addRange(range.current); }
    else { const r = document.createRange(); r.selectNodeContents(box.current); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
  };
  const exec = (cmd, arg) => { if (readOnly) return; restore(); document.execCommand(cmd, false, arg); save(); emit(); refresh(); };
  const refresh = () => {
    const s = window.getSelection();
    if (!s.rangeCount || !inBox(s.anchorNode)) return;
    let n = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement;
    let block = "p";
    for (let x = n; x && x !== box.current; x = x.parentElement) { const t = x.tagName.toLowerCase(); if (BLOCKS.some(b => b[0] === t)) { block = t; break; } }
    const cs = n && getComputedStyle(n);
    setState({
      block, font: cs ? cs.fontFamily.split(",")[0].replace(/["']/g, "") : "", size: cs ? String(Math.round(parseFloat(cs.fontSize) * 0.75)) : "",
      bold: document.queryCommandState("bold"), italic: document.queryCommandState("italic"), underline: document.queryCommandState("underline")
    });
    onSelect?.(s.isCollapsed ? "" : s.toString().trim().slice(0, 1200));
  };
  useEffect(() => {
    const h = () => { const s = window.getSelection(); if (s.rangeCount && inBox(s.anchorNode)) { save(); refresh(); } };
    document.addEventListener("selectionchange", h);
    return () => document.removeEventListener("selectionchange", h);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const insertHtml = (html, { replace = false, block = false } = {}) => {
    if (readOnly) return false;
    const clean = cleanHtml(html);
    restore();
    // Đoạn văn (AI, dàn ý…): chèn thành đoạn mới ngay sau đoạn đang đứng, không dính vào giữa câu
    if (block && !replace) {
      const s = window.getSelection();
      let n = s.rangeCount ? s.getRangeAt(0).endContainer : null;
      while (n && n.parentNode !== box.current) n = n.parentNode;
      const tpl = document.createElement("template");
      tpl.innerHTML = clean;
      const nodes = [...tpl.content.childNodes];
      if (n && n !== box.current) n.after(tpl.content); else box.current.append(tpl.content);
      const lastNode = nodes[nodes.length - 1];
      if (lastNode) { const r = document.createRange(); r.selectNodeContents(lastNode); r.collapse(false); s.removeAllRanges(); s.addRange(r); lastNode.scrollIntoView?.({ behavior: "smooth", block: "nearest" }); }
      save(); emit();
      return true;
    }
    if (!replace) { const s = window.getSelection(); if (s.rangeCount && !s.isCollapsed) s.collapseToEnd(); }
    document.execCommand("insertHTML", false, clean);
    save(); emit();
    return true;
  };
  useImperativeHandle(ref, () => ({
    insertHtml,
    selectedText: () => { const s = window.getSelection(); return s.rangeCount && inBox(s.anchorNode) && !s.isCollapsed ? s.toString().trim() : ""; },
    html: () => box.current?.innerHTML || "",
    focus: () => restore(),
    // Chèn khối (VD tiêu đề một mục dàn ý) ngay trước tiêu đề thứ `before`, hoặc cuối bài; đặt con trỏ vào đoạn trống vừa chèn
    placeBlock: (html, before = -1) => {
      if (readOnly || !box.current) return false;
      const el = box.current;
      if (/^\s*(<p>\s*(<br\s*\/?>)?\s*<\/p>)?\s*$/i.test(el.innerHTML)) el.innerHTML = "";
      const tpl = document.createElement("template");
      tpl.innerHTML = cleanHtml(html);
      const nodes = [...tpl.content.childNodes];
      const h = before >= 0 ? el.querySelectorAll("h1,h2,h3,h4")[before] : null;
      let top = h;
      while (top && top.parentNode !== el) top = top.parentNode;
      if (top) top.before(tpl.content); else el.append(tpl.content);
      const target = nodes.filter(n => n.nodeType === 1).pop();
      if (target) {
        const r = document.createRange(); r.selectNodeContents(target); r.collapse(true);
        el.focus(); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
        target.scrollIntoView?.({ behavior: "smooth", block: "center" });
        const head = nodes.find(n => n.nodeType === 1 && /^H[1-4]$/.test(n.tagName));
        if (head) { head.classList.add("de-flash"); setTimeout(() => head.classList.remove("de-flash"), 1400); }
      }
      save(); emit();
      return true;
    },
    // Đặt con trỏ vào cuối nội dung dưới tiêu đề thứ i (để viết tiếp đúng mục)
    focusHeading: i => {
      const el = box.current;
      const h = el?.querySelectorAll("h1,h2,h3,h4")[i];
      if (!h) return false;
      let top = h;
      while (top.parentNode !== el) top = top.parentNode;
      let last = top;
      for (let n = top.nextElementSibling; n && !/^H[1-4]$/.test(n.tagName); n = n.nextElementSibling) last = n;
      h.scrollIntoView({ behavior: "smooth", block: "start" });
      h.classList.add("de-flash"); setTimeout(() => h.classList.remove("de-flash"), 1400);
      if (!readOnly) {
        if (last === top) { const p = document.createElement("p"); p.innerHTML = "<br>"; top.after(p); last = p; emit(); }
        const r = document.createRange(); r.selectNodeContents(last); r.collapse(false);
        el.focus({ preventScroll: true }); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); save();
      }
      return true;
    },
    scrollToHeading: i => { const h = box.current?.querySelectorAll("h1,h2,h3,h4")[i]; if (h) { h.scrollIntoView({ behavior: "smooth", block: "start" }); h.classList.add("de-flash"); setTimeout(() => h.classList.remove("de-flash"), 1400); } },
    findText: str => {
      const q = String(str || "").trim().slice(0, 60);
      if (!q || !box.current) return false;
      const w = document.createTreeWalker(box.current, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const i = n.data.indexOf(q);
        if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + q.length); const s = window.getSelection(); s.removeAllRanges(); s.addRange(r); n.parentElement.scrollIntoView({ behavior: "smooth", block: "center" }); return true; }
      }
      return false;
    }
  }));

  const onPaste = e => {
    if (readOnly) return;
    const d = e.clipboardData;
    const img = [...(d.files || [])].find(f => f.type.startsWith("image/"));
    e.preventDefault();
    if (img) { compressImage(img).then(src => insertHtml(`<img src="${src}" alt="">`)).catch(err => notify?.(err.message, "error")); return; }
    const html = d.getData("text/html");
    if (html) insertHtml(html.replace(/<!--[\s\S]*?-->/g, "").replace(/<o:p>[\s\S]*?<\/o:p>/g, "").replace(/class="?Mso\w*"?/g, ""));
    else document.execCommand("insertText", false, d.getData("text/plain"));
    emit();
  };
  const setSize = pt => {
    if (readOnly) return;
    restore();
    document.execCommand("styleWithCSS", false, false);
    document.execCommand("fontSize", false, "7");
    document.execCommand("styleWithCSS", false, true);
    box.current.querySelectorAll('font[size="7"]').forEach(f => { const s = document.createElement("span"); s.style.fontSize = `${pt}pt`; s.innerHTML = f.innerHTML; f.replaceWith(s); });
    save(); emit(); refresh();
  };
  const cell = () => { const s = window.getSelection(); let n = s.anchorNode; n = n?.nodeType === 1 ? n : n?.parentElement; return inBox(n) ? n.closest("td,th") : null; };
  const addRow = () => { restore(); const c = cell(); if (!c) { notify?.("Đặt con trỏ trong bảng trước", "info"); return; } const tr = c.parentElement; const nr = tr.cloneNode(true); nr.querySelectorAll("td,th").forEach(x => { const td = document.createElement("td"); td.innerHTML = "<br>"; x.replaceWith(td); }); tr.after(nr); emit(); };
  const addCol = () => { restore(); const c = cell(); if (!c) { notify?.("Đặt con trỏ trong bảng trước", "info"); return; } const i = [...c.parentElement.children].indexOf(c); c.closest("table").querySelectorAll("tr").forEach(tr => { const x = document.createElement(tr.children[i]?.tagName === "TH" ? "th" : "td"); x.innerHTML = "<br>"; tr.children[i]?.after(x); }); emit(); };
  const insertTable = (r, c) => {
    const head = `<tr>${Array.from({ length: c }, (_, j) => `<th>Cột ${j + 1}</th>`).join("")}</tr>`;
    const body = Array.from({ length: r - 1 }, () => `<tr>${Array.from({ length: c }, () => "<td><br></td>").join("")}</tr>`).join("");
    insertHtml(`<table><tbody>${head}${body}</tbody></table><p><br></p>`);
    setPop("");
  };
  const addLink = e => {
    e.preventDefault();
    let u = link.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    restore();
    const s = window.getSelection();
    if (s.isCollapsed) insertHtml(`<a href="${u.replace(/"/g, "%22")}">${u.replace(/</g, "&lt;")}</a>&nbsp;`);
    else exec("createLink", u);
    setLink(""); setPop("");
  };
  const onImage = async e => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    try { const src = await compressImage(f); insertHtml(`<img src="${src}" alt="${f.name.replace(/"/g, "")}">`); }
    catch (err) { notify?.(err.message, "error"); }
    setPop("");
  };
  const tb = (key, label, on, fn, d) => <button type="button" key={key} className={`de-b ${on ? "on" : ""}`} title={label} aria-label={label} aria-pressed={on || undefined} disabled={readOnly} onMouseDown={e => e.preventDefault()} onClick={fn}><I d={d || P[key]} /></button>;
  const toggle = p => setPop(x => (x === p ? "" : p));

  return (
    <div className={`de ${readOnly ? "ro" : ""}`}>
      <div className="de-bar" role="toolbar" aria-label="Định dạng">
        {tb("undo", "Hoàn tác (Ctrl+Z)", false, () => exec("undo"))}
        {tb("redo", "Làm lại (Ctrl+Y)", false, () => exec("redo"))}
        <span className="de-sep" />
        <select className="de-sel" value={state.block} disabled={readOnly} aria-label="Kiểu đoạn" onChange={e => exec("formatBlock", `<${e.target.value}>`)}>{BLOCKS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        {!compact && <select className="de-sel de-font" value={FONTS.includes(state.font) ? state.font : ""} disabled={readOnly} aria-label="Phông chữ" onChange={e => exec("fontName", e.target.value)}><option value="" disabled>{state.font || "Phông chữ"}</option>{FONTS.map(f => <option key={f} value={f}>{f}</option>)}</select>}
        {!compact && <select className="de-sel de-size" value={SIZES.includes(Number(state.size)) ? state.size : ""} disabled={readOnly} aria-label="Cỡ chữ" onChange={e => setSize(e.target.value)}><option value="" disabled>{state.size || "Cỡ"}</option>{SIZES.map(s => <option key={s} value={String(s)}>{s}</option>)}</select>}
        <span className="de-sep" />
        {tb("bold", "Đậm (Ctrl+B)", state.bold, () => exec("bold"))}
        {tb("italic", "Nghiêng (Ctrl+I)", state.italic, () => exec("italic"))}
        {tb("underline", "Gạch chân (Ctrl+U)", state.underline, () => exec("underline"))}
        <span className="de-sep" />
        <span className="de-pop-w">{tb("align", "Căn lề", pop === "align", () => toggle("align"))}
          {pop === "align" && <div className="de-pop de-menu">{[["justifyLeft", "Căn trái"], ["justifyCenter", "Căn giữa"], ["justifyRight", "Căn phải"], ["justifyFull", "Căn đều hai bên"]].map(([c, t]) => <button type="button" key={c} onMouseDown={e => e.preventDefault()} onClick={() => { exec(c); setPop(""); }}>{t}</button>)}</div>}
        </span>
        {tb("list", "Danh sách gạch đầu dòng", false, () => exec("insertUnorderedList"))}
        {compact && tb("olist", "Danh sách đánh số", false, () => exec("insertOrderedList"), "M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1")}
        <span className="de-sep" />
        <span className="de-pop-w">{tb("link", "Chèn liên kết", pop === "link", () => toggle("link"))}
          {pop === "link" && <form className="de-pop de-form" onSubmit={addLink}><label>Địa chỉ liên kết<input autoFocus value={link} onChange={e => setLink(e.target.value)} placeholder="https://…" /></label><div><button className="btn btn-primary btn-small">Chèn</button><button type="button" className="btn btn-outline btn-small" onClick={() => { exec("unlink"); setPop(""); }}>Bỏ liên kết</button></div></form>}
        </span>
        <span className="de-pop-w">{tb("image", "Chèn ảnh", pop === "image", () => toggle("image"))}
          {pop === "image" && <div className="de-pop de-form"><button type="button" className="btn btn-primary btn-small" onClick={() => fileRef.current?.click()}>Chọn ảnh từ máy</button><small>Ảnh được nén còn tối đa 1000px để bài lưu nhẹ. Có thể dán ảnh trực tiếp (Ctrl+V).</small></div>}
        </span>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={onImage} />
        <span className="de-pop-w">{tb("table", "Chèn bảng", pop === "table", () => toggle("table"))}
          {pop === "table" && (
            <div className="de-pop de-grid" onMouseLeave={() => setGrid([0, 0])}>
              <small>{grid[0] ? `${grid[0]} hàng × ${grid[1]} cột` : "Chọn kích thước bảng"}</small>
              <div>{Array.from({ length: 36 }, (_, k) => { const r = Math.floor(k / 6) + 1, c = (k % 6) + 1; return <button type="button" key={k} aria-label={`${r} hàng ${c} cột`} className={r <= grid[0] && c <= grid[1] ? "on" : ""} onMouseEnter={() => setGrid([r, c])} onFocus={() => setGrid([r, c])} onMouseDown={e => e.preventDefault()} onClick={() => insertTable(Math.max(2, r), c)} />; })}</div>
            </div>
          )}
        </span>
        <span className="de-pop-w">{tb("more", "Thêm định dạng", pop === "more", () => toggle("more"))}
          {pop === "more" && <div className="de-pop de-menu">{[["insertOrderedList", "Danh sách đánh số"], ["strikeThrough", "Gạch ngang chữ"], ["superscript", "Chỉ số trên"], ["subscript", "Chỉ số dưới"], ["insertHorizontalRule", "Đường kẻ ngang"], ["removeFormat", "Xoá định dạng"]].map(([c, t]) => <button type="button" key={c} onMouseDown={e => e.preventDefault()} onClick={() => { exec(c); setPop(""); }}>{t}</button>)}
            <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { addRow(); setPop(""); }}>Bảng: thêm hàng</button>
            <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { addCol(); setPop(""); }}>Bảng: thêm cột</button></div>}
        </span>
      </div>
      <div className="de-scroll">
        <div ref={box} className="de-page" style={{ zoom: zoom / 100 }} contentEditable={!readOnly} suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Nội dung phần bài"
          data-ph={placeholder} onInput={emit} onPaste={onPaste} onBlur={save} onFocus={onFocus} onKeyUp={refresh} onMouseUp={refresh}
          onKeyDown={e => { if (e.key === "Tab" && !readOnly) { e.preventDefault(); document.execCommand(e.shiftKey ? "outdent" : "indent"); emit(); } }} />
      </div>
    </div>
  );
});
export default DocEditor;
