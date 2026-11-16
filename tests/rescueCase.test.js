import test from "node:test";
import assert from "node:assert/strict";
import { openRescue, setCause, giveSupport, askPeer, answerPeer, submitForVerify, verifyResult, closeRescue, respondDeadline, responseStatus, nextCaseNo, caseCode, resultLabel, proposeHandover, declineHandover } from "../src/lib/rescueFlow.js";

const t0 = "2026-11-15T01:00:00.000Z";
const apply = (task, patch) => ({ ...task, ...patch });
const base = { id: "t", assigneeId: "A", status: "doing", dueDate: "2026-11-30" };

test("mã hồ sơ R-001, minh chứng trước khi cứu", () => {
  assert.equal(caseCode(1), "R-001"); assert.equal(nextCaseNo([{ rescue: { caseNo: 4 } }, {}]), 5);
  const t = apply(base, openRescue(base, "A", t0, { caseNo: 3, before: { words: 620 } }));
  assert.equal(t.rescue.caseNo, 3); assert.equal(t.rescue.before.words, 620);
  assert.match(t.rescue.log[0].text, /#R-003/);
});

test("báo khó khăn cần nhóm trưởng → hạn phản hồi ≤24 giờ, sát hạn thì ngắn hơn", () => {
  assert.equal(respondDeadline(t0, "2026-11-30"), "2026-11-16T01:00:00.000Z");
  const near = Date.parse(respondDeadline("2026-11-15T10:00:00.000Z", "2026-11-15")) - Date.parse("2026-11-15T10:00:00.000Z");
  assert.ok(near <= 3 * 3600000 && near >= 2 * 3600000);
  const t = apply(base, setCause(base, "materials", { note: "Thiếu số liệu" }, "A", t0, { caseNo: 1 }));
  assert.equal(t.rescue.state, "coord"); assert.ok(t.rescue.respondBy);
  assert.equal(responseStatus(t, Date.parse("2026-11-15T12:00:00Z")).overdue, false);
  assert.equal(responseStatus(t, Date.parse("2026-11-16T02:00:00Z")).overdue, true);
  const s = apply(t, giveSupport(t, "Đã gửi file", "L", "2026-11-15T05:00:00Z"));
  assert.equal(responseStatus(s), null); assert.equal(s.rescue.respondedAt, "2026-11-15T05:00:00Z");
  // người tiếp nhận từ chối → quay lại chờ điều phối, hạn phản hồi mới
  const p = apply(t, proposeHandover(t, "B", "", "L", t0));
  const d = apply(p, declineHandover(p, "Bận", "B", "2026-11-15T06:00:00.000Z"));
  assert.equal(d.rescue.state, "coord"); assert.equal(d.rescue.respondedAt, null);
});

test("nhờ bạn cùng nhóm: chờ tiếp nhận → đồng ý thì được hỗ trợ, người phụ trách không đổi", () => {
  const t = apply(base, setCause(base, "no_time", { note: "Cần thêm 2 ngày" }, "A", t0));
  const a = apply(t, askPeer(t, "B", "Giúp mình phần 2", "A", t0));
  assert.equal(a.rescue.peer.status, "pending"); assert.equal(a.rescue.state, "coord");
  assert.throws(() => answerPeer(a, "C", true, "", t0), /không gửi cho bạn/);
  const ok = apply(a, answerPeer(a, "B", true, "", t0));
  assert.equal(ok.rescue.state, "supported"); assert.deepEqual(ok.rescue.helpers, ["B"]); assert.equal(ok.assigneeId, "A");
  const no = apply(a, answerPeer(a, "B", false, "Bận thi", t0));
  assert.equal(no.rescue.state, "coord"); assert.equal(no.rescue.peer.status, "declined");
});

test("nộp → chờ duyệt (không đóng); yêu cầu sửa → cần chỉnh sửa; duyệt đạt → cứu thành công", () => {
  let t = apply(base, setCause(base, "not_started", {}, "A", t0, { caseNo: 1 }));
  t = apply(t, submitForVerify(t, "A", t0, { words: 1250 }));
  assert.equal(t.rescue.state, "verify_wait"); assert.equal(resultLabel(t.rescue), "");
  t = apply(t, verifyResult(t, "changes", "Thiếu nguồn", "L", t0));
  assert.equal(t.rescue.state, "fixing"); assert.equal(t.rescue.fix.reason, "Thiếu nguồn");
  t = apply(t, submitForVerify(t, "A", t0));
  t = apply(t, verifyResult(t, "approved", "", "L", t0, { words: 1300 }));
  assert.equal(t.rescue.state, "resolved"); assert.equal(t.rescue.result, "verified"); assert.equal(resultLabel(t.rescue), "Cứu thành công");
  assert.equal(verifyResult(t, "approved", "", "L", t0), null);
});

test("đóng hồ sơ không xác minh phải có lý do", () => {
  const t = apply(base, setCause(base, "unclear", { note: "?" }, "A", t0));
  assert.throws(() => closeRescue(t, " ", "L", t0), /lý do/);
  const c = apply(t, closeRescue(t, "Báo nhầm", "L", t0));
  assert.equal(c.rescue.result, "closed"); assert.equal(resultLabel(c.rescue), "Đã đóng (không xác minh)");
});
