export function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function inviteCode(length = 6) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  const rnd = (globalThis.crypto && crypto.getRandomValues) ? crypto.getRandomValues(new Uint32Array(length)) : null;
  for (let i = 0; i < length; i++) {
    const r = rnd ? rnd[i] : Math.floor(Math.random() * 1e9);
    out += chars[r % chars.length];
  }
  return out;
}

export function initials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
}

const COLORS = ["#6b63cf", "#e87861", "#36a687", "#d28d3e", "#7090d1", "#8b5fca", "#cf5f8a", "#3e9bb3"];
export function avatarColor(key = "") {
  let h = 0;
  for (const ch of String(key)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

export function normalizeUrl(value) {
  const v = String(value || "").trim();
  if (!v) return "";
  if (/^https?:\/\//i.test(v)) return v;
  return `https://${v}`;
}

export function isValidUrl(value) {
  try {
    const u = new URL(normalizeUrl(value));
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export function linkKind(url = "") {
  const u = url.toLowerCase();
  if (u.includes("docs.google.com/document")) return "Google Docs";
  if (u.includes("docs.google.com/spreadsheets")) return "Google Sheets";
  if (u.includes("docs.google.com/presentation")) return "Google Slides";
  if (u.includes("drive.google.com")) return "Google Drive";
  if (u.includes("canva.com")) return "Canva";
  if (u.includes("figma.com")) return "Figma";
  if (u.includes("notion.")) return "Notion";
  if (u.includes("github.com")) return "GitHub";
  if (u.includes("onedrive") || u.includes("sharepoint")) return "OneDrive";
  return "Liên kết";
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fallback bên dưới */ }
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  area.remove();
  return ok;
}

export function downloadFile(filename, content, type = "text/plain;charset=utf-8") {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function nowIso() {
  return new Date().toISOString();
}
