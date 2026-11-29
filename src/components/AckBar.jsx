// One-Tap Check-in: người được giao việc phản hồi bằng 1 chạm – Đã nhận · Cần hỗ trợ · Không thể nhận (trả phần về chỗ trống).
// Thay cho việc bắt khai % tiến độ không căn cứ ngay từ đầu; nhóm trưởng thấy ai đã xác nhận để biết việc có người làm thật.
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { memberName } from "../lib/task.js";
import { formatDateTime } from "../lib/date.js";
import { isOpenPart } from "../lib/mission.js";
import { needsAckOf } from "../lib/ackRule.js";

export { ACK_SINCE } from "../lib/ackRule.js";
export const needsAck = needsAckOf;

export default function AckBar({ project, task, compact = false, onDone }) {
  const { user, actions } = useApp();
  const [mode, setMode] = useState(null); // null | "help" | "cant"
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async fn => { setBusy(true); try { await fn(); setMode(null); setNote(""); onDone?.(); } catch { /* đã báo lỗi */ } finally { setBusy(false); } };
  const leader = project.leaderId === user.id;

  // Phần còn trống: thành viên nhận ngay tại đây
  if (isOpenPart(task) && project.members?.[user.id]?.role === "member") {
    return (
      <div className={`ack ${compact ? "compact" : ""}`}>
        <span className="ack-t"><b>Phần này chưa có người nhận</b><small>Nhận để bắt đầu – nhóm trưởng được báo ngay.</small></span>
        <div className="ack-a"><button className="btn btn-primary btn-small" disabled={busy} onClick={() => run(() => actions.claimPart(project, task))}>Nhận phần này</button></div>
      </div>
    );
  }

  // Nhóm trưởng xem việc của người khác: đã xác nhận chưa
  if (task.assigneeId && task.assigneeId !== "all" && task.assigneeId !== user.id) {
    if (!leader || compact) return null;
    const who = memberName(project, task.assigneeId);
    if (task.ack?.state === "ok") return <p className="ack-seen ok">✓ {who} đã {task.ack.via === "claim" ? "tự nhận phần này" : "xác nhận nhận việc"} · {formatDateTime(task.ack.at)}</p>;
    if (task.ack?.state === "help") return <p className="ack-seen help">{who} cần hỗ trợ để bắt đầu{task.ack.note ? `: “${task.ack.note}”` : ""} · {formatDateTime(task.ack.at)}</p>;
    if (needsAck(task, task.assigneeId, project)) return <p className="ack-seen wait">{who} chưa xác nhận đã nhận việc này.</p>;
    return null;
  }

  if (!needsAck(task, user.id, project)) return null;
  const by = memberName(project, task.createdBy || project.leaderId);
  return (
    <div className={`ack ${compact ? "compact" : ""}`} aria-label="Xác nhận nhận việc">
      <span className="ack-t"><b>{compact ? task.title : "Bạn nhận việc này chứ?"}</b><small>{by} giao cho bạn{task.dueDate ? ` · hạn ${task.dueDate.slice(8, 10)}/${task.dueDate.slice(5, 7)}` : ""} – trả lời 1 chạm để nhóm biết.</small></span>
      {!mode && (
        <div className="ack-a">
          <button className="btn btn-primary btn-small" disabled={busy} onClick={() => run(() => actions.ackTask(project, task, "ok"))}>✓ Đã nhận</button>
          <button className="btn btn-outline btn-small" disabled={busy} onClick={() => setMode("help")}>Cần hỗ trợ</button>
          <button className="btn btn-outline btn-small" disabled={busy} onClick={() => setMode("cant")}>Không thể nhận</button>
        </div>
      )}
      {mode && (
        <form className="ack-f" onSubmit={e => { e.preventDefault(); if (mode === "cant" && !note.trim()) return; run(() => (mode === "help" ? actions.ackTask(project, task, "help", note.trim()) : actions.returnTask(project, task, note.trim()))); }}>
          <label htmlFor={`ack-${task.id}`}>{mode === "help" ? "Bạn cần hỗ trợ gì? (không bắt buộc)" : "Vì sao bạn không nhận được? (nhóm trưởng sẽ giao lại)"}</label>
          <input id={`ack-${task.id}`} autoFocus value={note} maxLength={200} onChange={e => setNote(e.target.value)} placeholder={mode === "help" ? "VD: chưa hiểu yêu cầu phần này" : "VD: trùng lịch thi, nhận phần khác được"} />
          <div className="ack-a">
            <button className="btn btn-primary btn-small" disabled={busy || (mode === "cant" && !note.trim())}>{mode === "help" ? "Báo cần hỗ trợ" : "Trả lại phần này"}</button>
            <button type="button" className="btn btn-outline btn-small" onClick={() => { setMode(null); setNote(""); }}>Quay lại</button>
          </div>
        </form>
      )}
    </div>
  );
}
