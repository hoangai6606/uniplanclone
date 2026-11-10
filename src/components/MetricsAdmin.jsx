// Admin → Chỉ số: 5 chỉ số đo theo nhóm, tính từ nhật ký sự kiện (không có nội dung bài).
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { groupMetrics, perGroup } from "../lib/metrics.js";
import { formatDateTime } from "../lib/date.js";

const DAY = 86400000;

const CARDS = [
  ["activation", "Tạo nhóm thành công", "Người mới có bắt đầu dùng được không?", "Nhóm tạo trong kỳ đã có thêm người tham gia và có ít nhất 1 việc được giao."],
  ["collaboration", "Nhóm có ≥ 2 người hoạt động", "Nhóm có cộng tác thật không?", "Trong các nhóm có hoạt động trong kỳ, bao nhiêu nhóm có từ 2 người trở lên mở nhóm hoặc thao tác."],
  ["delivery", "Nhiệm vụ được bàn giao", "Người dùng có dùng ONTA để hoàn thành việc không?", "Việc được giao trong kỳ đã có bài nộp (file hoặc link). Nộp nhiều lần vẫn tính 1."],
  ["retention", "Quay lại sau 7 ngày", "ONTA có đáng để dùng tiếp không?", "Nhóm có hoạt động 8–14 ngày trước và tuần này vẫn quay lại."]
];

function hoursText(h) {
  if (h == null) return null;
  if (h < 24) return `${Math.round(h)} giờ`;
  return `${(h / 24).toFixed(1).replace(".", ",")} ngày`;
}

export default function MetricsAdmin({ groups }) {
  const { backend } = useApp();
  const [days, setDays] = useState(30);
  const [events, setEvents] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError(""); setEvents(null);
    try {
      const since = new Date(Date.now() - Math.max(days, 14) * DAY).toISOString();
      setEvents(await backend.adminListEvents(since));
    } catch (e) { setError(e?.message || "Không tải được nhật ký sự kiện."); setEvents([]); }
  }, [backend, days]);
  useEffect(() => { load(); }, [load]);

  const m = useMemo(() => (events ? groupMetrics(events, Date.now(), days) : null), [events, days]);
  const rows = useMemo(() => (events ? perGroup(events, Date.now(), days) : []), [events, days]);
  const names = useMemo(() => Object.fromEntries((groups || []).filter(g => g.kind === "project").map(g => [g.id, g.name])), [groups]);

  return (
    <div className="mt-wrap">
      <div className="ad-tools">
        <div className="ad-seg">{[[7, "7 ngày"], [30, "30 ngày"], [90, "90 ngày"]].map(([d, t]) => <button key={d} className={days === d ? "on" : ""} onClick={() => setDays(d)}>{t}</button>)}</div>
        <button className="ad-btn ghost" onClick={load}>↻ Làm mới</button>
        <small className="mt-src">{events ? `${events.length} sự kiện` : "Đang tải…"}</small>
      </div>
      {error && <div className="ad-error">{error} <button className="ad-btn ghost" onClick={load}>Thử lại</button></div>}

      <div className="mt-cards">
        {CARDS.map(([k, title, ask, how]) => {
          const v = m?.[k];
          return (
            <div key={k} className="mt-card">
              <small>{title}</small>
              <b>{!m ? <span className="ad-skel" /> : v.value == null ? "—" : `${v.value}%`}</b>
              <span className="mt-frac">{m ? (v.den ? `${v.num}/${v.den} ${k === "delivery" ? "việc" : "nhóm"}` : "Chưa đủ dữ liệu") : ""}</span>
              <p className="mt-ask">{ask}</p>
              <p className="mt-how">{how}</p>
            </div>
          );
        })}
        <div className="mt-card">
          <small>Thời gian xử lý việc trễ</small>
          <b>{!m ? <span className="ad-skel" /> : hoursText(m.lateFix.hours) ?? "—"}</b>
          <span className="mt-frac">{m ? (m.lateFix.count ? `trung vị · ${m.lateFix.count} việc trễ` : "Chưa có việc trễ nào được xử lý") : ""}</span>
          <p className="mt-ask">Rescue có giúp giảm công quản lý không?</p>
          <p className="mt-how">Từ lúc hết hạn đến lần đầu nhóm trưởng xử lý (đổi hạn, đổi người, nhắc, bàn giao cứu bài, kế hoạch cứu). Càng thấp càng tốt.</p>
        </div>
      </div>

      <h3 className="mt-h">Theo từng nhóm</h3>
      <div className="ad-table-w">
        <table className="ad-table">
          <thead><tr><th>Nhóm</th><th>Người hoạt động 7 ngày</th><th>Việc giao trong kỳ</th><th>Đã bàn giao</th><th>Hoạt động gần nhất</th></tr></thead>
          <tbody>
            {!events && <tr><td colSpan={5}><span className="ad-skel wide" /></td></tr>}
            {rows.map(r => (
              <tr key={r.pid}>
                <td><b>{names[r.pid] || "(nhóm đã xoá)"}</b></td>
                <td>{r.activeWeek}{r.activeWeek < 2 && <span className="mt-flag"> · chưa cộng tác</span>}</td>
                <td>{r.assigned}</td>
                <td>{r.assigned ? `${r.handed} (${Math.round((r.handed / r.assigned) * 100)}%)` : "—"}</td>
                <td>{r.last ? formatDateTime(r.last) : "—"}</td>
              </tr>
            ))}
            {events && !rows.length && <tr><td colSpan={5} className="ad-empty">Chưa có sự kiện nào trong kỳ. Số liệu bắt đầu được ghi từ phiên bản này: khi các nhóm tạo nhóm, mời bạn, giao việc và nộp bài, chỉ số sẽ hiện ở đây.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="ad-foot-note">Đo theo nhóm, không theo tài khoản, vì nhóm là đơn vị dùng gói. Chỉ ghi loại hành động, mã nhóm, người làm và thời điểm. Không ghi nội dung bài, tên việc hay file. Chỉ admin xem được.</p>
    </div>
  );
}
