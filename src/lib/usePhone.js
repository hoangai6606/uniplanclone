// Điện thoại: màn hình hẹp ≤ 760px → dùng giao diện mobile riêng (thanh dưới, thẻ gọn), laptop giữ nguyên
import { useEffect, useState } from "react";
export const PHONE_QUERY = "(max-width: 760px)";
export function usePhone() {
  const get = () => typeof window !== "undefined" && Boolean(window.matchMedia?.(PHONE_QUERY).matches);
  const [phone, setPhone] = useState(get);
  useEffect(() => {
    const m = window.matchMedia?.(PHONE_QUERY);
    if (!m) return undefined;
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener ? m.addEventListener("change", on) : m.addListener(on);
    return () => (m.removeEventListener ? m.removeEventListener("change", on) : m.removeListener(on));
  }, []);
  return phone;
}
