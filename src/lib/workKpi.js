// ONTA Work V3 – KPI vận hành (đặc tả X.1). Mỗi KPI có định nghĩa, công thức, nguồn dữ liệu, kỳ đo, số mẫu
// và danh sách bản ghi gốc để truy lại. Không có dữ liệu thì trả null – KHÔNG ước đoán.
// Phân biệt "nộp đúng hạn" (bản bàn giao đầu tiên trước hạn) với "được duyệt đúng hạn" (quyết định duyệt cuối trước hạn).

const H = 3600000;
const ms = s => (s ? Date.parse(String(s).length <= 10 ? `${s}T23:59:59` : s) : NaN);
import { localDay } from "./workTask.js";
// So với kỳ đo bằng NGÀY ĐỊA PHƯƠNG (VD 06:00 sáng giờ Việt Nam vẫn là cùng ngày, dù giờ UTC còn ngày hôm trước)
const inRange = (iso, [a, b]) => !!iso && localDay(iso) >= a && localDay(iso) <= b;
export const median = xs => { const a = xs.filter(Number.isFinite).sort((x, y) => x - y); if (!a.length) return null; const m = Math.floor(a.length / 2); return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const pct = (k, n) => (n ? Math.round((k / n) * 100) : null);
const endOfDue = due => ms(`${due}T23:59:59`);

/** Khoảng bị chặn của 1 việc: blockLog [{from,to}] (mới) hoặc blockedAt/unblockedAt (cũ). */
export function blockIntervals(i, now) {
  const log = (i.blockLog || []).map(b => [ms(b.from), b.to ? ms(b.to) : now]);
  if (log.length) return log;
  if (i.blockedAt) return [[ms(i.blockedAt), i.blocked ? now : ms(i.unblockedAt || i.blockedAt)]];
  return [];
}

export function workKpis(items, range, now = Date.now()) {
  const issues = items.filter(i => i.kind === "issue");
  const byId = Object.fromEntries(items.map(i => [i.id, i]));
  const dels = items.filter(i => i.kind === "deliverable");
  const aps = items.filter(i => i.kind === "approval");
  const reqs = items.filter(i => i.kind === "request");
  const out = [];
  const add = (k) => out.push(k);

  // 1. Thời gian tiếp nhận yêu cầu
  {
    const rows = reqs.filter(r => inRange(r.createdAt, range)).map(r => {
      const d = (r.history || []).find(h => ["accept", "clarify", "reject"].includes(h.action));
      return d ? { ref: r, hours: (ms(d.at) - ms(r.submittedAt || r.createdAt)) / H, note: { accept: "Chấp nhận", clarify: "Yêu cầu làm rõ", reject: "Từ chối" }[d.action] } : null;
    }).filter(Boolean);
    add({ id: "acceptance", label: "Thời gian tiếp nhận yêu cầu", unit: "hours", value: median(rows.map(r => r.hours)), n: rows.length,
      def: "Từ lúc yêu cầu được gửi tới khi người tiếp nhận ra quyết định đầu tiên (chấp nhận, yêu cầu làm rõ hoặc từ chối).",
      formula: "Trung vị (thời điểm quyết định đầu tiên − thời điểm gửi)", source: "Yêu cầu công việc gửi trong kỳ (kể cả từ biểu mẫu)", rows, kindRef: "request" });
  }
  // 2. Thời gian thực hiện
  {
    const rows = issues.filter(i => i.status === "done" && inRange(i.approvedAt || i.doneAt, range)).map(i => {
      const end = i.approvedAt ? ms(i.approvedAt) : ms(i.doneAt);
      return { ref: i, hours: (end - ms(i.startedAt || i.createdAt)) / H, note: i.startedAt ? "từ lúc bắt đầu làm" : "từ lúc tạo (chưa ghi lúc bắt đầu)" };
    }).filter(r => Number.isFinite(r.hours) && r.hours >= 0);
    add({ id: "cycle", label: "Thời gian thực hiện", unit: "hours", value: median(rows.map(r => r.hours)), n: rows.length,
      def: "Từ lúc bắt đầu làm (nếu chưa ghi thì lúc tạo) tới lúc hoàn thành / được duyệt lần cuối.",
      formula: "Trung vị (hoàn thành − bắt đầu)", source: "Việc hoàn thành trong kỳ", rows });
  }
  // 3. Nộp đúng hạn
  {
    const rows = issues.filter(i => i.due).map(i => {
      const first = dels.filter(d => d.issueId === i.id).sort((a, b) => (a.at < b.at ? -1 : 1))[0];
      return first && inRange(first.at, range) ? { ref: i, ok: ms(first.at) <= endOfDue(i.due), note: `Nộp V${first.v} lúc ${first.at.slice(0, 16).replace("T", " ")} · hạn ${i.due}` } : null;
    }).filter(Boolean);
    add({ id: "submitOnTime", label: "Nộp đúng hạn", unit: "pct", value: pct(rows.filter(r => r.ok).length, rows.length), n: rows.length,
      def: "Bản bàn giao ĐẦU TIÊN được nộp trước hết ngày hạn. Chỉ tính việc có hạn và có bàn giao.",
      formula: "Số việc nộp bản đầu trước hạn ÷ số việc nộp bản đầu trong kỳ", source: "Bản bàn giao (Deliverable)", rows });
  }
  // 4. Được duyệt đúng hạn
  {
    const rows = issues.filter(i => i.due && i.status === "done" && inRange(i.approvedAt || i.doneAt, range)).map(i => {
      const end = i.approvedAt ? ms(i.approvedAt) : ms(i.doneAt);
      return { ref: i, ok: end <= endOfDue(i.due), note: `${i.approvedAt ? "Duyệt" : "Xong"} ${localDay(i.approvedAt || i.doneAt)} · hạn ${i.due}` };
    });
    add({ id: "approvedOnTime", label: "Hoàn thành / được duyệt đúng hạn", unit: "pct", value: pct(rows.filter(r => r.ok).length, rows.length), n: rows.length,
      def: "Việc được duyệt lần cuối (việc nhanh: đánh dấu xong) trước hết ngày hạn. Khác “nộp đúng hạn”: nộp đúng hạn nhưng bị sửa nhiều lần vẫn có thể duyệt trễ.",
      formula: "Số việc hoàn thành trước hạn ÷ số việc có hạn hoàn thành trong kỳ", source: "Việc hoàn thành trong kỳ + quyết định duyệt", rows });
  }
  // 5. Thời gian chờ duyệt (mỗi quyết định, mỗi cấp)
  {
    const rows = aps.filter(a => inRange(a.at, range)).map(a => {
      const d = byId[a.deliverableId];
      const prev = aps.filter(x => x.deliverableId === a.deliverableId && (x.level ?? 0) < (a.level ?? 0)).sort((x, y) => (x.at < y.at ? 1 : -1))[0];
      const from = prev ? prev.at : d?.at;
      return from ? { ref: byId[a.issueId] || a, hours: (ms(a.at) - ms(from)) / H, note: `V${a.v}${a.levels > 1 ? ` · cấp ${(a.level ?? 0) + 1}/${a.levels}` : ""} · ${a.decision === "approved" ? "duyệt" : a.decision === "changes" ? "yêu cầu sửa" : "từ chối"}` } : null;
    }).filter(r => r && Number.isFinite(r.hours) && r.hours >= 0);
    add({ id: "turnaround", label: "Thời gian chờ duyệt", unit: "hours", value: median(rows.map(r => r.hours)), n: rows.length,
      def: "Từ lúc bản bàn giao được nộp (hoặc cấp duyệt trước đã duyệt) tới lúc người duyệt ra quyết định. Mỗi cấp tính riêng.",
      formula: "Trung vị (thời điểm quyết định − thời điểm tới lượt duyệt)", source: "Quyết định duyệt (Approval) trong kỳ", rows });
  }
  // 6. Tỷ lệ phải sửa
  {
    const rows = dels.map(d => {
      const ds = aps.filter(a => a.deliverableId === d.id);
      if (!ds.length) return null;
      const last = ds.sort((a, b) => (a.at < b.at ? 1 : -1))[0];
      if (!inRange(last.at, range)) return null;
      const bad = ds.find(a => a.decision !== "approved");
      return { ref: byId[d.issueId] || d, ok: !bad, note: `V${d.v}: ${bad ? (bad.decision === "changes" ? "bị yêu cầu sửa" : "bị từ chối") : "được duyệt"}${bad?.comment ? ` – “${bad.comment}”` : ""}` };
    }).filter(Boolean);
    add({ id: "rework", label: "Tỷ lệ bàn giao phải sửa", unit: "pct", value: pct(rows.filter(r => !r.ok).length, rows.length), n: rows.length, lowerBetter: true,
      def: "Trong các bản bàn giao đã có quyết định trong kỳ, bao nhiêu bản bị yêu cầu sửa hoặc từ chối (ở bất kỳ cấp nào).",
      formula: "Số bản bị sửa / từ chối ÷ số bản đã có quyết định", source: "Bản bàn giao + quyết định duyệt", rows });
  }
  // 7. Thời gian bị chặn
  {
    const [a, b] = [ms(`${range[0]}T00:00:00`), Math.min(now, ms(`${range[1]}T23:59:59`))];
    const rows = issues.map(i => {
      const hrs = blockIntervals(i, now).reduce((s, [f, t]) => s + Math.max(0, Math.min(t, b) - Math.max(f, a)), 0) / H;
      return hrs > 0 ? { ref: i, hours: hrs, note: i.blocked ? `Đang bị chặn: ${i.blockedReason || "chưa ghi nguyên nhân"}` : "Đã gỡ" } : null;
    }).filter(Boolean).sort((x, y) => y.hours - x.hours);
    add({ id: "blocked", label: "Thời gian bị chặn", unit: "hours", value: rows.length ? rows.reduce((s, r) => s + r.hours, 0) : null, n: rows.length, lowerBetter: true,
      def: "Tổng thời gian các việc ở trạng thái “bị chặn” nằm trong kỳ (việc đang bị chặn tính tới hiện tại).",
      formula: "Σ thời lượng bị chặn giao với kỳ đo", source: "Lịch sử báo / gỡ vướng mắc của việc", rows });
  }
  return out;
}
