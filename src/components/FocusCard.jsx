// Daily Focus: một việc nên làm ngay (lib/nextAction.js) – làm được ngay trên thẻ (xác nhận việc, duyệt người xin vào),
// hoặc mở đúng chỗ cần xử lý. Không có việc gấp → không hiện gì (màn hình đã có "Tiếp tục làm").
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Glyph } from "./Glyph.jsx";
import AckBar from "./AckBar.jsx";
import { nextAction, groupPulse } from "../lib/nextAction.js";
import { todayStr } from "../lib/date.js";
import { navigate } from "../lib/router.js";
import { track as jt } from "../lib/tracker.js";

const ICON = { ack: "check", approve: "users", review: "check", changes: "pen", claim: "target", invite: "send" };

export default function FocusCard({ mobile = false }) {
  const { user, projects, tasksByProject, joinRequests, openModal, actions } = useApp();
  const [busy, setBusy] = useState(false);
  const a = nextAction({ userId: user.id, projects, tasksByProject, joinRequests, today: todayStr() });
  if (!a) return null;
  const project = projects.find(p => p.id === a.projectId);
  const task = a.taskId && (tasksByProject[a.projectId] || []).find(t => t.id === a.taskId);
  const go = () => {
    jt("focus_do", { meta: a.kind });
    if (a.taskId) openModal("taskDetail", { projectId: a.projectId, taskId: a.taskId });
    else navigate(`/projects/${a.projectId}${a.kind === "invite" ? "?invite=1" : ""}`);
  };
  const approve = async () => { setBusy(true); jt("focus_do", { meta: "approve" }); try { await actions.approveJoin(project, a.req); } catch { /* đã báo lỗi */ } finally { setBusy(false); } };
  return (
    <section className={`fc ${mobile ? "m" : ""} k-${a.kind}`} aria-label="Việc nên làm ngay">
      <i className="fc-ic"><Glyph name={ICON[a.kind] || "target"} size={20} /></i>
      <div className="fc-b">
        <small>Việc nên làm ngay</small>
        {a.kind === "ack" && task && project
          ? <AckBar project={project} task={task} compact onDone={() => jt("focus_do", { meta: "ack" })} />
          : <><b>{a.title}</b><span>{a.why}</span></>}
      </div>
      {a.kind !== "ack" && (
        <div className="fc-a">
          {a.kind === "approve" && <button className="btn btn-primary btn-small" disabled={busy} onClick={approve}>{busy ? "…" : "Đồng ý"}</button>}
          <button className={`btn ${a.kind === "approve" ? "btn-outline" : "btn-primary"} btn-small`} onClick={go}>{a.kind === "approve" ? "Xem nhóm" : a.cta}</button>
        </div>
      )}
    </section>
  );
}

/** Nhịp nhóm: 1 dòng tình hình hôm nay của nhóm (không xếp hạng ai). */
export function PulseLine({ project, tasks }) {
  const parts = groupPulse(project, tasks, todayStr());
  if (!tasks.length) return null;
  return (
    <p className="pulse" aria-label="Nhịp nhóm hôm nay"><b>Hôm nay</b>{parts.length ? parts.join(" · ") : "Nhóm không có việc nào đang chờ – mọi người làm tiếp phần của mình."}</p>
  );
}
