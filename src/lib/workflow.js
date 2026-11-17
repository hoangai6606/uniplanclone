// ONTA Work V3 – Managed Workflow (gói Plus/Pro, đặc tả IV chế độ C, V.2 Workflow Studio + Approval Center).
// - Quy trình (kind "workflow") có phiên bản; việc chạy theo quy trình CHỤP LẠI định nghĩa lúc tạo (flow), sửa quy trình sau không ảnh hưởng.
// - Mỗi thời điểm 1 người chịu trách nhiệm chính: người phụ trách bước hiện tại (assigneeId).
// - Duyệt nhiều cấp theo thứ tự: approverId luôn là người duyệt của cấp hiện tại; đủ cấp mới sang bước sau.
// - Bản bàn giao đánh số theo từng bước; quyết định gắn đúng 1 bản (deliverableId).
// firestore.rules kiểm tra: chỉ người duyệt cấp hiện tại ra quyết định; chỉ người duyệt cấp cuối (hoặc người làm ở bước không cần duyệt) chuyển bước.

import { localDay } from "./workTask.js";

export const WF_LIMITS = { steps: 10, approvers: 3, name: 80 };
const sid = i => `s${i + 1}`;

/** Chuẩn hoá + kiểm tra quy trình. Ném lỗi nếu chưa hợp lệ. */
export function cleanTemplate({ name, steps }) {
  const n = String(name || "").trim();
  if (!n) throw new Error("Đặt tên quy trình – VD: Thiết kế cho khách hàng");
  const list = (steps || []).map(s => ({ ...s, name: String(s.name || "").trim() })).filter(s => s.name);
  if (list.length < 2) throw new Error("Quy trình cần ít nhất 2 bước. Việc 1 bước hãy dùng Standard Task.");
  if (list.length > WF_LIMITS.steps) throw new Error(`Tối đa ${WF_LIMITS.steps} bước.`);
  return {
    name: n.slice(0, WF_LIMITS.name),
    steps: list.map((s, i) => {
      const approvers = [...new Set((s.approvers || []).filter(Boolean))];
      if (approvers.length > WF_LIMITS.approvers) throw new Error(`Bước “${s.name}”: tối đa ${WF_LIMITS.approvers} cấp duyệt.`);
      return { id: s.id || sid(i), name: s.name.slice(0, WF_LIMITS.name), ownerId: s.ownerId || "", output: Boolean(s.output) || approvers.length > 0, approvers };
    })
  };
}

/** Lưu quy trình mới / phiên bản mới. */
export function templateRecord(tpl, prev, { by, now = new Date().toISOString() }) {
  const t = cleanTemplate(tpl);
  return prev ? { ...t, version: (prev.version || 1) + 1, updatedBy: by, updatedAt: now } : { kind: "workflow", ...t, version: 1, active: true, by, createdAt: now };
}

/** Tạo việc chạy theo quy trình: chụp lại định nghĩa. */
export function startFlow(tpl, base) {
  const steps = cleanTemplate(tpl).steps.map(s => ({ ...s, ownerId: (base.owners && base.owners[s.id]) || s.ownerId || "" }));
  if (steps.some(s => !s.ownerId)) throw new Error("Chọn người phụ trách cho mọi bước.");
  const { owners, ...rest } = base;
  return { ...rest, mode: "managed", flow: { wfId: tpl.id, name: tpl.name, version: tpl.version || 1, steps }, stepIdx: 0, level: 0, assigneeId: steps[0].ownerId, approverId: "", status: "todo", stepLog: [] };
}

export const stepOf = issue => issue?.flow?.steps?.[issue.stepIdx || 0] || null;
export const isLastStep = issue => (issue.stepIdx || 0) >= (issue.flow?.steps?.length || 1) - 1;

/** Bản bàn giao + quyết định của 1 bước. */
export function stepVersions(items, issueId, stepId) {
  const dels = items.filter(x => x.kind === "deliverable" && x.issueId === issueId && x.stepId === stepId).sort((a, b) => a.v - b.v);
  const aps = items.filter(x => x.kind === "approval" && x.issueId === issueId && x.stepId === stepId);
  return dels.map(d => ({ ...d, decisions: aps.filter(a => a.deliverableId === d.id).sort((a, b) => (a.level ?? 0) - (b.level ?? 0)) }));
}

/** Chuyển sang bước sau (hoặc hoàn thành nếu là bước cuối). */
function advance(issue, by, now) {
  const step = stepOf(issue);
  const log = [...(issue.stepLog || []), { stepId: step.id, name: step.name, by, ownerId: issue.assigneeId, at: now }];
  if (isLastStep(issue)) return { status: "done", doneAt: localDay(now), approverId: "", level: 0, stepLog: log, approvedAt: now };
  const next = issue.flow.steps[issue.stepIdx + 1];
  return { stepIdx: issue.stepIdx + 1, assigneeId: next.ownerId, approverId: "", level: 0, status: "todo", stepLog: log };
}

/** Người phụ trách bước nộp kết quả (bước cần đầu ra) hoặc hoàn thành bước (không cần duyệt, không cần đầu ra). */
export function submitStep(issue, items, { by, note = "", link = "", now = new Date().toISOString() }) {
  const step = stepOf(issue);
  if (!step) throw new Error("Việc không chạy theo quy trình.");
  if (issue.status === "done") throw new Error("Việc đã hoàn thành.");
  if (by !== issue.assigneeId) throw new Error(`Bước “${step.name}” do người phụ trách bước nộp.`);
  if (!step.output) return { deliverable: null, patch: advance(issue, by, now) };
  if (!note.trim() && !link.trim()) throw new Error("Ghi chú hoặc đường dẫn kết quả – cần ít nhất một.");
  const vs = stepVersions(items, issue.id, step.id);
  const last = vs[vs.length - 1];
  if (last && issue.status === "review") throw new Error(`Bản V${last.v} của bước này đang chờ duyệt.`);
  const v = (last?.v || 0) + 1;
  const deliverable = { kind: "deliverable", issueId: issue.id, stepId: step.id, stepIdx: issue.stepIdx, v, by, at: now, note: note.trim(), link: link.trim() };
  const patch = step.approvers.length
    ? { status: "review", approverId: step.approvers[0], level: 0, submittedAt: now }
    : advance(issue, by, now);
  return { deliverable, patch };
}

/** Người duyệt cấp hiện tại quyết định. */
export function decideStep(issue, deliverable, { decision, comment = "", by, now = new Date().toISOString() }) {
  const step = stepOf(issue);
  if (!step || issue.status !== "review") throw new Error("Bước này không chờ duyệt.");
  if (by !== issue.approverId) throw new Error("Bạn không phải người duyệt cấp hiện tại.");
  if (!["approved", "changes", "rejected"].includes(decision)) throw new Error("Quyết định không hợp lệ.");
  if (!deliverable || deliverable.stepId !== step.id) throw new Error("Không tìm thấy bản bàn giao của bước này.");
  if (decision !== "approved" && !comment.trim()) throw new Error("Ghi rõ cần sửa gì để người làm biết.");
  const level = issue.level || 0;
  const approval = { kind: "approval", issueId: issue.id, deliverableId: deliverable.id, stepId: step.id, stepIdx: issue.stepIdx, level, levels: step.approvers.length, v: deliverable.v, decision, comment: comment.trim(), by, at: now };
  let patch;
  if (decision !== "approved") patch = { status: "changes", approverId: "", level: 0, reworkCount: (issue.reworkCount || 0) + 1, reworkAt: now };
  else if (level + 1 < step.approvers.length) patch = { approverId: step.approvers[level + 1], level: level + 1 };
  else patch = advance(issue, by, now);
  return { approval, patch };
}

/** Trạng thái từng bước để vẽ thanh tiến trình. */
export function stepStates(issue) {
  return (issue.flow?.steps || []).map((s, i) => ({
    ...s,
    state: issue.status === "done" || i < issue.stepIdx ? "done" : i === issue.stepIdx ? (issue.status === "review" ? "review" : issue.status === "changes" ? "changes" : "current") : "todo"
  }));
}
