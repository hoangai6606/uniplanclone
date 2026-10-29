// Tính năng riêng của ONTA Work: khối lượng & radar deadline, standup hằng ngày, bình luận trong việc.
import { useState } from "react";
import { Face, daysFrom, shortDate, todayISO, addDaysISO } from "./shared.jsx";

export const PREFIX = "WRK";
export const STATUSES = [
  { id: "backlog", label: "Backlog", dot: "#6b7280" },
  { id: "todo", label: "Cần làm", dot: "#a1a1aa" },
  { id: "doing", label: "Đang làm", dot: "#f59e0b" },
  { id: "review", label: "Chờ review", dot: "#8b5cf6" },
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

export function Workload({ w, onOpen }) {
  const open = w.items.filter(i => i.kind === "issue" && i.status !== "done");
  const rows = w.members.map(m => {
    const mine = open.filter(i => i.assigneeId === m.id);
    return { m, mine, load: loadOf(mine), late: mine.filter(i => i.due && daysFrom(i.due) < 0).length };
  }).sort((a, b) => b.load - a.load);
  const unassigned = open.filter(i => !w.members.some(m => m.id === i.assigneeId));
  const heavy = rows[0], light = rows[rows.length - 1];
  const movable = heavy && light && heavy.m.id !== light.m.id && heavy.load > CAPACITY && light.load < CAPACITY / 2
    ? heavy.mine.filter(i => i.status === "todo" || i.status === "backlog").sort((a, b) => (WEIGHT[a.priority] ?? 1) - (WEIGHT[b.priority] ?? 1))[0] : null;
  const days = Array.from({ length: 14 }, (_, i) => i);
  const scale = CAPACITY * 1.5;
  return (
    <div className="w-page">
      <div className="w-page-h"><h1>Khối lượng & radar deadline</h1></div>
      {movable && (
        <div className="w-suggest">
          <span>⚡ <b>{heavy.m.name}</b> đang quá tải ({heavy.load} điểm, sức chứa {CAPACITY}). Gợi ý chuyển <b>{PREFIX}-{movable.seq} {movable.title}</b> sang <b>{light.m.name}</b> ({light.load} điểm).</span>
          <button className="w-btn primary" onClick={() => w.update(movable.id, { assigneeId: light.m.id }, `Đã chuyển ${PREFIX}-${movable.seq} cho ${light.m.name}`)}>Chuyển ngay</button>
        </div>
      )}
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
