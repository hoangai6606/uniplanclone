// ONTA FAMILY – không gian gia đình: việc nhà lặp theo thứ, đi chợ, lịch chung, thành viên.
import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { Mark } from "../components/Brand.jsx";
import { SpaceSwitcher, useWorkspace, WorkspaceGate, Sheet, Face, todayISO, addDaysISO, shortDate } from "./shared.jsx";
import { Meals, Stars, SLOTS, starsOf } from "./FamilyTools.jsx";

const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const DOW_FULL = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];
const dowOf = iso => { const d = new Date(`${iso}T00:00:00`).getDay(); return d === 0 ? 7 : d; };
const CHORE_ICONS = ["🧹", "🍳", "🧺", "🗑️", "🪴", "🐶", "🛁", "🍽️", "🧽", "🚗"];
const CATS = [["veg", "🥬 Rau củ"], ["meat", "🍖 Thịt cá"], ["dry", "🍚 Đồ khô"], ["home", "🧴 Gia dụng"], ["other", "🛒 Khác"]];

function greet() {
  const h = new Date().getHours();
  return h < 11 ? "Chào buổi sáng" : h < 14 ? "Chào buổi trưa" : h < 18 ? "Chào buổi chiều" : "Chào buổi tối";
}

function Ring({ value, total }) {
  const pct = total ? value / total : 0;
  const r = 46, c = 2 * Math.PI * r;
  return (
    <div className="f-ring">
      <svg width="116" height="116" viewBox="0 0 116 116"><circle cx="58" cy="58" r={r} className="bg" /><circle cx="58" cy="58" r={r} className="fg" strokeDasharray={`${pct * c} ${c}`} transform="rotate(-90 58 58)" /></svg>
      <div><b>{value}/{total}</b><small>việc xong</small></div>
    </div>
  );
}

function ChoreCard({ ch, f, date }) {
  const m = f.members.find(x => x.id === ch.assigneeId);
  const done = (ch.doneDates || []).includes(date);
  const stars = ch.stars || 1;
  const toggle = () => {
    const doneBy = { ...(ch.doneBy || {}) };
    if (done) delete doneBy[date]; else doneBy[date] = f.user.id;
    f.update(ch.id, { doneDates: done ? ch.doneDates.filter(d => d !== date) : [...(ch.doneDates || []), date], doneBy }, done ? null : `Giỏi quá! +${stars} ⭐`);
  };
  const doer = done && ch.doneBy?.[date] && ch.doneBy[date] !== ch.assigneeId ? f.members.find(x => x.id === ch.doneBy[date]) : null;
  return (
    <button className={`f-chore ${done ? "done" : ""}`} onClick={toggle}>
      <span className="f-chore-ic">{ch.icon || "🧹"}</span>
      <span className="f-chore-t"><b>{ch.title}</b><small>{doer ? `${doer.name} làm giúp` : m ? m.name : "Ai rảnh thì làm"} · {"⭐".repeat(stars)}</small></span>
      <span className="f-check">{done ? "✓" : ""}</span>
    </button>
  );
}

function ChoreForm({ f, onClose }) {
  const [v, setV] = useState({ title: "", icon: "🧹", assigneeId: f.user.id, days: [dowOf(todayISO())], stars: 1 });
  const toggleDay = d => setV(x => ({ ...x, days: x.days.includes(d) ? x.days.filter(y => y !== d) : [...x.days, d].sort() }));
  return (
    <Sheet title="Thêm việc nhà" onClose={onClose} className="f-theme">
      <form className="f-form" onSubmit={async e => { e.preventDefault(); if (!v.days.length) return; await f.add({ kind: "chore", ...v, doneDates: [] }, "Đã thêm việc nhà"); onClose(); }}>
        <div className="f-icons">{CHORE_ICONS.map(i => <button type="button" key={i} className={v.icon === i ? "on" : ""} onClick={() => setV({ ...v, icon: i })}>{i}</button>)}</div>
        <input required autoFocus value={v.title} onChange={e => setV({ ...v, title: e.target.value })} placeholder="VD: Đổ rác, Rửa bát, Tưới cây…" />
        <label className="f-lbl">Ai phụ trách?</label>
        <div className="f-people">
          {f.members.map(m => <button type="button" key={m.id} className={v.assigneeId === m.id ? "on" : ""} onClick={() => setV({ ...v, assigneeId: m.id })}><Face id={m.id} name={m.name} size={30} />{m.name.split(" ").slice(-1)[0]}</button>)}
          <button type="button" className={!v.assigneeId ? "on" : ""} onClick={() => setV({ ...v, assigneeId: "" })}><span className="f-anyone">👐</span>Ai cũng được</button>
        </div>
        <label className="f-lbl">Lặp lại vào</label>
        <div className="f-days">{DOW.map((d, i) => <button type="button" key={d} className={v.days.includes(i + 1) ? "on" : ""} onClick={() => toggleDay(i + 1)}>{d}</button>)}</div>
        <div className="f-quick"><button type="button" onClick={() => setV({ ...v, days: [1, 2, 3, 4, 5, 6, 7] })}>Hằng ngày</button><button type="button" onClick={() => setV({ ...v, days: [1, 3, 5] })}>T2 · T4 · T6</button><button type="button" onClick={() => setV({ ...v, days: [6, 7] })}>Cuối tuần</button></div>
        <label className="f-lbl">Độ vất vả (số sao nhận được)</label>
        <div className="f-days f-starpick">{[1, 2, 3].map(n => <button type="button" key={n} className={v.stars === n ? "on" : ""} onClick={() => setV({ ...v, stars: n })}>{"⭐".repeat(n)}</button>)}</div>
        <button className="f-btn primary block">Thêm việc</button>
      </form>
    </Sheet>
  );
}

export default function FamilyApp() {
  const f = useWorkspace("family");
  const { actions } = useApp();
  const { query } = useRoute();
  const tab = ["today", "chores", "meals", "shop", "calendar", "home"].includes(query.v) ? query.v : "today";
  const go = v => navigate(`/app/family?v=${v}`, { replace: true });
  const [adding, setAdding] = useState(false);
  const [shop, setShop] = useState({ name: "", qty: "", cat: "veg" });
  const [ev, setEv] = useState(null);
  const today = todayISO();

  const chores = f.items.filter(i => i.kind === "chore");
  const shopItems = f.items.filter(i => i.kind === "shop");
  const events = f.items.filter(i => i.kind === "event").sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const todayChores = chores.filter(c => (c.days || []).includes(dowOf(today)));
  const doneToday = todayChores.filter(c => (c.doneDates || []).includes(today)).length;
  const upcoming = events.filter(e => e.date >= today).slice(0, 4);
  const toBuy = shopItems.filter(s => !s.bought);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => addDaysISO(today, i)), [today]);

  if (f.loading) return <div className="f-app f-loading"><Mark size={44} /></div>;
  if (!f.ws) {
    return (
      <div className="f-app f-gate-wrap">
        <div className="f-gate-top"><SpaceSwitcher current="family" /></div>
        <WorkspaceGate type="family" onCreate={f.create} onJoin={f.join}
          copy={{ title: "Tạo tổ ấm của bạn", text: "Chia việc nhà, lịch chung và danh sách đi chợ cho cả nhà – ai cũng thấy, không ai quên.", createTitle: "Tạo nhà mới", placeholder: "VD: Nhà mình", createBtn: "Tạo nhà" }} />
      </div>
    );
  }

  const TABS = [["today", "🏠", "Hôm nay"], ["chores", "🧹", "Việc nhà"], ["meals", "🍲", "Bữa ăn"], ["shop", "🛒", "Đi chợ", toBuy.length], ["calendar", "📅", "Lịch"], ["home", "🏆", "Cả nhà"]];
  const todayMeals = f.items.filter(i => i.kind === "meal" && i.date === today);
  const myStarsWeek = starsOf(chores, f.user.id, addDaysISO(today, -6));

  return (
    <div className="f-app">
      <header className="f-top">
        <SpaceSwitcher current="family" />
        <div className="f-house">
          <select value={f.ws.id} onChange={e => f.select(e.target.value)}>{f.list.map(x => <option key={x.id} value={x.id}>🏡 {x.name}</option>)}</select>
        </div>
        <div className="f-members">{f.members.slice(0, 5).map(m => <Face key={m.id} id={m.id} name={m.name} size={34} ring="#fff" />)}</div>
        <button className="f-out" title="Đăng xuất" onClick={() => { actions.signOut(); navigate("/"); }}>Đăng xuất</button>
      </header>

      <nav className="f-tabs">{TABS.map(([id, ic, t, n]) => <button key={id} className={tab === id ? "on" : ""} onClick={() => go(id)}><span>{ic}</span>{t}{n ? <em>{n}</em> : null}</button>)}</nav>

      <main className="f-main">
        {tab === "today" && (
          <>
            <section className="f-hero">
              <div><small>{DOW_FULL[dowOf(today) - 1]}, {shortDate(today)}</small><h1>{greet()}, {f.user.name.split(" ").slice(-1)[0]} 👋</h1><p>{todayChores.length ? (doneToday === todayChores.length ? "Cả nhà đã xong hết việc hôm nay. Tuyệt vời!" : `Hôm nay nhà mình còn ${todayChores.length - doneToday} việc.`) : "Hôm nay không có việc nhà nào được xếp."}</p></div>
              <Ring value={doneToday} total={todayChores.length} />
            </section>
            <div className="f-grid">
              <section className="f-card">
                <div className="f-card-h"><b>Việc nhà hôm nay</b><button className="f-btn soft" onClick={() => setAdding(true)}>+ Thêm</button></div>
                {todayChores.length ? f.members.concat([{ id: "", name: "Ai cũng được" }]).map(m => {
                  const list = todayChores.filter(c => (c.assigneeId || "") === m.id);
                  return list.length ? (
                    <div key={m.id || "any"} className="f-person">
                      <div className="f-person-h">{m.id ? <Face id={m.id} name={m.name} size={26} /> : <span className="f-anyone">👐</span>}<b>{m.name}</b></div>
                      {list.map(c => <ChoreCard key={c.id} ch={c} f={f} date={today} />)}
                    </div>
                  ) : null;
                }) : <div className="f-empty">Chưa có việc cho hôm nay. <button className="f-link" onClick={() => setAdding(true)}>Thêm việc nhà</button></div>}
              </section>
              <div className="f-col">
                <section className="f-card f-today-meals">
                  <div className="f-card-h"><b>Hôm nay ăn gì?</b><button className="f-link" onClick={() => go("meals")}>Thực đơn →</button></div>
                  {todayMeals.length ? SLOTS.map(([slot, t]) => { const m = todayMeals.find(x => x.slot === slot); return m ? <div key={slot} className="f-tm"><small>{t}</small><b>{m.dish}</b></div> : null; })
                    : <div className="f-empty small">Chưa lên món. <button className="f-link" onClick={() => go("meals")}>Lên thực đơn</button></div>}
                </section>
                <section className="f-card f-star-mini" onClick={() => go("home")}>
                  <div className="f-card-h"><b>Sao của bạn tuần này</b><span className="f-big">⭐ {myStarsWeek}</span></div>
                  <p>Làm việc nhà để tích sao, đổi phần thưởng cả nhà đặt ra.</p>
                </section>
                <section className="f-card">
                  <div className="f-card-h"><b>Sắp tới</b><button className="f-link" onClick={() => go("calendar")}>Xem lịch →</button></div>
                  {upcoming.length ? upcoming.map(e => (
                    <div key={e.id} className="f-ev"><span className="f-ev-d"><b>{e.date.slice(8)}</b><small>{DOW[dowOf(e.date) - 1]}</small></span><span><b>{e.title}</b><small>{e.time || "Cả ngày"}{e.date === today ? " · hôm nay" : ""}</small></span></div>
                  )) : <div className="f-empty small">Chưa có lịch nào.</div>}
                </section>
                <section className="f-card f-shop-mini" onClick={() => go("shop")}>
                  <div className="f-card-h"><b>Cần mua</b><span className="f-big">{toBuy.length}</span></div>
                  <p>{toBuy.slice(0, 4).map(s => s.name).join(" · ") || "Danh sách trống – thêm đồ cần mua."}</p>
                </section>
              </div>
            </div>
          </>
        )}

        {tab === "chores" && (
          <section className="f-card">
            <div className="f-card-h"><b>Lịch việc nhà trong tuần</b><button className="f-btn primary" onClick={() => setAdding(true)}>+ Thêm việc</button></div>
            <div className="f-week">
              <div className="f-week-row head"><span /> {DOW.map(d => <b key={d} className={dowOf(today) === DOW.indexOf(d) + 1 ? "today" : ""}>{d}</b>)}</div>
              {chores.map(c => {
                const m = f.members.find(x => x.id === c.assigneeId);
                return (
                  <div key={c.id} className="f-week-row">
                    <span className="f-week-t"><i>{c.icon}</i><span><b>{c.title}</b><small>{m ? m.name : "Ai cũng được"}</small></span><button className="f-del" title="Xoá" onClick={() => { if (window.confirm(`Xoá "${c.title}"?`)) f.remove(c.id, "Đã xoá"); }}>×</button></span>
                    {DOW.map((d, i) => <span key={d} className={`f-cell ${(c.days || []).includes(i + 1) ? "on" : ""}`} style={{ "--c": m ? undefined : "#f59e0b" }}>{(c.days || []).includes(i + 1) ? (m ? m.name[0] : "✦") : ""}</span>)}
                  </div>
                );
              })}
              {!chores.length && <div className="f-empty">Chưa có việc nhà. Thêm việc lặp lại như “Đổ rác thứ Hai, Tư, Sáu”.</div>}
            </div>
          </section>
        )}

        {tab === "shop" && (
          <section className="f-card">
            <div className="f-card-h"><b>Danh sách đi chợ</b>{shopItems.some(s => s.bought) && <button className="f-link" onClick={async () => { for (const s of shopItems.filter(x => x.bought)) await f.remove(s.id); }}>Xoá đồ đã mua</button>}</div>
            <form className="f-shop-add" onSubmit={async e => { e.preventDefault(); if (!shop.name.trim()) return; await f.add({ kind: "shop", name: shop.name.trim(), qty: shop.qty.trim(), cat: shop.cat, bought: false }); setShop({ ...shop, name: "", qty: "" }); }}>
              <input value={shop.name} onChange={e => setShop({ ...shop, name: e.target.value })} placeholder="Cần mua gì? VD: Trứng gà" />
              <input className="qty" value={shop.qty} onChange={e => setShop({ ...shop, qty: e.target.value })} placeholder="SL" />
              <button className="f-btn primary">Thêm</button>
            </form>
            <div className="f-cats">{CATS.map(([id, t]) => <button key={id} className={shop.cat === id ? "on" : ""} onClick={() => setShop({ ...shop, cat: id })}>{t}</button>)}</div>
            {CATS.map(([id, t]) => {
              const list = shopItems.filter(s => (s.cat || "other") === id).sort((a, b) => Number(a.bought) - Number(b.bought));
              return list.length ? (
                <div key={id} className="f-shop-group"><small>{t}</small>
                  {list.map(s => (
                    <label key={s.id} className={`f-shop-item ${s.bought ? "done" : ""}`}>
                      <input type="checkbox" checked={!!s.bought} onChange={() => f.update(s.id, { bought: !s.bought, boughtBy: f.user.id })} />
                      <span>{s.name}</span>{s.qty && <em>{s.qty}</em>}
                      <button type="button" onClick={() => f.remove(s.id)}>×</button>
                    </label>
                  ))}
                </div>
              ) : null;
            })}
            {!shopItems.length && <div className="f-empty">Danh sách trống. Cả nhà cùng thêm – ai đi chợ thì tích vào là xong.</div>}
          </section>
        )}

        {tab === "calendar" && (
          <section className="f-card">
            <div className="f-card-h"><b>7 ngày tới</b><button className="f-btn primary" onClick={() => setEv({ title: "", date: today, time: "" })}>+ Thêm lịch</button></div>
            <div className="f-days-list">
              {week.map(d => {
                const list = events.filter(e => e.date === d);
                const chs = chores.filter(c => (c.days || []).includes(dowOf(d)));
                return (
                  <div key={d} className={`f-day ${d === today ? "today" : ""}`}>
                    <div className="f-day-h"><b>{d === today ? "Hôm nay" : DOW_FULL[dowOf(d) - 1]}</b><small>{shortDate(d)}</small></div>
                    {list.map(e => <div key={e.id} className="f-day-ev"><b>{e.time || "Cả ngày"}</b>{e.title}<button onClick={() => f.remove(e.id, "Đã xoá lịch")}>×</button></div>)}
                    {chs.length > 0 && <div className="f-day-ch">{chs.map(c => <span key={c.id}>{c.icon}</span>)}</div>}
                    {!list.length && !chs.length && <small className="f-day-free">Trống</small>}
                  </div>
                );
              })}
            </div>
            {events.filter(e => e.date > week[6]).length > 0 && <div className="f-later"><small>Sau đó</small>{events.filter(e => e.date > week[6]).map(e => <div key={e.id} className="f-ev"><span className="f-ev-d"><b>{e.date.slice(8)}</b><small>T{e.date.slice(5, 7)}</small></span><span><b>{e.title}</b><small>{e.time || "Cả ngày"}</small></span></div>)}</div>}
          </section>
        )}

        {tab === "meals" && <Meals f={f} />}

        {tab === "home" && <Stars f={f} />}
        {tab === "home" && (
          <section className="f-card" style={{ marginTop: 18 }}>
            <div className="f-card-h"><b>{f.ws.name}</b><button className="f-link" onClick={() => { const n = window.prompt("Đổi tên nhà:", f.ws.name); if (n?.trim()) f.rename(n.trim()); }}>Đổi tên</button></div>
            <div className="f-invite"><small>Mã mời người thân</small><b>{f.ws.inviteCode}</b><button className="f-btn primary" onClick={f.copyInvite}>Sao chép lời mời</button></div>
            <div className="f-fam">
              {f.members.map(m => {
                const mine = chores.filter(c => c.assigneeId === m.id);
                const doneWeek = mine.reduce((s, c) => s + (c.doneDates || []).filter(d => d > addDaysISO(today, -7)).length, 0);
                return <div key={m.id} className="f-fam-m"><Face id={m.id} name={m.name} size={56} /><b>{m.name}{m.id === f.user.id ? " (bạn)" : ""}</b><small>{mine.length} việc được giao · {doneWeek} lần xong tuần này</small></div>;
              })}
            </div>
            <button className="f-btn soft" onClick={() => { const n = window.prompt("Tên nhà mới:"); if (n?.trim()) f.create(n); }}>+ Tạo nhà khác</button>
          </section>
        )}
      </main>

      {adding && <ChoreForm f={f} onClose={() => setAdding(false)} />}
      {ev && (
        <Sheet title="Thêm lịch gia đình" onClose={() => setEv(null)} className="f-theme">
          <form className="f-form" onSubmit={async e => { e.preventDefault(); await f.add({ kind: "event", ...ev }, "Đã thêm lịch"); setEv(null); }}>
            <input required autoFocus value={ev.title} onChange={e => setEv({ ...ev, title: e.target.value })} placeholder="VD: Sinh nhật bà, Họp phụ huynh…" />
            <div className="f-row2"><input type="date" required value={ev.date} onChange={e => setEv({ ...ev, date: e.target.value })} /><input type="time" value={ev.time} onChange={e => setEv({ ...ev, time: e.target.value })} /></div>
            <button className="f-btn primary block">Lưu lịch</button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
