// ONTA Admin V4.0 – giai đoạn 3: Quản lý tài khoản (trạng thái + hồ sơ 360° 8 tab), Giữ chân & rời bỏ, tìm kiếm toàn cục.
// Admin chỉ thấy dữ liệu vận hành (sự kiện, phiên, nhóm, gói, ticket, nhật ký) – KHÔNG mở nội dung bài, tài liệu của nhóm.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { formatDateTime } from "../lib/date.js";
import { effectivePlan, tierOf } from "../lib/plans.js";
import { timelineOf, eventLabel, subjectsOf } from "../lib/journey.js";
import { AREAS, DEVICE, liveSummary, STATE_LABEL, dur } from "../lib/live.js";
import { can } from "../lib/adminRoles.js";
import { userStatuses, USER_STATUS, cohortRetention, userHealth, workspaceStatus, searchAll, REGISTRY_BIZ } from "../lib/adminInsights.js";

const DAY = 86400000;
const KIND = { project: "Education", work: "Work", family: "Family" };
const FB_TYPE = { bug: "Báo lỗi", idea: "Góp ý", payment: "Thanh toán", account: "Tài khoản", other: "Khác" };
const ST_CLS = { active: "ok", new: "info", not_activated: "warn", inactive: "info", internal: "info", disabled: "bad" };
const TABS360 = [["info", "Thông tin tài khoản"], ["security", "Bảo mật"], ["sessions", "Phiên đăng nhập"], ["journey", "Hành trình"], ["history", "Lịch sử hoạt động"], ["workspaces", "Workspace"], ["support", "Hỗ trợ"], ["log", "Nhật ký can thiệp"]];
const pctS = v => (v == null ? "—" : `${String(v).replace(".", ",")}%`);

// ===================== 2.1 Quản lý tài khoản =====================
export function UsersCenter({ users, groups, plans, events, biz, presence, feedback, logs, internal, me, initial = "", initialFilter = "all", analytics, onSaveAnalytics, reloadLogs }) {
  const { backend, notify, adminRole, adminGrants } = useApp();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState(initialFilter);
  const [auth, setAuth] = useState(null);
  const [authErr, setAuthErr] = useState("");
  const [sel, setSelRaw] = useState(initial || null);
  const [tab, setTab] = useState("info");
  const masked = adminRole === "analyst";
  const canAct = can(adminRole, "disable", adminGrants);
  const canClassify = ["super", "ops"].includes(adminRole);
  const loadAuth = () => backend.adminUserAction?.("list").then(r => setAuth(Object.fromEntries((r.users || []).map(u => [u.uid, u]))), e => setAuthErr(e.message));
  useEffect(() => { loadAuth(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setSel = id => { setSelRaw(id); setTab("info"); if (id) { const t = users.find(x => x.id === id); backend.adminLog?.(me, "view_profile", { id, label: t?.email || id }, "Mở hồ sơ người dùng 360°").then(() => reloadLogs?.(), () => {}); } };
  useEffect(() => { if (initial && initial !== sel) setSel(initial); }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps
  const st = useMemo(() => userStatuses({ users, journey: events, biz, internal, auth, now: Date.now() }), [users, events, biz, internal, auth]);
  const counts = useMemo(() => { const m = {}; Object.values(st).forEach(x => { m[x.status] = (m[x.status] || 0) + 1; }); return m; }, [st]);
  const nm = x => (masked ? `User #${x.id.slice(0, 5)}` : x.name || "(chưa có tên)");
  const em = x => (masked ? "ẩn với Analyst" : x.email);
  const groupsOf = id => groups.filter(g => (g.memberIds || []).includes(id));
  // Gói cao nhất của người dùng: gói các nhóm họ tham gia + Plus cá nhân (billing/user_<uid>)
  const bestPlan = id => [...groupsOf(id).map(g => effectivePlan(plans[g.bid]).tier), effectivePlan(plans[`user_${id}`]).tier].sort((a, b) => tierOf(b).rank - tierOf(a).rank)[0] || "free";
  // Lần mở ONTA gần nhất: mọi sự kiện của người đó, kể cả chỉ xem trang (phiên được gắn tài khoản qua sự kiện "identify")
  const seen = useMemo(() => { const m = {}; for (const [k, list] of subjectsOf(events)) if (!k.startsWith("s:") && list.length) m[k] = { at: list[list.length - 1].at, n: list.length }; return m; }, [events]);
  const errs7 = useMemo(() => { const m = {}; events.filter(e => e.uid && /error|fail/.test(e.e) && Date.parse(e.at) > Date.now() - 7 * DAY).forEach(e => { m[e.uid] = (m[e.uid] || 0) + 1; }); return m; }, [events]);
  const k = q.trim().toLowerCase();
  const rows = users.filter(u => (filter === "all" || st[u.id]?.status === filter) && (!k || (masked ? u.id : `${u.name || ""} ${u.email || ""} ${u.id}`).toLowerCase().includes(k)))
    .sort((a, b) => (st[b.id]?.lastActive || b.createdAt || "").localeCompare(st[a.id]?.lastActive || a.createdAt || ""));
  const act = async (action, u) => {
    const label = { disable: "Vô hiệu hoá", enable: "Mở lại", revoke: "Thu hồi mọi phiên đăng nhập của" }[action];
    if (!window.confirm(`${label} tài khoản ${u.email}?`)) return;
    try { await backend.adminUserAction(action, u.id); notify("Đã thực hiện và ghi vào nhật ký", "success"); loadAuth(); reloadLogs?.(); } catch (e) { notify(e.message, "error"); reloadLogs?.(); }
  };
  const toggleInternal = async u => {
    const list = new Set(analytics.internalUsers || []);
    list.has(u.id) ? list.delete(u.id) : list.add(u.id);
    try { await onSaveAnalytics({ internalUsers: [...list] }); await backend.adminLog?.(me, "classify", { id: u.id, label: u.email }, list.has(u.id) ? "Đánh dấu nội bộ / thử nghiệm" : "Bỏ đánh dấu nội bộ"); reloadLogs?.(); notify("Đã lưu phân loại – dữ liệu gốc giữ nguyên", "success"); } catch (e) { notify(e.message, "error"); }
  };
  const u = sel && users.find(x => x.id === sel);
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>Quản lý tài khoản</h1><p>{users.length} tài khoản trong tập đang xem · bấm một dòng để mở hồ sơ 360° (mỗi lần mở được ghi Audit Log).</p></div></div>
      {authErr && <div className="ad-error">Chưa lấy được trạng thái tài khoản từ máy chủ: {authErr}</div>}
      <div className="ad-tools">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={masked ? "Tìm theo UID…" : "Tìm theo tên, email hoặc UID…"} />
        <div className="ad-seg v4-wrap">{[["all", `Tất cả (${users.length})`], ...Object.entries(USER_STATUS).map(([k2, t]) => [k2, `${t} (${counts[k2] || 0})`])].map(([id, t]) => <button key={id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{t}</button>)}</div>
      </div>
      <div className="ad-table-w">
        <table className="ad-table">
          <thead><tr><th>Tài khoản</th><th>Trạng thái</th><th>Đăng ký</th><th>Lần mở ONTA gần nhất</th><th>Thao tác có ý nghĩa gần nhất</th><th>Nhóm</th><th>Gói</th><th>Lỗi 7 ngày</th></tr></thead>
          <tbody>
            {rows.map(x => (
              <tr key={x.id} className="cc-click" onClick={() => setSel(x.id)}>
                <td><b>{nm(x)}</b><small className="cc-sub">{em(x)}<br /><code>{x.id}</code></small></td>
                <td><span className={`cc-sev ${ST_CLS[st[x.id]?.status] || "info"}`}>{USER_STATUS[st[x.id]?.status] || "—"}</span></td>
                <td>{x.createdAt ? formatDateTime(x.createdAt) : "—"}</td>
                <td>{seen[x.id] ? <>{formatDateTime(seen[x.id].at)}<small className="cc-sub">{seen[x.id].n} sự kiện được ghi</small></> : <span className="v4-na" title="ONTA chưa ghi lần mở nào của người này (đăng ký trước khi có ghi hành trình, hoặc chưa quay lại)">Chưa ghi nhận</span>}</td>
                <td>{st[x.id]?.lastActive ? formatDateTime(st[x.id].lastActive) : "—"}</td>
                <td>{groupsOf(x.id).length}</td>
                <td>{tierOf(bestPlan(x.id)).name}</td>
                <td className={errs7[x.id] ? "cc-err" : ""}>{errs7[x.id] || 0}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="ad-empty">{users.length ? "Không có tài khoản khớp bộ lọc." : "Chưa có tài khoản trong tập dữ liệu này."}</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="v4-foot">Trạng thái: Mới = đăng ký &lt; 7 ngày, chưa tạo / tham gia nhóm · Chưa kích hoạt = đủ 7 ngày mà chưa tạo / tham gia nhóm · Đang hoạt động = có hoạt động hợp lệ trong 30 ngày · Không hoạt động = không có hoạt động hợp lệ 30 ngày.</p>
      {u && (
        <div className="cc-drawer-bg" onClick={() => setSelRaw(null)}>
          <aside className="cc-drawer v4-360" onClick={e => e.stopPropagation()}>
            <div className="cc-drawer-h"><div><h2>{nm(u)}</h2><small>{em(u)} · <code>{u.id}</code> · <span className={`cc-sev ${ST_CLS[st[u.id]?.status]}`}>{USER_STATUS[st[u.id]?.status]}</span></small></div><button className="ad-btn ghost" onClick={() => setSelRaw(null)}>Đóng</button></div>
            <div className="v4-tabs">{TABS360.map(([id, t]) => <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{t}</button>)}</div>
            <Profile360 tab={tab} u={u} st={st[u.id]} auth={auth?.[u.id]} events={events} biz={biz} presence={presence} feedback={feedback} logs={logs} groups={groupsOf(u.id)} plans={plans} masked={masked} />
            <div className="cc-actions">
              {u.id !== me.id && canAct && (auth?.[u.id]?.disabled ? <button className="ad-btn primary" onClick={() => act("enable", u)}>Mở lại tài khoản</button> : <button className="ad-btn danger" onClick={() => act("disable", u)}>Vô hiệu hoá tài khoản</button>)}
              {u.id !== me.id && canAct && <button className="ad-btn ghost" onClick={() => act("revoke", u)}>Thu hồi mọi phiên đăng nhập</button>}
              {canClassify && <button className="ad-btn ghost" onClick={() => toggleInternal(u)}>{(analytics.internalUsers || []).includes(u.id) ? "Bỏ đánh dấu nội bộ / test" : "Đánh dấu nội bộ / test"}</button>}
            </div>
            <p className="cc-note">Thao tác chạy trên máy chủ, kiểm tra vai trò và ghi Audit Log. {canAct ? "" : "Vai trò của bạn không được vô hiệu hoá / thu hồi phiên."}</p>
          </aside>
        </div>
      )}
    </div>
  );
}

function Row({ k, v, cls }) { return <p className="cc-row"><span>{k}</span><b className={cls || ""}>{v || "—"}</b></p>; }

function Profile360({ tab, u, st, auth, events, biz, presence, feedback, logs, groups, plans, masked }) {
  const tl = timelineOf(events, u.id);
  const now = Date.now();
  if (tab === "info") return (
    <div className="cc-360">
      <Row k="Tên" v={masked ? "ẩn với Analyst" : u.name} /><Row k="Email" v={masked ? "ẩn với Analyst" : u.email} /><Row k="UID" v={<code>{u.id}</code>} />
      <Row k="Đăng ký" v={u.createdAt && formatDateTime(u.createdAt)} /><Row k="Trạng thái" v={USER_STATUS[st?.status]} />
      <Row k="Tham gia / tạo nhóm đầu tiên" v={st?.firstGroup && formatDateTime(st.firstGroup)} />
      <Row k="Hoạt động hợp lệ gần nhất" v={st?.lastActive && formatDateTime(st.lastActive)} />
      <Row k="Số nhóm / workspace" v={String(groups.length)} />
    </div>
  );
  if (tab === "security") {
    const sids = new Set(tl.map(e => e.sid));
    const fails = events.filter(e => (e.uid === u.id || sids.has(e.sid)) && /^(login|signup)_fail$/.test(e.e));
    return (
      <div className="cc-360">
        <Row k="Tình trạng tài khoản" v={auth ? (auth.disabled ? "Đã vô hiệu hoá" : "Đang mở") : "Chưa lấy được từ máy chủ"} cls={auth?.disabled ? "cc-err" : ""} />
        <Row k="Phương thức đăng nhập" v={auth?.provider === "google.com" ? "Google" : auth?.provider === "password" ? "Email + mật khẩu" : auth?.provider} />
        <Row k="Email đã xác minh" v={auth ? (auth.verified ? "Có" : "Chưa") : ""} />
        <Row k="Đăng nhập gần nhất (Firebase Auth)" v={auth?.lastSignIn && new Date(auth.lastSignIn).toLocaleString("vi-VN")} />
        <h4>Đăng nhập / đăng ký thất bại ({fails.length})</h4>
        {fails.slice(-15).reverse().map((e, i) => <p key={i} className="cc-row"><span><code>{e.err || "?"}</code></span><b>{formatDateTime(e.at)}</b></p>)}
        {!fails.length && <p className="cc-note">Không có lần thất bại được ghi.</p>}
      </div>
    );
  }
  if (tab === "sessions") {
    const live = liveSummary(presence.filter(p => p.uid === u.id), now).rows;
    const bySid = {};
    tl.forEach(e => { const s = (bySid[e.sid] ||= { sid: e.sid, from: e.at, to: e.at, n: 0, dev: e.dev, src: e.src }); s.n++; if (e.at > s.to) s.to = e.at; });
    const past = Object.values(bySid).sort((a, b) => b.to.localeCompare(a.to)).slice(0, 15);
    return (
      <>
        <h4>Phiên 6 giờ gần nhất (Live)</h4>
        {live.map(r => <p key={r.sid} className="cc-row"><span><code>{r.sid.slice(0, 8)}</code> · {AREAS[r.area]} · <code>{r.page}</code> · {DEVICE[r.dev] || ""} {r.br || ""}</span><b>{STATE_LABEL[r.status]} · {dur(r.durMs)}</b></p>)}
        {!live.length && <p className="cc-note">Không có phiên nào trong 6 giờ qua.</p>}
        <h4>Lịch sử phiên (theo sự kiện trình duyệt)</h4>
        {past.map(s => <p key={s.sid} className="cc-row"><span><code>{String(s.sid).slice(0, 8)}</code> · {DEVICE[s.dev] || "—"} · nguồn {s.src || "—"} · {s.n} sự kiện</span><b>{formatDateTime(s.from)} → {formatDateTime(s.to)}</b></p>)}
        {!past.length && <p className="cc-note">Chưa có phiên được ghi.</p>}
      </>
    );
  }
  if (tab === "journey") return (
    <>
      <ol className="cc-tl">{tl.slice(-40).reverse().map((e, i) => <li key={i} className={/error|fail/.test(e.e) ? "bad" : ""}><time>{formatDateTime(e.at)}</time>{eventLabel(e)}</li>)}</ol>
      {!tl.length && <p className="cc-note">Chưa có hành trình được ghi.</p>}
    </>
  );
  if (tab === "history") {
    const mine = biz.filter(e => e.userId === u.id).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    return (
      <>
        {mine.slice(0, 50).map(e => <p key={e.eventId} className="cc-row"><span>{REGISTRY_BIZ[e.eventName] || e.eventName}<small className="cc-sub"><code>{e.eventId}</code> · {e.source === "backfill" ? "dựng từ lịch sử" : "ghi nhận mới"}</small></span><b>{formatDateTime(e.occurredAt)}</b></p>)}
        {!mine.length && <p className="cc-note">Chưa có sự kiện nghiệp vụ (giao việc, bàn giao, duyệt…) của người này.</p>}
      </>
    );
  }
  if (tab === "workspaces") return (
    <>
      {groups.map(g => <p key={g.bid} className="cc-row"><span>{masked ? g.bid : g.name} <small className="cc-sub">{KIND[g.kind] || g.kind} · {g.memberCount} thành viên</small></span><b>{tierOf(effectivePlan(plans[g.bid]).tier).name}</b></p>)}
      {!groups.length && <p className="cc-note">Chưa tham gia nhóm nào.</p>}
      <p className="cc-note">Admin chỉ thấy tên nhóm, số thành viên và gói – không mở nội dung bên trong.</p>
    </>
  );
  if (tab === "support") {
    const mine = feedback.filter(f => f.uid === u.id);
    return (
      <>
        {mine.map(f => <div key={f.id} className="v4-ticket"><p className="cc-row"><span><b>{FB_TYPE[f.type] || f.type}</b> · {f.status === "open" ? "Đang mở" : f.status === "done" ? "Đã xử lý" : f.status}{f.assignee ? ` · phụ trách: ${f.assignee}` : ""}</span><b>{formatDateTime(f.at)}</b></p>{!masked && <p className="cc-note">{f.text}</p>}</div>)}
        {!mine.length && <p className="cc-note">Người này chưa gửi góp ý / báo lỗi.</p>}
      </>
    );
  }
  const mine = (logs || []).filter(l => l.targetId === u.id);
  return (
    <>
      {mine.map(l => <p key={l.id} className="cc-row"><span><code>{l.action}</code> · {l.detail}</span><b>{l.adminEmail} · {formatDateTime(l.at)}</b></p>)}
      {!mine.length && <p className="cc-note">Chưa có thao tác admin nào trên tài khoản này.</p>}
    </>
  );
}

// ===================== 3.4 Giữ chân & rời bỏ =====================
export function RetentionSection({ users, journey, biz, groups, groupEvents, go, masked }) {
  const now = Date.now();
  const coh = useMemo(() => cohortRetention({ users, journey, biz, weeks: 8, now }), [users, journey, biz]); // eslint-disable-line react-hooks/exhaustive-deps
  const uh = useMemo(() => userHealth({ users, journey, biz, now }), [users, journey, biz]); // eslint-disable-line react-hooks/exhaustive-deps
  const ws = useMemo(() => workspaceStatus({ groups, biz, groupEvents, now }), [groups, biz, groupEvents]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = x => (masked ? `User #${x.id.slice(0, 5)}` : x.name || x.email || x.id);
  const list = (title, arr, note) => (
    <section className="cc-card"><h3>{title} ({arr.length})</h3><p className="cc-note">{note}</p>
      {arr.slice(0, 30).map(x => <p key={x.id} className="cc-row"><button className="cc-link" onClick={() => go("users", { u: x.id })}>{name(x)}</button><b>Đăng ký {x.createdAt ? formatDateTime(x.createdAt) : "—"}</b></p>)}
      {!arr.length && <p className="cc-ok">Không có.</p>}
    </section>
  );
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>Giữ chân & rời bỏ</h1><p>Cohort theo tuần đăng ký, người chưa kích hoạt / ngừng dùng, và churn workspace – theo dõi riêng với churn người dùng.</p></div></div>
      <section className="cc-card"><h3>Giữ chân theo nhóm đăng ký</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Nhóm đăng ký</th><th>Số người</th><th>D1</th><th>D7</th><th>D30</th></tr></thead>
          <tbody>{coh.map(c => <tr key={c.week}><td>{c.week}</td><td>{c.size}</td>{[["d1", "d1n"], ["d7", "d7n"], ["d30", "d30n"]].map(([v, n]) => <td key={v}>{c[v] == null ? <span className="v4-na">{c.size ? "Chưa đủ thời gian" : "—"}</span> : `${pctS(c[v])} (${c[n]} người)`}</td>)}</tr>)}</tbody></table></div>
        <p className="v4-foot">D1 = có hoạt động hợp lệ trong ngày thứ 1 sau đăng ký · D7 = ngày 7–13 · D30 = ngày 30–36. Chỉ tính người đã đủ thời gian quan sát; chưa đủ thì ghi “Chưa đủ thời gian”, không ghi 0%.</p>
      </section>
      <div className="cc-grid3">
        {list("Chưa kích hoạt", uh.notActivated, "Đủ 7 ngày từ khi đăng ký nhưng chưa tạo / tham gia nhóm.")}
        {list("Không hoạt động 30 ngày", uh.inactive30, "Tài khoản ≥ 30 ngày tuổi, không có hoạt động hợp lệ trong 30 ngày.")}
        {list("Quay lại", uh.returned, "Hoạt động lại sau ≥ 14 ngày gián đoạn, trong 30 ngày qua.")}
      </div>
      <section className="cc-card"><h3>Churn workspace</h3>
        <div className="v4-stats">{ws.map(w => <div key={w.k} className="v4-stat"><small>{w.label}</small><b>{w.n}</b><span>{w.def}</span></div>)}</div>
        {["stopped", "low"].map(k => { const w = ws.find(x => x.k === k); return w.list.length ? <div key={k} className="v4-pages"><b>{w.label}</b>{w.list.slice(0, 20).map(g => <p key={g.bid} className="cc-row"><span>{masked ? g.bid : g.name || "(chưa đặt tên)"} <small className="cc-sub">{KIND[g.kind] || g.kind} · {g.memberCount} thành viên</small></span><b>{g.ownerName && !masked ? g.ownerName : ""}</b></p>)}</div> : null; })}
        <p className="v4-foot">Một thành viên ngừng đăng nhập không có nghĩa cả nhóm bỏ ONTA – workspace “ngừng” khi cả nhóm không có sự kiện nghiệp vụ hơn 30 ngày.</p>
      </section>
    </div>
  );
}

// ===================== Tìm kiếm toàn cục =====================
export function GlobalSearch({ sources, go }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const res = useMemo(() => searchAll(q, sources), [q, sources]);
  return (
    <div className="v4-search" onBlur={() => setTimeout(() => setOpen(false), 150)}>
      <input value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder="Tìm UID, email, workspace, mã đơn, event ID, phiên…" aria-label="Tìm kiếm toàn cục" />
      {open && q.trim().length >= 2 && (
        <div className="v4-search-r">
          {res.map((r, i) => <button key={i} onMouseDown={e => e.preventDefault()} onClick={() => { go(r.tab, r.u ? { u: r.u } : {}); setOpen(false); setQ(""); }}><small>{r.kind}</small><b>{r.title}</b><span>{r.sub}</span></button>)}
          {!res.length && <p>Không tìm thấy.</p>}
        </div>
      )}
    </div>
  );
}
