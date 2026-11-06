// PRO – Hoàn thiện bài nhóm: nhận xét trước khi duyệt, bàn giao cứu bài, góp ý giảng viên thành việc sửa.
// Bản nền chưa dùng AI: dựa trên bài viết trong Bàn làm bài, không đọc được file ngoài ONTA.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { memberName, workers, isDone } from "../lib/task.js";
import { addDays, todayStr, formatShort } from "../lib/date.js";
import { uid } from "../lib/utils.js";
import { useDraft } from "../lib/draft.js";
import { reviewNotes, handoverPack, splitFeedback, matchFeedback, compareVersions, isFixTask } from "../lib/delivery.js";

/** Quality Gate: hiện trong khung duyệt, cạnh ô nhận xét. */
export function ReviewNotes({ project, task, onUse }) {
  const { backend } = useApp();
  const [draft, setDraft] = useState(undefined);
  useEffect(() => backend.watchDraft(project.id, task.id, setDraft, () => setDraft(null)), [backend, project.id, task.id]);
  if (draft === undefined) return null;
  const r = reviewNotes(task, draft);
  if (!r.available) return <p className="td-muted">Bài nộp bằng link ngoài nên ONTA chưa đọc được, nhóm trưởng cần tự mở bài để xem.</p>;
  return (
    <div className="dl-notes">
      <b>ONTA rà trước: {r.verdict}</b>
      {!r.notes.length && <small>Không thấy thiếu sót về hình thức trong {r.words} từ. ONTA chưa đánh giá được chất lượng nội dung.</small>}
      {r.notes.map(n => <div key={n.label}><span><b>{n.label}</b><small>{n.detail}</small></span><button type="button" className="ac-link" onClick={() => onUse(`${n.label}: ${n.detail}`)}>Đưa vào yêu cầu sửa</button></div>)}
    </div>
  );
}

/** Rescue Handover: hồ sơ cho người tiếp nhận. */
export function HandoverPanel({ project, task, onDone }) {
  const { backend, actions, user } = useApp();
  const [draft, setDraft] = useState(undefined);
  const [reqs, setReqs] = useState([]);
  const people = workers(project).filter(m => m.id !== task.assigneeId);
  const [to, setTo] = useState(people[0]?.id || "");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => backend.watchDraft(project.id, task.id, setDraft, () => setDraft(null)), [backend, project.id, task.id]);
  useEffect(() => backend.watchRequirements(project.id, setReqs, () => setReqs([])), [backend, project.id]);
  if (draft === undefined) return <span className="ad-skel wide" />;
  const p = handoverPack({ task, draft, reqs });
  const go = async () => {
    setBusy(true);
    try { await actions.handoverTask(project, task, to, note.trim()); onDone(); }
    catch { setBusy(false); }
  };
  return (
    <div className="panel dl-hand">
      <b>Tiếp nhận “{task.title}”</b>
      {p.empty && <div className="callout callout-red">ONTA không có bản nháp, nguồn hay bài nộp của phần này nên không khôi phục được gì. Người tiếp nhận sẽ làm từ đầu theo yêu cầu bên dưới.</div>}
      <section><h5>Yêu cầu của phần này</h5>{p.requirements.length ? <ul>{p.requirements.map(x => <li key={x}>{x}</li>)}</ul> : <small>Chưa ghi yêu cầu.</small>}</section>
      <section><h5>Bản nháp và tài liệu hiện có</h5><small>{p.words ? `Bản nháp ${p.words} từ trong Bàn làm bài` : "Chưa có bản nháp"}{p.links.length ? ` · ${p.links.length} bài nộp bằng link` : ""}</small></section>
      <section><h5>Nguồn đã lưu</h5>{p.sources.length ? <ul>{p.sources.map(s => <li key={s.id || s.title}>{s.title}</li>)}</ul> : <small>Chưa có nguồn.</small>}</section>
      <section><h5>Phần còn thiếu</h5>{p.missing.length ? <ul>{p.missing.map(x => <li key={x}>{x}</li>)}</ul> : <small>Không thấy phần thiếu.</small>}</section>
      <section><h5>Để người mới bắt đầu nhanh</h5><ol>{p.steps.map(x => <li key={x}>{x}</li>)}</ol></section>
      <label htmlFor="dl-to">Người tiếp nhận</label>
      <select id="dl-to" value={to} onChange={e => setTo(e.target.value)}>{people.map(m => <option key={m.id} value={m.id}>{m.id === user.id ? `${m.name} (bạn)` : m.name}</option>)}</select>
      <label htmlFor="dl-note">Ghi chú cho người tiếp nhận</label>
      <textarea id="dl-note" value={note} onChange={e => setNote(e.target.value)} placeholder="Ví dụ: ưu tiên phần số liệu trước" />
      <div className="modal-actions">
        <button type="button" className="btn btn-outline" onClick={onDone}>Huỷ</button>
        <button className="btn btn-primary" disabled={busy || !to} onClick={go}>{busy ? "Đang bàn giao…" : "Xác nhận bàn giao"}</button>
      </div>
    </div>
  );
}

/** Feedback-to-Fix: dán góp ý → tách → gợi ý phần liên quan → giao sửa → đối chiếu lại. */
export function FeedbackFix({ project, tasks, role }) {
  const { backend, actions, openModal } = useApp();
  const isLeader = role === "leader";
  const [drafts, setDrafts] = useState({});
  const [raw, setRaw, clearRaw] = useDraft(`draft:${project.id}:feedback`);
  const [items, setItems] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => backend.watchDrafts(project.id, setDrafts, () => setDrafts({})), [backend, project.id]);
  const parts = tasks.filter(t => !t.deferred && !isFixTask(t));
  const tracked = project.feedback || [];
  const name = id => memberName(project, id);

  const split = () => setItems(splitFeedback(raw).map(text => {
    const m = matchFeedback(text, parts, drafts);
    const part = m && parts.find(t => t.id === m.taskId);
    return { id: uid("fb"), text, partId: part?.id || "", excerpt: m?.excerpt || "", assigneeId: part?.assigneeId && part.assigneeId !== "all" ? part.assigneeId : workers(project)[0]?.id || "", found: Boolean(part) };
  }));
  const patch = (id, change) => setItems(list => list.map(x => (x.id === id ? { ...x, ...change } : x)));
  const assign = async () => {
    setBusy(true);
    try {
      const saved = [];
      for (const x of items) {
        const part = parts.find(t => t.id === x.partId);
        const fixTaskId = await actions.createTask(project, {
          title: `Sửa theo góp ý: ${x.text.slice(0, 70)}`, assigneeId: x.assigneeId, dueDate: addDays(todayStr(), 2), hours: 2, priority: "high",
          expectedOutput: `Xử lý góp ý: “${x.text}”`,
          description: [part && `Phần liên quan: ${part.title}.`, x.excerpt && `Đoạn có thể liên quan: “${x.excerpt}”`].filter(Boolean).join(" ")
        });
        saved.push({ id: x.id, text: x.text, partId: x.partId, fixTaskId, baseText: drafts[x.partId]?.text || "", at: new Date().toISOString() });
      }
      await actions.updateProject(project, { feedback: [...tracked, ...saved] }, `đã giao ${saved.length} việc sửa theo góp ý`, `Đã giao ${saved.length} việc sửa`);
      setItems(null);
      clearRaw();
    } catch { /* toast đã hiện */ } finally { setBusy(false); }
  };
  const status = f => {
    const t = tasks.find(x => x.id === f.fixTaskId);
    if (!t) return ["Việc sửa đã bị xoá", ""];
    if (isDone(t)) return ["Đã xử lý", "ok"];
    if (t.status === "submitted") return ["Đã nộp bản mới, cần đối chiếu", "act"];
    return [`${name(t.assigneeId)} đang sửa`, ""];
  };

  return (
    <section className="pt-card">
      <div className="pt-head"><div><span className="tier-b pro">Pro</span><h3>Góp ý của giảng viên</h3><p>Dán nhận xét, ONTA tách từng ý, gợi ý phần liên quan. Nhóm trưởng xác nhận người sửa, rồi theo dõi tới khi xong. Bản thử nghiệm, chưa dùng AI nên gợi ý chỉ dựa trên từ khoá.</p></div></div>
      {isLeader && !items && (
        <div className="lb-editor">
          <label htmlFor="dl-fb">Dán góp ý nguyên văn</label>
          <textarea id="dl-fb" className="dl-text" rows="4" value={raw} onChange={e => setRaw(e.target.value)} placeholder="Ví dụ: phân tích chưa sâu, nguồn yếu, chương 4 chưa liên kết chương 3" />
          <div className="lb-form-f"><button className="btn btn-primary btn-small" disabled={!raw.trim()} onClick={split}>Tách từng góp ý</button></div>
        </div>
      )}
      {items && (
        <div className="dl-items">
          {items.map(x => (
            <article key={x.id} className="dl-item">
              <b>“{x.text}”</b>
              <small>{x.found ? `Có thể liên quan: ${parts.find(t => t.id === x.partId)?.title}` : "ONTA chưa xác định được phần liên quan, hãy chọn tay."}</small>
              {x.excerpt && <p>{x.excerpt}</p>}
              <div>
                <label>Phần liên quan<select value={x.partId} onChange={e => patch(x.id, { partId: e.target.value, excerpt: "" })}><option value="">Toàn bài</option>{parts.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
                <label>Người sửa<select value={x.assigneeId} onChange={e => patch(x.id, { assigneeId: e.target.value })}>{workers(project).map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
                <button className="ac-link lb-del" onClick={() => setItems(list => list.filter(i => i.id !== x.id))}>Bỏ ý này</button>
              </div>
            </article>
          ))}
          <div className="lb-form-f">
            <button className="btn btn-outline btn-small" onClick={() => setItems(null)}>Quay lại</button>
            <button className="btn btn-primary btn-small" disabled={busy || !items.length || items.some(x => !x.assigneeId)} onClick={assign}>{busy ? "Đang giao…" : `Giao ${items.length} việc sửa`}</button>
          </div>
        </div>
      )}
      {tracked.length > 0 && (
        <div className="dl-track">
          <b>Đang theo dõi</b>
          {tracked.map(f => {
            const [label, tone] = status(f);
            const cmp = f.partId && drafts[f.partId] ? compareVersions(f.baseText, drafts[f.partId].text) : null;
            return (
              <div key={f.id} className={`dl-row ${tone}`}>
                <span><b>{f.text}</b><small>{formatShort(f.at.slice(0, 10))} · {label}{cmp ? (cmp.changed ? ` · bài đã đổi: thêm ${cmp.added}, bớt ${cmp.removed} đoạn` : " · bài chưa thay đổi") : ""}</small></span>
                {tasks.some(t => t.id === f.fixTaskId) && <button className="ac-link" onClick={() => openModal("taskDetail", { projectId: project.id, taskId: f.fixTaskId })}>Mở việc</button>}
              </div>
            );
          })}
        </div>
      )}
      {!isLeader && !tracked.length && <div className="lb-none"><b>Chưa có góp ý nào</b><span>Nhóm trưởng sẽ dán nhận xét của giảng viên vào đây.</span></div>}
    </section>
  );
}
