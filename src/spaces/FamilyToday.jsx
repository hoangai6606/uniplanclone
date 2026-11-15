// ONTA Family – Hôm nay: việc của tôi, việc cần người nhận, việc chung của cả nhà. Không biểu đồ, không KPI.
import { useState } from "react";
import { Face } from "./shared.jsx";
import { toggleChore, PendingBox, SwapSheet, short } from "./FamilyChores.jsx";
import { doerOf } from "../lib/familyFlow.js";
const TILE = ["#fde7d6", "#e4f3dc", "#fdf0cf", "#e3eefb", "#f6e3f0"];
const tileOf = id => TILE[[...String(id)].reduce((s, c) => s + c.charCodeAt(0), 0) % TILE.length];


function ChoreRow({ ch, f, date, who, onSwap }) {
  const done = (ch.doneDates || []).includes(date);
  const sw = ch.swaps?.[date];
  const waiting = sw?.status === "pending" && sw.from === f.user.id ? short(f.members.find(m => m.id === sw.to)?.name) : "";
  return (
    <div className={`fx-chore ${done ? "done" : ""}`}>
      <button className="fx-check" role="checkbox" aria-checked={done} aria-label={`${done ? "Bỏ đánh dấu" : "Đánh dấu xong"} ${ch.title}`} onClick={() => toggleChore(f, ch, date)}>{done ? "✓" : ""}</button>
      <span className="fx-tile" style={{ background: done ? "#e4f3dc" : tileOf(ch.id) }}>{ch.icon || "🧹"}</span>
      <span className="fx-chore-t"><b>{ch.title}</b><small><CalIc />{ch.when || "Trong ngày"}{who ? ` · ${who}` : ""}</small></span>
      {done && <em className="fx-done">✓ Đã hoàn thành</em>}
      {!done && waiting && <em className="fx-wait">Chờ {waiting} đồng ý</em>}
      {!done && !waiting && onSwap && <button className="fx-swap" onClick={onSwap} aria-label={`Nhờ giúp hoặc đổi lượt ${ch.title}`}>Đổi lượt</button>}
    </div>
  );
}

function CalIc() {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16v14H4V6Zm0 4h16M8 3v4m8-4v4" /></svg>;
}

export default function FamilyToday({ f, chores, today, onAdd, go }) {
  const [swap, setSwap] = useState(null);
  const list = chores.filter(c => !c.paused);
  const done = c => (c.doneDates || []).includes(today);
  const mine = list.filter(c => doerOf(c, today) === f.user.id);
  const open = list.filter(c => !doerOf(c, today) && !done(c));
  const others = list.filter(c => { const d = doerOf(c, today); return d && d !== f.user.id; });
  const finished = list.filter(done).length;
  const claim = c => f.update(c.id, { claims: { ...(c.claims || {}), [today]: f.user.id } }, `Bạn đã nhận “${c.title}”`);
  const name = id => short(f.members.find(m => m.id === id)?.name);

  return (
    <div className="fx-today">
      <section className="fx-hero">
        <h1>Hôm nay nhà mình cần làm gì?</h1>
        <img src="/art/family-house.png" alt="" />
      </section>

      <div className="fx-stats">
        <div className="fx-stat green"><i>✓</i><span><b>{finished}/{list.length}</b>Việc đã hoàn thành</span></div>
        <button className="fx-stat orange" onClick={() => document.getElementById("fx-open")?.scrollIntoView({ behavior: "smooth", block: "start" })}><i>👥</i><span><b>{open.length}</b>Việc cần người nhận</span></button>
      </div>

      <PendingBox f={f} chores={f.items.filter(i => i.kind === "chore")} />

      {!list.length ? (
        <section className="fx-empty">
          <b>Hôm nay chưa có việc nhà nào</b>
          <p>Thêm những việc cả nhà thường làm như đổ rác, rửa chén, gấp quần áo – chọn người phụ trách và ngày lặp lại, ONTA sẽ tự xếp vào mỗi ngày.</p>
          <button className="fx-btn" onClick={onAdd}>+ Thêm việc nhà</button>
        </section>
      ) : (
        <>
          <section className="fx-sec">
            <div className="fx-sec-h"><span className="fx-clip">✓</span><h2>Việc của tôi</h2><button className="fx-link" onClick={() => go("chores")}>Xem tất cả ›</button></div>
            {mine.length ? mine.map(c => <ChoreRow key={c.id} ch={c} f={f} date={today} onSwap={() => setSwap(c)} />)
              : <p className="fx-note">Hôm nay bạn không có việc nào. {open.length ? "Nhận một việc bên dưới để giúp cả nhà nhé!" : ""}</p>}
          </section>

          {open.length > 0 && (
            <section className="fx-sec" id="fx-open">
              <div className="fx-sec-h"><span className="fx-clip orange">👥</span><h2>Việc cần người nhận</h2></div>
              {open.map(c => (
                <div key={c.id} className="fx-chore">
                  <span className="fx-tile" style={{ background: tileOf(c.id) }}>{c.icon || "🧹"}</span>
                  <span className="fx-chore-t"><b>{c.title}</b><small><CalIc />{c.when || "Trong ngày"}</small></span>
                  <button className="fx-take" onClick={() => claim(c)}>Nhận việc</button>
                </div>
              ))}
            </section>
          )}

          {others.length > 0 && (
            <section className="fx-sec">
              <div className="fx-sec-h"><span className="fx-clip green">🏠</span><h2>Việc chung của cả nhà</h2></div>
              {others.map(c => {
                const d = doerOf(c, today);
                return (
                  <div key={c.id} className="fx-other">
                    <ChoreRow ch={c} f={f} date={today} who={name(d)} />
                    {!done(c) && <Face id={d} name={f.members.find(m => m.id === d)?.name || "?"} size={30} />}
                  </div>
                );
              })}
            </section>
          )}
        </>
      )}

      {swap && <SwapSheet f={f} ch={swap} date={today} onClose={() => setSwap(null)} />}

      <section className="fx-banner">
        <img src="/art/family-hug.png" alt="" />
        <p>Cùng nhau giữ nhà luôn ấm áp nhé!</p>
        <span aria-hidden="true">♡</span>
      </section>
    </div>
  );
}
