import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { Avatar, Card, Empty, Field, Modal } from "../components/ui.jsx";
import { PageHero } from "../components/Hero.jsx";
import { ANNOUNCE_KINDS, ROLE } from "../lib/constants.js";
import { roleOf } from "../lib/task.js";
import { daysUntil, dueLabel, formatDate, formatDateTime } from "../lib/date.js";
import { isValidUrl, linkKind, normalizeUrl, uid } from "../lib/utils.js";
import { markSeen, useSeen } from "../lib/seen.js";

const URL_RE = /https?:\/\/[^\s<>"')]+/g;

// Nhãn + màu cho ô biểu tượng tệp, đoán theo đuôi file hoặc loại link.
function fileBadge({ name = "", url = "" }) {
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

export default function DocsPage() {
  const { user, projects, announcements, personal, actions, openModal } = useApp();
  const seen = useSeen(user.id);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const [pid, setPid] = useState("all");
  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState(null);
  const [noting, setNoting] = useState(null);

  const postable = projects.filter(p => ["leader", "teacher"].includes(roleOf(p, user.id)));
  const isNew = a => a.by !== user.id && !seen.has(a.id);
  const unread = announcements.filter(isNew);
  const upcoming = announcements.filter(a => a.dueDate && daysUntil(a.dueDate) >= 0);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return announcements.filter(a =>
      (kind === "all" || a.kind === kind) &&
      (pid === "all" || a.projectId === pid) &&
      (!term || [a.title, a.body, a.byName, a.projectName, ...(a.links || []).map(l => l.name)].join(" ").toLowerCase().includes(term)));
  }, [announcements, q, kind, pid]);

  const inMyCalendar = a => personal.some(x => x.title === `Nộp: ${a.title}` && x.dueDate === a.dueDate);

  return (
    <>
      <PageHero art="planner" tone="violet" eyebrow="Từ giảng viên"
        title="Đề tài, tài liệu, lịch nộp – không cần lục Zalo"
        text="Mọi thứ thầy cô giao cho các nhóm của bạn được gom về đây: đề bài, file tài liệu, thông báo và hạn nộp."
        actions={<>
          {postable.length > 0 && <button className="btn btn-primary" onClick={() => setComposing(true)}>+ Đăng đề tài / tài liệu</button>}
          {unread.length > 0 && <button className="btn btn-glass" onClick={() => markSeen(user.id, unread.map(a => a.id))}>Đánh dấu đã xem hết</button>}
        </>}
        chips={[
          { icon: "✉", tone: unread.length ? "red" : "green", value: unread.length, label: "bài mới chưa xem" },
          { icon: "◷", tone: "yellow", value: upcoming.length, label: "hạn nộp sắp tới" }
        ]} />

      <Card>
        <div className="docs-toolbar">
          <input className="docs-search" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm theo tên đề tài, tên file, người đăng..." aria-label="Tìm kiếm" />
          {projects.length > 1 && (
            <select className="filter-select" value={pid} onChange={e => setPid(e.target.value)} aria-label="Lọc theo nhóm">
              <option value="all">Tất cả nhóm</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
        </div>
        <div className="filter-row">
          <button className={`filter-btn ${kind === "all" ? "active" : ""}`} onClick={() => setKind("all")}>
            Tất cả <span className="filter-count">{announcements.length}</span>
          </button>
          {Object.entries(ANNOUNCE_KINDS).map(([k, v]) => (
            <button key={k} className={`filter-btn ${kind === k ? "active" : ""}`} onClick={() => setKind(k)}>
              {v.icon} {v.label} <span className="filter-count">{announcements.filter(a => a.kind === k).length}</span>
            </button>
          ))}
        </div>

        <div className="ann-list">
          {list.map(a => {
            const project = projects.find(p => p.id === a.projectId);
            const isLeader = roleOf(project, user.id) === "leader";
            // Người đăng sửa được bài của mình; nhóm trưởng sửa được bài trong nhóm,
            // trừ bài của giảng viên (giữ nguyên văn đề) – khi đó nhóm trưởng dùng "Bổ sung cho nhóm".
            const canEdit = a.by === user.id || (isLeader && a.byRole !== "teacher");
            return (
              <AnnCard key={a.projectId + a.id} a={a} project={project} isNew={isNew(a)}
                canManage={a.by === user.id || isLeader}
                canEdit={canEdit}
                canNote={isLeader && a.byRole === "teacher"}
                onEdit={() => setEditing({ project, post: a })}
                onNote={() => setNoting({ project, post: a })}
                canSchedule={roleOf(project, user.id) !== "teacher"}
                scheduled={inMyCalendar(a)} />
            );
          })}
          {!list.length && (
            <Empty>
              {announcements.length
                ? "Không có bài nào khớp bộ lọc."
                : projects.length
                  ? <>Chưa có đề tài hay tài liệu nào. Khi giảng viên đăng, bạn sẽ thấy ngay ở đây.<br />Giảng viên chưa dùng UniPlan? <b>Nhóm trưởng</b> có thể chuyển tiếp đề bài từ Zalo vào đây.</>
                  : <div className="docs-empty">
                      <div><b>Bạn chưa ở trong nhóm nào</b>, nên chưa có đề tài để hiện.</div>
                      <ol className="docs-steps">
                        <li><b>Sinh viên:</b> nhập mã nhóm 6 ký tự do nhóm trưởng gửi.</li>
                        <li><b>Nhóm trưởng:</b> tạo nhóm, rồi chuyển tiếp đề bài thầy cô gửi trên Zalo vào đây.</li>
                        <li><b>Giảng viên:</b> nhập <i>mã giảng viên</i> của nhóm để đăng đề tài, tài liệu cho cả lớp.</li>
                      </ol>
                    </div>}
            </Empty>
          )}
          {!projects.length && (
            <div className="docs-empty-actions">
              <button className="btn btn-primary" onClick={() => openModal("join")}>Nhập mã nhóm</button>
              <button className="btn btn-outline" onClick={() => openModal("project")}>+ Tạo nhóm</button>
            </div>
          )}
        </div>
      </Card>

      {composing && <Composer targets={postable} onClose={() => setComposing(false)}
        onSubmit={async (chosen, item) => { await actions.postAnnouncement(chosen, item); setComposing(false); }} />}
      {editing && <Composer targets={[editing.project]} initial={editing.post} onClose={() => setEditing(null)}
        onSubmit={async (_, item) => {
          await actions.updateAnnouncement(editing.project, editing.post.id, { ...item, editedAt: new Date().toISOString() }, "Đã lưu thay đổi");
          setEditing(null);
        }} />}
      {noting && <TeamNoteModal project={noting.project} post={noting.post} onClose={() => setNoting(null)} />}
    </>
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
