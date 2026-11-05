// Thùng rác tài liệu nhóm: xoá là chuyển vào project.trash, giữ 30 ngày rồi tự dọn.
export const TRASH_DAYS = 30;
const DAY = 24 * 3600 * 1000;

/** Bỏ các mục đã quá hạn giữ. */
export const purgeTrash = (trash = [], now = Date.now()) => trash.filter(x => now - new Date(x.deletedAt).getTime() < TRASH_DAYS * DAY);

export function moveToTrash(project, id, by, now = new Date()) {
  const item = (project.materials || []).find(m => m.id === id);
  if (!item) return null;
  return {
    materials: project.materials.filter(m => m.id !== id),
    trash: [...purgeTrash(project.trash, now.getTime()), { ...item, deletedAt: now.toISOString(), deletedBy: by }]
  };
}

export function restoreFromTrash(project, id) {
  const item = (project.trash || []).find(m => m.id === id);
  if (!item) return null;
  const { deletedAt, deletedBy, ...material } = item;
  return { materials: [...(project.materials || []), material], trash: project.trash.filter(m => m.id !== id) };
}

export const removeFromTrash = (project, id) => ({ trash: (project.trash || []).filter(m => m.id !== id) });

/** Số ngày còn lại trước khi tự dọn. */
export const trashDaysLeft = (item, now = Date.now()) => Math.max(0, TRASH_DAYS - Math.floor((now - new Date(item.deletedAt).getTime()) / DAY));
