import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { ProjectCard, EmptyProjects } from "../components/Shared.jsx";
import { PageHero } from "../components/Hero.jsx";
import { dissolveDaysLeft } from "../lib/dissolve.js";
import { useEffect, useState } from "react";
import { myPending, savePending } from "../lib/joinGate.js";
import { formatDateTime } from "../lib/date.js";

// Yêu cầu vào nhóm mình đã gửi, đang chờ nhóm trưởng duyệt
export function PendingJoins() {
  const { user, backend, projects, actions } = useApp();
  const [list, setList] = useState(() => myPending(user.id).map(x => ({ ...x, status: "pending" })));
  const ids = projects.map(p => p.id).join(",");
  const [tick, setTick] = useState(0);
  useEffect(() => { const on = () => setTick(t => t + 1); window.addEventListener("onta-join-pending", on); return () => window.removeEventListener("onta-join-pending", on); }, []);
  useEffect(() => {
    let off = false;
    const check = async () => {
      const base = myPending(user.id);
      const out = [];
      for (const x of base) {
        const st = await backend.checkJoinRequest(user, x.projectId).catch(() => "pending");
        out.push({ ...x, status: st });
      }
      if (off) return;
      const keep = out.filter(x => x.status === "pending");
      if (keep.length !== base.length) savePending(user.id, keep);
      setList(out.filter(x => x.status !== "member"));
    };
    check();
    const t = setInterval(check, 20000);
    return () => { off = true; clearInterval(t); };
  }, [user, backend, ids, tick]);
  if (!list.length) return null;
  return list.map(x => x.status === "pending" ? (
    <div key={x.projectId} className="join-wait">
      <div><b>Đang chờ nhóm trưởng duyệt</b><small>Bạn đã nhập mã {x.code} lúc {formatDateTime(x.at)}. Khi được đồng ý, nhóm sẽ tự hiện bên dưới.</small></div>
      <button className="btn btn-outline btn-small" onClick={async () => { await actions.cancelJoinRequest(x.projectId); setList(l => l.filter(y => y.projectId !== x.projectId)); }}>Huỷ yêu cầu</button>
    </div>
  ) : (
    <div key={x.projectId} className="join-wait">
      <div><b>Yêu cầu vào nhóm (mã {x.code}) không còn</b><small>Nhóm trưởng đã từ chối, hoặc nhóm đã đổi mã. Hãy nhắn nhóm trưởng nếu bạn đúng là thành viên.</small></div>
      <button className="btn btn-outline btn-small" onClick={() => setList(l => l.filter(y => y.projectId !== x.projectId))}>Đã hiểu</button>
    </div>
  ));
}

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
        <PendingJoins />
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
