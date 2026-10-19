import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { ProjectCard, EmptyProjects } from "../components/Shared.jsx";

export default function Projects() {
  const { projects, openModal } = useApp();
  return (
    <Card title="Nhóm của tôi" description="Chọn một nhóm để xem bảng công việc, tài liệu, bàn giao và cảnh báo."
      actions={<>
        <button className="btn btn-outline" onClick={() => openModal("join")}>Nhập mã nhóm</button>
        <button className="btn btn-primary" onClick={() => openModal("project")}>+ Tạo nhóm</button>
      </>}>
      <div className="group-grid">
        {projects.length ? projects.map(p => <ProjectCard key={p.id} project={p} />) : <div style={{ gridColumn: "1 / -1" }}><EmptyProjects /></div>}
      </div>
    </Card>
  );
}
