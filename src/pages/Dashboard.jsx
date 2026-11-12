// ONTA Education – Hôm nay: biết ngay điều cần làm. Thành viên thấy một việc chính; nhóm trưởng thấy nhóm cần chú ý.
// Không biểu đồ GPA, Pomodoro hay báo cáo toàn nhóm ở đây (đã có ở Tiện ích học tập và Nhóm của tôi).
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { PageTop } from "../components/Glyph.jsx";
import { EmptyProjects } from "../components/Shared.jsx";
import { PageHero } from "../components/Hero.jsx";
import { daysUntil, dueLabel, formatDate, todayStr } from "../lib/date.js";
import { roleOf, memberName, isDone } from "../lib/task.js";
import { pickNextTask } from "../lib/taskFlow.js";
import { rescueState, RESCUE_STATES, causeOf, detectRisk } from "../lib/rescueFlow.js";
import { navigate } from "../lib/router.js";
import TeacherPage from "./TeacherPage.jsx";

const RANK = { coord: 0, handover_wait: 1, cause_wait: 2, risk: 3, supported: 4, fixing: 5 };
const leftText = d => { const n = daysUntil(d); return !d ? "Chưa đặt hạn" : n < 0 ? `Quá hạn ${-n} ngày` : n === 0 ? "Hạn hôm nay" : `Còn ${n} ngày đến hạn`; };

// ---------- Thành viên ----------
function MemberToday() {
  const { myTasks, projects, tasksByProject, user, openModal } = useApp();
  const today = todayStr();
  const offers = projects.flatMap(p => (tasksByProject[p.id] || []).filter(t => t.rescue?.proposal?.to === user.id && t.rescue.state === "handover_wait").map(t => ({ ...t, projectId: p.id, projectName: p.name })));
  const group = myTasks.filter(t => t.kind === "group" && !isDone(t));
  const risky = group.map(t => ({ t, st: rescueState(t, today) })).filter(x => x.st).sort((a, b) => RANK[a.st] - RANK[b.st])[0];
  const offer = offers[0];
  const next = pickNextTask(myTasks, today);
  const focus = offer || risky?.t || next?.task;
  const open = myTasks.filter(t => !isDone(t) && t.status !== "submitted").length;
  if (!focus) {
    const waiting = group.filter(t => t.status === "submitted").length;
    return (
      <section className="hn-card">
        <h2>Hôm nay bạn cần làm gì?</h2>
        <p className="hn-sub">{waiting ? `Bạn đã nộp ${waiting} phần, đang chờ nhóm trưởng duyệt.` : "Bạn chưa có việc nào cần làm."}</p>
        <div className="hn-empty">Không có việc gấp hôm nay. {projects.length ? <button className="ac-link" onClick={() => navigate("/tasks")}>Xem Việc của tôi →</button> : <button className="ac-link" onClick={() => navigate("/projects")}>Tạo hoặc tham gia nhóm →</button>}</div>
      </section>
    );
  }
  const p = projects.find(x => x.id === focus.projectId);
  const st = offer ? "offer" : rescueState(focus, today);
  const n = daysUntil(focus.dueDate);
  const badge = offer ? ["info", "Đề nghị tiếp nhận"] : st === "risk" ? ["warn", n < 0 ? "Quá hạn" : focus.status === "changes" ? "Cần sửa" : "Sắp đến hạn"] : st ? [RESCUE_STATES[st].tone, RESCUE_STATES[st].label] : n <= 2 ? ["warn", "Sắp đến hạn"] : ["info", focus.status === "todo" ? "Chưa bắt đầu" : "Đang làm"];
  const sent = (focus.handoffs || []).filter(h => !h.draft).length;
  return (
    <section className="hn-card">
      <h2>Hôm nay bạn cần làm gì?</h2>
      <p className="hn-sub">{p?.name || focus.projectName}{p?.deadline ? ` · ${leftText(p.deadline)}` : ""}</p>
      <div className="hn-task">
        <div className="hn-task-h"><b>{focus.title}</b><em className={`rs-badge ${badge[0]}`}>{badge[1]}</em></div>
        <p>{offer ? `${memberName(p, focus.rescue.proposal.by)} đề xuất bạn tiếp nhận phần này từ ${memberName(p, focus.assigneeId)}.` : <>Hạn bàn giao: {focus.dueDate ? dueLabel(focus.dueDate) : "chưa đặt"} · {sent ? `Đã nộp ${sent} lần` : "Chưa có kết quả nộp"}</>}</p>
        {st && st !== "offer" && st !== "risk" && focus.rescue?.cause && <p className="hn-note">Nguyên nhân đã báo: {causeOf(focus.rescue.cause)?.label} · {RESCUE_STATES[st].next}</p>}
        <button className="hn-btn" onClick={() => openModal("taskDetail", { projectId: focus.projectId, taskId: focus.id })}>{offer ? "Xem phần đã làm và xác nhận" : "Xem luồng thực hiện nhiệm vụ"}</button>
      </div>
      {open > 1 && <button className="hn-more" onClick={() => navigate("/tasks")}>Còn {open - 1} việc khác · Mở Việc của tôi →</button>}
    </section>
  );
}

// ---------- Nhóm trưởng ----------
function LeaderToday({ leaderProjects }) {
  const { tasksByProject, forecasts, openModal } = useApp();
  const today = todayStr();
  const groups = leaderProjects.map(p => {
    const tasks = (tasksByProject[p.id] || []).filter(t => !t.deferred);
    const issues = tasks.map(t => ({ t, st: rescueState(t, today) })).filter(x => x.st && x.st !== "fixing").sort((a, b) => RANK[a.st] - RANK[b.st]);
    const notHanded = tasks.filter(t => !isDone(t) && t.status !== "submitted" && !(t.handoffs || []).some(h => !h.draft)).length;
    const waiting = tasks.filter(t => t.status === "submitted");
    const fc = forecasts[p.id];
    const late = fc?.finish && !fc.onTrack;
    return { p, issues, notHanded, waiting, late, need: issues.length > 0 || waiting.length > 0 || late };
  }).filter(g => g.need).sort((a, b) => String(a.p.deadline).localeCompare(String(b.p.deadline)));

  if (!groups.length) {
    return (
      <section className="hn-card">
        <h2>Nhóm đang cần bạn chú ý</h2>
        <div className="hn-empty">Các nhóm bạn quản lý đang ổn: không có việc có nguy cơ, không có bài chờ duyệt. <button className="ac-link" onClick={() => navigate("/projects")}>Xem nhóm của tôi →</button></div>
      </section>
    );
  }
  return (
    <section className="hn-card">
      <h2>Nhóm đang cần bạn chú ý</h2>
      {groups.slice(0, 3).map(({ p, issues, notHanded, waiting, late }) => {
        const top = issues[0];
        return (
          <div key={p.id} className="hn-group">
            <p className="hn-sub">{p.name}{p.deadline ? ` · ${leftText(p.deadline)}` : ""}</p>
            {(late || issues.length > 0) && (
              <div className="hn-alert">
                <b>⚠ Nhóm có nguy cơ chậm tiến độ</b>
                <span>{[notHanded && `${notHanded} phần chưa được bàn giao`, waiting.length && `${waiting.length} phần đang chờ duyệt`].filter(Boolean).join(" và ") || "Dự báo về đích sau deadline"}.</span>
              </div>
            )}
            {top && (
              <div className="hn-task">
                <div className="hn-task-h"><b>{top.st === "handover_wait" ? `${top.t.title}: đang chờ người tiếp nhận` : `“${top.t.title}” chưa có kết quả`}</b><em className={`rs-badge ${RESCUE_STATES[top.st].tone}`}>{top.st === "risk" ? "Có nguy cơ" : RESCUE_STATES[top.st].label}</em></div>
                <p>{top.t.rescue?.cause && top.st !== "risk" ? `${memberName(p, top.t.assigneeId)} báo: ${causeOf(top.t.rescue.cause)?.label}${top.t.rescue.note ? ` – “${top.t.rescue.note}”` : ""}.` : `${memberName(p, top.t.assigneeId)} chưa cập nhật lý do. ${detectRisk(top.t, today) || ""}`}</p>
                <button className="hn-btn" onClick={() => openModal("taskDetail", { projectId: p.id, taskId: top.t.id })}>Xem luồng cứu tiến độ</button>
                {issues.length > 1 && <button className="hn-more" onClick={() => navigate(`/projects/${p.id}?tab=rescue`)}>Còn {issues.length - 1} việc cần điều phối →</button>}
              </div>
            )}
            {waiting.length > 0 && (
              <button className="hn-row" onClick={() => openModal("taskDetail", { projectId: p.id, taskId: waiting[0].id })}>
                <span><b>{waiting.length} bài đang chờ bạn duyệt</b><small>{waiting.slice(0, 2).map(t => t.title).join(" · ")}</small></span><em>Duyệt →</em>
              </button>
            )}
          </div>
        );
      })}
    </section>
  );
}

export default function Dashboard() {
  const { user, projects, myTasks, projectsLoaded } = useApp();
  const leaderProjects = projects.filter(p => roleOf(p, user.id) === "leader");
  const hasMember = myTasks.some(t => t.kind === "group") || projects.some(p => roleOf(p, user.id) === "member");
  const both = leaderProjects.length > 0 && hasMember;
  const [view, setView] = useState(null);

  if (projects.length && projects.every(p => roleOf(p, user.id) === "teacher")) return <TeacherPage />;
  if (projectsLoaded && !projects.length && !myTasks.length) {
    return (
      <>
        <PageHero art="team" eyebrow="Chào mừng đến ONTA" title="Cùng nhóm bắt đầu dự án đầu tiên" text="Tạo nhóm, mời bạn bè bằng mã 6 ký tự và giao việc có đầu ra rõ ràng." />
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
  const cur = view || (both ? "member" : leaderProjects.length ? "leader" : "member");
  const firstName = user.name.replace(/\(.*?\)/g, "").trim().split(/\s+/).pop();
  return (
    <div className="hn">
      <PageTop art="hero-home" title={`Xin chào, ${firstName}! 👋`} text={`Hôm nay, ${formatDate(todayStr())}`} />
      {both && <div className="hn-tabs" role="tablist">{[["member", "Thành viên"], ["leader", "Nhóm trưởng"]].map(([id, t]) => <button key={id} role="tab" aria-selected={cur === id} className={cur === id ? "on" : ""} onClick={() => setView(id)}>{t}</button>)}</div>}
      {cur === "member" ? <MemberToday /> : <LeaderToday leaderProjects={leaderProjects} />}
    </div>
  );
}
