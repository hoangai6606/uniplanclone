// Trang thông tin công khai. Chính sách bảo mật, Điều khoản, Giới thiệu, Trung tâm trợ giúp đọc nội dung đã xuất bản trong
// Admin → Nội dung website (CMS); chưa xuất bản thì dùng nội dung mặc định ở src/lib/cms.js (đúng những gì ONTA đang làm).
import { useState } from "react";
import { navigate } from "../lib/router.js";
import { Logo } from "../components/Brand.jsx";
import { CmsText, Bold } from "../components/CmsText.jsx";
import { useCms, useSiteConfig } from "../lib/useSite.js";
import { faqFor, helpArticles } from "../lib/cms.js";
import { formatDate } from "../lib/date.js";
import "./info.css";

const go = to => e => { e?.preventDefault?.(); navigate(to); };

function Shell({ title, sub, children }) {
  const { brand } = useSiteConfig();
  return (
    <div className="ip">
      <header className="ip-top"><a href="#/" onClick={go("/")}>{brand.logoUrl ? <img src={brand.logoUrl} alt={brand.name} style={{ height: 28 }} /> : <Logo height={28} />}</a><nav><a href="#/gioi-thieu" onClick={go("/gioi-thieu")}>Giới thiệu</a><a href="#/tro-giup" onClick={go("/tro-giup")}>Trợ giúp</a><a href="#/bang-gia" onClick={go("/bang-gia")}>Bảng giá</a><a href="#/chinh-sach-bao-mat" onClick={go("/chinh-sach-bao-mat")}>Bảo mật</a></nav><button className="ip-btn" onClick={go("/auth/education?tab=signup")}>Bắt đầu miễn phí</button></header>
      <main className="ip-main"><h1>{title}</h1>{sub && <p className="ip-sub">{sub}</p>}{children}</main>
      <footer className="ip-foot">{brand.footer}{brand.supportEmail ? <> · <a href={`mailto:${brand.supportEmail}`}>{brand.supportEmail}</a></> : null}{brand.hotline ? ` · ${brand.hotline}` : ""} · <a href="#/dieu-khoan" onClick={go("/dieu-khoan")}>Điều khoản</a></footer>
    </div>
  );
}

function LegalPage({ cmsKey, intro }) {
  const c = useCms(cmsKey);
  return (
    <Shell title={c.title} sub={`Có hiệu lực từ ${formatDate(c.effectiveDate)}.${intro ? ` ${intro}` : ""}`}>
      <CmsText text={c.body} />
    </Shell>
  );
}
export const PrivacyPage = () => <LegalPage cmsKey="privacy" intro="Trang này nói rõ ONTA lưu gì, để làm gì và không làm gì với dữ liệu của bạn." />;
export const TermsPage = () => <LegalPage cmsKey="terms" />;

export function AboutPage() {
  const c = useCms("about");
  return <Shell title={c.title} sub={c.intro}>{c.image && <img className="ip-img" src={c.image} alt="" />}<CmsText text={c.body} /></Shell>;
}

export function HelpPage() {
  const help = useCms("help");
  const faq = faqFor(useCms("faq"), "help");
  const allFaq = faqFor(useCms("faq"));
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("");
  const k = q.trim().toLowerCase();
  const arts = helpArticles(help).filter(a => (!cat || a.cat === cat) && (!k || `${a.title} ${a.body}`.toLowerCase().includes(k)));
  const faqs = (faq.length ? faq : allFaq).filter(x => !k || `${x.q} ${x.a}`.toLowerCase().includes(k));
  return (
    <Shell title="Trung tâm trợ giúp" sub="Hướng dẫn sử dụng ONTA và câu hỏi thường gặp.">
      <input className="ip-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm hướng dẫn, câu hỏi…" aria-label="Tìm trong trợ giúp" />
      <div className="ip-cats"><button className={!cat ? "on" : ""} onClick={() => setCat("")}>Tất cả</button>{(help.cats || []).map(c => <button key={c.id} className={cat === c.id ? "on" : ""} onClick={() => setCat(c.id)}>{c.name}</button>)}</div>
      {arts.map(a => <section key={a.id} className="ip-art"><button className="ip-art-h" onClick={() => setOpen(open === a.id ? "" : a.id)} aria-expanded={open === a.id}><b>{a.title}</b><small>{(help.cats || []).find(c => c.id === a.cat)?.name}</small></button>{open === a.id && <CmsText text={a.body} />}</section>)}
      {!arts.length && <p className="ip-sub">Không có bài hướng dẫn phù hợp.</p>}
      <h2>Câu hỏi thường gặp</h2>
      {faqs.map(x => <details key={x.id} className="ip-faq"><summary>{x.q}</summary><p><Bold text={x.a} /></p></details>)}
      {!faqs.length && <p className="ip-sub">Chưa có câu hỏi phù hợp.</p>}
    </Shell>
  );
}

export function GuidePage() {
  return (
    <Shell title="Thử ONTA trong 1 phút đọc, 20 phút làm" sub="Dành cho nhóm 3–4 người được mời trải nghiệm. Làm lần lượt, gặp chỗ khó hiểu thì báo ngay – đó chính là điều ONTA cần.">
      <ol className="ip-steps">
        <li><b>Một người tạo nhóm</b><span>Đăng ký → chọn Education → Nhóm của tôi → Tạo nhóm. Người tạo là nhóm trưởng. Gửi <b>mã mời 6 ký tự</b> cho cả nhóm. Ai nhập mã sẽ hiện ở tab <b>Thành viên</b> → bấm <b>Đồng ý</b> nếu đúng người.</span></li>
        <li><b>Các bạn còn lại tham gia</b><span>Đăng ký bằng email của mình → Nhóm của tôi → <b>Nhập mã nhóm</b> → chờ nhóm trưởng đồng ý.</span></li>
        <li><b>Nhóm trưởng tạo Tài liệu chung</b><span>Trong nhóm bấm <b>Tài liệu chung</b> → nhập một đề tài thật → chia mỗi người một phần.</span></li>
        <li><b>Mỗi người viết phần của mình</b><span>Hôm nay → <b>Mở phần bài của tôi</b> → viết vài đoạn (tự lưu) → <b>Gửi duyệt phần này</b>.</span></li>
        <li><b>Nhóm trưởng duyệt</b><span>Duyệt một phần, <b>yêu cầu sửa</b> một phần kèm nhận xét.</span></li>
        <li><b>Thử cứu tiến độ</b><span>Một thành viên mở việc của mình → <b>Gặp khó khăn</b> → chọn lý do. Nhóm trưởng vào tab <b>Cứu tiến độ</b> → <b>Bàn giao công việc</b> cho người khác; người nhận tick xác nhận rồi bấm <b>Tiếp nhận</b>.</span></li>
      </ol>
      <section className="ip-ask"><h2>Sau khi thử, gửi lại 3 câu trả lời</h2><ol><li>Chỗ nào khó hiểu nhất?</li><li>Tính năng nào thấy có ích nhất?</li><li>Có muốn dùng cho một bài nhóm thật không – vì sao?</li></ol><p>Gửi ngay trong ONTA: nút <b>?</b> ở góc trên → <b>Góp ý / báo lỗi</b>. Gặp lỗi thì chụp màn hình gửi kèm.</p></section>
      <p className="ip-note">Gói Plus / Pro: không cần trả tiền khi thử – nhờ người quản trị bật gói cho nhóm. Trợ lý ONTA hiện chạy bằng quy tắc trên dữ liệu nhóm, chưa phải AI. Xem <a href="#/chinh-sach-bao-mat" onClick={go("/chinh-sach-bao-mat")}>ONTA lưu những gì</a>.</p>
      <button className="ip-btn big" onClick={go("/auth/education?tab=signup")}>Bắt đầu – tạo tài khoản →</button>
    </Shell>
  );
}
