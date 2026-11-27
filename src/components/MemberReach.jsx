// Nhóm trưởng xem thành viên nào đã bật thông báo (điện thoại / máy tính / Zalo) – ai chưa bật chỉ nhận email lúc 8:00.
// "Nhắc bật" ghi projects/{pid}.notifyAsk.{uid} → thành viên thấy trên chuông + ô mời bật thông báo hiện lại.
import { useEffect, useState } from "react";
import { useApp } from "../context/AppContext.jsx";

/** Lựa chọn thông báo của các thành viên (đọc users/{uid}.preferences). */
export function useMemberReach(ids, on = true) {
  const { backend } = useApp();
  const [map, setMap] = useState({});
  const key = ids.join(",");
  useEffect(() => {
    if (!on || !backend.watchPreferences) return undefined;
    const offs = ids.map(id => backend.watchPreferences(id, p => setMap(m => ({ ...m, [id]: p || {} }))));
    return () => offs.forEach(f => f?.());
  }, [backend, key, on]); // eslint-disable-line react-hooks/exhaustive-deps
  return map;
}

export const reachOn = prefs => prefs?.push?.enabled === true;
const ASK_GAP = 24 * 3600000;

export function ReachChip({ project, member, prefs, isLeader }) {
  const { actions } = useApp();
  if (!prefs || member.role === "teacher") return null;
  const on = reachOn(prefs);
  const askedAt = project.notifyAsk?.[member.id];
  const recent = askedAt && Date.now() - Date.parse(askedAt) < ASK_GAP;
  return (
    <div className="mr-reach">
      <em className={`mr-chip ${on ? "on" : "off"}`} title={on ? "Nhận nhắc việc ngay trên điện thoại / máy tính / Zalo" : "Chưa bật thông báo – chỉ nhận email nhắc lúc 8:00"}>{on ? "🔔 Đã bật thông báo" : "✉ Chỉ nhận email"}</em>
      {isLeader && !on && (recent
        ? <small className="mr-asked">Đã nhắc</small>
        : <button className="btn btn-outline btn-small" onClick={() => actions.updateProject(project, { notifyAsk: { ...(project.notifyAsk || {}), [member.id]: new Date().toISOString() } }, null, `Đã nhắc ${member.name} bật thông báo – họ sẽ thấy trên chuông ONTA`)}>Nhắc bật</button>)}
    </div>
  );
}

/** Dòng tóm tắt cho nhóm trưởng: bao nhiêu người đã bật. */
export function ReachSummary({ people, reach }) {
  const list = people.filter(p => p.role !== "teacher" && reach[p.id]);
  if (!list.length) return null;
  const on = list.filter(p => reachOn(reach[p.id])).length;
  return <p className="mr-sum">{on}/{list.length} người đã bật thông báo{on < list.length ? " – người chưa bật chỉ nhận email lúc 8:00, dễ lỡ việc. Bấm “Nhắc bật” để nhờ họ bật." : " – cả nhóm được nhắc ngay khi có việc."}</p>;
}
