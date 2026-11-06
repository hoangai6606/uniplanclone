// Tổng quan nhóm theo thiết kế: giới thiệu, thành viên, số liệu, tiến độ, đóng góp, tài liệu, hoạt động, nhiệm vụ, gợi ý.
// Mọi số đều tính từ dữ liệu thật của nhóm.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar, Card, StatusBadge } from "./ui.jsx";
import { Donut, Glyph, Head, SeeAll, StatTile, Trend } from "./Glyph.jsx";
import { addDays, formatDate, formatDateTime, todayStr } from "../lib/date.js";
import { isDone, isOverdue, workers } from "../lib/task.js";
import { ROLE } from "../lib/constants.js";
import { linkKind } from "../lib/utils.js";

const DOC = [
  [/\.pdf|pdf/i, "PDF", "red"], [/\.docx?|Google Docs/i, "DOC", "blue"],
  [/\.xlsx?|Google Sheets/i, "XLS", "green"], [/\.pptx?|Google Slides|Canva/i, "PPT", "orange"]
];
export const docBadge = m => { const s = `${m.name} ${m.url} ${linkKind(m.url)}`; return DOC.find(([re]) => re.test(s)) || [null, "LINK", "violet"]; };

export function useGroupActivity(backend, projectId) {
  const [items, setItems] = useState([]);
  useEffect(() => backend.watchActivity(projectId, setItems, () => setItems([])), [backend, projectId]);
  return items;
}

const agoText = iso => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return `${Math.max(1, min)} phút trước`;
  if (min < 1440) return `${Math.round(min / 60)} giờ trước`;
  return `${Math.round(min / 1440)} ngày trước`;
};
export const Ago = agoText;

export function GroupOverview({ project, tasks, role, onTab }) {
  const { backend, openModal } = useApp();
  const activity = useGroupActivity(backend, project.id);
  const people = workers(project);
  const today = todayStr();
  const done = tasks.filter(isDone).length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const materials = project.materials || [];
  const count = id => activity.filter(a => a.by === id).length;
  const active = people.filter(p => count(p.id) > 0).length;
  const joined = people.length ? Math.round((active / people.length) * 100) : 0;
  const ranked = [...people].sort((a, b) => count(b.id) - count(a.id)).slice(0, 5);
  const top = Math.max(1, ...ranked.map(p => count(p.id)));
  const weeks = Array.from({ length: 6 }, (_, i) => {
    const end = addDays(today, -7 * (5 - i));
    const start = addDays(end, -6);
    return activity.filter(a => { const d = String(a.at).slice(0, 10); return d >= start && d <= end; }).length;
  });
  const open = tasks.filter(t => !isDone(t));
  const unowned = open.filter(t => !t.assigneeId).length;
  const late = tasks.filter(isOverdue).length;
  const tips = [
    late > 0 && `Xử lý ${late} việc đã quá hạn trước khi làm phần mới.`,
    unowned > 0 && `Phân công ${unowned} việc chưa có người nhận.`,
    !materials.length && "Tải tài liệu chung lên để cả nhóm dùng một bản.",
    `Lên lịch họp nhóm để chốt nội dung${project.deadline ? ` trước ${formatDate(project.deadline)}` : ""}.`,
    "Rà soát và đồng bộ lại tài liệu chung.",
    "Phân công rõ ràng nhiệm vụ cho tuần tới."
  ].filter(Boolean).slice(0, 3);

  return (
    <div className="gp">
      <div className="gp-top">
        <section className="gp-card gp-intro">
          <img src="/art/group-badge.png" alt="" />
          <div>
            <h2>{project.name} <span>Nhóm học tập</span>{role === "leader" && <button aria-label="Sửa thông tin nhóm" onClick={() => openModal("project", { project })}><Glyph name="pen" size={15} /></button>}</h2>
            <p>{project.description || "Nhóm chưa có mô tả."}</p>
            <ul>
              {project.course && <li><Glyph name="book" size={15} />{project.course}</li>}
              {project.deadline && <li><Glyph name="calendar" size={15} />Deadline {formatDate(project.deadline)}</li>}
              <li><Glyph name="users" size={15} />Bạn là {ROLE[role]}</li>
            </ul>
          </div>
        </section>
        <section className="gp-card gp-team">
          <div className="gp-h"><b>Thành viên ({people.length})</b><SeeAll onClick={() => onTab("members")} /></div>
          <div className="gp-people">
            {people.slice(0, 6).map(p => (
              <div key={p.id} className={p.role === "leader" ? "lead" : ""}>
                {p.role === "leader" && <i aria-hidden="true">👑</i>}
                <Avatar name={p.name} id={p.id} size={p.role === "leader" ? 52 : 44} />
                <span>{p.name}</span>
                {p.role === "leader" && <small>(Nhóm trưởng)</small>}
              </div>
            ))}
            {role === "leader" && <button onClick={() => onTab("members")}><i>＋</i><span>Mời thêm</span></button>}
          </div>
        </section>
      </div>

      <div className="gp-mid">
        <div className="gp-left">
          <div className="dh-stats">
            <StatTile icon="check" tone="blue" value={activity.length} label="Hoạt động nhóm" onClick={() => onTab("activity")} />
            <StatTile icon="list" tone="orange" value={tasks.length} label="Nhiệm vụ" onClick={() => onTab("tasks")} />
            <StatTile icon="doc" tone="green" value={materials.length} label="Tài liệu chia sẻ" onClick={() => onTab("workspace")} />
            <StatTile icon="users" tone="violet" value={`${joined}%`} label="Tỷ lệ tham gia" title={`${active}/${people.length} thành viên đã có hoạt động`} onClick={() => onTab("activity")} />
          </div>
          <div className="gp-pair">
            <Card title={<Head icon="chart">Tiến độ chung của nhóm</Head>} actions={<SeeAll onClick={() => onTab("tasks")}>Chi tiết tiến độ</SeeAll>}>
              <div className="dh-prog">
                <div className="wk-donut"><Donut value={pct} label={`Đã xong ${done} trên ${tasks.length} việc`} size={104} /><small>Hoàn thành kế hoạch</small></div>
                <div className="dh-trend"><Trend values={weeks} labels={weeks.map((_, i) => `Tuần ${i + 1}`)} /><small>Số hoạt động của nhóm theo tuần</small></div>
              </div>
            </Card>
            <Card title={<Head icon="chart" tone="violet">Tổng hợp đóng góp</Head>} actions={<SeeAll onClick={() => onTab("contribution")}>Chi tiết</SeeAll>}>
              <div className="gp-rank">
                {ranked.map(p => (
                  <div key={p.id}>
                    <Avatar name={p.name} id={p.id} size={26} />
                    <b>{p.role === "leader" ? "👑 " : ""}{p.name}</b>
                    <small>{count(p.id)} hoạt động</small>
                    <span className="dh-bar"><i style={{ width: `${Math.round((count(p.id) / top) * 100)}%` }} /></span>
                    <em>{Math.round((count(p.id) / top) * 100)}%</em>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
        <Card className="gp-docs" title={<Head icon="doc">Tài liệu chia sẻ ({materials.length})</Head>} actions={<SeeAll onClick={() => onTab("workspace")} />}>
          {materials.length ? materials.slice(0, 4).map(m => {
            const [, label, tone] = docBadge(m);
            return (
              <a key={m.id} href={m.url} target="_blank" rel="noopener noreferrer">
                <i className={tone}>{label}</i>
                <span><b>{m.name}</b><small>{m.category || linkKind(m.url)}{m.addedAt ? ` · ${formatDate(m.addedAt.slice(0, 10))}` : ""}</small></span>
              </a>
            );
          }) : <p className="td-muted">Nhóm chưa có tài liệu nào.</p>}
          {role !== "teacher" && <button className="gp-up" onClick={() => onTab("workspace")}><Glyph name="upload" size={16} />Thêm tài liệu</button>}
        </Card>
      </div>

      <div className="gp-bot">
        <Card title={<Head icon="clock">Hoạt động gần đây</Head>} actions={<SeeAll onClick={() => onTab("activity")} />}>
          {activity.length ? (
            <div className="dh-acts">{activity.slice(0, 4).map(x => (
              <div key={x.id}>
                <Avatar name={x.byName || "?"} id={x.by || x.byName} size={30} />
                <p><b>{x.byName}</b> {x.text}<small title={formatDateTime(x.at)}>{agoText(x.at)}</small></p>
              </div>
            ))}</div>
          ) : <p className="td-muted">Chưa có hoạt động nào.</p>}
        </Card>
        <Card title={<Head icon="list">Nhiệm vụ của nhóm ({tasks.length})</Head>} actions={<SeeAll onClick={() => onTab("tasks")} />}>
          <div className="gp-tasks">
            {tasks.length ? [...open, ...tasks.filter(isDone)].slice(0, 3).map(t => (
              <button key={t.id} onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>
                <i className={isDone(t) ? "on" : ""}>{isDone(t) && <Glyph name="check" size={13} stroke={3} />}</i>
                <span><b>{t.title}</b><small>Hạn: {formatDate(t.dueDate)}</small></span>
                <StatusBadge task={t} />
              </button>
            )) : <p className="td-muted">Nhóm chưa có nhiệm vụ nào.</p>}
          </div>
        </Card>
        <section className="dh-tip">
          <b>Gợi ý cho nhóm 🎯</b>
          <ul>{tips.map(x => <li key={x}><Glyph name="check" size={13} stroke={3} />{x}</li>)}</ul>
          <div className="dh-tip-f">
            {role === "leader" ? <button className="btn btn-outline btn-small" onClick={() => openModal("taskForm", { project })}>Tạo nhiệm vụ mới →</button> : <button className="btn btn-outline btn-small" onClick={() => onTab("tasks")}>Xem bảng việc →</button>}
            <img src="/art/tip.png" alt="" />
          </div>
        </section>
      </div>
    </div>
  );
}
