// PHÒNG CỨU HỘ – giao diện của tính năng cứu tiến độ (dự báo, điểm nguy cơ, kế hoạch cứu, nhắc leo thang).
import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar, Empty } from "./ui.jsx";
import { addDays, daysBetween, formatDate, formatShort, todayStr, parseDate } from "../lib/date.js";
import { isDone, memberName, roleOf, isAssignedTo } from "../lib/task.js";
import { buildRescuePlan, simulatePlan, nextNudgeLevel, nudgeMessage, NUDGE_LEVELS, DAILY_HOURS, SILENT_DAYS } from "../lib/forecast.js";
import { copyText } from "../lib/utils.js";

const LEVEL = {
  critical: { label: "Nguy cấp", cls: "lv-critical" },
  high: { label: "Nguy cơ cao", cls: "lv-high" },
  medium: { label: "Cần chú ý", cls: "lv-medium" },
  low: { label: "Ổn", cls: "lv-low" }
};

export function verdict(f) {
  if (!f.finish) return f.openCount === 0 && !f.hasTasks ? { text: "Chưa có việc", tone: "ok" } : { text: "Đã xong hết việc", tone: "ok" };
  if (f.slack < 0) return { text: `Trễ ${-f.slack} ngày`, tone: "bad" };
  if (f.slack <= 1) return { text: f.slack === 0 ? "Sát nút – không còn dự phòng" : "Kịp nhưng chỉ dư 1 ngày", tone: "warn" };
  return { text: `Kịp hạn · dư ${f.slack} ngày`, tone: "ok" };
}

// ---------- Vòng điểm nguy cơ ----------
export function ScoreRing({ score, level, size = 46 }) {
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  return (
    <div className={`score-ring ${LEVEL[level]?.cls || ""}`} style={{ width: size, height: size }} title={`Điểm nguy cơ ${score}/100`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-bg" />
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-fg" strokeDasharray={`${(score / 100) * c} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <b>{score}</b>
    </div>
  );
}

// ---------- Dải dự báo về đích ----------
export function ForecastStrip({ project, forecast: f, compact = false }) {
  const today = todayStr();
  const v = verdict(f);
  const end = [project.deadline, f.finish].filter(Boolean).sort().pop() || today;
  const span = Math.max(1, daysBetween(today, end) + 1);
  const pos = d => `${Math.min(100, Math.max(0, (daysBetween(today, d) / span) * 100))}%`;

  return (
    <div className={`forecast-strip tone-${v.tone} ${compact ? "compact" : ""}`}>
      <div className="fc-numbers">
        <div className="fc-block">
          <span>Còn đến deadline</span>
          <b>{f.daysLeft == null ? "—" : f.daysLeft < 0 ? `Quá ${-f.daysLeft} ngày` : `${f.daysLeft} ngày`}</b>
          <small>{formatDate(project.deadline)}</small>
        </div>
        <div className="fc-block fc-main">
          <span>Dự kiến về đích</span>
          <b>{f.finish ? formatShort(f.finish) : "✓"}</b>
          <small className={`fc-verdict ${v.tone}`}>{v.text}</small>
        </div>
        {!compact && (
          <div className="fc-block">
            <span>Việc dự kiến trễ</span>
            <b>{f.lateCount}/{f.openCount}</b>
            <small>việc chưa xong</small>
          </div>
        )}
      </div>
      {f.finish && project.deadline && (
        <div className="fc-track" aria-label="Dòng thời gian dự báo">
          <div className="fc-fill" style={{ width: pos(f.finish) }} />
          {f.slack < 0 && <div className="fc-over" style={{ left: pos(project.deadline), width: `calc(${pos(f.finish)} - ${pos(project.deadline)})` }} />}
          <i className="fc-mark today" style={{ left: 0 }}><em>Hôm nay</em></i>
          <i className="fc-mark deadline" style={{ left: pos(project.deadline) }}><em>Deadline {formatShort(project.deadline)}</em></i>
          <i className="fc-mark finish" style={{ left: pos(f.finish) }}><em>Về đích {formatShort(f.finish)}</em></i>
        </div>
      )}
    </div>
  );
}

// ---------- Nút nhắc leo thang ----------
export function NudgeButton({ project, task, small = true }) {
  const { tasksByProject, actions, notify } = useApp();
  const level = nextNudgeLevel(task);
  const info = NUDGE_LEVELS[level - 1];
  const tasks = tasksByProject[project.id] || [];
  const impact = [...new Set(tasks.filter(t => !isDone(t) && (t.dependsOn || []).includes(task.id)).map(t => memberName(project, t.assigneeId)))];

  const send = async () => {
    const msg = nudgeMessage(level, project, task, { impact, fmtDate: formatDate, link: window.location.origin });
    const ok = await copyText(msg);
    if (!ok) return notify("Không sao chép được, hãy thử lại.", "error");
    await actions.recordNudge(project, task, level);
    notify(`Đã sao chép tin "${info.label}". Dán vào Zalo/Messenger ${level === 3 ? "nhóm" : level === 4 ? "gửi giảng viên" : `cho ${memberName(project, task.assigneeId)}`}.`, "success");
  };

  return (
    <button className={`btn ${small ? "btn-small" : ""} nudge-btn nudge-${info.tone}`} onClick={send} title="Sao chép tin nhắn và ghi lại lần nhắc">
      ✉ {info.label}
    </button>
  );
}

export function NudgeHistory({ task }) {
  const list = task.nudges || [];
  if (!list.length) return null;
  const last = list[list.length - 1];
  const replied = task.lastUpdateAt && task.lastUpdateAt > last.at;
  const ago = Math.max(0, daysBetween(last.at.slice(0, 10), todayStr()));
  return (
    <span className={`nudge-history ${replied ? "ok" : "bad"}`}>
      Đã nhắc {list.length} lần · lần cuối {ago === 0 ? "hôm nay" : `${ago} ngày trước`} · {replied ? "đã phản hồi ✓" : "chưa phản hồi"}
    </span>
  );
}

// ---------- Thẻ việc có nguy cơ ----------
export function RescueTaskCard({ project, task, f, canAct }) {
  const { openModal } = useApp();
  const lv = LEVEL[f.level];
  return (
    <div className={`rescue-card ${lv.cls}`}>
      <ScoreRing score={f.score} level={f.level} />
      <div className="rescue-body">
        <div className="rescue-head">
          <span className={`lv-chip ${lv.cls}`}>{lv.label}</span>
          {f.critical && <span className="lv-chip crit-path" title="Trễ việc này là trễ cả nhóm">Đường găng</span>}
          <span className="rescue-title">{task.title}</span>
        </div>
        <div className="rescue-meta">
          <Avatar name={memberName(project, task.assigneeId)} id={task.assigneeId} size={20} />
          {memberName(project, task.assigneeId)} · hạn {formatShort(task.dueDate)} · dự kiến xong <b>{formatShort(f.finish)}</b> · tiến độ ~{Math.round(f.progress * 100)}%
        </div>
        {f.reasons.length > 0 && (
          <ul className="reason-list">
            {f.reasons.slice(0, 4).map(r => <li key={r.text} className={r.tone}><span>+{r.pts}</span>{r.text}</li>)}
          </ul>
        )}
        <div className="rescue-actions">
          {canAct && task.assigneeId && task.assigneeId !== "all" && task.status !== "submitted" && <NudgeButton project={project} task={task} />}
          <NudgeHistory task={task} />
          <button className="btn btn-outline btn-small" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: task.id })}>Chi tiết</button>
        </div>
      </div>
    </div>
  );
}

// ---------- Kế hoạch cứu 1 chạm ----------
export function RescuePlan({ project }) {
  const { tasksByProject, actions } = useApp();
  const tasks = tasksByProject[project.id] || [];
  const [plan, setPlan] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);

  const make = () => {
    const p = buildRescuePlan(project, tasks);
    setPlan(p);
    setPicked(new Set(p.steps.map((_, i) => i)));
  };
  const chosen = plan ? plan.steps.filter((_, i) => picked.has(i)) : [];
  const after = useMemo(() => (plan ? simulatePlan(project, tasks, chosen) : null), [plan, picked]); // eslint-disable-line react-hooks/exhaustive-deps

  const apply = async () => {
    if (!chosen.length) return;
    if (!window.confirm(`Áp dụng ${chosen.length} bước của kế hoạch cứu?\n\n${chosen.map((s, i) => `${i + 1}. ${s.title}`).join("\n")}`)) return;
    setBusy(true);
    try { await actions.applyRescuePlan(project, chosen); setPlan(null); } catch { /* đã báo lỗi */ } finally { setBusy(false); }
  };

  if (!plan) {
    return (
      <div className="plan-cta">
        <div>
          <b>Kế hoạch cứu 1 chạm</b>
          <span>UniPlan thử các cách: giao lại, tách việc, dùng thời gian dự phòng – rồi chọn cách giúp nhóm về đích sớm nhất.</span>
        </div>
        <button className="btn btn-primary" onClick={make}>⚡ Lập kế hoạch cứu</button>
      </div>
    );
  }

  const vb = verdict(plan.before);
  const va = verdict(after);
  return (
    <div className="plan-box">
      <div className="plan-compare">
        <div className={`plan-side tone-${vb.tone}`}><span>Hiện tại</span><b>{plan.before.finish ? formatShort(plan.before.finish) : "✓"}</b><small>{vb.text}</small></div>
        <div className="plan-arrow">→</div>
        <div className={`plan-side tone-${va.tone}`}><span>Sau kế hoạch</span><b>{after.finish ? formatShort(after.finish) : "✓"}</b><small>{va.text}</small></div>
      </div>

      {plan.steps.length ? (
        <ol className="plan-steps">
          {plan.steps.map((s, i) => (
            <li key={s.title} className={picked.has(i) ? "on" : ""}>
              <label>
                <input type="checkbox" checked={picked.has(i)} onChange={() => setPicked(p => { const n = new Set(p); n.has(i) ? n.delete(i) : n.add(i); return n; })} />
                <span className={`step-kind k-${s.type}`}>{{ reassign: "Giao lại", split: "Tách việc", extend: "Dùng dự phòng" }[s.type]}</span>
                <span className="step-text"><b>{s.title}</b><small>{s.why}</small></span>
              </label>
            </li>
          ))}
        </ol>
      ) : (
        <Empty>{plan.before.onTrack
          ? "Nhóm đang kịp hạn – chưa cần thay đổi phân công. 🎉"
          : "Chia lại việc trong nhóm vẫn chưa đủ để kịp hạn. Cân nhắc cắt bớt phạm vi, hoặc trao đổi với giảng viên về deadline."}</Empty>
      )}

      {plan.nudges.length > 0 && (
        <div className="plan-nudges">
          <div className="dep-label">Nên nhắc ngay</div>
          {plan.nudges.map(n => {
            const t = tasks.find(x => x.id === n.taskId);
            return t && (
              <div key={n.taskId} className="plan-nudge">
                <span><b>{n.title}</b><small>{n.why}</small></span>
                <NudgeButton project={project} task={t} />
              </div>
            );
          })}
        </div>
      )}

      <div className="modal-actions">
        <button className="btn btn-outline" onClick={() => setPlan(null)}>Đóng</button>
        {plan.steps.length > 0 && <button className="btn btn-primary" disabled={busy || !chosen.length} onClick={apply}>{busy ? "Đang áp dụng..." : `✓ Áp dụng ${chosen.length} bước`}</button>}
      </div>
    </div>
  );
}

// ---------- Bản đồ nhiệt khối lượng ----------
export function WorkloadHeatmap({ project, forecast: f, days = 10 }) {
  const cols = f.days.slice(0, days);
  return (
    <div className="heatmap-wrap">
      <table className="heatmap">
        <thead>
          <tr>
            <th>Thành viên</th>
            {cols.map(d => {
              const dt = parseDate(d);
              return <th key={d} className={d === project.deadline ? "is-deadline" : ""}><small>{["CN", "T2", "T3", "T4", "T5", "T6", "T7"][dt.getDay()]}</small>{dt.getDate()}</th>;
            })}
          </tr>
        </thead>
        <tbody>
          {f.members.map(m => (
            <tr key={m.id}>
              <td className="hm-name">
                <Avatar name={m.name} id={m.id} size={24} />
                <span><b>{m.name}</b><small>{m.remaining} giờ còn lại{m.silent >= SILENT_DAYS ? ` · im lặng ${m.silent} ngày` : ""}</small></span>
              </td>
              {cols.map((d, i) => {
                const h = f.heat[m.id]?.[i] || 0;
                const cls = h === 0 ? "" : h <= DAILY_HOURS * 0.75 ? "h1" : h <= DAILY_HOURS * 1.25 ? "h2" : h <= DAILY_HOURS * 2 ? "h3" : "h4";
                return <td key={d} className={`hm-cell ${cls}`} title={`${m.name} · ${formatShort(d)}: cần ~${h.toFixed(1)} giờ`}>{h >= 0.5 ? h.toFixed(h >= 10 ? 0 : 1) : ""}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="legend hm-legend">
        <span><i className="hm-cell h1" /> Nhẹ</span><span><i className="hm-cell h2" /> Vừa sức (~{DAILY_HOURS} giờ/ngày)</span>
        <span><i className="hm-cell h3" /> Nặng</span><span><i className="hm-cell h4" /> Quá tải</span>
      </div>
    </div>
  );
}

// ---------- Giới thiệu cho người chưa có nhóm (không dùng dữ liệu giả) ----------
const FEATURES = [
  ["⚡", "Dự báo ngày về đích", "Từ số giờ còn lại và tốc độ từng người, UniPlan cho biết nhóm có kịp deadline không – trước khi quá muộn."],
  ["◎", "Điểm nguy cơ có lý do", "Mỗi việc được chấm 0–100 kèm lý do cụ thể: quá hạn, chậm hơn kế hoạch, im lặng nhiều ngày, đang chặn người khác."],
  ["✓", "Kế hoạch cứu 1 chạm", "Khi nhóm có nguy cơ trễ, UniPlan đề xuất chia lại việc và cho xem trước: áp dụng xong có kịp hạn không."],
  ["✉", "Không ai im lặng được", "Thành viên cập nhật 10 giây; người lâu không cập nhật sẽ được nhắc theo 4 mức, có lịch sử."]
];

export function RescueIntro() {
  const { openModal } = useApp();
  return (
    <div className="rescue-intro">
      <div className="intro-grid">
        {FEATURES.map(([icon, title, text]) => (
          <div key={title} className="intro-card">
            <i>{icon}</i>
            <b>{title}</b>
            <span>{text}</span>
          </div>
        ))}
      </div>
      <div className="intro-steps">
        <b>Bắt đầu trong 1 phút</b>
        <ol>
          <li><span>1</span><div><b>Tạo nhóm</b> hoặc <b>nhập mã nhóm</b> bạn được mời.</div></li>
          <li><span>2</span><div><b>Giao việc</b> kèm hạn và số giờ ước tính.</div></li>
          <li><span>3</span><div>UniPlan <b>tự dự báo</b> và báo ngay ở trang này khi nhóm có nguy cơ trễ.</div></li>
        </ol>
        <div className="hero-actions">
          <button className="btn btn-primary" onClick={() => openModal("project")}>+ Tạo nhóm</button>
          <button className="btn btn-outline" onClick={() => openModal("join")}>Nhập mã nhóm</button>
        </div>
      </div>
    </div>
  );
}

// ---------- Phòng cứu hộ của một nhóm ----------
export function RescueRoom({ project }) {
  const { forecasts, tasksByProject, user, openModal } = useApp();
  const f = forecasts[project.id];
  const tasks = tasksByProject[project.id] || [];
  const role = roleOf(project, user.id);
  const isLeader = role === "leader";
  if (!f) return null;
  if (!tasks.length) {
    return (
      <Empty action={isLeader && <button className="btn btn-primary btn-small" onClick={() => openModal("taskForm", { project })}>+ Giao việc đầu tiên</button>}>
        Nhóm chưa có việc nào. {isLeader ? "Giao việc kèm hạn và số giờ ước tính" : "Khi nhóm trưởng giao việc"} – UniPlan sẽ bắt đầu dự báo ngày về đích ngay.
      </Empty>
    );
  }

  const risky = tasks.filter(t => !isDone(t) && f.tasks[t.id] && f.tasks[t.id].score >= 25)
    .sort((a, b) => f.tasks[b.id].score - f.tasks[a.id].score);
  const shown = isLeader ? risky : risky.filter(t => isAssignedTo(t, user.id));

  return (
    <div className="rescue-room">
      <ForecastStrip project={project} forecast={f} />
      {isLeader && <RescuePlan project={project} />}
      {!isLeader && <MyImpact project={project} />}

      <div className="room-section">
        <h4 className="section-label">{isLeader ? `Việc có nguy cơ (${shown.length})` : "Việc của bạn đang có nguy cơ"}</h4>
        <p className="muted" style={{ marginBottom: 10 }}>Điểm 0–100 cộng dồn từ các dấu hiệu bên dưới mỗi việc. Từ 70 điểm là nguy cấp.</p>
        {shown.length
          ? <div className="rescue-list">{shown.map(t => <RescueTaskCard key={t.id} project={project} task={t} f={f.tasks[t.id]} canAct={isLeader} />)}</div>
          : <Empty>{isLeader ? "Không có việc nào đáng lo. Nhóm đang đi đúng hướng 🎉" : "Việc của bạn đang ổn. Cứ giữ nhịp này nhé!"}</Empty>}
      </div>

      {isLeader && f.members.length > 0 && (
        <div className="room-section">
          <h4 className="section-label">Khối lượng từng người cần làm mỗi ngày để kịp hạn</h4>
          <WorkloadHeatmap project={project} forecast={f} />
        </div>
      )}
    </div>
  );
}

// ---------- Góc nhìn thành viên: việc của tôi ảnh hưởng ai ----------
export function MyImpact({ project }) {
  const { forecasts, tasksByProject, user, openModal } = useApp();
  const f = forecasts[project.id];
  const tasks = tasksByProject[project.id] || [];
  const mine = tasks.filter(t => !isDone(t) && isAssignedTo(t, user.id) && t.status !== "submitted" && f.tasks[t.id]);
  if (!mine.length) return null;
  return (
    <div className="impact-box">
      <b>Việc của bạn trong bức tranh chung</b>
      {mine.map(t => {
        const x = f.tasks[t.id];
        const waiting = (x.blocks || []).map(id => tasks.find(o => o.id === id)).filter(Boolean);
        const stale = x.silentDays >= 2 && t.assigneeId !== "all";
        return (
          <div key={t.id} className="impact-row">
            <div>
              <div className="impact-title">{t.title}</div>
              <small>
                Dự kiến xong {formatShort(x.finish)} {x.slack < 0 ? <b className="txt-bad">(trễ {-x.slack} ngày)</b> : <span className="txt-ok">(kịp hạn {formatShort(t.dueDate)})</span>}
                {waiting.length > 0 && <> · <b>{[...new Set(waiting.map(w => memberName(project, w.assigneeId)))].join(", ")}</b> đang chờ việc này</>}
                {stale && <> · bạn chưa cập nhật {x.silentDays} ngày</>}
              </small>
            </div>
            <button className={`btn btn-small ${stale || x.slack < 0 ? "btn-primary" : "btn-soft"}`} onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id, checkin: true })}>Cập nhật nhanh</button>
          </div>
        );
      })}
    </div>
  );
}

// ---------- Check-in 10 giây (trong chi tiết việc) ----------
export function CheckInPanel({ project, task, onDone }) {
  const { actions } = useApp();
  const last = (task.checkins || []).slice(-1)[0];
  const [pct, setPct] = useState(last?.pct ?? (task.status === "todo" ? 0 : 30));
  const [eta, setEta] = useState(last?.eta && last.eta >= todayStr() ? last.eta : task.dueDate);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const late = eta && task.dueDate && eta > task.dueDate;

  return (
    <form className="panel checkin" onSubmit={async e => {
      e.preventDefault();
      setBusy(true);
      try { await actions.checkIn(project, task, { pct, eta, note: note.trim() }); onDone?.(); } catch { /* toast */ } finally { setBusy(false); }
    }}>
      <div className="checkin-head"><b>Cập nhật nhanh</b><span>10 giây – giúp nhóm trưởng biết sớm để kịp xoay xở</span></div>
      <label htmlFor="ci-pct">Bạn đã làm được khoảng <b>{pct}%</b></label>
      <input id="ci-pct" type="range" min="0" max="100" step="10" value={pct} onChange={e => setPct(Number(e.target.value))} />
      <div className="pct-quick">{[0, 25, 50, 75, 90].map(v => <button type="button" key={v} className={pct === v ? "on" : ""} onClick={() => setPct(v)}>{v}%</button>)}</div>
      <div className="form-grid" style={{ marginTop: 10 }}>
        <div className="form-group">
          <label htmlFor="ci-eta">Dự kiến xong ngày</label>
          <input id="ci-eta" type="date" min={todayStr()} value={eta} onChange={e => setEta(e.target.value)} />
          {late && <small className="field-hint txt-bad">⚠ Sau hạn {formatDate(task.dueDate)} – nhóm trưởng sẽ thấy để xếp lại việc.</small>}
        </div>
        <div className="form-group">
          <label htmlFor="ci-note">Đang vướng gì? (tuỳ chọn)</label>
          <input id="ci-note" value={note} onChange={e => setNote(e.target.value)} placeholder="VD: chờ số liệu của Đạt" />
        </div>
      </div>
      <div className="modal-actions">
        <button className="btn btn-primary" disabled={busy}>{busy ? "Đang gửi..." : "Gửi cập nhật"}</button>
      </div>
    </form>
  );
}

// ---------- Checklist (nhiệm vụ con) ----------
export function Checklist({ project, task, canEdit, canTick }) {
  const { actions } = useApp();
  const list = task.checklist || [];
  const [text, setText] = useState("");
  const save = next => actions.setChecklist(project, task, next);
  const done = list.filter(i => i.done).length;

  if (!list.length && !canEdit) return null;
  return (
    <div className="checklist">
      <div className="checklist-head">
        <h4 className="section-label" style={{ margin: 0 }}>Checklist</h4>
        {list.length > 0 && <span className="muted">{done}/{list.length} · {Math.round((done / list.length) * 100)}%</span>}
      </div>
      {list.length > 0 && <div className="progress" style={{ margin: "6px 0 10px" }}><div className="progress-bar contrib-bar-green" style={{ width: `${(done / list.length) * 100}%` }} /></div>}
      {list.map(i => (
        <label key={i.id} className={`check-item ${i.done ? "done" : ""}`}>
          <input type="checkbox" checked={i.done} disabled={!canTick} onChange={() => save(list.map(x => (x.id === i.id ? { ...x, done: !x.done } : x)))} />
          <span>{i.text}</span>
          {canEdit && <button type="button" className="icon-mini" onClick={() => save(list.filter(x => x.id !== i.id))} title="Xoá">×</button>}
        </label>
      ))}
      {canEdit && (
        <form className="check-add" onSubmit={e => { e.preventDefault(); if (!text.trim()) return; save([...list, { id: `k${Date.now()}`, text: text.trim(), done: false }]); setText(""); }}>
          <input value={text} onChange={e => setText(e.target.value)} placeholder="+ Thêm bước nhỏ (VD: Viết mở bài)" aria-label="Thêm mục checklist" />
          <button className="btn btn-soft btn-small">Thêm</button>
        </form>
      )}
      <small className="field-hint">Chia việc thành bước nhỏ giúp UniPlan đo tiến độ chính xác hơn.</small>
    </div>
  );
}

// ---------- Gantt có đường găng ----------
export function GanttChart({ project, tasks, forecast: f }) {
  const { openModal } = useApp();
  const today = todayStr();
  const rows = [...tasks].sort((a, b) => (f.tasks[a.id]?.start || a.dueDate || "").localeCompare(f.tasks[b.id]?.start || b.dueDate || ""));
  const first = [today, ...tasks.map(t => (t.createdAt || "").slice(0, 10)).filter(Boolean)].sort()[0];
  const startDay = addDays(first < addDays(today, -7) ? addDays(today, -7) : first, 0);
  const last = [project.deadline, f.finish, ...tasks.map(t => t.dueDate)].filter(Boolean).sort().pop() || today;
  const days = [];
  for (let d = startDay; d <= addDays(last, 1); d = addDays(d, 1)) days.push(d);
  const col = d => Math.max(0, daysBetween(startDay, d)) + 2;

  return (
    <div className="gantt-scroll">
      <div className="gantt" style={{ gridTemplateColumns: `220px repeat(${days.length}, minmax(30px, 1fr))` }}>
        <div className="g-head g-sticky" style={{ gridRow: 1, gridColumn: 1 }}>Công việc</div>
        {days.map((d, k) => (
          <div key={d} style={{ gridRow: 1, gridColumn: k + 2 }} className={`g-head ${d === today ? "is-today" : ""} ${d === project.deadline ? "is-deadline" : ""}`}>
            <small>{["CN", "T2", "T3", "T4", "T5", "T6", "T7"][parseDate(d).getDay()]}</small>{parseDate(d).getDate()}
          </div>
        ))}
        {rows.map((t, r) => {
          const x = f.tasks[t.id];
          const done = isDone(t);
          const s = done ? ((t.handoffs || [])[0]?.at || t.createdAt || t.dueDate).slice(0, 10) : x.start;
          const e = done ? (((t.handoffs || []).slice(-1)[0]?.at) || t.dueDate).slice(0, 10) : x.finish;
          const row = r + 2;
          const cls = done ? "done" : x.slack < 0 ? "late" : x.critical ? "critical" : "ok";
          return [
            <div key={`${t.id}-n`} className="g-name g-sticky" style={{ gridRow: row }} onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>
              <b>{t.title}</b><small>{memberName(project, t.assigneeId)}</small>
            </div>,
            <div key={`${t.id}-bg`} className="g-rowbg" style={{ gridRow: row, gridColumn: `2 / ${days.length + 2}` }} />,
            <div key={`${t.id}-b`} className={`g-bar ${cls}`} style={{ gridRow: row, gridColumn: `${col(s)} / ${col(e < s ? s : e) + 1}` }}
              title={`${t.title}: ${formatShort(s)} → ${formatShort(e)}${done ? " (đã xong)" : ` · hạn ${formatShort(t.dueDate)}`}`}
              onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>
              {!done && <span>{Math.round(x.progress * 100)}%</span>}
            </div>,
            t.dueDate && !done && <div key={`${t.id}-d`} className="g-due" style={{ gridRow: row, gridColumn: col(t.dueDate) }} title={`Hạn: ${formatShort(t.dueDate)}`}>◆</div>
          ];
        })}
        <div className="g-line today" style={{ gridColumn: col(today), gridRow: `1 / ${rows.length + 2}` }} />
        {project.deadline && <div className="g-line deadline" style={{ gridColumn: col(project.deadline), gridRow: `1 / ${rows.length + 2}` }} />}
      </div>
      <div className="legend">
        <span><i className="g-key ok" /> Dự kiến kịp</span><span><i className="g-key critical" /> Đường găng (quyết định ngày xong)</span>
        <span><i className="g-key late" /> Dự kiến trễ hạn</span><span><i className="g-key done" /> Đã xong</span>
        <span>◆ Hạn của việc</span><span><i className="g-key today-k" /> Hôm nay</span><span><i className="g-key dl-k" /> Deadline chung</span>
      </div>
    </div>
  );
}
