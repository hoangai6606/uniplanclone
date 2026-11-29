// Mission Card – trang mở từ link mời /m/MÃ (gửi trong nhóm Zalo). Người nhận thấy ngay các PHẦN của bài và chọn phần mình làm,
// không phải tìm hiểu cả ứng dụng trước. Chưa có tài khoản → đăng ký rồi quay lại đúng phần đã chọn.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { track as jt } from "../lib/tracker.js";
import { daysUntil } from "../lib/date.js";
import { Mark } from "../components/Brand.jsx";

const dm = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
const PENDING = "onta_mission_wait";

export default function MissionPage({ code, part: partQ = "" }) {
  const { backend, user, actions, projects, tasksByProject, notify } = useApp();
  const [m, setM] = useState(null);
  const [err, setErr] = useState("");
  const [sel, setSel] = useState(partQ);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null); // đã gửi yêu cầu, chờ duyệt
  const mine = useMemo(() => projects.find(p => p.inviteCode === code), [projects, code]);

  const load = () => backend.missionPreview(code).then(x => { setM(x); setErr(""); }).catch(e => setErr(e.message || "Không mở được lời mời"));
  useEffect(() => { load(); jt("mission_open", { onceKey: `m${code}` }); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  // Đã là thành viên: trạng thái lấy thẳng từ nhóm (cập nhật tức thì)
  const parts = mine ? (m?.parts || []).map(p => { const t = (tasksByProject[mine.id] || []).find(x => x.id === p.id); return t ? { ...p, taken: Boolean(t.assigneeId), mine: t.assigneeId === user?.id } : p; }) : (m?.parts || []);
  const minePart = parts.find(p => p.mine);
  const open = parts.filter(p => !p.taken);
  const chosen = parts.find(p => p.id === sel && !p.taken);

  const go = async () => {
    if (!user) {
      const next = `/m/${code}${chosen ? `?part=${chosen.id}` : ""}`;
      navigate(`/auth/education?tab=signup&next=${encodeURIComponent(next)}`);
      return;
    }
    setBusy(true);
    try {
      let pid = mine?.id;
      if (!pid) {
        const res = await actions.joinByCode(code, chosen?.id || "");
        if (res.pending) { setSent({ part: chosen?.title || "" }); try { sessionStorage.setItem(PENDING, code); } catch { /* bỏ qua */ } return; }
        pid = res.projectId;
      }
      if (chosen) await actions.claimPart({ id: pid }, { id: chosen.id, title: chosen.title });
      navigate(`/projects/${pid}${chosen ? `?tab=tasks&task=${chosen.id}` : ""}`);
    } catch {
      load(); // phần vừa có người nhận → tải lại để thấy trạng thái mới
    } finally { setBusy(false); }
  };

  if (err) return (
    <div className="ms-page"><div className="ms-card">
      <Mark size={40} /><h1>Không mở được lời mời</h1><p className="ms-sub">{err}. Hỏi lại nhóm trưởng link mới nhé.</p>
      <button className="ms-btn" onClick={() => navigate(user ? "/" : "/welcome")}>{user ? "Về trang chính" : "Tìm hiểu ONTA"}</button>
    </div></div>
  );
  if (!m) return <div className="ms-page"><div className="ms-card ms-load"><Mark size={40} /><p>Đang mở lời mời…</p></div></div>;

  const left = m.deadline ? daysUntil(m.deadline) : null;
  if (sent) return (
    <div className="ms-page"><div className="ms-card">
      <span className="ms-eyebrow">ONTA · LỜI MỜI LÀM BÀI NHÓM</span>
      <h1>Đã gửi yêu cầu vào “{m.name}”</h1>
      <p className="ms-sub">{m.leader} sẽ duyệt bạn vào nhóm{sent.part ? <> – khi được duyệt, phần <b>{sent.part}</b> sẽ là của bạn (nếu chưa ai nhận trước)</> : ""}. ONTA báo bạn trên chuông khi xong.</p>
      <button className="ms-btn" onClick={() => navigate("/")}>Về trang chính</button>
    </div></div>
  );

  return (
    <div className="ms-page">
      <div className="ms-card">
        <span className="ms-eyebrow">ONTA · LỜI MỜI LÀM BÀI NHÓM</span>
        <h1>{m.name}</h1>
        <p className="ms-sub">{m.leader} mời bạn cùng làm{m.course ? ` · ${m.course}` : ""}{m.deadline ? <> · hạn nộp <b>{dm(m.deadline)}</b>{left != null && left >= 0 ? ` (còn ${left} ngày)` : ""}</> : ""}</p>
        {m.total > 0 && (
          <div className="ms-prog"><div><b>{m.total - open.length}/{m.total}</b> phần đã có người nhận</div><span><i style={{ width: `${((m.total - open.length) / m.total) * 100}%` }} /></span></div>
        )}
        {minePart && <p className="ms-mine">✅ Bạn đã nhận <b>{minePart.title}</b>.</p>}
        {m.closed ? <p className="ms-note">Nhóm đã khoá, không nhận thêm thành viên. Nhắn nhóm trưởng nếu bạn cần vào.</p> : (
          <>
            {parts.length > 0 && (
              <ul className="ms-parts" role="radiogroup" aria-label="Chọn phần bạn làm">
                {parts.map((p, i) => (
                  <li key={p.id}>
                    {p.taken ? (
                      <div className="ms-part taken"><i>{i + 1}</i><span><b>{p.title}</b><small>{p.mine ? "Phần của bạn" : `${p.by} đã nhận`}{p.dueDate ? ` · hạn ${dm(p.dueDate)}` : ""}</small></span><em>Đã nhận</em></div>
                    ) : (
                      <button type="button" role="radio" aria-checked={sel === p.id} className={`ms-part ${sel === p.id ? "on" : ""}`} onClick={() => setSel(sel === p.id ? "" : p.id)} disabled={Boolean(minePart) && !mine}>
                        <i>{i + 1}</i><span><b>{p.title}</b><small>Chưa có người nhận{p.dueDate ? ` · hạn ${dm(p.dueDate)}` : ""}</small></span><em>{sel === p.id ? "Bạn chọn" : "Chọn"}</em>
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {!minePart || mine ? (
              <button className="ms-btn" disabled={busy || (mine && !chosen)} onClick={go}>
                {busy ? "Đang xử lý…" : !user ? (chosen ? `Tạo tài khoản & nhận “${chosen.title.slice(0, 28)}${chosen.title.length > 28 ? "…" : ""}”` : "Tạo tài khoản & vào nhóm")
                  : mine ? (chosen ? "Nhận phần này" : "Chọn một phần ở trên") : chosen ? "Vào nhóm & nhận phần này" : "Vào nhóm"}
              </button>
            ) : <button className="ms-btn" onClick={() => navigate(`/projects/${mine.id}`)}>Mở nhóm</button>}
            {!user && <p className="ms-alt">Đã có tài khoản? <button className="ms-link" onClick={() => navigate(`/auth/education?tab=signin&next=${encodeURIComponent(`/m/${code}${chosen ? `?part=${chosen.id}` : ""}`)}`)}>Đăng nhập</button></p>}
            {user && !mine && m.joinMode === "approve" && <p className="ms-note">Nhóm bật duyệt thành viên: {m.leader} đồng ý thì bạn mới vào được – phần bạn chọn được giữ cùng yêu cầu.</p>}
            {open.length === 0 && m.total > 0 && !minePart && <p className="ms-note">Các phần đều đã có người nhận – bạn vẫn vào nhóm được để hỗ trợ.</p>}
          </>
        )}
        <p className="ms-foot">ONTA giúp nhóm biết ai làm phần nào, nhắc hạn và ghép bài – miễn phí.</p>
      </div>
    </div>
  );
}
