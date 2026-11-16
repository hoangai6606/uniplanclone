// TRANG CÔNG KHAI ONTA – thiết kế mới hoàn toàn.
// P01 Trang chủ · P02 ba trang giới thiệu (mỗi không gian một phong cách) · A01 ba trang đăng nhập.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { isPaymentEnabled } from "../services/config.js";
import { Avatar } from "../components/ui.jsx";
import { Logo, Mark } from "../components/Brand.jsx";
import heroStudy from "../assets/illustrations/hero-study.jpg";
import { navigate, useRoute } from "../lib/router.js";
import { copyText } from "../lib/utils.js";
import { SPACES, SPACE_IDS, setSpace, getSpace } from "../lib/spaces.js";
import { TIERS, publicFeatures, STATUS_LABEL, formatVnd } from "../lib/plans.js";

const go = to => e => { e?.preventDefault?.(); navigate(to); };

function TopBar({ space, dark }) {
  const { user } = useApp();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const f = () => setScrolled(window.scrollY > 8); window.addEventListener("scroll", f); return () => window.removeEventListener("scroll", f); }, []);
  return (
    <header className={`pg-bar ${scrolled ? "scrolled" : ""} ${dark ? "dark" : ""}`}>
      <div className="pg-wrap pg-bar-in">
        <a href="#/" onClick={go("/")} className="pg-logo">{dark ? <Logo height={32} light /> : <Logo height={32} />}</a>
        <nav className="pg-links">
          {SPACE_IDS.map(id => <a key={id} href={`#/${id}`} onClick={go(`/${id}`)} className={space === id ? "on" : ""}>{SPACES[id].icon} {SPACES[id].name}</a>)}
          <a href="#/bang-gia" onClick={go("/bang-gia")} className={space === "pricing" ? "on" : ""}>💎 Bảng giá</a>
          <a href="#/demo" onClick={go("/demo")} className={space === "demo" ? "on" : ""}>🎬 Demo 3 gói</a>
        </nav>
        <div className="pg-bar-cta">
          {user ? <button className="pg-btn solid" onClick={go("/app/" + getSpace())}>Vào ứng dụng →</button> : <>
          <button className="pg-btn ghost" onClick={go(`/auth/${space || "education"}?tab=signin`)}>Đăng nhập</button>
          <button className="pg-btn solid" onClick={go(space ? `/auth/${space}?tab=signup` : "/auth/education?tab=signup")}>Bắt đầu miễn phí</button>
          </>}
        </div>
      </div>
    </header>
  );
}

function Foot({ dark }) {
  return (
    <footer className={`pg-foot ${dark ? "dark" : ""}`}>
      <div className="pg-wrap pg-foot-in">
        <div>{dark ? <Logo height={30} light /> : <Logo height={30} />}<p>Một tài khoản cho việc học, việc làm và việc nhà.</p></div>
        <div><b>Không gian</b>{SPACE_IDS.map(id => <a key={id} href={`#/${id}`} onClick={go(`/${id}`)}>{SPACES[id].name} · {SPACES[id].vi}</a>)}</div>
        <div><b>ONTA</b><a href="#/bang-gia" onClick={go("/bang-gia")}>Bảng giá</a></div>
        <div><b>Tài khoản</b><a href="#/auth/education" onClick={go("/auth/education?tab=signin")}>Đăng nhập</a><a href="#/auth/education?tab=signup" onClick={go("/auth/education?tab=signup")}>Tạo tài khoản</a></div>
      </div>
      <div className="pg-wrap pg-copy">© 2026 ONTA · Dự án nhóm sinh viên</div>
    </footer>
  );
}

/* ---------- Mô hình thu nhỏ của từng không gian (vẽ bằng CSS) ---------- */
function MiniEdu() {
  return (
    <div className="mini mini-edu">
      <div className="mini-edu-eta"><small>VỀ ĐÍCH DỰ KIẾN</small><b>Thứ Năm, 29/10</b><span>Trễ 2 ngày – có đường nhanh hơn ↱</span></div>
      {[["Khảo sát 30 người", "Đạt", "Quá 1 ngày", "bad"], ["Thiết kế slide", "Lan", "Chờ duyệt", "rev"], ["Phân tích thị trường", "Phương", "Đã duyệt", "ok"]].map(([t, n, s, c]) => (
        <div key={t} className="mini-edu-row"><i className={c} /><span>{t}<small>{n}</small></span><em className={c}>{s}</em></div>
      ))}
    </div>
  );
}
function MiniWork() {
  const cols = [["Cần làm", [["WRK-14", "Landing page 11/11", "▲"]]], ["Đang làm", [["WRK-12", "Banner Facebook", "!!!"], ["WRK-9", "Kịch bản video", "■"]]], ["Review", [["WRK-7", "Bảng giá mới", "▲"]]]];
  return (
    <div className="mini mini-work">
      {cols.map(([h, cards]) => (
        <div key={h} className="mini-work-col"><small>{h}</small>{cards.map(([k, t, p]) => <div key={k} className="mini-work-card"><span>{k}</span><b>{t}</b><em>{p}</em></div>)}</div>
      ))}
    </div>
  );
}
function MiniFamily() {
  return (
    <div className="mini mini-fam">
      <div className="mini-fam-ring"><b>3/5</b><small>việc xong</small></div>
      {[["🗑️", "Đổ rác", "Minh", true], ["🍽️", "Rửa bát", "Hoa", false], ["🪴", "Tưới cây", "Bé Na", false]].map(([i, t, n, d]) => (
        <div key={t} className={`mini-fam-row ${d ? "done" : ""}`}><span>{i}</span><b>{t}<small>{n}</small></b><em>{d ? "✓" : ""}</em></div>
      ))}
      <div className="mini-fam-shop">🛒 Trứng · Rau muống · Sữa</div>
    </div>
  );
}
const MINI = { education: MiniEdu, work: MiniWork, family: MiniFamily };

/* ---------- P01 TRANG CHỦ ---------- */
const FAQ = [
  ["Có mất phí không?", "Không. Cả ba không gian đều miễn phí cho cá nhân, nhóm học tập, nhóm nhỏ và gia đình."],
  ["Một tài khoản dùng được cả ba không gian?", "Được. Đăng ký một lần, bấm nút chuyển không gian ở góc trái là sang Education, Work hoặc Family – không đăng nhập lại."],
  ["Dữ liệu các không gian có bị lẫn nhau không?", "Không. Nhóm học tập, workspace công việc và nhà của bạn là ba nơi lưu riêng; chỉ thành viên của từng nơi mới xem được."],
  ["Mời người khác vào bằng cách nào?", "Mỗi nhóm / workspace / nhà có một mã mời 6 ký tự. Gửi mã qua Zalo, người nhận đăng nhập rồi nhập mã là vào."]
];

export function Welcome() {
  const [faq, setFaq] = useState(0);
  return (
    <div className="pg pg-home">
      <TopBar dark />
      <section className="home-hero">
        <div className="home-grid" />
        <div className="pg-wrap home-hero-in">
          <span className="home-pill"><i />Một tài khoản · ba không gian</span>
          <h1>Mọi kế hoạch.<br /><span>Một nơi duy nhất.</span></h1>
          <p>Học nhóm không chạy deadline, team làm việc không rơi việc, cả nhà không quên việc nhà. Mỗi không gian một cách làm – cùng chung một tài khoản.</p>
          <div className="home-cta">
            <button className="pg-btn glow lg" onClick={go("/auth/education?tab=signup")}>Bắt đầu miễn phí →</button>
            <a className="pg-btn outline lg" href="#chon" onClick={e => { e.preventDefault(); document.getElementById("chon")?.scrollIntoView({ behavior: "smooth" }); }}>Chọn không gian</a>
          </div>
        </div>
        <div className="pg-wrap home-bento" id="chon">
          {SPACE_IDS.map(id => {
            const s = SPACES[id]; const M = MINI[id];
            return (
              <button key={id} className={`home-tile tile-${id}`} onClick={go(`/${id}`)}>
                <div className="home-tile-h"><span className="home-tile-ic">{s.icon}</span><div><b>{s.name}</b><small>{s.vi} · {s.who}</small></div><em>→</em></div>
                <p>{s.tagline}</p>
                <M />
              </button>
            );
          })}
        </div>
      </section>

      <section className="pg-sec">
        <div className="pg-wrap">
          <div className="pg-center"><span className="pg-eyebrow">VÌ SAO LÀ ONTA</span><h2>Không phải thêm một app ghi chú</h2><p>Mỗi không gian được thiết kế cho đúng một kiểu kế hoạch – nên bạn không phải tự dựng gì cả.</p></div>
          <div className="home-why">
            {[["⚡", "Biết việc cần làm tiếp theo", "Mở ra là thấy ngay việc hôm nay, việc sắp trễ và ai đang chờ bạn."], ["🔗", "Mọi thứ tự liên kết", "Thêm hạn vào việc là lịch cập nhật; giao việc là người nhận được báo."], ["🧾", "Xong phải có bằng chứng", "Việc học nhóm có nộp – duyệt – sửa và nhật ký, không “báo xong suông”."], ["🔒", "Dữ liệu tách biệt, an toàn", "Học tập, công việc, gia đình lưu riêng; quyền truy cập kiểm tra ở máy chủ."]].map(([i, t, d]) => (
              <div key={t} className="home-why-c"><i>{i}</i><b>{t}</b><span>{d}</span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="pg-sec alt">
        <div className="pg-wrap home-faq">
          <div><span className="pg-eyebrow">HỎI ĐÁP</span><h2>Câu hỏi thường gặp</h2><p>Chưa thấy câu trả lời? Tạo tài khoản và dùng thử – hoàn toàn miễn phí.</p></div>
          <div>{FAQ.map(([q, a], i) => (
            <div key={q} className={`pg-faq ${faq === i ? "on" : ""}`}><button onClick={() => setFaq(faq === i ? -1 : i)}><b>{q}</b><span>{faq === i ? "−" : "+"}</span></button>{faq === i && <p>{a}</p>}</div>
          ))}</div>
        </div>
      </section>
      <Foot dark />
    </div>
  );
}

/* ---------- P02 GIỚI THIỆU TỪNG KHÔNG GIAN ---------- */
const INTRO = {
  education: {
    eyebrow: "ONTA EDUCATION", title: <>Bài nhóm không còn<br /><mark>chạy deadline</mark> phút chót.</>,
    text: "Giao việc có đầu ra, nộp kết quả có bằng chứng, nhóm trưởng duyệt hoặc yêu cầu sửa – và biết trước nhóm có kịp hạn hay không.",
    cta: "Bắt đầu học nhóm",
    feats: [["✓", "Giao việc có đầu ra", "Người phụ trách, hạn, mốc nháp, việc phải chờ."], ["⇪", "Nộp & duyệt", "Nộp link, nhóm trưởng duyệt hoặc yêu cầu sửa."], ["⚑", "Cứu tiến độ", "Dự báo ngày về đích, chỉ chỗ kẹt, gợi ý chia lại việc."], ["%", "Đóng góp minh bạch", "Ai làm bao nhiêu %, xuất PDF nộp giảng viên."], ["◔", "Góc học tập", "Pomodoro có chuỗi ngày học, đếm ngược kỳ thi, tính GPA hệ 4."], ["❐", "Tủ tài liệu", "Đề bài của giảng viên, tài liệu nhóm, hạn nộp."]],
    steps: ["Tạo nhóm, gửi mã mời qua Zalo", "Giao việc kèm đầu ra và hạn", "Thành viên nộp link kết quả", "Nhóm trưởng duyệt – ONTA cảnh báo nếu sắp trễ"]
  },
  work: {
    eyebrow: "ONTA WORK", title: <>Ship đúng hạn.<br /><mark>Không rơi việc nào.</mark></>,
    text: "Dự án, việc, người phụ trách và deadline của cả team trên một bảng. Kéo thả để cập nhật, nhìn là biết việc nào đang quá hạn.",
    cta: "Tạo workspace",
    feats: [["▦", "Kanban kéo thả", "Backlog → Cần làm → Đang làm → Review → Xong."], ["◆", "Dự án có tiến độ", "Thanh % hoàn thành và số việc quá hạn mỗi dự án."], ["◫", "Khối lượng & radar", "Thấy ai quá tải, ONTA gợi ý chuyển bớt việc; radar chấm deadline 14 ngày."], ["☀", "Standup hằng ngày", "Hôm qua / hôm nay / vướng mắc – điền sẵn từ việc của bạn."], ["💬", "Bình luận trong việc", "Trao đổi ngay trên từng việc, không trôi tin trong chat."], ["!!!", "4 mức ưu tiên", "Khẩn cấp · Cao · Vừa · Thấp – có mã WRK-12."]],
    steps: ["Tạo workspace cho team", "Tạo dự án và việc, gán người phụ trách", "Kéo thả trên Kanban khi cập nhật", "Theo dõi quá hạn và tiến độ dự án"]
  },
  family: {
    eyebrow: "ONTA FAMILY", title: <>Việc nhà chia đều,<br /><mark>cả nhà nhẹ nhàng.</mark></>,
    text: "Ai đổ rác hôm nay, tối nay ăn gì, cuối tuần có lịch gì – cả nhà cùng xem trên điện thoại, tích xong là mọi người cùng thấy.",
    cta: "Tạo nhà của bạn",
    feats: [["🧹", "Việc nhà lặp lại", "Đổ rác T2·T4·T6, tưới cây hằng ngày – tự lên lịch."], ["🏆", "Bảng vàng tích sao", "Làm việc nhà được sao, lên bục tuần, đổi phần thưởng cả nhà đặt."], ["🍲", "Thực đơn tuần", "Lên món sáng–trưa–tối, một chạm đẩy nguyên liệu sang đi chợ."], ["🛒", "Đi chợ chung", "Ai cũng thêm được, ai đi chợ tích là xong."], ["📅", "Lịch gia đình", "Sinh nhật, họp phụ huynh, khám bệnh – 7 ngày tới."], ["📱", "Dùng trên điện thoại", "Thanh tab dưới đáy, nút to, một chạm."]],
    steps: ["Tạo nhà, mời người thân", "Thêm việc nhà và ngày lặp lại", "Mỗi người tích việc của mình", "Cùng một danh sách đi chợ"]
  }
};

export function SpaceIntro({ space }) {
  const s = SPACES[space]; const x = INTRO[space]; const M = MINI[space];
  const dark = space === "work";
  return (
    <div className={`pg pg-${space}`}>
      <TopBar space={space} dark={dark} />
      <section className="in-hero">
        <div className="pg-wrap in-hero-in">
          <div className="in-hero-t">
            <span className="pg-eyebrow">{x.eyebrow}</span>
            <h1>{x.title}</h1>
            <p>{x.text}</p>
            <div className="home-cta">
              <button className="pg-btn solid lg" onClick={go(`/auth/${space}?tab=signup`)}>{x.cta} →</button>
              <button className="pg-btn ghost lg" onClick={go(`/auth/${space}?tab=signin`)}>Tôi đã có tài khoản</button>
            </div>
          </div>
          <div className="in-hero-v">
            {space === "education" ? <div className="in-photo"><img src={heroStudy} alt="Ảnh minh hoạ nhóm sinh viên" /><span>Ảnh minh hoạ</span><MiniEdu /></div> : <M />}
          </div>
        </div>
      </section>
      <section className="pg-sec">
        <div className="pg-wrap">
          <div className="pg-center"><span className="pg-eyebrow">TÍNH NĂNG</span><h2>Dành riêng cho {s.vi.toLowerCase()}</h2></div>
          <div className="in-feats">{x.feats.map(([i, t, d]) => <div key={t} className="in-feat"><i>{i}</i><b>{t}</b><span>{d}</span></div>)}</div>
        </div>
      </section>
      <section className="pg-sec alt">
        <div className="pg-wrap in-steps-w">
          <div><span className="pg-eyebrow">BẮT ĐẦU TRONG 4 BƯỚC</span><h2>Đơn giản như vậy thôi</h2></div>
          <ol className="in-steps">{x.steps.map((t, i) => <li key={t}><b>{String(i + 1).padStart(2, "0")}</b>{t}</li>)}</ol>
        </div>
      </section>
      <section className="pg-wrap"><div className="in-cta"><div><h2>Sẵn sàng thử {s.name}?</h2><p>Miễn phí · không cần cài đặt · dùng chung tài khoản với các không gian khác.</p></div><button className="pg-btn invert lg" onClick={go(`/auth/${space}?tab=signup`)}>{x.cta} →</button></div></section>
      <Foot dark={dark} />
    </div>
  );
}

/* ---------- A01 ĐĂNG NHẬP – mỗi không gian một giao diện ---------- */
// Đã gửi email đặt lại mật khẩu: chỉ chỗ tìm thư, cho gửi lại sau 60 giây (tránh Firebase chặn vì gửi dồn).
function ForgotSent({ email, onResend }) {
  const [wait, setWait] = useState(60);
  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait(w => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);
  return (
    <div className="au-sent">
      <div className="au-note ok">Đã gửi đường dẫn đặt lại mật khẩu tới <b>{email}</b> (nếu email này có tài khoản ONTA).</div>
      <ol>
        <li>Mở hộp thư, tìm thư từ <b>noreply@uniplan-c759d.firebaseapp.com</b>.</li>
        <li>Không thấy? Xem <b>Thư rác</b>, tab <b>Quảng cáo / Cập nhật</b>, hoặc tìm “uniplan-c759d”. Thư có thể đến chậm vài phút.</li>
        <li>Bấm đường dẫn, đặt mật khẩu mới, rồi quay lại đây đăng nhập.</li>
      </ol>
      <button className="au-submit" disabled={wait > 0} onClick={async () => { try { await onResend(); setWait(60); } catch { /* đã báo lỗi */ } }}>{wait > 0 ? `Gửi lại sau ${wait}s` : "Gửi lại email"}</button>
    </div>
  );
}

export function AuthPage({ space }) {
  const { mode, backend, actions } = useApp();
  const { query } = useRoute();
  const s = SPACES[space]; const M = MINI[space];
  const isDemo = mode === "demo";
  const [tab, setTab] = useState(query.tab === "signup" ? "signup" : query.tab === "forgot" ? "forgot" : isDemo ? "demo" : "signin");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  useEffect(() => { setSpace(space); }, [space]);
  const submit = fn => async e => { e.preventDefault(); setBusy(true); try { await fn(); } catch { /* toast */ } finally { setBusy(false); } };
  const pw = (id, auto) => (
    <div className="au-pw">
      <input id={id} type={showPw ? "text" : "password"} autoComplete={auto} required minLength={auto === "new-password" ? 6 : undefined} value={form.password} onChange={set("password")} placeholder="••••••••" />
      <button type="button" onClick={() => setShowPw(v => !v)}>{showPw ? "Ẩn" : "Hiện"}</button>
    </div>
  );
  const head = { signup: ["Tạo tài khoản", "Một tài khoản dùng chung cho Education, Work và Family."], forgot: ["Quên mật khẩu", "Nhập email, ONTA gửi đường dẫn đặt lại mật khẩu."], demo: ["Dùng thử", "Chọn một tài khoản mẫu."], signin: [s.loginTitle, s.loginText] }[tab];

  const card = (
    <div className="au-card">
      <a href={`#/${space}`} onClick={go(`/${space}`)} className="au-logo">{space === "work" ? <Logo height={30} light /> : <Logo height={30} />}</a>
      <div className="au-spaces">{SPACE_IDS.map(id => <button key={id} className={id === space ? "on" : ""} onClick={() => navigate(`/auth/${id}?tab=${tab}`, { replace: true })}>{SPACES[id].icon} {SPACES[id].name}</button>)}</div>
      <h1>{head[0]}</h1>
      <p className="au-sub">{head[1]}</p>

      {tab === "signin" && !isDemo && (
        <form onSubmit={submit(() => actions.signIn(form.email, form.password))}>
          <label htmlFor="si-email">Email</label>
          <input id="si-email" type="email" autoComplete="email" required autoFocus value={form.email} onChange={set("email")} placeholder="ban@email.com" />
          <label htmlFor="si-pw">Mật khẩu <button type="button" className="au-link right" onClick={() => setTab("forgot")}>Quên mật khẩu?</button></label>{pw("si-pw", "current-password")}
          <button className="au-submit" disabled={busy}>{busy ? "Đang đăng nhập..." : "Đăng nhập"}</button>
        </form>
      )}
      {tab === "forgot" && (sent
        ? <ForgotSent email={form.email} onResend={() => actions.resetPassword(form.email)} />
        : <form onSubmit={submit(async () => { await actions.resetPassword(form.email); setSent(true); })}>
            <label htmlFor="fp-email">Email</label>
            <input id="fp-email" type="email" required autoFocus value={form.email} onChange={set("email")} placeholder="ban@email.com" />
            <button className="au-submit" disabled={busy || isDemo}>{isDemo ? "Chế độ demo không dùng mật khẩu" : busy ? "Đang gửi..." : "Gửi email đặt lại"}</button>
          </form>)}
      {tab === "signup" && (
        <form onSubmit={submit(() => (isDemo ? actions.signUp(form.name, form.email) : actions.signUp(form.name, form.email, form.password)))}>
          <label htmlFor="su-name2">Họ tên</label>
          <input id="su-name2" required autoFocus value={form.name} onChange={set("name")} placeholder="Tên hiển thị" />
          <label htmlFor="su-email2">Email</label>
          <input id="su-email2" type="email" autoComplete="email" required value={form.email} onChange={set("email")} placeholder="ban@email.com" />
          {!isDemo && <><label htmlFor="su-pw2">Mật khẩu (≥ 6 ký tự)</label>{pw("su-pw2", "new-password")}</>}
          <button className="au-submit" disabled={busy}>{busy ? "Đang tạo..." : "Tạo tài khoản"}</button>
        </form>
      )}
      {tab === "demo" && isDemo && (
        <div className="au-demo">{backend.demoUsers().map(u => (
          <button key={u.id} disabled={busy} onClick={() => { setBusy(true); actions.signInDemo(u.id).finally(() => setBusy(false)); }}>
            <Avatar name={u.name} id={u.id} size={34} /><span><b>{u.name}</b><small>{u.hint || u.email}</small></span><em>→</em>
          </button>))}
        </div>
      )}
      <div className="au-switch">
        {tab === "signup" || tab === "forgot"
          ? <>Đã có tài khoản? <button className="au-link" onClick={() => { setTab(isDemo ? "demo" : "signin"); setSent(false); }}>Đăng nhập</button></>
          : <>Chưa có tài khoản? <button className="au-link" onClick={() => setTab("signup")}>Tạo tài khoản</button>{isDemo && tab !== "demo" && <> · <button className="au-link" onClick={() => setTab("demo")}>Dùng thử</button></>}</>}
      </div>
    </div>
  );

  if (space === "work") {
    return (
      <div className="au au-work">
        <div className="au-work-grid" />
        <div className="au-work-in">
          <div className="au-work-side"><span className="pg-eyebrow">ONTA WORK</span><h2>{s.tagline}</h2><MiniWork /></div>
          {card}
        </div>
      </div>
    );
  }
  if (space === "family") {
    return (
      <div className="au au-fam">
        <span className="au-blob b1" /><span className="au-blob b2" />
        <div className="au-fam-in">
          <div className="au-fam-side"><span className="au-fam-emoji">🏡</span><h2>{s.tagline}</h2><MiniFamily /></div>
          {card}
        </div>
      </div>
    );
  }
  return (
    <div className="au au-edu">
      <aside className="au-edu-art">
        <img src={heroStudy} alt="" />
        <div className="au-edu-art-t"><span><Mark size={22} /> ONTA Education</span><h2>{s.tagline}</h2><M /></div>
      </aside>
      <main className="au-edu-main">{card}</main>
    </div>
  );
}

/* ---------- Bảng giá (xem docs/GOI_DICH_VU.md) – chỉ ghi đúng trạng thái thật của từng tính năng ---------- */
const PRICING_FAQ = [
  ["Gói tính theo người hay theo nhóm?", "Theo từng nhóm học tập hoặc workspace. Khi một nhóm nâng cấp, mọi thành viên trong nhóm đó dùng chung quyền. Gói nào cũng làm nhóm được – gói cao hơn giải quyết công việc phức tạp hơn, không phải được thêm người."],
  ["Thanh toán thế nào?", "Nhóm trưởng bấm Nâng cấp, chọn nhóm, gói và số tháng (1, 3 hoặc 6) → ONTA tạo mã QR chuyển khoản có sẵn số tiền và nội dung. Quét bằng app ngân hàng bất kỳ; khi tiền vào, gói tự bật cho cả nhóm, thường trong 1 phút. Còn hạn mà gia hạn thì thời gian được cộng nối tiếp."],
  ["Trợ lý ONTA có phải AI không?", "Hiện tại chưa. Trợ lý Plus/Pro (gợi ý dàn ý, khung bản nháp, tóm tắt, tự kiểm tra, đối chiếu yêu cầu đề bài, hồ sơ bàn giao, Hỏi ONTA) chạy bằng quy tắc trên chính dữ liệu nhóm bạn nhập: không gọi AI, không tạo nguồn mới, câu nào không hiểu thì nói rõ. Khi tích hợp AI thật, ONTA sẽ công bố hạn mức sử dụng – không quảng cáo “không giới hạn”."],
  ["Hết hạn thì sao?", "Nhóm trở về gói Free, giữ nguyên toàn bộ tính năng đang miễn phí. Dữ liệu và kết quả đã tạo không bị xoá chỉ vì ngừng trả tiền."],
  ["Tài liệu của nhóm có an toàn không?", "Chỉ tài liệu bạn chọn mới được xử lý, và chỉ thành viên trong nhóm xem được kết quả. Trước lần dùng AI đầu tiên, ONTA sẽ nói rõ tài liệu được gửi tới nhà cung cấp AI nào, để làm gì và lưu bao lâu; bạn xoá được tài liệu và kết quả."]
];

function StatusChip({ status }) {
  return <span className={`pr-chip s-${status}`}>{STATUS_LABEL[status]}</span>;
}

// Bán lợi ích, không liệt kê tính năng: mỗi gói 3 điều nhóm nhận được. Chi tiết tính năng nằm trong phần mở rộng.
// Ba gói là ba mức hỗ trợ cùng MỘT hành trình bài nhóm (1 Tạo nhóm · 2 Phân công · 3 Thực hiện · 4 Cứu tiến độ · 5 Bàn giao & duyệt · 6 Hoàn thiện)
const JOURNEY = { free: "Đủ cả hành trình: giao việc, làm, cứu tiến độ, bàn giao, duyệt – thao tác thủ công.", plus: "Dành cho người làm bài: viết phần của mình có nguồn, và tự cứu khi bị kẹt.", pro: "Dành cho nhóm trưởng: cứu nhiều phần cùng lúc, bàn giao đúng người, hoàn thiện bản nộp chung." };
const BENEFITS = {
  free: ["Giao việc rõ ai làm gì, hạn khi nào, đầu ra là gì; nộp – duyệt – sửa ở một nơi", "Cứu tiến độ: cảnh báo sớm có minh chứng, hồ sơ cứu có hạn phản hồi, bàn giao phải được người nhận đồng ý", "Nhật ký đóng góp có minh chứng, xuất báo cáo Word cho giảng viên"],
  plus: ["Bị kẹt: thấy ngay phần bài còn thiếu ý nào và có kế hoạch làm tiếp theo từng ngày tới trước hạn", "Viết phần của mình có dàn ý theo đề tài, lưu nguồn, chèn trích dẫn APA; khung bản nháp chỉ dùng nguồn bạn đã lưu", "Tự kiểm tra 6 tiêu chí trước khi gửi duyệt; ôn thi cả nhóm và rà lỗi trình bày"],
  pro: ["Nhiều phần cùng chậm: duyệt một phương án cứu, ONTA gửi việc tới từng người và theo dõi tới khi duyệt đạt", "Có người bỏ dở: ONTA đề xuất người nhận phù hợp và tự điền hồ sơ bàn giao – không mất phần đã làm", "Đối chiếu bài với từng yêu cầu đề bài, kiểm tra sẵn sàng nộp và xuất hồ sơ Word"]
};
const BULLET_TAG = { now: "Có ngay", soon: "Đang làm", ai: "Khi có AI" };
function FeatureBox({ f }) {
  return (
    <div className={`pr-feat s-${f.status}`}>
      <div className="pr-feat-h"><b>{f.name}</b><StatusChip status={f.status} /></div>
      <ul>{f.bullets.map(([x, k]) => <li key={x} className={`k-${k}`}><span>{x}</span><em>{BULLET_TAG[k]}</em></li>)}</ul>
    </div>
  );
}

export function PricingPage() {
  const { user, backend } = useApp();
  const canBuy = isPaymentEnabled || backend?.mode === "demo";
  const feats = publicFeatures();
  const [open, setOpen] = useState(0);
  const start = user ? go(`/app/${getSpace()}`) : go("/auth/education?tab=signup");
  const plans = [
    { t: TIERS.free, cta: user ? "Đang dùng – miễn phí" : "Bắt đầu miễn phí", ok: true },
    { t: TIERS.plus, lead: "Toàn bộ Free, thêm:", feats: feats.filter(f => f.tier === "plus"), hot: true },
    { t: TIERS.pro, lead: "Toàn bộ Free và Plus, thêm:", feats: feats.filter(f => f.tier === "pro") }
  ];
  const rows = [
    ["Education, Work, Family", "free"], ["Tạo nhóm, giao việc, nộp – duyệt, đóng góp", "free"], ["Cứu tiến độ đầy đủ", "free"], ["Pomodoro, kỳ thi, GPA", "free"],
    ...feats.map(f => [f.name, f.tier, f.status, f.what])
  ];
  const has = (need, col) => TIERS[col].rank >= TIERS[need].rank;
  return (
    <div className="pg pg-pricing">
      <TopBar space="pricing" />
      <section className="pr-hero pg-wrap">
        <span className="pg-eyebrow">BẢNG GIÁ</span>
        <h1>Gói nào cũng làm nhóm được.</h1>
        <p>Gói cao hơn giải quyết công việc phức tạp hơn – không phải được thêm người. Gói gắn theo từng nhóm, mọi thành viên dùng chung.</p>
        <div className="home-cta"><button className="pg-btn ghost lg" onClick={go("/demo")}>🎬 Xem demo từng gói với dữ liệu mẫu</button></div>
      </section>

      <section className="pg-wrap pr-cards">
        {plans.map(({ t, lead, feats: fs, cta, ok, hot }) => (
          <div key={t.id} className={`pr-card ${t.id} ${hot ? "hot" : ""}`}>
            <div className="pr-card-h"><b>ONTA {t.name}</b>{ok ? <span className="pr-tag free">Miễn phí</span> : hot ? <span className="pr-tag">Gói nâng cấp thứ nhất</span> : <span className="pr-tag pro">Cho đồ án nhóm</span>}</div>
            <div className="pr-price">{t.price ? <>{formatVnd(t.price)}<small>/nhóm/tháng</small></> : <>0đ<small>mãi mãi</small></>}</div>
            <p className="pr-for"><b>Dành cho:</b> {t.audience}</p>
            <p className="pr-journey">{JOURNEY[t.id]}</p>
            <ul className="pr-benefits">{BENEFITS[t.id].map(x => <li key={x}>{x}</li>)}</ul>
            {!ok && <p className="pr-status">Mọi mục ghi “Có ngay” đều dùng được hôm nay – chạy bằng quy tắc trên dữ liệu nhóm bạn nhập (chưa phải AI). Mục “Khi có AI” chưa dùng được.</p>}
            <details className="pr-extra">
              <summary>{ok ? "Xem tính năng" : `Xem tính năng và trạng thái (${fs.length})`}</summary>
              {lead && <small className="pr-lead">{lead}</small>}
              {t.items && <ul>{t.items.map(x => <li key={x}><span>{x}</span></li>)}</ul>}
              {fs && fs.map(f => <FeatureBox key={f.id} f={f} />)}
            </details>
            {ok
              ? <button className="pg-btn solid lg" onClick={start}>{cta} →</button>
              : canBuy
                ? <button className="pg-btn solid lg" onClick={go(user ? `/thanh-toan?tier=${t.id}` : "/auth/education?tab=signup")}>{user ? `Nâng cấp ${t.name}` : "Đăng ký để nâng cấp"} →</button>
                : <button className="pg-btn ghost lg" disabled>Sắp mở thanh toán</button>}
          </div>
        ))}
      </section>

      <details className="pg-wrap pr-table-w pr-compare">
        <summary><h2>So sánh chi tiết các gói</h2><span>Bấm để mở</span></summary>
        <table className="pr-table">
          <thead><tr><th>Năng lực</th><th>Free</th><th>Plus</th><th>Pro</th></tr></thead>
          <tbody>
            {rows.map(([name, need, st, what]) => (
              <tr key={name}>
                <td><b>{name}</b>{st && <StatusChip status={st} />}{what && <small>{what}</small>}</td>
                {["free", "plus", "pro"].map(c => <td key={c} className="pr-cell">{has(need, c) ? "✓" : "—"}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="pr-note">“Có ngay” = dùng được ở bản thử nghiệm hiện tại. “Đang làm” = đang xây, chưa dùng được. “Khi có AI” = phần tự động sẽ có khi ONTA tích hợp AI. “Sắp phát triển” và “Phát triển sau” = chưa dùng được. Giá trên là giá dự kiến; hạn mức xử lý AI sẽ công bố khi có AI.</p>
      </details>

      <section className="pg-wrap pr-faq">
        <h2>Câu hỏi thường gặp</h2>
        {PRICING_FAQ.map(([q, a], i) => (
          <div key={q} className={`pg-faq ${open === i ? "on" : ""}`}>
            <button onClick={() => setOpen(open === i ? -1 : i)}><b>{q}</b><span>{open === i ? "−" : "+"}</span></button>
            {open === i && <p>{a}</p>}
          </div>
        ))}
      </section>
      <Foot />
    </div>
  );
}

/* ---------- Hướng dẫn demo 3 gói (dữ liệu trình diễn chỉ có ở chế độ demo) ---------- */
export const DEMO_SITE = "https://onta-demo.vercel.app";
const SAMPLE_NOTES = "Định giá thâm nhập là đặt giá **thấp** để nhanh chóng chiếm thị phần.\nĐịnh giá hớt váng đặt giá **cao** ngay khi ra mắt sản phẩm mới.\nKênh phân phối **trực tiếp** là bán thẳng từ nhà sản xuất tới người tiêu dùng.\nChiến lược **kéo** tập trung quảng cáo tới người tiêu dùng cuối.";
const DEMOS = [
  {
    tier: "free", title: "Free · Cứu tiến độ", group: "DEMO FREE · Báo cáo Kinh tế vi mô", go: "/projects/p_demo_free?tab=rescue",
    problem: "Còn 3 ngày tới deadline nhưng khối lượng còn khoảng 30 giờ – chia lại việc trong nhóm cũng không đủ; Lan đã 4 ngày không cập nhật.",
    steps: [
      ["Xem “Dự báo về đích” ở đầu trang", "ONTA cho biết nhóm về đích ngày nào và trễ bao nhiêu ngày – trước khi quá muộn."],
      ["Xem thẻ “Có đường nhanh hơn” (chia lại việc)", "ONTA thử giao lại / chia đôi việc giữa các thành viên – vẫn trễ, nên chuyển sang bước tiếp theo."],
      ["Kéo xuống thẻ “Chia lại việc vẫn chưa đủ…” → tab Cắt bớt phạm vi", "ONTA chọn sẵn 2 việc ưu tiên thấp (Thiết kế slide, Phụ lục) – việc quan trọng như Tổng hợp báo cáo không bị chọn – và cho thấy gác 2 việc này thì kịp hạn. Bấm “Tạm gác” – dự báo đổi sang kịp hạn ngay; việc gác nằm ở mục “Đang tạm gác”, đưa trở lại được."],
      ["(Nếu không muốn bỏ việc nào) tab “Xin gia hạn”", "Thư gửi Cô Thu Hạnh đã soạn sẵn từ tiến độ thật: phần đã xong, phần còn lại, ngày dự kiến xong. Bấm Sao chép."],
      ["Lên đầu trang, mục “Hôm nay nhóm cần làm gì?” → “Gửi bản tin vào Zalo”, “Nhắc tất cả”", "Bản tin tiến độ copy sẵn để dán vào nhóm; Lan (im lặng 4 ngày) nhận lời nhắc trong ONTA."]
    ],
    value: "Nhóm trưởng không phải tự tính, tự soạn: biết sớm sẽ trễ, có ngay 2 lối ra và lời nhắc đúng người."
  },
  {
    tier: "plus", title: "Plus · Bàn làm bài", group: "DEMO PLUS · Ôn thi Marketing căn bản", go: "/projects/p_demo_plus?tab=tasks",
    problem: "Được giao một phần bài nhưng không biết bắt đầu từ đâu, nguồn nằm rải rác, không biết đã đủ để gửi nhóm trưởng chưa.",
    steps: [
      ["Bấm việc “Viết mục 3.2 – Hành vi người tiêu dùng” → Mở Bàn làm bài", "Viết bài ngay trong nhiệm vụ, không phải mở ứng dụng khác."],
      ["Bấm “Tôi chưa có tài liệu” → tìm “quyết định mua” → Lưu vào nguồn", "Đoạn tài liệu thành nguồn có số [1]. Bấm “Chèn vào bài” để đưa vào bài kèm trích dẫn."],
      ["Bấm “Kiểm tra phần của tôi”", "Nhận 1 trong 3 kết quả, chỉ rõ chỗ còn thiếu. Viết “bổ sung sau” vào bài để thấy ONTA bắt được."],
      ["Trên một nguồn bạn tự thêm, bấm “Lưu vào kho nguồn nhóm”", "Cả nhóm tìm được nguồn đó trong Bàn làm bài của họ, không phải tìm lại từ đầu."],
      ["Bấm “Nộp phần bài”", "Bài đi theo đúng quy trình nộp – duyệt, nhóm trưởng đọc ngay trong ONTA."],
      ["Tab “Công cụ” → Ôn tập → “Hồ sơ ôn tập của tôi”", "10 câu, 3 chủ đề do nhóm góp. Bạn thấy “Chương 2 · STP” Chưa vững (20%), “Chương 1” đã Vững, 3 câu đang sai và 2 lỗi đã sửa."],
      ["Bấm “Luyện điểm yếu”", "ONTA chỉ đưa lại đúng các câu bạn từng sai và chủ đề yếu – trả lời đúng thì cuối bài báo “đã sửa được N lỗi sai trước đây”."],
      ["Tab “Ngân hàng câu hỏi” → “Tạo câu hỏi từ ghi chú”, dán đoạn mẫu bên dưới", "Mỗi **từ khoá** thành một câu hỏi điền khuyết, đáp án sai lấy từ các từ khoá khác – có ngay 4 câu mới."],
      ["Quay lại Hồ sơ → “Lên lịch ôn” chủ đề yếu trước ngày thi", "Buổi ôn hiện trong Việc của tôi, Lịch và chọn được trong Pomodoro."],
      ["Tab “Công cụ” → Thư viện → hỏi “định vị thương hiệu là gì”, rồi thử “lãi suất ngân hàng”", "Câu đầu ONTA chỉ đúng đoạn trong tài liệu kèm nguồn, gõ không dấu cũng ra. Câu sau ONTA nói rõ không tìm thấy, không đoán."],
      ["Trong Thư viện → “Sửa tài liệu”, dán: “Nhóm ko  làm dc phần này của của bạn ấy . kết quả sẽ gửi sau.”", "ONTA chỉ từng lỗi kèm lý do; bạn chấp nhận hoặc bỏ qua từng cái, bản gốc giữ nguyên."]
    ],
    sample: SAMPLE_NOTES,
    value: "Mỗi người ôn đúng chỗ mình yếu và kiểm tra được mình đã thật sự sửa lỗi hay chưa."
  },
  {
    tier: "pro", title: "Pro · Kiểm tra yêu cầu + Hoàn thiện đồ án", group: "DEMO PRO · Đồ án Thương mại điện tử", go: "/projects/p_demo_pro?tab=requirements",
    problem: "Đồ án sắp nộp: các phần đã xong nhưng không ai chắc bài đã đủ yêu cầu của đề, và nhóm trưởng phải tự ghép hồ sơ.",
    steps: [
      ["Tab “Hoàn thiện bài” → Yêu cầu đề bài", "6 yêu cầu tách từ đề của Cô Thu Hạnh: 2 Đạt, 1 Còn thiếu (khảo sát mới 30/50 người – đã giao Đạt bổ sung), 1 Cần xem lại, 2 Chưa kiểm."],
      ["Yêu cầu “Slide thuyết trình 12–15 trang” → bấm “Còn thiếu” → “Giao việc bổ sung” cho Lan", "Việc mới xuất hiện trong Bảng việc của nhóm và Việc của Lan; khi Lan nộp và bạn duyệt, ONTA nhắc kiểm tra lại yêu cầu."],
      ["Tab “Hoàn thiện bài” → Sẵn sàng nộp", "Số mục đã ổn và từng mục chưa ổn kèm tên người – ví dụ “Kế hoạch tài chính – Phương (chưa xong)”."],
      ["Sắp lại dàn ý bằng ↑ ↓ → “Ghép bài ra Word”", "File Word có bìa, mục lục, từng phần kèm link bài gốc, bảng đối chiếu yêu cầu, bảng đóng góp."],
      ["Tab “Bàn giao” → duyệt “Mô hình kinh doanh Canvas” → quay lại Hoàn thiện bài", "Số mục đã ổn tăng lên ngay."],
      ["Bảng việc → mở “Kế hoạch tài chính” của Phương → “Chuẩn bị bàn giao cứu bài”", "ONTA gom yêu cầu, bản nháp, 2 nguồn và phần còn thiếu thành hồ sơ. Chọn người tiếp nhận: bản nháp và nguồn đi theo, người đó không phải làm lại từ đầu."],
      ["Tab “Hoàn thiện bài” → Góp ý giảng viên, dán: “kế hoạch tài chính chưa rõ, nguồn yếu, khảo sát chưa đủ phiếu”", "ONTA tách 3 ý, gợi ý phần liên quan và người sửa. Bạn xác nhận, ONTA tạo việc sửa rồi theo dõi tới khi xong."],
      ["Tab “Công cụ” → Số liệu → “Tỷ lệ chuyển đổi từ khảo sát” → “Đổi giá trị” thành 3,2%", "ONTA tìm ra 2 việc đã gắn và bản nháp trong Thư viện còn số 2,5%. Bấm giao việc: Đạt và Phương nhận việc cập nhật, thẻ số liệu báo còn phần chưa cập nhật, lịch sử ghi lại lần đổi."]
    ],
    value: "Bài nộp đáp ứng đủ đề: thiếu ở đâu được giao đúng người sửa, và hồ sơ cuối gom sẵn trong một lần bấm."
  }
];

export function DemoGuide() {
  const { mode, actions, notify } = useApp();
  const isDemo = mode === "demo";
  const open = async d => {
    try { await actions.signInDemo("u_demo"); setSpace("education"); navigate(d.go); }
    catch { notify("Không vào được demo – thử bấm “Khôi phục dữ liệu mẫu” trong menu tài khoản.", "error"); }
  };
  const copySample = async () => { const ok = await copyText(SAMPLE_NOTES); notify(ok ? "Đã sao chép đoạn ghi chú mẫu." : "Không sao chép được.", ok ? "success" : "error"); };
  return (
    <div className="pg pg-demo">
      <TopBar space="demo" />
      <section className="pr-hero pg-wrap">
        <span className="pg-eyebrow">DEMO 3 GÓI</span>
        <h1>Thử từng gói với dữ liệu có sẵn</h1>
        <p>Mỗi gói một nhóm mẫu đúng tình huống mà gói đó giải quyết. Bạn là nhóm trưởng của cả 3 nhóm. Dữ liệu chỉ nằm trên trình duyệt của bạn – thử thoải mái, “Khôi phục dữ liệu mẫu” trong menu tài khoản để làm lại từ đầu.</p>
        {!isDemo && <div className="dg-warn">Bạn đang ở bản chạy thật (dữ liệu thật). Mở bản demo tại <a href={`${DEMO_SITE}/#/demo`}>{DEMO_SITE.replace("https://", "")}</a> để thử với dữ liệu mẫu.</div>}
      </section>
      <section className="pg-wrap dg-list">
        {DEMOS.map((d, i) => (
          <article key={d.tier} className={`dg-card ${d.tier}`}>
            <div className="dg-head">
              <span className={`tier-b ${d.tier}`}>{d.tier === "free" ? "Free" : d.tier === "plus" ? "Plus" : "Pro"}</span>
              <h2>{i + 1}. {d.title}</h2>
              <p><b>Nhóm mẫu:</b> {d.group}</p>
              <p className="dg-problem"><b>Tình huống:</b> {d.problem}</p>
              {isDemo && <button className="pg-btn solid lg" onClick={() => open(d)}>Vào demo →</button>}
            </div>
            <ol className="dg-steps">
              {d.steps.map(([doIt, see]) => <li key={doIt}><b>{doIt}</b><span>{see}</span></li>)}
            </ol>
            {d.sample && (
              <div className="dg-sample"><div><b>Đoạn ghi chú mẫu</b><button className="ac-link" onClick={copySample}>Sao chép</button></div><pre>{d.sample}</pre></div>
            )}
            <p className="pr-value"><b>Hiệu quả:</b> {d.value}</p>
          </article>
        ))}
      </section>
      <Foot />
    </div>
  );
}
