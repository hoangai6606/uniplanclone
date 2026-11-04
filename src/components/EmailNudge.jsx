// Nhóm trưởng nhắc thành viên trễ hạn qua email: bật/tắt nhắc tự động 8:00, xem trước, gửi thử cho mình, gửi ngay.
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";

export function EmailNudgePanel({ project }) {
  const { backend, notify, actions, mode, user } = useApp();
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState("");
  const [open, setOpen] = useState(null);
  const auto = project.emailNudges !== false;

  const call = async action => {
    if (action === "send" && !window.confirm(`Gửi email nhắc tới ${preview?.count ?? "các"} thành viên đang trễ / im lặng của nhóm "${project.name}"?`)) return;
    setBusy(action);
    try {
      const r = await backend.callNudgeServer("group", { projectId: project.id, action });
      if (action === "preview") setPreview(r);
      else if (action === "test") notify(r.sent ? `Đã gửi ${r.sent} thư thử tới ${r.to} – đây là đúng thư thành viên sẽ nhận.` : "Hôm nay không có ai cần nhắc nên không có thư để gửi thử.", "success");
      else { notify(`Đã gửi ${r.sent} email nhắc${r.failed?.length ? ` · ${r.failed.length} thư lỗi` : ""}.`, r.failed?.length ? "error" : "success"); setPreview(null); }
    } catch (e) { notify(e.message, "error"); } finally { setBusy(""); }
  };

  return (
    <div className="nd">
      <div className="ac-row">
        <span><b>Tự gửi email nhắc mỗi sáng 8:00</b><small>Thành viên có việc trễ, sắp hạn chưa nộp hoặc lâu không cập nhật nhận email riêng: việc nào, trễ bao lâu, ai đang chờ, kèm nút cập nhật 10 giây. Bạn nhận bản tóm tắt nhóm.</small></span>
        <button className={`ac-switch ${auto ? "on" : ""}`} role="switch" aria-checked={auto} aria-label="Tự gửi email nhắc mỗi sáng"
          onClick={() => actions.updateProject(project, { emailNudges: !auto }, auto ? "đã tắt email nhắc tự động" : "đã bật email nhắc tự động", auto ? "Đã tắt email nhắc tự động" : "Đã bật email nhắc mỗi sáng 8:00")}><i /></button>
      </div>
      {mode !== "firebase" ? <div className="ad-note">Bản demo không gửi email – dùng trên onta-app.vercel.app.</div> : (
        <>
          <div className="nd-actions">
            <button className="btn btn-outline btn-small" disabled={!!busy} onClick={() => call("preview")}>{busy === "preview" ? "Đang soạn…" : "👁 Xem ai sẽ nhận"}</button>
            <button className="btn btn-outline btn-small" disabled={!!busy} onClick={() => call("test")} title={`Gửi các thư này về ${user.email} để bạn xem trước`}>{busy === "test" ? "Đang gửi…" : "🧪 Gửi thử cho tôi"}</button>
            <button className="btn btn-primary btn-small" disabled={!!busy || preview?.count === 0} onClick={() => call("send")}>{busy === "send" ? "Đang gửi…" : "✉ Gửi email nhắc ngay"}</button>
          </div>
          {preview && (
            <div className="nd-preview">
              <b>{preview.count ? `${preview.count} thành viên sẽ nhận email` : "Hôm nay không ai cần nhắc 🎉"}</b>
              {preview.skipped > 0 && <small className="nd-skip">Bỏ qua {preview.skipped} người có email không nhận được thư (gõ sai tên miền).</small>}
              {preview.emails?.map((e, i) => (
                <div key={i} className="nd-mail">
                  <button onClick={() => setOpen(open === i ? null : i)}><span className="nd-kind member">{e.name}</span><span><b>{e.subject}</b><small>Tới {e.to}</small></span><em>{open === i ? "−" : "+"}</em></button>
                  {open === i && <pre>{e.text}</pre>}
                </div>
              ))}
              <small className="nd-skip">Mỗi việc chỉ được nhắc qua email 1 lần/ngày – bấm gửi nhiều lần cũng không làm phiền thành viên.</small>
            </div>
          )}
        </>
      )}
    </div>
  );
}
