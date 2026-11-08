import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { StatusBadge, AvatarStack, Progress, Avatar, Empty } from "./ui.jsx";
import { formatDate, dueLabel, daysUntil, toDateStr, todayStr, addDays } from "../lib/date.js";
import { isDone, memberName, workers, roleOf } from "../lib/task.js";
import { HEALTH_LABEL, suggestHelper, suggestExtension } from "../lib/risk.js";
import { memberStats, LEVEL_LABEL } from "../lib/contribution.js";
import { ROLE } from "../lib/constants.js";
import { navigate } from "../lib/router.js";
import { copyText } from "../lib/utils.js";
import { PRIORITY } from "../lib/constants.js";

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
          {task.kind === "personal" && task.hours ? <span>≈{task.hours} giờ</span> : null}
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
    const msg = `Chào ${owner}, nhóm "${project.name}" nhắc bạn việc "${target.title}" (hạn ${formatDate(target.dueDate)}${target.expectedOutput ? `, đầu ra: ${target.expectedOutput}` : ""}).\nBạn cập nhật tiến độ hoặc bàn giao trên ONTA giúp nhóm nhé! Nếu đang vướng, bấm "Cần hỗ trợ" để mình xử lý cùng.`;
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
// Màu riêng cho từng người trong biểu đồ đóng góp
const SHARE_COLORS = ["#2f4bd3", "#f08c3c", "#19a875", "#8759d7", "#e8a317", "#df5361", "#3b9ec4", "#6b7280"];

export function Contribution({ project, readOnly = false }) {
  const { tasksByProject, user, actions, notify } = useApp();
  const tasks = tasksByProject[project.id] || [];
  const stats = useMemo(() => memberStats(project, tasks), [project, tasks]);
  const isLeader = !readOnly && roleOf(project, user.id) === "leader";
  const [showHow, setShowHow] = useState(false);
  const approved = tasks.filter(isDone).length;
  const hasDone = stats.some(m => m.wDone > 0);
  const key = hasDone ? "share" : "planShare";
  const colored = stats.map((m, i) => ({ ...m, color: SHARE_COLORS[i % SHARE_COLORS.length] }));
  const fair = Math.round(100 / Math.max(1, stats.length));
  const top = colored[0];
  const low = [...colored].reverse().find(m => m.level === "low");

  // Biểu đồ tròn
  const R = 62, C = 2 * Math.PI * R;
  let offset = 0;

  const nudge = async m => {
    const lines = m.pending.map(t => `- ${t.title} (hạn ${formatDate(t.dueDate)})`).join("\n");
    const ok = await copyText(`Chào ${m.name}, nhóm "${project.name}" nhắc bạn còn ${m.pending.length} việc chưa xong:\n${lines}\nDeadline chung: ${formatDate(project.deadline)}. Bạn cập nhật trên ONTA giúp nhóm nhé!`);
    notify(ok ? `Đã sao chép tin nhắc ${m.name}. Dán vào Zalo/Messenger.` : "Không sao chép được.", ok ? "success" : "error");
    actions.log(project.id, `đã nhắc ${m.name}`);
  };

  if (!stats.length) return <Empty>Nhóm chưa có thành viên nào.</Empty>;

  return (
    <div className="contrib">
      {/* Tóm tắt 1 câu */}
      <div className={`contrib-summary ${hasDone ? "" : "plan"}`}>
        {hasDone ? (
          <>
            <b>{top.name}</b> đang đóng góp nhiều nhất với <b>{top.share}%</b>
            {low ? <> · <b>{low.name}</b> mới đóng góp <b>{low.share}%</b> (chia đều mỗi người ≈{fair}%)</> : <> · các thành viên khá đều tay (chia đều ≈{fair}%)</>}
          </>
        ) : (
          <>Chưa có việc nào được duyệt nên chưa có % đóng góp thật. Bên dưới là <b>phần việc đang được giao</b> cho mỗi người – % đóng góp sẽ hiện khi nhóm trưởng duyệt bài.</>
        )}
      </div>

      {/* Thanh 100% chia theo người */}
      <div className="share-bar" aria-label="Tỷ lệ đóng góp">
        {colored.filter(m => m[key] > 0).map(m => (
          <div key={m.id} style={{ width: `${m[key]}%`, background: m.color }} title={`${m.name}: ${m[key]}%`}>
            {m[key] >= 8 && <span>{m.name.split(" ").slice(-1)[0]} {m[key]}%</span>}
          </div>
        ))}
        {colored.every(m => !m[key]) && <div className="share-empty">Chưa có việc nào</div>}
      </div>
      <div className="share-fair">Vạch đứt = mức chia đều {fair}% mỗi người<i style={{ left: `${fair}%` }} /></div>

      <div className="contrib-top">
        {/* Biểu đồ tròn */}
        <div className="share-donut">
          <svg width="160" height="160" viewBox="0 0 160 160" aria-hidden="true">
            <circle cx="80" cy="80" r={R} fill="none" stroke="#eef0f6" strokeWidth="22" />
            {colored.filter(m => m[key] > 0).map(m => {
              const len = (m[key] / 100) * C;
              const el = <circle key={m.id} cx="80" cy="80" r={R} fill="none" stroke={m.color} strokeWidth="22" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} transform="rotate(-90 80 80)" />;
              offset += len;
              return el;
            })}
          </svg>
          <div className="share-donut-center"><b>{approved}</b><span>việc đã duyệt</span></div>
        </div>

        {/* Bảng xếp hạng */}
        <ol className="share-rank">
          {colored.map((m, i) => {
            const lv = LEVEL_LABEL[m.level];
            return (
              <li key={m.id}>
                <span className="rank-no">{i + 1}</span>
                <i className="rank-dot" style={{ background: m.color }} />
                <Avatar name={m.name} id={m.id} size={30} />
                <span className="rank-name"><b>{m.name}{m.id === user.id ? " (bạn)" : ""}</b><small>{m.role === "leader" ? "Nhóm trưởng · " : ""}{m.done}/{m.total} việc đã duyệt · {m.wDone} điểm</small></span>
                <span className={`rank-lv ${lv.cls}`}>{lv.text}</span>
                <b className="rank-pct" style={{ color: m.color }}>{m[key]}%</b>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Bảng chi tiết */}
      <div className="contrib-table-wrap">
        <table className="contrib-table">
          <thead>
            <tr>
              <th>Thành viên</th><th>Đóng góp</th><th title="Phần việc được giao (theo trọng số)">Được giao</th><th>Điểm</th>
              <th>Việc xong</th><th>Đúng hạn</th><th>Trễ / quá hạn</th><th>Bị yêu cầu sửa</th><th>Bị nhắc</th>{isLeader && <th />}
            </tr>
          </thead>
          <tbody>
            {colored.map(m => (
              <tr key={m.id}>
                <td><span className="cell-person"><i className="rank-dot" style={{ background: m.color }} />{m.name}</span></td>
                <td><b style={{ color: m.color }}>{m.share}%</b></td>
                <td>{m.planShare}%</td>
                <td>{m.wDone}<small> / {m.wTotal}</small></td>
                <td>{m.done}/{m.total}</td>
                <td>{m.done ? `${m.onTime}/${m.done}` : "—"}</td>
                <td className={m.late + m.overdue ? "txt-bad" : ""}>{m.late + m.overdue || "—"}</td>
                <td className={m.changes ? "txt-warn" : ""}>{m.changes || "—"}</td>
                <td className={m.nudged ? "txt-warn" : ""}>{m.nudged || "—"}</td>
                {isLeader && <td>{m.pending.length > 0 && m.id !== user.id && <button className="btn btn-soft btn-small" onClick={() => nudge(m)}>Nhắc</button>}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <button className="link-btn contrib-how-btn" onClick={() => setShowHow(s => !s)}>{showHow ? "Ẩn cách tính" : "Cách tính % đóng góp?"}</button>
      {showHow && (
        <div className="contrib-how">
          <p><b>1. Điểm mỗi việc</b> theo mức ưu tiên: Cao = {PRIORITY.high.weight} điểm, Vừa = {PRIORITY.medium.weight}, Thấp = {PRIORITY.low.weight}. Chỉ việc <b>đã nộp kết quả và được nhóm trưởng duyệt</b> mới được tính điểm. Việc "Cả nhóm" chia đều điểm cho mọi người.</p>
          <p><b>2. % đóng góp</b> = điểm của bạn ÷ tổng điểm cả nhóm. VD: An 6 điểm, Bình 3, Chi 1 → An 60%, Bình 30%, Chi 10%.</p>
          <p><b>3. Mức</b> so với phần chia đều ({fair}%/người): ≥ 1,3 lần là <b>Gánh nhiều</b>, ≤ 0,6 lần là <b>Làm ít</b>.</p>
          <p><b>4. Được giao</b> = phần việc (theo điểm) đang được giao cho người đó – để so "được giao bao nhiêu, làm được bao nhiêu".</p>
        </div>
      )}
    </div>
  );
}

export function printContribution(project, tasks) {
  const stats = memberStats(project, tasks);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rows = stats.map(m => `
    <tr><td><b>${esc(m.name)}</b></td>
    <td><ul>${m.doneList.map(t => `<li>${esc(t.title)}${t.handoffs?.length ? (t.handoffs[t.handoffs.length - 1].url ? ` – <a href="${esc(t.handoffs[t.handoffs.length - 1].url)}">${esc(t.handoffs[t.handoffs.length - 1].url)}</a>` : t.handoffs[t.handoffs.length - 1].file ? ` – file ${esc(t.handoffs[t.handoffs.length - 1].file.name)}` : "") : ""}</li>`).join("") || "<li>Chưa có</li>"}</ul></td>
    <td><ul>${m.pending.map(t => `<li>${esc(t.title)} (hạn ${formatDate(t.dueDate)})</li>`).join("") || "<li>Không còn</li>"}</ul></td>
    <td><b>${m.share}%</b></td><td>${m.planShare}%</td><td>${m.wDone}/${m.wTotal}</td><td>${m.onTime}/${m.done}</td><td>${m.late + m.overdue}</td><td>${m.changes}</td></tr>`).join("");
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Bảng đóng góp – ${esc(project.name)}</title>
    <style>body{font-family:Arial,sans-serif;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:14px}td,th{border:1px solid #999;padding:8px;vertical-align:top;font-size:12px;text-align:left}ul{margin:0;padding-left:16px}a{color:#333;word-break:break-all}small{color:#555}</style></head><body>
    <h1>Bảng đóng góp: ${esc(project.name)}</h1>
    <p>${esc(project.course)} · ${esc(project.description)}<br/>Deadline chung: ${formatDate(project.deadline)} · Xuất ngày ${formatDate(todayStr())}</p>
    <small>Điểm = tổng trọng số việc đã được nhóm trưởng duyệt (Cao 3, Vừa 2, Thấp 1; việc cả nhóm chia đều). Đóng góp = điểm ÷ tổng điểm cả nhóm. Được giao = phần việc được giao theo điểm. Bằng chứng là link bàn giao cuối cùng.</small>
    <table><tr><th>Thành viên</th><th>Việc đã duyệt & bằng chứng</th><th>Việc chưa xong</th><th>Đóng góp</th><th>Được giao</th><th>Điểm</th><th>Đúng hạn</th><th>Trễ/quá hạn</th><th>Bị yêu cầu sửa</th></tr>${rows}</table>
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
