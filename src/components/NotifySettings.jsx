// Cài đặt → Thông báo (ONTA Connect + Smart Reminder): kênh nhận (điện thoại / máy tính, Zalo, email),
// loại tin muốn nhận và chống làm phiền. Mọi công tắc lưu thật vào users/{uid}.preferences.
import { useEffect, useRef, useState } from "react";
import { useRoute } from "../lib/router.js";
import { useApp } from "../context/AppContext.jsx";
import { PUSH_TYPES, DAILY_CAP, QUIET_FROM, QUIET_TO, wantsType } from "../lib/push.js";
import { pushSupported, isIOS, isStandalone, permission, enablePush, disablePush, testPush, thisDevice, deviceName } from "../lib/webpush.js";
import { track as jt } from "../lib/tracker.js";
import { normalizePhone, formatPhone, maskPhone } from "../lib/phone.js";
import { useSiteConfig } from "../lib/useSite.js";

const Ic = {
  phone: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M10.5 18.5h3" /></svg>,
  zalo: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 11.5C4 7 7.6 4 12 4s8 3 8 7.5S16.4 19 12 19c-1 0-2-.15-2.9-.45L5 20l1.2-3.4C4.8 15.3 4 13.5 4 11.5Z" /></svg>,
  mail: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>,
  moon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" /></svg>
};
const Switch = ({ on, onClick, disabled, label }) => <button className={`ac-switch ${on ? "on" : ""}`} role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick}><i /></button>;

function EmailChannel({ prefs, save }) {
  const { user, notify } = useApp();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState("");
  const on = prefs?.emailNudges !== false;
  const inbox = prefs?.notifyEmail || user.email;
  const toggle = async () => { await save({ emailNudges: !on }); notify(on ? "Đã tắt email nhắc việc." : "Đã bật email nhắc việc mỗi sáng.", "success"); };
  const saveInbox = async e => {
    e.preventDefault();
    const v = draft.trim().toLowerCase();
    if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { setErr("Email chưa đúng dạng, ví dụ: ten.mssv@vanlanguni.vn"); return; }
    await save({ notifyEmail: v && v !== user.email.toLowerCase() ? v : null });
    setEditing(false);
    notify(`Từ mai, email nhắc việc gửi tới ${v || user.email}.`, "success");
  };
  return (
    <div className="nt-ch">
      <span className="nt-ic mail">{Ic.mail}</span>
      <div className="nt-body">
        <div className="nt-row"><span><b>Email nhắc việc mỗi sáng</b><small>Lúc 8:00 khi bạn có việc trễ, sắp hạn chưa nộp hoặc lâu chưa cập nhật. Nhóm trưởng nhận thêm bản tóm tắt nhóm.</small></span><Switch on={on} disabled={prefs === null} onClick={toggle} label="Email nhắc việc" /></div>
        {on && (editing ? (
          <form className="ac-pwform" onSubmit={saveInbox} noValidate>
            <div className="ac-field">
              <label htmlFor="ac-inbox">Email nhận nhắc việc</label>
              <input id="ac-inbox" type="email" autoComplete="email" placeholder={user.email} value={draft} onChange={e => { setDraft(e.target.value); setErr(""); }} className={err ? "bad" : ""} />
              {err ? <small className="ac-err">{err}</small> : <small className="ac-sub">Có thể dùng email trường (Outlook). Để trống để nhận ở {user.email}.</small>}
            </div>
            <div className="ac-actions"><button type="button" className="ac-btn ghost" onClick={() => setEditing(false)}>Huỷ</button><button className="ac-btn primary">Lưu</button></div>
          </form>
        ) : (
          <div className="nt-row sub"><span><small>Gửi tới <b className="nt-inline">{inbox}</b>{prefs?.notifyEmail ? " (email nhận riêng)" : " (email đăng nhập)"}</small></span><button className="ac-btn ghost sm" disabled={prefs === null} onClick={() => { setDraft(prefs?.notifyEmail || ""); setErr(""); setEditing(true); }}>Đổi</button></div>
        ))}
      </div>
    </div>
  );
}

function PushChannel({ prefs, savePush }) {
  const { backend, user, notify } = useApp();
  const [devices, setDevices] = useState(null);
  const [busy, setBusy] = useState(false);
  const [perm, setPerm] = useState(permission());
  useEffect(() => backend.watchPushDevices?.(user.id, setDevices), [backend, user.id]);
  const mine = thisDevice(user.id);
  const onHere = Boolean(mine && devices?.some(d => d.id === mine) && perm === "granted");
  const iosNeedsHome = isIOS() && !isStandalone();
  const supported = pushSupported();
  const turnOn = async () => {
    setBusy(true);
    try { await enablePush(backend, user.id); await savePush({ enabled: true }); jt("push_on"); notify("Đã bật thông báo trên thiết bị này.", "success"); }
    catch (e) { notify(e.message, "error"); }
    finally { setPerm(permission()); setBusy(false); }
  };
  const turnOff = async () => {
    setBusy(true);
    try { await disablePush(backend, user.id, mine); if ((devices || []).filter(d => d.id !== mine).length === 0) await savePush({ enabled: false }); notify("Đã tắt thông báo trên thiết bị này.", "success"); }
    catch (e) { notify(e.message, "error"); }
    finally { setBusy(false); }
  };
  const remove = async d => { await backend.removePushDevice(user.id, d.id); if ((devices || []).length <= 1) await savePush({ enabled: false }); };
  const test = async () => {
    setBusy(true);
    try { const r = await testPush(backend); r.ok ? notify(r.demo ? "Đã hiện thông báo thử trên máy này." : `Đã gửi thử tới ${r.delivered} thiết bị – xem thông báo trên máy.`, "success") : notify(r.reason || "Chưa gửi được.", "error"); }
    catch (e) { notify(e.message, "error"); }
    finally { setBusy(false); }
  };
  const chip = onHere ? ["on", "Đã bật"] : perm === "denied" ? ["bad", "Bị chặn"] : ["off", "Chưa bật"];
  return (
    <div className="nt-ch">
      <span className="nt-ic push">{Ic.phone}</span>
      <div className="nt-body">
        <div className="nt-row"><span><b>Thông báo trên điện thoại / máy tính</b><small>Hiện ngay trên màn hình như tin nhắn, bấm vào là mở đúng việc – kể cả khi không mở ONTA.</small></span><em className={`nt-chip ${chip[0]}`}>{chip[1]}</em></div>
        {!supported ? (
          <p className="nt-hint">{iosNeedsHome
            ? <>Trên iPhone / iPad: mở ONTA bằng Safari → bấm <b>Chia sẻ</b> → <b>Thêm vào Màn hình chính</b>, rồi mở ONTA từ biểu tượng mới và bật tại đây (cần iOS 16.4 trở lên).</>
            : "Trình duyệt này chưa hỗ trợ thông báo đẩy – thử Chrome, Edge, Firefox hoặc Safari bản mới."}</p>
        ) : (
          <div className="nt-acts">
            {onHere
              ? <><button className="ac-btn ghost sm" disabled={busy} onClick={test}>Gửi thử</button><button className="ac-btn ghost sm" disabled={busy} onClick={turnOff}>Tắt trên thiết bị này</button></>
              : <button className="ac-btn primary sm" disabled={busy || devices === null} onClick={turnOn}>{busy ? "Đang bật…" : "Bật trên thiết bị này"}</button>}
          </div>
        )}
        {perm === "denied" && supported && <p className="nt-hint">Thông báo đang bị chặn cho ONTA. Mở cài đặt trang của trình duyệt (biểu tượng ổ khoá cạnh địa chỉ) → Thông báo → Cho phép.</p>}
        {devices?.length > 0 && (
          <ul className="nt-devs">{devices.map(d => (
            <li key={d.id}><span>{deviceName(d.ua)}{d.id === mine ? " (thiết bị này)" : ""}<small>Bật từ {String(d.createdAt).slice(0, 10).split("-").reverse().join("/")}</small></span>{d.id !== mine && <button className="nt-x" onClick={() => remove(d)} aria-label={`Gỡ ${deviceName(d.ua)}`}>Gỡ</button>}</li>
          ))}</ul>
        )}
      </div>
    </div>
  );
}

function ZaloPhone() {
  const { backend, user, notify } = useApp();
  const [contact, setContact] = useState(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [agree, setAgree] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => backend.watchContact?.(user.id, setContact), [backend, user.id]);
  if (!backend.watchContact) return null;
  const has = Boolean(contact?.phone);
  const open = () => { setDraft(has ? formatPhone(contact.phone) : ""); setAgree(has ? contact.zalo !== false : true); setErr(""); setEditing(true); };
  const submit = async e => {
    e.preventDefault();
    const phone = normalizePhone(draft);
    if (!phone) { setErr("Số chưa đúng – nhập số di động Việt Nam 10 số, ví dụ 0912 345 678."); return; }
    if (!agree) { setErr("Đánh dấu đồng ý để ONTA được gửi tin Zalo tới số này."); return; }
    setBusy(true);
    try { await backend.saveContact(user.id, { phone, zalo: true }); setEditing(false); notify(`Đã lưu số ${formatPhone(phone)}. Khi Zalo được mở, ONTA gửi mã xác nhận tới số này.`, "success"); }
    catch (e2) { notify(e2.message, "error"); }
    finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await backend.saveContact(user.id, { phone: null }); setEditing(false); notify("Đã xoá số điện thoại khỏi ONTA.", "success"); }
    catch (e2) { notify(e2.message, "error"); }
    finally { setBusy(false); }
  };
  if (contact === null) return null;
  if (editing) return (
    <form className="ac-pwform" onSubmit={submit} noValidate>
      <div className="ac-field">
        <label htmlFor="nt-phone">Số điện thoại dùng Zalo</label>
        <input id="nt-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0912 345 678" value={draft} onChange={e => { setDraft(e.target.value); setErr(""); }} className={err ? "bad" : ""} />
        {err ? <small className="ac-err">{err}</small> : <small className="ac-sub">Số di động Việt Nam đang đăng ký Zalo. Chỉ bạn xem được số này – thành viên nhóm không thấy.</small>}
      </div>
      <label className="nt-agree"><input type="checkbox" checked={agree} onChange={e => { setAgree(e.target.checked); setErr(""); }} /><span>Tôi đồng ý nhận tin nhắc việc của ONTA qua Zalo ở số này. Huỷ lúc nào cũng được.</span></label>
      <div className="ac-actions"><button type="button" className="ac-btn ghost" onClick={() => setEditing(false)}>Huỷ</button><button className="ac-btn primary" disabled={busy}>{busy ? "Đang lưu…" : "Lưu số"}</button></div>
    </form>
  );
  return has ? (
    <div className="nt-row sub"><span><small>Số nhận tin: <b className="nt-inline">{maskPhone(contact.phone)}</b> · chờ xác nhận khi Zalo mở</small></span><span className="nt-acts tight"><button className="ac-btn ghost sm" disabled={busy} onClick={open}>Đổi</button><button className="ac-btn ghost sm" disabled={busy} onClick={remove}>Xoá số</button></span></div>
  ) : (
    <div className="nt-row sub"><span><small>Thêm số điện thoại dùng Zalo ngay bây giờ – khi Zalo mở, bạn chỉ cần nhập mã xác nhận là nhận được tin.</small></span><button className="ac-btn ghost sm" onClick={open}>Thêm số điện thoại</button></div>
  );
}

function ZaloWait({ prefs, save }) {
  const { notify } = useApp();
  const wait = prefs?.zaloWait === true;
  return (<>
    <ZaloPhone />
    <div className="nt-acts"><button className={`ac-btn ${wait ? "ghost" : "primary"} sm`} disabled={prefs === null} onClick={async () => { await save({ zaloWait: !wait }); notify(wait ? "Đã bỏ đăng ký nhận tin khi có Zalo." : "Đã ghi nhận – ONTA báo bạn khi liên kết Zalo được mở.", "success"); }}>{wait ? "✓ Sẽ báo tôi khi có" : "Báo tôi khi có Zalo"}</button></div>
  </>);
}

function ZaloChannel({ prefs, save }) {
  const { backend, user, notify } = useApp();
  const cfg = useSiteConfig();
  const [status, setStatus] = useState(null);
  const [link, setLink] = useState(null);
  const [code, setCode] = useState(null);
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { let on = true; backend.zaloStatus ? backend.zaloStatus().then(r => on && setStatus(r)) : setStatus({ ready: false }); return () => { on = false; }; }, [backend]);
  useEffect(() => backend.watchZalo?.(user.id, setLink), [backend, user.id]);
  useEffect(() => { if (!code) return undefined; const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, [code]);
  const linked = Boolean(link?.chatId);
  useEffect(() => { if (linked && code) { setCode(null); notify("Đã kết nối Zalo – từ giờ nhắc việc gửi vào Zalo của bạn.", "success"); jt("zalo_on"); } }, [linked]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = cfg.notify?.zalo !== false && status?.ready === true;
  const bot = cfg.notify?.zaloBot || "Bot ONTA Nhắc Việc";
  const on = prefs?.zalo?.enabled !== false;
  const run = async (fn, done) => { setBusy(true); try { const r = await fn(); done?.(r); } catch (e) { notify(e.message, "error"); } finally { setBusy(false); } };
  const getCode = () => run(() => backend.zaloCode(), r => setCode(r));
  const left = code ? Math.max(0, Math.round((code.exp - Date.now()) / 1000)) : 0;
  const copy = async () => { try { await navigator.clipboard.writeText(code.code); notify("Đã chép mã – dán vào khung chat với bot.", "success"); } catch { notify("Chưa chép được – hãy gõ mã vào Zalo.", "error"); } };
  const chip = linked && open ? ["on", "Đã kết nối"] : ["off", status === null ? "Đang kiểm tra…" : "Chưa kết nối"];
  return (
    <div className="nt-ch">
      <span className="nt-ic zalo">{Ic.zalo}</span>
      <div className="nt-body">
        <div className="nt-row"><span><b>Thông báo qua Zalo</b><small>{open
          ? "Nhận nhắc việc trong Zalo qua bot chính thức của ONTA – cùng loại tin và giờ yên lặng như thông báo trên máy. Huỷ kết nối lúc nào cũng được."
          : "ONTA gửi tin Zalo theo số điện thoại của bạn – Zalo tự chuyển tới đúng tài khoản Zalo đăng ký bằng số đó. Kênh Zalo đang được chuẩn bị; khi mở, bạn kết nối một lần tại đây."}</small></span><em className={`nt-chip ${chip[0]}`}>{chip[1]}</em></div>
        {status === null ? null : !open ? <ZaloWait prefs={prefs} save={save} /> : linked ? (<>
          <div className="nt-row sub"><span><small>Tài khoản Zalo: <b className="nt-inline">{link.name || "đã kết nối"}</b> · từ {String(link.linkedAt || "").slice(0, 10).split("-").reverse().join("/")}</small></span><Switch on={on} disabled={prefs === null} label="Nhận nhắc việc qua Zalo" onClick={async () => { await save({ zalo: { ...(prefs?.zalo || {}), enabled: !on } }); notify(on ? "Đã tạm dừng tin Zalo." : "Đã bật lại tin Zalo.", "success"); }} /></div>
          <div className="nt-acts">
            <button className="ac-btn ghost sm" disabled={busy || !on} onClick={() => run(() => backend.zaloTest(), r => r.ok ? notify("Đã gửi tin thử – mở Zalo để xem.", "success") : notify(r.reason || "Zalo chưa nhận tin.", "error"))}>Gửi thử</button>
            <button className="ac-btn ghost sm" disabled={busy} onClick={() => run(() => backend.zaloUnlink(), () => notify("Đã huỷ kết nối Zalo.", "success"))}>Huỷ kết nối</button>
          </div>
        </>) : code && left > 0 ? (
          <div className="zl-box">
            <ol className="zl-steps">
              <li>Mở Zalo, tìm <b>{bot}</b>{cfg.notify?.zaloLink ? <> hoặc <a href={cfg.notify.zaloLink} target="_blank" rel="noreferrer">bấm vào đây để mở chat với bot</a></> : null}.</li>
              <li>Nhắn cho bot mã này:<span className="zl-code"><b>{code.code}</b><button className="ac-btn ghost sm" onClick={copy}>Chép mã</button></span></li>
              <li>Bot trả lời “Đã kết nối” là xong – trang này tự cập nhật.</li>
            </ol>
            <small className="zl-left">Mã hết hạn sau {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} · <button className="pp-link" onClick={getCode} disabled={busy}>Lấy mã mới</button> · <button className="pp-link" onClick={() => setCode(null)}>Huỷ</button></small>
          </div>
        ) : (
          <div className="nt-acts"><button className="ac-btn primary sm" disabled={busy} onClick={getCode}>{busy ? "Đang tạo mã…" : code ? "Mã đã hết hạn – lấy mã mới" : "Kết nối Zalo"}</button></div>
        )}
      </div>
    </div>
  );
}

export default function NotifySettings() {
  const { backend, user } = useApp();
  const [prefs, setPrefs] = useState(null);
  useEffect(() => backend.watchPreferences?.(user.id, setPrefs), [backend, user.id]);
  const save = patch => backend.savePreferences(user.id, patch);
  const push = prefs?.push || {};
  const savePush = patch => save({ push: { ...push, ...patch } });
  const anyDevice = push.enabled === true;
  // Mở từ email / chuông ("Bật thông báo") → cuộn tới đây và làm nổi bật
  const { query } = useRoute();
  const focus = query.focus === "notify";
  const ref = useRef(null);
  useEffect(() => { if (focus) setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 300); }, [focus]);
  return (
    <>
      <section ref={ref} className={`ac-card${focus && !anyDevice ? " nt-focus" : ""}`}>
        <div className="ac-sec-h">Thông báo</div>
        {focus && !anyDevice && <p className="nt-focus-tip">👇 Bấm <b>Bật trên thiết bị này</b> rồi chọn <b>Cho phép</b> – từ giờ ONTA nhắc bạn ngay trên máy này.</p>}
        <p className="nt-lead">Nhận thông báo ONTA ngay cả khi không mở ứng dụng.</p>
        <PushChannel prefs={prefs} savePush={savePush} />
        <ZaloChannel prefs={prefs} save={save} />
        <EmailChannel prefs={prefs} save={save} />
      </section>
      <section className="ac-card">
        <div className="ac-sec-h">Tuỳ chọn nhận thông báo</div>
        <p className="nt-lead">{anyDevice ? "Chọn loại tin gửi tới điện thoại / máy tính của bạn." : "Áp dụng khi bạn bật thông báo trên điện thoại / máy tính. Chuông thông báo trong ONTA vẫn hoạt động như cũ."}</p>
        <ul className="nt-types">
          {PUSH_TYPES.map(t => {
            const on = wantsType(prefs, t.id);
            return (
              <li key={t.id}>
                <button className={`nt-type ${on ? "on" : ""}`} role="checkbox" aria-checked={on} disabled={prefs === null} onClick={() => savePush({ [t.id]: !on })}>
                  <span><b>{t.label}</b><small>{t.sub}</small></span><i aria-hidden="true">{on ? "✓" : ""}</i>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="ac-card">
        <div className="ac-sec-h">Chống làm phiền</div>
        <div className="nt-row"><span className="nt-flex"><span className="nt-ic sm moon">{Ic.moon}</span><span><b>Giờ yên lặng {QUIET_FROM}:00 – 0{QUIET_TO}:00</b><small>Không gửi thông báo trong giờ này; việc cần xử lý vẫn hiện trong ONTA khi bạn mở.</small></span></span><Switch on={push.quiet !== false} disabled={prefs === null} onClick={() => savePush({ quiet: push.quiet === false })} label="Giờ yên lặng" /></div>
        {push.quiet !== false && <div className="nt-row"><span><b>Vẫn báo yêu cầu hỗ trợ khẩn cấp</b><small>Khi thành viên báo gặp khó khăn trong giờ yên lặng.</small></span><Switch on={push.urgentQuiet === true} disabled={prefs === null} onClick={() => savePush({ urgentQuiet: push.urgentQuiet !== true })} label="Khẩn cấp trong giờ yên lặng" /></div>}
        <div className="nt-row"><span><b>Nhận cả email khi đã có thông báo trên điện thoại</b><small>Tắt (khuyên dùng): sáng nào đã báo trên điện thoại thì không gửi thêm email cùng nội dung.</small></span><Switch on={push.alsoEmail === true} disabled={prefs === null} onClick={() => savePush({ alsoEmail: push.alsoEmail !== true })} label="Nhận cả email" /></div>
        <ul className="nt-rules">
          <li>Không nhắc việc đã xong, đã tạm gác hoặc đã bàn giao cho người khác.</li>
          <li>Mỗi sự kiện chỉ báo 1 lần; không báo cho chính người vừa thao tác.</li>
          <li>Tối đa {DAILY_CAP} thông báo mỗi ngày; bấm thông báo là mở đúng việc.</li>
        </ul>
      </section>
    </>
  );
}
