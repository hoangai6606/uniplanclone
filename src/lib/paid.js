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

/**
 * Tạo câu hỏi điền khuyết từ ghi chú: từ khoá được đánh dấu **như thế này**.
 * Mỗi câu có từ khoá → một câu hỏi; đáp án nhiễu lấy từ các từ khoá khác trong cùng ghi chú.
 * @returns {Array<{topic, q, options, answer, explain, source}>}
 */
export function clozeFromNotes(text, topic, source = "", rand = Math.random) {
  const sentences = String(text || "").replace(/\r/g, "").split(/(?<=[.!?…])\s+|\n+/).map(s => s.trim()).filter(Boolean);
  const terms = [...new Set(sentences.flatMap(s => [...s.matchAll(/\*\*(.+?)\*\*/g)].map(m => m[1].trim())).filter(Boolean))];
  if (terms.length < 2) return [];
  const out = [];
  for (const s of sentences) {
    for (const m of s.matchAll(/\*\*(.+?)\*\*/g)) {
      const term = m[1].trim();
      const q = s.replace(m[0], "_____").replace(/\*\*(.+?)\*\*/g, "$1");
      const pool = terms.filter(t => t !== term).map(t => [rand(), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, 3);
      const options = [...pool, term].map(t => [rand(), t]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
      out.push({ topic: topic || "Ghi chú", q: `Điền vào chỗ trống: ${q}`, options, answer: options.indexOf(term), explain: s.replace(/\*\*(.+?)\*\*/g, "$1"), source });
    }
  }
  return out;
}

/**
 * Project Studio – kiểm tra đồ án đã sẵn sàng nộp chưa, từ dữ liệu ONTA đang có.
 * @param project nhóm · @param tasks việc (bỏ việc tạm gác) · @param reqs yêu cầu đề bài · @param forecast dự báo · @param shares [{name, share, total}]
 * @returns {{ checks: Array<{id, level: "ok"|"warn"|"bad", title, detail, items: string[]}>, score: number, ready: boolean }}
 */
export function readinessChecks({ tasks = [], reqs = [], forecast = null, shares = [], memberName = id => id, daysLeft = null }) {
  const live = tasks.filter(t => !t.deferred);
  const core = live.filter(t => !String(t.title || "").startsWith("Bổ sung:"));
  const fixes = live.filter(t => String(t.title || "").startsWith("Bổ sung:"));
  const approved = t => t.status === "approved";
  const checks = [];
  const notApproved = core.filter(t => !approved(t));
  checks.push({ id: "approved", level: !core.length ? "bad" : notApproved.length ? (notApproved.length <= Math.ceil(core.length / 4) ? "warn" : "bad") : "ok",
    title: "Các phần việc đã được duyệt", detail: core.length ? `${core.length - notApproved.length}/${core.length} phần đã duyệt` : "Nhóm chưa có việc nào",
    items: notApproved.map(t => `${t.title} – ${memberName(t.assigneeId)} (${t.status === "submitted" ? "chờ duyệt" : "chưa xong"})`) });
  const noEvidence = core.filter(t => !(t.handoffs || []).some(h => h.url));
  checks.push({ id: "evidence", level: noEvidence.length ? "warn" : "ok", title: "Mỗi phần có bài nộp làm minh chứng",
    detail: noEvidence.length ? `${noEvidence.length} phần chưa có link bài nộp` : "Đủ link bài nộp", items: noEvidence.map(t => `${t.title} – ${memberName(t.assigneeId)}`) });
  const ok = reqs.filter(r => r.status === "ok").length;
  const openReq = reqs.filter(r => r.status !== "ok");
  checks.push({ id: "requirements", level: !reqs.length ? "warn" : openReq.length ? "bad" : "ok", title: "Đáp ứng yêu cầu đề bài",
    detail: !reqs.length ? "Chưa nhập đề bài vào Kiểm tra yêu cầu – chưa đối chiếu được" : `${ok}/${reqs.length} yêu cầu đã đạt`,
    items: openReq.map(r => `${r.text} (${r.status === "missing" ? "còn thiếu" : r.status === "review" ? "cần xem lại" : "chưa kiểm"})`) });
  const openFix = fixes.filter(t => !approved(t));
  if (fixes.length) checks.push({ id: "fixes", level: openFix.length ? "bad" : "ok", title: "Việc bổ sung đã xong", detail: `${fixes.length - openFix.length}/${fixes.length} việc bổ sung đã duyệt`, items: openFix.map(t => `${t.title} – ${memberName(t.assigneeId)}`) });
  if (forecast && forecast.finish) {
    checks.push({ id: "time", level: forecast.onTrack ? "ok" : daysLeft !== null && daysLeft < 0 ? "bad" : "warn", title: "Kịp deadline",
      detail: forecast.onTrack ? `Dự kiến xong trước deadline ${forecast.slack} ngày` : `Dự kiến trễ ${-forecast.slack} ngày – xem Cứu tiến độ`, items: [] });
  } else if (core.length && !notApproved.length) {
    checks.push({ id: "time", level: "ok", title: "Kịp deadline", detail: daysLeft !== null && daysLeft >= 0 ? `Đã xong hết, còn ${daysLeft} ngày tới deadline` : "Đã xong hết việc", items: [] });
  }
  const idle = shares.filter(m => m.total > 0 && m.share === 0);
  checks.push({ id: "contribution", level: idle.length ? "warn" : "ok", title: "Mọi thành viên đều có phần đóng góp được duyệt",
    detail: idle.length ? `${idle.length} người chưa có phần nào được duyệt` : "Ai cũng đã có phần được duyệt", items: idle.map(m => m.name) });
  // Không tính điểm phần trăm: ONTA biết mục nào đã có bằng chứng, không biết bài đạt bao nhiêu
  return { checks, ready: checks.every(c => c.level === "ok") };
}

/**
 * Phản hồi #5: không kết luận "Sẵn sàng nộp" tuyệt đối. Chia thành 3 nhóm:
 * Đạt các kiểm tra tự động · Còn vấn đề cần xử lý · Cần người xác nhận (điều ONTA không kiểm tra tự động được).
 */
export const HUMAN_CHECKS = [
  { id: "argument", label: "Lập luận và nội dung đúng kiến thức" },
  { id: "analysis", label: "Chất lượng phân tích, số liệu dùng đúng" },
  { id: "sources", label: "Tài liệu tham khảo phù hợp, trích dẫn đúng quy định" },
  { id: "originality", label: "Không sao chép nguyên văn (đạo văn)" },
  { id: "format", label: "Đã đọc lại bản ghép cuối: định dạng, chính tả, thứ tự phần" }
];
export function readinessOutcome(r, confirmed = {}) {
  const auto = r.checks.filter(c => c.level === "ok");
  const issues = r.checks.filter(c => c.level !== "ok");
  const human = HUMAN_CHECKS.map(h => ({ ...h, done: Boolean(confirmed?.[h.id]) }));
  const humanLeft = human.filter(h => !h.done).length;
  const status = issues.length ? "Chưa hoàn tất kiểm tra trước khi nộp"
    : humanLeft ? `Đã đạt các kiểm tra tự động – còn ${humanLeft} mục nhóm cần tự xác nhận`
      : "Nhóm đã xác nhận đủ – có thể nộp (ONTA không bảo đảm điểm số)";
  return { auto, issues, human, humanLeft, status, tone: issues.some(c => c.level === "bad") ? "bad" : issues.length || humanLeft ? "warn" : "ok", checked: `${auto.length}/${r.checks.length}` };
}
