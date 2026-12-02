// PRO – Project Studio (Phòng hoàn thiện đồ án): kiểm tra sẵn sàng nộp, dàn ý báo cáo, xuất hồ sơ đồ án ra Word.
// Khu ONTA AI (StudioAI) hỗ trợ từng phần; kiểm tra sẵn sàng nộp dựa trên việc, bài nộp, yêu cầu đề bài và đóng góp.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { StatusBadge } from "./ui.jsx";
import { memberName } from "../lib/task.js";
import { daysUntil, formatShort } from "../lib/date.js";
import { copyText, downloadFile } from "../lib/utils.js";
import { readinessChecks, readinessOutcome } from "../lib/paid.js";
import { memberStats } from "../lib/contribution.js";
import { REQ_STATUS } from "./PaidTools.jsx";
import { isFixTask, mergeParts, finalIssues } from "../lib/delivery.js";
import StudioAI from "./StudioAI.jsx";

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

  return (
    <div className="pt-card">
      <div className="pt-head">
        <div><span className="tier-b pro">Pro</span><h3>Sẵn sàng nộp</h3><p>Kiểm tra, hoàn thiện nội dung với ONTA AI và ghép thành bản báo cáo chung.</p></div>
        <div className="ps-actions"><button className="btn btn-outline btn-small" onClick={copyOutline}>📋 Sao chép dàn ý</button><button className="btn btn-primary btn-small" onClick={exportDoc}>Ghép bài ra Word</button></div>
      </div>

      <StudioAI project={project} sections={sections} drafts={drafts} role={role} reqs={reqs} />

      <details className="ps-more" open={pending > 0 && oc.tone === "bad"}>
      <summary><b>Kiểm tra sẵn sàng nộp của cả bài</b><span className={`ps-pill ${oc.tone}`}>{oc.status}</span><small>{pending ? `${pending} vấn đề cần xử lý` : "Các mục tự động đều đạt"} · bảng lỗi cuối · dàn ý & thứ tự ghép</small></summary>
      <div className={`ps-ready ${oc.tone}`}>
        <div className="ps-score"><b>{oc.checked}</b><small>tiêu chí kiểm tra được</small></div>
        <div><b>Trạng thái đề xuất: {oc.status}</b><span>{pending ? `Còn ${pending} vấn đề cần xử lý – bấm từng mục để xem chi tiết.` : "Các mục ONTA kiểm tra tự động đều đạt."} {oc.checked} là số tiêu chí đạt, không phải điểm chất lượng bài.</span></div>
      </div>
      <div className="ps-groups">
        <span className="ok">✓ Đạt các kiểm tra tự động: {oc.auto.length}</span>
        <span className={pending ? "bad" : "ok"}>! Còn vấn đề cần xử lý: {pending}</span>
        <span className="warn">? Cần người xác nhận: {oc.humanLeft}/{oc.human.length}</span>
      </div>
      <div className="ps-checks">
        {r.checks.map(c => (
          <div key={c.id} className={`ps-check lv-${c.level}`}>
            <button onClick={() => setOpen(open === c.id ? null : c.id)} disabled={!c.items.length}>
              <i>{LV_ICON[c.level]}</i><span><b>{c.title}</b><small>{c.detail}</small></span>{c.items.length > 0 && <em>{open === c.id ? "−" : "+"}</em>}
            </button>
            {open === c.id && <ul>{c.items.slice(0, 8).map(x => <li key={x}>{x}</li>)}{c.items.length > 8 && <li>… và {c.items.length - 8} mục nữa</li>}</ul>}
            {c.id === "requirements" && c.level !== "ok" && <button className="ac-link ps-go" onClick={() => goTab("requirements")}>{reqs.length ? "Mở Kiểm tra yêu cầu →" : "Nhập đề bài để đối chiếu →"}</button>}
            {c.id === "approved" && c.level !== "ok" && isLeader && <button className="ac-link ps-go" onClick={() => goTab("handoffs")}>Mở Bàn giao để duyệt →</button>}
            {c.id === "time" && c.level !== "ok" && <button className="ac-link ps-go" onClick={() => goTab("rescue")}>Mở Cứu tiến độ →</button>}
          </div>
        ))}
      </div>

      <section className="ps-human">
        <b>Cần người xác nhận – ONTA không tự kiểm tra được những mục này</b>
        {oc.human.map(h => <label key={h.id} className={`cc-check ${h.done ? "done" : ""}`}><input type="checkbox" checked={h.done} disabled={!isLeader} onChange={() => toggleHuman(h)} /> {h.label}{h.done && project.humanChecks?.[h.id]?.at ? <small> · đã xác nhận {new Date(project.humanChecks[h.id].at).toLocaleDateString("vi-VN")}</small> : null}</label>)}
        {!isLeader && <small>Nhóm trưởng đánh dấu sau khi cả nhóm đã đọc lại.</small>}
      </section>

      <section className="ps-issues">
        <div><b>Bảng lỗi cuối</b><span>{issues.evidence} · {issues.approved}</span>{issues.rows.length > 0 && <button className="ac-link" onClick={copyIssues}>Sao chép</button>}</div>
        {issues.rows.length
          ? <div className="ps-issue-t"><table><thead><tr><th>Loại</th><th>Ở đâu</th><th>Ghi chú</th></tr></thead><tbody>{issues.rows.map((x, i) => <tr key={i}><td>{x.kind}</td><td>{x.where}</td><td>{x.note}</td></tr>)}</tbody></table></div>
          : <p>Không thấy lỗi nào ONTA kiểm tra được. Bài vẫn cần người đọc lại toàn bộ.</p>}
        <small>Chỉ liệt kê điều ONTA kiểm tra được, không phải điểm số của bài.</small>
      </section>

      <div className="ps-outline">
        <div className="ps-outline-h"><b>Dàn ý báo cáo</b><span>{isLeader ? "Chọn phần đưa vào bản ghép và sắp thứ tự. Phần viết trong Bàn làm bài được ghép nguyên văn." : "Thứ tự do nhóm trưởng sắp xếp."}</span></div>
        {sections.map((t, i) => (
          <div key={t.id} className="ps-sec">
            {isLeader && <input type="checkbox" className="ps-pick" checked={!skip.includes(t.id)} onChange={() => setSkip(s => (s.includes(t.id) ? s.filter(x => x !== t.id) : [...s, t.id]))} aria-label={`Đưa ${t.title} vào bản ghép`} />}
            <span className="rq-n">{i + 1}</span>
            <span className="ps-sec-t"><b>{t.title}</b><small>{name(t.assigneeId)} · {drafts[t.id]?.text ? "có nội dung trong ONTA" : link(t) ? "bài ở link ngoài" : "chưa có bài"}</small></span>
            <StatusBadge task={t} />
            {link(t) && <a className="ps-link" href={link(t)} target="_blank" rel="noreferrer">Bài nộp ↗</a>}
            {isLeader && <span className="ps-move"><button disabled={i === 0} onClick={() => move(t.id, -1)} aria-label="Đưa lên">↑</button><button disabled={i === sections.length - 1} onClick={() => move(t.id, 1)} aria-label="Đưa xuống">↓</button></span>}
          </div>
        ))}
        {!sections.length && <div className="pt-empty">Nhóm chưa có phần việc nào.</div>}
      </div>
      </details>
      <p className="pt-foot">Ghép bài ra Word: ghép nguyên văn phần viết trong ONTA, đánh số lại trích dẫn; bài ở link ngoài cần dán tay. Kiểm tra sẵn sàng nộp là kiểm tra tự động theo dữ liệu nhóm; ONTA AI chỉ gợi ý, không tự sửa bài.</p>
    </div>
  );
}
