// Bản làm bài chung (Pro – Sẵn sàng nộp): nội dung có định dạng (HTML) + bản chữ (text) cho mọi chỗ khác của ONTA.
// - draft.html: nội dung có định dạng (tiêu đề, bảng, ảnh, căn lề, font…) – luôn được lọc an toàn (DOMPurify) trước khi lưu / hiển thị.
// - draft.text: bản chữ dạng markdown gọn (# tiêu đề, **đậm**, - gạch đầu dòng, | bảng |) – AI, kiểm tra, Bàn làm bài, xuất Word cũ dùng.
// - draft.htmlSig: dấu của text lúc lưu html. Ai đó sửa bằng trình soạn chữ (text) → dấu lệch → dựng lại html từ text, không mất nội dung.
// Hàm ở đây thuần chuỗi (không cần DOM) để chạy được trong test và trên máy chủ.

const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " ", "&#160;": " " };
const decode = s => String(s).replace(/&(amp|lt|gt|quot|#39|nbsp|#160);/g, m => ENT[m]).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)));
export const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/** Dấu ngắn của một chuỗi (FNV-1a) – để biết html còn khớp text không. */
export function textSig(text) {
  let h = 0x811c9dc5;
  const s = String(text || "");
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

const inline = s => esc(s)
  .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
  .replace(/~~(.+?)~~/g, "<s>$1</s>")
  .replace(/&lt;u&gt;(.+?)&lt;\/u&gt;/g, "<u>$1</u>")
  .replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<em>$2</em>");

/** Bản chữ (markdown gọn) → HTML: tiêu đề, đoạn, danh sách, bảng | a | b |. */
export function textToHtml(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const out = [];
  let para = [], list = null, table = null;
  const flushPara = () => { if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`); para = []; };
  const flushList = () => { if (list) out.push(`<${list.tag}>${list.items.map(i => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`); list = null; };
  const flushTable = () => {
    if (table) {
      const rows = table.filter(r => !r.every(c => /^:?-{2,}:?$/.test(c)));
      out.push(`<table><tbody>${rows.map((r, i) => `<tr>${r.map(c => (i === 0 && table.head ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join("")}</tr>`).join("")}</tbody></table>`);
    }
    table = null;
  };
  const flush = () => { flushPara(); flushList(); flushTable(); };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    const tr = /^\s*\|.*\|\s*$/.test(line);
    if (!line.trim()) { flush(); continue; }
    if (h) { flush(); const n = Math.min(4, h[1].length + 1); out.push(`<h${n}>${inline(h[2])}</h${n}>`); continue; }
    if (tr) {
      flushPara(); flushList();
      const cells = line.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
      if (!table) { table = []; table.head = false; }
      if (cells.every(c => /^:?-{2,}:?$/.test(c))) table.head = true;
      table.push(cells);
      continue;
    }
    if (ul || ol) {
      flushPara(); flushTable();
      const tag = ul ? "ul" : "ol";
      if (list && list.tag !== tag) flushList();
      if (!list) list = { tag, items: [] };
      list.items.push((ul || ol)[1]);
      continue;
    }
    flushList(); flushTable();
    para.push(line.trim());
  }
  flush();
  return out.join("");
}

const stripTags = s => decode(String(s).replace(/<[^>]+>/g, ""));
const inlineMd = s => stripTags(String(s)
  .replace(/<br\s*\/?>/gi, "\n")
  .replace(/<(strong|b)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (_, __, ___, x) => (stripTags(x).trim() ? `**${x}**` : x))
  .replace(/<(em|i)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (_, __, ___, x) => (stripTags(x).trim() ? `*${x}*` : x))
  .replace(/<(s|strike|del)(\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (_, __, ___, x) => (stripTags(x).trim() ? `~~${x}~~` : x))
  .replace(/<u(\s[^>]*)?>([\s\S]*?)<\/u>/gi, (_, __, x) => (stripTags(x).trim() ? `&lt;u&gt;${x}&lt;/u&gt;` : x))
  .replace(/<img[^>]*>/gi, "[Hình ảnh]"));

/** HTML → bản chữ (markdown gọn) cho AI, kiểm tra, đếm chữ, Bàn làm bài. */
export function htmlToText(html) {
  let s = String(html || "").replace(/\r?\n/g, " ");
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "");
  s = s.replace(/<table[\s\S]*?<\/table>/gi, t => "\n" + (t.match(/<tr[\s\S]*?<\/tr>/gi) || []).map((r, i) => {
    const cells = (r.match(/<t[hd][\s\S]*?<\/t[hd]>/gi) || []).map(c => inlineMd(c).replace(/\s+/g, " ").replace(/\|/g, "/").trim());
    const row = `| ${cells.join(" | ")} |`;
    return i === 0 && /<th/i.test(r) ? `${row}\n| ${cells.map(() => "---").join(" | ")} |` : row;
  }).join("\n") + "\n\n");
  s = s.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, x) => `\n${"#".repeat(Math.max(1, Number(n) - 1))} ${inlineMd(x).trim()}\n\n`);
  s = s.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, x) => "\n" + (x.match(/<li[\s\S]*?<\/li>/gi) || []).map((li, i) => `${i + 1}. ${inlineMd(li).trim()}`).join("\n") + "\n\n");
  s = s.replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_, x) => "\n" + (x.match(/<li[\s\S]*?<\/li>/gi) || []).map(li => `- ${inlineMd(li).trim()}`).join("\n") + "\n\n");
  s = s.replace(/<hr[^>]*>/gi, "\n---\n");
  s = s.replace(/<(p|div|blockquote|li|pre)[^>]*>([\s\S]*?)<\/\1>/gi, (_, __, x) => `${inlineMd(x).trim()}\n\n`);
  s = inlineMd(s);
  return s.replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** HTML để hiển thị cho một bản nháp: html đã lưu nếu còn khớp text, nếu không dựng lại từ text. */
export function htmlOf(draft) {
  if (!draft) return "";
  if (draft.html && draft.htmlSig === textSig(draft.text || "")) return draft.html;
  return textToHtml(draft.text || "");
}

/** Gói nội dung để lưu: html + text + dấu + số chữ. */
export function packDraft(html) {
  const text = htmlToText(html);
  return { html, text, htmlSig: textSig(text), words: countWords(text) };
}

export const countWords = text => (String(text || "").replace(/[#*|~>-]+/g, " ").match(/[\p{L}\p{N}]+/gu) || []).length;

/** Các tiêu đề bên trong một phần (để hiện trong cây "Cấu trúc bài"). */
export function outlineOf(html) {
  const out = [];
  String(html || "").replace(/<h([1-4])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, x) => { const t = stripTags(x).replace(/\s+/g, " ").trim(); if (t) out.push({ level: Number(n), text: t, index: out.length }); return ""; });
  return out;
}

/** Đánh lại số trích dẫn [n] của từng phần theo danh sách nguồn chung khi ghép cả bài. */
export function renumberCites(html, localSources, indexOf) {
  return String(html || "").replace(/\[(\d+)\]/g, (whole, n) => { const s = (localSources || [])[Number(n) - 1]; return s ? `[${indexOf(s)}]` : whole; });
}

/** Ảnh dán / chèn được nén trong trình duyệt; giới hạn để tài liệu vẫn lưu được (Firestore 1 MB / tài liệu). */
export const MAX_HTML = 850000;
