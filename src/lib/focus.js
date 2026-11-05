// Trạng thái "đang trong phiên tập trung" (Pomodoro đang chạy): cảnh báo thông thường tạm ẩn cho tới khi dừng.
import { useSyncExternalStore } from "react";

let focusing = false;
const listeners = new Set();

export function setFocusing(value) {
  if (focusing === value) return;
  focusing = value;
  listeners.forEach(fn => fn());
}

export function useFocusing() {
  return useSyncExternalStore(fn => { listeners.add(fn); return () => listeners.delete(fn); }, () => focusing);
}
