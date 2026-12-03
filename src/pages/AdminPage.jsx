// Trang quản trị ONTA: gói theo nhóm (billingWorkspaceId), người dùng, nhật ký thao tác. Chỉ admin mới vào được.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { Mark } from "../components/Brand.jsx";
import { Face, Sheet } from "../spaces/shared.jsx";
import { billingWorkspaceId, effectivePlan, extendUntil, groupStats, isOwnerEmail, tierOf, TIERS } from "../lib/plans.js";
import { proUnlock, perMemberPrice, PRO_SEAT_CAP, PRO_TERM_DAYS, PRO_TERM_PRICE } from "../lib/entitlement.js";
import { formatDate, formatDateTime, todayStr, addDays, daysUntil } from "../lib/date.js";
import { getSpace } from "../lib/spaces.js";
import MetricsAdmin from "../components/MetricsAdmin.jsx";

const KIND = { project: ["🎓", "Nhóm học tập"], work: ["💼", "Work"], family: ["🏡", "Family"] };
const ACTION_LABEL = { daily_nudges: "Nhắc việc tự động", set_plus: "Cấp / gia hạn Plus", set_pro: "Cấp / gia hạn Pro", set_free: "Chuyển về Free", grant_pro: "Cấp Pro (gói theo người – cũ)" };

function PlanBadge({ sub }) {
  const p = effectivePlan(sub);
  if (p.tier !== "free") return <span className={`ad-badge ${p.tier} ${p.daysLeft <= 7 ? "soon" : ""}`}>{tierOf(p.tier).name} · đến {formatDate(p.until)}</span>;
  return <span className={`ad-badge ${p.expired ? "expired" : ""}`}>{p.expired ? `Free · ${tierOf(sub.tier).name} đã hết hạn` : "Free"}</span>;
}

function PlanSheet({ group, sub, onClose, onSave }) {
  const cur = effectivePlan(sub);
  const [tier, setTier] = useState(cur.tier === "free" ? "plus" : cur.tier);
  const [custom, setCustom] = useState(cur.until || addDays(todayStr(), 29));
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (plan, detail, extra) => {
    if (!window.confirm(`${detail} cho ${group.kind === "user" ? "tài khoản" : "nhóm"} "${group.name}"?`)) return;
    setBusy(true);
    try { await onSave(plan, note.trim() ? `${detail} – ${note.trim()}` : detail, extra); onClose(); } catch { /* đã báo lỗi */ } finally { setBusy(false); }
  };
  const name = tierOf(tier).name;
  const grant = days => { const until = extendUntil(sub, tier, days); save({ tier, until }, `${name} +${days} ngày (đến ${formatDate(until)})`); };
  const unlock = days => {
    const one = proUnlock({ today: todayStr(), days, seats: PRO_SEAT_CAP, price: PRO_TERM_PRICE });
    save({ tier: "pro", until: one.until }, `Mở khóa Pro trọn môn ${days} ngày, thanh toán một lần (đến ${formatDate(one.until)})`, {
      oneTime: true, seats: one.seats, termDays: one.termDays, price: one.price, purchasedAt: one.purchasedAt, source: "admin_one_time"
    });
  };
  const [ic, kindName] = KIND[group.kind] || KIND.project;
  return (
    <Sheet title={group.kind === "user" ? "Gói Plus của tài khoản" : "Quản lý gói của nhóm"} onClose={onClose} className="ad-theme">
      <div className="ad-sheet">
        <div className="ad-who"><span className="ad-kind">{ic}</span><span><b>{group.name}</b><small>{kindName} · {group.memberCount} thành viên · {group.ownerName || "—"}</small></span><PlanBadge sub={sub} /></div>
        <label className="ad-lbl">Gói</label>
        <div className="ad-seg ad-tiers">{["plus", "pro"].map(t => <button key={t} className={tier === t ? "on" : ""} onClick={() => setTier(t)}>{TIERS[t].name} · {TIERS[t].price.toLocaleString("vi-VN")}đ/tháng</button>)}</div>
        <label className="ad-lbl">Ghi chú (lý do, mã chuyển khoản…)</label>
        <input value={note} onChange={e => setNote(e.target.value)} placeholder="VD: CK Vietcombank 79.000đ ngày 01/11" maxLength={160} />
        <label className="ad-lbl">Cấp hoặc gia hạn {name} {cur.tier === tier && <em>– cộng tiếp từ {formatDate(cur.until)}</em>}{cur.tier !== "free" && cur.tier !== tier && <em>– đổi từ {tierOf(cur.tier).name}, tính lại từ hôm nay</em>}</label>
        <div className="ad-grants">
          <button disabled={busy} onClick={() => grant(30)}>+ 30 ngày</button>
          <button disabled={busy} onClick={() => grant(120)}>+ 4 tháng</button>
          <button disabled={busy} onClick={() => grant(365)}>+ 1 năm</button>
        </div>
        {group.kind === "project" && (
          <>
            <label className="ad-lbl">Hoặc mở khóa Pro trọn môn – thanh toán một lần</label>
            <div className="ad-grants">
              <button disabled={busy} onClick={() => unlock(PRO_TERM_DAYS)}>Pro {PRO_TERM_DAYS} ngày · {PRO_TERM_PRICE.toLocaleString("vi-VN")}đ</button>
              <button disabled={busy} onClick={() => unlock(120)}>Pro 120 ngày</button>
            </div>
            <small className="ad-hint">Không tự động gia hạn. Tối đa {PRO_SEAT_CAP} thành viên · khoảng {perMemberPrice(PRO_TERM_PRICE, Math.max(1, group.memberCount || 1)).toLocaleString("vi-VN")}đ/người khi chia {Math.max(1, group.memberCount || 1)}. Gói gắn với đúng dự án này.</small>
          </>
        )}
        <label className="ad-lbl">Hoặc đặt ngày hết hạn cụ thể</label>
        <div className="ad-row">
          <input type="date" value={custom} min={todayStr()} onChange={e => setCustom(e.target.value)} />
          <button className="ad-btn primary" disabled={busy || !custom} onClick={() => save({ tier, until: custom }, `${name} đến ${formatDate(custom)}`)}>Lưu</button>
        </div>
        {cur.tier !== "free" && <button className="ad-btn danger" disabled={busy} onClick={() => save({ tier: "free", until: null }, "Chuyển về Free")}>Chuyển nhóm về Free ngay</button>}
      </div>
    </Sheet>
  );
}

// ---------- Hệ thống email: chỉ trạng thái + kiểm tra gửi thư (việc nhắc thành viên thuộc về nhóm trưởng) ----------
const NEEDS = [
  ["FIREBASE_SERVICE_ACCOUNT", "Khoá dịch vụ Firebase", "để máy chủ đọc nhóm, việc và ghi lời nhắc"],
  ["GMAIL_USER", "Hộp thư Gmail gửi đi", "địa chỉ Gmail dùng để gửi email nhắc"],
  ["GMAIL_APP_PASSWORD", "Mật khẩu ứng dụng Gmail", "16 ký tự, tạo trong cài đặt bảo mật Google"]
];

function NudgeAdmin() {
  const { backend, notify, mode } = useApp();
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (mode !== "firebase") { setStatus({ demo: true }); return; }
    backend.callNudgeServer("status").then(setStatus).catch(() => setStatus({ unreachable: true }));
  }, [backend, mode]);
  const check = async () => {
    setBusy(true);
    try { const r = await backend.callNudgeServer("check"); notify(`Đã gửi thư kiểm tra tới ${r.to} – hệ thống email hoạt động.`, "success"); }
    catch (e) { notify(e.message, "error"); } finally { setBusy(false); }
  };
  if (!status) return <span className="ad-skel wide" />;
  const missing = new Set(status.missing || []);
  return (
    <div className="nd">
      <div className="nd-intro">
        <b>Hệ thống email nhắc việc</b>
        <span>Quản trị chỉ lo hệ thống chạy được. Việc nhắc thành viên do <b>nhóm trưởng</b> của từng nhóm điều khiển (nhóm → Cứu tiến độ → Nhắc qua email): bật/tắt gửi tự động 8:00, xem trước, gửi ngay. Mỗi người dùng tắt được email cho riêng mình trong Cài đặt tài khoản.</span>
      </div>
      {status.demo && <div className="ad-note">Chế độ demo không có máy chủ nhắc việc – mở trên onta-app.vercel.app để cấu hình.</div>}
      {status.unreachable && <div className="ad-error">Không gọi được máy chủ nhắc việc (/api/daily-nudges). Nếu đang chạy trên máy (localhost) thì bình thường – máy chủ chỉ chạy trên Vercel.</div>}
      {!status.demo && !status.unreachable && (
        <>
          <div className="nd-status">
            {NEEDS.map(([k, t, d]) => <div key={k} className={missing.has(k) ? "bad" : "ok"}><i>{missing.has(k) ? "✕" : "✓"}</i><span><b>{t}</b><small>{d}</small></span></div>)}
            <div className={status.ai ? "ok" : "opt"}><i>{status.ai ? "✓" : "○"}</i><span><b>AI viết lời nhắc (Claude)</b><small>{status.ai ? "Đang bật – mỗi lời nhắc viết theo hoàn cảnh từng người" : "Tuỳ chọn – chưa có thì dùng câu mẫu"}</small></span></div>
            <div className={status.cron ? "ok" : "bad"}><i>{status.cron ? "✓" : "✕"}</i><span><b>Lịch chạy mỗi sáng</b><small>{status.cron ? "Vercel gọi lúc 8:00 hằng ngày" : "Thiếu CRON_SECRET – chưa tự chạy được"}</small></span></div>
          </div>
          <details className="nd-guide" open={!status.configured}>
            <summary>Hướng dẫn cài đặt (làm một lần, khoảng 10 phút)</summary>
            <ol>
              <li><b>Khoá Firebase:</b> console.firebase.google.com → dự án uniplan-c759d → ⚙ Project settings → Service accounts → <i>Generate new private key</i> → tải file .json.</li>
              <li><b>Gmail:</b> dùng một Gmail riêng cho ONTA. Bật xác minh 2 bước (myaccount.google.com → Bảo mật), rồi vào <i>Mật khẩu ứng dụng</i> tạo mật khẩu tên “ONTA” → được 16 ký tự.</li>
              <li><b>Khoá AI (tuỳ chọn):</b> console.anthropic.com → API Keys → Create key.</li>
              <li><b>Dán vào Vercel:</b> vercel.com → dự án <i>uniplan</i> (ô có dòng onta-app.vercel.app – không phải onta-demo) → Settings → Environment Variables, thêm: <code>FIREBASE_SERVICE_ACCOUNT</code> (dán toàn bộ nội dung file .json), <code>GMAIL_USER</code>, <code>GMAIL_APP_PASSWORD</code>, <code>ANTHROPIC_API_KEY</code>, <code>CRON_SECRET</code> (gõ một chuỗi ngẫu nhiên bất kỳ, ví dụ 30 ký tự).</li>
              <li>Báo lại để deploy lại – quay về tab này, các dòng phía trên chuyển sang ✓.</li>
            </ol>
            <p>Không gửi các khoá này qua chat hay Zalo – chỉ dán trực tiếp vào Vercel.</p>
          </details>
          <div className="nd-actions">
            <button className="ad-btn ghost" disabled={!status.configured || busy} onClick={check}>{busy ? "Đang gửi…" : "🔧 Kiểm tra gửi thư (gửi 1 thư tới tôi)"}</button>
          </div>
        </>
      )}
    </div>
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
  const tab = ["groups", "metrics", "users", "nudges", "logs", "payments"].includes(query.tab) ? query.tab : "groups";
  const [data, setData] = useState(null);
  const [users, setUsers] = useState(null);
  const [logs, setLogs] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const [g, u, l] = await Promise.all([backend.adminListGroups(), backend.adminListUsers(), backend.adminListLogs()]);
      setData(g); setUsers(u); setLogs(l);
    } catch (e) { setError(e?.message || "Không tải được dữ liệu."); }
  }, [backend]);
  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);

  const stats = useMemo(() => (data ? groupStats(data.groups, data.plans) : null), [data]);
  const k = q.trim().toLowerCase();
  const groups = useMemo(() => (data ? data.groups
    .filter(g => !k || `${g.name || ""} ${g.ownerName || ""}`.toLowerCase().includes(k))
    .filter(g => filter === "all" || effectivePlan(data.plans[g.bid]).tier === filter)
    .sort((a, b) => effectivePlan(data.plans[b.bid]).tier.localeCompare(effectivePlan(data.plans[a.bid]).tier) || (b.createdAt || "").localeCompare(a.createdAt || "")) : []), [data, k, filter]);
  const userRows = useMemo(() => (users || [])
    .filter(u => !k || `${u.name || ""} ${u.email || ""}`.toLowerCase().includes(k))
    .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "")), [users, k]);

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

  const go = t => { setQ(""); navigate(`/admin?tab=${t}`, { replace: true }); };
  const newWeek = (users || []).filter(u => u.createdAt && daysUntil(u.createdAt.slice(0, 10)) >= -6).length;
  return (
    <div className="ad-app">
      <header className="ad-top">
        <div className="ad-brand"><Mark size={30} /><b>ONTA</b><span>Admin</span></div>
        <nav>{[["groups", "Nhóm & gói"], ["metrics", "Chỉ số"], ["users", "Người dùng"], ["nudges", "Hệ thống email"], ["logs", "Nhật ký"], ["payments", "Thanh toán"]].map(([id, t]) => <button key={id} className={tab === id ? "on" : ""} onClick={() => go(id)}>{t}</button>)}</nav>
        <div className="ad-me"><small>{user.email}</small><button className="ad-btn ghost" onClick={back}>Về ứng dụng</button></div>
      </header>

      <main className="ad-main">
        {mode === "demo" && <div className="ad-note">Chế độ demo – dữ liệu mẫu, chỉ nằm trên trình duyệt này.</div>}
        {error && <div className="ad-error">{error} <button className="ad-btn ghost" onClick={load}>Thử lại</button></div>}

        {tab === "groups" && (
          <>
            <div className="ad-kpis">
              {[["Tổng nhóm / workspace", stats?.total], ["Đang dùng Plus", stats?.plus], ["Đang dùng Pro", stats?.pro], ["Hết hạn trong ≤ 7 ngày", stats?.expiring]].map(([t, v], i) => (
                <div key={t} className={i === 3 && v ? "warn" : ""}><small>{t}</small><b>{v ?? <span className="ad-skel" />}</b></div>
              ))}
            </div>
            <div className="ad-tools">
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm theo tên nhóm hoặc trưởng nhóm…" />
              <div className="ad-seg">{[["all", "Tất cả"], ["pro", "Pro"], ["plus", "Plus"], ["free", "Free"]].map(([id, t]) => <button key={id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{t}</button>)}</div>
              <button className="ad-btn ghost" onClick={load}>↻ Làm mới</button>
            </div>
            <div className="ad-table-w">
              <table className="ad-table">
                <thead><tr><th>Nhóm / workspace</th><th>Loại</th><th>Thành viên</th><th>Gói</th><th /></tr></thead>
                <tbody>
                  {!data && Array.from({ length: 4 }, (_, i) => <tr key={i}><td colSpan={5}><span className="ad-skel wide" /></td></tr>)}
                  {groups.map(g => { const [ic, kn] = KIND[g.kind] || KIND.project; return (
                    <tr key={g.bid}>
                      <td><div className="ad-user"><span className="ad-kind">{ic}</span><span><b>{g.name || "(chưa đặt tên)"}</b><small>{g.ownerName ? `Trưởng nhóm / chủ: ${g.ownerName}` : "—"}</small></span></div></td>
                      <td>{kn}</td>
                      <td>{g.memberCount}</td>
                      <td><PlanBadge sub={data.plans[g.bid]} /></td>
                      <td className="ad-act"><button className="ad-btn ghost" onClick={() => setEditing(g)}>Quản lý gói</button></td>
                    </tr>
                  ); })}
                  {data && !groups.length && <tr><td colSpan={5} className="ad-empty">{data.groups.length ? "Không có nhóm khớp bộ lọc." : "Chưa có nhóm nào."}</td></tr>}
                </tbody>
              </table>
            </div>
            <p className="ad-foot-note">Gói gắn theo từng nhóm (billingWorkspaceId); mọi thành viên trong nhóm dùng chung quyền. Tính năng trả phí đang phát triển – cấp gói lúc này chỉ để thử nghiệm.</p>
          </>
        )}

        {tab === "users" && (
          <>
            <div className="ad-kpis two">
              <div><small>Tổng người dùng</small><b>{users ? users.length : <span className="ad-skel" />}</b></div>
              <div><small>Mới trong 7 ngày</small><b>{users ? newWeek : <span className="ad-skel" />}</b></div>
            </div>
            <div className="ad-tools"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm theo tên hoặc email…" /><button className="ad-btn ghost" onClick={load}>↻ Làm mới</button></div>
            <div className="ad-table-w">
              <table className="ad-table">
                <thead><tr><th>Người dùng</th><th>Gói Plus (tài khoản)</th><th>Ngày tham gia</th><th /></tr></thead>
                <tbody>
                  {!users && <tr><td colSpan={4}><span className="ad-skel wide" /></td></tr>}
                  {userRows.map(u => (
                    <tr key={u.id}>
                      <td><div className="ad-user"><Face id={u.id} name={u.name || u.email || "?"} size={32} /><span><b>{u.name || "(chưa có tên)"}{u.id === user.id ? " · bạn" : ""}</b><small>{u.email}</small></span></div></td>
                      <td><PlanBadge sub={data?.plans?.[billingWorkspaceId("user", u.id)]} /></td>
                      <td>{u.createdAt ? formatDate(u.createdAt.slice(0, 10)) : "—"}</td>
                      <td className="ad-act"><button className="ad-btn ghost" onClick={() => setEditing({ bid: billingWorkspaceId("user", u.id), kind: "user", id: u.id, name: u.email || u.name || u.id, ownerName: u.name || "", memberCount: 1 })}>Cấp gói</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "metrics" && <MetricsAdmin groups={data?.groups} plans={data?.plans} users={users || []} />}

        {tab === "nudges" && <NudgeAdmin />}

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
            <p>Thanh toán chỉ mở khi Study Engine / Requirement Checker chạy được với tài liệu thật và đã đo chi phí. Hiện tại admin cấp gói bằng tay trong tab “Nhóm & gói”, mỗi lần đều được ghi vào Nhật ký.</p>
          </div>
        )}
      </main>

      {editing && (
        <PlanSheet group={editing} sub={data?.plans?.[editing.bid]} onClose={() => setEditing(null)}
          onSave={async (plan, detail, extra) => {
            try { await backend.adminSetGroupPlan(user, editing, plan, detail, extra); notify(editing.kind === "user" ? "Đã cập nhật gói của tài khoản" : "Đã cập nhật gói của nhóm", "success"); await load(); }
            catch (e) { notify(e?.message || "Không cập nhật được.", "error"); throw e; }
          }} />
      )}
    </div>
  );
}
