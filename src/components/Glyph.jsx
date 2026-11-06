// Bộ chi tiết giao diện dùng chung theo thiết kế ONTA: biểu tượng, thẻ số, đầu trang có minh hoạ, biểu đồ nhỏ.
// Ảnh minh hoạ nằm trong public/art, thay ảnh chỉ cần đè file cùng tên.
import { useEffect, useRef, useState } from "react";

const PATHS = {
  check: "M5 12.5l4.5 4.5L19 7.5",
  clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.5 2",
  users: "M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 19v-1a4 4 0 00-3-3.8M16 3.2a3.5 3.5 0 010 6.6",
  star: "M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z",
  doc: "M7 3h7l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2zM14 3v5h5M9 13h6M9 17h6",
  slide: "M4 5h16v11H4zM12 16v4M8 20h8M9 12l2-3 2 2 2-3",
  sheet: "M6 3h12a2 2 0 012 2v14a2 2 0 01-2 2H6a2 2 0 01-2-2V5a2 2 0 012-2zM4 9h16M4 15h16M10 3v18",
  book: "M12 6.5C10 5 7 4.5 3 5v14c4-.5 7 0 9 1.5 2-1.5 5-2 9-1.5V5c-4-.5-7 0-9 1.5zM12 6.5v14",
  code: "M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14",
  list: "M9 4h6v3H9zM7 5.5H5v15h14v-15h-2M8.5 12h7M8.5 16h7",
  calendar: "M7 3v4M17 3v4M4 9h16M6 5h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2z",
  chart: "M5 20v-7M12 20V5M19 20v-10",
  search: "M21 21l-4.3-4.3M11 18a7 7 0 100-14 7 7 0 000 14z",
  shield: "M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2 2 4-4",
  quote: "M10 7H5v6h4c0 2-1 3-3 3M20 7h-5v6h4c0 2-1 3-3 3",
  life: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM5.6 5.6l4 4M14.4 14.4l4 4M18.4 5.6l-4 4M9.6 14.4l-4 4",
  bell: "M6 16V11a6 6 0 1112 0v5l2 2H4zM10 21h4",
  filter: "M4 5h16l-6 7.5V19l-4-2v-4.5z",
  sort: "M4 7h16M7 12h10M10 17h4",
  up: "M6 15l6-6 6 6",
  equal: "M5 9.5h14M5 14.5h14",
  arrow: "M5 12h14M13 6l6 6-6 6",
  back: "M19 12H5M11 6l-6 6 6 6",
  target: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 16.5a4.5 4.5 0 100-9 4.5 4.5 0 000 9zM12 12.5a.5.5 0 100-1 .5.5 0 000 1z",
  pen: "M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4",
  upload: "M12 16V5M7.500 9.500L12 5l4.500 4.500M4 16v3a2 2 0 002 2h12a2 2 0 002-2v-3",
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  folder: "M3 7a2 2 0 012-2h4l2 3h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z",
  comment: "M21 12a8 8 0 01-11.700 7.100L4 20l1-4.600A8 8 0 1121 12z",
  tag: "M12 12a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM12 12v.5a3 3 0 006 0V9a6 6 0 10-2.400 7.500",
  clip: "M20 11l-8.500 8.500a5 5 0 01-7-7L13 4a3.300 3.300 0 014.700 4.700l-8.500 8.500a1.700 1.700 0 01-2.400-2.400L14.500 7",
  save: "M5 4h11l4 4v11a1 1 0 01-1 1H5a1 1 0 01-1-1V5a1 1 0 011-1zM8 4v5h7V4M8 20v-6h8v6",
  send: "M21 3L3 10.500l7 3 3 7zM10 13.500L21 3",
  play: "M7 4.500v15l12-7.500z",
  pause: "M8 5v14M16 5v14",
  reload: "M4 12a8 8 0 0114-5.300L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.300L4 15M4 20v-5h5",
  note: "M6 3h12a2 2 0 012 2v10l-6 6H6a2 2 0 01-2-2V5a2 2 0 012-2zM14 21v-6h6M8 8h8M8 12h5",
  layers: "M12 3l9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5",
  map: "M12 9a3 3 0 100-6 3 3 0 000 6zM5 21a3 3 0 100-6 3 3 0 000 6zM19 21a3 3 0 100-6 3 3 0 000 6zM10.500 8.500L6.500 15.500M13.500 8.500l4 7",
  link: "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3A4 4 0 0011 18.7l1-1"
};

export function Glyph({ name, size = 18, stroke = 2, className = "" }) {
  return <svg className={className} viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>;
}

// Ô biểu tượng tròn nhiều lớp ở các thẻ số
export const StatIcon = ({ name, tone }) => <i className={`si ${tone}`}><span><Glyph name={name} size={16} stroke={2.6} /></span></i>;

export const Soon = () => <em className="soon">Sắp có</em>;

export function StatTile({ icon, tone, value, label, onClick, title }) {
  return (
    <button className="dh-stat" disabled={!onClick} onClick={onClick} title={title}>
      <StatIcon name={icon} tone={tone} />
      <span><b>{value}</b><small>{label}</small></span>
    </button>
  );
}

export const Head = ({ icon, tone = "blue", children }) => <span className="hd"><i className={tone}><Glyph name={icon} size={16} stroke={2.2} /></i>{children}</span>;

export const SeeAll = ({ onClick, children = "Xem tất cả" }) => <button className="see" onClick={onClick}>{children} <Glyph name="arrow" size={14} /></button>;

// Đầu trang: tiêu đề bên trái, dải minh hoạ bên phải
export function PageTop({ title, text, art, children }) {
  return (
    <section className="pt">
      <div className="pt-t"><h1>{title}</h1>{text && <p>{text}</p>}{children}</div>
      <img src={`/art/${art}.png`} alt="" />
    </section>
  );
}

// Nút ba chấm mở danh sách thao tác của một dòng
export function RowMenu({ items, label }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <span className="rm" ref={ref} onClick={e => e.stopPropagation()}>
      {label ? <button className="rm-label" aria-expanded={open} onClick={() => setOpen(o => !o)}>{label}</button> : <button aria-label="Thao tác khác" aria-expanded={open} onClick={() => setOpen(o => !o)}>⋯</button>}
      {open && <span className="rm-list">{items.filter(Boolean).map(([label, fn, danger]) => <button key={label} className={danger ? "danger" : ""} onClick={() => { setOpen(false); fn(); }}>{label}</button>)}</span>}
    </span>
  );
}

export function Donut({ value, label, size = 112 }) {
  const r = 41, c = 2 * Math.PI * r;
  return (
    <svg className="donut" viewBox="0 0 100 100" width={size} height={size} role="img" aria-label={label || `${value}%`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke="#e6ecfb" strokeWidth="11" />
      {value > 0 && <circle cx="50" cy="50" r={r} fill="none" stroke="#3b7bf6" strokeWidth="11" strokeLinecap="round" strokeDasharray={`${(value / 100) * c} ${c}`} transform="rotate(-90 50 50)" />}
      <text x="50" y="57" textAnchor="middle" fontSize="20" fontWeight="700" fill="currentColor">{value}%</text>
    </svg>
  );
}

// Đường xu hướng: values là số thật theo từng mốc trong labels, null là mốc chưa tới
export function Trend({ values, labels, unit = "" }) {
  const w = 420, h = 150, left = 20, right = 20, top = 26, bottom = 24;
  const max = Math.max(1, ...values.filter(v => v !== null));
  const x = i => left + (i * (w - left - right)) / Math.max(1, values.length - 1);
  const y = v => top + (1 - v / max) * (h - top - bottom);
  const pts = values.flatMap((v, i) => (v === null ? [] : [`${x(i)},${y(v)}`]));
  const last = pts.length - 1;
  return (
    <svg className="trend" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Biểu đồ ${labels.map((l, i) => `${l}: ${values[i] ?? "chưa tới"}${unit}`).join(", ")}`}>
      <polygon points={`${x(0)},${h - bottom} ${pts.join(" ")} ${x(last)},${h - bottom}`} fill="#3b7bf6" opacity=".1" />
      <polyline points={pts.join(" ")} fill="none" stroke="#3b7bf6" strokeWidth="2.2" strokeLinejoin="round" />
      {values.map((v, i) => v !== null && <circle key={i} cx={x(i)} cy={y(v)} r="3.6" fill="#3b7bf6" stroke="#fff" strokeWidth="1.5"><title>{labels[i]}: {v}{unit}</title></circle>)}
      {labels.map((l, i) => <text key={l} x={x(i)} y={h - 6} textAnchor="middle" fontSize="11" fill="#6b7694">{l}</text>)}
      <g transform={`translate(${Math.min(x(last) - 18, w - 38)}, ${Math.max(0, y(values[last]) - 24)})`}><rect width="36" height="17" rx="5" fill="#3b7bf6" /><text x="18" y="12.5" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#fff">{values[last]}{unit}</text></g>
    </svg>
  );
}

// Biểu tượng theo loại việc, đoán từ tên việc
export function taskGlyph(t) {
  const s = `${t.title} ${t.expectedOutput || ""}`.toLowerCase();
  if (t.kind === "personal") return ["calendar", "violet"];
  if (/slide|thuyết trình|canvas/.test(s)) return ["slide", "violet"];
  if (/code|lab|api|sql|csdl|lập trình/.test(s)) return ["code", "green"];
  if (/excel|bảng|số liệu|sheet/.test(s)) return ["sheet", "green"];
  if (/đọc|tóm tắt|chương/.test(s)) return ["book", "blue"];
  return ["doc", "blue"];
}
export const TaskIcon = ({ task }) => { const [name, tone] = taskGlyph(task); return <i className={`ti ${tone}`}><Glyph name={name} size={17} /></i>; };
