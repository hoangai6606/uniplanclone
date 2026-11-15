// ONTA Work → Báo cáo: phục vụ ra quyết định. Mỗi khối trả lời một câu hỏi, số liệu lấy từ việc thật của workspace.
import { useMemo, useState } from "react";
import { Face, todayISO, addDaysISO, shortDate } from "./shared.jsx";
import { Ic } from "./WorkHome.jsx";
import { loadSummary, PREFIX } from "./WorkTools.jsx";
import { weeklyTrend, projectReport, overdueReport, approvalReport, qualityReport, processReport, fmtHours } from "../lib/workReport.js";
import { downloadFile } from "../lib/utils.js";

const RANGES = { 7: "7 ngày qua", 30: "30 ngày qua", 90: "90 ngày qua" };
const STATE = { risk: ["risk", "Có rủi ro"], ok: ["ok", "Đúng kế hoạch"], done: ["ok", "Hoàn thành"], empty: ["idle", "Chưa có việc"] };

function Block({ icon, title, ask, children, tone = "teal" }) {
  return (
    <section className="wx-card wr-block">
      <div className="wx-card-h"><i className={tone}><Ic n={icon} size={22} /></i><h2>{title}</h2></div>
      <p className="wr-ask">{ask}</p>
      {children}
    </section>
  );
}

export default function WorkReports({ w, onOpen }) {
  const today = todayISO();
  const [days, setDays] = useState(30);
  const range = [addDaysISO(today, -(days - 1)), today];
  const items = w.items;
  const name = id => w.members.find(m => m.id === id)?.name || "Chưa giao";
  const trend = useMemo(() => weeklyTrend(items, today), [items, today]);
  const projects = useMemo(() => projectReport(items, today), [items, today]);
  const late = useMemo(() => overdueReport(items, today), [items, today]);
  const appr = useMemo(() => approvalReport(items, range), [items, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const qual = useMemo(() => qualityReport(items, range), [items, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const proc = useMemo(() => processReport(items, range), [items, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useMemo(() => loadSummary(w), [w]);
  const issues = items.filter(i => i.kind === "issue");
  const doneIn = issues.filter(i => i.status === "done" && i.doneAt >= range[0] && i.doneAt <= range[1]);
  const withDue = doneIn.filter(i => i.due);
  const onTime = withDue.length ? Math.round((withDue.filter(i => i.doneAt <= i.due).length / withDue.length) * 100) : null;
  const maxDone = Math.max(1, ...trend.map(t => t.done));
  const maxLoad = Math.max(8, ...load.rows.map(r => r.load));
  const maxStep = Math.max(1, ...proc.steps.map(s => s.hours || 0));

  const exportCsv = () => {
    const esc = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const proj = id => items.find(p => p.id === id)?.name || "";
    const rows = [["Mã", "Tên việc", "Dự án", "Phụ trách", "Trạng thái", "Ưu tiên", "Hạn", "Hoàn thành ngày", "Đúng hạn", "Số lần bị trả lại", "Bị chặn", "Nguyên nhân chặn"]]
      .concat(issues.map(i => [`${PREFIX}-${i.seq}`, i.title, proj(i.projectId), name(i.assigneeId), i.status, i.priority, i.due || "", i.doneAt || "", i.status === "done" && i.due ? (i.doneAt <= i.due ? "Có" : "Không") : "", i.reworkCount || 0, i.blocked ? "Có" : "", i.blockedReason || ""]));
    downloadFile(`bao-cao-${w.ws.name}-${today}.csv`, "﻿" + rows.map(r => r.map(esc).join(",")).join("\n"), "text/csv;charset=utf-8");
  };

  if (!issues.length) {
    return (
      <div className="wx-page">
        <div className="wx-head"><i className="wx-head-ic"><Ic n="bars" size={26} /></i><div><h1>Báo cáo</h1><p>Báo cáo phục vụ ra quyết định, không chỉ tạo biểu đồ đẹp.</p></div></div>
        <section className="wx-card wx-soon"><h2>Chưa có số liệu</h2><p className="wx-mute">Báo cáo được tính từ công việc thật của workspace: tiến độ dự án, việc quá hạn, phê duyệt, khối lượng, chất lượng bàn giao và thời gian từng bước. Hãy tạo việc và giao cho thành viên – báo cáo sẽ tự có.</p></section>
      </div>
    );
  }

  return (
    <div className="wx-page wr">
      <div className="wx-head">
        <div><h1>Báo cáo</h1><p>Mỗi khối trả lời một câu hỏi quản lý. Số liệu tính từ công việc thật của workspace.</p></div>
        <div className="wx-filters">
          <label className="wx-filter"><Ic n="calendar" size={19} /><select value={days} onChange={e => setDays(Number(e.target.value))} aria-label="Khoảng thời gian">{Object.entries(RANGES).map(([d, t]) => <option key={d} value={d}>{t}</option>)}</select><Ic n="down" size={18} /></label>
          <button className="wx-btn line" onClick={exportCsv}>Xuất Excel (CSV)</button>
        </div>
      </div>

      <div className="wr-kpis">
        <div className="wr-kpi"><small>Việc hoàn thành</small><b>{doneIn.length}</b><span>{RANGES[days]}</span></div>
        <div className="wr-kpi"><small>Tỷ lệ đúng hạn</small><b>{onTime == null ? "—" : `${onTime}%`}</b><span>{withDue.length} việc có hạn</span></div>
        <div className="wr-kpi"><small>Duyệt đạt ngay lần đầu</small><b>{qual.firstPass == null ? "—" : `${qual.firstPass}%`}</b><span>{qual.reworked} việc phải sửa</span></div>
        <div className="wr-kpi"><small>Thời gian duyệt (trung vị)</small><b>{fmtHours(appr.medianHours)}</b><span>{appr.sample ? `từ ${appr.sample} việc` : "chưa có việc được duyệt"}</span></div>
      </div>

      <section className="wx-card wr-trend">
        <div className="wx-card-h"><i className="teal"><Ic n="bars" size={22} /></i><h2>Xu hướng 8 tuần</h2></div>
        <div className="wr-bars">
          {trend.map(t => (
            <div key={t.a} className="wr-bar" title={`${shortDate(t.a)}–${shortDate(t.b)}: ${t.done} việc xong${t.onTime != null ? `, ${t.onTime}% đúng hạn` : ""}`}>
              <em>{t.done || ""}</em>
              <i style={{ height: `${(t.done / maxDone) * 100}%` }} />
              <small>{shortDate(t.a)}</small>
              <span className={t.onTime == null ? "" : t.onTime >= 80 ? "ok" : "bad"}>{t.onTime == null ? "—" : `${t.onTime}%`}</span>
            </div>
          ))}
        </div>
        <p className="wr-ask">Cột: số việc hoàn thành mỗi tuần · Dòng dưới: % đúng hạn (xanh ≥ 80%).</p>
      </section>

      <div className="wr-grid">
        <Block icon="folder" title="Tiến độ dự án" ask="Dự án có đi đúng kế hoạch không?">
          {projects.length ? <table className="wr-t"><thead><tr><th>Dự án</th><th>Xong</th><th>Quá hạn</th><th>Trạng thái</th></tr></thead><tbody>
            {projects.map(r => <tr key={r.p.id}><td><b>{r.p.name}</b>{r.p.due && <small>Hạn dự án {shortDate(r.p.due)}{r.behind ? " · có việc vượt hạn" : ""}</small>}</td><td>{r.done}/{r.total} <small>({r.pct}%)</small></td><td className={r.late ? "bad" : ""}>{r.late}{r.blocked ? <small> · {r.blocked} bị chặn</small> : null}</td><td><span className={`wx-st ${STATE[r.state][0]}`}><i />{STATE[r.state][1]}</span></td></tr>)}
          </tbody></table> : <p className="wx-empty">Chưa có dự án.</p>}
        </Block>

        <Block icon="clock" tone="red" title={`Việc quá hạn (${late.late.length})`} ask="Đang chậm ở đâu, nguyên nhân gì?">
          {late.late.length ? <>
            <div className="wr-two">
              <div><h3>Theo người</h3>{late.byPerson.map(([id, n]) => <p key={id} className="wr-row"><span>{name(id)}</span><b>{n}</b></p>)}</div>
              <div><h3>Theo nguyên nhân</h3>{late.byReason.map(([k, n]) => <p key={k} className="wr-row"><span>{k}</span><b>{n}</b></p>)}</div>
            </div>
            <div className="wr-list">{late.late.slice(0, 4).map(i => <button key={i.id} onClick={() => onOpen(i)}><span className="wx-key">{PREFIX}-{i.seq}</span><span>{i.title}</span><small>hạn {shortDate(i.due)}</small></button>)}</div>
          </> : <p className="wx-empty">Không có việc quá hạn.</p>}
        </Block>

        <Block icon="approve" tone="orange" title={`Phê duyệt (${appr.waiting.length} đang chờ)`} ask="Việc nào đang chờ quyết định, chờ bao lâu?">
          {appr.waiting.length ? <div className="wr-list">{appr.waiting.slice(0, 6).map(({ i, hours }) => <button key={i.id} onClick={() => onOpen(i)}><span className="wx-key">{PREFIX}-{i.seq}</span><span>{i.title}<small> · {name(i.assigneeId)}</small></span><small className={hours > 48 ? "bad" : ""}>{hours == null ? "—" : `chờ ${fmtHours(hours)}`}</small></button>)}</div> : <p className="wx-empty">Không có việc chờ duyệt.</p>}
          <p className="wr-foot">Thời gian duyệt trung vị {RANGES[days].toLowerCase()}: <b>{fmtHours(appr.medianHours)}</b></p>
        </Block>

        <Block icon="people" title="Khối lượng" ask="Ai đang quá tải?">
          {load.rows.map(r => (
            <div key={r.m.id} className="wr-load">
              <Face id={r.m.id} name={r.m.name} size={28} />
              <span className="wr-load-n"><b>{r.m.name}</b><small>{r.mine.length} việc đang mở{r.late ? ` · ${r.late} quá hạn` : ""}</small></span>
              <span className="wr-load-bar"><i className={r.load > 8 ? "bad" : ""} style={{ width: `${(r.load / maxLoad) * 100}%` }} /></span>
            </div>
          ))}
          <p className="wr-foot">{load.overloaded.length ? <><b>{load.overloaded.map(r => r.m.name).join(", ")}</b> đang quá tải (điểm khối lượng &gt; 8, việc khẩn tính 3, cao 2, vừa 1, thấp 0,5).</> : "Không ai quá tải."}</p>
        </Block>

        <Block icon="checkc" title="Chất lượng bàn giao" ask="Bao nhiêu việc phải sửa và vì sao?">
          {qual.done ? <>
            <p className="wr-big"><b>{qual.firstPass}%</b> việc được duyệt ngay lần đầu <small>({qual.done - qual.reworked}/{qual.done})</small></p>
            {qual.list.length ? <div className="wr-list">{qual.list.slice(0, 5).map(i => <button key={i.id} onClick={() => onOpen(i)}><span className="wx-key">{PREFIX}-{i.seq}</span><span>{i.title}<small> · {name(i.assigneeId)}</small></span><small>trả lại {i.reworkCount} lần</small></button>)}</div> : null}
            <p className="wr-foot">Lý do sửa xem trong bình luận của từng việc. Việc bị chuyển từ “Chờ review” về “Cần làm / Đang làm” được tính là một lần trả lại.</p>
          </> : <p className="wx-empty">Chưa có việc hoàn thành trong kỳ.</p>}
        </Block>

        <Block icon="bolt" title="Hiệu quả quy trình" ask="Bước nào mất nhiều thời gian nhất?">
          {proc.steps.map(s => (
            <div key={s.label} className={`wr-step ${proc.slowest?.label === s.label ? "hot" : ""}`}>
              <span><b>{s.label}</b><small>{s.n ? `trung vị từ ${s.n} việc` : "chưa đủ dữ liệu"}</small></span>
              <span className="wr-load-bar"><i style={{ width: `${((s.hours || 0) / maxStep) * 100}%` }} /></span>
              <em>{fmtHours(s.hours)}</em>
            </div>
          ))}
          <p className="wr-foot">{proc.slowest ? <>Chậm nhất: <b>{proc.slowest.label.split(" (")[0]}</b>.</> : "Cần việc đi đủ các bước (bắt đầu → gửi duyệt → duyệt) để tính."} Chỉ tính việc hoàn thành trong kỳ.</p>
        </Block>
      </div>
    </div>
  );
}
