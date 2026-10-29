# Decision Log – ONTA 2.0 (theo bản thiết kế "UniPlan 2.0", 29/10/2026)

| Vấn đề | Quyết định hiện tại | Khi nào xem lại |
| --- | --- | --- |
| Tên sản phẩm | Giữ **ONTA** (đã đổi trước đó), tài liệu gốc ghi UniPlan | Khi chủ dự án chốt khác |
| Router | Giữ hash route; route cũ `#/`, `#/tasks`, `#/projects/:id`… vẫn chạy khi đã đăng nhập | Sau khi app mới ổn định |
| Đường dẫn mới | `#/` hoặc `#/welcome` (P01), `#/education|work|family` (P02), `#/auth/:space` (A01), `#/app/:space` | — |
| Đường dẫn trong app khi chưa đăng nhập | Chuyển tới A01 kèm `next=` để đăng nhập xong quay lại đúng trang | — |
| Không gian mặc định | Lưu `localStorage.onta_space` + `users/{uid}.preferences.defaultSpace` (Firestore). Chưa đọc lại từ Firestore khi đổi máy | Đợt 2 (chuyển không gian) |
| Work / Family | Chưa có app → P02 ghi "Đang xây dựng", không quảng cáo tính năng; đăng nhập xong vào trang chờ `#/app/work|family` có nút sang Education | Đợt 6 |
| Dùng thử Demo | Chỉ hiện khi app chạy chế độ demo (không có cấu hình Firebase); bản thật trên web không có demo để tránh lẫn dữ liệu | Khi cần demo song song Firebase |
| Ảnh minh hoạ | Ảnh AI có chữ tiếng Anh, luôn kèm nhãn "Ảnh minh hoạ" / "Giao diện minh hoạ" | Khi có ảnh chụp sản phẩm thật |
| Font | Giữ Be Vietnam Pro (hỗ trợ tiếng Việt tốt) thay vì Inter/Geist | — |

## Đợt đã làm
- **Đợt 0** – kiểm kê: React + Vite + hash router; Firebase Auth + Firestore (project `uniplan-c759d`) và chế độ demo; 25 kiểm thử. Mốc sao lưu: git tag `truoc-dot-1`.
- **Đợt 1** – P01, P02 ×3, A01 ×3 (xem `src/pages/Public.jsx`, `src/pages/EducationIntro.jsx`, `src/lib/spaces.js`, `src/App.jsx`).
