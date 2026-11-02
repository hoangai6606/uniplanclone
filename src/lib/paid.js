// Hàm thuần cho tính năng trả phí (Study Engine, Requirement Checker) – không phụ thuộc trình duyệt, có test.
export const LETTERS = ["A", "B", "C", "D"];

/** Tách đề bài / rubric thành từng yêu cầu: mỗi dòng một yêu cầu, bỏ ký hiệu đầu dòng và số thứ tự. */
export function splitRequirements(text) {
  return String(text || "").split(/\r?\n/)
    .map(l => l.replace(/^\s*(?:[-*•+–]|\(?\d{1,2}[.)]|[a-zA-Z][.)])\s*/, "").trim())
    .filter(l => l.length >= 4);
}

/** Một dòng nhập nhanh: Chủ đề | Câu hỏi | A | B | C | D | Đáp án (A–D) | Giải thích | Nguồn */
export function parseQuestionLine(line) {
  const p = line.split("|").map(x => x.trim());
  if (p.length < 5) return null;
  const [topic, q, ...rest] = p;
  const ansIdx = rest.findIndex(x => /^[A-Da-d]$/.test(x));
  if (ansIdx < 2) return null;
  const options = rest.slice(0, ansIdx).filter(Boolean).slice(0, 4);
  const answer = LETTERS.indexOf(rest[ansIdx].toUpperCase());
  if (!topic || !q || options.length < 2 || answer >= options.length) return null;
  return { topic, q, options, answer, explain: rest[ansIdx + 1] || "", source: rest[ansIdx + 2] || "" };
}

/** Mức thành thạo theo chủ đề từ kết quả riêng của một người. */
export function topicMastery(questions, stats) {
  const by = {};
  for (const q of questions) {
    const t = (by[q.topic] ||= { topic: q.topic, total: 0, seen: 0, right: 0, wrong: 0, lastWrong: 0 });
    t.total++;
    const s = stats[q.id];
    if (s) { t.seen++; t.right += s.right || 0; t.wrong += s.wrong || 0; if (s.last === "wrong") t.lastWrong++; }
  }
  return Object.values(by).map(t => {
    const acc = t.right + t.wrong ? t.right / (t.right + t.wrong) : null;
    const level = acc === null ? "new" : acc >= 0.8 && !t.lastWrong ? "good" : acc >= 0.6 ? "mid" : "weak";
    return { ...t, acc, level };
  }).sort((a, b) => (a.acc ?? 2) - (b.acc ?? 2));
}
