// F17–F19 trên giao diện: thẻ ôn nhanh, thẻ kiến thức nền, danh sách hồ sơ kiến thức.
import { useMemo, useState } from "react";
import { useKnowledge } from "../context/KnowledgeContext.jsx";
import { questionFor, masteryLabel } from "../lib/review.js";
import { formatShort } from "../lib/date.js";
import { navigate } from "../lib/router.js";

export function MasteryBar({ value = 0, label = true }) {
  const v = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  return (
    <span className="kb-bar" title={`Điểm làm chủ ${v}/100`}>
      <i style={{ width: `${v}%` }} />
      {label && <small>{v} · {masteryLabel(v)}</small>}
    </span>
  );
}

function ReviewQuestion({ node, onGrade, compact = false }) {
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(null);
  const q = useMemo(() => questionFor(node), [node]);
  if (!q) return null;
  const grade = correct => { setDone(correct); onGrade(node, correct); };
  return (
    <div className={`kb-q ${compact ? "compact" : ""}`}>
      <p className="kb-q-t">{q.question}</p>
      <small className="kb-q-h">{q.hint}</small>
      {!revealed && !done && (
        <div className="kb-q-a">
          <button className="btn btn-soft btn-small" onClick={() => setRevealed(true)}>Xem đáp án</button>
          <span className="kb-q-mute">Trả lời trong đầu trước, rồi mở đáp án.</span>
        </div>
      )}
      {revealed && !done && (
        <>
          <div className="kb-answer"><b>Đáp án:</b> {q.answer}</div>
          <div className="kb-q-a">
            <button className="btn btn-primary btn-small" onClick={() => grade(true)}>Mình nhớ</button>
            <button className="btn btn-outline btn-small" onClick={() => grade(false)}>Chưa nhớ</button>
          </div>
        </>
      )}
      {done !== null && <div className={`kb-done ${done ? "ok" : "again"}`}>{done ? "Đã ghi nhận, hẹn mốc ôn tiếp theo." : "Đã ghi nhận, khái niệm này sẽ ôn lại từ đầu."}</div>}
    </div>
  );
}

/** Thẻ ôn nhanh trên Trang chủ: 1 câu, không chiếm chỗ khi không có gì để ôn. */
export function SmartReviewCard({ compact = false }) {
  const { allowed, due, grade, mastery, masteryLabel: label, nodes } = useKnowledge();
  if (!allowed) return null;
  const node = due[0];
  if (!node) {
    if (compact || !nodes.length) return null;
    return (
      <section className="hd-card kb-card">
        <div className="hd-card-h"><b>Ôn nhanh hôm nay</b></div>
        <p className="hd-empty">Hôm nay không có khái niệm nào tới mốc ôn. Khái niệm mới sẽ xuất hiện sau khi bài của bạn được duyệt.</p>
      </section>
    );
  }
  return (
    <section className="hd-card kb-card">
      <div className="hd-card-h">
        <b>Ôn nhanh hôm nay</b>
        <span className="kb-pill">Điểm làm chủ {mastery} · {label}</span>
      </div>
      <ReviewQuestion node={node} onGrade={grade} compact={compact} />
      {due.length > 1 && <button className="hd-all" onClick={() => navigate("/knowledge")}>Còn {due.length - 1} khái niệm tới mốc ôn →</button>}
    </section>
  );
}

/** F18: thẻ ở cột trái Bàn làm bài, chỉ hiện khi có dữ liệu thật từ môn khác. */
export function PrerequisiteCard({ task, project }) {
  const { allowed, prerequisiteFor } = useKnowledge();
  const hits = useMemo(() => (allowed ? prerequisiteFor(task, project) : []), [allowed, prerequisiteFor, task, project]);
  if (!hits.length) return null;
  return (
    <section className="gw-card kb-prep">
      <div className="kb-prep-h"><b>Kiến thức nền bạn từng làm ở môn trước</b></div>
      <p className="kb-prep-lead">ONTA đối chiếu hồ sơ kiến thức của bạn với phần bài này. Không phải nội dung mới do AI tạo.</p>
      {hits.map(({ node }) => (
        <details key={node.id} className="kb-prep-i">
          <summary><b>{node.term}</b><small>{node.course || node.projectName || "Môn trước"}{node.createdAt ? ` · ${formatShort(node.createdAt)}` : ""}</small></summary>
          <p>{node.definition}</p>
          <div className="kb-prep-a">
            <span>Bài gốc: {node.taskTitle || "bài đã duyệt"}</span>
            {node.projectId && <button className="btn btn-outline btn-small" onClick={() => navigate(`/projects/${node.projectId}?tab=tasks`)}>Mở bài cũ</button>}
          </div>
        </details>
      ))}
    </section>
  );
}

/** Danh sách hồ sơ kiến thức theo môn. */
export function KnowledgeList({ nodes, readOnly = false }) {
  const groups = useMemo(() => {
    const map = new Map();
    for (const n of nodes || []) {
      const key = n.course || n.projectName || "Chưa ghi môn";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(n);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [nodes]);

  if (!nodes?.length) {
    return (
      <div className="kb-empty">
        <b>Chưa có khái niệm nào</b>
        <p>Khi một nhiệm vụ của bạn được nhóm trưởng duyệt, ONTA tự tách 2–3 khái niệm từ chính bài làm và thêm vào đây. Bạn không phải nhập tay.</p>
      </div>
    );
  }

  return (
    <div className="kb-list">
      {groups.map(([course, list]) => (
        <section key={course} className="kb-course">
          <h3>{course}<small>{list.length} khái niệm</small></h3>
          {list.map(n => (
            <article key={n.id} className="kb-node">
              <div className="kb-node-h">
                <b>{n.term}</b>
                <MasteryBar value={n.mastery} />
              </div>
              <p>{n.definition}</p>
              <div className="kb-node-f">
                <span>{n.taskTitle ? `Từ bài “${n.taskTitle}”` : "Từ bài đã duyệt"}{n.createdAt ? ` · ${formatShort(n.createdAt)}` : ""}</span>
                <span>{readOnly ? "Chỉ xem – gia hạn Plus để ôn tiếp" : (n.reviews || []).length ? `Đã ôn ${(n.reviews || []).length}/4 mốc` : "Chưa tới mốc ôn đầu"}</span>
                {n.projectId && <button className="btn btn-outline btn-small" onClick={() => navigate(`/projects/${n.projectId}?tab=tasks`)}>Mở bài gốc</button>}
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

/** Khi chưa có Plus: nói rõ vì sao không thấy dữ liệu, không giả vờ đã có. */
export function KnowledgeUpsell() {
  return (
    <div className="kb-empty">
      <b>Hồ sơ kiến thức nằm trong gói ONTA Plus</b>
      <p>Bài đã duyệt tự tách khái niệm, nhắc ôn theo mốc 1–3–7–21 ngày và tính Điểm làm chủ. Dữ liệu học tập đi theo tài khoản của bạn, không theo nhóm.</p>
      <button className="btn btn-primary btn-small" onClick={() => navigate("/bang-gia")}>Xem gói Plus →</button>
    </div>
  );
}
