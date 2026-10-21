import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card, Empty, Progress, Tabs, StatusBadge, Avatar, ExternalLink, Field } from "../components/ui.jsx";
import { RiskCard, Contribution, printContribution } from "../components/Shared.jsx";
import { HandoffTimeline } from "../components/TaskDetail.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { formatDate, formatShort, formatDateTime, dueLabel, daysUntil } from "../lib/date.js";
import { isDone, isOverdue, memberName, roleOf, workers, lastHandoff } from "../lib/task.js";
import { HEALTH_LABEL } from "../lib/risk.js";
import { STATUS, PRIORITY, ROLE, MATERIAL_CATEGORIES } from "../lib/constants.js";
import { copyText, uid, normalizeUrl, isValidUrl, linkKind, nowIso } from "../lib/utils.js";
import { RescueRoom, ForecastStrip, GanttChart, WorkloadHeatmap } from "../components/Rescue.jsx";

// ================= Tổng quan =================
function Overview({ project, tasks, role }) {
  const { analysis, forecasts, actions, openModal, notify } = useApp();
  const a = analysis[project.id];
  const fc = forecasts[project.id];
  const done = tasks.filter(isDone).length;
  const progress = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const health = HEALTH_LABEL[a.status];
  const upcoming = tasks.filter(t => !isDone(t)).slice(0, 5);
  const [finalUrl, setFinalUrl] = useState(project.finalSubmission?.url || "");
  const isLeader = role === "leader";

  const saveFinal = async () => {
    if (finalUrl && !isValidUrl(finalUrl)) return notify("Link bài nộp không hợp lệ.", "error");
    const finalSubmission = finalUrl ? { url: normalizeUrl(finalUrl), at: nowIso() } : null;
    await actions.updateProject(project, { finalSubmission }, finalUrl ? "đã cập nhật bài nộp cuối cùng" : "đã xoá link bài nộp", finalUrl ? "Đã lưu bài nộp cuối cùng" : "Đã xoá link bài nộp");
  };

  return (
    <>
      {fc?.finish && (
        <Card style={{ marginBottom: 18 }} title="Dự báo về đích"
          actions={role !== "teacher" && <button className={`btn btn-small ${fc.onTrack ? "btn-soft" : "btn-primary"}`} onClick={() => navigate(`/projects/${project.id}?tab=rescue`)}>{fc.onTrack ? "Xem chi tiết" : "⚡ Mở phòng cứu hộ"}</button>}>
          <ForecastStrip project={project} forecast={fc} />
        </Card>
      )}
      <Card style={{ marginBottom: 18 }}>
        <div className="mini-stats">
          <div className="mini-stat"><div className="mini-stat-label">Tiến độ (đã duyệt)</div><div className="mini-stat-value">{progress}%</div></div>
          <div className="mini-stat"><div className="mini-stat-label">Sức khỏe tiến độ</div><div className="mini-stat-value" style={{ color: a.status === "danger" ? "var(--red)" : a.status === "warning" ? "var(--yellow)" : "var(--green)" }}>{a.health}/100</div></div>
          <div className="mini-stat"><div className="mini-stat-label">Chờ duyệt</div><div className="mini-stat-value">{a.reviewQueue.length}</div></div>
          <div className="mini-stat"><div className="mini-stat-label">Quá hạn</div><div className="mini-stat-value" style={{ color: tasks.some(t => isOverdue(t)) ? "var(--red)" : "var(--green)" }}>{tasks.filter(t => isOverdue(t)).length}</div></div>
        </div>
        <div className="group-progress-line"><span>Deadline chung: {formatDate(project.deadline)} ({dueLabel(project.deadline)})</span><strong>{done}/{tasks.length} việc</strong></div>
        <Progress value={progress} />
      </Card>

      <div className="content-grid">
        <Card title={<>Tình trạng <span className={`badge ${health.badge}`} style={{ marginLeft: 6, verticalAlign: "middle" }}>{health.text}</span></>}
          description={a.risks.length ? "Các vấn đề UniPlan phát hiện tự động." : "Không phát hiện nguy cơ trễ."}
          actions={role !== "teacher" && a.risks.length > 0 && <button className="btn btn-soft btn-small" onClick={() => navigate(`/projects/${project.id}?tab=rescue`)}>Xử lý</button>}>
          <div className="risk-list">
            {a.risks.length ? a.risks.slice(0, 4).map(r => <RiskCard key={r.id} project={project} risk={r} compact />) : <Empty>Nhóm đang đúng tiến độ.</Empty>}
          </div>
        </Card>

        <Card title="Sắp đến hạn" description="Các việc chưa hoàn thành gần nhất.">
          <div className="task-list">
            {upcoming.length ? upcoming.map(t => (
              <div key={t.id} className="task-item clickable" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>
                <span className={`task-dot ${t.status}`} />
                <div className="task-body">
                  <div className="task-name">{t.title}</div>
                  <div className="task-meta"><span>{memberName(project, t.assigneeId)}</span><span>{dueLabel(t.dueDate)}</span></div>
                </div>
                <StatusBadge task={t} />
              </div>
            )) : <Empty>Tất cả công việc đã hoàn thành 🎉</Empty>}
          </div>
        </Card>
      </div>

      <Card title="Bài nộp cuối cùng" description="Link bài hoàn chỉnh để cả nhóm và giảng viên cùng theo dõi.">
        <div className="submit-box">
          <div className="submit-status">
            <span>Trạng thái</span>
            {project.finalSubmission?.url
              ? <span className="badge badge-green">Đã nộp · {formatDateTime(project.finalSubmission.at)}</span>
              : <span className="badge badge-gray">Chưa nộp</span>}
          </div>
          {isLeader ? (
            <div className="submit-input">
              <input value={finalUrl} onChange={e => setFinalUrl(e.target.value)} placeholder="Dán link bài nộp cuối cùng..." aria-label="Link bài nộp cuối" />
              <button className="btn btn-primary btn-small" onClick={saveFinal}>Lưu</button>
            </div>
          ) : !project.finalSubmission?.url && <small className="muted">Nhóm trưởng sẽ cập nhật link khi nộp bài.</small>}
          {project.finalSubmission?.url && <div style={{ marginTop: 10 }}><ExternalLink href={project.finalSubmission.url} className="resource-link"><span>↗ Mở bài nộp</span></ExternalLink></div>}
        </div>
      </Card>
    </>
  );
}

// ================= Bảng công việc =================
const TASK_FILTERS = [
  ["all", "Tất cả", () => true],
  ["open", "Chưa xong", t => !isDone(t)],
  ["submitted", "Chờ duyệt", t => t.status === "submitted"],
  ["help", "Cần hỗ trợ", t => t.status === "help"],
  ["overdue", "Quá hạn", t => isOverdue(t) && t.status !== "submitted"],
  ["done", "Đã duyệt", isDone]
];
const BOARD = ["todo", "doing", "help", "submitted", "changes", "approved"];

function TasksTab({ project, tasks, role }) {
  const { openModal, user } = useApp();
  const [filter, setFilter] = useState("all");
  const [member, setMember] = useState("");
  const [view, setView] = useState("table");
  const fn = TASK_FILTERS.find(f => f[0] === filter)[2];
  const list = tasks.filter(fn).filter(t => !member || t.assigneeId === member || (member === "me" && (t.assigneeId === user.id || t.assigneeId === "all")));
  const open = t => openModal("taskDetail", { projectId: project.id, taskId: t.id });

  return (
    <Card title="Bảng công việc" description="Mỗi việc có người phụ trách, mốc nháp, hạn chót và đầu ra cần bàn giao. Bấm vào việc để thao tác."
      actions={<>
        <div className="seg">
          <button className={view === "table" ? "active" : ""} onClick={() => setView("table")}>Bảng</button>
          <button className={view === "board" ? "active" : ""} onClick={() => setView("board")}>Kanban</button>
        </div>
        {role === "leader" && <button className="btn btn-primary" onClick={() => openModal("taskForm", { project })}>+ Giao việc</button>}
      </>}>
      <div className="filter-row">
        {TASK_FILTERS.map(([id, label, f]) => (
          <button key={id} className={`filter-btn ${filter === id ? "active" : ""}`} onClick={() => setFilter(id)}>{label} <span className="filter-count">{tasks.filter(f).length}</span></button>
        ))}
        <select className="filter-select" value={member} onChange={e => setMember(e.target.value)} aria-label="Lọc theo thành viên">
          <option value="">Mọi thành viên</option>
          {role !== "teacher" && <option value="me">Việc của tôi</option>}
          {workers(project).map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
          <option value="all">Cả nhóm</option>
        </select>
      </div>

      {view === "table" ? (
        <div className="table-wrapper">
          <table className="task-table">
            <thead><tr><th style={{ width: "30%" }}>Công việc</th><th>Ai thực hiện?</th><th>Mốc nháp</th><th>Hạn</th><th>Ưu tiên</th><th>Trạng thái</th><th>Bàn giao</th></tr></thead>
            <tbody>
              {list.length ? list.map(t => {
                const h = lastHandoff(t);
                const d = daysUntil(t.dueDate);
                return (
                  <tr key={t.id} className="clickable" onClick={() => open(t)}>
                    <td><div className="cell-title">{t.title}</div>{t.expectedOutput && <div className="cell-sub">→ {t.expectedOutput}</div>}</td>
                    <td><span className="cell-person"><Avatar name={memberName(project, t.assigneeId)} id={t.assigneeId} size={24} />{memberName(project, t.assigneeId)}</span></td>
                    <td>{t.checkpointDate ? formatShort(t.checkpointDate) : "—"}</td>
                    <td><div>{formatShort(t.dueDate)}</div>{!isDone(t) && <div className="cell-sub" style={{ color: d < 0 ? "var(--red)" : undefined }}>{dueLabel(t.dueDate)}</div>}</td>
                    <td><span className={`badge ${PRIORITY[t.priority]?.badge}`}>{PRIORITY[t.priority]?.label}</span></td>
                    <td><StatusBadge task={t} /></td>
                    <td onClick={e => e.stopPropagation()}>{h ? <ExternalLink href={h.url}>Mở link</ExternalLink> : <span className="muted">Chưa có</span>}</td>
                  </tr>
                );
              }) : <tr><td colSpan="7"><Empty>Không có công việc phù hợp.</Empty></td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="board">
          {BOARD.map(s => {
            const col = list.filter(t => t.status === s);
            return (
              <div key={s} className="board-col">
                <div className="board-head"><span className={`badge ${STATUS[s].badge}`}>{STATUS[s].label}</span><span className="muted">{col.length}</span></div>
                {col.map(t => (
                  <div key={t.id} className={`board-card ${isOverdue(t) && s !== "submitted" ? "late" : ""}`} onClick={() => open(t)}>
                    <div className="board-title">{t.title}</div>
                    <div className="board-meta"><Avatar name={memberName(project, t.assigneeId)} id={t.assigneeId} size={20} />{memberName(project, t.assigneeId)} · {dueLabel(t.dueDate)}</div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

// ================= Workspace tài liệu =================
function Workspace({ project, tasks, role }) {
  const { actions, user } = useApp();
  const [form, setForm] = useState({ name: "", url: "", category: MATERIAL_CATEGORIES[0] });
  const [error, setError] = useState("");
  const canEdit = role === "leader" || role === "member";
  const materials = project.materials || [];
  const outputs = tasks.filter(t => lastHandoff(t)).map(t => ({ task: t, h: lastHandoff(t) })).sort((a, b) => (a.h.at < b.h.at ? 1 : -1));

  const add = async e => {
    e.preventDefault();
    setError("");
    if (!isValidUrl(form.url)) return setError("Link không hợp lệ.");
    const item = { id: uid("m"), name: form.name.trim() || linkKind(form.url), url: normalizeUrl(form.url), category: form.category, addedBy: user.id, addedAt: nowIso() };
    await actions.updateProject(project, { materials: [...materials, item] }, `đã thêm tài liệu "${item.name}"`, "Đã thêm tài liệu");
    setForm(f => ({ ...f, name: "", url: "" }));
  };
  const remove = m => {
    if (!window.confirm(`Xoá "${m.name}" khỏi kho tài liệu?`)) return;
    actions.updateProject(project, { materials: materials.filter(x => x.id !== m.id) }, `đã xoá tài liệu "${m.name}"`, "Đã xoá tài liệu");
  };

  const groups = MATERIAL_CATEGORIES.map(c => [c, materials.filter(m => (m.category || "Khác") === c)]).filter(([, l]) => l.length);

  return (
    <div className="resource-grid" style={{ marginTop: 0 }}>
      <div className="resource-card card">
        <h3 className="resource-title">Kho tài liệu dự án</h3>
        <p className="resource-description">Đề bài, Google Docs/Drive, Canva, tài liệu tham khảo – tất cả ở một chỗ, không trôi trong Zalo.</p>
        {groups.length ? groups.map(([cat, list]) => (
          <div key={cat} style={{ marginBottom: 12 }}>
            <div className="dep-label">{cat}</div>
            <div className="link-list">
              {list.map(m => (
                <div key={m.id} className="resource-link">
                  <a href={m.url} target="_blank" rel="noopener noreferrer"><span>↗ {m.name}</span></a>
                  <span className="resource-meta">{linkKind(m.url)} · {memberName(project, m.addedBy)}</span>
                  {(role === "leader" || m.addedBy === user.id) && <button className="icon-mini" onClick={() => remove(m)} title="Xoá">×</button>}
                </div>
              ))}
            </div>
          </div>
        )) : <Empty>Chưa có tài liệu nào.</Empty>}

        {canEdit && (
          <form className="panel" onSubmit={add}>
            <div className="form-grid">
              <Field label="Link" htmlFor="mt-url" full><input id="mt-url" required value={form.url} onChange={e => setForm(f => ({ ...f, url: e.target.value }))} placeholder="https://docs.google.com/..." /></Field>
              <Field label="Tên hiển thị" htmlFor="mt-name"><input id="mt-name" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="Tự đặt theo loại link" /></Field>
              <Field label="Phân loại" htmlFor="mt-cat">
                <select id="mt-cat" value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>{MATERIAL_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
              </Field>
            </div>
            {error && <div className="form-error">{error}</div>}
            <button className="btn btn-soft btn-small">+ Thêm liên kết</button>
          </form>
        )}
      </div>

      <div className="resource-card card">
        <h3 className="resource-title">Kết quả đã bàn giao</h3>
        <p className="resource-description">Bản bàn giao mới nhất của từng công việc – dùng để ghép bài và làm bằng chứng đóng góp.</p>
        <div className="link-list">
          {outputs.length ? outputs.map(({ task, h }) => (
            <div key={task.id} className="resource-link">
              <a href={h.url} target="_blank" rel="noopener noreferrer"><span>↗ {task.title}</span></a>
              <span className="resource-meta">{memberName(project, h.by)} · {formatShort(h.at.slice(0, 10))}</span>
              <StatusBadge task={task} />
            </div>
          )) : <Empty>Chưa có kết quả nào được bàn giao.</Empty>}
        </div>
      </div>
    </div>
  );
}

// ================= Bàn giao & duyệt =================
function Handoffs({ project, tasks, role }) {
  const { openModal } = useApp();
  const queue = tasks.filter(t => t.status === "submitted");
  const withHistory = tasks.filter(t => (t.handoffs || []).length || (t.reviews || []).length)
    .sort((a, b) => ((lastHandoff(a)?.at || "") < (lastHandoff(b)?.at || "") ? 1 : -1));

  return (
    <>
      <Card style={{ marginBottom: 18 }} title={`Chờ duyệt (${queue.length})`}
        description={role === "leader" ? "Kiểm tra link kết quả, sau đó duyệt hoặc yêu cầu sửa kèm nhận xét." : "Các bài đã bàn giao đang chờ nhóm trưởng duyệt."}>
        <div className="task-list">
          {queue.length ? queue.map(t => {
            const h = lastHandoff(t);
            return (
              <div key={t.id} className="task-item">
                <Avatar name={memberName(project, h?.by)} id={h?.by} size={32} />
                <div className="task-body">
                  <div className="task-name">{t.title}</div>
                  <div className="task-meta">
                    <span>{memberName(project, h?.by)} · {formatDateTime(h?.at)}</span>
                    {h?.note && <span>“{h.note}”</span>}
                  </div>
                </div>
                <ExternalLink href={h?.url}>↗ Xem</ExternalLink>
                {role === "leader" && <button className="btn btn-primary btn-small" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>Duyệt</button>}
              </div>
            );
          }) : <Empty>Không có bài nào đang chờ duyệt.</Empty>}
        </div>
      </Card>

      <Card title="Lịch sử bàn giao" description="Mọi lần nộp và duyệt được lưu lại – minh bạch khi đánh giá đóng góp.">
        {withHistory.length ? withHistory.map(t => (
          <div key={t.id} className="history-block">
            <div className="history-head clickable" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>
              <strong>{t.title}</strong><StatusBadge task={t} />
            </div>
            <HandoffTimeline project={project} task={t} />
          </div>
        )) : <Empty>Chưa có lịch sử bàn giao.</Empty>}
      </Card>
    </>
  );
}

// ================= Cứu tiến độ =================
function Rescue({ project, role }) {
  const { analysis } = useApp();
  const a = analysis[project.id];
  const waiting = a.risks.filter(r => r.code === "WAITING_REVIEW");
  return (
    <>
      <Card style={{ marginBottom: 18 }} title="Phòng cứu hộ"
        description={role === "leader"
          ? "Dự báo ngày về đích, điểm nguy cơ của từng việc và kế hoạch cứu 1 chạm."
          : "Việc của bạn ảnh hưởng thế nào tới cả nhóm – cập nhật nhanh để nhóm trưởng kịp xoay xở."}>
        <RescueRoom project={project} />
      </Card>
      {role === "leader" && waiting.length > 0 && (
        <Card title={`Đang chờ bạn duyệt (${waiting.length})`} description="Duyệt sớm để thành viên làm tiếp phần sau.">
          <div className="risk-list">{waiting.map(r => <RiskCard key={r.id} project={project} risk={r} />)}</div>
        </Card>
      )}
    </>
  );
}

// ================= Gantt =================
function GanttTab({ project, tasks }) {
  const { forecasts } = useApp();
  const f = forecasts[project.id];
  return (
    <>
      <Card style={{ marginBottom: 18 }}>
        <ForecastStrip project={project} forecast={f} compact />
      </Card>
      <Card title="Gantt & đường găng"
        description="Thanh màu là lịch UniPlan dự báo (dựa trên giờ còn lại và thứ tự làm của từng người). Đường găng là chuỗi việc quyết định ngày về đích – chậm một việc trên đó là chậm cả nhóm.">
        {tasks.length ? <GanttChart project={project} tasks={tasks} forecast={f} /> : <Empty>Chưa có công việc nào.</Empty>}
      </Card>
      {f.members.length > 0 && (
        <Card style={{ marginTop: 18 }} title="Khối lượng theo người" description="Số giờ mỗi người cần làm mỗi ngày để kịp hạn các việc của mình.">
          <WorkloadHeatmap project={project} forecast={f} days={14} />
        </Card>
      )}
    </>
  );
}

// ================= Hoạt động =================
function Activity({ project }) {
  const { backend } = useApp();
  const [items, setItems] = useState(null);
  useEffect(() => backend.watchActivity(project.id, setItems, () => setItems([])), [backend, project.id]);
  if (!items) return <Card><Empty>Đang tải...</Empty></Card>;
  return (
    <Card title="Hoạt động gần đây" description="Nhật ký giao việc, bàn giao, duyệt và thay đổi trong nhóm.">
      {items.length ? (
        <ul className="activity">
          {items.map(i => (
            <li key={i.id}><Avatar name={i.byName} id={i.by} size={26} /><span><b>{i.byName}</b> {i.text}</span><time>{formatDateTime(i.at)}</time></li>
          ))}
        </ul>
      ) : <Empty>Chưa có hoạt động.</Empty>}
    </Card>
  );
}

// ================= Cài đặt & thành viên =================
function Settings({ project, role }) {
  const { actions, user, notify, openModal } = useApp();
  const isLeader = role === "leader";
  const people = Object.entries(project.members || {}).map(([id, m]) => ({ id, ...m }));

  const copy = async (text, label) => {
    const ok = await copyText(text);
    notify(ok ? `Đã sao chép ${label}` : "Không sao chép được", ok ? "success" : "error");
  };
  const inviteMessage = code => `Mời bạn vào nhóm "${project.name}" trên UniPlan.\n1. Mở ${window.location.origin}\n2. Đăng nhập → bấm "Nhập mã nhóm"\n3. Nhập mã: ${code}`;

  return (
    <>
      {isLeader && (
        <div className="resource-grid" style={{ marginTop: 0, marginBottom: 18 }}>
          {[["member", "Mã mời thành viên", project.inviteCode, "Gửi cho bạn cùng nhóm qua Zalo."], ["teacher", "Mã dành cho giảng viên", project.teacherCode, "Giảng viên chỉ xem được tiến độ, không chỉnh sửa."]].map(([kind, label, code, hint]) => (
            <div key={kind} className="card">
              <h3 className="resource-title">{label}</h3>
              <p className="resource-description">{hint}</p>
              <div className="code-box">{code}</div>
              <div className="detail-actions" style={{ marginTop: 12 }}>
                <button className="btn btn-primary btn-small" onClick={() => copy(inviteMessage(code), "lời mời")}>Sao chép lời mời</button>
                <button className="btn btn-outline btn-small" onClick={() => copy(code, "mã")}>Chỉ sao chép mã</button>
                <button className="btn btn-outline btn-small" onClick={() => { if (window.confirm("Tạo mã mới? Mã cũ sẽ không dùng được nữa.")) actions.regenerateCode(project, kind); }}>Đổi mã</button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Card style={{ marginBottom: 18 }} title={`Thành viên (${people.length})`}
        actions={isLeader && <button className="btn btn-outline btn-small" onClick={() => openModal("project", { project })}>✎ Sửa thông tin nhóm</button>}>
        {people.map(p => (
          <div key={p.id} className="member-row">
            <Avatar name={p.name} id={p.id} size={34} />
            <div className="member-info"><strong>{p.name}{p.id === user.id ? " (bạn)" : ""}</strong><span>{p.email}</span></div>
            <span className={`badge ${p.role === "leader" ? "badge-purple" : p.role === "teacher" ? "badge-blue" : "badge-gray"}`}>{ROLE[p.role]}</span>
            {isLeader && p.id !== user.id && (
              <span className="member-actions">
                {p.role === "member" && <button className="btn btn-outline btn-small" onClick={() => { if (window.confirm(`Chuyển quyền nhóm trưởng cho ${p.name}? Bạn sẽ trở thành thành viên.`)) actions.transferLeader(project, p.id); }}>Trao quyền NT</button>}
                <button className="btn btn-danger btn-small" onClick={() => { if (window.confirm(`Xoá ${p.name} khỏi nhóm? Các việc của họ sẽ cần giao lại.`)) actions.removeMember(project, p.id); }}>Xoá</button>
              </span>
            )}
          </div>
        ))}
      </Card>

      <Card title="Vùng nguy hiểm">
        {isLeader ? (
          <button className="btn btn-danger" onClick={() => {
            if (window.prompt(`Nhập tên nhóm "${project.name}" để xác nhận xoá vĩnh viễn:`) === project.name) {
              actions.deleteProject(project).then(() => navigate("/projects"));
            }
          }}>Xoá nhóm vĩnh viễn</button>
        ) : (
          <button className="btn btn-danger" onClick={() => {
            if (window.confirm(`Rời khỏi "${project.name}"?`)) actions.leaveProject(project).then(() => navigate("/projects"));
          }}>Rời nhóm</button>
        )}
      </Card>
    </>
  );
}

// ================= Trang chi tiết =================
export default function ProjectDetail({ id }) {
  const { projects, tasksByProject, analysis, forecasts, user, openModal, projectsLoaded, notify } = useApp();
  const { query } = useRoute();
  const project = projects.find(p => p.id === id);
  const tasks = useMemo(() => tasksByProject[id] || [], [tasksByProject, id]);
  const role = project ? roleOf(project, user.id) : null;

  useEffect(() => {
    if (project && query.task) {
      openModal("taskDetail", { projectId: id, taskId: query.task });
      navigate(`/projects/${id}?tab=${query.tab || "overview"}`, { replace: true });
    }
  }, [project, query.task]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!project) {
    return <Card><Empty action={<button className="btn btn-soft btn-small" onClick={() => navigate("/projects")}>← Về danh sách nhóm</button>}>
      {projectsLoaded ? "Không tìm thấy nhóm, hoặc bạn không còn là thành viên." : "Đang tải..."}
    </Empty></Card>;
  }

  const a = analysis[id];
  const fc = forecasts[id];
  const tabs = [
    { id: "overview", label: "Tổng quan" },
    { id: "tasks", label: "Công việc", count: tasks.filter(t => !isDone(t)).length },
    { id: "gantt", label: "Gantt" },
    { id: "workspace", label: "Tài liệu", count: (project.materials || []).length },
    { id: "handoffs", label: "Bàn giao", count: a.reviewQueue.length, tone: "blue" },
    role !== "teacher" && { id: "rescue", label: "Cứu tiến độ", count: role === "leader" ? fc.lateCount : 0, tone: "red" },
    { id: "contribution", label: "Đóng góp" },
    { id: "activity", label: "Hoạt động" },
    role !== "teacher" && { id: "settings", label: role === "leader" ? "Cài đặt & mời" : "Thành viên" }
  ].filter(Boolean);
  const tab = tabs.some(t => t.id === query.tab) ? query.tab : "overview";

  return (
    <>
      <button className="back-link" onClick={() => navigate("/projects")}>← Các nhóm</button>
      <div className="detail-heading">
        <div style={{ minWidth: 0 }}>
          <h2 className="detail-title">{project.name}</h2>
          <div className="detail-subtitle">{project.course && <>{project.course} · </>}{project.description || "Chưa có mô tả"} · Bạn là <b>{ROLE[role]}</b></div>
        </div>
        <div className="detail-actions">
          <button className="btn btn-outline" onClick={() => { if (!printContribution(project, tasks)) notify("Trình duyệt chặn cửa sổ in.", "error"); }}>In bảng đóng góp</button>
          {role === "leader" && <button className="btn btn-outline" onClick={() => navigate(`/projects/${id}?tab=settings`, { replace: true })}>Mời thành viên</button>}
          {role === "leader" && <button className="btn btn-primary" onClick={() => openModal("taskForm", { project })}>+ Giao việc</button>}
        </div>
      </div>

      <Tabs tabs={tabs} active={tab} onChange={t => navigate(`/projects/${id}?tab=${t}`, { replace: true })} />

      <div className="tab-panel">
        {tab === "overview" && <Overview project={project} tasks={tasks} role={role} />}
        {tab === "tasks" && <TasksTab project={project} tasks={tasks} role={role} />}
        {tab === "gantt" && <GanttTab project={project} tasks={tasks} />}
        {tab === "workspace" && <Workspace project={project} tasks={tasks} role={role} />}
        {tab === "handoffs" && <Handoffs project={project} tasks={tasks} role={role} />}
        {tab === "rescue" && <Rescue project={project} role={role} />}
        {tab === "contribution" && <Card title="Đóng góp của từng thành viên"><Contribution project={project} readOnly={role === "teacher"} /></Card>}
        {tab === "activity" && <Activity project={project} />}
        {tab === "settings" && <Settings project={project} role={role} />}
      </div>
    </>
  );
}
