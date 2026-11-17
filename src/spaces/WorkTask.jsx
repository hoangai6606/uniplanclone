// ONTA Work V3 – Chi tiết công việc (đặc tả VI: trang quan trọng nhất).
// 8 phần: thông tin chính · yêu cầu đầu ra · checklist & tài liệu · bình luận & lịch sử · trạng thái · vướng mắc · bàn giao · phản hồi & phê duyệt.
// Task / Deliverable / Approval là 3 bản ghi riêng (lib/workTask.js); quyền do firestore.rules kiểm tra.
import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Sheet, Face, shortDate, todayISO } from "./shared.jsx";
import { Comments, PREFIX, SMAP } from "./WorkTools.jsx";
import {
  MODES, modeOf, dimensionsOf, submitPlan, decidePlan, approverIdOf, dueChange,
  BLOCKER_LABEL, APPROVAL_LABEL, DEADLINE_LABEL, DECISIONS
} from "../lib/workTask.js";
import { uid } from "../lib/utils.js";
import { stepOf, stepStates, stepVersions, submitStep, decideStep } from "../lib/workflow.js";

const STEP_TONE = { done: "ok", current: "cur", review: "violet", changes: "warn", todo: "mute" };
const DEC = { approved: "Duyệt", changes: "Yêu cầu sửa", rejected: "Từ chối" };

/** Việc theo quy trình: thanh bước, nộp kết quả bước, duyệt nhiều cấp, lịch sử theo bước. */
function FlowPanel({ w, it, notify }) {
  const me = w.user.id;
  const step = stepOf(it);
  const states = stepStates(it);
  const vs = step ? stepVersions(w.items, it.id, step.id) : [];
  const last = vs[vs.length - 1];
  const [sub, setSub] = useState({ note: "", link: "" });
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const name = id => w.members.find(m => m.id === id)?.name || "Chưa chọn";
  const act = fn => async () => { setBusy(true); try { await fn(); } catch (e) { notify(e?.message || "Không thực hiện được.", "error"); } finally { setBusy(false); } };
  const submit = act(async () => {
    const { deliverable, patch } = submitStep(it, w.items, { by: me, ...sub });
    if (deliverable) await w.add(deliverable);
    await w.update(it.id, { ...patch, updatedAt: new Date().toISOString() }, deliverable && patch.status === "review" ? `Đã nộp bước “${step.name}” – chờ ${name(patch.approverId)} duyệt` : patch.status === "done" ? "Đã hoàn thành quy trình" : `Xong bước “${step.name}” – chuyển sang ${name(patch.assigneeId)}`);
    await logEvent(w, it.id, deliverable ? `nộp kết quả bước “${step.name}” (V${deliverable.v})` : `hoàn thành bước “${step.name}”`);
    setSub({ note: "", link: "" });
  });
  const decide = decision => act(async () => {
    const { approval, patch } = decideStep(it, last, { decision, comment, by: me });
    await w.add(approval);
    await w.update(it.id, { ...patch, updatedAt: new Date().toISOString() }, `${DEC[decision]} – cấp ${(it.level || 0) + 1}/${step.approvers.length}`);
    await logEvent(w, it.id, `${DEC[decision].toLowerCase()} bước “${step.name}” V${last.v} (cấp ${(it.level || 0) + 1}/${step.approvers.length})${comment.trim() ? `: “${comment.trim()}”` : ""}`);
    setComment("");
  });
  if (!step) return null;
  const mine = it.assigneeId === me && it.status !== "done" && it.status !== "review";
  const myLevel = it.status === "review" && it.approverId === me;
  return (
    <section className="wt-sec wt-flow"><h3>Quy trình: {it.flow.name} <em>phiên bản {it.flow.version}</em></h3>
      <ol className="wt-steps">{states.map((s, i) => (
        <li key={s.id} className={STEP_TONE[s.state]}><i>{s.state === "done" ? "✓" : i + 1}</i><span><b>{s.name}</b><small>{name(s.ownerId)}{s.approvers.length ? ` · duyệt: ${s.approvers.map(name).join(" → ")}` : ""}</small></span></li>
      ))}</ol>
      {it.status !== "done" && <p className="wt-now">Bước hiện tại: <b>{step.name}</b> · phụ trách: <b>{name(it.assigneeId)}</b>{it.status === "review" ? <> · đang chờ <b>{name(it.approverId)}</b> duyệt cấp {(it.level || 0) + 1}/{step.approvers.length}</> : it.status === "changes" ? " · cần sửa theo nhận xét" : ""}</p>}
      {mine && (step.output ? (
        <div className="wt-submit">
          <b>Nộp kết quả bước “{step.name}”{vs.length ? ` – V${vs.length + 1}` : ""}</b>
          <textarea rows={3} value={sub.note} onChange={e => setSub({ ...sub, note: e.target.value })} placeholder="Đã làm gì, chỉnh gì so với bản trước" />
          <input value={sub.link} onChange={e => setSub({ ...sub, link: e.target.value })} placeholder="Đường dẫn kết quả (Drive, Figma, …)" />
          <div className="wt-row-end"><button className="w-btn primary" onClick={submit} disabled={busy}>{step.approvers.length ? "Gửi duyệt" : "Nộp & chuyển bước"}</button></div>
        </div>
      ) : <div className="wt-actions"><button className="w-btn primary" onClick={submit} disabled={busy}>Hoàn thành bước “{step.name}”</button></div>)}
      {myLevel && last && (
        <div className="wt-approve" id="wt-approve"><b>Duyệt cấp {(it.level || 0) + 1}/{step.approvers.length} – bước “{step.name}”, bản V{last.v}</b>
          <p className="wt-pre">{last.note}</p>{last.link && <a href={last.link} target="_blank" rel="noopener noreferrer">{last.link}</a>}
          <textarea rows={2} value={comment} onChange={e => setComment(e.target.value)} placeholder="Nhận xét – bắt buộc khi yêu cầu sửa hoặc từ chối" />
          <div className="wt-row-end"><button className="w-btn ghost wt-bad" onClick={decide("rejected")} disabled={busy}>Từ chối</button><button className="w-btn ghost" onClick={decide("changes")} disabled={busy}>Yêu cầu sửa</button><button className="w-btn primary" onClick={decide("approved")} disabled={busy}>Duyệt{(it.level || 0) + 1 < step.approvers.length ? ` – chuyển cấp ${(it.level || 0) + 2}` : ""}</button></div>
        </div>
      )}
      {it.flow.steps.map(s => {
        const list = stepVersions(w.items, it.id, s.id);
        return list.length ? (
          <div key={s.id} className="wt-stephist"><small>Bước “{s.name}”</small>
            {[...list].reverse().map(v => (
              <div key={v.id} className={`wt-ver ${v.decisions.some(d => d.decision !== "approved") ? "warn" : v.decisions.length === s.approvers.length && s.approvers.length ? "ok" : v.decisions.length ? "wait" : s.approvers.length ? "wait" : "ok"}`}>
                <div className="wt-ver-h"><b>Bản V{v.v}</b><span className="wt-badge">{v.decisions.length ? v.decisions.map(d => `Cấp ${d.level + 1}: ${DEC[d.decision]}`).join(" · ") : s.approvers.length ? "Chờ duyệt" : "Đã nộp"}</span></div>
                <small>{name(v.by)} · {fmt(v.at)}</small>
                {v.note && <p className="wt-pre">{v.note}</p>}
                {v.link && <a href={v.link} target="_blank" rel="noopener noreferrer">{v.link}</a>}
                {v.decisions.filter(d => d.comment).map(d => <div key={d.id} className="wt-review"><small>Cấp {d.level + 1} – {name(d.by)} · {fmt(d.at)}</small><p>{d.comment}</p></div>)}
              </div>
            ))}
          </div>
        ) : null;
      })}
    </section>
  );
}

const fmt = s => (s ? new Date(s).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }) : "");
const TONE = {
  blocker: { normal: "ok", blocked: "bad", handling: "warn" },
  approval: { none: "mute", pending: "violet", approved: "ok", changes: "warn", rejected: "bad" },
  deadline: { none: "mute", ok: "ok", risk: "warn", late: "bad", late_done: "warn" }
};

/** Ghi nhật ký hoạt động quan trọng (bản ghi riêng, không sửa / xoá được). */
export const logEvent = (w, issueId, text) => w.add({ kind: "event", issueId, at: new Date().toISOString(), text }).catch(() => {});

export function TaskDetail({ w, issue, onClose, onEdit }) {
  const { notify } = useApp();
  const it = w.items.find(i => i.id === issue.id) || issue;
  const today = todayISO();
  const dim = useMemo(() => dimensionsOf(it, w.items, today), [it, w.items, today]);
  const approverId = approverIdOf(it, w.ws.ownerId);
  const me = w.user.id;
  const isAssignee = it.assigneeId === me;
  const isApprover = approverId === me;
  const mode = modeOf(it);
  const name = id => w.members.find(m => m.id === id)?.name || "Chưa giao";
  const proj = w.items.find(p => p.id === it.projectId);
  const events = w.items.filter(x => x.kind === "event" && x.issueId === it.id).sort((a, b) => (a.at < b.at ? 1 : -1));
  const [busy, setBusy] = useState(false);
  const [sub, setSub] = useState({ note: "", link: "" });
  const [showSub, setShowSub] = useState(false);
  const [comment, setComment] = useState("");
  const [newCheck, setNewCheck] = useState("");
  const [newLink, setNewLink] = useState({ title: "", url: "" });
  const [blockText, setBlockText] = useState(it.blockedReason || "");

  const act = fn => async () => {
    setBusy(true);
    try { await fn(); } catch (e) { notify(e?.message || "Không thực hiện được.", "error"); } finally { setBusy(false); }
  };
  const save = (patch, msg) => w.update(it.id, { ...patch, updatedAt: new Date().toISOString() }, msg);

  const submit = act(async () => {
    const { deliverable, patch } = submitPlan(it, w.items, { by: me, ...sub });
    await w.add(deliverable);
    await save(patch, `Đã nộp bản bàn giao V${deliverable.v} – chờ ${name(approverId)} duyệt`);
    await logEvent(w, it.id, `nộp bản bàn giao V${deliverable.v}`);
    setSub({ note: "", link: "" }); setShowSub(false);
  });
  const decide = decision => act(async () => {
    const { approval, patch } = decidePlan(it, dim.last, { decision, comment, by: me, approverId });
    await w.add(approval);
    await save(patch, `${DECISIONS[decision].label} V${dim.last.v}`);
    await logEvent(w, it.id, `${DECISIONS[decision].label.toLowerCase()} bản V${dim.last.v}${comment.trim() ? `: “${comment.trim()}”` : ""}`);
    setComment("");
  });
  const setStatus = status => act(async () => {
    const now = new Date().toISOString();
    const patch = { status, ...(status === "doing" && !it.startedAt ? { startedAt: now } : {}), ...(status === "done" ? { doneAt: today } : {}) };
    await save(patch, status === "done" ? "Đã hoàn thành" : `Chuyển sang “${SMAP[status]?.label || status}”`);
    await logEvent(w, it.id, `chuyển trạng thái → ${SMAP[status]?.label || status}`);
  });
  const toggleCheck = idx => act(() => save({ checklist: (it.checklist || []).map((c, i) => (i === idx ? { ...c, done: !c.done } : c)) }));
  const addCheck = act(async () => { if (!newCheck.trim()) return; await save({ checklist: [...(it.checklist || []), { id: uid("c"), text: newCheck.trim(), done: false }] }); setNewCheck(""); });
  const addLink = act(async () => {
    const url = newLink.url.trim();
    if (!/^https?:\/\//i.test(url)) throw new Error("Đường dẫn cần bắt đầu bằng http:// hoặc https://");
    await save({ links: [...(it.links || []), { title: newLink.title.trim() || url, url }] }); setNewLink({ title: "", url: "" });
  });
  const block = on => act(async () => {
    const now = new Date().toISOString();
    if (on && !blockText.trim()) throw new Error("Ghi nguyên nhân bị chặn để người liên quan biết cần làm gì.");
    const blockLog = on ? (it.blocked ? it.blockLog || [] : [...(it.blockLog || []), { from: now, reason: blockText.trim() }]) : (it.blockLog || []).map((b, k, arr) => (k === arr.length - 1 && !b.to ? { ...b, to: now } : b));
    await save(on ? { blocked: true, blockedReason: blockText.trim(), blockedAt: it.blocked ? it.blockedAt : now, blockLog } : { blocked: false, blockHandlerId: "", unblockedAt: now, blockLog }, on ? "Đã báo vướng mắc" : "Đã gỡ vướng mắc");
    await logEvent(w, it.id, on ? `báo vướng mắc: “${blockText.trim()}”` : "gỡ vướng mắc");
  });
  const setHandler = id => act(async () => { await save({ blockHandlerId: id }, id ? `${name(id)} nhận xử lý trở ngại` : "Đã bỏ người xử lý"); if (id) await logEvent(w, it.id, `giao ${name(id)} xử lý trở ngại`); });
  const changeDue = act(async () => {
    const to = window.prompt("Hạn mới (YYYY-MM-DD):", it.due || today);
    if (to === null) return;
    if (to && !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new Error("Hạn cần dạng YYYY-MM-DD, ví dụ 2026-12-20.");
    const reason = window.prompt("Lý do đổi hạn (lưu vào lịch sử):", "") || "";
    const patch = dueChange(it, to, { by: me, reason });
    if (!patch.due && patch.due !== "") return;
    await save(patch, "Đã đổi hạn");
    await logEvent(w, it.id, `đổi hạn ${it.due ? shortDate(it.due) : "–"} → ${to ? shortDate(to) : "không hạn"}${reason ? ` (${reason})` : ""}`);
  });

  const pendingForMe = mode === "standard" && isApprover && dim.last && !dim.last.decision;
  const canSubmit = mode === "standard" && isAssignee && it.status !== "done" && !(dim.last && !dim.last.decision);

  return (
    <Sheet title={`${PREFIX}-${it.seq}`} onClose={onClose} className="w-theme wt-sheet">
      <div className="wt">
        {/* 1. Tên, người phụ trách, hạn */}
        <div className="wt-head">
          <span className={`wt-mode ${mode}`}>{MODES[mode].label}</span>
          <h2>{it.title}</h2>
          <div className="wt-meta">
            <span><small>Phụ trách</small><b>{it.assigneeId && <Face id={it.assigneeId} name={name(it.assigneeId)} size={20} />}{name(it.assigneeId)}</b></span>
            {mode !== "managed" ? <span><small>Người duyệt</small><b>{name(approverId)}</b></span> : <span><small>Bước</small><b>{(it.stepIdx || 0) + 1}/{it.flow?.steps?.length}</b></span>}
            <span><small>Hạn</small><b>{it.due ? shortDate(it.due) : "Không hạn"}{it.dueTime ? ` · ${it.dueTime}` : ""} <button className="wt-link" onClick={changeDue} disabled={busy}>Đổi hạn</button></b></span>
            {proj && <span><small>Dự án</small><b>{proj.name}</b></span>}
          </div>
        </div>

        {/* 5. Trạng thái – 4 chiều độc lập */}
        <div className="wt-dims">
          <span className={`wt-dim ${it.status === "done" ? "ok" : it.status === "changes" ? "warn" : it.status === "review" ? "violet" : "mute"}`}><small>Tiến độ</small>{dim.progress}</span>
          <span className={`wt-dim ${TONE.blocker[dim.blocker]}`}><small>Trở ngại</small>{BLOCKER_LABEL[dim.blocker]}</span>
          <span className={`wt-dim ${TONE.approval[dim.approval]}`}><small>Phê duyệt</small>{APPROVAL_LABEL[dim.approval]}</span>
          <span className={`wt-dim ${TONE.deadline[dim.deadline]}`}><small>Deadline</small>{DEADLINE_LABEL[dim.deadline]}</span>
        </div>

        {mode === "managed" && <FlowPanel w={w} it={it} notify={notify} />}

        {/* Hành động chính – không giấu trong menu */}
        <div className="wt-actions">
          {canSubmit && <button className="w-btn primary" onClick={() => setShowSub(s => !s)} disabled={busy}>Bàn giao kết quả{dim.versions.length ? ` (V${dim.versions.length + 1})` : ""}</button>}
          {mode === "quick" && it.status !== "done" && (isAssignee || isApprover) && <button className="w-btn primary" onClick={setStatus("done")} disabled={busy}>Đánh dấu hoàn thành</button>}
          {it.status !== "done" && isAssignee && ["backlog", "todo", "changes"].includes(it.status) && <button className="w-btn ghost" onClick={setStatus("doing")} disabled={busy}>Bắt đầu làm</button>}
          {mode === "quick" && it.status === "done" && (isAssignee || isApprover) && <button className="w-btn ghost" onClick={setStatus("doing")} disabled={busy}>Mở lại</button>}
          {pendingForMe && <a className="w-btn primary" href="#wt-approve" onClick={e => { e.preventDefault(); document.getElementById("wt-approve")?.scrollIntoView({ behavior: "smooth" }); }}>Duyệt bản V{dim.last.v}</a>}
          {mode === "standard" && !isAssignee && it.status !== "done" && !pendingForMe && <span className="wt-hint">{dim.last && !dim.last.decision ? `V${dim.last.v} đang chờ ${name(approverId)} duyệt.` : `Chờ ${name(it.assigneeId)} nộp bản bàn giao.`}</span>}
        </div>

        {showSub && canSubmit && (
          <div className="wt-submit">
            <b>Nộp bản bàn giao V{dim.versions.length + 1}</b>
            {(it.checklist || []).some(c => !c.done) && <p className="wt-warn">Checklist còn {(it.checklist || []).filter(c => !c.done).length} mục chưa xong – vẫn nộp được, người duyệt sẽ thấy.</p>}
            <textarea rows={3} value={sub.note} onChange={e => setSub({ ...sub, note: e.target.value })} placeholder="Ghi chú bàn giao – đã làm gì, chỉnh sửa gì so với bản trước" />
            <input value={sub.link} onChange={e => setSub({ ...sub, link: e.target.value })} placeholder="Đường dẫn kết quả (Google Drive, Figma, …)" />
            <div className="wt-row-end"><button className="w-btn ghost" onClick={() => setShowSub(false)}>Huỷ</button><button className="w-btn primary" onClick={submit} disabled={busy}>Gửi duyệt</button></div>
          </div>
        )}

        {/* 2. Yêu cầu đầu ra */}
        <section className="wt-sec"><h3>Yêu cầu đầu ra</h3>
          {it.expected ? <p className="wt-pre">{it.expected}</p> : <p className="wt-mute">{mode === "standard" ? "Chưa ghi yêu cầu đầu ra – bấm Sửa để thêm." : "Việc nhanh, không bắt buộc yêu cầu đầu ra."}</p>}
          {it.desc && <p className="wt-pre wt-mute">{it.desc}</p>}
        </section>

        {/* 3. Checklist và tài liệu */}
        <section className="wt-sec"><h3>Checklist <em>{(it.checklist || []).filter(c => c.done).length}/{(it.checklist || []).length}</em></h3>
          {(it.checklist || []).map((c, i) => <label key={c.id || i} className="wt-check"><input type="checkbox" checked={!!c.done} onChange={toggleCheck(i)} disabled={busy || it.status === "done"} /><span className={c.done ? "done" : ""}>{c.text}</span></label>)}
          {it.status !== "done" && <div className="wt-add"><input value={newCheck} onChange={e => setNewCheck(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addCheck(); } }} placeholder="Thêm mục checklist" /><button className="w-btn ghost" onClick={addCheck} disabled={busy || !newCheck.trim()}>Thêm</button></div>}
        </section>
        <section className="wt-sec"><h3>Tài liệu</h3>
          {(it.links || []).length ? <ul className="wt-links">{it.links.map((l, i) => <li key={i}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.title}</a></li>)}</ul> : <p className="wt-mute">Chưa có tài liệu.</p>}
          <div className="wt-add"><input value={newLink.title} onChange={e => setNewLink({ ...newLink, title: e.target.value })} placeholder="Tên tài liệu" /><input value={newLink.url} onChange={e => setNewLink({ ...newLink, url: e.target.value })} placeholder="https://…" /><button className="w-btn ghost" onClick={addLink} disabled={busy || !newLink.url.trim()}>Thêm</button></div>
        </section>

        {/* 6. Báo vướng mắc */}
        {it.status !== "done" && (
          <section className={`wt-sec ${it.blocked ? "wt-blocked" : ""}`}><h3>Vướng mắc</h3>
            {it.blocked ? (
              <>
                <p><b>Bị chặn:</b> {it.blockedReason || "chưa ghi nguyên nhân"}{it.blockedAt ? ` · từ ${fmt(it.blockedAt)}` : ""}</p>
                <div className="wt-add">
                  <label className="wt-inline">Người xử lý
                    <select value={it.blockHandlerId || ""} onChange={e => setHandler(e.target.value)()} disabled={busy}><option value="">— Chưa có —</option>{w.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select>
                  </label>
                  <button className="w-btn ghost" onClick={block(false)} disabled={busy}>Đã gỡ vướng mắc</button>
                </div>
              </>
            ) : (
              <div className="wt-add"><input value={blockText} onChange={e => setBlockText(e.target.value)} placeholder="Nguyên nhân – VD: chưa nhận nội dung đã duyệt từ Marketing" /><button className="w-btn ghost" onClick={block(true)} disabled={busy}>Báo bị chặn</button></div>
            )}
          </section>
        )}

        {/* 7. Bàn giao kết quả – mọi phiên bản, mỗi bản đúng quyết định của nó */}
        {mode === "standard" && (
          <section className="wt-sec"><h3>Bàn giao kết quả <em>{dim.versions.length} phiên bản</em></h3>
            {!dim.versions.length && <p className="wt-mute">Chưa có bản bàn giao nào.</p>}
            {[...dim.versions].reverse().map(v => (
              <div key={v.id} className={`wt-ver ${v.decision ? DECISIONS[v.decision.decision].tone : "wait"}`}>
                <div className="wt-ver-h"><b>Bản bàn giao V{v.v}</b><span className="wt-badge">{v.decision ? DECISIONS[v.decision.decision].label : "Chờ duyệt"}</span></div>
                <small>{name(v.by)} · {fmt(v.at)}</small>
                {v.note && <p className="wt-pre">{v.note}</p>}
                {v.link && <a href={v.link} target="_blank" rel="noopener noreferrer">{v.link}</a>}
                {v.openChecklist?.length > 0 && <p className="wt-warn">Lúc nộp checklist còn thiếu: {v.openChecklist.join("; ")}</p>}
                {v.decision && <div className="wt-review"><small>Nhận xét của {name(v.decision.by)} · {fmt(v.decision.at)}</small><p>{v.decision.comment || "Không có nhận xét."}</p></div>}
              </div>
            ))}
            {it.finalDeliverableId && <p className="wt-final">Kết quả cuối: bản V{dim.versions.find(v => v.id === it.finalDeliverableId)?.v}.</p>}
          </section>
        )}

        {/* 8. Phản hồi và phê duyệt */}
        {pendingForMe && (
          <section className="wt-sec wt-approve" id="wt-approve"><h3>Phê duyệt bản V{dim.last.v}</h3>
            <textarea rows={2} value={comment} onChange={e => setComment(e.target.value)} placeholder="Nhận xét – bắt buộc khi yêu cầu sửa hoặc từ chối" />
            <div className="wt-row-end">
              <button className="w-btn ghost wt-bad" onClick={decide("rejected")} disabled={busy}>Từ chối</button>
              <button className="w-btn ghost" onClick={decide("changes")} disabled={busy}>Yêu cầu sửa</button>
              <button className="w-btn primary" onClick={decide("approved")} disabled={busy}>Duyệt V{dim.last.v}</button>
            </div>
          </section>
        )}

        {/* 4. Bình luận và lịch sử */}
        <section className="wt-sec"><Comments w={w} issue={it} /></section>
        <section className="wt-sec"><h3>Lịch sử</h3>
          {(it.dueLog || []).length > 0 && <ul className="wt-hist">{[...it.dueLog].reverse().map((d, i) => <li key={"d" + i}><time>{fmt(d.at)}</time><span><b>{name(d.by)}</b> đổi hạn {d.from ? shortDate(d.from) : "–"} → {d.to ? shortDate(d.to) : "không hạn"}{d.reason ? ` · ${d.reason}` : ""}</span></li>)}</ul>}
          {events.length ? <ul className="wt-hist">{events.map(e => <li key={e.id}><time>{fmt(e.at)}</time><span><b>{name(e.by)}</b> {e.text}</span></li>)}</ul> : <p className="wt-mute">Chưa có hoạt động được ghi.</p>}
          <p className="wt-mute">Tạo lúc {fmt(it.createdAt)}{it.by ? ` bởi ${name(it.by)}` : ""}.</p>
        </section>

        <div className="w-form-foot">
          <button type="button" className="w-btn danger" onClick={act(async () => { if (window.confirm("Xoá việc này? Bản bàn giao và quyết định duyệt vẫn được giữ trong lịch sử.")) { await w.remove(it.id, "Đã xoá"); onClose(); } })}>Xoá</button>
          <span />
          <button type="button" className="w-btn ghost" onClick={() => onEdit(it)}>Sửa thông tin</button>
          <button type="button" className="w-btn primary" onClick={onClose}>Đóng</button>
        </div>
      </div>
    </Sheet>
  );
}

/** Chọn cách tạo việc (đặc tả IV: 3 chế độ). */
export function ModePicker({ value, onChange, managed = "plus" }) {
  return (
    <div className="wt-modes" role="radiogroup" aria-label="Cách tạo việc">
      {Object.values(MODES).map((m, i) => {
        const locked = m.id === "managed" && managed !== "ok";
        return (
          <button type="button" key={m.id} role="radio" aria-checked={value === m.id} disabled={locked} className={`wt-mcard ${value === m.id ? "on" : ""} ${locked ? "locked" : ""}`} onClick={() => onChange(m.id)}>
            <b>Chế độ {"ABC"[i]} – {m.label}</b>
            <span>{m.text}</span>
            <small>VD: “{m.example}”</small>
            <em className={m.tier}>{m.id !== "managed" ? "Free" : managed === "ok" ? "Plus / Pro" : managed === "empty" ? "Tạo quy trình trước (Dự án & Quy trình)" : "Cần gói Plus / Pro"}</em>
          </button>
        );
      })}
    </div>
  );
}
