// Router nhỏ dựa trên hash (#/projects/abc?tab=rescue) – chạy được trên mọi hosting tĩnh, không cần cấu hình.
import { useSyncExternalStore } from "react";

function read() {
  const raw = window.location.hash.replace(/^#/, "") || "/";
  const [path, qs = ""] = raw.split("?");
  return { path: path || "/", query: Object.fromEntries(new URLSearchParams(qs)), raw };
}

let snapshot = typeof window !== "undefined" ? read() : { path: "/", query: {}, raw: "/" };

function subscribe(cb) {
  const handler = () => {
    snapshot = read();
    cb();
  };
  window.addEventListener("hashchange", handler);
  return () => window.removeEventListener("hashchange", handler);
}

export function useRoute() {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

export function navigate(to, { replace = false } = {}) {
  const target = `#${to}`;
  if (replace) {
    window.history.replaceState(null, "", target);
    snapshot = read();
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  } else if (window.location.hash !== target) {
    window.location.hash = to;
  }
  window.scrollTo({ top: 0 });
}

/** So khớp "/projects/:id" với path, trả về params hoặc null. */
export function match(pattern, path) {
  const a = pattern.split("/").filter(Boolean);
  const b = path.split("/").filter(Boolean);
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(":")) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}
