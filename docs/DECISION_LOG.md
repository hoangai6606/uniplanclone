# Decision Log – ONTA 2.0 (theo bản thiết kế "UniPlan 2.0", 29/10/2026)

| Vấn đề | Quyết định hiện tại | Khi nào xem lại |
| --- | --- | --- |
| Tên sản phẩm | Giữ **ONTA** (đã đổi trước đó), tài liệu gốc ghi UniPlan | Khi chủ dự án chốt khác |
| Router | Giữ hash route; route cũ `#/`, `#/tasks`, `#/projects/:id`… vẫn chạy khi đã đăng nhập | Sau khi app mới ổn định |
| Đường dẫn mới | `#/` hoặc `#/welcome` (P01), `#/education|work|family` (P02), `#/auth/:space` (A01), `#/app/:space` | — |
| Đường dẫn trong app khi chưa đăng nhập | Chuyển tới A01 kèm `next=` để đăng nhập xong quay lại đúng trang | — |
| Không gian mặc định | Lưu `localStorage.onta_space` + `users/{uid}.preferences.defaultSpace` (Firestore). Chưa đọc lại từ Firestore khi đổi máy | Đợt 2 (chuyển không gian) |
| Work / Family | Đã có app thật: Work (`src/spaces/WorkApp.jsx`, tối kiểu Linear – issue WRK-n, Kanban kéo thả, dự án, thành viên) và Family (`src/spaces/FamilyApp.jsx`, ấm, ưu tiên điện thoại – việc nhà lặp theo ngày, đi chợ, lịch chung). Dữ liệu ở `workspaces/{id}` + `workspaces/{id}/items`, mời bằng `wsInvites/{code}` | Khi cần thông báo/nhắc việc cho Work/Family |
| Giao diện | Bỏ giao diện cũ: `src/v2.css` – mỗi không gian một phong cách riêng (Education sáng/xanh, Work tối/tím, Family kem/cam); Education đổi sang thanh điều hướng ngang | — |
| Giao diện | Bỏ giao diện cũ: `src/v2.css` – mỗi không gian một phong cách riêng (Education sáng/xanh, Work tối/tím, Family kem/cam); Education đổi sang thanh điều hướng ngang | — |
| Dùng thử Demo | Chỉ hiện khi app chạy chế độ demo (không có cấu hình Firebase); bản thật trên web không có demo để tránh lẫn dữ liệu | Khi cần demo song song Firebase |
| Ảnh minh hoạ | Ảnh AI có chữ tiếng Anh, luôn kèm nhãn "Ảnh minh hoạ" / "Giao diện minh hoạ" | Khi có ảnh chụp sản phẩm thật |
| Font | Giữ Be Vietnam Pro (hỗ trợ tiếng Việt tốt) thay vì Inter/Geist | — |
| Hai tầng quyền | Plus gắn với **tài khoản** (`billing/user_<uid>`) cho Knowledge Bridge; Pro gắn với **dự án** (`billing/project_<pid>`). Không lan quyền giữa hai tầng | Khi mở bán chính thức và có cổng thanh toán |
| Pro mua một lần (F16) | 199.000đ/dự án/150 ngày, tối đa 8 thành viên, không tự gia hạn; admin mở khóa và ghi nhật ký | Khi nối PayOS, đo tỷ lệ chuyển đổi thật |
| Hồ sơ kiến thức (F17–F19) | Tách 2–3 khái niệm/bài đã duyệt bằng quy tắc, định nghĩa là câu trích nguyên văn, không dùng AI | Khi có AI đọc hiểu tài liệu và đã đo chi phí |
| Hết hạn Plus | Hồ sơ kiến thức chuyển sang chỉ xem, không tách mới, không nhắc ôn, không xoá dữ liệu | Đợt 2 (chính sách lưu trữ) |
| Pre-flight (F15) | Không dùng Google Drive API; xác nhận quyền xem bằng checkbox + hướng dẫn, chặn cứng checklist và link sai | Khi có OAuth/Drive API được duyệt |

## Đợt đã làm
- **Đợt 0** – kiểm kê: React + Vite + hash router; Firebase Auth + Firestore (project `uniplan-c759d`) và chế độ demo; 25 kiểm thử. Mốc sao lưu: git tag `truoc-dot-1`.
- **Đợt 1** – P01, P02 ×3, A01 ×3 (xem `src/pages/Public.jsx`, `src/lib/spaces.js`, `src/App.jsx`).
- **F14–F19 (Trụ cột 3 & 4)** – bản tin Zalo, pre-flight, Pro một lần theo dự án, Knowledge Bridge + ôn 1–3–7–21; xem `docs/TRIEN_KHAI_F14_F19.md`. Cần deploy `firestore.rules` mới.
- **Thiết kế lại toàn bộ** – trang công khai, đăng nhập và 3 app riêng biệt (`src/spaces/`, `src/v2.css`, `src/components/Layout.jsx`). Quy tắc Firestore mới cho `workspaces`/`wsInvites` cần được deploy.
