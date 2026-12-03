# Triển khai F14–F19 (Trụ cột 3 & 4) – quyết định và bản đồ kỹ thuật

Tài liệu này chốt các điểm mở trong báo cáo BA trước khi viết mã. Mọi thay đổi về gói, giá,
phạm vi tính năng phải cập nhật đồng thời ở đây, `src/lib/plans.js` và `docs/GOI_DICH_VU.md`.

## 1. Bản đồ hạng mục

| Mã | Tính năng | Gói | Lớp logic | Điểm chèn UI | Dữ liệu |
|---|---|---|---|---|---|
| F14 | Copy bản tin tiến độ trung lập cho Zalo | Free | `src/lib/zaloBrief.js` | `ProjectDetail`, `Dashboard` (nhóm trưởng) | không ghi |
| F15 | Smart Pre-flight Check | Free | `src/lib/preflight.js` | `WorkDesk` (nút Nộp duyệt), `TaskDetail` (form Bàn giao) | không ghi |
| F16 | Mở khóa Pro theo dự án, thanh toán một lần | Pro | `src/lib/entitlement.js`, `plans.js` | `AdminPage` (Quản lý gói) | `billing/project_<pid>` |
| F17 | Bóc tách khái niệm tự động | Plus | `src/lib/knowledge.js` | `KnowledgePage`, `KnowledgeContext` | `users/{uid}/knowledge/*` |
| F18 | Cảnh báo kiến thức tiên quyết | Plus | `src/lib/knowledge.js` | `WorkDesk` cột trái | đọc F17 |
| F19 | Smart Review 1–3–7–21 + Mastery Score | Plus | `src/lib/review.js` | `Dashboard`, `KnowledgePage`, email 8:00 | đọc/ghi F17 |

## 2. Hai tầng quyền (bắt buộc cho F16 + F17–F19)

Báo cáo BA nêu rõ cần tách **quyền theo tài khoản** và **quyền theo dự án**. Hiện hệ thống chỉ có
quyền theo nhóm/workspace (`billing/project_<pid>`, `billing/workspace_<wid>`).

Chốt:

- **ONTA Plus = theo tài khoản**: `billing/user_<uid>`, mở F17–F19 và các công cụ làm bài cá nhân.
- **ONTA Pro = theo dự án**: `billing/project_<pid>`, mở F08–F10 và Project Studio cho **mọi thành viên**
  của đúng dự án đó, không lan sang dự án khác của cùng người dùng.
- `billingWorkspaceId(kind, id)` nhận thêm `kind = "user"` → `user_<uid>`.
- Rules: thành viên dự án đọc được gói dự án; người dùng đọc được gói của chính mình; chỉ admin ghi.

Hệ quả về giá (đã cập nhật `plans.js` và trang Bảng giá):

- Plus 29.000đ **/tài khoản/tháng**, gắn với người học (hồ sơ kiến thức đi theo người, không theo nhóm).
- Pro 79.000đ **/nhóm/tháng** (giữ nguyên) **hoặc** 199.000đ **trọn môn, thanh toán một lần**
  (F16) – không tự động gia hạn.

## 3. Quyết định cho các điểm mở của BA

### 3.1 F16 – chống lạm dụng gói một lần

- Thời hạn một lần: **150 ngày** (`PRO_TERM_DAYS`), đủ một học kỳ kể cả thi lại.
- Trần thành viên: **8** (`PRO_SEAT_CAP`) cho một dự án Pro.
- Không tự động gia hạn: không có trường chu kỳ, không job trừ tiền; hết `untilMs` thì dự án về Free.
- Chống tái sử dụng phòng đã mua cho môn khác: quyền gắn với `project_<pid>`; dự án mới phải mua mới.
  Đổi tên/mô tả dự án không gia hạn. Admin có thể chuyển dự án về Free bất kỳ lúc nào (có nhật ký).
- Gia hạn chồng lấn (admin cấp thêm) dùng `extendUntil` như cũ; gói một lần chỉ là một lần cấp có
  ghi nhận `oneTime: true`, `seats`, `termDays`.

### 3.2 F15 – kiểm tra quyền truy cập link Google

Không dùng Google Drive API (cần OAuth và quyền của chủ file). Chọn cách **kiểm tra tĩnh + xác nhận có
trách nhiệm**:

- Hệ thống nhận diện link thuộc `docs.google.com` / `drive.google.com` và hiện hướng dẫn cụ thể.
- Người nộp phải tick “Tôi đã mở link ở cửa sổ ẩn danh và người khác xem được” trước khi gửi.
- Không tự động chặn cứng link Google (tránh kẹt nộp sát hạn), nhưng cảnh báo rõ và ghi vào bản ghi nộp.

Phân loại chặn:

| Hạng mục | Mức | Lý do |
|---|---|---|
| Link sai định dạng | **Chặn cứng** | Chắc chắn lỗi, sửa được ngay |
| Thiếu đầu mục Checklist bắt buộc | **Chặn cứng** | Người nộp tự tick được, BA yêu cầu |
| Không có file/link/nội dung nào | **Chặn cứng** | Không có gì để duyệt |
| Link Google chưa xác nhận quyền xem | Cảnh báo mềm + tick xác nhận | Không kiểm tra được từ trình duyệt |
| Chưa có nguồn tham khảo | Cảnh báo mềm + tick xác nhận | Có bài không cần nguồn (bài tập nhỏ) |
| Có nguồn nhưng chưa trích dẫn câu nào | Cảnh báo mềm | Có thể trích ở phần khác |

### 3.3 F17–F19 – Mastery Score và xử lý khi hết hạn Plus

Công thức (chạy bằng quy tắc, không AI, có test ở `tests/review.test.js`):

- Mỗi khái niệm có `mastery` 0–100, khởi tạo 0.
- Trả lời **đúng** ở lần ôn thứ *k*: cộng `[25, 20, 15, 10][k]`, tối đa 100.
- Trả lời **sai**: trừ 15 (sàn 0) và đưa khái niệm về ôn lại từ đầu (mốc kế tiếp = ngày mai).
- **Mastery Score** của tài khoản = trung bình `mastery` của các khái niệm đã ôn ít nhất một lần.
- Lịch ôn cố định theo ngày tạo khái niệm: +1, +3, +7, +21 ngày. Trả lời sai thì đặt lại lịch từ ngày trả lời.
- Hết hạn Plus: **chuyển sang chế độ chỉ xem**. Không xoá khái niệm, không xoá Mastery Score,
  nhưng không trích xuất mới và không phát câu hỏi ôn. Gia hạn lại thì tiếp tục đúng lịch cũ.
  Rules chặn ghi khi hết hạn, nên dữ liệu không thể bị sửa lén từ client.

### 3.4 F17 – trích xuất “zero-effort” không dùng AI

- Chạy trên chính máy người học khi mở ứng dụng, với bài **đã được duyệt** và **giao cho chính họ**.
- Chỉ đọc nội dung đã có: bản chụp lúc gửi duyệt, ghi chú nộp, mô tả/đầu ra/checklist của nhiệm vụ.
- Không sinh định nghĩa mới: `definition` luôn là **câu trích nguyên văn** trong bài, có test bảo đảm
  `text.includes(definition)`.
- Mỗi nhiệm vụ tối đa **3** khái niệm; nội dung dưới 200 ký tự thì bỏ qua và ghi nhận “đã xử lý, 0 khái niệm”
  để không quét lại (tiết kiệm đọc/ghi Firestore).
- Khoá chống trùng theo `taskId` + dạng không dấu của thuật ngữ.

## 4. Mô hình dữ liệu mới

```
billing/user_<uid>          { tier: plus|pro|free, until, untilMs, kind: "user", targetId: uid, updatedBy, updatedAt }
billing/project_<pid>       thêm: { oneTime: true, seats: 8, termDays: 150, price: 199000, purchasedAt }

users/{uid}/knowledge/{id}  {
  id, key, term, definition, evidence, projectId, projectName, course, taskId,
  createdAt, mastery: 0..100, stage, reviews: [{ date, at, correct }],
  restartAt, nextReviewAt, lastReviewedAt, sources: [{ projectId, taskId, at }]
}
users/{uid}/knowledgeMeta/main { tasks: { <taskId>: { at, concepts } } }
```

`knowledge` và `knowledgeMeta` chỉ chủ tài khoản đọc/ghi, và chỉ ghi được khi Plus còn hiệu lực.

## 5. Thứ tự triển khai và kiểm thử

1. Lớp thuần: `zaloBrief`, `preflight`, `entitlement`, `knowledge`, `review` + test `node:test`.
2. Backend kép: phương thức knowledge, admin cấp gói `kind = user`, gói một lần.
3. Rules: quyền đọc `billing/user_*`, ghi knowledge theo gói, trần 8 thành viên dự án Pro.
4. UI: Bàn làm bài, Bàn giao, Trang chủ, Hồ sơ kiến thức, Quản trị.
5. Kiểm chứng: `npm test`, `vite build`, chạy dev với cấu hình Firebase thật, rà diff trước khi bàn giao.

## 6. Việc chưa làm (giữ đúng phạm vi báo cáo)

- Chưa tự động đẩy tin qua Zalo OA (cần OA + webhook); F14 mới ở mức copy 1 chạm, dữ liệu đã tách
  thành `composeBrief()` để sau này dùng lại.
- Chưa đọc PDF/Word để bóc tách khái niệm (cần trích xuất văn bản/AI); hiện dùng văn bản đã có trong ONTA.
- Chưa tích hợp cổng thanh toán; F16 hiện là mở khóa do admin ghi nhận, có nhật ký.
