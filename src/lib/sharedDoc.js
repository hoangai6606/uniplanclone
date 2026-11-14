// Tài liệu chung của bài nhóm (Free): mỗi phần trong tài liệu = một việc được giao.
// Nội dung từng phần lưu ở projects/{pid}/drafts/{taskId}; cấu trúc tài liệu ở project.doc.
// Hàm thuần: mẫu đề tài, quyền, đếm chữ, xuất Word (.doc) và Excel (.xls).
import { plainDraft } from "./workDesk.js";

/** Mẫu cấu trúc theo loại bài. Nhóm trưởng sửa được tên phần, thêm / bớt trước khi tạo. */
export const DOC_TEMPLATES = {
  essay: { label: "Tiểu luận", sections: ["Lời mở đầu", "Chương 1. Cơ sở lý thuyết", "Chương 2. Thực trạng", "Chương 3. Giải pháp và đề xuất", "Kết luận", "Tài liệu tham khảo"] },
  report: { label: "Báo cáo nghiên cứu", sections: ["1. Giới thiệu", "2. Tổng quan tài liệu", "3. Phương pháp nghiên cứu", "4. Kết quả", "5. Thảo luận", "6. Kết luận và kiến nghị", "Tài liệu tham khảo"] },
  slides: { label: "Thuyết trình", sections: ["Mở đầu và giới thiệu vấn đề", "Nội dung chính 1", "Nội dung chính 2", "Nội dung chính 3", "Kết luận và hỏi đáp"] },
  blank: { label: "Tự tạo", sections: ["Phần 1"] }
};

/** Quyền trong tài liệu chung do nhóm trưởng cấp. Mặc định: viết phần được giao, xem cả bài. */
export const DOC_ROLES = {
  edit: { label: "Biên tập", hint: "Sửa được mọi phần (hỗ trợ nhóm trưởng)" },
  write: { label: "Viết phần được giao", hint: "Chỉ sửa phần của mình, xem cả bài" },
  view: { label: "Chỉ xem", hint: "Xem cả bài, không sửa" }
};
export function docRoleOf(project, userId) {
  if (project.leaderId === userId) return "lead";
  return project.doc?.roles?.[userId] || "write";
}
/** Ai được sửa phần (việc) này: nhóm trưởng, biên tập, hoặc người được giao (trừ khi bị đặt Chỉ xem). */
export function canEditSection(project, task, userId) {
  const r = docRoleOf(project, userId);
  if (r === "lead" || r === "edit") return true;
  if (r === "view") return false;
  return task.assigneeId === userId || task.assigneeId === "all";
}
/** Các phần của tài liệu theo đúng thứ tự, bỏ phần đã bị xoá việc. */
export function docSections(project, tasks) {
  return (project.doc?.sections || []).map(s => ({ ...s, task: tasks.find(t => t.id === s.taskId) })).filter(s => s.task);
}

export const wordCount = text => (plainDraft(text || "").trim().match(/\S+/g) || []).length;

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const paras = text => plainDraft(text || "").split(/\n+/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join("");

/**
 * Tài liệu Word (.doc – HTML mà Word mở và lưu lại thành .docx được): bìa, mục lục, từng phần.
 * opts.approvedOnly: chỉ lấy bản đã gửi duyệt và được duyệt (snapshot), không lấy bản đang sửa.
 */
export function buildDocWord({ project, sections, drafts, members = {}, approvedOnly = false }) {
  const doc = project.doc || {};
  const body = sections.map((s, i) => {
    const snap = (s.task.handoffs || []).filter(h => h.snapshot).slice(-1)[0]?.snapshot;
    const text = approvedOnly ? (s.task.status === "approved" ? snap?.text || drafts[s.taskId]?.text : "") : drafts[s.taskId]?.text;
    return `<h2>${esc(s.title)}</h2>${text ? paras(text) : `<p class="hint">[Phần ${i + 1} chưa có nội dung${approvedOnly ? " được duyệt" : ""}]</p>`}`;
  }).join("");
  const who = Object.values(members).map(m => esc(m.name)).join(", ");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(doc.title || project.name)}</title>
<style>body{font-family:"Times New Roman",serif;font-size:13pt;line-height:1.5}h1{text-align:center;font-size:20pt;margin-top:120pt}h2{font-size:15pt;margin-top:18pt}.cover{text-align:center;page-break-after:always}.toc{page-break-after:always}p{text-align:justify;margin:0 0 8pt}.hint{color:#888;font-style:italic}</style></head><body>
<div class="cover"><h1>${esc(doc.title || project.name)}</h1>${project.course ? `<p>Môn: ${esc(project.course)}</p>` : ""}<p>Nhóm: ${esc(project.name)}</p>${who ? `<p>Thành viên: ${who}</p>` : ""}${project.deadline ? `<p>Hạn nộp: ${esc(project.deadline.split("-").reverse().join("/"))}</p>` : ""}</div>
<div class="toc"><h2>MỤC LỤC</h2><ol>${sections.map(s => `<li>${esc(s.title)}</li>`).join("")}</ol></div>
${body}</body></html>`;
}

/** Bảng phân công & tiến độ cho Excel (.xls – bảng HTML mà Excel mở được). */
export function buildDocSheet({ project, sections, drafts, nameOf, statusOf }) {
  const rows = sections.map((s, i) => {
    const t = s.task, d = drafts[s.taskId];
    const last = (t.handoffs || []).filter(h => h.snapshot || !h.draft).slice(-1)[0];
    return `<tr><td>${i + 1}</td><td>${esc(s.title)}</td><td>${esc(nameOf(t.assigneeId))}</td><td>${esc(t.dueDate || "")}</td><td>${esc(statusOf(t))}</td><td>${wordCount(d?.text)}</td><td>${esc(d?.updatedAt ? d.updatedAt.slice(0, 16).replace("T", " ") : "")}</td><td>${esc(last?.at ? last.at.slice(0, 16).replace("T", " ") : "")}</td></tr>`;
  }).join("");
  return `<html><head><meta charset="utf-8"></head><body><table border="1">
<tr><th colspan="8">${esc(project.doc?.title || project.name)} – phân công và tiến độ</th></tr>
<tr><th>STT</th><th>Phần</th><th>Người phụ trách</th><th>Hạn</th><th>Trạng thái</th><th>Số chữ</th><th>Sửa lần cuối</th><th>Gửi duyệt lần cuối</th></tr>
${rows}</table></body></html>`;
}
