// Công việc của tôi: bảng việc có lọc và phân trang, cột phải là hạn nộp, thống kê, ưu tiên, gợi ý.
import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card, Avatar, StatusBadge } from "../components/ui.jsx";
import { isDone, isOverdue } from "../lib/task.js";
import { daysUntil, dueLabel, formatDate, todayStr } from "../lib/date.js";
import { PRIORITY } from "../lib/constants.js";
import { navigate, useRoute } from "../lib/router.js";

const FILTERS = [
  ["open", "Cần làm", t => !isDone(t) && t.status !== "submitted"],
  ["need", "Cần xử lý", t => !isDone(t) && (["changes", "help"].includes(t.status) || (isOverdue(t) && t.status !== "submitted"))],
  ["submitted", "Chờ duyệt", t => t.status === "submitted"],
  ["done", "Đã hoàn thành", t => isDone(t)],
  ["all", "Tất cả", () => true],
  ["doing", "Đang làm", t => t.status === "doing"],
  ["help", "Cần hỗ trợ", t => t.status === "help"],
  ["changes", "Cần sửa", t => t.status === "changes"],
  ["overdue", "Quá hạn", t => isOverdue(t) && t.status !== "submitted"],
  ["personal", "Cá nhân", t => t.kind === "personal"]
];
const MAIN = 4; // 4 bộ lọc hay dùng hiện sẵn, còn lại nằm trong “Lọc thêm”
const PAGE = 6;
const WEEKDAY = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
const weekday = d => WEEKDAY[new Date(`${d}T00:00:00`).getDay()];

function TaskTable({ list, forecasts, courseOf }) {
  const { actions, openModal, user } = useApp();
  const open = t => t.kind === "group" && openModal("taskDetail", { projectId: t.projectId, taskId: t.id });
  return (
    <div className="wk-wrap">
      <table className="wk">
        <thead><tr><th>Tên công việc</th><th>Môn / nhóm</th><th>Hạn nộp</th><th>Người làm</th><th>Tiến độ</th><th>Ưu tiên</th><th>Trạng thái</th></tr></thead>
        <tbody>
          {list.map(t => {
            const done = isDone(t);
            const n = daysUntil(t.dueDate);
            const pct = done ? 100 : t.kind === "group" ? Math.round((forecasts[t.projectId]?.tasks[t.id]?.progress || 0) * 100) : 0;
            const pr = PRIORITY[t.priority] || PRIORITY.medium;
            return (
              <tr key={t.kind + t.id} className={t.kind === "group" ? "go" : ""} onClick={() => open(t)}>
                <td className="wk-name" data-label="Công việc">
                  {t.kind === "personal" && <button className={`task-check ${done ? "done" : ""}`} title="Đánh dấu hoàn thành" onClick={e => { e.stopPropagation(); actions.togglePersonal(t); }}>{done ? "✓" : ""}</button>}
                  <span><b className={done ? "wk-done" : ""}>{t.title}</b>{t.expectedOutput && <small>{t.expectedOutput}</small>}</span>
                </td>
                <td data-label="Môn / nhóm"><span className="wk-tag">{courseOf(t)}</span></td>
                <td data-label="Hạn nộp"><span className={`wk-date ${!done && n < 0 ? "late" : !done && n <= 2 ? "soon" : ""}`}>{formatDate(t.dueDate)}</span><small>{done ? weekday(t.dueDate) : dueLabel(t.dueDate)}</small></td>
                <td data-label="Người làm">{t.assigneeId === "all" ? <small>Cả nhóm</small> : t.kind === "personal" ? <small>Cá nhân</small> : <Avatar name={user.name} id={user.id} size={28} />}</td>
                <td data-label="Tiến độ"><span className="wk-prog"><span className="dh-bar"><i style={{ width: `${pct}%` }} /></span><small>{pct}%</small></span></td>
                <td data-label="Ưu tiên"><span className={`wk-pr ${t.priority || "medium"}`}>{pr.label}</span></td>
                <td data-label="Trạng thái">
                  {t.kind === "personal"
                    ? <span className="wk-own"><span className={`badge ${done ? "badge-green" : "badge-gray"}`}>{done ? "Xong" : "Cá nhân"}</span><button className="icon-mini" title="Xoá" aria-label={`Xoá ${t.title}`} onClick={e => { e.stopPropagation(); if (window.confirm("Xoá deadline này?")) actions.deletePersonal(t.id); }}>×</button></span>
                    : <StatusBadge task={t} />}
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
  const { myTasks, projects, forecasts } = useApp();
  const { query } = useRoute();
  const filter = FILTERS.some(f => f[0] === query.filter) ? query.filter : "open";
  const fn = FILTERS.find(f => f[0] === filter)[2];
  const [group, setGroup] = useState("");
  const [priority, setPriority] = useState("");
  const [page, setPage] = useState(0);
  const courseOf = t => projects.find(p => p.id === t.projectId)?.course || t.projectName;
  const groups = useMemo(() => [...new Set(myTasks.map(courseOf))], [myTasks, projects]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = myTasks.filter(t => fn(t) && (!group || courseOf(t) === group) && (!priority || (t.priority || "medium") === priority));
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const current = Math.min(page, pages - 1);
  const shown = list.slice(current * PAGE, (current + 1) * PAGE);
  const go = id => { setPage(0); navigate(`/tasks?filter=${id}`, { replace: true }); };

  const count = id => myTasks.filter(FILTERS.find(f => f[0] === id)[2]).length;
  const done = count("done");
  const open = myTasks.filter(t => !isDone(t));
  const today = todayStr();
  const upcoming = open.filter(t => t.dueDate >= today).slice(0, 3);
  const high = open.filter(t => t.priority === "high");
  const r = 42, c = 2 * Math.PI * r;
  const share = myTasks.length ? done / myTasks.length : 0;

  const stats = [
    ["✓", "icon-blue", count("open"), "Cần làm", "open"],
    ["◷", "icon-yellow", count("submitted"), "Chờ duyệt", "submitted"],
    ["★", "icon-green", done, "Đã hoàn thành", "done"],
    ["!", "icon-yellow", count("overdue"), "Quá hạn", "overdue"]
  ];

  return (
    <div className="dh wk-page">
      <div className="dh-main">
        <div className="dh-stats">
          {stats.map(([icon, cls, value, label, id]) => (
            <button key={label} className="dh-stat" onClick={() => go(id)}>
              <i className={`stat-icon ${cls}`}>{icon}</i>
              <span><b>{value}</b><small>{label}</small></span>
            </button>
          ))}
        </div>
        <Card title="Danh sách công việc">
          <div className="wk-tools">
            <div className="dh-tabs" role="tablist">
              {FILTERS.slice(0, MAIN).map(([id, label, f]) => <button key={id} role="tab" aria-selected={filter === id} className={filter === id ? "on" : ""} onClick={() => go(id)}>{label} ({myTasks.filter(f).length})</button>)}
            </div>
            <select className="filter-more" value={FILTERS.slice(MAIN).some(f => f[0] === filter) ? filter : ""} onChange={e => e.target.value && go(e.target.value)} aria-label="Lọc thêm">
              <option value="">Lọc thêm…</option>
              {FILTERS.slice(MAIN).map(([id, label, f]) => <option key={id} value={id}>{label} ({myTasks.filter(f).length})</option>)}
            </select>
            <select className="filter-more" value={group} onChange={e => { setGroup(e.target.value); setPage(0); }} aria-label="Lọc theo môn">
              <option value="">Tất cả môn học</option>
              {groups.map(g => <option key={g}>{g}</option>)}
            </select>
            <select className="filter-more" value={priority} onChange={e => { setPriority(e.target.value); setPage(0); }} aria-label="Lọc theo ưu tiên">
              <option value="">Mọi ưu tiên</option>
              {Object.entries(PRIORITY).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}
            </select>
          </div>
          {shown.length ? <TaskTable list={shown} forecasts={forecasts} courseOf={courseOf} /> : <p className="td-muted">Không có công việc phù hợp.</p>}
          {list.length > PAGE && (
            <div className="wk-pager">
              <span>Hiển thị {current * PAGE + 1}–{Math.min((current + 1) * PAGE, list.length)} trong {list.length} công việc</span>
              <div>
                <button disabled={current === 0} onClick={() => setPage(current - 1)} aria-label="Trang trước">‹</button>
                {Array.from({ length: pages }, (_, i) => <button key={i} className={i === current ? "on" : ""} onClick={() => setPage(i)}>{i + 1}</button>)}
                <button disabled={current === pages - 1} onClick={() => setPage(current + 1)} aria-label="Trang sau">›</button>
              </div>
            </div>
          )}
        </Card>
      </div>

      <aside className="dh-side">
        <Card title="Hạn nộp sắp tới">
          <div className="dh-dates">
            {upcoming.length ? upcoming.map(t => (
              <div key={t.kind + t.id} className="dh-date">
                <i><b>{t.dueDate.slice(8, 10)}</b><small>Th{Number(t.dueDate.slice(5, 7))}</small></i>
                <span><b>{t.title}</b><small>{courseOf(t)}</small></span>
                {daysUntil(t.dueDate) <= 3 && <em>{dueLabel(t.dueDate)}</em>}
              </div>
            )) : <p className="td-muted">Không có hạn nộp nào sắp tới.</p>}
          </div>
        </Card>
        <Card title="Thống kê công việc">
          <div className="wk-stat">
            <svg viewBox="0 0 100 100" width="104" height="104" role="img" aria-label={`Đã xong ${done} trên ${myTasks.length} việc`}>
              <circle cx="50" cy="50" r={r} fill="none" stroke="#e9edf8" strokeWidth="10" />
              <circle cx="50" cy="50" r={r} fill="none" stroke="#2563eb" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${share * c} ${c}`} transform="rotate(-90 50 50)" />
              <text x="50" y="56" textAnchor="middle" fontSize="18" fontWeight="800" fill="currentColor">{done}/{myTasks.length}</text>
            </svg>
            <ul>
              <li><i className="a" />Đã hoàn thành<b>{done}</b></li>
              <li><i className="b" />Đang làm<b>{count("doing")}</b></li>
              <li><i className="c" />Chờ duyệt<b>{count("submitted")}</b></li>
              <li><i className="d" />Chưa bắt đầu<b>{myTasks.filter(t => t.status === "todo").length}</b></li>
            </ul>
          </div>
        </Card>
        <Card title="Phân bổ theo ưu tiên">
          <div className="wk-prs">
            {Object.entries(PRIORITY).map(([id, p]) => <button key={id} className={id} onClick={() => { setPriority(priority === id ? "" : id); setPage(0); }}><b>{open.filter(t => (t.priority || "medium") === id).length}</b>{p.label}</button>)}
          </div>
        </Card>
        {high.length > 0 && (
          <section className="dh-tip">
            <b>Gợi ý cho bạn</b>
            <p>Bạn có {high.length} việc ưu tiên cao, việc gần nhất hạn {formatDate(high[0].dueDate)}. Nên làm trước các việc khác.</p>
          </section>
        )}
      </aside>
    </div>
  );
}
