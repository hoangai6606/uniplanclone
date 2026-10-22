import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar } from "../components/ui.jsx";
import { HeroSlider } from "../components/Hero.jsx";

const VALUES = [
  ["◷", "Giờ về đích", "Biết nhóm xong bài ngày nào – tính từ việc còn lại và tốc độ từng người, cập nhật liên tục."],
  ["⚠", "Chỗ đang kẹt", "Việc nào kéo cả nhóm chậm lại, ai im lặng nhiều ngày – có lý do cụ thể, không đoán mò."],
  ["↱", "Đường nhanh hơn", "Gợi ý chia lại việc để kịp deadline, xem trước kết quả rồi áp dụng bằng 1 nút."]
];

const SLIDES = [
  { art: "reminders", caption: "Báo trước khi trễ: ai im lặng, việc nào đang kéo cả nhóm chậm lại." },
  { art: "team", caption: "Kế hoạch cứu 1 chạm: chia lại việc để cả nhóm về đích đúng hạn." },
  { art: "planner", caption: "Lịch, đề tài của giảng viên và deadline gom về một chỗ." },
  { art: "progress", caption: "Theo dõi tiến độ và đóng góp của từng thành viên." },
  { art: "celebrate", caption: "Xong việc đúng hạn – cả nhóm cùng nhẹ nhõm!" }
];

export default function Login() {
  const { mode, backend, actions } = useApp();
  const [tab, setTab] = useState(mode === "demo" ? "demo" : "signin");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = fn => async e => {
    e.preventDefault();
    setBusy(true);
    try { await fn(); } catch { /* toast */ } finally { setBusy(false); }
  };

  return (
    <div className="login-page">
      <section className="login-hero">
        <span className="blob blob-a" /><span className="blob blob-b" /><span className="blob blob-c" />
        <div className="brand" style={{ color: "white", padding: 0 }}>
          <div className="brand-mark" style={{ background: "rgba(255,255,255,.18)" }}>U</div>
          <span>UniPlan</span>
        </div>
        <h1><span className="hl">Google Maps</span> cho bài nhóm.</h1>
        <p><b>Phát hiện ai chưa làm và giúp nhóm xử lý trước khi trễ deadline.</b> Trello, Notion, ClickUp làm được nhưng nhóm phải tự thiết lập – UniPlan có sẵn một luồng duy nhất:</p>
        <ol className="flow-mini">{["Giao việc", "Nộp kết quả", "Cảnh báo", "Cứu deadline"].map((s, i) => <li key={s}><b>{i + 1}</b>{s}</li>)}</ol>
        <HeroSlider slides={SLIDES} />
        <ul className="value-list">
          {VALUES.map(([icon, t, d]) => (
            <li key={t}><i className="value-icon">{icon}</i><div><strong>{t}</strong><span>{d}</span></div></li>
          ))}
        </ul>
      </section>

      <section className="login-panel">
        <div className="login-card">
          {mode === "demo" ? (
            <>
              <div className="tabs" style={{ marginBottom: 18 }}>
                <button className={`tab ${tab === "demo" ? "active" : ""}`} onClick={() => setTab("demo")}>Tài khoản mẫu</button>
                <button className={`tab ${tab === "signup" ? "active" : ""}`} onClick={() => setTab("signup")}>Tạo tài khoản demo</button>
              </div>

              {tab === "demo" && (
                <>
                  <h2 className="card-title">Thử ngay – không cần đăng ký</h2>
                  <p className="card-description" style={{ marginBottom: 14 }}>
                    Gợi ý: vào <b>Ngọc Ánh</b> (nhóm trưởng) → <b>Cứu tiến độ</b> → bấm <b>“Lập kế hoạch cứu”</b>. Muốn xem góc nhìn thành viên bị nhắc, chọn <b>Đạt</b>.
                  </p>
                  <div className="demo-accounts">
                    {backend.demoUsers().map(u => (
                      <button key={u.id} className="account-option demo-account" disabled={busy}
                        onClick={() => { setBusy(true); actions.signInDemo(u.id).finally(() => setBusy(false)); }}>
                        <Avatar name={u.name} id={u.id} size={38} />
                        <div className="account-option-info">
                          <div className="account-option-name">{u.name}</div>
                          <div className="account-option-email">{u.hint || u.email}</div>
                        </div>
                        <span className="demo-go">Vào →</span>
                      </button>
                    ))}
                  </div>
                  <button className="link-btn" onClick={() => { if (window.confirm("Xoá mọi thay đổi và khôi phục dữ liệu mẫu?")) actions.resetDemo(); }}>
                    Khôi phục dữ liệu mẫu
                  </button>
                </>
              )}

              {tab === "signup" && (
                <form onSubmit={submit(() => actions.signUp(form.name, form.email))}>
                  <h2 className="card-title" style={{ marginBottom: 14 }}>Tạo tài khoản demo</h2>
                  <div className="form-group"><label htmlFor="su-name">Họ tên</label>
                    <input id="su-name" required value={form.name} onChange={set("name")} placeholder="Nguyễn Văn A" /></div>
                  <div className="form-group"><label htmlFor="su-email">Email</label>
                    <input id="su-email" type="email" required value={form.email} onChange={set("email")} placeholder="ban@truong.edu.vn" /></div>
                  <button className="btn btn-primary btn-block" disabled={busy}>Tạo và vào UniPlan</button>
                </form>
              )}
              <p className="demo-note">Đang chạy <b>chế độ demo</b>: dữ liệu chỉ lưu trên trình duyệt này. Điền cấu hình Firebase vào <code>.env.local</code> để dùng đăng nhập và dữ liệu thật.</p>
            </>
          ) : (
            <>
              <div className="tabs" style={{ marginBottom: 18 }}>
                <button className={`tab ${tab === "signin" ? "active" : ""}`} onClick={() => setTab("signin")}>Đăng nhập</button>
                <button className={`tab ${tab === "signup" ? "active" : ""}`} onClick={() => setTab("signup")}>Đăng ký</button>
              </div>

              {tab === "signin" && (
                <form onSubmit={submit(() => actions.signIn(form.email, form.password))}>
                  <div className="form-group"><label htmlFor="si-email">Email</label>
                    <input id="si-email" type="email" autoComplete="email" required value={form.email} onChange={set("email")} /></div>
                  <div className="form-group"><label htmlFor="si-pw">Mật khẩu</label>
                    <input id="si-pw" type="password" autoComplete="current-password" required value={form.password} onChange={set("password")} /></div>
                  <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Đang đăng nhập..." : "Đăng nhập"}</button>
                  <button type="button" className="link-btn" onClick={() => {
                    if (!form.email) return window.alert("Nhập email trước rồi bấm lại.");
                    actions.resetPassword(form.email);
                  }}>Quên mật khẩu?</button>
                </form>
              )}

              {tab === "signup" && (
                <form onSubmit={submit(() => actions.signUp(form.name, form.email, form.password))}>
                  <div className="form-group"><label htmlFor="su-name2">Họ tên</label>
                    <input id="su-name2" required value={form.name} onChange={set("name")} placeholder="Tên hiển thị với nhóm" /></div>
                  <div className="form-group"><label htmlFor="su-email2">Email</label>
                    <input id="su-email2" type="email" autoComplete="email" required value={form.email} onChange={set("email")} /></div>
                  <div className="form-group"><label htmlFor="su-pw2">Mật khẩu (≥ 6 ký tự)</label>
                    <input id="su-pw2" type="password" autoComplete="new-password" minLength={6} required value={form.password} onChange={set("password")} /></div>
                  <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Đang tạo..." : "Tạo tài khoản"}</button>
                </form>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
