// ONTA Admin V5.0 – 03 · NỘI DUNG WEBSITE (CMS). Chỉ nội dung công khai của ONTA – không phải bài làm / tài liệu riêng của người dùng.
// Danh sách → Trình chỉnh sửa → Xem trước (desktop / mobile) → Xuất bản. Bản nháp → Chờ duyệt → Đã xuất bản, lịch sử phiên bản, khôi phục.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { formatDateTime } from "../lib/date.js";
import { CMS_PAGES, CMS_STATUS, DEFAULTS, FAQ_CATS, SEO_PAGES, ANN_STATUS, MEDIA_MAX, MEDIA_TYPES, pageOf, mergeContent, validate, canEditCms, canPublishCms, pushVersion, nextVersion, diffKeys, annState, move } from "../lib/cms.js";
import { PREVIEW_KEY } from "../lib/useSite.js";
import { TIERS, formatVnd } from "../lib/plans.js";
import { ROLES } from "../lib/adminRoles.js";
import { useSuperCount } from "./AdminV5.jsx";

const AREA_TITLE = {
  pages: ["Quản lý trang nội dung", "Trang chủ, Giới thiệu, Bảng giá và SEO Content của từng trang."],
  faq: ["FAQ & Trung tâm trợ giúp", "Câu hỏi thường gặp (thêm, sửa, xoá mềm, ẩn / hiện, sắp xếp) và bài hướng dẫn theo danh mục."],
  notices: ["Thông báo & chính sách", "Thông báo trên website (lên lịch, xuất bản, thu hồi), Điều khoản và Chính sách quyền riêng tư có ngày hiệu lực và lịch sử."]
};
const rid = () => Math.random().toString(36).slice(2, 9);
const STATUS_CLS = { draft: "info", review: "warn", published: "ok" };

function F({ label, hint, children }) { return <label className="cms-f"><span>{label}{hint && <small>{hint}</small>}</span>{children}</label>; }
function Txt({ v, on, max = 200, ph = "" }) { return <input className="cc-input" value={v || ""} maxLength={max} placeholder={ph} onChange={e => on(e.target.value)} />; }
function Area({ v, on, rows = 4, max = 20000, ph = "" }) { return <textarea className="cc-input cms-ta" rows={rows} value={v || ""} maxLength={max} placeholder={ph} onChange={e => on(e.target.value)} />; }
const RICH_HINT = "## Tiêu đề mục · - gạch đầu dòng · **chữ đậm** · mỗi dòng là một đoạn";

/** Chọn ảnh từ Media Library hoặc dán đường dẫn. */
export function MediaPick({ value, onChange }) {
  const { backend } = useApp();
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (open && !list) backend.listMedia?.().then(l => setList(l.filter(x => !x.deleted)), () => setList([])); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="cms-pick">
      {value ? <img src={value} alt="" /> : <span className="cms-noimg">Chưa chọn ảnh</span>}
      <div>
        <button type="button" className="ad-btn ghost sm" onClick={() => setOpen(!open)}>{open ? "Đóng" : "Chọn từ Media Library"}</button>
        {value && <button type="button" className="ad-btn ghost sm" onClick={() => onChange("")}>Bỏ ảnh</button>}
        <input className="cc-input sm" value={value?.startsWith("data:") ? "(ảnh từ Media Library)" : value || ""} placeholder="hoặc dán link https://…" onChange={e => onChange(e.target.value)} />
      </div>
      {open && <div className="cms-pick-g">{(list || []).map(m => <button type="button" key={m.id} onClick={() => { onChange(m.url); setOpen(false); }} title={m.name}><img src={m.url} alt={m.alt || m.name} /><small>{m.name}</small></button>)}{list && !list.length && <p className="cc-note">Media Library chưa có ảnh – tải lên ở mục 03.4.</p>}</div>}
    </div>
  );
}

/** Danh sách có sắp xếp / ẩn / xoá mềm (FAQ, bài trợ giúp, thông báo). */
function ItemList({ items, onChange, render, empty, filter = () => true, newItem, addLabel }) {
  const [showDel, setShowDel] = useState(false);
  const sorted = [...items].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).filter(filter).filter(x => showDel || !x.deleted);
  const upd = (id, patch) => onChange(items.map(x => (x.id === id ? { ...x, ...patch } : x)));
  return (
    <div className="cms-list">
      <div className="cms-list-tools"><button type="button" className="ad-btn primary sm" onClick={() => onChange([...items, { ...newItem(), id: rid(), order: items.length }])}>+ {addLabel}</button><label className="cc-check"><input type="checkbox" checked={showDel} onChange={e => setShowDel(e.target.checked)} /> Hiện mục đã xoá ({items.filter(x => x.deleted).length})</label></div>
      {sorted.map(x => (
        <div key={x.id} className={`cms-item ${x.deleted ? "del" : x.hidden ? "hid" : ""}`}>
          <div className="cms-item-tools">
            <button type="button" title="Lên" onClick={() => onChange(move(items, x.id, -1))}>↑</button><button type="button" title="Xuống" onClick={() => onChange(move(items, x.id, 1))}>↓</button>
            {"hidden" in x && <button type="button" onClick={() => upd(x.id, { hidden: !x.hidden })}>{x.hidden ? "Hiện" : "Ẩn"}</button>}
            {x.deleted ? <button type="button" onClick={() => upd(x.id, { deleted: false })}>Khôi phục</button> : <button type="button" className="danger" onClick={() => upd(x.id, { deleted: true })}>Xoá mềm</button>}
            {x.deleted && <em>Đã xoá mềm – không hiển thị, vẫn khôi phục được</em>}{!x.deleted && x.hidden && <em>Đang ẩn</em>}
          </div>
          {render(x, patch => upd(x.id, patch))}
        </div>
      ))}
      {!sorted.length && <p className="cc-nodata">{empty}</p>}
    </div>
  );
}

function Editor({ k, c, set }) {
  const up = patch => set({ ...c, ...patch });
  const [cat, setCat] = useState("");
  if (k === "home") return (<>
    <F label="Dòng nhỏ phía trên tiêu đề"><Txt v={c.pill} on={v => up({ pill: v })} max={60} /></F>
    <div className="cc-grid2"><F label="Tiêu đề"><Txt v={c.heroTitle} on={v => up({ heroTitle: v })} max={80} /></F><F label="Tiêu đề – phần nổi bật"><Txt v={c.heroHighlight} on={v => up({ heroHighlight: v })} max={80} /></F></div>
    <F label="Nội dung giới thiệu"><Area v={c.heroSub} on={v => up({ heroSub: v })} rows={3} max={400} /></F>
    <div className="cc-grid2"><F label="Nút kêu gọi (CTA)"><Txt v={c.ctaLabel} on={v => up({ ctaLabel: v })} max={40} /></F><F label="Link của nút" hint="Đường dẫn trong ONTA, VD /auth/education?tab=signup"><Txt v={c.ctaLink} on={v => up({ ctaLink: v })} max={120} /></F></div>
    <F label="Hình ảnh trang chủ"><MediaPick value={c.heroImage} onChange={v => up({ heroImage: v })} /></F>
  </>);
  if (k === "about") return (<>
    <F label="Tiêu đề"><Txt v={c.title} on={v => up({ title: v })} max={80} /></F>
    <F label="Mô tả ngắn"><Txt v={c.intro} on={v => up({ intro: v })} max={200} /></F>
    <F label="Nội dung về ONTA" hint={RICH_HINT}><Area v={c.body} on={v => up({ body: v })} rows={12} max={8000} /></F>
    <F label="Hình ảnh"><MediaPick value={c.image} onChange={v => up({ image: v })} /></F>
  </>);
  if (k === "pricing") return (<>
    <div className="cms-warn"><b>Chỉ thay đổi phần HIỂN THỊ.</b> Sửa mô tả hay bảng so sánh ở đây <b>không</b> đổi giá thu tiền, không đổi quyền của gói. Giá thu tiền hiện tại: Plus {formatVnd(TIERS.plus.price)} · Pro {formatVnd(TIERS.pro.price)} mỗi nhóm mỗi tháng (đặt trong hệ thống thanh toán, xem 07.4). Đổi giá thu tiền cần quy trình đồng bộ và phê duyệt riêng.</div>
    <div className="cc-grid2"><F label="Dòng nhỏ"><Txt v={c.eyebrow} on={v => up({ eyebrow: v })} max={40} /></F><F label="Tiêu đề"><Txt v={c.title} on={v => up({ title: v })} max={80} /></F></div>
    <F label="Mô tả ngắn"><Txt v={c.sub} on={v => up({ sub: v })} max={200} /></F>
    <F label="Mô tả chi tiết"><Area v={c.desc} on={v => up({ desc: v })} rows={3} max={500} /></F>
    <h4>Mô tả từng gói (để trống = dùng mô tả mặc định)</h4>
    {["free", "plus", "pro"].map(t => <F key={t} label={`ONTA ${TIERS[t].name}`}><Txt v={c.planDesc?.[t]} on={v => up({ planDesc: { ...c.planDesc, [t]: v } })} max={200} /></F>)}
    <h4>Bảng so sánh – dòng bổ sung</h4>
    <div className="cms-compare">
      <div className="cms-compare-h"><span>Tính năng</span><span>Free</span><span>Plus</span><span>Pro</span><span /></div>
      {(c.compare || []).map((r, i) => <div key={i} className="cms-compare-r">{["f", "free", "plus", "pro"].map(j => <input key={j} className="cc-input sm" value={r[j] || ""} maxLength={j === "f" ? 100 : 40} onChange={e => up({ compare: c.compare.map((x, y) => (y === i ? { ...x, [j]: e.target.value } : x)) })} />)}<button type="button" className="ad-btn ghost sm" onClick={() => up({ compare: c.compare.filter((_, y) => y !== i) })}>Xoá</button></div>)}
      <button type="button" className="ad-btn ghost sm" onClick={() => up({ compare: [...(c.compare || []), { f: "", free: "", plus: "", pro: "" }] })}>+ Thêm dòng so sánh</button>
    </div>
    <F label="Ghi chú dưới các gói"><Txt v={c.note} on={v => up({ note: v })} max={300} /></F>
  </>);
  if (k === "seo") return (<>
    <p className="cc-note">Meta title, description và ảnh chia sẻ riêng cho từng trang. Để trống = dùng giá trị chung ở 07.2 Giao diện, SEO & ngôn ngữ.</p>
    {SEO_PAGES.map(([pk, name]) => { const v = c.pages?.[pk] || {}; const setP = patch => up({ pages: { ...c.pages, [pk]: { ...v, ...patch } } }); return (
      <div key={pk} className="cms-seo"><h4>{name}</h4>
        <F label={`Meta title (${(v.title || "").length}/70)`}><Txt v={v.title} on={x => setP({ title: x })} max={90} /></F>
        <F label={`Meta description (${(v.description || "").length}/170)`}><Area v={v.description} on={x => setP({ description: x })} rows={2} max={220} /></F>
        <F label="Ảnh chia sẻ (Open Graph)"><MediaPick value={v.image} onChange={x => setP({ image: x })} /></F>
        <div className="cms-serp"><b>{v.title || "(dùng tiêu đề chung)"}</b><small>onta-app.vercel.app</small><span>{v.description || "(dùng mô tả chung)"}</span></div>
      </div>
    ); })}
  </>);
  if (k === "faq") return (<>
    <div className="v4-filters"><select value={cat} onChange={e => setCat(e.target.value)}><option value="">Mọi danh mục</option>{FAQ_CATS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></div>
    <ItemList items={c.items || []} onChange={items => up({ items })} filter={x => !cat || x.cat === cat} addLabel="Thêm câu hỏi" newItem={() => ({ q: "", a: "", cat: cat || "help", hidden: false, deleted: false })} empty="Chưa có câu hỏi."
      render={(x, p) => (<><div className="cc-grid2"><F label="Câu hỏi"><Txt v={x.q} on={v => p({ q: v })} max={160} /></F><F label="Hiện ở"><select value={x.cat} onChange={e => p({ cat: e.target.value })}>{FAQ_CATS.map(([id, t]) => <option key={id} value={id}>{t}</option>)}</select></F></div><F label="Câu trả lời"><Area v={x.a} on={v => p({ a: v })} rows={3} max={2000} /></F></>)} />
  </>);
  if (k === "help") return (<>
    <h4>Danh mục</h4>
    <div className="cms-cats">{(c.cats || []).map((x, i) => <span key={x.id}><input className="cc-input sm" value={x.name} maxLength={40} onChange={e => up({ cats: c.cats.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })} /><button type="button" className="ad-btn ghost sm" disabled={(c.articles || []).some(a => a.cat === x.id && !a.deleted)} title="Chỉ xoá được danh mục không còn bài" onClick={() => up({ cats: c.cats.filter((_, j) => j !== i) })}>×</button></span>)}<button type="button" className="ad-btn ghost sm" onClick={() => up({ cats: [...(c.cats || []), { id: rid(), name: "Danh mục mới" }] })}>+ Danh mục</button></div>
    <h4>Bài hướng dẫn</h4>
    <ItemList items={c.articles || []} onChange={articles => up({ articles })} addLabel="Thêm bài hướng dẫn" newItem={() => ({ title: "", body: "", cat: c.cats?.[0]?.id || "", hidden: false, deleted: false })} empty="Chưa có bài hướng dẫn."
      render={(x, p) => (<><div className="cc-grid2"><F label="Tiêu đề"><Txt v={x.title} on={v => p({ title: v })} max={120} /></F><F label="Danh mục"><select value={x.cat} onChange={e => p({ cat: e.target.value })}>{(c.cats || []).map(k2 => <option key={k2.id} value={k2.id}>{k2.name}</option>)}</select></F></div><F label="Nội dung" hint={RICH_HINT}><Area v={x.body} on={v => p({ body: v })} rows={6} max={8000} /></F></>)} />
  </>);
  if (k === "announcements") return (<>
    <p className="cc-note">Thông báo hiện thành dải trên mọi trang khi: đã xuất bản, đánh dấu “Sẵn sàng”, trong khung thời gian, chưa thu hồi. Thu hồi = bấm “Thu hồi” rồi xuất bản lại.</p>
    <ItemList items={c.items || []} onChange={items => up({ items })} addLabel="Tạo thông báo" newItem={() => ({ title: "", body: "", level: "info", link: "", startAt: "", endAt: "", ready: false, revoked: false, deleted: false })} empty="Chưa có thông báo nào."
      render={(x, p) => { const st = annState(x); return (<>
        <p className="cms-ann-st"><span className={`cc-sev ${st === "live" ? "ok" : st === "scheduled" ? "warn" : "info"}`}>{ANN_STATUS[st]}</span> <small>(theo bản đang sửa – chỉ có hiệu lực sau khi xuất bản)</small></p>
        <div className="cc-grid2"><F label="Tiêu đề"><Txt v={x.title} on={v => p({ title: v })} max={100} /></F><F label="Mức"><select value={x.level} onChange={e => p({ level: e.target.value })}><option value="info">Thông tin</option><option value="warn">Quan trọng</option></select></F></div>
        <F label="Nội dung"><Txt v={x.body} on={v => p({ body: v })} max={200} /></F>
        <div className="cc-grid3"><F label="Bắt đầu hiển thị"><input type="datetime-local" className="cc-input" value={x.startAt ? x.startAt.slice(0, 16) : ""} onChange={e => p({ startAt: e.target.value ? new Date(e.target.value).toISOString() : "" })} /></F><F label="Kết thúc"><input type="datetime-local" className="cc-input" value={x.endAt ? x.endAt.slice(0, 16) : ""} onChange={e => p({ endAt: e.target.value ? new Date(e.target.value).toISOString() : "" })} /></F><F label="Link (tuỳ chọn)"><Txt v={x.link} on={v => p({ link: v })} max={120} ph="/bang-gia" /></F></div>
        <div className="cc-actions"><label className="cc-check"><input type="checkbox" checked={Boolean(x.ready)} onChange={e => p({ ready: e.target.checked })} /> Sẵn sàng hiển thị</label>{x.revoked ? <button type="button" className="ad-btn ghost sm" onClick={() => p({ revoked: false })}>Bỏ thu hồi</button> : <button type="button" className="ad-btn danger sm" onClick={() => p({ revoked: true })}>Thu hồi</button>}</div>
      </>); }} />
  </>);
  // terms / privacy
  return (<>
    <div className="cms-warn"><b>Nội dung pháp lý.</b> Chỉ Super Admin xuất bản, phải xác nhận đã kiểm tra và ghi lý do. Mỗi lần xuất bản lưu thành một phiên bản, khôi phục được.</div>
    <div className="cc-grid2"><F label="Tiêu đề"><Txt v={c.title} on={v => up({ title: v })} max={80} /></F><F label="Ngày hiệu lực"><input type="date" className="cc-input" value={c.effectiveDate || ""} onChange={e => up({ effectiveDate: e.target.value })} /></F></div>
    <F label="Nội dung" hint={RICH_HINT}><Area v={c.body} on={v => up({ body: v })} rows={18} /></F>
  </>);
}

/** Xem trước trang công khai thật trong khung desktop / mobile (đọc bản nháp qua localStorage, chỉ trên máy này). */
function Preview({ k, c }) {
  const [dev, setDev] = useState("desktop");
  const [n, setN] = useState(0);
  const ref = useRef(null);
  const routeFor = { faq: c.items?.some(x => x.cat === "pricing" && !x.deleted) ? "/tro-giup" : "/tro-giup", help: "/tro-giup", announcements: "/" };
  const route = routeFor[k] || pageOf(k)?.route || "/";
  useEffect(() => { try { localStorage.setItem(PREVIEW_KEY(k), JSON.stringify(c)); } catch { /* bỏ qua */ } const t = setTimeout(() => setN(x => x + 1), 400); return () => clearTimeout(t); }, [k, c]);
  useEffect(() => () => { try { localStorage.removeItem(PREVIEW_KEY(k)); } catch { /* bỏ qua */ } }, [k]);
  if (k === "seo") return <p className="cc-note">SEO hiển thị ở thẻ trình duyệt và khi chia sẻ link – xem ô mô phỏng kết quả tìm kiếm trong trình chỉnh sửa.</p>;
  const pages = k === "faq" ? [["/", "Trang chủ"], ["/bang-gia", "Bảng giá"], ["/tro-giup", "Trợ giúp"]] : null;
  return (
    <div className="cms-prev">
      <div className="v4-toggle"><button className={dev === "desktop" ? "on" : ""} onClick={() => setDev("desktop")}>🖥 Desktop</button><button className={dev === "mobile" ? "on" : ""} onClick={() => setDev("mobile")}>📱 Mobile</button><button onClick={() => setN(x => x + 1)}>↻ Tải lại</button></div>
      {pages && <small className="cc-sub">FAQ hiện ở: {pages.map(([r, t]) => t).join(" · ")} – khung dưới là Trung tâm trợ giúp.</small>}
      <div className={`cms-frame ${dev}`}><iframe key={`${n}-${dev}`} ref={ref} title="Xem trước" src={`${location.pathname}#${route}${route.includes("?") ? "&" : "?"}cmsPreview=1`} /></div>
      <small className="cc-sub">Xem trước dùng bản đang sửa trên máy này – người dùng chưa thấy cho tới khi bấm Xuất bản.</small>
    </div>
  );
}

export function CmsCenter({ area }) {
  const { backend, user, notify, adminRole, adminGrants } = useApp();
  const pages = CMS_PAGES.filter(p => p.area === area);
  const [sel, setSel] = useState(pages[0].key);
  const [drafts, setDrafts] = useState(null);
  const [pub, setPub] = useState(undefined);
  const [work, setWork] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState("edit");
  const [note, setNote] = useState("");
  const [checks, setChecks] = useState({});
  const [busy, setBusy] = useState(false);
  const superCount = useSuperCount();
  const canEdit = canEditCms(adminRole, adminGrants), canPub = canPublishCms(adminRole, adminGrants, sel);
  const page = pageOf(sel);
  const loadDrafts = () => backend.adminListCmsDrafts?.().then(setDrafts, e => { setDrafts({}); notify(e.message, "error"); });
  useEffect(() => { loadDrafts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPub(undefined); return backend.watchCms?.(sel, setPub); }, [backend, sel]);
  const d = drafts?.[sel];
  useEffect(() => { if (drafts && pub !== undefined && !dirty) setWork(mergeContent(sel, d?.content || pub?.content)); }, [drafts, pub, sel]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = k => { if (dirty && !window.confirm("Có thay đổi chưa lưu – bỏ thay đổi?")) return; setDirty(false); setWork(null); setSel(k); setTab("edit"); setNote(""); setChecks({}); };
  const set = c => { setWork(c); setDirty(true); };
  const issues = work ? validate(sel, work) : [];
  const status = d?.status || (pub ? "published" : null);
  const changed = pub ? diffKeys(pub.content, work) : Object.keys(work || {});
  const roleName = ROLES[adminRole]?.name;
  const save = async st => {
    if (st === "review" && issues.length) { notify("Còn lỗi cần sửa trước khi gửi duyệt", "error"); return; }
    setBusy(true);
    try { await backend.adminSaveCmsDraft(user, sel, work, { status: st, note: note.trim(), role: adminRole }); setDirty(false); notify(st === "review" ? "Đã gửi duyệt" : "Đã lưu bản nháp", "success"); await loadDrafts(); }
    catch (e) { notify(e.message, "error"); } finally { setBusy(false); }
  };
  const sensitive = Boolean(page?.sensitive);
  const selfOnly = d?.submittedBy === user.email && superCount > 1;
  const needChecks = sensitive ? ["content", ...(sel === "pricing" ? ["price"] : ["legal"])] : [];
  const publish = async () => {
    if (issues.length) { notify("Còn lỗi cần sửa trước khi xuất bản", "error"); return; }
    if (!note.trim()) { notify("Ghi lý do / nội dung thay đổi trước khi xuất bản", "error"); return; }
    if (sensitive && status !== "review") { notify("Nội dung pháp lý / giá phải Gửi duyệt trước, rồi mới xuất bản", "error"); return; }
    if (sensitive && selfOnly) { notify("Người gửi duyệt không tự xuất bản – nhờ Super Admin khác duyệt", "error"); return; }
    if (needChecks.some(c => !checks[c])) { notify("Đánh dấu đủ các mục kiểm tra bổ sung", "error"); return; }
    if (!window.confirm(`Xuất bản "${page.name}"? Mọi người thấy ngay.`)) return;
    setBusy(true);
    try {
      const version = nextVersion(d?.versions);
      const versions = pushVersion(d?.versions, { v: version, content: work, publishedAt: new Date().toISOString(), publishedBy: user.email, note: note.trim(), self: sensitive && d?.submittedBy === user.email });
      await backend.adminPublishCms(user, sel, work, { note: `${note.trim()}${sensitive && d?.submittedBy === user.email ? " (tự phê duyệt – hệ thống chỉ có 1 Super Admin)" : ""}`, versions, version, role: adminRole, changes: changed.map(x => ({ path: x, from: "", to: "đã sửa" })) });
      setDirty(false); setNote(""); setChecks({}); notify(`Đã xuất bản phiên bản ${version}`, "success"); await loadDrafts();
    } catch (e) { notify(e.message, "error"); } finally { setBusy(false); }
  };
  const restore = v => { if (!window.confirm(`Đưa nội dung phiên bản ${v.v} vào trình chỉnh sửa? Sau đó Lưu nháp / Xuất bản để áp dụng.`)) return; set(mergeContent(sel, v.content)); setNote(`Khôi phục phiên bản ${v.v}`); setTab("edit"); };
  const [title, desc] = AREA_TITLE[area];
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>{title}</h1><p>{desc} Thay đổi chỉ tới người dùng khi bấm Xuất bản – không cần sửa mã nguồn.</p></div></div>
      {!canEdit && <div className="ad-note">Vai trò {roleName} chỉ xem. Chỉnh nội dung cần Super Admin, hoặc Operations / Support được cấp quyền “Chỉnh nội dung CMS”.</div>}
      <div className="cms-wrap">
        <aside className="cms-pages">
          {pages.map(p => { const st = drafts?.[p.key]?.status; return <button key={p.key} className={sel === p.key ? "on" : ""} onClick={() => pick(p.key)}><b>{p.name}{p.sensitive && <u title="Nội dung pháp lý / giá">!</u>}</b><small>{p.desc}</small><span className={`cc-sev ${STATUS_CLS[st] || "info"}`}>{st ? CMS_STATUS[st] : "Mặc định (chưa sửa)"}</span></button>; })}
        </aside>
        <section className="cc-card cms-main">
          <div className="cms-head">
            <div><h3>{page.name}</h3><small className="cc-sub">{status ? `${CMS_STATUS[status]}${d?.updatedAt ? ` · cập nhật ${formatDateTime(d.updatedAt)} bởi ${d.updatedBy}` : ""}` : "Đang dùng nội dung mặc định"}{pub ? ` · bản công khai: phiên bản ${pub.version} (${formatDateTime(pub.publishedAt)})` : " · chưa xuất bản lần nào"}{dirty ? " · có thay đổi chưa lưu" : ""}</small></div>
            <div className="v4-toggle">{[["edit", "Chỉnh sửa"], ["preview", "Xem trước"], ["history", `Lịch sử (${d?.versions?.length || 0})`]].map(([k2, t]) => <button key={k2} className={tab === k2 ? "on" : ""} onClick={() => setTab(k2)}>{t}</button>)}</div>
          </div>
          <ol className="cms-flow">{["draft", "review", "published"].map(s => <li key={s} className={status === s ? "on" : ""}>{CMS_STATUS[s]}</li>)}</ol>
          {!work ? <span className="ad-skel wide" /> : tab === "edit" ? <fieldset disabled={!canEdit} className="cms-fs"><Editor k={sel} c={work} set={set} /></fieldset> : tab === "preview" ? <Preview k={sel} c={work} /> : (
            <div className="ad-table-w"><table className="ad-table"><thead><tr><th>Phiên bản</th><th>Xuất bản lúc</th><th>Người xuất bản</th><th>Ghi chú</th><th /></tr></thead>
              <tbody>{(d?.versions || []).map(v => <tr key={v.v}><td><b>v{v.v}</b>{pub?.version === v.v && <small className="cc-sub">đang công khai</small>}</td><td>{formatDateTime(v.publishedAt)}</td><td>{v.publishedBy}</td><td>{v.note}</td><td>{canEdit && <button className="ad-btn ghost sm" onClick={() => restore(v)}>Khôi phục bản này</button>}</td></tr>)}
                {!(d?.versions || []).length && <tr><td colSpan={5} className="ad-empty">Chưa xuất bản lần nào – website đang dùng nội dung mặc định.</td></tr>}</tbody></table></div>
          )}
          {work && <div className="cms-check"><b>Kiểm tra</b>{issues.length ? <ul>{issues.map(x => <li key={x}>{x}</li>)}</ul> : <span className="cc-ok">Hợp lệ – không có lỗi.</span>}{changed.length > 0 && pub && <small className="cc-sub">Khác bản công khai ở: {changed.join(", ")}</small>}</div>}
          {canEdit && work && (
            <div className="cms-actions">
              <input className="cc-input" value={note} maxLength={300} onChange={e => setNote(e.target.value)} placeholder="Lý do / nội dung thay đổi (bắt buộc khi xuất bản)" />
              {sensitive && canPub && <div className="cms-extra"><b>Kiểm tra bổ sung (nội dung {sel === "pricing" ? "giá" : "pháp lý"}):</b>
                <label className="cc-check"><input type="checkbox" checked={Boolean(checks.content)} onChange={e => setChecks({ ...checks, content: e.target.checked })} /> Đã đọc lại toàn bộ nội dung và xem trước trên desktop / mobile</label>
                {sel === "pricing" ? <label className="cc-check"><input type="checkbox" checked={Boolean(checks.price)} onChange={e => setChecks({ ...checks, price: e.target.checked })} /> Hiểu rằng sửa giá hiển thị KHÔNG đổi giá thu tiền / quyền gói – nếu cần đổi giá thu tiền phải đồng bộ hệ thống thanh toán riêng</label>
                  : <label className="cc-check"><input type="checkbox" checked={Boolean(checks.legal)} onChange={e => setChecks({ ...checks, legal: e.target.checked })} /> Ngày hiệu lực đúng và nội dung khớp với cách ONTA đang xử lý dữ liệu</label>}
                {selfOnly && <p className="cc-err">Bạn là người gửi duyệt – cần Super Admin khác xuất bản.</p>}
                {d?.submittedBy === user.email && superCount <= 1 && <p className="cc-note">Hệ thống chỉ có 1 Super Admin: bạn tự phê duyệt, Audit Log ghi rõ “tự phê duyệt”.</p>}
              </div>}
              <div className="cc-actions">
                <button className="ad-btn ghost" disabled={busy || !dirty} onClick={() => save("draft")}>Lưu bản nháp</button>
                <button className="ad-btn ghost" disabled={busy || issues.length > 0} onClick={() => save("review")}>Gửi duyệt</button>
                {canPub ? <button className="ad-btn primary" disabled={busy} onClick={publish}>Xuất bản</button> : <span className="cc-note">{sensitive ? "Nội dung pháp lý / giá chỉ Super Admin xuất bản." : "Vai trò của bạn gửi duyệt, người có quyền xuất bản sẽ duyệt."}</span>}
                <button className="ad-btn ghost" disabled={busy} onClick={() => { if (window.confirm("Nạp lại nội dung mặc định vào trình chỉnh sửa?")) set(structuredClone(DEFAULTS[sel])); }}>Nạp nội dung mặc định</button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// ===================== 03.4 Media Library =====================
async function fileToDataUrl(file) {
  const read = f => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(f); });
  if (file.type === "image/svg+xml" || file.type === "image/gif") return read(file);
  const img = await createImageBitmap(file);
  let max = 1600, q = 0.85, out = "";
  for (let i = 0; i < 6; i++) {
    const sc = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement("canvas"); cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    out = cv.toDataURL("image/webp", q);
    if (out.length * 0.75 <= MEDIA_MAX) break;
    max = Math.round(max * 0.8); q = Math.max(0.6, q - 0.08);
  }
  return out;
}
export function MediaLibrary() {
  const { backend, user, notify, adminRole, adminGrants } = useApp();
  const [list, setList] = useState(null);
  const [showDel, setShowDel] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const canEdit = canEditCms(adminRole, adminGrants);
  const load = () => backend.listMedia?.().then(setList, e => { setList([]); notify(e.message, "error"); });
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const saveItem = async (id, item, action) => { setBusy(true); try { await backend.adminSaveMedia(user, id, item, action); await load(); notify("Đã lưu", "success"); } catch (e) { notify(e.message, "error"); } finally { setBusy(false); } };
  const upload = async (file, id) => {
    if (!file) return;
    if (!MEDIA_TYPES.includes(file.type)) { notify("Chỉ nhận ảnh PNG, JPG, WEBP, GIF, SVG", "error"); return; }
    try { const data = await fileToDataUrl(file); if (data.length * 0.75 > MEDIA_MAX) { notify("Ảnh quá lớn (tối đa ~700 KB sau khi nén)", "error"); return; } await saveItem(id, { name: file.name.slice(0, 120), url: data, type: file.type, size: Math.round(data.length * 0.75), deleted: false, ...(id ? { replacedAt: new Date().toISOString() } : { alt: "" }) }, id ? "media_replace" : "media_upload"); }
    catch { notify("Không đọc được ảnh", "error"); }
  };
  const shown = useMemo(() => (list || []).filter(m => showDel || !m.deleted), [list, showDel]);
  const kb = n => (n ? `${Math.round(n / 1024)} KB` : "—");
  return (
    <div className="v4">
      <div className="cc-h"><div><h1>Media Library</h1><p>Ảnh và tài nguyên công khai của website (logo, ảnh trang chủ, ảnh chia sẻ). Không chứa tệp riêng của nhóm.</p></div></div>
      {canEdit ? (
        <section className="cc-card cms-up">
          <label className="ad-btn primary">⬆ Tải ảnh lên<input type="file" accept={MEDIA_TYPES.join(",")} hidden disabled={busy} onChange={e => { upload(e.target.files?.[0]); e.target.value = ""; }} /></label>
          <span>hoặc thêm bằng link</span><input className="cc-input sm" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…/anh.png" />
          <button className="ad-btn ghost" disabled={busy || !/^https:\/\//.test(url)} onClick={() => { saveItem(null, { name: url.split("/").pop().slice(0, 120), url, type: "link", size: 0, alt: "", deleted: false }, "media_upload"); setUrl(""); }}>Thêm link</button>
          <small className="cc-sub">Ảnh tự nén (WEBP, tối đa 1600px, ~700 KB). Mỗi thao tác ghi Audit Log.</small>
        </section>
      ) : <div className="ad-note">Vai trò của bạn chỉ xem Media Library.</div>}
      <label className="cc-check"><input type="checkbox" checked={showDel} onChange={e => setShowDel(e.target.checked)} /> Hiện ảnh đã xoá mềm ({(list || []).filter(m => m.deleted).length})</label>
      <div className="cms-media">
        {shown.map(m => (
          <div key={m.id} className={`cms-media-c ${m.deleted ? "del" : ""}`}>
            <img src={m.url} alt={m.alt || m.name} />
            <input className="cc-input sm" defaultValue={m.name} disabled={!canEdit} onBlur={e => { if (e.target.value !== m.name) saveItem(m.id, { name: e.target.value.slice(0, 120) }, "media_edit"); }} aria-label="Tên ảnh" />
            <input className="cc-input sm" defaultValue={m.alt || ""} disabled={!canEdit} placeholder="Mô tả ảnh (alt)" onBlur={e => { if (e.target.value !== (m.alt || "")) saveItem(m.id, { alt: e.target.value.slice(0, 160) }, "media_edit"); }} />
            <small className="cc-sub">{kb(m.size)} · {formatDateTime(m.createdAt)} · {m.createdBy}{m.replacedAt ? ` · thay ${formatDateTime(m.replacedAt)}` : ""}</small>
            <div className="cc-actions">
              <button className="ad-btn ghost sm" onClick={() => { navigator.clipboard?.writeText(m.url.startsWith("data:") ? m.id : m.url); notify(m.url.startsWith("data:") ? "Ảnh lưu trong ONTA – chọn bằng nút “Chọn từ Media Library” trong trình chỉnh sửa" : "Đã chép link", "success"); }}>Dùng ảnh</button>
              {canEdit && !m.deleted && m.type !== "link" && <label className="ad-btn ghost sm">Thay ảnh<input type="file" hidden accept={MEDIA_TYPES.join(",")} onChange={e => { upload(e.target.files?.[0], m.id); e.target.value = ""; }} /></label>}
              {canEdit && (m.deleted ? <button className="ad-btn ghost sm" onClick={() => saveItem(m.id, { deleted: false }, "media_restore")}>Khôi phục</button> : <button className="ad-btn danger sm" onClick={() => { if (window.confirm("Xoá mềm ảnh này? Trang đang dùng ảnh sẽ vẫn hiện tới khi bạn đổi ảnh khác.")) saveItem(m.id, { deleted: true }, "media_delete"); }}>Xoá</button>)}
            </div>
          </div>
        ))}
        {list && !shown.length && <p className="cc-nodata">Chưa có ảnh nào. Tải ảnh lên để dùng cho trang chủ, logo, ảnh chia sẻ.</p>}
        {!list && <span className="ad-skel wide" />}
      </div>
    </div>
  );
}
