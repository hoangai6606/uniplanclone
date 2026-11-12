import test from "node:test";
import assert from "node:assert/strict";
import { detectRisk, rescueState, openRescue, setCause, giveSupport, approveNewDate, proposeHandover, acceptHandover, declineHandover, resolveRescue, stepOf, loadByMember } from "../src/lib/rescueFlow.js";

const T = "2026-11-12", NOW = "2026-11-12T08:00:00.000Z";
const base = { id: "t1", assigneeId: "minh", status: "doing", dueDate: "2026-11-13", handoffs: [] };

test("phát hiện nguy cơ: sắp hạn chưa nộp, quá hạn, bị yêu cầu sửa; đã nộp thì không cảnh báo", () => {
  assert.match(detectRisk(base, T), /Sắp đến hạn/);
  assert.match(detectRisk({ ...base, dueDate: "2026-11-10" }, T), /Quá hạn 2/);
  assert.equal(detectRisk({ ...base, status: "changes", dueDate: "2026-12-30" }, T), "Bài bị yêu cầu sửa");
  assert.equal(detectRisk({ ...base, status: "submitted" }, T), null);
  assert.equal(detectRisk({ ...base, dueDate: "2026-11-30" }, T), null);
  assert.equal(rescueState(base, T), "risk");
});

test("mở Rescue rồi chọn nguyên nhân – không đổi deadline, không đổi người", () => {
  const t1 = { ...base, ...openRescue(base, "minh", NOW) };
  assert.equal(t1.rescue.state, "cause_wait");
  const p = setCause(t1, "no_time", { note: "Cần thêm 2 ngày", needDate: "2026-11-15" }, "minh", NOW);
  assert.equal(p.rescue.state, "coord");
  assert.equal(p.dueDate, undefined);
  assert.equal(p.assigneeId, undefined);
  assert.throws(() => setCause(t1, "unclear", { note: "" }, "minh", NOW));
  assert.equal(setCause(t1, "not_submitted", {}, "minh", NOW).rescue.state, "fixing");
});

test("đổi hạn chỉ khi nhóm trưởng đồng ý", () => {
  const p = approveNewDate({ ...base, rescue: { state: "coord" } }, "2026-11-15", "lead", NOW);
  assert.equal(p.dueDate, "2026-11-15");
  assert.equal(p.rescue.state, "fixing");
});

test("chuyển giao: chưa chấp nhận thì người phụ trách giữ nguyên; chấp nhận thì giữ lịch sử và bài nộp", () => {
  let t = { ...base, handoffs: [{ id: "h1", url: "x", draft: true }], ...setCause({ ...base, rescue: { state: "cause_wait" } }, "cannot_continue", { handover: { reason: "Ốm", done: "60% nội dung", draftUrl: "https://d", missing: "Kết luận" } }, "minh", NOW) };
  const prop = proposeHandover(t, "an", "Nhờ An", "lead", NOW);
  assert.equal(prop.assigneeId, undefined);
  t = { ...t, ...prop };
  assert.equal(rescueState(t, T), "handover_wait");
  assert.throws(() => acceptHandover(t, "binh", NOW));
  const acc = acceptHandover(t, "an", NOW);
  assert.equal(acc.assigneeId, "an");
  assert.equal(acc.handovers[0].from, "minh");
  assert.equal(acc.handovers[0].done, "60% nội dung");
  assert.equal(acc.rescue.state, "fixing");
  assert.equal(acc.dueDate, undefined);
  assert.equal(acc.handoffs, undefined); // không đụng tới bài nộp cũ
});

test("từ chối tiếp nhận: quay lại chờ nhóm trưởng điều phối", () => {
  const t = { ...base, rescue: { state: "handover_wait", proposal: { to: "an", by: "lead" } } };
  assert.throws(() => declineHandover(t, "", "an", NOW));
  const d = declineHandover(t, "Đang quá tải", "an", NOW);
  assert.equal(d.rescue.state, "coord");
  assert.equal(d.rescue.proposal, null);
  assert.equal(d.rescue.declines.length, 1);
});

test("hỗ trợ, giải quyết, bước hiển thị, khối lượng từng người", () => {
  const s = giveSupport({ ...base, rescue: { state: "coord" } }, "Gửi bạn file số liệu", "lead", NOW);
  assert.equal(s.rescue.state, "supported");
  assert.equal(resolveRescue({ ...base, rescue: { state: "fixing" } }, "minh", NOW).rescue.state, "resolved");
  assert.equal(rescueState({ ...base, dueDate: "2026-12-30", rescue: { state: "resolved" } }, T), null);
  assert.deepEqual([stepOf("risk"), stepOf("cause_wait"), stepOf("coord"), stepOf("handover_wait"), stepOf("resolved")], [0, 1, 2, 3, 4]);
  const l = loadByMember([{ assigneeId: "an", status: "doing", dueDate: "2026-11-01", hours: 3 }, { assigneeId: "an", status: "approved" }], ["an", "binh"], T);
  assert.deepEqual(l[0], { id: "an", open: 1, late: 1, hours: 3 });
  assert.equal(l[1].open, 0);
});
