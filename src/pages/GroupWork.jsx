// Trang Bài nhóm: đầu trang, thanh tóm tắt bài, rồi Bàn làm bài 3 cột của phần đang viết.
import { useEffect } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card, Empty } from "../components/ui.jsx";
import { Glyph } from "../components/Glyph.jsx";
import { WorkDesk } from "../components/WorkDesk.jsx";
import { LockedFeature } from "../components/PaidTools.jsx";
import { useGroupPlan } from "../spaces/shared.jsx";
import { canUse } from "../lib/plans.js";
import { dueLabel, formatDate } from "../lib/date.js";
import { isDone, roleOf, workers } from "../lib/task.js";
import { STATUS } from "../lib/constants.js";
import { navigate, useRoute } from "../lib/router.js";

const WEEKDAY = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

export default function GroupWork({ id }) {
  const { projects, tasksByProject, user, openModal, projectsLoaded } = useApp();
  const { query } = useRoute();
  const project = projects.find(p => p.id === id);
  const plan = useGroupPlan("project", id);
  // Nhớ nhóm vừa làm để lần sau bấm Bài nhóm quay lại đúng nhóm này
  useEffect(() => { try { if (project) localStorage.setItem(`onta_work_${user.id}`, id); } catch { /* bỏ qua */ } }, [project, id, user.id]);
  if (!project) return <Card><Empty action={<button className="btn btn-soft btn-small" onClick={() => navigate("/projects")}>← Về danh sách nhóm</button>}>{projectsLoaded ? "Không tìm thấy nhóm, hoặc bạn không còn là thành viên." : "Đang tải..."}</Empty></Card>;

  const role = roleOf(project, user.id);
  const groups = projects.filter(p => roleOf(p, user.id) !== "teacher");
  const tasks = tasksByProject[id] || [];
  const mine = tasks.find(t => t.assigneeId === user.id && !isDone(t) && t.status !== "submitted");
  const task = tasks.find(t => t.id === query.task) || mine || tasks.find(t => t.assigneeId === user.id) || tasks[0];
  const done = tasks.filter(isDone).length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const due = task?.dueDate || project.deadline;
  const back = () => navigate(`/projects/${id}`);

  return (
    <div className="gw">
      <section className="pt gw-top">
        <button className="gw-back" onClick={back} aria-label="Về trang nhóm"><Glyph name="back" size={20} /></button>
        <div className="pt-t"><h1>Bài nhóm: {project.course || project.name}</h1>{groups.length > 1
          ? <select className="gw-group" value={id} onChange={e => navigate(`/bai-nhom/${e.target.value}`)} aria-label="Chọn nhóm">{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          : <p>{project.name}</p>}</div>
        <img src="/art/hero-work.png" alt="" />
      </section>
      <section className="gw-sum">
        <div><i className="blue"><Glyph name="calendar" size={18} /></i><span><small>Hạn nộp</small><b>{due ? `${WEEKDAY[new Date(`${due}T00:00:00`).getDay()]}, ${formatDate(due)}` : "Chưa đặt"}</b>{due && <small>{dueLabel(due)}</small>}</span></div>
        <div><i className="violet"><Glyph name="users" size={18} /></i><span><small>Thành viên</small><b>{workers(project).length} thành viên</b></span></div>
        <div className="grow"><i className="green"><Glyph name="target" size={18} /></i><span><small>Tiến độ chung</small><u className="dh-bar"><i style={{ width: `${pct}%` }} /></u></span><b>{pct}%</b></div>
        <div><i className="green"><Glyph name="check" size={18} stroke={2.6} /></i><span><small>Trạng thái</small><b>{task ? STATUS[task.status]?.label : "Chưa có việc"}</b></span></div>
        {task && <button className="btn btn-primary btn-small" onClick={() => openModal("taskDetail", { projectId: id, taskId: task.id })}>Chi tiết bài tập →</button>}
      </section>
      {!canUse("work_desk", plan) ? <LockedFeature featureId="work_desk" role={role} />
        : !task ? <Card><Empty action={<button className="btn btn-soft btn-small" onClick={back}>Mở trang nhóm</button>}>Nhóm chưa có nhiệm vụ nào để làm bài.</Empty></Card>
          : <WorkDesk key={task.id} project={project} task={task} tasks={tasks} onPickTask={t => navigate(`/bai-nhom/${id}?task=${t}`, { replace: true })} />}
    </div>
  );
}
