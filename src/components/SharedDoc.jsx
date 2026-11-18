// Tài liệu chung của bài nhóm (Free) – nhóm trưởng tạo từ đề tài, mỗi phần là một việc được giao.
// Thành viên viết phần của mình ngay trong tài liệu, cả nhóm thấy toàn bài; "Gửi duyệt phần này" lưu bản chụp để duyệt đúng bản đã nộp.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar, Empty } from "./ui.jsx";
import { Glyph } from "./Glyph.jsx";
import { useGroupPlan } from "../spaces/shared.jsx";
import { canUse } from "../lib/plans.js";
import { STATUS } from "../lib/constants.js";
import { addDays, dueLabel, formatDate, formatDateTime, todayStr } from "../lib/date.js";
import { memberName, workers, isDone } from "../lib/task.js";
import { downloadFile } from "../lib/utils.js";
import { navigate } from "../lib/router.js";
import { PlusPanel, ProCenter, AskOnta } from "./Assistant.jsx";
import { useFlag } from "../lib/useSite.js";
import { DOC_TEMPLATES, DOC_ROLES, docRoleOf, canEditSection, docSections, wordCount, buildDocWord, buildDocSheet } from "../lib/sharedDoc.js";

const fileName = s => s.replace(/[\\/:*?"<>|]/g, "").trim() || "tai-lieu-chung";

// ---------- Nhóm trưởng: tạo tài liệu chung từ đề tài ----------
export function DocSetup({ project, tasks }) {
  const { actions, notify } = useApp();
  const people = workers(project);
  const due = project.deadline ? addDays(project.deadline, -2) : "";
  const rowsOf = key => DOC_TEMPLATES[key].sections.map((t, i) => ({ title: t, assigneeId: people[i % Math.max(1, people.length)]?.id || project.leaderId, dueDate: due && due >= todayStr() ? due : project.deadline || "" }));
  const [title, setTitle] = useState(project.description || (project.course ? `Tiểu luận ${project.course}` : project.name));
  const [tpl, setTpl] = useState("essay");
  const [rows, setRows] = useState(() => rowsOf("essay"));
  const free = tasks.filter(t => !t.docSection && !isDone(t));
  const [link, setLink] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (i, k, v) => setRows(r => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const create = async () => {
    setBusy(true);
    try { await actions.setupDoc(project, { title, template: tpl, rows, linkTaskIds: link }); }
    catch (e) { if (e?.message) notify(e.message, "error"); } finally { setBusy(false); }
  };
  return (
    <section className="sd-setup">
      <h2>Tạo tài liệu chung cho bài nhóm</h2>
      <p className="sd-mute">Có đề tài là tạo được. Mỗi phần trong tài liệu sẽ thành một việc giao cho một thành viên – họ viết ngay trong tài liệu này, không cần tạo file riêng hay gửi link.</p>
      <label className="sd-field">Đề tài / tên bài<input value={title} onChange={e => setTitle(e.target.value)} placeholder="VD: Vai trò của logistics trong thương mại điện tử" /></label>
      <div className="sd-field"><span>Mẫu bài</span>
        <div className="sd-tpls">{Object.entries(DOC_TEMPLATES).map(([k, v]) => <button key={k} type="button" className={tpl === k ? "on" : ""} onClick={() => { setTpl(k); setRows(rowsOf(k)); }}>{v.label}</button>)}</div>
      </div>
      <div className="sd-rows">
        <div className="sd-row head"><span>Phần trong tài liệu</span><span>Người viết</span><span>Hạn</span><span /></div>
        {rows.map((r, i) => (
          <div key={i} className="sd-row">
            <input value={r.title} onChange={e => set(i, "title", e.target.value)} aria-label={`Tên phần ${i + 1}`} />
            <select value={r.assigneeId} onChange={e => set(i, "assigneeId", e.target.value)} aria-label="Người viết">{people.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}<option value="all">Cả nhóm</option></select>
            <input type="date" value={r.dueDate} onChange={e => set(i, "dueDate", e.target.value)} aria-label="Hạn" />
            <button type="button" className="sd-x" aria-label="Bỏ phần này" onClick={() => setRows(x => x.filter((_, j) => j !== i))}>×</button>
          </div>
        ))}
        <button type="button" className="sd-add" onClick={() => setRows(x => [...x, { title: "", assigneeId: people[0]?.id || project.leaderId, dueDate: rows[rows.length - 1]?.dueDate || project.deadline || "" }])}>+ Thêm phần</button>
      </div>
      {free.length > 0 && (
        <details className="sd-link"><summary>Đưa các việc đã giao vào tài liệu ({free.length})</summary>
          {free.map(t => <label key={t.id}><input type="checkbox" checked={link.includes(t.id)} onChange={() => setLink(l => (l.includes(t.id) ? l.filter(x => x !== t.id) : [...l, t.id]))} />{t.title}<small>{memberName(project, t.assigneeId)}</small></label>)}
        </details>
      )}
      <button className="btn btn-primary sd-create" disabled={busy} onClick={create}>{busy ? "Đang tạo…" : `Tạo tài liệu và giao ${rows.filter(r => r.title.trim()).length + link.length} phần`}</button>
    </section>
  );
}

// ---------- Một phần trong tài liệu ----------
function Section({ project, s, n, draft, focus, onFocus }) {
  const { user, backend, actions, openModal, notify } = useApp();
  const plan = useGroupPlan("project", project.id);
  const t = s.task;
  const editable = canEditSection(project, t, user.id) && t.status !== "approved";
  const owner = t.assigneeId === user.id || t.assigneeId === "all";
  const [text, setText] = useState(draft?.text || "");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const typing = useRef(false);
  const timer = useRef(null);
  const box = useRef(null);
  useEffect(() => { if (!typing.current) setText(draft?.text || ""); }, [draft?.text]);
  useEffect(() => { if (focus && box.current) box.current.scrollIntoView({ behavior: "smooth", block: "start" }); }, [focus]);
  useEffect(() => { if (focus && owner) actions.markOpened?.(project, t); }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(timer.current), []);
  const started = useRef(false);
  const change = v => {
    typing.current = true; setText(v); setSaved("Đang lưu…");
    // Bắt đầu viết phần của mình → việc tự chuyển sang Đang làm (không cần bấm thêm nút)
    if (owner && t.status === "todo" && !started.current) { started.current = true; actions.updateTask(project, t, { status: "doing" }, `bắt đầu viết "${s.title}"`, null).catch(() => { started.current = false; }); }
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try { await backend.saveDraft(project.id, t.id, { text: v, by: draft?.by || user.id, updatedBy: user.id }); setSaved(`Đã lưu lúc ${new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`); }
      catch (e) { setSaved("Chưa lưu được – kiểm tra mạng"); notify(e?.message || "Không lưu được", "error"); }
      finally { typing.current = false; }
    }, 800);
  };
  const snap = (t.handoffs || []).filter(h => h.snapshot).slice(-1)[0];
  const changedAfter = snap && snap.snapshot.text !== text;
  const canSend = owner && !["submitted", "approved"].includes(t.status);
  const [plus, setPlus] = useState(false);
  const hasPlus = canUse("work_desk", plan);
  // Trợ lý chèn nội dung: thay toàn bộ / thêm xuống cuối / nối liền sau chữ cuối
  const insert = (str, mode) => change(mode === "replace" ? str : mode === "append" ? `${text.replace(/\s+$/, "")}${str}` : `${text.replace(/\s+$/, "")}\n\n${str}`);
  const send = async () => {
    if (!text.trim()) { notify("Phần này chưa có nội dung để gửi duyệt.", "error"); return; }
    clearTimeout(timer.current);
    setBusy(true);
    try {
      await backend.saveDraft(project.id, t.id, { text, updatedBy: user.id });
      await actions.submitHandoff(project, t, { url: "", note: `Gửi duyệt phần “${s.title}” trong tài liệu chung`, snapshot: { text, words: wordCount(text), at: new Date().toISOString() } });
    } catch { /* toast */ } finally { setBusy(false); }
  };
  const others = draft?.updatedBy && draft.updatedBy !== user.id && draft.updatedAt && Date.now() - new Date(draft.updatedAt).getTime() < 90000;
  return (
    <section ref={box} id={`sec-${t.id}`} className={`sd-sec ${owner ? "mine" : ""} ${focus ? "focus" : ""}`} onClick={onFocus}>
      <div className="sd-sec-h">
        <h3>{s.title}</h3>
        <span className="sd-who"><Avatar name={memberName(project, t.assigneeId)} id={t.assigneeId} size={22} />{owner ? "Phần của bạn" : memberName(project, t.assigneeId)}</span>
        <em className={`sd-st s-${t.status}`}>{STATUS[t.status]?.label}</em>
      </div>
      {editable ? (
        <textarea className="sd-edit" value={text} onChange={e => change(e.target.value)} rows={Math.max(5, Math.min(30, text.split("\n").length + 3))} placeholder={owner ? "Viết phần của bạn ở đây – tự lưu khi gõ." : "Bạn đang sửa với quyền Biên tập / Nhóm trưởng."} aria-label={`Nội dung ${s.title}`} />
      ) : (
        <div className="sd-read">{text.trim() ? text.split(/\n+/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>) : <p className="sd-mute">{owner && docRoleOf(project, user.id) === "view" ? "Bạn đang có quyền Chỉ xem – nhờ nhóm trưởng cấp quyền viết." : "Chưa có nội dung."}</p>}</div>
      )}
      <div className="sd-sec-f">
        <small>{wordCount(text)} chữ{saved ? ` · ${saved}` : draft?.updatedAt ? ` · sửa lần cuối ${formatDateTime(draft.updatedAt)}${draft.updatedBy ? ` bởi ${memberName(project, draft.updatedBy)}` : ""}` : ""} · hạn {t.dueDate ? `${formatDate(t.dueDate)} (${dueLabel(t.dueDate)})` : "chưa đặt"}</small>
        {others && editable && <small className="sd-warn">{memberName(project, draft.updatedBy)} vừa sửa phần này</small>}
        {snap && <small className={changedAfter ? "sd-warn" : "sd-ok"}>{t.status === "approved" ? "Đã duyệt" : "Đã gửi duyệt"} lúc {formatDateTime(snap.snapshot.at)}{changedAfter && t.status === "submitted" ? " · bản đang sửa khác bản đã gửi (nhóm trưởng duyệt bản đã gửi)" : ""}</small>}
        <span className="sd-acts">
          {canSend && <button className="btn btn-primary btn-small" disabled={busy} onClick={e => { e.stopPropagation(); send(); }}>{busy ? "Đang gửi…" : t.status === "changes" ? "Gửi duyệt lại" : "Gửi duyệt phần này"}</button>}
          {owner && !["submitted", "approved"].includes(t.status) && <button className="btn btn-outline btn-small" onClick={e => { e.stopPropagation(); openModal("taskDetail", { projectId: project.id, taskId: t.id, stuck: true }); }}>Báo khó khăn</button>}
          {project.leaderId === user.id && t.status === "submitted" && <button className="btn btn-primary btn-small" onClick={e => { e.stopPropagation(); openModal("taskDetail", { projectId: project.id, taskId: t.id }); }}>Duyệt bản đã gửi</button>}
          {editable && (hasPlus
            ? <button className="btn btn-soft btn-small as-open" onClick={e => { e.stopPropagation(); setPlus(x => !x); }}>✦ Trợ lý Plus</button>
            : <button className="btn btn-soft btn-small as-lock" title="Gợi ý dàn ý, nguồn & trích dẫn, khung bản nháp, tóm tắt, tự kiểm tra" onClick={e => { e.stopPropagation(); navigate("/bang-gia"); }}>✦ Trợ lý Plus · gói Plus</button>)}
          <button className="sd-more" onClick={e => { e.stopPropagation(); openModal("taskDetail", { projectId: project.id, taskId: t.id }); }}>Chi tiết việc</button>
        </span>
      </div>
      {plus && hasPlus && <PlusPanel project={project} task={t} title={s.title} text={text} draft={draft} insert={insert} onClose={() => setPlus(false)} />}
    </section>
  );
}

// ---------- Phân công & quyền ----------
function Access({ project, sections }) {
  const { user, actions } = useApp();
  const lead = project.leaderId === user.id;
  const [v, setV] = useState({ title: "", assigneeId: workers(project)[0]?.id || "", dueDate: project.deadline || "" });
  return (
    <div className="sd-access">
      <table className="sd-table">
        <thead><tr><th>Thành viên</th><th>Quyền trong tài liệu</th><th>Phần được giao</th></tr></thead>
        <tbody>
          {workers(project).map(m => {
            const role = docRoleOf(project, m.id);
            const mine = sections.filter(s => s.task.assigneeId === m.id);
            return (
              <tr key={m.id}>
                <td><span className="sd-who"><Avatar name={m.name} id={m.id} size={26} />{m.name}{m.id === user.id ? " (bạn)" : ""}</span></td>
                <td>{role === "lead" ? <b>Nhóm trưởng – toàn quyền</b> : lead
                  ? <select value={role} onChange={e => actions.setDocRole(project, m.id, e.target.value)} aria-label={`Quyền của ${m.name}`}>{Object.entries(DOC_ROLES).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select>
                  : DOC_ROLES[role].label}<small>{role === "lead" ? "" : DOC_ROLES[role].hint}</small></td>
                <td>{mine.length ? mine.map(s => <span key={s.taskId} className={`sd-chip s-${s.task.status}`}>{s.title}</span>) : <small className="sd-mute">Chưa có</small>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="sd-mute">Quyền được kiểm tra trên máy chủ: người Chỉ xem không sửa được nội dung kể cả khi sửa giao diện. Ai cũng xem được cả bài để phối hợp.</p>
      {lead && (
        <form className="sd-addsec" onSubmit={async e => { e.preventDefault(); try { await actions.addDocSection(project, v); setV({ ...v, title: "" }); } catch { /* toast */ } }}>
          <b>Thêm phần mới và giao việc</b>
          <input value={v.title} onChange={e => setV({ ...v, title: e.target.value })} placeholder="VD: 2.4. Thách thức của logistics" />
          <select value={v.assigneeId} onChange={e => setV({ ...v, assigneeId: e.target.value })}>{workers(project).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
          <input type="date" value={v.dueDate} onChange={e => setV({ ...v, dueDate: e.target.value })} />
          <button className="btn btn-primary btn-small" disabled={!v.title.trim()}>Thêm</button>
        </form>
      )}
    </div>
  );
}

export default function SharedDoc({ project, tasks, focusTask }) {
  const askOn = useFlag("ask_onta");
  const { user, backend, openModal } = useApp();
  const plan = useGroupPlan("project", project.id);
  const [pro, setPro] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [tab, setTab] = useState("write");
  const [focus, setFocus] = useState(focusTask || "");
  const [exp, setExp] = useState(false);
  useEffect(() => backend.watchDrafts(project.id, setDrafts, () => setDrafts({})), [backend, project.id]);
  useEffect(() => { if (focusTask) setFocus(focusTask); }, [focusTask]);
  const sections = useMemo(() => docSections(project, tasks), [project, tasks]);
  const lead = project.leaderId === user.id;
  const done = sections.filter(s => s.task.status === "approved").length;
  const pct = sections.length ? Math.round((done / sections.length) * 100) : 0;
  const waiting = sections.filter(s => s.task.status === "submitted");
  const mine = sections.find(s => s.task.assigneeId === user.id && !isDone(s.task)) || sections.find(s => s.task.assigneeId === user.id);
  const exportWord = approvedOnly => {
    setExp(false);
    downloadFile(`${fileName(project.doc.title)}${approvedOnly ? " - ban da duyet" : ""}.doc`, buildDocWord({ project, sections, drafts, members: project.members, approvedOnly }), "application/msword;charset=utf-8");
  };
  const exportExcel = () => downloadFile(`${fileName(project.doc.title)} - phan cong.xls`, buildDocSheet({ project, sections, drafts, nameOf: id => memberName(project, id), statusOf: t => STATUS[t.status]?.label || t.status }), "application/vnd.ms-excel;charset=utf-8");
  const go = id => { setTab("write"); setFocus(id); };

  return (
    <div className="sd">
      <div className="sd-top">
        <div className="sd-title"><Glyph name="doc" size={22} /><div><b>{project.doc.title}</b><small>Tài liệu chung · {sections.length} phần · {pct}% đã duyệt</small></div></div>
        <div className="sd-faces">{workers(project).slice(0, 5).map(m => <Avatar key={m.id} name={m.name} id={m.id} size={28} />)}</div>
        {mine && <button className="btn btn-primary btn-small" onClick={() => go(mine.taskId)}>Mở phần bài của tôi</button>}
        {lead && (canUse("group_delivery", plan)
          ? <button className="btn btn-soft btn-small" onClick={() => setPro(x => !x)}>✦ Trung tâm hoàn thiện</button>
          : <button className="btn btn-soft btn-small as-lock" title="Kiểm tra yêu cầu đề bài, kiểm tra trước khi nộp, hồ sơ bàn giao" onClick={() => navigate("/bang-gia")}>✦ Trung tâm hoàn thiện · gói Pro</button>)}
        <div className="sd-exp">
          <button className="btn btn-outline btn-small" onClick={() => setExp(x => !x)} aria-expanded={exp}>Xuất file ▾</button>
          {exp && (
            <div className="sd-exp-m">
              <button onClick={() => exportWord(false)}><b>Word – bản đang viết</b><small>Cả bài, kể cả phần chưa duyệt</small></button>
              <button onClick={() => exportWord(true)}><b>Word – chỉ phần đã duyệt</b><small>Bản nộp cuối, đúng nội dung đã duyệt</small></button>
              <button onClick={() => { setExp(false); exportExcel(); }}><b>Excel – phân công & tiến độ</b><small>Ai viết phần nào, trạng thái, số chữ</small></button>
            </div>
          )}
        </div>
      </div>
      {pro && canUse("group_delivery", plan) && <ProCenter project={project} sections={sections} drafts={drafts} onGo={id => { setPro(false); go(id); }} onClose={() => setPro(false)} />}
      <div className="sd-tabs" role="tablist">
        {[["write", "Soạn thảo"], ["access", lead ? "Phân công & quyền" : "Phân công"]].map(([id, t]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{t}</button>)}
      </div>

      {tab === "access" ? <Access project={project} sections={sections} /> : (
        <div className="sd-grid">
          <nav className="sd-toc" aria-label="Mục lục">
            <b>Mục lục</b>
            <button onClick={() => document.querySelector(".sd-cover")?.scrollIntoView({ behavior: "smooth" })}>Trang bìa</button>
            {sections.map(s => (
              <button key={s.taskId} className={focus === s.taskId ? "on" : ""} onClick={() => go(s.taskId)}>
                <i className={`sd-dot s-${s.task.status}`} />{s.title}{s.task.assigneeId === user.id && <em>bạn</em>}
              </button>
            ))}
            {lead && <button className="sd-tocadd" onClick={() => setTab("access")}>+ Thêm phần</button>}
          </nav>
          <article className="sd-paper">
            <div className="sd-cover"><h1>{project.doc.title}</h1>{project.course && <p>Môn: {project.course}</p>}<p>Nhóm: {project.name}</p><p>Thành viên: {workers(project).map(m => m.name).join(", ")}</p></div>
            <div className="sd-tocbox"><b>MỤC LỤC</b><ol>{sections.map(s => <li key={s.taskId}>{s.title}</li>)}</ol></div>
            {sections.map((s, i) => <Section key={s.taskId} project={project} s={s} n={i} draft={drafts[s.taskId]} focus={focus === s.taskId} onFocus={() => setFocus(s.taskId)} />)}
            {!sections.length && <Empty>Tài liệu chưa có phần nào.</Empty>}
          </article>
          <aside className="sd-side">
            <section className="sd-card"><b>Tiến độ bài nhóm</b><div className="sd-pct"><span className="hd-bar big"><i style={{ width: `${pct}%` }} /></span><b>{pct}%</b></div><small className="sd-mute">{done}/{sections.length} phần đã duyệt</small></section>
            <section className="sd-card"><b>Phân công & trạng thái</b>
              {sections.map(s => <button key={s.taskId} className="sd-as" onClick={() => go(s.taskId)}><Avatar name={memberName(project, s.task.assigneeId)} id={s.task.assigneeId} size={24} /><span>{s.title}</span><em className={`sd-st s-${s.task.status}`}>{STATUS[s.task.status]?.label}</em></button>)}
            </section>
            {lead && (
              <section className="sd-card"><b>Duyệt nội dung ({waiting.length})</b>
                {waiting.length ? waiting.map(s => <button key={s.taskId} className="sd-as" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: s.taskId })}><span>{s.title}</span><em className="sd-st s-submitted">Duyệt →</em></button>) : <small className="sd-mute">Chưa có phần nào chờ duyệt.</small>}
              </section>
            )}
          </aside>
        </div>
      )}
      {askOn && canUse("work_desk", plan) && <AskOnta project={project} sections={sections} drafts={drafts} onGo={go} />}
    </div>
  );
}
