// Phần dùng chung cho các không gian: chuyển không gian (S01), đọc dữ liệu workspace, tạo / tham gia.
import { useEffect, useMemo, useRef, useState } from "react";
import { track as jt } from "../lib/tracker.js";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { SPACES, SPACE_IDS, setSpace } from "../lib/spaces.js";
import { copyText } from "../lib/utils.js";
import { joinModeOf, isLocked, myPending, savePending } from "../lib/joinGate.js";
import "./ws-guard.css";
import { isOwnerEmail, billingWorkspaceId, effectivePlan, tierOf, combinePlans, personalBillingId } from "../lib/plans.js";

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

/** Gói Plus cá nhân (thô) của người đang đăng nhập. */
export function usePersonalSub() {
  const { backend, user } = useApp();
  const [sub, setSub] = useState(null);
  useEffect(() => {
    if (!backend?.watchGroupPlan || !user?.id) { setSub(null); return undefined; }
    return backend.watchGroupPlan(personalBillingId(user.id), setSub);
  }, [backend, user?.id]);
  return sub;
}

/** Gói Plus cá nhân đang có hiệu lực của người đang đăng nhập. */
export function usePersonalPlan() {
  const sub = usePersonalSub();
  return useMemo(() => effectivePlan(sub), [sub]);
}

/**
 * Quyền đang có hiệu lực trong một nhóm học tập (kind "project") hoặc workspace Work/Family.
 * Education: Pro của nhóm, hoặc Plus cá nhân của người đang xem (plan.personal = true).
 */
export function useGroupPlan(kind, id) {
  const { backend } = useApp();
  const [sub, setSub] = useState(null);
  const mine = usePersonalSub();
  useEffect(() => {
    if (!backend?.watchGroupPlan || !id) { setSub(null); return undefined; }
    return backend.watchGroupPlan(billingWorkspaceId(kind, id), setSub);
  }, [backend, kind, id]);
  return useMemo(() => (kind === "project" ? combinePlans(sub, mine) : effectivePlan(sub)), [kind, sub, mine]);
}

export function TierBadge({ plan, dark = false }) {
  const t = plan?.tier || "free";
  return (
    <button className={`tier-b ${t} ${dark ? "dark" : ""}`} title={t === "free" ? "Nhóm đang dùng gói Free – xem bảng giá" : plan.personal ? `Plus cá nhân của bạn đến ${shortDate(plan.until)}` : `Gói ${tierOf(t).name} của nhóm đến ${shortDate(plan.until)}`} onClick={() => navigate("/bang-gia")}>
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
          <button role="menuitem" onClick={() => go("/account?focus=tx")}>🧾 Lịch sử giao dịch</button>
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
  // Yêu cầu vào không gian (chỉ chủ xem được)
  const isOwner = ws?.ownerId === user.id;
  const [requests, setRequests] = useState([]);
  useEffect(() => {
    if (!ws || !isOwner || !backend.watchWsJoinRequests) { setRequests([]); return undefined; }
    return backend.watchWsJoinRequests(ws.id, setRequests, () => setRequests([]));
  }, [backend, ws?.id, isOwner]); // eslint-disable-line react-hooks/exhaustive-deps
  const pendKey = `${user.id}_ws_${type}`;
  const api = {
    create: name => run(async () => { const id = await backend.createWorkspace(user, { type, name }); select(id); jt("group_create", { space: type }); return id; }, "Đã tạo không gian"),
    join: async code => {
      const res = await run(() => backend.joinWorkspace(user, code));
      if (res.pending) {
        jt("group_join_request", { space: type });
        savePending(pendKey, [...myPending(pendKey).filter(x => x.projectId !== res.id), { projectId: res.id, code: res.code, at: new Date().toISOString() }]);
        notify(`Đã gửi yêu cầu. Khi ${type === "family" ? "chủ nhà" : "chủ workspace"} đồng ý, bạn sẽ vào được.`, "success");
        return res.id;
      }
      select(res.id); jt("group_join", { space: type }); notify("Đã tham gia", "success"); return res.id;
    },
    requests,
    isOwner,
    pendKey,
    approve: r => run(() => backend.approveWsJoin(ws.id, r), `Đã cho ${r.name} vào`),
    reject: r => run(() => backend.rejectWsJoin(ws.id, r.uid), `Đã từ chối ${r.name}`),
    setGuard: patch => run(() => backend.updateWorkspace(ws.id, patch), "Đã lưu cài đặt bảo vệ"),
    removeMember: m => run(() => backend.removeWsMember(ws.id, m.id), `Đã xoá ${m.name}`),
    regenerate: () => run(() => backend.regenerateWsCode(ws.id), "Đã tạo mã mới, mã cũ không còn dùng được"),
    rename: name => run(() => backend.updateWorkspace(ws.id, { name }), "Đã đổi tên"),
    add: (item, ok) => run(() => backend.addItem(ws.id, { ...item, by: user.id }), ok),
    update: (id, patch, ok) => run(() => backend.updateItem(ws.id, id, patch), ok),
    remove: (id, ok) => run(() => backend.deleteItem(ws.id, id), ok),
    copyInvite: async () => {
      jt("invite_sent", { space: type, meta: "message" });
      const ok = await copyText(`Mời bạn vào "${ws.name}" trên ONTA ${SPACES[type].name}.\n1. Mở ${window.location.origin}/#/auth/${type}\n2. Đăng nhập → nhập mã: ${ws.inviteCode}\n3. Chờ mình bấm đồng ý là vào được`);
      notify(ok ? "Đã sao chép lời mời – dán vào Zalo/Messenger." : "Không sao chép được.", ok ? "success" : "error");
    }
  };
  return { loading: list === null, list: list || [], ws, items, members, user, select, ...api };
}

// ---------- Chưa có workspace: tạo mới hoặc nhập mã ----------
// Yêu cầu vào Work / Family mình đã gửi, đang chờ chủ duyệt
function WsPending({ type }) {
  const { backend, user, notify } = useApp();
  const key = `${user.id}_ws_${type}`;
  const [list, setList] = useState([]);
  const [tick, setTick] = useState(0);
  useEffect(() => { const on = () => setTick(t => t + 1); window.addEventListener("onta-join-pending", on); return () => window.removeEventListener("onta-join-pending", on); }, []);
  useEffect(() => {
    let off = false;
    const check = async () => {
      const base = myPending(key); const out = [];
      for (const x of base) out.push({ ...x, status: await backend.checkWsJoinRequest(user, x.projectId).catch(() => "pending") });
      if (off) return;
      const keep = out.filter(x => x.status === "pending");
      if (keep.length !== base.length) savePending(key, keep);
      setList(out.filter(x => x.status !== "member"));
    };
    check(); const t = setInterval(check, 20000);
    return () => { off = true; clearInterval(t); };
  }, [backend, user, key, tick]);
  const owner = type === "family" ? "chủ nhà" : "chủ workspace";
  return list.map(x => (
    <div key={x.projectId} className="wg-wait">
      {x.status === "pending"
        ? <><div><b>Đang chờ {owner} duyệt</b><small>Bạn đã nhập mã {x.code}. Khi được đồng ý, trang sẽ tự mở.</small></div>
          <button type="button" onClick={async () => { try { await backend.cancelWsJoinRequest(user, x.projectId); savePending(key, myPending(key).filter(y => y.projectId !== x.projectId)); notify("Đã huỷ yêu cầu", "success"); } catch (e) { notify(e?.message || "Không huỷ được", "error"); } }}>Huỷ yêu cầu</button></>
        : <><div><b>Yêu cầu (mã {x.code}) không còn</b><small>{owner[0].toUpperCase() + owner.slice(1)} đã từ chối hoặc đã đổi mã. Hãy nhắn họ nếu bạn đúng là người được mời.</small></div>
          <button type="button" onClick={() => setList(l => l.filter(y => y.projectId !== x.projectId))}>Đã hiểu</button></>}
    </div>
  ));
}

// Bảo vệ không gian: duyệt người vào, khoá, đổi mã, xoá thành viên (chỉ chủ)
export function WsGuard({ w, type }) {
  const [busy, setBusy] = useState(false);
  if (!w.ws || !w.isOwner) return null;
  const approve = joinModeOf(w.ws) === "approve";
  const locked = isLocked(w.ws);
  const act = fn => async () => { setBusy(true); try { await fn(); } catch { /* đã báo */ } finally { setBusy(false); } };
  const owner = type === "family" ? "chủ nhà" : "chủ workspace";
  return (
    <section className={`wg wg-${type}`}>
      <h3>Bảo vệ {type === "family" ? "nhà" : "workspace"}</h3>
      <p className="wg-sub">Biết mã mời chưa đủ để xem dữ liệu – chỉ người bạn đồng ý mới vào được. Máy chủ kiểm tra, không chỉ ẩn trên giao diện.</p>
      {w.requests.length > 0 && (
        <div className="wg-reqs">
          <b>Đang chờ bạn duyệt ({w.requests.length})</b>
          {w.requests.map(r => (
            <div key={r.uid} className="wg-req">
              <span><b>{r.name}</b><small>{r.email} · nhập mã {r.code}</small></span>
              <button className="wg-ok" disabled={busy} onClick={act(() => w.approve(r))}>Đồng ý</button>
              <button disabled={busy} onClick={act(() => w.reject(r))}>Từ chối</button>
            </div>
          ))}
          <small>Không quen người này? Từ chối rồi bấm <b>Đổi mã</b>.</small>
        </div>
      )}
      <label className="wg-opt"><input type="checkbox" checked={approve} disabled={busy || locked} onChange={act(() => w.setGuard({ joinMode: approve ? "open" : "approve" }))} />
        <span><b>Duyệt người vào</b><small>{approve ? `Đang bật: người nhập mã phải chờ bạn đồng ý.` : "Đang tắt: ai có mã là vào ngay và xem được dữ liệu. Nên bật lại."}</small></span></label>
      <label className="wg-opt"><input type="checkbox" checked={locked} disabled={busy} onChange={act(() => w.setGuard({ locked: !locked }))} />
        <span><b>Khoá</b><small>{locked ? "Đang khoá: không ai vào thêm được, kể cả có mã." : "Bật khi đã đủ người – không ai vào thêm được, kể cả có mã."}</small></span></label>
      <div className="wg-code"><span>Mã mời hiện tại: <b>{w.ws.inviteCode}</b></span>
        <button disabled={busy} onClick={act(async () => { if (window.confirm("Tạo mã mới? Mã cũ sẽ không dùng được nữa.")) await w.regenerate(); })}>Đổi mã</button></div>
      {w.members.length > 1 && (
        <div className="wg-mems">
          <b>Thành viên</b>
          {w.members.filter(m => m.id !== w.user.id).map(m => (
            <div key={m.id} className="wg-req"><span><b>{m.name}</b><small>{m.email}</small></span>
              <button className="wg-del" disabled={busy} onClick={act(async () => { if (window.confirm(`Xoá ${m.name}? Người này sẽ không xem được dữ liệu nữa.`)) await w.removeMember(m); })}>Xoá</button></div>
          ))}
        </div>
      )}
      <p className="wg-sub">Người mới chỉ được thêm khi {owner} đồng ý.</p>
    </section>
  );
}

// Báo chủ có người xin vào (hiện ở đầu trang)
export function WsRequestBanner({ w, onOpen }) {
  if (!w.isOwner || !w.requests.length) return null;
  return <button className="wg-banner" onClick={onOpen}><b>{w.requests.length} người xin vào</b><span>{w.requests.map(r => r.name).join(", ")} · bấm để duyệt</span></button>;
}

export function WorkspaceGate({ type, onCreate, onJoin, copy }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const go = fn => async e => { e.preventDefault(); setBusy(true); try { await fn(); } catch { /* đã báo */ } finally { setBusy(false); } };
  return (
    <div className={`sp-gate sp-gate-${type}`}>
      <div className="sp-gate-hero"><span>{SPACES[type].icon}</span><h1>{copy.title}</h1><p>{copy.text}</p></div>
      <WsPending type={type} />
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
