import { useApp } from "../context/AppContext.jsx";
import { Card, Empty, Progress, ExternalLink } from "../components/ui.jsx";
import { Contribution, printContribution } from "../components/Shared.jsx";
import { roleOf, isDone } from "../lib/task.js";
import { HEALTH_LABEL } from "../lib/risk.js";
import { formatDate, formatDateTime } from "../lib/date.js";
import { navigate } from "../lib/router.js";

export default function TeacherPage() {
  const { user, projects, tasksByProject, analysis, notify } = useApp();
  // Nhóm cần chú ý lên trước
  const RANK = { danger: 0, warning: 1, ok: 2 };
  const list = projects.filter(p => roleOf(p, user.id) === "teacher").sort((a, b) => (RANK[analysis[a.id]?.status] ?? 2) - (RANK[analysis[b.id]?.status] ?? 2));

  return (
    <>
      <div className="teacher-banner">
        <div className="teacher-banner-icon">◉</div>
        <div>
          <div className="teacher-banner-title">Teacher View</div>
          <div className="teacher-banner-text">Chế độ chỉ xem dành cho giảng viên: tiến độ, bài nộp cuối và đóng góp của từng thành viên dựa trên lịch sử bàn giao – duyệt.</div>
        </div>
      </div>
      {!list.length && <Card><Empty>Bạn chưa được mời theo dõi nhóm nào. Hãy nhập <b>mã giảng viên</b> do nhóm trưởng gửi.</Empty></Card>}
      {list.map(p => {
        const tasks = tasksByProject[p.id] || [];
        const progress = tasks.length ? Math.round((tasks.filter(isDone).length / tasks.length) * 100) : 0;
        const health = HEALTH_LABEL[analysis[p.id]?.status || "ok"];
        return (
          <Card key={p.id} style={{ marginBottom: 20 }} title={p.name} description={`${p.course} · ${p.description}`}
            actions={<>
              <button className="btn btn-outline btn-small" onClick={() => { if (!printContribution(p, tasks)) notify("Trình duyệt chặn cửa sổ in.", "error"); }}>In bảng đóng góp</button>
              <button className="btn btn-primary btn-small" onClick={() => navigate(`/projects/${p.id}`)}>Xem chi tiết</button>
            </>}>
            <div className="mini-stats">
              <div className="mini-stat"><div className="mini-stat-label">Tiến độ</div><div className="mini-stat-value">{progress}%</div></div>
              <div className="mini-stat"><div className="mini-stat-label">Việc đã duyệt</div><div className="mini-stat-value">{tasks.filter(isDone).length}/{tasks.length}</div></div>
              <div className="mini-stat"><div className="mini-stat-label">Có minh chứng</div><div className="mini-stat-value">{tasks.filter(t => (t.handoffs || []).length).length}/{tasks.length}</div></div>
              <div className="mini-stat"><div className="mini-stat-label">Tình trạng</div><div className="mini-stat-value"><span className={`badge ${health.badge}`}>{health.text}</span></div></div>
              <div className="mini-stat"><div className="mini-stat-label">Deadline</div><div className="mini-stat-value" style={{ fontSize: 16 }}>{formatDate(p.deadline)}</div></div>
            </div>
            <Progress value={progress} />
            <div className="submit-box" style={{ margin: "16px 0" }}>
              <div className="submit-status" style={{ margin: 0 }}>
                <span>Bài nộp cuối cùng</span>
                {p.finalSubmission?.url
                  ? <span><ExternalLink href={p.finalSubmission.url}>↗ Mở bài nộp</ExternalLink> <small className="muted">{formatDateTime(p.finalSubmission.at)}</small></span>
                  : <span className="badge badge-gray">Chưa nộp</span>}
              </div>
            </div>
            <Contribution project={p} readOnly />
          </Card>
        );
      })}
    </>
  );
}
