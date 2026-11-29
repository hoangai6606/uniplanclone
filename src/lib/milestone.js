// Team Milestone – khoảnh khắc thành tựu CHUNG của nhóm (không xếp hạng cá nhân, không streak đăng nhập).
// Chỉ tính từ dữ liệu thật của việc; chia sẻ là do người dùng chủ động bấm.
import { partsOf } from "./mission.js";

export const MILESTONES = [
  { id: "claimed", icon: "🤝", title: "Cả nhóm đã nhận đủ phần", text: n => `${n} phần đều đã có người làm – không còn phần nào bị bỏ trống.` },
  { id: "submitted", icon: "📬", title: "Mọi phần đã được nộp", text: n => `${n}/${n} phần đã nộp – chỉ còn duyệt và ghép bài.` },
  { id: "approved", icon: "✅", title: "Tất cả phần đã được duyệt", text: n => `${n} phần đạt yêu cầu – sẵn sàng ghép bản nộp cuối.` },
  { id: "done", icon: "🎉", title: "Nhóm đã hoàn thành bài", text: () => "Bản nộp cuối đã được duyệt. Cảm ơn cả nhóm!" }
];

/** Các mốc nhóm đã đạt (theo thứ tự), cần ≥ 2 phần để có ý nghĩa "cả nhóm". */
export function milestonesOf(tasks = []) {
  const parts = partsOf(tasks);
  if (parts.length < 2) return [];
  const n = parts.length;
  const out = [];
  if (parts.every(t => t.assigneeId)) out.push("claimed");
  if (parts.every(t => ["submitted", "approved"].includes(t.status))) out.push("submitted");
  if (parts.every(t => t.status === "approved")) out.push("approved");
  const fin = tasks.find(t => t.final);
  if (fin && fin.status === "approved") out.push("done");
  return out.map(id => ({ ...MILESTONES.find(m => m.id === id), n }));
}

/** Thẻ chia sẻ (văn bản) – chỉ tên nhóm + mốc, không có tên thành viên / nội dung bài. */
export function milestoneShare(project, m, appUrl) {
  const left = project.deadline ? Math.round((Date.parse(project.deadline) - Date.now()) / 86400000) : null;
  return `${m.icon} Nhóm "${project.name}" – ${m.title.toLowerCase()} trên ONTA${m.id === "claimed" && left > 0 ? `, còn ${left} ngày tới hạn` : ""}.\nBài nhóm chia phần, nhắc hạn, ghép bài: ${appUrl}`;
}
