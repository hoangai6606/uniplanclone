// ONTA Admin – 1.3 Action Center & Cảnh báo theo thiết kế đã duyệt. Cảnh báo phát hiện tự động từ dữ liệu thật (src/lib/alerts.js);
// Admin xác minh → phân công → xử lý → đóng. Mọi thay đổi lưu ở adminConfig/actions (kiểm tra quyền ở Firestore Rules) và ghi Audit Log.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { formatDateTime, todayStr } from "../lib/date.js";
import { downloadFile } from "../lib/utils.js";
import { Ic } from "./AdminIcons.jsx";
import { buildAlerts, withState, closedFromStates, alertKpis, isOpen, isOverdue, SEVERITY, SOURCES, AL_STATUS } from "../lib/alerts.js";
import { useApprovals } from "./AdminV5.jsx";

const impactText = a => (a.impact?.unit === "toàn hệ thống" ? "Toàn hệ thống" : `${a.impact?.n ?? "—"} ${a.impact?.unit ?? ""}`);
const ST_CLS = { new: "warn", ack: "info", doing: "info", done: "ok", ignored: "info" };
const fmt = t => (t ? formatDateTime(t) : "—");
const looksTime = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v);

function Ring({ v }) {
  const R = 22, L = 2 * Math.PI * R, len = v == null ? 0 : (v / 100) * L;
  return <svg viewBox="0 0 56 56" className="ac-ring"><circle cx="28" cy="28" r={R} fill="none" stroke="#e5eaf0" strokeWidth="6" /><circle cx="28" cy="28" r={R} fill="none" stroke="#0f9488" strokeWidth="6" strokeDasharray={`${len} ${L - len}`} transform="rotate(-90 28 28)" strokeLinecap="round" /></svg>;
}

export function ActionCenterV5({ acts, journey, presence, feedback, logs, payments, sync, errGroups, go, canEdit }) {
  const { backend, user, notify, adminRole } = useApp();
  const [states, setStates] = useState(null);
  const [at, setAt] = useState(Date.now());
  const { list: approvals } = useApprovals();
  const [admins, setAdmins] = useState([]);
  const [backup, setBackup] = useState(undefined);
  useEffect(() => { backend.adminGetDoc?.("adminConfig", "backup").then(d => setBackup(d || null), () => setBackup(undefined)); }, [backend]);
  const load = () => backend.adminGetActions?.().then(s => { setStates(s || {}); setAt(Date.now()); }, () => setStates({}));
  useEffect(() => { load(); if (["super", "ops"].includes(adminRole)) backend.adminUserAction?.("admins").then(r => setAdmins((r.admins || []).map(a => a.email).filter(Boolean)), () => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const now = at;
  const alerts = useMemo(() => buildAlerts({ acts, journey, presence, feedback, logs, payments, sync, errGroups, approvals, backup, now }), [acts, journey, presence, feedback, logs, payments, sync, errGroups, approvals, backup, now]);
  const live = useMemo(() => withState(alerts, states || {}, now), [alerts, states, now]);
  const closed = useMemo(() => closedFromStates(states || {}, new Set(alerts.map(a => a.key)), now), [states, alerts, now]);
  const all = [...live, ...closed];
  const K = alertKpis(all, states || {}, Date.now());
  // Ghi thời điểm phát hiện lần đầu cho cảnh báo chưa có trạng thái (để tính hạn và quá hạn)
  useEffect(() => {
    if (!states || !canEdit) return;
    alerts.filter(a => !states[a.key]).forEach(a => { const v = { status: "new", firstSeen: a.detectedAt || new Date().toISOString(), snap: { title: a.title, source: a.source, severity: a.severity, impact: a.impact, area: a.area || "", desc: a.desc, tab: a.tab } }; backend.adminSetAction(a.key, v).then(() => setStates(x => ({ ...x, [a.key]: v })), () => {}); });
  }, [states, alerts.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const [tabL, setTabL] = useState("new");
  const [f, setF] = useState({ q: "", src: "", sev: "", imp: "", st: "" });
  const [sort, setSort] = useState("new");
  const [sel, setSel] = useState(null);
  const [checked, setChecked] = useState([]);
  const [dtab, setDtab] = useState("info");
  const [menu, setMenu] = useState("");
  const [help, setHelp] = useState(false);
  const [per] = useState(8);
  const [pg, setPg] = useState(1);
  const newList = all.filter(a => a.status === "new"), workList = all.filter(a => a.status !== "new");
  const base = tabL === "new" ? newList : workList;
  const k = f.q.trim().toLowerCase();
  const impKind = a => (/phiên/.test(a.impact?.unit) ? "session" : /workspace/.test(a.impact?.unit) ? "workspace" : /tài khoản|người/.test(a.impact?.unit) ? "user" : "system");
  const RANK = { high: 0, medium: 1, low: 2 };
  const rows = base.filter(a => (!f.src || a.source === f.src) && (!f.sev || a.severity === f.sev) && (!f.imp || impKind(a) === f.imp) && (!f.st || a.status === f.st) && (!k || `${a.id} ${a.title} ${a.desc} ${a.area}`.toLowerCase().includes(k)))
    .sort((a, b) => (sort === "sev" ? RANK[a.severity] - RANK[b.severity] : sort === "impact" ? (b.impact?.n || 0) - (a.impact?.n || 0) : String(b.detectedAt || "").localeCompare(String(a.detectedAt || ""))));
  const pages = Math.max(1, Math.ceil(rows.length / per)), page = Math.min(pg, pages);
  const shown = rows.slice((page - 1) * per, page * per);
  const cur = all.find(a => a.key === sel) || null;
  useEffect(() => { if (!sel && shown[0]) setSel(shown[0].key); }, [shown[0]?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async (a, patch, note) => {
    if (!canEdit) { notify("Vai trò của bạn chỉ xem Action Center", "error"); return; }
    const prev = (states || {})[a.key] || {};
    const entry = { at: new Date().toISOString(), by: user.email, text: note };
    const v = { ...prev, ...patch, count: a.impact?.n ?? prev.count, firstSeen: prev.firstSeen || a.detectedAt || new Date().toISOString(), snap: { title: a.title, source: a.source, severity: a.severity, impact: a.impact, area: a.area, desc: a.desc, tab: a.tab }, history: [...(prev.history || []), entry].slice(-50), by: user.email, at: entry.at };
    if (patch.status === "done" || patch.status === "ignored") v.doneAt = entry.at;
    try { await backend.adminSetAction(a.key, v); setStates(s => ({ ...s, [a.key]: v })); backend.adminLog?.(user, "alert_update", { id: a.id, label: a.title }, note).catch(() => {}); notify("Đã lưu", "success"); }
    catch (e) { notify(e.message, "error"); }
  };
  const assign = (a, email) => save(a, { owner: email, ...(a.status === "new" ? { status: "ack" } : {}) }, `Phân công cho ${email}`);
  const setStatus = (a, st) => save(a, { status: st }, `Trạng thái → ${AL_STATUS[st]}`);
  const confirmHandle = async a => { await save(a, { status: "doing", owner: a.owner || user.email }, "Xác nhận & bắt đầu xử lý"); go(a.tab); };
  const bulk = async (patchFn, note) => { for (const key of checked) { const a = all.find(x => x.key === key); if (a) await save(a, patchFn(a), note); } setChecked([]); };
  const exportCsv = () => {
    const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const head = ["ID", "Tiêu đề", "Mô tả", "Nguồn", "Mức độ", "Ảnh hưởng", "Trạng thái", "Người phụ trách", "Hạn xử lý", "Phát hiện lúc", "Đã xử lý lúc"];
    const data = all.map(a => [a.id, a.title, a.desc, a.source, SEVERITY[a.severity]?.[1], `${a.impact?.n ?? ""} ${a.impact?.unit ?? ""}`, AL_STATUS[a.status], a.owner, a.due, a.detectedAt, a.doneAt]);
    downloadFile(`action-center-${todayStr()}.csv`, "﻿" + [head, ...data].map(r => r.map(esc).join(",")).join("\n"), "text/csv;charset=utf-8");
    backend.adminLog?.(user, "export", { id: "actions", label: "Action Center" }, `Xuất ${data.length} cảnh báo / sự cố`).catch(() => {});
  };
  const setFilter = patch => { setF(x => ({ ...x, ...patch })); setPg(1); };
  const kpi = (ic, cls, label, v, sub, onClick) => <button className="ac-k" onClick={onClick}><span className={`ac-kic ${cls}`}><Ic n={ic} size={26} stroke={1.7} /></span><span><small>{label}</small><b>{v}</b>{sub}</span></button>;

  return (
    <div className="lv ac">
      <div className="lv-head">
        <div><p className="lv-crumb">Điều hành <Ic n="chevronR" size={12} /> <b>Action Center & cảnh báo</b></p><h1>Action Center & Cảnh báo</h1><p>Tiếp nhận, xác minh và xử lý các cảnh báo, sự cố trong hệ thống ONTA. Cảnh báo được phát hiện tự động từ dữ liệu thật.</p></div>
        <div className="lv-head-r"><button className="lv-upd" onClick={load}><Ic n="refresh" size={14} /> Cập nhật: {new Date(now).toLocaleTimeString("vi-VN")}, {new Date(now).toLocaleDateString("vi-VN")}</button><button className="lv-btn" onClick={exportCsv}><Ic n="db" size={15} /> Xuất báo cáo</button></div>
      </div>
      <div className="ac-kpis">
        {kpi("alert", "red", "Cần xử lý ngay", K.urgent, null, () => { setTabL("new"); setFilter({ sev: "high", st: "" }); })}
        {kpi("refresh", "blue", "Đang xử lý", K.doing, null, () => { setTabL("work"); setFilter({ st: "doing", sev: "" }); })}
        {kpi("clock", "amber", "Chưa phân công", K.unassigned, null, () => setFilter({ st: "", sev: "" }))}
        {kpi("check", "green", "Đã xử lý (30 ngày)", K.done30, null, () => { setTabL("work"); setFilter({ st: "done", sev: "" }); })}
        {kpi("card", "rose", "Quá hạn", K.overdue, null, () => setFilter({}))}
        <div className="ac-k"><Ring v={K.onTime} /><span><small>Tỷ lệ xử lý đúng hạn</small><b>{K.onTime == null ? "—" : `${K.onTime}%`}</b>{K.onTime == null ? <em className="na">Chưa có việc xử lý xong</em> : K.onTimeChange == null ? <em className="na">30 ngày trước chưa có dữ liệu</em> : <em className={K.onTimeChange >= 0 ? "good" : "bad"}>{K.onTimeChange >= 0 ? "▲ +" : "▼ "}{K.onTimeChange}% <span>so với 30 ngày trước</span></em>}</span></div>
      </div>

      <div className="ac-bar">
        <div className="ac-tabs"><button className={tabL === "new" ? "on" : ""} onClick={() => { setTabL("new"); setPg(1); setSel(null); }}><Ic n="bell" size={18} /> Cảnh báo mới ({newList.length})</button><button className={tabL === "work" ? "on" : ""} onClick={() => { setTabL("work"); setPg(1); setSel(null); }}><Ic n="layers" size={18} /> Sự cố & công việc xử lý ({workList.length})</button></div>
        <div className="cc-pop"><button className="lv-btn" onClick={() => setHelp(!help)}><Ic n="help" size={15} /> Phân biệt cảnh báo và sự cố</button>
          {help && <div className="cc-pop-box right" onMouseLeave={() => setHelp(false)}><b>Cảnh báo</b><small>Tín hiệu hệ thống tự phát hiện từ dữ liệu (lỗi tăng, phiên mất tín hiệu, dữ liệu lệch…). Chưa ai xác minh – có thể là cảnh báo nghi ngờ.</small><b>Sự cố / công việc xử lý</b><small>Cảnh báo đã được Admin xác nhận hoặc nhận xử lý: có người phụ trách, hạn xử lý, lịch sử và kết quả. Chọn “Không phải sự cố” nếu xác minh thấy không có vấn đề thật.</small></div>}</div>
      </div>
      <div className="lv-filters">
        <label className="lv-q"><Ic n="search" size={14} /><input value={f.q} onChange={e => setFilter({ q: e.target.value })} placeholder="Tìm theo mã, tiêu đề, mô tả…" /></label>
        <label>Nguồn: <select value={f.src} onChange={e => setFilter({ src: e.target.value })}><option value="">Tất cả</option>{SOURCES.map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Mức độ: <select value={f.sev} onChange={e => setFilter({ sev: e.target.value })}><option value="">Tất cả</option>{Object.entries(SEVERITY).map(([k2, [, t]]) => <option key={k2} value={k2}>{t}</option>)}</select></label>
        <label>Ảnh hưởng: <select value={f.imp} onChange={e => setFilter({ imp: e.target.value })}><option value="">Tất cả</option><option value="session">Phiên</option><option value="user">Người dùng / tài khoản</option><option value="workspace">Workspace</option><option value="system">Hệ thống / khác</option></select></label>
        <label>Trạng thái: <select value={f.st} onChange={e => setFilter({ st: e.target.value })}><option value="">Tất cả</option>{Object.entries(AL_STATUS).map(([k2, t]) => <option key={k2} value={k2}>{t}</option>)}</select></label>
        <label className="ac-sort"><Ic n="sliders" size={14} /> Sắp xếp: <select value={sort} onChange={e => setSort(e.target.value)}><option value="new">Mới nhất</option><option value="sev">Mức độ</option><option value="impact">Ảnh hưởng</option></select></label>
      </div>

      <div className="lv-main">
        <section className="dz-box lv-list">
          {checked.length > 0 && canEdit && <div className="ac-bulk"><b>Đã chọn {checked.length}</b><button className="lv-btn" onClick={() => bulk(() => ({ owner: user.email }), "Nhận phụ trách (chọn nhiều)")}>Tôi phụ trách</button><button className="lv-btn" onClick={() => bulk(() => ({ status: "doing" }), "Đang xử lý (chọn nhiều)")}>Đang xử lý</button><button className="lv-btn" onClick={() => bulk(() => ({ status: "done" }), "Đã xử lý (chọn nhiều)")}>Đã xử lý</button><button className="lv-btn" onClick={() => setChecked([])}>Bỏ chọn</button></div>}
          <div className="lv-tw"><table className="lv-tbl ac-tbl"><thead><tr><th><input type="checkbox" checked={shown.length > 0 && shown.every(a => checked.includes(a.key))} onChange={e => setChecked(e.target.checked ? [...new Set([...checked, ...shown.map(a => a.key)])] : checked.filter(x => !shown.some(a => a.key === x)))} aria-label="Chọn tất cả" /></th><th>ID</th><th>Tiêu đề / Mô tả ngắn</th><th>Nguồn</th><th>Mức độ</th><th>Ảnh hưởng</th><th>Trạng thái</th><th>Thời gian</th><th /></tr></thead>
            <tbody>{shown.map(a => (
              <tr key={a.key} className={sel === a.key ? "on" : ""} onClick={() => { setSel(a.key); setDtab("info"); }}>
                <td onClick={e => e.stopPropagation()}><input type="checkbox" checked={checked.includes(a.key)} onChange={e => setChecked(e.target.checked ? [...checked, a.key] : checked.filter(x => x !== a.key))} aria-label={`Chọn ${a.id}`} /></td>
                <td><span className="ac-id">{a.id}</span></td>
                <td className="ac-t"><b>{a.title}{a.reopened && <u className="ac-re">tái phát</u>}</b><small>{a.desc}</small></td>
                <td><span className="ac-src">{a.source}</span></td>
                <td><span className={`lv-st ${SEVERITY[a.severity][0]}`}>{SEVERITY[a.severity][1]}</span></td>
                <td><span className="ac-imp"><Ic n={/phiên|người|tài khoản/.test(a.impact?.unit) ? "user" : "layers"} size={14} /> {impactText(a)}</span></td>
                <td><span className={`lv-st ${isOverdue(a, now) ? "bad" : ST_CLS[a.status]}`}>{isOverdue(a, now) ? "Quá hạn" : a.severity === "low" && a.status === "new" ? "Theo dõi" : AL_STATUS[a.status]}</span></td>
                <td className="ac-time">{a.detectedAt ? formatDateTime(a.detectedAt) : "—"}</td>
                <td><Ic n="chevronR" size={14} /></td>
              </tr>
            ))}{!shown.length && <tr><td colSpan={9} className="dz-empty">{tabL === "new" ? "Không có cảnh báo mới. Hệ thống không phát hiện lỗi, phiên lỗi, dữ liệu lệch, ticket chờ hay giao dịch lỗi." : "Chưa có sự cố / công việc nào đang xử lý hoặc đã xử lý trong 30 ngày."}</td></tr>}</tbody></table></div>
          <div className="lv-pager"><span>Hiển thị {rows.length ? (page - 1) * per + 1 : 0} – {Math.min(page * per, rows.length)} trên {rows.length} {tabL === "new" ? "cảnh báo" : "mục"}</span>
            <div><button disabled={page <= 1} onClick={() => setPg(page - 1)}><Ic n="chevronR" size={14} className="flip" /></button>{[...Array(pages)].map((_, i) => <button key={i} className={i + 1 === page ? "on" : ""} onClick={() => setPg(i + 1)}>{i + 1}</button>)}<button disabled={page >= pages} onClick={() => setPg(page + 1)}><Ic n="chevronR" size={14} /></button></div><span /></div>
        </section>

        <section className="dz-box lv-detail">
          {!cur ? <p className="cc-nodata">Chọn một cảnh báo để xem chi tiết.</p> : (<>
            <div className="lv-dh"><h2>Chi tiết cảnh báo <span className="lv-sid">{cur.id}</span></h2><button className="lv-x" onClick={() => setSel(null)} aria-label="Đóng">×</button></div>
            <div className="ac-title"><Ic n="alert" size={22} className={SEVERITY[cur.severity][0]} /><b>{cur.title}</b><span className={`lv-st ${ST_CLS[cur.status]}`}>{AL_STATUS[cur.status]}</span></div>
            <div className="lv-dtabs">{[["info", "Tổng quan"], ["ev", "Bằng chứng & dữ liệu"], ["his", "Lịch sử xử lý"]].map(([k2, t]) => <button key={k2} className={dtab === k2 ? "on" : ""} onClick={() => setDtab(k2)}>{t}</button>)}</div>
            {dtab === "info" && (<>
              <div className="ac-grid">
                {[["shield", "Mức độ", <b key="s" className={SEVERITY[cur.severity][0]}>{SEVERITY[cur.severity][1]}</b>], ["list", "Trạng thái", <span key="t" className={`lv-st ${ST_CLS[cur.status]}`}>{AL_STATUS[cur.status]}</span>],
                  ["link", "Nguồn phát hiện", cur.source], ["user", "Người phụ trách", cur.owner || <span key="o" className="ac-mut">Chưa phân công</span>],
                  ["users", "Ảnh hưởng", impactText(cur)], ["card", "Hạn xử lý", cur.due ? <span key="d">{fmt(cur.due)}{cur.dueAuto && <small className="ac-mut"> (mặc định theo mức độ)</small>}</span> : "—"],
                  ["clock", "Thời gian phát hiện", fmt(cur.detectedAt)], ["globe", "Khu vực liên quan", cur.area || "—"]].map(([ic, k2, v]) => <div key={k2}><Ic n={ic} size={15} /><small>{k2}</small><span>{v}</span></div>)}
              </div>
              <div className="ac-desc"><b><Ic n="file" size={15} /> Mô tả chi tiết</b><p>{cur.desc}</p>{cur.reopened && <p className="cc-err">Cảnh báo đã xử lý nhưng số lượng tăng lại → tự mở lại.</p>}{!cur.live && <p className="ac-mut">Cảnh báo này không còn xuất hiện trong dữ liệu hiện tại.</p>}</div>
              {canEdit && <label className="ac-due">Đặt hạn xử lý <input type="datetime-local" value={cur.due && !cur.dueAuto ? cur.due.slice(0, 16) : ""} onChange={e => e.target.value && save(cur, { due: new Date(e.target.value).toISOString() }, `Đặt hạn xử lý ${e.target.value.replace("T", " ")}`)} /></label>}
            </>)}
            {dtab === "ev" && (
              <div className="ac-ev"><small className="ac-mut">Bản ghi gốc tạo nên cảnh báo này ({cur.evidence?.rows?.length || 0}).</small>
                <div className="lv-tw"><table className="dz-tbl"><thead><tr>{(cur.evidence?.cols || []).map(c => <th key={c}>{c}</th>)}</tr></thead>
                  <tbody>{(cur.evidence?.rows || []).map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j}>{looksTime(v) ? fmt(v) : String(v ?? "")}</td>)}</tr>)}{!(cur.evidence?.rows || []).length && <tr><td className="dz-empty">Không có bản ghi.</td></tr>}</tbody></table></div>
                <button className="dz-more" onClick={() => go(cur.tab)}>Mở nơi xử lý →</button></div>
            )}
            {dtab === "his" && (
              <ol className="ac-his">{[...cur.history].reverse().map((h, i) => <li key={i}><time>{fmt(h.at)}</time><span><b>{h.by}</b> · {h.text}</span></li>)}{cur.detectedAt && <li><time>{fmt(cur.detectedAt)}</time><span><b>Hệ thống</b> · Phát hiện cảnh báo</span></li>}</ol>
            )}
            <div className="lv-acts ac-acts">
              <div className="cc-pop"><button className="lv-btn wide" disabled={!canEdit} onClick={() => setMenu(menu === "as" ? "" : "as")}><Ic n="user" size={15} /> Phân công</button>
                {menu === "as" && <div className="cc-pop-box" onMouseLeave={() => setMenu("")}><button className="ad-btn ghost sm" onClick={() => { setMenu(""); assign(cur, user.email); }}>Tôi phụ trách</button>{admins.filter(e => e !== user.email).map(e => <button key={e} className="ad-btn ghost sm" onClick={() => { setMenu(""); assign(cur, e); }}>{e}</button>)}{!admins.length && <small>Danh sách admin khác chỉ Super Admin / Operations xem được.</small>}</div>}</div>
              <div className="cc-pop"><button className="lv-btn wide" disabled={!canEdit} onClick={() => setMenu(menu === "st" ? "" : "st")}>Cập nhật trạng thái <Ic n="chevron" size={14} /></button>
                {menu === "st" && <div className="cc-pop-box" onMouseLeave={() => setMenu("")}>{Object.entries(AL_STATUS).map(([k2, t]) => <button key={k2} className={`ad-btn ghost sm ${cur.status === k2 ? "on" : ""}`} onClick={() => { setMenu(""); setStatus(cur, k2); }}>{t}</button>)}</div>}</div>
              <button className="lv-btn primary wide" disabled={!canEdit || !isOpen(cur)} onClick={() => confirmHandle(cur)}>Xác nhận & xử lý <Ic n="chevronR" size={14} /></button>
            </div>
            {!canEdit && <p className="ac-mut">Vai trò của bạn chỉ xem.</p>}
          </>)}
        </section>
      </div>
    </div>
  );
}
