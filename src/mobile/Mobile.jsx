// ONTA Education – giao diện điện thoại (≤ 760px) theo thiết kế 8 màn: Hôm nay, Việc, Nhóm, Chi tiết nhóm, Lịch, Tài liệu,
// Tiện ích học tập, Thêm. Dùng chung dữ liệu và hộp thoại với bản laptop (mở việc, nộp bài, báo khó khăn, Cứu tiến độ…),
// chỉ đổi cách trình bày cho gọn, dễ bấm bằng một tay. Laptop giữ nguyên giao diện cũ.
import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { Glyph, RowMenu, Donut, taskGlyph } from "../components/Glyph.jsx";
import { Avatar } from "../components/ui.jsx";
import { NotificationBell, AccountMenu, useNotifications } from "../components/Layout.jsx";
import { blockOf } from "../lib/blocking.js";
import { isDone, isOverdue, roleOf, memberName } from "../lib/task.js";
import { rescueState } from "../lib/rescueFlow.js";
import PushPrompt from "../components/PushPrompt.jsx";
import { todayStr, addDays, daysUntil } from "../lib/date.js";
import { pickNextTask } from "../lib/taskFlow.js";
import { PRIORITY } from "../lib/constants.js";
import { usePhone } from "../lib/usePhone.js";
import { linkKind } from "../lib/utils.js";
import { PendingJoins } from "../pages/Projects.jsx";
import { calendarEvents } from "../pages/CalendarPage.jsx";
import { AddMaterialModal, fileBadge } from "../pages/DocsPage.jsx";
import { Focus, Gpa, Exams, Goals, useStudyStore, gpaOf } from "../pages/StudyPage.jsx";
import { onTimeRate } from "../pages/MyTasks.jsx";
import { StudySheet } from "../components/StudyTools.jsx";
import TeacherPage from "../pages/TeacherPage.jsx";
import { SETUP_KINDS } from "../lib/setupCheck.js";
import { TEMPLATES } from "../lib/templates.js";
import { buildICS } from "../lib/ics.js";
import { downloadFile } from "../lib/utils.js";
import { useShowAdmin } from "../spaces/shared.jsx";
import { SPACES, setSpace } from "../lib/spaces.js";

/** Điện thoại → bản mobile; laptop (hoặc ?full=1 – "mở bản đầy đủ") → trang cũ. */
export function Responsive({ desk, mob }) {
  const phone = usePhone();
  const { query } = useRoute();
  return phone && !query.full ? mob : desk;
}

// ---------- Mảnh dùng chung ----------
const fmtDM = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
const MONTH = d => `Tháng ${Number(d.slice(5, 7))}, ${d.slice(0, 4)}`;
const WD = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const wdOf = d => WD[new Date(`${d}T00:00:00`).getDay()];
const firstNameOf = name => String(name || "").replace(/\(.*?\)/g, "").trim().split(/\s+/).pop() || "bạn";
const ICON_TONE = { slide: "red", sheet: "green", code: "green", book: "blue", calendar: "violet", doc: "violet" };

export function MHead({ title, back, sub, children }) {
  const goBack = () => (typeof back === "string" ? navigate(back) : typeof back === "function" ? back() : window.history.back());
  return (
    <header className="m-head">
      {back && <button className="m-ib" aria-label="Quay lại" onClick={goBack}><Glyph name="back" size={22} /></button>}
      <div className="m-head-t"><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      <div className="m-head-a">{children}</div>
    </header>
  );
}
const SearchBtn = () => <button className="m-ib" aria-label="Tìm kiếm" onClick={() => window.dispatchEvent(new Event("onta-search"))}><Glyph name="search" size={22} /></button>;

function MTabs({ items, value, onChange, label }) {
  return (
    <div className="m-tabs" role="tablist" aria-label={label}>
      {items.map(([id, text, n]) => <button key={id} role="tab" aria-selected={value === id} className={value === id ? "on" : ""} onClick={() => onChange(id)}>{text}{n !== undefined ? ` (${n})` : ""}</button>)}
    </div>
  );
}
const Bar = ({ pct, tone = "" }) => <span className={`m-bar ${tone}`}><i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></span>;
const Empty = ({ title, text, children }) => <div className="m-empty"><b>{title}</b>{text && <p>{text}</p>}{children && <div className="m-empty-a">{children}</div>}</div>;

function pctOf(t, forecasts) {
  if (isDone(t)) return 100;
  if (t.kind === "personal") return 0;
  return Math.round((forecasts?.[t.projectId]?.tasks?.[t.id]?.progress || 0) * 100);
}

/** Nhãn trạng thái của một việc: ưu tiên điều người làm cần biết (cần sửa, bị chặn bởi đầu vào, quá hạn…). */
export function chipOf(t) {
  if (isDone(t)) return ["ok", t.kind === "personal" ? "Xong" : "Đã duyệt"];
  if (t.deferred) return ["gray", "Tạm gác"];
  if (t.status === "submitted") return ["info", "Chờ duyệt"];
  if (t.status === "changes") return ["bad", "Cần sửa"];
  const b = t.kind === "personal" ? null : blockOf(t.id);
  if (b?.blocked && b.level === "blocked" && b.note?.state !== "can_work") return ["warn", b.waiting.every(x => x.state === "submitted") ? "Đầu vào chờ duyệt" : "Bị chặn bởi đầu vào"];
  if (t.dueDate && daysUntil(t.dueDate) < 0) return ["bad", b?.lateByInput ? "Đầu vào đến muộn" : "Quá hạn"];
  if (t.status === "help") return ["violet", "Cần hỗ trợ"];
  if (t.dueDate && daysUntil(t.dueDate) <= 1) return ["warn", "Sắp đến hạn"];
  if (t.status === "doing") return ["blue", "Đang làm"];
  return ["gray", t.kind === "personal" ? "Cá nhân" : "Chưa làm"];
}

function useOpenTask() {
  const { openModal, projects } = useApp();
  return (t, extra = {}) => {
    if (t.kind === "personal") return;
    const p = projects.find(x => x.id === t.projectId);
    if (extra.doc && (p?.doc?.sections || []).some(s => s.taskId === t.id)) return navigate(`/bai-nhom/${t.projectId}?sec=${t.id}`);
    openModal("taskDetail", { projectId: t.projectId, taskId: t.id, ...(extra.stuck ? { stuck: true } : {}) });
  };
}

function TaskIco({ t }) {
  const [name] = taskGlyph(t);
  return <i className={`m-ti ${ICON_TONE[name] || "blue"}`}><Glyph name={name} size={20} /></i>;
}

/** Một dòng việc như thiết kế: ô tròn, biểu tượng, tên, nhóm · hạn, nhãn trạng thái + thanh tiến độ, nút ⋯. */
function TaskRow({ t, sub, compact }) {
  const { forecasts, actions } = useApp();
  const open = useOpenTask();
  const done = isDone(t);
  const pct = pctOf(t, forecasts);
  const [tone, label] = chipOf(t);
  const personal = t.kind === "personal";
  const menu = personal
    ? [[done ? "Mở lại" : "Đánh dấu xong", () => actions.togglePersonal(t)], ["Xoá", () => { if (window.confirm("Xoá việc cá nhân này?")) actions.deletePersonal(t.id); }, true]]
    : [["Mở chi tiết", () => open(t)], !done && t.status !== "submitted" && ["Tôi đang gặp khó khăn", () => open(t, { stuck: true })], ["Mở nhóm", () => navigate(`/projects/${t.projectId}?tab=list`)]];
  return (
    <div className={`m-task ${done ? "done" : ""} ${personal ? "" : "go"}`} onClick={() => open(t)}>
      <button className={`m-check ${done ? "on" : ""}`} aria-label={personal ? (done ? "Mở lại việc" : "Đánh dấu xong") : `Mở ${t.title}`} onClick={e => { e.stopPropagation(); personal ? actions.togglePersonal(t) : open(t); }}>{done && <Glyph name="check" size={14} stroke={3} />}</button>
      <TaskIco t={t} />
      <div className="m-task-b">
        <b>{t.title}</b>
        <small>{sub ?? (personal ? "Cá nhân" : t.projectName)}{t.dueDate ? ` · ${fmtDM(t.dueDate)}` : " · chưa có hạn"}</small>
        {!compact && <div className="m-task-f"><em className={`m-chip ${tone}`}>{label}</em>{!personal && <><Bar pct={pct} tone={tone === "bad" ? "bad" : ""} /><span className="m-pct">{pct}%</span></>}</div>}
      </div>
      <RowMenu items={menu} />
    </div>
  );
}

// Minh hoạ đầu thẻ nhóm: hình khối đơn giản (sách, laptop, cây) – không dùng ảnh người
const ARTS = [["#e3edff", "#c7d9ff", "#2563eb"], ["#e6f7ef", "#c4ecd6", "#16a34a"], ["#fff1e2", "#fed7aa", "#ea580c"], ["#f1ebff", "#ddd0ff", "#7c3aed"], ["#ffe9f0", "#fbcfe0", "#db2777"]];
function GroupArt({ seed = "", tall }) {
  const n = [...String(seed)].reduce((a, c) => a + c.charCodeAt(0), 0);
  const [bg, mid, ink] = ARTS[n % ARTS.length];
  return (
    <svg className={`m-art ${tall ? "tall" : ""}`} viewBox="0 0 320 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="320" height="110" fill={bg} />
      <circle cx="40" cy="20" r="46" fill={mid} opacity=".55" />
      <circle cx="290" cy="96" r="54" fill={mid} opacity=".5" />
      <rect x="170" y="34" width="92" height="56" rx="6" fill="#fff" stroke={ink} strokeOpacity=".35" />
      <rect x="178" y="42" width="76" height="40" rx="3" fill={mid} />
      <path d="M160 92h112l-8 8h-96z" fill={ink} opacity=".35" />
      <rect x="62" y="74" width="70" height="12" rx="3" fill={ink} opacity=".55" />
      <rect x="68" y="62" width="62" height="12" rx="3" fill={mid} />
      <rect x="58" y="86" width="80" height="12" rx="3" fill={ink} opacity=".3" />
      <path d="M290 60c-14-4-20-20-14-32 12 4 18 18 14 32zM292 62c4-16 18-24 30-20-4 14-18 22-30 20z" fill="#22c55e" opacity=".55" />
      <rect x="284" y="60" width="12" height="20" rx="3" fill={ink} opacity=".25" />
    </svg>
  );
}

function groupHealth(p, tasks, fc, today) {
  if (fc?.finish && !fc.onTrack) return ["bad", `Dự kiến trễ ${-fc.slack} ngày`];
  const issues = tasks.filter(t => { const s = rescueState(t, today); return s && s !== "fixing"; }).length;
  if (issues) return ["warn", "Cần chú ý"];
  return ["ok", "Ổn định"];
}

// =================== 1. Hôm nay ===================
export function MToday() {
  const { user, projects, myTasks, projectsLoaded, tasksByProject, forecasts, openModal } = useApp();
  const notes = useNotifications();
  const open = useOpenTask();
  const today = todayStr();
  if (projects.length && projects.every(p => roleOf(p, user.id) === "teacher")) return <TeacherPage />;
  const first = firstNameOf(user.name);
  const head = (
    <header className="m-head m-home-head">
      <button className="m-logo" onClick={() => navigate("/app/education")} aria-label="ONTA Education – Hôm nay">
        <svg viewBox="0 0 40 40" width="34" height="34" aria-hidden="true"><path d="M20 6L2 15l18 9 18-9z" fill="#1e3a8a" /><path d="M9 21v8c3.2 3.4 7 5 11 5s7.8-1.6 11-5v-8l-11 5.5z" fill="#2563eb" /><path d="M36 16v9" stroke="#1e3a8a" strokeWidth="2.4" strokeLinecap="round" /></svg>
        <span><b>ONTA</b><small>Education</small></span>
      </button>
      <div className="m-head-a"><NotificationBell /><AccountMenu /></div>
    </header>
  );

  if (projectsLoaded && !projects.length && !myTasks.length) {
    return (
      <div className="m-page">
        {head}
        <section className="m-hello"><h2>Chào {first}! 👋</h2><p>Bắt đầu bài nhóm đầu tiên trên ONTA.</p></section>
        <section className="m-card m-welcome">
          <ol>
            <li><b>Tạo nhóm</b> – bạn là nhóm trưởng, ONTA gợi ý sẵn việc theo loại bài.</li>
            <li><b>Mời bạn</b> bằng mã 6 ký tự.</li>
            <li><b>Giao việc – làm – bàn giao</b>, mọi hạn hiện ở Hôm nay.</li>
          </ol>
          <div className="m-empty-a"><button className="m-btn" onClick={() => openModal("project")}>＋ Tạo nhóm</button><button className="m-btn line" onClick={() => openModal("join")}>Nhập mã nhóm</button></div>
        </section>
      </div>
    );
  }

  const urgent = notes.filter(i => i.tier === "urgent" || i.tier === "action");
  const openList = myTasks.filter(t => !isDone(t));
  const live = openList.filter(t => t.status !== "submitted");
  const todayN = live.filter(t => t.dueDate && t.dueDate <= today).length;
  const soonN = live.filter(t => t.dueDate && t.dueDate > today && daysUntil(t.dueDate) <= 3).length;
  const doneN = myTasks.filter(isDone).length;
  const next = pickNextTask(myTasks, today);
  const t = next?.task;
  const pct = t ? pctOf(t, forecasts) : 0;
  const leaderIssues = projects.filter(p => roleOf(p, user.id) === "leader").map(p => ({ p, n: (tasksByProject[p.id] || []).filter(x => { const s = rescueState(x, today); return s && s !== "fixing"; }).length })).filter(x => x.n);
  const upcoming = [
    ...projects.filter(p => roleOf(p, user.id) !== "teacher" && p.deadline && p.deadline >= today).map(p => ({ id: `p${p.id}`, d: p.deadline, t: `Hạn nộp: ${p.name}`, s: p.course || "Deadline chung của nhóm", tag: "Quan trọng", go: () => navigate(`/projects/${p.id}?tab=list`) })),
    ...live.filter(x => x.dueDate && x.dueDate >= today).map(x => ({ id: x.kind + x.id, d: x.dueDate, t: x.title, s: x.kind === "group" ? x.projectName : "Việc cá nhân", tag: daysUntil(x.dueDate) <= 2 ? "Sắp đến hạn" : "", go: () => (x.kind === "group" ? open(x) : navigate("/tasks?filter=personal")) }))
  ].sort((a, b) => a.d.localeCompare(b.d)).slice(0, 3);
  const line = urgent.length ? `Hôm nay có ${urgent.length} việc cần bạn chú ý.` : todayN ? `Hôm nay có ${todayN} việc đến hạn.` : "Không có việc gấp – làm tiếp việc đang dở nhé.";

  return (
    <div className="m-page">
      {head}
      <section className="m-hello"><h2>Chào {first}! 👋</h2><p>{line}</p></section>
      <PushPrompt />

      {t ? (
        <section className="m-continue" aria-label="Tiếp tục làm">
          <h3>Tiếp tục làm</h3>
          <div className="m-cont-card" onClick={() => open(t)}>
            <TaskIco t={t} />
            <span className="m-cont-t"><b>{t.title}</b><small>{t.projectName}{t.dueDate ? ` · Hạn ${fmtDM(t.dueDate)}` : ""}</small></span>
            <button className="m-play" aria-label="Làm tiếp việc này" onClick={e => { e.stopPropagation(); open(t, { doc: true }); }}><Glyph name="play" size={18} /></button>
            <div className="m-cont-f"><Bar pct={pct} tone="ok" /><span>{pct}%</span></div>
          </div>
          <p className="m-cont-why">{next.why}{t.status !== "help" && <> · <button className="m-link" onClick={() => open(t, { stuck: true })}>Gặp khó khăn?</button></>}</p>
        </section>
      ) : (
        <section className="m-continue empty" aria-label="Tiếp tục làm">
          <h3>Tiếp tục làm</h3>
          <div className="m-cont-card"><span className="m-cont-t"><b>Bạn chưa có việc đang làm</b><small>{projects.length ? "Khi nhóm trưởng giao việc, việc sẽ hiện ở đây." : "Tạo nhóm hoặc nhập mã để nhận việc."}</small></span></div>
        </section>
      )}

      {urgent.length > 0 && (
        <section className="m-card m-attn" aria-label="Cần chú ý">
          <div className="m-sec-h"><h3>Cần chú ý</h3><em className="m-chip bad">{urgent.length}</em></div>
          {urgent.slice(0, 3).map(i => (
            <button key={i.id} className={`m-attn-row t-${i.tier}`} onClick={() => navigate(i.go)}>
              <span><b>{i.title}</b>{i.meta && <small>{i.meta}</small>}</span><Glyph name="arrow" size={16} />
            </button>
          ))}
          {urgent.length > 3 && <small className="m-mute">Còn {urgent.length - 3} mục khác – bấm chuông để xem.</small>}
        </section>
      )}

      {leaderIssues.map(({ p, n }) => (
        <button key={p.id} className="m-rescue" onClick={() => navigate(`/projects/${p.id}?tab=rescue`)}>
          <i><Glyph name="life" size={20} /></i><span><b>Cứu tiến độ · {p.name}</b><small>{n} việc cần bạn điều phối</small></span><Glyph name="arrow" size={16} />
        </button>
      ))}

      <section aria-label="Tổng quan nhanh">
        <h3 className="m-h3">Tổng quan nhanh</h3>
        <div className="m-quick">
          <button onClick={() => navigate("/tasks?filter=today")}><b className="blue">{todayN}</b><small>Việc hôm nay</small></button>
          <button className={soonN ? "warn" : ""} onClick={() => navigate("/tasks?filter=soon")}><b className="red">{soonN}</b><small>Sắp đến hạn</small></button>
          <button onClick={() => navigate("/tasks?filter=done")}>{doneN ? <b className="green">{doneN}</b> : <b className="green"><Glyph name="check" size={22} stroke={3} /></b>}<small>Đã hoàn thành</small></button>
        </div>
      </section>

      <section aria-label="Sắp tới">
        <div className="m-sec-h"><h3 className="m-h3">Sắp tới</h3><button className="m-link" onClick={() => navigate("/calendar")}>Xem tất cả →</button></div>
        <div className="m-card m-dates">
          {upcoming.length ? upcoming.map(x => (
            <button key={x.id} className="m-date" onClick={x.go}>
              <i className={daysUntil(x.d) <= 2 ? "hot" : ""}><b>{x.d.slice(8, 10)}</b><small>TH{Number(x.d.slice(5, 7))}</small></i>
              <span><b>{x.t}</b><small>{x.s}</small></span>
              {x.tag && <em className={`m-chip ${x.tag === "Quan trọng" ? "violet" : "warn"}`}>{x.tag}</em>}
            </button>
          )) : <p className="m-mute">Không có hạn nào sắp tới.</p>}
        </div>
      </section>
    </div>
  );
}

// =================== 2. Việc của tôi ===================
const soonIn = t => t.dueDate && t.dueDate > todayStr() && daysUntil(t.dueDate) <= 3;
const liveT = t => !isDone(t) && t.status !== "submitted";
const MFILTERS = [
  ["all", "Tất cả", () => true, true],
  ["open", "Cần làm", liveT, true],
  ["submitted", "Chờ duyệt", t => t.status === "submitted" && !isDone(t), true],
  ["overdue", "Quá hạn", t => liveT(t) && isOverdue(t), true],
  ["done", "Đã xong", t => isDone(t), true],
  ["personal", "Cá nhân", t => t.kind === "personal", true],
  ["today", "Hôm nay", t => liveT(t) && t.dueDate && t.dueDate <= todayStr()],
  ["soon", "Sắp đến hạn", t => liveT(t) && soonIn(t)],
  ["need", "Cần xử lý", t => !isDone(t) && (["changes", "help"].includes(t.status) || (isOverdue(t) && t.status !== "submitted"))],
  ["doing", "Đang làm", t => t.status === "doing"],
  ["changes", "Cần sửa", t => t.status === "changes"]
];
export function MTasks() {
  const { myTasks, projects, tasksByProject, user, openModal } = useApp();
  const { query } = useRoute();
  const filter = MFILTERS.some(f => f[0] === query.filter) ? query.filter : "all";
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [showFilter, setShowFilter] = useState(false);
  const [group, setGroup] = useState("");
  const [prio, setPrio] = useState("");
  const fn = MFILTERS.find(f => f[0] === filter)[2];
  const term = q.trim().toLowerCase();
  const list = myTasks.filter(t => fn(t) && (!group || t.projectId === group || (group === "personal" && t.kind === "personal")) && (!prio || (t.priority || "medium") === prio) && (!term || `${t.title} ${t.projectName} ${t.expectedOutput || ""}`.toLowerCase().includes(term)))
    .sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || String(a.dueDate || "9").localeCompare(String(b.dueDate || "9")));
  const tabs = MFILTERS.filter(f => f[3] || f[0] === filter).map(([id, label, f]) => [id, label, myTasks.filter(f).length]);
  const go = id => navigate(id === "all" ? "/tasks" : `/tasks?filter=${id}`, { replace: true });
  const offers = projects.flatMap(p => (tasksByProject[p.id] || []).filter(t => t.rescue?.proposal?.to === user.id && t.rescue.state === "handover_wait").map(t => ({ p, t })));
  const groups = projects.filter(p => roleOf(p, user.id) !== "teacher");
  const filtered = group || prio;
  return (
    <div className="m-page">
      <MHead title="Việc của tôi">
        <button className={`m-ib ${searching ? "on" : ""}`} aria-label="Tìm trong việc của tôi" onClick={() => { setSearching(s => !s); setQ(""); }}><Glyph name="search" size={22} /></button>
        <button className={`m-ib ${showFilter || filtered ? "on" : ""}`} aria-label="Lọc theo nhóm và ưu tiên" onClick={() => setShowFilter(s => !s)}><Glyph name="filter" size={22} />{filtered && <i className="m-dot" />}</button>
      </MHead>
      {searching && <input className="m-search" autoFocus type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm tên việc, nhóm…" aria-label="Tìm việc" />}
      {showFilter && (
        <div className="m-card m-filter">
          <label>Nhóm<select value={group} onChange={e => setGroup(e.target.value)}><option value="">Tất cả nhóm</option>{groups.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="personal">Việc cá nhân</option></select></label>
          <label>Ưu tiên<select value={prio} onChange={e => setPrio(e.target.value)}><option value="">Mọi mức</option>{Object.entries(PRIORITY).map(([id, p]) => <option key={id} value={id}>{p.label}</option>)}</select></label>
          {filtered && <button className="m-link" onClick={() => { setGroup(""); setPrio(""); }}>Bỏ lọc</button>}
        </div>
      )}
      <MTabs items={tabs} value={filter} onChange={go} label="Lọc việc" />
      {offers.map(({ p, t }) => (
        <button key={t.id} className="m-offer" onClick={() => openModal("taskDetail", { projectId: p.id, taskId: t.id })}>
          <b>Đề nghị bạn tiếp nhận “{t.title}”</b><small>{memberName(p, t.rescue.proposal.by)} đề xuất · {p.name} · xem phần đã làm rồi đồng ý hoặc từ chối</small>
        </button>
      ))}
      <div className="m-list">
        {list.length ? list.map(t => <TaskRow key={t.kind + t.id} t={t} />)
          : myTasks.length ? <Empty title="Không có việc nào ở mục này" text={term || filtered ? "Thử bỏ tìm kiếm hoặc bộ lọc." : "Chọn mục khác ở trên để xem."} />
            : <Empty title="Bạn chưa có việc nào" text="Việc nhóm trưởng giao và việc cá nhân bạn tự thêm sẽ hiện ở đây.">
              <button className="m-btn" onClick={() => openModal("deadline")}>＋ Thêm việc cá nhân</button>
              {!projects.length && <button className="m-btn line" onClick={() => navigate("/projects")}>Tạo / vào nhóm</button>}
            </Empty>}
      </div>
      <button className="m-fab" aria-label="Thêm việc cá nhân / deadline" title="Thêm việc cá nhân / deadline" onClick={() => openModal("deadline")}>＋</button>
    </div>
  );
}

// =================== 3. Nhóm của tôi ===================
export function MGroups() {
  const { user, projects, tasksByProject, forecasts, dissolvedProjects, openModal, actions } = useApp();
  const [tab, setTab] = useState("active");
  const today = todayStr();
  const ended = p => { const ts = tasksByProject[p.id] || []; return p.deadline && p.deadline < today && ts.length > 0 && ts.every(isDone); };
  const active = projects.filter(p => !ended(p));
  const archived = projects.filter(ended);
  const shown = tab === "active" ? active : archived;
  return (
    <div className="m-page">
      <MHead title="Nhóm của tôi"><SearchBtn /></MHead>
      <MTabs items={[["active", "Đang tham gia", active.length], ["archived", "Đã lưu trữ", archived.length + dissolvedProjects.length]]} value={tab} onChange={setTab} label="Nhóm" />
      <PendingJoins />
      <div className="m-list">
        {shown.map(p => {
          const ts = (tasksByProject[p.id] || []).filter(t => !t.deferred);
          const pct = ts.length ? Math.round((ts.filter(isDone).length / ts.length) * 100) : 0;
          const [tone, label] = ended(p) ? ["gray", "Đã kết thúc"] : groupHealth(p, ts, forecasts[p.id], today);
          const people = Object.values(p.members || {}).filter(m => m.role !== "teacher").length;
          const role = roleOf(p, user.id);
          return (
            <button key={p.id} className="m-group" onClick={() => navigate(`/projects/${p.id}?tab=list`)}>
              <GroupArt seed={p.id} />
              <div className="m-group-b">
                <div className="m-group-h"><b>{p.name}</b><em className={`m-chip ${tone}`}>{label}</em><Glyph name="arrow" size={16} /></div>
                <small className="m-group-s"><Glyph name="users" size={14} />{p.course || "Nhóm học tập"} · {role === "leader" ? "Nhóm trưởng" : role === "teacher" ? "Giảng viên" : "Thành viên"}{p.deadline ? ` · Hạn ${fmtDM(p.deadline)}` : ""}</small>
                <div className="m-group-p"><span>Tiến độ</span><b>{pct}%</b></div>
                <Bar pct={pct} tone={tone === "bad" ? "bad" : tone === "warn" ? "warn" : "ok"} />
                <div className="m-group-n"><span><Glyph name="users" size={15} />{people}</span><span><Glyph name="check" size={15} />{ts.length}</span><span><Glyph name="doc" size={15} />{(p.materials || []).length}</span></div>
              </div>
            </button>
          );
        })}
        {tab === "archived" && dissolvedProjects.map(p => (
          <div key={p.id} className="m-card m-row">
            <span><b>{p.name}</b><small>Đã giải tán – chỉ bạn thấy, khôi phục được</small></span>
            <button className="m-btn sm" onClick={() => actions.restoreProject(p)}>Khôi phục</button>
          </div>
        ))}
        {!shown.length && !(tab === "archived" && dissolvedProjects.length) && (
          tab === "active"
            ? <Empty title="Bạn chưa ở nhóm nào" text="Tạo nhóm (bạn là nhóm trưởng) hoặc nhập mã 6 ký tự bạn bè gửi." />
            : <Empty title="Chưa có nhóm nào kết thúc" text="Nhóm đã qua deadline và xong hết việc sẽ chuyển vào đây." />
        )}
      </div>
      <div className="m-cta">
        <button className="m-btn big" onClick={() => openModal("project")}>＋ Tạo nhóm</button>
        <button className="m-btn line" onClick={() => openModal("join")}>Nhập mã nhóm</button>
      </div>
    </div>
  );
}

// =================== 4. Chi tiết nhóm (dùng trong ProjectDetail khi là điện thoại) ===================
export function MProject({ project, tasks, role, current, goTab, menu, children }) {
  const { forecasts, openModal } = useApp();
  const today = todayStr();
  const live = tasks.filter(t => !t.deferred);
  const [tone, label] = groupHealth(project, live, forecasts[project.id], today);
  const MAIN = [["list", "Công việc"], ["workspace", "Tài liệu"], ["members", "Thành viên"]];
  const extra = !MAIN.some(([id]) => id === current) && menu.find(m => m && m[2] === current);
  return (
    <div className="m-page m-proj">
      <div className="m-proj-top">
        <GroupArt seed={project.id} tall />
        <button className="m-ib float l" aria-label="Về danh sách nhóm" onClick={() => navigate("/projects")}><Glyph name="back" size={22} /></button>
        <span className="float r"><RowMenu items={menu.filter(Boolean).map(([t, fn]) => [t, fn])} /></span>
      </div>
      <div className="m-proj-h">
        <h1>{project.name}{role === "leader" && <button className="m-ib sm" aria-label="Chỉnh sửa nhóm" onClick={() => openModal("project", { project })}><Glyph name="pen" size={16} /></button>}</h1>
        <em className={`m-chip ${tone}`}>{label}</em>
      </div>
      <p className="m-proj-s">{project.course || "Nhóm học tập"}{project.deadline ? ` · Hạn ${fmtDM(project.deadline)}` : ""}</p>
      <MTabs items={[...MAIN, ...(extra ? [[current, extra[0]]] : [])]} value={current} onChange={goTab} label="Mục của nhóm" />
      <div className="m-proj-body">{children}</div>
    </div>
  );
}

export function MProjectTasks({ project, tasks, role }) {
  const { forecasts, openModal } = useApp();
  const today = todayStr();
  const live = tasks.filter(t => !t.deferred);
  const done = live.filter(isDone).length;
  const pct = live.length ? Math.round((done / live.length) * 100) : 0;
  const fc = forecasts[project.id];
  const issues = live.filter(t => { const s = rescueState(t, today); return s && s !== "fixing"; }).length;
  const sorted = [...tasks].sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || String(a.dueDate || "9").localeCompare(String(b.dueDate || "9")));
  const list = sorted.map(t => ({ ...t, kind: "group", projectId: project.id, projectName: project.name }));
  return (
    <>
      <section className="m-card m-prog">
        <div className="m-sec-h"><b>Tiến độ nhóm</b><b className="green">{pct}%</b></div>
        <Bar pct={pct} tone="ok" />
        <small className="m-mute">{done}/{live.length} việc đã duyệt{fc?.finish ? ` · ước tính xong ${fmtDM(fc.finish)}` : ""}</small>
      </section>
      {issues > 0 && role !== "teacher" && (
        <button className="m-rescue" onClick={() => navigate(`/projects/${project.id}?tab=rescue`)}>
          <i><Glyph name="life" size={20} /></i><span><b>Cứu tiến độ</b><small>{issues} việc cần {role === "leader" ? "bạn điều phối" : "chú ý"}</small></span><Glyph name="arrow" size={16} />
        </button>
      )}
      <div className="m-sec-h"><h3 className="m-h3">Danh sách công việc ({tasks.length})</h3>{role === "leader" && <button className="m-ib add" aria-label="Giao việc mới" onClick={() => openModal("taskForm", { project })}>＋</button>}</div>
      <div className="m-card m-ptasks">
        {list.length ? list.map(t => <PTaskRow key={t.id} t={t} project={project} />)
          : <Empty title="Nhóm chưa có việc" text={role === "leader" ? "Giao việc đầu tiên, hoặc dùng mẫu việc theo loại bài khi tạo nhóm." : "Khi nhóm trưởng giao việc, danh sách sẽ hiện ở đây."}>{role === "leader" && <button className="m-btn" onClick={() => openModal("taskForm", { project })}>＋ Giao việc</button>}</Empty>}
      </div>
    </>
  );
}
function PTaskRow({ t, project }) {
  const { forecasts, openModal } = useApp();
  const done = isDone(t);
  const pct = pctOf(t, forecasts);
  const [tone, label] = chipOf(t);
  const showChip = !done && !["gray", "blue"].includes(tone);
  return (
    <button className={`m-prow ${done ? "done" : ""}`} onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>
      <span className={`m-check ${done ? "on" : ""}`} aria-hidden="true">{done && <Glyph name="check" size={13} stroke={3} />}</span>
      <TaskIco t={t} />
      <span className="m-prow-b"><b>{t.title}</b><small>{t.assigneeId === "all" ? "Cả nhóm" : memberName(project, t.assigneeId)}{t.dueDate ? ` · ${fmtDM(t.dueDate)}` : ""}</small>{showChip && <em className={`m-chip ${tone}`}>{label}</em>}</span>
      {done ? <i className="m-done-ic"><Glyph name="check" size={16} stroke={3} /></i> : <span className="m-prow-p"><small>{pct}%</small><Bar pct={pct} tone={tone === "bad" ? "bad" : ""} /></span>}
    </button>
  );
}

// =================== 5. Lịch & Deadline ===================
const TONE_LABEL = { late: ["bad", "Quá hạn"], default: ["blue", "Hạn việc"], checkpoint: ["violet", "Mốc nháp"], deadline: ["violet", "Quan trọng"], personal: ["gray", "Cá nhân"], teacher: ["warn", "Giảng viên"] };
const mondayOf = d => addDays(d, -((new Date(`${d}T00:00:00`).getDay() + 6) % 7));
export function MCalendar() {
  const { user, projects, tasksByProject, myTasks, announcements, openModal, notify } = useApp();
  const today = todayStr();
  const [mode, setMode] = useState("week");
  const [sel, setSel] = useState(today);
  const [scope, setScope] = useState("mine");
  const events = useMemo(() => calendarEvents({ scope, user, projects, tasksByProject, myTasks, announcements, openModal }).filter(e => e.date), [scope, user, projects, tasksByProject, myTasks, announcements, openModal]);
  const byDate = useMemo(() => { const m = {}; for (const e of events) (m[e.date] ||= []).push(e); return m; }, [events]);
  const start = mondayOf(sel);
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const monthStart = `${sel.slice(0, 7)}-01`;
  const gridStart = mondayOf(monthStart);
  const grid = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const shiftMonth = n => { const d = new Date(`${monthStart}T00:00:00`); d.setMonth(d.getMonth() + n); setSel(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`); };
  const dayList = byDate[sel] || [];
  const nextUp = events.filter(e => e.date >= today && e.tone !== "checkpoint").sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
  const range = mode === "week" ? `${Number(week[0].slice(8))} - ${Number(week[6].slice(8))} ${MONTH(week[6])}` : MONTH(monthStart);
  const dots = d => [...new Set((byDate[d] || []).map(e => e.tone))].slice(0, 3);
  const exportICS = () => {
    const open = myTasks.filter(t => !isDone(t) && t.dueDate && t.dueDate >= today);
    if (!open.length) return notify("Chưa có việc nào sắp tới để xuất.");
    downloadFile("onta-deadline.ics", buildICS(open.map(t => ({ id: t.id, title: `${t.title} (${t.projectName})`, date: t.dueDate, description: t.expectedOutput ? `Đầu ra: ${t.expectedOutput}` : "" }))), "text/calendar;charset=utf-8");
    notify("Đã tải file lịch. Mở file để thêm vào Google Calendar hoặc Apple Calendar.", "success");
  };
  const Row = ({ e }) => {
    const [tone, label] = TONE_LABEL[e.tone] || TONE_LABEL.default;
    return (
      <button className="m-ev" disabled={!e.onClick} onClick={e.onClick}>
        <i className={`m-ti ${tone === "bad" ? "red" : tone === "warn" ? "orange" : tone === "gray" ? "violet" : "blue"}`}><Glyph name={e.tone === "deadline" ? "target" : e.tone === "teacher" ? "book" : "calendar"} size={18} /></i>
        <span><b>{e.title.replace(/^[⚑◷]\s*/, "")}</b><small>{e.meta}</small></span>
        <em className={`m-chip ${tone}`}>{label}</em>
      </button>
    );
  };
  return (
    <div className="m-page">
      <MHead title="Lịch & Deadline">
        <button className="m-ib" aria-label="Về hôm nay" title="Về hôm nay" onClick={() => setSel(today)}><Glyph name="calendar" size={22} /></button>
      </MHead>
      <div className="m-seg" role="tablist" aria-label="Kiểu xem lịch">
        {[["week", "Tuần"], ["month", "Tháng"]].map(([id, t]) => <button key={id} role="tab" aria-selected={mode === id} className={mode === id ? "on" : ""} onClick={() => setMode(id)}>{t}</button>)}
      </div>
      <section className="m-card m-cal">
        <div className="m-cal-h">
          <button className="m-ib sm" aria-label={mode === "week" ? "Tuần trước" : "Tháng trước"} onClick={() => (mode === "week" ? setSel(addDays(sel, -7)) : shiftMonth(-1))}>‹</button>
          <b>{range}</b>
          <button className="m-ib sm" aria-label={mode === "week" ? "Tuần sau" : "Tháng sau"} onClick={() => (mode === "week" ? setSel(addDays(sel, 7)) : shiftMonth(1))}>›</button>
        </div>
        <div className="m-cal-g">
          {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map(w => <span key={w} className="m-cal-w">{w}</span>)}
          {(mode === "week" ? week : grid).map(d => (
            <button key={d} className={`m-cal-d ${d === sel ? "on" : ""} ${d === today ? "today" : ""} ${mode === "month" && d.slice(0, 7) !== monthStart.slice(0, 7) ? "out" : ""}`} onClick={() => setSel(d)} aria-label={`Ngày ${fmtDM(d)}${byDate[d] ? `, ${byDate[d].length} mốc` : ""}`}>
              {Number(d.slice(8))}
              <span className="m-dots">{dots(d).map(t => <i key={t} className={`t-${t}`} />)}</span>
            </button>
          ))}
        </div>
      </section>
      <section className="m-card">
        <div className="m-sec-h"><h3 className="m-h3">{sel === today ? "Việc trong ngày" : `${wdOf(sel)}`} <span className="m-blue">• {fmtDM(sel)}</span></h3><button className="m-link" onClick={() => openModal("deadline")}>＋ Thêm</button></div>
        {dayList.length ? dayList.map(e => <Row key={e.id} e={e} />) : <p className="m-mute">Không có mốc nào trong ngày này.</p>}
      </section>
      <section className="m-card">
        <div className="m-sec-h"><h3 className="m-h3">Deadline sắp tới</h3>
          <select className="m-mini" value={scope} onChange={e => setScope(e.target.value)} aria-label="Phạm vi lịch"><option value="mine">Việc của tôi</option><option value="all">Cả nhóm</option></select>
        </div>
        {nextUp.length ? nextUp.map(e => (
          <button key={e.id} className="m-date" disabled={!e.onClick && e.tone !== "deadline"} onClick={() => (e.onClick ? e.onClick() : setSel(e.date))}>
            <i className={daysUntil(e.date) <= 2 ? "hot" : ""}><b>{e.date.slice(8, 10)}</b><small>TH{Number(e.date.slice(5, 7))}</small></i>
            <span><b>{e.title.replace(/^[⚑◷]\s*/, "")}</b><small>{e.meta}</small></span>
            {(e.tone === "deadline" || daysUntil(e.date) <= 2) && <em className={`m-chip ${e.tone === "deadline" ? "violet" : "warn"}`}>{e.tone === "deadline" ? "Quan trọng" : daysUntil(e.date) === 0 ? "Hôm nay" : "Sắp đến"}</em>}
          </button>
        )) : <p className="m-mute">Không có deadline nào sắp tới.</p>}
        <button className="m-btn line full" onClick={exportICS}>Xuất lịch sang Google / Apple Calendar</button>
      </section>
    </div>
  );
}

// =================== 6. Tài liệu ===================
function usePins(uid) {
  const key = `onta_pins_${uid}`;
  const [pins, setPins] = useState(() => { try { return new Set(JSON.parse(localStorage.getItem(key) || "[]")); } catch { return new Set(); } });
  const toggle = k => setPins(s => { const n = new Set(s); if (!n.delete(k)) n.add(k); try { localStorage.setItem(key, JSON.stringify([...n])); } catch { /* bỏ qua */ } return n; });
  return [pins, toggle];
}
function rel(at) {
  if (!at) return "";
  const ms = Date.now() - Date.parse(at);
  if (ms < 3600e3) return `${Math.max(1, Math.round(ms / 60e3))} phút trước`;
  if (ms < 86400e3) return `${Math.round(ms / 3600e3)} giờ trước`;
  const d = at.slice(0, 10);
  return d === addDays(todayStr(), -1) ? "Hôm qua" : fmtDM(d);
}
export function MDocs() {
  const { user, projects, announcements, tasksByProject, actions, openModal, notify } = useApp();
  const [tab, setTab] = useState("all");
  const [folder, setFolder] = useState(null);
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [pins, togglePin] = usePins(user.id);
  const workable = projects.filter(p => ["leader", "member"].includes(roleOf(p, user.id)));
  const files = useMemo(() => {
    const out = [];
    for (const a of announcements) for (const l of a.links || []) out.push({ ...l, key: `a${a.projectId}${a.id}${l.id}`, projectId: a.projectId, source: `Giảng viên · ${a.title}`, at: a.at, teacher: true });
    for (const p of projects) {
      for (const m of p.materials || []) out.push({ id: m.id, name: m.name, url: m.url, key: `m${p.id}${m.id}`, projectId: p.id, source: m.category || "Tài liệu nhóm", at: m.addedAt, material: m, mine: m.addedBy === user.id });
      for (const t of tasksByProject[p.id] || []) {
        const h = (t.handoffs || []).slice(-1)[0];
        if (h?.url) out.push({ id: h.id, name: t.title, url: h.url, key: `h${p.id}${t.id}`, projectId: p.id, source: `Bàn giao · ${memberName(p, h.by)}`, at: h.at, mine: h.by === user.id });
      }
    }
    return out.map(f => ({ ...f, badge: fileBadge(f) })).sort((a, b) => ((a.at || "") < (b.at || "") ? 1 : -1));
  }, [announcements, projects, tasksByProject, user.id]);
  const term = q.trim().toLowerCase();
  const match = f => !term || `${f.name} ${f.source} ${linkKind(f.url)}`.toLowerCase().includes(term);
  const inTab = f => (folder ? f.projectId === folder : tab === "group" ? !f.mine : tab === "mine" ? f.mine : tab === "pinned" ? pins.has(f.key) : true);
  const shown = files.filter(f => inTab(f) && match(f));
  const nameOf = id => projects.find(p => p.id === id)?.name || "";
  const copy = async f => { try { await navigator.clipboard.writeText(f.url); notify("Đã sao chép link", "success"); } catch { notify(f.url); } };
  const FileRow = ({ f }) => {
    const [label, cls] = f.badge;
    const p = projects.find(x => x.id === f.projectId);
    const canDelete = f.material && p && (roleOf(p, user.id) === "leader" || f.material.addedBy === user.id);
    return (
      <div className="m-file">
        <a href={f.url} target="_blank" rel="noopener noreferrer" className="m-file-a">
          <i className={`m-fbadge ${cls}`}>{label}</i>
          <span><b>{pins.has(f.key) ? "📌 " : ""}{f.name}</b><small>{folder ? f.source : `${nameOf(f.projectId)} · ${f.source}`}{f.at ? ` · ${rel(f.at)}` : ""}</small></span>
        </a>
        <RowMenu items={[["Mở", () => window.open(f.url, "_blank", "noopener")], [pins.has(f.key) ? "Bỏ ghim" : "Ghim lên đầu", () => togglePin(f.key)], ["Sao chép link", () => copy(f)], canDelete && ["Chuyển vào thùng rác", () => actions.trashMaterial(p, f.material), true]]} />
      </div>
    );
  };
  if (!projects.length) {
    return (
      <div className="m-page">
        <MHead title="Tài liệu" />
        <Empty title="Tủ tài liệu đang trống" text="Vào nhóm để thấy đề bài từ giảng viên, tài liệu nhóm và bài đã bàn giao.">
          <button className="m-btn" onClick={() => openModal("join")}>Nhập mã nhóm</button><button className="m-btn line" onClick={() => openModal("project")}>＋ Tạo nhóm</button>
        </Empty>
      </div>
    );
  }
  const posts = announcements.length;
  return (
    <div className="m-page">
      <MHead title={folder ? `Tài liệu ${nameOf(folder)}` : "Tài liệu"} back={folder ? () => setFolder(null) : undefined}>
        <button className={`m-ib ${searching ? "on" : ""}`} aria-label="Tìm tài liệu" onClick={() => { setSearching(s => !s); setQ(""); }}><Glyph name="search" size={22} /></button>
        {workable.length > 0 && <button className="m-ib" aria-label="Thêm tài liệu nhóm" onClick={() => setAdding(true)}>＋</button>}
      </MHead>
      {folder && <button className="m-link m-back-folder" onClick={() => setFolder(null)}>← Tất cả tài liệu</button>}
      {searching && <input className="m-search" autoFocus type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm tên file, nguồn…" aria-label="Tìm tài liệu" />}
      {!folder && <MTabs items={[["all", "Tất cả"], ["group", "Nhóm"], ["mine", "Cá nhân"], ["pinned", "Đã ghim"]]} value={tab} onChange={setTab} label="Loại tài liệu" />}
      {!folder && tab === "all" && !term && (
        <section className="m-card m-folders">
          {projects.filter(p => roleOf(p, user.id) !== "teacher").map(p => {
            const n = files.filter(f => f.projectId === p.id).length;
            const last = files.find(f => f.projectId === p.id)?.at;
            return (
              <button key={p.id} className="m-folder" onClick={() => setFolder(p.id)}>
                <i className="m-fold"><Glyph name="folder" size={22} /></i><span><b>Tài liệu {p.name}</b><small>{n} mục{last ? ` · Sửa ${rel(last)}` : ""}</small></span><Glyph name="arrow" size={16} />
              </button>
            );
          })}
          {projects.filter(p => p.doc).map(p => (
            <button key={`d${p.id}`} className="m-folder" onClick={() => navigate(`/bai-nhom/${p.id}`)}>
              <i className="m-fold doc"><Glyph name="doc" size={22} /></i><span><b>{p.doc.title || "Tài liệu làm bài chung"}</b><small>{p.name} · {p.doc.sections?.length || 0} phần</small></span><Glyph name="arrow" size={16} />
            </button>
          ))}
          <button className="m-folder" onClick={() => navigate("/docs?full=1")}>
            <i className="m-fold teach"><Glyph name="book" size={22} /></i><span><b>Đề bài & thông báo từ giảng viên</b><small>{posts} bài đăng · đăng / sửa đề tài</small></span><Glyph name="arrow" size={16} />
          </button>
        </section>
      )}
      {!folder && tab === "all" && !term && shown.length > 0 && <h3 className="m-h3">Gần đây</h3>}
      <section className="m-card m-files">
        {shown.length ? shown.slice(0, folder || tab !== "all" || term ? 200 : 12).map(f => <FileRow key={f.key} f={f} />)
          : <p className="m-mute">{term ? "Không có tài liệu nào khớp tìm kiếm." : tab === "pinned" ? "Chưa ghim tài liệu nào. Bấm ⋯ ở một tệp → Ghim lên đầu." : tab === "mine" ? "Bạn chưa thêm hay bàn giao tệp nào." : "Chưa có tệp nào. Bấm ＋ để lưu link Google Docs, Drive, Canva của nhóm."}</p>}
      </section>
      {adding && <AddMaterialModal groups={workable} defaultId={folder || workable[0]?.id} onClose={() => setAdding(false)} />}
    </div>
  );
}

// =================== 7. Tiện ích học tập ===================
export function MStudy() {
  const { user, myTasks, notify, mode, backend } = useApp();
  const { query } = useRoute();
  const [data, save] = useStudyStore(user.id, mode === "demo", backend, notify);
  const [sheet, setSheet] = useState(null);
  const [adding, setAdding] = useState(false);
  const today = todayStr();
  const from = mondayOf(today);
  const week = data.sessions.filter(s => s.date >= from && s.date <= addDays(from, 6));
  const mins = week.reduce((a, s) => a + s.min, 0);
  const stats = gpaOf(data.courses);
  const open = myTasks.filter(t => !isDone(t));
  const nearest = [...data.exams].filter(e => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
  const tool = query.tool;
  const TOOLS = {
    pomo: ["Pomodoro", <Focus key="f" save={save} tasks={open} notify={notify} />],
    gpa: ["GPA", <Gpa key="g" data={data} save={save} />],
    plan: ["Lịch học & kỳ thi", <Exams key="e" data={data} save={save} adding={adding} setAdding={setAdding} week={{ from, mins }} />],
    goals: ["Mục tiêu học tập", <Goals key="o" data={data} save={save} />]
  };
  if (TOOLS[tool]) return <div className="m-page m-tool"><MHead title={TOOLS[tool][0]} back="/study" />{TOOLS[tool][1]}</div>;
  const Item = ({ icon, tone, title, sub, onClick, play }) => (
    <button className="m-util" onClick={onClick}>
      <i className={`m-ui ${tone}`}><Glyph name={icon} size={24} /></i>
      <span><b>{title}</b><small>{sub}</small></span>
      {play ? <span className="m-play sm" aria-hidden="true"><Glyph name="play" size={16} /></span> : <Glyph name="arrow" size={16} />}
    </button>
  );
  return (
    <div className="m-page">
      {sheet && <StudySheet kind={sheet} data={data} save={save} onClose={() => setSheet(null)} />}
      <MHead title="Tiện ích học tập" sub={`Tuần này: ${week.length} phiên · ${(mins / 60).toFixed(1).replace(".", ",").replace(",0", "")} giờ học`} />
      <div className="m-list">
        <Item icon="clock" tone="violet" title="Pomodoro" sub="Tập trung học và làm bài 25 phút" play onClick={() => navigate("/study?tool=pomo")} />
        <Item icon="chart" tone="blue" title="GPA" sub={stats ? `GPA tạm tính ${stats.g4.toFixed(2).replace(".", ",")} / 4 · ${data.courses.length} môn` : "Tính và theo dõi điểm"} onClick={() => navigate("/study?tool=gpa")} />
        <Item icon="calendar" tone="blue" title="Lịch học" sub={nearest ? `Kỳ thi gần nhất: ${nearest.subject} · còn ${daysUntil(nearest.date)} ngày` : "Quản lý kỳ thi và lịch ôn cá nhân"} onClick={() => navigate("/study?tool=plan")} />
        <Item icon="pen" tone="green" title="Ghi chú nhanh" sub="Lưu ý, ý tưởng, việc cần làm" onClick={() => setSheet("notes")} />
      </div>
      <h3 className="m-h3">Công cụ khác</h3>
      <div className="m-list">
        <Item icon="target" tone="violet" title="Mục tiêu học tập" sub={`${(data.goals || []).filter(g => g.done).length}/${(data.goals || []).length} mục tiêu đã xong`} onClick={() => navigate("/study?tool=goals")} />
        <Item icon="layers" tone="green" title="Flashcard" sub="Thẻ ghi nhớ để ôn nhanh" onClick={() => setSheet("cards")} />
        <Item icon="map" tone="blue" title="Sơ đồ tư duy" sub="Sắp xếp ý chính một bài" onClick={() => setSheet("mind")} />
      </div>
    </div>
  );
}

// =================== 8. Thêm ===================
export function MMore() {
  const { user, projects, forecasts, actions, mode } = useApp();
  const showAdmin = useShowAdmin();
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || "light");
  const late = projects.filter(p => roleOf(p, user.id) !== "teacher" && forecasts[p.id] && !forecasts[p.id].onTrack).length;
  const isTeacher = projects.some(p => roleOf(p, user.id) === "teacher");
  const toggleTheme = () => { const t = theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("onta_theme", t); } catch { /* bỏ qua */ } setTheme(t); };
  const Tile = ({ icon, tone, label, to, n }) => <button className="m-tile" onClick={() => navigate(to)}><i className={`m-tile-ic t-${tone}`}><Glyph name={icon} size={30} stroke={1.8} /></i><b>{label}</b>{n > 0 && <em>{n}</em>}</button>;
  const Row = ({ icon, label, onClick, sub }) => <button className="m-mrow" onClick={onClick}><Glyph name={icon} size={20} /><span>{label}{sub && <small>{sub}</small>}</span><Glyph name="arrow" size={16} /></button>;
  return (
    <div className="m-page">
      <MHead title="Thêm" />
      <button className="m-card m-acct" onClick={() => navigate("/account")}>
        <Avatar name={user.name} id={user.id} size={44} /><span><b>{user.name}</b><small>{user.email}{mode === "demo" ? " · bản demo" : ""}</small></span><Glyph name="arrow" size={16} />
      </button>
      <div className="m-tiles">
        <Tile icon="folder" tone="blue" label="Tài liệu" to="/docs" />
        <Tile icon="layers" tone="blue" label="Tiện ích học tập" to="/study" />
        <Tile icon="life" tone="red" label="Cứu tiến độ" to="/rescue" n={late} />
        <Tile icon="star" tone="violet" label="Bảng giá" to="/bang-gia" />
      </div>
      <div className="m-card m-menu">
        <Row icon="chart" label="Thống kê học tập" onClick={() => navigate("/stats")} />
        <Row icon="layers" label="Mẫu & Tài nguyên" onClick={() => navigate("/mau")} />
        <Row icon="book" label="Hướng dẫn sử dụng" onClick={() => navigate("/huong-dan")} />
        <Row icon="shield" label="Cài đặt" onClick={() => navigate("/account")} />
      </div>
      <div className="m-card m-menu">
        {isTeacher && <Row icon="users" label="Giảng viên" sub="Tiến độ và bài nộp của các nhóm" onClick={() => navigate("/teacher")} />}
        {showAdmin && <Row icon="shield" label="Trang quản trị" onClick={() => navigate("/admin")} />}
        {["work", "family"].map(id => <Row key={id} icon="home" label={`Chuyển sang ${SPACES[id].name}`} sub={SPACES[id].vi} onClick={() => { setSpace(id); navigate(`/app/${id}`); }} />)}
        <Row icon="star" label={theme === "dark" ? "Chế độ sáng" : "Chế độ tối"} onClick={toggleTheme} />
        <Row icon="back" label="Đăng xuất" onClick={() => { actions.signOut(); navigate("/"); }} />
      </div>
    </div>
  );
}

// ---------- Thống kê học tập ----------
export function MStats() {
  const { user, myTasks, notify, mode, backend } = useApp();
  const [range, setRange] = useState("week");
  const [data] = useStudyStore(user.id, mode === "demo", backend, notify);
  const today = todayStr();
  const from = mondayOf(today), to = addDays(from, 6);
  const scope = range === "week" ? myTasks.filter(t => t.dueDate >= from && t.dueDate <= to) : myTasks;
  const done = scope.filter(isDone).length;
  const share = scope.length ? Math.round((done / scope.length) * 100) : 0;
  const rate = onTimeRate(myTasks);
  const weekS = data.sessions.filter(s => s.date >= from && s.date <= to);
  const mins = weekS.reduce((a, s) => a + s.min, 0);
  const open = myTasks.filter(t => !isDone(t));
  return (
    <div className="m-page">
      <MHead title="Thống kê học tập" back="/more" />
      <MTabs items={[["week", "Tuần này"], ["all", "Tất cả"]]} value={range} onChange={setRange} label="Khoảng thời gian" />
      <div className="m-quick four">
        <button onClick={() => navigate("/tasks?filter=open")}><b className="blue">{scope.filter(liveT).length}</b><small>Đang làm</small></button>
        <button onClick={() => navigate("/tasks?filter=submitted")}><b className="orange">{scope.filter(t => t.status === "submitted").length}</b><small>Chờ duyệt</small></button>
        <button onClick={() => navigate("/tasks?filter=done")}><b className="green">{done}</b><small>Đã xong</small></button>
        <button title="Việc nhóm đã duyệt, so ngày bàn giao với hạn"><b className="violet">{rate === null ? "—" : `${rate}%`}</b><small>Đúng hạn</small></button>
      </div>
      <section className="m-card m-donut">
        <Donut value={share} label={`Đã xong ${done} trên ${scope.length} việc`} size={110} />
        <span><b>Tỷ lệ hoàn thành</b><small>{done}/{scope.length} việc {range === "week" ? `có hạn trong tuần ${fmtDM(from)}–${fmtDM(to)}` : "từ trước tới nay"}</small></span>
      </section>
      <section className="m-card">
        <h3 className="m-h3">Việc còn lại theo mức ưu tiên</h3>
        {Object.entries(PRIORITY).map(([id, p]) => { const n = open.filter(t => (t.priority || "medium") === id).length; return <div key={id} className="m-pr"><span>{p.label}</span><Bar pct={open.length ? (n / open.length) * 100 : 0} tone={id === "high" ? "bad" : id === "medium" ? "warn" : ""} /><b>{n}</b></div>; })}
      </section>
      <section className="m-card m-row" onClick={() => navigate("/study?tool=pomo")}>
        <span><b>Thời gian học tuần này: {(mins / 60).toFixed(1).replace(".", ",")} giờ</b><small>{weekS.length} phiên Pomodoro · bấm để học tiếp</small></span><Glyph name="arrow" size={16} />
      </section>
    </div>
  );
}

// ---------- Mẫu & Tài nguyên ----------
export function MTemplates() {
  const { openModal } = useApp();
  return (
    <div className="m-page">
      <MHead title="Mẫu & Tài nguyên" back="/more" sub="Tạo nhóm từ mẫu – ONTA chia sẵn việc theo chuỗi, chỉnh lại được." />
      <div className="m-list">
        {SETUP_KINDS.filter(k => k[1]).map(([label, kind, hint]) => (
          <section key={kind} className="m-card m-tpl">
            <b>{label}</b><small>{hint}</small>
            <ol>{(TEMPLATES[kind] || []).map(([t, out]) => <li key={t}>{t}<small>{out}</small></li>)}</ol>
            <button className="m-btn full" onClick={() => openModal("project", { kind })}>Tạo nhóm theo mẫu này</button>
          </section>
        ))}
        <section className="m-card m-row" onClick={() => navigate("/huong-dan")}><span><b>Hướng dẫn làm bài nhóm trên ONTA</b><small>Tạo nhóm → phân công → làm → bàn giao → duyệt</small></span><Glyph name="arrow" size={16} /></section>
      </div>
    </div>
  );
}
