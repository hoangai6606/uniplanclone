// ONTA Admin – Trung tâm điều hành (Tổng quan) theo thiết kế đã duyệt: 8 khối, số liệu thật của ONTA.
// 01 Chỉ số điều hành · 02 Tăng trưởng & sử dụng (+ Nguồn truy cập, Thiết bị) · 03 Hành trình & chuyển đổi · 04 Giữ chân & rời bỏ
// · 05 Live Monitor · 06 Tính năng được dùng nhiều (+ Hiệu quả sử dụng ONTA) · 07 Workspace & gói dịch vụ · 08 Hạ tầng, cảnh báo & hoạt động gần đây.
// Không có dữ liệu → ghi "Chưa đo" / "Chưa đủ dữ liệu", không hiện số minh hoạ.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { formatDateTime } from "../lib/date.js";
import { Chart } from "./AdminCenter.jsx";
import { SourceTable, who } from "./AdminV4.jsx";
import { Ic } from "./AdminIcons.jsx";
import { LABEL } from "../lib/journey.js";
import { AREAS, liveSummary } from "../lib/live.js";
import { execKpis, kpiDisplayState, DQ_HINT, userHealth, cohortRetention, taskBreakdown, workspaceAttrs, healthRows, actionItems, finance, actorOf } from "../lib/adminInsights.js";
import { growthSeries, workspaceRows, approvalExpired } from "../lib/adminV5.js";
import { useApprovals } from "./AdminV5.jsx";

const DAY = 86400000;
const nf = v => Number(v || 0).toLocaleString("vi-VN");
const pctS = (v, d = 1) => (v == null ? "—" : `${Number(v).toFixed(d).replace(".", ",")}%`);
const ago = iso => { const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000)); return s < 60 ? `${s} giây trước` : s < 3600 ? `${Math.round(s / 60)} phút trước` : `${Math.round(s / 3600)} giờ trước`; };
const hm = iso => { const d = new Date(iso); return new Date().toDateString() === d.toDateString() ? d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : formatDateTime(iso); };
/** % thay đổi; kỳ trước = 0 thì không chia được → null. */
const chg = (cur, prev) => (cur == null || prev == null || prev === 0 ? null : Math.round(((cur - prev) / prev) * 1000) / 10);

function Box({ n, title, info, className = "", right, children }) {
  return (
    <section className={`dz-box ${className}`}>
      {title && <div className="dz-h"><h2>{n ? `${n}. ` : ""}{title}{info && <span className="dz-i" title={info}><Ic n="info" size={14} /></span>}</h2>{right}</div>}
      {children}
    </section>
  );
}
function Delta({ v, good = "up", prevZero, cur }) {
  if (v == null) return <em className="dz-d na">{prevZero && cur ? `Mới · kỳ trước 0` : "Chưa đủ dữ liệu để so sánh"}</em>;
  const better = v === 0 ? "" : (v > 0) === (good === "up") ? "good" : "bad";
  return <em className={`dz-d ${better}`}>{v > 0 ? "▲ +" : v < 0 ? "▼ " : "= "}{String(v).replace(".", ",")}% <span>so với kỳ trước</span></em>;
}

/** Biểu đồ tròn (donut) SVG. */
function Donut({ parts, total, label }) {
  const R = 46, L = 2 * Math.PI * R;
  let off = 0;
  const sum = parts.reduce((s, p) => s + p.v, 0);
  return (
    <svg viewBox="0 0 120 120" className="dz-donut" role="img" aria-label={label}>
      <circle cx="60" cy="60" r={R} fill="none" stroke="#e8edf3" strokeWidth="14" />
      {sum > 0 && parts.map(p => { const len = (p.v / sum) * L; const el = <circle key={p.k} cx="60" cy="60" r={R} fill="none" stroke={p.color} strokeWidth="14" strokeDasharray={`${len} ${L - len}`} strokeDashoffset={-off} transform="rotate(-90 60 60)" />; off += len; return el; })}
      <text x="60" y="58" textAnchor="middle" className="dz-donut-v">{nf(total)}</text>
      <text x="60" y="74" textAnchor="middle" className="dz-donut-l">{label}</text>
    </svg>
  );
}

const SRC_GROUP = s => (!s || s === "direct" ? "Direct" : ["google", "search", "bing", "coccoc"].includes(s) ? "Search" : ["facebook", "zalo", "tiktok", "instagram", "fb"].includes(s) ? "Social" : s === "other" ? "Referral" : "Khác");
const TAG = { errors: ["bad", "Sự cố"], monitor: ["bad", "Sự cố"], support: ["warn", "Hỗ trợ"], data: ["bad", "Dữ liệu"], security: ["bad", "Bảo mật"], audit: ["bad", "Bảo mật"], billing: ["warn", "Thanh toán"], reports: ["warn", "Thanh toán"], users: ["info", "Tài khoản"], roles: ["info", "Phê duyệt"] };
const HEALTH_SHOW = { ok: ["ok", "Ổn định"], warn: ["warn", "Cảnh báo"], bad: ["bad", "Sự cố"], nomon: ["info", "Chưa giám sát"], none: ["info", "Không sử dụng"] };

export function Dashboard(p) {
  const { users, journey, stream, biz, groups, plans, presence, keepSession, keepJourney, feedback, orders, payments, logs, sync, authCount, svc, days: days0, segInfo, go, stats, effectivePlan, payEnabled, canRevenue, compare = "prev", dataStart = null } = p;
  // "Hôm nay" = từ 0:00 hôm nay (giờ Việt Nam) tới hiện tại, không phải 24 giờ lùi
  const days = p.todayMode ? Math.max(1 / 24, (Date.now() - new Date().setHours(0, 0, 0, 0)) / DAY) : days0;
  const { backend } = useApp();
  const now = Date.now();
  const from = now - days * DAY, prevFrom = compare === "yoy" ? from - 365 * DAY : from - days * DAY, prevTo = compare === "yoy" ? now - 365 * DAY : from;
  const iso = t => new Date(t).toISOString();
  const [open, setOpen] = useState("");
  const [srcOpen, setSrcOpen] = useState(null);
  const [actSt, setActSt] = useState({});
  useEffect(() => { backend.adminGetActions?.().then(setActSt, () => setActSt({})); }, [backend]);
  const { list: approvals } = useApprovals();
  const srcErr = p.srcErr || {};
  const acts = p.acts || actionItems({ users, biz, journey, sync, feedback, payments: canRevenue ? payments : null, plansExpiring: stats?.expiring || 0, logs, authCount, now });
  const pendAp = approvals.filter(a => a.status === "pending" && !approvalExpired(a));
  const K = useMemo(() => execKpis({ users, journey, biz, days, now, alerts: acts.length + pendAp.length, groups, compare, dataStart }), [users, journey, biz, days, acts.length, pendAp.length, groups, compare, dataStart]); // eslint-disable-line react-hooks/exhaustive-deps
  const { top, biz: bk } = K;
  const gs = useMemo(() => growthSeries({ users, journey, biz, days: Math.max(days, 7), now }), [users, journey, biz, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = useMemo(() => liveSummary(presence, now, keepSession), [presence, keepSession, p.tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const uh = useMemo(() => userHealth({ users, journey, biz, now }), [users, journey, biz]); // eslint-disable-line react-hooks/exhaustive-deps
  const coh = useMemo(() => cohortRetention({ journey, biz, users, weeks: 4, now }), [journey, biz, users]); // eslint-disable-line react-hooks/exhaustive-deps
  const tasks = useMemo(() => taskBreakdown({ biz, from: iso(from), to: iso(now + 1), now }), [biz, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const wsA = useMemo(() => workspaceAttrs({ groups, biz, from: iso(from), to: iso(now + 1) }), [groups, biz, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const wsR = useMemo(() => workspaceRows({ groups, biz, plans, effectivePlan, days, now }), [groups, biz, plans, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const fin = finance({ groups, plans, effectivePlan, orders: canRevenue ? orders : null, payments, from: iso(from), now });
  const health = healthRows({ journey, svc, sync, payEnabled, now }).filter(r => ["auth", "firestore", "functions", "vercel", "frontend"].includes(r.k));
  const nameOf = uid => { const u = users.find(x => x.id === uid); return u ? (p.masked ? `User #${uid.slice(0, 5)}` : u.name || u.email || uid) : `User #${String(uid).slice(0, 5)}`; };
  const gName = bid => groups.find(g => g.bid === bid)?.name || bid;
  const inP = (e, a, b) => { const t = Date.parse(e.at); return t >= a && t < b; };

  // ----- 01: KPI + % thay đổi -----
  const totalPrev = users.filter(u => u.createdAt && Date.parse(u.createdAt) < prevTo).length;
  const covered = !dataStart || prevFrom >= Date.parse(dataStart);
  const KPI_UI = { total: ["users", "up"], visitors: ["eye", "up"], active: ["activity", "up"], inactive30: ["userx", "down"], workspaces: ["layers", "up"], alerts: ["alert", "down"] };
  const kpiChange = c => (c.id === "total" ? chg(users.length, totalPrev) : !covered ? null : c.prev != null ? chg(c.value, c.prev) : null);
  const show = c => { const st = kpiDisplayState(c, srcErr); return { st, v: st.s === "bad" ? "Lỗi dữ liệu" : c.value == null ? st.label : nf(c.value) }; };
  const cur = top.find(c => c.id === open);

  // ----- 02: nguồn truy cập & thiết bị (theo phiên trong kỳ) -----
  const sess = useMemo(() => { const m = {}; for (const e of journey) { if (!inP(e, from, now + 1) || !e.sid) continue; const s = (m[e.sid] ||= { src: e.src, dev: e.dev, first: e.at }); if (e.at < s.first) Object.assign(s, { first: e.at, src: e.src || s.src, dev: e.dev || s.dev }); } return Object.values(m); }, [journey, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const srcRows = ["Direct", "Search", "Social", "Referral", "Khác"].map(k => ({ k, n: sess.filter(s => SRC_GROUP(s.src) === k).length }));
  const devParts = [["d", "Desktop", "#0f9488"], ["m", "Mobile", "#7dd3fc"], ["t", "Tablet", "#a78bfa"]].map(([k, label, color]) => ({ k, label, color, v: sess.filter(s => (s.dev || "d") === k).length }));

  // ----- 03: phễu đăng ký (theo phiên) -----
  const funnelOf = (a, b) => {
    const J = journey.filter(e => inP(e, a, b));
    const sids = f => new Set(J.filter(f).map(e => e.sid));
    const landing = sids(e => !e.uid && (e.e === "visit" || e.e === "page") && (e.path === "/" || e.path === "/welcome"));
    const start = sids(e => e.e === "signup_open"), submit = sids(e => e.e === "signup_ok" || e.e === "signup_fail"), ok = sids(e => e.e === "signup_ok");
    return [["Truy cập landing", landing.size], ["Bắt đầu form", start.size], ["Nhấn hoàn tất", submit.size], ["Đăng ký thành công", ok.size]];
  };
  const fun = funnelOf(from, now + 1), funPrev = funnelOf(prevFrom, prevTo);
  const conv = fun[0][1] ? (fun[3][1] / fun[0][1]) * 100 : null, convPrev = funPrev[0][1] ? (funPrev[3][1] / funPrev[0][1]) * 100 : null;

  // ----- 04: retention -----
  const expiredPaid = groups.filter(g => { const pl = effectivePlan(plans[g.bid]); return pl.tier === "free" && pl.expired; }).length;
  const paidNow = groups.filter(g => effectivePlan(plans[g.bid]).tier !== "free").length;
  const heat = v => (v == null ? {} : { background: `rgba(16, 185, 129, ${0.12 + (v / 100) * 0.55})` });

  // ----- 06: tính năng theo lượt -----
  const J = journey.filter(e => inP(e, from, now + 1)), B = biz.filter(e => Date.parse(e.occurredAt) >= from);
  const feats = [
    ["Nhóm / Workspace", J.filter(e => ["group_create", "group_join"].includes(e.e)).length + B.filter(e => ["group_created", "workspace_joined"].includes(e.eventName) && actorOf(e)).length, "Tạo / vào nhóm"],
    ["Workspace", J.filter(e => e.uid && /^\/app\/(work|family)/.test(e.path || "") && e.e === "page").length, "Lượt mở Work / Family"],
    ["Bàn giao", B.filter(e => e.eventName === "task_handed_over").length, "Sự kiện bàn giao (máy chủ)"],
    ["Rescue", J.filter(e => ["rescue_detail", "rescue_option", "rescue_done"].includes(e.e)).length, "Mở hồ sơ / chọn phương án / hoàn tất"],
    ["Giao việc", B.filter(e => e.eventName === "task_assigned" && actorOf(e)).length, "Việc được giao (người giao thực hiện)"],
    ["Duyệt bàn giao", B.filter(e => ["task_approved", "task_changes_requested"].includes(e.eventName)).length, "Duyệt / yêu cầu sửa"]
  ];
  const fMax = Math.max(1, ...feats.map(f => f[1]));
  const handed = tasks.items.filter(t => t.handovers > 0);
  const approvedN = handed.filter(t => t.state === "approved").length;

  // ----- 07: workspace & gói & doanh thu -----
  const byKind = [["project", "Education", "#1d6fd8"], ["work", "Work", "#2dd4bf"], ["family", "Family", "#7dd3fc"]].map(([k, t, c]) => ({ k, t, c, n: groups.filter(g => g.kind === k).length }));
  const kMax = Math.max(1, ...byKind.map(x => x.n));
  const plansRow = ["free", "plus", "pro"].map(t => ({ t, n: fin.byPlan[t] || 0 }));
  const paid = (orders || []).filter(o => o.status === "paid" && o.paidAt);
  const ym = d => d.toISOString().slice(0, 7);
  const thisM = ym(new Date(now)), lastM = ym(new Date(new Date(now).getFullYear(), new Date(now).getMonth() - 1, 15));
  const rev = m => paid.filter(o => o.paidAt.startsWith(m)).reduce((s, o) => s + (o.paidAmount || o.amount || 0), 0);
  const revNow = rev(thisM), revPrev = rev(lastM);
  const txOk = paid.filter(o => Date.parse(o.paidAt) >= from).length;

  // ----- 08: hoạt động gần đây (người dùng + quản trị) -----
  const recent = [
    ...stream.filter(keepJourney).filter(e => !["page", "visit", "identify", "dashboard"].includes(e.e)).slice(0, 12).map(e => ({ at: e.at, ic: /error|fail/.test(e.e) ? "alert" : "check", cls: /error|fail/.test(e.e) ? "bad" : "ok", t: `${who(e.uid, e.sid)}: ${LABEL[e.e] || e.e}${e.meta ? ` (${e.meta})` : ""}`, go: e.uid ? () => go("users", { u: e.uid }) : null })),
    ...(logs || []).filter(l => !["admin_login", "view_profile"].includes(l.action)).slice(0, 8).map(l => ({ at: l.at, ic: "info", cls: l.action === "denied" ? "bad" : "info", t: `Admin ${l.adminEmail}: ${l.detail}`, go: () => go("audit") }))
  ].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 6);
  const alertRows = [...acts.map(a => ({ k: a.key, lvl: a.level, t: `${a.count} · ${a.title}`, tag: TAG[a.tab] || ["info", "Cảnh báo"], tab: a.tab, owner: actSt[a.key]?.owner })), ...pendAp.map(a => ({ k: a.id, lvl: "info", t: `Chờ phê duyệt: ${a.title}`, tag: ["info", "Phê duyệt"], tab: "roles" }))].slice(0, 5);
  const sessions = live.rows.filter(r => r.status === "active").slice(0, 5);

  return (
    <div className="dz">
      {/* 01 */}
      <Box n="01" title="Chỉ số điều hành" info="Bấm từng ô để xem định nghĩa, biểu đồ và dữ liệu gốc">
        <div className="dz-kpis">
          {top.map(c => { const s = show(c); const [ic, good] = KPI_UI[c.id]; const d = kpiChange(c); return (
            <button key={c.id} className={`dz-kpi ${open === c.id ? "on" : ""} ${s.st.s === "bad" ? "err" : ""}`} onClick={() => setOpen(open === c.id ? "" : c.id)} aria-expanded={open === c.id}>
              <span className={`dz-kic ${c.id === "alerts" && c.value ? "warn" : c.id === "inactive30" ? "violet" : ""}`}><Ic n={ic} size={30} stroke={1.6} /></span>
              <span className="dz-kt"><small>{c.label}</small><b className={typeof s.v === "string" && !/^[0-9.]+$/.test(s.v) ? "txt" : ""}>{s.v}</b>
                {s.st.s === "bad" ? <em className="dz-d bad">Đọc dữ liệu lỗi – không phải 0</em> : c.id === "alerts" ? <em className="dz-d na">{c.value ? "Xem Action Center" : "Không có sự cố mở"}</em> : c.id === "inactive30" ? <em className="dz-d na">{c.insufficient ? "Chưa có tài khoản đủ 30 ngày" : c.sub}</em> : <Delta v={d} good={good} prevZero={(c.id === "total" ? totalPrev : c.prev) === 0} cur={c.value} />}
              </span>
            </button>
          ); })}
        </div>
        {cur && <div className="bz-def dz-def"><dl><dt>Định nghĩa</dt><dd>{cur.def}</dd><dt>Công thức</dt><dd>{cur.formula}</dd><dt>Khoảng thời gian</dt><dd>{cur.id === "total" || cur.id === "inactive30" ? "Tính tới hiện tại" : `${days <= 1 ? "Hôm nay (từ 0:00)" : `${Math.round(days)} ngày gần nhất`}, so với ${compare === "yoy" ? "cùng kỳ năm trước" : "kỳ trước"}`} · {segInfo}</dd><dt>Trạng thái dữ liệu</dt><dd><b>{show(cur).st.label}</b> – {DQ_HINT[show(cur).st.s]}</dd></dl>
          {{ total: "signups", visitors: "visitors", active: "active" }[cur.id] && <Chart data={gs} keys={[{ key: { total: "signups", visitors: "visitors", active: "active" }[cur.id], label: cur.label, color: "#0f9488" }]} height={140} />}
          <div className="cc-actions">{cur.src && <button className="ad-btn primary" onClick={() => setSrcOpen(cur)}>Xem dữ liệu gốc ({cur.src.rows?.length ?? cur.src.ids?.length ?? 0}) →</button>}<button className="ad-btn ghost" onClick={() => go(cur.tab, cur.filter ? { f: cur.filter } : {})}>Mở trang liên quan →</button></div></div>}
        {srcOpen && <SourceTable kpi={srcOpen} nameOf={nameOf} gName={gName} go={go} onClose={() => setSrcOpen(null)} />}
      </Box>

      {/* 02 + nguồn + thiết bị */}
      <div className="dz-row r2">
        <Box n="02" title="Tăng trưởng & sử dụng" info="Người truy cập = UID mở ONTA; người thao tác thật = tự tương tác / làm nghiệp vụ; không tính được giao việc hay sự kiện hệ thống">
          <p className="dz-sub">Xu hướng truy cập & sử dụng ({days <= 1 ? "7 ngày gần nhất, tới hôm nay" : `${Math.round(days)} ngày, tới hôm nay`})</p>
          {gs.some(d => d.visitors || d.active || d.signups) ? <Chart data={gs} keys={[{ key: "visitors", label: "Người truy cập", color: "#1d6fd8" }, { key: "active", label: "Người thao tác thật", color: "#22c55e" }, { key: "signups", label: "Đăng ký mới", color: "#a78bfa" }]} height={170} /> : <p className="cc-nodata">Chưa có truy cập hay đăng ký trong kỳ.</p>}
        </Box>
        <Box title="Nguồn truy cập" info="Nguồn của phiên (session) trong kỳ: Direct = gõ link / không có trang giới thiệu; Search = Google, Bing, Cốc Cốc; Social = Facebook, Zalo, TikTok; Referral = trang web khác; Khác = mã UTM riêng">
          {sess.length ? <div className="dz-src">{srcRows.map(r => <p key={r.k}><span>{r.k}</span><i><em style={{ width: `${(r.n / sess.length) * 100}%` }} /></i><b>{pctS((r.n / sess.length) * 100)}</b></p>)}</div> : <p className="cc-nodata">Chưa có phiên truy cập trong kỳ.</p>}
          <small className="dz-foot">{nf(sess.length)} phiên trong kỳ</small>
        </Box>
        <Box title="Thiết bị truy cập" info="Loại thiết bị của phiên, theo kích thước màn hình">
          <div className="dz-dev"><Donut parts={devParts} total={sess.length} label="Lượt truy cập" />
            <div>{devParts.map(d => <p key={d.k}><i style={{ background: d.color }} /><span>{d.label}</span><b>{sess.length ? pctS((d.v / sess.length) * 100) : "—"}</b></p>)}</div></div>
        </Box>
      </div>

      {/* 03 + 04 + 05 */}
      <div className="dz-row r3">
        <Box n="03" title="Hành trình & chuyển đổi" info="Phễu đăng ký theo phiên trong kỳ: mở trang chủ khi chưa đăng nhập → mở form đăng ký → bấm Tạo tài khoản (thành công hoặc lỗi) → đăng ký thành công" right={<button className="dz-more" onClick={() => go("journey")}>Chi tiết</button>}>
          <div className="dz-fun-w">
            <div className="dz-fun">{fun.map(([l, n], i) => <div key={l} className={`dz-fun-s s${i}`} style={{ width: `${100 - i * 13}%` }}><b>{l}</b><span>{nf(n)} ({fun[0][1] ? Math.round((n / fun[0][1]) * 100) : 0}%)</span></div>)}</div>
            <div className="dz-conv"><small>Tỷ lệ chuyển đổi tổng thể</small><b>{conv == null ? "—" : pctS(conv)}</b>{conv != null && convPrev != null ? <em className={`dz-d ${conv >= convPrev ? "good" : "bad"}`}>{conv >= convPrev ? "▲ +" : "▼ "}{Math.abs(conv - convPrev).toFixed(1).replace(".", ",")} điểm %<span> so với kỳ trước</span></em> : <em className="dz-d na">{fun[0][1] ? "Kỳ trước chưa có dữ liệu" : "Chưa có lượt vào trang chủ"}</em>}</div>
          </div>
        </Box>
        <Box n="04" title="Giữ chân & rời bỏ" info="Cohort theo tuần đăng ký: D1 = quay lại thao tác ngày 1; D7 = ngày 7–13; D30 = ngày 30–36. Ô trống = chưa đủ thời gian quan sát" right={<span className="dz-tagx">(Retention)</span>}>
          <div className="dz-ret">
            <table className="dz-coh"><thead><tr><th>Tuần</th><th>Số người</th><th>D1</th><th>D7</th><th>D30</th></tr></thead>
              <tbody>{coh.map(c => <tr key={c.week}><td>{c.week.replace(/^Tuần /, "")}</td><td>{c.size}</td>{["d1", "d7", "d30"].map(k => <td key={k} style={heat(c[k])} title={c[k] == null ? "Chưa đủ thời gian quan sát" : ""}>{c[k] == null ? "—" : `${Math.round(c[k])}%`}</td>)}</tr>)}</tbody></table>
            <div className="dz-side">
              <button onClick={() => go("retention")}><Ic n="usercheck" size={20} /><span><small>Người quay lại</small><b>{nf(uh.returned.length)}</b></span></button>
              <button onClick={() => go("users", { f: "not_activated" })}><Ic n="clock" size={20} /><span><small>Chưa kích hoạt</small><b>{nf(uh.notActivated.length)}</b></span></button>
              <button onClick={() => go("reports")}><Ic n="refresh" size={20} /><span><small>Churn trả phí</small><b className={expiredPaid ? "bad" : ""}>{paidNow + expiredPaid ? pctS((expiredPaid / (paidNow + expiredPaid)) * 100) : "—"}</b></span></button>
            </div>
          </div>
        </Box>
        <Box n="05" title="Live Monitor" right={<button className="dz-more" onClick={() => go("live")}>Mở</button>}>
          <p className="dz-sub">Người dùng đang hoạt động ({live.sessions} phiên · {live.users} đã đăng nhập · {live.guests} khách)</p>
          <table className="dz-tbl"><thead><tr><th>UID</th><th>Khu vực</th><th>Trang hiện tại</th><th>Thao tác cuối</th><th>Heartbeat</th><th>Trạng thái</th></tr></thead>
            <tbody>{sessions.map(r => <tr key={r.sid}><td><i className="dz-dot" />{r.uid ? <button className="cc-link" onClick={() => go("users", { u: r.uid })}>{r.uid.slice(0, 5)}</button> : "Khách"}</td><td>{AREAS[r.area] || r.area}</td><td><code>{r.page}</code></td><td>{(LABEL[r.lastEvent] || r.lastEvent || "").replace(/^click:/, "Bấm ")}</td><td>{ago(r.lastAt)}</td><td><span className="dz-live">Live</span></td></tr>)}
              {!sessions.length && <tr><td colSpan={6} className="dz-empty">Không có phiên nào có heartbeat trong 2,5 phút qua{live.rows[0] ? ` · phiên gần nhất ${ago(live.rows[0].lastAt)}` : ""}.</td></tr>}</tbody></table>
        </Box>
      </div>

      {/* 06 + 07 */}
      <div className="dz-row r4">
        <Box n="06" title="Tính năng được dùng nhiều" right={<button className="dz-more" onClick={() => go("features")}>Chi tiết</button>}>
          <div className="dz-feat-w">
            <div><p className="dz-sub">Mức sử dụng tính năng (số lượt)</p>
              <div className="dz-hbar">{feats.map(([l, n, t]) => <p key={l} title={t}><span>{l}</span><i><em style={{ width: `${(n / fMax) * 100}%` }} /></i><b>{n}</b></p>)}</div>
</div>
            <div><p className="dz-sub"><b>Hiệu quả sử dụng ONTA</b></p>
              <table className="dz-tbl"><thead><tr><th>Chỉ số</th><th>Giá trị</th></tr></thead><tbody>
                <tr><td>Nhóm có giao việc</td><td>{srcErr.biz ? "Lỗi dữ liệu" : wsA.attrs.find(a => a.k === "hasAssign").n}</td></tr>
                <tr className="cc-click" onClick={() => setSrcOpen({ id: "tasks", label: "Việc giao trong kỳ", src: { kind: "tasks", rows: tasks.items } })}><td>Tỷ lệ giao việc → bàn giao</td><td>{bk.assign2hand.value == null ? "Chưa đủ dữ liệu" : pctS(bk.assign2hand.value, 0)}</td></tr>
                <tr><td>Bàn giao đúng hạn</td><td>{bk.onTime.value == null ? "Chưa đủ dữ liệu" : pctS(bk.onTime.value, 0)}</td></tr>
                <tr><td>Bàn giao được duyệt</td><td>{approvedN}{handed.length ? ` / ${handed.length}` : ""}</td></tr>
                <tr><td>Rescue hoàn tất</td><td>{bk.rescue.of ? `${bk.rescue.value} / ${bk.rescue.of}` : "0"}</td></tr>
                <tr title={bk.collab.def}><td><b>Nhóm phối hợp thật (7 ngày)</b> – ≥ 2 người cùng làm</td><td><b>{bk.collab.value}</b></td></tr>
                <tr title={bk.groupActivated.def}><td>Nhóm đã kích hoạt (từng có ≥ 2 người cùng làm)</td><td>{bk.groupActivated.value}{groups.length ? ` / ${groups.length}` : ""}</td></tr>
                <tr><td>North Star (nhóm có ít nhất 1 bàn giao được duyệt)</td><td>{bk.north.value ?? "—"}</td></tr>
              </tbody></table></div>
          </div>
        </Box>
        <Box n="07" title="Workspace & gói dịch vụ" right={<button className="dz-more" onClick={() => go("spaces")}>Chi tiết</button>}>
          <div className="dz-ws">
            <div><p className="dz-sub">Số lượng workspace theo loại</p>
              <div className="dz-vbar">{byKind.map(x => <div key={x.k}><span style={{ height: `${Math.max(3, (x.n / kMax) * 100)}%`, background: x.c }}><b>{x.n}</b></span></div>)}</div><div className="dz-vlab">{byKind.map(x => <small key={x.k}>{x.t}</small>)}</div>
              <small className="dz-foot">{wsR.filter(r => r.activity === "active").length} đang hoạt động · {wsR.filter(r => r.activity === "risk").length} có nguy cơ · {wsR.filter(r => r.activity === "stopped").length} ngừng dùng</small></div>
            <div><p className="dz-sub">Gói dịch vụ (theo workspace)</p>
              <table className="dz-tbl"><thead><tr><th>Gói</th><th>Số lượng</th><th>Tỷ lệ</th></tr></thead>
                <tbody>{plansRow.map(r => <tr key={r.t}><td>{r.t === "free" ? "Free" : r.t === "plus" ? "Plus" : "Pro"}</td><td>{nf(r.n)}</td><td>{groups.length ? pctS((r.n / groups.length) * 100) : "—"}</td></tr>)}</tbody></table></div>
            <div className="dz-rev"><Ic n="coins" size={30} stroke={1.6} />
              <small>Doanh thu (tháng)</small>
              {!canRevenue ? <b className="dz-na">Không có quyền xem</b> : <><b>{revNow ? `${nf(revNow)} đ` : !payEnabled ? "Chưa thu phí" : "0 đ"}</b><Delta v={chg(revNow, revPrev)} prevZero={revPrev === 0} cur={revNow} /></>}
              <p><span>Giao dịch thành công</span><b>{canRevenue ? nf(txOk) : "—"}</b></p>
              <p><span>Giao dịch lỗi</span><b className={fin.failed ? "bad" : ""}>{canRevenue ? nf(fin.failed) : "—"}</b></p>
            </div>
          </div>
        </Box>
      </div>

      {/* 08 */}
      <Box n="08" title="Hạ tầng, cảnh báo & hoạt động gần đây" right={<button className="dz-more" onClick={() => go("actions")}>Xem tất cả →</button>}>
        <div className="dz-row r5">
          <div className="dz-col"><h3>Tình trạng hệ thống</h3>
            {health.map(r => { const [cls, t] = HEALTH_SHOW[r.status] || ["info", r.status]; return <p key={r.k} className="dz-hl" title={r.detail}><Ic n={cls === "ok" ? "check" : cls === "info" ? "info" : "alert"} size={16} className={cls} /><span>{r.name}</span><b className={cls}>{t}</b></p>; })}
            <button className="dz-link" onClick={() => go("monitor")}>Hạ tầng & hiệu năng →</button>
          </div>
          <div className="dz-col"><h3>Action Center (cần xử lý)</h3>
            {alertRows.map(a => <button key={a.k} className="dz-al" onClick={() => go(a.tab)}><Ic n={a.lvl === "info" ? "info" : "alert"} size={16} className={a.lvl} /><span>{a.t}{a.owner ? <small> · {a.owner}</small> : null}</span><u className={a.tag[0]}>{a.tag[1]}</u><Ic n="chevronR" size={14} /></button>)}
            {!alertRows.length && <p className="dz-hl"><Ic n="check" size={16} className="ok" /><span>Không có việc cần xử lý</span></p>}
          </div>
          <div className="dz-col"><h3>Hoạt động gần đây</h3>
            {recent.map((r, i) => <button key={i} className="dz-ac" onClick={r.go || undefined} disabled={!r.go}><Ic n={r.ic} size={16} className={r.cls} /><time>{hm(r.at)}</time><span>{r.t}</span></button>)}
            {!recent.length && <p className="cc-nodata">Chưa có hoạt động.</p>}
          </div>
        </div>
      </Box>
    </div>
  );
}
