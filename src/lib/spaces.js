// Ba không gian của ONTA (bản thiết kế 2.0, phần A). Một tài khoản dùng chung cho cả ba.
// ready = đã có ứng dụng dùng thật; chưa ready thì trang giới thiệu ghi rõ "Sắp ra mắt", không quảng cáo tính năng chưa làm.
export const SPACES = {
  education: {
    id: "education", name: "Education", vi: "Học tập", color: "#2563EB", soft: "#EFF4FF", icon: "🎓", art: "hero", ready: true,
    tagline: "Bài nhóm không còn chạy deadline phút chót.",
    who: "Sinh viên, học sinh, giảng viên",
    pains: ["Quên deadline vì lịch môn học và tài liệu nằm nhiều nơi", "Không biết trong nhóm ai đã làm, ai chưa", "Báo “xong rồi” nhưng chẳng có file nào để kiểm tra"],
    gains: ["Giao việc có đầu ra, hạn, người phụ trách – thông báo đúng người", "Nộp kết quả → nhóm trưởng duyệt hoặc yêu cầu sửa, có nhật ký", "Biết trước nhóm có kịp hạn không và ai đóng góp bao nhiêu %"],
    loginTitle: "Chào mừng trở lại lớp học", loginText: "Đăng nhập để xem việc hôm nay, bài chờ duyệt và nhóm đang làm."
  },
  work: {
    id: "work", name: "Work", vi: "Công việc", color: "#334155", soft: "#F1F5F9", icon: "💼", art: "team", ready: true,
    tagline: "Biết ai chịu trách nhiệm và deadline nào đang nguy hiểm.",
    who: "Người đi làm, nhóm dự án nhỏ",
    pains: ["Nhiều việc cùng lúc, không rõ ai đang giữ việc nào", "Deadline nguy hiểm chỉ lộ ra khi đã trễ", "Tiến độ nằm rải rác trong chat và bảng tính"],
    gains: ["Dự án, việc, người phụ trách và hạn ở một chỗ", "Bảng Kanban kéo thả cho cả team", "Thấy ngay việc quá hạn và tiến độ từng dự án"],
    loginTitle: "Chào mừng trở lại", loginText: "Đăng nhập để vào không gian làm việc của bạn."
  },
  family: {
    id: "family", name: "Family", vi: "Gia đình", color: "#EA580C", soft: "#FFF4EC", icon: "🏡", art: "celebrate", ready: true,
    tagline: "Việc nhà rõ ai làm, lịch chung không ai quên.",
    who: "Gia đình, người ở chung",
    pains: ["Việc nhà không rõ hôm nay đến lượt ai", "Quên lịch chung của cả nhà", "Danh sách đi chợ mỗi người giữ một bản"],
    gains: ["Chia việc nhà lặp lại theo người và theo ngày", "Lịch chung cho cả nhà", "Một danh sách đi chợ ai cũng cập nhật được"],
    loginTitle: "Chào mừng về nhà", loginText: "Đăng nhập để xem việc nhà hôm nay và danh sách đi chợ."
  }
};

export const SPACE_IDS = Object.keys(SPACES);
export const isSpace = id => SPACE_IDS.includes(id);

const KEY = "onta_space";
export function getSpace() {
  try { const v = localStorage.getItem(KEY); return isSpace(v) ? v : "education"; } catch { return "education"; }
}
export function setSpace(id) {
  if (!isSpace(id)) return;
  try { if (localStorage.getItem(KEY) !== id || !sessionStorage.getItem("onta_space_picked")) { sessionStorage.setItem("onta_space_picked", "1"); import("./tracker.js").then(m => m.track("space_pick", { space: id })); } } catch { /* bỏ qua */ }
  try { localStorage.setItem(KEY, id); } catch { /* bỏ qua */ }
}
