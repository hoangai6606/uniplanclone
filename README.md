# UniPlan – MVP quản lý bài tập nhóm

Web giúp **nhóm trưởng** giao việc có đầu ra rõ ràng, nhận **bàn giao – duyệt**, và **phát hiện sớm nguy cơ trễ** (Rescue Dashboard). Xây bằng **React + Vite + Firebase**, phát triển tiếp từ bản `index.html` của nhóm (giữ nguyên giao diện).

## 1. Chạy thử ngay (chế độ demo – không cần Firebase)

Cần cài [Node.js 18+](https://nodejs.org) (chọn bản LTS).

```bash
cd uniplan
npm install
npm run dev
```

Trình duyệt mở `http://localhost:5173`. Chọn một tài khoản mẫu:

| Tài khoản | Vai trò |
|---|---|
| Ngọc Ánh | Nhóm trưởng *Marketing 01*, thành viên *Khởi nghiệp số* |
| Phương, Lan | Thành viên |
| Đạt | Nhóm trưởng *Khởi nghiệp số* |
| Cô Thu Hạnh | Giảng viên (Teacher View, chỉ xem) |

Mẹo: mở **2 tab**, đăng nhập 2 tài khoản khác nhau → giao việc / bàn giao / duyệt cập nhật ngay giữa các tab. Dữ liệu demo lưu trong trình duyệt; bấm “Khôi phục dữ liệu mẫu” ở màn hình đăng nhập để làm lại từ đầu.

## 2. Dùng Firebase thật (đăng nhập + dữ liệu dùng chung)

1. Vào [console.firebase.google.com](https://console.firebase.google.com) → **Add project**.
2. **Build → Authentication → Get started** → bật **Email/Password**.
3. **Build → Firestore Database → Create database** (chọn vùng `asia-southeast1`, production mode).
4. **Project settings → General → Your apps → Web (</>)** → đăng ký app → copy cấu hình.
5. Sao chép `.env.example` thành `.env.local` và điền các giá trị `VITE_FIREBASE_...`.
6. Cài Firebase CLI và đẩy quy tắc bảo mật:
   ```bash
   npm install -g firebase-tools
   firebase login
   cp .firebaserc.example .firebaserc   # sửa thành project id của bạn
   npm run deploy:rules
   ```
7. `npm run dev` lại → màn hình đăng nhập chuyển sang Đăng ký / Đăng nhập thật.

> Không có `.env.local` thì app luôn tự chạy chế độ demo.

## 3. Đưa lên mạng

**Netlify** (đã có `netlify.toml`): kết nối repo GitHub hoặc chạy `npm run build` rồi kéo thả thư mục `dist` vào Netlify. Nhớ thêm các biến `VITE_FIREBASE_...` trong *Site settings → Environment variables*, và thêm domain Netlify vào *Firebase → Authentication → Settings → Authorized domains*.

**Firebase Hosting**: `npm run build && firebase deploy --only hosting`.

## 4. Chức năng MVP

| Chức năng | Ở đâu |
|---|---|
| Tạo nhóm, mẫu công việc (Báo cáo / Thuyết trình / Dự án) tự chia lịch | Nhóm của tôi → + Tạo nhóm |
| Mời thành viên & giảng viên bằng mã 6 ký tự | Nhóm → Cài đặt & mời |
| Giao việc: người làm, **đầu ra cần bàn giao**, **mốc nháp**, hạn, ưu tiên, **phụ thuộc** | Nhóm → + Giao việc |
| Kho tài liệu (Docs/Drive/Canva…) theo phân loại | Nhóm → Tài liệu |
| Thành viên: bắt đầu làm, báo **Cần hỗ trợ**, **bàn giao link kết quả** | Bấm vào một việc |
| Nhóm trưởng **duyệt / yêu cầu sửa** kèm nhận xét, lịch sử minh bạch | Nhóm → Bàn giao |
| **Rescue Dashboard**: quá hạn, lỡ mốc nháp, sắp hạn chưa làm, cần hỗ trợ, bị ảnh hưởng dây chuyền, quá tải | Cứu tiến độ |
| Xử lý nhanh: nhắc qua Zalo (sao chép tin), gia hạn (không vượt deadline chung), tách việc, giao lại cho người ít việc nhất | Thẻ cảnh báo |
| Đóng góp theo việc **đã duyệt**, trọng số ưu tiên, tỷ lệ đúng hạn; in / lưu PDF | Nhóm → Đóng góp |
| Teacher View chỉ xem | Đăng nhập bằng mã giảng viên |
| Lịch tháng, xuất `.ics` sang Google/Apple Calendar | Lịch, nút Xuất lịch |
| Phân quyền theo vai trò trong **từng nhóm** (cả giao diện lẫn Firestore rules) | `firestore.rules` |

Cảnh báo dùng **quy tắc đơn giản, chưa cần AI** – xem `src/lib/risk.js`.

## 5. Cấu trúc thư mục

```
uniplan/
├─ src/
│  ├─ main.jsx, App.jsx, styles.css
│  ├─ pages/          Dashboard, MyTasks, Projects, ProjectDetail, Calendar, Rescue, Teacher, Login
│  ├─ components/     Layout, Modals, TaskDetail, Shared (thẻ nhóm, thẻ cảnh báo, lịch…), ui
│  ├─ context/        AppContext – trạng thái, đăng nhập, thao tác
│  ├─ services/       backend-local (demo), backend-firebase, seed (dữ liệu mẫu)
│  └─ lib/            risk engine, đóng góp, mẫu công việc, ngày tháng, router, ics
├─ functions/         Cloud Function gửi email nhắc mỗi sáng (tùy chọn, cần gói Blaze)
├─ tests/             Kiểm thử risk engine:  npm test
├─ firestore.rules    Quy tắc bảo mật
├─ firebase.json, netlify.toml, .env.example
```

## 6. Email nhắc tự động (tùy chọn)

`functions/index.js` chạy 7:00 mỗi sáng, dùng cùng risk engine để gửi email cho nhóm trưởng và thành viên có việc nguy cơ trễ. Cần: gói **Blaze**, cài extension **Trigger Email from Firestore** (cấu hình SMTP, collection `mail`), rồi:

```bash
cd functions && npm install && cd ..
npm run deploy:functions
```

## 7. Bước tiếp theo theo lộ trình

- Tuần 5: cả nhóm dùng UniPlan cho chính đồ án của mình, ghi lỗi.
- Tuần 6: mời 5–10 nhóm thật, đo: % việc bàn giao đúng mốc, số lần nhóm trưởng phải nhắc, cảm nhận của nhóm trưởng.
- Để sau: bot Zalo, AI dự đoán, thanh toán.
