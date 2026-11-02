// Tài khoản: thông tin, gói hiện tại, đổi mật khẩu, gửi email đặt lại mật khẩu.
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { Mark } from "../components/Brand.jsx";
import { Face } from "../spaces/shared.jsx";
import { formatDate } from "../lib/date.js";
import { getSpace } from "../lib/spaces.js";

function PwInput({ id, label, value, onChange, show, auto, error }) {
  return (
    <div className="ac-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type={show ? "text" : "password"} autoComplete={auto} value={value} onChange={e => onChange(e.target.value)} className={error ? "bad" : ""} />
      {error && <small className="ac-err">{error}</small>}
    </div>
  );
}

function ChangePassword() {
  const { backend, notify } = useApp();
  const [f, setF] = useState({ current: "", next: "", again: "" });
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [done, setDone] = useState(false);
  const set = k => v => { setF(x => ({ ...x, [k]: v })); setErrors(e => ({ ...e, [k]: "" })); setDone(false); };

  const submit = async e => {
    e.preventDefault();
    const er = {};
    if (!f.current) er.current = "Nhập mật khẩu đang dùng.";
    if (f.next.length < 6) er.next = "Mật khẩu mới cần ít nhất 6 ký tự.";
    else if (f.next === f.current) er.next = "Mật khẩu mới phải khác mật khẩu hiện tại.";
    if (f.again !== f.next) er.again = "Hai lần nhập không khớp.";
    setErrors(er);
    if (Object.keys(er).length) return;
    setBusy(true);
    try {
      await backend.changePassword(f.current, f.next);
      setF({ current: "", next: "", again: "" }); setDone(true);
      notify("Đã đổi mật khẩu", "success");
    } catch (err) {
      const msg = err?.message || "Không đổi được mật khẩu.";
      if (msg.includes("hiện tại")) setErrors({ current: msg }); else notify(msg, "error");
    } finally { setBusy(false); }
  };

  const strength = f.next.length >= 10 && /\d/.test(f.next) && /[a-zA-Z]/.test(f.next) ? "Mạnh" : f.next.length >= 8 ? "Trung bình" : f.next ? "Yếu" : "";
  return (
    <form className="ac-card" onSubmit={submit} noValidate>
      <div className="ac-card-h"><b>Đổi mật khẩu</b><button type="button" className="ac-link" onClick={() => setShow(s => !s)}>{show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}</button></div>
      <PwInput id="ac-cur" label="Mật khẩu hiện tại" value={f.current} onChange={set("current")} show={show} auto="current-password" error={errors.current} />
      <PwInput id="ac-new" label="Mật khẩu mới" value={f.next} onChange={set("next")} show={show} auto="new-password" error={errors.next} />
      {strength && !errors.next && <small className={`ac-strength s-${strength === "Mạnh" ? 3 : strength === "Trung bình" ? 2 : 1}`}>Độ mạnh: {strength}{strength !== "Mạnh" ? " – nên dùng từ 10 ký tự, có cả chữ và số" : ""}</small>}
      <PwInput id="ac-again" label="Nhập lại mật khẩu mới" value={f.again} onChange={set("again")} show={show} auto="new-password" error={errors.again} />
      {done && <div className="ac-ok">✓ Đã đổi mật khẩu. Lần đăng nhập sau dùng mật khẩu mới.</div>}
      <button className="ac-btn primary" disabled={busy}>{busy ? "Đang đổi…" : "Đổi mật khẩu"}</button>
    </form>
  );
}

function ResetByEmail({ email }) {
  const { backend, notify } = useApp();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { await backend.resetPassword(email); setSent(true); } catch (e) { notify(e?.message || "Không gửi được email.", "error"); } finally { setBusy(false); }
  };
  return (
    <div className="ac-card">
      <div className="ac-card-h"><b>Quên mật khẩu hiện tại?</b></div>
      <p className="ac-sub">ONTA gửi đường dẫn đặt lại mật khẩu tới <b>{email}</b>. Bấm đường dẫn trong thư để đặt mật khẩu mới.</p>
      {sent && <div className="ac-ok">Đã gửi. Thư từ <b>noreply@uniplan-c759d.firebaseapp.com</b> – nếu không thấy trong Hộp thư đến, xem mục <b>Thư rác</b>, tab <b>Quảng cáo / Cập nhật</b>, hoặc tìm “uniplan-c759d”. Thư có thể đến chậm vài phút.</div>}
      <button className="ac-btn ghost" disabled={busy} onClick={send}>{busy ? "Đang gửi…" : sent ? "Gửi lại" : "Gửi email đặt lại mật khẩu"}</button>
    </div>
  );
}

export default function AccountPage() {
  const { user, plan, mode, actions } = useApp();
  const back = () => navigate(`/app/${getSpace()}`);
  return (
    <div className="ac-app">
      <header className="ac-top"><div className="ad-brand"><Mark size={30} /><b>ONTA</b></div><button className="ad-btn ghost" onClick={back}>← Về ứng dụng</button></header>
      <main className="ac-main">
        <h1>Tài khoản</h1>
        <div className="ac-card ac-me">
          <Face id={user.id} name={user.name} size={56} />
          <span><b>{user.name}</b><small>{user.email}</small></span>
          <span className={`ad-badge ${plan.tier === "pro" ? "pro" : ""}`}>{plan.tier === "pro" ? `Pro · đến ${formatDate(plan.until)}` : "Gói Free"}</span>
        </div>
        {mode === "demo"
          ? <div className="ac-card"><p className="ac-sub">Chế độ demo đăng nhập bằng tài khoản mẫu, không dùng mật khẩu.</p></div>
          : <><ChangePassword /><ResetByEmail email={user.email} /></>}
        <button className="ac-btn ghost danger" onClick={() => { actions.signOut(); navigate("/"); }}>Đăng xuất</button>
      </main>
    </div>
  );
}
