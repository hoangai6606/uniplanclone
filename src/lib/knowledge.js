// F17–F18 – Knowledge Bridge: bóc tách 2–3 khái niệm từ bài đã duyệt và đối chiếu kiến thức nền.
// Chạy bằng quy tắc, không AI. Định nghĩa luôn là câu trích nguyên văn trong bài (không bịa),
// mỗi nhiệm vụ tối đa 3 khái niệm. Có test ở tests/knowledge.test.js.
import { addDays, todayStr } from "./date.js";

export const MAX_TEXT = 20000;
export const MIN_TEXT = 200;
export const MAX_CONCEPTS = 3;
export const MIN_DEF = 12;
const DEF_MAX = 240;
const TERM_MAX = 60;

const BAD_START = new Set((
  "các những và hoặc với trong khi nếu vì do để mà thì là có được theo từ cho một hai ba nhiều rất cũng như tại trên dưới sau trước giữa ngoài khoảng về của nó đây đó chúng họ " +
  "bài nhóm phần mục trên dưới này kia ấy vậy nên nhưng còn lại"
).split(" ").filter(Boolean));

const PRONOUN = /^(nó|đây|đó|kia|ấy|chúng|họ|bài này|nhóm này|phần này|mục này|vậy|như vậy)$/iu;
const PATTERNS = [
  /^(.{2,80}?)\s+(?:được định nghĩa là|được hiểu là|được gọi là|nghĩa là|gọi là|là)\s+(.{8,})$/iu,
  /^(.{2,60}?)\s*[:：]\s+(.{10,})$/u
];

export const fold = s => String(s || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/đ/g, "d").replace(/Đ/g, "D")
  .toLowerCase();

const norm = s => String(s || "").normalize("NFC").replace(/\s+/g, " ").trim();
const wordList = s => String(s || "").match(/[\p{L}\p{N}]+/gu) || [];
const stripMarks = s => norm(s).replace(/[*_`~"“”'’]/g, "").replace(/^[-–—+•*\d.)\s]+/, "").trim();
const clipWords = (s, max) => {
  const v = norm(s);
  if (v.length <= max) return v;
  const cut = v.slice(0, max);
  return `${cut.slice(0, Math.max(0, cut.lastIndexOf(" "))).trim()}…`;
};

export function sentences(text) {
  return String(text || "")
    .split(/\n+/)
    .flatMap(line => line.match(/[^.!?…]+[.!?…]*/g) || [])
    .map(stripMarks)
    .filter(s => s.length >= MIN_DEF);
}

export const conceptKey = term => fold(stripMarks(term)).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);

function termOf(raw) {
  const term = stripMarks(raw)
    .replace(/^(khái niệm|thuật ngữ|định nghĩa)\s+/iu, "")
    .replace(/[.:;,–—-]+$/u, "")
    .trim();
  if (!term || term.length < 2 || term.length > TERM_MAX) return "";
  if (!/[\p{L}]/u.test(term)) return "";
  if (/https?:/iu.test(term)) return "";
  if (PRONOUN.test(term)) return "";
  const words = wordList(term);
  if (words.length < 1 || words.length > 8) return "";
  const first = fold(words[0]);
  if (BAD_START.has(first)) return "";
  if (words.every(w => BAD_START.has(fold(w)))) return "";
  return term;
}

const isAcronym = term => /^[A-ZĐ0-9][A-ZĐ0-9&.\- ]{1,12}$/u.test(term) || (term.match(/\p{Lu}/gu) || []).length >= 2;

/**
 * Bóc tách khái niệm từ nội dung bài. Chỉ trả về những gì có bằng chứng trong bài:
 * `definition` luôn là câu con của `text`.
 * @param {{ text: string, title?: string, course?: string, max?: number }} input
 * @returns {Array<{ term: string, definition: string, key: string, score: number }>}
 */
export function extractConcepts({ text = "", title = "", course = "", max = MAX_CONCEPTS } = {}) {
  const body = String(text || "").slice(0, MAX_TEXT);
  if (body.trim().length < MIN_TEXT) return [];
  const list = sentences(body);
  if (!list.length) return [];
  const foldedDoc = ` ${fold(body)} `;
  const flat = norm(body);
  const foldedTitle = fold(title);
  const foldedCourse = fold(course);
  const seen = new Map();

  list.forEach((sentence, index) => {
    for (const re of PATTERNS) {
      const m = sentence.match(re);
      if (!m) continue;
      const term = termOf(m[1]);
      if (!term) break;
      const key = conceptKey(term);
      if (!key) break;
      const definition = clipWords(sentence, DEF_MAX);
      if (!definition || !flat.includes(definition.replace(/…$/, ""))) break;
      const freq = (foldedDoc.match(new RegExp(`\\b${fold(term).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g")) || []).length;
      let score = 3 + Math.min(3, freq) * 1.2;
      score += 1.5 * (1 - index / Math.max(list.length, 1));
      if (isAcronym(term)) score += 1.5;
      if (wordList(term).length >= 2 && wordList(term).length <= 5) score += 1;
      if (foldedTitle.includes(fold(term))) score += 1.2;
      if (foldedCourse.includes(fold(term))) score += 0.6;
      const prev = seen.get(key);
      if (!prev || prev.score < score) seen.set(key, { term, definition, key, score, index });
      break;
    }
  });

  // Dự phòng: cụm từ lặp lại nhiều lần, dùng câu đầu tiên chứa nó làm định nghĩa (vẫn nguyên văn).
  if (seen.size < 2) {
    const counts = new Map();
    for (const s of list) {
      for (const n of [2, 3]) {
        const w = wordList(s);
        for (let i = 0; i + n <= w.length; i++) {
          const phrase = w.slice(i, i + n).join(" ");
          const first = fold(w[i]);
          if (BAD_START.has(first)) continue;
          if (phrase.length < 6 || phrase.length > 40) continue;
          const k = conceptKey(phrase);
          if (!k || seen.has(k)) continue;
          counts.set(k, { phrase, key: k, n: (counts.get(k)?.n || 0) + 1 });
        }
      }
    }
    [...counts.values()].filter(x => x.n >= 3).sort((a, b) => b.n - a.n).slice(0, 4).forEach(x => {
      const source = list.find(s => fold(s).includes(fold(x.phrase)));
      if (!source || seen.has(x.key)) return;
      seen.set(x.key, { term: x.phrase, definition: clipWords(source, DEF_MAX), key: x.key, score: 1 + x.n * 0.2, index: list.indexOf(source) });
    });
  }

  return [...seen.values()]
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, Math.max(1, max))
    .map(({ term, definition, key, score }) => ({ term, definition, key, score: Math.round(score * 100) / 100 }));
}

const nodeId = (taskId, key) => `k_${String(key).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80)}_${String(taskId).replace(/[^a-zA-Z0-9]/g, "").slice(-8)}`;

/** Nội dung dùng để bóc tách: bản chụp lúc gửi duyệt, ghi chú nộp, rồi mới tới mô tả nhiệm vụ. */
export function taskText(task = {}) {
  const handoffs = (task.handoffs || []).filter(h => h && !h.draft);
  const snapshot = [...handoffs].reverse().find(h => h.snapshot && h.snapshot.text)?.snapshot?.text;
  if (snapshot && snapshot.trim().length >= MIN_TEXT) return snapshot.slice(0, MAX_TEXT);
  const notes = handoffs.map(h => h.note || "").join("\n");
  const own = [task.description, task.expectedOutput, ...(task.checklist || []).map(c => c.text)].filter(Boolean).join("\n");
  const merged = norm([snapshot, notes, own].filter(Boolean).join("\n"));
  return merged.length >= MIN_TEXT ? merged.slice(0, MAX_TEXT) : "";
}

/**
 * Tạo node kiến thức từ một nhiệm vụ đã duyệt.
 * @returns {Array<object>} node sẵn sàng ghi vào users/{uid}/knowledge
 */
export function buildNodes({ task = {}, project = {}, today = todayStr(), now = new Date().toISOString(), max = MAX_CONCEPTS } = {}) {
  const text = taskText(task);
  if (!text) return [];
  const concepts = extractConcepts({ text, title: task.title || "", course: project.course || "", max });
  return concepts.map(c => ({
    id: nodeId(task.id, c.key),
    key: c.key,
    term: c.term,
    definition: c.definition,
    evidence: c.definition,
    taskId: task.id || "",
    taskTitle: task.title || "",
    projectId: project.id || "",
    projectName: project.name || "",
    course: project.course || "",
    createdAt: today,
    at: now,
    mastery: 0,
    stage: 0,
    reviews: [],
    restartAt: null,
    nextReviewAt: addDays(today, 1),
    lastReviewedAt: null,
    sources: [{ projectId: project.id || "", taskId: task.id || "", at: now }]
  }));
}

/** Gộp vào hồ sơ hiện có, không nhân đôi theo khoá và theo nhiệm vụ nguồn. */
export function mergeNodes(existing = [], incoming = []) {
  const keys = new Set((existing || []).map(n => n.key || conceptKey(n.term)));
  const tasks = new Set((existing || []).map(n => n.taskId).filter(Boolean));
  const added = [];
  for (const node of incoming || []) {
    if (tasks.has(node.taskId) || keys.has(node.key)) continue;
    keys.add(node.key);
    added.push(node);
  }
  return { added, skipped: (incoming || []).length - added.length };
}

/** Đối chiếu kiến thức nền: chỉ trả về khái niệm của dự án khác, khớp thật với nội dung nhiệm vụ mới. */
export function prerequisiteHits(nodes = [], { task = {}, project = {}, limit = 3, minScore = 1 } = {}) {
  // Từ khoá ở tiêu đề/đầu ra nhiệm vụ quan trọng hơn tên môn: tránh mọi khái niệm của môn cũ đều khớp.
  const weight = new Map();
  const addText = (value, w) => wordList(fold(value)).forEach(x => { if (x.length > 2) weight.set(x, Math.max(weight.get(x) || 0, w)); });
  addText(task.title, 3);
  addText(task.expectedOutput, 2);
  addText(task.description, 1);
  addText(project.course, 1);
  addText(project.name, 0.5);
  if (!weight.size) return [];
  const title = fold(task.title);
  const hits = [];
  for (const node of nodes || []) {
    if (!node || !node.term) continue;
    if (node.taskId && node.taskId === task.id) continue;
    if (node.projectId && project.id && node.projectId === project.id) continue;
    const termWords = wordList(node.term).map(fold).filter(w => w.length > 2);
    if (!termWords.length) continue;
    const matched = termWords.filter(w => weight.has(w));
    const coverage = matched.length / termWords.length;
    if (coverage < 0.5) continue;
    const phrase = fold(node.term).trim();
    const direct = phrase.length > 4 && title.includes(phrase);
    const score = matched.reduce((a, w) => a + weight.get(w), 0) / termWords.length + (direct ? 2 : 0);
    if (score < minScore) continue;
    hits.push({ node, score: Math.round(score * 100) / 100, matched });
  }
  return hits.sort((a, b) => b.score - a.score || String(b.node.createdAt).localeCompare(String(a.node.createdAt))).slice(0, limit);
}

export function knowledgeStats(nodes = []) {
  const list = (nodes || []).filter(Boolean);
  const courses = new Set(list.map(n => fold(n.course || "")).filter(Boolean));
  const reviewed = list.filter(n => (n.reviews || []).length > 0);
  const avg = reviewed.length ? Math.round(reviewed.reduce((a, n) => a + (Number(n.mastery) || 0), 0) / reviewed.length) : 0;
  return {
    total: list.length,
    courses: courses.size,
    reviewed: reviewed.length,
    mastered: list.filter(n => Number(n.mastery) >= 70).length,
    avgMastery: avg
  };
}
