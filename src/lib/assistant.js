// Trợ lý ONTA – chạy bằng quy tắc trên CHÍNH dữ liệu của nhóm (đề tài, tên phần, nội dung đã viết, nguồn đã lưu,
// yêu cầu đề bài). Không gọi AI, không bịa nguồn, không trả lời ngoài phạm vi: không hiểu thì nói không hiểu.
import { plainDraft, apaEntry } from "./workDesk.js";

// ---------- Xử lý chữ tiếng Việt ----------
export const fold = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
const STOP = new Set(("va cua la cac nhung mot trong cho voi duoc khi tu ve den theo nay do thi ma de co khong da se dang cung nhu hon rat bi boi tai sao nao gi phan chuong muc bai "
  + "the and of to in for on with is are a an by as at from this that be or").split(" "));
// Giữ nguyên dấu tiếng Việt khi so nội dung ("trạng" ≠ "trang"); câu gõ không dấu thì so theo dạng bỏ dấu
const hasMarks = t => /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(String(t || ""));
export function terms(text, keep = false) {
  const toks = String(text || "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  return [...new Set(toks.filter(w => w.length > 1 && !STOP.has(fold(w))).map(w => (keep ? w : fold(w))))];
}
/** Tỷ lệ từ khoá của `a` xuất hiện trong `b` (0..1). Cả hai có dấu thì so có dấu. */
export function overlap(a, b) {
  const keep = hasMarks(a) && hasMarks(b);
  const ta = terms(a, keep); if (!ta.length) return 0;
  const tb = new Set(terms(b, keep));
  return ta.filter(w => tb.has(w)).length / ta.length;
}
const sentences = text => plainDraft(text || "").replace(/\s+/g, " ").split(/(?<=[.!?…])\s+(?=[A-ZÀ-Ỹ0-9"“(])/u).map(s => s.trim()).filter(s => s.length > 15);
export const words = text => (plainDraft(text || "").trim().match(/\S+/g) || []).length;

/** Chủ đề của bài: bỏ các tiền tố "Tiểu luận", "Báo cáo"... */
export function topicOf(docTitle = "") {
  return String(docTitle).replace(/^(tiểu luận|báo cáo( nghiên cứu)?|bài tập nhóm|đồ án|thuyết trình|đề tài)\s*[:\-–]?\s*/i, "").trim() || docTitle;
}
/** Bỏ số thứ tự ở đầu tên phần: "Chương 1. Cơ sở lý thuyết" → "Cơ sở lý thuyết". */
const bare = t => String(t).replace(/^(chương|phần|mục)?\s*[\dIVX.]+\s*[.:)\-–]?\s*/i, "").trim();

// ---------- PLUS: gợi ý dàn ý theo loại phần + chủ đề + yêu cầu liên quan ----------
const KINDS = [
  [/mở đầu|giới thiệu|đặt vấn đề/i, t => [`Bối cảnh và lý do chọn đề tài “${t}”`, `Mục tiêu nghiên cứu của bài`, `Đối tượng và phạm vi nghiên cứu`, `Phương pháp thực hiện`, `Bố cục của bài`]],
  [/lý thuyết|tổng quan|khái niệm|cơ sở/i, t => [`Các khái niệm chính liên quan đến ${t}`, `Đặc điểm và vai trò`, `Các mô hình / lý thuyết liên quan`, `Những nghiên cứu trước về ${t}`, `Khung phân tích sử dụng trong bài`]],
  [/thực trạng|phân tích|hiện trạng|kết quả/i, t => [`Tổng quan tình hình ${t} hiện nay`, `Số liệu và dẫn chứng chính (ghi rõ nguồn)`, `Điểm mạnh / kết quả đạt được`, `Hạn chế, tồn tại`, `Nguyên nhân của hạn chế`]],
  [/giải pháp|đề xuất|kiến nghị/i, t => [`Định hướng chung cho ${t}`, `Giải pháp 1 – nội dung và cách thực hiện`, `Giải pháp 2 – nội dung và cách thực hiện`, `Điều kiện để thực hiện giải pháp`, `Kiến nghị với các bên liên quan`]],
  [/phương pháp/i, t => [`Thiết kế nghiên cứu`, `Dữ liệu sử dụng và cách thu thập`, `Phương pháp phân tích`, `Giới hạn của phương pháp`]],
  [/thảo luận/i, t => [`Ý nghĩa của kết quả đối với ${t}`, `So sánh với các nghiên cứu trước`, `Hạn chế của nghiên cứu`]],
  [/kết luận/i, t => [`Tóm tắt kết quả chính về ${t}`, `Trả lời mục tiêu đặt ra ở phần mở đầu`, `Hạn chế và hướng phát triển`]],
  [/tham khảo/i, () => [`Liệt kê nguồn đã trích dẫn trong bài (định dạng APA)`, `Sắp xếp theo thứ tự chữ cái tên tác giả`]]
];
export function suggestOutline({ docTitle = "", sectionTitle = "", requirements = [] }) {
  const topic = topicOf(docTitle);
  const name = bare(sectionTitle);
  const kind = KINDS.find(([re]) => re.test(sectionTitle));
  const base = kind ? kind[1](topic) : [`Khái quát về ${name}`, `Nội dung chính của ${name} trong bối cảnh ${topic}`, `Dẫn chứng / ví dụ minh hoạ (ghi rõ nguồn)`, `Đánh giá và liên hệ với đề tài`];
  // Yêu cầu đề bài có từ khoá trùng tên phần → đưa vào dàn ý để không bỏ sót
  const fromReq = requirements.map(r => r.text || r).filter(r => overlap(name, r) >= 0.5 || overlap(r, name) >= 0.4).map(r => `Đáp ứng yêu cầu đề bài: ${r}`);
  return { points: [...base, ...fromReq], basedOn: { topic, section: name, requirements: fromReq.length, kind: kind ? "theo loại phần" : "khung chung" } };
}
export const outlineText = points => points.map((p, i) => `${i + 1}. ${p}\n[Viết ý này…]`).join("\n\n");

// ---------- PLUS: khung bản nháp – CHỈ dùng trích đoạn từ nguồn nhóm đã lưu, không viết thay ----------
export function draftFrame({ points = [], sources = [] }) {
  const used = [];
  const blocks = points.map(pt => {
    const ranked = sources.map((s, i) => ({ s, i, score: overlap(pt, `${s.title} ${s.excerpt || s.text || ""}`) })).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
    const best = ranked[0];
    if (!best) return { point: pt, text: `${pt}\n[Chưa có nguồn phù hợp cho ý này – thêm nguồn ở mục Nguồn tài liệu rồi tạo lại.]`, source: null };
    if (!used.includes(best.i)) used.push(best.i);
    const n = used.indexOf(best.i) + 1;
    const quote = String(best.s.excerpt || best.s.text || "").replace(/\s+/g, " ").slice(0, 220);
    return { point: pt, source: best.s, text: `${pt}\nTheo ${best.s.origin || best.s.title}, “${quote}${quote.length >= 220 ? "…" : ""}” [${n}].\n[Diễn giải lại bằng lời của bạn và liên hệ với đề tài.]` };
  });
  return { text: blocks.map(b => b.text).join("\n\n"), covered: blocks.filter(b => b.source).length, missing: blocks.filter(b => !b.source).map(b => b.point), sources: used.map(i => sources[i]) };
}

// ---------- PLUS: tóm tắt trích đoạn (chọn câu quan trọng nhất trong chính bài) ----------
export function summarize(text, max = 3) {
  const list = sentences(text);
  if (list.length <= max) return list;
  const freq = {};
  terms(text).forEach(w => { freq[w] = 0; });
  list.forEach(s => terms(s).forEach(w => { freq[w] = (freq[w] || 0) + 1; }));
  const scored = list.map((s, i) => ({ s, i, score: terms(s).reduce((a, w) => a + (freq[w] || 0), 0) / Math.sqrt(terms(s).length || 1) + (i === 0 ? 1 : 0) }));
  return scored.sort((a, b) => b.score - a.score).slice(0, max).sort((a, b) => a.i - b.i).map(x => x.s);
}

// ---------- PLUS: tự kiểm tra phần bài ----------
export function selfCheck({ text = "", points = [], requirements = [], sources = [], minWords = 150 }) {
  const w = words(text);
  const plain = plainDraft(text);
  const cites = (plain.match(/\[\d+\]/g) || []).length;
  const longS = sentences(text).filter(s => s.split(/\s+/).length > 45).length;
  const missPts = points.filter(p => overlap(p.replace(/^Đáp ứng yêu cầu đề bài:\s*/, ""), plain) < 0.34);
  const missReq = requirements.map(r => r.text || r).filter(r => overlap(r, plain) < 0.34);
  const placeholders = (plain.match(/\[(Viết ý này|Chưa có nguồn|Diễn giải lại)[^\]]*\]/g) || []).length;
  const items = [
    { ok: w >= minWords, label: `Độ dài: ${w} chữ`, tip: w >= minWords ? "Đủ độ dài tối thiểu." : `Cần thêm khoảng ${minWords - w} chữ.` },
    { ok: !placeholders, label: "Không còn chỗ để trống", tip: placeholders ? `Còn ${placeholders} chỗ [Viết ý này…]/[Diễn giải lại…] chưa hoàn thành.` : "Đã viết hết các ý." },
    { ok: !missPts.length, label: "Bám dàn ý", tip: missPts.length ? `Chưa thấy ý: ${missPts.slice(0, 3).join("; ")}` : (points.length ? "Đã nhắc đến các ý trong dàn ý." : "Chưa có dàn ý để đối chiếu.") },
    { ok: !sources.length || cites > 0, label: "Có trích dẫn", tip: sources.length ? (cites ? `${cites} chỗ trích dẫn.` : "Có nguồn nhưng chưa chèn trích dẫn [n] vào bài.") : "Chưa lưu nguồn nào cho phần này." },
    { ok: !longS, label: "Câu dễ đọc", tip: longS ? `${longS} câu dài hơn 45 chữ – nên tách.` : "Không có câu quá dài." },
    { ok: !missReq.length, label: "Đáp ứng yêu cầu liên quan", tip: missReq.length ? `Chưa thấy: ${missReq.slice(0, 2).join("; ")}` : (requirements.length ? "Đã nhắc đến các yêu cầu liên quan." : "Chưa có yêu cầu đề bài để đối chiếu.") }
  ];
  return { items, score: items.filter(x => x.ok).length, total: items.length };
}

// ---------- PRO: đối chiếu yêu cầu đề bài với cả bài ----------
export function coverage(requirements = [], sections = [], drafts = {}) {
  return requirements.map(r => {
    const req = r.text || r;
    const best = sections.map(s => ({ s, score: overlap(req, `${s.title}\n${drafts[s.taskId]?.text || ""}`) })).sort((a, b) => b.score - a.score)[0];
    const score = best?.score || 0;
    return { requirement: req, section: score > 0 ? best.s : null, score, status: score >= 0.6 ? "ok" : score >= 0.3 ? "partial" : "missing" };
  });
}

// ---------- PRO: hồ sơ bàn giao tự tổng hợp từ dữ liệu có sẵn ----------
export function handoverBrief({ task, draft, points = [], requirements = [] }) {
  const text = draft?.text || "";
  const plain = plainDraft(text);
  const doneP = points.filter(p => overlap(p, plain) >= 0.34);
  const missP = points.filter(p => !doneP.includes(p));
  const missR = requirements.map(r => r.text || r).filter(r => overlap(r, plain) < 0.34);
  const srcs = draft?.sources || [];
  return {
    done: text.trim() ? `Đã viết ${words(text)} chữ.${doneP.length ? ` Đã có các ý: ${doneP.join("; ")}.` : ""} Tóm tắt: ${summarize(text, 2).join(" ") || "(chưa đủ câu để tóm tắt)"}` : "Chưa có nội dung.",
    missing: [...missP.map(p => `Ý còn thiếu: ${p}`), ...missR.map(r => `Yêu cầu chưa đáp ứng: ${r}`)].join("\n") || "Không phát hiện phần thiếu so với dàn ý / yêu cầu.",
    sources: srcs.map(apaEntry),
    task: task.title
  };
}

// ---------- Hỏi ONTA: trả lời câu hỏi về bài nhóm từ dữ liệu thật; không hiểu thì nói rõ ----------
export const ASK_EXAMPLES = ["Phần nào chưa xong?", "Ai đang trễ hạn?", "Hạn nộp bài là khi nào?", "Phần của tôi là gì?", "Bài còn thiếu yêu cầu nào?", "Tóm tắt phần Kết luận", "Ai viết phần Chương 2?", "Làm sao để gửi duyệt?"];
const HOWTO = [
  [/gui duyet|nop/, "Mở phần bài của bạn trong tài liệu chung → viết xong → bấm “Gửi duyệt phần này”. ONTA lưu đúng bản đã gửi để nhóm trưởng duyệt."],
  [/kho khan|ho tro|rescue|cuu/, "Trong phần bài hoặc trang nhiệm vụ, bấm “Báo khó khăn / Tôi đang gặp khó khăn”, chọn nguyên nhân. Nhóm trưởng sẽ hỗ trợ hoặc điều phối."],
  [/xuat|word|excel|tai ve/, "Trong tài liệu chung bấm “Xuất file” → chọn Word (bản đang viết / chỉ phần đã duyệt) hoặc Excel (phân công & tiến độ)."],
  [/moi|them thanh vien|ma nhom/, "Nhóm trưởng vào trang nhóm → Thành viên → sao chép mã mời 6 ký tự gửi cho bạn."],
  [/quyen|chi xem|bien tap/, "Nhóm trưởng mở tài liệu chung → tab “Phân công & quyền” → chọn Biên tập / Viết phần được giao / Chỉ xem cho từng người."],
  [/trich dan|nguon|apa/, "Trong phần bài của bạn mở “Trợ lý Plus” → Nguồn tài liệu: lưu nguồn rồi bấm “Chèn trích dẫn”, ONTA tạo trích dẫn APA từ thông tin bạn nhập."]
];
const fmt = d => (d ? d.split("-").reverse().join("/") : "chưa đặt");
export function answer(question, ctx) {
  const q = fold(question).replace(/[?.!]/g, " ").trim();
  const { project, sections = [], drafts = {}, me, requirements = [], today = new Date().toISOString().slice(0, 10), nameOf = id => id } = ctx;
  if (q.length < 3) return { kind: "unknown", text: "Bạn hỏi gì về bài nhóm? Ví dụ: “Phần nào chưa xong?”" };
  const findSec = () => sections.map(s => ({ s, score: overlap(bare(s.title), question) + overlap(question.replace(/.*(phan|phần|chương|chuong|muc|mục)\s*/i, ""), s.title) })).filter(x => x.score > 0.3).sort((a, b) => b.score - a.score)[0]?.s;
  // So khớp theo nguyên từ: "phan" không khớp "han"
  const pad = ` ${q.replace(/\s+/g, " ")} `;
  const has = (...ph) => ph.some(x => pad.includes(` ${x} `));
  const status = t => ({ todo: "chưa bắt đầu", doing: "đang viết", help: "đang cần hỗ trợ", submitted: "chờ duyệt", changes: "cần sửa", approved: "đã duyệt" }[t.status] || t.status);

  if (/^(lam sao|cach|huong dan|lam the nao)|lam sao|the nao de|cach de/.test(q)) {
    const h = HOWTO.find(([re]) => re.test(q));
    return h ? { kind: "howto", text: h[1] } : { kind: "unknown", text: "Mình chưa hiểu câu này. Mình hướng dẫn được: gửi duyệt, báo khó khăn, xuất Word/Excel, mời thành viên, cấp quyền, trích dẫn nguồn. Bạn muốn làm việc nào?" };
  }
  if (has("tom tat", "tom luoc")) {
    const s = findSec();
    if (!s) return { kind: "unknown", text: `Bạn muốn tóm tắt phần nào? Các phần: ${sections.map(x => x.title).join(", ")}.` };
    const sum = summarize(drafts[s.taskId]?.text || "", 3);
    return { kind: "summary", text: sum.length ? `Tóm tắt “${s.title}” (trích từ nội dung đã viết):\n• ${sum.join("\n• ")}` : `Phần “${s.title}” chưa có đủ nội dung để tóm tắt.`, taskId: s.taskId };
  }
  if (/^ai (viet|lam|phu trach)|ai dang (viet|lam)|nguoi (viet|phu trach)/.test(q)) {
    const s = findSec();
    return s ? { kind: "who", text: `“${s.title}” do ${nameOf(s.task.assigneeId)} phụ trách – ${status(s.task)}, hạn ${fmt(s.task.dueDate)}.`, taskId: s.taskId } : { kind: "unknown", text: `Bạn hỏi phần nào? Các phần: ${sections.map(x => x.title).join(", ")}.` };
  }
  if (has("tre", "tre han", "qua han", "cham", "cham tien do")) {
    const late = sections.filter(s => s.task.dueDate && s.task.dueDate < today && !["approved", "submitted"].includes(s.task.status));
    return { kind: "late", text: late.length ? `Đang trễ hạn:\n• ${late.map(s => `${s.title} – ${nameOf(s.task.assigneeId)} (hạn ${fmt(s.task.dueDate)}, ${status(s.task)})`).join("\n• ")}` : "Không có phần nào trễ hạn." };
  }
  if (has("han", "han nop", "han chot", "deadline", "khi nao nop", "bao gio nop", "ngay nop")) {
    const mine = sections.filter(s => s.task.assigneeId === me && s.task.status !== "approved").sort((a, b) => String(a.task.dueDate).localeCompare(String(b.task.dueDate)));
    return { kind: "deadline", text: `Hạn nộp bài nhóm: ${fmt(project.deadline)}.${mine.length ? ` Phần gần hạn nhất của bạn: “${mine[0].title}” – hạn ${fmt(mine[0].task.dueDate)}.` : ""}` };
  }
  if (has("phan cua toi", "viec cua toi", "toi phai lam", "toi can lam", "toi phai viet", "toi can viet", "toi duoc giao")) {
    const mine = sections.filter(s => s.task.assigneeId === me || s.task.assigneeId === "all");
    return { kind: "mine", text: mine.length ? `Bạn phụ trách:\n• ${mine.map(s => `${s.title} – ${status(s.task)}, hạn ${fmt(s.task.dueDate)}, ${words(drafts[s.taskId]?.text)} chữ`).join("\n• ")}` : "Bạn chưa được giao phần nào trong tài liệu chung." };
  }
  if (has("yeu cau", "rubric", "thieu gi", "con thieu")) {
    if (!requirements.length) return { kind: "req", text: "Nhóm chưa nhập yêu cầu đề bài. Nhóm trưởng (gói Pro) dán đề bài vào “Kiểm tra yêu cầu” để ONTA đối chiếu." };
    const cov = coverage(requirements, sections, drafts).filter(c => c.status !== "ok");
    return { kind: "req", text: cov.length ? `Yêu cầu chưa đáp ứng đủ:\n• ${cov.map(c => `${c.requirement}${c.status === "partial" && c.section ? ` (mới một phần, ở “${c.section.title}”)` : ""}`).join("\n• ")}` : "Bài đã nhắc đến tất cả yêu cầu đề bài." };
  }
  if (has("chua xong", "tien do", "con lai", "xong chua", "bao nhieu phan", "da duyet", "hoan thanh")) {
    const done = sections.filter(s => s.task.status === "approved");
    const rest = sections.filter(s => s.task.status !== "approved");
    return { kind: "progress", text: `Đã duyệt ${done.length}/${sections.length} phần.${rest.length ? `\nChưa xong:\n• ${rest.map(s => `${s.title} – ${nameOf(s.task.assigneeId)} (${status(s.task)})`).join("\n• ")}` : " Tất cả đã xong."}` };
  }
  if (has("bao nhieu chu", "so chu", "do dai")) {
    const total = sections.reduce((a, s) => a + words(drafts[s.taskId]?.text), 0);
    return { kind: "words", text: `Cả bài hiện có ${total} chữ:\n• ${sections.map(s => `${s.title}: ${words(drafts[s.taskId]?.text)} chữ`).join("\n• ")}` };
  }
  return { kind: "unknown", text: `Mình chỉ trả lời về bài nhóm này và chưa hiểu câu “${question.trim()}”. Bạn thử hỏi: ${ASK_EXAMPLES.slice(0, 4).map(x => `“${x}”`).join(", ")}.` };
}
