// ONTA Work V3 – lõi Task / Deliverable / Approval (đặc tả mục IV, VII.3, XIII).
// - Task (kind "issue"), Deliverable (kind "deliverable"), Approval (kind "approval") là 3 bản ghi tách biệt.
// - Mỗi quyết định duyệt gắn đúng 1 phiên bản (deliverableId). Không dùng quyết định của V2 cho V3.
// - 4 trạng thái độc lập: tiến độ, trở ngại, phê duyệt, deadline.
// Máy chủ (firestore.rules) kiểm tra: chỉ người duyệt được tạo Approval; Deliverable/Approval/Event không sửa, không xoá;
// việc Standard chỉ "Hoàn thành" qua người duyệt.

export const MODES = {
  quick: { id: "quick", label: "Quick Task", short: "Việc nhanh", tier: "free", text: "Việc nhanh, thường ngày – chỉ cần tên, người phụ trách, hạn. Người làm tự đánh dấu hoàn thành.", example: "Cập nhật bảng giá sản phẩm trước 17 giờ" },
  standard: { id: "standard", label: "Standard Task", short: "Có bàn giao", tier: "free", text: "Có yêu cầu đầu ra, checklist, tài liệu. Người làm nộp bản bàn giao, người duyệt chấp nhận hoặc yêu cầu sửa.", example: "Thiết kế banner quảng cáo cho chiến dịch tháng 12" },
  managed: { id: "managed", label: "Managed Workflow", short: "Quy trình nhiều bước", tier: "plus", text: "Nhiều bước, nhiều người phụ trách, điều kiện chuyển bước và phê duyệt.", example: "Tiếp nhận brief → Viết nội dung → Thiết kế → Duyệt → Xuất bản" }
};
/** Việc tạo trước V3 không có mode: coi là Quick để không đổi cách làm cũ. */
export const modeOf = i => (i?.mode === "standard" || i?.mode === "managed" ? i.mode : "quick");

export const PROGRESS = {
  backlog: "Chưa làm", todo: "Chưa làm", doing: "Đang làm", review: "Chờ duyệt", changes: "Cần sửa", done: "Hoàn thành"
};
export const DECISIONS = {
  approved: { label: "Được duyệt", tone: "ok" },
  changes: { label: "Yêu cầu sửa", tone: "warn" },
  rejected: { label: "Từ chối", tone: "bad" }
};

/** Ngày theo giờ địa phương của một thời điểm ISO (doneAt, kỳ đo dùng ngày địa phương, không dùng ngày UTC). */
export const localDay = iso => { if (!iso) return ""; if (String(iso).length <= 10) return String(iso); const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const ms = s => (s ? Date.parse(s.length <= 10 ? `${s}T23:59:59` : s) : NaN);
const dayDiff = (due, today) => Math.round((Date.parse(`${due}T00:00:00`) - Date.parse(`${today}T00:00:00`)) / 86400000);

/** Người duyệt: người được chỉ định, nếu không có thì chủ workspace. */
export const approverIdOf = (issue, ownerId) => issue?.approverId || ownerId;

/** Các phiên bản bàn giao của 1 việc, mỗi bản kèm ĐÚNG quyết định của chính nó (hoặc null). */
export function versionsOf(items, issueId) {
  const dels = items.filter(x => x.kind === "deliverable" && x.issueId === issueId).sort((a, b) => a.v - b.v);
  const aps = items.filter(x => x.kind === "approval" && x.issueId === issueId);
  return dels.map(d => ({ ...d, decision: aps.filter(a => a.deliverableId === d.id).sort((a, b) => (a.at < b.at ? 1 : -1))[0] || null }));
}

/** 4 trạng thái độc lập của một việc. */
export function dimensionsOf(issue, items, today) {
  const vs = versionsOf(items, issue.id);
  const last = vs[vs.length - 1];
  const progress = PROGRESS[issue.status] || "Chưa làm";
  const blocker = issue.status === "done" || !issue.blocked ? "normal" : issue.blockHandlerId ? "handling" : "blocked";
  const approval = issue.mode === "managed"
    ? ({ review: "pending", changes: "changes", done: "approved" }[issue.status] || "none")
    : !last ? (issue.status === "review" ? "pending" : "none") : last.decision ? last.decision.decision : "pending";
  let deadline = "none";
  if (issue.due) {
    if (issue.status === "done") deadline = issue.doneAt && issue.doneAt > issue.due ? "late_done" : "ok";
    else {
      const n = dayDiff(issue.due, today);
      deadline = n < 0 ? "late" : (n <= 1 && issue.status !== "review") || (n <= 2 && ["backlog", "todo"].includes(issue.status)) ? "risk" : "ok";
    }
  }
  return { progress, blocker, approval, deadline, versions: vs, last };
}
export const BLOCKER_LABEL = { normal: "Bình thường", blocked: "Bị chặn", handling: "Đang xử lý trở ngại" };
export const APPROVAL_LABEL = { none: "Chưa bàn giao", pending: "Chờ duyệt", approved: "Được duyệt", changes: "Yêu cầu sửa", rejected: "Từ chối" };
export const DEADLINE_LABEL = { none: "Không có hạn", ok: "Đúng kế hoạch", risk: "Có nguy cơ trễ", late: "Quá hạn", late_done: "Xong sau hạn" };

/** Kiểm tra chuyển trạng thái (kéo thả / chọn). Trả về thông báo lỗi hoặc "". */
export function moveCheck(issue, to, uid, approverId) {
  if (to === issue.status) return "";
  if (modeOf(issue) === "managed" && to !== "doing") return "Việc theo quy trình chuyển bước bằng nút trong chi tiết việc (Nộp kết quả bước / Duyệt).";
  if (modeOf(issue) === "standard") {
    if (to === "done" && uid !== approverId) return "Việc có bàn giao chỉ hoàn thành khi người duyệt chấp nhận bản bàn giao. Mở việc → Bàn giao kết quả.";
    if (to === "review") return "Mở việc → bấm “Bàn giao kết quả” để nộp bản bàn giao (có ghi chú, tệp / link) rồi mới chờ duyệt.";
  }
  return "";
}

/** Nộp bản bàn giao mới. Trả về { deliverable, patch } để ghi; ném lỗi nếu chưa đủ. */
export function submitPlan(issue, items, { by, note = "", link = "", now = new Date().toISOString() }) {
  if (by !== issue.assigneeId) throw new Error("Chỉ người phụ trách việc này được nộp bản bàn giao.");
  if (issue.status === "done") throw new Error("Việc đã hoàn thành.");
  if (!note.trim() && !link.trim()) throw new Error("Ghi chú hoặc đường dẫn kết quả – cần ít nhất một.");
  const vs = versionsOf(items, issue.id);
  if (vs.length && !vs[vs.length - 1].decision) throw new Error(`Bản V${vs[vs.length - 1].v} đang chờ duyệt – chờ người duyệt phản hồi trước khi nộp bản mới.`);
  const open = (issue.checklist || []).filter(c => !c.done);
  const v = (vs[vs.length - 1]?.v || 0) + 1;
  return {
    deliverable: { kind: "deliverable", issueId: issue.id, v, by, at: now, note: note.trim(), link: link.trim(), openChecklist: open.map(c => c.text) },
    patch: { status: "review", submittedAt: now, ...(issue.startedAt ? {} : { startedAt: now }) }
  };
}

/** Quyết định cho ĐÚNG một phiên bản. */
export function decidePlan(issue, deliverable, { decision, comment = "", by, approverId, now = new Date().toISOString() }) {
  if (by !== approverId) throw new Error("Bạn không phải người duyệt của việc này.");
  if (!DECISIONS[decision]) throw new Error("Quyết định không hợp lệ.");
  if (!deliverable || deliverable.issueId !== issue.id) throw new Error("Không tìm thấy bản bàn giao.");
  if (deliverable.decision) throw new Error(`V${deliverable.v} đã có quyết định.`);
  if (decision !== "approved" && !comment.trim()) throw new Error("Ghi rõ cần sửa gì để người làm biết.");
  const approval = { kind: "approval", issueId: issue.id, deliverableId: deliverable.id, v: deliverable.v, decision, comment: comment.trim(), by, at: now };
  const patch = decision === "approved"
    ? { status: "done", doneAt: localDay(now), approvedBy: by, approvedAt: now, finalDeliverableId: deliverable.id }
    : { status: "changes", reworkCount: (issue.reworkCount || 0) + 1, reworkAt: now };
  return { approval, patch };
}

/** Đổi hạn phải có lịch sử. */
export function dueChange(issue, newDue, { by, reason = "", now = new Date().toISOString() }) {
  if ((issue.due || "") === (newDue || "")) return {};
  return { due: newDue, dueLog: [...(issue.dueLog || []), { from: issue.due || "", to: newDue || "", by, at: now, reason: reason.trim() }] };
}

/** Giới hạn gói Free (đặc tả V.1): 5 thành viên, 3 dự án đang hoạt động, 250 việc chưa đóng. */
export const FREE_LIMITS = { members: 5, projects: 3, open: 250 };
export function limitsOf({ members, items, tier }) {
  if (tier && tier !== "free") return [];
  const projects = items.filter(i => i.kind === "project" && !i.archived).length;
  const open = items.filter(i => i.kind === "issue" && i.status !== "done").length;
  return [
    ["members", members.length, FREE_LIMITS.members, "thành viên"],
    ["projects", projects, FREE_LIMITS.projects, "dự án đang hoạt động"],
    ["open", open, FREE_LIMITS.open, "việc chưa đóng"]
  ].filter(([, n, max]) => n >= max).map(([id, n, max, label]) => ({ id, n, max, label, over: n > max }));
}

/** Thời gian từ khi nộp tới khi có quyết định (giờ) – cho Approval Turnaround. */
export const turnaroundH = (d, a) => (d && a ? Math.max(0, (ms(a.at) - ms(d.at)) / 3600000) : null);
