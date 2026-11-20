// BẢNG VIỆC kiểu template Google Sheet: hàng thẻ tổng kết + biểu đồ tròn ở trên,
// bảng nhóm theo trạng thái (mỗi trạng thái một màu), thanh % tiến độ và cột "Dự báo xong".
import { DueText } from "./DueText.jsx";
import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar, Empty } from "./ui.jsx";
import { RowMenu } from "./Glyph.jsx";
import { GanttChart } from "./Rescue.jsx";
import { STATUS, PRIORITY } from "../lib/constants.js";
import { isDone, isOverdue, memberName, workers, lastHandoff } from "../lib/task.js";
import { daysUntil, dueLabel, formatShort, todayStr } from "../lib/date.js";

// Thứ tự & màu nhóm trạng thái (giống các sheet theo dõi dự án)
const GROUPS = [
  { id: "help", label: "Cần hỗ trợ", color: "#8759d7" },
  { id: "changes", label: "Cần sửa", color: "#df5361" },
  { id: "doing", label: "Đang làm", color: "#e8a317" },
  { id: "todo", label: "Chưa làm", color: "#9aa0b4" },
  { id: "submitted", label: "Chờ duyệt", color: "#3b79d0" },
  { id: "approved", label: "Hoàn thành", color: "#19a875" }
];
const COLOR = Object.fromEntries(GROUPS.map(g => [g.id, g.color]));

function Donut({ parts, size = 120 }) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  const r = size / 2 - 10;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="donut" aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#eef0f6" strokeWidth="16" />
      {parts.filter(p => p.value).map(p => {
        const len = (p.value / total) * c;
        const el = <circle key={p.id} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={p.color} strokeWidth="16"
          strokeDasharray={`${len} ${c - len}`} strokeDashoffset={-offset} transform={`rotate(-90 ${size / 2} ${size / 2})`} />;
        offset += len;
        return el;
      })}
    </svg>
  );
}

export default function TaskSheet({ project, tasks, role, initialView = "sheet" }) {
  const { openModal, forecasts, user, actions, notify } = useApp();
  const f = forecasts[project.id];
  const [view, setView] = useState(initialView);
  const [q, setQ] = useState("");
  const [member, setMember] = useState("");
  const [hideDone, setHideDone] = useState(false);
  const [closed, setClosed] = useState({});
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [newDue, setNewDue] = useState("");
  const people = workers(project);
  const togglePick = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const chosen = tasks.filter(t => picked.includes(t.id));
  const nudgeable = chosen.filter(t => !isDone(t) && t.status !== "submitted" && t.assigneeId && t.assigneeId !== "all");
  // Thao tác hàng loạt luôn cho xem trước; lời nhắc chỉ gửi trong ONTA, không tự báo giảng viên
  const bulkNudge = async () => {
    if (!window.confirm(`Gửi yêu cầu cập nhật trong ONTA tới:\n\n${nudgeable.map(t => `• ${t.title} (${memberName(project, t.assigneeId)})`).join("\n")}`)) return;
    setBusy(true);
    try {
      for (const t of nudgeable) await actions.recordNudge(project, t, 1, { msg: `Nhờ bạn cập nhật tiến độ việc "${t.title}".`, channel: "app" });
      notify(`Đã gửi ${nudgeable.length} yêu cầu cập nhật`, "success");
      setPicked([]);
    } catch { /* toast */ } finally { setBusy(false); }
  };
  const bulkAssign = async uid => {
    const name = memberName(project, uid);
    if (!window.confirm(`Chuyển ${chosen.length} việc cho ${name}?\n\n${chosen.map(t => `• ${t.title} (đang là ${memberName(project, t.assigneeId)})`).join("\n")}`)) return;
    setBusy(true);
    try {
      for (const t of chosen) await actions.updateTask(project, t, { assigneeId: uid }, `đã chuyển "${t.title}" cho ${name}`, `Đã chuyển cho ${name}`);
      setPicked([]);
    } catch { /* toast */ } finally { setBusy(false); }
  };
  const movable = chosen.filter(t => !isDone(t));
  const approvable = chosen.filter(t => t.status === "submitted");
  const bulkDue = async () => {
    if (!newDue || !movable.length) return;
    if (!window.confirm(`Đổi hạn ${movable.length} việc sang ${formatShort(newDue)}?\n\n${movable.map(t => `• ${t.title} (đang là ${formatShort(t.dueDate)})`).join("\n")}`)) return;
    setBusy(true);
    try {
      for (const t of movable) await actions.updateTask(project, t, { dueDate: newDue }, `đã đổi hạn "${t.title}" sang ${formatShort(newDue)}`, null);
      notify(`Đã đổi hạn ${movable.length} việc`, "success");
      setPicked([]); setNewDue("");
    } catch { /* toast */ } finally { setBusy(false); }
  };
  // Duyệt hàng loạt: chỉ bài đang chờ duyệt; nên mở xem bài trước khi duyệt
  const bulkApprove = async () => {
    if (!window.confirm(`Duyệt ${approvable.length} bài đang chờ duyệt?\nHãy chắc bạn đã xem bài nộp.\n\n${approvable.map(t => `• ${t.title} (${memberName(project, t.assigneeId)})`).join("\n")}`)) return;
    setBusy(true);
    try {
      for (const t of approvable) await actions.reviewTask(project, t, "approved", "");
      setPicked([]);
    } catch { /* toast */ } finally { setBusy(false); }
  };
  const nudgeOne = async t => {
    try { await actions.recordNudge(project, t, 1, { msg: `Nhờ bạn cập nhật tiến độ việc "${t.title}".`, channel: "app" }, `Đã gửi yêu cầu cập nhật tới ${memberName(project, t.assigneeId)}`); } catch { /* toast */ }
  };
  const pickCol = (col, all) => setPicked(p => (all ? p.filter(id => !col.some(t => t.id === id)) : [...new Set([...p, ...col.map(t => t.id)])]));
  const open = t => openModal("taskDetail", { projectId: project.id, taskId: t.id });

  const term = q.trim().toLowerCase();
  const list = useMemo(() => tasks.filter(t =>
    (!term || `${t.title} ${t.expectedOutput || ""} ${memberName(project, t.assigneeId)}`.toLowerCase().includes(term)) &&
    (!member || (member === "me" ? t.assigneeId === user.id || t.assigneeId === "all" : t.assigneeId === member)) &&
    (!hideDone || !isDone(t))
  ), [tasks, term, member, hideDone, project, user.id]);

  const done = tasks.filter(isDone).length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const overdue = tasks.filter(t => isOverdue(t) && t.status !== "submitted").length;
  const parts = GROUPS.map(g => ({ ...g, value: tasks.filter(t => t.status === g.id).length }));
  const progressOf = t => (isDone(t) ? 1 : f?.tasks[t.id]?.progress ?? 0);

  return (
    <div className="sheet-wrap">
      {/* Hàng thẻ tổng kết */}
      <div className="sheet-kpis">
        <div className="kpi kpi-main">
          <div className="donut-wrap">
            <Donut parts={parts} />
            <div className="kpi-donut-center"><b>{pct}%</b><span>hoàn thành</span></div>
          </div>
          <ul className="kpi-legend">
            {parts.filter(p => p.value).map(p => <li key={p.id}><i style={{ background: p.color }} />{p.label}<b>{p.value}</b></li>)}
          </ul>
        </div>
        <div className="kpi"><span>Tổng việc</span><b>{tasks.length}</b><small>{done} đã hoàn thành</small></div>
        <div className="kpi"><span>Đang làm</span><b style={{ color: COLOR.doing }}>{tasks.filter(t => ["doing", "help", "changes"].includes(t.status)).length}</b><small>{tasks.filter(t => t.status === "todo").length} chưa bắt đầu</small></div>
        <div className="kpi"><span>Chờ duyệt</span><b style={{ color: COLOR.submitted }}>{tasks.filter(t => t.status === "submitted").length}</b><small>bài đã bàn giao</small></div>
        <div className={`kpi ${overdue ? "kpi-bad" : ""}`}><span>Quá hạn</span><b>{overdue}</b><small>{f?.lateCount ? `${f.lateCount} việc dự kiến trễ` : "không có việc dự kiến trễ"}</small></div>
      </div>

      {/* Tiến độ theo người */}
      {people.length > 0 && tasks.length > 0 && (
        <div className="sheet-people">
          {people.map(p => {
            const mine = tasks.filter(t => t.assigneeId === p.id);
            const d = mine.filter(isDone).length;
            const v = mine.length ? Math.round((d / mine.length) * 100) : 0;
            return (
              <button key={p.id} className={`person-chip ${member === p.id ? "on" : ""}`} onClick={() => setMember(m => (m === p.id ? "" : p.id))} title="Lọc việc của người này">
                <Avatar name={p.name} id={p.id} size={26} />
                <span className="pc-text"><b>{p.name}</b><small>{d}/{mine.length} việc · {v}%</small></span>
                <span className="pc-bar"><i style={{ width: `${v}%` }} /></span>
              </button>
            );
          })}
        </div>
      )}

      {/* Thanh công cụ */}
      <div className="sheet-toolbar">
        <div className="seg">
          {[["sheet", "▤ Bảng"], ["board", "▥ Kanban"], ["gantt", "▬ Gantt"]].map(([id, label]) => (
            <button key={id} className={view === id ? "active" : ""} onClick={() => setView(id)}>{label}</button>
          ))}
        </div>
        <input className="sheet-search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm việc..." aria-label="Tìm việc" />
        {role !== "teacher" && <button className={`filter-btn ${member === "me" ? "active" : ""}`} onClick={() => setMember(m => (m === "me" ? "" : "me"))}>Việc của tôi</button>}
        <label className="sheet-toggle"><input type="checkbox" checked={hideDone} onChange={e => setHideDone(e.target.checked)} /> Ẩn việc đã xong</label>
        {role === "leader" && view === "board" && !selecting && <button className="btn btn-outline btn-small" onClick={() => setSelecting(true)}>Chọn nhiều</button>}
        {role === "leader" && <button className="btn btn-primary btn-small sheet-add" onClick={() => openModal("taskForm", { project })}>+ Giao việc</button>}
      </div>

      {selecting && (
        <div className="bulk-bar" role="region" aria-label="Thao tác nhiều việc">
          <b>Đã chọn {picked.length} việc</b>
          <button className="btn btn-outline btn-small" disabled={!nudgeable.length || busy} onClick={bulkNudge}>Gửi yêu cầu cập nhật{nudgeable.length ? ` (${nudgeable.length})` : ""}</button>
          <select value="" disabled={!picked.length || busy} onChange={e => e.target.value && bulkAssign(e.target.value)} aria-label="Đổi người phụ trách">
            <option value="">Đổi người phụ trách…</option>
            {people.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <span className="bulk-due">
            <input type="date" min={todayStr()} value={newDue} disabled={!movable.length || busy} onChange={e => setNewDue(e.target.value)} aria-label="Hạn mới" />
            <button className="btn btn-outline btn-small" disabled={!newDue || !movable.length || busy} onClick={bulkDue}>Đổi hạn{movable.length ? ` (${movable.length})` : ""}</button>
          </span>
          <button className="btn btn-outline btn-small" disabled={!approvable.length || busy} onClick={bulkApprove}>✓ Duyệt{approvable.length ? ` (${approvable.length})` : ""}</button>
          <button className="btn btn-soft btn-small" onClick={() => { setSelecting(false); setPicked([]); }}>Xong</button>
        </div>
      )}

      {!tasks.length ? (
        <Empty action={role === "leader" && <button className="btn btn-primary btn-small" onClick={() => openModal("taskForm", { project })}>+ Giao việc đầu tiên</button>}>
          Nhóm chưa có việc nào.
        </Empty>
      ) : view === "gantt" ? (
        <GanttChart project={project} tasks={list} forecast={f} />
      ) : view === "board" ? (
        <div className="board">
          {GROUPS.map(g => {
            const col = list.filter(t => t.status === g.id);
            return (
              <div key={g.id} className="board-col" style={{ borderTop: `3px solid ${g.color}` }}>
                <div className="board-head">
                  {selecting && col.length > 0 ? (() => { const all = col.every(t => picked.includes(t.id)); return <label className="board-all"><input type="checkbox" checked={all} onChange={() => pickCol(col, all)} aria-label={`Chọn cả cột ${g.label}`} /><b style={{ color: g.color }}>{g.label}</b></label>; })() : <b style={{ color: g.color }}>{g.label}</b>}
                  <span className="muted">{col.length}</span>
                </div>
                {col.map(t => (
                  <div key={t.id} className={`board-card ${isOverdue(t) && g.id !== "submitted" ? "late" : ""} ${picked.includes(t.id) ? "picked" : ""}`} onClick={() => (selecting ? togglePick(t.id) : open(t))}>
                    {selecting && <input type="checkbox" className="board-pick" checked={picked.includes(t.id)} readOnly aria-label={`Chọn ${t.title}`} />}
                    {role === "leader" && !selecting && (
                      <span className="board-menu"><RowMenu items={[
                        ["Mở chi tiết", () => open(t)],
                        t.status === "submitted" && ["✓ Duyệt bài (mở để xem trước)", () => open(t)],
                        !isDone(t) && t.status !== "submitted" && t.assigneeId && t.assigneeId !== "all" && ["Gửi yêu cầu cập nhật", () => nudgeOne(t)],
                        ["Chọn nhiều từ việc này", () => { setSelecting(true); setPicked([t.id]); }]
                      ]} /></span>
                    )}
                    <div className="board-title">{t.title}</div>
                    <div className="board-info">{isOverdue(t) && g.id !== "submitted" ? `Quá hạn · ${formatShort(t.dueDate)}` : `Hạn ${formatShort(t.dueDate)}`}</div>
                    <div className="board-meta"><Avatar name={memberName(project, t.assigneeId)} id={t.assigneeId} size={20} />{memberName(project, t.assigneeId)}</div>
                    <div className="board-info">{lastHandoff(t) ? "Đã có bản nộp" : "Chưa có bản nộp"}</div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="sheet-scroll">
          <table className="sheet">
            <thead>
              <tr>
                <th className="c-no">#</th><th className="c-task">Công việc</th><th>Phụ trách</th><th>Trạng thái</th><th>Ưu tiên</th>
                <th>Hạn</th><th className="c-prog">Tiến độ</th><th>Dự báo xong</th><th className="c-link">Bàn giao</th>
              </tr>
            </thead>
            {GROUPS.map(g => {
              const rows = list.filter(t => t.status === g.id);
              if (!rows.length) return null;
              const isClosed = closed[g.id];
              return (
                <tbody key={g.id}>
                  <tr className="sheet-group" onClick={() => setClosed(c => ({ ...c, [g.id]: !c[g.id] }))}>
                    <td colSpan={9} style={{ borderLeftColor: g.color }}>
                      <span className="sg-caret">{isClosed ? "▸" : "▾"}</span>
                      <span className="sg-pill" style={{ background: g.color }}>{g.label}</span>
                      <span className="sg-count">{rows.length} việc</span>
                    </td>
                  </tr>
                  {!isClosed && rows.map(t => {
                    const x = f?.tasks[t.id];
                    const d = daysUntil(t.dueDate);
                    const late = isOverdue(t) && t.status !== "submitted";
                    const h = lastHandoff(t);
                    const prog = Math.round(progressOf(t) * 100);
                    return (
                      <tr key={t.id} className="sheet-row" onClick={() => open(t)}>
                        <td className="c-no" style={{ borderLeftColor: g.color }}>{tasks.indexOf(t) + 1}</td>
                        <td className="c-task"><b>{t.title}</b>{t.expectedOutput && <small>→ {t.expectedOutput}</small>}</td>
                        <td><span className="cell-person"><Avatar name={memberName(project, t.assigneeId)} id={t.assigneeId} size={22} />{memberName(project, t.assigneeId)}</span></td>
                        <td><span className="s-pill" style={{ color: g.color, background: `${g.color}1f` }}>{t.deferred && t.status !== "approved" ? "Tạm gác" : STATUS[t.status]?.label}</span></td>
                        <td><span className={`p-flag p-${t.priority}`}>⚑ {PRIORITY[t.priority]?.label}</span></td>
                        <td><b className={late ? "txt-bad" : ""}>{formatShort(t.dueDate)}</b>{!isDone(t) && <small><DueText task={t} names={id => memberName(project, id)} /></small>}</td>
                        <td className="c-prog"><div className="sheet-bar"><i style={{ width: `${prog}%`, background: g.color }} /></div><small>{prog}%</small></td>
                        <td>{isDone(t) ? <span className="txt-ok">✓ Xong</span>
                          : x ? <><b className={x.slack < 0 ? "txt-bad" : "txt-ok"}>{formatShort(x.finish)}</b><small className={x.slack < 0 ? "txt-bad" : ""}>{x.slack < 0 ? `trễ ${-x.slack} ngày` : "kịp hạn"}</small></> : "—"}</td>
                        <td className="c-link" onClick={e => e.stopPropagation()}>{h?.url ? <a href={h.url} target="_blank" rel="noopener noreferrer" title="Mở bản bàn giao">↗</a> : <span className="muted">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              );
            })}
          </table>
          {!list.length && <Empty>Không có việc nào khớp bộ lọc.</Empty>}
        </div>
      )}
    </div>
  );
}
