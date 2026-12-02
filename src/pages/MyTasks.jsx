// Công việc của tôi theo thiết kế: đầu trang có minh hoạ, 4 thẻ số, bảng việc, cột phải hạn nộp, thống kê, ưu tiên, gợi ý.
import { blockOf } from "../lib/blocking.js";
import { DueText } from "../components/DueText.jsx";
import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card, Avatar, AvatarStack, StatusBadge } from "../components/ui.jsx";
import { Glyph, Head, PageTop, RowMenu, SeeAll, StatTile, Donut, TaskIcon } from "../components/Glyph.jsx";
import { isDone, isOverdue, lastHandoff, workers, memberName } from "../lib/task.js";
import { rescueState, RESCUE_STATES } from "../lib/rescueFlow.js";
import { addDays, daysUntil, dueLabel, formatDate, todayStr } from "../lib/date.js";
import { buildICS } from "../lib/ics.js";
import { downloadFile } from "../lib/utils.js";
import { PRIORITY } from "../lib/constants.js";
import { navigate, useRoute } from "../lib/router.js";
import { pickNextTask } from "../lib/taskFlow.js";


// ---------- Rescue 2.0 trong Việc của tôi: chỉ việc cần chú ý mới hiện cảnh báo; việc bình thường vẫn gọn ----------
const RANK = { coord: 0, handover_wait: 1, cause_wait: 2, risk: 3, supported: 4, fixing: 5 };
function Attention({ myTasks, today }) {
  const { openModal, projects, tasksByProject, user } = useApp();
  const items = myTasks.filter(t => t.kind === "group").map(t => ({ t, st: rescueState(t, today) })).filter(x => x.st)
    .sort((a, b) => RANK[a.st] - RANK[b.st] || String(a.t.dueDate).localeCompare(String(b.t.dueDate)));
  const offers = projects.flatMap(p => (tasksByProject[p.id] || []).filter(t => t.rescue?.proposal?.to === user.id && t.rescue.state === "handover_wait").map(t => ({ p, t })));
  if (!items.length && !offers.length) return null;
  const open = (t, extra) => openModal("taskDetail", { projectId: t.projectId, taskId: t.id, ...extra });
  return (
    <section className="at" aria-label="Cần chú ý">
      <h2 className="at-h">Cần chú ý</h2>
      {offers.map(({ p, t }) => (
        <div key={`o${t.id}`} className="at-card offer">
          <div className="at-top"><b>{t.title}</b><em className="rs-badge info">Đề nghị tiếp nhận</em></div>
          <small>{memberName(p, t.rescue.proposal.by)} đề xuất bạn tiếp nhận từ {memberName(p, t.assigneeId)} · {p.name} · hạn {formatDate(t.dueDate)}</small>
          <button className="at-ask" onClick={() => openModal("taskDetail", { projectId: p.id, taskId: t.id })}><b>Xem phần đã làm và xác nhận</b><span>Bạn có thể đồng ý hoặc từ chối kèm lý do.</span></button>
        </div>
      ))}
      {items.map(({ t, st }) => {
        const has = (t.handoffs || []).some(h => !h.draft);
        const s = RESCUE_STATES[st];
        return (
          <div key={t.id} className="at-card">
            <div className="at-top"><b>{t.title}</b><em className={`rs-badge ${s.tone}`}>{st === "risk" ? "Có nguy cơ" : s.label}</em></div>
            <small>{has ? "Đã có bản nộp" : "Chưa có bản bàn giao"} · <DueText task={t} /> · {t.projectName}</small>
            <div className="at-chips">
              <button onClick={() => open(t)}><Glyph name="doc" size={14} />Xem yêu cầu</button>
              <button onClick={() => navigate(`/projects/${t.projectId}?tab=docs`)}><Glyph name="folder" size={14} />Tài liệu</button>
            </div>
            {st === "risk" ? (
              <button className="at-ask" onClick={() => open(t, { stuck: true })}><b>Bạn đang gặp khó khăn?</b><span>Cập nhật nguyên nhân để nhóm hỗ trợ trước khi quá hạn.</span></button>
            ) : (
              <button className="at-ask" onClick={() => open(t)}><b>{s.label}</b><span>{s.next}. Mở nhiệm vụ để xem hướng xử lý.</span></button>
            )}
          </div>
        );
      })}
    </section>
  );
}

// Một hành động chính: việc nên làm tiếp, mở thẳng trang chi tiết nhiệm vụ
function NextUp({ myTasks, today }) {
  const { openModal, forecasts } = useApp();
  const next = pickNextTask(myTasks, today);
  if (!next) return null;
  const { task: t, why, rest } = next;
  const pct = Math.round((forecasts?.[t.projectId]?.tasks?.[t.id]?.progress || 0) * 100);
  const late = t.dueDate && t.dueDate < today && !blockOf(t.id)?.blocked;
  // Tiếp tục thực hiện → trang làm phần việc; Gặp khó khăn → hồ sơ Rescue trong chi tiết việc
  const open = extra => (extra ? openModal("taskDetail", { projectId: t.projectId, taskId: t.id, ...extra }) : t.kind === "group" ? navigate(`/viec/${t.projectId}/${t.id}`) : openModal("taskDetail", { projectId: t.projectId, taskId: t.id }));
  return (
    <section className={`nx ${t.status === "changes" || late ? "hot" : ""}`} aria-label="Việc nên làm tiếp">
      <div className="nx-body">
        <small className="nx-why">{why}</small>
        <b className="nx-title">{t.title}</b>
        <span className="nx-meta">{t.projectName} · <DueText task={t} /> · {pct}%{rest > 0 && <> · còn {rest} việc khác</>}</span>
      </div>
      <div className="nx-act">
        <button className="btn btn-primary" onClick={() => open()}>▶ Tiếp tục thực hiện</button>
        {t.status !== "help" && <button className="see" onClick={() => open({ stuck: true })}>Gặp khó khăn?</button>}
      </div>
    </section>
  );
}

const FILTERS = [
  ["open", "Cần làm", t => !isDone(t) && t.status !== "submitted"],
  ["submitted", "Chờ duyệt", t => t.status === "submitted"],
  ["done", "Đã hoàn thành", t => isDone(t)],
  ["need", "Cần xử lý", t => !isDone(t) && (["changes", "help"].includes(t.status) || (isOverdue(t) && t.status !== "submitted"))],
  ["all", "Tất cả", () => true],
  ["doing", "Đang làm", t => t.status === "doing"],
  ["help", "Cần hỗ trợ", t => t.status === "help"],
  ["changes", "Cần sửa", t => t.status === "changes"],
  ["overdue", "Quá hạn", t => isOverdue(t) && t.status !== "submitted"],
  ["personal", "Cá nhân", t => t.kind === "personal"]
];
const MAIN = 3; // 3 tab như thiết kế, còn lại nằm trong “Lọc thêm”
const PR_LABEL = { high: "Cao", medium: "Trung bình", low: "Thấp" };
const PR_ICON = { high: "up", medium: "equal", low: "star" };
const WEEKDAY = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
const weekday = d => WEEKDAY[new Date(`${d}T00:00:00`).getDay()];
const key = t => t.kind + t.id;
const priorityOf = t => (PRIORITY[t.priority] ? t.priority : "medium");

// Việc đã bàn giao đúng hạn trên tổng số việc có ngày bàn giao. Việc cá nhân không lưu ngày hoàn thành nên không tính.
export function onTimeRate(tasks) {
  const known = tasks.filter(t => isDone(t) && t.kind === "group" && lastHandoff(t)?.at);
  if (!known.length) return null;
  return Math.round((known.filter(t => lastHandoff(t).at.slice(0, 10) <= t.dueDate).length / known.length) * 100);
}

function weekRange(today) {
  const day = (new Date(`${today}T00:00:00`).getDay() + 6) % 7;
  const start = addDays(today, -day);
  return [start, addDays(start, 6)];
}

function TaskTable({ list, forecasts, courseOf, selected, toggle, toggleAll }) {
  const { actions, openModal, projects, user } = useApp();
  const open = t => t.kind === "group" && navigate(`/viec/${t.projectId}/${t.id}`);
  const all = list.every(t => selected.has(key(t)));
  return (
    <div className="wk-wrap">
      <table className="wk">
        <thead><tr><th className="wk-c"><input type="checkbox" aria-label="Chọn tất cả dòng đang hiện" checked={all} onChange={() => toggleAll(list, all)} /></th><th>Tên công việc</th><th>Môn học</th><th>Hạn nộp</th><th>Người thực hiện</th><th>Tiến độ</th><th>Ưu tiên</th><th>Trạng thái</th><th /></tr></thead>
        <tbody>
          {list.map(t => {
            const done = isDone(t);
            const n = daysUntil(t.dueDate);
            const pct = done ? 100 : t.kind === "group" ? Math.round((forecasts[t.projectId]?.tasks[t.id]?.progress || 0) * 100) : 0;
            const pr = priorityOf(t);
            const team = workers(projects.find(p => p.id === t.projectId));
            return (
              <tr key={key(t)} className={t.kind === "group" ? "go" : ""} onClick={() => open(t)}>
                <td className="wk-c" data-label="Chọn" onClick={e => e.stopPropagation()}><input type="checkbox" aria-label={`Chọn ${t.title}`} checked={selected.has(key(t))} onChange={() => toggle(t)} /></td>
                <td className="wk-name" data-label="Công việc">
                  <TaskIcon task={t} />
                  <span><b className={done ? "wk-done" : ""}>{t.title}</b>{t.expectedOutput && <small>{t.expectedOutput}</small>}</span>
                </td>
                <td data-label="Môn học"><span className="wk-tag" title={courseOf(t)}>{courseOf(t)}</span></td>
                <td data-label="Hạn nộp"><span className={`wk-date ${!done && n < 0 ? "late" : !done && n <= 2 ? "soon" : ""}`}><Glyph name="calendar" size={13} />{formatDate(t.dueDate)}</span><small>({weekday(t.dueDate)})</small></td>
                <td data-label="Người thực hiện">{t.kind === "personal" ? <small>Cá nhân</small> : t.assigneeId === "all" ? <AvatarStack members={team} max={2} /> : <Avatar name={user.name} id={user.id} size={26} />}</td>
                <td data-label="Tiến độ"><span className="wk-prog"><span className="dh-bar"><i style={{ width: `${pct}%` }} /></span><small>{pct}%</small></span></td>
                <td data-label="Ưu tiên"><span className={`wk-pr ${pr}`}><Glyph name={PR_ICON[pr]} size={11} stroke={3} />{PR_LABEL[pr]}</span></td>
                <td data-label="Trạng thái">{t.kind === "personal" ? <span className={`badge ${done ? "badge-green" : "badge-gray"}`}>{done ? "Xong" : "Chưa làm"}</span> : <StatusBadge task={t} />}</td>
                <td className="wk-m" data-label="">
                  <RowMenu items={t.kind === "personal"
                    ? [[done ? "Mở lại" : "Đánh dấu xong", () => actions.togglePersonal(t)], ["Xoá", () => { if (window.confirm("Xoá deadline này?")) actions.deletePersonal(t.id); }, true]]
                    : [["Mở chi tiết", () => open(t)], ["Mở nhóm", () => navigate(`/projects/${t.projectId}`)]]} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function MyTasks() {
  const { myTasks, projects, forecasts, openModal, actions, notify } = useApp();
  const { query } = useRoute();
  const filter = FILTERS.some(f => f[0] === query.filter) ? query.filter : "open";
  const fn = FILTERS.find(f => f[0] === filter)[2];
  const [group, setGroup] = useState("");
  const [priority, setPriority] = useState("");
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(6);
  const [range, setRange] = useState("week");
  const [selected, setSelected] = useState(() => new Set());
  const courseOf = t => projects.find(p => p.id === t.projectId)?.course || t.projectName;
  const groups = useMemo(() => [...new Set(myTasks.map(courseOf))], [myTasks, projects]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = myTasks.filter(t => fn(t) && (!group || courseOf(t) === group) && (!priority || priorityOf(t) === priority));
  const pages = Math.max(1, Math.ceil(list.length / size));
  const current = Math.min(page, pages - 1);
  const shown = list.slice(current * size, (current + 1) * size);
  const go = id => { setPage(0); navigate(`/tasks?filter=${id}`, { replace: true }); };

  const count = id => myTasks.filter(FILTERS.find(f => f[0] === id)[2]).length;
  const open = myTasks.filter(t => !isDone(t));
  const today = todayStr();
  const upcoming = open.filter(t => t.dueDate >= today).slice(0, 3);
  const high = open.filter(t => t.priority === "high");
  const rate = onTimeRate(myTasks);

  const [from, to] = weekRange(today);
  const scope = range === "week" ? myTasks.filter(t => t.dueDate >= from && t.dueDate <= to) : myTasks;
  const scopeDone = scope.filter(isDone).length;
  const share = scope.length ? Math.round((scopeDone / scope.length) * 100) : 0;

  const picked = myTasks.filter(t => selected.has(key(t)));
  const toggle = t => setSelected(s => { const n = new Set(s); if (!n.delete(key(t))) n.add(key(t)); return n; });
  const toggleAll = (rows, off) => setSelected(s => { const n = new Set(s); rows.forEach(t => (off ? n.delete(key(t)) : n.add(key(t)))); return n; });
  const finishPicked = async () => {
    const own = picked.filter(t => t.kind === "personal" && !isDone(t));
    for (const t of own) await actions.togglePersonal(t);
    setSelected(new Set());
  };
  const exportPicked = () => {
    downloadFile("onta-deadline.ics", buildICS(picked.map(t => ({ id: t.id, title: `${t.title} (${t.projectName})`, date: t.dueDate, description: t.expectedOutput ? `Đầu ra: ${t.expectedOutput}` : "" }))), "text/calendar;charset=utf-8");
    notify("Đã tải file lịch. Mở file để thêm vào Google Calendar hoặc Apple Calendar.", "success");
  };
  const ownOpen = picked.filter(t => t.kind === "personal" && !isDone(t)).length;

  const tips = [
    high.length > 0 && `Hoàn thành ${high.length} công việc ưu tiên cao, việc gần nhất hạn ${formatDate(high[0].dueDate)}.`,
    upcoming[0]?.status === "todo" && `Bắt đầu “${upcoming[0].title}”, ${dueLabel(upcoming[0].dueDate).toLowerCase()}.`,
    count("overdue") > 0 && `Xử lý ${count("overdue")} việc đã quá hạn hoặc báo nhóm trưởng.`,
    "Đặt nhắc nhở để không bỏ lỡ hạn nộp."
  ].filter(Boolean).slice(0, 3);

  return (
    <div className="dh wk-page">
      <div className="dh-main">
        <PageTop art="hero-tasks" title="Việc của tôi 👋" text="Quản lý tất cả bài tập, dự án và nhiệm vụ học tập tại đây!" />
        <div className="dh-stats">
          <StatTile icon="check" tone="blue" value={count("open")} label="Công việc đang làm" onClick={() => go("open")} />
          <StatTile icon="clock" tone="orange" value={count("submitted")} label="Chờ duyệt" onClick={() => go("submitted")} />
          <StatTile icon="users" tone="green" value={count("done")} label="Đã hoàn thành" onClick={() => go("done")} />
          <StatTile icon="star" tone="violet" value={rate === null ? "—" : `${rate}%`} label="Tỷ lệ đúng hạn" title={rate === null ? "Chưa có việc nhóm nào được bàn giao và duyệt" : "Tính trên việc nhóm đã duyệt, so ngày bàn giao với hạn nộp"} />
        </div>
        <Attention myTasks={myTasks} today={today} />
        {!myTasks.some(t => t.kind === "group" && rescueState(t, today)) && <NextUp myTasks={myTasks} today={today} />}
        <Card title={<Head icon="list">Danh sách công việc</Head>} actions={<button className="btn btn-primary btn-small" onClick={() => openModal("deadline")}>＋ Tạo công việc</button>}>
          <div className="wk-tools">
            <div className="dh-tabs" role="tablist">
              {FILTERS.slice(0, MAIN).map(([id, label, f]) => <button key={id} role="tab" aria-selected={filter === id} className={filter === id ? "on" : ""} onClick={() => go(id)}>{label} ({myTasks.filter(f).length})</button>)}
            </div>
            <div className="wk-sel">
              <select className="filter-more" value={FILTERS.slice(MAIN).some(f => f[0] === filter) ? filter : ""} onChange={e => go(e.target.value || "open")} aria-label="Lọc thêm">
                <option value="">Lọc thêm</option>
                {FILTERS.slice(MAIN).map(([id, label, f]) => <option key={id} value={id}>{label} ({myTasks.filter(f).length})</option>)}
              </select>
              <select className="filter-more" value={group} onChange={e => { setGroup(e.target.value); setPage(0); }} aria-label="Lọc theo môn">
                <option value="">Tất cả môn học</option>
                {groups.map(g => <option key={g}>{g}</option>)}
              </select>
              <select className="filter-more" value={priority} onChange={e => { setPriority(e.target.value); setPage(0); }} aria-label="Lọc theo ưu tiên">
                <option value="">Ưu tiên</option>
                {Object.keys(PRIORITY).map(id => <option key={id} value={id}>{PR_LABEL[id]}</option>)}
              </select>
            </div>
          </div>
          {picked.length > 0 && (
            <div className="wk-bulk">
              <b>Đã chọn {picked.length}</b>
              {ownOpen > 0 && <button className="btn btn-soft btn-small" onClick={finishPicked}>Đánh dấu xong ({ownOpen} việc cá nhân)</button>}
              <button className="btn btn-soft btn-small" onClick={exportPicked}>Xuất lịch</button>
              <button className="see" onClick={() => setSelected(new Set())}>Bỏ chọn</button>
            </div>
          )}
          {shown.length ? <TaskTable list={shown} forecasts={forecasts} courseOf={courseOf} selected={selected} toggle={toggle} toggleAll={toggleAll} /> : <p className="td-muted">{myTasks.length ? "Không có công việc phù hợp." : "Bạn chưa có công việc nào. Bấm “Tạo công việc” hoặc vào nhóm để nhận việc."}</p>}
          {list.length > 0 && (
            <div className="wk-pager">
              <span>Hiển thị {current * size + 1} – {Math.min((current + 1) * size, list.length)} trong {list.length} công việc</span>
              <div>
                <button disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Trang trước">‹</button>
                {Array.from({ length: pages }, (_, i) => <button key={i} className={i === current ? "on" : ""} onClick={() => setPage(i)}>{i + 1}</button>)}
                <button disabled={current === pages - 1} onClick={() => setPage(current + 1)} aria-label="Trang sau">›</button>
              </div>
              <label>Số dòng: <select value={size} onChange={e => { setSize(Number(e.target.value)); setPage(0); }} aria-label="Số dòng mỗi trang">{[6, 10, 20].map(n => <option key={n}>{n}</option>)}</select></label>
            </div>
          )}
        </Card>
      </div>

      <aside className="dh-side">
        <Card title={<Head icon="calendar">Hạn nộp sắp tới</Head>} actions={<SeeAll onClick={() => navigate("/calendar")} />}>
          <div className="dh-dates">
            {upcoming.length ? upcoming.map(t => {
              const n = daysUntil(t.dueDate);
              return (
                <div key={key(t)} className="dh-date">
                  <i><b>{t.dueDate.slice(8, 10)}</b><small>Th{Number(t.dueDate.slice(5, 7))}</small></i>
                  <span><b>{t.title}</b><small>{courseOf(t)}</small></span>
                  {n <= 7 && <em className={n <= 2 ? "late" : ""}>{dueLabel(t.dueDate)}</em>}
                </div>
              );
            }) : <p className="td-muted">Không có hạn nộp nào sắp tới.</p>}
          </div>
        </Card>
        <Card title={<Head icon="chart">Thống kê công việc</Head>} actions={<select className="mini-sel" value={range} onChange={e => setRange(e.target.value)} aria-label="Khoảng thời gian"><option value="week">Tuần này</option><option value="all">Tất cả</option></select>}>
          <div className="wk-stat">
            <div className="wk-donut"><Donut value={share} label={`Đã xong ${scopeDone} trên ${scope.length} việc`} size={104} /><small>Tỷ lệ hoàn thành</small></div>
            <ul>
              <li><i className="a" />Đã hoàn thành<b>{scopeDone}</b></li>
              <li><i className="b" />Đang làm<b>{scope.filter(t => t.status === "doing").length}</b></li>
              <li><i className="c" />Chờ duyệt<b>{scope.filter(t => t.status === "submitted").length}</b></li>
              <li><i className="d" />Chưa bắt đầu<b>{scope.filter(t => !isDone(t) && (t.status === "todo" || t.kind === "personal")).length}</b></li>
            </ul>
          </div>
        </Card>
        <Card title={<Head icon="chart" tone="violet">Phân bổ theo mức ưu tiên</Head>}>
          <div className="wk-prs">
            {Object.keys(PRIORITY).map(id => <button key={id} className={`${id} ${priority === id ? "on" : ""}`} aria-pressed={priority === id} onClick={() => { setPriority(priority === id ? "" : id); setPage(0); }}><b>{open.filter(t => priorityOf(t) === id).length}</b>{PR_LABEL[id]}</button>)}
          </div>
        </Card>
        <section className="dh-tip">
          <b>Gợi ý cho bạn 💡</b>
          <ul>{tips.map(x => <li key={x}><Glyph name="check" size={13} stroke={3} />{x}</li>)}</ul>
          <div className="dh-tip-f"><button className="btn btn-outline btn-small" onClick={() => openModal("deadline")}>Tạo nhắc nhở ngay →</button></div>
        </section>
      </aside>
    </div>
  );
}
