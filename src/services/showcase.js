// Ba nhóm trình diễn cho 3 gói – CHỈ dùng ở chế độ demo (dữ liệu trên trình duyệt), không có trên Firebase thật.
// Tài khoản “Bạn (Trải nghiệm 3 gói)” là nhóm trưởng cả 3 nhóm để xem đủ quyền.
import { addDays, todayStr } from "../lib/date.js";
import { untilMsOf } from "../lib/plans.js";

export const SHOWCASE_USER = { id: "u_demo", name: "Bạn (Trải nghiệm 3 gói)", email: "trainghiem@uniplan.demo", hint: "Nhóm trưởng của 3 nhóm demo Free · Plus · Pro" };
export const SHOWCASE = { free: "p_demo_free", plus: "p_demo_plus", pro: "p_demo_pro" };

export function buildShowcase() {
  const T = todayStr();
  const d = n => addDays(T, n);
  const at = (n, h = 9) => { const x = new Date(`${d(n)}T00:00:00`); x.setHours(h); return x.toISOString(); };
  const U = { u_demo: SHOWCASE_USER, u_phuong: { name: "Phương", email: "phuong@uniplan.demo" }, u_lan: { name: "Lan", email: "lan@uniplan.demo" }, u_dat: { name: "Đạt", email: "dat@uniplan.demo" }, u_hanh: { name: "Cô Thu Hạnh", email: "thuhanh@uniplan.demo" } };
  const m = (id, role) => ({ name: U[id].name, email: U[id].email, role });
  const group = (id, extra) => ({
    id, leaderId: "u_demo", memberIds: ["u_demo", "u_phuong", "u_lan", "u_dat", "u_hanh"],
    members: { u_demo: m("u_demo", "leader"), u_phuong: m("u_phuong", "member"), u_lan: m("u_lan", "member"), u_dat: m("u_dat", "member"), u_hanh: m("u_hanh", "teacher") },
    materials: [], announcements: [], finalSubmission: null, createdAt: at(-8), updatedAt: at(-1), ...extra
  });
  const task = (pid, id, extra) => [id, {
    id, projectId: pid, description: "", expectedOutput: "", checkpointDate: "", dependsOn: [], handoffs: [], reviews: [], helpNote: "",
    priority: "medium", status: "todo", createdAt: at(-6), updatedAt: at(-1), lastUpdateAt: at(-1), ...extra
  }];
  const ho = (n, url, note = "") => [{ id: `h${n}`, url, note, by: "u_demo", at: at(-n, 21) }];
  const ok = [{ id: "rv", decision: "approved", comment: "Ổn", by: "u_demo", at: at(-1, 8) }];
  const link = slug => `https://example.com/onta-demo/${slug}`;

  // ---------- FREE: nhóm sắp trễ – thử Cứu tiến độ ----------
  const free = group(SHOWCASE.free, {
    name: "DEMO FREE · Báo cáo Kinh tế vi mô", course: "Kinh tế vi mô", deadline: d(3), inviteCode: "DMFREE",
    description: "Còn 3 ngày mà khối lượng còn ~30 giờ – chia lại việc cũng không kịp, thử xem ONTA cứu tiến độ thế nào"
  });
  const freeTasks = Object.fromEntries([
    task(free.id, "f1", { title: "Viết cơ sở lý thuyết", assigneeId: "u_phuong", hours: 4, priority: "high", status: "doing", dueDate: d(2), expectedOutput: "3–4 trang, có trích nguồn", checkins: [{ id: "c1", by: "u_phuong", at: at(0), pct: 40, eta: d(1), note: "Đang viết mục 2" }] }),
    task(free.id, "f2", { title: "Phân tích số liệu cung – cầu", assigneeId: "u_lan", hours: 4, priority: "high", status: "todo", dueDate: d(2), expectedOutput: "Bảng + biểu đồ", lastUpdateAt: at(-4) }),
    task(free.id, "f3", { title: "Thiết kế slide minh hoạ", assigneeId: "u_lan", hours: 10, priority: "low", status: "todo", dueDate: d(3), expectedOutput: "8–10 slide" }),
    task(free.id, "f4", { title: "Phụ lục bảng biểu mở rộng", assigneeId: "u_phuong", hours: 10, priority: "low", status: "todo", dueDate: d(3), lastUpdateAt: at(-5) }),
    task(free.id, "f5", { title: "Tổng hợp & soát lỗi báo cáo", assigneeId: "u_demo", hours: 2, priority: "high", status: "todo", dueDate: d(3), dependsOn: ["f1", "f2"] }),
    task(free.id, "f6", { title: "Tìm tài liệu tham khảo", assigneeId: "u_dat", hours: 3, priority: "medium", status: "approved", dueDate: d(-2), handoffs: ho(3, link("tai-lieu")), reviews: ok })
  ]);

  // ---------- PLUS: ôn thi nhóm – thử Exam Mission ----------
  const plus = group(SHOWCASE.plus, {
    name: "DEMO PLUS · Ôn thi Marketing căn bản", course: "Marketing căn bản", deadline: d(10), inviteCode: "DMPLUS",
    description: "Thi cuối kỳ sau 10 ngày – cả nhóm ôn trên một ngân hàng câu hỏi chung"
  });
  const plusTasks = Object.fromEntries([
    task(plus.id, "s1", { title: "Mỗi người soạn 5 câu hỏi phần mình phụ trách", assigneeId: "all", hours: 2, status: "doing", dueDate: d(2) }),
    task(plus.id, "s2", { title: "Tóm tắt chương 1–3", assigneeId: "u_phuong", hours: 3, status: "approved", dueDate: d(-1), handoffs: ho(2, link("tom-tat")), reviews: ok }),
    task(plus.id, "s3", { title: "Viết mục 3.2 – Hành vi người tiêu dùng", assigneeId: "u_demo", hours: 4, priority: "high", status: "todo", dueDate: d(4), expectedOutput: "Khoảng 1 trang, có ít nhất 1 nguồn" })
  ]);
  const Q = (id, topic, q, options, answer, explain, source, by = "u_phuong") => [id, { id, topic, q, options, answer, explain, source, by, byName: U[by].name, flags: [], createdAt: at(-3) }];
  const questions = Object.fromEntries([
    Q("q1", "Chương 1 · Khái niệm", "Marketing theo Philip Kotler cốt lõi là gì?", ["Bán được nhiều hàng", "Thoả mãn nhu cầu khách hàng có lợi nhuận", "Quảng cáo rầm rộ", "Giảm giá"], 1, "Marketing là quá trình tạo giá trị cho khách hàng và thu về giá trị từ khách hàng.", "Giáo trình tr.6"),
    Q("q2", "Chương 1 · Khái niệm", "Mô hình 4P gồm những yếu tố nào?", ["Product, Price, Place, Promotion", "People, Process, Price, Plan", "Product, People, Promotion, Profit", "Price, Profit, Place, Plan"], 0, "4P là Sản phẩm – Giá – Phân phối – Xúc tiến.", "Giáo trình tr.12"),
    Q("q3", "Chương 1 · Khái niệm", "Nhu cầu (needs) khác mong muốn (wants) ở điểm nào?", ["Không khác nhau", "Needs là trạng thái thiếu hụt; wants là hình thức cụ thể do văn hoá định hình", "Wants luôn lớn hơn needs", "Needs chỉ có ở doanh nghiệp"], 1, "", "Slide buổi 1", "u_lan"),
    Q("q4", "Chương 2 · STP", "Bước đầu tiên của STP là gì?", ["Định vị", "Chọn thị trường mục tiêu", "Phân khúc thị trường", "Định giá"], 2, "S – T – P: Segmentation → Targeting → Positioning.", "Giáo trình tr.40"),
    Q("q5", "Chương 2 · STP", "Định vị (positioning) là gì?", ["Chọn kênh bán", "Tạo hình ảnh khác biệt trong tâm trí khách hàng mục tiêu", "Đặt giá thấp nhất", "Chia thị trường thành nhóm"], 1, "", "Giáo trình tr.44"),
    Q("q6", "Chương 2 · STP", "Tiêu chí nào KHÔNG dùng để phân khúc theo nhân khẩu học?", ["Tuổi", "Thu nhập", "Lối sống", "Giới tính"], 2, "Lối sống thuộc phân khúc tâm lý.", "Giáo trình tr.42", "u_dat"),
    Q("q7", "Chương 3 · Hành vi", "Gen Z tìm hiểu sản phẩm nhiều nhất qua kênh nào (khảo sát của nhóm)?", ["Báo in", "Radio", "TikTok", "Tờ rơi"], 2, "68% người được khảo sát chọn TikTok.", "Báo cáo khảo sát tr.3", "u_lan"),
    Q("q8", "Chương 3 · Hành vi", "Yếu tố “social proof” là gì?", ["Giá rẻ", "Đánh giá, lựa chọn của người khác ảnh hưởng quyết định mua", "Bao bì đẹp", "Khuyến mãi"], 1, "", "Giáo trình tr.71"),
    Q("q9", "Chương 3 · Hành vi", "Tháp nhu cầu Maslow có mấy bậc?", ["3", "4", "5", "6"], 2, "Sinh lý – An toàn – Xã hội – Được tôn trọng – Tự khẳng định.", "Giáo trình tr.65", "u_dat"),
    Q("q10", "Chương 3 · Hành vi", "Quy trình mua gồm bước nào trước “đánh giá phương án”?", ["Quyết định mua", "Tìm kiếm thông tin", "Hành vi sau mua", "Thanh toán"], 1, "Nhận biết nhu cầu → Tìm thông tin → Đánh giá → Mua → Sau mua.", "Giáo trình tr.74")
  ]);
  // Kết quả ôn tập của “Bạn”: chương 2 còn yếu, đã sửa được 1 lỗi ở chương 1
  const stat = (right, wrong, last) => ({ right, wrong, last, at: at(-1) });
  const studyStats = { q1: stat(2, 0, "right"), q2: stat(2, 1, "right"), q3: stat(1, 0, "right"), q4: stat(0, 2, "wrong"), q5: stat(1, 1, "wrong"), q6: stat(0, 1, "wrong"), q7: stat(1, 0, "right"), q8: stat(1, 1, "right") };

  // ---------- PRO: đồ án sắp nộp – thử Requirement Checker + Project Studio ----------
  const pro = group(SHOWCASE.pro, {
    name: "DEMO PRO · Đồ án Thương mại điện tử", course: "Thương mại điện tử", deadline: d(6), inviteCode: "DMPRO1",
    description: "Đồ án cuối kỳ: kế hoạch kinh doanh shop online – sắp nộp, cần soát đủ yêu cầu",
    materials: [{ id: "pm1", name: "Báo cáo ngành TMĐT Việt Nam", url: link("bao-cao-nganh"), category: "Tài liệu tham khảo", addedBy: "u_demo", addedAt: at(-6) }],
    announcements: [{
      id: "pa1", kind: "topic", pinned: true, by: "u_hanh", byName: "Cô Thu Hạnh", byRole: "teacher", at: at(-9, 8),
      title: "Đề tài đồ án cuối kỳ – Kế hoạch kinh doanh shop online",
      body: "1. Phân tích thị trường và khách hàng mục tiêu\n2. Phân tích ít nhất 3 đối thủ cạnh tranh\n3. Có khảo sát thực tế ≥ 50 người\n4. Mô hình kinh doanh Canvas\n5. Kế hoạch tài chính 6 tháng\n6. Slide thuyết trình 12–15 trang",
      dueDate: d(6), links: []
    }]
  });
  const proTasks = Object.fromEntries([
    task(pro.id, "r1", { title: "Phân tích thị trường & khách hàng mục tiêu", assigneeId: "u_phuong", hours: 6, status: "approved", dueDate: d(-2), handoffs: ho(3, link("thi-truong")), reviews: ok }),
    task(pro.id, "r2", { title: "Phân tích đối thủ cạnh tranh", assigneeId: "u_lan", hours: 5, status: "approved", dueDate: d(-1), handoffs: ho(2, link("doi-thu")), reviews: ok }),
    task(pro.id, "r3", { title: "Khảo sát khách hàng", assigneeId: "u_dat", hours: 6, status: "approved", dueDate: d(-1), handoffs: ho(2, link("khao-sat")), reviews: ok }),
    task(pro.id, "r4", { title: "Mô hình kinh doanh Canvas", assigneeId: "u_demo", hours: 4, status: "submitted", dueDate: d(1), handoffs: ho(1, link("canvas")) }),
    task(pro.id, "r5", { title: "Kế hoạch tài chính", assigneeId: "u_phuong", hours: 6, status: "doing", dueDate: d(3), description: "Doanh thu dự kiến tính từ tỷ lệ chuyển đổi 2,5% của khảo sát", checkins: [{ id: "c2", by: "u_phuong", at: at(0), pct: 50, eta: d(3), note: "" }] }),
    task(pro.id, "r6", { title: "Bổ sung: Có khảo sát thực tế ≥ 50 người", assigneeId: "u_dat", hours: 3, priority: "high", status: "todo", dueDate: d(2), expectedOutput: "Thêm 20 phiếu khảo sát, cập nhật bảng số liệu" })
  ]);
  const R = (id, order, text, status, taskId, note = "", fixTaskId = "") => [id, { id, order, text, status, taskId, note, fixTaskId, createdAt: at(-2) }];
  const requirements = Object.fromEntries([
    R("q_r1", 0, "Phân tích thị trường và khách hàng mục tiêu", "ok", "r1"),
    R("q_r2", 1, "Phân tích ít nhất 3 đối thủ cạnh tranh", "ok", "r2"),
    R("q_r3", 2, "Có khảo sát thực tế ≥ 50 người", "missing", "r3", "Bài nộp mới có 30 phiếu – thiếu 20 phiếu", "r6"),
    R("q_r4", 3, "Mô hình kinh doanh Canvas", "review", "r4", "Đã nộp, cần xem lại phần dòng doanh thu"),
    R("q_r5", 4, "Kế hoạch tài chính 6 tháng", "todo", "r5"),
    R("q_r6", 5, "Slide thuyết trình 12–15 trang", "todo", "")
  ]);

  const plan = (tier, days, targetId) => ({ tier, until: d(days), untilMs: untilMsOf(d(days)), kind: "project", targetId, source: "admin", updatedBy: "u_admin", updatedAt: new Date().toISOString() });
  return {
    user: { id: SHOWCASE_USER.id, name: SHOWCASE_USER.name, email: SHOWCASE_USER.email, createdAt: at(-8) },
    projects: { [free.id]: free, [plus.id]: plus, [pro.id]: pro },
    activity: {
      [pro.id]: [
        { id: "ac1", at: at(0, 8), by: "u_lan", byName: "Lan", text: "đã bổ sung nguồn cho mục 3.2" },
        { id: "ac2", at: at(-1, 20), by: "u_phuong", byName: "Phương", text: "đã bàn giao “Mô hình kinh doanh Canvas”" },
        { id: "ac3", at: at(-1, 10), by: "u_dat", byName: "Đạt", text: "đã nhận việc mới" },
        { id: "ac4", at: at(-2, 15), by: "u_lan", byName: "Lan", text: "đã cập nhật tiến độ" },
        { id: "ac5", at: at(-3, 9), by: "u_phuong", byName: "Phương", text: "đã thêm tài liệu vào nhóm" },
        { id: "ac8", at: at(-8, 9), by: "u_demo", byName: "Bạn", text: "đã giao việc cho nhóm" },
        { id: "ac9", at: at(-9, 16), by: "u_lan", byName: "Lan", text: "đã nhận việc" },
        { id: "ac10", at: at(-15, 10), by: "u_dat", byName: "Đạt", text: "đã tham gia nhóm" },
        { id: "ac11", at: at(-16, 11), by: "u_demo", byName: "Bạn", text: "đã tạo nhóm" },
        { id: "ac12", at: at(-23, 11), by: "u_phuong", byName: "Phương", text: "đã tham gia nhóm" }
      ],
      [plus.id]: [
        { id: "ac6", at: at(-1, 14), by: "u_lan", byName: "Lan", text: "đã bình luận trong việc nhóm" },
        { id: "ac7", at: at(-2, 19), by: "u_phuong", byName: "Phương", text: "đã nộp phần câu hỏi của mình" }
      ]
    },
    tasks: { [free.id]: freeTasks, [plus.id]: plusTasks, [pro.id]: proTasks },
    billing: {
      [`project_${plus.id}`]: plan("plus", 30, plus.id),
      [`project_${pro.id}`]: plan("pro", 30, pro.id),
      [`user_${SHOWCASE_USER.id}`]: { ...plan("plus", 30, SHOWCASE_USER.id), kind: "user" }
    },
    questions: { [plus.id]: questions },
    studyStats: { u_demo: { [plus.id]: studyStats } },
    requirements: { [pro.id]: requirements },
    library: {
      [plus.id]: {
        l1: { id: "l1", title: "Tóm tắt Chương 2 – STP", topic: "Chương 2 · STP", source: "Giáo trình Marketing căn bản, tr.30–44", by: "u_demo", byName: "Bạn", createdAt: at(-5),
          text: "Phân khúc thị trường là chia thị trường thành các nhóm khách hàng có nhu cầu và hành vi giống nhau. Các tiêu chí phân khúc thường dùng gồm địa lý, nhân khẩu học, tâm lý và hành vi.\n\nThị trường mục tiêu là nhóm khách hàng doanh nghiệp chọn phục vụ sau khi đánh giá quy mô, khả năng sinh lời và mức độ cạnh tranh của từng phân khúc.\n\nĐịnh vị là tạo cho thương hiệu một chỗ đứng khác biệt trong tâm trí khách hàng mục tiêu so với đối thủ. Định vị tốt trả lời được: dành cho ai, khác gì đối thủ, vì sao nên tin." },
        l2: { id: "l2", title: "Ghi chú lớp – Hành vi người tiêu dùng", topic: "Chương 3 · Hành vi", source: "Ghi chú buổi 6", by: "u_dat", byName: "Đạt", createdAt: at(-3),
          text: "Quy trình quyết định mua gồm 5 bước: nhận biết nhu cầu, tìm kiếm thông tin, đánh giá phương án, quyết định mua và hành vi sau mua.\n\nTháp nhu cầu Maslow có 5 bậc: sinh lý, an toàn, xã hội, được tôn trọng và tự khẳng định.\n\nBằng chứng xã hội (social proof) là việc đánh giá và lựa chọn của người khác ảnh hưởng tới quyết định mua. Vì vậy các trang bán hàng thường hiển thị số lượt mua và đánh giá của khách." }
      },
      [pro.id]: {
        l3: { id: "l3", title: "Bản nháp Tóm tắt điều hành", topic: "Báo cáo", source: "Phương viết", by: "u_phuong", byName: "Phương", createdAt: at(-1),
          text: "Khảo sát cho thấy tỷ lệ chuyển đổi 2,5% trên nhóm khách hàng sinh viên. Với chi phí quảng cáo 15 triệu đồng mỗi tháng, shop dự kiến hoà vốn sau 5 tháng." }
      }
    },
    drafts: {
      [pro.id]: {
        r5: {
          text: "Kế hoạch tài chính 6 tháng dựa trên tỷ lệ chuyển đổi 2,5% từ khảo sát [1]. Chi phí quảng cáo dự kiến 15 triệu đồng mỗi tháng [2]. Phần dòng tiền từng tháng bổ sung sau.",
          questions: ["Doanh thu dự kiến 6 tháng là bao nhiêu?", "Khi nào shop hoà vốn?"],
          sources: [
            { id: "s1", title: "Khảo sát khách hàng", origin: "Nhóm thực hiện, 30 phiếu", url: "https://example.com/khao-sat", excerpt: "Tỷ lệ chuyển đổi 2,5%", useFor: "Doanh thu", caution: "Mới có 30 phiếu" },
            { id: "s2", title: "Báo giá Meta Ads", origin: "Meta", url: "https://example.com/bao-gia", excerpt: "15 triệu đồng mỗi tháng", useFor: "Chi phí", caution: "" }
          ],
          by: "u_phuong", updatedAt: at(0)
        }
      }
    },
    facts: {
      [pro.id]: {
        fc1: { id: "fc1", name: "Tỷ lệ chuyển đổi từ khảo sát", value: "2,5%", source: "Khảo sát khách hàng (30 phiếu)", taskIds: ["r3", "r5"], updates: [], by: "u_demo", createdAt: at(-3),
          history: [{ value: "2,5%", source: "Khảo sát khách hàng (30 phiếu)", note: "Giá trị ban đầu", at: at(-3), byName: "Bạn" }] },
        fc2: { id: "fc2", name: "Chi phí quảng cáo mỗi tháng", value: "15 triệu đồng", source: "Báo giá Meta Ads", taskIds: ["r5"], updates: [], by: "u_demo", createdAt: at(-2),
          history: [{ value: "15 triệu đồng", source: "Báo giá Meta Ads", note: "Giá trị ban đầu", at: at(-2), byName: "Bạn" }] }
      }
    }
  };
}
