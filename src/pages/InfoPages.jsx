// Trang thông tin công khai: Chính sách bảo mật & Hướng dẫn thử ONTA trong 1 phút.
// Nội dung mô tả ĐÚNG những gì ONTA đang làm (đối chiếu src/lib/tracker.js, firestore.rules, api/*).
import { navigate } from "../lib/router.js";
import { Logo } from "../components/Brand.jsx";
import "./info.css";

const go = to => e => { e?.preventDefault?.(); navigate(to); };

function Shell({ title, sub, children }) {
  return (
    <div className="ip">
      <header className="ip-top"><a href="#/" onClick={go("/")}><Logo height={28} /></a><nav><a href="#/huong-dan" onClick={go("/huong-dan")}>Hướng dẫn</a><a href="#/bang-gia" onClick={go("/bang-gia")}>Bảng giá</a><a href="#/chinh-sach-bao-mat" onClick={go("/chinh-sach-bao-mat")}>Bảo mật</a></nav><button className="ip-btn" onClick={go("/auth/education?tab=signup")}>Bắt đầu miễn phí</button></header>
      <main className="ip-main"><h1>{title}</h1>{sub && <p className="ip-sub">{sub}</p>}{children}</main>
      <footer className="ip-foot">© 2026 ONTA – Dự án phát triển bởi nhóm sinh viên.</footer>
    </div>
  );
}

export function PrivacyPage() {
  return (
    <Shell title="Chính sách bảo mật" sub="Cập nhật 16/11/2026. Trang này nói rõ ONTA lưu gì, để làm gì và không làm gì với dữ liệu của bạn.">
      <section><h2>1. Thông tin tài khoản</h2><p>Khi đăng ký, ONTA lưu <b>tên hiển thị và email</b> để bạn đăng nhập, để thành viên trong nhóm nhận ra nhau và để gửi email nhắc việc (bạn tắt được trong Cài đặt). Mật khẩu do Firebase Authentication (Google) quản lý – ONTA không đọc và không lưu mật khẩu.</p></section>
      <section><h2>2. Dữ liệu bạn tạo trong nhóm</h2><p>Nhóm, công việc, bài viết trong Tài liệu chung, nguồn tham khảo, tệp, bình luận, hồ sơ cứu tiến độ và nhật ký đóng góp được lưu để nhóm làm việc. <b>Chỉ thành viên của nhóm</b> xem được – quyền được kiểm tra trên máy chủ, không chỉ ẩn trên giao diện. Biết mã mời chưa đủ: người nhập mã phải được nhóm trưởng <b>đồng ý</b> mới thành thành viên. Nhóm trưởng có thể <b>khoá nhóm</b> (không nhận thêm ai), <b>đổi mã</b> và <b>xoá thành viên</b> bất cứ lúc nào. Trang quản trị của ONTA không hiển thị nội dung bài của nhóm.</p></section>
      <section><h2>3. Ghi nhận cách bạn dùng ONTA</h2>
        <p>Để biết người dùng gặp khó ở bước nào và sửa cho tốt hơn, ONTA tự ghi (lưu trong hệ thống của ONTA, không gửi cho công ty quảng cáo hay công cụ phân tích bên ngoài):</p>
        <ul>
          <li>Các mốc sử dụng: vào web, mở trang (đường dẫn đã bỏ mã nhóm / mã việc), đăng ký, đăng nhập, tạo hoặc tham gia nhóm, tạo việc, xem bảng giá, thanh toán, các bước cứu tiến độ.</li>
          <li>Tên các nút chính được bấm (do ONTA đặt sẵn), mã lỗi kỹ thuật nếu có.</li>
          <li>Mã phiên ngẫu nhiên, loại thiết bị (điện thoại / máy tính), nguồn vào web (ví dụ Google, Facebook, truy cập trực tiếp), và mã tài khoản nếu bạn đã đăng nhập.</li>
        </ul>
        <p><b>ONTA không ghi:</b> nội dung bài, tên nhóm, email, mật khẩu, những gì bạn gõ vào ô nhập, và không ghi lại màn hình của bạn.</p>
      </section>
      <section><h2>4. Thanh toán</h2><p>Bạn chuyển khoản qua ngân hàng của mình bằng mã QR; ONTA không nhận và không lưu số thẻ hay thông tin đăng nhập ngân hàng. Khi tiền vào, dịch vụ SePay báo cho ONTA mã giao dịch, số tiền, ngày giờ và nội dung chuyển khoản để ONTA bật gói cho đúng nhóm. Nội dung chuyển khoản có thể chứa tên người chuyển do ngân hàng tự thêm.</p></section>
      <section><h2>4b. Biểu mẫu yêu cầu công khai (ONTA Work)</h2><p>Khi bạn gửi yêu cầu qua link biểu mẫu của một doanh nghiệp dùng ONTA Work, ONTA lưu tên công ty / khách hàng, email hoặc số điện thoại, nội dung, hạn mong muốn và link bạn điền. <b>Chỉ thành viên workspace của doanh nghiệp đó</b> xem được, để kiểm tra và liên hệ lại; bài gửi không tự thành công việc. Bạn không cần tạo tài khoản ONTA.</p></section>
      <section><h2>5. Lưu trên trình duyệt</h2><p>ONTA lưu một số lựa chọn trên chính trình duyệt của bạn (không gian đang dùng, chế độ xem, mã phiên ngẫu nhiên) để giữ trải nghiệm liền mạch. Xoá dữ liệu trình duyệt sẽ xoá các lựa chọn này.</p></section>
      <section><h2>6. Ai xem được và lưu ở đâu</h2><p>Dữ liệu lưu trên Firebase (Google Cloud) và website chạy trên Vercel. Quản trị viên ONTA xem được thông tin tài khoản, các mốc sử dụng ở mục 3, đơn thanh toán và góp ý bạn gửi – mọi thao tác quản trị trên tài khoản (khoá, mở lại, thu hồi đăng nhập) đều được ghi nhật ký. ONTA không bán và không chia sẻ dữ liệu cho bên thứ ba để quảng cáo.</p></section>
      <section><h2>7. Trợ lý ONTA và AI</h2><p>Hiện tại trợ lý chạy bằng quy tắc trên dữ liệu nhóm, <b>không gửi nội dung của bạn tới dịch vụ AI nào</b>. Nếu sau này ONTA tích hợp AI, trước lần dùng đầu tiên bạn sẽ được báo rõ tài liệu gửi tới đâu, để làm gì, lưu bao lâu – và chỉ tài liệu bạn chọn mới được xử lý.</p></section>
      <section><h2>8. Quyền của bạn</h2><p>Bạn có thể sửa tên, tắt email nhắc việc trong Cài đặt, xoá bài và tài liệu của mình, rời nhóm. Muốn xem, xuất hoặc xoá toàn bộ dữ liệu tài khoản, hãy gửi yêu cầu qua nút <b>?</b> → <b>Góp ý / báo lỗi</b> → loại <b>Tài khoản</b>; quản trị viên sẽ xử lý và phản hồi.</p></section>
    </Shell>
  );
}

export function GuidePage() {
  return (
    <Shell title="Thử ONTA trong 1 phút đọc, 20 phút làm" sub="Dành cho nhóm 3–4 người được mời trải nghiệm. Làm lần lượt, gặp chỗ khó hiểu thì báo ngay – đó chính là điều ONTA cần.">
      <ol className="ip-steps">
        <li><b>Một người tạo nhóm</b><span>Đăng ký → chọn Education → Nhóm của tôi → Tạo nhóm. Người tạo là nhóm trưởng. Gửi <b>mã mời 6 ký tự</b> cho cả nhóm. Ai nhập mã sẽ hiện ở tab <b>Thành viên</b> → bấm <b>Đồng ý</b> nếu đúng người.</span></li>
        <li><b>Các bạn còn lại tham gia</b><span>Đăng ký bằng email của mình → Nhóm của tôi → <b>Nhập mã nhóm</b> → chờ nhóm trưởng đồng ý.</span></li>
        <li><b>Nhóm trưởng tạo Tài liệu chung</b><span>Trong nhóm bấm <b>Tài liệu chung</b> → nhập một đề tài thật → chia mỗi người một phần.</span></li>
        <li><b>Mỗi người viết phần của mình</b><span>Hôm nay → <b>Mở phần bài của tôi</b> → viết vài đoạn (tự lưu) → <b>Gửi duyệt phần này</b>.</span></li>
        <li><b>Nhóm trưởng duyệt</b><span>Duyệt một phần, <b>yêu cầu sửa</b> một phần kèm nhận xét.</span></li>
        <li><b>Thử cứu tiến độ</b><span>Một thành viên mở việc của mình → <b>Gặp khó khăn</b> → chọn lý do. Nhóm trưởng vào tab <b>Cứu tiến độ</b> → <b>Bàn giao công việc</b> cho người khác; người nhận tick xác nhận rồi bấm <b>Tiếp nhận</b>.</span></li>
      </ol>
      <section className="ip-ask"><h2>Sau khi thử, gửi lại 3 câu trả lời</h2><ol><li>Chỗ nào khó hiểu nhất?</li><li>Tính năng nào thấy có ích nhất?</li><li>Có muốn dùng cho một bài nhóm thật không – vì sao?</li></ol><p>Gửi ngay trong ONTA: nút <b>?</b> ở góc trên → <b>Góp ý / báo lỗi</b>. Gặp lỗi thì chụp màn hình gửi kèm.</p></section>
      <p className="ip-note">Gói Plus / Pro: không cần trả tiền khi thử – nhờ người quản trị bật gói cho nhóm. Trợ lý ONTA hiện chạy bằng quy tắc trên dữ liệu nhóm, chưa phải AI. Xem <a href="#/chinh-sach-bao-mat" onClick={go("/chinh-sach-bao-mat")}>ONTA lưu những gì</a>.</p>
      <button className="ip-btn big" onClick={go("/auth/education?tab=signup")}>Bắt đầu – tạo tài khoản →</button>
    </Shell>
  );
}
