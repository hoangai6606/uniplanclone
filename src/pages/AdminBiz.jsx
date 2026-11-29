// ONTA Admin – Tổng quan theo giá trị sản phẩm (6 KPI + North Star + Rescue), đối soát dữ liệu, phân loại nội bộ / thử nghiệm.
// Sự kiện nghiệp vụ dựng trên máy chủ từ dữ liệu thật (lib/bizMetrics.js). Không có mẫu → "Chưa đo được", không hiện 0% sai nghĩa.
import { useMemo, useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { formatDateTime } from "../lib/date.js";
import { bizKpis, BIZ_EVENTS } from "../lib/bizMetrics.js";
import { Period } from "./AdminCenter.jsx";

const DAY = 86400000;
const NAME = { signup_completed: "Đăng ký", group_created: "Tạo nhóm", workspace_joined: "Tham gia nhóm", task_assigned: "Giao việc", task_handed_over: "Bàn giao", task_approved: "Duyệt", task_changes_requested: "Yêu cầu sửa", rescue_opened: "Mở Rescue", rescue_resolved: "Xử lý xong Rescue", task_block_reported: "Báo bị chặn", task_block_decided: "Quyết định khi bị chặn", update_requested: "Yêu cầu cập nhật", update_no_reply: "Chưa phản hồi cập nhật", task_claimed: "Tự nhận phần", task_acknowledged: "Xác nhận nhận việc", task_returned: "Trả lại việc" };
export const SEGMENTS = [["real", "Người dùng thực"], ["internal", "Nội bộ & thử nghiệm"], ["all", "Tất cả"]];

function show(k) {
  if (k.value == null) return { big: "Chưa đo được", sub: k.id === "activation" && k.note ? k.note : "Chưa có mẫu trong kỳ" };
  const big = k.unit === "pct" ? `${k.value}%` : k.value.toLocaleString("vi-VN");
  const sub = k.unit === "pct" ? `${k.num ?? 0}/${k.n} mẫu${k.note ? ` · ${k.note}` : ""}` : k.of != null ? `trên ${k.of} ${k.id === "rescue" ? "hồ sơ mở" : "nhóm hoạt động"}` : "trong kỳ";
  return { big, sub };
}

export function BizOverview({ bizEvents, days, setDays, segLabel, sync, onSync, syncing, users, journeyCount, children }) {
  const now = Date.now();
  const from = new Date(now - days * DAY).toISOString(), to = new Date(now + 1).toISOString();
  const kpis = useMemo(() => bizKpis(bizEvents, { from, to, now }), [bizEvents, days]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState("");
  const main = kpis.filter(k => !k.secondary), rescue = kpis.find(k => k.id === "rescue");
  const north = kpis.find(k => k.id === "north");
  const cur = kpis.find(k => k.id === open);
  const inR = e => e.occurredAt >= from;
  const counts = Object.fromEntries(BIZ_EVENTS.map(n => [n, bizEvents.filter(e => e.eventName === n && inR(e)).length]));
  const signupAll = bizEvents.filter(e => e.eventName === "signup_completed").length;
  const skipped = Object.entries(sync?.skipped || {});
  return (
    <>
      <div className="cc-h"><div><h1>Tổng quan ONTA</h1><p>Giá trị sử dụng sản phẩm · {segLabel} · {days} ngày qua</p></div>
        <Period days={days} setDays={setDays} /></div>

      <div className="bz-sync">
        <span>{sync ? <>Sự kiện nghiệp vụ đồng bộ lúc <b>{formatDateTime(sync.at)}</b> · {sync.scanned} sự kiện từ dữ liệu thật (mới {sync.created}, đã có {sync.existing}){skipped.length ? ` · bỏ qua ${skipped.reduce((s, [, n]) => s + n, 0)} vì thiếu dữ liệu` : ""}</> : "Chưa đồng bộ sự kiện nghiệp vụ."}</span>
        <button className="ad-btn ghost" onClick={onSync} disabled={syncing}>{syncing ? "Đang đồng bộ…" : "↻ Đồng bộ lại"}</button>
      </div>

      <section className="bz-north">
        <small>North Star</small>
        <b>{north.value == null ? "Chưa đo được" : north.value}</b>
        <span>nhóm có ít nhất một việc đã bàn giao và được duyệt trong {days} ngày{north.of ? ` · trên ${north.of} nhóm hoạt động` : ""}</span>
      </section>

      <div className="bz-grid">
        {main.map(k => { const s = show(k); return (
          <button key={k.id} className={`bz-kpi ${k.value == null ? "na" : ""} ${open === k.id ? "on" : ""} ${k.star ? "star" : ""}`} onClick={() => setOpen(open === k.id ? "" : k.id)} aria-expanded={open === k.id}>
            <small>{k.label}</small><b>{s.big}</b><span>{s.sub}</span>
          </button>
        ); })}
      </div>
      {cur && <div className="bz-def"><dl><dt>Định nghĩa</dt><dd>{cur.def}</dd><dt>Công thức</dt><dd>{cur.formula}</dd><dt>Kỳ đo</dt><dd>{days} ngày gần nhất, theo thời điểm sự kiện xảy ra · tập dữ liệu: {segLabel}</dd><dt>Nguồn</dt><dd>Sự kiện nghiệp vụ dựng từ dữ liệu thật trên máy chủ (bizEvents) · {cur.n} mẫu</dd></dl></div>}

      <section className="cc-card bz-rescue">
        <h3>Rescue đã xử lý</h3>
        <p><b>{rescue.value}</b> hồ sơ xử lý xong · <b>{rescue.of}</b> hồ sơ mở trong {days} ngày{rescue.of === 0 && rescue.value === 0 ? " – chưa có hồ sơ Rescue trong kỳ" : ""}</p>
        <small>Chỉ tính hồ sơ hiện tại của mỗi việc; các lần Rescue cũ hơn trên cùng một việc chưa được lưu riêng nên không khôi phục được.</small>
      </section>

      <section className="cc-card bz-recon">
        <h3>Đối soát dữ liệu</h3>
        <table className="ad-table"><tbody>
          <tr><td>Tài khoản trong danh sách người dùng ({segLabel})</td><td><b>{users.length}</b></td><td className="bz-src">Firestore users</td></tr>
          <tr><td>Sự kiện “Đăng ký” (mọi thời điểm, cùng tập)</td><td><b>{signupAll}</b></td><td className="bz-src">Firebase Authentication → bizEvents{users.length !== signupAll ? <em> · lệch {Math.abs(users.length - signupAll)}: tài khoản đã xoá / hồ sơ chưa tạo / tài khoản nội bộ khác tập</em> : ""}</td></tr>
          <tr><td>Sự kiện hành trình trên trình duyệt trong kỳ</td><td><b>{journeyCount}</b></td><td className="bz-src">journey (mở trang, bấm nút, lỗi) – dùng cho phễu, không dùng cho KPI nghiệp vụ</td></tr>
          {BIZ_EVENTS.slice(1).map(n => <tr key={n}><td>{NAME[n]} trong kỳ</td><td><b>{counts[n]}</b></td><td className="bz-src">bizEvents · {n}</td></tr>)}
        </tbody></table>
        {skipped.length > 0 && <div className="bz-skip"><b>Không khôi phục được (thiếu dữ liệu gốc – không tự tạo thời điểm giả):</b><ul>{skipped.map(([why, n]) => <li key={why}>{why}: {n}</li>)}</ul></div>}
      </section>

      <details className="cc-card bz-deep"><summary>Phân tích chuyên sâu: DAU, MRR, tỷ lệ bỏ dở, xu hướng, giữ chân, cảnh báo</summary>{children}</details>
    </>
  );
}

/** Phân loại người nội bộ / nhóm thử nghiệm – chỉ ảnh hưởng cách xem, không xoá dữ liệu gốc. */
export function ClassifyCard({ users, groups, cfg, auto, onSave }) {
  const { notify } = useApp();
  const [q, setQ] = useState("");
  const internal = new Set(cfg.internalUsers || []), test = new Set(cfg.testGroups || []);
  const k = q.trim().toLowerCase();
  const toggle = async (key, list, id) => {
    const next = list.has(id) ? [...list].filter(x => x !== id) : [...list, id];
    try { await onSave({ [key]: next }); notify("Đã lưu phân loại – số liệu cập nhật ngay, dữ liệu gốc giữ nguyên", "success"); } catch (e) { notify(e?.message || "Không lưu được", "error"); }
  };
  return (
    <section className="cc-card bz-class">
      <h3>Người nội bộ & nhóm thử nghiệm</h3>
      <p className="cc-note">Đánh dấu để tách khỏi “Người dùng thực”. Tự động coi là nội bộ: chủ sở hữu, admin đang đăng nhập và email <code>@uniplan-test.dev</code>. Bỏ đánh dấu bất cứ lúc nào – không dữ liệu nào bị xoá.</p>
      <input className="cc-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Tìm người hoặc nhóm…" />
      <div className="bz-cols">
        <div><h4>Người dùng</h4>{users.filter(u => !k || `${u.name || ""} ${u.email || ""}`.toLowerCase().includes(k)).slice(0, 80).map(u => {
          const why = auto(u);
          return <label key={u.id} className="cc-check"><input type="checkbox" checked={!!why || internal.has(u.id)} disabled={!!why} onChange={() => toggle("internalUsers", internal, u.id)} /> {u.name || u.email}<small> · {u.email}{why ? ` · ${why}` : ""}</small></label>;
        })}</div>
        <div><h4>Nhóm / workspace</h4>{groups.filter(g => !k || (g.name || "").toLowerCase().includes(k)).slice(0, 80).map(g => (
          <label key={g.bid} className="cc-check"><input type="checkbox" checked={test.has(g.bid)} onChange={() => toggle("testGroups", test, g.bid)} /> {g.name || "(chưa đặt tên)"}<small> · {g.kind === "project" ? "Education" : g.kind}</small></label>
        ))}</div>
      </div>
    </section>
  );
}
