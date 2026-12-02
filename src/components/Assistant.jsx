// Trợ lý ONTA trong tài liệu chung – chạy bằng quy tắc trên dữ liệu của nhóm (chưa dùng AI, không bịa nguồn).
// Plus (trong từng phần bài): Dàn ý · Nguồn & trích dẫn · Khung bản nháp · Tóm tắt · Tự kiểm tra
// Pro (cả bài): Kiểm tra yêu cầu đề bài · Kiểm tra trước khi nộp · Hồ sơ bàn giao. Hỏi ONTA: hỏi đáp về bài nhóm.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Glyph } from "./Glyph.jsx";
import { apaEntry, withReferences } from "../lib/workDesk.js";
import { splitRequirements } from "../lib/paid.js";
import { suggestOutline, outlineText, draftFrame, summarize, selfCheck, coverage, handoverBrief, answer, ASK_EXAMPLES, words } from "../lib/assistant.js";
import { memberName } from "../lib/task.js";
import { copyText } from "../lib/utils.js";
import { AiDeskTab } from "./AiHelpers.jsx";

const BADGE = <span className="as-badge" title="Trợ lý ONTA chạy bằng quy tắc trên dữ liệu nhóm bạn đã nhập – chưa dùng AI, không tạo nguồn mới.">Trợ lý ONTA · chạy bằng quy tắc</span>;

export function useRequirements(projectId) {
  const { backend } = useApp();
  const [reqs, setReqs] = useState([]);
  useEffect(() => (backend.watchRequirements ? backend.watchRequirements(projectId, setReqs, () => setReqs([])) : undefined), [backend, projectId]);
  return reqs;
}

// ================= PLUS – trong một phần bài =================
export function PlusPanel({ project, task, title, text, draft, insert, onClose }) {
  const { backend, user, notify } = useApp();
  const reqs = useRequirements(project.id);
  const [tab, setTab] = useState("ai");
  const sources = draft?.sources || [];
  const outline = useMemo(() => suggestOutline({ docTitle: project.doc?.title || project.name, sectionTitle: title, requirements: reqs }), [project.doc?.title, project.name, title, reqs]);
  const frame = useMemo(() => draftFrame({ points: outline.points, sources }), [outline, sources]);
  const sum = useMemo(() => summarize(text, 3), [text]);
  const check = useMemo(() => selfCheck({ text, points: outline.points, requirements: outline.points.filter(p => p.startsWith("Đáp ứng yêu cầu")).map(p => p.replace(/^Đáp ứng yêu cầu đề bài:\s*/, "")), sources, minWords: 150 }), [text, outline, sources]);
  const [src, setSrc] = useState({ title: "", origin: "", excerpt: "", url: "" });
  const saveSources = async list => { try { await backend.saveDraft(project.id, task.id, { sources: list, updatedBy: user.id }); } catch (e) { notify(e?.message || "Không lưu được nguồn", "error"); } };
  const addSource = async e => {
    e.preventDefault();
    if (!src.title.trim() || !src.excerpt.trim()) { notify("Nhập tên nguồn và đoạn trích (để trợ lý không phải đoán nội dung).", "error"); return; }
    await saveSources([...sources, { ...src, title: src.title.trim(), origin: src.origin.trim(), excerpt: src.excerpt.trim(), url: src.url.trim(), at: new Date().toISOString(), by: user.id }]);
    setSrc({ title: "", origin: "", excerpt: "", url: "" });
  };
  const TABS = [["ai", "✦ ONTA AI"], ["outline", "Gợi ý dàn ý"], ["sources", `Nguồn (${sources.length})`], ["frame", "Khung bản nháp"], ["summary", "Tóm tắt"], ["check", `Tự kiểm tra ${check.score}/${check.total}`]];
  return (
    <div className="as-panel" onClick={e => e.stopPropagation()}>
      <div className="as-h"><b>✦ Trợ lý Plus</b>{BADGE}<button className="as-x" onClick={onClose} aria-label="Đóng">×</button></div>
      <div className="as-tabs" role="tablist">{TABS.map(([id, t]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{t}</button>)}</div>

      {tab === "ai" && <AiDeskTab project={project} task={task} draft={draft} reqs={reqs} insert={insert} />}

      {tab === "outline" && (
        <div className="as-body">
          <p className="as-why">Dựa trên: đề tài “{outline.basedOn.topic}” · phần “{outline.basedOn.section}” ({outline.basedOn.kind}){outline.basedOn.requirements ? ` · ${outline.basedOn.requirements} yêu cầu đề bài liên quan` : ""}.</p>
          <ol className="as-list">{outline.points.map(p => <li key={p}>{p}</li>)}</ol>
          <button className="btn btn-primary btn-small" onClick={() => insert(outlineText(outline.points), text.trim() ? "end" : "replace")}>Chèn dàn ý vào phần bài</button>
        </div>
      )}

      {tab === "sources" && (
        <div className="as-body">
          {sources.length ? sources.map((s, i) => (
            <div key={i} className="as-src">
              <span><b>[{i + 1}] {s.title}</b><small>{apaEntry(s)}</small><q>{s.excerpt}</q></span>
              <span className="as-src-a">
                <button className="btn btn-soft btn-small" onClick={() => insert(` [${i + 1}]`, "append")}>Chèn trích dẫn [{i + 1}]</button>
                <button className="as-del" onClick={() => saveSources(sources.filter((_, j) => j !== i))}>Xoá</button>
              </span>
            </div>
          )) : <p className="as-why">Chưa có nguồn. Trợ lý chỉ dùng nguồn bạn nhập – không tự tạo nguồn.</p>}
          {sources.length > 0 && <button className="btn btn-outline btn-small" onClick={() => insert(withReferences(text, sources), "replace")}>Cập nhật danh mục tài liệu tham khảo (APA) cuối phần</button>}
          <form className="as-add" onSubmit={addSource}>
            <b>Thêm nguồn</b>
            <input value={src.title} onChange={e => setSrc({ ...src, title: e.target.value })} placeholder="Tên tài liệu – VD: Báo cáo TMĐT Việt Nam 2024" />
            <input value={src.origin} onChange={e => setSrc({ ...src, origin: e.target.value })} placeholder="Tác giả / tổ chức, năm – VD: Bộ Công Thương, 2024" />
            <textarea value={src.excerpt} onChange={e => setSrc({ ...src, excerpt: e.target.value })} rows={2} placeholder="Đoạn trích bạn dùng (copy từ tài liệu)" />
            <input value={src.url} onChange={e => setSrc({ ...src, url: e.target.value })} placeholder="Link (nếu có)" />
            <button className="btn btn-primary btn-small">Lưu nguồn</button>
          </form>
        </div>
      )}

      {tab === "frame" && (
        <div className="as-body">
          <p className="as-why">Khung ghép từ dàn ý và <b>trích đoạn trong nguồn bạn đã lưu</b> ({frame.covered}/{outline.points.length} ý có nguồn). Trợ lý không viết thay: bạn diễn giải lại bằng lời của mình.</p>
          {frame.missing.length > 0 && <p className="as-warn">Chưa có nguồn cho: {frame.missing.slice(0, 4).join("; ")}{frame.missing.length > 4 ? "…" : ""}</p>}
          <pre className="as-pre">{frame.text}</pre>
          <button className="btn btn-primary btn-small" disabled={!frame.covered} onClick={() => insert(frame.text, text.trim() ? "end" : "replace")}>Chèn khung vào phần bài</button>
          {!frame.covered && <small className="as-why">Thêm nguồn ở tab “Nguồn” để tạo khung có dẫn chứng.</small>}
        </div>
      )}

      {tab === "summary" && (
        <div className="as-body">
          {sum.length ? <><p className="as-why">Các câu quan trọng nhất <b>lấy nguyên văn từ phần bạn đã viết</b> ({words(text)} chữ):</p><ul className="as-list">{sum.map(s => <li key={s}>{s}</li>)}</ul>
            <button className="btn btn-outline btn-small" onClick={() => copyText(sum.join(" ")).then(ok => notify(ok ? "Đã sao chép tóm tắt" : "Không sao chép được", ok ? "success" : "error"))}>Sao chép tóm tắt</button></>
            : <p className="as-why">Phần này chưa có đủ câu để tóm tắt – viết thêm vài câu hoàn chỉnh.</p>}
        </div>
      )}

      {tab === "check" && (
        <div className="as-body">
          <ul className="as-checks">{check.items.map(c => <li key={c.label} className={c.ok ? "ok" : "no"}><b>{c.ok ? "✓" : "!"} {c.label}</b><small>{c.tip}</small></li>)}</ul>
        </div>
      )}
    </div>
  );
}

// ================= PRO – trung tâm hoàn thiện cả bài =================
export function ProCenter({ project, sections, drafts, onGo, onClose }) {
  const { backend, notify } = useApp();
  const reqs = useRequirements(project.id);
  const [tab, setTab] = useState("req");
  const [paste, setPaste] = useState("");
  const [pick, setPick] = useState(sections[0]?.taskId || "");
  const cov = useMemo(() => coverage(reqs, sections, drafts), [reqs, sections, drafts]);
  const ready = useMemo(() => sections.map(s => {
    const t = drafts[s.taskId]?.text || "";
    const issues = [];
    if (!t.trim()) issues.push("Chưa có nội dung");
    else if (words(t) < 150) issues.push(`Mới ${words(t)} chữ`);
    if (/\[(Viết ý này|Chưa có nguồn|Diễn giải lại)/.test(t)) issues.push("Còn chỗ để trống của khung");
    if (s.task.status !== "approved") issues.push(s.task.status === "submitted" ? "Chờ duyệt" : "Chưa được duyệt");
    return { s, issues };
  }), [sections, drafts]);
  const okCount = ready.filter(r => !r.issues.length).length;
  const sec = sections.find(s => s.taskId === pick);
  const brief = sec ? handoverBrief({ task: sec.task, draft: drafts[sec.taskId], points: suggestOutline({ docTitle: project.doc?.title, sectionTitle: sec.title, requirements: reqs }).points, requirements: cov.filter(c => c.section?.taskId === sec.taskId).map(c => c.requirement) }) : null;
  const saveReqs = async () => {
    const list = splitRequirements(paste);
    if (!list.length) { notify("Dán đề bài / rubric, mỗi yêu cầu một dòng.", "error"); return; }
    try { await backend.addRequirements(project.id, list.map((text, i) => ({ text, order: reqs.length + i }))); setPaste(""); notify(`Đã thêm ${list.length} yêu cầu`, "success"); }
    catch (e) { notify(e?.message || "Không lưu được", "error"); }
  };
  const ST = { ok: ["ok", "Đã đáp ứng"], partial: ["warn", "Mới một phần"], missing: ["bad", "Chưa thấy"] };
  return (
    <section className="as-pro">
      <div className="as-h"><b>✦ Trung tâm hoàn thiện (Pro)</b>{BADGE}<button className="as-x" onClick={onClose} aria-label="Đóng">×</button></div>
      <div className="as-tabs" role="tablist">{[["req", `Kiểm tra yêu cầu (${reqs.length})`], ["final", `Trước khi nộp ${okCount}/${sections.length}`], ["handover", "Hồ sơ bàn giao"]].map(([id, t]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{t}</button>)}</div>

      {tab === "req" && (
        <div className="as-body">
          {reqs.length ? (
            <table className="as-table"><thead><tr><th>Yêu cầu đề bài</th><th>Ở phần</th><th>Kết quả</th><th /></tr></thead>
              <tbody>{cov.map((c, i) => (
                <tr key={i}><td>{c.requirement}</td><td>{c.section && c.status !== "missing" ? <button className="ac-link" onClick={() => onGo(c.section.taskId)}>{c.section.title}</button> : "—"}</td><td><em className={`as-st ${ST[c.status][0]}`}>{ST[c.status][1]}</em></td>
                  <td><button className="as-del" onClick={() => backend.deleteRequirement(project.id, reqs[i].id)}>Xoá</button></td></tr>
              ))}</tbody></table>
          ) : <p className="as-why">Dán đề bài hoặc rubric của giảng viên – mỗi yêu cầu một dòng. ONTA so từng yêu cầu với nội dung các phần để chỉ ra phần nào còn thiếu.</p>}
          <p className="as-why">Cách chấm: so từ khoá của yêu cầu với tên và nội dung từng phần. “Đã đáp ứng” nghĩa là bài có nhắc đến – nhóm trưởng vẫn cần đọc để đánh giá chất lượng.</p>
          <textarea value={paste} onChange={e => setPaste(e.target.value)} rows={4} placeholder={"VD:\n1. Phân tích thực trạng logistics trong TMĐT Việt Nam\n2. Đề xuất ít nhất 2 giải pháp cho giao hàng chặng cuối\n3. Trích dẫn tối thiểu 5 nguồn"} />
          <button className="btn btn-primary btn-small" onClick={saveReqs}>Thêm yêu cầu</button>
        </div>
      )}

      {tab === "final" && (
        <div className="as-body">
          <p className="as-why">{okCount === sections.length ? "Tất cả các phần đã sẵn sàng – có thể xuất Word “chỉ phần đã duyệt” để nộp." : `${sections.length - okCount} phần cần xử lý trước khi nộp.`}</p>
          <ul className="as-checks">{ready.map(r => <li key={r.s.taskId} className={r.issues.length ? "no" : "ok"}><b><button className="ac-link" onClick={() => onGo(r.s.taskId)}>{r.s.title}</button> – {memberName(project, r.s.task.assigneeId)}</b><small>{r.issues.length ? r.issues.join(" · ") : "Sẵn sàng"}</small></li>)}</ul>
          {reqs.length > 0 && <p className="as-why">Yêu cầu đề bài: {cov.filter(c => c.status === "ok").length}/{cov.length} đã đáp ứng.</p>}
        </div>
      )}

      {tab === "handover" && (
        <div className="as-body">
          <p className="as-why">Khi cần đổi người, ONTA tổng hợp sẵn phần đã làm và phần còn thiếu từ nội dung, dàn ý và yêu cầu đề bài – người tiếp nhận làm tiếp, không bắt đầu lại.</p>
          <select value={pick} onChange={e => setPick(e.target.value)} aria-label="Chọn phần">{sections.map(s => <option key={s.taskId} value={s.taskId}>{s.title} – {memberName(project, s.task.assigneeId)}</option>)}</select>
          {brief && (
            <div className="as-brief">
              <div><small>Phần đã làm</small><p>{brief.done}</p></div>
              <div><small>Phần còn thiếu</small><p style={{ whiteSpace: "pre-line" }}>{brief.missing}</p></div>
              {brief.sources.length > 0 && <div><small>Nguồn đã dùng</small><ul>{brief.sources.map(x => <li key={x}>{x}</li>)}</ul></div>}
              <button className="btn btn-outline btn-small" onClick={() => copyText(`Hồ sơ bàn giao – ${brief.task}\n\nĐã làm: ${brief.done}\n\nCòn thiếu:\n${brief.missing}${brief.sources.length ? `\n\nNguồn:\n${brief.sources.join("\n")}` : ""}`).then(ok => notify(ok ? "Đã sao chép hồ sơ bàn giao" : "Không sao chép được", ok ? "success" : "error"))}>Sao chép hồ sơ</button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

// ================= Hỏi ONTA – hỏi đáp về bài nhóm =================
export function AskOnta({ project, sections, drafts, onGo }) {
  const { user } = useApp();
  const reqs = useRequirements(project.id);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [log, setLog] = useState([]);
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [log]);
  const ask = text => {
    const t = (text ?? q).trim();
    if (!t) return;
    const a = answer(t, { project, sections, drafts, me: user.id, requirements: reqs, nameOf: id => memberName(project, id) });
    setLog(l => [...l, { q: t, a }]);
    setQ("");
  };
  if (!open) return <button className="as-fab" onClick={() => setOpen(true)}>✦ Hỏi ONTA</button>;
  return (
    <div className="as-chat" role="dialog" aria-label="Hỏi ONTA">
      <div className="as-h"><b>✦ Hỏi ONTA</b><button className="as-x" onClick={() => setOpen(false)} aria-label="Đóng">×</button></div>
      <small className="as-why as-note">Trả lời từ dữ liệu bài nhóm này (phân công, hạn, nội dung, yêu cầu). Câu nào không hiểu, ONTA sẽ nói rõ thay vì đoán.</small>
      <div className="as-msgs">
        {!log.length && <div className="as-ex">{ASK_EXAMPLES.map(x => <button key={x} onClick={() => ask(x)}>{x}</button>)}</div>}
        {log.map((m, i) => (
          <div key={i}>
            <p className="as-q">{m.q}</p>
            <p className={`as-a ${m.a.kind === "unknown" ? "unk" : ""}`} style={{ whiteSpace: "pre-line" }}>{m.a.text}{m.a.taskId && <><br /><button className="ac-link" onClick={() => onGo(m.a.taskId)}>Mở phần này →</button></>}</p>
          </div>
        ))}
        <span ref={end} />
      </div>
      <form className="as-in" onSubmit={e => { e.preventDefault(); ask(); }}><input value={q} onChange={e => setQ(e.target.value)} placeholder="Hỏi về bài nhóm…" aria-label="Câu hỏi" /><button className="btn btn-primary btn-small" disabled={!q.trim()}>Hỏi</button></form>
    </div>
  );
}

