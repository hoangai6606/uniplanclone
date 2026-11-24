import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { MonthCalendar } from "../components/Shared.jsx";
import { isDone, isOverdue, roleOf } from "../lib/task.js";
import { todayStr, daysUntil, formatShort } from "../lib/date.js";
import { navigate } from "../lib/router.js";
import { PageHero } from "../components/Hero.jsx";

/** Mọi mốc trên lịch: hạn việc, mốc nháp, deadline nhóm, việc cá nhân, hạn từ giảng viên (dùng chung laptop + điện thoại). */
export function calendarEvents({ scope, user, projects, tasksByProject, myTasks, announcements, openModal }) {
    const list = [];
    const source = scope === "mine"
      ? myTasks.filter(t => t.kind === "group")
      : projects.flatMap(p => (tasksByProject[p.id] || []).map(t => ({ ...t, projectName: p.name })));
    for (const t of source) {
      if (isDone(t)) continue;
      const click = () => openModal("taskDetail", { projectId: t.projectId, taskId: t.id });
      list.push({ id: `d-${t.id}`, date: t.dueDate, title: isOverdue(t) ? `Quá hạn: ${t.title}` : t.title, meta: t.projectName, tone: isOverdue(t) ? "late" : "default", onClick: click });
      if (t.checkpointDate && !(t.handoffs || []).length) {
        list.push({ id: `c-${t.id}`, date: t.checkpointDate, title: `Nháp: ${t.title}`, meta: t.projectName, tone: "checkpoint", onClick: click });
      }
    }
    for (const p of projects) {
      if (roleOf(p, user.id)) list.push({ id: `p-${p.id}`, date: p.deadline, title: `⚑ Hạn nộp: ${p.name}`, meta: "Deadline chung", tone: "deadline" });
    }
    myTasks.filter(t => t.kind === "personal" && !isDone(t)).forEach(t => list.push({ id: `pe-${t.id}`, date: t.dueDate, title: t.title, meta: "Cá nhân", tone: "personal" }));
    announcements.filter(a => a.dueDate).forEach(a => list.push({
      id: `an-${a.projectId}-${a.id}`, date: a.dueDate, title: `◷ ${a.title}`, meta: `${a.byName} · ${a.projectName}`, tone: "teacher", onClick: () => navigate("/docs")
    }));
    return list;
  }

export default function CalendarPage() {
  const { user, projects, tasksByProject, myTasks, announcements, openModal } = useApp();
  const [scope, setScope] = useState("mine");

  const events = useMemo(() => calendarEvents({ scope, user, projects, tasksByProject, myTasks, announcements, openModal }), [scope, myTasks, projects, tasksByProject, announcements, user, openModal]);

  const today = todayStr();
  const upcoming = events.filter(e => e.date >= today).length;
  const next = events.filter(e => e.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);

  return (
    <>
    <PageHero compact art="calendar" tone="blue" eyebrow="Lịch của bạn"
      title="Kéo mọi deadline về một chỗ"
      text="Hạn việc, mốc nháp và deadline nhóm hiện cùng nhau. Xuất file .ics để thêm vào Google Calendar hoặc Apple Calendar."
      chips={[{ icon: "▦", tone: "blue", value: upcoming, label: "mốc sắp tới" }]} />
    <Card className="calendar-card" title="Lịch" description="Hạn công việc, mốc bàn giao nháp và deadline nhóm. Bấm vào một việc để mở chi tiết."
      actions={
        <div className="filter-row" style={{ margin: 0 }}>
          <button className={`filter-btn ${scope === "mine" ? "active" : ""}`} onClick={() => setScope("mine")}>Việc của tôi</button>
          <button className={`filter-btn ${scope === "all" ? "active" : ""}`} onClick={() => setScope("all")}>Toàn bộ nhóm</button>
        </div>
      }>
      {next.length > 0 && (
        <div className="cal-next" aria-label="Sắp tới">
          <b>Sắp tới</b>
          {next.map(e => {
            const n = daysUntil(e.date);
            return <button key={e.id} disabled={!e.onClick} onClick={e.onClick}><span className={n <= 2 ? "soon" : ""}>{n === 0 ? "Hôm nay" : n === 1 ? "Ngày mai" : formatShort(e.date)}</span><em>{e.title}</em></button>;
          })}
        </div>
      )}
      <MonthCalendar events={events} />
    </Card>
    </>
  );
}
