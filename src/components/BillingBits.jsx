// Gói & thanh toán dùng chung: nhắc gia hạn (cho nhóm trưởng / chủ workspace) và lịch sử thanh toán trong Cài đặt.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { billingWorkspaceId, effectivePlan, tierOf, formatVnd } from "../lib/plans.js";
import { formatDateTime } from "../lib/date.js";
import { renewState, orderTrack } from "../lib/payment.js";
import "./billing.css";

const dmy = d => (d ? d.split("-").reverse().join("/") : "");
const KEY = "onta_renew_hide";
const hidden = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { return {}; } };

/** Gói thô của một nhóm (kể cả đã hết hạn) để biết sắp hết / vừa hết. */
function useRawPlan(kind, id) {
  const { backend } = useApp();
  const [sub, setSub] = useState(null);
  useEffect(() => (backend?.watchGroupPlan && id ? backend.watchGroupPlan(billingWorkspaceId(kind, id), setSub) : undefined), [backend, kind, id]);
  return sub;
}


function RenewRow({ g, onHide }) {
  const sub = useRawPlan(g.kind, g.id);
  const st = renewState(sub);
  if (!st || hidden()[`${g.id}_${sub.until}`]) return null;
  const name = tierOf(sub.tier).name;
  return (
    <div className={`rn-bar ${st.kind}`} role="status">
      <span>
        {st.kind === "soon"
          ? <>Gói <b>{name}</b> {g.kind === "user" ? "của bạn" : <>của <b>{g.name}</b></>} {st.left === 0 ? "hết hạn hôm nay" : `hết hạn sau ${st.left} ngày`} ({dmy(sub.until)}). {g.kind === "user" ? "Gia hạn để không bị gián đoạn." : "Gia hạn để cả nhóm không bị gián đoạn."}</>
          : <>Gói <b>{name}</b> {g.kind === "user" ? "của bạn" : <>của <b>{g.name}</b></>} đã hết hạn ngày {dmy(sub.until)} – {g.kind === "user" ? "bạn" : "nhóm"} đang dùng Free (dữ liệu vẫn giữ nguyên).</>}
      </span>
      <button className="rn-go" onClick={() => navigate(`/thanh-toan?tier=${sub.tier}&group=${g.id}`)}>Gia hạn</button>
      <button className="rn-x" aria-label="Ẩn nhắc này" onClick={() => { try { localStorage.setItem(KEY, JSON.stringify({ ...hidden(), [`${g.id}_${sub.until}`]: 1 })); } catch { /* bỏ qua */ } onHide(); }}>×</button>
    </div>
  );
}

/** Dải nhắc gia hạn: chỉ hiện với nhóm mà người dùng là nhóm trưởng / chủ workspace. */
export function RenewNotice({ groups }) {
  const [, force] = useState(0);
  if (!groups?.length) return null;
  return <>{groups.map(g => <RenewRow key={g.id} g={g} onHide={() => force(x => x + 1)} />)}</>;
}


function GroupPlanRow({ g }) {
  const sub = useRawPlan(g.kind, g.id);
  const plan = effectivePlan(sub);
  return (
    <div className="bp-row">
      <span><b>{g.name}</b><small>{g.space} · {plan.tier === "free" ? (plan.expired ? `Đã hết hạn ${dmy(sub.until)} – đang dùng Free` : "Đang dùng Free") : `${tierOf(plan.tier).name} đến ${dmy(plan.until)}`}</small></span>
      <button className="ac-btn ghost sm" onClick={() => navigate(`/thanh-toan?tier=${g.kind === "user" ? "plus" : g.kind === "project" ? "pro" : plan.tier === "pro" ? "pro" : "plus"}&group=${g.id}`)}>{plan.tier === "free" ? (g.kind === "user" ? "Mua Plus" : g.kind === "project" ? "Nâng lên Pro" : "Nâng cấp") : "Gia hạn"}</button>
    </div>
  );
}

/** Cài đặt → Gói & thanh toán: gói của từng nhóm mình quản lý. Lịch sử giao dịch ở khung riêng (TxHistory). */
export function BillingSection() {
  const { backend, user, projects } = useApp();
  const [works, setWorks] = useState([]);
  useEffect(() => backend.watchWorkspaces?.(user.id, "work", setWorks, () => setWorks([])), [backend, user.id]);
  const groups = useMemo(() => [
    { kind: "user", id: user.id, name: "Plus cá nhân của bạn", space: "Dùng ở mọi nhóm học tập" },
    ...projects.filter(p => p.leaderId === user.id).map(p => ({ kind: "project", id: p.id, name: p.name, space: "Education" })),
    ...works.filter(w => w.ownerId === user.id).map(w => ({ kind: "work", id: w.id, name: w.name, space: "Work" }))
  ], [projects, works, user.id]);
  return (
    <section className="ac-card">
      <div className="ac-sec-h">Gói & thanh toán</div>
      <p className="bp-note">Plus là gói cá nhân – bạn mua là dùng ở mọi nhóm học tập. Pro gắn theo nhóm – nhóm trưởng mua, mọi thành viên dùng chung.</p>
      {groups.map(g => <GroupPlanRow key={g.id} g={g} />)}
      {groups.length === 1 && <p className="bp-empty">Bạn chưa là nhóm trưởng của nhóm nào – Pro của nhóm bạn tham gia do nhóm trưởng quản lý.</p>}
    </section>
  );
}

/** Một giao dịch: số tiền, mã, các bước đang đi tới đâu, lỗi thì nói rõ và cho báo ONTA ngay tại đây. */
function TxItem({ o, now, onChanged }) {
  const { backend, user, notify } = useApp();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const tr = orderTrack(o, now);
  const check = async () => {
    setBusy("check");
    try { const r = await backend.reconcileOrder?.(o.id); await onChanged(); if (r?.status === "paid") notify("Đã tìm thấy giao dịch – gói đã bật!", "success"); else notify(`Chưa thấy tiền vào với nội dung ${o.code}. Ngân hàng có thể chậm vài phút.`, "info"); }
    catch { notify("Chưa kiểm tra được – thử lại sau ít phút.", "error"); }
    finally { setBusy(""); }
  };
  const report = async () => {
    setBusy("report");
    try {
      const extra = note.trim();
      await backend.reportOrder(o.id, extra);
      await backend.sendFeedback({ type: "payment", text: `Báo lỗi giao dịch ${o.code} · ${o.amount}đ · ${tierOf(o.tier).name} ${o.months} tháng · ${o.groupName} · trạng thái: ${tr.title}${extra ? ` · Ghi chú: ${extra}` : ""}`.slice(0, 2000), path: "/account", uid: user.id, email: user.email || "" }).catch(() => {});
      setOpen(false); setNote(""); await onChanged();
      notify("Đã báo ONTA – trạng thái giao dịch sẽ cập nhật tại đây.", "success");
    } catch (e) { notify(e?.message || "Chưa gửi được, thử lại sau.", "error"); }
    finally { setBusy(""); }
  };
  return (
    <li className={`tx t-${tr.tone}`}>
      <div className="tx-h">
        <span><b>{tierOf(o.tier).name} · {o.months} tháng – {o.groupName}</b><small>{formatDateTime(o.createdAt)} · mã <code>{o.code}</code></small></span>
        <span className="tx-amt">{formatVnd(o.paidAmount || o.amount)}<em className={`tx-tag t-${tr.tone}`}>{tr.title.split(" – ")[0]}</em></span>
      </div>
      <ol className="tx-steps" aria-label="Tiến trình giao dịch">
        {tr.steps.map((s, i) => <li key={i} className={s.state}><i aria-hidden="true">{s.state === "done" ? "✓" : s.state === "error" ? "!" : i + 1}</i><span>{s.label}</span></li>)}
      </ol>
      <p className="tx-msg"><b>{tr.title}.</b> {tr.detail}{o.reportedAt ? <small> Đã báo lúc {formatDateTime(o.reportedAt)}{o.reportNote ? ` – "${o.reportNote}"` : ""}.</small> : null}</p>
      {open ? (
        <div className="tx-rep">
          <label htmlFor={`txn-${o.id}`}>Mô tả thêm (không bắt buộc)</label>
          <input id={`txn-${o.id}`} value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder="VD: chuyển lúc 8:55 từ MB Bank, đã trừ tiền" />
          <div className="tx-a"><button className="ac-btn sm" disabled={busy === "report"} onClick={report}>{busy === "report" ? "Đang gửi…" : "Gửi báo lỗi"}</button><button className="ac-btn ghost sm" onClick={() => setOpen(false)}>Huỷ</button></div>
        </div>
      ) : (tr.canCheck || tr.canReport || o.status === "pending") && (
        <div className="tx-a">
          {o.status === "pending" && <button className="ac-btn ghost sm" onClick={() => navigate(`/thanh-toan?order=${o.id}`)}>Xem mã QR</button>}
          {tr.canCheck && <button className="ac-btn ghost sm" disabled={busy === "check"} onClick={check}>{busy === "check" ? "Đang kiểm tra…" : "Kiểm tra lại"}</button>}
          {tr.canReport && <button className="ac-btn sm warn" onClick={() => setOpen(true)}>Báo lỗi giao dịch</button>}
        </div>
      )}
    </li>
  );
}

/** Cài đặt → Lịch sử giao dịch: mọi đơn mình đã tạo, từng đơn đang ở bước nào; tự cập nhật khi còn đơn đang chờ. */
export function TxHistory() {
  const { backend, user } = useApp();
  const { query } = useRoute();
  const [orders, setOrders] = useState(null);
  const [now, setNow] = useState(Date.now());
  const ref = useRef(null);
  const load = () => backend.listMyOrders?.(user.id).then(setOrders, () => setOrders(o => o || []));
  useEffect(() => { load(); }, [backend, user.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const waiting = (orders || []).some(o => o.status === "pending" && !o.reportedAt);
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(() => { setNow(Date.now()); load(); }, 20000);
    return () => clearInterval(t);
  }, [waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (query.focus === "tx") setTimeout(() => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 300); }, [query.focus]);
  const issues = (orders || []).filter(o => ["warn", "bad"].includes(orderTrack(o, now).tone)).length;
  return (
    <section ref={ref} className="ac-card" id="lich-su-giao-dich">
      <div className="ac-sec-h">Lịch sử giao dịch</div>
      <p className="bp-note">Mỗi lần mua hoặc gia hạn gói là một giao dịch. Xem giao dịch đang ở bước nào; có lỗi thì bấm <b>Báo lỗi giao dịch</b> ngay tại đây.</p>
      {issues > 0 && <p className="tx-alert">⚠️ {issues} giao dịch cần bạn chú ý</p>}
      {orders === null && <p className="bp-empty">Đang tải…</p>}
      {orders && !orders.length && <p className="bp-empty">Chưa có giao dịch nào. Khi bạn mua Plus hoặc nâng nhóm lên Pro, giao dịch và tiến trình sẽ hiện ở đây.</p>}
      {orders && orders.length > 0 && <ul className="tx-list">{orders.map(o => <TxItem key={o.id} o={o} now={now} onChanged={load} />)}</ul>}
    </section>
  );
}
