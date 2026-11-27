// Số điện thoại nhận tin Zalo (ZNS gửi theo số, dạng 84xxxxxxxxx). Chỉ nhận số di động Việt Nam.
// Đầu số di động: 03x, 05x, 07x, 08x, 09x (10 chữ số tính cả số 0).
export function normalizePhone(input) {
  let s = String(input || "").replace(/[\s.\-()]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("84")) s = "0" + s.slice(2);
  return /^0[35789]\d{8}$/.test(s) ? "84" + s.slice(1) : null;
}

// 84912345678 → 0912 345 678
export function formatPhone(p) {
  if (!/^84\d{9}$/.test(p || "")) return "";
  const s = "0" + p.slice(2);
  return `${s.slice(0, 4)} ${s.slice(4, 7)} ${s.slice(7)}`;
}

// Che bớt khi hiển thị: 0912 ••• 678
export const maskPhone = p => { const f = formatPhone(p); return f ? `${f.slice(0, 4)} ••• ${f.slice(9)}` : ""; };
