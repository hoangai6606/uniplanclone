// ONTA Work – Tổng quan điều hành (theo bản thảo): bộ lọc tuần / dự án / phòng ban, 4 chỉ số, Cần quyết định, Điểm nghẽn,
// Tiến độ dự án; cột phải: Hành động nhanh, Lịch hôm nay, Thông báo quan trọng. Chỉ dùng dữ liệu thật của workspace.
import { useMemo, useState } from "react";
import { Face, Sheet, daysFrom, shortDate, todayISO, addDaysISO } from "./shared.jsx";
import { PREFIX, withDoneAt } from "./WorkTools.jsx";

const P = {
  alert: "M12 3 2 20h20L12 3Zm0 6v5m0 3v.5",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2",
  approve: "M5 4h10l4 4v12H5V4Zm4 9 2 2 4-4",
  target: "M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 11a1 1 0 1 0 1 1M13 11l7-7M17 4h3v3",
  gavel: "M14 4l6 6M11 7l6 6M9 9l6 6-3 3-6-6 3-3ZM3 21l7-7",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7l1-8Z",
  image: "M4 5h16v14H4V5Zm0 11 5-5 4 4 3-3 4 4M15 9h.01",
  doc: "M7 3h7l5 5v13H7V3Zm7 0v5h5M10 13h6M10 17h6",
  userplus: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9c0-3 3-5 6-5s6 2 6 5M19 8v6m-3-3h6",
  code: "M8 8l-4 4 4 4m8-8 4 4-4 4",
  bars: "M5 20V12m5 8V6m5 14V10m5 10V4",
  calendar: "M4 6h16v14H4V6Zm0 4h16M8 3v4m8-4v4",
  layers: "M12 3 3 8l9 5 9-5-9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5",
  people: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6m2 9c0-2-1-4-3-5",
  plus: "M12 5v14M5 12h14",
  folder: "M3 6h6l2 2h10v11H3V6Z",
  send: "M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z",
  check: "m5 12 5 5 9-10",
  checkc: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-4 9 3 3 5-6",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Zm4 4h4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  arrow: "M9 6l6 6-6 6",
  down: "M7 10l5 5 5-5",
  megaphone: "M3 10v4h4l7 4V6L7 10H3Zm14-1a4 4 0 0 1 0 6",
  laptop: "M5 5h14v10H5V5ZM2 19h20",
  box: "M12 3 4 7v10l8 4 8-4V7l-8-4Zm0 8 8-4M12 11 4 7m8 4v10",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm7.4 3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4-4",
  help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-2.5 6.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14m0 3v.01",
  case: "M4 8h16v11H4V8Zm5 0V5h6v3M4 13h16",
  chat: "M4 5h16v11H9l-5 4V5Z"
};
export function Ic({ n, size = 20, stroke = 1.8 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[n]} /></svg>;
}

export const isOpen = i => i.status !== "done";
export const isBlocked = i => isOpen(i) && !!i.blocked;
export const isLate = i => isOpen(i) && !!i.due && daysFrom(i.due) < 0;
/** Người duyệt: người được chỉ định, nếu không có thì chủ workspace. */
export const approverOf = (w, i) => i.approverId || w.ws.ownerId;

const weekOf = (t, back = 0) => { const d = (new Date(`${t}T00:00:00`).getDay() + 6) % 7; const s = addDaysISO(t, -d - 7 * back); return [s, addDaysISO(s, 6)]; };
const RANGES = { week: ["Tuần này", t => weekOf(t)], last: ["Tuần trước", t => weekOf(t, 1)], month: ["30 ngày qua", t => [addDaysISO(t, -29), t]] };
const label = ([a, b]) => `${Number(a.slice(8))} – ${Number(b.slice(8))} Thg ${Number(b.slice(5, 7))}`;
const ago = iso => { if (!iso) return ""; const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); return m < 60 ? `${Math.max(1, m)} phút trước` : m < 1440 ? `${Math.round(m / 60)} giờ trước` : `${Math.round(m / 1440)} ngày trước`; };
const dayLabel = iso => `${Number(iso.slice(8))} Thg ${Number(iso.slice(5, 7))}`;

function onTime(issues, [a, b]) {
  const done = issues.filter(i => i.status === "done" && i.doneAt >= a && i.doneAt <= b && i.due);
  return done.length ? Math.round((done.filter(i => i.doneAt <= i.due).length / done.length) * 100) : null;
}

function Trend({ now, before, good = "down", unit = "" }) {
  if (now === null || before === null) return <small>Chưa có số liệu kỳ trước</small>;
  const d = now - before;
  if (!d) return <small>Không đổi so với kỳ trước</small>;
  const ok = good === "down" ? d < 0 : d > 0;
  return <small><b className={ok ? "up" : "down"}>{d > 0 ? "▲" : "▼"} {d > 0 ? "+" : ""}{d}{unit}</b> so với kỳ trước</small>;
}

function Kpi({ tone, icon, value, label: l, foot, onClick }) {
  return (
    <button className={`wx-kpi ${tone}`} onClick={onClick}>
      <i><Ic n={icon} size={28} /></i>
      <span><b>{value}</b><em>{l}</em>{foot}</span>
      <Ic n="arrow" size={18} />
    </button>
  );
}

function Filter({ icon, value, onChange, children, label: l }) {
  return <label className="wx-filter"><Ic n={icon} size={19} /><select value={value} onChange={e => onChange(e.target.value)} aria-label={l}>{children}</select><Ic n="down" size={18} /></label>;
}

export default function WorkHome({ w, onOpen, go, newIssue, newProject }) {
  const today = todayISO();
  const [range, setRange] = useState("week");
  const [projF, setProjF] = useState("");
  const [deptF, setDeptF] = useState("");
  const [list, setList] = useState(null);

  const projects = w.items.filter(i => i.kind === "project");
  const depts = [...new Set(projects.map(p => (p.dept || "").trim()).filter(Boolean))].sort();
  const inScope = p => (!projF || p.id === projF) && (!deptF || (p.dept || "").trim() === deptF);
  const scopedProjects = projects.filter(inScope);
  const issues = useMemo(() => w.items.filter(i => i.kind === "issue").filter(i => {
    if (!projF && !deptF) return true;
    const p = projects.find(x => x.id === i.projectId);
    return p ? inScope(p) : false;
  }), [w.items, projF, deptF]); // eslint-disable-line react-hooks/exhaustive-deps

  const r = RANGES[range][1](today);
  const len = daysFrom(r[1]) - daysFrom(r[0]) + 1;
  const prev = [addDaysISO(r[0], -len), addDaysISO(r[0], -1)];
  const open = issues.filter(isOpen);
  const late = open.filter(isLate);
  const review = open.filter(i => i.status === "review");
  const blocked = open.filter(isBlocked);
  const mineToApprove = review.filter(i => approverOf(w, i) === w.user.id);
  const rate = onTime(issues, r), ratePrev = onTime(issues, prev);
  // Quá hạn tại cuối kỳ trước: việc có hạn trong kỳ trước mà lúc đó chưa xong
  const lateAt = end => issues.filter(i => i.due && i.due < end && (!i.doneAt || i.doneAt > end) && (i.createdAt || "").slice(0, 10) <= end).length;
  const isManager = w.ws.ownerId === w.user.id;

  const proj = id => projects.find(p => p.id === id);
  const who = id => w.members.find(m => m.id === id);
  const show = (title, items) => setList({ title, items });

  const approve = i => w.update(i.id, withDoneAt({ status: "done", approvedBy: w.user.id, approvedAt: new Date().toISOString() }, i.status), `Đã phê duyệt ${PREFIX}-${i.seq}`);

  // Cần quyết định: bài chờ bạn phê duyệt + việc chưa có người phụ trách cần phân bổ (người quản lý)
  const unowned = isManager ? open.filter(i => !i.assigneeId) : [];
  const decisions = [
    ...mineToApprove.map(i => ({ i, icon: "image", meta: `${proj(i.projectId)?.dept || proj(i.projectId)?.name || "Không thuộc dự án"} · Đã bàn giao ${ago(i.submittedAt || i.updatedAt || i.createdAt)}`, main: i.mode === "standard" || i.mode === "managed" ? ["Xem bản bàn giao", () => onOpen(i), "check"] : ["Phê duyệt", () => approve(i), "check"] })),
    ...unowned.map(i => ({ i, icon: "userplus", meta: `${proj(i.projectId)?.name || "Không thuộc dự án"} · chưa có người phụ trách`, main: ["Phân bổ", () => onOpen(i)] }))
  ];
  const choke = blocked;

  // Tiến độ dự án
  const rows = scopedProjects.map(p => {
    const mine = w.items.filter(i => i.kind === "issue" && i.projectId === p.id);
    const done = mine.filter(i => i.status === "done").length;
    const pct = mine.length ? Math.round((done / mine.length) * 100) : 0;
    const risk = mine.some(i => isLate(i) || isBlocked(i));
    const next = mine.filter(i => isOpen(i) && i.due).sort((a, b) => a.due.localeCompare(b.due))[0];
    const finished = mine.length > 0 && done === mine.length;
    const st = finished ? ["ok", "Hoàn thành", "check"] : risk ? ["risk", "Có rủi ro", "dot"] : mine.some(i => i.status === "doing") ? ["doing", "Đang thực hiện", "dot"] : mine.length ? ["ok", "Đúng kế hoạch", "check"] : ["idle", "Chưa có việc", "dot"];
    return { p, pct, st, next, n: mine.length };
  }).sort((a, b) => (a.p.due || "9").localeCompare(b.p.due || "9"));
  const PICON = [["megaphone", "#e5484d", "#ffe9e9"], ["laptop", "#2f6fdd", "#e6efff"], ["box", "#e07a1f", "#fff0de"], ["gear", "#41524f", "#eef2f1"]];

  // Cột phải
  const todays = open.filter(i => i.due === today).sort((a, b) => (a.dueTime || "99").localeCompare(b.dueTime || "99"));
  const soon = open.filter(i => i.due && daysFrom(i.due) >= 0 && daysFrom(i.due) <= 1);
  const freshBlocked = blocked.filter(i => i.blockedAt && Date.now() - new Date(i.blockedAt).getTime() < 7 * 86400000);
  const notes = [
    mineToApprove.length && { icon: "approve", tone: "orange", t: `Có ${mineToApprove.length} công việc chờ bạn phê duyệt`, items: mineToApprove, at: mineToApprove.map(i => i.submittedAt || i.updatedAt).sort().pop() },
    ...[...new Set(freshBlocked.map(i => i.projectId))].map(pid => { const its = freshBlocked.filter(i => i.projectId === pid); return { icon: "folder", tone: "red", t: `${pid && proj(pid) ? `Dự án ${proj(pid).name}` : "Workspace"} có ${its.length} việc mới bị chặn`, items: its, at: its.map(i => i.blockedAt).sort().pop() }; }),
    soon.length && { icon: "clock", tone: "orange", t: `${soon.length} việc sẽ đến hạn trong 24 giờ tới`, items: soon }
  ].filter(Boolean);

  const QUICK = [
    ["plus", "Tạo công việc", newIssue, true],
    ["folder", "Tạo dự án", newProject],
    ["send", "Gửi yêu cầu", () => go("requests")],
    ["checkc", `Phê duyệt${mineToApprove.length ? ` (${mineToApprove.length})` : ""}`, () => show("Chờ bạn phê duyệt", mineToApprove), false, mineToApprove.length > 0],
    ["people", "Phân công", () => go("load")],
    ["bars", "Xem báo cáo", () => go("reports")]
  ];

  return (
    <div className="wx-dash">
      <div className="wx-head">
        <div><h1>Tổng quan điều hành</h1><p>Tình hình công việc, dự án và những vấn đề cần bạn xử lý hôm nay.</p></div>
        <div className="wx-filters">
          <Filter icon="calendar" value={range} onChange={setRange} label="Khoảng thời gian">{Object.entries(RANGES).map(([id, [t, f]]) => <option key={id} value={id}>{t} ({label(f(today))})</option>)}</Filter>
          <Filter icon="layers" value={projF} onChange={setProjF} label="Dự án"><option value="">Tất cả dự án</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Filter>
          <Filter icon="people" value={deptF} onChange={setDeptF} label="Phòng ban"><option value="">Tất cả phòng ban</option>{depts.map(d => <option key={d}>{d}</option>)}{!depts.length && <option disabled>Chưa có phòng ban</option>}</Filter>
        </div>
      </div>

      <div className="wx-grid">
        <div className="wx-col">
          <div className="wx-kpis">
            <Kpi tone="red" icon="clock" value={late.length} label="Việc quá hạn" foot={<Trend now={lateAt(r[1] < today ? r[1] : today)} before={lateAt(prev[1])} />} onClick={() => show("Việc quá hạn", late)} />
            <Kpi tone="blue" icon="approve" value={review.length} label="Chờ duyệt" foot={<small>{mineToApprove.length ? `${mineToApprove.length} cần bạn duyệt` : "Không có bài chờ bạn"}</small>} onClick={() => show("Chờ duyệt", review)} />
            <Kpi tone="orange" icon="alert" value={blocked.length} label="Việc bị chặn" foot={<small>{blocked.length ? "Đang chờ đầu vào" : "Không có việc bị chặn"}</small>} onClick={() => show("Việc bị chặn", blocked)} />
            <Kpi tone="green" icon="target" value={rate === null ? "—" : `${rate}%`} label="Tỷ lệ đúng hạn" foot={rate === null ? <small>Chưa có việc hoàn thành trong kỳ</small> : <Trend now={rate} before={ratePrev} good="up" unit="%" />}
              onClick={() => show("Việc hoàn thành trong kỳ", issues.filter(i => i.status === "done" && i.doneAt >= r[0] && i.doneAt <= r[1]))} />
          </div>

          <div className="wx-pair">
            <section className="wx-card">
              <div className="wx-card-h"><i className="teal"><Ic n="gavel" size={24} /></i><h2>Cần quyết định ({decisions.length})</h2>{decisions.length > 3 && <button className="wx-link" onClick={() => show("Cần quyết định", decisions.map(d => d.i))}>Xem tất cả ›</button>}</div>
              {decisions.length ? decisions.slice(0, 3).map(({ i, icon, meta, main }) => (
                <div key={i.id + main[0]} className="wx-dq">
                  <i><Ic n={icon} size={22} /></i>
                  <span className="wx-dq-t"><b>{i.title}</b><small>{meta}</small></span>
                  <button className="wx-btn teal sm" onClick={main[1]}>{main[2] && <Ic n={main[2]} size={14} stroke={2.4} />}{main[0]}</button>
                  <button className="wx-btn line sm" onClick={() => onOpen(i)}>Xem chi tiết</button>
                </div>
              )) : <p className="wx-empty">Không có việc nào chờ bạn quyết định.</p>}
            </section>
            <section className="wx-card">
              <div className="wx-card-h"><i className="red"><Ic n="alert" size={24} /></i><h2>Điểm nghẽn ({choke.length})</h2>{choke.length > 2 && <button className="wx-link" onClick={() => show("Điểm nghẽn", choke)}>Xem tất cả ›</button>}</div>
              {choke.length ? choke.slice(0, 2).map(i => {
                const m = who(i.assigneeId);
                return (
                  <button key={i.id} className="wx-ck" onClick={() => onOpen(i)}>
                    <i><Ic n={proj(i.projectId) ? "code" : "image"} size={22} /></i>
                    <span className="wx-ck-t"><b>{i.title}</b><small>{proj(i.projectId)?.name || "Không thuộc dự án"}</small><em>{i.blockedReason || "Chưa ghi nguyên nhân"}</em></span>
                    {m && <Face id={m.id} name={m.name} size={36} />}
                  </button>
                );
              }) : <p className="wx-empty">Không có việc nào bị chặn.</p>}
            </section>
          </div>

          <section className="wx-card">
            <div className="wx-card-h"><i className="teal"><Ic n="bars" size={24} stroke={2.4} /></i><h2>Tiến độ dự án <span className="wx-mute">({rows.length})</span></h2><button className="wx-link" onClick={() => go("projects")}>Xem tất cả dự án ›</button></div>
            {rows.length ? (
              <div className="wx-table-w">
                <table className="wx-proj">
                  <thead><tr><th>Dự án</th><th>Tiến độ</th><th>Trạng thái</th><th>Hạn mục gần nhất</th><th /></tr></thead>
                  <tbody>
                    {rows.slice(0, 5).map(({ p, pct, st, next, n }, k) => {
                      const [ic, c, bg] = PICON[k % PICON.length];
                      return (
                        <tr key={p.id}>
                          <td><span className="wx-pname"><i style={{ color: c, background: bg }}><Ic n={ic} size={22} /></i><span><b>{p.name}</b><small>{p.dept || "Chưa gán phòng ban"}</small></span></span></td>
                          <td><span className="wx-bar"><i style={{ width: `${pct}%` }} /></span><b className="wx-pct">{pct}%</b></td>
                          <td><span className={`wx-st ${st[0]}`}>{st[2] === "check" ? <Ic n="check" size={15} stroke={2.6} /> : <i />}{st[1]}</span></td>
                          <td>{next ? <span className="wx-next"><Ic n="calendar" size={20} /><span><b>{next.title}</b><small>{dayLabel(next.due)}</small></span></span> : <small className="wx-mute">{n ? "Không còn việc có hạn" : "—"}</small>}</td>
                          <td><button className="wx-more" aria-label={`Mở ${p.name}`} onClick={() => go("board", `&p=${p.id}`)}><Ic n="more" size={20} stroke={2.6} /></button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <p className="wx-empty">{projects.length ? "Không có dự án khớp bộ lọc." : <>Chưa có dự án. <button className="wx-link" onClick={newProject}>Tạo dự án</button> để theo dõi tiến độ.</>}</p>}
          </section>
        </div>

        <aside className="wx-col wx-aside">
          <section className="wx-card">
            <div className="wx-card-h"><i className="teal"><Ic n="bolt" size={22} /></i><h2>Hành động nhanh</h2></div>
            <div className="wx-quick">{QUICK.map(([ic, t, fn, primary, hot]) => <button key={ic} className={primary ? "on" : ""} onClick={fn}><Ic n={ic} size={18} /><span className={hot ? "hot" : ""}>{t}</span></button>)}</div>
          </section>
          <section className="wx-card">
            <div className="wx-card-h"><i className="teal"><Ic n="calendar" size={22} /></i><h2>Lịch hôm nay</h2><button className="wx-link" onClick={() => go("load")}>Xem lịch ›</button></div>
            {todays.length ? <ul className="wx-today">{todays.slice(0, 4).map(i => (
              <li key={i.id}><time>{i.dueTime || "Trong ngày"}</time><button onClick={() => onOpen(i)}><i className={isBlocked(i) ? "red" : i.status === "review" ? "violet" : "blue"} /><span><b>{i.title}</b><small>{who(i.assigneeId)?.name || "Chưa giao"}</small></span></button></li>
            ))}</ul> : <p className="wx-empty">Hôm nay không có việc nào đến hạn.</p>}
          </section>
          <section className="wx-card">
            <div className="wx-card-h"><i className="teal"><Ic n="bell" size={22} /></i><h2>Thông báo quan trọng</h2>{notes.length > 0 && <em className="wx-count">{notes.length}</em>}</div>
            {notes.length ? notes.map(nt => (
              <button key={nt.t} className="wx-note" onClick={() => show(nt.t, nt.items)}><i className={nt.tone}><Ic n={nt.icon} size={20} /></i><span><b>{nt.t}</b>{nt.at && <small>{ago(nt.at)}</small>}</span></button>
            )) : <p className="wx-empty">Không có thông báo quan trọng.</p>}
          </section>
        </aside>
      </div>

      {list && (
        <Sheet title={list.title} onClose={() => setList(null)} className="wx-theme">
          {list.items.length ? list.items.map(i => {
            const m = who(i.assigneeId);
            return (
              <button key={i.id} className="wx-li" onClick={() => { setList(null); onOpen(i); }}>
                <span className="wx-key">{PREFIX}-{i.seq}</span>
                <span className="wx-li-t"><b>{i.title}</b><small>{proj(i.projectId)?.name || "Không thuộc dự án"}{i.due ? ` · hạn ${shortDate(i.due)}` : ""}{i.blocked ? ` · bị chặn: ${i.blockedReason || "chưa ghi nguyên nhân"}` : ""}</small></span>
                {m ? <Face id={m.id} name={m.name} size={26} /> : <small className="wx-mute">Chưa giao</small>}
              </button>
            );
          }) : <p className="wx-empty">Không có việc nào.</p>}
        </Sheet>
      )}
    </div>
  );
}
