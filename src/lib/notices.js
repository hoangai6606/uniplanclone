// Thông báo trong app (Education) cho các sự kiện cần người dùng biết hoặc xử lý – tính từ dữ liệu nhóm thật.
// Bổ sung cho chuông thông báo: được giao việc, được duyệt, đề nghị chuyển việc cho mình, thành viên báo khó khăn,
// nhóm trưởng đã hỗ trợ, cần chọn nguyên nhân. Mục "để biết" ẩn sau khi xem (seen); mục "cần xử lý" ẩn khi đã xử lý.
import { CAUSES } from "./rescueFlow.js";
import { roleOf, memberName } from "./task.js";

const DAY = 86400000;
const recent = (iso, now, days) => Boolean(iso) && now - new Date(iso).getTime() <= days * DAY;

export function eduNotices({ userId, projects, tasksByProject, joinRequests = {}, now = Date.now() }) {
  const out = [];
  for (const p of projects) {
    const role = roleOf(p, userId);
    // Nhóm trưởng: có người nhập mã, chờ duyệt vào nhóm
    if (role === "leader") for (const r of joinRequests[p.id] || []) {
      out.push({ id: `jr:${p.id}:${r.uid}:${r.at}`, level: "high", title: `${r.name} xin vào nhóm${r.role === "teacher" ? " (giảng viên)" : ""}`, meta: `${p.name} · đồng ý hoặc từ chối`, go: `/projects/${p.id}?tab=settings` });
    }
    if (role === "teacher") continue;
    for (const t of tasksByProject[p.id] || []) {
      const r = t.rescue || {};
      const go = `/projects/${p.id}?tab=tasks&task=${t.id}`;
      const mine = t.assigneeId === userId;
      // Đề nghị chuyển việc cho mình – cần đồng ý / từ chối
      if (r.state === "handover_wait" && r.proposal?.to === userId) {
        out.push({ id: `hp:${t.id}:${r.proposal.at}`, level: "high", title: `${memberName(p, r.proposal.by)} đề nghị bạn tiếp nhận "${t.title}"`, meta: `${p.name} · đồng ý hoặc từ chối`, go });
      }
      // Nhóm trưởng: thành viên báo khó khăn, cần điều phối
      if (role === "leader" && r.state === "coord" && !mine) {
        const cause = CAUSES.find(c => c.id === r.cause)?.label;
        out.push({ id: `rc:${t.id}:${r.openedAt || ""}`, level: "high", title: `${memberName(p, t.assigneeId)} gặp khó khăn: "${t.title}"`, meta: `${p.name}${cause ? ` · ${cause}` : ""}`, go: `/projects/${p.id}?tab=rescue&task=${t.id}` });
      }
      // Được bạn cùng nhóm nhờ hỗ trợ (Rescue 3.0) – cần nhận hoặc báo lại
      if (r.state === "coord" && r.peer?.status === "pending" && r.peer.to === userId) {
        out.push({ id: `pr:${t.id}:${r.peer.at}`, level: "high", title: `${memberName(p, r.peer.by)} nhờ bạn hỗ trợ "${t.title}"`, meta: `${p.name} · nhận hoặc báo lại`, go });
      }
      // Người làm: nhóm trưởng quá hạn phản hồi → được nhờ bạn khác
      if (mine && r.state === "coord" && !r.respondedAt && r.respondBy && now > Date.parse(r.respondBy) && r.peer?.status !== "pending") {
        out.push({ id: `ro:${t.id}:${r.respondBy}`, level: "medium", title: `Chưa có phản hồi cho "${t.title}" – bạn có thể nhờ bạn cùng nhóm`, meta: p.name, go });
      }
      // Người làm: nhóm trưởng hỏi nguyên nhân
      if (mine && r.state === "cause_wait") {
        out.push({ id: `cw:${t.id}:${r.openedAt || ""}`, level: "medium", title: `Chọn lý do chậm để nhóm hỗ trợ: "${t.title}"`, meta: p.name, go });
      }
      // Người làm: đã có người hỗ trợ (để biết)
      if (mine && r.state === "supported" && r.support?.by && r.support.by !== userId && recent(r.support.at, now, 3)) {
        out.push({ id: `sp:${t.id}:${r.support.at}`, level: "low", seenable: true, title: `${memberName(p, r.support.by)} đã hỗ trợ: "${t.title}"`, meta: r.support.note ? `“${r.support.note}”` : p.name, go });
      }
      // Được giao việc (mới tạo hoặc vừa nhận bàn giao) – không tính việc tự giao cho mình
      const lastHand = (t.handovers || []).slice(-1)[0];
      const assignedAt = lastHand?.to === userId ? lastHand.at : t.createdAt;
      const assigner = lastHand?.to === userId ? lastHand.by : p.leaderId;
      if (mine && assigner !== userId && t.status !== "approved" && recent(assignedAt, now, 7)) {
        out.push({ id: `as:${t.id}:${assignedAt}`, level: "medium", seenable: true, title: `Bạn được giao: "${t.title}"`, meta: `${p.name}${t.dueDate ? ` · hạn ${t.dueDate.split("-").reverse().slice(0, 2).join("/")}` : ""}`, go });
      }
      // Được duyệt (để biết)
      const lastReview = (t.reviews || []).slice(-1)[0];
      if (mine && t.status === "approved" && lastReview?.decision === "approved" && lastReview.by !== userId && recent(lastReview.at, now, 3)) {
        out.push({ id: `ap:${t.id}:${lastReview.id || lastReview.at}`, level: "low", seenable: true, title: `Đã được duyệt: "${t.title}"`, meta: `${p.name}${lastReview.comment ? ` · “${lastReview.comment}”` : ""}`, go });
      }
    }
  }
  return out;
}
