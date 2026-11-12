import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { Avatar } from "./ui.jsx";
import { buildICS } from "../lib/ics.js";
import { downloadFile } from "../lib/utils.js";
import { dueLabel, todayStr, daysUntil } from "../lib/date.js";
import { isDone, roleOf, memberName } from "../lib/task.js";
import { useSeen } from "../lib/seen.js";
import { SpaceSwitcher, useShowAdmin } from "../spaces/shared.jsx";
import { nudgesFor } from "../lib/nudges.js";
import { NudgeInbox } from "./Rescue.jsx";
import { Glyph } from "./Glyph.jsx";

// Biểu tượng nét mảnh dùng chung cho menu dọc và thanh dưới điện thoại
const ICONS = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  task: "M9 11l2 2 4-4M6 4h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V6a2 2 0 012-2z",
  group: "M16 19v-1a4 4 0 00-4-4H7a4 4 0 00-4 4v1M9.5 10a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM21 19v-1a4 4 0 00-3-3.8M16 3.2a3.5 3.5 0 010 6.6",
  calendar: "M7 3v4M17 3v4M4 9h16M6 5h12a2 2 0 012 2v12a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2z",
  study: "M2 9l10-5 10 5-10 5-10-5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5",
  work: "M5 4h10l4 4v12H5zM14 4v5h5M8.500 13h7M8.500 17h4",
  teacher: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21v-1a6 6 0 016-6h4a6 6 0 016 6v1",
  docs: "M3 7h6l2 2h10v10a1 1 0 01-1 1H4a1 1 0 01-1-1V7zM3 7V5a1 1 0 011-1h5l2 2",
  tools: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"
};
const Icon = ({ name }) => <svg className="e-ico" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;

// Cấu trúc Education: Hôm nay → Việc của tôi → Nhóm của tôi → Lịch & Deadline → Tài liệu → Tiện ích học tập.
// Bàn làm bài (Plus) mở từ trong nhiệm vụ; Work và Family chỉ nằm trong bộ chọn không gian.
const NAV = [
  { path: "/", icon: "home", label: "Hôm nay", hint: "Việc cần chú ý và hành động tiếp theo" },
  { path: "/tasks", icon: "task", label: "Việc của tôi", hint: "Nhận việc, thực hiện, bàn giao và sửa" },
  { path: "/projects", icon: "group", label: "Nhóm của tôi", hint: "Thành viên, công việc nhóm, tiến độ và Rescue" },
  { path: "/calendar", icon: "calendar", label: "Lịch & Deadline", hint: "Các hạn quan trọng và lịch học/thi" },
  { path: "/docs", icon: "docs", label: "Tài liệu", hint: "Nguồn, tệp và kết quả bài nhóm" },
  { path: "/study", icon: "tools", label: "Tiện ích học tập", hint: "Pomodoro, GPA, đếm ngược kỳ thi và công cụ phụ" },
  { path: "/teacher", icon: "teacher", label: "Giảng viên", key: "teacher" }
];

// Điện thoại: 4 mục chính ở thanh dưới đáy, các mục còn lại trong “Thêm”
const BOTTOM_MAIN = ["/", "/tasks", "/projects", "/calendar"];
function BottomNav({ items, active }) {
  const [more, setMore] = useState(false);
  const main = items.filter(n => BOTTOM_MAIN.includes(n.path)).slice(0, 4);
  const rest = items.filter(n => !main.includes(n));
  const go = n => { setMore(false); n.go(); };
  const SHORT = { "/": "Hôm nay", "/tasks": "Việc", "/projects": "Nhóm", "/calendar": "Lịch", "/docs": "Tài liệu", "/study": "Tiện ích", "/teacher": "Giảng viên" };
  return createPortal(
    <>
      {more && <div className="e-bmore-bg" onClick={() => setMore(false)}><div className="e-bmore" onClick={e => e.stopPropagation()}>{rest.map(n => <button key={n.path} className={active(n.path) ? "on" : ""} onClick={() => go(n)}><Icon name={n.icon} />{n.label}</button>)}</div></div>}
      <nav className="e-bnav" aria-label="Điều hướng chính">
        {main.map(n => <button key={n.path} className={active(n.path) ? "on" : ""} onClick={() => go(n)}><Icon name={n.icon} />{SHORT[n.path] || n.label}</button>)}
        <button className={more || rest.some(n => active(n.path)) ? "on" : ""} onClick={() => setMore(m => !m)}><span>☰</span>Thêm</button>
      </nav>
    </>,
    document.body
  );
}

function useNotifications() {
  const { user, projects, tasksByProject, analysis, forecasts, myTasks, announcements } = useApp();
  const seenDocs = useSeen(user?.id);
  return useMemo(() => {
    if (!user) return [];
    const items = [];
    // Nhiều lời nhắc trong một nhóm gom thành một dòng
    const byProject = {};
    nudgesFor(user.id, projects, tasksByProject).forEach(x => { (byProject[x.project.id] ||= []).push(x); });
    Object.values(byProject).forEach(list => {
      const x = list[0];
      items.push(list.length > 1
        ? { id: `nd:${x.project.id}`, level: "high", title: `${list.length} lời nhắc ở ${x.project.name}`, meta: list.slice(0, 2).map(i => i.task.title).join(", "), go: `/projects/${x.project.id}?tab=tasks` }
        : { id: `nd:${x.nudge.id}`, level: "high", title: `${x.nudge.byName || "Nhóm trưởng"} nhắc bạn: ${x.task.title}`, meta: x.project.name, go: `/projects/${x.project.id}?tab=tasks&task=${x.task.id}` });
    });
    projects.filter(p => roleOf(p, user.id) !== "teacher" && forecasts[p.id] && !forecasts[p.id].onTrack).forEach(p => items.push({
      id: `fc:${p.id}`, level: "high", title: `${p.name} dự kiến trễ ${-forecasts[p.id].slack} ngày`,
      meta: "Mở phòng cứu hộ để lập kế hoạch cứu", go: roleOf(p, user.id) === "leader" ? "/rescue" : `/projects/${p.id}?tab=rescue`
    }));
    announcements.filter(a => a.by !== user.id && !seenDocs.has(a.id)).slice(0, 5).forEach(a => items.push({
      id: `an:${a.projectId}:${a.id}`, level: a.dueDate && daysUntil(a.dueDate) <= 2 ? "high" : "low",
      title: `${a.byName} đăng: ${a.title}`, meta: a.projectName, go: "/docs"
    }));
    for (const p of projects) {
      const role = roleOf(p, user.id);
      const a = analysis[p.id];
      if (!a) continue;
      if (role === "leader") {
        a.risks.filter(r => r.level !== "low" || r.code === "WAITING_REVIEW").slice(0, 6).forEach(r => items.push({
          id: `${p.id}:${r.id}`, level: r.level, title: r.title, meta: p.name,
          go: r.taskId ? `/projects/${p.id}?tab=rescue&task=${r.taskId}` : `/projects/${p.id}?tab=rescue`
        }));
      }
      if (role === "member") {
        (tasksByProject[p.id] || []).filter(t => t.assigneeId === user.id && t.status === "changes").forEach(t => items.push({
          id: `chg:${t.id}`, level: "medium", title: `Cần sửa: "${t.title}"`, meta: p.name, go: `/projects/${p.id}?tab=tasks&task=${t.id}`
        }));
      }
    }
    myTasks.filter(t => !isDone(t) && t.status !== "submitted" && daysUntil(t.dueDate) <= 1).forEach(t => items.push({
      id: `due:${t.id}`, level: daysUntil(t.dueDate) < 0 ? "high" : "medium",
      title: `${t.title} – ${dueLabel(t.dueDate)}`, meta: t.projectName,
      go: t.kind === "group" ? `/projects/${t.projectId}?tab=tasks&task=${t.id}` : "/tasks"
    }));
    const seen = new Set();
    return items.filter(i => (seen.has(i.id) ? false : seen.add(i.id)))
      .sort((a, b) => ({ high: 0, medium: 1, low: 2 }[a.level] - { high: 0, medium: 1, low: 2 }[b.level]));
  }, [user, projects, tasksByProject, analysis, forecasts, myTasks, announcements, seenDocs]);
}

// Mục con của Nhóm học tập: Tủ tài liệu luôn dễ mở; Cứu tiến độ chỉ hiện khi có nhóm gặp vấn đề
const GROUP_PATHS = ["/projects", "/rescue"];
function GroupNav({ path }) {
  const { user, projects, forecasts } = useApp();
  const late = projects.filter(p => roleOf(p, user.id) !== "teacher" && forecasts[p.id] && !forecasts[p.id].onTrack).length;
  const items = [["/projects", "Nhóm của tôi", 0], (late > 0 || path === "/rescue") && ["/rescue", "Cứu tiến độ", late]].filter(Boolean);
  if (items.length < 2) return null;
  return <nav className="e-subnav" aria-label="Nhóm học tập">{items.map(([to, label, n]) => <button key={to} className={path === to ? "on" : ""} onClick={() => navigate(to)}>{label}{n > 0 && <em>{n}</em>}</button>)}</nav>;
}

// Menu dọc bên trái: chọn không gian, 5 mục chính, thẻ gói Pro
function Sidebar() {
  const { user, projects, myTasks, announcements } = useApp();
  const seenDocs = useSeen(user.id);
  const unreadDocs = announcements.filter(a => a.by !== user.id && !seenDocs.has(a.id)).length;
  const { path } = useRoute();
  const [theme, toggleTheme] = useTheme();
  const isTeacher = projects.some(p => roleOf(p, user.id) === "teacher");
  const teacherOnly = isTeacher && projects.every(p => roleOf(p, user.id) === "teacher");
  // Bài nhóm mở nhóm vừa làm, chưa có thì nhóm có deadline gần nhất; chưa có nhóm thì về danh sách nhóm
  const mine = projects.filter(p => roleOf(p, user.id) !== "teacher").sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)));
  let last = null;
  try { last = localStorage.getItem(`onta_work_${user.id}`); } catch { /* bỏ qua */ }
  const nearest = mine.find(p => p.id === last) || mine[0];
  const target = p => (p === "/" ? "/app/education" : p === "/bai-nhom" ? (nearest ? `/bai-nhom/${nearest.id}` : "/projects") : p);
  const nav = NAV.filter(n => (n.key !== "teacher" || isTeacher) && !(teacherOnly && ["/tasks", "/study"].includes(n.path))).map(n => ({ ...n, go: () => navigate(target(n.path)) }));
  const need = myTasks.filter(t => !isDone(t) && (["changes", "help"].includes(t.status) || (t.dueDate && t.dueDate < todayStr() && t.status !== "submitted"))).length;
  const active = p => (p === "/" ? path === "/" || path === "/app/education" : p === "/projects" ? GROUP_PATHS.some(x => path.startsWith(x)) : path.startsWith(p));
  return (
    <aside className="e-side">
      <SpaceSwitcher current="education" brand />
      <nav className="e-nav" aria-label="Điều hướng chính">
        {nav.filter(n => !n.phoneOnly).map(n => (
          <button key={n.path} className={active(n.path) ? "on" : ""} aria-current={active(n.path) ? "page" : undefined} title={n.hint || n.label} onClick={n.go}>
            <Icon name={n.icon} /><span>{n.label}</span>
            {n.path === "/tasks" && need > 0 && <em>{need}</em>}
            {n.path === "/docs" && unreadDocs > 0 && <em>{unreadDocs}</em>}
          </button>
        ))}
      </nav>
      {!teacherOnly && (
        <div className="e-pro">
          <i aria-hidden="true">👑</i>
          <b>Nâng cấp Pro</b>
          <span>Trải nghiệm đầy đủ công cụ hỗ trợ học tập và quản lý công việc.</span>
          <button onClick={() => navigate("/bang-gia")}>Nâng cấp ngay →</button>
        </div>
      )}
      <button className="e-theme" onClick={toggleTheme} aria-pressed={theme === "dark"}><span aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span><b>{theme === "dark" ? "Chế độ sáng" : "Chế độ tối"}</b></button>
      <BottomNav items={nav} active={active} />
    </aside>
  );
}

// Chế độ tối: nhớ lựa chọn trên máy này
function useTheme() {
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem("onta_theme") || "light"; } catch { return "light"; } });
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("onta_theme", theme); } catch { /* bỏ qua */ } }, [theme]);
  return [theme, () => setTheme(t => (t === "dark" ? "light" : "dark"))];
}

// Ảnh đại diện góc trên: tài khoản, bảng giá, quản trị, đăng xuất
function AccountMenu() {
  const { user, actions, mode, backend } = useApp();
  const showAdmin = useShowAdmin();
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    const close = e => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenu(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <div className="e-me" ref={menuRef}>
      {mode === "demo" && <span className="e-demo">Demo</span>}
      <button className="e-me-btn" onClick={() => setMenu(m => !m)} aria-label="Tài khoản"><Avatar name={user.name} id={user.id} size={34} /></button>
      {menu && (
        <div className="e-menu">
          <div className="e-menu-h"><b>{user.name}</b><small>{user.email}</small></div>
          {mode === "demo" && backend.demoUsers().map(u => (
            <button key={u.id} className={u.id === user.id ? "on" : ""} onClick={() => { setMenu(false); actions.signInDemo(u.id); navigate("/app/education"); }}>
              <Avatar name={u.name} id={u.id} size={26} /><span>{u.name}<small>{u.hint || u.email}</small></span>
            </button>
          ))}
          {mode === "demo" && <button onClick={() => { if (!window.confirm("Khôi phục dữ liệu mẫu? Mọi thay đổi trong bản demo sẽ bị xoá và ngày tháng được tính lại theo hôm nay.")) return; setMenu(false); actions.resetDemo().then(() => navigate("/auth/education")); }}><span className="e-ic acc">↺</span><span>Khôi phục dữ liệu mẫu<small>Làm mới ngày tháng theo hôm nay</small></span></button>}
          <button onClick={() => { setMenu(false); navigate("/account"); }}><span className="e-ic acc">⚙️</span><span>Cài đặt tài khoản</span></button>
          <button onClick={() => { setMenu(false); navigate("/bang-gia"); }}><span className="e-ic acc">💎</span><span>Bảng giá</span></button>
          {showAdmin && <button onClick={() => { setMenu(false); navigate("/admin"); }}><span className="e-ic acc">🛡️</span><span>Trang quản trị</span></button>}
          <button onClick={() => { setMenu(false); actions.signOut(); navigate("/"); }}><span className="e-ic">⎋</span><span>Đăng xuất</span></button>
        </div>
      )}
    </div>
  );
}

function NotificationBell() {
  const items = useNotifications();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  return (
    <div className="dropdown-wrap" ref={ref}>
      <button className="icon-btn" title="Thông báo" aria-label="Thông báo" onClick={() => setOpen(o => !o)}>
        <Glyph name="bell" size={22} stroke={1.8} />
        {items.length > 0 && <span className="e-bell-n">{items.length > 9 ? "9+" : items.length}</span>}
      </button>
      {open && (
        <div className="dropdown">
          <div className="account-menu-title">Thông báo ({items.length})</div>
          {items.length === 0 && <div className="empty" style={{ padding: 18 }}>Không có gì cần xử lý. Tuyệt vời!</div>}
          <div className="dropdown-scroll">
            {[["Cần xử lý", items.filter(i => i.level === "high")], ["Để biết", items.filter(i => i.level !== "high")]].map(([label, list]) => list.length > 0 && (
              <div key={label}>
                <div className="notif-group">{label} ({list.length})</div>
                {list.map(i => (
                  <button key={i.id} className="notif-item" onClick={() => { setOpen(false); navigate(i.go); }}>
                    <span className={`risk-dot ${i.level}`} />
                    <span>
                      <span className="notif-title">{i.title}</span>
                      <span className="notif-meta">{i.meta}</span>
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Tìm nhanh toàn app (Ctrl K / ⌘K): nhóm, công việc, đề tài & tài liệu
function SearchPalette({ onClose }) {
  const { projects, tasksByProject, announcements, openModal } = useApp();
  const [q, setQ] = useState("");
  const [i, setI] = useState(0);
  const term = q.trim().toLowerCase();
  const results = useMemo(() => {
    const has = (...xs) => !term || xs.join(" ").toLowerCase().includes(term);
    const out = [];
    for (const p of projects) {
      if (has(p.name, p.course)) out.push({ id: `p${p.id}`, icon: "▣", title: p.name, meta: p.course || "Nhóm", go: () => navigate(`/projects/${p.id}`) });
      for (const t of tasksByProject[p.id] || []) {
        if (has(t.title, t.expectedOutput, memberName(p, t.assigneeId))) out.push({ id: `t${t.id}`, icon: "✓", title: t.title, meta: `${p.name} · ${memberName(p, t.assigneeId)} · ${dueLabel(t.dueDate)}`, go: () => openModal("taskDetail", { projectId: p.id, taskId: t.id }) });
      }
    }
    for (const a of announcements) if (has(a.title, a.body, ...(a.links || []).map(l => l.name))) out.push({ id: `a${a.id}${a.projectId}`, icon: "❐", title: a.title, meta: `${a.byName} · ${a.projectName}`, go: () => navigate("/docs") });
    const pages = [["/", "⌂", "Hôm nay"], ["/tasks", "✓", "Việc của tôi"], ["/projects", "◍", "Nhóm của tôi"], ["/calendar", "▦", "Lịch & Deadline"], ["/docs", "❐", "Tài liệu"], ["/study", "▣", "Tiện ích học tập"], ["/rescue", "⚑", "Cứu tiến độ"]];
    for (const [path, icon, label] of pages) if (term && has(label)) out.unshift({ id: path, icon, title: label, meta: "Trang", go: () => navigate(path) });
    return out.slice(0, 12);
  }, [term, projects, tasksByProject, announcements, openModal]);

  useEffect(() => setI(0), [term]);
  const pick = r => { onClose(); r.go(); };

  return (
    <div className="modal-backdrop show palette-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="palette" role="dialog" aria-label="Tìm nhanh">
        <input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm việc, nhóm, tài liệu..."
          onKeyDown={e => {
            if (e.key === "Escape") onClose();
            if (e.key === "ArrowDown") { e.preventDefault(); setI(x => Math.min(x + 1, results.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setI(x => Math.max(x - 1, 0)); }
            if (e.key === "Enter" && results[i]) pick(results[i]);
          }} />
        <div className="palette-list">
          {results.length ? results.map((r, k) => (
            <button key={r.id} className={`palette-item ${k === i ? "on" : ""}`} onMouseEnter={() => setI(k)} onClick={() => pick(r)}>
              <i>{r.icon}</i><span><b>{r.title}</b><small>{r.meta}</small></span>
            </button>
          )) : <div className="empty" style={{ padding: 18 }}>Không tìm thấy kết quả.</div>}
        </div>
        <div className="palette-foot"><kbd>↑</kbd><kbd>↓</kbd> chọn · <kbd>Enter</kbd> mở · <kbd>Esc</kbd> đóng</div>
      </div>
    </div>
  );
}

export default function Layout({ title, subtitle, bare, children }) {
  const { openModal, myTasks, notify } = useApp();
  const { path } = useRoute();
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const onKey = e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearching(s => !s); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const exportICS = () => {
    const open = myTasks.filter(t => !isDone(t) && t.dueDate && t.dueDate >= todayStr());
    if (!open.length) return notify("Chưa có việc nào sắp tới để xuất.");
    downloadFile("uniplan-deadline.ics", buildICS(open.map(t => ({
      id: t.id, title: `${t.title} (${t.projectName})`, date: t.dueDate,
      description: t.expectedOutput ? `Đầu ra: ${t.expectedOutput}` : ""
    }))), "text/calendar;charset=utf-8");
    notify("Đã tải file lịch. Mở file để thêm vào Google Calendar hoặc Apple Calendar.", "success");
  };

  return (
    <div className="e-app">
      <Sidebar />
      <main className="e-main">
        <div className="e-bar">
          <span className="e-bar-space"><SpaceSwitcher current="education" brand /></span>
          <button className="e-search" onClick={() => setSearching(true)} title="Tìm nhanh (Ctrl K)"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M21 21l-4.3-4.3M11 18a7 7 0 100-14 7 7 0 000 14z" /></svg><span>Tìm kiếm công việc, môn học, nhóm... (Ctrl + K)</span></button>
          <NotificationBell />
          <AccountMenu />
        </div>
        {!bare && (
          <section className="e-head">
            <div className="e-head-t">
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <div className="e-head-a">
              {path === "/projects" && <button className="e-btn ghost hide-mobile" onClick={() => openModal("join")}>Nhập mã nhóm</button>}
              {path === "/calendar" && <button className="e-btn ghost hide-mobile" onClick={exportICS}>Xuất lịch</button>}
              <button className="e-btn ghost" onClick={() => openModal("deadline")}>＋ Deadline</button>
            </div>
          </section>
        )}
        {GROUP_PATHS.includes(path) && <GroupNav path={path} />}
        <NudgeInbox />
        <div className="e-content">{children}</div>
      </main>
      {searching && <SearchPalette onClose={() => setSearching(false)} />}
    </div>
  );
}
