import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { ProjectCard, EmptyProjects } from "../components/Shared.jsx";
import { PageHero } from "../components/Hero.jsx";
import { dissolveDaysLeft } from "../lib/dissolve.js";

export default function Projects() {
  const { projects, dissolvedProjects, openModal, actions } = useApp();
  const purge = p => { if (window.confirm(`Xoá hẳn "${p.name}" ngay? Không khôi phục được nữa.`)) actions.deleteProject(p); };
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
      {dissolvedProjects.length > 0 && (
        <Card style={{ marginTop: 18 }} title="Nhóm đã giải tán" description="Chỉ bạn thấy mục này. Thành viên không thấy nhóm cho tới khi được khôi phục.">
          {dissolvedProjects.map(p => (
            <div key={p.id} className="file-trash-row">
              <span><b>{p.name}</b><small>Còn {dissolveDaysLeft(p)} ngày trước khi xoá vĩnh viễn</small></span>
              <button className="btn btn-primary btn-small" onClick={() => actions.restoreProject(p)}>Khôi phục</button>
              <button className="btn btn-outline btn-small td-del" onClick={() => purge(p)}>Xoá hẳn ngay</button>
            </div>
          ))}
        </Card>
      )}
    </>
  );
}
