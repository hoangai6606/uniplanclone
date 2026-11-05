import { useMemo } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Card, Empty, Progress } from "../components/ui.jsx";
import { TaskRow, ProjectCard, EmptyProjects } from "../components/Shared.jsx";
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

export default function Dashboard() {
  const { user, projects, myTasks, analysis, forecasts, tasksByProject, projectsLoaded, openModal } = useApp();
  const today = todayStr();

  const open = myTasks.filter(t => !isDone(t));
  const leaderProjects = projects.filter(p => roleOf(p, user.id) === "leader");
  const memberProjects = projects.filter(p => roleOf(p, user.id) === "member");
  const reviewCount = leaderProjects.reduce((s, p) => s + (analysis[p.id]?.reviewQueue.length || 0), 0);
  const changesCount = open.filter(t => t.status === "changes").length;

  const stats = [
    { label: "Việc hôm nay", value: open.filter(t => t.dueDate === today || daysUntil(t.dueDate) < 0).length, desc: "Đến hạn hoặc đã quá hạn", icon: "✓", cls: "icon-purple" },
    { label: "Sắp đến hạn", value: open.filter(t => { const d = daysUntil(t.dueDate); return d > 0 && d <= 3; }).length, desc: "Trong 3 ngày tới", icon: "◷", cls: "icon-yellow" },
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

  const urgent = stats[0].value;
  const doneCount = myTasks.filter(isDone).length;
  const donePct = myTasks.length ? Math.round((doneCount / myTasks.length) * 100) : 0;
  const tracked = projects.filter(p => roleOf(p, user.id) !== "teacher" && forecasts[p.id]?.finish);
  const lateProject = tracked.filter(p => !forecasts[p.id].onTrack).sort((a, b) => forecasts[a.id].slack - forecasts[b.id].slack)[0];
  const hero = lateProject
    ? {
        art: "reminders", tone: "rose", eyebrow: "⚡ Cảnh báo sớm",
        title: `${lateProject.name} dự kiến trễ ${-forecasts[lateProject.id].slack} ngày`,
        text: `Nếu giữ nhịp hiện tại, nhóm về đích ${formatDate(forecasts[lateProject.id].finish)} – sau deadline ${formatDate(lateProject.deadline)}. ${roleOf(lateProject, user.id) === "leader" ? "Mở phòng cứu hộ để xem kế hoạch cứu 1 chạm." : "Cập nhật nhanh việc của bạn để nhóm trưởng kịp xoay xở."}`,
        cta: () => navigate(roleOf(lateProject, user.id) === "leader" ? "/rescue" : `/projects/${lateProject.id}?tab=rescue`)
      }
    : !open.length
    ? { art: "celebrate", tone: "green", eyebrow: "Tuyệt vời!", title: "Bạn đã xong hết việc rồi 🎉", text: "Không còn việc nào đang chờ. Nghỉ ngơi một chút hoặc thêm deadline mới cho tuần tới." }
    : urgent > 0
      ? { art: "reminders", tone: "rose", eyebrow: "Nhắc nhẹ", title: `Có ${urgent} việc cần làm ngay hôm nay`, text: "Làm từng việc nhỏ trước – hoặc báo “Cần hỗ trợ” sớm để nhóm kịp xoay xở." }
      : { art: "planner", tone: "violet", eyebrow: "Mọi thứ đang trong tầm tay", title: "Từng bước nhỏ, tiến bộ lớn.", text: `Bạn còn ${open.length} việc đang mở và không có việc nào gấp hôm nay.` };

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
    <>
      <PageHero {...hero}
        actions={<>
          <button className="btn btn-primary" onClick={() => navigate("/tasks?filter=open")}>Xem việc cần làm ngay</button>
          <button className="btn btn-glass" onClick={hero.cta || (() => navigate("/calendar"))}>{hero.cta ? "Mở Cứu tiến độ" : "Mở lịch"}</button>
        </>}
        chips={[
          { icon: "✓", tone: "green", value: `${donePct}%`, label: "đã hoàn thành" },
          { icon: "◷", tone: "yellow", value: stats[1].value, label: "việc sắp đến hạn" }
        ]} />

      <div className="stats">
        {stats.map(s => (
          <div key={s.label} className={`stat-card ${s.go ? "clickable" : ""}`} onClick={() => s.go && navigate(s.go)}>
            <div className="stat-top"><span>{s.label}</span><span className={`stat-icon ${s.cls}`}>{s.icon}</span></div>
            <div className="stat-value">{s.value}</div>
            <div className="stat-description">{s.desc}</div>
          </div>
        ))}
      </div>

      {queue.length > 0 && (
        <Card style={{ marginBottom: 22 }} title={`Cần bạn quyết định (${queue.length})`} description="Bài chờ duyệt và những việc đang cần nhóm trưởng.">
          <div className="dq-list">
            {queue.slice(0, 6).map(d => <button key={d.id} className="dq-row" onClick={d.open}><span className="dq-tag">{d.tag}</span><span className="dq-text"><b>{d.title}</b><small>{d.meta}</small></span><em>Mở</em></button>)}
          </div>
        </Card>
      )}

      {tracked.length > 0 && (
        <details className="room-more dash-fc"><summary><b>Dự báo về đích ({tracked.length} nhóm)</b><span>Ngày về đích từng nhóm</span></summary>
        <Card style={{ marginBottom: 22 }} title="Dự báo về đích" description="ONTA tính từ khối lượng còn lại, tốc độ từng người và chuỗi phụ thuộc – cập nhật liên tục.">
          <div className="fc-list">
            {tracked.map(p => (
              <div key={p.id} className="fc-list-item clickable" onClick={() => navigate(`/projects/${p.id}?tab=rescue`)}>
                <div className="fc-list-name"><b>{p.name}</b><small>{roleOf(p, user.id) === "leader" ? "Bạn là nhóm trưởng" : "Bạn là thành viên"}</small></div>
                <ForecastStrip project={p} forecast={forecasts[p.id]} compact />
              </div>
            ))}
          </div>
        </Card>
        </details>
      )}

      <div className="dash-duo">
      <Card title="Tuần này của bạn" description="Gộp việc cá nhân và việc nhóm trong 7 ngày tới. Việc chưa nhập giờ được ước tính theo mức ưu tiên.">
        <div className="group-progress-line">
          <span>Khối lượng: <strong>{hours} giờ</strong> / {WEEKLY_HOUR_LIMIT} giờ <span className={`contrib-flag ${load[0]}`}>{load[1]}</span></span>
        </div>
        <Progress value={(hours / WEEKLY_HOUR_LIMIT) * 100} tone={hours > WEEKLY_HOUR_LIMIT ? "red" : undefined} />
        <h4 className="section-label">3 việc quan trọng nhất</h4>
        {top3.length ? top3.map((t, i) => (
          <div key={t.id} className="contrib-row top3-row">
            <strong>{i + 1}</strong>
            <div>{t.title}<div className="contrib-meta">{t.projectName}</div></div>
            <div className="top3-due" style={{ color: daysUntil(t.dueDate) < 0 ? "var(--red)" : "var(--muted)" }}>{dueLabel(t.dueDate)}</div>
          </div>
        )) : <Empty>Không có việc gấp. Bạn đang rất ổn!</Empty>}
      </Card>
      <StudyToday userId={user.id} />
      </div>

      <div className="content-grid">
        <Card title="Việc của tôi" description="Việc được giao từ nhóm và việc cá nhân, sắp theo hạn."
          actions={<button className="btn btn-soft btn-small" onClick={() => navigate("/tasks")}>Xem tất cả</button>}>
          <div className="task-list">
            {open.length ? open.slice(0, 6).map(t => <TaskRow key={t.kind + t.id} task={t} />) : <Empty>Bạn chưa có việc cần làm.</Empty>}
          </div>
        </Card>

        <Card title="Deadline sắp tới" description="Deadline chung của nhóm và deadline cá nhân."
          actions={<button className="btn btn-soft btn-small" onClick={() => openModal("deadline")}>+ Thêm</button>}>
          <div className="deadline-list">
            {upcomingDeadlines.length ? upcomingDeadlines.map(d => {
              const n = daysUntil(d.date);
              return (
                <div key={d.id} className="deadline-item">
                  <div style={{ minWidth: 0 }}>
                    <div className="deadline-name">{d.name}</div>
                    <div className="deadline-meta">{d.kind} · {formatDate(d.date)}</div>
                  </div>
                  <span className={`badge ${n < 0 ? "badge-red" : n <= 2 ? "badge-yellow" : "badge-blue"}`}>{dueLabel(d.date)}</span>
                </div>
              );
            }) : <Empty>Chưa có deadline nào.</Empty>}
          </div>
        </Card>
      </div>

      <Card title="Tiến độ các nhóm" description="Tình hình các nhóm bạn đang tham gia."
        actions={<button className="btn btn-soft btn-small" onClick={() => navigate("/projects")}>Xem tất cả nhóm</button>}>
        <div className="group-grid">
          {projects.length ? projects.slice(0, 4).map(p => <ProjectCard key={p.id} project={p} tasks={tasksByProject[p.id]} />) : <div style={{ gridColumn: "1 / -1" }}><EmptyProjects /></div>}
        </div>
      </Card>
    </>
  );
}
