// ONTA Admin V5.0 – các trang bổ sung theo đặc tả: 02.2 Phiên & đăng nhập · 02.3 Workspace & thành viên · 02.5 Hỗ trợ (ticket)
// · 04.1 Người dùng & tăng trưởng · 04.6 Phân tích workspace · 04.7 Doanh thu & báo cáo · 05.3 Thông báo & email · 05.5 Tài nguyên, chi phí & sao lưu
// · 06.1 Phân quyền Admin + phê duyệt · 06.2 Trung tâm bảo mật · 06.3 Nhật ký kiểm toán · 06.4 Vòng đời dữ liệu & yêu cầu dữ liệu
// · Hiệu quả vận hành Admin · Chuông thông báo & hồ sơ quản trị viên. Chỉ dữ liệu thật; chưa có nguồn → nói rõ "Chưa đo".
import { noticeStats, forecastAccuracy } from "../lib/quality.js";
import { ActivityHistory } from "./AdminHistory.jsx";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { formatDateTime, todayStr, toDateStr, addDays } from "../lib/date.js";
import { downloadFile } from "../lib/utils.js";
import { Chart } from "./AdminCenter.jsx";
import { FEEDBACK_TYPES } from "../components/Feedback.jsx";
import { ROLES, MATRIX, ROLE_IDS, GRANTABLE, CAPS, cellLabel, can } from "../lib/adminRoles.js";
import { DEVICE, AREAS } from "../lib/live.js";
import { loginStats, sessionRows, sessionAnomalies, workspaceRows, lifecycleFunnel, newWorkspacesByWeek, WS_LIFECYCLE, WS_ACTIVITY, growthSeries, growthCompare, adminOpsMetrics, APPROVAL_KINDS, APPROVAL_STATUS, LARGE_EXPORT, canApprove, approvalExpired, DATA_LIFECYCLE, LIFECYCLE_MODE, DATA_REQ_STEPS, ticketCode, TICKET_STATUS, ticketOverdue, ENVS } from "../lib/adminV5.js";
import { cohortRetention, dauWauMau, userHealth, finance, activityByDay, dauWauMauOn } from "../lib/adminInsights.js";
import { effectivePlan } from "../lib/plans.js";
import { CMS_KEYS } from "../lib/cms.js";

const DAY = 86400000;
const num = v => (v == null ? "Chưa đo được" : Number(v).toLocaleString("vi-VN"));
const pctS = v => (v == null ? "Chưa đủ dữ liệu" : `${String(v).replace(".", ",")}%`);
const vnd = n => `${Number(n || 0).toLocaleString("vi-VN")}đ`;
const hrs = h => (h == null ? "Chưa đủ dữ liệu" : h < 1 ? `${Math.max(1, Math.round(h * 60))} phút` : h < 48 ? `${String(h).replace(".", ",")} giờ` : `${(h / 24).toFixed(1).replace(".", ",")} ngày`);
const KIND = { project: "Education", work: "Work", family: "Family" };
function Stat({ label, value, sub, warn, onClick }) { const C = onClick ? "button" : "div"; return <C className={`v4-stat ${onClick ? "btn" : ""} ${warn ? "warn" : ""}`} onClick={onClick}><small>{label}</small><b>{value}</b>{sub && <span>{sub}</span>}</C>; }
function H({ title, sub, children }) { return <div className="cc-h"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children}</div>; }
const csvOut = (name, head, rows) => { const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`; downloadFile(name, "﻿" + [head, ...rows].map(r => r.map(esc).join(",")).join("\n"), "text/csv;charset=utf-8"); };

// ===================== Phê duyệt thay đổi nhạy cảm =====================
/** Số Super Admin (để biết có người thứ hai phê duyệt hay không). Không đọc được → coi là 1. */
export function useSuperCount() {
  const { backend, adminRole } = useApp();
  const [n, setN] = useState(1);
  useEffect(() => { if (["super", "ops"].includes(adminRole)) backend.adminUserAction?.("admins").then(r => setN(Math.max(1, (r.admins || []).filter(a => a.role === "super").length)), () => setN(1)); }, [backend, adminRole]);
  return n;
}
const rid = () => `AP-${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
export async function requestApproval(backend, user, { kind, title, payload, reason }) {
  const id = rid();
  const req = { id, kind, title: title.slice(0, 200), payload, reason, requestedBy: user.id, requestedByEmail: user.email, requestedAt: new Date().toISOString(), status: "pending" };
  await backend.adminSetDoc("adminConfig", "approvals", { [id]: req });
  await backend.adminLog?.(user, "approval_request", { id, label: APPROVAL_KINDS[kind] }, `${title} · lý do: ${reason}`, { reason, result: "pending" }).catch(() => {});
  return id;
}
export function useApprovals() {
  const { backend } = useApp();
  const [map, setMap] = useState(null);
  const load = () => backend.adminGetDoc?.("adminConfig", "approvals").then(d => setMap(d || {}), () => setMap({}));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const list = Object.values(map || {}).sort((a, b) => String(b.requestedAt).localeCompare(String(a.requestedAt)));
  return { list, loaded: map !== null, reload: load };
}
/** Thực hiện yêu cầu đã duyệt. */
async function execute(backend, user, req) {
  if (req.kind === "setrole") return backend.adminUserAction("setrole", "", req.payload);
  if (req.kind === "security") return backend.adminSetAppConfig(user, req.payload.patch, `Phê duyệt ${req.id}: ${req.title}`, { reason: req.reason, changes: req.payload.changes, role: "super", target: "config/app#security" });
  return null; // export_large: người đề nghị tự tải sau khi được duyệt
}
export function ApprovalsPanel({ compact = false, ap }) {
  const { backend, user, adminRole, notify } = useApp();
  const own = useApprovals();
  const { list, loaded, reload } = ap || own;
  const superCount = useSuperCount();
  const decide = async (req, ok) => {
    const chk = canApprove(req, { id: user.id, role: adminRole }, superCount);
    if (!chk.ok) { notify(chk.why, "error"); return; }
    const note = window.prompt(`${ok ? "Phê duyệt" : "Từ chối"}: ${req.title}\n${chk.self ? "Bạn đang TỰ phê duyệt (hệ thống chỉ có 1 Super Admin) – gõ lý do xác nhận:" : "Ghi chú quyết định:"}`);
    if (note === null || (chk.self && !note.trim())) return;
    try {
      if (ok) await execute(backend, user, req);
      const v = { ...req, status: ok ? (req.kind === "export_large" ? "approved" : "done") : "rejected", decidedBy: user.email, decidedAt: new Date().toISOString(), note: `${note.trim()}${chk.self ? " (tự phê duyệt – chỉ có 1 Super Admin)" : ""}` };
      await backend.adminSetDoc("adminConfig", "approvals", { [req.id]: v });
      await backend.adminLog?.(user, ok ? "approval_approve" : "approval_reject", { id: req.id, label: APPROVAL_KINDS[req.kind] }, `${req.title} · ${v.note}`, { reason: req.reason, result: v.status, self: Boolean(chk.self) }).catch(() => {});
      notify(ok ? "Đã phê duyệt và thực hiện" : "Đã từ chối", "success"); reload();
    } catch (e) { notify(e.message, "error"); }
  };
  const shown = compact ? list.filter(r => r.status === "pending") : list;
  return (
    <section className="cc-card"><h3>Phê duyệt thay đổi nhạy cảm {list.filter(r => r.status === "pending").length > 0 && <span className="cc-sev warn">{list.filter(r => r.status === "pending").length} chờ</span>}</h3>
      <p className="cc-note">Thay đổi quyền Admin, cấu hình bảo mật / dữ liệu, xuất từ {LARGE_EXPORT} dòng dữ liệu cá nhân và xuất bản nội dung pháp lý / giá phải có lý do và được Super Admin <b>khác người đề nghị</b> phê duyệt. Hệ thống hiện có {superCount} Super Admin{superCount <= 1 ? " – người đó tự xác nhận, nhật ký ghi rõ “tự phê duyệt”" : ""}. Yêu cầu quá 7 ngày tự hết hạn.</p>
      {!loaded ? <span className="ad-skel wide" /> : (
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Mã</th><th>Loại</th><th>Nội dung</th><th>Lý do</th><th>Người đề nghị</th><th>Trạng thái</th><th /></tr></thead>
          <tbody>{shown.slice(0, 50).map(r => { const exp = approvalExpired(r); return (
            <tr key={r.id}><td><code>{r.id}</code></td><td>{APPROVAL_KINDS[r.kind]}</td><td>{r.title}</td><td>{r.reason}</td><td>{r.requestedByEmail}<small className="cc-sub">{formatDateTime(r.requestedAt)}</small></td>
              <td><span className={`cc-sev ${r.status === "pending" && !exp ? "warn" : r.status === "rejected" ? "bad" : "ok"}`}>{exp ? APPROVAL_STATUS.expired : APPROVAL_STATUS[r.status]}</span>{r.decidedBy && <small className="cc-sub">{r.decidedBy} · {formatDateTime(r.decidedAt)}{r.note ? ` · ${r.note}` : ""}</small>}</td>
              <td className="ad-act">{r.status === "pending" && !exp && adminRole === "super" && <><button className="ad-btn primary sm" onClick={() => decide(r, true)}>Phê duyệt</button><button className="ad-btn ghost sm" onClick={() => decide(r, false)}>Từ chối</button></>}</td></tr>
          ); })}{!shown.length && <tr><td colSpan={7} className="ad-empty">{compact ? "Không có yêu cầu chờ phê duyệt." : "Chưa có yêu cầu phê duyệt nào."}</td></tr>}</tbody></table></div>
      )}
    </section>
  );
}

// ===================== 06.1 Phân quyền Admin =====================
export function RolesCenter({ reload }) {
  const { backend, adminRole, adminGrants, user, notify } = useApp();
  const [adm, setAdm] = useState(null);
  const [err, setErr] = useState("");
  const [f, setF] = useState({ email: "", role: "ops", grants: [], reason: "" });
  const load = () => backend.adminUserAction("admins").then(r => { setAdm(r); setErr(""); }, e => { setAdm(null); setErr(e.message); });
  useEffect(() => { if (["super", "ops"].includes(adminRole)) load(); }, [adminRole]); // eslint-disable-line react-hooks/exhaustive-deps
  const isSuper = adminRole === "super";
  const ap = useApprovals();
  const ask = async (email, role, grants, reason) => {
    if (!reason?.trim()) { notify("Ghi lý do thay đổi quyền", "error"); return; }
    const title = role === "none" ? `Gỡ quyền admin của ${email}` : `Đặt ${email} = ${ROLES[role].name}${grants.length ? ` + ${grants.map(g => CAPS[g]).join(", ")}` : ""}`;
    if (role === "super" || role === "none") { const typed = window.prompt(`Xác nhận ${role === "none" ? "GỠ quyền admin" : "cấp Super Admin"} – gõ lại email: ${email}`); if ((typed || "").trim().toLowerCase() !== email.toLowerCase()) { notify("Email xác nhận không khớp – chưa tạo yêu cầu", "error"); return; } }
    try { await requestApproval(backend, user, { kind: "setrole", title, payload: { email, role, grants }, reason: reason.trim() }); notify("Đã tạo yêu cầu – phê duyệt ở bảng bên dưới để thực hiện", "success"); setF({ email: "", role: "ops", grants: [], reason: "" }); ap.reload(); reload?.(); }
    catch (e) { notify(e.message, "error"); }
  };
  return (
    <div className="v4">
      <H title="Phân quyền Admin" sub="Quyền được kiểm tra trên máy chủ (Admin SDK) và Firestore Rules – không chỉ ẩn nút. Mọi thay đổi quyền phải có lý do, được phê duyệt và ghi Audit Log." />
      <section className="cc-card"><h3>Quyền của bạn</h3><p className="cc-row"><span>{user.email}</span><b>{ROLES[adminRole]?.name}{adminGrants.length ? ` + ${adminGrants.map(g => CAPS[g]).join(", ")}` : ""}</b></p><p className="cc-note">{ROLES[adminRole]?.desc}</p></section>
      <section className="cc-card"><h3>Ma trận phân quyền nhân sự Admin</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Quyền</th>{ROLE_IDS.map(r => <th key={r}>{ROLES[r].name}</th>)}</tr></thead>
          <tbody>{MATRIX.map(([id, name, ...cells]) => <tr key={id}><td>{name}</td>{cells.map((c, i) => <td key={i} className={c === true ? "v4-yes" : c === false ? "v4-no" : ""}>{cellLabel(c, id)}</td>)}</tr>)}</tbody></table></div>
        <p className="v4-foot">“Nếu được cấp” / “Không mặc định”: Super Admin cấp thêm cho từng người. Cấp / gỡ Super Admin chỉ chủ sở hữu ONTA làm được.</p>
      </section>
      <section className="cc-card"><h3>Danh sách admin</h3>
        {!["super", "ops"].includes(adminRole) ? <p className="cc-note">Chỉ Super Admin / Operations xem danh sách quyền admin.</p> : err ? <div className="ad-error">{err}</div> : !adm ? <p className="cc-note">Đang tải…</p> : (
          <>
            <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Admin</th><th>Vai trò</th><th>Quyền cấp thêm</th><th>Từ</th><th /></tr></thead>
              <tbody>{adm.admins.map(a => (
                <tr key={a.uid}><td><b>{a.email || a.uid}</b>{a.owner && <small className="cc-sub">Chủ sở hữu ONTA</small>}</td><td>{ROLES[a.role]?.name}</td><td>{a.grants.map(g => CAPS[g]).join(", ") || "—"}</td><td>{a.since ? formatDateTime(a.since) : "—"}</td>
                  <td className="ad-act">{isSuper && !a.owner && a.uid !== user.id && (<>
                    <select defaultValue="" onChange={e => { const r = e.target.value; e.target.value = ""; if (r) ask(a.email, r, [], window.prompt("Lý do đổi vai trò:") || ""); }}><option value="">Đổi vai trò…</option>{ROLE_IDS.filter(r => r !== a.role).map(r => <option key={r} value={r}>{ROLES[r].name}</option>)}</select>
                    <button className="ad-btn danger sm" onClick={() => ask(a.email, "none", [], window.prompt("Lý do gỡ quyền:") || "")}>Gỡ quyền</button></>)}</td></tr>
              ))}</tbody></table></div>
            {isSuper && (
              <div className="v4-grant">
                <h4>Đề nghị cấp quyền admin</h4>
                <input className="cc-input" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} placeholder="Email tài khoản ONTA" />
                <select value={f.role} onChange={e => setF({ ...f, role: e.target.value, grants: [] })}>{ROLE_IDS.map(r => <option key={r} value={r}>{ROLES[r].name}</option>)}</select>
                {(GRANTABLE[f.role] || []).map(g => <label key={g} className="cc-check"><input type="checkbox" checked={f.grants.includes(g)} onChange={e => setF({ ...f, grants: e.target.checked ? [...f.grants, g] : f.grants.filter(x => x !== g) })} /> Cấp thêm: {CAPS[g]}</label>)}
                <input className="cc-input" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="Lý do (bắt buộc)" maxLength={300} />
                <button className="ad-btn primary" disabled={!/@/.test(f.email) || !f.reason.trim()} onClick={() => ask(f.email.trim(), f.role, f.grants, f.reason)}>Tạo yêu cầu cấp quyền</button>
              </div>
            )}
          </>
        )}
      </section>
      <ApprovalsPanel ap={ap} />
    </div>
  );
}

// ===================== 06.2 Trung tâm bảo mật =====================
export function SecurityHub({ logs = [], journey = [], presence = [], go }) {
  const now = Date.now();
  const L = logs || [];
  const since7 = new Date(now - 7 * DAY).toISOString();
  const ls = loginStats(journey, { from: since7 });
  const rows = useMemo(() => sessionRows(journey.filter(e => e.at >= since7), presence), [journey, presence]); // eslint-disable-line react-hooks/exhaustive-deps
  const anomalies = sessionAnomalies(rows, journey, now);
  const c7 = a => L.filter(l => l.action === a && l.at >= since7).length;
  return (
    <div className="v4">
      <H title="Trung tâm bảo mật" sub="Cảnh báo xác thực, thao tác admin bị từ chối, phiên bất thường và quyền riêng tư. Đây là cảnh báo nghi ngờ – cần Admin xác nhận trước khi kết luận." />
      <div className="v4-stats">
        <Stat label="Đăng nhập thất bại (7 ngày)" value={ls.fail} sub={`Tỷ lệ thất bại ${pctS(ls.failRate)}`} warn={ls.fail >= 5} />
        <Stat label="Phiên bất thường" value={anomalies.length} sub="Nhiều lần sai mật khẩu / lỗi / nhiều thiết bị" warn={anomalies.length > 0} />
        <Stat label="Thao tác admin bị từ chối" value={c7("denied")} sub="7 ngày · đã ghi Audit Log" warn={c7("denied") > 0} />
        <Stat label="Thay đổi quyền admin" value={c7("permission_changed")} sub="7 ngày" />
      </div>
      <div className="cc-grid2">
        <section className="cc-card"><h3>Mã lỗi xác thực (7 ngày)</h3>{ls.codes.map(([c, n]) => <p key={c} className="cc-row"><span><code>{c}</code></span><b>{n}</b></p>)}{!ls.codes.length && <p className="cc-ok">Không có lỗi đăng nhập / đăng ký.</p>}</section>
        <section className="cc-card"><h3>Phiên có dấu hiệu bất thường</h3>{anomalies.map((a, i) => <p key={i} className="cc-row"><span>{a.why}</span><b>{a.uid ? <button className="cc-link" onClick={() => go("users", { u: a.uid })}>User #{a.uid.slice(0, 5)}</button> : a.sid ? <code>{a.sid.slice(0, 8)}</code> : "Toàn hệ thống"}</b></p>)}{!anomalies.length && <p className="cc-ok">Không phát hiện phiên bất thường.</p>}<button className="v4-more" onClick={() => go("sessions")}>Mở Phiên & đăng nhập →</button></section>
      </div>
      <div className="cc-grid2">
        <section className="cc-card"><h3>Thao tác nhạy cảm (7 ngày)</h3>
          {[["user_disable", "Vô hiệu hoá tài khoản"], ["user_revoke", "Thu hồi phiên"], ["permission_changed", "Thay đổi quyền"], ["config", "Đổi cấu hình"], ["cms_publish", "Xuất bản nội dung"], ["export", "Xuất dữ liệu"], ["approval_approve", "Phê duyệt"], ["approval_reject", "Từ chối phê duyệt"]].map(([a, t]) => <p key={a} className="cc-row"><span>{t}</span><b>{c7(a)}</b></p>)}
          <button className="v4-more" onClick={() => go("audit")}>Mở Nhật ký kiểm toán →</button>
        </section>
        <section className="cc-card"><h3>Quyền riêng tư</h3>
          <p className="cc-note">Admin không xem nội dung bài, tài liệu, tin nhắn của nhóm. Analytics không ghi mật khẩu, token, khoá API hay nội dung người dùng gõ. Không có Session Replay (ONTA không ghi lại màn hình người dùng).</p>
          <p className="cc-row"><span>Lượt xem hồ sơ người dùng (7 ngày)</span><b>{c7("view_profile")}</b></p>
          <p className="cc-row"><span>Lượt xuất dữ liệu (7 ngày)</span><b>{c7("export")}</b></p>
          <button className="v4-more" onClick={() => go("data")}>Vòng đời dữ liệu & yêu cầu dữ liệu →</button>
        </section>
      </div>
    </div>
  );
}

// ===================== 06.3 Nhật ký kiểm toán =====================
const LOG_KIND = [["", "Mọi thao tác"], ["denied", "Bị từ chối"], ["permission_changed", "Thay đổi quyền"], ["approval_", "Phê duyệt"], ["user_", "Tài khoản"], ["set_", "Gói dịch vụ"], ["config", "Cấu hình"], ["cms_", "Nội dung CMS"], ["media_", "Media"], ["admin_login", "Đăng nhập Admin"], ["view_profile", "Xem hồ sơ"], ["classify", "Phân loại nội bộ"], ["export", "Xuất dữ liệu"], ["backup", "Sao lưu / khôi phục"], ["data_request", "Yêu cầu dữ liệu"]];
export function AuditLog({ logs, reload }) {
  const { backend, user, adminRole, adminGrants } = useApp();
  const [kind, setKind] = useState("");
  const [by, setBy] = useState("");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [open, setOpen] = useState(null);
  if (logs === null) return <div className="v4"><H title="Nhật ký kiểm toán" /><div className="ad-note">Vai trò của bạn không được xem Audit Log (Support / Analyst cần được Super Admin cấp quyền “Xem Audit Log”).</div></div>;
  const L = logs || [];
  const admins = [...new Set(L.map(l => l.adminEmail).filter(Boolean))];
  const k = q.trim().toLowerCase();
  const shown = L.filter(l => (!kind || l.action === kind || (kind.endsWith("_") && l.action?.startsWith(kind))) && (!by || l.adminEmail === by) && (!from || l.at >= from) && (!k || `${l.targetEmail} ${l.targetId} ${l.detail} ${l.traceId} ${l.reason}`.toLowerCase().includes(k)));
  const canExport = can(adminRole, "export", adminGrants);
  return (
    <div className="v4">
      <H title="Nhật ký kiểm toán" sub="Admin, vai trò, thời điểm, đối tượng, hành động, kết quả, giá trị thay đổi, lý do và mã truy vết. Chỉ thêm – không sửa, không xoá (Firestore Rules)."><button className="ad-btn ghost" onClick={reload}>↻ Làm mới</button></H>
      <div className="v4-filters">
        <select value={kind} onChange={e => setKind(e.target.value)}>{LOG_KIND.map(([k2, t]) => <option key={k2} value={k2}>{t}</option>)}</select>
        <select value={by} onChange={e => setBy(e.target.value)}><option value="">Mọi admin</option>{admins.map(a => <option key={a} value={a}>{a}</option>)}</select>
        <label>Từ ngày <input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <input className="cc-input sm" value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm đối tượng, mã truy vết, lý do…" />
        <span className="v4-count">{shown.length} bản ghi</span>
        <button className="ad-btn ghost sm" disabled={!canExport} onClick={() => { backend.adminLog?.(user, "export", { id: "adminLogs", label: "Audit Log" }, `Xuất ${shown.length} dòng Audit Log`).catch(() => {}); csvOut(`audit-log-${todayStr()}.csv`, ["Thời điểm", "Admin", "Vai trò", "Hành động", "Đối tượng", "Chi tiết", "Lý do", "Kết quả", "Mã truy vết"], shown.map(l => [l.at, l.adminEmail, l.role, l.action, l.targetEmail || l.targetId, l.detail, l.reason, l.result, l.traceId])); }}>⬇ CSV</button>
      </div>
      <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Thời điểm</th><th>Admin</th><th>Vai trò</th><th>Hành động</th><th>Đối tượng</th><th>Chi tiết</th><th>Lý do</th><th>Kết quả</th><th>Mã truy vết</th></tr></thead>
        <tbody>{shown.slice(0, 300).map(l => (
          <tr key={l.id} className={`cc-click ${l.action === "denied" ? "v4-denied" : ""}`} onClick={() => setOpen(open === l.id ? null : l.id)}>
            <td>{formatDateTime(l.at)}</td><td>{l.adminEmail}</td><td>{l.role ? ROLES[l.role]?.name || l.role : "—"}</td><td><code>{l.action}</code></td><td>{l.targetEmail || l.targetId || "—"}</td>
            <td>{l.detail}{open === l.id && (l.changes || []).length > 0 && <div className="v4-changes">{l.changes.map(c => <div key={c.path}><code>{c.path}</code>: {c.from} → <b>{c.to}</b></div>)}</div>}</td>
            <td>{l.reason || "—"}</td><td>{l.action === "denied" ? <span className="cc-sev bad">Bị từ chối</span> : l.result ? <span className="cc-sev ok">{l.result}</span> : "—"}</td><td><code>{l.traceId || "—"}</code></td>
          </tr>
        ))}{!shown.length && <tr><td colSpan={9} className="ad-empty">Không có bản ghi phù hợp.</td></tr>}</tbody></table></div>
      <p className="v4-foot">Bấm một dòng để xem giá trị trước → sau. Hiển thị 300 / {L.length} bản ghi gần nhất đã tải (tối đa 500).</p>
    </div>
  );
}

// ===================== 06.4 Vòng đời dữ liệu & yêu cầu dữ liệu =====================
export function DataGovernance({ feedback = [], reload, journeyAll = [], env }) {
  const { backend, user, notify, adminRole } = useApp();
  const reqs = feedback.filter(f => f.type === "account");
  const upd = async (f, patch, detail) => { try { await backend.adminUpdateFeedback(f.id, { ...patch, updatedAt: new Date().toISOString() }); await backend.adminLog?.(user, "data_request", { id: f.id, label: f.email || f.uid || "" }, detail).catch(() => {}); notify("Đã cập nhật", "success"); reload?.(); } catch (e) { notify(e.message, "error"); } };
  const envCount = Object.fromEntries(ENVS.map(([k]) => [k, journeyAll.filter(e => (e.env || "prod") === k).length]));
  return (
    <>
      <section className="cc-card"><h3>Đa môi trường – dữ liệu không cộng lẫn</h3>
        <p className="cc-note">Mỗi sự kiện ghi môi trường phát sinh: <b>Production</b> = onta-app.vercel.app · <b>Staging</b> = bản preview / tên miền khác · <b>Development</b> = máy lập trình. Bản demo (onta-demo) lưu trên trình duyệt, không ghi vào Firebase. Số liệu đang xem: <b>{ENVS.find(e => e[0] === env)?.[1]}</b>.</p>
        <div className="v4-stats">{ENVS.map(([k, t]) => <Stat key={k} label={t} value={envCount[k]} sub="sự kiện hành trình đã tải" />)}</div>
      </section>
      <section className="cc-card"><h3>Chính sách vòng đời dữ liệu</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Tình huống</th><th>ONTA xử lý thế nào</th><th>Cơ chế</th><th>Ở đâu</th></tr></thead>
          <tbody>{DATA_LIFECYCLE.map(r => <tr key={r.what}><td><b>{r.what}</b></td><td>{r.how}</td><td><span className={`cc-sev ${LIFECYCLE_MODE[r.mode][0]}`}>{LIFECYCLE_MODE[r.mode][1]}</span></td><td>{r.where}</td></tr>)}</tbody></table></div>
        <p className="v4-foot">Bảng mô tả đúng cách hệ thống đang chạy. Dòng “Chưa có chính sách đầy đủ” là việc còn phải làm, không phải tính năng đã có.</p>
      </section>
      <section className="cc-card"><h3>Yêu cầu dữ liệu của người dùng ({reqs.filter(f => f.status !== "done").length} đang mở)</h3>
        <p className="cc-note">Người dùng gửi qua nút ? → Góp ý / báo lỗi → loại Tài khoản. Quy trình: {DATA_REQ_STEPS.map(s => s[1]).join(" → ")}. Mỗi bước ghi Audit Log.</p>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Mã</th><th>Tài khoản</th><th>Nội dung</th><th>Loại yêu cầu</th><th>Bước</th><th>Gửi lúc</th></tr></thead>
          <tbody>{reqs.map(f => (
            <tr key={f.id}><td><code>{ticketCode(f.id)}</code></td><td>{f.email || (f.uid ? `User #${f.uid.slice(0, 5)}` : "Khách")}</td><td>{String(f.text).slice(0, 160)}</td>
              <td><select disabled={!["super", "ops", "support"].includes(adminRole)} value={f.dataReq?.kind || ""} onChange={e => upd(f, { dataReq: { ...(f.dataReq || {}), kind: e.target.value } }, `Phân loại yêu cầu dữ liệu: ${e.target.value}`)}><option value="">Chưa phân loại</option><option value="export">Xuất dữ liệu</option><option value="delete">Xoá tài khoản</option><option value="fix">Sửa thông tin</option><option value="other">Khác</option></select></td>
              <td><select disabled={!["super", "ops", "support"].includes(adminRole)} value={f.dataReq?.step || "received"} onChange={e => upd(f, { dataReq: { ...(f.dataReq || {}), step: e.target.value }, status: e.target.value === "closed" ? "done" : "doing", ...(e.target.value === "closed" ? { doneAt: new Date().toISOString() } : {}) }, `Yêu cầu dữ liệu → ${DATA_REQ_STEPS.find(s => s[0] === e.target.value)?.[1]}`)}>{DATA_REQ_STEPS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></td>
              <td>{formatDateTime(f.at)}</td></tr>
          ))}{!reqs.length && <tr><td colSpan={6} className="ad-empty">Chưa có yêu cầu dữ liệu nào.</td></tr>}</tbody></table></div>
      </section>
    </>
  );
}

// ===================== 02.2 Phiên & đăng nhập =====================
export function SessionsCenter({ journey = [], presence = [], users = [], keepSession, go, days, masked, authUsers }) {
  const now = Date.now();
  const from = new Date(now - days * DAY).toISOString();
  const ls = useMemo(() => loginStats(journey, { from }), [journey, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => sessionRows(journey.filter(e => e.at >= from), presence.filter(keepSession)), [journey, presence, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const anomalies = sessionAnomalies(rows, journey, now);
  const [onlyBad, setOnlyBad] = useState(false);
  const badSids = new Set(anomalies.map(a => a.sid));
  const shown = rows.filter(r => !onlyBad || badSids.has(r.sid)).slice(0, 300);
  const nameOf = uid => { const u = users.find(x => x.id === uid); return masked || !u ? `User #${uid.slice(0, 5)}` : u.name || u.email; };
  const authLast = Object.fromEntries((authUsers || []).map(u => [u.uid, u.lastSignIn]));
  return (
    <div className="v4">
      <H title="Phiên & đăng nhập" sub={`${days} ngày gần nhất. Phiên = một tab trình duyệt (session ID ngẫu nhiên). Firebase Auth không lưu lịch sử phiên – ONTA tự ghi qua sự kiện hành trình và heartbeat.`} />
      <div className="v4-stats">
        <Stat label="Đăng nhập thành công" value={ls.ok} sub="login_ok trong kỳ" />
        <Stat label="Đăng nhập thất bại" value={ls.fail} sub={`Tỷ lệ ${pctS(ls.failRate)}`} warn={ls.fail > 0} />
        <Stat label="Đăng ký thành công / thất bại" value={`${ls.signOk} / ${ls.signFail}`} />
        <Stat label="Phiên được theo dõi" value={rows.length} sub={`${rows.filter(r => r.uid).length} đã đăng nhập · ${rows.filter(r => !r.uid).length} khách`} />
        <Stat label="Phiên bất thường" value={anomalies.length} warn={anomalies.length > 0} onClick={() => setOnlyBad(!onlyBad)} sub={onlyBad ? "Đang lọc – bấm để bỏ lọc" : "Bấm để lọc"} />
      </div>
      <div className="cc-grid2">
        <section className="cc-card"><h3>Phương thức đăng nhập</h3><p className="cc-row"><span>Email & mật khẩu</span><b>{ls.ok} lượt</b></p><p className="cc-note">ONTA hiện chỉ hỗ trợ đăng nhập email & mật khẩu (Firebase Authentication).</p></section>
        <section className="cc-card"><h3>Mã lỗi xác thực</h3>{ls.codes.map(([c, n]) => <p key={c} className="cc-row"><span><code>{c}</code></span><b>{n}</b></p>)}{!ls.codes.length && <p className="cc-ok">Không có lỗi trong kỳ.</p>}</section>
      </div>
      <section className="cc-card"><h3>Danh sách phiên</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Phiên</th><th>Người dùng</th><th>Môi trường</th><th>Thiết bị</th><th>Trình duyệt</th><th>Bắt đầu</th><th>Heartbeat cuối</th><th>Sự kiện</th><th>Lỗi</th><th>Đăng nhập gần nhất (Auth)</th></tr></thead>
          <tbody>{shown.map(r => (
            <tr key={r.sid} className={badSids.has(r.sid) ? "v4-denied" : ""}>
              <td><code>{r.sid.slice(0, 8)}</code></td><td>{r.uid ? <button className="cc-link" onClick={() => go("users", { u: r.uid })}>{nameOf(r.uid)}</button> : "Khách"}</td>
              <td>{ENVS.find(e => e[0] === r.env)?.[1]}</td><td>{DEVICE[r.dev] || "—"}</td><td>{r.br || "—"}</td><td>{formatDateTime(r.first)}</td>
              <td>{r.heartbeat ? <>{formatDateTime(r.heartbeat)}{now - Date.parse(r.heartbeat) < 150000 && <small className="cc-sub v4-yes">đang trực tuyến</small>}</> : "Chưa có heartbeat"}</td>
              <td>{r.events}</td><td className={r.errors || r.loginFail ? "cc-err" : ""}>{r.errors + r.loginFail || "—"}</td><td>{r.uid && authLast[r.uid] ? formatDateTime(authLast[r.uid]) : "—"}</td>
            </tr>
          ))}{!shown.length && <tr><td colSpan={10} className="ad-empty">Không có phiên nào trong kỳ.</td></tr>}</tbody></table></div>
        <p className="v4-foot">Thu hồi phiên đăng nhập của một tài khoản: mở hồ sơ người dùng (02.1) → Bảo mật → Thu hồi phiên (cần quyền, ghi Audit Log).</p>
      </section>
    </div>
  );
}

// ===================== 02.3 Workspace & thành viên =====================
export function WorkspacesCenter({ groups = [], biz = [], plans = {}, feedback = [], testGroups = new Set(), days, onPlan, canPlan }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [act, setAct] = useState("");
  const [sort, setSort] = useState("created");
  const rows = useMemo(() => workspaceRows({ groups, biz, plans, effectivePlan, testGroups, feedback, days }), [groups, biz, plans, days, testGroups, feedback]);
  const k = q.trim().toLowerCase();
  const shown = rows.filter(r => (!kind || r.g.kind === kind) && (!act || r.activity === act) && (!k || `${r.g.name} ${r.g.ownerName} ${r.g.bid}`.toLowerCase().includes(k)))
    .sort((a, b) => (sort === "members" ? (b.g.memberCount || 0) - (a.g.memberCount || 0) : sort === "last" ? String(b.last).localeCompare(String(a.last)) : String(b.g.createdAt).localeCompare(String(a.g.createdAt))));
  const count = s => rows.filter(r => r.activity === s).length;
  return (
    <div className="v4">
      <H title="Workspace & thành viên" sub="Education, Work, Family ở cấp dịch vụ. Không mở tài liệu, tin nhắn hay bài làm bên trong nhóm." />
      <div className="v4-stats">
        <Stat label="Tổng workspace" value={rows.length} sub={`${rows.filter(r => r.g.kind === "project").length} Education · ${rows.filter(r => r.g.kind === "work").length} Work · ${rows.filter(r => r.g.kind === "family").length} Family`} />
        {Object.entries(WS_ACTIVITY).map(([s, t]) => <Stat key={s} label={t} value={count(s)} warn={s === "risk" && count(s) > 0} onClick={() => setAct(act === s ? "" : s)} sub={act === s ? "Đang lọc" : "Bấm để lọc"} />)}
      </div>
      <div className="v4-filters">
        <input className="cc-input sm" value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm tên, chủ sở hữu, mã…" />
        <select value={kind} onChange={e => setKind(e.target.value)}><option value="">Mọi loại</option>{Object.entries(KIND).map(([x, t]) => <option key={x} value={x}>{t}</option>)}</select>
        <select value={act} onChange={e => setAct(e.target.value)}><option value="">Mọi mức hoạt động</option>{Object.entries(WS_ACTIVITY).map(([x, t]) => <option key={x} value={x}>{t}</option>)}</select>
        <select value={sort} onChange={e => setSort(e.target.value)}><option value="created">Mới tạo trước</option><option value="last">Hoạt động gần nhất</option><option value="members">Nhiều thành viên</option></select>
        <span className="v4-count">{shown.length} workspace</span>
        <button className="ad-btn ghost sm" onClick={() => csvOut(`workspace-${todayStr()}.csv`, ["Workspace ID", "Tên", "Loại", "Owner", "Ngày tạo", "Thành viên", "Mức hoạt động", "Gói", "Hết hạn", "Thử nghiệm"], shown.map(r => [r.g.bid, r.g.name, KIND[r.g.kind], r.g.ownerName, r.g.createdAt, r.g.memberCount, WS_ACTIVITY[r.activity], r.plan.tier, r.plan.until || "", r.test ? "Có" : ""]))}>⬇ CSV</button>
      </div>
      <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Workspace ID</th><th>Tên</th><th>Loại</th><th>Owner</th><th>Ngày tạo</th><th>Thành viên</th><th>Trạng thái</th><th>Mức hoạt động</th><th>Vòng đời</th><th>Gói</th><th>Hết hạn</th><th>Thử nghiệm</th><th>Hỗ trợ</th><th /></tr></thead>
        <tbody>{shown.map(r => (
          <tr key={r.g.bid}>
            <td><code>{r.g.bid}</code></td><td><b>{r.g.name || "(chưa đặt tên)"}</b></td><td>{KIND[r.g.kind]}</td><td>{r.g.ownerName || "—"}</td><td>{r.g.createdAt ? formatDateTime(r.g.createdAt) : "—"}</td><td>{r.g.memberCount}</td>
            <td>{r.g.dissolvedAt ? <span className="cc-sev bad">Đã giải tán – chờ xoá</span> : r.g.locked ? <span className="cc-sev warn">Hạn chế (khoá nhận thành viên)</span> : <span className="cc-sev ok">Khả dụng</span>}</td>
            <td><span className={`cc-sev ${r.activity === "active" ? "ok" : r.activity === "risk" ? "warn" : r.activity === "stopped" ? "bad" : "info"}`}>{WS_ACTIVITY[r.activity]}</span>{r.last && <small className="cc-sub">{formatDateTime(r.last)}</small>}</td>
            <td><span className="v4-dots">{WS_LIFECYCLE.map(([s, t]) => <i key={s} className={r.stages[s] ? "on" : ""} title={t} />)}</span><small className="cc-sub">{r.reached}/6</small></td>
            <td>{r.plan.tier === "free" ? "Free" : r.plan.tier === "plus" ? "Plus" : "Pro"}</td><td>{r.plan.until ? r.plan.until : "—"}</td><td>{r.test ? <span className="cc-sev info">Nội bộ / test</span> : "—"}</td><td>{r.tickets || "—"}</td>
            <td>{canPlan && <button className="ad-btn ghost sm" onClick={() => onPlan(r.g)}>Quản lý gói</button>}</td>
          </tr>
        ))}{!shown.length && <tr><td colSpan={14} className="ad-empty">{groups.length ? "Không có workspace khớp bộ lọc." : "Chưa có workspace nào."}</td></tr>}</tbody></table></div>
      <p className="v4-foot">Mức hoạt động = có thao tác nghiệp vụ do người dùng thực hiện trong {days} ngày (sự kiện hệ thống / được giao việc không tính). “Có nguy cơ ngừng dùng” = có hoạt động trước đây nhưng không có trong kỳ, chưa quá 30 ngày. Vòng đời: {WS_LIFECYCLE.map(x => x[1]).join(" → ")} – là các mốc theo thời gian, độc lập với trạng thái gói.</p>
    </div>
  );
}

// ===================== 04.6 Phân tích workspace =====================
export function WorkspaceAnalytics({ groups = [], biz = [], plans = {}, days, testGroups }) {
  const rows = useMemo(() => workspaceRows({ groups, biz, plans, effectivePlan, testGroups, days }), [groups, biz, plans, days, testGroups]);
  const fun = lifecycleFunnel(rows);
  const weekly = newWorkspacesByWeek(groups);
  const byKind = Object.entries(KIND).map(([k, t]) => { const l = rows.filter(r => r.g.kind === k); return { k, t, n: l.length, active: l.filter(r => r.activity === "active").length, stopped: l.filter(r => r.activity === "stopped").length, risk: l.filter(r => r.activity === "risk").length }; });
  return (
    <div className="v4">
      <H title="Phân tích workspace" sub="KPI → Xu hướng → So sánh → Bảng nguồn. Nhóm mới, nhóm hoạt động, nhóm ngừng dùng và vòng đời phát triển." />
      <div className="v4-stats">
        <Stat label="Workspace" value={rows.length} />
        <Stat label="Đang hoạt động" value={rows.filter(r => r.activity === "active").length} sub={`có thao tác trong ${days} ngày`} />
        <Stat label="Tiếp tục ở kỳ sau" value={rows.filter(r => r.stages.retained).length} sub="hoạt động cả kỳ này và kỳ trước" />
        <Stat label="Ngừng dùng > 30 ngày" value={rows.filter(r => r.activity === "stopped").length} warn={rows.some(r => r.activity === "stopped")} />
        <Stat label="Có nguy cơ" value={rows.filter(r => r.activity === "risk").length} />
      </div>
      <div className="cc-grid2">
        <section className="cc-card"><h3>Vòng đời workspace – bao nhiêu nhóm đạt từng mốc</h3>
          <div className="v4-prog">{fun.map((s, i) => <div key={s.k} className="v4-prog-row"><p><b>{i + 1}. {s.label}</b><span>{s.n} nhóm · {pctS(s.rate)}</span></p><i><em style={{ width: `${s.rate || 0}%` }} /></i></div>)}</div>
        </section>
        <section className="cc-card"><h3>Workspace mới theo tuần</h3>{weekly.some(w => w.n) ? <Chart data={weekly} keys={[{ key: "n", label: "Workspace mới", color: "#0f766e" }]} type="bar" /> : <p className="cc-nodata">Chưa có workspace mới trong 8 tuần.</p>}</section>
      </div>
      <section className="cc-card"><h3>So sánh theo không gian</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Không gian</th><th>Workspace</th><th>Đang hoạt động</th><th>Có nguy cơ</th><th>Ngừng dùng</th></tr></thead>
          <tbody>{byKind.map(r => <tr key={r.k}><td><b>{r.t}</b></td><td>{r.n}</td><td>{r.active}</td><td>{r.risk}</td><td>{r.stopped}</td></tr>)}</tbody></table></div>
        <p className="v4-foot">Work và Family dùng chung định nghĩa “hoạt động” = thao tác nghiệp vụ của người dùng; North Star (nhiệm vụ được duyệt) hiện chỉ đo được cho Education – cần kiểm chứng định nghĩa riêng cho Work / Family.</p>
      </section>
    </div>
  );
}

// ===================== 04.1 Người dùng & tăng trưởng =====================
export function GrowthAnalytics({ users = [], journey = [], biz = [], days, go }) {
  const now = Date.now();
  const s = useMemo(() => growthSeries({ users, journey, biz, days, now }), [users, journey, biz, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const cmp = growthCompare(s);
  const dwm = useMemo(() => dauWauMau(journey, biz, now), [journey, biz]); // eslint-disable-line react-hooks/exhaustive-deps
  const coh = useMemo(() => cohortRetention({ journey, biz, users, weeks: 8, now }), [journey, biz, users]); // eslint-disable-line react-hooks/exhaustive-deps
  const uh = useMemo(() => userHealth({ users, journey, biz, now }), [users, journey, biz]); // eslint-disable-line react-hooks/exhaustive-deps
  const ch = c => (c.change == null ? "kỳ trước chưa có" : `${c.change > 0 ? "+" : ""}${String(c.change).replace(".", ",")}% so với nửa kỳ trước`);
  // Số theo KỲ đang chọn (Hôm nay / 7 / 30 / 90 ngày) – tính theo ngày lịch giờ VN, so với kỳ liền trước cùng độ dài
  const today = todayStr(), span = Math.max(1, Math.round(days));
  const byDay = useMemo(() => activityByDay(journey, biz), [journey, biz]);
  const uniq = (end, n) => { const set = new Set(); for (let i = 0; i < n; i++) for (const u of byDay.get(addDays(end, -i)) || []) set.add(u); return set; };
  const startP = addDays(today, -(span - 1)), startPrev = addDays(startP, -span);
  const activeP = uniq(today, span).size, activePrev = uniq(addDays(startP, -1), span).size;
  const dayOf = u => (u.createdAt ? toDateStr(new Date(u.createdAt)) : "");
  const signP = users.filter(u => dayOf(u) >= startP).length, signPrev = users.filter(u => dayOf(u) >= startPrev && dayOf(u) < startP).length;
  const yest = dauWauMauOn(byDay, addDays(today, -1));
  const fmtD = d => d.split("-").reverse().slice(0, 2).join("/");
  const periodLbl = span === 1 ? `hôm nay ${fmtD(today)} (từ 0:00)` : `${span} ngày (${fmtD(startP)}–${fmtD(today)})`;
  const vs = (a, b) => (b ? `${a >= b ? "+" : ""}${Math.round(((a - b) / b) * 1000) / 10}% so với ${span === 1 ? "hôm qua" : `${span} ngày trước đó`} (${b})` : a ? `${span === 1 ? "hôm qua" : "kỳ trước"}: 0` : `${span === 1 ? "hôm qua" : "kỳ trước"} cũng 0`);
  return (
    <div className="v4">
      <H title="Người dùng & tăng trưởng" sub={`KPI → Xu hướng → So sánh → Bảng nguồn · ${days} ngày. Đăng ký không đồng nghĩa hoạt động; truy cập không đồng nghĩa tương tác.`} />
      <div className="v4-stats">
        <Stat label={`Người hoạt động · ${periodLbl}`} value={activeP} sub={`Có thao tác thật · ${vs(activeP, activePrev)}`} />
        <Stat label={`Đăng ký mới · ${periodLbl}`} value={signP} sub={vs(signP, signPrev)} />
        <Stat label="DAU hôm nay (từ 0:00)" value={dwm.dau} sub={`${dwm.dau === 0 ? "Chưa ai thao tác từ 0:00 hôm nay · " : ""}Hôm qua ${fmtD(yest.day)}: ${yest.dau} · WAU ${dwm.wau} · MAU ${dwm.mau} (không theo kỳ)`} />
        <Stat label="Tổng tài khoản" value={users.length} onClick={() => go("users")} sub="Lũy kế – không theo kỳ · bấm để mở danh sách" />
        <Stat label="Chưa kích hoạt (≥ 7 ngày)" value={uh.notActivated.length} onClick={() => go("users", { f: "not_activated" })} sub="Tính tới hiện tại – không theo kỳ · bấm để xem" warn={uh.notActivated.length > 0} />
      </div>
      <ActivityHistory users={users} journey={journey} biz={biz} go={go} />
      <section className="cc-card"><h3>Đăng ký mới & người kích hoạt theo ngày</h3>{s.some(d => d.signups || d.activated) ? <Chart data={s} keys={[{ key: "signups", label: "Đăng ký mới", color: "#0f766e" }, { key: "activated", label: "Kích hoạt (lần đầu làm nghiệp vụ)", color: "#f59e0b" }]} type="bar" /> : <p className="cc-nodata">Chưa có đăng ký trong kỳ.</p>}</section>
      <section className="cc-card"><h3>Người truy cập so với người tương tác</h3>{s.some(d => d.visitors) ? <Chart data={s} keys={[{ key: "visitors", label: "Người truy cập (đã đăng nhập)", color: "#94a3b8" }, { key: "active", label: "Người có thao tác thật", color: "#2563eb" }]} /> : <p className="cc-nodata">Chưa có lượt truy cập trong kỳ.</p>}</section>
      <section className="cc-card"><h3>Người mới và người quay lại</h3>{s.some(d => d.active) ? <Chart data={s} keys={[{ key: "newUsers", label: "Lần đầu có thao tác", color: "#16a34a" }, { key: "returning", label: "Quay lại", color: "#7c3aed" }]} type="bar" /> : <p className="cc-nodata">Chưa có thao tác trong kỳ.</p>}</section>
      <section className="cc-card"><h3>Cohort Heatmap – giữ chân theo tuần đăng ký</h3>
        <div className="ad-table-w"><table className="ad-table v5-heat"><thead><tr><th>Tuần đăng ký</th><th>Số người</th><th>D1</th><th>D7</th><th>D30</th></tr></thead>
          <tbody>{coh.map(c => <tr key={c.week}><td>{c.week}</td><td>{c.size}</td>{["d1", "d7", "d30"].map(k => <td key={k} style={c[k] != null ? { background: `rgba(15,118,110,${0.08 + (c[k] / 100) * 0.6})` } : {}}>{c[k] == null ? <span className="v4-na">{c.size ? "Chưa đủ thời gian" : "—"}</span> : `${c[k]}%`}</td>)}</tr>)}</tbody></table></div>
      </section>
      <section className="cc-card"><h3>Bảng nguồn theo ngày</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Ngày</th><th>Đăng ký</th><th>Truy cập</th><th>Thao tác thật</th><th>Mới</th><th>Quay lại</th><th>Kích hoạt</th></tr></thead>
          <tbody>{[...s].reverse().map(d => <tr key={d.day}><td>{d.day}</td><td>{d.signups}</td><td>{d.visitors}</td><td>{d.active}</td><td>{d.newUsers}</td><td>{d.returning}</td><td>{d.activated}</td></tr>)}</tbody></table></div>
      </section>
    </div>
  );
}

// ===================== 04.7 Doanh thu & báo cáo =====================
export function RevenueReports({ groups = [], plans = {}, orders, payments, canRevenue, payEnabled, users = [], journey = [], children }) {
  const { backend, user, adminRole, adminGrants, notify } = useApp();
  const { list: approvals, reload } = useApprovals();
  const now = Date.now();
  const fin = finance({ groups, plans, effectivePlan, orders: canRevenue ? orders : null, payments, from: new Date(now - 30 * DAY).toISOString(), now });
  const paid = (orders || []).filter(o => o.status === "paid");
  const monthly = [...Array(6)].map((_, i) => { const d = new Date(now); d.setMonth(d.getMonth() - (5 - i)); const ym = d.toISOString().slice(0, 7); return { week: `${ym.slice(5)}/${ym.slice(2, 4)}`, rev: paid.filter(o => String(o.paidAt || "").startsWith(ym)).reduce((s, o) => s + (o.paidAmount || o.amount || 0), 0) }; });
  const conv = groups.length ? Math.round((groups.filter(g => effectivePlan(plans[g.bid]).tier !== "free").length / groups.length) * 1000) / 10 : null;
  const expired = groups.filter(g => { const p = effectivePlan(plans[g.bid]); return p.tier === "free" && p.expired; }).length;
  const canExport = can(adminRole, "export", adminGrants);
  const exportData = async (name, head, rows, personal) => {
    if (personal && !canExport) { notify("Vai trò của bạn không được xuất dữ liệu cá nhân", "error"); return; }
    if (personal && rows.length >= LARGE_EXPORT) {
      const ok = approvals.find(a => a.kind === "export_large" && a.payload?.dataset === name.split("-")[0] && a.requestedBy === user.id && a.status === "approved" && now - Date.parse(a.decidedAt) < DAY);
      if (!ok) {
        const reason = window.prompt(`Xuất ${rows.length} dòng dữ liệu cá nhân (≥ ${LARGE_EXPORT}) cần phê duyệt. Lý do xuất:`);
        if (!reason?.trim()) return;
        await requestApproval(backend, user, { kind: "export_large", title: `Xuất ${rows.length} dòng ${name.split("-")[0]}`, payload: { dataset: name.split("-")[0], rows: rows.length }, reason: reason.trim() });
        notify("Đã gửi yêu cầu phê duyệt – xuất được trong 24 giờ sau khi duyệt (06.1)", "success"); reload(); return;
      }
      await backend.adminSetDoc("adminConfig", "approvals", { [ok.id]: { ...ok, status: "done", doneAt: new Date().toISOString() } });
    }
    backend.adminLog?.(user, "export", { id: name, label: name }, `Xuất ${rows.length} dòng ra CSV`).catch(() => {});
    csvOut(name, head, rows);
  };
  const today = todayStr();
  return (
    <div className="v4">
      <H title="Doanh thu & báo cáo" sub="Chuyển đổi gói, thanh toán, MRR, churn trả phí và xuất báo cáo theo quyền. Chưa thu phí thật thì ghi rõ – không tạo doanh thu giả." />
      {!payEnabled && <div className="ad-note">Chưa triển khai thanh toán trên Production (thiếu tài khoản nhận tiền) – doanh thu dưới đây chỉ từ đơn đã thanh toán thật hoặc bật tay.</div>}
      {!canRevenue ? <div className="ad-note">Vai trò của bạn không xem doanh thu / giao dịch (cần Super Admin, hoặc được cấp quyền “Quản lý gói và thanh toán”).</div> : (
        <>
          <div className="v4-stats">
            <Stat label="MRR" value={fin.mrr == null ? "Chưa có doanh thu" : vnd(fin.mrr)} sub="Đơn đã thanh toán thật, chia đều theo số tháng" />
            <Stat label="Tổng doanh thu đã nhận" value={vnd(paid.reduce((s, o) => s + (o.paidAmount || o.amount || 0), 0))} sub={`${paid.length} đơn`} />
            <Stat label="Tỷ lệ chuyển đổi gói" value={pctS(conv)} sub="Workspace đang dùng Plus / Pro" />
            <Stat label="Churn trả phí" value={expired} sub="Workspace đã hết hạn Plus / Pro, không gia hạn" warn={expired > 0} />
            <Stat label="Giao dịch lỗi (30 ngày)" value={num(fin.failed)} warn={fin.failed > 0} />
          </div>
          <section className="cc-card"><h3>Doanh thu theo tháng</h3>{monthly.some(m => m.rev) ? <Chart data={monthly} keys={[{ key: "rev", label: "Doanh thu (đ)", color: "#0f766e" }]} type="bar" /> : <p className="cc-nodata">Chưa có doanh thu trong 6 tháng.</p>}</section>
        </>
      )}
      <section className="cc-card cc-exports"><h3>Xuất báo cáo</h3>
        <p className="cc-note">Mỗi lần xuất ghi Audit Log. Dữ liệu cá nhân từ {LARGE_EXPORT} dòng trở lên phải được phê duyệt.</p>
        <button className="ad-btn ghost" disabled={!canExport} onClick={() => exportData(`nguoidung-${today}.csv`, ["UID", "Tên", "Email", "Ngày đăng ký"], users.map(u => [u.id, u.name, u.email, u.createdAt]), true)}>Người dùng ({users.length})</button>
        <button className="ad-btn ghost" disabled={!canExport} onClick={() => exportData(`hanhtrinh-${today}.csv`, ["Thời điểm", "Sự kiện", "Phiên", "UID", "Trang", "Thiết bị", "Nguồn", "Môi trường"], journey.map(e => [e.at, e.e, e.sid, e.uid, e.path, e.dev, e.src, e.env || "prod"]), true)}>Hành trình ({journey.length})</button>
        <button className="ad-btn ghost" onClick={() => exportData(`workspace-${today}.csv`, ["Loại", "Tên", "Thành viên", "Gói", "Ngày tạo"], groups.map(g => [KIND[g.kind], g.name, g.memberCount, effectivePlan(plans[g.bid]).tier, g.createdAt]), false)}>Workspace & gói</button>
        <button className="ad-btn ghost" disabled={!canRevenue} onClick={() => exportData(`thanhtoan-${today}.csv`, ["Mã", "Nhóm", "Gói", "Tháng", "Số tiền", "Trạng thái", "Tạo lúc", "Thanh toán lúc"], (orders || []).map(x => [x.code, x.groupName, x.tier, x.months, x.amount, x.status, x.createdAt, x.paidAt]), false)}>Thanh toán</button>
      </section>
      {children}
    </div>
  );
}

// ===================== 05.3 Thông báo & email =====================
export function NotifyCenter({ logs = [], go, children }) {
  const { backend } = useApp();
  const [ann, setAnn] = useState(null);
  const [cfg, setCfg] = useState(null);
  useEffect(() => backend.watchCms?.("announcements", setAnn), [backend]);
  useEffect(() => backend.watchAppConfig?.(setCfg), [backend]);
  const items = ann?.content?.items || [];
  const runs = (logs || []).filter(l => l.action === "daily_nudges").slice(0, 14);
  const now = Date.now();
  return (
    <div className="v4">
      <H title="Thông báo & email" sub="Email nhắc việc tự động, thông báo trên website và lịch sử gửi." />
      <div className="v4-stats">
        <Stat label="Email tự động" value={cfg?.notify?.email === false ? "Đang tắt" : "Đang bật"} sub="Đổi ở 07.3 Xác thực & tích hợp" onClick={() => go("set_auth")} />
        <Stat label="Thông báo website đang hiển thị" value={items.filter(a => a.ready && !a.revoked && !a.deleted && (!a.startAt || Date.parse(a.startAt) <= now) && (!a.endAt || Date.parse(a.endAt) > now)).length} sub="Quản lý ở 03.3" onClick={() => go("cms_notices")} />
        <Stat label="Lần gửi gần nhất" value={runs[0] ? formatDateTime(runs[0].at) : "Chưa có"} sub={runs[0]?.detail || "Lịch 8:00 chưa chạy hoặc chưa cấu hình"} />
      </div>
      <section className="cc-card"><h3>Lịch sử gửi email nhắc việc</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Lúc</th><th>Kết quả</th></tr></thead>
          <tbody>{runs.map(l => <tr key={l.id}><td>{formatDateTime(l.at)}</td><td>{l.detail}</td></tr>)}{!runs.length && <tr><td colSpan={2} className="ad-empty">Chưa có lần gửi nào được ghi (hoặc vai trò của bạn không xem được Audit Log).</td></tr>}</tbody></table></div>
      </section>
      {children}
    </div>
  );
}

// ===================== 05.5 Tài nguyên, chi phí & sao lưu =====================
export function ResourcesCenter({ users = [], groups = [], journey = [], biz = [], presence = [], logs = [], feedback = [] }) {
  const { backend, user, adminRole, notify } = useApp();
  const [bk, setBk] = useState(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => { backend.adminGetDoc?.("adminConfig", "backup").then(d => setBk(d || {}), () => setBk({})); }, [backend]);
  const res = [["Tài khoản (users)", users.length], ["Nhóm / workspace", groups.length], ["Sự kiện hành trình đã tải", journey.length], ["Sự kiện nghiệp vụ", biz.length], ["Phiên heartbeat (6 giờ)", presence.length], ["Nhật ký quản trị (đã tải)", (logs || []).length], ["Góp ý / ticket", feedback.length]];
  const backup = async () => {
    setBusy(true);
    try {
      const cfg = await backend.adminGetDoc?.("config", "app").catch(() => null);
      const cfgPublic = await new Promise(ok => { const u = backend.watchAppConfig(c => { ok(c); setTimeout(() => u?.(), 0); }); });
      const drafts = await backend.adminListCmsDrafts();
      const cms = Object.fromEntries(await Promise.all(CMS_KEYS.map(k => new Promise(ok => { const u = backend.watchCms(k, d => { ok([k, d]); setTimeout(() => u?.(), 0); }); }))));
      const data = { kind: "onta-backup", version: 1, at: new Date().toISOString(), by: user.email, scope: ["config/app", "cms", "cmsDrafts"], config: cfg || cfgPublic, cms, cmsDrafts: drafts };
      const text = JSON.stringify(data, null, 1);
      downloadFile(`onta-backup-${todayStr()}.json`, text, "application/json");
      const rec = { lastAt: data.at, by: user.email, scope: data.scope, size: text.length, ok: true, history: [{ at: data.at, by: user.email, size: text.length, ok: true }, ...((bk?.history) || [])].slice(0, 20) };
      await backend.adminSetDoc("adminConfig", "backup", rec); setBk(rec);
      await backend.adminLog?.(user, "backup", { id: "backup", label: "Sao lưu cấu hình & CMS" }, `Sao lưu ${Math.round(text.length / 1024)} KB`).catch(() => {});
      notify("Đã tạo bản sao lưu và tải về máy", "success");
    } catch (e) { notify(`Sao lưu thất bại: ${e.message}`, "error"); await backend.adminSetDoc("adminConfig", "backup", { lastFailAt: new Date().toISOString(), lastError: String(e.message).slice(0, 200) }).catch(() => {}); }
    finally { setBusy(false); }
  };
  const fullBackup = async () => {
    if (!window.confirm("Tải bản sao lưu TOÀN BỘ dữ liệu (tài khoản, nhóm, việc, workspace, gói, thanh toán, cấu hình…)?\nTệp chứa dữ liệu cá nhân của người dùng – lưu nơi an toàn, không gửi cho người khác.")) return;
    setBusy(true);
    try {
      const data = await backend.adminUserAction("backup_all", "");
      const text = JSON.stringify(data, null, 1);
      downloadFile(`onta-full-backup-${todayStr()}.json`, text, "application/json");
      setBk(await backend.adminGetDoc("adminConfig", "backup").catch(() => bk) || bk);
      notify("Đã tải bản sao lưu toàn bộ dữ liệu về máy", "success");
    } catch (e) { notify(`Sao lưu thất bại: ${e.message}`, "error"); } finally { setBusy(false); }
  };
  const restore = async file => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.kind !== "onta-backup") throw new Error("Không phải tệp sao lưu ONTA");
      const typed = window.prompt(`Khôi phục cấu hình và nội dung CMS từ bản sao lưu ${formatDateTime(data.at)} (${data.by})?\nThao tác ghi đè nội dung đang công khai. Gõ KHOI PHUC để xác nhận:`);
      if (typed !== "KHOI PHUC") { notify("Chưa khôi phục", "info"); return; }
      const reason = window.prompt("Lý do khôi phục (ghi Audit Log):");
      if (!reason?.trim()) return;
      setBusy(true);
      const { updatedAt, updatedBy, ...cfg } = data.config || {}; // eslint-disable-line no-unused-vars
      if (Object.keys(cfg).length) await backend.adminSetAppConfig(user, cfg, `Khôi phục cấu hình từ sao lưu ${data.at}`, { reason, role: adminRole, target: "config/app#restore" });
      for (const [k, pub] of Object.entries(data.cms || {})) if (pub?.content) { const d = data.cmsDrafts?.[k] || {}; await backend.adminPublishCms(user, k, pub.content, { note: `Khôi phục từ sao lưu ${data.at} – ${reason}`, versions: d.versions || [], version: pub.version || 1, role: adminRole }); }
      await backend.adminLog?.(user, "backup_restore", { id: "backup", label: "Khôi phục" }, `Khôi phục từ bản ${data.at}`, { reason }).catch(() => {});
      notify("Đã khôi phục", "success");
    } catch (e) { notify(e.message, "error"); } finally { setBusy(false); }
  };
  return (
    <div className="v4">
      <H title="Tài nguyên, chi phí & sao lưu" sub="Mức tài nguyên đang dùng, chi phí và sao lưu / khôi phục. Không có số liệu giám sát thì ghi rõ, không hiện xanh." />
      <section className="cc-card"><h3>Tài nguyên đang dùng (đếm từ dữ liệu Admin đã tải)</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Tài nguyên</th><th>Số lượng</th></tr></thead><tbody>{res.map(([k, n]) => <tr key={k}><td>{k}</td><td>{n.toLocaleString("vi-VN")}</td></tr>)}</tbody></table></div>
      </section>
      <section className="cc-card"><h3>Chi phí & hạn mức</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Dịch vụ</th><th>Chi phí thực tế</th><th>Hạn mức</th></tr></thead>
          <tbody>
            <tr><td>Firebase (Spark – miễn phí)</td><td><span className="cc-sev info">Chưa kết nối dữ liệu billing</span></td><td>50.000 đọc / 20.000 ghi / ngày · 1 GB lưu trữ</td></tr>
            <tr><td>Vercel (Hobby)</td><td><span className="cc-sev info">Chưa kết nối dữ liệu billing</span></td><td>100 GB băng thông / tháng</td></tr>
            <tr><td>Gmail (email nhắc việc)</td><td>0đ</td><td>~500 thư / ngày</td></tr>
          </tbody></table></div>
        <p className="v4-foot">Chi phí thực tế chỉ xem được trong Firebase Console / Vercel Dashboard – Admin chưa đọc được nên ghi “Chưa kết nối”, không đoán số.</p>
      </section>
      <section className="cc-card"><h3>Sao lưu</h3>
        <div className="ad-table-w"><table className="ad-table"><tbody>
          <tr><td>Toàn bộ dữ liệu (tải thủ công)</td><td>{bk?.lastFullAt ? <><span className={`cc-sev ${Date.now() - Date.parse(bk.lastFullAt) > 7 * DAY ? "warn" : "ok"}`}>{Date.now() - Date.parse(bk.lastFullAt) > 7 * DAY ? "Đã quá 7 ngày" : "Thành công"}</span> lúc {formatDateTime(bk.lastFullAt)} bởi {bk.lastFullBy} · {Math.round((bk.lastFullSize || 0) / 1024)} KB{bk.lastFullDocs ? ` · ${bk.lastFullDocs} bản ghi` : ""}</> : <span className="cc-sev warn">Chưa sao lưu lần nào</span>} <small className="cc-sub">Gồm tài khoản, nhóm, việc, workspace, gói, thanh toán, cấu hình, nhật ký. Không gồm dữ liệu phân tích (dựng lại được) và nội dung nhị phân của tệp đính kèm. Nên tải ít nhất mỗi tuần.</small></td></tr>
          <tr><td>Sao lưu tự động (Google Cloud)</td><td><span className="cc-sev info">Chưa bật</span> – cần nâng Firebase lên gói Blaze rồi bật Point-in-time recovery / lịch export. Việc này do chủ tài khoản thanh toán thực hiện trong Google Cloud Console.</td></tr>
          <tr><td>Cấu hình & nội dung CMS</td><td>{bk === undefined ? "Đang tải…" : bk.lastAt ? <><span className="cc-sev ok">Thành công</span> lúc {formatDateTime(bk.lastAt)} bởi {bk.by} · {Math.round((bk.size || 0) / 1024)} KB · phạm vi: {(bk.scope || []).join(", ")}</> : <span className="cc-sev info">Chưa sao lưu lần nào</span>}{bk?.lastFailAt && <small className="cc-sub cc-err">Lần lỗi gần nhất {formatDateTime(bk.lastFailAt)}: {bk.lastError}</small>}</td></tr>
          <tr><td>Chính sách lưu</td><td>Tệp sao lưu tải về máy quản trị viên; Admin lưu lịch sử 20 lần gần nhất. Khôi phục kiểm tra định dạng tệp trước khi ghi.</td></tr>
        </tbody></table></div>
        <div className="cc-actions">
          <button className="ad-btn primary" disabled={busy || adminRole !== "super"} onClick={fullBackup} title={adminRole !== "super" ? "Chỉ Super Admin" : ""}>{busy ? "Đang xử lý…" : "⬇ Tải sao lưu toàn bộ dữ liệu"}</button>
          <button className="ad-btn ghost" disabled={busy || !["super", "ops"].includes(adminRole)} onClick={backup}>Sao lưu cấu hình & CMS</button>
          <label className={`ad-btn ghost ${adminRole !== "super" ? "disabled" : ""}`}>Khôi phục từ tệp…<input type="file" accept="application/json" hidden disabled={adminRole !== "super" || busy} onChange={e => { restore(e.target.files?.[0]); e.target.value = ""; }} /></label>
          <small className="cc-sub">Khôi phục chỉ Super Admin, phải gõ xác nhận và ghi lý do.</small>
        </div>
        {(bk?.history || []).length > 0 && <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Lúc</th><th>Người chạy</th><th>Kích thước</th><th>Kết quả</th></tr></thead><tbody>{bk.history.map(h => <tr key={h.at}><td>{formatDateTime(h.at)}</td><td>{h.by}</td><td>{Math.round(h.size / 1024)} KB</td><td><span className={`cc-sev ${h.ok ? "ok" : "bad"}`}>{h.ok ? "Thành công" : "Thất bại"}</span></td></tr>)}</tbody></table></div>}
      </section>
    </div>
  );
}

// ===================== 02.5 Hỗ trợ khách hàng (ticket) =====================
export function TicketsCenter({ users = [], errors = [], groups = [], reload: reloadOuter }) {
  const { backend, user, notify, adminRole } = useApp();
  const [list, setList] = useState(null);
  const [f, setF] = useState("open");
  const [sel, setSel] = useState(null);
  const [reply, setReply] = useState("");
  const load = () => backend.adminListFeedback?.().then(setList, e => { notify(e.message, "error"); setList([]); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const canEdit = ["super", "ops", "support"].includes(adminRole);
  const T = Object.fromEntries(FEEDBACK_TYPES);
  const upd = async (x, patch, hist) => {
    const entry = hist ? [{ by: user.email, at: new Date().toISOString(), text: hist }] : [];
    try { await backend.adminUpdateFeedback(x.id, { ...patch, ...(entry.length ? { history: [...(x.history || []), ...entry].slice(-50) } : {}), updatedAt: new Date().toISOString() }); await load(); reloadOuter?.(); }
    catch (e) { notify(e.message, "error"); }
  };
  const now = Date.now();
  const all = list || [];
  const shown = all.filter(x => (f === "all" ? true : f === "overdue" ? ticketOverdue(x, now) : f === "open" ? x.status !== "done" : x.status === f));
  const cur = sel && all.find(x => x.id === sel);
  const who = x => x.email || users.find(u => u.id === x.uid)?.email || "Khách chưa đăng nhập";
  return (
    <div className="v4">
      <H title="Hỗ trợ khách hàng" sub="Ticket từ nút ? → Góp ý / báo lỗi. Mã, tài khoản, chủ đề, ưu tiên, người phụ trách, hạn xử lý, lịch sử phản hồi và sự cố liên quan." />
      <div className="v4-stats">
        <Stat label="Đang mở" value={all.filter(x => x.status !== "done").length} onClick={() => setF("open")} />
        <Stat label="Quá hạn" value={all.filter(x => ticketOverdue(x, now)).length} warn={all.some(x => ticketOverdue(x, now))} onClick={() => setF("overdue")} sub="Quá hạn đặt, hoặc mở > 3 ngày chưa có hạn" />
        <Stat label="Chưa có người phụ trách" value={all.filter(x => x.status !== "done" && !x.assignee).length} />
        <Stat label="Liên kết sự cố" value={all.filter(x => x.incidentId).length} sub="Nhiều người báo cùng lỗi → 1 sự cố" />
      </div>
      <div className="ad-seg">{[["open", "Đang mở"], ["overdue", "Quá hạn"], ...Object.entries(TICKET_STATUS), ["all", "Tất cả"]].map(([id, t]) => <button key={id} className={f === id ? "on" : ""} onClick={() => setF(id)}>{t}</button>)}</div>
      <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Mã</th><th>Tài khoản</th><th>Chủ đề</th><th>Ưu tiên</th><th>Phụ trách</th><th>Hạn</th><th>Trạng thái</th><th>Sự cố</th><th>Gửi lúc</th></tr></thead>
        <tbody>{shown.map(x => (
          <tr key={x.id} className={`cc-click ${ticketOverdue(x, now) ? "v4-denied" : ""}`} onClick={() => { setSel(x.id); setReply(""); }}>
            <td><code>{ticketCode(x.id)}</code></td><td>{who(x)}</td><td><b>{T[x.type] || x.type}</b><small className="cc-sub">{String(x.text).slice(0, 80)}</small></td>
            <td><span className={`cc-sev ${x.priority === "high" ? "bad" : x.priority === "low" ? "info" : "warn"}`}>{x.priority === "high" ? "Cao" : x.priority === "low" ? "Thấp" : "Bình thường"}</span></td>
            <td>{x.assignee || "—"}</td><td>{x.due || "—"}{ticketOverdue(x, now) && <small className="cc-sub cc-err">Quá hạn</small>}</td><td>{TICKET_STATUS[x.status] || x.status}</td><td>{x.incidentId ? <code>{x.incidentId}</code> : "—"}</td><td>{formatDateTime(x.at)}</td>
          </tr>
        ))}{list && !shown.length && <tr><td colSpan={9} className="ad-empty">Không có ticket nào ở trạng thái này.</td></tr>}</tbody></table></div>
      {!list && <span className="ad-skel wide" />}
      {cur && (
        <div className="cc-drawer-bg" onClick={() => setSel(null)}>
          <aside className="cc-drawer" onClick={e => e.stopPropagation()}>
            <div className="cc-drawer-h"><div><h2><code>{ticketCode(cur.id)}</code> · {T[cur.type] || cur.type}</h2><small>{who(cur)} · {formatDateTime(cur.at)} · trang <code>{cur.path}</code></small></div><button className="ad-btn ghost" onClick={() => setSel(null)}>Đóng</button></div>
            <p className="cc-fb-t">{cur.text}</p>
            <fieldset disabled={!canEdit} className="cms-fs">
              <div className="cc-grid2">
                <label className="cms-f"><span>Trạng thái</span><select value={cur.status} onChange={e => upd(cur, { status: e.target.value, ...(e.target.value === "done" ? { doneAt: new Date().toISOString() } : {}) }, `Trạng thái → ${TICKET_STATUS[e.target.value]}`)}>{Object.entries(TICKET_STATUS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
                <label className="cms-f"><span>Ưu tiên</span><select value={cur.priority || "normal"} onChange={e => upd(cur, { priority: e.target.value }, `Ưu tiên → ${e.target.value}`)}><option value="high">Cao</option><option value="normal">Bình thường</option><option value="low">Thấp</option></select></label>
                <label className="cms-f"><span>Người phụ trách</span><span className="cc-actions"><b>{cur.assignee || "Chưa có"}</b><button type="button" className="ad-btn ghost sm" onClick={() => upd(cur, { assignee: user.email }, "Nhận phụ trách")}>Tôi phụ trách</button></span></label>
                <label className="cms-f"><span>Hạn xử lý</span><input type="date" className="cc-input" value={cur.due || ""} onChange={e => upd(cur, { due: e.target.value }, `Hạn → ${e.target.value}`)} /></label>
                <label className="cms-f"><span>Sự cố kỹ thuật liên quan</span><select value={cur.incidentId || ""} onChange={e => upd(cur, { incidentId: e.target.value }, e.target.value ? `Liên kết sự cố ${e.target.value}` : "Bỏ liên kết sự cố")}><option value="">Không liên quan</option>{errors.map(g => <option key={g.id} value={g.id}>{g.id} · {g.message.slice(0, 50)}</option>)}</select></label>
                <label className="cms-f"><span>Workspace liên quan</span><select value={cur.workspaceId || ""} onChange={e => upd(cur, { workspaceId: e.target.value }, "Gắn workspace")}><option value="">—</option>{groups.map(g => <option key={g.bid} value={g.bid}>{g.name || g.bid}</option>)}</select></label>
              </div>
              <h4>Lịch sử phản hồi & xử lý</h4>
              <ol className="cc-tl">{(cur.history || []).map((h, i) => <li key={i}><time>{formatDateTime(h.at)}</time>{h.by}: {h.text}</li>)}{cur.note && <li><time>Ghi chú cũ</time>{cur.note}</li>}{!(cur.history || []).length && !cur.note && <li>Chưa có phản hồi.</li>}</ol>
              <textarea className="cc-input" rows={3} value={reply} maxLength={1000} onChange={e => setReply(e.target.value)} placeholder="Ghi phản hồi / bước đã xử lý (chỉ admin thấy; gửi cho người dùng qua email hỗ trợ)" />
              <div className="cc-actions"><button className="ad-btn primary" disabled={!reply.trim()} onClick={() => { upd(cur, {}, reply.trim()); setReply(""); }}>Thêm vào lịch sử</button></div>
            </fieldset>
          </aside>
        </div>
      )}
    </div>
  );
}

// ===================== Hiệu quả vận hành Admin =====================
export function AdminOpsPanel({ errors = [], states = {}, feedback = [], go }) {
  const { list } = useApprovals();
  const m = adminOpsMetrics({ errors, states, tickets: feedback, approvals: list });
  return (
    <div className="v4-stats">
      <Stat label="Thời gian giải quyết sự cố (trung vị)" value={hrs(m.mttrHours)} sub={`${m.closedIncidents} sự cố đã đóng`} onClick={() => go("errors")} />
      <Stat label="Ticket quá hạn" value={m.overdueTickets} sub={`${m.openTickets} đang mở · ${m.unassignedTickets} chưa phân công`} warn={m.overdueTickets > 0} onClick={() => go("support")} />
      <Stat label="Thời gian xử lý ticket (trung bình)" value={hrs(m.ticketHours)} sub="Từ lúc gửi tới lúc Đã xong" />
      <Stat label="Yêu cầu chờ xử lý" value={m.pending} sub={`${m.pendingApprovals} chờ phê duyệt`} warn={m.pendingApprovals > 0} onClick={() => go("roles")} />
      <Stat label="Lỗi tái diễn" value={m.recurring} sub="Đã đóng nhưng xuất hiện lại" warn={m.recurring > 0} onClick={() => go("errors")} />
    </div>
  );
}

// ===================== Header: Trung tâm thông báo Admin & Hồ sơ quản trị viên =====================
export function AdminBell({ acts = [], feedback = [], go }) {
  const [open, setOpen] = useState(false);
  const { list } = useApprovals();
  const pend = list.filter(a => a.status === "pending" && !approvalExpired(a));
  const overdue = feedback.filter(t => ticketOverdue(t));
  const items = [...acts.map(a => ({ k: a.key, lvl: a.level, t: a.title, s: a.cause, tab: a.tab })), ...pend.map(a => ({ k: a.id, lvl: "warn", t: `Chờ phê duyệt: ${a.title}`, s: a.requestedByEmail, tab: "roles" })), ...overdue.map(t => ({ k: t.id, lvl: "warn", t: `Ticket quá hạn ${ticketCode(t.id)}`, s: String(t.text).slice(0, 60), tab: "support" }))];
  return (
    <div className="cc-pop">
      <button className="cc-bell" onClick={() => setOpen(!open)} aria-label="Thông báo Admin">🔔{items.length > 0 && <u className={items.some(i => i.lvl === "bad") ? "bad" : ""}>{items.length}</u>}</button>
      {open && <div className="cc-pop-box" onMouseLeave={() => setOpen(false)}><b>Thông báo Admin</b>{items.slice(0, 12).map(i => <button key={i.k} className={`v4-act ${i.lvl}`} onClick={() => { setOpen(false); go(i.tab); }}><span><b>{i.t}</b><small>{i.s}</small></span><i>›</i></button>)}{!items.length && <p className="cc-ok">Không có thông báo.</p>}</div>}
    </div>
  );
}
export function AdminProfile({ back, go }) {
  const { user, adminRole, adminGrants, actions } = useApp();
  const [open, setOpen] = useState(false);
  return (
    <div className="cc-pop">
      <button className="cc-prof" onClick={() => setOpen(!open)}><i>{(user.name || user.email || "?").slice(0, 1).toUpperCase()}</i><span>{ROLES[adminRole]?.name}</span></button>
      {open && <div className="cc-pop-box right" onMouseLeave={() => setOpen(false)}>
        <b>{user.name || user.email}</b><small>{user.email}</small>
        <p className="cc-row"><span>Vai trò</span><b>{ROLES[adminRole]?.name}</b></p>
        {adminGrants.length > 0 && <p className="cc-row"><span>Quyền cấp thêm</span><b>{adminGrants.map(g => CAPS[g]).join(", ")}</b></p>}
        <button className="ad-btn ghost sm" onClick={() => { setOpen(false); go("roles"); }}>Quyền của tôi & ma trận quyền</button>
        <button className="ad-btn ghost sm" onClick={() => { setOpen(false); go("audit"); }}>Nhật ký thao tác</button>
        <button className="ad-btn ghost sm" onClick={back}>← Về ứng dụng</button>
        <button className="ad-btn danger sm" onClick={() => actions.signOut()}>Đăng xuất</button>
      </div>}
    </div>
  );
}
export { AREAS };

// ===================== Chất lượng trải nghiệm Education (đo 5 phản hồi người dùng) =====================
export function EduQualityPanel({ journey = [], biz = [], days = 30 }) {
  const fromIso = new Date(Date.now() - days * DAY).toISOString();
  const ns = noticeStats(journey, fromIso);
  // Dự báo: đối chiếu trên toàn bộ lịch sử đã tải (nhóm có thể dự báo từ trước kỳ đang xem)
  const fa = forecastAccuracy(journey);
  const from = new Date(Date.now() - days * DAY).toISOString();
  const B = biz.filter(e => e.occurredAt >= from);
  const of = n => B.filter(e => e.eventName === n);
  const reported = of("task_block_reported"), decided = of("task_block_decided");
  const req = of("update_requested"), noReply = of("update_no_reply");
  const rOpen = of("rescue_opened"), rDone = of("rescue_resolved");
  const steps = ["1", "2", "3", "done"].map(s => new Set(journey.filter(e => e.at >= from && e.e === "setup_step" && e.meta === s).map(e => e.sid)).size);
  const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "Chưa có dữ liệu");
  const rows = [
    ["#1 Trễ do phụ thuộc", "Việc được thành viên báo bị chặn bởi đầu vào", reported.length, "Đếm sự kiện task_block_reported"],
    ["#1 Trễ do phụ thuộc", "Nhóm trưởng đã chọn phương án / số báo bị chặn", decided.length ? `${decided.length} / ${reported.length} (${pct(decided.length, reported.length)})` : reported.length ? `0 / ${reported.length}` : "Chưa có dữ liệu", "Bị chặn chưa được xử lý → nhắc nhóm trưởng"],
    ["#2 Thiết lập dự án", "Phễu tạo nhóm: bước 1 → 2 → 3 → tạo xong (phiên)", steps[0] ? `${steps[0]} → ${steps[1]} → ${steps[2]} → ${steps[3]}` : "Chưa có dữ liệu", "Bỏ dở nhiều ở bước nào thì sửa bước đó"],
    ["#3 Thông báo", "Số thông báo trong chuông trung bình mỗi người / ngày", ns ? `${String(ns.avg).replace(".", ",")} (cần xử lý: ${String(ns.avgNeed).replace(".", ",")})` : "Chưa có dữ liệu", ns ? `${ns.userDays} lượt người-ngày, ${ns.users} người · lần mở đầu tiên trong ngày · nhiều nhất ${ns.maxDay}` : "Bắt đầu ghi từ bản này – mỗi người mỗi ngày 1 lần"],
    ["#3 Thông báo", "Lượt người-ngày có hơn 10 thông báo", ns ? `${ns.over10}%` : "Chưa có dữ liệu", ns ? `Trung bình theo mức: khẩn cấp ${ns.byTier.urgent} · cần hành động ${ns.byTier.action} · theo dõi ${ns.byTier.watch} · thông tin ${ns.byTier.info} · ít ưu tiên ${ns.byTier.low}` : "Cao → cần gom bớt thông báo"],
    ["#4 Không phản hồi", "Yêu cầu cập nhật hết hạn mà chưa phản hồi", req.length ? `${noReply.length} / ${req.length} (${pct(noReply.length, req.length)})` : "Chưa có dữ liệu", "Không kết luận bỏ việc – chỉ là chưa phản hồi trong hạn"],
    ["#4 Không phản hồi", "Rescue được xử lý xong / mở", rOpen.length ? `${rDone.length} / ${rOpen.length}` : "Chưa có dữ liệu", ""],
    ["#5 Dự báo", "Sai số dự báo ngày hoàn thành (trung bình)", fa.measured ? `${String(fa.avgErr).replace(".", ",")} ngày` : fa.tracking ? `Đang theo dõi ${fa.tracking} nhóm` : "Chưa có dữ liệu", fa.measured ? `${fa.measured} nhóm đã xong · ${fa.snaps} bản dự báo · dự báo sớm hơn thực tế ${fa.late}% · muộn hơn ${fa.early}%` : "Cần nhóm xong hết việc mới đối chiếu được – chưa ghi % chính xác"],
    ["#5 Dự báo", "Ngày xong thật nằm trong khoảng đã dự báo", fa.measured ? `${fa.inRange}%` : "Chưa có dữ liệu", fa.measured ? "Tính trên các bản dự báo ghi trước ngày xong" : fa.tracking ? `Đã ghi dự báo của ${fa.tracking} nhóm, chờ nhóm hoàn thành` : "Bắt đầu ghi từ bản này – mỗi nhóm mỗi ngày 1 bản dự báo"],
    ["#5 Kiểm tra bài", "Độ chính xác Requirement Checker", "Chưa đo", "Cần bộ bài kiểm thử có người chấm trước"]
  ];
  return (
    <section className="cc-card"><h3>Chất lượng trải nghiệm Education – theo 5 phản hồi người dùng ({days} ngày)</h3>
      <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Phản hồi</th><th>Chỉ số</th><th>Giá trị</th><th>Ghi chú</th></tr></thead>
        <tbody>{rows.map(([g, k, v, n]) => <tr key={k}><td>{g}</td><td>{k}</td><td><b className={/Chưa/.test(String(v)) ? "v4-na" : ""}>{v}</b></td><td>{n}</td></tr>)}</tbody></table></div>
      <p className="v4-foot">Chỉ số tính từ sự kiện nghiệp vụ máy chủ dựng lại (không đọc nội dung bài). Bấm “↻ Đồng bộ” để cập nhật sự kiện mới.</p>
    </section>
  );
}
