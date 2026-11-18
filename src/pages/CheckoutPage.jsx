// Thanh toán gói Plus/Pro cho NHÓM qua chuyển khoản VietQR (SePay) – giao diện theo thiết kế "Nâng cấp gói cho nhóm".
// Nhóm trưởng (hoặc chủ workspace) chọn nhóm, gói, số tháng → tạo đơn có mã ONTAxxxxxxxx → quét QR, chuyển đúng số tiền
// với nội dung là mã → SePay báo về máy chủ → gói tự bật cho cả nhóm. Trang tự cập nhật khi tiền vào.
// Không hiện mã QR giả: trước khi tạo đơn, ô VietQR chỉ là khung chờ.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { getSpace } from "../lib/spaces.js";
import { useGroupPlan } from "../spaces/shared.jsx";
import { TIERS, formatVnd } from "../lib/plans.js";
import { MONTH_OPTIONS, amountOf, newPaymentCode, qrUrl } from "../lib/payment.js";
import { payConfig, isPaymentEnabled } from "../services/config.js";
import { TopBar } from "./Public.jsx";
import "./checkout.css";
import { track as jt } from "../lib/tracker.js";
import { useFlag } from "../lib/useSite.js";

const shortDate = d => (d ? d.split("-").reverse().join("/") : "");
const P = { stroke: "currentColor", fill: "none", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" };
const I = {
  users: <svg viewBox="0 0 24 24" {...P}><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" /><circle cx="17" cy="9" r="2.4" /><path d="M16 14.6c2.8.2 5 2 5 4.9" /></svg>,
  bolt: <svg viewBox="0 0 24 24" {...P}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>,
  crown: <svg viewBox="0 0 24 24" {...P}><path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8Z" /></svg>,
  cal: <svg viewBox="0 0 24 24" {...P}><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M13 14h2M8 17h2" /></svg>,
  coins: <svg viewBox="0 0 24 24" {...P}><ellipse cx="9" cy="7" rx="5.5" ry="2.5" /><path d="M3.5 7v4c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V7M3.5 11v4c0 1.4 2.5 2.5 5.5 2.5" /><ellipse cx="15" cy="15" rx="5.5" ry="2.5" /><path d="M9.5 15v3.5c0 1.4 2.5 2.5 5.5 2.5s5.5-1.1 5.5-2.5V15" /></svg>,
  qr: <svg viewBox="0 0 24 24" {...P}><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" /><rect x="8" y="8" width="3" height="3" /><rect x="13" y="13" width="3" height="3" /><path d="M13 8h3v2M8 13v3h2" /></svg>,
  receipt: <svg viewBox="0 0 24 24" {...P}><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>,
  lock: <svg viewBox="0 0 24 24" {...P}><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></svg>,
  check: <svg viewBox="0 0 24 24" {...P} strokeWidth="2.6"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>,
  info: <svg viewBox="0 0 24 24" {...P}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>,
  flash: <svg viewBox="0 0 24 24" fill="currentColor"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>
};

// Mô tả ngắn, đúng với tính năng thật của từng gói (khác nhau giữa Education và Work)
const TIER_LINE = {
  project: { plus: "Hỗ trợ làm bài: dàn ý, nguồn & trích dẫn, tự kiểm tra", pro: "Mọi thứ của Plus + đối chiếu đề bài, Rescue Mission, xuất bài nộp" },
  work: { plus: "Biểu mẫu khách hàng, quy trình nhiều bước, duyệt nhiều cấp", pro: "Mọi thứ của Plus + điều hành phòng ban, nguồn lực, kiểm soát thay đổi" }
};

function GroupCard({ g, on, onPick }) {
  const plan = useGroupPlan(g.kind, g.id);
  return (
    <button className={`ck-opt ck-group ${on ? "on" : ""}`} onClick={onPick} aria-pressed={on}>
      <i className="ck-ic">{I.users}</i>
      <span><b>{g.name}</b><small>{g.space}</small><em>{plan.tier === "free" ? "Đang dùng Free" : `Đang dùng ${TIERS[plan.tier].name} đến ${shortDate(plan.until)}`}</em></span>
      {on && <i className="ck-tick">{I.check}</i>}
    </button>
  );
}

function Step({ n, title, children }) {
  return <section className="ck-step"><h2><span>{n}</span>{title}</h2>{children}</section>;
}

export default function CheckoutPage({ query = {} }) {
  const { backend, user, projects, notify } = useApp();
  const demo = backend.mode === "demo";
  const checkoutOn = useFlag("checkout"); // Admin → Tính năng, gói & giới hạn → cờ "Thanh toán trực tuyến"
  const ready = (demo || isPaymentEnabled) && checkoutOn;
  const [works, setWorks] = useState([]);
  useEffect(() => backend.watchWorkspaces?.(user.id, "work", setWorks, () => setWorks([])), [backend, user.id]);

  // Chỉ nhóm trưởng / chủ workspace mới mua gói cho nhóm (máy chủ cũng kiểm tra)
  const groups = useMemo(() => [
    ...projects.filter(p => p.leaderId === user.id).map(p => ({ kind: "project", id: p.id, name: p.name, space: "Education" })),
    ...works.filter(w => w.ownerId === user.id).map(w => ({ kind: "work", id: w.id, name: w.name, space: "Work" }))
  ], [projects, works, user.id]);

  const [gid, setGid] = useState(query.group || "");
  const [tier, setTier] = useState(query.tier === "pro" ? "pro" : "plus");
  useEffect(() => { if (query.group && !gid) setGid(query.group); }, [query.group]); // eslint-disable-line react-hooks/exhaustive-deps
  const [months, setMonths] = useState(1);
  const [orderId, setOrderId] = useState("");
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const group = groups.find(g => g.id === gid) || (groups.length === 1 ? groups[0] : null);

  useEffect(() => { if (query.order) setOrderId(query.order); }, [query.order]);
  useEffect(() => {
    if (!orderId) return undefined;
    return backend.watchOrder(orderId, setOrder, () => setOrder(o => o));
  }, [backend, orderId]);

  useEffect(() => { jt("checkout_start", { meta: query.tier || "" }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (order?.status === "paid") jt("pay_ok", { meta: order.tier, onceKey: order.id }); }, [order?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const create = async () => {
    if (!group) return;
    setBusy(true);
    try {
      const o = { code: newPaymentCode(), kind: group.kind, targetId: group.id, groupName: group.name, tier, months, amount: amountOf(tier, months), status: "pending", by: user.id };
      const id = await backend.createOrder(o);
      setOrder({ ...o, id }); setOrderId(id);
      jt("checkout_qr", { meta: `${tier}-${months}` });
    } catch (e) { notify(e?.message || "Không tạo được đơn thanh toán.", "error"); }
    finally { setBusy(false); }
  };
  const copy = (text, what) => { navigator.clipboard?.writeText(String(text)).then(() => notify(`Đã sao chép ${what}`, "success"), () => {}); };
  const back = () => navigate(`/app/${getSpace()}`);

  // Tóm tắt: theo đơn đã tạo, hoặc theo lựa chọn hiện tại
  const sum = order ? { name: order.groupName, tier: order.tier, months: order.months, amount: order.amount } : { name: group?.name || "Chưa chọn", tier, months, amount: amountOf(tier, months) };
  const kind = order ? (order.kind === "project" ? "project" : "work") : group?.kind || "project";
  const paid = order?.status === "paid";

  let left;
  if (!ready) {
    left = <div className="ck-empty"><b>Thanh toán chưa mở</b><p>ONTA đang hoàn tất kết nối tài khoản nhận tiền. Khi mở, nhóm trưởng thanh toán bằng chuyển khoản quét mã QR ngay tại đây và gói được bật tự động.</p><button className="ck-btn ghost" onClick={() => navigate("/bang-gia")}>Xem bảng giá</button></div>;
  } else if (order && paid) {
    left = (
      <div className="ck-done">
        <span className="ck-ok">{I.check}</span>
        <h2>Đã nhận {formatVnd(order.paidAmount || order.amount)}</h2>
        <p>Gói <b>ONTA {TIERS[order.tier].name}</b> đã bật cho nhóm <b>{order.groupName}</b> – mọi thành viên dùng được ngay.</p>
        <div className="ck-row"><button className="ck-btn" onClick={back}>Về nhóm</button><button className="ck-btn ghost" onClick={() => { setOrder(null); setOrderId(""); }}>Mua thêm</button></div>
      </div>
    );
  } else if (order) {
    left = (
      <div className="ck-transfer">
        <h2 className="ck-h2">Chuyển khoản để bật gói ONTA {TIERS[order.tier].name}</h2>
        <p className="ck-mute">Quét mã VietQR bên phải bằng app ngân hàng – số tiền và nội dung đã điền sẵn. Hoặc chuyển tay theo thông tin dưới đây.</p>
        <dl className="ck-dl">
          {payConfig.acc && <><dt>Ngân hàng</dt><dd>{payConfig.bank}</dd><dt>Số tài khoản</dt><dd><b>{payConfig.acc}</b><button className="ck-copy" onClick={() => copy(payConfig.acc, "số tài khoản")}>Sao chép</button></dd></>}
          {payConfig.holder && <><dt>Chủ tài khoản</dt><dd>{payConfig.holder}</dd></>}
          <dt>Số tiền</dt><dd><b>{formatVnd(order.amount)}</b><button className="ck-copy" onClick={() => copy(order.amount, "số tiền")}>Sao chép</button></dd>
          <dt>Nội dung</dt><dd><b className="ck-code">{order.code}</b><button className="ck-copy" onClick={() => copy(order.code, "nội dung")}>Sao chép</button></dd>
        </dl>
        <p className="ck-warn">Ghi <b>đúng nội dung {order.code}</b> và chuyển <b>đủ số tiền</b> – ONTA dựa vào hai thông tin này để bật gói tự động.</p>
        {order.status === "underpaid"
          ? <p className="ck-err">Đã nhận tiền nhưng chưa đủ ({order.note}). Liên hệ quản trị ONTA để được hỗ trợ – không chuyển lại toàn bộ.</p>
          : <p className="ck-wait"><span className="ck-spin" /> Đang chờ tiền vào… trang tự cập nhật, thường trong 1 phút.</p>}
        <div className="ck-row">
          {demo && <button className="ck-btn ghost" onClick={() => backend.demoSimulatePay(order.id)}>Giả lập đã chuyển khoản (chỉ bản demo)</button>}
          <button className="ck-btn ghost" onClick={() => { setOrder(null); setOrderId(""); }}>Đổi lựa chọn</button>
        </div>
      </div>
    );
  } else if (!groups.length) {
    left = <div className="ck-empty"><b>Bạn chưa là nhóm trưởng của nhóm nào</b><p>Gói gắn theo nhóm và do nhóm trưởng (hoặc chủ workspace) thanh toán. Tạo nhóm mới, hoặc nhờ nhóm trưởng của bạn nâng cấp – cả nhóm sẽ dùng chung.</p><div className="ck-row"><button className="ck-btn" onClick={back}>Về trang chính</button><button className="ck-btn ghost" onClick={() => navigate("/bang-gia")}>Xem bảng giá</button></div></div>;
  } else {
    left = (
      <>
        <Step n="1" title="Chọn nhóm">
          <div className="ck-grid g2">{groups.map(g => <GroupCard key={g.id} g={g} on={group?.id === g.id} onPick={() => setGid(g.id)} />)}</div>
        </Step>
        <Step n="2" title="Chọn gói">
          <div className="ck-grid g2">
            {["plus", "pro"].map(t => (
              <button key={t} className={`ck-opt ck-tier ${t} ${tier === t ? "on" : ""}`} onClick={() => setTier(t)} aria-pressed={tier === t}>
                <div className="ck-tier-h"><i className="ck-ic">{t === "plus" ? I.bolt : I.crown}</i><span><b>ONTA {TIERS[t].name}</b><small><strong>{formatVnd(TIERS[t].price)}</strong> /nhóm/tháng</small></span>{tier === t && <i className="ck-tick">{I.check}</i>}</div>
                <p className="ck-feat"><i>{I.check}</i>{TIER_LINE[kind][t]}</p>
              </button>
            ))}
          </div>
        </Step>
        <Step n="3" title="Thời gian">
          <div className="ck-grid g3">
            {MONTH_OPTIONS.map(m => (
              <button key={m} className={`ck-opt ck-month ${months === m ? "on" : ""}`} onClick={() => setMonths(m)} aria-pressed={months === m}>
                <i className="ck-ic sm">{I.cal}</i><span><b>{m} tháng</b><small>{formatVnd(amountOf(tier, m))}</small></span>{months === m && <i className="ck-tick">{I.check}</i>}
              </button>
            ))}
          </div>
        </Step>
        <div className="ck-total"><i className="ck-ic plain">{I.coins}</i><span><b>Tổng cộng</b><small>Còn hạn thì cộng nối tiếp, không mất ngày nào.</small></span><strong>{formatVnd(amountOf(tier, months))}</strong></div>
        <button className="ck-btn big" data-track="checkout_create_qr" disabled={!group || busy} onClick={create}><i>{I.qr}</i>{busy ? "Đang tạo…" : group ? "Tạo mã QR thanh toán" : "Chọn nhóm trước"}</button>
      </>
    );
  }

  return (
    <div className="ck">
      <TopBar space="pricing" />
      <main className="ck-wrap">
        <section className="ck-hero">
          <div>
            <h1>Nâng cấp gói cho nhóm</h1>
            <p>Thanh toán bằng chuyển khoản ngân hàng (VietQR). Gói bật cho cả nhóm ngay khi tiền vào – không cần chờ duyệt tay.</p>
            <span className="ck-pill"><i>{I.lock}</i>Thanh toán an toàn · Kích hoạt tự động</span>
          </div>
          <div className="ck-art" aria-hidden="true"><img src="/art/pricing-hero.png" alt="" /></div>
        </section>

        <div className="ck-cols">
          <div className="ck-card ck-main">{left}</div>
          <aside className="ck-card ck-side">
            <h2 className="ck-sum-h"><i className="ck-ic">{I.receipt}</i>Tóm tắt thanh toán</h2>
            <dl className="ck-sum">
              <div><dt><i>{I.users}</i>Nhóm:</dt><dd>{sum.name}</dd></div>
              <div><dt><i>{I.crown}</i>Gói:</dt><dd>ONTA {TIERS[sum.tier].name}</dd></div>
              <div><dt><i>{I.cal}</i>Thời hạn:</dt><dd>{sum.months} tháng</dd></div>
              <div><dt><i>{I.coins}</i>Thành tiền:</dt><dd className="ck-amt">{formatVnd(sum.amount)}</dd></div>
            </dl>
            <p className={`ck-auto ${paid ? "done" : ""}`}><i>{I.flash}</i>{paid ? "Đã kích hoạt cho cả nhóm" : "Kích hoạt tự động"}</p>
            <div className="ck-qrbox">
              <b className="ck-qr-h"><i>{I.qr}</i>VietQR</b>
              {order && !paid ? (
                payConfig.acc
                  ? <img className="ck-qr-img" src={qrUrl({ acc: payConfig.acc, bank: payConfig.bank, amount: order.amount, code: order.code, holder: payConfig.holder })} alt={`Mã QR chuyển ${order.amount} đồng, nội dung ${order.code}`} />
                  : <div className="ck-qr-wait demo">Mã QR<small>bản demo không có tài khoản thật</small></div>
              ) : paid ? <div className="ck-qr-wait ok"><i>{I.check}</i></div>
                : <div className="ck-qr-wait"><i>{I.qr}</i><small>Bấm “Tạo mã QR thanh toán” để nhận mã đúng số tiền và nội dung</small></div>}
              <b>{order && !paid ? "Quét mã để chuyển khoản" : paid ? "Thanh toán thành công" : "Mã QR sẽ hiện ở đây"}</b>
              <small>Thanh toán bằng chuyển khoản ngân hàng qua VietQR.</small>
            </div>
            <p className="ck-note"><i>{I.info}</i>Sau khi chuyển khoản thành công, gói sẽ tự bật cho cả nhóm.</p>
          </aside>
        </div>
      </main>
    </div>
  );
}
