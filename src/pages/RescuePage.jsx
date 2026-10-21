import { useApp } from "../context/AppContext.jsx";
import { Card, Empty } from "../components/ui.jsx";
import { roleOf } from "../lib/task.js";
import { navigate } from "../lib/router.js";
import { PageHero } from "../components/Hero.jsx";
import { RescueRoom, RescueIntro, verdict } from "../components/Rescue.jsx";
import { formatShort } from "../lib/date.js";

export default function RescuePage() {
  const { user, projects, forecasts } = useApp();
  const active = projects.filter(p => ["leader", "member"].includes(roleOf(p, user.id)));
  const leaderProjects = active.filter(p => roleOf(p, user.id) === "leader");
  const late = active.filter(p => forecasts[p.id] && !forecasts[p.id].onTrack);
  const critical = active.reduce((s, p) => s + Object.values(forecasts[p.id]?.tasks || {}).filter(x => x.level === "critical").length, 0);
  // Nhóm đang trễ lên trước, rồi tới nhóm sát nút
  const ordered = [...active].sort((a, b) => (forecasts[a.id]?.slack ?? 99) - (forecasts[b.id]?.slack ?? 99));

  return (
    <>
      {late.length
        ? <PageHero art="reminders" tone="rose" eyebrow="Phòng cứu hộ"
            title={`${late.length} nhóm dự kiến trễ deadline`}
            text="UniPlan dự báo ngày về đích từ khối lượng còn lại, tốc độ từng người và chuỗi phụ thuộc. Lập kế hoạch cứu để xem cần đổi gì cho kịp – trước khi quá muộn."
            chips={[
              { icon: "⚑", tone: "red", value: late.length, label: "nhóm dự kiến trễ" },
              { icon: "!", tone: "yellow", value: critical, label: "việc nguy cấp" }
            ]} />
        : <PageHero art="celebrate" tone="green" eyebrow="Phòng cứu hộ"
            title={!active.length ? "Chưa có nhóm nào để theo dõi" : active.some(p => forecasts[p.id]?.hasTasks) ? "Mọi nhóm đều dự kiến kịp hạn" : "Nhóm của bạn chưa có việc nào"}
            text={active.length
              ? active.some(p => forecasts[p.id]?.hasTasks)
                ? "UniPlan vẫn theo dõi liên tục: ai im lặng, việc nào chậm hơn kế hoạch – và báo ngay khi có nguy cơ."
                : "Giao việc kèm hạn và số giờ ước tính – UniPlan sẽ bắt đầu dự báo ngày về đích ngay."
              : "Khi nhóm của bạn có việc, UniPlan sẽ dự báo ngày về đích và cảnh báo ở đây trước khi trễ xảy ra."} />}

      {active.length > 1 && (
        <div className="room-index">
          {ordered.map(p => {
            const f = forecasts[p.id];
            const v = verdict(f);
            return (
              <a key={p.id} href={`#room-${p.id}`} className={`room-chip tone-${v.tone}`} onClick={e => { e.preventDefault(); document.getElementById(`room-${p.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
                <b>{p.name}</b><span>{f.finish ? `Về đích ${formatShort(f.finish)}` : "Đã xong"} · {v.text}</span>
              </a>
            );
          })}
        </div>
      )}

      {!active.length && <Card title="Cứu tiến độ làm được gì cho nhóm bạn?"><RescueIntro /></Card>}

      {ordered.map(p => (
        <Card key={p.id} className="room-card" style={{ marginBottom: 20 }}
          title={<span id={`room-${p.id}`}>{p.name}</span>}
          description={`${p.course ? `${p.course} · ` : ""}Bạn là ${leaderProjects.includes(p) ? "nhóm trưởng" : "thành viên"}`}
          actions={<>
            <button className="btn btn-outline btn-small" onClick={() => navigate(`/projects/${p.id}?tab=gantt`)}>Xem Gantt</button>
            <button className="btn btn-soft btn-small" onClick={() => navigate(`/projects/${p.id}`)}>Mở nhóm</button>
          </>}>
          <RescueRoom project={p} />
        </Card>
      ))}
    </>
  );
}
