// TRANG GIỚI THIỆU (landing) – toàn màn hình; đăng nhập / đăng ký mở trong khung trượt bên phải.
import { useEffect, useState } from "react";
import { ART } from "../components/Hero.jsx";
import { PublicHeader, PublicFooter } from "./Public.jsx";
import { navigate } from "../lib/router.js";
import heroStudy from "../assets/illustrations/hero-study.jpg";

const NAV = [["#tinh-nang", "Tính năng"], ["#cach-dung", "Cách dùng"], ["#thong-bao", "Thông báo"], ["#bang-gia", "Bảng giá"]];

const FEATURES = [
  { icon: "◷", tone: "violet", title: "Giờ về đích", text: "Biết nhóm xong bài ngày nào – tính từ việc còn lại và tốc độ từng người." },
  { icon: "⚠", tone: "rose", title: "Chỗ đang kẹt", text: "Ai chưa làm, việc nào chưa có kết quả, việc nào kéo cả nhóm chậm lại." },
  { icon: "🛟", tone: "green", title: "Cứu deadline", text: "Thêm người hỗ trợ, chuyển việc, chia lại việc – xem trước rồi áp dụng 1 nút." },
  { icon: "📣", tone: "amber", title: "Nhắc trực tiếp", text: "Gửi nhắc tới người trễ trong app, kèm email hoặc Zalo. Họ cập nhật là tự tắt." }
];

const FLOW = [
  ["Giao việc", "Chỉ cần tên việc, đầu ra, người làm, hạn. ONTA báo ngay người nhận có kịp không."],
  ["Nộp kết quả", "Bắt buộc nộp file/link, nhóm trưởng duyệt mới tính xong – không “báo xong suông”."],
  ["Cảnh báo", "Gần hạn chưa nộp, im lặng nhiều ngày, đang chặn người khác – báo trước khi trễ."],
  ["Cứu deadline", "Đề xuất cách chia lại việc để cả nhóm về đích đúng hạn, áp dụng bằng 1 nút."]
];

// Chuỗi thông báo minh hoạ chạy lần lượt trên điện thoại
const NOTIFS = [
  { icon: "📣", tone: "rose", title: "Ngọc Ánh nhắc bạn", text: "Khảo sát 30 người – quá hạn 1 ngày", time: "vừa xong" },
  { icon: "⏰", tone: "amber", title: "Còn 1 ngày", text: "“Viết phần phân tích” chưa nộp kết quả", time: "8:00" },
  { icon: "⇪", tone: "blue", title: "Lan đã nộp bài", text: "Thiết kế slide – chờ bạn duyệt", time: "9:15" },
  { icon: "↺", tone: "violet", title: "Nhóm trưởng yêu cầu sửa", text: "“Thêm nguồn số liệu cho biểu đồ 2”", time: "10:02" },
  { icon: "↱", tone: "green", title: "Có đường nhanh hơn", text: "Chia lại 2 việc → về đích 26/10, kịp hạn", time: "10:30" },
  { icon: "✓", tone: "green", title: "Đạt đã cập nhật", text: "Khảo sát đạt 70% – hẹn xong ngày mai", time: "11:45" }
];

const ROLES = [
  { who: "Thành viên", icon: "🙋", items: ["Bị nhắc khi việc sắp hạn hoặc quá hạn", "Biết ngay khi bài bị yêu cầu sửa", "Thấy việc của mình đang làm ai phải chờ"] },
  { who: "Nhóm trưởng", icon: "🧭", items: ["Ai im lặng nhiều ngày, việc nào chưa nộp", "Bài mới nộp chờ duyệt", "Nhóm dự kiến trễ + đường nhanh hơn để kịp"] },
  { who: "Giảng viên", icon: "🎓", items: ["Tiến độ từng nhóm, bài nộp cuối", "Ai đóng góp bao nhiêu %", "Đăng đề tài một lần cho cả lớp"] }
];

const PLANS = [
  { name: "Free", sub: "Nhóm sinh viên", price: "0đ", unit: "mãi mãi", items: ["Giao việc có đầu ra & hạn", "Nộp kết quả, nhóm trưởng duyệt", "Cảnh báo & nút Cứu deadline", "Nhắc trực tiếp người trễ"], cta: "Bắt đầu miễn phí", hot: true },
  { name: "Plus", sub: "Nhóm học tập", price: "19–29k", unit: "người / tháng · dự kiến", items: ["Mọi thứ trong Free", "Deadline an toàn tuỳ chỉnh", "Báo cáo đóng góp chi tiết", "Lịch tổng hợp nhiều môn"], cta: "Sắp ra mắt" },
  { name: "Semester", sub: "Theo học kỳ", price: "Theo nhóm", unit: "cho cả học kỳ · dự kiến", items: ["Toàn bộ gói Plus", "Cho cả nhóm trong 1 học kỳ", "Phù hợp làm bài theo môn"], cta: "Sắp ra mắt" }
];

// Ảnh minh hoạ đầu trang + 2 thẻ nổi nói rõ tính năng của ONTA
function HeroVisual() {
  return (
    <div className="lp-visual">
      <img src={heroStudy} alt="Nhóm sinh viên cùng theo dõi tiến độ bài tập trên ONTA" />
      <div className="pv-float pv-f1"><span>↱</span><div><b>Có đường nhanh hơn</b><small>về đích 26/10 – kịp hạn</small></div></div>
      <div className="pv-float pv-f2"><span>📣</span><div><b>Đã nhắc Đạt</b><small>4 ngày chưa cập nhật</small></div></div>
    </div>
  );
}

// Điện thoại nhận thông báo lần lượt (hiệu ứng trượt xuống)
function NotifyPhone() {
  const [n, setN] = useState(3);
  useEffect(() => {
    const t = setInterval(() => setN(x => x + 1), 2400);
    return () => clearInterval(t);
  }, []);
  const shown = Array.from({ length: 5 }, (_, i) => ({ ...NOTIFS[(n - i) % NOTIFS.length], key: n - i }));
  return (
    <div className="lp-phone" aria-hidden="true">
      <div className="ph-notch" />
      <div className="ph-status"><b>9:41</b><span>5G ▮▮▮</span></div>
      <div className="ph-date"><small>Thứ Năm, 22 tháng 10</small><b>ONTA</b></div>
      <div className="ph-list">
        {shown.map((x, i) => (
          <div key={x.key} className={`ph-notif t-${x.tone} ${i === 0 ? "new" : ""}`} style={{ opacity: 1 - i * 0.15, transform: `scale(${1 - i * 0.03})` }}>
            <i>{x.icon}</i>
            <div><b>{x.title}</b><span>{x.text}</span></div>
            <small>{x.time}</small>
          </div>
        ))}
      </div>
      <div className="ph-bar" />
    </div>
  );
}

// P02 – Giới thiệu không gian Education (đã dùng được thật)
export default function EducationIntro() {
  const open = tab => navigate(`/auth/education?tab=${tab}`);
  const go = e => { e.preventDefault(); document.querySelector(e.currentTarget.getAttribute("href"))?.scrollIntoView({ behavior: "smooth" }); };

  return (
    <div className="lp">
      <PublicHeader space="education" links={NAV.map(([h, t]) => [h.slice(1), t])} />

      {/* HERO */}
      <section className="lp-hero" id="top">
        <span className="lp-orb o1" /><span className="lp-orb o2" /><span className="lp-orb o3" />
        <div className="lp-wrap lp-hero-in">
          <div className="lp-hero-text">
            <span className="lp-chip"><b>MỚI</b> Cứu deadline cho bài tập nhóm</span>
            <h1>Google Maps<br /><span className="lp-grad">cho bài nhóm.</span></h1>
            <p>Phát hiện ai chưa làm và giúp nhóm xử lý <b>trước khi</b> trễ deadline. Biết nhóm về đích ngày nào, đang kẹt ở đâu, và có đường nhanh hơn để kịp hạn.</p>
            <div className="lp-hero-cta">
              <button className="lp-btn primary lg" onClick={() => open("signup")}>Bắt đầu miễn phí →</button>
              <a className="lp-btn ghost lg" href="#cach-dung" onClick={e => { e.preventDefault(); document.getElementById("cach-dung")?.scrollIntoView({ behavior: "smooth" }); }}>▶ Xem cách hoạt động</a>
            </div>
            <ul className="lp-ticks"><li>Miễn phí cho nhóm sinh viên</li><li>Không cần cài đặt</li><li>Dùng tốt trên điện thoại</li></ul>
          </div>
          <HeroVisual />
        </div>
      </section>

      {/* TÍNH NĂNG */}
      <section className="lp-sec" id="tinh-nang">
        <div className="lp-wrap lp-feat">
          <div className="lp-feat-head">
            <span className="lp-tag">TÍNH NĂNG</span>
            <h2>Mọi thứ để nhóm về đích đúng hạn</h2>
            <p>Không phải thêm một bảng ghi việc. ONTA theo dõi tiến độ và báo trước khi có người làm trễ cả nhóm.</p>
            <button className="lp-btn ghost" onClick={() => open("signup")}>Dùng thử ngay →</button>
          </div>
          <div className="lp-feat-grid">
            {FEATURES.map(f => (
              <div key={f.title} className={`lp-fcard t-${f.tone}`}><i>{f.icon}</i><b>{f.title}</b><span>{f.text}</span></div>
            ))}
          </div>
        </div>
      </section>

      {/* CÁCH DÙNG */}
      <section className="lp-sec" id="cach-dung">
        <div className="lp-wrap lp-how">
          <div className="lp-how-img">
            <img src={ART.team} alt="Nhóm sinh viên cùng làm bài" loading="lazy" />
            <div className="lp-mini-card">
              {["Giao việc · có đầu ra", "Nộp kết quả · chờ duyệt", "Cảnh báo · 1 việc trễ"].map((t, i) => <div key={t}><i className={`s${i}`}>{i === 0 ? "✓" : i === 1 ? "⇪" : "!"}</i>{t}</div>)}
            </div>
          </div>
          <div className="lp-how-text">
            <span className="lp-tag">CÁCH DÙNG</span>
            <h2>Một luồng duy nhất – có sẵn, không phải dựng</h2>
            <ol className="lp-steps">
              {FLOW.map(([t, d], i) => <li key={t}><b>{i + 1}</b><div><strong>{t}</strong><span>{d}</span></div></li>)}
            </ol>
            <button className="lp-btn dark" onClick={() => open("signup")}>Tạo nhóm đầu tiên →</button>
          </div>
        </div>
      </section>

      {/* CON SỐ (về sản phẩm, không phải số người dùng) */}
      <section className="lp-wrap">
        <div className="lp-stats">
          {[["⏱", "10 giây", "để cập nhật tiến độ"], ["✎", "4 ô", "là giao xong một việc"], ["🛟", "1 nút", "để cứu deadline"], ["₫", "0đ", "cho nhóm sinh viên"]].map(([i, n, t]) => (
            <div key={t}><i>{i}</i><div><b>{n}</b><span>{t}</span></div></div>
          ))}
        </div>
      </section>

      {/* THÔNG BÁO */}
      <section className="lp-sec lp-notify-sec" id="thong-bao">
        <div className="lp-wrap lp-notify">
          <div className="lp-notify-text">
            <span className="lp-tag">THÔNG BÁO</span>
            <h2>Không ai bỏ lỡ việc gì – <span className="lp-grad">kể cả người hay “quên”</span></h2>
            <p>ONTA tự báo đúng người, đúng lúc: ai cần làm gì, bài nào cần sửa, việc nào sắp trễ. Không cần nhắc đi nhắc lại trong Zalo.</p>
            <div className="lp-roles">
              {ROLES.map(r => (
                <div key={r.who} className="lp-role">
                  <b><i>{r.icon}</i>{r.who} nhận được</b>
                  <ul>{r.items.map(x => <li key={x}>{x}</li>)}</ul>
                </div>
              ))}
            </div>
            <button className="lp-btn primary" onClick={() => open("signup")}>Bật thông báo cho nhóm →</button>
          </div>
          <NotifyPhone />
        </div>
      </section>

      {/* BẢNG GIÁ */}
      <section className="lp-sec" id="bang-gia">
        <div className="lp-wrap">
          <div className="lp-center"><span className="lp-tag">BẢNG GIÁ</span><h2>Luồng cứu deadline luôn miễn phí</h2><p>Gói trả phí chỉ thêm tiện ích – đang trong giai đoạn thử nghiệm.</p></div>
          <div className="lp-plans">
            {PLANS.map(p => (
              <div key={p.name} className={`lp-plan ${p.hot ? "hot" : ""}`}>
                {p.hot && <span className="lp-plan-badge">Đang mở</span>}
                <b className="lp-plan-name">{p.name}</b><small>{p.sub}</small>
                <div className="lp-price"><b>{p.price}</b><span>{p.unit}</span></div>
                <ul>{p.items.map(i => <li key={i}>{i}</li>)}</ul>
                <button className={`lp-btn ${p.hot ? "primary" : "ghost"} block`} disabled={!p.hot} onClick={() => p.hot && open("signup")}>{p.cta}</button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="lp-wrap">
        <div className="lp-cta">
          <div><h2>Sẵn sàng để nhóm không còn chạy deadline?</h2><p>Tạo nhóm, gửi mã mời qua Zalo, giao việc – ONTA lo phần còn lại.</p></div>
          <button className="lp-btn white lg" onClick={() => open("signup")}>Bắt đầu miễn phí →</button>
        </div>
      </section>

      <PublicFooter />

    </div>
  );
}
