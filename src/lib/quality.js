// Đo chất lượng trải nghiệm Education cho 2 phản hồi còn "Chưa đo":
//  #3 Quá nhiều thông báo → mỗi người, mỗi ngày ghi 1 lần: chuông đang có bao nhiêu thông báo, theo từng mức.
//  #5 Dự báo có đáng tin? → mỗi nhóm, mỗi ngày ghi 1 bản dự báo (khoảng ngày); khi nhóm xong hết việc ghi ngày xong thật,
//     Admin đối chiếu: lệch bao nhiêu ngày, ngày xong thật có nằm trong khoảng đã dự báo không.
// Chỉ ghi con số và mã nhóm đã băm (không đọc được ngược ra mã / tên nhóm), không ghi nội dung.
import { daysBetween } from "./date.js";

export const QUALITY_EVENTS = ["notice_load", "forecast_snap", "forecast_done"];
const TIER_KEYS = [["urgent", "u"], ["action", "a"], ["watch", "w"], ["info", "i"], ["low", "l"]];

/** Băm mã nhóm thành 8 ký tự – đủ để gom các bản dự báo của cùng một nhóm, không lộ mã thật. */
export function hashId(id = "") {
  let h = 2166136261;
  for (const c of String(id)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(36).padStart(7, "0").slice(0, 8);
}
const d8 = d => String(d || "").slice(0, 10).replace(/-/g, "");
const iso = s => (s && s.length === 8 ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : "");

// ---------- #3 Thông báo ----------
/** Danh sách thông báo (đã xếp mức) → "u1a2w0i3l0" (số mục từng mức; mục gom nhóm tính theo số thông báo gốc). */
export function noticeMeta(items = []) {
  const n = Object.fromEntries(TIER_KEYS.map(([t]) => [t, 0]));
  for (const i of items) if (n[i.tier] !== undefined) n[i.tier] += i.count || 1;
  return TIER_KEYS.map(([t, k]) => `${k}${Math.min(999, n[t])}`).join("");
}
export function parseNoticeMeta(meta = "") {
  const out = {};
  for (const [t, k] of TIER_KEYS) { const m = new RegExp(`${k}(\\d+)`).exec(meta); out[t] = m ? Number(m[1]) : 0; }
  out.total = TIER_KEYS.reduce((a, [t]) => a + out[t], 0);
  out.need = out.urgent + out.action;
  return out;
}
/**
 * Thống kê từ sự kiện notice_load: mỗi (người, ngày) lấy bản ghi đầu tiên.
 * → { userDays, users, avg, avgNeed, maxDay, over10, byTier: {urgent..low trung bình} } hoặc null khi chưa có dữ liệu.
 */
export function noticeStats(journey = [], fromIso = "") {
  const first = new Map();
  for (const e of journey) {
    if (e.e !== "notice_load" || !e.uid || (fromIso && e.at < fromIso)) continue;
    const k = `${e.uid}|${String(e.at).slice(0, 10)}`;
    if (!first.has(k) || e.at < first.get(k).at) first.set(k, e);
  }
  const rows = [...first.values()].map(e => parseNoticeMeta(e.meta));
  if (!rows.length) return null;
  const avg = f => Math.round((rows.reduce((a, r) => a + f(r), 0) / rows.length) * 10) / 10;
  return {
    userDays: rows.length,
    users: new Set([...first.keys()].map(k => k.split("|")[0])).size,
    avg: avg(r => r.total), avgNeed: avg(r => r.need),
    maxDay: Math.max(...rows.map(r => r.total)),
    over10: Math.round((rows.filter(r => r.total > 10).length / rows.length) * 100),
    byTier: Object.fromEntries(TIER_KEYS.map(([t]) => [t, avg(r => r[t])]))
  };
}

// ---------- #5 Dự báo ----------
/** Bản dự báo trong ngày: "p<hash>.l<YYYYMMDD>.h<YYYYMMDD>.o<việc mở>.m<ok|rough>" (≤ 50 ký tự). */
export function forecastSnapMeta({ projectId, low, high, open, mode }) {
  return `p${hashId(projectId)}.l${d8(low)}.h${d8(high || low)}.o${Math.min(999, open || 0)}.m${mode === "rough" ? "r" : "o"}`;
}
/** Nhóm đã xong hết việc: ngày xong thật = ngày duyệt việc cuối cùng. */
export function forecastDoneMeta({ projectId, end }) { return `p${hashId(projectId)}.e${d8(end)}`; }

export function parseForecastMeta(meta = "") {
  const get = k => (new RegExp(`(?:^|\\.)${k}([0-9a-z]+)`).exec(meta) || [])[1] || "";
  return { p: get("p"), low: iso(get("l")), high: iso(get("h")), end: iso(get("e")), open: Number(get("o") || 0), rough: get("m") === "r" };
}
/** Ngày xong thật của một nhóm (mọi việc đã duyệt) = lần duyệt cuối; chưa xong hết → null. */
export function actualFinish(tasks = []) {
  const live = tasks.filter(t => !t.deferred);
  if (!live.length || !live.every(t => t.status === "approved")) return null;
  const at = live.map(t => [...(t.reviews || [])].reverse().find(r => r.decision === "approved")?.at || t.approvedAt || "").filter(Boolean).sort().pop();
  return at ? at.slice(0, 10) : null;
}

/**
 * Đối chiếu dự báo với ngày xong thật. Mỗi nhóm: các bản dự báo ghi TRƯỚC ngày xong (mỗi ngày 1 bản),
 * sai số = |ngày dự báo sớm nhất − ngày xong thật|; "trúng khoảng" = ngày xong nằm trong [sớm nhất, muộn nhất].
 * → { tracking: số nhóm đang có dự báo, measured: số nhóm đã xong và có dự báo trước đó, snaps, avgErr, inRange (%), late (%), early (%), rows }
 */
export function forecastAccuracy(journey = []) {
  const snaps = new Map(), ends = new Map();
  for (const e of journey) {
    if (e.e === "forecast_snap") {
      const f = parseForecastMeta(e.meta);
      if (!f.p || !f.low) continue;
      const day = String(e.at).slice(0, 10);
      const m = snaps.get(f.p) || new Map();
      if (!m.has(day)) m.set(day, { ...f, day });
      snaps.set(f.p, m);
    } else if (e.e === "forecast_done") {
      const f = parseForecastMeta(e.meta);
      if (f.p && f.end && (!ends.has(f.p) || f.end < ends.get(f.p))) ends.set(f.p, f.end);
    }
  }
  const rows = [];
  for (const [p, end] of ends) {
    const list = [...(snaps.get(p)?.values() || [])].filter(s => s.day < end);
    if (!list.length) continue;
    const errs = list.map(s => daysBetween(s.low, end));
    const hit = list.filter(s => end >= s.low && end <= s.high).length;
    rows.push({ p, end, snaps: list.length, avgErr: errs.reduce((a, x) => a + Math.abs(x), 0) / errs.length, hit: hit / list.length, late: errs.filter(x => x > 0).length / list.length, early: errs.filter(x => x < 0).length / list.length });
  }
  const mean = f => (rows.length ? rows.reduce((a, r) => a + f(r), 0) / rows.length : 0);
  return {
    tracking: snaps.size, measured: rows.length, snaps: rows.reduce((a, r) => a + r.snaps, 0),
    avgErr: Math.round(mean(r => r.avgErr) * 10) / 10,
    inRange: Math.round(mean(r => r.hit) * 100), late: Math.round(mean(r => r.late) * 100), early: Math.round(mean(r => r.early) * 100),
    rows
  };
}
