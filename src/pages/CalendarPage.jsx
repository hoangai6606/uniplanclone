import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { MonthCalendar } from "../components/Shared.jsx";
import { isDone, isOverdue, roleOf } from "../lib/task.js";

export default function CalendarPage() {
  const { user, projects, tasksByProject, myTasks, openModal } = useApp();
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
    return list;
  }, [scope, myTasks, projects, tasksByProject, user.id, openModal]);

  return (
    <Card className="calendar-card" title="Lịch" description="Hạn công việc, mốc bàn giao nháp và deadline nhóm. Bấm vào một việc để mở chi tiết."
      actions={
        <div className="filter-row" style={{ margin: 0 }}>
          <button className={`filter-btn ${scope === "mine" ? "active" : ""}`} onClick={() => setScope("mine")}>Việc của tôi</button>
          <button className={`filter-btn ${scope === "all" ? "active" : ""}`} onClick={() => setScope("all")}>Toàn bộ nhóm</button>
        </div>
      }>
      <MonthCalendar events={events} />
    </Card>
  );
}
