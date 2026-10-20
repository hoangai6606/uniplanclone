import { useApp } from "../context/AppContext.jsx";
import { Card, Empty } from "../components/ui.jsx";
import { RiskCard } from "../components/Shared.jsx";
import { roleOf } from "../lib/task.js";
import { HEALTH_LABEL } from "../lib/risk.js";
import { navigate } from "../lib/router.js";
import { PageHero } from "../components/Hero.jsx";

export default function RescuePage() {
  const { user, projects, analysis, tasksByProject } = useApp();
  const leaderProjects = projects.filter(p => roleOf(p, user.id) === "leader");
  const memberProjects = projects.filter(p => roleOf(p, user.id) === "member");

  const myRisks = memberProjects.flatMap(p => (analysis[p.id]?.risks || [])
    .filter(r => {
      const t = (tasksByProject[p.id] || []).find(x => x.id === r.taskId);
      return t && (t.assigneeId === user.id || t.assigneeId === "all") && r.code !== "WAITING_REVIEW";
    })
    .map(r => ({ project: p, risk: r })));

  const high = leaderProjects.reduce((s, p) => s + (analysis[p.id]?.high || 0), 0);
  const total = leaderProjects.reduce((s, p) => s + (analysis[p.id]?.risks.length || 0), 0) + myRisks.length;

  return (
    <>
      {total === 0
        ? <PageHero art="celebrate" tone="green" eyebrow="Mọi thứ ổn"
            title="Không có việc nào cần cứu!"
            text="Tất cả đều đang đúng tiến độ. UniPlan sẽ báo ngay khi có việc lỡ mốc hoặc sắp trễ." />
        : <PageHero art="reminders" tone="rose" eyebrow="Cứu tiến độ"
            title={high ? `${high} việc có nguy cơ trễ cao` : `${total} việc cần chú ý`}
            text="Nhắc qua Zalo, gia hạn, tách việc hoặc giao lại cho người ít việc nhất – xử lý sớm để cả nhóm không bị kéo theo."
            chips={[
              { icon: "⚑", tone: "red", value: high, label: "nguy cơ cao" },
              { icon: "!", tone: "yellow", value: total - high, label: "cần chú ý" }
            ]} />}

      {leaderProjects.length === 0 && memberProjects.length === 0 && <Card><Empty>Bạn chưa tham gia nhóm nào.</Empty></Card>}

      {leaderProjects.map(p => {
        const a = analysis[p.id];
        const health = HEALTH_LABEL[a?.status || "ok"];
        return (
          <Card key={p.id} style={{ marginBottom: 20 }}
            title={<>{p.name} <span className={`badge ${health.badge}`} style={{ marginLeft: 6, verticalAlign: "middle" }}>{health.text}</span></>}
            description={`Điểm sức khỏe tiến độ: ${a?.health ?? 100}/100 · ${a?.high || 0} nguy cơ cao · ${a?.medium || 0} cần chú ý · ${a?.reviewQueue.length || 0} chờ duyệt`}
            actions={<button className="btn btn-soft btn-small" onClick={() => navigate(`/projects/${p.id}?tab=rescue`)}>Mở nhóm</button>}>
            <div className="risk-list">
              {a?.risks.length ? a.risks.map(r => <RiskCard key={r.id} project={p} risk={r} />) : <Empty>Nhóm đang đúng tiến độ. Không có gì cần cứu!</Empty>}
            </div>
          </Card>
        );
      })}

      {memberProjects.length > 0 && (
        <Card title="Việc của bạn đang có nguy cơ" description="Hoàn thành hoặc báo “Cần hỗ trợ” sớm để nhóm trưởng kịp xoay xở.">
          <div className="risk-list">
            {myRisks.length ? myRisks.map(({ project, risk }) => <RiskCard key={project.id + risk.id} project={project} risk={risk} compact />)
              : <Empty>Bạn không có việc nào có nguy cơ trễ. Tuyệt!</Empty>}
          </div>
        </Card>
      )}
    </>
  );
}
