// Rescue 3.0 – Giai đoạn 5 (giao diện): Nhật ký đóng góp Rescue, phản hồi ghi công, báo cáo có minh chứng, hiệu quả cứu tiến độ.
import { useState } from "react";
import { useApp } from "../context/AppContext.jsx";
import { memberName, workers } from "../lib/task.js";
import { todayStr, formatDateTime } from "../lib/date.js";
import { downloadFile } from "../lib/utils.js";
import { rescueEntries, memberSummary, disputesOf, rescueMetrics, creditReportHtml, ROLE } from "../lib/rescueCredit.js";

const hrs = h => (h == null ? "—" : h < 24 ? `${Math.max(1, Math.round(h))} giờ` : `${(h / 24).toFixed(1).replace(".0", "")} ngày`);
const pct = v => (v == null ? "—" : `${v}%`);

export function RescueMetrics({ tasks }) {
  const m = rescueMetrics(tasks);
  if (!m.cases) return null;
  return (
    <section className="rc-sec">
      <h3>Hiệu quả cứu tiến độ</h3>
      <div className="cr-kpis">
        <div><b>{m.cases}</b><small>hồ sơ · {m.open} đang mở</small></div>
        <div><b>{pct(m.successRate)}</b><small>cứu thành công (duyệt đạt) / hồ sơ đã kết thúc</small></div>
        <div><b>{hrs(m.toSupportH)}</b><small>từ lúc báo kẹt tới khi có phản hồi (trung vị)</small></div>
        <div><b>{hrs(m.toOutputH)}</b><small>từ lúc báo kẹt tới khi nộp đầu ra (trung vị)</small></div>
        <div><b>{pct(m.onTimeResponse)}</b><small>phản hồi đúng hạn</small></div>
        <div><b>{m.handoverAccepted}/{m.handoverAccepted + m.handoverDeclined}</b><small>đề nghị bàn giao được nhận</small></div>
      </div>
      <p className="ev-foot">Không đếm số cảnh báo – chỉ đếm hồ sơ thật sự được xử lý và kết quả được duyệt.</p>
    </section>
  );
}

export function CreditLog({ project, tasks, isLeader }) {
  const { user, actions } = useApp();
  const [open, setOpen] = useState(false);
  const entries = rescueEntries(tasks);
  const disputes = disputesOf(tasks);
  const people = workers(project);
  const sum = memberSummary(entries, people);
  const taskOf = id => tasks.find(t => t.id === id);
  const name = id => memberName(project, id);

  const dispute = async e => {
    const text = window.prompt(`Ghi nhận “${e.label}” cho “${e.task}” chưa đúng ở đâu? (VD: mình đã gửi bản nháp ngoài ONTA, link …)`);
    if (!text?.trim()) return;
    await actions.creditDispute(project, taskOf(e.tid), text, e.role);
  };
  const resolve = async d => {
    const r = window.prompt("Kết quả xem xét (ghi rõ để cả nhóm thấy):", "Đã kiểm tra minh chứng, cập nhật ghi nhận");
    if (!r?.trim()) return;
    await actions.resolveDispute(project, taskOf(d.tid), d.id, r);
  };
  const exportDoc = () => downloadFile(`bao-cao-dong-gop-${project.name}.doc`, "﻿" + creditReportHtml({ project, tasks, name, today: todayStr() }), "application/msword");

  return (
    <section className="rc-sec cr">
      <div className="cr-h"><h3>Nhật ký đóng góp Rescue</h3>{isLeader && <button className="btn btn-soft btn-small" onClick={exportDoc}>Xuất báo cáo đóng góp (Word)</button>}</div>
      {!entries.length ? <p className="ev-mute">Chưa có hồ sơ cứu hay bàn giao nào. Khi có, ONTA ghi lại ai khởi tạo, ai tiếp nhận, ai hỗ trợ, ai duyệt – kèm minh chứng.</p> : (
        <>
          <table className="cr-t">
            <thead><tr><th>Thành viên</th><th>Hoạt động được xác minh</th><th>Ghi nhận</th></tr></thead>
            <tbody>
              {sum.map(s => (
                <tr key={s.id}>
                  <td><b>{s.name}</b></td>
                  <td>{s.verified}/{s.total} hoạt động đã xác nhận</td>
                  <td>{Object.entries(s.byRole).map(([r, n]) => <span key={r} className={`cr-tag ${r}`}>{ROLE[r]}{n > 1 ? ` ×${n}` : ""}</span>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="btn btn-ghost btn-small" onClick={() => setOpen(o => !o)}>{open ? "Ẩn chi tiết" : `Xem chi tiết và minh chứng (${entries.length})`}</button>
          {open && (
            <div className="cr-list">
              {entries.map((e, i) => (
                <div key={i} className={`cr-row ${e.verified ? "ok" : ""}`}>
                  <span className="cr-who"><b>{name(e.uid)}</b><small>{e.task}{e.caseNo ? ` · #R-${String(e.caseNo).padStart(3, "0")}` : ""}</small></span>
                  <span className="cr-what"><b>{e.label}</b><small>{e.evidence}{e.at ? ` · ${formatDateTime(e.at)}` : ""}</small></span>
                  <em>{e.verified ? "Đã xác nhận" : "Chưa xác nhận"}</em>
                  {e.uid === user.id && <button className="btn btn-ghost btn-small" onClick={() => dispute(e)}>Phản hồi</button>}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {disputes.length > 0 && (
        <div className="cr-disp">
          <h4>Phản hồi của thành viên ({disputes.filter(d => d.status !== "resolved").length} đang mở)</h4>
          {disputes.map(d => (
            <div key={d.id} className={`cr-d ${d.status}`}>
              <p><b>{name(d.by)}</b> · {d.task}{d.role ? ` · ${ROLE[d.role] || ""}` : ""}: “{d.text}”</p>
              {d.status === "resolved" ? <small>Đã xem xét bởi {name(d.resolvedBy)}: {d.resolution}</small>
                : isLeader ? <button className="btn btn-soft btn-small" onClick={() => resolve(d)}>Ghi kết quả xem xét</button> : <small>Đang chờ nhóm trưởng xem xét</small>}
            </div>
          ))}
        </div>
      )}
      <p className="ev-foot">“Người nộp” không đồng nghĩa với người viết toàn bộ nội dung. ONTA không tự chấm điểm đóng góp cá nhân; báo cáo dùng để giảng viên tham khảo khi đánh giá.</p>
    </section>
  );
}
