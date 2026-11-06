// Pro – Hoàn thiện bài nhóm: nhận xét trước khi duyệt, bàn giao cứu bài, góp ý thành việc sửa, ghép bài và bảng lỗi cuối.
// Hàm thuần, không AI: chỉ nói điều dữ liệu cho thấy, không chấm điểm bài.
import { searchLibrary } from "./docTools.js";
import { plainDraft } from "./workDesk.js";
import { reviewPart, answered, draftNotes, VERDICT } from "./workDesk.js";

const hasText = d => Boolean(String(d?.text || "").trim());
const wordsOf = s => (String(s || "").match(/[\p{L}\p{N}]+/gu) || []).length;

/** Việc phát sinh để sửa, không phải một phần của bài. */
export const isFixTask = t => /^(Bổ sung|Sửa theo góp ý|Cập nhật số liệu):/.test(String(t.title || ""));

/** Quality Gate: bản nhận xét cho nhóm trưởng trước khi duyệt, kèm câu có thể đưa thẳng vào yêu cầu sửa. */
export function reviewNotes(task, draft) {
  if (!hasText(draft)) return { available: false, notes: [], verdict: null };
  const r = reviewPart({ text: draft.text, questions: draft.questions, sources: draft.sources, checklist: task.checklist || [] });
  const notes = r.checks.filter(c => !c.ok && c.level !== "info").map(c => ({ key: c.label, label: c.problem, detail: c.detail }));
  if (!answered(task.title, draft.text)) notes.unshift({ label: "Đúng phạm vi", detail: `Bài ít nhắc tới nội dung của “${task.title}”, nên xem có viết đúng phần được giao không.` });
  return { available: true, notes, verdict: VERDICT[r.verdict].label, words: r.words };
}

/** Rescue Handover: đóng gói những gì đang có. Không có dữ liệu thì nói rõ, không giả vờ khôi phục được. */
export function handoverPack({ task, draft, reqs = [] }) {
  const requirements = [task.expectedOutput, ...reqs.filter(r => r.taskId === task.id).map(r => r.text)].filter(Boolean);
  const openItems = (task.checklist || []).filter(c => !c.done).map(c => c.text);
  const links = (task.handoffs || []).filter(h => h.url).map(h => h.url);
  const sources = draft?.sources || [];
  const questions = draft?.questions || [];
  const words = wordsOf(draft?.text);
  const unanswered = questions.filter(q => !answered(q, draft?.text || ""));
  const missing = [];
  if (!words) missing.push("Chưa có bản nháp trong ONTA.");
  if (!sources.length) missing.push("Chưa có nguồn nào được lưu.");
  if (!requirements.length) missing.push("Chưa ghi đầu ra hay yêu cầu cho phần này.");
  unanswered.forEach(q => missing.push(`Chưa thấy nội dung về: ${q}`));
  draftNotes(draft?.text).forEach(n => missing.push(`Bản nháp còn ghi chú dang dở: “${n}”`));
  openItems.forEach(x => missing.push(`Đầu mục chưa xong: ${x}`));
  const steps = [];
  if (requirements.length) steps.push("Đọc yêu cầu của phần này");
  if (words) steps.push(`Đọc bản nháp ${words} từ trong Bàn làm bài rồi viết tiếp`); else if (links.length) steps.push("Mở bài nộp cũ để lấy lại nội dung"); else steps.push("Bắt đầu từ đầu trong Bàn làm bài");
  if (sources.length) steps.push(`Dùng lại ${sources.length} nguồn đã lưu`);
  if (unanswered.length) steps.push("Ưu tiên các nội dung còn thiếu");
  return { requirements, openItems, links, sources, questions, words, missing, steps, empty: !words && !links.length && !sources.length };
}

/** Tách góp ý theo dòng, dấu chấm phẩy, dấu phẩy. Giữ nguyên chữ gốc. */
export function splitFeedback(text) {
  return String(text || "").split(/\r?\n|;|,(?=\s)/).map(s => s.replace(/^\s*(?:[-*•+–]|\d{1,2}[.)])\s*/, "").trim()).filter(s => s.length >= 4);
}

/** Tìm phần bài có thể liên quan. Không đủ dấu hiệu thì trả null để nhóm trưởng tự chọn. */
export function matchFeedback(item, tasks, drafts = {}) {
  const docs = tasks.filter(t => !isFixTask(t)).map(t => ({ id: t.id, title: t.title, text: `${t.title}\n${drafts[t.id]?.text || ""}` }));
  const hit = searchLibrary(docs, item, { limit: 1 }).hits[0];
  if (!hit) return null;
  return { taskId: hit.docId, excerpt: hit.text === hit.title ? "" : hit.text.slice(0, 220) };
}

/** So hai bản theo đoạn: thành viên đã đổi bao nhiêu sau góp ý. */
export function compareVersions(before = "", after = "") {
  const paras = s => String(s).split(/\n+/).map(x => x.trim()).filter(Boolean);
  const a = paras(before), b = paras(after);
  const added = b.filter(p => !a.includes(p)).length;
  const removed = a.filter(p => !b.includes(p)).length;
  return { added, removed, changed: added + removed > 0 };
}

/** Final Delivery: ghép các phần theo thứ tự, đánh số lại trích dẫn thành một danh sách nguồn chung, không đổi bài gốc. */
export function mergeParts(sections, drafts = {}) {
  const sources = [];
  const indexOf = s => {
    const key = (s.url || s.title || "").toLowerCase();
    let i = sources.findIndex(x => (x.url || x.title || "").toLowerCase() === key);
    if (i < 0) { sources.push(s); i = sources.length - 1; }
    return i + 1;
  };
  const parts = sections.map(task => {
    const d = drafts[task.id];
    if (!hasText(d)) return { task, text: "" };
    const list = d.sources || [];
    const text = plainDraft(d.text).replace(/\[(\d+)\]/g, (whole, n) => { const s = list[Number(n) - 1]; return s ? `[${indexOf(s)}]` : whole; });
    return { task, text };
  });
  return { parts, sources };
}

/** Bảng lỗi cuối: chỉ đếm điều kiểm tra được, không suy ra điểm số. */
export function finalIssues({ sections, drafts = {}, reqs = [] }) {
  const rows = [];
  const add = (kind, where, note) => rows.push({ kind, where, note });
  for (const r of reqs.filter(q => q.status !== "ok")) add("Yêu cầu chưa có bằng chứng", r.text, r.status === "missing" ? "Còn thiếu" : r.status === "review" ? "Cần xem lại" : "Chưa kiểm");
  for (const t of sections) {
    const d = drafts[t.id];
    if (t.status !== "approved") add("Phần chưa duyệt", t.title, "Chưa được nhóm trưởng duyệt");
    if (!hasText(d)) add("Cần kiểm tra thủ công", t.title, (t.handoffs || []).some(h => h.url) ? "Bài nằm ở link ngoài, ONTA không đọc được, cần dán tay vào bản Word" : "Không có nội dung trong ONTA");
    else for (const n of reviewNotes(t, d).notes) if (n.key !== "Hoàn thành các đầu mục đã xác nhận") add(n.key === "Nguồn mở lại được" ? "Nguồn thiếu thông tin" : "Cần kiểm tra thủ công", t.title, n.detail);
  }
  const okReqs = reqs.filter(q => q.status === "ok").length;
  return { rows, evidence: reqs.length ? `${okReqs}/${reqs.length} yêu cầu đã có bằng chứng` : "Chưa nhập đề bài để đối chiếu", approved: `${sections.filter(t => t.status === "approved").length}/${sections.length} phần đã duyệt` };
}
