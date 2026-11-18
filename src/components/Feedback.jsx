// Góp ý / báo lỗi / yêu cầu hỗ trợ – gửi tới mục "Phản hồi & hỗ trợ" của Admin. Kèm trang đang mở và mã phiên để admin xem đúng hành trình.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { track, cleanPath } from "../lib/tracker.js";

export const FEEDBACK_TYPES = [["bug", "Báo lỗi"], ["idea", "Góp ý tính năng"], ["payment", "Thanh toán"], ["account", "Tài khoản"], ["other", "Khác"]];

export function FeedbackForm({ onDone }) {
  const { backend, user, notify } = useApp();
  const [type, setType] = useState("bug");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [cfg, setCfg] = useState({});
  useEffect(() => backend?.watchAppConfig?.(setCfg), [backend]);
  const send = async e => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      let sid = ""; try { sid = sessionStorage.getItem("onta_sid") || ""; } catch { /* bỏ qua */ }
      await backend.sendFeedback({ type, text: text.trim().slice(0, 2000), path: cleanPath(location.hash.slice(1) || "/"), sid, ...(user ? { uid: user.id, email: user.email || "" } : {}) });
      track("feedback", { meta: type });
      notify("Đã gửi – cảm ơn bạn! Quản trị ONTA sẽ xem và phản hồi.", "success");
      setText(""); onDone?.();
    } catch (err) { notify(err?.message || "Chưa gửi được, thử lại sau.", "error"); }
    finally { setBusy(false); }
  };
  return (
    <form className="fb-form" onSubmit={send}>
      <div className="fb-types">{FEEDBACK_TYPES.map(([id, t]) => <button type="button" key={id} className={type === id ? "on" : ""} onClick={() => setType(id)}>{t}</button>)}</div>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={4} maxLength={2000} placeholder={type === "bug" ? "Bạn đang làm gì thì gặp lỗi? Lỗi hiện ra thế nào?" : "Bạn muốn ONTA cải thiện điều gì?"} />
      <small>ONTA gửi kèm trang bạn đang mở để tìm lỗi nhanh hơn – không gửi nội dung bài của nhóm.{(cfg.brand?.supportEmail || cfg.supportEmail) ? <> Hoặc email: <a href={`mailto:${cfg.brand?.supportEmail || cfg.supportEmail}`}>{cfg.brand?.supportEmail || cfg.supportEmail}</a></> : null}</small>
      <button className="btn btn-primary btn-small" disabled={busy || !text.trim()}>{busy ? "Đang gửi…" : "Gửi"}</button>
    </form>
  );
}
