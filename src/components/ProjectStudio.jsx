// PRO – Sẵn sàng nộp (theo thiết kế "Bản làm bài chung"):
// trái  : Cấu trúc bài (phần + tiêu đề con trong bài, thêm / đổi tên phần) · Phân công (người phụ trách, trạng thái, đổi người)
// giữa  : Bản làm bài chung – soạn phần đang chọn có định dạng, tự lưu, nhập Word, liên kết Docs, trích dẫn, lịch sử phiên bản, xuất file
// phải  : ONTA AI / Ghi chú & Bình luận · Kiểm tra trước khi nộp · Thứ tự ghép bài ra Word · Tài liệu & Nguồn tham khảo
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { memberName, workers } from "../lib/task.js";
import { daysUntil, formatShort } from "../lib/date.js";
import { copyText, downloadFile } from "../lib/utils.js";
import { readinessChecks, readinessOutcome } from "../lib/paid.js";
import { memberStats } from "../lib/contribution.js";
import { canEditSection } from "../lib/sharedDoc.js";
import { REQ_STATUS } from "./PaidTools.jsx";
import { Avatar } from "./ui.jsx";
import { isFixTask, mergeParts, finalIssues } from "../lib/delivery.js";
import { htmlOf, outlineOf, renumberCites } from "../lib/richDoc.js";
import { cleanHtml } from "./DocEditor.jsx";
import DocPane from "./DocPane.jsx";
import DocAside, { Fold, firstPart, PART_ST } from "./DocAside.jsx";

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const LV_ICON = { ok: "✓", warn: "!", bad: "✕" };
const I = ({ d, s = 20 }) => <svg viewBox="0 0 24 24" width={s} height={s} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const IC = {
  tree: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", plus: "M12 5v14M5 12h14", pen: "M4 20h4L19 9l-4-4L4 16v4z", dots: "M5 12h.01M12 12h.01M19 12h.01",
  people: "M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM22 19v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8",
  check: "M4 4h16v16H4zM8 12l3 3 5-6", layers: "M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5", folder: "M3 7h6l2 2h10v10H3z", ok: "M5 12l4 4L19 6"
};

/** Hồ sơ đồ án dạng HTML mà Word mở được (.doc): bìa, mục lục, từng phần (giữ định dạng), bảng yêu cầu, đóng góp, tài liệu tham khảo. */
function buildDossier({ project, sections, reqs, shares, name, link, parts, sources, drafts = {} }) {
  const members = Object.values(project.members || {}).filter(m => m.role !== "teacher");
  const refs = [...(project.materials || []).map(m => [m.name, m.url]), ...(project.announcements || []).flatMap(a => (a.links || []).map(l => [l.name, l.url]))];
  const idxOf = s => sources.findIndex(x => (x.url || x.title || "").toLowerCase() === (s.url || s.title || "").toLowerCase()) + 1;
  const body = (t, i) => {
    const d = drafts[t.id];
    if (d?.html && parts[i].text) return cleanHtml(renumberCites(htmlOf(d), d.sources, idxOf));
    if (parts[i].text) return parts[i].text.split(/\n+/).filter(p => p.trim()).map(p => `<p>${esc(p)}</p>`).join("");
    return link(t) ? `<p class="meta">Bài làm gốc: <a href="${esc(link(t))}">${esc(link(t))}</a></p><p class="hint">[Bài nằm ở link ngoài, dán nội dung phần ${i + 1} vào đây]</p>` : `<p class="hint">Chưa có nội dung cho phần này.</p>`;
  };
  const part = (t, i) => `<h2>${i + 1}. ${esc(t.title)}</h2><p class="meta">Người thực hiện: ${esc(name(t.assigneeId))}${t.expectedOutput ? ` · Đầu ra: ${esc(t.expectedOutput)}` : ""}</p>${body(t, i)}`;
  return `<html><head><meta charset="utf-8"><title>${esc(project.name)}</title><style>
body{font-family:'Times New Roman',serif;font-size:13pt;line-height:1.5} h1{text-align:center;font-size:20pt} h2{font-size:15pt;margin-top:22pt}
.cover{text-align:center;margin-bottom:40pt} table{border-collapse:collapse;width:100%} td,th{border:1px solid #888;padding:4pt 8pt;font-size:11.5pt;vertical-align:top}
th{background:#eef2f7} img{max-width:100%} .hint{color:#777;font-style:italic} .meta{color:#444}
</style></head><body>
<div class="cover"><h1>${esc(project.name)}</h1>${project.course ? `<p>Môn: ${esc(project.course)}</p>` : ""}${project.deadline ? `<p>Hạn nộp: ${esc(formatShort(project.deadline))}/${esc(project.deadline.slice(0, 4))}</p>` : ""}
<p><b>Thành viên</b></p>${members.map(m => `<p>${esc(m.name)}${m.role === "leader" ? " (nhóm trưởng)" : ""}</p>`).join("")}</div>
<h2>MỤC LỤC</h2><ol>${sections.map(t => `<li>${esc(t.title)}</li>`).join("")}</ol>
${sections.map(part).join("")}
${reqs.length ? `<h2>BẢNG ĐỐI CHIẾU YÊU CẦU ĐỀ BÀI</h2><table><tr><th>#</th><th>Yêu cầu</th><th>Trạng thái</th><th>Ghi chú</th></tr>${reqs.map((q, i) => `<tr><td>${i + 1}</td><td>${esc(q.text)}</td><td>${esc(REQ_STATUS[q.status]?.label)}</td><td>${esc(q.note || "")}</td></tr>`).join("")}</table>` : ""}
<h2>BẢNG PHÂN CÔNG VÀ ĐÓNG GÓP</h2><table><tr><th>Thành viên</th><th>Phần đã duyệt</th><th>Tỷ lệ đóng góp</th></tr>${shares.map(m => `<tr><td>${esc(m.name)}</td><td>${m.done}/${m.total}</td><td>${m.share}%</td></tr>`).join("")}</table>
${sources.length ? `<h2>NGUỒN TRÍCH DẪN</h2><ol>${sources.map(s => `<li>${esc(s.title)}${s.origin ? `, ${esc(s.origin)}` : ""}${s.url ? ` – ${esc(s.url)}` : ""}</li>`).join("")}</ol>` : ""}
${refs.length ? `<h2>TÀI LIỆU THAM KHẢO</h2><ol>${refs.map(([n, u]) => `<li>${esc(n)}${u ? ` – ${esc(u)}` : ""}</li>`).join("")}</ol>` : ""}
</body></html>`;
}

const partFromUrl = () => { try { return new URLSearchParams(location.hash.split("?")[1] || "").get("part") || ""; } catch { return ""; } };

export function ProjectStudio({ project, tasks, role }) {
  const { backend, forecasts, notify, actions, user } = useApp();
  const [reqs, setReqs] = useState([]);
  const [open, setOpen] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [skip, setSkip] = useState([]); // các phần nhóm trưởng bỏ khỏi bản ghép
  const key = `onta_studio_${project.id}`;
  const [order, setOrder] = useState(() => { try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch { return []; } });
  useEffect(() => backend.watchRequirements(project.id, setReqs), [backend, project.id]);
  useEffect(() => backend.watchDrafts(project.id, setDrafts, () => setDrafts({})), [backend, project.id]);
  const isLeader = role === "leader";
  const name = id => (id === "all" ? "Cả nhóm" : !id ? "Chưa có người nhận" : memberName(project, id));
  const shares = useMemo(() => memberStats(project, tasks), [project, tasks]);
  const daysLeft = project.deadline ? daysUntil(project.deadline) : null;
  const r = readinessChecks({ tasks, reqs, forecast: forecasts[project.id], shares, memberName: name, daysLeft });

  // Các phần: mỗi phần việc chính là một mục; nhóm trưởng sắp thứ tự (lưu trên trình duyệt)
  const core = tasks.filter(t => !t.deferred && !isFixTask(t));
  const sections = [...core].sort((a, b) => {
    const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || (a.dueDate || "").localeCompare(b.dueDate || "");
  });
  const saveOrder = ids => { setOrder(ids); try { localStorage.setItem(key, JSON.stringify(ids)); } catch { /* bỏ qua */ } };
  const move = (id, d) => {
    const ids = sections.map(t => t.id);
    const i = ids.indexOf(id), j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    saveOrder(ids);
  };
  const [drag, setDrag] = useState(null);
  const dropOn = id => {
    if (!drag || drag === id) return;
    const from = sections.findIndex(t => t.id === drag), to = sections.findIndex(t => t.id === id);
    const ids = sections.map(t => t.id).filter(x => x !== drag);
    ids.splice(ids.indexOf(id) + (from < to ? 1 : 0), 0, drag);
    saveOrder(ids);
  };
  const link = t => (t.handoffs || []).filter(h => h.url).slice(-1)[0]?.url || "";

  const chosen = sections.filter(t => !skip.includes(t.id));
  const merged = mergeParts(chosen, drafts);
  const issues = finalIssues({ sections: chosen, drafts, reqs });
  const exportDoc = () => {
    if (!chosen.length) { notify("Chọn ít nhất một phần để ghép.", "error"); return; }
    downloadFile(`${project.name.replace(/[\\/:*?"<>|]/g, "")} - bao cao chung.doc`, buildDossier({ project, sections: chosen, reqs, shares, name, link, parts: merged.parts, sources: merged.sources, drafts }), "application/msword;charset=utf-8");
    notify(`Đã ghép ${merged.parts.filter(p => p.text).length}/${chosen.length} phần có nội dung trong ONTA. Mở bằng Word để chỉnh sửa, bài gốc không đổi.`, "success");
  };
  const copyIssues = async () => {
    const ok = await copyText([`BẢNG LỖI CUỐI – ${project.name}`, issues.evidence, issues.approved, ...issues.rows.map(x => `- ${x.kind}: ${x.where} – ${x.note}`)].join("\n"));
    notify(ok ? "Đã sao chép bảng lỗi." : "Không sao chép được.", ok ? "success" : "error");
  };
  const copyOutline = async () => {
    const ok = await copyText([`DÀN Ý – ${project.name}`, ...sections.flatMap((t, i) => [`${i + 1}. ${t.title} – ${name(t.assigneeId)}`, ...outlineOf(htmlOf(drafts[t.id])).map(h => `${"   ".repeat(h.level - 1)}${h.text}`)])].join("\n"));
    notify(ok ? "Đã sao chép dàn ý." : "Không sao chép được.", ok ? "success" : "error");
  };
  const goTab = tab => navigate(`/projects/${project.id}?tab=${tab}`, { replace: true });
  const pending = r.checks.filter(c => c.level !== "ok").length;
  const oc = readinessOutcome(r, project.humanChecks);
  const toggleHuman = h => actions.updateProject(project, { humanChecks: { ...(project.humanChecks || {}), [h.id]: h.done ? null : { by: user.id, at: new Date().toISOString() } } }, `${h.done ? "bỏ xác nhận" : "xác nhận"} "${h.label}"`, "Đã lưu");
  const ACT = {
    approved: isLeader && ["Mở Bàn giao để duyệt", "handoffs"], evidence: ["Bổ sung bài nộp", "handoffs"],
    requirements: [reqs.length ? "Mở Kiểm tra yêu cầu" : "Nhập đề bài để đối chiếu", "requirements"],
    fixes: ["Mở Bàn giao", "handoffs"], time: ["Mở Cứu tiến độ", "rescue"], contribution: ["Xem Đóng góp", "contribution"]
  };
  const todo = pending + oc.humanLeft;

  // ---------- Phần đang chọn ----------
  const [sel, setSel] = useState(partFromUrl);
  const pickDefault = firstPart(sections, user.id);
  useEffect(() => { if (!sections.some(t => t.id === sel) && pickDefault) setSel(pickDefault.id); }, [sections, sel, pickDefault]);
  const idx = sections.findIndex(t => t.id === sel);
  const task = sections[idx];
  const label = task ? `Phần ${idx + 1}` : "";
  const canEdit = Boolean(task) && role !== "teacher" && canEditSection(project, task, user.id) && task.status !== "approved";
  const editorRef = useRef(null);
  const [selText, setSelText] = useState("");
  const [fold, setFold] = useState("");
  const [expand, setExpand] = useState({});
  const pick = (id, then) => { setSel(id); setSelText(""); setExpand(e => ({ ...e, [id]: true })); if (then) setTimeout(then, 450); };
  const onPickComment = (id, quote) => pick(id, () => { if (!editorRef.current?.findText(quote)) notify("Đoạn này đã được sửa hoặc xoá khỏi bài.", "info"); });

  // ---------- Cấu trúc bài: thêm / đổi tên phần (nhóm trưởng) ----------
  const people = workers(project);
  const [adding, setAdding] = useState(false);
  const [nv, setNv] = useState({ title: "", assigneeId: "" });
  const [renaming, setRenaming] = useState(false);
  const [names, setNames] = useState({});
  const [menu, setMenu] = useState("");
  const [reassign, setReassign] = useState(false);
  const addSection = async e => {
    e.preventDefault();
    const title = nv.title.trim();
    if (!title) return;
    const assigneeId = nv.assigneeId || people[0]?.id || project.leaderId;
    try {
      if (project.doc?.title) await actions.addDocSection(project, { title, assigneeId, dueDate: project.deadline || "" });
      else await actions.createTask(project, { title, assigneeId, dueDate: project.deadline || "", checkpointDate: "", priority: "medium", hours: 4, dependsOn: [], expectedOutput: `Viết phần “${title}”`, description: "" });
      setNv({ title: "", assigneeId: "" }); setAdding(false);
    } catch { /* thông báo lỗi đã hiện */ }
  };
  const saveNames = async () => {
    const changed = sections.filter(t => names[t.id] !== undefined && names[t.id].trim() && names[t.id].trim() !== t.title);
    for (const t of changed) await actions.updateTask(project, t, { title: names[t.id].trim() }, `đổi tên phần "${t.title}" thành "${names[t.id].trim()}"`, null).catch(() => {});
    if (changed.length && project.doc?.sections) {
      const map = Object.fromEntries(changed.map(t => [t.id, names[t.id].trim()]));
      await actions.updateProject(project, { doc: { ...project.doc, sections: project.doc.sections.map(s => (map[s.taskId] ? { ...s, title: map[s.taskId] } : s)) } }, null, null).catch(() => {});
    }
    if (changed.length) notify(`Đã đổi tên ${changed.length} phần`, "success");
    setRenaming(false); setNames({});
  };
  const reassignTo = (t, id) => actions.updateTask(project, t, { assigneeId: id }, `giao phần "${t.title}" cho ${name(id)}`, `Đã giao ${t.title} cho ${name(id)}`).catch(() => {});

  // ---------- Nguồn của cả bài ----------
  const allSources = useMemo(() => {
    const out = [];
    sections.forEach((t, i) => (drafts[t.id]?.sources || []).forEach((s, j) => out.push({ ...s, from: `Phần ${i + 1}`, n: j + 1, taskId: t.id })));
    (project.materials || []).filter(m => m.url || m.name).forEach(m => out.push({ title: m.name, url: m.url || "", from: "Tài liệu nhóm" }));
    return out;
  }, [sections, drafts, project.materials]);
  const saveSources = list => backend.saveDraft(project.id, sel, { sources: list, updatedBy: user.id }).catch(e => notify(e?.message || "Không lưu được nguồn", "error"));

  const docState = t => (drafts[t.id]?.text ? "có bài trong ONTA" : link(t) ? "bài ở link ngoài" : "chưa có bài");

  return (
    <div className="dw">
      {/* ================= TRÁI ================= */}
      <div className="dw-left">
        <section className="po-card" aria-label="Cấu trúc bài">
          <div className="po-h"><I d={IC.tree} /><b>Cấu trúc bài</b>
            <span className="po-tools">
              {isLeader && <button title="Thêm phần" aria-label="Thêm phần" className={adding ? "on" : ""} onClick={() => { setAdding(a => !a); setRenaming(false); }}><I d={IC.plus} s={18} /></button>}
              {isLeader && <button title="Đổi tên phần" aria-label="Đổi tên phần" className={renaming ? "on" : ""} onClick={() => { setRenaming(x => !x); setAdding(false); setNames({}); }}><I d={IC.pen} s={18} /></button>}
              <span className="po-pop-w"><button title="Thêm" aria-label="Tuỳ chọn cấu trúc bài" aria-expanded={menu === "tree"} onClick={() => setMenu(m => (m === "tree" ? "" : "tree"))}><I d={IC.dots} s={18} /></button>
                {menu === "tree" && <div className="po-pop">
                  <button onClick={() => { setMenu(""); copyOutline(); }}>Sao chép dàn ý cả bài</button>
                  <button onClick={() => { setMenu(""); setFold("order"); }}>Sắp thứ tự ghép bài</button>
                  <button onClick={() => { setMenu(""); setExpand(Object.fromEntries(sections.map(t => [t.id, true]))); }}>Mở rộng tất cả</button>
                  <button onClick={() => { setMenu(""); setExpand(Object.fromEntries(sections.map(t => [t.id, false]))); }}>Thu gọn tất cả</button>
                  {project.doc?.title && <button onClick={() => { setMenu(""); navigate(`/bai-nhom/${project.id}`); }}>Mở Tài liệu chung</button>}
                </div>}
              </span>
            </span>
          </div>
          {adding && (
            <form className="po-add" onSubmit={addSection}>
              <input autoFocus value={nv.title} onChange={e => setNv({ ...nv, title: e.target.value })} placeholder={`Tên phần, VD: Kết luận`} aria-label="Tên phần mới" />
              <select value={nv.assigneeId} onChange={e => setNv({ ...nv, assigneeId: e.target.value })} aria-label="Người phụ trách">{people.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}<option value="all">Cả nhóm</option></select>
              <div><button className="btn btn-primary btn-small" disabled={!nv.title.trim()}>Thêm & giao việc</button><button type="button" className="btn btn-outline btn-small" onClick={() => setAdding(false)}>Huỷ</button></div>
            </form>
          )}
          <ul className="po-tree">
            {sections.map((t, i) => {
              const heads = outlineOf(htmlOf(drafts[t.id]));
              const on = t.id === sel, ex = expand[t.id] ?? on;
              return (
                <li key={t.id} className={on ? "on" : ""}>
                  <div className="po-row">
                    {heads.length > 0 ? <button className={`po-chev ${ex ? "ex" : ""}`} aria-label={ex ? "Thu gọn" : "Mở rộng"} aria-expanded={ex} onClick={() => setExpand(e => ({ ...e, [t.id]: !ex }))}>›</button> : <span className={`po-st ${t.status === "approved" ? "ok" : on ? "cur" : ""}`} aria-hidden="true">{t.status === "approved" ? "✓" : ""}</span>}
                    {renaming ? <input className="po-rename" value={names[t.id] ?? t.title} onChange={e => setNames(n => ({ ...n, [t.id]: e.target.value }))} aria-label={`Tên phần ${i + 1}`} />
                      : <button className="po-name" aria-current={on || undefined} onClick={() => pick(t.id)}><b>{i + 1}. {t.title}</b></button>}
                    {heads.length > 0 && t.status === "approved" && <span className="po-st ok" aria-label="Đã duyệt">✓</span>}
                  </div>
                  {ex && heads.length > 0 && <ul className="po-sub">{heads.map(h => <li key={h.index}><button className={`l${h.level}`} onClick={() => (on ? editorRef.current?.scrollToHeading(h.index) : pick(t.id, () => editorRef.current?.scrollToHeading(h.index)))}>{h.text}</button></li>)}</ul>}
                </li>
              );
            })}
          </ul>
          {renaming && <div className="po-renf"><button className="btn btn-primary btn-small" onClick={saveNames}>Lưu tên phần</button><button className="btn btn-outline btn-small" onClick={() => { setRenaming(false); setNames({}); }}>Huỷ</button></div>}
          {!sections.length && <p className="po-empty">Nhóm chưa có phần nào.{isLeader ? " Bấm + để thêm phần và giao việc." : ""}</p>}
        </section>

        <section className="po-card" aria-label="Phân công">
          <div className="po-h"><I d={IC.people} /><b>Phân công</b>
            <span className="po-tools"><span className="po-pop-w"><button aria-label="Tuỳ chọn phân công" aria-expanded={menu === "as"} onClick={() => setMenu(m => (m === "as" ? "" : "as"))}><I d={IC.dots} s={18} /></button>
              {menu === "as" && <div className="po-pop">
                {isLeader && <button onClick={() => { setMenu(""); setReassign(x => !x); }}>{reassign ? "Xong đổi người phụ trách" : "Đổi người phụ trách"}</button>}
                <button onClick={() => { setMenu(""); goTab("contribution"); }}>Xem đóng góp</button>
                {isLeader && <button onClick={() => { setMenu(""); goTab("members"); }}>Mời / quản lý thành viên</button>}
              </div>}
            </span></span>
          </div>
          <ul className="po-as">
            {sections.map((t, i) => {
              const [tone, txt] = PART_ST[t.status] || PART_ST.todo;
              return (
                <li key={t.id} className={t.id === sel ? "on" : ""}>
                  <button className="po-as-b" onClick={() => pick(t.id)}>
                    <Avatar name={name(t.assigneeId)} id={t.assigneeId || "none"} size={34} />
                    <span><b>{name(t.assigneeId)}{t.assigneeId && t.assigneeId === project.leaderId ? <small> (Nhóm trưởng)</small> : null}</b><small>{i + 1}. {t.title}</small></span>
                    {!reassign && (t.status === "approved" ? <i className="po-ok" aria-label="Đã duyệt"><I d={IC.ok} s={14} /></i> : <em className={`sa-st ${tone}`}>{txt}</em>)}
                  </button>
                  {reassign && <select value={t.assigneeId || ""} onChange={e => reassignTo(t, e.target.value)} aria-label={`Người phụ trách ${t.title}`}><option value="" disabled>Chọn người</option>{people.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}<option value="all">Cả nhóm</option></select>}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* ================= GIỮA ================= */}
      <DocPane project={project} task={task} label={label} draft={drafts[sel] || null} canEdit={canEdit} editorRef={editorRef} onSelText={setSelText}
        exportAll={exportDoc} sources={allSources} onSourcesChange={saveSources} />

      {/* ================= PHẢI ================= */}
      <DocAside project={project} sections={sections} drafts={drafts} reqs={reqs} task={task} label={label} canEdit={canEdit} editorRef={editorRef} selText={selText} onPick={onPickComment}>
        <Fold icon={IC.check} title="Kiểm tra trước khi nộp" open={fold === "check"} onToggle={() => setFold(f => (f === "check" ? "" : "check"))}
          badge={todo > 0 ? <span className="ps2-badge">Còn {todo} mục cần xử lý</span> : <span className="ps2-badge ok">Đã sẵn sàng</span>}>
          <ul className="ps2-checks">
            {r.checks.map(c => {
              const act = c.level !== "ok" && ACT[c.id];
              return (
                <li key={c.id} className={`lv-${c.level}`}>
                  <i aria-hidden="true">{LV_ICON[c.level]}</i>
                  <button className="ps2-ct" onClick={() => setOpen(open === c.id ? null : c.id)} disabled={!c.items.length} aria-expanded={open === c.id}><b>{c.title}</b><small>{c.detail}</small></button>
                  {act && <button className="ps2-act" onClick={() => goTab(act[1])}>{act[0]} →</button>}
                  {open === c.id && <ul className="ps2-items">{c.items.slice(0, 8).map(x => <li key={x}>{x}</li>)}{c.items.length > 8 && <li>… và {c.items.length - 8} mục nữa</li>}</ul>}
                </li>
              );
            })}
          </ul>
          <details className="ps2-human" open={oc.humanLeft > 0 && isLeader}>
            <summary>Cần người xác nhận <small>({oc.human.length - oc.humanLeft}/{oc.human.length}) – ONTA không tự kiểm tra được{isLeader ? "" : ", nhóm trưởng đánh dấu"}</small></summary>
            {oc.human.map(h => <label key={h.id} className={`ps-hc ${h.done ? "done" : ""}`}><input type="checkbox" checked={h.done} disabled={!isLeader} onChange={() => toggleHuman(h)} /><span>{h.label}</span></label>)}
          </details>
        </Fold>

        <Fold icon={IC.layers} title="Thứ tự ghép bài ra Word" open={fold === "order"} onToggle={() => setFold(f => (f === "order" ? "" : "order"))}>
          <p className="da-mute">{isLeader ? "Chọn phần nào vào bản ghép và sắp thứ tự (kéo thả hoặc ↑ ↓)." : "Thứ tự do nhóm trưởng sắp xếp."}</p>
          <ul className="ps2-order">
            {sections.map((t, i) => (
              <li key={t.id} className={drag === t.id ? "drag" : ""} draggable={isLeader} onDragStart={e => { setDrag(t.id); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDrag(null)} onDragOver={e => { if (drag) e.preventDefault(); }} onDrop={e => { e.preventDefault(); dropOn(t.id); setDrag(null); }}>
                {isLeader && <span className="ps2-grip" title="Kéo để đổi thứ tự" aria-hidden="true">⠿</span>}
                <input type="checkbox" className="ps-pick" checked={!skip.includes(t.id)} disabled={!isLeader} onChange={() => setSkip(s => (s.includes(t.id) ? s.filter(x => x !== t.id) : [...s, t.id]))} aria-label={`Đưa ${t.title} vào bản ghép`} />
                <span className="ps2-n">{i + 1}</span>
                <span className="ps2-t"><b>{t.title}</b><small>{name(t.assigneeId)} · {link(t) ? <a href={link(t)} target="_blank" rel="noreferrer">{docState(t)} ↗</a> : docState(t)}</small></span>
                {isLeader && <span className="ps-move"><button disabled={i === 0} onClick={() => move(t.id, -1)} aria-label={`Đưa ${t.title} lên`}>↑</button><button disabled={i === sections.length - 1} onClick={() => move(t.id, 1)} aria-label={`Đưa ${t.title} xuống`}>↓</button></span>}
              </li>
            ))}
          </ul>
          <div className="ps2-foot">
            <button className="btn btn-primary btn-small" onClick={exportDoc} disabled={!chosen.length}>Ghép bài ra Word ({chosen.length})</button>
            <button className="btn btn-outline btn-small" onClick={copyOutline}>Sao chép dàn ý</button>
            {issues.rows.length > 0 && <button className="ac-link" onClick={copyIssues}>Sao chép bảng lỗi ({issues.rows.length})</button>}
          </div>
        </Fold>

        <Fold icon={IC.folder} title={`Tài liệu & Nguồn tham khảo (${allSources.length})`} open={fold === "refs"} onToggle={() => setFold(f => (f === "refs" ? "" : "refs"))}>
          {allSources.length ? <ul className="dw-refs">{allSources.map((s, i) => (
            <li key={i}>
              <span>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.title || s.url}</a> : <b>{s.title}</b>}<small>{s.from}{s.n ? ` · trích dẫn [${s.n}]` : ""}{s.origin ? ` · ${s.origin}` : ""}{s.ai ? " · AI gợi ý" : ""}</small></span>
              {s.taskId && s.taskId !== sel && <button className="da-link" onClick={() => pick(s.taskId)}>Mở phần</button>}
            </li>
          ))}</ul> : <p className="da-mute">Chưa có nguồn nào. Thêm bằng nút <b>“Thêm từ nguồn”</b> trên bài, hoặc ONTA AI → <b>Tìm nguồn</b>.</p>}
          <small className="da-mute">Khi ghép bài ra Word, trích dẫn [n] của từng phần được đánh lại số theo danh sách nguồn chung.</small>
        </Fold>
      </DocAside>
    </div>
  );
}
