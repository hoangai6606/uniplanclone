// Góc học tập – tiện ích riêng của Education: hẹn giờ tập trung (Pomodoro), đếm ngược kỳ thi, tính GPA.
// Dữ liệu cá nhân, lưu trên trình duyệt theo từng tài khoản.
import { createPortal } from "react-dom";
import { setFocusing } from "../lib/focus.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { isDone } from "../lib/task.js";
import { todayStr, addDays, daysUntil, formatShort } from "../lib/date.js";
import { planDates } from "../lib/studyPlan.js";

const MODES = { focus: { label: "Tập trung", min: 25 }, short: { label: "Nghỉ ngắn", min: 5 }, long: { label: "Nghỉ dài", min: 15 } };

function useStudyStore(userId) {
  const key = `onta_study_${userId}`;
  const [data, setData] = useState(() => {
    try { return { sessions: [], exams: [], courses: [], ...JSON.parse(localStorage.getItem(key) || "{}") }; } catch { return { sessions: [], exams: [], courses: [] }; }
  });
  const save = fn => setData(d => { const next = fn(d); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* bỏ qua */ } return next; });
  return [data, save];
}

const uid = () => Math.random().toString(36).slice(2, 9);

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach(t => { const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0.2, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2); });
  } catch { /* không có âm thanh */ }
}

function Focus({ data, save, tasks, notify }) {
  const [mode, setMode] = useState("focus");
  const [left, setLeft] = useState(MODES.focus.min * 60);
  const [running, setRunning] = useState(false);
  const [label, setLabel] = useState("");
  const [round, setRound] = useState(0);
  const [shrunk, setShrunk] = useState(false);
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
  const r = 108, c = 2 * Math.PI * r;
  const today = todayStr();
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const minsOn = d => data.sessions.filter(s => s.date === d).reduce((a, s) => a + s.min, 0);
  const max = Math.max(25, ...days.map(minsOn));
  let streak = 0;
  for (let d = minsOn(today) ? today : addDays(today, -1); minsOn(d) > 0; d = addDays(d, -1)) streak++;

  return (
    <section className="st-card st-focus">
      {running && !shrunk && createPortal(
        <div className="fx-mode" role="dialog" aria-label="Chế độ tập trung">
          <small>{MODES[mode].label}</small>
          <b>{String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}</b>
          {label && <p>{label}</p>}
          <div>
            <button onClick={toggle}>Tạm dừng</button>
            <button onClick={() => setShrunk(true)}>Thu nhỏ</button>
          </div>
        </div>, document.body)}
      <div className="st-card-h"><div><span className="st-eyebrow">Hẹn giờ tập trung</span><h2>Pomodoro</h2></div><span className="st-streak" title="Số ngày liên tiếp có học">🔥 {streak} ngày</span></div>
      <div className="st-modes">{Object.entries(MODES).map(([id, m]) => <button key={id} className={mode === id ? "on" : ""} onClick={() => pick(id)}>{m.label} · {m.min}′</button>)}</div>
      <div className={`st-timer ${mode}`}>
        <svg viewBox="0 0 240 240"><circle cx="120" cy="120" r={r} className="bg" /><circle cx="120" cy="120" r={r} className="fg" strokeDasharray={`${(left / total) * c} ${c}`} transform="rotate(-90 120 120)" /></svg>
        <div><b>{String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}</b><small>{running ? MODES[mode].label + "…" : "Sẵn sàng"}</small></div>
      </div>
      <select className="st-label" value={label} onChange={e => setLabel(e.target.value)}>
        <option value="">Đang học gì? (không bắt buộc)</option>
        {tasks.map(t => <option key={t.id} value={t.title}>{t.title}</option>)}
      </select>
      <div className="st-ctrl">
        <button className="e-btn primary" onClick={toggle}>{running ? "Tạm dừng" : left < total ? "Tiếp tục" : "Bắt đầu"}</button>
        <button className="e-btn ghost" onClick={() => pick(mode)}>Đặt lại</button>
      </div>
      <div className="st-week">
        {days.map(d => <div key={d} className={d === today ? "today" : ""}><span style={{ height: `${(minsOn(d) / max) * 100}%` }} title={`${minsOn(d)} phút`} /><small>{formatShort(d).slice(0, 5)}</small></div>)}
      </div>
      <p className="st-foot">Hôm nay <b>{minsOn(today)} phút</b> · Tuần này <b>{days.reduce((a, d) => a + minsOn(d), 0)} phút</b> · {data.sessions.length} phiên đã hoàn thành</p>
    </section>
  );
}

function ReviewPlanner({ exam, onDone, onCancel }) {
  const { backend, user, notify } = useApp();
  const days = daysUntil(exam.date);
  const [n, setN] = useState(Math.min(days, 4));
  const [hours, setHours] = useState(2);
  const [busy, setBusy] = useState(false);
  const dates = planDates(exam.date, n);
  const create = async () => {
    setBusy(true);
    try {
      for (const [i, dueDate] of dates.entries()) {
        await backend.addPersonal(user.id, { title: `Ôn ${exam.subject} – buổi ${i + 1}/${dates.length}`, type: "Ôn thi", level: i === dates.length - 1 ? "Khó" : "Vừa", dueDate, hours });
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
        <label>Giờ mỗi buổi <select value={hours} onChange={e => setHours(+e.target.value)}>{[1, 2, 3].map(x => <option key={x}>{x}</option>)}</select></label>
      </div>
      <div className="st-plan-list">{dates.map((d, i) => <span key={i}><em>{formatShort(d)}</em>Buổi {i + 1}{i === dates.length - 1 ? " · tổng ôn" : ""}</span>)}</div>
      <p className="st-plan-note">Mỗi buổi thành một deadline “Ôn thi” – hiện trong Việc của tôi, Lịch và chọn được trong Pomodoro.</p>
      <div className="st-ctrl"><button className="e-btn primary" disabled={busy} onClick={create}>{busy ? "Đang tạo…" : `Tạo ${dates.length} buổi ôn`}</button><button className="e-btn ghost" onClick={onCancel}>Huỷ</button></div>
    </div>
  );
}

function Exams({ data, save, tasks }) {
  const [f, setF] = useState({ subject: "", date: "", room: "" });
  const [planning, setPlanning] = useState(null);
  const exams = [...data.exams].filter(e => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  const groupDue = tasks.filter(t => t.dueDate && daysUntil(t.dueDate) >= 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 3);
  return (
    <section className="st-card">
      <div className="st-card-h"><div><span className="st-eyebrow">Mùa thi</span><h2>Đếm ngược kỳ thi</h2></div></div>
      <form className="st-add" onSubmit={e => { e.preventDefault(); if (!f.subject.trim() || !f.date) return; save(d => ({ ...d, exams: [...d.exams, { id: uid(), ...f, subject: f.subject.trim() }] })); setF({ subject: "", date: "", room: "" }); }}>
        <input value={f.subject} onChange={e => setF({ ...f, subject: e.target.value })} placeholder="Môn thi – VD: Kinh tế vi mô" />
        <input type="date" value={f.date} min={todayStr()} onChange={e => setF({ ...f, date: e.target.value })} />
        <input value={f.room} onChange={e => setF({ ...f, room: e.target.value })} placeholder="Phòng / ca" className="sm" />
        <button className="e-btn primary">Thêm</button>
      </form>
      <div className="st-exams">
        {exams.map(e => {
          const n = daysUntil(e.date);
          return (
            <div key={e.id} className={`st-exam ${n <= 3 ? "hot" : n <= 10 ? "warm" : ""}`}>
              <div className="st-exam-n"><b>{n === 0 ? "Hôm nay" : n}</b>{n > 0 && <small>ngày</small>}</div>
              <div className="st-exam-t"><b>{e.subject}</b><small>{formatShort(e.date)}{e.room ? ` · ${e.room}` : ""}</small>
                {e.planned ? <span className="st-planned">✓ Đã có lịch ôn</span> : n > 0 && <button className="st-plan-btn" onClick={() => setPlanning(e)}>📅 Lên lịch ôn</button>}</div>
              <button title="Xoá" onClick={() => save(d => ({ ...d, exams: d.exams.filter(x => x.id !== e.id) }))}>×</button>
            </div>
          );
        })}
        {!exams.length && <div className="st-empty">Chưa có lịch thi. Thêm môn để ONTA đếm ngược – còn ≤ 3 ngày sẽ đổi màu đỏ.</div>}
      </div>
      {planning && <ReviewPlanner exam={planning} onCancel={() => setPlanning(null)} onDone={() => { save(d => ({ ...d, exams: d.exams.map(x => (x.id === planning.id ? { ...x, planned: true } : x)) })); setPlanning(null); }} />}
      {groupDue.length > 0 && <div className="st-due"><small>Hạn bài nhóm sắp tới</small>{groupDue.map(t => <div key={t.id}><span>{t.title}</span><em>{daysUntil(t.dueDate) === 0 ? "hôm nay" : `${daysUntil(t.dueDate)} ngày`}</em></div>)}</div>}
    </section>
  );
}

// Thang điểm tín chỉ phổ biến ở các trường đại học Việt Nam
const SCALE = [[8.5, "A", 4], [8, "B+", 3.5], [7, "B", 3], [6.5, "C+", 2.5], [5.5, "C", 2], [5, "D+", 1.5], [4, "D", 1], [0, "F", 0]];
const grade = s => SCALE.find(([min]) => s >= min);
const rank = g => (g >= 3.6 ? "Xuất sắc" : g >= 3.2 ? "Giỏi" : g >= 2.5 ? "Khá" : g >= 2 ? "Trung bình" : "Yếu");

function Gpa({ data, save }) {
  const [f, setF] = useState({ name: "", credits: "3", score: "" });
  const [target, setTarget] = useState({ gpa: "3.2", left: "30" });
  const courses = data.courses;
  const stats = useMemo(() => {
    const cr = courses.reduce((a, c) => a + c.credits, 0);
    if (!cr) return null;
    const g10 = courses.reduce((a, c) => a + c.score * c.credits, 0) / cr;
    const g4 = courses.reduce((a, c) => a + grade(c.score)[2] * c.credits, 0) / cr;
    return { cr, g10, g4 };
  }, [courses]);
  const need = stats && +target.left > 0 ? (+target.gpa * (stats.cr + +target.left) - stats.g4 * stats.cr) / +target.left : null;
  return (
    <section className="st-card st-gpa">
      <div className="st-card-h"><div><span className="st-eyebrow">Điểm số</span><h2>Tính GPA</h2></div>
        {stats && <div className="st-gpa-big"><b>{stats.g4.toFixed(2)}</b><small>/ 4 · {rank(stats.g4)}</small></div>}</div>
      <form className="st-add" onSubmit={e => { e.preventDefault(); const s = parseFloat(String(f.score).replace(",", ".")); if (!f.name.trim() || isNaN(s) || s < 0 || s > 10) return; save(d => ({ ...d, courses: [...d.courses, { id: uid(), name: f.name.trim(), credits: Math.max(1, parseInt(f.credits, 10) || 1), score: s }] })); setF({ name: "", credits: f.credits, score: "" }); }}>
        <input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Tên môn" />
        <input value={f.credits} onChange={e => setF({ ...f, credits: e.target.value })} type="number" min="1" max="10" className="sm" title="Số tín chỉ" />
        <input value={f.score} onChange={e => setF({ ...f, score: e.target.value })} placeholder="Điểm /10" className="sm" inputMode="decimal" />
        <button className="e-btn primary">Thêm</button>
      </form>
      {courses.length > 0 ? (
        <table className="st-table">
          <thead><tr><th>Môn</th><th>TC</th><th>Hệ 10</th><th>Chữ</th><th>Hệ 4</th><th /></tr></thead>
          <tbody>{courses.map(c => { const [, l, p] = grade(c.score); return <tr key={c.id}><td>{c.name}</td><td>{c.credits}</td><td>{c.score}</td><td><span className={`st-letter l-${l[0]}`}>{l}</span></td><td>{p}</td><td><button onClick={() => save(d => ({ ...d, courses: d.courses.filter(x => x.id !== c.id) }))}>×</button></td></tr>; })}</tbody>
          <tfoot><tr><td>Tổng</td><td>{stats.cr}</td><td>{stats.g10.toFixed(2)}</td><td /><td>{stats.g4.toFixed(2)}</td><td /></tr></tfoot>
        </table>
      ) : <div className="st-empty">Nhập các môn đã có điểm – ONTA quy đổi sang thang chữ và hệ 4.</div>}
      {stats && (
        <div className="st-target">
          <span>Muốn đạt GPA</span><input value={target.gpa} onChange={e => setTarget({ ...target, gpa: e.target.value })} className="sm" />
          <span>với</span><input value={target.left} onChange={e => setTarget({ ...target, left: e.target.value })} className="sm" /><span>tín chỉ còn lại →</span>
          <b className={need > 4 ? "bad" : need <= 0 ? "ok" : ""}>{need === null || isNaN(need) ? "—" : need > 4 ? "Không thể đạt" : need <= 0 ? "Đã chắc chắn đạt" : `cần trung bình ${need.toFixed(2)}/4`}</b>
        </div>
      )}
    </section>
  );
}

export default function StudyPage() {
  const { user, myTasks, notify } = useApp();
  const [data, save] = useStudyStore(user.id);
  const open = myTasks.filter(t => !isDone(t));
  return (
    <div className="st-grid">
      <Focus data={data} save={save} tasks={open} notify={notify} />
      <div className="st-col">
        <Exams data={data} save={save} tasks={open} />
        <Gpa data={data} save={save} />
      </div>
    </div>
  );
}
