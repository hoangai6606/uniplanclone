// Tính năng riêng của ONTA Work: khối lượng & radar deadline, standup hằng ngày, bình luận trong việc.
import { useState } from "react";
import { Face, daysFrom, shortDate, todayISO, addDaysISO } from "./shared.jsx";

export const PREFIX = "WRK";
export const STATUSES = [
  { id: "backlog", label: "Backlog", dot: "#6b7280" },
  { id: "todo", label: "Cần làm", dot: "#a1a1aa" },
  { id: "doing", label: "Đang làm", dot: "#f59e0b" },
  { id: "review", label: "Chờ duyệt", dot: "#8b5cf6" },
  { id: "changes", label: "Cần sửa", dot: "#ef4444" },
  { id: "done", label: "Hoàn thành", dot: "#22c55e" }
];
export const SMAP = Object.fromEntries(STATUSES.map(s => [s.id, s]));
export const PRIOS = [
  { id: "urgent", label: "Khẩn cấp", icon: "!!!", color: "#ef4444" },
  { id: "high", label: "Cao", icon: "▲", color: "#f97316" },
  { id: "medium", label: "Vừa", icon: "■", color: "#eab308" },
  { id: "low", label: "Thấp", icon: "▼", color: "#64748b" }
];
export const PMAP = Object.fromEntries(PRIOS.map(p => [p.id, p]));

/** Ghi lại ngày hoàn thành khi việc chuyển sang "Hoàn thành" (dùng cho standup). */
export const withDoneAt = (patch, prev) => (patch.status === "done" && prev !== "done" ? { ...patch, doneAt: todayISO() } : patch);

// ---------- Khối lượng & radar deadline: ai đang quá tải, việc nào sắp đến hạn ----------
const WEIGHT = { urgent: 3, high: 2, medium: 1, low: 0.5 };
const CAPACITY = 8;
const loadOf = list => list.reduce((s, i) => s + (WEIGHT[i.priority] ?? 1), 0);

/** Khối lượng từng người + gợi ý chuyển việc (dùng chung cho Tổng quan và trang Khối lượng). */
export function loadSummary(w) {
  const open = w.items.filter(i => i.kind === "issue" && i.status !== "done");
  const rows = w.members.map(m => {
    const mine = open.filter(i => i.assigneeId === m.id);
    return { m, mine, load: loadOf(mine), late: mine.filter(i => i.due && daysFrom(i.due) < 0).length };
  }).sort((a, b) => b.load - a.load);
  const heavy = rows[0], light = rows[rows.length - 1];
  const movable = heavy && light && heavy.m.id !== light.m.id && heavy.load > CAPACITY && light.load < CAPACITY / 2
    ? heavy.mine.filter(i => i.status === "todo" || i.status === "backlog").sort((a, b) => (WEIGHT[a.priority] ?? 1) - (WEIGHT[b.priority] ?? 1))[0] : null;
  return { open, rows, heavy, light, movable, overloaded: rows.filter(r => r.load > CAPACITY) };
}

const isOwner = w => w.members.find(m => m.id === w.user.id)?.role === "owner";

// Chuyển việc: chỉ chủ workspace, có xác nhận, ghi lại vào bình luận của việc trong cùng một lần cập nhật.
function reassign(w, issue, from, to) {
  if (!window.confirm(`Chuyển ${PREFIX}-${issue.seq} "${issue.title}" từ ${from.name} sang ${to.name}?`)) return;
  const note = { by: w.user.id, text: `↪ Đã chuyển việc từ ${from.name} sang ${to.name} (cân bằng khối lượng).`, at: new Date().toISOString() };
  w.update(issue.id, { assigneeId: to.id, comments: [...(issue.comments || []), note] }, `Đã chuyển ${PREFIX}-${issue.seq} cho ${to.name}`);
}

function Suggest({ w, s }) {
  if (!s.movable) return null;
  return (
    <div className="w-suggest">
      <span>⚡ <b>{s.heavy.m.name}</b> đang quá tải ({s.heavy.load} điểm, sức chứa {CAPACITY}). Gợi ý chuyển <b>{PREFIX}-{s.movable.seq} {s.movable.title}</b> sang <b>{s.light.m.name}</b> ({s.light.load} điểm).</span>
      {isOwner(w)
        ? <button className="w-btn primary" onClick={() => reassign(w, s.movable, s.heavy.m, s.light.m)}>Xem & chuyển</button>
        : <em className="w-hint">Chủ workspace mới chuyển được việc.</em>}
    </div>
  );
}

// ---------- Tổng quan: quyết định làm gì tiếp ----------
export function Overview({ w, onOpen, go }) {
  const today = todayISO();
  const s = loadSummary(w);
  const mine = s.open.filter(i => i.assigneeId === w.user.id);
  const focus = mine.filter(i => i.status === "doing" || (i.due && daysFrom(i.due) <= 1))
    .sort((a, b) => (a.due || "9").localeCompare(b.due || "9")).slice(0, 6);
  const ups = w.items.filter(i => i.kind === "standup" && i.date === today);
  const blockers = ups.filter(u => u.blocker?.trim());
  const posted = ups.some(u => u.userId === w.user.id);
  const projects = w.items.filter(i => i.kind === "project" && i.due && daysFrom(i.due) >= 0 && daysFrom(i.due) <= 14)
    .sort((a, b) => a.due.localeCompare(b.due));
  const issues = w.items.filter(i => i.kind === "issue");
  return (
    <div className="w-page">
      <div className="w-page-h"><h1>Tổng quan</h1><span className="w-standup-count">{shortDate(today)}</span></div>
      {!posted && <button className="w-nudge" onClick={() => go("standup")}>☀ Bạn chưa gửi standup hôm nay – mất 30 giây <b>→</b></button>}
      <Suggest w={w} s={s} />
      <div className="w-ov">
        <section className="w-ov-card wide">
          <div className="w-ov-h"><b>Việc của bạn cần chú ý</b><button className="w-link" onClick={() => go("my")}>Tất cả →</button></div>
          {focus.length ? focus.map(it => (
            <button key={it.id} className="w-row" onClick={() => onOpen(it)}>
              <span className="w-prio" style={{ color: PMAP[it.priority]?.color }}>{PMAP[it.priority]?.icon}</span>
              <span className="w-key">{PREFIX}-{it.seq}</span><i className="w-dot" style={{ background: SMAP[it.status]?.dot }} />
              <span className="w-row-t">{it.title}</span>
              {it.due && <span className={`w-due ${daysFrom(it.due) < 0 ? "late" : daysFrom(it.due) <= 1 ? "soon" : ""}`}>{daysFrom(it.due) < 0 ? `Trễ ${-daysFrom(it.due)} ngày` : daysFrom(it.due) === 0 ? "Hôm nay" : daysFrom(it.due) === 1 ? "Ngày mai" : `Hạn ${shortDate(it.due)}`}</span>}
            </button>
          )) : <div className="w-empty">{mine.length ? "Không có việc nào đang làm hoặc sắp đến hạn. Chọn việc tiếp theo trong danh sách của bạn." : "Bạn chưa có việc nào. Bấm “＋ Việc mới” hoặc phím C để tạo."}</div>}
        </section>
        <section className="w-ov-card">
          <div className="w-ov-h"><b>🚧 Vướng mắc hôm nay</b><button className="w-link" onClick={() => go("standup")}>Standup →</button></div>
          {blockers.length ? blockers.map(u => { const m = w.members.find(x => x.id === u.userId); return <div key={u.id} className="w-ov-blk"><Face id={u.userId} name={m?.name || "?"} size={22} /><span><b>{m?.name}</b>{u.blocker}</span></div>; })
            : <p className="w-hint">Chưa ai báo vướng mắc. {ups.length}/{w.members.length} người đã gửi standup.</p>}
        </section>
        <section className="w-ov-card">
          <div className="w-ov-h"><b>Khối lượng team</b><button className="w-link" onClick={() => go("load")}>Chi tiết →</button></div>
          {s.rows.map(r => (
            <div key={r.m.id} className="w-ov-load"><Face id={r.m.id} name={r.m.name} size={22} /><span>{r.m.name}</span>
              <div className="w-ov-bar"><i style={{ width: `${Math.min(100, (r.load / (CAPACITY * 1.5)) * 100)}%`, background: r.load > CAPACITY ? "#f87171" : r.load > CAPACITY * 0.75 ? "#fbbf24" : "#6366f1" }} /></div>
              <b className={r.load > CAPACITY ? "over" : ""}>{r.load}</b></div>
          ))}
        </section>
        <section className="w-ov-card">
          <div className="w-ov-h"><b>Dự án đến hạn trong 14 ngày</b><button className="w-link" onClick={() => go("projects")}>Dự án →</button></div>
          {projects.length ? projects.map(p => {
            const list = issues.filter(i => i.projectId === p.id);
            const pct = list.length ? Math.round((list.filter(i => i.status === "done").length / list.length) * 100) : 0;
            return <div key={p.id} className="w-ov-proj" style={{ "--c": p.color }}><i /><span>{p.name}</span><em>{pct}%</em><small>{daysFrom(p.due) === 0 ? "hôm nay" : `còn ${daysFrom(p.due)} ngày`}</small></div>;
          }) : <p className="w-hint">Không có dự án nào đến hạn trong 2 tuần tới.</p>}
        </section>
      </div>
    </div>
  );
}

export function Workload({ w, onOpen }) {
  const s = loadSummary(w);
  const { open, rows } = s;
  const unassigned = open.filter(i => !w.members.some(m => m.id === i.assigneeId));
  const days = Array.from({ length: 14 }, (_, i) => i);
  const scale = CAPACITY * 1.5;
  return (
    <div className="w-page">
      <div className="w-page-h"><h1>Khối lượng & radar deadline</h1></div>
      <Suggest w={w} s={s} />
      <div className="w-load">
        {rows.map(({ m, mine, load, late }) => (
          <div key={m.id} className="w-load-row">
            <span className="w-load-who"><Face id={m.id} name={m.name} size={28} /><span><b>{m.name}</b><small>{mine.length} việc mở{late ? ` · ${late} quá hạn` : ""}</small></span></span>
            <div className="w-load-bar">
              {["backlog", "todo", "doing", "review"].map(s => { const v = loadOf(mine.filter(i => i.status === s)); return v ? <span key={s} style={{ width: `${Math.min(100, (v / scale) * 100)}%`, background: SMAP[s].dot }} title={`${SMAP[s].label}: ${v} điểm`} /> : null; })}
              <i style={{ left: `${(CAPACITY / scale) * 100}%` }} title="Sức chứa" />
            </div>
            <b className={`w-load-n ${load > CAPACITY ? "over" : load > CAPACITY * 0.75 ? "warn" : ""}`}>{load}<small>/{CAPACITY}</small></b>
          </div>
        ))}
        {unassigned.length > 0 && <div className="w-load-un">{unassigned.length} việc chưa giao: {unassigned.slice(0, 5).map(i => <button key={i.id} className="w-link" onClick={() => onOpen(i)}>{PREFIX}-{i.seq}</button>)}</div>}
      </div>
      <p className="w-hint">Điểm = Khẩn cấp 3 · Cao 2 · Vừa 1 · Thấp 0,5. Vượt {CAPACITY} điểm là quá tải. Vạch trắng là sức chứa.</p>

      <h2 className="w-h2">Radar 14 ngày tới</h2>
      <div className="w-radar">
        <div className="w-radar-row head"><span /><b className="late">Trễ</b>{days.map(d => <b key={d} className={d === 0 ? "today" : ""}>{d === 0 ? "Nay" : shortDate(addDaysISO(todayISO(), d)).slice(0, 2)}</b>)}</div>
        {rows.map(({ m, mine }) => (
          <div key={m.id} className="w-radar-row">
            <span className="w-radar-who"><Face id={m.id} name={m.name} size={20} />{m.name.split(" ").slice(-1)[0]}</span>
            {[-1, ...days].map(d => {
              const cell = mine.filter(i => i.due && (d < 0 ? daysFrom(i.due) < 0 : daysFrom(i.due) === d));
              return <span key={d} className={`w-radar-c ${d < 0 ? "late" : ""}`}>{cell.map(i => <button key={i.id} title={`${PREFIX}-${i.seq} ${i.title}`} style={{ background: PMAP[i.priority]?.color || "#eab308" }} onClick={() => onOpen(i)} />)}</span>;
            })}
          </div>
        ))}
      </div>
      {!open.some(i => i.due) && <p className="w-hint">Chưa có việc nào đặt hạn – thêm hạn để radar hiện chấm theo ngày.</p>}
    </div>
  );
}

// ---------- Standup hằng ngày: hôm qua / hôm nay / vướng mắc ----------
export function Standup({ w }) {
  const today = todayISO();
  const ups = w.items.filter(i => i.kind === "standup" && i.date === today);
  const mineUp = ups.find(u => u.userId === w.user.id);
  const myIssues = w.items.filter(i => i.kind === "issue" && i.assigneeId === w.user.id);
  const key = i => `${PREFIX}-${i.seq} ${i.title}`;
  const [f, setF] = useState(() => mineUp
    ? { yesterday: mineUp.yesterday || "", today: mineUp.today || "", blocker: mineUp.blocker || "" }
    : {
      yesterday: myIssues.filter(i => i.status === "done" && i.doneAt && i.doneAt >= addDaysISO(today, -1)).map(key).join("\n"),
      today: myIssues.filter(i => i.status === "doing").concat(myIssues.filter(i => i.status === "todo")).slice(0, 4).map(key).join("\n"),
      blocker: ""
    });
  const [editing, setEditing] = useState(!mineUp);
  const blockers = ups.filter(u => u.blocker?.trim());
  const post = async e => {
    e.preventDefault();
    if (mineUp) await w.update(mineUp.id, { ...f }, "Đã cập nhật standup");
    else await w.add({ kind: "standup", date: today, userId: w.user.id, ...f }, "Đã gửi standup");
    setEditing(false);
  };
  return (
    <div className="w-page">
      <div className="w-page-h"><h1>Standup {shortDate(today)}</h1><span className="w-standup-count">{ups.length}/{w.members.length} người đã cập nhật</span></div>
      {blockers.length > 0 && (
        <div className="w-blockers"><b>🚧 Vướng mắc cần gỡ hôm nay</b>
          {blockers.map(u => { const m = w.members.find(x => x.id === u.userId); return <div key={u.id}><Face id={u.userId} name={m?.name || "?"} size={22} /><span><b>{m?.name}</b>: {u.blocker}</span></div>; })}
        </div>
      )}
      {editing ? (
        <form className="w-standup-form" onSubmit={post}>
          <label><span>✅ Hôm qua đã làm</span><textarea rows={3} value={f.yesterday} onChange={e => setF({ ...f, yesterday: e.target.value })} placeholder="Việc đã xong…" /></label>
          <label><span>🎯 Hôm nay sẽ làm</span><textarea rows={3} value={f.today} onChange={e => setF({ ...f, today: e.target.value })} placeholder="Việc sẽ làm…" /></label>
          <label><span>🚧 Vướng mắc</span><textarea rows={3} value={f.blocker} onChange={e => setF({ ...f, blocker: e.target.value })} placeholder="Đang chờ ai, thiếu gì? Để trống nếu không có" /></label>
          <div className="w-form-foot"><small className="w-hint">ONTA đã điền sẵn từ các việc của bạn – sửa lại cho đúng.</small><span />{mineUp && <button type="button" className="w-btn ghost" onClick={() => setEditing(false)}>Huỷ</button>}<button className="w-btn primary">{mineUp ? "Lưu" : "Gửi standup"}</button></div>
        </form>
      ) : <button className="w-btn ghost" onClick={() => setEditing(true)}>Sửa standup của tôi</button>}
      <div className="w-standups">
        {w.members.map(m => {
          const u = ups.find(x => x.userId === m.id);
          return (
            <div key={m.id} className={`w-standup ${u ? "" : "missing"}`}>
              <div className="w-standup-h"><Face id={m.id} name={m.name} size={28} /><b>{m.name}</b>{!u && <em>Chưa cập nhật</em>}</div>
              {u?.yesterday && <div><small>Hôm qua</small><p>{u.yesterday}</p></div>}
              {u?.today && <div><small>Hôm nay</small><p>{u.today}</p></div>}
              {u?.blocker && <div className="blk"><small>Vướng mắc</small><p>{u.blocker}</p></div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Bình luận trong một việc ----------
export function Comments({ w, issue }) {
  const [text, setText] = useState("");
  const list = issue.comments || [];
  const send = async () => {
    if (!text.trim()) return;
    await w.update(issue.id, { comments: [...list, { by: w.user.id, text: text.trim(), at: new Date().toISOString() }] });
    setText("");
  };
  return (
    <div className="w-comments">
      <small>Bình luận · {list.length}</small>
      {list.map((c, i) => {
        const m = w.members.find(x => x.id === c.by);
        return <div key={i} className="w-comment"><Face id={c.by} name={m?.name || "?"} size={22} /><div><b>{m?.name || "Thành viên"}</b><span>{new Date(c.at).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}</span><p>{c.text}</p></div></div>;
      })}
      <div className="w-comment-in">
        <input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); send(); } }} placeholder="Viết bình luận…" />
        <button type="button" className="w-btn ghost" disabled={!text.trim()} onClick={send}>Gửi</button>
      </div>
    </div>
  );
}
