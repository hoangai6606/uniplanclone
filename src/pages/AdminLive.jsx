// ONTA Admin – 1.2 Live Monitor theo thiết kế đã duyệt. Dữ liệu: presence (heartbeat từng phiên) + journey (dòng sự kiện của phiên).
// Mọi nút đều hoạt động: lọc, tìm Session ID / UID / email, phân trang, xuất CSV (ghi Audit Log), xem chi tiết phiên (3 tab),
// dòng sự kiện đọc thật từ máy chủ theo Session ID, điều tra sâu (mở hồ sơ 360 / hành trình).
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { formatDateTime, todayStr } from "../lib/date.js";
import { downloadFile } from "../lib/utils.js";
import { Chart } from "./AdminCenter.jsx";
import { Ic } from "./AdminIcons.jsx";
import { LABEL } from "../lib/journey.js";
import { AREAS, ONLINE_MS, HEARTBEAT_MS, featureOf, dur, areaOf } from "../lib/live.js";
import { isExternalError } from "../lib/errorCenter.js";

const MIN = 60000;
// Khoảng thời gian: mặc định 30 ngày – lấy MỌI phiên người dùng đã vào ONTA, không chỉ người đang online
export const LIVE_WINDOWS = [[15, "15 phút"], [60, "1 giờ"], [1440, "24 giờ"], [10080, "7 ngày"], [43200, "30 ngày"]];
export const sidLabel = sid => `S-${String(sid || "").slice(0, 6).toUpperCase()}`;
const DEV = { d: "Desktop", m: "Mobile", t: "Tablet" };
const AREA_CHIP = { education: ["edu", "Education"], work: ["work", "Work"], family: ["fam", "Family"] };
const areaChip = a => AREA_CHIP[a] || ["web", "Website"];
const ago = t => { const s = Math.max(0, Math.round((Date.now() - Date.parse(t)) / 1000)); return s < 60 ? `${s}s trước` : s < 3600 ? `${Math.round(s / 60)} phút trước` : s < 86400 ? `${Math.round(s / 3600)} giờ trước` : `${Math.round(s / 86400)} ngày trước`; };
const hm = t => new Date(t).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
const whenS = t => (new Date(t).toDateString() === new Date().toDateString() ? hm(t) : new Date(t).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }));
const lastAct = r => (LABEL[r.lastEvent] || r.lastEvent || "—").replace(/^click:/, "Bấm · ");
/** Trạng thái: Online (heartbeat ≤ 2,5 phút) · Lỗi (đang online và gặp lỗi trong 60 phút) · Đã rời. */
function statusOf(r, now) {
  const online = r.heartbeat && r.state !== "ended" && now - Date.parse(r.heartbeat) <= ONLINE_MS;
  if (online && r.err && r.errAt && now - Date.parse(r.errAt) < 60 * MIN) return ["bad", "Lỗi"];
  return online ? ["ok", "Online"] : ["info", "Đã rời"];
}
const overlaps = (r, a, b) => Date.parse(r.startedAt) < b && Date.parse(r.lastAt) >= a;
const pctChg = (a, b) => (b ? Math.round(((a - b) / b) * 1000) / 10 : null);
/** Gộp mọi phiên: từ hành trình (mọi lần vào web, mọi thao tác) + heartbeat (đang online, trang hiện tại). */
function mergeSessions(journey, presence) {
  const m = {};
  for (const e of journey) {
    if (!e.sid || !e.at) continue;
    const s = (m[e.sid] ||= { sid: e.sid, uid: "", startedAt: e.at, lastAt: e.at, events: 0, actions: 0, dev: e.dev || "", env: e.env || "prod", src: e.src || "", v: e.v || "" });
    if (e.uid) s.uid = e.uid;
    if (e.at < s.startedAt) s.startedAt = e.at;
    if (e.at >= s.lastAt) { s.lastAt = e.at; if (e.path) s.page = e.path; s.lastEvent = e.e === "click" && e.meta ? `click:${e.meta}` : e.e; }
    s.events++;
    if (!["visit", "page", "identify", "dashboard"].includes(e.e)) s.actions++;
    if (/error/.test(e.e) && !isExternalError(e)) { s.err = e.err || e.meta || e.e; s.errAt = e.at; }
  }
  for (const p of presence) {
    const s = (m[p.sid] ||= { sid: p.sid, uid: "", startedAt: p.startedAt || p.lastAt, lastAt: p.lastAt, events: 0, actions: 0 });
    const newer = p.lastAt >= s.lastAt;
    Object.assign(s, { uid: p.uid || s.uid, dev: p.dev || s.dev, br: p.br, os: p.os, env: p.env || s.env || "prod", view: p.view, feature: p.feature, heartbeat: p.lastAt, state: p.state });
    if (p.startedAt && p.startedAt < s.startedAt) s.startedAt = p.startedAt;
    if (newer) Object.assign(s, { lastAt: p.lastAt, page: p.page || s.page, lastEvent: p.lastEvent || s.lastEvent, area: p.area });
    if (p.err && (!s.errAt || p.errAt > s.errAt)) { s.err = p.err; s.errAt = p.errAt; }
  }
  return Object.values(m).map(s => ({ ...s, area: s.area || areaOf(s.page || "/", Boolean(s.uid)) }));
}

function Spark({ vals, color }) {
  const max = Math.max(1, ...vals), W = 90, H = 30;
  const pts = vals.map((v, i) => `${(i / Math.max(1, vals.length - 1)) * W},${H - (v / max) * (H - 4) - 2}`).join(" ");
  return <svg className="lv-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true"><polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" /></svg>;
}
function Donut({ parts, total }) {
  const R = 46, L = 2 * Math.PI * R; let off = 0; const sum = parts.reduce((s2, p) => s2 + p.v, 0);
  return (
    <svg viewBox="0 0 120 120" className="dz-donut" role="img" aria-label="Phân bố theo khu vực">
      <circle cx="60" cy="60" r={R} fill="none" stroke="#e8edf3" strokeWidth="14" />
      {sum > 0 && parts.map(p => { const len = (p.v / sum) * L; const el = <circle key={p.k} cx="60" cy="60" r={R} fill="none" stroke={p.color} strokeWidth="14" strokeDasharray={`${len} ${L - len}`} strokeDashoffset={-off} transform="rotate(-90 60 60)" />; off += len; return el; })}
      <text x="60" y="58" textAnchor="middle" className="dz-donut-v">{total}</text><text x="60" y="74" textAnchor="middle" className="dz-donut-l">Phiên</text>
    </svg>
  );
}

export function LiveMonitorV5({ presence, journey = [], keepSession, users = [], go, win = 43200, masked, loadErr = "", seg = "real" }) {
  const { backend, user, notify } = useApp();
  const [auto, setAuto] = useState(true);
  // Bật tự động: cập nhật ngay khi có dữ liệu mới và tính lại thời gian mỗi 60 giây. Tắt: giữ ảnh chụp, chỉ cập nhật khi bấm ↻.
  const [frozen, setFrozen] = useState(null);
  const [, setTick] = useState(0);
  useEffect(() => { if (!auto) return undefined; const t = setInterval(() => setTick(x => x + 1), 60000); return () => clearInterval(t); }, [auto]);
  useEffect(() => { if (!auto) setFrozen({ at: Date.now(), rows: presence, journey }); }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => (auto ? setTick(x => x + 1) : setFrozen({ at: Date.now(), rows: presence, journey }));
  const snap = auto || !frozen ? { at: Date.now(), rows: presence, journey } : frozen;
  const now = snap.at;
  const all = useMemo(() => mergeSessions(snap.journey || [], (snap.rows || []).filter(keepSession)).map(r => ({ ...r, st: statusOf(r, now) })).sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt))), [snap.rows, snap.journey, snap.at, keepSession]); // eslint-disable-line react-hooks/exhaustive-deps
  const winMs = win * MIN, from = now - winMs;
  const inWin = all.filter(r => Date.parse(r.lastAt) >= from);
  const prevWin = all.filter(r => overlaps(r, from - winMs, from));
  const active = all.filter(r => r.st[1] !== "Đã rời");
  const [view, setView] = useState("all");
  const [f, setF] = useState({ q: "", area: "", page: "", dev: "", st: "", err: false });
  const [per, setPer] = useState(20);
  const [pg, setPg] = useState(1);
  const [sel, setSel] = useState(null);
  const [tab, setTab] = useState("info");
  const [evs, setEvs] = useState(null);
  const emailOf = uid => users.find(u => u.id === uid)?.email || "";
  const nameOf = uid => { const u = users.find(x => x.id === uid); return masked ? `User #${uid.slice(0, 5)}` : u?.name || `User #${uid.slice(0, 5)}`; };
  const base = view === "active" ? active : inWin;
  const k = f.q.trim().toLowerCase();
  const rows = base.filter(r => (!f.area || areaChip(r.area)[1] === f.area) && (!f.page || r.page === f.page) && (!f.dev || r.dev === f.dev) && (!f.st || r.st[1] === f.st) && (!f.err || r.err)
    && (!k || `${r.sid} ${sidLabel(r.sid)} ${r.uid || ""} ${masked ? "" : emailOf(r.uid)} ${masked ? "" : nameOf(r.uid || "")}`.toLowerCase().includes(k)));
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const page = Math.min(pg, pages);
  const shown = rows.slice((page - 1) * per, page * per);
  const cur = all.find(r => r.sid === sel) || null;
  useEffect(() => { if (!sel && shown[0]) setSel(shown[0].sid); }, [shown[0]?.sid]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadEvents = async sid => { setEvs(null); try { setEvs(await backend.adminSessionEvents(sid)); } catch (e) { setEvs({ error: e?.code || e?.message }); } };
  useEffect(() => { setEvs(null); if (sel && tab === "events") loadEvents(sel); }, [sel, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const setFilter = patch => { setF(x => ({ ...x, ...patch })); setPg(1); };
  const winLabel = LIVE_WINDOWS.find(w => w[0] === win)?.[1] || `${win} phút`;

  // ----- 4 thẻ số: tổng trong khoảng đang chọn, so với khoảng liền trước -----
  const N = 12, step = winMs / N;
  const buckets = [...Array(N)].map((_, i) => [from + i * step, from + (i + 1) * step]);
  const series = fn => buckets.map(([x, y]) => all.filter(r => overlaps(r, x, y) && fn(r)).length);
  const sAll = series(() => true), sGuest = series(r => !r.uid), sUid = buckets.map(([x, y]) => new Set(all.filter(r => overlaps(r, x, y) && r.uid).map(r => r.uid)).size);
  const errIn = list => list.filter(r => r.errAt && Date.parse(r.errAt) >= from);
  const sErr = buckets.map(([x, y]) => all.filter(r => r.errAt && Date.parse(r.errAt) >= x && Date.parse(r.errAt) < y).length);
  const uids = l => new Set(l.filter(r => r.uid).map(r => r.uid)).size;
  const card = (ic, cls, label, v, prev, vals, color, sub, badUp = false) => { const c = pctChg(v, prev); return (
    <div className="lv-card"><span className={`lv-ic ${cls}`}><Ic n={ic} size={26} stroke={1.6} /></span><div><small>{label}</small><b>{v}</b>
      <em className={c == null ? "na" : (c >= 0) !== badUp ? "good" : "bad"}>{c == null ? (prev === 0 && v ? `Mới · ${winLabel} trước đó 0` : `${winLabel} trước đó chưa có dữ liệu`) : <>{c >= 0 ? "▲ +" : "▼ "}{String(c).replace(".", ",")}% <span>so với {winLabel} trước đó</span></>}</em>
      {sub && <small className="lv-sub">{sub}</small>}</div>
      <Spark vals={vals} color={color} /></div>
  ); };

  // ----- Biểu đồ, phân bố, cảnh báo -----
  const fmtB = t => (winMs <= 1440 * MIN ? hm(t) : new Date(t).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" }));
  const chart = buckets.map(([x], i) => ({ day: fmtB(x), total: sAll[i], signed: sAll[i] - sGuest[i], guest: sGuest[i] }));
  const dist = [["Education", "#0f9488"], ["Work", "#1d6fd8"], ["Family", "#a78bfa"], ["Website", "#cbd5e1"]].map(([t, color]) => ({ k: t, color, v: inWin.filter(r => areaChip(r.area)[1] === t).length }));
  const err60 = all.filter(r => r.errAt && now - Date.parse(r.errAt) < 60 * MIN).length, errPrev = all.filter(r => r.errAt && now - Date.parse(r.errAt) >= 60 * MIN && now - Date.parse(r.errAt) < 120 * MIN).length;
  const lost = all.filter(r => r.heartbeat && r.state !== "ended" && now - Date.parse(r.heartbeat) > 5 * MIN && now - Date.parse(r.heartbeat) < 30 * MIN);
  const alerts = [
    err60 > 0 && { lvl: "bad", t: err60 > errPrev ? "Tăng số phiên lỗi" : "Phiên gặp lỗi", d: `Có ${err60} phiên phát sinh lỗi trong 60 phút gần nhất (${err60 - errPrev >= 0 ? "+" : ""}${err60 - errPrev} so với giờ trước)`, at: all.filter(r => r.errAt).map(r => r.errAt).sort().pop(), go: () => go("errors") },
    lost.length > 0 && { lvl: "warn", t: "Phiên vừa mất tín hiệu", d: `${lost.length} phiên ngừng gửi heartbeat 5–30 phút trước mà chưa đóng (đóng máy, mất mạng hoặc treo tab)`, at: lost[0].heartbeat, go: () => { setView("all"); setFilter({ st: "Đã rời" }); } }
  ].filter(Boolean);

  const exportCsv = () => {
    const head = ["Session ID", "Mã phiên đầy đủ", "UID", "Khu vực", "Trang cuối", "Thao tác cuối", "Số sự kiện", "Thao tác thật", "Thiết bị", "Hệ điều hành", "Trình duyệt", "Bắt đầu", "Lần cuối", "Trạng thái", "Lỗi", "Môi trường"];
    const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const data = rows.map(r => [sidLabel(r.sid), r.sid, masked ? "" : r.uid || "Khách", areaChip(r.area)[1], r.page, lastAct(r), r.events, r.actions, DEV[r.dev] || "", r.os || "", r.br || "", r.startedAt, r.lastAt, r.st[1], r.err || "", r.env || "prod"]);
    downloadFile(`phien-${todayStr()}.csv`, "\ufeff" + [head, ...data].map(x => x.map(esc).join(",")).join("\n"), "text/csv;charset=utf-8");
    backend.adminLog?.(user, "export", { id: "sessions", label: "Live Monitor" }, `Xuất ${rows.length} phiên ra CSV`).catch(() => {});
    notify(`Đã xuất ${rows.length} phiên`, "success");
  };
  const pageOpts = [...new Set(base.map(r => r.page).filter(Boolean))].sort();

  return (
    <div className="lv">
      <div className="lv-head">
        <div><p className="lv-crumb">Điều hành <Ic n="chevronR" size={12} /> <b>Live Monitor</b></p>
          <h1>Live Monitor <span className="lv-live"><i />Live</span></h1>
          <p>Giám sát phiên truy cập và hoạt động người dùng gần thời gian thực, hỗ trợ phát hiện sự cố và điều tra chi tiết. Heartbeat mỗi {HEARTBEAT_MS / 1000} giây khi tab đang mở; quá {ONLINE_MS / 60000 >= 1 ? String(ONLINE_MS / 60000).replace(".", ",") : ONLINE_MS / 1000} phút không có heartbeat là hết trực tuyến.</p></div>
        <div className="lv-head-r">
          <button className="lv-upd" onClick={refresh} title="Làm mới ngay"><Ic n="refresh" size={14} /> Cập nhật: {new Date(now).toLocaleTimeString("vi-VN")}, {new Date(now).toLocaleDateString("vi-VN")}</button>
          <label className="lv-auto">Tự động làm mới (60s)<input type="checkbox" checked={auto} onChange={e => setAuto(e.target.checked)} /><i /></label>
        </div>
      </div>

      {(() => {
        const raw = snap.rows || [];
        const internal = raw.filter(x => !keepSession(x)).length;
        const last = all[0]?.lastAt;
        return (
          <div className={`lv-conn ${loadErr ? "bad" : "ok"}`}>
            <Ic n={loadErr ? "alert" : "check"} size={16} />
            {loadErr ? <span><b>Không đọc được dữ liệu phiên:</b> {loadErr}. Số 0 lúc này KHÔNG có nghĩa là không có người dùng.</span>
              : <span><b>Đã kết nối dữ liệu.</b> Toàn bộ dữ liệu đã tải: <b>{all.length}</b> phiên {seg === "all" ? "" : "người dùng thực"} · trong {winLabel}: <b>{inWin.length}</b>{last ? ` · gần nhất ${ago(last)} (${formatDateTime(last)})` : " · chưa có phiên nào"}{internal > 0 ? ` · đã loại ${internal} phiên nội bộ / admin – chọn Đối tượng: Tất cả để thấy` : ""}.{!active.length && all.length ? " Lúc này không có ai đang mở ONTA." : ""}</span>}
          </div>
        );
      })()}
      <div className="lv-cards">
        {card("users", "teal", `Phiên trong ${winLabel}`, inWin.length, prevWin.length, sAll, "#14b8a6", `Đang online: ${active.length}`)}
        {card("user", "blue", `Người dùng đã đăng nhập (${winLabel})`, uids(inWin), uids(prevWin), sUid, "#3b82f6", `Đang online: ${uids(active)}`)}
        {card("users", "violet", `Phiên khách (${winLabel})`, inWin.filter(r => !r.uid).length, prevWin.filter(r => !r.uid).length, sGuest, "#a78bfa", "Chưa đăng nhập")}
        {card("alert", "red", `Phiên có lỗi (${winLabel})`, errIn(inWin).length, prevWin.filter(r => r.errAt && Date.parse(r.errAt) < from).length, sErr, "#f87171", `60 phút qua: ${err60}`, true)}
      </div>

      <div className="lv-main">
        <section className="dz-box lv-list">
          <div className="dz-h"><h2>{view === "active" ? "Phiên đang online" : `Tất cả phiên trong ${winLabel}`} ({rows.length})<span className="dz-i" title="Phiên = một tab trình duyệt. Session ID hiển thị dạng S-XXXXXX (6 ký tự đầu mã phiên); mã đầy đủ ở tab Thông tin kỹ thuật."><Ic n="info" size={14} /></span></h2>
            <div className="lv-tools"><div className="lv-tabs"><button className={view === "all" ? "on" : ""} onClick={() => { setView("all"); setPg(1); }}>Tất cả phiên ({inWin.length})</button><button className={view === "active" ? "on" : ""} onClick={() => { setView("active"); setPg(1); }}>Đang online ({active.length})</button></div>
              <button className="lv-btn" onClick={exportCsv} disabled={!rows.length}><Ic n="db" size={14} /> Xuất dữ liệu</button></div></div>
          <div className="lv-filters">
            <label className="lv-q"><Ic n="search" size={14} /><input value={f.q} onChange={e => setFilter({ q: e.target.value })} placeholder={masked ? "Tìm Session ID, UID…" : "Tìm Session ID, UID, email…"} /></label>
            <label>Khu vực: <select value={f.area} onChange={e => setFilter({ area: e.target.value })}><option value="">Tất cả</option>{["Education", "Work", "Family", "Website"].map(a => <option key={a}>{a}</option>)}</select></label>
            <label>Trang: <select value={f.page} onChange={e => setFilter({ page: e.target.value })}><option value="">Tất cả</option>{pageOpts.map(p => <option key={p}>{p}</option>)}</select></label>
            <label>Thiết bị: <select value={f.dev} onChange={e => setFilter({ dev: e.target.value })}><option value="">Tất cả</option>{Object.entries(DEV).map(([k2, t]) => <option key={k2} value={k2}>{t}</option>)}</select></label>
            <label>Trạng thái: <select value={f.st} onChange={e => setFilter({ st: e.target.value })}><option value="">Tất cả</option>{["Online", "Lỗi", "Đã rời"].map(x => <option key={x}>{x}</option>)}</select></label>
            <label className="lv-chk"><input type="checkbox" checked={f.err} onChange={e => setFilter({ err: e.target.checked })} /> Chỉ phiên có lỗi</label>
          </div>
          <div className="lv-tw"><table className="lv-tbl"><thead><tr><th>#</th><th>Session ID</th><th>UID / Người dùng</th><th>Khu vực</th><th>Trang hiện tại</th><th>Thao tác cuối</th><th>Thiết bị</th><th>Bắt đầu</th><th>Lần cuối</th><th>Sự kiện</th><th>Trạng thái</th><th /></tr></thead>
            <tbody>{shown.map((r, i) => { const [ac, at] = areaChip(r.area); return (
              <tr key={r.sid} className={sel === r.sid ? "on" : ""} onClick={() => { setSel(r.sid); setTab("info"); }}>
                <td>{(page - 1) * per + i + 1}</td><td><code>{sidLabel(r.sid)}</code></td>
                <td>{r.uid ? <span title={masked ? "" : emailOf(r.uid)}>{masked ? `#${r.uid.slice(0, 5)}` : r.uid.slice(0, 5).toUpperCase()}</span> : <span className="lv-chip guest">Khách</span>}</td>
                <td><span className={`lv-chip ${ac}`}>{at}</span></td><td><code>{r.page}</code></td><td>{lastAct(r)}</td>
                <td title={`${DEV[r.dev] || ""}${r.os ? ` · ${r.os}` : ""}`}><Ic n={r.dev === "m" || r.dev === "t" ? "card" : "server"} size={16} className="lv-dev" /></td>
                <td>{whenS(r.startedAt || r.lastAt)}</td><td>{ago(r.lastAt)}</td><td>{r.events || "—"}{r.actions ? <small className="cc-sub">{r.actions} thao tác</small> : null}</td><td><span className={`lv-st ${r.st[0]}`}>{r.st[1]}</span></td>
                <td><button className="lv-eye" onClick={e => { e.stopPropagation(); setSel(r.sid); setTab("info"); }} aria-label={`Xem chi tiết phiên ${sidLabel(r.sid)}`}><Ic n="eye" size={16} /></button></td>
              </tr>
            ); })}{!shown.length && <tr><td colSpan={12} className="dz-empty">{view === "active" ? "Hiện không có ai đang mở ONTA. Bấm tab Tất cả phiên để xem mọi người đã vào." : `Không có phiên nào trong ${winLabel} / bộ lọc này.`}</td></tr>}</tbody></table></div>
          <div className="lv-pager"><span>Hiển thị {rows.length ? (page - 1) * per + 1 : 0}–{Math.min(page * per, rows.length)} trên {rows.length} phiên</span>
            <div><button disabled={page <= 1} onClick={() => setPg(page - 1)}><Ic n="chevronR" size={14} className="flip" /></button>{[...Array(pages)].map((_, i) => i + 1).filter(n => Math.abs(n - page) <= 2 || n === 1 || n === pages).map(n => <button key={n} className={n === page ? "on" : ""} onClick={() => setPg(n)}>{n}</button>)}<button disabled={page >= pages} onClick={() => setPg(page + 1)}><Ic n="chevronR" size={14} /></button></div>
            <label>Hiển thị: <select value={per} onChange={e => { setPer(Number(e.target.value)); setPg(1); }}>{[20, 50, 100].map(n => <option key={n} value={n}>{n} / trang</option>)}</select></label></div>
        </section>

        <section className="dz-box lv-detail">
          {!cur ? <p className="cc-nodata">Chọn một phiên trong danh sách để xem chi tiết.</p> : (<>
            <div className="lv-dh"><h2>Chi tiết phiên <code className="lv-sid">{sidLabel(cur.sid)}</code></h2><button className="lv-x" onClick={() => setSel(null)} aria-label="Đóng">×</button></div>
            <div className="lv-dtabs">{[["info", "Tổng quan"], ["events", "Dòng sự kiện"], ["tech", "Thông tin kỹ thuật"]].map(([k2, t]) => <button key={k2} className={tab === k2 ? "on" : ""} onClick={() => setTab(k2)}>{t}</button>)}</div>
            {tab === "info" && (<>
              <div className="lv-who"><span><Ic n="user" size={26} /></span><div><b>{cur.uid ? (masked ? `User #${cur.uid.slice(0, 5)}` : cur.uid.slice(0, 5).toUpperCase()) : "Khách chưa đăng nhập"}</b><small>{cur.uid ? (masked ? "Ẩn thông tin cá nhân (Analyst)" : `${nameOf(cur.uid)}${emailOf(cur.uid) ? ` · ${emailOf(cur.uid)}` : ""}`) : "Phiên chưa gắn tài khoản"}</small></div><span className={`lv-st ${cur.st[0]}`}>{cur.st[1]}</span></div>
              <div className="lv-grid">
                {[["layers", "Khu vực", areaChip(cur.area)[1]], ["server", "Thiết bị", `${DEV[cur.dev] || "Không rõ"}${cur.os ? ` (${cur.os})` : ""}`], ["link", "Trang cuối", cur.page || "/"], ["globe", "Trình duyệt", cur.br || "Không rõ"], ["activity", "Thao tác cuối", lastAct(cur)], ["clock", "Bắt đầu phiên", formatDateTime(cur.startedAt || cur.lastAt)], ["pie", "Chức năng", cur.feature || featureOf(cur.page, cur.view)], ["heart", "Hoạt động cuối", `${ago(cur.lastAt)} · ${cur.events || 0} sự kiện`]].map(([ic, k2, v]) => <div key={k2}><Ic n={ic} size={18} /><span><small>{k2}</small><b>{v}</b></span></div>)}
              </div>
              {cur.err && <p className="lv-err"><Ic n="alert" size={14} /> Lỗi gần nhất: <code>{cur.err}</code> · {cur.errAt ? formatDateTime(cur.errAt) : ""}</p>}
            </>)}
            {tab === "events" && (
              <div className="lv-evs">
                <div className="lv-evh"><small>Mọi sự kiện đã ghi của phiên {sidLabel(cur.sid)} (đọc từ máy chủ)</small><button className="dz-more" onClick={() => loadEvents(cur.sid)}>↻ Tải lại</button></div>
                {evs === null ? <span className="ad-skel wide" /> : evs.error ? <div className="ad-error">Không đọc được dòng sự kiện: {evs.error}</div> : evs.length ? (
                  <ol>{evs.map((e, i) => <li key={e.id || i} className={/error|fail/.test(e.e) ? "bad" : ""}><time>{new Date(e.at).toLocaleTimeString("vi-VN")}</time><span><b>{LABEL[e.e] || e.e}</b>{e.meta ? ` · ${e.meta}` : ""}{e.err ? <em> · {e.err}</em> : null}<small>{e.path || ""}{e.v ? ` · bản ${e.v}` : ""}</small></span></li>)}</ol>
                ) : <p className="cc-nodata">Phiên này chưa có sự kiện hành trình nào được ghi (chỉ có heartbeat).</p>}
              </div>
            )}
            {tab === "tech" && (
              <table className="dz-tbl lv-tech"><tbody>{[["Mã phiên đầy đủ", <code key="s">{cur.sid}</code>], ["Môi trường", { prod: "Production", stg: "Staging", dev: "Development" }[cur.env || "prod"]], ["UID", cur.uid ? (masked ? "Ẩn" : <code key="u">{cur.uid}</code>) : "—"], ["Khu vực / view", `${AREAS[cur.area] || cur.area}${cur.view ? ` · ${cur.view}` : ""}`], ["Trang", cur.page], ["Sự kiện cuối (mã)", <code key="e">{cur.lastEvent || "—"}</code>], ["Thiết bị · HĐH · trình duyệt", `${DEV[cur.dev] || "—"} · ${cur.os || "chưa ghi"} · ${cur.br || "—"}`], ["Bắt đầu", formatDateTime(cur.startedAt)], ["Hoạt động cuối", formatDateTime(cur.lastAt)], ["Heartbeat cuối", cur.heartbeat ? formatDateTime(cur.heartbeat) : "Không có (phiên cũ hoặc chưa gửi heartbeat)"], ["Số sự kiện · thao tác thật", `${cur.events || 0} · ${cur.actions || 0}`], ["Nguồn truy cập", cur.src || "—"], ["Thời lượng", dur(Math.max(0, Date.parse(cur.lastAt) - Date.parse(cur.startedAt || cur.lastAt)))], ["Trạng thái", cur.st[1]], ["Lỗi gần nhất", cur.err ? `${cur.err} · ${formatDateTime(cur.errAt)}` : "Không có"]].map(([k2, v]) => <tr key={k2}><td>{k2}</td><td>{v}</td></tr>)}</tbody></table>
            )}
            <div className="lv-acts"><button className="lv-btn wide" onClick={() => setTab("events")}>Xem dòng sự kiện</button><button className="lv-btn primary wide" onClick={() => (cur.uid ? go("users", { u: cur.uid }) : go("sessions"))}>Điều tra sâu <Ic n="link" size={14} /></button></div>
          </>)}
        </section>
      </div>

      <div className="lv-bottom">
        <section className="dz-box"><div className="dz-h"><h2>Biến động phiên trực tuyến<span className="dz-i" title="Số phiên có heartbeat tại từng thời điểm trong khoảng đang chọn (ước tính từ thời điểm bắt đầu và heartbeat cuối của phiên)"><Ic n="info" size={14} /></span></h2></div>
          {chart.some(d => d.total) ? <Chart data={chart} keys={[{ key: "total", label: "Tổng phiên", color: "#14b8a6" }, { key: "signed", label: "Phiên đăng nhập", color: "#3b82f6" }, { key: "guest", label: "Phiên khách", color: "#a78bfa" }]} height={170} /> : <p className="cc-nodata">Không có phiên trực tuyến trong {LIVE_WINDOWS.find(w => w[0] === win)?.[1]} qua.</p>}</section>
        <section className="dz-box"><div className="dz-h"><h2>Phân bố theo khu vực<span className="dz-i" title="Các phiên đang hoạt động theo khu vực đang mở"><Ic n="info" size={14} /></span></h2></div>
          <div className="dz-dev"><Donut parts={dist} total={active.length} /><div>{dist.map(d => <p key={d.k}><i style={{ background: d.color }} /><span>{d.k}</span><b>{active.length ? `${Math.round((d.v / active.length) * 100)}% (${d.v})` : "—"}</b></p>)}</div></div></section>
        <section className="dz-box"><div className="dz-h"><h2><Ic n="alert" size={16} className="bad" /> Cảnh báo trực tuyến ({alerts.length})</h2><button className="dz-more" onClick={() => go("actions")}>Xem tất cả →</button></div>
          {alerts.map(a => <button key={a.t} className={`lv-alert ${a.lvl}`} onClick={a.go}><Ic n="alert" size={20} /><span><b>{a.t}</b><small>{a.d}</small></span><time>{a.at ? hm(a.at) : ""}</time><Ic n="chevronR" size={14} /></button>)}
          {!alerts.length && <p className="dz-hl"><Ic n="check" size={16} className="ok" /><span>Không có phiên lỗi hay phiên mất tín hiệu.</span></p>}</section>
      </div>
    </div>
  );
}
