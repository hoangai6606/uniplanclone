import { purgeTrash, trashDaysLeft, TRASH_DAYS } from "../lib/trash.js";
import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar, Card, Empty, Field, Modal } from "../components/ui.jsx";
import { PageHero } from "../components/Hero.jsx";
import { ANNOUNCE_KINDS, ROLE, MATERIAL_CATEGORIES } from "../lib/constants.js";
import { roleOf, memberName, isDone } from "../lib/task.js";
import { daysUntil, dueLabel, formatDate, formatDateTime } from "../lib/date.js";
import { isValidUrl, linkKind, normalizeUrl, uid } from "../lib/utils.js";
import { markSeen, useSeen } from "../lib/seen.js";
import { navigate } from "../lib/router.js";

const URL_RE = /https?:\/\/[^\s<>"')]+/g;

// Nhãn + màu cho ô biểu tượng tệp, đoán theo đuôi file hoặc loại link.
export function fileBadge({ name = "", url = "" }) {
  const ext = (name.match(/\.(\w{2,5})$/)?.[1] || url.match(/\.(\w{2,5})(?:[?#]|$)/)?.[1] || "").toLowerCase();
  if (ext === "pdf") return ["PDF", "f-red"];
  if (["doc", "docx"].includes(ext)) return ["DOC", "f-blue"];
  if (["ppt", "pptx"].includes(ext)) return ["PPT", "f-orange"];
  if (["xls", "xlsx", "csv"].includes(ext)) return ["XLS", "f-green"];
  if (["zip", "rar", "7z"].includes(ext)) return ["ZIP", "f-gray"];
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) return ["IMG", "f-purple"];
  const kind = linkKind(url);
  if (kind === "Google Docs") return ["Docs", "f-blue"];
  if (kind === "Google Sheets") return ["Sheets", "f-green"];
  if (kind === "Google Slides") return ["Slides", "f-orange"];
  if (kind === "Google Drive") return ["Drive", "f-yellow"];
  if (kind === "Canva") return ["Canva", "f-purple"];
  if (kind === "OneDrive") return ["One", "f-blue"];
  return ["Link", "f-gray"];
}

const FILE_TYPES = [["all", "Tất cả"], ["PDF", "PDF"], ["Docs", "Docs / Word"], ["Slides", "Slides / PPT"], ["Sheets", "Sheets / Excel"], ["Drive", "Drive"], ["Canva", "Canva"], ["other", "Khác"]];
const typeGroup = label => ({ DOC: "Docs", Docs: "Docs", PPT: "Slides", Slides: "Slides", XLS: "Sheets", Sheets: "Sheets", PDF: "PDF", Drive: "Drive", Canva: "Canva" }[label] || "other");

export default function DocsPage() {
  const { user, projects, announcements, personal, tasksByProject, actions, openModal } = useApp();
  const seen = useSeen(user.id);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("posts");
  const [kind, setKind] = useState("all");
  const [ftype, setFtype] = useState("all");
  const [pid, setPid] = useState("all");
  const [composing, setComposing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [noting, setNoting] = useState(null);

  const postable = projects.filter(p => ["leader", "teacher"].includes(roleOf(p, user.id)));
  const workable = projects.filter(p => ["leader", "member"].includes(roleOf(p, user.id)));
  const isNew = a => a.by !== user.id && !seen.has(a.id);
  const unread = announcements.filter(isNew);
  const term = q.trim().toLowerCase();
  const match = (...xs) => !term || xs.join(" ").toLowerCase().includes(term);
  const inGroup = id => pid === "all" || id === pid;

  // "Sắp phải nộp" – như Google Classroom: hạn từ giảng viên/nhóm trưởng, gần nhất trước
  const dueSoon = announcements.filter(a => a.dueDate && daysUntil(a.dueDate) >= 0 && inGroup(a.projectId))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 4);

  const posts = useMemo(() => announcements.filter(a =>
    (kind === "all" || a.kind === kind) && inGroup(a.projectId) &&
    match(a.title, a.body, a.byName, a.projectName, ...(a.links || []).map(l => l.name))
  ), [announcements, q, kind, pid]); // eslint-disable-line react-hooks/exhaustive-deps

  // Mọi tệp ở một chỗ (như Google Drive): link trong bài đăng, phần bổ sung, kho tài liệu nhóm, bản bàn giao mới nhất
  const files = useMemo(() => {
    const out = [];
    for (const a of announcements) {
      for (const l of a.links || []) out.push({ ...l, key: `a${a.projectId}${a.id}${l.id}`, projectId: a.projectId, projectName: a.projectName, source: `${ROLE[a.byRole] || ""} · ${a.title}`, at: a.at });
      for (const l of a.teamNote?.links || []) out.push({ ...l, key: `n${a.projectId}${a.id}${l.id}`, projectId: a.projectId, projectName: a.projectName, source: `Bổ sung · ${a.title}`, at: a.teamNote.at });
    }
    for (const p of projects) {
      for (const m of p.materials || []) out.push({ id: m.id, name: m.name, url: m.url, key: `m${p.id}${m.id}`, projectId: p.id, projectName: p.name, source: m.category || "Tài liệu nhóm", at: m.addedAt, material: m });
      for (const t of tasksByProject[p.id] || []) {
        const h = (t.handoffs || []).slice(-1)[0];
        if (h?.url) out.push({ id: h.id, name: t.title, url: h.url, key: `h${p.id}${t.id}`, projectId: p.id, projectName: p.name, source: `Bàn giao · ${memberName(p, h.by)}`, at: h.at, version: isDone(t) ? "approved" : "draft" });
      }
    }
    return out.map(f => ({ ...f, badge: fileBadge(f) })).sort((a, b) => ((a.at || "") < (b.at || "") ? 1 : -1));
  }, [announcements, projects, tasksByProject]);

  const shownFiles = files.filter(f => inGroup(f.projectId) && (ftype === "all" || typeGroup(f.badge[0]) === ftype) && match(f.name, f.source, f.projectName, linkKind(f.url)));
  const materials = shownFiles.filter(f => f.material);
  const inMyCalendar = a => personal.some(x => x.title === `Nộp: ${a.title}` && x.dueDate === a.dueDate);

  if (!projects.length) {
    return (
      <>
        <PageHero compact art="planner" tone="violet" eyebrow="Tài liệu" title="Đề bài, tài liệu, hạn nộp – không cần lục Zalo"
          text="Mọi thứ thầy cô giao và tài liệu của nhóm gom về một chỗ, tìm được trong 1 giây." />
        <Card>
          <Empty>
            <div className="docs-empty">
              <div><b>Bạn chưa ở trong nhóm nào</b>, nên tủ tài liệu đang trống.</div>
              <ol className="docs-steps">
                <li><b>Sinh viên:</b> nhập mã nhóm 6 ký tự do nhóm trưởng gửi.</li>
                <li><b>Nhóm trưởng:</b> tạo nhóm, rồi chuyển tiếp đề bài thầy cô gửi trên Zalo vào đây.</li>
                <li><b>Giảng viên:</b> nhập <i>mã giảng viên</i> của nhóm để đăng đề tài, tài liệu cho cả lớp.</li>
              </ol>
            </div>
          </Empty>
          <div className="docs-empty-actions">
            <button className="btn btn-primary" onClick={() => openModal("join")}>Nhập mã nhóm</button>
            <button className="btn btn-outline" onClick={() => openModal("project")}>+ Tạo nhóm</button>
          </div>
        </Card>
      </>
    );
  }

  const workGroups = projects.filter(p => roleOf(p, user.id) !== "teacher");
  return (
    <>
      <section className="sd-list" aria-label="Tài liệu làm bài chung">
        <b>Tài liệu làm bài chung</b>
        <div className="sd-list-g">
          {workGroups.map(p => {
            const lead = roleOf(p, user.id) === "leader";
            return (
              <button key={p.id} className={`sd-list-i ${p.doc ? "" : "new"}`} onClick={() => navigate(`/bai-nhom/${p.id}`)}>
                <i>📄</i>
                <span><b>{p.doc ? p.doc.title : p.name}</b><small>{p.doc ? `${p.name} · ${p.doc.sections?.length || 0} phần` : lead ? "Chưa có tài liệu chung – bấm để tạo từ đề tài" : "Nhóm trưởng chưa tạo tài liệu chung"}</small></span>
                <em>{p.doc ? "Mở →" : lead ? "Tạo →" : ""}</em>
              </button>
            );
          })}
        </div>
      </section>
      <div className="drive-bar">
        <div className="drive-search">
          <span aria-hidden="true">⌕</span>
          <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm đề bài, tên file, người đăng..." aria-label="Tìm trong tủ tài liệu" />
        </div>
        {projects.length > 1 && (
          <select className="filter-select drive-group" value={pid} onChange={e => setPid(e.target.value)} aria-label="Lọc theo nhóm">
            <option value="all">Tất cả nhóm</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        {postable.length > 0 && <button className="btn btn-primary" onClick={() => setComposing(true)}>+ Đăng đề tài</button>}
        {workable.length > 0 && <button className="btn btn-outline" onClick={() => setAdding(true)}>+ Thêm tài liệu</button>}
      </div>

      {dueSoon.length > 0 && (
        <div className="due-strip">
          <div className="due-strip-head"><b>Sắp phải nộp</b><span>Từ đề tài và lịch nộp của giảng viên</span></div>
          <div className="due-cards">
            {dueSoon.map(a => {
              const n = daysUntil(a.dueDate);
              return (
                <button key={a.projectId + a.id} className={`due-card ${n <= 2 ? "soon" : ""}`} onClick={() => { setTab("posts"); setQ(a.title); }}>
                  <span className="due-count"><b>{n === 0 ? "Hôm nay" : n}</b>{n === 0 ? "" : " ngày nữa"}</span>
                  <span className="due-title">{a.title}</span>
                  <small>{a.projectName} · {formatDate(a.dueDate)}</small>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <Card>
        <div className="drive-tabs" role="tablist">
          {[["posts", "Từ giảng viên", posts.length, unread.length], ["group", "Tài liệu nhóm", materials.length], ["files", "Tất cả tệp", shownFiles.length]].map(([id, label, count, badge]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={`drive-tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>
              {label} <span className="filter-count">{count}</span>{badge ? <i className="tab-new">{badge} mới</i> : null}
            </button>
          ))}
          {tab === "posts" && unread.length > 0 && <button className="link-btn drive-markall" onClick={() => markSeen(user.id, unread.map(a => a.id))}>Đánh dấu đã xem hết</button>}
        </div>

        {tab === "posts" && (
          <>
            <div className="filter-row">
              <button className={`filter-btn ${kind === "all" ? "active" : ""}`} onClick={() => setKind("all")}>Tất cả</button>
              {Object.entries(ANNOUNCE_KINDS).map(([k, v]) => (
                <button key={k} className={`filter-btn ${kind === k ? "active" : ""}`} onClick={() => setKind(k)}>
                  {v.icon} {v.label} <span className="filter-count">{announcements.filter(a => a.kind === k && inGroup(a.projectId)).length}</span>
                </button>
              ))}
            </div>
            <div className="ann-list">
              {posts.map(a => {
                const project = projects.find(p => p.id === a.projectId);
                const isLeader = roleOf(project, user.id) === "leader";
                // Người đăng sửa được bài của mình; nhóm trưởng sửa được bài trong nhóm,
                // trừ bài của giảng viên (giữ nguyên văn đề) – khi đó nhóm trưởng dùng "Bổ sung cho nhóm".
                return (
                  <AnnCard key={a.projectId + a.id} a={a} project={project} isNew={isNew(a)}
                    canManage={a.by === user.id || isLeader}
                    canEdit={a.by === user.id || (isLeader && a.byRole !== "teacher")}
                    canNote={isLeader && a.byRole === "teacher"}
                    onEdit={() => setEditing({ project, post: a })}
                    onNote={() => setNoting({ project, post: a })}
                    canSchedule={roleOf(project, user.id) !== "teacher"}
                    scheduled={inMyCalendar(a)} />
                );
              })}
              {!posts.length && (
                <Empty>{announcements.length
                  ? "Không có bài nào khớp bộ lọc."
                  : <>Chưa có đề tài hay tài liệu nào từ giảng viên.<br />Giảng viên chưa dùng ONTA? <b>Nhóm trưởng</b> bấm “+ Đăng đề tài” để chuyển tiếp đề bài từ Zalo vào đây.</>}</Empty>
              )}
            </div>
          </>
        )}

        {tab === "group" && (
          <>
            {MATERIAL_CATEGORIES.map(cat => {
              const list = materials.filter(f => (f.material.category || "Khác") === cat);
              return list.length > 0 && (
                <div key={cat} className="file-section">
                  <div className="dep-label">{cat}</div>
                  <FileGrid files={list} projects={projects} />
                </div>
              );
            })}
            <TrashBin projects={projects.filter(p => inGroup(p.id))} />
            {!materials.length && (
              <Empty action={workable.length > 0 && <button className="btn btn-soft btn-small" onClick={() => setAdding(true)}>+ Thêm tài liệu nhóm</button>}>
                {term ? "Không có tài liệu nào khớp tìm kiếm." : "Nhóm chưa có tài liệu nào. Lưu link Google Docs, Drive, Canva của nhóm vào đây để không trôi trong Zalo."}
              </Empty>
            )}
          </>
        )}

        {tab === "files" && (
          <>
            <div className="filter-row">
              {FILE_TYPES.map(([id, label]) => {
                const n = files.filter(f => inGroup(f.projectId) && (id === "all" || typeGroup(f.badge[0]) === id)).length;
                return (id === "all" || n > 0) && (
                  <button key={id} className={`filter-btn ${ftype === id ? "active" : ""}`} onClick={() => setFtype(id)}>{label} <span className="filter-count">{n}</span></button>
                );
              })}
            </div>
            {shownFiles.length ? <FileGrid files={shownFiles} projects={projects} /> : <Empty>{term ? "Không có tệp nào khớp tìm kiếm." : "Chưa có tệp nào."}</Empty>}
          </>
        )}
      </Card>

      {composing && <Composer targets={postable} onClose={() => setComposing(false)}
        onSubmit={async (chosen, item) => { await actions.postAnnouncement(chosen, item); setComposing(false); }} />}
      {editing && <Composer targets={[editing.project]} initial={editing.post} onClose={() => setEditing(null)}
        onSubmit={async (_, item) => {
          await actions.updateAnnouncement(editing.project, editing.post.id, { ...item, editedAt: new Date().toISOString() }, "Đã lưu thay đổi");
          setEditing(null);
        }} />}
      {noting && <TeamNoteModal project={noting.project} post={noting.post} onClose={() => setNoting(null)} />}
      {adding && <AddMaterialModal groups={workable} defaultId={pid !== "all" ? pid : workable[0]?.id} onClose={() => { setAdding(false); setTab("group"); }} />}
    </>
  );
}

// Lưới tệp kiểu Google Drive
// Tài liệu đã xoá: khôi phục trong 30 ngày; ai xoá được thì khôi phục được, nhóm trưởng xoá hẳn được
function TrashBin({ projects }) {
  const { user, actions } = useApp();
  const items = projects.flatMap(p => purgeTrash(p.trash).map(x => ({ p, x }))).filter(({ p, x }) => roleOf(p, user.id) === "leader" || x.addedBy === user.id);
  if (!items.length) return null;
  return (
    <details className="room-more file-trash">
      <summary><b>Thùng rác ({items.length})</b><span>Tự xoá sau {TRASH_DAYS} ngày</span></summary>
      {items.map(({ p, x }) => (
        <div key={p.id + x.id} className="file-trash-row">
          <span><b>{x.name}</b><small>{p.name} · còn {trashDaysLeft(x)} ngày</small></span>
          <button className="btn btn-outline btn-small" onClick={() => actions.restoreMaterial(p, x)}>Khôi phục</button>
          {roleOf(p, user.id) === "leader" && <button className="btn btn-outline btn-small td-del" onClick={() => { if (window.confirm(`Xoá hẳn "${x.name}"? Không khôi phục được nữa.`)) actions.deleteTrashItem(p, x); }}>Xoá hẳn</button>}
        </div>
      ))}
    </details>
  );
}

function FileGrid({ files, projects }) {
  const { user, actions } = useApp();
  return (
    <div className="file-grid">
      {files.map(f => {
        const [label, cls] = f.badge;
        const p = projects.find(x => x.id === f.projectId);
        const canDelete = f.material && p && (roleOf(p, user.id) === "leader" || f.material.addedBy === user.id);
        return (
          <div key={f.key} className="file-tile">
            <a href={f.url} target="_blank" rel="noopener noreferrer" className="file-link">
              <i className={`ann-file-icon ${cls}`}>{label}</i>
              <span className="file-meta"><b>{f.name}</b>{f.version && <em className={`file-ver ${f.version}`}>{f.version === "approved" ? "Bản đã duyệt" : "Bản nháp"}</em>}<small>{f.source}</small><small>{f.projectName}{f.at ? ` · ${formatDate(f.at.slice(0, 10))}` : ""}</small></span>
            </a>
            {canDelete && (
              <button className="icon-mini" title="Chuyển vào thùng rác" aria-label={`Xoá ${f.name}`} onClick={() => actions.trashMaterial(p, f.material)}>×</button>
            )}
          </div>
        );
      })}
    </div>
  );
}

// Thêm link vào kho tài liệu của một nhóm
export function AddMaterialModal({ groups, defaultId, onClose }) {
  const { user, actions } = useApp();
  const [gid, setGid] = useState(defaultId);
  const [form, setForm] = useState({ url: "", name: "", category: MATERIAL_CATEGORIES[2] });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  const save = async e => {
    e.preventDefault();
    if (!isValidUrl(form.url)) return setError("Link không hợp lệ.");
    const p = groups.find(g => g.id === gid);
    const url = normalizeUrl(form.url);
    const item = { id: uid("m"), name: form.name.trim() || linkKind(url), url, category: form.category, addedBy: user.id, addedAt: new Date().toISOString() };
    setBusy(true);
    try {
      await actions.updateProject(p, { materials: [...(p.materials || []), item] }, `đã thêm tài liệu "${item.name}"`, "Đã thêm vào tủ tài liệu");
      onClose();
    } catch { /* toast */ } finally { setBusy(false); }
  };
  return (
    <Modal title="Thêm tài liệu nhóm" onClose={onClose}>
      <form onSubmit={save}>
        {groups.length > 1 && (
          <Field label="Nhóm" htmlFor="am-group">
            <select id="am-group" value={gid} onChange={e => setGid(e.target.value)}>{groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
          </Field>
        )}
        <Field label="Link" htmlFor="am-url" hint="Google Docs, Drive, Canva, OneDrive... nhớ bật quyền xem cho nhóm.">
          <input id="am-url" required autoFocus value={form.url} onChange={set("url")} placeholder="https://docs.google.com/..." />
        </Field>
        <div className="form-grid">
          <Field label="Tên hiển thị" htmlFor="am-name"><input id="am-name" value={form.name} onChange={set("name")} placeholder="Tự đặt theo loại link" /></Field>
          <Field label="Phân loại" htmlFor="am-cat">
            <select id="am-cat" value={form.category} onChange={set("category")}>{MATERIAL_CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
          </Field>
        </div>
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Huỷ</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Đang lưu..." : "Thêm vào tủ"}</button>
        </div>
      </form>
    </Modal>
  );
}

function AnnCard({ a, project, isNew: fresh, canManage, canEdit, canNote, onEdit, onNote, canSchedule, scheduled }) {
    const { user, actions } = useApp();
    const k = ANNOUNCE_KINDS[a.kind] || ANNOUNCE_KINDS.notice;
    const n = a.dueDate ? daysUntil(a.dueDate) : null;
    const seenIt = () => fresh && markSeen(user.id, [a.id]);
    return (
      <article className={`ann-card ann-${a.kind} ${fresh ? "is-new" : ""} ${a.pinned ? "is-pinned" : ""}`}>
        <div className="ann-head">
          <span className={`badge ${k.badge}`}>{k.icon} {k.label}</span>
          {fresh && <span className="ann-new">Mới</span>}
          {a.pinned && <span className="ann-pin" title="Đã ghim">📌 Ghim</span>}
          <span className="ann-project">{a.projectName}</span>
        </div>
        <h3 className="ann-title">{a.title}</h3>
        <div className="ann-meta">
          <Avatar name={a.byName} id={a.by} size={24} />
          <span><b>{a.byName}</b> · {ROLE[a.byRole] || ""} · {formatDateTime(a.at)}{a.editedAt ? " · đã sửa" : ""}</span>
        </div>
        {a.body && <p className="ann-body">{a.body}</p>}
        {a.dueDate && (
          <div className={`ann-due ${n < 0 ? "late" : n <= 2 ? "soon" : ""}`}>
            ◷ Hạn nộp: <b>{formatDate(a.dueDate)}</b> · {dueLabel(a.dueDate)}
          </div>
        )}
        {(a.links || []).length > 0 && (
          <div className="ann-files">
            {a.links.map(l => {
              const [label, cls] = fileBadge(l);
              return (
                <a key={l.id} className="ann-file" href={l.url} target="_blank" rel="noopener noreferrer" onClick={seenIt}>
                  <i className={`ann-file-icon ${cls}`}>{label}</i>
                  <span className="ann-file-name">{l.name}<small>{linkKind(l.url)} ↗</small></span>
                </a>
              );
            })}
          </div>
        )}
        {a.teamNote && (a.teamNote.text || (a.teamNote.links || []).length > 0) && (
          <div className="team-note">
            <div className="team-note-head">📝 Nhóm trưởng bổ sung cho nhóm <small>{a.teamNote.byName} · {formatDateTime(a.teamNote.at)}</small></div>
            {a.teamNote.text && <p>{a.teamNote.text}</p>}
            {(a.teamNote.links || []).length > 0 && (
              <div className="ann-files">
                {a.teamNote.links.map(l => {
                  const [label, cls] = fileBadge(l);
                  return (
                    <a key={l.id} className="ann-file" href={l.url} target="_blank" rel="noopener noreferrer">
                      <i className={`ann-file-icon ${cls}`}>{label}</i>
                      <span className="ann-file-name">{l.name}<small>{linkKind(l.url)} ↗</small></span>
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        )}
        <div className="ann-actions">
          {fresh && <button className="btn btn-soft btn-small" onClick={seenIt}>✓ Đã xem</button>}
          {a.dueDate && canSchedule && n >= 0 && (scheduled
            ? <span className="chip chip-ok">✓ Đã có trong lịch của bạn</span>
            : <button className="btn btn-outline btn-small" onClick={() => actions.addPersonal({ title: `Nộp: ${a.title}`, type: "Bài tập", level: "Vừa", dueDate: a.dueDate, hours: 4 })}>+ Thêm hạn nộp vào lịch của tôi</button>)}
          {canEdit && project && <button className="btn btn-outline btn-small" onClick={onEdit}>✎ Sửa</button>}
          {canNote && project && a.kind === "topic" && <button className="btn btn-outline btn-small" title="Tách đề bài thành checklist yêu cầu để đối chiếu bài làm (gói Pro)" onClick={() => navigate(`/projects/${project.id}?tab=requirements&from=${a.id}`)}>✅ Kiểm tra yêu cầu đề bài <span className="tab-tag pro">Pro</span></button>}
          {canNote && project && <button className="btn btn-soft btn-small" onClick={onNote}>📝 {a.teamNote ? "Sửa phần bổ sung" : "Bổ sung cho nhóm"}</button>}
          {canManage && project && <>
            <button className="btn btn-outline btn-small" onClick={() => actions.updateAnnouncement(project, a.id, { pinned: !a.pinned }, a.pinned ? "Đã bỏ ghim" : "Đã ghim lên đầu")}>{a.pinned ? "Bỏ ghim" : "Ghim"}</button>
            <button className="btn btn-danger btn-small" onClick={() => { if (window.confirm(`Xoá bài "${a.title}"?`)) actions.deleteAnnouncement(project, a); }}>Xoá</button>
          </>}
        </div>
      </article>
    );
}

function Composer({ targets, initial, onClose, onSubmit }) {
  const editing = Boolean(initial);
  const [chosen, setChosen] = useState(() => new Set(targets.map(p => p.id)));
  const [form, setForm] = useState({
    kind: initial?.kind || "topic", title: initial?.title || "", body: initial?.body || "",
    dueDate: initial?.dueDate || "", pinned: Boolean(initial?.pinned)
  });
  const [links, setLinks] = useState(() => (initial?.links?.length ? initial.links.map(l => ({ ...l })) : [{ id: uid("l"), name: "", url: "" }]));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));
  const setLink = (id, k) => e => setLinks(ls => ls.map(l => (l.id === id ? { ...l, [k]: e.target.value } : l)));
  const toggle = id => setChosen(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const submit = async e => {
    e.preventDefault();
    setError("");
    if (!chosen.size) return setError("Chọn ít nhất một nhóm để gửi.");
    const filled = links.filter(l => l.url.trim());
    const bad = filled.find(l => !isValidUrl(l.url));
    if (bad) return setError(`Link "${bad.url}" không hợp lệ.`);
    const clean = filled.map(l => ({ id: l.id, url: normalizeUrl(l.url), name: l.name.trim() || linkKind(normalizeUrl(l.url)) }));
    // Link dán kèm trong nội dung (ví dụ chép từ tin nhắn Zalo) cũng được đưa vào danh sách tệp
    for (const url of form.body.match(URL_RE) || []) {
      if (!clean.some(l => l.url === url)) clean.push({ id: uid("l"), url, name: linkKind(url) });
    }
    setBusy(true);
    try {
      await onSubmit(targets.filter(p => chosen.has(p.id)), {
        kind: form.kind, title: form.title.trim(), body: form.body.trim(), dueDate: form.dueDate, pinned: form.pinned, links: clean
      });
    } catch { /* đã báo lỗi bằng toast */ } finally { setBusy(false); }
  };

  return (
    <Modal title={editing ? "Sửa bài đăng" : "Đăng đề tài / tài liệu"} onClose={onClose} wide>
      <form onSubmit={submit}>
        {!editing && targets.length > 1 && (
          <Field label="Gửi cho nhóm" hint="Giảng viên dạy nhiều nhóm có thể đăng một lần cho tất cả.">
            <div className="dep-list">
              {targets.map(p => (
                <label key={p.id} className="dep-item">
                  <input type="checkbox" checked={chosen.has(p.id)} onChange={() => toggle(p.id)} />
                  {p.name} <small>{p.course}</small>
                </label>
              ))}
            </div>
          </Field>
        )}
        <div className="form-grid">
          <Field label="Loại" htmlFor="an-kind">
            <select id="an-kind" value={form.kind} onChange={set("kind")}>
              {Object.entries(ANNOUNCE_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
          <Field label="Hạn nộp (nếu có)" htmlFor="an-due">
            <input id="an-due" type="date" value={form.dueDate} onChange={set("dueDate")} />
          </Field>
          <Field label="Tiêu đề" htmlFor="an-title" full>
            <input id="an-title" required value={form.title} onChange={set("title")} placeholder="VD: Đề tài cuối kỳ – Phân tích chiến lược marketing" />
          </Field>
          <Field label="Nội dung" htmlFor="an-body" full hint="Có thể dán nguyên tin nhắn từ Zalo – link trong nội dung sẽ tự được thêm vào danh sách tệp.">
            <textarea id="an-body" rows={5} value={form.body} onChange={set("body")} placeholder="Yêu cầu, cách chấm điểm, quy định nộp bài..." />
          </Field>
        </div>

        <div className="dep-label" style={{ marginTop: 4 }}>Tệp / link tài liệu</div>
        <div className="ann-link-rows">
          {links.map(l => (
            <div key={l.id} className="ann-link-row">
              <input value={l.url} onChange={setLink(l.id, "url")} placeholder="Link Google Drive, Docs, OneDrive, PDF..." aria-label="Link" />
              <input value={l.name} onChange={setLink(l.id, "name")} placeholder="Tên tệp (tuỳ chọn)" aria-label="Tên tệp" />
              {links.length > 1 && <button type="button" className="icon-mini" onClick={() => setLinks(ls => ls.filter(x => x.id !== l.id))} title="Bỏ">×</button>}
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-soft btn-small" onClick={() => setLinks(ls => [...ls, { id: uid("l"), name: "", url: "" }])}>+ Thêm link</button>
        <small className="field-hint">Tệp đang nằm trên máy? Tải lên Google Drive, bấm Chia sẻ → "Bất kỳ ai có đường liên kết", rồi dán link vào đây.</small>

        <label className="dep-item" style={{ margin: "14px 0 4px" }}>
          <input type="checkbox" checked={form.pinned} onChange={set("pinned")} /> Ghim lên đầu trang
        </label>
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Huỷ</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Đang lưu..." : editing ? "Lưu thay đổi" : "Đăng bài"}</button>
        </div>
      </form>
    </Modal>
  );
}

// Nhóm trưởng bổ sung ghi chú + link riêng cho nhóm vào bài của giảng viên (không sửa nội dung gốc)
function TeamNoteModal({ project, post, onClose }) {
  const { user, actions } = useApp();
  const [text, setText] = useState(post.teamNote?.text || "");
  const [links, setLinks] = useState(() => (post.teamNote?.links?.length ? post.teamNote.links.map(l => ({ ...l })) : [{ id: uid("l"), name: "", url: "" }]));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const setLink = (id, k) => e => setLinks(ls => ls.map(l => (l.id === id ? { ...l, [k]: e.target.value } : l)));

  const save = async e => {
    e.preventDefault();
    const filled = links.filter(l => l.url.trim());
    const bad = filled.find(l => !isValidUrl(l.url));
    if (bad) return setError(`Link "${bad.url}" không hợp lệ.`);
    const clean = filled.map(l => ({ id: l.id, url: normalizeUrl(l.url), name: l.name.trim() || linkKind(normalizeUrl(l.url)) }));
    const teamNote = text.trim() || clean.length ? { text: text.trim(), links: clean, by: user.id, byName: user.name, at: new Date().toISOString() } : null;
    setBusy(true);
    try {
      await actions.updateAnnouncement(project, post.id, { teamNote }, teamNote ? "Đã lưu phần bổ sung cho nhóm" : "Đã xoá phần bổ sung");
      onClose();
    } catch { /* toast */ } finally { setBusy(false); }
  };

  return (
    <Modal title="Bổ sung cho nhóm" onClose={onClose} wide>
      <form onSubmit={save}>
        <div className="callout callout-purple">
          Bài gốc của <b>{post.byName}</b> được giữ nguyên. Phần bổ sung hiện ngay bên dưới bài, dành cho <b>{project.name}</b> (giảng viên của nhóm cũng xem được).
        </div>
        <Field label="Ghi chú cho nhóm" htmlFor="tn-text" hint="VD: Nhóm mình chọn chủ đề Gen Z & TikTok Shop. Lan làm slide, Đạt làm khảo sát.">
          <textarea id="tn-text" rows={4} value={text} onChange={e => setText(e.target.value)} placeholder="Phân công, cách hiểu đề, lưu ý riêng của nhóm..." />
        </Field>
        <div className="dep-label">Link thêm của nhóm (tuỳ chọn)</div>
        <div className="ann-link-rows">
          {links.map(l => (
            <div key={l.id} className="ann-link-row">
              <input value={l.url} onChange={setLink(l.id, "url")} placeholder="Link Google Docs/Drive của nhóm..." aria-label="Link" />
              <input value={l.name} onChange={setLink(l.id, "name")} placeholder="Tên hiển thị (tuỳ chọn)" aria-label="Tên" />
              {links.length > 1 && <button type="button" className="icon-mini" onClick={() => setLinks(ls => ls.filter(x => x.id !== l.id))} title="Bỏ">×</button>}
            </div>
          ))}
        </div>
        <button type="button" className="btn btn-soft btn-small" onClick={() => setLinks(ls => [...ls, { id: uid("l"), name: "", url: "" }])}>+ Thêm link</button>
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn btn-outline" onClick={onClose}>Huỷ</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Đang lưu..." : "Lưu phần bổ sung"}</button>
        </div>
      </form>
    </Modal>
  );
}
