import { useEffect } from "react";
import { STATUS, PRIORITY } from "../lib/constants.js";
import { initials, avatarColor } from "../lib/utils.js";
import { isOverdue, isDone } from "../lib/task.js";

export function Modal({ title, onClose, children, wide = false }) {
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop show" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${wide ? "modal-wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-header">
          <h2 className="modal-title">{title}</h2>
          <button className="close-btn" onClick={onClose} aria-label="Đóng">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function StatusBadge({ task }) {
  if (task.deferred && !isDone(task)) return <span className="badge badge-gray" title="Nhóm trưởng tạm gác việc này để kịp deadline">Tạm gác</span>;
  if (isOverdue(task) && task.status !== "submitted") {
    return <span className="badge badge-red">Quá hạn · {STATUS[task.status]?.label}</span>;
  }
  const s = STATUS[task.status] || STATUS.todo;
  return <span className={`badge ${s.badge}`}>{s.label}</span>;
}

export function PriorityBadge({ priority }) {
  const p = PRIORITY[priority] || PRIORITY.medium;
  return <span className={`badge ${p.badge}`}>Ưu tiên {p.label.toLowerCase()}</span>;
}

export function Avatar({ name, id, size = 32 }) {
  return (
    <div className="avatar" style={{ background: avatarColor(id || name), width: size, height: size, fontSize: size * 0.36 }} title={name}>
      {initials(name)}
    </div>
  );
}

export function AvatarStack({ members, max = 5 }) {
  return (
    <div className="members">
      {members.slice(0, max).map(m => (
        <div key={m.id} className="member" style={{ background: avatarColor(m.id) }} title={m.name}>{initials(m.name)}</div>
      ))}
      {members.length > max && <div className="member" style={{ background: "#9aa0b4" }}>+{members.length - max}</div>}
    </div>
  );
}

export function Progress({ value, tone }) {
  const cls = tone === "red" ? "progress-bar contrib-bar-red" : tone === "green" ? "progress-bar contrib-bar-green" : "progress-bar";
  return <div className="progress"><div className={cls} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}

export function Empty({ children, action }) {
  return (
    <div className="empty">
      {children}
      {action && <div style={{ marginTop: 12 }}>{action}</div>}
    </div>
  );
}

export function Tabs({ tabs, active, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(t => (
        <button key={t.id} role="tab" aria-selected={active === t.id} className={`tab ${active === t.id ? "active" : ""}`} onClick={() => onChange(t.id)}>
          {t.label}
          {t.count ? <span className={`tab-count ${t.tone || ""}`}>{t.count}</span> : null}
          {t.tag ? <span className={`tab-tag ${t.tag.toLowerCase()}`}>{t.tag}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, htmlFor, hint, full, children }) {
  return (
    <div className={`form-group ${full ? "full" : ""}`}>
      {label && <label htmlFor={htmlFor}>{label}</label>}
      {children}
      {hint && <small className="field-hint">{hint}</small>}
    </div>
  );
}

export function Card({ title, description, actions, children, className = "", style }) {
  return (
    <div className={`card ${className}`} style={style}>
      {(title || actions) && (
        <div className="card-header">
          <div>
            {title && <h2 className="card-title">{title}</h2>}
            {description && <p className="card-description">{description}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </div>
      )}
      {children}
    </div>
  );
}

export function ExternalLink({ href, children, className = "btn btn-soft btn-small" }) {
  if (!href) return null;
  return <a className={className} href={href} target="_blank" rel="noopener noreferrer">{children}</a>;
}
