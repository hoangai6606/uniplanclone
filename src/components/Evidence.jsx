// Rescue 3.0 – Giai đoạn 1: hiển thị minh chứng (2 lớp) và phát hiện sớm. Lời lẽ trung tính: "chưa ghi nhận", không kết luận ai lười.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { memberName, roleOf } from "../lib/task.js";
import { todayStr } from "../lib/date.js";
import { evidenceOf, projectSignals, forecastConfidence, cfgOf, DEFAULT_CFG, sprintSuggestion } from "../lib/evidence.js";

const ICON = { self: "✋", doc: "📄", send: "📤", clock: "🕒", link: "🔗", back: "↩" };
const LEVEL = { critical: "Nguy cấp", high: "Cao", medium: "Cần kiểm tra", low: "Theo dõi" };
const VERIFY = { approved: "Đã duyệt đạt", changes: "Bị yêu cầu sửa", waiting: "Chờ duyệt", none: "Chưa nộp để duyệt" };

/** Bản nháp của cả nhóm (tài liệu chung / bàn làm bài) – nguồn minh chứng thực hiện. */
export function useDrafts(projectId) {
  const { backend } = useApp();
  const [drafts, setDrafts] = useState({});
  useEffect(() => (backend?.watchDrafts && projectId ? backend.watchDrafts(projectId, d => setDrafts(d || {}), () => setDrafts({})) : undefined), [backend, projectId]);
  return drafts;
}

/** Khối minh chứng 2 lớp trong chi tiết công việc. */
export function EvidenceBlock({ project, task }) {
  const { backend } = useApp();
  const [draft, setDraft] = useState(null);
  useEffect(() => (backend?.watchDraft ? backend.watchDraft(project.id, task.id, setDraft, () => setDraft(null)) : undefined), [backend, project.id, task.id]);
  const ev = evidenceOf(task, draft, todayStr());
  return (
    <section className={`ev-box tone-${ev.tone}`} aria-label="Minh chứng tiến độ">
      <div className="ev-h"><b>Minh chứng</b><span className={`ev-chip ${ev.tone}`}>{ev.label}</span></div>
      <div className="ev-layers">
        <div><small>Mức độ thực hiện</small>{ev.lines.map(l => <p key={l.text}><i aria-hidden="true">{ICON[l.icon]}</i>{l.text}</p>)}</div>
        <div><small>Mức độ được xác nhận</small><p><i aria-hidden="true">{ev.verify === "approved" ? "✅" : ev.verify === "changes" ? "↩" : ev.verify === "waiting" ? "⏳" : "○"}</i>{VERIFY[ev.verify]}</p>
          {ev.verify !== "approved" && <p className="ev-mute">Chỉ người duyệt xác nhận đầu ra đạt yêu cầu. Số chữ và lần sửa chỉ là tín hiệu, không phải kết quả.</p>}</div>
      </div>
    </section>
  );
}

/** Nhóm trưởng chỉnh mốc cảnh báo cho nhóm. */
function CfgEditor({ project, onClose }) {
  const { actions } = useApp();
  const [v, setV] = useState(cfgOf(project));
  const field = (k, label, min, max, unit) => (
    <label key={k}><span>{label}</span><span className="ev-num"><input type="number" min={min} max={max} value={v[k]} onChange={e => setV({ ...v, [k]: Math.max(min, Math.min(max, Number(e.target.value) || min)) })} />{unit}</span></label>
  );
  return (
    <div className="ev-cfg">
      {field("early", "Hỏi riêng thành viên nếu chưa bắt đầu khi đã qua", 10, 80, "% thời gian")}
      {field("mid", "Báo nhóm trưởng nếu chưa có bản nộp khi đã qua", 30, 95, "% thời gian")}
      {field("idle", "Đề nghị cập nhật khi không có hoạt động", 1, 14, "ngày (việc ngắn tự rút gọn)")}
      {field("sprint", "Gợi ý nước rút khi còn", 1, 7, "ngày")}
      <div className="ev-cfg-a">
        <button className="btn btn-ghost btn-small" onClick={() => setV(DEFAULT_CFG)}>Về mặc định</button>
        <button className="btn btn-primary btn-small" onClick={async () => { await actions.updateProject(project, { rescueCfg: v }, "đã chỉnh mốc cảnh báo cứu tiến độ", "Đã lưu mốc cảnh báo"); onClose(); }}>Lưu</button>
      </div>
    </div>
  );
}

/** Phát hiện sớm: tín hiệu có minh chứng, đúng người cần xử lý. Nhóm trưởng thấy cả nhóm; thành viên chỉ thấy việc của mình. */
export function EarlyWarnings({ project, forecast }) {
  const { user, tasksByProject, actions, openModal } = useApp();
  const drafts = useDrafts(project.id);
  const [cfgOpen, setCfgOpen] = useState(false);
  const today = todayStr();
  const tasks = tasksByProject[project.id] || [];
  const isLeader = roleOf(project, user.id) === "leader";
  const all = useMemo(() => projectSignals(project, tasks, drafts, today), [project, tasks, drafts, today]);
  const mine = isLeader ? all : all.filter(s => s.task.assigneeId === user.id && s.to !== "reviewer");
  const conf = forecastConfidence(forecast, tasks, drafts, today);
  const sprint = sprintSuggestion(project, tasks, today);
  const [sent, setSent] = useState({});

  const ask = async s => {
    const msg = s.code === "early" || (s.code === "due_soon" && !s.ev.exec.started) ? `Mình thấy "${s.task.title}" chưa có dấu hiệu bắt đầu trong ONTA. Bạn có đang gặp khó khăn gì không? Nếu đang làm ở chỗ khác, cập nhật giúp mình nhé.`
      : `Nhờ bạn cập nhật tình trạng "${s.task.title}" (${s.why.toLowerCase()}). Nếu đang kẹt, bấm "Gặp khó khăn" để nhóm hỗ trợ.`;
    await actions.recordNudge(project, s.task, 1, { msg, channel: "app" }, `Đã gửi lời hỏi tới ${memberName(project, s.task.assigneeId)}`);
    setSent(x => ({ ...x, [s.task.id + s.code]: true }));
  };

  return (
    <section className="ev-early">
      <div className="ev-early-h">
        <div><b>Phát hiện sớm</b><span className={`ev-conf ${conf.kind}`}>{conf.text}</span></div>
        {isLeader && <button className="btn btn-ghost btn-small" onClick={() => setCfgOpen(o => !o)}>{cfgOpen ? "Đóng" : "Mốc cảnh báo"}</button>}
      </div>
      {cfgOpen && <CfgEditor project={project} onClose={() => setCfgOpen(false)} />}
      {sprint && <div className="ev-sprint">⏱ <b>{sprint.days === 0 ? "Hạn nộp là hôm nay" : `Còn ${sprint.days} ngày`}{sprint.byDeadline ? " tới hạn nộp chung" : ""}</b> và {sprint.count} việc chưa được duyệt đạt – nên tập trung vào những việc phải xong hoặc xác nhận trong hôm nay.</div>}
      {mine.length ? mine.slice(0, 8).map(s => (
        <div key={s.task.id + s.code} className={`ev-sig lv-${s.level}`}>
          <div className="ev-sig-h">
            <span className={`ev-lv ${s.level}`}>{LEVEL[s.level]}</span>
            <b>{s.task.title}</b>
            <small>{memberName(project, s.task.assigneeId)}</small>
          </div>
          <p className="ev-why">Vì sao: {s.why}</p>
          <p className="ev-ev"><span className={`ev-chip ${s.ev.tone}`}>{s.ev.label}</span>{s.ev.lines.slice(0, 2).map(l => <span key={l.text}>{ICON[l.icon]} {l.text}</span>)}</p>
          <div className="ev-act">
            {isLeader && ["early", "idle", "mid", "due_soon"].includes(s.code) && s.task.assigneeId !== user.id && (sent[s.task.id + s.code]
              ? <span className="ev-mute">Đã gửi lời hỏi</span>
              : <button className="btn btn-soft btn-small" onClick={() => ask(s)}>{s.code === "early" || (s.code === "due_soon" && !s.ev.exec.started) ? "Hỏi riêng: có gặp khó khăn không?" : "Đề nghị cập nhật"}</button>)}
            <button className="btn btn-outline btn-small" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: s.task.id, stuck: !isLeader && s.to === "member" && s.code !== "changes" })}>{s.to === "reviewer" && isLeader ? "Duyệt ngay" : "Mở việc"}</button>
          </div>
        </div>
      )) : <p className="ev-ok">{isLeader ? "Chưa có tín hiệu nào cần xử lý. ONTA theo dõi bản nháp, bài nộp và kết quả duyệt của từng việc." : "Việc của bạn chưa có tín hiệu cần chú ý."}</p>}
      {mine.length > 8 && <p className="ev-mute">Còn {mine.length - 8} tín hiệu mức thấp hơn.</p>}
      <p className="ev-foot">ONTA chỉ nói “chưa ghi nhận minh chứng” – thành viên có thể đang làm ngoài ONTA. Không có tín hiệu nào là kết luận về trách nhiệm cá nhân.</p>
    </section>
  );
}
