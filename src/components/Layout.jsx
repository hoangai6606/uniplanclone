import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { Avatar } from "./ui.jsx";
import { buildICS } from "../lib/ics.js";
import { downloadFile } from "../lib/utils.js";
import { dueLabel, todayStr, daysUntil } from "../lib/date.js";
import { isDone, roleOf, memberName } from "../lib/task.js";
import { useSeen } from "../lib/seen.js";
import { Logo, Mark } from "./Brand.jsx";
import { nudgesFor } from "../lib/nudges.js";
import { NudgeInbox } from "./Rescue.jsx";

const NAV = [
  { path: "/", icon: "⌂", label: "Tổng quan" },
  { path: "/tasks", icon: "✓", label: "Việc của tôi" },
  { path: "/projects", icon: "▣", label: "Nhóm của tôi" },
  { path: "/docs", icon: "❐", label: "Tủ tài liệu", key: "docs" },
  { path: "/rescue", icon: "⚑", label: "Cứu tiến độ", key: "rescue" },
  { path: "/calendar", icon: "▦", label: "Lịch" },
  { path: "/teacher", icon: "◉", label: "Teacher View", key: "teacher" }
];

function useNotifications() {
  const { user, projects, tasksByProject, analysis, forecasts, myTasks, announcements } = useApp();
  const seenDocs = useSeen(user?.id);
  return useMemo(() => {
    if (!user) return [];
    const items = [];
    nudgesFor(user.id, projects, tasksByProject).forEach(x => items.push({
      id: `nd:${x.nudge.id}`, level: "high", title: `📣 ${x.nudge.byName || "Nhóm trưởng"} nhắc bạn: ${x.task.title}`,
      meta: x.project.name, go: `/projects/${x.project.id}?tab=tasks&task=${x.task.id}`
    }));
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

function Sidebar() {
  const { user, projects, analysis, forecasts, actions, mode, backend, announcements } = useApp();
  const { path } = useRoute();
  const seen = useSeen(user.id);
  const unreadDocs = announcements.filter(a => a.by !== user.id && !seen.has(a.id)).length;
  const lateCount = projects.filter(p => roleOf(p, user.id) !== "teacher" && forecasts[p.id] && !forecasts[p.id].onTrack).length;
  const criticalCount = projects.filter(p => roleOf(p, user.id) === "leader")
    .reduce((s, p) => s + Object.values(forecasts[p.id]?.tasks || {}).filter(x => x.level === "critical").length, 0);
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);

  const isTeacher = projects.some(p => roleOf(p, user.id) === "teacher");
  const isStudent = !projects.length || projects.some(p => roleOf(p, user.id) !== "teacher");

  useEffect(() => {
    const close = e => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenu(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const active = p => (p === "/" ? path === "/" || path === "/app/education" : path.startsWith(p));

  return (
    <aside className="sidebar">
      <div className="brand" onClick={() => navigate("/")} style={{ cursor: "pointer" }}>
        <Mark size={38} className="brand-icon" />
        <Logo height={30} className="brand-name" />
      </div>

      <div className="nav-label">Không gian làm việc</div>
      {NAV.filter(n => (n.key !== "teacher" || isTeacher) && (n.key !== "rescue" || isStudent)).map(n => (
        <button key={n.path} className={`nav-item ${active(n.path) ? "active" : ""}`} onClick={() => navigate(n.path)} title={n.label}>
          <span className="nav-icon">{n.icon}</span>
          <span className="nav-text">{n.label}</span>
          {n.key === "rescue" && (lateCount || criticalCount) > 0 && <span className="nav-count" title={lateCount ? `${lateCount} nhóm dự kiến trễ` : `${criticalCount} việc nguy cấp`}>{lateCount || criticalCount}</span>}
          {n.key === "docs" && unreadDocs > 0 && <span className="nav-count">{unreadDocs}</span>}
        </button>
      ))}

      <div className="sidebar-bottom" ref={menuRef}>
        {mode === "demo" && <div className="mode-pill" title="Dữ liệu đang lưu trên trình duyệt này">Chế độ demo</div>}
        <div className="profile">
          <Avatar name={user.name} id={user.id} size={36} />
          <div className="profile-info">
            <div className="profile-name">{user.name}</div>
            <div className="profile-role">{user.email}</div>
          </div>
          <button className="account-switch-btn" onClick={() => setMenu(m => !m)} title="Tài khoản" aria-label="Tài khoản">⋯</button>
        </div>

        {menu && (
          <div className="account-menu show">
            {mode === "demo" && (
              <>
                <div className="account-menu-title">Đổi tài khoản demo</div>
                {backend.demoUsers().map(u => (
                  <button key={u.id} className={`account-option ${u.id === user.id ? "active" : ""}`}
                    onClick={() => { setMenu(false); actions.signInDemo(u.id); navigate("/"); }}>
                    <Avatar name={u.name} id={u.id} size={33} />
                    <div className="account-option-info">
                      <div className="account-option-name">{u.name}</div>
                      <div className="account-option-email">{u.hint || u.email}</div>
                    </div>
                  </button>
                ))}
                <div className="menu-sep" />
              </>
            )}
            <button className="account-option" onClick={() => { setMenu(false); actions.signOut(); navigate("/"); }}>
              <span className="nav-icon">⎋</span>
              <div className="account-option-info"><div className="account-option-name">Đăng xuất</div></div>
            </button>
          </div>
        )}
      </div>
    </aside>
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
        🔔
        {items.length > 0 && <span className="notification-dot" />}
      </button>
      {open && (
        <div className="dropdown">
          <div className="account-menu-title">Thông báo ({items.length})</div>
          {items.length === 0 && <div className="empty" style={{ padding: 18 }}>Không có gì cần xử lý. Tuyệt vời!</div>}
          <div className="dropdown-scroll">
            {items.map(i => (
              <button key={i.id} className="notif-item" onClick={() => { setOpen(false); navigate(i.go); }}>
                <span className={`risk-dot ${i.level}`} />
                <span>
                  <span className="notif-title">{i.title}</span>
                  <span className="notif-meta">{i.meta}</span>
                </span>
              </button>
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
    const pages = [["/", "⌂", "Tổng quan"], ["/tasks", "✓", "Việc của tôi"], ["/rescue", "⚑", "Cứu tiến độ"], ["/calendar", "▦", "Lịch"], ["/docs", "❐", "Tủ tài liệu"]];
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

export default function Layout({ title, subtitle, children }) {
  const { openModal, myTasks, notify } = useApp();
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
    <div className="app">
      <Sidebar />
      <main className="main">
        <header className="topbar">
          <div style={{ minWidth: 0 }}>
            <h1 className="page-title">{title}</h1>
            {subtitle && <p className="page-subtitle">{subtitle}</p>}
          </div>
          <div className="top-actions">
            <button className="search-trigger" onClick={() => setSearching(true)} title="Tìm nhanh (Ctrl K)">
              <span>⌕<em className="hide-mobile"> Tìm nhanh</em></span><kbd className="hide-mobile">Ctrl K</kbd>
            </button>
            <button className="btn btn-outline btn-small hide-mobile" onClick={() => openModal("join")}>Nhập mã nhóm</button>
            <button className="btn btn-outline btn-small hide-mobile" onClick={exportICS}>Xuất lịch (.ics)</button>
            <NotificationBell />
            <button className="btn btn-primary hide-mobile" onClick={() => openModal("deadline")}>+ Thêm deadline</button>
          </div>
        </header>
        <NudgeInbox />
        {children}
      </main>
      {searching && <SearchPalette onClose={() => setSearching(false)} />}
    </div>
  );
}
