// ONTA Education – Hôm nay (theo thiết kế): lời chào, việc cần chú ý, "Hôm nay bạn cần làm gì?" với nút Nộp kết quả ngay trên thẻ.
// Góc nhìn Thành viên: chỉ việc của mình, danh sách rộng. Góc nhìn Nhóm trưởng (chỉ người là nhóm trưởng thật):
// thêm điều phối và cột phải – tiến độ nhóm, Cứu tiến độ, deadline, thao tác điều phối.
import { blockOf } from "../lib/blocking.js";
import { useNotifications } from "../components/Layout.jsx";
import { DueText } from "../components/DueText.jsx";
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { Glyph } from "../components/Glyph.jsx";
import { EmptyProjects } from "../components/Shared.jsx";
import { PageHero } from "../components/Hero.jsx";
import { daysUntil, dueLabel, formatDate, todayStr } from "../lib/date.js";
import { roleOf, memberName, isDone } from "../lib/task.js";
import { rescueState, RESCUE_STATES, causeOf, detectRisk } from "../lib/rescueFlow.js";
import { useViewMode } from "../lib/viewMode.js";
import { navigate } from "../lib/router.js";
import TeacherPage from "./TeacherPage.jsx";

const RANK = { coord: 0, handover_wait: 1, cause_wait: 2, risk: 3, supported: 4, fixing: 5 };
const WEEKDAY = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const leftText = d => { const n = daysUntil(d); return !d ? "chưa đặt hạn" : n < 0 ? `quá hạn ${-n} ngày` : n === 0 ? "hạn hôm nay" : `còn ${n} ngày`; };

function badgeOf(t, today) {
  if (t.status === "submitted") return ["info", "Chờ duyệt"];
  if (t.status === "changes") return ["bad", "Cần sửa"];
  const n = daysUntil(t.dueDate);
  const b = blockOf(t.id);
  if (b?.blocked && b.level === "blocked" && b.note?.state !== "can_work") return ["warn", b.waiting.every(x => x.state === "submitted") ? "Đầu vào chờ duyệt" : "Bị chặn bởi đầu vào"];
  if (t.dueDate && n < 0) return ["bad", "Quá hạn"];
  if (t.dueDate && n <= 1) return ["warn", "Sắp đến hạn"];
  if (t.status === "todo") return ["idle", "Chưa bắt đầu"];
  const st = rescueState(t, today);
  if (st && st !== "risk") return [RESCUE_STATES[st].tone, RESCUE_STATES[st].label];
  return ["info", "Đang làm"];
}

/**
 * "Hôm nay cần chú ý" (phản hồi #3): gom mọi thông báo thành vài vấn đề có hành động, thay cho nhiều khung cảnh báo rời.
 * Chỉ mục Khẩn cấp / Cần hành động được nêu riêng; mục khác chỉ đếm, đã gom nhóm.
 */
function TodayAttention() {
  const items = useNotifications();
  const top = items.filter(i => i.tier === "urgent" || i.tier === "action");
  if (!items.length) return null;
  const head = top[0];
  const reviews = items.filter(i => /WAITING_REVIEW/.test(i.id) || String(i.id).startsWith("hp:")).length;
  const normal = items.filter(i => !top.includes(i)).reduce((n, i) => n + (i.count || 1), 0);
  const lbl = { urgent: "Khẩn cấp", action: "Cần xử lý" };
  return (
    <section className="hd-attn" aria-label="Hôm nay cần chú ý">
      <div className="hd-attn-h"><b>Hôm nay cần chú ý</b><em>{top.length} vấn đề</em></div>
      {head ? (
        <div className={`hd-attn-main t-${head.tier}`}>
          <div><b>{head.title}</b><span className={`hd-attn-tag t-${head.tier}`}>{lbl[head.tier]}</span></div>
          {head.meta && <p>{head.meta}</p>}
          <button onClick={() => navigate(head.go)}>Xem phương án xử lý</button>
        </div>
      ) : <p className="hd-attn-ok">Không có việc gấp – chỉ có cập nhật thông thường.</p>}
      {top.slice(1, 3).map(i => <button key={i.id} className="hd-attn-row" onClick={() => navigate(i.go)}><span>{i.title}</span><em className={`t-${i.tier}`}>{lbl[i.tier]}</em></button>)}
      {reviews > 0 && <button className="hd-attn-row" onClick={() => navigate("/projects")}><span>{reviews} bàn giao đang chờ bạn xác nhận</span><em>Chưa xử lý</em></button>}
      {normal > 0 && <div className="hd-attn-row muted"><span>{normal} cập nhật thông thường</span><em>Đã gom nhóm</em></div>}
    </section>
  );
}

// Một thẻ việc gọn: một nút chính. Việc trong tài liệu chung → mở đúng phần bài; việc khác → mở nhiệm vụ.
// Nộp / gửi duyệt làm trong tài liệu chung (hoặc trong nhiệm vụ), không dán link trên thẻ.
function TaskCard({ t, today }) {
  const { projects, forecasts, openModal } = useApp();
  const project = projects.find(p => p.id === t.projectId);
  const pct = Math.round((forecasts[t.projectId]?.tasks?.[t.id]?.progress || 0) * 100);
  const [tone, label] = badgeOf(t, today);
  const late = tone === "bad";
  const sent = (t.handoffs || []).filter(h => !h.draft).length;
  const risky = rescueState(t, today);
  const active = !["submitted", "approved"].includes(t.status);
  const inDoc = (project?.doc?.sections || []).some(s => s.taskId === t.id);
  const open = extra => openModal("taskDetail", { projectId: t.projectId, taskId: t.id, ...extra });
  const main = inDoc
    ? [t.status === "submitted" ? "Xem phần đã gửi" : "Mở phần bài của tôi", () => navigate(`/bai-nhom/${t.projectId}?sec=${t.id}`)]
    : [t.status === "todo" ? "Bắt đầu thực hiện" : t.status === "submitted" ? "Xem bài đã nộp" : "Tiếp tục làm bài", () => open()];
  return (
    <div className={`hd-task ${late ? "late" : ""}`}>
      <i className="hd-task-ic"><Glyph name="doc" size={22} /></i>
      <div className="hd-task-b">
        <div className="hd-task-h"><b>{t.title}</b><em className={`hd-badge ${tone}`}>{label}</em></div>
        <span className="hd-due"><Glyph name="calendar" size={15} />Hạn bàn giao: <b>{t.dueDate ? <DueText task={t} /> : "chưa đặt"}</b>{t.dueDate && daysUntil(t.dueDate) > 1 ? ` · ${formatDate(t.dueDate)}` : ""}<span className="hd-proj"> · {t.projectName}</span></span>
        <span className="hd-prog"><span className="hd-bar"><i style={{ width: `${pct}%` }} /></span><small>{t.status === "submitted" ? "Đã gửi, chờ duyệt" : sent ? `Đã gửi ${sent} lần` : pct ? `Đã hoàn thành ${pct}%` : "Chưa bắt đầu viết"}</small></span>
      </div>
      <div className="hd-task-a">
        <button className={`hd-btn ${active ? "primary" : "line"}`} onClick={main[1]}>{inDoc && <Glyph name="doc" size={16} />}{main[0]}</button>
        {active && (risky || late) && <button className="hd-stuck" onClick={() => open({ stuck: true })}><Glyph name="life" size={14} />Tôi đang gặp khó khăn</button>}
      </div>
    </div>
  );
}

// ---------- Cột phải (chỉ góc nhìn nhóm trưởng) ----------
function LeaderSide({ leaderProjects }) {
  const { tasksByProject, forecasts, openModal, notify } = useApp();
  const [pid, setPid] = useState(leaderProjects[0]?.id);
  const p = leaderProjects.find(x => x.id === pid) || leaderProjects[0];
  const today = todayStr();
  const tasks = (tasksByProject[p.id] || []).filter(t => !t.deferred);
  const done = tasks.filter(isDone).length;
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const fc = forecasts[p.id];
  const issues = tasks.filter(t => { const s = rescueState(t, today); return s && s !== "fixing"; });
  const okay = !(fc?.finish && !fc.onTrack) && !issues.length;
  const waiting = tasks.filter(t => t.status === "submitted");
  const dates = [
    ...leaderProjects.filter(x => x.deadline && daysUntil(x.deadline) >= 0).map(x => ({ id: `p${x.id}`, d: x.deadline, t: `Nộp bài: ${x.name}`, s: "Hạn của nhóm", go: () => navigate(`/projects/${x.id}`) })),
    ...tasks.filter(t => !isDone(t) && t.dueDate && daysUntil(t.dueDate) >= 0 && daysUntil(t.dueDate) <= 7).map(t => ({ id: t.id, d: t.dueDate, t: t.title, s: memberName(p, t.assigneeId), go: () => openModal("taskDetail", { projectId: p.id, taskId: t.id }) }))
  ].sort((a, b) => a.d.localeCompare(b.d)).slice(0, 3);
  const invite = async () => {
    try { await navigator.clipboard.writeText(`Mời bạn vào nhóm "${p.name}" trên ONTA. Mở ${window.location.origin}/#/auth/education → nhập mã: ${p.inviteCode}`); notify(`Đã sao chép mã mời ${p.inviteCode}`, "success"); }
    catch { notify(`Mã mời nhóm: ${p.inviteCode}`, "success"); }
  };
  return (
    <aside className="hd-side">
      <section className="hd-card">
        <div className="hd-card-h"><Glyph name="users" size={20} /><b>Tiến độ nhóm: {leaderProjects.length > 1 ? <select value={p.id} onChange={e => setPid(e.target.value)} aria-label="Chọn nhóm">{leaderProjects.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select> : p.name}</b><button className="hd-go" aria-label="Mở nhóm" onClick={() => navigate(`/projects/${p.id}`)}><Glyph name="arrow" size={16} /></button></div>
        <div className="hd-pct"><b>{pct}%</b><em className={`hd-badge ${okay ? "ok" : "bad"}`}>{okay ? "Đang ổn" : "Có nguy cơ"}</em></div>
        <span className="hd-bar big"><i style={{ width: `${pct}%` }} /></span>
        <small className="hd-mute">{done}/{tasks.length} công việc đã hoàn thành{fc?.finish ? ` · dự kiến xong ${formatDate(fc.finish)}` : ""}</small>
        <button className={`hd-rescue ${issues.length ? "hot" : ""}`} onClick={() => navigate(`/projects/${p.id}?tab=rescue`)}>
          <Glyph name="life" size={20} /><span><b>Cứu tiến độ</b><small>{issues.length ? `${issues.length} việc cần điều phối` : "Không có việc cần cứu"}</small></span><Glyph name="arrow" size={16} />
        </button>
      </section>
      <section className="hd-card">
        <div className="hd-card-h"><Glyph name="calendar" size={20} /><b>Deadline quan trọng</b></div>
        {dates.length ? dates.map(x => (
          <button key={x.id} className="hd-date" onClick={x.go}>
            <i className={daysUntil(x.d) <= 2 ? "hot" : ""}><b>{Number(x.d.slice(8))}</b><small>Th{Number(x.d.slice(5, 7))}</small></i>
            <span><b>{x.t}</b><small>{x.s} · {WEEKDAY[new Date(`${x.d}T00:00:00`).getDay()]}</small></span><Glyph name="arrow" size={14} />
          </button>
        )) : <p className="hd-empty">Không có hạn nào trong 7 ngày tới.</p>}
      </section>
      <section className="hd-card">
        <div className="hd-card-h"><Glyph name="target" size={20} /><b>Điều phối nhanh</b></div>
        <div className="hd-quick">
          <button onClick={() => openModal("taskForm", { project: p })}><Glyph name="list" size={20} /><span>Giao việc mới</span></button>
          <button className={waiting.length ? "hot" : ""} onClick={() => (waiting.length ? openModal("taskDetail", { projectId: p.id, taskId: waiting[0].id }) : notify("Không có bài nào chờ duyệt."))}><Glyph name="check" size={20} /><span>Duyệt bài{waiting.length ? ` (${waiting.length})` : ""}</span></button>
          <button onClick={invite}><Glyph name="users" size={20} /><span>Mời thành viên</span></button>
          <button onClick={() => navigate(`/projects/${p.id}?tab=tasks`)}><Glyph name="layers" size={20} /><span>Bảng việc nhóm</span></button>
        </div>
      </section>
      <section className="hd-card hd-pro">
        <b>👑 ONTA Pro</b>
        <p>Hoàn thiện bài nhóm: bàn giao khi có người bỏ dở, rà soát yêu cầu và ghép bản nộp chung.</p>
        <button onClick={() => navigate("/bang-gia")}>Xem gói Pro →</button>
      </section>
    </aside>
  );
}

// ---------- Cột phải góc nhìn thành viên: chỉ hạn của những việc được giao cho CHÍNH tài khoản này ----------
function MemberSide() {
  const { myTasks, openModal } = useApp();
  const mine = myTasks.filter(t => !isDone(t) && t.dueDate && t.status !== "submitted" && daysUntil(t.dueDate) <= 14)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 5);
  const waiting = myTasks.filter(t => t.kind === "group" && t.status === "submitted").length;
  return (
    <aside className="hd-side">
      <section className="hd-card">
        <div className="hd-card-h"><Glyph name="calendar" size={20} /><b>Deadline quan trọng</b></div>
        <small className="hd-mute">Chỉ những việc được giao cho bạn</small>
        {mine.length ? mine.map(t => {
          const n = daysUntil(t.dueDate);
          return (
            <button key={t.kind + t.id} className="hd-date" onClick={() => (t.kind === "group" ? openModal("taskDetail", { projectId: t.projectId, taskId: t.id }) : navigate("/tasks"))}>
              <i className={n <= 2 ? "hot" : ""}><b>{Number(t.dueDate.slice(8))}</b><small>Th{Number(t.dueDate.slice(5, 7))}</small></i>
              <span><b>{t.title}</b><small>{t.kind === "group" ? t.projectName : "Việc cá nhân"} · {n < 0 ? `quá hạn ${-n} ngày` : n === 0 ? "hôm nay" : WEEKDAY[new Date(`${t.dueDate}T00:00:00`).getDay()]}</small></span><Glyph name="arrow" size={14} />
            </button>
          );
        }) : <p className="hd-empty">Bạn không có hạn nào trong 14 ngày tới.</p>}
        {waiting > 0 && <small className="hd-mute hd-wait">{waiting} việc bạn đã nộp đang chờ duyệt.</small>}
      </section>
    </aside>
  );
}

// Nhóm trưởng: việc trong nhóm cần điều phối (Cứu tiến độ nổi bật thay vì bị chìm)
function LeaderAlerts({ leaderProjects }) {
  const { tasksByProject, openModal } = useApp();
  const today = todayStr();
  const items = leaderProjects.flatMap(p => (tasksByProject[p.id] || []).filter(t => !t.deferred).map(t => ({ p, t, st: rescueState(t, today) })).filter(x => x.st && x.st !== "fixing"))
    .sort((a, b) => RANK[a.st] - RANK[b.st]);
  if (!items.length) return null;
  const top = items[0];
  return (
    <section className="hd-alert lead">
      <i><Glyph name="life" size={22} /></i>
      <span><b>Nhóm có {items.length} việc cần bạn điều phối</b><small>{top.t.title} · {memberName(top.p, top.t.assigneeId)} · {top.t.rescue?.cause && top.st !== "risk" ? causeOf(top.t.rescue.cause)?.label : detectRisk(top.t, today) || RESCUE_STATES[top.st].label}</small></span>
      <button onClick={() => openModal("taskDetail", { projectId: top.p.id, taskId: top.t.id })}>Xem luồng cứu tiến độ →</button>
    </section>
  );
}

export default function Dashboard() {
  const { user, projects, myTasks, projectsLoaded, tasksByProject, openModal } = useApp();
  const leaderProjects = projects.filter(p => roleOf(p, user.id) === "leader");
  const [mode] = useViewMode(user.id, leaderProjects.length > 0);
  const today = todayStr();

  if (projects.length && projects.every(p => roleOf(p, user.id) === "teacher")) return <TeacherPage />;
  if (projectsLoaded && !projects.length && !myTasks.length) {
    return (
      <>
        <PageHero art="team" eyebrow="Chào mừng đến ONTA" title="Cùng nhóm bắt đầu dự án đầu tiên" text="Tạo nhóm, mời bạn bè bằng mã 6 ký tự và giao việc có đầu ra rõ ràng. Người tạo nhóm là nhóm trưởng." />
        <Card title="Bắt đầu với ONTA" description="Hành trình của một bài nhóm trên ONTA.">
          <ol className="steps">
            <li><b>Tạo nhóm và nhận đề bài</b> – mời thành viên, nhập yêu cầu và hạn nộp.</li>
            <li><b>Phân công rõ trách nhiệm</b> – mỗi phần việc có người phụ trách, hạn và kết quả cần bàn giao.</li>
            <li><b>Thực hiện, bàn giao và duyệt</b> – gặp khó khăn thì báo ngay trong nhiệm vụ để nhóm hỗ trợ.</li>
          </ol>
          <EmptyProjects />
        </Card>
      </>
    );
  }

  const offers = projects.flatMap(p => (tasksByProject[p.id] || []).filter(t => t.rescue?.proposal?.to === user.id && t.rescue.state === "handover_wait").map(t => ({ ...t, projectId: p.id, projectName: p.name })));
  const open = myTasks.filter(t => t.kind === "group" && !isDone(t));
  const sorted = [...open].sort((a, b) => {
    const ra = a.status === "submitted" ? 9 : RANK[rescueState(a, today)] ?? 7, rb = b.status === "submitted" ? 9 : RANK[rescueState(b, today)] ?? 7;
    return ra - rb || String(a.dueDate || "9").localeCompare(String(b.dueDate || "9"));
  });
  const attention = open.filter(t => t.status !== "submitted" && rescueState(t, today));
  const first = attention[0];
  const focus = sorted[0];
  const fp = focus && projects.find(p => p.id === focus.projectId);
  const shown = sorted.slice(0, mode === "leader" ? 3 : 5);
  const firstName = user.name.replace(/\(.*?\)/g, "").trim().split(/\s+/).pop();
  const leader = mode === "leader" && leaderProjects.length > 0;

  return (
    <div className={`hd with-side ${leader ? "" : "hd-mem"}`}>
      <div className="hd-main">
        <section className="hd-hello">
          <h1>Xin chào, {firstName}! 👋</h1>
          <p>{leader ? "Theo dõi nhóm, điều phối kịp thời và giữ tiến độ đúng hạn." : "Cùng ONTA giữ tiến độ và hoàn thành bài nhóm đúng hạn nhé!"}</p>
        </section>

        {leader && <LeaderAlerts leaderProjects={leaderProjects} />}

        <TodayAttention />

        <section className="hd-today">
          <h2>Hôm nay bạn cần làm gì?</h2>
          {fp && <p className="hd-meta"><Glyph name="book" size={17} />Nhóm: {fp.name}{fp.course ? <> · Môn: {fp.course}</> : null}{fp.deadline ? <> · Đến hạn nhóm: {leftText(fp.deadline)}</> : null}</p>}
          {shown.length ? shown.map(t => <TaskCard key={t.id} t={t} today={today} />)
            : <p className="hd-empty">{projects.length ? "Bạn chưa có việc nào trong nhóm. Khi nhóm trưởng giao việc, việc sẽ hiện ở đây." : "Bạn chưa có nhóm nào. Tạo nhóm (bạn sẽ là nhóm trưởng) hoặc nhập mã để tham gia."}</p>}
          {open.length > shown.length && <button className="hd-all" onClick={() => navigate("/tasks")}>Xem tất cả {open.length} công việc của tôi →</button>}
          {!shown.length && <button className="hd-all" onClick={() => navigate(projects.length ? "/tasks" : "/projects")}>{projects.length ? "Mở Việc của tôi →" : "Tạo hoặc tham gia nhóm →"}</button>}
        </section>
      </div>
      {leader ? <LeaderSide leaderProjects={leaderProjects} /> : <MemberSide />}
    </div>
  );
}
