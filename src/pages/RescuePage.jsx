import { useApp } from "../context/AppContext.jsx";
import { Card } from "../components/ui.jsx";
import { roleOf } from "../lib/task.js";
import { navigate } from "../lib/router.js";
import { PageHero } from "../components/Hero.jsx";
import { RescueRoom, RescueIntro, verdict, niceDate } from "../components/Rescue.jsx";

export default function RescuePage() {
  const { user, projects, forecasts } = useApp();
  const active = projects.filter(p => ["leader", "member"].includes(roleOf(p, user.id)));
  const late = active.filter(p => forecasts[p.id] && !forecasts[p.id].onTrack);
  // Nhóm đang trễ lên trước, rồi tới nhóm sát nút
  const ordered = [...active].sort((a, b) => (forecasts[a.id]?.slack ?? 99) - (forecasts[b.id]?.slack ?? 99));

  if (!active.length) {
    return (
      <>
        <PageHero compact art="planner" tone="violet" eyebrow="Cứu tiến độ" title="Biết trước nhóm có kịp deadline không"
          text="Như Google Maps cho bài nhóm: ONTA cho biết ngày về đích, chỗ đang kẹt, và đường nhanh hơn để kịp hạn." />
        <Card title="Cứu tiến độ làm được gì cho nhóm bạn?"><RescueIntro /></Card>
      </>
    );
  }

  return (
    <>
      <div className={`rescue-summary ${late.length ? "is-bad" : "is-ok"}`}>
        <div className="rs-text">
          <b>{late.length ? `${late.length}/${active.length} nhóm đang trên đường trễ deadline` : `Cả ${active.length} nhóm đang đúng hướng về đích`}</b>
          <span>ONTA tính lại ngày về đích mỗi khi có người cập nhật tiến độ, bàn giao hay đổi phân công.</span>
        </div>
        {active.length > 1 && (
          <div className="room-index">
            {ordered.map(p => {
              const f = forecasts[p.id];
              const v = verdict(f);
              return (
                <a key={p.id} href={`#room-${p.id}`} className={`room-chip tone-${v.tone}`} onClick={e => { e.preventDefault(); document.getElementById(`room-${p.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
                  <b>{p.name}</b><span>{f.finish ? niceDate(f.finish) : "Chưa có việc"} · {v.text}</span>
                </a>
              );
            })}
          </div>
        )}
      </div>

      {ordered.map(p => (
        <Card key={p.id} className="room-card" style={{ marginBottom: 20 }}
          title={<span id={`room-${p.id}`}>{p.name}</span>}
          description={`${p.course ? `${p.course} · ` : ""}Bạn là ${roleOf(p, user.id) === "leader" ? "nhóm trưởng" : "thành viên"}`}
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
