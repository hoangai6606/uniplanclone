// Giữ nội dung đang nhập trong tab này: tải lại trang hay lỗi mạng cũng không mất. Xoá khi về giá trị rỗng.
import { useCallback, useState } from "react";

const read = (key, initial) => {
  try { const raw = sessionStorage.getItem(key); return raw === null ? initial : JSON.parse(raw); } catch { return initial; }
};

export function useDraft(key, initial = "") {
  const [value, setValue] = useState(() => read(key, initial));
  const set = useCallback(next => {
    setValue(prev => {
      const v = typeof next === "function" ? next(prev) : next;
      try {
        if (v === "" || v === initial) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, JSON.stringify(v));
      } catch { /* bộ nhớ đầy hoặc bị chặn: vẫn dùng được, chỉ không giữ nháp */ }
      return v;
    });
  }, [key, initial]);
  const clear = useCallback(() => set(initial), [set, initial]);
  return [value, set, clear];
}
