// Bắt đầu bài nhóm trong 1 phút (góp ý "ONTA Social Activation"): thay vì bắt người mới tự thiết lập rồi mới thấy giá trị,
// ONTA đưa họ vào 1 trong 3 mục đích thật: có đề bài → kế hoạch nháp · tạo nhanh · được mời → link nhận phần.
// Kế hoạch đọc từ đề bằng quy tắc cố định (lib/briefPlan.js) – người tạo xem, sửa rồi mới tạo nhóm.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Glyph } from "./Glyph.jsx";
import { navigate } from "../lib/router.js";
import { track as jt } from "../lib/tracker.js";
import { addDays, formatDate, todayStr } from "../lib/date.js";
import { KINDS, parseBrief, framePlan, planToDrafts, finalOf } from "../lib/briefPlan.js";

// Giữ bản nháp trong phiên: xoay điện thoại, đổi cỡ cửa sổ, lỡ bấm sang trang khác vẫn không mất đề đã dán / phần đã sửa
const KEY = uid => `onta_qs_${uid}`;
const loadDraft = uid => { try { return JSON.parse(sessionStorage.getItem(KEY(uid)) || "null"); } catch { return null; } };
const saveDraft = (uid, d) => { try { if (d) sessionStorage.setItem(KEY(uid), JSON.stringify(d)); else sessionStorage.removeItem(KEY(uid)); } catch { /* trình duyệt chặn lưu trữ */ } };

const codeFrom = s => { const t = String(s || "").trim(); const m = t.match(/\/m\/([A-Za-z0-9]{4,12})/) || t.match(/^([A-Za-z0-9]{4,12})$/); return m ? m[1].toUpperCase() : ""; };

export default function QuickStart({ onClose, kind: kind0 = "", inline = false }) {
  const { actions, user } = useApp();
  const [saved] = useState(() => (kind0 ? null : loadDraft(user.id)));
  const [step, setStep] = useState(saved?.step || (kind0 ? "quick" : "pick"));
  const [brief, setBrief] = useState(saved?.brief || "");
  const [code, setCode] = useState("");
  const [plan, setPlan] = useState(saved?.plan || null); // { name, kind, deadline, parts:[{title, expectedOutput}], requirements, source, mine, open }
  const [quick, setQuick] = useState(saved?.quick || { name: "", kind: KINDS.find(k => String(kind0).includes(k)) || "Tiểu luận", deadline: addDays(todayStr(), 14) });
  useEffect(() => { if (!kind0) saveDraft(user.id, step === "pick" && !brief ? null : { step: step === "join" ? "pick" : step, brief, plan, quick }); }, [step, brief, plan, quick, kind0, user.id]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { if (kind0) jt("start_pick", { meta: "quick" }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = s => { setStep(s); setErr(""); jt("start_pick", { meta: s }); };
  const fromBrief = () => {
    const p = parseBrief(brief);
    setPlan({ name: p.title, kind: p.kind, deadline: p.deadline || addDays(todayStr(), 14), parts: p.parts, requirements: p.requirements, source: p.source, size: p.size, mine: -1, open: false, guessedDeadline: !p.deadline });
    setStep("preview");
    jt("plan_preview", { meta: p.source });
  };
  const fromQuick = e => {
    e.preventDefault();
    const p = framePlan(quick.kind);
    setPlan({ ...p, name: quick.name.trim(), deadline: quick.deadline, mine: -1, open: false });
    setStep("preview");
    jt("plan_preview", { meta: "quick" });
  };
  const goJoin = e => {
    e.preventDefault();
    const c = codeFrom(code);
    if (!c) { setErr("Dán link mời (…/m/MÃ) hoặc nhập mã 6 ký tự nhóm trưởng gửi."); return; }
    onClose?.();
    navigate(`/m/${c}`);
  };

  const setPart = (i, title) => setPlan(p => ({ ...p, parts: p.parts.map((x, k) => (k === i ? { ...x, title } : x)) }));
  const delPart = i => setPlan(p => ({ ...p, parts: p.parts.filter((_, k) => k !== i), mine: p.mine === i ? -1 : p.mine > i ? p.mine - 1 : p.mine }));
  const addPart = () => setPlan(p => ({ ...p, parts: [...p.parts, { title: "", expectedOutput: "" }] }));
  const valid = plan && plan.name.trim() && plan.deadline > todayStr() && plan.parts.filter(x => x.title.trim()).length >= 1;
  const drafts = useMemo(() => (plan ? planToDrafts({ ...plan, leaderId: user.id, bufferDays: 2 }) : []), [plan, user.id]);

  const create = async () => {
    if (!valid) return;
    setBusy(true);
    try {
      const desc = [brief.trim(), plan.requirements?.length ? `Yêu cầu ONTA nhận ra:\n- ${plan.requirements.join("\n- ")}` : ""].filter(Boolean).join("\n\n").slice(0, 3000);
      const id = await actions.createProject({ name: plan.name.trim().slice(0, 80), course: "", description: desc, deadline: plan.deadline, bufferDays: 2, kind: plan.kind, joinMode: plan.open ? "open" : "approve" }, drafts);
      saveDraft(user.id, null);
      onClose?.();
      navigate(`/projects/${id}?invite=1`);
    } catch { /* đã báo lỗi */ } finally { setBusy(false); }
  };

  const head = (t, sub) => (
    <div className="qs-head">
      {step !== "pick" && !kind0 && <button className="qs-back" onClick={() => setStep(step === "preview" ? (brief ? "brief" : "quick") : "pick")} aria-label="Quay lại"><Glyph name="back" size={18} /></button>}
      <div><span className="qs-eyebrow">ONTA EDUCATION</span><h2>{t}</h2>{sub && <p>{sub}</p>}</div>
    </div>
  );

  return (
    <div className={`qs ${inline ? "inline" : ""}`}>
      {step === "pick" && (
        <>
          {head("Bắt đầu bài nhóm trong 1 phút", "Không cần thiết lập phức tạp. Chọn cách bạn muốn bắt đầu.")}
          <div className="qs-opts">
            <button onClick={() => pick("brief")}><i><Glyph name="doc" size={20} /></i><span><b>Tôi có đề bài rồi</b><small>Dán đề bài – ONTA chia sẵn các phần để cả nhóm chọn</small></span><Glyph name="arrow" size={16} /></button>
            <button onClick={() => pick("quick")}><i><Glyph name="layers" size={20} /></i><span><b>Tôi muốn tạo nhóm nhanh</b><small>Nhập tên bài và hạn nộp</small></span><Glyph name="arrow" size={16} /></button>
            <button onClick={() => pick("join")}><i><Glyph name="users" size={20} /></i><span><b>Tôi được mời vào nhóm</b><small>Mở link / mã mời và chọn ngay phần của bạn</small></span><Glyph name="arrow" size={16} /></button>
          </div>
        </>
      )}

      {step === "brief" && (
        <>
          {head("Dán đề bài của nhóm", "Copy nguyên văn từ tin nhắn giảng viên, file đề hoặc LMS. ONTA tìm các mục, hạn nộp và yêu cầu trình bày.")}
          <textarea className="qs-brief" autoFocus value={brief} onChange={e => setBrief(e.target.value)} maxLength={6000} aria-label="Đề bài"
            placeholder={"Ví dụ:\nĐề tài: …\n1. …\n2. …\nHạn nộp: dd/mm"} />
          <div className="qs-act">
            <small>{brief.trim().length < 15 ? "Dán ít nhất một câu của đề bài" : "Bạn sẽ xem và sửa trước khi tạo nhóm"}</small>
            <button className="btn btn-primary" disabled={brief.trim().length < 15} onClick={fromBrief}>Xem kế hoạch nhóm →</button>
          </div>
        </>
      )}

      {step === "quick" && (
        <form onSubmit={fromQuick}>
          {head("Tạo nhóm nhanh", "Chỉ cần tên bài và hạn nộp – các phần việc có sẵn theo loại bài, sửa được.")}
          <label className="qs-f"><span>Tên bài / nhóm</span><input autoFocus required maxLength={80} value={quick.name} onChange={e => setQuick(q => ({ ...q, name: e.target.value }))} placeholder="Ví dụ: Tiểu luận Marketing căn bản" /></label>
          <div className="qs-row">
            <label className="qs-f"><span>Loại bài</span><select value={quick.kind} onChange={e => setQuick(q => ({ ...q, kind: e.target.value }))}>{KINDS.map(k => <option key={k}>{k}</option>)}</select></label>
            <label className="qs-f"><span>Hạn nộp</span><input type="date" required min={addDays(todayStr(), 1)} value={quick.deadline} onChange={e => setQuick(q => ({ ...q, deadline: e.target.value }))} /></label>
          </div>
          <div className="qs-act"><span />{kind0 && <button type="button" className="btn btn-outline" onClick={onClose}>Huỷ</button>}<button className="btn btn-primary" disabled={!quick.name.trim()}>Xem kế hoạch nhóm →</button></div>
        </form>
      )}

      {step === "join" && (
        <form onSubmit={goJoin}>
          {head("Mở lời mời", "Dán link nhóm trưởng gửi trong Zalo, hoặc nhập mã 6 ký tự.")}
          <label className="qs-f"><span>Link hoặc mã mời</span><input autoFocus value={code} onChange={e => { setCode(e.target.value); setErr(""); }} placeholder="https://…/m/ABC123 hoặc ABC123" /></label>
          {err && <p className="qs-err" role="alert">{err}</p>}
          <div className="qs-act"><span /><button className="btn btn-primary" disabled={!code.trim()}>Xem các phần việc →</button></div>
        </form>
      )}

      {step === "preview" && plan && (
        <>
          {head("Bản nháp kế hoạch nhóm", plan.source === "brief" ? `ONTA tìm thấy ${plan.parts.length} phần trong đề. Sửa tên, thêm, bớt tuỳ ý.` : "Khung phần theo loại bài – sửa cho đúng đề của bạn.")}
          <div className="qs-row">
            <label className="qs-f grow"><span>Tên bài / nhóm</span><input value={plan.name} maxLength={80} onChange={e => setPlan(p => ({ ...p, name: e.target.value }))} placeholder="Đặt tên để bạn bè nhận ra" /></label>
            <label className="qs-f"><span>Hạn nộp{plan.guessedDeadline ? " (chưa thấy trong đề)" : ""}</span><input type="date" min={addDays(todayStr(), 1)} value={plan.deadline} onChange={e => setPlan(p => ({ ...p, deadline: e.target.value, guessedDeadline: false }))} /></label>
          </div>
          <div className="qs-parts">
            <div className="qs-parts-h"><b>Các phần để thành viên tự chọn</b><small>Chọn ● nếu bạn tự làm một phần</small></div>
            <ol>
              {plan.parts.map((x, i) => (
                <li key={i}>
                  <span className="qs-n">{i + 1}</span>
                  <input value={x.title} maxLength={90} onChange={e => setPart(i, e.target.value)} aria-label={`Phần ${i + 1}`} placeholder="Tên phần" />
                  <button type="button" className={`qs-mine ${plan.mine === i ? "on" : ""}`} onClick={() => setPlan(p => ({ ...p, mine: p.mine === i ? -1 : i }))} aria-pressed={plan.mine === i} title="Phần tôi làm">{plan.mine === i ? "● Tôi làm" : "○ Tôi làm"}</button>
                  <button type="button" className="qs-x" onClick={() => delPart(i)} aria-label={`Xoá phần ${i + 1}`} disabled={plan.parts.length <= 1}>×</button>
                </li>
              ))}
            </ol>
            {plan.parts.length < 12 && <button type="button" className="qs-add" onClick={addPart}>＋ Thêm phần</button>}
            <p className="qs-final"><Glyph name="check" size={15} />Cuối cùng: <b>{finalOf(plan.kind)[0]}</b> – bạn (nhóm trưởng), sau khi các phần xong · trước {formatDate(drafts[drafts.length - 1]?.dueDate || plan.deadline)}</p>
            {drafts[0] && <p className="qs-due">Các phần nên xong trước <b>{formatDate(drafts[0].dueDate)}</b> để còn thời gian ghép bài.</p>}
          </div>
          {plan.requirements?.length > 0 && (
            <div className="qs-reqs"><b>Yêu cầu ONTA nhận ra trong đề</b><ul>{plan.requirements.map(r => <li key={r}>{r}</li>)}</ul><small>Lưu vào mô tả nhóm để cả nhóm cùng xem.</small></div>
          )}
          <label className="qs-open"><input type="checkbox" checked={plan.open} onChange={e => setPlan(p => ({ ...p, open: e.target.checked }))} />
            <span><b>Ai có link mời là vào nhóm ngay, không cần duyệt</b><small>{plan.open ? "Hợp khi chỉ gửi vào nhóm Zalo kín của nhóm. Bật lại duyệt bất cứ lúc nào trong Thành viên." : "Đang để duyệt từng người (an toàn hơn): người mở link chọn sẵn phần, bạn được báo ngay và bấm Đồng ý là họ có phần luôn."}</small></span></label>
          <div className="qs-act">
            <small>Tạo xong bạn có link mời để gửi vào nhóm Zalo.</small>
            <button className="btn btn-primary" disabled={!valid || busy} onClick={create}>{busy ? "Đang tạo…" : "Tạo nhóm & lấy link mời"}</button>
          </div>
        </>
      )}
    </div>
  );
}
