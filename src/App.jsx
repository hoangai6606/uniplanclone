import { useApp } from "./context/AppContext.jsx";
import { useRoute, match } from "./lib/router.js";
import Layout from "./components/Layout.jsx";
import ModalHost from "./components/Modals.jsx";
import { Mark } from "./components/Brand.jsx";
import { useEffect, useState } from "react";
import WorkApp from "./spaces/WorkApp.jsx";
import FamilyApp from "./spaces/FamilyApp.jsx";
import { Welcome, SpaceIntro, AuthPage, PricingPage, DemoGuide } from "./pages/Public.jsx";
import CheckoutPage from "./pages/CheckoutPage.jsx";
import { PrivacyPage, GuidePage } from "./pages/InfoPages.jsx";
import PublicForm from "./pages/PublicForm.jsx";
import { track as jt } from "./lib/tracker.js";
import { isSpace, getSpace, setSpace } from "./lib/spaces.js";
import { navigate } from "./lib/router.js";
import Dashboard from "./pages/Dashboard.jsx";
import MyTasks from "./pages/MyTasks.jsx";
import Projects from "./pages/Projects.jsx";
import ProjectDetail from "./pages/ProjectDetail.jsx";
import CalendarPage from "./pages/CalendarPage.jsx";
import RescuePage from "./pages/RescuePage.jsx";
import TeacherPage from "./pages/TeacherPage.jsx";
import DocsPage from "./pages/DocsPage.jsx";
import StudyPage from "./pages/StudyPage.jsx";
import GroupWork from "./pages/GroupWork.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import AccountPage from "./pages/AccountPage.jsx";

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}

// Thông báo bảo trì do Admin bật (Cài đặt & vận hành) – hiện ở mọi trang
function MaintenanceBanner() {
  const { backend } = useApp();
  const [cfg, setCfg] = useState(null);
  const [hide, setHide] = useState(false);
  useEffect(() => backend?.watchAppConfig?.(setCfg), [backend]);
  if (!cfg?.maintenance?.on || hide) return null;
  return <div className="mt-banner" role="status">🛠 {cfg.maintenance.message || "ONTA đang bảo trì, một số thao tác có thể chưa lưu được."}<button aria-label="Ẩn thông báo" onClick={() => setHide(true)}>×</button></div>;
}

function Toast() {
  const { toast, saveState } = useApp();
  const online = useOnline();
  const status = !online ? "Mất kết nối. Thay đổi mới chưa được lưu, nội dung đang nhập vẫn được giữ." : saveState === "slow" ? "Mạng chậm, đang chờ lưu…" : saveState === "saving" ? "Đang lưu…" : "";
  return (
    <>
      <MaintenanceBanner />
      {status && <div className={`save-status ${!online ? "off" : saveState}`} role="status">{status}</div>}
      {toast && (
        <div key={toast.key} className={`toast show toast-${toast.type}`} role="status">
          {toast.message}
          {toast.retry && <button className="toast-retry" onClick={toast.retry}>Thử lại</button>}
        </div>
      )}
    </>
  );
}

function Splash({ text = "Đang tải ONTA..." }) {
  return (
    <div className="splash">
      <Mark size={60} className="splash-mark" />
      <p>{text}</p>
    </div>
  );
}

// Chuyển hướng an toàn (dùng trong lúc render)
function Redirect({ to, onGo }) {
  useEffect(() => { onGo?.(); navigate(to, { replace: true }); }, [to]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Splash />;
}

function resolve(path, user) {
  if (path === "/" || path === "/app/education") return { bare: true, el: <Dashboard /> };
  if (path === "/tasks") return { bare: true, el: <MyTasks /> };
  if (path === "/projects") return { title: "Nhóm của tôi", subtitle: "Tạo nhóm, mời thành viên và theo dõi tiến độ.", el: <Projects /> };
  if (path === "/docs") return { title: "Tài liệu", subtitle: "Nguồn, tệp và kết quả bài nhóm – đề bài từ giảng viên, tài liệu nhóm, bài đã nộp.", el: <DocsPage /> };
  if (path === "/study") return { bare: true, el: <StudyPage /> };
  if (path === "/calendar") return { title: "Lịch & Deadline", subtitle: "Các hạn quan trọng, mốc bàn giao và lịch học/thi trong một lịch.", el: <CalendarPage /> };
  if (path === "/rescue") return { title: "Cứu tiến độ", subtitle: "Về đích ngày nào, kẹt ở đâu, và đường nhanh hơn để kịp deadline.", el: <RescuePage /> };
  if (path === "/teacher") return { title: "Teacher View", subtitle: "Tổng quan tiến độ và bài nộp của các nhóm.", el: <TeacherPage /> };
  const m = match("/projects/:id", path);
  if (m) return { bare: true, el: <ProjectDetail id={m.id} /> };
  const w = match("/bai-nhom/:id", path);
  if (w) return { bare: true, el: <GroupWork id={w.id} /> };
  return { title: "Không tìm thấy trang", subtitle: "", el: <Dashboard /> };
}

export default function App() {
  const { backend, backendError, user } = useApp();
  const { path, query } = useRoute();
  // Admin Control Center: ghi lượt mở trang (đã bỏ mã định danh) và lần vào trang chính đầu tiên của phiên
  useEffect(() => { if (backend) jt("page", { path }); }, [path, backend]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!(user && (path === "/" || path.startsWith("/app/") || path === "/dashboard"))) return undefined; const t = setTimeout(() => jt("dashboard", { onceKey: "session" }), 1200); return () => clearTimeout(t); }, [user, path]);

  if (backendError) return <Splash text={`Không khởi động được: ${backendError.message}`} />;
  if (!backend || user === undefined) return <Splash />;

  // Biểu mẫu yêu cầu công khai (Work Plus): ai có link cũng gửi được, đăng nhập hay chưa
  const formId = match("/f/:id", path)?.id;
  if (formId) return (<><PublicForm id={formId} /><Toast /></>);

  if (!user) {
    // Trang công khai: P01 trang chủ, P02 giới thiệu, A01 đăng nhập
    const authSpace = match("/auth/:space", path)?.space;
    let el;
    if (path === "/" || path === "/welcome") el = <Welcome />;
    else if (path === "/bang-gia") el = <PricingPage />;
    else if (path === "/demo") el = <DemoGuide />;
    else if (path === "/chinh-sach-bao-mat") el = <PrivacyPage />;
    else if (path === "/huong-dan") el = <GuidePage />;
    else if (path === "/education" || path === "/work" || path === "/family") el = <SpaceIntro key={path} space={path.slice(1)} />;
    else if (authSpace && isSpace(authSpace)) el = <AuthPage key={authSpace} space={authSpace} />;
    else {
      // Đường dẫn trong app (VD #/projects/abc): đăng nhập rồi quay lại đúng trang đó
      const sp = path.startsWith("/app/") && isSpace(path.slice(5)) ? path.slice(5) : getSpace();
      el = <Redirect to={`/auth/${sp}?tab=signin&next=${encodeURIComponent(window.location.hash.slice(1))}`} />;
    }
    return (
      <>
        {el}
        <Toast />
      </>
    );
  }

  // Đã đăng nhập: trang công khai / đăng nhập → vào đúng không gian hoặc trang đang xem dở
  const authSpace = match("/auth/:space", path)?.space;
  if (authSpace || path === "/welcome" || ["/education", "/work", "/family"].includes(path)) {
    const sp = isSpace(authSpace) ? authSpace : isSpace(path.slice(1)) ? path.slice(1) : getSpace();
    setSpace(sp);
    const next = query.next && query.next.startsWith("/") && !query.next.startsWith("/auth") ? query.next : `/app/${sp}`;
    return <Redirect to={next} onGo={() => backend.savePreferences?.(user.id, { defaultSpace: sp })} />;
  }

  // Work và Family có khung giao diện riêng, không dùng khung Education
  if (path === "/app/work") return (<><WorkApp /><Toast /></>);
  if (path === "/app/family") return (<><FamilyApp /><Toast /></>);
  if (path === "/admin") return (<><AdminPage /><Toast /></>);
  if (path === "/bang-gia") return (<><PricingPage /><Toast /></>);
  if (path === "/demo") return (<><DemoGuide /><Toast /></>);
  if (path === "/chinh-sach-bao-mat") return (<><PrivacyPage /><Toast /></>);
  if (path === "/huong-dan") return (<><GuidePage /><Toast /></>);
  if (path === "/account") return (<><AccountPage /><Toast /></>);
  if (path === "/thanh-toan") return (<><CheckoutPage query={query} /><Toast /></>);

  const page = resolve(path, user);
  return (
    <>
      <Layout title={page.title} subtitle={page.subtitle} bare={page.bare}>{page.el}</Layout>
      <ModalHost />
      <Toast />
    </>
  );
}
