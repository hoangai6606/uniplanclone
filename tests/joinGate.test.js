import test from "node:test";
import assert from "node:assert/strict";
import { decideJoin, joinModeOf, isLocked } from "../src/lib/joinGate.js";

const P = { id: "p1", name: "Nhóm A", memberIds: ["L"], members: { L: { role: "leader" } } };
const INV = { projectId: "p1", role: "member" };

test("mặc định: có mã chỉ gửi yêu cầu, chưa thành thành viên", () => {
  assert.equal(joinModeOf(P), "approve");
  assert.deepEqual(decideJoin(P, "X", INV), { kind: "request", role: "member" });
});

test("nhóm trưởng chọn 'vào ngay' thì có mã là vào", () => {
  assert.equal(decideJoin({ ...P, joinMode: "open" }, "X", INV).kind, "member");
});

test("khoá nhóm: không ai vào được, kể cả chế độ vào ngay", () => {
  const p = { ...P, joinMode: "open", locked: true };
  assert.ok(isLocked(p));
  assert.equal(decideJoin(p, "X", INV).kind, "error");
  assert.equal(decideJoin({ ...P, locked: true }, "X", INV).kind, "error");
});

test("mã sai nhóm, đã là thành viên, đã gửi yêu cầu, nhóm giải tán đều bị chặn", () => {
  assert.equal(decideJoin(P, "X", { projectId: "p2", role: "member" }).kind, "error");
  assert.equal(decideJoin(P, "L", INV).kind, "error");
  assert.match(decideJoin(P, "X", INV, { at: "1" }).msg, /chờ nhóm trưởng duyệt/);
  assert.equal(decideJoin({ ...P, dissolvedAt: "x" }, "X", INV).kind, "error");
});
