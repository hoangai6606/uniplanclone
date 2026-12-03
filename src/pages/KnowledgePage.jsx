// F17–F19: Hồ sơ kiến thức cá nhân (ONTA Plus theo tài khoản).
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { useKnowledge } from "../context/KnowledgeContext.jsx";
import { navigate } from "../lib/router.js";
import { questionFor } from "../lib/review.js";
import { KnowledgeList, KnowledgeUpsell, MasteryBar } from "../components/Knowledge.jsx";
import { formatDate } from "../lib/date.js";

function ReviewLine({ node, onGrade }) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(null);
  const q = questionFor(node);
  if (!q) return null;
  return (
    <div className="kb-rq">
      <div className="kb-rq-h"><b>{node.term}</b><MasteryBar value={node.mastery} /></div>
      <p>{q.question}</p>
      {!open && done === null && <button className="btn btn-soft btn-small" onClick={() => setOpen(true)}>Xem đáp án</button>}
      {open && done === null && (
        <>
          <div className="kb-answer"><b>Đáp án:</b> {q.answer}</div>
          <div className="kb-q-a">
            <button className="btn btn-primary btn-small" onClick={() => { setDone(true); onGrade(node, true); }}>Mình nhớ</button>
            <button className="btn btn-outline btn-small" onClick={() => { setDone(false); onGrade(node, false); }}>Chưa nhớ</button>
          </div>
        </>
      )}
      {done !== null && <div className={`kb-done ${done ? "ok" : "again"}`}>{done ? "Đã ghi nhận." : "Sẽ ôn lại từ mốc đầu."}</div>}
    </div>
  );
}

export default function KnowledgePage() {
  const { user } = useApp();
  const { nodes, allowed, loading, due, mastery, masteryLabel, stats, grade, plan } = useKnowledge();

  if (!user) return null;

  return (
    <div className="kb-page">
      <header className="kb-head">
        <div>
          <small>ONTA Plus · đi theo tài khoản của bạn</small>
          <h1>Hồ sơ kiến thức</h1>
          <p>Bài đã được duyệt tự tách thành khái niệm kèm câu trích nguyên văn. ONTA nhắc bạn ôn lại theo mốc 1–3–7–21 ngày để không quên sau khi hết môn.</p>
        </div>
        <div className="kb-score">
          <b>{mastery}</b>
          <small>/100 · {masteryLabel}</small>
          <span>{stats.reviewed}/{stats.total} khái niệm đã ôn</span>
        </div>
      </header>

      {!allowed && <KnowledgeUpsell />}

      {allowed && (
        <>
          <section className="kb-card">
            <div className="kb-card-h">
              <b>Ôn nhanh hôm nay</b>
              <span>{due.length ? `${due.length} khái niệm tới mốc` : "Không có gì tới mốc hôm nay"}</span>
            </div>
            {due.length ? due.map(n => <ReviewLine key={n.id} node={n} onGrade={grade} />)
              : <p className="kb-mute">Mốc ôn đầu tiên là ngày mai, tính từ lúc khái niệm được thêm vào hồ sơ.</p>}
          </section>

          <section className="kb-card">
            <div className="kb-card-h">
              <b>Kiến thức theo môn</b>
              <span>{stats.total} khái niệm · {stats.courses} môn</span>
            </div>
            {loading ? <p className="kb-mute">Đang tải hồ sơ…</p> : <KnowledgeList nodes={nodes} readOnly={!allowed} />}
          </section>

          <section className="kb-card kb-note">
            <b>ONTA thêm khái niệm thế nào?</b>
            <ul>
              <li>Chỉ lấy từ bài <b>đã được duyệt</b> và giao cho chính bạn – không quét bài của người khác.</li>
              <li>Định nghĩa là <b>câu trích nguyên văn</b> trong bài, ONTA không tự viết lại hay bịa nguồn.</li>
              <li>Mỗi bài tối đa 3 khái niệm; bài quá ngắn thì bỏ qua thay vì đoán.</li>
              <li>Hết hạn Plus: hồ sơ chuyển sang <b>chỉ xem</b>, dữ liệu và Điểm làm chủ vẫn còn.</li>
            </ul>
          </section>
        </>
      )}

      {!allowed && nodes.length > 0 && (
        <section className="kb-card">
          <div className="kb-card-h"><b>Hồ sơ đã lưu (chỉ xem)</b><span>{stats.total} khái niệm</span></div>
          <KnowledgeList nodes={nodes} readOnly />
        </section>
      )}

      <div className="kb-foot">
        <button className="btn btn-outline btn-small" onClick={() => navigate("/app/education")}>← Về Hôm nay</button>
      </div>

      {allowed && plan?.until && <p className="kb-mute">Gói Plus của tài khoản còn hiệu lực đến {formatDate(plan.until)}.</p>}
    </div>
  );
}
