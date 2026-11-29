import { replyState, handoverPackage } from "../lib/nudges.js";
import { useEffect, useRef, useState } from "react";
import { inputBlock, dueStatus, BLOCK_CONFIRM, LEADER_DECISIONS } from "../lib/blocking.js";
import RescuePanel from "./RescuePanel.jsx";
import AckBar from "./AckBar.jsx";
import { EvidenceBlock } from "./Evidence.jsx";
import { HandoverSheet } from "./RescueCenter.jsx";
import { FileLink } from "./FileLink.jsx";
import { ACCEPT, fileProblem, sizeText } from "../lib/fileStore.js";
import { useApp } from "../context/AppContext.jsx";
import { track as jt } from "../lib/tracker.js";
import { StatusBadge, PriorityBadge, Avatar, ExternalLink } from "./ui.jsx";
import { formatDate, formatDateTime, dueLabel } from "../lib/date.js";
import { memberName, canWorkOn, roleOf, isDone } from "../lib/task.js";
import { STATUS } from "../lib/constants.js";
import { normalizeUrl, isValidUrl, linkKind } from "../lib/utils.js";
import { ScoreRing, NudgeButton, NudgeHistory, CheckInPanel, Checklist } from "./Rescue.jsx";
import { useDraft } from "../lib/draft.js";
import { canUse } from "../lib/plans.js";
import { navigate } from "../lib/router.js";
import { copyText } from "../lib/utils.js";
import { useGroupPlan } from "../spaces/shared.jsx";
import { ReviewNotes } from "./Delivery.jsx";
import { FLOW_STEPS, flowIndex, nextStep, canWithdraw, canCancelChanges, progressSummary } from "../lib/taskFlow.js";

const eventText = e => {
  if (e.kind === "handover") return `đã bàn giao cứu bài từ ${e.fromName} sang ${e.toName}`;
  if (e.kind === "handoff") return "đã bàn giao";
  if (e.kind === "withdrawal") return "đã rút lại bài nộp";
  return { approved: "đã duyệt ✓", cancelled: "đã huỷ yêu cầu sửa" }[e.decision] || "yêu cầu chỉnh sửa";
};

/** Lịch sử bàn giao + duyệt của một công việc. */
export function HandoffTimeline({ project, task }) {
  const events = [
    ...(task.handoffs || []).map(h => ({ ...h, kind: "handoff" })),
    ...(task.reviews || []).map(r => ({ ...r, kind: "review" })),
    ...(task.withdrawals || []).map(w => ({ ...w, kind: "withdrawal" })),
    ...(task.handovers || []).map(h => ({ ...h, kind: "handover" }))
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
              {eventText(e)}
              <span className="timeline-time"> · {formatDateTime(e.at)}</span>
            </div>
            {e.kind === "handoff" && e.draft && <span className="timeline-time">Bài viết trong Bàn làm bài</span>}
            {e.kind === "handoff" && e.file && <FileLink projectId={project.id} file={e.file} />}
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

export default function TaskDetail({ project, task, onClose, checkin = false, stuck = false }) {
  const { user, actions, tasksByProject, openModal, closeModal, forecasts, backend, notify } = useApp();
  const plan = useGroupPlan("project", project.id);
  const openDesk = () => { closeModal(); navigate(`/bai-nhom/${project.id}?task=${task.id}&desk=1`); };
  // Tài liệu chung: việc này là một phần trong tài liệu của nhóm
  const inDoc = (project.doc?.sections || []).some(s => s.taskId === task.id);
  const openDoc = () => { closeModal(); navigate(`/bai-nhom/${project.id}?sec=${task.id}`); };
  const role = roleOf(project, user.id);
  const isLeader = role === "leader";
  const canWork = canWorkOn(project, task, user.id);
  const [panel, setPanel] = useState(checkin && canWork ? "checkin" : null);
  useEffect(() => { if (panel === "handoff") jt("handover_start", { space: "education" }); }, [panel]); // 'handoff' | 'review' | 'checkin'
  const [handover, setHandover] = useState(false);
  const rescueOpen = task.rescue?.state && task.rescue.state !== "resolved";
  const rescueRef = useRef(null);
  // "Gặp khó khăn": mở Rescue ở bước chọn nguyên nhân, cuộn tới bảng xử lý
  const openRescue = async () => {
    if (!rescueOpen) { try { await actions.rescue(project, task, "open"); } catch { return; } }
    setTimeout(() => rescueRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  };
  useEffect(() => { actions.markOpened?.(project, task); }, [task.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (stuck && canWork && !["submitted", "approved"].includes(task.status)) openRescue(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState("docs");
  const [comment, setComment] = useDraft(`draft:${task.id}:comment`);
  const fx = forecasts[project.id]?.tasks[task.id];
  const lastCk = (task.checkins || []).slice(-1)[0];
  const [url, setUrl] = useDraft(`draft:${task.id}:url`);
  const [note, setNote] = useDraft(`draft:${task.id}:note`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [file, setFile] = useState(null);
  const [drag, setDrag] = useState(false);
  const [sending, setSending] = useState("");
  const picker = useRef(null);
  const pick = f => { if (!f) return; const why = fileProblem(f); setError(why); setFile(why ? null : f); };

  const allTasks = tasksByProject[project.id] || [];
  const deps = (task.dependsOn || []).map(id => allTasks.find(t => t.id === id)).filter(Boolean);
  const blockedBy = allTasks.filter(t => (t.dependsOn || []).includes(task.id));
  const block = inputBlock(task, allTasks);
  const rs = replyState(task);
  const [showPkg, setShowPkg] = useState(false);
  const pkg = handoverPackage(task, { materials: (project.materials || []).filter(m => m.taskId === task.id) });
  const due = dueStatus(task, block.note?.state === "can_work" ? null : block, undefined, id => memberName(project, id));
  const saveBlock = (patch, log, toast) => actions.updateTask(project, task, { blockNote: { ...(task.blockNote || {}), ...patch } }, log, toast);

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
    const hasUrl = url.trim() && isValidUrl(url);
    if (url.trim() && !hasUrl) { setError("Link chưa đúng. Kiểm tra lại hoặc xoá link nếu chỉ nộp file."); return; }
    if (!file && !hasUrl) { setError("Chọn file từ máy hoặc dán link kết quả."); return; }
    act(async () => {
      let meta = null;
      if (file) {
        setSending("Đang tải file lên…");
        try { meta = await backend.uploadFile(project.id, file, { by: user.id, taskId: task.id }, (i, n) => setSending(`Đang tải file lên ${Math.round((i / n) * 100)}%`)); }
        finally { setSending(""); }
      }
      await actions.submitHandoff(project, task, { url: hasUrl ? normalizeUrl(url) : "", note: note.trim(), file: meta });
      setFile(null);
    });
  };

  const review = decision => {
    if (decision === "changes" && !note.trim()) { setError("Hãy ghi rõ cần sửa gì để thành viên biết."); return; }
    act(() => actions.reviewTask(project, task, decision, note.trim()));
  };

  const latestDraft = (task.handoffs || []).slice(-1)[0]?.draft;
  const leaderName = memberName(project, project.leaderId);
  const ownerName = memberName(project, task.assigneeId);
  const canStart = canWork && ["todo", "changes", "help"].includes(task.status);
  const canHandoff = canWork && ["todo", "doing", "help", "changes"].includes(task.status);
  const materials = project.materials || [];
  const step = nextStep({ task, isLeader, canWork, leaderName, ownerName });
  const current = flowIndex(task);
  const summary = progressSummary(task, materials);
  const comments = task.comments || [];
  const lastChange = task.status === "changes" ? (task.reviews || []).filter(r => r.decision === "changes").slice(-1)[0] : null;
  const primary = () => {
    setError("");
    if (step.action === "start") setStatus("doing", "bắt đầu làm");
    else if (step.action === "submit") { if (inDoc) openDoc(); else setPanel("handoff"); }
    else if (step.action === "review") setPanel("review");
  };
  const LABEL = { start: "Bắt đầu làm", review: "Kiểm tra và duyệt" };
  const sendComment = async e => {
    e.preventDefault();
    if (!comment.trim()) return;
    setBusy(true);
    try { await actions.addTaskComment(project, task, comment.trim()); setComment(""); }
    catch { /* toast đã hiện */ } finally { setBusy(false); }
  };

  return (
    <div className="task-detail">
      <div className="td-head">
        <span><StatusBadge task={task} /><PriorityBadge priority={task.priority} /></span>
        <small>Phụ trách: <b>{ownerName}</b> · Hạn gốc {formatDate(task.dueDate)}{!isDone(task) ? ` (${due.text})` : ""}{due.chip && <span className={`chip chip-block ${due.tone}`}>{due.chip}</span>}</small>
      </div>

      {role !== "teacher" && <AckBar project={project} task={task} />}

      <ol className="td-flow" aria-label="Quy trình làm bài">
        {FLOW_STEPS.map((s, i) => <li key={s} className={i < current || task.status === "approved" ? "done" : i === current ? "now" : ""}>{s}</li>)}
      </ol>

      <section className={`td-next ${step.tone}`} aria-live="polite">
        <div><b>{step.title}</b><span>{step.text}</span></div>
        <div className="td-next-a">
          {step.action && <button className="btn btn-primary" disabled={busy} onClick={primary}>{inDoc && step.action === "submit" ? "Mở phần bài để gửi duyệt" : step.label || LABEL[step.action]}</button>}
          {canWithdraw(task, canWork) && !isLeader && <button className="btn btn-outline" disabled={busy} onClick={() => { if (window.confirm("Rút lại bài vừa nộp? Lịch sử nộp vẫn được giữ.")) act(() => actions.withdrawHandoff(project, task)); }}>Rút lại bài nộp</button>}
          {isLeader && canCancelChanges(task) && <button className="btn btn-outline" disabled={busy} onClick={() => act(() => actions.cancelChanges(project, task))}>Huỷ yêu cầu sửa</button>}
        </div>
      </section>

      {inDoc && role !== "teacher" && (
        <button className="td-desk" onClick={openDoc}><b>{canWork && !isDone(task) && task.status !== "submitted" ? "Mở phần bài trong tài liệu chung" : "Xem phần này trong tài liệu chung"}</b><span>Viết trực tiếp trong tài liệu của nhóm, xong bấm “Gửi duyệt phần này”</span></button>
      )}
      {!inDoc && role !== "teacher" && (canWork || isLeader || latestDraft) && canUse("work_desk", plan) && (
        <button className="td-desk" onClick={openDesk}><b>{canWork && !isDone(task) && task.status !== "submitted" ? "Mở Bàn làm bài" : "Xem bài trong Bàn làm bài"}</b><span>Viết phần bài, lưu nguồn, tự kiểm tra rồi nộp</span></button>
      )}

      {role !== "teacher" && !isDone(task) && (canWork || isLeader) && (
        <div className="td-secondary">
          {canWork && task.status !== "submitted" && <button className="btn btn-soft btn-small" onClick={() => { setPanel(panel === "checkin" ? null : "checkin"); setError(""); }}>Cập nhật tiến độ</button>}
          {canHandoff && task.status === "todo" && <button className="btn btn-outline btn-small" onClick={() => { setPanel("handoff"); setError(""); }}>Nộp kết quả luôn</button>}
          {canWork && !["submitted", "approved"].includes(task.status) && <button className="btn btn-outline btn-small" data-track="task_stuck" onClick={openRescue}>Gặp khó khăn</button>}
          {canStart && task.status === "changes" && <button className="btn btn-outline btn-small" disabled={busy} onClick={() => setStatus("doing", "bắt đầu sửa")}>Bắt đầu sửa</button>}
          {isLeader && task.assigneeId && task.assigneeId !== "all" && !["submitted", "approved"].includes(task.status) && !task.rescue?.proposal && !["verify_wait"].includes(task.rescue?.state) && <button className="btn btn-outline btn-small" data-track="task_handover" onClick={() => setHandover(true)}>Bàn giao công việc</button>}
        </div>
      )}

      {role !== "teacher" && <EvidenceBlock project={project} task={task} />}
      {handover && <HandoverSheet project={project} task={task} onClose={() => setHandover(false)} />}

      <div ref={rescueRef}><RescuePanel project={project} task={task} onHandoff={() => { setPanel("handoff"); setError(""); }} onCheckin={() => setPanel("checkin")} /></div>

      {panel === "checkin" && <CheckInPanel project={project} task={task} onDone={() => setPanel(null)} />}

      {panel === "handoff" && (
        <form className="panel" onSubmit={submitHandoff}>
          <label>File bài làm</label>
          <div className={`ho-drop ${drag ? "on" : ""}`} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}>
            <input ref={picker} type="file" accept={ACCEPT} hidden aria-label="Chọn file bài làm" onChange={e => { pick(e.target.files[0]); e.target.value = ""; }} />
            {file ? (
              <span className="ho-chip">📎 <b>{file.name}</b> <small>{sizeText(file.size)}</small><button type="button" aria-label="Bỏ file" onClick={() => setFile(null)}>×</button></span>
            ) : (
              <>
                <button type="button" className="btn btn-primary btn-small" onClick={() => picker.current?.click()}>Chọn file từ máy</button>
                <small>hoặc kéo thả file vào đây · Word, PDF, PowerPoint, Excel, ảnh, zip · tối đa 5 MB</small>
              </>
            )}
          </div>
          <label htmlFor="ho-url" style={{ marginTop: 10 }}>Hoặc link kết quả</label>
          <input id="ho-url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://docs.google.com/... (nhớ mở quyền xem)" />
          <label htmlFor="ho-note" style={{ marginTop: 10 }}>Ghi chú cho nhóm trưởng</label>
          <textarea id="ho-note" value={note} onChange={e => setNote(e.target.value)} placeholder="Đã làm gì, còn vướng gì..." />
          {error && <div className="form-error">{error}</div>}
          <div className="modal-actions">
            <button type="button" className="btn btn-outline" onClick={() => setPanel(null)}>Hủy</button>
            <button className="btn btn-primary" disabled={busy}>{sending || (busy ? "Đang gửi…" : "Gửi bàn giao")}</button>
          </div>
        </form>
      )}

      {panel === "review" && (
        <div className="panel">
          {(() => { const snap = (task.handoffs || []).filter(h => h.snapshot).slice(-1)[0]; return snap ? (
            <div className="td-snap"><small>Bản đã gửi duyệt · {snap.snapshot.words} chữ · {formatDateTime(snap.snapshot.at)}</small>
              <div className="td-snap-t">{snap.snapshot.text.split(/\n+/).filter(Boolean).map((p, i) => <p key={i}>{p}</p>)}</div>
              <small>Đây là đúng nội dung thành viên đã gửi – người khác sửa tài liệu sau đó không làm thay đổi bản này.</small>
            </div>
          ) : null; })()}
          {task.handoffs?.length > 0 && (
            <p style={{ marginBottom: 10 }}>
              {latestDraft
                ? <button type="button" className="btn btn-soft" onClick={openDesk}>Đọc bài trong Bàn làm bài</button>
                : <>
                  {task.handoffs[task.handoffs.length - 1].file && <FileLink projectId={project.id} file={task.handoffs[task.handoffs.length - 1].file} className="btn btn-soft" />}
                  {task.handoffs[task.handoffs.length - 1].url && <ExternalLink href={task.handoffs[task.handoffs.length - 1].url} className="btn btn-soft">↗ Mở bản bàn giao mới nhất</ExternalLink>}
                </>}
            </p>
          )}
          {canUse("group_delivery", plan) && <ReviewNotes project={project} task={task} onUse={t => setNote(n => (n ? `${n}\n${t}` : t))} />}
          <label htmlFor="rv-note">Nhận xét</label>
          <textarea id="rv-note" autoFocus value={note} onChange={e => setNote(e.target.value)} placeholder="Bắt buộc khi yêu cầu sửa. VD: Thêm nguồn số liệu cho biểu đồ 2" />
          {error && <div className="form-error">{error}</div>}
          <div className="modal-actions">
            <button type="button" className="btn btn-outline" onClick={() => setPanel(null)}>Hủy</button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => review("changes")}>Yêu cầu sửa</button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => review("approved")}>✓ Duyệt</button>
          </div>
        </div>
      )}

      <h4 className="section-label">Yêu cầu công việc</h4>
      {task.handover && !isDone(task) && <div className="callout callout-purple"><strong>{task.handover.toName} tiếp nhận từ {task.handover.fromName}:</strong> bản nháp và nguồn cũ vẫn nằm trong Bàn làm bài.{task.handover.note ? <> Ghi chú: {task.handover.note}</> : null}</div>}
      {task.status === "help" && task.helpNote && <div className="callout callout-purple"><strong>Gặp khó khăn:</strong> {task.helpNote}{isLeader && <> <button type="button" className="ac-link" onClick={() => { closeModal(); navigate("/rescue"); }}>Xử lý bằng Rescue →</button></>}</div>}
      {lastChange && <div className="callout callout-red"><strong>{leaderName} yêu cầu sửa:</strong> <span className="td-fix">{lastChange.comment || "(không ghi chú)"}</span></div>}
      {task.expectedOutput
        ? <div className="output-box"><span>Đầu ra cần bàn giao</span>{task.expectedOutput}<small className="output-rule">Việc chỉ tính hoàn thành khi đã nộp file/link kết quả và nhóm trưởng duyệt.</small></div>
        : <p className="td-muted">Chưa ghi rõ đầu ra.{isLeader ? " Thêm đầu ra để thành viên biết thế nào là xong." : ` Hỏi ${leaderName} nếu chưa rõ cần làm gì.`}</p>}
      {task.description && <p className="detail-desc">{task.description}</p>}
      {(deps.length > 0 || blockedBy.length > 0) && (
        <div className="dep-box">
          {deps.length > 0 && (
            <div><span className="dep-label">Cần chờ:</span>
              {deps.map(d => <span key={d.id} className={`chip ${isDone(d) ? "chip-ok" : "chip-wait"}`}>{isDone(d) ? "✓" : "…"} {d.title} · {memberName(project, d.assigneeId)}</span>)}
            </div>
          )}
          {due.chip && block.note?.state !== "can_work" && (
            <div className="block-box">
              <p><b>{due.chip}</b> · Hạn gốc {formatDate(task.dueDate)}{block.overdueDays ? ` · Chậm so với kế hoạch: ${block.overdueDays} ngày` : ""}{block.level === "risk" ? " · đầu vào đã quá hạn, việc này chưa tới hạn" : ""}</p>
              {due.detail && <p>{due.detail}</p>}
              <p className="td-muted">ONTA không tính đây là trễ hạn do {ownerName}. Hạn gốc giữ nguyên; nguyên nhân cần thành viên phản hồi và nhóm trưởng xác nhận.</p>
              {block.note?.state && <p>Phản hồi của {ownerName}: <b>{BLOCK_CONFIRM.find(c => c.id === block.note.state)?.label}</b>{block.note.text ? ` – “${block.note.text}”` : ""}</p>}
              {block.note?.leader && <p>Nhóm trưởng xác nhận: <b>{LEADER_DECISIONS.find(c => c.id === block.note.leader.decision)?.label}</b></p>}
              {canWork && !isDone(task) && !block.note?.state && (
                <div className="block-acts"><small>Bạn xác nhận tình trạng:</small>{BLOCK_CONFIRM.map(c => <button key={c.id} className="btn btn-soft btn-small" onClick={() => { const text = c.id === "partial" ? window.prompt("Ghi ngắn phần bạn đã làm được (không bắt buộc):") || "" : ""; saveBlock({ state: c.id, text: text.slice(0, 300), by: user.id, at: new Date().toISOString() }, `xác nhận tình trạng chờ đầu vào của "${task.title}"`, "Đã gửi xác nhận cho nhóm trưởng"); }}>{c.label}</button>)}</div>
              )}
              {isLeader && block.note?.state && !block.note?.leader && (
                <div className="block-acts"><small>Chọn phương án xử lý:</small>{LEADER_DECISIONS.map(c => <button key={c.id} className="btn btn-soft btn-small" onClick={() => saveBlock({ leader: { decision: c.id, by: user.id, at: new Date().toISOString() } }, `xác nhận phương án cho "${task.title}": ${c.label}`, "Đã lưu phương án")}>{c.label}</button>)}</div>
              )}
              {isLeader && !block.note?.state && <p className="td-muted">Đang chờ {ownerName} xác nhận tình trạng.</p>}
            </div>
          )}
          {blockedBy.length > 0 && (
            <div><span className="dep-label">Việc đang chờ việc này:</span>
              {blockedBy.map(d => <span key={d.id} className="chip">{d.title} · {memberName(project, d.assigneeId)}</span>)}
            </div>
          )}
        </div>
      )}
      {isLeader && rs.state === "no_reply" && (
        <div className="noreply-box">
          <p><b>{ownerName} chưa phản hồi yêu cầu cập nhật</b> · gửi {formatDateTime(rs.nudge.at)} · hạn phản hồi {formatDateTime(rs.replyBy)}</p>
          <p className="td-muted">ONTA chưa kết luận {ownerName} bỏ việc: không online hay không cập nhật trên ONTA chưa chắc là không làm. Bạn chọn bước tiếp theo:</p>
          <div className="block-acts">
            <button className="btn btn-soft btn-small" onClick={async () => { const ok = await copyText(`Chào ${ownerName}, mình cần biết tình trạng việc "${task.title}" (hạn ${formatDate(task.dueDate)}). Bạn đang làm, bị chặn, cần hỗ trợ hay không thể tiếp tục? Trả lời trên ONTA hoặc nhắn lại mình nhé.`); notify(ok ? "Đã sao chép tin nhắn – gửi qua Zalo / điện thoại" : "Không sao chép được", ok ? "success" : "error"); }}>Liên hệ trực tiếp</button>
            <button className="btn btn-soft btn-small" onClick={() => actions.extendReply(project, task, 24)}>Gia hạn phản hồi 24 giờ</button>
            <button className="btn btn-soft btn-small" onClick={() => { closeModal(); navigate(`/projects/${project.id}?tab=rescue&task=${task.id}`); }}>Chia nhỏ phần việc</button>
            <button className="btn btn-primary btn-small" onClick={() => setShowPkg(v => !v)}>Đề xuất bàn giao</button>
          </div>
          {showPkg && (
            <div className="pkg">
              <b>Gói bàn giao – người nhận sẽ thấy</b>
              <ul>{pkg.saved.map(x => <li key={x}>✓ {x}</li>)}{!pkg.saved.length && <li>Chưa có dữ liệu nào lưu trên ONTA.</li>}</ul>
              <b>Chưa thể xác minh</b>
              <ul>{pkg.unknown.map(x => <li key={x}>? {x}</li>)}</ul>
              <p className="td-muted">Người được đề xuất phải đồng ý mới tính là đã bàn giao. Mở Cứu tiến độ để chọn người nhận.</p>
              <button className="btn btn-primary btn-small" onClick={() => { closeModal(); navigate(`/projects/${project.id}?tab=rescue&task=${task.id}`); }}>Chọn người nhận →</button>
            </div>
          )}
        </div>
      )}
      <Checklist project={project} task={task} canEdit={isLeader || canWork} canTick={canWork && !isDone(task)} />

      <h4 className="section-label">Tiến độ thực hiện</h4>
      <p className="td-progress"><b>{summary.label}</b> · {summary.files} tài liệu đính kèm{task.checkpointDate ? ` · Mốc nháp ${formatDate(task.checkpointDate)}` : ""}</p>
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

      <div className="td-tabs" role="tablist">
        {[["docs", `Tài liệu (${summary.files})`], ["comments", `Bình luận (${comments.length})`], ["history", "Lịch sử"]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === "docs" && (
        <div className="td-docs">
          {task.link && <ExternalLink href={task.link}>↗ Tài liệu của việc này ({linkKind(task.link)})</ExternalLink>}
          {materials.map(m => <ExternalLink key={m.id} href={m.url}>↗ {m.name}</ExternalLink>)}
          {(task.handoffs || []).filter(h => h.file).map(h => <span key={h.id} className="td-file"><FileLink projectId={project.id} file={h.file} /><small>{memberName(project, h.by)} nộp · {formatDateTime(h.at)}</small></span>)}
          {!summary.files && <p className="td-muted">Chưa có tài liệu đính kèm. Tài liệu chung của nhóm nằm ở tab Tài liệu.</p>}
        </div>
      )}
      {tab === "comments" && (
        <div className="td-comments">
          {comments.map(c => <div key={c.id} className="td-comment"><Avatar name={memberName(project, c.by)} id={c.by} size={26} /><div><b>{memberName(project, c.by)}</b><small> · {formatDateTime(c.at)}</small><p>{c.text}</p></div></div>)}
          {!comments.length && <p className="td-muted">Chưa có bình luận. Hỏi hoặc góp ý ngay tại đây để nhóm không phải tìm lại trong Zalo.</p>}
          <form onSubmit={sendComment}>
            <input value={comment} onChange={e => setComment(e.target.value)} placeholder="Viết bình luận" aria-label="Viết bình luận" />
            <button className="btn btn-primary btn-small" disabled={busy || !comment.trim()}>Gửi</button>
          </form>
        </div>
      )}
      {tab === "history" && <HandoffTimeline project={project} task={task} />}

      {isLeader && (
        <details className="td-more">
          <summary>Thao tác khác</summary>
          <div>
            {!isDone(task) && task.assigneeId && task.assigneeId !== "all" && task.status !== "submitted" && <NudgeButton project={project} task={task} small={false} />}
            {task.status === "approved" && <button className="btn btn-outline btn-small" disabled={busy} onClick={() => setStatus("doing", "mở lại")}>Mở lại việc</button>}
            <button className="btn btn-outline btn-small" onClick={() => openModal("taskForm", { project, task })}>Sửa việc</button>
            <button className="btn btn-outline btn-small td-del" onClick={() => {
              if (window.confirm(`Xoá công việc "${task.title}"?`)) actions.deleteTask(project, task).then(onClose);
            }}>Xoá việc</button>
          </div>
        </details>
      )}
      {!canWork && !isLeader && role !== "teacher" && <p className="muted-note">Bạn chỉ xem được việc này vì đây không phải việc được giao cho bạn.</p>}
    </div>
  );
}
