import test from "node:test";
import assert from "node:assert/strict";
import { moveToTrash, restoreFromTrash, removeFromTrash, purgeTrash, trashDaysLeft, TRASH_DAYS } from "../src/lib/trash.js";

const m = { id: "a", name: "Báo cáo", url: "x" };
const now = new Date("2026-11-05T00:00:00Z");

test("xoá chuyển vào thùng rác, khôi phục trả lại nguyên vẹn", () => {
  const p = { materials: [m, { id: "b" }] };
  const moved = moveToTrash(p, "a", "u1", now);
  assert.deepEqual(moved.materials, [{ id: "b" }]);
  assert.equal(moved.trash[0].deletedBy, "u1");
  const back = restoreFromTrash({ ...p, ...moved }, "a");
  assert.deepEqual(back.trash, []);
  assert.deepEqual(back.materials.find(x => x.id === "a"), m);
});

test("mục không tồn tại thì không làm gì", () => {
  assert.equal(moveToTrash({ materials: [] }, "a", "u", now), null);
  assert.equal(restoreFromTrash({}, "a"), null);
});

test("giữ đúng 30 ngày rồi tự dọn khi xoá mục khác", () => {
  const old = { id: "o", deletedAt: new Date(now.getTime() - (TRASH_DAYS + 1) * 864e5).toISOString() };
  const fresh = { id: "f", deletedAt: new Date(now.getTime() - 864e5).toISOString() };
  assert.deepEqual(purgeTrash([old, fresh], now.getTime()), [fresh]);
  assert.deepEqual(moveToTrash({ materials: [m], trash: [old] }, "a", "u", now).trash.map(x => x.id), ["a"]);
  assert.equal(trashDaysLeft(fresh, now.getTime()), 29);
});

test("xoá hẳn chỉ bỏ đúng mục đó", () => {
  assert.deepEqual(removeFromTrash({ trash: [{ id: "a" }, { id: "b" }] }, "a").trash, [{ id: "b" }]);
});
