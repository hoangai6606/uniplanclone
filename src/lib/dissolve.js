// Giải tán nhóm: nhóm được ẩn ngay, giữ 7 ngày để nhóm trưởng khôi phục, quá hạn máy chủ xoá sạch.
export const DISSOLVE_DAYS = 7;
const DAY = 24 * 3600 * 1000;

export const purgeAtOf = (now = new Date()) => new Date(now.getTime() + DISSOLVE_DAYS * DAY).toISOString();

export const dissolveDaysLeft = (project, now = Date.now()) => Math.max(0, Math.ceil((new Date(project.purgeAt).getTime() - now) / DAY));

/** Các nhóm đã hết thời gian khôi phục. */
export const expiredGroups = (projects, now = Date.now()) => projects.filter(p => p.dissolvedAt && p.purgeAt && new Date(p.purgeAt).getTime() <= now);

/** Những gì sẽ mất, để nhóm trưởng thấy trước khi xác nhận. */
export function dissolveImpact(project, tasks = []) {
  return {
    tasks: tasks.length,
    materials: (project.materials || []).length,
    members: Object.values(project.members || {}).filter(m => m.role !== "teacher").length
  };
}
