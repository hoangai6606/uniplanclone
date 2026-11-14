// ONTA Education – Hôm nay (theo thiết kế): lời chào, việc cần chú ý, "Hôm nay bạn cần làm gì?" với nút Nộp kết quả ngay trên thẻ.
// Góc nhìn Thành viên: chỉ việc của mình, danh sách rộng. Góc nhìn Nhóm trưởng (chỉ người là nhóm trưởng thật):
// thêm điều phối và cột phải – tiến độ nhóm, Cứu tiến độ, deadline, thao tác điều phối.
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { Glyph } from "../components/Glyph.jsx";
import { EmptyProjects } from "../components/Shared.jsx";
import { PageHero } from "../components/Hero.jsx";
import { daysUntil, dueLabel, formatDate, todayStr } from "../lib/date.js";
import { roleOf, memberName, isDone } from "../lib/task.js";
import { rescueState, RESCUE_STATES, causeOf, detectRisk } from "../lib/rescueFlow.js";
import { isValidUrl, normalizeUrl } from "../lib/utils.js";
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
  if (t.dueDate && n < 0) return ["bad", "Quá hạn"];
  if (t.dueDate && n <= 1) return ["warn", "Sắp đến hạn"];
  if (t.status === "todo") return ["idle", "Chưa bắt đầu"];
  const st = rescueState(t, today);
  if (st && st !== "risk") return [RESCUE_STATES[st].tone, RESCUE_STATES[st].label];
  return ["info", "Đang làm"];
}

// Một thẻ việc: Nộp kết quả (dán link) là nút nổi bật nhất, nộp ngay tại thẻ
function TaskCard({ t, today }) {
  const { projects, forecasts, openModal, actions } = useApp();
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const project = projects.find(p => p.id === t.projectId);
  const pct = Math.round((forecasts[t.projectId]?.tasks?.[t.id]?.progress || 0) * 100);
  const [tone, label] = badgeOf(t, today);
  const late = tone === "bad";
  const sent = (t.handoffs || []).filter(h => !h.draft).length;
  const risky = rescueState(t, today);
  const canSubmit = !["submitted", "approved"].includes(t.status);
  const inDoc = (project?.doc?.sections || []).some(s => s.taskId === t.id);
  const open = extra => openModal("taskDetail", { projectId: t.projectId, taskId: t.id, ...extra });
  const submit = async e => {
    e.preventDefault();
    if (!isValidUrl(link)) { setErr("Link chưa đúng – dán link Google Docs/Drive đã mở quyền xem."); return; }
    setBusy(true);
    try { await actions.submitHandoff(project, t, { url: normalizeUrl(link), note: "" }); setLink(null); } catch { /* toast */ } finally { setBusy(false); }
  };
  return (
    <div className={`hd-task ${late ? "late" : ""}`}>
      <i className="hd-task-ic"><Glyph name="doc" size={22} /></i>
      <div className="hd-task-b">
        <div className="hd-task-h"><b>{t.title}</b><em className={`hd-badge ${tone}`}>{label}</em></div>
        <span className="hd-due"><Glyph name="calendar" size={15} />Hạn bàn giao: <b className={late ? "txt-bad" : ""}>{t.dueDate ? dueLabel(t.dueDate) : "chưa đặt"}</b>{t.dueDate && daysUntil(t.dueDate) > 1 ? ` · ${formatDate(t.dueDate)}` : ""}</span>
        <span className="hd-prog"><span className="hd-bar"><i style={{ width: `${pct}%` }} /></span><small>{t.status === "submitted" ? `Đã nộp ${sent} lần, chờ duyệt` : sent ? `Đã nộp ${sent} lần` : pct ? `Đã hoàn thành ${pct}%` : "Chưa có kết quả nộp"}</small></span>
        <small className="hd-proj">{t.projectName}</small>
        {link !== null && (
          <form className="hd-submit" onSubmit={submit}>
            <input autoFocus value={link} onChange={e => { setLink(e.target.value); setErr(""); }} placeholder="Dán link kết quả – https://docs.google.com/..." aria-label="Link kết quả" />
            <button className="hd-btn green" disabled={busy || !link.trim()}>{busy ? "Đang nộp…" : "Nộp"}</button>
            <button type="button" className="hd-btn line" onClick={() => setLink(null)}>Huỷ</button>
            {err && <small className="txt-bad">{err}</small>}
            <small className="hd-hint">Nộp file thay vì link? <button type="button" className="ac-link" onClick={() => open()}>Mở nhiệm vụ để chọn file</button></small>
          </form>
        )}
      </div>
      <div className="hd-task-a">
        {canSubmit && inDoc && <button className="hd-btn green" onClick={() => navigate(`/bai-nhom/${t.projectId}?sec=${t.id}`)}><Glyph name="doc" size={16} />Mở phần bài của tôi</button>}
        {canSubmit && !inDoc && link === null && <button className="hd-btn green" onClick={() => setLink("")}><Glyph name="upload" size={16} />Nộp kết quả (Dán link)</button>}
        <button className={`hd-btn ${canSubmit ? "soft" : "line"}`} onClick={() => open()}>{t.status === "todo" ? "Bắt đầu thực hiện" : t.status === "submitted" ? "Xem bài đã nộp" : "Tiếp tục làm bài"}</button>
        {canSubmit && (risky || late) && <button className="hd-btn line" onClick={() => open({ stuck: true })}><Glyph name="life" size={15} />Tôi đang gặp khó khăn</button>}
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

        {offers.map(t => (
          <section key={t.id} className="hd-alert offer">
            <i><Glyph name="users" size={22} /></i>
            <span><b>Bạn được đề xuất tiếp nhận “{t.title}”</b><small>{t.projectName} · hạn {formatDate(t.dueDate)} · xem phần đã làm rồi chấp nhận hoặc từ chối</small></span>
            <button onClick={() => openModal("taskDetail", { projectId: t.projectId, taskId: t.id })}>Xem và xác nhận →</button>
          </section>
        ))}

        {attention.length > 0 && (
          <section className="hd-alert">
            <i>!</i>
            <span><b>Bạn có {attention.length} việc cần chú ý</b><small>{detectRisk(first, today) || RESCUE_STATES[rescueState(first, today)].label} · Cần cập nhật tình trạng hoặc bàn giao kết quả.</small></span>
            <button onClick={() => openModal("taskDetail", { projectId: first.projectId, taskId: first.id })}>Xem và xử lý ngay →</button>
          </section>
        )}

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
