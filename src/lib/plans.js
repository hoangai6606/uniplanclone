// Gói dịch vụ ONTA (xem docs/GOI_DICH_VU.md).
// Gói gắn với từng nhóm / workspace qua một định danh chung billingWorkspaceId; mọi thành viên của nhóm dùng chung quyền.
// Dữ liệu ở billing/{billingWorkspaceId} – chỉ admin (sau này: máy chủ thanh toán) được ghi.
import { addDays, daysUntil, todayStr } from "./date.js";

// Chủ sở hữu ONTA: luôn là admin (theo UID, hoặc email đã xác minh). Phải khớp với isOwner() trong firestore.rules.
export const OWNER_UIDS = ["gmXrJXEAmchTTgce1PQILmLV4lN2"]; // lephuong7112006@gmail.com
export const OWNER_EMAILS = ["lephuong7112006@gmail.com"];
export const isOwnerEmail = email => OWNER_EMAILS.includes(String(email || "").toLowerCase());

export const TIERS = {
  free: {
    id: "free", name: "Free", rank: 0, price: 0, unit: "", tagline: "Quản lý nhóm minh bạch, không bỏ sót việc.",
    audience: "Sinh viên học cá nhân và làm bài tập nhóm.",
    value: "Tổ chức việc học, quản lý nhóm minh bạch, biết trước nhóm có kịp hạn không và xử lý khi sắp trễ.",
    items: [
      "Quản lý bài tập cá nhân và nhóm, lịch và deadline",
      "Tạo nhóm, giao việc có đầu ra, nộp minh chứng – nhóm trưởng duyệt",
      "Theo dõi đóng góp từng người, in bảng đóng góp",
      "Cứu tiến độ đầy đủ: dự báo ngày về đích, chia lại việc, cắt bớt phạm vi, thư xin gia hạn",
      "Pomodoro, đếm ngược kỳ thi, lên lịch ôn, tính GPA và mục tiêu điểm",
      "Không gian Work và Family"
    ]
  },
  plus: {
    id: "plus", name: "Plus", rank: 1, price: 29000, unit: "/tài khoản/tháng", tagline: "Nhận việc khó, có công cụ để bắt đầu và làm ra bài – và giữ lại kiến thức sau môn học.",
    audience: "Từng sinh viên: người nhận phần bài khó, chưa biết bắt đầu từ đâu hoặc chưa có nguồn.",
    value: "Mở đúng phần bài bạn được giao, và biến bài đã duyệt thành hồ sơ kiến thức của chính bạn để ôn lại về sau."
  },
  pro: {
    id: "pro", name: "Pro", rank: 2, price: 79000, unit: "/nhóm/tháng", tagline: "Không để trưởng nhóm phải tự gánh việc sửa và hoàn thiện bài chung.",
    audience: "Trưởng nhóm cần đưa cả nhóm tới bản nộp cuối, kể cả khi có người bỏ dở.",
    value: "Khi nhóm thiếu người, thiếu nội dung hoặc bài bị yêu cầu sửa, ONTA giúp tiếp nhận công việc, phát hiện thiếu sót và đưa cả nhóm đến bản nộp cuối."
  }
};
export const tierOf = id => TIERS[id] || TIERS.free;

// Trạng thái công bố: live = đang hoạt động, beta = thử nghiệm (dùng được, chưa có AI), soon = sắp phát triển, later = phát triển sau, hidden = không công bố.
export const STATUS_LABEL = { live: "Đang hoạt động", beta: "Thử nghiệm", dev: "Đang phát triển", soon: "Sắp phát triển", later: "Phát triển sau" };
// Mỗi dòng mô tả: [nội dung, "now" = dùng được ngay | "soon" = đang làm | "ai" = khi có AI]
// extra: công cụ kèm theo, không phải giá trị chính của gói (docs/GOI_DICH_VU.md)
export const FEATURES = [
  { id: "work_desk", tier: "plus", order: 1, status: "beta", name: "Bàn làm bài",
    what: "Viết phần bài ngay trong nhiệm vụ, lưu nguồn, chèn trích dẫn, tự kiểm tra rồi nộp theo quy trình nộp – duyệt.",
    bullets: [["Viết bài và lưu nguồn ngay trong nhiệm vụ", "now"], ["Chèn trích dẫn, biết thông tin nào đến từ nguồn nào", "now"], ["Kiểm tra phần của tôi: Sẵn sàng gửi duyệt, Cần bổ sung hoặc Cần người kiểm tra", "now"], ["Hiểu phần bài trong bối cảnh đề tài", "ai"], ["Tìm nguồn thật, trích thông tin kèm vị trí trong tài liệu", "ai"], ["Tạo bản nháp có dấu vết nguồn", "ai"]] },
  { id: "study_engine", tier: "plus", order: 5, status: "beta", extra: true, name: "Exam Mission – Ôn thi thông minh",
    what: "Cả nhóm góp chung ngân hàng câu hỏi có nguồn; mỗi người làm bài chẩn đoán, có sổ lỗi sai riêng, luyện lại đúng điểm yếu và tự lên lịch ôn chủ đề yếu.",
    bullets: [["Ngân hàng câu hỏi chung của nhóm, mỗi câu kèm nguồn tài liệu", "now"], ["Bài chẩn đoán – tìm chủ đề chưa vững của từng người", "now"], ["Dán ghi chú / tài liệu, đánh dấu từ khoá → tự tạo câu hỏi điền khuyết", "now"], ["Giải thích lỗi sai theo nguồn, luyện lại đúng câu đã sai", "now"], ["Chủ đề yếu → nhiệm vụ ôn trước ngày thi, Lịch, Pomodoro", "now"], ["Tải tài liệu, ONTA tự tạo câu hỏi kèm đoạn trích căn cứ", "ai"]] },
  { id: "group_delivery", tier: "pro", order: 2, status: "beta", name: "Hoàn thiện bài nhóm",
    what: "Tiếp nhận phần bị bỏ dở, biến góp ý của giảng viên thành việc sửa, ghép bài và lập bảng lỗi cuối.",
    bullets: [["Bàn giao cứu bài: đóng gói bản nháp, nguồn, phần còn thiếu cho người tiếp nhận", "now"], ["Góp ý của giảng viên thành việc sửa cho đúng người", "now"], ["Ghép các phần ra Word, đánh số lại trích dẫn, kèm bảng lỗi cuối", "now"], ["Nhận xét trước khi nhóm trưởng duyệt: chỉ đúng chỗ dang dở, thiếu nguồn, lệch phạm vi", "now"], ["Đọc hiểu chất lượng nội dung, phát hiện số liệu mâu thuẫn giữa các phần", "ai"]] },
  { id: "requirement_checker", tier: "pro", order: 3, status: "beta", name: "Requirement Checker – Kiểm tra yêu cầu bài tập",
    what: "Tách đề bài/rubric thành checklist, gắn yêu cầu với việc và bài nộp; yêu cầu còn thiếu thành việc bổ sung cho đúng người → nộp → nhóm trưởng duyệt → kiểm tra lại.",
    bullets: [["Dán đề bài, rubric – hoặc mở thẳng từ đề tài của giảng viên – tách thành checklist", "now"], ["Gắn từng yêu cầu với việc và bài nộp làm bằng chứng", "now"], ["Yêu cầu còn thiếu → việc bổ sung cho đúng thành viên → duyệt → kiểm tra lại", "now"], ["Bảng đối chiếu sao chép được để đưa vào báo cáo", "now"], ["Đọc bài làm, tự đối chiếu và phát hiện số liệu mâu thuẫn", "ai"]] },
  { id: "document_repair", tier: "plus", order: 6, status: "beta", extra: true, name: "Document Repair – Sửa và cải thiện tài liệu",
    what: "Rà bài trước khi nộp: đánh dấu đoạn cần sửa, giải thích lý do, chấp nhận hoặc bỏ qua từng đề xuất, giữ bản gốc.",
    bullets: [["Rà khoảng trắng, dấu câu, viết tắt, lặp từ, chữ đầu câu", "now"], ["Chỉ ra câu quá dài, văn nói, thiếu dấu đóng, câu trùng khi ghép bài", "now"], ["Chấp nhận/bỏ qua từng đề xuất, giữ bản gốc", "now"], ["Viết lại diễn đạt, phát hiện nội dung thiếu rõ ràng", "ai"]] },
  { id: "library", tier: "plus", order: 7, status: "beta", extra: true, name: "Learning Library – Thư viện học tập",
    what: "Cả nhóm góp tài liệu vào một nơi; đặt câu hỏi, ONTA chỉ ra đúng đoạn và nguồn; nói rõ khi không tìm thấy bằng chứng.",
    bullets: [["Tài liệu chung của nhóm, sắp theo chủ đề, kèm nguồn", "now"], ["Hỏi bằng câu thường, gõ không dấu cũng được – chỉ ra đúng đoạn trong tài liệu", "now"], ["Nói rõ khi không tìm thấy, không đoán", "now"], ["Tóm tắt câu trả lời từ các đoạn tìm được; đọc file PDF, Word", "ai"]] },
  { id: "project_studio", tier: "pro", order: 4, status: "beta", name: "Project Studio – Phòng hoàn thiện đồ án",
    what: "Kiểm tra sẵn sàng nộp (việc đã duyệt, minh chứng, yêu cầu đề bài, đóng góp), dàn ý báo cáo từ các phần đã duyệt và xuất hồ sơ đồ án ra Word.",
    bullets: [["Kiểm tra sẵn sàng nộp – mục chưa ổn chỉ thẳng tới việc và người cần xử lý", "now"], ["Sắp dàn ý báo cáo từ các phần đã duyệt", "now"], ["Xuất hồ sơ đồ án ra Word: bìa, mục lục, từng phần, bảng yêu cầu, bảng đóng góp", "now"], ["Phát hiện trùng lặp, chưa nhất quán giữa các phần", "ai"], ["Tạo slide PowerPoint chỉnh sửa được", "ai"]] },
  { id: "change_control", tier: "pro", order: 8, status: "beta", extra: true, name: "Change Control – Kiểm soát thay đổi",
    what: "Sổ số liệu chung của nhóm: khi một số đổi, ONTA tìm các phần còn dùng số cũ, giao việc cập nhật đúng người và lưu lịch sử phiên bản.",
    bullets: [["Sổ số liệu chung: giá trị, nguồn, phần nào đang dùng", "now"], ["Số đổi → tìm việc, bài nộp, tài liệu trong ONTA còn số cũ", "now"], ["Giao việc cập nhật đúng người, theo dõi tới khi xong", "now"], ["Lịch sử phiên bản: ai đổi, khi nào, vì sao", "now"], ["Đọc file báo cáo, slide để tìm chỗ bị ảnh hưởng", "ai"]] },
  { id: "knowledge_graph", tier: "plus", order: 9, status: "beta", name: "Knowledge Bridge – Hồ sơ kiến thức",
    what: "Bài đã duyệt tự tách 2–3 khái niệm kèm định nghĩa trích từ chính bài làm, lưu vào hồ sơ kiến thức của bạn; mở phần bài mới thì thấy kiến thức nền liên quan từ môn trước.",
    bullets: [["Bài được duyệt → tự thêm 2–3 khái niệm, không phải nhập tay", "now"], ["Mở phần bài ở môn mới: tự hiện thẻ kiến thức nền từ môn trước", "now"], ["Hồ sơ kiến thức theo môn, mở lại đúng bài gốc làm bằng chứng", "now"], ["Tự hiểu nội dung để chọn khái niệm quan trọng hơn", "ai"]] },
  { id: "smart_review", tier: "plus", order: 10, status: "beta", extra: true, name: "Smart Review – Ôn tập ngắt quãng",
    what: "Mỗi khái niệm có lịch ôn 1–3–7–21 ngày; mỗi lần chỉ 1–2 câu tự gợi nhớ trên Trang chủ và cuối email nhắc việc; Điểm làm chủ cập nhật ngay.",
    bullets: [["Lịch ôn 1–3–7–21 ngày cho từng khái niệm", "now"], ["1–2 câu tự gợi nhớ trên Trang chủ và cuối email nhắc việc 8:00", "now"], ["Điểm làm chủ theo môn, cập nhật ngay sau khi trả lời", "now"], ["Chọn câu hỏi theo chỗ bạn hay quên bằng AI", "ai"]] }
];
export const publicFeatures = () => FEATURES.filter(f => f.status !== "hidden").sort((a, b) => a.order - b.order);

/** Định danh chung cho đối tượng được nâng cấp: nhóm học tập (Education) hoặc workspace (Work / Family). */
export const billingWorkspaceId = (kind, id) => `${kind === "project" ? "project" : kind === "user" ? "user" : "workspace"}_${id}`;

/** Gói đang có hiệu lực: Plus/Pro còn hiệu lực tới hết ngày `until`, sau đó về Free (không mất dữ liệu). */
export function effectivePlan(sub, today = todayStr()) {
  if ((sub?.tier === "plus" || sub?.tier === "pro") && sub.until && daysUntil(sub.until, today) >= 0) {
    return { tier: sub.tier, until: sub.until, daysLeft: daysUntil(sub.until, today) };
  }
  return { tier: "free", until: null, daysLeft: null, expired: sub?.tier === "plus" || sub?.tier === "pro" };
}

/** Quyền dùng tính năng: gói đủ hạng VÀ tính năng đã mở (hoạt động hoặc thử nghiệm). */
export function canUse(featureId, plan) {
  const f = FEATURES.find(x => x.id === featureId);
  return Boolean(f && (f.status === "live" || f.status === "beta") && tierOf(plan?.tier).rank >= tierOf(f.tier).rank);
}

/** Gia hạn: cùng hạng và còn hạn thì cộng tiếp từ ngày hết hạn; đổi hạng hoặc đã hết hạn thì tính từ hôm nay. */
export function extendUntil(sub, tier, days, today = todayStr()) {
  const cur = effectivePlan(sub, today);
  return cur.tier === tier ? addDays(cur.until, days) : addDays(today, days - 1);
}

/** Số liệu tổng quan cho trang quản trị. */
export function groupStats(groups, plans, today = todayStr()) {
  const eff = groups.map(g => effectivePlan(plans[g.bid], today));
  return {
    total: groups.length,
    plus: eff.filter(p => p.tier === "plus").length,
    pro: eff.filter(p => p.tier === "pro").length,
    expiring: eff.filter(p => p.tier !== "free" && p.daysLeft <= 7).length
  };
}

/** Thời điểm hết hạn (hết ngày `until`) dạng số – quy tắc Firestore so sánh với request.time. */
export const untilMsOf = until => (until ? new Date(`${until}T23:59:59`).getTime() : 0);

export const formatVnd = n => `${n.toLocaleString("vi-VN")}đ`;
