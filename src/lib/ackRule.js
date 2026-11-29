// One-Tap Check-in – quy tắc dùng chung (giao diện, Daily Focus, nhịp nhóm, kiểm thử).
// Chỉ hỏi với việc giao từ khi có tính năng này – không bắt người dùng cũ xác nhận hàng loạt việc cũ.
export const ACK_SINCE = "2026-11-29";

/** Việc cần người được giao xác nhận: người KHÁC giao cho đúng người này, chưa xác nhận, chưa bắt đầu / nộp. */
export const needsAckOf = (task, uid, project) => Boolean(task && uid) && task.assigneeId === uid && uid !== "all" && !task.ack && task.status === "todo" && !task.final && task.claimedBy !== uid
  && (task.createdBy || project?.leaderId) !== uid && String(task.assignedAt || task.createdAt || "") >= ACK_SINCE
  && !(task.handoffs || []).length && !(task.checkins || []).length;
