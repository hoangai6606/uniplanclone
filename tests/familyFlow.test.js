import test from "node:test";
import assert from "node:assert/strict";
import { isScheduled, rotationDoer, doerOf, requestSwap, answerSwap, nextTurnOf, proposeOwner, answerOwner, pendingFor, dayLoad, historyOf, scheduleText, dowOf } from "../src/lib/familyFlow.js";

// 2026-11-16 là Thứ Hai
test("lịch lặp theo thứ, tạm dừng thì không có lịch", () => {
  assert.equal(dowOf("2026-11-16"), 1); assert.equal(dowOf("2026-11-22"), 7);
  const ch = { days: [1, 3, 5] };
  assert.equal(isScheduled(ch, "2026-11-16"), true); assert.equal(isScheduled(ch, "2026-11-17"), false);
  assert.equal(isScheduled({ ...ch, paused: true }, "2026-11-16"), false);
});

test("luân phiên A → B → C theo từng lần có lịch", () => {
  const ch = { days: [1, 3, 5], rotate: ["A", "B", "C"], rotateFrom: "2026-11-16" };
  assert.deepEqual(["2026-11-16", "2026-11-18", "2026-11-20", "2026-11-23"].map(d => rotationDoer(ch, d)), ["A", "B", "C", "A"]);
  assert.equal(doerOf({ ...ch, assigneeId: "Z" }, "2026-11-18"), "B");
  assert.equal(doerOf({ days: [1], assigneeId: "Z" }, "2026-11-16"), "Z");
});

test("nhờ giúp: chờ đồng ý → người nhận làm ngày đó", () => {
  const ch = { days: [1, 2, 3, 4, 5, 6, 7], assigneeId: "A" };
  const p = requestSwap(ch, "2026-11-16", "A", "B", "help", "t0");
  const c1 = { ...ch, ...p };
  assert.equal(doerOf(c1, "2026-11-16"), "A");
  assert.throws(() => answerSwap(c1, "2026-11-16", "C", true), /không gửi cho bạn/);
  assert.equal(pendingFor([c1], "B", "2026-11-16").length, 1);
  const c2 = { ...c1, ...answerSwap(c1, "2026-11-16", "B", true, "t1") };
  assert.equal(doerOf(c2, "2026-11-16"), "B");
  assert.equal(doerOf(c2, "2026-11-17"), "A");
  assert.throws(() => requestSwap(c1, "2026-11-16", "A", "C"), /Đang chờ/);
});

test("đổi lượt: người nhận làm hôm nay, người nhờ làm lại lượt kế tiếp của họ", () => {
  const ch = { days: [1, 3, 5], rotate: ["A", "B"], rotateFrom: "2026-11-16" }; // 16:A 18:B 20:A 23:B
  assert.equal(nextTurnOf(ch, "B", "2026-11-16"), "2026-11-18");
  const c1 = { ...ch, ...requestSwap(ch, "2026-11-16", "A", "B", "turn", "t0") };
  const c2 = { ...c1, ...answerSwap(c1, "2026-11-16", "B", true, "t1") };
  assert.equal(doerOf(c2, "2026-11-16"), "B");
  assert.equal(doerOf(c2, "2026-11-18"), "A");
  assert.equal(doerOf(c2, "2026-11-20"), "A");
  const d = { ...c1, ...answerSwap(c1, "2026-11-16", "B", false, "t1") };
  assert.equal(doerOf(d, "2026-11-16"), "A");
});

test("đổi người phụ trách cần xác nhận", () => {
  const ch = { assigneeId: "A", rotate: [] };
  const c1 = { ...ch, ...proposeOwner(ch, "B", "A") };
  assert.equal(c1.assigneeId, "A");
  assert.equal(pendingFor([c1], "B", "2026-11-16")[0].type, "owner");
  assert.equal({ ...c1, ...answerOwner(c1, "B", true) }.assigneeId, "B");
  assert.equal({ ...c1, ...answerOwner(c1, "B", false) }.assigneeId, "A");
});

test("ngày bận, lịch sử, mô tả lịch", () => {
  const chores = [{ days: [1] }, { days: [1, 2] }, { days: [1], doneBy: { "2026-11-16": "A", "2026-11-09": "A", "2026-11-10": "B" } }];
  const load = dayLoad(chores, [{ date: "2026-11-16" }, { date: "2026-11-16" }], ["2026-11-16", "2026-11-17"], 5);
  assert.deepEqual(load["2026-11-16"], { n: 5, busy: true }); assert.deepEqual(load["2026-11-17"], { n: 1, busy: false });
  assert.deepEqual(historyOf(chores, "A").map(h => h.date), ["2026-11-16", "2026-11-09"]);
  assert.equal(scheduleText([1, 2, 3, 4, 5, 6, 7]), "Hằng ngày"); assert.equal(scheduleText([1, 3, 5]), "T2 · T4 · T6"); assert.equal(scheduleText([6, 7]), "Cuối tuần");
});
