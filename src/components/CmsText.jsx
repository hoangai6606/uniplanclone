// Hiển thị văn bản CMS (## tiêu đề, - gạch đầu dòng, **đậm**). Không dùng HTML thô – nội dung admin nhập không chạy được mã.
import { parseRich, boldParts } from "../lib/cms.js";

export function Bold({ text }) { return boldParts(text).map((p, i) => (p.b ? <b key={i}>{p.s}</b> : <span key={i}>{p.s}</span>)); }

export function CmsText({ text, sectionClass = "" }) {
  const blocks = parseRich(text);
  const out = [];
  let cur = null;
  const flush = () => { if (cur) out.push(<section key={out.length} className={sectionClass}>{cur}</section>); cur = null; };
  blocks.forEach((b, i) => {
    if (b.t === "h") { flush(); cur = [<h2 key={`h${i}`}><Bold text={b.text} /></h2>]; return; }
    cur ||= [];
    if (b.t === "ul") cur.push(<ul key={i}>{b.items.map((x, j) => <li key={j}><Bold text={x} /></li>)}</ul>);
    else cur.push(<p key={i}><Bold text={b.text} /></p>);
  });
  flush();
  return <>{out}</>;
}
