import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { StatusBadge, PriorityBadge, Avatar, ExternalLink } from "./ui.jsx";
import { formatDate, formatDateTime, dueLabel, daysUntil } from "../lib/date.js";
import { memberName, canWorkOn, roleOf, isDone } from "../lib/task.js";
import { STATUS } from "../lib/constants.js";
import { normalizeUrl, isValidUrl, linkKind } from "../lib/utils.js";
import { ScoreRing, NudgeButton, NudgeHistory, CheckInPanel, Checklist } from "./Rescue.jsx";

/** Lịch sử bàn giao + duyệt của một công việc. */
export function HandoffTimeline({ project, task }) {
  const events = [
    ...(task.handoffs || []).map(h => ({ ...h, kind: "handoff" })),
    ...(task.reviews || []).map(r => ({ ...r, kind: "review" }))
  ].sort((a, b) => (a.at < b.at ? 1 : -1));

  if (!events.length) return <div className="empty" style={{ padding: 14 }}>Chưa có lần bàn giao nào.</div>;

  return (
    <ul className="timeline">
      {events.map(e => (
        <li key={e.id} className={`timeline-item ${e.kind === "review" ? e.decision : "handoff"}`}>
          <Avatar name={memberName(project, e.by)} id={e.by} size={28} />
          <div className="timeline-body">
            <div>
              <strong>{memberName(project, e.by)}</strong>{" "}
              {e.kind === "handoff" ? "đã bàn giao" : e.decision === "approved" ? "đã duyệt ✓" : "yêu cầu chỉnh sửa"}
              <span className="timeline-time"> · {formatDateTime(e.at)}</span>
            </div>
            {e.kind === "handoff" && e.url && (
              <a href={e.url} target="_blank" rel="noopener noreferrer" className="inline-link">↗ {linkKind(e.url)}: {e.url.replace(/^https?:\/\//, "").slice(0, 60)}</a>
            )}
            {(e.note || e.comment) && <div className="timeline-note">“{e.note || e.comment}”</div>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function TaskDetail({ project, task, onClose, checkin = false }) {
  const { user, actions, tasksByProject, openModal, forecasts } = useApp();
  const role = roleOf(project, user.id);
  const isLeader = role === "leader";
  const canWork = canWorkOn(project, task, user.id);
  const [panel, setPanel] = useState(checkin && canWork ? "checkin" : null); // 'handoff' | 'help' | 'review' | 'checkin'
  const fx = forecasts[project.id]?.tasks[task.id];
  const lastCk = (task.checkins || []).slice(-1)[0];
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const allTasks = tasksByProject[project.id] || [];
  const deps = (task.dependsOn || []).map(id => allTasks.find(t => t.id === id)).filter(Boolean);
  const blockedBy = allTasks.filter(t => (t.dependsOn || []).includes(task.id));

  const act = async fn => {
    setBusy(true);
    setError("");
    try {
      await fn();
      setPanel(null);
      setUrl("");
      setNote("");
    } catch { /* toast đã hiện */ } finally {
      setBusy(false);
    }
  };

  const setStatus = (status, text) => act(() => actions.updateTask(project, task, { status }, `${text} "${task.title}"`, `Đã chuyển sang “${STATUS[status].label}”`));

  const submitHandoff = e => {
    e.preventDefault();
    if (!isValidUrl(url)) { setError("Vui lòng dán link kết quả hợp lệ (Google Docs, Drive, Canva...)."); return; }
    act(() => actions.submitHandoff(project, task, { url: normalizeUrl(url), note: note.trim() }));
  };

  const submitHelp = e => {
    e.preventDefault();
    act(() => actions.updateTask(project, task, { status: "help", helpNote: note.trim() }, `báo cần hỗ trợ "${task.title}"`, "Đã báo nhóm trưởng"));
  };

  const review = decision => {
    if (decision === "changes" && !note.trim()) { setError("Hãy ghi rõ cần sửa gì để thành viên biết."); return; }
    act(() => actions.reviewTask(project, task, decision, note.trim()));
  };

  const due = daysUntil(task.dueDate);
  const canStart = canWork && ["todo", "changes", "help"].includes(task.status);
  const canHandoff = canWork && ["todo", "doing", "help", "changes"].includes(task.status);

  return (
    <div className="task-detail">
      <div className="detail-badges">
        <StatusBadge task={task} />
        <PriorityBadge priority={task.priority} />
        {!isDone(task) && <span className={`badge ${due < 0 ? "badge-red" : due <= 2 ? "badge-yellow" : "badge-gray"}`}>{dueLabel(task.dueDate)}</span>}
      </div>

      <div className="info-grid">
        <div><span>Người thực hiện</span><strong>{memberName(project, task.assigneeId)}</strong></div>
        <div><span>Hạn hoàn thành</span><strong>{formatDate(task.dueDate)}</strong></div>
        <div><span>Mốc bàn giao nháp</span><strong>{task.checkpointDate ? formatDate(task.checkpointDate) : "Không đặt"}</strong></div>
        <div><span>Nhóm</span><strong>{project.name}</strong></div>
      </div>

      {fx && !isDone(task) && (
        <div className={`task-forecast lv-${fx.level}`}>
          <ScoreRing score={fx.score} level={fx.level} size={52} />
          <div className="tf-body">
            <div className="tf-line">
              Dự kiến xong <b>{formatDate(fx.finish)}</b>{" "}
              {fx.slack < 0 ? <span className="txt-bad">· trễ {-fx.slack} ngày so với hạn</span> : <span className="txt-ok">· kịp hạn</span>}
              {" "}· tiến độ ≈{Math.round(fx.progress * 100)}% · còn ≈{fx.remaining} giờ
            </div>
            {fx.reasons.length > 0 && <div className="tf-reasons">{fx.reasons.slice(0, 3).map(r => <span key={r.text} className={r.tone}>{r.text}</span>)}</div>}
            {lastCk && <div className="tf-ck">Cập nhật gần nhất: {lastCk.pct}%{lastCk.eta ? `, hẹn xong ${formatDate(lastCk.eta)}` : ""}{lastCk.note ? ` – “${lastCk.note}”` : ""} · {formatDateTime(lastCk.at)}</div>}
            {isLeader && <div className="tf-nudge"><NudgeHistory task={task} /></div>}
          </div>
        </div>
      )}

      {task.expectedOutput && (
        <div className="output-box"><span>Đầu ra cần bàn giao</span>{task.expectedOutput}<small className="output-rule">Việc chỉ tính hoàn thành khi đã nộp file/link kết quả và nhóm trưởng duyệt.</small></div>
      )}
      {task.description && <p className="detail-desc">{task.description}</p>}
      {task.link && <p><ExternalLink href={task.link}>↗ Mở tài liệu liên quan ({linkKind(task.link)})</ExternalLink></p>}

      {task.status === "help" && task.helpNote && (
        <div className="callout callout-purple"><strong>Cần hỗ trợ:</strong> {task.helpNote}</div>
      )}
      {task.status === "changes" && task.reviews?.length > 0 && (
        <div className="callout callout-red"><strong>Nhóm trưởng yêu cầu sửa:</strong> {task.reviews[task.reviews.length - 1].comment || "(không ghi chú)"}</div>
      )}

      {(deps.length > 0 || blockedBy.length > 0) && (
        <div className="dep-box">
          {deps.length > 0 && (
            <div><span className="dep-label">Cần chờ:</span>
              {deps.map(d => <span key={d.id} className={`chip ${isDone(d) ? "chip-ok" : "chip-wait"}`}>{isDone(d) ? "✓" : "…"} {d.title} · {memberName(project, d.assigneeId)}</span>)}
            </div>
          )}
          {blockedBy.length > 0 && (
            <div><span className="dep-label">Việc đang chờ việc này:</span>
              {blockedBy.map(d => <span key={d.id} className="chip">{d.title} · {memberName(project, d.assigneeId)}</span>)}
            </div>
          )}
        </div>
      )}

      <Checklist project={project} task={task} canEdit={isLeader || canWork} canTick={canWork} />

      {/* ---- Thao tác ---- */}
      {role !== "teacher" && (
        <div className="detail-actions-row">
          {canWork && !isDone(task) && task.status !== "submitted" && (
            <button className="btn btn-primary" onClick={() => { setPanel(panel === "checkin" ? null : "checkin"); setError(""); }}>⏱ Cập nhật nhanh</button>
          )}
          {isLeader && !isDone(task) && task.assigneeId && task.assigneeId !== "all" && task.status !== "submitted" && (
            <NudgeButton project={project} task={task} small={false} />
          )}
          {canStart && task.status !== "doing" && (
            <button className="btn btn-soft" disabled={busy} onClick={() => setStatus("doing", "bắt đầu làm")}>▶ Bắt đầu làm</button>
          )}
          {canHandoff && <button className="btn btn-primary" onClick={() => { setPanel("handoff"); setError(""); }}>⇪ Bàn giao kết quả</button>}
          {canWork && !isLeader && !["help", "submitted", "approved"].includes(task.status) && (
            <button className="btn btn-outline" onClick={() => { setPanel("help"); setError(""); }}>✋ Cần hỗ trợ</button>
          )}
          {isLeader && task.status === "submitted" && (
            <button className="btn btn-primary" onClick={() => { setPanel("review"); setError(""); }}>Kiểm tra & duyệt</button>
          )}
          {isLeader && task.status === "approved" && (
            <button className="btn btn-outline" disabled={busy} onClick={() => setStatus("doing", "mở lại")}>↺ Mở lại</button>
          )}
          {isLeader && (
            <>
              <button className="btn btn-outline" onClick={() => openModal("taskForm", { project, task })}>✎ Sửa</button>
              <button className="btn btn-danger" onClick={() => {
                if (window.confirm(`Xoá công việc "${task.title}"?`)) actions.deleteTask(project, task).then(onClose);
              }}>Xoá</button>
            </>
          )}
          {!canWork && !isLeader && <span className="muted-note">Bạn chỉ xem được việc này (không phải việc được giao cho bạn).</span>}
        </div>
      )}

      {panel === "checkin" && <CheckInPanel project={project} task={task} onDone={() => setPanel(null)} />}

      {panel === "handoff" && (
        <form className="panel" onSubmit={submitHandoff}>
          <label htmlFor="ho-url">Link kết quả</label>
          <input id="ho-url" autoFocus value={url} onChange={e => setUrl(e.target.value)} placeholder="https://docs.google.com/... (nhớ mở quyền xem)" />
          <label htmlFor="ho-note" style={{ marginTop: 10 }}>Ghi chú cho nhóm trưởng</label>
          <textarea id="ho-note" value={note} onChange={e => setNote(e.target.value)} placeholder="Đã làm gì, còn vướng gì..." />
          {error && <div className="form-error">{error}</div>}
          <div className="modal-actions">
            <button type="button" className="btn btn-outline" onClick={() => setPanel(null)}>Hủy</button>
            <button className="btn btn-primary" disabled={busy}>Gửi bàn giao</button>
          </div>
        </form>
      )}

      {panel === "help" && (
        <form className="panel" onSubmit={submitHelp}>
          <label htmlFor="help-note">Bạn đang vướng ở đâu?</label>
          <textarea id="help-note" autoFocus required value={note} onChange={e => setNote(e.target.value)} placeholder="VD: Chưa có số liệu khảo sát nên chưa vẽ biểu đồ được" />
          <div className="modal-actions">
            <button type="button" className="btn btn-outline" onClick={() => setPanel(null)}>Hủy</button>
            <button className="btn btn-primary" disabled={busy}>Báo nhóm trưởng</button>
          </div>
        </form>
      )}

      {panel === "review" && (
        <div className="panel">
          {task.handoffs?.length > 0 && (
            <p style={{ marginBottom: 10 }}>
              <ExternalLink href={task.handoffs[task.handoffs.length - 1].url} className="btn btn-soft">↗ Mở bản bàn giao mới nhất</ExternalLink>
            </p>
          )}
          <label htmlFor="rv-note">Nhận xét</label>
          <textarea id="rv-note" autoFocus value={note} onChange={e => setNote(e.target.value)} placeholder="Bắt buộc khi yêu cầu sửa. VD: Thêm nguồn số liệu cho biểu đồ 2" />
          {error && <div className="form-error">{error}</div>}
          <div className="modal-actions">
            <button type="button" className="btn btn-outline" onClick={() => setPanel(null)}>Hủy</button>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={() => review("changes")}>Yêu cầu sửa</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => review("approved")}>✓ Duyệt</button>
          </div>
        </div>
      )}

      <h4 className="section-label">Lịch sử bàn giao</h4>
      <HandoffTimeline project={project} task={task} />
    </div>
  );
}
