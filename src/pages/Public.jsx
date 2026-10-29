// CÁC TRANG CÔNG KHAI (bản thiết kế 2.0 – phần C1):
// P01 Trang chủ · P02 Giới thiệu từng không gian · A01 Đăng nhập riêng cho từng không gian.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar } from "../components/ui.jsx";
import { Logo } from "../components/Brand.jsx";
import { ART } from "../components/Hero.jsx";
import heroStudy from "../assets/illustrations/hero-study.jpg";
import { navigate, useRoute } from "../lib/router.js";
import { SPACES, SPACE_IDS, setSpace } from "../lib/spaces.js";

const artOf = s => (s.art === "hero" ? heroStudy : ART[s.art]);

// ---------- Thanh trên cùng dùng chung ----------
export function PublicHeader({ space, links = [] }) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const scrollTo = (e, id) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }); };
  const sp = space ? SPACES[space] : null;
  return (
    <header className={`lp-nav ${scrolled ? "scrolled" : ""}`}>
      <div className="lp-wrap lp-nav-in">
        <a className="lp-brand" href="#/" onClick={e => { e.preventDefault(); navigate("/"); }}><Logo height={36} /></a>
        {sp && <span className="pub-space-chip" style={{ "--sp": sp.color }}>{sp.icon} {sp.name}</span>}
        <nav className="lp-links">
          {links.map(([id, t]) => <a key={id} href={`#${id}`} onClick={e => scrollTo(e, id)}>{t}</a>)}
          {!links.length && SPACE_IDS.map(id => <a key={id} href={`#/${id}`} onClick={e => { e.preventDefault(); navigate(`/${id}`); }}>{SPACES[id].name}</a>)}
        </nav>
        <div className="lp-nav-cta">
          <button className="lp-btn ghost" onClick={() => navigate(`/auth/${space || "education"}?tab=signin`)}>Đăng nhập</button>
          <button className="lp-btn primary" style={sp ? { background: sp.color } : undefined} onClick={() => navigate(space ? `/auth/${space}?tab=signup` : "/#chon")}>Bắt đầu</button>
        </div>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="lp-foot">
      <div className="lp-wrap lp-foot-in">
        <div><a className="lp-brand" href="#/" onClick={e => { e.preventDefault(); navigate("/"); }}><Logo height={34} /></a><p>Mọi kế hoạch, một nơi duy nhất – cho học tập, công việc và gia đình.</p></div>
        <div><b>Không gian</b>{SPACE_IDS.map(id => <a key={id} href={`#/${id}`} onClick={e => { e.preventDefault(); navigate(`/${id}`); }}>{SPACES[id].name} – {SPACES[id].vi}</a>)}</div>
        <div><b>Tài khoản</b><a href="#/auth/education" onClick={e => { e.preventDefault(); navigate("/auth/education?tab=signin"); }}>Đăng nhập</a><a href="#/auth/education?tab=signup" onClick={e => { e.preventDefault(); navigate("/auth/education?tab=signup"); }}>Tạo tài khoản</a></div>
      </div>
      <div className="lp-wrap lp-copy">© 2026 ONTA · Dự án nhóm sinh viên</div>
    </footer>
  );
}

// ---------- P01 Trang chủ ----------
const FAQ = [
  ["Có mất phí không?", "Không. Luồng giao việc – nộp kết quả – cảnh báo – cứu deadline cho nhóm sinh viên luôn miễn phí."],
  ["Một tài khoản dùng được cả ba không gian không?", "Được. Bạn đăng ký một lần, sau này chuyển giữa Education, Work và Family mà không cần đăng nhập lại."],
  ["Work và Family đã dùng được chưa?", "Chưa. Hiện ONTA tập trung hoàn thiện Education; Work và Family đang được xây dựng và sẽ mở khi dùng được thật."],
  ["Dữ liệu của tôi có an toàn không?", "Dữ liệu lưu trên Firebase. Chỉ thành viên trong nhóm mới xem được dữ liệu nhóm; quy tắc bảo mật kiểm tra ở máy chủ, không chỉ ẩn nút."]
];

export function Welcome() {
  const [faq, setFaq] = useState(0);
  return (
    <div className="lp">
      <PublicHeader />
      <section className="lp-hero pub-hero" id="top">
        <span className="lp-orb o1" /><span className="lp-orb o2" /><span className="lp-orb o3" />
        <div className="lp-wrap pub-hero-in">
          <span className="lp-chip"><b>MỚI</b> Một tài khoản – ba không gian</span>
          <h1>Mọi kế hoạch.<br /><span className="lp-grad">Một nơi duy nhất.</span></h1>
          <p className="pub-sub">Học tập · Công việc · Gia đình. Chọn nơi bạn muốn bắt đầu:</p>
          <div className="pub-cards" id="chon">
            {SPACE_IDS.map(id => {
              const s = SPACES[id];
              return (
                <button key={id} className="pub-card" style={{ "--sp": s.color, "--sp-soft": s.soft }} onClick={() => navigate(`/${id}`)}>
                  <span className="pub-card-ic">{s.icon}</span>
                  <b>{s.name}</b><small>{s.vi} · {s.who}</small>
                  <span className="pub-card-t">{s.tagline}</span>
                  <span className="pub-card-go">{s.ready ? "Xem & bắt đầu →" : "Sắp ra mắt · Xem trước →"}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="lp-sec" id="tinh-huong">
        <div className="lp-wrap">
          <div className="lp-center"><span className="lp-tag">3 TÌNH HUỐNG</span><h2>Vấn đề quen thuộc – cách ONTA xử lý</h2></div>
          <div className="pub-cases">
            {SPACE_IDS.map(id => {
              const s = SPACES[id];
              return (
                <div key={id} className="pub-case" style={{ "--sp": s.color, "--sp-soft": s.soft }}>
                  <div className="pub-case-h"><span>{s.icon}</span><b>{s.name}</b>{!s.ready && <em>Sắp ra mắt</em>}</div>
                  <div className="pub-case-p"><small>VẤN ĐỀ</small>{s.pains[0]}</div>
                  <div className="pub-case-arrow">↓</div>
                  <div className="pub-case-s"><small>ONTA</small>{s.gains[0]}</div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className="lp-sec" id="demo">
        <div className="lp-wrap lp-how">
          <div className="lp-how-img">
            <img src={heroStudy} alt="Ảnh minh hoạ không gian Education" loading="lazy" />
            <span className="pub-illus">Ảnh minh hoạ</span>
          </div>
          <div className="lp-how-text">
            <span className="lp-tag">ĐANG DÙNG ĐƯỢC</span>
            <h2>Education đã sẵn sàng cho nhóm của bạn</h2>
            <ol className="lp-steps">
              {[["Giao việc", "Người phụ trách, đầu ra, hạn – 4 ô là xong."], ["Nộp kết quả", "Bắt buộc có file/link, nhóm trưởng duyệt hoặc yêu cầu sửa."], ["Cảnh báo", "Gần hạn chưa nộp, im lặng nhiều ngày – báo trước khi trễ."], ["Cứu deadline", "Gợi ý chia lại việc để kịp hạn, áp dụng bằng 1 nút."]].map(([t, d], i) => (
                <li key={t}><b>{i + 1}</b><div><strong>{t}</strong><span>{d}</span></div></li>
              ))}
            </ol>
            <button className="lp-btn dark" onClick={() => navigate("/education")}>Tìm hiểu Education →</button>
          </div>
        </div>
      </section>

      <section className="lp-sec" id="faq">
        <div className="lp-wrap pub-faq">
          <div className="lp-center"><span className="lp-tag">HỎI ĐÁP</span><h2>Câu hỏi thường gặp</h2></div>
          {FAQ.map(([q, a], i) => (
            <div key={q} className={`pub-faq-item ${faq === i ? "on" : ""}`}>
              <button onClick={() => setFaq(faq === i ? -1 : i)}><b>{q}</b><span>{faq === i ? "−" : "+"}</span></button>
              {faq === i && <p>{a}</p>}
            </div>
          ))}
        </div>
      </section>
      <PublicFooter />
    </div>
  );
}

// ---------- P02 Giới thiệu không gian chưa mở (Work / Family) ----------
export function SpaceIntro({ space }) {
  const s = SPACES[space];
  return (
    <div className="lp" style={{ "--sp": s.color, "--sp-soft": s.soft }}>
      <PublicHeader space={space} />
      <section className="lp-hero">
        <div className="lp-wrap lp-hero-in">
          <div className="lp-hero-text">
            <span className="lp-chip"><b style={{ color: s.color, background: s.soft }}>{s.icon} {s.name}</b> {s.who}</span>
            <h1 style={{ fontSize: "clamp(34px, 4.6vw, 56px)" }}>{s.tagline}</h1>
            <div className="pub-soon"><b>Đang xây dựng</b> – không gian {s.name} chưa dùng được. Bạn có thể tạo tài khoản ngay; tài khoản này dùng chung với Education và sẽ vào được {s.name} khi mở.</div>
            <div className="lp-hero-cta">
              <button className="lp-btn primary lg" style={{ background: s.color }} onClick={() => navigate(`/auth/${space}?tab=signup`)}>Tạo tài khoản →</button>
              <button className="lp-btn ghost lg" onClick={() => navigate("/education")}>Dùng Education ngay</button>
            </div>
          </div>
          <div className="lp-visual"><img src={artOf(s)} alt={`Ảnh minh hoạ không gian ${s.name}`} /><span className="pub-illus">Giao diện minh hoạ</span></div>
        </div>
      </section>
      <section className="lp-sec">
        <div className="lp-wrap pub-pg">
          <div className="pub-pg-col bad"><b>Bạn thường gặp</b><ul>{s.pains.map(p => <li key={p}>{p}</li>)}</ul></div>
          <div className="pub-pg-col good"><b>{s.name} sẽ giúp bạn</b><ul>{s.gains.map(p => <li key={p}>{p}</li>)}</ul></div>
        </div>
      </section>
      <PublicFooter />
    </div>
  );
}

// ---------- A01 Đăng nhập riêng cho từng không gian ----------
export function AuthPage({ space }) {
  const { mode, backend, actions } = useApp();
  const { query } = useRoute();
  const s = SPACES[space];
  const isDemo = mode === "demo";
  const [tab, setTab] = useState(query.tab === "signup" ? "signup" : query.tab === "forgot" ? "forgot" : isDemo ? "demo" : "signin");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  useEffect(() => { setSpace(space); }, [space]);
  const submit = fn => async e => {
    e.preventDefault();
    setBusy(true);
    try { await fn(); } catch { /* toast đã báo */ } finally { setBusy(false); }
  };
  const pw = (id, auto) => (
    <div className="pw-wrap">
      <input id={id} type={showPw ? "text" : "password"} autoComplete={auto} required minLength={auto === "new-password" ? 6 : undefined} value={form.password} onChange={set("password")} />
      <button type="button" className="pw-toggle" onClick={() => setShowPw(v => !v)}>{showPw ? "Ẩn" : "Hiện"}</button>
    </div>
  );

  return (
    <div className="auth-page" style={{ "--sp": s.color, "--sp-soft": s.soft }}>
      <aside className="auth-art">
        <a className="auth-back" href="#/" onClick={e => { e.preventDefault(); navigate(`/${space}`); }}>← {s.name}</a>
        <img src={artOf(s)} alt="" />
        <div className="auth-art-text">
          <span>{s.icon} ONTA {s.name}</span>
          <h2>{s.tagline}</h2>
          <ul>{s.gains.map(g => <li key={g}>{g}</li>)}</ul>
        </div>
      </aside>

      <main className="auth-main">
        <div className="auth-card">
          <Logo height={34} />
          <div className="auth-spaces">
            {SPACE_IDS.map(id => <button key={id} className={id === space ? "on" : ""} style={{ "--sp": SPACES[id].color }} onClick={() => navigate(`/auth/${id}?tab=${tab}`, { replace: true })}>{SPACES[id].icon} {SPACES[id].name}</button>)}
          </div>
          <h1>{tab === "signup" ? "Tạo tài khoản" : tab === "forgot" ? "Quên mật khẩu" : tab === "demo" ? "Dùng thử" : s.loginTitle}</h1>
          <p className="auth-sub">{tab === "signup" ? `Một tài khoản dùng chung cho Education, Work và Family.` : tab === "forgot" ? "Nhập email, ONTA gửi đường dẫn đặt lại mật khẩu." : tab === "demo" ? "Chọn một tài khoản mẫu để xem ONTA hoạt động." : s.loginText}</p>

          {!s.ready && tab !== "forgot" && <div className="pub-soon small">Không gian {s.name} đang xây dựng – đăng nhập xong bạn sẽ thấy trang chờ và có thể vào Education.</div>}

          {tab === "signin" && !isDemo && (
            <form onSubmit={submit(() => actions.signIn(form.email, form.password))}>
              <div className="form-group"><label htmlFor="si-email">Email</label>
                <input id="si-email" type="email" autoComplete="email" required autoFocus value={form.email} onChange={set("email")} placeholder="ban@truong.edu.vn" /></div>
              <div className="form-group"><label htmlFor="si-pw">Mật khẩu</label>{pw("si-pw", "current-password")}</div>
              <button className="btn btn-primary btn-block auth-cta" disabled={busy}>{busy ? "Đang đăng nhập..." : "Đăng nhập"}</button>
              <button type="button" className="link-btn" onClick={() => setTab("forgot")}>Quên mật khẩu?</button>
            </form>
          )}

          {tab === "forgot" && (
            sent
              ? <div className="pub-soon small ok">Nếu email này có tài khoản, đường dẫn đặt lại mật khẩu đã được gửi. Hãy kiểm tra cả thư rác.</div>
              : <form onSubmit={submit(async () => { await actions.resetPassword(form.email); setSent(true); })}>
                  <div className="form-group"><label htmlFor="fp-email">Email</label>
                    <input id="fp-email" type="email" autoComplete="email" required autoFocus value={form.email} onChange={set("email")} /></div>
                  <button className="btn btn-primary btn-block auth-cta" disabled={busy || isDemo}>{isDemo ? "Chế độ demo không dùng mật khẩu" : busy ? "Đang gửi..." : "Gửi email đặt lại"}</button>
                </form>
          )}

          {tab === "signup" && (
            <form onSubmit={submit(() => (isDemo ? actions.signUp(form.name, form.email) : actions.signUp(form.name, form.email, form.password)))}>
              <div className="form-group"><label htmlFor="su-name2">Họ tên</label>
                <input id="su-name2" required autoFocus value={form.name} onChange={set("name")} placeholder="Tên hiển thị với nhóm" /></div>
              <div className="form-group"><label htmlFor="su-email2">Email</label>
                <input id="su-email2" type="email" autoComplete="email" required value={form.email} onChange={set("email")} placeholder="ban@truong.edu.vn" /></div>
              {!isDemo && <div className="form-group"><label htmlFor="su-pw2">Mật khẩu (≥ 6 ký tự)</label>{pw("su-pw2", "new-password")}</div>}
              <button className="btn btn-primary btn-block auth-cta" disabled={busy}>{busy ? "Đang tạo..." : "Tạo tài khoản"}</button>
            </form>
          )}

          {tab === "demo" && isDemo && (
            <div className="demo-accounts">
              {backend.demoUsers().map(u => (
                <button key={u.id} className="account-option demo-account" disabled={busy}
                  onClick={() => { setBusy(true); actions.signInDemo(u.id).finally(() => setBusy(false)); }}>
                  <Avatar name={u.name} id={u.id} size={38} />
                  <div className="account-option-info"><div className="account-option-name">{u.name}</div><div className="account-option-email">{u.hint || u.email}</div></div>
                  <span className="demo-go">Vào →</span>
                </button>
              ))}
            </div>
          )}

          <div className="auth-switch">
            {tab === "signup" || tab === "forgot"
              ? <>Đã có tài khoản? <button className="link-btn" onClick={() => { setTab(isDemo ? "demo" : "signin"); setSent(false); }}>Đăng nhập</button></>
              : <>Chưa có tài khoản? <button className="link-btn" onClick={() => setTab("signup")}>Tạo tài khoản</button>{isDemo && tab !== "demo" && <> · <button className="link-btn" onClick={() => setTab("demo")}>Dùng thử Demo</button></>}</>}
          </div>
          {isDemo && <p className="demo-note">Đang chạy <b>chế độ demo</b>: dữ liệu chỉ lưu trên trình duyệt này.</p>}
        </div>
      </main>
    </div>
  );
}
