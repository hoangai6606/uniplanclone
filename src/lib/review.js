// F19 – Smart Review: ôn tập truy xuất ngắt quãng 1–3–7–21 ngày và Điểm làm chủ (Mastery Score).
// Chạy bằng quy tắc, không AI. Câu hỏi lấy đúng định nghĩa đã lưu ở F17, không tạo nội dung mới.
import { addDays, todayStr } from "./date.js";

export const REVIEW_OFFSETS = [1, 3, 7, 21];
export const GAINS = [25, 20, 15, 10];
export const PENALTY = 15;
export const MAX_QUESTIONS = 2;

const escapeRe = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const baseOf = node => (node?.restartAt ? String(node.restartAt).slice(0, 10) : String(node?.createdAt || "").slice(0, 10));

/** Các mốc ôn dự kiến của một khái niệm, tính từ ngày tạo (hoặc ngày ôn lại sau khi quên). */
export function reviewDates(node) {
  const base = baseOf(node);
  if (!base) return [];
  return REVIEW_OFFSETS.map(n => addDays(base, n));
}

/** Mốc ôn kế tiếp theo số lần đã ôn; null = đã hết chuỗi 4 mốc. */
export function nextDue(node) {
  const stage = Number(node?.stage) || 0;
  if (stage >= REVIEW_OFFSETS.length) return null;
  const base = baseOf(node);
  if (!base) return null;
  return addDays(base, REVIEW_OFFSETS[stage]);
}

export const isDue = (node, today = todayStr()) => {
  const due = nextDue(node);
  return Boolean(due) && due <= today;
};

/** Khái niệm cần ôn hôm nay, ưu tiên quá hạn lâu và điểm làm chủ thấp. */
export function dueNodes(nodes = [], today = todayStr(), limit = MAX_QUESTIONS) {
  return (nodes || [])
    .filter(n => n && isDue(n, today))
    .sort((a, b) => String(nextDue(a)).localeCompare(String(nextDue(b)))
      || (Number(a.mastery) || 0) - (Number(b.mastery) || 0)
      || String(a.createdAt).localeCompare(String(b.createdAt)))
    .slice(0, Math.max(0, limit));
}

/**
 * Câu hỏi tự gợi nhớ. Ưu tiên điền khuyết nếu định nghĩa có chứa thuật ngữ;
 * nếu không thì hỏi nhắc lại. Luôn kèm gợi ý ngắn để không tạo cảm giác làm bài kiểm tra.
 */
export function questionFor(node) {
  if (!node || !node.term) return null;
  const term = String(node.term).trim();
  const definition = String(node.definition || "").trim();
  if (!definition) return null;
  const re = new RegExp(escapeRe(term), "iu");
  if (re.test(definition)) {
    return {
      nodeId: node.id,
      kind: "cloze",
      term,
      question: `Điền vào chỗ trống: “${definition.replace(re, "_____")}”`,
      answer: term,
      hint: `Thuộc phần “${node.taskTitle || node.course || "bài đã duyệt"}”.`
    };
  }
  return {
    nodeId: node.id,
    kind: "recall",
    term,
    question: `Nhắc lại: “${term}” là gì?`,
    answer: definition,
    hint: `Thuộc phần “${node.taskTitle || node.course || "bài đã duyệt"}”.`
  };
}

/** Cập nhật điểm làm chủ sau một lần trả lời. Trả lời sai thì học lại từ đầu. */
export function gradeNode(node, correct, { today = todayStr(), now = new Date().toISOString() } = {}) {
  const stage = Number(node?.stage) || 0;
  const mastery = Number(node?.mastery) || 0;
  const base = { ...node };
  delete base.id;

  if (correct) {
    const gain = GAINS[Math.min(stage, GAINS.length - 1)];
    const nextStage = Math.min(stage + 1, REVIEW_OFFSETS.length);
    const restartAt = base.restartAt || null;
    const from = restartAt ? String(restartAt).slice(0, 10) : String(base.createdAt || today).slice(0, 10);
    const due = nextStage < REVIEW_OFFSETS.length ? addDays(from, REVIEW_OFFSETS[nextStage]) : null;
    return {
      mastery: Math.min(100, mastery + gain),
      stage: nextStage,
      reviews: [...(node?.reviews || []), { date: today, at: now, correct: true }],
      restartAt,
      lastReviewedAt: today,
      nextReviewAt: due,
      updatedAt: now
    };
  }

  return {
    mastery: Math.max(0, mastery - PENALTY),
    stage: 0,
    reviews: [],
    history: [...(node?.history || []), ...(node?.reviews || []), { date: today, at: now, correct: false }],
    restartAt: today,
    lastReviewedAt: today,
    nextReviewAt: addDays(today, REVIEW_OFFSETS[0]),
    updatedAt: now
  };
}

/** Điểm làm chủ tài khoản: trung bình các khái niệm đã ôn ít nhất một lần. */
export function masteryScore(nodes = []) {
  const reviewed = (nodes || []).filter(n => n && ((n.reviews || []).length > 0 || (n.history || []).length > 0));
  if (!reviewed.length) return 0;
  return Math.round(reviewed.reduce((a, n) => a + (Number(n.mastery) || 0), 0) / reviewed.length);
}

export function masteryLabel(score) {
  if (score >= 75) return "Thành thạo";
  if (score >= 50) return "Khá vững";
  if (score >= 25) return "Đang nhớ";
  return "Mới bắt đầu";
}
