// Phản hồi người dùng #2: người mới chưa biết thiết lập dự án đúng từ đầu.
// Sau khi tạo nhóm, ONTA kiểm tra kế hoạch và NÊU VẤN ĐỀ kèm gợi ý – không tự sửa kế hoạch của nhóm.
// Người dùng chọn: Sửa ngay · Để sau · Giữ kế hoạch (project.setupKeep[id] = true).
import { addDays, daysBetween } from "./date.js";
import { workers } from "./task.js";

/**
 * → [{ id, kind, title, why, fix, taskId? }]
 * kind: unassigned | dep_order | no_review_time | overload | no_output | after_deadline
 */
export function setupIssues(project, tasks = []) {
  const live = tasks.filter(t => !t.deferred && t.status !== "approved");
  const byId = Object.fromEntries(tasks.map(t => [t.id, t]));
  const out = [];
  const add = (id, kind, title, why, fix, taskId) => { if (!project.setupKeep?.[id]) out.push({ id, kind, title, why, fix, taskId }); };
  for (const t of live) {
    // Phần đang chờ thành viên tự nhận qua link mời (Mission Card) không phải lỗi – chỉ nhắc khi còn ≤ 3 ngày mà chưa ai nhận
    const waitingClaim = !t.assigneeId && !t.final && t.dueDate && daysBetween(new Date().toISOString().slice(0, 10), t.dueDate) > 3;
    if (!t.assigneeId && !waitingClaim) add(`unassigned:${t.id}`, "unassigned", `“${t.title}” chưa có người phụ trách`, "Việc không có người nhận thì không ai chịu trách nhiệm bàn giao.", "Chọn người nhận trước khi bắt đầu", t.id);
    if (!String(t.expectedOutput || "").trim()) add(`no_output:${t.id}`, "no_output", `“${t.title}” chưa có tiêu chí đầu ra`, "Thành viên không biết thế nào là xong; nhóm trưởng khó duyệt.", "Mô tả kết quả cần bàn giao (VD: “Bảng số liệu 30 người, có nguồn”)", t.id);
    for (const id of t.dependsOn || []) {
      const d = byId[id];
      if (d && d.dueDate && t.dueDate && t.dueDate <= d.dueDate) add(`dep_order:${t.id}:${id}`, "dep_order", `“${t.title}” có hạn trước (hoặc cùng ngày) việc nó phải chờ`, `Việc này cần đầu ra của “${d.title}” (hạn ${d.dueDate.split("-").reverse().slice(0, 2).join("/")}) nhưng lại phải xong trước / cùng ngày – người làm sẽ bị chặn.`, "Kiểm tra lại lịch: hạn việc sau nên muộn hơn việc trước ít nhất 1–2 ngày", t.id);
    }
    if (project.deadline && t.dueDate && t.dueDate > project.deadline) add(`after_deadline:${t.id}`, "after_deadline", `“${t.title}” có hạn sau deadline chung`, "Việc này sẽ không kịp đưa vào bài nộp.", "Đặt hạn trước deadline chung", t.id);
  }
  // Hạn tổng hợp bài trùng ngày nộp: không còn thời gian kiểm tra trước khi nộp
  const last = [...live].filter(t => t.dueDate).sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
  if (last && project.deadline && daysBetween(last.dueDate, project.deadline) < 1) add(`no_review_time:${project.id}`, "no_review_time", `Việc cuối (“${last.title}”) hạn cùng ngày nộp bài`, "Không còn thời gian đọc lại, ghép bài, sửa lỗi trước khi nộp.", `Nên dành 1–2 ngày kiểm tra: đặt hạn việc cuối khoảng ${addDays(project.deadline, -2).split("-").reverse().slice(0, 2).join("/")}`, last.id);
  // Một thành viên nhận quá nhiều việc
  const people = workers(project);
  if (people.length > 1 && live.length >= 4) {
    const cnt = {};
    for (const t of live) if (t.assigneeId && t.assigneeId !== "all") cnt[t.assigneeId] = (cnt[t.assigneeId] || 0) + 1;
    const avg = live.length / people.length;
    for (const w of people) if ((cnt[w.id] || 0) >= 3 && (cnt[w.id] || 0) > avg * 1.6) add(`overload:${w.id}`, "overload", `${w.name} đang nhận ${cnt[w.id]}/${live.length} việc`, `Trung bình mỗi người khoảng ${Math.round(avg * 10) / 10} việc.`, "Kiểm tra lại mức phân công – chia bớt cho thành viên ít việc hơn");
  }
  return out;
}

/** Bước tạo nhóm nhanh: loại công việc → mẫu việc (một số loại không dùng mẫu). */
export const SETUP_KINDS = [
  ["Tiểu luận nhóm", "Tiểu luận nhóm", "Chia theo chuỗi: tìm tài liệu → phân tích → viết → tổng hợp → kiểm tra."],
  ["Đồ án / dự án học phần", "Dự án", "Theo giai đoạn: xác định vấn đề → nghiên cứu → giải pháp → bản mẫu → kiểm thử."],
  ["Thuyết trình", "Thuyết trình", "Nội dung → kịch bản → slide → phân chia phần nói → luyện tập."],
  ["Báo cáo", "Báo cáo", "Đề cương → tài liệu → nội dung → số liệu → tổng hợp → kiểm tra."],
  ["Nhóm trống, tự thiết lập", "", "Không tạo việc mẫu – bạn tự thêm sau."]
];
