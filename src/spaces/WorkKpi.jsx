// ONTA Work → Báo cáo → Chỉ số vận hành (đặc tả X.1). Mỗi KPI: giá trị, số mẫu, định nghĩa, công thức, nguồn, kỳ đo,
// và danh sách bản ghi gốc (bấm để mở việc). Không đủ dữ liệu thì ghi rõ, không hiện số đoán.
import { useMemo, useState } from "react";
import { workKpis } from "../lib/workKpi.js";
import { fmtHours } from "../lib/workReport.js";
import { PREFIX } from "./WorkTools.jsx";
import { shortDate } from "./shared.jsx";

const show = k => (k.value == null ? "—" : k.unit === "pct" ? `${k.value}%` : fmtHours(k.value));
const tone = k => (k.value == null || k.unit !== "pct" ? "" : (k.lowerBetter ? k.value <= 20 : k.value >= 80) ? "ok" : (k.lowerBetter ? k.value <= 40 : k.value >= 60) ? "warn" : "bad");

export default function KpiPanel({ w, range, label, onOpen, done = 0 }) {
  const kpis = useMemo(() => workKpis(w.items, range), [w.items, range[0], range[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState("");
  const cur = kpis.find(k => k.id === open);
  const refName = r => (r.ref?.kind === "issue" ? `${PREFIX}-${r.ref.seq} ${r.ref.title}` : r.ref?.title || "Bản ghi");
  return (
    <section className="wx-card wk">
      <div className="wk-h"><h2>Chỉ số vận hành</h2><span className="wx-mute"><b>{done}</b> việc hoàn thành · kỳ đo: {label} ({shortDate(range[0])} – {shortDate(range[1])}) · bấm vào chỉ số để xem định nghĩa và dữ liệu gốc</span></div>
      <div className="wk-grid">
        {kpis.map(k => (
          <button key={k.id} className={`wk-kpi ${tone(k)} ${open === k.id ? "on" : ""}`} onClick={() => setOpen(open === k.id ? "" : k.id)} aria-expanded={open === k.id}>
            <small>{k.label}</small><b>{show(k)}</b><span>{k.n ? `${k.n} mẫu` : "Chưa đủ dữ liệu"}</span>
          </button>
        ))}
      </div>
      {cur && (
        <div className="wk-detail">
          <dl>
            <dt>Định nghĩa</dt><dd>{cur.def}</dd>
            <dt>Công thức</dt><dd>{cur.formula}{cur.unit === "hours" && cur.id !== "blocked" ? " – dùng trung vị để một việc bất thường không kéo lệch số." : ""}</dd>
            <dt>Nguồn dữ liệu</dt><dd>{cur.source} · {cur.n} mẫu</dd>
          </dl>
          {cur.rows.length ? (
            <ul className="wk-rows">{cur.rows.slice(0, 30).map((r, i) => (
              <li key={i}><button onClick={() => r.ref?.kind === "issue" && onOpen(r.ref)} disabled={r.ref?.kind !== "issue"}>{refName(r)}</button>
                <span>{r.hours != null ? fmtHours(r.hours) : r.ok ? "Đạt" : "Không đạt"} · {r.note}</span></li>
            ))}{cur.rows.length > 30 && <li className="wx-mute">… và {cur.rows.length - 30} bản ghi khác</li>}</ul>
          ) : <p className="wx-mute">Chưa có bản ghi nào trong kỳ này – chỉ số sẽ có khi đội bắt đầu {cur.id === "acceptance" ? "gửi và xử lý yêu cầu" : cur.id === "blocked" ? "báo vướng mắc" : "nộp bàn giao và duyệt"}.</p>}
        </div>
      )}
    </section>
  );
}
