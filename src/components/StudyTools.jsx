// Công cụ cá nhân của Góc học tập: ghi chú, flashcard, sơ đồ tư duy. Người học tự nhập, không dùng AI, lưu theo tài khoản.
import { useState } from "react";
import { Modal } from "./ui.jsx";

const uid = () => Math.random().toString(36).slice(2, 9);

function Notes({ data, save }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const notes = data.notes || [];
  const shown = notes.filter(n => n.text.toLowerCase().includes(q.trim().toLowerCase()));
  const add = e => { e.preventDefault(); if (text.trim()) { save(d => ({ ...d, notes: [{ id: uid(), text: text.trim(), at: new Date().toISOString() }, ...(d.notes || [])] })); setText(""); } };
  return (
    <div className="sx">
      <form onSubmit={add}><textarea rows="3" value={text} onChange={e => setText(e.target.value)} placeholder="Ghi lại ý chính, công thức, điều cần nhớ" aria-label="Nội dung ghi chú" /><button className="btn btn-primary btn-small" disabled={!text.trim()}>Lưu ghi chú</button></form>
      {notes.length > 3 && <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm trong ghi chú" aria-label="Tìm trong ghi chú" />}
      {shown.map(n => <article key={n.id}><p>{n.text}</p><button aria-label="Xoá ghi chú" onClick={() => { if (window.confirm("Xoá ghi chú này?")) save(d => ({ ...d, notes: d.notes.filter(x => x.id !== n.id) })); }}>×</button></article>)}
      {!notes.length && <p className="td-muted">Chưa có ghi chú nào.</p>}
    </div>
  );
}

function Cards({ data, save }) {
  const [f, setF] = useState({ front: "", back: "" });
  const [flip, setFlip] = useState(false);
  const [adding, setAdding] = useState(false);
  const cards = data.cards || [];
  const left = cards.filter(c => !c.known);
  const card = left[0];
  const add = e => { e.preventDefault(); if (f.front.trim() && f.back.trim()) { save(d => ({ ...d, cards: [...(d.cards || []), { id: uid(), front: f.front.trim(), back: f.back.trim(), known: false }] })); setF({ front: "", back: "" }); } };
  const mark = known => { setFlip(false); save(d => { const rest = (d.cards || []).filter(x => x.id !== card.id); return { ...d, cards: known ? [...rest, { ...card, known: true }] : [...rest, card] }; }); };
  return (
    <div className="sx">
      <p className="td-muted">{cards.length ? `Đã nhớ ${cards.length - left.length}/${cards.length} thẻ. Thẻ chưa nhớ sẽ quay lại cuối hàng.` : "Tạo thẻ: mặt trước là câu hỏi, mặt sau là đáp án."}</p>
      {card ? (
        <>
          <button className={`sx-card ${flip ? "on" : ""}`} onClick={() => setFlip(x => !x)} aria-label="Lật thẻ"><small>{flip ? "Mặt sau" : "Mặt trước, bấm để lật"}</small><b>{flip ? card.back : card.front}</b></button>
          {flip && <div className="sx-row"><button className="btn btn-outline btn-small" onClick={() => mark(false)}>Chưa nhớ</button><button className="btn btn-primary btn-small" onClick={() => mark(true)}>Đã nhớ</button></div>}
        </>
      ) : cards.length > 0 && <div className="sx-row"><b>Bạn đã nhớ hết các thẻ.</b><button className="btn btn-outline btn-small" onClick={() => save(d => ({ ...d, cards: d.cards.map(c => ({ ...c, known: false })) }))}>Ôn lại từ đầu</button></div>}
      {(adding || !cards.length) ? (
        <form onSubmit={add}>
          <input value={f.front} onChange={e => setF({ ...f, front: e.target.value })} placeholder="Mặt trước" aria-label="Mặt trước" />
          <textarea rows="2" value={f.back} onChange={e => setF({ ...f, back: e.target.value })} placeholder="Mặt sau" aria-label="Mặt sau" />
          <button className="btn btn-primary btn-small" disabled={!f.front.trim() || !f.back.trim()}>Thêm thẻ</button>
        </form>
      ) : <button className="see" onClick={() => setAdding(true)}>＋ Thêm thẻ</button>}
    </div>
  );
}

/** Đọc các dòng thụt đầu dòng thành cây. Mỗi 2 dấu cách là một cấp. */
export function parseOutline(text) {
  const root = { label: "", kids: [] };
  const stack = [{ level: -1, node: root }];
  String(text).split("\n").filter(l => l.trim()).forEach(l => {
    const level = Math.floor((l.match(/^\s*/)[0].replace(/\t/g, "  ").length) / 2);
    const node = { label: l.trim().replace(/^[-•]\s*/, ""), kids: [] };
    while (stack[stack.length - 1].level >= level) stack.pop();
    stack[stack.length - 1].node.kids.push(node);
    stack.push({ level, node });
  });
  return root.kids;
}
const Tree = ({ nodes }) => <ul>{nodes.map((n, i) => <li key={`${n.label}${i}`}><span>{n.label}</span>{n.kids.length > 0 && <Tree nodes={n.kids} />}</li>)}</ul>;

function Mind({ data, save }) {
  const [text, setText] = useState(data.mind || "");
  const nodes = parseOutline(text);
  return (
    <div className="sx sx-mind">
      <p className="td-muted">Mỗi dòng là một ý. Thêm 2 dấu cách đầu dòng để tạo nhánh con.</p>
      <textarea rows="8" value={text} onChange={e => setText(e.target.value)} onBlur={() => save(d => ({ ...d, mind: text }))} placeholder={"Marketing\n  Sản phẩm\n  Giá\n    Định giá theo chi phí"} aria-label="Nội dung sơ đồ" spellCheck="false" />
      {nodes.length > 0 ? <div className="sx-tree"><Tree nodes={nodes} /></div> : <p className="td-muted">Sơ đồ sẽ hiện ở đây khi bạn nhập ý.</p>}
    </div>
  );
}

const SHEETS = { notes: ["Ghi chú thông minh", Notes], cards: ["Flashcard", Cards], mind: ["Sơ đồ tư duy", Mind] };

export function StudySheet({ kind, data, save, onClose }) {
  const [title, Body] = SHEETS[kind];
  return <Modal title={title} onClose={onClose}><Body data={data} save={save} /></Modal>;
}
