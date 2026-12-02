// ONTA AI – phương án dự phòng không dùng AI (chưa bật / hết lượt / quá tải): trả lời bằng quy tắc trên dữ liệu thật của nhóm.
import { suggestOutline, selfCheck, answer } from "./assistant.js";
import { memberName } from "./task.js";

// AI không dùng được (chưa bật / hết lượt / quá tải) → ONTA trả lời bằng quy tắc trên dữ liệu thật của nhóm
export const FALLBACK_CODES = ["quota", "not_ready", "busy"];
export const errCode = e => e?.code || (e?.status === 503 ? "busy" : "");

/** Phương án dự phòng không dùng AI: dàn ý mẫu / tự kiểm tra / hỏi đáp theo quy tắc ONTA (ghi rõ không phải AI). */
export function ruleResult(mode, { project, task, draft, reqs = [], sections = [], drafts = {}, userId, prompt }) {
  const title = task?.title || "";
  const outline = () => suggestOutline({ docTitle: project.doc?.title || project.name, sectionTitle: title, requirements: reqs });
  if (mode === "outline") return { items: outline().points.map(p => ({ heading: p, points: [] })), note: "Dàn ý mẫu theo loại phần – ONTA tạo bằng quy tắc, không phải AI." };
  if (mode === "check") {
    const c = selfCheck({ text: draft?.text || "", points: outline().points, requirements: reqs.map(r => r.text), sources: draft?.sources || [], minWords: 150 });
    return {
      completeness: Math.round((c.score / c.total) * 100),
      summary: "ONTA tự kiểm tra theo quy tắc (không phải AI): đạt " + c.score + "/" + c.total + " tiêu chí.",
      issues: c.items.filter(x => !x.ok).map(x => ({ kind: /trích dẫn/i.test(x.label) ? "source" : /dàn ý|yêu cầu/i.test(x.label) ? "missing" : "format", title: x.label, detail: x.tip, fix: x.tip })),
      strengths: c.items.filter(x => x.ok).slice(0, 2).map(x => x.label)
    };
  }
  if (mode === "chat") {
    const a = answer(prompt || "", { project, sections: sections.map(t => ({ title: t.title, taskId: t.id, task: t })), drafts, me: userId, requirements: reqs, nameOf: id => memberName(project, id) });
    // Câu hỏi về nội dung bài (không phải tiến độ nhóm): quy tắc không trả lời được – nói thẳng, không trả lời lạc đề
    if (a.kind === "unknown") return { answer: "Câu này cần ONTA AI đọc nội dung bài nên chưa trả lời được lúc này – thử lại sau ít phút.\nTrong lúc chờ, ONTA trả lời ngay được các câu về bài nhóm: “Phần nào chưa xong?”, “Ai đang trễ hạn?”, “Hạn nộp là khi nào?”, “Phần của tôi là gì?”." };
    return { answer: a.text };
  }
  return null;
}

