// Thanh toán gói Plus/Pro cho NHÓM qua chuyển khoản VietQR (SePay).
// Nhóm trưởng (hoặc chủ workspace) chọn nhóm, gói, số tháng → tạo đơn có mã ONTAxxxxxxxx → quét QR, chuyển đúng số tiền
// với nội dung là mã → SePay báo về máy chủ → gói tự bật cho cả nhóm. Trang tự cập nhật khi tiền vào.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { getSpace } from "../lib/spaces.js";
import { Mark } from "../components/Brand.jsx";
import { useGroupPlan } from "../spaces/shared.jsx";
import { TIERS, formatVnd } from "../lib/plans.js";
import { MONTH_OPTIONS, amountOf, newPaymentCode, qrUrl } from "../lib/payment.js";
import { payConfig, isPaymentEnabled } from "../services/config.js";
import "./checkout.css";
import { track as jt } from "../lib/tracker.js";

const shortDate = d => (d ? d.split("-").reverse().join("/") : "");

function CurrentPlan({ g }) {
  const plan = useGroupPlan(g.kind, g.id);
  return <small className="co-cur">{plan.tier === "free" ? "Đang dùng Free" : `Đang dùng ${TIERS[plan.tier].name} đến ${shortDate(plan.until)}`}</small>;
}

export default function CheckoutPage({ query = {} }) {
  const { backend, user, projects, notify } = useApp();
  const demo = backend.mode === "demo";
  const ready = demo || isPaymentEnabled;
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

  let body;
  if (!ready) {
    body = (
      <div className="co-card co-empty">
        <b>Thanh toán chưa mở</b>
        <p>ONTA đang hoàn tất kết nối tài khoản nhận tiền. Khi mở, nhóm trưởng sẽ thanh toán bằng chuyển khoản quét mã QR ngay tại đây và gói được bật tự động.</p>
        <button className="co-btn ghost" onClick={() => navigate("/bang-gia")}>Xem bảng giá</button>
      </div>
    );
  } else if (order) {
    const paid = order.status === "paid";
    body = paid ? (
      <div className="co-card co-done">
        <span className="co-ok">✓</span>
        <h2>Đã nhận {formatVnd(order.paidAmount || order.amount)}</h2>
        <p>Gói <b>{TIERS[order.tier].name}</b> đã bật cho nhóm <b>{order.groupName}</b> – mọi thành viên dùng được ngay.</p>
        <div className="co-row"><button className="co-btn" onClick={back}>Về nhóm</button><button className="co-btn ghost" onClick={() => { setOrder(null); setOrderId(""); }}>Mua thêm</button></div>
      </div>
    ) : (
      <div className="co-card co-pay">
        <div className="co-qr">
          {payConfig.acc
            ? <img src={qrUrl({ acc: payConfig.acc, bank: payConfig.bank, amount: order.amount, code: order.code, holder: payConfig.holder })} alt={`Mã QR chuyển ${order.amount} đồng, nội dung ${order.code}`} />
            : <div className="co-qr-demo">Mã QR<br /><small>(bản demo không có tài khoản thật)</small></div>}
          <small>Mở app ngân hàng → Quét QR. Số tiền và nội dung đã điền sẵn.</small>
        </div>
        <div className="co-info">
          <h2>Chuyển khoản để bật gói {TIERS[order.tier].name}</h2>
          <dl>
            {payConfig.acc && <><dt>Ngân hàng</dt><dd>{payConfig.bank}</dd><dt>Số tài khoản</dt><dd><b>{payConfig.acc}</b> <button className="co-copy" onClick={() => copy(payConfig.acc, "số tài khoản")}>Sao chép</button></dd></>}
            {payConfig.holder && <><dt>Chủ tài khoản</dt><dd>{payConfig.holder}</dd></>}
            <dt>Số tiền</dt><dd><b>{formatVnd(order.amount)}</b> <button className="co-copy" onClick={() => copy(order.amount, "số tiền")}>Sao chép</button></dd>
            <dt>Nội dung</dt><dd><b className="co-code">{order.code}</b> <button className="co-copy" onClick={() => copy(order.code, "nội dung")}>Sao chép</button></dd>
          </dl>
          <p className="co-warn">Ghi <b>đúng nội dung {order.code}</b> và chuyển <b>đủ số tiền</b> – ONTA dựa vào hai thông tin này để bật gói tự động.</p>
          {order.status === "underpaid"
            ? <p className="co-err">Đã nhận tiền nhưng chưa đủ ({order.note}). Liên hệ quản trị ONTA để được hỗ trợ – không chuyển lại toàn bộ.</p>
            : <p className="co-wait"><span className="co-spin" /> Đang chờ tiền vào… trang tự cập nhật, thường trong 1 phút.</p>}
          <p className="co-muted">Nhóm: {order.groupName} · {order.months} tháng</p>
          {demo && <button className="co-btn ghost" onClick={() => backend.demoSimulatePay(order.id)}>Giả lập đã chuyển khoản (chỉ bản demo)</button>}
        </div>
      </div>
    );
  } else if (!groups.length) {
    body = (
      <div className="co-card co-empty">
        <b>Bạn chưa là nhóm trưởng của nhóm nào</b>
        <p>Gói gắn theo nhóm và do nhóm trưởng thanh toán. Tạo nhóm mới, hoặc nhờ nhóm trưởng của bạn nâng cấp – cả nhóm sẽ dùng chung.</p>
        <button className="co-btn" onClick={back}>Về trang chính</button>
      </div>
    );
  } else {
    body = (
      <div className="co-card">
        <h3>1. Chọn nhóm</h3>
        <div className="co-groups">
          {groups.map(g => (
            <button key={g.id} className={`co-opt ${group?.id === g.id ? "on" : ""}`} onClick={() => setGid(g.id)}>
              <b>{g.name}</b><small>{g.space}</small><CurrentPlan g={g} />
            </button>
          ))}
        </div>
        <h3>2. Chọn gói</h3>
        <div className="co-tiers">
          {["plus", "pro"].map(t => (
            <button key={t} className={`co-opt ${tier === t ? "on" : ""}`} onClick={() => setTier(t)}>
              <b>ONTA {TIERS[t].name}</b><small>{formatVnd(TIERS[t].price)}/nhóm/tháng</small>
            </button>
          ))}
        </div>
        <h3>3. Thời gian</h3>
        <div className="co-months">
          {MONTH_OPTIONS.map(m => <button key={m} className={`co-opt ${months === m ? "on" : ""}`} onClick={() => setMonths(m)}><b>{m} tháng</b><small>{formatVnd(amountOf(tier, m))}</small></button>)}
        </div>
        <div className="co-total">
          <span>Tổng cộng<small>Còn hạn thì cộng nối tiếp, không mất ngày nào.</small></span>
          <b>{formatVnd(amountOf(tier, months))}</b>
        </div>
        <button className="co-btn big" data-track="checkout_create_qr" disabled={!group || busy} onClick={create}>{busy ? "Đang tạo…" : group ? "Tạo mã QR thanh toán" : "Chọn nhóm trước"}</button>
      </div>
    );
  }

  return (
    <div className="co-page">
      <header className="co-top"><button className="co-back" onClick={back}>← Quay lại</button><span className="co-brand"><Mark size={22} /> ONTA · Thanh toán</span></header>
      <main className="co-main">
        <h1>Nâng cấp gói cho nhóm</h1>
        <p className="co-sub">Thanh toán bằng chuyển khoản ngân hàng (VietQR). Gói bật cho cả nhóm ngay khi tiền vào – không cần chờ duyệt tay.</p>
        {body}
      </main>
    </div>
  );
}
