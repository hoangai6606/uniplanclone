// Phần dùng chung cho các không gian: chuyển không gian (S01), đọc dữ liệu workspace, tạo / tham gia.
import { useEffect, useMemo, useRef, useState } from "react";
import { track as jt } from "../lib/tracker.js";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { SPACES, SPACE_IDS, setSpace } from "../lib/spaces.js";
import { copyText } from "../lib/utils.js";
import { isOwnerEmail, billingWorkspaceId, effectivePlan, tierOf } from "../lib/plans.js";

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const addDaysISO = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const daysFrom = iso => (iso ? Math.round((new Date(`${iso}T00:00:00`) - new Date(`${todayISO()}T00:00:00`)) / 86400000) : null);
export const shortDate = iso => (iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : "—");
const PALETTE = ["#6366f1", "#f97316", "#10b981", "#ec4899", "#0ea5e9", "#eab308", "#8b5cf6", "#ef4444"];
export const colorOf = id => PALETTE[[...String(id || "")].reduce((s, ch) => s + ch.charCodeAt(0), 0) % PALETTE.length];
export const initials = (name = "?") => name.trim().split(/\s+/).slice(-2).map(w => w[0]).join("").toUpperCase();

export function Face({ id, name, size = 28, ring }) {
  return <span className="sp-face" title={name} style={{ width: size, height: size, fontSize: size * 0.38, background: colorOf(id), boxShadow: ring ? `0 0 0 2px ${ring}` : undefined }}>{initials(name)}</span>;
}

// ---------- S01 Chuyển không gian, không cần đăng nhập lại ----------
export function SpaceSwitcher({ current, dark = false, brand = false }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const s = SPACES[current];
  return (
    <div className={`sp-switch ${dark ? "dark" : ""}`} ref={ref}>
      {brand ? (
        <button className="sp-brand" onClick={() => setOpen(o => !o)} title="ONTA, bấm để chuyển không gian">
          <svg viewBox="0 0 40 40" width="38" height="38" aria-hidden="true"><path d="M20 6L2 15l18 9 18-9z" fill="#1e3a8a" /><path d="M9 21v8c3.2 3.4 7 5 11 5s7.800-1.600 11-5v-8l-11 5.500z" fill="#2563eb" /><path d="M36 16v9" stroke="#1e3a8a" strokeWidth="2.400" strokeLinecap="round" /></svg>
          <span><b>ONTA</b><small>Your Study Partner</small></span>
        </button>
      ) : (
        <button className="sp-switch-btn" onClick={() => setOpen(o => !o)}>
          <span className="sp-switch-ic" style={{ background: s.color }}>{s.icon}</span>
          <span className="sp-switch-t"><small>ONTA</small><b>{s.name}</b></span>
          <span className="sp-caret">▾</span>
        </button>
      )}
      {open && (
        <div className="sp-switch-menu">
          <small>Chuyển không gian</small>
          {SPACE_IDS.map(id => (
            <button key={id} className={id === current ? "on" : ""} onClick={() => { setOpen(false); setSpace(id); navigate(`/app/${id}`); }}>
              <span className="sp-switch-ic" style={{ background: SPACES[id].color }}>{SPACES[id].icon}</span>
              <span><b>{SPACES[id].name}</b><small>{SPACES[id].vi}</small></span>
              {id === current && <em>✓</em>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Gói đang có hiệu lực của một nhóm học tập (kind "project") hoặc workspace Work/Family. */
export function useGroupPlan(kind, id) {
  const { backend } = useApp();
  const [sub, setSub] = useState(null);
  useEffect(() => {
    if (!backend?.watchGroupPlan || !id) { setSub(null); return undefined; }
    return backend.watchGroupPlan(billingWorkspaceId(kind, id), setSub);
  }, [backend, kind, id]);
  return useMemo(() => effectivePlan(sub), [sub]);
}

export function TierBadge({ plan, dark = false }) {
  const t = plan?.tier || "free";
  return (
    <button className={`tier-b ${t} ${dark ? "dark" : ""}`} title={t === "free" ? "Nhóm đang dùng gói Free – xem bảng giá" : `Gói ${tierOf(t).name} đến ${shortDate(plan.until)}`} onClick={() => navigate("/bang-gia")}>
      {tierOf(t).name}
    </button>
  );
}

/** Có hiện lối vào Trang quản trị không (admin, hoặc chủ sở hữu chưa xác minh email). */
export function useShowAdmin() {
  const { isAdmin, mode, user } = useApp();
  return Boolean(isAdmin || (mode === "firebase" && isOwnerEmail(user?.email)));
}

// ---------- Menu avatar: tài khoản, quản trị, đăng xuất (giống các web phổ biến) ----------
export function UserMenu({ dark = false, up = false, size = 32, showName = false, subtitle = "" }) {
  const { user, actions } = useApp();
  const showAdmin = useShowAdmin();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const go = to => { setOpen(false); navigate(to); };
  return (
    <div className={`um ${dark ? "dark" : ""} ${up ? "up" : ""}`} ref={ref}>
      <button className="um-btn" onClick={() => setOpen(o => !o)} aria-label="Tài khoản" aria-expanded={open}>
        <Face id={user.id} name={user.name} size={size} />
        {showName && <span className="um-name"><b>{user.name}</b><small>{subtitle || user.email}</small></span>}
      </button>
      {open && (
        <div className="um-menu" role="menu">
          <div className="um-h">
            <b>{user.name}</b><small>{user.email}</small>
          </div>
          <button role="menuitem" onClick={() => go("/account")}>⚙️ Cài đặt tài khoản</button>
          <button role="menuitem" onClick={() => go("/bang-gia")}>💎 Bảng giá</button>
          {showAdmin && <button role="menuitem" onClick={() => go("/admin")}>🛡️ Trang quản trị</button>}
          <div className="um-sep" />
          <button role="menuitem" className="out" onClick={() => { setOpen(false); actions.signOut(); navigate("/"); }}>⎋ Đăng xuất</button>
        </div>
      )}
    </div>
  );
}

// ---------- Đọc workspace + items theo thời gian thực ----------
export function useWorkspace(type) {
  const { backend, user, notify } = useApp();
  const [list, setList] = useState(null);
  const [items, setItems] = useState([]);
  const key = `onta_ws_${type}`;
  const [currentId, setCurrentId] = useState(() => { try { return localStorage.getItem(key) || ""; } catch { return ""; } });

  useEffect(() => backend.watchWorkspaces(user.id, type, setList, () => setList([])), [backend, user.id, type]);
  const ws = useMemo(() => (list || []).find(w => w.id === currentId) || (list || [])[0] || null, [list, currentId]);
  useEffect(() => {
    if (!ws) { setItems([]); return undefined; }
    return backend.watchItems(ws.id, setItems, () => setItems([]));
  }, [backend, ws?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const select = id => { setCurrentId(id); try { localStorage.setItem(key, id); } catch { /* bỏ qua */ } };
  const run = async (fn, ok) => { try { const r = await fn(); if (ok) notify(ok, "success"); return r; } catch (e) { notify(e?.message || "Đã có lỗi xảy ra.", "error"); throw e; } };
  const members = ws ? Object.entries(ws.members || {}).map(([id, m]) => ({ id, ...m })) : [];
  const api = {
    create: name => run(async () => { const id = await backend.createWorkspace(user, { type, name }); select(id); jt("group_create", { space: type }); return id; }, "Đã tạo không gian"),
    join: code => run(async () => { const id = await backend.joinWorkspace(user, code); select(id); jt("group_join", { space: type }); return id; }, "Đã tham gia"),
    rename: name => run(() => backend.updateWorkspace(ws.id, { name }), "Đã đổi tên"),
    add: (item, ok) => run(() => backend.addItem(ws.id, { ...item, by: user.id }), ok),
    update: (id, patch, ok) => run(() => backend.updateItem(ws.id, id, patch), ok),
    remove: (id, ok) => run(() => backend.deleteItem(ws.id, id), ok),
    copyInvite: async () => {
      const ok = await copyText(`Mời bạn vào "${ws.name}" trên ONTA ${SPACES[type].name}.\n1. Mở ${window.location.origin}/#/auth/${type}\n2. Đăng nhập → nhập mã: ${ws.inviteCode}`);
      notify(ok ? "Đã sao chép lời mời – dán vào Zalo/Messenger." : "Không sao chép được.", ok ? "success" : "error");
    }
  };
  return { loading: list === null, list: list || [], ws, items, members, user, select, ...api };
}

// ---------- Chưa có workspace: tạo mới hoặc nhập mã ----------
export function WorkspaceGate({ type, onCreate, onJoin, copy }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const go = fn => async e => { e.preventDefault(); setBusy(true); try { await fn(); } catch { /* đã báo */ } finally { setBusy(false); } };
  return (
    <div className={`sp-gate sp-gate-${type}`}>
      <div className="sp-gate-hero"><span>{SPACES[type].icon}</span><h1>{copy.title}</h1><p>{copy.text}</p></div>
      <div className="sp-gate-cards">
        <form className="sp-gate-card" onSubmit={go(() => onCreate(name))}>
          <b>{copy.createTitle}</b>
          <input required value={name} onChange={e => setName(e.target.value)} placeholder={copy.placeholder} />
          <button disabled={busy || !name.trim()}>{copy.createBtn}</button>
        </form>
        <form className="sp-gate-card" onSubmit={go(() => onJoin(code))}>
          <b>Đã có mã mời?</b>
          <input required value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="VD: K7Q2XA" maxLength={8} className="sp-code" />
          <button className="ghost" disabled={busy || code.length < 4}>Tham gia</button>
        </form>
      </div>
    </div>
  );
}

// Hộp thoại đơn giản dùng chung
export function Sheet({ title, onClose, children, className = "" }) {
  useEffect(() => {
    const k = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className={`sp-sheet-bg ${className}`} onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sp-sheet" role="dialog" aria-label={title}>
        <div className="sp-sheet-h"><b>{title}</b><button onClick={onClose} aria-label="Đóng">×</button></div>
        {children}
      </div>
    </div>
  );
}
