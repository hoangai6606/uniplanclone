// Trang quản trị ONTA: gói theo nhóm (billingWorkspaceId), người dùng, nhật ký thao tác. Chỉ admin mới vào được.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { Mark } from "../components/Brand.jsx";
import { Face, Sheet } from "../spaces/shared.jsx";
import { effectivePlan, extendUntil, groupStats, isOwnerEmail, tierOf, TIERS, OWNER_UIDS } from "../lib/plans.js";
import { excludeUsers, onlyUsers } from "../lib/journey.js";
import { segmenter, bySegment } from "../lib/bizMetrics.js";
import { ClassifyCard, SEGMENTS } from "./AdminBiz.jsx";
import { formatDate, formatDateTime, todayStr, addDays, daysUntil } from "../lib/date.js";
import { getSpace } from "../lib/spaces.js";
import MetricsAdmin from "../components/MetricsAdmin.jsx";
import { JourneySection, BehaviorSection, SpacesSection, MonitorSection, SettingsSection, SupportSection, ReportsSection } from "./AdminCenter.jsx";
import { TrackingSelfTest, UsageProgress, ExecOverview, LiveMonitor, ActionCenter, FeaturesSection, SecurityCenter, DataCenter, useServiceHealth } from "./AdminV4.jsx";
import { actionItems } from "../lib/adminInsights.js";
import { UsersCenter, RetentionSection, GlobalSearch } from "./AdminUsers.jsx";
import { ErrorCenter, ReleasesSection, errorState } from "./AdminOps.jsx";
import { groupErrors, versionStats } from "../lib/errorCenter.js";
import { can, ROLES } from "../lib/adminRoles.js";
import "./admin-center.css";

// Menu Admin Control Center V4.0: 8 trung tâm. Mục nào vai trò không được dùng thì ẩn (máy chủ / Rules vẫn chặn riêng).
const MENU = [
  ["1. ĐIỀU HÀNH", [["overview", "1.1", "Tổng quan", "KPI, Live, cảnh báo, sức khỏe"], ["live", "1.2", "Live Monitor", "Phiên trực tuyến, trang đang xem"], ["actions", "1.3", "Action Center & cảnh báo", "Việc Admin cần xử lý"]]],
  ["2. NGƯỜI DÙNG", [["users", "2.1", "Quản lý tài khoản", "Hồ sơ, trạng thái, hành trình"]]],
  ["3. PHÂN TÍCH SỬ DỤNG", [["behavior", "3.1", "Truy cập & nguồn", "Trang, nguồn, thiết bị, lỗi"], ["journey", "3.2", "Hành trình & phễu", "Phễu chuyển đổi, điểm bỏ dở"], ["features", "3.3", "Hành vi & tính năng", "Tính năng nào tạo giá trị"], ["retention", "3.4", "Giữ chân & rời bỏ", "Cohort D1/D7/D30, churn"]]],
  ["4. KHÁCH HÀNG & KINH DOANH", [["spaces", "4.1", "Workspace", "Education, Work và Family"], ["billing", "4.2", "Gói đăng ký & thanh toán", "Gói, giao dịch, MRR"], ["support", "4.3", "Hỗ trợ khách hàng", "Góp ý, báo lỗi, ticket"]]],
  ["5. KỸ THUẬT", [["monitor", "5.1", "Hạ tầng & dịch vụ", "Trạng thái dịch vụ, lỗi theo loại"], ["errors", "5.2", "Trung tâm lỗi", "Mã lỗi, ưu tiên, người phụ trách"], ["releases", "5.3", "Triển khai & phiên bản", "Lỗi trước / sau mỗi lần deploy"]]],
  ["6. BẢO MẬT", [["security", "6.1", "Quyền Admin & Audit Log", "Phân quyền, an ninh, nhật ký"]]],
  ["8. DỮ LIỆU & HỆ THỐNG", [["data", "8.1", "Chất lượng dữ liệu", "Danh mục sự kiện, backfill"], ["settings", "8.2", "Cấu hình", "Bảo trì, phân loại nội bộ, email"], ["reports", "8.3", "Báo cáo & xuất dữ liệu", "CSV theo quyền"]]]
];
const TABS = MENU.flatMap(([, items]) => items.map(i => i[0]));
const OLD = { groups: "spaces", metrics: "spaces", nudges: "settings", logs: "security", payments: "billing" };
/** Mục được xem theo vai trò (khớp ma trận quyền). */
const tabAllowed = (t, role, grants) => (t === "billing" ? can(role, "revenue", grants) : t === "settings" ? ["super", "ops"].includes(role) : t === "support" ? can(role, "tickets") : true);
import { isPaymentEnabled } from "../services/config.js";

const ORDER_LABEL = { pending: "Chờ chuyển khoản", paid: "Đã thanh toán", underpaid: "Chuyển thiếu" };
const RESULT_LABEL = { activate: "Đã bật gói", underpaid: "Chuyển thiếu", duplicate: "Trùng đơn đã trả", unmatched: "Không khớp đơn", ignore: "Bỏ qua" };
const vnd = n => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
function PaymentsAdmin() {
  const { backend, user, notify } = useApp();
  const [orders, setOrders] = useState(null);
  const [pays, setPays] = useState(null);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    setErr("");
    try { const [o, p] = await Promise.all([backend.adminListOrders(), backend.adminListPayments()]); setOrders(o); setPays(p); }
    catch (e) { setErr(e?.message || "Không tải được dữ liệu thanh toán."); setOrders([]); setPays([]); }
  }, [backend]);
  useEffect(() => { load(); }, [load]);
  const activate = async o => {
    const note = window.prompt(`Bật gói ${tierOf(o.tier).name} ${o.months} tháng cho "${o.groupName}" (đơn ${o.code}).
Chỉ làm khi đã thấy tiền trong sao kê ngân hàng. Ghi chú (VD: chuyển sai nội dung, đã đối chiếu):`);
    if (note === null) return;
    try { await backend.adminActivateOrder(user, o, note.trim()); notify("Đã bật gói cho nhóm", "success"); await load(); }
    catch (e) { notify(e?.message || "Không bật được gói.", "error"); }
  };
  const paid = (orders || []).filter(o => o.status === "paid");
  const revenue = paid.reduce((n, o) => n + (o.paidAmount || o.amount || 0), 0);
  return (
    <div className="mt-wrap">
      {!isPaymentEnabled && backend.mode !== "demo" && <div className="ad-error">Chưa cấu hình tài khoản nhận tiền (VITE_PAY_BANK, VITE_PAY_ACC trên Vercel) – nút thanh toán đang ẩn với người dùng.</div>}
      {err && <div className="ad-error">{err} <button className="ad-btn ghost" onClick={load}>Thử lại</button></div>}
      <div className="mt-cards">
        <div className="mt-card"><small>Doanh thu đã nhận</small><b>{vnd(revenue)}</b><span className="mt-frac">{paid.length} đơn đã thanh toán</span></div>
        <div className="mt-card"><small>Đơn chờ chuyển khoản</small><b>{(orders || []).filter(o => o.status === "pending").length}</b><span className="mt-frac">tạo mã QR nhưng chưa thấy tiền</span></div>
        <div className="mt-card"><small>Cần xử lý tay</small><b>{(pays || []).filter(x => x.result === "underpaid" || x.result === "unmatched").length}</b><span className="mt-frac">chuyển thiếu / sai nội dung</span></div>
      </div>
      <div className="ad-tools"><b>Đơn thanh toán</b><button className="ad-btn ghost" onClick={load}>↻ Làm mới</button></div>
      <div className="ad-table-w"><table className="ad-table">
        <thead><tr><th>Mã</th><th>Nhóm</th><th>Gói</th><th>Số tiền</th><th>Trạng thái</th><th>Tạo lúc</th></tr></thead>
        <tbody>
          {(orders || []).map(o => <tr key={o.id}><td><code>{o.code}</code></td><td><b>{o.groupName || o.targetId}</b></td><td>{tierOf(o.tier).name} · {o.months} tháng</td><td>{vnd(o.amount)}</td><td>{ORDER_LABEL[o.status] || o.status}{o.paidAt ? ` · ${formatDateTime(o.paidAt)}` : ""}{o.txId === "admin" && " · bật tay"}{o.status !== "paid" && <> <button className="ad-btn ghost" onClick={() => activate(o)}>Bật gói</button></>}</td><td>{formatDateTime(o.createdAt)}</td></tr>)}
          {orders && !orders.length && <tr><td colSpan={6} className="ad-empty">Chưa có đơn nào. Khi nhóm trưởng bấm Nâng cấp và tạo mã QR, đơn hiện ở đây.</td></tr>}
        </tbody>
      </table></div>
      <div className="ad-tools"><b>Giao dịch SePay báo về</b></div>
      <div className="ad-table-w"><table className="ad-table">
        <thead><tr><th>Lúc</th><th>Số tiền</th><th>Mã trong nội dung</th><th>Kết quả</th><th>Ghi chú</th></tr></thead>
        <tbody>
          {(pays || []).map(x => <tr key={x.id}><td>{formatDateTime(x.at)}</td><td>{vnd(x.amount)}</td><td><code>{x.code || "—"}</code></td><td>{RESULT_LABEL[x.result] || x.result}</td><td>{x.reason || ""}</td></tr>)}
          {pays && !pays.length && <tr><td colSpan={5} className="ad-empty">Chưa có giao dịch nào được SePay báo về.</td></tr>}
        </tbody>
      </table></div>
      <p className="ad-foot-note">Gói được bật tự động ở máy chủ khi SePay báo tiền vào đúng mã và đủ số tiền. Chuyển thiếu hoặc sai nội dung thì không tự bật – admin kiểm tra rồi cấp tay ở tab “Nhóm & gói”.</p>
    </div>
  );
}

const KIND = { project: ["🎓", "Nhóm học tập"], work: ["💼", "Work"], family: ["🏡", "Family"] };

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
  const save = async (plan, detail) => {
    if (!window.confirm(`${detail} cho nhóm "${group.name}"?`)) return;
    setBusy(true);
    try { await onSave(plan, note.trim() ? `${detail} – ${note.trim()}` : detail); onClose(); } catch { /* đã báo lỗi */ } finally { setBusy(false); }
  };
  const name = tierOf(tier).name;
  const grant = days => { const until = extendUntil(sub, tier, days); save({ tier, until }, `${name} +${days} ngày (đến ${formatDate(until)})`); };
  const [ic, kindName] = KIND[group.kind] || KIND.project;
  return (
    <Sheet title="Quản lý gói của nhóm" onClose={onClose} className="ad-theme">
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
  const { backend, user, isAdmin, notify, mode, adminRole, adminGrants } = useApp();
  const { query } = useRoute();
  const want = TABS.includes(query.tab) ? query.tab : OLD[query.tab] || "overview";
  const tab = adminRole && !tabAllowed(want, adminRole, adminGrants) ? "overview" : want;
  const canRevenue = adminRole ? can(adminRole, "revenue", adminGrants) : false;
  const [presence, setPresence] = useState([]);
  const [stream, setStream] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [orders, setOrders] = useState(null);
  const [payments, setPayments] = useState(null);
  const [authCount, setAuthCount] = useState(null);
  const [tick, setTick] = useState(0);
  const svc = useServiceHealth();
  const [errStates, setErrStates] = useState({});
  const [days, setDays] = useState(30);
  const [journey, setJourney] = useState(null);
  const [gEvents, setGEvents] = useState([]);
  const [seg, setSeg] = useState("real"); // Người dùng thực | Nội bộ & thử nghiệm | Tất cả – chỉ lọc khi xem, không xoá dữ liệu
  const [biz, setBiz] = useState(null);
  const [analytics, setAnalytics] = useState({});
  const [syncing, setSyncing] = useState(false);
  const [data, setData] = useState(null);
  const [users, setUsers] = useState(null);
  const [logs, setLogs] = useState(null);
  const [error, setError] = useState("");
  const [srcErr, setSrcErr] = useState({});
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const [g, u, l] = await Promise.all([backend.adminListGroups(), backend.adminListUsers(), backend.adminListLogs()]);
      setData(g); setUsers(u); setLogs(l);
      const since = new Date(Date.now() - 180 * 86400000).toISOString();
      // Không nuốt lỗi đọc: nếu đọc hỏng, Admin phải thấy "đọc lỗi" chứ không hiện như "chưa có ai dùng"
      setSrcErr({});
      const fail = k => e => setSrcErr(s => ({ ...s, [k]: e?.code || e?.message || "lỗi không rõ" }));
      backend.adminListJourney?.(since).then(setJourney, e => { setJourney([]); fail("journey")(e); });
      backend.adminListEvents?.(new Date(Date.now() - 90 * 86400000).toISOString()).then(setGEvents, e => { setGEvents([]); fail("groupEvents")(e); });
      const cfg = (await (backend.adminGetAnalytics ? backend.adminGetAnalytics() : Promise.resolve({})).catch(() => ({}))) || {};
      setAnalytics(cfg);
      // Đồng bộ sự kiện nghiệp vụ nếu lần gần nhất đã hơn 10 phút (máy chủ dựng lại từ dữ liệu thật, không sinh trùng)
      const stale = !cfg.lastSync || Date.now() - Date.parse(cfg.lastSync.at) > 10 * 60000;
      if (stale && backend.adminBizSync) {
        try { const r = await backend.adminBizSync(); setAnalytics(a => ({ ...a, lastSync: r })); } catch (e) { setError(`Chưa đồng bộ được sự kiện nghiệp vụ: ${e?.message || "lỗi máy chủ"}`); }
      }
      backend.adminListBizEvents?.(new Date(Date.now() - 400 * 86400000).toISOString()).then(setBiz, e => { setBiz([]); fail("biz")(e); });
    } catch (e) { setError(e?.message || "Không tải được dữ liệu."); }
  }, [backend]);
  const resync = async () => {
    setSyncing(true);
    try { const r = await backend.adminBizSync(); setAnalytics(a => ({ ...a, lastSync: r })); setBiz(await backend.adminListBizEvents(new Date(Date.now() - 400 * 86400000).toISOString())); notify(`Đã đồng bộ: ${r.created} sự kiện mới, ${r.upgraded || 0} cập nhật người thực hiện, ${r.existing} đã có – không sinh trùng`, "success"); }
    catch (e) { notify(e?.message || "Không đồng bộ được", "error"); } finally { setSyncing(false); }
  };
  const saveAnalytics = async patch => { await backend.adminSetAnalytics(patch); setAnalytics(a => ({ ...a, ...patch })); };
  useEffect(() => { if (isAdmin) load(); }, [isAdmin, load]);
  // Dữ liệu phụ cho Tổng quan V4: góp ý (Action Center), số tài khoản Firebase Auth (đối soát), đơn & giao dịch (nếu có quyền doanh thu)
  useEffect(() => {
    if (!isAdmin || !adminRole) return;
    backend.adminListFeedback?.().then(setFeedback, () => setFeedback([]));
    backend.adminGetErrorStates?.().then(setErrStates, () => setErrStates({}));
    backend.adminUserAction?.("list").then(r => setAuthCount((r.users || []).length), () => setAuthCount(null));
    if (can(adminRole, "revenue", adminGrants)) { backend.adminListOrders?.().then(setOrders, () => setOrders([])); backend.adminListPayments?.().then(setPayments, () => setPayments([])); }
    // Nhật ký: mỗi phiên trình duyệt ghi một lần "admin_login"
    try { if (!sessionStorage.getItem("onta_admin_login")) { sessionStorage.setItem("onta_admin_login", "1"); backend.adminLog?.(user, "admin_login", { id: user.id, label: user.email }, `Mở Admin Control Center (${ROLES[adminRole].name})`).catch(() => {}); } } catch { /* bỏ qua */ }
  }, [isAdmin, adminRole, backend]); // eslint-disable-line react-hooks/exhaustive-deps
  // Live: phiên 6 giờ gần nhất + dòng sự kiện mới nhất, cập nhật theo thời gian thực; đồng hồ 15 giây để phiên tự hết hạn
  useEffect(() => {
    if (!isAdmin || !backend.adminWatchPresence) return undefined;
    const u1 = backend.adminWatchPresence(new Date(Date.now() - 6 * 3600000).toISOString(), setPresence);
    const u2 = backend.adminWatchJourney?.(80, setStream);
    const t = setInterval(() => setTick(x => x + 1), 15000);
    return () => { u1?.(); u2?.(); clearInterval(t); };
  }, [isAdmin, backend]);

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

  const go = (t, extra = {}) => { setQ(""); navigate(`/admin?tab=${t}${extra.u ? `&u=${encodeURIComponent(extra.u)}` : ""}${extra.f ? `&f=${encodeURIComponent(extra.f)}` : ""}`, { replace: true }); };
  // Mặc định không đếm hoạt động của admin (chủ sở hữu + người đang xem) để báo cáo chỉ phản ánh người dùng thật
  const adminIds = [...OWNER_UIDS, user.id];
  const segm = segmenter({ internalUsers: analytics.internalUsers, testGroups: analytics.testGroups, users: (users || []).map(u => ({ uid: u.id, email: u.email })), autoInternal: adminIds });
  const internalIds = [...segm.internal];
  const ev = seg === "all" ? journey || [] : seg === "internal" ? onlyUsers(journey || [], internalIds) : excludeUsers(journey || [], internalIds);
  const gEv = bySegment(gEvents, seg, e => segm.internal.has(e.uid) || segm.test.has(`project_${e.pid}`));
  const usersSeg = bySegment(users || [], seg, u => segm.internal.has(u.id));
  const bizSeg = bySegment(biz || [], seg, segm.isInternalEvent);
  const autoWhy = u => (OWNER_UIDS.includes(u.id) ? "chủ sở hữu" : u.id === user.id ? "admin đang đăng nhập" : /@uniplan-test\.dev$/i.test(u.email || "") ? "email thử nghiệm" : "");
  const keepSession = r => (seg === "all" ? true : seg === "internal" ? Boolean(r.uid && segm.internal.has(r.uid)) : !(r.uid && segm.internal.has(r.uid)));
  const internalSids = new Set([...(journey || []), ...stream, ...presence].filter(e => e.uid && segm.internal.has(e.uid)).map(e => e.sid));
  const keepJourney = e => { const internal = (e.uid && segm.internal.has(e.uid)) || internalSids.has(e.sid); return seg === "all" ? true : seg === "internal" ? internal : !internal; };
  const segInfo = seg === "real" ? `Người dùng thực · đã loại ${segm.internal.size} tài khoản nội bộ${segm.test.size ? ` và ${segm.test.size} nhóm thử nghiệm` : ""}` : seg === "internal" ? "Chỉ nội bộ & thử nghiệm" : "Tất cả dữ liệu (gồm nội bộ)";
  const groupsSeg = data ? bySegment(data.groups, seg, g => segm.test.has(g.bid)) : [];
  const errGroups = groupErrors(ev);
  const p1Errors = errGroups.filter(g => { const s = errorState(g, errStates); return s.priority === "P1" && !["fixed", "ignored"].includes(s.status); }).length;
  const acts = data ? actionItems({ p1Errors, users: usersSeg, biz: bizSeg, journey: ev, sync: analytics.lastSync, feedback, payments: canRevenue ? payments : null, plansExpiring: stats?.expiring || 0, logs: logs || [], authCount: seg === "all" ? authCount : null, now: Date.now() }) : [];
  const loading = !data || !users || journey === null || biz === null;
  const groupsTable = (
    <>
      <div className="ad-tools">
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm theo tên nhóm hoặc trưởng nhóm…" />
        <div className="ad-seg">{[["all", "Tất cả"], ["pro", "Pro"], ["plus", "Plus"], ["free", "Free"]].map(([id, t]) => <button key={id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{t}</button>)}</div>
        <button className="ad-btn ghost" onClick={load}>↻ Làm mới</button>
      </div>
      <div className="ad-table-w">
        <table className="ad-table">
          <thead><tr><th>Nhóm / workspace</th><th>Loại</th><th>Thành viên</th><th>Gói</th><th /></tr></thead>
          <tbody>
            {groups.map(g => { const [ic, kn] = KIND[g.kind] || KIND.project; return (
              <tr key={g.bid}>
                <td><div className="ad-user"><span className="ad-kind">{ic}</span><span><b>{g.name || "(chưa đặt tên)"}</b><small>{g.ownerName ? `Trưởng nhóm / chủ: ${g.ownerName}` : "—"}</small></span></div></td>
                <td>{kn}</td><td>{g.memberCount}</td><td><PlanBadge sub={data.plans[g.bid]} /></td>
                <td className="ad-act"><button className="ad-btn ghost" onClick={() => setEditing(g)}>Quản lý gói</button></td>
              </tr>
            ); })}
            {data && !groups.length && <tr><td colSpan={5} className="ad-empty">{data.groups.length ? "Không có nhóm khớp bộ lọc." : "Chưa có nhóm nào."}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
  return (
    <div className="cc-app">
      <aside className="cc-side">
        <div className="cc-brand"><span className="cc-shield">🛡</span><div><b>ONTA Admin</b><small>Control Center</small></div></div>
        <nav>
          {MENU.map(([group, items]) => {
            const shown = items.filter(([id]) => tabAllowed(id, adminRole, adminGrants));
            return shown.length ? (
              <div key={group} className="cc-group"><small>{group}</small>
                {shown.map(([id, n, t, d]) => <button key={id} className={tab === id ? "on" : ""} onClick={() => go(id)}><i>{n}</i><span><b>{t}{id === "actions" && acts.length ? <u className={`cc-badge ${acts.some(a => a.level === "bad") ? "bad" : ""}`}>{acts.length}</u> : null}{id === "live" ? <u className="cc-badge live">{presence.filter(r => r.state !== "ended" && Date.now() - Date.parse(r.lastAt) <= 150000 && keepSession(r)).length}</u> : null}</b><em>{d}</em></span></button>)}
              </div>
            ) : null;
          })}
        </nav>
        <div className="cc-me"><small>{user.email} · {ROLES[adminRole]?.name}</small><button className="ad-btn ghost" onClick={back}>← Về ứng dụng</button></div>
      </aside>
      <main className="cc-main">
        {mode === "demo" && <div className="ad-note">Chế độ demo – dữ liệu nằm trên trình duyệt này.</div>}
        {data && users && <GlobalSearch go={go} sources={{ users: adminRole === "analyst" ? usersSeg.map(x => ({ id: x.id })) : usersSeg, groups: data.groups, orders: orders || [], biz: biz || [], presence, journey: journey || [], logs: logs || [] }} />}
        <div className="cc-seg" role="group" aria-label="Tập dữ liệu">
          <span className="cc-env">Môi trường: <b>{mode === "demo" ? "Demo" : "Production"}</b></span>
          <small>Đối tượng:</small>{SEGMENTS.map(([id, t]) => <button key={id} className={seg === id ? "on" : ""} onClick={() => setSeg(id)}>{t}</button>)}
          <em>{seg === "real" ? `đã loại ${segm.internal.size} người nội bộ${segm.test.size ? ` và ${segm.test.size} nhóm thử nghiệm` : ""}` : seg === "internal" ? "chỉ người nội bộ & nhóm thử nghiệm" : "toàn bộ dữ liệu"} · đánh dấu ở mục 08 Cài đặt</em>
        </div>
        {error && <div className="ad-error">{error} <button className="ad-btn ghost" onClick={load}>Thử lại</button></div>}
        {Object.keys(srcErr).length > 0 && <div className="ad-error">Không đọc được dữ liệu – các số liệu liên quan đang thiếu, KHÔNG phải là không có người dùng: {Object.entries(srcErr).map(([k, m]) => `${{ journey: "hành trình (truy cập, bấm, trang)", groupEvents: "sự kiện nhóm", biz: "sự kiện nghiệp vụ" }[k]}: ${m}`).join(" · ")} <button className="ad-btn ghost" onClick={load}>Thử lại</button></div>}
        {loading && !error ? <div className="cc-loading"><span className="ad-skel wide" /><span className="ad-skel wide" /></div> : (
          <>
            {tab === "overview" && (
              <ExecOverview users={usersSeg} journey={ev} stream={stream} biz={bizSeg} groups={groupsSeg} plans={data.plans} groupEvents={gEv} presence={presence} keepSession={keepSession} keepJourney={keepJourney} tick={tick}
                feedback={feedback} orders={orders} payments={payments} logs={logs || []} sync={analytics.lastSync} authCount={seg === "all" ? authCount : null} svc={svc} days={days} setDays={setDays} segInfo={segInfo}
                onSync={resync} syncing={syncing} go={go} stats={stats} effectivePlan={effectivePlan} payEnabled={Boolean(isPaymentEnabled)} canRevenue={canRevenue} acts={acts} srcErr={srcErr} masked={adminRole === "analyst"} />
            )}
            {tab === "errors" && <ErrorCenter groups={errGroups} states={errStates} journey={ev} canEdit={["super", "ops"].includes(adminRole)} onSave={async (id, v) => { try { await backend.adminSetErrorState(id, v); setErrStates(s => ({ ...s, [id]: v })); notify("Đã lưu", "success"); } catch (e) { notify(e.message, "error"); } }} />}
            {tab === "releases" && <ReleasesSection stats={versionStats(ev, errGroups)} />}
            {tab === "live" && <LiveMonitor presence={presence} keepSession={keepSession} go={go} tick={tick} />}
            {tab === "actions" && <ActionCenter items={acts} go={go} canEdit={["super", "ops", "support"].includes(adminRole)} />}
            {tab === "features" && <FeaturesSection journey={ev} biz={bizSeg} days={days} setDays={setDays} />}
            {tab === "security" && <SecurityCenter logs={logs} journey={ev} reload={async () => setLogs(await backend.adminListLogs())} />}
            {tab === "data" && <TrackingSelfTest />}
            {tab === "data" && <DataCenter journey={ev} biz={bizSeg} users={usersSeg} authCount={seg === "all" ? authCount : null} sync={analytics.lastSync} history={analytics.history} presenceCount={presence.length} srcErr={srcErr} />}
            {tab === "journey" && <><div className="cc-h"><div><h1>Hành trình & phễu</h1><p>Mỗi người đã đi tới đâu, bao nhiêu người tới từng mốc và dừng lại ở đâu.</p></div></div><div className="v4"><UsageProgress users={usersSeg} journey={ev} biz={bizSeg} days={days} go={go} /></div><h2 className="cc-h2">Phễu chi tiết theo từng hành trình</h2><JourneySection events={ev} users={usersSeg} days={days} setDays={setDays} /></>}
            {tab === "behavior" && <BehaviorSection events={ev} groupEvents={gEv} days={days} setDays={setDays} />}
            {tab === "users" && <UsersCenter users={usersSeg} groups={data.groups} plans={data.plans} events={ev} biz={bizSeg} presence={presence} feedback={feedback} logs={logs} internal={segm.internal} me={user} initial={query.u || ""} initialFilter={query.f || "all"} key={query.f || "all"} analytics={analytics} onSaveAnalytics={saveAnalytics} reloadLogs={async () => setLogs(await backend.adminListLogs())} />}
            {tab === "retention" && <RetentionSection users={usersSeg} journey={ev} biz={bizSeg} groups={groupsSeg} groupEvents={gEv} go={go} masked={adminRole === "analyst"} />}
            {tab === "spaces" && (
              <SpacesSection groups={data.groups} plans={data.plans} groupEvents={gEv}>
                <h2 className="cc-h2">Danh sách nhóm & gói</h2>
                {groupsTable}
                <h2 className="cc-h2">Chỉ số làm việc nhóm (Education)</h2>
                <MetricsAdmin groups={data.groups} plans={data.plans} users={users} />
              </SpacesSection>
            )}
            {tab === "billing" && (
              <>
                <div className="cc-h"><div><h1>Gói dịch vụ & doanh thu</h1><p>Gói tính theo nhóm / workspace. Plus 29.000đ, Pro 79.000đ mỗi nhóm mỗi tháng.</p></div></div>
                <div className="ad-kpis">
                  {[["Tổng nhóm / workspace", stats?.total], ["Đang dùng Plus", stats?.plus], ["Đang dùng Pro", stats?.pro], ["Hết hạn trong ≤ 7 ngày", stats?.expiring]].map(([t, v], i) => (
                    <div key={t} className={i === 3 && v ? "warn" : ""}><small>{t}</small><b>{v ?? "—"}</b></div>
                  ))}
                </div>
                <PaymentsAdmin />
                <h2 className="cc-h2">Cấp / thu hồi gói thủ công</h2>
                {groupsTable}
              </>
            )}
            {tab === "monitor" && <MonitorSection events={ev} logs={logs} />}
            {tab === "settings" && <SettingsSection><ClassifyCard users={users} groups={data.groups} cfg={analytics} auto={autoWhy} onSave={saveAnalytics} /><h2 className="cc-h2">Hệ thống email nhắc việc</h2><NudgeAdmin /></SettingsSection>}
            {tab === "support" && <SupportSection events={ev} users={users} />}
            {tab === "reports" && (
              <ReportsSection events={ev} users={usersSeg} groups={data.groups} plans={data.plans}>
                <section className="cc-card"><h3>Nhật ký thao tác admin</h3><p className="cc-note">Audit Log (lọc theo thao tác, admin, các lần bị từ chối) nằm ở mục 6.1 Quyền Admin & Audit Log.</p><button className="ad-btn ghost" onClick={() => go("security")}>Mở Audit Log →</button></section>
              </ReportsSection>
            )}
          </>
        )}
      </main>

      {editing && (
        <PlanSheet group={editing} sub={data.plans[editing.bid]} onClose={() => setEditing(null)}
          onSave={async (plan, detail) => {
            try { await backend.adminSetGroupPlan(user, editing, plan, detail); notify("Đã cập nhật gói của nhóm", "success"); await load(); }
            catch (e) { notify(e?.message || "Không cập nhật được.", "error"); throw e; }
          }} />
      )}
    </div>
  );
}
