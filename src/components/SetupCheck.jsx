// Phản hồi #2: sau khi tạo nhóm, ONTA kiểm tra kế hoạch và nêu chỗ chưa hợp lý. Không tự sửa – nhóm trưởng chọn
// "Sửa ngay" (mở đúng việc), "Để sau" (ẩn trên máy này tới lần mở sau) hoặc "Giữ kế hoạch" (lưu, không nhắc lại).
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { setupIssues } from "../lib/setupCheck.js";

export function SetupCheck({ project, tasks }) {
  const { actions, openModal } = useApp();
  const [later, setLater] = useState(() => { try { return JSON.parse(sessionStorage.getItem(`onta_setup_later_${project.id}`) || "[]"); } catch { return []; } });
  const issues = setupIssues(project, tasks).filter(i => !later.includes(i.id));
  if (!issues.length) return null;
  const hide = id => { const n = [...later, id]; setLater(n); try { sessionStorage.setItem(`onta_setup_later_${project.id}`, JSON.stringify(n)); } catch { /* bỏ qua */ } };
  const keep = i => actions.updateProject(project, { setupKeep: { ...(project.setupKeep || {}), [i.id]: true } }, `giữ kế hoạch: ${i.title}`, "Đã giữ kế hoạch – ONTA không nhắc lại mục này");
  const fix = i => (i.taskId ? openModal("taskDetail", { projectId: project.id, taskId: i.taskId }) : navigate(`/projects/${project.id}?tab=tasks`));
  return (
    <section className="setup-check">
      <div className="setup-check-h"><b>Kiểm tra kế hoạch nhóm</b><span>{issues.length} điểm nên xem lại</span></div>
      <p className="setup-check-sub">ONTA chỉ gợi ý, không tự sửa kế hoạch. Bạn quyết định sửa, để sau hay giữ nguyên.</p>
      {issues.slice(0, 6).map(i => (
        <div key={i.id} className="setup-item">
          <div><b>{i.title}</b><small>{i.why}</small><em>Gợi ý: {i.fix}</em></div>
          <div className="setup-acts"><button className="btn btn-primary btn-small" onClick={() => fix(i)}>Sửa ngay</button><button className="btn btn-outline btn-small" onClick={() => hide(i.id)}>Để sau</button><button className="btn btn-soft btn-small" onClick={() => keep(i)}>Giữ kế hoạch</button></div>
        </div>
      ))}
      {issues.length > 6 && <small>… và {issues.length - 6} điểm khác</small>}
    </section>
  );
}
