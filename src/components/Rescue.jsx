// PHÒNG CỨU HỘ – giao diện của tính năng cứu tiến độ (dự báo, điểm nguy cơ, kế hoạch cứu, nhắc leo thang).
import { useFocusing } from "../lib/focus.js";
import { RescueCenter } from "./RescueCenter.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar, Empty, Modal } from "./ui.jsx";
import { suggestHelper } from "../lib/risk.js";
import { addDays, daysBetween, daysUntil, formatDate, formatShort, todayStr, parseDate } from "../lib/date.js";
import { isDone, memberName, roleOf, isAssignedTo, workers } from "../lib/task.js";
import { blockOf } from "../lib/blocking.js";
import { buildRescuePlan, forecastRange, suggestScopeCut, forecastProject, estimateHours, nextNudgeLevel, nudgeMessage, NUDGE_LEVELS, DAILY_HOURS, SILENT_DAYS } from "../lib/forecast.js";
import { copyText } from "../lib/utils.js";
import { navigate, useRoute } from "../lib/router.js";
import { pendingNudge, nudgesFor, replyState, REPLY_OPTIONS } from "../lib/nudges.js";

const LEVEL = {
  critical: { label: "Nguy cấp", cls: "lv-critical" },
  high: { label: "Nguy cơ cao", cls: "lv-high" },
  medium: { label: "Cần chú ý", cls: "lv-medium" },
  low: { label: "Ổn", cls: "lv-low" }
};

export function verdict(f) {
  if (!f.finish) return f.openCount === 0 && !f.hasTasks ? { text: "Chưa có việc", tone: "ok" } : { text: "Đã xong hết việc", tone: "ok" };
  if (f.slack < 0) return { text: `Trễ ${-f.slack} ngày`, tone: "bad" };
  if (f.safeDeadline && f.safeSlack < 0) return { text: "Qua hạn an toàn – sát nút", tone: "warn" };
  if (f.slack <= 1) return { text: f.slack === 0 ? "Sát nút – không còn dự phòng" : "Kịp nhưng chỉ dư 1 ngày", tone: "warn" };
  return { text: `Kịp hạn · dư ${f.slack} ngày`, tone: "ok" };
}

const WEEKDAY = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
export const niceDate = d => `${WEEKDAY[parseDate(d).getDay()]}, ${formatShort(d)}`;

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
  const { tasksByProject } = useApp();
  const rg = forecastRange(project, tasksByProject?.[project.id] || [], f, today, blockOf);
  const v = verdict(f);
  // Thanh thời gian bắt đầu từ ngày sớm nhất (deadline đã qua thì bắt đầu từ deadline) để các mốc không chồng lên nhau
  const start = [today, project.deadline].filter(Boolean).sort()[0];
  const end = [project.deadline, f.finish, today].filter(Boolean).sort().pop();
  const span = Math.max(1, daysBetween(start, end) + 1);
  const pct = d => Math.min(100, Math.max(0, (daysBetween(start, d) / span) * 100));
  const pos = d => `${pct(d)}%`;
  // Nhãn sát mép thì canh vào trong; deadline sát "Hôm nay" thì đưa nhãn deadline lên trên
  const edge = d => (pct(d) < 10 ? "edge-l" : pct(d) > 90 ? "edge-r" : "");
  const overdue = f.daysLeft != null && f.daysLeft < 0;

  const status = { bad: "Trễ hạn", warn: "Sát nút", ok: "Đúng tiến độ" }[v.tone];
  const safe = f.safeDeadline && f.safeDeadline < project.deadline && f.safeDeadline >= today ? f.safeDeadline : null;
  const sub = !f.finish ? v.text
    : f.slack < 0 ? `Trễ ${-f.slack} ngày so với deadline ${formatShort(project.deadline)}`
      : safe && f.safeSlack < 0 ? `Kịp deadline ${formatShort(project.deadline)} nhưng qua hạn an toàn ${formatShort(safe)} – không còn thời gian ghép bài, sửa lỗi`
        : f.slack === 0 ? `Đúng ngày deadline ${formatShort(project.deadline)} – không còn dự phòng`
          : `Sớm ${f.slack} ngày trước deadline ${formatShort(project.deadline)}${safe ? ` · kịp cả hạn an toàn ${formatShort(safe)}` : ""}`;

  return (
    <div className={`eta tone-${v.tone} ${compact ? "compact" : ""}`}>
      <div className="eta-row">
        <div className="eta-main">
          <span className="eta-pill"><i />{status}</span>
          <div className="eta-label">Về đích dự kiến</div>
          <div className="eta-date">{rg.mode === "none" ? "Chưa đủ dữ liệu" : rg.low === rg.high ? niceDate(rg.low) : `${formatShort(rg.low)} – ${formatShort(rg.high)}`}</div>
          <div className="eta-sub">{rg.mode === "none" ? rg.why : sub}{rg.mode !== "none" && rg.verdict === "risk" && f.slack >= 0 ? " · khoảng dự kiến có thể vượt deadline" : ""}</div>
          {rg.mode === "rough" && <div className="eta-rough">{rg.why}</div>}
        </div>
        <div className="eta-side">
          <b>{f.daysLeft == null ? "—" : Math.abs(f.daysLeft)}</b>
          <span>{overdue ? "ngày đã quá deadline" : f.daysLeft === 0 ? "deadline là hôm nay" : "ngày đến deadline"}</span>
          {!compact && f.lateCount > 0 && <small>{f.lateCount}/{f.openCount} việc dự kiến trễ</small>}
        </div>
      </div>
      {!compact && (
        <details className="eta-basis">
          <summary>Căn cứ dự báo</summary>
          <ul>{rg.basis.map(b => <li key={b}>{b}</li>)}</ul>
          <p>Đây là dự báo dựa trên kế hoạch và tiến độ đã nhập, không phải cam kết. ONTA chưa kiểm định độ chính xác trên đủ nhóm thật nên không ghi “% chính xác”. Nhóm trưởng là người quyết định.</p>
        </details>
      )}
      {f.finish && project.deadline && (
        <div className="fc-track" aria-label="Dòng thời gian dự báo">
          <div className="fc-fill" style={{ width: pos(f.finish) }} />
          {f.slack < 0 && <div className="fc-over" style={{ left: pos(project.deadline), width: `calc(${pos(f.finish)} - ${pos(project.deadline)})` }} />}
          {overdue && <div className="fc-past" style={{ width: pos(today) }} title="Khoảng đã quá deadline" />}
          <i className={`fc-mark today ${overdue ? edge(today) || "mid" : ""}`} style={{ left: pos(today) }}><em>Hôm nay</em></i>
          {safe && <i className={`fc-mark safe ${edge(safe)}`} style={{ left: pos(safe) }} title="Hạn an toàn: nhóm nên xong trước ngày này"><em>An toàn {formatShort(safe)}</em></i>}
          <i className={`fc-mark deadline ${edge(project.deadline)}`} style={{ left: pos(project.deadline) }}><em>Deadline {formatShort(project.deadline)}</em></i>
          <i className={`fc-mark finish ${edge(f.finish)}`} style={{ left: pos(f.finish) }}><em>Về đích {formatShort(f.finish)}</em></i>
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

  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const owner = memberName(project, task.assigneeId);
  const ownerEmail = project.members?.[task.assigneeId]?.email || "";
  const teacherEmails = Object.values(project.members || {}).filter(m => m.role === "teacher").map(m => m.email).filter(Boolean);
  // Mức 4 (báo giảng viên): email gửi giảng viên, đồng gửi người làm
  const to = level === 4 && teacherEmails.length ? teacherEmails.join(",") : ownerEmail;
  const cc = level === 4 && teacherEmails.length && ownerEmail ? ownerEmail : "";

  const start = () => { setMsg(nudgeMessage(level, project, task, { impact, fmtDate: formatDate, link: window.location.origin })); setOpen(true); };
  const send = async channel => {
    setBusy(true);
    try {
      if (channel === "zalo") {
        const ok = await copyText(msg);
        if (!ok) { notify("Không sao chép được, hãy thử lại.", "error"); return; }
      }
      if (channel === "email") {
        const subject = `[ONTA] ${level === 4 ? "Báo cáo" : "Nhắc"}: ${task.title} – hạn ${formatDate(task.dueDate)}`;
        window.location.href = `mailto:${to}?${cc ? `cc=${encodeURIComponent(cc)}&` : ""}subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(msg)}`;
      }
      await actions.recordNudge(project, task, level, { msg, channel },
        channel === "zalo" ? `Đã gửi trong ONTA và sao chép tin – dán vào Zalo cho ${owner}.`
          : channel === "email" ? `Đã gửi trong ONTA và mở thư gửi ${level === 4 && teacherEmails.length ? "giảng viên" : owner}.`
            : `Đã gửi thông báo tới ${owner}. Họ sẽ thấy ngay khi mở ONTA.`);
      setOpen(false);
    } catch { /* toast */ } finally { setBusy(false); }
  };

  return (
    <>
      <button className={`btn ${small ? "btn-small" : ""} nudge-btn nudge-${info.tone}`} onClick={start} title={`Gửi thông báo nhắc tới ${owner}`}>
        ✉ {info.label}
      </button>
      {open && (
        <Modal title={`📣 ${info.label} – ${owner}`} onClose={() => setOpen(false)}>
          <div className="nudge-modal">
            <div className="nm-task"><b>{task.title}</b><span>Hạn {formatDate(task.dueDate)} · đã nhắc {(task.nudges || []).length} lần</span></div>
            <label htmlFor="nm-msg">Nội dung (sửa được)</label>
            <textarea id="nm-msg" rows={6} value={msg} onChange={e => setMsg(e.target.value)} />
            <div className="nm-channels">
              <button className="nm-ch primary" disabled={busy || !msg.trim()} onClick={() => send("app")}>
                <b>🔔 Gửi trong ONTA</b><span>{owner} thấy ngay trên chuông, banner đỏ và thông báo trên máy</span>
              </button>
              <button className="nm-ch" disabled={busy || !msg.trim() || !to} onClick={() => send("email")}>
                <b>✉ Gửi kèm email</b><span>{to ? `Mở thư tới ${to}` : "Thành viên chưa có email"}</span>
              </button>
              <button className="nm-ch" disabled={busy || !msg.trim()} onClick={() => send("zalo")}>
                <b>💬 Gửi kèm Zalo</b><span>Sao chép tin để dán vào Zalo</span>
              </button>
            </div>
            <small className="field-hint">Cả 3 cách đều lưu thông báo trong ONTA. Thông báo tự biến mất khi {owner} cập nhật tiến độ hoặc nộp kết quả.</small>
          </div>
        </Modal>
      )}
    </>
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

// ---------- "Đường nhanh hơn" – kế hoạch cứu tự tính sẵn, 1 nút áp dụng (như Google Maps) ----------
const STEP_KIND = { reassign: "Giao lại", split: "Chia việc", extend: "Dùng dự phòng" };

export function FasterRoute({ project }) {
  const { tasksByProject, forecasts, actions } = useApp();
  const tasks = tasksByProject[project.id] || [];
  const f = forecasts[project.id];
  const plan = useMemo(() => buildRescuePlan(project, tasks), [project, tasks]);
  const [busy, setBusy] = useState(false);
  if (!f || (f.onTrack && !plan.nudges.length)) return null;

  const apply = async () => {
    if (!window.confirm(`Áp dụng ${plan.steps.length} thay đổi?\n\n${plan.steps.map((s, i) => `${i + 1}. ${s.title}`).join("\n")}`)) return;
    setBusy(true);
    try { await actions.applyRescuePlan(project, plan.steps); } catch { /* toast */ } finally { setBusy(false); }
  };
  const gain = plan.after.finish && plan.before.finish ? daysBetween(plan.after.finish, plan.before.finish) : 0;

  return (
    <div className={`route-card ${plan.steps.length ? "" : "no-route"}`}>
      {plan.steps.length > 0 ? (
        <div className="route-head">
          <span className="route-icon" aria-hidden="true">↱</span>
          <div className="route-text">
            <b>Có đường nhanh hơn: về đích {niceDate(plan.after.finish)}{plan.after.onTrack ? " – kịp hạn" : ""}</b>
            <span>{gain > 0 ? `Nhanh hơn ${gain} ngày` : "Bớt trễ cho từng việc"} · {plan.steps.length} thay đổi trong phân công</span>
          </div>
          <button className="btn btn-primary" disabled={busy} onClick={apply}>{busy ? "Đang áp dụng..." : "Đi đường này"}</button>
        </div>
      ) : null}
      {plan.steps.length > 0 && (
        <ol className="route-steps">
          {plan.steps.map(s => <li key={s.title}><span className={`step-kind k-${s.type}`}>{STEP_KIND[s.type]}</span>{s.title}</li>)}
        </ol>
      )}
      {plan.nudges.length > 0 && (
        <div className="route-nudges">
          {plan.nudges.map(n => {
            const t = tasks.find(x => x.id === n.taskId);
            return t && (
              <div key={n.taskId} className="route-nudge">
                <span>🔕 <b>{memberName(project, t.assigneeId)}</b> im lặng {f.tasks[t.id]?.silentDays} ngày ở “{t.title}”</span>
                <NudgeButton project={project} task={t} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------- Không kịp hạn dù đã chia lại việc: cắt bớt phạm vi hoặc xin gia hạn ----------
export function LatePlan({ project }) {
  const { tasksByProject, forecasts, actions, notify, user } = useApp();
  const tasks = tasksByProject[project.id] || [];
  const f = forecasts[project.id];
  const route = useMemo(() => buildRescuePlan(project, tasks), [project, tasks]);
  const scope = useMemo(() => suggestScopeCut(project, tasks), [project, tasks]);
  const [picked, setPicked] = useState(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("cut");
  if (!f || !f.finish || f.onTrack || route.fixed) return null;

  const today = todayStr();
  const overdue = project.deadline && project.deadline < today;
  const sel = picked || new Set(scope?.cut || []);
  const preview = scope ? forecastProject(project, tasks.map(t => (sel.has(t.id) ? { ...t, deferred: true } : t))) : null;
  const toggle = id => { const n = new Set(sel); if (n.has(id)) n.delete(id); else n.add(id); setPicked(n); };
  const byId = Object.fromEntries(tasks.map(t => [t.id, t]));

  const applyCut = async () => {
    const list = [...sel].map(id => byId[id]).filter(Boolean);
    if (!list.length) return;
    if (!window.confirm(`Tạm gác ${list.length} việc để kịp hạn?\n\n${list.map(t => `• ${t.title} (${memberName(project, t.assigneeId)})`).join("\n")}\n\nViệc tạm gác vẫn còn trong nhóm, khôi phục được bất cứ lúc nào.`)) return;
    setBusy(true);
    try {
      for (const t of list) await actions.updateTask(project, t, { deferred: true, deferredAt: new Date().toISOString(), deferredBy: user.id }, null, null);
      await actions.logActivity?.(project, `đã tạm gác ${list.length} việc để kịp deadline: ${list.map(t => t.title).join(", ")}`);
      notify(`Đã tạm gác ${list.length} việc – dự báo đã cập nhật.`, "success");
      setPicked(null);
    } catch { /* toast */ } finally { setBusy(false); }
  };

  // Thư xin gia hạn: nói thật tiến độ, đề xuất ngày mới theo dự báo
  const done = tasks.filter(isDone);
  const open = tasks.filter(t => !isDone(t) && !t.deferred);
  const teachers = Object.values(project.members || {}).filter(m => m.role === "teacher" && m.email);
  const letter = [
    `Kính gửi ${teachers.length ? teachers.map(t => t.name).join(", ") : "thầy/cô"},`,
    "",
    `Em là ${user.name}, nhóm trưởng ${project.name}${project.course ? ` (môn ${project.course})` : ""}. Nhóm em xin phép báo cáo tiến độ và xin gia hạn nộp bài.`,
    "",
    `• Hạn nộp hiện tại: ${formatDate(project.deadline)}${overdue ? ` (đã quá ${daysBetween(project.deadline, today)} ngày)` : ""}`,
    `• Đã hoàn thành và duyệt: ${done.length}/${tasks.length} phần${done.length ? ` – ${done.map(t => t.title).join("; ")}` : ""}`,
    `• Còn lại: ${open.map(t => `${t.title} (≈${Math.round(f.tasks[t.id]?.remaining || estimateHours(t))} giờ)`).join("; ") || "không"}`,
    `• Nhóm dự kiến hoàn thành: ${formatDate(f.finish)}`,
    "",
    `Nhóm em xin được gia hạn đến ngày ${formatDate(f.finish)}. Nếu không thể, nhóm em xin nộp trước phần đã hoàn thành và bổ sung phần còn lại sau.`,
    "",
    "Em cảm ơn thầy/cô.",
    user.name
  ].join("\n");
  const copyLetter = async () => { const ok = await copyText(letter); notify(ok ? "Đã sao chép thư – dán vào email hoặc tin nhắn gửi giảng viên." : "Không sao chép được.", ok ? "success" : "error"); };
  const mailto = `mailto:${teachers.map(t => t.email).join(",")}?subject=${encodeURIComponent(`[${project.name}] Xin gia hạn nộp bài`)}&body=${encodeURIComponent(letter)}`;

  return (
    <div className={`late-plan ${overdue ? "overdue" : ""}`}>
      <div className="lp2-head">
        <span className="lp2-ic">{overdue ? "⏰" : "⚠"}</span>
        <div>
          <b>{overdue ? `Nhóm đã quá deadline ${daysBetween(project.deadline, today)} ngày – chọn cách xử lý` : "Chia lại việc vẫn chưa đủ để kịp hạn – chọn cách xử lý"}</b>
          <span>Về đích dự kiến {niceDate(f.finish)}, deadline {formatShort(project.deadline)}. Hai lối ra: làm gọn phạm vi để kịp, hoặc báo sớm và xin gia hạn.</span>
        </div>
      </div>
      <div className="lp2-tabs">
        <button className={mode === "cut" ? "on" : ""} onClick={() => setMode("cut")}>✂ {overdue ? "Nộp phần tối thiểu" : "Cắt bớt phạm vi"}</button>
        <button className={mode === "ext" ? "on" : ""} onClick={() => setMode("ext")}>✉ Xin gia hạn</button>
      </div>

      {mode === "cut" && (scope && scope.candidates.length ? (
        <div className="lp2-body">
          <p className="lp2-hint">Chọn việc tạm gác – chỉ gồm việc chưa làm quá nửa và không có việc nào khác đang chờ. ONTA đã chọn sẵn gợi ý ít ảnh hưởng nhất.</p>
          {scope.candidates.map(id => { const t = byId[id]; const x = scope.before.tasks[id]; return (
            <label key={id} className={`lp2-item ${sel.has(id) ? "on" : ""}`}>
              <input type="checkbox" checked={sel.has(id)} onChange={() => toggle(id)} />
              <span><b>{t.title}</b><small>{memberName(project, t.assigneeId)} · ưu tiên {PRIORITY_LABEL[t.priority] || "vừa"} · tiết kiệm ≈{Math.round(x.remaining)} giờ</small></span>
            </label>
          ); })}
          <div className={`lp2-result ${preview?.onTrack || (overdue && sel.size) ? "ok" : "bad"}`}>
            {!sel.size ? "Chưa chọn việc nào."
              : overdue ? <>Gác {sel.size} việc → phần còn lại xong <b>{preview.finish ? niceDate(preview.finish) : "ngay"}</b>{preview.finish && daysBetween(preview.finish, f.finish) > 0 ? ` · nộp sớm hơn ${daysBetween(preview.finish, f.finish)} ngày` : ""}</>
                : <>Gác {sel.size} việc → về đích <b>{preview.finish ? niceDate(preview.finish) : "—"}</b> · {preview.onTrack ? "kịp hạn ✓" : `vẫn trễ ${-preview.slack} ngày`}</>}
          </div>
          <button className="btn btn-primary" disabled={busy || !sel.size} onClick={applyCut}>{busy ? "Đang cập nhật…" : `Tạm gác ${sel.size || ""} việc`}</button>
          {!scope.enough && <p className="lp2-hint">{overdue ? "Nộp trước phần đã xong, gửi thư báo giảng viên phần còn lại (tab Xin gia hạn)." : "Gác hết các việc phụ vẫn chưa kịp – nên xin gia hạn song song."}</p>}
        </div>
      ) : <div className="lp2-body"><p className="lp2-hint">Không còn việc phụ nào có thể gác (các việc còn lại đều quan trọng, đã làm nhiều hoặc có người đang chờ). Hãy xin gia hạn sớm.</p></div>)}

      {mode === "ext" && (
        <div className="lp2-body">
          <p className="lp2-hint">Thư soạn sẵn từ tiến độ thật của nhóm – sửa lại cho phù hợp trước khi gửi.{!teachers.length && " Nhóm chưa có giảng viên trong ONTA nên bạn cần tự nhập địa chỉ người nhận."}</p>
          <pre className="lp2-letter">{letter}</pre>
          <div className="lp2-actions">
            <button className="btn btn-primary" onClick={copyLetter}>📋 Sao chép thư</button>
            <a className="btn btn-outline" href={mailto}>✉ Mở trong ứng dụng email</a>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------- Việc đã tạm gác: xem lại, đưa trở lại ----------
export function DeferredList({ project }) {
  const { tasksByProject, actions, notify } = useApp();
  const list = (tasksByProject[project.id] || []).filter(t => t.deferred && !isDone(t));
  if (!list.length) return null;
  const restore = async t => {
    try { await actions.updateTask(project, t, { deferred: false }, `đã đưa “${t.title}” trở lại kế hoạch`, null); notify(`Đã đưa “${t.title}” trở lại – dự báo đã tính lại.`, "success"); } catch { /* toast */ }
  };
  return (
    <div className="deferred">
      <b>Đang tạm gác ({list.length})</b><span>Không tính vào dự báo. Còn thời gian thì đưa trở lại.</span>
      {list.map(t => <div key={t.id} className="deferred-row"><span>{t.title}<small>{memberName(project, t.assigneeId)}</small></span><button className="btn btn-soft btn-small" onClick={() => restore(t)}>Đưa trở lại</button></div>)}
    </div>
  );
}

const PRIORITY_LABEL = { high: "cao", medium: "vừa", low: "thấp" };

// ---------- "Chỗ đang kẹt" – các việc kéo cả nhóm chậm lại ----------
export function Bottlenecks({ project, f, tasks, isLeader }) {
  const { user, openModal } = useApp();
  const [all, setAll] = useState(false);
  const [rescuing, setRescuing] = useState(null);
  const list = tasks.filter(t => !isDone(t) && f.tasks[t.id] && f.tasks[t.id].score >= 25 && (isLeader || isAssignedTo(t, user.id)))
    .sort((a, b) => f.tasks[b.id].score - f.tasks[a.id].score);
  const shown = all ? list : list.slice(0, 3);

  return (
    <div className="jam">
      <div className="jam-head">
        <b>{isLeader ? "Chỗ đang kẹt" : "Việc của bạn cần chú ý"}</b>
        <span>{list.length ? `${list.length} việc · xếp theo mức ảnh hưởng` : ""}</span>
      </div>
      {!list.length && <div className="jam-empty">Không có chỗ nào kẹt – nhóm đang chạy trơn tru 🎉</div>}
      {shown.map(t => {
        const x = f.tasks[t.id];
        const lv = LEVEL[x.level];
        const mine = isAssignedTo(t, user.id) && t.status !== "submitted";
        return (
          <div key={t.id} className={`jam-row ${lv.cls}`}>
            <ScoreRing score={x.score} level={x.level} size={40} />
            <div className="jam-body" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id })}>
              <b>{t.title}</b>
              <span>{memberName(project, t.assigneeId)} · {x.reasons[0]?.text || lv.label}{x.reasons.length > 1 ? ` · +${x.reasons.length - 1} lý do` : ""}</span>
            </div>
            <div className="jam-actions">
              {isLeader && t.assigneeId !== "all" && t.status !== "submitted" && <button className="btn btn-primary btn-small" onClick={() => setRescuing(t)}>🛟 Cứu deadline</button>}
              {isLeader && t.assigneeId && t.assigneeId !== "all" && t.status !== "submitted" && <NudgeButton project={project} task={t} />}
              {!isLeader && mine && <button className="btn btn-primary btn-small" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: t.id, checkin: true })}>Cập nhật nhanh</button>}
            </div>
          </div>
        );
      })}
      {list.length > 3 && <button className="jam-more" onClick={() => setAll(a => !a)}>{all ? "Thu gọn" : `Xem thêm ${list.length - 3} việc`}</button>}
      {rescuing && <RescueTaskModal project={project} task={rescuing} tasks={tasks} f={f} onClose={() => setRescuing(null)} />}
    </div>
  );
}

// ---------- Luồng cứu deadline: Giao việc → Nộp kết quả → Cảnh báo → Cứu deadline ----------
export function FlowStrip({ project }) {
  const { tasksByProject, forecasts, user } = useApp();
  const tasks = tasksByProject[project.id] || [];
  const f = forecasts[project.id];
  if (!f || !tasks.length) return null;
  const isLeader = roleOf(project, user.id) === "leader";
  const go = tab => navigate(`/projects/${project.id}?tab=${tab}`, { replace: true });
  const delivered = tasks.filter(t => (t.handoffs || []).length || isDone(t)).length;
  const waiting = tasks.filter(t => t.status === "submitted").length;
  const notYet = tasks.filter(t => !isDone(t) && !(t.handoffs || []).length && t.status !== "submitted").length;
  const alerts = Object.values(f.tasks).filter(x => x.score >= 45).length;
  const steps = [
    { n: 1, title: "Giao việc", value: tasks.length, sub: `${tasks.filter(t => !t.assigneeId).length ? `${tasks.filter(t => !t.assigneeId).length} việc chưa có người` : "đều có người, đầu ra, hạn"}`, tone: "ok", tab: "tasks" },
    { n: 2, title: "Nộp kết quả", value: `${delivered}/${tasks.length}`, sub: `${waiting} chờ duyệt · ${notYet} chưa nộp`, tone: waiting ? "warn" : "ok", tab: "handoffs" },
    { n: 3, title: "Cảnh báo", value: alerts, sub: alerts ? "việc có nguy cơ trễ" : "chưa có gì đáng lo", tone: alerts ? "bad" : "ok", tab: "rescue" },
    { n: 4, title: "Cứu deadline", value: f.onTrack ? "✓" : "!", sub: f.onTrack ? "nhóm đang kịp hạn" : isLeader ? "có đường nhanh hơn – mở ngay" : "nhóm trưởng đang xử lý", tone: f.onTrack ? "ok" : "bad", tab: "rescue" }
  ];
  return (
    <div className="flow-strip">
      {steps.map(s => (
        <button key={s.n} className={`flow-step tone-${s.tone}`} onClick={() => go(s.tab)}>
          <span className="flow-n">{s.n}</span>
          <span className="flow-body"><small>{s.title}</small><b>{s.value}</b><em>{s.sub}</em></span>
        </button>
      ))}
    </div>
  );
}

// ---------- Nút "Cứu deadline" cho 1 việc: thêm người hỗ trợ hoặc chuyển việc ngay ----------
function RescueTaskModal({ project, task, tasks, f, onClose }) {
  const { actions } = useApp();
  const x = f.tasks[task.id];
  const helper = suggestHelper(project, tasks, task.assigneeId);
  const people = workers(project).filter(p => p.id !== task.assigneeId);
  const [to, setTo] = useState(helper?.id || people[0]?.id || "");
  const [busy, setBusy] = useState(false);
  const owner = memberName(project, task.assigneeId);
  const name = memberName(project, to);
  const remaining = Math.max(1, Math.round(estimateHours(task) * (1 - (x?.progress || 0))));
  const tomorrow = addDays(todayStr(), 1);
  const due = task.dueDate >= todayStr() ? task.dueDate : (project.deadline && tomorrow > project.deadline ? project.deadline : tomorrow);

  const run = async fn => { setBusy(true); try { await fn(); onClose(); } catch { /* toast */ } finally { setBusy(false); } };
  const addHelper = () => run(async () => {
    const half = Math.max(1, Math.round(remaining / 2));
    await actions.createTask(project, {
      title: `Hỗ trợ: ${task.title}`, assigneeId: to, dueDate: due, checkpointDate: "", priority: task.priority, hours: half,
      expectedOutput: task.expectedOutput ? `Phần chia từ: ${task.expectedOutput}` : `Hỗ trợ ${owner} hoàn thành “${task.title}”`,
      description: `Cứu deadline: chia việc với ${owner}.`, dependsOn: []
    });
    await actions.updateTask(project, task, { hours: Math.max(1, Math.round(estimateHours(task) - half)) }, null, "Đã thêm người hỗ trợ");
  });
  const reassign = () => run(() => actions.updateTask(project, task, { assigneeId: to, status: task.status === "help" ? "todo" : task.status },
    `chuyển "${task.title}" từ ${owner} sang ${name}`, `Đã chuyển việc cho ${name}`));
  // Việc đã có tiến độ: nút này gửi đề xuất, người nhận đồng ý thì mới đổi

  return (
    <Modal title="🛟 Cứu deadline" onClose={onClose}>
      <div className="rescue-modal">
        <div className="rm-task">
          <b>{task.title}</b>
          <span>{owner} · hạn {formatShort(task.dueDate)} · còn ≈{remaining} giờ{x ? ` · dự kiến xong ${formatShort(x.finish)}` : ""}</span>
          {x?.reasons?.[0] && <span className="txt-bad">{x.reasons[0].text}</span>}
        </div>
        <label htmlFor="rm-to">Người nhận</label>
        <select id="rm-to" value={to} onChange={e => setTo(e.target.value)}>
          {people.map(p => <option key={p.id} value={p.id}>{p.name}{helper?.id === p.id ? " – gợi ý: ít việc gấp nhất" : ""}</option>)}
        </select>
        <div className="rm-options">
          <button className="rm-option" disabled={busy || !to} onClick={addHelper}>
            <b>➕ Thêm người hỗ trợ</b>
            <span>{name} nhận một nửa phần còn lại (≈{Math.max(1, Math.round(remaining / 2))} giờ), {owner} vẫn giữ việc.</span>
          </button>
          <button className="rm-option" disabled={busy || !to} onClick={reassign}>
            <b>⇄ Chuyển việc</b>
            <span>Giao hẳn việc này cho {name}. Dùng khi {owner} không thể tiếp tục.</span>
          </button>
        </div>
      </div>
    </Modal>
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
                return <td key={d} className={`hm-cell ${cls}`} title={`${m.name} · ${formatShort(d)}: cần ≈${h.toFixed(1)} giờ`}>{h >= 0.5 ? h.toFixed(h >= 10 ? 0 : 1) : ""}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="legend hm-legend">
        <span><i className="hm-cell h1" /> Nhẹ</span><span><i className="hm-cell h2" /> Vừa sức (≈{DAILY_HOURS} giờ/ngày)</span>
        <span><i className="hm-cell h3" /> Nặng</span><span><i className="hm-cell h4" /> Quá tải</span>
      </div>
    </div>
  );
}

// ---------- Giới thiệu cho người chưa có nhóm (không dùng dữ liệu giả) ----------
const FEATURES = [
  ["⚡", "Dự báo ngày về đích", "Từ số giờ còn lại và tốc độ từng người, ONTA cho biết nhóm có kịp deadline không – trước khi quá muộn."],
  ["◎", "Điểm nguy cơ có lý do", "Mỗi việc được chấm 0–100 kèm lý do cụ thể: quá hạn, chậm hơn kế hoạch, im lặng nhiều ngày, đang chặn người khác."],
  ["✓", "Kế hoạch cứu 1 chạm", "Khi nhóm có nguy cơ trễ, ONTA đề xuất chia lại việc và cho xem trước: áp dụng xong có kịp hạn không."],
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
          <li><span>3</span><div>ONTA <b>tự dự báo</b> và báo ngay ở trang này khi nhóm có nguy cơ trễ.</div></li>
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
// ---------- Hộp thư nhắc của người được giao việc (hiện ở mọi trang) ----------
const NOTIFIED_KEY = uid => `uniplan_notified_${uid}`;

export function NudgeInbox() {
  const { user, projects, tasksByProject, openModal } = useApp();
  const list = useMemo(() => (user ? nudgesFor(user.id, projects, tasksByProject) : []), [user, projects, tasksByProject]);
  const { path } = useRoute();
  const overview = path === "/" || path === "/app/education";
  const focusing = useFocusing();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const [perm, setPerm] = useState(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));

  // Thông báo bật lên trên máy cho lời nhắc mới (mỗi lời nhắc chỉ báo 1 lần)
  useEffect(() => {
    if (!user || !list.length || perm !== "granted" || focusing) return;
    let seen = [];
    try { seen = JSON.parse(localStorage.getItem(NOTIFIED_KEY(user.id)) || "[]"); } catch { /* bỏ qua */ }
    const fresh = list.filter(x => !seen.includes(x.nudge.id));
    for (const x of fresh) {
      try {
        const n = new Notification(`📣 ${x.nudge.byName || "Nhóm trưởng"} nhắc bạn`, { body: `${x.task.title} – hạn ${formatShort(x.task.dueDate)} (${x.project.name})`, tag: x.nudge.id, icon: "/favicon.svg" });
        n.onclick = () => { window.focus(); openModal("taskDetail", { projectId: x.project.id, taskId: x.task.id, checkin: true }); };
      } catch { /* trình duyệt chặn */ }
    }
    if (fresh.length) try { localStorage.setItem(NOTIFIED_KEY(user.id), JSON.stringify([...seen, ...fresh.map(x => x.nudge.id)].slice(-200))); } catch { /* bỏ qua */ }
  }, [list, perm, user, openModal, focusing]);

  if (!list.length || focusing) return null;
  const askPermission = async () => { try { setPerm(await Notification.requestPermission()); } catch { /* bỏ qua */ } };

  // Trang khác: chỉ một dòng nhỏ, chi tiết nằm ở Tổng quan
  if (!overview) return <button className="ni-slim" onClick={() => navigate("/app/education")}>{list.length} thông báo cần xem</button>;

  const overdue = list.filter(x => daysUntil(x.task.dueDate) < 0).length;
  const rest = list.length - overdue;
  const summary = [overdue && `${overdue} việc đang quá hạn`, rest && `${rest} việc cần xác nhận tiến độ`].filter(Boolean).join(", ");
  return (
    <div className={`ni-card ${overdue ? "urgent" : ""}`} role="status">
      <div className="ni-card-h">
        <div><b>Bạn có {list.length} việc cần chú ý</b><span>{summary}.</span></div>
        {perm === "default" && <button className="btn btn-outline btn-small" onClick={askPermission}>Bật thông báo trên máy</button>}
        <button className="btn btn-primary btn-small" onClick={() => setOpen(o => !o)}>{open ? "Thu gọn" : "Xem và xử lý các việc này"}</button>
      </div>
      {open && list.map(x => {
        const d = daysUntil(x.task.dueDate);
        return (
          <div key={x.nudge.id} className="ni-item">
            <div className="ni-text">
              <b>{x.task.title}</b>
              <small>{x.nudge.byName || "Nhóm trưởng"} nhắc{x.count > 1 ? ` (lần ${x.count})` : ""} · {x.project.name} · {d < 0 ? `quá hạn ${-d} ngày` : d === 0 ? "hạn hôm nay" : `còn ${d} ngày`} · trả lời trước {new Date(replyState(x.task).replyBy || x.nudge.at).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}</small>
              {x.nudge.msg && (expanded === x.nudge.id ? <p className="ni-msg">{x.nudge.msg}</p> : <button className="link-btn ni-more" onClick={() => setExpanded(x.nudge.id)}>Xem lời nhắn</button>)}
            </div>
            <div className="ni-actions">
              {REPLY_OPTIONS.map(o => <button key={o.id} title={o.hint} className={`btn btn-small ${o.id === "working" ? "btn-primary" : "btn-outline"}`} onClick={() => openModal("taskDetail", { projectId: x.project.id, taskId: x.task.id, ...(o.id === "working" ? { checkin: true } : o.id === "blocked" && (x.task.dependsOn || []).length ? {} : { stuck: true }) })}>{o.label}</button>)}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------- Trung tâm điều phối hằng ngày: luôn có việc cụ thể để làm, kể cả khi nhóm đang kịp ----------
export function TodayBoard({ project }) {
  const { tasksByProject, forecasts, user, openModal, notify, actions } = useApp();
  const tasks = tasksByProject[project.id] || [];
  const f = forecasts[project.id];
  const today = todayStr();
  const isLeader = roleOf(project, user.id) === "leader";
  const open = tasks.filter(t => !isDone(t) && f.tasks[t.id]);
  const owner = t => memberName(project, t.assigneeId);

  // Hôm nay ai làm việc gì (theo lịch ONTA xếp: mỗi người làm lần lượt, ~2 giờ/ngày)
  const todayWork = open
    .filter(t => t.status !== "submitted" && f.tasks[t.id].duration > 0 && f.tasks[t.id].start <= today && f.tasks[t.id].finish >= today)
    .sort((a, b) => owner(a).localeCompare(owner(b)));
  // Sắp đến hạn mà chưa nộp kết quả
  const dueNoResult = open
    .filter(t => t.status !== "submitted" && !(t.handoffs || []).length && daysUntil(t.dueDate) <= 3)
    .sort((a, b) => (a.dueDate || "").localeCompare(b.dueDate || ""));
  // Lâu không cập nhật
  const quiet = open
    .filter(t => t.status !== "submitted" && t.assigneeId && t.assigneeId !== "all" && f.tasks[t.id].silentDays >= 2)
    .sort((a, b) => f.tasks[b.id].silentDays - f.tasks[a.id].silentDays);
  const done = tasks.filter(isDone).length;
  // Gửi thông báo trong ONTA cho mọi việc trễ / sắp hạn chưa nộp / im lặng – bỏ qua việc đang có lời nhắc chưa phản hồi
  const toNudge = [...new Map([...dueNoResult, ...quiet].map(t => [t.id, t])).values()]
    .filter(t => t.assigneeId && t.assigneeId !== "all" && !pendingNudge(t));
  const nudgeAll = async () => {
    const names = [...new Set(toNudge.map(owner))].join(", ");
    if (!window.confirm(`Gửi thông báo nhắc trong ONTA tới: ${names}?\n\n${toNudge.map(t => `• ${t.title} (${owner(t)})`).join("\n")}`)) return;
    try {
      for (const t of toNudge) {
        const level = nextNudgeLevel(t);
        await actions.recordNudge(project, t, level, { msg: nudgeMessage(level, project, t, { fmtDate: formatDate, link: window.location.origin }), channel: "app" });
      }
      notify(`Đã gửi thông báo tới ${names}.`, "success");
    } catch { /* toast */ }
  };

  const sendDigest = async () => {
    const v = verdict(f);
    const lines = [
      `📊 [${project.name}] Bản tin tiến độ ${formatShort(today)}`,
      `⏱ Về đích dự kiến: ${f.finish ? niceDate(f.finish) : "—"} (deadline ${formatShort(project.deadline)}) – ${v.text}`,
      `✅ Đã xong: ${done}/${tasks.length} việc`,
      "",
      "📌 Hôm nay:",
      ...(todayWork.length ? todayWork.map(t => `- ${owner(t)}: ${t.title} (≈${Math.min(DAILY_HOURS, Math.ceil(f.tasks[t.id].remaining))} giờ)`) : ["- Không có việc nào xếp cho hôm nay"]),
      ...(dueNoResult.length ? ["", "⚠️ Sắp hạn mà chưa nộp kết quả:", ...dueNoResult.map(t => `- ${t.title} (${owner(t)}) – hạn ${formatShort(t.dueDate)}`)] : []),
      ...(quiet.length ? ["", "🔕 Chưa cập nhật: " + [...new Set(quiet.map(t => `${owner(t)} (${f.tasks[t.id].silentDays} ngày)`))].join(", ")] : []),
      "",
      `👉 Mở ONTA bấm "Cập nhật nhanh" (10 giây): ${window.location.origin}`
    ];
    const ok = await copyText(lines.join("\n"));
    notify(ok ? "Đã sao chép bản tin – dán vào nhóm Zalo." : "Không sao chép được.", ok ? "success" : "error");
  };

  const openTask = t => openModal("taskDetail", { projectId: project.id, taskId: t.id, checkin: isAssignedTo(t, user.id) && t.status === "doing" });
  const Row = ({ t, right, tone }) => (
    <button className={`tb-row ${tone || ""}`} onClick={() => openTask(t)}>
      <Avatar name={owner(t)} id={t.assigneeId} size={26} />
      <span className="tb-text"><b>{t.title}</b><small>{owner(t)}{t.assigneeId === user.id ? " (bạn)" : ""}</small></span>
      <span className="tb-right">{right}</span>
    </button>
  );

  return (
    <div className="today-board">
      <div className="tb-head">
        <div><b>Hôm nay nhóm cần làm gì?</b><span>ONTA tự xếp lịch từ số giờ còn lại của từng việc – bấm vào việc để cập nhật hoặc nhắc.</span></div>
        {isLeader && (
          <div className="tb-actions">
            {toNudge.length > 0 && <button className="btn btn-outline" onClick={nudgeAll}>Nhắc tất cả ({toNudge.length})</button>}
            <button className="btn btn-primary" onClick={sendDigest}>📋 Gửi bản tin vào Zalo</button>
          </div>
        )}
      </div>
      <div className="tb-cols">
        <div className="tb-col">
          <div className="tb-col-head"><i className="tb-dot blue" />Việc của hôm nay <em>{todayWork.length}</em></div>
          {todayWork.length ? todayWork.map(t => <Row key={t.id} t={t} right={`≈${Math.min(DAILY_HOURS, Math.ceil(f.tasks[t.id].remaining))} giờ`} />)
            : <div className="tb-empty">Không có việc nào xếp cho hôm nay.</div>}
        </div>
        <div className="tb-col">
          <div className="tb-col-head"><i className="tb-dot red" />Sắp hạn, chưa nộp <em>{dueNoResult.length}</em></div>
          {dueNoResult.length ? dueNoResult.map(t => { const n = daysUntil(t.dueDate); return <Row key={t.id} t={t} tone={n < 0 ? "bad" : n <= 1 ? "warn" : ""} right={n < 0 ? `quá ${-n} ngày` : n === 0 ? "hôm nay" : `còn ${n} ngày`} />; })
            : <div className="tb-empty">3 ngày tới không có việc nào sắp hạn mà chưa nộp.</div>}
        </div>
        <div className="tb-col">
          <div className="tb-col-head"><i className="tb-dot amber" />Chưa cập nhật <em>{quiet.length}</em></div>
          {quiet.length ? quiet.map(t => (
            <div key={t.id} className="tb-row-wrap">
              <Row t={t} tone={f.tasks[t.id].silentDays >= SILENT_DAYS ? "warn" : ""} right={`${f.tasks[t.id].silentDays} ngày`} />
            </div>
          )) : <div className="tb-empty">Mọi người đều cập nhật trong 2 ngày qua.</div>}
        </div>
      </div>
      <details className="tb-how">
        <summary>ONTA tính dự báo thế nào?</summary>
        <p>Mỗi việc còn lại = <b>số giờ ước tính × (1 − % đã làm)</b>. Mỗi người làm khoảng <b>{DAILY_HOURS} giờ/ngày</b>, lần lượt từng việc; việc phải chờ thì bắt đầu sau khi việc trước xong. Từ đó ra ngày xong của từng việc và cả nhóm. Dự báo tự cập nhật mỗi khi có người <b>bấm “Cập nhật nhanh”, nộp kết quả hoặc đổi phân công</b> – nhập số giờ khi giao việc càng sát thì dự báo càng đúng.</p>
      </details>
    </div>
  );
}

export function RescueRoom({ project }) {
  const { forecasts, tasksByProject, user, openModal } = useApp();
  const f = forecasts[project.id];
  const tasks = tasksByProject[project.id] || [];
  const role = roleOf(project, user.id);
  const isLeader = role === "leader";
  // Ngày về đích đổi sau khi thao tác trên trang: báo kết quả ngay tại đây
  const lastFinish = useRef(f?.finish);
  const [change, setChange] = useState(null);
  useEffect(() => {
    if (lastFinish.current && f?.finish && f.finish !== lastFinish.current) setChange({ from: lastFinish.current, to: f.finish });
    lastFinish.current = f?.finish;
  }, [f?.finish]);
  if (!f) return null;
  if (!tasks.length) {
    return (
      <Empty action={isLeader && <button className="btn btn-primary btn-small" onClick={() => openModal("taskForm", { project })}>+ Giao việc đầu tiên</button>}>
        Nhóm chưa có việc nào. {isLeader ? "Giao việc kèm hạn và số giờ ước tính" : "Khi nhóm trưởng giao việc"} – ONTA sẽ bắt đầu dự báo ngày về đích ngay.
      </Empty>
    );
  }

  // Rescue 3.0 – Phòng cứu tập trung: Chẩn đoán → Cứu việc → Xác minh
  return (
    <div className="rescue-room">
      <RescueCenter project={project} forecast={f}
        header={<>
          <ForecastStrip project={project} forecast={f} />
          {change && <div className="rr-result" role="status">Kết quả sau khi xử lý: về đích dự kiến <b>{formatShort(change.from)} → {formatShort(change.to)}</b>{f.onTrack ? ", nhóm đã kịp hạn." : "."}</div>}
        </>}
        diagExtra={<>
          {!isLeader && <MyImpact project={project} />}
          {isLeader && (
            <details className="room-more">
              <summary><b>Phân tích thêm</b><span>Chỗ đang kẹt và ai đang quá tải</span></summary>
              <Bottlenecks project={project} f={f} tasks={tasks} isLeader />
              {f.members.length > 0 && <WorkloadHeatmap project={project} forecast={f} />}
            </details>
          )}
        </>}
        rescueExtra={<>
          {isLeader && <h3 className="rc-h3">Cứu cả nhóm</h3>}
          {isLeader && <FasterRoute project={project} />}
          {isLeader && <LatePlan project={project} />}
          {isLeader && <DeferredList project={project} />}
          <TodayBoard project={project} />
        </>} />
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
      <small className="field-hint">Chia việc thành bước nhỏ giúp ONTA đo tiến độ chính xác hơn.</small>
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
