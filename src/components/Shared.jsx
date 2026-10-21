import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { StatusBadge, AvatarStack, Progress, Avatar, Empty } from "./ui.jsx";
import { formatDate, dueLabel, daysUntil, toDateStr, todayStr, addDays } from "../lib/date.js";
import { isDone, memberName, workers, roleOf } from "../lib/task.js";
import { HEALTH_LABEL, suggestHelper, suggestExtension } from "../lib/risk.js";
import { memberStats } from "../lib/contribution.js";
import { ROLE } from "../lib/constants.js";
import { navigate } from "../lib/router.js";
import { copyText } from "../lib/utils.js";

// ---------- Một dòng công việc (danh sách việc của tôi) ----------
export function TaskRow({ task, showProject = true }) {
  const { actions, openModal } = useApp();
  const done = isDone(task);
  const open = () => {
    if (task.kind === "personal") return;
    openModal("taskDetail", { projectId: task.projectId, taskId: task.id });
  };
  const d = daysUntil(task.dueDate);

  return (
    <div className={`task-item ${task.kind === "personal" ? "" : "clickable"}`} onClick={open}>
      {task.kind === "personal" ? (
        <button className={`task-check ${done ? "done" : ""}`} title="Đánh dấu hoàn thành"
          onClick={e => { e.stopPropagation(); actions.togglePersonal(task); }}>{done ? "✓" : ""}</button>
      ) : (
        <span className={`task-dot ${task.status}`} />
      )}
      <div className="task-body">
        <div className={`task-name ${done ? "done" : ""}`}>{task.title}</div>
        <div className="task-meta">
          {showProject && <span className="meta-strong">{task.projectName}</span>}
          <span>Hạn: {formatDate(task.dueDate)}</span>
          {task.assigneeName && task.assigneeId === "all" && <span>Cả nhóm</span>}
          {task.kind === "personal" && task.hours ? <span>~{task.hours} giờ</span> : null}
          {!done && <span style={{ color: d < 0 ? "var(--red)" : d <= 2 ? "var(--yellow)" : undefined, fontWeight: 700 }}>{dueLabel(task.dueDate)}</span>}
        </div>
      </div>
      {task.kind === "personal" ? (
        <>
          <span className={`badge ${done ? "badge-green" : "badge-gray"}`}>{done ? "Xong" : "Cá nhân"}</span>
          <button className="icon-mini" title="Xoá" onClick={e => { e.stopPropagation(); if (window.confirm("Xoá deadline này?")) actions.deletePersonal(task.id); }}>×</button>
        </>
      ) : <StatusBadge task={task} />}
    </div>
  );
}

// ---------- Thẻ nhóm ----------
export function ProjectCard({ project }) {
  const { tasksByProject, analysis, forecasts, user } = useApp();
  const tasks = tasksByProject[project.id] || [];
  const a = analysis[project.id];
  const fc = forecasts[project.id];
  const fcText = !fc?.finish ? null : fc.slack < 0 ? ["bad", `Dự kiến trễ ${-fc.slack} ngày`] : fc.slack <= 1 ? ["warn", "Sát nút deadline"] : ["ok", `Dự kiến kịp · dư ${fc.slack} ngày`];
  const progress = tasks.length ? Math.round((tasks.filter(isDone).length / tasks.length) * 100) : 0;
  const remaining = tasks.filter(t => !isDone(t)).length;
  const role = roleOf(project, user.id);
  const health = HEALTH_LABEL[a?.status || "ok"];
  const people = Object.entries(project.members || {}).map(([id, m]) => ({ id, ...m }));

  return (
    <div className="group-card clickable" onClick={() => navigate(`/projects/${project.id}`)}>
      <div className="group-card-top">
        <div style={{ minWidth: 0 }}>
          <div className="group-name">{project.name}</div>
          <div className="group-description">{project.course || "Chưa có môn học"} · {project.description || "Chưa có mô tả"}</div>
        </div>
        {fcText ? <span className={`fc-pill ${fcText[0]}`}>{fcText[1]}</span> : <span className={`badge ${health.badge}`}>{health.text}</span>}
      </div>
      <div className="group-progress-line"><span>Tiến độ (việc đã duyệt)</span><strong>{progress}%</strong></div>
      <Progress value={progress} />
      <div className="group-card-footer">
        <div>
          <div className="group-info">
            <span className="role-chip">{ROLE[role]}</span>
            <span>{people.filter(p => p.role !== "teacher").length} thành viên</span><span>·</span><span>{remaining} việc còn lại</span>
          </div>
          <div className="group-info" style={{ marginTop: 6 }}>
            Deadline chung: {formatDate(project.deadline)}{a?.reviewQueue.length && role === "leader" ? ` · ${a.reviewQueue.length} chờ duyệt` : ""}
          </div>
        </div>
        <AvatarStack members={people} />
      </div>
    </div>
  );
}

// ---------- Thẻ rủi ro + hành động cứu tiến độ ----------
export function RiskCard({ project, risk, compact = false }) {
  const { tasksByProject, actions, openModal, notify, user } = useApp();
  const tasks = tasksByProject[project.id] || [];
  const task = tasks.find(t => t.id === risk.taskId);
  const isLeader = roleOf(project, user.id) === "leader";
  const helper = task ? suggestHelper(project, tasks, task.assigneeId) : null;
  const people = workers(project);
  const [helperId, setHelperId] = useState(helper?.id || people.find(p => p.id !== task?.assigneeId)?.id || "");
  const extension = task ? suggestExtension(project, task) : null;

  const nudge = async target => {
    if (!target) return;
    const owner = memberName(project, target.assigneeId);
    const msg = `Chào ${owner}, nhóm "${project.name}" nhắc bạn việc "${target.title}" (hạn ${formatDate(target.dueDate)}${target.expectedOutput ? `, đầu ra: ${target.expectedOutput}` : ""}).\nBạn cập nhật tiến độ hoặc bàn giao trên UniPlan giúp nhóm nhé! Nếu đang vướng, bấm "Cần hỗ trợ" để mình xử lý cùng.`;
    const ok = await copyText(msg);
    notify(ok ? `Đã sao chép tin nhắc ${owner}. Dán vào Zalo/Messenger.` : "Không sao chép được, hãy thử lại.", ok ? "success" : "error");
    actions.log(project.id, `đã nhắc ${owner} về "${target.title}"`);
  };

  const depTask = risk.code === "BLOCKED" && task
    ? (task.dependsOn || []).map(id => tasks.find(t => t.id === id)).find(t => t && !isDone(t))
    : null;

  const buttons = [];
  if (isLeader && task) {
    for (const a of risk.actions) {
      if (a === "nudge" && task.assigneeId) buttons.push(<button key="n" className="btn btn-soft btn-small" onClick={() => nudge(task)}>Nhắc qua Zalo</button>);
      if (a === "nudgeDep" && depTask) buttons.push(<button key="nd" className="btn btn-soft btn-small" onClick={() => nudge(depTask)}>Nhắc {memberName(project, depTask.assigneeId)}</button>);
      if (a === "extend" && extension) buttons.push(
        <button key="e" className="btn btn-outline btn-small" onClick={() => actions.updateTask(project, task, { dueDate: extension }, `gia hạn "${task.title}" đến ${formatDate(extension)}`, `Đã gia hạn đến ${formatDate(extension)}`)}>
          Gia hạn → {formatDate(extension).slice(0, 5)}
        </button>
      );
      if (a === "review") buttons.push(<button key="r" className="btn btn-primary btn-small" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: task.id })}>Kiểm tra & duyệt</button>);
    }
  }
  const canReassign = isLeader && task && risk.actions.some(a => a === "reassign" || a === "split") && people.length > 1;
  const rebalanceMember = risk.code === "OVERLOAD";

  return (
    <div className={`risk-card ${risk.level}`}>
      <div className="risk-head">
        <span className={`risk-dot ${risk.level}`} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="risk-title">{risk.title}</div>
          <div className="risk-detail">{risk.detail}</div>
          {compact && <div className="risk-detail" style={{ marginTop: 3 }}>{project.name}</div>}
        </div>
        {task && <button className="btn btn-outline btn-small" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: task.id })}>Chi tiết</button>}
      </div>
      {!compact && (buttons.length > 0 || canReassign || rebalanceMember) && (
        <div className="risk-actions">
          {buttons}
          {canReassign && (
            <span className="reassign-box">
              <select value={helperId} onChange={e => setHelperId(e.target.value)} aria-label="Chọn người hỗ trợ">
                {people.filter(p => p.id !== task.assigneeId).map(p => (
                  <option key={p.id} value={p.id}>{p.name}{helper?.id === p.id ? " (gợi ý: ít việc nhất)" : ""}</option>
                ))}
              </select>
              {risk.actions.includes("split") && (
                <button className="btn btn-soft btn-small" disabled={!helperId} onClick={() => actions.createTask(project, {
                  title: `Hỗ trợ: ${task.title}`, assigneeId: helperId, dueDate: task.dueDate, checkpointDate: "",
                  priority: task.priority, expectedOutput: `Hỗ trợ ${memberName(project, task.assigneeId)} hoàn thành phần việc`, description: `Tách ra từ "${task.title}" để cứu tiến độ.`
                })}>Tách việc cho người này</button>
              )}
              {risk.actions.includes("reassign") && (
                <button className="btn btn-outline btn-small" disabled={!helperId} onClick={() => {
                  if (window.confirm(`Chuyển "${task.title}" sang ${memberName(project, helperId)}?`)) {
                    actions.updateTask(project, task, { assigneeId: helperId, status: task.status === "help" ? "todo" : task.status },
                      `chuyển "${task.title}" từ ${memberName(project, task.assigneeId)} sang ${memberName(project, helperId)}`, "Đã giao lại công việc");
                  }
                }}>Giao lại</button>
              )}
            </span>
          )}
          {rebalanceMember && isLeader && (
            <button className="btn btn-soft btn-small" onClick={() => navigate(`/projects/${project.id}?tab=tasks`)}>Xem & chia lại việc</button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Bảng đóng góp ----------
export function Contribution({ project, readOnly = false }) {
  const { tasksByProject, user, actions, notify } = useApp();
  const tasks = tasksByProject[project.id] || [];
  const stats = useMemo(() => memberStats(project, tasks), [project, tasks]);
  const isLeader = !readOnly && roleOf(project, user.id) === "leader";
  const shared = tasks.filter(t => t.assigneeId === "all").length;

  const nudge = async m => {
    const lines = m.pending.map(t => `- ${t.title} (hạn ${formatDate(t.dueDate)})`).join("\n");
    const ok = await copyText(`Chào ${m.name}, nhóm "${project.name}" nhắc bạn còn ${m.pending.length} việc chưa xong:\n${lines}\nDeadline chung: ${formatDate(project.deadline)}. Bạn cập nhật trên UniPlan giúp nhóm nhé!`);
    notify(ok ? `Đã sao chép tin nhắc ${m.name}. Dán vào Zalo/Messenger.` : "Không sao chép được.", ok ? "success" : "error");
    actions.log(project.id, `đã nhắc ${m.name}`);
  };

  return (
    <div>
      <p className="card-description" style={{ marginBottom: 12 }}>
        Tính trên việc giao riêng, trọng số theo ưu tiên (Cao ×3, Vừa ×2, Thấp ×1). Chỉ việc <b>đã được duyệt</b> mới tính là hoàn thành.
        {shared ? ` ${shared} việc chung của cả nhóm không tính.` : ""}
      </p>
      {stats.map(m => {
        let flag = <span className="contrib-flag ok">Đúng tiến độ</span>;
        if (!m.total) flag = <span className="contrib-flag warn">Chưa được giao việc</span>;
        else if (m.overdue) flag = <span className="contrib-flag bad">{m.overdue} việc quá hạn</span>;
        else if (m.done === m.total) flag = <span className="contrib-flag ok">Hoàn thành hết</span>;
        return (
          <div className="contrib-row" key={m.id}>
            <div className="contrib-person"><Avatar name={m.name} id={m.id} />{m.name}{m.role === "leader" && <span className="role-chip">NT</span>}</div>
            <div>
              <Progress value={m.percent} tone={m.overdue ? "red" : "green"} />
              <div className="contrib-meta">
                {m.done}/{m.total} việc đã duyệt · {m.percent}% · tỷ trọng {m.share}% · đúng hạn {m.onTime}/{m.done} {flag}
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              {isLeader && m.pending.length > 0 && m.id !== user.id && <button className="btn btn-soft btn-small" onClick={() => nudge(m)}>Nhắc việc</button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Mở cửa sổ in bảng đóng góp (lưu thành PDF từ hộp thoại in). */
export function printContribution(project, tasks) {
  const stats = memberStats(project, tasks);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rows = stats.map(m => `
    <tr><td><b>${esc(m.name)}</b></td>
    <td><ul>${m.doneList.map(t => `<li>${esc(t.title)}${t.handoffs?.length ? ` – <a href="${esc(t.handoffs[t.handoffs.length - 1].url)}">${esc(t.handoffs[t.handoffs.length - 1].url)}</a>` : ""}</li>`).join("") || "<li>Chưa có</li>"}</ul></td>
    <td><ul>${m.pending.map(t => `<li>${esc(t.title)} (hạn ${formatDate(t.dueDate)})</li>`).join("") || "<li>Không còn</li>"}</ul></td>
    <td>${m.percent}%</td><td>${m.share}%</td><td>${m.onTime}/${m.done}</td></tr>`).join("");
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Bảng đóng góp – ${esc(project.name)}</title>
    <style>body{font-family:Arial,sans-serif;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:14px}td,th{border:1px solid #999;padding:8px;vertical-align:top;font-size:12px;text-align:left}ul{margin:0;padding-left:16px}a{color:#333;word-break:break-all}small{color:#555}</style></head><body>
    <h1>Bảng đóng góp: ${esc(project.name)}</h1>
    <p>${esc(project.course)} · ${esc(project.description)}<br/>Deadline chung: ${formatDate(project.deadline)} · Xuất ngày ${formatDate(todayStr())}</p>
    <small>Hoàn thành = việc đã được nhóm trưởng duyệt. Trọng số ưu tiên: Cao ×3, Vừa ×2, Thấp ×1. Tỷ trọng = phần đóng góp trong tổng việc đã duyệt. Bằng chứng là link bàn giao cuối cùng.</small>
    <table><tr><th>Thành viên</th><th>Việc đã duyệt & bằng chứng</th><th>Việc chưa xong</th><th>Hoàn thành</th><th>Tỷ trọng</th><th>Đúng hạn</th></tr>${rows}</table>
    <script>window.onload=()=>window.print()</script></body></html>`);
  w.document.close();
  return true;
}

// ---------- Lịch tháng ----------
export function MonthCalendar({ events }) {
  const [cursor, setCursor] = useState(() => { const d = new Date(); d.setDate(1); return d; });
  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const start = addDays(toDateStr(first), -startOffset);
  const today = todayStr();
  const weeks = [];
  for (let w = 0; w < 6; w++) {
    const days = [];
    for (let i = 0; i < 7; i++) days.push(addDays(start, w * 7 + i));
    if (w > 3 && Number(days[0].slice(5, 7)) !== month + 1) break;
    weeks.push(days);
  }
  const byDate = useMemo(() => {
    const map = {};
    events.forEach(e => { (map[e.date] ||= []).push(e); });
    return map;
  }, [events]);
  const move = n => setCursor(c => new Date(c.getFullYear(), c.getMonth() + n, 1));

  return (
    <div>
      <div className="calendar-toolbar" style={{ justifyContent: "flex-end" }}>
        <button className="btn btn-outline btn-small" onClick={() => move(-1)} aria-label="Tháng trước">‹</button>
        <strong>{cursor.toLocaleDateString("vi-VN", { month: "long", year: "numeric" })}</strong>
        <button className="btn btn-outline btn-small" onClick={() => move(1)} aria-label="Tháng sau">›</button>
        <button className="btn btn-soft btn-small" onClick={() => { const d = new Date(); d.setDate(1); setCursor(d); }}>Hôm nay</button>
      </div>
      <div className="calendar-scroll">
        <table className="calendar-table">
          <thead><tr>{["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "CN"].map(d => <th key={d}>{d}</th>)}</tr></thead>
          <tbody>
            {weeks.map(week => (
              <tr key={week[0]}>
                {week.map(day => {
                  const inMonth = Number(day.slice(5, 7)) === month + 1;
                  const list = byDate[day] || [];
                  return (
                    <td key={day} className={inMonth ? "" : "out-month"}>
                      <span className={`calendar-day ${day === today ? "today" : ""}`}>{Number(day.slice(8))}</span>
                      {list.slice(0, 3).map(e => (
                        <div key={e.id} className={`calendar-event ev-${e.tone || "default"}`} title={`${e.title}${e.meta ? ` – ${e.meta}` : ""}`}
                          onClick={e.onClick} style={{ cursor: e.onClick ? "pointer" : "default" }}>{e.title}</div>
                      ))}
                      {list.length > 3 && <div className="calendar-more">+{list.length - 3} việc</div>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="legend">
        <span><i className="ev-default" /> Hạn công việc</span>
        <span><i className="ev-checkpoint" /> Mốc nháp</span>
        <span><i className="ev-deadline" /> Deadline nhóm</span>
        <span><i className="ev-personal" /> Việc cá nhân</span>
        <span><i className="ev-teacher" /> Hạn nộp từ giảng viên</span>
        <span><i className="ev-late" /> Quá hạn</span>
      </div>
    </div>
  );
}

export function EmptyProjects() {
  const { openModal } = useApp();
  return (
    <Empty action={<><button className="btn btn-primary btn-small" onClick={() => openModal("project")}>+ Tạo nhóm</button>{" "}
      <button className="btn btn-outline btn-small" onClick={() => openModal("join")}>Nhập mã nhóm</button></>}>
      Bạn chưa ở trong nhóm nào. Tạo nhóm mới (nếu bạn là nhóm trưởng) hoặc nhập mã mời từ nhóm trưởng.
    </Empty>
  );
}
