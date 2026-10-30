// ONTA WORK – không gian công việc kiểu Linear/Jira: dự án, việc, Kanban kéo thả, việc của tôi, thành viên.
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate, useRoute } from "../lib/router.js";
import { Mark } from "../components/Brand.jsx";
import { SpaceSwitcher, useWorkspace, WorkspaceGate, Sheet, Face, daysFrom, shortDate, todayISO } from "./shared.jsx";
import { STATUSES, SMAP, PRIOS, PMAP, PREFIX, withDoneAt, Workload, Standup, Comments, Overview } from "./WorkTools.jsx";

const PCOLORS = ["#6366f1", "#06b6d4", "#22c55e", "#f59e0b", "#ec4899", "#ef4444"];

function StatusDot({ s }) { return <i className="w-dot" style={{ background: SMAP[s]?.dot }} />; }
function Prio({ p }) { const x = PMAP[p] || PMAP.medium; return <span className="w-prio" style={{ color: x.color }} title={x.label}>{x.icon}</span>; }
function Due({ due, done }) {
  if (!due) return null;
  const n = daysFrom(due);
  return <span className={`w-due ${!done && n < 0 ? "late" : !done && n <= 1 ? "soon" : ""}`}>{shortDate(due)}</span>;
}

function IssueForm({ w, initial, onClose }) {
  const projects = w.items.filter(i => i.kind === "project");
  const [f, setF] = useState({ title: "", status: "todo", priority: "medium", assigneeId: w.user.id, projectId: projects[0]?.id || "", due: "", desc: "", ...Object.fromEntries(Object.entries(initial || {}).filter(([, v]) => v !== undefined && v !== "")) });
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const editing = Boolean(initial?.id);
  const save = async e => {
    e.preventDefault();
    if (editing) { const { id, kind, seq, createdAt, updatedAt, by, ...patch } = f; await w.update(initial.id, withDoneAt(patch, initial.status), "Đã lưu"); }
    else { const seq = Math.max(0, ...w.items.filter(i => i.kind === "issue").map(i => i.seq || 0)) + 1; await w.add({ ...withDoneAt(f), kind: "issue", seq }, `Đã tạo ${PREFIX}-${seq}`); }
    onClose();
  };
  return (
    <Sheet title={editing ? `${PREFIX}-${initial.seq}` : "Việc mới"} onClose={onClose} className="w-theme">
      <form className="w-form" onSubmit={save}>
        <input className="w-title-in" required autoFocus value={f.title} onChange={set("title")} placeholder="Tên việc" />
        <textarea value={f.desc} onChange={set("desc")} placeholder="Mô tả, đầu ra cần có, link tài liệu…" rows={4} />
        <div className="w-props">
          <label><span>Trạng thái</span><select value={f.status} onChange={set("status")}>{STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
          <label><span>Ưu tiên</span><select value={f.priority} onChange={set("priority")}>{PRIOS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          <label><span>Phụ trách</span><select value={f.assigneeId} onChange={set("assigneeId")}><option value="">— Chưa giao —</option>{w.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <label><span>Dự án</span><select value={f.projectId} onChange={set("projectId")}><option value="">Không thuộc dự án</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label><span>Hạn</span><input type="date" value={f.due} onChange={set("due")} /></label>
        </div>
        {editing && <Comments w={w} issue={w.items.find(i => i.id === initial.id) || initial} />}
        <div className="w-form-foot">
          {editing && <button type="button" className="w-btn danger" onClick={async () => { if (window.confirm("Xoá việc này?")) { await w.remove(initial.id, "Đã xoá"); onClose(); } }}>Xoá</button>}
          <span />
          <button type="button" className="w-btn ghost" onClick={onClose}>Huỷ</button>
          <button className="w-btn primary">{editing ? "Lưu" : "Tạo việc"}</button>
        </div>
      </form>
    </Sheet>
  );
}

function IssueRow({ it, w, onOpen }) {
  const m = w.members.find(x => x.id === it.assigneeId);
  const proj = w.items.find(p => p.id === it.projectId);
  return (
    <button className="w-row" onClick={() => onOpen(it)}>
      <Prio p={it.priority} />
      <span className="w-key">{PREFIX}-{it.seq}</span>
      <StatusDot s={it.status} />
      <span className={`w-row-t ${it.status === "done" ? "done" : ""}`}>{it.title}</span>
      {proj && <span className="w-tag" style={{ "--c": proj.color }}>{proj.name}</span>}
      <Due due={it.due} done={it.status === "done"} />
      {m ? <Face id={m.id} name={m.name} size={22} /> : <span className="w-face-empty" />}
    </button>
  );
}

function Board({ w, issues, onOpen }) {
  const [over, setOver] = useState("");
  const drop = async (e, status) => {
    e.preventDefault(); setOver("");
    const id = e.dataTransfer.getData("text/plain");
    const it = issues.find(i => i.id === id);
    if (it && it.status !== status) await w.update(id, withDoneAt({ status }, it.status));
  };
  return (
    <div className="w-board">
      {STATUSES.map(s => {
        const col = issues.filter(i => i.status === s.id);
        return (
          <div key={s.id} className={`w-col ${over === s.id ? "over" : ""}`} onDragOver={e => { e.preventDefault(); setOver(s.id); }} onDragLeave={() => setOver("")} onDrop={e => drop(e, s.id)}>
            <div className="w-col-h"><StatusDot s={s.id} /><b>{s.label}</b><em>{col.length}</em></div>
            {col.map(it => {
              const m = w.members.find(x => x.id === it.assigneeId);
              const proj = w.items.find(p => p.id === it.projectId);
              return (
                <div key={it.id} className="w-card" draggable onDragStart={e => e.dataTransfer.setData("text/plain", it.id)} onClick={() => onOpen(it)}>
                  <div className="w-card-top"><span className="w-key">{PREFIX}-{it.seq}</span>{m && <Face id={m.id} name={m.name} size={20} />}</div>
                  <div className={`w-card-t ${it.status === "done" ? "done" : ""}`}>{it.title}</div>
                  <div className="w-card-meta"><Prio p={it.priority} />{proj && <span className="w-tag" style={{ "--c": proj.color }}>{proj.name}</span>}<Due due={it.due} done={it.status === "done"} /></div>
                </div>
              );
            })}
            {!col.length && <div className="w-col-empty">Kéo việc vào đây</div>}
          </div>
        );
      })}
    </div>
  );
}

function Projects({ w, onOpenProject }) {
  const [f, setF] = useState(null);
  const projects = w.items.filter(i => i.kind === "project");
  const issues = w.items.filter(i => i.kind === "issue");
  return (
    <div className="w-page">
      <div className="w-page-h"><h1>Dự án</h1><button className="w-btn primary" onClick={() => setF({ name: "", due: "", color: PCOLORS[projects.length % PCOLORS.length] })}>+ Dự án</button></div>
      <div className="w-projects">
        {projects.map(p => {
          const mine = issues.filter(i => i.projectId === p.id);
          const done = mine.filter(i => i.status === "done").length;
          const pct = mine.length ? Math.round((done / mine.length) * 100) : 0;
          const late = mine.filter(i => i.status !== "done" && i.due && daysFrom(i.due) < 0).length;
          return (
            <button key={p.id} className="w-proj" style={{ "--c": p.color }} onClick={() => onOpenProject(p.id)}>
              <div className="w-proj-h"><i /><b>{p.name}</b></div>
              <div className="w-proj-bar"><span style={{ width: `${pct}%` }} /></div>
              <div className="w-proj-meta"><span>{pct}% · {done}/{mine.length} việc</span>{late > 0 && <span className="late">{late} quá hạn</span>}{p.due && <span>Hạn {shortDate(p.due)}</span>}</div>
            </button>
          );
        })}
        {!projects.length && <div className="w-empty">Chưa có dự án. Tạo dự án để gom các việc liên quan và theo dõi tiến độ.</div>}
      </div>
      {f && (
        <Sheet title="Dự án mới" onClose={() => setF(null)} className="w-theme">
          <form className="w-form" onSubmit={async e => { e.preventDefault(); await w.add({ kind: "project", ...f }, "Đã tạo dự án"); setF(null); }}>
            <input className="w-title-in" required autoFocus value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Tên dự án – VD: Chiến dịch 11/11" />
            <div className="w-props">
              <label><span>Hạn</span><input type="date" value={f.due} onChange={e => setF({ ...f, due: e.target.value })} /></label>
              <label><span>Màu</span><div className="w-colors">{PCOLORS.map(c => <button type="button" key={c} className={c === f.color ? "on" : ""} style={{ background: c }} onClick={() => setF({ ...f, color: c })} />)}</div></label>
            </div>
            <div className="w-form-foot"><span /><button type="button" className="w-btn ghost" onClick={() => setF(null)}>Huỷ</button><button className="w-btn primary">Tạo dự án</button></div>
          </form>
        </Sheet>
      )}
    </div>
  );
}

export default function WorkApp() {
  const w = useWorkspace("work");
  const { actions } = useApp();
  const { query } = useRoute();
  const view = ["home", "my", "board", "load", "standup", "projects", "team"].includes(query.v) ? query.v : "home";
  const [open, setOpen] = useState(null);
  const [q, setQ] = useState("");
  const [proj, setProj] = useState(query.p || "");
  useEffect(() => {
    const k = e => { if (e.key.toLowerCase() === "c" && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) { e.preventDefault(); setOpen({}); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const go = (v, extra = "") => navigate(`/app/work?v=${v}${extra}`, { replace: true });

  const issues = useMemo(() => w.items.filter(i => i.kind === "issue")
    .filter(i => !proj || i.projectId === proj)
    .filter(i => !q || `${PREFIX}-${i.seq} ${i.title}`.toLowerCase().includes(q.toLowerCase())), [w.items, proj, q]);
  const mine = issues.filter(i => i.assigneeId === w.user.id && i.status !== "done");
  const overdue = issues.filter(i => i.status !== "done" && i.due && daysFrom(i.due) < 0);

  if (w.loading) return <div className="w-app w-loading"><Mark size={44} /></div>;
  if (!w.ws) {
    return (
      <div className="w-app w-gate-wrap">
        <div className="w-gate-top"><SpaceSwitcher current="work" dark /></div>
        <WorkspaceGate type="work" onCreate={w.create} onJoin={w.join}
          copy={{ title: "Tạo không gian làm việc", text: "Một nơi cho dự án, việc, người phụ trách và deadline của cả team.", createTitle: "Tạo workspace mới", placeholder: "VD: Team Marketing", createBtn: "Tạo workspace" }} />
      </div>
    );
  }

  const standupDue = !w.items.some(i => i.kind === "standup" && i.date === todayISO() && i.userId === w.user.id);
  const NAV = [["home", "⌂", "Tổng quan"], ["my", "◎", "Việc của tôi", mine.length], ["board", "▦", "Bảng Kanban"], ["load", "◫", "Khối lượng"], ["standup", "☀", "Standup", standupDue ? "!" : 0],["projects", "◆", "Dự án"], ["team", "◍", "Thành viên", w.members.length]];
  const projects = w.items.filter(i => i.kind === "project");

  return (
    <div className="w-app">
      <aside className="w-side">
        <SpaceSwitcher current="work" dark />
        <div className="w-ws">
          <select value={w.ws.id} onChange={e => w.select(e.target.value)}>{w.list.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
        </div>
        <button className="w-new" onClick={() => setOpen({})}>＋ Việc mới <kbd>C</kbd></button>
        <nav>
          {NAV.map(([id, ic, t, n]) => <button key={id} className={view === id ? "on" : ""} onClick={() => go(id)}><i>{ic}</i>{t}{n ? <em>{n}</em> : null}</button>)}
        </nav>
        {projects.length > 0 && (
          <div className="w-side-sec"><small>Dự án</small>
            {projects.map(p => <button key={p.id} className={proj === p.id && view === "board" ? "on" : ""} onClick={() => { setProj(p.id); go("board"); }}><i className="w-pdot" style={{ background: p.color }} />{p.name}</button>)}
          </div>
        )}
        <div className="w-side-foot">
          <Face id={w.user.id} name={w.user.name} size={28} />
          <span><b>{w.user.name}</b><small>{w.user.email}</small></span>
          <button title="Đăng xuất" onClick={() => { actions.signOut(); navigate("/"); }}>⎋</button>
        </div>
      </aside>

      <main className="w-main">
        <header className="w-top">
          <div className="w-crumb"><span>{w.ws.name}</span><i>/</i><b>{NAV.find(n => n[0] === view)[2]}</b></div>
          <input className="w-search" value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm theo mã hoặc tên việc…" />
        </header>

        {(view === "home" || view === "my" || view === "board") && (
          <div className="w-kpis">
            <div><small>Việc của tôi</small><b>{mine.length}</b></div>
            <div className={overdue.length ? "bad" : ""}><small>Quá hạn</small><b>{overdue.length}</b></div>
            <div><small>Chờ review</small><b>{issues.filter(i => i.status === "review").length}</b></div>
            <div><small>Hoàn thành</small><b>{issues.filter(i => i.status === "done").length}/{issues.length}</b></div>
          </div>
        )}

        {view === "my" && (
          <div className="w-page">
            {STATUSES.filter(s => s.id !== "done").map(s => {
              const rows = mine.filter(i => i.status === s.id).sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
              return rows.length ? (
                <section key={s.id} className="w-group">
                  <div className="w-group-h"><StatusDot s={s.id} /><b>{s.label}</b><em>{rows.length}</em></div>
                  {rows.map(it => <IssueRow key={it.id} it={it} w={w} onOpen={setOpen} />)}
                </section>
              ) : null;
            })}
            {!mine.length && <div className="w-empty">Bạn không có việc nào đang mở. <button className="w-link" onClick={() => setOpen({})}>Tạo việc mới</button> hoặc xem <button className="w-link" onClick={() => go("board")}>bảng của team</button>.</div>}
          </div>
        )}

        {view === "board" && (
          <div className="w-page">
            <div className="w-filters">
              <button className={!proj ? "on" : ""} onClick={() => setProj("")}>Tất cả dự án</button>
              {projects.map(p => <button key={p.id} className={proj === p.id ? "on" : ""} onClick={() => setProj(p.id)}><i className="w-pdot" style={{ background: p.color }} />{p.name}</button>)}
            </div>
            <Board w={w} issues={issues} onOpen={setOpen} />
          </div>
        )}

        {view === "home" && <Overview w={w} onOpen={setOpen} go={go} />}
        {view === "load" && <Workload w={w} onOpen={setOpen} />}
        {view === "standup" && <Standup w={w} />}

        {view === "projects" && <Projects w={w} onOpenProject={id => { setProj(id); go("board"); }} />}

        {view === "team" && (
          <div className="w-page">
            <div className="w-page-h"><h1>Thành viên</h1><button className="w-btn primary" onClick={w.copyInvite}>Sao chép lời mời</button></div>
            <div className="w-invite"><small>Mã mời</small><b>{w.ws.inviteCode}</b><span>Người được mời đăng nhập ONTA Work rồi nhập mã này.</span></div>
            <div className="w-team">
              {w.members.map(m => {
                const open = w.items.filter(i => i.kind === "issue" && i.assigneeId === m.id && i.status !== "done");
                const late = open.filter(i => i.due && daysFrom(i.due) < 0).length;
                return (
                  <div key={m.id} className="w-member">
                    <Face id={m.id} name={m.name} size={36} />
                    <span><b>{m.name}{m.id === w.user.id ? " (bạn)" : ""}</b><small>{m.role === "owner" ? "Chủ workspace" : "Thành viên"} · {m.email}</small></span>
                    <em>{open.length} việc mở{late ? ` · ${late} quá hạn` : ""}</em>
                  </div>
                );
              })}
            </div>
            <button className="w-btn ghost" style={{ marginTop: 18 }} onClick={() => { const n = window.prompt("Tạo workspace mới – tên:"); if (n?.trim()) w.create(n); }}>+ Tạo workspace khác</button>
          </div>
        )}
      </main>
      {open && <IssueForm w={w} initial={open.id ? open : { projectId: proj || undefined, due: open.due || "" }} onClose={() => setOpen(null)} />}
    </div>
  );
}
