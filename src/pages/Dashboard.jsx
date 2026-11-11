import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar, Card, Progress } from "../components/ui.jsx";
import { Donut, Glyph, Head, PageTop, SeeAll, StatTile, Trend } from "../components/Glyph.jsx";
import { EmptyProjects } from "../components/Shared.jsx";
import { addDays, daysUntil, dueLabel, formatDate, todayStr } from "../lib/date.js";
import { isDone, roleOf, memberName, workers } from "../lib/task.js";
import { PRIORITY, WEEKLY_HOUR_LIMIT } from "../lib/constants.js";
import { navigate } from "../lib/router.js";
import { PageHero } from "../components/Hero.jsx";
import TeacherPage from "./TeacherPage.jsx";

const estimateHours = t => Number(t.hours) || PRIORITY[t.priority]?.weight * 2 || 4;

// Cần chú ý: gộp việc của bạn cần xử lý + quyết định của nhóm trưởng, mỗi dòng dẫn thẳng tới nơi xử lý.
// Không lặp danh sách việc đầy đủ (đã có ở trang Công việc).
function Attention({ items }) {
  return (
    <Card className="dh-queue" title={<Head icon="list">Cần chú ý{items.length ? ` (${items.length})` : ""}</Head>} actions={<SeeAll onClick={() => navigate("/tasks")}>Tất cả công việc</SeeAll>}>
      {items.length ? (
        <div className="dq-list">
          {items.slice(0, 6).map(d => (
            <button key={d.id} className={`dq-row ${d.hot ? "hot" : ""}`} onClick={d.open}>
              <span className="dq-tag">{d.tag}</span>
              <span className="dq-text"><b>{d.title}</b><small>{d.meta}</small></span>
              <em>{d.cta || "Mở"} →</em>
            </button>
          ))}
          {items.length > 6 && <p className="td-muted">Còn {items.length - 6} mục khác trong trang Công việc.</p>}
        </div>
      ) : <p className="td-muted">Hôm nay không có việc nào cần chú ý. <button className="ac-link" onClick={() => navigate("/tasks")}>Xem công việc →</button></p>}
    </Card>
  );
}

const agoText = iso => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return `${Math.max(1, min)} phút trước`;
  if (min < 1440) return `${Math.round(min / 60)} giờ trước`;
  return `${Math.round(min / 1440)} ngày trước`;
};

// Hoạt động thật của các nhóm đang tham gia, mới nhất trước
function useActivity(projects) {
  const { backend } = useApp();
  const [byGroup, setByGroup] = useState({});
  const ids = projects.slice(0, 4).map(p => p.id).join(",");
  useEffect(() => {
    if (!ids) return undefined;
    const stop = ids.split(",").map(id => backend.watchActivity(id, list => setByGroup(s => ({ ...s, [id]: list })), () => {}));
    return () => stop.forEach(fn => fn());
  }, [backend, ids]);
  return Object.entries(byGroup).flatMap(([id, list]) => list.map(x => ({ ...x, group: id }))).sort((a, b) => (a.at < b.at ? 1 : -1));
}

const WEEK = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
function weekCounts(items, today) {
  const offset = (new Date(`${today}T00:00:00`).getDay() + 6) % 7;
  const days = WEEK.map((_, i) => addDays(today, i - offset));
  return days.map(d => (d > today ? null : items.filter(x => String(x.at).slice(0, 10) === d).length));
}

export default function Dashboard() {
  const { user, projects, myTasks, analysis, forecasts, tasksByProject, projectsLoaded, openModal } = useApp();
  const today = todayStr();

  const open = myTasks.filter(t => !isDone(t));
  const leaderProjects = projects.filter(p => roleOf(p, user.id) === "leader");
  const memberProjects = projects.filter(p => roleOf(p, user.id) === "member");

  const activity = useActivity(projects);
  const mine = projects.filter(p => roleOf(p, user.id) !== "teacher");
  const groupTasks = mine.flatMap(p => tasksByProject[p.id] || []);
  const groupDone = groupTasks.filter(isDone).length;
  const groupPct = groupTasks.length ? Math.round((groupDone / groupTasks.length) * 100) : 0;
  const people = new Set(mine.flatMap(p => workers(p).map(m => m.id))).size;
  const main = [...mine].sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)))[0];
  const tab = name => () => navigate(main ? `/projects/${main.id}?tab=${name}` : "/projects");
  const TOOLS = [
    ["search", "Tìm nguồn thông minh", tab("library"), "blue"],
    ["shield", "Kiểm tra đạo văn", () => navigate(main ? `/bai-nhom/${main.id}` : "/projects"), "green"],
    ["quote", "Trích dẫn tự động", tab("facts"), "blue"],
    ["check", "Kiểm tra chất lượng", tab("studio"), "blue"],
    ["life", "Cứu tiến độ", () => navigate("/rescue"), "rose"],
    ["chart", "Báo cáo đóng góp", tab("contribution"), "violet"]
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

  const tracked = projects.filter(p => roleOf(p, user.id) !== "teacher" && forecasts[p.id]?.finish);
  const lateProject = tracked.filter(p => !forecasts[p.id].onTrack).sort((a, b) => forecasts[a.id].slack - forecasts[b.id].slack)[0];
  const openLate = () => navigate(roleOf(lateProject, user.id) === "leader" ? "/rescue" : `/projects/${lateProject.id}?tab=rescue`);

  const mineAttention = open.filter(t => t.status !== "submitted").flatMap(t => {
    const n = daysUntil(t.dueDate);
    const base = { id: `m${t.kind}${t.id}`, title: t.title, meta: `${t.projectName || "Việc cá nhân"} · ${dueLabel(t.dueDate)}`, open: () => openTask(t), cta: t.status === "todo" ? "Bắt đầu" : "Làm tiếp" };
    if (t.status === "changes") return [{ ...base, rank: 0, hot: true, tag: "Cần sửa", cta: "Sửa bài" }];
    if (n < 0) return [{ ...base, rank: 1, hot: true, tag: "Quá hạn" }];
    if (n <= 3) return [{ ...base, rank: 3, tag: n === 0 ? "Hôm nay" : "Sắp hạn" }];
    return [];
  });
  const groupDue = mine.filter(p => p.deadline && daysUntil(p.deadline) >= 0 && daysUntil(p.deadline) <= 3)
    .map(p => ({ id: `g${p.id}`, rank: 4, tag: "Hạn nhóm", title: p.name, meta: `Deadline nộp bài nhóm · ${dueLabel(p.deadline)}`, open: () => navigate(`/projects/${p.id}`), cta: "Mở nhóm" }));
  const openTask = t => (t.kind === "group" ? openModal("taskDetail", { projectId: t.projectId, taskId: t.id }) : navigate("/tasks"));

  // Tài khoản chỉ làm giảng viên: tổng quan là trang theo dõi các nhóm
  if (projects.length && projects.every(p => roleOf(p, user.id) === "teacher")) return <TeacherPage />;

  // Nhóm đã hiện ở khối cảnh báo phía trên thì không lặp lại trong danh sách
  const queue = decisions.filter(d => d.id !== `l${lateProject?.id}`);
  const attention = [...mineAttention, ...queue.map(d => ({ ...d, rank: 2, cta: d.tag === "Chờ duyệt" ? "Duyệt" : "Xử lý" })), ...groupDue]
    .sort((a, b) => a.rank - b.rank);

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

  const firstName = user.name.replace(/\(.*?\)/g, "").trim().split(/\s+/).pop();
  return (
    <div className="dh">
      <div className="dh-main">
        <PageTop art="hero-home" title={`Xin chào, ${firstName}! 👋`} text="Cùng ONTA hoàn thành bài nhóm thật hiệu quả nhé!" />
        <div className="dh-stats">
          <StatTile icon="check" tone="blue" value={open.filter(t => t.status !== "submitted").length} label="Việc đang làm" onClick={() => navigate("/tasks?filter=open")} />
          <StatTile icon="clock" tone="orange" value={open.filter(t => { const d = daysUntil(t.dueDate); return d >= 0 && d <= 3; }).length} label="Sắp đến hạn" onClick={() => navigate("/tasks?filter=open")} />
          <StatTile icon="users" tone="green" value={people} label="Thành viên nhóm" onClick={() => navigate("/projects")} />
          <StatTile icon="star" tone="violet" value={`${groupPct}%`} label="Hoàn thành nhóm" title={`${groupDone}/${groupTasks.length} việc nhóm đã xong`} onClick={() => navigate("/projects")} />
        </div>
        {lateProject && (
          <button className="dh-alert" onClick={openLate}>
            <span><b>{lateProject.name} dự kiến trễ {-forecasts[lateProject.id].slack} ngày</b><small>Về đích {formatDate(forecasts[lateProject.id].finish)}, deadline {formatDate(lateProject.deadline)}</small></span>
            <em>Mở Cứu tiến độ</em>
          </button>
        )}
        <div className="dh-row">
          <Attention items={attention} />
          <Card title={<Head icon="target" tone="violet">Bộ công cụ nhanh</Head>}>
            <div className="dh-tools">
              {TOOLS.map(([icon, label, go, tone]) => <button key={label} onClick={go}><i className={tone}><Glyph name={icon} size={22} /></i>{label}</button>)}
            </div>
          </Card>
        </div>
        <div className="dh-row">
          <Card title={<Head icon="chart">Tiến độ học tập & làm việc nhóm</Head>} actions={<SeeAll onClick={() => navigate("/projects")}>Chi tiết</SeeAll>}>
            <div className="dh-prog">
              <div className="wk-donut"><Donut value={groupPct} label={`Đã xong ${groupDone} trên ${groupTasks.length} việc nhóm`} /><small>Tổng tiến độ bài nhóm</small></div>
              <div className="dh-trend"><Trend values={weekCounts(activity, today)} labels={WEEK} /><small>Số hoạt động của nhóm mỗi ngày trong tuần</small></div>
            </div>
          </Card>
          <div className="dh-pair one">
            <section className="dh-pro">
              <b>👑 ONTA Pro</b>
              <p>Giải pháp toàn diện cho nhóm của bạn</p>
              <button onClick={() => navigate("/bang-gia")}>Khám phá ngay →</button>
              <img src="/art/rocket.png" alt="" />
            </section>
          </div>
        </div>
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
        {tracked.length > 0 && (
          <Card title={<Head icon="chart">Sức khỏe nhóm</Head>} actions={<SeeAll onClick={() => navigate("/projects")}>Các nhóm</SeeAll>}>
            <div className="dh-health">
              {tracked.map(p => { const fc = forecasts[p.id]; return (
                <button key={p.id} className={`dh-hl ${fc.onTrack ? "ok" : "bad"}`} onClick={() => navigate(`/projects/${p.id}?tab=rescue`)}>
                  <span><b>{p.name}</b><small>{roleOf(p, user.id) === "leader" ? "Bạn là nhóm trưởng" : "Bạn là thành viên"} · deadline {formatDate(p.deadline)}</small></span>
                  <em>{fc.onTrack ? "Kịp hạn" : `Trễ ${-fc.slack} ngày`}</em>
                </button>
              ); })}
            </div>
          </Card>
        )}
        <Card title={<Head icon="clock">Hoạt động gần đây</Head>}>
          {activity.length ? (
            <div className="dh-acts">{activity.slice(0, 6).map(x => (
              <div key={x.group + x.at + x.text}>
                <Avatar name={x.byName || "?"} id={x.by || x.byName} size={32} />
                <p><b>{x.byName}</b> {x.text}<small>{agoText(x.at)}</small></p>
              </div>
            ))}</div>
          ) : <p className="td-muted">Chưa có hoạt động nào. Khi nhóm bắt đầu làm việc, mọi thay đổi sẽ hiện ở đây.</p>}
        </Card>
      </aside>
    </div>
  );
}
