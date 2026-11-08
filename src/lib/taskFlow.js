// Luồng làm bài nhóm: giao việc → làm bài → nộp → duyệt/sửa → hoàn thành.
// Hàm thuần: mỗi trạng thái + vai trò chỉ có một bước tiếp theo rõ ràng.

export const FLOW_STEPS = ["Giao việc", "Làm bài", "Nộp", "Duyệt / sửa", "Hoàn thành"];

/** Vị trí hiện tại trên luồng. Bị yêu cầu sửa thì quay lại bước Làm bài. */
export function flowIndex(task) {
  return { todo: 0, doing: 1, help: 1, changes: 1, submitted: 3, approved: 4 }[task.status] ?? 0;
}

/** Rút lại được khi bài chưa duyệt, kể cả người được giao việc chung. */
export const canWithdraw = (task, canWork) => canWork && task.status === "submitted";

/** Huỷ yêu cầu sửa khi thành viên chưa nộp lại; giữ dấu vết bằng một sự kiện huỷ. */
export function canCancelChanges(task) {
  const reviews = task.reviews || [];
  const last = reviews[reviews.length - 1];
  if (task.status !== "changes" || last?.decision !== "changes") return false;
  return !(task.handoffs || []).some(h => h.at > last.at);
}

/** Bước tiếp theo theo trạng thái và vai trò. action: start | submit | review | null. */
export function nextStep({ task, isLeader, canWork, leaderName, ownerName }) {
  const { status } = task;
  if (status === "approved") return { tone: "done", title: "Việc đã hoàn thành", text: `${leaderName} đã duyệt phần này.`, action: null };
  if (status === "submitted") {
    if (isLeader) return { tone: "act", title: "Bài đang chờ bạn duyệt", text: `${ownerName} đã nộp. Mở bài, rồi duyệt hoặc yêu cầu sửa.`, action: "review" };
    if (canWork) return { tone: "wait", title: `Đã nộp, đang chờ ${leaderName} duyệt`, text: "Bạn chưa cần làm gì thêm. Nộp nhầm thì rút lại được trước khi được duyệt.", action: null };
    return { tone: "wait", title: `Đang chờ ${leaderName} duyệt`, text: `${ownerName} đã nộp bài.`, action: null };
  }
  if (canWork) {
    if (status === "changes") return { tone: "fix", title: "Cần sửa rồi nộp lại", text: "Xem yêu cầu sửa bên dưới, sửa xong thì nộp lại.", action: "submit", label: "Nộp lại bản đã sửa" };
    if (status === "todo") return { tone: "act", title: "Bạn vừa được giao việc này", text: "Đọc yêu cầu bên dưới rồi bắt đầu. Vướng ở đâu thì báo cần hỗ trợ.", action: "start" };
    if (status === "help") return { tone: "wait", title: "Đã báo cần hỗ trợ", text: `Đang chờ ${leaderName} phản hồi. Bạn vẫn nộp được khi làm xong.`, action: "submit", label: "Nộp kết quả" };
    return { tone: "act", title: "Đang thực hiện", text: "Làm xong thì nộp link kết quả. Chưa xong thì cập nhật tiến độ để nhóm nắm được.", action: "submit", label: "Nộp kết quả" };
  }
  if (status === "help") return { tone: "fix", title: `${ownerName} đang cần hỗ trợ`, text: "Xem vướng mắc bên dưới để xử lý.", action: null };
  if (status === "changes") return { tone: "wait", title: `Đang chờ ${ownerName} sửa`, text: "Yêu cầu sửa đã được gửi.", action: null };
  return { tone: "wait", title: `${ownerName} đang phụ trách`, text: "Chưa có bài nộp.", action: null };
}

/** Việc này đang có gì: dùng cho phần Tiến độ thực hiện. */
export function progressSummary(task, materials = []) {
  const submissions = (task.handoffs || []).length;
  const files = (task.link ? 1 : 0) + materials.length + (task.handoffs || []).filter(h => h.file).length;
  return { submissions, files, label: submissions ? `Đã nộp ${submissions} lần` : "Chưa nộp" };
}
