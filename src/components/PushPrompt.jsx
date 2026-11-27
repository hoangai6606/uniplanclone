// Ô mời bật thông báo: tự hiện khi người dùng đã có nhóm mà thiết bị này chưa bật – bấm 1 lần là xong.
// Trình duyệt bắt buộc người dùng tự bấm "Cho phép" một lần; ONTA chỉ hỏi đúng lúc, không làm phiền:
// "Để sau" → hỏi lại sau 3 ngày, tối đa 3 lần; đã chặn trong trình duyệt thì không hỏi nữa.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { navigate } from "../lib/router.js";
import { pushSupported, isIOS, isStandalone, permission, enablePush, thisDevice } from "../lib/webpush.js";
import { track as jt } from "../lib/tracker.js";

const KEY = uid => `onta_pushask_${uid}`;
const AGAIN = 3 * 86400000, MAX = 3;
const readAsk = uid => { try { return JSON.parse(localStorage.getItem(KEY(uid)) || "{}"); } catch { return {}; } };
const writeAsk = (uid, v) => { try { localStorage.setItem(KEY(uid), JSON.stringify(v)); } catch { /* bỏ qua */ } };

export default function PushPrompt() {
  const { backend, user, projects, tasksByProject, notify } = useApp();
  const [prefs, setPrefs] = useState(null);
  const [devices, setDevices] = useState(null);
  const [busy, setBusy] = useState(false);
  const [, force] = useState(0);
  useEffect(() => (user ? backend?.watchPreferences?.(user.id, setPrefs) : undefined), [backend, user]);
  useEffect(() => (user ? backend?.watchPushDevices?.(user.id, setDevices) : undefined), [backend, user]);
  if (!user || !backend?.watchPushDevices || prefs === null || devices === null || !projects?.length) return null;

  const ios = isIOS() && !isStandalone();
  if (!pushSupported() && !ios) return null;
  const perm = permission();
  if (perm === "denied") return null;
  const mine = thisDevice(user.id);
  if (perm === "granted" && mine && devices.some(d => d.id === mine)) return null;
  const ask = readAsk(user.id);
  // Nhóm trưởng vừa nhờ bật (sau lần hỏi gần nhất) → hỏi lại dù đang trong thời gian chờ
  const leaderAsk = projects.map(p => ({ p, at: Date.parse(p.notifyAsk?.[user.id] || "") || 0 })).filter(x => x.at > (ask.at || 0) && Date.now() - x.at < 7 * 86400000).sort((a, b) => b.at - a.at)[0];
  if (!leaderAsk && ((ask.n || 0) >= MAX || (ask.at && Date.now() - ask.at < AGAIN))) return null;

  // Nói rõ đang có bao nhiêu việc của mình + hạn gần nhất → dễ thấy lợi ích hơn
  const open = projects.flatMap(p => (tasksByProject?.[p.id] || []).filter(t => t.assigneeId === user.id && !["approved", "done"].includes(t.status)));
  const near = open.map(t => t.dueDate).filter(Boolean).sort()[0];
  const mineOpen = open.length ? { n: open.length, due: near ? near.split("-").reverse().slice(0, 2).join("/") : "" } : null;
  const later = (final = false) => { writeAsk(user.id, { n: final ? MAX : (ask.n || 0) + 1, at: Date.now() }); force(x => x + 1); };
  const turnOn = async () => {
    setBusy(true);
    try {
      await enablePush(backend, user.id);
      await backend.savePreferences(user.id, { push: { ...(prefs.push || {}), enabled: true } });
      jt("push_on");
      notify("Đã bật thông báo. Đổi loại tin hoặc giờ yên lặng trong Cài đặt › Thông báo.", "success");
      force(x => x + 1);
    } catch (e) {
      notify(e.message, "error");
      if (permission() === "denied") later(true);
    } finally { setBusy(false); }
  };

  return (
    <div className="pp" role="region" aria-label="Bật thông báo">
      <span className="pp-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></svg></span>
      {ios ? (
        <>
          <span className="pp-t"><b>Nhận thông báo ONTA trên iPhone</b><small>Bấm <b>Chia sẻ</b> ở thanh dưới Safari → <b>Thêm vào Màn hình chính</b>, rồi mở ONTA từ biểu tượng mới – ONTA sẽ hỏi bật thông báo.</small></span>
          <span className="pp-a"><button className="pp-btn ghost" onClick={() => later()}>Đã hiểu</button></span>
        </>
      ) : (
        <>
          <span className="pp-t"><b>{leaderAsk ? `${leaderAsk.p.members?.[leaderAsk.p.leaderId]?.name || "Nhóm trưởng"} nhờ bạn bật thông báo` : mineOpen ? `Bạn đang có ${mineOpen.n} việc – bật thông báo để không lỡ hạn` : "Bật thông báo để không lỡ việc"}</b><small>{mineOpen?.due ? `Việc gần hạn nhất: ${mineOpen.due}. ` : ""}Báo ngay khi bạn được giao việc, có bài chờ duyệt hoặc sắp đến hạn – kể cả khi không mở ONTA. Không gửi lúc 22:00–07:00.</small></span>
          <span className="pp-a">
            <button className="pp-btn" disabled={busy} onClick={turnOn}>{busy ? "Đang bật…" : "Bật thông báo"}</button>
            <button className="pp-btn ghost" disabled={busy} onClick={() => later()}>Để sau</button>
            <button className="pp-link" onClick={() => navigate("/account")}>Tuỳ chọn</button>
          </span>
        </>
      )}
    </div>
  );
}
