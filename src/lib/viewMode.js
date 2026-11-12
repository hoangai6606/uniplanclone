// Góc nhìn trang Hôm nay: "member" | "leader".
// Chỉ người đang là nhóm trưởng của ít nhất một nhóm (leaderId trong dữ liệu nhóm – thành viên không sửa được,
// Firestore chặn) mới chuyển được sang góc nhìn nhóm trưởng. Người khác luôn ở góc nhìn thành viên.
import { useEffect, useState } from "react";

const KEY = uid => `onta_view_${uid}`;
const EVT = "onta-view";

export function useViewMode(userId, isLeader) {
  const read = () => { try { return localStorage.getItem(KEY(userId)) || ""; } catch { return ""; } };
  const [saved, setSaved] = useState(read);
  useEffect(() => {
    const on = e => { if (e.detail?.uid === userId) setSaved(e.detail.mode); };
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, [userId]);
  const mode = isLeader ? (saved === "member" ? "member" : "leader") : "member";
  const setMode = m => {
    if (!isLeader) return;
    try { localStorage.setItem(KEY(userId), m); } catch { /* bỏ qua */ }
    setSaved(m);
    window.dispatchEvent(new CustomEvent(EVT, { detail: { uid: userId, mode: m } }));
  };
  return [mode, setMode];
}
