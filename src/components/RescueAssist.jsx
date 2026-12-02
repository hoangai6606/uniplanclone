// Rescue 3.0 – Giai đoạn 4 (giao diện).
// PLUS · Rescue Assist (trong hồ sơ của người đang kẹt) · PRO · Rescue Mission (nhóm trưởng cứu nhiều việc cùng lúc).
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar } from "./ui.jsx";
import { memberName, workers } from "../lib/task.js";
import { todayStr, formatDate, formatDateTime } from "../lib/date.js";
import { canUse } from "../lib/plans.js";
import { navigate } from "../lib/router.js";
import { useGroupPlan } from "../spaces/shared.jsx";
import { rescueAssist, missionCandidates, proposeMission, missionProgress, missionCode, ACTIONS } from "../lib/rescueAssist.js";
import { projectSignals } from "../lib/evidence.js";

const dayLabel = (d, today) => (d === today ? "Hôm nay" : formatDate(d));

/** PLUS – Rescue Assist: 5 việc cụ thể giúp người đang kẹt tạo được đầu ra có thể duyệt. */
export function RescueAssistBox({ project, task, canSave }) {
  const { backend, actions, closeModal } = useApp();
  const plan = useGroupPlan("project", project.id);
  const plus = canUse("work_desk", plan);
  const pro = canUse("group_delivery", plan);
  const [draft, setDraft] = useState(null);
  const [reqs, setReqs] = useState([]);
  const [open, setOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => (plus && backend.watchDraft ? backend.watchDraft(project.id, task.id, setDraft, () => setDraft(null)) : undefined), [plus, backend, project.id, task.id]);
  useEffect(() => (pro && backend.watchRequirements ? backend.watchRequirements(project.id, setReqs, () => setReqs([])) : undefined), [pro, backend, project.id]);
  const today = todayStr();
  const a = useMemo(() => (plus ? rescueAssist({ task, draft, docTitle: project.doc?.title || project.name, requirements: reqs, today }) : null), [plus, task, draft, project.doc?.title, project.name, reqs, today]);

  if (!plus) {
    return (
      <div className="ra ra-lock">
        <b>Rescue Assist · gói Plus</b>
        <p>Giúp bạn làm tiếp phần đang kẹt ngay trong hồ sơ này:</p>
        <ol><li>Dàn ý của phần – ý nào đã có trong bản nháp, ý nào còn thiếu</li><li>Kế hoạch làm tiếp có ngày cụ thể tới trước hạn</li><li>Nguồn đã lưu và ý nào chưa có nguồn</li><li>Tự kiểm tra 6 tiêu chí trước khi nộp</li><li>Lưu kế hoạch vào hồ sơ để nhóm trưởng theo dõi</li></ol>
        <button className="btn btn-soft btn-small" onClick={() => navigate(`/thanh-toan?tier=plus&group=${project.id}`)}>Nâng cấp Plus cho nhóm</button>
      </div>
    );
  }
  const save = async () => { setBusy(true); try { await actions.rescue(project, task, "assist", a); } catch { /* toast */ } finally { setBusy(false); } };
  const deskLink = project.doc ? `/bai-nhom/${project.id}` : `/viec/${project.id}/${task.id}`;
  return (
    <div className="ra">
      <button className="ra-h" onClick={() => setOpen(o => !o)}><b>Rescue Assist</b><span>Plus · chạy bằng quy tắc trên dữ liệu nhóm</span><i>{open ? "−" : "+"}</i></button>
      {open && (
        <>
          <div className="ra-sec">
            <h5>1. Phần được giao: đã có {a.covered.length}/{a.points.length} ý</h5>
            <ul className="ra-pts">{a.points.map(p => <li key={p} className={a.covered.includes(p) ? "ok" : ""}>{a.covered.includes(p) ? "✓" : "○"} {p}</li>)}</ul>
          </div>
          <div className="ra-sec">
            <h5>2. Kế hoạch làm tiếp{a.daysLeft != null ? ` (còn ${Math.max(0, a.daysLeft)} ngày)` : ""}</h5>
            <ol className="ra-plan">{a.plan.map((s, i) => <li key={i}><time>{dayLabel(s.date, today)}</time><span>{s.text}</span></li>)}</ol>
          </div>
          <div className="ra-sec">
            <h5>3. Nguồn: {a.sources} nguồn đã lưu</h5>
            <p className="ra-mute">{a.uncited.length ? `Ý chưa có nguồn phù hợp: ${a.uncited.slice(0, 3).join("; ")}` : a.sources ? "Các ý còn thiếu đều đã có nguồn liên quan." : "Chưa lưu nguồn nào cho phần này."}</p>
          </div>
          <div className="ra-sec">
            <h5>4. Tự kiểm tra trước khi nộp: {a.check.score}/{a.check.total}</h5>
            <ul className="ra-chk">{a.check.items.map(x => <li key={x.label} className={x.ok ? "ok" : "no"}><b>{x.ok ? "✓" : "!"} {x.label}</b><small>{x.tip}</small></li>)}</ul>
          </div>
          <div className="ra-act">
            <button className="btn btn-primary btn-small" onClick={() => { closeModal?.(); navigate(deskLink); }}>Mở phần bài để làm tiếp</button>
            {canSave && <button className="btn btn-soft btn-small" disabled={busy} onClick={save}>5. Lưu kế hoạch vào hồ sơ</button>}
          </div>
          <p className="ra-mute">Rescue Assist không viết bài thay bạn và kế hoạch này không phải minh chứng. Hồ sơ chỉ “Cứu thành công” khi bài nộp được duyệt đạt.</p>
        </>
      )}
    </div>
  );
}

/** Kế hoạch Rescue Assist đã lưu trong hồ sơ (nhóm trưởng xem). */
export function SavedAssist({ project, assist }) {
  if (!assist) return null;
  return (
    <div className="ra ra-saved">
      <b>Kế hoạch làm tiếp (Rescue Assist)</b><small> · {memberName(project, assist.by)} lưu {formatDateTime(assist.at)} · đã có {assist.covered}/{assist.total} ý · tự kiểm tra {assist.check}</small>
      <ol className="ra-plan">{assist.plan.map((s, i) => <li key={i}><time>{formatDate(s.date)}</time><span>{s.text}</span></li>)}</ol>
      <p className="ra-mute">Kế hoạch không phải minh chứng – kết quả vẫn cần nộp và được duyệt.</p>
    </div>
  );
}

/** PRO – Rescue Mission: gom việc nguy cơ → phương án từng việc → nhóm trưởng duyệt → gửi → theo dõi tới khi xong. */
export function RescueMissionCard({ project, tasks, drafts }) {
  const { user, actions, openModal } = useApp();
  const plan = useGroupPlan("project", project.id);
  const pro = canUse("group_delivery", plan);
  const today = todayStr();
  const people = workers(project);
  const mission = project.mission?.state === "active" ? project.mission : null;
  const signals = useMemo(() => projectSignals(project, tasks, drafts, today), [project, tasks, drafts, today]);
  const cands = useMemo(() => missionCandidates(tasks, signals), [tasks, signals]);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);

  if (!pro) {
    return (
      <section className="rc-sec rmx rm-lock">
        <h3>Rescue Mission · gói Pro</h3>
        <p>Cứu nhiều việc cùng lúc khi bài nộp chung đang nguy cơ: ONTA gom các việc nguy cơ cao và việc đang chặn việc khác, đề xuất phương án cho từng việc (giữ người + hỗ trợ / bàn giao / tạm gác / duyệt ngay), nhóm trưởng duyệt một lần, ONTA gửi yêu cầu tới từng người và theo dõi tới khi từng việc được duyệt đạt.</p>
        {cands.length > 0 && <p className="ra-mute">Nhóm bạn đang có {cands.length} việc phù hợp đưa vào mission. Gói Free vẫn xử lý từng việc một trong danh sách hồ sơ bên dưới.</p>}
        <button className="btn btn-soft btn-small" onClick={() => navigate(`/thanh-toan?tier=pro&group=${project.id}`)}>Nâng cấp Pro cho nhóm</button>
      </section>
    );
  }

  if (mission) {
    const prog = missionProgress(mission, tasks);
    const end = async state => { await actions.updateProject(project, { mission: { ...mission, state, endedAt: new Date().toISOString() } }, state === "done" ? `kết thúc Rescue Mission #${mission.code}` : `huỷ Rescue Mission #${mission.code}`, state === "done" ? "Mission hoàn tất" : "Đã huỷ mission"); };
    return (
      <section className="rc-sec rmx">
        <div className="rm-h"><h3>Rescue Mission #{mission.code}</h3><span className="rm-prog">{prog.done}/{prog.total} việc đã xong</span></div>
        <div className="rm-bar"><i style={{ width: `${prog.total ? (prog.done / prog.total) * 100 : 0}%` }} /></div>
        {prog.items.map(i => (
          <button key={i.tid} className={`rm-item st-${i.st.key}`} onClick={() => openModal("taskDetail", { projectId: project.id, taskId: i.tid })}>
            <span className="rm-t"><b>{i.title}</b><small>{ACTIONS[i.action]}{i.to ? ` · ${memberName(project, i.to)}` : ""}</small></span>
            <em>{i.st.label}</em>
          </button>
        ))}
        <div className="ra-act">
          {prog.finished ? <button className="btn btn-primary btn-small" onClick={() => end("done")}>Kết thúc mission</button> : <span className="ra-mute">Mission kết thúc khi mọi việc được duyệt đạt, tạm gác hoặc đóng có lý do.</span>}
          {!prog.finished && <button className="btn btn-ghost btn-small" onClick={() => { if (window.confirm("Huỷ mission? Các yêu cầu đã gửi vẫn giữ nguyên.")) end("cancelled"); }}>Huỷ mission</button>}
        </div>
      </section>
    );
  }

  const start = () => setDraft(proposeMission(cands, tasks, people, today));
  const setItem = (k, patch) => setDraft(d => d.map((x, i) => (i === k ? { ...x, ...patch } : x)));
  const approve = async () => {
    setBusy(true);
    const no = (project.missionCount || 0) + 1;
    const code = missionCode(no);
    try {
      for (const it of draft) {
        const t = tasks.find(x => x.id === it.tid);
        if (!t) continue;
        const note = `Rescue Mission #${code}: ${it.reason}`;
        if (it.action === "handover" && it.to && !t.rescue?.proposal && t.rescue?.state !== "verify_wait") await actions.rescue(project, t, "propose", it.to, note);
        else if (it.action === "support") await actions.rescue(project, t, "support", it.to ? `${note} · phân công ${memberName(project, it.to)} hỗ trợ` : note, it.to || "");
        else if (it.action === "defer") await actions.updateTask(project, t, { deferred: true, deferredAt: new Date().toISOString(), deferredBy: user.id }, null, null);
      }
      await actions.updateProject(project, { missionCount: no, mission: { code, no, state: "active", by: user.id, createdAt: new Date().toISOString(), items: draft.map(({ tid, title, action, to, reason }) => ({ tid, title, action, to: to || "", reason })) } }, `bắt đầu Rescue Mission #${code} (${draft.length} việc)`, `Đã gửi phương án Mission #${code}`);
      setDraft(null);
    } catch { /* toast đã hiện */ } finally { setBusy(false); }
  };

  return (
    <section className="rc-sec rmx">
      <div className="rm-h"><h3>Rescue Mission</h3><span className="hv-ways-pro">PRO</span></div>
      {!draft ? (
        cands.length ? (
          <>
            <p className="ra-mute">{cands.length} việc đang ảnh hưởng tới bài nộp chung:</p>
            <ul className="rm-cands">{cands.map(c => <li key={c.task.id}><b>{c.task.title}</b> · {memberName(project, c.task.assigneeId)} <small>({c.why.join(", ")})</small></li>)}</ul>
            <button className="btn btn-primary btn-small" onClick={start}>Lập phương án cứu {cands.length} việc</button>
          </>
        ) : <p className="ev-ok">Chưa có việc nào cần đưa vào mission.</p>
      ) : (
        <>
          <p className="ra-mute">Mỗi việc một phương án – bạn sửa được trước khi duyệt. Bàn giao chỉ có hiệu lực khi người nhận đồng ý.</p>
          {draft.map((it, k) => (
            <div key={it.tid} className="rm-row">
              <div className="rm-row-h"><b>{it.title}</b><small>{memberName(project, it.owner)}{it.why.length ? ` · ${it.why.join(", ")}` : ""}</small></div>
              <div className="rm-row-c">
                <select value={it.action} onChange={e => setItem(k, { action: e.target.value })} aria-label={`Phương án cho ${it.title}`}>{Object.entries(ACTIONS).map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select>
                {(it.action === "handover" || it.action === "support") && (
                  <select value={it.to || ""} onChange={e => setItem(k, { to: e.target.value })} aria-label="Người nhận / hỗ trợ">
                    <option value="">{it.action === "handover" ? "– Chọn người nhận –" : "Nhóm trưởng tự hỗ trợ"}</option>
                    {people.filter(p => p.id !== it.owner).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                )}
              </div>
              <p className="rm-why">Lý do: {it.reason}</p>
            </div>
          ))}
          <div className="ra-act">
            <button className="btn btn-primary btn-small" disabled={busy || draft.some(i => i.action === "handover" && !i.to)} onClick={approve}>Duyệt phương án & gửi</button>
            <button className="btn btn-ghost btn-small" onClick={() => setDraft(null)}>Huỷ</button>
          </div>
        </>
      )}
    </section>
  );
}
