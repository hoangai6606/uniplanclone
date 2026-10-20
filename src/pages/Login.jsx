import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar } from "../components/ui.jsx";
import { HeroSlider } from "../components/Hero.jsx";

const VALUES = [
  ["✓", "Giao việc có đầu ra rõ ràng", "Mỗi việc có người phụ trách, mốc nháp, hạn chót và kết quả cần bàn giao."],
  ["⇪", "Bàn giao & duyệt", "Thành viên nộp link kết quả, nhóm trưởng duyệt hoặc yêu cầu sửa – có lịch sử minh bạch."],
  ["⚑", "Cảnh báo trễ sớm", "Tự phát hiện việc lỡ mốc, quá hạn, bị ảnh hưởng dây chuyền và gợi ý cách cứu tiến độ."]
];

const SLIDES = [
  { art: "team", caption: "Cả nhóm cùng nhìn một bảng việc – ai làm gì, đến đâu." },
  { art: "planner", caption: "Lịch, việc cần làm và deadline gom về một chỗ." },
  { art: "reminders", caption: "Nhắc hạn sớm để không ai phải chạy deadline phút chót." },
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
        <h1>Bài nhóm không còn <span className="hl">“chạy deadline”</span> phút chót.</h1>
        <p>Công cụ giúp nhóm trưởng giao việc, nhận bàn giao và phát hiện sớm thành viên có nguy cơ làm trễ cả nhóm.</p>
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
                  <h2 className="card-title">Chọn tài khoản để trải nghiệm</h2>
                  <p className="card-description" style={{ marginBottom: 14 }}>
                    Mỗi tài khoản có vai trò khác nhau. Mẹo: mở 2 tab với 2 tài khoản để thấy giao việc – bàn giao – duyệt chạy theo thời gian thực.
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
