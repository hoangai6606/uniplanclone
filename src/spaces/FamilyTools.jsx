// Tính năng riêng của ONTA Family: thực đơn tuần (nối thẳng sang danh sách đi chợ) và Bảng vàng tích sao đổi quà.
import { useState } from "react";
import { Sheet, Face, todayISO, addDaysISO, shortDate } from "./shared.jsx";

const DOW = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const dowOf = iso => { const d = new Date(`${iso}T00:00:00`).getDay(); return d === 0 ? 7 : d; };
export const SLOTS = [["sang", "🌅 Sáng"], ["trua", "☀️ Trưa"], ["toi", "🌙 Tối"]];

// Gợi ý món quen thuộc – bấm để điền sẵn tên món và nguyên liệu
const DISHES = [
  ["Canh chua cá", "cá, cà chua, dứa, giá đỗ, rau thơm"],
  ["Thịt kho trứng", "thịt ba chỉ, trứng vịt, nước dừa"],
  ["Rau muống xào tỏi", "rau muống, tỏi"],
  ["Cá kho tộ", "cá, hành tím, ớt"],
  ["Đậu sốt cà chua", "đậu phụ, cà chua, hành lá"],
  ["Gà luộc lá chanh", "gà, lá chanh, gừng"],
  ["Phở bò", "bánh phở, thịt bò, hành tây, rau thơm"],
  ["Canh bí đỏ", "bí đỏ, thịt băm"]
];

/** Ai được tính công cho việc nhà ngày `date`: người tích, không có thì người được giao. */
export const doerOf = (ch, date) => ch.doneBy?.[date] || ch.assigneeId || "";

export function starsOf(chores, userId, since = "") {
  return chores.reduce((s, c) => s + (c.doneDates || []).filter(d => d >= since && doerOf(c, d) === userId).length * (c.stars || 1), 0);
}

// ---------- Thực đơn tuần ----------
export function Meals({ f }) {
  const today = todayISO();
  const week = Array.from({ length: 7 }, (_, i) => addDaysISO(today, i));
  const meals = f.items.filter(i => i.kind === "meal");
  const [edit, setEdit] = useState(null);
  const shop = f.items.filter(i => i.kind === "shop" && !i.bought);

  const toShop = async m => {
    const have = new Set(shop.map(s => s.name.trim().toLowerCase()));
    const list = String(m.ingredients || "").split(",").map(x => x.trim()).filter(x => x && !have.has(x.toLowerCase()));
    for (const name of list) await f.add({ kind: "shop", name, qty: "", cat: "other", bought: false, mealId: m.id });
    f.update(m.id, { shopped: true }, list.length ? `Đã thêm ${list.length} nguyên liệu vào danh sách đi chợ` : "Nguyên liệu đã có sẵn trong danh sách");
  };

  return (
    <section className="f-card">
      <div className="f-card-h"><b>Thực đơn 7 ngày</b><small className="f-hint">Bấm ô trống để lên món · 🛒 đẩy nguyên liệu sang đi chợ</small></div>
      <div className="f-meals">
        <div className="f-meals-row head"><span />{SLOTS.map(([id, t]) => <b key={id}>{t}</b>)}</div>
        {week.map(d => (
          <div key={d} className={`f-meals-row ${d === today ? "today" : ""}`}>
            <span className="f-meals-d"><b>{d === today ? "Hôm nay" : DOW[dowOf(d) - 1]}</b><small>{shortDate(d)}</small></span>
            {SLOTS.map(([slot]) => {
              const m = meals.find(x => x.date === d && x.slot === slot);
              return m ? (
                <div key={slot} className="f-meal">
                  <button className="f-meal-t" onClick={() => setEdit(m)}><b>{m.dish}</b>{m.ingredients && <small>{m.ingredients}</small>}</button>
                  {m.cook && <span className="f-meal-cook">👩‍🍳 {f.members.find(x => x.id === m.cook)?.name.split(" ").slice(-1)[0]}</span>}
                  {m.ingredients && <button className={`f-meal-shop ${m.shopped ? "on" : ""}`} title="Thêm nguyên liệu vào đi chợ" onClick={() => toShop(m)}>{m.shopped ? "✓" : "🛒"}</button>}
                </div>
              ) : <button key={slot} className="f-meal empty" onClick={() => setEdit({ date: d, slot, dish: "", ingredients: "", cook: "" })}>+</button>;
            })}
          </div>
        ))}
      </div>
      {edit && (
        <Sheet title={`${edit.id ? "Sửa" : "Lên"} món · ${SLOTS.find(s => s[0] === edit.slot)[1]} ${shortDate(edit.date)}`} onClose={() => setEdit(null)} className="f-theme">
          <form className="f-form" onSubmit={async e => {
            e.preventDefault();
            const { id, kind, createdAt, updatedAt, by, ...v } = edit;
            if (id) await f.update(id, v, "Đã lưu món"); else await f.add({ kind: "meal", ...v }, "Đã thêm vào thực đơn");
            setEdit(null);
          }}>
            <div className="f-quick">{DISHES.map(([n, ing]) => <button type="button" key={n} onClick={() => setEdit({ ...edit, dish: n, ingredients: ing })}>{n}</button>)}</div>
            <input required autoFocus value={edit.dish} onChange={e => setEdit({ ...edit, dish: e.target.value })} placeholder="Tên món – VD: Canh chua cá" />
            <input value={edit.ingredients} onChange={e => setEdit({ ...edit, ingredients: e.target.value })} placeholder="Nguyên liệu, cách nhau bằng dấu phẩy" />
            <label className="f-lbl">Ai nấu?</label>
            <div className="f-people">
              {f.members.map(m => <button type="button" key={m.id} className={edit.cook === m.id ? "on" : ""} onClick={() => setEdit({ ...edit, cook: edit.cook === m.id ? "" : m.id })}><Face id={m.id} name={m.name} size={30} />{m.name.split(" ").slice(-1)[0]}</button>)}
            </div>
            <div className="f-row2">
              {edit.id ? <button type="button" className="f-btn soft" onClick={async () => { await f.remove(edit.id, "Đã xoá món"); setEdit(null); }}>Xoá món</button> : <span />}
              <button className="f-btn primary">Lưu</button>
            </div>
          </form>
        </Sheet>
      )}
    </section>
  );
}

// ---------- Bảng vàng: tích sao khi làm việc nhà, đổi sao lấy phần thưởng ----------
const REWARD_ICONS = ["🍦", "🎮", "🎬", "🧋", "📱", "🛌", "🎁", "🍕"];

export function Stars({ f }) {
  const today = todayISO();
  const weekStart = addDaysISO(today, -6);
  const chores = f.items.filter(i => i.kind === "chore");
  const rewards = f.items.filter(i => i.kind === "reward");
  const redeems = f.items.filter(i => i.kind === "redeem").sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  const [add, setAdd] = useState(null);
  const spent = id => redeems.filter(r => r.userId === id).reduce((s, r) => s + (r.cost || 0), 0);
  const board = f.members.map(m => ({ m, week: starsOf(chores, m.id, weekStart), balance: starsOf(chores, m.id) - spent(m.id) })).sort((a, b) => b.week - a.week);
  const me = board.find(b => b.m.id === f.user.id);
  const medals = ["🥇", "🥈", "🥉"];
  const top = board.filter(b => b.week > 0);

  return (
    <div className="f-stars">
      <section className="f-card f-podium-card">
        <div className="f-card-h"><b>Bảng vàng tuần này</b><span className="f-mystar">Bạn có <b>⭐ {me?.balance || 0}</b> sao</span></div>
        {top.length ? (
          <div className="f-podium">
            {board.map((b, i) => (
              <div key={b.m.id} className={`f-pod ${i === 0 && b.week > 0 ? "first" : ""}`}>
                <span className="f-pod-medal">{b.week > 0 ? medals[i] || `#${i + 1}` : "·"}</span>
                <Face id={b.m.id} name={b.m.name} size={i === 0 ? 60 : 46} />
                <b>{b.m.name}</b>
                <small>⭐ {b.week} tuần này</small>
              </div>
            ))}
          </div>
        ) : <div className="f-empty">Tuần này chưa ai tích việc nào. Mỗi việc nhà làm xong được ⭐ theo độ khó – ai chăm nhất lên bục vàng!</div>}
      </section>

      <section className="f-card">
        <div className="f-card-h"><b>Phần thưởng</b><button className="f-btn soft" onClick={() => setAdd({ title: "", cost: 10, icon: "🍦" })}>+ Thêm</button></div>
        <div className="f-rewards">
          {rewards.map(r => {
            const can = (me?.balance || 0) >= r.cost;
            return (
              <div key={r.id} className="f-reward">
                <span className="f-reward-ic">{r.icon}</span>
                <b>{r.title}</b>
                <small>⭐ {r.cost}</small>
                <button className="f-btn primary" disabled={!can} onClick={() => { if (window.confirm(`Đổi ${r.cost} sao lấy "${r.title}"?`)) f.add({ kind: "redeem", rewardId: r.id, title: r.title, icon: r.icon, cost: r.cost, userId: f.user.id, date: today }, "Đã đổi quà 🎁 – báo cả nhà nhé!"); }}>{can ? "Đổi" : `Thiếu ${r.cost - (me?.balance || 0)}`}</button>
                <button className="f-del" title="Xoá" onClick={() => { if (window.confirm(`Xoá phần thưởng "${r.title}"?`)) f.remove(r.id); }}>×</button>
              </div>
            );
          })}
          {!rewards.length && <div className="f-empty small">Cả nhà cùng đặt phần thưởng – VD: “Được chọn phim tối thứ Bảy” = 15 sao.</div>}
        </div>
        {redeems.length > 0 && (
          <div className="f-redeems"><small>Đã đổi gần đây</small>
            {redeems.slice(0, 5).map(r => { const m = f.members.find(x => x.id === r.userId); return <div key={r.id}><span>{r.icon}</span><b>{m?.name}</b> đổi “{r.title}”<em>−{r.cost} ⭐ · {shortDate(r.date)}</em></div>; })}
          </div>
        )}
      </section>

      {add && (
        <Sheet title="Thêm phần thưởng" onClose={() => setAdd(null)} className="f-theme">
          <form className="f-form" onSubmit={async e => { e.preventDefault(); await f.add({ kind: "reward", ...add, cost: Math.max(1, +add.cost || 1) }, "Đã thêm phần thưởng"); setAdd(null); }}>
            <div className="f-icons">{REWARD_ICONS.map(i => <button type="button" key={i} className={add.icon === i ? "on" : ""} onClick={() => setAdd({ ...add, icon: i })}>{i}</button>)}</div>
            <input required autoFocus value={add.title} onChange={e => setAdd({ ...add, title: e.target.value })} placeholder="VD: Đi ăn kem, thêm 30 phút chơi game" />
            <label className="f-lbl">Cần bao nhiêu sao?</label>
            <input type="number" min="1" value={add.cost} onChange={e => setAdd({ ...add, cost: e.target.value })} />
            <button className="f-btn primary block">Lưu</button>
          </form>
        </Sheet>
      )}
    </div>
  );
}
