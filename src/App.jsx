import { useApp } from "./context/AppContext.jsx";
import { useRoute, match } from "./lib/router.js";
import Layout from "./components/Layout.jsx";
import ModalHost from "./components/Modals.jsx";
import { Mark } from "./components/Brand.jsx";
import Login from "./pages/Login.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import MyTasks from "./pages/MyTasks.jsx";
import Projects from "./pages/Projects.jsx";
import ProjectDetail from "./pages/ProjectDetail.jsx";
import CalendarPage from "./pages/CalendarPage.jsx";
import RescuePage from "./pages/RescuePage.jsx";
import TeacherPage from "./pages/TeacherPage.jsx";
import DocsPage from "./pages/DocsPage.jsx";

function Toast() {
  const { toast } = useApp();
  if (!toast) return null;
  return <div key={toast.key} className={`toast show toast-${toast.type}`} role="status">{toast.message}</div>;
}

function Splash({ text = "Đang tải ONTA..." }) {
  return (
    <div className="splash">
      <Mark size={60} className="splash-mark" />
      <p>{text}</p>
    </div>
  );
}

function resolve(path, user) {
  if (path === "/") return { title: `Chào ${user.name.trim()}, hôm nay bạn cần làm gì?`, subtitle: "Theo dõi việc cá nhân, việc nhóm và những gì cần xử lý ở một nơi.", el: <Dashboard /> };
  if (path === "/tasks") return { title: "Việc của tôi", subtitle: "Việc được giao từ các nhóm và deadline cá nhân.", el: <MyTasks /> };
  if (path === "/projects") return { title: "Nhóm của tôi", subtitle: "Tạo nhóm, mời thành viên và theo dõi tiến độ.", el: <Projects /> };
  if (path === "/docs") return { title: "Tủ tài liệu", subtitle: "Đề bài từ giảng viên, tài liệu nhóm và mọi tệp – tìm trong 1 giây.", el: <DocsPage /> };
  if (path === "/calendar") return { title: "Lịch", subtitle: "Mọi hạn chót và mốc bàn giao trong một lịch.", el: <CalendarPage /> };
  if (path === "/rescue") return { title: "Cứu tiến độ", subtitle: "Về đích ngày nào, kẹt ở đâu, và đường nhanh hơn để kịp deadline.", el: <RescuePage /> };
  if (path === "/teacher") return { title: "Teacher View", subtitle: "Tổng quan tiến độ và bài nộp của các nhóm.", el: <TeacherPage /> };
  const m = match("/projects/:id", path);
  if (m) return { title: "Chi tiết nhóm", subtitle: "Công việc, tài liệu, bàn giao và cảnh báo của nhóm.", el: <ProjectDetail id={m.id} /> };
  return { title: "Không tìm thấy trang", subtitle: "", el: <Dashboard /> };
}

export default function App() {
  const { backend, backendError, user } = useApp();
  const { path } = useRoute();

  if (backendError) return <Splash text={`Không khởi động được: ${backendError.message}`} />;
  if (!backend || user === undefined) return <Splash />;

  if (!user) {
    return (
      <>
        <Login />
        <Toast />
      </>
    );
  }

  const page = resolve(path, user);
  return (
    <>
      <Layout title={page.title} subtitle={page.subtitle}>{page.el}</Layout>
      <ModalHost />
      <Toast />
    </>
  );
}
