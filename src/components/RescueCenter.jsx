// Rescue 3.0 – Giai đoạn 3: Phòng cứu tập trung. Một luồng 3 bước: Chẩn đoán → Cứu việc → Xác minh.
// Bàn giao công việc: Cách 1 (Free) nhóm trưởng tự chọn · Cách 2 (Pro) ONTA đề xuất người phù hợp. Chế độ nước rút nằm ngay trong phòng.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar, Modal } from "./ui.jsx";
import { memberName, roleOf, workers } from "../lib/task.js";
import { todayStr, formatDate, formatDateTime } from "../lib/date.js";
import { canUse } from "../lib/plans.js";
import { navigate } from "../lib/router.js";
import { useGroupPlan } from "../spaces/shared.jsx";
import { RESCUE_STATES, caseCode, responseStatus, resultLabel, causeOf, loadByMember } from "../lib/rescueFlow.js";
import { evidenceOf, sprintSuggestion } from "../lib/evidence.js";
import { suggestReceivers } from "../lib/handover.js";
import { EarlyWarnings, EvidenceBlock, useDrafts } from "./Evidence.jsx";
import { RescueMissionCard } from "./RescueAssist.jsx";
import { CreditLog, RescueMetrics } from "./RescueCredit.jsx";

const ACTIVE = s => s && s !== "resolved";

/** Bàn giao công việc: 2 cách, cùng một quy trình sau đó (gửi yêu cầu → người nhận đồng ý → làm tiếp → nộp → duyệt). */
export function HandoverSheet({ project, task, onClose }) {
  const { tasksByProject, actions } = useApp();
  const plan = useGroupPlan("project", project.id);
  const pro = canUse("group_delivery", plan);
  const tasks = tasksByProject[project.id] || [];
  const today = todayStr();
  const people = workers(project).filter(m => m.id !== task.assigneeId);
  const load = Object.fromEntries(loadByMember(tasks, people.map(p => p.id), today).map(x => [x.id, x]));
  const ranked = useMemo(() => suggestReceivers(task, tasks, people, today), [task, tasks]); // eslint-disable-line react-hooks/exhaustive-deps
  const [way, setWay] = useState(pro ? "suggest" : "manual");
  const picked = useRef(false);
  useEffect(() => { if (pro && !picked.current) setWay("suggest"); }, [pro]);
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const owner = memberName(project, task.assigneeId);
  const send = async () => {
    setBusy(true);
    try { await actions.rescue(project, task, "propose", to, note); onClose(); } catch { /* toast đã hiện */ } finally { setBusy(false); }
  };
  return (
    <Modal title="Bàn giao công việc" onClose={onClose} wide>
      <p className="hv-task">Công việc: <b>{task.title}</b> · Người đang phụ trách: <b>{owner}</b> · Hạn {formatDate(task.dueDate)} (không đổi khi bàn giao)</p>
      <EvidenceBlock project={project} task={task} />
      <div className="hv-ways">
        <button className={way === "manual" ? "on" : ""} onClick={() => { picked.current = true; setWay("manual"); }}><b>Cách 1. Chọn người thủ công</b><em className="free">FREE</em><small>Nhóm trưởng chọn → ONTA gửi thông báo → người đó đồng ý hoặc từ chối → xác nhận bàn giao.</small></button>
        <button className={way === "suggest" ? "on" : ""} onClick={() => { picked.current = true; setWay("suggest"); }}><b>Cách 2. Đề xuất người phù hợp</b><em className="pro">PRO</em><small>ONTA xem chuyên môn có minh chứng, khả năng làm tiếp và thời gian của từng người → đề xuất.</small></button>
      </div>

      {way === "manual" && (
        <div className="rs-people hv-list">
          {people.map(m => { const l = load[m.id] || { open: 0, late: 0, hours: 0 }; return (
            <button key={m.id} type="button" className={to === m.id ? "on" : ""} onClick={() => setTo(m.id)}>
              <Avatar name={m.name} id={m.id} size={30} /><span><b>{m.name}</b><small>{l.open} việc đang mở{l.late ? ` · ${l.late} quá hạn` : ""} · ~{l.hours} giờ</small></span>
            </button>
          ); })}
          {!people.length && <p className="rs-mute">Nhóm chưa có thành viên khác.</p>}
        </div>
      )}
      {way === "suggest" && (pro ? (
        <div className="hv-sug">
          {ranked.map((r, i) => (
            <button key={r.id} type="button" className={`hv-card ${to === r.id ? "on" : ""}`} onClick={() => setTo(r.id)}>
              <div className="hv-card-h"><Avatar name={r.name} id={r.id} size={34} /><b>{r.name}</b><span className={`hv-fit ${r.fit}`}>{r.label}</span>{i === 0 && r.fit === "good" && <em className="hv-top">Đề xuất</em>}</div>
              <ul>{r.reasons.map(x => <li key={x.k + x.text} className={x.ok === true ? "ok" : x.ok === false ? "no" : ""}>{x.text}</li>)}</ul>
            </button>
          ))}
          <p className="rs-mute">Đề xuất chỉ là đánh giá dựa trên minh chứng trong ONTA, không bảo đảm chắc chắn người đó sẽ làm tốt. Trước khi nhận, người được đề xuất được xem phần {owner} đã làm và tự xác nhận có thể tiếp tục.</p>
        </div>
      ) : (
        <div className="hv-lock"><b>Đề xuất người phù hợp là tính năng gói Pro</b><p>Gói Free vẫn bàn giao đầy đủ bằng Cách 1 – chọn người, gửi yêu cầu, người đó xác nhận.</p><button className="btn btn-soft btn-small" onClick={() => navigate(`/thanh-toan?tier=pro&group=${project.id}`)}>Nâng cấp Pro cho nhóm</button></div>
      ))}

      {to && (
        <div className="rs-form">
          <label>Lời nhắn cho {memberName(project, to)}<textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder={`VD: Bạn làm tiếp mục 3.2, ${owner} đã xong 3.1`} /></label>
          <p className="rs-mute">{owner} vẫn là người phụ trách cho tới khi {memberName(project, to)} đồng ý. Bài, minh chứng và đóng góp của {owner} được giữ nguyên.</p>
        </div>
      )}
      <div className="modal-actions"><button className="btn btn-outline" onClick={onClose}>Huỷ</button><button className="btn btn-primary" disabled={!to || busy} onClick={send}>Gửi yêu cầu tiếp nhận</button></div>
    </Modal>
  );
}

/** Chế độ nước rút: chỉ những việc cần hoàn thành hoặc xác nhận trong hôm nay. Không thay minh chứng trên việc gốc. */
function SprintPanel({ project, tasks, drafts, isLeader, me }) {
  const { actions, openModal } = useApp();
  const today = todayStr();
  const list = tasks.filter(t => !t.deferred && t.status !== "approved" && (isLeader || t.assigneeId === me))
    .sort((a, b) => (a.dueDate || "9").localeCompare(b.dueDate || "9"));
  const need = t => t.status === "submitted" ? (isLeader ? "Duyệt hoặc yêu cầu sửa" : "Chờ nhóm trưởng duyệt") : t.status === "changes" ? "Sửa theo yêu cầu rồi nộp lại" : evidenceOf(t, drafts[t.id], today).exec.words ? "Hoàn thiện và nộp để duyệt" : "Bắt đầu và nộp bản đầu tiên";
  return (
    <section className="sp-panel">
      <div className="sp-h"><b>⏱ Chế độ nước rút</b><span>{project.deadline ? `Hạn nộp ${formatDate(project.deadline)}` : ""}</span>{isLeader && <button className="btn btn-ghost btn-small" onClick={() => actions.updateProject(project, { sprint: { on: false, at: new Date().toISOString() } }, "đã tắt chế độ nước rút", "Đã tắt chế độ nước rút")}>Tắt</button>}</div>
      <p className="sp-sub">Chỉ hiển thị những việc cần hoàn thành hoặc xác nhận hôm nay{isLeader ? "" : " của bạn"}.</p>
      {list.length ? list.map(t => (
        <button key={t.id} className="sp-row" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>
          <span className={`sp-dot ${t.status}`} />
          <span className="sp-t"><b>{need(t)}</b><small>{t.title}{isLeader ? ` · ${memberName(project, t.assigneeId)}` : ""}{t.dueDate ? ` · hạn ${formatDate(t.dueDate)}` : ""}</small></span>
          <span className="sp-go">Mở ›</span>
        </button>
      )) : <p className="ev-ok">Không còn việc nào cần xử lý hôm nay.</p>}
      <p className="ev-foot">Xác nhận hoàn thành vẫn cần minh chứng trên công việc gốc và được duyệt.</p>
    </section>
  );
}

function CaseRow({ project, task, isLeader, onHandover }) {
  const { openModal } = useApp();
  const r = task.rescue || {};
  const rs = responseStatus(task);
  const st = RESCUE_STATES[r.state] || {};
  return (
    <div className="rc-case">
      <div className="rc-case-h">
        {r.caseNo > 0 && <b className="rs-code">#{caseCode(r.caseNo)}</b>}
        <b className="rc-title">{task.title}</b>
        <em className={`rs-badge ${r.state === "resolved" ? (r.result === "verified" ? "ok" : "info") : st.tone}`}>{r.state === "resolved" ? resultLabel(r) : st.label}</em>
      </div>
      <p className="rc-meta">
        Phụ trách: {memberName(project, task.assigneeId)}
        {r.cause ? ` · ${causeOf(r.cause)?.label}` : ""}
        {(r.helpers || []).length ? ` · hỗ trợ: ${r.helpers.map(id => memberName(project, id)).join(", ")}` : ""}
        {r.proposal ? ` · chờ ${memberName(project, r.proposal.to)} nhận bàn giao` : ""}
        {r.peer?.status === "pending" ? ` · chờ ${memberName(project, r.peer.to)} nhận hỗ trợ` : ""}
      </p>
      {rs && <p className={`rc-due ${rs.overdue ? "late" : ""}`}>{rs.overdue ? "Quá hạn phản hồi" : `Cần phản hồi trước ${formatDateTime(rs.by)}`}</p>}
      {r.state === "resolved" && r.closeReason && <p className="rc-meta">Lý do đóng: “{r.closeReason}”</p>}
      <div className="ev-act">
        <button className="btn btn-outline btn-small" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: task.id })}>{r.state === "verify_wait" && isLeader ? "Duyệt minh chứng" : "Mở hồ sơ"}</button>
        {isLeader && ACTIVE(r.state) && !["handover_wait", "verify_wait"].includes(r.state) && <button className="btn btn-soft btn-small" onClick={() => onHandover(task)}>Bàn giao công việc</button>}
      </div>
    </div>
  );
}

/**
 * Phòng cứu: thanh dự báo + 3 bước. extra = các công cụ cứu cả nhóm sẵn có (đường nhanh hơn, cắt phạm vi…) truyền từ Rescue.jsx.
 */
export function RescueCenter({ project, forecast, header, diagExtra, rescueExtra }) {
  const { user, tasksByProject, actions } = useApp();
  const tasks = tasksByProject[project.id] || [];
  const drafts = useDrafts(project.id);
  const today = todayStr();
  const isLeader = roleOf(project, user.id) === "leader";
  const mineOnly = t => isLeader || t.assigneeId === user.id || (t.rescue?.helpers || []).includes(user.id) || t.rescue?.peer?.to === user.id || t.rescue?.proposal?.to === user.id;
  const cases = tasks.filter(t => t.rescue?.state && mineOnly(t));
  const active = cases.filter(t => ACTIVE(t.rescue.state) && t.rescue.state !== "verify_wait");
  const verify = cases.filter(t => t.rescue.state === "verify_wait");
  const closed = cases.filter(t => t.rescue.state === "resolved").sort((a, b) => (b.rescue.closedAt || "").localeCompare(a.rescue.closedAt || ""));
  const [tab, setTab] = useState(active.length ? "rescue" : verify.length && isLeader ? "verify" : "diag");
  const [handover, setHandover] = useState(null);
  const sprint = sprintSuggestion(project, tasks, today);
  const sprintOn = project.sprint?.on;

  return (
    <div className="rc">
      {header}
      {sprintOn && <SprintPanel project={project} tasks={tasks} drafts={drafts} isLeader={isLeader} me={user.id} />}
      {!sprintOn && sprint && isLeader && (
        <div className="ev-sprint rc-sprint">⏱ <b>{sprint.byDeadline ? (sprint.days === 0 ? "Hạn nộp chung là hôm nay" : `Còn ${sprint.days} ngày tới hạn nộp chung`) : `${sprint.count} việc đến hạn trong ${sprint.days === 0 ? "hôm nay" : `${sprint.days} ngày tới`}`}</b>{sprint.byDeadline ? ` và ${sprint.count} việc chưa được duyệt đạt` : " mà chưa được duyệt đạt"}.
          <button className="btn btn-primary btn-small" onClick={() => actions.updateProject(project, { sprint: { on: true, at: new Date().toISOString(), by: user.id } }, "đã bật chế độ nước rút", "Đã bật chế độ nước rút cho cả nhóm")}>Bật chế độ nước rút</button>
        </div>
      )}
      <div className="rc-steps" role="tablist">
        {[["diag", "1", "Chẩn đoán", 0], ["rescue", "2", "Cứu việc", active.length], ["verify", "3", "Xác minh", verify.length]].map(([id, n, t, c]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}><i>{n}</i><span>{t}</span>{c > 0 && <em>{c}</em>}</button>
        ))}
      </div>

      {tab === "diag" && (
        <>
          <EarlyWarnings project={project} forecast={forecast} />
          {diagExtra}
        </>
      )}
      {tab === "rescue" && (
        <>
          {isLeader && <RescueMissionCard project={project} tasks={tasks} drafts={drafts} />}
          <section className="rc-sec">
            <h3>Hồ sơ đang xử lý ({active.length})</h3>
            {active.length ? active.map(t => <CaseRow key={t.id} project={project} task={t} isLeader={isLeader} onHandover={setHandover} />)
              : <p className="ev-ok">{isLeader ? "Chưa có hồ sơ nào đang mở. Khi thành viên báo khó khăn hoặc bạn mở cứu từ bước Chẩn đoán, hồ sơ hiện ở đây." : "Bạn không có hồ sơ cứu nào đang mở."}</p>}
          </section>
          {rescueExtra}
        </>
      )}
      {tab === "verify" && (
        <>
          <section className="rc-sec">
            <h3>Chờ duyệt minh chứng ({verify.length})</h3>
            {verify.length ? verify.map(t => <CaseRow key={t.id} project={project} task={t} isLeader={isLeader} onHandover={setHandover} />)
              : <p className="ev-ok">Không có kết quả nào đang chờ duyệt.</p>}
          </section>
          <section className="rc-sec">
            <h3>Đã kết thúc ({closed.length})</h3>
            {closed.length ? closed.slice(0, 12).map(t => <CaseRow key={t.id} project={project} task={t} isLeader={isLeader} onHandover={setHandover} />)
              : <p className="ev-mute">Chưa có hồ sơ nào kết thúc. Hồ sơ chỉ là “Cứu thành công” khi đầu ra được duyệt đạt.</p>}
          </section>
          <RescueMetrics tasks={tasks} />
          <CreditLog project={project} tasks={tasks} isLeader={isLeader} />
        </>
      )}
      {handover && <HandoverSheet project={project} task={handover} onClose={() => setHandover(null)} />}
    </div>
  );
}
