// ONTA Admin – sự kiện nghiệp vụ & KPI giá trị sản phẩm.
// Sự kiện nghiệp vụ được DỰNG TỪ DỮ LIỆU THẬT (tài khoản, nhóm, việc, bàn giao, duyệt, Rescue) – chạy trên máy chủ
// (api/admin-users.js, action "bizsync"); bản demo chạy cùng hàm trên dữ liệu trình duyệt.
// - eventId ổn định → chạy lại (backfill) không sinh trùng.
// - Chỉ dùng thời điểm có thật trong dữ liệu. Thiếu thời điểm → bỏ qua và báo lại (skipped), KHÔNG tự tạo thời điểm.
// - Lọc nội bộ / thử nghiệm chỉ áp lúc xem, không xoá dữ liệu gốc.

// v2: thêm actorId (người THỰC HIỆN), initiatorType (user | system | admin | unknown), targetUserId (người nhận, vd người được giao việc).
// userId giữ để lọc nội bộ / thử nghiệm: = actorId nếu có, nếu không là người liên quan. KPI hoạt động chỉ dùng actorId + initiatorType "user".
export const SCHEMA_VERSION = 2;
export const BIZ_EVENTS = ["signup_completed", "group_created", "workspace_joined", "task_assigned", "task_handed_over", "task_approved", "task_changes_requested", "rescue_opened", "rescue_resolved", "task_block_reported", "task_block_decided", "update_requested", "update_no_reply", "task_claimed", "task_acknowledged", "task_returned"];
// Thao tác PHỐI HỢP giữa người với người trong nhóm (không tính tạo / vào nhóm, không tính sự kiện hệ thống)
export const COLLAB_EVENTS = ["task_assigned", "task_claimed", "task_acknowledged", "task_returned", "task_handed_over", "task_approved", "task_changes_requested", "task_block_reported", "task_block_decided", "update_requested"];
const DAY = 86400000;
const ok = s => typeof s === "string" && !Number.isNaN(Date.parse(s));
// Hạn là ngày (YYYY-MM-DD) theo giờ Việt Nam – người dùng ONTA ở Việt Nam
export const dueEnd = due => Date.parse(`${due}T23:59:59+07:00`);

/**
 * snapshot: { users:[{uid, createdAt}], projects:[{id, createdAt, leaderId, members}], tasks:{[pid]:[task]},
 *             workspaces:[{id, type, createdAt, ownerId, members}], items:{[wid]:[item]} }
 * → { events, skipped: { [lý do]: số lượng } }
 */
export function deriveEvents(snap) {
  const events = [];
  const skipped = {};
  const skip = why => { skipped[why] = (skipped[why] || 0) + 1; };
  // o: { initiator = "user", target, actorSource, related } – actor là người thực hiện; sự kiện hệ thống không có actor.
  const add = (eventId, eventName, actor, workspaceId, space, occurredAt, meta, o = {}) => {
    const initiatorType = o.initiator || (actor ? "user" : "unknown");
    const userId = actor || o.related || o.target || "";
    if (!ok(occurredAt)) return skip(`${eventName}: không có thời điểm`);
    if (!userId) return skip(`${eventName}: không rõ người thực hiện`);
    events.push({
      eventId, eventName, userId, actorId: initiatorType === "user" ? actor || "" : "", initiatorType,
      ...(o.target ? { targetUserId: o.target } : {}), ...(o.actorSource ? { actorSource: o.actorSource } : {}),
      workspaceId: workspaceId || "", space: space || "", occurredAt: new Date(occurredAt).toISOString(), schemaVersion: SCHEMA_VERSION, ...(meta ? { meta } : {})
    });
  };

  for (const u of snap.users || []) add(`user_${u.uid}:signup`, "signup_completed", u.uid, "", "", u.createdAt);

  for (const p of snap.projects || []) {
    const g = `project_${p.id}`;
    add(`${g}:created`, "group_created", p.createdBy || p.leaderId, g, "education", p.createdAt);
    for (const [uid, m] of Object.entries(p.members || {})) {
      if (uid === (p.createdBy || p.leaderId)) add(`${g}:join:${uid}`, "workspace_joined", uid, g, "education", p.createdAt);
      else if (m?.joinedAt) add(`${g}:join:${uid}`, "workspace_joined", uid, g, "education", m.joinedAt);
      else skip("workspace_joined: thành viên tham gia trước khi ONTA ghi thời điểm tham gia");
    }
    for (const t of (snap.tasks || {})[p.id] || []) {
      const tk = `task_${p.id}_${t.id}`;
      const due = t.dueDate || t.due || "";
      // Người giao = người tạo việc. Firestore Rules chỉ cho nhóm trưởng tạo việc Education → việc cũ chưa lưu createdBy thì là nhóm trưởng.
      // KHÔNG dùng assigneeId làm người thực hiện: người được giao chỉ là người nhận (targetUserId).
      if (t.assigneeId) add(`${tk}:assigned`, "task_assigned", t.createdBy || p.leaderId, g, "education", t.createdAt, { task: tk, due }, { target: t.assigneeId, actorSource: t.createdBy ? "recorded" : "rule:only-leader-creates" });
      // Thành viên tự nhận phần (Mission Card) · xác nhận nhận việc · trả lại việc không làm được
      if (t.claimedAt && t.claimedBy) add(`${tk}:claim:${t.claimedAt}`, "task_claimed", t.claimedBy, g, "education", t.claimedAt, { task: tk, due });
      if (t.ack?.at && t.ack?.by) add(`${tk}:ack:${t.ack.at}`, "task_acknowledged", t.ack.by, g, "education", t.ack.at, { task: tk, state: t.ack.state || "ok" });
      for (const r of t.returns || []) if (r?.at && r?.by) add(`${tk}:return:${r.at}`, "task_returned", r.by, g, "education", r.at, { task: tk });
      const hs = (t.handoffs || []).filter(h => !h.draft).sort((a, b) => String(a.at).localeCompare(String(b.at)));
      hs.forEach((h, k) => add(`${tk}:handoff:${h.id || k}`, "task_handed_over", h.by, g, "education", h.at, { task: tk, due, first: k === 0 }));
      for (const [k, r] of (t.reviews || []).entries()) {
        add(`${tk}:review:${r.id || k}`, r.decision === "approved" ? "task_approved" : "task_changes_requested", r.by, g, "education", r.at, { task: tk });
      }
      // Rescue: hồ sơ do hệ thống theo dõi – không ghi là hoạt động của người dùng
      if (t.rescue?.openedAt) add(`${tk}:rescue:${t.rescue.openedAt}:open`, "rescue_opened", "", g, "education", t.rescue.openedAt, { task: tk }, { initiator: "system", related: t.assigneeId || p.leaderId });
      // Phản hồi người dùng #1 / #4: báo bị chặn bởi đầu vào, nhóm trưởng chọn phương án, yêu cầu cập nhật và chưa phản hồi (không ghi nội dung)
      if (t.blockNote?.at && t.blockNote?.by) add(`${tk}:block:${t.blockNote.at}`, "task_block_reported", t.blockNote.by, g, "education", t.blockNote.at, { task: tk, state: t.blockNote.state || "" });
      if (t.blockNote?.leader?.at) add(`${tk}:block:${t.blockNote.leader.at}:decided`, "task_block_decided", t.blockNote.leader.by, g, "education", t.blockNote.leader.at, { task: tk, decision: t.blockNote.leader.decision || "" });
      for (const n of t.nudges || []) {
        if (!n?.at) continue;
        add(`${tk}:nudge:${n.id || n.at}`, "update_requested", n.by || "", g, "education", n.at, { task: tk }, { target: t.assigneeId });
      }
      const lastN = (t.nudges || []).slice(-1)[0];
      if (lastN?.replyBy && Date.parse(lastN.replyBy) < Date.now() && t.status !== "approved" && t.status !== "submitted") {
        const acts = [t.lastUpdateAt, t.blockNote?.at, ...(t.checkins || []).map(c => c.at), ...(t.handoffs || []).map(h => h.at), ...((t.rescue?.log) || []).filter(l => l.by === t.assigneeId).map(l => l.at)].filter(Boolean);
        if (!acts.some(a => a > lastN.at)) add(`${tk}:nudge:${lastN.id || lastN.at}:noreply`, "update_no_reply", "", g, "education", lastN.replyBy, { task: tk }, { initiator: "system", related: t.assigneeId });
      }
      if (t.rescue?.openedAt && t.rescue?.resolvedAt) add(`${tk}:rescue:${t.rescue.openedAt}:resolved`, "rescue_resolved", "", g, "education", t.rescue.resolvedAt, { task: tk }, { initiator: "system", related: p.leaderId });
    }
  }

  for (const w of snap.workspaces || []) {
    const g = `workspace_${w.id}`;
    const space = w.type === "family" ? "family" : "work";
    add(`${g}:created`, "group_created", w.ownerId, g, space, w.createdAt);
    for (const [uid, m] of Object.entries(w.members || {})) {
      if (uid === w.ownerId) add(`${g}:join:${uid}`, "workspace_joined", uid, g, space, w.createdAt);
      else if (m?.joinedAt) add(`${g}:join:${uid}`, "workspace_joined", uid, g, space, m.joinedAt);
      else skip("workspace_joined: thành viên tham gia trước khi ONTA ghi thời điểm tham gia");
    }
    const items = (snap.items || {})[w.id] || [];
    const byId = Object.fromEntries(items.map(i => [i.id, i]));
    for (const i of items) {
      if (i.kind === "issue" && i.assigneeId) add(`${g}_${i.id}:assigned`, "task_assigned", i.by || "", g, space, i.createdAt, { task: `${g}_${i.id}`, due: i.due || "" }, { target: i.assigneeId, actorSource: i.by ? "recorded" : "unknown" });
      if (i.kind === "deliverable") {
        const iss = byId[i.issueId];
        add(`${g}_${i.issueId}:handoff:${i.id}`, "task_handed_over", i.by, g, space, i.at, { task: `${g}_${i.issueId}`, due: iss?.due || "", first: i.v === 1 });
      }
      if (i.kind === "approval") add(`${g}_${i.issueId}:review:${i.id}`, i.decision === "approved" ? "task_approved" : "task_changes_requested", i.by, g, space, i.at, { task: `${g}_${i.issueId}` });
    }
  }
  return { events, skipped };
}

/** Phân loại: người nội bộ (đội phát triển, tài khoản thử nghiệm) và nhóm thử nghiệm. */
export function segmenter({ internalUsers = [], testGroups = [], users = [], autoInternal = [] }) {
  const internal = new Set([...internalUsers, ...autoInternal]);
  for (const u of users) if (/@uniplan-test\.dev$/i.test(u.email || "")) internal.add(u.uid || u.id);
  const test = new Set(testGroups);
  const isInternalEvent = e => internal.has(e.userId || e.uid) || (e.workspaceId && test.has(e.workspaceId));
  return { internal, test, isInternalUser: id => internal.has(id), isInternalEvent };
}
/** seg: "real" | "internal" | "all" */
export const bySegment = (list, seg, isInternal) => (seg === "all" ? list : list.filter(x => (seg === "internal" ? isInternal(x) : !isInternal(x))));

const pct = (k, n) => (n ? Math.round((k / n) * 100) : null);

/**
 * 6 KPI tổng quan + Rescue, cùng một khoảng [from, to) và cùng tập dữ liệu đã lọc.
 * Giá trị null = chưa đo được (không có mẫu) – khác với 0.
 */
export function bizKpis(events, { from, to, now = Date.now() }) {
  const F = Date.parse(from), T = Date.parse(to);
  const inR = e => { const t = Date.parse(e.occurredAt); return t >= F && t < T; };
  const of = n => events.filter(e => e.eventName === n);
  const signups = of("signup_completed").filter(inR);
  // Kích hoạt: trong các tài khoản đăng ký trong kỳ, đã tạo hoặc tham gia nhóm trong 7 ngày đầu.
  // Người chưa đủ 7 ngày mà CHƯA kích hoạt chưa được tính (đang chờ) – tránh kéo tỷ lệ xuống sai.
  const joins = [...of("group_created"), ...of("workspace_joined")];
  let act = 0, waiting = 0;
  for (const s of signups) {
    const t0 = Date.parse(s.occurredAt);
    const hit = joins.some(j => j.userId === s.userId && Date.parse(j.occurredAt) >= t0 - 60000 && Date.parse(j.occurredAt) <= t0 + 7 * DAY);
    if (hit) act++; else if (t0 + 7 * DAY > now) waiting++;
  }
  const actDen = signups.length - waiting;
  const groupsActive = new Set(events.filter(e => inR(e) && e.workspaceId && e.eventName !== "signup_completed").map(e => e.workspaceId));
  const assigned = of("task_assigned").filter(inR);
  const handedTasks = new Set(of("task_handed_over").map(e => e.meta?.task));
  const assignedHanded = assigned.filter(a => handedTasks.has(a.meta?.task)).length;
  const firstHand = of("task_handed_over").filter(e => inR(e) && e.meta?.first && e.meta?.due);
  const onTime = firstHand.filter(e => Date.parse(e.occurredAt) <= dueEnd(e.meta.due)).length;
  const handedAll = new Set(of("task_handed_over").map(e => e.meta?.task));
  const approvedIn = of("task_approved").filter(e => inR(e) && handedAll.has(e.meta?.task));
  const northGroups = new Set(approvedIn.map(e => e.workspaceId));
  // Nhóm phối hợp thật: ≥ 2 người KHÁC NHAU tự thực hiện thao tác phối hợp (giao ↔ nhận / xác nhận / bàn giao ↔ duyệt…)
  const collab = events.filter(e => COLLAB_EVENTS.includes(e.eventName) && e.workspaceId && (e.actorId || (e.schemaVersion == null && e.userId)));
  const collabGroups = (a, b) => { const by = {}; for (const e of collab) { const t = Date.parse(e.occurredAt); if (t >= a && t < b) (by[e.workspaceId] ||= new Set()).add(e.actorId || e.userId); } return Object.values(by).filter(s => s.size >= 2).length; };
  const weekly = collabGroups(T - 7 * DAY, T), activatedGroups = collabGroups(0, T);
  const rOpen = of("rescue_opened").filter(inR), rDone = of("rescue_resolved").filter(inR);
  const k = (id, label, value, n, def, formula, extra = {}) => ({ id, label, value, n, def, formula, ...extra });
  return [
    k("signups", "Đăng ký mới", signups.length, signups.length, "Tài khoản được tạo trong kỳ (theo thời điểm tạo tài khoản trên Firebase Authentication).", "Số tài khoản tạo trong kỳ", { unit: "count" }),
    k("activation", "Tỷ lệ kích hoạt", pct(act, actDen), actDen, "Trong các tài khoản đăng ký trong kỳ, bao nhiêu % đã tạo hoặc tham gia nhóm trong 7 ngày đầu. Người chưa đủ 7 ngày mà chưa kích hoạt chưa được tính.", "Số đã kích hoạt ÷ (số đăng ký − số đang chờ đủ 7 ngày)", { unit: "pct", note: waiting ? `${waiting} người chưa đủ 7 ngày` : "", num: act }),
    k("groups", "Nhóm hoạt động", groupsActive.size, groupsActive.size, "Nhóm / workspace (Education, Work, Family) có ít nhất 1 sự kiện nghiệp vụ trong kỳ: tạo nhóm, tham gia, giao việc, bàn giao, duyệt, Rescue.", "Số nhóm khác nhau có sự kiện nghiệp vụ trong kỳ", { unit: "count" }),
    k("assign2hand", "Giao việc → Bàn giao", pct(assignedHanded, assigned.length), assigned.length, "Trong các việc được giao trong kỳ, bao nhiêu % đã có ít nhất một lần bàn giao (tính tới hiện tại).", "Số việc giao trong kỳ đã có bàn giao ÷ số việc giao trong kỳ", { unit: "pct", num: assignedHanded }),
    k("onTime", "Bàn giao đúng hạn", pct(onTime, firstHand.length), firstHand.length, "Lần bàn giao ĐẦU TIÊN của việc có hạn, nộp trước 23:59 ngày hạn (giờ Việt Nam).", "Số lần bàn giao đầu đúng hạn ÷ số lần bàn giao đầu (việc có hạn) trong kỳ", { unit: "pct", num: onTime }),
    k("north", "Nhóm có bàn giao được duyệt", northGroups.size, groupsActive.size, "North Star: số nhóm có ít nhất một việc đã bàn giao và được duyệt trong kỳ.", "Số nhóm có sự kiện duyệt cho việc đã bàn giao, trong kỳ", { unit: "count", star: true, of: groupsActive.size }),
    k("collab", "Nhóm phối hợp thật (7 ngày)", weekly, weekly, "Weekly Active Collaborative Groups: nhóm có ít nhất 2 người KHÁC NHAU tự thực hiện thao tác phối hợp trong 7 ngày gần nhất – giao việc, tự nhận phần, xác nhận nhận việc, trả lại việc, bàn giao, duyệt / yêu cầu sửa, báo bị chặn, yêu cầu cập nhật. Mở web, tạo hay vào nhóm không tính.", "Số nhóm có ≥ 2 người thực hiện (actorId) khác nhau trong các sự kiện phối hợp, 7 ngày tới cuối kỳ", { unit: "count", star: true }),
    k("groupActivated", "Nhóm đã kích hoạt", activatedGroups, activatedGroups, "Nhóm đã từng có ít nhất 2 người khác nhau cùng làm việc trên ONTA (vd nhóm trưởng giao → thành viên xác nhận / nhận phần / bàn giao). Nhóm chỉ có 1 người thao tác chưa tính là kích hoạt.", "Số nhóm có ≥ 2 actor khác nhau trong sự kiện phối hợp, tính tới cuối kỳ", { unit: "count" }),
    k("rescue", "Rescue đã xử lý", rDone.length, rOpen.length, "Hồ sơ Rescue được xử lý xong trong kỳ / hồ sơ mở trong kỳ.", "Số hồ sơ xử lý xong trong kỳ (so với số mở trong kỳ)", { unit: "count", of: rOpen.length, secondary: true })
  ];
}
