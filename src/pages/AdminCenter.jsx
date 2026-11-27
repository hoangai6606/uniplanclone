// ONTA Admin Control Center – các mục phân tích & vận hành. Chỉ dùng dữ liệu thật đã ghi (Firestore "journey", "events",
// người dùng, nhóm, thanh toán, góp ý). Chưa đủ dữ liệu thì nói rõ, KHÔNG hiển thị số minh hoạ.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { formatDateTime } from "../lib/date.js";
import { downloadFile } from "../lib/utils.js";
import { effectivePlan, tierOf, OWNER_UIDS } from "../lib/plans.js";
import { FUNNELS, funnel, worstStep, overview, dailySeries, weeklyRetention, alerts, behavior, timelineOf, eventLabel, subjectsOf } from "../lib/journey.js";
import { FEEDBACK_TYPES } from "../components/Feedback.jsx";
import { can } from "../lib/adminRoles.js";

const vnd = n => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
const hrs = h => (h == null ? "—" : h < 1 ? `${Math.max(1, Math.round(h * 60))} phút` : h < 48 ? `${Math.round(h)} giờ` : `${(h / 24).toFixed(1)} ngày`);
const DAY = 86400000;

export function Period({ days, setDays }) {
  return <div className="ad-seg">{[[7, "7 ngày"], [30, "30 ngày"], [90, "90 ngày"]].map(([d, t]) => <button key={d} className={days === d ? "on" : ""} onClick={() => setDays(d)}>{t}</button>)}</div>;
}
function NoData({ children }) { return <div className="cc-nodata">{children}</div>; }

/** Biểu đồ đường / cột đơn giản (SVG), có nhãn trục và giá trị khi rê chuột. */
export function Chart({ data, keys, height = 180, type = "line", unit = "" }) {
  const W = 640, Hh = height, pad = 28;
  const max = Math.max(1, ...data.flatMap(d => keys.map(k => d[k.key] ?? 0)));
  const x = i => pad + (i * (W - pad * 2)) / Math.max(1, data.length - 1);
  const y = v => Hh - pad - ((v ?? 0) / max) * (Hh - pad * 2);
  const step = Math.max(1, Math.ceil(data.length / 8));
  return (
    <div className="cc-chart">
      <svg viewBox={`0 0 ${W} ${Hh}`} role="img" aria-label={keys.map(k => k.label).join(", ")}>
        {[0, 0.5, 1].map(f => <g key={f}><line x1={pad} x2={W - pad} y1={y(max * f)} y2={y(max * f)} className="cc-grid" /><text x={4} y={y(max * f) + 4} className="cc-axis">{Math.round(max * f)}{unit}</text></g>)}
        {type === "bar" ? data.map((d, i) => keys.map((k, j) => { const bw = Math.max(3, ((W - pad * 2) / data.length) / (keys.length + 0.6)); const bx = pad + i * ((W - pad * 2) / data.length) + j * bw; return <rect key={`${i}${k.key}`} x={bx} y={y(d[k.key])} width={bw - 1} height={Hh - pad - y(d[k.key])} fill={k.color}><title>{`${d.day || d.week}: ${k.label} ${d[k.key] ?? "—"}${unit}`}</title></rect>; }))
          : keys.map(k => <g key={k.key}><polyline fill="none" stroke={k.color} strokeWidth="2.5" points={data.map((d, i) => (d[k.key] == null ? null : `${x(i)},${y(d[k.key])}`)).filter(Boolean).join(" ")} />{data.map((d, i) => d[k.key] == null ? null : <circle key={i} cx={x(i)} cy={y(d[k.key])} r="3" fill={k.color}><title>{`${d.day || d.week}: ${k.label} ${d[k.key] ?? "—"}${unit}`}</title></circle>)}</g>)}
        {data.map((d, i) => (i === data.length - 1 || (i % step === 0 && data.length - 1 - i >= Math.ceil(step / 2)) ? <text key={i} x={type === "bar" ? pad + i * ((W - pad * 2) / data.length) : x(i)} y={Hh - 8} className="cc-axis">{d.day || d.week}</text> : null))}
      </svg>
      <div className="cc-legend">{keys.map(k => <span key={k.key}><i style={{ background: k.color }} />{k.label}</span>)}</div>
    </div>
  );
}

// ===================== 01. Tổng quan =====================
export function OverviewSection({ events, users, extra, days, setDays, since, embedded = false }) {
  const now = Date.now();
  const o = useMemo(() => overview(events, users, days, now, extra), [events, users, days, extra]); // eslint-disable-line react-hooks/exhaustive-deps
  const series = useMemo(() => dailySeries(events, users, Math.min(days, 30), now), [events, users, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const ret = useMemo(() => weeklyRetention(events, 6, now), [events]); // eslint-disable-line react-hooks/exhaustive-deps
  const al = useMemo(() => alerts(events, users, now), [events, users]); // eslint-disable-line react-hooks/exhaustive-deps
  const fmt = k => (k.value == null ? "—" : k.money ? vnd(k.value) : `${k.value.toLocaleString("vi-VN")}${k.unit || ""}`);
  return (
    <>
      {embedded ? <p className="cc-note">Các chỉ số dưới đây tính từ sự kiện trình duyệt (journey){since ? `, bắt đầu đo từ ${formatDateTime(since)}` : ""}. DAU tính theo 24 giờ gần nhất; MRR tính theo tháng – không theo bộ lọc {days} ngày.</p>
        : <div className="cc-h"><div><h1>Tổng quan ONTA</h1><p>Tình hình hoạt động nền tảng · dữ liệu thật{since ? ` · bắt đầu đo từ ${formatDateTime(since)}` : ""}</p></div><Period days={days} setDays={setDays} /></div>}
      <div className="cc-kpis">
        {o.kpis.map(k => {
          const better = k.change == null || k.change === 0 ? "" : (k.change > 0) === (k.good === "up") ? "up" : "down";
          return (
            <div key={k.k} className="cc-kpi" title={k.def}>
              <small>{k.label}</small><b>{fmt(k)}</b>
              <span className={better}>{k.change == null ? "kỳ trước chưa có dữ liệu" : `${k.change > 0 ? "+" : ""}${k.change}${k.pts ? " điểm" : "%"} so với kỳ trước`}</span>
              <em>{k.def}</em>
            </div>
          );
        })}
      </div>
      <div className="cc-grid3">
        <section className="cc-card"><h3>Xu hướng DAU</h3>{series.some(d => d.dau) ? <Chart data={series} keys={[{ key: "dau", label: "Người hoạt động", color: "#2563eb" }]} /> : <NoData>Chưa có người dùng hoạt động trong kỳ.</NoData>}</section>
        <section className="cc-card"><h3>Chất lượng kích hoạt</h3>{series.some(d => d.signups) ? <Chart type="bar" data={series} keys={[{ key: "signups", label: "Đăng ký mới", color: "#94a3b8" }, { key: "activated", label: "Đã tạo / tham gia nhóm", color: "#0f8a6a" }]} /> : <NoData>Chưa có tài khoản mới trong kỳ.</NoData>}</section>
        <section className="cc-card"><h3>Giữ chân theo tuần</h3>{ret.some(r => r.base) ? <Chart data={ret} keys={[{ key: "rate", label: "% quay lại tuần sau", color: "#7c3aed" }]} unit="%" /> : <NoData>Cần ít nhất 2 tuần dữ liệu để tính giữ chân.</NoData>}</section>
      </div>
      <section className="cc-card cc-alerts">
        <h3>Cảnh báo cần kiểm tra</h3>
        {al.length ? al.map((a, i) => <p key={i} className={`cc-al ${a.level}`}>{a.text}</p>) : <p className="cc-ok">Không có dấu hiệu bất thường trong dữ liệu hiện có.</p>}
        <small>Cảnh báo là dấu hiệu cần điều tra, chưa phải kết luận.</small>
      </section>
    </>
  );
}

// ===================== 02. Hành trình người dùng =====================
export function JourneySection({ events, users, days, setDays }) {
  const [fid, setFid] = useState("signup");
  const [win, setWin] = useState(24);
  const [open, setOpen] = useState(null);
  const now = Date.now();
  const ev = useMemo(() => events.filter(e => Date.parse(e.at) >= now - days * DAY), [events, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const def = FUNNELS[fid];
  const st = useMemo(() => funnel(ev, def, win), [ev, def, win]);
  const worst = worstStep(st);
  const max = Math.max(1, st[0]?.reached || 0);
  const emailOf = key => users.find(u => u.id === key)?.email || (key.startsWith("s:") ? "Khách chưa đăng nhập" : key);
  return (
    <>
      <div className="cc-h"><div><h1>Hành trình người dùng</h1><p>Người dùng đã đi tới đâu trước khi dừng lại.</p></div><Period days={days} setDays={setDays} /></div>
      <div className="ad-tools">
        <div className="ad-seg">{Object.entries(FUNNELS).map(([id, f]) => <button key={id} className={fid === id ? "on" : ""} onClick={() => { setFid(id); setOpen(null); }}>{f.name}</button>)}</div>
        <div className="ad-seg">{[[24, "Trong 24 giờ"], [168, "Trong 7 ngày"]].map(([w, t]) => <button key={w} className={win === w ? "on" : ""} onClick={() => setWin(w)}>{t}</button>)}</div>
      </div>
      {def.note && <p className="cc-note">{def.note}</p>}
      <section className="cc-card">
        <h3>Phễu: {def.name}</h3>
        {!st[0].reached ? <NoData>Chưa có ai bắt đầu hành trình này trong {days} ngày.</NoData> : st.map((s, i) => (
          <div key={s.label} className={`cc-step ${worst?.i === i ? "hot" : ""}`}>
            <div className="cc-step-h"><b>{i + 1}. {s.label}</b><span>{s.reached}</span></div>
            <div className="cc-bar"><i style={{ width: `${(s.reached / max) * 100}%` }} /></div>
            <div className="cc-step-m">
              {s.rate != null && <span>{s.rate}% từ bước trước</span>}
              {s.medianH != null && <span>thời gian trung vị {hrs(s.medianH)}</span>}
              {i < st.length - 1 && s.dropped > 0 && <button className="cc-link" onClick={() => setOpen(open === i ? null : i)}>{s.dropped} người dừng ở đây{s.later ? ` (${s.later} quay lại hoàn thành sau)` : ""} ›</button>}
              {s.errors > 0 && <span className="cc-err">{s.errors} lỗi: {Object.entries(s.errCodes).map(([c, n]) => `${c} ×${n}`).join(", ")}</span>}
            </div>
            {open === i && (
              <div className="cc-sessions">
                {s.stopped.slice(0, 12).map(k => (
                  <details key={k}><summary>{emailOf(k)} · {timelineOf(ev, k).length} sự kiện · dừng sau “{s.label}”</summary>
                    <ol>{timelineOf(ev, k).slice(-15).map((e, j) => <li key={j} className={/error|fail/.test(e.e) ? "bad" : ""}><time>{formatDateTime(e.at)}</time>{eventLabel(e)}{e.dev ? ` · ${e.dev === "m" ? "điện thoại" : "máy tính"}` : ""}</li>)}</ol>
                  </details>
                ))}
                {s.stopped.length > 12 && <small>Còn {s.stopped.length - 12} người khác.</small>}
              </div>
            )}
          </div>
        ))}
        {worst && <p className="cc-warn">Điểm bỏ dở lớn nhất: <b>{worst.lost}%</b> người dừng giữa “{st[worst.i].label}” và “{worst.next}”.</p>}
        <p className="cc-note">Không hoàn thành một bước chưa chắc là đã bỏ ONTA: người hoàn thành muộn hơn khung đo được ghi là “quay lại hoàn thành sau”. Bấm số người dừng để xem dòng thời gian từng người.</p>
      </section>
    </>
  );
}

// ===================== 03. Phân tích hành vi =====================
export function BehaviorSection({ events, groupEvents, days, setDays }) {
  const now = Date.now();
  const ev = useMemo(() => events.filter(e => Date.parse(e.at) >= now - days * DAY), [events, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const b = useMemo(() => behavior(ev), [ev]);
  const src = useMemo(() => { const m = {}; ev.filter(e => e.e === "visit").forEach(e => { m[e.src || "direct"] = (m[e.src || "direct"] || 0) + 1; }); return Object.entries(m).sort((a, c) => c[1] - a[1]); }, [ev]);
  const dev = useMemo(() => { const m = { m: 0, d: 0 }; ev.filter(e => e.e === "visit").forEach(e => { m[e.dev === "m" ? "m" : "d"]++; }); return m; }, [ev]);
  const feats = useMemo(() => { const m = {}; (groupEvents || []).filter(e => Date.parse(e.at) >= now - days * DAY).forEach(e => { m[e.type] = (m[e.type] || 0) + 1; }); return Object.entries(m).sort((a, c) => c[1] - a[1]); }, [groupEvents, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const FEAT = { task_opened: "Mở nhiệm vụ", task_assigned: "Giao việc", handoff: "Nộp bài", approved: "Duyệt đạt", changes_requested: "Yêu cầu sửa", group_created: "Tạo nhóm", member_joined: "Tham gia nhóm", rescue_opened: "Mở hồ sơ Rescue", rescue_supported: "Hỗ trợ Rescue", handover_accepted: "Nhận bàn giao", rescue_resolved: "Cứu thành công", late_handled: "Xử lý trễ", active: "Hoạt động trong nhóm" };
  return (
    <>
      <div className="cc-h"><div><h1>Truy cập &amp; nguồn</h1><p>{b.sessions} phiên truy cập trong {days} ngày.</p></div><Period days={days} setDays={setDays} /></div>
      <div className="cc-grid2">
        <section className="cc-card"><h3>Nguồn truy cập</h3>{src.length ? src.map(([s, n]) => <p key={s} className="cc-row"><span>{s}</span><b>{n}</b></p>) : <NoData>Chưa có lượt truy cập.</NoData>}<p className="cc-note">Thiết bị: {dev.d} máy tính · {dev.m} điện thoại</p></section>
        <section className="cc-card"><h3>Nút được bấm nhiều nhất</h3>{b.clicks.length ? b.clicks.map(c => <p key={c.key} className="cc-row"><span>{c.key}</span><b>{c.n}</b></p>) : <NoData>Chưa có lượt bấm được ghi.</NoData>}</section>
      </div>
      <section className="cc-card">
        <h3>Trang được xem</h3>
        {b.pages.length ? <table className="ad-table"><thead><tr><th>Trang</th><th>Lượt xem</th><th>Thời gian trên trang (trung vị)</th><th>Rời web tại trang này</th></tr></thead><tbody>{b.pages.map(p => <tr key={p.path}><td><code>{p.path}</code></td><td>{p.views}</td><td>{p.medianSec == null ? "—" : p.medianSec < 60 ? `${Math.round(p.medianSec)} giây` : `${(p.medianSec / 60).toFixed(1)} phút`}</td><td>{p.exits}</td></tr>)}</tbody></table> : <NoData>Chưa có lượt xem trang.</NoData>}
      </section>
      <div className="cc-grid2">
        <section className="cc-card"><h3>Mức dùng tính năng (trong nhóm)</h3>{feats.length ? feats.map(([t, n]) => <p key={t} className="cc-row"><span>{FEAT[t] || t}</span><b>{n}</b></p>) : <NoData>Chưa có thao tác trong nhóm.</NoData>}</section>
        <section className="cc-card"><h3>Lỗi và bỏ dở</h3><p className="cc-row"><span>Phiên gặp lỗi</span><b>{b.errSessions}</b></p><p className="cc-row"><span>…trong đó không hoàn thành việc gì</span><b>{b.errNoDone}</b></p><p className="cc-note">Phiên có lỗi mà không hoàn thành bước quan trọng nào là nơi nên kiểm tra trước. Xem chi tiết lỗi ở mục Giám sát hệ thống.</p></section>
      </div>
      <section className="cc-card cc-gap">
        <h3>Heatmap và ghi lại màn hình (Session Replay)</h3>
        <p>Chưa bật. Hai tính năng này cần công cụ ghi màn hình bên thứ ba (ví dụ PostHog), nghĩa là thao tác của người dùng được gửi tới máy chủ của họ. Trong lúc chưa bật, mục <b>Hành trình người dùng</b> cho xem dòng thời gian từng người dừng ở đâu – lấy từ dữ liệu ONTA tự ghi.</p>
      </section>
    </>
  );
}

// ===================== 04. Người dùng (User 360°) =====================
export function UsersSection({ users, groups, plans, events, me, initial = "" }) {
  const { backend, notify, adminRole, adminGrants } = useApp();
  const [q, setQ] = useState("");
  const [auth, setAuth] = useState(null);
  const [authErr, setAuthErr] = useState("");
  const [sel, setSelRaw] = useState(initial || null);
  // Analyst chỉ xem dữ liệu tổng hợp: ẩn tên, email; không thao tác tài khoản. Mỗi lần mở hồ sơ ghi Audit Log.
  const masked = adminRole === "analyst";
  const canAct = can(adminRole, "disable", adminGrants);
  const setSel = id => { setSelRaw(id); if (id) { const t = users.find(x => x.id === id); backend.adminLog?.(me, "view_profile", { id, label: t?.email || id }, "Mở hồ sơ người dùng").catch(() => {}); } };
  useEffect(() => { if (initial) setSel(initial); }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps
  const nm = x => (masked ? `User #${x.id.slice(0, 5)}` : x.name || "(chưa có tên)");
  const em = x => (masked ? "ẩn với Analyst" : x.email);
  const loadAuth = () => backend.adminUserAction?.("list").then(r => setAuth(Object.fromEntries((r.users || []).map(u => [u.uid, u]))), e => setAuthErr(e.message));
  useEffect(() => { loadAuth(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const last = useMemo(() => { const m = {}; events.forEach(e => { if (e.uid && (!m[e.uid] || e.at > m[e.uid])) m[e.uid] = e.at; }); return m; }, [events]);
  const errs = useMemo(() => { const m = {}; events.filter(e => e.uid && (e.e === "js_error" || e.e === "fs_error" || /fail/.test(e.e)) && Date.parse(e.at) > Date.now() - 7 * DAY).forEach(e => { m[e.uid] = (m[e.uid] || 0) + 1; }); return m; }, [events]);
  const groupsOf = id => groups.filter(g => (g.memberIds || []).includes(id));
  // Gói cao nhất của người dùng: gói các nhóm họ tham gia + Plus cá nhân (billing/user_<uid>)
  const bestPlan = id => [...groupsOf(id).map(g => effectivePlan(plans[g.bid]).tier), effectivePlan(plans[`user_${id}`]).tier].sort((a, b) => tierOf(b).rank - tierOf(a).rank)[0] || "free";
  const status = id => (auth?.[id]?.disabled ? "Đã vô hiệu hoá" : auth ? "Hoạt động" : "—");
  const k = q.trim().toLowerCase();
  const rows = users.filter(u => !k || (masked ? u.id : `${u.name || ""} ${u.email || ""} ${u.id}`).toLowerCase().includes(k)).sort((a, b) => (last[b.id] || b.createdAt || "").localeCompare(last[a.id] || a.createdAt || ""));
  const act = async (action, u) => {
    const label = { disable: "Vô hiệu hoá", enable: "Mở lại", revoke: "Thu hồi mọi phiên đăng nhập của" }[action];
    if (!window.confirm(`${label} tài khoản ${u.email}?`)) return;
    try { await backend.adminUserAction(action, u.id); notify("Đã thực hiện và ghi vào nhật ký", "success"); loadAuth(); } catch (e) { notify(e.message, "error"); }
  };
  const u = sel && users.find(x => x.id === sel);
  return (
    <>
      <div className="cc-h"><div><h1>Người dùng</h1><p>{users.length} tài khoản · {Object.keys(last).length} người có hoạt động được ghi.</p></div></div>
      {authErr && <div className="ad-error">Chưa lấy được trạng thái tài khoản từ máy chủ: {authErr}</div>}
      <div className="ad-tools"><input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm theo tên, email hoặc UID…" /></div>
      <div className="ad-table-w">
        <table className="ad-table">
          <thead><tr><th>Người dùng</th><th>Trạng thái</th><th>Ngày đăng ký</th><th>Hoạt động cuối</th><th>Nhóm</th><th>Gói</th><th>Lỗi 7 ngày</th></tr></thead>
          <tbody>
            {rows.map(x => (
              <tr key={x.id} className="cc-click" onClick={() => setSel(x.id)}>
                <td><b>{nm(x)}</b><small className="cc-sub">{em(x)}<br /><code>{x.id}</code></small></td>
                <td className={auth?.[x.id]?.disabled ? "cc-err" : ""}>{status(x.id)}</td>
                <td>{x.createdAt ? formatDateTime(x.createdAt) : "—"}</td>
                <td>{last[x.id] ? formatDateTime(last[x.id]) : auth?.[x.id]?.lastSignIn ? `Đăng nhập ${new Date(auth[x.id].lastSignIn).toLocaleDateString("vi-VN")}` : "—"}</td>
                <td>{groupsOf(x.id).length}</td>
                <td>{tierOf(bestPlan(x.id)).name}</td>
                <td className={errs[x.id] ? "cc-err" : ""}>{errs[x.id] || 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {u && (
        <div className="cc-drawer-bg" onClick={() => setSel(null)}>
          <aside className="cc-drawer" onClick={e => e.stopPropagation()}>
            <div className="cc-drawer-h"><div><h2>{nm(u)}</h2><small>{em(u)} · <code>{u.id}</code></small></div><button className="ad-btn ghost" onClick={() => setSel(null)}>Đóng</button></div>
            <div className="cc-360">
              <p className="cc-row"><span>Trạng thái</span><b>{status(u.id)}</b></p>
              <p className="cc-row"><span>Đăng ký</span><b>{u.createdAt ? formatDateTime(u.createdAt) : "—"}</b></p>
              <p className="cc-row"><span>Đăng nhập gần nhất (máy chủ)</span><b>{auth?.[u.id]?.lastSignIn ? new Date(auth[u.id].lastSignIn).toLocaleString("vi-VN") : "—"}</b></p>
              <p className="cc-row"><span>Hoạt động gần nhất (ONTA ghi)</span><b>{last[u.id] ? formatDateTime(last[u.id]) : "—"}</b></p>
            </div>
            <h4>Nhóm tham gia ({groupsOf(u.id).length})</h4>
            {groupsOf(u.id).map(g => <p key={g.bid} className="cc-row"><span>{g.name} <small>({g.kind === "project" ? "Education" : g.kind === "work" ? "Work" : "Family"})</small></span><b>{tierOf(effectivePlan(plans[g.bid]).tier).name}</b></p>)}
            <h4>Hành trình gần đây</h4>
            <ol className="cc-tl">{timelineOf(events, u.id).slice(-30).reverse().map((e, i) => <li key={i} className={/error|fail/.test(e.e) ? "bad" : ""}><time>{formatDateTime(e.at)}</time>{eventLabel(e)}</li>)}</ol>
            {!timelineOf(events, u.id).length && <p className="cc-note">Chưa có hoạt động được ghi (ONTA bắt đầu ghi hành trình từ bản cập nhật này).</p>}
            {u.id !== me.id && canAct && (
              <div className="cc-actions">
                {auth?.[u.id]?.disabled ? <button className="ad-btn primary" onClick={() => act("enable", u)}>Mở lại tài khoản</button> : <button className="ad-btn danger" onClick={() => act("disable", u)}>Vô hiệu hoá tài khoản</button>}
                <button className="ad-btn ghost" onClick={() => act("revoke", u)}>Thu hồi mọi phiên đăng nhập</button>
              </div>
            )}
            <p className="cc-note">Thao tác tài khoản chạy trên máy chủ (Firebase Admin SDK), kiểm tra quyền admin và ghi vào Nhật ký. Admin không xem được nội dung bài của nhóm.</p>
          </aside>
        </div>
      )}
    </>
  );
}

// ===================== 05. Không gian làm việc =====================
export function SpacesSection({ groups, plans, groupEvents, children }) {
  const now = Date.now();
  const lastAct = useMemo(() => { const m = {}; (groupEvents || []).forEach(e => { if (!m[e.pid] || e.at > m[e.pid]) m[e.pid] = e.at; }); return m; }, [groupEvents]);
  const stateOf = g => {
    const la = lastAct[g.id] || g.updatedAt || "";
    const age = g.createdAt ? (now - Date.parse(g.createdAt)) / DAY : 99;
    if (age <= 7 && !la) return "new";
    if (la && now - Date.parse(la) <= 7 * DAY) return "active";
    if (la && now - Date.parse(la) <= 30 * DAY) return "low";
    return age <= 7 ? "new" : "idle";
  };
  const SPACES = [["project", "Education"], ["work", "Work"], ["family", "Family"]];
  const LBL = { new: "Mới tạo", active: "Đang hoạt động (7 ngày)", low: "Ít hoạt động (8–30 ngày)", idle: "Không hoạt động > 30 ngày" };
  return (
    <>
      <div className="cc-h"><div><h1>Không gian làm việc</h1><p>Số lượng và mức hoạt động – không mở nội dung bên trong nhóm.</p></div></div>
      <div className="cc-grid3">
        {SPACES.map(([k, name]) => {
          const list = groups.filter(g => g.kind === k);
          const by = {}; list.forEach(g => { const s = stateOf(g); by[s] = (by[s] || 0) + 1; });
          const paid = list.filter(g => effectivePlan(plans[g.bid]).tier !== "free").length;
          return (
            <section key={k} className="cc-card">
              <h3>{name}</h3><b className="cc-big">{list.length}</b><small>nhóm · {list.reduce((s, g) => s + (g.memberCount || 0), 0)} lượt thành viên · {paid} trả phí</small>
              {Object.keys(LBL).map(s => <p key={s} className="cc-row"><span>{LBL[s]}</span><b>{by[s] || 0}</b></p>)}
            </section>
          );
        })}
      </div>
      {children}
    </>
  );
}

// ===================== 07. Giám sát hệ thống =====================
export function MonitorSection({ events, logs }) {
  const [health, setHealth] = useState({});
  useEffect(() => {
    const check = async (k, url, ok) => { try { const r = await fetch(url); const j = await r.json().catch(() => ({})); setHealth(h => ({ ...h, [k]: ok(j, r) ? "ok" : "warn" })); } catch { setHealth(h => ({ ...h, [k]: "bad" })); } };
    check("pay", "/api/sepay-webhook", j => j.ready);
    check("mail", "/api/daily-nudges?mode=status", j => j.configured !== false);
    check("users", "/api/admin-users", j => j.ready);
  }, []);
  const day = events.filter(e => Date.parse(e.at) > Date.now() - DAY);
  const week = events.filter(e => Date.parse(e.at) > Date.now() - 7 * DAY);
  const group = (list, keyFn) => { const m = {}; list.forEach(e => { const k = keyFn(e); m[k] ||= { n: 0, last: "" }; m[k].n++; if (e.at > m[k].last) m[k].last = e.at; }); return Object.entries(m).sort((a, b) => b[1].n - a[1].n); };
  const js = group(week.filter(e => e.e === "js_error"), e => `${e.meta || "?"} @ ${e.err || "?"}`);
  const fsE = group(week.filter(e => e.e === "fs_error"), e => e.err || "?");
  const authE = group(week.filter(e => e.e === "login_fail" || e.e === "signup_fail"), e => `${e.e === "login_fail" ? "Đăng nhập" : "Đăng ký"}: ${e.err || "?"}`);
  const sev = (n24, n7) => (n24 >= 10 ? ["bad", "Nghiêm trọng"] : n24 >= 3 || n7 >= 10 ? ["warn", "Cảnh báo"] : ["info", "Thông tin"]);
  const H = { ok: ["ok", "Hoạt động"], warn: ["warn", "Chưa cấu hình đủ"], bad: ["bad", "Không phản hồi"] };
  const block = (title, rows, kind) => (
    <section className="cc-card"><h3>{title}</h3>
      {rows.length ? <table className="ad-table"><thead><tr><th>Lỗi</th><th>7 ngày</th><th>Mức</th><th>Gần nhất</th></tr></thead><tbody>{rows.slice(0, 12).map(([k, v]) => { const n24 = day.filter(e => (kind === "js" ? `${e.meta || "?"} @ ${e.err || "?"}` : kind === "fs" ? e.err || "?" : `${e.e === "login_fail" ? "Đăng nhập" : "Đăng ký"}: ${e.err || "?"}`) === k).length; const [c, t] = sev(n24, v.n); return <tr key={k}><td><code>{k}</code></td><td>{v.n}</td><td><span className={`cc-sev ${c}`}>{t}</span></td><td>{formatDateTime(v.last)}</td></tr>; })}</tbody></table> : <p className="cc-ok">Không có lỗi trong 7 ngày.</p>}
    </section>
  );
  return (
    <>
      <div className="cc-h"><div><h1>Hạ tầng &amp; hiệu năng</h1><p>Lỗi người dùng gặp phải, dịch vụ máy chủ và thay đổi quyền.</p></div></div>
      <section className="cc-card"><h3>Dịch vụ</h3>
        {[["pay", "Webhook thanh toán SePay"], ["mail", "Email nhắc việc (Gmail)"], ["users", "Quản lý tài khoản (Admin SDK)"]].map(([k, t]) => <p key={k} className="cc-row"><span>{t}</span><b className={`cc-sev ${(H[health[k]] || ["info"])[0]}`}>{(H[health[k]] || ["", "Đang kiểm tra…"])[1]}</b></p>)}
      </section>
      {block("Lỗi giao diện (JavaScript)", js, "js")}
      <div className="cc-grid2">{block("Lỗi lưu dữ liệu / bị từ chối quyền", fsE, "fs")}{block("Đăng nhập / đăng ký thất bại", authE, "auth")}</div>
      <section className="cc-card"><h3>Thay đổi quyền & tài khoản gần đây</h3>
        {(logs || []).filter(l => /^user_|config|set_/.test(l.action)).slice(0, 10).map(l => <p key={l.id} className="cc-row"><span>{l.detail} · {l.targetEmail || l.targetId}</span><b>{l.adminEmail} · {formatDateTime(l.at)}</b></p>)}
        {!(logs || []).some(l => /^user_|config|set_/.test(l.action)) && <p className="cc-ok">Chưa có thay đổi.</p>}
      </section>
    </>
  );
}

// ===================== 08. Cài đặt & vận hành =====================
export function SettingsSection({ children }) {
  const { backend, user, notify } = useApp();
  const [cfg, setCfg] = useState(null);
  const [v, setV] = useState({ maintenanceOn: false, maintenanceMsg: "", supportEmail: "" });
  useEffect(() => backend.watchAppConfig?.(c => { setCfg(c); setV({ maintenanceOn: Boolean(c.maintenance?.on), maintenanceMsg: c.maintenance?.message || "", supportEmail: c.supportEmail || "" }); }), [backend]);
  const save = async () => {
    try { await backend.adminSetAppConfig(user, { maintenance: { on: v.maintenanceOn, message: v.maintenanceMsg.trim() }, supportEmail: v.supportEmail.trim() }, `${v.maintenanceOn ? "Bật" : "Tắt"} thông báo bảo trì${v.supportEmail ? ` · email hỗ trợ ${v.supportEmail}` : ""}`); notify("Đã lưu cấu hình – mọi người thấy ngay", "success"); }
    catch (e) { notify(e.message, "error"); }
  };
  return (
    <>
      <div className="cc-h"><div><h1>Cài đặt & vận hành</h1><p>Mọi thay đổi được kiểm tra quyền trên máy chủ và ghi vào Nhật ký.</p></div></div>
      <section className="cc-card">
        <h3>Thông báo bảo trì</h3>
        <label className="cc-check"><input type="checkbox" checked={v.maintenanceOn} onChange={e => setV({ ...v, maintenanceOn: e.target.checked })} /> Hiện dải thông báo cho mọi người dùng</label>
        <input className="cc-input" value={v.maintenanceMsg} onChange={e => setV({ ...v, maintenanceMsg: e.target.value })} placeholder="VD: ONTA bảo trì 22:00–23:00 tối nay, có thể không lưu được bài." maxLength={200} />
        <h3>Email hỗ trợ</h3>
        <input className="cc-input" value={v.supportEmail} onChange={e => setV({ ...v, supportEmail: e.target.value })} placeholder="Email hiện trong mục Góp ý / báo lỗi" maxLength={120} />
        <div className="cc-actions"><button className="ad-btn primary" onClick={save} disabled={!cfg}>Lưu cấu hình</button>{cfg?.updatedAt && <small>Cập nhật lần cuối {formatDateTime(cfg.updatedAt)}</small>}</div>
      </section>
      <section className="cc-card">
        <h3>Phân quyền Admin</h3>
        <p className="cc-note">Vai trò Super Admin / Operations / Support / Analyst, ma trận quyền và việc cấp quyền nằm ở mục 6.1 Quyền Admin & Audit Log. Quyền được kiểm tra trên máy chủ và Firestore Rules.</p>
      </section>
      {children}
      <PurgeCard />
    </>
  );
}

/** Làm trắng dữ liệu (chỉ chủ sở hữu): xoá mọi dữ liệu và tài khoản, giữ tài khoản chủ sở hữu + cấu hình. */
export function PurgeCard() {
  const { backend, user, notify } = useApp();
  const [txt, setTxt] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const owner = OWNER_UIDS.includes(user.id);
  const run = async () => {
    if (!window.confirm("Xoá vĩnh viễn toàn bộ dữ liệu và mọi tài khoản (trừ tài khoản của bạn)? Không thể hoàn tác.")) return;
    setBusy(true);
    try { const r = await backend.adminUserAction("purge", "", { confirm: txt.trim() }); setDone(r); notify("Đã làm trắng dữ liệu", "success"); setTimeout(() => location.reload(), 2500); }
    catch (e) { notify(e.message, "error"); }
    finally { setBusy(false); }
  };
  return (
    <section className="cc-card cc-danger">
      <h3>Làm trắng dữ liệu – trước khi cho người dùng thật trải nghiệm</h3>
      <p className="cc-note"><b>Sẽ xoá vĩnh viễn:</b> mọi tài khoản đăng nhập (trừ tài khoản của bạn), nhóm, việc, bài viết, tài liệu, workspace Work/Family, gói đã cấp, đơn và giao dịch thanh toán, chỉ số, hành trình, góp ý, nhật ký.<br /><b>Giữ lại:</b> tài khoản {user.email} (vẫn là admin) và cấu hình hệ thống (thông báo bảo trì, email hỗ trợ).</p>
      {!owner ? <p className="cc-note">Chỉ tài khoản chủ sở hữu ONTA mới thực hiện được.</p> : done ? <p className="cc-ok">Đã xoá {done.accounts} tài khoản và {done.collections} nhóm dữ liệu. Trang sẽ tải lại.</p> : (
        <div className="cc-actions">
          <input className="cc-input sm" value={txt} onChange={e => setTxt(e.target.value)} placeholder="Gõ LAM TRANG để xác nhận" aria-label="Câu xác nhận" />
          <button className="ad-btn danger" disabled={busy || txt.trim() !== "LAM TRANG"} onClick={run}>{busy ? "Đang xoá…" : "Làm trắng dữ liệu"}</button>
        </div>
      )}
    </section>
  );
}

// ===================== 09. Phản hồi & hỗ trợ =====================
export function SupportSection({ events, users }) {
  const { backend, notify } = useApp();
  const [list, setList] = useState(null);
  const [f, setF] = useState("open");
  const load = () => backend.adminListFeedback?.().then(setList, e => { notify(e.message, "error"); setList([]); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const T = Object.fromEntries(FEEDBACK_TYPES);
  const upd = async (x, patch) => { await backend.adminUpdateFeedback(x.id, { ...patch, updatedAt: new Date().toISOString() }); load(); };
  const shown = (list || []).filter(x => f === "all" || x.status === f);
  const sidKey = x => { const s = subjectsOf(events); for (const [k, evs] of s) if (evs.some(e => e.sid === x.sid)) return k; return null; };
  return (
    <>
      <div className="cc-h"><div><h1>Phản hồi & hỗ trợ</h1><p>Người dùng gửi từ nút “?” → Góp ý / báo lỗi.</p></div>
        <div className="ad-seg">{[["open", "Đang mở"], ["doing", "Đang xử lý"], ["done", "Đã xong"], ["all", "Tất cả"]].map(([id, t]) => <button key={id} className={f === id ? "on" : ""} onClick={() => setF(id)}>{t}</button>)}</div></div>
      {list === null ? <span className="ad-skel wide" /> : shown.length ? shown.map(x => {
        const key = sidKey(x);
        const tl = key ? timelineOf(events, key) : [];
        const errs = tl.filter(e => /error|fail/.test(e.e));
        return (
          <section key={x.id} className={`cc-card cc-fb pr-${x.priority || "normal"}`}>
            <div className="cc-fb-h"><span className="cc-tag">{T[x.type] || x.type}</span><b>{x.email || users.find(u => u.id === x.uid)?.email || "Khách chưa đăng nhập"}</b><small>{formatDateTime(x.at)} · trang <code>{x.path}</code></small></div>
            <p className="cc-fb-t">{x.text}</p>
            {errs.length > 0 && <p className="cc-err">Phiên này có {errs.length} lỗi kỹ thuật: {errs.slice(-3).map(eventLabel).join("; ")}</p>}
            {tl.length > 0 && <details><summary>Xem hành trình của phiên ({tl.length} sự kiện)</summary><ol className="cc-tl">{tl.slice(-20).map((e, i) => <li key={i} className={/error|fail/.test(e.e) ? "bad" : ""}><time>{formatDateTime(e.at)}</time>{eventLabel(e)}</li>)}</ol></details>}
            <div className="cc-actions">
              <select value={x.priority || "normal"} onChange={e => upd(x, { priority: e.target.value })} aria-label="Mức ưu tiên"><option value="high">Ưu tiên cao</option><option value="normal">Bình thường</option><option value="low">Thấp</option></select>
              <select value={x.status} onChange={e => upd(x, { status: e.target.value })} aria-label="Trạng thái"><option value="open">Đang mở</option><option value="doing">Đang xử lý</option><option value="done">Đã xong</option></select>
              <input className="cc-input sm" defaultValue={x.note || ""} placeholder="Ghi chú xử lý (chỉ admin thấy)" onBlur={e => { if (e.target.value !== (x.note || "")) upd(x, { note: e.target.value.slice(0, 500) }); }} />
            </div>
          </section>
        );
      }) : <div className="ad-empty">Không có phản hồi nào {f === "all" ? "" : "ở trạng thái này"}.</div>}
    </>
  );
}

// ===================== 10. Báo cáo & nhật ký =====================
export function ReportsSection({ events, users, groups, plans, children }) {
  const { backend, user, adminRole, adminGrants } = useApp();
  const canExport = can(adminRole, "export", adminGrants), canRev = can(adminRole, "revenue", adminGrants);
  const csv = (name, head, rows) => {
    backend.adminLog?.(user, "export", { id: name, label: name }, `Xuất ${rows.length} dòng ra CSV`).catch(() => {}); const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`; downloadFile(name, "﻿" + [head, ...rows].map(r => r.map(esc).join(",")).join("\n"), "text/csv;charset=utf-8"); };
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <div className="cc-h"><div><h1>Báo cáo & xuất dữ liệu</h1><p>Xuất dữ liệu ra Excel (CSV) theo quyền – mỗi lần xuất được ghi vào Audit Log.</p></div></div>
      <section className="cc-card cc-exports">
        {!canExport && <p className="cc-note">Vai trò của bạn không được xuất dữ liệu cá nhân (người dùng, hành trình). Nhờ Super Admin cấp thêm quyền nếu cần.</p>}
        <button className="ad-btn ghost" disabled={!canExport} onClick={() => csv(`nguoi-dung-${today}.csv`, ["UID", "Tên", "Email", "Ngày đăng ký"], users.map(u => [u.id, u.name, u.email, u.createdAt]))}>Người dùng</button>
        <button className="ad-btn ghost" disabled={!canExport} onClick={() => csv(`hanh-trinh-${today}.csv`, ["Thời điểm", "Sự kiện", "Phiên", "UID", "Trang", "Thiết bị", "Nguồn", "Chi tiết", "Lỗi"], events.map(e => [e.at, e.e, e.sid, e.uid, e.path, e.dev, e.src, e.meta, e.err]))}>Hành trình ({events.length} sự kiện)</button>
        <button className="ad-btn ghost" onClick={() => csv(`nhom-${today}.csv`, ["Loại", "Tên", "Thành viên", "Gói", "Ngày tạo"], groups.map(g => [g.kind, g.name, g.memberCount, effectivePlan(plans[g.bid]).tier, g.createdAt]))}>Nhóm & gói</button>
        <button className="ad-btn ghost" disabled={!canRev} title={canRev ? "" : "Cần quyền xem doanh thu"} onClick={async () => { const o = await backend.adminListOrders(); csv(`thanh-toan-${today}.csv`, ["Mã", "Nhóm", "Gói", "Tháng", "Số tiền", "Trạng thái", "Tạo lúc", "Thanh toán lúc"], o.map(x => [x.code, x.groupName, x.tier, x.months, x.amount, x.status, x.createdAt, x.paidAt])); }}>Thanh toán</button>
      </section>
      {children}
    </>
  );
}
