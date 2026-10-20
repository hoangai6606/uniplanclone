// Ghi nhớ bài đăng nào người dùng đã xem (lưu trên trình duyệt) – dùng cho nhãn "Mới" và số đếm chưa đọc.
import { useEffect, useState } from "react";

const EVENT = "uniplan-seen";
const key = userId => `uniplan_seen_${userId}`;

export function getSeen(userId) {
  try { return new Set(JSON.parse(localStorage.getItem(key(userId)) || "[]")); } catch { return new Set(); }
}

export function markSeen(userId, ids) {
  const seen = getSeen(userId);
  ids.forEach(id => seen.add(id));
  try { localStorage.setItem(key(userId), JSON.stringify([...seen])); } catch { /* bỏ qua */ }
  window.dispatchEvent(new Event(EVENT));
}

export function useSeen(userId) {
  const [seen, setSeen] = useState(() => getSeen(userId));
  useEffect(() => {
    const refresh = () => setSeen(getSeen(userId));
    refresh();
    window.addEventListener(EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [userId]);
  return seen;
}
