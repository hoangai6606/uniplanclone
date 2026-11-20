import { addDays, daysBetween, todayStr, midpoint } from "./date.js";

export const TEMPLATES = {
  "Tiểu luận nhóm": [
    ["Tìm tài liệu và số liệu", "Bảng số liệu + danh sách nguồn có link"],
    ["Phân tích từ số liệu", "Phần phân tích có bảng / biểu đồ"],
    ["Viết kết luận và đề xuất", "Phần kết luận dựa trên phân tích"],
    ["Tổng hợp, định dạng bài", "Bản tiểu luận hoàn chỉnh theo mẫu của khoa"],
    ["Kiểm tra trích dẫn, đọc lại trước khi nộp", "File cuối cùng đã đọc lại"]
  ],
  "Báo cáo": [
    ["Xác định đề cương", "File đề cương chi tiết"],
    ["Tìm tài liệu tham khảo", "Danh sách ≥ 8 nguồn có link"],
    ["Viết nội dung chính", "Bản nháp các chương trên Google Docs"],
    ["Làm số liệu và hình minh họa", "Bảng số liệu, biểu đồ"],
    ["Tổng hợp và chỉnh sửa", "Bản báo cáo hoàn chỉnh"],
    ["Kiểm tra lỗi, trích dẫn và nộp bài", "File PDF cuối cùng"]
  ],
  "Thuyết trình": [
    ["Thống nhất nội dung", "Dàn ý các phần thuyết trình"],
    ["Soạn kịch bản", "Kịch bản nói cho từng người"],
    ["Thiết kế slide", "Link Canva / Google Slides"],
    ["Phân chia phần nói", "Bảng phân công phần trình bày"],
    ["Luyện tập", "Video tập dượt hoặc biên bản góp ý"],
    ["Chốt bản cuối", "Slide cuối cùng"]
  ],
  "Dự án": [
    ["Xác định vấn đề", "Mô tả vấn đề và khách hàng mục tiêu"],
    ["Nghiên cứu đối thủ", "Bảng so sánh đối thủ"],
    ["Lên giải pháp", "Tài liệu mô tả giải pháp"],
    ["Làm bản mẫu", "Link prototype"],
    ["Kiểm thử với người dùng", "Kết quả phỏng vấn / khảo sát"],
    ["Hoàn thiện và nộp", "Sản phẩm cuối cùng"]
  ]
};

/** Tạo danh sách việc nháp từ mẫu: chia đều thời gian, gán xoay vòng, có mốc nháp và phụ thuộc tuần tự. */
export function draftTasksFromTemplate(kind, memberIds, deadline, today = todayStr()) {
  const list = TEMPLATES[kind];
  if (!list || !memberIds.length) return [];
  const span = Math.max(daysBetween(today, deadline), 1);
  let prevStart = today;
  return list.map(([title, expectedOutput], i) => {
    const dueDate = addDays(today, Math.max(0, Math.round(((i + 1) / list.length) * span)));
    const draft = {
      key: i,
      title,
      expectedOutput,
      assigneeId: memberIds[i % memberIds.length],
      dueDate,
      checkpointDate: midpoint(prevStart, dueDate),
      priority: i === 0 || i === list.length - 1 ? "high" : "medium",
      dependsOnIndex: i > 0 ? [i - 1] : []
    };
    prevStart = dueDate;
    return draft;
  });
}
