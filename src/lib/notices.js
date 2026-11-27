// Thông báo trong app (Education) cho các sự kiện cần người dùng biết hoặc xử lý – tính từ dữ liệu nhóm thật.
// Bổ sung cho chuông thông báo: được giao việc, được duyệt, đề nghị chuyển việc cho mình, thành viên báo khó khăn,
// nhóm trưởng đã hỗ trợ, cần chọn nguyên nhân. Mục "để biết" ẩn sau khi xem (seen); mục "cần xử lý" ẩn khi đã xử lý.
import { CAUSES } from "./rescueFlow.js";
import { roleOf, memberName } from "./task.js";

const DAY = 86400000;
const recent = (iso, now, days) => Boolean(iso) && now - new Date(iso).getTime() <= days * DAY;

export function eduNotices({ userId, projects, tasksByProject, joinRequests = {}, now = Date.now() }) {
  const out = [];
  for (const p of projects) {
    const role = roleOf(p, userId);
    // Nhóm trưởng nhờ bật thông báo (Thành viên › Nhắc bật) – ẩn sau khi xem
    const askedAt = p.notifyAsk?.[userId];
    if (askedAt && role !== "leader" && recent(askedAt, now, 7)) {
      out.push({ id: `na:${p.id}:${askedAt}`, level: "medium", seenable: true, title: `${memberName(p, p.leaderId)} nhờ bạn bật thông báo`, meta: `${p.name} · để được nhắc ngay khi có việc, sắp đến hạn`, go: "/account?focus=notify" });
    }
    // Nhóm trưởng: có người nhập mã, chờ duyệt vào nhóm
    if (role === "leader") for (const r of joinRequests[p.id] || []) {
      out.push({ id: `jr:${p.id}:${r.uid}:${r.at}`, level: "high", title: `${r.name} xin vào nhóm${r.role === "teacher" ? " (giảng viên)" : ""}`, meta: `${p.name} · đồng ý hoặc từ chối`, go: `/projects/${p.id}?tab=settings` });
    }
    if (role === "teacher") continue;
    for (const t of tasksByProject[p.id] || []) {
      const r = t.rescue || {};
      const go = `/projects/${p.id}?tab=tasks&task=${t.id}`;
      const mine = t.assigneeId === userId;
      // Đề nghị chuyển việc cho mình – cần đồng ý / từ chối
      if (r.state === "handover_wait" && r.proposal?.to === userId) {
        out.push({ id: `hp:${t.id}:${r.proposal.at}`, level: "high", title: `${memberName(p, r.proposal.by)} đề nghị bạn tiếp nhận "${t.title}"`, meta: `${p.name} · đồng ý hoặc từ chối`, go });
      }
      // Nhóm trưởng: thành viên báo khó khăn, cần điều phối
      if (role === "leader" && r.state === "coord" && !mine) {
        const cause = CAUSES.find(c => c.id === r.cause)?.label;
        out.push({ id: `rc:${t.id}:${r.openedAt || ""}`, level: "high", title: `${memberName(p, t.assigneeId)} gặp khó khăn: "${t.title}"`, meta: `${p.name}${cause ? ` · ${cause}` : ""}`, go: `/projects/${p.id}?tab=rescue&task=${t.id}` });
      }
      // Được bạn cùng nhóm nhờ hỗ trợ (Rescue 3.0) – cần nhận hoặc báo lại
      if (r.state === "coord" && r.peer?.status === "pending" && r.peer.to === userId) {
        out.push({ id: `pr:${t.id}:${r.peer.at}`, level: "high", title: `${memberName(p, r.peer.by)} nhờ bạn hỗ trợ "${t.title}"`, meta: `${p.name} · nhận hoặc báo lại`, go });
      }
      // Người làm: nhóm trưởng quá hạn phản hồi → được nhờ bạn khác
      if (mine && r.state === "coord" && !r.respondedAt && r.respondBy && now > Date.parse(r.respondBy) && r.peer?.status !== "pending") {
        out.push({ id: `ro:${t.id}:${r.respondBy}`, level: "medium", title: `Chưa có phản hồi cho "${t.title}" – bạn có thể nhờ bạn cùng nhóm`, meta: p.name, go });
      }
      // Người làm: nhóm trưởng hỏi nguyên nhân
      if (mine && r.state === "cause_wait") {
        out.push({ id: `cw:${t.id}:${r.openedAt || ""}`, level: "medium", title: `Chọn lý do chậm để nhóm hỗ trợ: "${t.title}"`, meta: p.name, go });
      }
      // Người làm: đã có người hỗ trợ (để biết)
      if (mine && r.state === "supported" && r.support?.by && r.support.by !== userId && recent(r.support.at, now, 3)) {
        out.push({ id: `sp:${t.id}:${r.support.at}`, level: "low", seenable: true, title: `${memberName(p, r.support.by)} đã hỗ trợ: "${t.title}"`, meta: r.support.note ? `“${r.support.note}”` : p.name, go });
      }
      // Được giao việc (mới tạo hoặc vừa nhận bàn giao) – không tính việc tự giao cho mình
      const lastHand = (t.handovers || []).slice(-1)[0];
      const assignedAt = lastHand?.to === userId ? lastHand.at : t.createdAt;
      const assigner = lastHand?.to === userId ? lastHand.by : p.leaderId;
      if (mine && assigner !== userId && t.status !== "approved" && recent(assignedAt, now, 7)) {
        out.push({ id: `as:${t.id}:${assignedAt}`, level: "medium", seenable: true, title: `Bạn được giao: "${t.title}"`, meta: `${p.name}${t.dueDate ? ` · hạn ${t.dueDate.split("-").reverse().slice(0, 2).join("/")}` : ""}`, go });
      }
      // Được duyệt (để biết)
      const lastReview = (t.reviews || []).slice(-1)[0];
      if (mine && t.status === "approved" && lastReview?.decision === "approved" && lastReview.by !== userId && recent(lastReview.at, now, 3)) {
        out.push({ id: `ap:${t.id}:${lastReview.id || lastReview.at}`, level: "low", seenable: true, title: `Đã được duyệt: "${t.title}"`, meta: `${p.name}${lastReview.comment ? ` · “${lastReview.comment}”` : ""}`, go });
      }
    }
  }
  return out;
}

// ---------- Phản hồi người dùng #3: quá nhiều thông báo, không biết nhìn cái nào ----------
// Một vấn đề = một hồ sơ thông báo (gom theo việc). 5 mức: Khẩn cấp · Cần hành động · Cần theo dõi · Thông tin · Ít ưu tiên.
// Quy tắc: (1) đã phản hồi thì không nhắc lại cùng nội dung; (2) không gửi lặp; (3) không dùng đỏ cho mọi hạn – sắp đến hạn chỉ là "cần theo dõi";
// (4) mỗi mục đều dẫn tới nơi có hành động; (5) mục ít ưu tiên gom thành một dòng tổng hợp.
export const TIERS = [["urgent", "Khẩn cấp"], ["action", "Cần hành động"], ["watch", "Cần theo dõi"], ["info", "Thông tin"], ["low", "Ít ưu tiên"]];
const TIER_RANK = Object.fromEntries(TIERS.map(([k], i) => [k, i]));
const taskIdOf = i => i.taskId || (String(i.go || "").match(/[?&]task=([^&]+)/) || [])[1] || null;

function tierOf(i, ctx) {
  const id = String(i.id), pre = id.split(":")[0];
  if (pre === "fc") return (ctx.daysLeft?.[id.slice(3)] ?? 99) <= 3 ? "urgent" : "watch";
  if (["hp", "pr", "jr", "rc", "chg", "nd", "cw", "blk", "dep", "nr"].includes(pre)) return "action";
  if (pre === "due") return i.overdue ? "action" : "watch";
  if (pre === "ro") return "watch";
  if (pre === "as") return "info";
  if (["ap", "sp"].includes(pre)) return "low";
  if (pre === "an") return i.level === "high" ? "watch" : "low";
  if (/WAITING_REVIEW|BLOCKED/.test(id)) return "action";
  return i.level === "high" ? "watch" : i.level === "medium" ? "info" : "low";
}

/**
 * items: thông báo thô từ mọi nguồn. ctx: { tasks: {id → task}, blocks: {id → inputBlock}, daysLeft: {projectId → ngày còn lại} }.
 * → danh sách đã gom, mỗi mục có tier, count (số thông báo đã gom), parts (tiêu đề các thông báo gốc).
 */
export function organizeNotices(items, ctx = {}) {
  const tasks = ctx.tasks || {}, blocks = ctx.blocks || {};
  const responded = tid => { const t = tasks[tid]; if (!t) return false; return Boolean(t.blockNote?.state) || ["coord", "supported", "handover_wait", "fixing", "verify_wait"].includes(t.rescue?.state); };
  const out = [];
  for (const raw of items) {
    const tid = taskIdOf(raw);
    const pre = String(raw.id).split(":")[0];
    const i = { ...raw, taskId: tid };
    // (1) Đã phản hồi (báo bị chặn / đang Rescue) → không nhắc hạn, không nhắc cập nhật cùng nội dung nữa
    if (tid && responded(tid) && ["due", "nd"].includes(pre)) continue;
    // Việc đang bị chặn bởi đầu vào: thay "trễ hạn" bằng đúng vấn đề
    const b = tid && blocks[tid];
    if (b?.blocked && b.level === "blocked" && pre === "due" && tasks[tid]?.blockNote?.state !== "can_work") {
      i.id = `blk:${tid}`; i.title = "Thiếu đầu vào để tiếp tục công việc"; i.meta = `“${tasks[tid]?.title}” đang chờ “${b.waiting[0].title}”`; i.level = "medium";
    }
    i.tier = tierOf(i, ctx);
    out.push(i);
  }
  // (2) Một việc = một hồ sơ: gom mọi thông báo của cùng một việc
  const groups = new Map();
  const result = [];
  for (const i of out) {
    if (!i.taskId) { result.push({ ...i, count: 1, parts: [i.title] }); continue; }
    const g = groups.get(i.taskId);
    if (!g) { const n = { ...i, count: 1, parts: [i.title] }; groups.set(i.taskId, n); result.push(n); continue; }
    g.count++; g.parts.push(i.title);
    if (TIER_RANK[i.tier] < TIER_RANK[g.tier]) Object.assign(g, { id: i.id, title: i.title, meta: i.meta, go: i.go, tier: i.tier, level: i.level });
  }
  for (const g of result) if (g.count > 1) g.meta = `${g.meta ? `${g.meta} · ` : ""}Đã gom ${g.count} thông báo liên quan`;
  // (5) Ít ưu tiên: gom thành một dòng tổng hợp
  const low = result.filter(i => i.tier === "low");
  const rest = result.filter(i => i.tier !== "low");
  if (low.length > 1) rest.push({ id: `digest:${low.map(i => i.id).join("|").length}`, tier: "low", level: "low", title: `${low.length} cập nhật thông thường`, meta: low.slice(0, 3).map(i => i.title).join(" · "), go: low[0].go, count: low.length, parts: low.map(i => i.title), digest: low });
  else rest.push(...low);
  return rest.sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier]);
}
