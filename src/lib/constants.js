export const STATUS = {
  todo: { label: "Chưa làm", badge: "badge-gray" },
  doing: { label: "Đang làm", badge: "badge-yellow" },
  help: { label: "Cần hỗ trợ", badge: "badge-purple" },
  submitted: { label: "Chờ duyệt", badge: "badge-blue" },
  changes: { label: "Cần sửa", badge: "badge-red" },
  approved: { label: "Đã duyệt", badge: "badge-green" }
};

export const MEMBER_STATUSES = ["todo", "doing", "help", "submitted"];

export const PRIORITY = {
  high: { label: "Cao", weight: 3, badge: "badge-red" },
  medium: { label: "Vừa", weight: 2, badge: "badge-yellow" },
  low: { label: "Thấp", weight: 1, badge: "badge-gray" }
};

export const ROLE = {
  leader: "Nhóm trưởng",
  member: "Thành viên",
  teacher: "Giảng viên"
};

export const ALL_MEMBERS = "all";

export const MATERIAL_CATEGORIES = ["Yêu cầu đề bài", "Tài liệu tham khảo", "Bản làm việc", "Thiết kế", "Khác"];

export const WEEKLY_HOUR_LIMIT = 20;

// Loại bài đăng ở trang "Đề tài & tài liệu" (giảng viên / nhóm trưởng đăng)
export const ANNOUNCE_KINDS = {
  topic: { label: "Đề tài", badge: "badge-purple", icon: "✦" },
  material: { label: "Tài liệu", badge: "badge-blue", icon: "❐" },
  deadline: { label: "Lịch nộp bài", badge: "badge-red", icon: "◷" },
  notice: { label: "Thông báo", badge: "badge-yellow", icon: "✉" }
};
