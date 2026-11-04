// Tài khoản: thông tin, gói hiện tại, đổi mật khẩu, gửi email đặt lại mật khẩu.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { Mark } from "../components/Brand.jsx";
import { Face } from "../spaces/shared.jsx";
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

function ChangePassword({ onClose, onForgot }) {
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
      notify("Đã đổi mật khẩu. Lần đăng nhập sau dùng mật khẩu mới.", "success");
      onClose(true);
    } catch (err) {
      const msg = err?.message || "Không đổi được mật khẩu.";
      if (msg.includes("hiện tại")) setErrors({ current: msg }); else notify(msg, "error");
    } finally { setBusy(false); }
  };

  const strength = f.next.length >= 10 && /\d/.test(f.next) && /[a-zA-Z]/.test(f.next) ? "Mạnh" : f.next.length >= 8 ? "Trung bình" : f.next ? "Yếu" : "";
  return (
    <form className="ac-pwform" onSubmit={submit} noValidate>
      <div className="ac-card-h"><b>Đổi mật khẩu</b><button type="button" className="ac-link" onClick={() => setShow(s => !s)}>{show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}</button></div>
      <PwInput id="ac-cur" label="Mật khẩu hiện tại" value={f.current} onChange={set("current")} show={show} auto="current-password" error={errors.current} />
      <button type="button" className="ac-link ac-forgot" onClick={onForgot}>Quên mật khẩu hiện tại?</button>
      <PwInput id="ac-new" label="Mật khẩu mới" value={f.next} onChange={set("next")} show={show} auto="new-password" error={errors.next} />
      {strength && !errors.next && <small className={`ac-strength s-${strength === "Mạnh" ? 3 : strength === "Trung bình" ? 2 : 1}`}>Độ mạnh: {strength}{strength !== "Mạnh" ? " – nên dùng từ 10 ký tự, có cả chữ và số" : ""}</small>}
      <PwInput id="ac-again" label="Nhập lại mật khẩu mới" value={f.again} onChange={set("again")} show={show} auto="new-password" error={errors.again} />
      <div className="ac-actions">
        <button type="button" className="ac-btn ghost" onClick={() => onClose(false)}>Huỷ</button>
        <button className="ac-btn primary" disabled={busy}>{busy ? "Đang đổi…" : "Lưu mật khẩu mới"}</button>
      </div>
    </form>
  );
}

// Mục Bảo mật: chỉ hiện một dòng "Mật khẩu"; bấm Đổi mới mở form.
function Security({ email }) {
  const { backend, notify, mode } = useApp();
  const [editing, setEditing] = useState(false);
  const [changedAt, setChangedAt] = useState(null);
  const [resetSent, setResetSent] = useState(false);
  const forgot = async () => {
    if (!window.confirm(`Gửi đường dẫn đặt lại mật khẩu tới ${email}?`)) return;
    try { await backend.resetPassword(email); setResetSent(true); setEditing(false); }
    catch (e) { notify(e?.message || "Không gửi được email.", "error"); }
  };
  return (
    <section className="ac-card">
      <div className="ac-sec-h">Bảo mật</div>
      {mode === "demo" ? <p className="ac-sub">Chế độ demo đăng nhập bằng tài khoản mẫu, không dùng mật khẩu.</p> : editing
        ? <ChangePassword onClose={ok => { setEditing(false); if (ok) setChangedAt(new Date()); }} onForgot={forgot} />
        : (
          <div className="ac-row">
            <span><b>Mật khẩu</b><small>{changedAt ? `Đã đổi lúc ${changedAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}` : "••••••••••"}</small></span>
            <button className="ac-btn ghost sm" onClick={() => { setEditing(true); setResetSent(false); }}>Đổi</button>
          </div>
        )}
      {resetSent && <div className="ac-ok">Đã gửi đường dẫn đặt lại tới <b>{email}</b>. Thư từ noreply@uniplan-c759d.firebaseapp.com – xem cả Thư rác nếu không thấy.</div>}
    </section>
  );
}

// Email nhắc việc mỗi sáng: bật mặc định, mỗi người tự tắt được
function Notifications() {
  const { backend, user, notify } = useApp();
  const [prefs, setPrefs] = useState(null);
  useEffect(() => backend.watchPreferences?.(user.id, setPrefs), [backend, user.id]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState("");
  const on = prefs?.emailNudges !== false;
  const inbox = prefs?.notifyEmail || user.email;
  const toggle = async () => {
    await backend.savePreferences(user.id, { emailNudges: !on });
    notify(on ? "Đã tắt email nhắc việc." : "Đã bật email nhắc việc mỗi sáng.", "success");
  };
  const saveInbox = async e => {
    e.preventDefault();
    const v = draft.trim().toLowerCase();
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { setErr("Email chưa đúng dạng, ví dụ: ten.mssv@vanlanguni.vn"); return; }
    // Để trống hoặc trùng email đăng nhập → quay về gửi vào email đăng nhập
    await backend.savePreferences(user.id, { notifyEmail: v && v !== user.email.toLowerCase() ? v : null });
    setEditing(false);
    notify(`Từ mai, email nhắc việc gửi tới ${v || user.email}.`, "success");
  };
  return (
    <section className="ac-card">
      <div className="ac-sec-h">Thông báo</div>
      <div className="ac-row">
        <span><b>Email nhắc việc mỗi sáng</b><small>Khi bạn có việc trễ, sắp hạn chưa nộp hoặc lâu chưa cập nhật, ONTA gửi email lúc 8:00. Nhóm trưởng nhận thêm bản tóm tắt tình hình nhóm.</small></span>
        <button className={`ac-switch ${on ? "on" : ""}`} role="switch" aria-checked={on} disabled={prefs === null} onClick={toggle}><i /></button>
      </div>
      {on && (editing ? (
        <form className="ac-pwform" onSubmit={saveInbox} noValidate>
          <div className="ac-field">
            <label htmlFor="ac-inbox">Email nhận nhắc việc</label>
            <input id="ac-inbox" type="email" autoComplete="email" placeholder={user.email} value={draft} onChange={e => { setDraft(e.target.value); setErr(""); }} className={err ? "bad" : ""} />
            {err ? <small className="ac-err">{err}</small> : <small className="ac-sub">Có thể dùng email trường (Outlook). Để trống để nhận ở {user.email}.</small>}
          </div>
          <div className="ac-actions">
            <button type="button" className="ac-btn ghost" onClick={() => setEditing(false)}>Huỷ</button>
            <button className="ac-btn primary">Lưu</button>
          </div>
        </form>
      ) : (
        <div className="ac-row">
          <span><b>Gửi tới</b><small>{inbox}{prefs?.notifyEmail ? " (email nhận riêng)" : " (email đăng nhập)"}</small></span>
          <button className="ac-btn ghost sm" disabled={prefs === null} onClick={() => { setDraft(prefs?.notifyEmail || ""); setErr(""); setEditing(true); }}>Đổi</button>
        </div>
      ))}
    </section>
  );
}

export default function AccountPage() {
  const { user } = useApp();
  const back = () => navigate(`/app/${getSpace()}`);
  return (
    <div className="ac-app">
      <header className="ac-top"><div className="ad-brand"><Mark size={30} /><b>ONTA</b></div><button className="ad-btn ghost" onClick={back}>← Về ứng dụng</button></header>
      <main className="ac-main">
        <h1>Cài đặt tài khoản</h1>
        <section className="ac-card">
          <div className="ac-sec-h">Hồ sơ</div>
          <div className="ac-me">
            <Face id={user.id} name={user.name} size={52} />
            <span><b>{user.name}</b><small>{user.email}</small></span>
          </div>
        </section>
        <section className="ac-card">
          <div className="ac-sec-h">Gói dịch vụ</div>
          <div className="ac-row">
            <span><b>Gói gắn theo từng nhóm</b><small>Mỗi nhóm học tập / workspace có gói riêng (Free, Plus, Pro); mọi thành viên trong nhóm dùng chung. Gói hiện cạnh tên nhóm.</small></span>
            <button className="ac-btn ghost sm" onClick={() => navigate("/bang-gia")}>Bảng giá</button>
          </div>
        </section>
        <Notifications />
        <Security email={user.email} />
      </main>
    </div>
  );
}
