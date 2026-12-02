// PRO – Sẵn sàng nộp (theo thiết kế): trái ONTA AI hỗ trợ phần đang chọn; phải Các phần của bài · Kiểm tra trước khi nộp · Thứ tự ghép bài ra Word.
// Khu ONTA AI (StudioAI) hỗ trợ từng phần; kiểm tra sẵn sàng nộp dựa trên việc, bài nộp, yêu cầu đề bài và đóng góp.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { memberName } from "../lib/task.js";
import { daysUntil, formatShort } from "../lib/date.js";
import { copyText, downloadFile } from "../lib/utils.js";
import { readinessChecks, readinessOutcome } from "../lib/paid.js";
import { memberStats } from "../lib/contribution.js";
import { REQ_STATUS } from "./PaidTools.jsx";
import { isFixTask, mergeParts, finalIssues } from "../lib/delivery.js";
import StudioAI, { firstPart, PART_ST } from "./StudioAI.jsx";
const Ico = ({ d }) => <svg className="ps2-ic" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const LV_ICON = { ok: "✓", warn: "!", bad: "✕" };

/** Hồ sơ đồ án dạng HTML mà Word mở được (.doc): bìa, mục lục, từng phần, bảng yêu cầu, đóng góp, tài liệu tham khảo. */
function buildDossier({ project, sections, reqs, shares, name, link, parts, sources }) {
  const members = Object.values(project.members || {}).filter(m => m.role !== "teacher");
  const refs = [...(project.materials || []).map(m => [m.name, m.url]), ...(project.announcements || []).flatMap(a => (a.links || []).map(l => [l.name, l.url]))];
  const part = (t, i) => [
    `<h2>${i + 1}. ${esc(t.title)}</h2>`,
    `<p class="meta">Người thực hiện: ${esc(name(t.assigneeId))}${t.expectedOutput ? ` · Đầu ra: ${esc(t.expectedOutput)}` : ""}</p>`,
    parts[i].text
      ? parts[i].text.split(/\n+/).filter(p => p.trim()).map(p => `<p>${esc(p)}</p>`).join("")
      : (link(t) ? `<p class="meta">Bài làm gốc: <a href="${esc(link(t))}">${esc(link(t))}</a></p><p class="hint">[Bài nằm ở link ngoài, dán nội dung phần ${i + 1} vào đây]</p>` : `<p class="hint">Chưa có nội dung cho phần này.</p>`)
  ].join("");
  return `<html><head><meta charset="utf-8"><title>${esc(project.name)}</title><style>
body{font-family:'Times New Roman',serif;font-size:13pt;line-height:1.5} h1{text-align:center;font-size:20pt} h2{font-size:15pt;margin-top:22pt}
.cover{text-align:center;margin-bottom:40pt} table{border-collapse:collapse;width:100%} td,th{border:1px solid #888;padding:4pt 8pt;font-size:11.5pt;vertical-align:top}
th{background:#eef2f7} .hint{color:#777;font-style:italic} .meta{color:#444}
</style></head><body>
<div class="cover"><h1>${esc(project.name)}</h1>${project.course ? `<p>Môn: ${esc(project.course)}</p>` : ""}${project.deadline ? `<p>Hạn nộp: ${esc(formatShort(project.deadline))}/${esc(project.deadline.slice(0, 4))}</p>` : ""}
<p><b>Thành viên</b></p>${members.map(m => `<p>${esc(m.name)}${m.role === "leader" ? " (nhóm trưởng)" : ""}</p>`).join("")}</div>
<h2>MỤC LỤC</h2><ol>${sections.map(t => `<li>${esc(t.title)}</li>`).join("")}</ol>
${sections.map(part).join("")}
${reqs.length ? `<h2>BẢNG ĐỐI CHIẾU YÊU CẦU ĐỀ BÀI</h2><table><tr><th>#</th><th>Yêu cầu</th><th>Trạng thái</th><th>Ghi chú</th></tr>${reqs.map((q, i) => `<tr><td>${i + 1}</td><td>${esc(q.text)}</td><td>${esc(REQ_STATUS[q.status]?.label)}</td><td>${esc(q.note || "")}</td></tr>`).join("")}</table>` : ""}
<h2>BẢNG PHÂN CÔNG VÀ ĐÓNG GÓP</h2><table><tr><th>Thành viên</th><th>Phần đã duyệt</th><th>Tỷ lệ đóng góp</th></tr>${shares.map(m => `<tr><td>${esc(m.name)}</td><td>${m.done}/${m.total}</td><td>${m.share}%</td></tr>`).join("")}</table>
${sources.length ? `<h2>NGUỒN TRÍCH DẪN</h2><ol>${sources.map(s => `<li>${esc(s.title)}${s.origin ? `, ${esc(s.origin)}` : ""}${s.url ? ` – ${esc(s.url)}` : ""}</li>`).join("")}</ol>` : ""}
${refs.length ? `<h2>TÀI LIỆU THAM KHẢO</h2><ol>${refs.map(([n, u]) => `<li>${esc(n)}${u ? ` – ${esc(u)}` : ""}</li>`).join("")}</ol>` : ""}
</body></html>`;
}

export function ProjectStudio({ project, tasks, role }) {
  const { backend, forecasts, notify, actions, user } = useApp();
  const [reqs, setReqs] = useState([]);
  const [open, setOpen] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [skip, setSkip] = useState([]); // các phần nhóm trưởng bỏ khỏi bản ghép
  const key = `onta_studio_${project.id}`;
  const [order, setOrder] = useState(() => { try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch { return []; } });
  useEffect(() => backend.watchRequirements(project.id, setReqs), [backend, project.id]);
  useEffect(() => backend.watchDrafts(project.id, setDrafts, () => setDrafts({})), [backend, project.id]);
  const isLeader = role === "leader";
  const name = id => memberName(project, id);
  const shares = useMemo(() => memberStats(project, tasks), [project, tasks]);
  const daysLeft = project.deadline ? daysUntil(project.deadline) : null;
  const r = readinessChecks({ tasks, reqs, forecast: forecasts[project.id], shares, memberName: name, daysLeft });

  // Dàn ý: mỗi phần việc chính là một mục; nhóm trưởng sắp thứ tự (lưu trên trình duyệt)
  const core = tasks.filter(t => !t.deferred && !isFixTask(t));
  const sections = [...core].sort((a, b) => {
    const ia = order.indexOf(a.id), ib = order.indexOf(b.id);
    return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || (a.dueDate || "").localeCompare(b.dueDate || "");
  });
  const move = (id, d) => {
    const ids = sections.map(t => t.id);
    const i = ids.indexOf(id), j = i + d;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setOrder(ids);
    try { localStorage.setItem(key, JSON.stringify(ids)); } catch { /* bỏ qua */ }
  };
  const link = t => (t.handoffs || []).filter(h => h.url).slice(-1)[0]?.url || "";

  const chosen = sections.filter(t => !skip.includes(t.id));
  const merged = mergeParts(chosen, drafts);
  const issues = finalIssues({ sections: chosen, drafts, reqs });
  const exportDoc = () => {
    downloadFile(`${project.name.replace(/[\\/:*?"<>|]/g, "")} - bao cao chung.doc`, buildDossier({ project, sections: chosen, reqs, shares, name, link, parts: merged.parts, sources: merged.sources }), "application/msword;charset=utf-8");
    notify(`Đã ghép ${merged.parts.filter(p => p.text).length}/${chosen.length} phần có nội dung trong ONTA. Mở bằng Word để chỉnh sửa, bài gốc không đổi.`, "success");
  };
  const copyIssues = async () => {
    const ok = await copyText([`BẢNG LỖI CUỐI – ${project.name}`, issues.evidence, issues.approved, ...issues.rows.map(x => `- ${x.kind}: ${x.where} – ${x.note}`)].join("\n"));
    notify(ok ? "Đã sao chép bảng lỗi." : "Không sao chép được.", ok ? "success" : "error");
  };
  const copyOutline = async () => {
    const ok = await copyText([`DÀN Ý – ${project.name}`, ...sections.map((t, i) => `${i + 1}. ${t.title} – ${name(t.assigneeId)}${link(t) ? ` (${link(t)})` : ""}`)].join("\n"));
    notify(ok ? "Đã sao chép dàn ý." : "Không sao chép được.", ok ? "success" : "error");
  };
  const goTab = tab => navigate(`/projects/${project.id}?tab=${tab}`, { replace: true });
  const pending = r.checks.filter(c => c.level !== "ok").length;
  const oc = readinessOutcome(r, project.humanChecks);
  const toggleHuman = h => actions.updateProject(project, { humanChecks: { ...(project.humanChecks || {}), [h.id]: h.done ? null : { by: user.id, at: new Date().toISOString() } } }, `${h.done ? "bỏ xác nhận" : "xác nhận"} "${h.label}"`, "Đã lưu");

  const [sel, setSel] = useState("");
  const pickDefault = firstPart(sections, user.id);
  useEffect(() => { if (!sections.some(t => t.id === sel) && pickDefault) setSel(pickDefault.id); }, [sections, sel, pickDefault]);
  const [drag, setDrag] = useState(null);
  const dropOn = id => {
    if (!drag || drag === id) return;
    const ids = sections.map(t => t.id).filter(x => x !== drag);
    ids.splice(ids.indexOf(id) + (sections.findIndex(t => t.id === drag) < sections.findIndex(t => t.id === id) ? 1 : 0), 0, drag);
    setOrder(ids);
    try { localStorage.setItem(key, JSON.stringify(ids)); } catch { /* bỏ qua */ }
  };
  const ACT = {
    approved: isLeader && ["Mở Bàn giao để duyệt", "handoffs"],
    evidence: ["Bổ sung bài nộp", "handoffs"],
    requirements: [reqs.length ? "Mở Kiểm tra yêu cầu" : "Nhập đề bài để đối chiếu", "requirements"],
    fixes: ["Mở Bàn giao", "handoffs"],
    time: ["Mở Cứu tiến độ", "rescue"],
    contribution: ["Xem Đóng góp", "contribution"]
  };
  const todo = pending + oc.humanLeft;
  const docState = t => (drafts[t.id]?.text ? "có nội dung trong ONTA" : link(t) ? "bài ở link ngoài" : "chưa có bài");

  return (
    <div className="ps2">
      <StudioAI project={project} sections={sections} drafts={drafts} role={role} reqs={reqs} sel={sel} />

      <aside className="ps2-side">
        <section className="ps2-card" aria-label="Các phần của bài">
          <div className="ps2-h"><Ico d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5" /><div><h4>Các phần của bài ({sections.length})</h4><p>Chọn phần để xem, làm việc hoặc nhờ AI hỗ trợ.</p></div></div>
          <ul className="ps2-parts">
            {sections.map((t, i) => {
              const [tone, txt] = PART_ST[t.status] || PART_ST.todo;
              return (
                <li key={t.id}><button className={t.id === sel ? "on" : ""} aria-pressed={t.id === sel} onClick={() => setSel(t.id)}>
                  <i className={`sa-dot ${t.status === "approved" ? "done" : t.id === sel ? "cur" : ""}`} aria-hidden="true">{t.status === "approved" ? "✓" : ""}</i>
                  <span>Phần {i + 1} – {t.title}</span>
                  <em className={`sa-st ${tone}`}>{txt}</em>
                  <b className="ps2-chev" aria-hidden="true">›</b>
                </button></li>
              );
            })}
          </ul>
          {!sections.length && <p className="ps2-empty">Nhóm chưa có phần việc nào.</p>}
        </section>

        <section className="ps2-card" aria-label="Kiểm tra trước khi nộp">
          <div className="ps2-h"><Ico d="M4 4h16v16H4zM8 12l3 3 5-6" /><div><h4>Kiểm tra trước khi nộp {todo > 0 ? <span className="ps2-badge">Còn {todo} mục cần xử lý</span> : <span className="ps2-badge ok">Đã sẵn sàng</span>}</h4><p>Đối chiếu nhanh các tiêu chí quan trọng để đảm bảo bài đã sẵn sàng.</p></div></div>
          <ul className="ps2-checks">
            {r.checks.map(c => {
              const act = c.level !== "ok" && ACT[c.id];
              return (
                <li key={c.id} className={`lv-${c.level}`}>
                  <i aria-hidden="true">{LV_ICON[c.level]}</i>
                  <button className="ps2-ct" onClick={() => setOpen(open === c.id ? null : c.id)} disabled={!c.items.length} aria-expanded={open === c.id}><b>{c.title}</b><small>{c.detail}</small></button>
                  {act && <button className="ps2-act" onClick={() => goTab(act[1])}>{act[0]} →</button>}
                  {open === c.id && <ul className="ps2-items">{c.items.slice(0, 8).map(x => <li key={x}>{x}</li>)}{c.items.length > 8 && <li>… và {c.items.length - 8} mục nữa</li>}</ul>}
                </li>
              );
            })}
          </ul>
          <details className="ps2-human" open={oc.humanLeft > 0 && isLeader}>
            <summary>Cần người xác nhận <small>({oc.human.length - oc.humanLeft}/{oc.human.length}) – ONTA không tự kiểm tra được{isLeader ? "" : ", nhóm trưởng đánh dấu"}</small></summary>
            {oc.human.map(h => <label key={h.id} className={`ps-hc ${h.done ? "done" : ""}`}><input type="checkbox" checked={h.done} disabled={!isLeader} onChange={() => toggleHuman(h)} /><span>{h.label}{h.done && project.humanChecks?.[h.id]?.at ? <small> · {new Date(project.humanChecks[h.id].at).toLocaleDateString("vi-VN")}</small> : null}</span></label>)}
          </details>
        </section>

        <section className="ps2-card" aria-label="Thứ tự ghép bài ra Word">
          <div className="ps2-h"><Ico d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5" /><div><h4>Thứ tự ghép bài ra Word</h4><p>{isLeader ? "Chọn phần nào vào bản ghép và sắp thứ tự." : "Thứ tự do nhóm trưởng sắp xếp."}</p></div></div>
          <ul className="ps2-order">
            {sections.map((t, i) => (
              <li key={t.id} className={drag === t.id ? "drag" : ""} draggable={isLeader} onDragStart={e => { setDrag(t.id); e.dataTransfer.effectAllowed = "move"; }} onDragEnd={() => setDrag(null)} onDragOver={e => { if (drag) e.preventDefault(); }} onDrop={e => { e.preventDefault(); dropOn(t.id); setDrag(null); }}>
                {isLeader && <span className="ps2-grip" title="Kéo để đổi thứ tự" aria-hidden="true">⠿</span>}
                <input type="checkbox" className="ps-pick" checked={!skip.includes(t.id)} disabled={!isLeader} onChange={() => setSkip(s => (s.includes(t.id) ? s.filter(x => x !== t.id) : [...s, t.id]))} aria-label={`Đưa ${t.title} vào bản ghép`} />
                <span className="ps2-n">{i + 1}</span>
                <span className="ps2-t"><b>{t.title}</b><small>{name(t.assigneeId)} · {link(t) ? <a href={link(t)} target="_blank" rel="noreferrer">{docState(t)} ↗</a> : docState(t)}</small></span>
                {isLeader && <span className="ps-move"><button disabled={i === 0} onClick={() => move(t.id, -1)} aria-label={`Đưa ${t.title} lên`}>↑</button><button disabled={i === sections.length - 1} onClick={() => move(t.id, 1)} aria-label={`Đưa ${t.title} xuống`}>↓</button></span>}
              </li>
            ))}
          </ul>
          <div className="ps2-foot">
            <button className="btn btn-primary btn-small" onClick={exportDoc} disabled={!chosen.length}>Ghép bài ra Word ({chosen.length})</button>
            <button className="btn btn-outline btn-small" onClick={copyOutline}>Sao chép dàn ý</button>
            {issues.rows.length > 0 && <button className="ac-link" onClick={copyIssues}>Sao chép bảng lỗi ({issues.rows.length})</button>}
          </div>
        </section>
      </aside>
    </div>
  );
}
