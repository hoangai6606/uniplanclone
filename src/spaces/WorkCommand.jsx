// ONTA Work Pro – Trung tâm điều hành (đặc tả V.3): toàn cảnh cho lãnh đạo, danh mục dự án, nguồn lực & sức chứa,
// kiểm soát thay đổi. Mọi con số truy về dữ liệu gốc; không đủ dữ liệu thì nói rõ.
import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { Face, todayISO, shortDate } from "./shared.jsx";
import { PREFIX } from "./WorkTools.jsx";
import { portfolio, capacity, changeImpact, cleanChange, deptSummary, CHANGE_STATUS, DEFAULT_CAPACITY } from "../lib/workPro.js";
import { dueChange } from "../lib/workTask.js";
import { logEvent } from "./WorkTask.jsx";

const HEALTH = { late: ["bad", "Trễ"], risk: ["warn", "Có rủi ro"], ok: ["ok", "Đúng kế hoạch"], empty: ["mute", "Chưa có việc"] };
const TABS = [["overview", "Toàn cảnh"], ["portfolio", "Danh mục dự án"], ["capacity", "Nguồn lực"], ["changes", "Kiểm soát thay đổi"]];

function Portfolio({ pf, onOpenProject }) {
  if (!pf.length) return <p className="wt-mute">Chưa có dự án. Tạo dự án ở “Dự án & Quy trình”, thêm mốc trong phần sửa dự án.</p>;
  return (
    <div className="wc-list">{pf.map(x => (
      <div key={x.p.id} className="wc-proj">
        <div className="wc-proj-h"><b>{x.p.name}</b><span className={`wc-tag ${HEALTH[x.health][0]}`}>{HEALTH[x.health][1]}</span><small>{x.dept}{x.p.due ? ` · hạn ${shortDate(x.p.due)}` : ""}</small>
          <button className="w-btn ghost" onClick={() => onOpenProject(x.p.id)}>Mở dự án</button></div>
        <div className="wc-bar"><i style={{ width: `${x.progress || 0}%` }} /></div>
        <p className="wc-meta">{x.progress == null ? "Chưa có việc" : `${x.progress}% · ${x.done}/${x.total} việc xong`} · {x.late} quá hạn · {x.blocked} bị chặn{x.nextMs ? ` · mốc kế tiếp: ${x.nextMs.name} (${shortDate(x.nextMs.date)})` : ""}</p>
        {x.milestones.length > 0 && <ol className="wc-ms">{x.milestones.map((m, k) => <li key={k} className={m.done ? "done" : m.date < todayISO() ? "late" : ""}>{m.done ? "✓ " : ""}{m.name}<small>{shortDate(m.date)}</small></li>)}</ol>}
        {x.reasons.length > 0 && <ul className="wc-why">{x.reasons.map((r, k) => <li key={k}>{r}</li>)}</ul>}
      </div>
    ))}</div>
  );
}

function Capacity({ w, cap, onOpen }) {
  const { backend, notify } = useApp();
  const isOwner = w.ws.ownerId === w.user.id;
  const name = id => w.members.find(m => m.id === id)?.name || "";
  const proj = id => w.items.find(p => p.id === id)?.name || "Không thuộc dự án";
  const setCap = async (id, v) => {
    const n = Math.max(1, Math.min(80, Number(v) || DEFAULT_CAPACITY));
    try { await backend.updateWorkspace(w.ws.id, { capacity: { ...(w.ws.capacity || {}), [id]: n } }); notify(`Đã lưu sức chứa ${name(id)}: ${n} giờ/tuần`, "success"); } catch (e) { notify(e?.message || "Không lưu được", "error"); }
  };
  return (
    <>
      <p className="wt-mute">Giờ ước lượng của việc đang mở được chia đều theo ngày làm việc từ hôm nay tới hạn, cộng theo tuần. Vượt sức chứa = quá tải; quá tải với việc của từ 2 dự án = xung đột nguồn lực. {cap.unestimated ? <b>{cap.unestimated} việc chưa có ước lượng giờ hoặc hạn – không được tính; mở việc → Sửa thông tin → “Ước lượng (giờ)”.</b> : "Mọi việc đang mở đều đã có ước lượng."}</p>
      <div className="wc-cap">
        <div className="wc-cap-row wc-cap-h"><span>Thành viên</span><span>Sức chứa</span>{cap.weeks.map(wk => <span key={wk}>Tuần {shortDate(wk)}</span>)}</div>
        {cap.rows.map(r => (
          <div key={r.m.id} className="wc-cap-row">
            <span className="wc-who"><Face id={r.m.id} name={r.m.name} size={24} />{r.m.name}{r.unestimated.length ? <small>{r.unestimated.length} việc chưa ước lượng</small> : null}</span>
            <span>{isOwner ? <input type="number" min="1" max="80" defaultValue={r.cap} onBlur={e => Number(e.target.value) !== r.cap && setCap(r.m.id, e.target.value)} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} aria-label={`Sức chứa của ${r.m.name}`} /> : r.cap}<small> giờ</small></span>
            {r.weeks.map(wk => <span key={wk.w} className={wk.over ? "over" : wk.hours > r.cap * 0.8 ? "near" : ""} title={wk.tasks.map(t => `${PREFIX}-${t.seq} ${t.title}`).join("\n")}><b>{wk.hours}</b>/{r.cap}</span>)}
          </div>
        ))}
      </div>
      <h4 className="wc-h4">Quá tải & xung đột ({cap.conflicts.length})</h4>
      {cap.conflicts.length ? cap.conflicts.map((c, k) => (
        <div key={k} className={`wc-conf ${c.multiProject ? "multi" : ""}`}>
          <b>{c.member.name} – tuần {shortDate(c.week)}: {c.hours}/{c.cap} giờ{c.multiProject ? " · xung đột giữa các dự án" : ""}</b>
          <ul>{c.tasks.map(t => <li key={t.id}><button className="w-link" onClick={() => onOpen(t)}>{PREFIX}-{t.seq} {t.title}</button> · {proj(t.projectId)} · {t.estimate} giờ · hạn {shortDate(t.due)}</li>)}</ul>
          <small>Hướng xử lý: dời hạn (gửi đề xuất thay đổi), giao bớt cho người còn sức chứa, hoặc giảm phạm vi.</small>
        </div>
      )) : <p className="wt-mute">Không ai quá tải trong {cap.weeks.length} tuần tới theo dữ liệu đã ước lượng.</p>}
    </>
  );
}

function Changes({ w, onOpen }) {
  const { notify } = useApp();
  const today = todayISO();
  const isOwner = w.ws.ownerId === w.user.id;
  const list = w.items.filter(i => i.kind === "change").sort((a, b) => (a.status === "pending") === (b.status === "pending") ? (a.at < b.at ? 1 : -1) : a.status === "pending" ? -1 : 1);
  const targets = w.items.filter(i => i.kind === "project" || (i.kind === "issue" && i.status !== "done"));
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const name = id => w.members.find(m => m.id === id)?.name || "";
  const preview = f?.targetId ? changeImpact(f, w.items, { today }) : [];
  const send = async e => {
    e.preventDefault(); setBusy(true);
    try {
      const seq = Math.max(0, ...list.map(c => c.seq || 0)) + 1;
      await w.add(cleanChange(f, w.items, { by: w.user.id, seq }), `Đã gửi đề xuất thay đổi CR-${seq}`);
      setF(null);
    } catch (x) { notify(x?.message || "Không gửi được.", "error"); } finally { setBusy(false); }
  };
  const decide = (c, status) => async () => {
    const note = window.prompt(status === "approved" ? "Ghi chú khi duyệt (tuỳ chọn):" : "Lý do từ chối (bắt buộc):", "");
    if (note === null || (status === "rejected" && !note.trim())) return;
    setBusy(true);
    try {
      const now = new Date().toISOString();
      await w.update(c.id, { status, decidedBy: w.user.id, decidedAt: now, decisionNote: note.trim() }, status === "approved" ? `Đã duyệt CR-${c.seq}` : `Đã từ chối CR-${c.seq}`);
      const t = w.items.find(i => i.id === c.targetId);
      if (status === "approved" && c.type === "deadline" && t) {
        if (t.kind === "issue") { await w.update(t.id, dueChange(t, c.newDue, { by: w.user.id, reason: `Thay đổi CR-${c.seq} đã duyệt: ${c.reason}`, now })); await logEvent(w, t.id, `đổi hạn → ${shortDate(c.newDue)} theo thay đổi CR-${c.seq} đã duyệt`); }
        else await w.update(t.id, { due: c.newDue, dueLog: [...(t.dueLog || []), { from: t.due || "", to: c.newDue, by: w.user.id, at: now, reason: `CR-${c.seq}: ${c.reason}` }] }, `Đã cập nhật hạn dự án theo CR-${c.seq}`);
      }
    } catch (x) { notify(x?.message || "Không thực hiện được.", "error"); } finally { setBusy(false); }
  };
  return (
    <>
      <div className="wc-row-end"><span className="wt-mute">Đổi hạn hoặc phạm vi phải qua đề xuất – chủ workspace duyệt mới áp dụng, lịch sử được giữ.</span><button className="w-btn primary" onClick={() => setF({ targetId: "", type: "deadline", newDue: "", detail: "", extraHours: "", reason: "" })}>＋ Đề xuất thay đổi</button></div>
      {f && (
        <form className="wc-form" onSubmit={send}>
          <div className="w-props">
            <label><span>Thay đổi cho</span><select required value={f.targetId} onChange={e => setF({ ...f, targetId: e.target.value })}><option value="">— Chọn dự án / việc —</option>
              <optgroup label="Dự án">{targets.filter(t => t.kind === "project").map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>
              <optgroup label="Việc đang mở">{targets.filter(t => t.kind === "issue").map(t => <option key={t.id} value={t.id}>{PREFIX}-{t.seq} {t.title}</option>)}</optgroup></select></label>
            <label><span>Loại</span><select value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option value="deadline">Đổi hạn</option><option value="scope">Đổi phạm vi</option></select></label>
            {f.type === "deadline" ? <label><span>Hạn mới</span><input type="date" required value={f.newDue} onChange={e => setF({ ...f, newDue: e.target.value })} /></label>
              : <label><span>Giờ công phát sinh</span><input type="number" min="0" value={f.extraHours} onChange={e => setF({ ...f, extraHours: e.target.value })} placeholder="VD: 12" /></label>}
          </div>
          {f.type === "scope" && <textarea required rows={2} value={f.detail} onChange={e => setF({ ...f, detail: e.target.value })} placeholder="Phạm vi thay đổi – thêm / bớt gì so với ban đầu" />}
          <textarea required rows={2} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="Lý do – VD: Khách đổi brief ngày 10/12" />
          {preview.length > 0 && <div className="wc-impact"><b>Tác động dự kiến</b><ul>{preview.map((x, k) => <li key={k}>{x}</li>)}</ul></div>}
          <div className="wc-row-end"><button type="button" className="w-btn ghost" onClick={() => setF(null)}>Huỷ</button><button className="w-btn primary" disabled={busy}>Gửi đề xuất</button></div>
        </form>
      )}
      {list.length ? list.map(c => {
        const imp = c.status === "pending" ? changeImpact(c, w.items, { today }) : [];
        const t = w.items.find(i => i.id === c.targetId);
        return (
          <div key={c.id} className={`wc-change ${c.status}`}>
            <div className="wc-proj-h"><b>CR-{c.seq} · {c.type === "deadline" ? "Đổi hạn" : "Đổi phạm vi"} · {c.targetName}</b><span className={`wc-tag ${c.status === "approved" ? "ok" : c.status === "rejected" ? "bad" : "warn"}`}>{CHANGE_STATUS[c.status]}</span></div>
            <p className="wc-meta">{name(c.by)} đề xuất {new Date(c.at).toLocaleString("vi-VN")}{c.type === "deadline" ? ` · ${c.oldDue ? shortDate(c.oldDue) : "chưa có hạn"} → ${shortDate(c.newDue)}` : c.extraHours ? ` · thêm ${c.extraHours} giờ công` : ""}</p>
            {c.detail && <p className="wt-pre">{c.detail}</p>}
            <p><b>Lý do:</b> {c.reason}</p>
            {imp.length > 0 && <div className="wc-impact"><b>Tác động</b><ul>{imp.map((x, k) => <li key={k}>{x}</li>)}</ul></div>}
            {c.status !== "pending" && <p className="wc-meta">{CHANGE_STATUS[c.status]} bởi {name(c.decidedBy)} · {new Date(c.decidedAt).toLocaleString("vi-VN")}{c.decisionNote ? ` · “${c.decisionNote}”` : ""}{c.status === "approved" && c.type === "deadline" ? " · hạn đã được cập nhật" : ""}</p>}
            <div className="wc-row-end">
              {t?.kind === "issue" && <button className="w-btn ghost" onClick={() => onOpen(t)}>Mở việc</button>}
              {isOwner && c.status === "pending" && <><button className="w-btn ghost wt-bad" disabled={busy} onClick={decide(c, "rejected")}>Từ chối</button><button className="w-btn primary" disabled={busy} onClick={decide(c, "approved")}>Duyệt & áp dụng</button></>}
            </div>
          </div>
        );
      }) : !f && <p className="wt-mute">Chưa có đề xuất thay đổi nào.</p>}
    </>
  );
}

export default function WorkCommand({ w, tier, onOpen, onOpenProject }) {
  const [tab, setTab] = useState("overview");
  const today = todayISO();
  const pf = useMemo(() => portfolio(w.items, today), [w.items, today]);
  const cap = useMemo(() => capacity(w.items, w.members, { cap: w.ws.capacity || {}, today, weeks: 4 }), [w.items, w.members, w.ws.capacity, today]);
  const depts = useMemo(() => deptSummary(pf, w.items, today), [pf, w.items, today]);
  const pendingCh = w.items.filter(i => i.kind === "change" && i.status === "pending");
  if (tier !== "pro") {
    return (
      <div className="wx-page wc"><div className="wx-head"><div><h1>Điều hành</h1><p>Toàn cảnh nhiều phòng ban, danh mục dự án, nguồn lực và kiểm soát thay đổi.</p></div></div>
        <section className="wx-card wf-lock"><b>Tính năng của gói Work Pro</b><p>Gói Pro dành cho doanh nghiệp nhiều phòng ban và dự án: phát hiện xung đột nguồn lực, đánh giá tác động trước khi đổi hạn / phạm vi, báo cáo cho lãnh đạo theo phòng ban.</p><button className="w-btn primary" onClick={() => navigate("/bang-gia")}>Xem gói Pro</button></section>
      </div>
    );
  }
  return (
    <div className="wx-page wc">
      <div className="wx-head"><div><h1>Điều hành</h1><p>Toàn cảnh cho lãnh đạo – mỗi con số bấm vào được để xem dữ liệu gốc.</p></div></div>
      <div className="wq-tabs">{TABS.map(([id, t]) => <button key={id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{t}{id === "changes" && pendingCh.length ? <em>{pendingCh.length}</em> : id === "capacity" && cap.conflicts.length ? <em>{cap.conflicts.length}</em> : null}</button>)}</div>
      <section className="wx-card wc-body">
        {tab === "overview" && (
          <>
            <div className="wk-grid">
              <button className="wk-kpi" onClick={() => setTab("portfolio")}><small>Dự án trễ / có rủi ro</small><b>{pf.filter(x => x.health === "late").length} / {pf.filter(x => x.health === "risk").length}</b><span>trên {pf.length} dự án</span></button>
              <button className="wk-kpi" onClick={() => setTab("capacity")}><small>Quá tải 4 tuần tới</small><b>{cap.conflicts.length}</b><span>{cap.conflicts.filter(c => c.multiProject).length} xung đột giữa dự án</span></button>
              <button className="wk-kpi" onClick={() => setTab("changes")}><small>Thay đổi chờ duyệt</small><b>{pendingCh.length}</b><span>đổi hạn / phạm vi</span></button>
              <button className="wk-kpi" onClick={() => setTab("capacity")}><small>Việc chưa ước lượng giờ</small><b>{cap.unestimated}</b><span>không được tính vào nguồn lực</span></button>
            </div>
            <h4 className="wc-h4">Theo phòng ban</h4>
            {depts.length ? (
              <div className="wc-dept">
                <div className="wc-dept-row wc-cap-h"><span>Phòng ban</span><span>Dự án</span><span>Rủi ro</span><span>Việc mở</span><span>Quá hạn</span><span>Bị chặn</span><span>Đúng hạn 30 ngày</span></div>
                {depts.map(d => <div key={d.dept} className="wc-dept-row"><b>{d.dept}</b><span>{d.projects}</span><span className={d.risky ? "bad" : ""}>{d.risky}</span><span>{d.open}</span><span className={d.late ? "bad" : ""}>{d.late}</span><span>{d.blocked}</span><span>{d.onTimeRate == null ? "—" : `${d.onTimeRate}% (${d.onTime30}/${d.due30})`}</span></div>)}
              </div>
            ) : <p className="wt-mute">Chưa có dự án. Phòng ban lấy từ trường “Phòng ban” của dự án.</p>}
            <h4 className="wc-h4">Cần lãnh đạo chú ý</h4>
            {pf.filter(x => x.health === "late" || x.health === "risk").slice(0, 5).map(x => <p key={x.p.id} className="wc-attn"><span className={`wc-tag ${HEALTH[x.health][0]}`}>{HEALTH[x.health][1]}</span> <b>{x.p.name}</b> – {x.reasons[0]}</p>)}
            {cap.conflicts.filter(c => c.multiProject).slice(0, 3).map((c, k) => <p key={"c" + k} className="wc-attn"><span className="wc-tag bad">Xung đột</span> <b>{c.member.name}</b> cần {c.hours}/{c.cap} giờ tuần {shortDate(c.week)} cho nhiều dự án</p>)}
            {pendingCh.slice(0, 3).map(c => <p key={c.id} className="wc-attn"><span className="wc-tag warn">Chờ duyệt</span> CR-{c.seq} {c.type === "deadline" ? "đổi hạn" : "đổi phạm vi"} “{c.targetName}”</p>)}
            {!pf.some(x => x.health === "late" || x.health === "risk") && !cap.conflicts.some(c => c.multiProject) && !pendingCh.length && <p className="wt-mute">Không có điểm nóng nào theo dữ liệu hiện có.</p>}
          </>
        )}
        {tab === "portfolio" && <Portfolio pf={pf} onOpenProject={onOpenProject} />}
        {tab === "capacity" && <Capacity w={w} cap={cap} onOpen={onOpen} />}
        {tab === "changes" && <Changes w={w} onOpen={onOpen} />}
      </section>
    </div>
  );
}
