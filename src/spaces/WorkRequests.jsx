// ONTA Work → Yêu cầu công việc: gửi yêu cầu đủ thông tin → người tiếp nhận chấp nhận (thành công việc),
// yêu cầu làm rõ hoặc từ chối kèm lý do. Mọi quyết định được lưu lịch sử.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { copyText } from "../lib/utils.js";
import { subToRequest, formUrl, FORM_LIMITS } from "../lib/publicForm.js";
import { Face, Sheet, shortDate, todayISO } from "./shared.jsx";
import { Ic } from "./WorkHome.jsx";
import { PRIOS, PMAP, PREFIX } from "./WorkTools.jsx";
import { REQ_STATUS, reqHandler, reqTransition } from "../lib/workReport.js";

const ACTION = { accept: "Chấp nhận", clarify: "Yêu cầu làm rõ", reject: "Từ chối", resubmit: "Bổ sung & gửi lại", create: "Gửi yêu cầu", form: "Gửi qua biểu mẫu", intake: "Tiếp nhận từ biểu mẫu" };

// ---------- Public Form (Plus): quản lý biểu mẫu + hàng chờ tiếp nhận ----------
function useForms(w) {
  const { backend } = useApp();
  const ids = (w.ws.forms || []).join(",");
  const [forms, setForms] = useState({});
  const [subs, setSubs] = useState({});
  useEffect(() => {
    const list = ids ? ids.split(",") : [];
    const offs = list.flatMap(fid => [
      backend.watchForm(fid, f => setForms(x => ({ ...x, [fid]: f })), () => {}),
      backend.watchFormSubs(fid, s => setSubs(x => ({ ...x, [fid]: s })), () => setSubs(x => ({ ...x, [fid]: [] })))
    ]);
    return () => offs.forEach(fn => fn && fn());
  }, [backend, ids]);
  const formList = Object.values(forms).filter(Boolean);
  const queue = Object.values(subs).flat().sort((a, b) => (a.at < b.at ? 1 : -1));
  return { forms: formList, queue, formOf: id => forms[id] };
}

function FormsSheet({ w, tier, forms, onClose }) {
  const { backend, notify } = useApp();
  const plus = tier === "plus" || tier === "pro";
  const [f, setF] = useState({ title: "", intro: "", receiverId: "" });
  const [busy, setBusy] = useState(false);
  const run = (fn, ok) => async () => { setBusy(true); try { await fn(); if (ok) notify(ok, "success"); } catch (e) { notify(e?.message || "Không thực hiện được.", "error"); } finally { setBusy(false); } };
  const create = run(async () => {
    if (!f.title.trim()) throw new Error("Đặt tên biểu mẫu – VD: Gửi yêu cầu thiết kế");
    await backend.createForm(w.ws, w.user, { title: f.title.trim().slice(0, FORM_LIMITS.title), intro: f.intro.trim().slice(0, FORM_LIMITS.intro), receiverId: f.receiverId });
    setF({ title: "", intro: "", receiverId: "" });
  }, "Đã tạo biểu mẫu – sao chép link gửi cho khách");
  return (
    <Sheet title="Biểu mẫu công khai" onClose={onClose} className="w-theme">
      <div className="w-form wf">
        <p className="wq-note">Khách hàng bên ngoài gửi brief qua link, không cần tài khoản. Mỗi bài gửi vào <b>hàng chờ “Từ biểu mẫu”</b> để người tiếp nhận kiểm tra – không tự thành công việc.</p>
        {!plus ? (
          <div className="wf-lock"><b>Tính năng của gói Work Plus</b><p>Workspace đang dùng gói Free. Nâng cấp Plus để tạo biểu mẫu nhận yêu cầu từ khách hàng.</p><button type="button" className="w-btn primary" onClick={() => navigate("/bang-gia")}>Xem gói Plus</button></div>
        ) : (
          <>
            {forms.map(x => (
              <div key={x.id} className="wf-row">
                <div><b>{x.title}</b><small>{x.enabled ? "Đang nhận yêu cầu" : "Đã tạm dừng"} · người tiếp nhận: {w.members.find(m => m.id === (x.receiverId || w.ws.ownerId))?.name || "chủ workspace"}</small><code>{formUrl(x.id)}</code></div>
                <div className="wf-act">
                  <button type="button" className="w-btn primary" onClick={async () => notify((await copyText(formUrl(x.id))) ? "Đã sao chép link biểu mẫu" : "Không sao chép được", "success")}>Sao chép link</button>
                  <a className="w-btn ghost" href={`#/f/${x.id}`} target="_blank" rel="noreferrer">Xem thử</a>
                  <button type="button" className="w-btn ghost" disabled={busy} onClick={run(() => backend.updateForm(x.id, { enabled: !x.enabled }), x.enabled ? "Đã tạm dừng biểu mẫu" : "Đã mở lại biểu mẫu")}>{x.enabled ? "Tạm dừng" : "Mở lại"}</button>
                  <button type="button" className="w-btn danger" disabled={busy} onClick={run(async () => { if (window.confirm(`Xoá biểu mẫu “${x.title}”? Link sẽ ngừng hoạt động, bài chưa tiếp nhận cũng bị xoá.`)) await backend.deleteForm(w.ws, x.id); }, "")}>Xoá</button>
                </div>
              </div>
            ))}
            <div className="wf-new">
              <b>{forms.length ? "Thêm biểu mẫu" : "Tạo biểu mẫu đầu tiên"}</b>
              <input value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="Tên biểu mẫu – VD: Gửi yêu cầu thiết kế" maxLength={FORM_LIMITS.title} />
              <textarea rows={2} value={f.intro} onChange={e => setF({ ...f, intro: e.target.value })} placeholder="Lời dẫn cho khách (tuỳ chọn) – VD: Mô tả sản phẩm, kích thước, thời hạn mong muốn" maxLength={FORM_LIMITS.intro} />
              <label className="wf-recv">Người tiếp nhận<select value={f.receiverId} onChange={e => setF({ ...f, receiverId: e.target.value })}><option value="">Chủ workspace</option>{w.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
              <button type="button" className="w-btn primary" disabled={busy} onClick={create}>Tạo biểu mẫu</button>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}

function Intake({ w, queue, formOf }) {
  const { backend, notify } = useApp();
  const me = w.user.id, owner = w.ws.ownerId;
  const [busy, setBusy] = useState("");
  const take = s => async () => {
    const form = formOf(s.formId); setBusy(s.id);
    try {
      await w.add(subToRequest(s, form, { by: me, ownerId: owner }), "Đã chuyển vào Trung tâm yêu cầu – chờ tiếp nhận");
      await backend.deleteFormSub(s.formId, s.id);
    } catch (e) { notify(e?.message || "Không chuyển được.", "error"); } finally { setBusy(""); }
  };
  const drop = s => async () => {
    if (!window.confirm("Xoá bài gửi này (rác / trùng)? Không khôi phục được.")) return;
    setBusy(s.id); try { await backend.deleteFormSub(s.formId, s.id); notify("Đã xoá bài gửi", "success"); } catch (e) { notify(e?.message || "Không xoá được.", "error"); } finally { setBusy(""); }
  };
  if (!queue.length) return <section className="wx-card wx-soon"><h2>Hàng chờ trống</h2><p className="wx-mute">Bài khách gửi qua biểu mẫu công khai sẽ hiện ở đây để kiểm tra trước khi thành yêu cầu chính thức.</p></section>;
  return queue.map(s => {
    const form = formOf(s.formId);
    const can = me === owner || me === (form?.receiverId || owner);
    return (
      <section key={s.id} className="wx-card wq-item">
        <div className="wq-top"><span className="wx-st review"><i />Chờ kiểm tra</span><b className="wq-t">{s.name}</b><span className="wq-src">{form?.title}</span></div>
        <p className="wq-meta">Liên hệ: <b>{s.contact}</b> · gửi lúc {new Date(s.at).toLocaleString("vi-VN")}{s.wantDue ? ` · mong muốn xong ${shortDate(s.wantDue)}` : ""}</p>
        <p className="wq-body wq-pre">{s.content}{s.link && <><br /><b>Tài liệu:</b> <a href={s.link} target="_blank" rel="noopener noreferrer nofollow">{s.link}</a></>}</p>
        <div className="wq-act">
          {can ? <>
            <button className="wx-btn teal sm" disabled={busy === s.id} onClick={take(s)}>Chuyển vào yêu cầu</button>
            <button className="wx-btn line sm danger" disabled={busy === s.id} onClick={drop(s)}>Xoá (rác / trùng)</button>
          </> : <span className="wx-mute">Người tiếp nhận: {w.members.find(m => m.id === (form?.receiverId || owner))?.name || "chủ workspace"}</span>}
        </div>
      </section>
    );
  });
}
const TONE = { new: "review", clarify: "doing", accepted: "ok", rejected: "risk" };

function RequestForm({ w, initial, onClose }) {
  const owner = w.ws.ownerId;
  const [f, setF] = useState({ title: "", goal: "", expected: "", dept: "", receiverId: owner, priority: "medium", wantDue: "", link: "", ...(initial || {}) });
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const editing = Boolean(initial?.id);
  const save = async e => {
    e.preventDefault();
    const now = new Date().toISOString();
    const body = { title: f.title.trim(), goal: f.goal.trim(), expected: f.expected.trim(), dept: f.dept.trim(), receiverId: f.receiverId, priority: f.priority, wantDue: f.wantDue, link: f.link.trim() };
    if (editing) await w.update(initial.id, { ...body, ...reqTransition(initial, "resubmit", { by: w.user.id, note: "Đã bổ sung thông tin" }) }, "Đã gửi lại yêu cầu");
    else await w.add({ kind: "request", ...body, requesterId: w.user.id, status: "new", createdAt: now, history: [{ at: now, by: w.user.id, action: "create", note: "" }] }, "Đã gửi yêu cầu");
    onClose();
  };
  return (
    <Sheet title={editing ? "Bổ sung yêu cầu" : "Gửi yêu cầu công việc"} onClose={onClose} className="w-theme">
      <form className="w-form" onSubmit={save}>
        {editing && initial.history?.length > 0 && <p className="wq-note">Cần làm rõ: <b>{[...initial.history].reverse().find(h => h.action === "clarify")?.note}</b></p>}
        <input className="w-title-in" required autoFocus value={f.title} onChange={set("title")} placeholder="Tên yêu cầu – VD: Thiết kế banner chương trình tháng 12" />
        <textarea required value={f.goal} onChange={set("goal")} rows={2} placeholder="Mục tiêu: vì sao cần việc này?" />
        <textarea required value={f.expected} onChange={set("expected")} rows={2} placeholder="Kết quả mong đợi: bàn giao cái gì, đạt tiêu chí nào?" />
        <div className="w-props">
          <label><span>Người tiếp nhận</span><select value={f.receiverId} onChange={set("receiverId")}>{w.members.map(m => <option key={m.id} value={m.id}>{m.name}{m.id === owner ? " (chủ workspace)" : ""}</option>)}</select></label>
          <label><span>Ưu tiên</span><select value={f.priority} onChange={set("priority")}>{PRIOS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          <label><span>Hạn mong muốn</span><input type="date" min={todayISO()} value={f.wantDue} onChange={set("wantDue")} /></label>
          <label><span>Bộ phận yêu cầu</span><input value={f.dept} onChange={set("dept")} placeholder="VD: Marketing" /></label>
        </div>
        <input value={f.link} onChange={set("link")} placeholder="Link tài liệu liên quan (tuỳ chọn)" />
        <div className="w-form-foot"><span /><button type="button" className="w-btn ghost" onClick={onClose}>Huỷ</button><button className="w-btn primary">{editing ? "Gửi lại" : "Gửi yêu cầu"}</button></div>
      </form>
    </Sheet>
  );
}

function AcceptForm({ w, req, onClose }) {
  const projects = w.items.filter(i => i.kind === "project");
  const [f, setF] = useState({ assigneeId: "", projectId: "", due: req.wantDue || "" });
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const who = id => w.members.find(m => m.id === id)?.name || "";
  const save = async e => {
    e.preventDefault();
    const now = new Date().toISOString();
    const seq = Math.max(0, ...w.items.filter(i => i.kind === "issue").map(i => i.seq || 0)) + 1;
    const desc = [`Mục tiêu: ${req.goal}`, `Kết quả mong đợi: ${req.expected}`, req.link && `Tài liệu: ${req.link}`, `Từ yêu cầu của ${who(req.requesterId)}${req.dept ? ` (${req.dept})` : ""}.`].filter(Boolean).join("\n");
    const issueId = await w.add({ kind: "issue", seq, title: req.title, desc, status: "todo", priority: req.priority || "medium", assigneeId: f.assigneeId, projectId: f.projectId, due: f.due, approverId: req.requesterId, requestId: req.id, createdAt: now }, `Đã tạo ${PREFIX}-${seq}`);
    await w.update(req.id, { ...reqTransition(req, "accept", { by: w.user.id, issueId: typeof issueId === "string" ? issueId : "" }), issueSeq: seq }, "Đã chấp nhận yêu cầu");
    onClose();
  };
  return (
    <Sheet title="Chấp nhận & giao việc" onClose={onClose} className="w-theme">
      <form className="w-form" onSubmit={save}>
        <p className="wq-note">Yêu cầu <b>{req.title}</b> sẽ thành công việc {PREFIX}-… Người yêu cầu là người duyệt kết quả.</p>
        <div className="w-props">
          <label><span>Người phụ trách</span><select required value={f.assigneeId} onChange={set("assigneeId")}><option value="">— Chọn người —</option>{w.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <label><span>Dự án</span><select value={f.projectId} onChange={set("projectId")}><option value="">Không thuộc dự án</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label><span>Hạn</span><input type="date" value={f.due} onChange={set("due")} /></label>
        </div>
        <div className="w-form-foot"><span /><button type="button" className="w-btn ghost" onClick={onClose}>Huỷ</button><button className="w-btn primary">Chấp nhận & tạo việc</button></div>
      </form>
    </Sheet>
  );
}

export default function WorkRequests({ w, onOpen, tier = "free" }) {
  const { forms, queue, formOf } = useForms(w);
  const [formsOpen, setFormsOpen] = useState(false);
  const owner = w.ws.ownerId, me = w.user.id;
  const reqs = w.items.filter(i => i.kind === "request").sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
  const mineToHandle = reqs.filter(r => r.status === "new" && reqHandler(r, owner) === me);
  const sent = reqs.filter(r => r.requesterId === me);
  const [tab, setTab] = useState(mineToHandle.length ? "todo" : "sent");
  const [form, setForm] = useState(null);
  const [accepting, setAccepting] = useState(null);
  const [openId, setOpenId] = useState("");
  const list = tab === "todo" ? mineToHandle : tab === "sent" ? sent : reqs;
  const who = id => w.members.find(m => m.id === id);

  const decide = async (r, action) => {
    const note = window.prompt(action === "reject" ? "Lý do từ chối (bắt buộc):" : "Cần bổ sung thông tin gì? (bắt buộc)");
    if (note === null) return;
    try { await w.update(r.id, reqTransition(r, action, { by: me, note }), action === "reject" ? "Đã từ chối yêu cầu" : "Đã gửi yêu cầu làm rõ"); }
    catch (e) { window.alert(e.message); }
  };

  return (
    <div className="wx-page wq">
      <div className="wx-head">
        <div><h1>Yêu cầu công việc</h1><p>Tiếp nhận, phân loại và giao yêu cầu – không giao việc thiếu thông tin, rõ trách nhiệm ngay từ đầu.</p></div>
        <div className="wq-head-act">
          {owner === me && <button className="wx-btn line" onClick={() => setFormsOpen(true)}>Biểu mẫu công khai{tier === "free" ? " · Plus" : ""}</button>}
          <button className="wx-btn teal" onClick={() => setForm({})}><Ic n="send" size={16} /> Gửi yêu cầu</button>
        </div>
      </div>
      <div className="wq-tabs">
        {[["todo", "Cần tôi xử lý", mineToHandle.length], ["sent", "Tôi đã gửi", sent.length], ["all", "Tất cả", reqs.length], ...(forms.length || queue.length ? [["intake", "Từ biểu mẫu", queue.length]] : [])].map(([id, t, n]) => <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{t}{n ? <em>{n}</em> : null}</button>)}
      </div>

      {tab === "intake" ? <Intake w={w} queue={queue} formOf={formOf} /> : list.length ? list.map(r => {
        const canHandle = r.status === "new" && reqHandler(r, owner) === me;
        const canResubmit = r.status === "clarify" && r.requesterId === me;
        const canReject = r.status === "clarify" && reqHandler(r, owner) === me;
        const rq = who(r.requesterId), rc = who(reqHandler(r, owner));
        const open = openId === r.id;
        const issue = r.issueId && w.items.find(i => i.id === r.issueId);
        return (
          <section key={r.id} className="wx-card wq-item">
            <div className="wq-top">
              <span className={`wx-st ${TONE[r.status]}`}><i />{REQ_STATUS[r.status]}</span>
              <b className="wq-t">{r.title}</b>
              <span className="w-prio" style={{ color: PMAP[r.priority]?.color }}>{PMAP[r.priority]?.label}</span>
            </div>
            <p className="wq-meta">{r.external && <><b>{r.external.name}</b> ({r.external.contact}) qua biểu mẫu · tiếp nhận bởi </>}{rq && <><Face id={rq.id} name={rq.name} size={20} /> {rq.name}{r.dept && !r.external ? ` · ${r.dept}` : ""}</>} → {rc?.name || "Chủ workspace"}{r.wantDue ? ` · mong muốn xong ${shortDate(r.wantDue)}` : ""}</p>
            <p className="wq-body wq-pre"><b>{r.source === "form" ? "Nội dung khách gửi:" : "Mục tiêu:"}</b> {r.goal}{r.expected && <><br /><b>Kết quả mong đợi:</b> {r.expected}</>}{r.link && <><br /><b>Tài liệu:</b> <a href={r.link} target="_blank" rel="noreferrer">{r.link}</a></>}</p>
            {r.status === "clarify" && <p className="wq-note">Cần làm rõ: <b>{[...(r.history || [])].reverse().find(h => h.action === "clarify")?.note}</b></p>}
            {r.status === "rejected" && <p className="wq-note bad">Lý do từ chối: <b>{[...(r.history || [])].reverse().find(h => h.action === "reject")?.note}</b></p>}
            <div className="wq-act">
              {canHandle && <>
                <button className="wx-btn teal sm" onClick={() => setAccepting(r)}><Ic n="check" size={14} stroke={2.4} /> Chấp nhận</button>
                <button className="wx-btn line sm" onClick={() => decide(r, "clarify")}>Yêu cầu làm rõ</button>
                <button className="wx-btn line sm danger" onClick={() => decide(r, "reject")}>Từ chối</button>
              </>}
              {canResubmit && <button className="wx-btn teal sm" onClick={() => setForm(r)}>Bổ sung & gửi lại</button>}
              {canReject && !canResubmit && <button className="wx-btn line sm danger" onClick={() => decide(r, "reject")}>Từ chối</button>}
              {issue && <button className="wx-btn line sm" onClick={() => onOpen(issue)}>Mở việc {PREFIX}-{issue.seq}</button>}
              <button className="wx-link" onClick={() => setOpenId(open ? "" : r.id)}>{open ? "Ẩn lịch sử" : `Lịch sử (${(r.history || []).length})`}</button>
            </div>
            {open && <ol className="wq-hist">{(r.history || []).map((h, k) => <li key={k}><b>{h.action === "form" ? r.external?.name || "Khách" : who(h.by)?.name || "Ai đó"}</b> {ACTION[h.action]?.toLowerCase() || h.action}{h.note ? `: “${h.note}”` : ""}<small>{new Date(h.at).toLocaleString("vi-VN")}</small></li>)}</ol>}
          </section>
        );
      }) : (
        <section className="wx-card wx-soon">
          <h2>{tab === "todo" ? "Không có yêu cầu nào chờ bạn" : tab === "sent" ? "Bạn chưa gửi yêu cầu nào" : "Chưa có yêu cầu nào"}</h2>
          <p className="wx-mute">Cần người khác làm việc gì? Gửi yêu cầu kèm mục tiêu, kết quả mong đợi và hạn mong muốn. Người tiếp nhận chấp nhận thì yêu cầu thành công việc có người phụ trách; thiếu thông tin thì họ hỏi lại, không giao việc mơ hồ.</p>
          <button className="wx-btn teal" onClick={() => setForm({})}>Gửi yêu cầu đầu tiên</button>
        </section>
      )}

      {form && <RequestForm w={w} initial={form.id ? form : null} onClose={() => setForm(null)} />}
      {formsOpen && <FormsSheet w={w} tier={tier} forms={forms} onClose={() => setFormsOpen(false)} />}
      {accepting && <AcceptForm w={w} req={accepting} onClose={() => setAccepting(null)} />}
    </div>
  );
}
