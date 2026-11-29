// Daily Focus – "một việc nên làm ngay": khi mở ONTA, chọn ĐÚNG MỘT hành động có ý nghĩa nhất cho người này,
// thay vì bắt họ tự đi tìm trong lịch, bảng việc, thông báo. Thứ tự ưu tiên = cái gì đang chặn người khác trước.
// Hàm thuần (test được), không đọc DOM.
import { needsAckOf } from "./ackRule.js";
import { isOpenPart } from "./mission.js";
import { memberName, roleOf } from "./task.js";

const workerCount = p => Object.values(p.members || {}).filter(m => m.role !== "teacher").length;

/**
 * input: { userId, projects, tasksByProject, joinRequests: {pid:[req]}, today }
 * → { kind, title, why, cta, projectId, taskId?, req? } | null
 * kind: ack | approve | review | changes | claim | invite | null (để màn hình tự hiện "Tiếp tục làm")
 */
export function nextAction({ userId, projects = [], tasksByProject = {}, joinRequests = {}, today }) {
  const live = projects.filter(p => !p.dissolvedAt && roleOf(p, userId) !== "teacher");
  const all = live.flatMap(p => (tasksByProject[p.id] || []).map(t => ({ p, t })));
  // 1. Việc mới được giao, chưa xác nhận → nhóm trưởng đang chờ biết có người làm
  const ack = all.find(({ p, t }) => needsAckOf(t, userId, p));
  if (ack) return { kind: "ack", projectId: ack.p.id, taskId: ack.t.id, title: `Xác nhận việc mới: “${ack.t.title}”`, why: `${memberName(ack.p, ack.t.createdBy || ack.p.leaderId)} giao cho bạn · ${ack.p.name}`, cta: "Trả lời 1 chạm" };
  // 2. Nhóm trưởng: có người xin vào nhóm → họ đang đợi để bắt đầu
  for (const p of live.filter(x => x.leaderId === userId)) {
    const r = (joinRequests[p.id] || [])[0];
    if (r) { const want = r.part && (tasksByProject[p.id] || []).find(t => t.id === r.part); return { kind: "approve", projectId: p.id, req: r, title: `${r.name} xin vào “${p.name}”`, why: want ? `Muốn nhận “${want.title}” – duyệt để bạn ấy bắt đầu` : "Duyệt để bạn ấy bắt đầu làm", cta: "Xem & duyệt" }; }
  }
  // 3. Nhóm trưởng: bài chờ duyệt (người nộp đang chờ kết quả)
  const rev = all.filter(({ p, t }) => p.leaderId === userId && t.status === "submitted").sort((a, b) => String(a.t.dueDate || "9").localeCompare(String(b.t.dueDate || "9")))[0];
  if (rev) return { kind: "review", projectId: rev.p.id, taskId: rev.t.id, title: `Duyệt bài của ${memberName(rev.p, rev.t.assigneeId)}`, why: `“${rev.t.title}” · ${rev.p.name}`, cta: "Kiểm tra & duyệt" };
  // 4. Bài của mình bị yêu cầu sửa
  const fix = all.find(({ t }) => t.assigneeId === userId && t.status === "changes");
  if (fix) return { kind: "changes", projectId: fix.p.id, taskId: fix.t.id, title: `Sửa theo góp ý: “${fix.t.title}”`, why: `Nhóm trưởng yêu cầu sửa · ${fix.p.name}`, cta: "Xem góp ý" };
  // 5. Nhóm còn phần trống mà mình chưa có phần nào đang làm trong nhóm đó
  for (const p of live) {
    const tasks = tasksByProject[p.id] || [];
    const open = tasks.filter(isOpenPart);
    const mine = tasks.some(t => t.assigneeId === userId && !t.final && !["approved"].includes(t.status));
    if (open.length && !mine && p.members?.[userId]?.role === "member") return { kind: "claim", projectId: p.id, title: `Chọn phần của bạn trong “${p.name}”`, why: `Còn ${open.length} phần chưa có người nhận`, cta: "Chọn phần" };
  }
  // 6. Nhóm trưởng: nhóm còn 1 mình và còn phần trống → gửi link mời
  const lonely = live.find(p => p.leaderId === userId && workerCount(p) <= 1 && (tasksByProject[p.id] || []).some(isOpenPart));
  if (lonely) return { kind: "invite", projectId: lonely.id, title: `Mời nhóm vào “${lonely.name}”`, why: "Gửi link vào nhóm Zalo – mỗi bạn tự chọn phần mình làm", cta: "Gửi link mời" };
  return null;
}

/** Nhịp nhóm (Group Pulse): một dòng – hôm nay nhóm có gì đã xong, gì đang chờ, ai cần phản hồi. Không xếp hạng ai. */
export function groupPulse(project, tasks = [], today) {
  const live = tasks.filter(t => !t.deferred);
  const parts = [];
  const n = (k, label) => { if (k) parts.push(`${k} ${label}`); };
  n(live.filter(t => t.status === "approved" && String(t.reviews?.slice(-1)[0]?.at || "").slice(0, 10) === today).length, "phần được duyệt hôm nay");
  n(live.filter(t => t.status === "submitted").length, "phần chờ duyệt");
  n(live.filter(t => t.status === "help" || t.ack?.state === "help").length, "người cần hỗ trợ");
  n(live.filter(isOpenPart).length, "phần chưa ai nhận");
  n(live.filter(t => needsAckOf(t, t.assigneeId, project)).length, "việc chưa được xác nhận");
  const late = live.filter(t => t.dueDate && t.dueDate < today && !["submitted", "approved"].includes(t.status) && t.assigneeId).length;
  n(late, "việc quá hạn");
  return parts;
}
