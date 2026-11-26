// Ghi số liệu chất lượng (phản hồi #3 và #5) – chạy nền, mỗi ngày tối đa 1 lần cho mỗi người / mỗi nhóm trên trình duyệt này.
// Không phải thao tác của người dùng nên KHÔNG tính vào DAU / người hoạt động (journey.js → PASSIVE).
import { useEffect } from "react";
import { useApp } from "../context/AppContext.jsx";
import { track } from "./tracker.js";
import { todayStr } from "./date.js";
import { roleOf } from "./task.js";
import { forecastRange } from "./forecast.js";
import { blockOf } from "./blocking.js";
import { noticeMeta, forecastSnapMeta, forecastDoneMeta, actualFinish, hashId } from "./quality.js";

export function useQualityLog(notices = []) {
  const { user, projects, tasksByProject, forecasts, projectsLoaded } = useApp();
  const ready = Object.keys(forecasts || {}).length;
  useEffect(() => {
    if (!user || !projectsLoaded) return undefined;
    // Chờ dữ liệu việc của các nhóm tải xong rồi mới ghi, để không ghi nhầm "0 thông báo"
    const timer = setTimeout(() => {
      const today = todayStr();
      const mark = (k, value) => {
        const key = `onta_q_${user.id}_${k}`;
        try { if (localStorage.getItem(key) === value) return false; localStorage.setItem(key, value); } catch { /* không lưu được thì vẫn ghi */ }
        return true;
      };
      if (mark("nl", today)) track("notice_load", { meta: noticeMeta(notices) });
      for (const p of projects) {
        if (roleOf(p, user.id) === "teacher") continue;
        const tasks = tasksByProject[p.id] || [];
        const h = hashId(p.id);
        const end = actualFinish(tasks);
        if (end) { if (mark(`fd_${h}`, end)) track("forecast_done", { meta: forecastDoneMeta({ projectId: p.id, end }) }); continue; }
        const f = forecasts[p.id];
        if (!f) continue;
        const r = forecastRange(p, tasks, f, today, blockOf);
        if (r.mode === "none" || !r.low) continue;
        const open = tasks.filter(t => !t.deferred && t.status !== "approved").length;
        if (mark(`fs_${h}`, today)) track("forecast_snap", { meta: forecastSnapMeta({ projectId: p.id, low: r.low, high: r.high, open, mode: r.mode }) });
      }
    }, 5000);
    return () => clearTimeout(timer);
  }, [user?.id, projectsLoaded, projects.length, ready, notices.length]); // eslint-disable-line react-hooks/exhaustive-deps
}
