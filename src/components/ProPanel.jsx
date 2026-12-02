// "Công cụ Pro của nhóm" ở Tổng quan nhóm: cho thấy RÕ Pro có gì, mỗi công cụ dùng khi nào, kèm số liệu thật của nhóm
// (đề bài đã đạt bao nhiêu yêu cầu, bao nhiêu phần bị yêu cầu sửa, việc nào đang nguy cơ…) và nút mở thẳng công cụ.
// Nhóm Free: cùng danh sách nhưng là "Xem thử" + nâng cấp (nhóm trưởng). Vừa bật Pro: lời chào 1 lần + gợi ý nên bắt đầu từ đâu.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { todayStr, daysUntil } from "../lib/date.js";
import { rescueState } from "../lib/rescueFlow.js";
import { partsOf } from "../lib/mission.js";
import { track as jt } from "../lib/tracker.js";

const dm = d => (d ? d.slice(8, 10) + "/" + d.slice(5, 7) : "");
const seen = k => { try { return localStorage.getItem(k) === "1"; } catch { return false; } };
const mark = k => { try { localStorage.setItem(k, "1"); } catch { /* bỏ qua */ } };

/** Số liệu thật cho từng công cụ – để người dùng thấy công cụ giải quyết đúng việc của nhóm mình. */
export function proHints(tasks = [], reqs = null, today = todayStr()) {
  const parts = partsOf(tasks);
  const approved = parts.filter(t => t.status === "approved").length;
  const changes = tasks.filter(t => t.status === "changes").length;
  const risky = tasks.filter(t => { const s = rescueState(t, today); return s && s !== "fixing"; }).length;
  const reqOk = (reqs || []).filter(r => r.status === "ok").length;
  const reqMiss = (reqs || []).filter(r => r.status === "missing").length;
  const H = {
    requirements: reqs === null ? "" : !reqs.length ? "Chưa có đề bài – dán đề để biết bài còn thiếu gì" : `${reqOk}/${reqs.length} yêu cầu đã có bằng chứng${reqMiss ? ` · ${reqMiss} còn thiếu` : ""}`,
    rescue: risky ? `${risky} việc đang nguy cơ trễ – xử lý cùng lúc` : "Chưa có việc nguy cơ",
    feedback: changes ? `${changes} phần đang bị yêu cầu sửa` : "Chưa có góp ý cần sửa",
    studio: parts.length ? `${approved}/${parts.length} phần đã duyệt` : "Chưa có phần bài",
    facts: "Ghi số liệu dùng chung, đổi một số biết ngay chỗ cần sửa"
  };
  // Nên bắt đầu từ đâu: việc gấp nhất của nhóm lúc này
  const start = risky ? "rescue" : changes ? "feedback" : reqs && !reqs.length ? "requirements" : reqMiss ? "requirements" : parts.length && approved === parts.length ? "studio" : "requirements";
  return { H, start };
}

export const PRO_TOOLS = [
  { id: "requirements", icon: "📋", name: "Kiểm tra đề bài", when: "Dán đề / rubric → biết yêu cầu nào bài chưa đáp ứng, giao việc bổ sung đúng người", tab: "requirements" },
  { id: "rescue", icon: "🛟", name: "Cứu nhiều phần cùng lúc", when: "Nhiều phần cùng chậm → duyệt 1 phương án, ONTA gửi việc tới từng người", tab: "rescue" },
  { id: "feedback", icon: "✍️", name: "Sửa theo góp ý giảng viên", when: "Dán góp ý → thành việc sửa cho đúng người; bàn giao khi có người bỏ dở", tab: "feedback" },
  { id: "studio", icon: "📦", name: "Sẵn sàng nộp & xuất hồ sơ", when: "Kiểm tra bài đủ điều kiện nộp chưa, xuất Word: bìa, mục lục, từng phần, bảng đóng góp", tab: "studio" },
  { id: "facts", icon: "🔢", name: "Sổ số liệu chung", when: "Đổi một số liệu → tìm chỗ còn dùng số cũ và giao việc cập nhật", tab: "facts" }
];
const PLUS_INCLUDED = [["Bàn làm bài có nguồn & trích dẫn", "workspace"], ["Cứu phần bài đang kẹt", "rescue"], ["Ôn thi cả nhóm", "study"], ["Thư viện tài liệu", "library"]];

export default function ProPanel({ project, tasks, role, plan }) {
  const { backend, user } = useApp();
  const pro = plan?.tier === "pro" && !plan.personal;
  const [reqs, setReqs] = useState(null);
  useEffect(() => {
    if (!pro || !backend.watchRequirements) { setReqs(null); return undefined; }
    try { return backend.watchRequirements(project.id, setReqs, () => setReqs(null)); } catch { return undefined; }
  }, [backend, project.id, pro]);
  const { H, start } = useMemo(() => proHints(tasks, reqs), [tasks, reqs]);
  const hiKey = `onta_pro_hi_${user.id}_${project.id}`;
  const [hi, setHi] = useState(() => pro && !seen(hiKey));
  useEffect(() => { if (pro && !seen(hiKey)) setHi(true); }, [pro, hiKey]);
  const open = t => { jt("pro_tool_open", { meta: `${t.id}${pro ? "" : "-preview"}` }); navigate(`/projects/${project.id}?tab=${t.tab}`); };
  const left = plan?.until ? daysUntil(plan.until) : null;
  const leader = role === "leader";

  if (!pro) {
    return (
      <section className="prp prp-free" aria-label="Công cụ Pro">
        <div className="prp-h">
          <div><b>👑 Pro mở thêm 5 công cụ hoàn thiện bài nhóm</b><span>Nhóm đang dùng <b>Free</b>. Pro gắn theo nhóm – nhóm trưởng mua, mọi thành viên dùng chung (đã gồm Plus).</span></div>
          {leader ? <button className="btn btn-primary btn-small" onClick={() => { jt("pro_panel_upgrade"); navigate(`/thanh-toan?tier=pro&group=${project.id}`); }}>Nâng nhóm lên Pro · 79.000đ/tháng</button>
            : <button className="btn btn-outline btn-small" onClick={() => navigate("/bang-gia")}>Xem bảng giá</button>}
        </div>
        <ul className="prp-grid">
          {PRO_TOOLS.map(t => (
            <li key={t.id}><button onClick={() => open(t)}><i aria-hidden="true">{t.icon}</i><span><b>{t.name}</b><small>{t.when}</small></span><em>Xem thử</em></button></li>
          ))}
        </ul>
        {!leader && <p className="prp-note">Muốn dùng? Nhờ nhóm trưởng nâng nhóm lên Pro – cả nhóm dùng chung.</p>}
      </section>
    );
  }

  const first = PRO_TOOLS.find(t => t.id === start);
  return (
    <section className="prp prp-on" aria-label="Công cụ Pro của nhóm">
      {hi && (
        <div className="prp-hi" role="status">
          <span><b>🎉 Pro đã bật cho cả nhóm!</b> Mọi thành viên dùng được ngay 5 công cụ dưới đây và toàn bộ Plus. Nên bắt đầu: <b>{first.name}</b> – {H[first.id] || first.when}.</span>
          <div><button className="btn btn-primary btn-small" onClick={() => { mark(hiKey); setHi(false); open(first); }}>Mở {first.name}</button><button className="btn btn-outline btn-small" onClick={() => { mark(hiKey); setHi(false); }}>Đóng</button></div>
        </div>
      )}
      <div className="prp-h">
        <div><b>👑 Công cụ Pro của nhóm</b><span>Pro đến <b>{dm(plan.until)}</b>{left !== null && left <= 7 ? ` · còn ${left} ngày` : ""} · mọi thành viên dùng chung</span></div>
        {leader && left !== null && left <= 7 && <button className="btn btn-outline btn-small" onClick={() => navigate(`/thanh-toan?tier=pro&group=${project.id}`)}>Gia hạn</button>}
      </div>
      <ul className="prp-grid">
        {PRO_TOOLS.map(t => (
          <li key={t.id} className={t.id === start ? "prp-next" : ""}>
            <button onClick={() => open(t)}>
              <i aria-hidden="true">{t.icon}</i>
              <span><b>{t.name}{t.id === start && <em className="prp-tag">Nên làm</em>}</b><small>{H[t.id] || t.when}</small></span>
              <em>Mở</em>
            </button>
          </li>
        ))}
      </ul>
      <p className="prp-plus">Kèm Plus cho mọi thành viên: {PLUS_INCLUDED.map(([n, tab], i) => <span key={tab}>{i ? " · " : ""}<button className="prp-link" onClick={() => navigate(`/projects/${project.id}?tab=${tab}`)}>{n}</button></span>)}</p>
    </section>
  );
}
