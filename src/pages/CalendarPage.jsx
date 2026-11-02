import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { MonthCalendar } from "../components/Shared.jsx";
import { isDone, isOverdue, roleOf } from "../lib/task.js";
import { todayStr } from "../lib/date.js";
import { navigate } from "../lib/router.js";
import { PageHero } from "../components/Hero.jsx";

export default function CalendarPage() {
  const { user, projects, tasksByProject, myTasks, announcements, openModal } = useApp();
  const [scope, setScope] = useState("mine");

  const events = useMemo(() => {
    const list = [];
    const source = scope === "mine"
      ? myTasks.filter(t => t.kind === "group")
      : projects.flatMap(p => (tasksByProject[p.id] || []).map(t => ({ ...t, projectName: p.name })));
    for (const t of source) {
      if (isDone(t)) continue;
      const click = () => openModal("taskDetail", { projectId: t.projectId, taskId: t.id });
      list.push({ id: `d-${t.id}`, date: t.dueDate, title: t.title, meta: t.projectName, tone: isOverdue(t) ? "late" : "default", onClick: click });
      if (t.checkpointDate && !(t.handoffs || []).length) {
        list.push({ id: `c-${t.id}`, date: t.checkpointDate, title: `Nháp: ${t.title}`, meta: t.projectName, tone: "checkpoint", onClick: click });
      }
    }
    for (const p of projects) {
      if (roleOf(p, user.id)) list.push({ id: `p-${p.id}`, date: p.deadline, title: `⚑ ${p.name}`, meta: "Deadline chung", tone: "deadline" });
    }
    myTasks.filter(t => t.kind === "personal" && !isDone(t)).forEach(t => list.push({ id: `pe-${t.id}`, date: t.dueDate, title: t.title, meta: "Cá nhân", tone: "personal" }));
    announcements.filter(a => a.dueDate).forEach(a => list.push({
      id: `an-${a.projectId}-${a.id}`, date: a.dueDate, title: `◷ ${a.title}`, meta: `${a.byName} · ${a.projectName}`, tone: "teacher", onClick: () => navigate("/docs")
    }));
    return list;
  }, [scope, myTasks, projects, tasksByProject, announcements, user.id, openModal]);

  const upcoming = events.filter(e => e.date >= todayStr()).length;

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
      <MonthCalendar events={events} />
    </Card>
    </>
  );
}
