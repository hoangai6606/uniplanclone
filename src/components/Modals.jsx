import { useEffect, useMemo, useState } from "react";
import { SETUP_KINDS } from "../lib/setupCheck.js";
import { track as jt } from "../lib/tracker.js";
import { useApp } from "../context/AppContext.jsx";
import { Modal, Field } from "./ui.jsx";
import { addDays, todayStr, midpoint, formatDate, daysBetween } from "../lib/date.js";
import { TEMPLATES, draftTasksFromTemplate } from "../lib/templates.js";
import { workers, memberName, ALL } from "../lib/task.js";
import { PRIORITY, STATUS } from "../lib/constants.js";
import { normalizeUrl, isValidUrl } from "../lib/utils.js";
import { navigate } from "../lib/router.js";
import TaskDetail from "./TaskDetail.jsx";
import { previewAssignment, safeDeadlineOf, DEFAULT_BUFFER_DAYS } from "../lib/forecast.js";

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
        navigate(res.pending ? "/projects" : `/projects/${res.projectId}`);
      })}>
        <Field label="Mã mời (6 ký tự)" htmlFor="join-code" hint="Nhóm trưởng lấy mã trong tab Thành viên của nhóm. Sau khi nhập mã, bạn chờ nhóm trưởng đồng ý mới xem được nhóm.">
          <input id="join-code" required autoFocus value={code} maxLength={12} className="code-input"
            onChange={e => setCode(e.target.value.toUpperCase().replace(/\s/g, ""))} placeholder="VD: MKT001" />
        </Field>
        <Actions onCancel={onClose} submitLabel="Gửi yêu cầu tham gia" busy={busy} />
      </form>
    </Modal>
  );
}

// ---------- Tạo / sửa nhóm ----------
// Phản hồi #2: tạo nhóm nhanh 3 bước – chọn loại công việc → hạn → xem trước việc mẫu. Sửa nhóm vẫn dùng biểu mẫu đầy đủ.
function ProjectModal({ onClose, project, kind }) {
  if (project) return <ProjectEditModal onClose={onClose} project={project} />;
  return <ProjectSetupWizard onClose={onClose} kind={kind} />;
}
function ProjectSetupWizard({ onClose, kind }) {
  const { actions, user } = useApp();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ name: "", kind: SETUP_KINDS.some(k => k[1] === kind) ? kind : SETUP_KINDS[0][1], course: "", description: "", deadline: addDays(todayStr(), 21), bufferDays: DEFAULT_BUFFER_DAYS });
  const [busy, wrap] = useBusy();
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  const safe = addDays(form.deadline, -(Number(form.bufferDays) || 0));
  const drafts = useMemo(() => (form.kind ? draftTasksFromTemplate(form.kind, [user.id], safe) : []), [form.kind, safe, user.id]);
  useEffect(() => { jt("setup_step", { meta: String(step) }); }, [step]);
  const next = e => { e.preventDefault(); if (step === 1 && !form.name.trim()) return; setStep(step + 1); };
  const create = wrap(async () => {
    const input = { name: form.name.trim(), course: form.course.trim(), description: form.description.trim(), deadline: form.deadline, bufferDays: Math.max(0, Number(form.bufferDays) || 0) };
    const id = await actions.createProject(input, drafts);
    jt("setup_step", { meta: "done" });
    onClose();
    navigate(`/projects/${id}?tab=settings`);
  });
  return (
    <Modal title="Tạo nhóm mới" onClose={onClose}>
      <div className="wz-head"><span>Bước {step}/3</span><i><em style={{ width: `${(step / 3) * 100}%` }} /></i></div>
      <form onSubmit={step < 3 ? next : create}>
        {step === 1 && (
          <>
            <h4 className="wz-t">Đặt tên và chọn loại công việc</h4>
            <input className="wz-name" required autoFocus value={form.name} onChange={set("name")} placeholder="Ví dụ: Tiểu luận Marketing số" aria-label="Tên nhóm" />
            <div className="wz-kinds">{SETUP_KINDS.map(([label, kind, hint]) => (
              <label key={label} className={form.kind === kind ? "on" : ""}><input type="radio" name="kind" checked={form.kind === kind} onChange={() => setForm(f => ({ ...f, kind }))} /><span><b>{label}</b><small>{hint}</small></span></label>
            ))}</div>
          </>
        )}
        {step === 2 && (
          <>
            <h4 className="wz-t">Khi nào nhóm phải nộp?</h4>
            <div className="form-grid">
              <Field label="Deadline chung (ngày nộp bài)" htmlFor="wz-deadline"><input id="wz-deadline" type="date" required min={todayStr()} value={form.deadline} onChange={set("deadline")} /></Field>
              <Field label="Dành thời gian kiểm tra trước khi nộp" htmlFor="wz-buffer"><select id="wz-buffer" value={form.bufferDays} onChange={set("bufferDays")}>{[0, 1, 2, 3, 5, 7].map(n => <option key={n} value={n}>{n === 0 ? "Không dành" : `${n} ngày`}</option>)}</select></Field>
              <Field label="Môn học (không bắt buộc)" htmlFor="wz-course" full><input id="wz-course" value={form.course} onChange={set("course")} placeholder="Ví dụ: Marketing số" /></Field>
            </div>
            <p className="wz-ex">Ví dụ: deadline <b>{formatDate(form.deadline)}</b>, dành {Number(form.bufferDays) || 0} ngày → mọi việc nên xong trước <b>{formatDate(safe)}</b>. Những ngày còn lại để ghép bài, đọc lại, sửa lỗi. Chưa chắc thì cứ để 2 ngày – sửa được sau.</p>
          </>
        )}
        {step === 3 && (
          <>
            <h4 className="wz-t">{drafts.length ? `Xem trước ${drafts.length} việc mẫu` : "Nhóm trống"}</h4>
            {drafts.length ? (
              <>
                <ul className="draft-list">{drafts.map((d, i) => <li key={d.key}><span>{i + 1}. {d.title}{i > 0 && <small> · chờ việc {i}</small>}</span><span>{formatDate(d.dueDate)}</span></li>)}</ul>
                <p className="wz-ex">Các việc nối tiếp nhau (việc sau chờ kết quả việc trước) và chia đều tới {formatDate(safe)}. Ban đầu đều giao cho bạn – mời thành viên rồi giao lại. Sau khi tạo, ONTA sẽ kiểm tra kế hoạch và nhắc nếu có chỗ chưa hợp lý; bạn tự quyết định sửa hay giữ.</p>
              </>
            ) : <p className="wz-ex">Không tạo việc mẫu. Sau khi tạo nhóm, mời thành viên rồi thêm việc ở tab Công việc.</p>}
          </>
        )}
        <div className="wz-actions">
          {step > 1 ? <button type="button" className="btn btn-outline" onClick={() => setStep(step - 1)}>Quay lại</button> : <button type="button" className="btn btn-outline" onClick={onClose}>Huỷ</button>}
          <button className="btn btn-primary" disabled={busy || (step === 1 && !form.name.trim())}>{step < 3 ? "Tiếp tục" : busy ? "Đang tạo…" : "Tạo nhóm"}</button>
        </div>
      </form>
    </Modal>
  );
}

function ProjectEditModal({ onClose, project }) {
  const { actions, user } = useApp();
  const editing = Boolean(project);
  const [form, setForm] = useState({
    name: project?.name || "",
    course: project?.course || "",
    description: project?.description || "",
    deadline: project?.deadline || addDays(todayStr(), 14),
    bufferDays: project?.bufferDays ?? DEFAULT_BUFFER_DAYS,
    template: ""
  });
  const [busy, wrap] = useBusy();
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  const drafts = useMemo(() => (form.template ? draftTasksFromTemplate(form.template, [user.id], form.deadline) : []),
    [form.template, form.deadline, user.id]);

  return (
    <Modal title={editing ? "Sửa thông tin nhóm" : "Tạo nhóm mới"} onClose={onClose}>
      <form onSubmit={wrap(async () => {
        const input = { name: form.name.trim(), course: form.course.trim(), description: form.description.trim(), deadline: form.deadline, bufferDays: Math.max(0, Number(form.bufferDays) || 0) };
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
          <Field label="Hạn an toàn: xong trước deadline" htmlFor="pj-buffer" hint={`Nhóm nên xong mọi việc trước ${formatDate(addDays(form.deadline, -(Number(form.bufferDays) || 0)))} để còn thời gian ghép bài, sửa lỗi.`}>
            <select id="pj-buffer" value={form.bufferDays} onChange={set("bufferDays")}>{[0, 1, 2, 3, 5, 7].map(n => <option key={n} value={n}>{n === 0 ? "Không đặt" : `${n} ngày`}</option>)}</select>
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
    hours: task?.hours || 4,
    dependsOn: task?.dependsOn || []
  });
  // Dự báo ngay khi đang giao việc: người nhận có kịp không, nhóm có bị lùi ngày về đích không
  const preview = useMemo(() => {
    if (!form.dueDate || !form.assigneeId) return null;
    const all = tasksByProject[project.id] || [];
    const draft = { ...(task || {}), ...form, hours: Number(form.hours) || 4, id: task?.id };
    const main = previewAssignment(project, all, draft);
    let better = null;
    if (main.task && main.task.slack < 0 && form.assigneeId !== ALL) {
      for (const p of people.filter(x => x.id !== form.assigneeId)) {
        const alt = previewAssignment(project, all, { ...draft, assigneeId: p.id });
        if (alt.task && alt.task.slack >= 0 && (!better || alt.task.finish < better.finish)) better = { id: p.id, name: p.name, finish: alt.task.finish };
      }
    }
    return { ...main, better };
  }, [form, project, tasksByProject, task]); // eslint-disable-line react-hooks/exhaustive-deps
  const [error, setError] = useState("");
  const [busy, wrap] = useBusy();
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  const toggleDep = id => setForm(f => ({ ...f, dependsOn: f.dependsOn.includes(id) ? f.dependsOn.filter(x => x !== id) : [...f.dependsOn, id] }));
  const afterDeadline = project.deadline && daysBetween(project.deadline, form.dueDate) > 0;
  const safe = safeDeadlineOf(project);
  const afterSafe = !afterDeadline && safe && safe < project.deadline && form.dueDate > safe;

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
        const payload = { ...form, hours: Number(form.hours) || 4, title: form.title.trim(), expectedOutput: form.expectedOutput.trim(), description: form.description.trim(), link: normalizeUrl(form.link) };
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
        {/* Bắt đầu nhanh: chỉ cần tên việc, đầu ra, người làm, hạn */}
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
          <Field label="Hạn hoàn thành" htmlFor="tk-due" hint={afterDeadline ? `⚠ Sau deadline chung (${formatDate(project.deadline)})` : afterSafe ? `⚠ Sau hạn an toàn của nhóm (${formatDate(safe)}) – sát deadline, khó kịp ghép bài` : ""}>
            <input id="tk-due" type="date" required value={form.dueDate} onChange={set("dueDate")} />
          </Field>
          {preview?.task && (
            <div className={`assign-preview full ${preview.task.slack < 0 ? "bad" : preview.after.slack < preview.before.slack ? "warn" : "ok"}`}>
              <b>⚡ Dự báo trước khi giao</b>
              <span>
                {memberName(project, form.assigneeId)} dự kiến xong việc này <b>{formatDate(preview.task.finish)}</b>
                {preview.task.slack < 0 ? ` – trễ ${-preview.task.slack} ngày so với hạn.` : " – kịp hạn."}
                {preview.after.finish && preview.before.finish && preview.after.finish > preview.before.finish && ` Cả nhóm về đích lùi từ ${formatDate(preview.before.finish)} sang ${formatDate(preview.after.finish)}.`}
              </span>
              {preview.better && (
                <button type="button" className="btn btn-soft btn-small" onClick={() => setForm(f => ({ ...f, assigneeId: preview.better.id }))}>
                  Giao cho {preview.better.name} – xong {formatDate(preview.better.finish)}, kịp hạn
                </button>
              )}
            </div>
          )}
        </div>
        <details className="more-fields" open={editing}>
          <summary>Thêm tuỳ chọn <span>ưu tiên, mốc nháp, số giờ, link, mô tả, việc phải chờ</span></summary>
          <div className="form-grid">
            <Field label="Mức độ ưu tiên" htmlFor="tk-priority">
              <select id="tk-priority" value={form.priority} onChange={set("priority")}>
                {Object.entries(PRIORITY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </Field>
            <Field label="Mốc bàn giao nháp" htmlFor="tk-checkpoint" hint="Nộp bản nháp trước để phát hiện trễ sớm.">
              <input id="tk-checkpoint" type="date" value={form.checkpointDate} onChange={set("checkpointDate")} />
            </Field>
            <Field label="Ước tính số giờ làm" htmlFor="tk-hours" hint="Dùng để dự báo ngày xong. Sinh viên làm ~2 giờ/ngày cho một môn.">
              <input id="tk-hours" type="number" min="1" max="200" value={form.hours} onChange={set("hours")} />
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
        </details>
        {error && <div className="form-error">{error}</div>}
        <Actions onCancel={onClose} submitLabel={editing ? "Lưu thay đổi" : "Giao việc"} busy={busy} />
      </form>
    </Modal>
  );
}

function TaskDetailModal({ onClose, projectId, taskId, checkin, stuck }) {
  const { projects, tasksByProject } = useApp();
  const project = projects.find(p => p.id === projectId);
  const task = (tasksByProject[projectId] || []).find(t => t.id === taskId);
  if (!project || !task) {
    return <Modal title="Công việc" onClose={onClose}><div className="empty">Công việc không còn tồn tại.</div></Modal>;
  }
  return (
    <Modal title={task.title} onClose={onClose} wide>
      <TaskDetail project={project} task={task} onClose={onClose} checkin={checkin} stuck={stuck} />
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
