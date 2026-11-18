// ONTA Admin Control Center V4.0 – Trung tâm điều hành, Live Monitor, Action Center, Bảo mật & Audit, Chất lượng dữ liệu,
// Mức sử dụng tính năng. Chỉ dữ liệu thật; không có mẫu → "Chưa đo được" / "Chưa đo" kèm lý do, không hiện số minh hoạ.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { formatDateTime } from "../lib/date.js";
import { Period, Chart } from "./AdminCenter.jsx";
import { EVENTS, LABEL } from "../lib/journey.js";
import { BIZ_EVENTS } from "../lib/bizMetrics.js";
import { APP_VERSION } from "../lib/tracker.js";

/**
 * Tự kiểm tra ghi nhận hoạt động trên hệ thống đang chạy: ghi 1 sự kiện thử (đứng tên admin – nội bộ, không tính vào người dùng thực)
 * vào "journey" và "presence", rồi đọc lại. Cho biết chính xác khâu nào hỏng thay vì để màn hình trống.
 */
export function TrackingSelfTest() {
  const { backend, user } = useApp();
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const out = [];
    const now = Date.now(), at = new Date(now).toISOString(), sid = `selftest${now.toString(36)}`;
    const step = async (name, fn) => { try { const m = await fn(); out.push({ name, ok: true, m }); return true; } catch (e) { out.push({ name, ok: false, m: e?.code || e?.message || String(e) }); return false; } };
    await step("Ghi sự kiện hành trình (journey)", () => backend.logJourney({ e: "click", sid, at, dev: "d", src: "direct", path: "/admin", meta: "admin_selftest", uid: user.id, v: APP_VERSION }).then(() => "Firestore chấp nhận"));
    await step("Ghi heartbeat phiên (presence)", () => backend.savePresence?.({ sid, uid: user.id, area: "admin", page: "/admin", feature: "Admin", lastEvent: "click:admin_selftest", lastAt: at, startedAt: at, dev: "d", br: "Chrome", state: "ended" }).then(() => "Firestore chấp nhận"));
    await step("Đọc lại sự kiện vừa ghi", async () => { const list = await backend.adminListJourney(new Date(now - 120000).toISOString(), 500); if (!list.some(e => e.sid === sid)) throw new Error("Ghi xong nhưng không đọc lại được"); return "Đọc lại được"; });
    await step("Hoạt động thật của người dùng (7 ngày)", async () => {
      const list = (await backend.adminListJourney(new Date(now - 7 * 86400000).toISOString(), 20000)).filter(e => !String(e.sid).startsWith("selftest") && e.uid !== user.id);
      const signed = list.filter(e => e.uid);
      const lastAt = list.reduce((m, e) => (e.at > m ? e.at : m), "");
      if (!list.length) throw new Error("0 sự kiện từ người khác trong 7 ngày – nếu có người đăng ký trong 7 ngày qua thì việc ghi đang hỏng ở trình duyệt người dùng");
      return `${list.length} sự kiện · ${new Set(list.map(e => e.sid)).size} phiên · ${new Set(signed.map(e => e.uid)).size} người đã đăng nhập · gần nhất ${formatDateTime(lastAt)}`;
    });
    setRes({ at, out }); setBusy(false);
  };
  return (
    <section className="cc-card v4-selftest">
      <div className="v4-sec-h"><h3>Kiểm tra ghi nhận hoạt động (trên hệ thống thật)</h3><button className="ad-btn primary" disabled={busy} onClick={run}>{busy ? "Đang kiểm tra…" : "Chạy kiểm tra"}</button></div>
      <p className="cc-note">Ghi 1 sự kiện thử đứng tên bạn (tài khoản nội bộ – không tính vào số liệu người dùng thực), đọc lại, rồi đếm hoạt động thật của người khác trong 7 ngày. Dùng khi màn hình báo “chưa có lượt truy cập” để biết hỏng ở khâu nào.</p>
      {res && <div className="ad-table-w"><table className="ad-table"><tbody>{res.out.map(s => <tr key={s.name}><td><b>{s.name}</b></td><td><span className={`cc-sev ${s.ok ? "ok" : "bad"}`}>{s.ok ? "Đạt" : "Lỗi"}</span></td><td>{s.m}</td></tr>)}</tbody></table><small className="cc-sub">Chạy lúc {formatDateTime(res.at)} · phiên bản {APP_VERSION}</small></div>}
    </section>
  );
}
import { AREAS, areaOf, liveSummary, featureOf, DEVICE, STATE_LABEL, dur, ONLINE_MS, HEARTBEAT_MS } from "../lib/live.js";
import { ROLES, MATRIX, ROLE_IDS, GRANTABLE, CAPS, cellLabel } from "../lib/adminRoles.js";
import { execKpis, usageEffect, dauWauMau, trendSeries, cohortRetention, workspaceStatus, userHealth, featureUsage, dropoffs, finance, healthRows, HEALTH_LABEL, actionItems, dataQuality, REGISTRY_BIZ, SPEC_EVENTS, progressMap, MILESTONES, NEXT_HINT, workspaceStages, taskBreakdown, activityLog, activeIn, workspaceAttrs, kpiState, DQ_LABEL, DQ_HINT } from "../lib/adminInsights.js";

const DAY = 86400000;
const vnd = n => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
const num = v => (v == null ? "Chưa đo được" : v.toLocaleString("vi-VN"));
const pctS = v => (v == null ? "Chưa đo được" : `${String(v).replace(".", ",")}%`);
export const who = (uid, sid) => (uid ? `User #${uid.slice(0, 5)}` : `Khách #${String(sid || "?").slice(0, 4)}`);
const hhmm = iso => { const d = new Date(iso); const today = new Date().toDateString() === d.toDateString(); return today ? d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : formatDateTime(iso); };
const SEV = { ok: "ok", warn: "warn", bad: "bad", nomon: "info", none: "info", na: "info", info: "info" };
const EV_GROUPS = [
  ["", "Mọi loại sự kiện"], ["access", "Truy cập", ["visit", "page", "dashboard", "space_pick"]], ["auth", "Đăng ký & đăng nhập", ["signup_open", "signup_ok", "signup_fail", "login_open", "login_ok", "login_fail", "logout"]],
  ["work", "Nhóm & công việc", ["group_create", "group_join", "group_join_request", "group_fail", "task_create"]], ["pay", "Bảng giá & thanh toán", ["pricing_view", "plan_pick", "checkout_start", "checkout_qr", "pay_ok"]],
  ["rescue", "Rescue", ["rescue_alert", "rescue_detail", "rescue_option", "rescue_done"]], ["err", "Lỗi", ["js_error", "fs_error"]], ["other", "Bấm nút & góp ý", ["click", "feedback"]]
];

/** Kiểm tra các API máy chủ (dùng chung Tổng quan và Giám sát). */
export function useServiceHealth() {
  const [svc, setSvc] = useState({});
  useEffect(() => {
    const check = async (k, url, ok) => { try { const r = await fetch(url); const j = await r.json().catch(() => ({})); setSvc(h => ({ ...h, [k]: ok(j, r) ? "ok" : "warn" })); } catch { setSvc(h => ({ ...h, [k]: "bad" })); } };
    check("pay", "/api/sepay-webhook", j => j.ready);
    check("mail", "/api/daily-nudges?mode=status", j => j.configured !== false);
    check("users", "/api/admin-users", j => j.ready);
  }, []);
  return svc;
}

function Sec({ n, title, tag, tagCls = "", children, more, onMore }) {
  return (
    <section className="v4-sec">
      <div className="v4-sec-h"><h2>{n} / {title}</h2>{tag && <span className={`v4-tag ${tagCls}`}>{tag}</span>}</div>
      {children}
      {more && <button className="v4-more" onClick={onMore}>{more} →</button>}
    </section>
  );
}
function Stat({ label, value, sub, warn }) { return <div className={`v4-stat ${warn ? "warn" : ""}`}><small>{label}</small><b>{value}</b>{sub && <span>{sub}</span>}</div>; }
function Bars({ rows, total, unit = "phiên" }) {
  const max = Math.max(1, ...rows.map(r => r[1]));
  return <div className="v4-bars">{rows.map(([k, v]) => <div key={k} className="v4-bar"><p><span>{k}</span><b>{v} {unit}</b></p><i><em style={{ width: `${(v / max) * 100}%` }} /></i></div>)}{!rows.length && <p className="cc-nodata">{total}</p>}</div>;
}

/** Khối Live dùng trong Tổng quan và Live Monitor. */
function LiveBlock({ live, compact }) {
  const [view, setView] = useState("area");
  // 0 phiên phải giải thích được: phiên gần nhất lúc nào, và phiên của admin (nội bộ) đã bị loại khỏi "Người dùng thực"
  const lastReal = live.rows[0]?.lastAt;
  const mins = lastReal ? Math.round((Date.now() - Date.parse(lastReal)) / 60000) : null;
  const empty = `Không có phiên nào đang mở trong tập dữ liệu này. ${lastReal ? `Phiên gần nhất cách đây ${mins < 60 ? `${mins} phút` : `${Math.round(mins / 60)} giờ`} (${formatDateTime(lastReal)}).` : "Không có phiên nào trong 6 giờ qua."} Phiên của bạn là tài khoản nội bộ nên không được tính – chọn “Tất cả” để thấy. Người dùng chỉ hiện ở đây khi đang mở ONTA bản mới trên màn hình.`;
  return (
    <>
      <div className="v4-stats two">
        <Stat label="Phiên đang hoạt động" value={live.sessions} sub={`Heartbeat trong ${String(ONLINE_MS / 60000).replace(".", ",")} phút qua`} />
        <Stat label="Người dùng đăng nhập" value={live.users} sub={`UID duy nhất trong ${live.sessions} phiên · ${live.guests} phiên khách`} />
      </div>
      <div className="v4-toggle"><button className={view === "area" ? "on" : ""} onClick={() => setView("area")}>Đang ở trang nào</button><button className={view === "feature" ? "on" : ""} onClick={() => setView("feature")}>Đang sử dụng gì</button></div>
      {view === "area" ? <Bars rows={live.byArea.map(([a, n]) => [AREAS[a] || a, n])} total={empty} /> : <Bars rows={live.byFeature.slice(0, compact ? 6 : 30)} total={empty} />}
      <p className="v4-foot">Trạng thái là lần quan sát gần nhất (trang, chức năng, tên sự kiện), không phải nội dung người dùng đang nhập. Một tài khoản có thể mở nhiều phiên.</p>
    </>
  );
}

// ===================== 1.1 Tổng quan – Trung tâm điều hành =====================
export function ExecOverview(p) {
  const { users, journey, stream, biz, groups, plans, groupEvents, presence, keepSession, keepJourney, feedback, orders, payments, logs, sync, authCount, svc, days, setDays, segInfo, onSync, syncing, go, stats, effectivePlan, payEnabled, canRevenue } = p;
  const now = Date.now();
  const from = new Date(now - days * DAY).toISOString(), to = new Date(now + 1).toISOString();
  const ex = useMemo(() => execKpis({ users, journey, biz, days, now }), [users, journey, biz, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState("");
  const [area, setArea] = useState("");
  const [evg, setEvg] = useState("");
  const live = useMemo(() => liveSummary(presence, now, keepSession), [presence, keepSession, p.tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const eff = usageEffect(ex.biz);
  const dwm = useMemo(() => dauWauMau(journey, biz, now), [journey, biz]); // eslint-disable-line react-hooks/exhaustive-deps
  const uh = useMemo(() => userHealth({ users, journey, biz, now }), [users, journey, biz]); // eslint-disable-line react-hooks/exhaustive-deps
  const trend = useMemo(() => trendSeries({ journey, biz, users, days, now }), [journey, biz, users, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const coh = useMemo(() => cohortRetention({ journey, biz, users, weeks: 6, now }), [journey, biz, users]); // eslint-disable-line react-hooks/exhaustive-deps
  const ws = useMemo(() => workspaceStatus({ groups, biz, groupEvents, now }), [groups, biz, groupEvents]); // eslint-disable-line react-hooks/exhaustive-deps
  const drops = useMemo(() => dropoffs(journey, { from, to }, biz), [journey, biz, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const feats = useMemo(() => featureUsage({ journey, biz, from, to }), [journey, biz, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const fin = finance({ groups, plans, effectivePlan, orders: canRevenue ? orders : null, payments, from, now });
  const health = healthRows({ journey, svc, sync, payEnabled, now });
  const acts = p.acts || actionItems({ users, biz, journey, sync, feedback, payments: canRevenue ? payments : null, plansExpiring: stats?.expiring || 0, logs, authCount, now });
  const srcErr = p.srcErr || {};
  const K = useMemo(() => execKpis({ users, journey, biz, days, now, alerts: acts.length, groups }), [users, journey, biz, days, acts.length, groups]); // eslint-disable-line react-hooks/exhaustive-deps
  const { top, tiers } = K;
  const wsSt = useMemo(() => workspaceStages({ groups, biz, now }), [groups, biz]); // eslint-disable-line react-hooks/exhaustive-deps
  const wsA = useMemo(() => workspaceAttrs({ groups, biz, from, to }), [groups, biz, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const tasks = useMemo(() => taskBreakdown({ biz, from, to, now }), [biz, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const dq = useMemo(() => dataQuality({ journey, biz, users, authCount, sync, now, srcErr }), [journey, biz, users, authCount, sync, srcErr]); // eslint-disable-line react-hooks/exhaustive-deps
  // Bảng dữ liệu gốc của KPI đang mở (mỗi con số đều truy ngược được)
  const [srcOpen, setSrcOpen] = useState(null);
  const nameOf = uid => { const u = users.find(x => x.id === uid); return u ? (p.masked ? `User #${uid.slice(0, 5)}` : u.name || u.email || uid) : `User #${String(uid).slice(0, 5)}`; };
  const gName = bid => groups.find(g => g.bid === bid)?.name || bid;
  // Giá trị hiển thị: nguồn cần dùng đọc lỗi → "Lỗi dữ liệu", không bao giờ hiện 0
  const show = c => { const s = kpiState(c.value, c.needs || [], srcErr); return s.state === "error" ? { v: "Lỗi dữ liệu", err: s.err } : { v: c.unit === "pct" ? pctS(c.value) : num(c.value) }; };
  const inactive7 = useMemo(() => { const a = activeIn(activityLog(journey, biz), now - 7 * DAY, now + 1); return users.filter(u => u.createdAt && Date.parse(u.createdAt) + 7 * DAY <= now && !a.has(u.id)).length; }, [users, journey, biz]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = top.find(c => c.id === open);
  const evNames = EV_GROUPS.find(g => g[0] === evg)?.[2];
  const rows = stream.filter(keepJourney).filter(e => (!area || areaOf(e.path, Boolean(e.uid)) === area) && (!evNames || evNames.includes(e.e)) && (evg === "other" || evg === "access" || e.e !== "click" || evg === "")).slice(0, 12);
  const stale = !sync || now - Date.parse(sync.at) > DAY;
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>Trung tâm điều hành</h1><p>Số liệu thật của ONTA · {segInfo}</p></div><Period days={days} setDays={setDays} /></div>
      <div className="v4-info">
        <b>ⓘ Kỳ phân tích: {days} ngày · {segInfo}</b>
        <span>KPI tính trong kỳ. Thông tin Live dùng trạng thái phiên hiện tại (heartbeat), không chịu ảnh hưởng của bộ lọc kỳ phân tích.</span>
        <span>{sync ? <>Sự kiện nghiệp vụ đồng bộ lúc <b>{formatDateTime(sync.at)}</b> · {sync.scanned} sự kiện từ dữ liệu thật</> : "Sự kiện nghiệp vụ chưa đồng bộ."} <button className="ad-btn ghost sm" onClick={onSync} disabled={syncing}>{syncing ? "Đang đồng bộ…" : "↻ Đồng bộ lại"}</button></span>
      </div>
      {stale && <div className="ad-error">Báo cáo chưa hoàn tất: nguồn sự kiện nghiệp vụ {sync ? "đã hơn 24 giờ chưa đồng bộ" : "chưa đồng bộ"} – các KPI nghiệp vụ có thể thiếu hoạt động mới.</div>}

      <Sec n="01" title="Chỉ số điều hành" tag={`${days} ngày · so với ${days} ngày trước`} tagCls="green">
        <div className="v4-stats">
          {top.map(c => { const s = show(c); return (
            <button key={c.id} className={`v4-stat btn ${open === c.id ? "on" : ""} ${s.err ? "err" : c.bad && c.value ? "warn" : ""}`} onClick={() => setOpen(open === c.id ? "" : c.id)} aria-expanded={open === c.id}>
              <small>{c.label}</small><b>{s.v}</b><span>{s.err ? `Đọc dữ liệu lỗi (${s.err}) – không phải bằng 0` : c.sub}</span>
              {!s.err && c.change != null && <em className={`v4-delta ${c.change > 0 ? "up" : c.change < 0 ? "down" : ""}`}>{c.change > 0 ? "▲ +" : c.change < 0 ? "▼ " : "= "}{c.change} so với kỳ trước ({c.prev})</em>}
            </button>
          ); })}
        </div>
        <h3 className="v4-h3">Phân tầng người dùng trong kỳ – một người có thể thuộc nhiều tầng</h3>
        <div className="v4-tiers">
          {tiers.map(c => { const s = show(c); return <button key={c.id} className={`v4-tier ${srcOpen?.id === c.id ? "on" : ""}`} onClick={() => setSrcOpen(srcOpen?.id === c.id ? null : c)}><small>{c.label}</small><b>{s.v}</b><span>{s.err ? "Lỗi dữ liệu" : c.sub}</span></button>; })}
        </div>
        {cur && <div className="bz-def"><dl><dt>Định nghĩa</dt><dd>{cur.def}</dd><dt>Công thức</dt><dd>{cur.formula}</dd><dt>Kỳ đo</dt><dd>{cur.id === "total" || cur.id === "inactive30" ? "Tính tới hiện tại" : `${days} ngày gần nhất, so với ${days} ngày liền trước`} · {segInfo}</dd></dl>
          <div className="cc-actions">{cur.src && <button className="ad-btn primary" onClick={() => setSrcOpen(cur)}>Xem dữ liệu gốc ({cur.src.rows?.length ?? cur.src.ids?.length ?? 0}) →</button>}<button className="ad-btn ghost" onClick={() => go(cur.tab, cur.filter ? { f: cur.filter } : {})}>Mở trang liên quan →</button></div></div>}
        {srcOpen && <SourceTable kpi={srcOpen} nameOf={nameOf} gName={gName} go={go} onClose={() => setSrcOpen(null)} />}
      </Sec>

      <div className="v4-split">
        <Sec n="02" title="Người dùng đang làm gì?" tag="Live" tagCls="green" more="Mở Live Monitor" onMore={() => go("live")}>
          <LiveBlock live={live} compact />
        </Sec>
        <Sec n="03" title="Vấn đề cần xử lý" tag={acts.length ? `${acts.length} mục` : "Ổn"} tagCls={acts.some(a => a.level === "bad") ? "red" : acts.length ? "amber" : "green"} more="Mở Action Center" onMore={() => go("actions")}>
          <div className="v4-acts">
            {acts.slice(0, 7).map(a => <button key={a.key} className={`v4-act ${a.level}`} onClick={() => go(a.tab)}><span><b>{a.title}</b><small>{a.cause}</small></span><strong>{a.count}</strong><i>›</i></button>)}
            {!acts.length && <p className="cc-ok">Không có việc cần xử lý: không có lỗi, đăng nhập thất bại bất thường, ticket chờ, dữ liệu lệch hay giao dịch lỗi.</p>}
          </div>
        </Sec>
      </div>

      <Sec n="04" title="Xu hướng sử dụng nền tảng" tag={days > 30 ? "Theo tuần" : "Theo ngày"}>
        <div className="v4-stats">
          <Stat label="DAU" value={dwm.dau} sub="Người có thao tác trong 24 giờ – không phải số online" />
          <Stat label="WAU / MAU" value={`${dwm.wau} / ${dwm.mau}`} sub="Có thao tác trong 7 / 30 ngày" />
          <Stat label="Tỷ lệ kích hoạt" value={pctS(ex.biz.activation.value)} sub={ex.biz.activation.note ? `Tạo / vào nhóm trong 7 ngày đầu · ${ex.biz.activation.note}` : "Tạo / vào nhóm trong 7 ngày đầu"} />
        </div>
        <div className="cc-card v4-charts">{trend.some(d => d.active || d.signups) ? <Chart data={trend} keys={[{ key: "active", label: "Người hoạt động (có thao tác)", color: "#2563eb" }, { key: "signups", label: "Đăng ký mới", color: "#16a34a" }]} /> : <p className="cc-nodata">Chưa có đăng ký hay thao tác nào trong kỳ.</p>}</div>
      </Sec>

      <Sec n="05" title="Giá trị sử dụng ONTA" tag={`Việc giao trong ${days} ngày`}>
        <div className="v4-stats">
          <Stat label="Nhóm có giao việc" value={srcErr.biz ? "Lỗi dữ liệu" : wsA.attrs.find(a => a.k === "hasAssign").n} sub={`trên ${groups.length} nhóm / workspace`} />
          <button className="v4-stat btn" onClick={() => setSrcOpen({ id: "tasks", label: "Việc giao trong kỳ", src: { kind: "tasks", rows: tasks.items } })}><small>Tỷ lệ bàn giao</small><b>{srcErr.biz ? "Lỗi dữ liệu" : pctS(ex.biz.assign2hand.value)}</b><span>{ex.biz.assign2hand.value == null ? "Chưa có việc được giao trong kỳ" : `${ex.biz.assign2hand.num}/${ex.biz.assign2hand.n} việc giao trong kỳ đã có bàn giao · bấm xem từng việc`}</span></button>
          <Stat label="Bàn giao được duyệt" value={num(ex.biz.north.value)} sub="Nhóm có việc bàn giao được duyệt (North Star)" />
          <Stat label="Rescue hoàn tất" value={num(ex.biz.rescue.value)} sub={`trên ${ex.biz.rescue.of} hồ sơ mở trong kỳ`} />
        </div>
        <div className="cc-grid2 v4-charts">
          <div className="cc-card"><h3>{tasks.total} việc giao trong kỳ đang ở đâu</h3>
            {tasks.total ? <Bars rows={tasks.rows.filter(r => r.n).map(r => [r.label, r.n])} unit="việc" /> : <p className="cc-nodata">Chưa có việc nào được giao trong {days} ngày.</p>}
            {tasks.total > 0 && <button className="v4-more" onClick={() => setSrcOpen({ id: "tasks", label: "Việc giao trong kỳ", src: { kind: "tasks", rows: tasks.items } })}>Xem {tasks.total} việc: trạng thái, hạn, lý do chưa hoàn tất →</button>}
            <small className="v4-src">Cohort: việc được giao trong kỳ, tình trạng tính tới hiện tại. Việc chưa đến hạn chưa bàn giao không phải là thất bại. “Đang thực hiện” chưa đo được vì ONTA chưa lưu thời điểm đổi trạng thái việc.</small>
          </div>
          <div className="cc-card"><h3>Đặc điểm của {groups.length} nhóm / workspace</h3>
            {groups.length ? <Bars rows={wsA.attrs.map(a => [a.label, a.n])} unit="nhóm" /> : <p className="cc-nodata">Chưa có nhóm nào.</p>}
            {groups.length > 0 && <button className="v4-more" onClick={() => setSrcOpen({ id: "ws", label: "Đặc điểm từng workspace", src: { kind: "wsattrs", rows: wsA.rows } })}>Xem từng nhóm →</button>}
            <small className="v4-src">Các đặc điểm có thể cùng lúc đúng (một nhóm đã có phê duyệt vẫn có thể đang không hoạt động), nên tổng các dòng lớn hơn số nhóm. “Đang hoạt động” = có thao tác chủ động của người dùng trong {days} ngày.</small>
          </div>
        </div>
      </Sec>

      <Sec n="06" title="Người dùng đi tới đâu & ai đã ngừng dùng" more="Xem từng người dừng ở đâu" onMore={() => go("journey")}>
        <div className="v4-stats">
          <button className="v4-stat btn" onClick={() => go("users", { f: "not_activated" })}><small>Đăng ký nhưng chưa kích hoạt</small><b>{uh.notActivated.length}</b><span>Đủ 7 ngày, chưa tạo / vào nhóm · bấm để xem</span></button>
          <button className="v4-stat btn" onClick={() => go("retention")}><small>Không hoạt động 7 ngày</small><b>{inactive7}</b><span>Tài khoản ≥ 7 ngày tuổi, không thao tác 7 ngày</span></button>
          <button className="v4-stat btn" onClick={() => go("users", { f: "inactive" })}><small>Không hoạt động 30 ngày</small><b>{uh.inactive30.length}</b><span>Tài khoản ≥ 30 ngày tuổi · bấm để xem</span></button>
          <button className="v4-stat btn" onClick={() => go("retention")}><small>Quay lại</small><b>{uh.returned.length}</b><span>Thao tác lại sau ≥ 14 ngày gián đoạn</span></button>
          <button className="v4-stat btn" onClick={() => go("retention")}><small>Giữ chân D7 (tuần gần nhất đủ dữ liệu)</small><b>{pctS([...coh].reverse().find(c => c.d7 != null)?.d7 ?? null)}</b><span>Cohort theo tuần đăng ký · xem bảng đầy đủ</span></button>
          <button className="v4-stat btn" onClick={() => go("spaces")}><small>Workspace ngừng 30 ngày</small><b>{wsSt.stopped}</b><span>trên {groups.length} nhóm / workspace</span></button>
        </div>
        <h3 className="v4-h3">Mỗi mốc có bao nhiêu người, dừng lại ở đâu</h3>
        <UsageProgress users={users} journey={journey} biz={biz} days={days} go={go} compact />
      </Sec>

      <Sec n="07" title="Dòng hoạt động gần đây" tag="Gần thời gian thực" more="Xem hành trình đầy đủ" onMore={() => go("journey")}>
        <div className="v4-filters">
          <select value={area} onChange={e => setArea(e.target.value)}><option value="">Tất cả khu vực</option>{Object.entries(AREAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select value={evg} onChange={e => setEvg(e.target.value)}>{EV_GROUPS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </div>
        <div className="v4-feed">
          {rows.map((e, i) => (
            <button key={`${e.at}${i}`} className="v4-feed-row" onClick={() => e.uid && go("users", { u: e.uid })} disabled={!e.uid}>
              <p><b>{who(e.uid, e.sid)}</b><time>{hhmm(e.at)}</time></p>
              <span>{LABEL[e.e] || e.e}{e.meta ? ` · ${e.meta}` : ""} · {AREAS[areaOf(e.path, Boolean(e.uid))]}</span>
              <code>{e.e}{e.err ? ` · ${e.err}` : ""}</code>
            </button>
          ))}
          {!rows.length && <p className="cc-nodata">Chưa có sự kiện phù hợp bộ lọc.</p>}
        </div>
      </Sec>

      <Sec n="08" title="Điểm bỏ dở & tính năng đang được dùng" more="Mở Mức sử dụng tính năng" onMore={() => go("features")}>
        <div className="cc-grid2">
          <div className="cc-card"><h3>Hành trình bỏ dở</h3>
            {drops.map(d => <p key={d.id} className="cc-row"><span>{d.name}{d.measured && d.worst ? <small className="cc-sub">Rơi nhiều nhất: {d.worst.at} ({d.worst.lost}%)</small> : null}</span>{d.measured ? <b>{d.drop}% bỏ dở <small>({d.start - d.done}/{d.start}{d.byCount ? " lượt" : ""})</small></b> : <b className="v4-na" title={d.why}>Chưa đo<small className="cc-sub">{d.why}</small></b>}</p>)}
          </div>
          <div className="cc-card"><h3>Tính năng (người dùng duy nhất · lượt)</h3>
            {feats.filter(f => f.users).sort((a, b) => b.users - a.users).slice(0, 8).map(f => <p key={f.id} className="cc-row"><span>{f.name} <small className="cc-sub">{f.area}</small></span><b>{f.users} người · {f.uses} lượt</b></p>)}
            {!feats.some(f => f.users) && <p className="cc-nodata">Chưa có lượt dùng tính năng trong kỳ.</p>}
          </div>
        </div>
      </Sec>

      <Sec n="09" title="Gói dịch vụ & tài chính" more={canRevenue ? "Mở Gói & thanh toán" : ""} onMore={() => go("billing")}>
        <div className="v4-stats">
          <Stat label="Workspace theo gói" value={`${fin.byPlan.free} · ${fin.byPlan.plus} · ${fin.byPlan.pro}`} sub="Free · Plus · Pro" />
          <Stat label="Lượt nâng cấp trong kỳ" value={fin.noAccess ? "Không có quyền" : num(fin.upgrades)} sub="Đơn thanh toán thành công" />
          <Stat label="MRR" value={fin.noAccess ? "Không có quyền" : fin.mrr == null ? "Chưa có doanh thu" : vnd(fin.mrr)} sub="Chỉ từ đơn đã thanh toán thật, chia đều theo số tháng" />
          <Stat label="Giao dịch lỗi" value={fin.noAccess ? "Không có quyền" : num(fin.failed)} sub="Chuyển thiếu / không khớp mã trong kỳ" warn={fin.failed > 0} />
        </div>
      </Sec>

      <Sec n="10" title="Sức khỏe hệ thống & dữ liệu" more="Mở Hạ tầng & lỗi" onMore={() => go("monitor")}>
        <HealthTable rows={health} />
      </Sec>
      <div className="v4-status">
        <span>Dữ liệu cập nhật: {sync ? formatDateTime(sync.at) : "chưa đồng bộ"} · sự kiện trình duyệt gần nhất: {journey.length ? formatDateTime(journey.reduce((m, e) => (e.at > m ? e.at : m), "")) : "chưa có"}</span>
        <button className={`v4-dq ${dq.some(c => c.status === "bad") ? "bad" : dq.some(c => c.status === "warn") ? "warn" : "ok"}`} onClick={() => go("data")}>Chất lượng dữ liệu: {dq.some(c => c.status === "bad") ? "Có lỗi" : dq.some(c => c.status === "warn") ? `${dq.filter(c => c.status === "warn").length} mục cần kiểm tra` : "Đạt"} →</button>
      </div>
    </div>
  );
}

/** Dữ liệu gốc của một KPI: danh sách UID / tài khoản / workspace / nhiệm vụ đã tạo nên con số. */
const TASK_LABEL = { approved: ["ok", "Đã duyệt"], changes: ["warn", "Bị yêu cầu sửa"], waiting: ["info", "Chờ duyệt"], overdue: ["bad", "Quá hạn"], notdue: ["info", "Chưa đến hạn"], nodue: ["info", "Không có hạn"] };
function SourceTable({ kpi, nameOf, gName, go, onClose }) {
  const src = kpi.src || {};
  const rows = src.rows || src.ids || [];
  return (
    <div className="cc-card v4-source">
      <div className="v4-sec-h"><h3>Dữ liệu gốc: {kpi.label} ({rows.length})</h3><button className="ad-btn ghost" onClick={onClose}>Đóng</button></div>
      <div className="ad-table-w"><table className="ad-table">
        {src.kind === "people" && <><thead><tr><th>Người dùng</th><th>Số thao tác hợp lệ</th><th>Lần cuối</th><th>Chức năng đã dùng</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.uid} className="cc-click" onClick={() => go("users", { u: r.uid })}><td><b>{nameOf(r.uid)}</b><small className="cc-sub"><code>{r.uid}</code></small></td><td>{r.n}</td><td>{formatDateTime(r.last)}</td><td>{r.feats.join(" · ")}</td></tr>)}</tbody></>}
        {src.kind === "users" && <><thead><tr><th>Người dùng</th><th>Ngày tạo tài khoản</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.uid} className="cc-click" onClick={() => go("users", { u: r.uid })}><td><b>{nameOf(r.uid)}</b><small className="cc-sub"><code>{r.uid}</code></small></td><td>{r.at ? formatDateTime(r.at) : "—"}</td></tr>)}</tbody></>}
        {src.kind === "workspaces" && <><thead><tr><th>Workspace</th><th>Mã</th></tr></thead>
          <tbody>{rows.map(id => <tr key={id}><td><b>{gName(id)}</b></td><td><code>{id}</code></td></tr>)}</tbody></>}
        {src.kind === "wsattrs" && <><thead><tr><th>Workspace</th><th>Có giao việc</th><th>Có bàn giao</th><th>Có phê duyệt</th><th>Hoạt động trong kỳ</th><th>Thao tác chủ động gần nhất</th><th>Số việc</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.g.bid}><td><b>{r.g.name || r.g.bid}</b><small className="cc-sub">{r.g.kind === "project" ? "Education" : r.g.kind}</small></td>{["hasAssign", "hasHandover", "hasApproval", "active"].map(k => <td key={k} className={r[k] ? "v4-yes" : "v4-no"}>{r[k] ? "Có" : "Không"}</td>)}<td>{r.lastActor ? formatDateTime(r.lastActor) : "—"}</td><td>{r.tasks}</td></tr>)}</tbody></>}
        {src.kind === "tasks" && <><thead><tr><th>Nhiệm vụ</th><th>Workspace</th><th>Người được giao</th><th>Người giao</th><th>Hạn</th><th>Trạng thái</th><th>Số lần bàn giao</th><th>Lý do chưa hoàn tất</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.task}><td><code>{r.task.split("_").pop()}</code><small className="cc-sub">giao {formatDateTime(r.assignedAt)}</small></td><td>{gName(r.workspaceId)}</td><td>{r.assignee ? nameOf(r.assignee) : "—"}</td><td>{r.by ? nameOf(r.by) : <span className="v4-na">Không rõ</span>}</td><td>{r.due || "—"}</td><td><span className={`cc-sev ${TASK_LABEL[r.state][0]}`}>{TASK_LABEL[r.state][1]}</span></td><td>{r.handovers}</td><td>{r.reason}</td></tr>)}</tbody></>}
      </table></div>
      {!rows.length && <p className="cc-nodata">Không có bản ghi nào tạo nên con số này.</p>}
      <p className="v4-foot">Đây là các bản ghi gốc dùng để tính KPI. Mỗi nhiệm vụ tính 1 lần dù bàn giao nhiều lần. Người giao “Không rõ” = việc Work cũ chưa lưu người tạo – không đoán.</p>
    </div>
  );
}

function HealthTable({ rows }) {
  return (
    <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Hệ thống</th><th>Trạng thái</th><th>Dữ liệu</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.k}><td><b>{r.name}</b></td><td><span className={`cc-sev ${SEV[r.status]}`}>{HEALTH_LABEL[r.status]}</span></td><td>{r.detail}</td></tr>)}</tbody></table></div>
  );
}

// ===================== 1.2 Live Monitor =====================
export function LiveMonitor({ presence, keepSession, go, tick }) {
  const [area, setArea] = useState("");
  const [show, setShow] = useState("active");
  const now = Date.now();
  const live = useMemo(() => liveSummary(presence, now, keepSession), [presence, keepSession, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = live.rows.filter(r => (show === "all" || r.status === "active") && (!area || r.area === area));
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>Live Monitor</h1><p>Phiên đang mở ONTA, cập nhật tự động · heartbeat mỗi {HEARTBEAT_MS / 1000} giây khi tab đang hiển thị · hết trực tuyến sau {String(ONLINE_MS / 60000).replace(".", ",")} phút không có heartbeat.</p></div></div>
      <div className="v4-stats">
        <Stat label="Phiên đang hoạt động" value={live.sessions} />
        <Stat label="Người dùng đăng nhập" value={live.users} sub="UID duy nhất" />
        <Stat label="Phiên khách" value={live.guests} sub="Chưa đăng nhập" />
        <Stat label="Phiên gặp lỗi (30 phút)" value={live.withErr} warn={live.withErr > 0} />
      </div>
      <div className="cc-grid2">
        <section className="cc-card"><h3>Mức 1 – Tổng hợp</h3><LiveBlock live={live} /></section>
        <section className="cc-card"><h3>Trang trong từng khu vực</h3>
          {live.byPage.map(([a, pages]) => <div key={a} className="v4-pages"><b>{AREAS[a]}</b>{pages.map(([pg, n]) => <p key={pg} className="cc-row"><span><code>{pg}</code></span><b>{n}</b></p>)}</div>)}
          {!live.byPage.length && <p className="cc-nodata">Hiện không có phiên nào đang hoạt động.</p>}
        </section>
      </div>
      <section className="cc-card">
        <div className="v4-sec-h"><h3>Mức 2 – Theo phiên</h3>
          <div className="v4-filters">
            <select value={show} onChange={e => setShow(e.target.value)}><option value="active">Đang hoạt động</option><option value="all">Mọi phiên 6 giờ qua</option></select>
            <select value={area} onChange={e => setArea(e.target.value)}><option value="">Tất cả khu vực</option>{Object.entries(AREAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </div>
        </div>
        <div className="ad-table-w"><table className="ad-table v4-sess"><thead><tr><th>Phiên</th><th>Người dùng</th><th>Khu vực</th><th>Trang hiện tại</th><th>Chức năng gần nhất</th><th>Hành động gần nhất</th><th>Trạng thái</th><th>Thiết bị</th><th>Trình duyệt</th><th>Thời lượng</th><th>Lỗi</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.sid}>
                <td><code>{r.sid.slice(0, 8)}</code></td>
                <td>{r.uid ? <button className="cc-link" onClick={() => go("users", { u: r.uid })}>{who(r.uid)}</button> : "Khách"}</td>
                <td>{AREAS[r.area] || r.area}</td><td><code>{r.page}</code></td><td>{r.feature || featureOf(r.page, r.view)}</td>
                <td>{(LABEL[r.lastEvent] || r.lastEvent || "").replace(/^click:/, "Bấm · ")}<small className="cc-sub">{hhmm(r.lastAt)}</small></td>
                <td><span className={`cc-sev ${r.status === "active" ? "ok" : "info"}`}>{STATE_LABEL[r.status]}</span></td>
                <td>{DEVICE[r.dev] || "—"}</td><td>{r.br || "—"}</td><td>{dur(r.durMs)}</td>
                <td className={r.err ? "cc-err" : ""}>{r.err ? <>{r.err}<small className="cc-sub">{hhmm(r.errAt)}</small></> : "—"}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={11} className="ad-empty">{show === "active" ? "Hiện không có phiên nào đang hoạt động." : "Không có phiên nào trong 6 giờ qua."}</td></tr>}
          </tbody></table></div>
        <p className="v4-foot">ONTA chỉ ghi những hành vi đã thiết kế để đo (trang, tên sự kiện, nhãn nút, mã lỗi). Không ghi nội dung người dùng gõ, tài liệu hay tên nhóm.</p>
      </section>
    </div>
  );
}

// ===================== 1.3 Action Center & cảnh báo =====================
const ACT_STATUS = [["new", "Mới"], ["ack", "Đã xác nhận"], ["doing", "Đang xử lý"], ["done", "Đã xử lý"]];
export function ActionCenter({ items, go, canEdit }) {
  const { backend, user, notify } = useApp();
  const [st, setSt] = useState(null);
  useEffect(() => { backend.adminGetActions?.().then(setSt, () => setSt({})); }, [backend]);
  const save = async (key, patch) => {
    const v = { ...(st?.[key] || {}), ...patch, by: user.email, at: new Date().toISOString() };
    try { await backend.adminSetAction(key, v); setSt(s => ({ ...s, [key]: v })); notify("Đã lưu", "success"); } catch (e) { notify(e.message, "error"); }
  };
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>Action Center & cảnh báo</h1><p>Việc Admin cần xử lý, tính tự động từ dữ liệu thật. Mỗi cảnh báo có nguyên nhân cần kiểm tra, mức ảnh hưởng và liên kết tới nơi xử lý.</p></div></div>
      {!items.length && <p className="cc-ok">Không có cảnh báo nào từ dữ liệu hiện có.</p>}
      {items.map(a => {
        const s = st?.[a.key] || {};
        const more = s.count != null && a.count > s.count;
        return (
          <section key={a.key} className={`cc-card v4-alert ${a.level}`}>
            <div className="v4-sec-h"><h3>{a.title} <span className={`cc-sev ${a.level === "info" ? "info" : a.level}`}>{a.level === "bad" ? "Nghiêm trọng" : a.level === "warn" ? "Cảnh báo" : "Thông tin"}</span></h3><b>{a.count}</b></div>
            <p><b>Nguyên nhân cần kiểm tra:</b> {a.cause}</p>
            <p><b>Ảnh hưởng:</b> {a.impact}</p>
            <div className="v4-alert-tools">
              <select value={s.status || "new"} disabled={!canEdit} onChange={e => save(a.key, { status: e.target.value, count: a.count })}>{ACT_STATUS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              <button className="ad-btn ghost" disabled={!canEdit} onClick={() => save(a.key, { owner: user.email })}>{s.owner ? `Phụ trách: ${s.owner}` : "Tôi phụ trách"}</button>
              <label>Hạn xử lý <input type="date" disabled={!canEdit} value={s.due || ""} onChange={e => save(a.key, { due: e.target.value })} /></label>
              <button className="ad-btn primary" onClick={() => go(a.tab)}>Đi tới nơi xử lý →</button>
            </div>
            {(s.at || more) && <small className="cc-sub">{more ? `Có thêm ${a.count - s.count} trường hợp mới kể từ lần xác nhận · ` : ""}{s.at ? `Cập nhật bởi ${s.by} lúc ${formatDateTime(s.at)}` : ""}</small>}
          </section>
        );
      })}
      <section className="cc-card"><h3>Ngưỡng cảnh báo</h3>
        {[["Lỗi giao diện / lưu dữ liệu", "≥ 1 trong 24 giờ: Cảnh báo · ≥ 10: Nghiêm trọng"], ["Đăng nhập thất bại", "≥ 5 trong 24 giờ: Cảnh báo · ≥ 20: Nghiêm trọng"], ["Ticket chưa có người phụ trách", "≥ 1: Cảnh báo · ≥ 5: Nghiêm trọng"], ["Đồng bộ nghiệp vụ", "Hơn 24 giờ: Cảnh báo · chưa từng đồng bộ: Nghiêm trọng"], ["Giao dịch chuyển thiếu / không khớp", "≥ 1 trong 7 ngày: Nghiêm trọng"], ["Thao tác admin bị từ chối", "≥ 1 trong 7 ngày: Nghiêm trọng"]].map(([k, v]) => <p key={k} className="cc-row"><span>{k}</span><b>{v}</b></p>)}
        {!canEdit && <p className="cc-note">Vai trò của bạn chỉ xem, không cập nhật trạng thái cảnh báo.</p>}
      </section>
    </div>
  );
}

// ===================== 3.3 Mức sử dụng tính năng =====================
export function FeaturesSection({ journey, biz, days, setDays }) {
  const now = Date.now();
  const from = new Date(now - days * DAY).toISOString(), to = new Date(now + 1).toISOString();
  const feats = useMemo(() => featureUsage({ journey, biz, from, to }), [journey, biz, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const areas = useMemo(() => {
    const m = {};
    journey.filter(e => e.at >= from && e.uid && e.e !== "click").forEach(e => { const a = areaOf(e.path, true); (m[a] ||= { users: new Set(), n: 0 }); m[a].users.add(e.uid); m[a].n++; });
    return Object.entries(m).sort((a, b) => b[1].users.size - a[1].users.size);
  }, [journey, days]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>Mức sử dụng tính năng</h1><p>Tính năng nào tạo giá trị – không chỉ trang nào nhiều lượt xem. Số liệu tổng hợp, không mở nội dung của nhóm.</p></div><Period days={days} setDays={setDays} /></div>
      <section className="cc-card">
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Tính năng</th><th>Khu vực</th><th>Người dùng duy nhất</th><th>Tổng lượt</th><th>Hoàn thành</th><th>Lỗi</th><th>Hoàn thành / bắt đầu</th><th>Quay lại dùng</th></tr></thead>
          <tbody>{feats.map(f => <tr key={f.id}><td><b>{f.name}</b><small className="cc-sub">{f.src === "biz" ? "Máy chủ – nghiệp vụ" : "Trình duyệt – quan sát"}</small></td><td>{f.area}</td><td>{f.users}</td><td>{f.uses}</td><td>{f.done}</td><td>{f.errors == null ? "—" : f.errors}</td>
            <td>{f.completion === undefined ? <span className="v4-na" title="Chưa ghi sự kiện bắt đầu cho tính năng này">Chưa đo</span> : pctS(f.completion)}</td><td>{pctS(f.returning)}</td></tr>)}</tbody></table></div>
        <p className="v4-foot">“Hoàn thành / bắt đầu” chỉ tính khi có sự kiện bắt đầu (vd mở đăng ký, mở thanh toán). “Quay lại dùng” = người dùng tính năng vào ≥ 2 ngày khác nhau trong kỳ.</p>
      </section>
      <section className="cc-card"><h3>Theo khu vực (người đã đăng nhập)</h3>
        {areas.map(([a, v]) => <p key={a} className="cc-row"><span>{AREAS[a]}</span><b>{v.users.size} người · {v.n} sự kiện</b></p>)}
        {!areas.length && <p className="cc-nodata">Chưa có sự kiện trong kỳ.</p>}
      </section>
    </div>
  );
}

// ===================== 6. Bảo mật – Quyền Admin & Audit Log =====================
const LOG_KIND = [["", "Mọi thao tác"], ["denied", "Bị từ chối"], ["permission_changed", "Thay đổi quyền"], ["user_", "Tài khoản"], ["set_", "Gói dịch vụ"], ["config", "Cấu hình"], ["admin_login", "Đăng nhập Admin"], ["view_profile", "Xem hồ sơ"], ["classify", "Phân loại nội bộ"], ["export", "Xuất dữ liệu"]];
export function SecurityCenter({ logs, journey, reload }) {
  const { backend, adminRole, adminGrants, user, notify } = useApp();
  const [adm, setAdm] = useState(null);
  const [err, setErr] = useState("");
  const [f, setF] = useState({ email: "", role: "ops", grants: [] });
  const [kind, setKind] = useState("");
  const [by, setBy] = useState("");
  const load = () => backend.adminUserAction("admins").then(r => { setAdm(r); setErr(""); }, e => { setAdm(null); setErr(e.message); });
  useEffect(() => { if (["super", "ops"].includes(adminRole)) load(); }, [adminRole]); // eslint-disable-line react-hooks/exhaustive-deps
  const setRole = async (email, role, grants = []) => {
    if (role === "super" || role === "none") { const typed = window.prompt(`Xác nhận ${role === "none" ? "GỠ quyền admin" : "cấp Super Admin"} – gõ lại email: ${email}`); if ((typed || "").trim().toLowerCase() !== email.toLowerCase()) { notify("Email xác nhận không khớp – chưa thay đổi", "error"); return; } }
    else if (!window.confirm(`Đặt quyền ${ROLES[role].name}${grants.length ? ` (+ ${grants.map(g => CAPS[g]).join(", ")})` : ""} cho ${email}?`)) return;
    try { await backend.adminUserAction("setrole", "", { email, role, grants }); notify("Đã cập nhật quyền và ghi Audit Log", "success"); setF({ email: "", role: "ops", grants: [] }); load(); reload?.(); }
    catch (e) { notify(e.message, "error"); reload?.(); }
  };
  const now = Date.now();
  const lf = journey.filter(e => e.e === "login_fail" && Date.parse(e.at) > now - 7 * DAY);
  const codes = Object.entries(lf.reduce((m, e) => { m[e.err || "?"] = (m[e.err || "?"] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const L = logs || [];
  const admins = [...new Set(L.map(l => l.adminEmail).filter(Boolean))];
  const shown = L.filter(l => (!kind || l.action === kind || (kind.endsWith("_") && l.action?.startsWith(kind))) && (!by || l.adminEmail === by));
  const isSuper = adminRole === "super";
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>Quyền Admin & Audit Log</h1><p>Quyền được kiểm tra trên máy chủ và Firestore Rules, không chỉ ở giao diện. Mọi thao tác nhạy cảm và lần bị từ chối đều ghi nhật ký.</p></div></div>
      <section className="cc-card"><h3>Quyền của bạn</h3><p className="cc-row"><span>{user.email}</span><b>{ROLES[adminRole]?.name}{adminGrants.length ? ` + ${adminGrants.map(g => CAPS[g]).join(", ")}` : ""}</b></p><p className="cc-note">{ROLES[adminRole]?.desc}</p></section>
      <section className="cc-card"><h3>Ma trận phân quyền</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Hành động</th>{ROLE_IDS.map(r => <th key={r}>{ROLES[r].name}</th>)}</tr></thead>
          <tbody>{MATRIX.map(([id, name, ...cells]) => <tr key={id}><td>{name}</td>{cells.map((c, i) => <td key={i} className={c === true ? "v4-yes" : c === false ? "v4-no" : ""}>{cellLabel(c)}</td>)}</tr>)}</tbody></table></div>
        <p className="v4-foot">“Nếu được cấp”: Super Admin bật thêm cho từng người. Cấp / gỡ Super Admin chỉ chủ sở hữu ONTA làm được và phải gõ lại email để xác nhận. Admin cũ chưa có vai trò được coi là Operations.</p>
      </section>
      <section className="cc-card"><h3>Danh sách admin</h3>
        {!["super", "ops"].includes(adminRole) ? <p className="cc-note">Chỉ Super Admin / Operations xem danh sách quyền admin.</p> : err ? <div className="ad-error">{err}</div> : !adm ? <p className="cc-note">Đang tải…</p> : (
          <>
            <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Admin</th><th>Vai trò</th><th>Quyền cấp thêm</th><th>Từ</th><th /></tr></thead>
              <tbody>{adm.admins.map(a => (
                <tr key={a.uid}><td><b>{a.email || a.uid}</b>{a.owner && <small className="cc-sub">Chủ sở hữu ONTA</small>}</td><td>{ROLES[a.role]?.name}</td><td>{a.grants.map(g => CAPS[g]).join(", ") || "—"}</td><td>{a.since ? formatDateTime(a.since) : "—"}</td>
                  <td className="ad-act">{isSuper && !a.owner && a.uid !== user.id && (<>
                    <select defaultValue="" onChange={e => { if (e.target.value) setRole(a.email, e.target.value, []); e.target.value = ""; }}><option value="">Đổi vai trò…</option>{ROLE_IDS.filter(r => r !== a.role).map(r => <option key={r} value={r}>{ROLES[r].name}</option>)}</select>
                    <button className="ad-btn danger" onClick={() => setRole(a.email, "none")}>Gỡ quyền</button></>)}</td></tr>
              ))}</tbody></table></div>
            {isSuper && (
              <div className="v4-grant">
                <h4>Cấp quyền admin</h4>
                <input className="cc-input" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="Email tài khoản ONTA" />
                <select value={f.role} onChange={e => setF({ ...f, role: e.target.value, grants: [] })}>{ROLE_IDS.map(r => <option key={r} value={r}>{ROLES[r].name}</option>)}</select>
                {(GRANTABLE[f.role] || []).map(g => <label key={g} className="cc-check"><input type="checkbox" checked={f.grants.includes(g)} onChange={e => setF({ ...f, grants: e.target.checked ? [...f.grants, g] : f.grants.filter(x => x !== g) })} /> Cấp thêm: {CAPS[g]}</label>)}
                <button className="ad-btn primary" disabled={!/@/.test(f.email)} onClick={() => setRole(f.email.trim(), f.role, f.grants)}>Cấp quyền</button>
              </div>
            )}
          </>
        )}
      </section>
      <div className="cc-grid2">
        <section className="cc-card"><h3>Giám sát an ninh (7 ngày)</h3>
          <p className="cc-row"><span>Đăng nhập thất bại</span><b>{lf.length}</b></p>
          {codes.slice(0, 5).map(([c, n]) => <p key={c} className="cc-row"><span><code>{c}</code></span><b>{n}</b></p>)}
          <p className="cc-row"><span>Thao tác admin bị từ chối</span><b className={L.some(l => l.action === "denied" && Date.parse(l.at) > now - 7 * DAY) ? "cc-err" : ""}>{L.filter(l => l.action === "denied" && Date.parse(l.at) > now - 7 * DAY).length}</b></p>
          <p className="cc-row"><span>Tài khoản bị vô hiệu hoá</span><b>{L.filter(l => l.action === "user_disable" && Date.parse(l.at) > now - 7 * DAY).length}</b></p>
          <p className="cc-row"><span>Thay đổi quyền admin</span><b>{L.filter(l => l.action === "permission_changed" && Date.parse(l.at) > now - 7 * DAY).length}</b></p>
        </section>
        <section className="cc-card"><h3>Quyền riêng tư & yêu cầu dữ liệu</h3>
          <p className="cc-note">Admin không xem nội dung bài, tài liệu hay tin nhắn của nhóm. Mỗi lần mở hồ sơ người dùng và xuất dữ liệu đều được ghi vào Audit Log (người xem, thời điểm, đối tượng).</p>
          <p className="cc-row"><span>Lượt xem hồ sơ người dùng (7 ngày)</span><b>{L.filter(l => l.action === "view_profile" && Date.parse(l.at) > now - 7 * DAY).length}</b></p>
          <p className="cc-row"><span>Lượt xuất dữ liệu (7 ngày)</span><b>{L.filter(l => l.action === "export" && Date.parse(l.at) > now - 7 * DAY).length}</b></p>
        </section>
      </div>
      <section className="cc-card"><h3>Audit Log</h3>
        <div className="v4-filters"><select value={kind} onChange={e => setKind(e.target.value)}>{LOG_KIND.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select><select value={by} onChange={e => setBy(e.target.value)}><option value="">Mọi admin</option>{admins.map(a => <option key={a} value={a}>{a}</option>)}</select></div>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Thời điểm</th><th>Admin</th><th>Vai trò</th><th>Thao tác</th><th>Đối tượng</th><th>Chi tiết</th></tr></thead>
          <tbody>{shown.slice(0, 200).map(l => <tr key={l.id} className={l.action === "denied" ? "v4-denied" : ""}><td>{formatDateTime(l.at)}</td><td>{l.adminEmail}</td><td>{l.role ? ROLES[l.role]?.name : "—"}</td><td><code>{l.action}</code></td><td>{l.targetEmail || l.targetId || "—"}</td><td>{l.detail}</td></tr>)}
            {!shown.length && <tr><td colSpan={6} className="ad-empty">Không có bản ghi phù hợp.</td></tr>}</tbody></table></div>
        <p className="v4-foot">Nhật ký chỉ thêm, không sửa / xoá được (Firestore Rules). Hiển thị 100 bản ghi gần nhất.</p>
      </section>
    </div>
  );
}

// ===================== 8. Dữ liệu – Chất lượng, danh mục sự kiện, lịch sử backfill =====================
export function DataCenter({ journey, biz, users, authCount, sync, history, presenceCount, srcErr = {} }) {
  const now = Date.now();
  const q = useMemo(() => dataQuality({ journey, biz, users, authCount, sync, now, srcErr }), [journey, biz, users, authCount, sync, srcErr]); // eslint-disable-line react-hooks/exhaustive-deps
  const since = new Date(now - 30 * DAY).toISOString();
  const cnt = (list, key, at) => { const m = {}; list.filter(e => e[at] >= since).forEach(e => { const k = e[key]; m[k] ||= { n: 0, last: "" }; m[k].n++; if (e[at] > m[k].last) m[k].last = e[at]; }); return m; };
  const jc = cnt(journey, "e", "at"), bc = cnt(biz, "eventName", "occurredAt");
  const recorded = new Set([...EVENTS, ...BIZ_EVENTS.map(e => `bizEvents ${e}`)]);
  const covered = m => !!m && (m.split(/ \+ |, /).some(x => recorded.has(x.trim()) || /^(presence|payments|adminLogs)/.test(x.trim())));
  const sample = biz[0];
  const QL = DQ_LABEL;
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>Chất lượng dữ liệu & danh mục sự kiện</h1><p>Sự kiện nào thiếu, trùng, sai định dạng, được dựng lại từ lịch sử và cập nhật lúc nào.</p></div></div>
      <section className="cc-card"><h3>Kiểm tra chất lượng dữ liệu</h3>
        <div className="v4-dqlegend">{Object.entries(DQ_LABEL).map(([k, t]) => <span key={k}><i className={`cc-sev ${SEV[k]}`}>{t}</i> {DQ_HINT[k]}</span>)}</div>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Kiểm tra</th><th>Kết quả</th><th>Chi tiết</th></tr></thead>
          <tbody>{q.map(c => <tr key={c.k}><td><b>{c.name}</b></td><td><span className={`cc-sev ${SEV[c.status]}`}>{QL[c.status]}</span></td><td>{c.detail}</td></tr>)}</tbody></table></div>
      </section>
      <section className="cc-card"><h3>Lịch sử backfill / đồng bộ sự kiện nghiệp vụ</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Thời điểm</th><th>Người chạy</th><th>Quét</th><th>Mới</th><th>Đã có (không ghi trùng)</th><th>Bỏ qua</th></tr></thead>
          <tbody>{(history || []).map((h, i) => <tr key={i}><td>{formatDateTime(h.at)}</td><td>{h.byEmail || h.by || "—"}</td><td>{h.scanned}</td><td>{h.created}</td><td>{h.existing}</td><td>{Object.values(h.skipped || {}).reduce((s, n) => s + n, 0)}</td></tr>)}
            {!(history || []).length && <tr><td colSpan={6} className="ad-empty">{sync ? "Lịch sử bắt đầu lưu từ bản cập nhật này – lần đồng bộ tiếp theo sẽ xuất hiện ở đây." : "Chưa đồng bộ lần nào."}</td></tr>}</tbody></table></div>
        <p className="v4-foot">Mỗi sự kiện có mã ổn định (vd <code>user_&lt;uid&gt;:signup</code>), chạy lại không sinh trùng. Bản ghi dựng từ lịch sử có <code>source: "backfill"</code>, sau lần đồng bộ đầu là <code>"live"</code>. Không tự tạo thời điểm cho bản ghi thiếu dữ liệu.</p>
        {Object.keys(sync?.skipped || {}).length > 0 && <div className="bz-skip"><b>Không khôi phục được ở lần gần nhất:</b><ul>{Object.entries(sync.skipped).map(([w, n]) => <li key={w}>{w}: {n}</li>)}</ul></div>}
      </section>
      <section className="cc-card"><h3>Danh mục sự kiện (Event Registry) – 30 ngày</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Sự kiện</th><th>Ý nghĩa</th><th>Nguồn ghi</th><th>Số lượng</th><th>Gần nhất</th></tr></thead>
          <tbody>
            {BIZ_EVENTS.map(e => <tr key={e}><td><code>{e}</code></td><td>{REGISTRY_BIZ[e]}</td><td><span className="cc-sev ok">Máy chủ · nghiệp vụ</span></td><td>{bc[e]?.n || 0}</td><td>{bc[e] ? formatDateTime(bc[e].last) : "—"}</td></tr>)}
            {EVENTS.map(e => <tr key={e}><td><code>{e}</code></td><td>{LABEL[e]}</td><td><span className="cc-sev info">Trình duyệt · quan sát</span></td><td>{jc[e]?.n || 0}</td><td>{jc[e] ? formatDateTime(jc[e].last) : "—"}</td></tr>)}
            <tr><td><code>presence</code></td><td>Heartbeat phiên (Live Monitor)</td><td><span className="cc-sev info">Trình duyệt · heartbeat</span></td><td>{presenceCount} phiên (6 giờ)</td><td>—</td></tr>
          </tbody></table></div>
        <p className="v4-foot">Sự kiện nghiệp vụ (giao việc, bàn giao, duyệt…) do máy chủ dựng từ dữ liệu đã lưu – đáng tin cậy. Sự kiện trình duyệt (mở trang, bấm nút) do máy người dùng gửi – chỉ dùng để quan sát hành vi, không dùng tính KPI nghiệp vụ. Schema v{sample?.schemaVersion ?? 1}.</p>
        {sample && <details><summary>Ví dụ một bản ghi sự kiện nghiệp vụ thật</summary><pre className="v4-pre">{JSON.stringify(sample, null, 2)}</pre></details>}
      </section>
      <section className="cc-card"><h3>Đối chiếu danh sách sự kiện tối thiểu (đặc tả V4.0)</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Nhóm</th><th>Sự kiện đặc tả</th><th>ONTA đang ghi bằng</th><th>Trạng thái</th></tr></thead>
          <tbody>{SPEC_EVENTS.flatMap(([g, list]) => list.map(([spec, ours]) => <tr key={spec}><td>{g}</td><td><code>{spec}</code></td><td>{ours ? <code>{ours}</code> : "—"}</td><td>{covered(ours) ? <span className="cc-sev ok">Đang ghi</span> : <span className="cc-sev warn">Chưa ghi</span>}</td></tr>))}</tbody></table></div>
      </section>
    </div>
  );
}

// ===================== Hành trình sử dụng tổng – mỗi người đi tới đâu, dừng ở đâu =====================
const PSTATE = { moving: ["ok", "Đang tiến"], stopped: ["warn", "Đã dừng"], done: ["ok", "Hoàn thành chặng chính"] };
export function UsageProgress({ users, journey, biz, days, go, compact = false }) {
  const { adminRole } = useApp();
  const masked = adminRole === "analyst";
  const [scope, setScope] = useState("all");
  const [step, setStep] = useState(null);
  const [st, setSt] = useState("");
  const now = Date.now();
  const pool = useMemo(() => (scope === "all" ? users : users.filter(u => u.createdAt && Date.parse(u.createdAt) >= now - days * DAY)), [users, scope, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const { steps, rows } = useMemo(() => progressMap({ users: pool, journey, biz, now }), [pool, journey, biz]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = Math.max(1, steps[0]?.reached || 0);
  const shown = rows.filter(r => (step == null || r.furthest === step) && (!st || r.state === st)).sort((a, b) => a.furthest - b.furthest || (b.idleDays ?? 999) - (a.idleDays ?? 999));
  const name = u => (masked ? `User #${u.id.slice(0, 5)}` : u.name || u.email || u.id);
  const bars = (
    <div className="v4-prog">
      {steps.map(s => (
        <button key={s.i} className={`v4-prog-row ${step === s.i ? "on" : ""}`} onClick={() => { if (compact) go("journey"); else setStep(step === s.i ? null : s.i); }}>
          <p><b>{s.i + 1}. {s.label}</b><span>{s.reached} người · {Math.round((s.reached / total) * 100)}%{s.rate != null ? ` · ${s.rate}% từ mốc trước` : ""}{s.medianDays != null ? ` · trung vị ${String(s.medianDays).replace(".", ",")} ngày` : ""}</span></p>
          <i><em style={{ width: `${(s.reached / total) * 100}%` }} /></i>
          {s.here > 0 && <small className={s.i === steps.length - 1 ? "" : "v4-stop"}>{s.i === steps.length - 1 ? `${s.here} người đã tới mốc cuối` : `Dừng ở mốc này: ${s.here} người (${s.stopped} đã ngừng ≥ 7 ngày · ${s.moving} vẫn đang hoạt động)`}</small>}
        </button>
      ))}
    </div>
  );
  if (compact) return steps[0]?.reached ? bars : <p className="cc-nodata">Chưa có tài khoản trong tập dữ liệu này.</p>;
  return (
    <section className="cc-card">
      <div className="v4-sec-h"><h3>Hành trình sử dụng tổng – mỗi người đi tới đâu, dừng ở đâu</h3>
        <div className="ad-seg">{[["all", "Mọi tài khoản"], ["period", `Đăng ký trong ${days} ngày`]].map(([k, t]) => <button key={k} className={scope === k ? "on" : ""} onClick={() => { setScope(k); setStep(null); }}>{t}</button>)}</div>
      </div>
      {steps[0]?.reached ? bars : <p className="cc-nodata">Chưa có tài khoản trong phạm vi này.</p>}
      <p className="v4-foot">Bấm một mốc để xem danh sách người đang dừng ở đó. Mốc 4–6 tính cả vai trò nhóm trưởng (giao việc, nhận bàn giao, duyệt). “Đã dừng” = chưa tới mốc cuối và không có hoạt động hợp lệ từ 7 ngày trở lên.</p>
      <div className="v4-filters">
        <select value={step ?? ""} onChange={e => setStep(e.target.value === "" ? null : Number(e.target.value))}><option value="">Mọi mốc</option>{MILESTONES.map((m, i) => <option key={i} value={i}>Dừng ở: {m}</option>)}</select>
        <select value={st} onChange={e => setSt(e.target.value)}><option value="">Mọi tình trạng</option>{Object.entries(PSTATE).map(([k, [, t]]) => <option key={k} value={k}>{t}</option>)}</select>
        <span className="v4-count">{shown.length} người</span>
      </div>
      <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Người dùng</th><th>Đã tới</th><th>Còn thiếu</th><th>Hoạt động gần nhất</th><th>Tình trạng</th></tr></thead>
        <tbody>{shown.slice(0, 200).map(r => (
          <tr key={r.id} className="cc-click" onClick={() => go("users", { u: r.id })}>
            <td><b>{name(r.user)}</b>{!masked && <small className="cc-sub">{r.user.email}</small>}</td>
            <td><span className="v4-dots">{MILESTONES.map((m, i) => <i key={i} className={i <= r.furthest ? "on" : ""} title={`${m}${r.times[i] ? ` · ${formatDateTime(new Date(r.times[i]).toISOString())}` : ""}`} />)}</span><small className="cc-sub">{r.furthest + 1}/6 · {MILESTONES[r.furthest]}</small></td>
            <td>{NEXT_HINT[r.furthest]}</td>
            <td>{r.lastAt ? formatDateTime(r.lastAt) : "—"}{r.idleDays != null && <small className="cc-sub">{r.idleDays === 0 ? "hôm nay" : `${r.idleDays} ngày trước`}</small>}</td>
            <td><span className={`cc-sev ${PSTATE[r.state][0]}`}>{PSTATE[r.state][1]}{r.state === "stopped" && r.idleDays != null ? ` ${r.idleDays} ngày` : ""}</span></td>
          </tr>
        ))}{!shown.length && <tr><td colSpan={5} className="ad-empty">Không có ai khớp bộ lọc.</td></tr>}</tbody></table></div>
    </section>
  );
}
