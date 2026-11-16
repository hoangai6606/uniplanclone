// Trang công khai #/f/<id>: khách bên ngoài gửi yêu cầu cho một workspace ONTA Work (gói Plus).
// Không cần đăng nhập. Bài gửi vào hàng chờ tiếp nhận của workspace, KHÔNG tự thành việc.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { validateSub } from "../lib/publicForm.js";
import { track as jt } from "../lib/tracker.js";
import "./public-form.css";

const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export default function PublicForm({ id }) {
  const { backend } = useApp();
  const [form, setForm] = useState(undefined);
  const [v, setV] = useState({ name: "", contact: "", content: "", wantDue: "", link: "", website: "" });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState("idle"); // idle | sending | done
  const [err, setErr] = useState("");
  useEffect(() => { backend.getPublicForm(id).then(setForm).catch(() => setForm(null)); }, [backend, id]);
  const set = k => e => setV(x => ({ ...x, [k]: e.target.value }));

  const send = async e => {
    e.preventDefault(); setErr("");
    const r = validateSub(v, today());
    setErrors(r.errors);
    if (!r.ok) return;
    // Chống gửi lặp: 1 lần / 60 giây trên trình duyệt này
    try { const last = Number(localStorage.getItem(`onta_form_${id}`) || 0); if (Date.now() - last < 60000) { setErr("Bạn vừa gửi xong – đợi 1 phút nếu muốn gửi thêm yêu cầu khác."); return; } } catch { /* bỏ qua */ }
    setState("sending");
    try {
      await backend.submitPublicForm(id, r.data);
      try { localStorage.setItem(`onta_form_${id}`, String(Date.now())); } catch { /* bỏ qua */ }
      jt("click", { meta: "public_form_submit" });
      setState("done");
    } catch (x) { setErr(x?.message || "Không gửi được, thử lại sau."); setState("idle"); }
  };

  if (form === undefined) return <div className="pf"><div className="pf-card"><p className="pf-mute">Đang tải biểu mẫu…</p></div></div>;
  if (!form) return <div className="pf"><div className="pf-card"><small className="pf-kicker">ONTA WORK · BIỂU MẪU YÊU CẦU</small><h1>Không tìm thấy biểu mẫu</h1><p className="pf-mute">Đường dẫn không đúng hoặc biểu mẫu đã bị xoá. Hãy hỏi lại bên đã gửi link cho bạn.</p></div></div>;

  return (
    <div className="pf">
      <form className="pf-card" onSubmit={send} noValidate>
        <small className="pf-kicker">ONTA WORK · BIỂU MẪU YÊU CẦU{form.wsName ? ` · ${form.wsName}` : ""}</small>
        <h1>{form.title}</h1>
        {form.intro && <p className="pf-intro">{form.intro}</p>}
        {!form.enabled ? <p className="pf-off">Biểu mẫu đang tạm dừng nhận yêu cầu. Vui lòng liên hệ trực tiếp với bên đã gửi link.</p>
          : state === "done" ? (
            <div className="pf-done">
              <b>Đã gửi yêu cầu</b>
              <p>Yêu cầu của bạn đã vào hàng chờ tiếp nhận của {form.wsName || "bên nhận"}. Họ sẽ kiểm tra và liên hệ lại qua <b>{v.contact}</b>. Bạn có thể đóng trang này.</p>
              <button type="button" onClick={() => { setV({ name: v.name, contact: v.contact, content: "", wantDue: "", link: "", website: "" }); setState("idle"); }}>Gửi yêu cầu khác</button>
            </div>
          ) : (
            <>
              <label>Tên công ty / khách hàng<input value={v.name} onChange={set("name")} placeholder="Nhập tên khách hàng" maxLength={130} aria-invalid={!!errors.name} />{errors.name && <em>{errors.name}</em>}</label>
              <label>Email hoặc số điện thoại<input value={v.contact} onChange={set("contact")} placeholder="Để bên nhận liên hệ lại" maxLength={130} aria-invalid={!!errors.contact} />{errors.contact && <em>{errors.contact}</em>}</label>
              <label>Nội dung yêu cầu<textarea rows={5} value={v.content} onChange={set("content")} placeholder="Mô tả kết quả cần nhận" maxLength={3100} aria-invalid={!!errors.content} />{errors.content && <em>{errors.content}</em>}</label>
              <label>Hạn mong muốn<input type="date" min={today()} value={v.wantDue} onChange={set("wantDue")} aria-invalid={!!errors.wantDue} />{errors.wantDue && <em>{errors.wantDue}</em>}</label>
              <label>Tài liệu tham khảo (tuỳ chọn)<input value={v.link} onChange={set("link")} placeholder="https://drive.google.com/…" maxLength={310} aria-invalid={!!errors.link} />{errors.link && <em>{errors.link}</em>}</label>
              <input className="pf-trap" tabIndex={-1} autoComplete="off" value={v.website} onChange={set("website")} aria-hidden="true" />
              {err && <p className="pf-err">{err}</p>}
              <button className="pf-send" disabled={state === "sending"}>{state === "sending" ? "Đang gửi…" : "Gửi yêu cầu"}</button>
              <p className="pf-note">Thông tin chỉ gửi tới {form.wsName || "bên nhận"} để xử lý yêu cầu này. Yêu cầu được kiểm tra trước khi thành công việc chính thức.</p>
            </>
          )}
        <a className="pf-brand" href="#/" >Tạo bằng ONTA Work</a>
      </form>
    </div>
  );
}
