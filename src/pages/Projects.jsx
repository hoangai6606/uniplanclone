import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { ProjectCard, EmptyProjects } from "../components/Shared.jsx";
import { PageHero } from "../components/Hero.jsx";

export default function Projects() {
  const { projects, openModal } = useApp();
  const members = new Set(projects.flatMap(p => Object.keys(p.members || {}))).size;
  return (
    <>
      <PageHero compact art="team" tone="violet" eyebrow="Làm việc nhóm"
        title="Cùng nhau, việc nhóm nhẹ hơn hẳn"
        text="Mỗi nhóm có bảng việc, kho tài liệu, bàn giao và cảnh báo riêng. Mời bạn bè bằng mã 6 ký tự."
        actions={<button className="btn btn-primary" onClick={() => openModal("project")}>+ Tạo nhóm mới</button>}
        chips={[
          { icon: "▣", tone: "blue", value: projects.length, label: "nhóm đang tham gia" },
          ...(members ? [{ icon: "♙", tone: "green", value: members, label: "thành viên" }] : [])
        ]} />
      <Card title="Nhóm của tôi" description="Chọn một nhóm để xem bảng công việc, tài liệu, bàn giao và cảnh báo."
        actions={<>
          <button className="btn btn-outline" onClick={() => openModal("join")}>Nhập mã nhóm</button>
          <button className="btn btn-primary" onClick={() => openModal("project")}>+ Tạo nhóm</button>
        </>}>
        <div className="group-grid">
          {projects.length ? projects.map(p => <ProjectCard key={p.id} project={p} />) : <div style={{ gridColumn: "1 / -1" }}><EmptyProjects /></div>}
        </div>
      </Card>
    </>
  );
}
