import { useApp } from "../context/AppContext.jsx";
import { Card, Empty } from "../components/ui.jsx";
import { TaskRow } from "../components/Shared.jsx";
import { isDone, isOverdue } from "../lib/task.js";
import { navigate, useRoute } from "../lib/router.js";
import { PageHero } from "../components/Hero.jsx";

const FILTERS = [
  ["open", "Chưa xong", t => !isDone(t)],
  ["need", "Cần xử lý", t => !isDone(t) && (["changes", "help"].includes(t.status) || (isOverdue(t) && t.status !== "submitted"))],
  ["submitted", "Chờ duyệt", t => t.status === "submitted"],
  ["done", "Hoàn thành", t => isDone(t)],
  ["all", "Tất cả", () => true],
  ["doing", "Đang làm", t => t.status === "doing"],
  ["help", "Cần hỗ trợ", t => t.status === "help"],
  ["changes", "Cần sửa", t => t.status === "changes"],
  ["overdue", "Quá hạn", t => isOverdue(t) && t.status !== "submitted"],
  ["personal", "Cá nhân", t => t.kind === "personal"]
];
const MAIN = 4; // 4 bộ lọc hay dùng hiện sẵn, còn lại nằm trong “Lọc thêm”

export default function MyTasks() {
  const { myTasks, openModal } = useApp();
  const { query } = useRoute();
  const filter = FILTERS.some(f => f[0] === query.filter) ? query.filter : "open";
  const fn = FILTERS.find(f => f[0] === filter)[2];
  const list = myTasks.filter(fn);
  const done = myTasks.filter(isDone).length;
  const pct = myTasks.length ? Math.round((done / myTasks.length) * 100) : 0;
  const overdue = myTasks.filter(t => isOverdue(t) && t.status !== "submitted").length;
  const allDone = myTasks.length > 0 && done === myTasks.length;

  return (
    <>
    <PageHero compact art={allDone ? "celebrate" : "progress"} tone={allDone ? "green" : "blue"}
      eyebrow="Tiến độ của bạn"
      title={allDone ? "Hoàn thành tất cả – quá đỉnh! 🏆" : `Bạn đã hoàn thành ${done}/${myTasks.length} việc`}
      text={overdue ? `Còn ${overdue} việc quá hạn – xử lý hoặc báo nhóm trưởng sớm nhé.` : "Không có việc quá hạn. Cứ giữ nhịp này!"}
      chips={[
        { icon: "✓", tone: "green", value: `${pct}%`, label: "hoàn thành" },
        { icon: "!", tone: overdue ? "red" : "blue", value: overdue, label: "quá hạn" }
      ]} />
    <Card title="Việc của tôi" description="Bấm vào việc nhóm để xem chi tiết, bắt đầu làm, báo cần hỗ trợ hoặc bàn giao kết quả."
      actions={<button className="btn btn-primary" onClick={() => openModal("deadline")}>+ Thêm deadline</button>}>
      <div className="filter-row">
        {FILTERS.slice(0, MAIN).map(([id, label, f]) => (
          <button key={id} className={`filter-btn ${filter === id ? "active" : ""}`} onClick={() => navigate(`/tasks?filter=${id}`, { replace: true })}>
            {label} <span className="filter-count">{myTasks.filter(f).length}</span>
          </button>
        ))}
        <select className="filter-more" value={FILTERS.slice(MAIN).some(f => f[0] === filter) ? filter : ""} onChange={e => e.target.value && navigate(`/tasks?filter=${e.target.value}`, { replace: true })} aria-label="Lọc thêm">
          <option value="">Lọc thêm…</option>
          {FILTERS.slice(MAIN).map(([id, label, f]) => <option key={id} value={id}>{label} ({myTasks.filter(f).length})</option>)}
        </select>
      </div>
      <div className="task-list">
        {list.length ? list.map(t => <TaskRow key={t.kind + t.id} task={t} />) : <Empty>Không có công việc phù hợp.</Empty>}
      </div>
    </Card>
    </>
  );
}
