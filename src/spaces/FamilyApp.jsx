// ONTA FAMILY – không gian gia đình: việc nhà lặp theo thứ, đi chợ, lịch chung, thành viên.
import { useEffect, useMemo, useState } from "react";
import { navigate, useRoute } from "../lib/router.js";
import { Mark } from "../components/Brand.jsx";
import { SpaceSwitcher, UserMenu, TierBadge, useGroupPlan, useWorkspace, WorkspaceGate, WsGuard, WsRequestBanner, Sheet, Face, todayISO, addDaysISO, shortDate } from "./shared.jsx";
import { Meals, Stars } from "./FamilyTools.jsx";
import FamilyToday from "./FamilyToday.jsx";
import { ChoreForm, ChoresPage, CalendarPage, MembersPanel } from "./FamilyChores.jsx";
import { isScheduled, doerOf, pendingFor } from "../lib/familyFlow.js";
import { setSpace, SPACES, SPACE_IDS } from "../lib/spaces.js";
import "./family.css";

const CATS = [["veg", "🥬 Rau củ"], ["meat", "🍖 Thịt cá"], ["dry", "🍚 Đồ khô"], ["home", "🧴 Gia dụng"], ["other", "🛒 Khác"]];

export default function FamilyApp() {
  const f = useWorkspace("family");
  const plan = useGroupPlan("family", f.ws?.id);
  const { query } = useRoute();
  const tab = ["today", "chores", "meals", "shop", "calendar", "home", "settings"].includes(query.v) ? query.v : "today";
  const [menu, setMenu] = useState(""); // "nav" | "bell"
  useEffect(() => { const k = e => { if (e.key === "Escape") setMenu(""); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);
  const go = v => navigate(`/app/family?v=${v}`, { replace: true });
  const [adding, setAdding] = useState(false);
  const [shop, setShop] = useState({ name: "", qty: "", cat: "veg" });
  const [ev, setEv] = useState(null);
  const today = todayISO();

  const chores = f.items.filter(i => i.kind === "chore");
  const shopItems = f.items.filter(i => i.kind === "shop");
  const todayChores = chores.filter(c => isScheduled(c, today));
  const toBuy = shopItems.filter(s => !s.bought);
  const asks = pendingFor(chores, f.user?.id, today);

  if (f.loading) return <div className="f-app f-loading"><Mark size={44} /></div>;
  if (!f.ws) {
    return (
      <div className="f-app f-gate-wrap">
        <div className="f-gate-top"><SpaceSwitcher current="family" /><UserMenu size={38} /></div>
        <WorkspaceGate type="family" onCreate={f.create} onJoin={f.join}
          copy={{ title: "Tạo tổ ấm của bạn", text: "Chia việc nhà, lịch chung và danh sách đi chợ cho cả nhà – ai cũng thấy, không ai quên.", createTitle: "Tạo nhà mới", placeholder: "VD: Nhà mình", createBtn: "Tạo nhà" }} />
      </div>
    );
  }

  const TABS = [["today", "🏠", "Hôm nay"], ["chores", "🧹", "Việc nhà"], ["calendar", "📅", "Lịch nhà"], ["home", "👨‍👩‍👧", "Thành viên"], ["meals", "🍲", "Bữa ăn"], ["shop", "🛒", "Đi chợ", toBuy.length], ["settings", "⚙️", "Cài đặt"]];
  const BOTTOM = [["today", "home", "Hôm nay"], ["calendar", "cal", "Lịch nhà"], ["home", "people", "Thành viên"], ["settings", "gear", "Cài đặt"]];
  const myOpen = todayChores.filter(c => doerOf(c, today) === f.user.id && !(c.doneDates || []).includes(today));
  const needTaker = todayChores.filter(c => !doerOf(c, today) && !(c.doneDates || []).includes(today));
  const bellN = myOpen.length + needTaker.length + asks.length;
  const pick = id => { setMenu(""); go(id); };

  return (
    <div className="fx-app">
      <header className="fx-top">
        <button className="fx-round" aria-label="Mở menu" onClick={() => setMenu(menu === "nav" ? "" : "nav")}><FIc n="menu" /></button>
        <span className="fx-logo"><b>ONTA</b><i /></span>
        <span className="fx-sep" />
        <span className="fx-pill">Family</span>
        <div className="fx-top-r">
          <button className="fx-round fx-bell" aria-label={`Thông báo${bellN ? ` (${bellN})` : ""}`} onClick={() => setMenu(menu === "bell" ? "" : "bell")}><FIc n="bell" />{bellN > 0 && <i />}</button>
          <UserMenu size={44} />
        </div>
        {menu === "bell" && (
          <div className="fx-pop">
            <b>Hôm nay</b>
            {asks.map(a => <button key={a.ch.id + (a.date || "o")} onClick={() => pick("today")}><span>🤝</span>{a.type === "owner" ? "Đề nghị bạn phụ trách" : a.s.kind === "turn" ? "Đề nghị đổi lượt" : "Nhờ bạn làm"}: {a.ch.title}</button>)}
            {myOpen.map(c => <button key={c.id} onClick={() => pick("today")}><span>{c.icon}</span>Việc của bạn: {c.title}</button>)}
            {needTaker.map(c => <button key={c.id} onClick={() => pick("today")}><span>{c.icon}</span>Cần người nhận: {c.title}</button>)}
            {!bellN && <p>Không có việc nào đang chờ bạn. 🎉</p>}
          </div>
        )}
      </header>

      {menu === "nav" && (
        <div className="fx-drawer-bg" onClick={() => setMenu("")}>
          <nav className="fx-drawer" onClick={e => e.stopPropagation()}>
            <div className="fx-drawer-h"><b>🏡 {f.ws.name}</b><TierBadge plan={plan} /></div>
            {TABS.map(([id, ic, t, n]) => <button key={id} className={tab === id ? "on" : ""} onClick={() => pick(id)}><span>{ic}</span>{t}{n ? <em>{n}</em> : null}</button>)}
            {f.list.length > 1 && (<><small>Nhà khác</small>{f.list.filter(x => x.id !== f.ws.id).map(x => <button key={x.id} onClick={() => { f.select(x.id); setMenu(""); }}><span>🏡</span>{x.name}</button>)}</>)}
            <small>Không gian khác</small>
            {SPACE_IDS.filter(id => id !== "family").map(id => <button key={id} onClick={() => { setSpace(id); navigate(`/app/${id}`); }}><span>{SPACES[id].icon}</span>{SPACES[id].name}</button>)}
          </nav>
        </div>
      )}

      <main className="fx-main">
        {tab !== "settings" && <WsRequestBanner w={f} onOpen={() => go("settings")} />}
        {tab === "today" && <FamilyToday f={f} chores={todayChores} today={today} onAdd={() => setAdding(true)} go={go} />}
        {tab !== "today" && <h1 className="fx-title">{TABS.find(t => t[0] === tab)[2]}</h1>}

        {tab === "chores" && <ChoresPage f={f} onAdd={() => setAdding(true)} />}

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

        {tab === "calendar" && <CalendarPage f={f} onAddEvent={() => setEv({ title: "", date: today, time: "" })} />}

        {tab === "meals" && <Meals f={f} />}

        {tab === "home" && <><MembersPanel f={f} onInvite={f.copyInvite} /><Stars f={f} /></>}
        {tab === "settings" && (
          <section className="f-card">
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
            <WsGuard w={f} type="family" />
          </section>
        )}
      </main>
      <nav className="fx-bottom">{BOTTOM.map(([id, ic, t]) => <button key={id} className={tab === id ? "on" : ""} onClick={() => go(id)}><FIc n={ic} />{t}</button>)}</nav>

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

const FICONS = {
  menu: "M4 7h16M4 12h16M4 17h16",
  bell: "M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Zm4 4h4",
  home: "M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10",
  cal: "M4 6h16v14H4V6Zm0 4h16M8 3v4m8-4v4",
  people: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6m2 9c0-2-1-4-3-5",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm7.4 3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z"
};
function FIc({ n }) {
  return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={FICONS[n]} /></svg>;
}
