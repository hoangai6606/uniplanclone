// ONTA Work – trang một dự án: Công việc (Kanban) · Thành viên · Tài liệu. Thành viên và tài liệu thuộc riêng từng dự án.
import { useState } from "react";
import { Face, daysFrom, shortDate } from "./shared.jsx";
import { Ic } from "./WorkHome.jsx";

const TABS = [["work", "Công việc"], ["members", "Thành viên"], ["docs", "Tài liệu"]];
const normUrl = u => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

function Members({ w, project, issues, canEdit }) {
  const ids = project.memberIds || [];
  const inProj = w.members.filter(m => ids.includes(m.id));
  const others = w.members.filter(m => !ids.includes(m.id));
  const set = next => w.update(project.id, { memberIds: next }, "Đã cập nhật thành viên dự án");
  return (
    <div className="wp-sec">
      <p className="wx-mute">Người tham gia dự án này. Thành viên mới của workspace được mời trong <b>Cài đặt workspace</b>.</p>
      {inProj.length ? inProj.map(m => {
        const mine = issues.filter(i => i.assigneeId === m.id);
        const open = mine.filter(i => i.status !== "done");
        const late = open.filter(i => i.due && daysFrom(i.due) < 0).length;
        return (
          <div key={m.id} className="wp-row">
            <Face id={m.id} name={m.name} size={36} />
            <span className="wp-row-t"><b>{m.name}{m.id === w.user.id ? " (bạn)" : ""}</b><small>{open.length} việc đang mở · {mine.length - open.length} đã xong{late ? ` · ${late} quá hạn` : ""}</small></span>
            {canEdit && <button className="wx-btn line sm" onClick={() => set(ids.filter(x => x !== m.id))}>Bỏ khỏi dự án</button>}
          </div>
        );
      }) : <p className="wx-empty">Dự án chưa có thành viên. {canEdit ? "Thêm người từ workspace bên dưới." : ""}</p>}
      {canEdit && others.length > 0 && (
        <>
          <h3>Thêm từ workspace</h3>
          <div className="wp-chips">{others.map(m => <button key={m.id} onClick={() => set([...ids, m.id])}><Face id={m.id} name={m.name} size={24} />{m.name}<b>+</b></button>)}</div>
        </>
      )}
    </div>
  );
}

function Docs({ w, project, canEdit }) {
  const docs = project.docs || [];
  const [v, setV] = useState({ name: "", url: "" });
  const add = e => {
    e.preventDefault();
    if (!v.name.trim() || !v.url.trim()) return;
    w.update(project.id, { docs: [...docs, { id: Date.now().toString(36), name: v.name.trim(), url: normUrl(v.url.trim()), by: w.user.id, at: new Date().toISOString() }] }, "Đã thêm tài liệu");
    setV({ name: "", url: "" });
  };
  const who = id => w.members.find(m => m.id === id)?.name || "Thành viên";
  return (
    <div className="wp-sec">
      <form className="wp-add" onSubmit={add}>
        <input value={v.name} onChange={e => setV({ ...v, name: e.target.value })} placeholder="Tên tài liệu – VD: Brief chiến dịch 11.11" aria-label="Tên tài liệu" />
        <input value={v.url} onChange={e => setV({ ...v, url: e.target.value })} placeholder="Link Google Drive, Docs, Figma…" aria-label="Link tài liệu" />
        <button className="wx-btn teal" disabled={!v.name.trim() || !v.url.trim()}><Ic n="plus" size={16} />Thêm</button>
      </form>
      {docs.length ? docs.map(d => (
        <div key={d.id} className="wp-row">
          <i className="wp-doc"><Ic n="doc" size={20} /></i>
          <span className="wp-row-t"><a href={d.url} target="_blank" rel="noopener noreferrer"><b>{d.name}</b></a><small>{who(d.by)} thêm · {shortDate(d.at.slice(0, 10))}</small></span>
          {(canEdit || d.by === w.user.id) && <button className="wx-btn line sm" onClick={() => { if (window.confirm(`Xoá "${d.name}" khỏi dự án?`)) w.update(project.id, { docs: docs.filter(x => x.id !== d.id) }, "Đã xoá tài liệu"); }}>Xoá</button>}
        </div>
      )) : <p className="wx-empty">Chưa có tài liệu. Dán link tài liệu của dự án (brief, file thiết kế, bảng số liệu…) để cả nhóm mở cùng một chỗ.</p>}
    </div>
  );
}

export default function WorkProject({ w, project, issues, tab, setTab, onBack, board }) {
  const canEdit = w.ws.ownerId === w.user.id || (project.memberIds || []).includes(w.user.id) || project.by === w.user.id;
  const done = issues.filter(i => i.status === "done").length;
  const pct = issues.length ? Math.round((done / issues.length) * 100) : 0;
  const count = { work: issues.length, members: (project.memberIds || []).length, docs: (project.docs || []).length };
  return (
    <div className="wp">
      <button className="wx-link wp-back" onClick={onBack}>‹ Tất cả dự án</button>
      <div className="wp-head">
        <i style={{ background: project.color }} />
        <div><h2>{project.name}</h2><small>{project.dept || "Chưa gán phòng ban"}{project.due ? ` · hạn ${shortDate(project.due)}` : ""} · {pct}% ({done}/{issues.length} việc)</small></div>
      </div>
      <div className="wp-tabs" role="tablist">
        {TABS.map(([id, t]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{t}<em>{count[id]}</em></button>)}
      </div>
      {tab === "work" && board}
      {tab === "members" && <Members w={w} project={project} issues={issues} canEdit={canEdit} />}
      {tab === "docs" && <Docs w={w} project={project} canEdit={canEdit} />}
    </div>
  );
}
