// Website công khai đọc nội dung CMS đã xuất bản và Cài đặt hệ thống (config/app) – thay đổi trong Admin hiện ngay, không cần deploy.
// Một kết nối dùng chung cho mọi component (không mở nhiều listener cho cùng một tài liệu).
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { useRoute } from "./router.js";
import { mergeContent } from "./cms.js";
import { withDefaults, flagOn } from "./siteConfig.js";

const stores = {};
function useShared(name, start) {
  const s = (stores[name] ||= { v: undefined, subs: new Set(), unsub: null });
  const [v, setV] = useState(s.v);
  useEffect(() => {
    if (!start) return undefined;
    s.subs.add(setV);
    if (!s.unsub) s.unsub = start(val => { s.v = val; s.subs.forEach(f => f(val)); }) || (() => {});
    else setV(s.v);
    return () => { s.subs.delete(setV); if (!s.subs.size) { s.unsub?.(); s.unsub = null; } };
  }, [name, Boolean(start)]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

/** Cài đặt hệ thống đã gộp mặc định. `loaded` = đã đọc xong từ máy chủ. */
export function useSiteConfig() {
  const { backend } = useApp();
  const raw = useShared("config/app", backend?.watchAppConfig ? cb => backend.watchAppConfig(cb) : null);
  return { ...withDefaults(raw || {}), loaded: raw !== undefined };
}

export const PREVIEW_KEY = k => `onta_cms_preview_${k}`;
/** Nội dung CMS đã xuất bản (gộp mặc định). Admin xem trước: ?cmsPreview=1 đọc bản nháp vừa mở trong Admin. */
export function useCms(key) {
  const { backend } = useApp();
  const { query } = useRoute();
  const pub = useShared(`cms/${key}`, backend?.watchCms ? cb => backend.watchCms(key, cb) : null);
  if (query?.cmsPreview) {
    try { const d = localStorage.getItem(PREVIEW_KEY(key)); if (d) return mergeContent(key, JSON.parse(d)); } catch { /* bỏ qua */ }
  }
  return mergeContent(key, pub?.content);
}

/** Cờ tính năng cho người đang dùng. */
export function useFlag(id) {
  const { user, isAdmin } = useApp();
  const cfg = useSiteConfig();
  return flagOn(cfg, id, { uid: user?.id || "", isAdmin: Boolean(isAdmin) });
}

/** Không gian còn nhận người mới không (cờ space_work / space_family + Cài đặt → Đăng ký). Người cũ vẫn dùng bình thường. */
export function useSpaceOpen() {
  const { user, isAdmin } = useApp();
  const cfg = useSiteConfig();
  return id => {
    if (cfg.signup?.[id] === false) return false;
    if (id === "work" || id === "family") return flagOn(cfg, `space_${id}`, { uid: user?.id || "", isAdmin: Boolean(isAdmin) });
    return true;
  };
}
/** Đăng ký mới có đang mở không, kèm lý do nếu đóng. */
export function useSignupState(space) {
  const cfg = useSiteConfig();
  const open = useSpaceOpen();
  if (cfg.maintenance?.on && cfg.maintenance?.blockSignup) return { open: false, why: cfg.maintenance.message || "ONTA đang bảo trì – tạm ngừng nhận tài khoản mới." };
  if (cfg.signup?.open === false) return { open: false, why: "ONTA đang tạm ngừng nhận tài khoản mới. Bạn vẫn đăng nhập được nếu đã có tài khoản." };
  if (space && !open(space)) return { open: false, why: "Không gian này đang tạm ngừng nhận người dùng mới." };
  return { open: true, why: "" };
}
