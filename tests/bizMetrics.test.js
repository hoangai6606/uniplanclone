import test from "node:test";
import assert from "node:assert/strict";
import { deriveEvents, bizKpis, segmenter, bySegment } from "../src/lib/bizMetrics.js";

const snap = {
  users: [
    { uid: "lan", createdAt: "2026-11-01T02:00:00Z", email: "lan@gmail.com" },
    { uid: "minh", createdAt: "2026-11-02T02:00:00Z", email: "minh@gmail.com" },
    { uid: "moi", createdAt: "2026-11-15T02:00:00Z", email: "moi@gmail.com" },        // chưa đủ 7 ngày, chưa vào nhóm
    { uid: "qa", createdAt: "2026-11-03T02:00:00Z", email: "qa@uniplan-test.dev" }     // nội bộ tự động
  ],
  projects: [{ id: "p1", createdAt: "2026-11-01T03:00:00Z", leaderId: "lan", members: { lan: { role: "leader" }, minh: { role: "member", joinedAt: "2026-11-02T05:00:00Z" }, cu: { role: "member" } } }],
  tasks: { p1: [{ id: "t1", assigneeId: "minh", createdAt: "2026-11-03T00:00:00Z", dueDate: "2026-11-05",
    handoffs: [{ id: "h1", by: "minh", at: "2026-11-05T15:00:00Z" }, { id: "h2", by: "minh", at: "2026-11-06T01:00:00Z" }],
    reviews: [{ id: "r1", decision: "changes", by: "lan", at: "2026-11-05T16:00:00Z" }, { id: "r2", decision: "approved", by: "lan", at: "2026-11-06T02:00:00Z" }],
    rescue: { openedAt: "2026-11-04T00:00:00Z", resolvedAt: "2026-11-06T02:00:00Z" } }] },
  workspaces: [{ id: "w1", type: "work", createdAt: "2026-11-03T02:30:00Z", ownerId: "qa", members: { qa: { role: "owner" } } }],
  items: { w1: [{ id: "i1", kind: "issue", assigneeId: "qa", createdAt: "2026-11-04T00:00:00Z", due: "2026-11-10" }] }
};

test("dựng sự kiện từ dữ liệu thật, mã ổn định, không bịa thời điểm", () => {
  const a = deriveEvents(snap), b = deriveEvents(snap);
  assert.deepEqual(a.events.map(e => e.eventId), b.events.map(e => e.eventId));          // chạy 2 lần → cùng mã
  assert.equal(new Set(a.events.map(e => e.eventId)).size, a.events.length);              // không trùng
  assert.equal(a.skipped["workspace_joined: thành viên tham gia trước khi ONTA ghi thời điểm tham gia"], 1); // "cu" không có joinedAt
  const names = a.events.map(e => e.eventName);
  for (const n of ["signup_completed", "group_created", "workspace_joined", "task_assigned", "task_handed_over", "task_approved", "task_changes_requested", "rescue_opened", "rescue_resolved"]) assert.ok(names.includes(n), n);
  assert.ok(a.events.every(e => e.schemaVersion === 2 && e.occurredAt && e.userId && e.initiatorType));
  // Giao việc: người thực hiện là người giao (nhóm trưởng), người được giao chỉ là targetUserId
  const asg = Object.fromEntries(a.events.filter(e => e.eventName === "task_assigned").map(e => [e.space, e]));
  assert.deepEqual([asg.education.actorId, asg.education.targetUserId, asg.education.initiatorType, asg.education.actorSource], ["lan", "minh", "user", "rule:only-leader-creates"]);
  // Việc Work không ghi người tạo → không đoán người giao: actor rỗng, initiatorType "unknown", không ghi công cho ai
  assert.deepEqual([asg.work.actorId, asg.work.targetUserId, asg.work.initiatorType], ["", "qa", "unknown"]);
  // Rescue là sự kiện hệ thống: không có actor
  assert.ok(a.events.filter(e => e.eventName.startsWith("rescue_")).every(e => e.initiatorType === "system" && e.actorId === ""));
});

test("6 KPI cùng kỳ, phân biệt 0 với chưa đo được", () => {
  const { events } = deriveEvents(snap);
  const k = Object.fromEntries(bizKpis(events, { from: "2026-11-01T00:00:00Z", to: "2026-11-17T00:00:00Z", now: Date.parse("2026-11-16T00:00:00Z") }).map(x => [x.id, x]));
  assert.equal(k.signups.value, 4);
  assert.equal(k.activation.value, 100); assert.equal(k.activation.n, 3); assert.match(k.activation.note, /1 người/); // "moi" đang chờ
  assert.equal(k.groups.value, 2);           // nhóm Education + workspace Work đều tính
  assert.equal(k.assign2hand.value, 50);     // t1 có bàn giao, i1 chưa
  assert.equal(k.onTime.value, 100);         // 15:00Z = 22:00 giờ VN ngày 05/11 → đúng hạn
  assert.equal(k.north.value, 1);
  assert.equal(k.rescue.value, 1);
  const empty = Object.fromEntries(bizKpis([], { from: "2026-11-01T00:00:00Z", to: "2026-11-17T00:00:00Z" }).map(x => [x.id, x]));
  assert.equal(empty.activation.value, null); assert.equal(empty.onTime.value, null); assert.equal(empty.signups.value, 0);
});

test("lọc nội bộ / thử nghiệm không xoá dữ liệu gốc", () => {
  const { events } = deriveEvents(snap);
  const seg = segmenter({ users: snap.users, testGroups: [] });
  const real = bySegment(events, "real", seg.isInternalEvent), internal = bySegment(events, "internal", seg.isInternalEvent);
  assert.equal(real.length + internal.length, events.length);
  assert.ok(internal.every(e => e.userId === "qa" || e.workspaceId === "workspace_w1"));
  const seg2 = segmenter({ users: snap.users, testGroups: ["project_p1"] });
  assert.ok(bySegment(events, "real", seg2.isInternalEvent).every(e => e.workspaceId !== "project_p1"));
});

test("Nhóm phối hợp thật: cần ≥ 2 người khác nhau cùng thao tác", () => {
  const P = (id, tasks) => ({ project: { id, createdAt: "2026-11-01T00:00:00Z", leaderId: "L", members: { L: { role: "leader" }, M: { role: "member", joinedAt: "2026-11-02T00:00:00Z" } } }, tasks });
  const solo = P("solo", [{ id: "t1", assigneeId: "M", createdAt: "2026-11-20T00:00:00Z" }]);
  const duo = P("duo", [{ id: "t1", assigneeId: "M", createdAt: "2026-11-20T00:00:00Z", ack: { state: "ok", by: "M", at: "2026-11-21T00:00:00Z" } }]);
  const claim = P("claim", [{ id: "t1", assigneeId: "M", claimedBy: "M", claimedAt: "2026-11-01T05:00:00Z", createdAt: "2026-11-01T00:00:00Z" }]);
  const snap = { users: [], projects: [solo.project, duo.project, claim.project], tasks: { solo: solo.tasks, duo: duo.tasks, claim: claim.tasks } };
  const { events } = deriveEvents(snap);
  assert.ok(events.some(e => e.eventName === "task_acknowledged" && e.actorId === "M"));
  assert.ok(events.some(e => e.eventName === "task_claimed" && e.actorId === "M"));
  const k = Object.fromEntries(bizKpis(events, { from: "2026-11-01T00:00:00Z", to: "2026-11-22T00:00:00Z", now: Date.parse("2026-11-22T00:00:00Z") }).map(x => [x.id, x]));
  assert.equal(k.collab.value, 1); // chỉ "duo" có 2 người trong 7 ngày cuối
  assert.equal(k.groupActivated.value, 2); // duo + claim (L tạo việc, M tự nhận); solo chỉ có nhóm trưởng
});
