// ONTA WORK – giao diện doanh nghiệp: thanh bên teal 6 mục, Tổng quan điều hành, việc, dự án & quy trình, nguồn lực.
import { useEffect, useMemo, useRef, useState } from "react";
import { navigate, useRoute } from "../lib/router.js";
import { Mark } from "../components/Brand.jsx";
import { SpaceSwitcher, UserMenu, useGroupPlan, useWorkspace, WorkspaceGate, WsGuard, WsRequestBanner, Sheet, Face, daysFrom, shortDate, todayISO } from "./shared.jsx";
import WorkHome, { Ic, isLate, isBlocked, approverOf } from "./WorkHome.jsx";
import WorkProject from "./WorkProject.jsx";
import { setSpace } from "../lib/spaces.js";
import { tierOf } from "../lib/plans.js";
import "./work.css";
import { RenewNotice } from "../components/BillingBits.jsx";
import WorkRequests from "./WorkRequests.jsx";
import WorkReports from "./WorkReports.jsx";
import { flowPatch } from "../lib/workReport.js";
import { STATUSES, SMAP, PRIOS, PMAP, PREFIX, withDoneAt, Workload, Standup } from "./WorkTools.jsx";
import { TaskDetail, ModePicker, logEvent } from "./WorkTask.jsx";
import { MODES, modeOf, moveCheck, dueChange, approverIdOf, limitsOf } from "../lib/workTask.js";
import { useApp } from "../context/AppContext.jsx";
import { startFlow } from "../lib/workflow.js";
import WorkFlowStudio from "./WorkFlowStudio.jsx";
import WorkCommand from "./WorkCommand.jsx";
import { uid } from "../lib/utils.js";

const PCOLORS = ["#6366f1", "#06b6d4", "#22c55e", "#f59e0b", "#ec4899", "#ef4444"];

function StatusDot({ s }) { return <i className="w-dot" style={{ background: SMAP[s]?.dot }} />; }
function Prio({ p }) { const x = PMAP[p] || PMAP.medium; return <span className="w-prio" style={{ color: x.color }} title={x.label}>{x.icon}</span>; }
function Due({ due, done }) {
  if (!due) return null;
  const n = daysFrom(due);
  return <span className={`w-due ${!done && n < 0 ? "late" : !done && n <= 1 ? "soon" : ""}`}>{shortDate(due)}</span>;
}

function IssueForm({ w, initial, onClose, tier = "free" }) {
  const projects = w.items.filter(i => i.kind === "project");
  const { notify } = useApp();
  const editing = Boolean(initial?.id);
  const [f, setF] = useState({ title: "", status: "todo", priority: "medium", assigneeId: w.user.id, projectId: projects[0]?.id || "", due: "", desc: "", mode: editing ? modeOf(initial) : "quick", expected: "", checkText: "", ...Object.fromEntries(Object.entries(initial || {}).filter(([, v]) => v !== undefined && v !== "")) });
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const std = f.mode === "standard";
  const mg = f.mode === "managed";
  const wfs = w.items.filter(i => i.kind === "workflow");
  const tpl = wfs.find(x => x.id === f.wfId) || wfs[0];
  const managedState = !["plus", "pro"].includes(tier) ? "plus" : wfs.length ? "ok" : "empty";
  const save = async e => {
    e.preventDefault();
    if (mg && !editing) {
      try {
        const seq = Math.max(0, ...w.items.filter(i => i.kind === "issue").map(i => i.seq || 0)) + 1;
        const issue = startFlow(tpl, { kind: "issue", seq, title: f.title.trim(), expected: (f.expected || "").trim(), desc: f.desc, priority: f.priority, projectId: f.projectId, due: f.due, dueTime: f.dueTime || "", owners: f.owners || {}, createdAt: new Date().toISOString() });
        const id = await w.add(issue, `Đã tạo ${PREFIX}-${seq} theo quy trình “${tpl.name}”`);
        if (id) await logEvent(w, id, `tạo việc theo quy trình “${tpl.name}” (phiên bản ${tpl.version || 1})`);
        onClose();
      } catch (x) { notify(x?.message || "Không tạo được.", "error"); }
      return;
    }
    const now = new Date().toISOString();
    const stamp = x => ({ ...flowPatch(initial || {}, x, now), ...(x.blocked && !initial?.blocked ? { blockedAt: now } : {}) });
    if (std && !f.expected?.trim()) { notify("Việc có bàn giao cần ghi yêu cầu đầu ra – người duyệt sẽ đối chiếu với nó.", "error"); return; }
    const checklist = std && !editing ? (f.checkText || "").split("\n").map(t => t.trim()).filter(Boolean).map(text => ({ id: uid("c"), text, done: false })) : undefined;
    const { checkText, ...data } = f;
    if (editing) {
      const err = moveCheck(initial, f.status, w.user.id, approverIdOf(initial, w.ws.ownerId));
      if (err) { notify(err, "error"); return; }
      const { id, kind, seq, createdAt, updatedAt, by, due, dueLog, ...patch } = data;
      let duePatch = {};
      if ((due || "") !== (initial.due || "")) { const reason = window.prompt("Lý do đổi hạn (lưu vào lịch sử):", "") || ""; duePatch = dueChange(initial, due || "", { by: w.user.id, reason, now }); }
      await w.update(initial.id, withDoneAt(stamp({ ...patch, ...duePatch }), initial.status), "Đã lưu");
      if (duePatch.due !== undefined) await logEvent(w, initial.id, `đổi hạn ${initial.due ? shortDate(initial.due) : "–"} → ${due ? shortDate(due) : "không hạn"}`);
    } else {
      const seq = Math.max(0, ...w.items.filter(i => i.kind === "issue").map(i => i.seq || 0)) + 1;
      const id = await w.add({ ...withDoneAt(stamp({ ...data, status: std && ["review", "done"].includes(data.status) ? "todo" : data.status })), ...(checklist ? { checklist } : {}), kind: "issue", seq, createdAt: now }, `Đã tạo ${PREFIX}-${seq}`);
      if (id) await logEvent(w, id, `tạo việc (${MODES[f.mode].label})`);
    }
    onClose();
  };
  return (
    <Sheet title={editing ? `${PREFIX}-${initial.seq}` : "Việc mới"} onClose={onClose} className="w-theme">
      <form className="w-form" onSubmit={save}>
        {!editing && <ModePicker value={f.mode} managed={managedState} onChange={mode => setF(x => ({ ...x, mode }))} />}
        {mg && !editing && tpl && (
          <div className="wfs-pick">
            <label><span>Quy trình</span><select value={tpl.id} onChange={e => setF(x => ({ ...x, wfId: e.target.value, owners: {} }))}>{wfs.map(x => <option key={x.id} value={x.id}>{x.name} (phiên bản {x.version || 1})</option>)}</select></label>
            {tpl.steps.map((s, i) => (
              <label key={s.id}><span>Bước {i + 1}: {s.name}{s.approvers.length ? ` · duyệt ${s.approvers.length} cấp` : ""}</span>
                <select value={(f.owners || {})[s.id] || s.ownerId || ""} onChange={e => setF(x => ({ ...x, owners: { ...(x.owners || {}), [s.id]: e.target.value } }))}><option value="">— Chọn người phụ trách —</option>{w.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
            ))}
          </div>
        )}
        <input className="w-title-in" required autoFocus value={f.title} onChange={set("title")} placeholder={std ? "Tên việc – VD: Thiết kế banner chiến dịch tháng 12" : "Tên việc – VD: Cập nhật bảng giá trước 17 giờ"} />
        {mg && !editing && <textarea value={f.expected || ""} onChange={set("expected")} placeholder="Yêu cầu đầu ra của cả quy trình (tuỳ chọn)" rows={2} />}
        {std && <textarea required value={f.expected || ""} onChange={set("expected")} placeholder="Yêu cầu đầu ra – kết quả thế nào là đạt (kích thước, định dạng, nội dung bắt buộc…)" rows={3} />}
        {std && !editing && <textarea value={f.checkText || ""} onChange={set("checkText")} placeholder={"Checklist – mỗi dòng một mục\nVD: Đúng bộ nhận diện\nĐủ 3 kích thước"} rows={3} />}
        <textarea value={f.desc} onChange={set("desc")} placeholder={std ? "Ghi chú thêm (tuỳ chọn)" : "Mô tả (tuỳ chọn)"} rows={std ? 2 : 3} />
        <div className="w-props">
          {!mg && <label><span>Trạng thái</span><select value={f.status} onChange={set("status")}>{STATUSES.filter(s => !std || !["review", "done", "changes"].includes(s.id) || s.id === f.status).map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>}
          <label><span>Ưu tiên</span><select value={f.priority} onChange={set("priority")}>{PRIOS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          {!mg && <label><span>Phụ trách</span><select value={f.assigneeId} onChange={set("assigneeId")}><option value="">— Chưa giao —</option>{w.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
          <label><span>Dự án</span><select value={f.projectId} onChange={set("projectId")}><option value="">Không thuộc dự án</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label><span>Hạn</span><input type="date" value={f.due} onChange={set("due")} /></label>
          <label><span>Giờ (tuỳ chọn)</span><input type="time" value={f.dueTime || ""} onChange={set("dueTime")} /></label>
          <label><span>Ước lượng (giờ công)</span><input type="number" min="0" max="500" step="0.5" value={f.estimate || ""} onChange={set("estimate")} placeholder="VD: 6" /></label>
          {!mg && <label><span>Người duyệt</span><select value={f.approverId || ""} onChange={set("approverId")}><option value="">Chủ workspace</option>{w.members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
        </div>
        {editing && mg && <p className="wt-mute">Việc theo quy trình: người phụ trách, người duyệt và trạng thái do quy trình tự chuyển theo từng bước.</p>}
        {editing && std && <p className="wt-mute">Việc có bàn giao: “Chờ duyệt / Cần sửa / Hoàn thành” do luồng bàn giao – phê duyệt tự cập nhật.</p>}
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
  const { notify } = useApp();
  const [over, setOver] = useState("");
  const drop = async (e, status) => {
    e.preventDefault(); setOver("");
    const id = e.dataTransfer.getData("text/plain");
    const it = issues.find(i => i.id === id);
    if (!it || it.status === status) return;
    const err = moveCheck(it, status, w.user.id, approverIdOf(it, w.ws.ownerId));
    if (err) { notify(err, "error"); onOpen(it); return; }
    await w.update(id, withDoneAt(flowPatch(it, { status }), it.status));
    logEvent(w, id, `chuyển trạng thái → ${SMAP[status]?.label || status}`);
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

export function ProjectForm({ w, initial, onClose }) {
  const [f, setF] = useState(initial);
  const depts = [...new Set(w.items.filter(i => i.kind === "project").map(p => (p.dept || "").trim()).filter(Boolean))];
  return (
    <Sheet title={f.id ? "Sửa dự án" : "Dự án mới"} onClose={onClose} className="w-theme">
      <form className="w-form" onSubmit={async e => { e.preventDefault(); f.milestones = (f.milestones || []).filter(m => m.name.trim() && m.date).map(m => ({ ...m, name: m.name.trim() })); if (f.id) { const { id, kind, createdAt, by, ...patch } = f; await w.update(id, patch, "Đã lưu dự án"); } else await w.add({ kind: "project", ...f }, "Đã tạo dự án"); onClose(); }}>
        <input className="w-title-in" required autoFocus value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Tên dự án – VD: Chiến dịch 11/11" />
        <div className="w-props">
          <label><span>Phòng ban</span><input list="wx-depts" value={f.dept || ""} onChange={e => setF({ ...f, dept: e.target.value })} placeholder="VD: Marketing" /><datalist id="wx-depts">{depts.map(d => <option key={d} value={d} />)}</datalist></label>
          <label><span>Hạn</span><input type="date" value={f.due || ""} onChange={e => setF({ ...f, due: e.target.value })} /></label>
          <label><span>Màu</span><div className="w-colors">{PCOLORS.map(c => <button type="button" key={c} className={c === f.color ? "on" : ""} style={{ background: c }} onClick={() => setF({ ...f, color: c })} />)}</div></label>
        </div>
        <div className="wp-ms">
          <span>Mốc dự án</span>
          {(f.milestones || []).map((m, k) => (
            <div key={k} className="wp-ms-row">
              <input type="checkbox" checked={!!m.done} onChange={e => setF({ ...f, milestones: f.milestones.map((x, j) => (j === k ? { ...x, done: e.target.checked } : x)) })} aria-label="Đã đạt" />
              <input value={m.name} onChange={e => setF({ ...f, milestones: f.milestones.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)) })} placeholder="Tên mốc – VD: Duyệt concept" />
              <input type="date" value={m.date} onChange={e => setF({ ...f, milestones: f.milestones.map((x, j) => (j === k ? { ...x, date: e.target.value } : x)) })} />
              <button type="button" className="w-btn ghost" onClick={() => setF({ ...f, milestones: f.milestones.filter((_, j) => j !== k) })} aria-label="Xoá mốc">×</button>
            </div>
          ))}
          <button type="button" className="w-btn ghost" onClick={() => setF({ ...f, milestones: [...(f.milestones || []), { name: "", date: "", done: false }] })}>＋ Thêm mốc</button>
        </div>
        <div className="w-form-foot"><span /><button type="button" className="w-btn ghost" onClick={onClose}>Huỷ</button><button className="w-btn primary">{f.id ? "Lưu" : "Tạo dự án"}</button></div>
      </form>
    </Sheet>
  );
}
export const newProjectDraft = w => ({ name: "", due: "", dept: "", color: PCOLORS[w.items.filter(i => i.kind === "project").length % PCOLORS.length] });

function Projects({ w, onOpenProject }) {
  const [f, setF] = useState(null);
  const projects = w.items.filter(i => i.kind === "project");
  const issues = w.items.filter(i => i.kind === "issue");
  return (
    <div className="w-page">
      <div className="w-page-h"><h1>Dự án</h1><button className="w-btn primary" onClick={() => setF(newProjectDraft(w))}>+ Dự án</button></div>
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
              <div className="w-proj-meta">{p.dept && <span>{p.dept}</span>}<span>{pct}% · {done}/{mine.length} việc</span>{late > 0 && <span className="late">{late} quá hạn</span>}{p.due && <span>Hạn {shortDate(p.due)}</span>}</div>
            </button>
          );
        })}
        {!projects.length && <div className="w-empty">Chưa có dự án. Tạo dự án để gom các việc liên quan và theo dõi tiến độ.</div>}
      </div>
      {f && <ProjectForm w={w} initial={f} onClose={() => setF(null)} />}
    </div>
  );
}

// Nội dung trang chưa thiết kế: ghi đúng phần đặc tả đã chốt, nói rõ là đang xây
export default function WorkApp() {
  const w = useWorkspace("work");
  const plan = useGroupPlan("work", w.ws?.id);
  const { query } = useRoute();
  const VIEWS = ["command", "home", "requests", "my", "projects", "board", "load", "reports", "standup", "team", "settings"];
  const view = VIEWS.includes(query.v) ? query.v : "home";
  const [open, setOpen] = useState(null);
  const [editIssue, setEditIssue] = useState(null);
  const [q, setQ] = useState("");
  const [proj, setProj] = useState(query.p || "");
  const [projForm, setProjForm] = useState(null);
  const [pop, setPop] = useState(""); // "ws" | "bell" | "help" | "search"
  const searchRef = useRef(null);
  useEffect(() => { if (query.p) setProj(query.p); }, [query.p]);
  useEffect(() => {
    const k = e => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "");
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); searchRef.current?.focus(); setPop("search"); return; }
      if (e.key === "Escape") setPop("");
      if (e.key.toLowerCase() === "c" && !e.ctrlKey && !e.metaKey && !typing) { e.preventDefault(); setOpen({}); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => {
    if (!pop) return undefined;
    const close = e => { if (!e.target.closest?.(".wx-pop-root")) setPop(""); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [pop]);
  const go = (v, extra = "") => { setPop(""); navigate(`/app/work?v=${v}${extra}`, { replace: true }); };

  const all = useMemo(() => w.items.filter(i => i.kind === "issue"), [w.items]);
  const issues = useMemo(() => all.filter(i => !proj || i.projectId === proj), [all, proj]);
  const mine = all.filter(i => i.assigneeId === w.user.id && i.status !== "done");
  const found = q.trim() ? all.filter(i => `${PREFIX}-${i.seq} ${i.title}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];

  if (w.loading) return <div className="wx-app wx-loading"><Mark size={44} /></div>;
  if (!w.ws) {
    return (
      <div className="w-app w-gate-wrap">
        <div className="w-gate-top"><SpaceSwitcher current="work" dark /><UserMenu dark size={34} /></div>
        <WorkspaceGate type="work" onCreate={w.create} onJoin={w.join}
          copy={{ title: "Tạo không gian làm việc", text: "Một nơi cho dự án, việc, người phụ trách và deadline của cả team.", createTitle: "Tạo workspace mới", placeholder: "VD: Team Marketing", createBtn: "Tạo workspace" }} />
      </div>
    );
  }

  const isOwner = w.ws.ownerId === w.user.id;
  const toApprove = all.filter(i => i.status === "review" && approverOf(w, i) === w.user.id);
  const myLate = mine.filter(isLate);
  const myBlocked = mine.filter(isBlocked);
  const alerts = [
    ...toApprove.map(i => ({ i, t: "Chờ bạn duyệt" })),
    ...myLate.map(i => ({ i, t: `Quá hạn ${-daysFrom(i.due)} ngày` })),
    ...myBlocked.map(i => ({ i, t: "Việc của bạn đang bị chặn" }))
  ];
  const standupDue = !w.items.some(i => i.kind === "standup" && i.date === todayISO() && i.userId === w.user.id);
  const NAV = [
    ["home", "home", "Tổng quan điều hành"],
    ["requests", "chatsmile", "Yêu cầu công việc"],
    ["my", "list", "Công việc của tôi", mine.length],
    ["projects", "folder", "Dự án & Quy trình"],
    ["load", "calendar", "Lịch & Nguồn lực"],
    ["reports", "bars", "Báo cáo"],
    ["command", "building", "Điều hành (Pro)"]
  ];
  const NAV2 = [["settings", "gear", "Cài đặt workspace"]];
  const active = view === "board" ? "projects" : view === "team" ? "settings" : view;
  const projects = w.items.filter(i => i.kind === "project");
  const tier = tierOf(plan?.tier || "free");
  const limits = limitsOf({ members: w.members, items: w.items, tier: tier.id });
  const title = { standup: "Standup hằng ngày", team: "Thành viên", board: "Dự án & Quy trình", settings: "Cài đặt workspace" }[view] || NAV.find(n => n[0] === view)?.[2];

  return (
    <div className="wx-app">
      <aside className="wx-side">
        <div className="wx-brand"><span className="wx-logo"><b>ONTA</b><i /></span><span className="wx-bar-sep" /><span className="wx-work"><Ic n="case" size={20} />Work</span></div>
        <div className="wx-pop-root">
          <button className="wx-ws" onClick={() => setPop(pop === "ws" ? "" : "ws")} aria-expanded={pop === "ws"}>
            <i><SideIc n="building" /></i><span><b>{w.ws.name}</b><small>Doanh nghiệp · {w.members.length} thành viên</small></span><SideIc n="down" />
          </button>
          {pop === "ws" && (
            <div className="wx-menu">
              <small>Workspace</small>
              {w.list.map(x => <button key={x.id} className={x.id === w.ws.id ? "on" : ""} onClick={() => { w.select(x.id); setPop(""); }}>{x.name}{x.id === w.ws.id && <em>✓</em>}</button>)}
              <hr />
              <button onClick={() => go("standup")}>Standup hằng ngày{standupDue ? " · chưa gửi" : ""}</button>
              <button onClick={() => { setPop(""); const n = window.prompt("Tạo workspace mới – tên:"); if (n?.trim()) w.create(n); }}>+ Tạo workspace khác</button>
              <hr />
              <small>Chuyển không gian</small>
              <button onClick={() => { setSpace("education"); navigate("/app/education"); }}>Education – học tập</button>
              <button onClick={() => { setSpace("family"); navigate("/app/family"); }}>Family – gia đình</button>
            </div>
          )}
        </div>
        <nav className="wx-nav">
          {NAV.map(([id, ic, t, n]) => <button key={id} className={active === id ? "on" : ""} onClick={() => go(id)}><SideIc n={ic} />{t}{n ? <em>{n}</em> : null}</button>)}
        </nav>
        <nav className="wx-nav wx-nav2">
          {NAV2.map(([id, ic, t]) => <button key={id} className={active === id ? "on" : ""} onClick={() => go(id)}><SideIc n={ic} />{t}</button>)}
        </nav>
        <div className="wx-pro">
          <span className="wx-crown">👑</span>
          <b>ONTA Pro</b>
          <p>Nâng cao hiệu quả vận hành cho toàn bộ đội ngũ</p>
          <button onClick={() => navigate(isOwner ? `/thanh-toan?tier=pro&group=${w.ws.id}` : "/bang-gia")}>{tier.id === "free" ? "Nâng cấp ngay" : `Đang dùng ${tier.name}`} <Ic n="arrow" size={16} /></button>
          <svg className="wx-pro-art" viewBox="0 0 80 70" aria-hidden="true"><rect x="6" y="40" width="14" height="30" rx="3" /><rect x="28" y="26" width="14" height="44" rx="3" /><rect x="50" y="8" width="14" height="62" rx="3" /></svg>
        </div>
      </aside>

      <main className="wx-main">
        {view !== "settings" && view !== "team" && <WsRequestBanner w={w} onOpen={() => go("team")} />}
        {isOwner && <div className="wx-renew"><RenewNotice groups={[{ kind: "work", id: w.ws.id, name: w.ws.name }]} /></div>}
        {isOwner && limits.length > 0 && <div className="wt-limit">Gói Free: {limits.map(l => `${l.n}/${l.max} ${l.label}`).join(" · ")}. {limits.some(l => l.over) ? "Đã vượt giới hạn dự kiến của gói Free – " : "Đã chạm giới hạn – "}<button onClick={() => navigate("/bang-gia")}>xem gói Plus</button></div>}
        <header className="wx-top">
          <div className="wx-search wx-pop-root">
            <Ic n="search" size={20} />
            <input ref={searchRef} value={q} onFocus={() => setPop("search")} onChange={e => { setQ(e.target.value); setPop("search"); }} placeholder="Tìm công việc, dự án, yêu cầu hoặc thành viên..." aria-label="Tìm kiếm" />
            <kbd>⌘ K</kbd>
            {pop === "search" && q.trim() && (
              <div className="wx-menu wide">
                {found.length ? found.map(i => <button key={i.id} onClick={() => { setPop(""); setQ(""); setOpen(i); }}><span className="wx-key">{PREFIX}-{i.seq}</span>{i.title}</button>) : <p className="wx-empty">Không tìm thấy việc nào khớp “{q.trim()}”.</p>}
              </div>
            )}
          </div>
          <div className="wx-pop-root">
            <button className="wx-icon-btn" aria-label="Trợ giúp" onClick={() => setPop(pop === "help" ? "" : "help")}><Ic n="help" size={22} /></button>
            {pop === "help" && (
              <div className="wx-menu right wide wx-help">
                <small>Phím tắt</small>
                <p><kbd>C</kbd> Tạo việc mới · <kbd>Ctrl/⌘ K</kbd> Tìm kiếm · <kbd>Esc</kbd> Đóng</p>
                <small>Trạng thái</small>
                <p><b>Bị chặn</b> là việc không thể tiếp tục vì chờ đầu vào – không có nghĩa là người phụ trách không làm. Mở việc → tích “Bị chặn” và ghi nguyên nhân.</p>
                <p><b>Chờ duyệt</b> đi tới người duyệt của việc (mặc định là chủ workspace).</p>
              </div>
            )}
          </div>
          <div className="wx-pop-root">
            <button className="wx-icon-btn" aria-label={`Thông báo${alerts.length ? ` (${alerts.length})` : ""}`} onClick={() => setPop(pop === "bell" ? "" : "bell")}><Ic n="bell" size={22} />{alerts.length > 0 && <i className="wx-dot" />}</button>
            {pop === "bell" && (
              <div className="wx-menu right wide">
                <small>Thông báo</small>
                {alerts.length ? alerts.slice(0, 8).map(({ i, t }) => <button key={i.id + t} onClick={() => { setPop(""); setOpen(i); }}><span className="wx-key">{t}</span>{i.title}</button>) : <p className="wx-empty">Không có gì cần bạn xử lý.</p>}
              </div>
            )}
          </div>
          <UserMenu size={42} showName subtitle={isOwner ? "Quản lý workspace" : "Thành viên"} />
        </header>

        {view === "home" && <WorkHome w={w} onOpen={setOpen} go={go} newIssue={() => setOpen({})} newProject={() => setProjForm(newProjectDraft(w))} />}

        {view === "requests" && <WorkRequests w={w} onOpen={setOpen} tier={tier.id} />}
        {view === "reports" && <WorkReports w={w} onOpen={setOpen} />}
        {view === "command" && <WorkCommand w={w} tier={tier.id} onOpen={setOpen} onOpenProject={id => { setProj(id); go("board", `&p=${id}`); }} />}

        {!["home", "requests", "reports", "command"].includes(view) && (
          <div className="wx-legacy">
            <div className="wx-head slim"><div><h1>{title}</h1></div>
              {(view === "my" || view === "projects" || (view === "board" && (query.t || "work") === "work")) && <button className="wx-btn teal" onClick={() => setOpen({})}>＋ Việc mới</button>}</div>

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
                {!mine.length && <div className="w-empty">Bạn không có việc nào đang mở. <button className="w-link" onClick={() => setOpen({})}>Tạo việc mới</button> hoặc xem <button className="w-link" onClick={() => go("projects")}>bảng của team</button>.</div>}
              </div>
            )}

            {(view === "projects" || view === "board") && (() => {
              const cur = view === "board" && proj ? projects.find(x => x.id === proj) : null;
              if (cur) {
                return (
                  <div className="w-page">
                    <WorkProject w={w} project={cur} issues={issues} tab={["work", "members", "docs"].includes(query.t) ? query.t : "work"}
                      setTab={t => go("board", `&p=${cur.id}&t=${t}`)} onBack={() => { setProj(""); go("projects"); }}
                      board={<Board w={w} issues={issues} onOpen={setOpen} />} />
                  </div>
                );
              }
              return (
                <div className="w-page">
                  <Projects w={w} onOpenProject={id => { setProj(id); go("board", `&p=${id}`); }} />
                  <WorkFlowStudio w={w} tier={tier.id} />
                  <h3 className="wp-all">Tất cả công việc</h3>
                  <Board w={w} issues={all} onOpen={setOpen} />
                </div>
              );
            })()}

            {view === "load" && <Workload w={w} onOpen={setOpen} />}
            {view === "settings" && (
              <div className="w-page">
                <section className="wx-card wx-settings">
                  <h2>Thông tin workspace</h2>
                  <form onSubmit={e => { e.preventDefault(); const n = new FormData(e.currentTarget).get("name")?.toString().trim(); if (n && n !== w.ws.name) w.rename(n); }}>
                    <label>Tên workspace<input name="name" defaultValue={w.ws.name} disabled={!isOwner} /></label>
                    {isOwner ? <button className="wx-btn teal">Lưu tên</button> : <small className="wx-mute">Chỉ chủ workspace đổi được tên.</small>}
                  </form>
                  <h2>Thành viên workspace</h2>
                  <p className="wx-mute">Workspace có {w.members.length} thành viên. Thành viên và tài liệu của từng dự án nằm trong trang dự án (Dự án & Quy trình → chọn dự án).</p>
                  <button className="wx-btn line" onClick={() => go("team")}>Xem thành viên workspace</button>
                  <h2>Mời thành viên</h2>
                  <p className="wx-mute">Mã mời: <b className="wx-code">{w.ws.inviteCode}</b> – người được mời đăng nhập ONTA Work, nhập mã rồi chờ bạn đồng ý (xem mục Bảo vệ workspace bên dưới).</p>
                  <button className="wx-btn line" onClick={w.copyInvite}>Sao chép lời mời</button>
                  <h2>Gói đang dùng</h2>
                  <p className="wx-mute">ONTA {tier.name}. Gói gắn theo workspace, mọi thành viên dùng chung.</p>
                  <button className="wx-btn line" onClick={() => navigate("/bang-gia")}>Xem bảng giá</button>
                </section>
                <WsGuard w={w} type="work" />
              </div>
            )}
            {view === "standup" && <Standup w={w} />}

            {view === "team" && (
              <div className="w-page">
                <div className="w-page-h"><span /><button className="w-btn primary" onClick={w.copyInvite}>Sao chép lời mời</button></div>
                <div className="w-invite"><small>Mã mời</small><b>{w.ws.inviteCode}</b><span>Người được mời đăng nhập ONTA Work, nhập mã này rồi chờ chủ workspace đồng ý.</span></div>
                <WsGuard w={w} type="work" />
                <div className="w-team">
                  {w.members.map(m => {
                    const open = all.filter(i => i.assigneeId === m.id && i.status !== "done");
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
              </div>
            )}
          </div>
        )}
      </main>
      {projForm && <ProjectForm w={w} initial={projForm} onClose={() => setProjForm(null)} />}
      {open && open.id && !editIssue && <TaskDetail w={w} issue={open} onClose={() => setOpen(null)} onEdit={i => setEditIssue(i)} />}
      {editIssue && <IssueForm w={w} tier={tier.id} initial={editIssue} onClose={() => setEditIssue(null)} />}
      {open && !open.id && <IssueForm w={w} tier={tier.id} initial={{ projectId: proj || undefined, due: open.due || "" }} onClose={() => setOpen(null)} />}
    </div>
  );
}

const SIDE = {
  home: "M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10",
  chatsmile: "M12 3a9 9 0 0 0-8 13l-1 5 5-1A9 9 0 1 0 12 3Zm-4 9h.01M12 12h.01M16 12h.01",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  folder: "M3 6h6l2 2h10v11H3V6Z",
  people: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9c0-3 3-5 6-5s6 2 6 5M16 5a3 3 0 0 1 0 6m2 9c0-2-1-4-3-5",
  doc: "M7 3h7l5 5v13H7V3Zm7 0v5h5M10 13h6M10 17h6",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm7.4 3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z",
  building: "M4 21V5l8-2v18M12 7l8 3v11M8 8h.01M8 12h.01M8 16h.01M16 13h.01M16 17h.01M2 21h20",
  grid: "M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z",
  mail: "M3 6h18v12H3V6Zm0 0 9 7 9-7",
  checkbox: "M4 4h16v16H4V4Zm4 8 3 3 5-6",
  columns: "M4 4h16v16H4V4Zm5 0v16m6-16v16",
  calendar: "M4 6h16v14H4V6Zm0 4h16M8 3v4m8-4v4M8 14h2m4 0h2M8 17h2",
  bars: "M5 20V12m5 8V6m5 14V10m5 10V4M3 20h18",
  cap: "M2 9l10-5 10 5-10 5L2 9Zm4 2v5c4 3 8 3 12 0v-5",
  house: "M3 11 12 4l9 7M5 10v10h14V10",
  down: "M7 10l5 5 5-5"
};
function SideIc({ n }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={SIDE[n]} /></svg>;
}
