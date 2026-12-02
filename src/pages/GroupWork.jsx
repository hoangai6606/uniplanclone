// Trang Bài nhóm: Tài liệu chung của nhóm. Link cũ ?desk=1 (Bàn làm bài) chuyển sang trang làm phần việc #/viec/<nhóm>/<việc>.
import { useEffect } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card, Empty } from "../components/ui.jsx";
import { Glyph } from "../components/Glyph.jsx";
import SharedDoc, { DocSetup } from "../components/SharedDoc.jsx";
import { isDone, roleOf } from "../lib/task.js";
import { navigate, useRoute } from "../lib/router.js";

export default function GroupWork({ id }) {
  const { projects, tasksByProject, user, projectsLoaded } = useApp();
  const { query } = useRoute();
  const project = projects.find(p => p.id === id);
  // Nhớ nhóm vừa làm để lần sau bấm Bài nhóm quay lại đúng nhóm này
  useEffect(() => { try { if (project) localStorage.setItem(`onta_work_${user.id}`, id); } catch { /* bỏ qua */ } }, [project, id, user.id]);
  if (!project) return <Card><Empty action={<button className="btn btn-soft btn-small" onClick={() => navigate("/projects")}>← Về danh sách nhóm</button>}>{projectsLoaded ? "Không tìm thấy nhóm, hoặc bạn không còn là thành viên." : "Đang tải..."}</Empty></Card>;

  const role = roleOf(project, user.id);
  const groups = projects.filter(p => roleOf(p, user.id) !== "teacher");
  const tasks = tasksByProject[id] || [];
  const mine = tasks.find(t => t.assigneeId === user.id && !isDone(t) && t.status !== "submitted");
  const task = tasks.find(t => t.id === query.task) || mine || tasks.find(t => t.assigneeId === user.id) || tasks[0];
  const back = () => navigate(`/projects/${id}`);
  const desk = query.desk === "1";

  // Mặc định: tài liệu chung (Free). ?desk=1: Bàn làm bài – công cụ Plus cho một phần
  if (!desk) {
    return (
      <div className="gw">
        <section className="pt gw-top">
          <button className="gw-back" onClick={back} aria-label="Về trang nhóm"><Glyph name="back" size={20} /></button>
          <div className="pt-t"><h1>{project.doc ? "Tài liệu chung" : "Bài nhóm"}</h1>{groups.length > 1
            ? <select className="gw-group" value={id} onChange={e => navigate(`/bai-nhom/${e.target.value}`)} aria-label="Chọn nhóm">{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
            : <p>{project.name}{project.course ? ` · ${project.course}` : ""}</p>}</div>
        </section>
        {project.doc ? <SharedDoc project={project} tasks={tasks} focusTask={query.sec || query.task} />
          : role === "leader" ? <DocSetup project={project} tasks={tasks} />
            : <Card><Empty action={<button className="btn btn-soft btn-small" onClick={back}>Mở trang nhóm</button>}>Nhóm trưởng chưa tạo tài liệu chung. Khi tạo xong, phần bài của bạn sẽ hiện ở đây để viết trực tiếp.</Empty></Card>}
      </div>
    );
  }

  // Bàn làm bài cũ (?desk=1) đã chuyển sang trang làm phần việc #/viec/<nhóm>/<việc>
  return <DeskRedirect to={task ? `/viec/${id}/${task.id}` : `/projects/${id}`} />;
}

function DeskRedirect({ to }) {
  useEffect(() => { navigate(to, { replace: true }); }, [to]);
  return null;
}
