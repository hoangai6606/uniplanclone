// ONTA Admin V4.0 – giai đoạn 4: Trung tâm lỗi (5.2) và Triển khai & phiên bản (5.3).
import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { formatDateTime } from "../lib/date.js";
import { KIND_LABEL, STATUS, PRIORITY, errorKey } from "../lib/errorCenter.js";
import { APP_VERSION } from "../lib/tracker.js";
import { DEVICE } from "../lib/live.js";
import { INCIDENT_FLOW, INCIDENT_LABEL, normIncident, isConfirmed, isOpenIncident } from "../lib/adminV5.js";

const DAY = 86400000;
const PCLS = { P1: "bad", P2: "warn", P3: "info" };
const SCLS = { detected: "info", confirmed: "warn", assigned: "warn", investigating: "warn", fixing: "warn", verifying: "warn", closed: "ok", ignored: "info" };

/** Trạng thái xử lý: lưu trong adminConfig/errors; lỗi đã sửa mà xuất hiện lại sau thời điểm sửa → mở lại tự động. */
export function errorState(g, st) {
  const s = st?.[g.id] || {};
  const cur = normIncident(s.status);
  const reopened = cur === "closed" && s.at && g.last > s.at;
  return { status: reopened ? "detected" : cur, reopened, priority: s.priority || g.auto, owner: s.owner || "", note: s.note || "", evidence: s.evidence || "", verify: s.verify || "", fixedIn: s.fixedIn || "", at: s.at, by: s.by, steps: s.steps || {} };
}

export function ErrorCenter({ groups, states, onSave, canEdit, journey }) {
  const { user } = useApp();
  const [f, setF] = useState({ status: "onta", kind: "", pr: "" });
  const [sel, setSel] = useState(null);
  const rows = groups.map(g => ({ g, s: errorState(g, states) })).filter(({ g, s }) => (f.status === "onta" ? !g.external && !g.userErr && isOpenIncident(s.status) : f.status === "external" ? g.external : f.status === "all" || (f.status === "open" ? isOpenIncident(s.status) : f.status === "suspect" ? s.status === "detected" : f.status === "confirmed" ? isConfirmed(s.status) && isOpenIncident(s.status) : s.status === f.status)) && (!f.kind || g.kind === f.kind) && (!f.pr || s.priority === f.pr));
  const cur = sel && groups.find(g => g.id === sel);
  const cs = cur && errorState(cur, states);
  const save = patch => onSave(cur.id, { ...(states?.[cur.id] || {}), ...patch, by: user.email, at: new Date().toISOString() });
  const days = useMemo(() => {
    if (!cur) return [];
    const now = Date.now();
    return [...Array(7)].map((_, i) => { const to = now - (6 - i) * DAY, from = to - DAY; const d = new Date(to); return { day: `${d.getDate()}/${d.getMonth() + 1}`, n: journey.filter(e => e.e === cur.kind && Date.parse(e.at) >= from && Date.parse(e.at) < to && errorKey(e) === cur.key).length }; });
  }, [cur, journey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sự cố thật của ONTA: bỏ lỗi do trình duyệt trong app chèn mã và lỗi do người dùng nhập sai (sai mật khẩu…)
  const open = groups.filter(g => !g.external && !g.userErr && isOpenIncident(errorState(g, states).status));
  const noise = groups.filter(g => (g.external || g.userErr) && isOpenIncident(errorState(g, states).status)).length;
  const suspect = open.filter(g => errorState(g, states).status === "detected");
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>Trung tâm lỗi & sự cố</h1><p>Lỗi người dùng gặp, gom theo mã ổn định. Quy trình: {INCIDENT_FLOW.map(x => x[1]).join(" → ")}. “Phát hiện” là cảnh báo nghi ngờ – chỉ thành lỗi thật khi Admin Xác nhận.</p></div></div>
      <div className="v4-stats">
        <div className="v4-stat"><small>Sự cố đang mở</small><b>{open.length}</b><span>{open.length - suspect.length} lỗi đã xác nhận · {suspect.length} cảnh báo nghi ngờ{noise ? ` · không tính ${noise} mục ngoài ONTA / do người dùng nhập sai` : ""}</span></div>
        <div className="v4-stat warn"><small>P1 đang mở</small><b>{open.filter(g => errorState(g, states).priority === "P1").length}</b><span>≥ 5 phiên bị ảnh hưởng trong 24 giờ</span></div>
        <div className="v4-stat"><small>Phiên bị ảnh hưởng (24 giờ)</small><b>{new Set(journey.filter(e => /error/.test(e.e) && Date.parse(e.at) > Date.now() - DAY).map(e => e.sid)).size}</b><span>Lỗi giao diện + lưu dữ liệu</span></div>
      </div>
      <div className="v4-filters" style={{ marginTop: 12 }}>
        <select value={f.status} onChange={e => setF({ ...f, status: e.target.value })}><option value="open">Đang mở</option><option value="confirmed">Lỗi đã xác nhận (đang mở)</option><option value="suspect">Cảnh báo nghi ngờ</option><option value="onta">Chỉ lỗi của ONTA (đang mở)</option><option value="external">Ngoài ONTA (Zalo, Facebook…)</option><option value="all">Mọi trạng thái</option>{Object.entries(INCIDENT_LABEL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <select value={f.kind} onChange={e => setF({ ...f, kind: e.target.value })}><option value="">Mọi loại lỗi</option>{Object.entries(KIND_LABEL).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
        <select value={f.pr} onChange={e => setF({ ...f, pr: e.target.value })}><option value="">Mọi mức ưu tiên</option>{Object.entries(PRIORITY).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
      </div>
      <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Mã lỗi</th><th>Lỗi</th><th>Ưu tiên</th><th>Trạng thái</th><th>Phiên (24 giờ / tổng)</th><th>Số lần</th><th>Phiên bản</th><th>Lần đầu / cuối</th><th>Phụ trách</th></tr></thead>
        <tbody>
          {rows.map(({ g, s }) => (
            <tr key={g.id} className="cc-click" onClick={() => setSel(g.id)}>
              <td><code>{g.id}</code></td>
              <td><b>{g.message.slice(0, 90)}</b><small className="cc-sub">{KIND_LABEL[g.kind]}{g.where ? ` · ${g.where.replace(/^ext:/, "")}` : ""}{g.userErr ? " · do người dùng nhập sai" : ""}</small>{g.external && <small className="cc-sev info" title="Mã do trình duyệt trong ứng dụng (Zalo, Facebook…) tự chèn vào trang rồi bị lỗi. Mã ONTA không gọi hàm này; trang ONTA vẫn chạy.">Ngoài ONTA – trình duyệt trong app</small>}</td>
              <td><span className={`cc-sev ${PCLS[s.priority]}`}>{s.priority}</span></td>
              <td><span className={`cc-sev ${SCLS[s.status]}`}>{INCIDENT_LABEL[s.status]}{s.reopened ? " (tái phát)" : ""}</span><small className="cc-sub">{s.status === "detected" ? "Cảnh báo nghi ngờ" : s.status === "ignored" ? "" : "Lỗi đã xác nhận"}</small></td>
              <td>{g.sessions24} / {g.sessions}</td><td>{g.count}</td>
              <td>{g.firstVersion ? (g.firstVersion === g.lastVersion ? g.firstVersion : `${g.firstVersion} → ${g.lastVersion}`) : "chưa gắn"}</td>
              <td><small>{formatDateTime(g.first)}<br />{formatDateTime(g.last)}</small></td>
              <td>{s.owner || "—"}</td>
            </tr>
          ))}
          {!rows.length && <tr><td colSpan={9} className="ad-empty">{groups.length ? "Không có lỗi khớp bộ lọc." : "Chưa ghi nhận lỗi nào trong 180 ngày."}</td></tr>}
        </tbody></table></div>
      <p className="v4-foot">Mã lỗi giữ nguyên qua các lần build (bỏ phần hash của tên tệp, bỏ số động). Ưu tiên tự động: P1 khi ≥ 5 phiên bị ảnh hưởng trong 24 giờ, P2 khi ≥ 2 phiên trong 24 giờ hoặc ≥ 5 phiên tổng; lỗi do người dùng nhập sai (sai mật khẩu…) luôn P3. Lỗi “Đã sửa” mà xuất hiện lại sau thời điểm đánh dấu sẽ tự mở lại.</p>
      {cur && (
        <div className="cc-drawer-bg" onClick={() => setSel(null)}>
          <aside className="cc-drawer" onClick={e => e.stopPropagation()}>
            <div className="cc-drawer-h"><div><h2><code>{cur.id}</code></h2><small>{KIND_LABEL[cur.kind]}</small></div><button className="ad-btn ghost" onClick={() => setSel(null)}>Đóng</button></div>
            <p className="v4-errmsg">{cur.message}</p>
            <div className="cc-360">
              <p className="cc-row"><span>Vị trí</span><b><code>{cur.where || "—"}</code></b></p>
              <p className="cc-row"><span>Mã truy vết (phiên gần nhất)</span><b><code>{cur.sample.sid}</code> · {cur.sample.path || "—"} · {DEVICE[cur.sample.dev] || cur.sample.dev || "—"}</b></p>
              <p className="cc-row"><span>Lần đầu / lần cuối</span><b>{formatDateTime(cur.first)} → {formatDateTime(cur.last)}</b></p>
              <p className="cc-row"><span>Số lần · phiên · người dùng</span><b>{cur.count} · {cur.sessions} · {cur.users}</b></p>
              <p className="cc-row"><span>Theo phiên bản</span><b>{Object.entries(cur.versions).map(([v, n]) => `${v}: ${n}`).join(" · ")}</b></p>
            </div>
            <h4>7 ngày gần nhất</h4>
            <div className="v4-spark">{days.map(d => <span key={d.day} title={`${d.day}: ${d.n}`}><i style={{ height: `${Math.min(100, d.n * 12)}%` }} /><small>{d.day}</small></span>)}</div>
            <h4>Quy trình xử lý sự cố</h4>
            <ol className="v5-flow">{INCIDENT_FLOW.map(([k, t], i) => { const idx = INCIDENT_FLOW.findIndex(x => x[0] === cs.status); return <li key={k} className={i < idx ? "done" : i === idx ? "on" : ""}><button disabled={!canEdit || (k === "closed" && !cs.verify.trim())} title={k === "closed" && !cs.verify.trim() ? "Ghi kết quả kiểm tra trước khi đóng" : ""} onClick={() => save({ status: k, steps: { ...cs.steps, [k]: { by: user.email, at: new Date().toISOString() } }, ...(k === "assigned" && !cs.owner ? { owner: user.email } : {}), fixedIn: k === "closed" ? APP_VERSION : cs.fixedIn })}>{t}</button>{cs.steps[k] && <small>{cs.steps[k].by}<br />{formatDateTime(cs.steps[k].at)}</small>}</li>; })}</ol>
            <div className="v4-alert-tools">
              <button className="ad-btn ghost" disabled={!canEdit} onClick={() => save({ status: "ignored" })}>Không phải lỗi (bỏ qua)</button>
              <select disabled={!canEdit} value={cs.priority} onChange={e => save({ priority: e.target.value })}>{Object.entries(PRIORITY).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              <button className="ad-btn ghost" disabled={!canEdit} onClick={() => save({ owner: user.email })}>{cs.owner ? `Phụ trách: ${cs.owner}` : "Tôi phụ trách"}</button>
            </div>
            <p className="cc-row"><span>Mức nghiêm trọng · nguồn</span><b>{cs.priority} · {KIND_LABEL[cur.kind]}</b></p>
            <p className="cc-row"><span>Đối tượng bị ảnh hưởng</span><b>{cur.users} người dùng · {cur.sessions} phiên</b></p>
            <label className="cms-f"><span>Bằng chứng (log, ảnh chụp, ticket liên quan)</span><textarea className="cc-input" rows={2} disabled={!canEdit} defaultValue={cs.evidence} key={`e${cur.id}`} onBlur={e => { if (e.target.value !== cs.evidence) save({ evidence: e.target.value.slice(0, 1000) }); }} /></label>
            <label className="cms-f"><span>Phương án xử lý / nguyên nhân</span><textarea className="cc-input" rows={2} disabled={!canEdit} defaultValue={cs.note} key={`n${cur.id}`} onBlur={e => { if (e.target.value !== cs.note) save({ note: e.target.value.slice(0, 1000) }); }} /></label>
            <label className="cms-f"><span>Kết quả xác minh (bắt buộc trước khi Đóng)</span><textarea className="cc-input" rows={2} disabled={!canEdit} defaultValue={cs.verify} key={`v${cur.id}`} placeholder="VD: đã thử lại trên bản mới, không còn lỗi trong 24 giờ" onBlur={e => { if (e.target.value !== cs.verify) save({ verify: e.target.value.slice(0, 1000) }); }} /></label>
            {cs.fixedIn && cs.status === "closed" && <p className="cc-note">Đóng ở phiên bản {cs.fixedIn}.</p>}{cs.reopened && <p className="cc-err">Lỗi đã xuất hiện lại sau khi đóng – tự mở lại (lỗi tái diễn).</p>}
            {cs.at && <p className="cc-note">Cập nhật bởi {cs.by} lúc {formatDateTime(cs.at)}.</p>}
            {!canEdit && <p className="cc-note">Chỉ Super Admin / Operations cập nhật trạng thái lỗi.</p>}
          </aside>
        </div>
      )}
    </div>
  );
}

export function ReleasesSection({ stats }) {
  const { versions, latest, prev, diff } = stats;
  const list = (title, arr, note) => (
    <section className="cc-card"><h3>{title} ({arr.length})</h3>{note && <p className="cc-note">{note}</p>}
      {arr.slice(0, 15).map(g => <p key={g.id} className="cc-row"><span><code>{g.id}</code> {g.message.slice(0, 80)}</span><b>{prev ? `${g.versions[prev.v] || 0} → ${g.versions[latest.v] || 0}` : ""}</b></p>)}
      {!arr.length && <p className="cc-ok">Không có.</p>}
    </section>
  );
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>Triển khai & phiên bản</h1><p>Mỗi lần build có mã phiên bản (thời điểm build, giờ Việt Nam). Bản đang chạy trên trình duyệt này: <code>{APP_VERSION}</code>.</p></div></div>
      <section className="cc-card"><h3>Các phiên bản người dùng đã chạy</h3>
        <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Phiên bản</th><th>Thấy lần đầu</th><th>Gần nhất</th><th>Phiên</th><th>Phiên gặp lỗi</th><th>Tỷ lệ phiên lỗi</th></tr></thead>
          <tbody>{versions.map(v => <tr key={v.v}><td><code>{v.v}</code>{v === latest ? <small className="cc-sub">mới nhất</small> : null}</td><td>{formatDateTime(v.first)}</td><td>{formatDateTime(v.last)}</td><td>{v.sessions}</td><td>{v.errSessions}</td><td>{v.rate == null ? "—" : `${String(v.rate).replace(".", ",")}%`}</td></tr>)}
            {!versions.length && <tr><td colSpan={6} className="ad-empty">Chưa có sự kiện mang mã phiên bản – mã phiên bản bắt đầu ghi từ bản cập nhật này.</td></tr>}</tbody></table></div>
        <p className="v4-foot">Tỷ lệ phiên lỗi = phiên gặp lỗi giao diện / lưu dữ liệu ÷ số phiên chạy bản đó (không tính đăng nhập sai). Trạng thái deploy trên Vercel chưa kết nối API – phiên bản được nhận biết từ chính trình duyệt người dùng.</p>
      </section>
      {latest && prev ? (
        <>
          <h2 className="cc-h2">So sánh {prev.v} → {latest.v}</h2>
          <div className="cc-grid2">
            {list("Lỗi mới xuất hiện sau triển khai", diff.added)}
            {list("Lỗi tăng (theo số phiên)", diff.increased, "Số lần trên mỗi phiên tăng hơn 1,5 lần.")}
            {list("Lỗi giảm", diff.decreased)}
            {list("Chưa thấy lại ở bản mới", diff.gone, "Cần thêm thời gian và số phiên để kết luận đã hết.")}
          </div>
        </>
      ) : <p className="cc-note">Cần ít nhất 2 phiên bản có người dùng để so sánh trước / sau triển khai.</p>}
    </div>
  );
}
