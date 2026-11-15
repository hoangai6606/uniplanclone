// ONTA Family – Việc nhà, Lịch nhà, Thành viên và Đổi lượt. Đơn giản, ưu tiên điện thoại; mọi thay đổi người làm đều cần người kia đồng ý.
import { useMemo, useState } from "react";
import { Face, Sheet, todayISO, shortDate } from "./shared.jsx";
import { AREAS, addDays, dowOf, doerOf, isScheduled, requestSwap, answerSwap, proposeOwner, answerOwner, pendingFor, dayLoad, historyOf, scheduleText } from "../lib/familyFlow.js";

/** Thời điểm trong ngày của việc nhà (hiện dưới tên việc). */
export const WHEN = ["Trong ngày", "Buổi sáng", "Buổi trưa", "Buổi chiều", "Buổi tối", "Sau bữa ăn"];

export function toggleChore(f, ch, date) {
  const done = (ch.doneDates || []).includes(date);
  const doneBy = { ...(ch.doneBy || {}) };
  if (done) delete doneBy[date]; else doneBy[date] = f.user.id;
  return f.update(ch.id, { doneDates: done ? ch.doneDates.filter(d => d !== date) : [...(ch.doneDates || []), date], doneBy }, done ? null : `Giỏi quá! +${ch.stars || 1} ⭐`);
}

const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const DOW_FULL = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];
const ICONS = ["🧹", "🍳", "🧺", "🗑️", "🪴", "🐶", "🛁", "🍽️", "🧽", "🚗", "🛒", "👕"];
/** Tên gọi ngắn: chữ cuối của họ tên, bỏ phần trong ngoặc. */
export const short = name => (name || "").replace(/\s*\(.*?\)\s*/g, " ").trim().split(/\s+/).slice(-1)[0] || "";

/** Thu nhỏ ảnh trước khi lưu (≤ 640px, JPEG) để tài liệu gọn nhẹ. */
function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) return reject(new Error("Chỉ nhận file ảnh"));
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 640 / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL("image/jpeg", 0.6));
    };
    img.onerror = () => reject(new Error("Không đọc được ảnh"));
    img.src = URL.createObjectURL(file);
  });
}

export function ChoreForm({ f, initial, onClose }) {
  const today = todayISO();
  const editing = Boolean(initial?.id);
  const [v, setV] = useState({ title: "", icon: "🧹", area: "Khác", assigneeId: f.user.id, rotate: [], days: [dowOf(today)], stars: 1, when: "Trong ngày", note: "", photo: "", ...(initial || {}) });
  const [err, setErr] = useState("");
  const rotating = (v.rotate || []).length > 0;
  const toggleDay = d => setV(x => ({ ...x, days: x.days.includes(d) ? x.days.filter(y => y !== d) : [...x.days, d].sort() }));
  const toggleRot = id => setV(x => { const r = x.rotate || []; return { ...x, rotate: r.includes(id) ? r.filter(y => y !== id) : [...r, id] }; });
  const save = async e => {
    e.preventDefault();
    if (!v.days.length) return setErr("Chọn ít nhất một ngày lặp lại");
    if (rotating && v.rotate.length < 2) return setErr("Luân phiên cần ít nhất 2 người");
    const body = { title: v.title.trim(), icon: v.icon, area: v.area, assigneeId: rotating ? "" : v.assigneeId, rotate: rotating ? v.rotate : [], rotateFrom: rotating ? (initial?.rotateFrom && initial.rotate?.join() === v.rotate.join() ? initial.rotateFrom : today) : "", days: v.days, stars: v.stars, when: v.when, note: v.note.trim(), photo: v.photo || "" };
    if (editing) await f.update(initial.id, body, "Đã lưu");
    else await f.add({ kind: "chore", ...body, startDate: today, doneDates: [] }, "Đã thêm việc nhà");
    onClose();
  };
  return (
    <Sheet title={editing ? "Sửa việc nhà" : "Thêm việc nhà"} onClose={onClose} className="f-theme">
      <form className="f-form" onSubmit={save}>
        <div className="f-icons">{ICONS.map(i => <button type="button" key={i} className={v.icon === i ? "on" : ""} onClick={() => setV({ ...v, icon: i })}>{i}</button>)}</div>
        <input required autoFocus value={v.title} onChange={e => setV({ ...v, title: e.target.value })} placeholder="VD: Đổ rác, Nấu cơm, Giặt đồ…" />
        <label className="f-lbl">Khu vực</label>
        <div className="f-days f-when">{AREAS.map(a => <button type="button" key={a} className={v.area === a ? "on" : ""} onClick={() => setV({ ...v, area: a })}>{a}</button>)}</div>
        <label className="f-lbl">Ai làm?</label>
        <div className="f-quick"><button type="button" className={!rotating ? "on" : ""} onClick={() => setV({ ...v, rotate: [] })}>Một người</button><button type="button" className={rotating ? "on" : ""} onClick={() => setV({ ...v, rotate: f.members.slice(0, 2).map(m => m.id) })}>Luân phiên</button></div>
        {!rotating ? (
          <div className="f-people">
            {f.members.map(m => <button type="button" key={m.id} className={v.assigneeId === m.id ? "on" : ""} onClick={() => setV({ ...v, assigneeId: m.id })}><Face id={m.id} name={m.name} size={30} />{short(m.name)}</button>)}
            <button type="button" className={!v.assigneeId ? "on" : ""} onClick={() => setV({ ...v, assigneeId: "" })}><span className="f-anyone">👐</span>Ai cũng được</button>
          </div>
        ) : (
          <>
            <div className="f-people">{f.members.map(m => <button type="button" key={m.id} className={v.rotate.includes(m.id) ? "on" : ""} onClick={() => toggleRot(m.id)}><Face id={m.id} name={m.name} size={30} />{short(m.name)}</button>)}</div>
            <p className="fx-hint">Thứ tự lượt: {v.rotate.map(id => short(f.members.find(m => m.id === id)?.name)).join(" → ") || "chọn người"}. Mỗi lần có lịch đổi sang người kế tiếp.</p>
          </>
        )}
        <label className="f-lbl">Làm vào lúc nào?</label>
        <div className="f-days f-when">{WHEN.map(x => <button type="button" key={x} className={v.when === x ? "on" : ""} onClick={() => setV({ ...v, when: x })}>{x}</button>)}</div>
        <label className="f-lbl">Lặp lại vào</label>
        <div className="f-days">{DOW.map((d, i) => <button type="button" key={d} className={v.days.includes(i + 1) ? "on" : ""} onClick={() => toggleDay(i + 1)}>{d}</button>)}</div>
        <div className="f-quick"><button type="button" onClick={() => setV({ ...v, days: [1, 2, 3, 4, 5, 6, 7] })}>Hằng ngày</button><button type="button" onClick={() => setV({ ...v, days: [1, 3, 5] })}>T2 · T4 · T6</button><button type="button" onClick={() => setV({ ...v, days: [6, 7] })}>Cuối tuần</button></div>
        <label className="f-lbl">Ghi chú (tuỳ chọn)</label>
        <input value={v.note} onChange={e => setV({ ...v, note: e.target.value })} maxLength={140} placeholder="VD: Rác tái chế để túi xanh" />
        <label className="f-lbl">Ảnh (tuỳ chọn)</label>
        <div className="fx-photo-in">
          {v.photo ? <><img src={v.photo} alt="Ảnh việc nhà" /><button type="button" className="f-link" onClick={() => setV({ ...v, photo: "" })}>Bỏ ảnh</button></>
            : <label className="f-btn soft">📷 Chọn ảnh<input type="file" accept="image/*" hidden onChange={async e => { const file = e.target.files?.[0]; if (!file) return; try { setV({ ...v, photo: await shrinkPhoto(file) }); } catch (x) { setErr(x.message); } }} /></label>}
        </div>
        <label className="f-lbl">Độ vất vả (số sao nhận được)</label>
        <div className="f-days f-starpick">{[1, 2, 3].map(n => <button type="button" key={n} className={v.stars === n ? "on" : ""} onClick={() => setV({ ...v, stars: n })}>{"⭐".repeat(n)}</button>)}</div>
        {err && <p className="fx-err">{err}</p>}
        <button className="f-btn primary block">{editing ? "Lưu" : "Thêm việc"}</button>
      </form>
    </Sheet>
  );
}

/** Nhờ giúp / đổi lượt một ngày: chọn người và cách nhờ. */
export function SwapSheet({ f, ch, date, presetTo = "", onClose }) {
  const [to, setTo] = useState(presetTo);
  const [kind, setKind] = useState("help");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const others = f.members.filter(m => m.id !== f.user.id);
  const send = async e => {
    e.preventDefault();
    try { await f.update(ch.id, requestSwap(ch, date, f.user.id, to, kind, new Date().toISOString(), note), "Đã gửi lời nhờ"); onClose(); }
    catch (x) { setErr(x.message); }
  };
  return (
    <Sheet title={`${ch.icon || "🧹"} ${ch.title} · ${date === todayISO() ? "hôm nay" : shortDate(date)}`} onClose={onClose} className="f-theme">
      <form className="f-form" onSubmit={send}>
        {!others.length ? <p className="fx-hint">Nhà mới có mình bạn. Mời người thân ở mục Thành viên để nhờ giúp hoặc đổi lượt.</p> : <>
          <label className="f-lbl">Nhờ ai?</label>
          <div className="f-people">{others.map(m => <button type="button" key={m.id} className={to === m.id ? "on" : ""} onClick={() => setTo(m.id)}><Face id={m.id} name={m.name} size={30} />{short(m.name)}</button>)}</div>
          <label className="f-lbl">Cách nhờ</label>
          <div className="fx-kinds">
            <button type="button" className={kind === "help" ? "on" : ""} onClick={() => setKind("help")}><b>Nhờ làm giúp</b><small>Người đó làm thay lần này</small></button>
            <button type="button" className={kind === "turn" ? "on" : ""} onClick={() => setKind("turn")}><b>Đổi lượt</b><small>Người đó làm hôm nay, bạn làm lại lượt kế tiếp của họ</small></button>
          </div>
          <input value={note} onChange={e => setNote(e.target.value)} maxLength={100} placeholder="Lời nhắn (tuỳ chọn) – VD: Tối nay mẹ về muộn" />
          {err && <p className="fx-err">{err}</p>}
          <button className="f-btn primary block" disabled={!to}>Gửi lời nhờ</button>
          <p className="fx-hint">Việc vẫn là của bạn cho tới khi người kia đồng ý.</p>
        </>}
      </form>
    </Sheet>
  );
}

/** Lời nhờ đang chờ mình trả lời (hiện trên Hôm nay). */
export function PendingBox({ f, chores }) {
  const today = todayISO();
  const list = pendingFor(chores, f.user.id, today);
  if (!list.length) return null;
  const name = id => short(f.members.find(m => m.id === id)?.name) || "Ai đó";
  const answer = async (p, ok) => {
    const patch = p.type === "owner" ? answerOwner(p.ch, f.user.id, ok) : answerSwap(p.ch, p.date, f.user.id, ok);
    await f.update(p.ch.id, patch, ok ? "Cảm ơn bạn đã nhận việc 💛" : "Đã báo lại");
  };
  return (
    <section className="fx-sec fx-pending">
      <div className="fx-sec-h"><span className="fx-clip orange">🤝</span><h2>Nhờ bạn ({list.length})</h2></div>
      {list.map(p => (
        <div key={`${p.ch.id}${p.date || "o"}`} className="fx-ask">
          <span className="fx-tile">{p.ch.icon || "🧹"}</span>
          <span className="fx-chore-t">
            <b>{p.type === "owner" ? `${name(p.s.by)} đề nghị bạn phụ trách “${p.ch.title}”` : `${name(p.s.from)} ${p.s.kind === "turn" ? "muốn đổi lượt" : "nhờ bạn làm"} “${p.ch.title}”`}</b>
            <small>{p.type === "owner" ? scheduleText(p.ch.days) : `${p.date === today ? "Hôm nay" : `${DOW_FULL[dowOf(p.date) - 1]} ${shortDate(p.date)}`}${p.s.kind === "turn" ? " · bạn được trả lại một lượt" : ""}`}{p.s.note ? ` · “${p.s.note}”` : ""}</small>
          </span>
          <span className="fx-ask-a"><button className="fx-take" onClick={() => answer(p, true)}>Đồng ý</button><button className="fx-no" onClick={() => answer(p, false)}>Không được</button></span>
        </div>
      ))}
    </section>
  );
}

/** Trang Việc nhà: theo khu vực, sửa, tạm dừng, đổi người phụ trách có xác nhận. */
export function ChoresPage({ f, onAdd }) {
  const today = todayISO();
  const chores = f.items.filter(i => i.kind === "chore");
  const [filter, setFilter] = useState("all");
  const [edit, setEdit] = useState(null);
  const [swap, setSwap] = useState(null);
  const [owner, setOwner] = useState(null);
  const name = id => short(f.members.find(m => m.id === id)?.name);
  const shown = chores.filter(c => filter === "all" ? !c.paused : filter === "mine" ? !c.paused && (c.assigneeId === f.user.id || (c.rotate || []).includes(f.user.id)) : c.paused);
  const areas = AREAS.filter(a => shown.some(c => (c.area || "Khác") === a));
  const who = c => (c.rotate || []).length > 1 ? `Luân phiên: ${c.rotate.map(name).join(" → ")}` : c.assigneeId ? name(c.assigneeId) : "Ai cũng được";

  return (
    <div className="fx-chores">
      <div className="fx-row-h">
        <div className="fx-seg">{[["all", "Tất cả"], ["mine", "Của tôi"], ["paused", "Tạm dừng"]].map(([id, t]) => <button key={id} className={filter === id ? "on" : ""} onClick={() => setFilter(id)}>{t}</button>)}</div>
        <button className="fx-btn sm" onClick={onAdd}>+ Thêm việc</button>
      </div>
      {areas.map(a => (
        <section key={a} className="fx-sec">
          <h3 className="fx-area">{a}</h3>
          {shown.filter(c => (c.area || "Khác") === a).map(c => {
            const todayOn = isScheduled(c, today);
            const done = (c.doneDates || []).includes(today);
            const doer = doerOf(c, today);
            return (
              <div key={c.id} className={`fx-card-ch ${done ? "done" : ""}`}>
                <div className="fx-card-top">
                  <span className="fx-tile">{c.icon || "🧹"}</span>
                  <span className="fx-chore-t"><b>{c.title}</b><small>{scheduleText(c.days)} · {c.when || "Trong ngày"} · {who(c)}</small></span>
                  {todayOn && !c.paused && <button className={`fx-check ${done ? "on" : ""}`} aria-label={done ? `Bỏ đánh dấu ${c.title}` : `Xong ${c.title} hôm nay`} onClick={() => toggleChore(f, c, today)}>{done ? "✓" : ""}</button>}
                </div>
                {(c.note || c.photo) && <div className="fx-card-note">{c.photo && <img src={c.photo} alt="" />}{c.note && <span>📝 {c.note}</span>}</div>}
                {c.transfer && <p className="fx-hint">Đang chờ {name(c.transfer.to)} đồng ý làm người phụ trách.</p>}
                <div className="fx-card-act">
                  {todayOn && !done && doer === f.user.id && <button onClick={() => setSwap(c)}>🤝 Nhờ / đổi lượt</button>}
                  <button onClick={() => setEdit(c)}>✏️ Sửa</button>
                  {!(c.rotate || []).length && !c.transfer && <button onClick={() => setOwner(c)}>👤 Đổi người phụ trách</button>}
                  <button onClick={() => f.update(c.id, { paused: !c.paused }, c.paused ? "Đã bật lại việc lặp" : "Đã tạm dừng – không xếp vào lịch nữa")}>{c.paused ? "▶️ Tiếp tục" : "⏸ Tạm dừng"}</button>
                  <button className="del" onClick={() => { if (window.confirm(`Xoá "${c.title}"?`)) f.remove(c.id, "Đã xoá"); }}>Xoá</button>
                </div>
              </div>
            );
          })}
        </section>
      ))}
      {!shown.length && <section className="fx-empty"><b>{filter === "paused" ? "Không có việc nào đang tạm dừng" : filter === "mine" ? "Bạn chưa phụ trách việc nào" : "Chưa có việc nhà"}</b><p>Thêm việc cả nhà hay làm, chọn khu vực, người làm (hoặc luân phiên) và ngày lặp lại.</p>{filter !== "paused" && <button className="fx-btn" onClick={onAdd}>+ Thêm việc nhà</button>}</section>}

      {edit && <ChoreForm f={f} initial={edit} onClose={() => setEdit(null)} />}
      {swap && <SwapSheet f={f} ch={swap} date={today} onClose={() => setSwap(null)} />}
      {owner && (
        <Sheet title={`Đổi người phụ trách · ${owner.title}`} onClose={() => setOwner(null)} className="f-theme">
          <div className="f-form">
            <p className="fx-hint">Người được chọn cần đồng ý trước khi việc chuyển sang họ.</p>
            <div className="f-people">{f.members.filter(m => m.id !== owner.assigneeId).map(m => <button type="button" key={m.id} onClick={async () => { await f.update(owner.id, proposeOwner(owner, m.id, f.user.id), `Đã gửi đề nghị cho ${short(m.name)}`); setOwner(null); }}><Face id={m.id} name={m.name} size={30} />{short(m.name)}</button>)}</div>
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** Lịch nhà: tuần / tháng, ngày bận, người làm từng việc. */
export function CalendarPage({ f, onAddEvent }) {
  const today = todayISO();
  const chores = f.items.filter(i => i.kind === "chore");
  const events = f.items.filter(i => i.kind === "event").sort((a, b) => `${a.date}${a.time || ""}`.localeCompare(`${b.date}${b.time || ""}`));
  const [mode, setMode] = useState("week");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [pick, setPick] = useState(today);
  const name = id => short(f.members.find(m => m.id === id)?.name);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today, i)), [today]);
  const monthDays = useMemo(() => {
    const first = `${month}-01`;
    const start = addDays(first, -(dowOf(first) - 1));
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [month]);
  const load = useMemo(() => dayLoad(chores, events, mode === "week" ? week : monthDays), [chores, events, mode, week, monthDays]);
  const shiftMonth = n => { const [y, m] = month.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); };

  const DayDetail = ({ d }) => {
    const evs = events.filter(e => e.date === d);
    const chs = chores.filter(c => isScheduled(c, d));
    return (
      <div className={`f-day ${d === today ? "today" : ""} ${load[d]?.busy ? "busy" : ""}`}>
        <div className="f-day-h"><b>{d === today ? "Hôm nay" : DOW_FULL[dowOf(d) - 1]}</b><small>{shortDate(d)}</small>{load[d]?.busy && <em className="fx-busy">Ngày bận</em>}</div>
        {evs.map(e => <div key={e.id} className="f-day-ev"><b>{e.time || "Cả ngày"}</b>{e.title}<button aria-label={`Xoá ${e.title}`} onClick={() => f.remove(e.id, "Đã xoá lịch")}>×</button></div>)}
        {chs.map(c => { const dd = doerOf(c, d); const done = (c.doneDates || []).includes(d); const sw = c.swaps?.[d]; return <div key={c.id} className={`fx-day-ch ${done ? "done" : ""}`}><span>{c.icon}</span>{c.title}<small>{dd ? name(dd) : "Chưa có người nhận"}{sw?.status === "accepted" && sw.kind !== "turn-back" ? " · làm thay" : sw?.kind === "turn-back" ? " · trả lượt" : ""}{sw?.status === "pending" ? " · đang nhờ" : ""}</small></div>; })}
        {!evs.length && !chs.length && <small className="f-day-free">Trống</small>}
      </div>
    );
  };

  return (
    <div className="fx-cal">
      <div className="fx-row-h">
        <div className="fx-seg">{[["week", "Tuần"], ["month", "Tháng"]].map(([id, t]) => <button key={id} className={mode === id ? "on" : ""} onClick={() => setMode(id)}>{t}</button>)}</div>
        <button className="fx-btn sm" onClick={onAddEvent}>+ Thêm lịch</button>
      </div>
      {mode === "week" ? (
        <section className="f-card"><div className="f-days-list">{week.map(d => <DayDetail key={d} d={d} />)}</div></section>
      ) : (
        <section className="f-card">
          <div className="fx-month-h"><button aria-label="Tháng trước" onClick={() => shiftMonth(-1)}>‹</button><b>Tháng {Number(month.slice(5))}/{month.slice(0, 4)}</b><button aria-label="Tháng sau" onClick={() => shiftMonth(1)}>›</button></div>
          <div className="fx-month">
            {DOW.map(d => <small key={d}>{d}</small>)}
            {monthDays.map(d => (
              <button key={d} className={`${d.slice(0, 7) !== month ? "out" : ""} ${d === today ? "today" : ""} ${d === pick ? "pick" : ""} ${load[d]?.busy ? "busy" : ""}`} onClick={() => setPick(d)}>
                {Number(d.slice(8))}{load[d]?.n ? <i>{load[d].n}</i> : null}
              </button>
            ))}
          </div>
          <p className="fx-hint">Số nhỏ = số việc và lịch trong ngày. Ô cam đậm là ngày bận (từ 5 mục trở lên).</p>
          <div className="f-days-list"><DayDetail d={pick} /></div>
        </section>
      )}
    </div>
  );
}

/** Thành viên: ai làm gì, lịch sử hoàn thành, nhờ giúp. */
export function MembersPanel({ f, onInvite }) {
  const today = todayISO();
  const chores = f.items.filter(i => i.kind === "chore");
  const [open, setOpen] = useState("");
  const [ask, setAsk] = useState(null);
  const myToday = chores.filter(c => isScheduled(c, today) && doerOf(c, today) === f.user.id && !(c.doneDates || []).includes(today));
  return (
    <section className="f-card fx-members">
      <div className="f-card-h"><b>Cả nhà ({f.members.length})</b><button className="f-btn soft" onClick={onInvite}>+ Mời người thân</button></div>
      {f.members.map(m => {
        const mine = chores.filter(c => !c.paused && (c.assigneeId === m.id || (c.rotate || []).includes(m.id)));
        const hist = historyOf(chores, m.id, addDays(today, -13));
        const week = hist.filter(h => h.date > addDays(today, -7)).length;
        const isOpen = open === m.id;
        return (
          <div key={m.id} className={`fx-mem ${isOpen ? "open" : ""}`}>
            <button className="fx-mem-h" onClick={() => setOpen(isOpen ? "" : m.id)}>
              <Face id={m.id} name={m.name} size={44} />
              <span><b>{m.name}{m.id === f.user.id ? " (bạn)" : ""}</b><small>{mine.length} việc phụ trách · {week ? `đã làm ${week} lần tuần này 💛` : "tuần này chưa tích việc nào"}</small></span>
              <i>{isOpen ? "−" : "+"}</i>
            </button>
            {isOpen && (
              <div className="fx-mem-b">
                <h4>Phụ trách</h4>
                {mine.length ? mine.map(c => <p key={c.id}>{c.icon} {c.title} <small>· {scheduleText(c.days)}{(c.rotate || []).length > 1 ? " · luân phiên" : ""}</small></p>) : <p className="fx-hint">Chưa phụ trách việc nào.</p>}
                <h4>Đã làm 14 ngày qua</h4>
                {hist.length ? hist.slice(0, 8).map(h => <p key={h.ch.id + h.date}>✓ {h.ch.title} <small>· {h.date === today ? "hôm nay" : shortDate(h.date)}</small></p>) : <p className="fx-hint">Chưa có.</p>}
                {m.id !== f.user.id && (myToday.length
                  ? <div className="fx-mem-ask"><small>Nhờ {short(m.name)} việc hôm nay của bạn:</small>{myToday.map(c => <button key={c.id} onClick={() => setAsk(c)}>{c.icon} {c.title}</button>)}</div>
                  : <p className="fx-hint">Hôm nay bạn không còn việc nào để nhờ {short(m.name)}.</p>)}
              </div>
            )}
          </div>
        );
      })}
      {ask && <SwapSheet f={f} ch={ask} date={today} presetTo={open} onClose={() => setAsk(null)} />}
    </section>
  );
}
