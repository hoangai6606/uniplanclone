// Góc học tập theo thiết kế: Pomodoro, GPA, phiên học, thống kê, mục tiêu, kỳ thi, công cụ nhanh.
// Dữ liệu cá nhân, lưu trên trình duyệt theo từng tài khoản.
import { createPortal } from "react-dom";
import { setFocusing } from "../lib/focus.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { Glyph, Head, PageTop, SeeAll, StatTile, Trend } from "../components/Glyph.jsx";
import { StudySheet } from "../components/StudyTools.jsx";
import { isDone, roleOf } from "../lib/task.js";
import { todayStr, addDays, daysUntil, dueLabel, formatDate, formatShort } from "../lib/date.js";
import { planDates } from "../lib/studyPlan.js";
import { navigate } from "../lib/router.js";

const MODES = {
  focus: { label: "Tập trung", min: 25, sub: "25 phút", icon: "target" },
  short: { label: "Nghỉ ngắn", min: 5, sub: "5 phút", icon: "clock" },
  long: { label: "Nghỉ dài", min: 15, sub: "15 phút (sau 4 phiên)", icon: "clock" }
};
const WEEK_GOAL = 300; // phút học mỗi tuần
const WEEK = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const EMPTY = { sessions: [], exams: [], courses: [], goals: [] };

// Dữ liệu mẫu chỉ dành cho bản demo
function demoStudy() {
  const T = todayStr();
  const sessions = [-1, -1, -2, -3, -3, -3, -5, -8, -9, -10].map(n => ({ date: addDays(T, n), min: 25, label: "" }));
  return {
    sessions,
    exams: [{ id: "de1", subject: "Thi cuối kỳ – Marketing số", date: addDays(T, 20), room: "" }, { id: "de2", subject: "Thi cuối kỳ – Phân tích dữ liệu", date: addDays(T, 27), room: "" }],
    courses: [["Marketing căn bản", 3, 8.6], ["Kinh tế vi mô", 3, 7.8], ["Tin học đại cương", 2, 8.9], ["Thống kê ứng dụng", 3, 7.2], ["Pháp luật đại cương", 2, 8.1], ["Tiếng Anh", 3, 8.5]].map(([name, credits, score], i) => ({ id: `dc${i}`, name, credits, score })),
    goals: [{ id: "dg1", text: "Đạt GPA ≥ 3,5", done: true }, { id: "dg2", text: "Ôn tập đầy đủ 4 môn thi", done: false }, { id: "dg3", text: "Hoàn thành 20 phiên Pomodoro/tuần", done: false }]
  };
}

// Lưu theo tài khoản để đổi máy không mất; bản trên trình duyệt giúp mở nhanh và dùng được khi mất mạng
function useStudyStore(userId, demo, backend, notify) {
  const key = `onta_study_${userId}`;
  const [data, setData] = useState(() => {
    try {
      const raw = localStorage.getItem(key);
      return { ...EMPTY, ...(raw ? JSON.parse(raw) : demo ? demoStudy() : {}) };
    } catch { return EMPTY; }
  });
  const latest = useRef(data);
  latest.current = data;
  const warned = useRef(false);
  const push = next => backend.saveNotebook(userId, next).catch(() => { if (!warned.current) { warned.current = true; notify("Chưa lưu được lên tài khoản, dữ liệu vẫn còn trên máy này.", "error"); } });
  useEffect(() => backend.watchNotebook(userId, remote => {
    const local = latest.current;
    if (remote && (remote.savedAt || "") >= (local.savedAt || "")) { setData({ ...EMPTY, ...remote }); try { localStorage.setItem(key, JSON.stringify(remote)); } catch { /* bỏ qua */ } }
    else if (!remote && [local.sessions, local.exams, local.courses, local.goals].some(x => x.length)) push(local);
  }), [backend, userId]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = fn => {
    const next = { ...fn(latest.current), savedAt: new Date().toISOString() };
    latest.current = next;
    setData(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* bỏ qua */ }
    push(next);
  };
  return [data, save];
}

const uid = () => Math.random().toString(36).slice(2, 9);
const hours = m => (m / 60).toFixed(1).replace(".", ",").replace(",0", "");

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach(t => { const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0.2, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2); });
  } catch { /* không có âm thanh */ }
}

function Focus({ save, tasks, notify }) {
  const [mode, setMode] = useState("focus");
  const [left, setLeft] = useState(MODES.focus.min * 60);
  const [running, setRunning] = useState(false);
  const [label, setLabel] = useState("");
  const [round, setRound] = useState(0);
  const [shrunk, setShrunk] = useState(false);
  const [custom, setCustom] = useState(false);
  const endAt = useRef(0);

  useEffect(() => {
    if (!running) return undefined;
    const t = setInterval(() => {
      const s = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        setRunning(false); beep();
        if (mode === "focus") {
          save(d => ({ ...d, sessions: [...d.sessions, { date: todayStr(), min: MODES.focus.min, label }] }));
          const r = round + 1; setRound(r);
          notify(`Xong ${MODES.focus.min} phút tập trung! Nghỉ ${r % 4 === 0 ? 15 : 5} phút nhé.`, "success");
          pick(r % 4 === 0 ? "long" : "short");
        } else { notify("Hết giờ nghỉ – quay lại học thôi!", "info"); pick("focus"); }
      }
    }, 250);
    return () => clearInterval(t);
  }, [running, mode, label, round]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const mm = String(Math.floor(left / 60)).padStart(2, "0"), ss = String(left % 60).padStart(2, "0");
    document.title = running ? `${mm}:${ss} · ${MODES[mode].label} – ONTA` : "ONTA";
    return () => { document.title = "ONTA"; };
  }, [left, running, mode]);

  function pick(m) { setMode(m); setRunning(false); setLeft(MODES[m].min * 60); }
  const toggle = () => { if (!running) { endAt.current = Date.now() + left * 1000; setShrunk(false); } setRunning(r => !r); };
  useEffect(() => { setFocusing(running); return () => setFocusing(false); }, [running]);

  const total = MODES[mode].min * 60;
  const r = 104, c = 2 * Math.PI * r;
  const time = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  const fresh = left === total;

  return (
    <Card className="sg-focus" title={<span className="hd">🍅 Pomodoro học tập</span>} actions={<button className="see" onClick={() => setCustom(x => !x)}>Tùy chỉnh <Glyph name="arrow" size={14} /></button>}>
      {running && !shrunk && createPortal(
        <div className="fx-mode" role="dialog" aria-label="Chế độ tập trung">
          <small>{MODES[mode].label}</small>
          <b>{time}</b>
          {label && <p>{label}</p>}
          <div>
            <button onClick={toggle}>Tạm dừng</button>
            <button onClick={() => setShrunk(true)}>Thu nhỏ</button>
          </div>
        </div>, document.body)}
      {custom && (
        <select className="sg-label" value={label} onChange={e => setLabel(e.target.value)} aria-label="Đang học gì">
          <option value="">Đang học gì? (không bắt buộc)</option>
          {tasks.map(t => <option key={t.id} value={t.title}>{t.title}</option>)}
        </select>
      )}
      <div className="sg-pomo">
        <div className={`sg-ring ${mode}`}>
          <svg viewBox="0 0 240 240"><circle cx="120" cy="120" r={r} className="bg" /><circle cx="120" cy="120" r={r} className="fg" strokeDasharray={`${(left / total) * c} ${c}`} transform="rotate(-90 120 120)" /></svg>
          <div><b>{time}</b><small>{running ? `Đang ${MODES[mode].label.toLowerCase()}` : "Sẵn sàng"}</small><small>Phiên {(round % 4) + 1}/4</small></div>
        </div>
        <div className="sg-modes">
          {Object.entries(MODES).map(([id, m]) => <button key={id} className={mode === id ? "on" : ""} onClick={() => pick(id)}><Glyph name={m.icon} size={16} /><span><b>{m.label}</b><small>{m.sub}</small></span></button>)}
        </div>
      </div>
      <div className="sg-ctrl">
        <button className="sg-go" onClick={toggle}><Glyph name={running ? "pause" : "play"} size={15} />{running ? "Tạm dừng" : fresh ? "Bắt đầu học" : "Tiếp tục"}</button>
        <button aria-label="Đặt lại" title="Đặt lại" onClick={() => pick(mode)}><Glyph name="reload" size={16} /></button>
      </div>
    </Card>
  );
}

function ReviewPlanner({ exam, onDone, onCancel }) {
  const { backend, user, notify } = useApp();
  const days = daysUntil(exam.date);
  const [n, setN] = useState(Math.min(days, 4));
  const [hrs, setHrs] = useState(2);
  const [busy, setBusy] = useState(false);
  const dates = planDates(exam.date, n);
  const create = async () => {
    setBusy(true);
    try {
      for (const [i, dueDate] of dates.entries()) {
        await backend.addPersonal(user.id, { title: `Ôn ${exam.subject} – buổi ${i + 1}/${dates.length}`, type: "Ôn thi", level: i === dates.length - 1 ? "Khó" : "Vừa", dueDate, hours: hrs });
      }
      notify(`Đã thêm ${dates.length} buổi ôn vào Việc của tôi và Lịch`, "success");
      onDone();
    } catch (e) { notify(e?.message || "Không tạo được lịch ôn.", "error"); } finally { setBusy(false); }
  };
  if (days < 1) return <div className="st-plan"><p>Thi hôm nay rồi – không còn ngày để xếp lịch ôn. Chúc bạn thi tốt!</p><button className="e-btn ghost" onClick={onCancel}>Đóng</button></div>;
  return (
    <div className="st-plan">
      <b>Lịch ôn cho {exam.subject}</b>
      <div className="st-plan-opts">
        <label>Số buổi <select value={n} onChange={e => setN(+e.target.value)}>{Array.from({ length: Math.min(days, 10) }, (_, i) => i + 1).map(x => <option key={x}>{x}</option>)}</select></label>
        <label>Giờ mỗi buổi <select value={hrs} onChange={e => setHrs(+e.target.value)}>{[1, 2, 3].map(x => <option key={x}>{x}</option>)}</select></label>
      </div>
      <div className="st-plan-list">{dates.map((d, i) => <span key={i}><em>{formatShort(d)}</em>Buổi {i + 1}{i === dates.length - 1 ? " · tổng ôn" : ""}</span>)}</div>
      <p className="st-plan-note">Mỗi buổi thành một deadline “Ôn thi” – hiện trong Việc của tôi và Lịch.</p>
      <div className="st-ctrl"><button className="e-btn primary" disabled={busy} onClick={create}>{busy ? "Đang tạo…" : `Tạo ${dates.length} buổi ôn`}</button><button className="e-btn ghost" onClick={onCancel}>Huỷ</button></div>
    </div>
  );
}

function Exams({ data, save, adding, setAdding, week }) {
  const [f, setF] = useState({ subject: "", date: "", room: "" });
  const [planning, setPlanning] = useState(null);
  const exams = [...data.exams].filter(e => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const share = Math.min(100, Math.round((week.mins / WEEK_GOAL) * 100));
  return (
    <Card title={<Head icon="calendar">Kế hoạch / Kỳ thi</Head>} actions={<button className="see" onClick={() => setAdding(x => !x)}>{adding ? "Đóng" : "＋ Thêm kỳ thi"}</button>}>
      {adding && (
        <form className="st-add" onSubmit={e => { e.preventDefault(); if (!f.subject.trim() || !f.date) return; save(d => ({ ...d, exams: [...d.exams, { id: uid(), ...f, subject: f.subject.trim() }] })); setF({ subject: "", date: "", room: "" }); setAdding(false); }}>
          <input value={f.subject} onChange={e => setF({ ...f, subject: e.target.value })} placeholder="Môn thi – VD: Kinh tế vi mô" />
          <input type="date" value={f.date} min={todayStr()} onChange={e => setF({ ...f, date: e.target.value })} aria-label="Ngày thi" />
          <input value={f.room} onChange={e => setF({ ...f, room: e.target.value })} placeholder="Phòng / ca" />
          <button className="e-btn primary">Thêm</button>
        </form>
      )}
      <div className="dh-dates sg-exams">
        {exams.slice(0, 3).map(e => {
          const n = daysUntil(e.date);
          return (
            <div key={e.id} className="dh-date">
              <i><b>{e.date.slice(8, 10)}</b><small>Th{Number(e.date.slice(5, 7))}</small></i>
              <span>
                <b>{e.subject}</b>
                <em className={n <= 3 ? "late" : ""}>{n === 0 ? "Hôm nay" : `Còn ${n} ngày`}</em>
                {e.planned ? <small>✓ Đã có lịch ôn</small> : n > 0 && <button className="sg-plan" onClick={() => setPlanning(e)}>Lên lịch ôn</button>}
              </span>
              <button className="sg-x" aria-label={`Xoá ${e.subject}`} onClick={() => save(d => ({ ...d, exams: d.exams.filter(x => x.id !== e.id) }))}>×</button>
            </div>
          );
        })}
        {!exams.length && <p className="td-muted">Chưa có lịch thi. Thêm môn để ONTA đếm ngược.</p>}
      </div>
      {planning && <ReviewPlanner exam={planning} onCancel={() => setPlanning(null)} onDone={() => { save(d => ({ ...d, exams: d.exams.map(x => (x.id === planning.id ? { ...x, planned: true } : x)) })); setPlanning(null); }} />}
      <div className="sg-week">
        <i><Glyph name="list" size={17} /></i>
        <span><b>Kế hoạch học tập tuần</b><small>Tuần {formatShort(week.from).slice(0, 5)} – {formatShort(addDays(week.from, 6)).slice(0, 5)}</small><u className="dh-bar"><i style={{ width: `${share}%` }} /></u></span>
        <em>{share >= 100 ? "Đã đạt" : "Đang thực hiện"}<small>{share}%</small></em>
      </div>
    </Card>
  );
}

// Thang điểm tín chỉ phổ biến ở các trường đại học Việt Nam
const SCALE = [[8.5, "A", 4], [8, "B+", 3.5], [7, "B", 3], [6.5, "C+", 2.5], [5.5, "C", 2], [5, "D+", 1.5], [4, "D", 1], [0, "F", 0]];
const grade = s => SCALE.find(([min]) => s >= min);
const rank = g => (g >= 3.6 ? "Xuất sắc" : g >= 3.2 ? "Giỏi" : g >= 2.5 ? "Khá" : g >= 2 ? "Trung bình" : "Yếu");
const gpaOf = courses => {
  const cr = courses.reduce((a, c) => a + c.credits, 0);
  if (!cr) return null;
  return { cr, g10: courses.reduce((a, c) => a + c.score * c.credits, 0) / cr, g4: courses.reduce((a, c) => a + grade(c.score)[2] * c.credits, 0) / cr };
};

function Gpa({ data, save }) {
  const [f, setF] = useState({ name: "", credits: "3", score: "" });
  const [target, setTarget] = useState({ gpa: "3.2", left: "30" });
  const [open, setOpen] = useState(false);
  const courses = data.courses;
  const stats = useMemo(() => gpaOf(courses), [courses]);
  const need = stats && +target.left > 0 ? (+target.gpa * (stats.cr + +target.left) - stats.g4 * stats.cr) / +target.left : null;
  return (
    <Card className="sg-gpa" title={<Head icon="sheet">Tính GPA</Head>} actions={<button className="see" onClick={() => setOpen(x => !x)}>Xem chi tiết <Glyph name="arrow" size={14} /></button>}>
      <div className="sg-gpa-box"><span><small>GPA tạm tính</small><b>{stats ? stats.g4.toFixed(2).replace(".", ",") : "—"}<small> / 4,00</small></b></span><i aria-hidden="true">🎓</i></div>
      <ul className="sg-rows">
        <li><Glyph name="sheet" size={15} />Số môn đã nhập<b>{courses.length}</b></li>
        <li><Glyph name="book" size={15} />Tín chỉ tích lũy<b>{stats?.cr || 0}</b></li>
        <li><Glyph name="clock" size={15} />Xếp loại hiện tại<em>{stats ? rank(stats.g4) : "—"}</em></li>
      </ul>
      <button className="sg-more" onClick={() => setOpen(x => !x)}>{open ? "Thu gọn" : "Tính GPA chi tiết"} <Glyph name="arrow" size={14} /></button>
      {open && <>
        <form className="st-add" onSubmit={e => { e.preventDefault(); const s = parseFloat(String(f.score).replace(",", ".")); if (!f.name.trim() || isNaN(s) || s < 0 || s > 10) return; save(d => ({ ...d, courses: [...d.courses, { id: uid(), name: f.name.trim(), credits: Math.max(1, parseInt(f.credits, 10) || 1), score: s }] })); setF({ name: "", credits: f.credits, score: "" }); }}>
          <input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Tên môn" />
          <input value={f.credits} onChange={e => setF({ ...f, credits: e.target.value })} type="number" min="1" max="10" className="sm" title="Số tín chỉ" />
          <input value={f.score} onChange={e => setF({ ...f, score: e.target.value })} placeholder="Điểm /10" className="sm" inputMode="decimal" />
          <button className="e-btn primary">Thêm</button>
        </form>
        {courses.length > 0 ? (
          <table className="st-table">
            <thead><tr><th>Môn</th><th>TC</th><th>Hệ 10</th><th>Chữ</th><th>Hệ 4</th><th /></tr></thead>
            <tbody>{courses.map(c => { const [, l, p] = grade(c.score); return <tr key={c.id}><td>{c.name}</td><td>{c.credits}</td><td>{c.score}</td><td><span className={`st-letter l-${l[0]}`}>{l}</span></td><td>{p}</td><td><button aria-label={`Xoá ${c.name}`} onClick={() => save(d => ({ ...d, courses: d.courses.filter(x => x.id !== c.id) }))}>×</button></td></tr>; })}</tbody>
          </table>
        ) : <div className="st-empty">Nhập các môn đã có điểm – ONTA quy đổi sang thang chữ và hệ 4.</div>}
        {stats && (
          <div className="st-target">
            <span>Muốn đạt GPA</span><input value={target.gpa} onChange={e => setTarget({ ...target, gpa: e.target.value })} className="sm" aria-label="GPA mục tiêu" />
            <span>với</span><input value={target.left} onChange={e => setTarget({ ...target, left: e.target.value })} className="sm" aria-label="Tín chỉ còn lại" /><span>tín chỉ còn lại →</span>
            <b className={need > 4 ? "bad" : need <= 0 ? "ok" : ""}>{need === null || isNaN(need) ? "—" : need > 4 ? "Không thể đạt" : need <= 0 ? "Đã chắc chắn đạt" : `cần trung bình ${need.toFixed(2)}/4`}</b>
          </div>
        )}
      </>}
    </Card>
  );
}

function Goals({ data, save }) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(false);
  const goals = data.goals || [];
  const done = goals.filter(g => g.done).length;
  const pct = goals.length ? Math.round((done / goals.length) * 100) : 0;
  const add = e => { e.preventDefault(); if (text.trim()) { save(d => ({ ...d, goals: [...(d.goals || []), { id: uid(), text: text.trim(), done: false }] })); setText(""); } };
  return (
    <Card className="sg-goals" title={<Head icon="target">Mục tiêu học tập</Head>} actions={<button className="sg-pen" aria-label="Sửa mục tiêu" onClick={() => setEditing(x => !x)}><Glyph name="pen" size={15} /></button>}>
      <div className="sg-goal">
        <img src="/art/books.png" alt="" />
        <div><b>Hoàn thành kế hoạch học kỳ này!</b><span className="wk-prog"><span className="dh-bar"><i style={{ width: `${pct}%` }} /></span><small>{pct}%</small></span></div>
        <ul>
          {goals.map(g => (
            <li key={g.id} className={g.done ? "on" : ""}>
              <label><input type="checkbox" checked={g.done} onChange={() => save(d => ({ ...d, goals: d.goals.map(x => (x.id === g.id ? { ...x, done: !x.done } : x)) }))} /><span>{g.text}</span></label>
              {editing && <button aria-label={`Xoá ${g.text}`} onClick={() => save(d => ({ ...d, goals: d.goals.filter(x => x.id !== g.id) }))}>×</button>}
            </li>
          ))}
          {!goals.length && !editing && <li><small>Chưa có mục tiêu. Bấm biểu tượng bút để thêm.</small></li>}
          {editing && <li><form onSubmit={add}><input value={text} onChange={e => setText(e.target.value)} placeholder="Thêm mục tiêu" aria-label="Thêm mục tiêu" /><button aria-label="Thêm">＋</button></form></li>}
        </ul>
      </div>
    </Card>
  );
}

export default function StudyPage() {
  const { user, myTasks, projects, notify, mode, backend } = useApp();
  const [data, save] = useStudyStore(user.id, mode === "demo", backend, notify);
  const [adding, setAdding] = useState(false);
  const [sheet, setSheet] = useState(null);
  const open = myTasks.filter(t => !isDone(t));
  const today = todayStr();
  const offset = (new Date(`${today}T00:00:00`).getDay() + 6) % 7;
  const from = addDays(today, -offset);
  const inRange = (a, b) => data.sessions.filter(s => s.date >= a && s.date <= b);
  const sum = list => list.reduce((a, s) => a + s.min, 0);
  const now = inRange(from, addDays(from, 6));
  const mins = sum(now);
  const prev = sum(inRange(addDays(from, -7), addDays(from, -1)));
  const delta = prev ? Math.round(((mins - prev) / prev) * 100) : null;
  const days = WEEK.map((_, i) => addDays(from, i));
  const byDay = days.map(d => (d > today ? null : Math.round(sum(data.sessions.filter(s => s.date === d)) / 6) / 10));
  const hasDay = d => data.sessions.some(s => s.date === d);
  let streak = 0;
  for (let d = hasDay(today) ? today : addDays(today, -1); hasDay(d); d = addDays(d, -1)) streak++;
  const stats = gpaOf(data.courses);
  const firstName = user.name.replace(/\(.*?\)/g, "").trim().split(/\s+/).pop();
  const main = projects.filter(p => roleOf(p, user.id) !== "teacher").sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)))[0];
  const group = tab => () => navigate(main ? `/projects/${main.id}?tab=${tab}` : "/projects");
  const TOOLS = [
    ["note", "Ghi chú thông minh", () => setSheet("notes"), "blue"],
    ["layers", "Flashcard", () => setSheet("cards"), "green"],
    ["calendar", "Lịch ôn tập (Spaced)", () => setAdding(true), "violet"],
    ["doc", "Ngân hàng đề thi", group("study"), "blue"],
    ["map", "Sơ đồ tư duy", () => setSheet("mind"), "violet"],
    ["book", "Tài liệu tham khảo", () => navigate("/docs"), "blue"]
  ];
  const upcoming = open.filter(t => t.dueDate && t.dueDate >= today).slice(0, 3);
  const nearest = [...data.exams].filter(e => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
  const tip = nearest ? `Dành 25 phút ôn “${nearest.subject}” hôm nay, còn ${daysUntil(nearest.date)} ngày nữa là thi.` : upcoming[0] ? `Dành 25 phút cho “${upcoming[0].title}” để tránh sát hạn nộp.` : "Dành 25 phút ôn lại kiến thức tuần này để nhớ lâu hơn.";

  return (
    <div className="dh sg">
      {sheet && <StudySheet kind={sheet} data={data} save={save} onClose={() => setSheet(null)} />}
      <div className="dh-main">
        <PageTop art="hero-study" title={`Xin chào, ${firstName}! 👋`} text="Cùng ONTA học tập hiệu quả và đạt mục tiêu học tập nhé!"><span className="sg-chip"><Glyph name="book" size={14} />Tiện ích học tập</span></PageTop>
        <div className="dh-stats">
          <StatTile icon="check" tone="blue" value={now.length} label="phiên học tuần này" />
          <StatTile icon="clock" tone="orange" value={`${hours(mins)} giờ`} label="đã học" />
          <StatTile icon="chart" tone="green" value={delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta}%`} label="so với tuần trước" />
          <StatTile icon="star" tone="violet" value={stats ? `${stats.g4.toFixed(1).replace(".", ",")} / 4,0` : "—"} label="GPA hiện tại" />
        </div>
        <div className="sg-two">
          <Focus save={save} tasks={open} notify={notify} />
          <Gpa data={data} save={save} />
        </div>
        <div className="sg-two">
          <Card title={<Head icon="calendar">Phiên học sắp tới</Head>} actions={<SeeAll onClick={() => navigate("/calendar")}>Xem lịch học</SeeAll>}>
            <div className="sg-next">
              {upcoming.length ? upcoming.map((t, i) => (
                <div key={t.kind + t.id}>
                  <i className={i === 0 ? "on" : ""}>{i === 0 && <Glyph name="play" size={13} />}</i>
                  <span><b>{formatDate(t.dueDate)}</b><small>{t.title}</small></span>
                  <em className={i === 0 ? "hot" : ""}>{dueLabel(t.dueDate)}</em>
                </div>
              )) : <p className="td-muted">Chưa có buổi học nào sắp tới. Lên lịch ôn từ thẻ Kỳ thi.</p>}
            </div>
          </Card>
          <Card title={<Head icon="chart" tone="violet">Thống kê học tập</Head>} actions={<span className="sg-range">Tuần này</span>}>
            <div className="sg-kpis">
              <div className="blue"><Glyph name="clock" size={16} /><span><b>{hours(mins)} giờ</b><small>Tổng thời gian học</small></span></div>
              <div className="green"><Glyph name="check" size={16} /><span><b>{now.length}</b><small>Phiên học</small></span></div>
              <div className="violet"><Glyph name="target" size={16} /><span><b>{streak} ngày</b><small>Chuỗi học liên tiếp</small></span></div>
            </div>
            <Trend values={byDay} labels={WEEK} unit=" g" />
          </Card>
        </div>
        <div className="sg-low">
          <Goals data={data} save={save} />
          <section className="dh-tip">
            <b>Gợi ý hôm nay 💡</b>
            <p>{tip}</p>
            <div className="dh-tip-f"><button className="btn btn-outline btn-small" onClick={() => document.querySelector(".sg-focus")?.scrollIntoView({ behavior: "smooth", block: "center" })}>Bắt đầu ngay →</button><img src="/art/tip.png" alt="" /></div>
          </section>
        </div>
      </div>
      <aside className="dh-side">
        <Exams data={data} save={save} adding={adding} setAdding={setAdding} week={{ from, mins }} />
        <Card title={<Head icon="target" tone="violet">Công cụ học tập nhanh</Head>}>
          <div className="sg-tools">
            {TOOLS.map(([icon, label, go, tone]) => <button key={label} className={tone} onClick={go}><Glyph name={icon} size={24} stroke={1.8} /><span>{label}</span></button>)}
          </div>
        </Card>
      </aside>
    </div>
  );
}
