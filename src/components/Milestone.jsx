// Team Milestone: hiện MỘT lần cho mỗi người khi nhóm đạt mốc thật (đủ người nhận, nộp đủ, duyệt đủ, hoàn thành).
// Có nút chia sẻ ra Zalo – người ngoài thấy giá trị ONTA qua kết quả thật của nhóm, không phải quảng cáo.
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { milestonesOf, milestoneShare } from "../lib/milestone.js";
import { copyText } from "../lib/utils.js";
import { track as jt } from "../lib/tracker.js";

const key = (uid, pid, id) => `onta_ms_${uid}_${pid}_${id}`;
const seen = k => { try { return localStorage.getItem(k) === "1"; } catch { return false; } };
const mark = k => { try { localStorage.setItem(k, "1"); } catch { /* bỏ qua */ } };

export default function Milestone({ project, tasks }) {
  const { user, notify } = useApp();
  const [, force] = useState(0);
  const reached = milestonesOf(tasks);
  const m = [...reached].reverse().find(x => !seen(key(user.id, project.id, x.id)));
  if (!m) return null;
  const close = () => { reached.forEach(x => mark(key(user.id, project.id, x.id))); force(n => n + 1); }; // đã thấy mốc cao thì không hiện lại mốc thấp hơn
  const share = async () => {
    const text = milestoneShare(project, m, window.location.origin);
    jt("milestone_share", { meta: m.id });
    if (navigator.share && window.matchMedia?.("(pointer: coarse)").matches) { try { await navigator.share({ text }); close(); return; } catch (e) { if (e?.name === "AbortError") return; } }
    const ok = await copyText(text);
    notify(ok ? "Đã chép – dán vào Zalo / Facebook để khoe thành quả của nhóm" : text, ok ? "success" : "info");
    close();
  };
  return (
    <section className={`mst k-${m.id}`} role="status">
      <span className="mst-ic" aria-hidden="true">{m.icon}</span>
      <div><b>{m.title}</b><span>{m.text(m.n)}</span></div>
      <div className="mst-a">
        <button className="btn btn-primary btn-small" onClick={share}>Chia sẻ</button>
        <button className="btn btn-outline btn-small" onClick={close}>Đóng</button>
      </div>
    </section>
  );
}
