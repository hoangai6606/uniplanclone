// Rescue 2.0 – bảng xử lý mở ra từ chính nhiệm vụ. Cảnh báo → Nguyên nhân → Hướng xử lý → Bàn giao → Xác nhận.
// Ba góc nhìn trên cùng dữ liệu: Thành viên (người phụ trách), Nhóm trưởng (điều phối), Người tiếp nhận (xác nhận bàn giao).
import { useEffect, useState } from "react";
import { useGroupPlan } from "../spaces/shared.jsx";
import { canUse } from "../lib/plans.js";
import { handoverBrief, suggestOutline } from "../lib/assistant.js";
import { useApp } from "../context/AppContext.jsx";
import { Avatar, ExternalLink } from "./ui.jsx";
import { memberName, workers, roleOf, isAssignedTo } from "../lib/task.js";
import { formatDate, formatDateTime, todayStr, addDays } from "../lib/date.js";
import { RESCUE_STATES, RESCUE_STEPS, CAUSES, causeOf, stepOf, rescueState, detectRisk, loadByMember } from "../lib/rescueFlow.js";

function Steps({ state }) {
  const at = stepOf(state);
  return (
    <ol className="rs-steps" aria-label="Tiến trình xử lý">
      {RESCUE_STEPS.map((s, i) => <li key={s} className={i < at || state === "resolved" ? "done" : i === at ? "now" : ""}><i /><span>{s}</span></li>)}
    </ol>
  );
}

function Packet({ project, h }) {
  if (!h) return null;
  return (
    <div className="rs-packet">
      <div><small>Lý do</small><p>{h.reason}</p></div>
      {h.done && <div><small>Phần đã làm</small><p>{h.done}</p></div>}
      {h.missing && <div><small>Phần còn thiếu</small><p>{h.missing}</p></div>}
      {h.draftUrl && <div><small>Bản nháp</small><p><ExternalLink href={h.draftUrl}>↗ Mở bản nháp</ExternalLink></p></div>}
      {h.from && <small className="rs-mute">Đề nghị bởi {memberName(project, h.from)} · {formatDateTime(h.at)}</small>}
    </div>
  );
}

function History({ project, rescue }) {
  const log = rescue?.log || [];
  if (!log.length) return null;
  return (
    <details className="rs-log">
      <summary>Lịch sử xử lý ({log.length})</summary>
      <ul>{log.slice().reverse().map((l, i) => <li key={i}><b>{memberName(project, l.by)}</b> {l.text}<small>{formatDateTime(l.at)}</small></li>)}</ul>
    </details>
  );
}

// ---------- Thành viên: báo nguyên nhân, nhận hướng xử lý ----------
function MemberView({ project, task, state, go, onHandoff, onCheckin, busy, run }) {
  const { user, backend } = useApp();
  const plan = useGroupPlan("project", project.id);
  const pro = canUse("group_delivery", plan);
  const [draft, setDraft] = useState(null);
  useEffect(() => (pro ? backend.watchDraft(project.id, task.id, setDraft, () => setDraft(null)) : undefined), [pro, backend, project.id, task.id]);
  const r = task.rescue || {};
  const [pick, setPick] = useState(state === "cause_wait" ? "" : null);
  const [v, setV] = useState({ note: "", waitingOn: "", needDate: addDays(task.dueDate || todayStr(), 2), reason: "", done: "", draftUrl: "", missing: "" });
  const set = k => e => setV(x => ({ ...x, [k]: e.target.value }));
  const choosing = state === "cause_wait" || pick !== null;
  const cause = causeOf(choosing ? pick : r.cause);
  const leader = memberName(project, project.leaderId);
  const others = workers(project).filter(m => m.id !== user.id);
  const materials = project.materials || [];
  const lastChange = (task.reviews || []).filter(x => x.decision === "changes").slice(-1)[0];

  const send = async () => {
    const data = { note: v.note, waitingOn: v.waitingOn, needDate: v.needDate, handover: { reason: v.reason, done: v.done, draftUrl: v.draftUrl, missing: v.missing } };
    await run(() => go("cause", pick, data));
    setPick(null);
    if (pick === "not_submitted") onHandoff();
  };

  if (state === "risk") {
    return (
      <div className="rs-body">
        <h4>⚠ Công việc cần được cập nhật</h4>
        <p>ONTA {detectRisk(task, todayStr())?.toLowerCase() || "thấy việc này cần chú ý"}. Bạn có đang gặp khó khăn không?</p>
        <p className="rs-mute">Chưa cập nhật không có nghĩa là bạn chưa làm – chỉ cần cho nhóm biết tình hình.</p>
        <div className="rs-actions">
          <button className="btn btn-primary" disabled={busy} onClick={() => run(() => go("open"))}>Cập nhật tình trạng công việc</button>
          <button className="btn btn-outline" onClick={onCheckin}>Mình vẫn làm được – cập nhật tiến độ</button>
        </div>
      </div>
    );
  }

  if (choosing) {
    return (
      <div className="rs-body">
        <h4>Bạn đang gặp tình huống nào?</h4>
        <div className="rs-causes" role="radiogroup" aria-label="Nguyên nhân">
          {CAUSES.map(c => <button key={c.id} type="button" role="radio" aria-checked={pick === c.id} className={pick === c.id ? "on" : ""} onClick={() => setPick(c.id)}><b>{c.label}</b><small>{c.help}</small></button>)}
        </div>
        {cause && (
          <div className="rs-form">
            {cause.id === "materials" && (
              <div className="rs-mats"><small>Tài liệu nhóm đang có ({materials.length})</small>
                {materials.length ? materials.slice(0, 6).map(m => <ExternalLink key={m.id} href={m.url}>↗ {m.name}</ExternalLink>) : <p className="rs-mute">Nhóm chưa có tài liệu nào.</p>}
              </div>
            )}
            {cause.id === "waiting" && (
              <label>Bạn đang chờ ai?<select value={v.waitingOn} onChange={set("waitingOn")}><option value="">– Chọn thành viên –</option>{others.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
            )}
            {cause.id === "no_time" && <label>Bạn cần đến ngày (đề nghị, nhóm trưởng quyết định)<input type="date" min={todayStr()} value={v.needDate} onChange={set("needDate")} /></label>}
            {cause.ask && <label>{cause.ask}<textarea value={v.note} onChange={set("note")} rows={3} /></label>}
            {cause.id === "cannot_continue" && (
              <>
                {pro && <button type="button" className="btn btn-soft btn-small" onClick={() => { const b = handoverBrief({ task, draft, points: suggestOutline({ docTitle: project.doc?.title || project.name, sectionTitle: task.title }).points }); setV(x => ({ ...x, done: b.done, missing: b.missing })); }}>✦ Tự điền từ bài đang viết (Pro)</button>}
                <label>Lý do không thể tiếp tục *<textarea value={v.reason} onChange={set("reason")} rows={2} /></label>
                <label>Phần bạn đã làm<textarea value={v.done} onChange={set("done")} rows={2} placeholder="VD: Xong mục 3.1 và dàn ý 3.2" /></label>
                <label>Link bản nháp (nếu có)<input value={v.draftUrl} onChange={set("draftUrl")} placeholder="https://docs.google.com/..." /></label>
                <label>Phần còn thiếu<textarea value={v.missing} onChange={set("missing")} rows={2} /></label>
                <p className="rs-mute">Bạn vẫn là người phụ trách cho tới khi có người nhận bàn giao. Bài và đóng góp của bạn được giữ nguyên.</p>
              </>
            )}
            {cause.id === "changes" && lastChange && <div className="rs-quote"><small>{leader} yêu cầu sửa</small><p>{lastChange.comment || "(không ghi chú)"}</p></div>}
            <div className="rs-actions">
              <button className="btn btn-primary" disabled={busy || (cause.id === "waiting" && !v.waitingOn)} onClick={send}>{cause.after === "coord" ? `Gửi ${leader}` : "Xác nhận"}</button>
              {state !== "cause_wait" && <button className="btn btn-outline" onClick={() => setPick(null)}>Huỷ</button>}
            </div>
          </div>
        )}
      </div>
    );
  }

  // Đã có nguyên nhân: hướng xử lý theo trạng thái
  const guide = {
    not_started: "Đọc mục Yêu cầu công việc và Checklist bên dưới, làm bước đầu tiên rồi cập nhật tiến độ.",
    not_submitted: "Bấm “Nộp kết quả” để bàn giao bài đã làm.",
    changes: "Sửa đúng phần nhóm trưởng yêu cầu rồi nộp lại.",
    unclear: "Câu hỏi đã gửi tới nhóm trưởng.", materials: "Yêu cầu tìm nguồn đã gửi tới nhóm trưởng.", waiting: "Nhóm trưởng sẽ nhắc người bạn đang chờ.",
    no_time: "Đề nghị đổi hạn đã gửi, hạn hiện tại chưa thay đổi.", cannot_continue: "Đề nghị bàn giao đã gửi. Bạn vẫn là người phụ trách cho tới khi có người nhận."
  }[r.cause];
  return (
    <div className="rs-body">
      <h4>{RESCUE_STATES[state].label}</h4>
      {r.cause && <p><b>Nguyên nhân:</b> {causeOf(r.cause)?.label}{r.note ? ` – “${r.note}”` : ""}{r.waitingOn ? ` (chờ ${memberName(project, r.waitingOn)})` : ""}{r.needDate ? ` · đề nghị hạn ${formatDate(r.needDate)}` : ""}</p>}
      {guide && <p className="rs-mute">{guide}</p>}
      {state === "supported" && r.support && <div className="rs-quote ok"><small>{memberName(project, r.support.by)} hỗ trợ</small><p>{r.support.note}</p></div>}
      {state === "handover_wait" && r.proposal && <p className="rs-wait">Nhóm trưởng đã đề xuất <b>{memberName(project, r.proposal.to)}</b> tiếp nhận – đang chờ người đó xác nhận.</p>}
      {(r.declines || []).length > 0 && state === "coord" && <p className="rs-mute">{memberName(project, r.declines.slice(-1)[0].by)} đã từ chối tiếp nhận: “{r.declines.slice(-1)[0].reason}”. Nhóm trưởng đang điều phối lại.</p>}
      <Packet project={project} h={r.handover} />
      <div className="rs-actions">
        {r.cause === "not_submitted" && <button className="btn btn-primary" onClick={onHandoff}>Nộp kết quả</button>}
        {["fixing", "supported"].includes(state) && <button className="btn btn-primary" disabled={busy} onClick={() => run(() => go("resolve"))}>Đã ổn – xác nhận đã giải quyết</button>}
        {state !== "handover_wait" && <button className="btn btn-outline" onClick={() => setPick("")}>Cập nhật nguyên nhân khác</button>}
      </div>
    </div>
  );
}

// ---------- Nhóm trưởng: hỗ trợ, điều chỉnh hoặc chuyển giao ----------
function LeaderView({ project, task, state, go, busy, run }) {
  const { actions, tasksByProject } = useApp();
  const r = task.rescue || {};
  const [mode, setMode] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(r.needDate || addDays(task.dueDate || todayStr(), 2));
  const [to, setTo] = useState("");
  const owner = memberName(project, task.assigneeId);
  const people = workers(project).filter(m => m.id !== task.assigneeId);
  const load = Object.fromEntries(loadByMember(tasksByProject[project.id] || [], people.map(p => p.id), todayStr()).map(x => [x.id, x]));

  return (
    <div className="rs-body">
      <h4>{RESCUE_STATES[state].label}</h4>
      <p className="rs-mute">{RESCUE_STATES[state].meaning} → {RESCUE_STATES[state].next}.</p>
      {state === "risk" && <p>{owner} chưa cập nhật lý do. {detectRisk(task, todayStr())}.</p>}
      {r.cause && <p><b>Nguyên nhân {owner} báo:</b> {causeOf(r.cause)?.label}{r.note ? ` – “${r.note}”` : ""}{r.waitingOn ? ` (đang chờ ${memberName(project, r.waitingOn)})` : ""}{r.needDate ? ` · đề nghị hạn ${formatDate(r.needDate)} (hạn hiện tại ${formatDate(task.dueDate)})` : ""}</p>}
      {(r.declines || []).length > 0 && <p className="rs-mute">Đã từ chối tiếp nhận: {r.declines.map(d => `${memberName(project, d.by)} (“${d.reason}”)`).join(", ")}.</p>}
      <Packet project={project} h={r.handover} />
      {state === "handover_wait" && r.proposal && <p className="rs-wait">Đang chờ <b>{memberName(project, r.proposal.to)}</b> xác nhận tiếp nhận. {owner} vẫn là người phụ trách cho tới lúc đó.</p>}

      {!mode && (
        <div className="rs-actions">
          {(state === "risk" || state === "cause_wait") && <button className="btn btn-primary" disabled={busy} onClick={() => run(() => actions.recordNudge(project, task, 1, { msg: `Nhờ bạn cập nhật tình trạng "${task.title}" – nếu đang gặp khó khăn, chọn nguyên nhân để nhóm hỗ trợ.`, channel: "app" }, `Đã đề nghị ${owner} cập nhật`))}>Đề nghị {owner} cập nhật</button>}
          {!["risk", "resolved", "handover_wait"].includes(state) && <button className="btn btn-primary" onClick={() => setMode("support")}>Phản hồi hỗ trợ</button>}
          {r.cause === "no_time" && state !== "handover_wait" && <button className="btn btn-outline" onClick={() => setMode("date")}>Điều chỉnh hạn</button>}
          {state !== "handover_wait" && state !== "resolved" && <button className="btn btn-outline" onClick={() => setMode("propose")}>Đề xuất người tiếp nhận</button>}
          {state === "handover_wait" && <button className="btn btn-outline" disabled={busy} onClick={() => run(() => go("cancel"))}>Huỷ đề xuất</button>}
          {!["risk", "resolved"].includes(state) && <button className="btn btn-soft" disabled={busy} onClick={() => run(() => go("resolve"))}>Xác nhận đã giải quyết</button>}
        </div>
      )}
      {mode === "support" && (
        <div className="rs-form">
          <label>Bạn hỗ trợ thế nào?<textarea autoFocus rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="VD: Đã gửi file số liệu vào tab Tài liệu; phần 3.2 chỉ cần 1 trang" /></label>
          <div className="rs-actions"><button className="btn btn-primary" disabled={busy || !note.trim()} onClick={async () => { await run(() => go("support", note)); setMode(""); setNote(""); }}>Gửi hỗ trợ</button><button className="btn btn-outline" onClick={() => setMode("")}>Huỷ</button></div>
        </div>
      )}
      {mode === "date" && (
        <div className="rs-form">
          <label>Hạn mới (chỉ đổi khi bạn xác nhận)<input type="date" min={todayStr()} value={date} onChange={e => setDate(e.target.value)} /></label>
          <div className="rs-actions"><button className="btn btn-primary" disabled={busy || !date} onClick={async () => { await run(() => go("newDate", date)); setMode(""); }}>Đổi hạn sang {formatDate(date)}</button><button className="btn btn-outline" onClick={() => setMode("")}>Huỷ</button></div>
        </div>
      )}
      {mode === "propose" && (
        <div className="rs-form">
          <small>Chọn người tiếp nhận – xem việc đang có để tránh chuyển cho người đang quá tải</small>
          <div className="rs-people">
            {people.map(m => { const l = load[m.id] || { open: 0, late: 0, hours: 0 }; return (
              <button key={m.id} type="button" className={to === m.id ? "on" : ""} onClick={() => setTo(m.id)}>
                <Avatar name={m.name} id={m.id} size={30} /><span><b>{m.name}</b><small>{l.open} việc đang mở{l.late ? ` · ${l.late} quá hạn` : ""} · ~{l.hours} giờ</small></span>
              </button>
            ); })}
            {!people.length && <p className="rs-mute">Nhóm chưa có thành viên khác.</p>}
          </div>
          <label>Lời nhắn cho người tiếp nhận<textarea rows={2} value={note} onChange={e => setNote(e.target.value)} /></label>
          <p className="rs-mute">Hạn nộp giữ nguyên. Bài, minh chứng và đóng góp của {owner} được giữ lại.</p>
          <div className="rs-actions"><button className="btn btn-primary" disabled={busy || !to} onClick={async () => { await run(() => go("propose", to, note)); setMode(""); setNote(""); setTo(""); }}>Gửi đề xuất</button><button className="btn btn-outline" onClick={() => setMode("")}>Huỷ</button></div>
        </div>
      )}
    </div>
  );
}

// ---------- Người tiếp nhận: xem phần đã làm, chấp nhận hoặc từ chối ----------
function ReceiverView({ project, task, go, busy, run }) {
  const r = task.rescue || {};
  const [no, setNo] = useState(null);
  const owner = memberName(project, task.assigneeId);
  return (
    <div className="rs-body">
      <h4>{memberName(project, r.proposal.by)} đề xuất bạn tiếp nhận phần này</h4>
      <p>Người phụ trách hiện tại: <b>{owner}</b> · Hạn nộp: <b>{formatDate(task.dueDate)}</b> (không đổi khi chuyển người).</p>
      {r.proposal.note && <div className="rs-quote"><small>Lời nhắn</small><p>{r.proposal.note}</p></div>}
      <Packet project={project} h={r.handover} />
      {(task.handoffs || []).length > 0 && <p className="rs-mute">Có {(task.handoffs || []).length} bản nộp trước đó – được giữ nguyên để bạn làm tiếp.</p>}
      {no === null ? (
        <div className="rs-actions">
          <button className="btn btn-primary" disabled={busy} onClick={() => run(() => go("accept"))}>Chấp nhận tiếp nhận</button>
          <button className="btn btn-outline" onClick={() => setNo("")}>Từ chối</button>
        </div>
      ) : (
        <div className="rs-form">
          <label>Lý do từ chối<textarea autoFocus rows={2} value={no} onChange={e => setNo(e.target.value)} placeholder="VD: Đang có 3 việc sắp hạn" /></label>
          <div className="rs-actions"><button className="btn btn-primary" disabled={busy || !no.trim()} onClick={() => run(() => go("decline", no))}>Gửi từ chối</button><button className="btn btn-outline" onClick={() => setNo(null)}>Quay lại</button></div>
        </div>
      )}
    </div>
  );
}

export default function RescuePanel({ project, task, onHandoff, onCheckin, forceOpen = false }) {
  const { user, actions } = useApp();
  const [busy, setBusy] = useState(false);
  const role = roleOf(project, user.id);
  const isLeader = role === "leader";
  const isOwner = isAssignedTo(task, user.id);
  const isReceiver = task.rescue?.proposal?.to === user.id;
  const detected = rescueState(task, todayStr());
  const state = detected || (forceOpen ? "risk" : null);
  const [view, setView] = useState(isReceiver ? "receiver" : isOwner ? "member" : "leader");
  if (!state || role === "teacher") return null;
  if (!isLeader && !isOwner && !isReceiver) return null;
  const go = (kind, ...args) => actions.rescue(project, task, kind, ...args);
  const run = async fn => { setBusy(true); try { await fn(); } catch { /* toast đã hiện */ } finally { setBusy(false); } };
  const views = [isOwner && ["member", "Thành viên"], isLeader && ["leader", "Nhóm trưởng"], isReceiver && ["receiver", "Người tiếp nhận"]].filter(Boolean);
  const cur = views.some(v => v[0] === view) ? view : views[0][0];
  const st = RESCUE_STATES[state];
  return (
    <section className="rs" aria-label="ONTA Rescue">
      <div className="rs-h">
        <span className="rs-logo">◎</span>
        <div><b>ONTA Rescue</b><small>{project.name} / {task.title}</small></div>
        <em className={`rs-badge ${st.tone}`}>{state === "risk" ? "Có nguy cơ" : st.label}</em>
      </div>
      {views.length > 1 && <div className="rs-tabs" role="tablist">{views.map(([id, t]) => <button key={id} role="tab" aria-selected={cur === id} className={cur === id ? "on" : ""} onClick={() => setView(id)}>{t}</button>)}</div>}
      <Steps state={state} />
      <div className="rs-chips"><span><Avatar name={memberName(project, task.assigneeId)} id={task.assigneeId} size={20} />Phụ trách: {memberName(project, task.assigneeId)}</span>{detectRisk(task, todayStr()) && <span className="warn">{detectRisk(task, todayStr())}</span>}</div>
      {cur === "member" && <MemberView project={project} task={task} state={state === "risk" && forceOpen && !detected ? "risk" : state} go={go} onHandoff={onHandoff} onCheckin={onCheckin} busy={busy} run={run} />}
      {cur === "leader" && <LeaderView project={project} task={task} state={state} go={go} busy={busy} run={run} />}
      {cur === "receiver" && <ReceiverView project={project} task={task} go={go} busy={busy} run={run} />}
      <History project={project} rescue={task.rescue} />
    </section>
  );
}
