// ONTA Admin – Lịch sử DAU / WAU / MAU + giữ chân D1 thật.
// DAU tính theo NGÀY LỊCH giờ Việt Nam (00:00–23:59), dựng lại từ lịch sử sự kiện đã lưu → chọn ngày bất kỳ để xem lại.
// D1 = trong những người BẮT ĐẦU vào ngày X, bao nhiêu người có thao tác thật vào ngày X+1 (không lấy DAU hai ngày chia nhau).
import { useMemo, useState } from "react";
import { todayStr, toDateStr, addDays } from "../lib/date.js";
import { Chart } from "./AdminCenter.jsx";
import { activityByDay, dauWauMauOn, activityHistory, d1Cohorts } from "../lib/adminInsights.js";

const fmtD = d => d.split("-").reverse().slice(0, 2).join("/");

export function ActivityHistory({ users = [], journey = [], biz = [], go, masked, showD1 = true, showHistory = true }) {
  const today = todayStr();
  const firstDay = useMemo(() => {
    const ts = [...journey.map(e => e.at), ...biz.map(e => e.occurredAt)].filter(Boolean).sort()[0];
    return ts ? toDateStr(new Date(ts)) : today;
  }, [journey, biz]); // eslint-disable-line react-hooks/exhaustive-deps
  const [day, setDay] = useState(today);
  const [range, setRange] = useState(30);
  const [basis, setBasis] = useState("first_active");
  const [open, setOpen] = useState(null);
  const byDay = useMemo(() => activityByDay(journey, biz), [journey, biz]);
  const cur = dauWauMauOn(byDay, day), prev = dauWauMauOn(byDay, addDays(day, -1));
  const hist = useMemo(() => activityHistory(journey, biz, { to: today, days: range }), [journey, biz, range]); // eslint-disable-line react-hooks/exhaustive-deps
  const d1 = useMemo(() => d1Cohorts({ journey, biz, users, basis, today, days: 60 }), [journey, biz, users, basis]); // eslint-disable-line react-hooks/exhaustive-deps
  const nameOf = uid => { const u = users.find(x => x.id === uid); return masked || !u ? `User #${uid.slice(0, 5)}` : u.name || u.email; };
  const delta = (a, b) => (a === b
    ? <em className="na">= so với {fmtD(addDays(day, -1))}</em>
    : <em className={a > b ? "good" : "bad"}>{a > b ? "▲ +" : "▼ "}{a - b} so với {fmtD(addDays(day, -1))}</em>);
  const People = ({ ids, back }) => (
    <div className="ah-people">
      {ids.map(u => <button key={u} className={back ? (back.includes(u) ? "ok" : "no") : ""} onClick={() => go("users", { u })}>{nameOf(u)}{back ? (back.includes(u) ? " ✓" : " ✗") : ""}</button>)}
      {!ids.length && <span className="v4-na">Không có ai</span>}
    </div>
  );
  const Box = ({ id, label, value }) => (
    <button className={`v4-stat btn ${open === id ? "on" : ""}`} onClick={() => setOpen(open === id ? null : id)}><small>{label}</small><b>{value}</b>{delta(cur[id], prev[id])}</button>
  );
  return (
    <>
      {showHistory && (
        <section className="cc-card ah">
          <div className="v4-sec-h"><h3>DAU / WAU / MAU – xem lại ngày bất kỳ</h3>
            <div className="ah-pick">
              <button className="ad-btn ghost sm" onClick={() => setDay(addDays(day, -1))} disabled={day <= firstDay} aria-label="Ngày trước">‹</button>
              <input type="date" value={day} min={firstDay} max={today} onChange={e => e.target.value && setDay(e.target.value)} aria-label="Chọn ngày" />
              <button className="ad-btn ghost sm" onClick={() => setDay(addDays(day, 1))} disabled={day >= today} aria-label="Ngày sau">›</button>
              <button className="ad-btn ghost sm" onClick={() => setDay(today)}>Hôm nay</button>
            </div>
          </div>
          <div className="v4-stats">
            <Box id="dau" label={`DAU ngày ${fmtD(day)}${day === today ? " (tới hiện tại)" : ""}`} value={cur.dau} />
            <Box id="wau" label={`WAU (7 ngày tới ${fmtD(day)})`} value={cur.wau} />
            <Box id="mau" label={`MAU (30 ngày tới ${fmtD(day)})`} value={cur.mau} />
          </div>
          {open && ["dau", "wau", "mau"].includes(open) && <><p className="cc-note">Những người tạo nên con số {open.toUpperCase()} ngày {fmtD(day)} – bấm để mở hồ sơ:</p><People ids={cur[`${open}Ids`]} /></>}
          <p className="v4-foot">Ngày tính theo giờ Việt Nam, 00:00–23:59. DAU = số người có thao tác thật trong ngày (bấm, tạo / vào nhóm, giao việc, bàn giao, duyệt…) – chỉ mở trang hay được người khác giao việc thì không tính. Dữ liệu có từ ngày {fmtD(firstDay)}/{firstDay.slice(0, 4)}; trước đó ONTA chưa ghi nhận.</p>
          <div className="v4-sec-h"><h3>Lịch sử theo ngày</h3>
            <div className="ad-seg">{[[14, "14 ngày"], [30, "30 ngày"], [60, "60 ngày"]].map(([n, t]) => <button key={n} className={range === n ? "on" : ""} onClick={() => setRange(n)}>{t}</button>)}</div>
          </div>
          {hist.some(h => h.mau)
            ? <Chart data={hist.map(h => ({ day: fmtD(h.day), dau: h.dau, wau: h.wau, mau: h.mau }))} keys={[{ key: "dau", label: "DAU", color: "#0f9488" }, { key: "wau", label: "WAU", color: "#3b82f6" }, { key: "mau", label: "MAU", color: "#a78bfa" }]} height={170} />
            : <p className="cc-nodata">Chưa có hoạt động trong khoảng này.</p>}
          <details open><summary>Bảng số từng ngày (bấm một ngày để xem những người đó)</summary>
            <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Ngày</th><th>DAU</th><th>WAU</th><th>MAU</th><th /></tr></thead>
              <tbody>{[...hist].reverse().map(h => (
                <tr key={h.day} className={`cc-click ${h.day === day ? "on" : ""}`} onClick={() => { setDay(h.day); setOpen("dau"); }}>
                  <td>{fmtD(h.day)}{h.day === today ? " (hôm nay)" : ""}</td><td>{h.dau}</td><td>{h.wau}</td><td>{h.mau}</td><td><small className="cc-sub">xem người →</small></td>
                </tr>
              ))}</tbody></table></div>
          </details>
        </section>
      )}
      {showD1 && (
        <section className="cc-card ah">
          <div className="v4-sec-h"><h3>Giữ chân D1 – quay lại sau 1 ngày (theo từng ngày bắt đầu)</h3>
            <div className="ad-seg">
              <button className={basis === "first_active" ? "on" : ""} onClick={() => setBasis("first_active")}>Theo ngày thao tác đầu tiên</button>
              <button className={basis === "signup" ? "on" : ""} onClick={() => setBasis("signup")}>Theo ngày đăng ký</button>
            </div>
          </div>
          <div className="v4-stats">
            <div className="v4-stat"><small>D1 chung (các ngày đã đo xong)</small><b>{d1.total.rate == null ? "Chưa đủ dữ liệu" : `${String(d1.total.rate).replace(".", ",")}%`}</b><span>{d1.total.back}/{d1.total.n} người quay lại · {d1.total.cohorts} ngày bắt đầu</span></div>
          </div>
          <div className="ad-table-w"><table className="ad-table"><thead><tr><th>{basis === "signup" ? "Ngày đăng ký" : "Ngày thao tác đầu tiên"}</th><th>Số người</th><th>Quay lại D1</th><th>Tỷ lệ D1</th><th /></tr></thead>
            <tbody>{d1.rows.map(r => [
              <tr key={r.day} className="cc-click" onClick={() => setOpen(open === r.day ? null : r.day)}>
                <td>{fmtD(r.day)}</td><td>{r.n}</td><td>{r.state === "future" ? "—" : r.back}</td>
                <td>{r.state === "done" ? `${String(r.rate).replace(".", ",")}%` : r.state === "measuring" ? <span className="v4-na">Đang đo – ngày {fmtD(addDays(r.day, 1))} chưa hết ({r.back} người đã quay lại)</span> : <span className="v4-na">Chưa tới ngày đo</span>}</td>
                <td><small className="cc-sub">{open === r.day ? "ẩn" : "xem ai"} →</small></td>
              </tr>,
              open === r.day && <tr key={`${r.day}-p`}><td colSpan={5}><People ids={r.ids} back={r.backIds} /></td></tr>
            ])}{!d1.rows.length && <tr><td colSpan={5} className="ad-empty">Chưa có người dùng bắt đầu trong 60 ngày qua.</td></tr>}</tbody></table></div>
          <p className="v4-foot">D1 của ngày X = trong những người bắt đầu ngày X, bao nhiêu % có thao tác thật vào ngày X+1 (giờ Việt Nam). Không tính bằng cách lấy DAU hai ngày chia nhau, vì người hoạt động hôm sau chưa chắc là người của hôm trước. Ngày X+1 chưa kết thúc → “đang đo”, chưa đưa vào D1 chung. ✓ = đã quay lại, ✗ = chưa quay lại.</p>
        </section>
      )}
    </>
  );
}
