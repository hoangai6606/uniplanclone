import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card, Progress } from "../components/ui.jsx";
import { EmptyProjects } from "../components/Shared.jsx";
import { daysUntil, dueLabel, formatDate, todayStr } from "../lib/date.js";
import { isDone, roleOf, memberName } from "../lib/task.js";
import { PRIORITY, WEEKLY_HOUR_LIMIT } from "../lib/constants.js";
import { navigate } from "../lib/router.js";
import { PageHero } from "../components/Hero.jsx";
import { ForecastStrip } from "../components/Rescue.jsx";
import TeacherPage from "./TeacherPage.jsx";

const estimateHours = t => Number(t.hours) || PRIORITY[t.priority]?.weight * 2 || 4;

// Góc học tập hôm nay: kỳ thi gần nhất + số phút tập trung (dữ liệu của trang Góc học tập)
function StudyToday({ userId }) {
  const data = useMemo(() => { try { return JSON.parse(localStorage.getItem(`onta_study_${userId}`) || "{}"); } catch { return {}; } }, [userId]);
  const today = todayStr();
  const exam = (data.exams || []).filter(e => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date))[0];
  const mins = (data.sessions || []).filter(x => x.date === today).reduce((a, x) => a + x.min, 0);
  const n = exam ? daysUntil(exam.date) : null;
  return (
    <Card title="Góc học tập hôm nay" description="Kỳ thi gần nhất và thời gian tập trung của bạn."
      actions={<button className="btn btn-soft btn-small" onClick={() => navigate("/study")}>Mở</button>}>
      <div className="dash-study">
        <div className={`dash-exam ${n !== null && n <= 3 ? "hot" : ""}`}>
          {exam ? <><b>{n === 0 ? "Hôm nay" : n}</b><small>{n === 0 ? "thi" : "ngày nữa thi"}</small><span>{exam.subject}</span>{!exam.planned && <button className="ac-link" onClick={() => navigate("/study")}>Lên lịch ôn →</button>}</>
            : <><b>—</b><span>Chưa có lịch thi</span><button className="ac-link" onClick={() => navigate("/study")}>+ Thêm kỳ thi</button></>}
        </div>
        <div className="dash-focus">
          <b>{mins}<small> phút</small></b><span>đã tập trung hôm nay</span>
          <button className="btn btn-primary btn-small" onClick={() => navigate("/study")}>▶ Bắt đầu 25 phút</button>
        </div>
      </div>
    </Card>
  );
}

const TOOLS = [
  ["📁", "Tủ tài liệu", "/docs", "blue"],
  ["🛟", "Cứu tiến độ", "/rescue", "rose"],
  ["⏱", "Pomodoro", "/study", "amber"],
  ["🎓", "Tính GPA", "/study", "violet"],
  ["🗓", "Lịch", "/calendar", "green"],
  ["💎", "Bảng giá", "/bang-gia", "violet"]
];
const dueRank = t => (t.status === "changes" ? 0 : 1);

// Công việc của bạn: mỗi lần chỉ một nút chính, ở việc gấp nhất
function WorkQueue({ tasks, forecasts, onOpen }) {
  const [tab, setTab] = useState("todo");
  const groups = {
    todo: tasks.filter(t => !isDone(t) && t.status !== "submitted").sort((a, b) => dueRank(a) - dueRank(b) || String(a.dueDate).localeCompare(String(b.dueDate))),
    wait: tasks.filter(t => t.status === "submitted"),
    done: tasks.filter(isDone)
  };
  const list = groups[tab].slice(0, 4);
  return (
    <Card title="Công việc của bạn" actions={<button className="ac-link" onClick={() => navigate("/tasks")}>Xem tất cả</button>}>
      <div className="dh-tabs" role="tablist">
        {[["todo", "Cần làm"], ["wait", "Chờ duyệt"], ["done", "Đã hoàn thành"]].map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label} ({groups[id].length})</button>)}
      </div>
      {list.length ? list.map((t, i) => {
        const n = daysUntil(t.dueDate);
        const f = t.kind === "group" ? forecasts[t.projectId]?.tasks[t.id] : null;
        const first = tab === "todo" && i === 0;
        return (
          <div key={t.kind + t.id} className="dh-work">
            <div className="dh-work-t">
              <b>{t.title}</b>
              <small>{t.projectName || "Việc cá nhân"} · Hạn {formatDate(t.dueDate)}</small>
              {f && <span className="dh-bar"><i style={{ width: `${Math.round(f.progress * 100)}%` }} /></span>}
            </div>
            {!isDone(t) && n <= 2 && <em className={`dh-due ${n < 0 ? "late" : ""}`}>{t.status === "changes" ? "Cần sửa" : dueLabel(t.dueDate)}</em>}
            <button className={`btn btn-small ${first ? "btn-primary" : "btn-outline"}`} onClick={() => onOpen(t)}>{tab !== "todo" ? "Xem" : t.status === "todo" ? "Bắt đầu" : "Tiếp tục làm bài"}</button>
          </div>
        );
      }) : <p className="td-muted">{tab === "todo" ? "Bạn chưa có việc cần làm." : tab === "wait" ? "Không có bài nào đang chờ duyệt." : "Chưa có việc nào hoàn thành."}</p>}
    </Card>
  );
}

const agoText = iso => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return `${Math.max(1, min)} phút trước`;
  if (min < 1440) return `${Math.round(min / 60)} giờ trước`;
  return `${Math.round(min / 1440)} ngày trước`;
};

// Hoạt động gần đây của các nhóm đang tham gia
function RecentActivity({ projects }) {
  const { backend } = useApp();
  const [byGroup, setByGroup] = useState({});
  const ids = projects.slice(0, 4).map(p => p.id).join(",");
  useEffect(() => {
    if (!ids) return undefined;
    const stop = ids.split(",").map(id => backend.watchActivity(id, list => setByGroup(s => ({ ...s, [id]: list })), () => {}));
    return () => stop.forEach(fn => fn());
  }, [backend, ids]);
  const items = Object.entries(byGroup).flatMap(([id, list]) => list.map(x => ({ ...x, group: id }))).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 4);
  if (!items.length) return null;
  return (
    <Card title="Hoạt động gần đây">
      <div className="dh-acts">{items.map(x => <p key={x.group + x.at + x.text}><b>{x.byName}</b> {x.text}<small>{agoText(x.at)}</small></p>)}</div>
    </Card>
  );
}

export default function Dashboard() {
  const { user, projects, myTasks, analysis, forecasts, tasksByProject, projectsLoaded, openModal } = useApp();
  const today = todayStr();

  const open = myTasks.filter(t => !isDone(t));
  const leaderProjects = projects.filter(p => roleOf(p, user.id) === "leader");
  const memberProjects = projects.filter(p => roleOf(p, user.id) === "member");
  const reviewCount = leaderProjects.reduce((s, p) => s + (analysis[p.id]?.reviewQueue.length || 0), 0);
  const changesCount = open.filter(t => t.status === "changes").length;

  const stats = [
    { label: "Việc hôm nay", value: open.filter(t => t.dueDate === today || daysUntil(t.dueDate) < 0).length, desc: "Đến hạn hoặc đã quá hạn", icon: "✓", cls: "icon-blue", go: "/tasks?filter=open" },
    { label: "Sắp đến hạn", value: open.filter(t => { const d = daysUntil(t.dueDate); return d > 0 && d <= 3; }).length, desc: "Trong 3 ngày tới", icon: "◷", cls: "icon-yellow", go: "/tasks?filter=open" },
    leaderProjects.length
      ? { label: "Chờ bạn duyệt", value: reviewCount, desc: "Bài bàn giao của thành viên", icon: "⇪", cls: "icon-blue", go: "/rescue" }
      : { label: "Cần chỉnh sửa", value: changesCount, desc: "Bị yêu cầu sửa", icon: "↺", cls: "icon-blue", go: "/tasks?filter=changes" },
    { label: "Nhóm đang tham gia", value: projects.length, desc: `${leaderProjects.length} nhóm bạn làm nhóm trưởng`, icon: "♙", cls: "icon-green", go: "/projects" }
  ];

  // Nhóm trưởng: bài chờ duyệt và vấn đề cần quyết định
  const decisions = leaderProjects.flatMap(p => {
    const task = t => () => openModal("taskDetail", { projectId: p.id, taskId: t.id });
    const fc = forecasts[p.id];
    return [
      ...(analysis[p.id]?.reviewQueue || []).map(t => ({ id: `r${t.id}`, tag: "Chờ duyệt", title: t.title, meta: `${memberName(p, t.assigneeId)} · ${p.name}`, open: task(t) })),
      ...(tasksByProject[p.id] || []).filter(t => t.status === "help" && !t.deferred).map(t => ({ id: `h${t.id}`, tag: "Cần hỗ trợ", title: t.title, meta: `${memberName(p, t.assigneeId)} · ${p.name}`, open: task(t) })),
      ...(fc?.finish && !fc.onTrack ? [{ id: `l${p.id}`, tag: "Dự kiến trễ", title: `${p.name} trễ ${-fc.slack} ngày`, meta: "Mở Cứu tiến độ để chọn cách xử lý", open: () => navigate(`/projects/${p.id}?tab=rescue`) }] : [])
    ];
  });

  const weekOpen = open.filter(t => t.status !== "submitted" && daysUntil(t.dueDate) <= 6);
  const hours = weekOpen.reduce((s, t) => s + estimateHours(t), 0);
  const load = hours > WEEKLY_HOUR_LIMIT ? ["bad", "Quá tải: dời bớt hoặc nhờ nhóm chia lại"]
    : hours > WEEKLY_HOUR_LIMIT * 0.6 ? ["warn", "Khá nặng: ưu tiên việc gần hạn"] : ["ok", "Vừa sức"];
  const top3 = [...weekOpen]
    .sort((a, b) => daysUntil(a.dueDate) - daysUntil(b.dueDate) || (PRIORITY[b.priority]?.weight || 2) - (PRIORITY[a.priority]?.weight || 2))
    .slice(0, 3);

  const upcomingDeadlines = projects
    .map(p => ({ id: p.id, name: p.name, date: p.deadline, kind: "Deadline nhóm" }))
    .concat(myTasks.filter(t => t.kind === "personal" && !isDone(t)).map(t => ({ id: t.id, name: t.title, date: t.dueDate, kind: t.type || "Cá nhân" })))
    .filter(x => daysUntil(x.date) >= -1)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 5);

  const tracked = projects.filter(p => roleOf(p, user.id) !== "teacher" && forecasts[p.id]?.finish);
  const lateProject = tracked.filter(p => !forecasts[p.id].onTrack).sort((a, b) => forecasts[a.id].slack - forecasts[b.id].slack)[0];
  const openLate = () => navigate(roleOf(lateProject, user.id) === "leader" ? "/rescue" : `/projects/${lateProject.id}?tab=rescue`);

  const openTask = t => (t.kind === "group" ? openModal("taskDetail", { projectId: t.projectId, taskId: t.id }) : navigate("/tasks"));
  const next = [...open].filter(t => t.status !== "submitted").sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)))[0];

  // Tài khoản chỉ làm giảng viên: tổng quan là trang theo dõi các nhóm
  if (projects.length && projects.every(p => roleOf(p, user.id) === "teacher")) return <TeacherPage />;

  // Nhóm đã hiện ở khối cảnh báo phía trên thì không lặp lại trong danh sách
  const queue = decisions.filter(d => d.id !== `l${lateProject?.id}`);

  if (projectsLoaded && !projects.length && !myTasks.length) {
    return (
      <>
      <PageHero art="team" eyebrow="Chào mừng đến ONTA" title="Cùng nhóm bắt đầu dự án đầu tiên"
        text="Tạo nhóm, mời bạn bè bằng mã 6 ký tự và giao việc có đầu ra rõ ràng." />
      <Card title="Bắt đầu với ONTA" description="3 bước để nhóm bạn chạy trơn tru.">
        <ol className="steps">
          <li><b>Tạo nhóm</b> và chọn mẫu công việc (Báo cáo / Thuyết trình / Dự án).</li>
          <li><b>Gửi mã mời</b> cho thành viên qua Zalo để họ tham gia.</li>
          <li><b>Giao việc có đầu ra</b>, thành viên bàn giao link, bạn duyệt – ONTA tự cảnh báo khi có nguy cơ trễ.</li>
        </ol>
        <EmptyProjects />
      </Card>
      </>
    );
  }

  return (
    <div className="dh">
      <div className="dh-main">
        {lateProject && (
          <button className="dh-alert" onClick={openLate}>
            <span><b>{lateProject.name} dự kiến trễ {-forecasts[lateProject.id].slack} ngày</b><small>Về đích {formatDate(forecasts[lateProject.id].finish)}, deadline {formatDate(lateProject.deadline)}</small></span>
            <em>Mở Cứu tiến độ</em>
          </button>
        )}
        <div className="dh-stats">
          {stats.map(s => (
            <button key={s.label} className="dh-stat" disabled={!s.go} onClick={() => s.go && navigate(s.go)}>
              <i className={`stat-icon ${s.cls}`}>{s.icon}</i>
              <span><b>{s.value}</b><small>{s.label}</small></span>
            </button>
          ))}
        </div>
        {queue.length > 0 && (
          <Card title={`Cần bạn quyết định (${queue.length})`} description="Bài chờ duyệt và những việc đang cần nhóm trưởng.">
            <div className="dq-list">
              {queue.slice(0, 6).map(d => <button key={d.id} className="dq-row" onClick={d.open}><span className="dq-tag">{d.tag}</span><span className="dq-text"><b>{d.title}</b><small>{d.meta}</small></span><em>Mở</em></button>)}
            </div>
          </Card>
        )}
        <WorkQueue tasks={myTasks} forecasts={forecasts} onOpen={openTask} />
        <Card title="Tiến độ các nhóm" actions={<button className="ac-link" onClick={() => navigate("/projects")}>Xem tất cả</button>}>
          <div className="dh-groups">
            {projects.length ? projects.slice(0, 4).map(p => {
              const list = tasksByProject[p.id] || [];
              const done = list.filter(isDone).length;
              return (
                <button key={p.id} className="dh-group" onClick={() => navigate(`/projects/${p.id}`)}>
                  <span><b>{p.name}</b><small>{done}/{list.length} việc đã xong{p.deadline ? ` · Deadline ${formatDate(p.deadline)}` : ""}</small></span>
                  <Progress value={list.length ? (done / list.length) * 100 : 0} />
                </button>
              );
            }) : <EmptyProjects />}
          </div>
        </Card>
        {tracked.length > 0 && (
          <details className="room-more dash-fc"><summary><b>Dự báo về đích ({tracked.length} nhóm)</b><span>Ngày về đích từng nhóm</span></summary>
            <div className="fc-list">
              {tracked.map(p => (
                <div key={p.id} className="fc-list-item clickable" onClick={() => navigate(`/projects/${p.id}?tab=rescue`)}>
                  <div className="fc-list-name"><b>{p.name}</b><small>{roleOf(p, user.id) === "leader" ? "Bạn là nhóm trưởng" : "Bạn là thành viên"}</small></div>
                  <ForecastStrip project={p} forecast={forecasts[p.id]} compact />
                </div>
              ))}
            </div>
          </details>
        )}
        <details className="room-more dash-fc"><summary><b>Tuần này của bạn</b><span>{hours} giờ / {WEEKLY_HOUR_LIMIT} giờ · {load[1]}</span></summary>
          <Progress value={(hours / WEEKLY_HOUR_LIMIT) * 100} tone={hours > WEEKLY_HOUR_LIMIT ? "red" : undefined} />
          {top3.map((t, i) => (
            <div key={t.id} className="contrib-row top3-row">
              <strong>{i + 1}</strong>
              <div>{t.title}<div className="contrib-meta">{t.projectName}</div></div>
              <div className="top3-due" style={{ color: daysUntil(t.dueDate) < 0 ? "var(--red)" : "var(--muted)" }}>{dueLabel(t.dueDate)}</div>
            </div>
          ))}
        </details>
      </div>

      <aside className="dh-side">
        <Card title="Lịch sắp tới" actions={<button className="ac-link" onClick={() => openModal("deadline")}>+ Thêm</button>}>
          <div className="dh-dates">
            {upcomingDeadlines.length ? upcomingDeadlines.slice(0, 3).map(d => {
              const n = daysUntil(d.date);
              return (
                <div key={d.id} className="dh-date">
                  <i><b>{d.date.slice(8, 10)}</b><small>Th{Number(d.date.slice(5, 7))}</small></i>
                  <span><b>{d.name}</b><small>{d.kind}</small></span>
                  {n <= 3 && <em className={n < 0 ? "late" : ""}>{dueLabel(d.date)}</em>}
                </div>
              );
            }) : <p className="td-muted">Chưa có deadline nào.</p>}
          </div>
        </Card>
        <Card title="Công cụ nhanh">
          <div className="dh-tools">
            {TOOLS.map(([icon, label, to, tone]) => <button key={label} onClick={() => navigate(to)}><i className={tone}>{icon}</i>{label}</button>)}
          </div>
        </Card>
        <RecentActivity projects={projects} />
        <StudyToday userId={user.id} />
        {next && (
          <section className="dh-tip">
            <b>Gợi ý hôm nay</b>
            <p>Hoàn thành “{next.title}” trước {formatDate(next.dueDate)} để không sát hạn.</p>
            <button className="btn btn-outline btn-small" onClick={() => openTask(next)}>Đi đến bài làm</button>
          </section>
        )}
      </aside>
    </div>
  );
}
