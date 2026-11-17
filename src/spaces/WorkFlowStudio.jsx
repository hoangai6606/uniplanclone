// ONTA Work – Workflow Studio (gói Plus/Pro): tạo quy trình nhiều bước, người phụ trách mặc định, duyệt nhiều cấp.
// Sửa quy trình tạo phiên bản mới; việc đang chạy giữ định nghĩa đã chụp lúc tạo (lib/workflow.js).
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { Sheet } from "./shared.jsx";
import { templateRecord, WF_LIMITS } from "../lib/workflow.js";

const blank = () => ({ name: "", steps: [{ name: "", ownerId: "", output: true, approvers: [] }, { name: "", ownerId: "", output: true, approvers: [] }] });

function Editor({ w, initial, onClose }) {
  const { notify } = useApp();
  const [t, setT] = useState(() => JSON.parse(JSON.stringify(initial?.id ? { name: initial.name, steps: initial.steps } : blank())));
  const [busy, setBusy] = useState(false);
  const setStep = (i, patch) => setT(x => ({ ...x, steps: x.steps.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));
  const move = (i, d) => setT(x => { const s = [...x.steps]; const j = i + d; if (j < 0 || j >= s.length) return x; [s[i], s[j]] = [s[j], s[i]]; return { ...x, steps: s }; });
  const save = async e => {
    e.preventDefault(); setBusy(true);
    try {
      const rec = templateRecord(t, initial?.id ? initial : null, { by: w.user.id });
      if (initial?.id) await w.update(initial.id, rec, `Đã lưu quy trình – phiên bản ${rec.version}`);
      else await w.add(rec, "Đã tạo quy trình");
      onClose();
    } catch (x) { notify(x?.message || "Không lưu được.", "error"); } finally { setBusy(false); }
  };
  const mem = w.members;
  return (
    <Sheet title={initial?.id ? `Sửa quy trình · đang ở phiên bản ${initial.version || 1}` : "Quy trình mới"} onClose={onClose} className="w-theme wt-sheet">
      <form className="w-form wf" onSubmit={save}>
        <input className="w-title-in" required value={t.name} onChange={e => setT({ ...t, name: e.target.value })} placeholder="Tên quy trình – VD: Thiết kế cho khách hàng" maxLength={WF_LIMITS.name} />
        <p className="wt-mute">Mỗi bước có 1 người phụ trách chính. Bước có người duyệt thì bắt buộc nộp kết quả; duyệt lần lượt từ cấp 1 tới cấp cuối mới sang bước sau.{initial?.id ? " Việc đang chạy vẫn theo phiên bản cũ." : ""}</p>
        {t.steps.map((s, i) => (
          <div key={i} className="wfs-step">
            <div className="wfs-h"><b>Bước {i + 1}</b>
              <span><button type="button" className="w-btn ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Lên">↑</button><button type="button" className="w-btn ghost" onClick={() => move(i, 1)} disabled={i === t.steps.length - 1} aria-label="Xuống">↓</button>
                <button type="button" className="w-btn danger" disabled={t.steps.length <= 2} onClick={() => setT(x => ({ ...x, steps: x.steps.filter((_, k) => k !== i) }))}>Xoá bước</button></span>
            </div>
            <input value={s.name} onChange={e => setStep(i, { name: e.target.value })} placeholder={["Tiếp nhận brief", "Viết nội dung", "Thiết kế", "Duyệt", "Xuất bản"][i] ? `VD: ${["Tiếp nhận brief", "Viết nội dung", "Thiết kế", "Duyệt", "Xuất bản"][i]}` : "Tên bước"} maxLength={WF_LIMITS.name} />
            <div className="w-props">
              <label><span>Người phụ trách mặc định</span><select value={s.ownerId} onChange={e => setStep(i, { ownerId: e.target.value })}><option value="">Chọn khi tạo việc</option>{mem.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
              {[0, 1, 2].map(l => (
                <label key={l}><span>Người duyệt cấp {l + 1}</span>
                  <select value={s.approvers[l] || ""} disabled={l > 0 && !s.approvers[l - 1]} onChange={e => { const a = [...s.approvers]; if (e.target.value) a[l] = e.target.value; else a.length = l; setStep(i, { approvers: a.filter(Boolean) }); }}>
                    <option value="">{l === 0 ? "Không cần duyệt" : "Không thêm"}</option>{mem.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </select></label>
              ))}
            </div>
            <label className="wt-check"><input type="checkbox" checked={s.output || s.approvers.length > 0} disabled={s.approvers.length > 0} onChange={e => setStep(i, { output: e.target.checked })} /><span>Bắt buộc nộp kết quả (ghi chú / link) khi xong bước{s.approvers.length ? " – bắt buộc vì bước có người duyệt" : ""}</span></label>
          </div>
        ))}
        {t.steps.length < WF_LIMITS.steps && <button type="button" className="w-btn ghost" onClick={() => setT(x => ({ ...x, steps: [...x.steps, { name: "", ownerId: "", output: true, approvers: [] }] }))}>＋ Thêm bước</button>}
        <div className="w-form-foot"><span /><button type="button" className="w-btn ghost" onClick={onClose}>Huỷ</button><button className="w-btn primary" disabled={busy}>{initial?.id ? "Lưu phiên bản mới" : "Tạo quy trình"}</button></div>
      </form>
    </Sheet>
  );
}

export default function WorkFlowStudio({ w, tier }) {
  const [edit, setEdit] = useState(null);
  const plus = tier === "plus" || tier === "pro";
  const isOwner = w.ws.ownerId === w.user.id;
  const list = w.items.filter(i => i.kind === "workflow");
  const running = id => w.items.filter(i => i.kind === "issue" && i.flow?.wfId === id && i.status !== "done").length;
  const name = id => w.members.find(m => m.id === id)?.name || "chọn khi tạo việc";
  return (
    <section className="wfs">
      <div className="wfs-top"><div><h3>Quy trình (Workflow Studio)</h3><p className="wt-mute">Việc nhiều bước, nhiều người, duyệt nhiều cấp – dùng ở chế độ C khi tạo việc.</p></div>
        {plus && isOwner && <button className="w-btn primary" onClick={() => setEdit({})}>＋ Quy trình mới</button>}</div>
      {!plus ? (
        <div className="wf-lock"><b>Tính năng của gói Work Plus / Pro</b><p>Gói Free có Quick Task và Standard Task (duyệt 1 bước). Quy trình nhiều bước, duyệt nhiều cấp cần gói Plus.</p><button className="w-btn primary" onClick={() => navigate("/bang-gia")}>Xem gói Plus</button></div>
      ) : !list.length ? (
        <p className="wt-mute">{isOwner ? "Chưa có quy trình nào. Bấm “Quy trình mới” – VD: Tiếp nhận brief → Viết nội dung → Thiết kế → Duyệt → Xuất bản." : "Chưa có quy trình nào – chủ workspace tạo trong mục này."}</p>
      ) : list.map(t => (
        <div key={t.id} className="wfs-card">
          <div className="wfs-h"><b>{t.name}</b><span className="wt-mute">Phiên bản {t.version || 1} · {running(t.id)} việc đang chạy</span>{isOwner && <button className="w-btn ghost" onClick={() => setEdit(t)}>Sửa</button>}</div>
          <ol className="wfs-flow">{t.steps.map(s => <li key={s.id}><b>{s.name}</b><small>{name(s.ownerId)}{s.approvers.length ? ` · duyệt ${s.approvers.length} cấp` : s.output ? " · nộp kết quả" : ""}</small></li>)}</ol>
        </div>
      ))}
      {edit && <Editor w={w} initial={edit} onClose={() => setEdit(null)} />}
    </section>
  );
}
