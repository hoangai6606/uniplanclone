// Mission Card trong nhóm: các phần còn trống + nút nhận ngay; nhóm trưởng gửi link mời nhận phần vào nhóm Zalo.
// Chỉ hiện khi còn việc phải làm (còn phần trống, hoặc nhóm mới có 1 người) – đủ người nhận thì tự gọn lại.
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Glyph } from "./Glyph.jsx";
import { missionSummary, missionMessage, missionUrl, isOpenPart } from "../lib/mission.js";
import { copyText } from "../lib/utils.js";
import { track as jt } from "../lib/tracker.js";

const dm = d => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");

/** Gửi link mời: điện thoại mở bảng chia sẻ (chọn Zalo); máy tính chép sẵn tin nhắn để dán vào nhóm Zalo. */
export function useShareMission(project, tasks) {
  const { notify } = useApp();
  return async (how = "auto") => {
    const s = missionSummary(project, tasks);
    const url = missionUrl(window.location.origin, project.inviteCode);
    const text = missionMessage(s, url);
    if (how !== "copy" && navigator.share && window.matchMedia?.("(pointer: coarse)").matches) {
      try { await navigator.share({ title: project.name, text }); jt("invite_sent", { space: "education", meta: "mission_share" }); return; } catch (e) { if (e?.name === "AbortError") return; }
    }
    const ok = await copyText(how === "link" ? url : text);
    if (ok) jt("invite_sent", { space: "education", meta: how === "link" ? "mission_link" : "mission_copy" });
    notify(ok ? (how === "link" ? "Đã chép link mời" : "Đã chép lời mời kèm link – dán vào nhóm Zalo của lớp") : `Link mời: ${url}`, ok ? "success" : "info");
  };
}

export default function MissionBoard({ project, tasks, role, fresh = false }) {
  const { user, actions, joinRequests } = useApp();
  const share = useShareMission(project, tasks);
  const [busy, setBusy] = useState("");
  if (role === "teacher" || project.dissolvedAt) return null;
  const s = missionSummary(project, tasks, user.id);
  const leader = role === "leader";
  const lonely = s.members <= 1;
  // Người xin vào (chế độ duyệt): duyệt ngay tại đây, kèm phần họ đã chọn trên link mời → được duyệt là có phần luôn
  const reqs = leader ? (joinRequests[project.id] || []) : [];
  if (!s.open && !(leader && lonely) && !fresh && !reqs.length) return null;
  const mineAny = s.parts.some(p => p.mine);
  const byId = Object.fromEntries(tasks.map(t => [t.id, t]));
  const claim = async p => {
    setBusy(p.id);
    try { await actions.claimPart(project, byId[p.id]); } catch { /* đã báo lỗi */ } finally { setBusy(""); }
  };
  const url = missionUrl(window.location.origin, project.inviteCode);

  return (
    <section className={`mb ${fresh ? "fresh" : ""}`} aria-label="Nhận phần bài nhóm">
      <div className="mb-h">
        <div>
          <span className="mb-eyebrow">{fresh ? "Nhóm đã tạo xong · bước tiếp theo" : "Phân chia bài nhóm"}</span>
          <h3>{s.total ? (s.open ? `Còn ${s.open}/${s.total} phần chưa có người nhận` : `Đủ người nhận ${s.total} phần 🎉`) : "Mời bạn bè vào nhóm"}</h3>
          {s.total > 0 && <span className="mb-bar"><i style={{ width: `${(s.taken / s.total) * 100}%` }} /></span>}
        </div>
        {leader && <button className="btn btn-primary mb-share" onClick={() => share()}><Glyph name="send" size={16} />Gửi vào nhóm Zalo</button>}
      </div>
      {leader && (fresh || lonely) && (
        <p className="mb-tip">{lonely ? "Nhóm mới có mình bạn. " : ""}Gửi link vào nhóm Zalo của lớp – mỗi bạn mở link, <b>tự chọn phần mình làm</b>, không cần bạn giao từng người. ONTA báo bạn khi có người nhận.</p>
      )}
      {reqs.length > 0 && (
        <div className="mb-reqs" aria-label="Đang chờ bạn duyệt">
          <b>Đang chờ bạn duyệt ({reqs.length})</b>
          {reqs.map(r => {
            const want = r.part && tasks.find(t => t.id === r.part);
            return (
              <div key={r.uid} className="mb-req">
                <span><b>{r.name}{r.role === "teacher" ? " · Giảng viên" : ""}</b><small>{want ? (isOpenPart(want) ? `muốn nhận “${want.title}”` : `chọn “${want.title}” nhưng phần này đã có người`) : "chưa chọn phần"} · {r.email}</small></span>
                <button className="btn btn-primary btn-small" disabled={!!busy} onClick={async () => { setBusy(r.uid); try { await actions.approveJoin(project, r); } catch { /* đã báo lỗi */ } finally { setBusy(""); } }}>{busy === r.uid ? "…" : "Đồng ý"}</button>
                <button className="btn btn-outline btn-small" disabled={!!busy} onClick={async () => { setBusy(r.uid); try { await actions.rejectJoin(project, r); } catch { /* đã báo lỗi */ } finally { setBusy(""); } }}>Từ chối</button>
              </div>
            );
          })}
        </div>
      )}
      {s.parts.length > 0 && (
        <ul className="mb-parts">
          {s.parts.map(p => {
            const t = byId[p.id];
            const open = t && isOpenPart(t);
            return (
              <li key={p.id} className={open ? "open" : p.mine ? "mine" : ""}>
                <span><b>{p.title}</b><small>{open ? "Chưa có người nhận" : p.mine ? "Phần của bạn" : `${p.by} đã nhận`}{p.dueDate ? ` · hạn ${dm(p.dueDate)}` : ""}</small></span>
                {open ? (leader || !mineAny
                  ? <button className="btn btn-soft btn-small" disabled={!!busy} onClick={() => claim(p)}>{busy === p.id ? "…" : leader ? "Tôi làm" : "Nhận phần này"}</button>
                  : <em>Trống</em>)
                  : <em className="ok">✓</em>}
              </li>
            );
          })}
        </ul>
      )}
      {leader && (
        <div className="mb-link">
          <code title={url}>{url.replace(/^https?:\/\//, "")}</code>
          <button className="btn btn-outline btn-small" onClick={() => share("link")}>Chép link</button>
          <button className="btn btn-outline btn-small" onClick={() => share("copy")}>Chép lời mời</button>
        </div>
      )}
      {!leader && s.open > 0 && mineAny && <p className="mb-tip">Bạn đã có phần. Các phần còn trống chờ bạn khác nhận – nhóm trưởng sẽ điều phối nếu thiếu người.</p>}
    </section>
  );
}
