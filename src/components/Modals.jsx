import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Modal, Field } from "./ui.jsx";
import { addDays, todayStr, midpoint, formatDate, daysBetween } from "../lib/date.js";
import { TEMPLATES, draftTasksFromTemplate } from "../lib/templates.js";
import { workers, memberName, ALL } from "../lib/task.js";
import { PRIORITY, STATUS } from "../lib/constants.js";
import { normalizeUrl, isValidUrl } from "../lib/utils.js";
import { navigate } from "../lib/router.js";
import TaskDetail from "./TaskDetail.jsx";

function Actions({ onCancel, submitLabel, busy }) {
  return (
    <div className="modal-actions">
      <button type="button" className="btn btn-outline" onClick={onCancel}>Hủy</button>
      <button className="btn btn-primary" disabled={busy}>{busy ? "Đang lưu..." : submitLabel}</button>
    </div>
  );
}

function useBusy() {
  const [busy, setBusy] = useState(false);
  const wrap = fn => async e => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch { /* lỗi đã hiện toast */ } finally { setBusy(false); }
  };
  return [busy, wrap];
}

// ---------- Thêm deadline cá nhân ----------
function DeadlineModal({ onClose }) {
  const { actions } = useApp();
  const [form, setForm] = useState({ title: "", type: "Bài tập", level: "Vừa", dueDate: addDays(todayStr(), 7), hours: 4 });
  const [busy, wrap] = useBusy();
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  return (
    <Modal title="Thêm deadline cá nhân" onClose={onClose}>
      <form onSubmit={wrap(async () => {
        await actions.addPersonal({ ...form, title: form.title.trim(), hours: Number(form.hours) || 1 });
        onClose();
      })}>
        <div className="form-grid">
          <Field label="Tên bài / công việc" htmlFor="dl-title" full>
            <input id="dl-title" required autoFocus value={form.title} onChange={set("title")} placeholder="Ví dụ: Ôn thi giữa kỳ Kinh tế vi mô" />
          </Field>
          <Field label="Loại" htmlFor="dl-type">
            <select id="dl-type" value={form.type} onChange={set("type")}>
              {["Bài tập", "Báo cáo", "Thuyết trình", "Ôn thi", "Dự án", "Khác"].map(x => <option key={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="Mức độ" htmlFor="dl-level">
            <select id="dl-level" value={form.level} onChange={set("level")}>
              {["Dễ", "Vừa", "Khó"].map(x => <option key={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="Deadline" htmlFor="dl-date">
            <input id="dl-date" type="date" required value={form.dueDate} onChange={set("dueDate")} />
          </Field>
          <Field label="Ước tính số giờ" htmlFor="dl-hours">
            <input id="dl-hours" type="number" min="1" max="200" required value={form.hours} onChange={set("hours")} />
          </Field>
        </div>
        <Actions onCancel={onClose} submitLabel="Lưu deadline" busy={busy} />
      </form>
    </Modal>
  );
}

// ---------- Tham gia nhóm bằng mã ----------
function JoinModal({ onClose }) {
  const { actions } = useApp();
  const [code, setCode] = useState("");
  const [busy, wrap] = useBusy();
  return (
    <Modal title="Tham gia nhóm" onClose={onClose}>
      <form onSubmit={wrap(async () => {
        const res = await actions.joinByCode(code);
        onClose();
        navigate(`/projects/${res.projectId}`);
      })}>
        <Field label="Mã mời (6 ký tự)" htmlFor="join-code" hint="Nhóm trưởng lấy mã trong tab Cài đặt của nhóm. Giảng viên dùng mã dành riêng cho giảng viên.">
          <input id="join-code" required autoFocus value={code} maxLength={12} className="code-input"
            onChange={e => setCode(e.target.value.toUpperCase().replace(/\s/g, ""))} placeholder="VD: MKT001" />
        </Field>
        <Actions onCancel={onClose} submitLabel="Tham gia" busy={busy} />
      </form>
    </Modal>
  );
}

// ---------- Tạo / sửa nhóm ----------
function ProjectModal({ onClose, project }) {
  const { actions, user } = useApp();
  const editing = Boolean(project);
  const [form, setForm] = useState({
    name: project?.name || "",
    course: project?.course || "",
    description: project?.description || "",
    deadline: project?.deadline || addDays(todayStr(), 14),
    template: ""
  });
  const [busy, wrap] = useBusy();
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  const drafts = useMemo(() => (form.template ? draftTasksFromTemplate(form.template, [user.id], form.deadline) : []),
    [form.template, form.deadline, user.id]);

  return (
    <Modal title={editing ? "Sửa thông tin nhóm" : "Tạo nhóm mới"} onClose={onClose}>
      <form onSubmit={wrap(async () => {
        const input = { name: form.name.trim(), course: form.course.trim(), description: form.description.trim(), deadline: form.deadline };
        if (editing) {
          await actions.updateProject(project, input, "đã cập nhật thông tin nhóm");
          onClose();
        } else {
          const id = await actions.createProject(input, drafts);
          onClose();
          navigate(`/projects/${id}?tab=settings`);
        }
      })}>
        <div className="form-grid">
          <Field label="Tên nhóm" htmlFor="pj-name" full>
            <input id="pj-name" required autoFocus value={form.name} onChange={set("name")} placeholder="Ví dụ: Nhóm Marketing 02" />
          </Field>
          <Field label="Môn học / học phần" htmlFor="pj-course">
            <input id="pj-course" value={form.course} onChange={set("course")} placeholder="Ví dụ: Marketing căn bản" />
          </Field>
          <Field label="Deadline chung" htmlFor="pj-deadline">
            <input id="pj-deadline" type="date" required value={form.deadline} onChange={set("deadline")} />
          </Field>
          <Field label="Mô tả bài / dự án" htmlFor="pj-desc" full>
            <textarea id="pj-desc" value={form.description} onChange={set("description")} placeholder="Đề bài, yêu cầu chính của giảng viên..." />
          </Field>
          {!editing && (
            <Field label="Mẫu công việc" htmlFor="pj-template" full
              hint={drafts.length ? `Sẽ tạo sẵn ${drafts.length} việc, chia đều tới deadline, có mốc nháp. Ban đầu giao cho bạn – mời thành viên rồi giao lại.` : "Có thể tự thêm việc sau."}>
              <select id="pj-template" value={form.template} onChange={set("template")}>
                <option value="">Không dùng mẫu</option>
                {Object.keys(TEMPLATES).map(k => <option key={k} value={k}>{k}</option>)}
              </select>
            </Field>
          )}
        </div>
        {drafts.length > 0 && (
          <ul className="draft-list">
            {drafts.map(d => <li key={d.key}><span>{d.title}</span><span>{formatDate(d.dueDate)}</span></li>)}
          </ul>
        )}
        <Actions onCancel={onClose} submitLabel={editing ? "Lưu" : "Tạo nhóm"} busy={busy} />
      </form>
    </Modal>
  );
}

// ---------- Giao việc / sửa việc ----------
function TaskFormModal({ onClose, project, task }) {
  const { actions, tasksByProject } = useApp();
  const editing = Boolean(task);
  const people = workers(project);
  const others = (tasksByProject[project.id] || []).filter(t => t.id !== task?.id);
  const defaultDue = addDays(todayStr(), 3);
  const [form, setForm] = useState({
    title: task?.title || "",
    assigneeId: task?.assigneeId ?? (people.find(p => p.role === "member")?.id || people[0]?.id || ""),
    dueDate: task?.dueDate || defaultDue,
    checkpointDate: task?.checkpointDate ?? midpoint(todayStr(), defaultDue),
    priority: task?.priority || "medium",
    expectedOutput: task?.expectedOutput || "",
    description: task?.description || "",
    link: task?.link || "",
    dependsOn: task?.dependsOn || []
  });
  const [error, setError] = useState("");
  const [busy, wrap] = useBusy();
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  const toggleDep = id => setForm(f => ({ ...f, dependsOn: f.dependsOn.includes(id) ? f.dependsOn.filter(x => x !== id) : [...f.dependsOn, id] }));
  const afterDeadline = project.deadline && daysBetween(project.deadline, form.dueDate) > 0;

  return (
    <Modal title={editing ? "Sửa công việc" : "Giao việc cho thành viên"} onClose={onClose} wide>
      <form onSubmit={wrap(async () => {
        setError("");
        if (form.checkpointDate && form.checkpointDate > form.dueDate) {
          setError("Mốc bàn giao nháp phải trước hoặc bằng hạn hoàn thành.");
          throw new Error("invalid");
        }
        if (form.link && !isValidUrl(form.link)) {
          setError("Link tài liệu không hợp lệ.");
          throw new Error("invalid");
        }
        const payload = { ...form, title: form.title.trim(), expectedOutput: form.expectedOutput.trim(), description: form.description.trim(), link: normalizeUrl(form.link) };
        if (editing) {
          const changes = [];
          if (task.assigneeId !== payload.assigneeId) changes.push(`giao lại cho ${memberName(project, payload.assigneeId)}`);
          if (task.dueDate !== payload.dueDate) changes.push(`đổi hạn sang ${formatDate(payload.dueDate)}`);
          await actions.updateTask(project, task, payload, `đã sửa "${payload.title}"${changes.length ? ` (${changes.join(", ")})` : ""}`);
        } else {
          await actions.createTask(project, payload);
        }
        onClose();
      })}>
        <div className="form-grid">
          <Field label="Tên công việc" htmlFor="tk-title" full>
            <input id="tk-title" required autoFocus value={form.title} onChange={set("title")} placeholder="Ví dụ: Viết phần phân tích đối thủ" />
          </Field>
          <Field label="Đầu ra cần bàn giao" htmlFor="tk-output" full hint="Nói rõ kết quả cụ thể để dễ duyệt, VD: “Mục 3 trong Google Docs, ≥ 2 trang”.">
            <input id="tk-output" value={form.expectedOutput} onChange={set("expectedOutput")} placeholder="Ví dụ: Bảng so sánh 3 đối thủ trên Google Sheets" />
          </Field>
          <Field label="Ai thực hiện?" htmlFor="tk-assignee">
            <select id="tk-assignee" value={form.assigneeId} onChange={set("assigneeId")}>
              <option value="">— Chưa giao —</option>
              {people.map(p => <option key={p.id} value={p.id}>{p.name}{p.role === "leader" ? " (nhóm trưởng)" : ""}</option>)}
              <option value={ALL}>Cả nhóm</option>
            </select>
          </Field>
          <Field label="Mức độ ưu tiên" htmlFor="tk-priority">
            <select id="tk-priority" value={form.priority} onChange={set("priority")}>
              {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="Mốc bàn giao nháp" htmlFor="tk-checkpoint" hint="Nộp bản nháp trước để phát hiện trễ sớm.">
            <input id="tk-checkpoint" type="date" value={form.checkpointDate} onChange={set("checkpointDate")} />
          </Field>
          <Field label="Hạn hoàn thành" htmlFor="tk-due" hint={afterDeadline ? `⚠ Sau deadline chung (${formatDate(project.deadline)})` : ""}>
            <input id="tk-due" type="date" required value={form.dueDate} onChange={set("dueDate")} />
          </Field>
          <Field label="Link tài liệu liên quan" htmlFor="tk-link" full>
            <input id="tk-link" value={form.link} onChange={set("link")} placeholder="https://docs.google.com/..." />
          </Field>
          <Field label="Mô tả / hướng dẫn" htmlFor="tk-desc" full>
            <textarea id="tk-desc" value={form.description} onChange={set("description")} placeholder="Yêu cầu chi tiết, lưu ý..." />
          </Field>
          {others.length > 0 && (
            <Field label="Cần chờ việc nào xong trước? (phụ thuộc)" full>
              <div className="dep-list">
                {others.map(o => (
                  <label key={o.id} className="dep-item">
                    <input type="checkbox" checked={form.dependsOn.includes(o.id)} onChange={() => toggleDep(o.id)} />
                    <span>{o.title}</span>
                    <small>{memberName(project, o.assigneeId)} · {STATUS[o.status]?.label}</small>
                  </label>
                ))}
              </div>
            </Field>
          )}
        </div>
        {error && <div className="form-error">{error}</div>}
        <Actions onCancel={onClose} submitLabel={editing ? "Lưu thay đổi" : "Giao việc"} busy={busy} />
      </form>
    </Modal>
  );
}

function TaskDetailModal({ onClose, projectId, taskId }) {
  const { projects, tasksByProject } = useApp();
  const project = projects.find(p => p.id === projectId);
  const task = (tasksByProject[projectId] || []).find(t => t.id === taskId);
  if (!project || !task) {
    return <Modal title="Công việc" onClose={onClose}><div className="empty">Công việc không còn tồn tại.</div></Modal>;
  }
  return (
    <Modal title={task.title} onClose={onClose} wide>
      <TaskDetail project={project} task={task} onClose={onClose} />
    </Modal>
  );
}

const MODALS = {
  deadline: DeadlineModal,
  join: JoinModal,
  project: ProjectModal,
  taskForm: TaskFormModal,
  taskDetail: TaskDetailModal
};

export default function ModalHost() {
  const { modal, closeModal } = useApp();
  if (!modal) return null;
  const Component = MODALS[modal.type];
  return Component ? <Component key={modal.type + JSON.stringify(Object.keys(modal.props))} {...modal.props} onClose={closeModal} /> : null;
}
