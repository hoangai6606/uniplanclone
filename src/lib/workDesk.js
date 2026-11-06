// Bàn làm bài: tự kiểm tra phần bài trước khi gửi duyệt. Chạy bằng quy tắc, không AI, có test.
// Chỉ có 3 kết quả và không chấm điểm: ONTA biết bài thiếu gì, không biết bài hay tới đâu.
import { queryTerms, reviewDocument } from "./docTools.js";

export const VERDICT = {
  ready: { label: "Sẵn sàng gửi duyệt", text: "Không thấy thiếu sót về hình thức. Nội dung và lập luận vẫn do bạn chịu trách nhiệm." },
  need: { label: "Cần bổ sung", text: "Còn phần chưa xong, xử lý các mục bên dưới rồi kiểm tra lại." },
  check: { label: "Cần người kiểm tra", text: "ONTA không tự xác định được, bạn hoặc nhóm trưởng cần xem lại các mục bên dưới." }
};

export const MIN_WORDS = 80;
const PLACEHOLDER = /bổ sung sau|viết sau|cập nhật sau|làm sau|sửa sau|\btodo\b|\bxxx\b|\[\s*cần[^\]]*\]|\.{3,}\s*$/gimu;
const FIGURE = /\d+(?:[.,]\d+)?\s*(?:%|phần trăm|tỷ|triệu|nghìn|người|phiếu|lần)/iu;
const CITE = /\[(\d+)\]/g;

/** Các ghi chú dang dở còn trong bài, không trùng lặp. */
export const draftNotes = text => [...new Set((String(text || "").match(PLACEHOLDER) || []).map(n => n.trim()))];

const wordCount = s => (String(s).match(/[\p{L}\p{N}]+/gu) || []).length;
const sentences = s => String(s).split(/\n+/).flatMap(l => l.match(/.+?(?:[.!?…]+(?=\s|$)|$)/g) || []).map(x => x.trim()).filter(Boolean);
const clip = (s, n = 70) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** Câu hỏi đã có nội dung trả lời chưa: bài chứa từ một nửa từ khoá của câu hỏi. Chỉ là dấu hiệu, không phải đánh giá. */
export function answered(question, text) {
  const terms = queryTerms(question);
  if (!terms.length) return true;
  const words = new Set((String(text).normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).flatMap(w => [w, w.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d")]));
  return terms.filter(t => words.has(t)).length >= Math.ceil(terms.length / 2);
}

/** @returns {{ verdict: "ready"|"need"|"check", checks: Array<{ ok: boolean, level: "need"|"check"|"info", label: string, detail?: string }>, words: number }} */
export function reviewPart({ text = "", questions = [], sources = [], checklist = [] }) {
  const checks = [];
  // label: câu khi đạt; problem: câu khi chưa đạt, để không đọc ngược nghĩa
  const add = (ok, level, label, detail, problem) => checks.push({ ok, level, label, detail, problem: problem || label });
  const words = wordCount(text);

  add(words >= MIN_WORDS, "need", `Có nội dung (${words} từ)`, words < MIN_WORDS ? `Dưới ${MIN_WORDS} từ, phần bài có vẻ còn quá ngắn.` : "", `Bài còn quá ngắn (${words} từ)`);
  const open = checklist.filter(c => !c.done);
  add(!open.length, "need", "Hoàn thành các đầu mục đã xác nhận", open.length ? `Còn: ${open.map(c => c.text).join("; ")}` : "", "Còn đầu mục chưa xong");
  const missed = questions.filter(q => !answered(q, text));
  if (questions.length) add(!missed.length, "need", "Trả lời các câu hỏi của phần bài", missed.length ? `Chưa thấy nội dung về: ${missed.join("; ")}` : "", "Chưa trả lời đủ câu hỏi của phần bài");
  const notes = draftNotes(text);
  add(!notes.length, "need", "Không còn ghi chú dang dở", notes.length ? `Còn “${notes.slice(0, 3).join("”, “")}”` : "", "Còn ghi chú dang dở");

  const cited = [...text.matchAll(CITE)].map(m => Number(m[1]));
  const ghost = [...new Set(cited.filter(n => n < 1 || n > sources.length))];
  add(!ghost.length, "check", "Trích dẫn khớp danh sách nguồn", ghost.length ? `Không có nguồn số ${ghost.join(", ")}.` : "", "Trích dẫn không khớp danh sách nguồn");
  // Trích dẫn thường đặt cuối đoạn nên một câu có số được tính là có nguồn nếu 2 câu kế tiếp có ghi nguồn
  const parts = sentences(text);
  const uncited = parts.filter((s, i) => FIGURE.test(s) && !parts.slice(i, i + 3).some(x => /\[\d+\]/.test(x)));
  add(!uncited.length, "check", "Số liệu có nguồn", uncited.length ? `${uncited.length} câu có số liệu chưa ghi nguồn, ví dụ: “${clip(uncited[0])}”` : "", "Số liệu chưa có nguồn");
  const weak = sources.filter(s => !s.url && !s.libraryDocId);
  add(!weak.length, "check", "Nguồn mở lại được", weak.length ? `Thiếu đường dẫn: ${weak.map(s => s.title).join("; ")}` : "", "Nguồn chưa mở lại được");
  const unused = sources.filter((_, i) => !cited.includes(i + 1));
  if (sources.length) add(!unused.length, "info", "Dùng hết nguồn đã lưu", unused.length ? `Chưa dùng trong bài: ${unused.map(s => s.title).join("; ")}` : "", "Có nguồn chưa dùng");
  const fixes = reviewDocument(text).filter(i => i.fix !== null).length;
  add(!fixes, "info", "Trình bày", fixes ? `${fixes} lỗi nhỏ về dấu câu, viết tắt. Mở Sửa tài liệu trong Thư viện để rà.` : "");

  const fail = checks.filter(c => !c.ok);
  const verdict = fail.some(c => c.level === "need") ? "need" : fail.some(c => c.level === "check") ? "check" : "ready";
  return { verdict, checks, words };
}

/** Chèn đoạn vào vị trí con trỏ, cách đoạn trước một khoảng trắng. */
export function insertAt(text, at, snippet) {
  const pos = at == null ? text.length : at;
  const before = text.slice(0, pos);
  const glue = before && !/\s$/.test(before) ? " " : "";
  return { text: `${before}${glue}${snippet}${text.slice(pos)}`, cursor: pos + glue.length + snippet.length };
}
