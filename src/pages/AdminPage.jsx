// Trang quản trị ONTA: người dùng, gói dịch vụ, nhật ký thao tác. Chỉ tài khoản có admins/{uid} mới vào được.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { Mark } from "../components/Brand.jsx";
import { Face, Sheet } from "../spaces/shared.jsx";
import { effectivePlan, extendUntil, adminStats, isOwnerEmail } from "../lib/plans.js";
import { formatDate, formatDateTime, todayStr, addDays } from "../lib/date.js";
import { getSpace } from "../lib/spaces.js";

const ACTION_LABEL = { grant_pro: "Cấp / gia hạn Pro", set_free: "Chuyển về Free" };

function PlanBadge({ sub }) {
  const p = effectivePlan(sub);
  if (p.tier === "pro") return <span className={`ad-badge pro ${p.daysLeft <= 7 ? "soon" : ""}`}>Pro · đến {formatDate(p.until)}</span>;
  return <span className={`ad-badge ${p.expired ? "expired" : ""}`}>{p.expired ? "Free · Pro đã hết hạn" : "Free"}</span>;
}

function PlanSheet({ target, sub, onClose, onSave }) {
  const cur = effectivePlan(sub);
  const [custom, setCustom] = useState(cur.until || addDays(todayStr(), 29));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (plan, detail) => {
    if (!window.confirm(`${detail} cho ${target.name || target.email}?`)) return;
    setBusy(true);
    try { await onSave(plan, note.trim() ? `${detail} – ${note.trim()}` : detail); onClose(); } catch { /* đã báo lỗi */ } finally { setBusy(false); }
  };
  const grant = days => { const until = extendUntil(sub, days); save({ tier: "pro", until }, `Pro +${days} ngày (đến ${formatDate(until)})`); };
  return (
    <Sheet title="Quản lý gói" onClose={onClose} className="ad-theme">
      <div className="ad-sheet">
        <div className="ad-who"><Face id={target.id} name={target.name || target.email} size={44} /><span><b>{target.name || "(chưa có tên)"}</b><small>{target.email}</small></span><PlanBadge sub={sub} /></div>
        <label className="ad-lbl">Ghi chú (lý do, mã chuyển khoản…)</label>
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="VD: CK Vietcombank 39.000đ ngày 30/10" maxLength={160} />
        <label className="ad-lbl">Cấp hoặc gia hạn Pro {cur.tier === "pro" && <em>– cộng tiếp từ {formatDate(cur.until)}</em>}</label>
        <div className="ad-grants">
          <button disabled={busy} onClick={() => grant(30)}>+ 30 ngày</button>
          <button disabled={busy} onClick={() => grant(90)}>+ 90 ngày</button>
          <button disabled={busy} onClick={() => grant(365)}>+ 1 năm</button>
        </div>
        <label className="ad-lbl">Hoặc đặt ngày hết hạn cụ thể</label>
        <div className="ad-row">
          <input type="date" value={custom} min={todayStr()} onChange={e => setCustom(e.target.value)} />
          <button className="ad-btn primary" disabled={busy || !custom} onClick={() => save({ tier: "pro", until: custom }, `Pro đến ${formatDate(custom)}`)}>Lưu</button>
        </div>
        {cur.tier === "pro" && <button className="ad-btn danger" disabled={busy} onClick={() => save({ tier: "free", until: null }, "Chuyển về Free")}>Chuyển về Free ngay</button>}
      </div>
    </Sheet>
  );
}

// Chủ sở hữu chưa xác minh email: gửi link xác minh, bấm xong quay lại là vào được.
function OwnerVerify({ back }) {
  const { backend, user, notify } = useApp();
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try { await backend.sendVerifyEmail(); setSent(true); } catch (e) { notify(e?.message || "Không gửi được email.", "error"); } finally { setBusy(false); }
  };
  const check = async () => {
    setBusy(true);
    try { const u = await backend.refreshAuth(); if (!u?.emailVerified) notify("Email chưa được xác minh – hãy bấm link trong hộp thư rồi thử lại.", "error"); }
    catch (e) { notify(e?.message || "Không kiểm tra được.", "error"); } finally { setBusy(false); }
  };
  return (
    <div className="ad-app ad-denied">
      <Mark size={44} />
      <h1>Xác minh email để mở quyền quản trị</h1>
      <p><b>{user.email}</b> là tài khoản chủ sở hữu ONTA. Để chắc chắn đúng là bạn, hãy xác minh email một lần.</p>
      {sent ? <p className="ad-ok">Đã gửi link tới {user.email}. Mở Gmail (xem cả mục Thư rác), bấm link, rồi quay lại đây bấm “Tôi đã xác minh”.</p> : null}
      <div className="ad-row">
        <button className="ad-btn primary" disabled={busy} onClick={send}>{sent ? "Gửi lại email" : "Gửi email xác minh"}</button>
        <button className="ad-btn ghost" disabled={busy} onClick={check}>Tôi đã xác minh</button>
      </div>
      <button className="ad-btn ghost" onClick={back}>← Về ứng dụng</button>
    </div>
  );
}

export default function AdminPage() {
  const { backend, user, isAdmin, notify, mode } = useApp();
  const { query } = useRoute();
  const tab = ["users", "logs", "payments"].includes(query.tab) ? query.tab : "users";
  const [data, setData] = useState(null);
  const [logs, setLogs] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const [d, l] = await Promise.all([backend.adminListUsers(), backend.adminListLogs()]);
      setData(d); setLogs(l);
    } catch (e) { setError(e?.message || "Không tải được dữ liệu."); }
  }, [backend]);
  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  const stats = useMemo(() => (data ? adminStats(data.users, data.subs) : null), [data]);
  const rows = useMemo(() => {
    if (!data) return [];
    const k = q.trim().toLowerCase();
    return data.users
      .filter(u => !k || `${u.name || ""} ${u.email || ""}`.toLowerCase().includes(k))
      .filter(u => filter === "all" || effectivePlan(data.subs[u.id]).tier === filter)
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  }, [data, q, filter]);

  const back = () => navigate(`/app/${getSpace()}`);
  if (isAdmin === null) return <div className="ad-app ad-denied"><Mark size={44} /></div>;
  if (!isAdmin && mode === "firebase" && isOwnerEmail(user.email)) return <OwnerVerify back={back} />;
  if (!isAdmin) {
    return (
      <div className="ad-app ad-denied">
        <Mark size={44} />
        <h1>Không có quyền truy cập</h1>
        <p>Trang này chỉ dành cho tài khoản quản trị ONTA.</p>
        <button className="ad-btn primary" onClick={back}>← Về ứng dụng</button>
      </div>
    );
  }

  const go = t => navigate(`/admin?tab=${t}`, { replace: true });
  return (
    <div className="ad-app">
      <header className="ad-top">
        <div className="ad-brand"><Mark size={30} /><b>ONTA</b><span>Admin</span></div>
        <nav>{[["users", "Người dùng & gói"], ["logs", "Nhật ký"], ["payments", "Thanh toán"]].map(([id, t]) => <button key={id} className={tab === id ? "on" : ""} onClick={() => go(id)}>{t}</button>)}</nav>
        <div className="ad-me"><small>{user.email}</small><button className="ad-btn ghost" onClick={back}>Về ứng dụng</button></div>
      </header>

      <main className="ad-main">
        {mode === "demo" && <div className="ad-note">Chế độ demo – dữ liệu chỉ nằm trên trình duyệt này.</div>}
        {error && <div className="ad-error">{error} <button className="ad-btn ghost" onClick={load}>Thử lại</button></div>}

        {tab === "users" && (
          <>
            <div className="ad-kpis">
              {[["Tổng người dùng", stats?.total], ["Mới trong 7 ngày", stats?.newWeek], ["Đang dùng Pro", stats?.pro], ["Pro hết hạn ≤ 7 ngày", stats?.expiring]].map(([t, v], i) => (
                <div key={t} className={i === 3 && v ? "warn" : ""}><small>{t}</small><b>{v ?? <span className="ad-skel" />}</b></div>
              ))}
            </div>
            <div className="ad-tools">
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm theo tên hoặc email…" />
              <div className="ad-seg">{[["all", "Tất cả"], ["pro", "Pro"], ["free", "Free"]].map(([id, t]) => <button key={id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{t}</button>)}</div>
              <button className="ad-btn ghost" onClick={load}>↻ Làm mới</button>
            </div>
            <div className="ad-table-w">
              <table className="ad-table">
                <thead><tr><th>Người dùng</th><th>Ngày tham gia</th><th>Gói</th><th /></tr></thead>
                <tbody>
                  {!data && Array.from({ length: 4 }, (_, i) => <tr key={i}><td colSpan={4}><span className="ad-skel wide" /></td></tr>)}
                  {rows.map(u => (
                    <tr key={u.id}>
                      <td><div className="ad-user"><Face id={u.id} name={u.name || u.email || "?"} size={32} /><span><b>{u.name || "(chưa có tên)"}{u.id === user.id ? " · bạn" : ""}</b><small>{u.email}</small></span></div></td>
                      <td>{u.createdAt ? formatDate(u.createdAt.slice(0, 10)) : "—"}</td>
                      <td><PlanBadge sub={data.subs[u.id]} /></td>
                      <td className="ad-act"><button className="ad-btn ghost" onClick={() => setEditing(u)}>Quản lý gói</button></td>
                    </tr>
                  ))}
                  {data && !rows.length && <tr><td colSpan={4} className="ad-empty">{data.users.length ? "Không có người dùng khớp bộ lọc." : "Chưa có người dùng nào."}</td></tr>}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "logs" && (
          <div className="ad-logs">
            {!logs && <span className="ad-skel wide" />}
            {logs?.map(l => (
              <div key={l.id} className="ad-log">
                <span className={`ad-dot ${l.action}`} />
                <div><b>{ACTION_LABEL[l.action] || l.action}</b> cho <b>{l.targetEmail || l.targetId}</b><p>{l.detail}</p></div>
                <small>{l.adminEmail}<br />{formatDateTime(l.at)}</small>
              </div>
            ))}
            {logs && !logs.length && <div className="ad-empty">Chưa có thao tác nào. Mọi lần cấp hoặc thu hồi gói sẽ được ghi lại ở đây.</div>}
          </div>
        )}

        {tab === "payments" && (
          <div className="ad-empty big">
            <b>Chưa nối cổng thanh toán</b>
            <p>Khi nối PayOS/VNPay, giao dịch sẽ hiện ở đây và gói được kích hoạt tự động. Hiện tại admin cấp gói bằng tay trong tab “Người dùng & gói”, mỗi lần đều được ghi vào Nhật ký.</p>
          </div>
        )}
      </main>

      {editing && (
        <PlanSheet target={editing} sub={data.subs[editing.id]} onClose={() => setEditing(null)}
          onSave={async (plan, detail) => {
            try { await backend.adminSetPlan(user, editing, plan, detail); notify("Đã cập nhật gói", "success"); await load(); }
            catch (e) { notify(e?.message || "Không cập nhật được.", "error"); throw e; }
          }} />
      )}
    </div>
  );
}
