// Gói & thanh toán dùng chung: nhắc gia hạn (cho nhóm trưởng / chủ workspace) và lịch sử thanh toán trong Cài đặt.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { billingWorkspaceId, effectivePlan, tierOf, formatVnd } from "../lib/plans.js";
import { formatDateTime } from "../lib/date.js";
import { renewState } from "../lib/payment.js";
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

const STATUS = { pending: "Chờ chuyển khoản", paid: "Đã thanh toán", underpaid: "Chuyển thiếu – liên hệ hỗ trợ" };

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

/** Cài đặt → Gói & thanh toán: gói của từng nhóm mình quản lý + lịch sử đơn. */
export function BillingSection() {
  const { backend, user, projects } = useApp();
  const [works, setWorks] = useState([]);
  const [orders, setOrders] = useState(null);
  useEffect(() => backend.watchWorkspaces?.(user.id, "work", setWorks, () => setWorks([])), [backend, user.id]);
  useEffect(() => { backend.listMyOrders?.(user.id).then(setOrders, () => setOrders([])); }, [backend, user.id]);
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
      <div className="bp-h">Lịch sử thanh toán</div>
      {orders === null && <p className="bp-empty">Đang tải…</p>}
      {orders && !orders.length && <p className="bp-empty">Chưa có giao dịch nào.</p>}
      {orders && orders.map(o => (
        <div key={o.id} className="bp-order">
          <span><b>{tierOf(o.tier).name} · {o.months} tháng – {o.groupName}</b><small>{formatDateTime(o.createdAt)} · mã {o.code}</small></span>
          <span className={`bp-st ${o.status}`}>{formatVnd(o.amount)}<small>{STATUS[o.status] || o.status}</small></span>
          {o.status === "pending" && <button className="ac-btn ghost sm" onClick={() => navigate(`/thanh-toan?order=${o.id}`)}>Xem mã QR</button>}
        </div>
      ))}
    </section>
  );
}
